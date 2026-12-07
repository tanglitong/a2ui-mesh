import {
  expectArray,
  expectLiteral,
  expectRecord,
  expectSafeInteger,
  expectString,
  expectStringArray,
  parseArtifactIdentity,
  type ArtifactIdentity,
} from '@a2ui-mesh/contracts';

export interface AgentClarificationOption {
  readonly label: string;
  readonly optionId: string;
  readonly value: string;
}

export type AgentResultPresentationMode = 'auto' | 'cards' | 'list' | 'statistics' | 'table';

export type AgentResultSource = 'active_task' | 'none' | 'tool_result';

/** Provider-native tool calls stay outside this structured decision union. */
export type AgentTurnDecisionCandidate =
  | {
      readonly decisionVersion: '1';
      readonly kind: 'clarification';
      readonly missingSlots: readonly string[];
      readonly options: readonly AgentClarificationOption[];
      readonly publicQuestion: string;
      readonly suggestedPresentation: 'chips' | 'select' | 'text';
    }
  | {
      readonly decisionVersion: '1';
      readonly kind: 'respond';
      readonly presentationMode: AgentResultPresentationMode;
      readonly publicText: string;
      readonly resultSource: AgentResultSource;
      readonly requiresUiPlanning: boolean;
    };

export interface ConversationTaskSurface {
  readonly interactive: boolean;
  readonly surfaceEpoch: number;
  readonly surfaceId: string;
  readonly surfaceRevision: number;
}

interface ConversationTaskContextBase {
  readonly actionDefinitionIds: readonly string[];
  readonly allowedReadToolIds: readonly string[];
  readonly capabilityId: string;
  readonly lastToolInvocation?: ArtifactIdentity | undefined;
  readonly lastToolResultProjection?: ArtifactIdentity | undefined;
  readonly stateVersion: number;
  readonly taskContextVersion: '1';
  readonly taskId: string;
  readonly workflowGuard?: ArtifactIdentity | undefined;
}

/** Exactly one context may be active; historical contexts have a read-only Surface. */
export type ActiveConversationTaskContext =
  | (ConversationTaskContextBase & {
      readonly currentSurface?:
        (ConversationTaskSurface & { readonly interactive: true }) | undefined;
      readonly status: 'active';
    })
  | (ConversationTaskContextBase & {
      readonly currentSurface: ConversationTaskSurface & { readonly interactive: false };
      readonly restoration: ArtifactIdentity;
      readonly status: 'read_only';
    });

export class ConversationalContractError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = 'ConversationalContractError';
  }
}

function fail(code: string): never {
  throw new ConversationalContractError(code);
}

function boolean(value: unknown, code: string): boolean {
  if (typeof value !== 'boolean') return fail(code);
  return value;
}

function enumValue<const Value extends string>(
  value: unknown,
  allowed: readonly Value[],
  code: string,
): Value {
  if (typeof value !== 'string' || !allowed.includes(value as Value)) return fail(code);
  return value as Value;
}

function optionalIdentity(value: unknown, code: string): ArtifactIdentity | undefined {
  if (value === undefined) return undefined;
  try {
    return parseArtifactIdentity(value);
  } catch {
    return fail(code);
  }
}

export function parseAgentTurnDecisionCandidate(value: unknown): AgentTurnDecisionCandidate {
  try {
    const base = expectRecord(
      value,
      '$/decision',
      [
        'decisionVersion',
        'kind',
        'publicQuestion',
        'missingSlots',
        'options',
        'suggestedPresentation',
        'publicText',
        'presentationMode',
        'resultSource',
        'requiresUiPlanning',
      ],
      ['decisionVersion', 'kind'],
    );
    expectLiteral(base['decisionVersion'], '1', '$/decision/decisionVersion');
    const kind = expectString(base['kind'], '$/decision/kind');
    if (kind === 'respond') {
      if (
        base['publicQuestion'] !== undefined ||
        base['missingSlots'] !== undefined ||
        base['options'] !== undefined ||
        base['suggestedPresentation'] !== undefined
      ) {
        return fail('DECISION_BRANCH_INVALID');
      }
      return {
        decisionVersion: '1',
        kind,
        presentationMode: enumValue(
          base['presentationMode'],
          ['auto', 'cards', 'list', 'statistics', 'table'],
          'DECISION_RESULT_PRESENTATION_INVALID',
        ),
        publicText: expectString(base['publicText'], '$/decision/publicText'),
        resultSource: enumValue(
          base['resultSource'],
          ['active_task', 'none', 'tool_result'],
          'DECISION_RESULT_SOURCE_INVALID',
        ),
        requiresUiPlanning: boolean(base['requiresUiPlanning'], 'DECISION_REQUIRES_UI_INVALID'),
      };
    }
    if (kind !== 'clarification') return fail('DECISION_KIND_INVALID');
    if (
      base['publicText'] !== undefined ||
      base['presentationMode'] !== undefined ||
      base['resultSource'] !== undefined ||
      base['requiresUiPlanning'] !== undefined
    ) {
      return fail('DECISION_BRANCH_INVALID');
    }
    const options = expectArray(base['options'], '$/decision/options').map((option, index) => {
      const record = expectRecord(
        option,
        `$/decision/options/${index}`,
        ['optionId', 'label', 'value'],
        ['optionId', 'label', 'value'],
      );
      return {
        optionId: expectString(record['optionId'], `$/decision/options/${index}/optionId`),
        label: expectString(record['label'], `$/decision/options/${index}/label`),
        value: expectString(record['value'], `$/decision/options/${index}/value`),
      };
    });
    const presentation = expectString(
      base['suggestedPresentation'],
      '$/decision/suggestedPresentation',
    );
    if (!['chips', 'select', 'text'].includes(presentation)) {
      return fail('DECISION_PRESENTATION_INVALID');
    }
    return {
      decisionVersion: '1',
      kind,
      missingSlots: expectStringArray(base['missingSlots'], '$/decision/missingSlots', true),
      options,
      publicQuestion: expectString(base['publicQuestion'], '$/decision/publicQuestion'),
      suggestedPresentation: presentation as 'chips' | 'select' | 'text',
    };
  } catch (error) {
    if (error instanceof ConversationalContractError) throw error;
    return fail('DECISION_SHAPE_INVALID');
  }
}

