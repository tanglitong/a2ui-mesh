import {
  parseJsonObject,
  type ArtifactIdentity,
  type FormConstraintManifest,
  type JsonObject,
  type WireCheckpoint,
} from '@a2ui-mesh/contracts';
import {
  GenerativeUiCompiler,
  GenerativeUiValidationError,
  InMemoryGenerativeArtifactResolver,
  contentAddressJson,
  parseGenerativeUiPlanCandidate,
  type GenerativeCatalogAuthority,
  type GenerativeCompileContext,
} from '@a2ui-mesh/generative-ui-core';

export type UiResultPresentationMode = 'auto' | 'cards' | 'list' | 'statistics' | 'table';

import {
  GenerativeUiPublicationCoordinator,
  type GenerativeUiFallback,
  type PreparedGenerativeUiPublication,
} from './generative-publication.js';

export interface UiPlanningBindingDefinition extends JsonObject {
  readonly bindingId: string;
  readonly kind: 'collection' | 'root';
}

export interface UiPlanningCollectionDefinition extends JsonObject {
  readonly collectionId: string;
  readonly itemKeyPath: string;
  readonly rootPath: string;
}

export interface UiPlanningActionDefinition extends JsonObject {
  readonly actionDefinitionId: string;
  readonly allowedCapabilityIds: string[];
  readonly contextBindings: JsonObject;
  readonly effect: 'CONVERSATIONAL' | 'READ' | 'TRANSITION';
  readonly eventName: string;
  readonly executionBoundary: 'STANDARD';
}

/**
 * The only information a UI-planning Provider may receive. It deliberately omits credentials,
 * endpoints, renderer-native props and source business responses.
 */
export interface SafeUiPlanningPrompt {
  readonly actionAllowlist: readonly UiPlanningActionDefinition[];
  readonly bindingManifest: {
    readonly bindings: readonly UiPlanningBindingDefinition[];
    readonly collections: readonly UiPlanningCollectionDefinition[];
  };
  readonly catalog: JsonObject;
  readonly locale: string;
  readonly presentationMode: UiResultPresentationMode;
  readonly previousFailureCode?: string | undefined;
  readonly uiData: JsonObject;
  readonly uiDataSchema: JsonObject;
}

export interface SafeUiPlanCandidateProducer {
  produce(input: {
    readonly attempt: 0 | 1;
    readonly prompt: SafeUiPlanningPrompt;
    readonly signal: AbortSignal;
  }): Promise<unknown>;
}

function referencedId(value: unknown, key: '$action' | '$binding'): string | undefined {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const reference = (value as Record<string, unknown>)[key];
  return typeof reference === 'string' ? reference : undefined;
}

/**
 * Applies project-owned constraints after model generation and before Candidate validation.
 *
 * Matching uses allowlisted Binding and Action IDs rather than model-authored local keys or copy.
 * Every target must resolve exactly once, otherwise publication fails closed. Trusted fields always
 * overwrite candidate values, so a Provider cannot weaken `required` or detach a submit button.
 */
