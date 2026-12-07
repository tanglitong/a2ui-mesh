import { request } from 'node:http';

import { afterEach, describe, expect, it } from 'vitest';

import { createMeshGatewayApp, type MeshGatewayApp } from './app.js';
import { parseMeshGatewayConfig } from './config.js';
import { createContractTestComposition } from './contract-test-composition.js';
import { runMeshGateway } from './main.js';

const apps: MeshGatewayApp[] = [];

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => app.stop()));
});

function config(overrides: Record<string, string | undefined> = {}) {
  return parseMeshGatewayConfig({
    A2UI_MESH_ALLOWED_ORIGINS: 'http://127.0.0.1:4173',
    A2UI_MESH_DEPLOYMENT_PROFILE_ID: 'contract-test-profile',
    A2UI_MESH_GATEWAY_HOST: '127.0.0.1',
    A2UI_MESH_GATEWAY_MODE: 'contract_test',
    A2UI_MESH_GATEWAY_PORT: '0',
    A2UI_MESH_PUBLIC_GATEWAY_URL: 'http://127.0.0.1:8787',
    ...overrides,
  });
}

function get(url: string): Promise<{ readonly body: string; readonly status: number }> {
  return new Promise((resolve, reject) => {
    const outgoing = request(url, { method: 'GET' }, (response) => {
      const chunks: Buffer[] = [];
      response.on('data', (chunk: Buffer) => chunks.push(chunk));
      response.on('end', () =>
        resolve({ body: Buffer.concat(chunks).toString('utf8'), status: response.statusCode ?? 0 }),
      );
    });
    outgoing.once('error', reject);
    outgoing.end();
  });
}

describe('production-neutral Mesh Gateway app', () => {
  it('starts with the deterministic contract adapter and exposes bounded health metadata', async () => {
    const app = createMeshGatewayApp(config(), await createContractTestComposition());
    apps.push(app);
    const address = await app.start();
    const response = await get(`http://${address.host}:${address.port}/health`);
    expect(response.status).toBe(200);
    expect(JSON.parse(response.body)).toEqual({
      deploymentProfileId: 'contract-test-profile',
      mode: 'contract_test',
      service: 'a2ui-mesh-gateway',
      status: 'ready',
    });
  });

  it('fails closed for missing authorities, unsafe origins and duplicate lifecycle starts', async () => {
    expect(() => config({ A2UI_MESH_DEPLOYMENT_PROFILE_ID: undefined })).toThrow(
      'MESH_GATEWAY_DEPLOYMENT_PROFILE_REQUIRED',
    );
    expect(() =>
      config({ A2UI_MESH_ALLOWED_ORIGINS: 'https://allowed.example,https://allowed.example' }),
    ).toThrow('MESH_GATEWAY_ORIGINS_INVALID');
    expect(() =>
      parseMeshGatewayConfig({
        A2UI_MESH_ALLOWED_ORIGINS: 'http://insecure.example',
        A2UI_MESH_DEPLOYMENT_PROFILE_ID: 'production',
        A2UI_MESH_PUBLIC_GATEWAY_URL: 'https://mesh.example',
      }),
    ).toThrow('MESH_GATEWAY_ORIGIN_INVALID');
    const app = createMeshGatewayApp(config(), await createContractTestComposition());
    apps.push(app);
    await app.start();
    await expect(app.start()).rejects.toThrow('MESH_GATEWAY_ALREADY_STARTED');
  });

  it('does not let the repository contract adapter masquerade as a production composition', async () => {
    await expect(
      runMeshGateway({
        A2UI_MESH_ALLOWED_ORIGINS: 'https://host.example',
        A2UI_MESH_DEPLOYMENT_PROFILE_ID: 'production-profile',
        A2UI_MESH_GATEWAY_MODE: 'production',
        A2UI_MESH_PUBLIC_GATEWAY_URL: 'https://mesh.example',
      }),
    ).rejects.toThrow('MESH_GATEWAY_DEPLOYMENT_COMPOSITION_REQUIRED');
  });
});