function parseSurface(
  value: unknown,
):
  | (ConversationTaskSurface & { readonly interactive: false })
  | (ConversationTaskSurface & { readonly interactive: true }) {
  const record = expectRecord(
    value,
    '$/task/currentSurface',
    ['surfaceId', 'surfaceEpoch', 'surfaceRevision', 'interactive'],
    ['surfaceId', 'surfaceEpoch', 'surfaceRevision', 'interactive'],
  );
  const shared = {
    surfaceId: expectString(record['surfaceId'], '$/task/currentSurface/surfaceId'),
    surfaceEpoch: expectSafeInteger(
      record['surfaceEpoch'],
      '$/task/currentSurface/surfaceEpoch',
      1,
    ),
    surfaceRevision: expectSafeInteger(
      record['surfaceRevision'],
      '$/task/currentSurface/surfaceRevision',
      0,
    ),
  };
  return boolean(record['interactive'], 'TASK_SURFACE_INTERACTIVE_INVALID')
    ? { ...shared, interactive: true }
    : { ...shared, interactive: false };
}

export function parseActiveConversationTaskContext(value: unknown): ActiveConversationTaskContext {
  try {
    const record = expectRecord(
      value,
      '$/task',
      [
        'taskContextVersion',
        'taskId',
        'capabilityId',
        'stateVersion',
        'status',
        'allowedReadToolIds',
        'actionDefinitionIds',
        'lastToolInvocation',
        'lastToolResultProjection',
        'currentSurface',
        'workflowGuard',
        'restoration',
      ],
      [
        'taskContextVersion',
        'taskId',
        'capabilityId',
        'stateVersion',
        'status',
        'allowedReadToolIds',
        'actionDefinitionIds',
      ],
    );
    expectLiteral(record['taskContextVersion'], '1', '$/task/taskContextVersion');
    const common = {
      taskContextVersion: '1' as const,
      taskId: expectString(record['taskId'], '$/task/taskId'),
      capabilityId: expectString(record['capabilityId'], '$/task/capabilityId'),
      stateVersion: expectSafeInteger(record['stateVersion'], '$/task/stateVersion', 1),
      allowedReadToolIds: expectStringArray(
        record['allowedReadToolIds'],
        '$/task/allowedReadToolIds',
        true,
      ),
      actionDefinitionIds: expectStringArray(
        record['actionDefinitionIds'],
        '$/task/actionDefinitionIds',
        true,
      ),
      lastToolInvocation: optionalIdentity(
        record['lastToolInvocation'],
        'TASK_TOOL_INVOCATION_INVALID',
      ),
      lastToolResultProjection: optionalIdentity(
        record['lastToolResultProjection'],
        'TASK_TOOL_RESULT_INVALID',
      ),
      workflowGuard: optionalIdentity(record['workflowGuard'], 'TASK_WORKFLOW_GUARD_INVALID'),
    };
    const status = expectString(record['status'], '$/task/status');
    if (status === 'active') {
      if (record['restoration'] !== undefined) return fail('TASK_BRANCH_INVALID');
      const currentSurface =
        record['currentSurface'] === undefined ? undefined : parseSurface(record['currentSurface']);
      if (currentSurface !== undefined && !currentSurface.interactive) {
        return fail('ACTIVE_SURFACE_MUST_BE_INTERACTIVE');
      }
      return { ...common, status, ...(currentSurface === undefined ? {} : { currentSurface }) };
    }
    if (status !== 'read_only') return fail('TASK_STATUS_INVALID');
    const currentSurface = parseSurface(record['currentSurface']);
    if (currentSurface.interactive) return fail('HISTORY_SURFACE_MUST_BE_READ_ONLY');
    let restoration: ArtifactIdentity;
    try {
      restoration = parseArtifactIdentity(record['restoration']);
    } catch {
      return fail('TASK_RESTORATION_INVALID');
    }
    return { ...common, currentSurface, restoration, status };
  } catch (error) {
    if (error instanceof ConversationalContractError) throw error;
    return fail('TASK_CONTEXT_SHAPE_INVALID');
  }
}
