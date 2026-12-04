'use strict';

const crypto = require('node:crypto');
const net = require('node:net');

const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');

const authConfig = require('../config/auth');
const { pool, authSchema } = require('../config/database');

// ============================================
// IDENTIFICADORES DAS TABELAS
// ============================================

// authSchema é validado em config/database.js antes de ser interpolado.
const USERS = `${authSchema}.users`;
const REFRESH_TOKENS = `${authSchema}.refresh_tokens`;
const LOGIN_EVENTS = `${authSchema}.login_events`;

// ============================================
// VALIDAÇÃO
// ============================================

const USERNAME_PATTERN = /^[a-zA-Z0-9._-]{3,80}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const PASSWORD_MIN_LENGTH = 8;
// bcrypt considera no máximo 72 bytes da senha.
const PASSWORD_MAX_LENGTH = 72;

function validateRegistration(body = {}) {
    const errors = [];

    const username = typeof body.username === 'string'
        ? body.username.trim()
        : '';

    const email = typeof body.email === 'string'
        ? body.email.trim().toLowerCase()
        : '';

    const password = typeof body.password === 'string'
        ? body.password
        : '';

    const displayName = typeof body.displayName === 'string'
        && body.displayName.trim()
        ? body.displayName.trim()
        : null;

    if (!USERNAME_PATTERN.test(username)) {
        errors.push({
            field: 'username',
            message: 'Use de 3 a 80 caracteres: letras, números, ponto, hífen ou sublinhado.'
        });
    }

    if (!EMAIL_PATTERN.test(email) || email.length > 255) {
        errors.push({
            field: 'email',
            message: 'E-mail inválido.'
        });
    }

    if (password.length < PASSWORD_MIN_LENGTH) {
        errors.push({
            field: 'password',
            message: `A senha deve ter ao menos ${PASSWORD_MIN_LENGTH} caracteres.`
        });
    } else if (Buffer.byteLength(password, 'utf8') > PASSWORD_MAX_LENGTH) {
        errors.push({
            field: 'password',
            message: `A senha deve ter no máximo ${PASSWORD_MAX_LENGTH} bytes.`
        });
    }

    if (displayName && displayName.length > 150) {
        errors.push({
            field: 'displayName',
            message: 'O nome de exibição deve ter no máximo 150 caracteres.'
        });
    }

    return {
        errors,
        data: {
            username,
            email,
            password,
            displayName
        }
    };
}

// ============================================
// HELPERS
// ============================================

function respondError(res, status, code, message, details) {
    const error = { code, message };

    if (details) {
        error.details = details;
    }

    return res.status(status).json({
        success: false,
        error
    });
}

function hashToken(token) {
    // O banco armazena apenas o hash SHA-256 (CHAR(64)) do refresh token.
    return crypto.createHash('sha256').update(token).digest('hex');
}

function generateRefreshToken() {
    // 32 bytes -> 64 caracteres hexadecimais (compatível com CHAR(64)).
    return crypto.randomBytes(32).toString('hex');
}

function signAccessToken(user) {
    return jwt.sign(
        {
            sub: user.id,
            username: user.username,
            role: user.role,
            typ: 'access'
        },
        authConfig.SECRET,
        {
            algorithm: authConfig.ALGORITHM,
            expiresIn: authConfig.ACCESS_EXPIRES,
            issuer: authConfig.ISSUER,
            audience: authConfig.AUDIENCE
        }
    );
}

function mapUser(row) {
    return {
        id: row.id,
        username: row.username,
        email: row.email,
        displayName: row.display_name ?? null,
        role: row.role,
        status: row.status,
        emailVerified: row.email_verified,
        lastLoginAt: row.last_login_at ?? null,
        createdAt: row.created_at ?? null,
        updatedAt: row.updated_at ?? null
    };
}

function normalizeIpAddress(value) {
    if (!value) {
        return null;
    }

    const ip = String(value).replace(/^::ffff:/, '');

    return net.isIP(ip) ? ip : null;
}

async function recordLoginEvent({
    userId = null,
    identifier = null,
    eventType,
    success = false,
    req = null
}) {
    try {
        await pool.query(
            `INSERT INTO ${LOGIN_EVENTS}
                (user_id, identifier, event_type, success, ip_address, user_agent)
             VALUES ($1, $2, $3, $4, $5, $6)`,
            [
                userId,
                identifier,
                eventType,
                success,
                normalizeIpAddress(req?.ip),
                req?.headers?.['user-agent'] || null
            ]
        );
    } catch (error) {
        // A auditoria nunca deve derrubar o fluxo de autenticação.
        console.error('[AUTH] Failed to record login event:', error.message);
    }
}

