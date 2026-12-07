import {
  expectArray,
  expectIsoDateTime,
  expectLiteral,
  expectRecord,
  expectSafeInteger,
  expectString,
  expectStringMatching,
  FORM_FIELD_KEY_PATTERN_SOURCE,
  parseA2uiOperations,
  parseJsonObject,
  validateWireCheckpoint,
  type ArtifactIdentity,
  type HostConversationDeliveredEvent,
  type HostConversationGatewayConversation,
  type HostConversationGatewayPort,
  type HostConversationHistoryHead,
  type HostConversationHistoryMessage,
  type HostConversationRunStageSidecar,
  type HostConversationWireEvent,
  type HostGatewayMessageResult,
  type HostGatewaySyncResult,
  type HostActionFailure,
  type HostResolvedPresentation,
  type JsonObject,
} from '@a2ui-mesh/contracts';

type HostFetch = (url: string, init: RequestInit) => Promise<Response>;

const digestPattern = /^[a-f0-9]{64}$/u;
const formFieldKeyPattern = new RegExp(FORM_FIELD_KEY_PATTERN_SOURCE, 'u');
const MAX_FIELD_ERROR_COUNT = 32;
const MAX_MESSAGES_PER_FIELD = 8;
const MAX_PUBLIC_ERROR_LENGTH = 240;

/** Structured, public-only Action rejection returned by the Host Gateway. */
export class HostActionResponseError extends Error {
  readonly failure: HostActionFailure;

  constructor(failure: HostActionFailure) {
    super(failure.publicMessage ?? failure.reasonCode);
    this.name = 'HostActionResponseError';
    this.failure = failure;
  }
}

function parseActionFailure(value: unknown): HostActionFailure {
  const record = expectRecord(
    value,
    '$',
    ['fieldErrors', 'publicMessage', 'reasonCode'],
    ['reasonCode'],
  );
  const fieldErrorsValue = record['fieldErrors'];
  let fieldErrors: HostActionFailure['fieldErrors'];
  if (fieldErrorsValue !== undefined) {
    if (
      typeof fieldErrorsValue !== 'object' ||
      fieldErrorsValue === null ||
      Array.isArray(fieldErrorsValue)
    ) {
      throw new Error('HOST_GATEWAY_RESPONSE_INVALID');
    }
    const entries = Object.fromEntries(Object.entries(fieldErrorsValue));
    if (Object.keys(entries).length > MAX_FIELD_ERROR_COUNT) {
      throw new Error('HOST_GATEWAY_RESPONSE_INVALID');
    }
    const parsed: Record<string, readonly string[]> = {};
    for (const [fieldKey, messages] of Object.entries(entries)) {
      if (!formFieldKeyPattern.test(fieldKey)) {
        throw new Error('HOST_GATEWAY_RESPONSE_INVALID');
      }
      const messageList = expectArray(messages, `$/fieldErrors/${fieldKey}`);
      if (messageList.length > MAX_MESSAGES_PER_FIELD) {
        throw new Error('HOST_GATEWAY_RESPONSE_INVALID');
      }
      parsed[fieldKey] = messageList.map((message, index) => {
        const parsedMessage = expectString(message, `$/fieldErrors/${fieldKey}/${index}`);
        if (parsedMessage.length === 0 || parsedMessage.length > MAX_PUBLIC_ERROR_LENGTH) {
          throw new Error('HOST_GATEWAY_RESPONSE_INVALID');
        }
        return parsedMessage;
      });
    }
    fieldErrors = parsed;
  }
  const publicMessage = record['publicMessage'];
  if (publicMessage !== undefined && typeof publicMessage !== 'string') {
    throw new Error('HOST_GATEWAY_RESPONSE_INVALID');
  }
  if (
    typeof publicMessage === 'string' &&
    (publicMessage.length === 0 || publicMessage.length > MAX_PUBLIC_ERROR_LENGTH)
  ) {
    throw new Error('HOST_GATEWAY_RESPONSE_INVALID');
  }
  return {
    ...(fieldErrors === undefined ? {} : { fieldErrors }),
    ...(publicMessage === undefined ? {} : { publicMessage }),
    reasonCode: requiredString(record, 'reasonCode', '$'),
  };
}

export interface HttpConversationGatewayOptions {
  readonly fetch?: HostFetch;
  readonly reconnectDelayMs?: number;
}

