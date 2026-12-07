import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from 'node:http';

import {
  FORM_FIELD_KEY_PATTERN_SOURCE,
  parseJsonObject,
  type HostAuthCredential,
  type HostClientAction,
  type HostConversationDeliveredEvent,
  type HostConversationGatewayPort,
  type HostActionFailure,
  type HostGatewayOpenRequest,
  type JsonObject,
} from '@a2ui-mesh/contracts';

const defaultBodyLimitBytes = 64 * 1024;
const defaultHeartbeatMs = 15_000;
const defaultMaxBufferedBytes = 256 * 1024;

export interface ConversationHttpAuthenticationRequest {
  readonly headers: IncomingHttpHeaders;
  readonly method: string;
  readonly operation: 'action' | 'cancel' | 'close' | 'message' | 'open' | 'subscribe' | 'sync';
}

export interface ConversationHttpServerOptions {
  readonly allowedOrigins: readonly string[];
  readonly authenticate: (
    request: ConversationHttpAuthenticationRequest,
  ) => HostAuthCredential | Promise<HostAuthCredential>;
  readonly bodyLimitBytes?: number;
  readonly gateway: HostConversationGatewayPort;
  readonly gatewayUrl: string;
  readonly heartbeatMs?: number;
  readonly maxBufferedBytes?: number;
  readonly mapActionFailure?: (error: unknown, reasonCode: string) => HostActionFailure | undefined;
  readonly now?: () => Date;
}

export type ConversationHttpHandler = (
  request: IncomingMessage,
  response: ServerResponse,
) => Promise<void>;

class ConversationHttpError extends Error {
  readonly reasonCode: string;
  readonly status: number;

  constructor(reasonCode: string, status: number) {
    super(reasonCode);
    this.name = 'ConversationHttpError';
    this.reasonCode = reasonCode;
    this.status = status;
  }
}

interface ParsedRoute {
  readonly conversationId?: string;
  readonly operation:
    'action' | 'cancel' | 'close' | 'events' | 'health' | 'message' | 'open' | 'sync';
  readonly runId?: string;
}

function bodyObject(value: unknown): JsonObject {
  try {
    return parseJsonObject(value);
  } catch {
    throw new ConversationHttpError('HTTP_BODY_INVALID', 400);
  }
}

function exactObject(
  value: unknown,
  required: readonly string[],
  optional: readonly string[] = [],
) {
  const object = bodyObject(value);
  const allowed = new Set([...required, ...optional]);
  for (const key of Object.keys(object)) {
    if (!allowed.has(key)) throw new ConversationHttpError('HTTP_BODY_INVALID', 400);
  }
  for (const key of required) {
    if (!(key in object)) throw new ConversationHttpError('HTTP_BODY_INVALID', 400);
  }
  return object;
}

function nonEmptyString(object: JsonObject, key: string): string {
  const value = object[key];
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new ConversationHttpError('HTTP_BODY_INVALID', 400);
  }
  return value;
}

function optionalString(object: JsonObject, key: string): string | undefined {
  const value = object[key];
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new ConversationHttpError('HTTP_BODY_INVALID', 400);
  }
  return value;
}

function nonNegativeInteger(value: unknown, reasonCode = 'HTTP_BODY_INVALID'): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < 0) {
    throw new ConversationHttpError(reasonCode, 400);
  }
  return value;
}

function stringArray(object: JsonObject, key: string): readonly string[] {
  const value = object[key];
  if (
    !Array.isArray(value) ||
    value.some((item) => typeof item !== 'string' || item.length === 0)
  ) {
    throw new ConversationHttpError('HTTP_BODY_INVALID', 400);
  }
  const result: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') throw new ConversationHttpError('HTTP_BODY_INVALID', 400);
    result.push(item);
  }
  if (new Set(result).size !== result.length) {
    throw new ConversationHttpError('HTTP_BODY_INVALID', 400);
  }
  return result;
}

function parseAction(value: unknown): HostClientAction {
  const action = exactObject(value, [
    'context',
    'name',
    'sourceComponentId',
    'surfaceId',
    'timestamp',
  ]);
  const timestamp = nonEmptyString(action, 'timestamp');
  if (!Number.isFinite(Date.parse(timestamp))) {
    throw new ConversationHttpError('HTTP_BODY_INVALID', 400);
  }
  return {
    context: bodyObject(action['context']),
    name: nonEmptyString(action, 'name'),
    sourceComponentId: nonEmptyString(action, 'sourceComponentId'),
    surfaceId: nonEmptyString(action, 'surfaceId'),
    timestamp,
  };
}

