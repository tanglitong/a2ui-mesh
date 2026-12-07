import {
  canonicalizeJson,
  digestJson,
  loadContentAddressedArtifact,
  parseArtifactIdentity,
  parseJsonValue,
  type ArtifactIdentity,
  type JsonObject,
  type JsonValue,
} from '@a2ui-mesh/contracts';

export type UiDataProjectionStatus = 'fixed_error' | 'host_fallback' | 'normal_view_data';

export interface ContentAddressed<Payload extends JsonValue = JsonValue> extends ArtifactIdentity {
  readonly payload: Payload;
}

export interface UiAssemblySource {
  readonly assemblyEvidence: ContentAddressed<JsonObject>;
  readonly expiresAt: string;
  readonly readReceipts: readonly ContentAddressed<JsonObject>[];
  readonly sourceRevisionSet: ContentAddressed<JsonObject>;
  readonly status: UiDataProjectionStatus;
  readonly viewData?: unknown;
}

export interface UiProjectionContext {
  readonly orchestrationState: string;
  readonly platformRunId: string;
  readonly registrationId: string;
  readonly scenarioSessionId: string;
  readonly stateVersion: number;
  readonly subjectAuthorizationScopePayloadDigest: string;
}

export type BindingDefinition =
  | { readonly bindingId: string; readonly kind: 'root'; readonly path: string }
  | {
      readonly bindingId: string;
      readonly collectionId: string;
      readonly itemPath: string;
      readonly kind: 'collection';
    };

export interface CollectionDefinition {
  readonly collectionId: string;
  readonly itemKeyPath: string;
  readonly rootPath: string;
}

export interface UiProjectionPolicy {
  readonly bindings: readonly BindingDefinition[];
  readonly collections: readonly CollectionDefinition[];
  readonly modelDataPaths: readonly string[];
  readonly modelDataPolicy: ArtifactIdentity;
  readonly outputProjection: ArtifactIdentity;
  readonly viewDataSchema: ArtifactIdentity;
}

export interface UiProjectionSchemaRegistry {
  validate(schema: ArtifactIdentity, input: unknown): Promise<JsonValue>;
}

export interface UiProjectionClock {
  now(): Date;
}

export interface AuthorizedUiProjectionRequest {
  readonly context: UiProjectionContext;
  readonly policy: UiProjectionPolicy;
  readonly source: UiAssemblySource;
}

export type AuthorizedUiProjectionResult =
  | {
      readonly assemblyEvidence: ArtifactIdentity;
      readonly expiresAt: string;
      readonly reasonCode: 'SOURCE_ASSEMBLY_FALLBACK';
      readonly status: 'fixed_error' | 'host_fallback';
    }
  | {
      readonly bindingEvidence: ContentAddressed<JsonObject>;
      readonly expiresAt: string;
      readonly modelDataProjection: ContentAddressed<JsonObject>;
      readonly status: 'normal_view_data';
      readonly uiDataProjection: ContentAddressed<JsonObject>;
    };

export class UiDataProjectionError extends Error {
  readonly code: string;

  constructor(code: string, message = code) {
    super(message);
    this.name = 'UiDataProjectionError';
    this.code = code;
  }
}

function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function object(value: JsonValue | undefined, code: string): JsonObject {
  if (!isObject(value)) throw new UiDataProjectionError(code);
  return value;
}

function string(value: JsonValue | undefined, code: string): string {
  if (typeof value !== 'string' || value.length === 0) throw new UiDataProjectionError(code);
  return value;
}

function identity(value: JsonValue | undefined, code: string): ArtifactIdentity {
  try {
    return parseArtifactIdentity(value, '$');
  } catch {
    throw new UiDataProjectionError(code);
  }
}

function identityJson(value: ArtifactIdentity): JsonObject {
  return { ref: value.ref, payloadDigest: value.payloadDigest };
}

function sameIdentity(left: ArtifactIdentity, right: ArtifactIdentity): boolean {
  return left.ref === right.ref && left.payloadDigest === right.payloadDigest;
}

function decodePointerToken(token: string): string {
  return token.replaceAll('~1', '/').replaceAll('~0', '~');
}

function pointerTokens(pointer: string, code: string): string[] {
  if (pointer === '') return [];
  if (!pointer.startsWith('/')) throw new UiDataProjectionError(code);
  return pointer.slice(1).split('/').map(decodePointerToken);
}

