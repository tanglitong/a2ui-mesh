import { readFile } from 'node:fs/promises';

import { describe, expect, it } from 'vitest';

import {
  ContractValidationError,
  digestCheckpointOperations,
  mapActionFailureFromContract,
  parseActionErrorMappingContract,
  parseA2uiServerMessage,
  parseClientActionMessage,
  parseJsonValue,
  parseMockActionIngressSidecar,
  parseFormConstraintManifest,
  parseWireAgUiRun,
  parseWireCheckpoint,
  parseWireComponent,
  validateWireCheckpoint,
  validateComponentGraph,
  validatePortableFormMetadata,
  validateRendererFormField,
  type A2uiActivitySnapshotEvent,
  type JsonValue,
} from './index.js';
import {
  loadAndParseArtifact,
  loadContentAddressedArtifact,
  parseAgUiRunFixturePayload,
  parseCatalogDefinition,
  parseExpectedActionFixturePayload,
  parseFixedFallbackFixturePayload,
  parseFixedRecipeFixturePayload,
  parseMockExecutionAuthorityPayload,
  parseViewDataFixturePayload,
  parseWireCaseEvidence,
} from './tooling.js';

describe('portable form validation metadata', () => {
  it('keeps renderer validation deterministic across every portable field kind', () => {
    expect(
      validateRendererFormField({
        fieldKey: 'spicyLevel',
        formId: 'food',
        kind: 'choice',
        label: '辣度',
        maxSelections: 1,
        required: true,
        value: [],
      }),
    ).toEqual(['请选择辣度']);
    expect(
      validateRendererFormField({
        fieldKey: 'terms',
        formId: 'profile',
        kind: 'boolean',
        label: '条款',
        required: true,
        value: false,
      }),
    ).toEqual(['请确认条款']);
    expect(
      validateRendererFormField({
        fieldKey: 'quantity',
        formId: 'food',
        kind: 'number',
        label: '份数',
        max: 4,
        min: 1,
        required: true,
        value: 9,
      }),
    ).toEqual(['份数不能大于 4']);
    expect(
      validateRendererFormField({
        fieldKey: 'email',
        format: 'email',
        formId: 'profile',
        kind: 'text',
        label: '邮箱',
        maxLength: 30,
        minLength: 3,
        required: true,
        value: 'invalid',
      }),
    ).toEqual(['邮箱格式不正确']);
  });

  it('accepts bounded declarative form metadata', () => {
    expect(
      validatePortableFormMetadata({
        fieldKey: 'spicyLevel',
        formId: 'food-customization',
        maxSelections: 1,
        minSelections: 1,
      }),
    ).toEqual([]);
  });

  it('rejects incomplete identities and inverted ranges', () => {
    expect(
      validatePortableFormMetadata({ fieldKey: 'spicyLevel', maxLength: 1, minLength: 2 }),
    ).toEqual(['FORM_FIELD_IDENTITY_INCOMPLETE', 'FORM_LENGTH_RANGE_INVALID']);
    expect(validatePortableFormMetadata({ maxSelections: 1, minSelections: 2 })).toEqual([
      'FORM_SELECTION_RANGE_INVALID',
    ]);
  });

  it('parses project-owned constraints and rejects executable or duplicate policy', () => {
    expect(
      parseFormConstraintManifest({
        fields: [
          {
            capabilityId: 'ChoicePicker',
            fieldKey: 'spicyLevel',
            formId: 'food-customization',
            rules: { minSelections: 1, required: true },
            valueBindingId: 'draft.spicyLevel',
          },
        ],
        manifestId: 'demo.food-customization',
        manifestVersion: '1',
        submissions: [
          {
            actionDefinitionId: 'quote.refresh',
            allowedCapabilityIds: ['Button'],
            formId: 'food-customization',
          },
        ],
      }).fields[0]?.rules,
    ).toEqual({ minSelections: 1, required: true });

    expect(() =>
      parseFormConstraintManifest({
        fields: [
          {
            capabilityId: 'ChoicePicker',
            fieldKey: 'spicyLevel',
            formId: 'food-customization',
            rules: { validator: 'return true' },
            valueBindingId: 'draft.spicyLevel',
          },
        ],
        manifestId: 'demo.food-customization',
        manifestVersion: '1',
        submissions: [],
      }),
    ).toThrow('FORM_CONSTRAINT_RULES_INVALID');
  });

  it('accepts every bounded text rule and rejects malformed manifest branches', () => {
    const textField = {
      capabilityId: 'TextField',
      fieldKey: 'email',
      formId: 'customer-editor',
      rules: { format: 'email', maxLength: 120, minLength: 3, required: true },
      valueBindingId: 'draft.email',
    };
    expect(
      parseFormConstraintManifest({
        fields: [textField],
        manifestId: 'customer.editor',
        manifestVersion: '1',
        submissions: [],
      }).fields[0]?.rules,
    ).toEqual(textField.rules);

    for (const invalid of [
      null,
      {},
      { fields: [], manifestId: 'bad', manifestVersion: '2', submissions: [] },
      { fields: {}, manifestId: 'bad', manifestVersion: '1', submissions: [] },
      {
        fields: [{ ...textField, capabilityId: 'NativeInput' }],
        manifestId: 'bad',
        manifestVersion: '1',
        submissions: [],
      },
      {
        fields: [{ ...textField, rules: { required: 'yes' } }],
        manifestId: 'bad',
        manifestVersion: '1',
        submissions: [],
      },
      {
        fields: [{ ...textField, rules: { format: 'url' } }],
        manifestId: 'bad',
        manifestVersion: '1',
        submissions: [],
      },
      {
        fields: [{ ...textField, rules: { maxLength: -1 } }],
        manifestId: 'bad',
        manifestVersion: '1',
        submissions: [],
      },
      {
        fields: [{ ...textField, capabilityId: 'ChoicePicker', rules: { minLength: 1 } }],
        manifestId: 'bad',
        manifestVersion: '1',
        submissions: [],
      },
      {
        fields: [textField, textField],
        manifestId: 'bad',
        manifestVersion: '1',
        submissions: [],
      },
      {
        fields: [],
        manifestId: 'bad',
        manifestVersion: '1',
        submissions: [
          {
            actionDefinitionId: 'save',
            allowedCapabilityIds: ['NativeButton'],
            formId: 'customer-editor',
          },
        ],
      },
      {
        fields: [],
        manifestId: 'bad',
        manifestVersion: '1',
        submissions: [
          {
            actionDefinitionId: 'save',
            allowedCapabilityIds: ['Button'],
            formId: 'customer-editor',
          },
          {
            actionDefinitionId: 'save',
            allowedCapabilityIds: ['Button'],
            formId: 'customer-editor',
          },
        ],
      },
    ]) {
      expect(() => parseFormConstraintManifest(invalid)).toThrow();
    }
  });

  it('maps only allowlisted action reason codes to safe public feedback', () => {
    const contract = parseActionErrorMappingContract({
      contractId: 'demo.food-errors',
      contractVersion: '1',
      mappings: [
        {
          fieldErrors: [{ fieldKey: 'spicyLevel', publicMessages: ['请选择辣度'] }],
          publicMessage: '请检查后重试',
          reasonCode: 'FOOD_CUSTOMIZATION_INCOMPLETE',
        },
      ],
    });
    expect(mapActionFailureFromContract('FOOD_CUSTOMIZATION_INCOMPLETE', contract)).toEqual({
      fieldErrors: { spicyLevel: ['请选择辣度'] },
      publicMessage: '请检查后重试',
      reasonCode: 'FOOD_CUSTOMIZATION_INCOMPLETE',
    });
    expect(mapActionFailureFromContract('DATABASE_PASSWORD_EXPOSED', contract)).toBeUndefined();
  });

  it('rejects unsafe action-error contracts and supports global-only mappings', () => {
    const globalOnly = parseActionErrorMappingContract({
      contractId: 'demo.global-errors',
      contractVersion: '1',
      mappings: [{ publicMessage: '请求未完成', reasonCode: 'BUSINESS_REJECTED' }],
    });
    expect(mapActionFailureFromContract('BUSINESS_REJECTED', globalOnly)).toEqual({
      publicMessage: '请求未完成',
      reasonCode: 'BUSINESS_REJECTED',
    });
    for (const invalid of [
      null,
      { contractId: 'bad', contractVersion: '2', mappings: [] },
      { contractId: 'bad', contractVersion: '1', mappings: {} },
      {
        contractId: 'bad',
        contractVersion: '1',
        mappings: [{ publicMessage: '', reasonCode: 'BAD' }],
      },
      {
        contractId: 'bad',
        contractVersion: '1',
        mappings: [{ fieldErrors: {}, reasonCode: 'BAD' }],
      },
      {
        contractId: 'bad',
        contractVersion: '1',
        mappings: [{ fieldErrors: [{ fieldKey: 'email', publicMessages: [] }], reasonCode: 'BAD' }],
      },
      {
        contractId: 'bad',
        contractVersion: '1',
        mappings: [{ reasonCode: 'BAD' }, { reasonCode: 'BAD' }],
      },
    ]) {
      expect(() => parseActionErrorMappingContract(invalid)).toThrow();
    }
  });
});