function issueSession(user) {
    const refreshToken = generateRefreshToken();
    const expiresAt = new Date(Date.now() + authConfig.REFRESH_EXPIRES_MS);

    return pool.query(
        `INSERT INTO ${REFRESH_TOKENS}
            (id, user_id, token_hash, expires_at)
         VALUES ($1, $2, $3, $4)`,
        [
            crypto.randomUUID(),
            user.id,
            hashToken(refreshToken),
            expiresAt
        ]
    ).then(() => ({
        accessToken: signAccessToken(user),
        refreshToken,
        refreshTokenExpiresAt: expiresAt.toISOString()
    }));
}

// ============================================
// POST /v1/auth/register
// ============================================

async function register(req, res) {
    const { errors, data } = validateRegistration(req.body);

    if (errors.length > 0) {
        return respondError(
            res,
            400,
            'VALIDATION_ERROR',
            'Dados de cadastro inválidos.',
            errors
        );
    }

    // O papel nunca é aceito do cliente: todo cadastro público é 'user'.
    const passwordHash = await bcrypt.hash(
        data.password,
        authConfig.BCRYPT_ROUNDS
    );

    try {
        const result = await pool.query(
            `INSERT INTO ${USERS}
                (id, username, email, password_hash, display_name, role, status)
             VALUES ($1, $2, $3, $4, $5, 'user', 'active')
             RETURNING
                id, username, email, display_name, role, status,
                email_verified, last_login_at, created_at, updated_at`,
            [
                crypto.randomUUID(),
                data.username,
                data.email,
                passwordHash,
                data.displayName
            ]
        );

        return res.status(201).json({
            success: true,
            user: mapUser(result.rows[0])
        });

    } catch (error) {
        if (error.code === '23505') {
            return respondError(
                res,
                409,
                'USER_ALREADY_EXISTS',
                'Usuário ou e-mail já cadastrado.'
            );
        }

        console.error('[AUTH] register error:', error.message);

        return respondError(
            res,
            500,
            'INTERNAL_SERVER_ERROR',
            'Erro interno do servidor.'
        );
    }
}

// ============================================
// POST /v1/auth/login
// ============================================