export function applyFormConstraintManifestToCandidate(
  value: unknown,
  manifest: FormConstraintManifest,
): JsonObject {
  const candidate = structuredClone(parseJsonObject(value));
  const nodes = candidate['nodes'];
  if (!Array.isArray(nodes)) throw new Error('FORM_CONSTRAINT_PLAN_NODES_INVALID');

  for (const field of manifest.fields) {
    const matches = nodes.filter((rawNode) => {
      if (rawNode === null || typeof rawNode !== 'object' || Array.isArray(rawNode)) return false;
      const node = rawNode as Record<string, unknown>;
      const props = node['props'];
      return (
        node['capabilityId'] === field.capabilityId &&
        props !== null &&
        typeof props === 'object' &&
        !Array.isArray(props) &&
        referencedId((props as Record<string, unknown>)['value'], '$binding') ===
          field.valueBindingId
      );
    });
    if (matches.length !== 1) {
      throw new Error(
        matches.length === 0
          ? 'FORM_CONSTRAINT_FIELD_TARGET_NOT_FOUND'
          : 'FORM_CONSTRAINT_FIELD_TARGET_AMBIGUOUS',
      );
    }
    const props = (matches[0] as Record<string, unknown>)['props'] as Record<string, unknown>;
    Object.assign(props, field.rules, { fieldKey: field.fieldKey, formId: field.formId });
  }

  for (const submission of manifest.submissions) {
    const matches = nodes.filter((rawNode) => {
      if (rawNode === null || typeof rawNode !== 'object' || Array.isArray(rawNode)) return false;
      const node = rawNode as Record<string, unknown>;
      const props = node['props'];
      return (
        submission.allowedCapabilityIds.includes(node['capabilityId'] as 'Button') &&
        props !== null &&
        typeof props === 'object' &&
        !Array.isArray(props) &&
        referencedId((props as Record<string, unknown>)['action'], '$action') ===
          submission.actionDefinitionId
      );
    });
    if (matches.length !== 1) {
      throw new Error(
        matches.length === 0
          ? 'FORM_CONSTRAINT_SUBMISSION_TARGET_NOT_FOUND'
          : 'FORM_CONSTRAINT_SUBMISSION_TARGET_AMBIGUOUS',
      );
    }
    const props = (matches[0] as Record<string, unknown>)['props'] as Record<string, unknown>;
    props['formId'] = submission.formId;
  }

  return candidate;
}

export interface UiPlanningRuntimeInput {
  readonly actions: readonly UiPlanningActionDefinition[];
  readonly assistantMessageId: string;
  readonly bindings: readonly UiPlanningBindingDefinition[];
  readonly candidateProducer: SafeUiPlanCandidateProducer;
  readonly catalogPromptProjection: JsonObject;
  readonly collections: readonly UiPlanningCollectionDefinition[];
  readonly context: GenerativeCompileContext;
  readonly expiresAt: string;
  readonly fallback: GenerativeUiFallback;
  readonly historyEvidence: ArtifactIdentity;
  readonly isContextCurrent: (context: GenerativeCompileContext) => Promise<boolean>;
  readonly locale?: string;
  readonly platformRunId: string;
  readonly presentationMode: UiResultPresentationMode;
  readonly signal: AbortSignal;
  readonly toolEvidence: readonly ArtifactIdentity[];
  readonly uiData: JsonObject;
  readonly uiDataSchema: JsonObject;
}

function isBindingToAuthoritativeStatistic(value: unknown): boolean {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const binding = (value as Record<string, unknown>)['$binding'];
  return binding === 'total' || (typeof binding === 'string' && binding.startsWith('aggregation.'));
}

function bindingReference(value: unknown): string | undefined {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const keys = Object.keys(value);
  const binding = (value as Record<string, unknown>)['$binding'];
  return keys.length === 1 && typeof binding === 'string' ? binding : undefined;
}

function containsReferenceLikeString(value: unknown): boolean {
  if (typeof value === 'string') return value.includes('$binding') || value.includes('$action');
  if (Array.isArray(value)) return value.some(containsReferenceLikeString);
  return (
    value !== null &&
    typeof value === 'object' &&
    Object.values(value).some(containsReferenceLikeString)
  );
}

function repeatedTemplateBindings(
  candidate: ReturnType<typeof parseGenerativeUiPlanCandidate>,
  containerCapabilityId: 'Grid' | 'List',
): string[] {
  const nodes = new Map(candidate.nodes.map((node) => [node.localKey, node]));
  const container = candidate.nodes.find(
    (node) => node.capabilityId === containerCapabilityId && node.repeat !== undefined,
  );
  const root = container?.repeat?.templateLocalKey;
  if (root === undefined) return [];
  const pending = [root];
  const visited = new Set<string>();
  const bindings: string[] = [];
  while (pending.length > 0) {
    const localKey = pending.pop();
    if (localKey === undefined || visited.has(localKey)) continue;
    visited.add(localKey);
    const node = nodes.get(localKey);
    if (node === undefined) continue;
    const visit = (value: unknown): void => {
      const binding = bindingReference(value);
      if (binding !== undefined) {
        bindings.push(binding);
        return;
      }
      if (Array.isArray(value)) value.forEach(visit);
      else if (value !== null && typeof value === 'object') Object.values(value).forEach(visit);
    };
    visit(node.props);
    pending.push(...(node.children ?? []));
  }
  return bindings;
}

