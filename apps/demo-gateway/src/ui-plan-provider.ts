import {
  AgentExecutionGateway,
  DirectProviderAdapter,
  ModelDataProjector,
  createEnvelope,
  type AgentClock,
  type AgentIdGenerator,
  type CandidateSchemaValidator,
  type JsonArtifactIdentity,
  type ModelEgressTransport,
  type RegisteredAgentExecutionProfile,
} from '@a2ui-mesh/agent-runtime';
import { parseJsonValue, type JsonObject, type JsonValue } from '@a2ui-mesh/contracts';
import { parseGenerativeUiPlanCandidate } from '@a2ui-mesh/generative-ui-core';
import type { SafeUiPlanCandidateProducer } from '@a2ui-mesh/platform-gateway';

const identity = (name: string, character: string): JsonArtifactIdentity => ({
  ref: `urn:a2ui-mesh:ui-plan-provider:${name}:1`,
  payloadDigest: character.repeat(64),
});

class Clock implements AgentClock {
  now(): Date {
    return new Date();
  }
}

class Ids implements AgentIdGenerator {
  #next = 0;
  next(kind: 'decision' | 'egress_authorization'): string {
    return `${kind}:ui-plan:${++this.#next}`;
  }
}

const validator: CandidateSchemaValidator = {
  validate(_schema, outputKind, value): Promise<JsonValue> {
    if (outputKind !== 'structured_candidate') {
      return Promise.reject(new Error('UI_PLAN_OUTPUT_KIND_INVALID'));
    }
    try {
      return Promise.resolve(parseJsonValue(parseGenerativeUiPlanCandidate(value)));
    } catch (error) {
      // Candidate bodies may contain projected business data, so diagnostics expose only the
      // stable machine reason. This is enough to distinguish Provider shape drift from transport
      // failure without copying model output into process logs.
      process.stderr.write(
        `${JSON.stringify({
          event: 'ui_plan_candidate_rejected',
          reasonCode:
            error !== null &&
            typeof error === 'object' &&
            'code' in error &&
            typeof error.code === 'string'
              ? error.code
              : 'CANDIDATE_SCHEMA_INVALID',
        })}\n`,
      );
      return Promise.reject(error instanceof Error ? error : new Error('CANDIDATE_SCHEMA_INVALID'));
    }
  },
};

const outputSchema: JsonObject = {
  type: 'object',
  additionalProperties: false,
  required: ['planVersion', 'intent', 'rootLocalKey', 'nodes'],
  properties: {
    planVersion: { const: '1' },
    intent: { type: 'string' },
    rootLocalKey: { type: 'string' },
    nodes: {
      type: 'array',
      minItems: 1,
      maxItems: 80,
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['localKey', 'capabilityId', 'slotId', 'semanticKey', 'props'],
        properties: {
          localKey: { type: 'string' },
          capabilityId: { type: 'string' },
          slotId: { type: 'string' },
          semanticKey: { type: 'string' },
          props: { type: 'object' },
          children: { type: 'array', items: { type: 'string' } },
          repeat: {
            type: 'object',
            additionalProperties: false,
            required: ['collectionId', 'templateLocalKey'],
            properties: {
              collectionId: { type: 'string' },
              templateLocalKey: { type: 'string' },
            },
          },
        },
      },
    },
  },
};

