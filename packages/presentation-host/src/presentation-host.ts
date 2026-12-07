import { validatePresentationOwnershipToken } from './persistence.js';
import {
  PresentationOwnershipError,
  type PresentationCoordinatorConfig,
  type PresentationHost,
  type PresentationOwnershipToken,
  type PresentationRecoveryResult,
  type PresentationSurfaceIdentity,
  type PresentationSurfaceSnapshot,
  type PresentationTarget,
  type RecoverPresentationInput,
  type ReplaceActivePresentationInput,
  type TransferPresentationInput,
} from './types.js';

const digestPattern = /^[a-f0-9]{64}$/u;

function sameIdentity(
  left: PresentationSurfaceIdentity,
  right: PresentationSurfaceIdentity,
): boolean {
  return (
    left.checkpointPayloadDigest === right.checkpointPayloadDigest &&
    left.conversationId === right.conversationId &&
    left.surfaceEpoch === right.surfaceEpoch &&
    left.surfaceId === right.surfaceId &&
    left.surfaceRevision === right.surfaceRevision
  );
}

function sameToken(left: PresentationOwnershipToken, right: PresentationOwnershipToken): boolean {
  return (
    sameIdentity(left, right) &&
    left.ownershipGeneration === right.ownershipGeneration &&
    left.target === right.target
  );
}

function validateIdentity(identity: PresentationSurfaceIdentity): void {
  if (
    identity.conversationId.trim().length === 0 ||
    identity.surfaceId.trim().length === 0 ||
    !digestPattern.test(identity.checkpointPayloadDigest) ||
    !Number.isSafeInteger(identity.surfaceEpoch) ||
    identity.surfaceEpoch < 0 ||
    !Number.isSafeInteger(identity.surfaceRevision) ||
    identity.surfaceRevision < 0
  ) {
    throw new PresentationOwnershipError(
      'INVALID_CHECKPOINT_IDENTITY',
      'presentation Surface identity is invalid',
    );
  }
}

function tokenFor(
  identity: PresentationSurfaceIdentity,
  target: PresentationTarget,
  ownershipGeneration: number,
): PresentationOwnershipToken {
  const token = { ...identity, ownershipGeneration, target };
  validatePresentationOwnershipToken(token);
  return token;
}

export class PresentationOwnershipCoordinator<TCheckpoint, TStaged, TCommitted> {
  readonly #hosts: Readonly<
    Record<PresentationTarget, PresentationHost<TCheckpoint, TStaged, TCommitted>>
  >;
  readonly #onCleanupError: (error: unknown) => void;
  readonly #placementStore: PresentationCoordinatorConfig<
    TCheckpoint,
    TStaged,
    TCommitted
  >['placementStore'];
  readonly #handles = new Map<PresentationTarget, TCommitted>();
  #active: PresentationOwnershipToken | undefined;
  #disposed = false;
  #faulted = false;
  #tail: Promise<void> = Promise.resolve();

  constructor(config: PresentationCoordinatorConfig<TCheckpoint, TStaged, TCommitted>) {
    this.#hosts = config.hosts;
    this.#placementStore = config.placementStore;
    this.#onCleanupError = config.onCleanupError ?? (() => undefined);
  }

  get active(): PresentationOwnershipToken | undefined {
    return this.#active === undefined ? undefined : { ...this.#active };
  }

