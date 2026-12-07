import {
  canonicalizeJson,
  digestJson,
  parseJsonObject,
  parseJsonValue,
  sha256Hex,
  type JsonObject,
  type JsonValue,
} from '@a2ui-mesh/contracts';

import { createEnvelope, jsonByteLength, verifyEnvelope } from './artifacts.js';
import { AgentRuntimeError } from './errors.js';
import type {
  AcceptedAgentOutput,
  AgentAttemptEvidence,
  AgentClock,
  AgentExecutionProfile,
  AgentExecutionResult,
  AgentIdGenerator,
  AgentOutputPolicy,
  AgentRunControlContext,
  AgentRunInput,
  AuthorizedModelDataProjection,
  CandidateSchemaValidator,
  CertifiedAgentAdapter,
  DataClassification,
  ModelExecutionPolicy,
  ModelInputEnvelope,
  ModelInputPayload,
  ModelOutputEnvelope,
  ModelOutputKind,
  OutputPolicyDecision,
  OutputPolicyEvaluation,
  PrepareAgentRunRequest,
  PreparedAgentRun,
  ProviderTransportResult,
  RegisteredAgentExecutionProfile,
  RejectedAgentOutput,
  TrustedPromptBundle,
} from './types.js';

const digestPattern = /^[a-f0-9]{64}$/;

function clone<Value>(value: Value): Value {
  return structuredClone(value);
}

function assertDigest(value: string): void {
  if (!digestPattern.test(value)) throw new AgentRuntimeError('ARTIFACT_INVALID');
}

function assertProfile(profile: AgentExecutionProfile): void {
  if (
    profile.profileId.length === 0 ||
    profile.adapterId.length === 0 ||
    profile.providerId.length === 0 ||
    profile.modelId.length === 0 ||
    profile.executionRegion.length === 0 ||
    profile.allowedPurposes.length === 0 ||
    profile.allowedDataClassifications.length === 0 ||
    !Number.isSafeInteger(profile.timeoutMs) ||
    profile.timeoutMs <= 0 ||
    new Set(profile.allowedPurposes).size !== profile.allowedPurposes.length ||
    new Set(profile.allowedDataClassifications).size !== profile.allowedDataClassifications.length
  ) {
    throw new AgentRuntimeError('PROFILE_DENIED', 'invalid execution profile');
  }
}

function assertPrompt(prompt: TrustedPromptBundle['payload']): void {
  if (
    prompt.promptBundleId.length === 0 ||
    prompt.promptBundleVersion.length === 0 ||
    prompt.sourceScenarioPackPayloadDigest.length !== 64 ||
    prompt.allowedPurposes.length === 0 ||
    prompt.systemInstructions.length === 0 ||
    prompt.systemInstructions.some((instruction) => instruction.trim().length === 0) ||
    prompt.containsDynamicBusinessData !== false
  ) {
    throw new AgentRuntimeError('PROMPT_DENIED', 'invalid trusted prompt');
  }
}

function partitionDigest(partition: JsonObject): Promise<string> {
  return digestJson(partition);
}

function classificationRecord(): Record<DataClassification, number> {
  return { confidential: 0, internal: 0, public: 0, restricted: 0 };
}

function modelMessageJson(messages: PrepareAgentRunRequest['messages']): JsonValue[] {
  return messages.map((message) => parseJsonValue(message));
}

function eventCandidateKind(type: string): ModelOutputKind | undefined {
  switch (type) {
    case 'structured_candidate':
      return 'structured_candidate';
    case 'tool_candidate':
      return 'tool_candidate';
    case 'interrupt_candidate':
      return 'interrupt_candidate';
    default:
      return undefined;
  }
}

interface CollectedAdapterRun {
  readonly terminal: 'cancelled' | 'error' | 'success';
  readonly candidateKinds: readonly ModelOutputKind[];
}

async function collectAdapterRun(
  input: AgentRunInput,
  adapter: CertifiedAgentAdapter,
): Promise<CollectedAdapterRun> {
  const candidateKinds: ModelOutputKind[] = [];
  let terminal: CollectedAdapterRun['terminal'] | undefined;
  for await (const event of adapter.run(input)) {
    if (terminal !== undefined)
      throw new AgentRuntimeError('ADAPTER_PROTOCOL_INVALID', 'event after terminal');
    if (event.type === 'adapter_terminal') {
      terminal = event.outcome;
      continue;
    }
    const candidateKind = eventCandidateKind(event.type);
    if (candidateKind !== undefined) candidateKinds.push(candidateKind);
  }
  if (terminal === undefined || candidateKinds.length > 1) {
    throw new AgentRuntimeError('ADAPTER_PROTOCOL_INVALID');
  }
  return { candidateKinds, terminal };
}

