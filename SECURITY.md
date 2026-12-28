# Segurança — achados residuais e pendências

Documento da Fase 3 da auditoria de segurança. Registra dependências com
vulnerabilidades conhecidas que **não são alcançáveis pelo runtime HTTP** e as
pendências que dependem de painel/deploy ou de upgrades fora do escopo desta
fase.

## F-16 — Dependências não alcançáveis pelo runtime HTTP

`npm audit` (2026-12-28) aponta 6 vulnerabilidades: **4 high e 2 moderate**.
Nenhuma foi corrigida com `npm audit fix --force` nem com upgrade major nesta
fase.

| Pacote | Severidade | Cadeia | Por que não é alcançável no runtime HTTP |
| --- | --- | --- | --- |
| `prisma` (dev/CLI) | high | `prisma` → `@prisma/config` → `deepmerge-ts` (stack exhaustion ao mesclar grafos recursivos) e `effect` (ReDoS em `Schema.TemplateLiteral`) | O servidor em produção executa `tsx src/index.ts` e usa apenas `@prisma/client`. O pacote `prisma` é CLI/desenvolvimento e não é carregado nas rotas HTTP. |
| `gaxios` | moderate | `gaxios` → `uuid` (falta de verificação de limites de `buffer` em `v3`/`v5`/`v6` quando `buf` é fornecido) | `gaxios` é usado pelo `google-auth-library` no fluxo OAuth/verificação de tokens. O app não passa `buf` controlado pelo atacante para `uuid` v3/v5/v6. |

Ações pendentes (fora da Fase 3):

- Atualizar `prisma`/`@prisma/client` e `google-auth-library` em uma janela
  dedicada, validando schema, migrations e fluxo OAuth antes do deploy.
- Repetir `npm audit` após os upgrades e registrar o resultado.

## Pendências de painel/deploy

- **F-08 — PostgreSQL exposto:** o `docker-compose.yml` publica o Postgres na
  porta `5433` e usa senha padrão de fallback `postgres`. O arquivo não foi
  alterado nesta fase (restrição de deploy). Ação no painel/VPS: fechar a porta
  no firewall/security list ou restringir ao localhost e definir
  `POSTGRES_PASSWORD` forte no ambiente.
- **F-11 — headers no frontend:** a API agora usa `helmet` (CSP,
  `X-Content-Type-Options`, `X-Frame-Options`, HSTS etc.), mas os headers de
  segurança do frontend (Vercel/nginx/Caddy) ficam pendentes para configuração
  de painel/deploy.
- **Sessão legada (F-01):** cookies no formato antigo (`userId` sem `iat/exp`)
  são aceitos e reemitidos no formato novo somente até
  **2027-01-28T00:00:00Z** (constante fixa em `apps/backend/src/lib/session.ts`).
  Após essa data, remover o aceite do formato legado do código.
- **Proxy reverso (F-15):** `TRUST_PROXY` é opcional, com default `1` (hops).
  Ajustar no painel caso a cadeia de proxies mude (ex.: `0` para desabilitar).
- **Rate limiting (F-06):** limites ativos em todos os ambientes (sem bypass de
  teste): 1000 requisições/15 min por usuário autenticado ou IP anônimo na API e
  60/15 min por IP no fluxo OAuth (`/api/auth/google*`).
