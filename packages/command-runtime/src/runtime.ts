import {
  digestJson,
  parseJsonObject,
  sha256Hex,
  type ArtifactIdentity,
  type JsonObject,
} from '@a2ui-mesh/contracts';

import { CommandRuntimeError } from './store.js';
import type {
  CommandClaimRequest,
  CommandClaimResult,
  CommandDispatchResult,
  CommandPort,
  CommandQueryResult,
  CommandRecord,
  CommandRuntimeClock,
  CommandRuntimeIdGenerator,
  CommandStore,
} from './types.js';

function nonEmpty(value: string, label: string): void {
  if (value.trim().length === 0) throw new CommandRuntimeError('COMMAND_INPUT_INVALID', label);
}

function clone<Value>(value: Value): Value {
  return structuredClone(value);
}

async function evidence(
  businessCommandId: string,
  status: 'rejected' | 'succeeded',
  payload: JsonObject,
): Promise<ArtifactIdentity> {
  const payloadDigest = await digestJson(parseJsonObject({ businessCommandId, payload, status }));
  return {
    payloadDigest,
    ref: `urn:a2ui-mesh:command-result:${businessCommandId}:${payloadDigest}`,
  };
}

/**
 * Derives the server-owned idempotency key for one logical business operation.
 *
 * The boundary that prepares a traditional API request and the durable command runtime must use
 * exactly the same derivation. Exporting this pure helper avoids a second, subtly different
 * implementation in an integration adapter.
 */
export async function deriveBusinessCommandId(
  commandNamespace: string,
  logicalOperationKey: string,
): Promise<string> {
  nonEmpty(commandNamespace, 'commandNamespace');
  nonEmpty(logicalOperationKey, 'logicalOperationKey');
  return sha256Hex(`a2ui-business-command-v1\u0000${commandNamespace}\u0000${logicalOperationKey}`);
}

export class CommandRuntime {
  readonly #clock: CommandRuntimeClock;
  readonly #ids: CommandRuntimeIdGenerator;
  readonly #store: CommandStore;

  constructor(input: {
    readonly clock: CommandRuntimeClock;
    readonly idGenerator: CommandRuntimeIdGenerator;
    readonly store: CommandStore;
  }) {
    this.#clock = input.clock;
    this.#ids = input.idGenerator;
    this.#store = input.store;
  }

