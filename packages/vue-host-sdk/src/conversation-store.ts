import type {
  HostClientAction,
  HostConversationDeliveredEvent,
  HostConversationGatewayConversation,
  HostConversationHistoryHead,
  HostConversationHistoryMessage,
  HostGatewayCancellationResult,
  HostGatewayMessageResult,
  HostGatewaySyncResult,
  JsonObject,
  WireCheckpoint,
} from '@a2ui-mesh/contracts';

export type VueConversationPhase = 'cancelling' | 'disposed' | 'error' | 'idle' | 'sending';

export interface VueConversationTextTurn {
  readonly kind: 'text';
  readonly messageId: string;
  readonly role: 'assistant' | 'system' | 'tool' | 'user';
  readonly status: 'committed' | 'failed' | 'pending' | 'streaming';
  readonly text: string;
}

export interface VueConversationActivityTurn {
  readonly checkpoint: WireCheckpoint;
  readonly kind: 'activity';
  readonly messageId: string;
  readonly role: 'assistant';
  readonly status: 'committed';
}

export interface VueConversationErrorTurn {
  readonly code?: string;
  readonly kind: 'error';
  readonly messageId: string;
  readonly role: 'system';
  readonly status: 'committed';
  readonly text: string;
}

export type VueConversationTurn =
  VueConversationActivityTurn | VueConversationErrorTurn | VueConversationTextTurn;

export interface VueConversationSnapshot {
  readonly activeRunId: string | undefined;
  readonly canCancel: boolean;
  readonly canSend: boolean;
  readonly conversationId: string;
  readonly errorMessage: string | undefined;
  readonly historyHead: HostConversationHistoryHead;
  readonly lastSeenEventSequence: number;
  readonly phase: VueConversationPhase;
  readonly registrationId: string;
  readonly threadId: string;
  readonly turns: readonly VueConversationTurn[];
}

export interface VueConversationStoreTransport {
  cancel(input: {
    readonly requestId: string;
    readonly targetRunId: string;
  }): Promise<HostGatewayCancellationResult>;
  close(): Promise<void>;
  dispatchAction(input: {
    readonly action: HostClientAction;
    readonly actionAuthority: JsonObject;
  }): Promise<{ readonly actionAuthority: JsonObject; readonly checkpoint?: WireCheckpoint }>;
  send(input: {
    readonly baseHistoryCursor: string;
    readonly content: string;
    readonly messageId: string;
    readonly platformRunId: string;
  }): Promise<HostGatewayMessageResult>;
  subscribe(onEvent: (event: HostConversationDeliveredEvent) => void): Promise<() => void>;
  sync(input: {
    readonly historyCursor: string;
    readonly lastSeenEventSequence: number;
  }): Promise<HostGatewaySyncResult>;
}

export interface VueConversationStoreOptions {
  readonly conversation: HostConversationGatewayConversation;
  readonly createId?: (kind: 'cancel' | 'message' | 'run') => string;
  readonly transport: VueConversationStoreTransport;
}

type Listener = () => void;

function defaultId(kind: 'cancel' | 'message' | 'run'): string {
  return `${kind}-${globalThis.crypto.randomUUID()}`;
}

function errorText(error: unknown): string {
  return error instanceof Error && error.message.trim().length > 0
    ? error.message
    : 'CONVERSATION_REQUEST_FAILED';
}

function replaceTurn(
  turns: readonly VueConversationTurn[],
  messageId: string,
  update: (turn: VueConversationTurn) => VueConversationTurn,
): readonly VueConversationTurn[] {
  return turns.map((turn) => (turn.messageId === messageId ? update(turn) : turn));
}

/**
 * Vue-facing authoritative conversation state with the same transport semantics as the React SDK.
 *
 * The store is intentionally framework-neutral internally. A Vue shell observes snapshots, while
 * history cursors, duplicate delivery filtering, cancellation and Activity Action authority remain
 * outside component code.
 */
export class VueConversationStore {
  readonly #createId: (kind: 'cancel' | 'message' | 'run') => string;
  readonly #listeners = new Set<Listener>();
  readonly #transport: VueConversationStoreTransport;
  #actionAuthority: JsonObject;
  #disposed = false;
  #inflightSend: Promise<void> | undefined;
  #snapshot: VueConversationSnapshot;
  #unsubscribe: (() => void) | undefined;

