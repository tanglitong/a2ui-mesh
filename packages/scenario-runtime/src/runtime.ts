import {
  canonicalizeJson,
  digestJson,
  parseArtifactIdentity,
  parseJsonObject,
  sha256Hex,
  type ArtifactIdentity,
  type JsonObject,
} from '@a2ui-mesh/contracts';

import { ScenarioRuntimeError } from './errors.js';
import type {
  AuthoritativeSurfaceRecord,
  CommitSystemObservationRequest,
  ConversationScopePayload,
  ConversationScopeRecord,
  EntrypointBindingDefinition,
  GuardScenarioActionRequest,
  OpenConversationRequest,
  OpenConversationResult,
  PreparedScenarioAction,
  PublishSurfaceRequest,
  PublishedSurface,
  RecoverConversationRequest,
  RecoveredConversation,
  RegisteredEntrypointBinding,
  RegisteredScenarioDefinition,
  ScenarioActionDefinition,
  ScenarioActionResult,
  ScenarioRegistrationDefinition,
  ScenarioRuntimeOptions,
  ScenarioSessionRecord,
  ScenarioSystemEventDefinition,
  ScenarioSystemObservationResult,
  ScenarioTrustedActionResult,
  SurfaceInteractionLeaseRecord,
  TenantPartitionKey,
} from './types.js';

const digestPattern = /^[a-f0-9]{64}$/;

function ensureNonEmpty(value: string, label: string): void {
  if (value.trim().length === 0) {
    throw new ScenarioRuntimeError('INVALID_SCENARIO_DEFINITION', `${label} must not be empty`);
  }
}

function ensureUnique(values: readonly string[], label: string): void {
  if (new Set(values).size !== values.length) {
    throw new ScenarioRuntimeError('INVALID_SCENARIO_DEFINITION', `${label} must be unique`);
  }
}

function asJsonObject(value: unknown): JsonObject {
  return parseJsonObject(value);
}

function clone<Value>(value: Value): Value {
  return structuredClone(value);
}

function partitionKey(partition: TenantPartitionKey): string {
  return canonicalizeJson(partition);
}

function registryKey(partition: TenantPartitionKey, id: string): string {
  return `${partitionKey(partition)}\u0000${id}`;
}

function parseTimestamp(value: string): number {
  const parsed = Date.parse(value);
  if (!Number.isFinite(parsed))
    throw new ScenarioRuntimeError('STALE_SURFACE', 'invalid timestamp');
  return parsed;
}

function assertArtifact(identity: ArtifactIdentity): void {
  try {
    parseArtifactIdentity(identity);
  } catch (error) {
    throw new ScenarioRuntimeError('ARTIFACT_IDENTITY_INVALID', undefined, { cause: error });
  }
}

function normalizeOrigin(origin: string): string {
  try {
    return new URL(origin).origin;
  } catch (error) {
    throw new ScenarioRuntimeError('ENTRYPOINT_ORIGIN_DENIED', 'origin is invalid', {
      cause: error,
    });
  }
}

function assertPartition(partition: TenantPartitionKey): void {
  ensureNonEmpty(partition.organizationId, 'partition.organizationId');
  ensureNonEmpty(partition.projectId, 'partition.projectId');
  ensureNonEmpty(partition.tenantId, 'partition.tenantId');
}

