import { describe, expect, it } from 'vitest';

import { CommandRuntime } from './runtime.js';
import { MemoryCommandStore } from './store.js';
import type { CommandPort } from './types.js';

class Ids {
  #value = 0;
  next(): string {
    this.#value += 1;
    return `dispatch-${this.#value}`;
  }
}

const partition = { environment: 'test', tenantId: 'tenant-1' };
const request = {
  actionId: 'order.submit',
  commandNamespace: 'food-order/order',
  input: { quoteRef: 'quote:1', quoteVersion: 'v1' },
  logicalOperationKey: 'logical-1',
  partition,
  queryToolId: 'order.get_by_command_id@1',
  scenarioSessionId: 'session-1',
  toolId: 'order.create_with_payment_attempt@1',
};

function runtime() {
  return new CommandRuntime({
    clock: { now: () => new Date('2026-08-14T00:00:00.000Z') },
    idGenerator: new Ids(),
    store: new MemoryCommandStore(),
  });
}

describe('CommandRuntime', () => {
  it('claims one stable business command and rejects conflicting input', async () => {
    const commands = runtime();
    const first = await commands.claim(request);
    const duplicate = await commands.claim(request);
    expect(first.created).toBe(true);
    expect(duplicate.created).toBe(false);
    expect(duplicate.record.businessCommandId).toBe(first.record.businessCommandId);
    await expect(
      commands.claim({ ...request, input: { quoteRef: 'quote:2', quoteVersion: 'v1' } }),
    ).rejects.toMatchObject({ code: 'COMMAND_DIGEST_CONFLICT' });
  });

  it('dispatches a duplicate only once and persists the terminal result', async () => {
    const commands = runtime();
    const claim = await commands.claim(request);
    let calls = 0;
    const port: CommandPort = {
      dispatch: () => {
        calls += 1;
        return Promise.resolve({ result: { orderRef: 'order:1' }, status: 'succeeded' });
      },
      query: () => Promise.resolve({ status: 'pending' }),
    };
    const first = await commands.dispatch(claim.record, port);
    const second = await commands.dispatch(first, port);
    expect(first.status).toBe('succeeded');
    expect(second).toEqual(first);
    expect(calls).toBe(1);
  });

  it('recovers a lost response by querying the original command id', async () => {
    const commands = runtime();
    const claim = await commands.claim(request);
    let dispatchedId = '';
    const port: CommandPort = {
      dispatch: ({ businessCommandId }) => {
        dispatchedId = businessCommandId;
        throw new Error('response lost');
      },
      query: ({ businessCommandId }) =>
        Promise.resolve({
          result: { orderRef: `order:${businessCommandId.slice(0, 8)}` },
          status: 'succeeded',
        }),
    };
    const unknown = await commands.dispatch(claim.record, port);
    expect(unknown).toMatchObject({ status: 'reconciling' });
    const recovered = await commands.reconcile(unknown, port);
    expect(recovered).toMatchObject({ status: 'succeeded' });
    expect(recovered.businessCommandId).toBe(dispatchedId);
  });

  it('keeps pending and rejected outcomes deterministic', async () => {
    const commands = runtime();
    const claim = await commands.claim(request);
    const port: CommandPort = {
      dispatch: () => Promise.reject(new Error('timeout')),
      query: () => Promise.resolve({ status: 'pending' }),
    };
    const pending = await commands.dispatch(claim.record, port);
    expect((await commands.reconcile(pending, port)).status).toBe('reconciling');
    const rejected = await commands.reconcile(pending, {
      ...port,
      query: () => Promise.resolve({ code: 'QUOTE_STALE', status: 'rejected' }),
    });
    expect(rejected).toMatchObject({ rejectionCode: 'QUOTE_STALE', status: 'rejected' });
  });

  it('fails closed for malformed claims and query transport failures', async () => {
    const commands = runtime();
    await expect(commands.claim({ ...request, actionId: '' })).rejects.toMatchObject({
      code: 'COMMAND_INPUT_INVALID',
    });
    const claim = await commands.claim(request);
    const unknown = await commands.dispatch(claim.record, {
      dispatch: () => Promise.reject(new Error('dispatch lost')),
      query: () => Promise.reject(new Error('query unavailable')),
    });
    expect(unknown.status).toBe('reconciling');
    const stillUnknown = await commands.reconcile(unknown, {
      dispatch: () => Promise.reject(new Error('must not dispatch')),
      query: () => Promise.reject(new Error('query unavailable')),
    });
    expect(stillUnknown).toMatchObject({ failureCode: 'Error', status: 'reconciling' });
  });

  it('returns stored terminal state when a stale caller retries the original claim', async () => {
    const commands = runtime();
    const claim = await commands.claim(request);
    const port: CommandPort = {
      dispatch: () => Promise.resolve({ result: { orderRef: 'order:1' }, status: 'succeeded' }),
      query: () => Promise.resolve({ status: 'pending' }),
    };
    const terminal = await commands.dispatch(claim.record, port);
    expect(await commands.dispatch(claim.record, port)).toEqual(terminal);
    expect(await commands.get(partition, terminal.businessCommandId)).toEqual(terminal);
    expect(await commands.get(partition, 'missing')).toBeUndefined();
  });

  it('enforces store dispatch fencing and identity consistency', async () => {
    const store = new MemoryCommandStore();
    await expect(async () =>
      store.beginDispatch(partition, 'missing', 'attempt-1', '2026-08-14T00:00:00.000Z'),
    ).rejects.toMatchObject({ code: 'COMMAND_NOT_FOUND' });
    const commands = new CommandRuntime({
      clock: { now: () => new Date('2026-08-14T00:00:00.000Z') },
      idGenerator: new Ids(),
      store,
    });
    const claim = await commands.claim(request);
    const begun = await store.beginDispatch(
      partition,
      claim.record.businessCommandId,
      'attempt-1',
      '2026-08-14T00:00:00.000Z',
    );
    await expect(async () =>
      store.commitOutcome(partition, claim.record.businessCommandId, 'wrong-attempt', begun.record),
    ).rejects.toMatchObject({ code: 'COMMAND_DISPATCH_FENCE_CONFLICT' });
    await expect(async () =>
      store.commitOutcome(partition, 'missing', undefined, begun.record),
    ).rejects.toMatchObject({ code: 'COMMAND_NOT_FOUND' });
  });

  it('takes over a crashed pre-dispatch attempt only after a strong not-found query', async () => {
    const store = new MemoryCommandStore();
    const commands = new CommandRuntime({
      clock: { now: () => new Date('2026-08-14T00:00:00.000Z') },
      idGenerator: new Ids(),
      store,
    });
    const claim = await commands.claim(request);
    const crashed = await store.beginDispatch(
      partition,
      claim.record.businessCommandId,
      'crashed-attempt',
      '2026-08-13T23:59:00.000Z',
    );
    let dispatches = 0;
    const recovered = await commands.reconcile(crashed.record, {
      dispatch: () => {
        dispatches += 1;
        return Promise.resolve({ result: { orderRef: 'order:1' }, status: 'succeeded' });
      },
      idempotentRedispatchAfterNotFound: true,
      query: () => Promise.resolve({ status: 'not_found' }),
      queryConsistency: 'strong',
    });
    expect(recovered).toMatchObject({ dispatchAttempts: 2, status: 'succeeded' });
    expect(dispatches).toBe(1);
  });

  it('does not let a stale reconciliation overwrite a newer recovery dispatch fence', async () => {
    const store = new MemoryCommandStore();
    const commands = new CommandRuntime({
      clock: { now: () => new Date('2026-08-14T00:00:00.000Z') },
      idGenerator: new Ids(),
      store,
    });
    const claim = await commands.claim(request);
    const first = await store.beginDispatch(
      partition,
      claim.record.businessCommandId,
      'attempt-1',
      '2026-08-14T00:00:01.000Z',
    );
    if (first.record.status !== 'dispatching') throw new Error('dispatch was not acquired');
    const reconciling = {
      ...first.record,
      failureCode: 'COMMAND_PENDING',
      operationRef: `command:${first.record.businessCommandId}`,
      status: 'reconciling' as const,
      updatedAt: '2026-08-14T00:00:02.000Z',
    };
    const stale = await store.commitOutcome(
      partition,
      claim.record.businessCommandId,
      'attempt-1',
      reconciling,
    );
    const recovery = await store.beginRecoveryDispatch(
      partition,
      claim.record.businessCommandId,
      stale.updatedAt,
      'attempt-2',
      '2026-08-14T00:00:03.000Z',
    );
    expect(recovery).toMatchObject({
      acquired: true,
      record: { dispatchAttemptId: 'attempt-2', dispatchAttempts: 2, status: 'dispatching' },
    });

    await expect(async () =>
      store.commitOutcome(partition, claim.record.businessCommandId, undefined, {
        ...stale,
        updatedAt: '2026-08-14T00:00:04.000Z',
      }),
    ).rejects.toMatchObject({ code: 'COMMAND_OUTCOME_STALE' });
    await expect(store.get(partition, claim.record.businessCommandId)).resolves.toMatchObject({
      dispatchAttemptId: 'attempt-2',
      dispatchAttempts: 2,
      status: 'dispatching',
    });
  });
});
