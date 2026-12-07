export type MeshGatewayMode = 'contract_test' | 'production';

export interface MeshGatewayConfig {
  readonly allowedOrigins: readonly string[];
  readonly bodyLimitBytes: number;
  readonly deploymentProfileId: string;
  readonly gatewayUrl: string;
  readonly heartbeatMs: number;
  readonly host: string;
  readonly maxBufferedBytes: number;
  readonly mode: MeshGatewayMode;
  readonly port: number;
  readonly requestTimeoutMs: number;
}

function positiveInteger(value: string | undefined, fallback: number, code: string): number {
  const parsed = value === undefined ? fallback : Number(value);
  if (!Number.isSafeInteger(parsed) || parsed <= 0) throw new Error(code);
  return parsed;
}

function listenPort(value: string | undefined, mode: MeshGatewayMode): number {
  const parsed = value === undefined ? 8787 : Number(value);
  const minimum = mode === 'contract_test' ? 0 : 1;
  if (!Number.isSafeInteger(parsed) || parsed < minimum || parsed > 65_535) {
    throw new Error('MESH_GATEWAY_PORT_INVALID');
  }
  return parsed;
}

function nonEmpty(value: string | undefined, code: string): string {
  const normalized = value?.trim();
  if (normalized === undefined || normalized.length === 0) throw new Error(code);
  return normalized;
}

function httpOrigin(value: string, mode: MeshGatewayMode, code: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(code);
  }
  if (
    url.username !== '' ||
    url.password !== '' ||
    url.pathname !== '/' ||
    url.search !== '' ||
    url.hash !== ''
  ) {
    throw new Error(code);
  }
  const loopback = url.hostname === '127.0.0.1' || url.hostname === 'localhost';
  if (
    url.protocol !== 'https:' &&
    !(mode === 'contract_test' && loopback && url.protocol === 'http:')
  ) {
    throw new Error(code);
  }
  return url.origin;
}

/** Strict deployment config. Secrets and BusinessPort endpoints are intentionally not fields. */
export function parseMeshGatewayConfig(
  environment: Readonly<Record<string, string | undefined>>,
): MeshGatewayConfig {
  const rawMode = environment['A2UI_MESH_GATEWAY_MODE'] ?? 'production';
  if (rawMode !== 'contract_test' && rawMode !== 'production') {
    throw new Error('MESH_GATEWAY_MODE_INVALID');
  }
  const mode = rawMode;
  const host = nonEmpty(
    environment['A2UI_MESH_GATEWAY_HOST'] ?? '0.0.0.0',
    'MESH_GATEWAY_HOST_INVALID',
  );
  const port = listenPort(environment['A2UI_MESH_GATEWAY_PORT'], mode);
  const rawOrigins = nonEmpty(
    environment['A2UI_MESH_ALLOWED_ORIGINS'],
    'MESH_GATEWAY_ORIGINS_REQUIRED',
  )
    .split(',')
    .map((origin) => httpOrigin(origin.trim(), mode, 'MESH_GATEWAY_ORIGIN_INVALID'));
  if (rawOrigins.length === 0 || new Set(rawOrigins).size !== rawOrigins.length) {
    throw new Error('MESH_GATEWAY_ORIGINS_INVALID');
  }
  const gatewayUrl = httpOrigin(
    nonEmpty(environment['A2UI_MESH_PUBLIC_GATEWAY_URL'], 'MESH_GATEWAY_PUBLIC_URL_REQUIRED'),
    mode,
    'MESH_GATEWAY_PUBLIC_URL_INVALID',
  );
  return {
    allowedOrigins: rawOrigins,
    bodyLimitBytes: positiveInteger(
      environment['A2UI_MESH_BODY_LIMIT_BYTES'],
      64 * 1024,
      'MESH_GATEWAY_BODY_LIMIT_INVALID',
    ),
    deploymentProfileId: nonEmpty(
      environment['A2UI_MESH_DEPLOYMENT_PROFILE_ID'],
      'MESH_GATEWAY_DEPLOYMENT_PROFILE_REQUIRED',
    ),
    gatewayUrl,
    heartbeatMs: positiveInteger(
      environment['A2UI_MESH_HEARTBEAT_MS'],
      15_000,
      'MESH_GATEWAY_HEARTBEAT_INVALID',
    ),
    host,
    maxBufferedBytes: positiveInteger(
      environment['A2UI_MESH_MAX_BUFFERED_BYTES'],
      256 * 1024,
      'MESH_GATEWAY_BUFFER_LIMIT_INVALID',
    ),
    mode,
    port,
    requestTimeoutMs: positiveInteger(
      environment['A2UI_MESH_REQUEST_TIMEOUT_MS'],
      30_000,
      'MESH_GATEWAY_TIMEOUT_INVALID',
    ),
  };
}
