import {
  digestJson,
  parseJsonObject,
  validateWireCheckpoint,
  type ArtifactIdentity,
  type JsonObject,
  type WireCheckpoint,
} from '@a2ui-mesh/contracts';
import type {
  ContentAddressedJson,
  GenerativeCompileContext,
  GenerativeCompileResult,
  NormalizeGenerativeUiRequest,
} from '@a2ui-mesh/generative-ui-core';
import { GenerativeUiValidationError } from '@a2ui-mesh/generative-ui-core';

/** G3 intentionally permits one repair after the initial candidate and never an open retry loop. */
export const G3_MAX_REPAIR_ATTEMPTS = 1 as const;

export interface GenerativeUiPublicationCompiler {
  compile(value: unknown): Promise<GenerativeCompileResult>;
  normalize(request: NormalizeGenerativeUiRequest): Promise<ContentAddressedJson<JsonObject>>;
}

export interface GenerativeUiCandidateRequest {
  readonly attempt: 0 | 1;
  readonly context: GenerativeCompileContext;
  readonly previousFailureCode?: string;
  readonly signal: AbortSignal;
}

export interface GenerativeUiCandidateProducer {
  produce(input: GenerativeUiCandidateRequest): Promise<ArtifactIdentity>;
}

export type GenerativeUiFallback =
  | {
      readonly mode: 'fixed_template' | 'last_known_good';
      readonly checkpoint: WireCheckpoint;
    }
  | {
      readonly mode: 'text_fallback';
      readonly text: string;
    };

export interface PrepareGenerativeUiPublicationInput {
  readonly actionManifest: ArtifactIdentity;
  readonly assistantMessageId: string;
  readonly bindingEvidence: ArtifactIdentity;
  readonly candidateProducer: GenerativeUiCandidateProducer;
  readonly context: GenerativeCompileContext;
  readonly fallback: GenerativeUiFallback;
  readonly historyEvidence: ArtifactIdentity;
  readonly isContextCurrent: (context: GenerativeCompileContext) => Promise<boolean>;
  readonly platformRunId: string;
  readonly signal: AbortSignal;
  readonly toolEvidence: readonly ArtifactIdentity[];
  readonly uiDataProjection: ArtifactIdentity;
}

export type GenerativeUiPublicationMode =
  'generated' | 'fixed_template' | 'last_known_good' | 'text_fallback';

export interface GenerativeUiPublicationEvidencePayload extends JsonObject {
  readonly publicationEvidenceVersion: '1';
}

export interface PreparedGenerativeUiPublication {
  readonly assistantMessageId: string;
  readonly checkpoint?: WireCheckpoint;
  readonly evidence: ContentAddressedJson<GenerativeUiPublicationEvidencePayload>;
  readonly mode: GenerativeUiPublicationMode;
  readonly text?: string;
}

export interface GenerativeUiAtomicPublisher {
  /** Must stage and commit atomically. A rejection must leave its current Surface untouched. */
  commit(input: {
    readonly checkpoint: WireCheckpoint;
    readonly evidence: ArtifactIdentity;
  }): Promise<void>;
}

export type GenerativeUiCommitResult =
  | { readonly status: 'committed'; readonly publication: PreparedGenerativeUiPublication }
  | {
      readonly status: 'last_known_good_retained';
      readonly lastKnownGood: PreparedGenerativeUiPublication;
      readonly rejectedEvidence: ArtifactIdentity;
    };

function identityJson(identity: ArtifactIdentity): JsonObject {
  return { ref: identity.ref, payloadDigest: identity.payloadDigest };
}

function failureCode(error: unknown): string {
  if (error instanceof GenerativeUiValidationError) return error.code;
  return 'CANDIDATE_PRODUCTION_FAILED';
}

async function evidenceArtifact(
  input: PrepareGenerativeUiPublicationInput,
  fields: JsonObject,
): Promise<ContentAddressedJson<GenerativeUiPublicationEvidencePayload>> {
  const payload = parseJsonObject({
    publicationEvidenceVersion: '1',
    platformRunId: input.platformRunId,
    assistantMessageId: input.assistantMessageId,
    context: input.context,
    actionManifest: identityJson(input.actionManifest),
    bindingEvidence: identityJson(input.bindingEvidence),
    uiDataProjection: identityJson(input.uiDataProjection),
    historyEvidence: identityJson(input.historyEvidence),
    toolEvidence: input.toolEvidence.map(identityJson),
    ...fields,
  }) as GenerativeUiPublicationEvidencePayload;
  return {
    ref: `urn:a2ui:generative-publication:${input.platformRunId}`,
    payloadDigest: await digestJson(payload),
    payload,
  };
}

