import {
  digestJson,
  parseArtifactIdentity,
  type ArtifactIdentity,
  type JsonValue,
} from '@a2ui-mesh/contracts';

import { verifyEnvelope } from './artifacts.js';
import { AgentRuntimeError } from './errors.js';
import type { AgentExecutionGateway } from './gateway.js';
import type {
  NormalizedReadToolInvocation,
  ReadToolAuthorityContext,
  ReadToolCandidateResolver,
} from './tool-input.js';
import type {
  AcceptedAgentOutput,
  AgentClock,
  AgentExecutionResult,
  AuthorizedModelDataProjection,
  ModelSafeAgentMessage,
  PrepareAgentRunRequest,
} from './types.js';

export interface ReadToolLoopBudget {
  readonly maximumCostMinorUnits: number;
  readonly maximumModelSteps: number;
  readonly maximumProviderAttempts: number;
  readonly maximumRunMs: number;
  readonly maximumToolCalls: number;
}

export interface ReadToolLoopUsageMeter {
  costMinorUnits(output: AgentExecutionResult): Promise<number>;
}

export type ReadToolExecutionResult =
  | {
      readonly authorizedProjection: AuthorizedModelDataProjection;
      readonly outcome: 'success';
      readonly receipt: ArtifactIdentity;
    }
  | {
      readonly outcome: 'failure';
      readonly reasonCode: string;
      readonly receipt?: ArtifactIdentity | undefined;
    };

/**
 * Implemented by the composition root, not by agent-runtime. This keeps the
 * Agent incapable of importing or invoking a Business Port directly.
 */
export interface ReadToolExecutionPort {
  execute(
    invocation: NormalizedReadToolInvocation,
    abortSignal: AbortSignal,
  ): Promise<ReadToolExecutionResult>;
}

export interface ReadToolLoopIds {
  nextEgressAuthorizationId(step: number): string;
  nextToolCallId(step: number): string;
}

export interface RunReadToolLoopRequest {
  readonly abortSignal: AbortSignal;
  readonly allowedReadTools: readonly JsonValue[];
  readonly authority: Omit<ReadToolAuthorityContext, 'attemptId' | 'toolCallId'>;
  readonly budget: ReadToolLoopBudget;
  readonly prepare: PrepareAgentRunRequest;
}

export interface ReadToolLoopStepEvidence {
  readonly candidatePayloadDigest: string;
  readonly executionReceipt?: ArtifactIdentity | undefined;
  readonly invocation: ArtifactIdentity;
  readonly modelOutput: ArtifactIdentity;
  readonly reusedExecution: boolean;
  readonly step: number;
  readonly toolCallId: string;
}

export type ReadToolLoopResult =
  | {
      readonly output: AcceptedAgentOutput;
      readonly status: 'accepted';
      readonly steps: readonly ReadToolLoopStepEvidence[];
    }
  | {
      readonly output?: AgentExecutionResult | undefined;
      readonly reasonCode: string;
      readonly status: 'cancelled' | 'rejected';
      readonly steps: readonly ReadToolLoopStepEvidence[];
    };

function assertBudget(budget: ReadToolLoopBudget): void {
  for (const value of [
    budget.maximumModelSteps,
    budget.maximumCostMinorUnits,
    budget.maximumProviderAttempts,
    budget.maximumRunMs,
    budget.maximumToolCalls,
  ]) {
    if (!Number.isSafeInteger(value) || value <= 0) {
      throw new AgentRuntimeError('MODEL_INPUT_INVALID', 'invalid READ Tool Loop budget');
    }
  }
}

function toolMessage(projection: AuthorizedModelDataProjection): ModelSafeAgentMessage {
  return {
    content: [
      {
        projectionPayloadDigest: projection.projection.payloadDigest,
        schemaId: projection.projection.payload.projectionSchemaId,
        type: 'json',
        value: structuredClone(projection.projection.payload.data),
      },
    ],
    role: 'tool',
  };
}

function rejectedStatus(output: AgentExecutionResult): 'cancelled' | 'rejected' {
  return output.status === 'cancelled' ? 'cancelled' : 'rejected';
}

/**
 * Executes a bounded model -> validated READ -> ModelData -> model loop.
 * Every model candidate is re-resolved under current authority before any
 * business execution. Only a projection derived from the exact receipt can be
 * appended to the next model input.
 */
export class AuthorizedReadToolLoop {
  readonly #clock: AgentClock;
  readonly #executor: ReadToolExecutionPort;
  readonly #gateway: AgentExecutionGateway;
  readonly #ids: ReadToolLoopIds;
  readonly #resolver: ReadToolCandidateResolver;
  readonly #usageMeter: ReadToolLoopUsageMeter;

  constructor(options: {
    readonly clock: AgentClock;
    readonly executor: ReadToolExecutionPort;
    readonly gateway: AgentExecutionGateway;
    readonly ids: ReadToolLoopIds;
    readonly resolver: ReadToolCandidateResolver;
    readonly usageMeter: ReadToolLoopUsageMeter;
  }) {
    this.#clock = options.clock;
    this.#executor = options.executor;
    this.#gateway = options.gateway;
    this.#ids = options.ids;
    this.#resolver = options.resolver;
    this.#usageMeter = options.usageMeter;
  }

