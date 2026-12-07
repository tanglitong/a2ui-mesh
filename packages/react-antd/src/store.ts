import {
  buildRendererCandidate,
  type MeshActionListener,
  type RendererCandidate,
  type RendererCandidateBuilder,
} from './runtime.js';

export interface StagedPresentation {
  readonly id: string;
}

export interface PresentationAdapter<T extends StagedPresentation> {
  stage(candidate: RendererCandidate): T | Promise<T>;
  swap(staged: T, previous: T | undefined): void | Promise<void>;
  discard(staged: T): void | Promise<void>;
}

export interface CommittedPresentation<T extends StagedPresentation> {
  candidate: RendererCandidate;
  presentation: T;
}

export class AtomicRendererStore<T extends StagedPresentation> {
  #active: CommittedPresentation<T> | undefined;
  readonly #cleanupErrors: unknown[] = [];

  constructor(
    private readonly adapter: PresentationAdapter<T>,
    private readonly actionListener?: MeshActionListener,
    private readonly candidateBuilder: RendererCandidateBuilder = buildRendererCandidate,
    private readonly onCleanupError: (error: unknown) => void = () => undefined,
  ) {}

  get active(): CommittedPresentation<T> | undefined {
    return this.#active;
  }

  get cleanupErrors(): readonly unknown[] {
    return [...this.#cleanupErrors];
  }

  async commit(value: unknown): Promise<CommittedPresentation<T>> {
    const candidate = await this.candidateBuilder(value, this.actionListener);
    const previous = this.#active;
    if (previous !== undefined) {
      const order = compareCheckpoint(candidate, previous.candidate);
      if (order === 'idempotent') {
        candidate.processor.model.dispose();
        return previous;
      }
      if (order !== 'newer') {
        candidate.processor.model.dispose();
        throw new Error(order === 'stale' ? 'Stale Checkpoint' : 'Checkpoint digest conflict');
      }
    }
    let staged: T | undefined;
    try {
      staged = await this.adapter.stage(candidate);
      await this.adapter.swap(staged, this.#active?.presentation);
    } catch (error) {
      try {
        if (staged !== undefined) await this.adapter.discard(staged);
      } catch (cleanupError) {
        this.#recordCleanupError(cleanupError);
      } finally {
        candidate.processor.model.dispose();
      }
      throw error;
    }

    if (staged === undefined) throw new Error('Presentation adapter returned no staged handle');
    const committed = { candidate, presentation: staged };
    this.#active = committed;
    if (previous !== undefined) {
      try {
        await this.adapter.discard(previous.presentation);
      } catch (error) {
        this.#recordCleanupError(error);
      } finally {
        previous.candidate.processor.model.dispose();
      }
    }
    return committed;
  }

  async dispose(): Promise<void> {
    if (this.#active === undefined) return;
    const active = this.#active;
    this.#active = undefined;
    try {
      await this.adapter.discard(active.presentation);
    } catch (error) {
      this.#recordCleanupError(error);
      throw error;
    } finally {
      active.candidate.processor.model.dispose();
    }
  }

  #recordCleanupError(error: unknown): void {
    this.#cleanupErrors.push(error);
    try {
      this.onCleanupError(error);
    } catch {
      // Observability callbacks cannot change the already committed Renderer state.
    }
  }
}

function compareCheckpoint(
  candidate: RendererCandidate,
  current: RendererCandidate,
): 'conflict' | 'idempotent' | 'newer' | 'stale' {
  const next = candidate.checkpoint;
  const active = current.checkpoint;
  if (next.surfaceId !== active.surfaceId) return 'newer';
  if (next.surfaceEpoch < active.surfaceEpoch) return 'stale';
  if (next.surfaceEpoch > active.surfaceEpoch) return 'newer';
  if (next.surfaceRevision < active.surfaceRevision) return 'stale';
  if (next.surfaceRevision > active.surfaceRevision) return 'newer';
  return next.checkpointDigest === active.checkpointDigest ? 'idempotent' : 'conflict';
}
