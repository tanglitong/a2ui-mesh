import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
} from 'react';

import type {
  ReactConversationActivityTurn,
  ReactConversationSnapshot,
  ReactConversationStore,
  ReactConversationTextTurn,
} from './conversation-store.js';

export interface ConversationActivityRenderInput {
  readonly actionExecution: ReactConversationSnapshot['actionExecution'];
  readonly activity: ReactConversationActivityTurn;
  readonly dispatchAction: ReactConversationStore['dispatchAction'];
}

export interface ConversationTextTurnRenderInput {
  readonly displayText: string;
  readonly isAnimating: boolean;
  readonly turn: ReactConversationTextTurn;
}

export interface ConversationPendingRenderInput {
  readonly label: string;
  readonly snapshot: ReactConversationSnapshot;
  readonly stage: 'cancelling' | 'generating' | 'thinking';
}

export interface ConversationComposerRenderInput {
  readonly canCancel: boolean;
  readonly canRetry: boolean;
  readonly disabled: boolean;
  readonly draft: string;
  readonly inputRef: RefObject<HTMLTextAreaElement | null>;
  readonly onCancel: () => void;
  readonly onDraftChange: (value: string) => void;
  readonly onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  readonly onRetry: () => void;
  readonly onSubmit: (event?: FormEvent) => void;
  readonly placeholder: string;
  readonly snapshot: ReactConversationSnapshot;
  readonly statusText: string;
}

/**
 * Presentation slots for branded shells that still reuse the authoritative conversation state.
 * A host needing complete visual ownership can subscribe to ReactConversationStore directly.
 */
export interface ConversationChatboxSlots {
  readonly composer?: (input: ConversationComposerRenderInput) => ReactNode;
  readonly header?: (snapshot: ReactConversationSnapshot) => ReactNode;
  readonly pendingIndicator?: (input: ConversationPendingRenderInput) => ReactNode;
  readonly textTurn?: (input: ConversationTextTurnRenderInput) => ReactNode;
}

export interface ConversationChatboxProps {
  readonly activityRenderer?: (input: ConversationActivityRenderInput) => ReactNode;
  readonly assistantCharactersPerSecond?: number;
  readonly className?: string;
  readonly emptyState?: ReactNode;
  readonly placeholder?: string;
  readonly slots?: ConversationChatboxSlots;
  readonly store: ReactConversationStore;
}

function prefersReducedMotion(): boolean {
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

function statusFor(snapshot: ReactConversationSnapshot): ConversationPendingRenderInput {
  if (snapshot.phase === 'cancelling') {
    return { label: '正在停止生成…', snapshot, stage: 'cancelling' };
  }
  const lastTurn = snapshot.turns.at(-1);
  const isGenerating = lastTurn?.kind === 'text' && lastTurn.status === 'streaming';
  const labels = {
    understanding: '正在理解你的请求…',
    calling_tool: '正在查询业务数据…',
    assembling_data: '正在整理授权数据…',
    planning_ui: '正在生成界面…',
    publishing: '正在发布界面…',
  } as const;
  return {
    label:
      snapshot.runStage === undefined
        ? isGenerating
          ? '正在组织回答并生成界面…'
          : '正在理解你的请求…'
        : labels[snapshot.runStage],
    snapshot,
    stage: isGenerating ? 'generating' : 'thinking',
  };
}

function ProgressiveAssistantText({
  charactersPerSecond,
  render,
  turn,
}: {
  readonly charactersPerSecond: number;
  readonly render?: ConversationChatboxSlots['textTurn'];
  readonly turn: ReactConversationTextTurn;
}) {
  const shouldAnimate =
    turn.role === 'assistant' && charactersPerSecond > 0 && !prefersReducedMotion();
  const [visibleLength, setVisibleLength] = useState(() => (shouldAnimate ? 0 : turn.text.length));

  useEffect(() => {
    if (!shouldAnimate) {
      setVisibleLength(turn.text.length);
      return;
    }
    setVisibleLength((current) => Math.min(current, turn.text.length));
    const interval = globalThis.setInterval(() => {
      setVisibleLength((current) => {
        if (current >= turn.text.length) {
          globalThis.clearInterval(interval);
          return current;
        }
        const step = Math.max(1, Math.ceil(charactersPerSecond / 20));
        return Math.min(turn.text.length, current + step);
      });
    }, 50);
    return () => globalThis.clearInterval(interval);
  }, [charactersPerSecond, shouldAnimate, turn.text]);

  const displayText = turn.text.slice(0, visibleLength);
  const isAnimating = visibleLength < turn.text.length;
  if (render !== undefined) return render({ displayText, isAnimating, turn });

  return (
    <p data-typewriter-active={isAnimating || undefined}>
      <span
        style={{
          border: 0,
          clip: 'rect(0 0 0 0)',
          clipPath: 'inset(50%)',
          height: 1,
          margin: -1,
          overflow: 'hidden',
          padding: 0,
          position: 'absolute',
          whiteSpace: 'nowrap',
          width: 1,
        }}
      >
        {turn.text}
      </span>
      <span aria-hidden="true">{displayText}</span>
      {isAnimating ? <span aria-hidden="true" className="a2ui-mesh-chatbox__caret" /> : null}
    </p>
  );
}

function DefaultPendingIndicator({ label, stage }: ConversationPendingRenderInput) {
  return (
    <article
      aria-label={label}
      aria-live="polite"
      className="a2ui-mesh-chatbox__turn a2ui-mesh-chatbox__turn--assistant a2ui-mesh-chatbox__turn--pending"
      data-pending-stage={stage}
      role="status"
    >
      <span className="a2ui-mesh-chatbox__role">助手</span>
      <span className="a2ui-mesh-chatbox__thinking-copy">{label}</span>
      <span aria-hidden="true" className="a2ui-mesh-chatbox__thinking-dots">
        <i />
        <i />
        <i />
      </span>
    </article>
  );
}

function SendIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20">
      <path d="M10 15V5m0 0L6.5 8.5M10 5l3.5 3.5" />
    </svg>
  );
}

