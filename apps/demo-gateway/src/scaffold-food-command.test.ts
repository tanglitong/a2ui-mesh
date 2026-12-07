import { describe, expect, it, vi } from 'vitest';

import type { HostGatewayActionResult, JsonObject, WireCheckpoint } from '@a2ui-mesh/contracts';

import {
  DynamicV2ScaffoldGateway,
  type ConversationalOrchestratorPort,
  type FoodCommandActionPort,
} from './scaffold-gateway.js';

function checkpoint(surfaceId: string, revision: number, digestCharacter: string): WireCheckpoint {
  return {
    catalogId: 'urn:a2ui-mesh:catalog:react-antd:generative-g3:1',
    checkpointDigest: digestCharacter.repeat(64),
    operations: [],
    surfaceEpoch: 1,
    surfaceId,
    surfaceRevision: revision,
  };
}

describe('DynamicV2ScaffoldGateway fixed order and payment lifecycle', () => {
  it('moves from explicit review through reconciliation and Trusted Host truth to success', async () => {
    let surfaceId = '';
    const orchestrator: ConversationalOrchestratorPort = {
      run: (input) => {
        surfaceId = input.context.surfaceId;
        const quoted = checkpoint(surfaceId, 2, 'a');
        return Promise.resolve({
          actionAuthority: {
            allowedActions: ['quote.confirm'],
            checkpointDigest: quoted.checkpointDigest,
            stateVersion: quoted.surfaceRevision,
            surfaceId,
            surfaceRevision: quoted.surfaceRevision,
            taskId: `food-order:${input.threadId}`,
          },
          calledTool: true,
          publication: {
            assistantMessageId: 'assistant:quote',
            checkpoint: quoted,
            evidence: {
              payload: { publicationEvidenceVersion: '1' },
              payloadDigest: 'b'.repeat(64),
              ref: 'urn:test:quoted',
            },
            mode: 'generated',
          },
          publicText: '报价已生成。',
          taskId: `food-order:${input.threadId}`,
        });
      },
    };
    let submitAttempts = 0;
    const openPayment = vi.fn(() =>
      Promise.resolve({
        kind: 'payment' as const,
        payload: {
          orderRef: 'order:1',
          paymentAttemptRef: 'payment:1',
          status: 'pending',
        },
      }),
    );
    const refreshPayment = vi.fn(() =>
      Promise.resolve({
        kind: 'payment' as const,
        payload: {
          orderRef: 'order:1',
          paymentAttemptRef: 'payment:1',
          status: 'succeeded',
        },
      }),
    );
    const submitOrder = vi.fn(() => {
      submitAttempts += 1;
      return Promise.resolve(
        submitAttempts === 1
          ? {
              kind: 'order' as const,
              payload: {
                businessCommandId: 'command:1',
                operationRef: 'command:command:1',
                status: 'reconciling',
              },
            }
          : {
              kind: 'order' as const,
              payload: {
                orderRef: 'order:1',
                paymentAttemptRef: 'payment:1',
                status: 'succeeded',
              },
            },
      );
    });
    const foodCommands: FoodCommandActionPort = {
      confirmQuote: () => ({
        kind: 'quote_confirmation',
        payload: {
          currency: 'CNY',
          dishName: '宫保鸡丁',
          quantity: 2,
          quoteRef: 'quote:1',
          spicyLevel: '中辣',
          state: 'QUOTE_CONFIRMED',
          stateVersion: 3,
          totalMinor: 6400,
        },
      }),
      openPayment,
      refreshPayment,
      submitOrder,
    };
    const gateway = new DynamicV2ScaffoldGateway(orchestrator, foodCommands);
    const opened = await gateway.openConversation({
      auth: { credentials: 'omit', headers: {} },
      clientInstanceId: 'client-1',
      enabledScenariosHint: [],
      entrypointId: 'demo',
      environmentHint: 'test',
      gatewayUrl: 'memory://gateway',
      localeHint: 'zh-CN',
      origin: 'http://127.0.0.1:4173',
      projectIdHint: 'demo',
      themeProfileIdHint: 'default',
      timeZoneHint: 'Asia/Shanghai',
    });
    const message = await gateway.sendMessage({
      auth: { credentials: 'omit', headers: {} },
      baseHistoryCursor: opened.conversationHistoryHead.cursor,
      clientInstanceId: 'client-1',
      content: '我要两份中辣宫保鸡丁',
      conversationId: opened.conversationId,
      gatewayUrl: 'memory://gateway',
      messageId: 'message-1',
      platformRunId: 'run-1',
    });
    const activity = message.events.find((event) => event.checkpoint !== undefined);
    if (activity?.checkpoint === undefined || activity.actionAuthority === undefined) {
      throw new Error('quoted activity is missing');
    }

    const dispatch = (previous: HostGatewayActionResult, name: string, context: JsonObject = {}) =>
      gateway.dispatchAction({
        action: {
          context,
          name,
          sourceComponentId: 'critical-action',
          surfaceId,
          timestamp: '2026-08-17T00:00:00.000Z',
        },
        actionAuthority: previous.actionAuthority,
        auth: { credentials: 'omit', headers: {} },
        conversationId: opened.conversationId,
        gatewayUrl: 'memory://gateway',
      });

    const review = await dispatch(
      { actionAuthority: activity.actionAuthority, checkpoint: activity.checkpoint },
      'quote.confirm',
      { quoteRef: 'quote:1' },
    );
    expect(review.actionAuthority['allowedActions']).toEqual(['order.submit']);
    expect(JSON.stringify(review.checkpoint?.operations)).toContain('Descriptions');
    expect(JSON.stringify(review.checkpoint?.operations)).toContain('Money');

    const reconciling = await dispatch(review, 'order.submit');
    expect(reconciling.actionAuthority['allowedActions']).toEqual(['order.status.refresh']);
    expect(JSON.stringify(reconciling.checkpoint?.operations)).toContain('Progress');

    const ready = await dispatch(reconciling, 'order.status.refresh');
    expect(ready.actionAuthority['allowedActions']).toEqual(['payment.open']);
    expect(JSON.stringify(ready.checkpoint?.operations)).toContain('Trusted Host');

    const pending = await dispatch(ready, 'payment.open');
    expect(pending.actionAuthority['allowedActions']).toEqual(['payment.status.refresh']);
    expect(JSON.stringify(pending.checkpoint?.operations)).toContain('服务端支付查询');

    const success = await dispatch(pending, 'payment.status.refresh');
    expect(success.actionAuthority['allowedActions']).toEqual([]);
    expect(JSON.stringify(success.checkpoint?.operations)).toContain('支付成功');
    expect(submitOrder).toHaveBeenCalledTimes(2);
    expect(openPayment).toHaveBeenCalledOnce();
    expect(refreshPayment).toHaveBeenCalledOnce();
  });
});
