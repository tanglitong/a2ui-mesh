import { createServer, type Server } from 'node:http';

import {
  parseJsonObject,
  type HostActionFailure,
  type HostConversationDeliveredEvent,
  type HostConversationGatewayPort,
  type HostGatewayMessageResult,
  type WireCheckpoint,
} from '@a2ui-mesh/contracts';
/*
 * The tests run against a real ephemeral Node server. The fake below is only the port behind the
 * adapter; it deliberately retains duplicate, stale and authority behavior so transport tests do
 * not accidentally validate a route that bypasses the Gateway contract.
 */
import { afterEach, describe, expect, it } from 'vitest';

import { createConversationHttpHandler } from './http-server.js';

const origin = 'http://127.0.0.1:4173';
const gatewayUrl = 'http://127.0.0.1:8787';
const checkpoint: WireCheckpoint = {
  catalogId: 'urn:test:catalog',
  checkpointDigest: 'a'.repeat(64),
  operations: [],
  surfaceEpoch: 1,
  surfaceId: 'surface-1',
  surfaceRevision: 1,
};

function delivered(
  deliverySequence: number,
  event: HostConversationDeliveredEvent['event'],
): HostConversationDeliveredEvent {
  return {
    deliverySequence,
    event,
    publishedAt: '2026-08-16T03:04:00+08:00',
  };
}

function fakeGateway() {
  const subscribers = new Set<(event: HostConversationDeliveredEvent) => void>();
  const remembered = new Map<
    string,
    { readonly content: string; readonly result: HostGatewayMessageResult }
  >();
  let closed = false;
  let cancelled = false;
  const events: HostConversationDeliveredEvent[] = [
    delivered(1, { runId: 'run-1', threadId: 'thread-1', type: 'RUN_STARTED' }),
    delivered(2, {
      outcome: { type: 'success' },
      runId: 'run-1',
      threadId: 'thread-1',
      type: 'RUN_FINISHED',
    }),
  ];
  const historyHead = {
    cursor: 'history:conversation-1:0',
    generation: 0,
    headSequence: 0,
    mode: 'empty' as const,
  };
  const gateway: HostConversationGatewayPort = {
    openConversation(input) {
      return Promise.resolve({
        actionAuthority: { revision: 1 },
        checkpoint,
        conversationHistoryHead: historyHead,
        conversationId: 'conversation-1',
        entrypointId: input.entrypointId,
        registrationId: 'registration-1',
        resolvedPresentation: {
          colorScheme: 'light',
          density: 'comfortable',
          locale: 'zh-CN',
          localizationProfilePayloadDigest: 'b'.repeat(64),
          themeProfilePayloadDigest: 'c'.repeat(64),
          timeZone: 'Asia/Shanghai',
        },
        threadId: 'thread-1',
      });
    },
    sendMessage(input) {
      const previous = remembered.get(input.messageId);
      if (previous !== undefined) {
        if (previous.content !== input.content) throw new Error('MESSAGE_ID_CONFLICT');
        return Promise.resolve({ ...previous.result, status: 'duplicate' });
      }
      const result: HostGatewayMessageResult = {
        events,
        historyHead,
        platformRunId: input.platformRunId,
        status: 'finished',
      };
      remembered.set(input.messageId, { content: input.content, result });
      return Promise.resolve(result);
    },
    subscribeConversationEvents(input) {
      subscribers.add(input.onEvent);
      return Promise.resolve(() => subscribers.delete(input.onEvent));
    },
    syncConversation(input) {
      if (input.historyCursor !== historyHead.cursor) throw new Error('HISTORY_CURSOR_UNKNOWN');
      return Promise.resolve({
        events: events.filter((event) => event.deliverySequence > input.lastSeenEventSequence),
        historyHead,
        messages: [],
      });
    },
    cancelConversationRun(input) {
      if (input.targetRunId !== 'run-1') throw new Error('RUN_NOT_ACTIVE');
      cancelled = true;
      return Promise.resolve({ platformRunId: input.targetRunId, status: 'accepted' });
    },
    dispatchAction(input) {
      if (input.actionAuthority['revision'] !== 1) throw new Error('ACTION_AUTHORITY_INVALID');
      return Promise.resolve({ actionAuthority: { revision: 2 }, checkpoint });
    },
    closeConversation() {
      closed = true;
      return Promise.resolve();
    },
  };
  return {
    gateway,
    isCancelled: () => cancelled,
    isClosed: () => closed,
    publish(event: HostConversationDeliveredEvent) {
      for (const subscriber of subscribers) subscriber(event);
    },
    subscriberCount: () => subscribers.size,
  };
}

