import {
  canonicalizeJson,
  digestJson,
  loadContentAddressedArtifact,
  parseArtifactIdentity,
  parseJsonObject,
  parseJsonValue,
  type ArtifactIdentity,
  type ContentAddressedArtifact,
  type JsonObject,
  type JsonValue,
} from '@a2ui-mesh/contracts';
import type { ProjectIntegrationValidator } from '@a2ui-mesh/project-integration';

export type ReadFailureStatus = 'business_error' | 'cancelled' | 'denied' | 'timeout';

export type ReadSourcePosition =
  | { readonly mode: 'observed_only'; readonly observedAt: string }
  | { readonly mode: 'revision'; readonly sourceRevision: string }
  | { readonly mode: 'snapshot_token'; readonly snapshotToken: ArtifactIdentity };

export type BusinessPortReadResult =
  | {
      readonly data: unknown;
      readonly expiresAt: string;
      readonly sourcePosition: ReadSourcePosition;
      readonly status: 'success';
    }
  | { readonly code: string; readonly status: 'denied' }
  | { readonly code: string; readonly retryable: boolean; readonly status: 'business_error' }
  | { readonly status: 'cancelled' | 'timeout' };

export interface BusinessPortAdapterInvocation {
  readonly authorizationScopePayloadDigest: string;
  readonly binding: ArtifactIdentity;
  readonly consumedSnapshotToken?: {
    readonly producerRequirementId: string;
    readonly token: ArtifactIdentity;
    readonly tokenSchemaPayloadDigest: string;
  };
  readonly input: JsonValue;
  readonly signal: AbortSignal;
  readonly toolCallId: string;
}

export interface BusinessPortAdapter {
  invokeRead(invocation: BusinessPortAdapterInvocation): Promise<unknown>;
}

export interface BusinessAuthorizationRequest {
  readonly authorizationScopePayloadDigest: string;
  readonly binding: ArtifactIdentity;
  readonly inputDigest: string;
  readonly partition: JsonObject;
  readonly port: ArtifactIdentity;
  readonly registrationId: string;
  readonly requirementId: string;
}

export type BusinessAuthorizationDecision =
  { readonly allowed: true } | { readonly allowed: false; readonly code: string };

export interface BusinessAuthorizer {
  authorize(request: BusinessAuthorizationRequest): Promise<BusinessAuthorizationDecision>;
}

export interface BusinessDataSchemaRegistry {
  validate(schema: ArtifactIdentity, input: unknown): Promise<JsonValue>;
}

export interface BusinessProjectionRegistry {
  project(projection: ArtifactIdentity, input: JsonValue): Promise<unknown>;
}

export interface AssemblyFallbackRegistry {
  resolve(
    assembly: ArtifactIdentity,
    mode: 'fixed_error' | 'host_fallback',
  ): ArtifactIdentity | undefined;
}

export interface BusinessRuntimeClock {
  now(): Date;
}

export interface BusinessStateFence {
  isCurrent(context: AssemblyExecutionContext): Promise<boolean>;
}

export interface AssemblyExecutionContext {
  readonly attemptId?: string;
  readonly authorizationScopePayloadDigest: string;
  readonly cacheNamespaceVersion: string;
  readonly orchestrationState: string;
  readonly partition: JsonObject;
  readonly platformRunId: string;
  readonly registrationId: string;
  readonly scenarioSessionId: string;
  readonly stateVersion: number;
  readonly toolCallId?: string;
}

export interface AssemblyExecutionRequest {
  readonly assembly: ArtifactIdentity;
  readonly context: AssemblyExecutionContext;
  readonly integration: ArtifactIdentity;
  readonly trustedInput: unknown;
}

export interface ContentAddressed<Payload extends JsonValue = JsonValue> extends ArtifactIdentity {
  readonly payload: Payload;
}

export interface AssemblyExecutionResult {
  readonly assemblyEvidence: ContentAddressed<JsonObject>;
  readonly expiresAt: string;
  readonly readReceipts: readonly ContentAddressed<JsonObject>[];
  readonly sourceRevisionSet: ContentAddressed<JsonObject>;
  readonly status: 'fixed_error' | 'host_fallback' | 'normal_view_data';
  readonly viewData?: JsonValue;
}

export interface RegisteredReadToolExecutionContext {
  readonly attemptId: string;
  readonly authorizationScopePayloadDigest: string;
  readonly cacheNamespaceVersion: string;
  readonly partition: JsonObject;
  readonly platformRunId: string;
  readonly registrationId: string;
  readonly toolCallId: string;
}

export interface RegisteredReadToolExecutionRequest {
  readonly assembly: ArtifactIdentity;
  readonly context: RegisteredReadToolExecutionContext;
  readonly invocation: unknown;
  readonly signal?: AbortSignal;
}

export type RegisteredReadToolExecutionResult =
  | {
      readonly businessResult: ContentAddressed<JsonValue>;
      readonly data: JsonValue;
      readonly expiresAt: string;
      readonly receipt: ContentAddressed<JsonObject>;
      readonly sourcePosition: ReadSourcePosition;
      readonly status: 'success';
    }
  | {
      readonly code?: string;
      readonly receipt: ContentAddressed<JsonObject>;
      readonly retryable?: boolean;
      readonly status: ReadFailureStatus;
    };

export interface RegisteredProjectIntegration {
  readonly assemblyIds: readonly ArtifactIdentity[];
  readonly identity: ArtifactIdentity;
  readonly partition: JsonObject;
  readonly registrationId: string;
}

export class BusinessRuntimeError extends Error {
  readonly code: string;

  constructor(code: string, message = code) {
    super(message);
    this.name = 'BusinessRuntimeError';
    this.code = code;
  }
}

interface ArtifactRecord {
  readonly identity: ArtifactIdentity;
  readonly payload: JsonObject;
}

interface IntegrationRecord extends RegisteredProjectIntegration {
  readonly assemblies: ReadonlyMap<string, ArtifactRecord>;
  readonly bindingsByPort: ReadonlyMap<string, ArtifactRecord>;
  readonly ports: ReadonlyMap<string, ArtifactRecord>;
}

type NodeResult = RegisteredReadToolExecutionResult;
type NodeSuccess = Extract<RegisteredReadToolExecutionResult, { readonly status: 'success' }>;
type NodeFailure = Exclude<RegisteredReadToolExecutionResult, NodeSuccess>;
type ReadExecutionContext = AssemblyExecutionContext | RegisteredReadToolExecutionContext;

interface CacheEntry {
  readonly businessResult: ContentAddressed<JsonValue>;
  readonly data: JsonValue;
  readonly expiresAt: string;
  readonly sourcePosition: ReadSourcePosition;
  readonly storedAt: string;
}

