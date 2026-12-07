import { parseJsonObject, type ArtifactIdentity, type JsonObject } from '@a2ui-mesh/contracts';
import type { GenerativeCompileContext } from '@a2ui-mesh/generative-ui-core';
import {
  ActiveTaskSurfaceCoordinator,
  SafeUiPlanningRuntime,
  applyFormConstraintManifestToCandidate,
  type PreparedGenerativeUiPublication,
  type SafeUiPlanCandidateProducer,
  type UiPlanningActionDefinition,
  type UiPlanningBindingDefinition,
  type UiPlanningCollectionDefinition,
} from '@a2ui-mesh/platform-gateway';

import { demoCatalogPromptProjection, demoGenerativeCatalogAuthority } from './demo-catalog.js';
import type { DynamicDecisionRuntime } from './decision-runtime.js';
import { foodCustomizationFormManifest } from './form-policies.js';
import {
  createEvidenceBoundPublicSummary,
  type EvidenceBoundPublicSummary,
} from './public-summary.js';

export interface ConversationalOrchestratorResult {
  readonly actionAuthority: JsonObject;
  readonly calledTool: boolean;
  readonly publication?: PreparedGenerativeUiPublication;
  readonly publicSummaryEvidence?: ArtifactIdentity;
  readonly publicText: string;
  readonly taskId: string;
}

function bindingsFor(data: JsonObject): UiPlanningBindingDefinition[] {
  const bindings: UiPlanningBindingDefinition[] = Object.keys(data).map((key) => ({
    bindingId: key,
    kind: 'root',
    path: `/${key.replaceAll('~', '~0').replaceAll('/', '~1')}`,
  }));
  const aggregations = data['aggregations'];
  if (aggregations !== null && typeof aggregations === 'object' && !Array.isArray(aggregations)) {
    for (const key of Object.keys(aggregations)) {
      bindings.push({
        bindingId: `aggregation.${key}`,
        kind: 'root',
        path: `/aggregations/${key}`,
      });
    }
  }
  const workflow = data['workflow'];
  if (workflow !== null && typeof workflow === 'object' && !Array.isArray(workflow)) {
    for (const key of Object.keys(workflow)) {
      bindings.push({
        bindingId: `workflow.${key}`,
        kind: 'root',
        path: `/workflow/${key.replaceAll('~', '~0').replaceAll('/', '~1')}`,
      });
    }
  }
  return bindings;
}

interface PlanningManifest {
  readonly actions: UiPlanningActionDefinition[];
  readonly bindings: UiPlanningBindingDefinition[];
  readonly collections: UiPlanningCollectionDefinition[];
}

function applyProjectFormConstraints(value: unknown, uiData: JsonObject): unknown {
  if (uiData['entity'] !== 'menu_item_detail') return value;
  return applyFormConstraintManifestToCandidate(value, foodCustomizationFormManifest);
}

function addRootBinding(
  bindings: UiPlanningBindingDefinition[],
  bindingId: string,
  path: string,
): void {
  if (!bindings.some((binding) => binding.bindingId === bindingId)) {
    bindings.push({ bindingId, kind: 'root', path });
  }
}

