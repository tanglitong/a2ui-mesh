export interface DemoGatewayConfig {
  readonly allowedOrigins: readonly string[];
  readonly businessApiUrl: string;
  readonly host: '127.0.0.1';
  readonly port: number;
  readonly provider?: {
    readonly apiKey: string;
    readonly baseUrl: string;
    readonly modelId: string;
  };
  readonly requestTimeoutMs: number;
}

function positiveInteger(value: string | undefined, fallback: number, code: string): number {
  const parsed = value === undefined ? fallback : Number(value);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) throw new Error(code);
  return parsed;
}

function localOrigin(raw: string, code: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error(code);
  }
  if (
    url.protocol !== 'http:' ||
    !['127.0.0.1', 'localhost'].includes(url.hostname) ||
    url.username.length > 0 ||
    url.password.length > 0
  ) {
    throw new Error(code);
  }
  return url.origin;
}

function providerBaseUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('DEMO_PROVIDER_BASE_URL_INVALID');
  }
  const loopback = ['127.0.0.1', 'localhost'].includes(url.hostname);
  if ((!loopback && url.protocol !== 'https:') || (loopback && url.protocol !== 'http:')) {
    throw new Error('DEMO_PROVIDER_BASE_URL_INVALID');
  }
  if (url.username.length > 0 || url.password.length > 0) {
    throw new Error('DEMO_PROVIDER_BASE_URL_INVALID');
  }
  return url.origin;
}

export function parseDemoGatewayConfig(
  environment: Readonly<Record<string, string | undefined>>,
): DemoGatewayConfig {
  const host = environment['A2UI_MESH_DEMO_GATEWAY_HOST'] ?? '127.0.0.1';
  if (host !== '127.0.0.1') throw new Error('DEMO_GATEWAY_HOST_INVALID');
  const origins = (
    environment['A2UI_MESH_DEMO_ALLOWED_ORIGINS'] ?? 'http://127.0.0.1:4173,http://localhost:4173'
  )
    .split(',')
    .map((entry) => localOrigin(entry.trim(), 'DEMO_GATEWAY_ORIGIN_INVALID'));
  if (origins.length === 0 || new Set(origins).size !== origins.length) {
    throw new Error('DEMO_GATEWAY_ORIGINS_INVALID');
  }
  const apiKey = environment['DEEPSEEK_API_KEY']?.trim();
  const modelId = environment['A2UI_MESH_DEEPSEEK_MODEL_ID']?.trim() ?? 'deepseek-v4-flash';
  if (modelId.length === 0) throw new Error('DEMO_PROVIDER_MODEL_INVALID');
  return {
    allowedOrigins: origins,
    businessApiUrl: localOrigin(
      environment['A2UI_MESH_DEMO_BUSINESS_API_URL'] ?? 'http://127.0.0.1:8788',
      'DEMO_BUSINESS_API_URL_INVALID',
    ),
    host,
    port: positiveInteger(
      environment['A2UI_MESH_DEMO_GATEWAY_PORT'],
      8787,
      'DEMO_GATEWAY_PORT_INVALID',
    ),
    ...(apiKey === undefined || apiKey.length === 0
      ? {}
      : {
          provider: {
            apiKey,
            baseUrl: providerBaseUrl(
              environment['A2UI_MESH_DEEPSEEK_BASE_URL'] ?? 'https://api.deepseek.com',
            ),
            modelId,
          },
        }),
    requestTimeoutMs: positiveInteger(
      environment['A2UI_MESH_DEMO_REQUEST_TIMEOUT_MS'],
      30_000,
      'DEMO_GATEWAY_TIMEOUT_INVALID',
    ),
  };
}