interface ConversationCursor {
  historyCursor: string;
  lastSeenEventSequence: number;
}

function requiredString(record: Record<string, unknown>, key: string, path: string): string {
  return expectString(record[key], `${path}/${key}`);
}

function parseIdentity(value: unknown, path: string): ArtifactIdentity {
  const record = expectRecord(value, path, ['ref', 'payloadDigest']);
  return {
    payloadDigest: expectStringMatching(
      record['payloadDigest'],
      `${path}/payloadDigest`,
      digestPattern,
    ),
    ref: requiredString(record, 'ref', path),
  };
}

function parseHistoryHead(value: unknown, path: string): HostConversationHistoryHead {
  const record = expectRecord(value, path, ['cursor', 'generation', 'headSequence', 'mode']);
  const mode = record['mode'];
  if (mode !== 'empty' && mode !== 'non_empty') {
    throw new Error(`${path}/mode: unsupported history mode`);
  }
  const generation = expectSafeInteger(record['generation'], `${path}/generation`);
  const headSequence = expectSafeInteger(record['headSequence'], `${path}/headSequence`);
  if ((mode === 'empty' && (generation !== 0 || headSequence !== 0)) || generation < headSequence) {
    throw new Error(`${path}: history head is inconsistent`);
  }
  return {
    cursor: requiredString(record, 'cursor', path),
    generation,
    headSequence,
    mode,
  };
}

function parsePresentation(value: unknown, path: string): HostResolvedPresentation {
  const record = expectRecord(value, path, [
    'colorScheme',
    'density',
    'locale',
    'localizationProfilePayloadDigest',
    'themeProfilePayloadDigest',
    'timeZone',
  ]);
  const colorScheme = record['colorScheme'];
  const density = record['density'];
  const locale = record['locale'];
  if (colorScheme !== 'dark' && colorScheme !== 'light') {
    throw new Error(`${path}/colorScheme: unsupported value`);
  }
  if (density !== 'comfortable' && density !== 'compact') {
    throw new Error(`${path}/density: unsupported value`);
  }
  if (locale !== 'en-US' && locale !== 'zh-CN') {
    throw new Error(`${path}/locale: unsupported value`);
  }
  return {
    colorScheme,
    density,
    locale,
    localizationProfilePayloadDigest: expectStringMatching(
      record['localizationProfilePayloadDigest'],
      `${path}/localizationProfilePayloadDigest`,
      digestPattern,
    ),
    themeProfilePayloadDigest: expectStringMatching(
      record['themeProfilePayloadDigest'],
      `${path}/themeProfilePayloadDigest`,
      digestPattern,
    ),
    timeZone: requiredString(record, 'timeZone', path),
  };
}

async function parseConversation(value: unknown): Promise<HostConversationGatewayConversation> {
  const path = '$';
  const record = expectRecord(value, path, [
    'actionAuthority',
    'checkpoint',
    'conversationHistoryHead',
    'conversationId',
    'entrypointId',
    'registrationId',
    'resolvedPresentation',
    'threadId',
  ]);
  return {
    actionAuthority: parseJsonObject(record['actionAuthority'], '$/actionAuthority'),
    checkpoint: await validateWireCheckpoint(record['checkpoint']),
    conversationHistoryHead: parseHistoryHead(
      record['conversationHistoryHead'],
      '$/conversationHistoryHead',
    ),
    conversationId: requiredString(record, 'conversationId', path),
    entrypointId: requiredString(record, 'entrypointId', path),
    registrationId: requiredString(record, 'registrationId', path),
    resolvedPresentation: parsePresentation(
      record['resolvedPresentation'],
      '$/resolvedPresentation',
    ),
    threadId: requiredString(record, 'threadId', path),
  };
}

