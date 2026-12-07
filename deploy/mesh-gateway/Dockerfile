# syntax=docker/dockerfile:1.7
FROM node:24.18.0-alpine AS build
RUN corepack enable && corepack prepare pnpm@11.21.0 --activate
WORKDIR /workspace

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json tsconfig.json ./
COPY apps/mesh-gateway/package.json apps/mesh-gateway/tsconfig.json apps/mesh-gateway/
COPY packages/contracts/package.json packages/contracts/tsconfig.json packages/contracts/
COPY packages/conversation-runtime/package.json packages/conversation-runtime/tsconfig.json packages/conversation-runtime/
COPY packages/generative-ui-core/package.json packages/generative-ui-core/tsconfig.json packages/generative-ui-core/
COPY packages/platform-gateway/package.json packages/platform-gateway/tsconfig.json packages/platform-gateway/
COPY packages/scenario-runtime/package.json packages/scenario-runtime/tsconfig.json packages/scenario-runtime/
RUN pnpm install --frozen-lockfile

COPY apps/mesh-gateway/src apps/mesh-gateway/src
COPY packages/contracts/src packages/contracts/src
COPY packages/conversation-runtime/src packages/conversation-runtime/src
COPY packages/generative-ui-core/src packages/generative-ui-core/src
COPY packages/platform-gateway/src packages/platform-gateway/src
COPY packages/scenario-runtime/src packages/scenario-runtime/src
RUN pnpm --filter @a2ui-mesh/mesh-gateway... build
RUN pnpm --filter @a2ui-mesh/mesh-gateway deploy --prod --legacy /runtime

FROM node:24.18.0-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /runtime ./
USER node
EXPOSE 8787
CMD ["node", "--enable-source-maps", "dist/main.js"]
