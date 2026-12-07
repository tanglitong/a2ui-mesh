import { describe, expect, it } from 'vitest';

import {
  InMemoryPresentationPlacementStore,
  isPresentationTarget,
  PresentationOwnershipCoordinator,
  PresentationOwnershipError,
  SessionPresentationPlacementStore,
  validatePresentationOwnershipToken,
  type PresentationHost,
  type PresentationOwnershipToken,
  type PresentationPlacementStore,
  type PresentationSurfaceSnapshot,
  type PresentationTarget,
  type StagedSurfaceView,
} from './index.js';

interface Checkpoint {
  readonly label: string;
}

interface FakeStaged {
  readonly id: string;
  readonly view: StagedSurfaceView<Checkpoint>;
  discarded: boolean;
}

interface FakeCommitted {
  readonly id: string;
  readonly previous: FakeCommitted | undefined;
  readonly view: StagedSurfaceView<Checkpoint>;
  interactive: boolean;
  unmounted: boolean;
}

class FakeHost implements PresentationHost<Checkpoint, FakeStaged, FakeCommitted> {
  readonly committed: FakeCommitted[] = [];
  readonly discarded: FakeStaged[] = [];
  latest: FakeCommitted | undefined;
  failCommit = false;
  failDiscard = false;
  failInteractive = false;
  failStage = false;
  failUnmount = false;
  readonly interactiveFailures: boolean[] = [];
  #sequence = 0;

  constructor(readonly target: PresentationTarget) {}

  stage(view: StagedSurfaceView<Checkpoint>): Promise<FakeStaged> {
    if (view.target !== this.target) return Promise.reject(new Error('wrong host target'));
    if (this.failStage) return Promise.reject(new Error(`${this.target} stage failed`));
    return Promise.resolve({
      discarded: false,
      id: `${this.target}-stage-${++this.#sequence}`,
      view,
    });
  }

  commit(staged: FakeStaged, expectedActive: FakeCommitted | undefined): Promise<FakeCommitted> {
    if (this.failCommit) return Promise.reject(new Error(`${this.target} commit failed`));
    if (this.latest !== expectedActive) {
      return Promise.reject(new Error(`${this.target} host CAS failed`));
    }
    const handle: FakeCommitted = {
      id: staged.id.replace('stage', 'committed'),
      interactive: false,
      previous: expectedActive,
      unmounted: false,
      view: staged.view,
    };
    this.latest = handle;
    this.committed.push(handle);
    return Promise.resolve(handle);
  }

  setInteractive(handle: FakeCommitted, enabled: boolean): Promise<void> {
    if (this.interactiveFailures[0] === enabled) {
      this.interactiveFailures.shift();
      return Promise.reject(
        new Error(`${this.target} ${enabled ? 'activation' : 'deactivation'} failed`),
      );
    }
    if (enabled && this.failInteractive) {
      return Promise.reject(new Error(`${this.target} activation failed`));
    }
    if (handle.unmounted) return Promise.reject(new Error('cannot activate an unmounted handle'));
    handle.interactive = enabled;
    return Promise.resolve();
  }

  discard(staged: FakeStaged): Promise<void> {
    if (this.failDiscard) return Promise.reject(new Error(`${this.target} discard failed`));
    staged.discarded = true;
    this.discarded.push(staged);
    return Promise.resolve();
  }

  unmount(handle: FakeCommitted): Promise<void> {
    if (this.failUnmount) return Promise.reject(new Error(`${this.target} unmount failed`));
    handle.interactive = false;
    handle.unmounted = true;
    if (this.latest === handle) this.latest = handle.previous;
    return Promise.resolve();
  }
}

class ControlledPlacementStore implements PresentationPlacementStore {
  readonly decisions: boolean[] = [];
  token: PresentationOwnershipToken | undefined;

  compareAndSet(
    _conversationId: string,
    _expected: PresentationOwnershipToken | undefined,
    next: PresentationOwnershipToken | undefined,
  ): Promise<boolean> {
    const decision = this.decisions.shift() ?? true;
    if (decision) this.token = next === undefined ? undefined : { ...next };
    return Promise.resolve(decision);
  }

  read(): Promise<PresentationOwnershipToken | undefined> {
    return Promise.resolve(this.token === undefined ? undefined : { ...this.token });
  }
}

function snapshot(
  revision = 1,
  digestCharacter = 'a',
  overrides: Partial<PresentationSurfaceSnapshot<Checkpoint>['identity']> = {},
): PresentationSurfaceSnapshot<Checkpoint> {
  return {
    checkpoint: { label: `checkpoint-${revision}` },
    identity: {
      checkpointPayloadDigest: digestCharacter.repeat(64),
      conversationId: 'conversation-1',
      surfaceEpoch: 1,
      surfaceId: 'surface-1',
      surfaceRevision: revision,
      ...overrides,
    },
  };
}

