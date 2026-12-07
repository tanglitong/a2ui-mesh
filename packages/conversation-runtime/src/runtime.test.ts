import { ContractValidationError, digestJson, parseJsonObject } from '@a2ui-mesh/contracts';
import { describe, expect, it } from 'vitest';

import {
  ConversationRuntime,
  ConversationRuntimeError,
  type ConversationScope,
  type ConversationSnapshot,
} from './index.js';

type DeepMutable<Value> = Value extends readonly (infer Item)[]
  ? DeepMutable<Item>[]
  : Value extends object
    ? { -readonly [Key in keyof Value]: DeepMutable<Value[Key]> }
    : Value;
type MutableSnapshot = DeepMutable<ConversationSnapshot>;

const now = '2026-08-15T00:00:00.000Z';
const later = '2026-08-15T00:00:01.000Z';
const scope: ConversationScope = {
  partition: 'org-1/project-1/test/tenant-1',
  agentId: 'mesh-agent',
  threadId: 'thread-1',
  registrationId: 'registration-1',
  conversationId: 'conversation-1',
};

const artifact = (name: string, character: string) => ({
  ref: `urn:test:${name}`,
  payloadDigest: character.repeat(64),
});

const agentEvidence = {
  decisionOutcome: 'allow' as const,
  modelInput: artifact('model-input', '1'),
  modelEgressReceipt: artifact('model-egress-receipt', '2'),
  modelOutput: artifact('model-output', '3'),
  modelResponseReceipt: artifact('model-response-receipt', '4'),
  outputPolicyDecision: artifact('output-policy-decision', '5'),
  publicContent: artifact('public-content', '6'),
  toolEvidence: [
    {
      invocation: artifact('tool-invocation', '7'),
      readExecutionReceipt: artifact('read-receipt', '8'),
      modelDataProjection: artifact('model-data', '9'),
    },
  ],
};

function activity(surfaceId = 'surface-1') {
  return {
    activityType: 'a2ui-surface' as const,
    messageId: `activity-${surfaceId}`,
    surfaceId,
    surfaceEpoch: 1,
    surfaceRevision: 1,
    checkpointDigest: `checkpoint-${surfaceId}`,
  };
}

async function openedRuntime(targetScope = scope) {
  const runtime = new ConversationRuntime();
  const opened = await runtime.openConversation({ scope: targetScope, now });
  return { runtime, opened };
}

async function admittedRuntime(targetScope = scope, runId = 'run-1', messageId = 'message-1') {
  const { runtime, opened } = await openedRuntime(targetScope);
  const admitted = await runtime.admitText({
    scope: targetScope,
    clientInstanceId: 'client-1',
    messageId,
    baseHistoryCursor: opened.historyHead.cursor,
    content: '我要点餐',
    platformRunId: runId,
    now,
  });
  return { runtime, opened, admitted };
}

async function startRun(runtime: ConversationRuntime, targetScope = scope, runId = 'run-1') {
  return runtime.appendEvent({
    scope: targetScope,
    platformRunId: runId,
    event: { type: 'RUN_STARTED' },
    now,
  });
}

async function richSnapshot(): Promise<MutableSnapshot> {
  const { runtime, admitted } = await admittedRuntime();
  const assistant = await runtime.appendHistory({
    scope,
    baseHistoryCursor: admitted.historyHead.cursor,
    messageId: 'assistant-history-1',
    role: 'assistant',
    body: { kind: 'text', text: '请选择菜品' },
    platformRunId: 'run-1',
    now,
  });
  await runtime.appendHistory({
    scope,
    baseHistoryCursor: assistant.historyHead.cursor,
    messageId: 'activity-history-1',
    role: 'assistant',
    body: { kind: 'activity', activity: activity() },
    platformRunId: 'run-1',
    now,
  });
  await startRun(runtime);
  await runtime.appendEvent({
    scope,
    platformRunId: 'run-1',
    event: { type: 'TEXT_MESSAGE_START', messageId: 'assistant-1', role: 'assistant' },
    now,
  });
  await runtime.appendEvent({
    scope,
    platformRunId: 'run-1',
    event: { type: 'TEXT_MESSAGE_CONTENT', messageId: 'assistant-1', delta: '请选择' },
    now,
  });
  await runtime.appendEvent({
    scope,
    platformRunId: 'run-1',
    event: { type: 'TEXT_MESSAGE_END', messageId: 'assistant-1' },
    now,
  });
  await runtime.appendEvent({
    scope,
    platformRunId: 'run-1',
    event: { type: 'ACTIVITY_SNAPSHOT', activity: activity(), replace: true, cumulative: true },
    now,
  });
  await runtime.appendEvent({
    scope,
    platformRunId: 'run-1',
    event: { type: 'RUN_ERROR', errorCode: 'MODEL_UNAVAILABLE' },
    now: later,
  });
  runtime.markEventPublished({
    scope,
    platformRunId: 'run-1',
    sequence: 1,
    publishedAt: later,
  });
  return structuredClone(runtime.exportSnapshot(scope)) as MutableSnapshot;
}

