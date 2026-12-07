import type { ArtifactIdentity, JsonObject, JsonValue } from '@a2ui-mesh/contracts';
import type { TenantPartitionKey } from '@a2ui-mesh/scenario-runtime';

export type AgentTask = 'classify_intent' | 'extract_slots' | 'propose_ui_plan' | 'write_text';
export type DataClassification = 'confidential' | 'internal' | 'public' | 'restricted';
export type ModelOutputKind =
  'interrupt_candidate' | 'structured_candidate' | 'text' | 'tool_candidate';

export interface ContentEnvelope<Payload> extends ArtifactIdentity {
  readonly payload: Payload;
}

export interface JsonArtifactIdentity extends ArtifactIdentity, JsonObject {}

export interface SubjectAuthorizationScopePayload extends JsonObject {
  readonly authEpoch: number;
  readonly expiresAt: string;
  readonly membershipVersion: string;
  readonly partition: TenantPartitionKey;
  readonly rolesVersion: string;
  readonly rowLevelAuthorizationReceipt: JsonArtifactIdentity;
  readonly sourceSchema: JsonArtifactIdentity;
  readonly sourceVersion: string;
  readonly userId: string;
}

export interface ModelDataRule {
  readonly classification: DataClassification;
  readonly required: boolean;
  readonly sourcePointer: string;
  readonly targetPointer: string;
}

export interface ModelDataPolicyDefinition {
  readonly allowRestricted: false;
  readonly allowedPurposes: readonly AgentTask[];
  readonly maxOutputBytes: number;
  readonly policyId: string;
  readonly policyVersion: string;
  readonly projectionSchemaId: string;
  readonly rules: readonly ModelDataRule[];
  readonly sourceSchema: ArtifactIdentity;
}

export interface RegisteredModelDataPolicy extends ArtifactIdentity {
  readonly payload: ModelDataPolicyDefinition;
}

export interface ModelDataProjectionPayload extends JsonObject {
  readonly appliedRuleDigests: string[];
  readonly classificationCounts: JsonObject;
  readonly data: JsonObject;
  readonly expiresAt: string;
  readonly generatedAt: string;
  readonly policyId: string;
  readonly policyPayloadDigest: string;
  readonly projectionSchemaId: string;
  readonly purpose: AgentTask;
  readonly sharingClass: 'subject_only';
  readonly sourceDataPayloadDigest: string;
  readonly sourceDataRef: string;
  readonly sourceDataVersion: string;
  readonly subjectAuthorizationScopePayloadDigest: string;
  readonly subjectAuthorizationScopeRef: string;
}

export type ModelDataProjection = ContentEnvelope<ModelDataProjectionPayload>;

export interface AuthorizedModelDataProjection {
  readonly projection: ModelDataProjection;
  readonly subjectAuthorization: ContentEnvelope<SubjectAuthorizationScopePayload>;
}

export interface ModelDataProjectRequest {
  readonly authorization: ContentEnvelope<SubjectAuthorizationScopePayload>;
  readonly expiresAt: string;
  readonly policyPayloadDigest: string;
  readonly purpose: AgentTask;
  readonly sourceData: ContentEnvelope<JsonObject>;
  readonly sourceDataVersion: string;
}

export interface TrustedPromptBundlePayload {
  readonly allowedPurposes: readonly AgentTask[];
  readonly containsDynamicBusinessData: false;
  readonly promptBundleId: string;
  readonly promptBundleVersion: string;
  readonly sourceScenarioPackPayloadDigest: string;
  readonly systemInstructions: readonly string[];
}

export type TrustedPromptBundle = ContentEnvelope<TrustedPromptBundlePayload>;

export type ModelSafeContent =
  | {
      readonly projectionPayloadDigest: string;
      readonly text: string;
      readonly type: 'text';
    }
  | {
      readonly projectionPayloadDigest: string;
      readonly schemaId: string;
      readonly type: 'json';
      readonly value: JsonValue;
    };

export interface ModelSafeAgentMessage {
  readonly content: readonly ModelSafeContent[];
  readonly role: 'assistant' | 'tool' | 'user';
}

export interface AgentRunControlContext {
  readonly agentExecutionProfilePayloadDigest: string;
  readonly attemptId: string;
  readonly classificationCounts: JsonObject;
  readonly expectedStateVersion: number;
  readonly partition: TenantPartitionKey;
  readonly platformRunId: string;
  readonly registrationId: string;
  readonly scenarioSessionId: string;
  readonly threadId: string;
}

export interface ModelInputPayload {
  readonly allowedReadTools: JsonValue[];
  readonly canonicalHistoryHeadPayloadDigest: string;
  readonly canonicalHistoryHeadRef: string;
  readonly egressAuthorizationId: string;
  readonly envelopeVersion: '0.1';
  readonly messages: JsonValue[];
  readonly modelDataPolicyPayloadDigest: string;
  readonly outputSchema?: JsonObject | undefined;
  readonly purpose: AgentTask;
  readonly sourceProjectionPayloadDigests: string[];
  readonly trustedPromptBundlePayloadDigest: string;
}

