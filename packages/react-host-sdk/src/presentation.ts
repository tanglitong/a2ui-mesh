import type { WireCheckpoint } from '@a2ui-mesh/contracts';
import {
  type PresentationHost,
  type PresentationSurfaceIdentity,
  type PresentationTarget,
  type StagedSurfaceView,
} from '@a2ui-mesh/presentation-host';
import {
  AtomicRendererStore,
  buildKnownReactAntdRendererCandidate,
  createDomPresentationAdapter,
  type DomPresentation,
  type MeshActionListener,
  type ReactAntdSemanticTheme,
  type RendererCandidateBuilder,
} from '@a2ui-mesh/react-antd';

export {
  InMemoryPresentationPlacementStore,
  SessionPresentationPlacementStore,
} from '@a2ui-mesh/presentation-host';

export interface ReactPresentationFocusState {
  componentId: string | undefined;
}

export interface ReactStagedPresentation {
  readonly identity: PresentationSurfaceIdentity;
  readonly store: AtomicRendererStore<DomPresentation>;
  readonly target: PresentationTarget;
  readonly wrapper: HTMLDivElement;
}

export interface ReactCommittedPresentation extends ReactStagedPresentation {
  readonly previous: ReactCommittedPresentation | undefined;
}

function setWrapperInteractive(wrapper: HTMLElement, enabled: boolean): void {
  wrapper.inert = !enabled;
  wrapper.hidden = !enabled;
  wrapper.setAttribute('aria-hidden', String(!enabled));
  wrapper.dataset['a2uiPresentationState'] = enabled ? 'interactive' : 'inactive';
}

export class ReactPresentationHost implements PresentationHost<
  WireCheckpoint,
  ReactStagedPresentation,
  ReactCommittedPresentation
> {
  readonly #actionListener: MeshActionListener;
  readonly #focusState: ReactPresentationFocusState;
  readonly #semanticTheme: ReactAntdSemanticTheme;
  readonly #target: PresentationTarget;
  readonly #rendererCandidateBuilder: RendererCandidateBuilder;
  #current: ReactCommittedPresentation | undefined;
  #root: HTMLElement | undefined;
  #summary: HTMLDivElement | undefined;

  constructor(input: {
    readonly actionListener: MeshActionListener;
    readonly focusState: ReactPresentationFocusState;
    readonly root?: HTMLElement;
    readonly rendererCandidateBuilder?: RendererCandidateBuilder;
    readonly semanticTheme: ReactAntdSemanticTheme;
    readonly target: PresentationTarget;
  }) {
    this.#actionListener = input.actionListener;
    this.#focusState = input.focusState;
    this.#semanticTheme = input.semanticTheme;
    this.#target = input.target;
    this.#rendererCandidateBuilder =
      input.rendererCandidateBuilder ?? buildKnownReactAntdRendererCandidate;
    if (input.root !== undefined) this.attach(input.root);
  }

  get attachedRoot(): HTMLElement | undefined {
    return this.#root;
  }

  get hasCommittedPresentation(): boolean {
    return this.#current !== undefined;
  }

  attach(root: HTMLElement): void {
    if (this.#root === root) return;
    if (this.#root !== undefined || this.#current !== undefined) {
      throw new Error(`${this.#target} presentation host is already attached`);
    }
    this.#root = root;
    const summary = document.createElement('div');
    summary.dataset['a2uiPresentationSummary'] = this.#target;
    summary.dataset['a2uiPresentationState'] = 'summary';
    summary.hidden = true;
    summary.inert = true;
    summary.setAttribute('aria-live', 'polite');
    summary.setAttribute('role', 'status');
    summary.textContent =
      this.#semanticTheme.locale === 'zh-CN'
        ? this.#target === 'inline'
          ? '内容已在工作区打开'
          : '内容已返回对话'
        : this.#target === 'inline'
          ? 'Content is open in the workspace'
          : 'Content has returned to chat';
    this.#summary = summary;
    root.append(summary);
  }

  detachIfEmpty(): void {
    if (this.#current !== undefined) return;
    this.#summary?.remove();
    this.#summary = undefined;
    this.#root = undefined;
  }

  async stage(view: StagedSurfaceView<WireCheckpoint>): Promise<ReactStagedPresentation> {
    if (view.target !== this.#target) throw new Error('presentation target mismatch');
    const root = this.#root;
    if (root === undefined) throw new Error(`${this.#target} presentation root is not attached`);
    const wrapper = document.createElement('div');
    wrapper.dataset['a2uiPresentationTarget'] = this.#target;
    wrapper.dataset['a2uiCheckpointDigest'] = view.identity.checkpointPayloadDigest;
    setWrapperInteractive(wrapper, false);
    root.append(wrapper);
    const store = new AtomicRendererStore(
      createDomPresentationAdapter(wrapper, this.#semanticTheme),
      this.#actionListener,
      this.#rendererCandidateBuilder,
    );
    try {
      await store.commit(view.checkpoint);
      return { identity: view.identity, store, target: view.target, wrapper };
    } catch (error) {
      await store.dispose();
      wrapper.remove();
      throw error;
    }
  }

  commit(
    staged: ReactStagedPresentation,
    expectedActive: ReactCommittedPresentation | undefined,
  ): Promise<ReactCommittedPresentation> {
    if (this.#current !== expectedActive) {
      return Promise.reject(new Error(`${this.#target} presentation host CAS failed`));
    }
    const committed = { ...staged, previous: expectedActive };
    this.#current = committed;
    return Promise.resolve(committed);
  }

  setInteractive(handle: ReactCommittedPresentation, enabled: boolean): void {
    if (enabled && this.#current !== handle) {
      throw new Error(`cannot activate a stale ${this.#target} presentation`);
    }
    if (!enabled && handle.wrapper.contains(document.activeElement)) {
      this.#focusState.componentId = (
        document.activeElement as HTMLElement | null
      )?.closest<HTMLElement>('[data-a2ui-component-id]')?.dataset['a2uiComponentId'];
    }
    setWrapperInteractive(handle.wrapper, enabled);
    if (this.#summary !== undefined) this.#summary.hidden = enabled;
    if (enabled && this.#focusState.componentId !== undefined) {
      const focusId = this.#focusState.componentId;
      const next = [
        ...handle.wrapper.querySelectorAll<HTMLElement>('[data-a2ui-component-id]'),
      ].find((candidate) => candidate.dataset['a2uiComponentId'] === focusId);
      next?.focus();
    }
  }

  async discard(staged: ReactStagedPresentation): Promise<void> {
    await staged.store.dispose();
    staged.wrapper.remove();
  }

  async unmount(handle: ReactCommittedPresentation): Promise<void> {
    setWrapperInteractive(handle.wrapper, false);
    await handle.store.dispose();
    handle.wrapper.remove();
    if (this.#current === handle) this.#current = undefined;
  }
}
