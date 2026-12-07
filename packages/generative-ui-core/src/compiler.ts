import {
  canonicalizeJson,
  digestCheckpointOperations,
  digestJson,
  expectArray,
  expectLiteral,
  expectOpenRecord,
  expectRecord,
  expectSafeInteger,
  expectString,
  expectStringArray,
  loadContentAddressedArtifact,
  parseArtifactIdentity,
  parseJsonObject,
  parseJsonValue,
  validateComponentGraph,
  type A2uiComponent,
  type A2uiServerMessage,
  type ArtifactIdentity,
  type JsonObject,
  type JsonValue,
  type WireCheckpoint,
} from '@a2ui-mesh/contracts';

export interface ContentAddressedJson<
  Payload extends JsonValue = JsonValue,
> extends ArtifactIdentity {
  readonly payload: Payload;
}

export interface GenerativeArtifactResolver {
  resolve(identity: ArtifactIdentity): Promise<unknown>;
}

export interface GenerativeCatalogCapability {
  readonly capabilityId: string;
  readonly childMode: 'list' | 'none' | 'single';
}

/**
 * Framework-neutral Catalog authority used by the normalizer.
 *
 * React and Vue adapters may implement the same authority, but the compiler
 * never imports either renderer or accepts native design-system properties.
 */
export interface GenerativeCatalogAuthority {
  readonly catalogId: string;
  readonly capabilities: readonly GenerativeCatalogCapability[];
  readonly sourceIdentity: ArtifactIdentity;
  validateProps(capabilityId: string, props: JsonObject): Promise<void> | void;
}

export interface GenerativeResourceBudget {
  readonly maxActions: number;
  readonly maxBindings: number;
  readonly maxDepth: number;
  readonly maxNodes: number;
  readonly maxPlanBytes: number;
  readonly maxRepeatedItems: number;
  readonly maxTextBytes: number;
}

export const G3_RESOURCE_BUDGET: GenerativeResourceBudget = Object.freeze({
  maxActions: 12,
  maxBindings: 64,
  maxDepth: 8,
  maxNodes: 80,
  maxPlanBytes: 131_072,
  maxRepeatedItems: 100,
  maxTextBytes: 32_768,
});

export interface GenerativeCompileContext {
  readonly orchestrationState: string;
  readonly registrationId: string;
  readonly scenarioSessionId: string;
  readonly stateVersion: number;
  readonly subjectAuthorizationScopePayloadDigest: string;
  readonly surfaceEpoch: number;
  readonly surfaceId: string;
  readonly surfaceRevision: number;
}

export interface NormalizeGenerativeUiRequest {
  readonly actionManifest: ArtifactIdentity;
  readonly bindingEvidence: ArtifactIdentity;
  readonly candidate: ArtifactIdentity;
  readonly context: GenerativeCompileContext;
  readonly uiDataProjection: ArtifactIdentity;
}

export interface GenerativeCompileResult {
  readonly checkpoint: WireCheckpoint;
  readonly validatedInput: ContentAddressedJson<JsonObject>;
}

export class GenerativeUiValidationError extends Error {
  readonly code: string;

  constructor(code: string, message = code) {
    super(message);
    this.name = 'GenerativeUiValidationError';
    this.code = code;
  }
}

export interface GenerativeUiCandidateRepeat {
  readonly collectionId: string;
  readonly templateLocalKey: string;
}

export interface GenerativeUiCandidateNode {
  readonly capabilityId: string;
  readonly children?: readonly string[];
  readonly localKey: string;
  readonly props: JsonObject;
  readonly repeat?: GenerativeUiCandidateRepeat;
  readonly semanticKey: string;
  readonly slotId: string;
}

export interface GenerativeUiPlanCandidate {
  readonly intent: string;
  readonly nodes: readonly GenerativeUiCandidateNode[];
  readonly planVersion: '1';
  readonly rootLocalKey: string;
}

interface RootBinding {
  readonly bindingId: string;
  readonly kind: 'root';
  readonly path: string;
}

interface CollectionBinding {
  readonly bindingId: string;
  readonly collectionId: string;
  readonly itemPath: string;
  readonly kind: 'collection';
}

type Binding = CollectionBinding | RootBinding;

interface Collection {
  readonly collectionId: string;
  readonly itemKeyPath: string;
  readonly rootPath: string;
}

interface ActionDefinition {
  readonly actionDefinitionId: string;
  readonly allowedCapabilityIds: readonly string[];
  readonly contextBindings: Readonly<Record<string, string>>;
  readonly effect: 'CONVERSATIONAL' | 'READ' | 'TRANSITION';
  readonly eventName: string;
  readonly executionBoundary: 'STANDARD';
}

