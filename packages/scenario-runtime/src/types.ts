import type { ArtifactIdentity, JsonObject } from '@a2ui-mesh/contracts';

export interface TenantPartitionKey extends JsonObject {
  readonly environment: 'development' | 'production' | 'test';
  readonly organizationId: string;
  readonly projectId: string;
  readonly tenantId: string;
}

export interface ScenarioPrincipal {
  readonly authEpoch: number;
  readonly authSessionId: string;
  readonly clientInstanceId: string;
  readonly partition: TenantPartitionKey;
  readonly userId: string;
}

export interface EntrypointBindingDefinition {
  readonly agentId: string;
  readonly allowedOrigins: readonly string[];
  readonly entryMode: 'contextual' | 'explicit_menu' | 'global';
  readonly entrypointId: string;
  readonly partition: TenantPartitionKey;
  readonly registrationId: string;
  readonly status: 'active' | 'blocked' | 'draining';
  readonly threadPolicy: 'new_isolated_scope' | 'resume_same_registration_only';
}

export interface RegisteredEntrypointBinding extends ArtifactIdentity {
  readonly payload: EntrypointBindingDefinition;
}

export type ScenarioActionEffect = 'COMMAND' | 'CONVERSATIONAL' | 'READ' | 'TRANSITION';
export type ScenarioExecutionBoundary = 'STANDARD' | 'TRUSTED_HOST';

export interface ScenarioActionDefinition {
  readonly actionId: string;
  readonly actionVersion: string;
  readonly contextSchema: ArtifactIdentity;
  readonly effect: ScenarioActionEffect;
  readonly executionBoundary: ScenarioExecutionBoundary;
  readonly sourceStates: readonly string[];
  readonly targetState?: string;
  readonly toolId?: string;
  readonly trustedCapabilityId?: string;
}

export interface ScenarioStateDefinition {
  readonly actionIds: readonly string[];
  readonly stateId: string;
  readonly terminal: boolean;
}

export type ScenarioSystemEventSourceKind =
  | 'command_result'
  | 'domain_event'
  | 'presentation_host_receipt'
  | 'read_result'
  | 'trusted_host_receipt';

export interface ScenarioSystemEventDefinition {
  readonly commandStatus: ScenarioSessionRecord['commandStatus'];
  readonly eventId: string;
  readonly eventVersion: string;
  readonly evidenceSchema: ArtifactIdentity;
  readonly sourceKinds: readonly ScenarioSystemEventSourceKind[];
  readonly sourceStates: readonly string[];
  readonly targetState: string;
}

export interface ScenarioRegistrationDefinition {
  readonly actions: readonly ScenarioActionDefinition[];
  readonly agentId: string;
  readonly allowedEntrypointBindingPayloadDigests: readonly string[];
  readonly initialState: string;
  readonly partition: TenantPartitionKey;
  readonly registrationId: string;
  readonly release: ArtifactIdentity;
  readonly sessionTtlMs: number;
  readonly states: readonly ScenarioStateDefinition[];
  readonly systemEvents: readonly ScenarioSystemEventDefinition[];
}

export interface RegisteredScenarioDefinition extends ArtifactIdentity {
  readonly payload: ScenarioRegistrationDefinition;
}

export interface ConversationScopePayload extends JsonObject {
  readonly agentId: string;
  readonly partition: TenantPartitionKey;
  readonly registrationId: string;
  readonly threadId: string;
  readonly userId: string;
}

export interface ConversationScopeRecord extends ArtifactIdentity {
  readonly createdAt: string;
  readonly payload: ConversationScopePayload;
  readonly scenarioSessionId: string;
}

export interface BusinessReference {
  readonly expectedVersion?: string;
  readonly id: string;
  readonly type: string;
}

