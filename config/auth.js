'use strict';

// ============================================
// ECMS6 AUTHENTICATION CONFIGURATION
// ============================================

const refreshExpiresDays = Number(
    process.env.JWT_REFRESH_EXPIRES_DAYS || 7
);

if (!Number.isInteger(refreshExpiresDays) || refreshExpiresDays < 1) {
    throw new Error('[ECMS6] JWT_REFRESH_EXPIRES_DAYS inválido.');
}

const bcryptRounds = Number(process.env.BCRYPT_ROUNDS || 12);
const maxFailedAttempts = Number(process.env.MAX_FAILED_ATTEMPTS || 5);
const lockMinutes = Number(process.env.LOCK_MINUTES || 15);

const config = Object.freeze({
    SECRET: process.env.JWT_SECRET,
    ISSUER: process.env.JWT_ISSUER || 'ECMS6',
    AUDIENCE: process.env.JWT_AUDIENCE || 'ECMS6-API',
    ALGORITHM: 'HS256',

    // Access token de curta duração.
    ACCESS_EXPIRES: process.env.JWT_ACCESS_EXPIRES || '15m',

    // Refresh token opaco (não-JWT) com validade longa e revogável.
    REFRESH_EXPIRES_DAYS: refreshExpiresDays,
    REFRESH_EXPIRES_MS: refreshExpiresDays * 24 * 60 * 60 * 1000,

    // Política de senha / bloqueio.
    BCRYPT_ROUNDS: Number.isInteger(bcryptRounds) && bcryptRounds >= 4
        ? bcryptRounds
        : 12,

    MAX_FAILED_ATTEMPTS: Number.isInteger(maxFailedAttempts) && maxFailedAttempts > 0
        ? maxFailedAttempts
        : 5,

    LOCK_MINUTES: Number.isInteger(lockMinutes) && lockMinutes > 0
        ? lockMinutes
        : 15
});

if (typeof config.SECRET !== 'string' || config.SECRET.length < 32) {
    throw new Error(
        '[ECMS6] JWT_SECRET ausente ou com menos de 32 caracteres.'
    );
}

module.exports = config;
