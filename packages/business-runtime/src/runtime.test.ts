import { readFile } from 'node:fs/promises';
import path from 'node:path';

import {
  digestJson,
  parseArtifactIdentity,
  parseJsonObject,
  parseJsonValue,
  type ArtifactIdentity,
  type JsonObject,
  type JsonValue,
} from '@a2ui-mesh/contracts';
import { ProjectIntegrationValidator } from '@a2ui-mesh/project-integration';
import { describe, expect, it } from 'vitest';

import {
  BusinessRuntime,
  BusinessRuntimeError,
  type AssemblyExecutionContext,
  type BusinessAuthorizationRequest,
  type BusinessPortAdapter,
  type BusinessPortAdapterInvocation,
  type BusinessPortReadResult,
} from './index.js';

const root = path.resolve(import.meta.dirname, '../../..');
const now = new Date('2026-08-13T08:00:00.000Z');
const token: ArtifactIdentity = {
  ref: 'urn:a2ui:snapshot-token:directory:customer-1',
  payloadDigest: '980481500c321e18db27f429ea8cfc7417e77c07d6e43ff7bacb3efdb5bee8d8',
};

async function readJson(relativePath: string): Promise<unknown> {
  return JSON.parse(await readFile(path.join(root, relativePath), 'utf8')) as unknown;
}

function asObject(value: unknown): JsonObject {
  return parseJsonObject(value);
}

type MockAdapterResult = BusinessPortReadResult | JsonObject;
type MockAdapterFactory = (
  input: BusinessPortAdapterInvocation,
) => MockAdapterResult | Promise<MockAdapterResult>;

class QueueAdapter implements BusinessPortAdapter {
  readonly calls: BusinessPortAdapterInvocation[] = [];
  readonly #results: (MockAdapterFactory | MockAdapterResult)[];

  constructor(...results: (MockAdapterFactory | MockAdapterResult)[]) {
    this.#results = results;
  }

  invokeRead(invocation: BusinessPortAdapterInvocation): Promise<unknown> {
    this.calls.push(invocation);
    const next = this.#results.shift();
    if (next === undefined) throw new Error('adapter result queue is empty');
    return Promise.resolve(typeof next === 'function' ? next(invocation) : next);
  }
}

interface RuntimeHarness {
  readonly authorizationCalls: BusinessAuthorizationRequest[];
  readonly bundle: JsonObject;
  readonly runtime: BusinessRuntime;
}

async function createHarness(
  options: {
    readonly authorize?: (request: BusinessAuthorizationRequest) => boolean;
    readonly bundle?: JsonObject;
    readonly current?: () => boolean;
    readonly fallbackRegistered?: boolean;
    readonly schemaValidate?: (
      schema: ArtifactIdentity,
      input: unknown,
    ) => JsonValue | Promise<JsonValue>;
  } = {},
): Promise<RuntimeHarness> {
  const schema = await readJson('docs/contracts/project-integration-v1.schema.json');
  const bundle =
    options.bundle ??
    asObject(await readJson('docs/contracts/fixtures/customer-detail.valid.json'));
  const authorizationCalls: BusinessAuthorizationRequest[] = [];
  const runtime = new BusinessRuntime({
    integrationValidator: new ProjectIntegrationValidator(schema),
    authorizer: {
      authorize: (request) => {
        authorizationCalls.push(request);
        return Promise.resolve(
          (options.authorize?.(request) ?? true)
            ? { allowed: true }
            : { allowed: false, code: 'not_authorized' },
        );
      },
    },
    schemas: {
      validate: (schemaIdentity, input) =>
        Promise.resolve(options.schemaValidate?.(schemaIdentity, input) ?? parseJsonValue(input)),
    },
    projections: {
      project: (projection, input) =>
        Promise.resolve(
          projection.ref.includes('customer-detail-view-data')
            ? { viewVersion: '1', slots: input }
            : input,
        ),
    },
    fallbacks: {
      resolve: (_assembly, mode) =>
        options.fallbackRegistered === false
          ? undefined
          : {
              ref:
                mode === 'fixed_error'
                  ? 'urn:a2ui:recipe:safe-read-error:1'
                  : 'urn:a2ui:fallback:customer-detail:1',
              payloadDigest: mode === 'fixed_error' ? '7'.repeat(64) : '8'.repeat(64),
            },
    },
    clock: { now: () => new Date(now) },
    stateFence: { isCurrent: () => Promise.resolve(options.current?.() ?? true) },
  });
  return { authorizationCalls, bundle, runtime };
}

async function rewriteArtifactPayload(
  bundle: JsonObject,
  collection: string,
  index: number,
  payload: JsonObject,
): Promise<ArtifactIdentity> {
  const collectionValue = bundle[collection];
  if (!Array.isArray(collectionValue)) throw new Error(`${collection} fixture field missing`);
  const rawArtifact = collectionValue[index];
  if (rawArtifact === undefined) throw new Error(`${collection}/${index} fixture missing`);
  const artifact = asObject(rawArtifact);
  artifact['payload'] = payload;
  artifact['payloadDigest'] = await digestJson(payload);
  collectionValue[index] = artifact;
  return parseArtifactIdentity({ ref: artifact['ref'], payloadDigest: artifact['payloadDigest'] });
}

