/**
 * Portable, renderer-neutral form validation metadata.
 *
 * The values are deliberately declarative and bounded. A model may choose from these fields, but
 * it cannot inject executable validators, native renderer rules or arbitrary regular expressions.
 */
export const FORM_ID_PATTERN_SOURCE = '^[A-Za-z][A-Za-z0-9._-]{0,63}$';
export const FORM_FIELD_KEY_PATTERN_SOURCE = '^[A-Za-z][A-Za-z0-9._-]{0,63}$';

export type FormTextFormat = 'email' | 'plain';

export interface PortableFormFieldIdentity {
  readonly fieldKey: string;
  readonly formId: string;
}

export interface PortableTextValidationRules {
  readonly format?: FormTextFormat;
  readonly maxLength?: number;
  readonly minLength?: number;
  readonly required?: boolean;
}

export interface PortableChoiceValidationRules {
  readonly maxSelections?: number;
  readonly minSelections?: number;
  readonly required?: boolean;
}

export type RendererFormFieldKind = 'boolean' | 'choice' | 'number' | 'text';

/** Resolved renderer field state consumed by the shared portable validation algorithm. */
export interface RendererFormFieldRegistration {
  readonly fieldKey: string;
  readonly formId: string;
  readonly format?: 'email' | 'plain' | undefined;
  readonly kind: RendererFormFieldKind;
  readonly label: string;
  readonly max?: number | undefined;
  readonly maxLength?: number | undefined;
  readonly maxSelections?: number | undefined;
  readonly min?: number | undefined;
  readonly minLength?: number | undefined;
  readonly minSelections?: number | undefined;
  readonly required?: boolean | undefined;
  readonly value: unknown;
}

/** Same input produces the same public validation result in every certified renderer. */
export function validateRendererFormField(field: RendererFormFieldRegistration): readonly string[] {
  const errors: string[] = [];
  if (field.kind === 'choice') {
    const value = Array.isArray(field.value) ? field.value : [];
    const minimum = field.required ? Math.max(1, field.minSelections ?? 0) : field.minSelections;
    if (minimum !== undefined && value.length < minimum) errors.push(`请选择${field.label}`);
    if (field.maxSelections !== undefined && value.length > field.maxSelections) {
      errors.push(`${field.label}最多选择 ${field.maxSelections} 项`);
    }
    return errors;
  }
  if (field.kind === 'boolean') {
    if (field.required && field.value !== true) errors.push(`请确认${field.label}`);
    return errors;
  }
  if (field.kind === 'number') {
    const value = typeof field.value === 'number' ? field.value : Number(field.value);
    if (field.required && !Number.isFinite(value)) errors.push(`${field.label}不能为空`);
    if (Number.isFinite(value) && field.min !== undefined && value < field.min) {
      errors.push(`${field.label}不能小于 ${field.min}`);
    }
    if (Number.isFinite(value) && field.max !== undefined && value > field.max) {
      errors.push(`${field.label}不能大于 ${field.max}`);
    }
    return errors;
  }
  const value = typeof field.value === 'string' ? field.value : '';
  const normalized = value.trim();
  if (field.required && normalized.length === 0) errors.push(`${field.label}不能为空`);
  if (field.minLength !== undefined && value.length < field.minLength) {
    errors.push(`${field.label}至少需要 ${field.minLength} 个字符`);
  }
  if (field.maxLength !== undefined && value.length > field.maxLength) {
    errors.push(`${field.label}最多允许 ${field.maxLength} 个字符`);
  }
  if (
    normalized.length > 0 &&
    field.format === 'email' &&
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(normalized)
  ) {
    errors.push(`${field.label}格式不正确`);
  }
  return errors;
}

/** Safe public field errors keyed by the portable fieldKey, never by a native DOM name. */
export type FormFieldErrors = Readonly<Record<string, readonly string[]>>;

