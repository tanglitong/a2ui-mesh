import { describe, expect, it } from 'vitest';
import { z } from 'zod';

import { EditableDraftStore, type EditableDraftIdentity } from './editable-draft.js';

function identity(overrides: Partial<EditableDraftIdentity> = {}): EditableDraftIdentity {
  return {
    bindingPath: '/draft/name',
    componentType: 'TextField',
    scopedComponentInstanceId: 'name@/',
    surfaceEpoch: 1,
    surfaceId: 'customer-form',
    ...overrides,
  };
}

describe('EditableDraftStore', () => {
  it('survives allowed newer revisions but rejects stale readers and cross-Surface reuse', () => {
    const store = new EditableDraftStore();
    store.write(identity(), 'Alice', { now: 1_000, revision: 2, ttlMs: 1_000 });
    expect(store.read(identity(), 3, 1_100)).toBe('Alice');
    expect(store.read(identity(), 1, 1_100)).toBeUndefined();

    store.write(identity(), 'Alice', { now: 1_200, revision: 2, ttlMs: 1_000 });
    expect(store.read(identity({ surfaceEpoch: 2 }), 3, 1_300)).toBeUndefined();
    expect(store.read(identity({ surfaceId: 'other-form' }), 3, 1_300)).toBeUndefined();
  });

  it('isolates repeated groups by scoped component and resolved absolute Binding', () => {
    const store = new EditableDraftStore();
    const first = identity({
      bindingPath: '/groups/0/value',
      scopedComponentInstanceId: 'choice@/groups/0',
    });
    const second = identity({
      bindingPath: '/groups/1/value',
      scopedComponentInstanceId: 'choice@/groups/1',
    });
    store.write(first, ['spicy'], { revision: 1 });
    store.write(second, ['plain'], { revision: 1 });
    expect(store.read(first, 1)).toEqual(['spicy']);
    expect(store.read(second, 1)).toEqual(['plain']);
  });

  it('expires drafts, clears reset scope and never exports sensitive entries', () => {
    const store = new EditableDraftStore();
    const password = identity({
      bindingPath: '/draft/password',
      scopedComponentInstanceId: 'password@/',
    });
    store.write(identity(), 'Alice', { now: 100, revision: 1, ttlMs: 20 });
    store.write(password, 'secret', { now: 100, revision: 1, sensitive: true, ttlMs: 1_000 });
    expect(store.read(identity(), 1, 121)).toBeUndefined();
    expect(store.snapshot(110)).toEqual([]);
    expect(store.read(password, 1, 110)).toBe('secret');
    store.clearSurface('customer-form', 1);
    expect(store.read(password, 1, 110)).toBeUndefined();
  });

  it('projects only allow-listed current values and keeps server schema authoritative', () => {
    const store = new EditableDraftStore();
    const name = identity();
    const enabled = identity({
      bindingPath: '/draft/enabled',
      scopedComponentInstanceId: 'enabled@/',
    });
    store.write(name, 'Draft Alice', { revision: 3 });
    const schema = z.object({ enabled: z.boolean(), name: z.string().min(1) }).strict();
    const projected = store.projectActionContext(
      [
        { contextKey: 'name', identity: name, required: true },
        { contextKey: 'enabled', identity: enabled, required: true },
      ],
      {
        committed: (field) => (field.bindingPath === '/draft/enabled' ? true : 'Committed'),
        revision: 3,
        validate: (value) => schema.parse(value),
      },
    );
    expect(projected).toEqual({ enabled: true, name: 'Draft Alice' });
    expect(() =>
      store.projectActionContext([{ contextKey: 'required', identity: enabled, required: true }], {
        committed: () => undefined,
        revision: 3,
        validate: (value) => value,
      }),
    ).toThrow('Required Action context field');
  });

  it('clears a draft when a component id is reused with a different semantic type', () => {
    const store = new EditableDraftStore();
    store.write(identity(), 'Alice', { revision: 1 });
    expect(store.read(identity({ componentType: 'ChoicePicker' }), 2)).toBeUndefined();
  });

  it('rejects invalid lifetime and duplicate Action projection keys', () => {
    const store = new EditableDraftStore();
    expect(() => store.write(identity(), 'Alice', { revision: 1, ttlMs: 0 })).toThrow(
      'Draft ttlMs must be positive',
    );
    expect(() =>
      store.projectActionContext(
        [
          { contextKey: 'name', identity: identity() },
          { contextKey: 'name', identity: identity() },
        ],
        { committed: () => 'Alice', revision: 1, validate: (value) => value },
      ),
    ).toThrow('Duplicate Action context key');
    store.clear(identity());
    store.clearSurface('missing-surface');
  });

  it('drops conditional fields removed by a newer component graph', () => {
    const store = new EditableDraftStore();
    store.write(identity(), 'Alice', { revision: 1 });
    store.reconcileComponents('customer-form', 1, new Set(['other-field']));
    expect(store.read(identity(), 2)).toBeUndefined();
  });
});
