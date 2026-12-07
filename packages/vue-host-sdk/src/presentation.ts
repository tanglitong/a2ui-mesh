import type { WireCheckpoint } from '@a2ui-mesh/contracts';
import {
  type PresentationHost,
  type PresentationSurfaceIdentity,
  type PresentationTarget,
  type StagedSurfaceView,
} from '@a2ui-mesh/presentation-host';
import {
  acquireVueElementPresentationLease,
  applyVueElementSemanticPresentation,
  AtomicVueElementRendererStore,
  createVueElementPresentationRoot,
  getVueElementPresentationCoordinatorSnapshot,
  type VueElementActionListener,
  type VueElementRendererCandidate,
  type VueElementPresentationLease,
  type VueElementSemanticPresentation,
  type VuePresentationAdapter,
  type VueStagedPresentation,
} from '@a2ui-mesh/vue-element';
import { createApp, type App } from 'vue';

import type {
  VueHostLocalizationContract,
  VueHostResolvedPresentation,
  VueHostThemeContract,
} from './types.js';

export {
  InMemoryPresentationPlacementStore,
  SessionPresentationPlacementStore,
} from '@a2ui-mesh/presentation-host';

export interface VueHostPresentationProfile {
  readonly localization: VueHostLocalizationContract;
  readonly resolved: VueHostResolvedPresentation;
  readonly theme: VueHostThemeContract;
}

export interface VueHostPresentation extends VueStagedPresentation {
  readonly app: App;
  readonly candidate: VueElementRendererCandidate;
  readonly container: HTMLDivElement;
  readonly contentRoot: HTMLDivElement;
  readonly host: HTMLDivElement;
  readonly liveRegion: HTMLDivElement;
  readonly mountId: string;
  readonly overlayRoot: HTMLDivElement;
  readonly styleElement: HTMLStyleElement;
}

export const getVuePresentationCoordinatorSnapshot = getVueElementPresentationCoordinatorSnapshot;

export interface VueWorkspaceFocusState {
  componentId: string | undefined;
}

export interface VueWorkspaceStagedPresentation {
  readonly identity: PresentationSurfaceIdentity;
  readonly store: AtomicVueElementRendererStore<VueHostPresentation>;
  readonly target: PresentationTarget;
  readonly wrapper: HTMLDivElement;
}

export interface VueWorkspaceCommittedPresentation extends VueWorkspaceStagedPresentation {
  readonly previous: VueWorkspaceCommittedPresentation | undefined;
}

function setWorkspaceWrapperInteractive(wrapper: HTMLElement, enabled: boolean): void {
  wrapper.inert = !enabled;
  wrapper.hidden = !enabled;
  wrapper.setAttribute('aria-hidden', String(!enabled));
  wrapper.dataset['a2uiPresentationState'] = enabled ? 'interactive' : 'inactive';
}

export class VueWorkspacePresentationHost implements PresentationHost<
  WireCheckpoint,
  VueWorkspaceStagedPresentation,
  VueWorkspaceCommittedPresentation