interface ServerHarness {
  readonly baseUrl: string;
  readonly fake: ReturnType<typeof fakeGateway>;
  readonly server: Server;
}

const servers: Server[] = [];

async function startHarness(
  input: {
    readonly bodyLimitBytes?: number;
    readonly mapActionFailure?: (
      error: unknown,
      reasonCode: string,
    ) => HostActionFailure | undefined;
  } = {},
): Promise<ServerHarness> {
  const fake = fakeGateway();
  const handler = createConversationHttpHandler({
    allowedOrigins: [origin],
    authenticate: ({ headers }) => {
      if (headers['x-demo-user'] !== 'demo-user') throw new Error('AUTH_DENIED');
      return { credentials: 'omit', headers: { 'x-demo-user': 'demo-user' } };
    },
    ...(input.bodyLimitBytes === undefined ? {} : { bodyLimitBytes: input.bodyLimitBytes }),
    gateway: fake.gateway,
    gatewayUrl,
    heartbeatMs: 20,
    maxBufferedBytes: 4096,
    ...(input.mapActionFailure === undefined ? {} : { mapActionFailure: input.mapActionFailure }),
    now: () => new Date('2026-08-16T03:04:00+08:00'),
  });
  const server = createServer((request, response) => {
    void handler(request, response);
  });
  servers.push(server);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (address === null || typeof address === 'string')
    throw new Error('TEST_SERVER_ADDRESS_INVALID');
  return { baseUrl: `http://127.0.0.1:${address.port}`, fake, server };
}

afterEach(async () => {
  await Promise.all(
    servers.splice(0).map(
      (server) =>
        new Promise<void>((resolve, reject) => {
          server.close((error) => (error === undefined ? resolve() : reject(error)));
          server.closeAllConnections();
        }),
    ),
  );
});

function headers(extra: Readonly<Record<string, string>> = {}): Record<string, string> {
  return {
    'content-type': 'application/json',
    origin,
    'x-demo-user': 'demo-user',
    ...extra,
  };
}

function openBody() {
  return {
    clientInstanceId: 'client-1',
    enabledScenariosHint: ['business-search'],
    entrypointId: 'business-search',
    environmentHint: 'development',
    localeHint: 'zh-CN',
    origin,
    projectIdHint: 'react-demo',
    themeProfileIdHint: 'mesh-default',
    timeZoneHint: 'Asia/Shanghai',
  };
}

