import {
  digestJson,
  parseArtifactIdentity,
  parseJsonObject,
  type ArtifactIdentity,
  type JsonObject,
} from '@a2ui-mesh/contracts';
import type { TenantPartitionKey } from '@a2ui-mesh/scenario-runtime';

import { createEnvelope } from './artifacts.js';
import { AgentRuntimeError, type AgentRuntimeReasonCode } from './errors.js';
import type { ContentEnvelope } from './types.js';

export type ToolInputSchemaReasonCode =
  | 'TOOL_INPUT_ADDITIONAL_PROPERTY'
  | 'TOOL_INPUT_RANGE_INVALID'
  | 'TOOL_INPUT_REQUIRED_FIELD_MISSING'
  | 'TOOL_INPUT_TYPE_INVALID';

/**
 * Schema registries throw this typed error so the runtime can preserve the exact
 * fail-closed reason without depending on a particular JSON Schema library.
 */
export class ToolInputSchemaValidationError extends Error {
  readonly reasonCode: ToolInputSchemaReasonCode;

  constructor(reasonCode: ToolInputSchemaReasonCode, message: string = reasonCode) {
    super(message);
    this.name = 'ToolInputSchemaValidationError';
    this.reasonCode = reasonCode;
  }
}

export interface ReadToolCandidate {
  readonly arguments: JsonObject;
  readonly toolId: string;
  readonly toolVersion: string;
}

export interface RegisteredReadTool {
  readonly effect: 'READ';
  readonly inputSchema: ArtifactIdentity;
  readonly integrationSet: ArtifactIdentity;
  readonly partition: TenantPartitionKey;
  readonly portBinding: ArtifactIdentity;
  readonly portContract: ArtifactIdentity;
  readonly registrationId: string;
  readonly requirementId: string;
  readonly toolId: string;
  readonly toolVersion: string;
}

export interface ReadToolResolutionRequest {
  readonly integrationSet: ArtifactIdentity;
  readonly partition: TenantPartitionKey;
  readonly registrationId: string;
  readonly toolId: string;
  readonly toolVersion: string;
}

export interface ReadToolRegistrationRegistry {
  resolve(request: ReadToolResolutionRequest): Promise<RegisteredReadTool | undefined>;
}

export interface ToolInputSchemaRegistry {
  validate(schema: ArtifactIdentity, input: unknown): Promise<JsonObject>;
}

export interface ReadToolAuthorityContext {
  readonly attemptId: string;
  readonly authEpoch: number;
  readonly integrationSet: ArtifactIdentity;
  readonly membershipVersion: string;
  readonly partition: TenantPartitionKey;
  readonly platformRunId: string;
  readonly registrationId: string;
  readonly subjectAuthorizationScope: ArtifactIdentity;
  readonly toolCallId: string;
}

export interface ReadToolInvocationAuthority {
  isCurrent(context: ReadToolAuthorityContext): Promise<boolean>;
}

export interface ResolveReadToolCandidateRequest {
  readonly authority: ReadToolAuthorityContext;
  readonly candidate: unknown;
}

export interface NormalizedReadToolInvocationPayload extends JsonObject {
  readonly attemptId: string;
  readonly authEpoch: number;
  readonly candidatePayloadDigest: string;
  readonly effect: 'READ';
  readonly inputSchema: JsonObject;
  readonly integrationSet: JsonObject;
  readonly invocationVersion: '1';
  readonly membershipVersion: string;
  readonly normalizedInput: JsonObject;
  readonly normalizedInputDigest: string;
  readonly partition: TenantPartitionKey;
  readonly platformRunId: string;
  readonly portBinding: JsonObject;
  readonly portContract: JsonObject;
  readonly registrationId: string;
  readonly requirementId: string;
  readonly subjectAuthorizationScope: JsonObject;
  readonly toolCallId: string;
  readonly toolId: string;
  readonly toolVersion: string;
}

export type NormalizedReadToolInvocation = ContentEnvelope<NormalizedReadToolInvocationPayload>;

