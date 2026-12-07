import {
  parseA2uiServerMessage,
  validateComponentGraph,
  type CreateSurfaceMessage,
  type UpdateComponentsMessage,
  type UpdateDataModelMessage,
} from './a2ui.js';
import { parseWireAgUiRun, type WireAgUiEvent } from './agui.js';
import {
  parseClientActionMessage,
  parseMockActionIngressSidecar,
  type ClientActionMessage,
  type MockActionIngressSidecar,
} from './action.js';
import { parseArtifactIdentity, type ArtifactIdentity } from './artifact.js';
import { canonicalizeJson, parseJsonObject, type JsonObject } from './json.js';
import {
  ContractValidationError,
  expectArray,
  expectIsoDateTime,
  expectLiteral,
  expectRecord,
  expectSafeInteger,
  expectString,
  expectStringArray,
  expectStringMatching,
} from './validation.js';

interface FixtureHeader {
  fixtureVersion: '1';
  fixtureId: string;
}

/**
 * A content-addressed, non-generative Surface used for fail-closed fallback and historical Wire
 * conformance. New product flows should publish validated generative Checkpoints instead.
 */
export interface FixedFallbackFixturePayload extends FixtureHeader {
  wireVersion: 'v0.9';
  catalogId: string;
  surfaceId: string;
  rootComponentId: string;
  messages: [CreateSurfaceMessage, UpdateComponentsMessage];
}

/**
 * @deprecated Use {@link FixedFallbackFixturePayload}. This alias remains readable through the v1
 * migration window so frozen Wire evidence and supported host inputs do not break.
 */
export type FixedRecipeFixturePayload = FixedFallbackFixturePayload;

export interface ViewDataFixturePayload extends FixtureHeader {
  wireVersion: 'v0.9';
  catalogId: string;
  surfaceId: string;
  data: JsonObject;
  message: UpdateDataModelMessage;
}

export interface ExpectedActionFixturePayload extends FixtureHeader {
  message: ClientActionMessage;
  mockIngressSidecar: MockActionIngressSidecar;
}

export interface AgUiRunFixturePayload extends FixtureHeader {
  events: WireAgUiEvent[];
}

export interface MockExecutionAuthorityPayload {
  authorityVersion: '1';
  authorityId: string;
  testClock: string;
  allowedOrigins: string[];
  csrfTokenDigests: string[];
  authEpoch: number;
  clientInstanceId: string;
  currentCommit: {
    surfaceId: string;
    surfaceEpoch: number;
    surfaceRevision: number;
    checkpointDigest: string;
    agUiRunRef: string;
    agUiRunPayloadDigest: string;
  };
  nonceLedger: {
    accepted: string[];
    idempotencyKey: 'actionNonce+requestDigest';
  };
}

const digestPattern = /^[a-f0-9]{64}$/;

function parseFixtureHeader(record: Record<string, unknown>, path: string): FixtureHeader {
  return {
    fixtureVersion: expectLiteral(record['fixtureVersion'], '1', `${path}/fixtureVersion`),
    fixtureId: expectString(record['fixtureId'], `${path}/fixtureId`),
  };
}

export function parseFixedFallbackFixturePayload(
  value: unknown,
  path = '$',
): FixedFallbackFixturePayload {
  const record = expectRecord(value, path, [
    'fixtureVersion',
    'fixtureId',
    'wireVersion',
    'catalogId',
    'surfaceId',
    'rootComponentId',
    'messages',
  ]);
  const messages = expectArray(record['messages'], `${path}/messages`).map((message, index) =>
    parseA2uiServerMessage(message, `${path}/messages/${index}`),
  );
  const createSurface = messages[0];
  const updateComponents = messages[1];
  if (
    messages.length !== 2 ||
    createSurface === undefined ||
    !('createSurface' in createSurface) ||
    updateComponents === undefined ||
    !('updateComponents' in updateComponents)
  ) {
    throw new ContractValidationError(
      path,
      'fixed Recipe requires createSurface then updateComponents',
    );
  }
  const catalogId = expectString(record['catalogId'], `${path}/catalogId`);
  const surfaceId = expectString(record['surfaceId'], `${path}/surfaceId`);
  if (
    createSurface.createSurface.catalogId !== catalogId ||
    createSurface.createSurface.surfaceId !== surfaceId ||
    updateComponents.updateComponents.surfaceId !== surfaceId
  ) {
    throw new ContractValidationError(path, 'fixed Recipe identities are inconsistent');
  }
  const rootComponentId = expectString(record['rootComponentId'], `${path}/rootComponentId`);
  validateComponentGraph(
    updateComponents.updateComponents.components,
    rootComponentId,
    new Set(['Button', 'Column', 'Text']),
  );
  return {
    ...parseFixtureHeader(record, path),
    wireVersion: expectLiteral(record['wireVersion'], 'v0.9', `${path}/wireVersion`),
    catalogId,
    surfaceId,
    rootComponentId,
    messages: [createSurface, updateComponents],
  };
}

/**
 * @deprecated Use {@link parseFixedFallbackFixturePayload}. The adapter intentionally performs the
 * exact same fail-closed parse; it does not translate a legacy Recipe into a generative candidate.
 */
export function parseFixedRecipeFixturePayload(
  value: unknown,
  path = '$',
): FixedRecipeFixturePayload {
  return parseFixedFallbackFixturePayload(value, path);
}

