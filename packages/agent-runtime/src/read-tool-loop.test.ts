import { parseJsonValue, type JsonValue } from '@a2ui-mesh/contracts';
import type { TenantPartitionKey } from '@a2ui-mesh/scenario-runtime';
import { describe, expect, it } from 'vitest';

import { DirectProviderAdapter } from './adapter.js';
import { createEnvelope } from './artifacts.js';
import { DeterministicModelEgressTransport } from './deterministic.js';
import { AgentExecutionGateway } from './gateway.js';
import { ModelDataProjector } from './model-data.js';
import {
  AuthorizedReadToolLoop,
  type ReadToolExecutionPort,
  type ReadToolLoopIds,
} from './read-tool-loop.js';
import {
  ReadToolCandidateResolver,
  type ReadToolAuthorityContext,
  type RegisteredReadTool,
} from './tool-input.js';
import type {
  AgentClock,
  AgentIdGenerator,
  CandidateSchemaValidator,
  JsonArtifactIdentity,
  ModelExecutionPolicy,
  PrepareAgentRunRequest,
} from './types.js';

const partition: TenantPartitionKey = {
  environment: 'test',
  organizationId: 'org',
  projectId: 'project',
  tenantId: 'tenant',
};
const identity = (name: string, character: string): JsonArtifactIdentity => ({
  payloadDigest: character.repeat(64),
  ref: `urn:test:${name}`,
});
const integrationSet = identity('integration-set', '1');
const portContract = identity('port-contract', '2');
const portBinding = identity('port-binding', '3');
const inputSchema = identity('input-schema', '4');
const sourceSchema = identity('source-schema', '5');
const rowReceipt = identity('row-auth', '6');
const history = identity('history', '7');

class Clock implements AgentClock {
  readonly date = new Date('2026-08-15T00:00:00.000Z');
  now(): Date {
    return new Date(this.date);
  }
}

class Ids implements AgentIdGenerator, ReadToolLoopIds {
  #value = 0;
  next(kind: 'decision' | 'egress_authorization'): string {
    this.#value += 1;
    return `${kind}-${this.#value}`;
  }
  nextEgressAuthorizationId(step: number): string {
    return `loop-egress-${step}`;
  }
  nextToolCallId(step: number): string {
    return `tool-call-${step}`;
  }
}

const candidateValidator: CandidateSchemaValidator = {
  validate(_schema, outputKind, value): Promise<JsonValue> {
    const parsed = parseJsonValue(value);
    if (outputKind === 'text' && typeof parsed !== 'string') throw new Error('text required');
    if (outputKind === 'tool_candidate' && (parsed === null || typeof parsed !== 'object')) {
      throw new Error('tool required');
    }
    return Promise.resolve(parsed);
  },
};