const candidateKeys = new Set(['arguments', 'toolId', 'toolVersion']);
const serverOwnedKeys = new Set([
  'attemptId',
  'authEpoch',
  'integrationSetPayloadDigest',
  'membershipVersion',
  'partition',
  'platformRunId',
  'registrationId',
  'subjectAuthorizationScopeDigest',
  'subjectAuthorizationScopeRef',
  'toolCallId',
]);
const transportControlKeys = new Set([
  'authorization',
  'baseUrl',
  'credentialRef',
  'endpoint',
  'headers',
  'method',
  'url',
]);

function requiredText(value: unknown, path: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new AgentRuntimeError('CANDIDATE_SCHEMA_INVALID', `${path} must be non-empty text`);
  }
  return value;
}

function parseCandidate(value: unknown): ReadToolCandidate {
  let candidate: JsonObject;
  try {
    candidate = parseJsonObject(value, '$candidate');
  } catch (error) {
    throw new AgentRuntimeError('CANDIDATE_SCHEMA_INVALID', undefined, { cause: error });
  }
  for (const key of Object.keys(candidate)) {
    if (!candidateKeys.has(key)) {
      throw new AgentRuntimeError('CANDIDATE_SCHEMA_INVALID', `unexpected candidate field: ${key}`);
    }
  }
  if (!Object.hasOwn(candidate, 'arguments')) {
    throw new AgentRuntimeError('CANDIDATE_SCHEMA_INVALID', 'candidate.arguments is required');
  }
  let argumentsObject: JsonObject;
  try {
    argumentsObject = parseJsonObject(candidate['arguments'], '$candidate/arguments');
  } catch (error) {
    throw new AgentRuntimeError('CANDIDATE_SCHEMA_INVALID', undefined, { cause: error });
  }
  return {
    arguments: argumentsObject,
    toolId: requiredText(candidate['toolId'], '$candidate/toolId'),
    toolVersion: requiredText(candidate['toolVersion'], '$candidate/toolVersion'),
  };
}

function findForbiddenKey(value: JsonObject): string | undefined {
  const pending: JsonObject[] = [value];
  while (pending.length > 0) {
    const current = pending.pop();
    if (current === undefined) break;
    for (const [key, entry] of Object.entries(current)) {
      if (serverOwnedKeys.has(key) || transportControlKeys.has(key)) return key;
      if (entry !== null && typeof entry === 'object') {
        if (Array.isArray(entry)) {
          for (const child of entry) {
            if (child !== null && typeof child === 'object' && !Array.isArray(child)) {
              pending.push(child);
            }
          }
        } else {
          pending.push(entry);
        }
      }
    }
  }
  return undefined;
}

function identityJson(identity: ArtifactIdentity): JsonObject {
  return { payloadDigest: identity.payloadDigest, ref: identity.ref };
}

async function identitiesEqual(left: ArtifactIdentity, right: ArtifactIdentity): Promise<boolean> {
  return (await digestJson(identityJson(left))) === (await digestJson(identityJson(right)));
}

async function partitionsEqual(
  left: TenantPartitionKey,
  right: TenantPartitionKey,
): Promise<boolean> {
  return (await digestJson(left)) === (await digestJson(right));
}

function validateRegistrationArtifacts(tool: RegisteredReadTool): void {
  try {
    parseArtifactIdentity(tool.inputSchema, '$registeredTool/inputSchema');
    parseArtifactIdentity(tool.integrationSet, '$registeredTool/integrationSet');
    parseArtifactIdentity(tool.portBinding, '$registeredTool/portBinding');
    parseArtifactIdentity(tool.portContract, '$registeredTool/portContract');
  } catch (error) {
    throw new AgentRuntimeError('ARTIFACT_INVALID', undefined, { cause: error });
  }
}

/**
 * Converts an untrusted model candidate into the only shape that a later
 * Business API executor may consume. No endpoint, credential or network code is
 * reachable from this class.
 */
export class ReadToolCandidateResolver {
  readonly #authority: ReadToolInvocationAuthority;
  readonly #registry: ReadToolRegistrationRegistry;
  readonly #schemas: ToolInputSchemaRegistry;