/**
 * Providers commonly emit both `repeat` and `children` on a collection container. The Mesh
 * contract makes `repeat.templateLocalKey` authoritative for that node, so Normalization removes
 * the conflicting child list and then prunes nodes no longer reachable from the root. This never
 * invents data, bindings or layout; it only applies the already-declared repeat edge.
 */
function normalizeRedundantRepeatChildren(value: JsonObject): JsonObject {
  const normalized = structuredClone(value);
  const nodes = normalized['nodes'];
  if (!Array.isArray(nodes)) return normalized;
  let normalizedRepeat = false;
  for (const rawNode of nodes) {
    if (rawNode === null || typeof rawNode !== 'object' || Array.isArray(rawNode)) continue;
    const repeat = rawNode['repeat'];
    const children = rawNode['children'];
    if (
      repeat !== null &&
      typeof repeat === 'object' &&
      !Array.isArray(repeat) &&
      typeof repeat['templateLocalKey'] === 'string' &&
      Array.isArray(children)
    ) {
      delete rawNode['children'];
      normalizedRepeat = true;
    }
  }
  if (!normalizedRepeat || typeof normalized['rootLocalKey'] !== 'string') return normalized;
  const byKey = new Map(
    nodes.flatMap((rawNode) =>
      rawNode !== null && typeof rawNode === 'object' && !Array.isArray(rawNode)
        ? [[rawNode['localKey'], rawNode] as const]
        : [],
    ),
  );
  const reachable = new Set<string>();
  const pending = [normalized['rootLocalKey']];
  while (pending.length > 0) {
    const localKey = pending.pop();
    if (localKey === undefined || reachable.has(localKey)) continue;
    reachable.add(localKey);
    const node = byKey.get(localKey);
    if (node === undefined) continue;
    const repeat = node['repeat'];
    if (
      repeat !== null &&
      typeof repeat === 'object' &&
      !Array.isArray(repeat) &&
      typeof repeat['templateLocalKey'] === 'string'
    ) {
      pending.push(repeat['templateLocalKey']);
    } else if (Array.isArray(node['children'])) {
      pending.push(
        ...node['children'].filter((child): child is string => typeof child === 'string'),
      );
    }
  }
  normalized['nodes'] = nodes.filter(
    (node) =>
      node !== null &&
      typeof node === 'object' &&
      !Array.isArray(node) &&
      typeof node['localKey'] === 'string' &&
      reachable.has(node['localKey']),
  );
  return normalized;
}

/**
 * Drops only structurally valid nodes that cannot be reached from the declared root. Providers
 * occasionally return an alternative draft beside the selected graph. Those nodes can never be
 * rendered, so retaining them would make an otherwise valid candidate fail with
 * `PLAN_GRAPH_UNREACHABLE` without adding any safety. The normalizer deliberately refuses to act
 * when keys are duplicated, a node is malformed, the root is missing, or a reachable edge dangles;
 * those cases continue to fail closed in the Compiler.
 */
