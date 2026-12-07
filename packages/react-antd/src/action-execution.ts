import {
  createContext,
  createElement,
  useContext,
  useSyncExternalStore,
  type ReactNode,
} from 'react';

import type { ActionExecutionState } from '@a2ui-mesh/contracts';

type Listener = () => void;

/** Reactive bridge between the Host-owned Action lifecycle and renderer components. */
export class RendererActionExecutionStore {
  readonly #listeners = new Set<Listener>();
  #snapshot: ActionExecutionState | undefined;

  getSnapshot = (): ActionExecutionState | undefined => this.#snapshot;

  setSnapshot(snapshot: ActionExecutionState | undefined): void {
    if (this.#snapshot === snapshot) return;
    this.#snapshot = snapshot;
    for (const listener of this.#listeners) listener();
  }

  subscribe = (listener: Listener): (() => void) => {
    this.#listeners.add(listener);
    return () => this.#listeners.delete(listener);
  };
}

const ActionExecutionContext = createContext<RendererActionExecutionStore | undefined>(undefined);

export function RendererActionExecutionProvider({
  children,
  store,
}: {
  readonly children?: ReactNode;
  readonly store: RendererActionExecutionStore;
}) {
  return createElement(ActionExecutionContext.Provider, { value: store }, children);
}

/** Returns the latest trusted Host state; absent providers intentionally mean idle. */
export function useRendererActionExecution(): ActionExecutionState | undefined {
  const store = useContext(ActionExecutionContext);
  return useSyncExternalStore(
    store?.subscribe ?? (() => () => undefined),
    store?.getSnapshot ?? (() => undefined),
    store?.getSnapshot ?? (() => undefined),
  );
}
