import {
  digestCheckpointOperations,
  type A2uiServerMessage,
  type ArtifactIdentity,
  type JsonObject,
  type WireCheckpoint,
} from '@a2ui-mesh/contracts';
import {
  GenerativeUiValidationError,
  contentAddressJson,
  type ContentAddressedJson,
  type GenerativeCompileContext,
  type GenerativeCompileResult,
  type NormalizeGenerativeUiRequest,
} from '@a2ui-mesh/generative-ui-core';
import { describe, expect, it, vi } from 'vitest';

import {
  GenerativeUiPublicationCoordinator,
  commitGenerativeUiPublication,
  type GenerativeUiPublicationCompiler,
  type PrepareGenerativeUiPublicationInput,
} from './generative-publication.js';

const context: GenerativeCompileContext = {
  orchestrationState: 'RESULT_READY',
  registrationId: 'customer-search-v1',
  scenarioSessionId: 'session-1',
  stateVersion: 4,
  subjectAuthorizationScopePayloadDigest: '1'.repeat(64),
  surfaceEpoch: 1,
  surfaceId: 'surface-search',
  surfaceRevision: 4,
};

function identity(name: string, marker: string): ArtifactIdentity {
  return { ref: `urn:test:${name}`, payloadDigest: marker.repeat(64) };
}

async function checkpoint(revision: number, message: string): Promise<WireCheckpoint> {
  const operations: A2uiServerMessage[] = [
    {
      version: 'v0.9',
      createSurface: {
        surfaceId: context.surfaceId,
        catalogId: 'urn:test:catalog',
        sendDataModel: false,
      },
    },
    {
      version: 'v0.9',
      updateComponents: {
        surfaceId: context.surfaceId,
        components: [{ id: 'message', component: 'Text', text: { path: '/message' } }],
      },
    },
    {
      version: 'v0.9',
      updateDataModel: { surfaceId: context.surfaceId, path: '/', value: { message } },
    },
  ];
  return {
    surfaceId: context.surfaceId,
    catalogId: 'urn:test:catalog',
    surfaceEpoch: 1,
    surfaceRevision: revision,
    checkpointDigest: await digestCheckpointOperations(operations),
    operations,
  };
}

class FakeCompiler implements GenerativeUiPublicationCompiler {
  readonly #checkpoint: WireCheckpoint;
  readonly #failures: Readonly<Record<string, string>>;

  constructor(checkpointValue: WireCheckpoint, failures: Readonly<Record<string, string>> = {}) {
    this.#checkpoint = checkpointValue;
    this.#failures = failures;
  }

  async normalize(
    request: NormalizeGenerativeUiRequest,
  ): Promise<ContentAddressedJson<JsonObject>> {
    const code = this.#failures[request.candidate.ref];
    if (code !== undefined) throw new GenerativeUiValidationError(code);
    return (await contentAddressJson('urn:test:validated-input', {
      validatedGenerativeCompileInputVersion: '1',
      candidate: request.candidate,
      context: request.context,
    })) as ContentAddressedJson<JsonObject>;
  }

  compile(value: unknown): Promise<GenerativeCompileResult> {
    return Promise.resolve({
      checkpoint: this.#checkpoint,
      validatedInput: value as GenerativeCompileResult['validatedInput'],
    });
  }
}

async function baseInput(
  overrides: Partial<PrepareGenerativeUiPublicationInput> = {},
): Promise<PrepareGenerativeUiPublicationInput> {
  return {
    actionManifest: identity('action-manifest', '2'),
    assistantMessageId: 'assistant-1',
    bindingEvidence: identity('binding-evidence', '3'),
    candidateProducer: { produce: () => Promise.resolve(identity('candidate-good', '4')) },
    context,
    fallback: { mode: 'fixed_template', checkpoint: await checkpoint(4, 'fixed fallback') },
    historyEvidence: identity('history-head', '5'),
    isContextCurrent: () => Promise.resolve(true),
    platformRunId: 'run-1',
    signal: new AbortController().signal,
    toolEvidence: [identity('read-receipt', '6')],
    uiDataProjection: identity('ui-data-projection', '7'),
    ...overrides,
  };
}