function readPointer(input: JsonValue, pointer: string, code: string): JsonValue {
  let current: JsonValue | undefined = input;
  for (const token of pointerTokens(pointer, code)) {
    if (Array.isArray(current)) {
      const index = Number(token);
      if (!Number.isSafeInteger(index) || index < 0) throw new UiDataProjectionError(code);
      current = current[index];
    } else if (isObject(current)) {
      current = current[token];
    } else {
      throw new UiDataProjectionError(code);
    }
    if (current === undefined) throw new UiDataProjectionError(code);
  }
  return current;
}

function writePointer(target: JsonObject, pointer: string, value: JsonValue): void {
  const tokens = pointerTokens(pointer, 'MODEL_DATA_PATH_INVALID');
  if (tokens.length === 0) throw new UiDataProjectionError('MODEL_DATA_ROOT_FORBIDDEN');
  let cursor = target;
  for (const token of tokens.slice(0, -1)) {
    const existing = cursor[token];
    if (existing === undefined) {
      const next: JsonObject = {};
      cursor[token] = next;
      cursor = next;
    } else {
      cursor = object(existing, 'MODEL_DATA_PATH_CONFLICT');
    }
  }
  const last = tokens.at(-1);
  if (last === undefined) throw new UiDataProjectionError('MODEL_DATA_PATH_INVALID');
  cursor[last] = value;
}

async function contentAddress(
  ref: string,
  payload: JsonObject,
): Promise<ContentAddressed<JsonObject>> {
  return { ref, payloadDigest: await digestJson(payload), payload };
}

async function loadSource(source: UiAssemblySource): Promise<UiAssemblySource> {
  const assemblyEvidence = await loadContentAddressedArtifact(
    source.assemblyEvidence,
    '$/source/assemblyEvidence',
  );
  const sourceRevisionSet = await loadContentAddressedArtifact(
    source.sourceRevisionSet,
    '$/source/sourceRevisionSet',
  );
  const readReceipts = await Promise.all(
    source.readReceipts.map((receipt, index) =>
      loadContentAddressedArtifact(receipt, `$/source/readReceipts/${index}`),
    ),
  );
  return {
    ...source,
    assemblyEvidence: {
      ...assemblyEvidence,
      payload: object(assemblyEvidence.payload, 'ASSEMBLY_EVIDENCE_INVALID'),
    },
    sourceRevisionSet: {
      ...sourceRevisionSet,
      payload: object(sourceRevisionSet.payload, 'SOURCE_REVISION_SET_INVALID'),
    },
    readReceipts: readReceipts.map((receipt) => ({
      ...receipt,
      payload: object(receipt.payload, 'READ_RECEIPT_INVALID'),
    })),
  };
}

function validateSourceIdentity(source: UiAssemblySource, context: UiProjectionContext): void {
  const evidence = source.assemblyEvidence.payload;
  for (const [field, expected] of [
    ['registrationId', context.registrationId],
    ['scenarioSessionId', context.scenarioSessionId],
    ['orchestrationState', context.orchestrationState],
    ['platformRunId', context.platformRunId],
    ['subjectAuthorizationScopePayloadDigest', context.subjectAuthorizationScopePayloadDigest],
  ] as const) {
    if (evidence[field] !== expected) throw new UiDataProjectionError('SOURCE_CONTEXT_MISMATCH');
  }
  if (evidence['stateVersion'] !== context.stateVersion) {
    throw new UiDataProjectionError('SOURCE_STATE_VERSION_MISMATCH');
  }
  if (
    !sameIdentity(
      identity(evidence['sourceRevisionSet'], 'SOURCE_REVISION_SET_INVALID'),
      source.sourceRevisionSet,
    )
  ) {
    throw new UiDataProjectionError('SOURCE_REVISION_SET_MISMATCH');
  }
}

