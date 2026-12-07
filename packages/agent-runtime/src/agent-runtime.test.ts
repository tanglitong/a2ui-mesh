import { parseJsonValue, type JsonObject, type JsonValue } from '@a2ui-mesh/contracts';
import type { TenantPartitionKey } from '@a2ui-mesh/scenario-runtime';
import { describe, expect, it } from 'vitest';

import { DirectProviderAdapter } from './adapter.js';
import { createEnvelope } from './artifacts.js';
import { DeterministicModelEgressTransport } from './deterministic.js';
import { AgentRuntimeError } from './errors.js';
import { AgentExecutionGateway, StrictAgentOutputPolicy } from './gateway.js';
import { ModelDataProjector } from './model-data.js';
import type {
  AgentClock,
  AgentExecutionProfile,
  AgentIdGenerator,
  AgentRunControlContext,
  CandidateSchemaValidator,
  CertifiedAgentAdapter,
  JsonArtifactIdentity,
  ModelDataPolicyDefinition,
  ModelExecutionPolicy,
  PrepareAgentRunRequest,
  QuarantinedAgentEvent,
  RegisteredAgentExecutionProfile,
  TrustedPromptBundle,
} from './types.js';

const partition: TenantPartitionKey = {
  environment: 'test',
  organizationId: 'org-a',
  projectId: 'project-a',
  tenantId: 'tenant-a',
};

const otherPartition: TenantPartitionKey = { ...partition, tenantId: 'tenant-b' };

const sourceSchema: JsonArtifactIdentity = {
  payloadDigest: 'a'.repeat(64),
  ref: 'urn:test:menu-source-schema',
};

const rowAuthorization: JsonArtifactIdentity = {
  payloadDigest: 'b'.repeat(64),
  ref: 'urn:test:row-authorization',
};

const history = {
  payloadDigest: 'c'.repeat(64),
  ref: 'urn:test:history-head',
};

class TestClock implements AgentClock {
  #date = new Date('2026-08-14T00:00:00.000Z');

  now(): Date {
    return new Date(this.#date);
  }

  advance(milliseconds: number): void {
    this.#date = new Date(this.#date.getTime() + milliseconds);
  }
}

class TestIds implements AgentIdGenerator {
  #counter = 0;