export interface ScenarioSessionRecord {
  readonly activeSurfaceId?: string | undefined;
  readonly agentId: string;
  readonly businessRefs: readonly BusinessReference[];
  readonly commandStatus: 'idle' | 'pending' | 'reconciling';
  readonly conversationScopePayloadDigest: string;
  readonly expiresAt: string;
  readonly orchestrationState: string;
  readonly ownerUserId: string;
  readonly partition: TenantPartitionKey;
  readonly registrationId: string;
  readonly release: ArtifactIdentity;
  readonly runLaneId: string;
  readonly scenarioSessionId: string;
  readonly sessionQuotaLeaseId: string;
  readonly stateVersion: number;
  readonly threadId: string;
}

export interface SurfaceInteractionLeaseRecord {
  readonly authEpoch: number;
  readonly authSessionId: string;
  readonly clientInstanceId: string;
  readonly expiresAt: string;
  readonly leaseEpoch: number;
  readonly leaseId: string;
  readonly partition: TenantPartitionKey;
  readonly scenarioSessionId: string;
  readonly status: 'active' | 'released' | 'revoked';
  readonly surfaceId: string;
  readonly threadId: string;
}

export interface AuthoritativeSurfaceRecord {
  readonly allowedActionsByComponent: Readonly<Record<string, readonly string[]>>;
  readonly canonicalSnapshotDigest: string;
  readonly checkpoint: ArtifactIdentity;
  readonly createdAt: string;
  readonly expiresAt: string;
  readonly orchestrationState: string;
  readonly partition: TenantPartitionKey;
  readonly registrationId: string;
  readonly revision: number;
  readonly scenarioSessionId: string;
  readonly stateVersion: number;
  readonly status: 'active' | 'closed' | 'frozen';
  readonly surfaceEpoch: number;
  readonly surfaceId: string;
  readonly threadId: string;
  readonly writerLeaseId: string;
}

export interface OpenConversationRequest {
  readonly entrypointId: string;
  readonly existingThreadId?: string;
  readonly origin: string;
  readonly principal: ScenarioPrincipal;
}

export interface OpenConversationResult {
  readonly conversation: ConversationScopeRecord;
  readonly created: boolean;
  readonly registration: RegisteredScenarioDefinition;
  readonly session: ScenarioSessionRecord;
}

export interface PublishSurfaceRequest {
  readonly allowedActionsByComponent: Readonly<Record<string, readonly string[]>>;
  readonly canonicalSnapshotDigest: string;
  readonly checkpoint: ArtifactIdentity;
  readonly conversationScopePayloadDigest: string;
  readonly expectedStateVersion: number;
  readonly principal: ScenarioPrincipal;
  readonly scenarioSessionId: string;
  readonly surfaceTtlMs: number;
}

export interface PublishedSurface {
  readonly lease: SurfaceInteractionLeaseRecord;
  readonly surface: AuthoritativeSurfaceRecord;
}

export interface RecoverConversationRequest {
  readonly principal: ScenarioPrincipal;
  readonly threadId: string;
}

export interface RecoveredConversation extends OpenConversationResult {
  readonly activeSurface?: AuthoritativeSurfaceRecord | undefined;
  readonly interaction: 'read_only' | 'writer';
}

export interface StandardScenarioAction {
  readonly context: unknown;
  readonly name: string;
  readonly sourceComponentId: string;
  readonly surfaceId: string;
  readonly timestamp: string;
}

export interface ScenarioClientActionMeta {
  readonly authEpoch: number;
  readonly canonicalSnapshotDigest: string;
  readonly clientActionNonce: string;
  readonly interactionLeaseEpoch: number;
  readonly interactionLeaseId: string;
  readonly surfaceEpoch: number;
  readonly surfaceRevision: number;
}

export interface GuardScenarioActionRequest {
  readonly clientMeta: ScenarioClientActionMeta;
  readonly conversationScopePayloadDigest: string;
  readonly principal: ScenarioPrincipal;
  readonly registrationId: string;
  readonly scenarioSessionId: string;
  readonly standardAction: StandardScenarioAction;
}

