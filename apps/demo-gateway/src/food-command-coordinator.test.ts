import { createServer, type Server } from 'node:http';

import { afterEach, describe, expect, it } from 'vitest';

import { FoodCommandCoordinator } from './food-command-coordinator.js';
import { FoodOrderingWorkflowGuard } from './food-workflow-guard.js';

const servers: Server[] = [];

afterEach(async () => {
  await Promise.all(
    servers
      .splice(0)
      .map(
        (server) =>
          new Promise<void>((resolve, reject) =>
            server.close((error) => (error === undefined ? resolve() : reject(error))),
          ),
      ),
  );
});

async function transactionApi(
  options: {
    readonly loseFirstOrderResponse?: boolean;
    readonly skipProviderConfirmation?: boolean;
  } = {},
) {
  let orderDispatches = 0;
  let paymentSucceeded = false;
  const server = createServer((request, response) => {
    const pathname = new URL(request.url ?? '/', 'http://127.0.0.1').pathname;
    response.setHeader('content-type', 'application/json');
    if (request.method === 'POST' && pathname === '/v1/orders') {
      orderDispatches += 1;
      if (options.loseFirstOrderResponse === true && orderDispatches === 1) {
        request.socket.destroy();
        return;
      }
      response.end(
        JSON.stringify({
          orderRef: 'order:1',
          paymentAttemptRef: 'payment:1',
          status: 'succeeded',
        }),
      );
      return;
    }
    if (request.method === 'GET' && pathname.startsWith('/v1/orders/by-command/')) {
      response.end(
        JSON.stringify({
          orderRef: 'order:recovered',
          paymentAttemptRef: 'payment:1',
          status: 'succeeded',
        }),
      );
      return;
    }
    if (request.method === 'POST' && pathname === '/v1/payments/launch') {
      response.end(
        JSON.stringify({
          launchId: 'launch:1',
          paymentAttemptRef: 'payment:1',
          trustedCapabilityId: 'demo-payment-host-v1',
        }),
      );
      return;
    }
    if (request.method === 'POST' && pathname.endsWith('/provider-confirm')) {
      if (options.skipProviderConfirmation !== true) paymentSucceeded = true;
      response.end(JSON.stringify({ accepted: true }));
      return;
    }
    if (request.method === 'GET' && pathname === '/v1/payments/payment%3A1') {
      response.end(
        JSON.stringify({
          paymentAttemptRef: 'payment:1',
          status: paymentSucceeded ? 'succeeded' : 'pending',
        }),
      );
      return;
    }
    response.statusCode = 404;
    response.end(JSON.stringify({ status: 'not_found' }));
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (address === null || typeof address === 'string')
    throw new Error('TEST_SERVER_ADDRESS_INVALID');
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    orderDispatches: () => orderDispatches,
  };
}

describe('FoodCommandCoordinator', () => {
  it('requires explicit confirmation, deduplicates order submit and trusts only queried payment truth', async () => {
    const api = await transactionApi();
    const guard = new FoodOrderingWorkflowGuard();
    guard.recordSelection('thread-1', 'dish-kung-pao');
    guard.recordQuote(
      'thread-1',
      { dishId: 'dish-kung-pao', quantity: 2, spicyLevel: '中辣' },
      {
        currency: 'CNY',
        dishName: '宫保鸡丁',
        quoteRef: 'quote:1',
        totalMinor: 6400,
      },
    );
    const commands = new FoodCommandCoordinator(api.baseUrl, guard);
    await expect(commands.submitOrder('thread-1')).rejects.toThrow(
      'FOOD_QUOTE_CONFIRMATION_REQUIRED',
    );
    commands.confirmQuote('thread-1', 'quote:1');
    const first = await commands.submitOrder('thread-1');
    const duplicate = await commands.submitOrder('thread-1');
    expect(first).toEqual(duplicate);
    expect(api.orderDispatches()).toBe(1);
    await expect(commands.openPayment('thread-1')).resolves.toMatchObject({
      kind: 'payment',
      payload: { status: 'succeeded', trustedCapabilityId: 'demo-payment-host-v1' },
    });
  });

  it('recovers a lost order response by querying the original stable command id', async () => {
    const api = await transactionApi({ loseFirstOrderResponse: true });
    const guard = new FoodOrderingWorkflowGuard();
    guard.recordSelection('thread-recovery', 'dish-kung-pao');
    guard.recordQuote(
      'thread-recovery',
      { dishId: 'dish-kung-pao', quantity: 2, spicyLevel: '中辣' },
      {
        currency: 'CNY',
        dishName: '宫保鸡丁',
        quoteRef: 'quote:recovery',
        totalMinor: 6400,
      },
    );
    guard.confirmQuote('thread-recovery', 'quote:recovery');
    const commands = new FoodCommandCoordinator(api.baseUrl, guard);
    await expect(commands.submitOrder('thread-recovery')).resolves.toMatchObject({
      payload: { status: 'reconciling' },
    });
    await expect(commands.submitOrder('thread-recovery')).resolves.toMatchObject({
      payload: { orderRef: 'order:recovered', status: 'succeeded' },
    });
    expect(api.orderDispatches()).toBe(1);
  });

  it('keeps payment pending when the provider callback has not changed server truth', async () => {
    const api = await transactionApi({ skipProviderConfirmation: true });
    const guard = new FoodOrderingWorkflowGuard();
    guard.recordSelection('thread-pending', 'dish-kung-pao');
    guard.recordQuote(
      'thread-pending',
      { dishId: 'dish-kung-pao', quantity: 2, spicyLevel: '中辣' },
      {
        currency: 'CNY',
        dishName: '宫保鸡丁',
        quoteRef: 'quote:pending',
        totalMinor: 6400,
      },
    );
    guard.confirmQuote('thread-pending', 'quote:pending');
    const commands = new FoodCommandCoordinator(api.baseUrl, guard);
    await commands.submitOrder('thread-pending');
    await expect(commands.openPayment('thread-pending')).resolves.toMatchObject({
      payload: { paymentAttemptRef: 'payment:1', status: 'pending' },
    });
    await expect(commands.refreshPayment('thread-pending')).resolves.toMatchObject({
      payload: { paymentAttemptRef: 'payment:1', status: 'pending' },
    });
    expect(api.orderDispatches()).toBe(1);
  });
});
