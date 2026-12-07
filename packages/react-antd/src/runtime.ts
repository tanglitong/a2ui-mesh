import { createElement, type ReactElement } from 'react';
import { A2uiSurface, type ReactComponentImplementation } from '@a2ui/react/v0_9';
import {
  A2uiMessageListSchema,
  MessageProcessor,
  type A2uiClientAction,
  type Catalog,
  type SurfaceModel,
} from '@a2ui/web_core/v0_9';
import {
  validateComponentGraph,
  validatePortableFormMetadata,
  validateWireCheckpoint,
  type A2uiServerMessage,
  type A2uiComponent,
  type WireCheckpoint,
} from '@a2ui-mesh/contracts';

import { MESH_WIRE_A_CATALOG_ID, meshReactAntdCatalog } from './catalog.js';
import {
  MESH_GENERATIVE_G3_CATALOG_ID,
  MESH_GENERATIVE_REACT_ANTD_V2_PREVIEW_CATALOG_ID,
  meshGenerativeReactAntdCatalog,
  meshGenerativeReactAntdV2PreviewCatalog,
} from './generative-catalog.js';
import { EditableDraftProvider, EditableDraftStore } from './editable-draft.js';
import { RendererFormValidationProvider, RendererFormValidationStore } from './form-validation.js';
import {
  RendererActionExecutionProvider,
  type RendererActionExecutionStore,
} from './action-execution.js';

export interface RendererCandidate {
  checkpoint: WireCheckpoint;
  processor: MessageProcessor<ReactComponentImplementation>;
  surface: SurfaceModel<ReactComponentImplementation>;
  element: ReactElement;
}

export type MeshActionListener = (action: A2uiClientAction) => void | Promise<void>;
export type MeshClientAction = A2uiClientAction;
export type RendererCandidateBuilder = (
  value: unknown,
  actionListener?: MeshActionListener,
) => Promise<RendererCandidate>;

/** Adds reactive Host Action state without changing portable component props or checkpoint data. */
export function withRendererActionExecution(
  candidateBuilder: RendererCandidateBuilder,
  store: RendererActionExecutionStore,
): RendererCandidateBuilder {
  return async (value, actionListener) => {
    const candidate = await candidateBuilder(value, actionListener);
    return {
      ...candidate,
      element: createElement(RendererActionExecutionProvider, { store }, candidate.element),
    };
  };
}

/**
 * Creates a candidate builder for one host-installed, pre-certified Catalog.
 *
 * The caller owns the Catalog artifact and its deployment. This factory only binds that immutable
 * runtime object to the existing validation and staging pipeline; it never downloads plugin code.
 */
export function createReactAntdRendererCandidateBuilder(input: {
  readonly catalog: Catalog<ReactComponentImplementation>;
  readonly catalogId: string;
}): RendererCandidateBuilder {
  if (input.catalog.id !== input.catalogId) {
    throw new Error('Catalog object and declared Catalog identity differ');
  }
  return (value, actionListener) =>
    buildCandidate(value, input.catalogId, input.catalog, actionListener);
}

export async function buildRendererCandidate(
  value: unknown,
  actionListener?: MeshActionListener,
): Promise<RendererCandidate> {
  return buildCandidate(value, MESH_WIRE_A_CATALOG_ID, meshReactAntdCatalog, actionListener);
}

export async function buildKnownReactAntdRendererCandidate(
  value: unknown,
  actionListener?: MeshActionListener,
): Promise<RendererCandidate> {
  return buildRendererCandidate(value, actionListener);
}

/** Builds a candidate against the separately versioned G3 semantic Catalog. */
export async function buildGenerativeReactAntdRendererCandidate(
  value: unknown,
  actionListener?: MeshActionListener,
): Promise<RendererCandidate> {
  return buildGenerativeReactAntdRendererCandidateWithDraft(
    value,
    actionListener,
    new EditableDraftStore(),
    new RendererFormValidationStore(),
  );
}

/**
 * Creates a G3/G4 renderer builder whose in-memory Draft survives allowed Checkpoint revisions.
 * Hosts should create one builder per conversation Surface lifecycle and never share it cross-user.
 */
export function createGenerativeReactAntdRendererCandidateBuilder(
  draftStore = new EditableDraftStore(),
): RendererCandidateBuilder {
  const formStore = new RendererFormValidationStore();
  return (value, actionListener) =>
    buildGenerativeReactAntdRendererCandidateWithDraft(
      value,
      actionListener,
      draftStore,
      formStore,
      MESH_GENERATIVE_G3_CATALOG_ID,
      meshGenerativeReactAntdCatalog,
    );
}