  next(kind: 'decision' | 'egress_authorization'): string {
    this.#counter += 1;
    return `${kind}-${this.#counter}`;
  }
}

const candidateValidator: CandidateSchemaValidator = {
  validate(schema, outputKind, value): Promise<JsonValue> {
    const parsed = parseJsonValue(value);
    if (outputKind === 'text') {
      if (typeof parsed !== 'string') throw new Error('text required');
      return Promise.resolve(parsed);
    }
    if (
      schema === undefined ||
      parsed === null ||
      typeof parsed !== 'object' ||
      Array.isArray(parsed)
    ) {
      throw new Error('structured output required');
    }
    const object = parsed;
    if (object['schemaVersion'] !== schema['requiredSchemaVersion']) {
      throw new Error('schema version mismatch');
    }
    return Promise.resolve(object);
  },
};

function policyDefinition(
  overrides: Partial<ModelDataPolicyDefinition> = {},
): ModelDataPolicyDefinition {
  return {
    allowRestricted: false,
    allowedPurposes: ['classify_intent', 'extract_slots'],
    maxOutputBytes: 1024,
    policyId: 'food-order-minimum',
    policyVersion: '1',
    projectionSchemaId: 'FoodOrderModelData@1',
    rules: [
      {
        classification: 'internal',
        required: true,
        sourcePointer: '/utterance',
        targetPointer: '/utterance',
      },
      {
        classification: 'public',
        required: false,
        sourcePointer: '/locale',
        targetPointer: '/locale',
      },
    ],
    sourceSchema,
    ...overrides,
  };
}

function profile(
  profileId: string,
  adapterId: string,
  overrides: Partial<AgentExecutionProfile> = {},
): AgentExecutionProfile {
  return {
    adapterId,
    allowedDataClassifications: ['public', 'internal'],
    allowedPurposes: ['classify_intent', 'extract_slots', 'write_text'],
    executionRegion: 'cn-test-1',
    modelId: `${profileId}-model`,
    profileId,
    providerId: `${profileId}-provider`,
    timeoutMs: 100,
    ...overrides,
  };
}

function control(primaryDigest = 'd'.repeat(64)): AgentRunControlContext {
  return {
    agentExecutionProfilePayloadDigest: primaryDigest,
    attemptId: 'attempt-1',
    classificationCounts: {},
    expectedStateVersion: 1,
    partition,
    platformRunId: 'run-1',
    registrationId: 'food-order-v1',
    scenarioSessionId: 'session-1',
    threadId: 'thread-1',
  };
}

async function authorization(
  clock: TestClock,
  overrides: Partial<{
    readonly authEpoch: number;
    readonly expiresAt: string;
    readonly membershipVersion: string;
    readonly partition: TenantPartitionKey;
    readonly rolesVersion: string;
    readonly sourceVersion: string;
    readonly userId: string;
  }> = {},
) {
  return createEnvelope('subject-authorization', {
    authEpoch: 4,
    expiresAt: new Date(clock.now().getTime() + 60_000).toISOString(),
    membershipVersion: 'membership-1',
    partition,
    rolesVersion: 'roles-1',
    rowLevelAuthorizationReceipt: rowAuthorization,
    sourceSchema,
    sourceVersion: 'menu-v1',
    userId: 'user-a',
    ...overrides,
  });
}

async function projectMinimum(
  clock: TestClock,
  projector = new ModelDataProjector(() => clock.now()),
) {
  const policy = await projector.registerPolicy(policyDefinition());
  const source = await createEnvelope('source-data', {
    locale: 'zh-CN',
    paymentToken: 'must-never-leave',
    price: 9900,
    utterance: '我要点餐',
  });
  const authorized = await projector.project({
    authorization: await authorization(clock),
    expiresAt: new Date(clock.now().getTime() + 30_000).toISOString(),
    policyPayloadDigest: policy.payloadDigest,
    purpose: 'classify_intent',
    sourceData: source,
    sourceDataVersion: 'menu-v1',
  });
  return { authorized, policy, projector, source };
}

interface GatewayHarness {
  readonly clock: TestClock;
  readonly gateway: AgentExecutionGateway;
  readonly prompt: TrustedPromptBundle;
}

async function createGateway(clock = new TestClock()): Promise<GatewayHarness> {
  const gateway = new AgentExecutionGateway({
    candidateValidator,
    clock,
    idGenerator: new TestIds(),
    outputContentPolicy: new StrictAgentOutputPolicy({
      sensitiveKeys: ['password', 'paymentToken', 'secret', 'token'],
      sensitiveTerms: ['card-number', 'must-never-leave'],
    }),
    outputContentPolicyPayloadDigest: 'e'.repeat(64),
  });
  const prompt = await gateway.registerPrompt({
    allowedPurposes: ['classify_intent', 'extract_slots', 'write_text'],
    containsDynamicBusinessData: false,
    promptBundleId: 'food-order-agent',
    promptBundleVersion: '1',
    sourceScenarioPackPayloadDigest: 'f'.repeat(64),
    systemInstructions: ['Classify intent and return only the requested schema.'],
  });
  return { clock, gateway, prompt };
}

type Handler = ConstructorParameters<typeof DeterministicModelEgressTransport>[0];

async function registerAdapter(
  harness: GatewayHarness,
  profileDefinition: AgentExecutionProfile,
  handler: Handler,
): Promise<RegisteredAgentExecutionProfile> {
  const transport = new DeterministicModelEgressTransport(handler, () => harness.clock.now());
  return harness.gateway.registerProfile(
    profileDefinition,
    (registered) =>
      new DirectProviderAdapter({
        profile: registered,
        resolvePrompt: (digest) => Promise.resolve(harness.gateway.resolvePrompt(digest)),
        transport,
      }),
  );
}

function executionPolicy(
  primary: RegisteredAgentExecutionProfile,
  fallbacks: readonly RegisteredAgentExecutionProfile[] = [],
  overrides: Partial<ModelExecutionPolicy> = {},
): ModelExecutionPolicy {
  return {
    allowedExecutionRegions: ['cn-test-1'],
    fallbackMode: fallbacks.length === 0 ? 'disabled' : 'allowed_profiles_only',
    fallbackProfilePayloadDigests: fallbacks.map((candidate) => candidate.payloadDigest),
    maximumAttempts: 1 + fallbacks.length,
    maximumRequestBytes: 10_000,
    policyId: 'food-agent-policy',
    primaryProfilePayloadDigest: primary.payloadDigest,
    ...overrides,
  };
}

function prepareRequest(
  harness: GatewayHarness,
  projected: Awaited<ReturnType<typeof projectMinimum>>,
  primary: RegisteredAgentExecutionProfile,
  policy = executionPolicy(primary),
  overrides: Partial<PrepareAgentRunRequest> = {},
): PrepareAgentRunRequest {
  return {
    authorizedProjections: [projected.authorized],
    canonicalHistoryHead: history,
    control: control(primary.payloadDigest),
    egressAuthorizationId: 'egress-1',
    executionPolicy: policy,
    messages: [
      {
        content: [
          {
            projectionPayloadDigest: projected.authorized.projection.payloadDigest,
            schemaId: projected.authorized.projection.payload.projectionSchemaId,
            type: 'json',
            value: projected.authorized.projection.payload.data,
          },
        ],
        role: 'user',
      },
    ],
    modelDataPolicyPayloadDigest: projected.policy.payloadDigest,
    outputSchema: { requiredSchemaVersion: 'FoodOrderAgentCandidate@1' },
    purpose: 'classify_intent',
    trustedPromptBundlePayloadDigest: harness.prompt.payloadDigest,
    ...overrides,
  };
}

async function expectReason(promise: Promise<unknown>, reasonCode: string): Promise<void> {
  await expect(promise).rejects.toMatchObject({ reasonCode });
}

describe('ModelDataProjector', () => {
  it('projects only declared authorized fields and records classification evidence', async () => {
    const clock = new TestClock();
    const projected = await projectMinimum(clock);
    expect(projected.authorized.projection.payload.data).toEqual({
      locale: 'zh-CN',
      utterance: '我要点餐',
    });
    expect(projected.authorized.projection.payload.data).not.toHaveProperty('paymentToken');
    expect(projected.authorized.projection.payload.classificationCounts).toEqual({
      confidential: 0,
      internal: 1,
      public: 1,
      restricted: 0,
    });
    expect(projected.authorized.projection.payload.appliedRuleDigests).toHaveLength(2);
  });

  it('fails closed for missing policy, purpose, required field and oversized projection', async () => {
    const clock = new TestClock();
    const projector = new ModelDataProjector(() => clock.now());
    const auth = await authorization(clock);
    const source = await createEnvelope('source-data', { utterance: 'hello' });
    await expectReason(
      projector.project({
        authorization: auth,
        expiresAt: new Date(clock.now().getTime() + 1_000).toISOString(),
        policyPayloadDigest: '9'.repeat(64),
        purpose: 'classify_intent',
        sourceData: source,
        sourceDataVersion: 'menu-v1',
      }),
      'POLICY_NOT_FOUND',
    );
    const registered = await projector.registerPolicy(policyDefinition());
    await expectReason(
      projector.project({
        authorization: auth,
        expiresAt: new Date(clock.now().getTime() + 1_000).toISOString(),
        policyPayloadDigest: registered.payloadDigest,
        purpose: 'write_text',
        sourceData: source,
        sourceDataVersion: 'menu-v1',
      }),
      'PURPOSE_DENIED',
    );
    await expectReason(
      projector.project({
        authorization: auth,
        expiresAt: new Date(clock.now().getTime() + 1_000).toISOString(),
        policyPayloadDigest: registered.payloadDigest,
        purpose: 'classify_intent',
        sourceData: await createEnvelope('source-data', { locale: 'zh-CN' }),
        sourceDataVersion: 'menu-v1',
      }),
      'SOURCE_PATH_MISSING',
    );
    const small = await projector.registerPolicy(
      policyDefinition({ maxOutputBytes: 10, policyId: 'small-output' }),
    );
    await expectReason(
      projector.project({
        authorization: auth,
        expiresAt: new Date(clock.now().getTime() + 1_000).toISOString(),
        policyPayloadDigest: small.payloadDigest,
        purpose: 'classify_intent',
        sourceData: source,
        sourceDataVersion: 'menu-v1',
      }),
      'PROJECTION_TOO_LARGE',
    );
  });

  it('rejects tampering, expired/mismatched authorization and restricted or ambiguous policy', async () => {
    const clock = new TestClock();
    const projector = new ModelDataProjector(() => clock.now());
    const registered = await projector.registerPolicy(policyDefinition());
    const source = await createEnvelope('source-data', { utterance: 'hello' });
    const base = {
      expiresAt: new Date(clock.now().getTime() + 1_000).toISOString(),
      policyPayloadDigest: registered.payloadDigest,
      purpose: 'classify_intent' as const,
      sourceData: source,
      sourceDataVersion: 'menu-v1',
    };
    const tampered = await authorization(clock);
    tampered.payload.userId = 'tampered';
    await expectReason(projector.project({ ...base, authorization: tampered }), 'ARTIFACT_INVALID');
    await expectReason(
      projector.project({
        ...base,
        authorization: await authorization(clock, { sourceVersion: 'menu-v2' }),
      }),
      'SUBJECT_AUTH_INVALID',
    );
    await expectReason(
      projector.project({
        ...base,
        authorization: await authorization(clock, { expiresAt: clock.now().toISOString() }),
      }),
      'SUBJECT_AUTH_INVALID',
    );
    await expectReason(
      projector.registerPolicy(
        policyDefinition({
          policyId: 'restricted',
          rules: [
            {
              classification: 'restricted',
              required: true,
              sourcePointer: '/secret',
              targetPointer: '/secret',
            },
          ],
        }),
      ),
      'RESTRICTED_DATA_DENIED',
    );
    await expectReason(
      projector.registerPolicy(
        policyDefinition({
          policyId: 'overlap',
          rules: [
            {
              classification: 'internal',
              required: true,
              sourcePointer: '/utterance',
              targetPointer: '/candidate',
            },
            {
              classification: 'public',
              required: false,
              sourcePointer: '/locale',
              targetPointer: '/candidate/locale',
            },
          ],
        }),
      ),
      'MODEL_INPUT_INVALID',
    );
  });

  it('rejects malformed and ambiguous policy mappings before registration', async () => {
    const projector = new ModelDataProjector(() => new Date('2026-08-14T00:00:00.000Z'));
    await expectReason(
      projector.registerPolicy(policyDefinition({ policyId: '' })),
      'MODEL_INPUT_INVALID',
    );
    await expectReason(
      projector.registerPolicy(policyDefinition({ maxOutputBytes: 0 })),
      'MODEL_INPUT_INVALID',
    );
    await expectReason(
      projector.registerPolicy(policyDefinition({ rules: [] })),
      'MODEL_INPUT_INVALID',
    );
    await expectReason(
      projector.registerPolicy(
        policyDefinition({ allowedPurposes: ['classify_intent', 'classify_intent'] }),
      ),
      'MODEL_INPUT_INVALID',
    );
    await expectReason(
      projector.registerPolicy(
        policyDefinition({
          rules: [
            {
              classification: 'internal',
              required: true,
              sourcePointer: '/utterance',
              targetPointer: '/utterance',
            },
            {
              classification: 'public',
              required: false,
              sourcePointer: '/utterance',
              targetPointer: '/locale',
            },
          ],
        }),
      ),
      'MODEL_INPUT_INVALID',
    );
    await expectReason(
      projector.registerPolicy(
        policyDefinition({
          rules: [
            {
              classification: 'internal',
              required: true,
              sourcePointer: 'utterance',
              targetPointer: '/utterance',
            },
          ],
        }),
      ),
      'SOURCE_PATH_MISSING',
    );
    await expectReason(
      projector.registerPolicy(
        policyDefinition({
          rules: [
            {
              classification: 'internal',
              required: true,
              sourcePointer: '/utterance',
              targetPointer: 'utterance',
            },
          ],
        }),
      ),
      'SOURCE_PATH_MISSING',
    );
  });

  it('supports bounded nested, collection and root projections while rejecting invalid roots', async () => {
    const clock = new TestClock();
    const projector = new ModelDataProjector(() => clock.now());
    const nested = await projector.registerPolicy(
      policyDefinition({
        policyId: 'nested',
        rules: [
          {
            classification: 'internal',
            required: true,
            sourcePointer: '/groups/0/name',
            targetPointer: '/selection/name',
          },
          {
            classification: 'public',
            required: false,
            sourcePointer: '/groups/name',
            targetPointer: '/selection/ignored',
          },
          {
            classification: 'public',
            required: false,
            sourcePointer: '/utterance/value',
            targetPointer: '/selection/primitive',
          },
        ],
      }),
    );
    const nestedProjection = await projector.project({
      authorization: await authorization(clock),
      expiresAt: new Date(clock.now().getTime() + 1_000).toISOString(),
      policyPayloadDigest: nested.payloadDigest,
      purpose: 'classify_intent',
      sourceData: await createEnvelope('source-data', {
        groups: [{ name: 'spicy' }],
        utterance: 'hello',
      }),
      sourceDataVersion: 'menu-v1',
    });
    expect(nestedProjection.projection.payload.data).toEqual({ selection: { name: 'spicy' } });

    const root = await projector.registerPolicy(
      policyDefinition({
        policyId: 'root-object',
        rules: [
          {
            classification: 'internal',
            required: true,
            sourcePointer: '/metadata',
            targetPointer: '',
          },
        ],
      }),
    );
    const rootProjection = await projector.project({
      authorization: await authorization(clock),
      expiresAt: new Date(clock.now().getTime() + 1_000).toISOString(),
      policyPayloadDigest: root.payloadDigest,
      purpose: 'classify_intent',
      sourceData: await createEnvelope('source-data', { metadata: { locale: 'zh-CN' } }),
      sourceDataVersion: 'menu-v1',
    });
    expect(rootProjection.projection.payload.data).toEqual({ locale: 'zh-CN' });

    await expectReason(
      projector.project({
        authorization: await authorization(clock),
        expiresAt: new Date(clock.now().getTime() + 1_000).toISOString(),
        policyPayloadDigest: root.payloadDigest,
        purpose: 'classify_intent',
        sourceData: await createEnvelope('source-data', { metadata: 'not-an-object' }),
        sourceDataVersion: 'menu-v1',
      }),
      'MODEL_INPUT_INVALID',
    );
  });

  it('rejects malformed authorization identities and projections beyond the authorization lifetime', async () => {
    const clock = new TestClock();
    const projector = new ModelDataProjector(() => clock.now());
    const registered = await projector.registerPolicy(policyDefinition());
    const validAuthorization = await authorization(clock);
    const malformedAuthorization = await createEnvelope('subject-authorization', {
      ...validAuthorization.payload,
      rowLevelAuthorizationReceipt: { payloadDigest: 'invalid', ref: '' },
    });
    const base = {
      expiresAt: new Date(clock.now().getTime() + 1_000).toISOString(),
      policyPayloadDigest: registered.payloadDigest,
      purpose: 'classify_intent' as const,
      sourceData: await createEnvelope('source-data', { utterance: 'hello' }),
      sourceDataVersion: 'menu-v1',
    };
    await expectReason(
      projector.project({ ...base, authorization: malformedAuthorization }),
      'SUBJECT_AUTH_INVALID',
    );
    await expectReason(
      projector.project({
        ...base,
        authorization: validAuthorization,
        expiresAt: new Date(clock.now().getTime() + 120_000).toISOString(),
      }),
      'SUBJECT_AUTH_INVALID',
    );
  });
});

describe('AgentExecutionGateway', () => {
  it('publishes only a validated fully-buffered intent candidate with a complete evidence chain', async () => {
    const harness = await createGateway();
    let providerPayload: JsonObject | undefined;
    const primary = await registerAdapter(
      harness,
      profile('primary', 'direct-primary'),
      (payload) => {
        providerPayload = structuredClone(payload);
        return Promise.resolve({
          candidate: {
            content: {
              confidence: 0.98,
              intent: 'food_order',
              schemaVersion: 'FoodOrderAgentCandidate@1',
            },
            outputKind: 'structured_candidate',
          },
          chunks: [new TextEncoder().encode('{"partial":')],
          outcome: 'completed',
        });
      },
    );
    const projected = await projectMinimum(harness.clock);
    const prepared = await harness.gateway.prepare(prepareRequest(harness, projected, primary));
    const result = await harness.gateway.execute(prepared);
    expect(result.status).toBe('accepted');
    if (result.status !== 'accepted') throw new Error('expected accepted result');
    expect(result.publicContent.payload).toEqual({
      confidence: 0.98,
      intent: 'food_order',
      schemaVersion: 'FoodOrderAgentCandidate@1',
    });
    expect(result.decision.payload.publicationMode).toBe('buffered');
    expect(result.modelOutput.payload.egressReceiptPayloadDigest).toMatch(/^[a-f0-9]{64}$/);
    expect(result.responseReceipt.payload.modelOutputPayloadDigest).toBe(
      result.modelOutput.payloadDigest,
    );
    expect(providerPayload).not.toHaveProperty('platformRunId');
    expect(JSON.stringify(providerPayload)).not.toContain('must-never-leave');
    expect(providerPayload?.['systemInstructions']).toEqual([
      'Classify intent and return only the requested schema.',
    ]);
  });

  it('extracts structured slots through the same bounded projection and output policy path', async () => {
    const harness = await createGateway();
    const primary = await registerAdapter(harness, profile('slots', 'direct-slots'), (payload) => {
      expect(payload['purpose']).toBe('extract_slots');
      expect(JSON.stringify(payload['messages'])).toContain('我要两份微辣牛肉饭');
      expect(JSON.stringify(payload['messages'])).not.toContain('paymentToken');
      return Promise.resolve({
        candidate: {
          content: {
            item: 'beef-rice',
            quantity: 2,
            schemaVersion: 'FoodOrderSlotCandidate@1',
            taste: 'mild-spicy',
          },
          outputKind: 'structured_candidate',
        },
        outcome: 'completed',
      });
    });
    const projector = new ModelDataProjector(() => harness.clock.now());
    const policy = await projector.registerPolicy(policyDefinition());
    const source = await createEnvelope('source-data', {
      locale: 'zh-CN',
      paymentToken: 'must-never-leave',
      price: 9900,
      utterance: '我要两份微辣牛肉饭',
    });
    const authorized = await projector.project({
      authorization: await authorization(harness.clock),
      expiresAt: new Date(harness.clock.now().getTime() + 30_000).toISOString(),
      policyPayloadDigest: policy.payloadDigest,
      purpose: 'extract_slots',
      sourceData: source,
      sourceDataVersion: 'menu-v1',
    });
    const projected = { authorized, policy, projector, source };
    const result = await harness.gateway.execute(
      await harness.gateway.prepare(
        prepareRequest(harness, projected, primary, executionPolicy(primary), {
          outputSchema: { requiredSchemaVersion: 'FoodOrderSlotCandidate@1' },
          purpose: 'extract_slots',
        }),
      ),
    );
    expect(result.status).toBe('accepted');
    if (result.status !== 'accepted') throw new Error('expected slot output');
    expect(result.publicContent.payload).toEqual({
      item: 'beef-rice',
      quantity: 2,
      schemaVersion: 'FoodOrderSlotCandidate@1',
      taste: 'mild-spicy',
    });
    expect(JSON.stringify(result.publicContent.payload)).not.toContain('paymentToken');
  });

  it('rejects schema-invalid and sensitive candidates without public content', async () => {
    const harness = await createGateway();
    const invalid = await registerAdapter(harness, profile('invalid', 'invalid-adapter'), () =>
      Promise.resolve({
        candidate: {
          content: { intent: 'food_order', schemaVersion: 'wrong' },
          outputKind: 'structured_candidate',
        },
        outcome: 'completed',
      }),
    );
    const projected = await projectMinimum(harness.clock);
    const invalidResult = await harness.gateway.execute(
      await harness.gateway.prepare(prepareRequest(harness, projected, invalid)),
    );
    expect(invalidResult).toMatchObject({
      reasonCode: 'CANDIDATE_SCHEMA_INVALID',
      status: 'rejected',
    });
    if (invalidResult.status !== 'rejected') throw new Error('expected rejected result');
    expect(invalidResult.decision?.payload.publicContent).toBeUndefined();

    const sensitive = await registerAdapter(
      harness,
      profile('sensitive', 'sensitive-adapter'),
      () =>
        Promise.resolve({
          candidate: {
            content: {
              paymentToken: 'must-never-leave',
              schemaVersion: 'FoodOrderAgentCandidate@1',
            },
            outputKind: 'structured_candidate',
          },
          chunks: [new TextEncoder().encode('must-never-'), new TextEncoder().encode('leave')],
          outcome: 'completed',
        }),
    );
    const sensitiveResult = await harness.gateway.execute(
      await harness.gateway.prepare(prepareRequest(harness, projected, sensitive)),
    );
    expect(sensitiveResult).toMatchObject({ reasonCode: 'SENSITIVE_OUTPUT', status: 'rejected' });
    if (sensitiveResult.status !== 'rejected') throw new Error('expected rejected result');
    expect(sensitiveResult.decision?.payload.publicContent).toBeUndefined();
  });

  it('falls back only to an allowed profile after provider failure', async () => {
    const harness = await createGateway();
    const primary = await registerAdapter(harness, profile('primary', 'primary-adapter'), () =>
      Promise.resolve({ outcome: 'provider_error' }),
    );
    const fallback = await registerAdapter(harness, profile('fallback', 'fallback-adapter'), () =>
      Promise.resolve({
        candidate: {
          content: {
            confidence: 0.8,
            intent: 'food_order',
            schemaVersion: 'FoodOrderAgentCandidate@1',
          },
          outputKind: 'structured_candidate',
        },
        outcome: 'completed',
      }),
    );
    const projected = await projectMinimum(harness.clock);
    const result = await harness.gateway.execute(
      await harness.gateway.prepare(
        prepareRequest(harness, projected, primary, executionPolicy(primary, [fallback])),
      ),
    );
    expect(result.status).toBe('accepted');
    expect(result.attempts).toEqual([
      expect.objectContaining({ profilePayloadDigest: primary.payloadDigest, status: 'failed' }),
      expect.objectContaining({ profilePayloadDigest: fallback.payloadDigest, status: 'accepted' }),
    ]);
  });

  it('times out an attempt, cancels it and uses the bounded fallback', async () => {
    const harness = await createGateway();
    const slow = await registerAdapter(
      harness,
      profile('slow', 'slow-adapter', { timeoutMs: 5 }),
      (_payload, signal) =>
        new Promise((resolve) => {
          signal.addEventListener('abort', () => resolve({ outcome: 'cancelled' }), { once: true });
        }),
    );
    const fallback = await registerAdapter(harness, profile('fallback', 'fast-adapter'), () =>
      Promise.resolve({
        candidate: {
          content: {
            confidence: 0.7,
            intent: 'food_order',
            schemaVersion: 'FoodOrderAgentCandidate@1',
          },
          outputKind: 'structured_candidate',
        },
        outcome: 'completed',
      }),
    );
    const projected = await projectMinimum(harness.clock);
    const result = await harness.gateway.execute(
      await harness.gateway.prepare(
        prepareRequest(harness, projected, slow, executionPolicy(slow, [fallback])),
      ),
    );
    expect(result.status).toBe('accepted');
    expect(result.attempts[0]).toMatchObject({
      reasonCode: 'PROVIDER_TIMEOUT',
      status: 'timed_out',
    });
  });

  it('returns provider failure when fallback is disabled and cancellation when pre-aborted', async () => {
    const harness = await createGateway();
    const primary = await registerAdapter(harness, profile('primary', 'primary-adapter'), () =>
      Promise.reject(new Error('provider offline')),
    );
    const projected = await projectMinimum(harness.clock);
    const prepared = await harness.gateway.prepare(prepareRequest(harness, projected, primary));
    expect(await harness.gateway.execute(prepared)).toMatchObject({
      reasonCode: 'PROVIDER_FAILED',
      status: 'provider_failed',
    });
    const controller = new AbortController();
    controller.abort('user cancelled');
    expect(await harness.gateway.execute(prepared, controller.signal)).toMatchObject({
      reasonCode: 'EXECUTION_CANCELLED',
      status: 'cancelled',
    });
  });

  it('rejects projection, prompt, profile, region and request-size boundary violations', async () => {
    const harness = await createGateway();
    const primary = await registerAdapter(harness, profile('primary', 'primary-adapter'), () =>
      Promise.resolve({ outcome: 'provider_error' }),
    );
    const projected = await projectMinimum(harness.clock);
    const base = prepareRequest(harness, projected, primary);
    await expectReason(
      harness.gateway.prepare({ ...base, trustedPromptBundlePayloadDigest: '0'.repeat(64) }),
      'PROMPT_NOT_FOUND',
    );
    await expectReason(
      harness.gateway.prepare({
        ...base,
        messages: [
          {
            content: [
              {
                projectionPayloadDigest: '1'.repeat(64),
                text: 'raw business data',
                type: 'text',
              },
            ],
            role: 'user',
          },
        ],
      }),
      'MODEL_INPUT_INVALID',
    );
    await expectReason(
      harness.gateway.prepare({
        ...base,
        control: control('2'.repeat(64)),
      }),
      'PROFILE_DENIED',
    );
    await expectReason(
      harness.gateway.prepare({
        ...base,
        executionPolicy: executionPolicy(primary, [], {
          allowedExecutionRegions: ['other-region'],
        }),
      }),
      'PROFILE_DENIED',
    );
    await expectReason(
      harness.gateway.prepare({
        ...base,
        executionPolicy: executionPolicy(primary, [], { maximumRequestBytes: 10 }),
      }),
      'MODEL_INPUT_INVALID',
    );
    await expectReason(
      harness.gateway.prepare({ ...base, authorizedProjections: [] }),
      'MODEL_INPUT_INVALID',
    );

    const crossAuthorization = await createEnvelope('subject-authorization', {
      ...projected.authorized.subjectAuthorization.payload,
      partition: otherPartition,
    });
    const crossProjection = await createEnvelope('model-data-projection', {
      ...projected.authorized.projection.payload,
      subjectAuthorizationScopePayloadDigest: crossAuthorization.payloadDigest,
      subjectAuthorizationScopeRef: crossAuthorization.ref,
    });
    await expectReason(
      harness.gateway.prepare({
        ...base,
        authorizedProjections: [
          { projection: crossProjection, subjectAuthorization: crossAuthorization },
        ],
      }),
      'SUBJECT_AUTH_INVALID',
    );
  });

  it('supports text output while retaining provider chunks only in quarantine', async () => {
    const harness = await createGateway();
    const primary = await registerAdapter(
      harness,
      profile('text', 'text-adapter', { allowedPurposes: ['write_text'] }),
      () =>
        Promise.resolve({
          candidate: { content: '可以为你查看菜单。', outputKind: 'text' },
          chunks: [new TextEncoder().encode('可以为你'), new TextEncoder().encode('查看菜单。')],
          outcome: 'completed',
        }),
    );
    const projected = await projectMinimum(harness.clock);
    const request = prepareRequest(harness, projected, primary, executionPolicy(primary), {
      outputSchema: undefined,
      purpose: 'write_text',
    });
    const reprojectedPolicy = await projected.projector.registerPolicy(
      policyDefinition({ allowedPurposes: ['write_text'], policyId: 'text-policy' }),
    );
    const textProjection = await projected.projector.project({
      authorization: projected.authorized.subjectAuthorization,
      expiresAt: projected.authorized.projection.payload.expiresAt,
      policyPayloadDigest: reprojectedPolicy.payloadDigest,
      purpose: 'write_text',
      sourceData: projected.source,
      sourceDataVersion: 'menu-v1',
    });
    const result = await harness.gateway.execute(
      await harness.gateway.prepare({
        ...request,
        authorizedProjections: [textProjection],
        messages: [
          {
            content: [
              {
                projectionPayloadDigest: textProjection.projection.payloadDigest,
                schemaId: textProjection.projection.payload.projectionSchemaId,
                type: 'json',
                value: textProjection.projection.payload.data,
              },
            ],
            role: 'user',
          },
        ],
        modelDataPolicyPayloadDigest: reprojectedPolicy.payloadDigest,
      }),
    );
    expect(result.status).toBe('accepted');
    if (result.status !== 'accepted') throw new Error('expected text output');
    expect(result.publicContent.payload).toBe('可以为你查看菜单。');
  });
});

describe('Adapter protocol boundaries', () => {
  it('fails closed when the trusted prompt is missing or tampered', async () => {
    const harness = await createGateway();
    const registered = await registerAdapter(
      harness,
      profile('prompt-base', 'prompt-base-adapter'),
      () => Promise.resolve({ outcome: 'provider_error' }),
    );
    const projected = await projectMinimum(harness.clock);
    const prepared = await harness.gateway.prepare(prepareRequest(harness, projected, registered));
    const missing = new DirectProviderAdapter({
      profile: registered,
      resolvePrompt: () => Promise.resolve(undefined),
      transport: new DeterministicModelEgressTransport(
        () => Promise.resolve({ outcome: 'provider_error' }),
        () => harness.clock.now(),
      ),
    });
    await expectReason(
      (async () => {
        for await (const event of missing.run({
          abortSignal: new AbortController().signal,
          control: prepared.control,
          modelInput: prepared.modelInput,
        })) {
          void event;
          // Missing prompts terminate before emitting quarantined events.
        }
      })(),
      'PROMPT_NOT_FOUND',
    );
    expect(missing.capabilities()).toMatchObject({
      cancellation: true,
      publicTextStreaming: 'buffer_until_accepted',
      toolCalling: true,
    });
    expect(await missing.takeEvidence(prepared.control)).toBeUndefined();

    const tamperedPrompt: TrustedPromptBundle = {
      ...harness.prompt,
      payload: { ...harness.prompt.payload, promptBundleVersion: 'tampered' },
    };
    const tampered = new DirectProviderAdapter({
      profile: registered,
      resolvePrompt: () => Promise.resolve(tamperedPrompt),
      transport: new DeterministicModelEgressTransport(
        () => Promise.resolve({ outcome: 'provider_error' }),
        () => harness.clock.now(),
      ),
    });
    await expectReason(
      (async () => {
        for await (const event of tampered.run({
          abortSignal: new AbortController().signal,
          control: prepared.control,
          modelInput: prepared.modelInput,
        })) {
          void event;
          // Tampered prompts terminate before transport execution.
        }
      })(),
      'ARTIFACT_INVALID',
    );
  });

  it('reports unsupported, accepted and terminal cancellation states without public events', async () => {
    const harness = await createGateway();
    const transport = new DeterministicModelEgressTransport(
      (_payload, signal) =>
        new Promise((resolve) => {
          if (signal.aborted) {
            resolve({ outcome: 'cancelled' });
            return;
          }
          signal.addEventListener('abort', () => resolve({ outcome: 'cancelled' }), { once: true });
        }),
      () => harness.clock.now(),
    );
    let adapter: DirectProviderAdapter | undefined;
    const registered = await harness.gateway.registerProfile(
      profile('cancel', 'cancel-adapter'),
      (value) => {
        adapter = new DirectProviderAdapter({
          profile: value,
          resolvePrompt: (digest) => Promise.resolve(harness.gateway.resolvePrompt(digest)),
          transport,
        });
        return adapter;
      },
    );
    if (adapter === undefined) throw new Error('adapter not created');
    const missingControl = control(registered.payloadDigest);
    expect(await adapter.cancel(missingControl)).toBe('unsupported');

    const projected = await projectMinimum(harness.clock);
    const prepared = await harness.gateway.prepare(prepareRequest(harness, projected, registered));
    const run = adapter.run({
      abortSignal: new AbortController().signal,
      control: prepared.control,
      modelInput: prepared.modelInput,
    });
    const iterator = run[Symbol.asyncIterator]();
    const pending = iterator.next();
    for (let index = 0; index < 20; index += 1) {
      if ((await adapter.cancel(prepared.control)) === 'accepted') break;
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    expect(await pending).toMatchObject({
      value: { outcome: 'cancelled', type: 'adapter_terminal' },
    });
    await iterator.next();
    expect(await adapter.cancel(prepared.control)).toBe('already_terminal');
  });

  it('rejects an adapter that emits multiple candidate events or lacks evidence', async () => {
    const harness = await createGateway();
    const badAdapter: CertifiedAgentAdapter = {
      capabilities: () => ({
        cancellation: false,
        durableResume: false,
        interrupts: false,
        providerStreaming: false,
        publicTextStreaming: 'buffer_until_accepted',
        structuredOutput: true,
        toolCalling: false,
      }),
      cancel: () => Promise.resolve('unsupported'),
      async *run(): AsyncIterable<QuarantinedAgentEvent> {
        await Promise.resolve();
        yield { type: 'structured_candidate', value: { first: true } };
        yield { type: 'structured_candidate', value: { second: true } };
        yield { outcome: 'success', type: 'adapter_terminal' };
      },
      takeEvidence: () => Promise.resolve(undefined),
    };
    const registered = await harness.gateway.registerProfile(
      profile('bad', 'bad-adapter'),
      badAdapter,
    );
    const projected = await projectMinimum(harness.clock);
    await expectReason(
      harness.gateway.execute(
        await harness.gateway.prepare(prepareRequest(harness, projected, registered)),
      ),
      'ADAPTER_PROTOCOL_INVALID',
    );
  });

  it('exposes stable typed runtime failures', () => {
    const failure = new AgentRuntimeError('OUTPUT_REJECTED', 'blocked');
    expect(failure.name).toBe('AgentRuntimeError');
    expect(failure.reasonCode).toBe('OUTPUT_REJECTED');
    expect(failure.message).toBe('blocked');
  });
});
