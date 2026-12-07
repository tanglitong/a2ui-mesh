import {
  CommandRuntime,
  MemoryCommandStore,
  type CommandRuntimeIdGenerator,
} from '@a2ui-mesh/command-runtime';
import {
  digestJson,
  parseJsonObject,
  type ArtifactIdentity,
  type JsonObject,
} from '@a2ui-mesh/contracts';
import type { PreparedScenarioAction } from '@a2ui-mesh/scenario-runtime';
import { describe, expect, it } from 'vitest';

import {
  ActionCommandApiBoundary,
  type CertifiedCommandApiBinding,
  type CertifiedCommandApiBindingPayload,
  type TraditionalCommandApiRequest,
  type TraditionalCommandApiResult,
  type TraditionalCommandApiTransport,
} from './command-boundary.js';

class Ids implements CommandRuntimeIdGenerator {
  #next = 0;
  next(): string {
    this.#next += 1;
    return `attempt-${this.#next}`;
  }
}

const artifact = (name: string): ArtifactIdentity => ({
  ref: `urn:a2ui-mesh:test:${name}`,
  payloadDigest: name.padEnd(64, '0').slice(0, 64),
});

const partition = {
  environment: 'test' as const,
  organizationId: 'org-1',
  projectId: 'project-1',
  tenantId: 'tenant-1',
};

function prepared(
  context: JsonObject = { customerId: 'customer/1', displayName: 'Alice', enabled: true },
): PreparedScenarioAction {
  return {
    action: {
      actionId: 'customer.save',
      actionVersion: '1',
      contextSchema: artifact('action-context'),
      effect: 'COMMAND',
      executionBoundary: 'STANDARD',
      sourceStates: ['EDITING'],
      targetState: 'SAVING',
      toolId: 'customer.update@1',
    },
    clientActionNonce: 'nonce-1',
    context,
    conversationScopePayloadDigest: 'c'.repeat(64),
    inputDigest: 'i'.repeat(64),
    logicalOperationKey: 'customer-save:session-1:version-7',
    normalizedActionTarget: artifact('action-target'),
    principal: {
      authEpoch: 7,
      authSessionId: 'auth-1',
      clientInstanceId: 'client-1',
      partition,
      userId: 'user-1',
    },
    session: {
      activeSurfaceId: 'surface-1',
      agentId: 'agent-1',
      businessRefs: [{ expectedVersion: 'version-7', id: 'customer/1', type: 'customer' }],
      commandStatus: 'idle',
      conversationScopePayloadDigest: 'c'.repeat(64),
      expiresAt: '2026-08-16T00:00:00.000Z',
      orchestrationState: 'EDITING',
      ownerUserId: 'user-1',
      partition,
      registrationId: 'customer-profile',
      release: artifact('release'),
      runLaneId: 'lane-1',
      scenarioSessionId: 'session-1',
      sessionQuotaLeaseId: 'quota-1',
      stateVersion: 4,
      threadId: 'thread-1',
    },
    surface: {
      allowedActionsByComponent: { 'customer-form': ['customer.save'] },
      canonicalSnapshotDigest: 's'.repeat(64),
      checkpoint: artifact('checkpoint'),
      createdAt: '2026-08-15T00:00:00.000Z',
      expiresAt: '2026-08-16T00:00:00.000Z',
      orchestrationState: 'EDITING',
      partition,
      registrationId: 'customer-profile',
      revision: 3,
      scenarioSessionId: 'session-1',
      stateVersion: 4,
      status: 'active',
      surfaceEpoch: 2,
      surfaceId: 'surface-1',
      threadId: 'thread-1',
      writerLeaseId: 'lease-1',
    },
  };
}

async function binding(): Promise<CertifiedCommandApiBinding> {
  const payload: CertifiedCommandApiBindingPayload = {
    actionId: 'customer.save',
    authorizationContextTargetPointer: '/authorization',
    bindingVersion: '1',
    businessRefType: 'customer',
    commandInputSchema: artifact('command-input'),
    commandNamespace: 'customer-profile/update',
    contextMappings: [
      { sourcePointer: '/customerId', targetPointer: '/customer/id' },
      { sourcePointer: '/displayName', targetPointer: '/customer/displayName' },
      { sourcePointer: '/enabled', targetPointer: '/customer/enabled' },
    ],
    expectedBusinessVersionTargetPointer: '/expectedVersion',
    portBinding: artifact('port-binding'),
    portContract: artifact('port-contract'),
    queryToolId: 'customer.get_by_command_id@1',
    rejectionSchema: artifact('command-rejection'),
    successSchema: artifact('command-success'),
    toolId: 'customer.update@1',
    transport: {
      audience: 'customer-api',
      bodyPointer: '',
      connector: 'versioned_remote_bff',
      credentialRef: 'secret://customer-api/workload',
      endpointRef: 'service-registry://customer-api/v1',
      headerParameters: [{ name: 'if-match', inputPointer: '/expectedVersion' }],
      method: 'PUT',
      pathParameters: [{ name: 'customerId', inputPointer: '/customer/id' }],
      pathTemplate: '/customers/{customerId}',
      queryParameters: [{ name: 'source', inputPointer: '/authorization/userId' }],
    },
  };
  return {
    ref: 'urn:a2ui-mesh:command-binding:customer-update:1',
    payloadDigest: await digestJson(payload as unknown as JsonObject),
    payload,
  };
}