function normalizeDisconnectedDraftNodes(value: JsonObject): JsonObject {
  const normalized = structuredClone(value);
  const nodes = normalized['nodes'];
  const rootLocalKey = normalized['rootLocalKey'];
  if (!Array.isArray(nodes) || typeof rootLocalKey !== 'string') return normalized;

  const byKey = new Map<string, JsonObject>();
  for (const rawNode of nodes) {
    if (
      rawNode === null ||
      typeof rawNode !== 'object' ||
      Array.isArray(rawNode) ||
      typeof rawNode['localKey'] !== 'string' ||
      byKey.has(rawNode['localKey'])
    ) {
      return normalized;
    }
    byKey.set(rawNode['localKey'], rawNode);
  }
  if (!byKey.has(rootLocalKey)) return normalized;

  const reachable = new Set<string>();
  const pending = [rootLocalKey];
  while (pending.length > 0) {
    const localKey = pending.pop();
    if (localKey === undefined || reachable.has(localKey)) continue;
    const node = byKey.get(localKey);
    if (node === undefined) return normalized;
    reachable.add(localKey);

    const repeat = node['repeat'];
    if (repeat !== undefined) {
      if (
        repeat === null ||
        typeof repeat !== 'object' ||
        Array.isArray(repeat) ||
        typeof repeat['templateLocalKey'] !== 'string' ||
        !byKey.has(repeat['templateLocalKey'])
      ) {
        return normalized;
      }
      pending.push(repeat['templateLocalKey']);
      continue;
    }

    const children = node['children'];
    if (children === undefined) continue;
    if (!Array.isArray(children) || children.some((child) => typeof child !== 'string')) {
      return normalized;
    }
    for (const child of children as string[]) {
      if (!byKey.has(child)) return normalized;
      pending.push(child);
    }
  }

  if (reachable.size === nodes.length) return normalized;
  normalized['nodes'] = nodes.filter((node) =>
    reachable.has((node as JsonObject)['localKey'] as string),
  );
  return normalized;
}

/**
 * Expands the common model shorthand `Card(children=[...])` into the portable Catalog shape
 * `Card -> Column -> children`. The rewrite adds only a layout node: it cannot create or alter a
 * Binding, Action or business value. A colliding generated key is left untouched so validation
 * still fails closed instead of replacing a Provider-authored node.
 */
function normalizeRichCardChildren(value: JsonObject): JsonObject {
  const normalized = structuredClone(value);
  const nodes = normalized['nodes'];
  if (!Array.isArray(nodes)) return normalized;
  const existingKeys = new Set(
    nodes.flatMap((node) =>
      node !== null &&
      typeof node === 'object' &&
      !Array.isArray(node) &&
      typeof node['localKey'] === 'string'
        ? [node['localKey']]
        : [],
    ),
  );
  const wrappers: JsonObject[] = [];
  for (const rawNode of nodes) {
    if (rawNode === null || typeof rawNode !== 'object' || Array.isArray(rawNode)) continue;
    const children = rawNode['children'];
    if (
      rawNode['capabilityId'] !== 'Card' ||
      !Array.isArray(children) ||
      children.length <= 1 ||
      !children.every((child): child is string => typeof child === 'string') ||
      typeof rawNode['localKey'] !== 'string' ||
      typeof rawNode['slotId'] !== 'string' ||
      typeof rawNode['semanticKey'] !== 'string'
    ) {
      continue;
    }
    const wrapperKey = `${rawNode['localKey']}__content`;
    if (existingKeys.has(wrapperKey)) continue;
    existingKeys.add(wrapperKey);
    rawNode['children'] = [wrapperKey];
    wrappers.push({
      capabilityId: 'Column',
      children: [...children],
      localKey: wrapperKey,
      props: {},
      semanticKey: `${rawNode['semanticKey']}-content`,
      slotId: `${rawNode['slotId']}-content`,
    });
  }
  nodes.push(...wrappers);
  return normalized;
}

/**
 * Accepts only the lossless JSON shorthand produced by some model providers for Grid columns.
 * The semantic Catalog permits the integers 1 through 4, so the equivalent one-character string
 * can be canonicalized without inventing layout intent. Every other string/object remains
 * untouched and is rejected by the Catalog validator.
 */
function normalizeBoundedGridColumns(value: JsonObject): JsonObject {
  const normalized = structuredClone(value);
  const nodes = normalized['nodes'];
  if (!Array.isArray(nodes)) return normalized;
  for (const rawNode of nodes) {
    if (
      rawNode === null ||
      typeof rawNode !== 'object' ||
      Array.isArray(rawNode) ||
      rawNode['capabilityId'] !== 'Grid'
    ) {
      continue;
    }
    const props = rawNode['props'];
    if (props === null || typeof props !== 'object' || Array.isArray(props)) continue;
    const columns = props['columns'];
    if (typeof columns === 'string' && /^[1-4]$/u.test(columns)) {
      props['columns'] = Number(columns);
    }
  }
  return normalized;
}

