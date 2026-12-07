import { parseJsonObject, type ArtifactIdentity, type JsonObject } from '@a2ui-mesh/contracts';
import { describe, expect, it } from 'vitest';

import { ScenarioRuntimeError } from './errors.js';
import { ScenarioRuntime } from './runtime.js';
import { MemoryScenarioStore } from './store.js';
import {
  ScenarioRuntimeWorkflowGuard,
  prepareOptionalWorkflowAction,
  type WorkflowActionCandidate,
} from './workflow-guard.js';
import type {
  EntrypointBindingDefinition,
  GuardScenarioActionRequest,
  OpenConversationResult,
  PreparedScenarioAction,
  PublishedSurface,
  ScenarioActionDefinition,
  ScenarioClock,
  ScenarioIdGenerator,
  ScenarioPrincipal,
  ScenarioRegistrationDefinition,
  ScenarioRuntimeOptions,
  TenantPartitionKey,
} from './types.js';

const partition: TenantPartitionKey = {
  environment: 'test',
  organizationId: 'org-a',
  projectId: 'project-a',
  tenantId: 'tenant-a',
};

const otherPartition: TenantPartitionKey = {
  environment: 'test',
  organizationId: 'org-a',
  projectId: 'project-a',
  tenantId: 'tenant-b',
};

const release: ArtifactIdentity = {
  payloadDigest: 'a'.repeat(64),
  ref: 'urn:test:release',
};

const contextSchema: ArtifactIdentity = {
  payloadDigest: 'b'.repeat(64),
  ref: 'urn:test:context-schema',
};

const checkpoint: ArtifactIdentity = {
  payloadDigest: 'c'.repeat(64),
  ref: 'urn:test:checkpoint',
};

const evidenceSchema: ArtifactIdentity = {
  payloadDigest: 'e'.repeat(64),
  ref: 'urn:test:system-evidence-schema',
};

class MutableClock implements ScenarioClock {
  #value = new Date('2026-08-14T00:00:00.000Z');

  now(): Date {
    return new Date(this.#value);
  }

  advance(milliseconds: number): void {
    this.#value = new Date(this.#value.getTime() + milliseconds);
  }
}

class DeterministicIds implements ScenarioIdGenerator {
  readonly #counts = new Map<string, number>();

