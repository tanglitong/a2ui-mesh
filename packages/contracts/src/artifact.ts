import { digestJson, parseJsonValue, type JsonValue } from './json.js';
import {
  ContractValidationError,
  expectRecord,
  expectString,
  expectStringMatching,
} from './validation.js';

export interface ArtifactIdentity {
  ref: string;
  payloadDigest: string;
}

export interface ContentAddressedArtifact extends ArtifactIdentity {
  payload: JsonValue;
}

export interface ValidatedArtifact<Payload> extends ArtifactIdentity {
  payload: Payload;
}

const digestPattern = /^[a-f0-9]{64}$/;

export function parseArtifactIdentity(value: unknown, path = '$'): ArtifactIdentity {
  const record = expectRecord(value, path, ['ref', 'payloadDigest']);
  return {
    ref: expectString(record['ref'], `${path}/ref`),
    payloadDigest: expectStringMatching(
      record['payloadDigest'],
      `${path}/payloadDigest`,
      digestPattern,
    ),
  };
}

export async function loadContentAddressedArtifact(
  value: unknown,
  path = '$',
): Promise<ContentAddressedArtifact> {
  const record = expectRecord(value, path, ['ref', 'payloadDigest', 'payload']);
  const identity = parseArtifactIdentity(
    { ref: record['ref'], payloadDigest: record['payloadDigest'] },
    path,
  );
  const payload = parseJsonValue(record['payload'], `${path}/payload`);
  const actualDigest = await digestJson(payload);
  if (actualDigest !== identity.payloadDigest) {
    throw new ContractValidationError(`${path}/payloadDigest`, 'payload digest mismatch');
  }
  return { ...identity, payload };
}

export async function loadAndParseArtifact<Payload>(
  value: unknown,
  parsePayload: (payload: unknown, path?: string) => Payload,
  path = '$',
): Promise<ValidatedArtifact<Payload>> {
  const artifact = await loadContentAddressedArtifact(value, path);
  return {
    ref: artifact.ref,
    payloadDigest: artifact.payloadDigest,
    payload: parsePayload(artifact.payload, `${path}/payload`),
  };
}
