import {
  canonicalizeJson,
  digestJson,
  parseJsonValue,
  sha256Hex,
  type JsonObject,
  type JsonValue,
} from '@a2ui-mesh/contracts';

import { createEnvelope, jsonByteLength } from './artifacts.js';
import type {
  AuthorizedProviderRequest,
  ModelEgressReceipt,
  ModelEgressTransport,
  ModelOutputKind,
  ProviderTransportResult,
} from './types.js';

export interface DeterministicProviderResponse {
  readonly candidate?: { readonly content: JsonValue; readonly outputKind: ModelOutputKind };
  readonly chunks?: readonly Uint8Array[];
  readonly outcome: ProviderTransportResult['outcome'];
}

export type DeterministicProviderHandler = (
  providerPayload: JsonObject,
  signal: AbortSignal,
) => Promise<DeterministicProviderResponse>;

export function serializeProviderPayload(request: AuthorizedProviderRequest): JsonObject {
  return {
    messages: request.modelInput.payload.messages,
    modelId: request.profile.payload.modelId,
    outputSchema: request.modelInput.payload.outputSchema ?? null,
    purpose: request.modelInput.payload.purpose,
    systemInstructions: [...request.trustedPrompt.payload.systemInstructions],
  };
}

export class DeterministicModelEgressTransport implements ModelEgressTransport {
  readonly #handler: DeterministicProviderHandler;
  readonly #now: () => Date;

  constructor(handler: DeterministicProviderHandler, now: () => Date) {
    this.#handler = handler;
    this.#now = now;
  }

  async execute(request: AuthorizedProviderRequest): Promise<ProviderTransportResult> {
    const providerPayload = serializeProviderPayload(request);
    const providerRequestDigest = await digestJson(providerPayload);
    const response = await this.#handler(providerPayload, request.abortSignal);
    const completed = response.outcome === 'completed' && response.candidate !== undefined;
    const outcome = completed ? 'accepted' : 'failed';
    const egressReceipt: ModelEgressReceipt = await createEnvelope('model-egress-receipt', {
      agentExecutionProfilePayloadDigest: request.profile.payloadDigest,
      attemptId: request.routing.attemptId,
      classificationCounts: request.routing.classificationCounts,
      egressAuthorizationId: request.routing.egressAuthorizationId,
      executionRegion: request.profile.payload.executionRegion,
      modelDataPolicyPayloadDigest: request.modelInput.payload.modelDataPolicyPayloadDigest,
      modelInputPayloadDigest: request.modelInput.payloadDigest,
      occurredAt: this.#now().toISOString(),
      outcome,
      partitionDigest: request.routing.partitionDigest,
      platformRunId: request.routing.platformRunId,
      providerRequestDigest,
      requestBytes: jsonByteLength(providerPayload),
      resolvedModelId: request.profile.payload.modelId,
      resolvedProviderId: request.profile.payload.providerId,
      sourceProjectionPayloadDigests: request.modelInput.payload.sourceProjectionPayloadDigests,
    });
    if (!completed || response.candidate === undefined) {
      return {
        egressReceipt,
        outcome: response.outcome === 'completed' ? 'provider_error' : response.outcome,
        providerRequestDigest,
      };
    }
    const normalizedCandidate = parseJsonValue(response.candidate.content);
    const providerResponseDigest = await sha256Hex(
      canonicalizeJson({
        candidate: normalizedCandidate,
        chunks: (response.chunks ?? []).map((bytes) => Array.from(bytes)),
        outputKind: response.candidate.outputKind,
      }),
    );
    return {
      candidate: { ...response.candidate, content: normalizedCandidate },
      chunks: response.chunks ?? [],
      egressReceipt,
      outcome: 'completed',
      providerRequestDigest,
      providerResponseDigest,
    };
  }
}