export interface SubjectReadCache {
  get(key: string): Promise<CacheEntry | undefined>;
  set(key: string, entry: CacheEntry): Promise<void>;
}

export class MemorySubjectReadCache implements SubjectReadCache {
  readonly #entries = new Map<string, CacheEntry>();

  get(key: string): Promise<CacheEntry | undefined> {
    return Promise.resolve(this.#entries.get(key));
  }

  set(key: string, entry: CacheEntry): Promise<void> {
    this.#entries.set(key, entry);
    return Promise.resolve();
  }
}

export interface BusinessRuntimeDependencies {
  readonly authorizer: BusinessAuthorizer;
  readonly cache?: SubjectReadCache;
  readonly clock?: BusinessRuntimeClock;
  readonly fallbacks: AssemblyFallbackRegistry;
  readonly integrationValidator: ProjectIntegrationValidator;
  readonly projections: BusinessProjectionRegistry;
  readonly schemas: BusinessDataSchemaRegistry;
  readonly stateFence?: BusinessStateFence;
}

const systemClock: BusinessRuntimeClock = { now: () => new Date() };
const currentStateFence: BusinessStateFence = { isCurrent: () => Promise.resolve(true) };
const normalizedReadInvocationFields = new Set([
  'attemptId',
  'authEpoch',
  'candidatePayloadDigest',
  'effect',
  'inputSchema',
  'integrationSet',
  'invocationVersion',
  'membershipVersion',
  'normalizedInput',
  'normalizedInputDigest',
  'partition',
  'platformRunId',
  'portBinding',
  'portContract',
  'registrationId',
  'requirementId',
  'subjectAuthorizationScope',
  'toolCallId',
  'toolId',
  'toolVersion',
]);

function isObject(value: JsonValue | undefined): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function identityJson(value: ArtifactIdentity): JsonObject {
  return { ref: value.ref, payloadDigest: value.payloadDigest };
}

function sourcePositionJson(value: ReadSourcePosition): JsonObject {
  if (value.mode === 'snapshot_token') {
    return { mode: value.mode, snapshotToken: identityJson(value.snapshotToken) };
  }
  return value.mode === 'revision'
    ? { mode: value.mode, sourceRevision: value.sourceRevision }
    : { mode: value.mode, observedAt: value.observedAt };
}

function object(value: JsonValue | undefined, path: string): JsonObject {
  if (value === undefined || !isObject(value))
    throw new BusinessRuntimeError('invalid-contract', path);
  return value;
}

function text(value: JsonValue | undefined, path: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new BusinessRuntimeError('invalid-contract', path);
  }
  return value;
}

function pointer(value: JsonValue | undefined, path: string): string {
  if (typeof value !== 'string' || (value !== '' && !value.startsWith('/'))) {
    throw new BusinessRuntimeError('invalid-contract', path);
  }
  return value;
}

function integer(value: JsonValue | undefined, path: string): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value)) {
    throw new BusinessRuntimeError('invalid-contract', path);
  }
  return value;
}

function list(value: JsonValue | undefined, path: string): JsonValue[] {
  if (!Array.isArray(value)) throw new BusinessRuntimeError('invalid-contract', path);
  return value;
}

function identity(value: JsonValue | undefined, path: string): ArtifactIdentity {
  return parseArtifactIdentity(value, path);
}

function identityKey(value: ArtifactIdentity): string {
  return `${value.ref}#${value.payloadDigest}`;
}

function artifactRecord(value: JsonValue, path: string): ArtifactRecord {
  const artifact = object(value, path);
  return {
    identity: identity(
      { ref: artifact['ref'] ?? null, payloadDigest: artifact['payloadDigest'] ?? null },
      path,
    ),
    payload: object(artifact['payload'], `${path}/payload`),
  };
}

function readPointer(input: JsonValue, pointer: string): JsonValue {
  if (pointer === '') return input;
  let current = input;
  for (const rawSegment of pointer.slice(1).split('/')) {
    const segment = rawSegment.replaceAll('~1', '/').replaceAll('~0', '~');
    if (Array.isArray(current)) {
      const index = Number(segment);
      if (!Number.isSafeInteger(index) || index < 0 || current[index] === undefined) {
        throw new BusinessRuntimeError('input-source-missing', pointer);
      }
      current = current[index];
    } else if (isObject(current) && current[segment] !== undefined) {
      current = current[segment];
    } else {
      throw new BusinessRuntimeError('input-source-missing', pointer);
    }
  }
  return current;
}

function setPointer(target: JsonValue, pointer: string, value: JsonValue): JsonValue {
  if (pointer === '') return value;
  const root = object(target, '$input');
  const segments = pointer
    .slice(1)
    .split('/')
    .map((segment) => segment.replaceAll('~1', '/').replaceAll('~0', '~'));
  let current = root;
  for (const segment of segments.slice(0, -1)) {
    const existing = current[segment];
    if (existing === undefined) {
      const child: JsonObject = {};
      current[segment] = child;
      current = child;
    } else {
      current = object(existing, pointer);
    }
  }
  const finalSegment = segments.at(-1);
  if (finalSegment === undefined) throw new BusinessRuntimeError('invalid-input-binding');
  current[finalSegment] = value;
  return root;
}

function parseSourcePosition(value: unknown): ReadSourcePosition {
  const parsed = parseJsonObject(value, '$adapter/sourcePosition');
  const mode = text(parsed['mode'], '$adapter/sourcePosition/mode');
  if (mode === 'revision') {
    return { mode, sourceRevision: text(parsed['sourceRevision'], '$adapter/sourceRevision') };
  }
  if (mode === 'snapshot_token') {
    return { mode, snapshotToken: identity(parsed['snapshotToken'], '$adapter/snapshotToken') };
  }
  if (mode === 'observed_only') {
    const observedAt = text(parsed['observedAt'], '$adapter/observedAt');
    if (Number.isNaN(Date.parse(observedAt)))
      throw new BusinessRuntimeError('invalid-source-position');
    return { mode, observedAt };
  }
  throw new BusinessRuntimeError('invalid-source-position');
}

function parseAdapterResult(value: unknown): BusinessPortReadResult {
  const result = parseJsonObject(value, '$adapter/result');
  const status = text(result['status'], '$adapter/result/status');
  if (status === 'success') {
    const expiresAt = text(result['expiresAt'], '$adapter/result/expiresAt');
    if (Number.isNaN(Date.parse(expiresAt)))
      throw new BusinessRuntimeError('invalid-result-expiry');
    return {
      status,
      data: result['data'],
      expiresAt,
      sourcePosition: parseSourcePosition(result['sourcePosition']),
    };
  }
  if (status === 'denied') return { status, code: text(result['code'], '$adapter/result/code') };
  if (status === 'business_error') {
    if (typeof result['retryable'] !== 'boolean')
      throw new BusinessRuntimeError('invalid-adapter-result');
    return {
      status,
      code: text(result['code'], '$adapter/result/code'),
      retryable: result['retryable'],
    };
  }
  if (status === 'timeout' || status === 'cancelled') return { status };
  throw new BusinessRuntimeError('invalid-adapter-result');
}

