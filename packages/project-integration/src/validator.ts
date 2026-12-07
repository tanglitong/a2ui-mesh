import { createHash } from 'node:crypto';

import { digestJson, parseJsonObject, type JsonObject, type JsonValue } from '@a2ui-mesh/contracts';
import { Ajv2020, type ErrorObject, type ValidateFunction } from 'ajv/dist/2020.js';
import * as addFormatsNamespace from 'ajv-formats';
import type { FormatsPlugin } from 'ajv-formats';

const addFormats = ('default' in addFormatsNamespace
  ? addFormatsNamespace.default
  : addFormatsNamespace) as unknown as FormatsPlugin;

export const PROJECT_INTEGRATION_SCHEMA_TARGETS = {
  assembly_evidence: 'ViewDataAssemblyEvidencePayload',
  assembly_failure: 'AssemblyFailureEvidenceFixture',
  binding_partition: 'BindingPartitionEvidenceFixture',
  component_binding_propagation: 'ComponentBindingPropagationFixture',
  expiry_chain: 'ExpiryChainEvidenceFixture',
  host_action_injection: 'HostActionInjectionEvidenceFixture',
  host_component_registry_snapshot: 'HostComponentFixtureRegistrySnapshotArtifact',
  host_evidence_membership: 'HostEvidenceMembershipFixture',
  project_bundle: null,
  read_execution_receipt: 'ReadExecutionReceipt',
  runtime_plugin_manifest: 'RuntimePluginArtifactManifest',
  runtime_plugin_package_closure: 'RuntimePluginPackageClosureFixture',
  source_revision_set: 'SourceRevisionSetManifestPayload',
} as const;

export type ProjectIntegrationSchemaTarget = keyof typeof PROJECT_INTEGRATION_SCHEMA_TARGETS;
export type ProjectIntegrationValidationPhase = 'schema' | 'semantic';

export interface ProjectIntegrationValidationResult {
  readonly digest: string;
  readonly reasonCode: string;
  readonly target: ProjectIntegrationSchemaTarget;
  readonly value: JsonObject;
}

export class ProjectIntegrationValidationError extends Error {
  readonly details: readonly ErrorObject[];
  readonly phase: ProjectIntegrationValidationPhase;
  readonly reasonCode: string;
  readonly target: ProjectIntegrationSchemaTarget;

  constructor(options: {
    readonly details?: readonly ErrorObject[];
    readonly message: string;
    readonly phase: ProjectIntegrationValidationPhase;
    readonly reasonCode: string;
    readonly target: ProjectIntegrationSchemaTarget;
  }) {
    super(options.message);
    this.name = 'ProjectIntegrationValidationError';
    this.details = options.details ?? [];
    this.phase = options.phase;
    this.reasonCode = options.reasonCode;
    this.target = options.target;
  }
}

type RecordValue = Record<string, unknown>;