  constructor(options: {
    readonly authority: ReadToolInvocationAuthority;
    readonly registry: ReadToolRegistrationRegistry;
    readonly schemas: ToolInputSchemaRegistry;
  }) {
    this.#authority = options.authority;
    this.#registry = options.registry;
    this.#schemas = options.schemas;
  }

  async resolve(request: ResolveReadToolCandidateRequest): Promise<NormalizedReadToolInvocation> {
    const candidate = parseCandidate(request.candidate);
    const forbiddenKey = findForbiddenKey(candidate.arguments);
    if (forbiddenKey !== undefined) {
      throw new AgentRuntimeError('SERVER_FIELD_FORGERY', `forbidden model field: ${forbiddenKey}`);
    }
    if (!(await this.#authority.isCurrent(request.authority))) {
      throw new AgentRuntimeError('TOOL_AUTHORITY_STALE');
    }
    const registered = await this.#registry.resolve({
      integrationSet: request.authority.integrationSet,
      partition: request.authority.partition,
      registrationId: request.authority.registrationId,
      toolId: candidate.toolId,
      toolVersion: candidate.toolVersion,
    });
    if (registered === undefined) throw new AgentRuntimeError('TOOL_NOT_REGISTERED');
    validateRegistrationArtifacts(registered);
    if (
      registered.effect !== 'READ' ||
      registered.toolId !== candidate.toolId ||
      registered.toolVersion !== candidate.toolVersion ||
      registered.registrationId !== request.authority.registrationId ||
      !(await identitiesEqual(registered.integrationSet, request.authority.integrationSet)) ||
      !(await partitionsEqual(registered.partition, request.authority.partition))
    ) {
      throw new AgentRuntimeError('TOOL_NOT_REGISTERED');
    }

    let normalizedInput: JsonObject;
    try {
      normalizedInput = parseJsonObject(
        await this.#schemas.validate(registered.inputSchema, candidate.arguments),
        '$normalizedInput',
      );
    } catch (error) {
      if (error instanceof ToolInputSchemaValidationError) {
        throw new AgentRuntimeError(error.reasonCode, error.message, { cause: error });
      }
      if (error instanceof AgentRuntimeError) throw error;
      throw new AgentRuntimeError('CANDIDATE_SCHEMA_INVALID', undefined, { cause: error });
    }
    const candidatePayloadDigest = await digestJson({
      arguments: candidate.arguments,
      toolId: candidate.toolId,
      toolVersion: candidate.toolVersion,
    });
    const normalizedInputDigest = await digestJson(normalizedInput);
    const payload: NormalizedReadToolInvocationPayload = {
      attemptId: request.authority.attemptId,
      authEpoch: request.authority.authEpoch,
      candidatePayloadDigest,
      effect: 'READ',
      inputSchema: identityJson(registered.inputSchema),
      integrationSet: identityJson(registered.integrationSet),
      invocationVersion: '1',
      membershipVersion: request.authority.membershipVersion,
      normalizedInput,
      normalizedInputDigest,
      partition: request.authority.partition,
      platformRunId: request.authority.platformRunId,
      portBinding: identityJson(registered.portBinding),
      portContract: identityJson(registered.portContract),
      registrationId: request.authority.registrationId,
      requirementId: registered.requirementId,
      subjectAuthorizationScope: identityJson(request.authority.subjectAuthorizationScope),
      toolCallId: request.authority.toolCallId,
      toolId: registered.toolId,
      toolVersion: registered.toolVersion,
    };
    return createEnvelope('normalized-read-tool-invocation', payload);
  }
}

export function isToolInputReasonCode(value: string): value is AgentRuntimeReasonCode {
  return (
    value === 'SERVER_FIELD_FORGERY' ||
    value === 'TOOL_AUTHORITY_STALE' ||
    value === 'TOOL_INPUT_ADDITIONAL_PROPERTY' ||
    value === 'TOOL_INPUT_RANGE_INVALID' ||
    value === 'TOOL_INPUT_REQUIRED_FIELD_MISSING' ||
    value === 'TOOL_INPUT_TYPE_INVALID' ||
    value === 'TOOL_NOT_REGISTERED'
  );
}
