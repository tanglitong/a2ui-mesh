import {
  AgentExecutionGateway,
  AuthorizedReadToolLoop,
  DirectProviderAdapter,
  ModelDataProjector,
  ReadToolCandidateResolver,
  createEnvelope,
  parseAgentTurnDecisionCandidate,
  type AgentClock,
  type AgentIdGenerator,
  type AgentTurnDecisionCandidate,
  type CandidateSchemaValidator,
  type ContentEnvelope,
  type JsonArtifactIdentity,
  type ModelEgressTransport,
  type NormalizedReadToolInvocation,
  type ReadToolLoopIds,
  type RegisteredAgentExecutionProfile,
  type RegisteredReadTool,
  type SubjectAuthorizationScopePayload,
} from '@a2ui-mesh/agent-runtime';
import {
  parseJsonObject,
  parseJsonValue,
  type ArtifactIdentity,
  type JsonObject,
  type JsonValue,
} from '@a2ui-mesh/contracts';
import type { TenantPartitionKey } from '@a2ui-mesh/scenario-runtime';

const partition: TenantPartitionKey = {
  environment: 'development',
  organizationId: 'a2ui-mesh-demo',
  projectId: 'react-demo',
  tenantId: 'local-demo',
};

const identity = (name: string, character: string): JsonArtifactIdentity => ({
  payloadDigest: character.repeat(64),
  ref: `urn:a2ui-mesh:dynamic-v2:${name}:1`,
});

const integrationSet = identity('integration-set', '1');
const portContract = identity('port-contract', '2');
const portBinding = identity('port-binding', '3');
const sourceSchema = identity('model-source-schema', '5');
const rowReceipt = identity('row-authorization', '6');
const historyHead = identity('history-head', '7');

class RuntimeClock implements AgentClock {
  now(): Date {
    return new Date();
  }
}

class RuntimeIds implements AgentIdGenerator, ReadToolLoopIds {
  #next = 0;

  next(kind: 'decision' | 'egress_authorization'): string {
    this.#next += 1;
    return `${kind}-${this.#next}`;
  }

  nextEgressAuthorizationId(step: number): string {
    return `decision-egress-${step}-${++this.#next}`;
  }

  nextToolCallId(step: number): string {
    return `decision-tool-${step}-${++this.#next}`;
  }
}

export interface DynamicReadToolDefinition {
  readonly description: string;
  readonly inputJsonSchema: JsonObject;
  readonly toolId: string;
  readonly toolVersion: string;
  validateInput(input: unknown): Promise<JsonObject>;
}

export interface DynamicReadExecutionResult {
  readonly modelData: JsonObject;
  readonly uiData: JsonObject;
}

export interface DynamicDecisionRuntimeOptions {
  readonly modelId: string;
  readonly readTools: readonly DynamicReadToolDefinition[];
  readonly transportFactory: (profile: RegisteredAgentExecutionProfile) => ModelEgressTransport;
  executeRead(
    invocation: NormalizedReadToolInvocation,
    abortSignal: AbortSignal,
    context: { readonly threadId: string },
  ): Promise<DynamicReadExecutionResult>;
}

export interface DynamicDecisionRunResult {
  readonly decision: AgentTurnDecisionCandidate;
  readonly lastToolInvocation?: ArtifactIdentity;
  readonly lastToolInput?: JsonObject;
  readonly lastToolId?: string;
  readonly toolUiData?: JsonObject;
}

export interface DynamicDecisionRuntime {
  run(input: {
    readonly abortSignal: AbortSignal;
    readonly platformRunId: string;
    readonly threadId: string;
    readonly history?: readonly JsonObject[];
    readonly taskContext?: JsonObject;
    readonly utterance: string;
  }): Promise<DynamicDecisionRunResult>;
}

interface DelegateReadCandidate {
  readonly decisionVersion: '1';
  readonly kind: 'delegate_read';
  readonly toolId: string;
}

type AgentRoutingCandidate = AgentTurnDecisionCandidate | DelegateReadCandidate;

