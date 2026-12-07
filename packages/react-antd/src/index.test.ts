// @vitest-environment jsdom

import { readFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';

import { digestCheckpointOperations, type WireCheckpoint } from '@a2ui-mesh/contracts';
import {
  loadAndParseArtifact,
  parseFixedRecipeFixturePayload,
  parseViewDataFixturePayload,
} from '@a2ui-mesh/contracts/tooling';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  AtomicRendererStore,
  MESH_WIRE_A_CATALOG_ID,
  buildKnownReactAntdRendererCandidate,
  buildRendererCandidate,
  createDomPresentationAdapter,
  meshReactAntdCatalog,
  type MeshActionListener,
  type PresentationAdapter,
  type RendererCandidate,
  type StagedPresentation,
} from './index.js';

async function readFixture(name: string): Promise<unknown> {
  const repositoryRoot =
    basename(process.cwd()) === 'react-antd' ? resolve(process.cwd(), '..', '..') : process.cwd();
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
    surfaceId: recipe.payload.surfaceId,
    catalogId: recipe.payload.catalogId,
    surfaceEpoch: 1,
    surfaceRevision: revision,
    checkpointDigest: await digestCheckpointOperations(operations),
    operations,
  };
}

async function withPresentationVariants(revision: number): Promise<WireCheckpoint> {
  const candidate = await checkpoint(revision);
  const update = candidate.operations[1];
  if (update === undefined || !('updateComponents' in update)) throw new Error('invalid fixture');
  const [root, title, , label, button] = update.updateComponents.components;
  if (
    root?.component !== 'Column' ||
    title?.component !== 'Text' ||
    label?.component !== 'Text' ||
    button?.component !== 'Button'
  ) {
    throw new Error('invalid fixture');
  }
  title.variant = 'body';
  delete button.variant;
  delete label.variant;
  candidate.checkpointDigest = await digestCheckpointOperations(candidate.operations);
  return candidate;
}

interface FakePresentation extends StagedPresentation {
  candidate: RendererCandidate;
}

function fakeAdapter(fail: 'none' | 'mount' | 'swap' = 'none'): {
  adapter: PresentationAdapter<FakePresentation>;
  discarded: string[];
  failDiscard(id: string): void;
} {
  const discarded: string[] = [];
  let failedDiscardId: string | undefined;
  return {
    discarded,
    failDiscard(id) {
      failedDiscardId = id;
    },
    adapter: {
      stage(candidate) {
        if (fail === 'mount') throw new Error('injected mount failure');
        return { id: candidate.checkpoint.checkpointDigest, candidate };
      },
      swap() {
        if (fail === 'swap') throw new Error('injected swap failure');
      },
      discard(staged) {
        discarded.push(staged.id);
        if (staged.id === failedDiscardId) throw new Error('injected discard failure');
      },
    },
  };
}

afterEach(() => {
  document.body.replaceChildren();
  document.head.querySelectorAll('style[data-rc-order]').forEach((style) => style.remove());
});

describe('React-AntD Catalog runtime', () => {
  it('registers only the reviewed semantic components under the stable Catalog identity', () => {
    expect(meshReactAntdCatalog.id).toBe(MESH_WIRE_A_CATALOG_ID);
    expect([...meshReactAntdCatalog.components.keys()]).toEqual(['Button', 'Column', 'Text']);
    expect([...meshReactAntdCatalog.functions.keys()]).toEqual([]);
  });

  it('renders the frozen A2UI Surface with scoped overlay, accessibility and focus handoff', async () => {
    const host = document.createElement('section');
    document.body.append(host);
    const store = new AtomicRendererStore(createDomPresentationAdapter(host));

    const first = await store.commit(await checkpoint());
    expect(first.presentation.container.hidden).toBe(false);
    expect(first.presentation.container.inert).toBe(false);
    expect(first.presentation.overlayRoot.parentElement).toBe(first.presentation.container);
    expect(first.presentation.container.querySelector('h3')?.textContent).toBe('Wire A 固定结果');
    expect(first.presentation.container.querySelector('button')?.textContent).toBe('继续');
    expect(document.body.style.overflow).toBe('');

    const button = first.presentation.container.querySelector<HTMLButtonElement>(
      '[data-a2ui-component-id="continue"]',
    );
    button?.focus();
    expect(document.activeElement).toBe(button);

    const second = await store.commit(await checkpoint(2, '第二版结果'));
    expect(host.querySelectorAll('[data-a2ui-state="committed"]')).toHaveLength(1);
    expect(second.presentation.container.textContent).toContain('第二版结果');
    expect(document.activeElement?.getAttribute('data-a2ui-component-id')).toBe('continue');
    expect(first.presentation.container.isConnected).toBe(false);

    const third = await store.commit(await withPresentationVariants(3));
    expect(third.presentation.container.querySelector('h3')).toBeNull();
    expect(third.presentation.container.querySelector('button')?.className).toContain('default');
    await store.dispose();
    expect(host.childElementCount).toBe(0);
  });

  it('maps an installed semantic theme without exposing AntD props and validates Catalog selection', async () => {
    const host = document.createElement('section');
    document.body.append(host);
    const profile = {
      colorScheme: 'dark' as const,
      density: 'compact' as const,
      locale: 'en-US' as const,
      tokens: {
        accent: '#1677ff',
        borderRadius: 4,
        danger: '#ff4d4f',
        surface: '#141414',
        text: '#ffffff',
      },
    };
    const store = new AtomicRendererStore(
      createDomPresentationAdapter(host, profile),
      undefined,
      buildKnownReactAntdRendererCandidate,
    );
    const committed = await store.commit(await checkpoint());
    expect(committed.presentation.container.lang).toBe('en-US');
    expect(committed.presentation.overlayRoot.parentElement).toBe(committed.presentation.container);
    const themeScope = committed.presentation.container.dataset['a2uiAntdThemeScope'];
    expect(committed.presentation.container.style.color).toBe('rgb(255, 255, 255)');
    expect(themeScope).toMatch(/^a2ui-surface-[0-9a-f]+$/u);
    expect(themeScope).not.toContain(':');
    expect(committed.presentation.container.querySelector('.ant-btn')?.classList).toContain(
      themeScope,
    );
    expect(
      committed.presentation.container.querySelector<HTMLElement>('.ant-btn .ant-typography')?.style
        .color,
    ).toBe('inherit');
    expect(document.head.textContent).toContain(`.${themeScope}{--ant-blue:`);
    expect(document.head.textContent).toContain('--ant-control-height:');

    await expect(
      buildKnownReactAntdRendererCandidate({
        ...(await checkpoint(2)),
        catalogId: 'urn:unknown:catalog',
      }),
    ).rejects.toThrow('Unsupported Catalog');
    expect(() =>
      createDomPresentationAdapter(host, {
        ...profile,
        tokens: { ...profile.tokens, accent: 'red' },
      }),
    ).toThrow('canonical six-digit hex');
    expect(() =>
      createDomPresentationAdapter(host, {
        ...profile,
        tokens: { ...profile.tokens, borderRadius: -1 },
      }),
    ).toThrow('border radius');
    await store.dispose();
  });

  it('rolls a staged presentation back when the visible swap is interrupted', async () => {
    const host = document.createElement('section');
    document.body.append(host);
    const adapter = createDomPresentationAdapter(host);
    const candidate = await buildRendererCandidate(await checkpoint());
    const staged = await adapter.stage(candidate);
    Object.defineProperty(staged.container, 'hidden', {
      configurable: true,
      get: () => true,
      set: (value: boolean) => {
        if (!value) throw new Error('swap exploded');
      },
    });
    expect(() => adapter.swap(staged, undefined)).toThrow('swap exploded');
    await adapter.discard(staged);
    candidate.processor.model.dispose();
  });
});