  async claim(request: CommandClaimRequest): Promise<CommandClaimResult> {
    nonEmpty(request.actionId, 'actionId');
    nonEmpty(request.commandNamespace, 'commandNamespace');
    nonEmpty(request.logicalOperationKey, 'logicalOperationKey');
    nonEmpty(request.queryToolId, 'queryToolId');
    nonEmpty(request.scenarioSessionId, 'scenarioSessionId');
    nonEmpty(request.toolId, 'toolId');
    const input = parseJsonObject(request.input);
    const inputDigest = await digestJson(input);
    const businessCommandId = await deriveBusinessCommandId(
      request.commandNamespace,
      request.logicalOperationKey,
    );
    const now = this.#clock.now().toISOString();
    return this.#store.claim({
      actionId: request.actionId,
      businessCommandId,
      claimedAt: now,
      commandNamespace: request.commandNamespace,
      dispatchAttempts: 0,
      input: clone(input),
      inputDigest,
      logicalOperationKey: request.logicalOperationKey,
      partition: clone(request.partition),
      queryToolId: request.queryToolId,
      scenarioSessionId: request.scenarioSessionId,
      status: 'claimed',
      toolId: request.toolId,
      updatedAt: now,
    });
  }

  async dispatch(record: CommandRecord, port: CommandPort): Promise<CommandRecord> {
    if (record.status === 'succeeded' || record.status === 'rejected') return clone(record);
    if (record.status === 'reconciling' || record.status === 'dispatching') {
      return this.reconcile(record, port);
    }
    const dispatchAttemptId = this.#ids.next('dispatch-attempt');
    const begun = await this.#store.beginDispatch(
      record.partition,
      record.businessCommandId,
      dispatchAttemptId,
      this.#clock.now().toISOString(),
    );
    if (!begun.acquired) return this.reconcile(begun.record, port);
    return this.#invokeDispatch(begun.record, dispatchAttemptId, port);
  }

  async reconcile(record: CommandRecord, port: CommandPort): Promise<CommandRecord> {
    if (record.status === 'succeeded' || record.status === 'rejected') return clone(record);
    const controller = new AbortController();
    let result: CommandQueryResult;
    try {
      result = await port.query({
        businessCommandId: record.businessCommandId,
        queryToolId: record.queryToolId,
        signal: controller.signal,
      });
    } catch (error) {
      const failureCode = error instanceof Error ? error.name : 'COMMAND_QUERY_UNKNOWN';
      const now = this.#clock.now().toISOString();
      const reconciling: CommandRecord = {
        ...record,
        dispatchAttempts: record.dispatchAttempts,
        failureCode,
        operationRef: `command:${record.businessCommandId}`,
        status: 'reconciling',
        updatedAt: now,
      };
      return this.#store.commitOutcome(
        record.partition,
        record.businessCommandId,
        undefined,
        reconciling,
      );
    }
    if (result.status === 'succeeded' || result.status === 'rejected') {
      return this.#commitTerminal(record, undefined, result);
    }
    if (
      result.status === 'not_found' &&
      port.idempotentRedispatchAfterNotFound === true &&
      port.queryConsistency === 'strong'
    ) {
      const dispatchAttemptId = this.#ids.next('dispatch-attempt');
      const begun = await this.#store.beginRecoveryDispatch(
        record.partition,
        record.businessCommandId,
        record.updatedAt,
        dispatchAttemptId,
        this.#clock.now().toISOString(),
      );
      if (begun.acquired) return this.#invokeDispatch(begun.record, dispatchAttemptId, port);
      return clone(begun.record);
    }
    const now = this.#clock.now().toISOString();
    const reconciling: CommandRecord = {
      ...record,
      dispatchAttempts: record.dispatchAttempts,
      failureCode: result.status === 'not_found' ? 'COMMAND_NOT_OBSERVED' : 'COMMAND_PENDING',
      operationRef: `command:${record.businessCommandId}`,
      status: 'reconciling',
      updatedAt: now,
    };
    return this.#store.commitOutcome(
      record.partition,
      record.businessCommandId,
      undefined,
      reconciling,
    );
  }

  get(partition: JsonObject, businessCommandId: string): Promise<CommandRecord | undefined> {
    return this.#store.get(partition, businessCommandId);
  }

  async #invokeDispatch(
    record: CommandRecord,
    dispatchAttemptId: string,
    port: CommandPort,
  ): Promise<CommandRecord> {
    const controller = new AbortController();
    try {
      const outcome = await port.dispatch({
        businessCommandId: record.businessCommandId,
        input: clone(record.input),
        signal: controller.signal,
        toolId: record.toolId,
      });
      return this.#commitTerminal(record, dispatchAttemptId, outcome);
    } catch (error) {
      const now = this.#clock.now().toISOString();
      const failureCode = error instanceof Error ? error.name : 'COMMAND_DISPATCH_UNKNOWN';
      const reconciling: CommandRecord = {
        ...record,
        dispatchAttempts: record.dispatchAttempts,
        failureCode,
        operationRef: `command:${record.businessCommandId}`,
        status: 'reconciling',
        updatedAt: now,
      };
      return this.#store.commitOutcome(
        record.partition,
        record.businessCommandId,
        dispatchAttemptId,
        reconciling,
      );
    }
  }

  async #commitTerminal(
    record: CommandRecord,
    expectedDispatchAttemptId: string | undefined,
    outcome: CommandDispatchResult,
  ): Promise<CommandRecord> {
    const now = this.#clock.now().toISOString();
    const payload = outcome.result === undefined ? {} : parseJsonObject(outcome.result);
    const common = {
      ...record,
      dispatchAttempts: record.dispatchAttempts,
      evidence: await evidence(record.businessCommandId, outcome.status, payload),
      updatedAt: now,
    };
    const terminal: CommandRecord =
      outcome.status === 'succeeded'
        ? { ...common, result: payload, status: 'succeeded' }
        : {
            ...common,
            rejectionCode: outcome.code,
            ...(outcome.result === undefined ? {} : { result: payload }),
            status: 'rejected',
          };
    return this.#store.commitOutcome(
      record.partition,
      record.businessCommandId,
      expectedDispatchAttemptId,
      terminal,
    );
  }
}
