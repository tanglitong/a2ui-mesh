// @vitest-environment jsdom

import { act } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  digestCheckpointOperations,
  type A2uiServerMessage,
  type WireCheckpoint,
} from '@a2ui-mesh/contracts';

import {
  AtomicRendererStore,
  MESH_GENERATIVE_G3_CATALOG_ID,
  buildGenerativeCatalogPrompt,
  buildGenerativeCatalogPromptProjection,
  buildGenerativeCatalogValidatorProfile,
  buildGenerativeReactAntdRendererCandidate,
  createGenerativeReactAntdRendererCandidateBuilder,
  createGenerativeReactAntdV2PreviewRendererCandidateBuilder,
  createDomPresentationAdapter,
  generativeCatalogSourceIdentity,
  MESH_GENERATIVE_REACT_ANTD_V2_PREVIEW_CATALOG_ID,
  meshGenerativeReactAntdComponents,
  meshGenerativeReactAntdCatalog,
  meshGenerativeReactAntdV2PreviewCatalog,
  reactAntdSemanticImplementationMap,
  validateGenerativeCatalogAuthority,
} from './index.js';

const componentNames = [
  'Button',
  'Card',
  'CheckBox',
  'ChoicePicker',
  'Column',
  'DataTable',
  'List',
  'Metric',
  'Row',
  'StatusBadge',
  'Text',
  'TextField',
];

const plannedComponentNames = [
  'Alert',
  'Descriptions',
  'Divider',
  'EmptyState',
  'Grid',
  'Image',
  'Money',
  'NumberStepper',
  'Progress',
  'Result',
];
const activeV2ComponentNames = [...componentNames, ...plannedComponentNames];

async function generativeCheckpoint(): Promise<WireCheckpoint> {
  const surfaceId = 'g3-catalog-surface';
  const operations: A2uiServerMessage[] = [
    {
      version: 'v0.9',
      createSurface: {
        surfaceId,
        catalogId: MESH_GENERATIVE_G3_CATALOG_ID,
        sendDataModel: false,
      },
    },
    {
      version: 'v0.9',
      updateComponents: {
        surfaceId,
        components: [
          {
            id: 'root',
            component: 'Column',
            children: ['headline', 'summary-row', 'table-card', 'form-row', 'action-row'],
          },
          { id: 'headline', component: 'Text', text: { path: '/title' }, variant: 'h3' },
          { id: 'summary-row', component: 'Row', children: ['metric', 'badge'] },
          { id: 'metric', component: 'Metric', label: '用户数', value: { path: '/summary/total' } },
          {
            id: 'badge',
            component: 'StatusBadge',
            label: { path: '/summary/statusLabel' },
            tone: 'success',
          },
          { id: 'table-card', component: 'Card', child: 'table', weight: 1 },
          {
            id: 'table',
            component: 'DataTable',
            ariaLabel: '用户查询结果',
            columns: [
              { key: 'name', label: '姓名' },
              { key: 'status', label: '状态' },
            ],
            rows: { path: '/rows' },
            rowKey: 'id',
          },
          { id: 'form-row', component: 'Row', children: ['query', 'enabled', 'role'] },
          {
            id: 'query',
            component: 'TextField',
            label: '查询条件',
            value: { path: '/draft/query' },
          },
          {
            id: 'enabled',
            component: 'CheckBox',
            label: '仅启用',
            value: { path: '/draft/enabled' },
          },
          {
            id: 'role',
            component: 'ChoicePicker',
            label: '角色',
            options: [
              { label: '管理员', value: 'admin' },
              { label: '成员', value: 'member' },
            ],
            value: { path: '/draft/roles' },
            variant: 'multipleSelection',
          },
          { id: 'action-row', component: 'List', children: ['submit'], direction: 'horizontal' },
          {
            id: 'submit',
            component: 'Button',
            child: 'submit-label',
            variant: 'primary',
            action: {
              event: { name: 'search.submit', context: { query: { path: '/draft/query' } } },
            },
          },
          { id: 'submit-label', component: 'Text', text: { path: '/actionLabel' } },
        ],
      },
    },
    {
      version: 'v0.9',
      updateDataModel: {
        surfaceId,
        path: '/',
        value: {
          title: '启用用户',
          actionLabel: '查询',
          summary: { total: 2, statusLabel: '已加载' },
          rows: [
            { id: 'user-1', name: 'Alice', status: '启用' },
            { id: 'user-2', name: 'Bob', status: '启用' },
          ],
          draft: { query: 'status = enabled', enabled: true, roles: ['member'] },
        },
      },
    },
  ];
  return {
    surfaceId,
    catalogId: MESH_GENERATIVE_G3_CATALOG_ID,
    surfaceEpoch: 1,
    surfaceRevision: 1,
    checkpointDigest: await digestCheckpointOperations(operations),
    operations,
  };
}

