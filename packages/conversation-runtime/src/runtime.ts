import {
  ContractValidationError,
  digestJson,
  expectArray,
  expectIsoDateTime,
  expectLiteral,
  expectRecord,
  expectSafeInteger,
  expectString,
  parseJsonObject,
} from '@a2ui-mesh/contracts';

import { ConversationRuntimeError } from './errors.js';
import type {
  ActivityReference,
  AgentOutputEvidence,
  AdmitMessageResult,
  AdmitTextInput,
  AppendEventInput,
  AppendEventResult,
  AppendHistoryInput,
  AppendHistoryResult,
  ArtifactIdentity,
  CancelRunInput,
  CancelRunResult,
  CommitAgentOutputInput,
  CommitAgentOutputResult,
  CanonicalHistoryRecord,
  CanonicalHistoryRecordPayload,
  ConversationEvent,
  ConversationRunRecord,
  ConversationScope,
  ConversationSnapshot,
  ConversationSyncResult,
  DeliveredRunEvent,
  HistoryHead,
  HistoryMessageBody,
  NonEmptyHistoryHead,
  OpenConversationInput,
  OpenConversationResult,
  PublishEventInput,
  RunEventRecord,
  RunEventRecordPayload,
  SurfaceOwnerRecord,
  SyncConversationInput,
} from './types.js';

const ACTIVE_RUN_STATUSES = new Set(['active', 'cancel_requested']);
const TERMINAL_EVENT_TYPES = new Set(['RUN_ERROR', 'RUN_FINISHED']);

interface CancelRequestRecord {
  readonly requestId: string;
  readonly platformRunId: string;
  readonly clientInstanceId: string;
  readonly inputDigest: string;
}

interface Aggregate {
  readonly scope: ConversationScope;
  historyHead: HistoryHead;
  readonly historyRecords: CanonicalHistoryRecord[];
  readonly historySequenceByCursor: Map<string, number>;
  readonly messagesById: Map<string, CanonicalHistoryRecord>;
  readonly runs: Map<string, ConversationRunRecord>;
  readonly events: DeliveredRunEvent[];
  readonly surfaceOwners: Map<string, SurfaceOwnerRecord>;
  readonly cancelRequests: Map<string, CancelRequestRecord>;
  nextDeliverySequence: number;
}

function clone<Value>(value: Value): Value {
  return structuredClone(value);
}

function digestObject(value: unknown): Promise<string> {
  return digestJson(parseJsonObject(value));
}

function encodeId(value: string): string {
  return encodeURIComponent(value);
}

function historyRecordRef(scope: ConversationScope, sequence: number): string {
  return `urn:a2ui-mesh:conversation-history-record:${encodeId(scope.conversationId)}:${sequence}`;
}

function eventRecordRef(platformRunId: string, sequence: number): string {
  return `urn:a2ui-mesh:run-event-record:${encodeId(platformRunId)}:${sequence}`;
}

function scopeKey(scope: ConversationScope): string {
  return [
    scope.partition,
    scope.agentId,
    scope.threadId,
    scope.registrationId,
    scope.conversationId,
  ]
    .map((value) => `${value.length}:${value}`)
    .join('|');
}

function sameScope(left: ConversationScope, right: ConversationScope): boolean {
  return scopeKey(left) === scopeKey(right);
}

function requireScope(aggregate: Aggregate, scope: ConversationScope): void {
  if (!sameScope(aggregate.scope, scope)) {
    throw new ConversationRuntimeError(
      'CONVERSATION_SCOPE_MISMATCH',
      'the request does not match the opened ConversationScope',
    );
  }
}

function parseScope(value: unknown, path: string): ConversationScope {
  const record = expectRecord(value, path, [
    'partition',
    'agentId',
    'threadId',
    'registrationId',
    'conversationId',
  ]);
  return {
    partition: expectString(record.partition, `${path}/partition`),
    agentId: expectString(record.agentId, `${path}/agentId`),
    threadId: expectString(record.threadId, `${path}/threadId`),
    registrationId: expectString(record.registrationId, `${path}/registrationId`),
    conversationId: expectString(record.conversationId, `${path}/conversationId`),
  };
}

function parseArtifactIdentity(value: unknown, path: string): ArtifactIdentity {
  const record = expectRecord(value, path, ['ref', 'payloadDigest']);
  return {
    ref: expectString(record.ref, `${path}/ref`),
    payloadDigest: expectString(record.payloadDigest, `${path}/payloadDigest`),
  };
}

function parseAgentOutputEvidence(value: unknown, path: string): AgentOutputEvidence {
  const record = expectRecord(value, path, [
    'decisionOutcome',
    'modelInput',
    'modelEgressReceipt',
    'modelOutput',
    'modelResponseReceipt',
    'outputPolicyDecision',
    'publicContent',
    'toolEvidence',
  ]);
  const decisionOutcome = expectString(record.decisionOutcome, `${path}/decisionOutcome`);
  if (decisionOutcome !== 'allow' && decisionOutcome !== 'redact') {
    throw new ContractValidationError(`${path}/decisionOutcome`, 'expected allow or redact');
  }
  return {
    decisionOutcome,
    modelInput: parseArtifactIdentity(record.modelInput, `${path}/modelInput`),
    modelEgressReceipt: parseArtifactIdentity(
      record.modelEgressReceipt,
      `${path}/modelEgressReceipt`,
    ),
    modelOutput: parseArtifactIdentity(record.modelOutput, `${path}/modelOutput`),
    modelResponseReceipt: parseArtifactIdentity(
      record.modelResponseReceipt,
      `${path}/modelResponseReceipt`,
    ),
    outputPolicyDecision: parseArtifactIdentity(
      record.outputPolicyDecision,
      `${path}/outputPolicyDecision`,
    ),
    publicContent: parseArtifactIdentity(record.publicContent, `${path}/publicContent`),
    toolEvidence: expectArray(record.toolEvidence, `${path}/toolEvidence`).map((value, index) => {
      const entryPath = `${path}/toolEvidence/${index}`;
      const entry = expectRecord(value, entryPath, [
        'invocation',
        'readExecutionReceipt',
        'modelDataProjection',
      ]);
      return {
        invocation: parseArtifactIdentity(entry.invocation, `${entryPath}/invocation`),
        readExecutionReceipt: parseArtifactIdentity(
          entry.readExecutionReceipt,
          `${entryPath}/readExecutionReceipt`,
        ),
        modelDataProjection: parseArtifactIdentity(
          entry.modelDataProjection,
          `${entryPath}/modelDataProjection`,
        ),
      };
    }),
  };
}

function parseActivity(value: unknown, path: string): ActivityReference {
  const record = expectRecord(
    value,
    path,
    [
      'activityType',
      'messageId',
      'surfaceId',
      'surfaceEpoch',
      'surfaceRevision',
      'checkpointDigest',
      'publicationEvidence',
    ],
    [
      'activityType',
      'messageId',
      'surfaceId',
      'surfaceEpoch',
      'surfaceRevision',
      'checkpointDigest',
    ],
  );
  return {
    activityType: expectLiteral(record.activityType, 'a2ui-surface', `${path}/activityType`),
    messageId: expectString(record.messageId, `${path}/messageId`),
    surfaceId: expectString(record.surfaceId, `${path}/surfaceId`),
    surfaceEpoch: expectSafeInteger(record.surfaceEpoch, `${path}/surfaceEpoch`, 1),
    surfaceRevision: expectSafeInteger(record.surfaceRevision, `${path}/surfaceRevision`, 1),
    checkpointDigest: expectString(record.checkpointDigest, `${path}/checkpointDigest`),
    ...(Object.hasOwn(record, 'publicationEvidence')
      ? {
          publicationEvidence: parseArtifactIdentity(
            record.publicationEvidence,
            `${path}/publicationEvidence`,
          ),
        }
      : {}),
  };
}