function raceWithTimeout(
  execution: Promise<CollectedAdapterRun>,
  milliseconds: number,
): Promise<CollectedAdapterRun | 'timeout'> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => resolve('timeout'), milliseconds);
    void execution.then(
      (result) => {
        clearTimeout(timer);
        resolve(result);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new AgentRuntimeError('PROVIDER_FAILED'));
      },
    );
  });
}

export interface AgentExecutionGatewayOptions {
  readonly candidateValidator: CandidateSchemaValidator;
  readonly clock: AgentClock;
  readonly idGenerator: AgentIdGenerator;
  readonly outputContentPolicy: AgentOutputPolicy;
  readonly outputContentPolicyPayloadDigest: string;
}

export class AgentExecutionGateway {
  readonly #adapters = new Map<string, CertifiedAgentAdapter>();
  readonly #candidateValidator: CandidateSchemaValidator;
  readonly #clock: AgentClock;
  readonly #idGenerator: AgentIdGenerator;
  readonly #outputContentPolicy: AgentOutputPolicy;
  readonly #outputContentPolicyPayloadDigest: string;
  readonly #profiles = new Map<string, RegisteredAgentExecutionProfile>();
  readonly #prompts = new Map<string, TrustedPromptBundle>();

  constructor(options: AgentExecutionGatewayOptions) {
    assertDigest(options.outputContentPolicyPayloadDigest);
    this.#candidateValidator = options.candidateValidator;
    this.#clock = options.clock;
    this.#idGenerator = options.idGenerator;
    this.#outputContentPolicy = options.outputContentPolicy;
    this.#outputContentPolicyPayloadDigest = options.outputContentPolicyPayloadDigest;
  }

  async registerPrompt(payload: TrustedPromptBundle['payload']): Promise<TrustedPromptBundle> {
    assertPrompt(payload);
    const envelope = await createEnvelope('trusted-prompt', parseJsonObject(payload));
    const prompt: TrustedPromptBundle = { ...envelope, payload: clone(payload) };
    this.#prompts.set(prompt.payloadDigest, prompt);
    return clone(prompt);
  }

  async registerProfile(
    payload: AgentExecutionProfile,
    adapterFactory:
      CertifiedAgentAdapter | ((profile: RegisteredAgentExecutionProfile) => CertifiedAgentAdapter),
  ): Promise<RegisteredAgentExecutionProfile> {
    assertProfile(payload);
    const envelope = await createEnvelope('agent-execution-profile', parseJsonObject(payload));
    const profile: RegisteredAgentExecutionProfile = { ...envelope, payload: clone(payload) };
    const existing = this.#profiles.get(profile.payloadDigest);
    if (existing !== undefined && existing.payload.adapterId !== payload.adapterId) {
      throw new AgentRuntimeError('ARTIFACT_INVALID');
    }
    const adapter =
      typeof adapterFactory === 'function'
        ? adapterFactory(structuredClone(profile))
        : adapterFactory;
    this.#profiles.set(profile.payloadDigest, profile);
    this.#adapters.set(profile.payloadDigest, adapter);
    return clone(profile);
  }

  resolvePrompt(payloadDigest: string): TrustedPromptBundle | undefined {
    const prompt = this.#prompts.get(payloadDigest);
    return prompt === undefined ? undefined : clone(prompt);
  }