class Transport implements TraditionalCommandApiTransport {
  readonly dispatches: TraditionalCommandApiRequest[] = [];
  readonly queries: string[] = [];
  dispatchResult: TraditionalCommandApiResult | Error = {
    body: { customerId: 'customer/1', version: 'version-8' },
    status: 'succeeded',
  };
  queryResult:
    | TraditionalCommandApiResult
    | { readonly status: 'not_found' }
    | { readonly status: 'pending' } = { status: 'pending' };

  dispatch(request: TraditionalCommandApiRequest): Promise<TraditionalCommandApiResult> {
    this.dispatches.push(structuredClone(request));
    return this.dispatchResult instanceof Error
      ? Promise.reject(this.dispatchResult)
      : Promise.resolve(structuredClone(this.dispatchResult));
  }

  query(request: {
    readonly businessCommandId: string;
  }): Promise<
    TraditionalCommandApiResult | { readonly status: 'not_found' } | { readonly status: 'pending' }
  > {
    this.queries.push(request.businessCommandId);
    return Promise.resolve(structuredClone(this.queryResult));
  }
}

function harness(options: { readonly current?: boolean } = {}) {
  const transport = new Transport();
  const boundary = new ActionCommandApiBoundary({
    commands: new CommandRuntime({
      clock: { now: () => new Date('2026-08-15T00:00:00.000Z') },
      idGenerator: new Ids(),
      store: new MemoryCommandStore(),
    }),
    schemas: {
      validate: (schema, input) => {
        const value = parseJsonObject(input);
        if (schema.ref.endsWith('command-input')) {
          const allowed = ['authorization', 'businessCommandId', 'customer', 'expectedVersion'];
          if (Object.keys(value).some((key) => !allowed.includes(key))) throw new Error('extra');
          const customer = parseJsonObject(value['customer']);
          if (typeof customer['displayName'] !== 'string' || customer['displayName'].length > 40)
            throw new Error('range');
          if (typeof customer['enabled'] !== 'boolean' || typeof customer['id'] !== 'string')
            throw new Error('type');
        } else if (schema.ref.endsWith('command-success')) {
          if (typeof value['customerId'] !== 'string' || typeof value['version'] !== 'string')
            throw new Error('response-drift');
        } else if (schema.ref.endsWith('command-rejection')) {
          if (typeof value['messageKey'] !== 'string') throw new Error('rejection-drift');
        }
        return Promise.resolve(value);
      },
    },
    transport,
    versions: { isCurrent: () => Promise.resolve(options.current ?? true) },
  });
  return { boundary, transport };
}

