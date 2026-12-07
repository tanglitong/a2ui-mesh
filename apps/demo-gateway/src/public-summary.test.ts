import { describe, expect, it } from 'vitest';

import { createEvidenceBoundPublicSummary } from './public-summary.js';

const toolInvocation = {
  payloadDigest: 'a'.repeat(64),
  ref: 'urn:test:business-search-invocation',
};

describe('evidence-bound public summary', () => {
  it('uses the authoritative total rather than the projected sample length', async () => {
    const summary = await createEvidenceBoundPublicSummary({
      normalizedInput: { entity: 'user', limit: 5 },
      toolId: 'business.search',
      toolInvocation,
      uiData: {
        aggregations: { enabled: 17 },
        entity: 'user',
        limit: 5,
        page: 1,
        rows: [{ displayName: '演示用户01' }, { displayName: '演示用户02' }],
        total: 17,
      },
    });
    expect(summary.publicText).toBe('查询完成，共找到 17 条用户数据。');
    expect(summary.publicText).not.toContain('2 条');
    expect(summary.evidence.ref).toContain(summary.evidence.payloadDigest);
  });

  it('fails closed when the authorized projection has no exact total', async () => {
    await expect(
      createEvidenceBoundPublicSummary({
        normalizedInput: { entity: 'user' },
        toolId: 'business.search',
        toolInvocation,
        uiData: { entity: 'user', rows: [] },
      }),
    ).rejects.toThrow('PUBLIC_SUMMARY_SOURCE_INVALID');
  });
});