function parseAgentRoutingCandidate(value: unknown): AgentRoutingCandidate {
  const object = parseJsonObject(value, '$/routingCandidate');
  if (object['kind'] !== 'delegate_read') return parseAgentTurnDecisionCandidate(object);
  if (
    object['decisionVersion'] !== '1' ||
    typeof object['toolId'] !== 'string' ||
    object['toolId'].length === 0 ||
    Object.keys(object).some((key) => !['decisionVersion', 'kind', 'toolId'].includes(key))
  ) {
    throw new Error('DELEGATE_READ_CANDIDATE_INVALID');
  }
  return { decisionVersion: '1', kind: 'delegate_read', toolId: object['toolId'] };
}

const candidateValidator: CandidateSchemaValidator = {
  validate(_schema, outputKind, value): Promise<JsonValue> {
    if (outputKind === 'tool_candidate') {
      return Promise.resolve(parseJsonValue(parseJsonObject(value, '$/toolCandidate')));
    }
    if (outputKind !== 'structured_candidate') {
      return Promise.reject(new Error('DECISION_OUTPUT_KIND_INVALID'));
    }
    return Promise.resolve(parseJsonValue(parseAgentRoutingCandidate(value)));
  },
};

function openAiToolDefinition(tool: DynamicReadToolDefinition, index: number): JsonValue {
  // Provider function names are intentionally decoupled from Mesh Tool IDs. OpenAI-compatible
  // providers only accept a restricted identifier alphabet, while Mesh IDs use semantic dots.
  const providerName = `mesh_tool_${index + 1}`;
  return {
    providerName,
    toolId: tool.toolId,
    toolVersion: tool.toolVersion,
    type: 'function',
    function: {
      name: providerName,
      description: tool.description,
      parameters: tool.inputJsonSchema,
    },
  };
}

const decisionOutputSchema: JsonObject = {
  oneOf: [
    {
      type: 'object',
      additionalProperties: false,
      required: [
        'decisionVersion',
        'kind',
        'missingSlots',
        'options',
        'publicQuestion',
        'suggestedPresentation',
      ],
      properties: {
        decisionVersion: { const: '1' },
        kind: { const: 'clarification' },
        missingSlots: { type: 'array', items: { type: 'string' }, minItems: 1 },
        options: {
          type: 'array',
          items: {
            type: 'object',
            additionalProperties: false,
            required: ['label', 'optionId', 'value'],
            properties: {
              label: { type: 'string' },
              optionId: { type: 'string' },
              value: { type: 'string' },
            },
          },
        },
        publicQuestion: { type: 'string' },
        suggestedPresentation: { enum: ['chips', 'select', 'text'] },
      },
    },
    {
      type: 'object',
      additionalProperties: false,
      required: [
        'decisionVersion',
        'kind',
        'presentationMode',
        'publicText',
        'resultSource',
        'requiresUiPlanning',
      ],
      properties: {
        decisionVersion: { const: '1' },
        kind: { const: 'respond' },
        presentationMode: { enum: ['auto', 'cards', 'list', 'statistics', 'table'] },
        publicText: { type: 'string' },
        resultSource: { enum: ['active_task', 'none', 'tool_result'] },
        requiresUiPlanning: { type: 'boolean' },
      },
    },
  ],
};

function routingOutputSchema(toolIds: readonly string[]): JsonObject {
  return {
    oneOf: [
      ...(decisionOutputSchema['oneOf'] as JsonValue[]),
      {
        type: 'object',
        additionalProperties: false,
        required: ['decisionVersion', 'kind', 'toolId'],
        properties: {
          decisionVersion: { const: '1' },
          kind: { const: 'delegate_read' },
          toolId: { enum: [...toolIds] },
        },
      },
    ],
  };
}