async function contentAddress<Payload extends JsonValue>(
  ref: string,
  payload: Payload,
): Promise<ContentAddressed<Payload>> {
  return { ref, payloadDigest: await digestJson(payload), payload };
}

function earliestIso(values: readonly string[]): string {
  const timestamps = values.map((value) => Date.parse(value));
  if (timestamps.some(Number.isNaN)) throw new BusinessRuntimeError('invalid-result-expiry');
  return new Date(Math.min(...timestamps)).toISOString();
}

function matchesPosition(port: ArtifactRecord, sourcePosition: ReadSourcePosition): boolean {
  const semantics = object(port.payload['readSemantics'], 'readSemantics');
  return semantics['sourcePosition'] === sourcePosition.mode;
}

function bindingProjection(
  binding: ArtifactRecord,
  name: 'requestProjection' | 'responseProjection',
) {
  return binding.payload['connector'] === 'versioned_remote_bff'
    ? identity(binding.payload[name], `${name}`)
    : undefined;
}

export class BusinessRuntime {
  readonly #adapters = new Map<string, BusinessPortAdapter>();
  readonly #authorizer: BusinessAuthorizer;
  readonly #cache: SubjectReadCache;
  readonly #clock: BusinessRuntimeClock;
  readonly #fallbacks: AssemblyFallbackRegistry;
  readonly #integrations = new Map<string, IntegrationRecord>();
  readonly #projections: BusinessProjectionRegistry;
  readonly #schemas: BusinessDataSchemaRegistry;
  readonly #stateFence: BusinessStateFence;
  readonly #validator: ProjectIntegrationValidator;

  constructor(dependencies: BusinessRuntimeDependencies) {
    this.#authorizer = dependencies.authorizer;
    this.#cache = dependencies.cache ?? new MemorySubjectReadCache();
    this.#clock = dependencies.clock ?? systemClock;
    this.#fallbacks = dependencies.fallbacks;
    this.#projections = dependencies.projections;
    this.#schemas = dependencies.schemas;
    this.#stateFence = dependencies.stateFence ?? currentStateFence;
    this.#validator = dependencies.integrationValidator;
  }

  registerAdapter(binding: ArtifactIdentity, adapter: BusinessPortAdapter): void {
    this.#adapters.set(identityKey(binding), adapter);
  }

  async registerIntegration(input: unknown): Promise<RegisteredProjectIntegration> {
    const validated = await this.#validator.validate('project_bundle', input);
    const bundle = validated.value;
    const portEntries = list(bundle['businessPortContracts'], 'businessPortContracts').map(
      (entry, index) => artifactRecord(entry, `businessPortContracts/${index}`),
    );
    const bindingEntries = list(bundle['businessPortBindings'], 'businessPortBindings').map(
      (entry, index) => artifactRecord(entry, `businessPortBindings/${index}`),
    );
    const assemblyEntries = list(bundle['viewDataAssemblies'], 'viewDataAssemblies').map(
      (entry, index) => artifactRecord(entry, `viewDataAssemblies/${index}`),
    );
    const resolvedPayload: JsonObject = {
      setVersion: '1',
      bundleDigest: validated.digest,
      partition: object(bundle['partition'], 'partition'),
      registrationId: text(bundle['registrationId'], 'registrationId'),
      scenarioRelease: identityJson(identity(bundle['scenarioRelease'], 'scenarioRelease')),
      businessPortContracts: portEntries.map((entry) => identityJson(entry.identity)),
      businessPortBindings: bindingEntries.map((entry) => identityJson(entry.identity)),
      viewDataAssemblies: assemblyEntries.map((entry) => identityJson(entry.identity)),
    };
    const resolved = await contentAddress(
      `urn:a2ui:resolved-integration:${text(bundle['registrationId'], 'registrationId')}:${validated.digest}`,
      resolvedPayload,
    );
    const ports = new Map(portEntries.map((entry) => [entry.identity.ref, entry]));
    const bindingsByPort = new Map<string, ArtifactRecord>();
    for (const binding of bindingEntries) {
      const portRef = text(binding.payload['portContractRef'], 'portContractRef');
      if (bindingsByPort.has(portRef)) throw new BusinessRuntimeError('ambiguous-business-binding');
      bindingsByPort.set(portRef, binding);
    }
    const assemblies = new Map(
      assemblyEntries.map((entry) => [identityKey(entry.identity), entry]),
    );
    const record: IntegrationRecord = {
      identity: resolved,
      partition: object(bundle['partition'], 'partition'),
      registrationId: text(bundle['registrationId'], 'registrationId'),
      assemblyIds: assemblyEntries.map((entry) => entry.identity),
      assemblies,
      bindingsByPort,
      ports,
    };
    this.#integrations.set(identityKey(resolved), record);
    return {
      identity: record.identity,
      partition: record.partition,
      registrationId: record.registrationId,
      assemblyIds: record.assemblyIds,
    };
  }

