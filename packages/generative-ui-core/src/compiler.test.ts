import { describe, expect, it } from 'vitest';

import dynamicV2Fixtures from '../../../docs/contracts/dynamic-v2/dynamic-v2-provider.fixtures.json' with { type: 'json' };

import {
  contentAddressJson,
  G3_RESOURCE_BUDGET,
  GenerativeUiCompiler,
  InMemoryGenerativeArtifactResolver,
  parseGenerativeUiPlanCandidate,
  type ContentAddressedJson,
  type GenerativeCatalogAuthority,
  type GenerativeCompileContext,
  type NormalizeGenerativeUiRequest,
} from './index.js';

import { validateWireCheckpoint, type JsonObject, type JsonValue } from '@a2ui-mesh/contracts';

describe('Dynamic V2 provider plan contract equivalence', () => {
  for (const testCase of dynamicV2Fixtures.cases.filter(
    ({ definition }) => definition === 'GenerativeUiPlanCandidate',
  )) {
    it(testCase.caseId, () => {
      if (testCase.expectedValid) {
        expect(() => parseGenerativeUiPlanCandidate(testCase.value)).not.toThrow();
      } else {
        expect(() => parseGenerativeUiPlanCandidate(testCase.value)).toThrow();
      }
    });
  }
});

const catalogSource = {
  ref: 'urn:test:catalog-source:g3:1',
  payloadDigest: 'a'.repeat(64),
};

const catalogDefinitions = {
  Button: { childMode: 'single', allowed: ['action', 'child', 'variant'], required: ['child'] },
  Column: { childMode: 'list', allowed: ['align', 'children', 'justify'], required: ['children'] },
  DataTable: {
    childMode: 'none',
    allowed: ['ariaLabel', 'columns', 'rowKey', 'rows', 'size'],
    required: ['ariaLabel', 'columns', 'rowKey', 'rows'],
  },
  List: { childMode: 'list', allowed: ['children', 'direction'], required: ['children'] },
  Metric: { childMode: 'none', allowed: ['label', 'value'], required: ['label', 'value'] },
  Row: { childMode: 'list', allowed: ['children'], required: ['children'] },
  Text: { childMode: 'none', allowed: ['text', 'variant'], required: ['text'] },
} as const;

function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const catalog: GenerativeCatalogAuthority = {
  catalogId: 'urn:test:catalog:g3:1',
  sourceIdentity: catalogSource,
  capabilities: Object.entries(catalogDefinitions).map(([capabilityId, definition]) => ({
    capabilityId,
    childMode: definition.childMode,
  })),
  validateProps(capabilityId, props) {
    const definition = catalogDefinitions[capabilityId as keyof typeof catalogDefinitions];
    if (definition === undefined) throw new Error('unknown capability');
    if (Object.keys(props).some((key) => !definition.allowed.includes(key as never))) {
      throw new Error('unknown prop');
    }
    if (definition.required.some((key) => props[key] === undefined)) {
      throw new Error('missing prop');
    }
    if (capabilityId === 'DataTable' && typeof props['ariaLabel'] !== 'string') {
      throw new Error('a11y label missing');
    }
    if (capabilityId === 'Button') {
      const action = props['action'];
      if (action !== undefined && (!isObject(action) || !isObject(action['event']))) {
        throw new Error('action invalid');
      }
    }
  },
};

const context: GenerativeCompileContext = {
  orchestrationState: 'SEARCH_READY',
  registrationId: 'registration-search',
  scenarioSessionId: 'session-search',
  stateVersion: 3,
  subjectAuthorizationScopePayloadDigest: 'b'.repeat(64),
  surfaceEpoch: 2,
  surfaceId: 'surface-search',
  surfaceRevision: 5,
};

