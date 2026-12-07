import { randomUUID } from 'node:crypto';

import {
  canonicalizeJson,
  digestCheckpointOperations,
  type A2uiComponent,
  type ArtifactIdentity,
  type HostConversationDeliveredEvent,
  type HostConversationGatewayConversation,
  type HostConversationGatewayPort,
  type HostConversationHistoryMessage,
  type HostGatewayMessageResult,
  type HostConversationWireEvent,
  type JsonObject,
  type WireCheckpoint,
} from '@a2ui-mesh/contracts';
import { createDemoPresentationContracts } from '@a2ui-mesh/demo-contracts';

import type { ConversationalGenerativeOrchestrator } from './conversational-orchestrator.js';
import type { FoodCommandCoordinator } from './food-command-coordinator.js';
import type { FoodReadCoordinator } from './food-read-coordinator.js';

interface ScaffoldSession {
  readonly conversation: HostConversationGatewayConversation;
  readonly events: HostConversationDeliveredEvent[];
  readonly history: HostConversationHistoryMessage[];
  readonly subscribers: Set<(event: HostConversationDeliveredEvent) => void>;
  readonly abortControllers: Map<string, AbortController>;
  historyHead: HostConversationGatewayConversation['conversationHistoryHead'];
  checkpoint: WireCheckpoint;
  actionAuthority: JsonObject;
}

function dynamicFailureMessage(reasonCode: string): string {
  if (reasonCode === 'PROVIDER_TIMEOUT') {
    return '模型响应超时，本次请求已安全终止，请重试。';
  }
  if (reasonCode === 'PROVIDER_FAILED') {
    return '模型服务暂时不可用，请稍后重试。';
  }
  if (reasonCode === 'CANDIDATE_SCHEMA_INVALID') {
    return '模型返回内容未通过安全校验，请换种说法或重试。';
  }
  if (reasonCode.startsWith('TOOL_INPUT_') || reasonCode.startsWith('SEARCH_')) {
    return '模型生成的查询条件未通过业务校验，请换种说法。';
  }
  return '动态理解暂时不可用，请稍后重试。';
}

export interface ConversationalOrchestratorPort {
  run(
    input: Parameters<ConversationalGenerativeOrchestrator['run']>[0],
  ): ReturnType<ConversationalGenerativeOrchestrator['run']>;
  replanFoodAction?(
    input: Parameters<ConversationalGenerativeOrchestrator['replanFoodAction']>[0],
  ): ReturnType<ConversationalGenerativeOrchestrator['replanFoodAction']>;
}

export interface FoodReadActionPort {
  executeAction(
    ...input: Parameters<FoodReadCoordinator['executeAction']>
  ): ReturnType<FoodReadCoordinator['executeAction']>;
}

export interface FoodCommandActionPort {
  confirmQuote(
    ...input: Parameters<FoodCommandCoordinator['confirmQuote']>
  ): ReturnType<FoodCommandCoordinator['confirmQuote']>;
  openPayment(
    ...input: Parameters<FoodCommandCoordinator['openPayment']>
  ): ReturnType<FoodCommandCoordinator['openPayment']>;
  refreshPayment(
    ...input: Parameters<FoodCommandCoordinator['refreshPayment']>
  ): ReturnType<FoodCommandCoordinator['refreshPayment']>;
  submitOrder(
    ...input: Parameters<FoodCommandCoordinator['submitOrder']>
  ): ReturnType<FoodCommandCoordinator['submitOrder']>;
}

export function assertCurrentActionAuthority(input: {
  readonly action: Parameters<HostConversationGatewayPort['dispatchAction']>[0]['action'];
  readonly actual: JsonObject;
  readonly checkpoint: WireCheckpoint;
  readonly expected: JsonObject;
  readonly threadId: string;
}): void {
  if (canonicalizeJson(input.actual) !== canonicalizeJson(input.expected)) {
    throw new Error('ACTION_AUTHORITY_STALE');
  }
  if (
    input.action.surfaceId !== input.checkpoint.surfaceId ||
    input.expected['checkpointDigest'] !== input.checkpoint.checkpointDigest ||
    input.expected['surfaceRevision'] !== input.checkpoint.surfaceRevision ||
    input.expected['taskId'] !== `food-order:${input.threadId}`
  ) {
    throw new Error('ACTION_SURFACE_STALE');
  }
  const allowed = input.expected['allowedActions'];
  if (!Array.isArray(allowed) || !allowed.includes(input.action.name)) {
    throw new Error('ACTION_NOT_ALLOWED');
  }
}

