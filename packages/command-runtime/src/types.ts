import type { ArtifactIdentity, JsonObject } from '@a2ui-mesh/contracts';

export type CommandRecordStatus =
  'claimed' | 'dispatching' | 'reconciling' | 'rejected' | 'succeeded';

export interface CommandClaimRequest {
  readonly actionId: string;
  readonly commandNamespace: string;
  readonly input: JsonObject;
  readonly logicalOperationKey: string;
  readonly partition: JsonObject;
  readonly queryToolId: string;
  readonly scenarioSessionId: string;
  readonly toolId: string;
}

export type CommandDispatchResult =
  | {
      readonly result: JsonObject;
      readonly status: 'succeeded';
    }
  | {
      readonly code: string;
      readonly result?: JsonObject;
      readonly status: 'rejected';
    };

export type CommandQueryResult =
  CommandDispatchResult | { readonly status: 'not_found' | 'pending' };

export interface CommandPortInvocation {
  readonly businessCommandId: string;
  readonly input: JsonObject;
  readonly signal: AbortSignal;
  readonly toolId: string;
}

export interface CommandQueryInvocation {
  readonly businessCommandId: string;
  readonly queryToolId: string;
  readonly signal: AbortSignal;
}

export interface CommandPort {
  readonly idempotentRedispatchAfterNotFound?: true;
  readonly queryConsistency?: 'strong';
  dispatch(invocation: CommandPortInvocation): Promise<CommandDispatchResult>;
  query(invocation: CommandQueryInvocation): Promise<CommandQueryResult>;
}

export interface CommandRecordBase {
  readonly actionId: string;
  readonly businessCommandId: string;
  readonly claimedAt: string;
  readonly commandNamespace: string;
  readonly input: JsonObject;
  readonly inputDigest: string;
  readonly logicalOperationKey: string;
  readonly partition: JsonObject;
  readonly queryToolId: string;
  readonly scenarioSessionId: string;
  readonly toolId: string;
  readonly updatedAt: string;
}

export type CommandRecord =
  | (CommandRecordBase & {
      readonly dispatchAttempts: 0;
      readonly status: 'claimed';
    })
  | (CommandRecordBase & {
      readonly dispatchAttemptId: string;
      readonly dispatchAttempts: number;
      readonly dispatchedAt: string;
      readonly status: 'dispatching';
    })
  | (CommandRecordBase & {
      readonly dispatchAttempts: number;
      readonly failureCode: string;
      readonly operationRef: string;
      readonly status: 'reconciling';
    })
  | (CommandRecordBase & {
      readonly dispatchAttempts: number;
      readonly evidence: ArtifactIdentity;
      readonly rejectionCode: string;
      readonly result?: JsonObject;
      readonly status: 'rejected';
    })
  | (CommandRecordBase & {
      readonly dispatchAttempts: number;
      readonly evidence: ArtifactIdentity;
      readonly result: JsonObject;
      readonly status: 'succeeded';
    });

export interface CommandClaimResult {
  readonly created: boolean;
  readonly record: CommandRecord;
}

export interface CommandStore {
  claim(record: CommandRecord): Promise<CommandClaimResult>;
  get(partition: JsonObject, businessCommandId: string): Promise<CommandRecord | undefined>;
  beginDispatch(
    partition: JsonObject,
    businessCommandId: string,
    dispatchAttemptId: string,
    now: string,
  ): Promise<{ readonly acquired: boolean; readonly record: CommandRecord }>;
  beginRecoveryDispatch(
    partition: JsonObject,
    businessCommandId: string,
    expectedUpdatedAt: string,
    dispatchAttemptId: string,
    now: string,
  ): Promise<{ readonly acquired: boolean; readonly record: CommandRecord }>;
  commitOutcome(
    partition: JsonObject,
    businessCommandId: string,
    expectedDispatchAttemptId: string | undefined,
    outcome: CommandRecord,
  ): Promise<CommandRecord>;
}

export interface CommandRuntimeClock {
  now(): Date;
}

export interface CommandRuntimeIdGenerator {
  next(kind: 'dispatch-attempt'): string;
}