async function harness(options: {
  readonly authorityCurrent?: (call: number) => boolean;
  readonly execute?: ReadToolExecutionPort['execute'];
  readonly stepCost?: number;
  readonly provider: (step: number, messages: JsonValue[]) => JsonValue;
}) {
  const clock = new Clock();
  const ids = new Ids();
  const gateway = new AgentExecutionGateway({
    candidateValidator,
    clock,
    idGenerator: ids,
    outputContentPolicy: {
      evaluate(_kind, candidate) {
        return Promise.resolve({
          outcome: 'allow',
          publicContent: candidate,
          reasonCodes: ['SAFE'],
        });
      },
    },
    outputContentPolicyPayloadDigest: '8'.repeat(64),
  });
  const prompt = await gateway.registerPrompt({
    allowedPurposes: ['write_text'],
    containsDynamicBusinessData: false,
    promptBundleId: 'read-loop',
    promptBundleVersion: '1',
    sourceScenarioPackPayloadDigest: '9'.repeat(64),
    systemInstructions: ['Use only registered READ tools.'],
  });
  let providerStep = 0;
  const profile = await gateway.registerProfile(
    {
      adapterId: 'direct',
      allowedDataClassifications: ['internal'],
      allowedPurposes: ['write_text'],
      executionRegion: 'test',
      modelId: 'model',
      profileId: 'profile',
      providerId: 'provider',
      timeoutMs: 100,
    },
    (registered) =>
      new DirectProviderAdapter({
        profile: registered,
        resolvePrompt: (digest) => Promise.resolve(gateway.resolvePrompt(digest)),
        transport: new DeterministicModelEgressTransport(
          (payload) => {
            providerStep += 1;
            const candidate = options.provider(providerStep, payload['messages'] as JsonValue[]);
            return Promise.resolve({
              candidate: {
                content: candidate,
                outputKind: typeof candidate === 'string' ? 'text' : 'tool_candidate',
              },
              outcome: 'completed',
            });
          },
          () => clock.now(),
        ),
      }),
  );
  const projector = new ModelDataProjector(() => clock.now());
  const policy = await projector.registerPolicy({
    allowRestricted: false,
    allowedPurposes: ['write_text'],
    maxOutputBytes: 10_000,
    policyId: 'loop-policy',
    policyVersion: '1',
    projectionSchemaId: 'LoopModelData@1',
    rules: [
      {
        classification: 'internal',
        required: false,
        sourcePointer: '/utterance',
        targetPointer: '/utterance',
      },
      {
        classification: 'internal',
        required: false,
        sourcePointer: '/users',
        targetPointer: '/users',
      },
    ],
    sourceSchema,
  });
  const authorization = await createEnvelope('subject-authorization', {
    authEpoch: 1,
    expiresAt: '2026-08-15T01:00:00.000Z',
    membershipVersion: 'membership-1',
    partition,
    rolesVersion: 'roles-1',
    rowLevelAuthorizationReceipt: rowReceipt,
    sourceSchema,
    sourceVersion: 'source-v1',
    userId: 'user-1',
  });
  const initialSource = await createEnvelope('source-data', { utterance: '查询启用用户' });
  const initial = await projector.project({
    authorization,
    expiresAt: '2026-08-15T00:30:00.000Z',
    policyPayloadDigest: policy.payloadDigest,
    purpose: 'write_text',
    sourceData: initialSource,
    sourceDataVersion: 'source-v1',
  });
  const registered: RegisteredReadTool = {
    effect: 'READ',
    inputSchema,
    integrationSet,
    partition,
    portBinding,
    portContract,
    registrationId: 'user-search',
    requirementId: 'users.read',
    toolId: 'users.search',
    toolVersion: '1',
  };
  let authorityCalls = 0;
  const resolver = new ReadToolCandidateResolver({
    authority: {
      isCurrent() {
        authorityCalls += 1;
        return Promise.resolve(options.authorityCurrent?.(authorityCalls) ?? true);
      },
    },
    registry: { resolve: () => Promise.resolve(registered) },
    schemas: { validate: (_schema, input) => Promise.resolve(structuredClone(input as never)) },
  });
  let executions = 0;
  const defaultExecute: ReadToolExecutionPort['execute'] = async () => {
    executions += 1;
    const receipt = await createEnvelope('read-execution-receipt', {
      users: [{ id: 'u1', status: 'enabled' }],
    });
    return {
      authorizedProjection: await projector.project({
        authorization,
        expiresAt: '2026-08-15T00:30:00.000Z',
        policyPayloadDigest: policy.payloadDigest,
        purpose: 'write_text',
        sourceData: receipt,
        sourceDataVersion: 'source-v1',
      }),
      outcome: 'success',
      receipt,
    };
  };
  const loop = new AuthorizedReadToolLoop({
    clock,
    executor: { execute: options.execute ?? defaultExecute },
    gateway,
    ids,
    resolver,
    usageMeter: { costMinorUnits: () => Promise.resolve(options.stepCost ?? 1) },
  });
  const control = {
    agentExecutionProfilePayloadDigest: profile.payloadDigest,
    attemptId: 'attempt',
    classificationCounts: {},
    expectedStateVersion: 1,
    partition,
    platformRunId: 'run-1',
    registrationId: 'user-search',
    scenarioSessionId: 'session-1',
    threadId: 'thread-1',
  } as const;
  const executionPolicy: ModelExecutionPolicy = {
    allowedExecutionRegions: ['test'],
    fallbackMode: 'disabled',
    fallbackProfilePayloadDigests: [],
    maximumAttempts: 1,
    maximumRequestBytes: 100_000,
    policyId: 'policy',
    primaryProfilePayloadDigest: profile.payloadDigest,
  };
  const prepare: PrepareAgentRunRequest = {
    authorizedProjections: [initial],
    canonicalHistoryHead: history,
    control,
    egressAuthorizationId: 'initial-egress',
    executionPolicy,
    messages: [
      {
        content: [
          {
            projectionPayloadDigest: initial.projection.payloadDigest,
            schemaId: initial.projection.payload.projectionSchemaId,
            type: 'json',
            value: initial.projection.payload.data,
          },
        ],
        role: 'user',
      },
    ],
    modelDataPolicyPayloadDigest: policy.payloadDigest,
    purpose: 'write_text',
    trustedPromptBundlePayloadDigest: prompt.payloadDigest,
  };
  const authority: Omit<ReadToolAuthorityContext, 'attemptId' | 'toolCallId'> = {
    authEpoch: 1,
    integrationSet,
    membershipVersion: 'membership-1',
    partition,
    platformRunId: 'run-1',
    registrationId: 'user-search',
    subjectAuthorizationScope: authorization,
  };
  return { authority, executions: () => executions, loop, prepare };
}

const tool = (overrides = {}) => ({
  arguments: { status: 'enabled' },
  toolId: 'users.search',
  toolVersion: '1',
  ...overrides,
});
const budget = {
  maximumCostMinorUnits: 10,
  maximumModelSteps: 4,
  maximumProviderAttempts: 4,
  maximumRunMs: 1_000,
  maximumToolCalls: 3,
};

