# Arquitetura

## Estrutura

```
ECMS6/
├── index.js                     # valida banco e inicia o HTTP server
├── server.js                    # monta Express, CORS, rotas e erros
├── .env / .env.example          # configuração
├── ca-certificate.crt           # CA do PostgreSQL gerenciado (Vultr)
├── config/
│   ├── database.js              # Pool pg, SSL/CA, schema, healthcheck
│   └── auth.js                  # config JWT, sessão e política de login
├── middleware/
│   └── auth.middleware.js       # authenticate + requireRole
├── controllers/
│   ├── api_controllers.js       # /health e /v1/api/helath
│   ├── auth_controllers.js      # register/login/refresh/logout/me
│   └── system_controllers.js    # métricas do host
├── routes/
│   ├── api.routes.js            # rotas de health
│   ├── auth.routes.js           # /v1/auth
│   └── system.routes.js         # /v1/system
├── services/
│   └── system-metrics.js        # coleta Linux/Windows + AWS IMDS
├── scripts/
│   └── request-suite.js         # suíte de requisições + log
├── logs/
│   └── api-requests.log         # histórico (append, tokens mascarados)
└── docs/                        # esta documentação
```

## Responsabilidades

| Módulo | Responsabilidade |
|---|---|
| `config/database.js` | Cria o pool `pg`, valida env, carrega CA e expõe `testDatabaseConnection()` |
| `config/auth.js` | Centraliza segredo/issuer/audience, expirações, bcrypt e lockout |
| `middleware/auth.middleware.js` | Verifica Bearer access token; `requireRole()` para autorização |
| `controllers/auth_controllers.js` | Regras de cadastro, login, rotação/revogação de sessão e `/me` |
| `services/system-metrics.js` | Coleta métricas do host (Linux principal, Windows fallback) |
| `controllers/system_controllers.js` | Valida query params e devolve envelope `success` |
| `routes/*.routes.js` | Definem métodos, caminhos e middlewares |
| `server.js` | Exporta `app` (não abre porta) |
| `index.js` | Testa o banco, abre a porta e trata shutdown |

## Fluxo de uma requisição

```
Cliente
  └─> Express (server.js)
        ├─ CORS + JSON parser (100kb)
        ├─ /health, /v1/api/helath  → api_controllers
        ├─ /v1/auth/*               → auth_controllers → PostgreSQL (schema auth)
        ├─ /v1/system/*             → authenticate → system_controllers → host
        ├─ 404 handler
        └─ error handler (JSON inválido, payload grande, 500)
```

## Persistência (PostgreSQL — schema `auth`)

| Tabela | Uso |
|---|---|
| `auth.users` | Credenciais (bcrypt), papel (`admin/operator/user`), status, lockout |
| `auth.refresh_tokens` | Apenas hash SHA-256 do token, expiração, revogação e rotação |
| `auth.login_events` | Auditoria: sucesso/falha, logout, refresh, bloqueio, revogação |

Regras:
- Tabelas sempre qualificadas (`auth.users`, ...).
- Consultas sempre parametrizadas (`$1`, `$2`, ...).
- `role` nunca é aceito do cliente no cadastro (forçado para `user`).

## Inicialização e encerramento

1. `server.js` carrega `.env` e exporta o `app`.
2. `index.js` chama `testDatabaseConnection()`.
3. Se o banco falhar, o processo encerra com código 1 (sem abrir a porta).
4. Em `SIGINT`/`SIGTERM`, fecha o servidor HTTP e o pool (`pool.end()`).