async function criticalCheckpoint(
  previous: WireCheckpoint,
  input:
    | {
        readonly currency: string;
        readonly dishName: string;
        readonly kind: 'order_review';
        readonly quantity: number;
        readonly quoteRef: string;
        readonly spicyLevel: string;
        readonly totalMinor: number;
      }
    | {
        readonly kind: 'order_ready';
        readonly orderRef: string;
        readonly paymentAttemptRef: string;
      }
    | {
        readonly kind: 'order_reconciling';
        readonly operationRef: string;
      }
    | {
        readonly kind: 'payment_pending';
        readonly orderRef: string;
        readonly paymentAttemptRef: string;
      }
    | {
        readonly kind: 'payment_success';
        readonly orderRef: string;
        readonly paymentAttemptRef: string;
      }
    | {
        readonly kind: 'payment_failure';
        readonly message: string;
      },
): Promise<WireCheckpoint> {
  const components: A2uiComponent[] = [];
  const addAction = (name: string, label: string) => {
    components.push(
      { id: 'critical-action-label', component: 'Text', text: label },
      {
        id: 'critical-action',
        component: 'Button',
        child: 'critical-action-label',
        variant: 'primary',
        action: { event: { name, context: {} } },
      },
    );
  };

  if (input.kind === 'order_review') {
    components.push(
      {
        id: 'root',
        component: 'Column',
        children: [
          'review-alert',
          'review-details',
          'review-total',
          'review-divider',
          'critical-action',
        ],
      },
      {
        id: 'review-alert',
        component: 'Alert',
        message: '请确认订单',
        description: '提交后将以稳定命令 ID 创建一次订单；重复点击不会重复下单。',
        tone: 'info',
      },
      {
        id: 'review-details',
        component: 'Descriptions',
        ariaLabel: '订单确认信息',
        columns: 2,
        items: [
          { label: '菜品', value: input.dishName },
          { label: '口味', value: input.spicyLevel },
          { label: '份数', value: input.quantity },
          { label: '报价编号', value: input.quoteRef },
        ],
      },
      {
        id: 'review-total',
        component: 'Money',
        amount: input.totalMinor,
        currency: input.currency,
        emphasis: 'strong',
        label: '应付总额',
      },
      { id: 'review-divider', component: 'Divider', label: '安全确认', orientation: 'left' },
    );
    addAction('order.submit', '确认并提交订单');
  } else if (input.kind === 'order_ready') {
    components.push(
      {
        id: 'root',
        component: 'Column',
        children: ['order-result'],
      },
      {
        id: 'order-result',
        component: 'Result',
        child: 'critical-action',
        status: 'success',
        title: '订单已创建',
        subtitle: `订单 ${input.orderRef} 已绑定支付尝试 ${input.paymentAttemptRef}。支付将在隔离 Trusted Host 中完成，模型无法读取支付凭证。`,
      },
    );
    addAction('payment.open', '打开安全支付');
  } else if (input.kind === 'order_reconciling') {
    components.push(
      {
        id: 'root',
        component: 'Column',
        children: [
          'order-pending-alert',
          'order-pending-progress',
          'order-pending-details',
          'critical-action',
        ],
      },
      {
        id: 'order-pending-alert',
        component: 'Alert',
        message: '订单结果正在对账',
        description: '系统会沿用原命令 ID 查询结果，不会再次创建订单。',
        tone: 'warning',
      },
      {
        id: 'order-pending-progress',
        component: 'Progress',
        label: '正在确认业务系统结果',
        percent: 62,
        status: 'active',
      },
      {
        id: 'order-pending-details',
        component: 'Descriptions',
        ariaLabel: '订单对账标识',
        items: [{ label: '对账引用', value: input.operationRef }],
      },
    );
    addAction('order.status.refresh', '查询订单状态');
  } else if (input.kind === 'payment_pending') {
    components.push(
      {
        id: 'root',
        component: 'Column',
        children: [
          'payment-pending-alert',
          'payment-pending-progress',
          'payment-pending-details',
          'critical-action',
        ],
      },
      {
        id: 'payment-pending-alert',
        component: 'Alert',
        message: '支付结果正在确认',
        description: '浏览器返回不代表支付成功；最终状态只来自服务端支付查询。',
        tone: 'info',
      },
      {
        id: 'payment-pending-progress',
        component: 'Progress',
        label: '等待支付服务确认',
        percent: 78,
        status: 'active',
      },
      {
        id: 'payment-pending-details',
        component: 'Descriptions',
        ariaLabel: '支付对账信息',
        items: [
          { label: '订单编号', value: input.orderRef },
          { label: '支付尝试', value: input.paymentAttemptRef },
        ],
      },
    );
    addAction('payment.status.refresh', '刷新支付状态');
  } else if (input.kind === 'payment_success') {
    components.push(
      { id: 'root', component: 'Column', children: ['payment-result'] },
      {
        id: 'payment-result',
        component: 'Result',
        child: 'payment-result-detail',
        status: 'success',
        title: '支付成功',
        subtitle: `服务端已确认订单 ${input.orderRef} 的支付结果。`,
      },
      {
        id: 'payment-result-detail',
        component: 'Text',
        text: `支付尝试：${input.paymentAttemptRef}`,
      },
    );
  } else {
    components.push(
      { id: 'root', component: 'Column', children: ['payment-failure-result'] },
      {
        id: 'payment-failure-result',
        component: 'Result',
        child: 'critical-action',
        status: 'error',
        title: '支付未完成',
        subtitle: input.message,
      },
    );
    addAction('payment.open', '重新打开安全支付');
  }
  const operations: WireCheckpoint['operations'] = [
    {
      version: 'v0.9',
      createSurface: {
        surfaceId: previous.surfaceId,
        catalogId: previous.catalogId,
        sendDataModel: false,
      },
    },
    {
      version: 'v0.9',
      updateComponents: { surfaceId: previous.surfaceId, components },
    },
    {
      version: 'v0.9',
      updateDataModel: {
        surfaceId: previous.surfaceId,
        path: '/',
        value: { fixedCriticalState: input.kind },
      },
    },
  ];
  return {
    catalogId: previous.catalogId,
    checkpointDigest: await digestCheckpointOperations(operations),
    operations,
    surfaceEpoch: previous.surfaceEpoch,
    surfaceId: previous.surfaceId,
    surfaceRevision: previous.surfaceRevision + 1,
  };
}

