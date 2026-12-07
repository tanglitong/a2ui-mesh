export interface ArtifactIdentity {
  readonly ref: string;
  readonly payloadDigest: string;
}

/**
 * The complete isolation key for one conversation.
 *
 * No runtime map is keyed by `threadId` or `conversationId` alone. Keeping the complete key here
 * prevents one host menu/registration from seeing another menu's history or Surface ownership.
 */
export interface ConversationScope {
  readonly partition: string;
  readonly agentId: string;
  readonly threadId: string;
  readonly registrationId: string;
  readonly conversationId: string;
}

export interface EmptyHistoryHead {
  readonly mode: 'empty';
  readonly cursor: string;
  readonly generation: 0;
  readonly headSequence: 0;
}

export interface NonEmptyHistoryHead {
  readonly mode: 'non_empty';
  readonly cursor: string;
  readonly generation: number;
  readonly headSequence: number;
  readonly headRecordRef: string;
  readonly headRecordPayloadDigest: string;
}

export type HistoryHead = EmptyHistoryHead | NonEmptyHistoryHead;

export interface TextMessageBody {
  readonly kind: 'text';
  readonly text: string;
}

export interface ActivityReference {
  readonly activityType: 'a2ui-surface';
  readonly messageId: string;
  readonly surfaceId: string;
  readonly surfaceEpoch: number;
  readonly surfaceRevision: number;
  readonly checkpointDigest: string;
  readonly publicationEvidence?: ArtifactIdentity;
}

export interface ActivityMessageBody {
  readonly kind: 'activity';
  readonly activity: ActivityReference;
}

export type HistoryMessageBody = ActivityMessageBody | TextMessageBody;
export type ConversationMessageRole = 'assistant' | 'system' | 'tool' | 'user';

export interface AgentOutputEvidence {
  readonly decisionOutcome: 'allow' | 'redact';
  readonly modelInput: ArtifactIdentity;
  readonly modelEgressReceipt: ArtifactIdentity;
  readonly modelOutput: ArtifactIdentity;
  readonly modelResponseReceipt: ArtifactIdentity;
  readonly outputPolicyDecision: ArtifactIdentity;
  readonly publicContent: ArtifactIdentity;
  readonly toolEvidence: readonly {
    readonly invocation: ArtifactIdentity;
    readonly readExecutionReceipt: ArtifactIdentity;
    readonly modelDataProjection: ArtifactIdentity;
  }[];
}

export interface CanonicalHistoryRecordPayload {
  readonly scope: ConversationScope;
  readonly sequence: number;
  readonly messageId: string;
  readonly role: ConversationMessageRole;
  readonly body: HistoryMessageBody;
  readonly semanticDigest: string;
  readonly platformRunId?: string;
  readonly predecessorRecord?: ArtifactIdentity;
  readonly committedAt: string;
  readonly agentOutputEvidence?: AgentOutputEvidence;
}

export interface CanonicalHistoryRecord extends ArtifactIdentity {
  readonly payload: CanonicalHistoryRecordPayload;
}

export interface RunStartedEvent {
  readonly type: 'RUN_STARTED';
}

export interface TextMessageStartEvent {
  readonly type: 'TEXT_MESSAGE_START';
  readonly messageId: string;
  readonly role: 'assistant';
}

export interface TextMessageContentEvent {
  readonly type: 'TEXT_MESSAGE_CONTENT';
  readonly messageId: string;
  readonly delta: string;
}

export interface TextMessageEndEvent {
  readonly type: 'TEXT_MESSAGE_END';
  readonly messageId: string;
}

export interface ActivitySnapshotEvent {
  readonly type: 'ACTIVITY_SNAPSHOT';
  readonly activity: ActivityReference;
  readonly replace: true;
  readonly cumulative: true;
}

export interface RunFinishedEvent {
  readonly type: 'RUN_FINISHED';
  readonly outcome: 'success';
}

export interface RunErrorEvent {
  readonly type: 'RUN_ERROR';
  readonly errorCode: string;
}

export type ConversationEvent =
  | ActivitySnapshotEvent
  | RunErrorEvent
  | RunFinishedEvent
  | RunStartedEvent
  | TextMessageContentEvent
  | TextMessageEndEvent
  | TextMessageStartEvent;

export interface RunEventRecordPayload {
  readonly scope: ConversationScope;
  readonly platformRunId: string;
  readonly sequence: number;
  readonly event: ConversationEvent;
  readonly predecessorRecord?: ArtifactIdentity;
  readonly committedAt: string;
  readonly agentOutputEvidence?: AgentOutputEvidence;
}

export interface RunEventRecord extends ArtifactIdentity {
  readonly payload: RunEventRecordPayload;
}

export interface DeliveredRunEvent {
  readonly record: RunEventRecord;
  readonly deliverySequence: number;
  readonly publishedAt?: string;
}

