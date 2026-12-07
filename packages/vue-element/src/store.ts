import {
  buildVueElementRendererCandidate,
  type VueElementActionListener,
  type VueElementCandidateBuilder,
  type VueElementRendererCandidate,
} from './runtime.js';

export interface VueStagedPresentation {
  readonly id: string;
}

export interface VuePresentationAdapter<T extends VueStagedPresentation> {
  stage(candidate: VueElementRendererCandidate): T | Promise<T>;
  swap(staged: T, previous: T | undefined): void | Promise<void>;
  discard(staged: T): void | Promise<void>;
}

export interface VueCommittedPresentation<T extends VueStagedPresentation> {
  readonly candidate: VueElementRendererCandidate;
  readonly presentation: T;
}

export class AtomicVueElementRendererStore<T extends VueStagedPresentation> {
  #active: VueCommittedPresentation<T> | undefined;
  readonly #cleanupErrors: unknown[] = [];

  constructor(
    private readonly adapter: VuePresentationAdapter<T>,
    private readonly actionListener?: VueElementActionListener,
    private readonly candidateBuilder: VueElementCandidateBuilder = buildVueElementRendererCandidate,
    private readonly onCleanupError: (error: unknown) => void = () => undefined,
  ) {}

  get active(): VueCommittedPresentation<T> | undefined {
    return this.#active;
  }

  get cleanupErrors(): readonly unknown[] {
    return [...this.#cleanupErrors];
  }

  async commit(value: unknown): Promise<VueCommittedPresentation<T>> {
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
      await this.adapter.swap(staged, previous?.presentation);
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
  candidate: VueElementRendererCandidate,
  current: VueElementRendererCandidate,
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