function assertActionDefinition(
  action: ScenarioActionDefinition,
  states: ReadonlySet<string>,
): void {
  ensureNonEmpty(action.actionId, 'actionId');
  ensureNonEmpty(action.actionVersion, 'actionVersion');
  assertArtifact(action.contextSchema);
  if (action.sourceStates.length === 0) {
    throw new ScenarioRuntimeError('INVALID_SCENARIO_DEFINITION', 'action needs source states');
  }
  ensureUnique(action.sourceStates, `${action.actionId}.sourceStates`);
  for (const sourceState of action.sourceStates) {
    if (!states.has(sourceState)) {
      throw new ScenarioRuntimeError('INVALID_SCENARIO_DEFINITION', 'unknown action source state');
    }
  }

  if (action.executionBoundary === 'TRUSTED_HOST') {
    if (
      (action.effect !== 'READ' && action.effect !== 'TRANSITION') ||
      action.trustedCapabilityId === undefined ||
      action.toolId !== undefined
    ) {
      throw new ScenarioRuntimeError('INVALID_SCENARIO_DEFINITION', 'invalid trusted action');
    }
    ensureNonEmpty(action.trustedCapabilityId, 'trustedCapabilityId');
  } else if (action.trustedCapabilityId !== undefined) {
    throw new ScenarioRuntimeError(
      'INVALID_SCENARIO_DEFINITION',
      'standard action cannot be trusted',
    );
  }

  switch (action.effect) {
    case 'TRANSITION':
      if (action.targetState === undefined || action.toolId !== undefined) {
        throw new ScenarioRuntimeError('INVALID_SCENARIO_DEFINITION', 'invalid transition action');
      }
      if (!states.has(action.targetState)) {
        throw new ScenarioRuntimeError('INVALID_SCENARIO_DEFINITION', 'unknown transition target');
      }
      break;
    case 'READ':
      if (
        action.targetState !== undefined ||
        (action.executionBoundary === 'STANDARD' && action.toolId === undefined)
      ) {
        throw new ScenarioRuntimeError('INVALID_SCENARIO_DEFINITION', 'invalid read action');
      }
      break;
    case 'COMMAND':
      if (
        action.executionBoundary !== 'STANDARD' ||
        action.targetState !== undefined ||
        action.toolId === undefined
      ) {
        throw new ScenarioRuntimeError('INVALID_SCENARIO_DEFINITION', 'invalid command action');
      }
      break;
    case 'CONVERSATIONAL':
      if (
        action.executionBoundary !== 'STANDARD' ||
        action.targetState !== undefined ||
        action.toolId !== undefined
      ) {
        throw new ScenarioRuntimeError(
          'INVALID_SCENARIO_DEFINITION',
          'invalid conversational action',
        );
      }
      break;
  }
}

function assertSystemEventDefinition(
  event: ScenarioSystemEventDefinition,
  states: ReadonlySet<string>,
): void {
  ensureNonEmpty(event.eventId, 'eventId');
  ensureNonEmpty(event.eventVersion, 'eventVersion');
  assertArtifact(event.evidenceSchema);
  if (event.sourceKinds.length === 0 || event.sourceStates.length === 0) {
    throw new ScenarioRuntimeError('INVALID_SCENARIO_DEFINITION', 'system event needs sources');
  }
  ensureUnique(event.sourceKinds, `${event.eventId}.sourceKinds`);
  ensureUnique(event.sourceStates, `${event.eventId}.sourceStates`);
  for (const sourceState of event.sourceStates) {
    if (!states.has(sourceState)) {
      throw new ScenarioRuntimeError(
        'INVALID_SCENARIO_DEFINITION',
        'unknown system event source state',
      );
    }
  }
  if (!states.has(event.targetState)) {
    throw new ScenarioRuntimeError('INVALID_SCENARIO_DEFINITION', 'unknown system event target');
  }
}