function parseOpenBody(
  value: unknown,
  auth: HostAuthCredential,
  gatewayUrl: string,
): HostGatewayOpenRequest {
  const body = exactObject(
    value,
    [
      'clientInstanceId',
      'enabledScenariosHint',
      'entrypointId',
      'environmentHint',
      'localeHint',
      'origin',
      'projectIdHint',
      'themeProfileIdHint',
      'timeZoneHint',
    ],
    ['existingThreadId'],
  );
  const environmentHint = nonEmptyString(body, 'environmentHint');
  const localeHint = nonEmptyString(body, 'localeHint');
  if (
    environmentHint !== 'development' &&
    environmentHint !== 'production' &&
    environmentHint !== 'test'
  ) {
    throw new ConversationHttpError('HTTP_BODY_INVALID', 400);
  }
  if (localeHint !== 'en-US' && localeHint !== 'zh-CN') {
    throw new ConversationHttpError('HTTP_BODY_INVALID', 400);
  }
  const existingThreadId = optionalString(body, 'existingThreadId');
  return {
    auth,
    clientInstanceId: nonEmptyString(body, 'clientInstanceId'),
    enabledScenariosHint: stringArray(body, 'enabledScenariosHint'),
    entrypointId: nonEmptyString(body, 'entrypointId'),
    environmentHint,
    gatewayUrl,
    localeHint,
    origin: nonEmptyString(body, 'origin'),
    projectIdHint: nonEmptyString(body, 'projectIdHint'),
    themeProfileIdHint: nonEmptyString(body, 'themeProfileIdHint'),
    timeZoneHint: nonEmptyString(body, 'timeZoneHint'),
    ...(existingThreadId === undefined ? {} : { existingThreadId }),
  };
}

function safeReason(error: unknown): { readonly reasonCode: string; readonly status: number } {
  if (error instanceof ConversationHttpError) {
    return { reasonCode: error.reasonCode, status: error.status };
  }
  const candidate =
    typeof error === 'object' && error !== null && 'code' in error
      ? Reflect.get(error, 'code')
      : error instanceof Error
        ? error.message
        : undefined;
  if (typeof candidate !== 'string' || !/^[A-Z][A-Z0-9_]{2,80}$/u.test(candidate)) {
    return { reasonCode: 'INTERNAL_ERROR', status: 500 };
  }
  const status =
    candidate.includes('NOT_FOUND') || candidate.includes('NOT_REGISTERED')
      ? 404
      : candidate.includes('CONFLICT') ||
          candidate.includes('STALE') ||
          candidate.includes('IN_PROGRESS')
        ? 409
        : candidate.includes('AUTH') || candidate.includes('ORIGIN')
          ? 403
          : 400;
  return { reasonCode: candidate, status };
}

const formFieldKeyPattern = new RegExp(FORM_FIELD_KEY_PATTERN_SOURCE, 'u');

function safeActionFailure(
  candidate: HostActionFailure | undefined,
  reasonCode: string,
): JsonObject | undefined {
  if (candidate?.reasonCode !== reasonCode) return undefined;
  const publicMessage = candidate.publicMessage;
  if (publicMessage !== undefined && (publicMessage.length === 0 || publicMessage.length > 240)) {
    return undefined;
  }
  const fieldErrors: Record<string, readonly string[]> = {};
  const entries = Object.entries(candidate.fieldErrors ?? {});
  if (entries.length > 32) return undefined;
  for (const [fieldKey, messages] of entries) {
    if (
      !formFieldKeyPattern.test(fieldKey) ||
      messages.length === 0 ||
      messages.length > 8 ||
      messages.some((message) => message.length === 0 || message.length > 240)
    ) {
      return undefined;
    }
    fieldErrors[fieldKey] = [...messages];
  }
  return parseJsonObject({
    ...(entries.length === 0 ? {} : { fieldErrors }),
    ...(publicMessage === undefined ? {} : { publicMessage }),
    reasonCode,
  });
}

function sendJson(response: ServerResponse, status: number, body: JsonObject): void {
  const serialized = JSON.stringify(body);
  response.writeHead(status, {
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(serialized),
    'content-type': 'application/json; charset=utf-8',
  });
  response.end(serialized);
}

