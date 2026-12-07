import { createServer, type Server, type ServerResponse } from 'node:http';

import type { HostConversationGatewayPort } from '@a2ui-mesh/contracts';
import {
  createConversationHttpHandler,
  type ConversationHttpAuthenticationRequest,
  type ConversationHttpServerOptions,
} from '@a2ui-mesh/platform-gateway';

import type { MeshGatewayConfig } from './config.js';

export interface MeshGatewayDeploymentComposition {
  /** Project-owned authentication; credentials are resolved at request time, never from config. */
  readonly authenticate: ConversationHttpServerOptions['authenticate'];
  /** The statically linked, project-reviewed conversational orchestration implementation. */
  readonly gateway: HostConversationGatewayPort;
  readonly mapActionFailure?: ConversationHttpServerOptions['mapActionFailure'];
}

export interface MeshGatewayApp {
  readonly server: Server;
  start(): Promise<{ readonly host: string; readonly port: number }>;
  stop(): Promise<void>;
}

function sendHealth(response: ServerResponse, config: MeshGatewayConfig, status: 'ready'): void {
  const serialized = JSON.stringify({
    deploymentProfileId: config.deploymentProfileId,
    mode: config.mode,
    service: 'a2ui-mesh-gateway',
    status,
  });
  response.writeHead(200, {
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(serialized),
    'content-type': 'application/json; charset=utf-8',
  });
  response.end(serialized);
}

/**
 * Production-neutral assembly boundary. Business projects link a reviewed composition at build
 * time; the platform app owns only HTTP/SSE transport, bounded config and lifecycle.
 */
export function createMeshGatewayApp(
  config: MeshGatewayConfig,
  composition: MeshGatewayDeploymentComposition,
): MeshGatewayApp {
  const handler = createConversationHttpHandler({
    allowedOrigins: config.allowedOrigins,
    authenticate: (request: ConversationHttpAuthenticationRequest) =>
      composition.authenticate(request),
    bodyLimitBytes: config.bodyLimitBytes,
    gateway: composition.gateway,
    gatewayUrl: config.gatewayUrl,
    heartbeatMs: config.heartbeatMs,
    maxBufferedBytes: config.maxBufferedBytes,
    ...(composition.mapActionFailure === undefined
      ? {}
      : { mapActionFailure: composition.mapActionFailure }),
  });
  const server = createServer((request, response) => {
    const pathname = new URL(request.url ?? '/', config.gatewayUrl).pathname;
    if (request.method === 'GET' && pathname === '/health') {
      sendHealth(response, config, 'ready');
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
      if (started) return Promise.reject(new Error('MESH_GATEWAY_ALREADY_STARTED'));
      return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(config.port, config.host, () => {
          started = true;
          const address = server.address();
          if (address === null || typeof address === 'string') {
            reject(new Error('MESH_GATEWAY_ADDRESS_INVALID'));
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
