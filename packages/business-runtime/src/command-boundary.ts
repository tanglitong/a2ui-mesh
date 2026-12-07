import { deriveBusinessCommandId } from '@a2ui-mesh/command-runtime';
import type {
  CommandDispatchResult,
  CommandPort,
  CommandRecord,
  CommandRuntime,
} from '@a2ui-mesh/command-runtime';
import {
  digestJson,
  loadContentAddressedArtifact,
  parseJsonObject,
  parseJsonValue,
  type ArtifactIdentity,
  type JsonObject,
  type JsonValue,
} from '@a2ui-mesh/contracts';
import type { PreparedScenarioAction } from '@a2ui-mesh/scenario-runtime';

import type { BusinessDataSchemaRegistry, ContentAddressed } from './runtime.js';

export type CommandHttpMethod = 'DELETE' | 'PATCH' | 'POST' | 'PUT';

export interface CommandValueMapping {
  readonly inputPointer: string;
  readonly name: string;
}

export interface CertifiedCommandApiBindingPayload {
  readonly actionId: string;
  readonly authorizationContextTargetPointer: string;
  readonly bindingVersion: '1';
  readonly businessRefType: string;
  readonly commandInputSchema: ArtifactIdentity;
  readonly commandNamespace: string;
  readonly contextMappings: readonly {
    readonly sourcePointer: string;
    readonly targetPointer: string;
  }[];
  readonly expectedBusinessVersionTargetPointer: string;
  readonly portBinding: ArtifactIdentity;
  readonly portContract: ArtifactIdentity;
  readonly queryToolId: string;
  readonly rejectionSchema: ArtifactIdentity;
  readonly successSchema: ArtifactIdentity;
  readonly toolId: string;
  readonly transport: {
    readonly audience: string;
    readonly bodyPointer: string;
    readonly connector: 'versioned_remote_bff';
    readonly credentialRef: `secret://${string}`;
    readonly endpointRef: `service-registry://${string}`;
    readonly headerParameters: readonly CommandValueMapping[];
    readonly method: CommandHttpMethod;
    readonly pathParameters: readonly CommandValueMapping[];
    readonly pathTemplate: `/${string}`;
    readonly queryParameters: readonly CommandValueMapping[];
  };
}

export interface CertifiedCommandApiBinding extends ArtifactIdentity {
  readonly payload: CertifiedCommandApiBindingPayload;
}

export interface TraditionalCommandApiRequest {
  readonly audience: string;
  readonly body: JsonValue;
  readonly credentialRef: `secret://${string}`;
  readonly endpointRef: `service-registry://${string}`;
  readonly headers: Readonly<Record<string, string>>;
  readonly method: CommandHttpMethod;
  readonly path: string;
  readonly query: Readonly<Record<string, string>>;
}

export type TraditionalCommandApiResult =
  | { readonly body: unknown; readonly status: 'succeeded' }
  | { readonly body?: unknown; readonly code: string; readonly status: 'rejected' };

export interface TraditionalCommandApiTransport {
  dispatch(
    request: TraditionalCommandApiRequest,
    signal: AbortSignal,
  ): Promise<TraditionalCommandApiResult>;
  query(
    request: Omit<TraditionalCommandApiRequest, 'body' | 'method'> & {
      readonly businessCommandId: string;
      readonly method: 'GET';
    },
    signal: AbortSignal,
  ): Promise<
    TraditionalCommandApiResult | { readonly status: 'not_found' } | { readonly status: 'pending' }
  >;
}

export interface BusinessVersionAuthority {
  isCurrent(input: {
    readonly businessRef: {
      readonly expectedVersion: string;
      readonly id: string;
      readonly type: string;
    };
    readonly partition: JsonObject;
  }): Promise<boolean>;
}

export interface ActionCommandExecutionResult {
  readonly command: CommandRecord;
  readonly receipt: ContentAddressed<JsonObject>;
  readonly request: TraditionalCommandApiRequest;
}

export class ActionCommandBoundaryError extends Error {
  readonly code: string;

  constructor(code: string, message = code) {
    super(message);
    this.name = 'ActionCommandBoundaryError';
    this.code = code;
  }
}