function parseWireEvent(value: unknown, path: string): HostConversationWireEvent {
  const base = expectRecord(
    value,
    path,
    [
      'activityType',
      'code',
      'content',
      'delta',
      'message',
      'messageId',
      'outcome',
      'replace',
      'role',
      'runId',
      'threadId',
      'type',
    ],
    ['type'],
  );
  const type = requiredString(base, 'type', path);
  if (type === 'RUN_STARTED') {
    const record = expectRecord(value, path, ['runId', 'threadId', 'type']);
    return {
      runId: requiredString(record, 'runId', path),
      threadId: requiredString(record, 'threadId', path),
      type,
    };
  }
  if (type === 'TEXT_MESSAGE_START') {
    const record = expectRecord(value, path, ['messageId', 'role', 'type']);
    return {
      messageId: requiredString(record, 'messageId', path),
      role: expectLiteral(record['role'], 'assistant', `${path}/role`),
      type,
    };
  }
  if (type === 'TEXT_MESSAGE_CONTENT') {
    const record = expectRecord(value, path, ['delta', 'messageId', 'type']);
    return {
      delta: requiredString(record, 'delta', path),
      messageId: requiredString(record, 'messageId', path),
      type,
    };
  }
  if (type === 'TEXT_MESSAGE_END') {
    const record = expectRecord(value, path, ['messageId', 'type']);
    return { messageId: requiredString(record, 'messageId', path), type };
  }
  if (type === 'ACTIVITY_SNAPSHOT') {
    const record = expectRecord(value, path, [
      'activityType',
      'content',
      'messageId',
      'replace',
      'type',
    ]);
    const content = expectRecord(record['content'], `${path}/content`, ['a2ui_operations']);
    return {
      activityType: expectLiteral(record['activityType'], 'a2ui-surface', `${path}/activityType`),
      content: {
        a2ui_operations: parseA2uiOperations(
          content['a2ui_operations'],
          `${path}/content/a2ui_operations`,
        ),
      },
      messageId: requiredString(record, 'messageId', path),
      replace: expectLiteral(record['replace'], true, `${path}/replace`),
      type,
    };
  }
  if (type === 'RUN_FINISHED') {
    const record = expectRecord(value, path, ['outcome', 'runId', 'threadId', 'type']);
    const outcome = expectRecord(record['outcome'], `${path}/outcome`, ['type']);
    return {
      outcome: { type: expectLiteral(outcome['type'], 'success', `${path}/outcome/type`) },
      runId: requiredString(record, 'runId', path),
      threadId: requiredString(record, 'threadId', path),
      type,
    };
  }
  const record = expectRecord(value, path, ['code', 'message', 'type'], ['message', 'type']);
  expectLiteral(type, 'RUN_ERROR', `${path}/type`);
  const code = record['code'];
  if (code !== undefined && typeof code !== 'string') {
    throw new Error(`${path}/code: expected string`);
  }
  return {
    ...(code === undefined ? {} : { code }),
    message: requiredString(record, 'message', path),
    type: 'RUN_ERROR',
  };
}

async function parseDeliveredEvent(
  value: unknown,
  path: string,
): Promise<HostConversationDeliveredEvent> {
  const record = expectRecord(
    value,
    path,
    [
      'actionAuthority',
      'checkpoint',
      'deliverySequence',
      'event',
      'publicationEvidence',
      'publishedAt',
      'runStage',
    ],
    ['deliverySequence', 'event', 'publishedAt'],
  );
  const event = parseWireEvent(record['event'], `${path}/event`);
  const checkpoint =
    record['checkpoint'] === undefined
      ? undefined
      : await validateWireCheckpoint(record['checkpoint']);
  const actionAuthority =
    record['actionAuthority'] === undefined
      ? undefined
      : parseJsonObject(record['actionAuthority'], `${path}/actionAuthority`);
  const publicationEvidence =
    record['publicationEvidence'] === undefined
      ? undefined
      : parseIdentity(record['publicationEvidence'], `${path}/publicationEvidence`);
  const runStage = parseRunStage(record['runStage'], `${path}/runStage`);
  if (event.type === 'ACTIVITY_SNAPSHOT' && checkpoint === undefined) {
    throw new Error(`${path}/checkpoint: Activity checkpoint is missing`);
  }
  if (
    event.type !== 'ACTIVITY_SNAPSHOT' &&
    (checkpoint !== undefined || actionAuthority !== undefined || publicationEvidence !== undefined)
  ) {
    throw new Error(`${path}: non-Activity event carries an Activity sidecar`);
  }
  if (
    event.type === 'ACTIVITY_SNAPSHOT' &&
    checkpoint !== undefined &&
    JSON.stringify(event.content.a2ui_operations) !== JSON.stringify(checkpoint.operations)
  ) {
    throw new Error(`${path}: Activity operations do not match the Checkpoint`);
  }
  return {
    ...(actionAuthority === undefined ? {} : { actionAuthority }),
    ...(checkpoint === undefined ? {} : { checkpoint }),
    deliverySequence: expectSafeInteger(record['deliverySequence'], `${path}/deliverySequence`, 1),
    event,
    ...(publicationEvidence === undefined ? {} : { publicationEvidence }),
    publishedAt: expectIsoDateTime(record['publishedAt'], `${path}/publishedAt`),
    ...(runStage === undefined ? {} : { runStage }),
  };
}

