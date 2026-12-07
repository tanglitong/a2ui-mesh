import { canonicalizeJson } from '@a2ui-mesh/contracts';

import { ScenarioRuntimeError } from './errors.js';
import type {
  AuthoritativeSurfaceRecord,
  ConversationScopeRecord,
  PreparedScenarioAction,
  PreparedSystemObservation,
  PublishedSurface,
  ScenarioActionResult,
  ScenarioSessionRecord,
  ScenarioStore,
  ScenarioSystemObservationResult,
  SurfaceInteractionLeaseRecord,
  TenantPartitionKey,
} from './types.js';

interface StoredActionResult {
  readonly clientActionNonce: string;
  readonly inputDigest: string;
  readonly result: ScenarioActionResult;
  readonly scenarioSessionId: string;
}

function clone<Value>(value: Value): Value {
  return structuredClone(value);
}

function partitionKey(partition: TenantPartitionKey): string {
  return canonicalizeJson(partition);
}

function scopedKey(partition: TenantPartitionKey, id: string): string {
  return `${partitionKey(partition)}\u0000${id}`;
}

function operationKey(partition: TenantPartitionKey, logicalOperationKey: string): string {
  return scopedKey(partition, logicalOperationKey);
}

function nonceKey(
  partition: TenantPartitionKey,
  scenarioSessionId: string,
  clientActionNonce: string,
): string {
  return `${partitionKey(partition)}\u0000${scenarioSessionId}\u0000${clientActionNonce}`;
}

export class MemoryScenarioStore implements ScenarioStore {
  readonly #actions = new Map<string, StoredActionResult>();
  readonly #conversations = new Map<string, ConversationScopeRecord>();
  readonly #leases = new Map<string, SurfaceInteractionLeaseRecord>();
  readonly #nonceOperations = new Map<string, string>();
  readonly #sessions = new Map<string, ScenarioSessionRecord>();
  readonly #surfaces = new Map<string, AuthoritativeSurfaceRecord>();
  readonly #systemObservations = new Map<string, ScenarioSystemObservationResult>();

  async openConversation(
    conversation: ConversationScopeRecord,
    session: ScenarioSessionRecord,
  ): Promise<{ readonly conversation: ConversationScopeRecord; readonly created: boolean }> {
    await Promise.resolve();
    const key = scopedKey(conversation.payload.partition, conversation.payload.threadId);
    const existing = this.#conversations.get(key);
    if (existing !== undefined) {
      if (existing.payloadDigest !== conversation.payloadDigest) {
        throw new ScenarioRuntimeError(
          'THREAD_REGISTRATION_CONFLICT',
          'thread already belongs to another conversation scope',
        );
      }
      return { conversation: clone(existing), created: false };
    }

    const sessionKey = scopedKey(session.partition, session.scenarioSessionId);
    if (this.#sessions.has(sessionKey)) {
      throw new ScenarioRuntimeError(
        'THREAD_REGISTRATION_CONFLICT',
        'scenario session identifier is already in use',
      );
    }
    this.#conversations.set(key, clone(conversation));
    this.#sessions.set(sessionKey, clone(session));
    return { conversation: clone(conversation), created: true };
  }

  async getConversation(
    partition: TenantPartitionKey,
    threadId: string,
  ): Promise<ConversationScopeRecord | undefined> {
    await Promise.resolve();
    const value = this.#conversations.get(scopedKey(partition, threadId));
    return value === undefined ? undefined : clone(value);
  }

  async getSession(
    partition: TenantPartitionKey,
    scenarioSessionId: string,
  ): Promise<ScenarioSessionRecord | undefined> {
    await Promise.resolve();
    const value = this.#sessions.get(scopedKey(partition, scenarioSessionId));
    return value === undefined ? undefined : clone(value);
  }

