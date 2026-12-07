import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';

import {
  digestCheckpointOperations,
  type A2uiServerMessage,
  type HostConversationDeliveredEvent,
  type WireCheckpoint,
} from '@a2ui-mesh/contracts';
import { afterEach, describe, expect, it } from 'vitest';

import { createHttpConversationGateway } from './conversation-http.js';

type FixtureMode =
  'action-error' | 'action-error-reason-only' | 'malformed' | 'normal' | 'reconnect';

const servers: Server[] = [];
const origin = 'http://127.0.0.1:4173';

function json(response: ServerResponse, body: unknown, status = 200): void {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8' });
  response.end(JSON.stringify(body));
}

function event(
  deliverySequence: number,
  wireEvent: HostConversationDeliveredEvent['event'],
): HostConversationDeliveredEvent {
  return {
    deliverySequence,
    event: wireEvent,
    publishedAt: '2026-08-16T03:30:00+08:00',
  };
}

function sse(response: ServerResponse, delivery: HostConversationDeliveredEvent): void {
  response.write(
    `id: ${delivery.deliverySequence}\nevent: ag-ui\ndata: ${JSON.stringify(delivery)}\n\n`,
  );
}

async function checkpoint(revision = 1): Promise<WireCheckpoint> {
  const operations: A2uiServerMessage[] = [
    {
      version: 'v0.9',
      createSurface: {
        catalogId: 'urn:a2ui-mesh:catalog:react-antd:wire-a:1',
        sendDataModel: false,
        surfaceId: 'surface-http',
      },
    },
    {
      version: 'v0.9',
      updateComponents: {
        components: [{ component: 'Text', id: 'message', text: { path: '/message' } }],
        surfaceId: 'surface-http',
      },
    },
    {
      version: 'v0.9',
      updateDataModel: {
        path: '/',
        surfaceId: 'surface-http',
        value: { message: `revision-${revision}` },
      },
    },
  ];
  return {
    catalogId: 'urn:a2ui-mesh:catalog:react-antd:wire-a:1',
    checkpointDigest: await digestCheckpointOperations(operations),
    operations,
    surfaceEpoch: 1,
    surfaceId: 'surface-http',
    surfaceRevision: revision,
  };
}

interface HttpFixture {
  readonly baseUrl: string;
  readonly requests: readonly {
    readonly lastEventId?: string;
    readonly method: string;
    readonly url: string;
  }[];
}

