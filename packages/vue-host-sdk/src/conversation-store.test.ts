// @vitest-environment jsdom

import {
  digestCheckpointOperations,
  type A2uiServerMessage,
  type HostConversationDeliveredEvent,
  type HostConversationGatewayConversation,
  type HostConversationHistoryHead,
  type HostGatewaySyncResult,
  type JsonObject,
  type WireCheckpoint,
} from '@a2ui-mesh/contracts';
import { createApp, nextTick, type App } from 'vue';
import { afterEach, describe, expect, it } from 'vitest';

import {
  VueConversationChatbox,
  type VueConversationActivityRenderInput,
} from './conversation-chatbox.js';
import { VueConversationStore, type VueConversationStoreTransport } from './conversation-store.js';

async function checkpoint(): Promise<WireCheckpoint> {
  const surfaceId = 'vue-conversation-surface';
  const operations: A2uiServerMessage[] = [
    {
      version: 'v0.9',
      createSurface: {
        catalogId: 'urn:a2ui-mesh:catalog:react-antd:wire-a:1',
        sendDataModel: false,
        surfaceId,
      },
    },
    {
      version: 'v0.9',
      updateComponents: {
        components: [
          { id: 'root', component: 'Column', children: ['title'] },
          { id: 'title', component: 'Text', text: { path: '/title' } },
        ],
        surfaceId,
      },
    },
    { version: 'v0.9', updateDataModel: { path: '/', surfaceId, value: { title: 'Vue' } } },
  ];
  return {
    catalogId: 'urn:a2ui-mesh:catalog:react-antd:wire-a:1',
    checkpointDigest: await digestCheckpointOperations(operations),
    operations,
    surfaceEpoch: 1,
    surfaceId,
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

function conversation(wireCheckpoint: WireCheckpoint): HostConversationGatewayConversation {
  return {
    actionAuthority: { revision: 1 },
    checkpoint: wireCheckpoint,
    conversationHistoryHead: head(),
    conversationId: 'vue-conversation',
    entrypointId: 'vue-entrypoint',
    registrationId: 'vue-registration',
    resolvedPresentation: {
      colorScheme: 'light',
      density: 'comfortable',
      locale: 'zh-CN',
      localizationProfilePayloadDigest: '1'.repeat(64),
      themeProfilePayloadDigest: '2'.repeat(64),
      timeZone: 'Asia/Shanghai',
    },
    threadId: 'vue-thread',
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

class VueConversationTransport implements VueConversationStoreTransport {
  readonly actionAuthorities: JsonObject[] = [];
  readonly cancelRuns: string[] = [];
  readonly sends: string[] = [];
  closeCount = 0;
  failSend = false;
  failSync = false;
  holdSend = false;
  omitActionCheckpoint = false;
  readonly #checkpoint: WireCheckpoint;
  #listener: ((event: HostConversationDeliveredEvent) => void) | undefined;
  #release?: () => void;
  #syncResult: HostGatewaySyncResult = { events: [], historyHead: head(), messages: [] };

  constructor(wireCheckpoint: WireCheckpoint) {
    this.#checkpoint = wireCheckpoint;
  }

  cancel(input: { readonly targetRunId: string }) {
    this.cancelRuns.push(input.targetRunId);
    this.#release?.();
    return Promise.resolve({ platformRunId: input.targetRunId, status: 'accepted' as const });
  }

  close() {
    this.closeCount += 1;
    return Promise.resolve();
  }

  dispatchAction(input: { readonly actionAuthority: JsonObject }) {
    this.actionAuthorities.push(structuredClone(input.actionAuthority));
    return Promise.resolve({
      actionAuthority: { revision: 2 },
      ...(this.omitActionCheckpoint ? {} : { checkpoint: this.#checkpoint }),
    });
  }

  async send(input: {
    readonly content: string;
    readonly messageId: string;
    readonly platformRunId: string;
  }) {
    this.sends.push(input.content);
    if (this.failSend) throw new Error('SAFE_GATEWAY_FAILURE');
    if (this.holdSend) await new Promise<void>((resolve) => (this.#release = resolve));
    const assistantId = `${input.messageId}-assistant`;
    const events = [
      delivered(1, { runId: input.platformRunId, threadId: 'vue-thread', type: 'RUN_STARTED' }),
      delivered(2, {
        messageId: assistantId,
        role: 'assistant',
        type: 'TEXT_MESSAGE_START',
      }),
      delivered(3, {
        delta: 'Vue 可恢复回答',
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
        threadId: 'vue-thread',
        type: 'RUN_FINISHED',
      }),
    ];
    for (const event of events) this.#listener?.(event);
    return {
      events,
      historyHead: head(1),
      platformRunId: input.platformRunId,
      status: this.holdSend ? ('cancelled' as const) : ('finished' as const),
    };
  }

  subscribe(listener: (event: HostConversationDeliveredEvent) => void) {
    this.#listener = listener;
    return Promise.resolve(() => {
      if (this.#listener === listener) this.#listener = undefined;
    });
  }

  sync(): Promise<HostGatewaySyncResult> {
    if (this.failSync) return Promise.reject(new Error('SAFE_SYNC_FAILURE'));
    return Promise.resolve(this.#syncResult);
  }

  setSyncResult(result: HostGatewaySyncResult): void {
    this.#syncResult = result;
  }
}

let app: App | undefined;

afterEach(() => {
  app?.unmount();
  app = undefined;
  document.body.replaceChildren();
});

describe('VueConversationStore', () => {
  it('streams, deduplicates, retains validated Activity and dispatches with latest authority', async () => {
    const wireCheckpoint = await checkpoint();
    const transport = new VueConversationTransport(wireCheckpoint);
    let sequence = 0;
    const store = await VueConversationStore.open({
      conversation: conversation(wireCheckpoint),
      createId: (kind) => `${kind}-${++sequence}`,
      transport,
    });

    await store.send('  生成 Vue 界面  ');

    expect(transport.sends).toEqual(['生成 Vue 界面']);
    expect(store.getSnapshot()).toMatchObject({
      lastSeenEventSequence: 6,
      phase: 'idle',
    });
    expect(store.getSnapshot().turns.map((turn) => turn.kind)).toEqual([
      'text',
      'text',
      'activity',
    ]);
    await store.dispatchAction({
      context: {},
      name: 'continue',
      sourceComponentId: 'button',
      surfaceId: wireCheckpoint.surfaceId,
      timestamp: '2026-08-15T10:00:00.000Z',
    });
    transport.omitActionCheckpoint = true;
    await store.dispatchAction({
      context: {},
      name: 'continue',
      sourceComponentId: 'button',
      surfaceId: wireCheckpoint.surfaceId,
      timestamp: '2026-08-15T10:00:00.000Z',
    });
    expect(transport.actionAuthorities).toEqual([{ revision: 7 }, { revision: 2 }]);
    await store.dispose();
    await store.dispose();
    expect(transport.closeCount).toBe(1);
  });

  it('recovers committed history, active Run state and fails closed on unsafe Activity', async () => {
    const wireCheckpoint = await checkpoint();
    const transport = new VueConversationTransport(wireCheckpoint);
    const store = await VueConversationStore.open({
      conversation: conversation(wireCheckpoint),
      transport,
    });
    transport.setSyncResult({
      activeRunId: 'recovered-run',
      events: [
        delivered(1, {
          activityType: 'a2ui-surface',
          content: { a2ui_operations: wireCheckpoint.operations },
          messageId: 'unsafe-activity',
          replace: true,
          type: 'ACTIVITY_SNAPSHOT',
        }),
      ],
      historyHead: head(2),
      messages: [
        {
          body: { kind: 'text', text: '恢复的消息' },
          messageId: 'history-message',
          role: 'assistant',
          sequence: 1,
        },
      ],
    });

    await store.reconnect();

    expect(store.getSnapshot()).toMatchObject({
      activeRunId: 'recovered-run',
      historyHead: head(2),
      phase: 'sending',
    });
    expect(store.getSnapshot().turns).toContainEqual(
      expect.objectContaining({ kind: 'error', text: 'ACTIVITY_CHECKPOINT_MISSING' }),
    );
    expect(store.getSnapshot().turns).toContainEqual(
      expect.objectContaining({ kind: 'text', text: '恢复的消息' }),
    );
  });

  it('cancels an active Run and records reconnect failures without leaking transport details', async () => {
    const wireCheckpoint = await checkpoint();
    const transport = new VueConversationTransport(wireCheckpoint);
    transport.holdSend = true;
    let sequence = 0;
    const store = await VueConversationStore.open({
      conversation: conversation(wireCheckpoint),
      createId: (kind) => `${kind}-${++sequence}`,
      transport,
    });
    const sending = store.send('慢任务');
    await store.cancel();
    await sending;
    expect(transport.cancelRuns).toEqual(['run-2']);
    transport.failSync = true;
    await expect(store.reconnect()).rejects.toThrow('SAFE_SYNC_FAILURE');
    expect(store.getSnapshot()).toMatchObject({
      errorMessage: 'SAFE_SYNC_FAILURE',
      phase: 'error',
    });
  });

  it('rejects blank, concurrent, stale Action and disposed operations', async () => {
    const wireCheckpoint = await checkpoint();
    const transport = new VueConversationTransport(wireCheckpoint);
    transport.holdSend = true;
    const store = await VueConversationStore.open({
      conversation: conversation(wireCheckpoint),
      transport,
    });
    await expect(store.send('   ')).rejects.toThrow('CONVERSATION_MESSAGE_EMPTY');
    await expect(store.cancel()).rejects.toThrow('CONVERSATION_RUN_NOT_ACTIVE');
    await expect(
      store.dispatchAction({
        context: {},
        name: 'invalid',
        sourceComponentId: 'missing',
        surfaceId: 'unknown',
        timestamp: '2026-08-15T10:00:00.000Z',
      }),
    ).rejects.toThrow('ACTION_TARGETS_STALE_ACTIVITY');
    const sending = store.send('运行中');
    await expect(store.send('重复')).rejects.toThrow('CONVERSATION_RUN_IN_PROGRESS');
    await store.cancel();
    await sending;
    await store.dispose();
    await expect(store.send('disposed')).rejects.toThrow('CONVERSATION_STORE_DISPOSED');
  });
});

describe('VueConversationChatbox', () => {
  it('provides accessible keyboard submit and renders an Activity inside the conversation timeline', async () => {
    const wireCheckpoint = await checkpoint();
    const transport = new VueConversationTransport(wireCheckpoint);
    const store = await VueConversationStore.open({
      conversation: conversation(wireCheckpoint),
      transport,
    });
    const host = document.createElement('main');
    document.body.append(host);
    app = createApp(VueConversationChatbox, {
      activityRenderer: ({ activity }: VueConversationActivityRenderInput) =>
        `Activity:${activity.checkpoint.surfaceId}`,
      store,
    });
    app.mount(host);
    await nextTick();
    const textarea = host.querySelector<HTMLTextAreaElement>('textarea');
    if (textarea === null) throw new Error('Vue Chatbox textarea missing');
    textarea.value = '生成对话界面';
    textarea.dispatchEvent(new InputEvent('input', { bubbles: true }));
    await nextTick();
    textarea.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }));
    await nextTick();
    await new Promise((resolve) => setTimeout(resolve, 0));
    await nextTick();

    expect(host.getAttribute('aria-label')).toBeNull();
    expect(host.querySelector('[aria-label="AI conversation"]')).not.toBeNull();
    expect(host.textContent).toContain('Vue 可恢复回答');
    expect(host.textContent).toContain(`Activity:${wireCheckpoint.surfaceId}`);
    expect(transport.sends).toEqual(['生成对话界面']);
  });

  it('keeps Shift+Enter local and exposes safe reconnect controls after send failure', async () => {
    const wireCheckpoint = await checkpoint();
    const transport = new VueConversationTransport(wireCheckpoint);
    transport.failSend = true;
    const store = await VueConversationStore.open({
      conversation: conversation(wireCheckpoint),
      transport,
    });
    const host = document.createElement('main');
    document.body.append(host);
    app = createApp(VueConversationChatbox, { store });
    app.mount(host);
    await nextTick();
    const textarea = host.querySelector<HTMLTextAreaElement>('textarea');
    if (textarea === null) throw new Error('Vue Chatbox textarea missing');
    textarea.value = '<img src=x onerror=alert(1)>';
    textarea.dispatchEvent(new InputEvent('input', { bubbles: true }));
    await nextTick();
    textarea.dispatchEvent(
      new KeyboardEvent('keydown', { bubbles: true, key: 'Enter', shiftKey: true }),
    );
    await nextTick();
    expect(transport.sends).toHaveLength(0);
    textarea.dispatchEvent(new KeyboardEvent('keydown', { bubbles: true, key: 'Enter' }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    await nextTick();
    expect(host.querySelector('img')).toBeNull();
    expect(host.textContent).toContain('SAFE_GATEWAY_FAILURE');
    const reconnect = [...host.querySelectorAll('button')].find(
      (button) => button.textContent === '重新连接',
    );
    expect(reconnect).toBeDefined();
    reconnect?.click();
    await nextTick();
  });
});