/**
 * React-only V2 conformance builder.
 *
 * This deliberately does not change the active model Catalog. GENUI2-03 must
 * first provide the equivalent Vue/Element implementations; only then may the
 * shared authority promote the planned capabilities into the active set.
 */
export function createGenerativeReactAntdV2PreviewRendererCandidateBuilder(
  draftStore = new EditableDraftStore(),
): RendererCandidateBuilder {
  const formStore = new RendererFormValidationStore();
  return (value, actionListener) =>
    buildGenerativeReactAntdRendererCandidateWithDraft(
      value,
      actionListener,
      draftStore,
      formStore,
      MESH_GENERATIVE_REACT_ANTD_V2_PREVIEW_CATALOG_ID,
      meshGenerativeReactAntdV2PreviewCatalog,
    );
}

async function buildGenerativeReactAntdRendererCandidateWithDraft(
  value: unknown,
  actionListener: MeshActionListener | undefined,
  draftStore: EditableDraftStore,
  formStore: RendererFormValidationStore,
  catalogId = MESH_GENERATIVE_G3_CATALOG_ID,
  catalog = meshGenerativeReactAntdCatalog,
): Promise<RendererCandidate> {
  const candidate = await buildCandidate(value, catalogId, catalog, actionListener);
  const activeComponentIds = new Set<string>();
  for (const operation of candidate.checkpoint.operations) {
    if ('updateComponents' in operation) {
      for (const component of operation.updateComponents.components)
        activeComponentIds.add(component.id);
    }
  }
  draftStore.reconcileComponents(
    candidate.checkpoint.surfaceId,
    candidate.checkpoint.surfaceEpoch,
    activeComponentIds,
  );
  return {
    ...candidate,
    element: createElement(
      RendererFormValidationProvider,
      { store: formStore },
      createElement(
        EditableDraftProvider,
        {
          scope: {
            revision: candidate.checkpoint.surfaceRevision,
            surfaceEpoch: candidate.checkpoint.surfaceEpoch,
            surfaceId: candidate.checkpoint.surfaceId,
          },
          store: draftStore,
        },
        candidate.element,
      ),
    ),
  };
}

async function buildCandidate(
  value: unknown,
  expectedCatalogId: string,
  catalog: Catalog<ReactComponentImplementation>,
  actionListener?: MeshActionListener,
): Promise<RendererCandidate> {
  const checkpoint = await validateWireCheckpoint(value);
  if (checkpoint.catalogId !== expectedCatalogId) {
    throw new Error(`Unsupported Catalog ${checkpoint.catalogId}`);
  }
  const components = validateCheckpointEnvelope(checkpoint, new Set(catalog.components.keys()));
  const operations = A2uiMessageListSchema.parse(checkpoint.operations);
  const processor = new MessageProcessor([catalog], actionListener, {
    version: 'v0.9',
  });
  try {
    processor.processMessages(
      operations as unknown as Parameters<typeof processor.processMessages>[0],
    );
    const surface = processor.model.getSurface(checkpoint.surfaceId);
    if (surface === undefined) throw new Error(`Surface ${checkpoint.surfaceId} was not created`);
    if (surface.sendDataModel) throw new Error('sendDataModel is forbidden in Wire A');
    validateResolvedBindings(surface, components);
    return {
      checkpoint,
      processor,
      surface,
      element: createElement(A2uiSurface, { surface }),
    };
  } catch (error) {
    processor.model.dispose();
    throw error;
  }
}

function validateCheckpointEnvelope(
  checkpoint: WireCheckpoint,
  knownComponents: ReadonlySet<string>,
): ReadonlyMap<string, A2uiComponent> {
  let createCount = 0;
  const components = new Map<string, A2uiComponent>();
  for (const operation of checkpoint.operations) {
    const payload = operationPayload(operation);
    if (payload.surfaceId !== checkpoint.surfaceId) {
      throw new Error(`Operation targets unexpected Surface ${payload.surfaceId}`);
    }
    if ('createSurface' in operation) {
      createCount += 1;
      if (operation.createSurface.catalogId !== checkpoint.catalogId) {
        throw new Error('Checkpoint and createSurface Catalog identities differ');
      }
      if (operation.createSurface.sendDataModel) {
        throw new Error('sendDataModel is forbidden in Wire A');
      }
    }
    if ('updateComponents' in operation) {
      for (const component of operation.updateComponents.components) {
        validateMeshComponentBoundary(component);
        components.set(component.id, component);
      }
    }
  }
  if (createCount !== 1) throw new Error('Checkpoint must create exactly one Surface');
  validateComponentGraph([...components.values()], 'root', knownComponents);
  return components;
}