/** Builds the reusable Decision Pass + authorized READ loop used by the Demo Gateway. */
export async function createDynamicDecisionRuntime(
  options: DynamicDecisionRuntimeOptions,
): Promise<DynamicDecisionRuntime> {
  if (options.readTools.length === 0) throw new Error('READ_TOOL_REGISTRY_EMPTY');
  const readTools = new Map(options.readTools.map((tool) => [tool.toolId, tool]));
  if (readTools.size !== options.readTools.length) throw new Error('READ_TOOL_ID_DUPLICATE');
  const inputSchemas = new Map(
    options.readTools.map((tool, index) => [
      tool.toolId,
      identity(`tool-input-schema:${tool.toolId}`, String((index + 4) % 10)),
    ]),
  );
  const clock = new RuntimeClock();
  const ids = new RuntimeIds();
  const gateway = new AgentExecutionGateway({
    candidateValidator,
    clock,
    idGenerator: ids,
    outputContentPolicy: {
      evaluate(_kind, candidate) {
        // Candidate parsing above is the minimum output policy for this private Demo. DYN2-12
        // adds injection and sensitive-content policies without changing the Provider contract.
        return Promise.resolve({
          outcome: 'allow',
          publicContent: candidate,
          reasonCodes: ['SAFE'],
        });
      },
    },
    outputContentPolicyPayloadDigest: '8'.repeat(64),
  });
  const prompt = await gateway.registerPrompt({
    allowedPurposes: ['write_text'],
    containsDynamicBusinessData: false,
    promptBundleId: 'dynamic-v2-decision',
    promptBundleVersion: '1',
    sourceScenarioPackPayloadDigest: '9'.repeat(64),
    systemInstructions: [
      'Understand the latest user request using conversation context.',
      'Use only registered READ tools. Never issue COMMAND, endpoint, credential or server fields.',
      'The first routing step has no callable tools. If business data is needed, return delegate_read with exactly one registered toolId; do not invent arguments or claim that a query started.',
      'A respond candidate is a complete final answer for this turn. Never respond with progress or future-work text such as please wait, let me query, querying now, or I will look it up. When the requested answer depends on registered business data, delegate_read in this routing step.',
      'After delegate_read, the runtime exposes exactly one native Provider Tool. You MUST call it once with complete arguments. Never emit a normal response before that Tool succeeds.',
      'If a required business entity or field is missing, return a clarification candidate.',
      'After a Tool succeeds, return respond with resultSource=tool_result and requiresUiPlanning=true.',
      'When the user only asks to change the active result to table, cards, list or statistics, do not call a Tool; return respond with resultSource=active_task, the requested presentationMode and requiresUiPlanning=true.',
      'Preserve the active task query and selected fields on presentation-only turns. Never claim active_task when no active task context exists.',
      'Use presentationMode=auto when the user did not request a result layout. Use resultSource=none when no result should be planned.',
    ],
  });
  const profile = await gateway.registerProfile(
    {
      adapterId: 'direct-openai-compatible',
      allowedDataClassifications: ['internal'],
      allowedPurposes: ['write_text'],
      executionRegion: 'local-demo',
      modelId: options.modelId,
      profileId: 'dynamic-v2-provider',
      providerId: 'openai-compatible',
      timeoutMs: 30_000,
    },
    (registered) =>
      new DirectProviderAdapter({
        profile: registered,
        resolvePrompt: (digest) => Promise.resolve(gateway.resolvePrompt(digest)),
        transport: options.transportFactory(registered),
      }),
  );
  const projector = new ModelDataProjector(() => clock.now());
  const modelPolicy = await projector.registerPolicy({
    allowRestricted: false,
    allowedPurposes: ['write_text'],
    maxOutputBytes: 128_000,
    policyId: 'dynamic-v2-decision-model-data',
    policyVersion: '1',
    projectionSchemaId: 'DynamicDecisionModelData@1',
    rules: [
      {
        classification: 'internal',
        required: true,
        sourcePointer: '/data',
        targetPointer: '/data',
      },
    ],
    sourceSchema,
  });
  const registeredTools = new Map<string, RegisteredReadTool>(
    options.readTools.map((tool) => [
      tool.toolId,
      {
        effect: 'READ',
        inputSchema: inputSchemas.get(tool.toolId) ?? identity('invalid-tool-schema', '0'),
        integrationSet,
        partition,
        portBinding,
        portContract,
        registrationId: 'dynamic-v2-demo',
        requirementId: `${tool.toolId}.read`,
        toolId: tool.toolId,
        toolVersion: tool.toolVersion,
      },
    ]),
  );
  const authorizations = new Map<string, ContentEnvelope<SubjectAuthorizationScopePayload>>();
  const threadByRun = new Map<string, string>();
  const uiDataByRun = new Map<string, JsonObject>();
  const toolInputByRun = new Map<string, JsonObject>();
  const resolver = new ReadToolCandidateResolver({
    authority: { isCurrent: () => Promise.resolve(true) },
    registry: {
      resolve(request) {
        return Promise.resolve(
          registeredTools.get(request.toolId)?.toolVersion === request.toolVersion
            ? registeredTools.get(request.toolId)
            : undefined,
        );
      },
    },
    schemas: {
      validate(schema, input) {
        const toolId = [...inputSchemas].find(
          ([, candidate]) => candidate.payloadDigest === schema.payloadDigest,
        )?.[0];
        const tool = toolId === undefined ? undefined : readTools.get(toolId);
        if (tool === undefined) throw new Error('TOOL_NOT_REGISTERED');
        return tool.validateInput(input);
      },
    },
  });
  const loop = new AuthorizedReadToolLoop({
    clock,
    executor: {
      async execute(invocation, abortSignal) {
        const authorizationDigest = invocation.payload.subjectAuthorizationScope['payloadDigest'];
        if (typeof authorizationDigest !== 'string') {
          return { outcome: 'failure', reasonCode: 'SUBJECT_AUTHORIZATION_INVALID' };
        }
        const authorization = authorizations.get(authorizationDigest);
        if (authorization === undefined) {
          return { outcome: 'failure', reasonCode: 'SUBJECT_AUTHORIZATION_NOT_FOUND' };
        }
        const threadId = threadByRun.get(invocation.payload.platformRunId);
        if (threadId === undefined) {
          return { outcome: 'failure', reasonCode: 'RUN_THREAD_CONTEXT_NOT_FOUND' };
        }
        const result = await options.executeRead(invocation, abortSignal, { threadId });
        toolInputByRun.set(
          invocation.payload.platformRunId,
          structuredClone({
            ...invocation.payload.normalizedInput,
            $toolId: invocation.payload.toolId,
          }),
        );
        const receipt = await createEnvelope('read-execution-receipt', { data: result.modelData });
        uiDataByRun.set(invocation.payload.platformRunId, structuredClone(result.uiData));
        return {
          authorizedProjection: await projector.project({
            authorization,
            expiresAt: authorization.payload.expiresAt,
            policyPayloadDigest: modelPolicy.payloadDigest,
            purpose: 'write_text',
            sourceData: receipt,
            sourceDataVersion: authorization.payload.sourceVersion,
          }),
          outcome: 'success',
          receipt,
        };
      },
    },
    gateway,
    ids,
    resolver,
    usageMeter: { costMinorUnits: () => Promise.resolve(1) },
  });

  return {
    async run(input): Promise<DynamicDecisionRunResult> {
      threadByRun.set(input.platformRunId, input.threadId);
      const now = clock.now();
      const expiresAt = new Date(now.getTime() + 5 * 60_000).toISOString();
      const authorization = await createEnvelope('subject-authorization', {
        authEpoch: 1,
        expiresAt,
        membershipVersion: 'demo-membership-1',
        partition,
        rolesVersion: 'demo-roles-1',
        rowLevelAuthorizationReceipt: rowReceipt,
        sourceSchema,
        sourceVersion: 'dynamic-v2-demo-1',
        userId: 'demo-user',
      });
      authorizations.set(authorization.payloadDigest, authorization);
      const source = await createEnvelope('decision-source', {
        data: {
          utterance: input.utterance,
          history: (input.history ?? []).map((message) => structuredClone(message)),
          registeredReadTools: options.readTools.map(({ description, toolId }) => ({
            description,
            toolId,
          })),
          taskContext: input.taskContext ?? {},
        },
      });
      const initialProjection = await projector.project({
        authorization,
        expiresAt,
        policyPayloadDigest: modelPolicy.payloadDigest,
        purpose: 'write_text',
        sourceData: source,
        sourceDataVersion: 'dynamic-v2-demo-1',
      });
      const control = {
        agentExecutionProfilePayloadDigest: profile.payloadDigest,
        attemptId: `attempt:${input.platformRunId}`,
        classificationCounts: {},
        expectedStateVersion: 1,
        partition,
        platformRunId: input.platformRunId,
        registrationId: 'dynamic-v2-demo',
        scenarioSessionId: `session:${input.threadId}`,
        threadId: input.threadId,
      } as const;
      const executionPolicy = {
        allowedExecutionRegions: ['local-demo'],
        fallbackMode: 'disabled',
        fallbackProfilePayloadDigests: [],
        maximumAttempts: 1,
        maximumRequestBytes: 128_000,
        policyId: 'dynamic-v2-decision',
        primaryProfilePayloadDigest: profile.payloadDigest,
      } as const;
      const messages = [
        {
          content: [
            {
              projectionPayloadDigest: initialProjection.projection.payloadDigest,
              schemaId: initialProjection.projection.payload.projectionSchemaId,
              type: 'json' as const,
              value: initialProjection.projection.payload.data,
            },
          ],
          role: 'user' as const,
        },
      ];
      try {
        const routingPrepared = await gateway.prepare({
          allowedReadTools: [],
          authorizedProjections: [initialProjection],
          canonicalHistoryHead: historyHead,
          control: { ...control, attemptId: `${control.attemptId}:route` },
          egressAuthorizationId: `egress:${input.platformRunId}:route`,
          executionPolicy,
          messages,
          modelDataPolicyPayloadDigest: modelPolicy.payloadDigest,
          outputSchema: routingOutputSchema(options.readTools.map(({ toolId }) => toolId)),
          purpose: 'write_text',
          trustedPromptBundlePayloadDigest: prompt.payloadDigest,
        });
        const routingResult = await gateway.execute(routingPrepared, input.abortSignal);
        if (routingResult.status !== 'accepted') throw new Error(routingResult.reasonCode);
        const routingCandidate = parseAgentRoutingCandidate(routingResult.publicContent.payload);
        if (routingCandidate.kind !== 'delegate_read') {
          return { decision: routingCandidate };
        }
        const delegatedToolIndex = options.readTools.findIndex(
          ({ toolId }) => toolId === routingCandidate.toolId,
        );
        const delegatedTool = options.readTools[delegatedToolIndex];
        if (delegatedTool === undefined) throw new Error('DELEGATED_READ_TOOL_NOT_REGISTERED');
        const result = await loop.run({
          abortSignal: input.abortSignal,
          allowedReadTools: [openAiToolDefinition(delegatedTool, delegatedToolIndex)],
          authority: {
            authEpoch: 1,
            integrationSet,
            membershipVersion: 'demo-membership-1',
            partition,
            platformRunId: input.platformRunId,
            registrationId: 'dynamic-v2-demo',
            subjectAuthorizationScope: authorization,
          },
          budget: {
            maximumCostMinorUnits: 8,
            maximumModelSteps: 4,
            maximumProviderAttempts: 4,
            maximumRunMs: 60_000,
            maximumToolCalls: 2,
          },
          prepare: {
            authorizedProjections: [initialProjection],
            canonicalHistoryHead: historyHead,
            control,
            egressAuthorizationId: `egress:${input.platformRunId}`,
            executionPolicy,
            messages,
            modelDataPolicyPayloadDigest: modelPolicy.payloadDigest,
            outputSchema: decisionOutputSchema,
            purpose: 'write_text',
            trustedPromptBundlePayloadDigest: prompt.payloadDigest,
          },
        });
        if (result.status !== 'accepted') throw new Error(result.reasonCode);
        const lastStep = result.steps.at(-1);
        const recordedToolId = toolInputByRun.get(input.platformRunId)?.['$toolId'];
        return {
          decision: parseAgentTurnDecisionCandidate(result.output.publicContent.payload),
          ...(lastStep === undefined ? {} : { lastToolInvocation: lastStep.invocation }),
          ...(toolInputByRun.has(input.platformRunId)
            ? {
                lastToolId: typeof recordedToolId === 'string' ? recordedToolId : '',
                lastToolInput: Object.fromEntries(
                  Object.entries(toolInputByRun.get(input.platformRunId) ?? {}).filter(
                    ([key]) => key !== '$toolId',
                  ),
                ),
              }
            : {}),
          ...(uiDataByRun.has(input.platformRunId)
            ? { toolUiData: structuredClone(uiDataByRun.get(input.platformRunId) ?? {}) }
            : {}),
        };
      } finally {
        // Tool handlers resolve the owning thread through this transient index.
        // Provider failures and user cancellation must release it as well.
        threadByRun.delete(input.platformRunId);
      }
    },
  };
}