/**
 * Coordinates candidate production, bounded repair and complete-checkpoint preparation.
 *
 * This class never emits a public event itself. Callers receive either one fully validated
 * cumulative Checkpoint or a pre-authorized fallback, so rejected candidates cannot leak a
 * partial component graph to AG-UI history or a Renderer.
 */
export class GenerativeUiPublicationCoordinator {
  readonly #compiler: GenerativeUiPublicationCompiler;

  constructor(compiler: GenerativeUiPublicationCompiler) {
    this.#compiler = compiler;
  }

  async prepare(
    input: PrepareGenerativeUiPublicationInput,
  ): Promise<PreparedGenerativeUiPublication> {
    const failures: string[] = [];
    for (const attempt of [0, 1] as const) {
      if (!(await input.isContextCurrent(input.context))) {
        failures.push('ORCHESTRATION_STATE_DRIFT');
        break;
      }
      try {
        const previousFailureCode = failures.at(-1);
        const candidate = await input.candidateProducer.produce({
          attempt,
          context: input.context,
          ...(previousFailureCode === undefined ? {} : { previousFailureCode }),
          signal: input.signal,
        });
        const validatedInput = await this.#compiler.normalize({
          actionManifest: input.actionManifest,
          bindingEvidence: input.bindingEvidence,
          candidate,
          context: input.context,
          uiDataProjection: input.uiDataProjection,
        });
        const compiled = await this.#compiler.compile(validatedInput);
        const checkpoint = await validateWireCheckpoint(compiled.checkpoint);
        if (!(await input.isContextCurrent(input.context))) {
          failures.push('ORCHESTRATION_STATE_DRIFT');
          break;
        }
        const evidence = await evidenceArtifact(input, {
          mode: 'generated',
          repairCount: attempt,
          candidate: identityJson(candidate),
          validatedCompileInput: identityJson(compiled.validatedInput),
          checkpointDigest: checkpoint.checkpointDigest,
          failureCodes: failures,
        });
        return {
          assistantMessageId: input.assistantMessageId,
          checkpoint,
          evidence,
          mode: 'generated',
        };
      } catch (error) {
        if (input.signal.aborted) throw error;
        failures.push(failureCode(error));
      }
    }
    return this.#fallback(input, failures);
  }

  async #fallback(
    input: PrepareGenerativeUiPublicationInput,
    failureCodes: readonly string[],
  ): Promise<PreparedGenerativeUiPublication> {
    if (input.fallback.mode === 'text_fallback') {
      if (input.fallback.text.length === 0) {
        throw new GenerativeUiValidationError('TEXT_FALLBACK_EMPTY');
      }
      const evidence = await evidenceArtifact(input, {
        mode: input.fallback.mode,
        repairCount: Math.min(G3_MAX_REPAIR_ATTEMPTS, Math.max(0, failureCodes.length - 1)),
        failureCodes: [...failureCodes],
        textDigest: await digestJson(input.fallback.text),
      });
      return {
        assistantMessageId: input.assistantMessageId,
        evidence,
        mode: input.fallback.mode,
        text: input.fallback.text,
      };
    }
    const checkpoint = await validateWireCheckpoint(input.fallback.checkpoint);
    const evidence = await evidenceArtifact(input, {
      mode: input.fallback.mode,
      repairCount: Math.min(G3_MAX_REPAIR_ATTEMPTS, Math.max(0, failureCodes.length - 1)),
      failureCodes: [...failureCodes],
      checkpointDigest: checkpoint.checkpointDigest,
    });
    return {
      assistantMessageId: input.assistantMessageId,
      checkpoint,
      evidence,
      mode: input.fallback.mode,
    };
  }
}

/** Host-side commit helper used by tests and adapters to preserve the last-known-good Surface. */
export async function commitGenerativeUiPublication(
  publication: PreparedGenerativeUiPublication,
  publisher: GenerativeUiAtomicPublisher,
  lastKnownGood?: PreparedGenerativeUiPublication,
): Promise<GenerativeUiCommitResult> {
  if (publication.checkpoint === undefined) {
    return { status: 'committed', publication };
  }
  try {
    await publisher.commit({
      checkpoint: publication.checkpoint,
      evidence: publication.evidence,
    });
    return { status: 'committed', publication };
  } catch (error) {
    if (lastKnownGood === undefined) throw error;
    return {
      status: 'last_known_good_retained',
      lastKnownGood,
      rejectedEvidence: publication.evidence,
    };
  }
}