function validateMeshComponentBoundary(component: A2uiComponent): void {
  if (
    component.component === 'CheckBox' ||
    component.component === 'ChoicePicker' ||
    component.component === 'NumberStepper' ||
    component.component === 'TextField'
  ) {
    const problems = validatePortableFormMetadata(component);
    if (problems.length > 0) throw new Error(problems.join(','));
  }
  if (component.component !== 'NumberStepper') return;
  const max = component['max'];
  const min = component['min'];
  if (typeof max !== 'number' || typeof min !== 'number' || max < min) {
    throw new Error('NumberStepper max must be greater than or equal to min');
  }
  const value = component['value'];
  if (
    value === null ||
    typeof value !== 'object' ||
    Array.isArray(value) ||
    typeof (value as { readonly path?: unknown }).path !== 'string'
  ) {
    throw new Error('NumberStepper value must be a Data Binding');
  }
}

function operationPayload(operation: A2uiServerMessage): { surfaceId: string } {
  if ('createSurface' in operation) return operation.createSurface;
  if ('updateComponents' in operation) return operation.updateComponents;
  return operation.updateDataModel;
}

function validateResolvedBindings(
  surface: SurfaceModel<ReactComponentImplementation>,
  components: ReadonlyMap<string, A2uiComponent>,
): void {
  const visited = new Set<string>();
  const visit = (componentId: string, basePath: string): void => {
    const visitKey = `${componentId}\u0000${basePath}`;
    if (visited.has(visitKey)) return;
    visited.add(visitKey);
    const component = components.get(componentId);
    if (component === undefined) throw new Error(`Component ${componentId} does not exist`);
    visitBindings(component, (path) => {
      const resolved = resolveBindingPath(path, basePath);
      if (surface.dataModel.get(resolved) === undefined) {
        throw new Error(`Binding ${resolved} for component ${componentId} does not resolve`);
      }
    });
    if (
      (component.component === 'Button' ||
        component.component === 'Card' ||
        component.component === 'EmptyState' ||
        component.component === 'Result') &&
      'child' in component &&
      typeof component.child === 'string'
    ) {
      visit(component.child, basePath);
    }
    if (
      (component.component === 'Column' ||
        component.component === 'Grid' ||
        component.component === 'List' ||
        component.component === 'Row') &&
      'children' in component
    ) {
      if (Array.isArray(component.children)) {
        for (const child of component.children) {
          if (typeof child === 'string') visit(child, basePath);
        }
      } else if (
        component.children !== null &&
        typeof component.children === 'object' &&
        !Array.isArray(component.children) &&
        typeof component.children.path === 'string' &&
        typeof component.children.componentId === 'string'
      ) {
        const collectionPath = resolveBindingPath(component.children.path, basePath);
        const templateComponentId = component.children.componentId;
        const collection: unknown = surface.dataModel.get(collectionPath);
        if (!Array.isArray(collection)) {
          throw new Error(`Collection Binding ${collectionPath} does not resolve to an array`);
        }
        collection.forEach((_, index) => visit(templateComponentId, `${collectionPath}/${index}`));
      }
    }
  };
  visit('root', '/');
}

function resolveBindingPath(path: string, basePath: string): string {
  if (path.startsWith('/')) return path;
  if (path === '' || path === '.') return basePath;
  const base = basePath === '/' ? '' : basePath.replace(/\/$/, '');
  return `${base}/${path}`;
}

function visitBindings(value: unknown, visit: (path: string) => void): void {
  if (Array.isArray(value)) {
    value.forEach((item) => visitBindings(item, visit));
    return;
  }
  if (value === null || typeof value !== 'object') return;
  const record = value as Record<string, unknown>;
  if (typeof record['path'] === 'string') visit(record['path']);
  for (const [key, nested] of Object.entries(record)) {
    if (key !== 'path') visitBindings(nested, visit);
  }
}