export type ModelInputEnvelope = ContentEnvelope<ModelInputPayload>;

export interface AgentRunInput {
  readonly abortSignal: AbortSignal;
  readonly control: AgentRunControlContext;
  readonly modelInput: ModelInputEnvelope;
}

export type QuarantinedAgentEvent =
  | { readonly bytes: Uint8Array; readonly type: 'provider_chunk' }
  | { readonly type: 'structured_candidate'; readonly value: unknown }
  | { readonly type: 'tool_candidate'; readonly value: unknown }
  | { readonly type: 'interrupt_candidate'; readonly value: unknown }
  | { readonly outcome: 'cancelled' | 'error' | 'success'; readonly type: 'adapter_terminal' };

export interface AgentCapabilities {
  readonly cancellation: boolean;
  readonly durableResume: boolean;
  readonly interrupts: boolean;
  readonly providerStreaming: boolean;
  readonly publicTextStreaming: 'buffer_until_accepted';
  readonly structuredOutput: boolean;
  readonly toolCalling: boolean;
}

export type CancelResult = 'accepted' | 'already_terminal' | 'unsupported';

export interface AgentRuntimePort {
  run(input: AgentRunInput): AsyncIterable<QuarantinedAgentEvent>;
  cancel(control: AgentRunControlContext): Promise<CancelResult>;
  capabilities(): AgentCapabilities;
}

export interface AgentExecutionProfile {
  readonly adapterId: string;
  readonly allowedDataClassifications: readonly DataClassification[];
  readonly allowedPurposes: readonly AgentTask[];
  readonly executionRegion: string;
  readonly modelId: string;
  readonly profileId: string;
  readonly providerId: string;
  readonly timeoutMs: number;
}

export interface RegisteredAgentExecutionProfile extends ArtifactIdentity {
  readonly payload: AgentExecutionProfile;
}

export interface ModelExecutionPolicy {
  readonly allowedExecutionRegions: readonly string[];
  readonly fallbackMode: 'allowed_profiles_only' | 'disabled';
  readonly maximumAttempts: number;
  readonly maximumRequestBytes: number;
  readonly policyId: string;
  readonly primaryProfilePayloadDigest: string;
  readonly fallbackProfilePayloadDigests: readonly string[];
}

export interface PrepareAgentRunRequest {
  readonly allowedReadTools?: readonly JsonValue[] | undefined;
  readonly authorizedProjections: readonly AuthorizedModelDataProjection[];
  readonly canonicalHistoryHead: ArtifactIdentity;
  readonly control: AgentRunControlContext;
  readonly egressAuthorizationId: string;
  readonly executionPolicy: ModelExecutionPolicy;
  readonly messages: readonly ModelSafeAgentMessage[];
  readonly modelDataPolicyPayloadDigest: string;
  readonly outputSchema?: JsonObject | undefined;
  readonly purpose: AgentTask;
  readonly trustedPromptBundlePayloadDigest: string;
}

export interface PreparedAgentRun {
  readonly classifications: Readonly<Record<DataClassification, number>>;
  readonly control: AgentRunControlContext;
  readonly executionPolicy: ModelExecutionPolicy;
  readonly modelInput: ModelInputEnvelope;
}

export interface ModelEgressReceiptPayload extends JsonObject {
  readonly agentExecutionProfilePayloadDigest: string;
  readonly attemptId: string;
  readonly classificationCounts: JsonObject;
  readonly egressAuthorizationId: string;
  readonly executionRegion: string;
  readonly modelDataPolicyPayloadDigest: string;
  readonly modelInputPayloadDigest: string;
  readonly occurredAt: string;
  readonly outcome: 'accepted' | 'failed' | 'rejected';
  readonly partitionDigest: string;
  readonly platformRunId: string;
  readonly providerRequestDigest: string;
  readonly requestBytes: number;
  readonly resolvedModelId: string;
  readonly resolvedProviderId: string;
  readonly sourceProjectionPayloadDigests: string[];
}

export type ModelEgressReceipt = ContentEnvelope<ModelEgressReceiptPayload>;

export interface ProviderRoutingContext {
  readonly attemptId: string;
  readonly classificationCounts: JsonObject;
  readonly egressAuthorizationId: string;
  readonly partitionDigest: string;
  readonly platformRunId: string;
}

export interface AuthorizedProviderRequest {
  readonly abortSignal: AbortSignal;
  readonly modelInput: ModelInputEnvelope;
  readonly profile: RegisteredAgentExecutionProfile;
  readonly routing: ProviderRoutingContext;
  readonly trustedPrompt: TrustedPromptBundle;
}