interface LoadedAuthorities {
  readonly actionDefinitions: ReadonlyMap<string, ActionDefinition>;
  readonly actionManifest: ContentAddressedJson<JsonObject>;
  readonly bindingEvidence: ContentAddressedJson<JsonObject>;
  readonly bindings: ReadonlyMap<string, Binding>;
  readonly candidate: GenerativeUiPlanCandidate;
  readonly candidateArtifact: ContentAddressedJson<JsonObject>;
  readonly collections: ReadonlyMap<string, Collection>;
  readonly uiDataProjection: ContentAddressedJson<JsonObject>;
  readonly viewData: JsonObject;
}

interface GraphResult {
  readonly order: readonly string[];
  readonly scopes: ReadonlyMap<string, string | undefined>;
  readonly stableIds: ReadonlyMap<string, string>;
}

const digestPattern = /^[a-f0-9]{64}$/;

function object(value: JsonValue | undefined, code: string): JsonObject {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new GenerativeUiValidationError(code);
  }
  return value;
}

function array(value: JsonValue | undefined, code: string): JsonValue[] {
  if (!Array.isArray(value)) throw new GenerativeUiValidationError(code);
  return value;
}

function nonEmptyString(value: JsonValue | undefined, code: string): string {
  if (typeof value !== 'string' || value.length === 0) throw new GenerativeUiValidationError(code);
  return value;
}

function identityJson(identity: ArtifactIdentity): JsonObject {
  return { ref: identity.ref, payloadDigest: identity.payloadDigest };
}

function sameIdentity(left: ArtifactIdentity, right: ArtifactIdentity): boolean {
  return left.ref === right.ref && left.payloadDigest === right.payloadDigest;
}

function collectionRelativePath(path: string): string {
  return path.startsWith('/') ? path.slice(1) : path;
}

function parseIdentity(value: JsonValue | undefined, code: string): ArtifactIdentity {
  try {
    return parseArtifactIdentity(value);
  } catch {
    throw new GenerativeUiValidationError(code);
  }
}

export function parseGenerativeUiPlanCandidate(value: unknown): GenerativeUiPlanCandidate {
  const payload = parseJsonObject(value, '$/candidate');
  let record: Record<string, unknown>;
  try {
    record = expectRecord(payload, '$/candidate', [
      'planVersion',
      'intent',
      'rootLocalKey',
      'nodes',
    ]);
  } catch {
    throw new GenerativeUiValidationError('PLAN_SHAPE_INVALID');
  }
  let planVersion: '1';
  let intent: string;
  let rootLocalKey: string;
  let rawNodes: unknown[];
  try {
    planVersion = expectLiteral(record['planVersion'], '1', '$/candidate/planVersion');
    intent = expectString(record['intent'], '$/candidate/intent');
    rootLocalKey = expectString(record['rootLocalKey'], '$/candidate/rootLocalKey');
    rawNodes = expectArray(record['nodes'], '$/candidate/nodes');
  } catch {
    throw new GenerativeUiValidationError('PLAN_SHAPE_INVALID');
  }
  const nodes = rawNodes.map((value, index): GenerativeUiCandidateNode => {
    try {
      const node = expectRecord(
        value,
        `$/candidate/nodes/${index}`,
        ['localKey', 'capabilityId', 'slotId', 'semanticKey', 'props', 'children', 'repeat'],
        ['localKey', 'capabilityId', 'slotId', 'semanticKey', 'props'],
      );
      const children = Object.hasOwn(node, 'children')
        ? expectStringArray(node['children'], `$/candidate/nodes/${index}/children`, true)
        : undefined;
      let repeat: GenerativeUiCandidateRepeat | undefined;
      if (node['repeat'] !== undefined) {
        const rawRepeat = expectRecord(node['repeat'], `$/candidate/nodes/${index}/repeat`, [
          'collectionId',
          'templateLocalKey',
        ]);
        repeat = {
          collectionId: expectString(
            rawRepeat['collectionId'],
            `$/candidate/nodes/${index}/repeat/collectionId`,
          ),
          templateLocalKey: expectString(
            rawRepeat['templateLocalKey'],
            `$/candidate/nodes/${index}/repeat/templateLocalKey`,
          ),
        };
      }
      return {
        localKey: expectString(node['localKey'], `$/candidate/nodes/${index}/localKey`),
        capabilityId: expectString(node['capabilityId'], `$/candidate/nodes/${index}/capabilityId`),
        slotId: expectString(node['slotId'], `$/candidate/nodes/${index}/slotId`),
        semanticKey: expectString(node['semanticKey'], `$/candidate/nodes/${index}/semanticKey`),
        props: parseJsonObject(node['props'], `$/candidate/nodes/${index}/props`),
        ...(children === undefined ? {} : { children }),
        ...(repeat === undefined ? {} : { repeat }),
      };
    } catch (error) {
      if (error instanceof GenerativeUiValidationError) throw error;
      throw new GenerativeUiValidationError('PLAN_NODE_INVALID');
    }
  });
  return { intent, nodes, planVersion, rootLocalKey };
}