  async prepare(request: PrepareAgentRunRequest): Promise<PreparedAgentRun> {
    const prompt = this.#prompts.get(request.trustedPromptBundlePayloadDigest);
    if (prompt === undefined) throw new AgentRuntimeError('PROMPT_NOT_FOUND');
    if (!prompt.payload.allowedPurposes.includes(request.purpose)) {
      throw new AgentRuntimeError('PROMPT_DENIED');
    }
    const profiles = this.#resolvePolicyProfiles(request.executionPolicy);
    const primary = profiles[0];
    if (primary === undefined) throw new AgentRuntimeError('PROFILE_NOT_FOUND');
    if (request.control.agentExecutionProfilePayloadDigest !== primary.payloadDigest) {
      throw new AgentRuntimeError('PROFILE_DENIED');
    }
    const allowedProjectionDigests = new Set<string>();
    const classifications = classificationRecord();
    for (const authorized of request.authorizedProjections) {
      await this.#validateProjection(authorized, request);
      allowedProjectionDigests.add(authorized.projection.payloadDigest);
      for (const classification of Object.keys(classifications) as DataClassification[]) {
        const count = authorized.projection.payload.classificationCounts[classification];
        if (typeof count !== 'number' || !Number.isSafeInteger(count) || count < 0) {
          throw new AgentRuntimeError('MODEL_INPUT_INVALID');
        }
        classifications[classification] += count;
      }
    }
    if (request.authorizedProjections.length === 0) {
      throw new AgentRuntimeError('MODEL_INPUT_INVALID', 'at least one projection is required');
    }
    for (const message of request.messages) {
      if (message.content.length === 0) throw new AgentRuntimeError('MODEL_INPUT_INVALID');
      for (const content of message.content) {
        if (!allowedProjectionDigests.has(content.projectionPayloadDigest)) {
          throw new AgentRuntimeError(
            'MODEL_INPUT_INVALID',
            'message bypasses projection boundary',
          );
        }
      }
    }
    for (const profile of profiles) {
      this.#assertProfileAllowed(
        profile,
        request.purpose,
        classifications,
        request.executionPolicy,
      );
    }

