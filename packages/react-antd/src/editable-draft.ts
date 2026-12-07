import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useSyncExternalStore,
  type PropsWithChildren,
} from 'react';
import type { ComponentContext } from '@a2ui/web_core/v0_9';

/**
 * Stable identity for one editable value.
 *
 * `scopedComponentInstanceId` includes the collection scope. This prevents a repeated form row
 * from borrowing another row's draft even though A2UI reuses the same template component id.
 */
export interface EditableDraftIdentity {
  readonly bindingPath: string;
  readonly componentType: string;
  readonly scopedComponentInstanceId: string;
  readonly surfaceEpoch: number;
  readonly surfaceId: string;
}

export interface EditableDraftEntry<T = unknown> {
  readonly expiresAt: number;
  readonly identity: EditableDraftIdentity;
  readonly revision: number;
  readonly sensitive: boolean;
  readonly updatedAt: number;
  readonly value: T;
}

export interface EditableDraftScope {
  readonly revision: number;
  readonly surfaceEpoch: number;
  readonly surfaceId: string;
}

export interface ActionContextProjectionField {
  readonly contextKey: string;
  readonly identity: EditableDraftIdentity;
  readonly required?: boolean;
}

export interface EditableDraftSnapshotEntry {
  readonly expiresAt: number;
  readonly identity: EditableDraftIdentity;
  readonly revision: number;
  readonly updatedAt: number;
  readonly value: unknown;
}

type Listener = () => void;

function identityKey(identity: EditableDraftIdentity): string {
  return [
    identity.surfaceId,
    identity.surfaceEpoch,
    identity.scopedComponentInstanceId,
    identity.bindingPath,
  ].join('\u0000');
}

/**
 * In-memory Draft authority for React renderers.
 *
 * Draft is intentionally not browser-persisted. Sensitive entries are additionally omitted from
 * diagnostic snapshots, so passwords/tokens cannot leak through devtools export or evidence logs.
 */
export class EditableDraftStore {
  readonly #entries = new Map<string, EditableDraftEntry>();
  readonly #listeners = new Map<string, Set<Listener>>();

  read<T>(identity: EditableDraftIdentity, revision: number, now = Date.now()): T | undefined {
    const key = identityKey(identity);
    const entry = this.#entries.get(key);
    if (entry === undefined) return undefined;
    if (
      entry.expiresAt <= now ||
      entry.revision > revision ||
      entry.identity.componentType !== identity.componentType
    ) {
      this.#entries.delete(key);
      this.#notify(key);
      return undefined;
    }
    return entry.value as T;
  }

  write<T>(
    identity: EditableDraftIdentity,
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
    const key = identityKey(identity);
    this.#entries.set(key, {
      expiresAt: now + ttlMs,
      identity,
      revision: input.revision,
      sensitive: input.sensitive ?? false,
      updatedAt: now,
      value,
    });
    this.#notify(key);
  }

  clear(identity: EditableDraftIdentity): void {
    const key = identityKey(identity);
    if (this.#entries.delete(key)) this.#notify(key);
  }

  clearSurface(surfaceId: string, surfaceEpoch?: number): void {
    for (const [key, entry] of this.#entries) {
      if (
        entry.identity.surfaceId === surfaceId &&
        (surfaceEpoch === undefined || entry.identity.surfaceEpoch === surfaceEpoch)
      ) {
        this.#entries.delete(key);
        this.#notify(key);
      }
    }
  }

  /** Drops Draft for conditional fields removed by a newer server-authored component graph. */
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
      if (!activeComponentIds.has(componentId)) {
        this.#entries.delete(key);
        this.#notify(key);
      }
    }
  }

  /** Only non-sensitive Draft may be exported for diagnostics or explicit recovery. */
  snapshot(now = Date.now()): readonly EditableDraftSnapshotEntry[] {
    const snapshot: EditableDraftSnapshotEntry[] = [];
    for (const [key, entry] of this.#entries) {
      if (entry.expiresAt <= now) {
        this.#entries.delete(key);
        this.#notify(key);
      } else if (!entry.sensitive) {
        snapshot.push({
          expiresAt: entry.expiresAt,
          identity: entry.identity,
          revision: entry.revision,
          updatedAt: entry.updatedAt,
          value: entry.value,
        });
      }
    }
    return snapshot.sort((left, right) =>
      identityKey(left.identity).localeCompare(identityKey(right.identity)),
    );
  }

  /**
   * Projects only explicitly allow-listed fields into Action context.
   * Missing required fields fail closed; no arbitrary Draft object is ever forwarded.
   */
  projectActionContext(
    fields: readonly ActionContextProjectionField[],
    input: {
      readonly committed: (identity: EditableDraftIdentity) => unknown;
      readonly now?: number;
      readonly revision: number;
      readonly validate: (
        value: Readonly<Record<string, unknown>>,
      ) => Readonly<Record<string, unknown>>;
    },
  ): Readonly<Record<string, unknown>> {
    const projected: Record<string, unknown> = {};
    const contextKeys = new Set<string>();
    for (const field of fields) {
      if (contextKeys.has(field.contextKey))
        throw new Error(`Duplicate Action context key ${field.contextKey}`);
      contextKeys.add(field.contextKey);
      const draft = this.read(field.identity, input.revision, input.now);
      const value = draft === undefined ? input.committed(field.identity) : draft;
      if (value === undefined && field.required) {
        throw new Error(`Required Action context field ${field.contextKey} is missing`);
      }
      if (value !== undefined) projected[field.contextKey] = value;
    }
    return input.validate(projected);
  }

  subscribe(identity: EditableDraftIdentity, listener: Listener): () => void {
    const key = identityKey(identity);
    const listeners = this.#listeners.get(key) ?? new Set<Listener>();
    listeners.add(listener);
    this.#listeners.set(key, listeners);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) this.#listeners.delete(key);
    };
  }

  #notify(key: string): void {
    for (const listener of this.#listeners.get(key) ?? []) listener();
  }
}

