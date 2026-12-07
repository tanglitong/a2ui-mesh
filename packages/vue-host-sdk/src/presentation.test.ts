// @vitest-environment jsdom

import type { WireCheckpoint } from '@a2ui-mesh/contracts';
import {
  VUE_ELEMENT_OVERLAY_ROOT_KEY,
  VUE_ELEMENT_PRESENTATION_KEY,
  VueRendererFormValidationStore,
  type VueElementRendererCandidate,
} from '@a2ui-mesh/vue-element';
import { Teleport, defineComponent, h, inject, nextTick, type Component } from 'vue';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  createVueHostPresentationAdapter,
  getVuePresentationCoordinatorSnapshot,
  type VueHostPresentationProfile,
} from './presentation.js';

function presentationProfile(
  overrides: Partial<VueHostPresentationProfile['resolved']> = {},
): VueHostPresentationProfile {
  return {
    localization: {
      payload: {
        allowedTimeZones: ['Asia/Shanghai', 'UTC'],
        defaultLocale: 'zh-CN',
        direction: 'ltr',
        fallbackChains: { 'en-US': ['en-US'], 'zh-CN': ['zh-CN', 'en-US'] },
        profileId: 'bilingual',
        supportedLocales: ['zh-CN', 'en-US'],
      },
      payloadDigest: 'a'.repeat(64),
      ref: 'urn:test:localization',
    },
    resolved: {
      colorScheme: 'dark',
      density: 'compact',
      locale: 'zh-CN',
      localizationProfilePayloadDigest: 'a'.repeat(64),
      themeProfilePayloadDigest: 'b'.repeat(64),
      timeZone: 'Asia/Shanghai',
      ...overrides,
    },
    theme: {
      payload: {
        colorSchemes: ['light', 'dark'],
        contrastPolicy: 'WCAG_2_2_AA',
        densities: ['comfortable', 'compact'],
        focusIndicatorPolicy: 'always_visible_for_keyboard',
        profileId: 'night',
        rawCssFromPlanAllowed: false,
        reducedMotionPolicy: 'honor_prefers_reduced_motion',
        tokens: {
          accent: '#409eff',
          borderRadius: 6,
          danger: '#f56c6c',
          focus: '#79bbff',
          surface: '#141414',
          text: '#ffffff',
        },
      },
      payloadDigest: 'b'.repeat(64),
      ref: 'urn:test:theme',
    },
  };
}

const Probe = defineComponent({
  name: 'PresentationProbe',
  setup() {
    const overlayRoot = inject(VUE_ELEMENT_OVERLAY_ROOT_KEY);
    const presentation = inject(VUE_ELEMENT_PRESENTATION_KEY);
    if (overlayRoot === undefined || presentation === undefined) {
      throw new Error('presentation injection is missing');
    }
    return () =>
      h('div', [
        h('button', { 'data-a2ui-component-id': 'focusable', type: 'button' }, presentation.locale),
        h(
          Teleport,
          { to: overlayRoot },
          h('div', { 'data-overlay-probe': presentation.zIndex }, 'Overlay'),
        ),
      ]);
  },
});

function candidate(revision: number, component: Component = Probe): VueElementRendererCandidate {
  const checkpoint = {
    catalogId: 'urn:test:catalog',
    checkpointDigest: String(revision).padStart(64, '0'),
    operations: [],
    surfaceEpoch: 1,
    surfaceId: 'surface-presentation',
    surfaceRevision: revision,
  } satisfies WireCheckpoint;
  return {
    checkpoint,
    component,
    formValidation: new VueRendererFormValidationStore(),
    processor: {} as VueElementRendererCandidate['processor'],
    sourceCheckpoint: checkpoint,
    surface: { id: checkpoint.surfaceId } as VueElementRendererCandidate['surface'],
  };
}

function root(): HTMLElement {
  const element = document.createElement('section');
  Object.defineProperties(element, {
    clientHeight: { configurable: true, value: 180 },
    clientWidth: { configurable: true, value: 320 },
  });
  document.body.append(element);
  return element;
}

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