async function startFixture(mode: FixtureMode): Promise<HttpFixture> {
  const wireCheckpoint = await checkpoint();
  const requests: { lastEventId?: string; method: string; url: string }[] = [];
  let eventConnections = 0;
  const handler = (request: IncomingMessage, response: ServerResponse) => {
    const url = request.url ?? '/';
    const requestRecord: { lastEventId?: string; method: string; url: string } = {
      method: request.method ?? '',
      url,
    };
    const lastEventId = request.headers['last-event-id'];
    if (typeof lastEventId === 'string') requestRecord.lastEventId = lastEventId;
    requests.push(requestRecord);
    request.resume();
    if (url === '/v1/conversations' && request.method === 'POST') {
      json(
        response,
        mode === 'malformed'
          ? { unexpected: true }
          : {
              actionAuthority: { revision: 1 },
              checkpoint: wireCheckpoint,
              conversationHistoryHead: {
                cursor: 'history:conversation-http:0',
                generation: 0,
                headSequence: 0,
                mode: 'empty',
              },
              conversationId: 'conversation-http',
              entrypointId: 'business-search',
              registrationId: 'business-search-v1',
              resolvedPresentation: {
                colorScheme: 'light',
                density: 'comfortable',
                locale: 'zh-CN',
                localizationProfilePayloadDigest: 'b'.repeat(64),
                themeProfilePayloadDigest: 'c'.repeat(64),
                timeZone: 'Asia/Shanghai',
              },
              threadId: 'thread-http',
            },
        201,
      );
      return;
    }
    if (url.includes('/events?') && request.method === 'GET') {
      response.writeHead(200, {
        'cache-control': 'no-cache',
        'content-type': 'text/event-stream; charset=utf-8',
      });
      eventConnections += 1;
      if (mode === 'reconnect') {
        if (eventConnections === 1) {
          sse(
            response,
            event(1, { runId: 'run-stream', threadId: 'thread-http', type: 'RUN_STARTED' }),
          );
          response.end();
          return;
        }
        sse(
          response,
          event(2, {
            outcome: { type: 'success' },
            runId: 'run-stream',
            threadId: 'thread-http',
            type: 'RUN_FINISHED',
          }),
        );
        return;
      }
      sse(response, {
        ...event(1, { runId: 'run-live', threadId: 'thread-http', type: 'RUN_STARTED' }),
        runStage: {
          platformRunId: 'run-live',
          stage: 'understanding',
          taskId: 'task:run-live',
        },
      });
      return;
    }
    if (url.endsWith('/messages') && request.method === 'POST') {
      json(response, {
        events: [
          {
            ...event(2, { runId: 'run-message', threadId: 'thread-http', type: 'RUN_STARTED' }),
            runStage: {
              platformRunId: 'run-message',
              stage: 'calling_tool',
              taskId: 'task:run-message',
            },
          },
          event(3, {
            messageId: 'assistant-1',
            role: 'assistant',
            type: 'TEXT_MESSAGE_START',
          }),
          event(4, {
            delta: '已找到结果',
            messageId: 'assistant-1',
            type: 'TEXT_MESSAGE_CONTENT',
          }),
          event(5, { messageId: 'assistant-1', type: 'TEXT_MESSAGE_END' }),
          event(6, {
            activityType: 'a2ui-surface',
            content: { a2ui_operations: wireCheckpoint.operations },
            messageId: 'assistant-1:activity',
            replace: true,
            type: 'ACTIVITY_SNAPSHOT',
          }),
          event(7, {
            outcome: { type: 'success' },
            runId: 'run-message',
            threadId: 'thread-http',
            type: 'RUN_FINISHED',
          }),
        ].map((delivery) =>
          delivery.deliverySequence === 6
            ? {
                ...delivery,
                actionAuthority: { revision: 2 },
                checkpoint: wireCheckpoint,
                publicationEvidence: {
                  payloadDigest: 'd'.repeat(64),
                  ref: 'urn:test:publication-evidence',
                },
              }
            : delivery,
        ),
        historyHead: {
          cursor: 'history:conversation-http:3',
          generation: 3,
          headSequence: 3,
          mode: 'non_empty',
        },
        platformRunId: 'run-message',
        status: 'finished',
      });
      return;
    }
    if (url.endsWith('/sync') && request.method === 'POST') {
      json(response, {
        activeRunId: 'run-sync',
        events: [
          event(8, { code: 'SYNC_SAFE_ERROR', message: 'SYNC_SAFE_ERROR', type: 'RUN_ERROR' }),
        ],
        historyHead: {
          cursor: 'history:conversation-http:3',
          generation: 3,
          headSequence: 3,
          mode: 'non_empty',
        },
        messages: [
          {
            body: { kind: 'text', text: '查询启用用户' },
            messageId: 'message-1',
            platformRunId: 'run-message',
            role: 'user',
            sequence: 1,
          },
          {
            body: {
              evidence: {
                payloadDigest: 'e'.repeat(64),
                ref: 'urn:test:public-summary-evidence',
              },
              kind: 'text',
              text: '查询完成，共找到 17 条用户数据。',
            },
            messageId: 'assistant-1',
            platformRunId: 'run-message',
            role: 'assistant',
            sequence: 2,
          },
          {
            body: {
              checkpointDigest: wireCheckpoint.checkpointDigest,
              kind: 'activity',
              publicationEvidence: {
                payloadDigest: 'd'.repeat(64),
                ref: 'urn:test:publication-evidence',
              },
              surfaceEpoch: 1,
              surfaceId: 'surface-http',
              surfaceRevision: 1,
            },
            messageId: 'assistant-1:activity',
            platformRunId: 'run-message',
            role: 'assistant',
            sequence: 3,
          },
        ],
      });
      return;
    }
    if (url.endsWith('/cancel') && request.method === 'POST') {
      json(response, { platformRunId: 'run-message', status: 'accepted' });
      return;
    }
    if (url.endsWith('/actions') && request.method === 'POST') {
      if (mode === 'action-error') {
        json(
          response,
          {
            fieldErrors: { spicyLevel: ['请选择辣度'] },
            publicMessage: '请检查表单内容',
            reasonCode: 'FOOD_CUSTOMIZATION_INCOMPLETE',
          },
          400,
        );
        return;
      }
      if (mode === 'action-error-reason-only') {
        json(response, { reasonCode: 'ACTION_REJECTED' }, 400);
        return;
      }
      json(response, { actionAuthority: { revision: 2 }, checkpoint: wireCheckpoint });
      return;
    }
    if (url === '/v1/conversations/conversation-http' && request.method === 'DELETE') {
      json(response, { reasonCode: 'CONVERSATION_CLOSED' });
      return;
    }
    json(response, { reasonCode: 'HTTP_ROUTE_NOT_FOUND' }, 404);
  };
  const server = createServer(handler);
  servers.push(server);
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  const address = server.address();
  if (address === null || typeof address === 'string')
    throw new Error('TEST_SERVER_ADDRESS_INVALID');
  return { baseUrl: `http://127.0.0.1:${address.port}`, requests };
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

function auth() {
  return { credentials: 'omit' as const, headers: { 'x-demo-user': 'demo-user' } };
}

function openInput(baseUrl: string) {
  return {
    auth: auth(),
    clientInstanceId: 'client-http',
    enabledScenariosHint: ['business-search'],
    entrypointId: 'business-search',
    environmentHint: 'development' as const,
    gatewayUrl: baseUrl,
    localeHint: 'zh-CN' as const,
    origin,
    projectIdHint: 'react-demo',
    themeProfileIdHint: 'mesh-default',
    timeZoneHint: 'Asia/Shanghai',
  };
}

describe('React HTTP/SSE conversation adapter', () => {
  it('parses safe structured Action failures for field-level feedback', async () => {
    const fixture = await startFixture('action-error');
    const gateway = createHttpConversationGateway({ fetch });
    const conversation = await gateway.openConversation(openInput(fixture.baseUrl));
    const request = gateway.dispatchAction({
      action: {
        context: {},
        name: 'quote.refresh',
        sourceComponentId: 'quote-button',
        surfaceId: 'surface-http',
        timestamp: '2026-08-17T08:00:00.000Z',
      },
      actionAuthority: conversation.actionAuthority,
      auth: auth(),
      conversationId: conversation.conversationId,
      gatewayUrl: fixture.baseUrl,
    });
    await expect(request).rejects.toMatchObject({
      failure: {
        fieldErrors: { spicyLevel: ['请选择辣度'] },
        publicMessage: '请检查表单内容',
        reasonCode: 'FOOD_CUSTOMIZATION_INCOMPLETE',
      },
      message: '请检查表单内容',
      name: 'HostActionResponseError',
    });
  });

  it('falls back to a bounded reason code when no public failure detail is returned', async () => {
    const fixture = await startFixture('action-error-reason-only');
    const gateway = createHttpConversationGateway({ fetch });
    const conversation = await gateway.openConversation(openInput(fixture.baseUrl));

    await expect(
      gateway.dispatchAction({
        action: {
          context: {},
          name: 'quote.refresh',
          sourceComponentId: 'quote-button',
          surfaceId: 'surface-http',
          timestamp: '2026-08-17T08:00:00.000Z',
        },
        actionAuthority: conversation.actionAuthority,
        auth: auth(),
        conversationId: conversation.conversationId,
        gatewayUrl: fixture.baseUrl,
      }),
    ).rejects.toMatchObject({
      failure: { reasonCode: 'ACTION_REJECTED' },
      message: 'ACTION_REJECTED',
    });
  });
  it('implements the complete HostConversationGatewayPort against a real HTTP fixture', async () => {
    const fixture = await startFixture('normal');
    const gateway = createHttpConversationGateway({
      fetch: (url, init) => fetch(url, init),
      reconnectDelayMs: 5,
    });
    const conversation = await gateway.openConversation(openInput(fixture.baseUrl));
    expect(conversation.conversationHistoryHead.mode).toBe('empty');

    const streamed: HostConversationDeliveredEvent[] = [];
    const unsubscribe = await gateway.subscribeConversationEvents({
      auth: auth(),
      clientInstanceId: 'client-http',
      conversationId: conversation.conversationId,
      gatewayUrl: fixture.baseUrl,
      onEvent: (value) => streamed.push(value),
    });
    await expect.poll(() => streamed.length).toBe(1);
    unsubscribe();

    const message = await gateway.sendMessage({
      auth: auth(),
      baseHistoryCursor: conversation.conversationHistoryHead.cursor,
      clientInstanceId: 'client-http',
      content: '查询启用用户',
      conversationId: conversation.conversationId,
      gatewayUrl: fixture.baseUrl,
      messageId: 'message-1',
      platformRunId: 'run-message',
    });
    expect(message.events).toHaveLength(6);
    expect(message.events[0]?.runStage).toEqual({
      platformRunId: 'run-message',
      stage: 'calling_tool',
      taskId: 'task:run-message',
    });
    expect(message.historyHead.headSequence).toBe(3);

    const synced = await gateway.syncConversation({
      auth: auth(),
      clientInstanceId: 'client-http',
      conversationId: conversation.conversationId,
      gatewayUrl: fixture.baseUrl,
      historyCursor: message.historyHead.cursor,
      lastSeenEventSequence: 7,
    });
    expect(synced.messages[0]?.body).toEqual({ kind: 'text', text: '查询启用用户' });
    expect(synced.messages[1]?.body).toMatchObject({
      evidence: { ref: 'urn:test:public-summary-evidence' },
      kind: 'text',
      text: '查询完成，共找到 17 条用户数据。',
    });
    expect(synced.messages[2]?.body.kind).toBe('activity');
    expect(synced.activeRunId).toBe('run-sync');

    await expect(
      gateway.cancelConversationRun({
        auth: auth(),
        clientInstanceId: 'client-http',
        conversationId: conversation.conversationId,
        gatewayUrl: fixture.baseUrl,
        requestId: 'cancel-1',
        targetRunId: 'run-message',
      }),
    ).resolves.toEqual({ platformRunId: 'run-message', status: 'accepted' });

    const action = await gateway.dispatchAction({
      action: {
        context: { page: 2 },
        name: 'results.next',
        sourceComponentId: 'next',
        surfaceId: 'surface-http',
        timestamp: '2026-08-16T03:30:00+08:00',
      },
      actionAuthority: { revision: 1 },
      auth: auth(),
      conversationId: conversation.conversationId,
      gatewayUrl: fixture.baseUrl,
    });
    expect(action.checkpoint?.surfaceRevision).toBe(1);

    await gateway.closeConversation?.({
      auth: auth(),
      conversationId: conversation.conversationId,
      gatewayUrl: fixture.baseUrl,
    });
    expect(fixture.requests.map(({ method, url }) => `${method} ${url}`)).toEqual(
      expect.arrayContaining([
        'POST /v1/conversations',
        'POST /v1/conversations/conversation-http/messages',
        'POST /v1/conversations/conversation-http/sync',
        'POST /v1/conversations/conversation-http/runs/run-message/cancel',
        'POST /v1/conversations/conversation-http/actions',
        'DELETE /v1/conversations/conversation-http',
      ]),
    );
  });

  it('reconnects SSE with the last committed delivery sequence and supports disposal', async () => {
    const fixture = await startFixture('reconnect');
    const gateway = createHttpConversationGateway({
      fetch: (url, init) => fetch(url, init),
      reconnectDelayMs: 1,
    });
    const conversation = await gateway.openConversation(openInput(fixture.baseUrl));
    const sequences: number[] = [];
    let unsubscribe: () => void = () => undefined;
    unsubscribe = await gateway.subscribeConversationEvents({
      auth: auth(),
      clientInstanceId: 'client-http',
      conversationId: conversation.conversationId,
      gatewayUrl: fixture.baseUrl,
      onEvent: (value) => {
        sequences.push(value.deliverySequence);
        if (value.deliverySequence === 2) unsubscribe();
      },
    });
    await expect.poll(() => sequences).toEqual([1, 2]);
    expect(fixture.requests.filter(({ url }) => url.includes('/events?'))[1]?.lastEventId).toBe(
      '1',
    );
  });

  it('fails closed on malformed responses and invalid local configuration', async () => {
    const fixture = await startFixture('malformed');
    const gateway = createHttpConversationGateway({ fetch: (url, init) => fetch(url, init) });
    await expect(gateway.openConversation(openInput(fixture.baseUrl))).rejects.toThrow(
      'unknown field',
    );
    expect(() => createHttpConversationGateway({ reconnectDelayMs: -1 })).toThrow(
      'HOST_GATEWAY_RECONNECT_DELAY_INVALID',
    );
    await expect(
      gateway.subscribeConversationEvents({
        auth: auth(),
        clientInstanceId: 'client-http',
        conversationId: 'not-open',
        gatewayUrl: fixture.baseUrl,
        onEvent: () => undefined,
      }),
    ).rejects.toThrow('HOST_GATEWAY_CONVERSATION_NOT_OPEN');
  });
});