async function createProjectBffBundle(): Promise<JsonObject> {
  const bundle = asObject(
    await readJson('docs/contracts/fixtures/single-read-no-extension.valid.json'),
  );
  const bindingArtifact = bundleArtifacts(bundle, 'businessPortBindings')[0];
  const assemblyArtifact = bundleArtifacts(bundle, 'viewDataAssemblies')[0];
  if (bindingArtifact === undefined || assemblyArtifact === undefined) {
    throw new Error('single read fixture is incomplete');
  }
  const remoteBinding = asObject(bindingArtifact['payload']);
  await rewriteArtifactPayload(bundle, 'businessPortBindings', 0, {
    bindingVersion: remoteBinding['bindingVersion'] ?? null,
    bindingId: remoteBinding['bindingId'] ?? null,
    partition: remoteBinding['partition'] ?? null,
    registrationId: remoteBinding['registrationId'] ?? null,
    environment: remoteBinding['environment'] ?? null,
    portContractRef: remoteBinding['portContractRef'] ?? null,
    portContractPayloadDigest: remoteBinding['portContractPayloadDigest'] ?? null,
    connector: 'certified_in_process',
    adapterArtifact: {
      ref: 'urn:a2ui:adapter:customer-summary-in-process:1',
      payloadDigest: 'a'.repeat(64),
    },
    certifiedRuntimeProfilePayloadDigest: 'b'.repeat(64),
  });
  const gatewayAssembly = asObject(assemblyArtifact['payload']);
  const requirement = asObject((gatewayAssembly['requirements'] as JsonValue[])[0]);
  await rewriteArtifactPayload(bundle, 'viewDataAssemblies', 0, {
    assemblyVersion: '1',
    assemblyId: 'customer-summary.project-bff',
    assemblyOwner: 'project_bff',
    scenarioRelease: gatewayAssembly['scenarioRelease'] ?? null,
    allowedOrchestrationStates: gatewayAssembly['allowedOrchestrationStates'] ?? null,
    aggregateReadPortContractRef: requirement['portContractRef'] ?? null,
    aggregateReadPortContractPayloadDigest: requirement['portContractPayloadDigest'] ?? null,
    aggregateRequirementId: 'customer.aggregate',
    resultSlot: 'customer',
    internalFanoutOpaqueToGateway: true,
    totalDeadlineMs: 1200,
    outputViewDataSchema: gatewayAssembly['outputViewDataSchema'] ?? null,
    outputProjectionManifest: gatewayAssembly['outputProjectionManifest'] ?? null,
    requiredFailure: 'fixed_error',
    provenanceRequired: true,
    commandsAllowed: false,
  });
  return bundle;
}

async function createShortTimeoutBundle(): Promise<JsonObject> {
  const bundle = asObject(await readJson('docs/contracts/fixtures/customer-detail.valid.json'));
  const assemblyArtifact = bundleArtifacts(bundle, 'viewDataAssemblies')[0];
  if (assemblyArtifact === undefined) throw new Error('assembly fixture missing');
  const assembly = asObject(assemblyArtifact['payload']);
  const requirements = (assembly['requirements'] as JsonValue[]).map(asObject);
  const customer = requirements.find((entry) => entry['requirementId'] === 'customer');
  if (customer === undefined) throw new Error('customer requirement missing');
  customer['timeoutMs'] = 5;
  customer['maxAttempts'] = 1;
  assembly['requirements'] = requirements;
  await rewriteArtifactPayload(bundle, 'viewDataAssemblies', 0, assembly);
  return bundle;
}

function bundleArtifacts(bundle: JsonObject, name: string): JsonObject[] {
  const value = bundle[name];
  if (!Array.isArray(value)) throw new Error(`${name} fixture field missing`);
  return value.map(asObject);
}

function bindingFor(bundle: JsonObject, portId: string): ArtifactIdentity {
  const found = bundleArtifacts(bundle, 'businessPortBindings').find((entry) => {
    const payload = asObject(entry['payload']);
    return payload['portContractRef'] === `urn:a2ui:business-port:${portId}:1`;
  });
  if (found === undefined) throw new Error(`binding missing for ${portId}`);
  return parseArtifactIdentity({ ref: found['ref'], payloadDigest: found['payloadDigest'] });
}

function assemblyFor(bundle: JsonObject): ArtifactIdentity {
  const assembly = bundleArtifacts(bundle, 'viewDataAssemblies')[0];
  if (assembly === undefined) throw new Error('assembly fixture missing');
  return parseArtifactIdentity({ ref: assembly['ref'], payloadDigest: assembly['payloadDigest'] });
}

function context(bundle: JsonObject, platformRunId = 'run-1'): AssemblyExecutionContext {
  const registrationId = bundle['registrationId'];
  if (typeof registrationId !== 'string') throw new Error('registrationId fixture field missing');
  return {
    partition: asObject(bundle['partition']),
    registrationId,
    scenarioSessionId: 'session-1',
    orchestrationState: 'CUSTOMER_DETAIL_LOADING',
    stateVersion: 1,
    platformRunId,
    authorizationScopePayloadDigest: '1'.repeat(64),
    cacheNamespaceVersion: 'auth-epoch-1.membership-1.source-v1',
  };
}