export interface PreparedScenarioAction {
  readonly action: ScenarioActionDefinition;
  readonly clientActionNonce: string;
  readonly conversationScopePayloadDigest: string;
  readonly context: JsonObject;
  readonly inputDigest: string;
  readonly logicalOperationKey: string;
  readonly normalizedActionTarget: ArtifactIdentity;
  readonly principal: ScenarioPrincipal;
  readonly session: ScenarioSessionRecord;
  readonly surface: AuthoritativeSurfaceRecord;
}

export interface ScenarioRuntimeOptions {
  readonly clock: ScenarioClock;
  readonly contextValidator: ScenarioActionContextValidator;
  readonly idGenerator: ScenarioIdGenerator;
  readonly store: ScenarioStore;
}

export interface ScenarioActionResult {
  readonly actionId: string;
  readonly effect: ScenarioActionEffect;
  readonly logicalOperationKey: string;
  readonly session: ScenarioSessionRecord;
  readonly status: 'committed' | 'duplicate';
  readonly surface: AuthoritativeSurfaceRecord;
}

export interface CommitSystemObservationRequest {
  readonly eventId: string;
  readonly evidence: ArtifactIdentity;
  readonly evidenceSchema: ArtifactIdentity;
  readonly expectedStateVersion: number;
  readonly principal: ScenarioPrincipal;
  readonly scenarioSessionId: string;
  readonly sourceKind: ScenarioSystemEventSourceKind;
}

export interface PreparedSystemObservation {
  readonly event: ScenarioSystemEventDefinition;
  readonly evidence: ArtifactIdentity;
  readonly logicalObservationKey: string;
  readonly principal: ScenarioPrincipal;
  readonly session: ScenarioSessionRecord;
  readonly sourceKind: ScenarioSystemEventSourceKind;
}

export interface ScenarioSystemObservationResult {
  readonly eventId: string;
  readonly evidence: ArtifactIdentity;
  readonly logicalObservationKey: string;
  readonly session: ScenarioSessionRecord;
  readonly sourceKind: ScenarioSystemEventSourceKind;
  readonly status: 'committed' | 'duplicate';
}

export interface ScenarioTrustedActionResult extends ScenarioActionResult {
  readonly trustedEvidence: ArtifactIdentity;
}

export interface ScenarioActionContextValidator {
  validate(schema: ArtifactIdentity, input: unknown): Promise<JsonObject>;
}

export interface ScenarioClock {
  now(): Date;
}

export interface ScenarioIdGenerator {
  next(kind: 'lease' | 'session' | 'surface' | 'thread'): string;
}

export interface ScenarioStore {
  openConversation(
    conversation: ConversationScopeRecord,
    session: ScenarioSessionRecord,
  ): Promise<{ readonly conversation: ConversationScopeRecord; readonly created: boolean }>;
  getConversation(
    partition: TenantPartitionKey,
    threadId: string,
  ): Promise<ConversationScopeRecord | undefined>;
  getSession(
    partition: TenantPartitionKey,
    scenarioSessionId: string,
  ): Promise<ScenarioSessionRecord | undefined>;
  publishSurface(
    expectedStateVersion: number,
    surface: AuthoritativeSurfaceRecord,
    lease: SurfaceInteractionLeaseRecord,
  ): Promise<PublishedSurface>;
  getSurface(
    partition: TenantPartitionKey,
    surfaceId: string,
  ): Promise<AuthoritativeSurfaceRecord | undefined>;
  getLease(
    partition: TenantPartitionKey,
    leaseId: string,
  ): Promise<SurfaceInteractionLeaseRecord | undefined>;
  getActionResult(
    partition: TenantPartitionKey,
    logicalOperationKey: string,
  ): Promise<{ readonly inputDigest: string; readonly result: ScenarioActionResult } | undefined>;
  commitLocalAction(prepared: PreparedScenarioAction): Promise<ScenarioActionResult>;
  getSystemObservationResult(
    partition: TenantPartitionKey,
    logicalObservationKey: string,
  ): Promise<ScenarioSystemObservationResult | undefined>;
  commitSystemObservation(
    prepared: PreparedSystemObservation,
  ): Promise<ScenarioSystemObservationResult>;
}