/** Safe error envelope returned by a Host Gateway for one rejected A2UI Action. */
export interface HostActionFailure {
  readonly fieldErrors?: FormFieldErrors;
  readonly publicMessage?: string;
  readonly reasonCode: string;
}

export interface FormConstraintFieldPolicy extends PortableFormFieldIdentity {
  /** Semantic Catalog capability which is allowed to own this field. */
  readonly capabilityId: 'ChoicePicker' | 'NumberStepper' | 'TextField';
  /** Authoritative Binding ID used by the generated component value prop. */
  readonly valueBindingId: string;
  readonly rules: PortableChoiceValidationRules | PortableTextValidationRules;
}

export interface FormConstraintSubmitPolicy {
  /** The allowlisted A2UI Action which submits or refreshes this form. */
  readonly actionDefinitionId: string;
  readonly allowedCapabilityIds: readonly ['Button'];
  readonly formId: string;
}

/**
 * Project-owned form policy applied after model output and before Candidate validation.
 *
 * This is deliberately data-only: no JavaScript, native renderer rule or regular expression can
 * cross the project integration boundary. The trusted manifest is authoritative when a model
 * omits or tries to weaken a constraint.
 */
export interface FormConstraintManifest {
  readonly fields: readonly FormConstraintFieldPolicy[];
  readonly manifestId: string;
  readonly manifestVersion: '1';
  readonly submissions: readonly FormConstraintSubmitPolicy[];
}

export interface ActionErrorFieldMapping {
  readonly fieldKey: string;
  readonly publicMessages: readonly string[];
}

export interface ActionErrorMappingEntry {
  readonly fieldErrors?: readonly ActionErrorFieldMapping[];
  readonly publicMessage?: string;
  readonly reasonCode: string;
}

/** Stable reason-code to safe public feedback mapping supplied by the integrating project. */
export interface ActionErrorMappingContract {
  readonly contractId: string;
  readonly contractVersion: '1';
  readonly mappings: readonly ActionErrorMappingEntry[];
}

export class FormContractValidationError extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = 'FormContractValidationError';
  }
}

const portableIdPattern = /^[A-Za-z][A-Za-z0-9._-]{0,63}$/u;
const capabilityIds = new Set(['ChoicePicker', 'NumberStepper', 'TextField']);
const ruleKeys = new Set([
  'format',
  'maxLength',
  'maxSelections',
  'minLength',
  'minSelections',
  'required',
]);

function record(value: unknown, code: string): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new FormContractValidationError(code);
  }
  return value as Record<string, unknown>;
}

function exactKeys(
  value: Record<string, unknown>,
  allowed: readonly string[],
  required: readonly string[],
  code: string,
): void {
  if (
    Object.keys(value).some((key) => !allowed.includes(key)) ||
    required.some((key) => !Object.hasOwn(value, key))
  ) {
    throw new FormContractValidationError(code);
  }
}

function portableId(value: unknown, code: string): string {
  if (typeof value !== 'string' || !portableIdPattern.test(value)) {
    throw new FormContractValidationError(code);
  }
  return value;
}

function boundedInteger(value: unknown, code: string): number | undefined {
  if (value === undefined) return undefined;
  if (!Number.isSafeInteger(value) || (value as number) < 0 || (value as number) > 10_000) {
    throw new FormContractValidationError(code);
  }
  return value as number;
}

