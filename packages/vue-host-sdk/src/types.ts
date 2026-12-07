import type {
  ArtifactIdentity,
  HostAuthCredential,
  HostClientAction,
  HostEnvironment,
  HostGatewayActionResult,
  HostGatewayConversation,
  HostGatewayOpenRequest,
  HostGatewayPort,
  HostLocale,
  HostResolvedPresentation,
} from '@a2ui-mesh/contracts';
import type { PresentationPlacementStore } from '@a2ui-mesh/presentation-host';

export type VueHostEnvironment = HostEnvironment;
export type VueHostLocale = HostLocale;
export type VueHostClientAction = HostClientAction;

export interface VueHostThemeContract extends ArtifactIdentity {
  readonly payload: {
    readonly colorSchemes: readonly ('dark' | 'light')[];
    readonly contrastPolicy: 'WCAG_2_2_AA';
    readonly densities: readonly ('comfortable' | 'compact')[];
    readonly focusIndicatorPolicy: 'always_visible_for_keyboard';
    readonly profileId: string;
    readonly rawCssFromPlanAllowed: false;
    readonly reducedMotionPolicy: 'honor_prefers_reduced_motion';
    readonly tokens: {
      readonly accent: string;
      readonly borderRadius: number;
      readonly danger: string;
      readonly focus: string;
      readonly surface: string;
      readonly text: string;
    };
  };
}

export interface VueHostLocalizationContract extends ArtifactIdentity {
  readonly payload: {
    readonly allowedTimeZones: readonly string[];
    readonly direction: 'ltr';
    readonly defaultLocale: VueHostLocale;
    readonly fallbackChains: Readonly<Record<VueHostLocale, readonly VueHostLocale[]>>;
    readonly profileId: string;
    readonly supportedLocales: readonly VueHostLocale[];
  };
}

export type VueHostResolvedPresentation = HostResolvedPresentation;
export type VueHostAuthCredential = HostAuthCredential;

export interface VueHostAuthProvider {
  getCredential(input: {
    readonly entrypointId: string;
    readonly gatewayUrl: string;
  }): Promise<VueHostAuthCredential>;
}

export interface VueHostFallbackProvider {
  open(input: {
    readonly entrypointId: string;
    readonly reasonCode: string;
    readonly registeredRouteId: string;
    readonly root: HTMLElement;
  }): void | Promise<void>;
}

export interface VueHostOpenRequest {
  readonly entrypointId: string;
  readonly existingThreadId?: string;
  readonly locale?: VueHostLocale;
  readonly themeProfileId?: string;
  readonly timeZone?: string;
  readonly workspaceRoot?: HTMLElement;
}
export type VueHostGatewayOpenRequest = HostGatewayOpenRequest;
export type VueHostGatewayConversation = HostGatewayConversation;
export type VueHostGatewayActionResult = HostGatewayActionResult;
export type VueHostGatewayPort = HostGatewayPort;

export interface VueHostSdkConfig {
  readonly authProvider: VueHostAuthProvider;
  readonly clientInstanceId: string;
  readonly enabledScenarios: readonly string[];
  readonly environment: VueHostEnvironment;
  readonly fallback: {
    readonly provider: VueHostFallbackProvider;
    readonly registeredRouteId: string;
  };
  readonly gateway: VueHostGatewayPort;
  readonly gatewayUrl: string;
  readonly localizationProfiles: readonly VueHostLocalizationContract[];
  readonly locale: VueHostLocale;
  readonly origin: string;
  readonly presentationPlacementStore?: PresentationPlacementStore;
  readonly projectId: string;
  readonly themeProfileId: string;
  readonly themeProfiles: readonly VueHostThemeContract[];
  readonly timeZone: string;
}
