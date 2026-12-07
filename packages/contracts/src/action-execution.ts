import type { FormFieldErrors } from './form-validation.js';

/**
 * Ephemeral Host-owned execution state for one A2UI Action.
 *
 * It is intentionally outside the portable UiPlan and wire component props: a model may request an
 * Action, but only the Host that actually dispatches it may declare that Action pending or failed.
 */
export type ActionExecutionState =
  | {
      readonly actionName: string;
      readonly phase: 'submitting';
      readonly sourceComponentId: string;
      readonly surfaceId: string;
      readonly timestamp: string;
    }
  | {
      readonly actionName: string;
      readonly errorMessage: string;
      readonly fieldErrors?: FormFieldErrors;
      readonly phase: 'failed';
      readonly reasonCode?: string;
      readonly sourceComponentId: string;
      readonly surfaceId: string;
      readonly timestamp: string;
    };
