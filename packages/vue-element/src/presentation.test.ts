// @vitest-environment jsdom

import { createApp, defineComponent, h, inject, nextTick } from 'vue';
import { afterEach, describe, expect, it } from 'vitest';

import {
  VUE_ELEMENT_OVERLAY_ROOT_KEY,
  VUE_ELEMENT_PRESENTATION_KEY,
  acquireVueElementPresentationLease,
  applyVueElementSemanticPresentation,
  createVueElementPresentationRoot,
  getVueElementPresentationCoordinatorSnapshot,
  type VueElementSemanticPresentation,
} from './presentation.js';

const coordinatorKey = Symbol.for('a2ui-mesh-document-presentation-coordinator-v1');

function presentation(
  overrides: Partial<VueElementSemanticPresentation> = {},
): VueElementSemanticPresentation {
  const overlayRoot = document.createElement('div');
  return {
    colorScheme: 'dark',
    density: 'compact',
    direction: 'ltr',
    locale: 'zh-CN',
    localeFallbackChain: 'zh-CN,en-US',
    overlayRoot,
    reducedMotion: true,
    timeZone: 'Asia/Shanghai',
    tokens: {
      accent: '#409eff',
      borderRadius: 6,
      danger: '#f56c6c',
      focus: '#79bbff',
      surface: '#141414',
      text: '#ffffff',
    },
    zIndex: 2_100,
    ...overrides,
  };
}

afterEach(() => {
  document.body.replaceChildren();
});

describe('Vue Element presentation contract', () => {
  it('coordinates multiple mounts per document and releases them idempotently', () => {
    const isolatedDocument = document.implementation.createHTMLDocument('isolated');
    expect(getVueElementPresentationCoordinatorSnapshot(isolatedDocument)).toEqual({
      activeMounts: 0,
    });
    const first = acquireVueElementPresentationLease(isolatedDocument);
    const second = acquireVueElementPresentationLease(isolatedDocument);
    expect(first.mountId).not.toBe(second.mountId);
    expect(first.zIndex).toBeLessThan(second.zIndex);
    expect(getVueElementPresentationCoordinatorSnapshot(isolatedDocument).activeMounts).toBe(2);
    first.release();
    first.release();
    second.release();
    expect(getVueElementPresentationCoordinatorSnapshot(isolatedDocument).activeMounts).toBe(0);
  });

  it('fails closed when another bundle installs an incompatible coordinator ABI', () => {
    const existing: unknown = Reflect.get(globalThis, coordinatorKey);
    Reflect.set(globalThis, coordinatorKey, { abi: 'incompatible', documents: new WeakMap() });
    try {
      expect(() => acquireVueElementPresentationLease(document)).toThrow(
        'incompatible Document presentation coordinator is installed',
      );
    } finally {
      Reflect.set(globalThis, coordinatorKey, existing);
    }
  });

  it('applies scoped semantic tokens and reduced-motion CSS without touching body', () => {
    const container = document.createElement('div');
    const bodyState = document.body.getAttribute('style');
    const css = applyVueElementSemanticPresentation(container, 'mount-1', presentation());
    expect(container.lang).toBe('zh-CN');
    expect(container.dir).toBe('ltr');
    expect(container.classList.contains('dark')).toBe(true);
    expect(container.dataset['a2uiLocaleFallback']).toBe('zh-CN,en-US');
    expect(container.dataset['a2uiTimeZone']).toBe('Asia/Shanghai');
    expect(container.style.getPropertyValue('--el-color-primary')).toBe('#409eff');
    expect(container.style.getPropertyValue('--el-border-radius-base')).toBe('6px');
    expect(css).toContain('[data-a2ui-presentation-root="mount-1"]');
    expect(css).toContain('0.001ms');
    expect(document.body.getAttribute('style')).toBe(bodyState);

    const light = document.createElement('div');
    const lightCss = applyVueElementSemanticPresentation(
      light,
      'mount-2',
      presentation({ colorScheme: 'light', reducedMotion: false }),
    );
    expect(light.classList.contains('dark')).toBe(false);
    expect(lightCss).not.toContain('0.001ms');
  });

  it('provides the semantic presentation and scoped overlay root to components', async () => {
    const contentRoot = document.createElement('div');
    const overlayRoot = document.createElement('div');
    document.body.append(contentRoot, overlayRoot);
    const Probe = defineComponent({
      setup() {
        const injectedPresentation = inject(VUE_ELEMENT_PRESENTATION_KEY);
        const injectedOverlay = inject(VUE_ELEMENT_OVERLAY_ROOT_KEY);
        return () =>
          h('span', {
            'data-density': injectedPresentation?.density,
            'data-overlay-match': String(injectedOverlay === overlayRoot),
          });
      },
    });
    const app = createApp(
      createVueElementPresentationRoot(
        Probe,
        presentation({ density: 'comfortable', overlayRoot, reducedMotion: false }),
      ),
    );
    app.mount(contentRoot);
    await nextTick();
    const probe = contentRoot.querySelector('span');
    expect(probe?.dataset['density']).toBe('comfortable');
    expect(probe?.dataset['overlayMatch']).toBe('true');
    app.unmount();
  });
});
