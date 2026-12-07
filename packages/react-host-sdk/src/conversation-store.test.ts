// @vitest-environment jsdom

import { readFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';

import {
  digestCheckpointOperations,
  type HostConversationDeliveredEvent,
  type HostConversationGatewayConversation,
  type HostConversationHistoryHead,
  type HostGatewaySyncResult,
  type JsonObject,
  type WireCheckpoint,
} from '@a2ui-mesh/contracts';
import {
  loadAndParseArtifact,
  parseFixedRecipeFixturePayload,
  parseViewDataFixturePayload,
} from '@a2ui-mesh/contracts/tooling';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { ConversationChatbox } from './conversation-chatbox.js';
import { HostActionResponseError } from './conversation-http.js';
import {
  ReactConversationStore,
  type ReactConversationStoreTransport,
} from './conversation-store.js';

function repositoryRoot(): string {
  return basename(process.cwd()) === 'react-host-sdk'
    ? resolve(process.cwd(), '..', '..')
    : process.cwd();
}

async function readFixture(name: string): Promise<unknown> {
  return JSON.parse(
    await readFile(resolve(repositoryRoot(), 'docs', 'contracts', 'fixtures', name), 'utf8'),
  );
}

async function checkpoint(): Promise<WireCheckpoint> {
  const recipe = await loadAndParseArtifact(
    await readFixture('wire-a-fixed-recipe-v1.json'),
    parseFixedRecipeFixturePayload,
  );
  const viewData = await loadAndParseArtifact(
    await readFixture('wire-a-view-data-v1.json'),
    parseViewDataFixturePayload,
  );
  const operations = [...recipe.payload.messages, viewData.payload.message];
  return {
    catalogId: recipe.payload.catalogId,
    checkpointDigest: await digestCheckpointOperations(operations),
    operations,
    surfaceEpoch: 1,
    surfaceId: recipe.payload.surfaceId,
    surfaceRevision: 1,
  };
}

function head(sequence = 0): HostConversationHistoryHead {
  return {
    cursor: `history-${sequence}`,
    generation: sequence,
    headSequence: sequence,
    mode: sequence === 0 ? 'empty' : 'non_empty',
  };
}

function conversation(initialCheckpoint: WireCheckpoint): HostConversationGatewayConversation {
  return {
    actionAuthority: { revision: 1 },
    checkpoint: initialCheckpoint,
    conversationHistoryHead: head(),
    conversationId: 'conversation-chatbox',
    entrypointId: 'chatbox-entrypoint',
    registrationId: 'chatbox-registration',
    resolvedPresentation: {
      colorScheme: 'light',
      density: 'comfortable',
      locale: 'zh-CN',
      localizationProfilePayloadDigest: '1'.repeat(64),
      themeProfilePayloadDigest: '2'.repeat(64),
      timeZone: 'Asia/Shanghai',
    },
    threadId: 'thread-chatbox',
  };
}

function delivered(
  deliverySequence: number,
  event: HostConversationDeliveredEvent['event'],
  activityCheckpoint?: WireCheckpoint,
): HostConversationDeliveredEvent {
  return {
    ...(activityCheckpoint === undefined ? {} : { checkpoint: activityCheckpoint }),
    deliverySequence,
    event,
    publishedAt: '2026-08-15T10:00:00.000Z',
  };
}

function enterText(textarea: HTMLTextAreaElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')?.set?.bind(
    textarea,
  );
  if (setter === undefined) throw new Error('textarea value setter missing');
  setter(value);
  textarea.dispatchEvent(
    new InputEvent('input', { bubbles: true, data: value, inputType: 'insertText' }),
  );
}

class ConversationTransport implements ReactConversationStoreTransport {
  readonly actionInputs: { readonly actionAuthority: JsonObject }[] = [];
  readonly cancelInputs: { readonly requestId: string; readonly targetRunId: string }[] = [];
  readonly sendInputs: {
    readonly baseHistoryCursor: string;
    readonly content: string;
    readonly messageId: string;
    readonly platformRunId: string;
  }[] = [];
  closeCount = 0;
  failCancel = false;
  failAction = false;
  structuredActionFailure = false;
  failSend = false;
  failSync = false;
  holdAction = false;
  holdSend = false;
  omitActionCheckpoint = false;
  readonly #checkpoint: WireCheckpoint;
  #head = head();
  #listener: ((event: HostConversationDeliveredEvent) => void) | undefined;
  #releaseHeldAction?: () => void;
  #releaseHeld?: () => void;
  #syncResult?: HostGatewaySyncResult;

