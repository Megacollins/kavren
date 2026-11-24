# Kavren game server. Build from the repo root:  docker build -f apps/server/Dockerfile .
FROM node:26-slim
ENV NODE_ENV=production
WORKDIR /app
COPY package.json package-lock.json ./
COPY packages/engine/package.json packages/engine/
COPY packages/circuits/package.json packages/circuits/
COPY apps/server/package.json apps/server/
COPY apps/web/package.json apps/web/
RUN npm ci --workspace @kavren/server --omit=dev --no-audit --no-fund
COPY packages/engine packages/engine
COPY packages/circuits packages/circuits
COPY apps/server/src apps/server/src
USER node
EXPOSE 3241
CMD ["node", "apps/server/src/index.ts"]
