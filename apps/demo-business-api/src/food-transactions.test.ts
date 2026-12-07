import { describe, expect, it } from 'vitest';

import { DemoFoodTransactionStore } from './food-transactions.js';

describe('DemoFoodTransactionStore', () => {
  it('creates one order per business command and rejects conflicting replays', () => {
    const store = new DemoFoodTransactionStore();
    const first = store.createOrder({ businessCommandId: 'command-1', quoteRef: 'quote-1' });
    expect(store.createOrder({ businessCommandId: 'command-1', quoteRef: 'quote-1' })).toEqual(
      first,
    );
    expect(() =>
      store.createOrder({ businessCommandId: 'command-1', quoteRef: 'quote-2' }),
    ).toThrow('ORDER_COMMAND_DIGEST_CONFLICT');
  });

  it('reports payment success only after provider confirmation changes business truth', () => {
    const store = new DemoFoodTransactionStore();
    const order = store.createOrder({ businessCommandId: 'command-2', quoteRef: 'quote-2' });
    const paymentAttemptRef = order['paymentAttemptRef'];
    if (typeof paymentAttemptRef !== 'string') throw new Error('PAYMENT_REF_MISSING');
    expect(store.preparePayment({ paymentAttemptRef })).toMatchObject({
      trustedCapabilityId: 'demo-payment-host-v1',
    });
    expect(store.queryPayment(paymentAttemptRef)).toMatchObject({ status: 'pending' });
    store.completePayment(paymentAttemptRef);
    expect(store.queryPayment(paymentAttemptRef)).toMatchObject({ status: 'succeeded' });
  });
});