async function readFixture(name: string): Promise<unknown> {
  const url = new URL(`../../../docs/contracts/fixtures/${name}`, import.meta.url);
  return JSON.parse(await readFile(url, 'utf8'));
}

describe('Wire A content-addressed fixtures', () => {
  it('loads and validates the complete frozen fixture closure', async () => {
    const fixedRecipe = await loadAndParseArtifact(
      await readFixture('wire-a-fixed-recipe-v1.json'),
      parseFixedRecipeFixturePayload,
    );
    const viewData = await loadAndParseArtifact(
      await readFixture('wire-a-view-data-v1.json'),
      parseViewDataFixturePayload,
    );
    const expectedAction = await loadAndParseArtifact(
      await readFixture('wire-a-expected-action-v1.json'),
      parseExpectedActionFixturePayload,
    );
    const catalog = await loadAndParseArtifact(
      await readFixture('wire-a-catalog-definition-v1.json'),
      parseCatalogDefinition,
    );
    const agUiRun = await loadAndParseArtifact(
      await readFixture('wire-a-ag-ui-run-v1.json'),
      parseAgUiRunFixturePayload,
    );
    const authority = await loadAndParseArtifact(
      await readFixture('wire-a-mock-execution-authority-v1.json'),
      parseMockExecutionAuthorityPayload,
    );

    expect(fixedRecipe.payload.messages).toHaveLength(2);
    expect(viewData.payload.message.updateDataModel.value).toEqual(viewData.payload.data);
    expect(expectedAction.payload.message.action.context['selection']).toBe('wire-a-choice');
    expect(catalog.payload.componentOrder).toEqual(['Button', 'Column', 'Text']);
    expect(agUiRun.payload.events.map(({ type }) => type)).toEqual([
      'RUN_STARTED',
      'ACTIVITY_SNAPSHOT',
      'RUN_FINISHED',
    ]);
    expect(authority.payload.currentCommit.agUiRunPayloadDigest).toBe(agUiRun.payloadDigest);

    const activity = agUiRun.payload.events.find(
      (event): event is A2uiActivitySnapshotEvent => event.type === 'ACTIVITY_SNAPSHOT',
    );
    expect(activity).toBeDefined();
    if (activity === undefined) return;
    await expect(digestCheckpointOperations(activity.content.a2ui_operations)).resolves.toBe(
      expectedAction.payload.mockIngressSidecar.checkpointDigest,
    );
  });

  it('keeps the deprecated fixed Recipe parser as an exact fallback adapter', async () => {
    const artifact = await readFixture('wire-a-fixed-recipe-v1.json');
    const preferred = await loadAndParseArtifact(artifact, parseFixedFallbackFixturePayload);
    const legacy = await loadAndParseArtifact(artifact, parseFixedRecipeFixturePayload);
    expect(legacy).toEqual(preferred);
  });

  it('rejects a content-addressed artifact with a mismatched payload', async () => {
    await expect(
      loadContentAddressedArtifact({
        ref: 'urn:test',
        payloadDigest: '0'.repeat(64),
        payload: { changed: true },
      }),
    ).rejects.toThrow('payload digest mismatch');
  });
});