interface EditableDraftRuntimeContextValue {
  readonly scope: EditableDraftScope;
  readonly store: EditableDraftStore;
}

const EditableDraftRuntimeContext = createContext<EditableDraftRuntimeContextValue | undefined>(
  undefined,
);

export function EditableDraftProvider({
  children,
  scope,
  store,
}: PropsWithChildren<EditableDraftRuntimeContextValue>) {
  return createElement(EditableDraftRuntimeContext.Provider, { value: { scope, store } }, children);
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

export interface EditableDraftField<T> {
  readonly identity: EditableDraftIdentity;
  readonly reset: () => void;
  readonly setValue: (value: T) => void;
  readonly value: T;
}

export function useEditableDraftField<T>(input: {
  readonly committedValue: T;
  readonly context: ComponentContext;
  readonly sensitive?: boolean;
  readonly setCommittedValue: (value: T) => void;
  readonly ttlMs?: number;
}): EditableDraftField<T> {
  const runtime = useContext(EditableDraftRuntimeContext);
  if (runtime === undefined)
    throw new Error('Editable component must be rendered inside EditableDraftProvider');
  const bindingPath = bindingPathFromContext(input.context);
  const identity: EditableDraftIdentity = {
    bindingPath,
    componentType: input.context.componentModel.type,
    scopedComponentInstanceId: `${input.context.componentModel.id}@${input.context.dataContext.path}`,
    surfaceEpoch: runtime.scope.surfaceEpoch,
    surfaceId: runtime.scope.surfaceId,
  };
  const subscribe = useCallback(
    (listener: Listener) => runtime.store.subscribe(identity, listener),
    [
      runtime.store,
      identity.bindingPath,
      identity.scopedComponentInstanceId,
      identity.surfaceEpoch,
      identity.surfaceId,
    ],
  );
  const getSnapshot = useCallback(
    () => runtime.store.read<T>(identity, runtime.scope.revision),
    [
      runtime.scope.revision,
      runtime.store,
      identity.bindingPath,
      identity.scopedComponentInstanceId,
      identity.surfaceEpoch,
      identity.surfaceId,
    ],
  );
  const draftValue = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return {
    identity,
    reset: () => {
      runtime.store.clear(identity);
      input.setCommittedValue(input.committedValue);
    },
    setValue: (value) => {
      runtime.store.write(identity, value, {
        revision: runtime.scope.revision,
        ...(input.sensitive === undefined ? {} : { sensitive: input.sensitive }),
        ...(input.ttlMs === undefined ? {} : { ttlMs: input.ttlMs }),
      });
      input.setCommittedValue(value);
    },
    value: draftValue ?? input.committedValue,
  };
}
