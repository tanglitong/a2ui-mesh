import { afterEach, describe, expect, it, vi } from 'vitest';

import { FoodReadCoordinator } from './food-read-coordinator.js';
import { FoodOrderingWorkflowGuard } from './food-workflow-guard.js';

afterEach(() => vi.unstubAllGlobals());

function response(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    headers: { 'content-type': 'application/json' },
    status,
  });
}

describe('FoodReadCoordinator', () => {
  it('turns item selection and Draft context into guarded authoritative READ projections', async () => {
    const fetchMock = vi.fn((request: string | URL | Request, init?: RequestInit) => {
      const url =
        typeof request === 'string' ? request : request instanceof URL ? request.href : request.url;
      if (url.endsWith('/menu.detail')) {
        return Promise.resolve(
          response({
            entity: 'menu_item_detail',
            rows: [
              {
                description: '鸡丁、花生与干辣椒',
                dishId: 'dish-kung-pao',
                name: '宫保鸡丁',
                portions: [1, 2, 3],
                priceMinor: 3200,
                spicyLevels: ['不辣', '中辣'],
              },
            ],
            total: 1,
          }),
        );
      }
      if (typeof init?.body !== 'string') throw new Error('expected JSON request body');
      expect(JSON.parse(init.body)).toEqual({
        dishId: 'dish-kung-pao',
        quantity: 2,
        spicyLevel: '中辣',
      });
      return Promise.resolve(
        response({
          entity: 'food_quote',
          rows: [
            {
              currency: 'CNY',
              dishId: 'dish-kung-pao',
              dishName: '宫保鸡丁',
              quantity: 2,
              quoteRef: 'quote:dish-kung-pao:2:中辣',
              spicyLevel: '中辣',
              totalMinor: 6400,
            },
          ],
          total: 1,
        }),
      );
    });
    vi.stubGlobal('fetch', fetchMock);
    const guard = new FoodOrderingWorkflowGuard();
    const coordinator = new FoodReadCoordinator('http://business.test', guard);

    const detail = await coordinator.executeAction('thread-1', 'item.select', {
      dishId: 'dish-kung-pao',
    });
    expect(detail.uiData).toMatchObject({
      draft: { quantity: 1, spicyLevel: [] },
      entity: 'menu_item_detail',
      item: { dishId: 'dish-kung-pao', name: '宫保鸡丁' },
      workflow: { dishId: 'dish-kung-pao', state: 'ITEM_SELECTED', stateVersion: 1 },
    });

    const quote = await coordinator.executeAction('thread-1', 'quote.refresh', {
      dishId: 'dish-kung-pao',
      quantity: 2,
      spicyLevel: ['中辣'],
    });
    expect(quote.uiData).toMatchObject({
      draft: { quantity: 2, spicyLevel: ['中辣'] },
      entity: 'food_quote',
      quote: { quoteRef: 'quote:dish-kung-pao:2:中辣', totalMinor: 6400 },
      workflow: {
        dishId: 'dish-kung-pao',
        quantity: 2,
        quoteRef: 'quote:dish-kung-pao:2:中辣',
        spicyLevel: '中辣',
        state: 'QUOTED',
        stateVersion: 2,
      },
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('rejects skipped and stale customization before dispatching the Business API', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const guard = new FoodOrderingWorkflowGuard();
    const coordinator = new FoodReadCoordinator('http://business.test', guard);

    await expect(
      coordinator.executeAction('thread-1', 'quote.refresh', {
        dishId: 'dish-kung-pao',
        quantity: 2,
        spicyLevel: ['中辣'],
      }),
    ).rejects.toThrow('FOOD_DISH_SELECTION_REQUIRED');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('preserves an allowlisted authoritative customization rejection', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        response({
          entity: 'menu_item_detail',
          rows: [
            {
              description: '咸鲜微甜',
              dishId: 'dish-kung-pao',
              name: '宫保鸡丁',
              portions: [1],
              priceMinor: 3200,
              spicyLevels: ['不辣'],
            },
          ],
          total: 1,
        }),
      )
      .mockResolvedValueOnce(response({ reasonCode: 'FOOD_CUSTOMIZATION_INVALID' }, 400));
    vi.stubGlobal('fetch', fetchMock);
    const coordinator = new FoodReadCoordinator(
      'http://business.test',
      new FoodOrderingWorkflowGuard(),
    );
    await coordinator.executeAction('thread-1', 'item.select', {
      dishId: 'dish-kung-pao',
    });

    await expect(
      coordinator.executeAction('thread-1', 'quote.refresh', {
        dishId: 'dish-kung-pao',
        quantity: 2,
        spicyLevel: ['中辣'],
      }),
    ).rejects.toThrow('FOOD_CUSTOMIZATION_INVALID');
  });
});
