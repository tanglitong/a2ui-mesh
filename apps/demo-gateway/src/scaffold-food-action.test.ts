import type { WireCheckpoint } from '@a2ui-mesh/contracts';
import { describe, expect, it, vi } from 'vitest';

import {
  DynamicV2ScaffoldGateway,
  type ConversationalOrchestratorPort,
  type FoodReadActionPort,
} from './scaffold-gateway.js';

function checkpoint(input: {
  readonly digest: string;
  readonly revision: number;
  readonly surfaceId: string;
}): WireCheckpoint {
  return {
    catalogId: 'urn:a2ui-mesh:catalog:react-antd:generative-g3:1',
    checkpointDigest: input.digest.repeat(64),
    operations: [],
    surfaceEpoch: 1,
    surfaceId: input.surfaceId,
    surfaceRevision: input.revision,
  };
}

describe('DynamicV2ScaffoldGateway food READ Actions', () => {
  it('executes a server-authorized item selection and replaces the current generated checkpoint', async () => {
    let surfaceId = '';
    const replanFoodAction = vi.fn<NonNullable<ConversationalOrchestratorPort['replanFoodAction']>>(
      (input) =>
        Promise.resolve({
          actionAuthority: {
            allowedActions: ['quote.refresh'],
            checkpointDigest: 'c'.repeat(64),
            stateVersion: 2,
            surfaceId: input.context.surfaceId,
            surfaceRevision: 3,
            taskId: `food-order:${input.threadId}`,
          },
          calledTool: true,
          publication: {
            assistantMessageId: `assistant:${input.platformRunId}`,
            checkpoint: checkpoint({
              digest: 'c',
              revision: 3,
              surfaceId: input.context.surfaceId,
            }),
            evidence: {
              payload: { publicationEvidenceVersion: '1' },
              payloadDigest: 'd'.repeat(64),
              ref: 'urn:test:food-replan',
            },
            mode: 'generated',
          },
          publicText: input.publicText,
          taskId: `food-order:${input.threadId}`,
        }),
    );
    const orchestrator: ConversationalOrchestratorPort = {
      replanFoodAction,
      run: (input) => {
        surfaceId = input.context.surfaceId;
        return Promise.resolve({
          actionAuthority: {
            allowedActions: ['item.select'],
            checkpointDigest: 'b'.repeat(64),
            stateVersion: 1,
            surfaceId,
            surfaceRevision: 2,
            taskId: `food-order:${input.threadId}`,
          },
          calledTool: true,
          publication: {
            assistantMessageId: `assistant:${input.platformRunId}`,
            checkpoint: checkpoint({ digest: 'b', revision: 2, surfaceId }),
            evidence: {
              payload: { publicationEvidenceVersion: '1' },
              payloadDigest: 'e'.repeat(64),
              ref: 'urn:test:food-menu',
            },
            mode: 'generated',
          },
          publicText: '请选择菜品。',
          taskId: `food-order:${input.threadId}`,
        });
      },
    };
    const executeAction = vi.fn<FoodReadActionPort['executeAction']>(() =>
      Promise.resolve({
        modelData: { total: 1 },
        toolEvidence: { payloadDigest: 'a'.repeat(64), ref: 'urn:test:menu-detail' },
        uiData: {
          draft: { quantity: 1, spicyLevel: [] },
          entity: 'menu_item_detail',
          item: { dishId: 'dish-kung-pao', name: '宫保鸡丁' },
          workflow: { dishId: 'dish-kung-pao', state: 'ITEM_SELECTED', stateVersion: 1 },
        },
      }),
    );
    const gateway = new DynamicV2ScaffoldGateway(orchestrator, undefined, { executeAction });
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
      content: '我要点餐',
      conversationId: opened.conversationId,
      gatewayUrl: 'memory://gateway',
      messageId: 'message-1',
      platformRunId: 'run-1',
    });
    const activity = message.events.find((event) => event.checkpoint !== undefined);
    if (activity?.actionAuthority === undefined) throw new Error('missing menu authority');

    const result = await gateway.dispatchAction({
      action: {
        context: { dishId: 'dish-kung-pao' },
        name: 'item.select',
        sourceComponentId: 'dish-select',
        surfaceId,
        timestamp: '2026-08-17T00:00:00.000Z',
      },
      actionAuthority: activity.actionAuthority,
      auth: { credentials: 'omit', headers: {} },
      conversationId: opened.conversationId,
      gatewayUrl: 'memory://gateway',
    });

    expect(executeAction).toHaveBeenCalledWith(opened.threadId, 'item.select', {
      dishId: 'dish-kung-pao',
    });
    expect(replanFoodAction).toHaveBeenCalledOnce();
    expect(result.checkpoint?.surfaceRevision).toBe(3);
    expect(result.actionAuthority['allowedActions']).toEqual(['quote.refresh']);
  });
});
