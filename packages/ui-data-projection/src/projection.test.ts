import { describe, expect, it } from 'vitest';

import {
  digestJson,
  type ArtifactIdentity,
  type JsonObject,
  type JsonValue,
} from '@a2ui-mesh/contracts';

import {
  AuthorizedUiDataProjectionAssembler,
  UiDataProjectionError,
  type ContentAddressed,
  type UiAssemblySource,
  type UiProjectionContext,
  type UiProjectionPolicy,
} from './projection.js';

const digest = (character: string) => character.repeat(64);
const schema: ArtifactIdentity = { ref: 'urn:test:view-data-schema:1', payloadDigest: digest('1') };
const projection: ArtifactIdentity = {
  ref: 'urn:test:ui-projection:1',
  payloadDigest: digest('2'),
};
const modelPolicy: ArtifactIdentity = {
  ref: 'urn:test:model-policy:1',
  payloadDigest: digest('3'),
};
const clock = { now: () => new Date('2026-08-15T12:00:00.000Z') };

const context: UiProjectionContext = {
  orchestrationState: 'RESULT_READY',
  platformRunId: 'run-1',
  registrationId: 'registration-1',
  scenarioSessionId: 'session-1',
  stateVersion: 3,
  subjectAuthorizationScopePayloadDigest: digest('4'),
};

const policy: UiProjectionPolicy = {
  viewDataSchema: schema,
  outputProjection: projection,
  modelDataPolicy: modelPolicy,
  modelDataPaths: ['/summary/total'],
  collections: [{ collectionId: 'users', rootPath: '/rows', itemKeyPath: '/id' }],
  bindings: [
    { bindingId: 'summary.total', kind: 'root', path: '/summary/total' },
    { bindingId: 'row.name', kind: 'collection', collectionId: 'users', itemPath: '/name' },
  ],
};

const viewData: JsonObject = {
  summary: { total: 2, queryLabel: '启用用户' },
  rows: [
    { id: 'user-1', name: 'Alice', status: 'enabled' },
    { id: 'user-2', name: 'Bob', status: 'enabled' },
  ],
};

async function artifact<Payload extends JsonValue>(
  ref: string,
  payload: Payload,
): Promise<ContentAddressed<Payload>> {
  return { ref, payloadDigest: await digestJson(payload), payload };
}

async function source(overrides: Partial<UiAssemblySource> = {}): Promise<UiAssemblySource> {
  const receipt = await artifact('urn:test:receipt:users', {
    receiptVersion: '1',
    requirementId: 'users.read',
    status: 'success',
  });
  const revisions = await artifact('urn:test:source-revisions:1', {
    manifestVersion: '1',
    entries: [
      {
        requirementId: 'users.read',
        status: 'success',
        readExecutionReceipt: { ref: receipt.ref, payloadDigest: receipt.payloadDigest },
      },
    ],
  });
  const evidence = await artifact('urn:test:assembly-evidence:1', {
    evidenceVersion: '1',
    registrationId: context.registrationId,
    scenarioSessionId: context.scenarioSessionId,
    orchestrationState: context.orchestrationState,
    stateVersion: context.stateVersion,
    platformRunId: context.platformRunId,
    subjectAuthorizationScopePayloadDigest: context.subjectAuthorizationScopePayloadDigest,
    sourceRevisionSet: { ref: revisions.ref, payloadDigest: revisions.payloadDigest },
    projectionRef: projection.ref,
    projectionPayloadDigest: projection.payloadDigest,
    viewDataSchemaPayloadDigest: schema.payloadDigest,
    nodeOutcomes: [
      {
        requirementId: 'users.read',
        importance: 'required',
        status: 'success',
        readExecutionReceipt: { ref: receipt.ref, payloadDigest: receipt.payloadDigest },
      },
    ],
  });
  return {
    assemblyEvidence: evidence,
    expiresAt: '2026-08-15T13:00:00.000Z',
    readReceipts: [receipt],
    sourceRevisionSet: revisions,
    status: 'normal_view_data',
    viewData,
    ...overrides,
  };
}

