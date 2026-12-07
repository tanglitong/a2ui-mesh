import { fileURLToPath } from 'node:url';

import { createMeshGatewayApp } from './app.js';
import { parseMeshGatewayConfig } from './config.js';
import { createContractTestComposition } from './contract-test-composition.js';

export async function runMeshGateway(
  environment: Readonly<Record<string, string | undefined>> = process.env,
): Promise<void> {
  const config = parseMeshGatewayConfig(environment);
  if (config.mode !== 'contract_test') {
    throw new Error('MESH_GATEWAY_DEPLOYMENT_COMPOSITION_REQUIRED');
  }
  const app = createMeshGatewayApp(config, await createContractTestComposition());
  const address = await app.start();
  process.stdout.write(`${JSON.stringify({ event: 'mesh_gateway_started', ...address })}\n`);
  const shutdown = () => void app.stop().finally(() => (process.exitCode = 0));
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  await runMeshGateway();
}