export type ConversationRunStatus =
  'active' | 'cancel_requested' | 'cancelled' | 'error' | 'finished';

export interface ConversationRunRecord {
  readonly scope: ConversationScope;
  readonly platformRunId: string;
  readonly sourceMessageId: string;
  readonly inputDigest: string;
  readonly status: ConversationRunStatus;
  readonly nextEventSequence: number;
  readonly eventHead?: ArtifactIdentity;
  readonly cancelRequestId?: string;
  readonly terminalEventType?: 'RUN_ERROR' | 'RUN_FINISHED';
  readonly admittedAt: string;
  readonly updatedAt: string;
}

export interface SurfaceOwnerRecord extends ActivityReference {
  readonly conversationId: string;
}

export interface ConversationSnapshot {
  readonly snapshotVersion: '1';
  readonly scope: ConversationScope;
  readonly historyHead: HistoryHead;
  readonly historyRecords: readonly CanonicalHistoryRecord[];
  readonly runs: readonly ConversationRunRecord[];
  readonly events: readonly DeliveredRunEvent[];
  readonly surfaceOwners: readonly SurfaceOwnerRecord[];
  readonly cancelRequests: readonly {
    readonly requestId: string;
    readonly platformRunId: string;
    readonly clientInstanceId: string;
    readonly inputDigest: string;
  }[];
}

export interface OpenConversationResult {
  readonly created: boolean;
  readonly scope: ConversationScope;
  readonly historyHead: HistoryHead;
}

export interface AdmitMessageResult {
  readonly status: 'admitted' | 'duplicate';
  readonly message: CanonicalHistoryRecord;
  readonly run: ConversationRunRecord;
  readonly historyHead: NonEmptyHistoryHead;
}

export interface AppendHistoryResult {
  readonly status: 'committed' | 'duplicate';
  readonly message: CanonicalHistoryRecord;
  readonly historyHead: NonEmptyHistoryHead;
}

export interface AppendEventResult {
  readonly status: 'committed';
  readonly event: DeliveredRunEvent;
  readonly run: ConversationRunRecord;
}

export interface CancelRunResult {
  readonly status: 'accepted' | 'duplicate';
  readonly run: ConversationRunRecord;
}

export interface ConversationSyncResult {
  readonly scope: ConversationScope;
  readonly historyHead: HistoryHead;
  readonly messages: readonly CanonicalHistoryRecord[];
  readonly publishedEvents: readonly DeliveredRunEvent[];
  readonly activeSurfaces: readonly SurfaceOwnerRecord[];
  readonly activeRun?: ConversationRunRecord;
}

export interface OpenConversationInput {
  readonly scope: ConversationScope;
  readonly now: string;
}

export interface AdmitTextInput {
  readonly scope: ConversationScope;
  readonly clientInstanceId: string;
  readonly messageId: string;
  readonly baseHistoryCursor: string;
  readonly content: string;
  readonly platformRunId: string;
  readonly now: string;
}

export interface AppendHistoryInput {
  readonly scope: ConversationScope;
  readonly baseHistoryCursor: string;
  readonly messageId: string;
  readonly role: Exclude<ConversationMessageRole, 'user'>;
  readonly body: HistoryMessageBody;
  readonly platformRunId: string;
  readonly now: string;
  readonly agentOutputEvidence?: AgentOutputEvidence;
}

export interface AppendEventInput {
  readonly scope: ConversationScope;
  readonly platformRunId: string;
  readonly event: ConversationEvent;
  readonly now: string;
  readonly agentOutputEvidence?: AgentOutputEvidence;
}

export interface CommitAgentOutputInput {
  readonly scope: ConversationScope;
  readonly baseHistoryCursor: string;
  readonly platformRunId: string;
  readonly assistantMessageId: string;
  readonly assistantText: string;
  readonly toolMessages: readonly {
    readonly messageId: string;
    readonly text: string;
  }[];
  readonly evidence: AgentOutputEvidence;
  readonly now: string;
}

export interface CommitAgentOutputResult {
  readonly status: 'committed' | 'duplicate';
  readonly historyHead: NonEmptyHistoryHead;
  readonly messages: readonly CanonicalHistoryRecord[];
  readonly events: readonly DeliveredRunEvent[];
  readonly run: ConversationRunRecord;
}

export interface PublishEventInput {
  readonly scope: ConversationScope;
  readonly platformRunId: string;
  readonly sequence: number;
  readonly publishedAt: string;
}

export interface CancelRunInput {
  readonly scope: ConversationScope;
  readonly clientInstanceId: string;
  readonly requestId: string;
  readonly targetRunId: string;
  readonly now: string;
}

export interface SyncConversationInput {
  readonly scope: ConversationScope;
  readonly clientInstanceId: string;
  readonly historyCursor: string;
  readonly lastSeenEventSequence: number;
}