  async executeAssembly(request: AssemblyExecutionRequest): Promise<AssemblyExecutionResult> {
    const integration = this.#integrations.get(identityKey(request.integration));
    if (integration === undefined) throw new BusinessRuntimeError('integration-not-registered');
    if (
      !sameJson(integration.partition, request.context.partition) ||
      integration.registrationId !== request.context.registrationId
    ) {
      throw new BusinessRuntimeError('execution-context-mismatch');
    }
    if (!(await this.#stateFence.isCurrent(request.context))) {
      throw new BusinessRuntimeError('stale-state-version');
    }
    const assembly = integration.assemblies.get(identityKey(request.assembly));
    if (assembly === undefined) throw new BusinessRuntimeError('assembly-not-registered');
    if (
      !list(assembly.payload['allowedOrchestrationStates'], 'allowedStates').includes(
        request.context.orchestrationState,
      )
    ) {
      throw new BusinessRuntimeError('assembly-state-not-allowed');
    }
    const trustedInput = parseJsonValue(request.trustedInput, '$trustedInput');
    return assembly.payload['assemblyOwner'] === 'project_bff'
      ? this.#executeProjectBff(integration, assembly, trustedInput, request.context)
      : this.#executeGatewayAssembly(integration, assembly, trustedInput, request.context);
  }

  async executeRegisteredReadTool(
    request: RegisteredReadToolExecutionRequest,
  ): Promise<RegisteredReadToolExecutionResult> {
    const invocationArtifact = await loadContentAddressedArtifact(
      request.invocation,
      '$normalizedReadToolInvocation',
    );
    const invocation = parseJsonObject(
      invocationArtifact.payload,
      '$normalizedReadToolInvocation/payload',
    );
    if (Object.keys(invocation).some((key) => !normalizedReadInvocationFields.has(key))) {
      throw new BusinessRuntimeError('tool-invocation-field-forbidden');
    }
    if (
      invocation['invocationVersion'] !== '1' ||
      invocation['effect'] !== 'READ' ||
      invocation['platformRunId'] !== request.context.platformRunId ||
      invocation['attemptId'] !== request.context.attemptId ||
      invocation['toolCallId'] !== request.context.toolCallId ||
      invocation['registrationId'] !== request.context.registrationId ||
      !sameJson(object(invocation['partition'], 'invocation.partition'), request.context.partition)
    ) {
      throw new BusinessRuntimeError('tool-execution-context-mismatch');
    }
    const authorizationScope = identity(
      invocation['subjectAuthorizationScope'],
      'invocation.subjectAuthorizationScope',
    );
    if (authorizationScope.payloadDigest !== request.context.authorizationScopePayloadDigest) {
      throw new BusinessRuntimeError('tool-authorization-scope-mismatch');
    }
    const integrationIdentity = identity(invocation['integrationSet'], 'invocation.integrationSet');
    const integration = this.#integrations.get(identityKey(integrationIdentity));
    if (integration === undefined) throw new BusinessRuntimeError('integration-not-registered');
    if (
      !sameJson(integration.partition, request.context.partition) ||
      integration.registrationId !== request.context.registrationId
    ) {
      throw new BusinessRuntimeError('execution-context-mismatch');
    }
    const assembly = integration.assemblies.get(identityKey(request.assembly));
    if (assembly === undefined) throw new BusinessRuntimeError('assembly-not-registered');
    const requirementId = text(invocation['requirementId'], 'invocation.requirementId');
    const requirement = this.#readToolRequirement(assembly, requirementId);
    const portIdentity = identity(invocation['portContract'], 'invocation.portContract');
    const bindingIdentity = identity(invocation['portBinding'], 'invocation.portBinding');
    const inputSchemaIdentity = identity(invocation['inputSchema'], 'invocation.inputSchema');
    const port = integration.ports.get(portIdentity.ref);
    const binding = integration.bindingsByPort.get(portIdentity.ref);
    if (
      port === undefined ||
      binding === undefined ||
      identityKey(port.identity) !== identityKey(portIdentity) ||
      identityKey(binding.identity) !== identityKey(bindingIdentity) ||
      identityKey(identity(port.payload['inputSchema'], 'port.inputSchema')) !==
        identityKey(inputSchemaIdentity) ||
      requirement['effect'] !== 'READ' ||
      requirement['portContractRef'] !== portIdentity.ref ||
      requirement['portContractPayloadDigest'] !== portIdentity.payloadDigest ||
      port.payload['effect'] !== 'READ' ||
      port.payload['toolId'] !== invocation['toolId'] ||
      port.payload['portVersion'] !== invocation['toolVersion']
    ) {
      throw new BusinessRuntimeError('tool-port-resolution-mismatch');
    }
    const normalizedInput = parseJsonObject(invocation['normalizedInput'], 'normalizedInput');
    if ((await digestJson(normalizedInput)) !== invocation['normalizedInputDigest']) {
      throw new BusinessRuntimeError('normalized-input-digest-mismatch');
    }
    const directRequirement: JsonObject = {
      ...requirement,
      dependsOn: [],
      inputBindings: [{ targetPointer: '', source: { kind: 'trusted_input', pointer: '' } }],
    };
    const timeoutMs = integer(directRequirement['timeoutMs'], 'requirement.timeoutMs');
    const maxAttempts = integer(directRequirement['maxAttempts'], 'requirement.maxAttempts');
    const deadline = new Date(this.#clock.now().getTime() + timeoutMs * maxAttempts);
    const [, result] = await this.#executeRequirement(
      integration,
      assembly,
      directRequirement,
      normalizedInput,
      new Map(),
      request.context,
      deadline,
      request.signal,
    );
    return result;
  }

  #readToolRequirement(assembly: ArtifactRecord, requirementId: string): JsonObject {
    if (assembly.payload['assemblyOwner'] === 'project_bff') {
      if (assembly.payload['aggregateRequirementId'] !== requirementId) {
        throw new BusinessRuntimeError('tool-requirement-not-registered');
      }
      return {
        requirementId,
        effect: 'READ',
        portContractRef: text(
          assembly.payload['aggregateReadPortContractRef'],
          'aggregateReadPortContractRef',
        ),
        portContractPayloadDigest: text(
          assembly.payload['aggregateReadPortContractPayloadDigest'],
          'aggregateReadPortContractPayloadDigest',
        ),
        dependsOn: [],
        importance: 'required',
        inputBindings: [{ targetPointer: '', source: { kind: 'trusted_input', pointer: '' } }],
        timeoutMs: integer(assembly.payload['totalDeadlineMs'], 'totalDeadlineMs'),
        maxAttempts: 1,
        cachePolicy: { mode: 'no_store' },
        resultSlot: text(assembly.payload['resultSlot'], 'resultSlot'),
      };
    }
    const matches = list(assembly.payload['requirements'], 'requirements')
      .map((entry) => object(entry, 'requirement'))
      .filter((entry) => entry['requirementId'] === requirementId);
    if (matches.length !== 1 || matches[0] === undefined) {
      throw new BusinessRuntimeError('tool-requirement-not-registered');
    }
    if (list(matches[0]['dependsOn'], 'requirement.dependsOn').length > 0) {
      throw new BusinessRuntimeError('tool-requirement-has-dependencies');
    }
    return matches[0];
  }

