import {
  canonicalizeJson,
  digestJson,
  type HostConversationDeliveredEvent,
  type HostConversationGatewayConversation,
  type HostConversationGatewayPort,
  type HostConversationHistoryHead,
  type HostConversationHistoryMessage,
  type HostConversationWireEvent,
  type HostGatewayActionResult,
  type HostGatewayOpenRequest,
  type HostResolvedPresentation,
  parseJsonObject,
  validateWireCheckpoint,
  type JsonObject,
  type WireCheckpoint,
} from '@a2ui-mesh/contracts';
import {
  ConversationRuntime,
  ConversationRuntimeError,
  type CanonicalHistoryRecord,
  type ConversationEvent,
  type ConversationScope,
  type DeliveredRunEvent,
  type HistoryHead,
} from '@a2ui-mesh/conversation-runtime';
import type {
  RegisteredEntrypointBinding,
  ScenarioPrincipal,
  TenantPartitionKey,
} from '@a2ui-mesh/scenario-runtime';

import { PlatformGatewayError } from './errors.js';
import type {
  ClosePlatformConversationRequest,
  PlatformGatewayAuthenticationRequest,
  PlatformGatewayOptions,
  PlatformGatewayRoute,
} from './types.js';

const digestPattern = /^[a-f0-9]{64}$/;

interface RouteRecord {
  readonly binding: RegisteredEntrypointBinding;
  readonly endpoint: PlatformGatewayRoute['endpoint'];
  readonly scenarioId: string;
}

interface ConversationRecord {
  readonly binding: RegisteredEntrypointBinding;
  readonly conversationId: string;
  readonly endpoint: PlatformGatewayRoute['endpoint'];
  readonly entrypointId: string;
  readonly principal: ScenarioPrincipal;
  readonly registrationId: string;
  readonly scenarioId: string;
  readonly threadId: string;
  readonly runtimeScope: ConversationScope;
  readonly checkpointByDigest: Map<string, WireCheckpoint>;
  actionAuthority: JsonObject;
  actionAuthorityDigest: string;
  actionInFlight: boolean;
  checkpoint: WireCheckpoint;
  closed: boolean;
}

interface ThreadOwner {
  readonly conversationId: string;
  readonly registrationId: string;
  readonly userId: string;
}

function clone<Value>(value: Value): Value {
  return structuredClone(value);
}

function nonEmpty(value: string, label: string): void {
  if (value.trim().length === 0) throw new PlatformGatewayError('INVALID_ROUTE', `${label} empty`);
}

function normalizeUrl(value: string, code: 'GATEWAY_URL_MISMATCH' | 'INVALID_ROUTE'): string {
  try {
    const url = new URL(value);
    url.hash = '';
    url.search = '';
    return url.toString().replace(/\/$/, '');
  } catch (error) {
    throw new PlatformGatewayError(code, undefined, { cause: error });
  }
}

function normalizeOrigin(value: string): string {
  try {
    return new URL(value).origin;
  } catch (error) {
    throw new PlatformGatewayError('ENTRYPOINT_ORIGIN_DENIED', undefined, { cause: error });
  }
}

function partitionKey(partition: TenantPartitionKey): string {
  return canonicalizeJson(partition);
}

function routeKey(partition: TenantPartitionKey, entrypointId: string): string {
  return `${partitionKey(partition)}\u0000${entrypointId}`;
}

function scopedKey(partition: TenantPartitionKey, id: string): string {
  return `${partitionKey(partition)}\u0000${id}`;
}

function validatePrincipal(principal: ScenarioPrincipal): void {
  nonEmpty(principal.userId, 'principal.userId');
  nonEmpty(principal.authSessionId, 'principal.authSessionId');
  nonEmpty(principal.clientInstanceId, 'principal.clientInstanceId');
  nonEmpty(principal.partition.organizationId, 'partition.organizationId');
  nonEmpty(principal.partition.projectId, 'partition.projectId');
  nonEmpty(principal.partition.tenantId, 'partition.tenantId');
  if (!Number.isSafeInteger(principal.authEpoch) || principal.authEpoch < 1) {
    throw new PlatformGatewayError('AUTH_SCOPE_MISMATCH', 'authEpoch invalid');
  }
}