function validateReceiptMembership(source: UiAssemblySource): void {
  const evidence = source.assemblyEvidence.payload;
  const outcomes = Array.isArray(evidence['nodeOutcomes'])
    ? evidence['nodeOutcomes']
    : [object(evidence['projectBffOutcome'], 'ASSEMBLY_OUTCOMES_INVALID')];
  const expected = outcomes.map((outcome) =>
    identity(
      object(outcome, 'ASSEMBLY_OUTCOMES_INVALID')['readExecutionReceipt'],
      'READ_RECEIPT_INVALID',
    ),
  );
  const actual = source.readReceipts.map(({ ref, payloadDigest }) => ({ ref, payloadDigest }));
  const sorted = (items: readonly ArtifactIdentity[]) =>
    [...items].sort((left, right) =>
      `${left.ref}#${left.payloadDigest}`.localeCompare(`${right.ref}#${right.payloadDigest}`),
    );
  if (
    canonicalizeJson(sorted(expected).map(identityJson)) !==
    canonicalizeJson(sorted(actual).map(identityJson))
  ) {
    throw new UiDataProjectionError('READ_RECEIPT_MEMBERSHIP_MISMATCH');
  }
  if (new Set(actual.map((item) => `${item.ref}#${item.payloadDigest}`)).size !== actual.length) {
    throw new UiDataProjectionError('READ_RECEIPT_DUPLICATE');
  }
}

function validatePolicy(source: UiAssemblySource, policy: UiProjectionPolicy): void {
  const evidence = source.assemblyEvidence.payload;
  const evidenceProjection = {
    ref: string(evidence['projectionRef'], 'OUTPUT_PROJECTION_INVALID'),
    payloadDigest: string(evidence['projectionPayloadDigest'], 'OUTPUT_PROJECTION_INVALID'),
  };
  if (!sameIdentity(evidenceProjection, policy.outputProjection)) {
    throw new UiDataProjectionError('OUTPUT_PROJECTION_MISMATCH');
  }
  if (evidence['viewDataSchemaPayloadDigest'] !== policy.viewDataSchema.payloadDigest) {
    throw new UiDataProjectionError('VIEW_DATA_SCHEMA_MISMATCH');
  }
  const bindingIds = policy.bindings.map(({ bindingId }) => bindingId);
  const collectionIds = policy.collections.map(({ collectionId }) => collectionId);
  if (new Set(bindingIds).size !== bindingIds.length)
    throw new UiDataProjectionError('BINDING_ID_DUPLICATE');
  if (new Set(collectionIds).size !== collectionIds.length) {
    throw new UiDataProjectionError('COLLECTION_ID_DUPLICATE');
  }
}

function validateBindings(viewData: JsonValue, policy: UiProjectionPolicy): JsonObject[] {
  const collections = new Map<string, { definition: CollectionDefinition; keys: string[] }>();
  for (const definition of policy.collections) {
    const value = readPointer(viewData, definition.rootPath, 'COLLECTION_ROOT_INVALID');
    if (!Array.isArray(value)) throw new UiDataProjectionError('COLLECTION_ROOT_NOT_ARRAY');
    const keys = value.map((item) => {
      const key = readPointer(item, definition.itemKeyPath, 'COLLECTION_ITEM_KEY_INVALID');
      if (typeof key !== 'string' || key.length === 0) {
        throw new UiDataProjectionError('COLLECTION_ITEM_KEY_INVALID');
      }
      return key;
    });
    if (new Set(keys).size !== keys.length)
      throw new UiDataProjectionError('COLLECTION_ITEM_KEY_DUPLICATE');
    collections.set(definition.collectionId, { definition, keys });
  }
  return policy.bindings.map((binding) => {
    if (binding.kind === 'root') {
      readPointer(viewData, binding.path, 'BINDING_PATH_NOT_AUTHORIZED');
      return { bindingId: binding.bindingId, kind: binding.kind, path: binding.path };
    }
    const collection = collections.get(binding.collectionId);
    if (collection === undefined) throw new UiDataProjectionError('COLLECTION_BINDING_UNKNOWN');
    const root = readPointer(viewData, collection.definition.rootPath, 'COLLECTION_ROOT_INVALID');
    if (!Array.isArray(root)) throw new UiDataProjectionError('COLLECTION_ROOT_NOT_ARRAY');
    for (const item of root) readPointer(item, binding.itemPath, 'BINDING_PATH_NOT_AUTHORIZED');
    return {
      bindingId: binding.bindingId,
      collectionId: binding.collectionId,
      itemPath: binding.itemPath,
      kind: binding.kind,
      resolvedItemKeys: collection.keys,
      rootPath: collection.definition.rootPath,
    };
  });
}

