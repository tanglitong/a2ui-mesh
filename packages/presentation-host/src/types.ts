export type PresentationTarget = 'inline' | 'workspace';

export interface PresentationSurfaceIdentity {
  readonly checkpointPayloadDigest: string;
  readonly conversationId: string;
  readonly surfaceEpoch: number;
  readonly surfaceId: string;
  readonly surfaceRevision: number;
}

export interface PresentationSurfaceSnapshot<TCheckpoint> {
  readonly checkpoint: TCheckpoint;
  readonly identity: PresentationSurfaceIdentity;
}

export interface PresentationOwnershipToken extends PresentationSurfaceIdentity {
  readonly ownershipGeneration: number;
  readonly target: PresentationTarget;
}

export interface StagedSurfaceView<TCheckpoint> {
  readonly checkpoint: TCheckpoint;
  readonly identity: PresentationSurfaceIdentity;
  readonly target: PresentationTarget;
}

export interface PresentationHost<TCheckpoint, TStaged, TCommitted> {
  stage(view: StagedSurfaceView<TCheckpoint>): Promise<TStaged>;
  commit(staged: TStaged, expectedActive: TCommitted | undefined): Promise<TCommitted>;
  setInteractive(handle: TCommitted, enabled: boolean): void | Promise<void>;
  discard(staged: TStaged): void | Promise<void>;
  unmount(handle: TCommitted): void | Promise<void>;
}

export interface PresentationPlacementStore {
  compareAndSet(
    conversationId: string,
    expected: PresentationOwnershipToken | undefined,
    next: PresentationOwnershipToken | undefined,
  ): Promise<boolean>;
  read(conversationId: string): Promise<PresentationOwnershipToken | undefined>;
}

export interface PresentationCoordinatorConfig<TCheckpoint, TStaged, TCommitted> {
  readonly hosts: Readonly<
    Record<PresentationTarget, PresentationHost<TCheckpoint, TStaged, TCommitted>>
  >;
  readonly onCleanupError?: (error: unknown) => void;
  readonly placementStore: PresentationPlacementStore;
}

export interface TransferPresentationInput<TCheckpoint> {
  readonly expected: PresentationOwnershipToken;
  readonly snapshot: PresentationSurfaceSnapshot<TCheckpoint>;
  readonly target: PresentationTarget;
}

export interface ReplaceActivePresentationInput<TCheckpoint> {
  readonly checkpointValidated: true;
  readonly expected: PresentationOwnershipToken;
  readonly snapshot: PresentationSurfaceSnapshot<TCheckpoint>;
}

export interface RecoverPresentationInput<TCheckpoint> {
  readonly checkpointValidated: true;
  readonly snapshot: PresentationSurfaceSnapshot<TCheckpoint>;
}

export interface PresentationRecoveryResult {
  readonly disposition: 'fallback_inline' | 'initialized_inline' | 'restored';
  readonly token: PresentationOwnershipToken;
}

export type PresentationOwnershipErrorCode =
  | 'ALREADY_INITIALIZED'
  | 'DISPOSED'
  | 'INVALID_CHECKPOINT_IDENTITY'
  | 'INVALID_PERSISTED_PLACEMENT'
  | 'NOT_INITIALIZED'
  | 'PERSISTENCE_CONFLICT'
  | 'PERSISTENCE_ROLLBACK_FAILED'
  | 'SNAPSHOT_MISMATCH'
  | 'STALE_CHECKPOINT'
  | 'STALE_OWNERSHIP';

export class PresentationOwnershipError extends Error {
  constructor(
    readonly code: PresentationOwnershipErrorCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'PresentationOwnershipError';
  }
}
