import type { JsonObject } from '@a2ui-mesh/contracts';

export type FoodWorkflowState = 'BROWSING' | 'ITEM_SELECTED' | 'QUOTED' | 'QUOTE_CONFIRMED';

export interface FoodWorkflowSnapshot {
  readonly currency?: string;
  readonly dishId?: string;
  readonly dishName?: string;
  readonly quantity?: number;
  readonly quoteRef?: string;
  readonly spicyLevel?: string;
  readonly state: FoodWorkflowState;
  readonly stateVersion: number;
  readonly totalMinor?: number;
}

/**
 * Server-side ordering authority. The model may propose a READ, but this guard decides whether the
 * proposal is legal for the current task. COMMAND and Trusted Host permissions remain outside
 * this READ guard and are activated only by fixed server-authored Actions after quote confirmation.
 */
export class FoodOrderingWorkflowGuard {
  readonly #tasks = new Map<string, FoodWorkflowSnapshot>();

  snapshot(taskKey: string): FoodWorkflowSnapshot {
    return structuredClone(this.#tasks.get(taskKey) ?? { state: 'BROWSING', stateVersion: 0 });
  }

  prepareRead(taskKey: string, toolId: string, input: JsonObject): FoodWorkflowSnapshot {
    const current = this.snapshot(taskKey);
    if (toolId === 'menu.list') return current;
    if (toolId === 'menu.detail') {
      const dishId = input['dishId'];
      if (typeof dishId !== 'string' || dishId.length === 0) {
        throw new Error('FOOD_DISH_SELECTION_REQUIRED');
      }
      return current;
    }
    if (toolId === 'quote.calculate') {
      if (current.dishId === undefined || current.state === 'BROWSING') {
        throw new Error('FOOD_DISH_SELECTION_REQUIRED');
      }
      if (input['dishId'] !== current.dishId) throw new Error('FOOD_DISH_SELECTION_STALE');
      if (
        typeof input['spicyLevel'] !== 'string' ||
        !Number.isInteger(input['quantity']) ||
        Number(input['quantity']) < 1
      ) {
        throw new Error('FOOD_CUSTOMIZATION_INCOMPLETE');
      }
      return current;
    }
    throw new Error('FOOD_READ_TOOL_NOT_ALLOWED');
  }

  recordSelection(taskKey: string, dishId: string): FoodWorkflowSnapshot {
    const current = this.snapshot(taskKey);
    const next: FoodWorkflowSnapshot = {
      dishId,
      state: 'ITEM_SELECTED',
      stateVersion: current.stateVersion + 1,
    };
    this.#tasks.set(taskKey, next);
    return structuredClone(next);
  }

  recordQuote(taskKey: string, input: JsonObject, quoteInput: JsonObject): FoodWorkflowSnapshot {
    const current = this.snapshot(taskKey);
    const spicyLevel = input['spicyLevel'];
    const quoteRef = quoteInput['quoteRef'];
    const dishName = quoteInput['dishName'];
    const totalMinor = quoteInput['totalMinor'];
    const currency = quoteInput['currency'];
    if (current.dishId === undefined || input['dishId'] !== current.dishId) {
      throw new Error('FOOD_DISH_SELECTION_STALE');
    }
    if (
      typeof spicyLevel !== 'string' ||
      typeof quoteRef !== 'string' ||
      typeof dishName !== 'string' ||
      !Number.isSafeInteger(totalMinor) ||
      typeof currency !== 'string'
    ) {
      throw new Error('FOOD_QUOTE_INVALID');
    }
    const next: FoodWorkflowSnapshot = {
      currency,
      dishId: current.dishId,
      dishName,
      quantity: Number(input['quantity']),
      quoteRef,
      spicyLevel,
      state: 'QUOTED',
      stateVersion: current.stateVersion + 1,
      totalMinor: Number(totalMinor),
    };
    this.#tasks.set(taskKey, next);
    return structuredClone(next);
  }

  confirmQuote(taskKey: string, quoteRef: string): FoodWorkflowSnapshot {
    const current = this.snapshot(taskKey);
    if (current.state !== 'QUOTED' || current.quoteRef !== quoteRef) {
      throw new Error('FOOD_QUOTE_CONFIRMATION_REQUIRED');
    }
    const next: FoodWorkflowSnapshot = {
      ...current,
      state: 'QUOTE_CONFIRMED',
      stateVersion: current.stateVersion + 1,
    };
    this.#tasks.set(taskKey, next);
    return structuredClone(next);
  }

  assertCanSubmit(taskKey: string): FoodWorkflowSnapshot {
    const current = this.snapshot(taskKey);
    if (current.state !== 'QUOTE_CONFIRMED') throw new Error('FOOD_QUOTE_CONFIRMATION_REQUIRED');
    return current;
  }
}