  async #executeGatewayAssembly(
    integration: IntegrationRecord,
    assembly: ArtifactRecord,
    trustedInput: JsonValue,
    context: AssemblyExecutionContext,
  ): Promise<AssemblyExecutionResult> {
    const requirements = list(assembly.payload['requirements'], 'requirements').map((entry) =>
      object(entry, 'requirement'),
    );
    const startedAt = this.#clock.now();
    const deadline = new Date(
      startedAt.getTime() + integer(assembly.payload['totalDeadlineMs'], 'deadline'),
    );
    const results = new Map<string, NodeResult>();
    const pending = new Map(
      requirements.map((requirement) => [
        text(requirement['requirementId'], 'requirementId'),
        requirement,
      ]),
    );
    const maxConcurrency = integer(assembly.payload['maxConcurrency'], 'maxConcurrency');
    while (pending.size > 0) {
      const ready = [...pending.values()].filter((requirement) =>
        list(requirement['dependsOn'], 'dependsOn').every((dependency) =>
          results.has(text(dependency, 'dependency')),
        ),
      );
      if (ready.length === 0) throw new BusinessRuntimeError('assembly-dag-stalled');
      for (let index = 0; index < ready.length; index += maxConcurrency) {
        const batch = ready.slice(index, index + maxConcurrency);
        const completed = await Promise.all(
          batch.map((requirement) =>
            this.#executeRequirement(
              integration,
              assembly,
              requirement,
              trustedInput,
              results,
              context,
              deadline,
            ),
          ),
        );
        for (const [requirement, result] of completed) {
          const requirementId = text(requirement['requirementId'], 'requirementId');
          results.set(requirementId, result);
          pending.delete(requirementId);
        }
      }
    }
    return this.#sealGatewayAssembly(
      integration,
      assembly,
      requirements,
      results,
      context,
      startedAt,
      deadline,
    );
  }

  async #executeProjectBff(
    integration: IntegrationRecord,
    assembly: ArtifactRecord,
    trustedInput: JsonValue,
    context: AssemblyExecutionContext,
  ): Promise<AssemblyExecutionResult> {
    const requirement: JsonObject = {
      requirementId: text(assembly.payload['aggregateRequirementId'], 'aggregateRequirementId'),
      effect: 'READ',
      portContractRef: text(
        assembly.payload['aggregateReadPortContractRef'],
        'aggregateReadPortContractRef',
      ),
      portContractPayloadDigest: text(
        assembly.payload['aggregateReadPortContractPayloadDigest'],
        'aggregateReadPortContractPayloadDigest',
      ),
      dependsOn: [],
      importance: 'required',
      inputBindings: [{ targetPointer: '', source: { kind: 'trusted_input', pointer: '' } }],
      timeoutMs: integer(assembly.payload['totalDeadlineMs'], 'totalDeadlineMs'),
      maxAttempts: 1,
      cachePolicy: { mode: 'no_store' },
      resultSlot: text(assembly.payload['resultSlot'], 'resultSlot'),
    };
    const startedAt = this.#clock.now();
    const deadline = new Date(
      startedAt.getTime() + integer(assembly.payload['totalDeadlineMs'], 'deadline'),
    );
    const [, result] = await this.#executeRequirement(
      integration,
      assembly,
      requirement,
      trustedInput,
      new Map(),
      context,
      deadline,
    );
    return this.#sealGatewayAssembly(
      integration,
      assembly,
      [requirement],
      new Map([[text(requirement['requirementId'], 'requirementId'), result]]),
      context,
      startedAt,
      deadline,
      true,
    );
  }

  async #executeRequirement(
    integration: IntegrationRecord,
    assembly: ArtifactRecord,
    requirement: JsonObject,
    trustedInput: JsonValue,
    priorResults: ReadonlyMap<string, NodeResult>,
    context: ReadExecutionContext,
    deadline: Date,
    signal?: AbortSignal,
  ): Promise<readonly [JsonObject, NodeResult]> {
    const requirementId = text(requirement['requirementId'], 'requirementId');
    const portRef = text(requirement['portContractRef'], 'portContractRef');
    const port = integration.ports.get(portRef);
    const binding = integration.bindingsByPort.get(portRef);
    if (port === undefined || binding === undefined)
      throw new BusinessRuntimeError('port-resolution-failed');
    const dependencyFailed = list(requirement['dependsOn'], 'dependsOn').some((dependency) => {
      const result = priorResults.get(text(dependency, 'dependency'));
      return result?.status !== 'success';
    });
    if (dependencyFailed) {
      return [
        requirement,
        await this.#failureResult(
          integration,
          assembly,
          requirement,
          port,
          binding,
          context,
          await digestJson({ dependencyStatus: 'unavailable' }),
          'cancelled',
        ),
      ];
    }
    let input: JsonValue = {};
    let consumedSnapshotToken: BusinessPortAdapterInvocation['consumedSnapshotToken'];
    for (const rawBinding of list(requirement['inputBindings'], 'inputBindings')) {
      const inputBinding = object(rawBinding, 'inputBinding');
      const source = object(inputBinding['source'], 'inputBinding.source');
      const kind = text(source['kind'], 'inputBinding.source.kind');
      let value: JsonValue;
      if (kind === 'trusted_input') {
        value = readPointer(trustedInput, pointer(source['pointer'], 'source.pointer'));
      } else {
        const producerId = text(
          source[kind === 'snapshot_token' ? 'producerRequirementId' : 'requirementId'],
          'source.requirementId',
        );
        const producer = priorResults.get(producerId);
        if (producer?.status !== 'success') {
          throw new BusinessRuntimeError('input-dependency-not-successful');
        }
        if (kind === 'read_output') {
          value = readPointer(producer.data, pointer(source['pointer'], 'source.pointer'));
        } else if (kind === 'snapshot_token' && producer.sourcePosition.mode === 'snapshot_token') {
          const tokenSchema = identity(source['tokenSchema'], 'source.tokenSchema');
          consumedSnapshotToken = {
            producerRequirementId: producerId,
            token: producer.sourcePosition.snapshotToken,
            tokenSchemaPayloadDigest: tokenSchema.payloadDigest,
          };
          value = identityJson(producer.sourcePosition.snapshotToken);
        } else {
          throw new BusinessRuntimeError('snapshot-token-unavailable');
        }
      }
      input = setPointer(input, pointer(inputBinding['targetPointer'], 'targetPointer'), value);
    }
    const inputSchema = identity(port.payload['inputSchema'], 'port.inputSchema');
    const validatedInput = await this.#schemas.validate(inputSchema, input);
    const normalizedInputDigest = await digestJson(validatedInput);
    const authorization = await this.#authorizer.authorize({
      authorizationScopePayloadDigest: context.authorizationScopePayloadDigest,
      binding: binding.identity,
      inputDigest: normalizedInputDigest,
      partition: context.partition,
      port: port.identity,
      registrationId: context.registrationId,
      requirementId,
    });
    if (!authorization.allowed) {
      return [
        requirement,
        await this.#failureResult(
          integration,
          assembly,
          requirement,
          port,
          binding,
          context,
          normalizedInputDigest,
          'denied',
          authorization.code,
        ),
      ];
    }
    const cachePolicy = object(requirement['cachePolicy'], 'cachePolicy');
    const cacheKey = await digestJson({
      cacheVersion: '1',
      partition: context.partition,
      registrationId: context.registrationId,
      authorizationScopePayloadDigest: context.authorizationScopePayloadDigest,
      cacheNamespaceVersion: context.cacheNamespaceVersion,
      integration: identityJson(integration.identity),
      port: identityJson(port.identity),
      binding: identityJson(binding.identity),
      normalizedInputDigest,
      policy: identityJson(identity(port.payload['dataAccessPolicy'], 'dataAccessPolicy')),
      inputSchema: identityJson(identity(port.payload['inputSchema'], 'inputSchema')),
      outputSchema: identityJson(identity(port.payload['outputSchema'], 'outputSchema')),
    });
    if (cachePolicy['mode'] === 'subject_private_revalidate') {
      const cached = await this.#cache.get(cacheKey);
      if (cached !== undefined && Date.parse(cached.expiresAt) > this.#clock.now().getTime()) {
        return [
          requirement,
          await this.#successResult({
            assembly,
            binding,
            businessResult: cached.businessResult,
            cacheEvidence: {
              mode: 'subject_private_revalidated',
              cacheKeyDigest: cacheKey,
              reauthorizedAt: this.#clock.now().toISOString(),
              storedAt: cached.storedAt,
              expiresAt: cached.expiresAt,
            },
            consumedSnapshotToken,
            context,
            data: cached.data,
            expiresAt: cached.expiresAt,
            integration,
            normalizedInputDigest,
            port,
            requirement,
            sourcePosition: cached.sourcePosition,
          }),
        ];
      }
    }
    const adapter = this.#adapters.get(identityKey(binding.identity));
    if (adapter === undefined) throw new BusinessRuntimeError('business-adapter-not-registered');
    const requestProjection = bindingProjection(binding, 'requestProjection');
    const projectedInput =
      requestProjection === undefined
        ? validatedInput
        : parseJsonValue(await this.#projections.project(requestProjection, validatedInput));
    const maxAttempts = integer(requirement['maxAttempts'], 'maxAttempts');
    const timeoutMs = integer(requirement['timeoutMs'], 'timeoutMs');
    let final: BusinessPortReadResult = { status: 'timeout' };
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      if (deadline.getTime() - this.#clock.now().getTime() < timeoutMs) {
        final = { status: 'timeout' };
        break;
      }
      final = await this.#invokeWithTimeout(
        adapter,
        {
          authorizationScopePayloadDigest: context.authorizationScopePayloadDigest,
          binding: binding.identity,
          ...(consumedSnapshotToken === undefined ? {} : { consumedSnapshotToken }),
          input: projectedInput,
          toolCallId: `${context.toolCallId ?? `${context.platformRunId}.${requirementId}`}.${attempt}`,
        },
        timeoutMs,
        signal,
      );
      if (final.status === 'success' || final.status === 'denied' || final.status === 'cancelled')
        break;
      if (final.status === 'business_error' && !final.retryable) break;
    }
    if (final.status !== 'success') {
      return [
        requirement,
        await this.#failureResult(
          integration,
          assembly,
          requirement,
          port,
          binding,
          context,
          normalizedInputDigest,
          final.status,
          'code' in final ? final.code : undefined,
          'retryable' in final ? final.retryable : undefined,
        ),
      ];
    }
    if (Date.parse(final.expiresAt) <= this.#clock.now().getTime()) {
      throw new BusinessRuntimeError('business-result-expired');
    }
    if (!matchesPosition(port, final.sourcePosition)) {
      throw new BusinessRuntimeError('source-position-contract-mismatch');
    }
    if (
      consumedSnapshotToken !== undefined &&
      (final.sourcePosition.mode !== 'snapshot_token' ||
        identityKey(final.sourcePosition.snapshotToken) !==
          identityKey(consumedSnapshotToken.token))
    ) {
      throw new BusinessRuntimeError('consumed-snapshot-token-mismatch');
    }
    const responseProjection = bindingProjection(binding, 'responseProjection');
    let canonicalData: JsonValue;
    try {
      canonicalData = await this.#schemas.validate(
        identity(port.payload['outputSchema'], 'port.outputSchema'),
        responseProjection === undefined
          ? final.data
          : await this.#projections.project(responseProjection, parseJsonValue(final.data)),
      );
    } catch {
      return [
        requirement,
        await this.#failureResult(
          integration,
          assembly,
          requirement,
          port,
          binding,
          context,
          normalizedInputDigest,
          'business_error',
          'contract_error',
          false,
        ),
      ];
    }
    const limits = object(port.payload, 'port');
    if (
      new TextEncoder().encode(canonicalizeJson(canonicalData)).byteLength >
      integer(limits['maxResponseBytes'], 'port.maxResponseBytes')
    ) {
      throw new BusinessRuntimeError('business-result-too-large');
    }
    if (
      Array.isArray(canonicalData) &&
      canonicalData.length > integer(limits['maxRecords'], 'port.maxRecords')
    ) {
      throw new BusinessRuntimeError('business-result-too-many-records');
    }
    const businessResult = await contentAddress(
      `urn:a2ui:business-result:${context.platformRunId}:${requirementId}`,
      canonicalData,
    );
    const result = await this.#successResult({
      assembly,
      binding,
      businessResult,
      cacheEvidence: { mode: 'not_used' },
      consumedSnapshotToken,
      context,
      data: canonicalData,
      expiresAt: final.expiresAt,
      integration,
      normalizedInputDigest,
      port,
      requirement,
      sourcePosition: final.sourcePosition,
    });
    if (cachePolicy['mode'] === 'subject_private_revalidate') {
      const policyExpiry = new Date(
        this.#clock.now().getTime() + integer(cachePolicy['maxAgeMs'], 'cachePolicy.maxAgeMs'),
      ).toISOString();
      await this.#cache.set(cacheKey, {
        businessResult,
        data: canonicalData,
        expiresAt: earliestIso([final.expiresAt, policyExpiry]),
        sourcePosition: final.sourcePosition,
        storedAt: this.#clock.now().toISOString(),
      });
    }
    return [requirement, result];
  }

  async #invokeWithTimeout(
    adapter: BusinessPortAdapter,
    invocation: Omit<BusinessPortAdapterInvocation, 'signal'>,
    timeoutMs: number,
    externalSignal?: AbortSignal,
  ): Promise<BusinessPortReadResult> {
    if (externalSignal?.aborted === true) return { status: 'cancelled' };
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<BusinessPortReadResult>((resolve) => {
      timer = setTimeout(() => {
        controller.abort();
        resolve({ status: 'timeout' });
      }, timeoutMs);
    });
    let removeAbortListener: (() => void) | undefined;
    const cancellation = new Promise<BusinessPortReadResult>((resolve) => {
      if (externalSignal === undefined) return;
      const onAbort = () => {
        controller.abort();
        resolve({ status: 'cancelled' });
      };
      externalSignal.addEventListener('abort', onAbort, { once: true });
      removeAbortListener = () => externalSignal.removeEventListener('abort', onAbort);
    });
    try {
      const adapterResult = Promise.resolve()
        .then(() => adapter.invokeRead({ ...invocation, signal: controller.signal }))
        .then(parseAdapterResult)
        .catch((): BusinessPortReadResult => ({
          status: 'business_error',
          code: 'adapter_failure',
          retryable: true,
        }));
      return await Promise.race([adapterResult, timeout, cancellation]);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
      removeAbortListener?.();
    }
  }

  async #successResult(options: {
    assembly: ArtifactRecord;
    binding: ArtifactRecord;
    businessResult: ContentAddressed<JsonValue>;
    cacheEvidence: JsonObject;
    consumedSnapshotToken?: BusinessPortAdapterInvocation['consumedSnapshotToken'];
    context: ReadExecutionContext;
    data: JsonValue;
    expiresAt: string;
    integration: IntegrationRecord;
    normalizedInputDigest: string;
    port: ArtifactRecord;
    requirement: JsonObject;
    sourcePosition: ReadSourcePosition;
  }): Promise<NodeSuccess> {
    const requirementId = text(options.requirement['requirementId'], 'requirementId');
    const payload: JsonObject = {
      receiptVersion: '1',
      resolvedProjectIntegrationSet: identityJson(options.integration.identity),
      assemblyContract: identityJson(options.assembly.identity),
      requirementId,
      businessPortContract: identityJson(options.port.identity),
      businessPortBinding: identityJson(options.binding.identity),
      platformRunId: options.context.platformRunId,
      assemblyAttemptId: options.context.attemptId ?? `${options.context.platformRunId}.assembly`,
      toolCallId: options.context.toolCallId ?? `${options.context.platformRunId}.${requirementId}`,
      normalizedInputDigest: options.normalizedInputDigest,
      subjectAuthorizationScopePayloadDigest: options.context.authorizationScopePayloadDigest,
      inputSchemaPayloadDigest: identity(options.port.payload['inputSchema'], 'inputSchema')
        .payloadDigest,
      outputSchemaPayloadDigest: identity(options.port.payload['outputSchema'], 'outputSchema')
        .payloadDigest,
      requestProjectionPayloadDigest:
        bindingProjection(options.binding, 'requestProjection')?.payloadDigest ??
        options.normalizedInputDigest,
      responseProjectionPayloadDigest:
        bindingProjection(options.binding, 'responseProjection')?.payloadDigest ??
        options.businessResult.payloadDigest,
      startedAt: this.#clock.now().toISOString(),
      completedAt: this.#clock.now().toISOString(),
      status: 'success',
      businessResult: identityJson(options.businessResult),
      sourcePosition: sourcePositionJson(options.sourcePosition),
      cacheEvidence: options.cacheEvidence,
      expiresAt: options.expiresAt,
    };
    if (options.consumedSnapshotToken !== undefined) {
      payload['consumedSnapshotToken'] = {
        producerRequirementId: options.consumedSnapshotToken.producerRequirementId,
        token: identityJson(options.consumedSnapshotToken.token),
        tokenSchemaPayloadDigest: options.consumedSnapshotToken.tokenSchemaPayloadDigest,
      };
    }
    await this.#validator.validate('read_execution_receipt', payload);
    const receipt = await contentAddress(
      `urn:a2ui:read-receipt:${options.context.platformRunId}:${requirementId}`,
      payload,
    );
    return {
      status: 'success',
      businessResult: options.businessResult,
      data: options.data,
      expiresAt: options.expiresAt,
      receipt,
      sourcePosition: options.sourcePosition,
    };
  }

  async #failureResult(
    integration: IntegrationRecord,
    assembly: ArtifactRecord,
    requirement: JsonObject,
    port: ArtifactRecord,
    binding: ArtifactRecord,
    context: ReadExecutionContext,
    normalizedInputDigest: string,
    status: ReadFailureStatus,
    code?: string,
    retryable?: boolean,
  ): Promise<NodeFailure> {
    const requirementId = text(requirement['requirementId'], 'requirementId');
    const payload: JsonObject = {
      receiptVersion: '1',
      resolvedProjectIntegrationSet: identityJson(integration.identity),
      assemblyContract: identityJson(assembly.identity),
      requirementId,
      businessPortContract: identityJson(port.identity),
      businessPortBinding: identityJson(binding.identity),
      platformRunId: context.platformRunId,
      assemblyAttemptId: context.attemptId ?? `${context.platformRunId}.assembly`,
      toolCallId: context.toolCallId ?? `${context.platformRunId}.${requirementId}`,
      normalizedInputDigest,
      subjectAuthorizationScopePayloadDigest: context.authorizationScopePayloadDigest,
      inputSchemaPayloadDigest: identity(port.payload['inputSchema'], 'inputSchema').payloadDigest,
      outputSchemaPayloadDigest: identity(port.payload['outputSchema'], 'outputSchema')
        .payloadDigest,
      requestProjectionPayloadDigest:
        bindingProjection(binding, 'requestProjection')?.payloadDigest ?? normalizedInputDigest,
      responseProjectionPayloadDigest:
        bindingProjection(binding, 'responseProjection')?.payloadDigest ??
        port.identity.payloadDigest,
      startedAt: this.#clock.now().toISOString(),
      completedAt: this.#clock.now().toISOString(),
      status,
    };
    if (status === 'denied' || status === 'business_error') payload['code'] = code ?? status;
    if (status === 'business_error') payload['retryable'] = retryable ?? false;
    await this.#validator.validate('read_execution_receipt', payload);
    return {
      status,
      ...(code === undefined ? {} : { code }),
      ...(retryable === undefined ? {} : { retryable }),
      receipt: await contentAddress(
        `urn:a2ui:read-receipt:${context.platformRunId}:${requirementId}`,
        payload,
      ),
    };
  }

  async #sealGatewayAssembly(
    integration: IntegrationRecord,
    assembly: ArtifactRecord,
    requirements: readonly JsonObject[],
    results: ReadonlyMap<string, NodeResult>,
    context: AssemblyExecutionContext,
    startedAt: Date,
    deadline: Date,
    projectBff = false,
  ): Promise<AssemblyExecutionResult> {
    if (!(await this.#stateFence.isCurrent(context)))
      throw new BusinessRuntimeError('stale-state-version');
    const requiredFailure = requirements.some((requirement) => {
      const result = results.get(text(requirement['requirementId'], 'requirementId'));
      return requirement['importance'] === 'required' && result?.status !== 'success';
    });
    const receiptArtifacts = requirements.map((requirement) => {
      const result = results.get(text(requirement['requirementId'], 'requirementId'));
      if (result === undefined) throw new BusinessRuntimeError('assembly-result-incomplete');
      return result.receipt;
    });
    const entries: JsonValue[] = [];
    const slots: JsonObject = {};
    for (const requirement of requirements) {
      const requirementId = text(requirement['requirementId'], 'requirementId');
      const result = results.get(requirementId);
      if (result === undefined) throw new BusinessRuntimeError('assembly-result-incomplete');
      const resultSlot = text(requirement['resultSlot'], 'resultSlot');
      if (result.status === 'success') {
        slots[resultSlot] = result.data;
        entries.push({
          requirementId,
          status: 'success',
          readExecutionReceipt: identityJson(result.receipt),
          sourcePosition: sourcePositionJson(result.sourcePosition),
        });
      } else if (requirement['importance'] === 'optional') {
        const absencePayload: JsonObject = {
          absenceVersion: '1',
          requirementId,
          status: result.status,
        };
        const absence = await contentAddress(
          `urn:a2ui:typed-absence:${context.platformRunId}:${requirementId}`,
          absencePayload,
        );
        slots[resultSlot] = { status: 'unavailable', reason: result.status };
        entries.push({
          requirementId,
          status: 'typed_absence',
          readExecutionReceipt: identityJson(result.receipt),
          typedAbsence: identityJson(absence),
        });
      }
    }
    const sourcePayload: JsonObject = {
      manifestVersion: '1',
      resolvedProjectIntegrationSet: identityJson(integration.identity),
      assemblyContract: identityJson(assembly.identity),
      platformRunId: context.platformRunId,
      assemblyAttemptId: `${context.platformRunId}.assembly`,
      entries: requiredFailure ? [] : entries,
    };
    await this.#validator.validate('source_revision_set', sourcePayload);
    const sourceRevisionSet = await contentAddress(
      `urn:a2ui:source-revision-set:${context.platformRunId}`,
      sourcePayload,
    );
    const successfulExpiries = [...results.values()].flatMap((result) =>
      result.status === 'success' ? [result.expiresAt] : [],
    );
    const effectiveExpiresAt =
      successfulExpiries.length === 0 ? deadline.toISOString() : earliestIso(successfulExpiries);
    let disposition: JsonObject = { mode: 'normal_view_data' };
    let status: AssemblyExecutionResult['status'] = 'normal_view_data';
    if (requiredFailure) {
      const requiredMode = text(assembly.payload['requiredFailure'], 'requiredFailure') as
        'fixed_error' | 'host_fallback';
      const target = this.#fallbacks.resolve(assembly.identity, requiredMode);
      if (target === undefined) throw new BusinessRuntimeError('assembly-fallback-not-registered');
      status = requiredMode;
      disposition =
        requiredMode === 'fixed_error'
          ? { mode: requiredMode, safeRecipe: identityJson(target) }
          : { mode: requiredMode, fallbackRoute: identityJson(target) };
    }
    const nodeOutcomes: JsonObject[] = requirements.map((requirement) => {
      const requirementId = text(requirement['requirementId'], 'requirementId');
      const result = results.get(requirementId);
      if (result === undefined) throw new BusinessRuntimeError('assembly-result-incomplete');
      const optionalFailure =
        result.status !== 'success' && requirement['importance'] === 'optional';
      const sourceEntry = optionalFailure
        ? entries.find((entry) => isObject(entry) && entry['requirementId'] === requirementId)
        : undefined;
      const outcome: JsonObject = {
        requirementId,
        importance: text(requirement['importance'], 'importance'),
        status: optionalFailure ? 'typed_absence' : result.status,
        readExecutionReceipt: identityJson(result.receipt),
      };
      if (isObject(sourceEntry)) {
        const typedAbsence = identity(sourceEntry['typedAbsence'], 'typedAbsence');
        outcome['typedAbsenceRef'] = typedAbsence.ref;
        outcome['typedAbsencePayloadDigest'] = typedAbsence.payloadDigest;
      }
      return outcome;
    });
    const firstOutcome = nodeOutcomes[0];
    const firstRequirement = requirements[0];
    if (projectBff && (firstOutcome === undefined || firstRequirement === undefined)) {
      throw new BusinessRuntimeError('assembly-result-incomplete');
    }
    const evidencePayload: JsonObject = {
      evidenceVersion: '1',
      assemblyContractRef: assembly.identity.ref,
      assemblyContractPayloadDigest: assembly.identity.payloadDigest,
      resolvedProjectIntegrationSet: identityJson(integration.identity),
      registrationId: context.registrationId,
      scenarioSessionId: context.scenarioSessionId,
      orchestrationState: context.orchestrationState,
      stateVersion: context.stateVersion,
      platformRunId: context.platformRunId,
      attemptId: `${context.platformRunId}.assembly`,
      subjectAuthorizationScopePayloadDigest: context.authorizationScopePayloadDigest,
      startedAt: startedAt.toISOString(),
      deadlineAt: deadline.toISOString(),
      sealedAt: this.#clock.now().toISOString(),
      sourceRevisionSet: identityJson(sourceRevisionSet),
      effectiveExpiresAt,
      projectionRef: identity(assembly.payload['outputProjectionManifest'], 'projection').ref,
      projectionPayloadDigest: identity(assembly.payload['outputProjectionManifest'], 'projection')
        .payloadDigest,
      viewDataSchemaPayloadDigest: identity(
        assembly.payload['outputViewDataSchema'],
        'viewDataSchema',
      ).payloadDigest,
      resultDisposition: disposition,
      ...(projectBff
        ? {
            projectBffOutcome: {
              aggregateRequirementId: firstOutcome?.['requirementId'] ?? '',
              resultSlot: text(firstRequirement?.['resultSlot'], 'resultSlot'),
              status:
                firstOutcome?.['status'] === 'typed_absence'
                  ? 'cancelled'
                  : (firstOutcome?.['status'] ?? 'cancelled'),
              readExecutionReceipt: firstOutcome?.['readExecutionReceipt'] ?? {},
            },
          }
        : { nodeOutcomes }),
    };
    await this.#validator.validate('assembly_evidence', evidencePayload);
    const assemblyEvidence = await contentAddress(
      `urn:a2ui:assembly-evidence:${context.platformRunId}`,
      evidencePayload,
    );
    if (requiredFailure) {
      return {
        assemblyEvidence,
        expiresAt: effectiveExpiresAt,
        readReceipts: receiptArtifacts,
        sourceRevisionSet,
        status,
      };
    }
    const projected = await this.#projections.project(
      identity(assembly.payload['outputProjectionManifest'], 'outputProjectionManifest'),
      slots,
    );
    const viewData = await this.#schemas.validate(
      identity(assembly.payload['outputViewDataSchema'], 'outputViewDataSchema'),
      projected,
    );
    return {
      assemblyEvidence,
      expiresAt: effectiveExpiresAt,
      readReceipts: receiptArtifacts,
      sourceRevisionSet,
      status,
      viewData,
    };
  }
}

function sameJson(left: JsonValue, right: JsonValue): boolean {
  return canonicalizeJson(left) === canonicalizeJson(right);
}

export async function loadRegisteredIntegrationArtifact(
  value: unknown,
): Promise<ContentAddressedArtifact> {
  return loadContentAddressedArtifact(value);
}