function parseMessageBody(value: unknown, path: string): HistoryMessageBody {
  const discriminator = expectRecord(value, path, ['kind', 'text', 'activity'], ['kind']);
  const kind = expectString(discriminator.kind, `${path}/kind`);
  if (kind === 'text') {
    const record = expectRecord(value, path, ['kind', 'text']);
    return {
      kind: expectLiteral(record.kind, 'text', `${path}/kind`),
      text: expectString(record.text, `${path}/text`),
    };
  }
  if (kind === 'activity') {
    const record = expectRecord(value, path, ['kind', 'activity']);
    return {
      kind: expectLiteral(record.kind, 'activity', `${path}/kind`),
      activity: parseActivity(record.activity, `${path}/activity`),
    };
  }
  throw new ContractValidationError(`${path}/kind`, 'unsupported message body kind');
}

function parseEvent(value: unknown, path: string): ConversationEvent {
  const discriminator = expectRecord(
    value,
    path,
    [
      'type',
      'messageId',
      'role',
      'delta',
      'activity',
      'replace',
      'cumulative',
      'outcome',
      'errorCode',
    ],
    ['type'],
  );
  const type = expectString(discriminator.type, `${path}/type`);
  switch (type) {
    case 'RUN_STARTED': {
      const record = expectRecord(value, path, ['type']);
      return { type: expectLiteral(record.type, 'RUN_STARTED', `${path}/type`) };
    }
    case 'TEXT_MESSAGE_START': {
      const record = expectRecord(value, path, ['type', 'messageId', 'role']);
      return {
        type: expectLiteral(record.type, 'TEXT_MESSAGE_START', `${path}/type`),
        messageId: expectString(record.messageId, `${path}/messageId`),
        role: expectLiteral(record.role, 'assistant', `${path}/role`),
      };
    }
    case 'TEXT_MESSAGE_CONTENT': {
      const record = expectRecord(value, path, ['type', 'messageId', 'delta']);
      return {
        type: expectLiteral(record.type, 'TEXT_MESSAGE_CONTENT', `${path}/type`),
        messageId: expectString(record.messageId, `${path}/messageId`),
        delta: expectString(record.delta, `${path}/delta`),
      };
    }
    case 'TEXT_MESSAGE_END': {
      const record = expectRecord(value, path, ['type', 'messageId']);
      return {
        type: expectLiteral(record.type, 'TEXT_MESSAGE_END', `${path}/type`),
        messageId: expectString(record.messageId, `${path}/messageId`),
      };
    }
    case 'ACTIVITY_SNAPSHOT': {
      const record = expectRecord(value, path, ['type', 'activity', 'replace', 'cumulative']);
      return {
        type: expectLiteral(record.type, 'ACTIVITY_SNAPSHOT', `${path}/type`),
        activity: parseActivity(record.activity, `${path}/activity`),
        replace: expectLiteral(record.replace, true, `${path}/replace`),
        cumulative: expectLiteral(record.cumulative, true, `${path}/cumulative`),
      };
    }
    case 'RUN_FINISHED': {
      const record = expectRecord(value, path, ['type', 'outcome']);
      return {
        type: expectLiteral(record.type, 'RUN_FINISHED', `${path}/type`),
        outcome: expectLiteral(record.outcome, 'success', `${path}/outcome`),
      };
    }
    case 'RUN_ERROR': {
      const record = expectRecord(value, path, ['type', 'errorCode']);
      return {
        type: expectLiteral(record.type, 'RUN_ERROR', `${path}/type`),
        errorCode: expectString(record.errorCode, `${path}/errorCode`),
      };
    }
    default:
      throw new ContractValidationError(`${path}/type`, 'unsupported conversation event type');
  }
}

function parseOpenInput(value: unknown): OpenConversationInput {
  const record = expectRecord(value, '$', ['scope', 'now']);
  return {
    scope: parseScope(record.scope, '$/scope'),
    now: expectIsoDateTime(record.now, '$/now'),
  };
}

function parseAdmitInput(value: unknown): AdmitTextInput {
  const record = expectRecord(value, '$', [
    'scope',
    'clientInstanceId',
    'messageId',
    'baseHistoryCursor',
    'content',
    'platformRunId',
    'now',
  ]);
  return {
    scope: parseScope(record.scope, '$/scope'),
    clientInstanceId: expectString(record.clientInstanceId, '$/clientInstanceId'),
    messageId: expectString(record.messageId, '$/messageId'),
    baseHistoryCursor: expectString(record.baseHistoryCursor, '$/baseHistoryCursor'),
    content: expectString(record.content, '$/content'),
    platformRunId: expectString(record.platformRunId, '$/platformRunId'),
    now: expectIsoDateTime(record.now, '$/now'),
  };
}

function parseAppendHistoryInput(value: unknown): AppendHistoryInput {
  const record = expectRecord(
    value,
    '$',
    [
      'scope',
      'baseHistoryCursor',
      'messageId',
      'role',
      'body',
      'platformRunId',
      'now',
      'agentOutputEvidence',
    ],
    ['scope', 'baseHistoryCursor', 'messageId', 'role', 'body', 'platformRunId', 'now'],
  );
  const role = expectString(record.role, '$/role');
  if (role !== 'assistant' && role !== 'system' && role !== 'tool') {
    throw new ContractValidationError('$/role', 'expected assistant, system, or tool');
  }
  return {
    scope: parseScope(record.scope, '$/scope'),
    baseHistoryCursor: expectString(record.baseHistoryCursor, '$/baseHistoryCursor'),
    messageId: expectString(record.messageId, '$/messageId'),
    role,
    body: parseMessageBody(record.body, '$/body'),
    platformRunId: expectString(record.platformRunId, '$/platformRunId'),
    now: expectIsoDateTime(record.now, '$/now'),
    ...(Object.hasOwn(record, 'agentOutputEvidence')
      ? {
          agentOutputEvidence: parseAgentOutputEvidence(
            record.agentOutputEvidence,
            '$/agentOutputEvidence',
          ),
        }
      : {}),
  };
}

function parseAppendEventInput(value: unknown): AppendEventInput {
  const record = expectRecord(
    value,
    '$',
    ['scope', 'platformRunId', 'event', 'now', 'agentOutputEvidence'],
    ['scope', 'platformRunId', 'event', 'now'],
  );
  return {
    scope: parseScope(record.scope, '$/scope'),
    platformRunId: expectString(record.platformRunId, '$/platformRunId'),
    event: parseEvent(record.event, '$/event'),
    now: expectIsoDateTime(record.now, '$/now'),
    ...(Object.hasOwn(record, 'agentOutputEvidence')
      ? {
          agentOutputEvidence: parseAgentOutputEvidence(
            record.agentOutputEvidence,
            '$/agentOutputEvidence',
          ),
        }
      : {}),
  };
}

function parseCommitAgentOutputInput(value: unknown): CommitAgentOutputInput {
  const record = expectRecord(value, '$', [
    'scope',
    'baseHistoryCursor',
    'platformRunId',
    'assistantMessageId',
    'assistantText',
    'toolMessages',
    'evidence',
    'now',
  ]);
  return {
    scope: parseScope(record.scope, '$/scope'),
    baseHistoryCursor: expectString(record.baseHistoryCursor, '$/baseHistoryCursor'),
    platformRunId: expectString(record.platformRunId, '$/platformRunId'),
    assistantMessageId: expectString(record.assistantMessageId, '$/assistantMessageId'),
    assistantText: expectString(record.assistantText, '$/assistantText'),
    toolMessages: expectArray(record.toolMessages, '$/toolMessages').map((value, index) => {
      const item = expectRecord(value, `$/toolMessages/${index}`, ['messageId', 'text']);
      return {
        messageId: expectString(item.messageId, `$/toolMessages/${index}/messageId`),
        text: expectString(item.text, `$/toolMessages/${index}/text`),
      };
    }),
    evidence: parseAgentOutputEvidence(record.evidence, '$/evidence'),
    now: expectIsoDateTime(record.now, '$/now'),
  };
}

