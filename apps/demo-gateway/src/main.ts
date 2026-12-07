import { fileURLToPath } from 'node:url';

import { ToolInputSchemaValidationError } from '@a2ui-mesh/agent-runtime';
import { parseJsonObject, type JsonObject } from '@a2ui-mesh/contracts';
import {
  businessSearchToolJsonSchema,
  menuListToolJsonSchema,
  validateBusinessSearchQuery,
  validateFoodReadInput,
} from '@a2ui-mesh/demo-business-api';

import { createDemoGatewayApp } from './app.js';
import { parseDemoGatewayConfig } from './config.js';
import { ConversationalGenerativeOrchestrator } from './conversational-orchestrator.js';
import { createDynamicDecisionRuntime } from './decision-runtime.js';
import { createOpenAiCompatibleTransport } from './provider.js';
import { DynamicV2ScaffoldGateway } from './scaffold-gateway.js';
import { createProviderUiPlanCandidateProducer } from './ui-plan-provider.js';
import { FoodOrderingWorkflowGuard } from './food-workflow-guard.js';
import { FoodCommandCoordinator } from './food-command-coordinator.js';
import { FoodReadCoordinator } from './food-read-coordinator.js';

function validateBusinessSearchInput(input: unknown): Promise<JsonObject> {
  try {
    // The Gateway and Business API deliberately share one authoritative validator. This prevents
    // a model candidate from passing a looser Gateway shape and failing only after HTTP dispatch.
    return Promise.resolve(parseJsonObject(structuredClone(validateBusinessSearchQuery(input))));
  } catch (error) {
    void error;
    throw new ToolInputSchemaValidationError('TOOL_INPUT_TYPE_INVALID');
  }
}

function validateFoodInput(toolId: string, input: unknown): Promise<JsonObject> {
  try {
    return Promise.resolve(validateFoodReadInput(toolId, input));
  } catch (error) {
    void error;
    throw new ToolInputSchemaValidationError('TOOL_INPUT_TYPE_INVALID');
  }
}

export async function runDemoGateway(
  environment: Readonly<Record<string, string | undefined>> = process.env,
): Promise<void> {
  const config = parseDemoGatewayConfig(environment);
  const foodGuard = new FoodOrderingWorkflowGuard();
  const foodReads = new FoodReadCoordinator(config.businessApiUrl, foodGuard);
  const decisionRuntime =
    config.provider === undefined
      ? undefined
      : await createDynamicDecisionRuntime({
          executeRead: async (invocation, abortSignal, context) => {
            const toolId = invocation.payload.toolId;
            const foodTool = toolId !== 'business.search';
            const taskKey = context.threadId;
            if (foodTool) {
              const projection = await foodReads.executeTool(
                taskKey,
                toolId,
                invocation.payload.normalizedInput,
                abortSignal,
              );
              return { modelData: projection.modelData, uiData: projection.uiData };
            }
            const response = await fetch(`${config.businessApiUrl}/v1/search`, {
              body: JSON.stringify(invocation.payload.normalizedInput),
              headers: { 'content-type': 'application/json' },
              method: 'POST',
              signal: abortSignal,
            });
            if (!response.ok) throw new Error('DEMO_BUSINESS_READ_FAILED');
            const payload = parseJsonObject(await response.json());
            return {
              modelData: {
                entity: payload['entity'] ?? null,
                total: payload['total'] ?? 0,
                aggregations: payload['aggregations'] ?? {},
                rows: Array.isArray(payload['rows']) ? payload['rows'].slice(0, 5) : [],
              },
              uiData: payload,
            };
          },
          modelId: config.provider.modelId,
          readTools: [
            {
              description:
                'Search authorized customer or user records. Clarify before calling when entity is missing. User fields: userId, displayName, status, createdAt, email, department. Customer fields: customerId, name, status, createdAt, ownerName, email.',
              inputJsonSchema: businessSearchToolJsonSchema,
              toolId: 'business.search',
              toolVersion: '1',
              validateInput: validateBusinessSearchInput,
            },
            {
              description:
                'List suitable menu items. Convert natural-language preferences into only the structured spicy, servings and tags fields from the schema; never pass the original sentence or an unregistered field.',
              inputJsonSchema: menuListToolJsonSchema,
              toolId: 'menu.list',
              toolVersion: '1',
              validateInput: (input) => validateFoodInput('menu.list', input),
            },
            {
              description: 'Read one selected menu item and its allowed customization choices.',
              inputJsonSchema: {
                type: 'object',
                additionalProperties: false,
                required: ['dishId'],
                properties: { dishId: { type: 'string' } },
              },
              toolId: 'menu.detail',
              toolVersion: '1',
              validateInput: (input) => validateFoodInput('menu.detail', input),
            },
            {
              description:
                'Calculate a read-only quote after a dish, spicy level and quantity are all selected.',
              inputJsonSchema: {
                type: 'object',
                additionalProperties: false,
                required: ['dishId', 'spicyLevel', 'quantity'],
                properties: {
                  dishId: { type: 'string' },
                  spicyLevel: { type: 'string' },
                  quantity: { type: 'integer', minimum: 1, maximum: 4 },
                },
              },
              toolId: 'quote.calculate',
              toolVersion: '1',
              validateInput: (input) => validateFoodInput('quote.calculate', input),
            },
          ],
          transportFactory: (profile) => createOpenAiCompatibleTransport(config, profile),
        });
  const orchestrator =
    decisionRuntime === undefined || config.provider === undefined
      ? undefined
      : new ConversationalGenerativeOrchestrator(decisionRuntime, (input) =>
          createProviderUiPlanCandidateProducer({
            ...input,
            modelId: config.provider?.modelId ?? '',
            transportFactory: (profile) => createOpenAiCompatibleTransport(config, profile),
          }),
        );
  const app = createDemoGatewayApp(
    config,
    new DynamicV2ScaffoldGateway(
      orchestrator,
      new FoodCommandCoordinator(config.businessApiUrl, foodGuard),
      foodReads,
    ),
  );
  const address = await app.start();
  process.stdout.write(`${JSON.stringify({ event: 'demo_gateway_started', ...address })}\n`);
  const shutdown = () => void app.stop().finally(() => (process.exitCode = 0));
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  await runDemoGateway();
}
