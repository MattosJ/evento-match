# Segurança — achados residuais e pendências

Documento da Fase 3 da auditoria de segurança, atualizado com os ajustes locais
de `docker-compose.yml`, `Caddyfile`, `nginx.conf` e docs aplicados na fase de
fechamento. Registra dependências com vulnerabilidades conhecidas que **não são
alcançáveis pelo runtime HTTP** e as pendências que dependem de painel/deploy ou
de upgrades fora do escopo.

## F-16 — Dependências não alcançáveis pelo runtime HTTP

`npm audit` (2026-12-28) aponta 6 vulnerabilidades: **4 high e 2 moderate**.
Nenhuma foi corrigida com `npm audit fix --force` nem com upgrade major nesta
fase.

| Pacote | Severidade | Cadeia | Por que não é alcançável no runtime HTTP |
| --- | --- | --- | --- |
| `prisma` (dev/CLI) | high | `prisma` → `@prisma/config` → `deepmerge-ts` (stack exhaustion ao mesclar grafos recursivos) e `effect` (ReDoS em `Schema.TemplateLiteral`) | O servidor em produção executa `tsx src/index.ts` e usa apenas `@prisma/client`. O pacote `prisma` é CLI/desenvolvimento e não é carregado nas rotas HTTP. |
| `gaxios` | moderate | `gaxios` → `uuid` (falta de verificação de limites de `buffer` em `v3`/`v5`/`v6` quando `buf` é fornecido) | `gaxios` é usado pelo `google-auth-library` no fluxo OAuth/verificação de tokens. O app não passa `buf` controlado pelo atacante para `uuid` v3/v5/v6. |

Ações pendentes — janela de upgrade dedicada (F-16, fora do escopo atual):

- Atualizar `prisma`/`@prisma/client` e `google-auth-library` em uma janela
  dedicada, validando schema, migrations e fluxo OAuth antes do deploy.
  Nenhum upgrade major foi feito neste commit.
- Repetir `npm audit` após os upgrades e registrar o resultado aqui.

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
- **Rate limiting (F-06):** limites ativos em todos os ambientes (sem bypass de
  teste): 1000 requisições/15 min por usuário autenticado ou IP anônimo na API e
  60/15 min por IP no fluxo OAuth (`/api/auth/google*`).