function parsePublishInput(value: unknown): PublishEventInput {
  const record = expectRecord(value, '$', ['scope', 'platformRunId', 'sequence', 'publishedAt']);
  return {
    scope: parseScope(record.scope, '$/scope'),
    platformRunId: expectString(record.platformRunId, '$/platformRunId'),
    sequence: expectSafeInteger(record.sequence, '$/sequence', 1),
    publishedAt: expectIsoDateTime(record.publishedAt, '$/publishedAt'),
  };
}

function parseCancelInput(value: unknown): CancelRunInput {
  const record = expectRecord(value, '$', [
    'scope',
    'clientInstanceId',
    'requestId',
    'targetRunId',
    'now',
  ]);
  return {
    scope: parseScope(record.scope, '$/scope'),
    clientInstanceId: expectString(record.clientInstanceId, '$/clientInstanceId'),
    requestId: expectString(record.requestId, '$/requestId'),
    targetRunId: expectString(record.targetRunId, '$/targetRunId'),
    now: expectIsoDateTime(record.now, '$/now'),
  };
}

function parseSyncInput(value: unknown): SyncConversationInput {
  const record = expectRecord(value, '$', [
    'scope',
    'clientInstanceId',
    'historyCursor',
    'lastSeenEventSequence',
  ]);
  return {
    scope: parseScope(record.scope, '$/scope'),
    clientInstanceId: expectString(record.clientInstanceId, '$/clientInstanceId'),
    historyCursor: expectString(record.historyCursor, '$/historyCursor'),
    lastSeenEventSequence: expectSafeInteger(
      record.lastSeenEventSequence,
      '$/lastSeenEventSequence',
    ),
  };
}

async function semanticMessageDigest(input: {
  readonly scope: ConversationScope;
  readonly messageId: string;
  readonly role: string;
  readonly body: HistoryMessageBody;
  readonly platformRunId?: string;
  readonly clientInstanceId?: string;
  readonly agentOutputEvidence?: AgentOutputEvidence;
}): Promise<string> {
  return digestObject(input);
}

async function emptyHead(scope: ConversationScope): Promise<HistoryHead> {
  const scopeDigest = await digestObject(scope);
  return {
    mode: 'empty',
    cursor: `history:${encodeId(scope.conversationId)}:0:${scopeDigest}`,
    generation: 0,
    headSequence: 0,
  };
}

function nonEmptyHead(record: CanonicalHistoryRecord): NonEmptyHistoryHead {
  return {
    mode: 'non_empty',
    cursor: `history:${encodeId(record.payload.scope.conversationId)}:${record.payload.sequence}:${record.payloadDigest}`,
    generation: record.payload.sequence,
    headSequence: record.payload.sequence,
    headRecordRef: record.ref,
    headRecordPayloadDigest: record.payloadDigest,
  };
}

function parseHistoryHead(value: unknown, path: string): HistoryHead {
  const base = expectRecord(
    value,
    path,
    ['mode', 'cursor', 'generation', 'headSequence', 'headRecordRef', 'headRecordPayloadDigest'],
    ['mode', 'cursor', 'generation', 'headSequence'],
  );
  const mode = expectString(base.mode, `${path}/mode`);
  if (mode === 'empty') {
    const record = expectRecord(value, path, ['mode', 'cursor', 'generation', 'headSequence']);
    return {
      mode: expectLiteral(record.mode, 'empty', `${path}/mode`),
      cursor: expectString(record.cursor, `${path}/cursor`),
      generation: expectLiteral(record.generation, 0, `${path}/generation`),
      headSequence: expectLiteral(record.headSequence, 0, `${path}/headSequence`),
    };
  }
  if (mode === 'non_empty') {
    const record = expectRecord(value, path, [
      'mode',
      'cursor',
      'generation',
      'headSequence',
      'headRecordRef',
      'headRecordPayloadDigest',
    ]);
    return {
      mode: expectLiteral(record.mode, 'non_empty', `${path}/mode`),
      cursor: expectString(record.cursor, `${path}/cursor`),
      generation: expectSafeInteger(record.generation, `${path}/generation`, 1),
      headSequence: expectSafeInteger(record.headSequence, `${path}/headSequence`, 1),
      headRecordRef: expectString(record.headRecordRef, `${path}/headRecordRef`),
      headRecordPayloadDigest: expectString(
        record.headRecordPayloadDigest,
        `${path}/headRecordPayloadDigest`,
      ),
    };
  }
  throw new ContractValidationError(`${path}/mode`, 'unsupported HistoryHead mode');
}

function parseHistoryRecord(value: unknown, path: string): CanonicalHistoryRecord {
  const envelope = expectRecord(value, path, ['ref', 'payloadDigest', 'payload']);
  const payloadRecord = expectRecord(
    envelope.payload,
    `${path}/payload`,
    [
      'scope',
      'sequence',
      'messageId',
      'role',
      'body',
      'semanticDigest',
      'platformRunId',
      'predecessorRecord',
      'committedAt',
      'agentOutputEvidence',
    ],
    ['scope', 'sequence', 'messageId', 'role', 'body', 'semanticDigest', 'committedAt'],
  );
  const role = expectString(payloadRecord.role, `${path}/payload/role`);
  if (!['assistant', 'system', 'tool', 'user'].includes(role)) {
    throw new ContractValidationError(`${path}/payload/role`, 'unsupported message role');
  }
  const payload: CanonicalHistoryRecordPayload = {
    scope: parseScope(payloadRecord.scope, `${path}/payload/scope`),
    sequence: expectSafeInteger(payloadRecord.sequence, `${path}/payload/sequence`, 1),
    messageId: expectString(payloadRecord.messageId, `${path}/payload/messageId`),
    role: role as CanonicalHistoryRecordPayload['role'],
    body: parseMessageBody(payloadRecord.body, `${path}/payload/body`),
    semanticDigest: expectString(payloadRecord.semanticDigest, `${path}/payload/semanticDigest`),
    ...(Object.hasOwn(payloadRecord, 'platformRunId')
      ? {
          platformRunId: expectString(payloadRecord.platformRunId, `${path}/payload/platformRunId`),
        }
      : {}),
    ...(Object.hasOwn(payloadRecord, 'predecessorRecord')
      ? {
          predecessorRecord: parseArtifactIdentity(
            payloadRecord.predecessorRecord,
            `${path}/payload/predecessorRecord`,
          ),
        }
      : {}),
    committedAt: expectIsoDateTime(payloadRecord.committedAt, `${path}/payload/committedAt`),
    ...(Object.hasOwn(payloadRecord, 'agentOutputEvidence')
      ? {
          agentOutputEvidence: parseAgentOutputEvidence(
            payloadRecord.agentOutputEvidence,
            `${path}/payload/agentOutputEvidence`,
          ),
        }
      : {}),
  };
  return {
    ref: expectString(envelope.ref, `${path}/ref`),
    payloadDigest: expectString(envelope.payloadDigest, `${path}/payloadDigest`),
    payload,
  };
}