function isRecord(value: unknown): value is RecordValue {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function record(value: unknown, path: string): RecordValue {
  if (!isRecord(value)) throw new Error(`${path} must be an object`);
  return value;
}

function array(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function string(value: unknown): string {
  return typeof value === 'string' ? value : '';
}

function number(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function sameJson(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function sameIdentity(left: unknown, right: unknown): boolean {
  if (!isRecord(left) || !isRecord(right)) return false;
  return left['ref'] === right['ref'] && left['payloadDigest'] === right['payloadDigest'];
}

function semanticError(target: ProjectIntegrationSchemaTarget, reasonCode: string): never {
  throw new ProjectIntegrationValidationError({
    message: `${target}: ${reasonCode}`,
    phase: 'semantic',
    reasonCode,
    target,
  });
}

async function validateArtifactDigests(
  value: unknown,
  target: ProjectIntegrationSchemaTarget,
): Promise<void> {
  if (Array.isArray(value)) {
    await Promise.all(value.map((entry) => validateArtifactDigests(entry, target)));
    return;
  }
  if (!isRecord(value)) return;
  if (isRecord(value['payload']) && typeof value['payloadDigest'] === 'string') {
    const actual = await digestJson(value['payload'] as JsonValue);
    if (actual !== value['payloadDigest']) semanticError(target, 'artifact-digest-mismatch');
  }
  await Promise.all(Object.values(value).map((entry) => validateArtifactDigests(entry, target)));
}

function schemaReason(target: ProjectIntegrationSchemaTarget, value: JsonObject): string {
  if (target === 'project_bundle') {
    const extensions = array(value['hostComponentExtensions']);
    if (
      extensions.some((entry) => {
        const payload = isRecord(entry) && isRecord(entry['payload']) ? entry['payload'] : {};
        return payload['networkAccess'] !== undefined && payload['networkAccess'] !== 'forbidden';
      })
    ) {
      return 'component-network-forbidden';
    }
    const assemblies = array(value['viewDataAssemblies']);
    if (
      assemblies.some((entry) => {
        const payload = isRecord(entry) && isRecord(entry['payload']) ? entry['payload'] : {};
        return array(payload['requirements']).some(
          (requirement) => isRecord(requirement) && requirement['effect'] !== 'READ',
        );
      })
    ) {
      return 'assembly-command-forbidden';
    }
  }
  return 'project-integration-schema-invalid';
}

function artifactMap(entries: unknown): Map<string, RecordValue> {
  return new Map(
    array(entries).flatMap((entry): [string, RecordValue][] => {
      if (!isRecord(entry) || typeof entry['ref'] !== 'string') return [];
      return [[entry['ref'], entry]];
    }),
  );
}

function validateBindingPartition(
  value: JsonObject,
  target: ProjectIntegrationSchemaTarget,
): string {
  const binding = record(value['binding'], 'binding');
  if (!sameJson(binding['partition'], value['bundlePartition'])) {
    semanticError(target, 'business-binding-partition-mismatch');
  }
  if (binding['registrationId'] !== value['registrationId']) {
    semanticError(target, 'business-binding-registration-mismatch');
  }
  return 'valid-business-binding-partition';
}

function validateComponentPropagation(
  value: JsonObject,
  target: ProjectIntegrationSchemaTarget,
): string {
  const resolved = record(value['resolvedSet'], 'resolvedSet');
  const resolvedPayload = record(resolved['payload'], 'resolvedSet.payload');
  const identity = { ref: resolved['ref'], payloadDigest: resolved['payloadDigest'] };
  const consumers = [
    ['validatedCompileInput', value['validatedCompileInput']],
    ['validatedUiPlan', value['validatedUiPlan']],
    ['checkpoint', value['checkpoint']],
    ['resolvedScenarioRelease', value['resolvedScenarioRelease']],
  ] as const;
  for (const [name, rawConsumer] of consumers) {
    const consumer = record(rawConsumer, name);
    if (!sameJson(consumer['partition'], resolvedPayload['partition'])) {
      semanticError(
        target,
        name === 'validatedUiPlan'
          ? 'component-binding-plan-partition-mismatch'
          : 'component-binding-consumer-partition-mismatch',
      );
    }
    if (consumer['registrationId'] !== resolvedPayload['registrationId']) {
      semanticError(
        target,
        name === 'resolvedScenarioRelease'
          ? 'component-binding-release-registration-mismatch'
          : 'component-binding-consumer-registration-mismatch',
      );
    }
    if (!sameIdentity(consumer['scenarioRelease'], resolvedPayload['scenarioRelease'])) {
      semanticError(target, 'component-binding-scenario-release-mismatch');
    }
    if (!sameIdentity(consumer['resolvedComponentScenarioBindingSet'], identity)) {
      semanticError(target, 'component-binding-set-mismatch');
    }
  }
  return 'valid-component-binding-propagation';
}

function validateExpiry(value: JsonObject, target: ProjectIntegrationSchemaTarget): string {
  const source = Date.parse(string(value['evidenceEffectiveExpiresAt']));
  const view = Date.parse(string(value['viewDataExpiresAt']));
  const checkpoint = Date.parse(string(value['checkpointExpiresAt']));
  if (view > source || checkpoint > view) semanticError(target, 'expiry-chain-exceeds-source');
  return 'valid-expiry-chain';
}

function validateActionInjection(
  value: JsonObject,
  target: ProjectIntegrationSchemaTarget,
): string {
  const mapping = record(value['componentActionMapping'], 'componentActionMapping');
  const injection = record(value['templateActionInjection'], 'templateActionInjection');
  const registered = record(value['registeredAction'], 'registeredAction');
  if (
    mapping['slotId'] !== injection['slotId'] ||
    mapping['actionId'] !== injection['actionId'] ||
    mapping['actionId'] !== registered['actionId'] ||
    !sameIdentity(mapping['actionDefinition'], injection['actionDefinition']) ||
    !sameIdentity(mapping['actionDefinition'], registered['actionDefinition'])
  ) {
    semanticError(target, 'host-action-injection-mismatch');
  }
  return 'valid-host-action-injection';
}

function validateHostEvidence(value: JsonObject, target: ProjectIntegrationSchemaTarget): string {
  if (!sameIdentity(value['certifiedEvidence'], value['selectedEvidence'])) {
    semanticError(target, 'host-evidence-profile-membership-mismatch');
  }
  return 'valid-host-evidence-membership';
}

function validateEvidence(value: JsonObject, target: ProjectIntegrationSchemaTarget): string {
  const outcomes = array(value['nodeOutcomes']);
  const ids = outcomes.map((entry) => (isRecord(entry) ? string(entry['requirementId']) : ''));
  if (ids.some((id) => id.length === 0) || new Set(ids).size !== ids.length) {
    semanticError(target, 'outcome-requirement-set-mismatch');
  }
  return 'valid-assembly-evidence';
}

function validateAssemblyFailure(
  value: JsonObject,
  target: ProjectIntegrationSchemaTarget,
): string {
  const evidence = record(value['evidence'], 'evidence');
  const sourceSet = record(value['sourceRevisionSet'], 'sourceRevisionSet');
  const requiredFailure = array(evidence['nodeOutcomes']).some(
    (entry) =>
      isRecord(entry) && entry['importance'] === 'required' && entry['status'] !== 'success',
  );
  const disposition = record(evidence['resultDisposition'], 'resultDisposition');
  if (
    !requiredFailure ||
    disposition['mode'] !== 'fixed_error' ||
    array(sourceSet['entries']).length !== 0
  ) {
    semanticError(target, 'required-read-failure-not-safe');
  }
  return 'valid-required-read-safe-failure';
}

function portIdFromRef(ref: string): string {
  const match = /^urn:a2ui:business-port:([^:]+):/.exec(ref);
  return match?.[1] ?? '';
}

function validateReadReceipt(value: JsonObject, target: ProjectIntegrationSchemaTarget): string {
  const port = record(value['businessPortContract'], 'businessPortContract');
  const binding = record(value['businessPortBinding'], 'businessPortBinding');
  const portId = portIdFromRef(string(port['ref']));
  if (portId.length === 0 || !string(binding['ref']).includes(`:${portId}:`)) {
    semanticError(target, 'read-receipt-binding-origin-mismatch');
  }
  return 'valid-read-receipt-origin';
}

function validatePluginManifest(value: JsonObject, target: ProjectIntegrationSchemaTarget): string {
  const paths = new Set(
    array(value['files']).flatMap((entry) => (isRecord(entry) ? [string(entry['path'])] : [])),
  );
  if (!paths.has(string(value['entrypointPath']))) {
    semanticError(target, 'runtime-plugin-entrypoint-missing');
  }
  return 'valid-runtime-plugin-manifest';
}

function sha256Bytes(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function validatePackageClosure(value: JsonObject, target: ProjectIntegrationSchemaTarget): string {
  const runtimePackage = record(value['runtimePackage'], 'runtimePackage');
  const packagePayload = record(runtimePackage['payload'], 'runtimePackage.payload');
  const manifest = record(value['runtimePluginManifest'], 'runtimePluginManifest');
  const manifestFiles = new Map(
    array(manifest['files']).flatMap((entry): [string, RecordValue][] => {
      if (!isRecord(entry)) return [];
      return [[string(entry['path']), entry]];
    }),
  );
  const packageFiles = array(packagePayload['files']);
  if (packageFiles.length !== manifestFiles.size) {
    semanticError(target, 'runtime-package-file-digest-mismatch');
  }
  for (const rawFile of packageFiles) {
    const file = record(rawFile, 'runtimePackage.file');
    const manifestFile = manifestFiles.get(string(file['path']));
    const bytes = Buffer.from(string(file['contentBase64']), 'base64');
    if (
      manifestFile === undefined ||
      bytes.byteLength !== file['byteLength'] ||
      sha256Bytes(bytes) !== file['sha256'] ||
      manifestFile['byteLength'] !== file['byteLength'] ||
      manifestFile['sha256'] !== file['sha256'] ||
      manifestFile['mediaType'] !== file['mediaType']
    ) {
      semanticError(target, 'runtime-package-file-digest-mismatch');
    }
  }
  if (
    !sameIdentity(manifest['packageArtifact'], runtimePackage) ||
    !sameIdentity(manifest['dependencyLock'], value['dependencyLock']) ||
    !sameIdentity(manifest['sbom'], value['sbom'])
  ) {
    semanticError(target, 'runtime-package-closure-mismatch');
  }
  validatePluginManifest(manifest as JsonObject, target);
  return 'valid-runtime-package-closure';
}

function validateRegistry(value: JsonObject, target: ProjectIntegrationSchemaTarget): string {
  const payload = record(value['payload'], 'payload');
  const packages = artifactMap(payload['runtimePackages']);
  const locks = artifactMap(payload['dependencyLocks']);
  const sboms = artifactMap(payload['sboms']);
  const profiles = array(payload['certifiedRuntimeProfiles']);
  for (const rawProfile of profiles) {
    const profile = record(rawProfile, 'certifiedRuntimeProfile');
    const profilePayload = record(profile['payload'], 'certifiedRuntimeProfile.payload');
    for (const rawExtension of array(profilePayload['certifiedHostComponentExtensions'])) {
      const extension = record(rawExtension, 'certifiedHostComponentExtension');
      const adapter = record(extension['rendererAdapterArtifact'], 'rendererAdapterArtifact');
      if (!sameIdentity(adapter, packages.get(string(adapter['ref'])))) {
        semanticError(target, 'host-component-registry-package-mismatch');
      }
    }
  }
  for (const rawCatalog of array(payload['catalogRuntimeIdentities'])) {
    const catalog = record(rawCatalog, 'catalogRuntimeIdentity');
    if (
      !array(payload['compilerTargets']).some(
        (entry) =>
          isRecord(entry) &&
          sameIdentity(entry['catalogRuntimeIdentity'], catalog['catalogRuntimeIdentity']),
      )
    ) {
      semanticError(target, 'host-component-registry-compiler-mismatch');
    }
  }
  if (packages.size === 0 || locks.size === 0 || sboms.size === 0) {
    semanticError(target, 'host-component-registry-incomplete');
  }
  return 'valid-host-component-registry-closure';
}

function validateDag(requirements: RecordValue[], target: ProjectIntegrationSchemaTarget): void {
  const ids = new Set(requirements.map((entry) => string(entry['requirementId'])));
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (id: string): void => {
    if (visiting.has(id)) semanticError(target, 'assembly-dag-cycle');
    if (visited.has(id)) return;
    visiting.add(id);
    const requirement = requirements.find((entry) => entry['requirementId'] === id);
    for (const dependency of array(requirement?.['dependsOn'])) {
      const dependencyId = string(dependency);
      if (!ids.has(dependencyId)) semanticError(target, 'assembly-dag-missing-dependency');
      visit(dependencyId);
    }
    visiting.delete(id);
    visited.add(id);
  };
  for (const id of ids) visit(id);
}

function validateCache(
  requirement: RecordValue,
  port: RecordValue,
  target: ProjectIntegrationSchemaTarget,
): void {
  const semantics = record(port['readSemantics'], 'readSemantics');
  const capability = record(semantics['cacheCapability'], 'cacheCapability');
  const policy = record(requirement['cachePolicy'], 'cachePolicy');
  if (capability['mode'] === 'no_store' && policy['mode'] !== 'no_store') {
    semanticError(target, 'cache-capability-escalation');
  }
  const requestedAge = number(policy['maxAgeMs']);
  const maximumAge = number(capability['maxAgeMs']);
  if (requestedAge !== undefined && (maximumAge === undefined || requestedAge > maximumAge)) {
    semanticError(target, 'cache-capability-escalation');
  }
  const attempts = number(requirement['maxAttempts']);
  const maxAttempts = number(semantics['maxAttempts']);
  if (attempts !== undefined && maxAttempts !== undefined && attempts > maxAttempts) {
    semanticError(target, 'read-attempt-capability-escalation');
  }
  const timeout = number(requirement['timeoutMs']);
  const maxDuration = number(port['maxAttemptDurationMs']);
  if (timeout !== undefined && maxDuration !== undefined && timeout > maxDuration) {
    semanticError(target, 'read-timeout-capability-escalation');
  }
}

function validateSnapshots(
  assembly: RecordValue,
  requirements: RecordValue[],
  ports: Map<string, RecordValue>,
  target: ProjectIntegrationSchemaTarget,
): void {
  for (const rawGroup of array(assembly['consistencyGroups'])) {
    const group = record(rawGroup, 'consistencyGroup');
    const producerId = string(group['tokenProducerRequirementId']);
    const producerRequirement = requirements.find((entry) => entry['requirementId'] === producerId);
    const producerPortArtifact = producerRequirement
      ? ports.get(string(producerRequirement['portContractRef']))
      : undefined;
    const producerPort =
      producerPortArtifact && record(producerPortArtifact['payload'], 'port.payload');
    const producerSemantics =
      producerPort && record(producerPort['readSemantics'], 'readSemantics');
    const producerToken =
      producerSemantics && record(producerSemantics['snapshotToken'], 'snapshotToken');
    const producerSchema = producerToken?.['tokenSchema'];
    if (producerRequirement === undefined || producerToken?.['mode'] !== 'issue') {
      semanticError(target, 'snapshot-token-producer-invalid');
    }
    for (const memberId of array(group['memberRequirementIds']).map(string)) {
      if (memberId === producerId) continue;
      const member = requirements.find((entry) => entry['requirementId'] === memberId);
      if (member === undefined) semanticError(target, 'snapshot-token-member-missing');
      const source = array(member['inputBindings'])
        .flatMap((entry) => (isRecord(entry) && isRecord(entry['source']) ? [entry['source']] : []))
        .find(
          (entry) =>
            entry['kind'] === 'snapshot_token' && entry['producerRequirementId'] === producerId,
        );
      const memberPortArtifact = ports.get(string(member['portContractRef']));
      const memberPort =
        memberPortArtifact && record(memberPortArtifact['payload'], 'port.payload');
      const memberSemantics = memberPort && record(memberPort['readSemantics'], 'readSemantics');
      const memberToken =
        memberSemantics && record(memberSemantics['snapshotToken'], 'snapshotToken');
      if (
        source === undefined ||
        !sameIdentity(source['tokenSchema'], producerSchema) ||
        memberToken?.['mode'] !== 'consume' ||
        !sameIdentity(memberToken['tokenSchema'], producerSchema)
      ) {
        semanticError(target, 'snapshot-token-schema-mismatch');
      }
    }
  }
}

function validateBundle(value: JsonObject, target: ProjectIntegrationSchemaTarget): string {
  if (value['projectId'] !== record(value['partition'], 'partition')['projectId']) {
    semanticError(target, 'partition-project-mismatch');
  }
  const partition = value['partition'];
  const registrationId = value['registrationId'];
  const scenarioRelease = value['scenarioRelease'];
  const ports = artifactMap(value['businessPortContracts']);
  for (const rawBinding of array(value['businessPortBindings'])) {
    const bindingArtifact = record(rawBinding, 'businessPortBinding');
    const binding = record(bindingArtifact['payload'], 'businessPortBinding.payload');
    if (!sameJson(binding['partition'], partition))
      semanticError(target, 'business-binding-partition-mismatch');
    if (binding['registrationId'] !== registrationId)
      semanticError(target, 'business-binding-registration-mismatch');
    if (record(partition, 'partition')['environment'] !== binding['environment']) {
      semanticError(target, 'business-binding-environment-mismatch');
    }
    const port = ports.get(string(binding['portContractRef']));
    if (port === undefined || port['payloadDigest'] !== binding['portContractPayloadDigest']) {
      semanticError(target, 'business-binding-port-mismatch');
    }
  }
  for (const rawComponent of array(value['componentScenarioBindings'])) {
    const component = record(
      record(rawComponent, 'componentBinding')['payload'],
      'componentBinding.payload',
    );
    if (
      !sameJson(component['partition'], partition) ||
      component['registrationId'] !== registrationId
    ) {
      semanticError(target, 'component-partition-registration-mismatch');
    }
    if (!sameIdentity(component['scenarioRelease'], scenarioRelease)) {
      semanticError(target, 'component-scenario-release-mismatch');
    }
  }
  for (const rawAssembly of array(value['viewDataAssemblies'])) {
    const assembly = record(record(rawAssembly, 'assembly')['payload'], 'assembly.payload');
    if (!sameIdentity(assembly['scenarioRelease'], scenarioRelease)) {
      semanticError(target, 'assembly-scenario-release-mismatch');
    }
    if (assembly['assemblyOwner'] === 'project_bff') {
      const aggregatePort = ports.get(string(assembly['aggregateReadPortContractRef']));
      if (
        aggregatePort === undefined ||
        aggregatePort['payloadDigest'] !== assembly['aggregateReadPortContractPayloadDigest']
      ) {
        semanticError(target, 'assembly-port-requirement-mismatch');
      }
      continue;
    }
    const requirements = array(assembly['requirements']).map((entry) =>
      record(entry, 'requirement'),
    );
    validateDag(requirements, target);
    const requirementIds = requirements.map((entry) => string(entry['requirementId']));
    const resultSlots = requirements.map((entry) => string(entry['resultSlot']));
    if (
      new Set(requirementIds).size !== requirementIds.length ||
      new Set(resultSlots).size !== resultSlots.length
    ) {
      semanticError(target, 'assembly-requirement-or-slot-not-unique');
    }
    const totalDeadlineMs = number(assembly['totalDeadlineMs']);
    for (const requirement of requirements) {
      const portArtifact = ports.get(string(requirement['portContractRef']));
      if (
        portArtifact === undefined ||
        portArtifact['payloadDigest'] !== requirement['portContractPayloadDigest']
      ) {
        semanticError(target, 'assembly-port-requirement-mismatch');
      }
      validateCache(requirement, record(portArtifact['payload'], 'port.payload'), target);
      const inputBindings = array(requirement['inputBindings']);
      const targetPointers = inputBindings.map((binding) =>
        string(record(binding, 'inputBinding')['targetPointer']),
      );
      if (
        new Set(targetPointers).size !== targetPointers.length ||
        (targetPointers.includes('') && targetPointers.length !== 1)
      ) {
        semanticError(target, 'assembly-input-target-ambiguous');
      }
      const dependencies = new Set(array(requirement['dependsOn']).map(string));
      const sourceDependencies = new Set(
        inputBindings.flatMap((binding) => {
          if (!isRecord(binding) || !isRecord(binding['source'])) return [];
          const source = binding['source'];
          if (source['kind'] === 'read_output') return [string(source['requirementId'])];
          if (source['kind'] === 'snapshot_token') {
            return [string(source['producerRequirementId'])];
          }
          return [];
        }),
      );
      if (
        dependencies.size !== sourceDependencies.size ||
        [...dependencies].some((dependency) => !sourceDependencies.has(dependency))
      ) {
        semanticError(target, 'assembly-dependency-input-source-mismatch');
      }
      if (assembly['executionMode'] === 'parallel' && dependencies.size > 0) {
        semanticError(target, 'parallel-assembly-has-dependencies');
      }
      const timeoutMs = number(requirement['timeoutMs']);
      if (timeoutMs !== undefined && totalDeadlineMs !== undefined && timeoutMs > totalDeadlineMs) {
        semanticError(target, 'assembly-node-exceeds-deadline');
      }
    }
    validateSnapshots(assembly, requirements, ports, target);
  }
  return array(value['hostComponentExtensions']).length === 0
    ? 'valid-single-read-no-extension'
    : 'valid-multi-read-host-component';
}

async function validateSemantic(
  target: ProjectIntegrationSchemaTarget,
  value: JsonObject,
): Promise<string> {
  await validateArtifactDigests(value, target);
  switch (target) {
    case 'assembly_evidence':
      return validateEvidence(value, target);
    case 'assembly_failure':
      return validateAssemblyFailure(value, target);
    case 'binding_partition':
      return validateBindingPartition(value, target);
    case 'component_binding_propagation':
      return validateComponentPropagation(value, target);
    case 'expiry_chain':
      return validateExpiry(value, target);
    case 'host_action_injection':
      return validateActionInjection(value, target);
    case 'host_component_registry_snapshot':
      return validateRegistry(value, target);
    case 'host_evidence_membership':
      return validateHostEvidence(value, target);
    case 'project_bundle':
      return validateBundle(value, target);
    case 'read_execution_receipt':
      return validateReadReceipt(value, target);
    case 'runtime_plugin_manifest':
      return validatePluginManifest(value, target);
    case 'runtime_plugin_package_closure':
      return validatePackageClosure(value, target);
    case 'source_revision_set':
      return 'valid-source-revision-set';
  }
}

export class ProjectIntegrationValidator {
  readonly #validators: ReadonlyMap<ProjectIntegrationSchemaTarget, ValidateFunction>;

  constructor(schema: unknown) {
    const parsedSchema = parseJsonObject(schema, '$schema');
    const schemaId = string(parsedSchema['$id']);
    if (schemaId.length === 0) throw new Error('Project Integration Schema must define $id');
    const ajv = new Ajv2020({
      allErrors: true,
      strict: true,
      strictRequired: false,
      strictSchema: false,
      strictTypes: false,
    });
    addFormats(ajv);
    ajv.addSchema(parsedSchema);
    this.#validators = new Map(
      Object.entries(PROJECT_INTEGRATION_SCHEMA_TARGETS).map(([target, definition]) => {
        const reference = definition === null ? schemaId : `${schemaId}#/$defs/${definition}`;
        const validator = ajv.getSchema(reference);
        if (validator === undefined) throw new Error(`Schema target ${target} is not defined`);
        return [target as ProjectIntegrationSchemaTarget, validator];
      }),
    );
  }

  async validate(
    target: ProjectIntegrationSchemaTarget,
    input: unknown,
  ): Promise<ProjectIntegrationValidationResult> {
    let value: JsonObject;
    try {
      value = parseJsonObject(input);
    } catch (error) {
      throw new ProjectIntegrationValidationError({
        message: error instanceof Error ? error.message : `${target}: input is not JSON`,
        phase: 'schema',
        reasonCode: 'project-integration-input-invalid',
        target,
      });
    }
    const validator = this.#validators.get(target);
    if (validator === undefined)
      throw new Error(`Unsupported Project Integration target: ${target}`);
    if (!validator(value)) {
      throw new ProjectIntegrationValidationError({
        details: validator.errors ?? [],
        message: `${target}: schema validation failed`,
        phase: 'schema',
        reasonCode: schemaReason(target, value),
        target,
      });
    }
    const reasonCode = await validateSemantic(target, value);
    return { digest: await digestJson(value), reasonCode, target, value };
  }
}