async function updatePayloadDigest(envelope: {
  payload: unknown;
  payloadDigest: string;
}): Promise<void> {
  envelope.payloadDigest = await digestJson(parseJsonObject(envelope.payload));
}

describe('ConversationRuntime history and admission', () => {
  it('atomically commits accepted Tool evidence, assistant history and the terminal Run', async () => {
    const { runtime, admitted } = await admittedRuntime();
    await startRun(runtime);
    const committed = await runtime.commitAgentOutput({
      scope,
      baseHistoryCursor: admitted.historyHead.cursor,
      platformRunId: 'run-1',
      assistantMessageId: 'assistant-1',
      assistantText: '找到 1 名启用用户',
      toolMessages: [{ messageId: 'tool-1', text: '{"users":[{"id":"u1"}]}' }],
      evidence: agentEvidence,
      now: later,
    });

    expect(committed.status).toBe('committed');
    expect(committed.messages.map(({ payload }) => payload.role)).toEqual(['tool', 'assistant']);
    expect(
      committed.messages.every(
        ({ payload }) => payload.agentOutputEvidence?.modelOutput.payloadDigest === '3'.repeat(64),
      ),
    ).toBe(true);
    expect(committed.events.map(({ record }) => record.payload.event.type)).toEqual([
      'TEXT_MESSAGE_START',
      'TEXT_MESSAGE_CONTENT',
      'TEXT_MESSAGE_END',
      'RUN_FINISHED',
    ]);
    expect(
      committed.events.every(
        ({ record }) =>
          record.payload.agentOutputEvidence?.outputPolicyDecision.payloadDigest === '5'.repeat(64),
      ),
    ).toBe(true);
    expect(committed.run).toMatchObject({ status: 'finished', terminalEventType: 'RUN_FINISHED' });
    expect(runtime.listUndeliveredEvents(scope)).toHaveLength(5);

    const duplicate = await runtime.commitAgentOutput({
      scope,
      baseHistoryCursor: admitted.historyHead.cursor,
      platformRunId: 'run-1',
      assistantMessageId: 'assistant-1',
      assistantText: '找到 1 名启用用户',
      toolMessages: [{ messageId: 'tool-1', text: '{"users":[{"id":"u1"}]}' }],
      evidence: agentEvidence,
      now: later,
    });
    expect(duplicate.status).toBe('duplicate');
    expect(runtime.exportSnapshot(scope).historyRecords).toHaveLength(3);
  });

  it('keeps live history unchanged when staged terminal validation fails', async () => {
    const { runtime, admitted } = await admittedRuntime();
    await expect(
      runtime.commitAgentOutput({
        scope,
        baseHistoryCursor: admitted.historyHead.cursor,
        platformRunId: 'run-1',
        assistantMessageId: 'assistant-1',
        assistantText: '不应提交',
        toolMessages: [{ messageId: 'tool-1', text: '{}' }],
        evidence: agentEvidence,
        now: later,
      }),
    ).rejects.toMatchObject({ reasonCode: 'RUN_START_REQUIRED' });
    const snapshot = runtime.exportSnapshot(scope);
    expect(snapshot.historyRecords).toHaveLength(1);
    expect(snapshot.events).toHaveLength(0);
    expect(snapshot.runs[0]).toMatchObject({ status: 'active', nextEventSequence: 1 });
  });

  it('does not accept a rejected OutputPolicyDecision into canonical history', async () => {
    const { runtime, admitted } = await admittedRuntime();
    await startRun(runtime);
    await expect(
      runtime.commitAgentOutput({
        scope,
        baseHistoryCursor: admitted.historyHead.cursor,
        platformRunId: 'run-1',
        assistantMessageId: 'assistant-rejected',
        assistantText: '敏感内容',
        toolMessages: [],
        evidence: { ...agentEvidence, decisionOutcome: 'reject' },
        now: later,
      }),
    ).rejects.toBeInstanceOf(ContractValidationError);
    expect(runtime.exportSnapshot(scope).historyRecords).toHaveLength(1);
  });

  it('replays only undelivered committed output after a publication crash and restore', async () => {
    const { runtime, admitted } = await admittedRuntime();
    await startRun(runtime);
    await runtime.commitAgentOutput({
      scope,
      baseHistoryCursor: admitted.historyHead.cursor,
      platformRunId: 'run-1',
      assistantMessageId: 'assistant-1',
      assistantText: '恢复后仍可交付',
      toolMessages: [],
      evidence: { ...agentEvidence, toolEvidence: [] },
      now: later,
    });
    runtime.markEventPublished({
      scope,
      platformRunId: 'run-1',
      sequence: 1,
      publishedAt: later,
    });
    const restored = await ConversationRuntime.restoreSnapshot(runtime.exportSnapshot(scope));
    expect(
      restored.listUndeliveredEvents(scope).map(({ record }) => record.payload.sequence),
    ).toEqual([2, 3, 4, 5]);
    expect(restored.exportSnapshot(scope).historyHead.headSequence).toBe(2);
  });
  it('creates one empty genesis head and atomically admits the first text message', async () => {
    const { runtime, opened } = await openedRuntime();
    expect(opened).toMatchObject({
      created: true,
      historyHead: { mode: 'empty', generation: 0, headSequence: 0 },
    });

    const admitted = await runtime.admitText({
      scope,
      clientInstanceId: 'client-1',
      messageId: 'message-1',
      baseHistoryCursor: opened.historyHead.cursor,
      content: '我要点餐',
      platformRunId: 'run-1',
      now,
    });

    expect(admitted.status).toBe('admitted');
    expect(admitted.historyHead).toMatchObject({
      mode: 'non_empty',
      generation: 1,
      headSequence: 1,
      headRecordRef: admitted.message.ref,
    });
    expect(admitted.run).toMatchObject({
      platformRunId: 'run-1',
      sourceMessageId: 'message-1',
      status: 'active',
      nextEventSequence: 1,
    });
    expect(runtime.exportSnapshot(scope).historyRecords).toHaveLength(1);
  });

  it('serializes concurrent duplicate admission and does not create two records or runs', async () => {
    const { runtime, opened } = await openedRuntime();
    const input = {
      scope,
      clientInstanceId: 'client-1',
      messageId: 'message-1',
      baseHistoryCursor: opened.historyHead.cursor,
      content: '查询启用用户',
      platformRunId: 'run-1',
      now,
    };

    const results = await Promise.all([runtime.admitText(input), runtime.admitText(input)]);
    expect(results.map((result) => result.status).sort()).toEqual(['admitted', 'duplicate']);
    const snapshot = runtime.exportSnapshot(scope);
    expect(snapshot.historyRecords).toHaveLength(1);
    expect(snapshot.runs).toHaveLength(1);
  });

  it('fails closed for message digest conflicts, stale cursors, and a second active run', async () => {
    const { runtime, opened, admitted } = await admittedRuntime();

    await expect(
      runtime.admitText({
        scope,
        clientInstanceId: 'client-1',
        messageId: 'message-1',
        baseHistoryCursor: admitted.historyHead.cursor,
        content: '改变后的内容',
        platformRunId: 'run-1',
        now: later,
      }),
    ).rejects.toMatchObject({ reasonCode: 'MESSAGE_ID_DIGEST_CONFLICT' });

    await expect(
      runtime.admitText({
        scope,
        clientInstanceId: 'client-1',
        messageId: 'message-2',
        baseHistoryCursor: opened.historyHead.cursor,
        content: '第二条消息',
        platformRunId: 'run-2',
        now: later,
      }),
    ).rejects.toMatchObject({ reasonCode: 'HISTORY_CURSOR_STALE' });

    await expect(
      runtime.admitText({
        scope,
        clientInstanceId: 'client-1',
        messageId: 'message-2',
        baseHistoryCursor: admitted.historyHead.cursor,
        content: '第二条消息',
        platformRunId: 'run-2',
        now: later,
      }),
    ).rejects.toMatchObject({ reasonCode: 'RUN_IN_PROGRESS' });

    expect(runtime.exportSnapshot(scope).historyRecords).toHaveLength(1);
  });

  it('accepts only unknown-first contract inputs and isolates complete scopes', async () => {
    const runtime = new ConversationRuntime();
    await expect(runtime.openConversation({ scope, now, unexpected: true })).rejects.toBeInstanceOf(
      ContractValidationError,
    );
    await runtime.openConversation({ scope, now });
    await expect(
      runtime.openConversation({
        scope: { ...scope, registrationId: 'another-registration' },
        now,
      }),
    ).rejects.toMatchObject({ reasonCode: 'CONVERSATION_SCOPE_MISMATCH' });
  });

  it('returns the existing genesis and rejects operations before opening a conversation', async () => {
    const runtime = new ConversationRuntime();
    const first = await runtime.openConversation({ scope, now });
    const second = await runtime.openConversation({ scope, now: later });
    expect(second).toEqual({ ...first, created: false });

    const unopened = new ConversationRuntime();
    expect(() => unopened.exportSnapshot(scope)).toThrowError(
      expect.objectContaining({ reasonCode: 'CONVERSATION_NOT_FOUND' }),
    );
  });

  it('makes assistant history idempotent and guards stale, conflicting, and terminal appends', async () => {
    const { runtime, admitted } = await admittedRuntime();
    const input = {
      scope,
      baseHistoryCursor: admitted.historyHead.cursor,
      messageId: 'assistant-1',
      role: 'assistant' as const,
      body: { kind: 'text' as const, text: '结果' },
      platformRunId: 'run-1',
      now,
    };
    const first = await runtime.appendHistory(input);
    expect((await runtime.appendHistory(input)).status).toBe('duplicate');
    await expect(
      runtime.appendHistory({ ...input, body: { kind: 'text', text: '冲突' } }),
    ).rejects.toMatchObject({ reasonCode: 'MESSAGE_ID_DIGEST_CONFLICT' });
    await expect(
      runtime.appendHistory({ ...input, messageId: 'assistant-2' }),
    ).rejects.toMatchObject({ reasonCode: 'HISTORY_CURSOR_STALE' });

    await startRun(runtime);
    await runtime.appendEvent({
      scope,
      platformRunId: 'run-1',
      event: { type: 'RUN_FINISHED', outcome: 'success' },
      now: later,
    });
    await expect(
      runtime.appendHistory({
        ...input,
        baseHistoryCursor: first.historyHead.cursor,
        messageId: 'assistant-after-terminal',
      }),
    ).rejects.toMatchObject({ reasonCode: 'RUN_ALREADY_TERMINAL' });
  });
});

