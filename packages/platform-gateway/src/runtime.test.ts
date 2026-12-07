import {
  digestCheckpointOperations,
  digestJson,
  parseJsonObject,
  type A2uiServerMessage,
  type HostAuthCredential,
  type HostGatewayOpenRequest,
  type HostResolvedPresentation,
  type WireCheckpoint,
} from '@a2ui-mesh/contracts';
import type {
  EntrypointBindingDefinition,
  RegisteredEntrypointBinding,
  ScenarioPrincipal,
  TenantPartitionKey,
} from '@a2ui-mesh/scenario-runtime';
import { describe, expect, it } from 'vitest';

import type { PlatformGatewayError } from './errors.js';
import { PlatformGateway } from './runtime.js';
import type {
  PlatformGatewayAuthResolver,
  PlatformConversationResponder,
  PlatformGatewayRoute,
  PlatformScenarioEndpoint,
} from './types.js';

const gatewayUrl = 'https://mesh.example';

const projectA: TenantPartitionKey = {
  environment: 'test',
  organizationId: 'org-local',
  projectId: 'project-a',
  tenantId: 'tenant-a',
};

const projectB: TenantPartitionKey = {
  environment: 'test',
  organizationId: 'org-local',
  projectId: 'project-b',
  tenantId: 'tenant-b',
};

function principal(
  id: string,
  partition: TenantPartitionKey,
  overrides: Partial<ScenarioPrincipal> = {},
): ScenarioPrincipal {
  return {
    authEpoch: 1,
    authSessionId: `auth-${id}`,
    clientInstanceId: `client-${id}`,
    partition,
    userId: `user-${id}`,
    ...overrides,
  };
}

function credential(id: string): HostAuthCredential {
  return { credentials: 'omit', headers: { 'x-principal-id': id } };
}

async function binding(
  partition: TenantPartitionKey,
  entrypointId: string,
  registrationId: string,
): Promise<RegisteredEntrypointBinding> {
  const payload: EntrypointBindingDefinition = {
    agentId: 'agent-directory',
    allowedOrigins: ['https://host.example'],
    entryMode: 'explicit_menu',
    entrypointId,
    partition,
    registrationId,
    status: 'active',
    threadPolicy: 'resume_same_registration_only',
  };
  const payloadDigest = await digestJson(parseJsonObject(payload));
  return { payload, payloadDigest, ref: `urn:test:entrypoint:${payloadDigest}` };
}

async function checkpoint(surfaceId: string, revision = 1): Promise<WireCheckpoint> {
  const operations: A2uiServerMessage[] = [
    {
      version: 'v0.9',
      createSurface: {
        catalogId: 'urn:a2ui-mesh:catalog:react-antd:wire-a:1',
        sendDataModel: false,
        surfaceId,
      },
    },
    {
      version: 'v0.9',
      updateComponents: {
        components: [
          {
            children: ['message'],
            component: 'Column',
            id: 'root',
          },
          {
            component: 'Text',
            id: 'message',
            text: { path: '/message' },
          },
        ],
        surfaceId,
      },
    },
    {
      version: 'v0.9',
      updateDataModel: {
        path: '/',
        surfaceId,
        value: { message: `${surfaceId}:${revision}` },
      },
    },
  ];
  return {
    catalogId: 'urn:a2ui-mesh:catalog:react-antd:wire-a:1',
    checkpointDigest: await digestCheckpointOperations(operations),
    operations,
    surfaceEpoch: 1,
    surfaceId,
    surfaceRevision: revision,
  };
}

class Endpoint implements PlatformScenarioEndpoint {
  readonly registrationId: string;
  readonly #fixedSurfaceId: string | undefined;
  closed = 0;
  #revision = 1;

  constructor(registrationId: string, fixedSurfaceId?: string) {
    this.registrationId = registrationId;
    this.#fixedSurfaceId = fixedSurfaceId;
  }

