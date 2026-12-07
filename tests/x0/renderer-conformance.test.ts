// @vitest-environment jsdom

import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

import {
  digestCheckpointOperations,
  loadContentAddressedArtifact,
  parseA2uiServerMessage,
  type WireCheckpoint,
} from '../../packages/contracts/src/index.js';
import {
  AtomicRendererStore,
  buildGenerativeReactAntdRendererCandidate,
  buildRendererCandidate,
  meshGenerativeReactAntdCatalog,
  meshGenerativeReactAntdComponents,
  type MeshActionListener,
  type PresentationAdapter,
  type RendererCandidate,
  type StagedPresentation,
} from '../../packages/react-antd/src/index.js';
import {
  AtomicVueElementRendererStore,
  buildVueElementRendererCandidate,
  meshGenerativeVueElementCatalog,
  meshGenerativeVueElementComponents,
  type VueElementActionListener,
  type VueElementRendererCandidate,
  type VuePresentationAdapter,
  type VueStagedPresentation,
} from '../../packages/vue-element/src/index.js';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import { createApp, nextTick, type App } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

function findRepositoryRoot(start: string): string {
  let current = resolve(start);
  while (!existsSync(resolve(current, 'pnpm-workspace.yaml'))) {
    const parent = dirname(current);
    if (parent === current) throw new Error('Cannot locate the a2ui-mesh workspace root');
    current = parent;
  }
  return current;
}

const repositoryRoot = findRepositoryRoot(process.cwd());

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

async function json(path: string): Promise<unknown> {
  return JSON.parse(await readFile(resolve(repositoryRoot, path), 'utf8'));
}

interface RendererFixture {
  readonly fixtureId: string;
  readonly surfaceId: string;
  readonly expectedSemantics: readonly string[];
  readonly operations: readonly unknown[];
}

interface RendererFixtureArtifact {
  readonly ref: string;
  readonly payloadDigest: string;
  readonly payload: {
    readonly catalogId: string;
    readonly checkpoints: readonly RendererFixture[];
  };
}

async function rendererFixtureArtifact(): Promise<RendererFixtureArtifact> {
  const value = (await json(
    'tests/fixtures/conformance/renderer-checkpoints-v1.json',
  )) as RendererFixtureArtifact;
  return (await loadContentAddressedArtifact(value)) as unknown as RendererFixtureArtifact;
}

async function checkpointFromFixture(
  fixtureId: string,
  revision = 1,
): Promise<{ readonly checkpoint: WireCheckpoint; readonly expectedSemantics: readonly string[] }> {
  const artifact = await rendererFixtureArtifact();
  const fixture = artifact.payload.checkpoints.find(
    (candidate) => candidate.fixtureId === fixtureId,
  );
  if (fixture === undefined) throw new Error(`Unknown conformance fixture ${fixtureId}`);
  const operations = fixture.operations.map((message, index) =>
    parseA2uiServerMessage(message, `rendererFixture/${fixtureId}/operations/${index}`),
  );
  return {
    checkpoint: {
      catalogId: artifact.payload.catalogId,
      checkpointDigest: await digestCheckpointOperations(operations),
      operations,
      surfaceEpoch: 1,
      surfaceId: fixture.surfaceId,
      surfaceRevision: revision,
    },
    expectedSemantics: fixture.expectedSemantics,
  };
}

interface MountedReact {
  readonly host: HTMLElement;
  readonly root: Root;
}

interface MountedVue {
  readonly app: App;
  readonly host: HTMLElement;
}

function mountReact(candidate: RendererCandidate): MountedReact {
  const host = document.createElement('section');
  document.body.append(host);
  const root = createRoot(host);
  act(() => {
    root.render(candidate.element);
  });
  return { host, root };
}

async function mountVue(candidate: VueElementRendererCandidate): Promise<MountedVue> {
  const host = document.createElement('section');
  document.body.append(host);
  const app = createApp(candidate.component);
  app.mount(host);
  await nextTick();
  return { app, host };
}

function semanticSnapshot(host: HTMLElement): readonly string[] {
  return [...host.querySelectorAll<HTMLElement>('[data-a2ui-component-id]')].map((element) => {
    const disabled = element instanceof HTMLButtonElement && element.disabled ? ':disabled' : '';
    return `${element.dataset['a2uiComponentId']}${disabled}:${element.textContent?.trim() ?? ''}`;
  });
}

function semanticAction(
  action: Parameters<MeshActionListener>[0],
): Omit<typeof action, 'timestamp'> {
  const { timestamp: _timestamp, ...semantic } = action;
  void _timestamp;
  return semantic;
}

