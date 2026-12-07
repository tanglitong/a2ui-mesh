import { parseJsonObject, type JsonObject } from '@a2ui-mesh/contracts';
import type { GenerativeCatalogAuthority } from '@a2ui-mesh/generative-ui-core';
import { describe, expect, it } from 'vitest';

import {
  ActiveTaskSurfaceCoordinator,
  SafeUiPlanningRuntime,
  applyFormConstraintManifestToCandidate,
} from './ui-planning.js';

describe('trusted project form constraints', () => {
  const manifest = {
    fields: [
      {
        capabilityId: 'ChoicePicker' as const,
        fieldKey: 'spicyLevel',
        formId: 'food-customization',
        rules: { minSelections: 1, required: true },
        valueBindingId: 'draft.spicyLevel',
      },
    ],
    manifestId: 'demo.food-customization',
    manifestVersion: '1' as const,
    submissions: [
      {
        actionDefinitionId: 'quote.refresh',
        allowedCapabilityIds: ['Button'] as const,
        formId: 'food-customization',
      },
    ],
  };

  it('overwrites weakened model metadata using binding and action authority', () => {
    const candidate = applyFormConstraintManifestToCandidate(
      {
        planVersion: '1',
        intent: 'customize',
        rootLocalKey: 'root',
        nodes: [
          {
            localKey: 'taste',
            capabilityId: 'ChoicePicker',
            slotId: 'taste',
            semanticKey: 'provider-copy-can-change',
            props: {
              fieldKey: 'wrong',
              formId: 'wrong',
              minSelections: 0,
              required: false,
              value: { $binding: 'draft.spicyLevel' },
            },
          },
          {
            localKey: 'submit',
            capabilityId: 'Button',
            slotId: 'action',
            semanticKey: 'submit',
            props: { action: { $action: 'quote.refresh' } },
          },
        ],
      },
      manifest,
    );
    expect((candidate['nodes'] as JsonObject[])[0]?.['props']).toMatchObject({
      fieldKey: 'spicyLevel',
      formId: 'food-customization',
      minSelections: 1,
      required: true,
    });
    expect((candidate['nodes'] as JsonObject[])[1]?.['props']).toMatchObject({
      formId: 'food-customization',
    });
  });

  it('fails closed when the model omits a registered field', () => {
    expect(() =>
      applyFormConstraintManifestToCandidate(
        { planVersion: '1', intent: 'bad', rootLocalKey: 'root', nodes: [] },
        manifest,
      ),
    ).toThrow('FORM_CONSTRAINT_FIELD_TARGET_NOT_FOUND');
  });
});

const catalog: GenerativeCatalogAuthority = {
  catalogId: 'urn:test:catalog',
  sourceIdentity: { ref: 'urn:test:catalog-source', payloadDigest: 'a'.repeat(64) },
  capabilities: [
    { capabilityId: 'Card', childMode: 'single' },
    { capabilityId: 'Column', childMode: 'list' },
    { capabilityId: 'DataTable', childMode: 'none' },
    { capabilityId: 'Grid', childMode: 'list' },
    { capabilityId: 'List', childMode: 'list' },
    { capabilityId: 'Metric', childMode: 'none' },
    { capabilityId: 'Text', childMode: 'none' },
  ],
  validateProps(capabilityId, props) {
    if (capabilityId === 'Card' && props['child'] === undefined) throw new Error('invalid');
    if (capabilityId === 'Column' && !Array.isArray(props['children'])) throw new Error('invalid');
    if (capabilityId === 'DataTable' && props['rows'] === undefined) throw new Error('invalid');
    if (
      capabilityId === 'Grid' &&
      (props['children'] === undefined ||
        typeof props['columns'] !== 'number' ||
        !Number.isInteger(props['columns']) ||
        props['columns'] < 1 ||
        props['columns'] > 4)
    ) {
      throw new Error('invalid');
    }
    if (capabilityId === 'List' && props['children'] === undefined) throw new Error('invalid');
    if (capabilityId === 'Metric' && props['value'] === undefined) throw new Error('invalid');
    if (capabilityId === 'Text' && props['text'] === undefined) throw new Error('invalid');
  },
};

