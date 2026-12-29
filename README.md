# Eventos Match

Monorepo com **API (Node.js + Express + TypeScript + Prisma + PostgreSQL)** e **web (React + Vite + TypeScript)** para descobrir a melhor data (e horário) para um evento, a partir das disponibilidades dos membros.

## Estrutura

```
apps/
  backend/    # API REST, login Google OAuth, regra de match (Prisma + PostgreSQL)
  frontend/   # SPA React + Vite (React Router)
Caddyfile           # HTTPS automático (produção)
docker-compose.yml  # postgres + api + web + caddy
.env.example        # variáveis de produção (raiz) e dev (apps/backend)
```

## Stack

- **Backend**: Express 5, Zod (validação de env e payloads), Prisma ORM 7 (driver adapter `@prisma/adapter-pg`), PostgreSQL, sessão em cookie HttpOnly assinado (cookie-parser) e Google OAuth 2.0 (google-auth-library 11).
- **Frontend**: React 19, React Router 7, Vite 7, TypeScript.
- **Requisitos**: Node.js **>= 22.12** (exigido pelo Prisma 7 e pelo google-auth-library 11), npm e Docker (para o PostgreSQL local/produção).

## Produção em VPS free-tier (Docker + Caddy)

O `docker-compose.yml` sobe **postgres + api + web (nginx) + caddy** com HTTPS automático (Let's Encrypt). Os limites somam ~700 MB de RAM — cabe em VPS gratuita (ex.: Oracle Cloud ARM). Todas as imagens são multi-arch (rodam em ARM64).

### 1. DNS gratuito

1. No [DuckDNS](https://www.duckdns.org), reserve um subdomínio (ex.: `meu-eventos.duckdns.org`) apontando para o **IP público da VPS** — configure IPv4 (registro A) e, se disponível, IPv6 (AAAA). Alternativas: domínio/registro DNS gratuito (Cloudflare, etc.).
2. Libere as portas **80 e 443**: no Oracle Cloud, edite a *Security List* da VCN e também o iptables/firewall da própria VM.
3. Instale Docker + plugin do Compose na VPS e clone este repositório.

### 2. Configuração

```bash
cp .env.example .env
nano .env   # preencha DOMAIN, APP_URL, POSTGRES_PASSWORD, GOOGLE_CLIENT_ID/SECRET, SESSION_SECRET
```

- Gere o `SESSION_SECRET` com `openssl rand -base64 48`.
- No [Google Cloud Console](https://console.cloud.google.com/apis/credentials), adicione também o redirect de produção: `https://SEU_DOMINIO/api/auth/google/callback`.

### Segurança

- O Postgres é publicado apenas em `127.0.0.1:5433` (nunca exposto) e o compose
  exige `POSTGRES_PASSWORD` definida no `.env` (sem senha padrão).
- `TRUST_PROXY` (padrão `1`) diz à API quantos proxies reversos estão na frente
  (`trust proxy` do Express), usado para ler o IP real no rate limit. Ajuste
  apenas se a cadeia de deploy mudar; nunca use valores altos (ver `.env.example`).
- A borda (Caddy) aplica HSTS, CSP e headers básicos no frontend; a API aplica
  os próprios headers via `helmet`. Detalhes e pendências: [SECURITY.md](SECURITY.md).

### 3. Subir

```bash
docker compose up -d --build
# primeira vez (cria as tabelas e regenera o Prisma Client):
docker compose exec api npm run db:push
```

O build usa `node:22-alpine` e executa `npm ci` (com `postinstall` → `prisma generate`), gerando o Prisma Client em `apps/backend/src/generated/prisma` (ignorado no git). O Caddy emite e renova o certificado automaticamente após o DNS propagar. Para acompanhar: `docker compose logs -f caddy api`. Para atualizar depois de um `git pull` (ou de mudanças em dependências/schema): `docker compose up -d --build`.

> Deploy nativo sem Docker (ex.: Render): configure **Node 22.12+** no painel e mantenha o `npm ci`/`npm install` com scripts habilitados para o `postinstall` gerar o client. `DATABASE_URL` só é necessária em comandos que conectam ao banco (`db push`, `migrate`, `studio`); o `prisma generate` funciona sem ela.

## Como rodar

1. Instalar dependências (npm workspaces; o `postinstall` gera o Prisma Client em `apps/backend/src/generated/prisma`):

   ```bash
   npm install
   ```

   O `apps/backend/prisma.config.ts` carrega `apps/backend/.env` para os comandos Prisma (o CLI do Prisma 7 não carrega `.env` sozinho).

2. Subir o PostgreSQL (desenvolvimento usa apenas esse serviço do compose). Ele fica publicado em `localhost:5433` para não conflitar com um Postgres nativo na 5432:

   ```bash
   docker compose up -d postgres
   ```

3. Configurar o backend (em dev o backend lê `apps/backend/.env`; o `.env` da raiz é usado pelo Docker Compose):

   ```bash
   cp apps/backend/.env.example apps/backend/.env
   ```

   No [Google Cloud Console](https://console.cloud.google.com/apis/credentials), crie um **OAuth client ID** (tipo *Web application*) com redirect URI `http://localhost:4000/api/auth/google/callback` e preencha `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` no `apps/backend/.env`. A senha em `DATABASE_URL` precisa ser a mesma `POSTGRES_PASSWORD` do `.env` da raiz.

4. Criar as tabelas:

   ```bash
   npm run db:push
   ```

5. Rodar em desenvolvimento (API na porta 4000, web na 5173, com proxy de `/api`):

   ```bash
   npm run dev
   ```

   Abra http://localhost:5173 — o login é feito exclusivamente via Google.

## Scripts úteis

| Comando | O que faz |
| --- | --- |
| `npm run dev` | API + web em paralelo |
| `npm run typecheck` | `tsc --noEmit` nos dois apps |
| `npm run db:push` | Sincroniza o schema Prisma com o banco e regenera o client |
| `npm run db:studio` | Prisma Studio |
| `npx tsx scripts/smoke.ts` (em `apps/backend`) | Teste ponta a ponta da API (requer API + banco rodando) |

## API

O login é exclusivamente via Google (sem senha/e-mail local). A sessão é um cookie `eventos_session` HttpOnly + assinado (HMAC), contendo apenas o `userId`. Todas as rotas `/api/groups*` exigem sessão.

| Método | Rota | Descrição |
| --- | --- | --- |
| GET | `/api/auth/google` | Inicia o fluxo OAuth (redirect para o Google) |
| GET | `/api/auth/google/callback` | Callback do Google; emite a sessão |
| GET | `/api/auth/me` | Usuário da sessão atual |
| POST | `/api/auth/logout` | Encerra a sessão |
| POST | `/api/groups` | Cria grupo (gera `code` único de 6 chars; criador vira membro) |
| POST | `/api/groups/join` | `{ code }` — entra no grupo (idempotente) |
| GET | `/api/groups/:code` | Detalhes + membros + disponibilidades + match (exige login, não precisa ser membro) |
| PUT | `/api/groups/:code/availability` | `{ slots: [{ dateStr, hourSlot? }] }` — substitui as disponibilidades do usuário |
| POST | `/api/groups/:code/confirm` | `{ dateStr, hourSlot? }` — só o criador; status → `CONFIRMED` |

### Regra de match

- `mode: DAY` agrupa por `dateStr`; `mode: DAY_TIME` agrupa por `dateStr` + `hourSlot`.
- Cada slot retorna `count`, `matchedUserIds`, `missingUsers` e `isMatch`:
  - `matchRule: ALL` → `count === totalMembers`
  - `matchRule: MAJORITY` → `count > totalMembers / 2` (estritamente mais de 50%)
- A lista vem ordenada por `count` (desc), depois data/horário (asc).

### Observações

- Datas são armazenadas/validadas como texto `YYYY-MM-DD` (`dateStr`); `startDate`/`endDate` do grupo são `DateTime` (meia-noite UTC) e serializados de volta como `YYYY-MM-DD`.
- O grid de horários de um grupo é `[slotStartHour, slotEndHour)` — com os padrões `8` e `22`, o último slot é `21:00`.
- `confirmedSlot` é salvo como `YYYY-MM-DD` (modo DAY) ou `YYYY-MM-DDTHH:mm` (modo DAY_TIME).
- Em produção, prefira `prisma migrate dev` em vez de `db:push` para versionar o schema.