describe('ConversationRuntime run journal and synchronization', () => {
  it('persists an ordered run, publishes only persisted events, and seals one terminal', async () => {
    const { runtime, admitted } = await admittedRuntime();
    await startRun(runtime);
    await runtime.appendEvent({
      scope,
      platformRunId: 'run-1',
      event: { type: 'TEXT_MESSAGE_START', messageId: 'assistant-1', role: 'assistant' },
      now,
    });
    await runtime.appendEvent({
      scope,
      platformRunId: 'run-1',
      event: { type: 'TEXT_MESSAGE_CONTENT', messageId: 'assistant-1', delta: '请选择菜品' },
      now,
    });
    await runtime.appendEvent({
      scope,
      platformRunId: 'run-1',
      event: { type: 'TEXT_MESSAGE_END', messageId: 'assistant-1' },
      now,
    });
    await runtime.appendEvent({
      scope,
      platformRunId: 'run-1',
      event: { type: 'ACTIVITY_SNAPSHOT', activity: activity(), replace: true, cumulative: true },
      now,
    });
    const terminal = await runtime.appendEvent({
      scope,
      platformRunId: 'run-1',
      event: { type: 'RUN_FINISHED', outcome: 'success' },
      now: later,
    });
    expect(terminal.run).toMatchObject({
      status: 'finished',
      terminalEventType: 'RUN_FINISHED',
      nextEventSequence: 7,
    });

    await expect(
      runtime.appendEvent({
        scope,
        platformRunId: 'run-1',
        event: { type: 'RUN_FINISHED', outcome: 'success' },
        now: later,
      }),
    ).rejects.toMatchObject({ reasonCode: 'EVENT_AFTER_TERMINAL' });

    const firstPublished = runtime.markEventPublished({
      scope,
      platformRunId: 'run-1',
      sequence: 1,
      publishedAt: later,
    });
    const sync = runtime.sync({
      scope,
      clientInstanceId: 'client-1',
      historyCursor: admitted.historyHead.cursor,
      lastSeenEventSequence: 0,
    });
    expect(sync.messages).toEqual([]);
    expect(sync.publishedEvents).toHaveLength(1);
    expect(sync.publishedEvents[0]?.record.payload.event.type).toBe('RUN_STARTED');
    expect(firstPublished.deliverySequence).toBe(1);
    expect(sync.activeSurfaces).toMatchObject([{ surfaceId: 'surface-1' }]);
    expect(sync.activeRun).toBeUndefined();
  });

  it('rejects malformed text event order and a terminal with an open text message', async () => {
    const { runtime } = await admittedRuntime();
    await startRun(runtime);
    await expect(
      runtime.appendEvent({
        scope,
        platformRunId: 'run-1',
        event: { type: 'TEXT_MESSAGE_CONTENT', messageId: 'assistant-1', delta: 'orphan' },
        now,
      }),
    ).rejects.toMatchObject({ reasonCode: 'EVENT_SEQUENCE_INVALID' });
    await runtime.appendEvent({
      scope,
      platformRunId: 'run-1',
      event: { type: 'TEXT_MESSAGE_START', messageId: 'assistant-1', role: 'assistant' },
      now,
    });
    await expect(
      runtime.appendEvent({
        scope,
        platformRunId: 'run-1',
        event: { type: 'RUN_FINISHED', outcome: 'success' },
        now,
      }),
    ).rejects.toMatchObject({ reasonCode: 'EVENT_SEQUENCE_INVALID' });
  });

  it('requires one RUN_STARTED and rejects missing or duplicate run events', async () => {
    const { runtime } = await admittedRuntime();
    await expect(
      runtime.appendEvent({
        scope,
        platformRunId: 'run-1',
        event: { type: 'RUN_FINISHED', outcome: 'success' },
        now,
      }),
    ).rejects.toMatchObject({ reasonCode: 'RUN_START_REQUIRED' });
    await startRun(runtime);
    await expect(startRun(runtime)).rejects.toMatchObject({ reasonCode: 'RUN_ALREADY_STARTED' });
    expect(() =>
      runtime.markEventPublished({
        scope,
        platformRunId: 'missing-run',
        sequence: 1,
        publishedAt: later,
      }),
    ).toThrowError(expect.objectContaining({ reasonCode: 'RUN_NOT_FOUND' }));

    const first = runtime.markEventPublished({
      scope,
      platformRunId: 'run-1',
      sequence: 1,
      publishedAt: later,
    });
    expect(
      runtime.markEventPublished({
        scope,
        platformRunId: 'run-1',
        sequence: 1,
        publishedAt: '2026-08-15T00:00:02.000Z',
      }),
    ).toEqual(first);
  });

  it('commits assistant/activity history against the current cursor and owns its Surface', async () => {
    const { runtime, admitted } = await admittedRuntime();
    const assistant = await runtime.appendHistory({
      scope,
      baseHistoryCursor: admitted.historyHead.cursor,
      messageId: 'assistant-history-1',
      role: 'assistant',
      body: { kind: 'text', text: '请选择菜品' },
      platformRunId: 'run-1',
      now,
    });
    const ui = await runtime.appendHistory({
      scope,
      baseHistoryCursor: assistant.historyHead.cursor,
      messageId: 'activity-history-1',
      role: 'assistant',
      body: { kind: 'activity', activity: activity() },
      platformRunId: 'run-1',
      now,
    });
    expect(ui.historyHead.headSequence).toBe(3);
    expect(runtime.exportSnapshot(scope).surfaceOwners).toMatchObject([
      { surfaceId: 'surface-1', conversationId: 'conversation-1' },
    ]);
  });

  it('does not allow one Surface id to be reused across conversations', async () => {
    const runtime = new ConversationRuntime();
    const secondScope = {
      ...scope,
      threadId: 'thread-2',
      conversationId: 'conversation-2',
    };
    const firstOpen = await runtime.openConversation({ scope, now });
    const secondOpen = await runtime.openConversation({ scope: secondScope, now });
    const first = await runtime.admitText({
      scope,
      clientInstanceId: 'client-1',
      messageId: 'message-1',
      baseHistoryCursor: firstOpen.historyHead.cursor,
      content: 'first',
      platformRunId: 'run-1',
      now,
    });
    const second = await runtime.admitText({
      scope: secondScope,
      clientInstanceId: 'client-2',
      messageId: 'message-2',
      baseHistoryCursor: secondOpen.historyHead.cursor,
      content: 'second',
      platformRunId: 'run-2',
      now,
    });
    await runtime.appendHistory({
      scope,
      baseHistoryCursor: first.historyHead.cursor,
      messageId: 'activity-1',
      role: 'assistant',
      body: { kind: 'activity', activity: activity('shared-surface') },
      platformRunId: 'run-1',
      now,
    });
    await expect(
      runtime.appendHistory({
        scope: secondScope,
        baseHistoryCursor: second.historyHead.cursor,
        messageId: 'activity-2',
        role: 'assistant',
        body: { kind: 'activity', activity: activity('shared-surface') },
        platformRunId: 'run-2',
        now,
      }),
    ).rejects.toMatchObject({ reasonCode: 'SURFACE_CONVERSATION_SCOPE_MISMATCH' });
  });

  it('rejects unknown sync cursors and returns messages after a known earlier cursor', async () => {
    const { runtime, opened, admitted } = await admittedRuntime();
    await runtime.appendHistory({
      scope,
      baseHistoryCursor: admitted.historyHead.cursor,
      messageId: 'assistant-1',
      role: 'assistant',
      body: { kind: 'text', text: '结果' },
      platformRunId: 'run-1',
      now,
    });
    const sync = runtime.sync({
      scope,
      clientInstanceId: 'client-1',
      historyCursor: opened.historyHead.cursor,
      lastSeenEventSequence: 0,
    });
    expect(sync.messages.map((message) => message.payload.messageId)).toEqual([
      'message-1',
      'assistant-1',
    ]);
    expect(sync.activeRun?.platformRunId).toBe('run-1');
    expect(() =>
      runtime.sync({
        scope,
        clientInstanceId: 'client-1',
        historyCursor: 'unknown',
        lastSeenEventSequence: 0,
      }),
    ).toThrowError(expect.objectContaining({ reasonCode: 'HISTORY_CURSOR_UNKNOWN' }));
  });
});

