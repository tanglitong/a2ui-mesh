import { A2UI_WIRE_VERSION } from './a2ui.js';
import { parseJsonObject, type JsonObject } from './json.js';
import {
  ContractValidationError,
  expectIsoDateTime,
  expectLiteral,
  expectRecord,
  expectSafeInteger,
  expectString,
  expectStringMatching,
} from './validation.js';

export interface ClientActionMessage {
  version: typeof A2UI_WIRE_VERSION;
  action: {
    name: string;
    surfaceId: string;
    sourceComponentId: string;
    timestamp: string;
    context: JsonObject;
  };
}

export interface MockActionIngressSidecar {
  origin: string;
  csrfTokenDigest: string;
  authEpoch: number;
  clientInstanceId: string;
  platformRunId: string;
  actionNonce: string;
  surfaceEpoch: number;
  surfaceRevision: number;
  checkpointDigest: string;
  expiresAt: string;
}

const digestPattern = /^[a-f0-9]{64}$/;

export function parseClientActionMessage(value: unknown, path = '$'): ClientActionMessage {
  const record = expectRecord(value, path, ['version', 'action']);
  const action = expectRecord(record['action'], `${path}/action`, [
    'name',
    'surfaceId',
    'sourceComponentId',
    'timestamp',
    'context',
  ]);
  const context = parseJsonObject(action['context'], `${path}/action/context`);
  if (Object.keys(context).length !== 1 || typeof context['selection'] !== 'string') {
    throw new ContractValidationError(
      `${path}/action/context`,
      'Wire A context must contain only the resolved selection string',
    );
  }
  return {
    version: expectLiteral(record['version'], A2UI_WIRE_VERSION, `${path}/version`),
    action: {
      name: expectString(action['name'], `${path}/action/name`),
      surfaceId: expectString(action['surfaceId'], `${path}/action/surfaceId`),
      sourceComponentId: expectString(
        action['sourceComponentId'],
        `${path}/action/sourceComponentId`,
      ),
      timestamp: expectIsoDateTime(action['timestamp'], `${path}/action/timestamp`),
      context,
    },
  };
}

export function parseMockActionIngressSidecar(
  value: unknown,
  path = '$',
): MockActionIngressSidecar {
  const record = expectRecord(value, path, [
    'origin',
    'csrfTokenDigest',
    'authEpoch',
    'clientInstanceId',
    'platformRunId',
    'actionNonce',
    'surfaceEpoch',
    'surfaceRevision',
    'checkpointDigest',
    'expiresAt',
  ]);
  const origin = expectString(record['origin'], `${path}/origin`);
  try {
    const parsed = new URL(origin);
    if (parsed.origin !== origin) throw new Error('origin contains a path');
  } catch {
    throw new ContractValidationError(`${path}/origin`, 'expected an absolute URL origin');
  }
  return {
    origin,
    csrfTokenDigest: expectStringMatching(
      record['csrfTokenDigest'],
      `${path}/csrfTokenDigest`,
      digestPattern,
    ),
    authEpoch: expectSafeInteger(record['authEpoch'], `${path}/authEpoch`, 1),
    clientInstanceId: expectString(record['clientInstanceId'], `${path}/clientInstanceId`),
    platformRunId: expectString(record['platformRunId'], `${path}/platformRunId`),
    actionNonce: expectString(record['actionNonce'], `${path}/actionNonce`),
    surfaceEpoch: expectSafeInteger(record['surfaceEpoch'], `${path}/surfaceEpoch`, 1),
    surfaceRevision: expectSafeInteger(record['surfaceRevision'], `${path}/surfaceRevision`),
    checkpointDigest: expectStringMatching(
      record['checkpointDigest'],
      `${path}/checkpointDigest`,
      digestPattern,
    ),
    expiresAt: expectIsoDateTime(record['expiresAt'], `${path}/expiresAt`),
  };
}