function planningManifestFor(data: JsonObject): PlanningManifest {
  const bindings = bindingsFor(data);
  const collections: UiPlanningCollectionDefinition[] = [];
  const actions: UiPlanningActionDefinition[] = [];
  const entity = data['entity'];
  const workflow = data['workflow'];
  if ((entity === 'user' || entity === 'customer') && Array.isArray(data['rows'])) {
    const itemKeyPath = entity === 'user' ? '/userId' : '/customerId';
    collections.push({ collectionId: 'business-results', itemKeyPath, rootPath: '/rows' });
    const firstRow = data['rows'][0];
    if (firstRow !== null && typeof firstRow === 'object' && !Array.isArray(firstRow)) {
      for (const field of Object.keys(firstRow)) {
        bindings.push({
          bindingId: `result.${field}`,
          collectionId: 'business-results',
          itemPath: `/${field.replaceAll('~', '~0').replaceAll('/', '~1')}`,
          kind: 'collection',
        });
      }
    }
  }
  if (entity === 'menu_item' && Array.isArray(data['rows'])) {
    collections.push({ collectionId: 'menu-items', itemKeyPath: '/dishId', rootPath: '/rows' });
    for (const [bindingId, itemPath] of [
      ['menuItem.dishId', '/dishId'],
      ['menuItem.name', '/name'],
      ['menuItem.description', '/description'],
      ['menuItem.priceMinor', '/priceMinor'],
    ] as const) {
      bindings.push({
        bindingId,
        collectionId: 'menu-items',
        itemPath,
        kind: 'collection',
      });
    }
    actions.push({
      actionDefinitionId: 'item.select',
      allowedCapabilityIds: ['Button'],
      contextBindings: { dishId: 'menuItem.dishId' },
      effect: 'READ',
      eventName: 'item.select',
      executionBoundary: 'STANDARD',
    });
  }
  if (entity === 'menu_item_detail') {
    addRootBinding(bindings, 'item.dishId', '/item/dishId');
    addRootBinding(bindings, 'item.name', '/item/name');
    addRootBinding(bindings, 'item.description', '/item/description');
    addRootBinding(bindings, 'item.priceMinor', '/item/priceMinor');
    addRootBinding(bindings, 'draft.spicyLevel', '/draft/spicyLevel');
    addRootBinding(bindings, 'draft.quantity', '/draft/quantity');
    actions.push({
      actionDefinitionId: 'quote.refresh',
      allowedCapabilityIds: ['Button'],
      contextBindings: {
        dishId: 'item.dishId',
        quantity: 'draft.quantity',
        spicyLevel: 'draft.spicyLevel',
      },
      effect: 'READ',
      eventName: 'quote.refresh',
      executionBoundary: 'STANDARD',
    });
  }
  if (entity === 'food_quote') {
    if (
      workflow === null ||
      typeof workflow !== 'object' ||
      Array.isArray(workflow) ||
      workflow['state'] !== 'QUOTED' ||
      typeof workflow['quoteRef'] !== 'string'
    ) {
      return { actions, bindings, collections };
    }
    addRootBinding(bindings, 'quote.dishName', '/quote/dishName');
    addRootBinding(bindings, 'quote.quantity', '/quote/quantity');
    addRootBinding(bindings, 'quote.spicyLevel', '/quote/spicyLevel');
    addRootBinding(bindings, 'quote.totalMinor', '/quote/totalMinor');
    addRootBinding(bindings, 'quote.currency', '/quote/currency');
    addRootBinding(bindings, 'workflow.quoteRef', '/workflow/quoteRef');
    actions.push({
      actionDefinitionId: 'quote.confirm',
      allowedCapabilityIds: ['Button'],
      contextBindings: { quoteRef: 'workflow.quoteRef' },
      effect: 'TRANSITION',
      eventName: 'quote.confirm',
      executionBoundary: 'STANDARD',
    });
  }
  return { actions, bindings, collections };
}

export class ConversationalGenerativeOrchestrator {
  readonly #planner = new SafeUiPlanningRuntime(demoGenerativeCatalogAuthority());
  readonly #surfaces = new ActiveTaskSurfaceCoordinator();
  readonly #activeTaskByThread = new Map<string, string>();
  readonly #taskState = new Map<
    string,
    {
      readonly query?: JsonObject;
      readonly presentationMode: 'auto' | 'cards' | 'list' | 'statistics' | 'table';
      readonly publicSummary?: EvidenceBoundPublicSummary;
      readonly toolEvidence: readonly ArtifactIdentity[];
      readonly uiData: JsonObject;
    }
  >();

  constructor(
    private readonly decision: DynamicDecisionRuntime,
    private readonly createCandidateProducer: (input: {
      readonly platformRunId: string;
      readonly threadId: string;
    }) => Promise<SafeUiPlanCandidateProducer>,
  ) {}

