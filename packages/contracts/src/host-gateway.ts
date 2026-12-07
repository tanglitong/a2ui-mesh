import type { JsonObject } from './json.js';
import type { WireCheckpoint } from './checkpoint.js';
import type { ArtifactIdentity } from './artifact.js';

export type HostEnvironment = 'development' | 'production' | 'test';
export type HostLocale = 'en-US' | 'zh-CN';

export interface HostClientAction {
  readonly context: JsonObject;
  readonly name: string;
  readonly sourceComponentId: string;
  readonly surfaceId: string;
  readonly timestamp: string;
}

export interface HostResolvedPresentation {
  readonly colorScheme: 'dark' | 'light';
  readonly density: 'comfortable' | 'compact';
  readonly locale: HostLocale;
  readonly localizationProfilePayloadDigest: string;
  readonly themeProfilePayloadDigest: string;
  readonly timeZone: string;
}

export interface HostAuthCredential {
  readonly credentials: 'include' | 'omit';
  readonly headers: Readonly<Record<string, string>>;
}

export interface HostOpenRequest {
  readonly entrypointId: string;
  readonly existingThreadId?: string;
  readonly locale?: HostLocale;
  readonly themeProfileId?: string;
  readonly timeZone?: string;
}

export interface HostGatewayOpenRequest extends HostOpenRequest {
  readonly auth: HostAuthCredential;
  readonly clientInstanceId: string;
  readonly enabledScenariosHint: readonly string[];
  readonly environmentHint: HostEnvironment;
  readonly gatewayUrl: string;
  readonly localeHint: HostLocale;
  readonly origin: string;
  readonly projectIdHint: string;
  readonly themeProfileIdHint: string;
  readonly timeZoneHint: string;
}

export interface HostGatewayConversation {
  readonly actionAuthority: JsonObject;
  readonly checkpoint: WireCheckpoint;
  readonly conversationId: string;
  readonly entrypointId: string;
  readonly registrationId: string;
  readonly resolvedPresentation: HostResolvedPresentation;
  readonly threadId: string;
}

export interface HostGatewayActionResult {
  readonly actionAuthority: JsonObject;
  readonly checkpoint?: WireCheckpoint;
}

export interface HostConversationHistoryHead {
  readonly cursor: string;
  readonly generation: number;
  readonly headSequence: number;
  readonly mode: 'empty' | 'non_empty';
}

export interface HostConversationGatewayConversation extends HostGatewayConversation {
  readonly conversationHistoryHead: HostConversationHistoryHead;
}

export interface HostConversationTextBody {
  /** Optional evidence for deterministic or policy-validated public assistant text. */
  readonly evidence?: ArtifactIdentity;
  readonly kind: 'text';
  readonly text: string;
}

export interface HostConversationActivityBody {
  readonly kind: 'activity';
  readonly checkpointDigest: string;
  readonly publicationEvidence?: ArtifactIdentity;
  readonly surfaceEpoch: number;
  readonly surfaceId: string;
  readonly surfaceRevision: number;
}

export interface HostConversationHistoryMessage {
  readonly body: HostConversationActivityBody | HostConversationTextBody;
  readonly messageId: string;
  readonly platformRunId?: string;
  readonly role: 'assistant' | 'system' | 'tool' | 'user';
  readonly sequence: number;
}

export type HostConversationWireEvent =
  | {
      readonly type: 'RUN_STARTED';
      readonly threadId: string;
      readonly runId: string;
    }
  | {
      readonly type: 'TEXT_MESSAGE_START';
      readonly messageId: string;
      readonly role: 'assistant';
    }
  | {
      readonly type: 'TEXT_MESSAGE_CONTENT';
      readonly messageId: string;
      readonly delta: string;
    }
  | {
      readonly type: 'TEXT_MESSAGE_END';
      readonly messageId: string;
    }
  | {
      readonly type: 'ACTIVITY_SNAPSHOT';
      readonly messageId: string;
      readonly activityType: 'a2ui-surface';
      readonly content: { readonly a2ui_operations: WireCheckpoint['operations'] };
      readonly replace: true;
    }
  | {
      readonly type: 'RUN_FINISHED';
      readonly threadId: string;
      readonly runId: string;
      readonly outcome: { readonly type: 'success' };
    }
  | {
      readonly type: 'RUN_ERROR';
      readonly message: string;
      readonly code?: string;
    };

