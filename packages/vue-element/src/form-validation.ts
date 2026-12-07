import { shallowRef } from 'vue';

import {
  validateRendererFormField,
  type RendererFormFieldRegistration,
} from '@a2ui-mesh/contracts';

const EMPTY_ERRORS: readonly string[] = Object.freeze([]);

interface RegisteredField {
  readonly registration: RendererFormFieldRegistration;
  readonly sourceComponentId: string;
}

function fieldIdentity(formId: string, fieldKey: string): string {
  return `${formId}\u0000${fieldKey}`;
}

function sameFieldValue(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
  return left.every((value, index) => Object.is(value, right[index]));
}

/**
 * Vue-local form state with the same portable validation algorithm used by React/AntD.
 *
 * The revision ref is intentionally read by component render functions, so validation and server
 * field-error changes trigger Vue updates without entering the A2UI DataModel or business state.
 */
export class VueRendererFormValidationStore {
  readonly #errors = new Map<string, readonly string[]>();
  readonly #fields = new Map<string, RegisteredField>();
  readonly #revision = shallowRef(0);

  getErrors(formId: string, fieldKey: string): readonly string[] {
    void this.#revision.value;
    return this.#errors.get(fieldIdentity(formId, fieldKey)) ?? EMPTY_ERRORS;
  }

  reconcileComponents(activeComponentIds: ReadonlySet<string>): void {
    for (const [key, field] of this.#fields) {
      if (activeComponentIds.has(field.sourceComponentId)) continue;
      this.#fields.delete(key);
      this.#errors.delete(key);
      this.#touch();
    }
  }

  setFieldErrors(formId: string, fieldKey: string, errors: readonly string[]): void {
    const key = fieldIdentity(formId, fieldKey);
    const current = this.#errors.get(key) ?? EMPTY_ERRORS;
    if (
      current.length === errors.length &&
      current.every((message, index) => message === errors[index])
    ) {
      return;
    }
    this.#errors.set(key, Object.freeze([...errors]));
    this.#touch();
  }

  updateValue(formId: string, fieldKey: string, value: unknown): void {
    const key = fieldIdentity(formId, fieldKey);
    const current = this.#fields.get(key);
    if (current === undefined || sameFieldValue(current.registration.value, value)) return;
    this.#fields.set(key, {
      ...current,
      registration: { ...current.registration, value },
    });
    if (this.#errors.delete(key)) this.#touch();
  }

  upsert(sourceComponentId: string, registration: RendererFormFieldRegistration): void {
    const key = fieldIdentity(registration.formId, registration.fieldKey);
    const previous = this.#fields.get(key);
    this.#fields.set(key, { registration, sourceComponentId });
    if (
      previous !== undefined &&
      !sameFieldValue(previous.registration.value, registration.value) &&
      this.#errors.delete(key)
    ) {
      this.#touch();
    }
  }

  validate(formId: string): boolean {
    let valid = true;
    for (const [key, field] of this.#fields) {
      if (field.registration.formId !== formId) continue;
      const errors = validateRendererFormField(field.registration);
      if (errors.length > 0) valid = false;
      this.#errors.set(key, errors);
    }
    this.#touch();
    return valid;
  }

  #touch(): void {
    this.#revision.value += 1;
  }
}

export function registerVueFormField(input: {
  readonly authoredErrors?: readonly string[] | undefined;
  readonly registration?: RendererFormFieldRegistration | undefined;
  readonly sourceComponentId: string;
  readonly store?: VueRendererFormValidationStore | undefined;
}): readonly string[] {
  if (input.registration !== undefined) {
    input.store?.upsert(input.sourceComponentId, input.registration);
  }
  return [
    ...(input.authoredErrors ?? []),
    ...(input.registration === undefined
      ? []
      : (input.store?.getErrors(input.registration.formId, input.registration.fieldKey) ?? [])),
  ];
}

export function updateVueFormFieldValue(input: {
  readonly fieldKey?: string | undefined;
  readonly formId?: string | undefined;
  readonly store?: VueRendererFormValidationStore | undefined;
  readonly value: unknown;
}): void {
  if (input.formId !== undefined && input.fieldKey !== undefined) {
    input.store?.updateValue(input.formId, input.fieldKey, input.value);
  }
}
