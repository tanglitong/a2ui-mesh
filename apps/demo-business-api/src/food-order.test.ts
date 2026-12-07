import { describe, expect, it } from 'vitest';

import { executeFoodRead, validateFoodReadInput } from './food-order.js';

describe('food order READ API', () => {
  it('lists varied menu data and returns one selected detail', () => {
    const list = executeFoodRead('menu.list', validateFoodReadInput('menu.list', {}));
    expect(list['total']).toBe(3);
    const detail = executeFoodRead(
      'menu.detail',
      validateFoodReadInput('menu.detail', { dishId: 'dish-pepper-beef' }),
    );
    expect(detail['rows']).toEqual([
      expect.objectContaining({ dishId: 'dish-pepper-beef', name: '黑椒牛柳' }),
    ]);
  });

  it('filters menu data through bounded structured preferences', () => {
    const spicyForTwo = executeFoodRead(
      'menu.list',
      validateFoodReadInput('menu.list', { servings: 2, spicy: true }),
    );
    expect(spicyForTwo['total']).toBe(2);
    expect(spicyForTwo['rows']).toEqual([
      expect.objectContaining({ dishId: 'dish-kung-pao' }),
      expect.objectContaining({ dishId: 'dish-pepper-beef' }),
    ]);

    const vegetarian = executeFoodRead(
      'menu.list',
      validateFoodReadInput('menu.list', { servings: 2, tags: ['vegetarian'] }),
    );
    expect(vegetarian['rows']).toEqual([expect.objectContaining({ dishId: 'dish-tomato-tofu' })]);
    expect(() => validateFoodReadInput('menu.list', { preference: '辣一点的两人餐' })).toThrow(
      'FOOD_MENU_INPUT_INVALID',
    );
    expect(() =>
      validateFoodReadInput('menu.list', { tags: ['vegetarian', 'vegetarian'] }),
    ).toThrow('FOOD_MENU_INPUT_INVALID');
  });

  it('calculates a quote only for an allowed customization', () => {
    const quote = executeFoodRead(
      'quote.calculate',
      validateFoodReadInput('quote.calculate', {
        dishId: 'dish-kung-pao',
        quantity: 2,
        spicyLevel: '中辣',
      }),
    );
    expect(quote['rows']).toEqual([expect.objectContaining({ currency: 'CNY', totalMinor: 6400 })]);
    expect(() =>
      executeFoodRead('quote.calculate', {
        dishId: 'dish-tomato-tofu',
        quantity: 2,
        spicyLevel: '特辣',
      }),
    ).toThrow('FOOD_CUSTOMIZATION_INVALID');
  });
});
