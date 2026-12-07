import { createElement } from 'react';
import { flushSync } from 'react-dom';
import { createRoot, type Root } from 'react-dom/client';
import { ConfigProvider, theme } from 'antd';

import type { RendererCandidate } from './runtime.js';
import type { PresentationAdapter, StagedPresentation } from './store.js';

export interface DomPresentation extends StagedPresentation {
  container: HTMLDivElement;
  contentRoot: HTMLDivElement;
  overlayRoot: HTMLDivElement;
  root: Root;
}

export interface ReactAntdSemanticTheme {
  readonly colorScheme: 'dark' | 'light';
  readonly density: 'comfortable' | 'compact';
  readonly locale: 'en-US' | 'zh-CN';
  readonly tokens: {
    readonly accent: string;
    readonly danger: string;
    readonly surface: string;
    readonly text: string;
    readonly borderRadius: number;
  };
}

function validateTheme(profile: ReactAntdSemanticTheme): void {
  const colors = [
    profile.tokens.accent,
    profile.tokens.danger,
    profile.tokens.surface,
    profile.tokens.text,
  ];
  if (colors.some((value) => !/^#[0-9a-f]{6}$/iu.test(value))) {
    throw new Error('semantic theme colors must use canonical six-digit hex values');
  }
  if (!Number.isInteger(profile.tokens.borderRadius) || profile.tokens.borderRadius < 0) {
    throw new Error('semantic theme border radius is invalid');
  }
}

/**
 * AntD uses the cssVar key as a literal CSS class name. Surface identities are protocol values and
 * commonly contain `:`; passing them through creates selectors such as `.a2ui-surface:uuid`, where
 * the suffix is parsed as a pseudo-class and none of the theme variables apply. Encoding the UTF-8
 * bytes keeps the scope collision-free while producing a valid, auditable CSS identifier.
 */
function cssVariableScopeKey(surfaceId: string): string {
  const encoded = [...new TextEncoder().encode(surfaceId)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
  return `a2ui-surface-${encoded}`;
}

function setInactive(container: HTMLElement, inactive: boolean): void {
  container.inert = inactive;
  container.hidden = inactive;
  container.setAttribute('aria-hidden', String(inactive));
  container.dataset['a2uiState'] = inactive ? 'staging' : 'committed';
}

export function createDomPresentationAdapter(
  host: HTMLElement,
  semanticTheme?: ReactAntdSemanticTheme,
): PresentationAdapter<DomPresentation> {
  if (semanticTheme !== undefined) validateTheme(semanticTheme);
  return {
    stage(candidate: RendererCandidate): DomPresentation {
      const container = document.createElement('div');
      const contentRoot = document.createElement('div');
      const overlayRoot = document.createElement('div');
      const themeScopeKey = cssVariableScopeKey(candidate.surface.id);
      if (semanticTheme !== undefined) {
        container.lang = semanticTheme.locale;
        container.style.color = semanticTheme.tokens.text;
        container.dataset['a2uiColorScheme'] = semanticTheme.colorScheme;
        container.dataset['a2uiDensity'] = semanticTheme.density;
        container.dataset['a2uiAntdThemeScope'] = themeScopeKey;
      }
      container.dataset['a2uiSurfaceId'] = candidate.surface.id;
      // Runtime-only audit markers make the installed renderer implementation observable without
      // exposing AntD names or props to the portable A2UI contract or the model prompt.
      container.dataset['a2uiRenderer'] = 'react-antd';
      container.dataset['a2uiComponentLibrary'] = 'antd';
      contentRoot.dataset['a2uiContentRoot'] = candidate.surface.id;
      overlayRoot.dataset['a2uiOverlayRoot'] = candidate.surface.id;
      container.append(contentRoot, overlayRoot);
      setInactive(container, true);
      host.append(container);
      const root = createRoot(contentRoot);
      try {
        flushSync(() => {
          root.render(
            createElement(
              ConfigProvider,
              {
                getPopupContainer: () => overlayRoot,
                ...(semanticTheme === undefined
                  ? {}
                  : {
                      theme: {
                        algorithm: [
                          semanticTheme.colorScheme === 'dark'
                            ? theme.darkAlgorithm
                            : theme.defaultAlgorithm,
                          ...(semanticTheme.density === 'compact' ? [theme.compactAlgorithm] : []),
                        ],
                        cssVar: { key: themeScopeKey },
                        token: {
                          borderRadius: semanticTheme.tokens.borderRadius,
                          colorBgContainer: semanticTheme.tokens.surface,
                          colorError: semanticTheme.tokens.danger,
                          colorPrimary: semanticTheme.tokens.accent,
                          colorText: semanticTheme.tokens.text,
                        },
                      },
                    }),
                wave: { disabled: true },
              },
              candidate.element,
            ),
          );
        });
      } catch (error) {
        root.unmount();
        container.remove();
        throw error;
      }
      return {
        id: candidate.checkpoint.checkpointDigest,
        container,
        contentRoot,
        overlayRoot,
        root,
      };
    },
    swap(staged, previous): void {
      const activeElement = previous?.container.contains(document.activeElement)
        ? (document.activeElement as HTMLInputElement | HTMLTextAreaElement | null)
        : null;
      const focusComponent = activeElement?.closest<HTMLElement>('[data-a2ui-component-id]');
      const focusId = focusComponent?.dataset['a2uiComponentId'];
      const focusTag = activeElement?.tagName.toLowerCase();
      const focusType = activeElement?.getAttribute('type');
      const selection =
        activeElement !== null &&
        (activeElement instanceof HTMLInputElement || activeElement instanceof HTMLTextAreaElement)
          ? { end: activeElement.selectionEnd, start: activeElement.selectionStart }
          : undefined;
      if (previous !== undefined) setInactive(previous.container, true);
      try {
        setInactive(staged.container, false);
        const nextComponent =
          focusId === undefined
            ? undefined
            : [...staged.container.querySelectorAll<HTMLElement>('[data-a2ui-component-id]')].find(
                (element) => element.dataset['a2uiComponentId'] === focusId,
              );
        const nextFocus =
          nextComponent === undefined || focusTag === undefined
            ? nextComponent
            : (nextComponent.querySelector<HTMLElement>(
                `${focusTag}${focusType == null ? '' : `[type="${CSS.escape(focusType)}"]`}`,
              ) ?? nextComponent);
        nextFocus?.focus();
        if (
          selection?.start != null &&
          selection.end !== null &&
          (nextFocus instanceof HTMLInputElement || nextFocus instanceof HTMLTextAreaElement)
        ) {
          nextFocus.setSelectionRange(selection.start, selection.end);
        }
      } catch (error) {
        setInactive(staged.container, true);
        if (previous !== undefined) setInactive(previous.container, false);
        throw error;
      }
    },
    discard(staged): void {
      staged.root.unmount();
      staged.container.remove();
    },
  };
}
