export interface DemoBusinessApiConfig {
  readonly host: '127.0.0.1';
  readonly port: number;
  readonly requestTimeoutMs: number;
}

function positiveInteger(value: string | undefined, fallback: number, code: string): number {
  const parsed = value === undefined ? fallback : Number(value);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) throw new Error(code);
  return parsed;
}

export function parseDemoBusinessApiConfig(
  environment: Readonly<Record<string, string | undefined>>,
): DemoBusinessApiConfig {
  const host = environment['A2UI_MESH_DEMO_BUSINESS_API_HOST'] ?? '127.0.0.1';
  if (host !== '127.0.0.1') throw new Error('DEMO_BUSINESS_API_HOST_INVALID');
  return {
    host,
    port: positiveInteger(
      environment['A2UI_MESH_DEMO_BUSINESS_API_PORT'],
      8788,
      'DEMO_BUSINESS_API_PORT_INVALID',
    ),
    requestTimeoutMs: positiveInteger(
      environment['A2UI_MESH_DEMO_BUSINESS_API_TIMEOUT_MS'],
      30_000,
      'DEMO_BUSINESS_API_TIMEOUT_INVALID',
    ),
  };
}