describe('Wire A fail-closed parsing', () => {
  it.each([
    {
      name: 'wrong wire version',
      parse: () =>
        parseA2uiServerMessage({
          version: 'v0.9.1',
          createSurface: { surfaceId: 'surface', catalogId: 'catalog', sendDataModel: false },
        }),
    },
    {
      name: 'unknown field',
      parse: () =>
        parseA2uiServerMessage({
          version: 'v0.9',
          createSurface: { surfaceId: 'surface', catalogId: 'catalog', sendDataModel: false },
          unexpected: true,
        }),
    },
    {
      name: 'sendDataModel escalation',
      parse: () =>
        parseA2uiServerMessage({
          version: 'v0.9',
          createSurface: { surfaceId: 'surface', catalogId: 'catalog', sendDataModel: true },
        }),
    },
    {
      name: 'multiple operations',
      parse: () =>
        parseA2uiServerMessage({
          version: 'v0.9',
          createSurface: { surfaceId: 'surface', catalogId: 'catalog', sendDataModel: false },
          updateDataModel: { surfaceId: 'surface', path: '/', value: {} },
        }),
    },
    {
      name: 'unresolved action context',
      parse: () =>
        parseClientActionMessage({
          version: 'v0.9',
          action: {
            name: 'wire.continue',
            surfaceId: 'surface',
            sourceComponentId: 'button',
            timestamp: '2026-08-13T15:24:51.000Z',
            context: { selection: { path: '/selection' } },
          },
        }),
    },
    {
      name: 'malformed action sidecar',
      parse: () =>
        parseMockActionIngressSidecar({
          origin: 'not-an-origin',
          csrfTokenDigest: '0'.repeat(64),
          authEpoch: 1,
          clientInstanceId: 'client',
          platformRunId: 'run',
          actionNonce: 'nonce',
          surfaceEpoch: 1,
          surfaceRevision: 1,
          checkpointDigest: '0'.repeat(64),
          expiresAt: '2026-08-13T15:29:51.000Z',
        }),
    },
  ])('rejects $name', ({ parse }) => {
    expect(parse).toThrow(ContractValidationError);
  });

  it('rejects dangling and unreachable component graphs', () => {
    expect(() =>
      validateComponentGraph(
        [
          { id: 'root', component: 'Column', children: ['missing'] },
          { id: 'orphan', component: 'Text', text: { path: '/value' } },
        ],
        'root',
        new Set(['Column', 'Text']),
      ),
    ).toThrow('dangling component reference');
  });

  it('parses an official collection ChildList and collection-relative bindings', () => {
    expect(
      parseWireComponent({
        id: 'root',
        component: 'Column',
        children: { componentId: 'row', path: '/items' },
      }),
    ).toEqual({
      id: 'root',
      component: 'Column',
      children: { componentId: 'row', path: '/items' },
    });
    expect(
      parseWireComponent({ id: 'row-title', component: 'Text', text: { path: 'title' } }),
    ).toEqual({ id: 'row-title', component: 'Text', text: { path: 'title' } });
    expect(() =>
      validateComponentGraph(
        [
          { id: 'root', component: 'Column', children: { componentId: 'row', path: '/items' } },
          { id: 'row', component: 'Column', children: ['row-title'] },
          { id: 'row-title', component: 'Text', text: { path: 'title' } },
        ],
        'root',
        new Set(['Column', 'Text']),
      ),
    ).not.toThrow();
  });

  it('rejects evidence that does not match its oracle', () => {
    const evidence = {
      evidenceVersion: '1',
      caseId: 'case',
      expectedResult: 'pass',
      actualResult: 'fail_closed',
      validationStage: 'test',
      mutation: { kind: 'none', variants: ['baseline'] },
      reasonCode: 'UNEXPECTED',
      publicState: 'unchanged_fail_closed',
      inputArtifacts: [],
      requiredEvidence: ['validation_record'],
      runtimeEvidence: { observed: false },
      assertions: ['must match'],
      passed: true,
    } satisfies JsonValue;
    expect(() => parseWireCaseEvidence(evidence)).toThrow('actual result differs');
  });

  it('parses a cumulative Checkpoint and every reviewed evidence outcome', async () => {
    const run = await loadAndParseArtifact(
      await readFixture('wire-a-ag-ui-run-v1.json'),
      parseAgUiRunFixturePayload,
    );
    const activity = run.payload.events[1];
    expect(activity?.type).toBe('ACTIVITY_SNAPSHOT');
    if (activity?.type !== 'ACTIVITY_SNAPSHOT') return;

    const checkpointDigest = await digestCheckpointOperations(activity.content.a2ui_operations);
    const checkpoint = {
      surfaceId: 'wire-a-surface',
      catalogId: 'urn:a2ui-mesh:catalog:react-antd:wire-a:1',
      surfaceEpoch: 1,
      surfaceRevision: 1,
      checkpointDigest,
      operations: activity.content.a2ui_operations,
    };
    expect(parseWireCheckpoint(checkpoint)).toMatchObject({ surfaceRevision: 1, checkpointDigest });
    await expect(validateWireCheckpoint(checkpoint)).resolves.toMatchObject({ checkpointDigest });
    await expect(
      validateWireCheckpoint({ ...checkpoint, checkpointDigest: '0'.repeat(64) }),
    ).rejects.toThrow('Checkpoint digest mismatch');

    for (const [result, publicState] of [
      ['pass', 'committed'],
      ['fail_closed', 'unchanged_fail_closed'],
      ['recover_lkg', 'lkg_retained'],
    ] as const) {
      expect(
        parseWireCaseEvidence({
          evidenceVersion: '1',
          caseId: `case-${result}`,
          expectedResult: result,
          actualResult: result,
          validationStage: 'test',
          mutation: { kind: 'none', variants: ['baseline'] },
          reasonCode: 'EXPECTED',
          publicState,
          inputArtifacts: [{ ref: 'urn:test:input', payloadDigest: '0'.repeat(64) }],
          requiredEvidence: ['validation_record'],
          runtimeEvidence: { observed: true },
          assertions: ['contract held'],
          passed: true,
        }),
      ).toMatchObject({ actualResult: result, publicState });
    }
  });

  it('rejects malformed finite Runs and mismatched terminals', () => {
    const started = { type: 'RUN_STARTED', threadId: 'thread', runId: 'run' };
    const activity = {
      type: 'ACTIVITY_SNAPSHOT',
      messageId: 'activity',
      activityType: 'a2ui-surface',
      content: { a2ui_operations: [] },
      replace: true,
    };
    expect(() => parseWireAgUiRun([activity, started])).toThrow('finite and ordered');
    expect(() =>
      parseWireAgUiRun([
        started,
        activity,
        {
          type: 'RUN_FINISHED',
          threadId: 'thread',
          runId: 'different-run',
          outcome: { type: 'success' },
        },
      ]),
    ).toThrow('terminal does not match');
  });

  it('rejects unsupported component variants and graph identities', () => {
    expect(() =>
      parseWireComponent({
        id: 'text',
        component: 'Text',
        text: { path: '/title' },
        variant: 'caption',
      }),
    ).toThrow('unsupported Text variant');
    expect(() =>
      parseWireComponent({
        id: 'button',
        component: 'Button',
        child: 'label',
        variant: 'danger',
        action: { event: { name: 'continue', context: {} } },
      }),
    ).toThrow('unsupported Button variant');
    const extension = parseWireComponent({
      id: 'x',
      component: 'RemoteWidget',
      title: { path: '/title' },
    });
    expect(extension).toMatchObject({ id: 'x', component: 'RemoteWidget' });
    expect(() => validateComponentGraph([extension], 'x', new Set(['Column']))).toThrow(
      'is not in the Catalog',
    );
    expect(() =>
      validateComponentGraph(
        [
          { id: 'root', component: 'Column', children: [] },
          { id: 'root', component: 'Column', children: [] },
        ],
        'root',
        new Set(['Column']),
      ),
    ).toThrow('duplicate component id');
    expect(() =>
      validateComponentGraph(
        [{ id: 'root', component: 'Column', children: [] }],
        'root',
        new Set(['Text']),
      ),
    ).toThrow('is not in the Catalog');
    expect(() =>
      validateComponentGraph(
        [{ id: 'only', component: 'Column', children: [] }],
        'root',
        new Set(['Column']),
      ),
    ).toThrow('root component does not exist');
  });

  it('rejects non-JSON values before they reach a digest or contract parser', () => {
    expect(() => parseJsonValue({ value: undefined })).toThrow('not JSON-compatible');
    expect(() => parseJsonValue(Number.POSITIVE_INFINITY)).toThrow('number must be finite');
  });
});