  async initialize(
    snapshot: PresentationSurfaceSnapshot<TCheckpoint>,
  ): Promise<PresentationOwnershipToken> {
    return this.#enqueue(async () => {
      this.#assertUsable();
      if (this.#active !== undefined) {
        throw new PresentationOwnershipError(
          'ALREADY_INITIALIZED',
          'presentation coordinator is already initialized',
        );
      }
      validateIdentity(snapshot.identity);
      const token = tokenFor(snapshot.identity, 'inline', 0);
      await this.#mountWithoutOwner(snapshot, token, undefined);
      return { ...token };
    });
  }

  async transfer(
    input: TransferPresentationInput<TCheckpoint>,
  ): Promise<PresentationOwnershipToken> {
    return this.#enqueue(async () => {
      this.#assertUsable();
      const active = this.#assertExpected(input.expected);
      validateIdentity(input.snapshot.identity);
      if (!sameIdentity(active, input.snapshot.identity)) {
        throw new PresentationOwnershipError(
          'SNAPSHOT_MISMATCH',
          'presentation transfer must use the currently committed checkpoint',
        );
      }
      if (input.target === active.target) return { ...active };
      return this.#replace(active, input.target, input.snapshot);
    });
  }

  async replaceActive(
    input: ReplaceActivePresentationInput<TCheckpoint>,
  ): Promise<PresentationOwnershipToken> {
    return this.#enqueue(async () => {
      this.#assertUsable();
      const active = this.#assertExpected(input.expected);
      validateIdentity(input.snapshot.identity);
      if (active.conversationId !== input.snapshot.identity.conversationId) {
        throw new PresentationOwnershipError(
          'SNAPSHOT_MISMATCH',
          'replacement checkpoint belongs to another conversation',
        );
      }
      if (sameIdentity(active, input.snapshot.identity)) return { ...active };
      if (
        active.surfaceId === input.snapshot.identity.surfaceId &&
        (input.snapshot.identity.surfaceEpoch < active.surfaceEpoch ||
          (input.snapshot.identity.surfaceEpoch === active.surfaceEpoch &&
            input.snapshot.identity.surfaceRevision <= active.surfaceRevision))
      ) {
        throw new PresentationOwnershipError(
          'STALE_CHECKPOINT',
          'replacement checkpoint is stale or conflicts with the active revision',
        );
      }
      return this.#replace(active, active.target, input.snapshot);
    });
  }

  async recover(input: RecoverPresentationInput<TCheckpoint>): Promise<PresentationRecoveryResult> {
    return this.#enqueue(async () => {
      this.#assertUsable();
      if (this.#active !== undefined) {
        throw new PresentationOwnershipError(
          'ALREADY_INITIALIZED',
          'presentation coordinator is already initialized',
        );
      }
      validateIdentity(input.snapshot.identity);
      const persisted = await this.#placementStore.read(input.snapshot.identity.conversationId);
      if (persisted === undefined) {
        const token = tokenFor(input.snapshot.identity, 'inline', 0);
        await this.#mountWithoutOwner(input.snapshot, token, undefined);
        return { disposition: 'initialized_inline', token: { ...token } };
      }
      validatePresentationOwnershipToken(persisted);
      if (sameIdentity(persisted, input.snapshot.identity)) {
        await this.#mountPersisted(input.snapshot, persisted);
        return { disposition: 'restored', token: { ...persisted } };
      }
      const fallback = tokenFor(
        input.snapshot.identity,
        'inline',
        persisted.ownershipGeneration + 1,
      );
      await this.#mountWithoutOwner(input.snapshot, fallback, persisted);
      return { disposition: 'fallback_inline', token: { ...fallback } };
    });
  }

  async dispose(expected?: PresentationOwnershipToken): Promise<void> {
    return this.#enqueue(async () => {
      if (this.#disposed) return;
      if (expected !== undefined) this.#assertExpected(expected);
      const active = this.#active;
      if (
        active !== undefined &&
        !(await this.#placementStore.compareAndSet(active.conversationId, active, undefined))
      ) {
        throw new PresentationOwnershipError(
          'PERSISTENCE_CONFLICT',
          'presentation placement changed before dispose',
        );
      }
      for (const [target, handle] of this.#handles) {
        try {
          await this.#hosts[target].setInteractive(handle, false);
          await this.#hosts[target].unmount(handle);
        } catch (error) {
          this.#onCleanupError(error);
        }
      }
      this.#handles.clear();
      this.#active = undefined;
      this.#disposed = true;
    });
  }

  async #mountPersisted(
    snapshot: PresentationSurfaceSnapshot<TCheckpoint>,
    token: PresentationOwnershipToken,
  ): Promise<void> {
    const host = this.#hosts[token.target];
    const staged = await host.stage({ ...snapshot, target: token.target });
    let committed: TCommitted | undefined;
    try {
      committed = await host.commit(staged, undefined);
      await host.setInteractive(committed, true);
    } catch (error) {
      if (committed === undefined) await this.#safeDiscard(host, staged);
      else await this.#safeUnmount(host, committed);
      throw error;
    }
    this.#handles.set(token.target, committed);
    this.#active = { ...token };
  }

  async #mountWithoutOwner(
    snapshot: PresentationSurfaceSnapshot<TCheckpoint>,
    token: PresentationOwnershipToken,
    expectedPersisted: PresentationOwnershipToken | undefined,
  ): Promise<void> {
    const host = this.#hosts[token.target];
    const staged = await host.stage({ ...snapshot, target: token.target });
    if (
      !(await this.#placementStore.compareAndSet(token.conversationId, expectedPersisted, token))
    ) {
      await this.#safeDiscard(host, staged);
      throw new PresentationOwnershipError(
        'PERSISTENCE_CONFLICT',
        'presentation placement changed before initial commit',
      );
    }
    let committed: TCommitted | undefined;
    try {
      committed = await host.commit(staged, undefined);
      await host.setInteractive(committed, true);
    } catch (error) {
      if (committed === undefined) await this.#safeDiscard(host, staged);
      else await this.#safeUnmount(host, committed);
      if (
        !(await this.#placementStore.compareAndSet(token.conversationId, token, expectedPersisted))
      ) {
        this.#faulted = true;
        throw new PresentationOwnershipError(
          'PERSISTENCE_ROLLBACK_FAILED',
          'presentation placement rollback failed after initial commit error',
          { cause: error },
        );
      }
      throw error;
    }
    this.#handles.set(token.target, committed);
    this.#active = { ...token };
  }

  async #replace(
    active: PresentationOwnershipToken,
    target: PresentationTarget,
    snapshot: PresentationSurfaceSnapshot<TCheckpoint>,
  ): Promise<PresentationOwnershipToken> {
    const sourceHost = this.#hosts[active.target];
    const sourceHandle = this.#handles.get(active.target);
    if (sourceHandle === undefined) {
      throw new PresentationOwnershipError(
        'NOT_INITIALIZED',
        'active presentation handle is missing',
      );
    }
    const targetHost = this.#hosts[target];
    const previousTarget = this.#handles.get(target);
    const staged = await targetHost.stage({ ...snapshot, target });
    const next = tokenFor(snapshot.identity, target, active.ownershipGeneration + 1);
    if (!(await this.#placementStore.compareAndSet(active.conversationId, active, next))) {
      await this.#safeDiscard(targetHost, staged);
      throw new PresentationOwnershipError(
        'PERSISTENCE_CONFLICT',
        'presentation placement changed before transfer commit',
      );
    }

    let committed: TCommitted | undefined;
    try {
      committed = await targetHost.commit(staged, previousTarget);
      await sourceHost.setInteractive(sourceHandle, false);
      await targetHost.setInteractive(committed, true);
    } catch (error) {
      if (committed === undefined) await this.#safeDiscard(targetHost, staged);
      else await this.#safeUnmount(targetHost, committed);
      try {
        await sourceHost.setInteractive(sourceHandle, true);
      } catch (restoreError) {
        this.#onCleanupError(restoreError);
      }
      const rollback = { ...active, ownershipGeneration: next.ownershipGeneration + 1 };
      if (!(await this.#placementStore.compareAndSet(active.conversationId, next, rollback))) {
        this.#faulted = true;
        try {
          await sourceHost.setInteractive(sourceHandle, false);
        } catch (inertError) {
          this.#onCleanupError(inertError);
        }
        this.#active = undefined;
        throw new PresentationOwnershipError(
          'PERSISTENCE_ROLLBACK_FAILED',
          'presentation placement rollback failed after transfer error',
          { cause: error },
        );
      }
      this.#active = rollback;
      throw error;
    }

    this.#handles.set(target, committed);
    this.#active = { ...next };
    if (previousTarget !== undefined && previousTarget !== sourceHandle) {
      await this.#safeUnmount(targetHost, previousTarget);
    }
    if (target === active.target && previousTarget === sourceHandle) {
      await this.#safeUnmount(sourceHost, sourceHandle);
    }
    return { ...next };
  }

  #assertExpected(expected: PresentationOwnershipToken): PresentationOwnershipToken {
    if (this.#active === undefined) {
      throw new PresentationOwnershipError('NOT_INITIALIZED', 'presentation has no active owner');
    }
    if (!sameToken(this.#active, expected)) {
      throw new PresentationOwnershipError(
        'STALE_OWNERSHIP',
        'presentation ownership token is stale',
      );
    }
    return this.#active;
  }

  #assertUsable(): void {
    if (this.#disposed || this.#faulted) {
      throw new PresentationOwnershipError('DISPOSED', 'presentation coordinator is unavailable');
    }
  }

  #enqueue<TResult>(operation: () => Promise<TResult>): Promise<TResult> {
    const result = this.#tail.then(operation, operation);
    this.#tail = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  }

  async #safeDiscard(
    host: PresentationHost<TCheckpoint, TStaged, TCommitted>,
    staged: TStaged,
  ): Promise<void> {
    try {
      await host.discard(staged);
    } catch (error) {
      this.#onCleanupError(error);
    }
  }

  async #safeUnmount(
    host: PresentationHost<TCheckpoint, TStaged, TCommitted>,
    committed: TCommitted,
  ): Promise<void> {
    try {
      await host.unmount(committed);
    } catch (error) {
      this.#onCleanupError(error);
    }
  }
}
