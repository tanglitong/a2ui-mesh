import { parseJsonObject, type JsonObject } from '@a2ui-mesh/contracts';

interface StoredOrder {
  readonly businessCommandId: string;
  readonly orderRef: string;
  readonly paymentAttemptRef: string;
  readonly quoteRef: string;
}

/** Traditional idempotent order/payment API used to prove the Mesh COMMAND boundary. */
export class DemoFoodTransactionStore {
  readonly #orders = new Map<string, StoredOrder>();
  readonly #paymentStatus = new Map<string, 'pending' | 'succeeded'>();

  createOrder(input: unknown): JsonObject {
    const value = parseJsonObject(input);
    const businessCommandId = value['businessCommandId'];
    const quoteRef = value['quoteRef'];
    if (
      typeof businessCommandId !== 'string' ||
      businessCommandId.length === 0 ||
      typeof quoteRef !== 'string' ||
      quoteRef.length === 0
    ) {
      throw new Error('ORDER_CREATE_INPUT_INVALID');
    }
    const existing = this.#orders.get(businessCommandId);
    if (existing !== undefined) {
      if (existing.quoteRef !== quoteRef) throw new Error('ORDER_COMMAND_DIGEST_CONFLICT');
      return { ...existing, status: 'succeeded' };
    }
    const suffix = businessCommandId.slice(0, 12);
    const order: StoredOrder = {
      businessCommandId,
      orderRef: `order:${suffix}`,
      paymentAttemptRef: `payment:${suffix}:1`,
      quoteRef,
    };
    this.#orders.set(businessCommandId, order);
    this.#paymentStatus.set(order.paymentAttemptRef, 'pending');
    return { ...order, status: 'succeeded' };
  }

  queryOrder(businessCommandId: string): JsonObject {
    const order = this.#orders.get(businessCommandId);
    return order === undefined ? { status: 'not_found' } : { ...order, status: 'succeeded' };
  }

  preparePayment(input: unknown): JsonObject {
    const value = parseJsonObject(input);
    const paymentAttemptRef = value['paymentAttemptRef'];
    if (typeof paymentAttemptRef !== 'string' || !this.#paymentStatus.has(paymentAttemptRef)) {
      throw new Error('PAYMENT_ATTEMPT_NOT_FOUND');
    }
    return {
      launchId: `launch:${paymentAttemptRef}`,
      paymentAttemptRef,
      trustedCapabilityId: 'demo-payment-host-v1',
    };
  }

  completePayment(paymentAttemptRef: string): JsonObject {
    if (!this.#paymentStatus.has(paymentAttemptRef)) throw new Error('PAYMENT_ATTEMPT_NOT_FOUND');
    this.#paymentStatus.set(paymentAttemptRef, 'succeeded');
    return { accepted: true, providerEventId: `provider:${paymentAttemptRef}` };
  }

  queryPayment(paymentAttemptRef: string): JsonObject {
    const status = this.#paymentStatus.get(paymentAttemptRef);
    if (status === undefined) throw new Error('PAYMENT_ATTEMPT_NOT_FOUND');
    return { paymentAttemptRef, status };
  }
}