async function variantCheckpoint(): Promise<WireCheckpoint> {
  const surfaceId = 'g3-catalog-variants';
  const operations: A2uiServerMessage[] = [
    {
      version: 'v0.9',
      createSurface: {
        surfaceId,
        catalogId: MESH_GENERATIVE_G3_CATALOG_ID,
        sendDataModel: false,
      },
    },
    {
      version: 'v0.9',
      updateComponents: {
        surfaceId,
        components: [
          {
            id: 'root',
            component: 'Column',
            align: 'center',
            justify: 'spaceBetween',
            weight: 2,
            children: [
              'body',
              'row',
              'vertical-list',
              'fields',
              'choices',
              'empty-table',
              'metrics',
              'badges',
            ],
          },
          { id: 'body', component: 'Text', text: 'Body copy', variant: 'body' },
          {
            id: 'row',
            component: 'Row',
            align: 'end',
            justify: 'spaceAround',
            weight: 1,
            children: ['borderless', 'default-button'],
          },
          {
            id: 'borderless',
            component: 'Button',
            child: 'borderless-label',
            variant: 'borderless',
          },
          { id: 'borderless-label', component: 'Text', text: 'Borderless' },
          { id: 'default-button', component: 'Button', child: 'default-label' },
          { id: 'default-label', component: 'Text', text: 'Default' },
          {
            id: 'vertical-list',
            component: 'List',
            children: ['list-entry'],
            direction: 'vertical',
          },
          { id: 'list-entry', component: 'Text', text: 'List entry' },
          {
            id: 'fields',
            component: 'Row',
            justify: 'spaceEvenly',
            children: ['long', 'number', 'secret'],
          },
          {
            id: 'long',
            component: 'TextField',
            label: 'Long field',
            value: { path: '/draft/long' },
            variant: 'longText',
          },
          {
            id: 'number',
            component: 'TextField',
            label: 'Number field',
            value: { path: '/draft/number' },
            variant: 'number',
          },
          {
            id: 'secret',
            component: 'TextField',
            label: 'Secret field',
            value: { path: '/draft/secret' },
            variant: 'obscured',
          },
          {
            id: 'choices',
            component: 'Row',
            justify: 'center',
            children: ['single-choice', 'empty-choice'],
          },
          {
            id: 'single-choice',
            component: 'ChoicePicker',
            filterable: true,
            label: 'Single choice',
            options: [{ label: 'One', value: 'one' }],
            value: { path: '/draft/single' },
            variant: 'mutuallyExclusive',
          },
          {
            id: 'empty-choice',
            component: 'ChoicePicker',
            filterable: false,
            label: 'Empty choice',
            options: [{ label: 'One', value: 'one' }],
            value: { path: '/draft/empty' },
            variant: 'mutuallyExclusive',
          },
          {
            id: 'empty-table',
            component: 'DataTable',
            ariaLabel: 'Empty table',
            columns: [{ key: 'name', label: 'Name' }],
            emptyText: 'Nothing here',
            rows: [],
            rowKey: 'id',
            size: 'compact',
          },
          {
            id: 'metrics',
            component: 'Row',
            children: ['precise-metric', 'plain-metric'],
          },
          {
            id: 'precise-metric',
            component: 'Metric',
            label: 'Ratio',
            precision: 2,
            suffix: '%',
            value: 12.34,
          },
          { id: 'plain-metric', component: 'Metric', label: 'Label', value: 'n/a' },
          {
            id: 'badges',
            component: 'Row',
            children: ['danger', 'info', 'neutral', 'warning'],
          },
          { id: 'danger', component: 'StatusBadge', label: 'Danger', tone: 'danger' },
          { id: 'info', component: 'StatusBadge', label: 'Info', tone: 'info' },
          { id: 'neutral', component: 'StatusBadge', label: 'Neutral', tone: 'neutral' },
          { id: 'warning', component: 'StatusBadge', label: 'Warning', tone: 'warning' },
        ],
      },
    },
    {
      version: 'v0.9',
      updateDataModel: {
        surfaceId,
        path: '/',
        value: {
          draft: { empty: [], long: 'Long text', number: '3', secret: 'masked', single: ['one'] },
        },
      },
    },
  ];
  return {
    surfaceId,
    catalogId: MESH_GENERATIVE_G3_CATALOG_ID,
    surfaceEpoch: 1,
    surfaceRevision: 1,
    checkpointDigest: await digestCheckpointOperations(operations),
    operations,
  };
}