async function normalizedReadInvocation(
  bundle: JsonObject,
  integration: ArtifactIdentity,
  platformRunId = 'run-tool-1',
  input: JsonObject = { customerId: 'customer-1' },
  requirementId = 'customer',
) {
  const registrationId = bundle['registrationId'];
  if (typeof registrationId !== 'string') throw new Error('registrationId fixture missing');
  const portArtifact = bundleArtifacts(bundle, 'businessPortContracts').find(
    (entry) => asObject(entry['payload'])['toolId'] === 'customer.get',
  );
  if (portArtifact === undefined) throw new Error('customer.get port fixture missing');
  const port = asObject(portArtifact['payload']);
  const portIdentity = parseArtifactIdentity({
    ref: portArtifact['ref'],
    payloadDigest: portArtifact['payloadDigest'],
  });
  const binding = bindingFor(bundle, 'customer.get');
  const payload: JsonObject = {
    attemptId: 'attempt-1',
    authEpoch: 4,
    candidatePayloadDigest: '2'.repeat(64),
    effect: 'READ',
    inputSchema: port['inputSchema'] ?? null,
    integrationSet: { ref: integration.ref, payloadDigest: integration.payloadDigest },
    invocationVersion: '1',
    membershipVersion: 'membership-1',
    normalizedInput: input,
    normalizedInputDigest: await digestJson(input),
    partition: asObject(bundle['partition']),
    platformRunId,
    portBinding: { ref: binding.ref, payloadDigest: binding.payloadDigest },
    portContract: { ref: portIdentity.ref, payloadDigest: portIdentity.payloadDigest },
    registrationId,
    requirementId,
    subjectAuthorizationScope: {
      ref: 'urn:a2ui:subject-authorization:user-a:4',
      payloadDigest: '1'.repeat(64),
    },
    toolCallId: 'tool-call-1',
    toolId: 'customer.get',
    toolVersion: '1',
  };
  return {
    ref: `urn:a2ui:normalized-read-tool-invocation:${platformRunId}`,
    payloadDigest: await digestJson(payload),
    payload,
  };
}

function registeredReadContext(bundle: JsonObject, platformRunId = 'run-tool-1') {
  const registrationId = bundle['registrationId'];
  if (typeof registrationId !== 'string') throw new Error('registrationId fixture missing');
  return {
    attemptId: 'attempt-1',
    authorizationScopePayloadDigest: '1'.repeat(64),
    cacheNamespaceVersion: 'auth-epoch-4.membership-1.source-v1',
    partition: asObject(bundle['partition']),
    platformRunId,
    registrationId,
    toolCallId: 'tool-call-1',
  };
}

function success(
  data: JsonValue,
  sourcePosition: Extract<BusinessPortReadResult, { status: 'success' }>['sourcePosition'],
): BusinessPortReadResult {
  return {
    status: 'success',
    data,
    sourcePosition,
    expiresAt: '2026-08-13T08:05:00.000Z',
  };
}

function adaptersForSuccess() {
  const customer = new QueueAdapter(
    success(
      { customerId: 'customer-1', departmentId: 'department-1', name: 'Ada' },
      { mode: 'snapshot_token', snapshotToken: token },
    ),
  );
  const permission = new QueueAdapter(
    success({ canView: true }, { mode: 'observed_only', observedAt: now.toISOString() }),
  );
  const department = new QueueAdapter((invocation) => {
    expect(invocation.consumedSnapshotToken).toEqual({
      producerRequirementId: 'customer',
      token,
      tokenSchemaPayloadDigest: token.payloadDigest,
    });
    return success(
      { departmentId: 'department-1', name: 'Research' },
      { mode: 'snapshot_token', snapshotToken: token },
    );
  });
  const orders = new QueueAdapter(
    success([{ orderId: 'order-1' }], { mode: 'revision', sourceRevision: 'orders-v7' }),
  );
  return { customer, permission, department, orders };
}

function registerAdapters(
  runtime: BusinessRuntime,
  bundle: JsonObject,
  adapters: ReturnType<typeof adaptersForSuccess>,
): void {
  runtime.registerAdapter(bindingFor(bundle, 'customer.get'), adapters.customer);
  runtime.registerAdapter(bindingFor(bundle, 'permission.resolve'), adapters.permission);
  runtime.registerAdapter(bindingFor(bundle, 'department.get'), adapters.department);
  runtime.registerAdapter(bindingFor(bundle, 'order.recent'), adapters.orders);
}

