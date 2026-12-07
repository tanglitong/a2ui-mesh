import { parseA2uiOperations, type A2uiServerMessage } from './a2ui.js';
import {
  ContractValidationError,
  expectArray,
  expectLiteral,
  expectRecord,
  expectString,
  optionalString,
} from './validation.js';

export interface RunStartedEvent {
  type: 'RUN_STARTED';
  threadId: string;
  runId: string;
}

export interface A2uiActivitySnapshotEvent {
  type: 'ACTIVITY_SNAPSHOT';
  messageId: string;
  activityType: 'a2ui-surface';
  content: { a2ui_operations: A2uiServerMessage[] };
  replace: true;
}

export interface RunFinishedEvent {
  type: 'RUN_FINISHED';
  threadId: string;
  runId: string;
  outcome: { type: 'success' };
}

export interface RunErrorEvent {
  type: 'RUN_ERROR';
  message: string;
  code?: string;
}

export type WireAgUiEvent =
  A2uiActivitySnapshotEvent | RunErrorEvent | RunFinishedEvent | RunStartedEvent;

export function parseWireAgUiEvent(value: unknown, path = '$'): WireAgUiEvent {
  const base = expectRecord(
    value,
    path,
    [
      'type',
      'threadId',
      'runId',
      'messageId',
      'activityType',
      'content',
      'replace',
      'outcome',
      'message',
      'code',
    ],
    ['type'],
  );
  const type = expectString(base['type'], `${path}/type`);
  if (type === 'RUN_STARTED') {
    const record = expectRecord(value, path, ['type', 'threadId', 'runId']);
    return {
      type,
      threadId: expectString(record['threadId'], `${path}/threadId`),
      runId: expectString(record['runId'], `${path}/runId`),
    };
  }
  if (type === 'ACTIVITY_SNAPSHOT') {
    const record = expectRecord(value, path, [
      'type',
      'messageId',
      'activityType',
      'content',
      'replace',
    ]);
    const content = expectRecord(record['content'], `${path}/content`, ['a2ui_operations']);
    return {
      type,
      messageId: expectString(record['messageId'], `${path}/messageId`),
      activityType: expectLiteral(record['activityType'], 'a2ui-surface', `${path}/activityType`),
      content: {
        a2ui_operations: parseA2uiOperations(
          content['a2ui_operations'],
          `${path}/content/a2ui_operations`,
        ),
      },
      replace: expectLiteral(record['replace'], true, `${path}/replace`),
    };
  }
  if (type === 'RUN_ERROR') {
    const record = expectRecord(value, path, ['type', 'message', 'code'], ['type', 'message']);
    const code = optionalString(record, 'code', path);
    const parsed: RunErrorEvent = {
      type,
      message: expectString(record['message'], `${path}/message`),
    };
    return code === undefined ? parsed : { ...parsed, code };
  }
  const record = expectRecord(value, path, ['type', 'threadId', 'runId', 'outcome']);
  expectLiteral(type, 'RUN_FINISHED', `${path}/type`);
  const outcome = expectRecord(record['outcome'], `${path}/outcome`, ['type']);
  return {
    type: 'RUN_FINISHED',
    threadId: expectString(record['threadId'], `${path}/threadId`),
    runId: expectString(record['runId'], `${path}/runId`),
    outcome: { type: expectLiteral(outcome['type'], 'success', `${path}/outcome/type`) },
  };
}

export function parseWireAgUiRun(value: unknown, path = '$'): WireAgUiEvent[] {
  const events = expectArray(value, path).map((event, index) =>
    parseWireAgUiEvent(event, `${path}/${index}`),
  );
  const eventOrder = events.map(({ type }) => type);
  const isSurfaceSuccess =
    JSON.stringify(eventOrder) ===
    JSON.stringify(['RUN_STARTED', 'ACTIVITY_SNAPSHOT', 'RUN_FINISHED']);
  const isActionSuccess =
    JSON.stringify(eventOrder) === JSON.stringify(['RUN_STARTED', 'RUN_FINISHED']);
  const isError = JSON.stringify(eventOrder) === JSON.stringify(['RUN_STARTED', 'RUN_ERROR']);
  if (!isSurfaceSuccess && !isActionSuccess && !isError) {
    throw new ContractValidationError(path, 'Wire A Run must be finite and ordered');
  }
  if (isError) return events;
  const started = events[0];
  const finished = events.at(-1);
  if (
    started?.type !== 'RUN_STARTED' ||
    finished?.type !== 'RUN_FINISHED' ||
    started.threadId !== finished.threadId ||
    started.runId !== finished.runId
  ) {
    throw new ContractValidationError(path, 'Run terminal does not match RUN_STARTED');
  }
  return events;
}