  private constructor(options: VueConversationStoreOptions) {
    this.#createId = options.createId ?? defaultId;
    this.#transport = options.transport;
    this.#actionAuthority = structuredClone(options.conversation.actionAuthority);
    this.#snapshot = {
      activeRunId: undefined,
      canCancel: false,
      canSend: true,
      conversationId: options.conversation.conversationId,
      errorMessage: undefined,
      historyHead: structuredClone(options.conversation.conversationHistoryHead),
      lastSeenEventSequence: 0,
      phase: 'idle',
      registrationId: options.conversation.registrationId,
      threadId: options.conversation.threadId,
      turns: [],
    };
  }

  static async open(options: VueConversationStoreOptions): Promise<VueConversationStore> {
    const store = new VueConversationStore(options);
    await store.#subscribe();
    return store;
  }

  getSnapshot = (): VueConversationSnapshot => this.#snapshot;

  subscribe = (listener: Listener): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };

  async send(contentValue: string): Promise<void> {
    this.#assertAvailable();
    const content = contentValue.trim();
    if (content.length === 0) throw new Error('CONVERSATION_MESSAGE_EMPTY');
    if (this.#inflightSend !== undefined || this.#snapshot.activeRunId !== undefined) {
      throw new Error('CONVERSATION_RUN_IN_PROGRESS');
    }
    const messageId = this.#createId('message');
    const platformRunId = this.#createId('run');
    this.#update({
      activeRunId: platformRunId,
      canCancel: true,
      canSend: false,
      errorMessage: undefined,
      phase: 'sending',
      turns: [
        ...this.#snapshot.turns,
        { kind: 'text', messageId, role: 'user', status: 'pending', text: content },
      ],
    });
    const operation = this.#send({ content, messageId, platformRunId });
    this.#inflightSend = operation;
    return operation.finally(() => {
      if (this.#inflightSend === operation) this.#inflightSend = undefined;
    });
  }

  async cancel(): Promise<void> {
    this.#assertAvailable();
    const activeRunId = this.#snapshot.activeRunId;
    if (activeRunId === undefined) throw new Error('CONVERSATION_RUN_NOT_ACTIVE');
    this.#update({ canCancel: false, canSend: false, phase: 'cancelling' });
    try {
      await this.#transport.cancel({
        requestId: this.#createId('cancel'),
        targetRunId: activeRunId,
      });
    } catch (error) {
      this.#fail(error, 'cancel');
      throw error;
    }
  }

  async reconnect(): Promise<void> {
    this.#assertAvailable();
    try {
      this.#unsubscribe?.();
      this.#unsubscribe = undefined;
      const synced = await this.#transport.sync({
        historyCursor: this.#snapshot.historyHead.cursor,
        lastSeenEventSequence: this.#snapshot.lastSeenEventSequence,
      });
      this.#mergeHistory(synced.messages);
      for (const event of synced.events) this.#applyEvent(event);
      this.#update({
        ...(synced.activeRunId === undefined ? {} : { activeRunId: synced.activeRunId }),
        canCancel: synced.activeRunId !== undefined,
        canSend: synced.activeRunId === undefined,
        errorMessage: undefined,
        historyHead: structuredClone(synced.historyHead),
        phase: synced.activeRunId === undefined ? 'idle' : 'sending',
      });
      await this.#subscribe();
    } catch (error) {
      this.#fail(error, 'reconnect');
      throw error;
    }
  }

  async dispatchAction(action: HostClientAction): Promise<void> {
    this.#assertAvailable();
    const activity = this.#snapshot.turns.findLast(
      (turn): turn is VueConversationActivityTurn =>
        turn.kind === 'activity' && turn.checkpoint.surfaceId === action.surfaceId,
    );
    if (activity === undefined) throw new Error('ACTION_TARGETS_STALE_ACTIVITY');
    const result = await this.#transport.dispatchAction({
      action,
      actionAuthority: structuredClone(this.#actionAuthority),
    });
    this.#actionAuthority = structuredClone(result.actionAuthority);
    if (result.checkpoint === undefined) return;
    const checkpoint = result.checkpoint;
    this.#update({
      turns: replaceTurn(this.#snapshot.turns, activity.messageId, (turn) =>
        turn.kind === 'activity' ? { ...turn, checkpoint: structuredClone(checkpoint) } : turn,
      ),
    });
  }

  async dispose(): Promise<void> {
    if (this.#disposed) return;
    this.#disposed = true;
    this.#unsubscribe?.();
    this.#unsubscribe = undefined;
    try {
      await this.#inflightSend;
    } catch {
      // The send caller observes the failure; disposal must still release the transport.
    }
    await this.#transport.close();
    this.#update({
      activeRunId: undefined,
      canCancel: false,
      canSend: false,
      phase: 'disposed',
    });
    this.#listeners.clear();
  }

  async #send(input: {
    readonly content: string;
    readonly messageId: string;
    readonly platformRunId: string;
  }): Promise<void> {
    try {
      const result = await this.#transport.send({
        baseHistoryCursor: this.#snapshot.historyHead.cursor,
        ...input,
      });
      for (const event of result.events) this.#applyEvent(event);
      const failed = result.status === 'error';
      this.#update({
        activeRunId: undefined,
        canCancel: false,
        canSend: true,
        historyHead: structuredClone(result.historyHead),
        phase: failed ? 'error' : 'idle',
        turns: replaceTurn(this.#snapshot.turns, input.messageId, (turn) =>
          turn.kind === 'text' ? { ...turn, status: failed ? 'failed' : 'committed' } : turn,
        ),
      });
    } catch (error) {
      this.#update({
        activeRunId: undefined,
        canCancel: false,
        canSend: true,
        errorMessage: errorText(error),
        phase: 'error',
        turns: replaceTurn(this.#snapshot.turns, input.messageId, (turn) =>
          turn.kind === 'text' ? { ...turn, status: 'failed' } : turn,
        ),
      });
      throw error;
    }
  }

  #applyEvent(delivery: HostConversationDeliveredEvent): void {
    if (delivery.deliverySequence <= this.#snapshot.lastSeenEventSequence) return;
    const event = delivery.event;
    let turns = this.#snapshot.turns;
    let activeRunId = this.#snapshot.activeRunId;
    let phase = this.#snapshot.phase;
    let errorMessage = this.#snapshot.errorMessage;
    switch (event.type) {
      case 'RUN_STARTED':
        activeRunId = event.runId;
        phase = 'sending';
        break;
      case 'TEXT_MESSAGE_START':
        if (!turns.some((turn) => turn.messageId === event.messageId)) {
          turns = [
            ...turns,
            {
              kind: 'text',
              messageId: event.messageId,
              role: event.role,
              status: 'streaming',
              text: '',
            },
          ];
        }
        break;
      case 'TEXT_MESSAGE_CONTENT':
        turns = replaceTurn(turns, event.messageId, (turn) =>
          turn.kind === 'text'
            ? { ...turn, status: 'streaming', text: turn.text + event.delta }
            : turn,
        );
        break;
      case 'TEXT_MESSAGE_END':
        turns = replaceTurn(turns, event.messageId, (turn) =>
          turn.kind === 'text' ? { ...turn, status: 'committed' } : turn,
        );
        break;
      case 'ACTIVITY_SNAPSHOT':
        if (delivery.checkpoint === undefined) {
          const code = 'ACTIVITY_CHECKPOINT_MISSING';
          turns = [...turns, this.#errorTurn(code, code)];
          errorMessage = code;
          phase = 'error';
          break;
        }
        turns = turns.filter((turn) => turn.messageId !== event.messageId);
        turns = [
          ...turns,
          {
            checkpoint: structuredClone(delivery.checkpoint),
            kind: 'activity',
            messageId: event.messageId,
            role: 'assistant',
            status: 'committed',
          },
        ];
        if (delivery.actionAuthority !== undefined) {
          this.#actionAuthority = structuredClone(delivery.actionAuthority);
        }
        break;
      case 'RUN_FINISHED':
        activeRunId = undefined;
        phase = 'idle';
        break;
      case 'RUN_ERROR':
        activeRunId = undefined;
        errorMessage = event.code ?? event.message;
        phase = 'error';
        turns = [...turns, this.#errorTurn(event.code ?? 'RUN_ERROR', event.message, event.code)];
        break;
    }
    this.#update({
      activeRunId,
      canCancel: activeRunId !== undefined && phase !== 'cancelling',
      canSend: activeRunId === undefined,
      errorMessage,
      lastSeenEventSequence: delivery.deliverySequence,
      phase,
      turns,
    });
  }

  #mergeHistory(messages: readonly HostConversationHistoryMessage[]): void {
    let turns = this.#snapshot.turns;
    for (const message of messages) {
      if (message.body.kind !== 'text') continue;
      const text = message.body.text;
      const existing = turns.find((turn) => turn.messageId === message.messageId);
      if (existing === undefined) {
        turns = [
          ...turns,
          {
            kind: 'text',
            messageId: message.messageId,
            role: message.role,
            status: 'committed',
            text,
          },
        ];
      } else {
        turns = replaceTurn(turns, message.messageId, (turn) =>
          turn.kind === 'text' ? { ...turn, status: 'committed', text } : turn,
        );
      }
    }
    this.#update({ turns });
  }

  async #subscribe(): Promise<void> {
    this.#unsubscribe = await this.#transport.subscribe((event) => this.#applyEvent(event));
  }

  #fail(error: unknown, operation: string): void {
    const message = errorText(error);
    this.#update({
      activeRunId: undefined,
      canCancel: false,
      canSend: true,
      errorMessage: message,
      phase: 'error',
      turns: [...this.#snapshot.turns, this.#errorTurn(`${operation}-error`, message)],
    });
  }

  #errorTurn(messageId: string, text: string, code?: string): VueConversationErrorTurn {
    return {
      ...(code === undefined ? {} : { code }),
      kind: 'error',
      messageId,
      role: 'system',
      status: 'committed',
      text,
    };
  }

  #assertAvailable(): void {
    if (this.#disposed) throw new Error('CONVERSATION_STORE_DISPOSED');
  }

  #update(patch: Partial<VueConversationSnapshot>): void {
    this.#snapshot = Object.freeze({ ...this.#snapshot, ...patch });
    for (const listener of this.#listeners) listener();
  }
}
