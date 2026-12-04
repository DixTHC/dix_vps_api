# Configuração e operação

## Variáveis de ambiente

### Aplicação

| Variável | Obrigatória | Padrão | Descrição |
|---|---|---|---|
| `APP_NAME` | não | `ECMS6` | Nome exibido no health |
| `APP_VERSION` | não | `1.0.0` | Versão da API |
| `NODE_ENV` | não | `development` | Ambiente |
| `HOST` | não | `0.0.0.0` | Interface de escuta |
| `PORT` | não | `3000` | Porta HTTP |

### PostgreSQL (`auth`)

| Variável | Obrigatória | Padrão | Descrição |
|---|---|---|---|
| `DB_HOST` | **sim** | — | Host do PostgreSQL |
| `DB_PORT` | **sim** | — | Porta |
| `DB_NAME` | **sim** | — | Banco |
| `DB_USER` | **sim** | — | Usuário de aplicação (`dixavado`) |
| `DB_PASSWORD` | **sim** | — | Senha da role de aplicação |
| `DB_SCHEMA` | não | `auth` | Schema das tabelas |
| `DB_SSL` | não | `true` | Habilita TLS (`false` desliga) |
| `DB_SSL_REJECT_UNAUTHORIZED` | não | `true` | Valida o certificado do servidor |
| `DB_SSL_CA` | não | — | Caminho do CA (ex.: `./ca-certificate.crt`) |

> Use **somente** o usuário de aplicação. Nunca configure `vultradmin` na API.

### JWT / sessão

| Variável | Obrigatória | Padrão | Descrição |
|---|---|---|---|
| `JWT_SECRET` | **sim** (≥32 chars) | — | Segredo HS256 |
| `JWT_ISSUER` | não | `ECMS6` | Issuer |
| `JWT_AUDIENCE` | não | `ECMS6-API` | Audience |
| `JWT_ACCESS_EXPIRES` | não | `15m` | Validade do access token |
| `JWT_REFRESH_EXPIRES_DAYS` | não | `7` | Dias do refresh token |
| `BCRYPT_ROUNDS` | não | `12` | Custo do bcrypt |
| `MAX_FAILED_ATTEMPTS` | não | `5` | Falhas antes do lockout |
| `LOCK_MINUTES` | não | `15` | Duração do lockout |

### Métricas / AWS

| Variável | Obrigatória | Padrão | Descrição |
|---|---|---|---|
| `AWS_IMDS_ENABLED` | não | `true` | Consulta IMDSv2 |
| `AWS_IMDS_TIMEOUT_MS` | não | `800` | Timeout do IMDS |

Gere um segredo forte:
```powershell
node -e "console.log(require('node:crypto').randomBytes(64).toString('hex'))"
```

## Scripts

| Script | Comando | Função |
|---|---|---|
| `start` | `node index.js` | Sobe a API (testa o banco antes) |
| `dev` | `node --watch index.js` | Reinício automático em dev |
| `requests` | `node scripts/request-suite.js` | Executa a suíte e grava log |

A suíte aceita outra base:
```powershell
node scripts/request-suite.js http://localhost:3001
# ou
$env:API_BASE_URL='http://localhost:3001'; npm run requests
```

## Logs

- Arquivo: `logs/api-requests.log`
- Formato: **append** — cada execução adiciona um bloco com início/fim e ISO timestamp.
- Conteúdo: método, rota, status HTTP, tempo (ms), corpo da resposta.
- Segurança: **tokens e senhas são mascarados**.
- `logs/` está no `.gitignore`.

Leitura:
```powershell
Get-Content .\logs\api-requests.log -Tail 60
```

## Operação em background (Windows)

```powershell
# iniciar sem prender o terminal
Start-Process -FilePath node -ArgumentList 'index.js' -WorkingDirectory 'C:\Users\Samuel\api_vps\dev' -WindowStyle Hidden

# descobrir o PID na porta 3000
Get-NetTCPConnection -LocalPort 3000 -State Listen | Select-Object OwningProcess

# encerrar
taskkill /PID <PID> /F
```

## Deploy (VPS Linux/AWS)

1. `.env` com credenciais de aplicação e CA do PostgreSQL.
2. `npm ci --omit=dev` (ou `npm install`).
3. Processo gerenciado (systemd/PM2) com reinício automático.
4. Proxy reverso (Nginx/Caddy) com **HTTPS** na frente da API.
5. Firewall: exponha apenas 80/443; a porta 3000 fica interna.
6. As rotas `/v1/system` leem a própria VPS e, na AWS, usam IMDSv2.

## Segurança recomendada

- Rotacionar a senha da role de aplicação (não reutilizar a do admin).
- Restringir `/v1/system` a `admin`/`operator` com `requireRole(...)`.
- Nunca versionar `.env` (já ignorado).
- Manter `JWT_SECRET` forte e exclusivo por ambiente.