function parseRunStage(value: unknown, path: string): HostConversationRunStageSidecar | undefined {
  if (value === undefined) return undefined;
  const record = expectRecord(
    value,
    path,
    ['platformRunId', 'stage', 'taskId'],
    ['platformRunId', 'stage'],
  );
  const stage = requiredString(record, 'stage', path);
  if (
    stage !== 'assembling_data' &&
    stage !== 'calling_tool' &&
    stage !== 'planning_ui' &&
    stage !== 'publishing' &&
    stage !== 'understanding'
  ) {
    throw new Error(`${path}/stage: unsupported run stage`);
  }
  const taskId = record['taskId'];
  if (taskId !== undefined && typeof taskId !== 'string') {
    throw new Error(`${path}/taskId: expected string`);
  }
  return {
    platformRunId: requiredString(record, 'platformRunId', path),
    stage,
    ...(taskId === undefined ? {} : { taskId }),
  };
}

function parseHistoryMessage(value: unknown, path: string): HostConversationHistoryMessage {
  const record = expectRecord(
    value,
    path,
    ['body', 'messageId', 'platformRunId', 'role', 'sequence'],
    ['body', 'messageId', 'role', 'sequence'],
  );
  const role = record['role'];
  if (role !== 'assistant' && role !== 'system' && role !== 'tool' && role !== 'user') {
    throw new Error(`${path}/role: unsupported role`);
  }
  const body = expectRecord(
    record['body'],
    `${path}/body`,
    [
      'checkpointDigest',
      'evidence',
      'kind',
      'publicationEvidence',
      'surfaceEpoch',
      'surfaceId',
      'surfaceRevision',
      'text',
    ],
    ['kind'],
  );
  const kind = requiredString(body, 'kind', `${path}/body`);
  const parsedBody: HostConversationHistoryMessage['body'] =
    kind === 'text'
      ? {
          ...(body['evidence'] === undefined
            ? {}
            : { evidence: parseIdentity(body['evidence'], `${path}/body/evidence`) }),
          kind: 'text',
          text: requiredString(body, 'text', `${path}/body`),
        }
      : {
          checkpointDigest: expectStringMatching(
            body['checkpointDigest'],
            `${path}/body/checkpointDigest`,
            digestPattern,
          ),
          kind: expectLiteral(kind, 'activity', `${path}/body/kind`),
          ...(body['publicationEvidence'] === undefined
            ? {}
            : {
                publicationEvidence: parseIdentity(
                  body['publicationEvidence'],
                  `${path}/body/publicationEvidence`,
                ),
              }),
          surfaceEpoch: expectSafeInteger(body['surfaceEpoch'], `${path}/body/surfaceEpoch`, 1),
          surfaceId: requiredString(body, 'surfaceId', `${path}/body`),
          surfaceRevision: expectSafeInteger(
            body['surfaceRevision'],
            `${path}/body/surfaceRevision`,
            1,
          ),
        };
  const platformRunId = record['platformRunId'];
  if (platformRunId !== undefined && typeof platformRunId !== 'string') {
    throw new Error(`${path}/platformRunId: expected string`);
  }
  return {
    body: parsedBody,
    messageId: requiredString(record, 'messageId', path),
    ...(platformRunId === undefined ? {} : { platformRunId }),
    role,
    sequence: expectSafeInteger(record['sequence'], `${path}/sequence`, 1),
  };
}

async function parseMessageResult(value: unknown): Promise<HostGatewayMessageResult> {
  const record = expectRecord(value, '$', ['events', 'historyHead', 'platformRunId', 'status']);
  const status = record['status'];
  if (
    status !== 'accepted' &&
    status !== 'cancelled' &&
    status !== 'duplicate' &&
    status !== 'error' &&
    status !== 'finished'
  ) {
    throw new Error('$/status: unsupported message status');
  }
  return {
    events: await Promise.all(
      expectArray(record['events'], '$/events').map((event, index) =>
        parseDeliveredEvent(event, `$/events/${index}`),
      ),
    ),
    historyHead: parseHistoryHead(record['historyHead'], '$/historyHead'),
    platformRunId: requiredString(record, 'platformRunId', '$'),
    status,
  };
}