    const payload: ModelInputPayload = {
      allowedReadTools: (request.allowedReadTools ?? []).map((tool) => clone(tool)),
      canonicalHistoryHeadPayloadDigest: request.canonicalHistoryHead.payloadDigest,
      canonicalHistoryHeadRef: request.canonicalHistoryHead.ref,
      egressAuthorizationId: request.egressAuthorizationId,
      envelopeVersion: '0.1',
      messages: modelMessageJson(request.messages),
      modelDataPolicyPayloadDigest: request.modelDataPolicyPayloadDigest,
      ...(request.outputSchema === undefined ? {} : { outputSchema: clone(request.outputSchema) }),
      purpose: request.purpose,
      sourceProjectionPayloadDigests: [...allowedProjectionDigests].sort(),
      trustedPromptBundlePayloadDigest: prompt.payloadDigest,
    };
    const modelInput = await createEnvelope('model-input', payload);
    if (jsonByteLength(modelInput.payload) > request.executionPolicy.maximumRequestBytes) {
      throw new AgentRuntimeError('MODEL_INPUT_INVALID', 'model input exceeds execution policy');
    }
    return {
      classifications,
      control: { ...clone(request.control), classificationCounts: clone(classifications) },
      executionPolicy: clone(request.executionPolicy),
      modelInput,
    };
  }

  async execute(
    prepared: PreparedAgentRun,
    abortSignal: AbortSignal = new AbortController().signal,
  ): Promise<AgentExecutionResult> {
    const profiles = this.#resolvePolicyProfiles(prepared.executionPolicy).slice(
      0,
      prepared.executionPolicy.maximumAttempts,
    );
    const attempts: AgentAttemptEvidence[] = [];
    for (const [index, profile] of profiles.entries()) {
      if (abortSignal.aborted) {
        return { attempts, reasonCode: 'EXECUTION_CANCELLED', status: 'cancelled' };
      }
      if (index > 0 && prepared.executionPolicy.fallbackMode !== 'allowed_profiles_only') break;
      const adapter = this.#adapters.get(profile.payloadDigest);
      if (adapter === undefined) throw new AgentRuntimeError('ADAPTER_NOT_FOUND');
      const attemptId =
        index === 0
          ? prepared.control.attemptId
          : `${prepared.control.attemptId}-fallback-${index}`;
      const control: AgentRunControlContext = {
        ...prepared.control,
        agentExecutionProfilePayloadDigest: profile.payloadDigest,
        attemptId,
      };
      const modelInput = await createEnvelope('model-input', {
        ...prepared.modelInput.payload,
        egressAuthorizationId:
          index === 0
            ? prepared.modelInput.payload.egressAuthorizationId
            : this.#idGenerator.next('egress_authorization'),
      });
      const controller = new AbortController();
      const abort = (): void => controller.abort(abortSignal.reason);
      abortSignal.addEventListener('abort', abort, { once: true });
      const input: AgentRunInput = { abortSignal: controller.signal, control, modelInput };
      const execution = collectAdapterRun(input, adapter);
      let raced: CollectedAdapterRun | 'timeout';
      try {
        raced = await raceWithTimeout(execution, profile.payload.timeoutMs);
      } catch (error) {
        abortSignal.removeEventListener('abort', abort);
        if (error instanceof AgentRuntimeError && error.reasonCode === 'ADAPTER_PROTOCOL_INVALID') {
          throw error;
        }
        attempts.push({
          adapterId: profile.payload.adapterId,
          attemptId,
          profilePayloadDigest: profile.payloadDigest,
          reasonCode: 'PROVIDER_FAILED',
          status: 'failed',
        });
        continue;
      }
      abortSignal.removeEventListener('abort', abort);
      if (raced === 'timeout') {
        controller.abort(new AgentRuntimeError('PROVIDER_TIMEOUT'));
        await adapter.cancel(control);
        void execution.catch(() => undefined);
        attempts.push({
          adapterId: profile.payload.adapterId,
          attemptId,
          profilePayloadDigest: profile.payloadDigest,
          reasonCode: 'PROVIDER_TIMEOUT',
          status: 'timed_out',
        });
        continue;
      }
      if (abortSignal.aborted || raced.terminal === 'cancelled') {
        attempts.push({
          adapterId: profile.payload.adapterId,
          attemptId,
          profilePayloadDigest: profile.payloadDigest,
          reasonCode: 'EXECUTION_CANCELLED',
          status: 'cancelled',
        });
        return { attempts, reasonCode: 'EXECUTION_CANCELLED', status: 'cancelled' };
      }
      const evidence = await adapter.takeEvidence(control);
      if (evidence === undefined) throw new AgentRuntimeError('ADAPTER_PROTOCOL_INVALID');
      const result = evidence.result;
      if (raced.terminal === 'error' || result.outcome !== 'completed') {
        attempts.push({
          adapterId: profile.payload.adapterId,
          attemptId,
          profilePayloadDigest: profile.payloadDigest,
          reasonCode: 'PROVIDER_FAILED',
          status: 'failed',
        });
        continue;
      }
      this.#assertCollectedCandidate(raced, result);
      const completed = await this.#completeCandidate(
        prepared,
        profile,
        control,
        modelInput,
        result,
        attempts,
      );
      return completed;
    }
    const last = attempts.at(-1);
    const status: RejectedAgentOutput['status'] =
      last?.status === 'timed_out' ? 'timed_out' : 'provider_failed';
    return { attempts, reasonCode: last?.reasonCode ?? 'PROVIDER_FAILED', status };
  }

  #resolvePolicyProfiles(policy: ModelExecutionPolicy): RegisteredAgentExecutionProfile[] {
    if (
      policy.policyId.length === 0 ||
      !Number.isSafeInteger(policy.maximumAttempts) ||
      policy.maximumAttempts <= 0 ||
      !Number.isSafeInteger(policy.maximumRequestBytes) ||
      policy.maximumRequestBytes <= 0 ||
      new Set(policy.fallbackProfilePayloadDigests).size !==
        policy.fallbackProfilePayloadDigests.length
    ) {
      throw new AgentRuntimeError('PROFILE_DENIED', 'invalid execution policy');
    }
    const digests = [policy.primaryProfilePayloadDigest, ...policy.fallbackProfilePayloadDigests];
    return digests.map((digest) => {
      const profile = this.#profiles.get(digest);
      if (profile === undefined) throw new AgentRuntimeError('PROFILE_NOT_FOUND');
      return profile;
    });
  }

  async #validateProjection(
    authorized: AuthorizedModelDataProjection,
    request: PrepareAgentRunRequest,
  ): Promise<void> {
    await verifyEnvelope(authorized.projection);
    await verifyEnvelope(authorized.subjectAuthorization);
    const projection = authorized.projection.payload;
    const auth = authorized.subjectAuthorization;
    if (
      projection.subjectAuthorizationScopeRef !== auth.ref ||
      projection.subjectAuthorizationScopePayloadDigest !== auth.payloadDigest ||
      projection.policyPayloadDigest !== request.modelDataPolicyPayloadDigest ||
      projection.purpose !== request.purpose ||
      Date.parse(projection.expiresAt) <= this.#clock.now().getTime() ||
      Date.parse(auth.payload.expiresAt) <= this.#clock.now().getTime() ||
      canonicalizeJson(auth.payload.partition) !== canonicalizeJson(request.control.partition)
    ) {
      throw new AgentRuntimeError('SUBJECT_AUTH_INVALID');
    }
  }

  #assertProfileAllowed(
    profile: RegisteredAgentExecutionProfile,
    purpose: PrepareAgentRunRequest['purpose'],
    classifications: Readonly<Record<DataClassification, number>>,
    policy: ModelExecutionPolicy,
  ): void {
    if (
      !profile.payload.allowedPurposes.includes(purpose) ||
      !policy.allowedExecutionRegions.includes(profile.payload.executionRegion)
    ) {
      throw new AgentRuntimeError('PROFILE_DENIED');
    }
    for (const [classification, count] of Object.entries(classifications)) {
      if (
        count > 0 &&
        !profile.payload.allowedDataClassifications.includes(classification as DataClassification)
      ) {
        throw new AgentRuntimeError('PROFILE_DENIED');
      }
    }
  }

  #assertCollectedCandidate(collected: CollectedAdapterRun, result: ProviderTransportResult): void {
    if (result.outcome !== 'completed') throw new AgentRuntimeError('ADAPTER_PROTOCOL_INVALID');
    const expectedKinds =
      result.candidate.outputKind === 'text' ? [] : [result.candidate.outputKind];
    if (canonicalizeJson([...collected.candidateKinds]) !== canonicalizeJson(expectedKinds)) {
      throw new AgentRuntimeError('ADAPTER_PROTOCOL_INVALID');
    }
  }

  async #completeCandidate(
    prepared: PreparedAgentRun,
    profile: RegisteredAgentExecutionProfile,
    control: AgentRunControlContext,
    modelInput: ModelInputEnvelope,
    result: Extract<ProviderTransportResult, { outcome: 'completed' }>,
    attempts: AgentAttemptEvidence[],
  ): Promise<AgentExecutionResult> {
    const rawCandidate = parseJsonValue(result.candidate.content);
    let candidate = rawCandidate;
    let evaluation: OutputPolicyEvaluation;
    try {
      candidate = await this.#candidateValidator.validate(
        modelInput.payload.outputSchema,
        result.candidate.outputKind,
        rawCandidate,
      );
      evaluation = await this.#outputContentPolicy.evaluate(result.candidate.outputKind, candidate);
    } catch (error) {
      evaluation = { outcome: 'reject', reasonCodes: ['CANDIDATE_SCHEMA_INVALID'] };
      if (!(error instanceof Error)) throw new AgentRuntimeError('CANDIDATE_SCHEMA_INVALID');
    }
    const modelOutput = await createEnvelope('model-output', {
      agentExecutionProfilePayloadDigest: profile.payloadDigest,
      attemptId: control.attemptId,
      content: candidate,
      egressAuthorizationId: modelInput.payload.egressAuthorizationId,
      egressReceiptPayloadDigest: result.egressReceipt.payloadDigest,
      egressReceiptRef: result.egressReceipt.ref,
      modelInputPayloadDigest: modelInput.payloadDigest,
      outputKind: result.candidate.outputKind,
      outputVersion: '0.1' as const,
      partition: clone(control.partition),
      platformRunId: control.platformRunId,
      providerRequestDigest: result.providerRequestDigest,
      providerResponseDigest: result.providerResponseDigest,
      purpose: modelInput.payload.purpose,
    });
    const responseReceipt = await createEnvelope('model-response-receipt', {
      attemptId: control.attemptId,
      completedAt: this.#clock.now().toISOString(),
      egressAuthorizationId: modelInput.payload.egressAuthorizationId,
      egressReceiptPayloadDigest: result.egressReceipt.payloadDigest,
      egressReceiptRef: result.egressReceipt.ref,
      modelOutputPayloadDigest: modelOutput.payloadDigest,
      modelOutputRef: modelOutput.ref,
      outcome: 'completed' as const,
      partitionDigest: await partitionDigest(control.partition),
      platformRunId: control.platformRunId,
      providerRequestDigest: result.providerRequestDigest,
      providerResponseDigest: result.providerResponseDigest,
      receiptVersion: '1' as const,
    });
    const attemptBase = {
      adapterId: profile.payload.adapterId,
      attemptId: control.attemptId,
      profilePayloadDigest: profile.payloadDigest,
    };
    if (evaluation.outcome === 'reject') {
      const decision = await this.#createDecision(
        control,
        modelOutput,
        responseReceipt,
        evaluation,
      );
      attempts.push({
        ...attemptBase,
        reasonCode: evaluation.reasonCodes.join(',') || 'OUTPUT_REJECTED',
        status: 'rejected',
      });
      return {
        attempts,
        decision,
        reasonCode: evaluation.reasonCodes.join(',') || 'OUTPUT_REJECTED',
        status: 'rejected',
      };
    }
    const publicContent = await createEnvelope('public-model-content', evaluation.publicContent);
    const decision = await this.#createDecision(
      control,
      modelOutput,
      responseReceipt,
      evaluation,
      publicContent,
    );
    attempts.push({ ...attemptBase, reasonCode: 'ACCEPTED', status: 'accepted' });
    const accepted: AcceptedAgentOutput = {
      attempts,
      decision,
      modelOutput,
      publicContent,
      responseReceipt,
      status: 'accepted',
    };
    return accepted;
  }

  async #createDecision(
    control: AgentRunControlContext,
    modelOutput: ModelOutputEnvelope,
    responseReceipt: Awaited<ReturnType<typeof createEnvelope>>,
    evaluation: OutputPolicyEvaluation,
    publicContent?: Awaited<ReturnType<typeof createEnvelope>>,
  ): Promise<OutputPolicyDecision> {
    const payload = {
      attemptId: control.attemptId,
      decisionId: this.#idGenerator.next('decision'),
      modelOutputPayloadDigest: modelOutput.payloadDigest,
      modelResponseReceiptPayloadDigest: responseReceipt.payloadDigest,
      modelResponseReceiptRef: responseReceipt.ref,
      outcome: evaluation.outcome,
      outputContentPolicyPayloadDigest: this.#outputContentPolicyPayloadDigest,
      outputKind: modelOutput.payload.outputKind,
      partition: clone(control.partition),
      platformRunId: control.platformRunId,
      publicationMode: 'buffered' as const,
      ...(publicContent === undefined
        ? {}
        : {
            publicContent: {
              payloadDigest: publicContent.payloadDigest,
              ref: publicContent.ref,
            },
          }),
      reasonCodes: [...evaluation.reasonCodes],
      ...(evaluation.outcome === 'redact'
        ? { redactionEvidenceDigest: await sha256Hex(canonicalizeJson(evaluation.publicContent)) }
        : {}),
    };
    return createEnvelope('output-policy-decision', payload);
  }
}