/** Presentation intent is an admission constraint, not a best-effort prompt hint. */
function validatePresentationIntent(
  candidate: ReturnType<typeof parseGenerativeUiPlanCandidate>,
  mode: UiResultPresentationMode,
): void {
  if (candidate.nodes.some((node) => containsReferenceLikeString(node.props))) {
    throw new GenerativeUiValidationError('PLAN_REFERENCE_STRING_FORBIDDEN');
  }
  if (mode === 'auto') return;
  if (candidate.nodes.some((node) => node.repeat !== undefined && node.children !== undefined)) {
    throw new GenerativeUiValidationError('PRESENTATION_REPEAT_CHILDREN_FORBIDDEN');
  }
  const capabilities = new Set(candidate.nodes.map((node) => node.capabilityId));
  const requiredCapability =
    mode === 'table'
      ? 'DataTable'
      : mode === 'cards'
        ? 'Card'
        : mode === 'list'
          ? 'List'
          : 'Metric';
  if (!capabilities.has(requiredCapability)) {
    throw new GenerativeUiValidationError(`PRESENTATION_${mode.toUpperCase()}_COMPONENT_REQUIRED`);
  }
  if (
    mode === 'cards' &&
    !candidate.nodes.some((node) => node.capabilityId === 'Grid' && node.repeat !== undefined)
  ) {
    throw new GenerativeUiValidationError('PRESENTATION_CARDS_REPEAT_REQUIRED');
  }
  if (mode === 'cards' && repeatedTemplateBindings(candidate, 'Grid').length === 0) {
    throw new GenerativeUiValidationError('PRESENTATION_COLLECTION_BINDING_REQUIRED');
  }
  if (
    mode === 'list' &&
    !candidate.nodes.some((node) => node.capabilityId === 'List' && node.repeat !== undefined)
  ) {
    throw new GenerativeUiValidationError('PRESENTATION_LIST_REPEAT_REQUIRED');
  }
  if (mode === 'list' && repeatedTemplateBindings(candidate, 'List').length === 0) {
    throw new GenerativeUiValidationError('PRESENTATION_COLLECTION_BINDING_REQUIRED');
  }
  if (mode === 'table') {
    const tables = candidate.nodes.filter((node) => node.capabilityId === 'DataTable');
    if (tables.some((table) => bindingReference(table.props['rows']) === undefined)) {
      throw new GenerativeUiValidationError('PRESENTATION_TABLE_BINDING_REQUIRED');
    }
  }
  if (mode === 'statistics') {
    const metrics = candidate.nodes.filter((node) => node.capabilityId === 'Metric');
    if (
      metrics.length === 0 ||
      metrics.some((metric) => !isBindingToAuthoritativeStatistic(metric.props['value']))
    ) {
      throw new GenerativeUiValidationError('PRESENTATION_STATISTICS_BINDING_REQUIRED');
    }
  }
}

function identityJson(identity: ArtifactIdentity): JsonObject {
  return { ref: identity.ref, payloadDigest: identity.payloadDigest };
}

/**
 * Builds authoritative projection/binding/action artifacts, obtains a model candidate, and hands
 * it to the existing bounded repair + Validator + Normalizer + Compiler coordinator. A candidate
 * cannot produce a public Checkpoint until every authority check succeeds.
 */
export class SafeUiPlanningRuntime {
  constructor(private readonly catalogAuthority: GenerativeCatalogAuthority) {}