function samePrincipalScope(left: ScenarioPrincipal, right: ScenarioPrincipal): boolean {
  return (
    partitionKey(left.partition) === partitionKey(right.partition) &&
    left.userId === right.userId &&
    left.clientInstanceId === right.clientInstanceId &&
    left.authSessionId === right.authSessionId &&
    left.authEpoch === right.authEpoch
  );
}

function validatePresentation(value: HostResolvedPresentation): void {
  if (
    !digestPattern.test(value.themeProfilePayloadDigest) ||
    !digestPattern.test(value.localizationProfilePayloadDigest) ||
    value.timeZone.trim().length === 0
  ) {
    throw new PlatformGatewayError('ENDPOINT_RESPONSE_INVALID', 'presentation invalid');
  }
}

function assertCheckpointProgression(current: WireCheckpoint, next: WireCheckpoint): void {
  if (current.surfaceId !== next.surfaceId) return;
  if (next.surfaceEpoch < current.surfaceEpoch) {
    throw new PlatformGatewayError('ENDPOINT_RESPONSE_INVALID', 'checkpoint epoch regressed');
  }
  if (next.surfaceEpoch > current.surfaceEpoch) return;
  if (next.surfaceRevision < current.surfaceRevision) {
    throw new PlatformGatewayError('ENDPOINT_RESPONSE_INVALID', 'checkpoint revision regressed');
  }
  if (
    next.surfaceRevision === current.surfaceRevision &&
    next.checkpointDigest !== current.checkpointDigest
  ) {
    throw new PlatformGatewayError(
      'ENDPOINT_RESPONSE_INVALID',
      'checkpoint digest conflicts with current revision',
    );
  }
}

export class PlatformGateway implements HostConversationGatewayPort {
  readonly #auth: PlatformGatewayOptions['auth'];
  readonly #clock: NonNullable<PlatformGatewayOptions['clock']>;
  readonly #conversations = new Map<string, ConversationRecord>();
  readonly #conversationRuntime = new ConversationRuntime();
  readonly #conversationResponder: PlatformGatewayOptions['conversationResponder'];
  readonly #controllersByRun = new Map<string, AbortController>();
  readonly #gatewayUrl: string;
  readonly #presentation: PlatformGatewayOptions['presentation'];
  readonly #routes = new Map<string, RouteRecord>();
  readonly #surfaceOwners = new Map<string, string>();
  readonly #subscribers = new Map<string, Set<(event: HostConversationDeliveredEvent) => void>>();
  readonly #threadOwners = new Map<string, ThreadOwner>();

  private constructor(options: PlatformGatewayOptions) {
    this.#auth = options.auth;
    this.#clock = options.clock ?? { now: () => new Date() };
    this.#conversationResponder = options.conversationResponder;
    this.#gatewayUrl = normalizeUrl(options.gatewayUrl, 'INVALID_ROUTE');
    this.#presentation = options.presentation;
  }

  static async create(options: PlatformGatewayOptions): Promise<PlatformGateway> {
    if (options.routes.length === 0) throw new PlatformGatewayError('INVALID_ROUTE');
    const gateway = new PlatformGateway(options);
    for (const route of options.routes) await gateway.#register(route);
    return gateway;
  }

