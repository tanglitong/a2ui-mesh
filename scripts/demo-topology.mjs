import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import process from 'node:process';

const checkMode = process.argv.includes('--check');
if (!checkMode && existsSync('.env.local')) process.loadEnvFile('.env.local');
const children = [];
let stopping = false;

function run(label, command, args, environment = {}) {
  const child = spawn(command, args, {
    detached: process.platform !== 'win32',
    env: { ...process.env, ...environment },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  children.push(child);
  const forward = (chunk, stream) => {
    for (const line of chunk.toString().split('\n')) {
      if (line.length > 0) stream.write(`[${label}] ${line}\n`);
    }
  };
  child.stdout.on('data', (chunk) => forward(chunk, process.stdout));
  child.stderr.on('data', (chunk) => forward(chunk, process.stderr));
  child.once('exit', (code) => {
    if (!stopping && code !== 0) void shutdown(1);
  });
  return child;
}

function waitForExit(child, label) {
  return new Promise((resolve, reject) => {
    child.once('error', reject);
    child.once('exit', (code) =>
      code === 0 ? resolve() : reject(new Error(`${label}_FAILED_${String(code)}`)),
    );
  });
}

async function health(url, label) {
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(750) });
      if (response.ok) return response;
    } catch {
      // A freshly built service may still be binding its loopback socket.
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`${label}_HEALTH_TIMEOUT`);
}

async function verifyConversationProxy() {
  const headers = {
    'content-type': 'application/json',
    'x-demo-user': 'demo-user',
  };
  const openedResponse = await fetch('http://127.0.0.1:4173/api/demo-gateway/v1/conversations', {
    body: JSON.stringify({
      clientInstanceId: 'demo-check-client',
      enabledScenariosHint: [],
      entrypointId: 'dynamic-v2-chat',
      environmentHint: 'development',
      localeHint: 'zh-CN',
      origin: 'http://127.0.0.1:4173',
      projectIdHint: 'react-demo',
      themeProfileIdHint: 'default',
      timeZoneHint: 'Asia/Shanghai',
    }),
    headers,
    method: 'POST',
  });
  if (!openedResponse.ok) throw new Error(`DEMO_PROXY_OPEN_FAILED_${openedResponse.status}`);
  const opened = await openedResponse.json();

  // Establish the empty-conversation subscription before sending a message. This is the browser
  // startup order used by ReactHostSdk and guards against proxies buffering SSE headers until the
  // first event, which would otherwise deadlock Chatbox initialization.
  const abortController = new AbortController();
  const timeout = setTimeout(() => abortController.abort(), 2_000);
  let eventsResponse;
  let reader;
  try {
    eventsResponse = await fetch(
      `http://127.0.0.1:4173/api/demo-gateway/v1/conversations/${opened.conversationId}/events?clientInstanceId=demo-check-client&historyCursor=${encodeURIComponent(opened.conversationHistoryHead.cursor)}`,
      {
        headers: { 'x-demo-user': 'demo-user' },
        signal: abortController.signal,
      },
    );
    if (!eventsResponse.ok) throw new Error(`DEMO_PROXY_SSE_FAILED_${eventsResponse.status}`);
    reader = eventsResponse.body?.getReader();
    if (reader === undefined) throw new Error('DEMO_PROXY_SSE_BODY_MISSING');

    const connectedChunk = await reader.read();
    const connectedFrame = new TextDecoder().decode(connectedChunk.value);
    if (connectedChunk.done || !connectedFrame.includes(': connected')) {
      throw new Error('DEMO_PROXY_SSE_READY_FRAME_MISSING');
    }

    const messageResponse = await fetch(
      `http://127.0.0.1:4173/api/demo-gateway/v1/conversations/${opened.conversationId}/messages`,
      {
        body: JSON.stringify({
          baseHistoryCursor: opened.conversationHistoryHead.cursor,
          clientInstanceId: 'demo-check-client',
          content: '查询用户',
          messageId: 'demo-check-message',
          platformRunId: 'demo-check-run',
        }),
        headers,
        method: 'POST',
      },
    );
    if (!messageResponse.ok) throw new Error(`DEMO_PROXY_MESSAGE_FAILED_${messageResponse.status}`);
    let replay = '';
    while (!replay.includes('RUN_FINISHED')) {
      const chunk = await reader.read();
      if (chunk.done) break;
      replay += new TextDecoder().decode(chunk.value);
    }
    await reader.cancel();
    if (!replay.includes('event: ag-ui') || !replay.includes('RUN_FINISHED')) {
      throw new Error('DEMO_PROXY_SSE_REPLAY_INVALID');
    }
  } finally {
    clearTimeout(timeout);
  }
}

async function shutdown(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of [...children].reverse()) {
    if (child.exitCode !== null) continue;
    try {
      if (process.platform === 'win32') child.kill('SIGTERM');
      else process.kill(-child.pid, 'SIGTERM');
    } catch (error) {
      if (error?.code !== 'ESRCH') throw error;
    }
  }
  process.exitCode = code;
}

async function main() {
  const packageManager = process.env['npm_execpath'];
  const pnpm = packageManager?.endsWith('.cjs') ? process.execPath : 'pnpm';
  const prefix = packageManager?.endsWith('.cjs') ? [packageManager] : [];
  await waitForExit(run('build', pnpm, [...prefix, 'build']), 'DEMO_BUILD');
  run('business-api', process.execPath, ['apps/demo-business-api/dist/main.js']);
  await health('http://127.0.0.1:8788/health', 'BUSINESS_API');
  run(
    'gateway',
    process.execPath,
    ['apps/demo-gateway/dist/main.js'],
    checkMode ? { DEEPSEEK_API_KEY: '' } : {},
  );
  await health('http://127.0.0.1:8787/health', 'DEMO_GATEWAY');
  run('react', pnpm, [...prefix, '--filter', '@a2ui-mesh/react-demo', 'dev']);
  await health('http://127.0.0.1:4173/', 'REACT_DEMO');
  await health('http://127.0.0.1:4173/api/demo-gateway/health', 'REACT_PROXY');
  process.stdout.write(
    `${JSON.stringify({ event: 'dynamic_v2_topology_ready', ports: [4173, 8787, 8788] })}\n`,
  );
  if (checkMode) {
    await verifyConversationProxy();
    process.stdout.write(`${JSON.stringify({ event: 'dynamic_v2_proxy_origin_verified' })}\n`);
    await shutdown(0);
  }
}

process.once('SIGINT', () => void shutdown(0));
process.once('SIGTERM', () => void shutdown(0));
void main().catch(async (error) => {
  process.stderr.write(
    `${JSON.stringify({ event: 'dynamic_v2_topology_failed', reasonCode: error instanceof Error ? error.message : 'INTERNAL_ERROR' })}\n`,
  );
  await shutdown(1);
});
