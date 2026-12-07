import { ElConfigProvider } from 'element-plus';
import en from 'element-plus/es/locale/lang/en';
import zhCn from 'element-plus/es/locale/lang/zh-cn';
import { defineComponent, h, provide, type Component, type InjectionKey } from 'vue';

export type VueElementPresentationLocale = 'en-US' | 'zh-CN';

export interface VueElementSemanticPresentation {
  readonly colorScheme: 'dark' | 'light';
  readonly density: 'comfortable' | 'compact';
  readonly direction: 'ltr';
  readonly locale: VueElementPresentationLocale;
  readonly localeFallbackChain: string;
  readonly overlayRoot: HTMLElement;
  readonly reducedMotion: boolean;
  readonly timeZone: string;
  readonly tokens: {
    readonly accent: string;
    readonly borderRadius: number;
    readonly danger: string;
    readonly focus: string;
    readonly surface: string;
    readonly text: string;
  };
  readonly zIndex: number;
}

export interface VueElementPresentationLease {
  readonly mountId: string;
  readonly zIndex: number;
  release(): void;
}

const COORDINATOR_ABI = 'a2ui-mesh-document-presentation-coordinator-v1';
const coordinatorRegistryKey = Symbol.for(COORDINATOR_ABI);

interface DocumentCoordinatorState {
  readonly activeMounts: Set<string>;
  nextMountSequence: number;
}

interface CoordinatorRegistry {
  readonly abi: typeof COORDINATOR_ABI;
  readonly documents: WeakMap<Document, DocumentCoordinatorState>;
}

function coordinatorRegistry(): CoordinatorRegistry {
  const existing = Reflect.get(globalThis, coordinatorRegistryKey) as unknown;
  if (existing !== undefined) {
    if (
      typeof existing !== 'object' ||
      existing === null ||
      Reflect.get(existing, 'abi') !== COORDINATOR_ABI ||
      !(Reflect.get(existing, 'documents') instanceof WeakMap)
    ) {
      throw new Error('incompatible Document presentation coordinator is installed');
    }
    return existing as CoordinatorRegistry;
  }
  const created: CoordinatorRegistry = {
    abi: COORDINATOR_ABI,
    documents: new WeakMap<Document, DocumentCoordinatorState>(),
  };
  Reflect.set(globalThis, coordinatorRegistryKey, created);
  return created;
}

export function acquireVueElementPresentationLease(
  document: Document,
): VueElementPresentationLease {
  const registry = coordinatorRegistry();
  let state = registry.documents.get(document);
  if (state === undefined) {
    state = { activeMounts: new Set<string>(), nextMountSequence: 0 };
    registry.documents.set(document, state);
  }
  const sequence = ++state.nextMountSequence;
  const mountId = `a2ui-vue-${sequence}`;
  const zIndex = 2_000 + sequence * 100;
  state.activeMounts.add(mountId);
  let released = false;
  return {
    mountId,
    zIndex,
    release() {
      if (released) return;
      released = true;
      state?.activeMounts.delete(mountId);
    },
  };
}

export function getVueElementPresentationCoordinatorSnapshot(document: Document): {
  readonly activeMounts: number;
} {
  const registry = coordinatorRegistry();
  return { activeMounts: registry.documents.get(document)?.activeMounts.size ?? 0 };
}

export function applyVueElementSemanticPresentation(
  container: HTMLElement,
  mountId: string,
  presentation: VueElementSemanticPresentation,
): string {
  const { tokens } = presentation;
  container.lang = presentation.locale;
  container.dir = presentation.direction;
  container.classList.toggle('dark', presentation.colorScheme === 'dark');
  container.dataset['a2uiColorScheme'] = presentation.colorScheme;
  container.dataset['a2uiDensity'] = presentation.density;
  container.dataset['a2uiLocale'] = presentation.locale;
  container.dataset['a2uiLocaleFallback'] = presentation.localeFallbackChain;
  container.dataset['a2uiTimeZone'] = presentation.timeZone;
  container.style.setProperty('--a2ui-accent', tokens.accent);
  container.style.setProperty('--a2ui-danger', tokens.danger);
  container.style.setProperty('--a2ui-focus', tokens.focus);
  container.style.setProperty('--a2ui-surface', tokens.surface);
  container.style.setProperty('--a2ui-text', tokens.text);
  container.style.setProperty('--el-bg-color', tokens.surface);
  container.style.setProperty('--el-border-radius-base', `${tokens.borderRadius}px`);
  container.style.setProperty('--el-color-danger', tokens.danger);
  container.style.setProperty('--el-color-primary', tokens.accent);
  container.style.setProperty('--el-text-color-primary', tokens.text);
  container.style.setProperty('--el-z-index-top', String(presentation.zIndex));
  const root = `[data-a2ui-presentation-root="${mountId}"]`;
  return [
    `${root}{background:var(--a2ui-surface);color:var(--a2ui-text);}`,
    `${root} :focus-visible{outline:2px solid var(--a2ui-focus);outline-offset:2px;}`,
    ...(presentation.reducedMotion
      ? [
          `${root},${root} *,${root} *::before,${root} *::after{animation-duration:0.001ms!important;animation-iteration-count:1!important;scroll-behavior:auto!important;transition-duration:0.001ms!important;}`,
        ]
      : []),
  ].join('\n');
}

export const VUE_ELEMENT_OVERLAY_ROOT_KEY = Symbol.for(
  'a2ui-mesh.vue-element.overlay-root.v1',
) as InjectionKey<HTMLElement>;

export const VUE_ELEMENT_PRESENTATION_KEY = Symbol.for(
  'a2ui-mesh.vue-element.presentation.v1',
) as InjectionKey<VueElementSemanticPresentation>;

const elementLocales = {
  'en-US': en,
  'zh-CN': zhCn,
} as const;

export function createVueElementPresentationRoot(
  surface: Component,
  presentation: VueElementSemanticPresentation,
): Component {
  return defineComponent({
    name: 'A2uiMeshVueElementPresentationRoot',
    setup() {
      provide(VUE_ELEMENT_OVERLAY_ROOT_KEY, presentation.overlayRoot);
      provide(VUE_ELEMENT_PRESENTATION_KEY, presentation);
      return () =>
        h(
          ElConfigProvider as Component,
          {
            locale: elementLocales[presentation.locale],
            namespace: 'el',
            size: presentation.density === 'compact' ? 'small' : 'default',
            zIndex: presentation.zIndex,
          },
          () => h(surface),
        );
    },
  });
}