  async plan(input: UiPlanningRuntimeInput): Promise<PreparedGenerativeUiPublication> {
    const prefix = `urn:a2ui-mesh:ui-planning:${input.platformRunId}`;
    const uiDataProjection = await contentAddressJson(`${prefix}:ui-data`, {
      projectionVersion: '1',
      registrationId: input.context.registrationId,
      scenarioSessionId: input.context.scenarioSessionId,
      orchestrationState: input.context.orchestrationState,
      stateVersion: input.context.stateVersion,
      subjectAuthorizationScopePayloadDigest: input.context.subjectAuthorizationScopePayloadDigest,
      expiresAt: input.expiresAt,
      uiDataSchema: input.uiDataSchema,
      viewData: input.uiData,
    });
    const bindingEvidence = await contentAddressJson(`${prefix}:bindings`, {
      bindingEvidenceVersion: '1',
      uiDataProjection: identityJson(uiDataProjection),
      bindings: input.bindings,
      collections: input.collections,
    });
    const actionManifest = await contentAddressJson(`${prefix}:actions`, {
      actionManifestVersion: '1',
      registrationId: input.context.registrationId,
      scenarioSessionId: input.context.scenarioSessionId,
      orchestrationState: input.context.orchestrationState,
      stateVersion: input.context.stateVersion,
      actions: input.actions,
    });
    const resolver = new InMemoryGenerativeArtifactResolver();
    for (const artifact of [uiDataProjection, bindingEvidence, actionManifest]) {
      resolver.add(artifact);
    }
    const compiler = new GenerativeUiCompiler(resolver, this.catalogAuthority);
    const coordinator = new GenerativeUiPublicationCoordinator(compiler);
    return coordinator.prepare({
      actionManifest,
      assistantMessageId: input.assistantMessageId,
      bindingEvidence,
      candidateProducer: {
        produce: async ({ attempt, previousFailureCode: failure, signal }) => {
          const value = parseJsonObject(
            await input.candidateProducer.produce({
              attempt,
              prompt: {
                actionAllowlist: input.actions,
                bindingManifest: {
                  bindings: input.bindings,
                  collections: input.collections,
                },
                catalog: input.catalogPromptProjection,
                locale: input.locale ?? 'en-US',
                presentationMode: input.presentationMode,
                ...(failure === undefined ? {} : { previousFailureCode: failure }),
                uiData: input.uiData,
                uiDataSchema: input.uiDataSchema,
              },
              signal,
            }),
          );
          // Runtime parser and machine schema share the same frozen Candidate authority.
          const parsed = parseGenerativeUiPlanCandidate(
            normalizeBoundedGridColumns(
              normalizeDisconnectedDraftNodes(
                normalizeRichCardChildren(normalizeRedundantRepeatChildren(value)),
              ),
            ),
          );
          validatePresentationIntent(parsed, input.presentationMode);
          const candidate = await contentAddressJson(`${prefix}:candidate:${attempt}`, parsed);
          resolver.add(candidate);
          return candidate;
        },
      },
      context: input.context,
      fallback: input.fallback,
      historyEvidence: input.historyEvidence,
      isContextCurrent: input.isContextCurrent,
      platformRunId: input.platformRunId,
      signal: input.signal,
      toolEvidence: input.toolEvidence,
      uiDataProjection,
    });
  }
}

export interface ConversationTaskSurfaceState {
  readonly checkpoint: WireCheckpoint;
  readonly evidence: ArtifactIdentity;
  readonly interactive: boolean;
  readonly taskId: string;
}

/** Enforces one interactive task while retaining completed task Surfaces as read-only history. */
export class ActiveTaskSurfaceCoordinator {
  readonly #surfaces = new Map<string, ConversationTaskSurfaceState>();
  #activeTaskId?: string;

  commit(
    taskId: string,
    publication: PreparedGenerativeUiPublication,
  ): ConversationTaskSurfaceState {
    if (publication.checkpoint === undefined) throw new Error('UI_PUBLICATION_HAS_NO_CHECKPOINT');
    if (this.#activeTaskId !== undefined && this.#activeTaskId !== taskId) {
      const previous = this.#surfaces.get(this.#activeTaskId);
      if (previous !== undefined) {
        this.#surfaces.set(this.#activeTaskId, { ...previous, interactive: false });
      }
    }
    const current = {
      checkpoint: publication.checkpoint,
      evidence: publication.evidence,
      interactive: true,
      taskId,
    } as const;
    this.#surfaces.set(taskId, current);
    this.#activeTaskId = taskId;
    return current;
  }

  snapshot(): readonly ConversationTaskSurfaceState[] {
    return [...this.#surfaces.values()].map((surface) => structuredClone(surface));
  }
}