function parseRules(value: unknown): PortableChoiceValidationRules | PortableTextValidationRules {
  const candidate = record(value, 'FORM_CONSTRAINT_RULES_INVALID');
  if (Object.keys(candidate).some((key) => !ruleKeys.has(key))) {
    throw new FormContractValidationError('FORM_CONSTRAINT_RULES_INVALID');
  }
  const required = candidate['required'];
  const format = candidate['format'];
  if (required !== undefined && typeof required !== 'boolean') {
    throw new FormContractValidationError('FORM_CONSTRAINT_RULES_INVALID');
  }
  if (format !== undefined && format !== 'email' && format !== 'plain') {
    throw new FormContractValidationError('FORM_CONSTRAINT_RULES_INVALID');
  }
  const parsed = {
    ...(format === undefined ? {} : { format }),
    ...(boundedInteger(candidate['maxLength'], 'FORM_CONSTRAINT_RULES_INVALID') === undefined
      ? {}
      : { maxLength: candidate['maxLength'] as number }),
    ...(boundedInteger(candidate['maxSelections'], 'FORM_CONSTRAINT_RULES_INVALID') === undefined
      ? {}
      : { maxSelections: candidate['maxSelections'] as number }),
    ...(boundedInteger(candidate['minLength'], 'FORM_CONSTRAINT_RULES_INVALID') === undefined
      ? {}
      : { minLength: candidate['minLength'] as number }),
    ...(boundedInteger(candidate['minSelections'], 'FORM_CONSTRAINT_RULES_INVALID') === undefined
      ? {}
      : { minSelections: candidate['minSelections'] as number }),
    ...(required === undefined ? {} : { required }),
  };
  if (validatePortableFormMetadata(parsed).length > 0) {
    throw new FormContractValidationError('FORM_CONSTRAINT_RULES_INVALID');
  }
  return parsed;
}

export function parseFormConstraintManifest(value: unknown): FormConstraintManifest {
  const manifest = record(value, 'FORM_CONSTRAINT_MANIFEST_INVALID');
  exactKeys(
    manifest,
    ['fields', 'manifestId', 'manifestVersion', 'submissions'],
    ['fields', 'manifestId', 'manifestVersion', 'submissions'],
    'FORM_CONSTRAINT_MANIFEST_INVALID',
  );
  if (manifest['manifestVersion'] !== '1') {
    throw new FormContractValidationError('FORM_CONSTRAINT_MANIFEST_INVALID');
  }
  if (!Array.isArray(manifest['fields']) || !Array.isArray(manifest['submissions'])) {
    throw new FormContractValidationError('FORM_CONSTRAINT_MANIFEST_INVALID');
  }
  if (manifest['fields'].length > 64 || manifest['submissions'].length > 32) {
    throw new FormContractValidationError('FORM_CONSTRAINT_MANIFEST_TOO_LARGE');
  }
  const fields = manifest['fields'].map((raw): FormConstraintFieldPolicy => {
    const field = record(raw, 'FORM_CONSTRAINT_FIELD_INVALID');
    exactKeys(
      field,
      ['capabilityId', 'fieldKey', 'formId', 'rules', 'valueBindingId'],
      ['capabilityId', 'fieldKey', 'formId', 'rules', 'valueBindingId'],
      'FORM_CONSTRAINT_FIELD_INVALID',
    );
    if (typeof field['capabilityId'] !== 'string' || !capabilityIds.has(field['capabilityId'])) {
      throw new FormContractValidationError('FORM_CONSTRAINT_FIELD_INVALID');
    }
    const capabilityId = field['capabilityId'] as FormConstraintFieldPolicy['capabilityId'];
    const rules = parseRules(field['rules']);
    const keys = Object.keys(rules);
    const invalidForCapability =
      (capabilityId === 'ChoicePicker' &&
        keys.some((key) => !['maxSelections', 'minSelections', 'required'].includes(key))) ||
      (capabilityId === 'TextField' &&
        keys.some((key) => !['format', 'maxLength', 'minLength', 'required'].includes(key))) ||
      (capabilityId === 'NumberStepper' && keys.some((key) => key !== 'required'));
    if (invalidForCapability) {
      throw new FormContractValidationError('FORM_CONSTRAINT_RULE_KIND_INVALID');
    }
    return {
      capabilityId,
      fieldKey: portableId(field['fieldKey'], 'FORM_CONSTRAINT_FIELD_INVALID'),
      formId: portableId(field['formId'], 'FORM_CONSTRAINT_FIELD_INVALID'),
      rules,
      valueBindingId: portableId(field['valueBindingId'], 'FORM_CONSTRAINT_FIELD_INVALID'),
    };
  });
  const submissions = manifest['submissions'].map((raw): FormConstraintSubmitPolicy => {
    const submission = record(raw, 'FORM_CONSTRAINT_SUBMISSION_INVALID');
    exactKeys(
      submission,
      ['actionDefinitionId', 'allowedCapabilityIds', 'formId'],
      ['actionDefinitionId', 'allowedCapabilityIds', 'formId'],
      'FORM_CONSTRAINT_SUBMISSION_INVALID',
    );
    if (
      !Array.isArray(submission['allowedCapabilityIds']) ||
      submission['allowedCapabilityIds'].length !== 1 ||
      submission['allowedCapabilityIds'][0] !== 'Button'
    ) {
      throw new FormContractValidationError('FORM_CONSTRAINT_SUBMISSION_INVALID');
    }
    return {
      actionDefinitionId: portableId(
        submission['actionDefinitionId'],
        'FORM_CONSTRAINT_SUBMISSION_INVALID',
      ),
      allowedCapabilityIds: ['Button'],
      formId: portableId(submission['formId'], 'FORM_CONSTRAINT_SUBMISSION_INVALID'),
    };
  });
  const fieldIdentities = new Set(fields.map(({ fieldKey, formId }) => `${formId}:${fieldKey}`));
  if (fieldIdentities.size !== fields.length) {
    throw new FormContractValidationError('FORM_CONSTRAINT_FIELD_DUPLICATE');
  }
  const submissionIdentities = new Set(
    submissions.map(({ actionDefinitionId }) => actionDefinitionId),
  );
  if (submissionIdentities.size !== submissions.length) {
    throw new FormContractValidationError('FORM_CONSTRAINT_SUBMISSION_DUPLICATE');
  }
  return {
    fields,
    manifestId: portableId(manifest['manifestId'], 'FORM_CONSTRAINT_MANIFEST_INVALID'),
    manifestVersion: '1',
    submissions,
  };
}