function assertScenarioDefinition(definition: ScenarioRegistrationDefinition): void {
  assertPartition(definition.partition);
  ensureNonEmpty(definition.registrationId, 'registrationId');
  ensureNonEmpty(definition.agentId, 'agentId');
  assertArtifact(definition.release);
  if (!Number.isSafeInteger(definition.sessionTtlMs) || definition.sessionTtlMs <= 0) {
    throw new ScenarioRuntimeError('INVALID_SCENARIO_DEFINITION', 'sessionTtlMs must be positive');
  }
  const stateIds = definition.states.map((state) => state.stateId);
  const actionIds = definition.actions.map((action) => action.actionId);
  const eventIds = definition.systemEvents.map((event) => event.eventId);
  ensureUnique(stateIds, 'state IDs');
  ensureUnique(actionIds, 'action IDs');
  ensureUnique(eventIds, 'system event IDs');
  ensureUnique(definition.allowedEntrypointBindingPayloadDigests, 'entrypoint binding digests');
  if (definition.states.length === 0 || !stateIds.includes(definition.initialState)) {
    throw new ScenarioRuntimeError('INVALID_SCENARIO_DEFINITION', 'initial state is missing');
  }
  for (const digest of definition.allowedEntrypointBindingPayloadDigests) {
    if (!digestPattern.test(digest)) {
      throw new ScenarioRuntimeError('INVALID_SCENARIO_DEFINITION', 'invalid entrypoint digest');
    }
  }
  const states = new Set(stateIds);
  const actions = new Map(definition.actions.map((action) => [action.actionId, action]));
  for (const action of definition.actions) assertActionDefinition(action, states);
  for (const event of definition.systemEvents) assertSystemEventDefinition(event, states);
  for (const state of definition.states) {
    ensureNonEmpty(state.stateId, 'stateId');
    ensureUnique(state.actionIds, `${state.stateId}.actionIds`);
    if (state.terminal && state.actionIds.length > 0) {
      throw new ScenarioRuntimeError('INVALID_SCENARIO_DEFINITION', 'terminal state has actions');
    }
    for (const actionId of state.actionIds) {
      const action = actions.get(actionId);
      if (!action?.sourceStates.includes(state.stateId)) {
        throw new ScenarioRuntimeError(
          'INVALID_SCENARIO_DEFINITION',
          'state action mapping is invalid',
        );
      }
    }
  }
  for (const action of definition.actions) {
    for (const sourceState of action.sourceStates) {
      const state = definition.states.find((candidate) => candidate.stateId === sourceState);
      if (!state?.actionIds.includes(action.actionId)) {
        throw new ScenarioRuntimeError(
          'INVALID_SCENARIO_DEFINITION',
          'action source mapping is invalid',
        );
      }
    }
  }
}

function assertEntrypointDefinition(definition: EntrypointBindingDefinition): void {
  assertPartition(definition.partition);
  ensureNonEmpty(definition.entrypointId, 'entrypointId');
  ensureNonEmpty(definition.registrationId, 'registrationId');
  ensureNonEmpty(definition.agentId, 'agentId');
  if (definition.allowedOrigins.length === 0) {
    throw new ScenarioRuntimeError('INVALID_SCENARIO_DEFINITION', 'entrypoint needs an origin');
  }
  let origins: string[];
  try {
    origins = definition.allowedOrigins.map(normalizeOrigin);
  } catch (error) {
    throw new ScenarioRuntimeError('INVALID_SCENARIO_DEFINITION', 'invalid allowed origin', {
      cause: error,
    });
  }
  ensureUnique(origins, 'allowedOrigins');
}

function samePrincipalScope(
  session: ScenarioSessionRecord,
  principal: OpenConversationRequest['principal'],
): boolean {
  return session.ownerUserId === principal.userId;
}

export class ScenarioRuntime {
  readonly #clock: ScenarioRuntimeOptions['clock'];
  readonly #contextValidator: ScenarioRuntimeOptions['contextValidator'];
  readonly #entrypoints = new Map<string, RegisteredEntrypointBinding>();
  readonly #idGenerator: ScenarioRuntimeOptions['idGenerator'];
  readonly #registrations = new Map<string, RegisteredScenarioDefinition>();
  readonly #store: ScenarioRuntimeOptions['store'];

  constructor(options: ScenarioRuntimeOptions) {
    this.#clock = options.clock;
    this.#contextValidator = options.contextValidator;
    this.#idGenerator = options.idGenerator;
    this.#store = options.store;
  }

  async registerEntrypoint(
    definition: EntrypointBindingDefinition,
  ): Promise<RegisteredEntrypointBinding> {
    assertEntrypointDefinition(definition);
    const payload = clone(definition);
    const payloadDigest = await digestJson(asJsonObject(payload));
    const registered: RegisteredEntrypointBinding = {
      payload: clone(payload),
      payloadDigest,
      ref: `urn:a2ui-mesh:entrypoint:${definition.entrypointId}:${payloadDigest}`,
    };
    const key = registryKey(definition.partition, definition.entrypointId);
    const existing = this.#entrypoints.get(key);
    if (existing !== undefined && existing.payloadDigest !== payloadDigest) {
      throw new ScenarioRuntimeError('INVALID_SCENARIO_DEFINITION', 'entrypoint identity drift');
    }
    this.#entrypoints.set(key, registered);
    return clone(registered);
  }