function parseContext(value: unknown): GenerativeCompileContext {
  try {
    const context = expectRecord(value, '$/context', [
      'registrationId',
      'scenarioSessionId',
      'orchestrationState',
      'stateVersion',
      'subjectAuthorizationScopePayloadDigest',
      'surfaceId',
      'surfaceEpoch',
      'surfaceRevision',
    ]);
    const subjectDigest = expectString(
      context['subjectAuthorizationScopePayloadDigest'],
      '$/context/subjectAuthorizationScopePayloadDigest',
    );
    if (!digestPattern.test(subjectDigest)) throw new Error('digest');
    return {
      registrationId: expectString(context['registrationId'], '$/context/registrationId'),
      scenarioSessionId: expectString(context['scenarioSessionId'], '$/context/scenarioSessionId'),
      orchestrationState: expectString(
        context['orchestrationState'],
        '$/context/orchestrationState',
      ),
      stateVersion: expectSafeInteger(context['stateVersion'], '$/context/stateVersion', 1),
      subjectAuthorizationScopePayloadDigest: subjectDigest,
      surfaceId: expectString(context['surfaceId'], '$/context/surfaceId'),
      surfaceEpoch: expectSafeInteger(context['surfaceEpoch'], '$/context/surfaceEpoch', 1),
      surfaceRevision: expectSafeInteger(
        context['surfaceRevision'],
        '$/context/surfaceRevision',
        1,
      ),
    };
  } catch {
    throw new GenerativeUiValidationError('COMPILE_CONTEXT_INVALID');
  }
}

function contextJson(context: GenerativeCompileContext): JsonObject {
  return {
    registrationId: context.registrationId,
    scenarioSessionId: context.scenarioSessionId,
    orchestrationState: context.orchestrationState,
    stateVersion: context.stateVersion,
    subjectAuthorizationScopePayloadDigest: context.subjectAuthorizationScopePayloadDigest,
    surfaceId: context.surfaceId,
    surfaceEpoch: context.surfaceEpoch,
    surfaceRevision: context.surfaceRevision,
  };
}

function decodePointerToken(token: string): string {
  return token.replaceAll('~1', '/').replaceAll('~0', '~');
}

function readPointer(input: JsonValue, pointer: string, code: string): JsonValue {
  if (pointer === '') return input;
  if (!pointer.startsWith('/')) throw new GenerativeUiValidationError(code);
  let current: JsonValue | undefined = input;
  for (const token of pointer.slice(1).split('/').map(decodePointerToken)) {
    if (Array.isArray(current)) {
      const index = Number(token);
      if (!Number.isSafeInteger(index) || index < 0) throw new GenerativeUiValidationError(code);
      current = current[index];
    } else if (typeof current === 'object' && current !== null) {
      current = current[token];
    } else {
      throw new GenerativeUiValidationError(code);
    }
    if (current === undefined) throw new GenerativeUiValidationError(code);
  }
  return current;
}

function parseBindings(payload: JsonObject): {
  bindings: ReadonlyMap<string, Binding>;
  collections: ReadonlyMap<string, Collection>;
} {
  const bindings = new Map<string, Binding>();
  for (const entry of array(payload['bindings'], 'BINDING_EVIDENCE_INVALID')) {
    const binding = object(entry, 'BINDING_EVIDENCE_INVALID');
    const bindingId = nonEmptyString(binding['bindingId'], 'BINDING_EVIDENCE_INVALID');
    if (bindings.has(bindingId)) throw new GenerativeUiValidationError('BINDING_ID_DUPLICATE');
    const kind = nonEmptyString(binding['kind'], 'BINDING_EVIDENCE_INVALID');
    if (kind === 'root') {
      bindings.set(bindingId, {
        bindingId,
        kind,
        path: nonEmptyString(binding['path'], 'BINDING_EVIDENCE_INVALID'),
      });
    } else if (kind === 'collection') {
      bindings.set(bindingId, {
        bindingId,
        kind,
        collectionId: nonEmptyString(binding['collectionId'], 'BINDING_EVIDENCE_INVALID'),
        itemPath: nonEmptyString(binding['itemPath'], 'BINDING_EVIDENCE_INVALID'),
      });
    } else {
      throw new GenerativeUiValidationError('BINDING_KIND_INVALID');
    }
  }
  const collections = new Map<string, Collection>();
  for (const entry of array(payload['collections'], 'BINDING_EVIDENCE_INVALID')) {
    const collection = object(entry, 'BINDING_EVIDENCE_INVALID');
    const collectionId = nonEmptyString(collection['collectionId'], 'BINDING_EVIDENCE_INVALID');
    if (collections.has(collectionId)) {
      throw new GenerativeUiValidationError('COLLECTION_ID_DUPLICATE');
    }
    collections.set(collectionId, {
      collectionId,
      itemKeyPath: nonEmptyString(collection['itemKeyPath'], 'BINDING_EVIDENCE_INVALID'),
      rootPath: nonEmptyString(collection['rootPath'], 'BINDING_EVIDENCE_INVALID'),
    });
  }
  return { bindings, collections };
}

