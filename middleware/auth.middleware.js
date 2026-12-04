'use strict';

const jwt = require('jsonwebtoken');

const authConfig = require('../config/auth');

// ============================================
// HELPERS
// ============================================

function sendUnauthorized(res, code, message) {
    return res.status(401).json({
        success: false,
        error: {
            code,
            message
        }
    });
}

function extractBearerToken(req) {
    const header = req.headers.authorization;

    if (!header || !header.startsWith('Bearer ')) {
        return null;
    }

    const token = header.slice(7).trim();

    return token || null;
}

// ============================================
// AUTENTICAÇÃO - ACCESS TOKEN
// ============================================

function authenticate(req, res, next) {
    const token = extractBearerToken(req);

    if (!token) {
        return sendUnauthorized(
            res,
            'UNAUTHORIZED',
            'Token de acesso não fornecido.'
        );
    }

    try {
        const payload = jwt.verify(token, authConfig.SECRET, {
            algorithms: [authConfig.ALGORITHM],
            issuer: authConfig.ISSUER,
            audience: authConfig.AUDIENCE
        });

        // Apenas access tokens devem ser aceitos neste middleware.
        if (payload.typ !== 'access' || !payload.sub) {
            return sendUnauthorized(
                res,
                'INVALID_TOKEN',
                'Token de acesso inválido.'
            );
        }

        req.user = {
            id: payload.sub,
            username: payload.username || null,
            role: payload.role || 'user'
        };

        return next();

    } catch (error) {
        return sendUnauthorized(
            res,
            'INVALID_TOKEN',
            'Token de acesso inválido ou expirado.'
        );
    }
}

// ============================================
// AUTORIZAÇÃO POR PAPEL
// ============================================

function requireRole(...roles) {
    return function authorize(req, res, next) {
        if (!req.user) {
            return sendUnauthorized(
                res,
                'UNAUTHORIZED',
                'Autenticação necessária.'
            );
        }

        if (!roles.includes(req.user.role)) {
            return res.status(403).json({
                success: false,
                error: {
                    code: 'FORBIDDEN',
                    message: 'Permissão insuficiente.'
                }
            });
        }

        return next();
    };
}

module.exports = {
    authenticate,
    requireRole
};