async function parseSyncResult(value: unknown): Promise<HostGatewaySyncResult> {
  const record = expectRecord(
    value,
    '$',
    ['activeRunId', 'events', 'historyHead', 'messages'],
    ['events', 'historyHead', 'messages'],
  );
  const activeRunId = record['activeRunId'];
  if (activeRunId !== undefined && typeof activeRunId !== 'string') {
    throw new Error('$/activeRunId: expected string');
  }
  return {
    ...(activeRunId === undefined ? {} : { activeRunId }),
    events: await Promise.all(
      expectArray(record['events'], '$/events').map((event, index) =>
        parseDeliveredEvent(event, `$/events/${index}`),
      ),
    ),
    historyHead: parseHistoryHead(record['historyHead'], '$/historyHead'),
    messages: expectArray(record['messages'], '$/messages').map((message, index) =>
      parseHistoryMessage(message, `$/messages/${index}`),
    ),
  };
}

async function requestJson(fetch: HostFetch, url: string, init: RequestInit): Promise<unknown> {
  const response = await fetch(url, init);
  const responseText = await response.text();
  let body: unknown;
  try {
    body = responseText.trim().length === 0 ? {} : (JSON.parse(responseText) as unknown);
  } catch {
    throw new Error('HOST_GATEWAY_RESPONSE_INVALID');
  }
  if (!response.ok) {
    throw new HostActionResponseError(parseActionFailure(body));
  }
  const contentType = response.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase();
  if (contentType !== 'application/json') throw new Error('HOST_GATEWAY_RESPONSE_INVALID');
  return body;
}

function jsonRequest(
  auth: {
    readonly credentials: RequestCredentials;
    readonly headers: Readonly<Record<string, string>>;
  },
  body?: JsonObject,
): RequestInit {
  return {
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    credentials: auth.credentials,
    headers: {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...auth.headers,
    },
    method: body === undefined ? 'DELETE' : 'POST',
  };
}

function updateCursor(
  cursor: ConversationCursor,
  input: {
    readonly events: readonly HostConversationDeliveredEvent[];
    readonly historyHead: HostConversationHistoryHead;
  },
): void {
  cursor.historyCursor = input.historyHead.cursor;
  cursor.lastSeenEventSequence = Math.max(
    cursor.lastSeenEventSequence,
    ...input.events.map((event) => event.deliverySequence),
  );
}

function abortableDelay(milliseconds: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const timeout = globalThis.setTimeout(resolve, milliseconds);
    signal.addEventListener(
      'abort',
      () => {
        globalThis.clearTimeout(timeout);
        resolve();
      },
      { once: true },
    );
  });
}

