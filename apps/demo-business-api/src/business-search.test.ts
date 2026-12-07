import { describe, expect, it } from 'vitest';

import { executeBusinessSearch, validateBusinessSearchQuery } from './business-search.js';

function query(overrides: Record<string, unknown> = {}) {
  return {
    entity: 'user',
    filters: [],
    select: ['userId', 'displayName', 'status', 'createdAt', 'email'],
    sort: [{ field: 'createdAt', direction: 'asc' }],
    page: 1,
    limit: 10,
    aggregations: [],
    ...overrides,
  };
}

describe('Demo Business Search contract', () => {
  it('filters one calendar date without leaking adjacent days', () => {
    const result = executeBusinessSearch(
      validateBusinessSearchQuery(
        query({ filters: [{ field: 'createdAt', operator: 'on_date', value: '2026-08-07' }] }),
      ),
    );
    expect(result.total).toBe(1);
    expect(result.rows[0]?.['createdAt']).toBe('2026-08-07');
  });

  it('combines name/status/range filters and projects only selected fields', () => {
    const result = executeBusinessSearch(
      validateBusinessSearchQuery(
        query({
          filters: [
            { field: 'displayName', operator: 'contains', value: '演示用户0' },
            { field: 'status', operator: 'eq', value: 'enabled' },
            {
              field: 'createdAt',
              operator: 'between',
              value: { from: '2026-08-07', to: '2026-08-10' },
            },
          ],
          select: ['displayName', 'email'],
        }),
      ),
    );
    expect(result.rows).toEqual([
      { displayName: '演示用户07', email: 'demo07@example.com' },
      { displayName: '演示用户08', email: 'demo08@example.com' },
    ]);
  });

  it('computes aggregation from the complete filtered result before pagination', () => {
    const result = executeBusinessSearch(
      validateBusinessSearchQuery(
        query({
          filters: [{ field: 'createdAt', operator: 'gte', value: '2026-08-01' }],
          limit: 2,
          aggregations: [
            { alias: 'totalUsers', operation: 'count' },
            { alias: 'byStatus', operation: 'group_count', field: 'status' },
          ],
        }),
      ),
    );
    expect(result.rows).toHaveLength(2);
    expect(result.aggregations).toEqual({
      totalUsers: 16,
      byStatus: { enabled: 11, disabled: 5 },
    });
  });

  it.each([
    ['unknown field', query({ select: ['passwordHash'] }), 'SEARCH_FIELD_NOT_ALLOWED'],
    [
      'extra server field',
      query({ endpoint: 'https://evil.example' }),
      'SEARCH_QUERY_ADDITIONAL_PROPERTY',
    ],
    [
      'invalid range',
      query({
        filters: [
          {
            field: 'createdAt',
            operator: 'between',
            value: { from: '2026-08-10', to: '2026-08-07' },
          },
        ],
      }),
      'SEARCH_RANGE_INVALID',
    ],
  ])('rejects %s', (_label, input, reasonCode) => {
    expect(() => validateBusinessSearchQuery(input)).toThrow(reasonCode);
  });
});
