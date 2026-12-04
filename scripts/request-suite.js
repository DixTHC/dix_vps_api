'use strict';

// ============================================
// ECMS6 API - SUÍTE DE REQUISIÇÕES COM LOG
// ============================================
//
// Uso:
//   npm run requests
//   node scripts/request-suite.js
//   node scripts/request-suite.js http://localhost:3001
//   API_BASE_URL=http://localhost:3001 node scripts/request-suite.js
//
// Saída: console + logs/api-requests.log (append por execução)
// Tokens e senhas são mascarados no log.

require('dotenv').config({ quiet: true });

const fs = require('node:fs');
const path = require('node:path');

const BASE_URL = (
    process.env.API_BASE_URL ||
    process.argv[2] ||
    'http://localhost:3000'
).replace(/\/+$/, '');

const LOG_DIR = path.resolve(__dirname, '..', 'logs');
const LOG_FILE = path.join(LOG_DIR, 'api-requests.log');

const SENSITIVE_KEYS = new Set([
    'accessToken',
    'refreshToken',
    'password',
    'token'
]);

fs.mkdirSync(LOG_DIR, { recursive: true });

// ============================================
// LOG
// ============================================

function log(line = '') {
    process.stdout.write(`${line}\n`);
    fs.appendFileSync(LOG_FILE, `${line}\n`, 'utf8');
}

function mask(value) {
    if (typeof value !== 'string' || value.length < 20) {
        return value;
    }

    return `${value.slice(0, 10)}...${value.slice(-6)}`;
}

function serialize(data) {
    if (data === undefined) {
        return '';
    }

    const json = JSON.stringify(data, (key, value) => (
        SENSITIVE_KEYS.has(key) && typeof value === 'string'
            ? mask(value)
            : value
    ));

    if (!json) {
        return '';
    }

    return json.length > 1200 ? `${json.slice(0, 1200)}…` : json;
}

// ============================================
// HTTP
// ============================================

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function elapsed(started) {
    return Number(process.hrtime.bigint() - started) / 1e6;
}

async function api(method, route, { token, body } = {}) {
    const headers = {};

    if (body !== undefined) {
        headers['Content-Type'] = 'application/json';
    }

    if (token) {
        headers.Authorization = `Bearer ${token}`;
    }

    const started = process.hrtime.bigint();

    let response;
    let text;

    try {
        response = await fetch(`${BASE_URL}${route}`, {
            method,
            headers,
            body: body !== undefined ? JSON.stringify(body) : undefined
        });

        text = await response.text();

    } catch (error) {
        const ms = elapsed(started);
        log(`  -> NETWORK ERROR (${ms.toFixed(0)}ms) ${error.message}`);

        return { status: 0, data: null, text: '', ms };
    }

    const ms = elapsed(started);

    let data = null;

    try {
        data = JSON.parse(text);
    } catch {
        data = text;
    }

    return { status: response.status, data, text, ms };
}

function logResponse(result) {
    log(`  -> HTTP ${result.status} (${result.ms.toFixed(0)}ms) ${serialize(result.data)}`);
}

// ============================================
// CONTADORES
// ============================================

let passed = 0;
let failed = 0;

let pool = null;

function assert(label, condition, detail) {
    if (condition) {
        passed += 1;
        log(`  PASS ${label}`);
    } else {
        failed += 1;
        log(`  FAIL ${label}${detail !== undefined ? ` | ${serialize(detail)}` : ''}`);
    }
}

// ============================================
// EXECUÇÃO
// ============================================

async function waitForServer() {
    for (let attempt = 1; attempt <= 30; attempt += 1) {
        try {
            const response = await fetch(`${BASE_URL}/health`);

            if (response.ok) {
                return true;
            }
        } catch {
            // ainda subindo
        }

        await sleep(500);
    }

    return false;
}

