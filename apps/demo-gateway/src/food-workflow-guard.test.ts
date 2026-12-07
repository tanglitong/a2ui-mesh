import { describe, expect, it } from 'vitest';

import { FoodOrderingWorkflowGuard } from './food-workflow-guard.js';

describe('FoodOrderingWorkflowGuard', () => {
  it('rejects customization, confirmation and submit when prerequisites are missing', () => {
    const guard = new FoodOrderingWorkflowGuard();
    expect(() =>
      guard.prepareRead('thread-1', 'quote.calculate', {
        dishId: 'dish-kung-pao',
        quantity: 2,
        spicyLevel: '中辣',
      }),
    ).toThrow('FOOD_DISH_SELECTION_REQUIRED');
    expect(() => guard.confirmQuote('thread-1', 'quote-1')).toThrow(
      'FOOD_QUOTE_CONFIRMATION_REQUIRED',
    );
    expect(() => guard.assertCanSubmit('thread-1')).toThrow('FOOD_QUOTE_CONFIRMATION_REQUIRED');
  });

  it('allows selection and a complete quote but requires explicit quote confirmation to submit', () => {
    const guard = new FoodOrderingWorkflowGuard();
    guard.prepareRead('thread-1', 'menu.detail', { dishId: 'dish-kung-pao' });
    guard.recordSelection('thread-1', 'dish-kung-pao');
    guard.prepareRead('thread-1', 'quote.calculate', {
      dishId: 'dish-kung-pao',
      quantity: 2,
      spicyLevel: '中辣',
    });
    guard.recordQuote(
      'thread-1',
      { dishId: 'dish-kung-pao', quantity: 2, spicyLevel: '中辣' },
      {
        currency: 'CNY',
        dishName: '宫保鸡丁',
        quoteRef: 'quote-1',
        totalMinor: 6400,
      },
    );
    expect(() => guard.assertCanSubmit('thread-1')).toThrow('FOOD_QUOTE_CONFIRMATION_REQUIRED');
    guard.confirmQuote('thread-1', 'quote-1');
    expect(guard.assertCanSubmit('thread-1')).toMatchObject({ state: 'QUOTE_CONFIRMED' });
  });
});