function parseRunRecord(value: unknown, path: string): ConversationRunRecord {
  const record = expectRecord(
    value,
    path,
    [
      'scope',
      'platformRunId',
      'sourceMessageId',
      'inputDigest',
      'status',
      'nextEventSequence',
      'eventHead',
      'cancelRequestId',
      'terminalEventType',
      'admittedAt',
      'updatedAt',
    ],
    [
      'scope',
      'platformRunId',
      'sourceMessageId',
      'inputDigest',
      'status',
      'nextEventSequence',
      'admittedAt',
      'updatedAt',
    ],
  );
  const status = expectString(record.status, `${path}/status`);
  if (!['active', 'cancel_requested', 'cancelled', 'error', 'finished'].includes(status)) {
    throw new ContractValidationError(`${path}/status`, 'unsupported run status');
  }
  const terminal = Object.hasOwn(record, 'terminalEventType')
    ? expectString(record.terminalEventType, `${path}/terminalEventType`)
    : undefined;
  if (terminal !== undefined && terminal !== 'RUN_ERROR' && terminal !== 'RUN_FINISHED') {
    throw new ContractValidationError(`${path}/terminalEventType`, 'unsupported terminal event');
  }
  return {
    scope: parseScope(record.scope, `${path}/scope`),
    platformRunId: expectString(record.platformRunId, `${path}/platformRunId`),
    sourceMessageId: expectString(record.sourceMessageId, `${path}/sourceMessageId`),
    inputDigest: expectString(record.inputDigest, `${path}/inputDigest`),
    status: status as ConversationRunRecord['status'],
    nextEventSequence: expectSafeInteger(record.nextEventSequence, `${path}/nextEventSequence`, 1),
    ...(Object.hasOwn(record, 'eventHead')
      ? { eventHead: parseArtifactIdentity(record.eventHead, `${path}/eventHead`) }
      : {}),
    ...(Object.hasOwn(record, 'cancelRequestId')
      ? { cancelRequestId: expectString(record.cancelRequestId, `${path}/cancelRequestId`) }
      : {}),
    ...(terminal === undefined ? {} : { terminalEventType: terminal }),
    admittedAt: expectIsoDateTime(record.admittedAt, `${path}/admittedAt`),
    updatedAt: expectIsoDateTime(record.updatedAt, `${path}/updatedAt`),
  };
}

function parseDeliveredEvent(value: unknown, path: string): DeliveredRunEvent {
  const delivered = expectRecord(
    value,
    path,
    ['record', 'deliverySequence', 'publishedAt'],
    ['record', 'deliverySequence'],
  );
  const envelope = expectRecord(delivered.record, `${path}/record`, [
    'ref',
    'payloadDigest',
    'payload',
  ]);
  const payloadRecord = expectRecord(
    envelope.payload,
    `${path}/record/payload`,
    [
      'scope',
      'platformRunId',
      'sequence',
      'event',
      'predecessorRecord',
      'committedAt',
      'agentOutputEvidence',
    ],
    ['scope', 'platformRunId', 'sequence', 'event', 'committedAt'],
  );
  const payload: RunEventRecordPayload = {
    scope: parseScope(payloadRecord.scope, `${path}/record/payload/scope`),
    platformRunId: expectString(
      payloadRecord.platformRunId,
      `${path}/record/payload/platformRunId`,
    ),
    sequence: expectSafeInteger(payloadRecord.sequence, `${path}/record/payload/sequence`, 1),
    event: parseEvent(payloadRecord.event, `${path}/record/payload/event`),
    ...(Object.hasOwn(payloadRecord, 'predecessorRecord')
      ? {
          predecessorRecord: parseArtifactIdentity(
            payloadRecord.predecessorRecord,
            `${path}/record/payload/predecessorRecord`,
          ),
        }
      : {}),
    committedAt: expectIsoDateTime(payloadRecord.committedAt, `${path}/record/payload/committedAt`),
    ...(Object.hasOwn(payloadRecord, 'agentOutputEvidence')
      ? {
          agentOutputEvidence: parseAgentOutputEvidence(
            payloadRecord.agentOutputEvidence,
            `${path}/record/payload/agentOutputEvidence`,
          ),
        }
      : {}),
  };
  const record: RunEventRecord = {
    ref: expectString(envelope.ref, `${path}/record/ref`),
    payloadDigest: expectString(envelope.payloadDigest, `${path}/record/payloadDigest`),
    payload,
  };
  return {
    record,
    deliverySequence: expectSafeInteger(delivered.deliverySequence, `${path}/deliverySequence`, 1),
    ...(Object.hasOwn(delivered, 'publishedAt')
      ? { publishedAt: expectIsoDateTime(delivered.publishedAt, `${path}/publishedAt`) }
      : {}),
  };
}

function parseSurfaceOwner(value: unknown, path: string): SurfaceOwnerRecord {
  const record = expectRecord(
    value,
    path,
    [
      'activityType',
      'messageId',
      'surfaceId',
      'surfaceEpoch',
      'surfaceRevision',
      'checkpointDigest',
      'publicationEvidence',
      'conversationId',
    ],
    [
      'activityType',
      'messageId',
      'surfaceId',
      'surfaceEpoch',
      'surfaceRevision',
      'checkpointDigest',
      'conversationId',
    ],
  );
  return {
    ...parseActivity(
      {
        activityType: record.activityType,
        messageId: record.messageId,
        surfaceId: record.surfaceId,
        surfaceEpoch: record.surfaceEpoch,
        surfaceRevision: record.surfaceRevision,
        checkpointDigest: record.checkpointDigest,
        ...(Object.hasOwn(record, 'publicationEvidence')
          ? { publicationEvidence: record.publicationEvidence }
          : {}),
      },
      path,
    ),
    conversationId: expectString(record.conversationId, `${path}/conversationId`),
  };
}

function parseSnapshot(value: unknown): ConversationSnapshot {
  const record = expectRecord(value, '$', [
    'snapshotVersion',
    'scope',
    'historyHead',
    'historyRecords',
    'runs',
    'events',
    'surfaceOwners',
    'cancelRequests',
  ]);
  return {
    snapshotVersion: expectLiteral(record.snapshotVersion, '1', '$/snapshotVersion'),
    scope: parseScope(record.scope, '$/scope'),
    historyHead: parseHistoryHead(record.historyHead, '$/historyHead'),
    historyRecords: expectArray(record.historyRecords, '$/historyRecords').map((entry, index) =>
      parseHistoryRecord(entry, `$/historyRecords/${index}`),
    ),
    runs: expectArray(record.runs, '$/runs').map((entry, index) =>
      parseRunRecord(entry, `$/runs/${index}`),
    ),
    events: expectArray(record.events, '$/events').map((entry, index) =>
      parseDeliveredEvent(entry, `$/events/${index}`),
    ),
    surfaceOwners: expectArray(record.surfaceOwners, '$/surfaceOwners').map((entry, index) =>
      parseSurfaceOwner(entry, `$/surfaceOwners/${index}`),
    ),
    cancelRequests: expectArray(record.cancelRequests, '$/cancelRequests').map((entry, index) => {
      const item = expectRecord(entry, `$/cancelRequests/${index}`, [
        'requestId',
        'platformRunId',
        'clientInstanceId',
        'inputDigest',
      ]);
      return {
        requestId: expectString(item.requestId, `$/cancelRequests/${index}/requestId`),
        platformRunId: expectString(item.platformRunId, `$/cancelRequests/${index}/platformRunId`),
        clientInstanceId: expectString(
          item.clientInstanceId,
          `$/cancelRequests/${index}/clientInstanceId`,
        ),
        inputDigest: expectString(item.inputDigest, `$/cancelRequests/${index}/inputDigest`),
      };
    }),
  };
}

export class ConversationRuntime {
  readonly #aggregateByScope = new Map<string, Aggregate>();
  readonly #scopeKeyByConversationId = new Map<string, string>();
  readonly #scopeKeyBySurfaceId = new Map<string, string>();
  #mutationTail: Promise<void> = Promise.resolve();

  openConversation(inputValue: unknown): Promise<OpenConversationResult> {
    return this.#serialize(() => this.#openConversation(inputValue));
  }

  admitText(inputValue: unknown): Promise<AdmitMessageResult> {
    return this.#serialize(() => this.#admitText(inputValue));
  }

  appendHistory(inputValue: unknown): Promise<AppendHistoryResult> {
    return this.#serialize(() => this.#appendHistory(inputValue));
  }

  appendEvent(inputValue: unknown): Promise<AppendEventResult> {
    return this.#serialize(() => this.#appendEvent(inputValue));
  }

  commitAgentOutput(inputValue: unknown): Promise<CommitAgentOutputResult> {
    return this.#serialize(() => this.#commitAgentOutput(inputValue));
  }

  requestCancel(inputValue: unknown): Promise<CancelRunResult> {
    return this.#serialize(() => this.#requestCancel(inputValue));
  }

