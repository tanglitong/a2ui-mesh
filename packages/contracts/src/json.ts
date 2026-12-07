import { ContractValidationError } from './validation.js';

export type JsonPrimitive = boolean | null | number | string;
export type JsonValue = JsonObject | JsonPrimitive | JsonValue[];
export interface JsonObject {
  [key: string]: JsonValue;
}

export function parseJsonValue(value: unknown, path = '$'): JsonValue {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return value;
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new ContractValidationError(path, 'number must be finite');
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((entry, index) => parseJsonValue(entry, `${path}/${index}`));
  }
  if (typeof value === 'object') {
    const output: JsonObject = {};
    for (const [key, entry] of Object.entries(value)) {
      output[key] = parseJsonValue(entry, `${path}/${key}`);
    }
    return output;
  }
  throw new ContractValidationError(path, 'value is not JSON-compatible');
}

export function parseJsonObject(value: unknown, path = '$'): JsonObject {
  const parsed = parseJsonValue(value, path);
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new ContractValidationError(path, 'expected a JSON object');
  }
  return parsed;
}

export function canonicalizeJson(value: JsonValue): string {
  if (value === null || typeof value === 'boolean' || typeof value === 'number') {
    return JSON.stringify(value);
  }
  if (typeof value === 'string') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalizeJson).join(',')}]`;
  const entries = Object.keys(value)
    .sort()
    .map((key) => {
      const entry = value[key];
      if (entry === undefined) {
        throw new ContractValidationError(`$/${key}`, 'undefined is not JSON-compatible');
      }
      return `${JSON.stringify(key)}:${canonicalizeJson(entry)}`;
    });
  return `{${entries.join(',')}}`;
}

export async function sha256Hex(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function digestJson(value: JsonValue): Promise<string> {
  return sha256Hex(canonicalizeJson(value));
}