async function streamSse(input: {
  readonly auth: {
    readonly credentials: RequestCredentials;
    readonly headers: Readonly<Record<string, string>>;
  };
  readonly clientInstanceId: string;
  readonly conversationId: string;
  readonly cursor: ConversationCursor;
  readonly fetch: HostFetch;
  readonly gatewayUrl: string;
  readonly onEvent: (event: HostConversationDeliveredEvent) => void;
  readonly ready: PromiseWithResolvers<void>;
  readonly reconnectDelayMs: number;
  readonly signal: AbortSignal;
}): Promise<void> {
  let firstConnection = true;
  while (!input.signal.aborted) {
    try {
      const query = new URLSearchParams({
        clientInstanceId: input.clientInstanceId,
        historyCursor: input.cursor.historyCursor,
      });
      const response = await input.fetch(
        `${input.gatewayUrl}/v1/conversations/${encodeURIComponent(input.conversationId)}/events?${query.toString()}`,
        {
          credentials: input.auth.credentials,
          headers: {
            accept: 'text/event-stream',
            ...input.auth.headers,
            ...(input.cursor.lastSeenEventSequence === 0
              ? {}
              : { 'last-event-id': String(input.cursor.lastSeenEventSequence) }),
          },
          method: 'GET',
          signal: input.signal,
        },
      );
      if (!response.ok) {
        const body = expectRecord(await response.json(), '$', ['reasonCode'], ['reasonCode']);
        throw new Error(requiredString(body, 'reasonCode', '$'));
      }
      if (!response.headers.get('content-type')?.startsWith('text/event-stream')) {
        throw new Error('HOST_GATEWAY_SSE_INVALID');
      }
      const reader = response.body?.getReader();
      if (reader === undefined) throw new Error('HOST_GATEWAY_SSE_INVALID');
      if (firstConnection) input.ready.resolve();
      firstConnection = false;
      const decoder = new TextDecoder();
      let buffer = '';
      while (!input.signal.aborted) {
        const chunk = await reader.read();
        if (chunk.done) break;
        buffer += decoder.decode(chunk.value, { stream: true }).replaceAll('\r\n', '\n');
        let boundary = buffer.indexOf('\n\n');
        while (boundary >= 0) {
          const frame = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          boundary = buffer.indexOf('\n\n');
          if (frame.length === 0 || frame.startsWith(':')) continue;
          const lines = frame.split('\n');
          const idLine = lines.find((line) => line.startsWith('id:'));
          const eventLine = lines.find((line) => line.startsWith('event:'));
          const dataLines = lines.filter((line) => line.startsWith('data:'));
          if (
            idLine === undefined ||
            eventLine?.slice(6).trim() !== 'ag-ui' ||
            dataLines.length !== 1
          ) {
            throw new Error('HOST_GATEWAY_SSE_INVALID');
          }
          const rawEvent = JSON.parse(dataLines[0]?.slice(5).trim() ?? '') as unknown;
          const event = await parseDeliveredEvent(rawEvent, '$/sse');
          const frameSequence = Number(idLine.slice(3).trim());
          if (frameSequence !== event.deliverySequence) {
            throw new Error('HOST_GATEWAY_SSE_SEQUENCE_MISMATCH');
          }
          if (event.deliverySequence <= input.cursor.lastSeenEventSequence) continue;
          input.cursor.lastSeenEventSequence = event.deliverySequence;
          input.onEvent(event);
        }
      }
      if (buffer.trim().length > 0) throw new Error('HOST_GATEWAY_SSE_INVALID');
    } catch (error) {
      if (input.signal.aborted) {
        if (firstConnection) input.ready.reject(new Error('HOST_GATEWAY_SSE_ABORTED'));
        return;
      }
      if (firstConnection) {
        input.ready.reject(error);
        return;
      }
    }
    await abortableDelay(input.reconnectDelayMs, input.signal);
  }
}

/**
 * Complete browser HTTP/SSE implementation of HostConversationGatewayPort.
 *
 * It validates every server response before publication, retains only reconnect cursors and abort
 * controllers locally, and never imports a scenario or Business API implementation.
 */