  async #openConversation(inputValue: unknown): Promise<OpenConversationResult> {
    const input = parseOpenInput(inputValue);
    const key = scopeKey(input.scope);
    const priorKey = this.#scopeKeyByConversationId.get(input.scope.conversationId);
    if (priorKey !== undefined && priorKey !== key) {
      throw new ConversationRuntimeError(
        'CONVERSATION_SCOPE_MISMATCH',
        'conversationId is already owned by a different complete ConversationScope',
      );
    }
    const existing = this.#aggregateByScope.get(key);
    if (existing !== undefined) {
      return {
        created: false,
        scope: clone(existing.scope),
        historyHead: clone(existing.historyHead),
      };
    }
    const aggregate: Aggregate = {
      scope: clone(input.scope),
      historyHead: await emptyHead(input.scope),
      historyRecords: [],
      historySequenceByCursor: new Map(),
      messagesById: new Map(),
      runs: new Map(),
      events: [],
      surfaceOwners: new Map(),
      cancelRequests: new Map(),
      nextDeliverySequence: 1,
    };
    aggregate.historySequenceByCursor.set(aggregate.historyHead.cursor, 0);
    this.#aggregateByScope.set(key, aggregate);
    this.#scopeKeyByConversationId.set(input.scope.conversationId, key);
    return {
      created: true,
      scope: clone(aggregate.scope),
      historyHead: clone(aggregate.historyHead),
    };
  }

  async #admitText(inputValue: unknown): Promise<AdmitMessageResult> {
    const input = parseAdmitInput(inputValue);
    const aggregate = this.#getAggregate(input.scope);
    const body: HistoryMessageBody = { kind: 'text', text: input.content };
    const semanticDigest = await semanticMessageDigest({
      scope: input.scope,
      messageId: input.messageId,
      role: 'user',
      body,
      platformRunId: input.platformRunId,
      clientInstanceId: input.clientInstanceId,
    });
    const existingMessage = aggregate.messagesById.get(input.messageId);
    if (existingMessage !== undefined) {
      if (existingMessage.payload.semanticDigest !== semanticDigest) {
        throw new ConversationRuntimeError(
          'MESSAGE_ID_DIGEST_CONFLICT',
          'messageId was already committed with different semantic content',
        );
      }
      const run = aggregate.runs.get(input.platformRunId);
      if (run?.sourceMessageId !== input.messageId) {
        throw new ConversationRuntimeError(
          'RUN_ID_CONFLICT',
          'duplicate message does not resolve to its original run',
        );
      }
      return {
        status: 'duplicate',
        message: clone(existingMessage),
        run: clone(run),
        historyHead: clone(this.#requireNonEmptyHead(aggregate)),
      };
    }
    if (input.baseHistoryCursor !== aggregate.historyHead.cursor) {
      throw new ConversationRuntimeError(
        'HISTORY_CURSOR_STALE',
        'text admission must compare-and-swap the current HistoryHead',
      );
    }
    const priorRun = aggregate.runs.get(input.platformRunId);
    if (priorRun !== undefined) {
      throw new ConversationRuntimeError('RUN_ID_CONFLICT', 'platformRunId is already in use');
    }
    const active = [...aggregate.runs.values()].find((run) => ACTIVE_RUN_STATUSES.has(run.status));
    if (active !== undefined) {
      throw new ConversationRuntimeError(
        'RUN_IN_PROGRESS',
        'the ConversationScope has an active run',
      );
    }

    // The message append and Run admission form one synchronous mutation boundary. There is no
    // await between these writes, so a rejected admission never leaves a committed user message.
    const message = await this.#makeHistoryRecord(aggregate, {
      messageId: input.messageId,
      role: 'user',
      body,
      semanticDigest,
      platformRunId: input.platformRunId,
      committedAt: input.now,
    });
    const run: ConversationRunRecord = {
      scope: clone(input.scope),
      platformRunId: input.platformRunId,
      sourceMessageId: input.messageId,
      inputDigest: semanticDigest,
      status: 'active',
      nextEventSequence: 1,
      admittedAt: input.now,
      updatedAt: input.now,
    };
    aggregate.historyRecords.push(message);
    aggregate.messagesById.set(input.messageId, message);
    aggregate.historyHead = nonEmptyHead(message);
    aggregate.historySequenceByCursor.set(aggregate.historyHead.cursor, message.payload.sequence);
    aggregate.runs.set(run.platformRunId, run);
    return {
      status: 'admitted',
      message: clone(message),
      run: clone(run),
      historyHead: clone(aggregate.historyHead),
    };
  }

  async #appendHistory(inputValue: unknown): Promise<AppendHistoryResult> {
    const input = parseAppendHistoryInput(inputValue);
    const aggregate = this.#getAggregate(input.scope);
    const semanticDigest = await semanticMessageDigest({
      scope: input.scope,
      messageId: input.messageId,
      role: input.role,
      body: input.body,
      platformRunId: input.platformRunId,
      ...(input.agentOutputEvidence === undefined
        ? {}
        : { agentOutputEvidence: input.agentOutputEvidence }),
    });
    const existing = aggregate.messagesById.get(input.messageId);
    if (existing !== undefined) {
      if (existing.payload.semanticDigest !== semanticDigest) {
        throw new ConversationRuntimeError(
          'MESSAGE_ID_DIGEST_CONFLICT',
          'messageId was already committed with different semantic content',
        );
      }
      return {
        status: 'duplicate',
        message: clone(existing),
        historyHead: clone(this.#requireNonEmptyHead(aggregate)),
      };
    }
    if (input.baseHistoryCursor !== aggregate.historyHead.cursor) {
      throw new ConversationRuntimeError(
        'HISTORY_CURSOR_STALE',
        'history append must compare-and-swap the current HistoryHead',
      );
    }
    const run = this.#getRun(aggregate, input.platformRunId);
    if (!ACTIVE_RUN_STATUSES.has(run.status)) {
      throw new ConversationRuntimeError(
        'RUN_ALREADY_TERMINAL',
        'history cannot be appended after the run terminal event',
      );
    }
    if (input.body.kind === 'activity') this.#claimSurface(aggregate, input.body.activity);
    const message = await this.#makeHistoryRecord(aggregate, {
      messageId: input.messageId,
      role: input.role,
      body: clone(input.body),
      semanticDigest,
      platformRunId: input.platformRunId,
      committedAt: input.now,
      ...(input.agentOutputEvidence === undefined
        ? {}
        : { agentOutputEvidence: clone(input.agentOutputEvidence) }),
      ...(input.agentOutputEvidence === undefined
        ? {}
        : { agentOutputEvidence: clone(input.agentOutputEvidence) }),
    });
    aggregate.historyRecords.push(message);
    aggregate.messagesById.set(message.payload.messageId, message);
    aggregate.historyHead = nonEmptyHead(message);
    aggregate.historySequenceByCursor.set(aggregate.historyHead.cursor, message.payload.sequence);
    return {
      status: 'committed',
      message: clone(message),
      historyHead: clone(aggregate.historyHead),
    };
  }

  async #commitAgentOutput(inputValue: unknown): Promise<CommitAgentOutputResult> {
    const input = parseCommitAgentOutputInput(inputValue);
    const aggregate = this.#getAggregate(input.scope);
    const existingAssistant = aggregate.messagesById.get(input.assistantMessageId);
    if (existingAssistant !== undefined) {
      const expectedDigest = await semanticMessageDigest({
        scope: input.scope,
        messageId: input.assistantMessageId,
        role: 'assistant',
        body: { kind: 'text', text: input.assistantText },
        platformRunId: input.platformRunId,
        agentOutputEvidence: input.evidence,
      });
      const run = this.#getRun(aggregate, input.platformRunId);
      if (
        existingAssistant.payload.semanticDigest !== expectedDigest ||
        ACTIVE_RUN_STATUSES.has(run.status)
      ) {
        throw new ConversationRuntimeError(
          'MESSAGE_ID_DIGEST_CONFLICT',
          'Agent output replay conflicts with committed history or an unsealed run',
        );
      }
      const messageIds = new Set([
        ...input.toolMessages.map(({ messageId }) => messageId),
        input.assistantMessageId,
      ]);
      const messages = aggregate.historyRecords.filter((record) =>
        messageIds.has(record.payload.messageId),
      );
      if (messages.length !== messageIds.size) {
        throw new ConversationRuntimeError(
          'MESSAGE_ID_DIGEST_CONFLICT',
          'Agent output replay is missing committed Tool history',
        );
      }
      return {
        status: 'duplicate',
        historyHead: clone(this.#requireNonEmptyHead(aggregate)),
        messages: clone(messages),
        events: clone(
          aggregate.events.filter(
            (entry) => entry.record.payload.platformRunId === input.platformRunId,
          ),
        ),
        run: clone(run),
      };
    }
    if (input.baseHistoryCursor !== aggregate.historyHead.cursor) {
      throw new ConversationRuntimeError(
        'HISTORY_CURSOR_STALE',
        'Agent output commit must compare-and-swap the current HistoryHead',
      );
    }

    // All fallible parsing, hashing and ordering work happens against a staged
    // copy. The live aggregate is swapped only after history and the unique Run
    // terminal form one valid snapshot, so a crash/failure cannot expose half a
    // model response. Publication happens later from undelivered event records.
    const staged = await ConversationRuntime.restoreSnapshot(this.exportSnapshot(input.scope));
    let cursor = input.baseHistoryCursor;
    const messages: CanonicalHistoryRecord[] = [];
    for (const toolMessage of input.toolMessages) {
      const appended = await staged.appendHistory({
        scope: input.scope,
        baseHistoryCursor: cursor,
        messageId: toolMessage.messageId,
        role: 'tool',
        body: { kind: 'text', text: toolMessage.text },
        platformRunId: input.platformRunId,
        now: input.now,
        agentOutputEvidence: input.evidence,
      });
      messages.push(appended.message);
      cursor = appended.historyHead.cursor;
    }
    const assistant = await staged.appendHistory({
      scope: input.scope,
      baseHistoryCursor: cursor,
      messageId: input.assistantMessageId,
      role: 'assistant',
      body: { kind: 'text', text: input.assistantText },
      platformRunId: input.platformRunId,
      now: input.now,
      agentOutputEvidence: input.evidence,
    });
    messages.push(assistant.message);

    const events: DeliveredRunEvent[] = [];
    for (const event of [
      { type: 'TEXT_MESSAGE_START', messageId: input.assistantMessageId, role: 'assistant' },
      {
        type: 'TEXT_MESSAGE_CONTENT',
        messageId: input.assistantMessageId,
        delta: input.assistantText,
      },
      { type: 'TEXT_MESSAGE_END', messageId: input.assistantMessageId },
      { type: 'RUN_FINISHED', outcome: 'success' },
    ] satisfies ConversationEvent[]) {
      const appended = await staged.appendEvent({
        scope: input.scope,
        platformRunId: input.platformRunId,
        event,
        now: input.now,
        agentOutputEvidence: input.evidence,
      });
      events.push(appended.event);
    }
    const stagedAggregate = staged.#getAggregate(input.scope);
    const key = scopeKey(input.scope);
    this.#aggregateByScope.set(key, stagedAggregate);
    return {
      status: 'committed',
      historyHead: clone(staged.#requireNonEmptyHead(stagedAggregate)),
      messages: clone(messages),
      events: clone(events),
      run: clone(this.#getRun(stagedAggregate, input.platformRunId)),
    };
  }

  async #appendEvent(inputValue: unknown): Promise<AppendEventResult> {
    const input = parseAppendEventInput(inputValue);
    const aggregate = this.#getAggregate(input.scope);
    const run = this.#getRun(aggregate, input.platformRunId);
    if (!ACTIVE_RUN_STATUSES.has(run.status)) {
      throw new ConversationRuntimeError(
        'EVENT_AFTER_TERMINAL',
        'a sealed run does not accept more events',
      );
    }
    const priorEvents = aggregate.events.filter(
      (entry) => entry.record.payload.platformRunId === input.platformRunId,
    );
    if (run.nextEventSequence === 1 && input.event.type !== 'RUN_STARTED') {
      throw new ConversationRuntimeError(
        'RUN_START_REQUIRED',
        'the first event must be RUN_STARTED',
      );
    }
    if (run.nextEventSequence > 1 && input.event.type === 'RUN_STARTED') {
      throw new ConversationRuntimeError('RUN_ALREADY_STARTED', 'RUN_STARTED may occur only once');
    }
    if (input.event.type !== 'RUN_STARTED' && priorEvents.length === 0) {
      throw new ConversationRuntimeError(
        'RUN_START_REQUIRED',
        'RUN_STARTED has not been persisted',
      );
    }
    if (input.event.type === 'ACTIVITY_SNAPSHOT') {
      this.#claimSurface(aggregate, input.event.activity);
    }
    this.#validateTextEventOrder(priorEvents, input.event);

    const sequence = run.nextEventSequence;
    const predecessorRecord = run.eventHead;
    const payload: RunEventRecordPayload = {
      scope: clone(input.scope),
      platformRunId: input.platformRunId,
      sequence,
      event: clone(input.event),
      ...(predecessorRecord === undefined ? {} : { predecessorRecord: clone(predecessorRecord) }),
      committedAt: input.now,
      ...(input.agentOutputEvidence === undefined
        ? {}
        : { agentOutputEvidence: clone(input.agentOutputEvidence) }),
    };
    const record: RunEventRecord = {
      ref: eventRecordRef(input.platformRunId, sequence),
      payloadDigest: await digestObject(payload),
      payload,
    };
    const delivered: DeliveredRunEvent = {
      record,
      deliverySequence: aggregate.nextDeliverySequence,
    };
    aggregate.nextDeliverySequence += 1;
    aggregate.events.push(delivered);
    const terminal = TERMINAL_EVENT_TYPES.has(input.event.type);
    const status: ConversationRunRecord['status'] =
      input.event.type === 'RUN_ERROR'
        ? 'error'
        : input.event.type === 'RUN_FINISHED'
          ? run.status === 'cancel_requested'
            ? 'cancelled'
            : 'finished'
          : run.status;
    const updatedRun: ConversationRunRecord = {
      ...run,
      status,
      nextEventSequence: sequence + 1,
      eventHead: { ref: record.ref, payloadDigest: record.payloadDigest },
      ...(terminal ? { terminalEventType: input.event.type as 'RUN_ERROR' | 'RUN_FINISHED' } : {}),
      updatedAt: input.now,
    };
    aggregate.runs.set(input.platformRunId, updatedRun);
    return { status: 'committed', event: clone(delivered), run: clone(updatedRun) };
  }

  markEventPublished(inputValue: unknown): DeliveredRunEvent {
    const input = parsePublishInput(inputValue);
    const aggregate = this.#getAggregate(input.scope);
    const index = aggregate.events.findIndex(
      (entry) =>
        entry.record.payload.platformRunId === input.platformRunId &&
        entry.record.payload.sequence === input.sequence,
    );
    if (index < 0) {
      throw new ConversationRuntimeError('RUN_NOT_FOUND', 'persisted run event was not found');
    }
    const existing = aggregate.events[index];
    if (existing === undefined) {
      throw new ConversationRuntimeError('RUN_NOT_FOUND', 'persisted run event was not found');
    }
    if (existing.publishedAt !== undefined) return clone(existing);
    const published = { ...existing, publishedAt: input.publishedAt };
    aggregate.events[index] = published;
    return clone(published);
  }

  async #requestCancel(inputValue: unknown): Promise<CancelRunResult> {
    const input = parseCancelInput(inputValue);
    const aggregate = this.#getAggregate(input.scope);
    const inputDigest = await digestObject({
      scope: input.scope,
      clientInstanceId: input.clientInstanceId,
      requestId: input.requestId,
      targetRunId: input.targetRunId,
    });
    const prior = aggregate.cancelRequests.get(input.requestId);
    if (prior !== undefined) {
      if (prior.inputDigest !== inputDigest) {
        throw new ConversationRuntimeError(
          'CANCEL_REQUEST_CONFLICT',
          'requestId was already used for another cancellation request',
        );
      }
      return { status: 'duplicate', run: clone(this.#getRun(aggregate, input.targetRunId)) };
    }
    const run = this.#getRun(aggregate, input.targetRunId);
    if (!ACTIVE_RUN_STATUSES.has(run.status)) {
      throw new ConversationRuntimeError(
        'RUN_ALREADY_TERMINAL',
        'the target run is already terminal',
      );
    }
    const updated: ConversationRunRecord = {
      ...run,
      status: 'cancel_requested',
      cancelRequestId: input.requestId,
      updatedAt: input.now,
    };
    aggregate.cancelRequests.set(input.requestId, {
      requestId: input.requestId,
      platformRunId: input.targetRunId,
      clientInstanceId: input.clientInstanceId,
      inputDigest,
    });
    aggregate.runs.set(input.targetRunId, updated);
    return {
      status: run.status === 'cancel_requested' ? 'duplicate' : 'accepted',
      run: clone(updated),
    };
  }

  sync(inputValue: unknown): ConversationSyncResult {
    const input = parseSyncInput(inputValue);
    const aggregate = this.#getAggregate(input.scope);
    const historySequence = aggregate.historySequenceByCursor.get(input.historyCursor);
    if (historySequence === undefined) {
      throw new ConversationRuntimeError(
        'HISTORY_CURSOR_UNKNOWN',
        'history cursor does not belong to this ConversationScope',
      );
    }
    const activeRun = [...aggregate.runs.values()].find((run) =>
      ACTIVE_RUN_STATUSES.has(run.status),
    );
    return {
      scope: clone(aggregate.scope),
      historyHead: clone(aggregate.historyHead),
      messages: clone(
        aggregate.historyRecords.filter((record) => record.payload.sequence > historySequence),
      ),
      publishedEvents: clone(
        aggregate.events.filter(
          (entry) =>
            entry.publishedAt !== undefined && entry.deliverySequence > input.lastSeenEventSequence,
        ),
      ),
      activeSurfaces: clone([...aggregate.surfaceOwners.values()]),
      ...(activeRun === undefined ? {} : { activeRun: clone(activeRun) }),
    };
  }

  listUndeliveredEvents(scopeValue: unknown): readonly DeliveredRunEvent[] {
    const scope = parseScope(scopeValue, '$');
    const aggregate = this.#getAggregate(scope);
    return clone(aggregate.events.filter((event) => event.publishedAt === undefined));
  }

  exportSnapshot(scopeValue: unknown): ConversationSnapshot {
    const scope = parseScope(scopeValue, '$');
    const aggregate = this.#getAggregate(scope);
    return clone({
      snapshotVersion: '1',
      scope: aggregate.scope,
      historyHead: aggregate.historyHead,
      historyRecords: aggregate.historyRecords,
      runs: [...aggregate.runs.values()],
      events: aggregate.events,
      surfaceOwners: [...aggregate.surfaceOwners.values()],
      cancelRequests: [...aggregate.cancelRequests.values()],
    });
  }

  static async restoreSnapshot(snapshotValue: unknown): Promise<ConversationRuntime> {
    const snapshot = parseSnapshot(snapshotValue);
    const runtime = new ConversationRuntime();
    const aggregate = await runtime.#validateAndBuildSnapshot(snapshot);
    const key = scopeKey(snapshot.scope);
    runtime.#aggregateByScope.set(key, aggregate);
    runtime.#scopeKeyByConversationId.set(snapshot.scope.conversationId, key);
    return runtime;
  }

  async #serialize<Result>(operation: () => Promise<Result>): Promise<Result> {
    const preceding = this.#mutationTail;
    let release: (() => void) | undefined;
    this.#mutationTail = new Promise<void>((resolve) => {
      release = resolve;
    });
    await preceding;
    try {
      return await operation();
    } finally {
      release?.();
    }
  }

  #getAggregate(scope: ConversationScope): Aggregate {
    const aggregate = this.#aggregateByScope.get(scopeKey(scope));
    if (aggregate === undefined) {
      const other = this.#scopeKeyByConversationId.get(scope.conversationId);
      if (other !== undefined) {
        throw new ConversationRuntimeError(
          'CONVERSATION_SCOPE_MISMATCH',
          'conversationId belongs to another complete ConversationScope',
        );
      }
      throw new ConversationRuntimeError('CONVERSATION_NOT_FOUND', 'conversation was not opened');
    }
    requireScope(aggregate, scope);
    return aggregate;
  }

  #getRun(aggregate: Aggregate, platformRunId: string): ConversationRunRecord {
    const run = aggregate.runs.get(platformRunId);
    if (run === undefined)
      throw new ConversationRuntimeError('RUN_NOT_FOUND', 'run was not admitted');
    return run;
  }

  #requireNonEmptyHead(aggregate: Aggregate): NonEmptyHistoryHead {
    if (aggregate.historyHead.mode !== 'non_empty') {
      throw new ConversationRuntimeError('SNAPSHOT_INVALID', 'history unexpectedly has no records');
    }
    return aggregate.historyHead;
  }

  async #makeHistoryRecord(
    aggregate: Aggregate,
    input: Omit<CanonicalHistoryRecordPayload, 'scope' | 'sequence' | 'predecessorRecord'>,
  ): Promise<CanonicalHistoryRecord> {
    const sequence = aggregate.historyRecords.length + 1;
    const predecessor = aggregate.historyRecords.at(-1);
    const payload: CanonicalHistoryRecordPayload = {
      scope: clone(aggregate.scope),
      sequence,
      messageId: input.messageId,
      role: input.role,
      body: clone(input.body),
      semanticDigest: input.semanticDigest,
      ...(input.platformRunId === undefined ? {} : { platformRunId: input.platformRunId }),
      ...(input.agentOutputEvidence === undefined
        ? {}
        : { agentOutputEvidence: clone(input.agentOutputEvidence) }),
      ...(predecessor === undefined
        ? {}
        : {
            predecessorRecord: { ref: predecessor.ref, payloadDigest: predecessor.payloadDigest },
          }),
      committedAt: input.committedAt,
    };
    return {
      ref: historyRecordRef(aggregate.scope, sequence),
      payloadDigest: await digestObject(payload),
      payload,
    };
  }

  #claimSurface(aggregate: Aggregate, activity: ActivityReference): void {
    const currentScopeKey = scopeKey(aggregate.scope);
    const owningScopeKey = this.#scopeKeyBySurfaceId.get(activity.surfaceId);
    if (owningScopeKey !== undefined && owningScopeKey !== currentScopeKey) {
      throw new ConversationRuntimeError(
        'SURFACE_CONVERSATION_SCOPE_MISMATCH',
        'surfaceId is already owned by another complete ConversationScope',
      );
    }
    const existing = aggregate.surfaceOwners.get(activity.surfaceId);
    if (existing !== undefined && existing.conversationId !== aggregate.scope.conversationId) {
      throw new ConversationRuntimeError(
        'SURFACE_CONVERSATION_SCOPE_MISMATCH',
        'surfaceId is already owned by another conversation',
      );
    }
    aggregate.surfaceOwners.set(activity.surfaceId, {
      ...clone(activity),
      conversationId: aggregate.scope.conversationId,
    });
    this.#scopeKeyBySurfaceId.set(activity.surfaceId, currentScopeKey);
  }

  #validateTextEventOrder(
    priorEvents: readonly DeliveredRunEvent[],
    event: ConversationEvent,
  ): void {
    const open = new Set<string>();
    for (const prior of priorEvents) {
      const priorEvent = prior.record.payload.event;
      if (priorEvent.type === 'TEXT_MESSAGE_START') open.add(priorEvent.messageId);
      if (priorEvent.type === 'TEXT_MESSAGE_END') open.delete(priorEvent.messageId);
    }
    if (event.type === 'TEXT_MESSAGE_START' && open.has(event.messageId)) {
      throw new ConversationRuntimeError('EVENT_SEQUENCE_INVALID', 'text message already started');
    }
    if (
      (event.type === 'TEXT_MESSAGE_CONTENT' || event.type === 'TEXT_MESSAGE_END') &&
      !open.has(event.messageId)
    ) {
      throw new ConversationRuntimeError(
        'EVENT_SEQUENCE_INVALID',
        'text content/end requires a matching open text message',
      );
    }
    if (TERMINAL_EVENT_TYPES.has(event.type) && open.size > 0) {
      throw new ConversationRuntimeError(
        'EVENT_SEQUENCE_INVALID',
        'all text messages must end before the run terminal event',
      );
    }
  }

  async #validateAndBuildSnapshot(snapshot: ConversationSnapshot): Promise<Aggregate> {
    const invalid = (message: string): never => {
      throw new ConversationRuntimeError('SNAPSHOT_INVALID', message);
    };
    const expectedEmptyHead = await emptyHead(snapshot.scope);
    const historySequenceByCursor = new Map<string, number>([[expectedEmptyHead.cursor, 0]]);
    const messagesById = new Map<string, CanonicalHistoryRecord>();
    let predecessor: CanonicalHistoryRecord | undefined;
    for (const [index, record] of snapshot.historyRecords.entries()) {
      if (!sameScope(record.payload.scope, snapshot.scope))
        invalid('history record scope mismatch');
      if (record.payload.sequence !== index + 1) invalid('history record sequence gap');
      if (record.ref !== historyRecordRef(snapshot.scope, index + 1))
        invalid('history record ref mismatch');
      if ((await digestObject(record.payload)) !== record.payloadDigest)
        invalid('history digest mismatch');
      if (record.payload.role !== 'user') {
        const expectedSemantic = await semanticMessageDigest({
          scope: record.payload.scope,
          messageId: record.payload.messageId,
          role: record.payload.role,
          body: record.payload.body,
          ...(record.payload.platformRunId === undefined
            ? {}
            : { platformRunId: record.payload.platformRunId }),
          ...(record.payload.agentOutputEvidence === undefined
            ? {}
            : { agentOutputEvidence: record.payload.agentOutputEvidence }),
        });
        if (expectedSemantic !== record.payload.semanticDigest) {
          invalid('history semantic digest mismatch');
        }
      }
      if (predecessor === undefined) {
        if (record.payload.predecessorRecord !== undefined)
          invalid('genesis record has predecessor');
      } else if (
        record.payload.predecessorRecord?.ref !== predecessor.ref ||
        record.payload.predecessorRecord.payloadDigest !== predecessor.payloadDigest
      ) {
        invalid('history predecessor mismatch');
      }
      if (messagesById.has(record.payload.messageId)) invalid('duplicate messageId in snapshot');
      messagesById.set(record.payload.messageId, record);
      const head = nonEmptyHead(record);
      historySequenceByCursor.set(head.cursor, record.payload.sequence);
      predecessor = record;
    }
    const expectedHead = predecessor === undefined ? expectedEmptyHead : nonEmptyHead(predecessor);
    if (JSON.stringify(expectedHead) !== JSON.stringify(snapshot.historyHead)) {
      invalid('HistoryHead does not point to the committed history chain');
    }

    const runs = new Map<string, ConversationRunRecord>();
    for (const run of snapshot.runs) {
      if (!sameScope(run.scope, snapshot.scope)) invalid('run scope mismatch');
      if (runs.has(run.platformRunId)) invalid('duplicate platformRunId');
      if (!messagesById.has(run.sourceMessageId)) invalid('run source message is missing');
      runs.set(run.platformRunId, run);
    }
    const events: DeliveredRunEvent[] = [];
    const lastEventByRun = new Map<string, RunEventRecord>();
    const terminalByRun = new Map<string, ConversationEvent['type']>();
    let priorDeliverySequence = 0;
    for (const delivered of snapshot.events) {
      const record = delivered.record;
      if (!sameScope(record.payload.scope, snapshot.scope)) invalid('event scope mismatch');
      const run = runs.get(record.payload.platformRunId);
      if (run === undefined) invalid('event run is missing');
      const prior = lastEventByRun.get(record.payload.platformRunId);
      const expectedSequence = prior === undefined ? 1 : prior.payload.sequence + 1;
      if (record.payload.sequence !== expectedSequence) invalid('event sequence gap');
      if (record.ref !== eventRecordRef(record.payload.platformRunId, expectedSequence)) {
        invalid('event record ref mismatch');
      }
      if ((await digestObject(record.payload)) !== record.payloadDigest)
        invalid('event digest mismatch');
      if (prior === undefined) {
        if (record.payload.event.type !== 'RUN_STARTED') invalid('event chain lacks RUN_STARTED');
        if (record.payload.predecessorRecord !== undefined) invalid('first event has predecessor');
      } else if (
        record.payload.predecessorRecord?.ref !== prior.ref ||
        record.payload.predecessorRecord.payloadDigest !== prior.payloadDigest
      ) {
        invalid('event predecessor mismatch');
      }
      if (terminalByRun.has(record.payload.platformRunId)) invalid('event exists after terminal');
      if (TERMINAL_EVENT_TYPES.has(record.payload.event.type)) {
        terminalByRun.set(record.payload.platformRunId, record.payload.event.type);
      }
      if (delivered.deliverySequence <= priorDeliverySequence)
        invalid('delivery sequence is not monotonic');
      priorDeliverySequence = delivered.deliverySequence;
      lastEventByRun.set(record.payload.platformRunId, record);
      events.push(delivered);
    }
    for (const run of runs.values()) {
      const last = lastEventByRun.get(run.platformRunId);
      if (run.nextEventSequence !== (last?.payload.sequence ?? 0) + 1) {
        invalid('run nextEventSequence mismatch');
      }
      if (
        (last === undefined && run.eventHead !== undefined) ||
        (last !== undefined &&
          (run.eventHead?.ref !== last.ref || run.eventHead.payloadDigest !== last.payloadDigest))
      ) {
        invalid('run eventHead mismatch');
      }
      const terminal = terminalByRun.get(run.platformRunId);
      if (terminal !== run.terminalEventType) invalid('run terminal evidence mismatch');
      if (terminal === undefined && !ACTIVE_RUN_STATUSES.has(run.status)) {
        invalid('unterminated run has terminal status');
      }
      if (terminal !== undefined && ACTIVE_RUN_STATUSES.has(run.status)) {
        invalid('terminated run remains active');
      }
    }
    const surfaceOwners = new Map<string, SurfaceOwnerRecord>();
    for (const owner of snapshot.surfaceOwners) {
      if (owner.conversationId !== snapshot.scope.conversationId) invalid('surface owner mismatch');
      if (surfaceOwners.has(owner.surfaceId)) invalid('duplicate surface owner');
      surfaceOwners.set(owner.surfaceId, owner);
      this.#scopeKeyBySurfaceId.set(owner.surfaceId, scopeKey(snapshot.scope));
    }
    const cancelRequests = new Map<string, CancelRequestRecord>();
    for (const request of snapshot.cancelRequests) {
      if (cancelRequests.has(request.requestId)) invalid('duplicate cancel request');
      if (!runs.has(request.platformRunId)) invalid('cancel request run is missing');
      cancelRequests.set(request.requestId, request);
    }
    return {
      scope: clone(snapshot.scope),
      historyHead: clone(snapshot.historyHead),
      historyRecords: clone([...snapshot.historyRecords]),
      historySequenceByCursor,
      messagesById,
      runs,
      events: clone(events),
      surfaceOwners,
      cancelRequests,
      nextDeliverySequence: priorDeliverySequence + 1,
    };
  }
}
