# ECMS6 API — Documentação

API em **Node.js/Express** com autenticação **JWT + PostgreSQL (schema `auth`)** e rotas de **métricas do sistema** (CPU, RAM, disco, portas, rede, processos e metadados AWS).

## Índice

| Arquivo | Conteúdo |
|---|---|
| [`arquitetura.md`](./arquitetura.md) | Estrutura de pastas, módulos e fluxo de uma requisição |
| [`autenticacao.md`](./autenticacao.md) | JWT, refresh token, rotação, segurança e erros |
| [`rotas.md`](./rotas.md) | Referência de todos os endpoints e códigos de erro |
| [`sistema.md`](./sistema.md) | Rotas `/v1/system` e campos retornados |
| [`configuracao.md`](./configuracao.md) | Variáveis de ambiente, scripts, execução e operação |
| [`api-routes.json`](./api-routes.json) | Catálogo machine-readable (otimizado para LLMs) |
| [`llms.txt`](./llms.txt) | Índice compacto para ingestão por LLMs |

## Base URL

- Desenvolvimento: `http://localhost:3000`
- Produção: definido por `HOST` + `PORT` (ex.: VPS na AWS)

Todos os corpos são `application/json`.

## Início rápido

```powershell
npm install
npm start          # API na porta 3000
npm run requests   # executa a suíte e grava logs/api-requests.log
```

## Convenções

**Autenticação** (rotas protegidas):
```http
Authorization: Bearer <accessToken>
```

**Sucesso:** objeto JSON com `success: true` e o payload específico da rota.

**Erro:**
```json
{
  "success": false,
  "error": {
    "code": "CODIGO_DO_ERRO",
    "message": "Descrição legível.",
    "details": []
  }
}
```

**Timestamps:** quando presentes, seguem `{ "unix": <ms>, "iso": "<ISO-8601 UTC>" }`.

## Visão geral das rotas

| Método | Rota | Auth | Descrição |
|---|---|---|---|
| GET | `/health` | pública | Health público |
| GET | `/v1/api/helath` | JWT (`health:read`) | Health interno detalhado (rota legada, grafia preservada) |
| POST | `/v1/auth/register` | pública | Cadastro de usuário |
| POST | `/v1/auth/login` | pública | Login e emissão de tokens |
| POST | `/v1/auth/refresh` | refresh token | Renova access token (rotação) |
| POST | `/v1/auth/logout` | refresh token | Revoga refresh token |
| GET | `/v1/auth/me` | Bearer | Usuário autenticado |
| GET | `/v1/system` | Bearer | Visão geral do host |
| GET | `/v1/system/cpu` | Bearer | Uso de CPU |
| GET | `/v1/system/memory` | Bearer | Uso de memória |
| GET | `/v1/system/disk` | Bearer | Uso de disco |
| GET | `/v1/system/ports` | Bearer | Portas em escuta |
| GET | `/v1/system/network` | Bearer | Interfaces e tráfego |
| GET | `/v1/system/processes` | Bearer | Top processos |
| GET | `/v1/system/aws` | Bearer | Metadados EC2 (IMDSv2) |

> Detalhes de contrato, campos e exemplos: [`rotas.md`](./rotas.md) e [`api-routes.json`](./api-routes.json).