/**
 * Renderer bridge for one inline Activity turn in the Demo Chatbox.
 *
 * The Chatbox does not interpret A2UI operations. It hands an already validated cumulative
 * Checkpoint to the same staged presentation host that consuming React projects use.
 */
import { Alert, Descriptions, Modal, Typography } from 'antd';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import {
  ReactPresentationHost,
  type ConversationActivityRenderInput,
  type ReactCommittedPresentation,
} from '@a2ui-mesh/react-host-sdk';
import {
  MESH_GENERATIVE_G3_CATALOG_ID,
  RendererActionExecutionStore,
  buildKnownReactAntdRendererCandidate,
  buildGenerativeReactAntdRendererCandidate,
  withRendererActionExecution,
  type MeshClientAction,
} from '@a2ui-mesh/react-antd';

const semanticTheme = {
  colorScheme: 'light' as const,
  density: 'comfortable' as const,
  locale: 'zh-CN' as const,
  tokens: {
    accent: '#1677ff',
    borderRadius: 8,
    danger: '#ff4d4f',
    surface: '#ffffff',
    text: '#111111',
  },
};

/** Mounts and atomically activates one cumulative Activity Checkpoint. */
export function ConversationActivitySurface({
  actionExecution,
  activity,
  dispatchAction,
}: ConversationActivityRenderInput) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [error, setError] = useState<string>();
  const [trustedAction, setTrustedAction] = useState<MeshClientAction>();
  const [trustedBusy, setTrustedBusy] = useState(false);
  const [actionExecutionStore] = useState(() => new RendererActionExecutionStore());

  const rendererCandidateBuilder = useMemo(() => {
    const baseBuilder =
      activity.checkpoint.catalogId === MESH_GENERATIVE_G3_CATALOG_ID
        ? buildGenerativeReactAntdRendererCandidate
        : buildKnownReactAntdRendererCandidate;
    return withRendererActionExecution(baseBuilder, actionExecutionStore);
  }, [actionExecutionStore, activity.checkpoint.catalogId]);

  useEffect(() => {
    actionExecutionStore.setSnapshot(actionExecution);
  }, [actionExecution, actionExecutionStore]);

  const dispatchFromSurface = useCallback(
    (action: MeshClientAction) => {
      if (action.name === 'payment.open') {
        setTrustedAction(action);
        return Promise.resolve();
      }
      // ReactConversationStore has already recorded a safe, retryable failure state. Do not let
      // the upstream EventEmitter report the same expected rejection as an unhandled console error.
      return dispatchAction(action).catch(() => undefined);
    },
    [dispatchAction],
  );

  useEffect(() => {
    const root = rootRef.current;
    if (root === null) return;
    let cancelled = false;
    let committed: ReactCommittedPresentation | undefined;
    const host = new ReactPresentationHost({
      actionListener: dispatchFromSurface,
      focusState: { componentId: undefined },
      root,
      rendererCandidateBuilder,
      semanticTheme,
      target: 'inline',
    });
    const mount = async () => {
      try {
        const staged = await host.stage({
          checkpoint: activity.checkpoint,
          identity: {
            checkpointPayloadDigest: activity.checkpoint.checkpointDigest,
            conversationId: 'chatbox-activity',
            surfaceEpoch: activity.checkpoint.surfaceEpoch,
            surfaceId: activity.checkpoint.surfaceId,
            surfaceRevision: activity.checkpoint.surfaceRevision,
          },
          target: 'inline',
        });
        if (cancelled) {
          await host.discard(staged);
          return;
        }
        committed = await host.commit(staged, undefined);
        host.setInteractive(committed, true);
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : 'ACTIVITY_RENDER_FAILED');
      }
    };
    void mount();
    return () => {
      cancelled = true;
      queueMicrotask(() => {
        if (committed === undefined) {
          host.detachIfEmpty();
          return;
        }
        void host
          .unmount(committed)
          .catch(() => undefined)
          .finally(() => host.detachIfEmpty());
      });
    };
  }, [activity, dispatchFromSurface, rendererCandidateBuilder]);

  const confirmTrustedPayment = async () => {
    if (trustedAction === undefined || trustedBusy) return;
    setTrustedBusy(true);
    try {
      await dispatchAction(trustedAction);
      setTrustedAction(undefined);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'TRUSTED_PAYMENT_FAILED');
    } finally {
      setTrustedBusy(false);
    }
  };

  return (
    <div className="conversation-activity-surface">
      {actionExecution?.phase === 'submitting' ? (
        <Alert
          className="conversation-activity-action-status"
          role="status"
          showIcon
          title="正在提交操作…"
          type="info"
        />
      ) : actionExecution?.phase === 'failed' ? (
        <Alert
          className="conversation-activity-action-status"
          description={actionExecution.errorMessage}
          role="alert"
          showIcon
          title="操作失败，请重试"
          type="error"
        />
      ) : null}
      {error === undefined ? null : (
        <p className="conversation-activity-error" role="alert">
          交互界面加载失败：{error}
        </p>
      )}
      <div ref={rootRef} />
      <Modal
        cancelButtonProps={{ disabled: trustedBusy }}
        cancelText="暂不支付"
        closable={!trustedBusy}
        confirmLoading={trustedBusy}
        destroyOnHidden
        mask={{ closable: !trustedBusy }}
        okText="确认并继续支付"
        onCancel={() => setTrustedAction(undefined)}
        onOk={() => void confirmTrustedPayment()}
        open={trustedAction !== undefined}
        title="安全支付"
      >
        <Alert
          description="支付界面由业务宿主提供，不是模型生成的 A2UI Surface。"
          showIcon
          title="已进入隔离的 Trusted Host"
          type="info"
        />
        <Descriptions
          bordered
          column={1}
          items={[
            { children: '本地演示支付服务', key: 'provider', label: '支付环境' },
            { children: '禁止访问支付凭证', key: 'model', label: '模型权限' },
            { children: '仅服务端查询结果有效', key: 'truth', label: '成功判定' },
          ]}
          size="small"
          style={{ marginBlock: 16 }}
        />
        <Typography.Paragraph type="secondary">
          点击确认后，Host 才会提交当前受信 Action。取消不会创建新的订单或支付尝试。
        </Typography.Paragraph>
      </Modal>
    </div>
  );
}