function StopIcon() {
  return (
    <svg aria-hidden="true" viewBox="0 0 20 20">
      <rect height="8" rx="1.5" width="8" x="6" y="6" />
    </svg>
  );
}

/**
 * Default accessible shell for a ConversationStore.
 *
 * It accepts no Gateway, API client or model callback. Hosts may style it, replace individual
 * slots, or build a custom shell on the exported headless store. Submission, cursor recovery,
 * cancellation, retry and Action dispatch remain store-owned in every mode.
 */
export function ConversationChatbox({
  activityRenderer,
  assistantCharactersPerSecond = 48,
  className,
  emptyState = '输入一条消息开始对话',
  placeholder = '输入消息，Enter 发送，Shift+Enter 换行',
  slots,
  store,
}: ConversationChatboxProps) {
  const snapshot = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const [draft, setDraft] = useState('');
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const timelineRef = useRef<HTMLDivElement>(null);
  const dispatchAction = useCallback(
    (...input: Parameters<ReactConversationStore['dispatchAction']>) =>
      store.dispatchAction(...input),
    [store],
  );

  useEffect(() => {
    const timeline = timelineRef.current;
    if (timeline === null) return;
    if (typeof timeline.scrollTo === 'function') {
      timeline.scrollTo({ behavior: 'smooth', top: timeline.scrollHeight });
    } else {
      // jsdom and older embedded WebViews expose scrollTop but not Element.scrollTo.
      timeline.scrollTop = timeline.scrollHeight;
    }
  }, [snapshot.phase, snapshot.turns]);

  const submit = async (event?: FormEvent) => {
    event?.preventDefault();
    const content = draft.trim();
    if (content.length === 0 || !snapshot.canSend) return;
    setDraft('');
    try {
      await store.send(content);
    } catch {
      // Safe error state belongs to the store; render code never receives raw transport details.
    } finally {
      inputRef.current?.focus();
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing) return;
    event.preventDefault();
    void submit();
  };
  const isPending = snapshot.phase === 'sending' || snapshot.phase === 'cancelling';
  const status = isPending ? statusFor(snapshot) : undefined;
  const statusText = status?.label ?? snapshot.errorMessage ?? '';
  const canRetry =
    snapshot.phase === 'error' &&
    snapshot.turns.some(
      (turn) => turn.kind === 'text' && turn.role === 'user' && turn.status === 'failed',
    );
  const composerInput: ConversationComposerRenderInput = {
    canCancel: snapshot.canCancel,
    canRetry,
    disabled: !snapshot.canSend,
    draft,
    inputRef,
    onCancel: () => void store.cancel().catch(() => undefined),
    onDraftChange: setDraft,
    onKeyDown,
    onRetry: () => void store.retryLastMessage().catch(() => undefined),
    onSubmit: (event) => void submit(event),
    placeholder,
    snapshot,
    statusText,
  };

  return (
    <section
      aria-busy={isPending}
      aria-label="AI conversation"
      className={['a2ui-mesh-chatbox', className].filter(Boolean).join(' ')}
      data-conversation-phase={snapshot.phase}
    >
      {slots?.header?.(snapshot)}
      <div
        className="a2ui-mesh-chatbox__timeline"
        aria-label="Conversation messages"
        aria-live="polite"
        aria-relevant="additions text"
        ref={timelineRef}
        role="log"
        tabIndex={0}
      >
        {snapshot.turns.length === 0 ? (
          <div className="a2ui-mesh-chatbox__empty">{emptyState}</div>
        ) : null}
        {snapshot.turns.map((turn) => {
          if (turn.kind === 'activity') {
            return (
              <article
                className="a2ui-mesh-chatbox__turn a2ui-mesh-chatbox__turn--activity"
                data-message-id={turn.messageId}
                key={turn.messageId}
              >
                {activityRenderer?.({
                  actionExecution:
                    snapshot.actionExecution?.surfaceId === turn.checkpoint.surfaceId
                      ? snapshot.actionExecution
                      : undefined,
                  activity: turn,
                  dispatchAction,
                }) ?? (
                  <div className="a2ui-mesh-chatbox__activity-placeholder">
                    已生成交互界面（{turn.checkpoint.surfaceId}）
                  </div>
                )}
              </article>
            );
          }
          return (
            <article
              className={`a2ui-mesh-chatbox__turn a2ui-mesh-chatbox__turn--${turn.role}`}
              data-message-id={turn.messageId}
              data-status={turn.status}
              key={turn.messageId}
            >
              <span className="a2ui-mesh-chatbox__role">
                {turn.kind === 'error' ? '系统' : turn.role === 'user' ? '你' : '助手'}
              </span>
              {turn.kind === 'text' ? (
                <ProgressiveAssistantText
                  charactersPerSecond={assistantCharactersPerSecond}
                  render={slots?.textTurn}
                  turn={turn}
                />
              ) : (
                <p>{turn.text}</p>
              )}
            </article>
          );
        })}
        {status === undefined
          ? null
          : (slots?.pendingIndicator?.(status) ?? <DefaultPendingIndicator {...status} />)}
      </div>

      {slots?.composer?.(composerInput) ?? (
        <form className="a2ui-mesh-chatbox__composer" onSubmit={composerInput.onSubmit}>
          <label
            className="a2ui-mesh-chatbox__label"
            htmlFor={`composer-${snapshot.conversationId}`}
          >
            消息
          </label>
          <div className="a2ui-mesh-chatbox__composer-field">
            <textarea
              aria-describedby={`conversation-status-${snapshot.conversationId}`}
              disabled={composerInput.disabled}
              id={`composer-${snapshot.conversationId}`}
              onChange={(event) => composerInput.onDraftChange(event.currentTarget.value)}
              onKeyDown={composerInput.onKeyDown}
              placeholder={placeholder}
              ref={inputRef}
              rows={3}
              value={draft}
            />
            {snapshot.activeRunId === undefined ? (
              <button
                aria-label="发送消息"
                className="a2ui-mesh-chatbox__primary-control"
                data-control-mode="send"
                disabled={!snapshot.canSend || draft.trim().length === 0}
                title="发送消息"
                type="submit"
              >
                <SendIcon />
              </button>
            ) : (
              <button
                aria-label="停止生成"
                className="a2ui-mesh-chatbox__primary-control"
                data-control-mode="stop"
                disabled={!snapshot.canCancel}
                onClick={composerInput.onCancel}
                title="停止生成"
                type="button"
              >
                <StopIcon />
              </button>
            )}
          </div>
          {canRetry || snapshot.phase === 'error' ? (
            <div className="a2ui-mesh-chatbox__secondary-actions">
              {canRetry ? (
                <button onClick={composerInput.onRetry} type="button">
                  重试发送
                </button>
              ) : null}
              {snapshot.phase === 'error' ? (
                <button onClick={() => void store.reconnect().catch(() => undefined)} type="button">
                  恢复会话
                </button>
              ) : null}
            </div>
          ) : null}
          <span
            className="a2ui-mesh-chatbox__status"
            id={`conversation-status-${snapshot.conversationId}`}
            role="status"
          >
            {statusText}
          </span>
        </form>
      )}
    </section>
  );
}
