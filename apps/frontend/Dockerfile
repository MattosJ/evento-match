# syntax=docker/dockerfile:1

# ---- build (Vite gera o estático em apps/frontend/dist) ----
FROM node:22-alpine AS build
WORKDIR /app

# Dummy apenas para o `prisma generate` do postinstall do workspace backend.
ENV DATABASE_URL="postgresql://build:build@localhost:5432/build"

COPY package.json package-lock.json ./
COPY apps/backend/package.json apps/backend/package.json
COPY apps/frontend/package.json apps/frontend/package.json
COPY apps/backend/prisma ./apps/backend/prisma
COPY apps/backend/prisma.config.ts ./apps/backend/prisma.config.ts
RUN npm ci

COPY apps/frontend ./apps/frontend
RUN npm run build -w frontend

# ---- runtime (nginx servindo o estático + proxy /api) ----
FROM nginx:1.27-alpine
COPY apps/frontend/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/frontend/dist /usr/share/nginx/html
EXPOSE 80