function harness(store: PresentationPlacementStore = new InMemoryPresentationPlacementStore()) {
  const inline = new FakeHost('inline');
  const workspace = new FakeHost('workspace');
  const cleanupErrors: unknown[] = [];
  const coordinator = new PresentationOwnershipCoordinator({
    hosts: { inline, workspace },
    onCleanupError: (error) => cleanupErrors.push(error),
    placementStore: store,
  });
  return { cleanupErrors, coordinator, inline, store, workspace };
}

async function expectCode(promise: Promise<unknown>, code: string): Promise<void> {
  await expect(promise).rejects.toMatchObject({ code });
}

describe('PresentationOwnershipCoordinator', () => {
  it('initializes inline as the only interactive owner', async () => {
    const { coordinator, inline, store, workspace } = harness();
    const token = await coordinator.initialize(snapshot());

    expect(token).toMatchObject({ ownershipGeneration: 0, target: 'inline' });
    expect(inline.latest?.interactive).toBe(true);
    expect(workspace.latest).toBeUndefined();
    await expect(store.read(token.conversationId)).resolves.toEqual(token);
    await expectCode(coordinator.initialize(snapshot()), 'ALREADY_INITIALIZED');
  });

  it('rejects invalid identities and operations before initialization', async () => {
    const { coordinator } = harness();
    await expectCode(coordinator.initialize(snapshot(1, 'z')), 'INVALID_CHECKPOINT_IDENTITY');
    const token = {
      ...snapshot().identity,
      ownershipGeneration: 0,
      target: 'inline' as const,
    };
    await expectCode(
      coordinator.transfer({ expected: token, snapshot: snapshot(), target: 'workspace' }),
      'NOT_INITIALIZED',
    );
  });

  it('transfers explicitly to workspace and leaves inline noninteractive', async () => {
    const { coordinator, inline, workspace } = harness();
    const initial = await coordinator.initialize(snapshot());
    const workspaceToken = await coordinator.transfer({
      expected: initial,
      snapshot: snapshot(),
      target: 'workspace',
    });

    expect(workspaceToken).toMatchObject({ ownershipGeneration: 1, target: 'workspace' });
    expect(inline.latest?.interactive).toBe(false);
    expect(inline.latest?.unmounted).toBe(false);
    expect(workspace.latest?.interactive).toBe(true);
  });

  it('rejects stale ownership without staging a second target', async () => {
    const { coordinator, workspace } = harness();
    const initial = await coordinator.initialize(snapshot());
    const current = await coordinator.transfer({
      expected: initial,
      snapshot: snapshot(),
      target: 'workspace',
    });

    await expectCode(
      coordinator.transfer({ expected: initial, snapshot: snapshot(), target: 'inline' }),
      'STALE_OWNERSHIP',
    );
    expect(coordinator.active).toEqual(current);
    expect(workspace.committed).toHaveLength(1);
  });

  it('rejects a transfer bound to a different checkpoint', async () => {
    const { coordinator } = harness();
    const initial = await coordinator.initialize(snapshot());

    await expectCode(
      coordinator.transfer({ expected: initial, snapshot: snapshot(2, 'b'), target: 'workspace' }),
      'SNAPSHOT_MISMATCH',
    );
    expect(coordinator.active).toEqual(initial);
  });

  it('treats a transfer to the current target as idempotent', async () => {
    const { coordinator, inline } = harness();
    const initial = await coordinator.initialize(snapshot());
    await expect(
      coordinator.transfer({ expected: initial, snapshot: snapshot(), target: 'inline' }),
    ).resolves.toEqual(initial);
    expect(inline.committed).toHaveLength(1);
  });

  it('serializes concurrent transfers so only one ownership CAS wins', async () => {
    const { coordinator } = harness();
    const initial = await coordinator.initialize(snapshot());
    const first = coordinator.transfer({
      expected: initial,
      snapshot: snapshot(),
      target: 'workspace',
    });
    const second = coordinator.transfer({
      expected: initial,
      snapshot: snapshot(),
      target: 'workspace',
    });

    await expect(first).resolves.toMatchObject({ target: 'workspace' });
    await expectCode(second, 'STALE_OWNERSHIP');
  });

  it('preserves the inline LKG when workspace staging fails', async () => {
    const { coordinator, inline, store, workspace } = harness();
    const initial = await coordinator.initialize(snapshot());
    workspace.failStage = true;

    await expect(
      coordinator.transfer({ expected: initial, snapshot: snapshot(), target: 'workspace' }),
    ).rejects.toThrow('workspace stage failed');
    expect(coordinator.active).toEqual(initial);
    expect(inline.latest?.interactive).toBe(true);
    await expect(store.read(initial.conversationId)).resolves.toEqual(initial);
  });

  it('rolls persistence forward to a new source generation when commit fails', async () => {
    const { coordinator, inline, store, workspace } = harness();
    const initial = await coordinator.initialize(snapshot());
    workspace.failCommit = true;

    await expect(
      coordinator.transfer({ expected: initial, snapshot: snapshot(), target: 'workspace' }),
    ).rejects.toThrow('workspace commit failed');
    expect(coordinator.active).toMatchObject({ ownershipGeneration: 2, target: 'inline' });
    expect(inline.latest?.interactive).toBe(true);
    await expect(store.read(initial.conversationId)).resolves.toEqual(coordinator.active);
    expect(workspace.discarded).toHaveLength(1);
  });

  it('rolls back a committed target when activation fails', async () => {
    const { coordinator, inline, store, workspace } = harness();
    const initial = await coordinator.initialize(snapshot());
    workspace.failInteractive = true;

    await expect(
      coordinator.transfer({ expected: initial, snapshot: snapshot(), target: 'workspace' }),
    ).rejects.toThrow('workspace activation failed');
    expect(workspace.committed[0]?.unmounted).toBe(true);
    expect(inline.latest?.interactive).toBe(true);
    expect(coordinator.active).toMatchObject({ ownershipGeneration: 2, target: 'inline' });
    await expect(store.read(initial.conversationId)).resolves.toEqual(coordinator.active);
  });

  it('fails closed when persistence rollback loses its CAS', async () => {
    const store = new ControlledPlacementStore();
    store.decisions.push(true, true, false);
    const { coordinator, inline, workspace } = harness(store);
    const initial = await coordinator.initialize(snapshot());
    workspace.failCommit = true;

    await expectCode(
      coordinator.transfer({ expected: initial, snapshot: snapshot(), target: 'workspace' }),
      'PERSISTENCE_ROLLBACK_FAILED',
    );
    expect(coordinator.active).toBeUndefined();
    expect(inline.latest?.interactive).toBe(false);
    await expectCode(coordinator.initialize(snapshot()), 'DISPOSED');
  });

  it('reports cleanup failures while preserving rollback semantics', async () => {
    const { cleanupErrors, coordinator, inline, workspace } = harness();
    const initial = await coordinator.initialize(snapshot());
    workspace.failCommit = true;
    workspace.failDiscard = true;
    inline.interactiveFailures.push(true);

    await expect(
      coordinator.transfer({ expected: initial, snapshot: snapshot(), target: 'workspace' }),
    ).rejects.toThrow('workspace commit failed');
    expect(cleanupErrors).toHaveLength(2);
    expect(coordinator.active).toMatchObject({ ownershipGeneration: 2, target: 'inline' });
  });

  it('returns to inline and replaces the retired inline summary', async () => {
    const { coordinator, inline, workspace } = harness();
    const initial = await coordinator.initialize(snapshot());
    const originalInline = inline.latest;
    const workspaceToken = await coordinator.transfer({
      expected: initial,
      snapshot: snapshot(),
      target: 'workspace',
    });
    const inlineToken = await coordinator.transfer({
      expected: workspaceToken,
      snapshot: snapshot(),
      target: 'inline',
    });

    expect(inlineToken).toMatchObject({ ownershipGeneration: 2, target: 'inline' });
    expect(originalInline?.unmounted).toBe(true);
    expect(inline.latest?.interactive).toBe(true);
    expect(workspace.latest?.interactive).toBe(false);
  });

  it('replaces the active checkpoint without changing target', async () => {
    const { coordinator, inline } = harness();
    const initial = await coordinator.initialize(snapshot());
    const current = await coordinator.replaceActive({
      checkpointValidated: true,
      expected: initial,
      snapshot: snapshot(2, 'b'),
    });

    expect(current).toMatchObject({
      checkpointPayloadDigest: 'b'.repeat(64),
      ownershipGeneration: 1,
      surfaceRevision: 2,
      target: 'inline',
    });
    expect(inline.committed[0]?.unmounted).toBe(true);
    expect(inline.latest?.interactive).toBe(true);
  });

  it('rejects stale and conflicting replacement checkpoints', async () => {
    const { coordinator } = harness();
    const initial = await coordinator.initialize(snapshot(2, 'b'));

    await expectCode(
      coordinator.replaceActive({
        checkpointValidated: true,
        expected: initial,
        snapshot: snapshot(1, 'a'),
      }),
      'STALE_CHECKPOINT',
    );
    await expectCode(
      coordinator.replaceActive({
        checkpointValidated: true,
        expected: initial,
        snapshot: snapshot(2, 'c'),
      }),
      'STALE_CHECKPOINT',
    );
  });

  it('rejects replacement checkpoints from another conversation', async () => {
    const { coordinator } = harness();
    const initial = await coordinator.initialize(snapshot());
    await expectCode(
      coordinator.replaceActive({
        checkpointValidated: true,
        expected: initial,
        snapshot: snapshot(2, 'b', { conversationId: 'conversation-2' }),
      }),
      'SNAPSHOT_MISMATCH',
    );
  });

  it('restores a valid persisted workspace placement', async () => {
    const store = new InMemoryPresentationPlacementStore();
    const first = harness(store);
    const initial = await first.coordinator.initialize(snapshot());
    const persisted = await first.coordinator.transfer({
      expected: initial,
      snapshot: snapshot(),
      target: 'workspace',
    });
    const recovered = harness(store);

    await expect(
      recovered.coordinator.recover({ checkpointValidated: true, snapshot: snapshot() }),
    ).resolves.toEqual({ disposition: 'restored', token: persisted });
    expect(recovered.workspace.latest?.interactive).toBe(true);
    expect(recovered.inline.latest).toBeUndefined();
  });

  it('falls back inline when persisted placement targets another checkpoint', async () => {
    const store = new InMemoryPresentationPlacementStore();
    const old = harness(store);
    const initial = await old.coordinator.initialize(snapshot());
    await old.coordinator.transfer({
      expected: initial,
      snapshot: snapshot(),
      target: 'workspace',
    });
    const recovered = harness(store);

    const result = await recovered.coordinator.recover({
      checkpointValidated: true,
      snapshot: snapshot(2, 'b'),
    });
    expect(result).toMatchObject({ disposition: 'fallback_inline' });
    expect(result.token).toMatchObject({ ownershipGeneration: 2, target: 'inline' });
    expect(recovered.inline.latest?.interactive).toBe(true);
    expect(recovered.workspace.latest).toBeUndefined();
  });

  it('initializes inline during recovery when no placement exists', async () => {
    const { coordinator, inline } = harness();
    await expect(
      coordinator.recover({ checkpointValidated: true, snapshot: snapshot() }),
    ).resolves.toMatchObject({ disposition: 'initialized_inline', token: { target: 'inline' } });
    expect(inline.latest?.interactive).toBe(true);
    await expectCode(
      coordinator.recover({ checkpointValidated: true, snapshot: snapshot() }),
      'ALREADY_INITIALIZED',
    );
  });

  it('discards a failed persisted recovery mount without changing placement', async () => {
    const store = new ControlledPlacementStore();
    store.token = {
      ...snapshot().identity,
      ownershipGeneration: 3,
      target: 'workspace',
    };
    const { coordinator, workspace } = harness(store);
    workspace.failCommit = true;

    await expect(
      coordinator.recover({ checkpointValidated: true, snapshot: snapshot() }),
    ).rejects.toThrow('workspace commit failed');
    expect(workspace.discarded).toHaveLength(1);
    expect(coordinator.active).toBeUndefined();
    expect(store.token).toMatchObject({ ownershipGeneration: 3, target: 'workspace' });
  });

  it('rejects an invalid token returned by a placement implementation', async () => {
    const store: PresentationPlacementStore = {
      compareAndSet: () => Promise.resolve(true),
      read: () =>
        Promise.resolve({
          ...snapshot().identity,
          ownershipGeneration: -1,
          target: 'workspace',
        }),
    };
    const { coordinator } = harness(store);
    await expectCode(
      coordinator.recover({ checkpointValidated: true, snapshot: snapshot() }),
      'INVALID_PERSISTED_PLACEMENT',
    );
  });

  it('disposes every retained host and clears placement', async () => {
    const { coordinator, inline, store, workspace } = harness();
    const initial = await coordinator.initialize(snapshot());
    const current = await coordinator.transfer({
      expected: initial,
      snapshot: snapshot(),
      target: 'workspace',
    });

    await coordinator.dispose(current);
    expect(inline.committed.every((handle) => handle.unmounted)).toBe(true);
    expect(workspace.committed.every((handle) => handle.unmounted)).toBe(true);
    await expect(store.read(initial.conversationId)).resolves.toBeUndefined();
    await expectCode(
      coordinator.transfer({ expected: current, snapshot: snapshot(), target: 'inline' }),
      'DISPOSED',
    );
    await expect(coordinator.dispose()).resolves.toBeUndefined();
  });

  it('rejects initialize and dispose persistence conflicts', async () => {
    const initStore = new ControlledPlacementStore();
    initStore.decisions.push(false);
    const init = harness(initStore);
    await expectCode(init.coordinator.initialize(snapshot()), 'PERSISTENCE_CONFLICT');
    expect(init.inline.discarded).toHaveLength(1);

    const disposeStore = new ControlledPlacementStore();
    const dispose = harness(disposeStore);
    const token = await dispose.coordinator.initialize(snapshot());
    disposeStore.decisions.push(false);
    await expectCode(dispose.coordinator.dispose(token), 'PERSISTENCE_CONFLICT');
    expect(dispose.inline.latest?.interactive).toBe(true);
  });

  it('fails closed when an initial mount error cannot roll back placement', async () => {
    const store = new ControlledPlacementStore();
    store.decisions.push(true, false);
    const { coordinator, inline } = harness(store);
    inline.failCommit = true;

    await expectCode(coordinator.initialize(snapshot()), 'PERSISTENCE_ROLLBACK_FAILED');
    await expectCode(coordinator.initialize(snapshot()), 'DISPOSED');
  });

  it('reports unmount cleanup failures during dispose', async () => {
    const { cleanupErrors, coordinator, inline } = harness();
    const token = await coordinator.initialize(snapshot());
    inline.failUnmount = true;
    await coordinator.dispose(token);
    expect(cleanupErrors).toHaveLength(1);
  });
});