function assembler(options: { normalize?: boolean; reject?: boolean } = {}) {
  return new AuthorizedUiDataProjectionAssembler(
    {
      validate(actualSchema, input) {
        expect(actualSchema).toEqual(schema);
        if (options.reject) return Promise.reject(new Error('schema rejected'));
        const value = structuredClone(input) as JsonValue;
        if (
          options.normalize &&
          typeof value === 'object' &&
          value !== null &&
          !Array.isArray(value)
        ) {
          delete value['rows'];
        }
        return Promise.resolve(value);
      },
    },
    clock,
  );
}

function first<Value>(values: readonly Value[]): Value {
  const value = values[0];
  if (value === undefined) throw new Error('invalid test fixture');
  return value;
}

const sourceMutationCases: readonly (readonly [
  string,
  { readonly context?: UiProjectionContext; readonly source?: Partial<UiAssemblySource> },
])[] = [
  ['SOURCE_CONTEXT_MISMATCH', { context: { ...context, registrationId: 'other' } }],
  ['SOURCE_STATE_VERSION_MISMATCH', { context: { ...context, stateVersion: 4 } }],
  ['SOURCE_EXPIRED', { source: { expiresAt: '2026-08-15T11:59:59.000Z' } }],
  ['VIEW_DATA_MISSING', { source: { viewData: undefined } }],
];

const invalidBindingCases: readonly (readonly [string, UiProjectionPolicy])[] = [
  [
    'BINDING_PATH_NOT_AUTHORIZED',
    { ...policy, bindings: [{ bindingId: 'bad', kind: 'root', path: '/missing' }] },
  ],
  [
    'COLLECTION_BINDING_UNKNOWN',
    {
      ...policy,
      bindings: [
        {
          bindingId: 'bad',
          kind: 'collection',
          collectionId: 'missing',
          itemPath: '/name',
        },
      ],
    },
  ],
  ['MODEL_DATA_PATH_INVALID', { ...policy, modelDataPaths: ['/private/secret'] }],
  [
    'BINDING_ID_DUPLICATE',
    { ...policy, bindings: [first(policy.bindings), first(policy.bindings)] },
  ],
];

const additionalPolicyCases: readonly (readonly [string, UiProjectionPolicy, JsonValue])[] = [
  [
    'COLLECTION_ID_DUPLICATE',
    {
      ...policy,
      collections: [first(policy.collections), first(policy.collections)],
    },
    viewData,
  ],
  [
    'COLLECTION_ROOT_NOT_ARRAY',
    {
      ...policy,
      collections: [{ collectionId: 'users', rootPath: '/summary', itemKeyPath: '/id' }],
    },
    viewData,
  ],
  ['COLLECTION_ITEM_KEY_INVALID', policy, { ...viewData, rows: [{ name: 'No stable key' }] }],
  ['MODEL_DATA_ROOT_FORBIDDEN', { ...policy, modelDataPaths: [''] }, viewData],
  ['MODEL_DATA_PATH_CONFLICT', { ...policy, modelDataPaths: ['/rows', '/rows/0/name'] }, viewData],
];

