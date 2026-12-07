import { describe, expect, it } from 'vitest';

import {
  VueRendererFormValidationStore,
  registerVueFormField,
  updateVueFormFieldValue,
} from './form-validation.js';

describe('Vue portable form validation store', () => {
  it('validates, clears edited errors and reconciles removed components', () => {
    const store = new VueRendererFormValidationStore();
    store.upsert('taste-component', {
      fieldKey: 'spicyLevel',
      formId: 'food',
      kind: 'choice',
      label: '辣度',
      maxSelections: 1,
      required: true,
      value: [],
    });
    store.upsert('quantity-component', {
      fieldKey: 'quantity',
      formId: 'food',
      kind: 'number',
      label: '份数',
      max: 4,
      min: 1,
      required: true,
      value: 1,
    });
    expect(store.validate('food')).toBe(false);
    expect(store.getErrors('food', 'spicyLevel')).toEqual(['请选择辣度']);

    store.updateValue('food', 'spicyLevel', ['中辣']);
    expect(store.getErrors('food', 'spicyLevel')).toEqual([]);
    expect(store.validate('food')).toBe(true);
    store.updateValue('food', 'spicyLevel', ['中辣']);
    store.updateValue('food', 'unknown', 'ignored');

    store.setFieldErrors('food', 'quantity', ['份数已失效']);
    store.setFieldErrors('food', 'quantity', ['份数已失效']);
    expect(store.getErrors('food', 'quantity')).toEqual(['份数已失效']);
    store.reconcileComponents(new Set(['taste-component']));
    expect(store.getErrors('food', 'quantity')).toEqual([]);
  });

  it('merges authored and runtime errors and tolerates unscoped fields', () => {
    const store = new VueRendererFormValidationStore();
    store.setFieldErrors('profile', 'email', ['服务端拒绝该邮箱']);
    expect(
      registerVueFormField({
        authoredErrors: ['预置错误'],
        registration: {
          fieldKey: 'email',
          formId: 'profile',
          kind: 'text',
          label: '邮箱',
          required: true,
          value: '',
        },
        sourceComponentId: 'email-component',
        store,
      }),
    ).toEqual(['预置错误', '服务端拒绝该邮箱']);
    expect(
      registerVueFormField({
        authoredErrors: ['仅预置'],
        sourceComponentId: 'unscoped',
      }),
    ).toEqual(['仅预置']);
    expect(
      registerVueFormField({
        registration: {
          fieldKey: 'name',
          formId: 'profile',
          kind: 'text',
          label: '姓名',
          value: 'A',
        },
        sourceComponentId: 'name-component',
      }),
    ).toEqual([]);
  });

  it('routes field edits only when both portable identities exist', () => {
    const store = new VueRendererFormValidationStore();
    store.upsert('email-component', {
      fieldKey: 'email',
      formId: 'profile',
      kind: 'text',
      label: '邮箱',
      required: true,
      value: '',
    });
    expect(store.validate('profile')).toBe(false);
    updateVueFormFieldValue({ fieldKey: 'email', formId: 'profile', store, value: 'a@b.cn' });
    expect(store.getErrors('profile', 'email')).toEqual([]);
    updateVueFormFieldValue({ fieldKey: 'email', store, value: 'ignored' });
    updateVueFormFieldValue({ formId: 'profile', store, value: 'ignored' });
  });
});