export function parseActionErrorMappingContract(value: unknown): ActionErrorMappingContract {
  const contract = record(value, 'ACTION_ERROR_MAPPING_CONTRACT_INVALID');
  exactKeys(
    contract,
    ['contractId', 'contractVersion', 'mappings'],
    ['contractId', 'contractVersion', 'mappings'],
    'ACTION_ERROR_MAPPING_CONTRACT_INVALID',
  );
  if (contract['contractVersion'] !== '1' || !Array.isArray(contract['mappings'])) {
    throw new FormContractValidationError('ACTION_ERROR_MAPPING_CONTRACT_INVALID');
  }
  if (contract['mappings'].length > 128) {
    throw new FormContractValidationError('ACTION_ERROR_MAPPING_CONTRACT_TOO_LARGE');
  }
  const mappings = contract['mappings'].map((raw): ActionErrorMappingEntry => {
    const mapping = record(raw, 'ACTION_ERROR_MAPPING_INVALID');
    exactKeys(
      mapping,
      ['fieldErrors', 'publicMessage', 'reasonCode'],
      ['reasonCode'],
      'ACTION_ERROR_MAPPING_INVALID',
    );
    const publicMessage = mapping['publicMessage'];
    if (
      publicMessage !== undefined &&
      (typeof publicMessage !== 'string' || publicMessage === '')
    ) {
      throw new FormContractValidationError('ACTION_ERROR_MAPPING_INVALID');
    }
    let fieldErrors: ActionErrorFieldMapping[] | undefined;
    if (mapping['fieldErrors'] !== undefined) {
      if (!Array.isArray(mapping['fieldErrors']) || mapping['fieldErrors'].length > 32) {
        throw new FormContractValidationError('ACTION_ERROR_MAPPING_INVALID');
      }
      fieldErrors = mapping['fieldErrors'].map((rawField): ActionErrorFieldMapping => {
        const field = record(rawField, 'ACTION_ERROR_FIELD_MAPPING_INVALID');
        exactKeys(
          field,
          ['fieldKey', 'publicMessages'],
          ['fieldKey', 'publicMessages'],
          'ACTION_ERROR_FIELD_MAPPING_INVALID',
        );
        if (
          !Array.isArray(field['publicMessages']) ||
          field['publicMessages'].length === 0 ||
          field['publicMessages'].length > 8 ||
          field['publicMessages'].some((message) => typeof message !== 'string' || message === '')
        ) {
          throw new FormContractValidationError('ACTION_ERROR_FIELD_MAPPING_INVALID');
        }
        return {
          fieldKey: portableId(field['fieldKey'], 'ACTION_ERROR_FIELD_MAPPING_INVALID'),
          publicMessages: field['publicMessages'] as string[],
        };
      });
    }
    return {
      ...(fieldErrors === undefined ? {} : { fieldErrors }),
      ...(publicMessage === undefined ? {} : { publicMessage }),
      reasonCode: portableId(mapping['reasonCode'], 'ACTION_ERROR_MAPPING_INVALID'),
    };
  });
  const reasonCodes = new Set(mappings.map(({ reasonCode }) => reasonCode));
  if (reasonCodes.size !== mappings.length) {
    throw new FormContractValidationError('ACTION_ERROR_MAPPING_DUPLICATE');
  }
  return {
    contractId: portableId(contract['contractId'], 'ACTION_ERROR_MAPPING_CONTRACT_INVALID'),
    contractVersion: '1',
    mappings,
  };
}

