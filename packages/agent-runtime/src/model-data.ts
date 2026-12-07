import {
  digestJson,
  parseArtifactIdentity,
  parseJsonObject,
  parseJsonValue,
  type JsonObject,
  type JsonValue,
} from '@a2ui-mesh/contracts';

import { createEnvelope, jsonByteLength, verifyEnvelope } from './artifacts.js';
import { AgentRuntimeError } from './errors.js';
import type {
  AuthorizedModelDataProjection,
  DataClassification,
  ModelDataPolicyDefinition,
  ModelDataProjectRequest,
  RegisteredModelDataPolicy,
} from './types.js';

function decodePointerSegment(segment: string): string {
  return segment.replaceAll('~1', '/').replaceAll('~0', '~');
}

function pointerSegments(pointer: string): string[] {
  if (pointer === '') return [];
  if (!pointer.startsWith('/'))
    throw new AgentRuntimeError('SOURCE_PATH_MISSING', 'invalid JSON pointer');
  return pointer.slice(1).split('/').map(decodePointerSegment);
}

function readPointer(root: JsonValue, pointer: string): JsonValue | undefined {
  let current: JsonValue | undefined = root;
  for (const segment of pointerSegments(pointer)) {
    if (Array.isArray(current)) {
      if (!/^\d+$/.test(segment)) return undefined;
      current = current[Number(segment)];
    } else if (current !== null && typeof current === 'object') {
      current = current[segment];
    } else {
      return undefined;
    }
  }
  return current;
}

function writePointer(root: JsonObject, pointer: string, value: JsonValue): void {
  const segments = pointerSegments(pointer);
  if (segments.length === 0) {
    if (value === null || typeof value !== 'object' || Array.isArray(value)) {
      throw new AgentRuntimeError('MODEL_INPUT_INVALID', 'root projection must be an object');
    }
    for (const [key, entry] of Object.entries(value)) root[key] = structuredClone(entry);
    return;
  }
  let current = root;
  for (const [index, segment] of segments.entries()) {
    if (index === segments.length - 1) {
      current[segment] = structuredClone(value);
      return;
    }
    const next = current[segment];
    if (next === undefined) {
      const created: JsonObject = {};
      current[segment] = created;
      current = created;
    } else if (next !== null && typeof next === 'object' && !Array.isArray(next)) {
      current = next;
    } else {
      throw new AgentRuntimeError('MODEL_INPUT_INVALID', 'projection target path conflicts');
    }
  }
}

function assertPolicy(definition: ModelDataPolicyDefinition): void {
  if (
    definition.policyId.length === 0 ||
    definition.policyVersion.length === 0 ||
    definition.projectionSchemaId.length === 0 ||
    definition.allowedPurposes.length === 0 ||
    definition.rules.length === 0 ||
    !Number.isSafeInteger(definition.maxOutputBytes) ||
    definition.maxOutputBytes <= 0
  ) {
    throw new AgentRuntimeError('MODEL_INPUT_INVALID', 'invalid ModelData policy');
  }
  if (definition.allowRestricted !== false) {
    throw new AgentRuntimeError('RESTRICTED_DATA_DENIED');
  }
  const sourcePointers = definition.rules.map((rule) => rule.sourcePointer);
  const targetPointers = definition.rules.map((rule) => rule.targetPointer);
  if (
    new Set(definition.allowedPurposes).size !== definition.allowedPurposes.length ||
    new Set(sourcePointers).size !== sourcePointers.length ||
    new Set(targetPointers).size !== targetPointers.length
  ) {
    throw new AgentRuntimeError('MODEL_INPUT_INVALID', 'policy mappings must be unique');
  }
  for (const [index, target] of targetPointers.entries()) {
    for (const [otherIndex, other] of targetPointers.entries()) {
      if (
        index !== otherIndex &&
        (target === '' ||
          other === '' ||
          other.startsWith(`${target}/`) ||
          target.startsWith(`${other}/`))
      ) {
        throw new AgentRuntimeError('MODEL_INPUT_INVALID', 'projection target paths overlap');
      }
    }
  }
  for (const rule of definition.rules) {
    pointerSegments(rule.sourcePointer);
    pointerSegments(rule.targetPointer);
    if (rule.classification === 'restricted') throw new AgentRuntimeError('RESTRICTED_DATA_DENIED');
  }
}

