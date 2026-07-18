FROM node:22-alpine AS builder
WORKDIR /app

COPY package.json pnpm-lock.yaml ./
RUN corepack enable && corepack prepare pnpm@9.14.4 --activate && pnpm install --frozen-lockfile

COPY . .
RUN pnpm db:generate && pnpm exec tsc -p tsconfig.backend.json

FROM node:22-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production

COPY --chown=node:node --from=builder /app/package.json /app/pnpm-lock.yaml ./
COPY --chown=node:node --from=builder /app/node_modules ./node_modules
COPY --chown=node:node --from=builder /app/dist-backend ./dist-backend
COPY --chown=node:node --from=builder /app/prisma ./prisma

EXPOSE 4000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 CMD node -e "fetch('http://127.0.0.1:4000/health').then((response)=>process.exit(response.ok?0:1)).catch(()=>process.exit(1))"
USER node
# Run the worker in the background and the API as the main process (receives signals/healthchecks).
CMD ["sh", "-c", "node dist-backend/workers/src/index.js & node dist-backend/backend/src/index.js"]