describe('ConversationRuntime recovery and cancellation', () => {
  it('recovers persisted-before-publish events from a validated snapshot', async () => {
    const { runtime, admitted } = await admittedRuntime();
    await startRun(runtime);
    const pending = await runtime.appendEvent({
      scope,
      platformRunId: 'run-1',
      event: { type: 'ACTIVITY_SNAPSHOT', activity: activity(), replace: true, cumulative: true },
      now,
    });
    expect(runtime.listUndeliveredEvents(scope)).toHaveLength(2);

    const restored = await ConversationRuntime.restoreSnapshot(runtime.exportSnapshot(scope));
    expect(restored.listUndeliveredEvents(scope)).toHaveLength(2);
    restored.markEventPublished({
      scope,
      platformRunId: 'run-1',
      sequence: pending.event.record.payload.sequence,
      publishedAt: later,
    });
    const sync = restored.sync({
      scope,
      clientInstanceId: 'client-1',
      historyCursor: admitted.historyHead.cursor,
      lastSeenEventSequence: 0,
    });
    expect(sync.publishedEvents).toHaveLength(1);
    expect(sync.publishedEvents[0]?.record.payload.event.type).toBe('ACTIVITY_SNAPSHOT');
  });

  it('rejects a corrupted snapshot digest before exposing restored state', async () => {
    const { runtime } = await admittedRuntime();
    const snapshot = structuredClone(runtime.exportSnapshot(scope)) as unknown as {
      historyRecords: { payloadDigest: string }[];
    };
    const first = snapshot.historyRecords[0];
    if (first === undefined) throw new Error('test setup failed');
    first.payloadDigest = 'corrupted';
    await expect(ConversationRuntime.restoreSnapshot(snapshot)).rejects.toMatchObject({
      reasonCode: 'SNAPSHOT_INVALID',
    });
  });

  it('restores a rich text, activity, terminal, and published event chain', async () => {
    const snapshot = await richSnapshot();
    const restored = await ConversationRuntime.restoreSnapshot(snapshot);
    const exported = restored.exportSnapshot(scope);
    expect(exported.historyRecords).toHaveLength(3);
    expect(exported.events.map((event) => event.record.payload.event.type)).toEqual([
      'RUN_STARTED',
      'TEXT_MESSAGE_START',
      'TEXT_MESSAGE_CONTENT',
      'TEXT_MESSAGE_END',
      'ACTIVITY_SNAPSHOT',
      'RUN_ERROR',
    ]);
    expect(exported.runs[0]).toMatchObject({
      status: 'error',
      terminalEventType: 'RUN_ERROR',
    });
    expect(exported.events[0]?.publishedAt).toBe(later);
  });

  it('rejects broken history, run, event, Surface, and cancel snapshot invariants', async () => {
    const baseline = await richSnapshot();
    const expectInvalid = async (
      mutate: (snapshot: MutableSnapshot) => void | Promise<void>,
    ): Promise<void> => {
      const snapshot = structuredClone(baseline);
      await mutate(snapshot);
      await expect(ConversationRuntime.restoreSnapshot(snapshot)).rejects.toMatchObject({
        reasonCode: 'SNAPSHOT_INVALID',
      });
    };

    await expectInvalid((snapshot) => {
      const first = snapshot.historyRecords[0];
      if (first !== undefined) first.payload.scope.threadId = 'wrong';
    });
    await expectInvalid((snapshot) => {
      const first = snapshot.historyRecords[0];
      if (first !== undefined) first.payload.sequence = 2;
    });
    await expectInvalid((snapshot) => {
      const first = snapshot.historyRecords[0];
      if (first !== undefined) first.ref = 'wrong-ref';
    });
    await expectInvalid((snapshot) => {
      snapshot.historyHead.cursor = 'wrong-head';
    });
    await expectInvalid((snapshot) => {
      const run = snapshot.runs[0];
      if (run !== undefined) run.scope.registrationId = 'wrong';
    });
    await expectInvalid((snapshot) => {
      const run = snapshot.runs[0];
      if (run !== undefined) snapshot.runs.push(structuredClone(run));
    });
    await expectInvalid((snapshot) => {
      const run = snapshot.runs[0];
      if (run !== undefined) run.sourceMessageId = 'missing-message';
    });
    await expectInvalid((snapshot) => {
      const event = snapshot.events[0];
      if (event !== undefined) event.record.payload.scope.partition = 'wrong';
    });
    await expectInvalid((snapshot) => {
      const event = snapshot.events[0];
      if (event !== undefined) event.record.payload.platformRunId = 'missing-run';
    });
    await expectInvalid((snapshot) => {
      const event = snapshot.events[0];
      if (event !== undefined) event.record.payload.sequence = 2;
    });
    await expectInvalid((snapshot) => {
      const event = snapshot.events[0];
      if (event !== undefined) event.record.ref = 'wrong-ref';
    });
    await expectInvalid((snapshot) => {
      const event = snapshot.events[0];
      if (event !== undefined) event.record.payloadDigest = 'wrong-digest';
    });
    await expectInvalid(async (snapshot) => {
      const event = snapshot.events[0];
      if (event !== undefined) {
        event.record.payload.event = { type: 'RUN_FINISHED', outcome: 'success' };
        await updatePayloadDigest(event.record);
      }
    });
    await expectInvalid(async (snapshot) => {
      const event = snapshot.events[0];
      if (event !== undefined) {
        event.record.payload.predecessorRecord = { ref: 'wrong', payloadDigest: 'wrong' };
        await updatePayloadDigest(event.record);
      }
    });
    await expectInvalid(async (snapshot) => {
      const event = snapshot.events[1];
      if (event?.record.payload.predecessorRecord !== undefined) {
        event.record.payload.predecessorRecord.ref = 'wrong';
        await updatePayloadDigest(event.record);
      }
    });
    await expectInvalid((snapshot) => {
      const second = snapshot.events[1];
      if (second !== undefined) second.deliverySequence = 1;
    });
    await expectInvalid((snapshot) => {
      const run = snapshot.runs[0];
      if (run !== undefined) run.nextEventSequence = 99;
    });
    await expectInvalid((snapshot) => {
      const run = snapshot.runs[0];
      if (run?.eventHead !== undefined) run.eventHead.ref = 'wrong';
    });
    await expectInvalid((snapshot) => {
      const run = snapshot.runs[0];
      if (run !== undefined) delete run.terminalEventType;
    });
    await expectInvalid((snapshot) => {
      const run = snapshot.runs[0];
      if (run !== undefined) run.status = 'active';
    });
    await expectInvalid((snapshot) => {
      const owner = snapshot.surfaceOwners[0];
      if (owner !== undefined) owner.conversationId = 'wrong';
    });
    await expectInvalid((snapshot) => {
      const owner = snapshot.surfaceOwners[0];
      if (owner !== undefined) snapshot.surfaceOwners.push(structuredClone(owner));
    });
  });

  it('restores and validates idempotent cancel-request evidence', async () => {
    const { runtime } = await admittedRuntime();
    await startRun(runtime);
    await runtime.requestCancel({
      scope,
      clientInstanceId: 'client-1',
      requestId: 'cancel-1',
      targetRunId: 'run-1',
      now,
    });
    const snapshot = structuredClone(runtime.exportSnapshot(scope)) as MutableSnapshot;
    const restored = await ConversationRuntime.restoreSnapshot(snapshot);
    expect(restored.exportSnapshot(scope).cancelRequests).toHaveLength(1);

    const duplicate = structuredClone(snapshot);
    const first = duplicate.cancelRequests[0];
    if (first !== undefined) duplicate.cancelRequests.push(structuredClone(first));
    await expect(ConversationRuntime.restoreSnapshot(duplicate)).rejects.toMatchObject({
      reasonCode: 'SNAPSHOT_INVALID',
    });

    const missingRun = structuredClone(snapshot);
    const request = missingRun.cancelRequests[0];
    if (request !== undefined) request.platformRunId = 'missing';
    await expect(ConversationRuntime.restoreSnapshot(missingRun)).rejects.toMatchObject({
      reasonCode: 'SNAPSHOT_INVALID',
    });
  });

  it('makes cancel requests idempotent and uses a standard terminal event for cancellation', async () => {
    const { runtime } = await admittedRuntime();
    await startRun(runtime);
    const request = {
      scope,
      clientInstanceId: 'client-1',
      requestId: 'cancel-1',
      targetRunId: 'run-1',
      now,
    };
    const accepted = await runtime.requestCancel(request);
    const duplicate = await runtime.requestCancel(request);
    expect(accepted).toMatchObject({ status: 'accepted', run: { status: 'cancel_requested' } });
    expect(duplicate.status).toBe('duplicate');

    await expect(
      runtime.requestCancel({ ...request, clientInstanceId: 'client-2', targetRunId: 'run-2' }),
    ).rejects.toMatchObject({ reasonCode: 'CANCEL_REQUEST_CONFLICT' });

    const terminal = await runtime.appendEvent({
      scope,
      platformRunId: 'run-1',
      event: { type: 'RUN_FINISHED', outcome: 'success' },
      now: later,
    });
    expect(terminal.run.status).toBe('cancelled');
    expect(terminal.event.record.payload.event).toEqual({
      type: 'RUN_FINISHED',
      outcome: 'success',
    });
    await expect(
      runtime.requestCancel({ ...request, requestId: 'cancel-after-terminal', now: later }),
    ).rejects.toMatchObject({ reasonCode: 'RUN_ALREADY_TERMINAL' });
  });

  it('uses stable machine-readable runtime errors', () => {
    const error = new ConversationRuntimeError('RUN_NOT_FOUND');
    expect(error.name).toBe('ConversationRuntimeError');
    expect(error.reasonCode).toBe('RUN_NOT_FOUND');
  });
});