export function createHttpConversationGateway(
  options: HttpConversationGatewayOptions = {},
): HostConversationGatewayPort {
  // Browser `window.fetch` requires its Window receiver in WebKit/Chromium. Capture a bound
  // function once so the transport is identical in browsers and Node-based contract tests.
  const fetch = options.fetch ?? globalThis.fetch.bind(globalThis);
  const reconnectDelayMs = options.reconnectDelayMs ?? 250;
  if (!Number.isSafeInteger(reconnectDelayMs) || reconnectDelayMs < 0) {
    throw new Error('HOST_GATEWAY_RECONNECT_DELAY_INVALID');
  }
  const cursors = new Map<string, ConversationCursor>();
  const subscriptions = new Map<string, Set<AbortController>>();
  return {
    async openConversation(input) {
      const response = await requestJson(
        fetch,
        `${input.gatewayUrl}/v1/conversations`,
        jsonRequest(
          input.auth,
          parseJsonObject({
            clientInstanceId: input.clientInstanceId,
            enabledScenariosHint: input.enabledScenariosHint,
            entrypointId: input.entrypointId,
            environmentHint: input.environmentHint,
            ...(input.existingThreadId === undefined
              ? {}
              : { existingThreadId: input.existingThreadId }),
            localeHint: input.localeHint,
            origin: input.origin,
            projectIdHint: input.projectIdHint,
            themeProfileIdHint: input.themeProfileIdHint,
            timeZoneHint: input.timeZoneHint,
          }),
        ),
      );
      const conversation = await parseConversation(response);
      cursors.set(conversation.conversationId, {
        historyCursor: conversation.conversationHistoryHead.cursor,
        lastSeenEventSequence: 0,
      });
      return conversation;
    },
    async sendMessage(input) {
      const response = await requestJson(
        fetch,
        `${input.gatewayUrl}/v1/conversations/${encodeURIComponent(input.conversationId)}/messages`,
        jsonRequest(
          input.auth,
          parseJsonObject({
            baseHistoryCursor: input.baseHistoryCursor,
            clientInstanceId: input.clientInstanceId,
            content: input.content,
            messageId: input.messageId,
            platformRunId: input.platformRunId,
          }),
        ),
      );
      const result = await parseMessageResult(response);
      const cursor = cursors.get(input.conversationId);
      if (cursor !== undefined) updateCursor(cursor, result);
      return result;
    },
    async subscribeConversationEvents(input) {
      const cursor = cursors.get(input.conversationId);
      if (cursor === undefined) throw new Error('HOST_GATEWAY_CONVERSATION_NOT_OPEN');
      const controller = new AbortController();
      const active = subscriptions.get(input.conversationId) ?? new Set<AbortController>();
      active.add(controller);
      subscriptions.set(input.conversationId, active);
      const ready = Promise.withResolvers<void>();
      const operation = streamSse({
        auth: input.auth,
        clientInstanceId: input.clientInstanceId,
        conversationId: input.conversationId,
        cursor,
        fetch,
        gatewayUrl: input.gatewayUrl,
        onEvent: input.onEvent,
        ready,
        reconnectDelayMs,
        signal: controller.signal,
      }).finally(() => {
        active.delete(controller);
        if (active.size === 0) subscriptions.delete(input.conversationId);
      });
      void operation.catch(() => undefined);
      await ready.promise;
      return () => controller.abort();
    },
    async syncConversation(input) {
      const response = await requestJson(
        fetch,
        `${input.gatewayUrl}/v1/conversations/${encodeURIComponent(input.conversationId)}/sync`,
        jsonRequest(
          input.auth,
          parseJsonObject({
            clientInstanceId: input.clientInstanceId,
            historyCursor: input.historyCursor,
            lastSeenEventSequence: input.lastSeenEventSequence,
          }),
        ),
      );
      const result = await parseSyncResult(response);
      const cursor = cursors.get(input.conversationId);
      if (cursor !== undefined) updateCursor(cursor, result);
      return result;
    },
    async cancelConversationRun(input) {
      const response = await requestJson(
        fetch,
        `${input.gatewayUrl}/v1/conversations/${encodeURIComponent(input.conversationId)}/runs/${encodeURIComponent(input.targetRunId)}/cancel`,
        jsonRequest(
          input.auth,
          parseJsonObject({
            clientInstanceId: input.clientInstanceId,
            requestId: input.requestId,
          }),
        ),
      );
      const record = expectRecord(response, '$', ['platformRunId', 'status']);
      const status = record['status'];
      if (status !== 'accepted' && status !== 'duplicate') {
        throw new Error('$/status: unsupported cancellation status');
      }
      return { platformRunId: requiredString(record, 'platformRunId', '$'), status };
    },
    async dispatchAction(input) {
      const response = await requestJson(
        fetch,
        `${input.gatewayUrl}/v1/conversations/${encodeURIComponent(input.conversationId)}/actions`,
        jsonRequest(
          input.auth,
          parseJsonObject({ action: input.action, actionAuthority: input.actionAuthority }),
        ),
      );
      const record = expectRecord(
        response,
        '$',
        ['actionAuthority', 'checkpoint'],
        ['actionAuthority'],
      );
      return {
        actionAuthority: parseJsonObject(record['actionAuthority'], '$/actionAuthority'),
        ...(record['checkpoint'] === undefined
          ? {}
          : { checkpoint: await validateWireCheckpoint(record['checkpoint']) }),
      };
    },
    async closeConversation(input) {
      for (const controller of subscriptions.get(input.conversationId) ?? []) controller.abort();
      try {
        await requestJson(
          fetch,
          `${input.gatewayUrl}/v1/conversations/${encodeURIComponent(input.conversationId)}`,
          jsonRequest(input.auth),
        );
      } finally {
        subscriptions.delete(input.conversationId);
        cursors.delete(input.conversationId);
      }
    },
  };
}