function parseActionManifest(
  payload: JsonObject,
  context: GenerativeCompileContext,
): ReadonlyMap<string, ActionDefinition> {
  if (
    payload['actionManifestVersion'] !== '1' ||
    payload['registrationId'] !== context.registrationId ||
    payload['scenarioSessionId'] !== context.scenarioSessionId ||
    payload['orchestrationState'] !== context.orchestrationState ||
    payload['stateVersion'] !== context.stateVersion
  ) {
    throw new GenerativeUiValidationError('ACTION_MANIFEST_CONTEXT_MISMATCH');
  }
  const definitions = new Map<string, ActionDefinition>();
  for (const entry of array(payload['actions'], 'ACTION_MANIFEST_INVALID')) {
    try {
      const action = expectRecord(entry, '$/actionManifest/actions', [
        'actionDefinitionId',
        'effect',
        'executionBoundary',
        'eventName',
        'allowedCapabilityIds',
        'contextBindings',
      ]);
      const actionDefinitionId = expectString(
        action['actionDefinitionId'],
        '$/actionManifest/actionDefinitionId',
      );
      if (definitions.has(actionDefinitionId)) {
        throw new GenerativeUiValidationError('ACTION_DEFINITION_DUPLICATE');
      }
      const effect = expectString(action['effect'], '$/actionManifest/effect');
      if (effect !== 'CONVERSATIONAL' && effect !== 'READ' && effect !== 'TRANSITION') {
        throw new GenerativeUiValidationError('ACTION_EFFECT_NOT_AUTHORIZED');
      }
      expectLiteral(action['executionBoundary'], 'STANDARD', '$/actionManifest/executionBoundary');
      const rawContext = expectOpenRecord(
        action['contextBindings'],
        '$/actionManifest/contextBindings',
      );
      const contextBindings = Object.fromEntries(
        Object.entries(rawContext).map(([key, value]) => [
          key,
          expectString(value, `$/actionManifest/contextBindings/${key}`),
        ]),
      );
      definitions.set(actionDefinitionId, {
        actionDefinitionId,
        effect,
        executionBoundary: 'STANDARD',
        eventName: expectString(action['eventName'], '$/actionManifest/eventName'),
        allowedCapabilityIds: expectStringArray(
          action['allowedCapabilityIds'],
          '$/actionManifest/allowedCapabilityIds',
        ),
        contextBindings,
      });
    } catch (error) {
      if (error instanceof GenerativeUiValidationError) throw error;
      throw new GenerativeUiValidationError('ACTION_MANIFEST_INVALID');
    }
  }
  return definitions;
}

function countTextBytes(value: JsonValue): number {
  if (typeof value === 'string') return new TextEncoder().encode(value).byteLength;
  if (Array.isArray(value)) {
    return value.reduce<number>((total, entry) => total + countTextBytes(entry), 0);
  }
  if (typeof value === 'object' && value !== null) {
    return Object.values(value).reduce<number>((total, entry) => total + countTextBytes(entry), 0);
  }
  return 0;
}

export class GenerativeUiCompiler {
  readonly #budget: GenerativeResourceBudget;
  readonly #catalog: GenerativeCatalogAuthority;
  readonly #clock: { now(): Date };
  readonly #resolver: GenerativeArtifactResolver;

  constructor(
    resolver: GenerativeArtifactResolver,
    catalog: GenerativeCatalogAuthority,
    options: {
      readonly budget?: GenerativeResourceBudget;
      readonly clock?: { now(): Date };
    } = {},
  ) {
    this.#resolver = resolver;
    this.#catalog = catalog;
    this.#budget = options.budget ?? G3_RESOURCE_BUDGET;
    this.#clock = options.clock ?? { now: () => new Date() };
  }

  async #load(identity: ArtifactIdentity, code: string): Promise<ContentAddressedJson<JsonObject>> {
    let loaded;
    try {
      loaded = await loadContentAddressedArtifact(await this.#resolver.resolve(identity));
    } catch {
      throw new GenerativeUiValidationError(code);
    }
    if (!sameIdentity(loaded, identity)) throw new GenerativeUiValidationError(code);
    return {
      ref: loaded.ref,
      payloadDigest: loaded.payloadDigest,
      payload: object(loaded.payload, code),
    };
  }

