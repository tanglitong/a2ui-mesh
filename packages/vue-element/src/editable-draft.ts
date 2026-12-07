import type { ComponentContext } from '@a2ui/web_core/v0_9';

/** Stable identity for one Vue editable value, including repeated-collection scope. */
export interface VueEditableDraftIdentity {
  readonly bindingPath: string;
  readonly componentType: string;
  readonly scopedComponentInstanceId: string;
  readonly surfaceEpoch: number;
  readonly surfaceId: string;
}

interface VueEditableDraftEntry<T = unknown> {
  readonly expiresAt: number;
  readonly identity: VueEditableDraftIdentity;
  readonly revision: number;
  readonly sensitive: boolean;
  readonly updatedAt: number;
  readonly value: T;
}

export interface VueEditableDraftScope {
  readonly revision: number;
  readonly surfaceEpoch: number;
  readonly surfaceId: string;
}

export interface VueEditableDraftSnapshotEntry {
  readonly expiresAt: number;
  readonly identity: VueEditableDraftIdentity;
  readonly revision: number;
  readonly updatedAt: number;
  readonly value: unknown;
}

export interface VueEditableDraftRuntime {
  readonly scope: VueEditableDraftScope;
  readonly store: VueEditableDraftStore;
}

function identityKey(identity: VueEditableDraftIdentity): string {
  return [
    identity.surfaceId,
    identity.surfaceEpoch,
    identity.scopedComponentInstanceId,
    identity.bindingPath,
  ].join('\u0000');
}

/**
 * Renderer-local Draft authority equivalent to the React implementation.
 *
 * It is deliberately memory-only. Values survive allowed Checkpoint revisions when the host keeps
 * one builder per conversation Surface, while component removal, epoch changes and TTL expiry clear
 * stale input. Sensitive entries never appear in diagnostic snapshots.
 */
export class VueEditableDraftStore {
  readonly #entries = new Map<string, VueEditableDraftEntry>();

  read<T>(identity: VueEditableDraftIdentity, revision: number, now = Date.now()): T | undefined {
    const key = identityKey(identity);
    const entry = this.#entries.get(key);
    if (entry === undefined) return undefined;
    if (
      entry.expiresAt <= now ||
      entry.revision > revision ||
      entry.identity.componentType !== identity.componentType
    ) {
      this.#entries.delete(key);
      return undefined;
    }
    return entry.value as T;
  }

  write<T>(
    identity: VueEditableDraftIdentity,
    value: T,
    input: {
      readonly revision: number;
      readonly sensitive?: boolean;
      readonly now?: number;
      readonly ttlMs?: number;
    },
  ): void {
    const now = input.now ?? Date.now();
    const ttlMs = input.ttlMs ?? 30 * 60 * 1_000;
    if (!Number.isFinite(ttlMs) || ttlMs <= 0) throw new Error('Draft ttlMs must be positive');
    this.#entries.set(identityKey(identity), {
      expiresAt: now + ttlMs,
      identity,
      revision: input.revision,
      sensitive: input.sensitive ?? false,
      updatedAt: now,
      value,
    });
  }

  clear(identity: VueEditableDraftIdentity): void {
    this.#entries.delete(identityKey(identity));
  }

  clearSurface(surfaceId: string, surfaceEpoch?: number): void {
    for (const [key, entry] of this.#entries) {
      if (
        entry.identity.surfaceId === surfaceId &&
        (surfaceEpoch === undefined || entry.identity.surfaceEpoch === surfaceEpoch)
      ) {
        this.#entries.delete(key);
      }
    }
  }

  reconcileComponents(
    surfaceId: string,
    surfaceEpoch: number,
    activeComponentIds: ReadonlySet<string>,
  ): void {
    for (const [key, entry] of this.#entries) {
      if (entry.identity.surfaceId !== surfaceId || entry.identity.surfaceEpoch !== surfaceEpoch)
        continue;
      const separator = entry.identity.scopedComponentInstanceId.indexOf('@');
      const componentId = entry.identity.scopedComponentInstanceId.slice(0, separator);
      if (!activeComponentIds.has(componentId)) this.#entries.delete(key);
    }
  }

  snapshot(now = Date.now()): readonly VueEditableDraftSnapshotEntry[] {
    const result: VueEditableDraftSnapshotEntry[] = [];
    for (const [key, entry] of this.#entries) {
      if (entry.expiresAt <= now) this.#entries.delete(key);
      else if (!entry.sensitive) {
        result.push({
          expiresAt: entry.expiresAt,
          identity: entry.identity,
          revision: entry.revision,
          updatedAt: entry.updatedAt,
          value: entry.value,
        });
      }
    }
    return result.sort((left, right) =>
      identityKey(left.identity).localeCompare(identityKey(right.identity)),
    );
  }
}

function resolveBindingPath(path: string, basePath: string): string {
  if (path.startsWith('/')) return path;
  if (path === '' || path === '.') return basePath;
  const base = basePath === '/' ? '' : basePath.replace(/\/$/u, '');
  return `${base}/${path}`;
}

function bindingPathFromContext(context: ComponentContext): string {
  const properties = context.componentModel.properties as unknown as Record<string, unknown>;
  const value = properties['value'];
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error(`Editable component ${context.componentModel.id} requires a value Binding`);
  }
  const path = (value as Record<string, unknown>)['path'];
  if (typeof path !== 'string') {
    throw new Error(`Editable component ${context.componentModel.id} requires a path Binding`);
  }
  return resolveBindingPath(path, context.dataContext.path);
}

/** Resolves the current Draft and returns the only write function components may call. */
export function resolveVueEditableDraftField<T>(input: {
  readonly committedValue: T;
  readonly context: ComponentContext;
  readonly runtime: VueEditableDraftRuntime;
  readonly sensitive?: boolean;
  readonly setCommittedValue: (value: T) => void;
  readonly ttlMs?: number;
}): {
  readonly identity: VueEditableDraftIdentity;
  readonly setValue: (value: T) => void;
  readonly value: T;
} {
  const identity: VueEditableDraftIdentity = {
    bindingPath: bindingPathFromContext(input.context),
    componentType: input.context.componentModel.type,
    scopedComponentInstanceId: `${input.context.componentModel.id}@${input.context.dataContext.path}`,
    surfaceEpoch: input.runtime.scope.surfaceEpoch,
    surfaceId: input.runtime.scope.surfaceId,
  };
  return {
    identity,
    setValue(value) {
      input.runtime.store.write(identity, value, {
        revision: input.runtime.scope.revision,
        ...(input.sensitive === undefined ? {} : { sensitive: input.sensitive }),
        ...(input.ttlMs === undefined ? {} : { ttlMs: input.ttlMs }),
      });
      input.setCommittedValue(value);
    },
    value:
      input.runtime.store.read<T>(identity, input.runtime.scope.revision) ?? input.committedValue,
  };
}