async function login(req, res) {
    const body = req.body || {};

    const identifier = typeof body.identifier === 'string'
        ? body.identifier.trim()
        : (typeof body.username === 'string'
            ? body.username.trim()
            : (typeof body.email === 'string' ? body.email.trim() : ''));

    const password = typeof body.password === 'string'
        ? body.password
        : '';

    if (!identifier || !password) {
        return respondError(
            res,
            400,
            'VALIDATION_ERROR',
            'Informe o identificador (usuário ou e-mail) e a senha.'
        );
    }

    let user;

    try {
        const result = await pool.query(
            `SELECT
                id, username, email, password_hash, display_name, role,
                status, email_verified, failed_login_attempts, locked_until
             FROM ${USERS}
             WHERE LOWER(username) = LOWER($1) OR LOWER(email) = LOWER($1)
             LIMIT 1`,
            [identifier]
        );

        user = result.rows[0];

    } catch (error) {
        console.error('[AUTH] login lookup error:', error.message);

        return respondError(
            res,
            500,
            'INTERNAL_SERVER_ERROR',
            'Erro interno do servidor.'
        );
    }

    if (!user) {
        await recordLoginEvent({
            identifier,
            eventType: 'login_failed',
            success: false,
            req
        });

        return respondError(
            res,
            401,
            'INVALID_CREDENTIALS',
            'Credenciais inválidas.'
        );
    }

    const lockActive = user.locked_until
        && new Date(user.locked_until) > new Date();

    if (lockActive) {
        await recordLoginEvent({
            userId: user.id,
            identifier,
            eventType: 'login_failed',
            success: false,
            req
        });

        return respondError(
            res,
            423,
            'ACCOUNT_LOCKED',
            'Conta temporariamente bloqueada. Tente novamente mais tarde.'
        );
    }

    if (user.status === 'suspended' || user.status === 'inactive') {
        await recordLoginEvent({
            userId: user.id,
            identifier,
            eventType: 'login_failed',
            success: false,
            req
        });

        return respondError(
            res,
            403,
            'ACCOUNT_DISABLED',
            'Conta indisponível.'
        );
    }

    const passwordMatches = await bcrypt.compare(password, user.password_hash);

    if (!passwordMatches) {
        const attempts = user.failed_login_attempts + 1;
        const shouldLock = attempts >= authConfig.MAX_FAILED_ATTEMPTS;

        try {
            await pool.query(
                `UPDATE ${USERS}
                 SET failed_login_attempts = $2::int,
                     locked_until = CASE
                        WHEN $3::boolean
                        THEN NOW() + make_interval(mins => $4::int)
                        ELSE locked_until
                     END,
                     status = CASE
                        WHEN $3::boolean THEN 'locked'
                        ELSE status
                     END
                 WHERE id = $1`,
                [
                    user.id,
                    attempts,
                    shouldLock,
                    authConfig.LOCK_MINUTES
                ]
            );
        } catch (error) {
            console.error('[AUTH] login counter error:', error.message);
        }

        await recordLoginEvent({
            userId: user.id,
            identifier,
            eventType: shouldLock ? 'account_locked' : 'login_failed',
            success: false,
            req
        });

        if (shouldLock) {
            return respondError(
                res,
                423,
                'ACCOUNT_LOCKED',
                'Conta bloqueada por excesso de tentativas de login.'
            );
        }

        return respondError(
            res,
            401,
            'INVALID_CREDENTIALS',
            'Credenciais inválidas.'
        );
    }

    // Autenticação válida: zera contadores e, se o bloqueio expirou,
    // devolve a conta ao estado ativo.
    try {
        await pool.query(
            `UPDATE ${USERS}
             SET failed_login_attempts = 0,
                 locked_until = NULL,
                 status = CASE
                    WHEN status = 'locked' THEN 'active'
                    ELSE status
                 END,
                 last_login_at = NOW()
             WHERE id = $1`,
            [user.id]
        );
    } catch (error) {
        console.error('[AUTH] login reset error:', error.message);
    }

    const session = await issueSession(user);

    await recordLoginEvent({
        userId: user.id,
        identifier,
        eventType: 'login_success',
        success: true,
        req
    });

    return res.status(200).json({
        success: true,
        tokenType: 'Bearer',
        accessToken: session.accessToken,
        accessTokenExpiresIn: authConfig.ACCESS_EXPIRES,
        refreshToken: session.refreshToken,
        refreshTokenExpiresAt: session.refreshTokenExpiresAt,
        user: mapUser(user)
    });
}

// ============================================
// POST /v1/auth/refresh
// ============================================