  async registerScenario(
    definition: ScenarioRegistrationDefinition,
  ): Promise<RegisteredScenarioDefinition> {
    assertScenarioDefinition(definition);
    const payload = clone(definition);
    const payloadDigest = await digestJson(asJsonObject(payload));
    const registered: RegisteredScenarioDefinition = {
      payload: clone(payload),
      payloadDigest,
      ref: `urn:a2ui-mesh:scenario:${definition.registrationId}:${payloadDigest}`,
    };
    const key = registryKey(definition.partition, definition.registrationId);
    const existing = this.#registrations.get(key);
    if (existing !== undefined && existing.payloadDigest !== payloadDigest) {
      throw new ScenarioRuntimeError('INVALID_SCENARIO_DEFINITION', 'registration identity drift');
    }
    this.#registrations.set(key, registered);
    return clone(registered);
  }

  async openConversation(request: OpenConversationRequest): Promise<OpenConversationResult> {
    const entrypoint = this.#entrypoints.get(
      registryKey(request.principal.partition, request.entrypointId),
    );
    if (entrypoint === undefined) throw new ScenarioRuntimeError('ENTRYPOINT_NOT_FOUND');
    if (entrypoint.payload.status !== 'active')
      throw new ScenarioRuntimeError('ENTRYPOINT_BLOCKED');
    if (
      !entrypoint.payload.allowedOrigins
        .map(normalizeOrigin)
        .includes(normalizeOrigin(request.origin))
    ) {
      throw new ScenarioRuntimeError('ENTRYPOINT_ORIGIN_DENIED');
    }
    const registration = this.#registrations.get(
      registryKey(request.principal.partition, entrypoint.payload.registrationId),
    );
    if (registration === undefined) throw new ScenarioRuntimeError('REGISTRATION_NOT_FOUND');
    if (
      registration.payload.agentId !== entrypoint.payload.agentId ||
      !registration.payload.allowedEntrypointBindingPayloadDigests.includes(
        entrypoint.payloadDigest,
      )
    ) {
      throw new ScenarioRuntimeError('ENTRYPOINT_REGISTRATION_MISMATCH');
    }

    if (request.existingThreadId !== undefined) {
      if (entrypoint.payload.threadPolicy !== 'resume_same_registration_only') {
        throw new ScenarioRuntimeError('THREAD_REGISTRATION_CONFLICT');
      }
      const conversation = await this.#store.getConversation(
        request.principal.partition,
        request.existingThreadId,
      );
      if (conversation === undefined) throw new ScenarioRuntimeError('CONVERSATION_NOT_FOUND');
      if (
        conversation.payload.registrationId !== registration.payload.registrationId ||
        conversation.payload.agentId !== registration.payload.agentId ||
        conversation.payload.userId !== request.principal.userId
      ) {
        throw new ScenarioRuntimeError('THREAD_REGISTRATION_CONFLICT');
      }
      const session = await this.#store.getSession(
        request.principal.partition,
        conversation.scenarioSessionId,
      );
      if (session === undefined) throw new ScenarioRuntimeError('SESSION_NOT_FOUND');
      this.#assertSessionLive(session);
      return { conversation, created: false, registration: clone(registration), session };
    }

    const now = this.#clock.now();
    const threadId = this.#idGenerator.next('thread');
    const scenarioSessionId = this.#idGenerator.next('session');
    const scopePayload: ConversationScopePayload = {
      agentId: registration.payload.agentId,
      partition: clone(request.principal.partition),
      registrationId: registration.payload.registrationId,
      threadId,
      userId: request.principal.userId,
    };
    const scopePayloadDigest = await digestJson(scopePayload);
    const conversation: ConversationScopeRecord = {
      createdAt: now.toISOString(),
      payload: scopePayload,
      payloadDigest: scopePayloadDigest,
      ref: `urn:a2ui-mesh:conversation:${threadId}:${scopePayloadDigest}`,
      scenarioSessionId,
    };
    const session: ScenarioSessionRecord = {
      agentId: registration.payload.agentId,
      businessRefs: [],
      commandStatus: 'idle',
      conversationScopePayloadDigest: scopePayloadDigest,
      expiresAt: new Date(now.getTime() + registration.payload.sessionTtlMs).toISOString(),
      orchestrationState: registration.payload.initialState,
      ownerUserId: request.principal.userId,
      partition: clone(request.principal.partition),
      registrationId: registration.payload.registrationId,
      release: clone(registration.payload.release),
      runLaneId: `run-lane:${scopePayloadDigest}`,
      scenarioSessionId,
      sessionQuotaLeaseId: `session-quota:${scenarioSessionId}`,
      stateVersion: 1,
      threadId,
    };
    const opened = await this.#store.openConversation(conversation, session);
    const storedSession = await this.#store.getSession(
      request.principal.partition,
      opened.conversation.scenarioSessionId,
    );
    if (storedSession === undefined) throw new ScenarioRuntimeError('SESSION_NOT_FOUND');
    return {
      conversation: opened.conversation,
      created: opened.created,
      registration: clone(registration),
      session: storedSession,
    };
  }

  async recoverConversation(request: RecoverConversationRequest): Promise<RecoveredConversation> {
    const conversation = await this.#store.getConversation(
      request.principal.partition,
      request.threadId,
    );
    if (conversation === undefined) throw new ScenarioRuntimeError('CONVERSATION_NOT_FOUND');
    const session = await this.#store.getSession(
      request.principal.partition,
      conversation.scenarioSessionId,
    );
    if (session === undefined) throw new ScenarioRuntimeError('SESSION_NOT_FOUND');
    if (!samePrincipalScope(session, request.principal)) {
      throw new ScenarioRuntimeError('CONVERSATION_SCOPE_MISMATCH');
    }
    this.#assertSessionLive(session);
    const registration = this.#registrations.get(
      registryKey(request.principal.partition, session.registrationId),
    );
    if (registration === undefined) throw new ScenarioRuntimeError('REGISTRATION_NOT_FOUND');

    let activeSurface: AuthoritativeSurfaceRecord | undefined;
    let interaction: RecoveredConversation['interaction'] = 'read_only';
    if (session.activeSurfaceId !== undefined) {
      const surface = await this.#store.getSurface(
        request.principal.partition,
        session.activeSurfaceId,
      );
      if (
        surface?.status === 'active' &&
        parseTimestamp(surface.expiresAt) > this.#clock.now().getTime()
      ) {
        activeSurface = surface;
        const lease = await this.#store.getLease(
          request.principal.partition,
          surface.writerLeaseId,
        );
        if (
          lease?.status === 'active' &&
          lease.authEpoch === request.principal.authEpoch &&
          lease.authSessionId === request.principal.authSessionId &&
          lease.clientInstanceId === request.principal.clientInstanceId &&
          parseTimestamp(lease.expiresAt) > this.#clock.now().getTime()
        ) {
          interaction = 'writer';
        }
      }
    }
    return {
      activeSurface,
      conversation,
      created: false,
      interaction,
      registration: clone(registration),
      session,
    };
  }

  async publishSurface(request: PublishSurfaceRequest): Promise<PublishedSurface> {
    if (!digestPattern.test(request.canonicalSnapshotDigest)) {
      throw new ScenarioRuntimeError('ARTIFACT_IDENTITY_INVALID');
    }
    assertArtifact(request.checkpoint);
    if (!Number.isSafeInteger(request.surfaceTtlMs) || request.surfaceTtlMs <= 0) {
      throw new ScenarioRuntimeError('SURFACE_POLICY_INVALID');
    }
    const session = await this.#loadOwnedSession(request.principal, request.scenarioSessionId);
    if (session.conversationScopePayloadDigest !== request.conversationScopePayloadDigest) {
      throw new ScenarioRuntimeError('CONVERSATION_SCOPE_MISMATCH');
    }
    if (session.stateVersion !== request.expectedStateVersion) {
      throw new ScenarioRuntimeError('STALE_STATE_VERSION');
    }
    const registration = this.#registrations.get(
      registryKey(request.principal.partition, session.registrationId),
    );
    if (registration === undefined) throw new ScenarioRuntimeError('REGISTRATION_NOT_FOUND');
    const state = registration.payload.states.find(
      (candidate) => candidate.stateId === session.orchestrationState,
    );
    if (state === undefined) throw new ScenarioRuntimeError('ACTION_SOURCE_STATE_INVALID');
    for (const [componentId, actionIds] of Object.entries(request.allowedActionsByComponent)) {
      ensureNonEmpty(componentId, 'componentId');
      ensureUnique(actionIds, `${componentId}.actionIds`);
      if (actionIds.some((actionId) => !state.actionIds.includes(actionId))) {
        throw new ScenarioRuntimeError('SURFACE_POLICY_INVALID');
      }
    }

    const now = this.#clock.now();
    const expiresAt = new Date(now.getTime() + request.surfaceTtlMs).toISOString();
    const surfaceId = this.#idGenerator.next('surface');
    const leaseId = this.#idGenerator.next('lease');
    const surface: AuthoritativeSurfaceRecord = {
      allowedActionsByComponent: clone(request.allowedActionsByComponent),
      canonicalSnapshotDigest: request.canonicalSnapshotDigest,
      checkpoint: clone(request.checkpoint),
      createdAt: now.toISOString(),
      expiresAt,
      orchestrationState: session.orchestrationState,
      partition: clone(request.principal.partition),
      registrationId: session.registrationId,
      revision: 1,
      scenarioSessionId: session.scenarioSessionId,
      stateVersion: session.stateVersion,
      status: 'active',
      surfaceEpoch: 1,
      surfaceId,
      threadId: session.threadId,
      writerLeaseId: leaseId,
    };
    const lease: SurfaceInteractionLeaseRecord = {
      authEpoch: request.principal.authEpoch,
      authSessionId: request.principal.authSessionId,
      clientInstanceId: request.principal.clientInstanceId,
      expiresAt,
      leaseEpoch: 1,
      leaseId,
      partition: clone(request.principal.partition),
      scenarioSessionId: session.scenarioSessionId,
      status: 'active',
      surfaceId,
      threadId: session.threadId,
    };
    return this.#store.publishSurface(request.expectedStateVersion, surface, lease);
  }

  async guardAction(request: GuardScenarioActionRequest): Promise<PreparedScenarioAction> {
    parseTimestamp(request.standardAction.timestamp);
    const session = await this.#loadOwnedSession(request.principal, request.scenarioSessionId);
    const surface = await this.#store.getSurface(
      request.principal.partition,
      request.standardAction.surfaceId,
    );
    if (surface === undefined) throw new ScenarioRuntimeError('STALE_SURFACE');
    this.#assertSurfaceIdentity(request, session, surface);
    const registration = this.#registrations.get(
      registryKey(request.principal.partition, request.registrationId),
    );
    if (registration === undefined) throw new ScenarioRuntimeError('REGISTRATION_NOT_FOUND');
    const action = registration.payload.actions.find(
      (candidate) => candidate.actionId === request.standardAction.name,
    );
    if (action === undefined) throw new ScenarioRuntimeError('ACTION_NOT_ALLOWED');
    const allowed = surface.allowedActionsByComponent[request.standardAction.sourceComponentId];
    if (!allowed?.includes(action.actionId)) {
      throw new ScenarioRuntimeError('ACTION_NOT_ALLOWED');
    }
    let context: JsonObject;
    try {
      context = await this.#contextValidator.validate(
        action.contextSchema,
        request.standardAction.context,
      );
    } catch (error) {
      throw new ScenarioRuntimeError('ACTION_CONTEXT_INVALID', undefined, { cause: error });
    }
    const normalizedTargetPayload = asJsonObject({
      actionId: action.actionId,
      context,
      sourceComponentId: request.standardAction.sourceComponentId,
    });
    const normalizedTargetDigest = await digestJson(normalizedTargetPayload);
    const normalizedActionTarget: ArtifactIdentity = {
      payloadDigest: normalizedTargetDigest,
      ref: `urn:a2ui-mesh:action-target:${normalizedTargetDigest}`,
    };
    const logicalPayload = asJsonObject({
      actionId: action.actionId,
      actionVersion: action.actionVersion,
      conversationScopePayloadDigest: request.conversationScopePayloadDigest,
      normalizedActionTarget,
      orchestrationState: surface.orchestrationState,
      registrationId: request.registrationId,
      scenarioSessionId: request.scenarioSessionId,
      stateVersion: surface.stateVersion,
    });
    const logicalOperationKey = await sha256Hex(
      `a2ui-logical-operation-v1\u0000${canonicalizeJson(logicalPayload)}`,
    );
    const inputDigest = await digestJson(logicalPayload);
    const existing = await this.#store.getActionResult(
      request.principal.partition,
      logicalOperationKey,
    );
    if (existing?.inputDigest !== undefined && existing.inputDigest !== inputDigest) {
      throw new ScenarioRuntimeError('ACTION_DIGEST_CONFLICT');
    }
    const lease = await this.#store.getLease(
      request.principal.partition,
      request.clientMeta.interactionLeaseId,
    );
    if (
      lease?.surfaceId !== surface.surfaceId ||
      lease.scenarioSessionId !== session.scenarioSessionId ||
      lease.threadId !== session.threadId ||
      lease.leaseEpoch !== request.clientMeta.interactionLeaseEpoch ||
      lease.authEpoch !== request.principal.authEpoch ||
      lease.authSessionId !== request.principal.authSessionId ||
      lease.clientInstanceId !== request.principal.clientInstanceId
    ) {
      throw new ScenarioRuntimeError('INTERACTION_LEASE_INVALID');
    }
    if (existing === undefined) this.#assertActionIsCurrent(session, surface, action, lease);
    return {
      action: clone(action),
      clientActionNonce: request.clientMeta.clientActionNonce,
      context,
      conversationScopePayloadDigest: request.conversationScopePayloadDigest,
      inputDigest,
      logicalOperationKey,
      normalizedActionTarget,
      principal: clone(request.principal),
      session,
      surface,
    };
  }

  async dispatchLocalAction(request: GuardScenarioActionRequest): Promise<ScenarioActionResult> {
    const prepared = await this.guardAction(request);
    const existing = await this.#store.getActionResult(
      request.principal.partition,
      prepared.logicalOperationKey,
    );
    if (existing !== undefined) return { ...existing.result, status: 'duplicate' };
    if (
      prepared.action.executionBoundary !== 'STANDARD' ||
      (prepared.action.effect !== 'READ' && prepared.action.effect !== 'TRANSITION')
    ) {
      throw new ScenarioRuntimeError('ACTION_EFFECT_REQUIRES_EXECUTOR');
    }
    return this.#store.commitLocalAction(prepared);
  }

  async commitTrustedAction(
    prepared: PreparedScenarioAction,
    trustedEvidence: ArtifactIdentity,
  ): Promise<ScenarioTrustedActionResult> {
    assertArtifact(trustedEvidence);
    if (
      prepared.action.executionBoundary !== 'TRUSTED_HOST' ||
      prepared.action.effect !== 'TRANSITION'
    ) {
      throw new ScenarioRuntimeError('ACTION_EFFECT_REQUIRES_EXECUTOR');
    }
    const result = await this.#store.commitLocalAction(prepared);
    return { ...result, trustedEvidence: clone(trustedEvidence) };
  }

  async commitSystemObservation(
    request: CommitSystemObservationRequest,
  ): Promise<ScenarioSystemObservationResult> {
    assertArtifact(request.evidence);
    assertArtifact(request.evidenceSchema);
    const session = await this.#loadOwnedSession(request.principal, request.scenarioSessionId);
    const registration = this.#registrations.get(
      registryKey(request.principal.partition, session.registrationId),
    );
    if (registration === undefined) throw new ScenarioRuntimeError('REGISTRATION_NOT_FOUND');
    const event = registration.payload.systemEvents.find(
      (candidate) => candidate.eventId === request.eventId,
    );
    if (
      event === undefined ||
      !event.sourceKinds.includes(request.sourceKind) ||
      event.evidenceSchema.ref !== request.evidenceSchema.ref ||
      event.evidenceSchema.payloadDigest !== request.evidenceSchema.payloadDigest
    ) {
      throw new ScenarioRuntimeError('SYSTEM_EVENT_INVALID');
    }
    const logicalObservationKey = await sha256Hex(
      `a2ui-system-observation-v1\u0000${canonicalizeJson(
        asJsonObject({
          eventId: event.eventId,
          eventVersion: event.eventVersion,
          evidence: request.evidence,
          registrationId: session.registrationId,
          scenarioSessionId: session.scenarioSessionId,
          sourceKind: request.sourceKind,
        }),
      )}`,
    );
    const existing = await this.#store.getSystemObservationResult(
      request.principal.partition,
      logicalObservationKey,
    );
    if (existing !== undefined) return { ...existing, status: 'duplicate' };
    if (
      session.stateVersion !== request.expectedStateVersion ||
      !event.sourceStates.includes(session.orchestrationState)
    ) {
      throw new ScenarioRuntimeError('STALE_STATE_VERSION');
    }
    return this.#store.commitSystemObservation({
      event: clone(event),
      evidence: clone(request.evidence),
      logicalObservationKey,
      principal: clone(request.principal),
      session,
      sourceKind: request.sourceKind,
    });
  }

  async #loadOwnedSession(
    principal: OpenConversationRequest['principal'],
    scenarioSessionId: string,
  ): Promise<ScenarioSessionRecord> {
    const session = await this.#store.getSession(principal.partition, scenarioSessionId);
    if (session === undefined) throw new ScenarioRuntimeError('SESSION_NOT_FOUND');
    if (!samePrincipalScope(session, principal)) {
      throw new ScenarioRuntimeError('CONVERSATION_SCOPE_MISMATCH');
    }
    this.#assertSessionLive(session);
    return session;
  }

  #assertSessionLive(session: ScenarioSessionRecord): void {
    if (parseTimestamp(session.expiresAt) <= this.#clock.now().getTime()) {
      throw new ScenarioRuntimeError('SESSION_EXPIRED');
    }
  }

  #assertSurfaceIdentity(
    request: GuardScenarioActionRequest,
    session: ScenarioSessionRecord,
    surface: AuthoritativeSurfaceRecord,
  ): void {
    if (
      request.registrationId !== session.registrationId ||
      request.conversationScopePayloadDigest !== session.conversationScopePayloadDigest ||
      surface.registrationId !== session.registrationId ||
      surface.scenarioSessionId !== session.scenarioSessionId ||
      surface.threadId !== session.threadId
    ) {
      throw new ScenarioRuntimeError('CONVERSATION_SCOPE_MISMATCH');
    }
    if (request.clientMeta.authEpoch !== request.principal.authEpoch) {
      throw new ScenarioRuntimeError('AUTH_EPOCH_MISMATCH');
    }
    if (
      request.clientMeta.surfaceEpoch !== surface.surfaceEpoch ||
      request.clientMeta.surfaceRevision !== surface.revision ||
      request.clientMeta.canonicalSnapshotDigest !== surface.canonicalSnapshotDigest
    ) {
      throw new ScenarioRuntimeError('STALE_SURFACE');
    }
  }

  #assertActionIsCurrent(
    session: ScenarioSessionRecord,
    surface: AuthoritativeSurfaceRecord,
    action: ScenarioActionDefinition,
    lease: SurfaceInteractionLeaseRecord,
  ): void {
    if (
      surface.status !== 'active' ||
      session.activeSurfaceId !== surface.surfaceId ||
      surface.stateVersion !== session.stateVersion ||
      parseTimestamp(surface.expiresAt) <= this.#clock.now().getTime()
    ) {
      throw new ScenarioRuntimeError('SURFACE_NOT_ACTIVE');
    }
    if (!action.sourceStates.includes(session.orchestrationState)) {
      throw new ScenarioRuntimeError('ACTION_SOURCE_STATE_INVALID');
    }
    if (
      lease.leaseId !== surface.writerLeaseId ||
      lease.status !== 'active' ||
      parseTimestamp(lease.expiresAt) <= this.#clock.now().getTime()
    ) {
      throw new ScenarioRuntimeError('INTERACTION_LEASE_INVALID');
    }
  }
}
