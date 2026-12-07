import { randomUUID } from 'node:crypto';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';

import { parseJsonObject } from '@a2ui-mesh/contracts';

import type { DemoBusinessApiConfig } from './config.js';
import { executeBusinessSearch, validateBusinessSearchQuery } from './business-search.js';
import { executeFoodRead, validateFoodReadInput } from './food-order.js';
import { DemoFoodTransactionStore } from './food-transactions.js';

export interface DemoBusinessApiApp {
  readonly server: Server;
  start(): Promise<{ readonly host: string; readonly port: number }>;
  stop(): Promise<void>;
}

function sendJson(
  response: ServerResponse,
  requestId: string,
  status: number,
  body: unknown,
): void {
  const serialized = JSON.stringify(body);
  response.writeHead(status, {
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(serialized),
    'content-type': 'application/json; charset=utf-8',
    'x-request-id': requestId,
  });
  response.end(serialized);
}

async function readJson(request: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of request as AsyncIterable<unknown>) {
    if (!(chunk instanceof Uint8Array) && typeof chunk !== 'string') {
      throw new Error('REQUEST_BODY_INVALID');
    }
    const buffer = Buffer.from(chunk);
    bytes += buffer.byteLength;
    if (bytes > 64 * 1024) throw new Error('REQUEST_BODY_TOO_LARGE');
    chunks.push(buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
  } catch {
    throw new Error('REQUEST_BODY_INVALID');
  }
}

/** Traditional loopback JSON service. Domain query routes are installed by DYN2-07. */
export function createDemoBusinessApiApp(config: DemoBusinessApiConfig): DemoBusinessApiApp {
  const foodTransactions = new DemoFoodTransactionStore();
  const server = createServer((request, response) => {
    void (async () => {
      const requestId = randomUUID();
      const pathname = new URL(request.url ?? '/', 'http://127.0.0.1').pathname;
      try {
        if (request.method === 'GET' && pathname === '/health') {
          sendJson(response, requestId, 200, {
            service: 'a2ui-mesh-demo-business-api',
            status: 'ok',
          });
          return;
        }
        if (request.method === 'POST' && pathname === '/v1/demo/echo') {
          const body = parseJsonObject(await readJson(request));
          sendJson(response, requestId, 200, { accepted: true, data: body });
          return;
        }
        if (request.method === 'POST' && pathname === '/v1/search') {
          const query = validateBusinessSearchQuery(await readJson(request));
          sendJson(response, requestId, 200, executeBusinessSearch(query));
          return;
        }
        if (request.method === 'POST' && pathname.startsWith('/v1/food/')) {
          const toolId = decodeURIComponent(pathname.slice('/v1/food/'.length));
          const input = validateFoodReadInput(toolId, await readJson(request));
          sendJson(response, requestId, 200, executeFoodRead(toolId, input));
          return;
        }
        if (request.method === 'POST' && pathname === '/v1/orders') {
          sendJson(response, requestId, 200, foodTransactions.createOrder(await readJson(request)));
          return;
        }
        if (request.method === 'GET' && pathname.startsWith('/v1/orders/by-command/')) {
          const commandId = decodeURIComponent(pathname.slice('/v1/orders/by-command/'.length));
          sendJson(response, requestId, 200, foodTransactions.queryOrder(commandId));
          return;
        }
        if (request.method === 'POST' && pathname === '/v1/payments/launch') {
          sendJson(
            response,
            requestId,
            200,
            foodTransactions.preparePayment(await readJson(request)),
          );
          return;
        }
        if (
          request.method === 'POST' &&
          pathname.startsWith('/v1/payments/') &&
          pathname.endsWith('/provider-confirm')
        ) {
          const paymentAttemptRef = decodeURIComponent(
            pathname.slice('/v1/payments/'.length, -'/provider-confirm'.length),
          );
          sendJson(response, requestId, 200, foodTransactions.completePayment(paymentAttemptRef));
          return;
        }
        if (request.method === 'GET' && pathname.startsWith('/v1/payments/')) {
          const paymentAttemptRef = decodeURIComponent(pathname.slice('/v1/payments/'.length));
          sendJson(response, requestId, 200, foodTransactions.queryPayment(paymentAttemptRef));
          return;
        }
        sendJson(response, requestId, 404, { reasonCode: 'ROUTE_NOT_FOUND' });
      } catch (error) {
        const code = error instanceof Error ? error.message : 'INTERNAL_ERROR';
        const reasonCode = /^[A-Z][A-Z0-9_]{2,80}$/u.test(code) ? code : 'INTERNAL_ERROR';
        sendJson(response, requestId, 400, { reasonCode });
      }
    })();
  });
  server.requestTimeout = config.requestTimeoutMs;
  server.headersTimeout = config.requestTimeoutMs + 1_000;
  let started = false;
  return {
    server,
    start() {
      if (started) return Promise.reject(new Error('DEMO_BUSINESS_API_ALREADY_STARTED'));
      return new Promise((resolve, reject) => {
        server.once('error', reject);
        server.listen(config.port, config.host, () => {
          started = true;
          const address = server.address();
          if (address === null || typeof address === 'string') {
            reject(new Error('DEMO_BUSINESS_API_ADDRESS_INVALID'));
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
