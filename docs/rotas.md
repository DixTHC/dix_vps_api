# Rotas

Base: `http://localhost:3000` (dev) — `HOST`/`PORT` em produção.

## Resumo

| # | Método | Rota | Auth | Sucesso |
|---|---|---|---|---|
| 1 | GET | `/health` | pública | 200 |
| 2 | GET | `/v1/api/helath` | JWT (`scope=health:read`) | 200 |
| 3 | POST | `/v1/auth/register` | pública | 201 |
| 4 | POST | `/v1/auth/login` | pública | 200 |
| 5 | POST | `/v1/auth/refresh` | refresh token | 200 |
| 6 | POST | `/v1/auth/logout` | refresh token | 200 |
| 7 | GET | `/v1/auth/me` | Bearer | 200 |
| 8 | GET | `/v1/system` | Bearer | 200 |
| 9 | GET | `/v1/system/cpu` | Bearer | 200 |
| 10 | GET | `/v1/system/memory` | Bearer | 200 |
| 11 | GET | `/v1/system/disk` | Bearer | 200 |
| 12 | GET | `/v1/system/ports` | Bearer | 200 |
| 13 | GET | `/v1/system/network` | Bearer | 200 |
| 14 | GET | `/v1/system/processes` | Bearer | 200 |
| 15 | GET | `/v1/system/aws` | Bearer | 200 |

---

## Health

### GET `/health` (pública)

**200**
```json
{
  "success": true,
  "service": {
    "name": "ECMS6",
    "description": "ECMS6 Health API",
    "version": "1.0.0",
    "status": "online"
  },
  "uptime": { "seconds": 120, "formatted": "0d 0h 2m 0s" },
  "timestamp": { "unix": 1796349000000, "iso": "2026-12-04T02:00:00.000Z", "timezone": "America/Sao_Paulo" }
}
```

### GET `/v1/api/helath` (JWT)

> Rota legada; a grafia `helath` foi preservada de propósito.

Requer access token com **`scope: "health:read"`**, além de issuer/audience/algoritmo válidos. Tokens emitidos por `/v1/auth/login` **não** têm esse scope.

**200** retorna dados detalhados de serviço, servidor, sistema, runtime e autenticação.

**Erros:** `401 UNAUTHORIZED` (sem token), `401 INVALID_TOKEN`, `403 FORBIDDEN` (scope insuficiente).

---

## Autenticação (`/v1/auth`)

Contrato completo, payloads e regras: [`autenticacao.md`](./autenticacao.md).

| Método | Rota | Corpo |
|---|---|---|
| POST | `/v1/auth/register` | `{ username, email, password, displayName? }` |
| POST | `/v1/auth/login` | `{ identifier, password }` |
| POST | `/v1/auth/refresh` | `{ refreshToken }` |
| POST | `/v1/auth/logout` | `{ refreshToken }` |
| GET | `/v1/auth/me` | — (Bearer) |

---

## Sistema (`/v1/system`)

Todas exigem `Authorization: Bearer <accessToken>`.
Os dados refletem o **host onde a API roda** (a VPS, em produção).

Campos detalhados: [`sistema.md`](./sistema.md).

### GET `/v1/system`
Visão agregada: `system`, `cpu`, `memory`, `disks`, `network`, `aws`, `timestamp`.

### GET `/v1/system/cpu?sample=200`
- `sample`: opcional, ms de amostragem.
  - Linux: 50–2000 (padrão 200)
  - Windows: 300–2000 (padrão 750)

### GET `/v1/system/memory`
RAM total/usada/livre/disponível, buffers, cache e swap.

### GET `/v1/system/disk`
Lista de filesystems com total/usado/disponível/percentual.

### GET `/v1/system/ports`
Portas em escuta com protocolo, estado, endereço, porta, PID e processo (quando disponível).

### GET `/v1/system/network`
Interfaces, endereços e (Linux) contadores `rx/tx` por interface.

### GET `/v1/system/processes?limit=10`
- `limit`: 1–50 (padrão 10).
- Linux: ordena por `%CPU`.
- Windows: ordena por memória.

### GET `/v1/system/aws`
Metadados EC2 via **IMDSv2**. Fora da AWS: `{ "available": false, "reason": "unreachable" }`.

---

## Erros globais

| HTTP | Código | Origem |
|---|---|---|
| 400 | `INVALID_JSON` | Corpo JSON malformado |
| 401 | `UNAUTHORIZED` | Token ausente |
| 401 | `INVALID_TOKEN` | Token inválido/expirado |
| 403 | `FORBIDDEN` | Papel/escopo insuficiente |
| 404 | `NOT_FOUND` | Rota inexistente (inclui `path` e `method`) |
| 413 | `PAYLOAD_TOO_LARGE` | Corpo acima de 100kb |
| 500 | `INTERNAL_SERVER_ERROR` | Falha não tratada |
| 500 | `SYSTEM_METRICS_ERROR` | Falha ao coletar métricas do host |

## Exemplo rápido

```powershell
$base = 'http://localhost:3000'

Invoke-RestMethod "$base/health"

$login = Invoke-RestMethod "$base/v1/auth/login" -Method Post -ContentType 'application/json' `
  -Body (@{ identifier='samuel'; password='SenhaForte#2026' } | ConvertTo-Json)

$h = @{ Authorization = "Bearer $($login.accessToken)" }

Invoke-RestMethod "$base/v1/system" -Headers $h
Invoke-RestMethod "$base/v1/system/ports" -Headers $h
```