  async openConversation(
    input: HostGatewayOpenRequest,
  ): Promise<HostConversationGatewayConversation> {
    this.#assertGatewayUrl(input.gatewayUrl);
    const principal = await this.#auth.authenticate({
      auth: clone(input.auth),
      gatewayUrl: input.gatewayUrl,
      operation: 'open',
    });
    validatePrincipal(principal);
    if (
      input.clientInstanceId !== principal.clientInstanceId ||
      input.projectIdHint !== principal.partition.projectId ||
      input.environmentHint !== principal.partition.environment
    ) {
      throw new PlatformGatewayError('PROJECT_SCOPE_MISMATCH');
    }
    const route = this.#routes.get(routeKey(principal.partition, input.entrypointId));
    if (route === undefined) throw new PlatformGatewayError('ENTRYPOINT_NOT_FOUND');
    if (route.binding.payload.status !== 'active') {
      throw new PlatformGatewayError('ENTRYPOINT_NOT_FOUND');
    }
    const origin = normalizeOrigin(input.origin);
    if (!route.binding.payload.allowedOrigins.map(normalizeOrigin).includes(origin)) {
      throw new PlatformGatewayError('ENTRYPOINT_ORIGIN_DENIED');
    }
    const resolvedPresentation = await this.#presentation.resolve({
      binding: clone(route.binding),
      principal: clone(principal),
      request: clone(input),
      scenarioId: route.scenarioId,
    });
    validatePresentation(resolvedPresentation);

    if (input.existingThreadId !== undefined) {
      const owner = this.#threadOwners.get(scopedKey(principal.partition, input.existingThreadId));
      if (
        owner !== undefined &&
        (owner.registrationId !== route.binding.payload.registrationId ||
          owner.userId !== principal.userId)
      ) {
        throw new PlatformGatewayError('THREAD_REGISTRATION_CONFLICT');
      }
    }

    const opened = await route.endpoint.open({
      binding: clone(route.binding),
      principal: clone(principal),
      request: clone(input),
    });
    if (
      opened.entrypointId !== input.entrypointId ||
      opened.registrationId !== route.binding.payload.registrationId ||
      opened.conversationId.trim().length === 0 ||
      opened.threadId.trim().length === 0 ||
      (input.existingThreadId !== undefined && opened.threadId !== input.existingThreadId)
    ) {
      throw new PlatformGatewayError('ENDPOINT_RESPONSE_INVALID');
    }
    const checkpoint = await this.#checkpoint(opened.checkpoint);
    const actionAuthority = parseJsonObject(opened.actionAuthority);
    const actionAuthorityDigest = await digestJson(actionAuthority);
    const conversationKey = scopedKey(principal.partition, opened.conversationId);
    const threadKey = scopedKey(principal.partition, opened.threadId);
    const existingConversation = this.#conversations.get(conversationKey);
    if (
      existingConversation !== undefined &&
      (input.existingThreadId === undefined ||
        existingConversation.threadId !== opened.threadId ||
        existingConversation.registrationId !== opened.registrationId ||
        !samePrincipalScope(existingConversation.principal, principal))
    ) {
      throw new PlatformGatewayError('CONVERSATION_CONFLICT');
    }
    const threadOwner = this.#threadOwners.get(threadKey);
    if (
      threadOwner !== undefined &&
      (threadOwner.registrationId !== opened.registrationId ||
        threadOwner.userId !== principal.userId ||
        threadOwner.conversationId !== opened.conversationId)
    ) {
      throw new PlatformGatewayError('THREAD_REGISTRATION_CONFLICT');
    }
    this.#claimSurface(principal.partition, checkpoint.surfaceId, opened.conversationId);
    const runtimeScope: ConversationScope = {
      partition: partitionKey(principal.partition),
      agentId: route.binding.payload.agentId,
      threadId: opened.threadId,
      registrationId: opened.registrationId,
      conversationId: opened.conversationId,
    };
    const runtimeOpen = await this.#conversationRuntime.openConversation({
      scope: runtimeScope,
      now: this.#now(),
    });
    const checkpointByDigest = new Map(existingConversation?.checkpointByDigest ?? []);
    checkpointByDigest.set(checkpoint.checkpointDigest, clone(checkpoint));
    const record: ConversationRecord = {
      actionAuthority,
      actionAuthorityDigest,
      actionInFlight: false,
      binding: clone(route.binding),
      checkpoint,
      checkpointByDigest,
      closed: false,
      conversationId: opened.conversationId,
      endpoint: route.endpoint,
      entrypointId: input.entrypointId,
      principal: clone(principal),
      registrationId: opened.registrationId,
      runtimeScope,
      scenarioId: route.scenarioId,
      threadId: opened.threadId,
    };
    this.#conversations.set(conversationKey, record);
    this.#threadOwners.set(threadKey, {
      conversationId: opened.conversationId,
      registrationId: opened.registrationId,
      userId: principal.userId,
    });
    return {
      actionAuthority: clone(actionAuthority),
      checkpoint: clone(checkpoint),
      conversationHistoryHead: this.#hostHistoryHead(runtimeOpen.historyHead),
      conversationId: opened.conversationId,
      entrypointId: opened.entrypointId,
      registrationId: opened.registrationId,
      resolvedPresentation: clone(resolvedPresentation),
      threadId: opened.threadId,
    };
  }

  async sendMessage(
    input: Parameters<HostConversationGatewayPort['sendMessage']>[0],
  ): Promise<Awaited<ReturnType<HostConversationGatewayPort['sendMessage']>>> {
    const record = await this.#authorizedConversation(
      input.auth,
      input.gatewayUrl,
      input.conversationId,
      input.clientInstanceId,
      'message',
    );
    if (this.#conversationResponder === undefined) {
      throw new PlatformGatewayError('CONVERSATION_MESSAGES_UNSUPPORTED');
    }
    let admitted;
    try {
      admitted = await this.#conversationRuntime.admitText({
        scope: record.runtimeScope,
        clientInstanceId: input.clientInstanceId,
        messageId: input.messageId,
        baseHistoryCursor: input.baseHistoryCursor,
        content: input.content,
        platformRunId: input.platformRunId,
        now: this.#now(),
      });
    } catch (error) {
      this.#throwRuntimeError(error);
    }
    if (admitted.status === 'duplicate') {
      return this.#messageResult(record, input.platformRunId, 'duplicate');
    }

    const controller = new AbortController();
    const controllerKey = this.#runKey(record, input.platformRunId);
    this.#controllersByRun.set(controllerKey, controller);
    await this.#appendPublish(record, input.platformRunId, { type: 'RUN_STARTED' });
    try {
      const response = await this.#conversationResponder.respond({
        content: input.content,
        conversationId: record.conversationId,
        platformRunId: input.platformRunId,
        principal: clone(record.principal),
        registrationId: record.registrationId,
        signal: controller.signal,
        threadId: record.threadId,
      });
      if (controller.signal.aborted) {
        await this.#finishCancelledRun(record, input.platformRunId);
        return this.#messageResult(record, input.platformRunId, 'cancelled');
      }
      nonEmpty(response.assistantMessageId, 'assistantMessageId');
      if (response.text === undefined && response.checkpoint === undefined) {
        throw new PlatformGatewayError(
          'ENDPOINT_RESPONSE_INVALID',
          'conversation response has no public output',
        );
      }
      if (response.publicationEvidence !== undefined && response.checkpoint === undefined) {
        throw new PlatformGatewayError(
          'ENDPOINT_RESPONSE_INVALID',
          'publication evidence requires a complete checkpoint',
        );
      }
      if (response.text !== undefined) {
        nonEmpty(response.text, 'response.text');
        await this.#appendPublish(record, input.platformRunId, {
          type: 'TEXT_MESSAGE_START',
          messageId: response.assistantMessageId,
          role: 'assistant',
        });
        await this.#appendPublish(record, input.platformRunId, {
          type: 'TEXT_MESSAGE_CONTENT',
          messageId: response.assistantMessageId,
          delta: response.text,
        });
        await this.#appendPublish(record, input.platformRunId, {
          type: 'TEXT_MESSAGE_END',
          messageId: response.assistantMessageId,
        });
        await this.#conversationRuntime.appendHistory({
          scope: record.runtimeScope,
          baseHistoryCursor: this.#currentHistoryCursor(record),
          messageId: response.assistantMessageId,
          role: 'assistant',
          body: { kind: 'text', text: response.text },
          platformRunId: input.platformRunId,
          now: this.#now(),
        });
      }
      if (response.checkpoint !== undefined) {
        const checkpoint = await this.#checkpoint(response.checkpoint);
        assertCheckpointProgression(record.checkpoint, checkpoint);
        this.#claimSurface(record.principal.partition, checkpoint.surfaceId, record.conversationId);
        record.checkpoint = checkpoint;
        record.checkpointByDigest.set(checkpoint.checkpointDigest, clone(checkpoint));
        const activity = {
          activityType: 'a2ui-surface' as const,
          messageId: response.assistantMessageId,
          surfaceId: checkpoint.surfaceId,
          surfaceEpoch: checkpoint.surfaceEpoch,
          surfaceRevision: checkpoint.surfaceRevision,
          checkpointDigest: checkpoint.checkpointDigest,
          ...(response.publicationEvidence === undefined
            ? {}
            : { publicationEvidence: clone(response.publicationEvidence) }),
        };
        await this.#appendPublish(record, input.platformRunId, {
          type: 'ACTIVITY_SNAPSHOT',
          activity,
          replace: true,
          cumulative: true,
        });
        await this.#conversationRuntime.appendHistory({
          scope: record.runtimeScope,
          baseHistoryCursor: this.#currentHistoryCursor(record),
          messageId: `${response.assistantMessageId}:activity`,
          role: 'assistant',
          body: { kind: 'activity', activity },
          platformRunId: input.platformRunId,
          now: this.#now(),
        });
      }
      await this.#appendPublish(record, input.platformRunId, {
        type: 'RUN_FINISHED',
        outcome: 'success',
      });
      return this.#messageResult(record, input.platformRunId, 'finished');
    } catch (error) {
      if (controller.signal.aborted) {
        await this.#finishCancelledRun(record, input.platformRunId);
        return this.#messageResult(record, input.platformRunId, 'cancelled');
      }
      if (error instanceof ConversationRuntimeError) this.#throwRuntimeError(error);
      const errorCode = error instanceof PlatformGatewayError ? error.code : 'RESPONDER_FAILED';
      await this.#appendPublish(record, input.platformRunId, {
        type: 'RUN_ERROR',
        errorCode,
      });
      return this.#messageResult(record, input.platformRunId, 'error');
    } finally {
      this.#controllersByRun.delete(controllerKey);
    }
  }

  async syncConversation(
    input: Parameters<HostConversationGatewayPort['syncConversation']>[0],
  ): Promise<Awaited<ReturnType<HostConversationGatewayPort['syncConversation']>>> {
    const record = await this.#authorizedConversation(
      input.auth,
      input.gatewayUrl,
      input.conversationId,
      input.clientInstanceId,
      'sync',
    );
    try {
      const synced = this.#conversationRuntime.sync({
        scope: record.runtimeScope,
        clientInstanceId: input.clientInstanceId,
        historyCursor: input.historyCursor,
        lastSeenEventSequence: input.lastSeenEventSequence,
      });
      return {
        historyHead: this.#hostHistoryHead(synced.historyHead),
        messages: synced.messages.map((message) => this.#hostHistoryMessage(message)),
        events: synced.publishedEvents.map((event) => this.#hostEvent(record, event)),
        ...(synced.activeRun === undefined ? {} : { activeRunId: synced.activeRun.platformRunId }),
      };
    } catch (error) {
      this.#throwRuntimeError(error);
    }
  }

  async cancelConversationRun(
    input: Parameters<HostConversationGatewayPort['cancelConversationRun']>[0],
  ): Promise<Awaited<ReturnType<HostConversationGatewayPort['cancelConversationRun']>>> {
    const record = await this.#authorizedConversation(
      input.auth,
      input.gatewayUrl,
      input.conversationId,
      input.clientInstanceId,
      'cancel',
    );
    try {
      const result = await this.#conversationRuntime.requestCancel({
        scope: record.runtimeScope,
        clientInstanceId: input.clientInstanceId,
        requestId: input.requestId,
        targetRunId: input.targetRunId,
        now: this.#now(),
      });
      this.#controllersByRun.get(this.#runKey(record, input.targetRunId))?.abort();
      return { platformRunId: input.targetRunId, status: result.status };
    } catch (error) {
      this.#throwRuntimeError(error);
    }
  }

  async subscribeConversationEvents(
    input: Parameters<HostConversationGatewayPort['subscribeConversationEvents']>[0],
  ): Promise<() => void> {
    const record = await this.#authorizedConversation(
      input.auth,
      input.gatewayUrl,
      input.conversationId,
      input.clientInstanceId,
      'subscribe',
    );
    if (typeof input.onEvent !== 'function') {
      throw new PlatformGatewayError('ENDPOINT_RESPONSE_INVALID', 'onEvent is not callable');
    }
    const key = this.#conversationKey(record);
    const subscribers = this.#subscribers.get(key) ?? new Set();
    subscribers.add(input.onEvent);
    this.#subscribers.set(key, subscribers);
    return () => {
      subscribers.delete(input.onEvent);
      if (subscribers.size === 0) this.#subscribers.delete(key);
    };
  }

  async dispatchAction(
    input: Parameters<HostConversationGatewayPort['dispatchAction']>[0],
  ): Promise<HostGatewayActionResult> {
    this.#assertGatewayUrl(input.gatewayUrl);
    const principal = await this.#auth.authenticate({
      auth: clone(input.auth),
      gatewayUrl: input.gatewayUrl,
      operation: 'action',
    });
    validatePrincipal(principal);
    const record = this.#conversation(principal.partition, input.conversationId);
    this.#assertConversationAccess(record, principal);
    if (record.closed) throw new PlatformGatewayError('CONVERSATION_CLOSED');
    if (record.actionInFlight) throw new PlatformGatewayError('ACTION_IN_PROGRESS');
    record.actionInFlight = true;
    try {
      if (input.action.surfaceId !== record.checkpoint.surfaceId) {
        throw new PlatformGatewayError('SURFACE_NOT_CURRENT');
      }
      const actionAuthority = parseJsonObject(input.actionAuthority);
      if ((await digestJson(actionAuthority)) !== record.actionAuthorityDigest) {
        throw new PlatformGatewayError('ACTION_AUTHORITY_INVALID');
      }
      const result = await record.endpoint.dispatch({
        action: clone(input.action),
        actionAuthority: clone(actionAuthority),
        conversationId: input.conversationId,
        principal: clone(principal),
      });
      const nextAuthority = parseJsonObject(result.actionAuthority);
      const nextAuthorityDigest = await digestJson(nextAuthority);
      let checkpoint: WireCheckpoint | undefined;
      if (result.checkpoint !== undefined) {
        checkpoint = await this.#checkpoint(result.checkpoint);
        assertCheckpointProgression(record.checkpoint, checkpoint);
        this.#claimSurface(principal.partition, checkpoint.surfaceId, record.conversationId);
      }
      if (checkpoint !== undefined) record.checkpoint = checkpoint;
      if (checkpoint !== undefined) {
        record.checkpointByDigest.set(checkpoint.checkpointDigest, clone(checkpoint));
      }
      record.actionAuthority = nextAuthority;
      record.actionAuthorityDigest = nextAuthorityDigest;
      return {
        actionAuthority: clone(nextAuthority),
        ...(checkpoint === undefined ? {} : { checkpoint: clone(checkpoint) }),
      };
    } finally {
      record.actionInFlight = false;
    }
  }

  async closeConversation(input: ClosePlatformConversationRequest): Promise<void> {
    this.#assertGatewayUrl(input.gatewayUrl);
    const principal = await this.#auth.authenticate({
      auth: clone(input.auth),
      gatewayUrl: input.gatewayUrl,
      operation: 'close',
    });
    validatePrincipal(principal);
    const record = this.#conversation(principal.partition, input.conversationId);
    this.#assertConversationAccess(record, principal);
    if (record.closed) return;
    await record.endpoint.close?.({
      conversationId: record.conversationId,
      principal: clone(principal),
      registrationId: record.registrationId,
      threadId: record.threadId,
    });
    record.closed = true;
  }

  async #authorizedConversation(
    auth: Parameters<HostConversationGatewayPort['sendMessage']>[0]['auth'],
    gatewayUrl: string,
    conversationId: string,
    clientInstanceId: string,
    operation: PlatformGatewayAuthenticationRequest['operation'],
  ): Promise<ConversationRecord> {
    this.#assertGatewayUrl(gatewayUrl);
    const principal = await this.#auth.authenticate({ auth: clone(auth), gatewayUrl, operation });
    validatePrincipal(principal);
    if (principal.clientInstanceId !== clientInstanceId) {
      throw new PlatformGatewayError('AUTH_SCOPE_MISMATCH');
    }
    const record = this.#conversation(principal.partition, conversationId);
    this.#assertConversationAccess(record, principal);
    if (record.closed) throw new PlatformGatewayError('CONVERSATION_CLOSED');
    return record;
  }

  async #appendPublish(
    record: ConversationRecord,
    platformRunId: string,
    event: ConversationEvent,
  ): Promise<HostConversationDeliveredEvent> {
    const committed = await this.#conversationRuntime.appendEvent({
      scope: record.runtimeScope,
      platformRunId,
      event,
      now: this.#now(),
    });
    const published = this.#conversationRuntime.markEventPublished({
      scope: record.runtimeScope,
      platformRunId,
      sequence: committed.event.record.payload.sequence,
      publishedAt: this.#now(),
    });
    const hostEvent = this.#hostEvent(record, published);
    const subscribers = this.#subscribers.get(this.#conversationKey(record));
    for (const subscriber of subscribers ?? []) {
      try {
        subscriber(clone(hostEvent));
      } catch {
        // Subscriber delivery is best-effort. Persisted sync state remains authoritative.
      }
    }
    return hostEvent;
  }

  async #finishCancelledRun(record: ConversationRecord, platformRunId: string): Promise<void> {
    await this.#appendPublish(record, platformRunId, {
      type: 'RUN_FINISHED',
      outcome: 'success',
    });
  }

  #messageResult(
    record: ConversationRecord,
    platformRunId: string,
    status: 'cancelled' | 'duplicate' | 'error' | 'finished',
  ): Awaited<ReturnType<HostConversationGatewayPort['sendMessage']>> {
    const snapshot = this.#conversationRuntime.exportSnapshot(record.runtimeScope);
    return {
      events: snapshot.events
        .filter(
          (event) =>
            event.record.payload.platformRunId === platformRunId && event.publishedAt !== undefined,
        )
        .map((event) => this.#hostEvent(record, event)),
      historyHead: this.#hostHistoryHead(snapshot.historyHead),
      platformRunId,
      status,
    };
  }

  #hostEvent(
    record: ConversationRecord,
    delivered: DeliveredRunEvent,
  ): HostConversationDeliveredEvent {
    if (delivered.publishedAt === undefined) {
      throw new PlatformGatewayError(
        'SNAPSHOT_INVALID',
        'unpublished event cannot cross the Gateway boundary',
      );
    }
    const event = delivered.record.payload.event;
    let checkpointSidecar: WireCheckpoint | undefined;
    let wireEvent: HostConversationWireEvent;
    switch (event.type) {
      case 'RUN_STARTED':
        wireEvent = {
          type: 'RUN_STARTED',
          threadId: record.threadId,
          runId: delivered.record.payload.platformRunId,
        };
        break;
      case 'TEXT_MESSAGE_START':
        wireEvent = clone(event);
        break;
      case 'TEXT_MESSAGE_CONTENT':
        wireEvent = clone(event);
        break;
      case 'TEXT_MESSAGE_END':
        wireEvent = clone(event);
        break;
      case 'ACTIVITY_SNAPSHOT': {
        const checkpoint = record.checkpointByDigest.get(event.activity.checkpointDigest);
        if (checkpoint === undefined) {
          throw new PlatformGatewayError(
            'SNAPSHOT_INVALID',
            'Activity checkpoint is not retained by this conversation',
          );
        }
        wireEvent = {
          type: 'ACTIVITY_SNAPSHOT',
          messageId: event.activity.messageId,
          activityType: 'a2ui-surface',
          content: { a2ui_operations: clone(checkpoint.operations) },
          replace: true,
        };
        checkpointSidecar = checkpoint;
        break;
      }
      case 'RUN_FINISHED':
        wireEvent = {
          type: 'RUN_FINISHED',
          threadId: record.threadId,
          runId: delivered.record.payload.platformRunId,
          outcome: { type: 'success' },
        };
        break;
      case 'RUN_ERROR':
        wireEvent = { type: 'RUN_ERROR', message: event.errorCode, code: event.errorCode };
        break;
    }
    return {
      ...(checkpointSidecar === undefined ? {} : { checkpoint: clone(checkpointSidecar) }),
      ...(event.type === 'ACTIVITY_SNAPSHOT' && event.activity.publicationEvidence !== undefined
        ? { publicationEvidence: clone(event.activity.publicationEvidence) }
        : {}),
      deliverySequence: delivered.deliverySequence,
      event: wireEvent,
      publishedAt: delivered.publishedAt,
    };
  }

  #hostHistoryHead(head: HistoryHead): HostConversationHistoryHead {
    return {
      cursor: head.cursor,
      generation: head.generation,
      headSequence: head.headSequence,
      mode: head.mode,
    };
  }

  #hostHistoryMessage(record: CanonicalHistoryRecord): HostConversationHistoryMessage {
    const body: HostConversationHistoryMessage['body'] =
      record.payload.body.kind === 'text'
        ? clone(record.payload.body)
        : {
            kind: 'activity',
            checkpointDigest: record.payload.body.activity.checkpointDigest,
            ...(record.payload.body.activity.publicationEvidence === undefined
              ? {}
              : {
                  publicationEvidence: clone(record.payload.body.activity.publicationEvidence),
                }),
            surfaceEpoch: record.payload.body.activity.surfaceEpoch,
            surfaceId: record.payload.body.activity.surfaceId,
            surfaceRevision: record.payload.body.activity.surfaceRevision,
          };
    return {
      body,
      messageId: record.payload.messageId,
      ...(record.payload.platformRunId === undefined
        ? {}
        : { platformRunId: record.payload.platformRunId }),
      role: record.payload.role,
      sequence: record.payload.sequence,
    };
  }

  #currentHistoryCursor(record: ConversationRecord): string {
    return this.#conversationRuntime.exportSnapshot(record.runtimeScope).historyHead.cursor;
  }

  #conversationKey(record: ConversationRecord): string {
    return scopedKey(record.principal.partition, record.conversationId);
  }

  #runKey(record: ConversationRecord, platformRunId: string): string {
    return `${this.#conversationKey(record)}\u0000${platformRunId}`;
  }

  #now(): string {
    return this.#clock.now().toISOString();
  }

  #throwRuntimeError(error: unknown): never {
    if (error instanceof ConversationRuntimeError) {
      throw new PlatformGatewayError(error.reasonCode, error.message, { cause: error });
    }
    throw error;
  }

  async #register(route: PlatformGatewayRoute): Promise<void> {
    nonEmpty(route.scenarioId, 'scenarioId');
    nonEmpty(route.binding.payload.entrypointId, 'entrypointId');
    nonEmpty(route.binding.payload.registrationId, 'registrationId');
    if (
      route.endpoint.registrationId !== route.binding.payload.registrationId ||
      route.binding.payload.allowedOrigins.length === 0
    ) {
      throw new PlatformGatewayError('INVALID_ROUTE');
    }
    const actualDigest = await digestJson(parseJsonObject(route.binding.payload));
    if (actualDigest !== route.binding.payloadDigest) {
      throw new PlatformGatewayError('INVALID_ROUTE', 'entrypoint binding digest mismatch');
    }
    const key = routeKey(route.binding.payload.partition, route.binding.payload.entrypointId);
    if (this.#routes.has(key)) throw new PlatformGatewayError('INVALID_ROUTE', 'duplicate route');
    this.#routes.set(key, {
      binding: clone(route.binding),
      endpoint: route.endpoint,
      scenarioId: route.scenarioId,
    });
  }

  #assertGatewayUrl(value: string): void {
    if (normalizeUrl(value, 'GATEWAY_URL_MISMATCH') !== this.#gatewayUrl) {
      throw new PlatformGatewayError('GATEWAY_URL_MISMATCH');
    }
  }

  #conversation(partition: TenantPartitionKey, conversationId: string): ConversationRecord {
    const record = this.#conversations.get(scopedKey(partition, conversationId));
    if (record === undefined) throw new PlatformGatewayError('CONVERSATION_NOT_FOUND');
    return record;
  }

  #assertConversationAccess(record: ConversationRecord, principal: ScenarioPrincipal): void {
    if (!samePrincipalScope(record.principal, principal)) {
      throw new PlatformGatewayError('AUTH_SCOPE_MISMATCH');
    }
  }

  async #checkpoint(value: WireCheckpoint): Promise<WireCheckpoint> {
    try {
      return await validateWireCheckpoint(value);
    } catch (error) {
      throw new PlatformGatewayError('ENDPOINT_RESPONSE_INVALID', 'checkpoint invalid', {
        cause: error,
      });
    }
  }

  #claimSurface(partition: TenantPartitionKey, surfaceId: string, conversationId: string): void {
    const key = scopedKey(partition, surfaceId);
    const owner = this.#surfaceOwners.get(key);
    if (owner !== undefined && owner !== conversationId) {
      throw new PlatformGatewayError('SURFACE_CONFLICT');
    }
    this.#surfaceOwners.set(key, conversationId);
  }
}