describe('atomic Last-Known-Good commit', () => {
  it('keeps the active presentation when candidate apply fails', async () => {
    const { adapter } = fakeAdapter();
    const store = new AtomicRendererStore(adapter);
    const current = await store.commit(await checkpoint());
    const invalid = { ...(await checkpoint(2)), catalogId: 'urn:a2ui-mesh:catalog:unknown' };
    await expect(store.commit(invalid)).rejects.toThrow('Unsupported Catalog');
    expect(store.active).toBe(current);
  });

  it.each(['mount', 'swap'] as const)(
    'keeps and does not dispose LKG on %s failure',
    async (phase) => {
      const firstAdapter = fakeAdapter();
      const store = new AtomicRendererStore(firstAdapter.adapter);
      const current = await store.commit(await checkpoint());
      const failure = fakeAdapter(phase);
      Object.assign(firstAdapter.adapter, failure.adapter);

      await expect(store.commit(await checkpoint(2, `${phase} candidate`))).rejects.toThrow(
        `injected ${phase} failure`,
      );
      expect(store.active).toBe(current);
      expect(firstAdapter.discarded).not.toContain(current.presentation.id);
      if (phase === 'swap') expect(failure.discarded).toHaveLength(1);
    },
  );

  it('keeps the new commit successful when retiring the previous presentation fails', async () => {
    const harness = fakeAdapter();
    const cleanupError = vi.fn();
    const store = new AtomicRendererStore(harness.adapter, undefined, undefined, cleanupError);
    const first = await store.commit(await checkpoint());
    harness.failDiscard(first.presentation.id);

    const second = await store.commit(await checkpoint(2, 'retirement failure candidate'));

    expect(store.active).toBe(second);
    expect(cleanupError).toHaveBeenCalledWith(
      expect.objectContaining({ message: 'injected discard failure' }),
    );
    expect(store.cleanupErrors).toHaveLength(1);
  });

  it('forwards only official Surface actions to the supplied listener', async () => {
    const listener = vi.fn<(action: Parameters<MeshActionListener>[0]) => void>();
    const { adapter } = fakeAdapter();
    const store = new AtomicRendererStore(adapter, listener);
    const committed = await store.commit(await checkpoint());
    await committed.candidate.surface.dispatchAction(
      { event: { name: 'wire.continue', context: { selection: 'wire-a-choice' } } },
      'continue',
    );
    expect(listener).toHaveBeenCalledOnce();
    const action = listener.mock.calls[0]?.[0];
    expect(action).toMatchObject({
      name: 'wire.continue',
      surfaceId: 'wire-a-surface',
      sourceComponentId: 'continue',
      context: { selection: 'wire-a-choice' },
    });
    expect(typeof action?.timestamp).toBe('string');
  });

  it('disposes idempotently and rejects a valid envelope that never creates its Surface', async () => {
    const { adapter } = fakeAdapter();
    const store = new AtomicRendererStore(adapter);
    await store.dispose();
    const missing = await checkpoint();
    missing.operations = [];
    missing.checkpointDigest = await digestCheckpointOperations(missing.operations);
    await expect(store.commit(missing)).rejects.toThrow('must create exactly one Surface');
  });
});
