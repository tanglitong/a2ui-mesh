import type { ComponentContext } from '@a2ui/web_core/v0_9';
import { describe, expect, it, vi } from 'vitest';

import {
  VueEditableDraftStore,
  resolveVueEditableDraftField,
  type VueEditableDraftIdentity,
} from './editable-draft.js';

function identity(
  componentId = 'field',
  bindingPath = '/draft/value',
  componentType = 'TextField',
  surfaceEpoch = 1,
): VueEditableDraftIdentity {
  return {
    bindingPath,
    componentType,
    scopedComponentInstanceId: `${componentId}@/`,
    surfaceEpoch,
    surfaceId: 'surface',
  };
}

function context(value: unknown, basePath = '/'): ComponentContext {
  return {
    componentModel: {
      id: 'field',
      properties: { value },
      type: 'TextField',
    },
    dataContext: { path: basePath },
  } as unknown as ComponentContext;
}

describe('VueEditableDraftStore', () => {
  it('retains allowed revisions, rejects invalid TTL and clears stale identities', () => {
    const store = new VueEditableDraftStore();
    const field = identity();
    expect(() => store.write(field, 'bad', { now: 10, revision: 1, ttlMs: 0 })).toThrow(
      'Draft ttlMs must be positive',
    );
    store.write(field, 'draft', { now: 10, revision: 1, ttlMs: 100 });
    expect(store.read(field, 1, 20)).toBe('draft');
    expect(store.read(field, 2, 20)).toBe('draft');
    expect(store.read(field, 0, 20)).toBeUndefined();

    store.write(field, 'expired', { now: 10, revision: 1, ttlMs: 10 });
    expect(store.read(field, 1, 20)).toBeUndefined();
    store.write(field, 'wrong-type', { now: 10, revision: 1 });
    expect(store.read({ ...field, componentType: 'ChoicePicker' }, 1, 20)).toBeUndefined();
    store.clear(field);
    expect(store.read(field, 1, 20)).toBeUndefined();
  });

  it('reconciles component and epoch scope without deleting another Surface generation', () => {
    const store = new VueEditableDraftStore();
    const first = identity('first');
    const second = identity('second');
    const nextEpoch = identity('third', '/draft/third', 'TextField', 2);
    store.write(first, 'one', { revision: 1 });
    store.write(second, 'two', { revision: 1 });
    store.write(nextEpoch, 'three', { revision: 1 });
    store.reconcileComponents('surface', 1, new Set(['first']));
    expect(store.read(first, 1)).toBe('one');
    expect(store.read(second, 1)).toBeUndefined();
    expect(store.read(nextEpoch, 1)).toBe('three');
    store.clearSurface('surface', 1);
    expect(store.read(first, 1)).toBeUndefined();
    expect(store.read(nextEpoch, 1)).toBe('three');
    store.clearSurface('surface');
    expect(store.read(nextEpoch, 1)).toBeUndefined();
  });

  it('exports only non-sensitive unexpired diagnostics in stable identity order', () => {
    const store = new VueEditableDraftStore();
    store.write(identity('z'), 'visible-z', { now: 10, revision: 1, ttlMs: 100 });
    store.write(identity('a'), 'visible-a', { now: 10, revision: 1, ttlMs: 100 });
    store.write(identity('secret'), 'hidden', {
      now: 10,
      revision: 1,
      sensitive: true,
      ttlMs: 100,
    });
    store.write(identity('expired'), 'old', { now: 1, revision: 1, ttlMs: 2 });
    expect(store.snapshot(20).map(({ value }) => value)).toEqual(['visible-a', 'visible-z']);
    expect(store.snapshot(200)).toEqual([]);
  });
});

describe('resolveVueEditableDraftField', () => {
  it('resolves absolute and collection-relative bindings and writes through the committed setter', () => {
    const store = new VueEditableDraftStore();
    const setCommittedValue = vi.fn();
    const runtime = {
      scope: { revision: 2, surfaceEpoch: 1, surfaceId: 'surface' },
      store,
    };
    const relative = resolveVueEditableDraftField({
      committedValue: 'server',
      context: context({ path: 'name' }, '/rows/0'),
      runtime,
      setCommittedValue,
    });
    expect(relative.identity.bindingPath).toBe('/rows/0/name');
    expect(relative.value).toBe('server');
    relative.setValue('draft');
    expect(setCommittedValue).toHaveBeenCalledWith('draft');
    expect(
      resolveVueEditableDraftField({
        committedValue: 'new-server',
        context: context({ path: 'name' }, '/rows/0'),
        runtime: { ...runtime, scope: { ...runtime.scope, revision: 3 } },
        setCommittedValue,
      }).value,
    ).toBe('draft');

    const absolute = resolveVueEditableDraftField({
      committedValue: false,
      context: context({ path: '/draft/enabled' }),
      runtime,
      sensitive: true,
      setCommittedValue,
      ttlMs: 100,
    });
    expect(absolute.identity.bindingPath).toBe('/draft/enabled');
    absolute.setValue(true);
    expect(store.snapshot().some(({ value }) => value === true)).toBe(false);
  });

  it('fails closed when an editable capability lacks an exact Binding', () => {
    const runtime = {
      scope: { revision: 1, surfaceEpoch: 1, surfaceId: 'surface' },
      store: new VueEditableDraftStore(),
    };
    expect(() =>
      resolveVueEditableDraftField({
        committedValue: '',
        context: context('not-a-binding'),
        runtime,
        setCommittedValue: () => undefined,
      }),
    ).toThrow('requires a value Binding');
    expect(() =>
      resolveVueEditableDraftField({
        committedValue: '',
        context: context({}),
        runtime,
        setCommittedValue: () => undefined,
      }),
    ).toThrow('requires a path Binding');
  });
});
