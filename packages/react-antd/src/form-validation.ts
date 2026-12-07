import {
  createContext,
  createElement,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type PropsWithChildren,
} from 'react';

import {
  validateRendererFormField,
  type RendererFormFieldKind,
  type RendererFormFieldRegistration,
} from '@a2ui-mesh/contracts';

type Listener = () => void;
const EMPTY_ERRORS: readonly string[] = Object.freeze([]);

export type FormFieldKind = RendererFormFieldKind;
export type { RendererFormFieldRegistration } from '@a2ui-mesh/contracts';

function fieldIdentity(formId: string, fieldKey: string): string {
  return `${formId}\u0000${fieldKey}`;
}

function sameFieldValue(left: unknown, right: unknown): boolean {
  if (Object.is(left, right)) return true;
  if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) return false;
  return left.every((value, index) => Object.is(value, right[index]));
}

/** Ephemeral renderer state. It never becomes business truth and is not persisted. */
export class RendererFormValidationStore {
  readonly #errors = new Map<string, readonly string[]>();
  readonly #fields = new Map<string, RendererFormFieldRegistration>();
  readonly #listeners = new Map<string, Set<Listener>>();

  getErrors(formId: string, fieldKey: string): readonly string[] {
    return this.#errors.get(fieldIdentity(formId, fieldKey)) ?? EMPTY_ERRORS;
  }

  register(field: RendererFormFieldRegistration): () => void {
    const key = fieldIdentity(field.formId, field.fieldKey);
    this.#fields.set(key, field);
    return () => {
      this.#fields.delete(key);
      if (this.#errors.delete(key)) this.#notify(key);
    };
  }

  update(field: RendererFormFieldRegistration): void {
    const key = fieldIdentity(field.formId, field.fieldKey);
    const previous = this.#fields.get(key);
    this.#fields.set(key, field);
    if (
      previous !== undefined &&
      !sameFieldValue(previous.value, field.value) &&
      this.#errors.delete(key)
    ) {
      this.#notify(key);
    }
  }

  validate(formId: string): boolean {
    let valid = true;
    for (const [key, field] of this.#fields) {
      if (field.formId !== formId) continue;
      const errors = validateRendererFormField(field);
      if (errors.length > 0) valid = false;
      this.#errors.set(key, errors);
      this.#notify(key);
    }
    return valid;
  }

  subscribe(formId: string, fieldKey: string, listener: Listener): () => void {
    const key = fieldIdentity(formId, fieldKey);
    const listeners = this.#listeners.get(key) ?? new Set<Listener>();
    listeners.add(listener);
    this.#listeners.set(key, listeners);
    return () => {
      listeners.delete(listener);
      if (listeners.size === 0) this.#listeners.delete(key);
    };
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
    this.#notify(key);
  }

  #notify(key: string): void {
    for (const listener of this.#listeners.get(key) ?? []) listener();
  }
}

const FormValidationContext = createContext<RendererFormValidationStore | undefined>(undefined);

export function RendererFormValidationProvider({
  children,
  store,
}: PropsWithChildren<{ readonly store: RendererFormValidationStore }>) {
  return createElement(FormValidationContext.Provider, { value: store }, children);
}

export function useRendererFormValidation(): RendererFormValidationStore | undefined {
  return useContext(FormValidationContext);
}

export function useRendererFormField(
  registration: RendererFormFieldRegistration | undefined,
): readonly string[] {
  const store = useContext(FormValidationContext);
  useEffect(() => {
    if (store === undefined || registration === undefined) return;
    return store.register(registration);
  }, [registration?.fieldKey, registration?.formId, store]);
  useEffect(() => {
    if (store !== undefined && registration !== undefined) store.update(registration);
  }, [registration, store]);
  const subscribe = useMemo(
    () =>
      store === undefined || registration === undefined
        ? () => () => undefined
        : (listener: Listener) =>
            store.subscribe(registration.formId, registration.fieldKey, listener),
    [registration?.fieldKey, registration?.formId, store],
  );
  const getSnapshot = useMemo(
    () =>
      store === undefined || registration === undefined
        ? () => EMPTY_ERRORS
        : () => store.getErrors(registration.formId, registration.fieldKey),
    [registration?.fieldKey, registration?.formId, store],
  );
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
