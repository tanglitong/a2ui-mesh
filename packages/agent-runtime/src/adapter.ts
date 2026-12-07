import { canonicalizeJson, digestJson, parseJsonValue } from '@a2ui-mesh/contracts';

import { verifyEnvelope } from './artifacts.js';
import { AgentRuntimeError } from './errors.js';
import type {
  AgentCapabilities,
  AgentRunControlContext,
  AgentRunInput,
  AgentTransportEvidence,
  AuthorizedProviderRequest,
  CancelResult,
  CertifiedAgentAdapter,
  ModelEgressTransport,
  ProviderTransportResult,
  QuarantinedAgentEvent,
  RegisteredAgentExecutionProfile,
  TrustedPromptBundle,
} from './types.js';

function controlKey(control: AgentRunControlContext): string {
  return `${control.platformRunId}\u0000${control.attemptId}`;
}

export interface DirectProviderAdapterOptions {
  readonly profile: RegisteredAgentExecutionProfile;
  readonly resolvePrompt: (payloadDigest: string) => Promise<TrustedPromptBundle | undefined>;
  readonly transport: ModelEgressTransport;
}

export class DirectProviderAdapter implements CertifiedAgentAdapter {
  readonly #active = new Map<string, AbortController>();
  readonly #evidence = new Map<string, AgentTransportEvidence>();
  readonly #profile: RegisteredAgentExecutionProfile;
  readonly #resolvePrompt: DirectProviderAdapterOptions['resolvePrompt'];
  readonly #terminal = new Set<string>();
  readonly #transport: ModelEgressTransport;

  constructor(options: DirectProviderAdapterOptions) {
    this.#profile = options.profile;
    this.#resolvePrompt = options.resolvePrompt;
    this.#transport = options.transport;
  }

  capabilities(): AgentCapabilities {
    return {
      cancellation: true,
      durableResume: false,
      interrupts: false,
      providerStreaming: true,
      publicTextStreaming: 'buffer_until_accepted',
      structuredOutput: true,
      toolCalling: true,
    };
  }

  async *run(input: AgentRunInput): AsyncIterable<QuarantinedAgentEvent> {
    const key = controlKey(input.control);
    const controller = new AbortController();
    const abort = (): void => controller.abort(input.abortSignal.reason);
    input.abortSignal.addEventListener('abort', abort, { once: true });
    if (input.abortSignal.aborted) abort();
    this.#active.set(key, controller);
    try {
      const prompt = await this.#resolvePrompt(
        input.modelInput.payload.trustedPromptBundlePayloadDigest,
      );
      if (prompt === undefined) throw new AgentRuntimeError('PROMPT_NOT_FOUND');
      await verifyEnvelope(prompt);
      const request: AuthorizedProviderRequest = {
        abortSignal: controller.signal,
        modelInput: input.modelInput,
        profile: this.#profile,
        routing: {
          attemptId: input.control.attemptId,
          classificationCounts: input.control.classificationCounts,
          egressAuthorizationId: input.modelInput.payload.egressAuthorizationId,
          partitionDigest: await digestJson(input.control.partition),
          platformRunId: input.control.platformRunId,
        },
        trustedPrompt: prompt,
      };
      const result = await this.#transport.execute(request);
      await this.#validateTransportResult(input, result);
      this.#evidence.set(key, { result });
      if (result.outcome === 'completed') {
        for (const bytes of result.chunks)
          yield { bytes: new Uint8Array(bytes), type: 'provider_chunk' };
        switch (result.candidate.outputKind) {
          case 'text':
            break;
          case 'structured_candidate':
            yield { type: 'structured_candidate', value: result.candidate.content };
            break;
          case 'tool_candidate':
            yield { type: 'tool_candidate', value: result.candidate.content };
            break;
          case 'interrupt_candidate':
            yield { type: 'interrupt_candidate', value: result.candidate.content };
            break;
        }
        yield { outcome: 'success', type: 'adapter_terminal' };
      } else {
        yield {
          outcome: result.outcome === 'cancelled' ? 'cancelled' : 'error',
          type: 'adapter_terminal',
        };
      }
    } finally {
      input.abortSignal.removeEventListener('abort', abort);
      this.#active.delete(key);
      this.#terminal.add(key);
    }
  }

  cancel(control: AgentRunControlContext): Promise<CancelResult> {
    const key = controlKey(control);
    const active = this.#active.get(key);
    if (active !== undefined) {
      active.abort(new AgentRuntimeError('EXECUTION_CANCELLED'));
      return Promise.resolve('accepted');
    }
    return Promise.resolve(this.#terminal.has(key) ? 'already_terminal' : 'unsupported');
  }

  takeEvidence(control: AgentRunControlContext): Promise<AgentTransportEvidence | undefined> {
    const key = controlKey(control);
    const evidence = this.#evidence.get(key);
    this.#evidence.delete(key);
    return Promise.resolve(evidence);
  }

  async #validateTransportResult(
    input: AgentRunInput,
    result: ProviderTransportResult,
  ): Promise<void> {
    await verifyEnvelope(result.egressReceipt);
    const receipt = result.egressReceipt.payload;
    if (
      receipt.platformRunId !== input.control.platformRunId ||
      receipt.attemptId !== input.control.attemptId ||
      receipt.egressAuthorizationId !== input.modelInput.payload.egressAuthorizationId ||
      receipt.modelInputPayloadDigest !== input.modelInput.payloadDigest ||
      input.control.agentExecutionProfilePayloadDigest !== this.#profile.payloadDigest ||
      receipt.agentExecutionProfilePayloadDigest !== this.#profile.payloadDigest ||
      receipt.providerRequestDigest !== result.providerRequestDigest ||
      canonicalizeJson(receipt.classificationCounts) !==
        canonicalizeJson(input.control.classificationCounts)
    ) {
      throw new AgentRuntimeError('ADAPTER_PROTOCOL_INVALID');
    }
    if (result.outcome === 'completed') {
      parseJsonValue(result.candidate.content);
      if (!/^[a-f0-9]{64}$/.test(result.providerResponseDigest)) {
        throw new AgentRuntimeError('ADAPTER_PROTOCOL_INVALID');
      }
    }
  }
}