export type ProviderTransportResult =
  | {
      readonly candidate: { readonly content: unknown; readonly outputKind: ModelOutputKind };
      readonly chunks: readonly Uint8Array[];
      readonly egressReceipt: ModelEgressReceipt;
      readonly outcome: 'completed';
      readonly providerRequestDigest: string;
      readonly providerResponseDigest: string;
    }
  | {
      readonly egressReceipt: ModelEgressReceipt;
      readonly outcome: 'cancelled' | 'provider_error' | 'transport_error';
      readonly providerRequestDigest: string;
      readonly providerResponseDigest?: string | undefined;
    };

export interface ModelEgressTransport {
  execute(request: AuthorizedProviderRequest): Promise<ProviderTransportResult>;
}

export interface AgentTransportEvidence {
  readonly result: ProviderTransportResult;
}

export interface AgentReceiptSource {
  takeEvidence(control: AgentRunControlContext): Promise<AgentTransportEvidence | undefined>;
}

export type CertifiedAgentAdapter = AgentReceiptSource & AgentRuntimePort;

export interface CandidateSchemaValidator {
  validate(
    schema: JsonObject | undefined,
    outputKind: ModelOutputKind,
    value: unknown,
  ): Promise<JsonValue>;
}

export type OutputPolicyEvaluation =
  | {
      readonly outcome: 'allow';
      readonly publicContent: JsonValue;
      readonly reasonCodes: readonly string[];
    }
  | {
      readonly outcome: 'redact';
      readonly publicContent: JsonValue;
      readonly reasonCodes: readonly string[];
    }
  | { readonly outcome: 'reject'; readonly reasonCodes: readonly string[] };

export interface AgentOutputPolicy {
  evaluate(outputKind: ModelOutputKind, candidate: JsonValue): Promise<OutputPolicyEvaluation>;
}

export interface ModelOutputPayload extends JsonObject {
  readonly agentExecutionProfilePayloadDigest: string;
  readonly attemptId: string;
  readonly content: JsonValue;
  readonly egressAuthorizationId: string;
  readonly egressReceiptPayloadDigest: string;
  readonly egressReceiptRef: string;
  readonly modelInputPayloadDigest: string;
  readonly outputKind: ModelOutputKind;
  readonly outputVersion: '0.1';
  readonly partition: TenantPartitionKey;
  readonly platformRunId: string;
  readonly providerRequestDigest: string;
  readonly providerResponseDigest: string;
  readonly purpose: AgentTask;
}

export type ModelOutputEnvelope = ContentEnvelope<ModelOutputPayload>;

export interface ModelResponseReceiptPayload extends JsonObject {
  readonly attemptId: string;
  readonly completedAt: string;
  readonly egressAuthorizationId: string;
  readonly egressReceiptPayloadDigest: string;
  readonly egressReceiptRef: string;
  readonly modelOutputPayloadDigest: string;
  readonly modelOutputRef: string;
  readonly outcome: 'completed';
  readonly partitionDigest: string;
  readonly platformRunId: string;
  readonly providerRequestDigest: string;
  readonly providerResponseDigest: string;
  readonly receiptVersion: '1';
}

export type ModelResponseReceipt = ContentEnvelope<ModelResponseReceiptPayload>;

export interface OutputPolicyDecisionPayload {
  readonly attemptId: string;
  readonly decisionId: string;
  readonly modelOutputPayloadDigest: string;
  readonly modelResponseReceiptPayloadDigest: string;
  readonly modelResponseReceiptRef: string;
  readonly outcome: 'allow' | 'redact' | 'reject';
  readonly outputContentPolicyPayloadDigest: string;
  readonly outputKind: ModelOutputKind;
  readonly partition: TenantPartitionKey;
  readonly platformRunId: string;
  readonly publicationMode: 'buffered';
  readonly publicContent?: JsonArtifactIdentity | undefined;
  readonly reasonCodes: string[];
  readonly redactionEvidenceDigest?: string | undefined;
}

export type OutputPolicyDecision = ContentEnvelope<OutputPolicyDecisionPayload>;

export interface AcceptedAgentOutput {
  readonly attempts: readonly AgentAttemptEvidence[];
  readonly decision: OutputPolicyDecision;
  readonly modelOutput: ModelOutputEnvelope;
  readonly publicContent: ContentEnvelope<JsonValue>;
  readonly responseReceipt: ModelResponseReceipt;
  readonly status: 'accepted';
}

export interface RejectedAgentOutput {
  readonly attempts: readonly AgentAttemptEvidence[];
  readonly decision?: OutputPolicyDecision | undefined;
  readonly reasonCode: string;
  readonly status: 'cancelled' | 'provider_failed' | 'rejected' | 'timed_out';
}

export type AgentExecutionResult = AcceptedAgentOutput | RejectedAgentOutput;

export interface AgentAttemptEvidence {
  readonly adapterId: string;
  readonly attemptId: string;
  readonly profilePayloadDigest: string;
  readonly reasonCode: string;
  readonly status: 'accepted' | 'cancelled' | 'failed' | 'rejected' | 'timed_out';
}

export interface AgentClock {
  now(): Date;
}

export interface AgentIdGenerator {
  next(kind: 'decision' | 'egress_authorization'): string;
}