function asObject(value: JsonValue, path: string): JsonObject {
  if (value === null || Array.isArray(value) || typeof value !== 'object') {
    throw new ActionCommandBoundaryError('COMMAND_MAPPING_INVALID', path);
  }
  return value;
}

function pointerSegments(pointer: string): string[] {
  if (pointer === '') return [];
  if (!pointer.startsWith('/')) throw new ActionCommandBoundaryError('COMMAND_MAPPING_INVALID');
  return pointer
    .slice(1)
    .split('/')
    .map((segment) => segment.replaceAll('~1', '/').replaceAll('~0', '~'));
}

function readPointer(input: JsonValue, pointer: string): JsonValue {
  let current = input;
  for (const segment of pointerSegments(pointer)) {
    if (Array.isArray(current)) {
      const index = Number(segment);
      if (!Number.isSafeInteger(index) || current[index] === undefined) {
        throw new ActionCommandBoundaryError('COMMAND_CONTEXT_FIELD_MISSING', pointer);
      }
      current = current[index];
    } else if (current !== null && typeof current === 'object' && current[segment] !== undefined) {
      current = current[segment];
    } else {
      throw new ActionCommandBoundaryError('COMMAND_CONTEXT_FIELD_MISSING', pointer);
    }
  }
  return structuredClone(current);
}

function setPointer(target: JsonObject, pointer: string, value: JsonValue): void {
  const segments = pointerSegments(pointer);
  if (segments.length === 0) throw new ActionCommandBoundaryError('COMMAND_MAPPING_INVALID');
  let current = target;
  for (const segment of segments.slice(0, -1)) {
    const existing = current[segment];
    if (existing === undefined) {
      const child: JsonObject = {};
      current[segment] = child;
      current = child;
    } else {
      current = asObject(existing, pointer);
    }
  }
  const finalSegment = segments.at(-1);
  if (finalSegment === undefined) throw new ActionCommandBoundaryError('COMMAND_MAPPING_INVALID');
  if (current[finalSegment] !== undefined) {
    throw new ActionCommandBoundaryError('COMMAND_MAPPING_COLLISION', pointer);
  }
  current[finalSegment] = structuredClone(value);
}

function scalar(value: JsonValue, label: string): string {
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return String(value);
  }
  throw new ActionCommandBoundaryError('COMMAND_TRANSPORT_VALUE_INVALID', label);
}

function assertNoUnknownContext(
  context: JsonObject,
  mappings: CertifiedCommandApiBindingPayload['contextMappings'],
): void {
  const allowedRoots = new Set(
    mappings.map(({ sourcePointer }) => pointerSegments(sourcePointer)[0]).filter(Boolean),
  );
  for (const key of Object.keys(context)) {
    if (!allowedRoots.has(key))
      throw new ActionCommandBoundaryError('COMMAND_CONTEXT_FIELD_FORBIDDEN', key);
  }
}

async function loadBinding(input: unknown): Promise<CertifiedCommandApiBinding> {
  const artifact = await loadContentAddressedArtifact(input, '$commandBinding');
  const payload = parseJsonObject(
    artifact.payload,
    '$commandBinding/payload',
  ) as unknown as CertifiedCommandApiBindingPayload;
  if (
    payload.bindingVersion !== '1' ||
    payload.transport.connector !== 'versioned_remote_bff' ||
    !payload.transport.endpointRef.startsWith('service-registry://') ||
    !payload.transport.credentialRef.startsWith('secret://')
  ) {
    throw new ActionCommandBoundaryError('COMMAND_BINDING_INVALID');
  }
  return { ...artifact, payload };
}

function assertPreparedAction(
  prepared: PreparedScenarioAction,
  binding: CertifiedCommandApiBinding,
): void {
  if (
    prepared.action.effect !== 'COMMAND' ||
    prepared.action.executionBoundary !== 'STANDARD' ||
    prepared.action.actionId !== binding.payload.actionId ||
    prepared.action.toolId !== binding.payload.toolId ||
    prepared.session.scenarioSessionId !== prepared.surface.scenarioSessionId ||
    prepared.session.registrationId !== prepared.surface.registrationId ||
    prepared.session.stateVersion !== prepared.surface.stateVersion ||
    prepared.session.orchestrationState !== prepared.surface.orchestrationState
  ) {
    throw new ActionCommandBoundaryError('COMMAND_ACTION_AUTHORITY_MISMATCH');
  }
}