describe('GenerativeUiPublicationCoordinator', () => {
  for (const [label, code] of [
    ['schema', 'PLAN_SHAPE_INVALID'],
    ['graph', 'PLAN_CHILD_DANGLING'],
    ['binding', 'PLAN_BINDING_NOT_AUTHORIZED'],
    ['action', 'PLAN_ACTION_NOT_AUTHORIZED'],
  ] as const) {
    it(`repairs one invalid ${label} candidate and publishes only the accepted checkpoint`, async () => {
      const generated = await checkpoint(4, `${label} repaired`);
      const bad = identity(`candidate-bad-${label}`, '8');
      const good = identity(`candidate-good-${label}`, '9');
      const requests: { attempt: number; previousFailureCode?: string }[] = [];
      const coordinator = new GenerativeUiPublicationCoordinator(
        new FakeCompiler(generated, { [bad.ref]: code }),
      );
      const result = await coordinator.prepare(
        await baseInput({
          candidateProducer: {
            produce: (request) => {
              requests.push({
                attempt: request.attempt,
                ...(request.previousFailureCode === undefined
                  ? {}
                  : { previousFailureCode: request.previousFailureCode }),
              });
              return Promise.resolve(request.attempt === 0 ? bad : good);
            },
          },
        }),
      );

      expect(requests).toEqual([{ attempt: 0 }, { attempt: 1, previousFailureCode: code }]);
      expect(result.mode).toBe('generated');
      expect(result.checkpoint?.checkpointDigest).toBe(generated.checkpointDigest);
      expect(result.evidence.payload).toMatchObject({
        candidate: good,
        checkpointDigest: generated.checkpointDigest,
        failureCodes: [code],
        repairCount: 1,
      });
      expect(JSON.stringify(result.evidence.payload)).not.toContain(bad.ref);
    });
  }

  it('exhausts exactly one repair and returns a complete fixed fallback', async () => {
    const fallback = await checkpoint(4, 'safe fallback');
    const bad0 = identity('candidate-bad-0', 'a');
    const bad1 = identity('candidate-bad-1', 'b');
    const produce = vi.fn().mockResolvedValueOnce(bad0).mockResolvedValueOnce(bad1);
    const coordinator = new GenerativeUiPublicationCoordinator(
      new FakeCompiler(await checkpoint(4, 'never public'), {
        [bad0.ref]: 'PLAN_SHAPE_INVALID',
        [bad1.ref]: 'PLAN_ACTION_NOT_AUTHORIZED',
      }),
    );

    const result = await coordinator.prepare(
      await baseInput({
        candidateProducer: { produce },
        fallback: { mode: 'fixed_template', checkpoint: fallback },
      }),
    );

    expect(produce).toHaveBeenCalledTimes(2);
    expect(result.mode).toBe('fixed_template');
    expect(result.checkpoint?.checkpointDigest).toBe(fallback.checkpointDigest);
    expect(result.evidence.payload).toMatchObject({
      failureCodes: ['PLAN_SHAPE_INVALID', 'PLAN_ACTION_NOT_AUTHORIZED'],
      repairCount: 1,
    });
    expect(result.evidence.payload).not.toHaveProperty('candidate');
  });

  it('fails closed to text when orchestration state drifts before publication', async () => {
    const current = vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const produce = vi.fn().mockResolvedValue(identity('candidate-good', 'c'));
    const coordinator = new GenerativeUiPublicationCoordinator(
      new FakeCompiler(await checkpoint(4, 'stale generated result')),
    );
    const result = await coordinator.prepare(
      await baseInput({
        candidateProducer: { produce },
        fallback: { mode: 'text_fallback', text: '页面状态已变化，请重新查询。' },
        isContextCurrent: current,
      }),
    );

    expect(produce).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({ mode: 'text_fallback', text: '页面状态已变化，请重新查询。' });
    expect(result.checkpoint).toBeUndefined();
    expect(result.evidence.payload).toMatchObject({
      failureCodes: ['ORCHESTRATION_STATE_DRIFT'],
    });
  });

  it('is deterministic across reconnect preparation with identical evidence', async () => {
    const coordinator = new GenerativeUiPublicationCoordinator(
      new FakeCompiler(await checkpoint(4, 'generated result')),
    );
    const input = await baseInput();
    const first = await coordinator.prepare(input);
    const replay = await coordinator.prepare(input);
    expect(replay).toEqual(first);
  });
});

describe('commitGenerativeUiPublication', () => {
  for (const failure of ['mount', 'apply', 'swap'] as const) {
    it(`retains the last-known-good Surface after ${failure} failure`, async () => {
      const coordinator = new GenerativeUiPublicationCoordinator(
        new FakeCompiler(await checkpoint(5, 'new generated result')),
      );
      const generated = await coordinator.prepare(await baseInput());
      const lastKnownGood = await new GenerativeUiPublicationCoordinator(
        new FakeCompiler(await checkpoint(4, 'last known good')),
      ).prepare(await baseInput({ platformRunId: 'run-lkg' }));
      const result = await commitGenerativeUiPublication(
        generated,
        { commit: () => Promise.reject(new Error(`${failure} failed`)) },
        lastKnownGood,
      );

      expect(result).toEqual({
        status: 'last_known_good_retained',
        lastKnownGood,
        rejectedEvidence: generated.evidence,
      });
    });
  }

  it('commits a complete generated checkpoint with its exact evidence identity', async () => {
    const publication = await new GenerativeUiPublicationCoordinator(
      new FakeCompiler(await checkpoint(5, 'new generated result')),
    ).prepare(await baseInput());
    const commit = vi.fn().mockResolvedValue(undefined);
    await expect(commitGenerativeUiPublication(publication, { commit })).resolves.toEqual({
      status: 'committed',
      publication,
    });
    expect(commit).toHaveBeenCalledWith({
      checkpoint: publication.checkpoint,
      evidence: publication.evidence,
    });
  });
});