const baseCandidate: JsonObject = {
  planVersion: '1',
  intent: 'show result',
  rootLocalKey: 'root-node',
  nodes: [
    {
      localKey: 'root-node',
      capabilityId: 'Column',
      slotId: 'content',
      semanticKey: 'result',
      props: {},
      children: ['title-node'],
    },
    {
      localKey: 'title-node',
      capabilityId: 'Text',
      slotId: 'title',
      semanticKey: 'title',
      props: { text: { $binding: 'title' } },
    },
  ],
};

async function plan(
  candidate: JsonObject,
  presentationMode: 'auto' | 'cards' | 'list' | 'statistics' | 'table' = 'auto',
) {
  return new SafeUiPlanningRuntime(catalog).plan({
    actions: [],
    assistantMessageId: 'assistant-1',
    bindings: [
      { bindingId: 'title', kind: 'root', path: '/title' },
      { bindingId: 'total', kind: 'root', path: '/total' },
      {
        bindingId: 'result.id',
        collectionId: 'business-results',
        itemPath: '/id',
        kind: 'collection',
      },
      { bindingId: 'rows', kind: 'root', path: '/rows' },
    ],
    candidateProducer: { produce: () => Promise.resolve(candidate) },
    catalogPromptProjection: {
      capabilities: [
        { capabilityId: 'Card', childMode: 'single' },
        { capabilityId: 'Column', childMode: 'list' },
        { capabilityId: 'DataTable', childMode: 'none' },
        { capabilityId: 'Grid', childMode: 'list' },
        { capabilityId: 'List', childMode: 'list' },
        { capabilityId: 'Metric', childMode: 'none' },
        { capabilityId: 'Text', childMode: 'none' },
      ],
    },
    collections: [{ collectionId: 'business-results', itemKeyPath: '/id', rootPath: '/rows' }],
    context: {
      orchestrationState: 'RESULTS',
      registrationId: 'demo',
      scenarioSessionId: 'session-1',
      stateVersion: 1,
      subjectAuthorizationScopePayloadDigest: 'b'.repeat(64),
      surfaceEpoch: 1,
      surfaceId: 'surface-1',
      surfaceRevision: 1,
    },
    expiresAt: '2099-01-01T00:00:00.000Z',
    fallback: { mode: 'text_fallback', text: '界面生成失败，请重试。' },
    historyEvidence: { ref: 'urn:test:history', payloadDigest: 'c'.repeat(64) },
    isContextCurrent: () => Promise.resolve(true),
    platformRunId: 'run-1',
    presentationMode,
    signal: new AbortController().signal,
    toolEvidence: [{ ref: 'urn:test:receipt', payloadDigest: 'd'.repeat(64) }],
    uiData: { rows: [{ id: '1' }], title: '找到 3 条结果', total: 3 },
    uiDataSchema: { type: 'object', required: ['rows', 'title', 'total'] },
  });
}

