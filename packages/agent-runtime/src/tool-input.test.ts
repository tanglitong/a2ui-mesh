import { digestJson, parseJsonObject, type ArtifactIdentity } from '@a2ui-mesh/contracts';
import type { TenantPartitionKey } from '@a2ui-mesh/scenario-runtime';
import { describe, expect, it, vi } from 'vitest';

import { verifyEnvelope } from './artifacts.js';
import { AgentRuntimeError } from './errors.js';
import {
  ReadToolCandidateResolver,
  ToolInputSchemaValidationError,
  isToolInputReasonCode,
  type ReadToolAuthorityContext,
  type RegisteredReadTool,
  type ToolInputSchemaReasonCode,
} from './tool-input.js';

const partition: TenantPartitionKey = {
  environment: 'test',
  organizationId: 'org-a',
  projectId: 'project-a',
  tenantId: 'tenant-a',
};

function identity(name: string, character: string): ArtifactIdentity {
  return { payloadDigest: character.repeat(64), ref: `urn:test:${name}` };
}

const integrationSet = identity('integration-set', 'a');
const inputSchema = identity('user-search-input-schema', 'b');
const portContract = identity('user-search-port', 'c');
const portBinding = identity('user-search-binding', 'd');
const subjectAuthorizationScope = identity('subject-authorization', 'e');

const registeredTool: RegisteredReadTool = {
  effect: 'READ',
  inputSchema,
  integrationSet,
  partition,
  portBinding,
  portContract,
  registrationId: 'user-search-v1',
  requirementId: 'search-users',
  toolId: 'users.search',
  toolVersion: '1',
};

const authority: ReadToolAuthorityContext = {
  attemptId: 'attempt-1',
  authEpoch: 7,
  integrationSet,
  membershipVersion: 'membership-4',
  partition,
  platformRunId: 'run-1',
  registrationId: 'user-search-v1',
  subjectAuthorizationScope,
  toolCallId: 'tool-call-1',
};

const candidate = {
  arguments: { limit: 20, query: '2026年8月创建的客户', status: 'enabled' },
  toolId: 'users.search',
  toolVersion: '1',
};

function schemaFailure(reasonCode: ToolInputSchemaReasonCode): never {
  throw new ToolInputSchemaValidationError(reasonCode);
}

function validateInput(value: unknown) {
  const input = parseJsonObject(value);
  const allowed = new Set(['limit', 'query', 'status']);
  if (Object.keys(input).some((key) => !allowed.has(key))) {
    return schemaFailure('TOOL_INPUT_ADDITIONAL_PROPERTY');
  }
  if (!Object.hasOwn(input, 'query')) {
    return schemaFailure('TOOL_INPUT_REQUIRED_FIELD_MISSING');
  }
  if (typeof input['query'] !== 'string' || typeof input['limit'] !== 'number') {
    return schemaFailure('TOOL_INPUT_TYPE_INVALID');
  }
  if (input['limit'] < 1 || input['limit'] > 100) {
    return schemaFailure('TOOL_INPUT_RANGE_INVALID');
  }
  if (input['status'] !== undefined) {
    if (typeof input['status'] !== 'string' || !['enabled', 'disabled'].includes(input['status'])) {
      return schemaFailure('TOOL_INPUT_TYPE_INVALID');
    }
  }
  return {
    limit: input['limit'],
    query: input['query'],
    ...(input['status'] === undefined ? {} : { status: input['status'] }),
  };
}

function harness(
  options: {
    readonly current?: boolean;
    readonly registered?: RegisteredReadTool | undefined;
  } = {},
) {
  const isCurrent = vi.fn(() => Promise.resolve(options.current ?? true));
  const resolve = vi.fn(() => Promise.resolve(options.registered ?? registeredTool));
  const validate = vi.fn((schema: ArtifactIdentity, input: unknown) => {
    expect(schema).toEqual(inputSchema);
    return Promise.resolve(validateInput(input));
  });
  return {
    isCurrent,
    resolve,
    resolver: new ReadToolCandidateResolver({
      authority: { isCurrent },
      registry: { resolve },
      schemas: { validate },
    }),
    validate,
  };
}

async function expectReason(promise: Promise<unknown>, reasonCode: string): Promise<void> {
  await expect(promise).rejects.toMatchObject({ reasonCode });
}

