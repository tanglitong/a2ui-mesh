// @vitest-environment jsdom

import { readFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';

import {
  digestCheckpointOperations,
  type A2uiServerMessage,
  type WireCheckpoint,
} from '@a2ui-mesh/contracts';
import {
  loadAndParseArtifact,
  parseFixedRecipeFixturePayload,
  parseViewDataFixturePayload,
} from '@a2ui-mesh/contracts/tooling';
import { createApp, nextTick, type App } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  AtomicVueElementRendererStore,
  MESH_GENERATIVE_VUE_ELEMENT_V2_PREVIEW_CATALOG_ID,
  MESH_GENERATIVE_VUE_ELEMENT_CATALOG_ID,
  MESH_VUE_ELEMENT_CATALOG_ID,
  PORTABLE_SOURCE_CATALOG_IDS,
  buildVueElementRendererCandidate,
  meshGenerativeVueElementCatalog,
  meshGenerativeVueElementComponents,
  meshGenerativeVueElementV2PreviewCatalog,
  meshVueElementCatalog,
  retargetCheckpointForVueElement,
  type VueElementActionListener,
  type VueElementRendererCandidate,
  type VuePresentationAdapter,
  type VueStagedPresentation,
} from './index.js';

const v2PlannedNames = [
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

async function readFixture(name: string): Promise<unknown> {
  const repositoryRoot =
    basename(process.cwd()) === 'vue-element' ? resolve(process.cwd(), '..', '..') : process.cwd();
  return JSON.parse(
    await readFile(resolve(repositoryRoot, 'docs', 'contracts', 'fixtures', name), 'utf8'),
  );
}

async function checkpoint(revision = 1, summary?: string): Promise<WireCheckpoint> {
  const recipe = await loadAndParseArtifact(
    await readFixture('wire-a-fixed-recipe-v1.json'),
    parseFixedRecipeFixturePayload,
  );
  const viewData = await loadAndParseArtifact(
    await readFixture('wire-a-view-data-v1.json'),
    parseViewDataFixturePayload,
  );
  const operations = structuredClone([...recipe.payload.messages, viewData.payload.message]);
  const data = operations[2];
  if (summary !== undefined && data !== undefined && 'updateDataModel' in data) {
    data.updateDataModel.value['summary'] = summary;
  }
  return {
    catalogId: recipe.payload.catalogId,
    checkpointDigest: await digestCheckpointOperations(operations),
    operations,
    surfaceEpoch: 1,
    surfaceId: recipe.payload.surfaceId,
    surfaceRevision: revision,
  };
}

async function redigest(checkpointValue: WireCheckpoint): Promise<WireCheckpoint> {
  return {
    ...checkpointValue,
    checkpointDigest: await digestCheckpointOperations(checkpointValue.operations),
  };
}

async function richV2Checkpoint(): Promise<WireCheckpoint> {
  const surfaceId = 'vue-v2-rich';
  const catalogId = MESH_GENERATIVE_VUE_ELEMENT_V2_PREVIEW_CATALOG_ID;
  const operations: A2uiServerMessage[] = [
    { version: 'v0.9', createSurface: { catalogId, sendDataModel: false, surfaceId } },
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
              'row',
              'list',
              'card',
              'grid',
              'divider',
              'details',
              'name',
              'accepted',
              'tags',
              'image',
              'money',
              'stepper',
              'table',
              'metric',
              'progress',
              'result',
              'empty',
            ],
          },
          {
            id: 'alert',
            component: 'Alert',
            description: '同一语义图由 Renderer 适配到宿主组件库',
            message: '动态界面已就绪',
            showIcon: false,
            tone: 'success',
          },
          {
            id: 'row',
            component: 'Row',
            align: 'end',
            children: ['row-title', 'danger', 'info', 'neutral', 'success', 'warning'],
            justify: 'spaceBetween',
            weight: 1,
          },
          { id: 'row-title', component: 'Text', text: '状态', variant: 'h3' },
          { id: 'danger', component: 'StatusBadge', label: '危险', tone: 'danger' },
          { id: 'info', component: 'StatusBadge', label: '信息', tone: 'info' },
          { id: 'neutral', component: 'StatusBadge', label: '中性', tone: 'neutral' },
          { id: 'success', component: 'StatusBadge', label: '成功', tone: 'success' },
          { id: 'warning', component: 'StatusBadge', label: '警告', tone: 'warning' },
          {
            id: 'list',
            component: 'List',
            align: 'center',
            children: ['list-a', 'list-b'],
            direction: 'horizontal',
          },
          { id: 'list-a', component: 'Text', text: '语义组件' },
          { id: 'list-b', component: 'Text', text: '双端适配' },
          { id: 'card', component: 'Card', child: 'card-text', weight: 1 },
          { id: 'card-text', component: 'Text', text: '宿主组件卡片' },
          { id: 'grid', component: 'Grid', children: ['grid-a', 'grid-b'], columns: 2 },
          { id: 'grid-a', component: 'Text', text: '菜单' },
          { id: 'grid-b', component: 'Text', text: '报价' },
          { id: 'divider', component: 'Divider', label: '订单详情' },
          {
            id: 'details',
            component: 'Descriptions',
            ariaLabel: '订单详情',
            items: [
              { label: '菜品', value: { path: '/dish' } },
              { label: '口味', value: '微辣' },
            ],
            columns: 1,
            size: 'compact',
          },
          {
            id: 'name',
            component: 'TextField',
            fieldKey: 'name',
            formId: 'semantic-form',
            format: 'plain',
            label: '名称',
            maxLength: 32,
            minLength: 2,
            required: true,
            value: { path: '/draft/name' },
            variant: 'longText',
          },
          {
            id: 'accepted',
            component: 'CheckBox',
            fieldKey: 'accepted',
            formId: 'semantic-form',
            label: '同意',
            required: true,
            value: { path: '/draft/accepted' },
          },
          {
            id: 'tags',
            component: 'ChoicePicker',
            fieldKey: 'tags',
            filterable: true,
            formId: 'semantic-form',
            label: '标签',
            maxSelections: 2,
            minSelections: 1,
            options: [
              { label: '推荐', value: 'recommended' },
              { label: '新品', value: 'new' },
            ],
            required: true,
            value: { path: '/draft/tags' },
            variant: 'multipleSelection',
          },
          {
            id: 'image',
            component: 'Image',
            alt: '菜品图片',
            assetRef: '/demo-assets/dish.svg',
          },
          {
            id: 'money',
            component: 'Money',
            amount: { path: '/amount' },
            currency: 'CNY',
            label: '应付金额',
          },
          {
            id: 'stepper',
            component: 'NumberStepper',
            label: '份数',
            max: 8,
            min: 1,
            value: { path: '/draft/quantity' },
          },
          {
            id: 'table',
            component: 'DataTable',
            ariaLabel: '运行时结果',
            columns: [
              { key: 'name', label: '名称' },
              { key: 'enabled', label: '启用' },
            ],
            emptyText: '暂无结果',
            rowKey: 'name',
            rows: [{ enabled: true, name: '语义 Catalog' }],
            size: 'compact',
          },
          {
            id: 'metric',
            component: 'Metric',
            label: '覆盖组件',
            precision: 0,
            suffix: '个',
            value: 22,
          },
          { id: 'progress', component: 'Progress', label: '进度', percent: 60, status: 'error' },
          {
            id: 'result',
            component: 'Result',
            child: 'confirm',
            status: 'success',
            title: '报价已生成',
          },
          {
            id: 'confirm',
            component: 'Button',
            child: 'confirm-label',
            action: { event: { context: {}, name: 'quote.confirm' } },
          },
          { id: 'confirm-label', component: 'Text', text: '确认报价' },
          {
            id: 'empty',
            component: 'EmptyState',
            child: 'refresh',
            description: '没有更多推荐',
          },
          {
            id: 'refresh',
            component: 'Button',
            child: 'refresh-label',
            action: { event: { context: {}, name: 'menu.refresh' } },
          },
          { id: 'refresh-label', component: 'Text', text: '刷新菜单' },
        ],
      },
    },
    {
      version: 'v0.9',
      updateDataModel: {
        path: '/',
        surfaceId,
        value: {
          amount: 5800,
          dish: '宫保鸡丁',
          draft: {
            accepted: false,
            name: '语义组件',
            quantity: 2,
            tags: ['recommended'],
          },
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

async function portableFormCheckpoint(): Promise<WireCheckpoint> {
  const surfaceId = 'vue-portable-form';
  const catalogId = MESH_GENERATIVE_VUE_ELEMENT_CATALOG_ID;
  const operations: A2uiServerMessage[] = [
    { version: 'v0.9', createSurface: { catalogId, sendDataModel: false, surfaceId } },
    {
      version: 'v0.9',
      updateComponents: {
        surfaceId,
        components: [
          {
            id: 'root',
            component: 'Column',
            children: ['taste', 'quantity', 'submit'],
          },
          {
            id: 'taste',
            component: 'ChoicePicker',
            fieldKey: 'spicyLevel',
            formId: 'food-customization',
            label: '辣度',
            minSelections: 1,
            options: [
              { label: '微辣', value: '微辣' },
              { label: '中辣', value: '中辣' },
            ],
            required: true,
            value: { path: '/draft/spicyLevel' },
            variant: 'mutuallyExclusive',
          },
          {
            id: 'quantity',
            component: 'NumberStepper',
            fieldKey: 'quantity',
            formId: 'food-customization',
            label: '份数',
            max: 4,
            min: 1,
            required: true,
            value: { path: '/draft/quantity' },
          },
          {
            id: 'submit',
            component: 'Button',
            child: 'submit-label',
            formId: 'food-customization',
            action: { event: { context: {}, name: 'quote.refresh' } },
          },
          { id: 'submit-label', component: 'Text', text: '计算报价' },
        ],
      },
    },
    {
      version: 'v0.9',
      updateDataModel: {
        path: '/',
        surfaceId,
        value: { draft: { quantity: 1, spicyLevel: [] } },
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

interface MountedPresentation extends VueStagedPresentation {
  readonly app: App;
  readonly candidate: VueElementRendererCandidate;
  readonly host: HTMLDivElement;
}

function mountedAdapter(parent: HTMLElement): VuePresentationAdapter<MountedPresentation> {
  return {
    stage(candidate) {
      const host = document.createElement('div');
      host.hidden = true;
      parent.append(host);
      const app = createApp(candidate.component);
      try {
        app.mount(host);
      } catch (error) {
        app.unmount();
        host.remove();
        throw error;
      }
      return { app, candidate, host, id: candidate.checkpoint.checkpointDigest };
    },
    swap(staged, previous) {
      if (previous !== undefined) previous.host.hidden = true;
      staged.host.hidden = false;
    },
    discard(staged) {
      staged.app.unmount();
      staged.host.remove();
    },
  };
}

interface FakePresentation extends VueStagedPresentation {
  readonly candidate: VueElementRendererCandidate;
}

function fakeAdapter(failure: 'mount' | 'none' | 'swap' = 'none') {
  const discarded: string[] = [];
  let failedDiscardId: string | undefined;
  const adapter: VuePresentationAdapter<FakePresentation> = {
    stage(candidate) {
      if (failure === 'mount') throw new Error('injected mount failure');
      return { candidate, id: candidate.checkpoint.checkpointDigest };
    },
    swap() {
      if (failure === 'swap') throw new Error('injected swap failure');
    },
    discard(staged) {
      discarded.push(staged.id);
      if (staged.id === failedDiscardId) throw new Error('injected discard failure');
    },
  };
  return {
    adapter,
    discarded,
    failDiscard(id: string) {
      failedDiscardId = id;
    },
  };
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('Vue and Element Plus Catalog Runtime', () => {
  it('implements and activates every planned V2 capability after renderer parity', () => {
    expect(v2PlannedNames.every((name) => name in meshGenerativeVueElementComponents)).toBe(true);
    expect([...meshGenerativeVueElementV2PreviewCatalog.components.keys()].slice(-10)).toEqual(
      v2PlannedNames,
    );
    expect([...meshGenerativeVueElementCatalog.components.keys()].slice(-10)).toEqual(
      v2PlannedNames,
    );
  });

  it('keeps portable form rule schemas equivalent to the React Catalog boundary', () => {
    const choice = meshGenerativeVueElementCatalog.components.get('ChoicePicker')?.schema;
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
  });

  it('blocks invalid form Actions, reacts to safe errors and permits one valid submit', async () => {
    const listener = vi.fn<VueElementActionListener>();
    const candidate = await buildVueElementRendererCandidate(
      await portableFormCheckpoint(),
      listener,
    );
    const host = document.createElement('section');
    document.body.append(host);
    const app = createApp(candidate.component);
    app.mount(host);
    await nextTick();

    const submit = [...host.querySelectorAll<HTMLButtonElement>('button')].find(
      (button) => button.textContent === '计算报价',
    );
    submit?.click();
    await nextTick();
    expect(listener).not.toHaveBeenCalled();
    expect(host.textContent).toContain('请选择辣度');

    candidate.formValidation.setFieldErrors('food-customization', 'spicyLevel', ['该口味已售罄']);
    await nextTick();
    expect(host.textContent).toContain('该口味已售罄');

    candidate.surface.dataModel.set('/draft/spicyLevel', ['中辣']);
    await nextTick();
    expect(host.textContent).not.toContain('该口味已售罄');
    submit?.click();
    await vi.waitFor(() => expect(listener).toHaveBeenCalledOnce());

    app.unmount();
    candidate.processor.model.dispose();
  });

  it('renders the rich V2 semantic hierarchy and preserves standard Action boundaries', async () => {
    const listener = vi.fn<VueElementActionListener>();
    const candidate = await buildVueElementRendererCandidate(await richV2Checkpoint(), listener);
    const host = document.createElement('section');
    document.body.append(host);
    const app = createApp(candidate.component);
    app.mount(host);
    await nextTick();
    expect(host.textContent).toContain('动态界面已就绪');
    expect(host.textContent).toContain('宫保鸡丁');
    expect(host.textContent).toContain('报价已生成');
    expect(host.querySelector('img[alt="菜品图片"]')).not.toBeNull();
    expect(host.querySelector('input[aria-label="份数"]')).not.toBeNull();
    const confirm = [...host.querySelectorAll('button')].find(
      (button) => button.textContent === '确认报价',
    );
    confirm?.click();
    await vi.waitFor(() => expect(listener).toHaveBeenCalledOnce());
    app.unmount();
    candidate.processor.model.dispose();
  });
  it('registers the reviewed semantic component intersection under the X0 identity', () => {
    expect(meshVueElementCatalog.id).toBe(MESH_VUE_ELEMENT_CATALOG_ID);
    expect([...meshVueElementCatalog.components.keys()]).toEqual(['Button', 'Column', 'Text']);
    expect([...meshVueElementCatalog.functions.keys()]).toEqual([]);
    expect(PORTABLE_SOURCE_CATALOG_IDS).toEqual([
      'urn:a2ui-mesh:catalog:react-antd:wire-a:1',
      'urn:a2ui-mesh:catalog:react-antd:generative-g3:1',
    ]);
  });

  it('retargets a validated portable Checkpoint without mutating the source', async () => {
    const source = await checkpoint();
    const target = await retargetCheckpointForVueElement(source);
    expect(source.catalogId).toBe('urn:a2ui-mesh:catalog:react-antd:wire-a:1');
    expect(target.catalogId).toBe(MESH_VUE_ELEMENT_CATALOG_ID);
    expect(target.checkpointDigest).not.toBe(source.checkpointDigest);
    const create = target.operations[0];
    expect(
      create !== undefined && 'createSurface' in create && create.createSurface.catalogId,
    ).toBe(MESH_VUE_ELEMENT_CATALOG_ID);
    await expect(retargetCheckpointForVueElement(target)).resolves.toEqual(target);
  });

  it('renders bindings with Element Plus, reacts to DataModel changes and emits official actions', async () => {
    const listener = vi.fn<VueElementActionListener>();
    const candidate = await buildVueElementRendererCandidate(await checkpoint(), listener);
    const host = document.createElement('section');
    document.body.append(host);
    const app = createApp(candidate.component);
    app.mount(host);
    await nextTick();

    expect(host.querySelector('h3')?.textContent).toBe('Wire A 固定结果');
    expect(host.textContent).toContain('该界面仅验证标准协议、固定组件树和 Action 往返');
    const button = host.querySelector<HTMLButtonElement>('button');
    expect(button?.textContent).toBe('继续');
    button?.click();
    await vi.waitFor(() => expect(listener).toHaveBeenCalledOnce());
    expect(listener.mock.calls[0]?.[0]).toMatchObject({
      context: { selection: 'wire-a-choice' },
      name: 'wire.continue',
      sourceComponentId: 'continue',
      surfaceId: candidate.surface.id,
    });

    candidate.surface.dataModel.set('/summary', '响应式结果');
    await nextTick();
    expect(host.textContent).toContain('响应式结果');
    app.unmount();
    expect(host.childElementCount).toBe(0);
    expect(() => candidate.surface.dataModel.set('/summary', '卸载后不再渲染')).not.toThrow();
    candidate.processor.model.dispose();
  });

  it('rejects unknown Catalog, component, dangling graph, missing binding and envelope drift', async () => {
    const base = await checkpoint();
    await expect(
      buildVueElementRendererCandidate({ ...base, catalogId: 'urn:unknown:catalog' }),
    ).rejects.toThrow('Unsupported Catalog');
    await expect(
      buildVueElementRendererCandidate({ ...base, checkpointDigest: '0'.repeat(64) }),
    ).rejects.toThrow('Checkpoint digest mismatch');

    const unknown = structuredClone(base);
    const unknownUpdate = unknown.operations[1];
    if (unknownUpdate === undefined || !('updateComponents' in unknownUpdate)) {
      throw new Error('invalid fixture');
    }
    (unknownUpdate.updateComponents.components[1] as { component: string }).component =
      'RemoteWidget';
    await expect(buildVueElementRendererCandidate(await redigest(unknown))).rejects.toThrow(
      'is not in the Catalog',
    );

    const dangling = structuredClone(base);
    const danglingUpdate = dangling.operations[1];
    if (danglingUpdate === undefined || !('updateComponents' in danglingUpdate)) {
      throw new Error('invalid fixture');
    }
    const root = danglingUpdate.updateComponents.components[0];
    if (root?.component !== 'Column') throw new Error('invalid fixture');
    if (!Array.isArray(root.children)) throw new Error('invalid fixture');
    root.children.push('missing');
    await expect(buildVueElementRendererCandidate(await redigest(dangling))).rejects.toThrow(
      'dangling component reference',
    );

    const missingBinding = structuredClone(base);
    const bindingUpdate = missingBinding.operations[1];
    if (bindingUpdate === undefined || !('updateComponents' in bindingUpdate)) {
      throw new Error('invalid fixture');
    }
    const title = bindingUpdate.updateComponents.components[1];
    if (
      title?.component !== 'Text' ||
      !('text' in title) ||
      title.text === null ||
      typeof title.text !== 'object' ||
      !('path' in title.text)
    ) {
      throw new Error('invalid fixture');
    }
    title.text.path = '/not-present';
    await expect(buildVueElementRendererCandidate(await redigest(missingBinding))).rejects.toThrow(
      'does not resolve',
    );

    const mismatch = await retargetCheckpointForVueElement(base);
    const mismatchCreate = mismatch.operations[0];
    if (mismatchCreate === undefined || !('createSurface' in mismatchCreate)) {
      throw new Error('invalid fixture');
    }
    mismatchCreate.createSurface.catalogId = 'urn:wrong:catalog';
    await expect(buildVueElementRendererCandidate(await redigest(mismatch))).rejects.toThrow(
      'Catalog identities differ',
    );
  });

  it('rejects foreign Surface operations and sendDataModel before mounting', async () => {
    const foreign = await checkpoint();
    const data = foreign.operations[2];
    if (data === undefined || !('updateDataModel' in data)) throw new Error('invalid fixture');
    data.updateDataModel.surfaceId = 'foreign';
    await expect(buildVueElementRendererCandidate(await redigest(foreign))).rejects.toThrow(
      'unexpected Surface',
    );

    const sendData = await checkpoint();
    const create = sendData.operations[0] as unknown as {
      createSurface: { sendDataModel: boolean };
    };
    create.createSurface.sendDataModel = true;
    await expect(
      buildVueElementRendererCandidate({
        ...sendData,
        checkpointDigest: await digestCheckpointOperations(sendData.operations),
      }),
    ).rejects.toThrow('sendDataModel');
  });
});

describe('atomic Vue Last-Known-Good store', () => {
  it('mounts, swaps, disposes and preserves the prior presentation on failed apply', async () => {
    const host = document.createElement('section');
    document.body.append(host);
    const adapter = mountedAdapter(host);
    const store = new AtomicVueElementRendererStore(adapter);
    const first = await store.commit(await checkpoint());
    expect(first.presentation.host.hidden).toBe(false);
    const second = await store.commit(await checkpoint(2, '第二版'));
    expect(first.presentation.host.isConnected).toBe(false);
    expect(second.presentation.host.textContent).toContain('第二版');
    await expect(
      store.commit({ ...(await checkpoint(3)), catalogId: 'urn:unknown:catalog' }),
    ).rejects.toThrow('Unsupported Catalog');
    expect(store.active).toBe(second);
    await store.dispose();
    expect(host.childElementCount).toBe(0);
    await expect(store.dispose()).resolves.toBeUndefined();
  });

  it('rejects stale and conflicting Checkpoints while treating exact replay as idempotent', async () => {
    const { adapter, discarded } = fakeAdapter();
    const store = new AtomicVueElementRendererStore(adapter);
    const current = await store.commit(await checkpoint(2));
    const replay = await store.commit(await checkpoint(2));
    expect(replay).toBe(current);
    expect(discarded).toHaveLength(0);
    await expect(store.commit(await checkpoint(1))).rejects.toThrow('Stale Checkpoint');
    await expect(store.commit(await checkpoint(2, 'conflict'))).rejects.toThrow(
      'Checkpoint digest conflict',
    );
    expect(store.active).toBe(current);
    await store.dispose();
  });

  it.each(['mount', 'swap'] as const)('discards only the failed %s candidate', async (phase) => {
    const successful = fakeAdapter();
    const store = new AtomicVueElementRendererStore(successful.adapter);
    const current = await store.commit(await checkpoint());
    const failed = fakeAdapter(phase);
    Object.assign(successful.adapter, failed.adapter);
    await expect(store.commit(await checkpoint(2))).rejects.toThrow(`injected ${phase} failure`);
    expect(store.active).toBe(current);
    expect(successful.discarded).not.toContain(current.presentation.id);
    if (phase === 'swap') expect(failed.discarded).toHaveLength(1);
    await store.dispose();
  });

  it('keeps the new commit successful when retiring the previous presentation fails', async () => {
    const harness = fakeAdapter();
    const cleanupError = vi.fn();
    const store = new AtomicVueElementRendererStore(
      harness.adapter,
      undefined,
      undefined,
      cleanupError,
    );
    const first = await store.commit(await checkpoint());
    harness.failDiscard(first.presentation.id);

    const second = await store.commit(await checkpoint(2, 'retirement failure candidate'));

    expect(store.active).toBe(second);
    expect(cleanupError).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'injected discard failure' }),
    );
    expect(store.cleanupErrors).toHaveLength(1);
  });
});