async function bootstrapCheckpoint(surfaceId: string): Promise<WireCheckpoint> {
  const operations: WireCheckpoint['operations'] = [
    {
      version: 'v0.9',
      createSurface: {
        surfaceId,
        catalogId: 'urn:a2ui-mesh:catalog:react-antd:generative:1',
        sendDataModel: false,
      },
    },
  ];
  return {
    surfaceId,
    catalogId: 'urn:a2ui-mesh:catalog:react-antd:generative:1',
    surfaceEpoch: 1,
    surfaceRevision: 1,
    checkpointDigest: await digestCheckpointOperations(operations),
    operations,
  };
}

/**
 * Real HTTP/SSE-capable gateway used until DYN2-05 installs the model orchestrator.
 * It intentionally reports model unavailability instead of parsing messages with regexes.
 */
export class DynamicV2ScaffoldGateway implements HostConversationGatewayPort {
  readonly #sessions = new Map<string, ScaffoldSession>();

  constructor(
    private readonly orchestrator?: ConversationalOrchestratorPort,
    private readonly foodCommands?: FoodCommandActionPort,
    private readonly foodReads?: FoodReadActionPort,
  ) {}

  async openConversation(
    input: Parameters<HostConversationGatewayPort['openConversation']>[0],
  ): Promise<HostConversationGatewayConversation> {
    const conversationId = randomUUID();
    const surfaceId = `surface:${conversationId}`;
    const presentation = await createDemoPresentationContracts();
    const localization = presentation.localizations[0];
    const theme = presentation.themes[0];
    const conversation: HostConversationGatewayConversation = {
      actionAuthority: {},
      checkpoint: await bootstrapCheckpoint(surfaceId),
      conversationHistoryHead: {
        cursor: `history:${conversationId}:0`,
        generation: 0,
        headSequence: 0,
        mode: 'empty',
      },
      conversationId,
      entrypointId: input.entrypointId,
      registrationId: 'dynamic-v2-demo',
      resolvedPresentation: {
        colorScheme: 'light',
        density: 'comfortable',
        locale: input.localeHint,
        localizationProfilePayloadDigest: localization.payloadDigest,
        themeProfilePayloadDigest: theme.payloadDigest,
        timeZone: input.timeZoneHint,
      },
      threadId: input.existingThreadId ?? randomUUID(),
    };
    this.#sessions.set(conversationId, {
      conversation,
      events: [],
      history: [],
      subscribers: new Set(),
      abortControllers: new Map(),
      historyHead: conversation.conversationHistoryHead,
      checkpoint: conversation.checkpoint,
      actionAuthority: {},
    });
    return conversation;
  }

  async sendMessage(
    input: Parameters<HostConversationGatewayPort['sendMessage']>[0],
  ): Promise<HostGatewayMessageResult> {
    const session = this.#session(input.conversationId);
    if (input.baseHistoryCursor !== session.historyHead.cursor) {
      throw new Error('HISTORY_CURSOR_CONFLICT');
    }
    const abortController = new AbortController();
    session.abortControllers.set(input.platformRunId, abortController);
    const assistantMessageId = `assistant:${input.messageId}`;
    const started = {
      type: 'RUN_STARTED' as const,
      threadId: session.conversation.threadId,
      runId: input.platformRunId,
    };
    const startedDelivery: HostConversationDeliveredEvent = {
      deliverySequence: session.events.length + 1,
      event: started,
      publishedAt: new Date().toISOString(),
      runStage: {
        platformRunId: input.platformRunId,
        stage: 'understanding',
        taskId: `task:${input.platformRunId}`,
      },
    };
    session.events.push(startedDelivery);
    for (const subscriber of session.subscribers) subscriber(startedDelivery);
    let text: string;
    let calledTool = false;
    let publicSummaryEvidence: ArtifactIdentity | undefined;
    let publication:
      Awaited<ReturnType<ConversationalGenerativeOrchestrator['run']>>['publication'] | undefined;
    try {
      if (this.orchestrator === undefined) {
        text = '动态模型尚未配置；当前连接已通过真实 HTTP/SSE Gateway。';
      } else {
        const outcome = await this.orchestrator.run({
          abortSignal: abortController.signal,
          context: {
            orchestrationState: 'BUSINESS_SEARCH',
            registrationId: session.conversation.registrationId,
            scenarioSessionId: `session:${session.conversation.threadId}`,
            stateVersion: session.checkpoint.surfaceRevision,
            subjectAuthorizationScopePayloadDigest: '6'.repeat(64),
            surfaceEpoch: session.checkpoint.surfaceEpoch,
            surfaceId: session.checkpoint.surfaceId,
            surfaceRevision: session.checkpoint.surfaceRevision + 1,
          },
          history: session.history.map((message) => ({
            role: message.role,
            text: message.body.kind === 'text' ? message.body.text : '',
          })),
          locale: session.conversation.resolvedPresentation.locale,
          platformRunId: input.platformRunId,
          threadId: session.conversation.threadId,
          utterance: input.content,
        });
        calledTool = outcome.calledTool;
        publicSummaryEvidence = outcome.publicSummaryEvidence;
        text = outcome.publicText;
        publication = outcome.publication;
        if (publication?.checkpoint !== undefined) {
          session.checkpoint = publication.checkpoint;
          session.actionAuthority = structuredClone(outcome.actionAuthority);
        }
      }
    } catch (error) {
      const internalReason = error instanceof Error ? error.message : '';
      const reasonCode = /^[A-Z][A-Z0-9_]*$/.test(internalReason)
        ? internalReason
        : error instanceof Error
          ? error.name
          : 'UNKNOWN_ERROR';
      text = abortController.signal.aborted
        ? '已停止当前请求。'
        : dynamicFailureMessage(reasonCode);
      if (!abortController.signal.aborted) {
        process.stderr.write(
          `${JSON.stringify({
            event: 'dynamic_decision_failed',
            platformRunId: input.platformRunId,
            reasonCode,
          })}\n`,
        );
      }
    } finally {
      session.abortControllers.delete(input.platformRunId);
    }
    const wireEvents: HostConversationWireEvent[] = [
      {
        type: 'TEXT_MESSAGE_START' as const,
        messageId: assistantMessageId,
        role: 'assistant' as const,
      },
      { type: 'TEXT_MESSAGE_CONTENT' as const, messageId: assistantMessageId, delta: text },
      { type: 'TEXT_MESSAGE_END' as const, messageId: assistantMessageId },
      ...(publication?.checkpoint === undefined
        ? []
        : [
            {
              type: 'ACTIVITY_SNAPSHOT' as const,
              messageId: `${assistantMessageId}:surface`,
              activityType: 'a2ui-surface' as const,
              content: { a2ui_operations: publication.checkpoint.operations },
              replace: true as const,
            },
          ]),
      {
        type: 'RUN_FINISHED' as const,
        threadId: session.conversation.threadId,
        runId: input.platformRunId,
        outcome: { type: 'success' as const },
      },
    ];
    const events = wireEvents.map((event, index): HostConversationDeliveredEvent => {
      const activity = event.type === 'ACTIVITY_SNAPSHOT';
      return {
        deliverySequence: session.events.length + index + 1,
        event,
        publishedAt: new Date().toISOString(),
        ...(activity && publication?.checkpoint !== undefined
          ? {
              checkpoint: publication.checkpoint,
              actionAuthority: structuredClone(session.actionAuthority),
              publicationEvidence: {
                ref: publication.evidence.ref,
                payloadDigest: publication.evidence.payloadDigest,
              },
              runStage: {
                platformRunId: input.platformRunId,
                stage: 'publishing' as const,
                taskId: `task:${input.platformRunId}`,
              },
            }
          : index === 0 && calledTool
            ? {
                runStage: {
                  platformRunId: input.platformRunId,
                  stage: 'calling_tool' as const,
                  taskId: `task:${input.platformRunId}`,
                },
              }
            : event.type === 'TEXT_MESSAGE_END' && publication !== undefined
              ? {
                  runStage: {
                    platformRunId: input.platformRunId,
                    stage: 'planning_ui' as const,
                    taskId: `task:${input.platformRunId}`,
                  },
                }
              : {}),
      };
    });
    session.events.push(...events);
    session.history.push(
      {
        body: { kind: 'text', text: input.content },
        messageId: input.messageId,
        platformRunId: input.platformRunId,
        role: 'user',
        sequence: session.history.length + 1,
      },
      {
        body: {
          ...(publicSummaryEvidence === undefined ? {} : { evidence: publicSummaryEvidence }),
          kind: 'text',
          text,
        },
        messageId: assistantMessageId,
        platformRunId: input.platformRunId,
        role: 'assistant',
        sequence: session.history.length + 2,
      },
    );
    for (const event of events) for (const subscriber of session.subscribers) subscriber(event);
    session.historyHead = {
      cursor: `history:${input.conversationId}:${session.history.length}`,
      generation: session.history.length,
      headSequence: session.history.length,
      mode: 'non_empty',
    };
    return {
      events: [startedDelivery, ...events],
      historyHead: session.historyHead,
      platformRunId: input.platformRunId,
      status: abortController.signal.aborted ? 'cancelled' : 'finished',
    };
  }

  subscribeConversationEvents(
    input: Parameters<HostConversationGatewayPort['subscribeConversationEvents']>[0],
  ): Promise<() => void> {
    const session = this.#session(input.conversationId);
    session.subscribers.add(input.onEvent);
    return Promise.resolve(() => session.subscribers.delete(input.onEvent));
  }

  syncConversation(
    input: Parameters<HostConversationGatewayPort['syncConversation']>[0],
  ): Promise<Awaited<ReturnType<HostConversationGatewayPort['syncConversation']>>> {
    const session = this.#session(input.conversationId);
    return Promise.resolve({
      events: session.events.filter(
        (event) => event.deliverySequence > input.lastSeenEventSequence,
      ),
      historyHead: session.historyHead,
      messages: [...session.history],
    });
  }

  cancelConversationRun(
    input: Parameters<HostConversationGatewayPort['cancelConversationRun']>[0],
  ): Promise<Awaited<ReturnType<HostConversationGatewayPort['cancelConversationRun']>>> {
    const session = this.#session(input.conversationId);
    const controller = session.abortControllers.get(input.targetRunId);
    if (controller === undefined) {
      return Promise.resolve({ platformRunId: input.targetRunId, status: 'duplicate' });
    }
    controller.abort();
    return Promise.resolve({ platformRunId: input.targetRunId, status: 'accepted' });
  }

  async dispatchAction(
    input: Parameters<HostConversationGatewayPort['dispatchAction']>[0],
  ): Promise<Awaited<ReturnType<HostConversationGatewayPort['dispatchAction']>>> {
    const session = this.#session(input.conversationId);
    assertCurrentActionAuthority({
      action: input.action,
      actual: input.actionAuthority,
      checkpoint: session.checkpoint,
      expected: session.actionAuthority,
      threadId: session.conversation.threadId,
    });
    const taskKey = session.conversation.threadId;
    let checkpoint: WireCheckpoint;
    let nextAction: string | undefined;
    if (input.action.name === 'item.select' || input.action.name === 'quote.refresh') {
      if (this.orchestrator?.replanFoodAction === undefined || this.foodReads === undefined) {
        throw new Error('FOOD_READ_RUNTIME_UNAVAILABLE');
      }
      const platformRunId = `action:${randomUUID()}`;
      const projection = await this.foodReads.executeAction(
        taskKey,
        input.action.name,
        input.action.context,
      );
      const outcome = await this.orchestrator.replanFoodAction({
        abortSignal: new AbortController().signal,
        context: {
          orchestrationState: 'FOOD_ACTION',
          registrationId: session.conversation.registrationId,
          scenarioSessionId: `session:${session.conversation.threadId}`,
          stateVersion: session.checkpoint.surfaceRevision,
          subjectAuthorizationScopePayloadDigest: '6'.repeat(64),
          surfaceEpoch: session.checkpoint.surfaceEpoch,
          surfaceId: session.checkpoint.surfaceId,
          surfaceRevision: session.checkpoint.surfaceRevision + 1,
        },
        locale: session.conversation.resolvedPresentation.locale,
        platformRunId,
        publicText:
          input.action.name === 'item.select'
            ? '已读取菜品详情，请选择口味和份数。'
            : '已按当前选择生成最新报价。',
        threadId: taskKey,
        toolEvidence: projection.toolEvidence,
        uiData: projection.uiData,
      });
      if (outcome.publication?.checkpoint === undefined) {
        throw new Error('FOOD_ACTION_UI_PLANNING_FAILED');
      }
      session.checkpoint = outcome.publication.checkpoint;
      session.actionAuthority = structuredClone(outcome.actionAuthority);
      return {
        actionAuthority: structuredClone(session.actionAuthority),
        checkpoint: session.checkpoint,
      };
    }
    if (this.foodCommands === undefined) throw new Error('FOOD_COMMAND_RUNTIME_UNAVAILABLE');
    if (input.action.name === 'quote.confirm') {
      const quoteRef = input.action.context['quoteRef'];
      if (typeof quoteRef !== 'string') throw new Error('FOOD_QUOTE_REF_INVALID');
      const confirmed = this.foodCommands.confirmQuote(taskKey, quoteRef).payload;
      const currency = confirmed['currency'];
      const dishName = confirmed['dishName'];
      const quantity = confirmed['quantity'];
      const spicyLevel = confirmed['spicyLevel'];
      const totalMinor = confirmed['totalMinor'];
      if (
        typeof currency !== 'string' ||
        typeof dishName !== 'string' ||
        !Number.isSafeInteger(quantity) ||
        typeof spicyLevel !== 'string' ||
        !Number.isSafeInteger(totalMinor)
      ) {
        throw new Error('FOOD_QUOTE_INVALID');
      }
      nextAction = 'order.submit';
      checkpoint = await criticalCheckpoint(session.checkpoint, {
        currency,
        dishName,
        kind: 'order_review',
        quantity: Number(quantity),
        quoteRef,
        spicyLevel,
        totalMinor: Number(totalMinor),
      });
    } else if (
      input.action.name === 'order.submit' ||
      input.action.name === 'order.status.refresh'
    ) {
      const result = await this.foodCommands.submitOrder(taskKey);
      const succeeded = result.payload['status'] === 'succeeded';
      if (succeeded) {
        const orderRef = result.payload['orderRef'];
        const paymentAttemptRef = result.payload['paymentAttemptRef'];
        if (typeof orderRef !== 'string' || typeof paymentAttemptRef !== 'string') {
          throw new Error('FOOD_ORDER_RESULT_INVALID');
        }
        nextAction = 'payment.open';
        checkpoint = await criticalCheckpoint(session.checkpoint, {
          kind: 'order_ready',
          orderRef,
          paymentAttemptRef,
        });
      } else {
        const operationRef = result.payload['operationRef'];
        if (typeof operationRef !== 'string') throw new Error('FOOD_ORDER_RESULT_INVALID');
        nextAction = 'order.status.refresh';
        checkpoint = await criticalCheckpoint(session.checkpoint, {
          kind: 'order_reconciling',
          operationRef,
        });
      }
    } else if (input.action.name === 'payment.open') {
      try {
        const result = await this.foodCommands.openPayment(taskKey);
        const orderRef = result.payload['orderRef'];
        const paymentAttemptRef = result.payload['paymentAttemptRef'];
        if (typeof orderRef !== 'string' || typeof paymentAttemptRef !== 'string') {
          throw new Error('PAYMENT_TRUTH_INVALID');
        }
        const succeeded = result.payload['status'] === 'succeeded';
        nextAction = succeeded ? undefined : 'payment.status.refresh';
        checkpoint = await criticalCheckpoint(session.checkpoint, {
          kind: succeeded ? 'payment_success' : 'payment_pending',
          orderRef,
          paymentAttemptRef,
        });
      } catch {
        nextAction = 'payment.open';
        checkpoint = await criticalCheckpoint(session.checkpoint, {
          kind: 'payment_failure',
          message: '安全支付未完成。可重新打开同一支付尝试，不会创建第二个订单。',
        });
      }
    } else if (input.action.name === 'payment.status.refresh') {
      const result = await this.foodCommands.refreshPayment(taskKey);
      const orderRef = result.payload['orderRef'];
      const paymentAttemptRef = result.payload['paymentAttemptRef'];
      if (typeof orderRef !== 'string' || typeof paymentAttemptRef !== 'string') {
        throw new Error('PAYMENT_TRUTH_INVALID');
      }
      const succeeded = result.payload['status'] === 'succeeded';
      nextAction = succeeded ? undefined : 'payment.status.refresh';
      checkpoint = await criticalCheckpoint(session.checkpoint, {
        kind: succeeded ? 'payment_success' : 'payment_pending',
        orderRef,
        paymentAttemptRef,
      });
    } else {
      throw new Error('ACTION_NOT_ALLOWED');
    }
    session.checkpoint = checkpoint;
    session.actionAuthority = {
      allowedActions: nextAction === undefined ? [] : [nextAction],
      checkpointDigest: checkpoint.checkpointDigest,
      stateVersion: checkpoint.surfaceRevision,
      surfaceId: checkpoint.surfaceId,
      surfaceRevision: checkpoint.surfaceRevision,
      taskId: `food-order:${taskKey}`,
    };
    return { actionAuthority: structuredClone(session.actionAuthority), checkpoint };
  }

  closeConversation(
    input: Parameters<NonNullable<HostConversationGatewayPort['closeConversation']>>[0],
  ): Promise<void> {
    this.#sessions.delete(input.conversationId);
    return Promise.resolve();
  }

  #session(conversationId: string): ScaffoldSession {
    const session = this.#sessions.get(conversationId);
    if (session === undefined) throw new Error('CONVERSATION_NOT_FOUND');
    return session;
  }
}