  async run(input: {
    readonly abortSignal: AbortSignal;
    readonly context: GenerativeCompileContext;
    readonly history: readonly JsonObject[];
    readonly locale?: string;
    readonly platformRunId: string;
    readonly threadId: string;
    readonly utterance: string;
  }): Promise<ConversationalOrchestratorResult> {
    const activeTaskId = this.#activeTaskByThread.get(input.threadId);
    const previous = activeTaskId === undefined ? undefined : this.#taskState.get(activeTaskId);
    const decision = await this.decision.run({
      ...input,
      taskContext:
        previous === undefined
          ? {}
          : {
              activeTaskId: activeTaskId ?? '',
              lastQuery: previous.query ?? {},
              lastPresentationMode: previous.presentationMode,
            },
    });
    let publicText =
      decision.decision.kind === 'clarification'
        ? decision.decision.publicQuestion
        : decision.decision.publicText;
    const capabilityId =
      decision.lastToolId === undefined
        ? (activeTaskId?.split(':')[0] ?? 'conversation')
        : decision.lastToolId === 'business.search'
          ? 'business-search'
          : 'food-order';
    const taskId = `${capabilityId}:${input.threadId}`;
    const presentationMode =
      decision.decision.kind === 'respond' ? decision.decision.presentationMode : 'auto';
    const reusesActiveResult =
      decision.decision.kind === 'respond' && decision.decision.resultSource === 'active_task';
    if (
      decision.lastToolInvocation !== undefined &&
      decision.decision.kind === 'respond' &&
      decision.decision.resultSource !== 'tool_result'
    ) {
      throw new Error('DECISION_TOOL_RESULT_SOURCE_INVALID');
    }
    if (reusesActiveResult && previous === undefined) {
      throw new Error('DECISION_ACTIVE_RESULT_NOT_FOUND');
    }
    let publicSummary: EvidenceBoundPublicSummary | undefined;
    if (
      decision.lastToolInvocation !== undefined &&
      decision.lastToolId !== undefined &&
      decision.lastToolInput !== undefined &&
      decision.toolUiData !== undefined
    ) {
      publicSummary = await createEvidenceBoundPublicSummary({
        normalizedInput: decision.lastToolInput,
        toolId: decision.lastToolId,
        toolInvocation: decision.lastToolInvocation,
        uiData: decision.toolUiData,
      });
      publicText = publicSummary.publicText;
    } else if (
      decision.decision.kind === 'respond' &&
      decision.decision.requiresUiPlanning &&
      reusesActiveResult &&
      previous?.publicSummary !== undefined
    ) {
      // Presentation-only follow-ups retain the last authoritative facts. Provider prose cannot
      // silently change a count while the same committed query projection is being replanned.
      publicSummary = previous.publicSummary;
      publicText = previous.publicSummary.publicText;
    }
    if (
      decision.decision.kind !== 'respond' ||
      !decision.decision.requiresUiPlanning ||
      (decision.toolUiData === undefined && !reusesActiveResult)
    ) {
      return {
        actionAuthority: { allowedActions: [], taskId },
        calledTool: decision.lastToolInvocation !== undefined,
        ...(publicSummary === undefined ? {} : { publicSummaryEvidence: publicSummary.evidence }),
        publicText,
        taskId,
      };
    }
    const uiData = parseJsonObject(
      decision.toolUiData ?? (reusesActiveResult ? previous?.uiData : undefined),
    );
    const toolEvidence =
      decision.lastToolInvocation === undefined
        ? (previous?.toolEvidence ?? [])
        : [decision.lastToolInvocation];
    if (decision.toolUiData !== undefined) {
      this.#taskState.set(taskId, {
        ...(decision.lastToolInput === undefined ? {} : { query: decision.lastToolInput }),
        presentationMode,
        ...(publicSummary === undefined ? {} : { publicSummary }),
        toolEvidence,
        uiData,
      });
      this.#activeTaskByThread.set(input.threadId, taskId);
    } else if (reusesActiveResult && previous !== undefined) {
      this.#taskState.set(taskId, { ...previous, presentationMode });
    }
    return this.#plan({
      ...input,
      publicText,
      presentationMode,
      ...(publicSummary === undefined ? {} : { publicSummaryEvidence: publicSummary.evidence }),
      taskId,
      toolEvidence,
      uiData,
    });
  }

  /** Replans the active food Surface after a server-authorized READ Action. */
  replanFoodAction(input: {
    readonly abortSignal: AbortSignal;
    readonly context: GenerativeCompileContext;
    readonly locale?: string;
    readonly platformRunId: string;
    readonly publicText: string;
    readonly threadId: string;
    readonly toolEvidence: ArtifactIdentity;
    readonly uiData: JsonObject;
  }): Promise<ConversationalOrchestratorResult> {
    const taskId = `food-order:${input.threadId}`;
    if (this.#activeTaskByThread.get(input.threadId) !== taskId) {
      return Promise.reject(new Error('FOOD_TASK_NOT_ACTIVE'));
    }
    this.#taskState.set(taskId, {
      presentationMode: 'auto',
      toolEvidence: [input.toolEvidence],
      uiData: parseJsonObject(input.uiData),
    });
    return this.#plan({
      ...input,
      taskId,
      toolEvidence: [input.toolEvidence],
      uiData: parseJsonObject(input.uiData),
    });
  }

  async #plan(input: {
    readonly abortSignal: AbortSignal;
    readonly context: GenerativeCompileContext;
    readonly locale?: string;
    readonly platformRunId: string;
    readonly publicText: string;
    readonly publicSummaryEvidence?: ArtifactIdentity;
    readonly presentationMode?: 'auto' | 'cards' | 'list' | 'statistics' | 'table';
    readonly taskId: string;
    readonly threadId: string;
    readonly toolEvidence: readonly ArtifactIdentity[];
    readonly uiData: JsonObject;
  }): Promise<ConversationalOrchestratorResult> {
    const producer = await this.createCandidateProducer(input);
    const candidateProducer: SafeUiPlanCandidateProducer = {
      produce: async (producerInput) =>
        applyProjectFormConstraints(await producer.produce(producerInput), input.uiData),
    };
    const manifest = planningManifestFor(input.uiData);
    const workflow = input.uiData['workflow'];
    const orchestrationState =
      workflow !== null &&
      typeof workflow === 'object' &&
      !Array.isArray(workflow) &&
      typeof workflow['state'] === 'string'
        ? `FOOD_${workflow['state']}`
        : input.context.orchestrationState;
    const publication = await this.#planner.plan({
      actions: manifest.actions,
      assistantMessageId: `assistant:${input.platformRunId}`,
      bindings: manifest.bindings,
      candidateProducer,
      catalogPromptProjection: demoCatalogPromptProjection(),
      collections: manifest.collections,
      context: { ...input.context, orchestrationState },
      expiresAt: new Date(Date.now() + 5 * 60_000).toISOString(),
      fallback: { mode: 'text_fallback', text: '数据已查询，但动态界面生成失败。' },
      historyEvidence: {
        ref: `urn:a2ui-mesh:history:${input.threadId}`,
        payloadDigest: '7'.repeat(64),
      },
      isContextCurrent: () => Promise.resolve(!input.abortSignal.aborted),
      ...(input.locale === undefined ? {} : { locale: input.locale }),
      platformRunId: input.platformRunId,
      presentationMode: input.presentationMode ?? 'auto',
      signal: input.abortSignal,
      toolEvidence: input.toolEvidence,
      uiData: input.uiData,
      uiDataSchema: {
        type: 'object',
        required: Object.keys(input.uiData),
      },
    });
    if (publication.mode === 'text_fallback') {
      const rawFailureCodes = publication.evidence.payload['failureCodes'];
      const failureCodes = Array.isArray(rawFailureCodes)
        ? rawFailureCodes.filter((value): value is string => typeof value === 'string')
        : [];
      // Only stable validator/Provider reason codes are logged. Candidate content and business
      // data stay out of logs while local operators can still distinguish a bad plan from a
      // Provider or state failure.
      process.stderr.write(
        `${JSON.stringify({
          event: 'dynamic_ui_planning_failed',
          failureCodes,
          platformRunId: input.platformRunId,
        })}\n`,
      );
    }
    if (publication.checkpoint !== undefined) this.#surfaces.commit(input.taskId, publication);
    return {
      actionAuthority: {
        allowedActions: manifest.actions.map((action) => action.actionDefinitionId),
        stateVersion: input.context.stateVersion,
        taskId: input.taskId,
        ...(publication.checkpoint === undefined
          ? {}
          : {
              checkpointDigest: publication.checkpoint.checkpointDigest,
              surfaceId: publication.checkpoint.surfaceId,
              surfaceRevision: publication.checkpoint.surfaceRevision,
            }),
      },
      calledTool: input.toolEvidence.length > 0,
      publication,
      publicText:
        publication.mode === 'text_fallback' && publication.text !== undefined
          ? publication.text
          : input.publicText,
      ...(input.publicSummaryEvidence === undefined || publication.mode === 'text_fallback'
        ? {}
        : { publicSummaryEvidence: input.publicSummaryEvidence }),
      taskId: input.taskId,
    };
  }

  surfaces(): readonly {
    readonly checkpoint: unknown;
    readonly evidence: ArtifactIdentity;
    readonly interactive: boolean;
    readonly taskId: string;
  }[] {
    return this.#surfaces.snapshot();
  }
}
