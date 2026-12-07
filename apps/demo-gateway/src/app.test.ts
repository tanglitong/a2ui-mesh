import { afterEach, describe, expect, it } from 'vitest';
import { createDemoPresentationContracts } from '@a2ui-mesh/demo-contracts';

import { createDemoGatewayApp, mapDemoActionFailure } from './app.js';
import { DynamicV2ScaffoldGateway } from './scaffold-gateway.js';

const apps: ReturnType<typeof createDemoGatewayApp>[] = [];

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.stop()));
});

const headers = {
  'content-type': 'application/json',
  origin: 'http://127.0.0.1:4173',
  'x-demo-user': 'demo-user',
};

describe('Demo Gateway process', () => {
  it('maps only allowlisted food failures to safe portable form feedback', () => {
    expect(mapDemoActionFailure(new Error('ignored'), 'FOOD_CUSTOMIZATION_INCOMPLETE')).toEqual({
      fieldErrors: { spicyLevel: ['请选择辣度'] },
      publicMessage: '请检查口味和份数后重试',
      reasonCode: 'FOOD_CUSTOMIZATION_INCOMPLETE',
    });
    expect(mapDemoActionFailure(new Error('secret'), 'INTERNAL_ERROR')).toBeUndefined();
  });

  it('serves a real HTTP conversation and explicit no-provider degradation', async () => {
    const app = createDemoGatewayApp(
      {
        allowedOrigins: ['http://127.0.0.1:4173'],
        businessApiUrl: 'http://127.0.0.1:8788',
        host: '127.0.0.1',
        port: 0,
        requestTimeoutMs: 1_000,
      },
      new DynamicV2ScaffoldGateway(),
    );
    apps.push(app);
    const address = await app.start();
    const origin = `http://${address.host}:${address.port}`;
    const openedResponse = await fetch(`${origin}/v1/conversations`, {
      body: JSON.stringify({
        clientInstanceId: 'client-test',
        enabledScenariosHint: [],
        entrypointId: 'dynamic-v2-chat',
        environmentHint: 'test',
        localeHint: 'zh-CN',
        origin: 'http://127.0.0.1:4173',
        projectIdHint: 'demo',
        themeProfileIdHint: 'default',
        timeZoneHint: 'Asia/Shanghai',
      }),
      headers,
      method: 'POST',
    });
    expect(openedResponse.status).toBe(201);
    const opened = (await openedResponse.json()) as {
      conversationHistoryHead: { cursor: string };
      conversationId: string;
      resolvedPresentation: {
        localizationProfilePayloadDigest: string;
        themeProfilePayloadDigest: string;
      };
    };
    const installedPresentation = await createDemoPresentationContracts();
    expect(opened.resolvedPresentation).toMatchObject({
      localizationProfilePayloadDigest: installedPresentation.localizations[0].payloadDigest,
      themeProfilePayloadDigest: installedPresentation.themes[0].payloadDigest,
    });
    const messageResponse = await fetch(
      `${origin}/v1/conversations/${opened.conversationId}/messages`,
      {
        body: JSON.stringify({
          baseHistoryCursor: opened.conversationHistoryHead.cursor,
          clientInstanceId: 'client-test',
          content: '查询用户',
          messageId: 'message-1',
          platformRunId: 'run-1',
        }),
        headers,
        method: 'POST',
      },
    );
    expect(messageResponse.status).toBe(200);
    const result = (await messageResponse.json()) as {
      events: { event: { delta?: string; type: string }; runStage?: { stage: string } }[];
    };
    expect(result.events[0]?.runStage?.stage).toBe('understanding');
    expect(result.events.some(({ event }) => event.delta?.includes('动态模型尚未配置'))).toBe(true);
  });

  it('returns an explicit safe degradation and no Activity when the Provider chain fails', async () => {
    const app = createDemoGatewayApp(
      {
        allowedOrigins: ['http://127.0.0.1:4173'],
        businessApiUrl: 'http://127.0.0.1:8788',
        host: '127.0.0.1',
        port: 0,
        requestTimeoutMs: 1_000,
      },
      new DynamicV2ScaffoldGateway({ run: () => Promise.reject(new Error('PROVIDER_TIMEOUT')) }),
    );
    apps.push(app);
    const address = await app.start();
    const origin = `http://${address.host}:${address.port}`;
    const opened = (await (
      await fetch(`${origin}/v1/conversations`, {
        body: JSON.stringify({
          clientInstanceId: 'client-failure',
          enabledScenariosHint: [],
          entrypointId: 'dynamic-v2-chat',
          environmentHint: 'test',
          localeHint: 'zh-CN',
          origin: 'http://127.0.0.1:4173',
          projectIdHint: 'demo',
          themeProfileIdHint: 'default',
          timeZoneHint: 'Asia/Shanghai',
        }),
        headers,
        method: 'POST',
      })
    ).json()) as { conversationHistoryHead: { cursor: string }; conversationId: string };
    const result = (await (
      await fetch(`${origin}/v1/conversations/${opened.conversationId}/messages`, {
        body: JSON.stringify({
          baseHistoryCursor: opened.conversationHistoryHead.cursor,
          clientInstanceId: 'client-failure',
          content: '触发超时',
          messageId: 'message-failure',
          platformRunId: 'run-failure',
        }),
        headers,
        method: 'POST',
      })
    ).json()) as { events: { event: { delta?: string; type: string } }[] };
    expect(result.events.some(({ event }) => event.type === 'ACTIVITY_SNAPSHOT')).toBe(false);
    expect(
      result.events.some(
        ({ event }) => event.delta === '模型响应超时，本次请求已安全终止，请重试。',
      ),
    ).toBe(true);
  });
});
