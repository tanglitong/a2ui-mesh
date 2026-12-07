import { CommandRuntime, MemoryCommandStore } from '@a2ui-mesh/command-runtime';
import type { CommandPort, CommandRecord } from '@a2ui-mesh/command-runtime';
import { parseJsonObject, type JsonObject } from '@a2ui-mesh/contracts';

import type { FoodOrderingWorkflowGuard } from './food-workflow-guard.js';

class CommandIds {
  #next = 0;
  next(): string {
    return `demo-command-attempt-${++this.#next}`;
  }
}

export interface FoodCommandResult {
  readonly kind: 'order' | 'payment' | 'quote_confirmation';
  readonly payload: JsonObject;
}

/** Explicit Action boundary for COMMAND and Trusted Host operations; never called by the model. */
export class FoodCommandCoordinator {
  readonly #commands = new CommandRuntime({
    clock: { now: () => new Date() },
    idGenerator: new CommandIds(),
    store: new MemoryCommandStore(),
  });
  readonly #ordersByTask = new Map<string, JsonObject>();

  constructor(
    private readonly businessApiUrl: string,
    private readonly guard: FoodOrderingWorkflowGuard,
  ) {}

  confirmQuote(taskKey: string, quoteRef: string): FoodCommandResult {
    const snapshot = this.guard.confirmQuote(taskKey, quoteRef);
    return {
      kind: 'quote_confirmation',
      payload: { ...snapshot },
    };
  }

  async submitOrder(taskKey: string): Promise<FoodCommandResult> {
    const workflow = this.guard.assertCanSubmit(taskKey);
    const quoteRef = workflow.quoteRef;
    if (quoteRef === undefined) throw new Error('FOOD_QUOTE_CONFIRMATION_REQUIRED');
    const claim = await this.#commands.claim({
      actionId: 'order.submit',
      commandNamespace: 'dynamic-v2-food-order',
      input: { quoteRef },
      logicalOperationKey: `${taskKey}:${quoteRef}`,
      partition: {
        environment: 'development',
        organizationId: 'a2ui-mesh-demo',
        projectId: 'react-demo',
        tenantId: 'local-demo',
      },
      queryToolId: 'order.get_by_command_id@1',
      scenarioSessionId: `session:${taskKey}`,
      toolId: 'order.create_with_payment_attempt@1',
    });
    const record = await this.#commands.dispatch(claim.record, this.#orderPort());
    const payload = this.#commandPayload(record);
    if (record.status === 'succeeded') this.#ordersByTask.set(taskKey, payload);
    return { kind: 'order', payload };
  }

  async openPayment(taskKey: string): Promise<FoodCommandResult> {
    const order = this.#ordersByTask.get(taskKey);
    if (order === undefined) throw new Error('FOOD_ORDER_REQUIRED');
    const paymentAttemptRef = order['paymentAttemptRef'];
    if (typeof paymentAttemptRef !== 'string') throw new Error('FOOD_ORDER_REQUIRED');
    const launch = await this.#json(`${this.businessApiUrl}/v1/payments/launch`, {
      body: { paymentAttemptRef },
      method: 'POST',
    });
    if (
      launch['trustedCapabilityId'] !== 'demo-payment-host-v1' ||
      typeof launch['launchId'] !== 'string'
    ) {
      throw new Error('TRUSTED_PAYMENT_LAUNCH_INVALID');
    }
    // This call simulates an isolated payment provider callback in the local demo. The launch
    // response itself is never treated as success; the Gateway must re-read server truth below.
    await this.#json(
      `${this.businessApiUrl}/v1/payments/${encodeURIComponent(paymentAttemptRef)}/provider-confirm`,
      { body: {}, method: 'POST' },
    );
    const truth = await this.#json(
      `${this.businessApiUrl}/v1/payments/${encodeURIComponent(paymentAttemptRef)}`,
      { method: 'GET' },
    );
    const status = truth['status'];
    if (status !== 'pending' && status !== 'succeeded') {
      throw new Error('PAYMENT_TRUTH_INVALID');
    }
    return {
      kind: 'payment',
      payload: {
        launchId: launch['launchId'],
        orderRef: order['orderRef'] ?? null,
        paymentAttemptRef,
        status,
        trustedCapabilityId: launch['trustedCapabilityId'],
      },
    };
  }

  async refreshPayment(taskKey: string): Promise<FoodCommandResult> {
    const order = this.#ordersByTask.get(taskKey);
    if (order === undefined) throw new Error('FOOD_ORDER_REQUIRED');
    const paymentAttemptRef = order['paymentAttemptRef'];
    if (typeof paymentAttemptRef !== 'string') throw new Error('FOOD_ORDER_REQUIRED');
    const truth = await this.#json(
      `${this.businessApiUrl}/v1/payments/${encodeURIComponent(paymentAttemptRef)}`,
      { method: 'GET' },
    );
    const status = truth['status'];
    if (status !== 'pending' && status !== 'succeeded') {
      throw new Error('PAYMENT_TRUTH_INVALID');
    }
    return {
      kind: 'payment',
      payload: {
        orderRef: order['orderRef'] ?? null,
        paymentAttemptRef,
        status,
      },
    };
  }

  #orderPort(): CommandPort {
    return {
      dispatch: async ({ businessCommandId, input }) => {
        const result = await this.#json(`${this.businessApiUrl}/v1/orders`, {
          body: { businessCommandId, ...input },
          method: 'POST',
        });
        return result['status'] === 'succeeded'
          ? { status: 'succeeded', result }
          : { status: 'rejected', code: 'ORDER_REJECTED', result };
      },
      query: async ({ businessCommandId }) => {
        const result = await this.#json(
          `${this.businessApiUrl}/v1/orders/by-command/${encodeURIComponent(businessCommandId)}`,
          { method: 'GET' },
        );
        return result['status'] === 'succeeded'
          ? { status: 'succeeded', result }
          : { status: 'not_found' };
      },
    };
  }

  #commandPayload(record: CommandRecord): JsonObject {
    if (record.status === 'succeeded') return structuredClone(record.result);
    if (record.status === 'rejected') {
      throw new Error(`ORDER_REJECTED:${record.rejectionCode}`);
    }
    return {
      businessCommandId: record.businessCommandId,
      operationRef: `command:${record.businessCommandId}`,
      status: 'reconciling',
    };
  }

  async #json(
    url: string,
    request: { readonly body?: JsonObject; readonly method: 'GET' | 'POST' },
  ): Promise<JsonObject> {
    const response = await fetch(url, {
      ...(request.body === undefined ? {} : { body: JSON.stringify(request.body) }),
      headers: { 'content-type': 'application/json' },
      method: request.method,
    });
    if (!response.ok) throw new Error('DEMO_TRANSACTION_API_FAILED');
    return parseJsonObject(await response.json());
  }
}
