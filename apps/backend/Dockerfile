# syntax=docker/dockerfile:1

# ---- build ----
FROM node:22-alpine AS build
WORKDIR /app

# Dummy apenas para o `prisma generate` do postinstall; o valor real vem do compose em runtime.
ENV DATABASE_URL="postgresql://build:build@localhost:5432/build"

COPY package.json package-lock.json ./
COPY apps/backend/package.json apps/backend/package.json
COPY apps/frontend/package.json apps/frontend/package.json
COPY apps/backend/prisma ./apps/backend/prisma
COPY apps/backend/prisma.config.ts ./apps/backend/prisma.config.ts
RUN npm ci

COPY apps/backend ./apps/backend

# ---- runtime ----
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build --chown=node:node /app /app
WORKDIR /app/apps/backend
USER node
EXPOSE 4000
CMD ["npx", "tsx", "src/index.ts"]
