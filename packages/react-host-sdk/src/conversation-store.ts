import type {
  HostConversationDeliveredEvent,
  HostConversationGatewayConversation,
  HostConversationHistoryHead,
  HostConversationHistoryMessage,
  HostGatewayCancellationResult,
  HostGatewayMessageResult,
  HostGatewaySyncResult,
  HostConversationRunStage,
  ActionExecutionState,
  JsonObject,
  WireCheckpoint,
} from '@a2ui-mesh/contracts';
import type { MeshClientAction } from '@a2ui-mesh/react-antd';
import { HostActionResponseError } from './conversation-http.js';

export type ReactConversationPhase = 'cancelling' | 'disposed' | 'error' | 'idle' | 'sending';

/**
 * Ephemeral host-owned execution state for one A2UI Action.
 *
 * This state never comes from UiPlan or component props. Renderers may use it to present progress
 * and errors, while the Host remains the authority that prevents duplicate submissions.
 */
export type ReactActionExecutionState = ActionExecutionState;

export interface ReactConversationTextTurn {
  readonly kind: 'text';
  readonly messageId: string;
  readonly role: 'assistant' | 'system' | 'tool' | 'user';
  readonly status: 'committed' | 'failed' | 'pending' | 'streaming';
  readonly text: string;
}

export interface ReactConversationActivityTurn {
  readonly checkpoint: WireCheckpoint;
  readonly kind: 'activity';
  readonly messageId: string;
  readonly role: 'assistant';
  readonly status: 'committed';
}

export interface ReactConversationErrorTurn {
  readonly code?: string;
  readonly kind: 'error';
  readonly messageId: string;
  readonly role: 'system';
  readonly status: 'committed';
  readonly text: string;
}

export type ReactConversationTurn =
  ReactConversationActivityTurn | ReactConversationErrorTurn | ReactConversationTextTurn;

export interface ReactConversationSnapshot {
  readonly actionExecution: ReactActionExecutionState | undefined;
  readonly activeRunId: string | undefined;
  readonly canCancel: boolean;
  readonly canSend: boolean;
  readonly conversationId: string;
  readonly errorMessage: string | undefined;
  readonly historyHead: HostConversationHistoryHead;
  readonly lastSeenEventSequence: number;
  readonly phase: ReactConversationPhase;
  readonly registrationId: string;
  readonly runStage: HostConversationRunStage | undefined;
  readonly threadId: string;
  readonly turns: readonly ReactConversationTurn[];
}

export interface ReactConversationStoreTransport {
  cancel(input: {
    readonly requestId: string;
    readonly targetRunId: string;
  }): Promise<HostGatewayCancellationResult>;
  close(): Promise<void>;
  dispatchAction(input: {
    readonly action: MeshClientAction;
    readonly actionAuthority: JsonObject;
  }): Promise<{
    readonly actionAuthority: JsonObject;
    readonly checkpoint?: WireCheckpoint;
  }>;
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

export interface ReactConversationStoreOptions {
  readonly conversation: HostConversationGatewayConversation;
  readonly createId?: (kind: 'cancel' | 'message' | 'run') => string;
  readonly transport: ReactConversationStoreTransport;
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
  turns: readonly ReactConversationTurn[],
  messageId: string,
  update: (turn: ReactConversationTurn) => ReactConversationTurn,
): readonly ReactConversationTurn[] {
  return turns.map((turn) => (turn.messageId === messageId ? update(turn) : turn));
}

/**
 * Framework-neutral authoritative state for one Chatbox conversation.
 *
 * Custom shells receive this store rather than the Gateway. That keeps idempotency keys, history
 * cursors, event de-duplication, cancellation and fail-closed Activity handling identical across
 * the default shell and any host-owned visual replacement.
 */
export class ReactConversationStore {
  readonly #createId: (kind: 'cancel' | 'message' | 'run') => string;
  readonly #listeners = new Set<Listener>();
  readonly #transport: ReactConversationStoreTransport;
  #actionAuthority: JsonObject;
  #disposed = false;
  #inflightAction: Promise<void> | undefined;
  #inflightSend: Promise<void> | undefined;
  #snapshot: ReactConversationSnapshot;
  #unsubscribe: (() => void) | undefined;

  private constructor(options: ReactConversationStoreOptions) {
    this.#createId = options.createId ?? defaultId;
    this.#transport = options.transport;
    this.#actionAuthority = structuredClone(options.conversation.actionAuthority);
    this.#snapshot = {
      actionExecution: undefined,
      activeRunId: undefined,
      canCancel: false,
      canSend: true,
      conversationId: options.conversation.conversationId,
      errorMessage: undefined,
      historyHead: structuredClone(options.conversation.conversationHistoryHead),
      lastSeenEventSequence: 0,
      phase: 'idle',
      registrationId: options.conversation.registrationId,
      runStage: undefined,
      threadId: options.conversation.threadId,
      turns: [],
    };
  }