function buildTransportRequest(
  payload: CertifiedCommandApiBindingPayload,
  input: JsonObject,
  businessCommandId: string,
): TraditionalCommandApiRequest {
  let path = payload.transport.pathTemplate as string;
  for (const mapping of payload.transport.pathParameters) {
    path = path.replace(
      `{${mapping.name}}`,
      encodeURIComponent(scalar(readPointer(input, mapping.inputPointer), mapping.name)),
    );
  }
  if (path.includes('{')) throw new ActionCommandBoundaryError('COMMAND_PATH_PARAMETER_MISSING');
  const query = Object.fromEntries(
    payload.transport.queryParameters.map((mapping) => [
      mapping.name,
      scalar(readPointer(input, mapping.inputPointer), mapping.name),
    ]),
  );
  const headers = Object.fromEntries(
    payload.transport.headerParameters.map((mapping) => [
      mapping.name.toLowerCase(),
      scalar(readPointer(input, mapping.inputPointer), mapping.name),
    ]),
  );
  headers['idempotency-key'] = businessCommandId;
  return {
    audience: payload.transport.audience,
    body: readPointer(input, payload.transport.bodyPointer),
    credentialRef: payload.transport.credentialRef,
    endpointRef: payload.transport.endpointRef,
    headers,
    method: payload.transport.method,
    path,
    query,
  };
}

export class ActionCommandApiBoundary {
  readonly #commands: CommandRuntime;
  readonly #schemas: BusinessDataSchemaRegistry;
  readonly #transport: TraditionalCommandApiTransport;
  readonly #versions: BusinessVersionAuthority;

  constructor(input: {
    readonly commands: CommandRuntime;
    readonly schemas: BusinessDataSchemaRegistry;
    readonly transport: TraditionalCommandApiTransport;
    readonly versions: BusinessVersionAuthority;
  }) {
    this.#commands = input.commands;
    this.#schemas = input.schemas;
    this.#transport = input.transport;
    this.#versions = input.versions;
  }

