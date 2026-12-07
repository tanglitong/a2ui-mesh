import {
  defineComponent,
  h,
  onUnmounted,
  ref,
  shallowRef,
  type PropType,
  type VNodeChild,
} from 'vue';

import type { VueConversationActivityTurn, VueConversationStore } from './conversation-store.js';

export interface VueConversationActivityRenderInput {
  readonly activity: VueConversationActivityTurn;
  readonly dispatchAction: VueConversationStore['dispatchAction'];
}

/** Accessible default Vue shell; all authority remains in the injected Conversation Store. */
export const VueConversationChatbox = defineComponent({
  name: 'A2uiMeshVueConversationChatbox',
  props: {
    activityRenderer: {
      type: Function as PropType<(input: VueConversationActivityRenderInput) => VNodeChild>,
    },
    emptyState: { default: '输入一条消息开始对话', type: String },
    placeholder: { default: '输入消息，Enter 发送，Shift+Enter 换行', type: String },
    store: { required: true, type: Object as PropType<VueConversationStore> },
  },
  setup(props) {
    const snapshot = shallowRef(props.store.getSnapshot());
    const draft = ref('');
    const input = ref<HTMLTextAreaElement>();
    const unsubscribe = props.store.subscribe(() => {
      snapshot.value = props.store.getSnapshot();
    });
    onUnmounted(unsubscribe);

    const submit = async () => {
      const content = draft.value.trim();
      if (content.length === 0 || !snapshot.value.canSend) return;
      draft.value = '';
      try {
        await props.store.send(content);
      } catch {
        // The store publishes a safe error turn; transport details stay outside rendering.
      } finally {
        input.value?.focus();
      }
    };

    return () =>
      h(
        'section',
        {
          'aria-label': 'AI conversation',
          class: 'a2ui-mesh-chatbox',
          'data-conversation-phase': snapshot.value.phase,
        },
        [
          h(
            'div',
            {
              'aria-live': 'polite',
              'aria-relevant': 'additions text',
              class: 'a2ui-mesh-chatbox__timeline',
            },
            snapshot.value.turns.length === 0
              ? [h('div', { class: 'a2ui-mesh-chatbox__empty' }, props.emptyState)]
              : snapshot.value.turns.map((turn) =>
                  h(
                    'article',
                    {
                      class: `a2ui-mesh-chatbox__turn a2ui-mesh-chatbox__turn--${turn.kind === 'activity' ? 'activity' : turn.role}`,
                      'data-message-id': turn.messageId,
                      'data-status': turn.status,
                      key: turn.messageId,
                    },
                    turn.kind === 'activity'
                      ? [
                          props.activityRenderer?.({
                            activity: turn,
                            dispatchAction: props.store.dispatchAction.bind(props.store),
                          }) ??
                            h(
                              'div',
                              { class: 'a2ui-mesh-chatbox__activity-placeholder' },
                              `已生成交互界面（${turn.checkpoint.surfaceId}）`,
                            ),
                        ]
                      : [
                          h(
                            'span',
                            { class: 'a2ui-mesh-chatbox__role' },
                            turn.kind === 'error' ? '系统' : turn.role === 'user' ? '你' : '助手',
                          ),
                          h('p', turn.text),
                        ],
                  ),
                ),
          ),
          h(
            'form',
            {
              class: 'a2ui-mesh-chatbox__composer',
              onSubmit: (event: Event) => {
                event.preventDefault();
                void submit();
              },
            },
            [
              h('label', { for: `vue-composer-${snapshot.value.conversationId}` }, '消息'),
              h('textarea', {
                'aria-describedby': `vue-conversation-status-${snapshot.value.conversationId}`,
                disabled: snapshot.value.phase === 'disposed',
                id: `vue-composer-${snapshot.value.conversationId}`,
                onInput: (event: Event) => {
                  draft.value = (event.currentTarget as HTMLTextAreaElement).value;
                },
                onKeydown: (event: KeyboardEvent) => {
                  if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
                  event.preventDefault();
                  void submit();
                },
                placeholder: props.placeholder,
                ref: input,
                rows: 3,
                value: draft.value,
              }),
              h(
                'button',
                {
                  disabled: !snapshot.value.canSend || draft.value.trim().length === 0,
                  type: 'submit',
                },
                '发送',
              ),
              snapshot.value.activeRunId === undefined
                ? null
                : h(
                    'button',
                    {
                      disabled: !snapshot.value.canCancel,
                      onClick: () => void props.store.cancel().catch(() => undefined),
                      type: 'button',
                    },
                    '停止生成',
                  ),
              snapshot.value.phase === 'error'
                ? h(
                    'button',
                    {
                      onClick: () => void props.store.reconnect().catch(() => undefined),
                      type: 'button',
                    },
                    '重新连接',
                  )
                : null,
              h(
                'span',
                { id: `vue-conversation-status-${snapshot.value.conversationId}`, role: 'status' },
                snapshot.value.phase === 'sending'
                  ? '正在生成'
                  : snapshot.value.phase === 'cancelling'
                    ? '正在停止'
                    : (snapshot.value.errorMessage ?? ''),
              ),
            ],
          ),
        ],
      );
  },
});