describe('Conversation HTTP/SSE server adapter', () => {
  it('serves health and opens a validated conversation without accepting client-owned auth', async () => {
    const harness = await startHarness();
    const health = await fetch(`${harness.baseUrl}/health`);
    expect(health.status).toBe(200);
    await expect(health.json()).resolves.toEqual({
      now: '2026-08-15T19:04:00.000Z',
      service: 'a2ui-mesh-demo-gateway',
      status: 'ok',
    });

    const opened = await fetch(`${harness.baseUrl}/v1/conversations`, {
      body: JSON.stringify(openBody()),
      headers: headers(),
      method: 'POST',
    });
    expect(opened.status).toBe(201);
    await expect(opened.json()).resolves.toMatchObject({
      conversationHistoryHead: { mode: 'empty' },
      conversationId: 'conversation-1',
      registrationId: 'registration-1',
    });

    const unknownField = await fetch(`${harness.baseUrl}/v1/conversations`, {
      body: JSON.stringify({ ...openBody(), auth: { credential: 'browser-owned' } }),
      headers: headers(),
      method: 'POST',
    });
    expect(unknownField.status).toBe(400);
    await expect(unknownField.json()).resolves.toEqual({ reasonCode: 'HTTP_BODY_INVALID' });
  });

  it('fails closed on malformed JSON, missing auth, bad Origin and stale history', async () => {
    const harness = await startHarness();
    const malformed = await fetch(`${harness.baseUrl}/v1/conversations`, {
      body: '{broken',
      headers: headers(),
      method: 'POST',
    });
    expect(await malformed.json()).toEqual({ reasonCode: 'HTTP_BODY_INVALID' });

    const unauthorized = await fetch(`${harness.baseUrl}/v1/conversations`, {
      body: JSON.stringify(openBody()),
      headers: { 'content-type': 'application/json', origin },
      method: 'POST',
    });
    expect(unauthorized.status).toBe(403);
    expect(await unauthorized.json()).toEqual({ reasonCode: 'AUTH_DENIED' });

    const deniedOrigin = await fetch(`${harness.baseUrl}/v1/conversations`, {
      body: JSON.stringify({ ...openBody(), origin: 'http://evil.invalid' }),
      headers: headers({ origin: 'http://evil.invalid' }),
      method: 'POST',
    });
    expect(deniedOrigin.status).toBe(403);

    const stale = await fetch(`${harness.baseUrl}/v1/conversations/conversation-1/sync`, {
      body: JSON.stringify({
        clientInstanceId: 'client-1',
        historyCursor: 'history:unknown:9',
        lastSeenEventSequence: 0,
      }),
      headers: headers(),
      method: 'POST',
    });
    expect(stale.status).toBe(400);
    expect(await stale.json()).toEqual({ reasonCode: 'HISTORY_CURSOR_UNKNOWN' });
  });

  it('rejects unsupported routes, media types, oversized bodies and malformed typed fields', async () => {
    const harness = await startHarness({ bodyLimitBytes: 512 });
    const missing = await fetch(`${harness.baseUrl}/v1/unknown`);
    expect(missing.status).toBe(404);
    expect(await missing.json()).toEqual({ reasonCode: 'HTTP_ROUTE_NOT_FOUND' });

    const wrongMethod = await fetch(`${harness.baseUrl}/v1/conversations/conversation-1/messages`, {
      headers: headers(),
      method: 'GET',
    });
    expect(wrongMethod.status).toBe(404);

    const wrongMedia = await fetch(`${harness.baseUrl}/v1/conversations`, {
      body: JSON.stringify(openBody()),
      headers: { ...headers(), 'content-type': 'text/plain' },
      method: 'POST',
    });
    expect(wrongMedia.status).toBe(415);
    expect(await wrongMedia.json()).toEqual({ reasonCode: 'HTTP_CONTENT_TYPE_INVALID' });

    const tooLarge = await fetch(`${harness.baseUrl}/v1/conversations`, {
      body: JSON.stringify({ ...openBody(), projectIdHint: 'x'.repeat(600) }),
      headers: headers(),
      method: 'POST',
    });
    expect(tooLarge.status).toBe(413);

    const invalidBodies: readonly unknown[] = [
      [],
      { ...openBody(), clientInstanceId: '' },
      { ...openBody(), enabledScenariosHint: ['business-search', 'business-search'] },
      { ...openBody(), enabledScenariosHint: [1] },
      { ...openBody(), environmentHint: 'local' },
      { ...openBody(), localeHint: 'fr-FR' },
      { ...openBody(), existingThreadId: '' },
    ];
    for (const body of invalidBodies) {
      const response = await fetch(`${harness.baseUrl}/v1/conversations`, {
        body: JSON.stringify(body),
        headers: headers(),
        method: 'POST',
      });
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ reasonCode: 'HTTP_BODY_INVALID' });
    }

    const invalidSync = await fetch(`${harness.baseUrl}/v1/conversations/conversation-1/sync`, {
      body: JSON.stringify({
        clientInstanceId: 'client-1',
        historyCursor: 'history:conversation-1:0',
        lastSeenEventSequence: -1,
      }),
      headers: headers(),
      method: 'POST',
    });
    expect(invalidSync.status).toBe(400);
  });

  it('preserves duplicate-message identity and exposes sync, cancel, Action and close', async () => {
    const harness = await startHarness();
    const messageBody = {
      baseHistoryCursor: 'history:conversation-1:0',
      clientInstanceId: 'client-1',
      content: '查询启用用户',
      messageId: 'message-1',
      platformRunId: 'run-1',
    };
    const first = await fetch(`${harness.baseUrl}/v1/conversations/conversation-1/messages`, {
      body: JSON.stringify(messageBody),
      headers: headers(),
      method: 'POST',
    });
    const { status: firstStatus } = parseJsonObject(await first.json());
    expect(firstStatus).toBe('finished');
    const duplicate = await fetch(`${harness.baseUrl}/v1/conversations/conversation-1/messages`, {
      body: JSON.stringify(messageBody),
      headers: headers(),
      method: 'POST',
    });
    const { status: duplicateStatus } = parseJsonObject(await duplicate.json());
    expect(duplicateStatus).toBe('duplicate');

    const conflict = await fetch(`${harness.baseUrl}/v1/conversations/conversation-1/messages`, {
      body: JSON.stringify({ ...messageBody, content: 'changed' }),
      headers: headers(),
      method: 'POST',
    });
    expect(conflict.status).toBe(409);
    expect(await conflict.json()).toEqual({ reasonCode: 'MESSAGE_ID_CONFLICT' });

    const cancelled = await fetch(
      `${harness.baseUrl}/v1/conversations/conversation-1/runs/run-1/cancel`,
      {
        body: JSON.stringify({ clientInstanceId: 'client-1', requestId: 'cancel-1' }),
        headers: headers(),
        method: 'POST',
      },
    );
    expect(cancelled.status).toBe(200);
    expect(harness.fake.isCancelled()).toBe(true);

    const action = {
      context: { page: 1 },
      name: 'results.next',
      sourceComponentId: 'next',
      surfaceId: 'surface-1',
      timestamp: '2026-08-16T03:04:00+08:00',
    };
    const actionResponse = await fetch(
      `${harness.baseUrl}/v1/conversations/conversation-1/actions`,
      {
        body: JSON.stringify({ action, actionAuthority: { revision: 1 } }),
        headers: headers(),
        method: 'POST',
      },
    );
    expect(actionResponse.status).toBe(200);
    const { checkpoint: actionCheckpoint } = parseJsonObject(await actionResponse.json());
    expect(actionCheckpoint).toMatchObject({ surfaceRevision: 1 });

    const rejectedAction = await fetch(
      `${harness.baseUrl}/v1/conversations/conversation-1/actions`,
      {
        body: JSON.stringify({ action, actionAuthority: { revision: 0 } }),
        headers: headers(),
        method: 'POST',
      },
    );
    expect(rejectedAction.status).toBe(403);
    expect(await rejectedAction.json()).toEqual({ reasonCode: 'ACTION_AUTHORITY_INVALID' });

    const closed = await fetch(`${harness.baseUrl}/v1/conversations/conversation-1`, {
      headers: headers(),
      method: 'DELETE',
    });
    expect(closed.status).toBe(200);
    expect(harness.fake.isClosed()).toBe(true);
  });

  it('serializes only a bounded, explicitly mapped Action failure envelope', async () => {
    const harness = await startHarness({
      mapActionFailure(_error, reasonCode) {
        return reasonCode === 'ACTION_AUTHORITY_INVALID'
          ? {
              fieldErrors: { spicyLevel: ['请选择辣度'] },
              publicMessage: '请检查表单内容',
              reasonCode,
            }
          : undefined;
      },
    });
    const response = await fetch(`${harness.baseUrl}/v1/conversations/conversation-1/actions`, {
      body: JSON.stringify({
        action: {
          context: {},
          name: 'quote.refresh',
          sourceComponentId: 'quote-button',
          surfaceId: 'surface-1',
          timestamp: '2026-08-16T03:04:00+08:00',
        },
        actionAuthority: { revision: 0 },
      }),
      headers: headers(),
      method: 'POST',
    });

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toEqual({
      fieldErrors: { spicyLevel: ['请选择辣度'] },
      publicMessage: '请检查表单内容',
      reasonCode: 'ACTION_AUTHORITY_INVALID',
    });
  });

  it('rejects malformed Action and SSE query envelopes before calling the Gateway', async () => {
    const harness = await startHarness();
    const action = {
      context: { page: 1 },
      name: 'results.next',
      sourceComponentId: 'next',
      surfaceId: 'surface-1',
      timestamp: 'not-a-date',
    };
    const invalidAction = await fetch(
      `${harness.baseUrl}/v1/conversations/conversation-1/actions`,
      {
        body: JSON.stringify({ action, actionAuthority: { revision: 1 } }),
        headers: headers(),
        method: 'POST',
      },
    );
    expect(invalidAction.status).toBe(400);
    expect(await invalidAction.json()).toEqual({ reasonCode: 'HTTP_BODY_INVALID' });

    const queryCases = [
      `${harness.baseUrl}/v1/conversations/conversation-1/events`,
      `${harness.baseUrl}/v1/conversations/conversation-1/events?clientInstanceId=client-1&historyCursor=history%3Aconversation-1%3A0&extra=1`,
    ];
    for (const url of queryCases) {
      const response = await fetch(url, { headers: { origin, 'x-demo-user': 'demo-user' } });
      expect(response.status).toBe(400);
      expect(await response.json()).toEqual({ reasonCode: 'HTTP_QUERY_INVALID' });
    }
    const invalidLastEvent = await fetch(
      `${harness.baseUrl}/v1/conversations/conversation-1/events?clientInstanceId=client-1&historyCursor=history%3Aconversation-1%3A0`,
      { headers: { 'last-event-id': 'NaN', origin, 'x-demo-user': 'demo-user' } },
    );
    expect(invalidLastEvent.status).toBe(400);
    expect(await invalidLastEvent.json()).toEqual({ reasonCode: 'HTTP_LAST_EVENT_ID_INVALID' });
  });

  it('replays only unseen committed events over SSE and cleans up the subscriber on disconnect', async () => {
    const harness = await startHarness();
    const controller = new AbortController();
    const response = await fetch(
      `${harness.baseUrl}/v1/conversations/conversation-1/events?clientInstanceId=client-1&historyCursor=${encodeURIComponent('history:conversation-1:0')}`,
      {
        headers: { 'last-event-id': '1', origin, 'x-demo-user': 'demo-user' },
        signal: controller.signal,
      },
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toContain('text/event-stream');
    const reader = response.body?.getReader();
    if (reader === undefined) throw new Error('TEST_SSE_BODY_MISSING');
    const decoder = new TextDecoder();
    let received = '';
    while (!received.includes('id: 2')) {
      const chunk = await reader.read();
      if (chunk.done) break;
      received += decoder.decode(chunk.value, { stream: true });
    }
    expect(received).not.toContain('id: 1\n');
    expect(received).toContain('id: 2\n');
    expect(received.match(/RUN_FINISHED/gu)).toHaveLength(1);
    expect(harness.fake.subscriberCount()).toBe(1);

    controller.abort();
    await expect(reader.read()).rejects.toThrow();
    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(harness.fake.subscriberCount()).toBe(0);
  });

  it('rejects invalid construction limits before accepting traffic', () => {
    const fake = fakeGateway();
    const common = {
      allowedOrigins: [origin],
      authenticate: () => ({ credentials: 'omit' as const, headers: {} }),
      gateway: fake.gateway,
      gatewayUrl,
    };
    expect(() => createConversationHttpHandler({ ...common, allowedOrigins: [] })).toThrow(
      'CONVERSATION_HTTP_ALLOWED_ORIGINS_REQUIRED',
    );
    expect(() =>
      createConversationHttpHandler({ ...common, allowedOrigins: ['not a URL'] }),
    ).toThrow('ORIGIN_NOT_ALLOWED');
    expect(() => createConversationHttpHandler({ ...common, bodyLimitBytes: 0 })).toThrow(
      'CONVERSATION_HTTP_LIMIT_INVALID',
    );
    expect(() => createConversationHttpHandler({ ...common, heartbeatMs: 0 })).toThrow(
      'CONVERSATION_HTTP_LIMIT_INVALID',
    );
    expect(() => createConversationHttpHandler({ ...common, maxBufferedBytes: 0 })).toThrow(
      'CONVERSATION_HTTP_LIMIT_INVALID',
    );
  });
});
