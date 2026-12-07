export class ContractValidationError extends Error {
  readonly path: string;

  constructor(path: string, message: string) {
    super(`${path}: ${message}`);
    this.name = 'ContractValidationError';
    this.path = path;
  }
}

export function expectRecord(
  value: unknown,
  path: string,
  allowedKeys: readonly string[],
  requiredKeys: readonly string[] = allowedKeys,
): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ContractValidationError(path, 'expected an object');
  }
  const record = Object.fromEntries(Object.entries(value));
  for (const key of Object.keys(record)) {
    if (!allowedKeys.includes(key)) {
      throw new ContractValidationError(`${path}/${key}`, 'unknown field');
    }
  }
  for (const key of requiredKeys) {
    if (!Object.hasOwn(record, key)) {
      throw new ContractValidationError(`${path}/${key}`, 'required field is missing');
    }
  }
  return record;
}

export function expectOpenRecord(value: unknown, path: string): Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new ContractValidationError(path, 'expected an object');
  }
  return Object.fromEntries(Object.entries(value));
}

export function expectArray(value: unknown, path: string): unknown[] {
  if (!Array.isArray(value)) throw new ContractValidationError(path, 'expected an array');
  return value;
}

export function expectNonEmptyArray(value: unknown, path: string): unknown[] {
  const array = expectArray(value, path);
  if (array.length === 0) throw new ContractValidationError(path, 'array must not be empty');
  return array;
}

export function expectString(value: unknown, path: string): string {
  if (typeof value !== 'string' || value.length === 0) {
    throw new ContractValidationError(path, 'expected a non-empty string');
  }
  return value;
}

export function expectStringMatching(value: unknown, path: string, pattern: RegExp): string {
  const string = expectString(value, path);
  if (!pattern.test(string)) throw new ContractValidationError(path, 'string format is invalid');
  return string;
}

export function expectLiteral<const Value extends string | number | boolean>(
  value: unknown,
  expected: Value,
  path: string,
): Value {
  if (value !== expected) {
    throw new ContractValidationError(path, `expected literal ${JSON.stringify(expected)}`);
  }
  return expected;
}

export function expectSafeInteger(value: unknown, path: string, minimum = 0): number {
  if (!Number.isSafeInteger(value) || typeof value !== 'number' || value < minimum) {
    throw new ContractValidationError(path, `expected a safe integer >= ${minimum}`);
  }
  return value;
}

export function expectIsoDateTime(value: unknown, path: string): string {
  const string = expectString(value, path);
  const rfc3339 = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/;
  if (!rfc3339.test(string) || Number.isNaN(Date.parse(string))) {
    throw new ContractValidationError(path, 'expected an ISO date-time');
  }
  return string;
}

export function expectStringArray(value: unknown, path: string, allowEmpty = false): string[] {
  const array = expectArray(value, path).map((entry, index) =>
    expectString(entry, `${path}/${index}`),
  );
  if (!allowEmpty && array.length === 0) {
    throw new ContractValidationError(path, 'array must not be empty');
  }
  if (new Set(array).size !== array.length) {
    throw new ContractValidationError(path, 'array values must be unique');
  }
  return array;
}

export function optionalString(
  record: Record<string, unknown>,
  key: string,
  path: string,
): string | undefined {
  if (!Object.hasOwn(record, key)) return undefined;
  return expectString(record[key], `${path}/${key}`);
}