export class AuthorizedUiDataProjectionAssembler {
  readonly #clock: UiProjectionClock;
  readonly #schemas: UiProjectionSchemaRegistry;

  constructor(
    schemas: UiProjectionSchemaRegistry,
    clock: UiProjectionClock = { now: () => new Date() },
  ) {
    this.#schemas = schemas;
    this.#clock = clock;
  }

  async assemble(request: AuthorizedUiProjectionRequest): Promise<AuthorizedUiProjectionResult> {
    const source = await loadSource(request.source);
    validateSourceIdentity(source, request.context);
    validateReceiptMembership(source);
    validatePolicy(source, request.policy);

    const now = this.#clock.now().getTime();
    const expiresAt = Date.parse(source.expiresAt);
    if (!Number.isFinite(expiresAt) || expiresAt <= now)
      throw new UiDataProjectionError('SOURCE_EXPIRED');
    if (source.status !== 'normal_view_data') {
      return {
        assemblyEvidence: {
          ref: source.assemblyEvidence.ref,
          payloadDigest: source.assemblyEvidence.payloadDigest,
        },
        expiresAt: source.expiresAt,
        reasonCode: 'SOURCE_ASSEMBLY_FALLBACK',
        status: source.status,
      };
    }
    if (source.viewData === undefined) throw new UiDataProjectionError('VIEW_DATA_MISSING');
    const inputViewData = parseJsonValue(source.viewData, '$/source/viewData');
    const viewData = await this.#schemas.validate(request.policy.viewDataSchema, inputViewData);
    if (canonicalizeJson(inputViewData) !== canonicalizeJson(viewData)) {
      throw new UiDataProjectionError('VIEW_DATA_SCHEMA_NORMALIZATION_FORBIDDEN');
    }
    const resolvedBindings = validateBindings(viewData, request.policy);
    const modelData: JsonObject = {};
    for (const path of request.policy.modelDataPaths) {
      writePointer(modelData, path, readPointer(viewData, path, 'MODEL_DATA_PATH_INVALID'));
    }
    const sourceEvidence = identityJson(source.assemblyEvidence);
    const sourceRevisions = identityJson(source.sourceRevisionSet);
    const uiPayload: JsonObject = {
      projectionVersion: '1',
      sourceAssemblyEvidence: sourceEvidence,
      sourceRevisionSet: sourceRevisions,
      registrationId: request.context.registrationId,
      scenarioSessionId: request.context.scenarioSessionId,
      orchestrationState: request.context.orchestrationState,
      stateVersion: request.context.stateVersion,
      subjectAuthorizationScopePayloadDigest:
        request.context.subjectAuthorizationScopePayloadDigest,
      viewDataSchema: identityJson(request.policy.viewDataSchema),
      outputProjection: identityJson(request.policy.outputProjection),
      expiresAt: source.expiresAt,
      viewData,
    };
    const uiDataProjection = await contentAddress(
      `urn:a2ui:ui-data-projection:${request.context.scenarioSessionId}:${request.context.stateVersion}`,
      uiPayload,
    );
    const bindingPayload: JsonObject = {
      bindingEvidenceVersion: '1',
      uiDataProjection: identityJson(uiDataProjection),
      bindings: resolvedBindings,
      collections: request.policy.collections.map((definition) => ({ ...definition })),
    };
    const modelPayload: JsonObject = {
      modelDataProjectionVersion: '1',
      sourceUiDataProjection: identityJson(uiDataProjection),
      modelDataPolicy: identityJson(request.policy.modelDataPolicy),
      subjectAuthorizationScopePayloadDigest:
        request.context.subjectAuthorizationScopePayloadDigest,
      expiresAt: source.expiresAt,
      data: modelData,
    };
    return {
      bindingEvidence: await contentAddress(
        `urn:a2ui:binding-evidence:${request.context.scenarioSessionId}:${request.context.stateVersion}`,
        bindingPayload,
      ),
      expiresAt: source.expiresAt,
      modelDataProjection: await contentAddress(
        `urn:a2ui:model-data-projection:ui:${request.context.scenarioSessionId}:${request.context.stateVersion}`,
        modelPayload,
      ),
      status: 'normal_view_data',
      uiDataProjection,
    };
  }
}