export class ModelDataProjector {
  readonly #policies = new Map<string, RegisteredModelDataPolicy>();
  readonly #now: () => Date;

  constructor(now: () => Date) {
    this.#now = now;
  }

  async registerPolicy(definition: ModelDataPolicyDefinition): Promise<RegisteredModelDataPolicy> {
    assertPolicy(definition);
    const envelope = await createEnvelope('model-data-policy', parseJsonObject(definition));
    const registered: RegisteredModelDataPolicy = {
      payload: structuredClone(definition),
      payloadDigest: envelope.payloadDigest,
      ref: envelope.ref,
    };
    this.#policies.set(registered.payloadDigest, registered);
    return structuredClone(registered);
  }

  async project(request: ModelDataProjectRequest): Promise<AuthorizedModelDataProjection> {
    const policy = this.#policies.get(request.policyPayloadDigest);
    if (policy === undefined) throw new AgentRuntimeError('POLICY_NOT_FOUND');
    await verifyEnvelope(request.authorization);
    await verifyEnvelope(request.sourceData);
    if (!policy.payload.allowedPurposes.includes(request.purpose)) {
      throw new AgentRuntimeError('PURPOSE_DENIED');
    }
    const now = this.#now();
    const auth = request.authorization.payload;
    try {
      parseArtifactIdentity(auth.rowLevelAuthorizationReceipt);
      parseArtifactIdentity(auth.sourceSchema);
    } catch (error) {
      throw new AgentRuntimeError('SUBJECT_AUTH_INVALID', undefined, { cause: error });
    }
    if (
      Date.parse(auth.expiresAt) <= now.getTime() ||
      auth.sourceVersion !== request.sourceDataVersion ||
      auth.sourceSchema.payloadDigest !== policy.payload.sourceSchema.payloadDigest
    ) {
      throw new AgentRuntimeError('SUBJECT_AUTH_INVALID');
    }
    if (
      Date.parse(request.expiresAt) <= now.getTime() ||
      Date.parse(request.expiresAt) > Date.parse(auth.expiresAt)
    ) {
      throw new AgentRuntimeError('SUBJECT_AUTH_INVALID');
    }

    const data: JsonObject = {};
    const appliedRuleDigests: string[] = [];
    const classificationCounts: Record<DataClassification, number> = {
      confidential: 0,
      internal: 0,
      public: 0,
      restricted: 0,
    };
    for (const rule of policy.payload.rules) {
      const value = readPointer(request.sourceData.payload, rule.sourcePointer);
      if (value === undefined) {
        if (rule.required) throw new AgentRuntimeError('SOURCE_PATH_MISSING');
        continue;
      }
      if (rule.classification === 'restricted')
        throw new AgentRuntimeError('RESTRICTED_DATA_DENIED');
      writePointer(data, rule.targetPointer, parseJsonValue(value));
      classificationCounts[rule.classification] += 1;
      appliedRuleDigests.push(await digestJson(parseJsonObject(rule)));
    }
    if (jsonByteLength(data) > policy.payload.maxOutputBytes) {
      throw new AgentRuntimeError('PROJECTION_TOO_LARGE');
    }
    const projection = await createEnvelope('model-data-projection', {
      appliedRuleDigests,
      classificationCounts,
      data,
      expiresAt: request.expiresAt,
      generatedAt: now.toISOString(),
      policyId: policy.payload.policyId,
      policyPayloadDigest: policy.payloadDigest,
      projectionSchemaId: policy.payload.projectionSchemaId,
      purpose: request.purpose,
      sharingClass: 'subject_only' as const,
      sourceDataPayloadDigest: request.sourceData.payloadDigest,
      sourceDataRef: request.sourceData.ref,
      sourceDataVersion: request.sourceDataVersion,
      subjectAuthorizationScopePayloadDigest: request.authorization.payloadDigest,
      subjectAuthorizationScopeRef: request.authorization.ref,
    });
    return {
      projection,
      subjectAuthorization: structuredClone(request.authorization),
    };
  }
}