async function main() {
    log('');
    log('========================================');
    log('   ECMS6 API - REQUEST SUITE');
    log('========================================');
    log(`Início: ${new Date().toISOString()}`);
    log(`Base URL: ${BASE_URL}`);
    log(`Log: ${LOG_FILE}`);
    log('========================================');

    if (!(await waitForServer())) {
        log(`[FATAL] API não respondeu em ${BASE_URL}/health`);
        process.exitCode = 1;
        return;
    }

    const suffix = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const username = `log${suffix}`;
    const email = `${username}@example.com`;
    const password = 'SenhaForte#2026';

    let userId = null;

    try {
        // ------------------------------------
        // 1. HEALTH PÚBLICO
        // ------------------------------------
        log('\n[1] GET /health');
        const health = await api('GET', '/health');
        logResponse(health);
        assert('status 200', health.status === 200);
        assert('service.name = ECMS6', health.data?.service?.name === 'ECMS6');

        // ------------------------------------
        // 2. HEALTH PRIVADO SEM TOKEN
        // ------------------------------------
        log('\n[2] GET /v1/api/helath (sem token)');
        const privateHealth = await api('GET', '/v1/api/helath');
        logResponse(privateHealth);
        assert('status 401', privateHealth.status === 401);
        assert('code UNAUTHORIZED', privateHealth.data?.error?.code === 'UNAUTHORIZED');

        // ------------------------------------
        // 3. REGISTRO
        // ------------------------------------
        log('\n[3] POST /v1/auth/register');
        const register = await api('POST', '/v1/auth/register', {
            body: {
                username,
                email,
                password,
                displayName: 'Log User',
                role: 'admin' // deve ser ignorado
            }
        });
        logResponse(register);
        assert('status 201', register.status === 201);
        assert('role forçado para user', register.data?.user?.role === 'user');
        assert('sem password_hash', register.data?.user && !('password_hash' in register.data.user));

        userId = register.data?.user?.id || null;

        // ------------------------------------
        // 4. REGISTRO DUPLICADO
        // ------------------------------------
        log('\n[4] POST /v1/auth/register (duplicado)');
        const duplicate = await api('POST', '/v1/auth/register', {
            body: { username, email, password }
        });
        logResponse(duplicate);
        assert('status 409', duplicate.status === 409);
        assert('code USER_ALREADY_EXISTS', duplicate.data?.error?.code === 'USER_ALREADY_EXISTS');

        // ------------------------------------
        // 5. LOGIN COM SENHA ERRADA
        // ------------------------------------
        log('\n[5] POST /v1/auth/login (senha errada)');
        const wrongLogin = await api('POST', '/v1/auth/login', {
            body: { identifier: username, password: 'senha-incorreta' }
        });
        logResponse(wrongLogin);
        assert('status 401', wrongLogin.status === 401);
        assert('code INVALID_CREDENTIALS', wrongLogin.data?.error?.code === 'INVALID_CREDENTIALS');

        // ------------------------------------
        // 6. LOGIN CORRETO
        // ------------------------------------
        log('\n[6] POST /v1/auth/login (correto)');
        const login = await api('POST', '/v1/auth/login', {
            body: { identifier: email, password }
        });
        logResponse(login);
        assert('status 200', login.status === 200);
        assert('accessToken presente', typeof login.data?.accessToken === 'string');

        const accessToken = login.data?.accessToken;
        const refreshToken = login.data?.refreshToken;

        // ------------------------------------
        // 7. ME COM ACCESS TOKEN
        // ------------------------------------
        log('\n[7] GET /v1/auth/me (Bearer)');
        const me = await api('GET', '/v1/auth/me', { token: accessToken });
        logResponse(me);
        assert('status 200', me.status === 200);
        assert('username confere', me.data?.user?.username === username);

        // ------------------------------------
        // 8. REFRESH / ROTAÇÃO
        // ------------------------------------
        log('\n[8] POST /v1/auth/refresh');
        const refresh = await api('POST', '/v1/auth/refresh', {
            body: { refreshToken }
        });
        logResponse(refresh);
        assert('status 200', refresh.status === 200);
        assert('novo refresh token', refresh.data?.refreshToken && refresh.data.refreshToken !== refreshToken);

        const refreshedAccess = refresh.data?.accessToken;

        // ------------------------------------
        // 9. REUSO DO REFRESH ANTIGO
        // ------------------------------------
        log('\n[9] POST /v1/auth/refresh (token antigo / reuso)');
        const reuse = await api('POST', '/v1/auth/refresh', {
            body: { refreshToken }
        });
        logResponse(reuse);
        assert('status 401', reuse.status === 401);
        assert('code REFRESH_TOKEN_REUSED', reuse.data?.error?.code === 'REFRESH_TOKEN_REUSED');

        // ------------------------------------
        // 10. ME COM ACCESS RENOVADO
        // ------------------------------------
        log('\n[10] GET /v1/auth/me (access renovado)');
        const meRefreshed = await api('GET', '/v1/auth/me', { token: refreshedAccess });
        logResponse(meRefreshed);
        assert('status 200 (ou 401 se sessão revogada)', meRefreshed.status === 200 || meRefreshed.status === 401);

        // ------------------------------------
        // 11. NOVO LOGIN + LOGOUT
        // ------------------------------------
        log('\n[11] POST /v1/auth/login + /logout');
        const login2 = await api('POST', '/v1/auth/login', {
            body: { identifier: username, password }
        });
        logResponse(login2);
        assert('login 200', login2.status === 200);

        const logout = await api('POST', '/v1/auth/logout', {
            body: { refreshToken: login2.data?.refreshToken }
        });
        logResponse(logout);
        assert('logout 200', logout.status === 200);

        // ------------------------------------
        // 12. REFRESH APÓS LOGOUT
        // ------------------------------------
        log('\n[12] POST /v1/auth/refresh (após logout)');
        const afterLogout = await api('POST', '/v1/auth/refresh', {
            body: { refreshToken: login2.data?.refreshToken }
        });
        logResponse(afterLogout);
        assert('status 401', afterLogout.status === 401);

        // ------------------------------------
        // 13. SISTEMA SEM TOKEN
        // ------------------------------------
        log('\n[13] GET /v1/system (sem token)');
        const systemNoAuth = await api('GET', '/v1/system');
        logResponse(systemNoAuth);
        assert('status 401', systemNoAuth.status === 401);

        // ------------------------------------
        // 14. VISÃO GERAL DO SISTEMA
        // ------------------------------------
        log('\n[14] GET /v1/system');
        const overview = await api('GET', '/v1/system', { token: accessToken });
        logResponse(overview);
        assert('status 200', overview.status === 200);
        assert('cpu presente', Boolean(overview.data?.cpu));
        assert('memory presente', Boolean(overview.data?.memory));
        assert('disks é array', Array.isArray(overview.data?.disks));

        // ------------------------------------
        // 15. CPU
        // ------------------------------------
        log('\n[15] GET /v1/system/cpu?sample=100');
        const systemCpu = await api('GET', '/v1/system/cpu?sample=100', { token: accessToken });
        logResponse(systemCpu);
        assert('status 200', systemCpu.status === 200);
        assert('usagePercent numérico', typeof systemCpu.data?.cpu?.usagePercent === 'number');
        assert('cores > 0', systemCpu.data?.cpu?.cores > 0);

        // ------------------------------------
        // 16. MEMÓRIA
        // ------------------------------------
        log('\n[16] GET /v1/system/memory');
        const systemMemory = await api('GET', '/v1/system/memory', { token: accessToken });
        logResponse(systemMemory);
        assert('status 200', systemMemory.status === 200);
        assert('totalBytes > 0', systemMemory.data?.memory?.totalBytes > 0);

        // ------------------------------------
        // 17. DISCO
        // ------------------------------------
        log('\n[17] GET /v1/system/disk');
        const systemDisk = await api('GET', '/v1/system/disk', { token: accessToken });
        logResponse(systemDisk);
        assert('status 200', systemDisk.status === 200);
        assert('disks é array', Array.isArray(systemDisk.data?.disks));

        // ------------------------------------
        // 18. PORTAS
        // ------------------------------------
        log('\n[18] GET /v1/system/ports');
        const systemPorts = await api('GET', '/v1/system/ports', { token: accessToken });
        logResponse(systemPorts);
        assert('status 200', systemPorts.status === 200);
        assert('ports é array', Array.isArray(systemPorts.data?.ports));

        // ------------------------------------
        // 19. REDE
        // ------------------------------------
        log('\n[19] GET /v1/system/network');
        const systemNetwork = await api('GET', '/v1/system/network', { token: accessToken });
        logResponse(systemNetwork);
        assert('status 200', systemNetwork.status === 200);
        assert('interfaces é array', Array.isArray(systemNetwork.data?.network?.interfaces));

        // ------------------------------------
        // 20. PROCESSOS
        // ------------------------------------
        log('\n[20] GET /v1/system/processes?limit=5');
        const systemProcesses = await api('GET', '/v1/system/processes?limit=5', { token: accessToken });
        logResponse(systemProcesses);
        assert('status 200', systemProcesses.status === 200);
        assert('processes é array', Array.isArray(systemProcesses.data?.processes));

        // ------------------------------------
        // 21. AWS METADATA
        // ------------------------------------
        log('\n[21] GET /v1/system/aws');
        const systemAws = await api('GET', '/v1/system/aws', { token: accessToken });
        logResponse(systemAws);
        assert('status 200', systemAws.status === 200);
        assert('aws.available booleano', typeof systemAws.data?.aws?.available === 'boolean');

    } finally {
        // ------------------------------------
        // LIMPEZA DO USUÁRIO DE TESTE
        // ------------------------------------
        log('\n[CLEANUP] Removendo usuário de teste...');

        try {
            ({ pool } = require('../config/database'));

            await pool.query(
                'DELETE FROM auth.login_events WHERE identifier = $1 OR identifier = $2',
                [username, email]
            );

            if (userId) {
                const removed = await pool.query(
                    'DELETE FROM auth.users WHERE id = $1',
                    [userId]
                );
                log(`  usuário removido: ${removed.rowCount}`);
            }

            log('  login_events do teste removidos');
        } catch (error) {
            log(`  AVISO cleanup falhou: ${error.message}`);
        }
    }

    log('\n========================================');
    log(`RESULTADO: ${passed} PASS, ${failed} FAIL`);
    log(`Fim: ${new Date().toISOString()}`);
    log('========================================');

    process.exitCode = failed === 0 ? 0 : 1;
}

main()
    .catch((error) => {
        log(`[FATAL] ${error.stack || error.message}`);
        process.exitCode = 1;
    })
    .finally(async () => {
        if (pool) {
            await pool.end().catch(() => {});
        }
    });