describe('ReadToolCandidateResolver', () => {
  it('resolves an exact READ registration and creates deterministic invocation evidence', async () => {
    const firstHarness = harness();
    const first = await firstHarness.resolver.resolve({ authority, candidate });
    const second = await harness().resolver.resolve({
      authority,
      candidate: {
        toolVersion: '1',
        toolId: 'users.search',
        arguments: { status: 'enabled', query: '2026年8月创建的客户', limit: 20 },
      },
    });

    await verifyEnvelope(first);
    expect(first.payload).toMatchObject({
      attemptId: 'attempt-1',
      authEpoch: 7,
      effect: 'READ',
      integrationSet,
      normalizedInput: candidate.arguments,
      partition,
      platformRunId: 'run-1',
      portBinding,
      portContract,
      registrationId: 'user-search-v1',
      requirementId: 'search-users',
      subjectAuthorizationScope,
      toolCallId: 'tool-call-1',
      toolId: 'users.search',
      toolVersion: '1',
    });
    expect(first.payload.normalizedInputDigest).toBe(await digestJson(candidate.arguments));
    expect(first.payloadDigest).toBe(second.payloadDigest);
    expect(firstHarness.resolve).toHaveBeenCalledWith({
      integrationSet,
      partition,
      registrationId: 'user-search-v1',
      toolId: 'users.search',
      toolVersion: '1',
    });
    expect(firstHarness.validate).toHaveBeenCalledOnce();
  });

  it.each([
    ['missing required input', { limit: 20 }, 'TOOL_INPUT_REQUIRED_FIELD_MISSING'],
    [
      'additional input property',
      { extra: true, limit: 20, query: '客户' },
      'TOOL_INPUT_ADDITIONAL_PROPERTY',
    ],
    ['wrong input type', { limit: '20', query: '客户' }, 'TOOL_INPUT_TYPE_INVALID'],
    ['out-of-range input', { limit: 101, query: '客户' }, 'TOOL_INPUT_RANGE_INVALID'],
    [
      'invalid enum input',
      { limit: 20, query: '客户', status: 'deleted' },
      'TOOL_INPUT_TYPE_INVALID',
    ],
  ])('rejects %s through the exact input schema', async (_name, argumentsValue, reasonCode) => {
    await expectReason(
      harness().resolver.resolve({
        authority,
        candidate: { ...candidate, arguments: argumentsValue },
      }),
      reasonCode,
    );
  });

  it.each([
    ['partition', partition],
    ['subjectAuthorizationScopeDigest', 'f'.repeat(64)],
    ['platformRunId', 'forged-run'],
    ['endpoint', 'https://attacker.invalid'],
    ['credentialRef', 'secret://attacker'],
  ])('rejects model-controlled server or transport field %s', async (key, value) => {
    await expectReason(
      harness().resolver.resolve({
        authority,
        candidate: {
          ...candidate,
          arguments: { ...candidate.arguments, nested: { [key]: value } },
        },
      }),
      'SERVER_FIELD_FORGERY',
    );
  });

  it('rejects stale authority before registry resolution', async () => {
    const stale = harness({ current: false });
    await expectReason(stale.resolver.resolve({ authority, candidate }), 'TOOL_AUTHORITY_STALE');
    expect(stale.resolve).not.toHaveBeenCalled();
    expect(stale.validate).not.toHaveBeenCalled();
  });

  it('rejects unknown tools and schema-version mismatches', async () => {
    const registry = {
      resolve: vi.fn((request: { toolVersion: string }) =>
        Promise.resolve(request.toolVersion === '1' ? registeredTool : undefined),
      ),
    };
    const resolver = new ReadToolCandidateResolver({
      authority: { isCurrent: () => Promise.resolve(true) },
      registry,
      schemas: { validate: (_schema, input) => Promise.resolve(validateInput(input)) },
    });
    await expectReason(
      resolver.resolve({
        authority,
        candidate: { ...candidate, toolId: 'admin.delete-user' },
      }),
      'TOOL_NOT_REGISTERED',
    );
    await expectReason(
      resolver.resolve({ authority, candidate: { ...candidate, toolVersion: '2' } }),
      'TOOL_NOT_REGISTERED',
    );
  });

  it.each([
    ['COMMAND effect', { effect: 'COMMAND' }],
    ['different integration set', { integrationSet: identity('other-set', 'f') }],
    ['different registration', { registrationId: 'other-registration' }],
    ['different partition', { partition: { ...partition, tenantId: 'tenant-b' } }],
    ['different tool identity', { toolId: 'other-tool' }],
  ])('fails closed for a registry entry with %s', async (_name, override) => {
    await expectReason(
      harness({
        registered: { ...registeredTool, ...override } as RegisteredReadTool,
      }).resolver.resolve({ authority, candidate }),
      'TOOL_NOT_REGISTERED',
    );
  });

  it.each([
    ['non-object candidate', 'users.search'],
    ['missing arguments', { toolId: 'users.search', toolVersion: '1' }],
    ['array arguments', { arguments: [], toolId: 'users.search', toolVersion: '1' }],
    ['empty tool id', { ...candidate, toolId: '' }],
    ['extra candidate property', { ...candidate, url: 'https://attacker.invalid' }],
  ])('rejects malformed candidate: %s', async (_name, malformed) => {
    await expectReason(
      harness().resolver.resolve({ authority, candidate: malformed }),
      'CANDIDATE_SCHEMA_INVALID',
    );
  });

  it('rejects invalid registered artifact identities and untyped validator failures', async () => {
    await expectReason(
      harness({
        registered: {
          ...registeredTool,
          inputSchema: { ...inputSchema, payloadDigest: 'not-a-digest' },
        },
      }).resolver.resolve({ authority, candidate }),
      'ARTIFACT_INVALID',
    );

    const resolver = new ReadToolCandidateResolver({
      authority: { isCurrent: () => Promise.resolve(true) },
      registry: { resolve: () => Promise.resolve(registeredTool) },
      schemas: { validate: () => Promise.reject(new Error('validator unavailable')) },
    });
    await expectReason(resolver.resolve({ authority, candidate }), 'CANDIDATE_SCHEMA_INVALID');
  });

  it('exposes only the frozen Tool-input reason-code set', () => {
    expect(isToolInputReasonCode('TOOL_NOT_REGISTERED')).toBe(true);
    expect(isToolInputReasonCode('PROVIDER_TIMEOUT')).toBe(false);
  });

  it('preserves an AgentRuntimeError thrown by the schema registry', async () => {
    const resolver = new ReadToolCandidateResolver({
      authority: { isCurrent: () => Promise.resolve(true) },
      registry: { resolve: () => Promise.resolve(registeredTool) },
      schemas: {
        validate: () => Promise.reject(new AgentRuntimeError('TOOL_INPUT_TYPE_INVALID')),
      },
    });
    await expectReason(resolver.resolve({ authority, candidate }), 'TOOL_INPUT_TYPE_INVALID');
  });
});
