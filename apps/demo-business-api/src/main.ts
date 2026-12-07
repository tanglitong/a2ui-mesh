import { fileURLToPath } from 'node:url';

import { createDemoBusinessApiApp } from './app.js';
import { parseDemoBusinessApiConfig } from './config.js';

export async function runDemoBusinessApi(
  environment: Readonly<Record<string, string | undefined>> = process.env,
): Promise<void> {
  const app = createDemoBusinessApiApp(parseDemoBusinessApiConfig(environment));
  const address = await app.start();
  process.stdout.write(`${JSON.stringify({ event: 'demo_business_api_started', ...address })}\n`);
  const shutdown = () => void app.stop().finally(() => (process.exitCode = 0));
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  await runDemoBusinessApi();
}