/** Maps only trusted, pre-registered public messages. The raw Error is intentionally absent. */
export function mapActionFailureFromContract(
  reasonCode: string,
  contract: ActionErrorMappingContract,
): HostActionFailure | undefined {
  const mapping = contract.mappings.find((candidate) => candidate.reasonCode === reasonCode);
  if (mapping === undefined) return undefined;
  return {
    ...(mapping.fieldErrors === undefined
      ? {}
      : {
          fieldErrors: Object.fromEntries(
            mapping.fieldErrors.map(({ fieldKey, publicMessages }) => [
              fieldKey,
              [...publicMessages],
            ]),
          ),
        }),
    ...(mapping.publicMessage === undefined ? {} : { publicMessage: mapping.publicMessage }),
    reasonCode,
  };
}

export interface PortableFormMetadataCandidate {
  readonly fieldKey?: string;
  readonly formId?: string;
  readonly maxLength?: number;
  readonly maxSelections?: number;
  readonly minLength?: number;
  readonly minSelections?: number;
}

export type PortableFormMetadataProblem =
  'FORM_FIELD_IDENTITY_INCOMPLETE' | 'FORM_LENGTH_RANGE_INVALID' | 'FORM_SELECTION_RANGE_INVALID';

/**
 * Cross-renderer semantic checks which cannot be represented by a plain root Zod object without
 * hiding binding metadata from web_core's GenericBinder.
 */
export function validatePortableFormMetadata(
  candidate: unknown,
): readonly PortableFormMetadataProblem[] {
  const problems: PortableFormMetadataProblem[] = [];
  if (typeof candidate !== 'object' || candidate === null || Array.isArray(candidate)) {
    return problems;
  }
  const metadata = candidate as PortableFormMetadataCandidate;
  if ((metadata.fieldKey === undefined) !== (metadata.formId === undefined)) {
    problems.push('FORM_FIELD_IDENTITY_INCOMPLETE');
  }
  if (
    metadata.minLength !== undefined &&
    metadata.maxLength !== undefined &&
    metadata.minLength > metadata.maxLength
  ) {
    problems.push('FORM_LENGTH_RANGE_INVALID');
  }
  if (
    metadata.minSelections !== undefined &&
    metadata.maxSelections !== undefined &&
    metadata.minSelections > metadata.maxSelections
  ) {
    problems.push('FORM_SELECTION_RANGE_INVALID');
  }
  return problems;
}
