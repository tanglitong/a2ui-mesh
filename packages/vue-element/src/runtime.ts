import {
  A2uiMessageListSchema,
  MessageProcessor,
  type A2uiClientAction,
  type SurfaceModel,
} from '@a2ui/web_core/v0_9';
import {
  digestCheckpointOperations,
  validateComponentGraph,
  validatePortableFormMetadata,
  validateWireCheckpoint,
  type A2uiComponent,
  type A2uiServerMessage,
  type WireCheckpoint,
} from '@a2ui-mesh/contracts';
import type { Component } from 'vue';

import {
  MESH_VUE_ELEMENT_CATALOG_ID,
  meshVueElementCatalog,
  type VueElementComponentImplementation,
} from './catalog.js';
import {
  MESH_GENERATIVE_VUE_ELEMENT_CATALOG_ID,
  MESH_GENERATIVE_VUE_ELEMENT_V2_PREVIEW_CATALOG_ID,
  meshGenerativeVueElementCatalog,
  meshGenerativeVueElementV2PreviewCatalog,
} from './generative-catalog.js';
import { createVueElementSurface } from './surface.js';
import { VueEditableDraftStore } from './editable-draft.js';
import { VueRendererFormValidationStore } from './form-validation.js';

export const PORTABLE_SOURCE_CATALOG_IDS = Object.freeze([
  'urn:a2ui-mesh:catalog:react-antd:wire-a:1',
  MESH_GENERATIVE_VUE_ELEMENT_CATALOG_ID,
]);

export interface VueElementRendererCandidate {
  readonly sourceCheckpoint: WireCheckpoint;
  readonly checkpoint: WireCheckpoint;
  readonly processor: MessageProcessor<VueElementComponentImplementation>;
  readonly surface: SurfaceModel<VueElementComponentImplementation>;
  readonly component: Component;
  readonly formValidation: VueRendererFormValidationStore;
}

export type VueElementActionListener = (action: A2uiClientAction) => void | Promise<void>;

export type VueElementCandidateBuilder = (
  value: unknown,
  actionListener?: VueElementActionListener,
) => Promise<VueElementRendererCandidate>;

export async function retargetCheckpointForVueElement(value: unknown): Promise<WireCheckpoint> {
  const checkpoint = await validateWireCheckpoint(value);
  if (
    checkpoint.catalogId === MESH_VUE_ELEMENT_CATALOG_ID ||
    checkpoint.catalogId === MESH_GENERATIVE_VUE_ELEMENT_CATALOG_ID ||
    checkpoint.catalogId === MESH_GENERATIVE_VUE_ELEMENT_V2_PREVIEW_CATALOG_ID
  ) {
    return checkpoint;
  }
  if (!PORTABLE_SOURCE_CATALOG_IDS.includes(checkpoint.catalogId)) {
    throw new Error(`Unsupported Catalog ${checkpoint.catalogId}`);
  }
  const operations = structuredClone(checkpoint.operations);
  for (const message of operations) {
    if ('createSurface' in message) {
      message.createSurface.catalogId = MESH_VUE_ELEMENT_CATALOG_ID;
    }
  }
  return validateWireCheckpoint({
    ...checkpoint,
    catalogId: MESH_VUE_ELEMENT_CATALOG_ID,
    checkpointDigest: await digestCheckpointOperations(operations),
    operations,
  });
}

export async function buildVueElementRendererCandidate(
  value: unknown,
  actionListener?: VueElementActionListener,
): Promise<VueElementRendererCandidate> {
  return buildVueElementRendererCandidateWithDraft(
    value,
    actionListener,
    new VueEditableDraftStore(),
    new VueRendererFormValidationStore(),
  );
}

/** Creates one candidate builder whose local Draft survives allowed Surface revisions. */
export function createGenerativeVueElementRendererCandidateBuilder(
  draftStore = new VueEditableDraftStore(),
): VueElementCandidateBuilder {
  const formValidation = new VueRendererFormValidationStore();
  return (value, actionListener) =>
    buildVueElementRendererCandidateWithDraft(value, actionListener, draftStore, formValidation);
}

/** Versioned Vue V2 fixture builder retained for renderer conformance and migration tests. */
export function createGenerativeVueElementV2PreviewRendererCandidateBuilder(
  draftStore = new VueEditableDraftStore(),
): VueElementCandidateBuilder {
  const formValidation = new VueRendererFormValidationStore();
  return (value, actionListener) =>
    buildVueElementRendererCandidateWithDraft(value, actionListener, draftStore, formValidation);
}

async function buildVueElementRendererCandidateWithDraft(
  value: unknown,
  actionListener: VueElementActionListener | undefined,
  draftStore: VueEditableDraftStore,
  formValidation: VueRendererFormValidationStore,
): Promise<VueElementRendererCandidate> {
  const sourceCheckpoint = await validateWireCheckpoint(value);
  const checkpoint = await retargetCheckpointForVueElement(sourceCheckpoint);
  const catalog =
    checkpoint.catalogId === MESH_GENERATIVE_VUE_ELEMENT_V2_PREVIEW_CATALOG_ID
      ? meshGenerativeVueElementV2PreviewCatalog
      : checkpoint.catalogId === MESH_GENERATIVE_VUE_ELEMENT_CATALOG_ID
        ? meshGenerativeVueElementCatalog
        : meshVueElementCatalog;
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
    if (surface.sendDataModel) throw new Error('sendDataModel is forbidden in X0');
    validateResolvedBindings(surface, components);
    const activeComponentIds = new Set(components.keys());
    draftStore.reconcileComponents(
      checkpoint.surfaceId,
      checkpoint.surfaceEpoch,
      activeComponentIds,
    );
    formValidation.reconcileComponents(activeComponentIds);
    return {
      checkpoint,
      component: createVueElementSurface(
        surface,
        checkpoint.catalogId === MESH_GENERATIVE_VUE_ELEMENT_CATALOG_ID ||
          checkpoint.catalogId === MESH_GENERATIVE_VUE_ELEMENT_V2_PREVIEW_CATALOG_ID
          ? {
              scope: {
                revision: checkpoint.surfaceRevision,
                surfaceEpoch: checkpoint.surfaceEpoch,
                surfaceId: checkpoint.surfaceId,
              },
              store: draftStore,
            }
          : undefined,
        formValidation,
      ),
      formValidation,
      processor,
      sourceCheckpoint,
      surface,
    };
  } catch (error) {
    processor.model.dispose();
    throw error;
  }
}

function validateCheckpointEnvelope(
  checkpoint: WireCheckpoint,
  catalogComponents: ReadonlySet<string>,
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
        throw new Error('sendDataModel is forbidden in X0');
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
  validateComponentGraph([...components.values()], 'root', catalogComponents);
  return components;
}

function validateMeshComponentBoundary(component: A2uiComponent): void {
  if (
    component.component === 'CheckBox' ||
    component.component === 'ChoicePicker' ||
    component.component === 'NumberStepper' ||
    component.component === 'TextField'
  ) {
    const formProblems = validatePortableFormMetadata(component);
    if (formProblems.length > 0) throw new Error(formProblems.join(','));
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
  surface: SurfaceModel<VueElementComponentImplementation>,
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
