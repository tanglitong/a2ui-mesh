import { describe, expect, it, vi } from 'vitest';

import { RendererFormValidationStore } from './form-validation.js';

describe('RendererFormValidationStore', () => {
  it('blocks a required empty choice without invoking an Action', () => {
    const store = new RendererFormValidationStore();
    const action = vi.fn();
    store.register({
      fieldKey: 'spicyLevel',
      formId: 'food-customization',
      kind: 'choice',
      label: '辣度',
      minSelections: 1,
      required: true,
      value: [],
    });

    if (store.validate('food-customization')) action();

    expect(action).not.toHaveBeenCalled();
    expect(store.getErrors('food-customization', 'spicyLevel')).toEqual(['请选择辣度']);
  });

  it('clears a client error after editing and allows the retry', () => {
    const store = new RendererFormValidationStore();
    const initial = {
      fieldKey: 'spicyLevel',
      formId: 'food-customization',
      kind: 'choice' as const,
      label: '辣度',
      minSelections: 1,
      required: true,
      value: [] as readonly string[],
    };
    store.register(initial);
    expect(store.validate('food-customization')).toBe(false);
    store.update({ ...initial, value: ['mild'] });
    expect(store.getErrors('food-customization', 'spicyLevel')).toEqual([]);
    expect(store.validate('food-customization')).toBe(true);
  });

  it('validates text format, length and numeric bounds with bounded rules', () => {
    const store = new RendererFormValidationStore();
    store.register({
      fieldKey: 'email',
      formId: 'profile',
      format: 'email',
      kind: 'text',
      label: '邮箱',
      required: true,
      value: 'invalid',
    });
    store.register({
      fieldKey: 'quantity',
      formId: 'profile',
      kind: 'number',
      label: '份数',
      max: 8,
      min: 1,
      value: 0,
    });
    expect(store.validate('profile')).toBe(false);
    expect(store.getErrors('profile', 'email')).toEqual(['邮箱格式不正确']);
    expect(store.getErrors('profile', 'quantity')).toEqual(['份数不能小于 1']);
  });

  it('covers checkbox, maximum choice and text length rules', () => {
    const store = new RendererFormValidationStore();
    store.register({
      fieldKey: 'terms',
      formId: 'checkout',
      kind: 'boolean',
      label: '服务条款',
      required: true,
      value: false,
    });
    store.register({
      fieldKey: 'extras',
      formId: 'checkout',
      kind: 'choice',
      label: '加料',
      maxSelections: 1,
      value: ['peanut', 'pepper'],
    });
    store.register({
      fieldKey: 'note',
      formId: 'checkout',
      kind: 'text',
      label: '备注',
      maxLength: 4,
      minLength: 2,
      value: 'abcdef',
    });

    expect(store.validate('checkout')).toBe(false);
    expect(store.getErrors('checkout', 'terms')).toEqual(['请确认服务条款']);
    expect(store.getErrors('checkout', 'extras')).toEqual(['加料最多选择 1 项']);
    expect(store.getErrors('checkout', 'note')).toEqual(['备注最多允许 4 个字符']);
  });

  it('publishes bounded server errors once and cleans them up on unregister', () => {
    const store = new RendererFormValidationStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe('food-customization', 'spicyLevel', listener);
    const unregister = store.register({
      fieldKey: 'spicyLevel',
      formId: 'food-customization',
      kind: 'choice',
      label: '辣度',
      value: ['mild'],
    });

    store.setFieldErrors('food-customization', 'spicyLevel', ['该口味已售罄']);
    store.setFieldErrors('food-customization', 'spicyLevel', ['该口味已售罄']);
    expect(listener).toHaveBeenCalledTimes(1);
    unregister();
    expect(listener).toHaveBeenCalledTimes(2);
    expect(store.getErrors('food-customization', 'spicyLevel')).toEqual([]);
    unsubscribe();
  });

  it('does not mistake a render-equivalent array for a user edit', () => {
    const store = new RendererFormValidationStore();
    const initial = {
      fieldKey: 'spicyLevel',
      formId: 'food-customization',
      kind: 'choice' as const,
      label: '辣度',
      required: true,
      value: [] as readonly string[],
    };
    store.register(initial);
    expect(store.validate('food-customization')).toBe(false);

    store.update({ ...initial, value: [] });

    expect(store.getErrors('food-customization', 'spicyLevel')).toEqual(['请选择辣度']);
  });
});