describe('presentation placement stores', () => {
  it('persists a strict token in session-like storage with CAS semantics', async () => {
    const values = new Map<string, string>();
    const store = new SessionPresentationPlacementStore({
      getItem: (key) => values.get(key) ?? null,
      removeItem: (key) => values.delete(key),
      setItem: (key, value) => values.set(key, value),
    });
    const token = {
      ...snapshot().identity,
      ownershipGeneration: 0,
      target: 'inline' as const,
    };

    await expect(store.compareAndSet(token.conversationId, undefined, token)).resolves.toBe(true);
    await expect(store.compareAndSet(token.conversationId, undefined, token)).resolves.toBe(false);
    await expect(store.read(token.conversationId)).resolves.toEqual(token);
    await expect(store.compareAndSet(token.conversationId, token, undefined)).resolves.toBe(true);
  });

  it('rejects corrupt or extended persisted ownership tokens', async () => {
    expect(() => validatePresentationOwnershipToken({ target: 'inline' })).toThrowError(
      PresentationOwnershipError,
    );
    expect(() =>
      validatePresentationOwnershipToken({
        ...snapshot().identity,
        extra: true,
        ownershipGeneration: 0,
        target: 'inline',
      }),
    ).toThrowError(/unknown field/u);

    const store = new SessionPresentationPlacementStore({
      getItem: () => '{not-json',
      removeItem: () => undefined,
      setItem: () => undefined,
    });
    await expectCode(store.read('conversation-1'), 'INVALID_PERSISTED_PLACEMENT');
  });

  it('rejects invalid token fields, keys and storage ownership', async () => {
    expect(() => validatePresentationOwnershipToken(null)).toThrow(/must be an object/u);
    expect(() =>
      validatePresentationOwnershipToken({
        ...snapshot().identity,
        ownershipGeneration: 0,
        target: 'fullscreen',
      }),
    ).toThrow(/target is invalid/u);
    expect(
      () =>
        new SessionPresentationPlacementStore(
          {
            getItem: () => null,
            removeItem: () => undefined,
            setItem: () => undefined,
          },
          '',
        ),
    ).toThrow(/prefix is empty/u);

    const memory = new InMemoryPresentationPlacementStore();
    const token = { ...snapshot().identity, ownershipGeneration: 0, target: 'inline' as const };
    await expectCode(
      memory.compareAndSet('other', undefined, token),
      'INVALID_PERSISTED_PLACEMENT',
    );

    const wrongConversation = new SessionPresentationPlacementStore({
      getItem: () => JSON.stringify(token),
      removeItem: () => undefined,
      setItem: () => undefined,
    });
    await expectCode(wrongConversation.read('other'), 'INVALID_PERSISTED_PLACEMENT');
    await expectCode(wrongConversation.read(''), 'INVALID_PERSISTED_PLACEMENT');
    expect(isPresentationTarget('inline')).toBe(true);
    expect(isPresentationTarget('fullscreen')).toBe(false);
  });
});
