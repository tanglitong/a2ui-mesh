import { parseArtifactIdentity, type ArtifactIdentity } from './artifact.js';
import { parseJsonObject, type JsonObject } from './json.js';
import {
  ContractValidationError,
  expectArray,
  expectLiteral,
  expectRecord,
  expectString,
  expectStringArray,
} from './validation.js';

export type WireCaseResult = 'fail_closed' | 'pass' | 'recover_lkg';
export type WirePublicState = 'committed' | 'lkg_retained' | 'unchanged_fail_closed';

export interface WireCaseEvidence {
  evidenceVersion: '1';
  caseId: string;
  expectedResult: WireCaseResult;
  actualResult: WireCaseResult;
  validationStage: string;
  mutation: { kind: string; variants: string[] };
  reasonCode: string;
  publicState: WirePublicState;
  inputArtifacts: ArtifactIdentity[];
  requiredEvidence: string[];
  runtimeEvidence: JsonObject;
  assertions: string[];
  passed: true;
}

function parseResult(value: unknown, path: string): WireCaseResult {
  const result = expectString(value, path);
  if (result !== 'fail_closed' && result !== 'pass' && result !== 'recover_lkg') {
    throw new ContractValidationError(path, 'unknown Wire case result');
  }
  return result;
}

function parsePublicState(value: unknown, path: string): WirePublicState {
  const state = expectString(value, path);
  if (state !== 'committed' && state !== 'lkg_retained' && state !== 'unchanged_fail_closed') {
    throw new ContractValidationError(path, 'unknown Wire public state');
  }
  return state;
}

export function parseWireCaseEvidence(value: unknown, path = '$'): WireCaseEvidence {
  const record = expectRecord(value, path, [
    'evidenceVersion',
    'caseId',
    'expectedResult',
    'actualResult',
    'validationStage',
    'mutation',
    'reasonCode',
    'publicState',
    'inputArtifacts',
    'requiredEvidence',
    'runtimeEvidence',
    'assertions',
    'passed',
  ]);
  const expectedResult = parseResult(record['expectedResult'], `${path}/expectedResult`);
  const actualResult = parseResult(record['actualResult'], `${path}/actualResult`);
  if (actualResult !== expectedResult) {
    throw new ContractValidationError(path, 'actual result differs from expected result');
  }
  const mutation = expectRecord(record['mutation'], `${path}/mutation`, ['kind', 'variants']);
  return {
    evidenceVersion: expectLiteral(record['evidenceVersion'], '1', `${path}/evidenceVersion`),
    caseId: expectString(record['caseId'], `${path}/caseId`),
    expectedResult,
    actualResult,
    validationStage: expectString(record['validationStage'], `${path}/validationStage`),
    mutation: {
      kind: expectString(mutation['kind'], `${path}/mutation/kind`),
      variants: expectStringArray(mutation['variants'], `${path}/mutation/variants`),
    },
    reasonCode: expectString(record['reasonCode'], `${path}/reasonCode`),
    publicState: parsePublicState(record['publicState'], `${path}/publicState`),
    inputArtifacts: expectArray(record['inputArtifacts'], `${path}/inputArtifacts`).map(
      (identity, index) => parseArtifactIdentity(identity, `${path}/inputArtifacts/${index}`),
    ),
    requiredEvidence: expectStringArray(record['requiredEvidence'], `${path}/requiredEvidence`),
    runtimeEvidence: parseJsonObject(record['runtimeEvidence'], `${path}/runtimeEvidence`),
    assertions: expectStringArray(record['assertions'], `${path}/assertions`),
    passed: expectLiteral(record['passed'], true, `${path}/passed`),
  };
}
