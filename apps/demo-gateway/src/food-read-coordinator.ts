import {
  digestJson,
  parseJsonObject,
  type ArtifactIdentity,
  type JsonObject,
} from '@a2ui-mesh/contracts';

import type { FoodOrderingWorkflowGuard } from './food-workflow-guard.js';

export interface FoodReadProjection {
  readonly modelData: JsonObject;
  readonly toolEvidence: ArtifactIdentity;
  readonly uiData: JsonObject;
}

function requiredString(value: unknown, reasonCode: string): string {
  if (typeof value !== 'string' || value.length === 0) throw new Error(reasonCode);
  return value;
}

function workflowData(guard: FoodOrderingWorkflowGuard, taskKey: string): JsonObject {
  const snapshot = guard.snapshot(taskKey);
  return {
    state: snapshot.state,
    stateVersion: snapshot.stateVersion,
    ...(snapshot.dishId === undefined ? {} : { dishId: snapshot.dishId }),
    ...(snapshot.dishName === undefined ? {} : { dishName: snapshot.dishName }),
    ...(snapshot.quantity === undefined ? {} : { quantity: snapshot.quantity }),
    ...(snapshot.quoteRef === undefined ? {} : { quoteRef: snapshot.quoteRef }),
    ...(snapshot.spicyLevel === undefined ? {} : { spicyLevel: snapshot.spicyLevel }),
    ...(snapshot.totalMinor === undefined ? {} : { totalMinor: snapshot.totalMinor }),
    ...(snapshot.currency === undefined ? {} : { currency: snapshot.currency }),
  };
}

function selectedSpicyLevel(value: unknown): string {
  if (typeof value === 'string' && value.length > 0) return value;
  if (Array.isArray(value)) {
    const first = value.find(
      (entry): entry is string => typeof entry === 'string' && entry.length > 0,
    );
    if (first !== undefined) return first;
  }
  throw new Error('FOOD_CUSTOMIZATION_INCOMPLETE');
}

/**
 * Executes the Demo's traditional food READ APIs behind the same server-side WorkflowGuard used by
 * the model Tool loop. A UI Action can request a READ, but it can neither choose an endpoint nor
 * bypass input validation, workflow order or the authoritative Business API response.
 */
export class FoodReadCoordinator {
  constructor(
    private readonly businessApiUrl: string,
    private readonly guard: FoodOrderingWorkflowGuard,
  ) {}

  async executeAction(
    taskKey: string,
    actionName: string,
    context: JsonObject,
    abortSignal?: AbortSignal,
  ): Promise<FoodReadProjection> {
    if (actionName === 'item.select') {
      return this.executeTool(
        taskKey,
        'menu.detail',
        { dishId: requiredString(context['dishId'], 'FOOD_DISH_ID_REQUIRED') },
        abortSignal,
      );
    }
    if (actionName === 'quote.refresh') {
      const quantity = context['quantity'];
      if (!Number.isInteger(quantity) || Number(quantity) < 1) {
        throw new Error('FOOD_CUSTOMIZATION_INCOMPLETE');
      }
      return this.executeTool(
        taskKey,
        'quote.calculate',
        {
          dishId: requiredString(context['dishId'], 'FOOD_DISH_ID_REQUIRED'),
          quantity: Number(quantity),
          spicyLevel: selectedSpicyLevel(context['spicyLevel']),
        },
        abortSignal,
      );
    }
    throw new Error('FOOD_READ_ACTION_NOT_ALLOWED');
  }

  async executeTool(
    taskKey: string,
    toolId: string,
    input: JsonObject,
    abortSignal?: AbortSignal,
  ): Promise<FoodReadProjection> {
    this.guard.prepareRead(taskKey, toolId, input);
    const response = await fetch(`${this.businessApiUrl}/v1/food/${encodeURIComponent(toolId)}`, {
      body: JSON.stringify(input),
      headers: { 'content-type': 'application/json' },
      method: 'POST',
      ...(abortSignal === undefined ? {} : { signal: abortSignal }),
    });
    if (!response.ok) {
      let reasonCode: unknown;
      try {
        reasonCode = parseJsonObject(await response.json())['reasonCode'];
      } catch {
        throw new Error('DEMO_BUSINESS_READ_FAILED');
      }
      if (reasonCode === 'FOOD_CUSTOMIZATION_INVALID') throw new Error(reasonCode);
      throw new Error('DEMO_BUSINESS_READ_FAILED');
    }
    const payload = parseJsonObject(await response.json());
    const rows = Array.isArray(payload['rows'])
      ? payload['rows'].map((row) => parseJsonObject(row))
      : [];

    if (toolId === 'menu.detail') {
      this.guard.recordSelection(taskKey, requiredString(input['dishId'], 'FOOD_DISH_ID_REQUIRED'));
    } else if (toolId === 'quote.calculate') {
      const quote = parseJsonObject(rows[0]);
      this.guard.recordQuote(taskKey, input, quote);
    }

    const workflow = workflowData(this.guard, taskKey);
    const uiData: JsonObject = {
      ...payload,
      aggregations: {},
      workflow,
      ...(toolId === 'menu.detail'
        ? {
            draft: { quantity: 1, spicyLevel: [] },
            item: rows[0] ?? {},
          }
        : {}),
      ...(toolId === 'quote.calculate'
        ? {
            draft: {
              quantity: Number(input['quantity']),
              spicyLevel: [requiredString(input['spicyLevel'], 'FOOD_CUSTOMIZATION_INCOMPLETE')],
            },
            quote: rows[0] ?? {},
          }
        : {}),
    };
    const evidencePayload = { input, result: payload, taskKey, toolId, workflow };
    return {
      modelData: {
        entity: payload['entity'] ?? null,
        total: payload['total'] ?? 0,
        workflow,
        aggregations: {},
        rows: rows.slice(0, 5),
      },
      toolEvidence: {
        ref: `urn:a2ui-mesh:demo:food-read:${encodeURIComponent(taskKey)}:${toolId}`,
        payloadDigest: await digestJson(evidencePayload),
      },
      uiData,
    };
  }
}