const baseCandidate = {
  planVersion: '1',
  intent: 'Show enabled users as a summary, repeated list and table.',
  rootLocalKey: 'root',
  nodes: [
    {
      localKey: 'root',
      capabilityId: 'Column',
      slotId: 'root',
      semanticKey: 'search-results',
      props: { align: 'stretch' },
      children: ['title', 'metric', 'list', 'table', 'refresh'],
    },
    {
      localKey: 'title',
      capabilityId: 'Text',
      slotId: 'heading',
      semanticKey: 'result-title',
      props: { text: { $binding: 'title' }, variant: 'h3' },
    },
    {
      localKey: 'metric',
      capabilityId: 'Metric',
      slotId: 'summary',
      semanticKey: 'total-count',
      props: { label: 'Total', value: { $binding: 'total' } },
    },
    {
      localKey: 'list',
      capabilityId: 'List',
      slotId: 'primary-results',
      semanticKey: 'user-list',
      props: { direction: 'vertical' },
      repeat: { collectionId: 'users', templateLocalKey: 'row' },
    },
    {
      localKey: 'row',
      capabilityId: 'Row',
      slotId: 'item',
      semanticKey: 'user-row',
      props: {},
      children: ['user-name'],
    },
    {
      localKey: 'user-name',
      capabilityId: 'Text',
      slotId: 'primary',
      semanticKey: 'user-name',
      props: { text: { $binding: 'userName' } },
    },
    {
      localKey: 'table',
      capabilityId: 'DataTable',
      slotId: 'secondary-results',
      semanticKey: 'user-table',
      props: {
        ariaLabel: 'Enabled users',
        columns: [{ key: 'name', label: 'Name' }],
        rowKey: 'id',
        rows: { $binding: 'rows' },
      },
    },
    {
      localKey: 'refresh',
      capabilityId: 'Button',
      slotId: 'actions',
      semanticKey: 'refresh-results',
      props: { action: { $action: 'search.refresh' }, variant: 'primary' },
      children: ['refresh-label'],
    },
    {
      localKey: 'refresh-label',
      capabilityId: 'Text',
      slotId: 'label',
      semanticKey: 'refresh-label',
      props: { text: 'Refresh' },
    },
  ],
};

interface Harness {
  readonly actionManifest: ContentAddressedJson;
  readonly bindingEvidence: ContentAddressedJson;
  readonly candidate: ContentAddressedJson;
  readonly compiler: GenerativeUiCompiler;
  readonly request: NormalizeGenerativeUiRequest;
  readonly resolver: InMemoryGenerativeArtifactResolver;
  readonly uiDataProjection: ContentAddressedJson;
}

async function harness(
  options: {
    candidate?: unknown;
    context?: GenerativeCompileContext;
    expiresAt?: string;
    rows?: JsonValue[];
    actionEffect?: string;
  } = {},
): Promise<Harness> {
  const compileContext = options.context ?? context;
  const resolver = new InMemoryGenerativeArtifactResolver();
  const uiDataProjection = await contentAddressJson('urn:test:ui-data:1', {
    projectionVersion: '1',
    registrationId: compileContext.registrationId,
    scenarioSessionId: compileContext.scenarioSessionId,
    orchestrationState: compileContext.orchestrationState,
    stateVersion: compileContext.stateVersion,
    subjectAuthorizationScopePayloadDigest: compileContext.subjectAuthorizationScopePayloadDigest,
    expiresAt: options.expiresAt ?? '2026-08-15T15:00:00Z',
    viewData: {
      title: 'Enabled users',
      summary: { total: 2 },
      draft: { query: 'enabled = true' },
      rows: options.rows ?? [
        { id: 'user-1', name: 'Alice' },
        { id: 'user-2', name: 'Bob' },
      ],
    },
  });
  const bindingEvidence = await contentAddressJson('urn:test:binding-evidence:1', {
    bindingEvidenceVersion: '1',
    uiDataProjection: {
      ref: uiDataProjection.ref,
      payloadDigest: uiDataProjection.payloadDigest,
    },
    bindings: [
      { bindingId: 'filter', kind: 'root', path: '/draft/query' },
      { bindingId: 'rows', kind: 'root', path: '/rows' },
      { bindingId: 'title', kind: 'root', path: '/title' },
      { bindingId: 'total', kind: 'root', path: '/summary/total' },
      { bindingId: 'userName', kind: 'collection', collectionId: 'users', itemPath: '/name' },
    ],
    collections: [{ collectionId: 'users', itemKeyPath: '/id', rootPath: '/rows' }],
  });
  const actionManifest = await contentAddressJson('urn:test:action-manifest:1', {
    actionManifestVersion: '1',
    registrationId: compileContext.registrationId,
    scenarioSessionId: compileContext.scenarioSessionId,
    orchestrationState: compileContext.orchestrationState,
    stateVersion: compileContext.stateVersion,
    actions: [
      {
        actionDefinitionId: 'search.refresh',
        effect: options.actionEffect ?? 'READ',
        executionBoundary: 'STANDARD',
        eventName: 'search.refresh',
        allowedCapabilityIds: ['Button'],
        contextBindings: { query: 'filter' },
      },
    ],
  });
  const candidate = await contentAddressJson(
    'urn:test:plan-candidate:1',
    options.candidate ?? baseCandidate,
  );
  for (const artifact of [uiDataProjection, bindingEvidence, actionManifest, candidate]) {
    resolver.add(artifact);
  }
  const compiler = new GenerativeUiCompiler(resolver, catalog, {
    clock: { now: () => new Date('2026-08-15T14:00:00Z') },
  });
  return {
    actionManifest,
    bindingEvidence,
    candidate,
    compiler,
    resolver,
    uiDataProjection,
    request: {
      actionManifest,
      bindingEvidence,
      candidate,
      context: compileContext,
      uiDataProjection,
    },
  };
}