  async run(request: RunReadToolLoopRequest): Promise<ReadToolLoopResult> {
    assertBudget(request.budget);
    if (request.allowedReadTools.length === 0) {
      throw new AgentRuntimeError('MODEL_INPUT_INVALID', 'READ Tool Loop requires capabilities');
    }
    const startedAt = this.#clock.now().getTime();
    const messages = [...request.prepare.messages];
    const projections = [...request.prepare.authorizedProjections];
    const steps: ReadToolLoopStepEvidence[] = [];
    const executions = new Map<string, Extract<ReadToolExecutionResult, { outcome: 'success' }>>();
    let providerAttempts = 0;
    let consumedCostMinorUnits = 0;
    let toolCalls = 0;

    for (let step = 1; step <= request.budget.maximumModelSteps; step += 1) {
      if (
        request.abortSignal.aborted ||
        this.#clock.now().getTime() - startedAt >= request.budget.maximumRunMs
      ) {
        return {
          reasonCode: request.abortSignal.aborted
            ? 'EXECUTION_CANCELLED'
            : 'READ_TOOL_LOOP_LIMIT_REACHED',
          status: request.abortSignal.aborted ? 'cancelled' : 'rejected',
          steps,
        };
      }
      const attemptId = `${request.prepare.control.attemptId}-step-${step}`;
      const prepared = await this.#gateway.prepare({
        ...request.prepare,
        allowedReadTools: request.allowedReadTools,
        authorizedProjections: projections,
        control: { ...request.prepare.control, attemptId },
        egressAuthorizationId: this.#ids.nextEgressAuthorizationId(step),
        messages,
      });
      const output = await this.#gateway.execute(prepared, request.abortSignal);
      const stepCost = await this.#usageMeter.costMinorUnits(output);
      if (!Number.isSafeInteger(stepCost) || stepCost < 0) {
        throw new AgentRuntimeError('ARTIFACT_INVALID', 'invalid Provider usage evidence');
      }
      consumedCostMinorUnits += stepCost;
      if (consumedCostMinorUnits > request.budget.maximumCostMinorUnits) {
        return { output, reasonCode: 'READ_TOOL_LOOP_LIMIT_REACHED', status: 'rejected', steps };
      }
      providerAttempts += output.attempts.length;
      if (providerAttempts > request.budget.maximumProviderAttempts) {
        return { output, reasonCode: 'READ_TOOL_LOOP_LIMIT_REACHED', status: 'rejected', steps };
      }
      if (output.status !== 'accepted') {
        return { output, reasonCode: output.reasonCode, status: rejectedStatus(output), steps };
      }
      if (output.modelOutput.payload.outputKind !== 'tool_candidate') {
        return { output, status: 'accepted', steps };
      }
      toolCalls += 1;
      if (toolCalls > request.budget.maximumToolCalls) {
        return { output, reasonCode: 'READ_TOOL_LOOP_LIMIT_REACHED', status: 'rejected', steps };
      }
      const toolCallId = this.#ids.nextToolCallId(step);
      const invocation = await this.#resolver.resolve({
        authority: { ...request.authority, attemptId, toolCallId },
        candidate: output.modelOutput.payload.content,
      });
      await verifyEnvelope(invocation);
      const candidateKey = invocation.payload.candidatePayloadDigest;
      let execution = executions.get(candidateKey);
      const reusedExecution = execution !== undefined;
      if (execution === undefined) {
        const result = await this.#executor.execute(invocation, request.abortSignal);
        if (result.outcome !== 'success') {
          if (result.receipt !== undefined) {
            parseArtifactIdentity({
              payloadDigest: result.receipt.payloadDigest,
              ref: result.receipt.ref,
            });
          }
          return {
            reasonCode: result.reasonCode || 'TOOL_EXECUTION_FAILED',
            status: request.abortSignal.aborted ? 'cancelled' : 'rejected',
            steps: [
              ...steps,
              {
                candidatePayloadDigest: candidateKey,
                ...(result.receipt === undefined ? {} : { executionReceipt: result.receipt }),
                invocation,
                modelOutput: output.modelOutput,
                reusedExecution: false,
                step,
                toolCallId,
              },
            ],
          };
        }
        execution = result;
        executions.set(candidateKey, result);
      }
      parseArtifactIdentity({
        payloadDigest: execution.receipt.payloadDigest,
        ref: execution.receipt.ref,
      });
      await verifyEnvelope(execution.authorizedProjection.projection);
      await verifyEnvelope(execution.authorizedProjection.subjectAuthorization);
      if (
        execution.authorizedProjection.projection.payload.sourceDataPayloadDigest !==
          execution.receipt.payloadDigest ||
        (await digestJson(
          execution.authorizedProjection.subjectAuthorization.payload.partition,
        )) !== (await digestJson(request.authority.partition))
      ) {
        throw new AgentRuntimeError('READ_TOOL_RESULT_INVALID');
      }
      steps.push({
        candidatePayloadDigest: candidateKey,
        executionReceipt: execution.receipt,
        invocation,
        modelOutput: output.modelOutput,
        reusedExecution,
        step,
        toolCallId,
      });
      if (
        !projections.some(
          (entry) =>
            entry.projection.payloadDigest ===
            execution?.authorizedProjection.projection.payloadDigest,
        )
      ) {
        projections.push(execution.authorizedProjection);
      }
      messages.push(toolMessage(execution.authorizedProjection));
    }
    return { reasonCode: 'READ_TOOL_LOOP_LIMIT_REACHED', status: 'rejected', steps };
  }
}