async function refresh(req, res) {
    const token = typeof req.body?.refreshToken === 'string'
        ? req.body.refreshToken.trim()
        : '';

    if (!token) {
        return respondError(
            res,
            400,
            'VALIDATION_ERROR',
            'Refresh token ausente.'
        );
    }

    let record;

    try {
        const result = await pool.query(
            `SELECT
                rt.id, rt.user_id, rt.expires_at, rt.revoked_at,
                u.username, u.email, u.display_name, u.role, u.status,
                u.email_verified
             FROM ${REFRESH_TOKENS} rt
             JOIN ${USERS} u ON u.id = rt.user_id
             WHERE rt.token_hash = $1
             LIMIT 1`,
            [hashToken(token)]
        );

        record = result.rows[0];

    } catch (error) {
        console.error('[AUTH] refresh lookup error:', error.message);

        return respondError(
            res,
            500,
            'INTERNAL_SERVER_ERROR',
            'Erro interno do servidor.'
        );
    }

    if (!record) {
        return respondError(
            res,
            401,
            'INVALID_REFRESH_TOKEN',
            'Refresh token inválido.'
        );
    }

    // Detecção de reuso: um token já revogado sendo reapresentado indica
    // possível vazamento. Revoga todas as sessões ativas do usuário.
    if (record.revoked_at) {
        try {
            await pool.query(
                `UPDATE ${REFRESH_TOKENS}
                 SET revoked_at = NOW()
                 WHERE user_id = $1 AND revoked_at IS NULL`,
                [record.user_id]
            );
        } catch (error) {
            console.error('[AUTH] refresh reuse cleanup error:', error.message);
        }

        await recordLoginEvent({
            userId: record.user_id,
            eventType: 'token_revoked',
            success: false,
            req
        });

        return respondError(
            res,
            401,
            'REFRESH_TOKEN_REUSED',
            'Refresh token já utilizado. Faça login novamente.'
        );
    }

    if (new Date(record.expires_at) <= new Date()) {
        await recordLoginEvent({
            userId: record.user_id,
            eventType: 'token_revoked',
            success: false,
            req
        });

        return respondError(
            res,
            401,
            'REFRESH_TOKEN_EXPIRED',
            'Refresh token expirado.'
        );
    }

    if (record.status !== 'active') {
        return respondError(
            res,
            403,
            'ACCOUNT_DISABLED',
            'Conta indisponível.'
        );
    }

    const newToken = generateRefreshToken();
    const newTokenId = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + authConfig.REFRESH_EXPIRES_MS);

    const client = await pool.connect();

    try {
        await client.query('BEGIN');

        // A nova linha precisa existir antes de ser referenciada por replaced_by.
        await client.query(
            `INSERT INTO ${REFRESH_TOKENS}
                (id, user_id, token_hash, expires_at)
             VALUES ($1, $2, $3, $4)`,
            [newTokenId, record.user_id, hashToken(newToken), expiresAt]
        );

        // Rotação atômica: só revoga o token antigo se ele ainda estiver ativo.
        await client.query(
            `UPDATE ${REFRESH_TOKENS}
             SET revoked_at = NOW(), replaced_by = $2
             WHERE id = $1 AND revoked_at IS NULL`,
            [record.id, newTokenId]
        );

        await client.query('COMMIT');

    } catch (error) {
        await client.query('ROLLBACK').catch(() => {});

        console.error('[AUTH] refresh rotation error:', error.message);

        return respondError(
            res,
            500,
            'INTERNAL_SERVER_ERROR',
            'Erro interno do servidor.'
        );

    } finally {
        client.release();
    }

    await recordLoginEvent({
        userId: record.user_id,
        eventType: 'token_refresh',
        success: true,
        req
    });

    return res.status(200).json({
        success: true,
        tokenType: 'Bearer',
        accessToken: signAccessToken({
            id: record.user_id,
            username: record.username,
            role: record.role
        }),
        accessTokenExpiresIn: authConfig.ACCESS_EXPIRES,
        refreshToken: newToken,
        refreshTokenExpiresAt: expiresAt.toISOString(),
        user: mapUser({
            id: record.user_id,
            username: record.username,
            email: record.email,
            display_name: record.display_name,
            role: record.role,
            status: record.status,
            email_verified: record.email_verified
        })
    });
}

// ============================================
// POST /v1/auth/logout
// ============================================

async function logout(req, res) {
    const token = typeof req.body?.refreshToken === 'string'
        ? req.body.refreshToken.trim()
        : '';

    if (!token) {
        return respondError(
            res,
            400,
            'VALIDATION_ERROR',
            'Refresh token ausente.'
        );
    }

    let userId = null;

    try {
        const result = await pool.query(
            `UPDATE ${REFRESH_TOKENS}
             SET revoked_at = NOW()
             WHERE token_hash = $1 AND revoked_at IS NULL
             RETURNING user_id`,
            [hashToken(token)]
        );

        userId = result.rows[0]?.user_id || null;

    } catch (error) {
        console.error('[AUTH] logout error:', error.message);

        return respondError(
            res,
            500,
            'INTERNAL_SERVER_ERROR',
            'Erro interno do servidor.'
        );
    }

    if (userId) {
        await recordLoginEvent({
            userId,
            eventType: 'logout',
            success: true,
            req
        });
    }

    return res.status(200).json({
        success: true,
        message: 'Sessão encerrada.'
    });
}

// ============================================
// GET /v1/auth/me  (rota protegida)
// ============================================

async function me(req, res) {
    try {
        const result = await pool.query(
            `SELECT
                id, username, email, display_name, role, status,
                email_verified, last_login_at, created_at, updated_at
             FROM ${USERS}
             WHERE id = $1
             LIMIT 1`,
            [req.user.id]
        );

        const user = result.rows[0];

        if (!user || user.status !== 'active') {
            return respondError(
                res,
                401,
                'UNAUTHORIZED',
                'Usuário não encontrado ou inativo.'
            );
        }

        return res.status(200).json({
            success: true,
            user: mapUser(user)
        });

    } catch (error) {
        console.error('[AUTH] me error:', error.message);

        return respondError(
            res,
            500,
            'INTERNAL_SERVER_ERROR',
            'Erro interno do servidor.'
        );
    }
}

// ============================================
// EXPORTAÇÃO
// ============================================

module.exports = {
    register,
    login,
    refresh,
    logout,
    me
};