async function expectCode(promise: Promise<unknown>, code: string): Promise<void> {
  await expect(promise).rejects.toMatchObject({ code });
}

function cloneCandidate(transform: (candidate: JsonObject) => void): JsonObject {
  const candidate = structuredClone(baseCandidate) as unknown as JsonObject;
  transform(candidate);
  return candidate;
}

function nodes(candidate: JsonObject): JsonObject[] {
  return candidate['nodes'] as JsonObject[];
}

function nodeAt(candidate: JsonObject, index: number): JsonObject {
  const node = nodes(candidate)[index];
  if (node === undefined) throw new Error(`Test candidate node ${index} is missing`);
  return node;
}

describe('GenerativeUiPlan validation normalization and compilation', () => {
  it('produces a complete deterministic v0.9 Checkpoint with stable IDs and injected authority', async () => {
    const test = await harness();
    const first = await test.compiler.normalize(test.request);
    const second = await test.compiler.normalize(test.request);
    expect(second).toEqual(first);
    const compiled = await test.compiler.compile(first);
    await expect(validateWireCheckpoint(compiled.checkpoint)).resolves.toEqual(compiled.checkpoint);
    expect(compiled.checkpoint.operations).toHaveLength(3);
    expect(compiled.checkpoint.operations[0]).toMatchObject({
      version: 'v0.9',
      createSurface: { catalogId: catalog.catalogId, sendDataModel: false },
    });
    const update = compiled.checkpoint.operations[1];
    if (update === undefined || !('updateComponents' in update)) {
      throw new Error('Expected cumulative updateComponents operation');
    }
    expect(update.updateComponents.components).toHaveLength(9);
    expect(update.updateComponents.components[0]?.id).toBe('root');
    expect(JSON.stringify(update)).not.toContain('localKey');
    expect(JSON.stringify(update)).not.toContain('$binding');
    expect(JSON.stringify(update)).not.toContain('$action');
    expect(JSON.stringify(update)).toContain('search.refresh');
    expect(JSON.stringify(update)).toContain('"path":"name"');
    expect(JSON.stringify(update)).not.toContain('"path":"/name"');
  });

  it('keeps component IDs and output stable when the candidate node array is reordered', async () => {
    const first = await harness();
    const firstResult = await first.compiler.compile(await first.compiler.normalize(first.request));
    const candidate = cloneCandidate((value) => {
      value['nodes'] = [...nodes(value)].reverse();
    });
    const second = await harness({ candidate });
    const secondResult = await second.compiler.compile(
      await second.compiler.normalize(second.request),
    );
    expect(secondResult.checkpoint.checkpointDigest).toBe(firstResult.checkpoint.checkpointDigest);
    expect(secondResult.checkpoint.operations).toEqual(firstResult.checkpoint.operations);
  });

  it('rejects substituted projection, binding and compile-input evidence', async () => {
    const test = await harness();
    await expectCode(
      test.compiler.normalize({
        ...test.request,
        context: { ...context, registrationId: 'other-registration' },
      }),
      'UI_DATA_CONTEXT_MISMATCH',
    );
    const otherProjection = await contentAddressJson('urn:test:ui-data:other', {
      different: true,
    });
    const wrongBinding = await contentAddressJson('urn:test:binding:wrong', {
      ...(test.bindingEvidence.payload as JsonObject),
      uiDataProjection: {
        ref: otherProjection.ref,
        payloadDigest: otherProjection.payloadDigest,
      },
    });
    test.resolver.add(wrongBinding);
    await expectCode(
      test.compiler.normalize({ ...test.request, bindingEvidence: wrongBinding }),
      'BINDING_PROJECTION_MISMATCH',
    );
    const valid = await test.compiler.normalize(test.request);
    await expectCode(
      test.compiler.compile(
        await contentAddressJson(valid.ref, {
          ...valid.payload,
          rootComponentId: 'cmp-substituted',
        }),
      ),
      'VALIDATED_COMPILE_INPUT_SUBSTITUTED',
    );
  });

  it('rejects expired or cross-state UI Data and Action manifests', async () => {
    const expired = await harness({ expiresAt: '2026-08-15T13:59:59Z' });
    await expectCode(expired.compiler.normalize(expired.request), 'UI_DATA_EXPIRED');
    const crossState = await harness();
    const manifest = await contentAddressJson('urn:test:action:cross-state', {
      ...(crossState.actionManifest.payload as JsonObject),
      stateVersion: 99,
    });
    crossState.resolver.add(manifest);
    await expectCode(
      crossState.compiler.normalize({ ...crossState.request, actionManifest: manifest }),
      'ACTION_MANIFEST_CONTEXT_MISMATCH',
    );
    const command = await harness({ actionEffect: 'COMMAND' });
    await expectCode(command.compiler.normalize(command.request), 'ACTION_EFFECT_NOT_AUTHORIZED');
  });

  it.each([
    [
      'unknown Binding',
      (candidate: JsonObject) => {
        nodeAt(candidate, 1)['props'] = { text: { $binding: 'missing' } };
      },
      'PLAN_BINDING_UNKNOWN',
    ],
    [
      'wrong collection scope',
      (candidate: JsonObject) => {
        nodeAt(candidate, 1)['props'] = { text: { $binding: 'userName' } };
      },
      'PLAN_COLLECTION_SCOPE_MISMATCH',
    ],
    [
      'unknown Action',
      (candidate: JsonObject) => {
        nodeAt(candidate, 7)['props'] = { action: { $action: 'missing' } };
      },
      'PLAN_ACTION_UNKNOWN',
    ],
    [
      'invalid Action placement',
      (candidate: JsonObject) => {
        nodeAt(candidate, 1)['props'] = { text: { $action: 'search.refresh' } };
      },
      'PLAN_ACTION_PLACEMENT_INVALID',
    ],
    [
      'unknown reference kind',
      (candidate: JsonObject) => {
        nodeAt(candidate, 1)['props'] = { text: { $tool: 'invented' } };
      },
      'PLAN_REFERENCE_KIND_UNKNOWN',
    ],
    [
      'native prop leakage',
      (candidate: JsonObject) => {
        nodeAt(candidate, 6)['props'] = {
          ...(nodeAt(candidate, 6)['props'] as JsonObject),
          pagination: true,
        };
      },
      'CATALOG_PROPS_INVALID',
    ],
    [
      'missing a11y label',
      (candidate: JsonObject) => {
        const props = nodeAt(candidate, 6)['props'] as JsonObject;
        delete props['ariaLabel'];
      },
      'CATALOG_PROPS_INVALID',
    ],
  ] as const)('fails closed for %s', async (_name, mutate, code) => {
    const test = await harness({ candidate: cloneCandidate(mutate) });
    await expectCode(test.compiler.normalize(test.request), code);
  });

  it.each([
    [
      'duplicate local key',
      (candidate: JsonObject) => {
        nodeAt(candidate, 1)['localKey'] = 'root';
      },
      'PLAN_LOCAL_KEY_DUPLICATE',
    ],
    [
      'missing root',
      (candidate: JsonObject) => {
        candidate['rootLocalKey'] = 'missing';
      },
      'PLAN_ROOT_MISSING',
    ],
    [
      'dangling child',
      (candidate: JsonObject) => {
        nodeAt(candidate, 0)['children'] = ['missing'];
      },
      'PLAN_CHILD_DANGLING',
    ],
    [
      'multiple parents',
      (candidate: JsonObject) => {
        nodeAt(candidate, 4)['children'] = ['user-name', 'title'];
      },
      'PLAN_CHILD_MULTIPLE_PARENTS',
    ],
    [
      'cycle',
      (candidate: JsonObject) => {
        nodeAt(candidate, 4)['children'] = ['user-name', 'root'];
      },
      'PLAN_ROOT_HAS_PARENT',
    ],
    [
      'unreachable node',
      (candidate: JsonObject) => {
        (nodeAt(candidate, 0)['children'] as JsonValue[]).pop();
      },
      'PLAN_GRAPH_UNREACHABLE',
    ],
    [
      'authority field',
      (candidate: JsonObject) => {
        nodeAt(candidate, 1)['props'] = { id: 'model-picked', text: 'unsafe' };
      },
      'PLAN_AUTHORITY_FIELD_FORBIDDEN',
    ],
    [
      'unknown capability',
      (candidate: JsonObject) => {
        nodeAt(candidate, 1)['capabilityId'] = 'Html';
      },
      'CATALOG_CAPABILITY_NOT_AUTHORIZED',
    ],
    [
      'stable ID collision',
      (candidate: JsonObject) => {
        const title = nodeAt(candidate, 1);
        const metric = nodeAt(candidate, 2);
        metric['capabilityId'] = 'Text';
        metric['slotId'] = title['slotId'] as string;
        metric['semanticKey'] = title['semanticKey'] as string;
        metric['props'] = { text: 'Duplicate identity' };
      },
      'PLAN_STABLE_ID_COLLISION',
    ],
    [
      'ambiguous structure',
      (candidate: JsonObject) => {
        nodeAt(candidate, 3)['children'] = ['row'];
      },
      'PLAN_STRUCTURE_AMBIGUOUS',
    ],
    [
      'children on leaf',
      (candidate: JsonObject) => {
        nodeAt(candidate, 1)['children'] = ['metric'];
      },
      'PLAN_CHILDREN_NOT_ALLOWED',
    ],
    [
      'single child missing',
      (candidate: JsonObject) => {
        delete nodeAt(candidate, 7)['children'];
      },
      'PLAN_SINGLE_CHILD_REQUIRED',
    ],
    [
      'list children missing',
      (candidate: JsonObject) => {
        delete nodeAt(candidate, 0)['children'];
      },
      'PLAN_CHILD_LIST_REQUIRED',
    ],
    [
      'unknown collection',
      (candidate: JsonObject) => {
        (nodeAt(candidate, 3)['repeat'] as JsonObject)['collectionId'] = 'missing';
      },
      'PLAN_COLLECTION_UNKNOWN',
    ],
  ] as const)('rejects graph error: %s', async (_name, mutate, code) => {
    const test = await harness({ candidate: cloneCandidate(mutate) });
    await expectCode(test.compiler.normalize(test.request), code);
  });

  it('enforces node, depth, repeat, text, Binding and Action budgets', async () => {
    const test = await harness();
    for (const [field, limit, code] of [
      ['maxNodes', 2, 'PLAN_NODE_BUDGET_EXCEEDED'],
      ['maxPlanBytes', 20, 'PLAN_BYTE_BUDGET_EXCEEDED'],
      ['maxTextBytes', 10, 'PLAN_TEXT_BUDGET_EXCEEDED'],
      ['maxRepeatedItems', 1, 'PLAN_REPEAT_BUDGET_EXCEEDED'],
      ['maxDepth', 2, 'PLAN_DEPTH_BUDGET_EXCEEDED'],
      ['maxBindings', 0, 'PLAN_BINDING_BUDGET_EXCEEDED'],
      ['maxActions', 0, 'PLAN_ACTION_BUDGET_EXCEEDED'],
    ] as const) {
      const compiler = new GenerativeUiCompiler(test.resolver, catalog, {
        clock: { now: () => new Date('2026-08-15T14:00:00Z') },
        budget: { ...G3_RESOURCE_BUDGET, [field]: limit },
      });
      await expectCode(compiler.normalize(test.request), code);
    }
  });

  it('fails closed for invalid candidate shapes and corrupt content-addressed artifacts', async () => {
    const invalid = await harness({ candidate: { planVersion: '1', intent: 'x' } });
    await expectCode(invalid.compiler.normalize(invalid.request), 'PLAN_SHAPE_INVALID');
    const test = await harness();
    const corrupt = {
      ...test.candidate,
      payload: { ...(test.candidate.payload as JsonObject), intent: 'changed after digest' },
    };
    test.resolver.add(corrupt);
    await expectCode(
      test.compiler.normalize({ ...test.request, candidate: corrupt }),
      'PLAN_ARTIFACT_INVALID',
    );
    await expectCode(test.compiler.compile({ invalid: true }), 'VALIDATED_COMPILE_INPUT_INVALID');
  });
});