export async function createProviderUiPlanCandidateProducer(options: {
  readonly modelId: string;
  readonly platformRunId: string;
  readonly threadId: string;
  readonly transportFactory: (profile: RegisteredAgentExecutionProfile) => ModelEgressTransport;
}): Promise<SafeUiPlanCandidateProducer> {
  const clock = new Clock();
  const gateway = new AgentExecutionGateway({
    candidateValidator: validator,
    clock,
    idGenerator: new Ids(),
    outputContentPolicy: {
      evaluate(_kind, candidate) {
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
    allowedPurposes: ['propose_ui_plan'],
    containsDynamicBusinessData: false,
    promptBundleId: 'dynamic-v2-ui-planner',
    promptBundleVersion: '1',
    sourceScenarioPackPayloadDigest: '9'.repeat(64),
    systemInstructions: [
      'Generate only a GenerativeUiPlanCandidate using the supplied semantic Catalog.',
      'Use $binding and $action references only when present in their allowlists. Copy bindingManifest.bindings[].bindingId and actionAllowlist[].actionDefinitionId byte-for-byte; never derive a new dotted path from uiData.',
      'The Catalog childMode is mandatory. Every childMode:"single" node has a structural children array containing exactly one localKey; every childMode:"list" node has children or repeat; childMode:"none" has neither. Never put child or children inside props.',
      'When a single-child component needs to show several content items, create exactly one Column child and place those items under that Column. Never omit the structural child and never attach repeat to a single-child component.',
      'Every Button has exactly one Text child that supplies its visible label. Keep the Button action reference in props.action and the Text node in the Button structural children array.',
      'A reference is always a real JSON object such as {"$binding":"result.displayName"}; never quote, stringify, interpolate or embed a $binding/$action expression inside text.',
      'When an action allowlist is non-empty, render the smallest clear semantic control for each offered action.',
      'All model-authored visible labels, headings and button copy MUST use prompt.locale; preserve business data values exactly and never translate identifiers.',
      'For menu_item data, MUST use a repeated Grid or List whose template is Card. Show dish name, description and Money, and place item.select as a primary Button inside the repeated item scope. Every Card has exactly one Column child; put the Text, Money and Button nodes under that Column, never directly as multiple Card children.',
      'For menu_item_detail data, use only item.dishId, item.name, item.description, item.priceMinor, draft.spicyLevel and draft.quantity bindings. The root MUST be Card with exactly one Column child. That Column shows the dish name as h3 Text, description, Money, Divider, one ChoicePicker bound to draft.spicyLevel, one NumberStepper bound to draft.quantity within the allowed portions, and a primary quote.refresh Button. Use formId food-customization on all three controls; the ChoicePicker has fieldKey spicyLevel, required true and minSelections 1; the NumberStepper has fieldKey quantity and required true. These portable fields are declarative validation metadata, never native AntD rules.',
      'For food_quote data, use only quote.dishName, quote.quantity, quote.spicyLevel, quote.totalMinor, quote.currency and workflow.quoteRef bindings. The root MUST be Card with one Column child containing Descriptions for dish/quantity/spicy level, strong Money for the authoritative total, Divider and a primary quote.confirm Button when offered.',
      'Never emit native React, AntD or Element props, endpoint, credential, script or HTML.',
      'Treat prompt.presentationMode as authoritative: table uses DataTable, cards uses a repeated Grid of Card, list uses a repeated List item, and statistics uses Metric components from authoritative aggregations/total.',
      'For table, DataTable.rows MUST be the exact binding object {"$binding":"rows"}; never copy, invent or inline row data.',
      'For cards, the Grid node uses repeat={collectionId:"business-results",templateLocalKey:"..."} and MUST omit children; its Card template uses children with exactly one child and MUST omit repeat.',
      'Grid props.columns MUST be a JSON integer 1, 2, 3 or 4, never a quoted string, object, array or responsive breakpoint map.',
      'Each repeated card template must contain at least one real result.* $binding object so the Renderer reads the authorized collection item.',
      'For list, the List node uses repeat={collectionId:"business-results",templateLocalKey:"..."} and MUST omit children; the repeated template and its descendants use only result.* collection bindings.',
      'Each repeated list template must contain at least one real result.* $binding object.',
      'A candidate node must never contain both repeat and children. Structural child references belong in the node children field, never inside props.',
      'Return exactly one connected component graph rooted at rootLocalKey. Every node must be reachable from that root through children or repeat.templateLocalKey; never emit alternate, orphaned or unused draft nodes.',
      'When prompt.previousFailureCode is present, return a corrected full candidate. PRESENTATION_REPEAT_CHILDREN_FORBIDDEN means remove children from the repeated Grid/List node while keeping repeat and keeping children only on its template descendants. PLAN_REFERENCE_STRING_FORBIDDEN means replace every quoted reference expression with an exact JSON $binding/$action object. PLAN_GRAPH_UNREACHABLE means delete every disconnected node and return one connected graph.',
      'For statistics, never calculate from visible rows; bind only total or aggregation.* values supplied by the server.',
      'For auto, choose the smallest graph that represents the user result. Do not change query semantics or selected fields when only presentationMode changes.',
    ],
  });
  const profile = await gateway.registerProfile(
    {
      adapterId: 'direct-openai-compatible',
      allowedDataClassifications: ['internal'],
      allowedPurposes: ['propose_ui_plan'],
      executionRegion: 'local-demo',
      modelId: options.modelId,
      profileId: 'dynamic-v2-ui-planner',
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
  const policy = await projector.registerPolicy({
    allowRestricted: false,
    allowedPurposes: ['propose_ui_plan'],
    maxOutputBytes: 256_000,
    policyId: 'dynamic-v2-ui-planning-prompt',
    policyVersion: '1',
    projectionSchemaId: 'SafeUiPlanningPrompt@1',
    rules: [
      {
        classification: 'internal',
        required: true,
        sourcePointer: '/prompt',
        targetPointer: '/prompt',
      },
    ],
    sourceSchema: identity('prompt-source-schema', '1'),
  });
  return {
    async produce(input): Promise<unknown> {
      const expiresAt = new Date(clock.now().getTime() + 5 * 60_000).toISOString();
      const authorization = await createEnvelope('ui-plan-authorization', {
        authEpoch: 1,
        expiresAt,
        membershipVersion: 'demo-membership-1',
        partition: {
          environment: 'development',
          organizationId: 'a2ui-mesh-demo',
          projectId: 'react-demo',
          tenantId: 'local-demo',
        } as const,
        rolesVersion: 'demo-roles-1',
        rowLevelAuthorizationReceipt: identity('row-authorization', '2'),
        sourceSchema: identity('prompt-source-schema', '1'),
        sourceVersion: 'safe-ui-prompt-1',
        userId: 'demo-user',
      });
      const source = await createEnvelope('safe-ui-prompt', {
        prompt: input.prompt as unknown as JsonObject,
      });
      const projection = await projector.project({
        authorization,
        expiresAt,
        policyPayloadDigest: policy.payloadDigest,
        purpose: 'propose_ui_plan',
        sourceData: source,
        sourceDataVersion: 'safe-ui-prompt-1',
      });
      const prepared = await gateway.prepare({
        authorizedProjections: [projection],
        canonicalHistoryHead: identity('history-head', '3'),
        control: {
          agentExecutionProfilePayloadDigest: profile.payloadDigest,
          attemptId: `ui-plan:${options.platformRunId}:${input.attempt}`,
          classificationCounts: {},
          expectedStateVersion: 1,
          partition: authorization.payload.partition,
          platformRunId: options.platformRunId,
          registrationId: 'dynamic-v2-demo',
          scenarioSessionId: `session:${options.threadId}`,
          threadId: options.threadId,
        },
        egressAuthorizationId: `ui-plan-egress:${options.platformRunId}:${input.attempt}`,
        executionPolicy: {
          allowedExecutionRegions: ['local-demo'],
          fallbackMode: 'disabled',
          fallbackProfilePayloadDigests: [],
          maximumAttempts: 1,
          maximumRequestBytes: 256_000,
          policyId: 'dynamic-v2-ui-planning',
          primaryProfilePayloadDigest: profile.payloadDigest,
        },
        messages: [
          {
            content: [
              {
                projectionPayloadDigest: projection.projection.payloadDigest,
                schemaId: projection.projection.payload.projectionSchemaId,
                type: 'json',
                value: projection.projection.payload.data,
              },
            ],
            role: 'user',
          },
        ],
        modelDataPolicyPayloadDigest: policy.payloadDigest,
        outputSchema,
        purpose: 'propose_ui_plan',
        trustedPromptBundlePayloadDigest: prompt.payloadDigest,
      });
      const result = await gateway.execute(prepared, input.signal);
      if (result.status !== 'accepted') throw new Error(result.reasonCode);
      return result.publicContent.payload;
    },
  };
}