describe('AuthorizedUiDataProjectionAssembler', () => {
  it('seals deterministic UI, Binding and independently minimized Model Data evidence', async () => {
    const input = await source();
    const first = await assembler().assemble({ context, policy, source: input });
    const second = await assembler().assemble({ context, policy, source: input });

    expect(first).toEqual(second);
    expect(first.status).toBe('normal_view_data');
    if (first.status !== 'normal_view_data') throw new Error('unexpected fallback');
    expect(first.uiDataProjection.payload['viewData']).toEqual(viewData);
    expect(first.modelDataProjection.payload['data']).toEqual({ summary: { total: 2 } });
    expect(first.modelDataProjection.payload['data']).not.toHaveProperty('rows');
    expect(first.bindingEvidence.payload['bindings']).toEqual([
      { bindingId: 'summary.total', kind: 'root', path: '/summary/total' },
      {
        bindingId: 'row.name',
        collectionId: 'users',
        itemPath: '/name',
        kind: 'collection',
        resolvedItemKeys: ['user-1', 'user-2'],
        rootPath: '/rows',
      },
    ]);
    expect(first.expiresAt).toBe(input.expiresAt);
  });

  it('preserves a closed Assembly fallback without creating ViewData artifacts', async () => {
    const input = await source({ status: 'fixed_error', viewData: undefined });
    const result = await assembler().assemble({ context, policy, source: input });
    expect(result).toEqual({
      assemblyEvidence: {
        ref: input.assemblyEvidence.ref,
        payloadDigest: input.assemblyEvidence.payloadDigest,
      },
      expiresAt: input.expiresAt,
      reasonCode: 'SOURCE_ASSEMBLY_FALLBACK',
      status: 'fixed_error',
    });
  });

  it('accepts optional typed absence when the exact failed receipt remains evidenced', async () => {
    const input = await source();
    const optionalReceipt = await artifact('urn:test:receipt:department', {
      receiptVersion: '1',
      requirementId: 'department.read',
      status: 'timeout',
    });
    const sourceEntries = input.sourceRevisionSet.payload['entries'] as JsonValue[];
    const revisions = await artifact('urn:test:source-revisions:optional', {
      manifestVersion: '1',
      entries: [
        ...sourceEntries,
        {
          requirementId: 'department.read',
          status: 'typed_absence',
          readExecutionReceipt: {
            ref: optionalReceipt.ref,
            payloadDigest: optionalReceipt.payloadDigest,
          },
        },
      ],
    });
    const evidence = await artifact('urn:test:assembly-evidence:optional', {
      ...input.assemblyEvidence.payload,
      sourceRevisionSet: { ref: revisions.ref, payloadDigest: revisions.payloadDigest },
      nodeOutcomes: [
        ...(input.assemblyEvidence.payload['nodeOutcomes'] as JsonValue[]),
        {
          requirementId: 'department.read',
          importance: 'optional',
          status: 'typed_absence',
          readExecutionReceipt: {
            ref: optionalReceipt.ref,
            payloadDigest: optionalReceipt.payloadDigest,
          },
        },
      ],
    });
    const result = await assembler().assemble({
      context,
      policy,
      source: {
        ...input,
        assemblyEvidence: evidence,
        readReceipts: [...input.readReceipts, optionalReceipt],
        sourceRevisionSet: revisions,
      },
    });
    expect(result.status).toBe('normal_view_data');
  });

  it.each(sourceMutationCases)(
    'fails closed with %s for stale or substituted source context',
    async (code, mutation) => {
      const input = await source(mutation.source);
      await expect(
        assembler().assemble({ context: mutation.context ?? context, policy, source: input }),
      ).rejects.toMatchObject({ code });
    },
  );

  it('rejects substituted, duplicate and digest-corrupt receipt evidence', async () => {
    const input = await source();
    const substituted = await artifact('urn:test:receipt:other', { status: 'success' });
    await expect(
      assembler().assemble({ context, policy, source: { ...input, readReceipts: [substituted] } }),
    ).rejects.toMatchObject({ code: 'READ_RECEIPT_MEMBERSHIP_MISMATCH' });
    await expect(
      assembler().assemble({
        context,
        policy,
        source: {
          ...input,
          readReceipts: [first(input.readReceipts), first(input.readReceipts)],
        },
      }),
    ).rejects.toMatchObject({ code: 'READ_RECEIPT_MEMBERSHIP_MISMATCH' });
    await expect(
      assembler().assemble({
        context,
        policy,
        source: {
          ...input,
          readReceipts: [{ ...first(input.readReceipts), payloadDigest: digest('f') }],
        },
      }),
    ).rejects.toThrow();
  });

  it('rejects duplicate receipts even when a forged outcome list repeats the same identity', async () => {
    const input = await source();
    const outcome = first(input.assemblyEvidence.payload['nodeOutcomes'] as JsonValue[]);
    const evidence = await artifact('urn:test:assembly-evidence:duplicate', {
      ...input.assemblyEvidence.payload,
      nodeOutcomes: [outcome, outcome],
    });
    await expect(
      assembler().assemble({
        context,
        policy,
        source: {
          ...input,
          assemblyEvidence: evidence,
          readReceipts: [first(input.readReceipts), first(input.readReceipts)],
        },
      }),
    ).rejects.toMatchObject({ code: 'READ_RECEIPT_DUPLICATE' });
  });

  it('accepts the project-BFF single-outcome evidence branch', async () => {
    const input = await source();
    const payload = structuredClone(input.assemblyEvidence.payload);
    const outcome = first(payload['nodeOutcomes'] as JsonValue[]);
    delete payload['nodeOutcomes'];
    payload['projectBffOutcome'] = outcome;
    const evidence = await artifact('urn:test:assembly-evidence:bff', payload);
    const result = await assembler().assemble({
      context,
      policy,
      source: { ...input, assemblyEvidence: evidence },
    });
    expect(result.status).toBe('normal_view_data');
  });

  it.each(invalidBindingCases)(
    'rejects invalid Binding or Model Data policy with %s',
    async (code, invalidPolicy) => {
      await expect(
        assembler().assemble({ context, policy: invalidPolicy, source: await source() }),
      ).rejects.toMatchObject({ code });
    },
  );

  it('rejects duplicate collection item identities', async () => {
    const input = await source({
      viewData: {
        ...viewData,
        rows: [
          { id: 'same', name: 'Alice', status: 'enabled' },
          { id: 'same', name: 'Bob', status: 'enabled' },
        ],
      },
    });
    await expect(assembler().assemble({ context, policy, source: input })).rejects.toMatchObject({
      code: 'COLLECTION_ITEM_KEY_DUPLICATE',
    });
  });

  it.each(additionalPolicyCases)(
    'fails closed for the additional policy branch %s',
    async (code, invalidPolicy, data) => {
      await expect(
        assembler().assemble({
          context,
          policy: invalidPolicy,
          source: await source({ viewData: data }),
        }),
      ).rejects.toMatchObject({ code });
    },
  );

  it('supports an authorized numeric array pointer and rejects an invalid index', async () => {
    const numericPathPolicy: UiProjectionPolicy = {
      ...policy,
      bindings: [{ bindingId: 'first.name', kind: 'root', path: '/rows/0/name' }],
      modelDataPaths: ['/rows/0/name'],
    };
    const result = await assembler().assemble({
      context,
      policy: numericPathPolicy,
      source: await source(),
    });
    expect(result.status).toBe('normal_view_data');
    await expect(
      assembler().assemble({
        context,
        policy: {
          ...numericPathPolicy,
          bindings: [{ bindingId: 'bad', kind: 'root', path: '/rows/x' }],
        },
        source: await source(),
      }),
    ).rejects.toMatchObject({ code: 'BINDING_PATH_NOT_AUTHORIZED' });
  });

  it('rejects output policy substitution and schema normalization', async () => {
    await expect(
      assembler().assemble({
        context,
        policy: { ...policy, outputProjection: { ...projection, ref: 'urn:test:other' } },
        source: await source(),
      }),
    ).rejects.toMatchObject({ code: 'OUTPUT_PROJECTION_MISMATCH' });
    await expect(
      assembler().assemble({
        context,
        policy: { ...policy, viewDataSchema: { ...schema, payloadDigest: digest('9') } },
        source: await source(),
      }),
    ).rejects.toMatchObject({ code: 'VIEW_DATA_SCHEMA_MISMATCH' });
    await expect(
      assembler({ normalize: true }).assemble({ context, policy, source: await source() }),
    ).rejects.toMatchObject({ code: 'VIEW_DATA_SCHEMA_NORMALIZATION_FORBIDDEN' });
    await expect(
      assembler({ reject: true }).assemble({ context, policy, source: await source() }),
    ).rejects.toThrow('schema rejected');
  });

  it('surfaces stable typed errors', () => {
    expect(new UiDataProjectionError('TEST').name).toBe('UiDataProjectionError');
  });
});