describe('AuthorizedReadToolLoop', () => {
  it('executes a registered READ and feeds only its authorized projection to the next model step', async () => {
    let secondMessages: JsonValue[] = [];
    const h = await harness({
      provider: (step, messages) => {
        secondMessages = messages;
        return step === 1 ? tool() : '找到 1 名启用用户';
      },
    });
    const result = await h.loop.run({
      abortSignal: new AbortController().signal,
      allowedReadTools: [{ toolId: 'users.search', toolVersion: '1' }],
      authority: h.authority,
      budget,
      prepare: h.prepare,
    });
    expect(result.status).toBe('accepted');
    expect(result.steps).toHaveLength(1);
    expect(h.executions()).toBe(1);
    expect(secondMessages.at(-1)).toMatchObject({ role: 'tool' });
  });

  it('revalidates but does not re-execute a duplicate candidate', async () => {
    const h = await harness({ provider: (step) => (step < 3 ? tool() : 'done') });
    const result = await h.loop.run({
      abortSignal: new AbortController().signal,
      allowedReadTools: [tool()],
      authority: h.authority,
      budget,
      prepare: h.prepare,
    });
    expect(result.status).toBe('accepted');
    expect(result.steps.map((entry) => entry.reusedExecution)).toEqual([false, true]);
    expect(h.executions()).toBe(1);
  });

  it.each([
    ['unknown tool', () => tool({ toolId: 'orders.create' }), 'TOOL_NOT_REGISTERED'],
    [
      'forged endpoint',
      () => tool({ arguments: { endpoint: 'https://evil.test' } }),
      'SERVER_FIELD_FORGERY',
    ],
  ])('rejects %s before business execution', async (_name, candidate, reasonCode) => {
    const h = await harness({ provider: () => candidate() });
    await expect(
      h.loop.run({
        abortSignal: new AbortController().signal,
        allowedReadTools: [tool()],
        authority: h.authority,
        budget,
        prepare: h.prepare,
      }),
    ).rejects.toMatchObject({ reasonCode });
    expect(h.executions()).toBe(0);
  });

  it('fails closed when authorization is no longer current', async () => {
    const h = await harness({ authorityCurrent: () => false, provider: () => tool() });
    await expect(
      h.loop.run({
        abortSignal: new AbortController().signal,
        allowedReadTools: [tool()],
        authority: h.authority,
        budget,
        prepare: h.prepare,
      }),
    ).rejects.toMatchObject({ reasonCode: 'TOOL_AUTHORITY_STALE' });
  });

  it('returns the closed execution failure for timeout or exhausted retry', async () => {
    const h = await harness({
      execute: () => Promise.resolve({ outcome: 'failure', reasonCode: 'READ_TIMEOUT' }),
      provider: () => tool(),
    });
    const result = await h.loop.run({
      abortSignal: new AbortController().signal,
      allowedReadTools: [tool()],
      authority: h.authority,
      budget,
      prepare: h.prepare,
    });
    expect(result).toMatchObject({ reasonCode: 'READ_TIMEOUT', status: 'rejected' });
  });

  it('honors cancellation before the first Provider step', async () => {
    const h = await harness({ provider: () => tool() });
    const controller = new AbortController();
    controller.abort();
    const result = await h.loop.run({
      abortSignal: controller.signal,
      allowedReadTools: [tool()],
      authority: h.authority,
      budget,
      prepare: h.prepare,
    });
    expect(result).toMatchObject({ reasonCode: 'EXECUTION_CANCELLED', status: 'cancelled' });
  });

  it('stops deterministically at the configured model-step ceiling', async () => {
    const h = await harness({ provider: () => tool() });
    const result = await h.loop.run({
      abortSignal: new AbortController().signal,
      allowedReadTools: [tool()],
      authority: h.authority,
      budget: { ...budget, maximumModelSteps: 2 },
      prepare: h.prepare,
    });
    expect(result).toMatchObject({
      reasonCode: 'READ_TOOL_LOOP_LIMIT_REACHED',
      status: 'rejected',
    });
    expect(result.steps).toHaveLength(2);
  });

  it('stops before executing a Tool candidate beyond the configured Tool-call ceiling', async () => {
    const h = await harness({
      provider: (step) =>
        step === 1
          ? tool({ arguments: { status: 'enabled' } })
          : tool({ arguments: { status: 'disabled' } }),
    });
    const result = await h.loop.run({
      abortSignal: new AbortController().signal,
      allowedReadTools: [tool()],
      authority: h.authority,
      budget: { ...budget, maximumToolCalls: 1 },
      prepare: h.prepare,
    });
    expect(result).toMatchObject({
      reasonCode: 'READ_TOOL_LOOP_LIMIT_REACHED',
      status: 'rejected',
    });
    expect(result.steps).toHaveLength(1);
    expect(h.executions()).toBe(1);
  });

  it('stops before another Tool execution when certified Provider cost exceeds budget', async () => {
    const h = await harness({ provider: () => tool(), stepCost: 2 });
    const result = await h.loop.run({
      abortSignal: new AbortController().signal,
      allowedReadTools: [tool()],
      authority: h.authority,
      budget: { ...budget, maximumCostMinorUnits: 1 },
      prepare: h.prepare,
    });
    expect(result).toMatchObject({
      reasonCode: 'READ_TOOL_LOOP_LIMIT_REACHED',
      status: 'rejected',
    });
    expect(h.executions()).toBe(0);
  });
});