describe('Safe UI Planning runtime', () => {
  it('publishes only a fully validated cumulative checkpoint', async () => {
    const publication = await plan(baseCandidate);
    expect(publication.mode).toBe('generated');
    expect(
      publication.checkpoint?.operations.map((operation) => Object.keys(operation)[1]),
    ).toEqual(['createSurface', 'updateComponents', 'updateDataModel']);
  });

  it('rejects an unknown capability and emits an explicit safe fallback', async () => {
    const nodes = baseCandidate['nodes'];
    if (!Array.isArray(nodes) || typeof nodes[1] !== 'object' || nodes[1] === null) {
      throw new Error('TEST_FIXTURE_INVALID');
    }
    const invalid: JsonObject = {
      ...baseCandidate,
      nodes: [
        nodes[0] ?? null,
        { ...parseJsonObject(nodes[1]), capabilityId: 'UnsafeNativeWidget' },
      ],
    };
    const publication = await plan(invalid);
    expect(publication.mode).toBe('text_fallback');
    expect(publication.checkpoint).toBeUndefined();
    expect(publication.text).toContain('生成失败');
  });

  const presentationCases: ['cards' | 'list' | 'table', JsonObject][] = [
    [
      'table',
      {
        planVersion: '1',
        intent: 'table',
        rootLocalKey: 'table',
        nodes: [
          {
            localKey: 'table',
            capabilityId: 'DataTable',
            slotId: 'results',
            semanticKey: 'table',
            props: {
              ariaLabel: '结果',
              columns: [{ key: 'id', label: 'ID' }],
              rowKey: 'id',
              rows: { $binding: 'rows' },
            },
          },
        ],
      },
    ],
    [
      'cards',
      {
        planVersion: '1',
        intent: 'cards',
        rootLocalKey: 'grid',
        nodes: [
          {
            localKey: 'grid',
            capabilityId: 'Grid',
            slotId: 'results',
            semanticKey: 'grid',
            props: { columns: 2 },
            repeat: { collectionId: 'business-results', templateLocalKey: 'card' },
          },
          {
            localKey: 'card',
            capabilityId: 'Card',
            slotId: 'result',
            semanticKey: 'card',
            props: {},
            children: ['card-text'],
          },
          {
            localKey: 'card-text',
            capabilityId: 'Text',
            slotId: 'content',
            semanticKey: 'id',
            props: { text: { $binding: 'result.id' } },
          },
        ],
      },
    ],
    [
      'list',
      {
        planVersion: '1',
        intent: 'list',
        rootLocalKey: 'list',
        nodes: [
          {
            localKey: 'list',
            capabilityId: 'List',
            slotId: 'results',
            semanticKey: 'list',
            props: {},
            repeat: { collectionId: 'business-results', templateLocalKey: 'list-text' },
          },
          {
            localKey: 'list-text',
            capabilityId: 'Text',
            slotId: 'result',
            semanticKey: 'id',
            props: { text: { $binding: 'result.id' } },
          },
        ],
      },
    ],
  ];

  it.each(presentationCases)(
    'enforces and accepts the %s presentation shape',
    async (mode, candidate) => {
      expect((await plan(candidate, mode)).mode).toBe('generated');
    },
  );

  it('normalizes only a redundant repeat-template child pointer', async () => {
    const candidate: JsonObject = {
      planVersion: '1',
      intent: 'ambiguous cards',
      rootLocalKey: 'grid',
      nodes: [
        {
          localKey: 'grid',
          capabilityId: 'Grid',
          slotId: 'results',
          semanticKey: 'grid',
          props: { columns: 2 },
          children: ['card'],
          repeat: { collectionId: 'business-results', templateLocalKey: 'card' },
        },
        {
          localKey: 'card',
          capabilityId: 'Card',
          slotId: 'result',
          semanticKey: 'card',
          props: {},
          children: ['text'],
        },
        {
          localKey: 'text',
          capabilityId: 'Text',
          slotId: 'content',
          semanticKey: 'id',
          props: { text: { $binding: 'result.id' } },
        },
      ],
    };
    expect((await plan(candidate, 'cards')).mode).toBe('generated');

    const ambiguous = structuredClone(candidate);
    const nodes = ambiguous['nodes'];
    if (
      !Array.isArray(nodes) ||
      nodes[0] === null ||
      typeof nodes[0] !== 'object' ||
      Array.isArray(nodes[0])
    ) {
      throw new Error('TEST_FIXTURE_INVALID');
    }
    nodes[0]['children'] = ['text'];
    const publication = await plan(ambiguous, 'cards');
    expect(publication.mode).toBe('generated');
  });

  it('drops a disconnected Provider draft but preserves fail-closed graph errors', async () => {
    const validWithDraft: JsonObject = {
      planVersion: '1',
      intent: 'quote',
      rootLocalKey: 'card',
      nodes: [
        {
          localKey: 'card',
          capabilityId: 'Card',
          slotId: 'result',
          semanticKey: 'quote-card',
          props: {},
          children: ['content'],
        },
        {
          localKey: 'content',
          capabilityId: 'Text',
          slotId: 'content',
          semanticKey: 'quote-title',
          props: { text: '报价已更新' },
        },
        {
          localKey: 'unused-alternative',
          capabilityId: 'Text',
          slotId: 'content',
          semanticKey: 'unused',
          props: { text: '不会发布的备用草稿' },
        },
      ],
    };
    expect((await plan(validWithDraft)).mode).toBe('generated');

    const duplicate = structuredClone(validWithDraft);
    const duplicateNodes = duplicate['nodes'];
    if (!Array.isArray(duplicateNodes) || duplicateNodes[2] === null) {
      throw new Error('TEST_FIXTURE_INVALID');
    }
    (duplicateNodes[2] as JsonObject)['localKey'] = 'content';
    const duplicateResult = await plan(duplicate);
    expect(duplicateResult.mode).toBe('text_fallback');
    expect(duplicateResult.evidence.payload['failureCodes']).toContain('PLAN_LOCAL_KEY_DUPLICATE');

    const dangling = structuredClone(validWithDraft);
    const danglingNodes = dangling['nodes'];
    if (!Array.isArray(danglingNodes) || danglingNodes[0] === null) {
      throw new Error('TEST_FIXTURE_INVALID');
    }
    (danglingNodes[0] as JsonObject)['children'] = ['missing'];
    const danglingResult = await plan(dangling);
    expect(danglingResult.mode).toBe('text_fallback');
    expect(danglingResult.evidence.payload['failureCodes']).toContain('PLAN_CHILD_DANGLING');
  });

  it('expands a rich Card shorthand through one deterministic Column', async () => {
    const publication = await plan({
      planVersion: '1',
      intent: 'rich card',
      rootLocalKey: 'card',
      nodes: [
        {
          localKey: 'card',
          capabilityId: 'Card',
          slotId: 'result',
          semanticKey: 'result-card',
          props: {},
          children: ['title', 'summary'],
        },
        {
          localKey: 'title',
          capabilityId: 'Text',
          slotId: 'title',
          semanticKey: 'title',
          props: { text: { $binding: 'title' } },
        },
        {
          localKey: 'summary',
          capabilityId: 'Text',
          slotId: 'summary',
          semanticKey: 'summary',
          props: { text: '可审计摘要' },
        },
      ],
    });
    expect(publication.mode).toBe('generated');
    expect(JSON.stringify(publication.checkpoint)).toContain('Column');
  });

  it('canonicalizes only an equivalent bounded Grid column string', async () => {
    const candidate: JsonObject = {
      planVersion: '1',
      intent: 'cards',
      rootLocalKey: 'grid',
      nodes: [
        {
          localKey: 'grid',
          capabilityId: 'Grid',
          slotId: 'results',
          semanticKey: 'grid',
          props: { columns: '3' },
          repeat: { collectionId: 'business-results', templateLocalKey: 'card' },
        },
        {
          localKey: 'card',
          capabilityId: 'Card',
          slotId: 'result',
          semanticKey: 'card',
          props: {},
          children: ['text'],
        },
        {
          localKey: 'text',
          capabilityId: 'Text',
          slotId: 'content',
          semanticKey: 'id',
          props: { text: { $binding: 'result.id' } },
        },
      ],
    };
    expect((await plan(candidate, 'cards')).mode).toBe('generated');

    const outOfRange = structuredClone(candidate);
    const nodes = outOfRange['nodes'];
    if (
      !Array.isArray(nodes) ||
      nodes[0] === null ||
      typeof nodes[0] !== 'object' ||
      Array.isArray(nodes[0]) ||
      nodes[0]['props'] === null ||
      typeof nodes[0]['props'] !== 'object' ||
      Array.isArray(nodes[0]['props'])
    ) {
      throw new Error('TEST_FIXTURE_INVALID');
    }
    nodes[0]['props']['columns'] = '5';
    const rejected = await plan(outOfRange, 'cards');
    expect(rejected.mode).toBe('text_fallback');
    expect(rejected.evidence.payload['failureCodes']).toContain('CATALOG_PROPS_INVALID');
  });

  it('rejects stringified references and unbound table rows', async () => {
    const stringifiedCard: JsonObject = {
      planVersion: '1',
      intent: 'stringified cards',
      rootLocalKey: 'grid',
      nodes: [
        {
          localKey: 'grid',
          capabilityId: 'Grid',
          slotId: 'results',
          semanticKey: 'grid',
          props: { columns: 2 },
          repeat: { collectionId: 'business-results', templateLocalKey: 'card' },
        },
        {
          localKey: 'card',
          capabilityId: 'Card',
          slotId: 'result',
          semanticKey: 'card',
          props: {},
          children: ['text'],
        },
        {
          localKey: 'text',
          capabilityId: 'Text',
          slotId: 'content',
          semanticKey: 'id',
          props: { text: '{$binding:result.id}' },
        },
      ],
    };
    const stringified = await plan(stringifiedCard, 'cards');
    expect(stringified.mode).toBe('text_fallback');
    expect(stringified.evidence.payload['failureCodes']).toContain(
      'PLAN_REFERENCE_STRING_FORBIDDEN',
    );

    const literalTable = await plan(
      {
        planVersion: '1',
        intent: 'literal table',
        rootLocalKey: 'table',
        nodes: [
          {
            localKey: 'table',
            capabilityId: 'DataTable',
            slotId: 'results',
            semanticKey: 'table',
            props: { columns: [{ key: 'id', label: 'ID' }], rowKey: 'id', rows: [] },
          },
        ],
      },
      'table',
    );
    expect(literalTable.mode).toBe('text_fallback');
    expect(literalTable.evidence.payload['failureCodes']).toContain(
      'PRESENTATION_TABLE_BINDING_REQUIRED',
    );
  });

  it('requires statistics to bind an authoritative total or aggregation', async () => {
    const metricCandidate: JsonObject = {
      planVersion: '1',
      intent: 'statistics',
      rootLocalKey: 'metric',
      nodes: [
        {
          localKey: 'metric',
          capabilityId: 'Metric',
          slotId: 'summary',
          semanticKey: 'total',
          props: { label: '总数', value: 'total' },
        },
      ],
    };
    const rejected = await plan(metricCandidate, 'statistics');
    expect(rejected.mode).toBe('text_fallback');
    expect(rejected.evidence.payload['failureCodes']).toEqual([
      'PRESENTATION_STATISTICS_BINDING_REQUIRED',
      'PRESENTATION_STATISTICS_BINDING_REQUIRED',
    ]);

    const accepted = await plan(
      {
        ...metricCandidate,
        nodes: [
          {
            ...parseJsonObject((metricCandidate['nodes'] as JsonObject[])[0]),
            props: { label: '总数', value: { $binding: 'total' } },
          },
        ],
      },
      'statistics',
    );
    expect(accepted.mode).toBe('generated');
  });

  it('keeps only the current task interactive', async () => {
    const coordinator = new ActiveTaskSurfaceCoordinator();
    const first = await plan(baseCandidate);
    const second = await plan({ ...baseCandidate, intent: 'another task' });
    coordinator.commit('task-1', first);
    coordinator.commit('task-2', second);
    expect(coordinator.snapshot().map(({ taskId, interactive }) => [taskId, interactive])).toEqual([
      ['task-1', false],
      ['task-2', true],
    ]);
  });
});