function containsSensitiveValue(
  value: JsonValue,
  keys: ReadonlySet<string>,
  terms: readonly string[],
): boolean {
  if (typeof value === 'string') {
    const normalized = value.toLocaleLowerCase('en-US');
    return terms.some((term) => normalized.includes(term.toLocaleLowerCase('en-US')));
  }
  if (Array.isArray(value))
    return value.some((entry) => containsSensitiveValue(entry, keys, terms));
  if (value !== null && typeof value === 'object') {
    return Object.entries(value).some(
      ([key, entry]) =>
        keys.has(key.toLocaleLowerCase('en-US')) || containsSensitiveValue(entry, keys, terms),
    );
  }
  return false;
}

export class StrictAgentOutputPolicy implements AgentOutputPolicy {
  readonly #keys: ReadonlySet<string>;
  readonly #terms: readonly string[];

  constructor(options: {
    readonly sensitiveKeys: readonly string[];
    readonly sensitiveTerms: readonly string[];
  }) {
    this.#keys = new Set(options.sensitiveKeys.map((key) => key.toLocaleLowerCase('en-US')));
    this.#terms = [...options.sensitiveTerms];
  }

  evaluate(_outputKind: ModelOutputKind, candidate: JsonValue): Promise<OutputPolicyEvaluation> {
    if (containsSensitiveValue(candidate, this.#keys, this.#terms)) {
      return Promise.resolve({ outcome: 'reject', reasonCodes: ['SENSITIVE_OUTPUT'] });
    }
    return Promise.resolve({
      outcome: 'allow',
      publicContent: clone(candidate),
      reasonCodes: ['SAFE'],
    });
  }
}
