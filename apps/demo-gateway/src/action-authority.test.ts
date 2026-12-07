import { describe, expect, it } from 'vitest';

import type { WireCheckpoint } from '@a2ui-mesh/contracts';

import { assertCurrentActionAuthority } from './scaffold-gateway.js';

const checkpoint: WireCheckpoint = {
  catalogId: 'catalog',
  checkpointDigest: 'a'.repeat(64),
  operations: [],
  surfaceEpoch: 1,
  surfaceId: 'surface-1',
  surfaceRevision: 3,
};
const authority = {
  allowedActions: ['order.submit'],
  checkpointDigest: checkpoint.checkpointDigest,
  stateVersion: 3,
  surfaceId: checkpoint.surfaceId,
  surfaceRevision: checkpoint.surfaceRevision,
  taskId: 'food-order:thread-1',
};
const action = {
  context: {},
  name: 'order.submit',
  sourceComponentId: 'critical-action',
  surfaceId: 'surface-1',
  timestamp: '2026-08-16T00:00:00.000Z',
};

describe('dynamic action authority', () => {
  it('accepts only the current task, checkpoint and allowlisted Action', () => {
    expect(() =>
      assertCurrentActionAuthority({
        action,
        actual: { ...authority },
        checkpoint,
        expected: authority,
        threadId: 'thread-1',
      }),
    ).not.toThrow();
    expect(() =>
      assertCurrentActionAuthority({
        action,
        actual: { ...authority, surfaceRevision: 2 },
        checkpoint,
        expected: authority,
        threadId: 'thread-1',
      }),
    ).toThrow('ACTION_AUTHORITY_STALE');
    expect(() =>
      assertCurrentActionAuthority({
        action,
        actual: authority,
        checkpoint,
        expected: authority,
        threadId: 'another-task',
      }),
    ).toThrow('ACTION_SURFACE_STALE');
    expect(() =>
      assertCurrentActionAuthority({
        action: { ...action, name: 'payment.open' },
        actual: authority,
        checkpoint,
        expected: authority,
        threadId: 'thread-1',
      }),
    ).toThrow('ACTION_NOT_ALLOWED');
  });
});