  async publishSurface(
    expectedStateVersion: number,
    surface: AuthoritativeSurfaceRecord,
    lease: SurfaceInteractionLeaseRecord,
  ): Promise<PublishedSurface> {
    await Promise.resolve();
    const sessionKey = scopedKey(surface.partition, surface.scenarioSessionId);
    const currentSession = this.#sessions.get(sessionKey);
    if (currentSession === undefined) {
      throw new ScenarioRuntimeError('SESSION_NOT_FOUND');
    }
    if (currentSession.stateVersion !== expectedStateVersion) {
      throw new ScenarioRuntimeError('STALE_STATE_VERSION');
    }
    if (currentSession.orchestrationState !== surface.orchestrationState) {
      throw new ScenarioRuntimeError('ACTION_SOURCE_STATE_INVALID');
    }

    if (currentSession.activeSurfaceId !== undefined) {
      const previousKey = scopedKey(surface.partition, currentSession.activeSurfaceId);
      const previous = this.#surfaces.get(previousKey);
      if (previous?.status === 'active') {
        this.#surfaces.set(previousKey, { ...previous, status: 'frozen' });
        const previousLeaseKey = scopedKey(surface.partition, previous.writerLeaseId);
        const previousLease = this.#leases.get(previousLeaseKey);
        if (previousLease?.status === 'active') {
          this.#leases.set(previousLeaseKey, { ...previousLease, status: 'revoked' });
        }
      }
    }

    this.#surfaces.set(scopedKey(surface.partition, surface.surfaceId), clone(surface));
    this.#leases.set(scopedKey(lease.partition, lease.leaseId), clone(lease));
    this.#sessions.set(sessionKey, { ...currentSession, activeSurfaceId: surface.surfaceId });
    return { lease: clone(lease), surface: clone(surface) };
  }

  async getSurface(
    partition: TenantPartitionKey,
    surfaceId: string,
  ): Promise<AuthoritativeSurfaceRecord | undefined> {
    await Promise.resolve();
    const value = this.#surfaces.get(scopedKey(partition, surfaceId));
    return value === undefined ? undefined : clone(value);
  }

  async getLease(
    partition: TenantPartitionKey,
    leaseId: string,
  ): Promise<SurfaceInteractionLeaseRecord | undefined> {
    await Promise.resolve();
    const value = this.#leases.get(scopedKey(partition, leaseId));
    return value === undefined ? undefined : clone(value);
  }

  async getActionResult(
    partition: TenantPartitionKey,
    logicalOperationKey: string,
  ): Promise<{ readonly inputDigest: string; readonly result: ScenarioActionResult } | undefined> {
    await Promise.resolve();
    const value = this.#actions.get(operationKey(partition, logicalOperationKey));
    return value === undefined
      ? undefined
      : { inputDigest: value.inputDigest, result: clone(value.result) };
  }