function route(request: IncomingMessage, baseUrl: string): ParsedRoute {
  const method = request.method ?? '';
  const url = new URL(request.url ?? '/', baseUrl);
  if (method === 'GET' && url.pathname === '/health') return { operation: 'health' };
  if (method === 'POST' && url.pathname === '/v1/conversations') return { operation: 'open' };
  const parts = url.pathname
    .split('/')
    .filter(Boolean)
    .map((part) => decodeURIComponent(part));
  if (parts[0] !== 'v1' || parts[1] !== 'conversations' || parts[2] === undefined) {
    throw new ConversationHttpError('HTTP_ROUTE_NOT_FOUND', 404);
  }
  const conversationId = parts[2];
  if (method === 'DELETE' && parts.length === 3) return { conversationId, operation: 'close' };
  if (method === 'POST' && parts.length === 4 && parts[3] === 'messages') {
    return { conversationId, operation: 'message' };
  }
  if (method === 'GET' && parts.length === 4 && parts[3] === 'events') {
    return { conversationId, operation: 'events' };
  }
  if (method === 'POST' && parts.length === 4 && parts[3] === 'actions') {
    return { conversationId, operation: 'action' };
  }
  if (method === 'POST' && parts.length === 4 && parts[3] === 'sync') {
    return { conversationId, operation: 'sync' };
  }
  if (
    method === 'POST' &&
    parts.length === 6 &&
    parts[3] === 'runs' &&
    parts[4] !== undefined &&
    parts[5] === 'cancel'
  ) {
    return { conversationId, operation: 'cancel', runId: parts[4] };
  }
  throw new ConversationHttpError('HTTP_ROUTE_NOT_FOUND', 404);
}

function normalizeOrigin(value: string): string {
  try {
    return new URL(value).origin;
  } catch {
    throw new ConversationHttpError('ORIGIN_NOT_ALLOWED', 403);
  }
}

function assertOrigin(request: IncomingMessage, allowedOrigins: ReadonlySet<string>): string {
  const raw = request.headers.origin;
  if (typeof raw !== 'string') throw new ConversationHttpError('ORIGIN_NOT_ALLOWED', 403);
  const origin = normalizeOrigin(raw);
  if (!allowedOrigins.has(origin)) throw new ConversationHttpError('ORIGIN_NOT_ALLOWED', 403);
  return origin;
}

