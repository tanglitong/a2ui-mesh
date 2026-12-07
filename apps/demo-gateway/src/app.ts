import { createServer, type Server, type ServerResponse } from 'node:http';

import {
  mapActionFailureFromContract,
  type HostActionFailure,
  type HostConversationGatewayPort,
} from '@a2ui-mesh/contracts';
import { createConversationHttpHandler } from '@a2ui-mesh/platform-gateway';

import type { DemoGatewayConfig } from './config.js';
import { demoActionErrorMapping } from './form-policies.js';

export interface DemoGatewayApp {
  readonly server: Server;
  start(): Promise<{ readonly host: string; readonly port: number }>;
  stop(): Promise<void>;
}

/** Maps only allowlisted Demo business failures to public, portable form feedback. */
export function mapDemoActionFailure(
  _error: unknown,
  reasonCode: string,
): HostActionFailure | undefined {
  return mapActionFailureFromContract(reasonCode, demoActionErrorMapping);
}

function sendJson(response: ServerResponse, status: number, body: unknown): void {
  const serialized = JSON.stringify(body);
  response.writeHead(status, {
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(serialized),
    'content-type': 'application/json; charset=utf-8',
  });
  response.end(serialized);
}

export function createDemoGatewayApp(
  config: DemoGatewayConfig,
  gateway: HostConversationGatewayPort,
): DemoGatewayApp {
  const handler = createConversationHttpHandler({
    allowedOrigins: config.allowedOrigins,
    authenticate: ({ headers }) => {
      if (headers['x-demo-user'] !== 'demo-user') throw new Error('AUTH_DENIED');
      return { credentials: 'omit', headers: { 'x-demo-user': 'demo-user' } };
    },
    gateway,
    gatewayUrl: `http://${config.host}:${config.port}`,
    mapActionFailure: mapDemoActionFailure,
  });
  const server = createServer((request, response) => {
    const pathname = new URL(request.url ?? '/', 'http://127.0.0.1').pathname;
    if (request.method === 'GET' && pathname === '/health') {
      sendJson(response, 200, {
        providerConfigured: config.provider !== undefined,
        service: 'a2ui-mesh-demo-gateway',
        status: 'ok',
      });
      return;
    }
    void handler(request, response);
  });
  server.requestTimeout = config.requestTimeoutMs;
  server.headersTimeout = config.requestTimeoutMs + 1_000;
  let started = false;
  return {
    server,
    start() {
      if (started) return Promise.reject(new Error('DEMO_GATEWAY_ALREADY_STARTED'));
      return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(config.port, config.host, () => {
          started = true;
          const address = server.address();
          if (address === null || typeof address === 'string') {
            reject(new Error('DEMO_GATEWAY_ADDRESS_INVALID'));
            return;
          }
          resolve({ host: config.host, port: address.port });
        });
      });
    },
    stop() {
      if (!started) return Promise.resolve();
      started = false;
      return new Promise((resolve, reject) => {
        server.close((error) => (error === undefined ? resolve() : reject(error)));
        server.closeAllConnections();
      });
    },
  };
}
