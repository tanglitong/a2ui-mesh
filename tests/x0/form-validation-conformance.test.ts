// @vitest-environment jsdom

import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { createApp, nextTick } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  digestCheckpointOperations,
  type A2uiServerMessage,
  type WireCheckpoint,
} from '../../packages/contracts/src/index.js';
import {
  MESH_GENERATIVE_G3_CATALOG_ID,
  buildGenerativeReactAntdRendererCandidate,
  type MeshActionListener,
} from '../../packages/react-antd/src/index.js';
import {
  buildVueElementRendererCandidate,
  type VueElementActionListener,
} from '../../packages/vue-element/src/index.js';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

async function formCheckpoint(): Promise<WireCheckpoint> {
  const surfaceId = 'cross-renderer-form';
  const operations: A2uiServerMessage[] = [
    {
      version: 'v0.9',
      createSurface: {
        catalogId: MESH_GENERATIVE_G3_CATALOG_ID,
        sendDataModel: false,
        surfaceId,
      },
    },
    {
      version: 'v0.9',
      updateComponents: {
        surfaceId,
        components: [
          { id: 'root', component: 'Column', children: ['taste', 'submit'] },
          {
            id: 'taste',
            component: 'ChoicePicker',
            fieldKey: 'spicyLevel',
            formId: 'food-customization',
            label: '辣度',
            minSelections: 1,
            options: [{ label: '中辣', value: '中辣' }],
            required: true,
            value: { path: '/draft/spicyLevel' },
            variant: 'mutuallyExclusive',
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
        value: { draft: { spicyLevel: [] } },
      },
    },
  ];
  return {
    catalogId: MESH_GENERATIVE_G3_CATALOG_ID,
    checkpointDigest: await digestCheckpointOperations(operations),
    operations,
    surfaceEpoch: 1,
    surfaceId,
    surfaceRevision: 1,
  };
}

beforeEach(() => {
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
});

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe('portable form behavior conformance', () => {
  it('blocks the same invalid Action and emits the same valid Action in React and Vue', async () => {
    const checkpoint = await formCheckpoint();
    const reactActions = vi.fn<MeshActionListener>();
    const vueActions = vi.fn<VueElementActionListener>();
    const reactCandidate = await buildGenerativeReactAntdRendererCandidate(
      checkpoint,
      reactActions,
    );
    const vueCandidate = await buildVueElementRendererCandidate(checkpoint, vueActions);
    const reactHost = document.createElement('section');
    const vueHost = document.createElement('section');
    document.body.append(reactHost, vueHost);
    const reactRoot = createRoot(reactHost);
    const vueApp = createApp(vueCandidate.component);
    act(() => reactRoot.render(reactCandidate.element));
    vueApp.mount(vueHost);
    await nextTick();

    act(() => reactHost.querySelector<HTMLButtonElement>('button')?.click());
    vueHost.querySelector<HTMLButtonElement>('button')?.click();
    await nextTick();
    expect(reactActions).not.toHaveBeenCalled();
    expect(vueActions).not.toHaveBeenCalled();
    expect(reactHost.textContent).toContain('请选择辣度');
    expect(vueHost.textContent).toContain('请选择辣度');

    await act(() => reactCandidate.surface.dataModel.set('/draft/spicyLevel', ['中辣']));
    vueCandidate.surface.dataModel.set('/draft/spicyLevel', ['中辣']);
    await nextTick();
    act(() => reactHost.querySelector<HTMLButtonElement>('button')?.click());
    vueHost.querySelector<HTMLButtonElement>('button')?.click();
    await vi.waitFor(() => {
      expect(reactActions).toHaveBeenCalledOnce();
      expect(vueActions).toHaveBeenCalledOnce();
    });
    expect(vueActions.mock.calls[0]?.[0]).toMatchObject({ name: 'quote.refresh' });
    expect(reactActions.mock.calls[0]?.[0]).toMatchObject({ name: 'quote.refresh' });

    act(() => reactRoot.unmount());
    vueApp.unmount();
    reactCandidate.processor.model.dispose();
    vueCandidate.processor.model.dispose();
  });
});
