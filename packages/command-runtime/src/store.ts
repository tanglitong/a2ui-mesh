import { canonicalizeJson, type JsonObject } from '@a2ui-mesh/contracts';

import type { CommandClaimResult, CommandRecord, CommandStore } from './types.js';

export class CommandRuntimeError extends Error {
  readonly code: string;

  constructor(code: string, message = code) {
    super(message);
    this.name = 'CommandRuntimeError';
    this.code = code;
  }
}

function key(partition: JsonObject, businessCommandId: string): string {
  return `${canonicalizeJson(partition)}\u0000${businessCommandId}`;
}

function clone<Value>(value: Value): Value {
  return structuredClone(value);
}

export class MemoryCommandStore implements CommandStore {
  readonly #records = new Map<string, CommandRecord>();

  claim(record: CommandRecord): Promise<CommandClaimResult> {
    const recordKey = key(record.partition, record.businessCommandId);
    const existing = this.#records.get(recordKey);
    if (existing !== undefined) {
      if (
        existing.inputDigest !== record.inputDigest ||
        existing.logicalOperationKey !== record.logicalOperationKey ||
        existing.toolId !== record.toolId
      ) {
        throw new CommandRuntimeError('COMMAND_DIGEST_CONFLICT');
      }
      return Promise.resolve({ created: false, record: clone(existing) });
    }
    this.#records.set(recordKey, clone(record));
    return Promise.resolve({ created: true, record: clone(record) });
  }

  get(partition: JsonObject, businessCommandId: string): Promise<CommandRecord | undefined> {
    const record = this.#records.get(key(partition, businessCommandId));
    return Promise.resolve(record === undefined ? undefined : clone(record));
  }

  beginDispatch(
    partition: JsonObject,
    businessCommandId: string,
    dispatchAttemptId: string,
    now: string,
  ): Promise<{ readonly acquired: boolean; readonly record: CommandRecord }> {
    const recordKey = key(partition, businessCommandId);
    const current = this.#records.get(recordKey);
    if (current === undefined) throw new CommandRuntimeError('COMMAND_NOT_FOUND');
    if (current.status !== 'claimed') {
      return Promise.resolve({ acquired: false, record: clone(current) });
    }
    const next: CommandRecord = {
      ...current,
      dispatchAttemptId,
      dispatchAttempts: 1,
      dispatchedAt: now,
      status: 'dispatching',
      updatedAt: now,
    };
    this.#records.set(recordKey, next);
    return Promise.resolve({ acquired: true, record: clone(next) });
  }

  beginRecoveryDispatch(
    partition: JsonObject,
    businessCommandId: string,
    expectedUpdatedAt: string,
    dispatchAttemptId: string,
    now: string,
  ): Promise<{ readonly acquired: boolean; readonly record: CommandRecord }> {
    const recordKey = key(partition, businessCommandId);
    const current = this.#records.get(recordKey);
    if (current === undefined) throw new CommandRuntimeError('COMMAND_NOT_FOUND');
    if (
      current.updatedAt !== expectedUpdatedAt ||
      (current.status !== 'dispatching' && current.status !== 'reconciling')
    ) {
      return Promise.resolve({ acquired: false, record: clone(current) });
    }
    const next: CommandRecord = {
      ...current,
      dispatchAttemptId,
      dispatchAttempts: current.dispatchAttempts + 1,
      dispatchedAt: now,
      status: 'dispatching',
      updatedAt: now,
    };
    this.#records.set(recordKey, next);
    return Promise.resolve({ acquired: true, record: clone(next) });
  }

  commitOutcome(
    partition: JsonObject,
    businessCommandId: string,
    expectedDispatchAttemptId: string | undefined,
    outcome: CommandRecord,
  ): Promise<CommandRecord> {
    const recordKey = key(partition, businessCommandId);
    const current = this.#records.get(recordKey);
    if (current === undefined) throw new CommandRuntimeError('COMMAND_NOT_FOUND');
    if (
      expectedDispatchAttemptId !== undefined &&
      (current.status !== 'dispatching' || current.dispatchAttemptId !== expectedDispatchAttemptId)
    ) {
      throw new CommandRuntimeError('COMMAND_DISPATCH_FENCE_CONFLICT');
    }
    if (
      outcome.dispatchAttempts !== current.dispatchAttempts ||
      Date.parse(outcome.updatedAt) < Date.parse(current.updatedAt)
    ) {
      throw new CommandRuntimeError('COMMAND_OUTCOME_STALE');
    }
    if (
      current.inputDigest !== outcome.inputDigest ||
      current.logicalOperationKey !== outcome.logicalOperationKey ||
      current.businessCommandId !== outcome.businessCommandId
    ) {
      throw new CommandRuntimeError('COMMAND_DIGEST_CONFLICT');
    }
    if (current.status === 'succeeded' || current.status === 'rejected') {
      return Promise.resolve(clone(current));
    }
    this.#records.set(recordKey, clone(outcome));
    return Promise.resolve(clone(outcome));
  }
}
