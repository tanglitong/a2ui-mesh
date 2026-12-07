import { afterEach, describe, expect, it } from 'vitest';
import { parseJsonObject } from '@a2ui-mesh/contracts';

import { createDemoBusinessApiApp } from './app.js';

const apps: ReturnType<typeof createDemoBusinessApiApp>[] = [];

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.stop()));
});

describe('Demo Business API process', () => {
  it('serves health and a real JSON round trip', async () => {
    const app = createDemoBusinessApiApp({ host: '127.0.0.1', port: 0, requestTimeoutMs: 1_000 });
    apps.push(app);
    const address = await app.start();
    const health = await fetch(`http://${address.host}:${address.port}/health`);
    expect(await health.json()).toEqual({ service: 'a2ui-mesh-demo-business-api', status: 'ok' });
    const response = await fetch(`http://${address.host}:${address.port}/v1/demo/echo`, {
      body: JSON.stringify({ message: 'real-http' }),
      headers: { 'content-type': 'application/json' },
      method: 'POST',
    });
    expect(await response.json()).toEqual({ accepted: true, data: { message: 'real-http' } });
  });

  it('serves validated business search over real HTTP', async () => {
    const app = createDemoBusinessApiApp({ host: '127.0.0.1', port: 0, requestTimeoutMs: 1_000 });
    apps.push(app);
    const address = await app.start();
    const response = await fetch(`http://${address.host}:${address.port}/v1/search`, {
      body: JSON.stringify({
        entity: 'user',
        filters: [{ field: 'displayName', operator: 'contains', value: '演示用户08' }],
        select: ['userId', 'displayName', 'email'],
        sort: [],
        page: 1,
        limit: 20,
        aggregations: [{ alias: 'matches', operation: 'count' }],
      }),
      headers: { 'content-type': 'application/json' },
      method: 'POST',
    });
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      aggregations: { matches: 1 },
      total: 1,
      rows: [{ userId: 'U-008', displayName: '演示用户08', email: 'demo08@example.com' }],
    });
  });

  it('serves menu and quote READ tools over real HTTP', async () => {
    const app = createDemoBusinessApiApp({ host: '127.0.0.1', port: 0, requestTimeoutMs: 1_000 });
    apps.push(app);
    const address = await app.start();
    const menuResponse = await fetch(`http://${address.host}:${address.port}/v1/food/menu.list`, {
      body: JSON.stringify({ servings: 2, spicy: true }),
      headers: { 'content-type': 'application/json' },
      method: 'POST',
    });
    await expect(menuResponse.json()).resolves.toMatchObject({ entity: 'menu_item', total: 2 });
    const quoteResponse = await fetch(
      `http://${address.host}:${address.port}/v1/food/quote.calculate`,
      {
        body: JSON.stringify({
          dishId: 'dish-pepper-beef',
          quantity: 2,
          spicyLevel: '微辣',
        }),
        headers: { 'content-type': 'application/json' },
        method: 'POST',
      },
    );
    await expect(quoteResponse.json()).resolves.toMatchObject({
      entity: 'food_quote',
      rows: [{ dishName: '黑椒牛柳', totalMinor: 8400 }],
    });
  });

  it('keeps order creation idempotent and payment success behind server truth', async () => {
    const app = createDemoBusinessApiApp({ host: '127.0.0.1', port: 0, requestTimeoutMs: 1_000 });
    apps.push(app);
    const address = await app.start();
    const baseUrl = `http://${address.host}:${address.port}`;
    const create = () =>
      fetch(`${baseUrl}/v1/orders`, {
        body: JSON.stringify({ businessCommandId: 'command-http-1', quoteRef: 'quote-http-1' }),
        headers: { 'content-type': 'application/json' },
        method: 'POST',
      }).then((response) => response.json());
    const first: unknown = await create();
    expect(await create()).toEqual(first);
    const order = parseJsonObject(first);
    if (typeof order['paymentAttemptRef'] !== 'string') throw new Error('PAYMENT_REF_MISSING');
    const before = await fetch(
      `${baseUrl}/v1/payments/${encodeURIComponent(order['paymentAttemptRef'])}`,
    );
    await expect(before.json()).resolves.toMatchObject({ status: 'pending' });
    await fetch(
      `${baseUrl}/v1/payments/${encodeURIComponent(order['paymentAttemptRef'])}/provider-confirm`,
      { method: 'POST', body: '{}', headers: { 'content-type': 'application/json' } },
    );
    const after = await fetch(
      `${baseUrl}/v1/payments/${encodeURIComponent(order['paymentAttemptRef'])}`,
    );
    await expect(after.json()).resolves.toMatchObject({ status: 'succeeded' });
  });
});
