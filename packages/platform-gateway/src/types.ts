import type {
  HostAuthCredential,
  HostGatewayActionResult,
  HostConversationGatewayPort,
  HostGatewayOpenRequest,
  HostGatewayPort,
  HostResolvedPresentation,
  ArtifactIdentity,
  JsonObject,
  WireCheckpoint,
} from '@a2ui-mesh/contracts';
import type {
  RegisteredEntrypointBinding,
  ScenarioPrincipal,
  TenantPartitionKey,
} from '@a2ui-mesh/scenario-runtime';

export interface PlatformGatewayAuthenticationRequest {
  readonly auth: HostAuthCredential;
  readonly gatewayUrl: string;
  readonly operation: 'action' | 'cancel' | 'close' | 'message' | 'open' | 'subscribe' | 'sync';
}

export interface PlatformGatewayAuthResolver {
  authenticate(input: PlatformGatewayAuthenticationRequest): Promise<ScenarioPrincipal>;
}

export interface PlatformScenarioOpenResult {
  readonly actionAuthority: JsonObject;
  readonly checkpoint: WireCheckpoint;
  readonly conversationId: string;
  readonly entrypointId: string;
  readonly registrationId: string;
  readonly threadId: string;
}

export interface PlatformScenarioOpenInput {
  readonly binding: RegisteredEntrypointBinding;
  readonly principal: ScenarioPrincipal;
  readonly request: HostGatewayOpenRequest;
}

export interface PlatformScenarioActionInput {
  readonly action: Parameters<HostGatewayPort['dispatchAction']>[0]['action'];
  readonly actionAuthority: JsonObject;
  readonly conversationId: string;
  readonly principal: ScenarioPrincipal;
}

export interface PlatformScenarioCloseInput {
  readonly conversationId: string;
  readonly principal: ScenarioPrincipal;
  readonly registrationId: string;
  readonly threadId: string;
}

export interface PlatformScenarioEndpoint {
  readonly registrationId: string;
  close?(input: PlatformScenarioCloseInput): Promise<void>;
  dispatch(input: PlatformScenarioActionInput): Promise<HostGatewayActionResult>;
  open(input: PlatformScenarioOpenInput): Promise<PlatformScenarioOpenResult>;
}

export interface PlatformGatewayRoute {
  readonly binding: RegisteredEntrypointBinding;
  readonly endpoint: PlatformScenarioEndpoint;
  readonly scenarioId: string;
}

export interface PlatformPresentationResolutionRequest {
  readonly binding: RegisteredEntrypointBinding;
  readonly principal: ScenarioPrincipal;
  readonly request: HostGatewayOpenRequest;
  readonly scenarioId: string;
}

export interface PlatformPresentationResolver {
  resolve(input: PlatformPresentationResolutionRequest): Promise<HostResolvedPresentation>;
}

export interface PlatformGatewayOptions {
  readonly auth: PlatformGatewayAuthResolver;
  readonly clock?: { readonly now: () => Date };
  readonly conversationResponder?: PlatformConversationResponder;
  readonly gatewayUrl: string;
  readonly presentation: PlatformPresentationResolver;
  readonly routes: readonly PlatformGatewayRoute[];
}

export interface PlatformConversationResponderInput {
  readonly content: string;
  readonly conversationId: string;
  readonly platformRunId: string;
  readonly principal: ScenarioPrincipal;
  readonly registrationId: string;
  readonly signal: AbortSignal;
  readonly threadId: string;
}

export interface PlatformConversationResponderResult {
  readonly assistantMessageId: string;
  readonly checkpoint?: WireCheckpoint;
  readonly publicationEvidence?: ArtifactIdentity;
  readonly text?: string;
}

export interface PlatformConversationResponder {
  respond(input: PlatformConversationResponderInput): Promise<PlatformConversationResponderResult>;
}

export type PlatformConversationGatewayPort = HostConversationGatewayPort;

export interface ClosePlatformConversationRequest {
  readonly auth: HostAuthCredential;
  readonly conversationId: string;
  readonly gatewayUrl: string;
}

export interface PlatformGatewayConversationSnapshot {
  readonly actionAuthorityDigest: string;
  readonly closed: boolean;
  readonly conversationId: string;
  readonly currentCheckpointDigest: string;
  readonly currentSurfaceId: string;
  readonly entrypointId: string;
  readonly partition: TenantPartitionKey;
  readonly registrationId: string;
  readonly scenarioId: string;
  readonly threadId: string;
  readonly userId: string;
}
