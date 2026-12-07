import type { ArtifactIdentity } from '@a2ui-mesh/contracts';

import { ScenarioRuntimeError } from './errors.js';
import type { ScenarioRuntime } from './runtime.js';
import type {
  GuardScenarioActionRequest,
  PreparedScenarioAction,
  ScenarioActionEffect,
  ScenarioExecutionBoundary,
} from './types.js';

export interface WorkflowGuardSnapshot {
  readonly allowedActionIds: readonly string[];
  readonly fallback: ArtifactIdentity;
  readonly state: string;
  readonly stateVersion: number;
}

export interface WorkflowActionCandidate {
  readonly actionId: string;
  readonly effect: ScenarioActionEffect;
  readonly executionBoundary: ScenarioExecutionBoundary;
  readonly observedSemanticRoles: readonly string[];
  readonly requiredSemanticRoles: readonly string[];
  readonly toolId?: string;
}

export interface WorkflowGuardInput {
  readonly candidate: WorkflowActionCandidate;
  /** Required only by the legacy ScenarioRuntime adapter. */
  readonly scenarioActionRequest?: GuardScenarioActionRequest;
}

export interface GuardedWorkflowDecision {
  readonly candidate: WorkflowActionCandidate;
  readonly mode: 'guarded_workflow';
  readonly preparedAction: PreparedScenarioAction;
  readonly snapshot: WorkflowGuardSnapshot;
}

export interface UnguardedReadDecision {
  readonly candidate: WorkflowActionCandidate;
  readonly mode: 'unguarded_read';
}

export type WorkflowGuardDecision = GuardedWorkflowDecision | UnguardedReadDecision;

/** Business-neutral workflow authority contract. Implementations may use any durable state store. */
export interface WorkflowGuard {
  prepare(input: WorkflowGuardInput): Promise<GuardedWorkflowDecision>;
}

function assertSemanticRoles(candidate: WorkflowActionCandidate): void {
  const observed = new Set(candidate.observedSemanticRoles);
  if (candidate.requiredSemanticRoles.some((role) => !observed.has(role))) {
    throw new ScenarioRuntimeError('WORKFLOW_SEMANTIC_ROLE_MISSING');
  }
  if (observed.size !== candidate.observedSemanticRoles.length) {
    throw new ScenarioRuntimeError(
      'WORKFLOW_SEMANTIC_ROLE_MISSING',
      'semantic roles must be unique',
    );
  }
}

/**
 * Applies the optional-Guard boundary used by a conversation runtime.
 *
 * Read-only and conversational turns do not need a state machine. Anything that can transition
 * workflow state, issue a command, or enter a Trusted Host fails closed without a Guard.
 */
export async function prepareOptionalWorkflowAction(
  guard: WorkflowGuard | undefined,
  input: WorkflowGuardInput,
): Promise<WorkflowGuardDecision> {
  assertSemanticRoles(input.candidate);
  if (guard !== undefined) return guard.prepare(input);
  if (
    input.candidate.executionBoundary !== 'STANDARD' ||
    (input.candidate.effect !== 'READ' && input.candidate.effect !== 'CONVERSATIONAL')
  ) {
    throw new ScenarioRuntimeError('WORKFLOW_GUARD_REQUIRED');
  }
  return { candidate: structuredClone(input.candidate), mode: 'unguarded_read' };
}

/**
 * Compatibility adapter that keeps the existing ScenarioRuntime as the sole workflow authority.
 * It adds mandatory semantic-role and fallback evidence without duplicating transition logic.
 */
export class ScenarioRuntimeWorkflowGuard implements WorkflowGuard {
  readonly #fallback: ArtifactIdentity;
  readonly #runtime: ScenarioRuntime;

  constructor(input: { readonly fallback: ArtifactIdentity; readonly runtime: ScenarioRuntime }) {
    this.#fallback = structuredClone(input.fallback);
    this.#runtime = input.runtime;
  }

  async prepare(input: WorkflowGuardInput): Promise<GuardedWorkflowDecision> {
    assertSemanticRoles(input.candidate);
    const request = input.scenarioActionRequest;
    if (request === undefined) throw new ScenarioRuntimeError('WORKFLOW_ACTION_REJECTED');
    const preparedAction = await this.#runtime.guardAction(request);
    if (
      preparedAction.action.actionId !== input.candidate.actionId ||
      preparedAction.action.effect !== input.candidate.effect ||
      preparedAction.action.executionBoundary !== input.candidate.executionBoundary ||
      preparedAction.action.toolId !== input.candidate.toolId
    ) {
      throw new ScenarioRuntimeError('WORKFLOW_ACTION_REJECTED');
    }
    const stateDefinition = preparedAction.action.sourceStates.includes(
      preparedAction.session.orchestrationState,
    );
    if (!stateDefinition) throw new ScenarioRuntimeError('WORKFLOW_ACTION_REJECTED');
    return {
      candidate: structuredClone(input.candidate),
      mode: 'guarded_workflow',
      preparedAction,
      snapshot: {
        allowedActionIds: Object.values(preparedAction.surface.allowedActionsByComponent).flat(),
        fallback: structuredClone(this.#fallback),
        state: preparedAction.session.orchestrationState,
        stateVersion: preparedAction.session.stateVersion,
      },
    };
  }
}
