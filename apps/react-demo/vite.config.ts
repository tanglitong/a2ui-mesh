import { defineConfig } from 'vite';

const trustedDemoHosts = new Set(['127.0.0.1:4173', 'localhost:4173']);

export default defineConfig({
  build: {
    outDir: 'dist',
    sourcemap: true,
  },
  server: {
    port: 4173,
    proxy: {
      '/api/demo-gateway': {
        target: 'http://127.0.0.1:8787',
        changeOrigin: false,
        configure(proxy) {
          proxy.on('proxyReq', (proxyRequest, request) => {
            const host = request.headers.host;
            if (host === undefined || !trustedDemoHosts.has(host)) {
              // Do not forward a caller-supplied Origin for an untrusted Host. The Gateway will
              // reject the resulting request through its normal fail-closed Origin policy.
              proxyRequest.removeHeader('origin');
              return;
            }
            // Same-origin EventSource GET requests are allowed to omit Origin in browsers. The
            // local proxy is the trust-boundary adapter, so it restores only an allowlisted local
            // page Origin instead of weakening the Gateway's Origin requirement.
            proxyRequest.setHeader('origin', `http://${host}`);
          });
        },
        rewrite: (path) => path.replace(/^\/api\/demo-gateway/u, ''),
      },
    },
    strictPort: true,
  },
  preview: {
    port: 4173,
    strictPort: true,
  },
});