export function parseViewDataFixturePayload(value: unknown, path = '$'): ViewDataFixturePayload {
  const record = expectRecord(value, path, [
    'fixtureVersion',
    'fixtureId',
    'wireVersion',
    'catalogId',
    'surfaceId',
    'data',
    'message',
  ]);
  const message = parseA2uiServerMessage(record['message'], `${path}/message`);
  if (!('updateDataModel' in message)) {
    throw new ContractValidationError(`${path}/message`, 'expected updateDataModel');
  }
  const surfaceId = expectString(record['surfaceId'], `${path}/surfaceId`);
  const data = parseJsonObject(record['data'], `${path}/data`);
  if (
    message.updateDataModel.surfaceId !== surfaceId ||
    canonicalizeJson(message.updateDataModel.value) !== canonicalizeJson(data)
  ) {
    throw new ContractValidationError(path, 'ViewData and updateDataModel are inconsistent');
  }
  return {
    ...parseFixtureHeader(record, path),
    wireVersion: expectLiteral(record['wireVersion'], 'v0.9', `${path}/wireVersion`),
    catalogId: expectString(record['catalogId'], `${path}/catalogId`),
    surfaceId,
    data,
    message,
  };
}

export function parseExpectedActionFixturePayload(
  value: unknown,
  path = '$',
): ExpectedActionFixturePayload {
  const record = expectRecord(value, path, [
    'fixtureVersion',
    'fixtureId',
    'message',
    'mockIngressSidecar',
  ]);
  return {
    ...parseFixtureHeader(record, path),
    message: parseClientActionMessage(record['message'], `${path}/message`),
    mockIngressSidecar: parseMockActionIngressSidecar(
      record['mockIngressSidecar'],
      `${path}/mockIngressSidecar`,
    ),
  };
}

export function parseAgUiRunFixturePayload(value: unknown, path = '$'): AgUiRunFixturePayload {
  const record = expectRecord(value, path, ['fixtureVersion', 'fixtureId', 'events']);
  return {
    ...parseFixtureHeader(record, path),
    events: parseWireAgUiRun(record['events'], `${path}/events`),
  };
}

export function parseMockExecutionAuthorityPayload(
  value: unknown,
  path = '$',
): MockExecutionAuthorityPayload {
  const record = expectRecord(value, path, [
    'authorityVersion',
    'authorityId',
    'testClock',
    'allowedOrigins',
    'csrfTokenDigests',
    'authEpoch',
    'clientInstanceId',
    'currentCommit',
    'nonceLedger',
  ]);
  const currentCommit = expectRecord(record['currentCommit'], `${path}/currentCommit`, [
    'surfaceId',
    'surfaceEpoch',
    'surfaceRevision',
    'checkpointDigest',
    'agUiRunRef',
    'agUiRunPayloadDigest',
  ]);
  const nonceLedger = expectRecord(record['nonceLedger'], `${path}/nonceLedger`, [
    'accepted',
    'idempotencyKey',
  ]);
  const agUiRunIdentity: ArtifactIdentity = parseArtifactIdentity(
    {
      ref: currentCommit['agUiRunRef'],
      payloadDigest: currentCommit['agUiRunPayloadDigest'],
    },
    `${path}/currentCommit/agUiRun`,
  );
  return {
    authorityVersion: expectLiteral(record['authorityVersion'], '1', `${path}/authorityVersion`),
    authorityId: expectString(record['authorityId'], `${path}/authorityId`),
    testClock: expectIsoDateTime(record['testClock'], `${path}/testClock`),
    allowedOrigins: expectStringArray(record['allowedOrigins'], `${path}/allowedOrigins`),
    csrfTokenDigests: expectArray(record['csrfTokenDigests'], `${path}/csrfTokenDigests`).map(
      (digest, index) =>
        expectStringMatching(digest, `${path}/csrfTokenDigests/${index}`, digestPattern),
    ),
    authEpoch: expectSafeInteger(record['authEpoch'], `${path}/authEpoch`, 1),
    clientInstanceId: expectString(record['clientInstanceId'], `${path}/clientInstanceId`),
    currentCommit: {
      surfaceId: expectString(currentCommit['surfaceId'], `${path}/currentCommit/surfaceId`),
      surfaceEpoch: expectSafeInteger(
        currentCommit['surfaceEpoch'],
        `${path}/currentCommit/surfaceEpoch`,
        1,
      ),
      surfaceRevision: expectSafeInteger(
        currentCommit['surfaceRevision'],
        `${path}/currentCommit/surfaceRevision`,
        1,
      ),
      checkpointDigest: expectStringMatching(
        currentCommit['checkpointDigest'],
        `${path}/currentCommit/checkpointDigest`,
        digestPattern,
      ),
      agUiRunRef: agUiRunIdentity.ref,
      agUiRunPayloadDigest: agUiRunIdentity.payloadDigest,
    },
    nonceLedger: {
      accepted: expectStringArray(nonceLedger['accepted'], `${path}/nonceLedger/accepted`, true),
      idempotencyKey: expectLiteral(
        nonceLedger['idempotencyKey'],
        'actionNonce+requestDigest',
        `${path}/nonceLedger/idempotencyKey`,
      ),
    },
  };
}