  static async open(options: ReactConversationStoreOptions): Promise<ReactConversationStore> {
    const store = new ReactConversationStore(options);
    await store.#subscribe();
    return store;
  }

  getSnapshot = (): ReactConversationSnapshot => this.#snapshot;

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
      runStage: 'understanding',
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

  /** Replays the last safely retained failed user message with fresh message and Run identities. */
  async retryLastMessage(): Promise<void> {
    this.#assertAvailable();
    const failedTurn = this.#snapshot.turns.findLast(
      (turn): turn is ReactConversationTextTurn =>
        turn.kind === 'text' && turn.role === 'user' && turn.status === 'failed',
    );
    if (failedTurn === undefined) throw new Error('CONVERSATION_FAILED_MESSAGE_NOT_FOUND');
    await this.send(failedTurn.text);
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
        ...(synced.activeRunId === undefined
          ? { activeRunId: undefined }
          : { activeRunId: synced.activeRunId }),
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

  async dispatchAction(action: MeshClientAction): Promise<void> {
    this.#assertAvailable();
    if (this.#inflightAction !== undefined) throw new Error('ACTION_IN_PROGRESS');
    const activity = this.#snapshot.turns.findLast(
      (turn): turn is ReactConversationActivityTurn =>
        turn.kind === 'activity' && turn.checkpoint.surfaceId === action.surfaceId,
    );
    if (activity === undefined) throw new Error('ACTION_TARGETS_STALE_ACTIVITY');
    const execution = {
      actionName: action.name,
      phase: 'submitting' as const,
      sourceComponentId: action.sourceComponentId,
      surfaceId: action.surfaceId,
      timestamp: action.timestamp,
    };
    this.#update({ actionExecution: execution });
    const operation = this.#dispatchAction(action, activity, execution);
    this.#inflightAction = operation;
    return operation.finally(() => {
      if (this.#inflightAction === operation) this.#inflightAction = undefined;
    });
  }

  async dispose(): Promise<void> {
    if (this.#disposed) return;
    this.#disposed = true;
    this.#unsubscribe?.();
    this.#unsubscribe = undefined;
    try {
      await this.#inflightAction;
    } catch {
      // The Action caller owns the request error; disposal still closes the host conversation.
    }
    try {
      await this.#inflightSend;
    } catch {
      // The caller of send owns the request error; disposal still closes the host conversation.
    }
    await this.#transport.close();
    this.#update({
      actionExecution: undefined,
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
        runStage: undefined,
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
        runStage: undefined,
        turns: replaceTurn(this.#snapshot.turns, input.messageId, (turn) =>
          turn.kind === 'text' ? { ...turn, status: 'failed' } : turn,
        ),
      });
      throw error;
    }
  }

  async #dispatchAction(
    action: MeshClientAction,
    activity: ReactConversationActivityTurn,
    execution: Extract<ReactActionExecutionState, { readonly phase: 'submitting' }>,
  ): Promise<void> {
    try {
      const result = await this.#transport.dispatchAction({
        action,
        actionAuthority: structuredClone(this.#actionAuthority),
      });
      this.#actionAuthority = structuredClone(result.actionAuthority);
      const checkpoint = result.checkpoint;
      this.#update({
        actionExecution: undefined,
        ...(checkpoint === undefined
          ? {}
          : {
              turns: replaceTurn(this.#snapshot.turns, activity.messageId, (turn) =>
                turn.kind === 'activity'
                  ? { ...turn, checkpoint: structuredClone(checkpoint) }
                  : turn,
              ),
            }),
      });
    } catch (error) {
      const failure = error instanceof HostActionResponseError ? error.failure : undefined;
      this.#update({
        actionExecution: {
          ...execution,
          errorMessage: failure?.publicMessage ?? errorText(error),
          ...(failure?.fieldErrors === undefined ? {} : { fieldErrors: failure.fieldErrors }),
          phase: 'failed',
          ...(failure === undefined ? {} : { reasonCode: failure.reasonCode }),
        },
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
    let runStage = delivery.runStage?.stage ?? this.#snapshot.runStage;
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
        runStage = undefined;
        break;
      case 'RUN_ERROR':
        activeRunId = undefined;
        errorMessage = event.code ?? event.message;
        phase = 'error';
        runStage = undefined;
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
      runStage,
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
      runStage: undefined,
      turns: [...this.#snapshot.turns, this.#errorTurn(`${operation}-error`, message)],
    });
  }

  #errorTurn(messageId: string, text: string, code?: string): ReactConversationErrorTurn {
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

  #update(patch: Partial<ReactConversationSnapshot>): void {
    this.#snapshot = Object.freeze({ ...this.#snapshot, ...patch });
    for (const listener of this.#listeners) listener();
  }
}