> {
  readonly #actionListener: VueElementActionListener;
  readonly #focusState: VueWorkspaceFocusState;
  readonly #profile: VueHostPresentationProfile;
  readonly #target: PresentationTarget;
  #current: VueWorkspaceCommittedPresentation | undefined;
  #root: HTMLElement | undefined;
  #summary: HTMLDivElement | undefined;

  constructor(input: {
    readonly actionListener: VueElementActionListener;
    readonly focusState: VueWorkspaceFocusState;
    readonly profile: VueHostPresentationProfile;
    readonly root?: HTMLElement;
    readonly target: PresentationTarget;
  }) {
    this.#actionListener = input.actionListener;
    this.#focusState = input.focusState;
    this.#profile = input.profile;
    this.#target = input.target;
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
    const summary = root.ownerDocument.createElement('div');
    summary.dataset['a2uiPresentationSummary'] = this.#target;
    summary.dataset['a2uiPresentationState'] = 'summary';
    summary.hidden = true;
    summary.inert = true;
    summary.setAttribute('aria-live', 'polite');
    summary.setAttribute('role', 'status');
    summary.textContent =
      this.#profile.resolved.locale === 'zh-CN'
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

  async stage(view: StagedSurfaceView<WireCheckpoint>): Promise<VueWorkspaceStagedPresentation> {
    if (view.target !== this.#target) throw new Error('presentation target mismatch');
    const root = this.#root;
    if (root === undefined) throw new Error(`${this.#target} presentation root is not attached`);
    const wrapper = root.ownerDocument.createElement('div');
    wrapper.dataset['a2uiPresentationTarget'] = this.#target;
    wrapper.dataset['a2uiCheckpointDigest'] = view.identity.checkpointPayloadDigest;
    setWorkspaceWrapperInteractive(wrapper, false);
    root.append(wrapper);
    const store = new AtomicVueElementRendererStore(
      createVueHostPresentationAdapter(wrapper, this.#profile),
      this.#actionListener,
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
    staged: VueWorkspaceStagedPresentation,
    expectedActive: VueWorkspaceCommittedPresentation | undefined,
  ): Promise<VueWorkspaceCommittedPresentation> {
    if (this.#current !== expectedActive) {
      return Promise.reject(new Error(`${this.#target} presentation host CAS failed`));
    }
    const committed = { ...staged, previous: expectedActive };
    this.#current = committed;
    return Promise.resolve(committed);
  }

  setInteractive(handle: VueWorkspaceCommittedPresentation, enabled: boolean): void {
    if (enabled && this.#current !== handle) {
      throw new Error(`cannot activate a stale ${this.#target} presentation`);
    }
    if (!enabled && handle.wrapper.contains(handle.wrapper.ownerDocument.activeElement)) {
      this.#focusState.componentId = (
        handle.wrapper.ownerDocument.activeElement as HTMLElement | null
      )?.closest<HTMLElement>('[data-a2ui-component-id]')?.dataset['a2uiComponentId'];
    }
    setWorkspaceWrapperInteractive(handle.wrapper, enabled);
    if (this.#summary !== undefined) this.#summary.hidden = enabled;
    if (enabled && this.#focusState.componentId !== undefined) {
      const focusId = this.#focusState.componentId;
      const next = [
        ...handle.wrapper.querySelectorAll<HTMLElement>('[data-a2ui-component-id]'),
      ].find((candidate) => candidate.dataset['a2uiComponentId'] === focusId);
      next?.focus();
    }
  }

  async discard(staged: VueWorkspaceStagedPresentation): Promise<void> {
    await staged.store.dispose();
    staged.wrapper.remove();
  }

  async unmount(handle: VueWorkspaceCommittedPresentation): Promise<void> {
    setWorkspaceWrapperInteractive(handle.wrapper, false);
    await handle.store.dispose();
    handle.wrapper.remove();
    if (this.#current === handle) this.#current = undefined;
  }
}

function prefersReducedMotion(document: Document): boolean {
  return document.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

function setState(
  container: HTMLElement,
  state: 'committed' | 'retired' | 'staging',
  root: HTMLElement,
): void {
  const inactive = state !== 'committed';
  container.inert = inactive;
  container.setAttribute('aria-hidden', String(inactive));
  container.dataset['a2uiState'] = state;
  if (inactive) {
    container.style.blockSize = `${Math.max(root.clientHeight, 1)}px`;
    container.style.inlineSize = `${Math.max(root.clientWidth, 1)}px`;
    container.style.insetBlockStart = '0';
    container.style.insetInlineStart = '-100000px';
    container.style.pointerEvents = 'none';
    container.style.position = 'absolute';
    container.style.visibility = 'hidden';
    return;
  }
  container.style.removeProperty('block-size');
  container.style.removeProperty('inline-size');
  container.style.removeProperty('inset-block-start');
  container.style.removeProperty('inset-inline-start');
  container.style.removeProperty('pointer-events');
  container.style.position = 'relative';
  container.style.removeProperty('visibility');
}

function focusedComponentId(container: HTMLElement | undefined): string | undefined {
  if (container?.contains(container.ownerDocument.activeElement) !== true) {
    return undefined;
  }
  return (container.ownerDocument.activeElement as HTMLElement | null)?.closest<HTMLElement>(
    '[data-a2ui-component-id]',
  )?.dataset['a2uiComponentId'];
}

function focusComponent(container: HTMLElement, componentId: string | undefined): void {
  if (componentId === undefined) return;
  for (const element of container.querySelectorAll<HTMLElement>('[data-a2ui-component-id]')) {
    if (element.dataset['a2uiComponentId'] === componentId) {
      element.focus();
      return;
    }
  }
}

export function createVueHostPresentationAdapter(
  root: HTMLElement,
  profile: VueHostPresentationProfile,
): VuePresentationAdapter<VueHostPresentation> {
  const initialFocus = root.ownerDocument.activeElement as HTMLElement | null;
  const handles = new Set<VueHostPresentation>();
  let active: VueHostPresentation | undefined;
  let lease: VueElementPresentationLease | undefined;

  function currentLease(): VueElementPresentationLease {
    lease ??= acquireVueElementPresentationLease(root.ownerDocument);
    return lease;
  }

  function releaseWhenIdle(): void {
    if (handles.size !== 0 || active !== undefined) return;
    lease?.release();
    lease = undefined;
  }

  return {
    stage(candidate) {
      const current = currentLease();
      const container = root.ownerDocument.createElement('div');
      const contentRoot = root.ownerDocument.createElement('div');
      const overlayRoot = root.ownerDocument.createElement('div');
      const liveRegion = root.ownerDocument.createElement('div');
      const styleElement = root.ownerDocument.createElement('style');
      const reducedMotion = prefersReducedMotion(root.ownerDocument);
      container.dataset['a2uiPresentationRoot'] = current.mountId;
      container.dataset['a2uiReducedMotion'] = reducedMotion ? 'reduce' : 'no-preference';
      container.dataset['a2uiSurfaceId'] = candidate.surface.id;
      contentRoot.dataset['a2uiContentRoot'] = candidate.surface.id;
      overlayRoot.dataset['a2uiOverlayRoot'] = candidate.surface.id;
      overlayRoot.style.position = 'relative';
      overlayRoot.style.zIndex = String(current.zIndex);
      liveRegion.setAttribute('aria-atomic', 'true');
      liveRegion.setAttribute('aria-live', 'polite');
      liveRegion.dataset['a2uiLiveRegion'] = candidate.surface.id;
      Object.assign(liveRegion.style, {
        blockSize: '1px',
        clipPath: 'inset(50%)',
        inlineSize: '1px',
        overflow: 'hidden',
        position: 'absolute',
        whiteSpace: 'nowrap',
      });
      styleElement.dataset['a2uiPresentationStyle'] = current.mountId;
      const semanticPresentation: VueElementSemanticPresentation = {
        colorScheme: profile.resolved.colorScheme,
        density: profile.resolved.density,
        direction: profile.localization.payload.direction,
        locale: profile.resolved.locale,
        localeFallbackChain:
          profile.localization.payload.fallbackChains[profile.resolved.locale]?.join(',') ??
          profile.resolved.locale,
        overlayRoot,
        reducedMotion,
        timeZone: profile.resolved.timeZone,
        tokens: profile.theme.payload.tokens,
        zIndex: current.zIndex,
      };
      styleElement.textContent = applyVueElementSemanticPresentation(
        container,
        current.mountId,
        semanticPresentation,
      );
      container.append(styleElement, contentRoot, overlayRoot, liveRegion);
      setState(container, 'staging', root);
      root.append(container);
      const app = createApp(
        createVueElementPresentationRoot(candidate.component, semanticPresentation),
      );
      try {
        app.mount(contentRoot);
      } catch (error) {
        app.unmount();
        container.remove();
        releaseWhenIdle();
        throw error;
      }
      const staged: VueHostPresentation = {
        app,
        candidate,
        container,
        contentRoot,
        host: container,
        id: candidate.checkpoint.checkpointDigest,
        liveRegion,
        mountId: current.mountId,
        overlayRoot,
        styleElement,
      };
      handles.add(staged);
      return staged;
    },
    swap(staged, previous) {
      if (!handles.has(staged)) throw new Error('staged presentation handle is not owned');
      const focusId = focusedComponentId(previous?.container);
      if (previous !== undefined) setState(previous.container, 'retired', root);
      try {
        setState(staged.container, 'committed', root);
        staged.liveRegion.textContent =
          profile.resolved.locale === 'zh-CN' ? '内容已更新' : 'Content updated';
        active = staged;
        focusComponent(staged.container, focusId);
      } catch (error) {
        setState(staged.container, 'staging', root);
        if (previous !== undefined) setState(previous.container, 'committed', root);
        active = previous;
        throw error;
      }
    },
    discard(staged) {
      if (!handles.has(staged)) return;
      const wasActive = active === staged;
      const shouldReturnFocus =
        wasActive && staged.container.contains(root.ownerDocument.activeElement);
      if (wasActive) active = undefined;
      try {
        staged.app.unmount();
      } finally {
        staged.container.remove();
        handles.delete(staged);
        releaseWhenIdle();
        if (shouldReturnFocus && initialFocus?.isConnected === true) initialFocus.focus();
      }
    },
  };
}