function collectionCheckpoint(revision = 1): Promise<WireCheckpoint> {
  return checkpointFromFixture('collection-relative-binding', revision).then(
    ({ checkpoint }) => checkpoint,
  );
}

async function redigest(checkpoint: WireCheckpoint): Promise<WireCheckpoint> {
  return {
    ...checkpoint,
    checkpointDigest: await digestCheckpointOperations(checkpoint.operations),
  };
}

interface ReactHandle extends StagedPresentation {
  readonly candidate: RendererCandidate;
}

interface VueHandle extends VueStagedPresentation {
  readonly candidate: VueElementRendererCandidate;
}

function reactAdapter(): PresentationAdapter<ReactHandle> {
  return {
    discard: () => undefined,
    stage: (candidate) => ({ candidate, id: candidate.checkpoint.checkpointDigest }),
    swap: () => undefined,
  };
}

function vueAdapter(): VuePresentationAdapter<VueHandle> {
  return {
    discard: () => undefined,
    stage: (candidate) => ({ candidate, id: candidate.checkpoint.checkpointDigest }),
    swap: () => undefined,
  };
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('X0 shared React/AntD and Vue/Element conformance', () => {
  it('accepts and rejects the same V2 semantic prop fixtures in both renderers', () => {
    const fixtures: Readonly<
      Record<string, { readonly invalid: unknown; readonly valid: unknown }>
    > = {
      Alert: {
        valid: { message: 'Ready', tone: 'success' },
        invalid: { message: 'Ready', tone: 'purple' },
      },
      Descriptions: {
        valid: { ariaLabel: 'Details', items: [{ label: 'Name', value: 'Alice' }] },
        invalid: { ariaLabel: '', items: [] },
      },
      Divider: { valid: { orientation: 'left' }, invalid: { orientation: 'top' } },
      EmptyState: {
        valid: { child: 'retry', description: 'No data' },
        invalid: { description: 'No data' },
      },
      Grid: {
        valid: { children: ['a', 'b'], columns: 2 },
        invalid: { children: [], columns: 8 },
      },
      Image: {
        valid: { alt: 'Dish', assetRef: '/demo-assets/dish.svg' },
        invalid: { alt: 'Dish', assetRef: 'https://example.com/dish.png' },
      },
      Money: {
        valid: { amount: 5800, currency: 'CNY' },
        invalid: { amount: 58.5, currency: 'yuan' },
      },
      NumberStepper: {
        valid: { label: 'Quantity', max: 8, min: 1, value: { path: '/quantity' } },
        invalid: { label: '', max: 8, min: 1, value: { path: '/quantity' } },
      },
      Progress: { valid: { percent: 68 }, invalid: { percent: 101 } },
      Result: {
        valid: { child: 'next', status: 'success', title: 'Done' },
        invalid: { status: 'success', title: 'Done' },
      },
    };
    expect([...meshGenerativeVueElementCatalog.components.keys()]).toEqual([
      ...meshGenerativeReactAntdCatalog.components.keys(),
    ]);
    for (const name of meshGenerativeReactAntdCatalog.components.keys()) {
      expect(
        meshGenerativeVueElementCatalog.components.get(name)?.schema,
        `${name} shared schema identity`,
      ).toBe(meshGenerativeReactAntdCatalog.components.get(name)?.schema);
    }
    for (const [name, fixture] of Object.entries(fixtures)) {
      const react =
        meshGenerativeReactAntdComponents[name as keyof typeof meshGenerativeReactAntdComponents];
      const vue =
        meshGenerativeVueElementComponents[name as keyof typeof meshGenerativeVueElementComponents];
      expect(react?.schema.safeParse(fixture.valid).success, `${name} React valid`).toBe(true);
      expect(vue?.schema.safeParse(fixture.valid).success, `${name} Vue valid`).toBe(true);
      expect(react?.schema.safeParse(fixture.invalid).success, `${name} React invalid`).toBe(false);
      expect(vue?.schema.safeParse(fixture.invalid).success, `${name} Vue invalid`).toBe(false);
    }
  });

  it('renders the same neutral semantic surfaces and Actions', async () => {
    for (const fixtureId of ['minimal-surface', 'collection-relative-binding']) {
      const fixture = await checkpointFromFixture(fixtureId);
      const reactActions = vi.fn<MeshActionListener>();
      const vueActions = vi.fn<VueElementActionListener>();
      const reactCandidate = await buildRendererCandidate(fixture.checkpoint, reactActions);
      const vueCandidate = await buildVueElementRendererCandidate(fixture.checkpoint, vueActions);
      const react = mountReact(reactCandidate);
      const vue = await mountVue(vueCandidate);

      expect(semanticSnapshot(vue.host), fixtureId).toEqual(semanticSnapshot(react.host));
      expect(semanticSnapshot(react.host), fixtureId).toEqual(fixture.expectedSemantics);
      const reactButton = react.host.querySelector<HTMLButtonElement>('button');
      const vueButton = vue.host.querySelector<HTMLButtonElement>('button');
      reactButton?.click();
      vueButton?.click();
      await vi.waitFor(() => {
        expect(reactActions).toHaveBeenCalled();
        expect(vueActions).toHaveBeenCalled();
      });
      const reactAction = reactActions.mock.calls[0]?.[0];
      const vueAction = vueActions.mock.calls[0]?.[0];
      if (reactAction === undefined || vueAction === undefined) throw new Error('missing action');
      expect(semanticAction(vueAction)).toEqual(semanticAction(reactAction));

      act(() => react.root.unmount());
      vue.app.unmount();
      reactCandidate.processor.model.dispose();
      vueCandidate.processor.model.dispose();
    }
  });

  it('resolves collection-relative bindings and Actions identically', async () => {
    const checkpoint = await collectionCheckpoint();
    const reactActions = vi.fn<MeshActionListener>();
    const vueActions = vi.fn<VueElementActionListener>();
    const reactCandidate = await buildRendererCandidate(checkpoint, reactActions);
    const vueCandidate = await buildVueElementRendererCandidate(checkpoint, vueActions);
    const react = mountReact(reactCandidate);
    const vue = await mountVue(vueCandidate);

    expect(semanticSnapshot(vue.host)).toEqual(semanticSnapshot(react.host));
    expect(react.host.textContent).toContain('Alpha');
    expect(react.host.textContent).toContain('Beta');
    react.host.querySelectorAll<HTMLButtonElement>('button').forEach((button) => button.click());
    vue.host.querySelectorAll<HTMLButtonElement>('button').forEach((button) => button.click());
    await vi.waitFor(() => {
      expect(reactActions).toHaveBeenCalledTimes(2);
      expect(vueActions).toHaveBeenCalledTimes(2);
    });
    expect(vueActions.mock.calls.map(([action]) => action.context)).toEqual(
      reactActions.mock.calls.map(([action]) => action.context),
    );
    expect(reactActions.mock.calls.map(([action]) => action.context)).toEqual([
      { entryId: 'alpha' },
      { entryId: 'beta' },
    ]);

    act(() => react.root.unmount());
    vue.app.unmount();
    reactCandidate.processor.model.dispose();
    vueCandidate.processor.model.dispose();
  });

  it('expands the same repeated Grid template in React and Vue', async () => {
    const repeatedGrid = structuredClone(await collectionCheckpoint());
    repeatedGrid.catalogId = meshGenerativeReactAntdCatalog.id;
    const create = repeatedGrid.operations[0];
    if (create === undefined || !('createSurface' in create)) throw new Error('bad fixture');
    create.createSurface.catalogId = meshGenerativeReactAntdCatalog.id;
    const update = repeatedGrid.operations[1];
    if (update === undefined || !('updateComponents' in update)) throw new Error('bad fixture');
    const root = update.updateComponents.components[0];
    if (root?.component !== 'Column') throw new Error('bad fixture');
    const gridRoot = root as typeof root & { columns: number };
    gridRoot.component = 'Grid';
    gridRoot.columns = 1;
    const checkpoint = await redigest(repeatedGrid);
    const reactCandidate = await buildGenerativeReactAntdRendererCandidate(checkpoint);
    const vueCandidate = await buildVueElementRendererCandidate(checkpoint);
    const react = mountReact(reactCandidate);
    const vue = await mountVue(vueCandidate);

    expect(semanticSnapshot(vue.host)).toEqual(semanticSnapshot(react.host));
    expect(react.host.textContent).toContain('Alpha');
    expect(react.host.textContent).toContain('Beta');

    act(() => react.root.unmount());
    vue.app.unmount();
    reactCandidate.processor.model.dispose();
    vueCandidate.processor.model.dispose();
  });

  it('classifies invalid graph and binding failures equally', async () => {
    const dangling = structuredClone(await collectionCheckpoint());
    const update = dangling.operations[1];
    if (update === undefined || !('updateComponents' in update)) throw new Error('bad fixture');
    const root = update.updateComponents.components[0];
    if (root?.component !== 'Column') throw new Error('bad fixture');
    root.children = ['missing'];
    const invalidGraph = await redigest(dangling);
    await expect(buildRendererCandidate(invalidGraph)).rejects.toThrow(
      'dangling component reference',
    );
    await expect(buildVueElementRendererCandidate(invalidGraph)).rejects.toThrow(
      'dangling component reference',
    );

    const missing = structuredClone(await collectionCheckpoint());
    const missingUpdate = missing.operations[1];
    if (missingUpdate === undefined || !('updateComponents' in missingUpdate)) {
      throw new Error('bad fixture');
    }
    const title = missingUpdate.updateComponents.components[2];
    if (
      title?.component !== 'Text' ||
      !('text' in title) ||
      title.text === null ||
      typeof title.text !== 'object' ||
      !('path' in title.text)
    ) {
      throw new Error('bad fixture');
    }
    title.text.path = 'missing';
    const invalidBinding = await redigest(missing);
    await expect(buildRendererCandidate(invalidBinding)).rejects.toThrow('does not resolve');
    await expect(buildVueElementRendererCandidate(invalidBinding)).rejects.toThrow(
      'does not resolve',
    );

    const unknownCatalog = structuredClone(await collectionCheckpoint());
    unknownCatalog.catalogId = 'urn:a2ui-mesh:catalog:not-installed:1';
    const create = unknownCatalog.operations[0];
    if (create === undefined || !('createSurface' in create)) throw new Error('bad fixture');
    create.createSurface.catalogId = unknownCatalog.catalogId;
    const catalogMismatch = await redigest(unknownCatalog);
    await expect(buildRendererCandidate(catalogMismatch)).rejects.toThrow('Unsupported Catalog');
    await expect(buildVueElementRendererCandidate(catalogMismatch)).rejects.toThrow(
      'Unsupported Catalog',
    );

    const unknownComponent = structuredClone(await collectionCheckpoint());
    const componentUpdate = unknownComponent.operations[1];
    if (componentUpdate === undefined || !('updateComponents' in componentUpdate)) {
      throw new Error('bad fixture');
    }
    const titleComponent = componentUpdate.updateComponents.components[2] as unknown as Record<
      string,
      unknown
    >;
    titleComponent['component'] = 'NotInstalled';
    const componentMismatch = await redigest(unknownComponent);
    await expect(buildRendererCandidate(componentMismatch)).rejects.toThrow();
    await expect(buildVueElementRendererCandidate(componentMismatch)).rejects.toThrow();
  });

  it('shares stale, conflict, replay and Last-Known-Good recovery semantics', async () => {
    const react = new AtomicRendererStore(reactAdapter(), undefined, buildRendererCandidate);
    const vue = new AtomicVueElementRendererStore(vueAdapter());
    const first = await collectionCheckpoint(1);
    const second = await collectionCheckpoint(2);
    const reactCurrent = await react.commit(first);
    const vueCurrent = await vue.commit(first);
    expect((await react.commit(first)).candidate.checkpoint.checkpointDigest).toBe(
      reactCurrent.candidate.checkpoint.checkpointDigest,
    );
    expect((await vue.commit(first)).candidate.sourceCheckpoint.checkpointDigest).toBe(
      vueCurrent.candidate.sourceCheckpoint.checkpointDigest,
    );
    await react.commit(second);
    await vue.commit(second);
    await expect(react.commit(first)).rejects.toThrow('Stale Checkpoint');
    await expect(vue.commit(first)).rejects.toThrow('Stale Checkpoint');

    const conflict = structuredClone(second);
    const data = conflict.operations[2];
    if (data === undefined || !('updateDataModel' in data)) throw new Error('bad fixture');
    data.updateDataModel.value['items'] = [];
    const conflicting = await redigest(conflict);
    await expect(react.commit(conflicting)).rejects.toThrow('Checkpoint digest conflict');
    await expect(vue.commit(conflicting)).rejects.toThrow('Checkpoint digest conflict');
    expect(react.active?.candidate.checkpoint.checkpointDigest).toBe(second.checkpointDigest);
    expect(vue.active?.candidate.sourceCheckpoint.checkpointDigest).toBe(second.checkpointDigest);
    await react.dispose();
    await vue.dispose();
  });

  it('detects deliberate semantic drift without comparing DOM bytes', () => {
    const expected = ['title:Fixture', 'action:Continue'];
    const drifted = ['title:Fixture', 'action:Stop'];
    expect(() => expect(drifted).toEqual(expected)).toThrow();
  });
});