async function richV2PreviewCheckpoint(): Promise<WireCheckpoint> {
  const surfaceId = 'generative-v2-react-preview';
  const catalogId = MESH_GENERATIVE_REACT_ANTD_V2_PREVIEW_CATALOG_ID;
  const operations: A2uiServerMessage[] = [
    {
      version: 'v0.9',
      createSurface: { catalogId, sendDataModel: false, surfaceId },
    },
    {
      version: 'v0.9',
      updateComponents: {
        surfaceId,
        components: [
          {
            id: 'root',
            component: 'Column',
            children: [
              'alert',
              'alert-minimal',
              'summary-grid',
              'divider',
              'divider-center',
              'details',
              'details-compact',
              'dish-image',
              'dish-image-default',
              'price',
              'price-plain',
              'progress',
              'progress-error',
              'quantity',
              'result',
              'result-minimal',
              'empty',
              'empty-default',
            ],
          },
          {
            id: 'alert',
            component: 'Alert',
            description: { path: '/alert/description' },
            message: { path: '/alert/message' },
            tone: 'info',
          },
          {
            id: 'alert-minimal',
            component: 'Alert',
            message: '无需额外说明',
            showIcon: false,
            tone: 'warning',
          },
          {
            id: 'summary-grid',
            component: 'Grid',
            children: ['metric', 'badge'],
            columns: 2,
            gap: 'default',
          },
          { id: 'metric', component: 'Metric', label: '可选菜品', value: 6 },
          { id: 'badge', component: 'StatusBadge', label: '动态组合', tone: 'success' },
          { id: 'divider', component: 'Divider', label: '订单详情', orientation: 'left' },
          { id: 'divider-center', component: 'Divider' },
          {
            id: 'details',
            component: 'Descriptions',
            ariaLabel: '订单详情',
            columns: 2,
            items: [
              { label: '菜品', value: { path: '/dish/name' } },
              { label: '口味', value: { path: '/dish/flavor' } },
            ],
          },
          {
            id: 'details-compact',
            component: 'Descriptions',
            ariaLabel: '配送信息',
            items: [{ label: '方式', value: '到店自取' }],
            size: 'compact',
          },
          {
            id: 'dish-image',
            component: 'Image',
            alt: '宫保鸡丁成品图',
            assetRef: '/demo-assets/kung-pao.svg',
            fit: 'cover',
            ratio: '16:9',
          },
          {
            id: 'dish-image-default',
            component: 'Image',
            alt: '',
            assetRef: '/assets/decorative.svg',
          },
          {
            id: 'price',
            component: 'Money',
            amount: { path: '/quote/amount' },
            currency: 'CNY',
            emphasis: 'strong',
            label: '应付金额',
          },
          { id: 'price-plain', component: 'Money', amount: 1200, currency: 'CNY' },
          {
            id: 'progress',
            component: 'Progress',
            label: '订单准备进度',
            percent: { path: '/progress' },
            status: 'active',
          },
          { id: 'progress-error', component: 'Progress', percent: 20, status: 'error' },
          {
            id: 'quantity',
            component: 'NumberStepper',
            label: '份数',
            max: 8,
            min: 1,
            step: 1,
            validationErrors: ['可在提交前修正数量'],
            value: { path: '/draft/quantity' },
          },
          {
            id: 'result',
            component: 'Result',
            child: 'result-action',
            status: 'success',
            subtitle: '所有字段已经通过校验',
            title: '报价已生成',
          },
          {
            id: 'result-action',
            component: 'Button',
            child: 'result-action-label',
            variant: 'primary',
            action: { event: { context: {}, name: 'quote.confirm' } },
          },
          { id: 'result-action-label', component: 'Text', text: '确认报价' },
          {
            id: 'result-minimal',
            component: 'Result',
            child: 'result-minimal-action',
            status: 'info',
            title: '下一步由用户决定',
          },
          {
            id: 'result-minimal-action',
            component: 'Button',
            child: 'result-minimal-label',
            action: { event: { context: {}, name: 'quote.review' } },
          },
          { id: 'result-minimal-label', component: 'Text', text: '查看详情' },
          {
            id: 'empty',
            component: 'EmptyState',
            child: 'empty-action',
            description: '没有更多推荐',
            imageTone: 'simple',
          },
          {
            id: 'empty-action',
            component: 'Button',
            child: 'empty-action-label',
            action: { event: { context: {}, name: 'menu.refresh' } },
          },
          { id: 'empty-action-label', component: 'Text', text: '刷新菜单' },
          {
            id: 'empty-default',
            component: 'EmptyState',
            child: 'empty-default-action',
            description: '当前没有优惠券',
          },
          {
            id: 'empty-default-action',
            component: 'Button',
            child: 'empty-default-label',
          },
          { id: 'empty-default-label', component: 'Text', text: '知道了' },
        ],
      },
    },
    {
      version: 'v0.9',
      updateDataModel: {
        path: '/',
        surfaceId,
        value: {
          alert: { description: '组件由受控语义图生成', message: '丰富动态界面已就绪' },
          dish: { flavor: '微辣', name: '宫保鸡丁' },
          draft: { quantity: 2 },
          progress: 68,
          quote: { amount: 5800 },
        },
      },
    },
  ];
  return {
    catalogId,
    checkpointDigest: await digestCheckpointOperations(operations),
    operations,
    surfaceEpoch: 1,
    surfaceId,
    surfaceRevision: 1,
  };
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  // Ant Design's responsive table observer depends on matchMedia, which jsdom
  // intentionally does not implement.  This deterministic browser boundary is
  // sufficient for the component contract under test and emits no callbacks.
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: vi.fn(() => ({
      addEventListener: vi.fn(),
      addListener: vi.fn(),
      dispatchEvent: vi.fn(() => false),
      matches: false,
      media: '',
      onchange: null,
      removeEventListener: vi.fn(),
      removeListener: vi.fn(),
    })),
  });
  vi.stubGlobal(
    'ResizeObserver',
    class ResizeObserverStub {
      disconnect = vi.fn();
      observe = vi.fn();
      unobserve = vi.fn();
    },
  );
});

afterEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = false;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.replaceChildren();
  document.head.querySelectorAll('style[data-rc-order]').forEach((style) => style.remove());
});

describe('G3 semantic Catalog single source', () => {
  it('keeps source, Prompt, Validator and React runtime capability order equivalent', async () => {
    await expect(validateGenerativeCatalogAuthority()).resolves.toBeUndefined();
    expect(generativeCatalogSourceIdentity).toEqual({
      ref: 'urn:a2ui-mesh:semantic-catalog-source:generative-ui-v2:2',
      payloadDigest: 'ebd315f9ed36f1c70d1e147a4234e0f80ac385343adae65024b74f6d316829d3',
    });
    expect(buildGenerativeCatalogPrompt().map(({ capabilityId }) => capabilityId)).toEqual(
      activeV2ComponentNames,
    );
    expect([...buildGenerativeCatalogValidatorProfile().keys()]).toEqual(activeV2ComponentNames);
    expect([...meshGenerativeReactAntdCatalog.components.keys()]).toEqual(activeV2ComponentNames);
    expect(meshGenerativeReactAntdCatalog.id).toBe(MESH_GENERATIVE_G3_CATALOG_ID);
    expect([...meshGenerativeReactAntdCatalog.functions.keys()]).toEqual([]);
  });

  it('exposes semantic descriptions without AntD native props or executable capabilities', () => {
    const prompt = buildGenerativeCatalogPrompt();
    const projection = buildGenerativeCatalogPromptProjection();
    expect(prompt).toHaveLength(22);
    expect(
      (projection['capabilities'] as unknown as readonly { readonly capabilityId: string }[]).map(
        ({ capabilityId }) => capabilityId,
      ),
    ).toEqual(activeV2ComponentNames);
    expect(prompt.flatMap(({ semanticProps }) => semanticProps)).not.toContain('pagination');
    expect(prompt.flatMap(({ semanticProps }) => semanticProps)).not.toContain('onClick');
    expect(prompt.find(({ capabilityId }) => capabilityId === 'Button')?.actionProps).toEqual([
      'action',
    ]);
    expect(
      prompt.filter(({ category }) => category === 'input').map(({ capabilityId }) => capabilityId),
    ).toEqual(['CheckBox', 'ChoicePicker', 'TextField', 'NumberStepper']);
    expect(
      prompt.find(({ capabilityId }) => capabilityId === 'ChoicePicker')?.propContract,
    ).toEqual(expect.objectContaining({ value: 'string-array binding' }));
    expect(prompt.find(({ capabilityId }) => capabilityId === 'TextField')?.childMode).toBe('none');
  });

  it('validates custom semantic props strictly and rejects native-library leakage', () => {
    const schemas = buildGenerativeCatalogValidatorProfile();
    const table = schemas.get('DataTable');
    const metric = schemas.get('Metric');
    const badge = schemas.get('StatusBadge');
    expect(
      table?.safeParse({
        ariaLabel: 'Users',
        columns: [{ key: 'name', label: 'Name' }],
        rows: [],
        rowKey: 'id',
      }).success,
    ).toBe(true);
    expect(
      table?.safeParse({ ariaLabel: 'Users', columns: [], rows: [], rowKey: 'id' }).success,
    ).toBe(false);
    expect(
      table?.safeParse({
        ariaLabel: 'Users',
        columns: [{ key: 'name', label: 'Name' }],
        rows: [],
        rowKey: 'id',
        pagination: true,
      }).success,
    ).toBe(false);
    expect(metric?.safeParse({ label: 'Count', precision: 7, value: 2 }).success).toBe(false);
    expect(badge?.safeParse({ label: 'Unknown', tone: 'purple' }).success).toBe(false);
  });

  it('accepts portable form rules and rejects executable or native validation props', () => {
    const schemas = buildGenerativeCatalogValidatorProfile();
    const choice = schemas.get('ChoicePicker');
    const button = schemas.get('Button');
    const validChoice = {
      fieldKey: 'spicyLevel',
      formId: 'food-customization',
      label: '辣度',
      minSelections: 1,
      options: [{ label: '微辣', value: 'mild' }],
      required: true,
      value: { path: '/draft/spicyLevel' },
      variant: 'mutuallyExclusive',
    };
    expect(choice?.safeParse(validChoice).success).toBe(true);
    expect(choice?.safeParse({ ...validChoice, validationRegexp: '^.+$' }).success).toBe(false);
    expect(choice?.safeParse({ ...validChoice, formId: 'bad form id' }).success).toBe(false);
    expect(
      button?.safeParse({
        action: { event: { name: 'quote.refresh' } },
        child: 'quote-label',
        formId: 'food-customization',
      }).success,
    ).toBe(true);
    expect(
      button?.safeParse({
        action: { event: { name: 'quote.refresh' } },
        child: 'quote-label',
        formId: 'food-customization',
        rules: [{ validator: 'return true' }],
      }).success,
    ).toBe(false);
  });

  it('activates all V2 React capabilities after cross-renderer parity is available', () => {
    expect(Object.keys(meshGenerativeReactAntdComponents)).toEqual([
      ...plannedComponentNames.slice(0, 1),
      ...componentNames.slice(0, 2),
      ...componentNames.slice(2, 5),
      'DataTable',
      'Descriptions',
      'Divider',
      'EmptyState',
      'Grid',
      'Image',
      'List',
      'Metric',
      'Money',
      'NumberStepper',
      'Progress',
      'Result',
      'Row',
      'StatusBadge',
      'Text',
      'TextField',
    ]);
    expect([...meshGenerativeReactAntdV2PreviewCatalog.components.keys()]).toEqual([
      ...componentNames,
      ...plannedComponentNames,
    ]);
    expect([...meshGenerativeReactAntdCatalog.components.keys()]).toEqual(activeV2ComponentNames);
    expect(Object.keys(reactAntdSemanticImplementationMap)).toEqual(activeV2ComponentNames);
    expect(reactAntdSemanticImplementationMap.DataTable).toEqual(['Table']);
    expect(reactAntdSemanticImplementationMap.List).toEqual(['Flex']);
    expect(reactAntdSemanticImplementationMap.ChoicePicker).toEqual(['Form.Item', 'Select']);
    expect(reactAntdSemanticImplementationMap.NumberStepper).toEqual(['Form.Item', 'InputNumber']);
  });

  it('rejects native props, arbitrary asset URLs and invalid rich semantic ranges', async () => {
    const image = meshGenerativeReactAntdComponents.Image.schema;
    const stepper = meshGenerativeReactAntdComponents.NumberStepper.schema;
    const progress = meshGenerativeReactAntdComponents.Progress.schema;
    const result = meshGenerativeReactAntdComponents.Result.schema;
    expect(image.safeParse({ alt: 'remote', assetRef: 'https://example.com/a.png' }).success).toBe(
      false,
    );
    expect(
      image.safeParse({ alt: 'dish', assetRef: '/demo-assets/dish.svg', className: 'native' })
        .success,
    ).toBe(false);
    expect(
      stepper.safeParse({
        label: '份数',
        max: 2,
        min: 1,
        nativeFormatter: 'forbidden',
        value: { path: '/draft/quantity' },
      }).success,
    ).toBe(false);
    expect(progress.safeParse({ percent: 101 }).success).toBe(false);
    expect(result.safeParse({ status: 'success', title: '完成' }).success).toBe(false);

    const invalid = await richV2PreviewCheckpoint();
    const update = invalid.operations.find((operation) => 'updateComponents' in operation);
    if (update === undefined || !('updateComponents' in update)) throw new Error('missing update');
    const operations = invalid.operations.map((operation) => structuredClone(operation));
    const mutableUpdate = operations.find((operation) => 'updateComponents' in operation);
    if (mutableUpdate === undefined || !('updateComponents' in mutableUpdate))
      throw new Error('missing mutable update');
    const quantity = mutableUpdate.updateComponents.components.find(({ id }) => id === 'quantity');
    if (quantity === undefined) throw new Error('missing quantity');
    Object.assign(quantity, { value: 2 });
    await expect(
      createGenerativeReactAntdV2PreviewRendererCandidateBuilder()({
        ...invalid,
        checkpointDigest: await digestCheckpointOperations(operations),
        operations,
      }),
    ).rejects.toThrow('NumberStepper value must be a Data Binding');

    const invalidRange = await richV2PreviewCheckpoint();
    const invalidRangeOperations = invalidRange.operations.map((operation) =>
      structuredClone(operation),
    );
    const invalidRangeUpdate = invalidRangeOperations.find(
      (operation) => 'updateComponents' in operation,
    );
    if (invalidRangeUpdate === undefined || !('updateComponents' in invalidRangeUpdate))
      throw new Error('missing range update');
    const rangedQuantity = invalidRangeUpdate.updateComponents.components.find(
      ({ id }) => id === 'quantity',
    );
    if (rangedQuantity === undefined) throw new Error('missing ranged quantity');
    Object.assign(rangedQuantity, { min: 9 });
    await expect(
      createGenerativeReactAntdV2PreviewRendererCandidateBuilder()({
        ...invalidRange,
        checkpointDigest: await digestCheckpointOperations(invalidRangeOperations),
        operations: invalidRangeOperations,
      }),
    ).rejects.toThrow('NumberStepper max must be greater than or equal to min');
  });

  it('renders rich AntD hierarchy with accessible data, feedback, Draft and Action boundaries', async () => {
    const action = vi.fn();
    const host = document.createElement('section');
    document.body.append(host);
    const store = new AtomicRendererStore(
      createDomPresentationAdapter(host),
      action,
      createGenerativeReactAntdV2PreviewRendererCandidateBuilder(),
    );
    let committed: Awaited<ReturnType<typeof store.commit>> | undefined;
    await act(async () => {
      committed = await store.commit(await richV2PreviewCheckpoint());
      await Promise.resolve();
    });
    if (committed === undefined) throw new Error('preview commit did not complete');
    const container = committed.presentation.container;
    expect(container.dataset['a2uiRenderer']).toBe('react-antd');
    expect(container.dataset['a2uiComponentLibrary']).toBe('antd');
    expect(container.querySelector('.ant-alert')).not.toBeNull();
    expect(container.querySelector('.ant-descriptions')).not.toBeNull();
    expect(container.querySelector('.ant-image')).not.toBeNull();
    expect(container.querySelector('.ant-statistic')).not.toBeNull();
    expect(container.querySelector('.ant-input-number')).not.toBeNull();
    expect(container.querySelector('.ant-progress')).not.toBeNull();
    expect(container.querySelector('.ant-result')).not.toBeNull();
    expect(container.textContent).toContain('丰富动态界面已就绪');
    expect(container.textContent).toContain('宫保鸡丁');
    expect(container.textContent).toContain('CNY');
    expect(container.textContent).toContain('58.00');
    expect(container.textContent).toContain('报价已生成');
    expect(container.querySelector('section[aria-label="订单详情"]')).not.toBeNull();
    expect(container.querySelector('img[alt="宫保鸡丁成品图"]')).not.toBeNull();
    expect(container.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe(
      '68',
    );

    const quantity = container.querySelector<HTMLInputElement>('input[aria-label="份数"]');
    expect(quantity?.value).toBe('2');
    if (quantity !== null) {
      act(() => {
        // Use the native setter so React and rc-input-number observe the edit.
        // eslint-disable-next-line @typescript-eslint/unbound-method
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
        if (setter !== undefined) Reflect.apply(setter, quantity, ['3']);
        quantity.dispatchEvent(new InputEvent('input', { bubbles: true, data: '3' }));
      });
    }
    expect(quantity?.value).toBe('3');

    const confirm = [...container.querySelectorAll('button')].find(
      (button) => button.textContent === '确认报价',
    );
    confirm?.click();
    expect(action).toHaveBeenCalledOnce();
    await store.dispose();
  });

  it('renders layout, data, input, form and Action capabilities through the real AntD adapter', async () => {
    const action = vi.fn();
    const host = document.createElement('section');
    document.body.append(host);
    const store = new AtomicRendererStore(
      createDomPresentationAdapter(host),
      action,
      (checkpoint, listener) => buildGenerativeReactAntdRendererCandidate(checkpoint, listener),
    );
    const committed = await store.commit(await generativeCheckpoint());
    expect(committed.presentation.container.dataset['a2uiRenderer']).toBe('react-antd');
    expect(committed.presentation.container.dataset['a2uiComponentLibrary']).toBe('antd');
    expect(committed.presentation.container.querySelector('h3')?.textContent).toBe('启用用户');
    expect(committed.presentation.container.querySelector('.ant-flex')).not.toBeNull();
    expect(committed.presentation.container.querySelector('.ant-card')).not.toBeNull();
    expect(committed.presentation.container.querySelector('.ant-table')).not.toBeNull();
    expect(committed.presentation.container.querySelector('.ant-table-bordered')).not.toBeNull();
    expect(committed.presentation.container.querySelector('.ant-form-item')).not.toBeNull();
    expect(
      committed.presentation.container.querySelector('.ant-form-item-vertical'),
    ).not.toBeNull();
    expect(committed.presentation.container.querySelector('.ant-select')).not.toBeNull();
    expect(
      committed.presentation.container.querySelector('[role="list"] .ant-flex'),
    ).not.toBeNull();
    expect(committed.presentation.container.querySelector('[role="listitem"]')).not.toBeNull();
    expect(committed.presentation.container.querySelector('.ant-btn')).not.toBeNull();
    expect(committed.presentation.container.textContent).toContain('Alice');
    expect(committed.presentation.container.textContent).toContain('用户数');
    expect(committed.presentation.container.textContent).toContain('已加载');
    expect(
      committed.presentation.container.querySelector('input[aria-label="查询条件"]'),
    ).not.toBeNull();
    expect(committed.presentation.container.querySelector('input[type="checkbox"]')).not.toBeNull();
    expect(
      committed.presentation.container.querySelector('[aria-label="用户查询结果"]'),
    ).not.toBeNull();
    committed.presentation.container.querySelector<HTMLButtonElement>('button')?.click();
    expect(action).toHaveBeenCalledOnce();
    await store.dispose();
  });

  it('keeps typed Draft, focus and caret across an allowed renderer remount', async () => {
    const host = document.createElement('section');
    document.body.append(host);
    const builder = createGenerativeReactAntdRendererCandidateBuilder();
    const store = new AtomicRendererStore(createDomPresentationAdapter(host), undefined, builder);
    const first = await store.commit(await generativeCheckpoint());
    const input = first.presentation.container.querySelector<HTMLInputElement>(
      'input[aria-label="查询条件"]',
    );
    expect(input).not.toBeNull();
    input?.focus();
    if (input !== null) {
      act(() => {
        // React's value tracker requires the native setter; Reflect.apply preserves its receiver.
        // eslint-disable-next-line @typescript-eslint/unbound-method
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
        if (setter !== undefined) Reflect.apply(setter, input, ['中文条件']);
        input.dispatchEvent(new InputEvent('input', { bubbles: true, data: '中文条件' }));
      });
    }
    expect(input?.value).toBe('中文条件');
    input?.setSelectionRange(2, 2);

    const next = await generativeCheckpoint();
    const operations = next.operations.map((operation) => structuredClone(operation));
    const remount = {
      ...next,
      surfaceRevision: 2,
      checkpointDigest: await digestCheckpointOperations(operations),
      operations,
    };
    const second = await store.commit(remount);
    const remountedInput = second.presentation.container.querySelector<HTMLInputElement>(
      'input[aria-label="查询条件"]',
    );
    expect(remountedInput?.value).toBe('中文条件');
    expect(document.activeElement).toBe(remountedInput);
    expect(remountedInput?.selectionStart).toBe(2);
    expect(remountedInput?.selectionEnd).toBe(2);
    await store.dispose();
  });

  it('prevents a form-scoped Action before transport and renders an inline AntD error', async () => {
    const checkpoint = await generativeCheckpoint();
    const operations = checkpoint.operations.map((operation) => structuredClone(operation));
    for (const operation of operations) {
      if (!('updateComponents' in operation)) continue;
      for (const component of operation.updateComponents.components) {
        if (component.id === 'query') {
          Object.assign(component, {
            fieldKey: 'query',
            formId: 'search-form',
            required: true,
          });
        }
        if (component.id === 'submit') Object.assign(component, { formId: 'search-form' });
      }
    }
    const formCheckpoint = {
      ...checkpoint,
      checkpointDigest: await digestCheckpointOperations(operations),
      operations,
    };
    const action = vi.fn();
    const host = document.createElement('section');
    document.body.append(host);
    const store = new AtomicRendererStore(
      createDomPresentationAdapter(host),
      action,
      createGenerativeReactAntdRendererCandidateBuilder(),
    );
    const committed = await store.commit(formCheckpoint);
    const input = committed.presentation.container.querySelector<HTMLInputElement>(
      'input[aria-label="查询条件"]',
    );
    expect(input).not.toBeNull();
    if (input !== null) {
      act(() => {
        // eslint-disable-next-line @typescript-eslint/unbound-method
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
        if (setter !== undefined) Reflect.apply(setter, input, ['']);
        input.dispatchEvent(new InputEvent('input', { bubbles: true, data: '' }));
      });
    }
    act(() => committed.presentation.container.querySelector<HTMLButtonElement>('button')?.click());
    expect(action).not.toHaveBeenCalled();
    await vi.waitFor(() =>
      expect(committed.presentation.container.textContent).toContain('查询条件不能为空'),
    );
    await store.dispose();
  });

  it('maps the bounded semantic variants without exposing native Ant Design props', async () => {
    const host = document.createElement('section');
    document.body.append(host);
    const store = new AtomicRendererStore(
      createDomPresentationAdapter(host),
      undefined,
      (checkpoint, listener) => buildGenerativeReactAntdRendererCandidate(checkpoint, listener),
    );
    const committed = await store.commit(await variantCheckpoint());
    expect(committed.presentation.container.textContent).toContain('Body copy');
    expect(committed.presentation.container.textContent).toContain('Nothing here');
    expect(committed.presentation.container.textContent).toContain('12.34');
    expect(committed.presentation.container.textContent).toContain('Danger');
    expect(
      committed.presentation.container.querySelector('textarea[aria-label="Long field"]'),
    ).not.toBeNull();
    expect(
      committed.presentation.container
        .querySelector('input[aria-label="Number field"]')
        ?.getAttribute('type'),
    ).toBe('number');
    expect(
      committed.presentation.container
        .querySelector('input[aria-label="Secret field"]')
        ?.getAttribute('type'),
    ).toBe('password');
    expect(committed.presentation.container.querySelectorAll('button')).toHaveLength(2);
    await store.dispose();
  });

  it('fails closed when a checkpoint selects the historical Wire Catalog identity', async () => {
    await expect(
      buildGenerativeReactAntdRendererCandidate({
        ...(await generativeCheckpoint()),
        catalogId: 'urn:a2ui-mesh:catalog:react-antd:wire-a:1',
      }),
    ).rejects.toThrow('Unsupported Catalog');
  });
});