  constructor(activityCheckpoint: WireCheckpoint) {
    this.#checkpoint = activityCheckpoint;
  }

  cancel(input: { readonly requestId: string; readonly targetRunId: string }) {
    if (this.failCancel) return Promise.reject(new Error('SAFE_CANCEL_FAILURE'));
    this.cancelInputs.push(input);
    this.#releaseHeld?.();
    return Promise.resolve({ platformRunId: input.targetRunId, status: 'accepted' as const });
  }

  close() {
    this.closeCount += 1;
    return Promise.resolve();
  }

  async dispatchAction(input: { readonly actionAuthority: JsonObject }) {
    this.actionInputs.push(structuredClone(input));
    if (this.structuredActionFailure) {
      throw new HostActionResponseError({
        fieldErrors: { spicyLevel: ['请选择辣度'] },
        publicMessage: '请检查表单内容',
        reasonCode: 'FOOD_CUSTOMIZATION_INCOMPLETE',
      });
    }
    if (this.failAction) throw new Error('SAFE_ACTION_FAILURE');
    if (this.holdAction) await new Promise<void>((resolve) => (this.#releaseHeldAction = resolve));
    return {
      actionAuthority: { revision: 2 },
      ...(this.omitActionCheckpoint ? {} : { checkpoint: this.#checkpoint }),
    };
  }

  emit(event: HostConversationDeliveredEvent): void {
    this.#listener?.(event);
  }

  async send(input: {
    readonly baseHistoryCursor: string;
    readonly content: string;
    readonly messageId: string;
    readonly platformRunId: string;
  }) {
    this.sendInputs.push(input);
    if (this.failSend) throw new Error('SAFE_GATEWAY_FAILURE');
    if (this.holdSend) await new Promise<void>((resolve) => (this.#releaseHeld = resolve));
    const assistantId = `${input.messageId}-assistant`;
    const events = [
      delivered(1, {
        runId: input.platformRunId,
        threadId: 'thread-chatbox',
        type: 'RUN_STARTED',
      }),
      delivered(2, {
        messageId: assistantId,
        role: 'assistant',
        type: 'TEXT_MESSAGE_START',
      }),
      delivered(3, {
        delta: '这是一个可恢复回答。',
        messageId: assistantId,
        type: 'TEXT_MESSAGE_CONTENT',
      }),
      delivered(4, { messageId: assistantId, type: 'TEXT_MESSAGE_END' }),
      {
        ...delivered(
          5,
          {
            activityType: 'a2ui-surface',
            content: { a2ui_operations: this.#checkpoint.operations },
            messageId: `${assistantId}-activity`,
            replace: true,
            type: 'ACTIVITY_SNAPSHOT',
          },
          this.#checkpoint,
        ),
        actionAuthority: { revision: 7 },
      },
      delivered(6, {
        outcome: { type: 'success' },
        runId: input.platformRunId,
        threadId: 'thread-chatbox',
        type: 'RUN_FINISHED',
      }),
    ];
    for (const event of events) this.#listener?.(event);
    this.#head = head(3);
    return {
      events,
      historyHead: this.#head,
      platformRunId: input.platformRunId,
      status: this.holdSend ? ('cancelled' as const) : ('finished' as const),
    };
  }

  subscribe(onEvent: (event: HostConversationDeliveredEvent) => void) {
    this.#listener = onEvent;
    return Promise.resolve(() => {
      if (this.#listener === onEvent) this.#listener = undefined;
    });
  }

  sync(): Promise<HostGatewaySyncResult> {
    if (this.failSync) return Promise.reject(new Error('SAFE_SYNC_FAILURE'));
    return Promise.resolve(
      this.#syncResult ?? {
        events: [],
        historyHead: this.#head,
        messages: [],
      },
    );
  }

  setSyncResult(result: HostGatewaySyncResult): void {
    this.#syncResult = result;
  }

  releaseHeldSend(): void {
    this.#releaseHeld?.();
  }

  releaseHeldAction(): void {
    this.#releaseHeldAction?.();
  }
}

let root: Root | undefined;

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  if (root !== undefined) {
    act(() => root?.unmount());
    root = undefined;
  }
  document.body.replaceChildren();
});

describe('ReactConversationStore', () => {
  it('projects Gateway run stages into the host snapshot and clears them at the terminal event', async () => {
    const wireCheckpoint = await checkpoint();
    const transport = new ConversationTransport(wireCheckpoint);
    const store = await ReactConversationStore.open({
      conversation: conversation(wireCheckpoint),
      transport,
    });

    transport.emit({
      ...delivered(1, {
        runId: 'stage-run',
        threadId: 'thread-chatbox',
        type: 'RUN_STARTED',
      }),
      runStage: { platformRunId: 'stage-run', stage: 'calling_tool' },
    });
    expect(store.getSnapshot()).toMatchObject({
      activeRunId: 'stage-run',
      phase: 'sending',
      runStage: 'calling_tool',
    });

    transport.emit({
      ...delivered(2, {
        outcome: { type: 'success' },
        runId: 'stage-run',
        threadId: 'thread-chatbox',
        type: 'RUN_FINISHED',
      }),
      runStage: { platformRunId: 'stage-run', stage: 'publishing' },
    });
    expect(store.getSnapshot()).toMatchObject({
      activeRunId: undefined,
      phase: 'idle',
      runStage: undefined,
    });
  });

  it('deduplicates delivered events and retains validated Activity Checkpoints', async () => {
    const wireCheckpoint = await checkpoint();
    const transport = new ConversationTransport(wireCheckpoint);
    let id = 0;
    const store = await ReactConversationStore.open({
      conversation: conversation(wireCheckpoint),
      createId: (kind) => `${kind}-${++id}`,
      transport,
    });

    await store.send('  请展示交互界面  ');

    const snapshot = store.getSnapshot();
    expect(transport.sendInputs[0]).toMatchObject({
      baseHistoryCursor: 'history-0',
      content: '请展示交互界面',
    });
    expect(snapshot.turns).toHaveLength(3);
    expect(snapshot.turns.map((turn) => turn.kind)).toEqual(['text', 'text', 'activity']);
    expect(snapshot.turns[1]).toMatchObject({ status: 'committed', text: '这是一个可恢复回答。' });
    expect(snapshot.turns[2]).toMatchObject({ checkpoint: wireCheckpoint });
    expect(snapshot.lastSeenEventSequence).toBe(6);
    expect(snapshot.phase).toBe('idle');
    await store.dispose();
    expect(transport.closeCount).toBe(1);
  });

  it('recovers missed committed history and events without replaying seen deliveries', async () => {
    const wireCheckpoint = await checkpoint();
    const transport = new ConversationTransport(wireCheckpoint);
    const store = await ReactConversationStore.open({
      conversation: conversation(wireCheckpoint),
      transport,
    });
    transport.setSyncResult({
      events: [
        delivered(1, { runId: 'recovered-run', threadId: 'thread-chatbox', type: 'RUN_STARTED' }),
        delivered(2, {
          outcome: { type: 'success' },
          runId: 'recovered-run',
          threadId: 'thread-chatbox',
          type: 'RUN_FINISHED',
        }),
      ],
      historyHead: head(1),
      messages: [
        {
          body: { kind: 'text', text: '恢复后的历史消息' },
          messageId: 'history-message',
          role: 'assistant',
          sequence: 1,
        },
      ],
    });

    await store.reconnect();

    expect(store.getSnapshot()).toMatchObject({
      activeRunId: undefined,
      historyHead: head(1),
      lastSeenEventSequence: 2,
      phase: 'idle',
    });
    expect(store.getSnapshot().turns).toContainEqual({
      kind: 'text',
      messageId: 'history-message',
      role: 'assistant',
      status: 'committed',
      text: '恢复后的历史消息',
    });
  });

  it('fails closed when Activity has no validated Checkpoint sidecar', async () => {
    const wireCheckpoint = await checkpoint();
    const transport = new ConversationTransport(wireCheckpoint);
    const store = await ReactConversationStore.open({
      conversation: conversation(wireCheckpoint),
      transport,
    });
    transport.setSyncResult({
      events: [
        delivered(1, {
          activityType: 'a2ui-surface',
          content: { a2ui_operations: wireCheckpoint.operations },
          messageId: 'unsafe-activity',
          replace: true,
          type: 'ACTIVITY_SNAPSHOT',
        }),
      ],
      historyHead: head(),
      messages: [],
    });

    await store.reconnect();

    expect(store.getSnapshot().turns).toContainEqual(
      expect.objectContaining({ kind: 'error', text: 'ACTIVITY_CHECKPOINT_MISSING' }),
    );
    expect(store.getSnapshot().turns.some((turn) => turn.kind === 'activity')).toBe(false);
  });

  it('propagates cancellation and rejects actions outside a committed Activity', async () => {
    const wireCheckpoint = await checkpoint();
    const transport = new ConversationTransport(wireCheckpoint);
    transport.holdSend = true;
    let id = 0;
    const store = await ReactConversationStore.open({
      conversation: conversation(wireCheckpoint),
      createId: (kind) => `${kind}-${++id}`,
      transport,
    });

    const sending = store.send('需要停止的任务');
    await store.cancel();
    await sending;

    expect(transport.cancelInputs).toEqual([{ requestId: 'cancel-3', targetRunId: 'run-2' }]);
    await expect(
      store.dispatchAction({
        context: {},
        name: 'invalid',
        sourceComponentId: 'component',
        surfaceId: 'unknown',
        timestamp: '2026-08-15T10:00:00.000Z',
      }),
    ).rejects.toThrow('ACTION_TARGETS_STALE_ACTIVITY');
  });

  it('dispatches through the latest Activity authority and supports authority-only responses', async () => {
    const wireCheckpoint = await checkpoint();
    const transport = new ConversationTransport(wireCheckpoint);
    const store = await ReactConversationStore.open({
      conversation: conversation(wireCheckpoint),
      transport,
    });
    await store.send('生成操作界面');
    const action = {
      context: {},
      name: 'continue',
      sourceComponentId: 'button-1',
      surfaceId: wireCheckpoint.surfaceId,
      timestamp: '2026-08-15T10:00:00.000Z',
    };

    await store.dispatchAction(action);
    transport.omitActionCheckpoint = true;
    await store.dispatchAction(action);

    expect(transport.actionInputs).toMatchObject([
      { actionAuthority: { revision: 7 } },
      { actionAuthority: { revision: 2 } },
    ]);
  });

  it('publishes exact Action execution state and rejects duplicate submission until settlement', async () => {
    const wireCheckpoint = await checkpoint();
    const transport = new ConversationTransport(wireCheckpoint);
    transport.holdAction = true;
    const store = await ReactConversationStore.open({
      conversation: conversation(wireCheckpoint),
      transport,
    });
    await store.send('生成操作界面');
    const action = {
      context: {},
      name: 'quote.refresh',
      sourceComponentId: 'refresh-button',
      surfaceId: wireCheckpoint.surfaceId,
      timestamp: '2026-08-17T08:00:00.000Z',
    };

    const pending = store.dispatchAction(action);
    expect(store.getSnapshot().actionExecution).toEqual({
      actionName: 'quote.refresh',
      phase: 'submitting',
      sourceComponentId: 'refresh-button',
      surfaceId: wireCheckpoint.surfaceId,
      timestamp: '2026-08-17T08:00:00.000Z',
    });
    await expect(store.dispatchAction(action)).rejects.toThrow('ACTION_IN_PROGRESS');
    expect(transport.actionInputs).toHaveLength(1);

    transport.releaseHeldAction();
    await pending;
    expect(store.getSnapshot().actionExecution).toBeUndefined();
  });

  it('retains a safe retryable Action failure without poisoning conversation state', async () => {
    const wireCheckpoint = await checkpoint();
    const transport = new ConversationTransport(wireCheckpoint);
    transport.failAction = true;
    const store = await ReactConversationStore.open({
      conversation: conversation(wireCheckpoint),
      transport,
    });
    await store.send('生成操作界面');
    const action = {
      context: {},
      name: 'quote.refresh',
      sourceComponentId: 'refresh-button',
      surfaceId: wireCheckpoint.surfaceId,
      timestamp: '2026-08-17T08:00:00.000Z',
    };

    await expect(store.dispatchAction(action)).rejects.toThrow('SAFE_ACTION_FAILURE');
    expect(store.getSnapshot()).toMatchObject({
      actionExecution: {
        actionName: 'quote.refresh',
        errorMessage: 'SAFE_ACTION_FAILURE',
        phase: 'failed',
        sourceComponentId: 'refresh-button',
      },
      phase: 'idle',
    });

    transport.failAction = false;
    await store.dispatchAction({ ...action, timestamp: '2026-08-17T08:00:01.000Z' });
    expect(store.getSnapshot().actionExecution).toBeUndefined();
  });

  it('projects a safe structured Gateway failure into Host-owned field feedback', async () => {
    const wireCheckpoint = await checkpoint();
    const transport = new ConversationTransport(wireCheckpoint);
    transport.structuredActionFailure = true;
    const store = await ReactConversationStore.open({
      conversation: conversation(wireCheckpoint),
      transport,
    });
    await store.send('生成操作界面');
    await expect(
      store.dispatchAction({
        context: {},
        name: 'quote.refresh',
        sourceComponentId: 'refresh-button',
        surfaceId: wireCheckpoint.surfaceId,
        timestamp: '2026-08-17T08:00:00.000Z',
      }),
    ).rejects.toThrow('请检查表单内容');
    expect(store.getSnapshot().actionExecution).toMatchObject({
      errorMessage: '请检查表单内容',
      fieldErrors: { spicyLevel: ['请选择辣度'] },
      phase: 'failed',
      reasonCode: 'FOOD_CUSTOMIZATION_INCOMPLETE',
    });
  });

  it('rejects invalid local operations and records reconnect or cancel failures safely', async () => {
    const wireCheckpoint = await checkpoint();
    const transport = new ConversationTransport(wireCheckpoint);
    const store = await ReactConversationStore.open({
      conversation: conversation(wireCheckpoint),
      transport,
    });
    await expect(store.send('   ')).rejects.toThrow('CONVERSATION_MESSAGE_EMPTY');
    await expect(store.cancel()).rejects.toThrow('CONVERSATION_RUN_NOT_ACTIVE');
    transport.failSync = true;
    await expect(store.reconnect()).rejects.toThrow('SAFE_SYNC_FAILURE');
    expect(store.getSnapshot()).toMatchObject({
      errorMessage: 'SAFE_SYNC_FAILURE',
      phase: 'error',
    });

    transport.failSync = false;
    transport.holdSend = true;
    transport.failCancel = true;
    const sending = store.send('运行中');
    await expect(store.send('重复提交')).rejects.toThrow('CONVERSATION_RUN_IN_PROGRESS');
    await expect(store.cancel()).rejects.toThrow('SAFE_CANCEL_FAILURE');
    transport.releaseHeldSend();
    await sending;
  });

  it('normalizes RUN_ERROR and active reconnect state, then disposes idempotently', async () => {
    const wireCheckpoint = await checkpoint();
    const transport = new ConversationTransport(wireCheckpoint);
    const store = await ReactConversationStore.open({
      conversation: conversation(wireCheckpoint),
      transport,
    });
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    transport.setSyncResult({
      activeRunId: 'active-recovered-run',
      events: [delivered(1, { code: 'SAFE_RUN_ERROR', message: '安全错误', type: 'RUN_ERROR' })],
      historyHead: head(2),
      messages: [
        {
          body: {
            checkpointDigest: wireCheckpoint.checkpointDigest,
            kind: 'activity',
            surfaceEpoch: 1,
            surfaceId: wireCheckpoint.surfaceId,
            surfaceRevision: 1,
          },
          messageId: 'history-activity',
          role: 'assistant',
          sequence: 1,
        },
      ],
    });

    await store.reconnect();
    expect(store.getSnapshot()).toMatchObject({
      activeRunId: 'active-recovered-run',
      canCancel: true,
      phase: 'sending',
    });
    expect(store.getSnapshot().turns).toContainEqual(
      expect.objectContaining({ code: 'SAFE_RUN_ERROR', kind: 'error', text: '安全错误' }),
    );
    expect(listener).toHaveBeenCalled();
    unsubscribe();
    await store.dispose();
    await store.dispose();
    await expect(store.send('disposed')).rejects.toThrow('CONVERSATION_STORE_DISPOSED');
  });
});

describe('ConversationChatbox', () => {
  it('supports keyboard submit, duplicate suppression, Activity rendering and focus recovery', async () => {
    const wireCheckpoint = await checkpoint();
    const transport = new ConversationTransport(wireCheckpoint);
    const store = await ReactConversationStore.open({
      conversation: conversation(wireCheckpoint),
      createId: (() => {
        let id = 0;
        return (kind) => `${kind}-${++id}`;
      })(),
      transport,
    });
    const container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    act(() => {
      root?.render(
        createElement(ConversationChatbox, {
          assistantCharactersPerSecond: 0,
          activityRenderer: ({ activity }) =>
            createElement(
              'div',
              { 'data-testid': 'activity' },
              `Activity: ${activity.checkpoint.surfaceId}`,
            ),
          store,
        }),
      );
    });
    const textarea = container.querySelector('textarea');
    if (textarea === null) throw new Error('textarea missing');
    expect(
      container.querySelector<HTMLButtonElement>('button[aria-label="发送消息"]')?.disabled,
    ).toBe(true);
    act(() => {
      textarea.focus();
      enterText(textarea, '生成一个界面');
    });
    expect(container.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(
      false,
    );

    await act(async () => {
      textarea.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }));
      await Promise.resolve();
    });

    expect(transport.sendInputs).toHaveLength(1);
    expect(container.textContent).toContain('这是一个可恢复回答。');
    expect(container.querySelector('[data-testid="activity"]')?.textContent).toContain(
      wireCheckpoint.surfaceId,
    );
    expect(document.activeElement).toBe(textarea);
    expect(container.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(
      true,
    );
  });

  it('shows safe failure and reconnect controls without rendering arbitrary markup', async () => {
    const wireCheckpoint = await checkpoint();
    const transport = new ConversationTransport(wireCheckpoint);
    transport.failSend = true;
    const store = await ReactConversationStore.open({
      conversation: conversation(wireCheckpoint),
      transport,
    });
    const container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    act(() => root?.render(createElement(ConversationChatbox, { store })));
    const textarea = container.querySelector('textarea');
    if (textarea === null) throw new Error('textarea missing');
    act(() => {
      enterText(textarea, '<img src=x onerror=alert(1)>');
    });
    await act(async () => {
      textarea.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }));
      await Promise.resolve();
    });
    expect(container.querySelector('img')).toBeNull();
    expect(container.textContent).toContain('SAFE_GATEWAY_FAILURE');
    expect(
      [...container.querySelectorAll('button')].some((button) => button.textContent === '恢复会话'),
    ).toBe(true);
    const reconnect = [...container.querySelectorAll('button')].find(
      (button) => button.textContent === '恢复会话',
    );
    act(() => reconnect?.click());
    await act(() => Promise.resolve());
    expect(container.getAttribute('data-conversation-phase')).toBeNull();
  });

  it('keeps Shift+Enter local and exposes cancel through the store while a run is active', async () => {
    const wireCheckpoint = await checkpoint();
    const transport = new ConversationTransport(wireCheckpoint);
    transport.holdSend = true;
    const store = await ReactConversationStore.open({
      conversation: conversation(wireCheckpoint),
      transport,
    });
    const container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    act(() => root?.render(createElement(ConversationChatbox, { store })));
    const textarea = container.querySelector('textarea');
    if (textarea === null) throw new Error('textarea missing');
    act(() => enterText(textarea, '慢任务'));
    act(() => {
      textarea.dispatchEvent(
        new KeyboardEvent('keydown', { bubbles: true, key: 'Enter', shiftKey: true }),
      );
    });
    expect(transport.sendInputs).toHaveLength(0);

    act(() => {
      container.querySelector<HTMLButtonElement>('button[type="submit"]')?.click();
    });
    await act(() => Promise.resolve());
    const cancel = container.querySelector<HTMLButtonElement>('button[aria-label="停止生成"]');
    expect(cancel).not.toBeNull();
    expect(cancel?.closest('.a2ui-mesh-chatbox__composer-field')).not.toBeNull();
    expect(container.querySelectorAll('.a2ui-mesh-chatbox__primary-control')).toHaveLength(1);
    expect(container.querySelector('button[aria-label="发送消息"]')).toBeNull();
    act(() => {
      cancel?.click();
    });
    await act(() => Promise.resolve());
    expect(transport.cancelInputs).toHaveLength(1);
  });

  it('exposes a visible pending state, disables the composer and supports branded slots', async () => {
    const wireCheckpoint = await checkpoint();
    const transport = new ConversationTransport(wireCheckpoint);
    transport.holdSend = true;
    const store = await ReactConversationStore.open({
      conversation: conversation(wireCheckpoint),
      transport,
    });
    const container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    act(() => {
      root?.render(
        createElement(ConversationChatbox, {
          assistantCharactersPerSecond: 0,
          slots: {
            header: () => createElement('header', { 'data-testid': 'custom-header' }, '业务助手'),
            pendingIndicator: ({ label }) =>
              createElement('div', { 'data-testid': 'custom-pending', role: 'status' }, label),
          },
          store,
        }),
      );
    });
    const textarea = container.querySelector('textarea');
    if (textarea === null) throw new Error('textarea missing');
    act(() => enterText(textarea, '需要等待的请求'));
    act(() => container.querySelector<HTMLButtonElement>('button[type="submit"]')?.click());
    await act(() => Promise.resolve());

    expect(container.querySelector('[data-testid="custom-header"]')?.textContent).toBe('业务助手');
    expect(container.querySelector('[data-testid="custom-pending"]')?.textContent).toContain(
      '正在理解',
    );
    const chatbox = container.querySelector('.a2ui-mesh-chatbox');
    const timeline = container.querySelector('.a2ui-mesh-chatbox__timeline');
    const composer = container.querySelector('.a2ui-mesh-chatbox__composer');
    expect(chatbox?.firstElementChild).toBe(
      container.querySelector('[data-testid="custom-header"]'),
    );
    expect(timeline?.parentElement).toBe(chatbox);
    expect(timeline?.nextElementSibling).toBe(composer);
    expect(timeline?.getAttribute('role')).toBe('log');
    expect(timeline?.getAttribute('tabindex')).toBe('0');
    expect(textarea.disabled).toBe(true);

    transport.releaseHeldSend();
    await act(() => Promise.resolve());
    await vi.waitFor(() => expect(textarea.disabled).toBe(false));
  });

  it('progressively reveals assistant text and retries the last failed user message', async () => {
    const wireCheckpoint = await checkpoint();
    const transport = new ConversationTransport(wireCheckpoint);
    const store = await ReactConversationStore.open({
      conversation: conversation(wireCheckpoint),
      transport,
    });
    const container = document.createElement('div');
    document.body.append(container);
    root = createRoot(container);
    act(() => {
      root?.render(
        createElement(ConversationChatbox, {
          assistantCharactersPerSecond: 1_000,
          store,
        }),
      );
    });
    const textarea = container.querySelector('textarea');
    if (textarea === null) throw new Error('textarea missing');
    act(() => enterText(textarea, '生成回答'));
    await act(async () => {
      textarea.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }));
      await Promise.resolve();
    });
    expect(container.querySelector('[data-typewriter-active="true"]')).not.toBeNull();
    expect(container.querySelector('p[aria-label]')).toBeNull();
    await vi.waitFor(() => expect(container.textContent).toContain('这是一个可恢复回答。'));

    transport.failSend = true;
    act(() => enterText(textarea, '请重试'));
    await act(async () => {
      textarea.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }));
      await Promise.resolve();
    });
    const retry = [...container.querySelectorAll('button')].find(
      (button) => button.textContent === '重试发送',
    );
    expect(retry).toBeDefined();
    transport.failSend = false;
    await act(async () => {
      retry?.click();
      await Promise.resolve();
    });
    await vi.waitFor(() => expect(transport.sendInputs.at(-1)?.content).toBe('请重试'));
  });
});
