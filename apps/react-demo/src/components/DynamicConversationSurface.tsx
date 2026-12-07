/**
 * Single Dynamic V2 Chatbox entrypoint. It connects the Host SDK to the HTTP Gateway and keeps
 * suggestions presentation-only; no business routing, Provider credential or API call lives here.
 */
import { Alert, Button, Skeleton, Space, Typography } from 'antd';
import { useEffect, useState } from 'react';

import type { HostConversationGatewayPort } from '@a2ui-mesh/contracts';
import {
  ConversationChatbox,
  ReactHostSdk,
  type ReactConversationStore,
} from '@a2ui-mesh/react-host-sdk';

import { createDemoPresentationContracts } from '../app/presentation-contracts.js';
import { ConversationActivitySurface } from './ConversationActivitySurface.js';

/** Network boundary injected by the app shell; neither value contains a Provider credential. */
export interface DynamicConversationSurfaceProps {
  readonly gateway: HostConversationGatewayPort;
  readonly gatewayUrl: string;
}

const suggestions = [
  '查询 2026-08-07 创建的用户',
  '查询演示用户08的所有信息',
  '我想吃辣一点的两人餐',
];

/**
 * Demo's only product entrypoint. Suggestions merely call the same free-text send method and do
 * not select a scenario, parser or UI recipe.
 */
export function DynamicConversationSurface({
  gateway,
  gatewayUrl,
}: DynamicConversationSurfaceProps) {
  const [store, setStore] = useState<ReactConversationStore>();
  const [error, setError] = useState<string>();

  useEffect(() => {
    let cancelled = false;
    let opened: ReactConversationStore | undefined;
    void (async () => {
      try {
        const presentation = await createDemoPresentationContracts();
        const sdk = await ReactHostSdk.create({
          authProvider: {
            getCredential: () =>
              Promise.resolve({ credentials: 'omit', headers: { 'x-demo-user': 'demo-user' } }),
          },
          clientInstanceId: 'react-demo-dynamic-chat',
          enabledScenarios: ['dynamic-v2-demo'],
          environment: 'development',
          fallback: {
            provider: { open: ({ reasonCode }) => setError(`安全退出：${reasonCode}`) },
            registeredRouteId: 'react-demo-safe-fallback',
          },
          gateway,
          gatewayUrl,
          localizationProfiles: presentation.localizations,
          locale: 'zh-CN',
          origin: window.location.origin,
          projectId: 'react-demo',
          themeProfileId: 'default',
          themeProfiles: presentation.themes,
          timeZone: 'Asia/Shanghai',
        });
        opened = await sdk.openConversationStore({ entrypointId: 'dynamic-v2-chat' });
        if (cancelled) return void opened.dispose();
        setStore(opened);
      } catch (cause) {
        if (!cancelled) setError(cause instanceof Error ? cause.message : 'DYNAMIC_CHAT_FAILED');
      }
    })();
    return () => {
      cancelled = true;
      if (opened !== undefined) void opened.dispose().catch(() => undefined);
    };
  }, [gateway, gatewayUrl]);

  return (
    <section aria-label="自由生成式对话" data-dynamic-chat>
      {store === undefined && error === undefined ? (
        <Skeleton active paragraph={{ rows: 6 }} />
      ) : null}
      {error === undefined ? null : (
        <Alert type="error" showIcon title="对话初始化失败" description={error} />
      )}
      {store === undefined ? null : (
        <ConversationChatbox
          activityRenderer={(input) => <ConversationActivitySurface {...input} />}
          assistantCharactersPerSecond={52}
          emptyState={
            <div className="dynamic-empty-state">
              <Typography.Title level={3}>直接说出你想完成的事情</Typography.Title>
              <Typography.Paragraph>
                模型会理解请求、调用授权业务接口，并按结果动态生成界面。
              </Typography.Paragraph>
              <Space wrap>
                {suggestions.map((suggestion) => (
                  <Button key={suggestion} onClick={() => void store.send(suggestion)}>
                    {suggestion}
                  </Button>
                ))}
              </Space>
            </div>
          }
          slots={{
            header: () => (
              <header className="scenario-chat-header">
                <span className="scenario-chat-header__status" aria-hidden="true" />
                <div>
                  <strong>A2UI Mesh 助手</strong>
                  <small>动态理解 · 业务 Tool · 动态组件图</small>
                </div>
              </header>
            ),
          }}
          store={store}
        />
      )}
    </section>
  );
}