/** Non-wire execution stage used by a Chatbox to explain progress without forking AG-UI. */
export type HostConversationRunStage =
  'assembling_data' | 'calling_tool' | 'planning_ui' | 'publishing' | 'understanding';

export interface HostConversationRunStageSidecar {
  readonly platformRunId: string;
  readonly stage: HostConversationRunStage;
  readonly taskId?: string;
}

export interface HostConversationDeliveredEvent {
  /**
   * Validated cumulative projection carried beside, never inside, the standard AG-UI event.
   *
   * Only ACTIVITY_SNAPSHOT deliveries may include this value. Keeping the Checkpoint in a host
   * sidecar lets the Renderer retain the existing digest/catalog/graph validation boundary while
   * the AG-UI event remains wire compatible.
   */
  readonly checkpoint?: WireCheckpoint;
  /** Server authority that belongs to the cumulative Checkpoint in this exact delivery. */
  readonly actionAuthority?: JsonObject;
  /** Exact validation/compile evidence for a generated Activity; never serialized into AG-UI. */
  readonly publicationEvidence?: ArtifactIdentity;
  /** Optional host-only progress state; never serialized as a custom AG-UI event. */
  readonly runStage?: HostConversationRunStageSidecar;
  readonly deliverySequence: number;
  readonly event: HostConversationWireEvent;
  readonly publishedAt: string;
}

export interface HostGatewayMessageResult {
  readonly events: readonly HostConversationDeliveredEvent[];
  readonly historyHead: HostConversationHistoryHead;
  readonly platformRunId: string;
  readonly status: 'accepted' | 'cancelled' | 'duplicate' | 'error' | 'finished';
}

export interface HostGatewaySyncResult {
  readonly activeRunId?: string;
  readonly events: readonly HostConversationDeliveredEvent[];
  readonly historyHead: HostConversationHistoryHead;
  readonly messages: readonly HostConversationHistoryMessage[];
}

export interface HostGatewayCancellationResult {
  readonly platformRunId: string;
  readonly status: 'accepted' | 'duplicate';
}

export interface HostConversationGatewayPort extends HostGatewayPort {
  cancelConversationRun(input: {
    readonly auth: HostAuthCredential;
    readonly clientInstanceId: string;
    readonly conversationId: string;
    readonly gatewayUrl: string;
    readonly requestId: string;
    readonly targetRunId: string;
  }): Promise<HostGatewayCancellationResult>;
  openConversation(input: HostGatewayOpenRequest): Promise<HostConversationGatewayConversation>;
  sendMessage(input: {
    readonly auth: HostAuthCredential;
    readonly baseHistoryCursor: string;
    readonly clientInstanceId: string;
    readonly content: string;
    readonly conversationId: string;
    readonly gatewayUrl: string;
    readonly messageId: string;
    readonly platformRunId: string;
  }): Promise<HostGatewayMessageResult>;
  subscribeConversationEvents(input: {
    readonly auth: HostAuthCredential;
    readonly clientInstanceId: string;
    readonly conversationId: string;
    readonly gatewayUrl: string;
    readonly onEvent: (event: HostConversationDeliveredEvent) => void;
  }): Promise<() => void>;
  syncConversation(input: {
    readonly auth: HostAuthCredential;
    readonly clientInstanceId: string;
    readonly conversationId: string;
    readonly gatewayUrl: string;
    readonly historyCursor: string;
    readonly lastSeenEventSequence: number;
  }): Promise<HostGatewaySyncResult>;
}

export interface HostGatewayPort {
  closeConversation?(input: {
    readonly auth: HostAuthCredential;
    readonly conversationId: string;
    readonly gatewayUrl: string;
  }): Promise<void>;
  dispatchAction(input: {
    readonly action: HostClientAction;
    readonly actionAuthority: JsonObject;
    readonly auth: HostAuthCredential;
    readonly conversationId: string;
    readonly gatewayUrl: string;
  }): Promise<HostGatewayActionResult>;
  openConversation(input: HostGatewayOpenRequest): Promise<HostGatewayConversation>;
}