  async commitLocalAction(prepared: PreparedScenarioAction): Promise<ScenarioActionResult> {
    await Promise.resolve();
    const actionKey = operationKey(prepared.principal.partition, prepared.logicalOperationKey);
    const existing = this.#actions.get(actionKey);
    if (existing !== undefined) {
      if (existing.inputDigest !== prepared.inputDigest) {
        throw new ScenarioRuntimeError('ACTION_DIGEST_CONFLICT');
      }
      return { ...clone(existing.result), status: 'duplicate' };
    }

    const actionNonceKey = nonceKey(
      prepared.principal.partition,
      prepared.session.scenarioSessionId,
      prepared.clientActionNonce,
    );
    const nonceOperation = this.#nonceOperations.get(actionNonceKey);
    if (nonceOperation !== undefined && nonceOperation !== prepared.logicalOperationKey) {
      throw new ScenarioRuntimeError('ACTION_NONCE_CONFLICT');
    }

    const sessionKey = scopedKey(prepared.principal.partition, prepared.session.scenarioSessionId);
    const currentSession = this.#sessions.get(sessionKey);
    if (currentSession === undefined) throw new ScenarioRuntimeError('SESSION_NOT_FOUND');
    if (currentSession.stateVersion !== prepared.session.stateVersion) {
      throw new ScenarioRuntimeError('STALE_STATE_VERSION');
    }
    if (!prepared.action.sourceStates.includes(currentSession.orchestrationState)) {
      throw new ScenarioRuntimeError('ACTION_SOURCE_STATE_INVALID');
    }

    const surfaceKey = scopedKey(prepared.principal.partition, prepared.surface.surfaceId);
    const currentSurface = this.#surfaces.get(surfaceKey);
    if (
      currentSurface?.status !== 'active' ||
      currentSession.activeSurfaceId !== currentSurface.surfaceId
    ) {
      throw new ScenarioRuntimeError('SURFACE_NOT_ACTIVE');
    }

    let nextSession = currentSession;
    let nextSurface = currentSurface;
    if (prepared.action.effect === 'TRANSITION') {
      const targetState = prepared.action.targetState;
      if (targetState === undefined) {
        throw new ScenarioRuntimeError('INVALID_SCENARIO_DEFINITION');
      }
      nextSession = {
        ...currentSession,
        activeSurfaceId: undefined,
        orchestrationState: targetState,
        stateVersion: currentSession.stateVersion + 1,
      };
      nextSurface = { ...currentSurface, status: 'frozen' };
      this.#sessions.set(sessionKey, nextSession);
      this.#surfaces.set(surfaceKey, nextSurface);
      const leaseKey = scopedKey(prepared.principal.partition, currentSurface.writerLeaseId);
      const lease = this.#leases.get(leaseKey);
      if (lease !== undefined) this.#leases.set(leaseKey, { ...lease, status: 'released' });
    }

    const result: ScenarioActionResult = {
      actionId: prepared.action.actionId,
      effect: prepared.action.effect,
      logicalOperationKey: prepared.logicalOperationKey,
      session: clone(nextSession),
      status: 'committed',
      surface: clone(nextSurface),
    };
    this.#actions.set(actionKey, {
      clientActionNonce: prepared.clientActionNonce,
      inputDigest: prepared.inputDigest,
      result: clone(result),
      scenarioSessionId: prepared.session.scenarioSessionId,
    });
    this.#nonceOperations.set(actionNonceKey, prepared.logicalOperationKey);
    return result;
  }

  async getSystemObservationResult(
    partition: TenantPartitionKey,
    logicalObservationKey: string,
  ): Promise<ScenarioSystemObservationResult | undefined> {
    await Promise.resolve();
    const value = this.#systemObservations.get(operationKey(partition, logicalObservationKey));
    return value === undefined ? undefined : clone(value);
  }

  async commitSystemObservation(
    prepared: PreparedSystemObservation,
  ): Promise<ScenarioSystemObservationResult> {
    await Promise.resolve();
    const observationKey = operationKey(
      prepared.principal.partition,
      prepared.logicalObservationKey,
    );
    const existing = this.#systemObservations.get(observationKey);
    if (existing !== undefined) return { ...clone(existing), status: 'duplicate' };

    const sessionKey = scopedKey(prepared.principal.partition, prepared.session.scenarioSessionId);
    const currentSession = this.#sessions.get(sessionKey);
    if (currentSession === undefined) throw new ScenarioRuntimeError('SESSION_NOT_FOUND');
    if (currentSession.stateVersion !== prepared.session.stateVersion) {
      throw new ScenarioRuntimeError('STALE_STATE_VERSION');
    }
    if (!prepared.event.sourceStates.includes(currentSession.orchestrationState)) {
      throw new ScenarioRuntimeError('ACTION_SOURCE_STATE_INVALID');
    }

    if (currentSession.activeSurfaceId !== undefined) {
      const surfaceKey = scopedKey(prepared.principal.partition, currentSession.activeSurfaceId);
      const surface = this.#surfaces.get(surfaceKey);
      if (surface?.status === 'active') {
        this.#surfaces.set(surfaceKey, { ...surface, status: 'frozen' });
        const leaseKey = scopedKey(prepared.principal.partition, surface.writerLeaseId);
        const lease = this.#leases.get(leaseKey);
        if (lease?.status === 'active') {
          this.#leases.set(leaseKey, { ...lease, status: 'released' });
        }
      }
    }

    const nextSession: ScenarioSessionRecord = {
      ...currentSession,
      activeSurfaceId: undefined,
      commandStatus: prepared.event.commandStatus,
      orchestrationState: prepared.event.targetState,
      stateVersion: currentSession.stateVersion + 1,
    };
    this.#sessions.set(sessionKey, nextSession);
    const result: ScenarioSystemObservationResult = {
      eventId: prepared.event.eventId,
      evidence: clone(prepared.evidence),
      logicalObservationKey: prepared.logicalObservationKey,
      session: clone(nextSession),
      sourceKind: prepared.sourceKind,
      status: 'committed',
    };
    this.#systemObservations.set(observationKey, clone(result));
    return result;
  }
}