describe('Vue/Element presentation lifecycle', () => {
  it('stages measurably, scopes Element presentation and commits Teleport without global effects', async () => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn(() => ({ matches: true })),
    });
    const trigger = document.createElement('button');
    trigger.textContent = 'Open';
    document.body.append(trigger);
    trigger.focus();
    const mountRoot = root();
    const bodyClass = document.body.className;
    const bodyStyle = document.body.getAttribute('style');
    const adapter = createVueHostPresentationAdapter(mountRoot, presentationProfile());

    const first = await adapter.stage(candidate(1));
    await nextTick();
    expect(first.container.hidden).toBe(false);
    expect(first.container.inert).toBe(true);
    expect(first.container.getAttribute('aria-hidden')).toBe('true');
    expect(first.container.dataset['a2uiState']).toBe('staging');
    expect(first.container.style.visibility).toBe('hidden');
    expect(first.container.style.inlineSize).toBe('320px');
    expect(first.overlayRoot.querySelector('[data-overlay-probe]')).not.toBeNull();
    expect(first.styleElement.textContent).toContain('0.001ms');
    expect(document.body.className).toBe(bodyClass);
    expect(document.body.getAttribute('style')).toBe(bodyStyle);

    await adapter.swap(first, undefined);
    expect(first.container.inert).toBe(false);
    expect(first.container.dataset['a2uiState']).toBe('committed');
    expect(first.container.lang).toBe('zh-CN');
    expect(first.container.dir).toBe('ltr');
    expect(first.container.dataset['a2uiColorScheme']).toBe('dark');
    expect(first.container.dataset['a2uiDensity']).toBe('compact');
    expect(first.container.dataset['a2uiLocaleFallback']).toBe('zh-CN,en-US');
    expect(first.container.dataset['a2uiTimeZone']).toBe('Asia/Shanghai');
    expect(first.container.style.getPropertyValue('--el-color-primary')).toBe('#409eff');
    expect(first.liveRegion.textContent).toBe('内容已更新');

    const focused = first.container.querySelector<HTMLButtonElement>(
      '[data-a2ui-component-id="focusable"]',
    );
    focused?.focus();
    expect(document.activeElement).toBe(focused);
    const second = await adapter.stage(candidate(2));
    await adapter.swap(second, first);
    expect(second.container.querySelector('[data-a2ui-component-id="focusable"]')).toBe(
      document.activeElement,
    );
    await adapter.discard(first);
    expect(getVuePresentationCoordinatorSnapshot(document).activeMounts).toBe(1);
    await adapter.discard(second);
    expect(document.activeElement).toBe(trigger);
    expect(getVuePresentationCoordinatorSnapshot(document).activeMounts).toBe(0);
    expect(mountRoot.childElementCount).toBe(0);
  });

  it('isolates same-document mounts and releases every scoped style and overlay on teardown', async () => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: vi.fn(() => ({ matches: false })),
    });
    const firstRoot = root();
    const secondRoot = root();
    const firstAdapter = createVueHostPresentationAdapter(firstRoot, presentationProfile());
    const secondAdapter = createVueHostPresentationAdapter(
      secondRoot,
      presentationProfile({ colorScheme: 'light', density: 'comfortable', locale: 'en-US' }),
    );
    const first = await firstAdapter.stage(candidate(1));
    const second = await secondAdapter.stage(candidate(1));
    await Promise.all([firstAdapter.swap(first, undefined), secondAdapter.swap(second, undefined)]);
    expect(first.mountId).not.toBe(second.mountId);
    expect(first.overlayRoot.style.zIndex).not.toBe(second.overlayRoot.style.zIndex);
    expect(first.styleElement.textContent).not.toContain('0.001ms');
    expect(second.liveRegion.textContent).toBe('Content updated');
    expect(getVuePresentationCoordinatorSnapshot(document).activeMounts).toBe(2);
    await firstAdapter.discard(first);
    expect(getVuePresentationCoordinatorSnapshot(document).activeMounts).toBe(1);
    await secondAdapter.discard(second);
    expect(getVuePresentationCoordinatorSnapshot(document).activeMounts).toBe(0);
    expect(document.querySelectorAll('[data-a2ui-overlay-root]').length).toBe(0);
    expect(document.querySelectorAll('[data-a2ui-presentation-style]').length).toBe(0);
  });

  it('survives repeated mount and disposal without coordinator or DOM leakage', async () => {
    const mountRoot = root();
    for (let revision = 1; revision <= 4; revision += 1) {
      const adapter = createVueHostPresentationAdapter(mountRoot, presentationProfile());
      const staged = await adapter.stage(candidate(revision));
      await adapter.swap(staged, undefined);
      await adapter.discard(staged);
      await adapter.discard(staged);
      expect(mountRoot.childElementCount).toBe(0);
      expect(getVuePresentationCoordinatorSnapshot(document).activeMounts).toBe(0);
    }
  });

  it('releases the coordinator when staging fails before a handle is committed', () => {
    const mountRoot = root();
    const adapter = createVueHostPresentationAdapter(mountRoot, presentationProfile());
    const Broken = defineComponent({
      name: 'BrokenPresentationProbe',
      setup() {
        throw new Error('BROKEN_PRESENTATION');
      },
    });
    expect(() => adapter.stage(candidate(1, Broken))).toThrow('BROKEN_PRESENTATION');
    expect(mountRoot.childElementCount).toBe(0);
    expect(getVuePresentationCoordinatorSnapshot(document).activeMounts).toBe(0);
  });
});