describe('BusinessRuntime', () => {
  it('executes a validated four-port DAG and seals receipts, provenance and ViewData', async () => {
    const harness = await createHarness();
    const registered = await harness.runtime.registerIntegration(harness.bundle);
    const adapters = adaptersForSuccess();
    registerAdapters(harness.runtime, harness.bundle, adapters);

    const result = await harness.runtime.executeAssembly({
      integration: registered.identity,
      assembly: assemblyFor(harness.bundle),
      trustedInput: { customerId: 'customer-1' },
      context: context(harness.bundle),
    });

    expect(result.status).toBe('normal_view_data');
    expect(result.readReceipts).toHaveLength(4);
    expect(result.sourceRevisionSet.payload['entries']).toHaveLength(4);
    expect(result.assemblyEvidence.payload['nodeOutcomes']).toHaveLength(4);
    expect(result.expiresAt).toBe('2026-08-13T08:05:00.000Z');
    expect(result.viewData).toMatchObject({
      viewVersion: '1',
      slots: {
        customer: { customerId: 'customer-1' },
        permissions: { canView: true },
        department: { departmentId: 'department-1' },
        recentOrders: [{ orderId: 'order-1' }],
      },
    });
    expect(harness.authorizationCalls).toHaveLength(4);
    expect(adapters.customer.calls).toHaveLength(1);
    expect(adapters.department.calls).toHaveLength(1);
  });

  it('executes a registered project BFF through a certified in-process adapter', async () => {
    const bundle = await createProjectBffBundle();
    const harness = await createHarness({ bundle });
    const registered = await harness.runtime.registerIntegration(bundle);
    const binding = bindingFor(bundle, 'customer.get');
    const adapter = new QueueAdapter(
      success(
        { customerId: 'customer-1', name: 'Ada' },
        { mode: 'snapshot_token', snapshotToken: token },
      ),
    );
    harness.runtime.registerAdapter(binding, adapter);

    const result = await harness.runtime.executeAssembly({
      integration: registered.identity,
      assembly: assemblyFor(bundle),
      trustedInput: { customerId: 'customer-1' },
      context: context(bundle, 'run-project-bff'),
    });

    expect(result.status).toBe('normal_view_data');
    expect(adapter.calls[0]?.input).toEqual({ customerId: 'customer-1' });
    expect(result.viewData).toMatchObject({
      customer: { customerId: 'customer-1', name: 'Ada' },
    });
    expect(result.assemblyEvidence.payload['projectBffOutcome']).toMatchObject({
      aggregateRequirementId: 'customer.aggregate',
      resultSlot: 'customer',
      status: 'success',
    });
    expect(result.assemblyEvidence.payload['nodeOutcomes']).toBeUndefined();
  });

  it('reauthorizes subject-private cache hits and never caches no-store ports', async () => {
    const harness = await createHarness();
    const registered = await harness.runtime.registerIntegration(harness.bundle);
    const first = adaptersForSuccess();
    registerAdapters(harness.runtime, harness.bundle, first);
    await harness.runtime.executeAssembly({
      integration: registered.identity,
      assembly: assemblyFor(harness.bundle),
      trustedInput: { customerId: 'customer-1' },
      context: context(harness.bundle, 'run-cache-1'),
    });

    const secondPermission = new QueueAdapter(
      success({ canView: true }, { mode: 'observed_only', observedAt: now.toISOString() }),
    );
    harness.runtime.registerAdapter(
      bindingFor(harness.bundle, 'permission.resolve'),
      secondPermission,
    );
    const second = await harness.runtime.executeAssembly({
      integration: registered.identity,
      assembly: assemblyFor(harness.bundle),
      trustedInput: { customerId: 'customer-1' },
      context: context(harness.bundle, 'run-cache-2'),
    });

    expect(harness.authorizationCalls).toHaveLength(8);
    expect(secondPermission.calls).toHaveLength(1);
    expect(first.customer.calls).toHaveLength(1);
    expect(first.department.calls).toHaveLength(1);
    expect(first.orders.calls).toHaveLength(1);
    expect(
      second.readReceipts.filter(
        (receipt) =>
          asObject(receipt.payload['cacheEvidence'])['mode'] === 'subject_private_revalidated',
      ),
    ).toHaveLength(3);
  });

  it('fails required reads into a registered fixed error without publishing normal ViewData', async () => {
    const harness = await createHarness({
      authorize: (request) => request.requirementId !== 'permission',
    });
    const registered = await harness.runtime.registerIntegration(harness.bundle);
    const adapters = adaptersForSuccess();
    registerAdapters(harness.runtime, harness.bundle, adapters);

    const result = await harness.runtime.executeAssembly({
      integration: registered.identity,
      assembly: assemblyFor(harness.bundle),
      trustedInput: { customerId: 'customer-1' },
      context: context(harness.bundle, 'run-denied'),
    });

    expect(result.status).toBe('fixed_error');
    expect(result.viewData).toBeUndefined();
    expect(result.sourceRevisionSet.payload['entries']).toEqual([]);
    expect(asObject(result.assemblyEvidence.payload['resultDisposition'])['mode']).toBe(
      'fixed_error',
    );
    expect(adapters.permission.calls).toHaveLength(0);
  });

  it('cancels dependent reads without authorizing or invoking them after a required failure', async () => {
    const harness = await createHarness({
      authorize: (request) => request.requirementId !== 'customer',
    });
    const registered = await harness.runtime.registerIntegration(harness.bundle);
    const adapters = adaptersForSuccess();
    registerAdapters(harness.runtime, harness.bundle, adapters);

    const result = await harness.runtime.executeAssembly({
      integration: registered.identity,
      assembly: assemblyFor(harness.bundle),
      trustedInput: { customerId: 'customer-1' },
      context: context(harness.bundle, 'run-required-dependency-failure'),
    });

    expect(result.status).toBe('fixed_error');
    expect(adapters.customer.calls).toHaveLength(0);
    expect(adapters.department.calls).toHaveLength(0);
    expect(harness.authorizationCalls.map((call) => call.requirementId)).not.toContain(
      'department',
    );
    expect(result.readReceipts.map((receipt) => receipt.payload['status'])).toContain('cancelled');
  });

  it('turns optional failures into typed absence and retries only retryable reads', async () => {
    const harness = await createHarness();
    const registered = await harness.runtime.registerIntegration(harness.bundle);
    const adapters = adaptersForSuccess();
    adapters.department = new QueueAdapter({ status: 'timeout' }, { status: 'timeout' });
    adapters.orders = new QueueAdapter(
      { status: 'business_error', code: 'temporary', retryable: true },
      { status: 'business_error', code: 'still_temporary', retryable: true },
    );
    registerAdapters(harness.runtime, harness.bundle, adapters);

    const result = await harness.runtime.executeAssembly({
      integration: registered.identity,
      assembly: assemblyFor(harness.bundle),
      trustedInput: { customerId: 'customer-1' },
      context: context(harness.bundle, 'run-optional'),
    });

    expect(result.status).toBe('normal_view_data');
    expect(result.viewData).toMatchObject({
      slots: {
        department: { status: 'unavailable', reason: 'timeout' },
        recentOrders: { status: 'unavailable', reason: 'business_error' },
      },
    });
    expect(adapters.department.calls).toHaveLength(2);
    expect(adapters.orders.calls).toHaveLength(1);
    expect(
      (result.sourceRevisionSet.payload['entries'] as JsonValue[]).filter(
        (entry) => asObject(entry)['status'] === 'typed_absence',
      ),
    ).toHaveLength(2);
  });

  it('rejects cross-partition execution and stale state both before and after reads', async () => {
    const harness = await createHarness();
    const registered = await harness.runtime.registerIntegration(harness.bundle);
    const badContext = context(harness.bundle);
    badContext.partition['tenantId'] = 'tenant-b';
    await expect(
      harness.runtime.executeAssembly({
        integration: registered.identity,
        assembly: assemblyFor(harness.bundle),
        trustedInput: { customerId: 'customer-1' },
        context: badContext,
      }),
    ).rejects.toMatchObject({ code: 'execution-context-mismatch' });

    let checks = 0;
    const stale = await createHarness({ current: () => ++checks === 1 });
    const staleRegistration = await stale.runtime.registerIntegration(stale.bundle);
    registerAdapters(stale.runtime, stale.bundle, adaptersForSuccess());
    await expect(
      stale.runtime.executeAssembly({
        integration: staleRegistration.identity,
        assembly: assemblyFor(stale.bundle),
        trustedInput: { customerId: 'customer-1' },
        context: context(stale.bundle, 'run-stale'),
      }),
    ).rejects.toMatchObject({ code: 'stale-state-version' });
  });

  it('rejects states outside the registered Assembly and missing trusted input', async () => {
    const harness = await createHarness();
    const registered = await harness.runtime.registerIntegration(harness.bundle);
    const wrongState: AssemblyExecutionContext = {
      ...context(harness.bundle),
      orchestrationState: 'UNREGISTERED_STATE',
    };
    await expect(
      harness.runtime.executeAssembly({
        integration: registered.identity,
        assembly: assemblyFor(harness.bundle),
        trustedInput: { customerId: 'customer-1' },
        context: wrongState,
      }),
    ).rejects.toMatchObject({ code: 'assembly-state-not-allowed' });

    registerAdapters(harness.runtime, harness.bundle, adaptersForSuccess());
    await expect(
      harness.runtime.executeAssembly({
        integration: registered.identity,
        assembly: assemblyFor(harness.bundle),
        trustedInput: {},
        context: context(harness.bundle, 'run-missing-input'),
      }),
    ).rejects.toMatchObject({ code: 'input-source-missing' });
  });

  it('rejects source-position and consumed-token mismatches', async () => {
    const sourceHarness = await createHarness();
    const sourceRegistration = await sourceHarness.runtime.registerIntegration(
      sourceHarness.bundle,
    );
    const wrongSource = adaptersForSuccess();
    wrongSource.customer = new QueueAdapter(
      success({ customerId: 'customer-1' }, { mode: 'revision', sourceRevision: 'wrong' }),
    );
    registerAdapters(sourceHarness.runtime, sourceHarness.bundle, wrongSource);
    await expect(
      sourceHarness.runtime.executeAssembly({
        integration: sourceRegistration.identity,
        assembly: assemblyFor(sourceHarness.bundle),
        trustedInput: { customerId: 'customer-1' },
        context: context(sourceHarness.bundle, 'run-source-position'),
      }),
    ).rejects.toMatchObject({ code: 'source-position-contract-mismatch' });

    const tokenHarness = await createHarness();
    const tokenRegistration = await tokenHarness.runtime.registerIntegration(tokenHarness.bundle);
    const wrongToken = adaptersForSuccess();
    wrongToken.department = new QueueAdapter(
      success(
        { departmentId: 'department-1' },
        {
          mode: 'snapshot_token',
          snapshotToken: { ref: 'urn:a2ui:snapshot-token:other', payloadDigest: 'c'.repeat(64) },
        },
      ),
    );
    registerAdapters(tokenHarness.runtime, tokenHarness.bundle, wrongToken);
    await expect(
      tokenHarness.runtime.executeAssembly({
        integration: tokenRegistration.identity,
        assembly: assemblyFor(tokenHarness.bundle),
        trustedInput: { customerId: 'customer-1' },
        context: context(tokenHarness.bundle, 'run-token-mismatch'),
      }),
    ).rejects.toMatchObject({ code: 'consumed-snapshot-token-mismatch' });
  });

  it('enforces result record and byte ceilings before sealing evidence', async () => {
    const recordsHarness = await createHarness();
    const recordsRegistration = await recordsHarness.runtime.registerIntegration(
      recordsHarness.bundle,
    );
    const tooMany = adaptersForSuccess();
    tooMany.orders = new QueueAdapter(
      success(
        Array.from({ length: 11 }, (_, index) => ({ orderId: `order-${index}` })),
        { mode: 'revision', sourceRevision: 'orders-v8' },
      ),
    );
    registerAdapters(recordsHarness.runtime, recordsHarness.bundle, tooMany);
    await expect(
      recordsHarness.runtime.executeAssembly({
        integration: recordsRegistration.identity,
        assembly: assemblyFor(recordsHarness.bundle),
        trustedInput: { customerId: 'customer-1' },
        context: context(recordsHarness.bundle, 'run-too-many-records'),
      }),
    ).rejects.toMatchObject({ code: 'business-result-too-many-records' });

    const bytesHarness = await createHarness();
    const bytesRegistration = await bytesHarness.runtime.registerIntegration(bytesHarness.bundle);
    const tooLarge = adaptersForSuccess();
    tooLarge.customer = new QueueAdapter(
      success(
        { customerId: 'customer-1', name: 'x'.repeat(140_000) },
        { mode: 'snapshot_token', snapshotToken: token },
      ),
    );
    registerAdapters(bytesHarness.runtime, bytesHarness.bundle, tooLarge);
    await expect(
      bytesHarness.runtime.executeAssembly({
        integration: bytesRegistration.identity,
        assembly: assemblyFor(bytesHarness.bundle),
        trustedInput: { customerId: 'customer-1' },
        context: context(bytesHarness.bundle, 'run-too-many-bytes'),
      }),
    ).rejects.toMatchObject({ code: 'business-result-too-large' });
  });

  it('enforces the node timeout and aborts a slow adapter', async () => {
    const bundle = await createShortTimeoutBundle();
    const harness = await createHarness({ bundle });
    const registered = await harness.runtime.registerIntegration(bundle);
    let aborted = false;
    const slowCustomer = new QueueAdapter(
      (invocation: BusinessPortAdapterInvocation) =>
        new Promise<BusinessPortReadResult>((resolve) => {
          invocation.signal.addEventListener('abort', () => {
            aborted = true;
            resolve({ status: 'timeout' });
          });
        }),
    );
    const adapters = adaptersForSuccess();
    adapters.customer = slowCustomer;
    registerAdapters(harness.runtime, bundle, adapters);

    const result = await harness.runtime.executeAssembly({
      integration: registered.identity,
      assembly: assemblyFor(bundle),
      trustedInput: { customerId: 'customer-1' },
      context: context(bundle, 'run-real-timeout'),
    });

    expect(aborted).toBe(true);
    expect(result.status).toBe('fixed_error');
    expect(result.readReceipts.map((receipt) => receipt.payload['status'])).toContain('timeout');
  });

  it('rejects an already expired successful business result', async () => {
    const harness = await createHarness();
    const registered = await harness.runtime.registerIntegration(harness.bundle);
    const adapters = adaptersForSuccess();
    adapters.customer = new QueueAdapter({
      status: 'success',
      data: { customerId: 'customer-1' },
      sourcePosition: { mode: 'snapshot_token', snapshotToken: token },
      expiresAt: '2026-08-13T07:59:59.000Z',
    });
    registerAdapters(harness.runtime, harness.bundle, adapters);

    await expect(
      harness.runtime.executeAssembly({
        integration: registered.identity,
        assembly: assemblyFor(harness.bundle),
        trustedInput: { customerId: 'customer-1' },
        context: context(harness.bundle, 'run-expired-result'),
      }),
    ).rejects.toMatchObject({ code: 'business-result-expired' });
  });

  it('fails closed for unregistered integration, assembly, adapters and fallback targets', async () => {
    const harness = await createHarness();
    await expect(
      harness.runtime.executeAssembly({
        integration: { ref: 'missing', payloadDigest: '0'.repeat(64) },
        assembly: { ref: 'missing', payloadDigest: '0'.repeat(64) },
        trustedInput: {},
        context: context(harness.bundle),
      }),
    ).rejects.toMatchObject({ code: 'integration-not-registered' });

    const registered = await harness.runtime.registerIntegration(harness.bundle);
    await expect(
      harness.runtime.executeAssembly({
        integration: registered.identity,
        assembly: { ref: 'missing', payloadDigest: '0'.repeat(64) },
        trustedInput: {},
        context: context(harness.bundle),
      }),
    ).rejects.toMatchObject({ code: 'assembly-not-registered' });

    await expect(
      harness.runtime.executeAssembly({
        integration: registered.identity,
        assembly: assemblyFor(harness.bundle),
        trustedInput: { customerId: 'customer-1' },
        context: context(harness.bundle),
      }),
    ).rejects.toMatchObject({ code: 'business-adapter-not-registered' });

    const missingFallback = await createHarness({
      authorize: (request) => request.requirementId !== 'permission',
      fallbackRegistered: false,
    });
    const missingFallbackRegistration = await missingFallback.runtime.registerIntegration(
      missingFallback.bundle,
    );
    registerAdapters(missingFallback.runtime, missingFallback.bundle, adaptersForSuccess());
    await expect(
      missingFallback.runtime.executeAssembly({
        integration: missingFallbackRegistration.identity,
        assembly: assemblyFor(missingFallback.bundle),
        trustedInput: { customerId: 'customer-1' },
        context: context(missingFallback.bundle, 'run-missing-fallback'),
      }),
    ).rejects.toMatchObject({ code: 'assembly-fallback-not-registered' });
  });

  it('normalizes adapter exceptions, malformed results and non-retryable failures', async () => {
    const exceptionHarness = await createHarness();
    const exceptionRegistration = await exceptionHarness.runtime.registerIntegration(
      exceptionHarness.bundle,
    );
    const exceptionAdapters = adaptersForSuccess();
    exceptionAdapters.orders = new QueueAdapter();
    registerAdapters(exceptionHarness.runtime, exceptionHarness.bundle, exceptionAdapters);
    const exceptionResult = await exceptionHarness.runtime.executeAssembly({
      integration: exceptionRegistration.identity,
      assembly: assemblyFor(exceptionHarness.bundle),
      trustedInput: { customerId: 'customer-1' },
      context: context(exceptionHarness.bundle, 'run-adapter-exception'),
    });
    expect(exceptionResult.status).toBe('normal_view_data');
    expect(exceptionAdapters.orders.calls).toHaveLength(1);

    const malformedHarness = await createHarness();
    const malformedRegistration = await malformedHarness.runtime.registerIntegration(
      malformedHarness.bundle,
    );
    const malformedAdapters = adaptersForSuccess();
    malformedAdapters.orders = new QueueAdapter({ status: 'unknown' });
    registerAdapters(malformedHarness.runtime, malformedHarness.bundle, malformedAdapters);
    const malformedResult = await malformedHarness.runtime.executeAssembly({
      integration: malformedRegistration.identity,
      assembly: assemblyFor(malformedHarness.bundle),
      trustedInput: { customerId: 'customer-1' },
      context: context(malformedHarness.bundle, 'run-malformed-adapter'),
    });
    expect(malformedResult.status).toBe('normal_view_data');

    const nonRetryHarness = await createHarness();
    const nonRetryRegistration = await nonRetryHarness.runtime.registerIntegration(
      nonRetryHarness.bundle,
    );
    const nonRetryAdapters = adaptersForSuccess();
    nonRetryAdapters.orders = new QueueAdapter({
      status: 'business_error',
      code: 'permanent',
      retryable: false,
    });
    registerAdapters(nonRetryHarness.runtime, nonRetryHarness.bundle, nonRetryAdapters);
    await nonRetryHarness.runtime.executeAssembly({
      integration: nonRetryRegistration.identity,
      assembly: assemblyFor(nonRetryHarness.bundle),
      trustedInput: { customerId: 'customer-1' },
      context: context(nonRetryHarness.bundle, 'run-non-retry'),
    });
    expect(nonRetryAdapters.orders.calls).toHaveLength(1);
  });

  it('executes an exact normalized Tool invocation through the registered remote READ Port', async () => {
    const harness = await createHarness();
    const registration = await harness.runtime.registerIntegration(harness.bundle);
    const adapter = new QueueAdapter(
      success(
        { customerId: 'customer-1', name: 'Ada' },
        { mode: 'snapshot_token', snapshotToken: token },
      ),
    );
    harness.runtime.registerAdapter(bindingFor(harness.bundle, 'customer.get'), adapter);
    const invocation = await normalizedReadInvocation(harness.bundle, registration.identity);
    const result = await harness.runtime.executeRegisteredReadTool({
      assembly: assemblyFor(harness.bundle),
      context: registeredReadContext(harness.bundle),
      invocation,
    });

    expect(result.status).toBe('success');
    expect(adapter.calls).toHaveLength(1);
    expect(adapter.calls[0]).toMatchObject({
      authorizationScopePayloadDigest: '1'.repeat(64),
      binding: bindingFor(harness.bundle, 'customer.get'),
      input: { customerId: 'customer-1' },
      toolCallId: 'tool-call-1.1',
    });
    expect(result.receipt.payload).toMatchObject({
      assemblyAttemptId: 'attempt-1',
      businessPortBinding: bindingFor(harness.bundle, 'customer.get'),
      normalizedInputDigest: await digestJson({ customerId: 'customer-1' }),
      platformRunId: 'run-tool-1',
      requirementId: 'customer',
      status: 'success',
      toolCallId: 'tool-call-1',
    });
    expect(result.receipt.payloadDigest).toBe(await digestJson(result.receipt.payload));
    expect(harness.authorizationCalls).toHaveLength(1);
  });

  it('supports a certified in-process project BFF without exposing connector configuration', async () => {
    const bundle = await createProjectBffBundle();
    const harness = await createHarness({ bundle });
    const registration = await harness.runtime.registerIntegration(bundle);
    const adapter = new QueueAdapter(
      success(
        { customerId: 'customer-1', name: 'Ada' },
        { mode: 'snapshot_token', snapshotToken: token },
      ),
    );
    harness.runtime.registerAdapter(bindingFor(bundle, 'customer.get'), adapter);
    const result = await harness.runtime.executeRegisteredReadTool({
      assembly: assemblyFor(bundle),
      context: registeredReadContext(bundle, 'run-project-bff-tool'),
      invocation: await normalizedReadInvocation(
        bundle,
        registration.identity,
        'run-project-bff-tool',
        { customerId: 'customer-1' },
        'customer.aggregate',
      ),
    });

    expect(result.status).toBe('success');
    expect(adapter.calls[0]).not.toHaveProperty('endpointRef');
    expect(adapter.calls[0]).not.toHaveProperty('credentialRef');
  });

  it('returns closed authorization, business, transport and response-contract failures', async () => {
    const deniedHarness = await createHarness({ authorize: () => false });
    const deniedRegistration = await deniedHarness.runtime.registerIntegration(
      deniedHarness.bundle,
    );
    const deniedAdapter = new QueueAdapter(
      success({}, { mode: 'snapshot_token', snapshotToken: token }),
    );
    deniedHarness.runtime.registerAdapter(
      bindingFor(deniedHarness.bundle, 'customer.get'),
      deniedAdapter,
    );
    const denied = await deniedHarness.runtime.executeRegisteredReadTool({
      assembly: assemblyFor(deniedHarness.bundle),
      context: registeredReadContext(deniedHarness.bundle, 'run-denied-tool'),
      invocation: await normalizedReadInvocation(
        deniedHarness.bundle,
        deniedRegistration.identity,
        'run-denied-tool',
      ),
    });
    expect(denied).toMatchObject({ status: 'denied', code: 'not_authorized' });
    expect(deniedAdapter.calls).toHaveLength(0);

    const businessHarness = await createHarness();
    const businessRegistration = await businessHarness.runtime.registerIntegration(
      businessHarness.bundle,
    );
    const businessAdapter = new QueueAdapter({
      status: 'business_error',
      code: 'directory_unavailable',
      retryable: false,
    });
    businessHarness.runtime.registerAdapter(
      bindingFor(businessHarness.bundle, 'customer.get'),
      businessAdapter,
    );
    const business = await businessHarness.runtime.executeRegisteredReadTool({
      assembly: assemblyFor(businessHarness.bundle),
      context: registeredReadContext(businessHarness.bundle, 'run-business-error'),
      invocation: await normalizedReadInvocation(
        businessHarness.bundle,
        businessRegistration.identity,
        'run-business-error',
      ),
    });
    expect(business).toMatchObject({
      status: 'business_error',
      code: 'directory_unavailable',
      retryable: false,
    });

    const transportHarness = await createHarness();
    const transportRegistration = await transportHarness.runtime.registerIntegration(
      transportHarness.bundle,
    );
    const transportAdapter = new QueueAdapter();
    transportHarness.runtime.registerAdapter(
      bindingFor(transportHarness.bundle, 'customer.get'),
      transportAdapter,
    );
    const transport = await transportHarness.runtime.executeRegisteredReadTool({
      assembly: assemblyFor(transportHarness.bundle),
      context: registeredReadContext(transportHarness.bundle, 'run-transport-error'),
      invocation: await normalizedReadInvocation(
        transportHarness.bundle,
        transportRegistration.identity,
        'run-transport-error',
      ),
    });
    expect(transport).toMatchObject({
      status: 'business_error',
      code: 'adapter_failure',
      retryable: true,
    });

    const outputSchemaDigest = parseArtifactIdentity(
      asObject(bundleArtifacts(transportHarness.bundle, 'businessPortContracts')[0]?.['payload'])[
        'outputSchema'
      ],
    ).payloadDigest;
    const contractHarness = await createHarness({
      schemaValidate: (schema, input) => {
        if (schema.payloadDigest === outputSchemaDigest) throw new Error('schema drift');
        return parseJsonValue(input);
      },
    });
    const contractRegistration = await contractHarness.runtime.registerIntegration(
      contractHarness.bundle,
    );
    contractHarness.runtime.registerAdapter(
      bindingFor(contractHarness.bundle, 'customer.get'),
      new QueueAdapter(
        success({ unexpected: true }, { mode: 'snapshot_token', snapshotToken: token }),
      ),
    );
    const contract = await contractHarness.runtime.executeRegisteredReadTool({
      assembly: assemblyFor(contractHarness.bundle),
      context: registeredReadContext(contractHarness.bundle, 'run-schema-drift'),
      invocation: await normalizedReadInvocation(
        contractHarness.bundle,
        contractRegistration.identity,
        'run-schema-drift',
      ),
    });
    expect(contract).toMatchObject({
      status: 'business_error',
      code: 'contract_error',
      retryable: false,
    });
  });

  it('cancels before transport, rejects tampering and isolates subject cache keys', async () => {
    const harness = await createHarness();
    const registration = await harness.runtime.registerIntegration(harness.bundle);
    const adapter = new QueueAdapter(
      success({ customerId: 'customer-1' }, { mode: 'snapshot_token', snapshotToken: token }),
      success({ customerId: 'customer-1' }, { mode: 'snapshot_token', snapshotToken: token }),
    );
    harness.runtime.registerAdapter(bindingFor(harness.bundle, 'customer.get'), adapter);
    const controller = new AbortController();
    controller.abort();
    const cancelled = await harness.runtime.executeRegisteredReadTool({
      assembly: assemblyFor(harness.bundle),
      context: registeredReadContext(harness.bundle, 'run-cancelled-tool'),
      invocation: await normalizedReadInvocation(
        harness.bundle,
        registration.identity,
        'run-cancelled-tool',
      ),
      signal: controller.signal,
    });
    expect(cancelled.status).toBe('cancelled');
    expect(adapter.calls).toHaveLength(0);

    const valid = await normalizedReadInvocation(harness.bundle, registration.identity);
    await expect(
      harness.runtime.executeRegisteredReadTool({
        assembly: assemblyFor(harness.bundle),
        context: registeredReadContext(harness.bundle),
        invocation: { ...valid, payloadDigest: '0'.repeat(64) },
      }),
    ).rejects.toThrow('payload digest mismatch');
    const endpointPayload = { ...valid.payload, endpoint: 'https://attacker.invalid' };
    await expect(
      harness.runtime.executeRegisteredReadTool({
        assembly: assemblyFor(harness.bundle),
        context: registeredReadContext(harness.bundle),
        invocation: {
          ...valid,
          payload: endpointPayload,
          payloadDigest: await digestJson(endpointPayload),
        },
      }),
    ).rejects.toMatchObject({ code: 'tool-invocation-field-forbidden' });

    const first = await harness.runtime.executeRegisteredReadTool({
      assembly: assemblyFor(harness.bundle),
      context: registeredReadContext(harness.bundle, 'run-cache-tool-1'),
      invocation: await normalizedReadInvocation(
        harness.bundle,
        registration.identity,
        'run-cache-tool-1',
      ),
    });
    const otherScopeInvocation = await normalizedReadInvocation(
      harness.bundle,
      registration.identity,
      'run-cache-tool-2',
    );
    const otherScopePayload = {
      ...otherScopeInvocation.payload,
      subjectAuthorizationScope: {
        ref: 'urn:a2ui:subject-authorization:user-b:4',
        payloadDigest: '9'.repeat(64),
      },
    };
    const second = await harness.runtime.executeRegisteredReadTool({
      assembly: assemblyFor(harness.bundle),
      context: {
        ...registeredReadContext(harness.bundle, 'run-cache-tool-2'),
        authorizationScopePayloadDigest: '9'.repeat(64),
      },
      invocation: {
        ...otherScopeInvocation,
        payload: otherScopePayload,
        payloadDigest: await digestJson(otherScopePayload),
      },
    });
    expect(first.status).toBe('success');
    expect(second.status).toBe('success');
    expect(adapter.calls).toHaveLength(2);
  });

  it('loads content-addressed integration artifacts without trusting a mismatched digest', async () => {
    const payload: JsonObject = { contractVersion: '1' };
    const valid = {
      ref: 'urn:a2ui:test:artifact:1',
      payloadDigest: await digestJson(payload),
      payload,
    };
    const { loadRegisteredIntegrationArtifact } = await import('./index.js');
    await expect(loadRegisteredIntegrationArtifact(valid)).resolves.toEqual(valid);
    await expect(
      loadRegisteredIntegrationArtifact({ ...valid, payloadDigest: '0'.repeat(64) }),
    ).rejects.toThrow('payload digest mismatch');
  });

  it('uses stable runtime errors', () => {
    expect(new BusinessRuntimeError('example')).toMatchObject({
      name: 'BusinessRuntimeError',
      code: 'example',
      message: 'example',
    });
  });
});
