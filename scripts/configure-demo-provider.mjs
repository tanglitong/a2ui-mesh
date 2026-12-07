import { chmod, rename, rm, writeFile } from 'node:fs/promises';
import { Writable } from 'node:stream';
import { createInterface } from 'node:readline/promises';
import process from 'node:process';

const destination = '.env.local';
const temporary = `${destination}.tmp-${String(process.pid)}`;

function assertCredential(value) {
  const credential = value.trim();
  if (credential.length < 16 || /[\r\n\0]/u.test(credential)) {
    throw new Error('DEMO_PROVIDER_CREDENTIAL_INVALID');
  }
  return credential;
}

async function readSecret() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    throw new Error('DEMO_PROVIDER_CONFIGURATION_REQUIRES_TTY');
  }
  let muted = false;
  const output = new Writable({
    write(chunk, encoding, callback) {
      if (!muted) process.stdout.write(chunk, encoding);
      callback();
    },
  });
  const terminal = createInterface({ input: process.stdin, output, terminal: true });
  process.stdout.write('请输入新轮换的 DeepSeek API Key（输入不会显示）：');
  muted = true;
  try {
    return assertCredential(await terminal.question(''));
  } finally {
    muted = false;
    terminal.close();
    process.stdout.write('\n');
  }
}

async function main() {
  const apiKey = await readSecret();
  const content = [
    '# Local server-only Demo Provider configuration. This file is ignored by Git.',
    `DEEPSEEK_API_KEY=${JSON.stringify(apiKey)}`,
    'A2UI_MESH_DEEPSEEK_BASE_URL=https://api.deepseek.com',
    'A2UI_MESH_DEEPSEEK_MODEL_ID=deepseek-v4-flash',
    '',
  ].join('\n');
  try {
    await writeFile(temporary, content, { encoding: 'utf8', flag: 'wx', mode: 0o600 });
    await chmod(temporary, 0o600);
    await rename(temporary, destination);
  } finally {
    await rm(temporary, { force: true });
  }
  process.stdout.write(
    '已写入仅本机可读的 .env.local。请执行 pnpm demo:dev，并检查 Gateway health 为 providerConfigured=true。\n',
  );
}

void main().catch((error) => {
  process.stderr.write(
    `${error instanceof Error ? error.message : 'DEMO_PROVIDER_CONFIGURATION_FAILED'}\n`,
  );
  process.exitCode = 1;
});
