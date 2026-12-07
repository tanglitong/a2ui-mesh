import { digestJson, parseArtifactIdentity, parseJsonValue } from '@a2ui-mesh/contracts';

import { AgentRuntimeError } from './errors.js';
import type { ContentEnvelope } from './types.js';

export async function createEnvelope<Payload>(
  namespace: string,
  payload: Payload,
): Promise<ContentEnvelope<Payload>> {
  const normalized = parseJsonValue(payload);
  const payloadDigest = await digestJson(normalized);
  return {
    payload: structuredClone(normalized) as Payload,
    payloadDigest,
    ref: `urn:a2ui-mesh:${namespace}:${payloadDigest}`,
  };
}

export async function verifyEnvelope<Payload>(envelope: ContentEnvelope<Payload>): Promise<void> {
  try {
    parseArtifactIdentity({ ref: envelope.ref, payloadDigest: envelope.payloadDigest });
    if ((await digestJson(parseJsonValue(envelope.payload))) !== envelope.payloadDigest) {
      throw new AgentRuntimeError('ARTIFACT_INVALID', 'payload digest mismatch');
    }
  } catch (error) {
    if (error instanceof AgentRuntimeError) throw error;
    throw new AgentRuntimeError('ARTIFACT_INVALID', undefined, { cause: error });
  }
}

export function jsonByteLength(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(parseJsonValue(value))).byteLength;
}
