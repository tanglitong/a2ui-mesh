import type {
  PresentationOwnershipToken,
  PresentationPlacementStore,
  PresentationTarget,
} from './types.js';
import { PresentationOwnershipError } from './types.js';

const digestPattern = /^[a-f0-9]{64}$/u;

export function validatePresentationOwnershipToken(
  value: unknown,
): asserts value is PresentationOwnershipToken {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new PresentationOwnershipError(
      'INVALID_PERSISTED_PLACEMENT',
      'presentation ownership token must be an object',
    );
  }
  const candidate = value as Partial<PresentationOwnershipToken>;
  const nonEmptyStrings = [candidate.conversationId, candidate.surfaceId];
  if (nonEmptyStrings.some((item) => typeof item !== 'string' || item.trim().length === 0)) {
    throw new PresentationOwnershipError(
      'INVALID_PERSISTED_PLACEMENT',
      'presentation ownership identity contains an empty string',
    );
  }
  if (
    typeof candidate.checkpointPayloadDigest !== 'string' ||
    !digestPattern.test(candidate.checkpointPayloadDigest)
  ) {
    throw new PresentationOwnershipError(
      'INVALID_PERSISTED_PLACEMENT',
      'presentation ownership checkpoint digest is invalid',
    );
  }
  for (const [label, number] of [
    ['surfaceEpoch', candidate.surfaceEpoch],
    ['surfaceRevision', candidate.surfaceRevision],
    ['ownershipGeneration', candidate.ownershipGeneration],
  ] as const) {
    if (!Number.isSafeInteger(number) || (number ?? -1) < 0) {
      throw new PresentationOwnershipError(
        'INVALID_PERSISTED_PLACEMENT',
        `presentation ownership ${label} is invalid`,
      );
    }
  }
  if (candidate.target !== 'inline' && candidate.target !== 'workspace') {
    throw new PresentationOwnershipError(
      'INVALID_PERSISTED_PLACEMENT',
      'presentation ownership target is invalid',
    );
  }
  const allowedKeys = new Set([
    'checkpointPayloadDigest',
    'conversationId',
    'ownershipGeneration',
    'surfaceEpoch',
    'surfaceId',
    'surfaceRevision',
    'target',
  ]);
  if (Object.keys(candidate).some((key) => !allowedKeys.has(key))) {
    throw new PresentationOwnershipError(
      'INVALID_PERSISTED_PLACEMENT',
      'presentation ownership token contains an unknown field',
    );
  }
}

function sameToken(
  left: PresentationOwnershipToken | undefined,
  right: PresentationOwnershipToken | undefined,
): boolean {
  if (left === undefined || right === undefined) return left === right;
  return (
    left.checkpointPayloadDigest === right.checkpointPayloadDigest &&
    left.conversationId === right.conversationId &&
    left.ownershipGeneration === right.ownershipGeneration &&
    left.surfaceEpoch === right.surfaceEpoch &&
    left.surfaceId === right.surfaceId &&
    left.surfaceRevision === right.surfaceRevision &&
    left.target === right.target
  );
}

export class InMemoryPresentationPlacementStore implements PresentationPlacementStore {
  readonly #placements = new Map<string, PresentationOwnershipToken>();

  compareAndSet(
    conversationId: string,
    expected: PresentationOwnershipToken | undefined,
    next: PresentationOwnershipToken | undefined,
  ): Promise<boolean> {
    return Promise.resolve().then(() => {
      const current = this.#placements.get(conversationId);
      if (!sameToken(current, expected)) return false;
      if (next === undefined) this.#placements.delete(conversationId);
      else {
        validatePresentationOwnershipToken(next);
        if (next.conversationId !== conversationId) {
          throw new PresentationOwnershipError(
            'INVALID_PERSISTED_PLACEMENT',
            'placement key and token conversation differ',
          );
        }
        this.#placements.set(conversationId, { ...next });
      }
      return true;
    });
  }

  read(conversationId: string): Promise<PresentationOwnershipToken | undefined> {
    const token = this.#placements.get(conversationId);
    return Promise.resolve(token === undefined ? undefined : { ...token });
  }
}

export interface PresentationKeyValueStorage {
  getItem(key: string): string | null;
  removeItem(key: string): void;
  setItem(key: string, value: string): void;
}

export class SessionPresentationPlacementStore implements PresentationPlacementStore {
  readonly #prefix: string;

  constructor(
    private readonly storage: PresentationKeyValueStorage,
    prefix = 'a2ui-mesh:presentation:',
  ) {
    if (prefix.length === 0) {
      throw new PresentationOwnershipError(
        'INVALID_PERSISTED_PLACEMENT',
        'presentation storage prefix is empty',
      );
    }
    this.#prefix = prefix;
  }

  async compareAndSet(
    conversationId: string,
    expected: PresentationOwnershipToken | undefined,
    next: PresentationOwnershipToken | undefined,
  ): Promise<boolean> {
    const current = await this.read(conversationId);
    if (!sameToken(current, expected)) return false;
    const key = this.#key(conversationId);
    if (next === undefined) this.storage.removeItem(key);
    else {
      validatePresentationOwnershipToken(next);
      if (next.conversationId !== conversationId) {
        throw new PresentationOwnershipError(
          'INVALID_PERSISTED_PLACEMENT',
          'placement key and token conversation differ',
        );
      }
      this.storage.setItem(key, JSON.stringify(next));
    }
    return true;
  }

  read(conversationId: string): Promise<PresentationOwnershipToken | undefined> {
    return Promise.resolve().then(() => {
      const raw = this.storage.getItem(this.#key(conversationId));
      if (raw === null) return undefined;
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch (error) {
        throw new PresentationOwnershipError(
          'INVALID_PERSISTED_PLACEMENT',
          'persisted presentation ownership is not valid JSON',
          { cause: error },
        );
      }
      validatePresentationOwnershipToken(parsed);
      if (parsed.conversationId !== conversationId) {
        throw new PresentationOwnershipError(
          'INVALID_PERSISTED_PLACEMENT',
          'persisted placement belongs to another conversation',
        );
      }
      return { ...parsed };
    });
  }

  #key(conversationId: string): string {
    if (conversationId.trim().length === 0) {
      throw new PresentationOwnershipError(
        'INVALID_PERSISTED_PLACEMENT',
        'presentation conversation id is empty',
      );
    }
    return `${this.#prefix}${encodeURIComponent(conversationId)}`;
  }
}

export function isPresentationTarget(value: unknown): value is PresentationTarget {
  return value === 'inline' || value === 'workspace';
}