  async #loadAuthorities(request: NormalizeGenerativeUiRequest): Promise<LoadedAuthorities> {
    const context = parseContext(request.context);
    const [candidateArtifact, uiDataProjection, bindingEvidence, actionManifest] =
      await Promise.all([
        this.#load(request.candidate, 'PLAN_ARTIFACT_INVALID'),
        this.#load(request.uiDataProjection, 'UI_DATA_PROJECTION_INVALID'),
        this.#load(request.bindingEvidence, 'BINDING_EVIDENCE_INVALID'),
        this.#load(request.actionManifest, 'ACTION_MANIFEST_INVALID'),
      ]);
    const ui = uiDataProjection.payload;
    if (
      ui['projectionVersion'] !== '1' ||
      ui['registrationId'] !== context.registrationId ||
      ui['scenarioSessionId'] !== context.scenarioSessionId ||
      ui['orchestrationState'] !== context.orchestrationState ||
      ui['stateVersion'] !== context.stateVersion ||
      ui['subjectAuthorizationScopePayloadDigest'] !==
        context.subjectAuthorizationScopePayloadDigest
    ) {
      throw new GenerativeUiValidationError('UI_DATA_CONTEXT_MISMATCH');
    }
    const expiresAt = Date.parse(nonEmptyString(ui['expiresAt'], 'UI_DATA_EXPIRY_INVALID'));
    if (!Number.isFinite(expiresAt) || expiresAt <= this.#clock.now().getTime()) {
      throw new GenerativeUiValidationError('UI_DATA_EXPIRED');
    }
    if (
      !sameIdentity(
        parseIdentity(bindingEvidence.payload['uiDataProjection'], 'BINDING_EVIDENCE_INVALID'),
        uiDataProjection,
      )
    ) {
      throw new GenerativeUiValidationError('BINDING_PROJECTION_MISMATCH');
    }
    const { bindings, collections } = parseBindings(bindingEvidence.payload);
    return {
      actionDefinitions: parseActionManifest(actionManifest.payload, context),
      actionManifest,
      bindingEvidence,
      bindings,
      candidate: parseGenerativeUiPlanCandidate(candidateArtifact.payload),
      candidateArtifact,
      collections,
      uiDataProjection,
      viewData: object(ui['viewData'], 'VIEW_DATA_INVALID'),
    };
  }

  async #buildGraph(
    candidate: GenerativeUiPlanCandidate,
    collections: ReadonlyMap<string, Collection>,
    viewData: JsonObject,
    surfaceId: string,
  ): Promise<GraphResult> {
    if (candidate.nodes.length === 0) throw new GenerativeUiValidationError('PLAN_EMPTY');
    if (candidate.nodes.length > this.#budget.maxNodes) {
      throw new GenerativeUiValidationError('PLAN_NODE_BUDGET_EXCEEDED');
    }
    const byKey = new Map(candidate.nodes.map((node) => [node.localKey, node]));
    if (byKey.size !== candidate.nodes.length) {
      throw new GenerativeUiValidationError('PLAN_LOCAL_KEY_DUPLICATE');
    }
    if (!byKey.has(candidate.rootLocalKey)) {
      throw new GenerativeUiValidationError('PLAN_ROOT_MISSING');
    }
    const capabilities = new Map(
      this.#catalog.capabilities.map((capability) => [capability.capabilityId, capability]),
    );
    const parents = new Map<string, string>();
    const adjacency = new Map<string, readonly string[]>();
    for (const node of candidate.nodes) {
      const capability = capabilities.get(node.capabilityId);
      if (capability === undefined) {
        throw new GenerativeUiValidationError('CATALOG_CAPABILITY_NOT_AUTHORIZED');
      }
      if (
        Object.hasOwn(node.props, 'id') ||
        Object.hasOwn(node.props, 'component') ||
        Object.hasOwn(node.props, 'child') ||
        Object.hasOwn(node.props, 'children') ||
        Object.hasOwn(node.props, 'catalogId')
      ) {
        throw new GenerativeUiValidationError('PLAN_AUTHORITY_FIELD_FORBIDDEN');
      }
      if (node.repeat !== undefined && node.children !== undefined) {
        throw new GenerativeUiValidationError('PLAN_STRUCTURE_AMBIGUOUS');
      }
      const children =
        node.repeat === undefined ? (node.children ?? []) : [node.repeat.templateLocalKey];
      if (capability.childMode === 'none' && children.length > 0) {
        throw new GenerativeUiValidationError('PLAN_CHILDREN_NOT_ALLOWED');
      }
      if (
        capability.childMode === 'single' &&
        (children.length !== 1 || node.repeat !== undefined)
      ) {
        throw new GenerativeUiValidationError('PLAN_SINGLE_CHILD_REQUIRED');
      }
      if (
        capability.childMode === 'list' &&
        node.children === undefined &&
        node.repeat === undefined
      ) {
        throw new GenerativeUiValidationError('PLAN_CHILD_LIST_REQUIRED');
      }
      if (node.repeat !== undefined && !collections.has(node.repeat.collectionId)) {
        throw new GenerativeUiValidationError('PLAN_COLLECTION_UNKNOWN');
      }
      for (const child of children) {
        if (!byKey.has(child)) throw new GenerativeUiValidationError('PLAN_CHILD_DANGLING');
        if (parents.has(child))
          throw new GenerativeUiValidationError('PLAN_CHILD_MULTIPLE_PARENTS');
        parents.set(child, node.localKey);
      }
      adjacency.set(node.localKey, children);
    }
    if (parents.has(candidate.rootLocalKey)) {
      throw new GenerativeUiValidationError('PLAN_ROOT_HAS_PARENT');
    }
    let repeatedItems = 0;
    for (const node of candidate.nodes) {
      if (node.repeat === undefined) continue;
      const collection = collections.get(node.repeat.collectionId);
      if (collection === undefined)
        throw new GenerativeUiValidationError('PLAN_COLLECTION_UNKNOWN');
      const items = readPointer(viewData, collection.rootPath, 'PLAN_COLLECTION_PATH_INVALID');
      if (!Array.isArray(items)) throw new GenerativeUiValidationError('PLAN_COLLECTION_NOT_ARRAY');
      repeatedItems += items.length;
    }
    if (repeatedItems > this.#budget.maxRepeatedItems) {
      throw new GenerativeUiValidationError('PLAN_REPEAT_BUDGET_EXCEEDED');
    }

    const order: string[] = [];
    const scopes = new Map<string, string | undefined>();
    const stableIds = new Map<string, string>();
    const usedStableIds = new Set<string>();
    const visiting = new Set<string>();
    const visit = async (
      localKey: string,
      parentStableId: string,
      scope: string | undefined,
      depth: number,
    ): Promise<void> => {
      if (depth > this.#budget.maxDepth) {
        throw new GenerativeUiValidationError('PLAN_DEPTH_BUDGET_EXCEEDED');
      }
      if (visiting.has(localKey)) throw new GenerativeUiValidationError('PLAN_GRAPH_CYCLE');
      if (stableIds.has(localKey)) return;
      const node = byKey.get(localKey);
      if (node === undefined) throw new GenerativeUiValidationError('PLAN_CHILD_DANGLING');
      visiting.add(localKey);
      const digest = await digestJson({
        parentStableId,
        slotId: node.slotId,
        semanticCapabilityId: node.capabilityId,
        semanticKey: node.semanticKey,
      });
      // A2UI v0.9 does not carry a root ID in createSurface. The web_core runtime therefore
      // resolves the conventional literal `root`; descendants retain content-stable IDs.
      const stableId = localKey === candidate.rootLocalKey ? 'root' : `cmp-${digest.slice(0, 24)}`;
      if (usedStableIds.has(stableId)) {
        throw new GenerativeUiValidationError('PLAN_STABLE_ID_COLLISION');
      }
      usedStableIds.add(stableId);
      stableIds.set(localKey, stableId);
      scopes.set(localKey, scope);
      order.push(localKey);
      const children = adjacency.get(localKey) ?? [];
      for (const child of children) {
        const childScope =
          node.repeat?.templateLocalKey === child ? node.repeat.collectionId : scope;
        await visit(child, stableId, childScope, depth + 1);
      }
      visiting.delete(localKey);
    };
    await visit(candidate.rootLocalKey, `surface:${surfaceId}`, undefined, 1);
    if (order.length !== candidate.nodes.length) {
      throw new GenerativeUiValidationError('PLAN_GRAPH_UNREACHABLE');
    }
    return { order, scopes, stableIds };
  }

  async #normalize(
    request: NormalizeGenerativeUiRequest,
  ): Promise<ContentAddressedJson<JsonObject>> {
    const context = parseContext(request.context);
    const authorities = await this.#loadAuthorities({ ...request, context });
    const candidateJson = authorities.candidateArtifact.payload;
    if (
      new TextEncoder().encode(canonicalizeJson(candidateJson)).byteLength >
      this.#budget.maxPlanBytes
    ) {
      throw new GenerativeUiValidationError('PLAN_BYTE_BUDGET_EXCEEDED');
    }
    if (countTextBytes(candidateJson) > this.#budget.maxTextBytes) {
      throw new GenerativeUiValidationError('PLAN_TEXT_BUDGET_EXCEEDED');
    }
    const graph = await this.#buildGraph(
      authorities.candidate,
      authorities.collections,
      authorities.viewData,
      context.surfaceId,
    );
    const nodes = new Map(authorities.candidate.nodes.map((node) => [node.localKey, node]));
    let bindingCount = 0;
    let actionCount = 0;

    const resolveValue = (
      value: JsonValue,
      capabilityId: string,
      scope: string | undefined,
    ): JsonValue => {
      if (Array.isArray(value))
        return value.map((entry) => resolveValue(entry, capabilityId, scope));
      if (typeof value !== 'object' || value === null) return value;
      const keys = Object.keys(value);
      if (Object.hasOwn(value, '$binding')) {
        if (keys.length !== 1) throw new GenerativeUiValidationError('PLAN_BINDING_REF_INVALID');
        const bindingId = nonEmptyString(value['$binding'], 'PLAN_BINDING_REF_INVALID');
        const binding = authorities.bindings.get(bindingId);
        if (binding === undefined) throw new GenerativeUiValidationError('PLAN_BINDING_UNKNOWN');
        bindingCount += 1;
        if (binding.kind === 'root') return { path: binding.path };
        if (binding.collectionId !== scope) {
          throw new GenerativeUiValidationError('PLAN_COLLECTION_SCOPE_MISMATCH');
        }
        return { path: collectionRelativePath(binding.itemPath) };
      }
      if (Object.hasOwn(value, '$action')) {
        if (keys.length !== 1) throw new GenerativeUiValidationError('PLAN_ACTION_REF_INVALID');
        const actionId = nonEmptyString(value['$action'], 'PLAN_ACTION_REF_INVALID');
        const action = authorities.actionDefinitions.get(actionId);
        if (action === undefined) throw new GenerativeUiValidationError('PLAN_ACTION_UNKNOWN');
        if (!action.allowedCapabilityIds.includes(capabilityId)) {
          throw new GenerativeUiValidationError('PLAN_ACTION_PLACEMENT_INVALID');
        }
        actionCount += 1;
        const contextBindings: JsonObject = {};
        for (const [key, bindingId] of Object.entries(action.contextBindings)) {
          const binding = authorities.bindings.get(bindingId);
          if (binding === undefined) throw new GenerativeUiValidationError('PLAN_BINDING_UNKNOWN');
          bindingCount += 1;
          if (binding.kind === 'collection' && binding.collectionId !== scope) {
            throw new GenerativeUiValidationError('PLAN_COLLECTION_SCOPE_MISMATCH');
          }
          contextBindings[key] = {
            path: binding.kind === 'root' ? binding.path : collectionRelativePath(binding.itemPath),
          };
        }
        return { event: { name: action.eventName, context: contextBindings } };
      }
      if (keys.some((key) => key.startsWith('$'))) {
        throw new GenerativeUiValidationError('PLAN_REFERENCE_KIND_UNKNOWN');
      }
      return Object.fromEntries(
        Object.entries(value).map(([key, entry]) => [
          key,
          resolveValue(entry, capabilityId, scope),
        ]),
      );
    };

    const components: JsonObject[] = [];
    for (const localKey of graph.order) {
      const node = nodes.get(localKey);
      const stableId = graph.stableIds.get(localKey);
      if (node === undefined || stableId === undefined) {
        throw new GenerativeUiValidationError('PLAN_NORMALIZATION_INTERNAL_ERROR');
      }
      const capability = this.#catalog.capabilities.find(
        (entry) => entry.capabilityId === node.capabilityId,
      );
      if (capability === undefined) {
        throw new GenerativeUiValidationError('CATALOG_CAPABILITY_NOT_AUTHORIZED');
      }
      const props = resolveValue(node.props, node.capabilityId, graph.scopes.get(localKey));
      const resolvedProps = object(props, 'PLAN_PROPS_INVALID');
      if (capability.childMode === 'list') {
        resolvedProps['children'] =
          node.repeat === undefined
            ? (node.children ?? []).map((child) => {
                const childId = graph.stableIds.get(child);
                if (childId === undefined) {
                  throw new GenerativeUiValidationError('PLAN_CHILD_DANGLING');
                }
                return childId;
              })
            : {
                componentId: graph.stableIds.get(node.repeat.templateLocalKey) ?? '',
                path: authorities.collections.get(node.repeat.collectionId)?.rootPath ?? '',
              };
      } else if (capability.childMode === 'single') {
        const childKey = node.children?.[0];
        const childId = childKey === undefined ? undefined : graph.stableIds.get(childKey);
        if (childId === undefined) throw new GenerativeUiValidationError('PLAN_CHILD_DANGLING');
        resolvedProps['child'] = childId;
      }
      try {
        await this.#catalog.validateProps(node.capabilityId, resolvedProps);
      } catch {
        throw new GenerativeUiValidationError('CATALOG_PROPS_INVALID');
      }
      components.push({ id: stableId, component: node.capabilityId, ...resolvedProps });
    }
    if (bindingCount > this.#budget.maxBindings) {
      throw new GenerativeUiValidationError('PLAN_BINDING_BUDGET_EXCEEDED');
    }
    if (actionCount > this.#budget.maxActions) {
      throw new GenerativeUiValidationError('PLAN_ACTION_BUDGET_EXCEEDED');
    }
    const rootComponentId = graph.stableIds.get(authorities.candidate.rootLocalKey);
    if (rootComponentId === undefined) throw new GenerativeUiValidationError('PLAN_ROOT_MISSING');
    validateComponentGraph(
      components as A2uiComponent[],
      rootComponentId,
      new Set(this.#catalog.capabilities.map(({ capabilityId }) => capabilityId)),
    );
    const payload: JsonObject = {
      validatedGenerativeCompileInputVersion: '1',
      context: contextJson(context),
      catalogSource: identityJson(this.#catalog.sourceIdentity),
      catalogId: this.#catalog.catalogId,
      candidate: identityJson(request.candidate),
      uiDataProjection: identityJson(request.uiDataProjection),
      bindingEvidence: identityJson(request.bindingEvidence),
      actionManifest: identityJson(request.actionManifest),
      rootComponentId,
      components,
      viewData: authorities.viewData,
      resourceUsage: {
        nodes: components.length,
        bindings: bindingCount,
        actions: actionCount,
      },
    };
    return {
      ref: `urn:a2ui:validated-generative-compile-input:${context.scenarioSessionId}:${context.stateVersion}`,
      payloadDigest: await digestJson(payload),
      payload,
    };
  }

  async normalize(
    request: NormalizeGenerativeUiRequest,
  ): Promise<ContentAddressedJson<JsonObject>> {
    return this.#normalize(request);
  }

  async compile(value: unknown): Promise<GenerativeCompileResult> {
    let input;
    try {
      input = await loadContentAddressedArtifact(value);
    } catch {
      throw new GenerativeUiValidationError('VALIDATED_COMPILE_INPUT_INVALID');
    }
    const payload = object(input.payload, 'VALIDATED_COMPILE_INPUT_INVALID');
    if (payload['validatedGenerativeCompileInputVersion'] !== '1') {
      throw new GenerativeUiValidationError('VALIDATED_COMPILE_INPUT_INVALID');
    }
    const context = parseContext(payload['context']);
    const catalogSource = parseIdentity(payload['catalogSource'], 'CATALOG_SOURCE_MISMATCH');
    if (
      !sameIdentity(catalogSource, this.#catalog.sourceIdentity) ||
      payload['catalogId'] !== this.#catalog.catalogId
    ) {
      throw new GenerativeUiValidationError('CATALOG_SOURCE_MISMATCH');
    }
    const expected = await this.#normalize({
      context,
      candidate: parseIdentity(payload['candidate'], 'VALIDATED_COMPILE_INPUT_INVALID'),
      uiDataProjection: parseIdentity(
        payload['uiDataProjection'],
        'VALIDATED_COMPILE_INPUT_INVALID',
      ),
      bindingEvidence: parseIdentity(payload['bindingEvidence'], 'VALIDATED_COMPILE_INPUT_INVALID'),
      actionManifest: parseIdentity(payload['actionManifest'], 'VALIDATED_COMPILE_INPUT_INVALID'),
    });
    if (
      input.ref !== expected.ref ||
      input.payloadDigest !== expected.payloadDigest ||
      canonicalizeJson(payload) !== canonicalizeJson(expected.payload)
    ) {
      throw new GenerativeUiValidationError('VALIDATED_COMPILE_INPUT_SUBSTITUTED');
    }
    const components = array(payload['components'], 'VALIDATED_COMPILE_INPUT_INVALID').map(
      (component) => object(component, 'VALIDATED_COMPILE_INPUT_INVALID'),
    );
    const viewData = object(payload['viewData'], 'VALIDATED_COMPILE_INPUT_INVALID');
    const operations: A2uiServerMessage[] = [
      {
        version: 'v0.9',
        createSurface: {
          surfaceId: context.surfaceId,
          catalogId: this.#catalog.catalogId,
          sendDataModel: false,
        },
      },
      {
        version: 'v0.9',
        updateComponents: {
          surfaceId: context.surfaceId,
          components: components as A2uiComponent[],
        },
      },
      {
        version: 'v0.9',
        updateDataModel: { surfaceId: context.surfaceId, path: '/', value: viewData },
      },
    ];
    const checkpoint: WireCheckpoint = {
      surfaceId: context.surfaceId,
      catalogId: this.#catalog.catalogId,
      surfaceEpoch: context.surfaceEpoch,
      surfaceRevision: context.surfaceRevision,
      checkpointDigest: await digestCheckpointOperations(operations),
      operations,
    };
    return {
      checkpoint,
      validatedInput: {
        ref: input.ref,
        payloadDigest: input.payloadDigest,
        payload,
      },
    };
  }
}

export class InMemoryGenerativeArtifactResolver implements GenerativeArtifactResolver {
  readonly #artifacts = new Map<string, unknown>();

  add(artifact: ContentAddressedJson): void {
    this.#artifacts.set(`${artifact.ref}#${artifact.payloadDigest}`, artifact);
  }

  resolve(identity: ArtifactIdentity): Promise<unknown> {
    const artifact = this.#artifacts.get(`${identity.ref}#${identity.payloadDigest}`);
    if (artifact === undefined) throw new GenerativeUiValidationError('ARTIFACT_NOT_FOUND');
    return Promise.resolve(artifact);
  }
}

export async function contentAddressJson(
  ref: string,
  payload: unknown,
): Promise<ContentAddressedJson> {
  const json = parseJsonValue(payload);
  return { ref, payloadDigest: await digestJson(json), payload: json };
}