  async open(input: Parameters<PlatformScenarioEndpoint['open']>[0]) {
    const suffix = `${input.principal.partition.projectId}-${this.registrationId}`;
    const threadId = input.request.existingThreadId ?? `thread-${suffix}`;
    this.#revision = 1;
    return {
      actionAuthority: { conversation: `conversation-${suffix}`, revision: this.#revision },
      checkpoint: await checkpoint(this.#fixedSurfaceId ?? `surface-${suffix}`, this.#revision),
      conversationId: `conversation-${suffix}`,
      entrypointId: input.binding.payload.entrypointId,
      registrationId: this.registrationId,
      threadId,
    };
  }

  async dispatch(input: Parameters<PlatformScenarioEndpoint['dispatch']>[0]) {
    this.#revision += 1;
    const surfaceId = this.#fixedSurfaceId ?? `surface-${input.conversationId}-${this.#revision}`;
    return {
      actionAuthority: { conversation: input.conversationId, revision: this.#revision },
      checkpoint: await checkpoint(surfaceId, this.#revision),
    };
  }

  close() {
    this.closed += 1;
    return Promise.resolve();
  }
}

function authResolver(
  principals: Readonly<Record<string, ScenarioPrincipal>>,
): PlatformGatewayAuthResolver {
  return {
    authenticate: ({ auth }) => {
      const id = auth.headers['x-principal-id'];
      const resolved = id === undefined ? undefined : principals[id];
      if (resolved === undefined) return Promise.reject(new Error('AUTH_DENIED'));
      return Promise.resolve(structuredClone(resolved));
    },
  };
}

const presentation: HostResolvedPresentation = {
  colorScheme: 'light',
  density: 'comfortable',
  locale: 'zh-CN',
  localizationProfilePayloadDigest: '1'.repeat(64),
  themeProfilePayloadDigest: '2'.repeat(64),
  timeZone: 'Asia/Shanghai',
};

function openRequest(
  principalId: string,
  entrypointId: string,
  partition: TenantPartitionKey,
  existingThreadId?: string,
): HostGatewayOpenRequest {
  return {
    auth: credential(principalId),
    clientInstanceId: `client-${principalId}`,
    enabledScenariosHint: [],
    entrypointId,
    environmentHint: partition.environment,
    gatewayUrl,
    localeHint: 'zh-CN',
    origin: 'https://host.example/menu',
    projectIdHint: partition.projectId,
    themeProfileIdHint: 'ocean',
    timeZoneHint: 'Asia/Shanghai',
    ...(existingThreadId === undefined ? {} : { existingThreadId }),
  };
}

async function route(
  partition: TenantPartitionKey,
  entrypointId: string,
  registrationId: string,
  endpoint: PlatformScenarioEndpoint = new Endpoint(registrationId),
): Promise<PlatformGatewayRoute> {
  return {
    binding: await binding(partition, entrypointId, registrationId),
    endpoint,
    scenarioId: registrationId,
  };
}

function expectCode(promise: Promise<unknown>, code: PlatformGatewayError['code']) {
  return expect(promise).rejects.toMatchObject({ code });
}

describe('PlatformGateway', () => {
  it('rejects concurrent Actions and non-monotonic endpoint Checkpoints', async () => {
    const aliceA = principal('alice-a', projectA);
    let releaseDispatch: (() => void) | undefined;
    let markDispatchStarted: (() => void) | undefined;
    const dispatchStarted = new Promise<void>((resolve) => {
      markDispatchStarted = resolve;
    });
    let revision = 1;
    const endpoint: PlatformScenarioEndpoint = {
      registrationId: 'serialized-v1',
      open: async (input) => ({
        actionAuthority: { revision },
        checkpoint: await checkpoint('serialized-surface', revision),
        conversationId: 'serialized-conversation',
        entrypointId: input.binding.payload.entrypointId,
        registrationId: 'serialized-v1',
        threadId: 'serialized-thread',
      }),
      dispatch: async () => {
        markDispatchStarted?.();
        await new Promise<void>((resolve) => {
          releaseDispatch = resolve;
        });
        revision += 1;
        return {
          actionAuthority: { revision },
          checkpoint: await checkpoint('serialized-surface', revision),
        };
      },
    };
    const gateway = await PlatformGateway.create({
      auth: authResolver({ 'alice-a': aliceA }),
      gatewayUrl,
      presentation: { resolve: () => Promise.resolve(presentation) },
      routes: [await route(projectA, 'serialized', endpoint.registrationId, endpoint)],
    });
    const opened = await gateway.openConversation(openRequest('alice-a', 'serialized', projectA));
    const action = {
      context: {},
      name: 'fixture.refresh',
      sourceComponentId: 'refresh',
      surfaceId: opened.checkpoint.surfaceId,
      timestamp: '2026-08-14T00:00:00.000Z',
    };
    const input = {
      action,
      actionAuthority: opened.actionAuthority,
      auth: credential('alice-a'),
      conversationId: opened.conversationId,
      gatewayUrl,
    };
    const first = gateway.dispatchAction(input);
    await dispatchStarted;
    await expectCode(gateway.dispatchAction(input), 'ACTION_IN_PROGRESS');
    if (releaseDispatch === undefined) throw new Error('dispatch release was not installed');
    releaseDispatch();
    await expect(first).resolves.toMatchObject({ checkpoint: { surfaceRevision: 2 } });

    const staleEndpoint: PlatformScenarioEndpoint = {
      open: (openInput) => endpoint.open(openInput),
      registrationId: endpoint.registrationId,
      dispatch: async () => ({
        actionAuthority: { revision: 3 },
        checkpoint: await checkpoint('serialized-surface', 1),
      }),
    };
    const staleGateway = await PlatformGateway.create({
      auth: authResolver({ 'alice-a': aliceA }),
      gatewayUrl,
      presentation: { resolve: () => Promise.resolve(presentation) },
      routes: [await route(projectA, 'stale', endpoint.registrationId, staleEndpoint)],
    });
    const staleOpened = await staleGateway.openConversation(
      openRequest('alice-a', 'stale', projectA),
    );
    await expectCode(
      staleGateway.dispatchAction({
        ...input,
        action: { ...action, surfaceId: staleOpened.checkpoint.surfaceId },
        actionAuthority: staleOpened.actionAuthority,
        conversationId: staleOpened.conversationId,
      }),
      'ENDPOINT_RESPONSE_INVALID',
    );
  });

  it('routes server-registered entrypoints and isolates registrations and partitions', async () => {
    const aliceA = principal('alice-a', projectA);
    const bobB = principal('bob-b', projectB);
    const primary = new Endpoint('primary-v1');
    const secondary = new Endpoint('secondary-v1');
    const projectBFood = new Endpoint('food-order-project-b');
    const gateway = await PlatformGateway.create({
      auth: authResolver({ 'alice-a': aliceA, 'bob-b': bobB }),
      gatewayUrl,
      presentation: { resolve: () => Promise.resolve(presentation) },
      routes: [
        await route(projectA, 'primary-entry', primary.registrationId, primary),
        await route(projectA, 'secondary-entry', secondary.registrationId, secondary),
        await route(projectB, 'food-order', projectBFood.registrationId, projectBFood),
      ],
    });

    const userConversation = await gateway.openConversation(
      openRequest('alice-a', 'primary-entry', projectA),
    );
    expect(userConversation.registrationId).toBe('primary-v1');
    expect(userConversation.resolvedPresentation).toEqual(presentation);
    await expectCode(
      gateway.openConversation(
        openRequest('alice-a', 'secondary-entry', projectA, userConversation.threadId),
      ),
      'THREAD_REGISTRATION_CONFLICT',
    );

    const projectBConversation = await gateway.openConversation(
      openRequest('bob-b', 'food-order', projectB),
    );
    await expectCode(
      gateway.dispatchAction({
        action: {
          context: {},
          name: 'fixture.refresh',
          sourceComponentId: 'refresh',
          surfaceId: projectBConversation.checkpoint.surfaceId,
          timestamp: '2026-08-14T00:00:00.000Z',
        },
        actionAuthority: userConversation.actionAuthority,
        auth: credential('alice-a'),
        conversationId: userConversation.conversationId,
        gatewayUrl,
      }),
      'SURFACE_NOT_CURRENT',
    );
    await expectCode(
      gateway.dispatchAction({
        action: {
          context: {},
          name: 'fixture.refresh',
          sourceComponentId: 'refresh',
          surfaceId: userConversation.checkpoint.surfaceId,
          timestamp: '2026-08-14T00:00:00.000Z',
        },
        actionAuthority: userConversation.actionAuthority,
        auth: credential('bob-b'),
        conversationId: userConversation.conversationId,
        gatewayUrl,
      }),
      'CONVERSATION_NOT_FOUND',
    );
    await expectCode(
      gateway.dispatchAction({
        action: {
          context: {},
          name: 'fixture.refresh',
          sourceComponentId: 'refresh',
          surfaceId: userConversation.checkpoint.surfaceId,
          timestamp: '2026-08-14T00:00:00.000Z',
        },
        actionAuthority: { forged: true },
        auth: credential('alice-a'),
        conversationId: userConversation.conversationId,
        gatewayUrl,
      }),
      'ACTION_AUTHORITY_INVALID',
    );

    const updated = await gateway.dispatchAction({
      action: {
        context: {},
        name: 'fixture.refresh',
        sourceComponentId: 'refresh',
        surfaceId: userConversation.checkpoint.surfaceId,
        timestamp: '2026-08-14T00:00:00.000Z',
      },
      actionAuthority: userConversation.actionAuthority,
      auth: credential('alice-a'),
      conversationId: userConversation.conversationId,
      gatewayUrl,
    });
    expect(updated.checkpoint?.surfaceRevision).toBe(2);
  });

  it('rejects client scope hints, unknown routes, route drift and surface collisions', async () => {
    const aliceA = principal('alice-a', projectA);
    const first = new Endpoint('primary-v1', 'shared-surface');
    const second = new Endpoint('secondary-v1', 'shared-surface');
    const primaryRoute = await route(projectA, 'primary', first.registrationId, first);
    const gateway = await PlatformGateway.create({
      auth: authResolver({ 'alice-a': aliceA }),
      gatewayUrl,
      presentation: { resolve: () => Promise.resolve(presentation) },
      routes: [primaryRoute, await route(projectA, 'secondary', second.registrationId, second)],
    });

    await expectCode(
      gateway.openConversation({
        ...openRequest('alice-a', 'primary', projectA),
        projectIdHint: 'project-b',
      }),
      'PROJECT_SCOPE_MISMATCH',
    );
    await expectCode(
      gateway.openConversation(openRequest('alice-a', 'missing', projectA)),
      'ENTRYPOINT_NOT_FOUND',
    );
    await expectCode(
      gateway.openConversation({
        ...openRequest('alice-a', 'primary', projectA),
        origin: 'https://forged.example',
      }),
      'ENTRYPOINT_ORIGIN_DENIED',
    );
    await gateway.openConversation(openRequest('alice-a', 'primary', projectA));
    await expectCode(
      gateway.openConversation(openRequest('alice-a', 'secondary', projectA)),
      'SURFACE_CONFLICT',
    );

    await expectCode(
      PlatformGateway.create({
        auth: authResolver({ 'alice-a': aliceA }),
        gatewayUrl,
        presentation: { resolve: () => Promise.resolve(presentation) },
        routes: [
          {
            ...primaryRoute,
            binding: { ...primaryRoute.binding, payloadDigest: '0'.repeat(64) },
          },
        ],
      }),
      'INVALID_ROUTE',
    );
  });

  it('closes, rejects late actions and recovers only the same registration scope', async () => {
    const aliceA = principal('alice-a', projectA);
    const endpoint = new Endpoint('users-v1');
    const gateway = await PlatformGateway.create({
      auth: authResolver({ 'alice-a': aliceA }),
      gatewayUrl,
      presentation: { resolve: () => Promise.resolve(presentation) },
      routes: [await route(projectA, 'users', endpoint.registrationId, endpoint)],
    });
    const opened = await gateway.openConversation(openRequest('alice-a', 'users', projectA));
    await gateway.closeConversation({
      auth: credential('alice-a'),
      conversationId: opened.conversationId,
      gatewayUrl,
    });
    expect(endpoint.closed).toBe(1);
    await expectCode(
      gateway.dispatchAction({
        action: {
          context: {},
          name: 'users.refresh',
          sourceComponentId: 'refresh',
          surfaceId: opened.checkpoint.surfaceId,
          timestamp: '2026-08-14T00:00:00.000Z',
        },
        actionAuthority: opened.actionAuthority,
        auth: credential('alice-a'),
        conversationId: opened.conversationId,
        gatewayUrl,
      }),
      'CONVERSATION_CLOSED',
    );
    const recovered = await gateway.openConversation(
      openRequest('alice-a', 'users', projectA, opened.threadId),
    );
    expect(recovered.conversationId).toBe(opened.conversationId);
    expect(recovered.threadId).toBe(opened.threadId);
  });
});

describe('PlatformGateway conversation wire', () => {
  async function conversationGateway(responder: PlatformConversationResponder) {
    const aliceA = principal('alice-a', projectA);
    return PlatformGateway.create({
      auth: authResolver({ 'alice-a': aliceA }),
      clock: { now: () => new Date('2026-08-15T00:00:00.000Z') },
      conversationResponder: responder,
      gatewayUrl,
      presentation: { resolve: () => Promise.resolve(presentation) },
      routes: [await route(projectA, 'conversation', 'conversation-v1')],
    });
  }

  it('publishes one finite text and A2UI Activity Run and replays committed state', async () => {
    let calls = 0;
    const gateway = await conversationGateway({
      respond: async () => {
        calls += 1;
        return {
          assistantMessageId: 'assistant-1',
          checkpoint: await checkpoint('conversation-surface', 2),
          publicationEvidence: {
            ref: 'urn:test:generative-publication:run-1',
            payloadDigest: '9'.repeat(64),
          },
          text: '请选择菜品',
        };
      },
    });
    const opened = await gateway.openConversation(openRequest('alice-a', 'conversation', projectA));
    expect(opened.conversationHistoryHead).toMatchObject({
      mode: 'empty',
      generation: 0,
      headSequence: 0,
    });
    const observed: string[] = [];
    const unsubscribe = await gateway.subscribeConversationEvents({
      auth: credential('alice-a'),
      clientInstanceId: 'client-alice-a',
      conversationId: opened.conversationId,
      gatewayUrl,
      onEvent: ({ event }) => observed.push(event.type),
    });
    const input = {
      auth: credential('alice-a'),
      baseHistoryCursor: opened.conversationHistoryHead.cursor,
      clientInstanceId: 'client-alice-a',
      content: '我要点餐',
      conversationId: opened.conversationId,
      gatewayUrl,
      messageId: 'message-1',
      platformRunId: 'run-1',
    };
    const result = await gateway.sendMessage(input);
    expect(result.status).toBe('finished');
    expect(result.events.map(({ event }) => event.type)).toEqual([
      'RUN_STARTED',
      'TEXT_MESSAGE_START',
      'TEXT_MESSAGE_CONTENT',
      'TEXT_MESSAGE_END',
      'ACTIVITY_SNAPSHOT',
      'RUN_FINISHED',
    ]);
    expect(observed).toEqual(result.events.map(({ event }) => event.type));
    expect(result.events[4]?.event).toMatchObject({
      type: 'ACTIVITY_SNAPSHOT',
      activityType: 'a2ui-surface',
      replace: true,
    });
    expect(result.events[4]?.publicationEvidence).toEqual({
      ref: 'urn:test:generative-publication:run-1',
      payloadDigest: '9'.repeat(64),
    });

    const synced = await gateway.syncConversation({
      auth: credential('alice-a'),
      clientInstanceId: 'client-alice-a',
      conversationId: opened.conversationId,
      gatewayUrl,
      historyCursor: opened.conversationHistoryHead.cursor,
      lastSeenEventSequence: 0,
    });
    expect(synced.messages.map(({ role }) => role)).toEqual(['user', 'assistant', 'assistant']);
    expect(synced.messages[2]?.body).toMatchObject({
      kind: 'activity',
      publicationEvidence: {
        ref: 'urn:test:generative-publication:run-1',
        payloadDigest: '9'.repeat(64),
      },
      surfaceId: 'conversation-surface',
    });
    expect(synced.events).toEqual(result.events);
    expect(synced.activeRunId).toBeUndefined();

    const duplicate = await gateway.sendMessage(input);
    expect(duplicate.status).toBe('duplicate');
    expect(duplicate.events).toEqual(result.events);
    expect(calls).toBe(1);
    unsubscribe();
  });

  it('fails closed for changed duplicate messages and stale or unknown cursors', async () => {
    const gateway = await conversationGateway({
      respond: () => Promise.resolve({ assistantMessageId: 'assistant-1', text: '完成' }),
    });
    const opened = await gateway.openConversation(openRequest('alice-a', 'conversation', projectA));
    const base = {
      auth: credential('alice-a'),
      baseHistoryCursor: opened.conversationHistoryHead.cursor,
      clientInstanceId: 'client-alice-a',
      content: '原始消息',
      conversationId: opened.conversationId,
      gatewayUrl,
      messageId: 'message-1',
      platformRunId: 'run-1',
    };
    await gateway.sendMessage(base);
    await expectCode(
      gateway.sendMessage({ ...base, content: '冲突消息' }),
      'MESSAGE_ID_DIGEST_CONFLICT',
    );
    await expectCode(
      gateway.sendMessage({ ...base, messageId: 'message-2', platformRunId: 'run-2' }),
      'HISTORY_CURSOR_STALE',
    );
    await expectCode(
      gateway.syncConversation({
        auth: credential('alice-a'),
        clientInstanceId: 'client-alice-a',
        conversationId: opened.conversationId,
        gatewayUrl,
        historyCursor: 'unknown-cursor',
        lastSeenEventSequence: 0,
      }),
      'HISTORY_CURSOR_UNKNOWN',
    );
  });

  it('cancels one active deterministic response without emitting a non-standard terminal', async () => {
    let responderStarted: (() => void) | undefined;
    const started = new Promise<void>((resolve) => {
      responderStarted = resolve;
    });
    const gateway = await conversationGateway({
      respond: ({ signal }) => {
        responderStarted?.();
        return new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(new Error('aborted')), { once: true });
        });
      },
    });
    const opened = await gateway.openConversation(openRequest('alice-a', 'conversation', projectA));
    const sending = gateway.sendMessage({
      auth: credential('alice-a'),
      baseHistoryCursor: opened.conversationHistoryHead.cursor,
      clientInstanceId: 'client-alice-a',
      content: '慢请求',
      conversationId: opened.conversationId,
      gatewayUrl,
      messageId: 'message-1',
      platformRunId: 'run-1',
    });
    await started;
    const cancelled = await gateway.cancelConversationRun({
      auth: credential('alice-a'),
      clientInstanceId: 'client-alice-a',
      conversationId: opened.conversationId,
      gatewayUrl,
      requestId: 'cancel-1',
      targetRunId: 'run-1',
    });
    expect(cancelled.status).toBe('accepted');
    const result = await sending;
    expect(result.status).toBe('cancelled');
    expect(result.events.map(({ event }) => event.type)).toEqual(['RUN_STARTED', 'RUN_FINISHED']);
    expect(result.events[1]?.event).toMatchObject({
      type: 'RUN_FINISHED',
      outcome: { type: 'success' },
    });
    await expectCode(
      gateway.cancelConversationRun({
        auth: credential('alice-a'),
        clientInstanceId: 'client-alice-a',
        conversationId: opened.conversationId,
        gatewayUrl,
        requestId: 'cancel-2',
        targetRunId: 'run-1',
      }),
      'RUN_ALREADY_TERMINAL',
    );
  });

  it('turns deterministic responder and subscriber failures into recoverable wire behavior', async () => {
    const gateway = await conversationGateway({
      respond: () => Promise.reject(new Error('deterministic failure')),
    });
    const opened = await gateway.openConversation(openRequest('alice-a', 'conversation', projectA));
    await gateway.subscribeConversationEvents({
      auth: credential('alice-a'),
      clientInstanceId: 'client-alice-a',
      conversationId: opened.conversationId,
      gatewayUrl,
      onEvent: () => {
        throw new Error('subscriber crashed');
      },
    });
    const result = await gateway.sendMessage({
      auth: credential('alice-a'),
      baseHistoryCursor: opened.conversationHistoryHead.cursor,
      clientInstanceId: 'client-alice-a',
      content: '触发错误',
      conversationId: opened.conversationId,
      gatewayUrl,
      messageId: 'message-1',
      platformRunId: 'run-1',
    });
    expect(result.status).toBe('error');
    expect(result.events.map(({ event }) => event.type)).toEqual(['RUN_STARTED', 'RUN_ERROR']);
  });

  it('supports an Activity-only response and rejects an empty responder result', async () => {
    const activityGateway = await conversationGateway({
      respond: async () => ({
        assistantMessageId: 'activity-only',
        checkpoint: await checkpoint('activity-only-surface', 2),
      }),
    });
    const opened = await activityGateway.openConversation(
      openRequest('alice-a', 'conversation', projectA),
    );
    const base = {
      auth: credential('alice-a'),
      baseHistoryCursor: opened.conversationHistoryHead.cursor,
      clientInstanceId: 'client-alice-a',
      content: '只显示界面',
      conversationId: opened.conversationId,
      gatewayUrl,
      messageId: 'message-1',
      platformRunId: 'run-1',
    };
    const result = await activityGateway.sendMessage(base);
    expect(result.events.map(({ event }) => event.type)).toEqual([
      'RUN_STARTED',
      'ACTIVITY_SNAPSHOT',
      'RUN_FINISHED',
    ]);

    const emptyGateway = await conversationGateway({
      respond: () => Promise.resolve({ assistantMessageId: 'empty' }),
    });
    const emptyOpened = await emptyGateway.openConversation(
      openRequest('alice-a', 'conversation', projectA),
    );
    const empty = await emptyGateway.sendMessage({
      ...base,
      baseHistoryCursor: emptyOpened.conversationHistoryHead.cursor,
      conversationId: emptyOpened.conversationId,
    });
    expect(empty.status).toBe('error');
    expect(empty.events.at(-1)?.event).toMatchObject({
      type: 'RUN_ERROR',
      code: 'ENDPOINT_RESPONSE_INVALID',
    });
  });

  it('requires an activated deterministic responder and current authenticated client', async () => {
    const aliceA = principal('alice-a', projectA);
    const gateway = await PlatformGateway.create({
      auth: authResolver({ 'alice-a': aliceA }),
      gatewayUrl,
      presentation: { resolve: () => Promise.resolve(presentation) },
      routes: [await route(projectA, 'conversation', 'conversation-v1')],
    });
    const opened = await gateway.openConversation(openRequest('alice-a', 'conversation', projectA));
    const input = {
      auth: credential('alice-a'),
      baseHistoryCursor: opened.conversationHistoryHead.cursor,
      clientInstanceId: 'client-alice-a',
      content: '消息',
      conversationId: opened.conversationId,
      gatewayUrl,
      messageId: 'message-1',
      platformRunId: 'run-1',
    };
    await expectCode(gateway.sendMessage(input), 'CONVERSATION_MESSAGES_UNSUPPORTED');
    await expectCode(
      gateway.sendMessage({ ...input, clientInstanceId: 'forged-client' }),
      'AUTH_SCOPE_MISMATCH',
    );
  });
});