describe('ActionCommandApiBoundary', () => {
  it('maps a guarded Action to one deterministic traditional HTTP command', async () => {
    const { boundary, transport } = harness();
    const result = await boundary.execute(prepared(), await binding());
    expect(result.command.status).toBe('succeeded');
    expect(transport.dispatches).toHaveLength(1);
    expect(result.request).toMatchObject({
      audience: 'customer-api',
      endpointRef: 'service-registry://customer-api/v1',
      headers: { 'if-match': 'version-7' },
      method: 'PUT',
      path: '/customers/customer%2F1',
      query: { source: 'user-1' },
    });
    const body = parseJsonObject(result.request.body);
    expect(body).toMatchObject({
      authorization: { authEpoch: 7, authSessionId: 'auth-1', userId: 'user-1' },
      customer: { displayName: 'Alice', enabled: true, id: 'customer/1' },
      expectedVersion: 'version-7',
    });
    expect(body['businessCommandId']).toBe(result.command.businessCommandId);
    expect(result.receipt.payload).toMatchObject({
      businessCommandId: result.command.businessCommandId,
      status: 'succeeded',
    });
  });

  it('rejects missing, extra, typed and range-invalid Action context before dispatch', async () => {
    const { boundary, transport } = harness();
    const contract = await binding();
    await expect(
      boundary.execute(prepared({ customerId: 'customer/1', enabled: true }), contract),
    ).rejects.toMatchObject({ code: 'COMMAND_CONTEXT_FIELD_MISSING' });
    await expect(
      boundary.execute(
        prepared({
          customerId: 'customer/1',
          displayName: 'Alice',
          enabled: true,
          expectedVersion: 'forged',
        }),
        contract,
      ),
    ).rejects.toMatchObject({ code: 'COMMAND_CONTEXT_FIELD_FORBIDDEN' });
    await expect(
      boundary.execute(
        prepared({ customerId: 'customer/1', displayName: 'Alice', enabled: 'yes' }),
        contract,
      ),
    ).rejects.toThrow('type');
    await expect(
      boundary.execute(
        prepared({ customerId: 'customer/1', displayName: 'x'.repeat(41), enabled: true }),
        contract,
      ),
    ).rejects.toThrow('range');
    expect(transport.dispatches).toHaveLength(0);
  });

  it('rejects stale Surface/session authority and stale business versions', async () => {
    const contract = await binding();
    const stale = prepared();
    const mismatched: PreparedScenarioAction = {
      ...stale,
      surface: { ...stale.surface, stateVersion: stale.surface.stateVersion + 1 },
    };
    await expect(harness().boundary.execute(mismatched, contract)).rejects.toMatchObject({
      code: 'COMMAND_ACTION_AUTHORITY_MISMATCH',
    });
    await expect(
      harness({ current: false }).boundary.execute(prepared(), contract),
    ).rejects.toMatchObject({ code: 'COMMAND_BUSINESS_VERSION_STALE' });
  });

  it('requires a STANDARD COMMAND and exactly one versioned business reference', async () => {
    const contract = await binding();
    const readAction = prepared();
    await expect(
      harness().boundary.execute(
        { ...readAction, action: { ...readAction.action, effect: 'READ' } },
        contract,
      ),
    ).rejects.toMatchObject({ code: 'COMMAND_ACTION_AUTHORITY_MISMATCH' });
    const missingReference = prepared();
    await expect(
      harness().boundary.execute(
        { ...missingReference, session: { ...missingReference.session, businessRefs: [] } },
        contract,
      ),
    ).rejects.toMatchObject({ code: 'COMMAND_BUSINESS_REFERENCE_INVALID' });
  });

  it('deduplicates retries using the same server command id without a second write', async () => {
    const { boundary, transport } = harness();
    const contract = await binding();
    const first = await boundary.execute(prepared(), contract);
    const retry = await boundary.execute(prepared(), contract);
    expect(retry.command).toEqual(first.command);
    expect(transport.dispatches).toHaveLength(1);
  });

  it('validates business rejection and response drift as fail-closed evidence', async () => {
    const rejectedHarness = harness();
    rejectedHarness.transport.dispatchResult = {
      body: { messageKey: 'customer.conflict' },
      code: 'VERSION_CONFLICT',
      status: 'rejected',
    };
    await expect(
      rejectedHarness.boundary.execute(prepared(), await binding()),
    ).resolves.toMatchObject({
      command: { rejectionCode: 'VERSION_CONFLICT', status: 'rejected' },
    });

    const driftHarness = harness();
    driftHarness.transport.dispatchResult = { body: { unexpected: true }, status: 'succeeded' };
    await expect(driftHarness.boundary.execute(prepared(), await binding())).resolves.toMatchObject(
      {
        command: { status: 'reconciling' },
      },
    );
  });

  it('reconciles timeout/unknown outcome by the same id and never submits again', async () => {
    const { boundary, transport } = harness();
    const contract = await binding();
    transport.dispatchResult = new Error('timeout after business commit');
    const unknown = await boundary.execute(prepared(), contract);
    expect(unknown.command.status).toBe('reconciling');
    transport.queryResult = {
      body: { customerId: 'customer/1', version: 'version-8' },
      status: 'succeeded',
    };
    const recovered = await boundary.reconcile(
      partition,
      unknown.command.businessCommandId,
      contract,
    );
    expect(recovered.status).toBe('succeeded');
    expect(transport.dispatches).toHaveLength(1);
    expect(transport.queries).toEqual([unknown.command.businessCommandId]);
  });

  it('keeps a queried pending command reconciling without redispatch', async () => {
    const { boundary, transport } = harness();
    const contract = await binding();
    transport.dispatchResult = new Error('timeout after business commit');
    const unknown = await boundary.execute(prepared(), contract);
    const stillPending = await boundary.reconcile(
      partition,
      unknown.command.businessCommandId,
      contract,
    );
    expect(stillPending.status).toBe('reconciling');
    expect(transport.dispatches).toHaveLength(1);
  });

  it('rejects a forged or digest-invalid certified binding', async () => {
    const contract = await binding();
    await expect(
      harness().boundary.execute(prepared(), {
        ...contract,
        payload: { ...contract.payload, toolId: 'attacker.write@1' },
      }),
    ).rejects.toThrow();
  });
});