  async execute(
    prepared: PreparedScenarioAction,
    rawBinding: unknown,
  ): Promise<ActionCommandExecutionResult> {
    const binding = await loadBinding(rawBinding);
    assertPreparedAction(prepared, binding);
    assertNoUnknownContext(prepared.context, binding.payload.contextMappings);
    const matches = prepared.session.businessRefs.filter(
      ({ type }) => type === binding.payload.businessRefType,
    );
    const businessRef = matches[0];
    if (matches.length !== 1 || businessRef?.expectedVersion === undefined) {
      throw new ActionCommandBoundaryError('COMMAND_BUSINESS_REFERENCE_INVALID');
    }
    if (
      !(await this.#versions.isCurrent({
        businessRef: { ...businessRef, expectedVersion: businessRef.expectedVersion },
        partition: prepared.principal.partition,
      }))
    ) {
      throw new ActionCommandBoundaryError('COMMAND_BUSINESS_VERSION_STALE');
    }
    const businessCommandId = await deriveBusinessCommandId(
      binding.payload.commandNamespace,
      prepared.logicalOperationKey,
    );
    const input: JsonObject = {};
    for (const mapping of binding.payload.contextMappings) {
      setPointer(
        input,
        mapping.targetPointer,
        readPointer(prepared.context, mapping.sourcePointer),
      );
    }
    setPointer(
      input,
      binding.payload.expectedBusinessVersionTargetPointer,
      businessRef.expectedVersion,
    );
    setPointer(input, binding.payload.authorizationContextTargetPointer, {
      authEpoch: prepared.principal.authEpoch,
      authSessionId: prepared.principal.authSessionId,
      partition: prepared.principal.partition,
      userId: prepared.principal.userId,
    });
    setPointer(input, '/businessCommandId', businessCommandId);
    const validatedInput = parseJsonObject(
      await this.#schemas.validate(binding.payload.commandInputSchema, input),
      '$commandInput',
    );
    const request = buildTransportRequest(binding.payload, validatedInput, businessCommandId);
    const port = this.#commandPort(binding, request);
    const claim = await this.#commands.claim({
      actionId: prepared.action.actionId,
      commandNamespace: binding.payload.commandNamespace,
      input: validatedInput,
      logicalOperationKey: prepared.logicalOperationKey,
      partition: prepared.principal.partition,
      queryToolId: binding.payload.queryToolId,
      scenarioSessionId: prepared.session.scenarioSessionId,
      toolId: binding.payload.toolId,
    });
    const command = await this.#commands.dispatch(claim.record, port);
    return {
      command,
      receipt: await this.#receipt(prepared, binding, request, command),
      request,
    };
  }

  async reconcile(
    partition: JsonObject,
    businessCommandId: string,
    rawBinding: unknown,
  ): Promise<CommandRecord> {
    const binding = await loadBinding(rawBinding);
    const record = await this.#commands.get(partition, businessCommandId);
    if (record?.toolId !== binding.payload.toolId) {
      throw new ActionCommandBoundaryError('COMMAND_NOT_FOUND');
    }
    const request = buildTransportRequest(binding.payload, record.input, record.businessCommandId);
    return this.#commands.reconcile(record, this.#commandPort(binding, request));
  }

  #commandPort(
    binding: CertifiedCommandApiBinding,
    request: TraditionalCommandApiRequest,
  ): CommandPort {
    const validateOutcome = async (
      outcome: TraditionalCommandApiResult,
    ): Promise<CommandDispatchResult> => {
      if (outcome.status === 'succeeded') {
        const result = parseJsonObject(
          await this.#schemas.validate(binding.payload.successSchema, outcome.body),
        );
        return { result, status: 'succeeded' };
      }
      const result =
        outcome.body === undefined
          ? undefined
          : parseJsonObject(
              await this.#schemas.validate(binding.payload.rejectionSchema, outcome.body),
            );
      return {
        code: outcome.code,
        ...(result === undefined ? {} : { result }),
        status: 'rejected',
      };
    };
    return {
      dispatch: async ({ businessCommandId, signal }) => {
        if (request.headers['idempotency-key'] !== businessCommandId) {
          throw new ActionCommandBoundaryError('COMMAND_IDEMPOTENCY_MISMATCH');
        }
        return validateOutcome(await this.#transport.dispatch(request, signal));
      },
      query: async ({ businessCommandId, signal }) => {
        const result = await this.#transport.query(
          {
            audience: request.audience,
            businessCommandId,
            credentialRef: request.credentialRef,
            endpointRef: request.endpointRef,
            headers: { 'idempotency-key': businessCommandId },
            method: 'GET',
            path: `${request.path}/commands/${encodeURIComponent(businessCommandId)}`,
            query: {},
          },
          signal,
        );
        if (result.status === 'pending') return { status: 'pending' };
        if (result.status === 'not_found') return { status: 'not_found' };
        return validateOutcome(result);
      },
    };
  }

  async #receipt(
    prepared: PreparedScenarioAction,
    binding: CertifiedCommandApiBinding,
    request: TraditionalCommandApiRequest,
    command: CommandRecord,
  ): Promise<ContentAddressed<JsonObject>> {
    const payload: JsonObject = {
      receiptVersion: '1',
      actionId: prepared.action.actionId,
      binding: { payloadDigest: binding.payloadDigest, ref: binding.ref },
      businessCommandId: command.businessCommandId,
      commandEvidence:
        command.status === 'succeeded' || command.status === 'rejected'
          ? { payloadDigest: command.evidence.payloadDigest, ref: command.evidence.ref }
          : null,
      inputDigest: command.inputDigest,
      requestDigest: await digestJson(parseJsonValue(request)),
      scenarioSessionId: prepared.session.scenarioSessionId,
      stateVersion: prepared.session.stateVersion,
      status: command.status,
    };
    const payloadDigest = await digestJson(payload);
    return {
      ref: `urn:a2ui-mesh:command-receipt:${command.businessCommandId}:${payloadDigest}`,
      payloadDigest,
      payload,
    };
  }
}
