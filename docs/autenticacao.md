# Autenticação

## Modelo de tokens

| Token | Formato | Validade | Armazenamento |
|---|---|---|---|
| **Access** | JWT HS256 | `JWT_ACCESS_EXPIRES` (padrão `15m`) | Cliente (memória) |
| **Refresh** | Opaco, 32 bytes → 64 hex | `JWT_REFRESH_EXPIRES_DAYS` (padrão 7 dias) | Banco: apenas SHA-256 (`CHAR(64)`) |

**Payload do access token**
```json
{
  "sub": "<uuid do usuário>",
  "username": "samuel",
  "role": "user",
  "typ": "access",
  "iss": "ECMS6",
  "aud": "ECMS6-API",
  "iat": 1796349000,
  "exp": 1796349900
}
```

- Algoritmo: **HS256** (fixo).
- Issuer: `JWT_ISSUER` (padrão `ECMS6`).
- Audience: `JWT_AUDIENCE` (padrão `ECMS6-API`).
- O middleware rejeita tokens sem `typ: "access"`.

## Fluxo

```
register ──> usuário criado (role = user)
login ─────> accessToken + refreshToken
   │
   ├─ rotas protegidas: Authorization: Bearer <accessToken>
   │
refresh ───> revoga o refresh antigo, emite novo par (rotação)
   │         (reutilizar um refresh revogado revoga TODAS as sessões)
   │
logout ────> revoga o refresh informado
```

## Regras de segurança implementadas

- Senhas com **bcrypt** (`BCRYPT_ROUNDS`, padrão 12); hash nunca retorna na API.
- Refresh token **nunca** é gravado em claro (apenas SHA-256).
- **Rotação** atômica de refresh token em transação.
- **Detecção de reuso**: token revogado reapresentado → revoga todas as sessões ativas.
- **Lockout**: após `MAX_FAILED_ATTEMPTS` (5) falhas, conta fica `locked` por `LOCK_MINUTES` (15).
- `role` **não** pode ser escolhido no cadastro (sempre `user`).
- `status` deve ser `active` para login/refresh/`me`.
- Consultas parametrizadas; schema validado antes de interpolar identificadores.

## Endpoints

### POST `/v1/auth/register`
Cadastra usuário.

```json
{
  "username": "samuel",
  "email": "samuel@exemplo.com",
  "password": "SenhaForte#2026",
  "displayName": "Samuel"
}
```
- `username`: 3–80, `[a-zA-Z0-9._-]`
- `password`: 8–72 bytes
- `displayName`: opcional, até 150
- `role` no corpo é **ignorado**

**201**
```json
{
  "success": true,
  "user": {
    "id": "uuid",
    "username": "samuel",
    "email": "samuel@exemplo.com",
    "displayName": "Samuel",
    "role": "user",
    "status": "active",
    "emailVerified": false,
    "lastLoginAt": null,
    "createdAt": "2026-12-04T02:00:00.000Z",
    "updatedAt": "2026-12-04T02:00:00.000Z"
  }
}
```

### POST `/v1/auth/login`
```json
{ "identifier": "samuel", "password": "SenhaForte#2026" }
```
`identifier` aceita username **ou** e-mail.

**200**
```json
{
  "success": true,
  "tokenType": "Bearer",
  "accessToken": "<JWT>",
  "accessTokenExpiresIn": "15m",
  "refreshToken": "<64 hex>",
  "refreshTokenExpiresAt": "2026-12-11T02:00:00.000Z",
  "user": { "id": "uuid", "username": "samuel", "role": "user", "status": "active" }
}
```

### POST `/v1/auth/refresh`
```json
{ "refreshToken": "<64 hex>" }
```
**200** — mesmo formato do login, com **novo** refresh token.

### POST `/v1/auth/logout`
```json
{ "refreshToken": "<64 hex>" }
```
**200**
```json
{ "success": true, "message": "Sessão encerrada." }
```

### GET `/v1/auth/me`
```http
Authorization: Bearer <accessToken>
```
**200**
```json
{ "success": true, "user": { "id": "uuid", "username": "samuel", "role": "user", "status": "active" } }
```

## Códigos de erro (auth)

| HTTP | Código | Quando |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Campos inválidos (`details` com `field`/`message`) |
| 401 | `INVALID_CREDENTIALS` | Usuário/senha inválidos |
| 401 | `INVALID_REFRESH_TOKEN` | Refresh inexistente |
| 401 | `REFRESH_TOKEN_REUSED` | Refresh já revogado/utilizado |
| 401 | `REFRESH_TOKEN_EXPIRED` | Refresh expirado |
| 401 | `UNAUTHORIZED` | Sem token / usuário inexistente ou inativo |
| 401 | `INVALID_TOKEN` | Access token inválido ou expirado |
| 403 | `ACCOUNT_DISABLED` | Conta `suspended`/`inactive` |
| 403 | `FORBIDDEN` | Papel insuficiente (`requireRole`) |
| 409 | `USER_ALREADY_EXISTS` | Username ou e-mail já cadastrado |
| 423 | `ACCOUNT_LOCKED` | Lockout ativo ou recém-bloqueado |
| 500 | `INTERNAL_SERVER_ERROR` | Falha interna |

## Exemplo (PowerShell)

```powershell
$login = Invoke-RestMethod http://localhost:3000/v1/auth/login `
  -Method Post -ContentType 'application/json' `
  -Body (@{ identifier='samuel'; password='SenhaForte#2026' } | ConvertTo-Json)

Invoke-RestMethod http://localhost:3000/v1/auth/me `
  -Headers @{ Authorization = "Bearer $($login.accessToken)" }
```