async function readJson(request: IncomingMessage, limitBytes: number): Promise<unknown> {
  const contentType = request.headers['content-type']?.split(';', 1)[0]?.trim().toLowerCase();
  if (contentType !== 'application/json') {
    throw new ConversationHttpError('HTTP_CONTENT_TYPE_INVALID', 415);
  }
  const chunks: Buffer[] = [];
  let size = 0;
  // Node's public async-iterator declaration is broad. Narrow every received chunk from unknown
  // before it participates in size accounting or JSON decoding.
  for await (const chunk of request as AsyncIterable<unknown>) {
    if (!(chunk instanceof Uint8Array) && typeof chunk !== 'string') {
      throw new ConversationHttpError('HTTP_BODY_INVALID', 400);
    }
    const buffer = Buffer.from(chunk);
    size += buffer.byteLength;
    if (size > limitBytes) throw new ConversationHttpError('HTTP_BODY_TOO_LARGE', 413);
    chunks.push(buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
  } catch {
    throw new ConversationHttpError('HTTP_BODY_INVALID', 400);
  }
}

function formatSse(event: HostConversationDeliveredEvent): string {
  return `id: ${event.deliverySequence}\nevent: ag-ui\ndata: ${JSON.stringify(event)}\n\n`;
}

async function handleSse(
  request: IncomingMessage,
  response: ServerResponse,
  options: Required<
    Pick<ConversationHttpServerOptions, 'gatewayUrl' | 'heartbeatMs' | 'maxBufferedBytes'>
  > &
    Pick<ConversationHttpServerOptions, 'authenticate' | 'gateway'>,
  conversationId: string,
): Promise<void> {
  const url = new URL(request.url ?? '/', options.gatewayUrl);
  const clientInstanceId = url.searchParams.get('clientInstanceId');
  const historyCursor = url.searchParams.get('historyCursor');
  if (clientInstanceId === null || clientInstanceId.length === 0 || historyCursor === null) {
    throw new ConversationHttpError('HTTP_QUERY_INVALID', 400);
  }
  const unknownParameters = [...url.searchParams.keys()].filter(
    (key) => key !== 'clientInstanceId' && key !== 'historyCursor',
  );
  if (unknownParameters.length > 0) throw new ConversationHttpError('HTTP_QUERY_INVALID', 400);
  const lastEventId = request.headers['last-event-id'];
  const lastSeenEventSequence =
    lastEventId === undefined || lastEventId === ''
      ? 0
      : nonNegativeInteger(Number(lastEventId), 'HTTP_LAST_EVENT_ID_INVALID');
  const auth = await options.authenticate({
    headers: request.headers,
    method: 'GET',
    operation: 'subscribe',
  });

  let replaying = true;
  const pending: HostConversationDeliveredEvent[] = [];
  let seen = lastSeenEventSequence;
  let closed = false;
  const close = (unsubscribe: () => void, heartbeat?: NodeJS.Timeout) => {
    if (closed) return;
    closed = true;
    if (heartbeat !== undefined) clearInterval(heartbeat);
    unsubscribe();
    if (!response.writableEnded) response.end();
  };
  const write = (event: HostConversationDeliveredEvent, unsubscribe: () => void) => {
    if (closed || event.deliverySequence <= seen) return;
    if (response.writableLength > options.maxBufferedBytes) {
      close(unsubscribe);
      return;
    }
    response.write(formatSse(event));
    seen = event.deliverySequence;
  };
  let unsubscribe: () => void = () => undefined;
  unsubscribe = await options.gateway.subscribeConversationEvents({
    auth,
    clientInstanceId,
    conversationId,
    gatewayUrl: options.gatewayUrl,
    onEvent: (event) => {
      if (replaying) pending.push(event);
      else write(event, unsubscribe);
    },
  });
  try {
    const sync = await options.gateway.syncConversation({
      auth,
      clientInstanceId,
      conversationId,
      gatewayUrl: options.gatewayUrl,
      historyCursor,
      lastSeenEventSequence,
    });
    response.writeHead(200, {
      'cache-control': 'no-cache, no-store',
      connection: 'keep-alive',
      'content-type': 'text/event-stream; charset=utf-8',
      'x-accel-buffering': 'no',
    });
    response.flushHeaders();
    // Some development and reverse proxies do not forward an SSE response until the first body
    // byte arrives, even after the upstream server flushes its headers. Emit a standards-compliant
    // comment frame immediately so the Host can finish subscription setup before the first user
    // message. The client deliberately ignores comment frames and no protocol event is fabricated.
    response.write(': connected\n\n');
    for (const event of [...sync.events].sort(
      (left, right) => left.deliverySequence - right.deliverySequence,
    )) {
      write(event, unsubscribe);
    }
    replaying = false;
    for (const event of pending.sort(
      (left, right) => left.deliverySequence - right.deliverySequence,
    )) {
      write(event, unsubscribe);
    }
    pending.length = 0;
    const heartbeat = setInterval(() => {
      if (closed) return;
      if (response.writableLength > options.maxBufferedBytes) {
        close(unsubscribe, heartbeat);
        return;
      }
      response.write(': heartbeat\n\n');
    }, options.heartbeatMs);
    heartbeat.unref();
    request.once('aborted', () => close(unsubscribe, heartbeat));
    response.once('close', () => close(unsubscribe, heartbeat));
  } catch (error) {
    unsubscribe();
    throw error;
  }
}

/**
 * Creates the business-neutral Node HTTP/SSE edge for a HostConversationGatewayPort.
 *
 * The adapter owns transport parsing, Origin enforcement, safe error serialization, replay and
 * subscriber cleanup. Conversation, scenario, model and business behavior remain behind the port.
 */
export function createConversationHttpHandler(
  input: ConversationHttpServerOptions,
): ConversationHttpHandler {
  const allowedOrigins = new Set(input.allowedOrigins.map(normalizeOrigin));
  if (allowedOrigins.size === 0) throw new Error('CONVERSATION_HTTP_ALLOWED_ORIGINS_REQUIRED');
  const options = {
    authenticate: input.authenticate,
    bodyLimitBytes: input.bodyLimitBytes ?? defaultBodyLimitBytes,
    gateway: input.gateway,
    gatewayUrl: input.gatewayUrl,
    heartbeatMs: input.heartbeatMs ?? defaultHeartbeatMs,
    maxBufferedBytes: input.maxBufferedBytes ?? defaultMaxBufferedBytes,
    mapActionFailure: input.mapActionFailure,
    now: input.now ?? (() => new Date()),
  };
  if (
    options.bodyLimitBytes <= 0 ||
    options.heartbeatMs <= 0 ||
    options.maxBufferedBytes <= 0 ||
    !Number.isSafeInteger(options.bodyLimitBytes) ||
    !Number.isSafeInteger(options.heartbeatMs) ||
    !Number.isSafeInteger(options.maxBufferedBytes)
  ) {
    throw new Error('CONVERSATION_HTTP_LIMIT_INVALID');
  }

  return async (request, response) => {
    let requestedOperation: ParsedRoute['operation'] | undefined;
    try {
      const resolved = route(request, options.gatewayUrl);
      requestedOperation = resolved.operation;
      if (resolved.operation === 'health') {
        sendJson(response, 200, {
          now: options.now().toISOString(),
          service: 'a2ui-mesh-demo-gateway',
          status: 'ok',
        });
        return;
      }
      const origin = assertOrigin(request, allowedOrigins);
      if (resolved.operation === 'events') {
        await handleSse(request, response, options, resolved.conversationId ?? '');
        return;
      }
      const operation = resolved.operation;
      const auth = await options.authenticate({
        headers: request.headers,
        method: request.method ?? '',
        operation,
      });
      if (operation === 'open') {
        const body = parseOpenBody(
          await readJson(request, options.bodyLimitBytes),
          auth,
          options.gatewayUrl,
        );
        if (normalizeOrigin(body.origin) !== origin) {
          throw new ConversationHttpError('ORIGIN_NOT_ALLOWED', 403);
        }
        sendJson(response, 201, parseJsonObject(await options.gateway.openConversation(body)));
        return;
      }
      const conversationId = resolved.conversationId ?? '';
      if (operation === 'close') {
        await options.gateway.closeConversation?.({
          auth,
          conversationId,
          gatewayUrl: options.gatewayUrl,
        });
        sendJson(response, 200, { reasonCode: 'CONVERSATION_CLOSED' });
        return;
      }
      const unknown = await readJson(request, options.bodyLimitBytes);
      if (operation === 'message') {
        const body = exactObject(unknown, [
          'baseHistoryCursor',
          'clientInstanceId',
          'content',
          'messageId',
          'platformRunId',
        ]);
        const result = await options.gateway.sendMessage({
          auth,
          baseHistoryCursor: nonEmptyString(body, 'baseHistoryCursor'),
          clientInstanceId: nonEmptyString(body, 'clientInstanceId'),
          content: nonEmptyString(body, 'content'),
          conversationId,
          gatewayUrl: options.gatewayUrl,
          messageId: nonEmptyString(body, 'messageId'),
          platformRunId: nonEmptyString(body, 'platformRunId'),
        });
        sendJson(response, 200, parseJsonObject(result));
        return;
      }
      if (operation === 'sync') {
        const body = exactObject(unknown, [
          'clientInstanceId',
          'historyCursor',
          'lastSeenEventSequence',
        ]);
        const result = await options.gateway.syncConversation({
          auth,
          clientInstanceId: nonEmptyString(body, 'clientInstanceId'),
          conversationId,
          gatewayUrl: options.gatewayUrl,
          historyCursor: nonEmptyString(body, 'historyCursor'),
          lastSeenEventSequence: nonNegativeInteger(body['lastSeenEventSequence']),
        });
        sendJson(response, 200, parseJsonObject(result));
        return;
      }
      if (operation === 'cancel') {
        const body = exactObject(unknown, ['clientInstanceId', 'requestId']);
        const result = await options.gateway.cancelConversationRun({
          auth,
          clientInstanceId: nonEmptyString(body, 'clientInstanceId'),
          conversationId,
          gatewayUrl: options.gatewayUrl,
          requestId: nonEmptyString(body, 'requestId'),
          targetRunId: resolved.runId ?? '',
        });
        sendJson(response, 200, parseJsonObject(result));
        return;
      }
      const body = exactObject(unknown, ['action', 'actionAuthority']);
      const result = await options.gateway.dispatchAction({
        action: parseAction(body['action']),
        actionAuthority: bodyObject(body['actionAuthority']),
        auth,
        conversationId,
        gatewayUrl: options.gatewayUrl,
      });
      sendJson(response, 200, parseJsonObject(result));
    } catch (error) {
      if (response.headersSent) {
        if (!response.writableEnded) response.end();
        return;
      }
      const failure = safeReason(error);
      const actionFailure =
        requestedOperation === 'action'
          ? safeActionFailure(
              options.mapActionFailure?.(error, failure.reasonCode),
              failure.reasonCode,
            )
          : undefined;
      sendJson(response, failure.status, actionFailure ?? { reasonCode: failure.reasonCode });
    }
  };
}
