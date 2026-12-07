import { describe, expect, it } from 'vitest';
import { digestJson, parseJsonObject } from '@a2ui-mesh/contracts';

import { createDemoPresentationContracts } from './index.js';

describe('Demo presentation contracts', () => {
  it('returns valid content-addressed envelopes and fresh payloads', async () => {
    const first = await createDemoPresentationContracts();
    const second = await createDemoPresentationContracts();

    expect(first.themes[0].payloadDigest).toBe(
      await digestJson(parseJsonObject(first.themes[0].payload)),
    );
    expect(first.localizations[0].payloadDigest).toBe(
      await digestJson(parseJsonObject(first.localizations[0].payload)),
    );
    expect(first.themes[0].payload).not.toBe(second.themes[0].payload);
    expect(first.localizations[0].payload).not.toBe(second.localizations[0].payload);
  });
});
