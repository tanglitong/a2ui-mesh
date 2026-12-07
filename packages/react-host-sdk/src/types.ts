import type {
  ArtifactIdentity,
  HostAuthCredential,
  HostEnvironment,
  HostGatewayActionResult,
  HostGatewayConversation,
  HostConversationGatewayPort,
  HostGatewayOpenRequest,
  HostGatewayPort,
  HostLocale,
  HostResolvedPresentation,
} from '@a2ui-mesh/contracts';
import type { PresentationPlacementStore } from '@a2ui-mesh/presentation-host';
import type { RendererCandidateBuilder } from '@a2ui-mesh/react-antd';

export type ReactHostEnvironment = HostEnvironment;
export type ReactHostLocale = HostLocale;

export interface ReactHostThemeContract extends ArtifactIdentity {
  readonly payload: {
    readonly colorSchemes: readonly ('dark' | 'light')[];
    readonly densities: readonly ('comfortable' | 'compact')[];
    readonly profileId: string;
    readonly tokens: {
      readonly accent: string;
      readonly borderRadius: number;
      readonly danger: string;
      readonly surface: string;
      readonly text: string;
    };
  };
}

export interface ReactHostLocalizationContract extends ArtifactIdentity {
  readonly payload: {
    readonly allowedTimeZones: readonly string[];
    readonly defaultLocale: ReactHostLocale;
    readonly fallbackChains: Readonly<Record<ReactHostLocale, readonly ReactHostLocale[]>>;
    readonly profileId: string;
    readonly supportedLocales: readonly ReactHostLocale[];
  };
}

export type ReactHostResolvedPresentation = HostResolvedPresentation;
export type ReactHostAuthCredential = HostAuthCredential;

export interface ReactHostAuthProvider {
  getCredential(input: {
    readonly entrypointId: string;
    readonly gatewayUrl: string;
  }): Promise<ReactHostAuthCredential>;
}

export interface ReactHostFallbackProvider {
  open(input: {
    readonly entrypointId: string;
    readonly reasonCode: string;
    readonly registeredRouteId: string;
    readonly root: HTMLElement;
  }): void | Promise<void>;
}

export interface ReactHostOpenRequest {
  readonly entrypointId: string;
  readonly existingThreadId?: string;
  readonly locale?: ReactHostLocale;
  readonly themeProfileId?: string;
  readonly timeZone?: string;
  readonly workspaceRoot?: HTMLElement;
}
export type ReactHostGatewayOpenRequest = HostGatewayOpenRequest;
export type ReactHostGatewayConversation = HostGatewayConversation;
export type ReactHostGatewayActionResult = HostGatewayActionResult;
export type ReactHostGatewayPort = HostGatewayPort;
export type ReactHostConversationGatewayPort = HostConversationGatewayPort;

export interface ReactHostSdkConfig {
  readonly authProvider: ReactHostAuthProvider;
  readonly clientInstanceId: string;
  readonly enabledScenarios: readonly string[];
  readonly environment: ReactHostEnvironment;
  readonly fallback: {
    readonly provider: ReactHostFallbackProvider;
    readonly registeredRouteId: string;
  };
  readonly gateway: ReactHostGatewayPort;
  readonly gatewayUrl: string;
  readonly localizationProfiles: readonly ReactHostLocalizationContract[];
  readonly locale: ReactHostLocale;
  readonly origin: string;
  readonly presentationPlacementStore?: PresentationPlacementStore;
  readonly projectId: string;
  /** Selects an immutable host-installed Catalog runtime; omitted means the Mesh base Catalog. */
  readonly rendererCandidateBuilder?: RendererCandidateBuilder;
  readonly themeProfileId: string;
  readonly themeProfiles: readonly ReactHostThemeContract[];
  readonly timeZone: string;
}
