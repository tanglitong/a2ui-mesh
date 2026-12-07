import { parseA2uiOperations, type A2uiServerMessage } from './a2ui.js';
import { digestJson, parseJsonValue } from './json.js';
import {
  ContractValidationError,
  expectRecord,
  expectSafeInteger,
  expectString,
  expectStringMatching,
} from './validation.js';

export interface WireCheckpoint {
  surfaceId: string;
  catalogId: string;
  surfaceEpoch: number;
  surfaceRevision: number;
  checkpointDigest: string;
  operations: A2uiServerMessage[];
}

const digestPattern = /^[a-f0-9]{64}$/;

export function parseWireCheckpoint(value: unknown, path = '$'): WireCheckpoint {
  const record = expectRecord(value, path, [
    'surfaceId',
    'catalogId',
    'surfaceEpoch',
    'surfaceRevision',
    'checkpointDigest',
    'operations',
  ]);
  return {
    surfaceId: expectString(record['surfaceId'], `${path}/surfaceId`),
    catalogId: expectString(record['catalogId'], `${path}/catalogId`),
    surfaceEpoch: expectSafeInteger(record['surfaceEpoch'], `${path}/surfaceEpoch`, 1),
    surfaceRevision: expectSafeInteger(record['surfaceRevision'], `${path}/surfaceRevision`, 1),
    checkpointDigest: expectStringMatching(
      record['checkpointDigest'],
      `${path}/checkpointDigest`,
      digestPattern,
    ),
    operations: parseA2uiOperations(record['operations'], `${path}/operations`),
  };
}

export async function digestCheckpointOperations(
  operations: readonly A2uiServerMessage[],
): Promise<string> {
  return digestJson(parseJsonValue(operations));
}

export async function validateWireCheckpoint(value: unknown, path = '$'): Promise<WireCheckpoint> {
  const checkpoint = parseWireCheckpoint(value, path);
  const actualDigest = await digestCheckpointOperations(checkpoint.operations);
  if (actualDigest !== checkpoint.checkpointDigest) {
    throw new ContractValidationError(`${path}/checkpointDigest`, 'Checkpoint digest mismatch');
  }
  return checkpoint;
}