  next(kind: 'lease' | 'session' | 'surface' | 'thread'): string {
    const count = (this.#counts.get(kind) ?? 0) + 1;
    this.#counts.set(kind, count);
    return `${kind}-${count}`;
  }
}

function principal(overrides: Partial<ScenarioPrincipal> = {}): ScenarioPrincipal {
  return {
    authEpoch: 7,
    authSessionId: 'auth-session-a',
    clientInstanceId: 'client-a',
    partition,
    userId: 'user-a',
    ...overrides,
  };
}

function action(
  actionId: string,
  effect: ScenarioActionDefinition['effect'],
  sourceStates: readonly string[],
  extras: Partial<ScenarioActionDefinition> = {},
): ScenarioActionDefinition {
  const base: ScenarioActionDefinition = {
    actionId,
    actionVersion: '1',
    contextSchema,
    effect,
    executionBoundary: 'STANDARD',
    sourceStates,
  };
  return { ...base, ...extras };
}

function scenarioDefinition(
  registrationId: string,
  bindingDigest: string,
): ScenarioRegistrationDefinition {
  return {
    actions: [
      action('menu.refresh', 'READ', ['MENU'], { toolId: 'menu.read' }),
      action('menu.details', 'READ', ['MENU'], { toolId: 'menu.details.read' }),
      action('item.select', 'TRANSITION', ['MENU'], { targetState: 'CUSTOMIZING' }),
      action('review.open', 'TRANSITION', ['CUSTOMIZING'], { targetState: 'REVIEW' }),
      action('order.submit', 'COMMAND', ['REVIEW'], { toolId: 'order.submit' }),
      action('payment.prepare', 'TRANSITION', ['REVIEW'], { targetState: 'PAYMENT_READY' }),
      action('payment.open', 'TRANSITION', ['PAYMENT_READY'], {
        executionBoundary: 'TRUSTED_HOST',
        targetState: 'PAYMENT_PENDING',
        trustedCapabilityId: 'payment-host',
      }),
      action('chat.help', 'CONVERSATIONAL', ['MENU']),
    ],
    agentId: 'agent-food',
    allowedEntrypointBindingPayloadDigests: [bindingDigest],
    initialState: 'MENU',
    partition,
    registrationId,
    release,
    sessionTtlMs: 60_000,
    states: [
      {
        actionIds: ['menu.refresh', 'menu.details', 'item.select', 'chat.help'],
        stateId: 'MENU',
        terminal: false,
      },
      { actionIds: ['review.open'], stateId: 'CUSTOMIZING', terminal: false },
      {
        actionIds: ['order.submit', 'payment.prepare'],
        stateId: 'REVIEW',
        terminal: false,
      },
      { actionIds: ['payment.open'], stateId: 'PAYMENT_READY', terminal: false },
      { actionIds: [], stateId: 'PAYMENT_PENDING', terminal: true },
    ],
    systemEvents: [
      {
        commandStatus: 'idle',
        eventId: 'MENU_READ_SUCCEEDED',
        eventVersion: '1',
        evidenceSchema,
        sourceKinds: ['read_result'],
        sourceStates: ['MENU'],
        targetState: 'CUSTOMIZING',
      },
    ],
  };
}

function entrypointDefinition(
  entrypointId: string,
  registrationId: string,
  overrides: Partial<EntrypointBindingDefinition> = {},
): EntrypointBindingDefinition {
  return {
    agentId: 'agent-food',
    allowedOrigins: ['https://host.example'],
    entryMode: 'explicit_menu',
    entrypointId,
    partition,
    registrationId,
    status: 'active',
    threadPolicy: 'resume_same_registration_only',
    ...overrides,
  };
}

interface Harness {
  readonly clock: MutableClock;
  readonly ids: DeterministicIds;
  readonly runtime: ScenarioRuntime;
  readonly store: MemoryScenarioStore;
}

function createHarness(
  store = new MemoryScenarioStore(),
  clock = new MutableClock(),
  ids = new DeterministicIds(),
): Harness {
  const options: ScenarioRuntimeOptions = {
    clock,
    contextValidator: {
      validate(_schema, input): Promise<JsonObject> {
        const parsed = parseJsonObject(input);
        if (parsed['invalid'] === true) throw new Error('context rejected');
        return Promise.resolve(parsed);
      },
    },
    idGenerator: ids,
    store,
  };
  return { clock, ids, runtime: new ScenarioRuntime(options), store };
}

async function installScenario(
  runtime: ScenarioRuntime,
  entrypointId = 'food-menu',
  registrationId = 'food-order-v1',
  entryOverrides: Partial<EntrypointBindingDefinition> = {},
): Promise<void> {
  const binding = await runtime.registerEntrypoint(
    entrypointDefinition(entrypointId, registrationId, entryOverrides),
  );
  await runtime.registerScenario(scenarioDefinition(registrationId, binding.payloadDigest));
}

async function open(
  runtime: ScenarioRuntime,
  entrypointId = 'food-menu',
  principalValue = principal(),
  existingThreadId?: string,
): Promise<OpenConversationResult> {
  return runtime.openConversation({
    entrypointId,
    ...(existingThreadId === undefined ? {} : { existingThreadId }),
    origin: 'https://host.example/path',
    principal: principalValue,
  });
}

async function publish(
  runtime: ScenarioRuntime,
  conversation: OpenConversationResult,
  actions: readonly string[],
  principalValue = principal(),
  overrides: Partial<Parameters<ScenarioRuntime['publishSurface']>[0]> = {},
): Promise<PublishedSurface> {
  return runtime.publishSurface({
    allowedActionsByComponent: { primary: actions },
    canonicalSnapshotDigest: 'd'.repeat(64),
    checkpoint,
    conversationScopePayloadDigest: conversation.conversation.payloadDigest,
    expectedStateVersion: conversation.session.stateVersion,
    principal: principalValue,
    scenarioSessionId: conversation.session.scenarioSessionId,
    surfaceTtlMs: 10_000,
    ...overrides,
  });
}

function actionRequest(
  conversation: OpenConversationResult,
  published: PublishedSurface,
  name: string,
  context: unknown = {},
  nonce = 'nonce-1',
  overrides: Partial<GuardScenarioActionRequest> = {},
): GuardScenarioActionRequest {
  const base: GuardScenarioActionRequest = {
    clientMeta: {
      authEpoch: 7,
      canonicalSnapshotDigest: published.surface.canonicalSnapshotDigest,
      clientActionNonce: nonce,
      interactionLeaseEpoch: published.lease.leaseEpoch,
      interactionLeaseId: published.lease.leaseId,
      surfaceEpoch: published.surface.surfaceEpoch,
      surfaceRevision: published.surface.revision,
    },
    conversationScopePayloadDigest: conversation.conversation.payloadDigest,
    principal: principal(),
    registrationId: conversation.session.registrationId,
    scenarioSessionId: conversation.session.scenarioSessionId,
    standardAction: {
      context,
      name,
      sourceComponentId: 'primary',
      surfaceId: published.surface.surfaceId,
      timestamp: '2026-08-14T00:00:00.000Z',
    },
  };
  return { ...base, ...overrides };
}

async function expectReason(promise: Promise<unknown>, reasonCode: string): Promise<void> {
  await expect(promise).rejects.toMatchObject({ reasonCode });
}

function workflowCandidate(
  overrides: Partial<WorkflowActionCandidate> = {},
): WorkflowActionCandidate {
  return {
    actionId: 'menu.refresh',
    effect: 'READ',
    executionBoundary: 'STANDARD',
    observedSemanticRoles: ['result_region'],
    requiredSemanticRoles: ['result_region'],
    toolId: 'menu.read',
    ...overrides,
  };
}

describe('Optional WorkflowGuard', () => {
  it('lets query and conversational turns run without workflow state', async () => {
    await expect(
      prepareOptionalWorkflowAction(undefined, { candidate: workflowCandidate() }),
    ).resolves.toMatchObject({ mode: 'unguarded_read' });
    const conversational: WorkflowActionCandidate = {
      actionId: 'chat.help',
      effect: 'CONVERSATIONAL',
      executionBoundary: 'STANDARD',
      observedSemanticRoles: [],
      requiredSemanticRoles: [],
    };
    await expect(
      prepareOptionalWorkflowAction(undefined, { candidate: conversational }),
    ).resolves.toMatchObject({ mode: 'unguarded_read' });
  });

  it('requires a Guard for commands, transitions and Trusted Host actions', async () => {
    await expectReason(
      prepareOptionalWorkflowAction(undefined, {
        candidate: workflowCandidate({ actionId: 'order.submit', effect: 'COMMAND' }),
      }),
      'WORKFLOW_GUARD_REQUIRED',
    );
    await expectReason(
      prepareOptionalWorkflowAction(undefined, {
        candidate: workflowCandidate({ actionId: 'item.select', effect: 'TRANSITION' }),
      }),
      'WORKFLOW_GUARD_REQUIRED',
    );
    await expectReason(
      prepareOptionalWorkflowAction(undefined, {
        candidate: workflowCandidate({ executionBoundary: 'TRUSTED_HOST' }),
      }),
      'WORKFLOW_GUARD_REQUIRED',
    );
  });

  it('fails closed when mandatory semantic roles are missing or duplicated', async () => {
    await expectReason(
      prepareOptionalWorkflowAction(undefined, {
        candidate: workflowCandidate({ observedSemanticRoles: [] }),
      }),
      'WORKFLOW_SEMANTIC_ROLE_MISSING',
    );
    await expectReason(
      prepareOptionalWorkflowAction(undefined, {
        candidate: workflowCandidate({
          observedSemanticRoles: ['result_region', 'result_region'],
        }),
      }),
      'WORKFLOW_SEMANTIC_ROLE_MISSING',
    );
  });

  it('adapts ScenarioRuntime without duplicating its state, CAS or Action authority', async () => {
    const harness = createHarness();
    await installScenario(harness.runtime);
    const conversation = await open(harness.runtime);
    const surface = await publish(harness.runtime, conversation, ['menu.refresh']);
    const guard = new ScenarioRuntimeWorkflowGuard({ fallback: release, runtime: harness.runtime });
    const request = actionRequest(conversation, surface, 'menu.refresh');
    const decision = await prepareOptionalWorkflowAction(guard, {
      candidate: workflowCandidate(),
      scenarioActionRequest: request,
    });
    expect(decision).toMatchObject({
      mode: 'guarded_workflow',
      snapshot: { state: 'MENU', stateVersion: 1 },
    });
    if (decision.mode !== 'guarded_workflow') throw new Error('expected guarded decision');
    expect(decision.snapshot.allowedActionIds).toEqual(['menu.refresh']);
    expect(decision.snapshot.fallback).toEqual(release);
    expect((await harness.store.commitLocalAction(decision.preparedAction)).status).toBe(
      'committed',
    );
  });

  it('rejects missing legacy requests and candidate-to-Action mismatches', async () => {
    const harness = createHarness();
    await installScenario(harness.runtime);
    const conversation = await open(harness.runtime);
    const surface = await publish(harness.runtime, conversation, ['menu.refresh']);
    const guard = new ScenarioRuntimeWorkflowGuard({ fallback: release, runtime: harness.runtime });
    await expectReason(
      prepareOptionalWorkflowAction(guard, { candidate: workflowCandidate() }),
      'WORKFLOW_ACTION_REJECTED',
    );
    await expectReason(
      prepareOptionalWorkflowAction(guard, {
        candidate: workflowCandidate({ toolId: 'different.read' }),
        scenarioActionRequest: actionRequest(conversation, surface, 'menu.refresh'),
      }),
      'WORKFLOW_ACTION_REJECTED',
    );
  });
});

describe('ScenarioRuntime registration and conversation isolation', () => {
  it('opens isolated menu scopes and resumes only the same registration', async () => {
    const harness = createHarness();
    await installScenario(harness.runtime);
    await installScenario(harness.runtime, 'secondary-menu', 'secondary-v1');

    const food = await open(harness.runtime);
    const secondary = await open(harness.runtime, 'secondary-menu');
    expect(food.created).toBe(true);
    expect(secondary.created).toBe(true);
    expect(secondary.conversation.payloadDigest).not.toBe(food.conversation.payloadDigest);
    expect(secondary.session.scenarioSessionId).not.toBe(food.session.scenarioSessionId);

    const resumed = await open(
      harness.runtime,
      'food-menu',
      principal(),
      food.conversation.payload.threadId,
    );
    expect(resumed.created).toBe(false);
    expect(resumed.session).toEqual(food.session);

    await expectReason(
      open(harness.runtime, 'secondary-menu', principal(), food.conversation.payload.threadId),
      'THREAD_REGISTRATION_CONFLICT',
    );
    await expectReason(
      open(
        harness.runtime,
        'food-menu',
        principal({ userId: 'user-b' }),
        food.conversation.payload.threadId,
      ),
      'THREAD_REGISTRATION_CONFLICT',
    );
  });

  it('fails closed for missing, blocked, origin-denied and mismatched entrypoints', async () => {
    const harness = createHarness();
    await expectReason(open(harness.runtime), 'ENTRYPOINT_NOT_FOUND');

    await installScenario(harness.runtime, 'blocked-menu', 'blocked-v1', { status: 'blocked' });
    await expectReason(open(harness.runtime, 'blocked-menu'), 'ENTRYPOINT_BLOCKED');

    const other = createHarness();
    const binding = await other.runtime.registerEntrypoint(
      entrypointDefinition('food-menu', 'food-order-v1'),
    );
    const definition = scenarioDefinition('food-order-v1', binding.payloadDigest);
    await other.runtime.registerScenario({ ...definition, agentId: 'other-agent' });
    await expectReason(open(other.runtime), 'ENTRYPOINT_REGISTRATION_MISMATCH');

    const denied = createHarness();
    await installScenario(denied.runtime);
    await expectReason(
      denied.runtime.openConversation({
        entrypointId: 'food-menu',
        origin: 'https://evil.example',
        principal: principal(),
      }),
      'ENTRYPOINT_ORIGIN_DENIED',
    );
  });

  it('recovers authoritative state with a shared store and keeps another client read-only', async () => {
    const store = new MemoryScenarioStore();
    const clock = new MutableClock();
    const first = createHarness(store, clock);
    await installScenario(first.runtime);
    const conversation = await open(first.runtime);
    const surface = await publish(first.runtime, conversation, ['menu.refresh']);

    const replacement = createHarness(store, clock, first.ids);
    await installScenario(replacement.runtime);
    const recovered = await replacement.runtime.recoverConversation({
      principal: principal(),
      threadId: conversation.session.threadId,
    });
    expect(recovered.interaction).toBe('writer');
    expect(recovered.activeSurface).toEqual(surface.surface);

    const observer = await replacement.runtime.recoverConversation({
      principal: principal({ clientInstanceId: 'client-b' }),
      threadId: conversation.session.threadId,
    });
    expect(observer.interaction).toBe('read_only');
    expect(observer.session.stateVersion).toBe(1);
    await expectReason(
      replacement.runtime.recoverConversation({
        principal: principal({ userId: 'user-b' }),
        threadId: conversation.session.threadId,
      }),
      'CONVERSATION_SCOPE_MISMATCH',
    );
  });
});

describe('ScenarioRuntime surface and action authority', () => {
  it('commits trusted system observations once and freezes the previous surface', async () => {
    const harness = createHarness();
    await installScenario(harness.runtime);
    const conversation = await open(harness.runtime);
    const surface = await publish(harness.runtime, conversation, ['menu.refresh']);
    const request = {
      eventId: 'MENU_READ_SUCCEEDED',
      evidence: { payloadDigest: 'f'.repeat(64), ref: 'urn:test:menu-read:evidence' },
      evidenceSchema,
      expectedStateVersion: 1,
      principal: principal(),
      scenarioSessionId: conversation.session.scenarioSessionId,
      sourceKind: 'read_result' as const,
    };

    const committed = await harness.runtime.commitSystemObservation(request);
    expect(committed.status).toBe('committed');
    expect(committed.session.orchestrationState).toBe('CUSTOMIZING');
    expect(committed.session.stateVersion).toBe(2);
    expect((await harness.store.getSurface(partition, surface.surface.surfaceId))?.status).toBe(
      'frozen',
    );

    const duplicate = await harness.runtime.commitSystemObservation(request);
    expect(duplicate.status).toBe('duplicate');
    expect(duplicate.logicalObservationKey).toBe(committed.logicalObservationKey);
  });

  it('rejects invalid system observation authority, source and state', async () => {
    const harness = createHarness();
    await installScenario(harness.runtime);
    const conversation = await open(harness.runtime);
    const base = {
      eventId: 'MENU_READ_SUCCEEDED',
      evidence: { payloadDigest: 'f'.repeat(64), ref: 'urn:test:menu-read:evidence' },
      evidenceSchema,
      expectedStateVersion: 1,
      principal: principal(),
      scenarioSessionId: conversation.session.scenarioSessionId,
      sourceKind: 'read_result' as const,
    };
    await expectReason(
      harness.runtime.commitSystemObservation({ ...base, sourceKind: 'domain_event' }),
      'SYSTEM_EVENT_INVALID',
    );
    await expectReason(
      harness.runtime.commitSystemObservation({
        ...base,
        evidenceSchema: { ...evidenceSchema, payloadDigest: '1'.repeat(64) },
      }),
      'SYSTEM_EVENT_INVALID',
    );
    await expectReason(
      harness.runtime.commitSystemObservation({ ...base, expectedStateVersion: 2 }),
      'STALE_STATE_VERSION',
    );
  });
  it('publishes one active surface, freezes its predecessor and rejects stale state', async () => {
    const harness = createHarness();
    await installScenario(harness.runtime);
    const conversation = await open(harness.runtime);
    const first = await publish(harness.runtime, conversation, ['menu.refresh']);
    const second = await publish(harness.runtime, conversation, ['menu.refresh', 'item.select']);

    expect((await harness.store.getSurface(partition, first.surface.surfaceId))?.status).toBe(
      'frozen',
    );
    expect((await harness.store.getLease(partition, first.lease.leaseId))?.status).toBe('revoked');
    expect(second.surface.status).toBe('active');

    await expectReason(
      publish(harness.runtime, conversation, ['menu.refresh'], principal(), {
        expectedStateVersion: 2,
      }),
      'STALE_STATE_VERSION',
    );
    await expectReason(
      publish(harness.runtime, conversation, ['order.submit']),
      'SURFACE_POLICY_INVALID',
    );
    await expectReason(
      publish(harness.runtime, conversation, ['menu.refresh'], principal(), {
        canonicalSnapshotDigest: 'bad',
      }),
      'ARTIFACT_IDENTITY_INVALID',
    );
    await expectReason(
      publish(harness.runtime, conversation, ['menu.refresh'], principal(), { surfaceTtlMs: 0 }),
      'SURFACE_POLICY_INVALID',
    );
  });

  it('commits deterministic transitions and returns a duplicate for a new nonce', async () => {
    const harness = createHarness();
    await installScenario(harness.runtime);
    const conversation = await open(harness.runtime);
    const surface = await publish(harness.runtime, conversation, ['item.select']);
    const request = actionRequest(conversation, surface, 'item.select', { itemId: 'dish-1' });

    const committed = await harness.runtime.dispatchLocalAction(request);
    expect(committed.status).toBe('committed');
    expect(committed.session.orchestrationState).toBe('CUSTOMIZING');
    expect(committed.session.stateVersion).toBe(2);
    expect(committed.surface.status).toBe('frozen');

    const duplicate = await harness.runtime.dispatchLocalAction({
      ...request,
      clientMeta: { ...request.clientMeta, clientActionNonce: 'nonce-retry' },
    });
    expect(duplicate.status).toBe('duplicate');
    expect(duplicate.logicalOperationKey).toBe(committed.logicalOperationKey);
  });

  it('keeps READ state stable and rejects nonce reuse for a different operation', async () => {
    const harness = createHarness();
    await installScenario(harness.runtime);
    const conversation = await open(harness.runtime);
    const surface = await publish(harness.runtime, conversation, ['menu.refresh', 'menu.details']);
    const refreshed = await harness.runtime.dispatchLocalAction(
      actionRequest(conversation, surface, 'menu.refresh', { page: 1 }, 'same-nonce'),
    );
    expect(refreshed.session.stateVersion).toBe(1);
    expect(refreshed.surface.status).toBe('active');

    await expectReason(
      harness.runtime.dispatchLocalAction(
        actionRequest(conversation, surface, 'menu.details', { page: 1 }, 'same-nonce'),
      ),
      'ACTION_NONCE_CONFLICT',
    );
  });

  it('rejects stale surface, wrong scope, context, component, lease and client claims', async () => {
    const harness = createHarness();
    await installScenario(harness.runtime);
    const conversation = await open(harness.runtime);
    const surface = await publish(harness.runtime, conversation, ['menu.refresh']);
    const base = actionRequest(conversation, surface, 'menu.refresh');

    await expectReason(
      harness.runtime.guardAction({
        ...base,
        clientMeta: { ...base.clientMeta, authEpoch: 8 },
      }),
      'AUTH_EPOCH_MISMATCH',
    );
    await expectReason(
      harness.runtime.guardAction({
        ...base,
        clientMeta: { ...base.clientMeta, surfaceRevision: 2 },
      }),
      'STALE_SURFACE',
    );
    await expectReason(
      harness.runtime.guardAction({
        ...base,
        clientMeta: { ...base.clientMeta, canonicalSnapshotDigest: 'e'.repeat(64) },
      }),
      'STALE_SURFACE',
    );
    await expectReason(
      harness.runtime.guardAction({ ...base, registrationId: 'other-registration' }),
      'CONVERSATION_SCOPE_MISMATCH',
    );
    await expectReason(
      harness.runtime.guardAction({
        ...base,
        standardAction: { ...base.standardAction, sourceComponentId: 'other-component' },
      }),
      'ACTION_NOT_ALLOWED',
    );
    await expectReason(
      harness.runtime.guardAction({
        ...base,
        standardAction: { ...base.standardAction, name: 'missing.action' },
      }),
      'ACTION_NOT_ALLOWED',
    );
    await expectReason(
      harness.runtime.guardAction({
        ...base,
        standardAction: { ...base.standardAction, context: { invalid: true } },
      }),
      'ACTION_CONTEXT_INVALID',
    );
    await expectReason(
      harness.runtime.guardAction({
        ...base,
        clientMeta: { ...base.clientMeta, interactionLeaseEpoch: 2 },
      }),
      'INTERACTION_LEASE_INVALID',
    );
    await expectReason(
      harness.runtime.guardAction({
        ...base,
        principal: principal({ clientInstanceId: 'client-b' }),
      }),
      'INTERACTION_LEASE_INVALID',
    );
  });

  it('guards command and trusted actions but requires their dedicated executors', async () => {
    const harness = createHarness();
    await installScenario(harness.runtime);
    const start = await open(harness.runtime);
    const menu = await publish(harness.runtime, start, ['item.select']);
    const customResult = await harness.runtime.dispatchLocalAction(
      actionRequest(start, menu, 'item.select', {}, 'nonce-select'),
    );
    const customConversation = { ...start, session: customResult.session };
    const custom = await publish(harness.runtime, customConversation, ['review.open']);
    const reviewResult = await harness.runtime.dispatchLocalAction(
      actionRequest(customConversation, custom, 'review.open', {}, 'nonce-review'),
    );
    const reviewConversation = { ...start, session: reviewResult.session };
    const review = await publish(harness.runtime, reviewConversation, [
      'order.submit',
      'payment.prepare',
    ]);

    const commandRequest = actionRequest(reviewConversation, review, 'order.submit');
    expect((await harness.runtime.guardAction(commandRequest)).action.effect).toBe('COMMAND');
    await expectReason(
      harness.runtime.dispatchLocalAction(commandRequest),
      'ACTION_EFFECT_REQUIRES_EXECUTOR',
    );

    const paymentReadyResult = await harness.runtime.dispatchLocalAction(
      actionRequest(reviewConversation, review, 'payment.prepare', {}, 'nonce-payment'),
    );
    const paymentConversation = { ...start, session: paymentReadyResult.session };
    const payment = await publish(harness.runtime, paymentConversation, ['payment.open']);
    const trustedRequest = actionRequest(paymentConversation, payment, 'payment.open');
    expect((await harness.runtime.guardAction(trustedRequest)).action.executionBoundary).toBe(
      'TRUSTED_HOST',
    );
    await expectReason(
      harness.runtime.dispatchLocalAction(trustedRequest),
      'ACTION_EFFECT_REQUIRES_EXECUTOR',
    );
  });

  it('allows only one concurrent state-version commit', async () => {
    const harness = createHarness();
    await installScenario(harness.runtime);
    const conversation = await open(harness.runtime);
    const surface = await publish(harness.runtime, conversation, ['item.select']);
    const first = await harness.runtime.guardAction(
      actionRequest(conversation, surface, 'item.select', { itemId: 'one' }, 'nonce-one'),
    );
    const second = await harness.runtime.guardAction(
      actionRequest(conversation, surface, 'item.select', { itemId: 'two' }, 'nonce-two'),
    );
    const outcomes = await Promise.allSettled([
      harness.store.commitLocalAction(first),
      harness.store.commitLocalAction(second),
    ]);
    expect(outcomes.filter((outcome) => outcome.status === 'fulfilled')).toHaveLength(1);
    const rejected = outcomes.find((outcome) => outcome.status === 'rejected');
    expect(rejected).toMatchObject({ reason: { reasonCode: 'STALE_STATE_VERSION' } });
  });
});

describe('ScenarioRuntime expiry and definition validation', () => {
  it('expires sessions and leases deterministically', async () => {
    const harness = createHarness();
    await installScenario(harness.runtime);
    const conversation = await open(harness.runtime);
    const surface = await publish(harness.runtime, conversation, ['menu.refresh']);
    harness.clock.advance(10_001);
    await expectReason(
      harness.runtime.dispatchLocalAction(actionRequest(conversation, surface, 'menu.refresh')),
      'SURFACE_NOT_ACTIVE',
    );
    harness.clock.advance(50_000);
    await expectReason(
      harness.runtime.recoverConversation({
        principal: principal(),
        threadId: conversation.session.threadId,
      }),
      'SESSION_EXPIRED',
    );
  });

  it('rejects malformed entrypoint definitions and immutable identity drift', async () => {
    const harness = createHarness();
    const invalidEntries: EntrypointBindingDefinition[] = [
      entrypointDefinition('', 'food-v1'),
      entrypointDefinition('food', 'food-v1', { allowedOrigins: [] }),
      entrypointDefinition('food', 'food-v1', { allowedOrigins: ['not-a-url'] }),
      entrypointDefinition('food', 'food-v1', {
        allowedOrigins: ['https://host.example', 'https://host.example/path'],
      }),
      entrypointDefinition('food', 'food-v1', {
        partition: { ...partition, tenantId: '' },
      }),
    ];
    for (const invalid of invalidEntries) {
      await expectReason(
        harness.runtime.registerEntrypoint(invalid),
        'INVALID_SCENARIO_DEFINITION',
      );
    }

    await harness.runtime.registerEntrypoint(entrypointDefinition('food', 'food-v1'));
    await expectReason(
      harness.runtime.registerEntrypoint(
        entrypointDefinition('food', 'food-v1', { entryMode: 'contextual' }),
      ),
      'INVALID_SCENARIO_DEFINITION',
    );
  });

  it('rejects malformed state and action definitions', async () => {
    const harness = createHarness();
    const binding = await harness.runtime.registerEntrypoint(
      entrypointDefinition('food', 'food-v1'),
    );
    const valid = scenarioDefinition('food-v1', binding.payloadDigest);
    const invalid: ScenarioRegistrationDefinition[] = [];
    const firstState = valid.states[0];
    const firstAction = valid.actions[0];
    if (firstState === undefined || firstAction === undefined)
      throw new Error('fixture is incomplete');

    invalid.push({ ...valid, sessionTtlMs: 0 });
    invalid.push({ ...valid, initialState: 'MISSING' });
    invalid.push({ ...valid, states: [...valid.states, firstState] });
    invalid.push({ ...valid, actions: [...valid.actions, firstAction] });
    invalid.push({ ...valid, allowedEntrypointBindingPayloadDigests: ['bad'] });
    invalid.push({
      ...valid,
      states: valid.states.map((state) =>
        state.stateId === 'PAYMENT_PENDING' ? { ...state, actionIds: ['menu.refresh'] } : state,
      ),
    });
    invalid.push({
      ...valid,
      actions: valid.actions.map((candidate) =>
        candidate.actionId === 'item.select' ? { ...candidate, targetState: 'MISSING' } : candidate,
      ),
    });
    invalid.push({
      ...valid,
      actions: valid.actions.map((candidate) =>
        candidate.actionId === 'menu.refresh'
          ? { ...candidate, sourceStates: ['MISSING'] }
          : candidate,
      ),
    });
    invalid.push({
      ...valid,
      actions: valid.actions.map((candidate) =>
        candidate.actionId === 'payment.open'
          ? action('payment.open', 'TRANSITION', ['PAYMENT_READY'], {
              executionBoundary: 'TRUSTED_HOST',
              targetState: 'PAYMENT_PENDING',
            })
          : candidate,
      ),
    });
    invalid.push({
      ...valid,
      actions: valid.actions.map((candidate) =>
        candidate.actionId === 'order.submit'
          ? action('order.submit', 'COMMAND', ['REVIEW'])
          : candidate,
      ),
    });
    invalid.push({
      ...valid,
      actions: valid.actions.map((candidate) =>
        candidate.actionId === 'chat.help' ? { ...candidate, toolId: 'not-allowed' } : candidate,
      ),
    });

    for (const definition of invalid) {
      await expectReason(
        harness.runtime.registerScenario(definition),
        'INVALID_SCENARIO_DEFINITION',
      );
    }
    await expectReason(
      harness.runtime.registerScenario({
        ...valid,
        release: { ...release, payloadDigest: 'bad' },
      }),
      'ARTIFACT_IDENTITY_INVALID',
    );

    await harness.runtime.registerScenario(valid);
    await expectReason(
      harness.runtime.registerScenario({ ...valid, sessionTtlMs: 70_000 }),
      'INVALID_SCENARIO_DEFINITION',
    );
  });

  it('protects low-level store operation and thread identities', async () => {
    const harness = createHarness();
    await installScenario(harness.runtime);
    const conversation = await open(harness.runtime);
    const surface = await publish(harness.runtime, conversation, ['menu.refresh']);
    const prepared = await harness.runtime.guardAction(
      actionRequest(conversation, surface, 'menu.refresh'),
    );
    await harness.store.commitLocalAction(prepared);
    expect((await harness.store.commitLocalAction(prepared)).status).toBe('duplicate');
    const conflicting: PreparedScenarioAction = { ...prepared, inputDigest: 'f'.repeat(64) };
    await expectReason(harness.store.commitLocalAction(conflicting), 'ACTION_DIGEST_CONFLICT');

    const duplicateScope = {
      ...structuredClone(conversation.conversation),
      payload: {
        ...structuredClone(conversation.conversation.payload),
        registrationId: 'other-registration',
      },
      payloadDigest: '9'.repeat(64),
    };
    const duplicateSession = structuredClone(conversation.session);
    await expectReason(
      harness.store.openConversation(duplicateScope, duplicateSession),
      'THREAD_REGISTRATION_CONFLICT',
    );
    expect(
      (await harness.store.openConversation(conversation.conversation, conversation.session))
        .created,
    ).toBe(false);

    const collidingSessionScope = {
      ...structuredClone(conversation.conversation),
      payload: {
        ...structuredClone(conversation.conversation.payload),
        threadId: 'different-thread',
      },
      payloadDigest: '8'.repeat(64),
      ref: 'urn:test:different-thread',
    };
    await expectReason(
      harness.store.openConversation(collidingSessionScope, duplicateSession),
      'THREAD_REGISTRATION_CONFLICT',
    );

    const variant = (
      logicalOperationKey: string,
      changes: Partial<PreparedScenarioAction> = {},
    ): PreparedScenarioAction => ({
      ...prepared,
      clientActionNonce: `nonce-${logicalOperationKey}`,
      logicalOperationKey,
      ...changes,
    });
    await expectReason(
      harness.store.commitLocalAction(
        variant('1'.repeat(64), {
          principal: principal({ partition: otherPartition }),
          session: { ...prepared.session, partition: otherPartition },
        }),
      ),
      'SESSION_NOT_FOUND',
    );
    await expectReason(
      harness.store.commitLocalAction(
        variant('2'.repeat(64), {
          action: { ...prepared.action, sourceStates: ['OTHER'] },
        }),
      ),
      'ACTION_SOURCE_STATE_INVALID',
    );
    await expectReason(
      harness.store.commitLocalAction(
        variant('3'.repeat(64), {
          surface: { ...prepared.surface, surfaceId: 'missing-surface' },
        }),
      ),
      'SURFACE_NOT_ACTIVE',
    );
    await expectReason(
      harness.store.commitLocalAction(
        variant('4'.repeat(64), {
          action: {
            actionId: 'broken-transition',
            actionVersion: '1',
            contextSchema,
            effect: 'TRANSITION',
            executionBoundary: 'STANDARD',
            sourceStates: ['MENU'],
          },
        }),
      ),
      'INVALID_SCENARIO_DEFINITION',
    );

    expect(await harness.store.getConversation(otherPartition, conversation.session.threadId)).toBe(
      undefined,
    );
  });

  it('exposes stable typed runtime failures', () => {
    const failure = new ScenarioRuntimeError('SESSION_NOT_FOUND', 'missing');
    expect(failure.name).toBe('ScenarioRuntimeError');
    expect(failure.message).toBe('missing');
    expect(failure.reasonCode).toBe('SESSION_NOT_FOUND');
  });
});
