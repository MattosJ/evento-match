# Segurança — achados residuais e pendências

Documento da Fase 3 da auditoria de segurança, atualizado com os ajustes locais
de `docker-compose.yml`, `Caddyfile`, `nginx.conf` e docs aplicados na fase de
fechamento. Registra a resolução do F-16 (dependências) e as pendências que
dependem de painel/deploy.

## F-16 — Dependências vulneráveis (resolvido em 2026-12-29)

O `npm audit` de 2026-12-28 apontava 6 vulnerabilidades (**4 high e 2
moderate**): `prisma`/`@prisma/config`/`deepmerge-ts`/`effect`, `gaxios` e
`uuid`. Resolução aplicada:

- **`prisma`/`@prisma/client` 6.19.3 → 7.10.1** e novo
  **`@prisma/adapter-pg` 7.10.1**: schema migrado para o generator
  `prisma-client` com saída em `apps/backend/src/generated/prisma` (ignorada no
  git e gerada no `postinstall`); criado `apps/backend/prisma.config.ts` (lê
  `apps/backend/.env` e resolve `DATABASE_URL`, sem exigir a variável no
  `prisma generate`); `datasource` do schema ficou sem `url`;
  `src/lib/prisma.ts` e `scripts/smoke.ts` instanciam `PrismaClient` com
  `PrismaPg`; o script `db:push` passou a rodar `prisma db push && prisma
  generate`.
- **`google-auth-library` 9.15.1 → 11.4.1**: remove a cadeia vulnerável
  `gaxios@6`/`uuid@9` (passa a usar `gaxios@8`); as APIs usadas
  (`OAuth2Client`, `generateAuthUrl`, `getToken`, `verifyIdToken`,
  `CodeChallengeMethod.S256`) foram validadas por typecheck, teste do fluxo
  OAuth e geração real da URL com PKCE.
- **Overrides de segurança (raiz):** `effect` 3.22.6 e `mysql2` 3.27.0, pois
  `prisma@7.10.1` ainda fixava `effect@3.20.0` e `mysql2@3.24.4` (4 high no
  audit). Resultado em 2026-12-29: **`npm audit` com 0 vulnerabilidades**.
- **Node.js:** requisito agora é **>= 22.12** (`prisma` 7 aceita
  `^20.19 || ^22.12 || >=24`; `google-auth-library` 11 exige `>=22`). Os
  Dockerfiles usam `node:22-alpine`; em deploy nativo (ex.: Render) configurar
  Node 22.12+ no painel.

Validação local (sem acessar o Neon nem rodar comandos destrutivos de banco):
`prisma validate`, `prisma generate`, `npm run typecheck`, `npm test` (78
testes: 67 backend + 11 frontend, incluindo teste real de `generateAuthUrl` com
PKCE no pacote 11.4.1), `npm run build`, geração real da URL OAuth com PKCE e
import do client gerado com `PrismaPg` via `tsx`.
O fluxo OAuth foi coberto pelos testes com mocks; não houve chamada real de
`getToken`/`verifyIdToken` ao Google. O schema e as migrations não mudaram, e
`prisma db push`/smoke não foram executados (sem API/PostgreSQL local rodando).

Impacto de deploy: rebuild das imagens (`docker compose up -d --build`), pois
`npm ci`/`postinstall` regeneram o client e as dependências mudaram. Em deploy
nativo no Render, garantir Node 22.12+ e scripts de instalação habilitados para
o `postinstall` (`prisma generate` não precisa de banco disponível).

## Ajustes aplicados localmente (sem painel)

- **F-08 — docker-compose.yml:** a publicação do PostgreSQL agora é
  `127.0.0.1:5433:5432` (loopback apenas) e `POSTGRES_PASSWORD` usa
  `${POSTGRES_PASSWORD:?...}` — o compose falha se a variável não estiver
  definida, sem fallback fraco. Já em vigor em novos `docker compose up`.
- **F-11 — Caddyfile/nginx.conf:** a borda (Caddy) aplica CSP para o frontend,
  HSTS, `X-Content-Type-Options`, `X-Frame-Options` e `Referrer-Policy` com
  `?` (defaults) para não sobrescrever os headers do helmet na API; o nginx
  aplica `X-Content-Type-Options`/`X-Frame-Options`/`Referrer-Policy` apenas no
  frontend estático e não duplica os da API. `Server` não é divulgado no Caddy.
- **F-15 — TRUST_PROXY:** schema agora valida `0..5` (rejeita valores altos,
  que confiariam em toda a cadeia e permitiriam forjar IP). Documentado em
  `.env.example` (raiz e backend) com o significado de cada valor.

## Pendências de painel/deploy

- **F-08 (VPS já provisionada):** para VPS já em execução com a publicação
  antiga (`5433:5432` pública), aplicar `docker compose up -d` com o novo
  arquivo **e conferir o firewall/security list da VM** (fechar 5433 externo se
  ainda aberto). Verificar com `ss -tlnp | grep 5433` que ouve só em 127.0.0.1.
- **F-11 (Render):** se o frontend for servido pelo Render/Vercel (não pelo
  Docker/Caddy), os headers de segurança precisam ser configurados no painel do
  provedor — este repo não altera `render.yaml`/`vercel.json` (restrição de
  deploy). Headers esperados: CSP igual à do Caddyfile, HSTS
  `max-age=31536000; includeSubDomains`, `X-Content-Type-Options: nosniff`,
  `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`.
- **Sessão legada (F-01):** cookies no formato antigo (`userId` sem `iat/exp`)
  são aceitos e reemitidos no formato novo somente até
  **2027-01-28T00:00:00Z** (constante fixa em `apps/backend/src/lib/session.ts`,
  com TODO de remoção documentado no próprio arquivo). Após essa data, remover
  o aceite do formato legado do código (passos listados no TODO).
- **Proxy reverso (F-15):** `TRUST_PROXY` default `1`; ajuste no painel/ambiente
  se a cadeia de proxies mudar (ex.: `0` quando a API for exposta direto, `2`
  para CDN + nginx). Valores altos são rejeitados pelo schema (máx. 5).
- **Node 22.12+ (F-16):** se backend/frontend rodarem nativos no Render/Vercel
  (sem Docker), selecionar Node 22.12+ no painel e conferir que o build executa
  o `postinstall` (`prisma generate`). O Docker já usa `node:22-alpine`.
- **Rate limiting (F-06):** limites ativos em todos os ambientes (sem bypass de
  teste): 1000 requisições/15 min por usuário autenticado ou IP anônimo na API e
  60/15 min por IP no fluxo OAuth (`/api/auth/google*`).
