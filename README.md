# dix_vps_api — ECMS6 API

API em **Node.js/Express** com:

- **Autenticação JWT + PostgreSQL** (schema `auth`): usuários, sessões, refresh tokens e auditoria.
- **Métricas do host**: CPU, RAM, disco, portas, rede, processos e metadados AWS (IMDSv2).
- **Documentação** completa e catálogo JSON para consumo por LLMs.

## Requisitos

- Node.js 20+
- PostgreSQL acessível (ex.: Vultr/AWS) com o schema `auth` criado

## Configuração

```bash
cp .env.example .env
# edite .env com as credenciais da role de aplicação
npm install
```

## Executar

```bash
npm start          # inicia a API (valida o banco antes)
npm run dev        # modo desenvolvimento (--watch)
npm run requests   # suíte de requisições + logs/api-requests.log
```

A API sobe em `http://localhost:3000` (ou `HOST`/`PORT` do `.env`).

## Endpoints

| Método | Rota | Auth |
|---|---|---|
| GET | `/health` | pública |
| GET | `/v1/api/helath` | JWT (`health:read`) |
| POST | `/v1/auth/register` | pública |
| POST | `/v1/auth/login` | pública |
| POST | `/v1/auth/refresh` | refresh token |
| POST | `/v1/auth/logout` | refresh token |
| GET | `/v1/auth/me` | Bearer |
| GET | `/v1/system` | Bearer |
| GET | `/v1/system/cpu` | Bearer |
| GET | `/v1/system/memory` | Bearer |
| GET | `/v1/system/disk` | Bearer |
| GET | `/v1/system/ports` | Bearer |
| GET | `/v1/system/network` | Bearer |
| GET | `/v1/system/processes` | Bearer |
| GET | `/v1/system/aws` | Bearer |

## Documentação

- [`docs/README.md`](./docs/README.md) — índice
- [`docs/rotas.md`](./docs/rotas.md) — referência de rotas
- [`docs/autenticacao.md`](./docs/autenticacao.md) — JWT e refresh tokens
- [`docs/sistema.md`](./docs/sistema.md) — métricas do host
- [`docs/arquitetura.md`](./docs/arquitetura.md) — estrutura
- [`docs/configuracao.md`](./docs/configuracao.md) — ambiente e operação
- [`docs/api-routes.json`](./docs/api-routes.json) — catálogo machine-readable
- [`docs/llms.txt`](./docs/llms.txt) — índice compacto para LLMs

## Segurança

- `.env`, `node_modules/` e `logs/` não são versionados.
- Use **somente** a role de aplicação no banco; nunca credenciais administrativas.
- Defina `JWT_SECRET` forte e exclusivo por ambiente.