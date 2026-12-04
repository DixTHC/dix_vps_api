
'use strict';

require('dotenv').config({ quiet: true });

const express = require('express');
const cors = require('cors');
const jwt = require('jsonwebtoken');

const apiRoutes = require('./routes/api.routes');
const authRoutes = require('./routes/auth.routes');
const systemRoutes = require('./routes/system.routes');

// ============================================
// CONFIGURAÇÕES
// ============================================

const config = Object.freeze({
    APP_NAME: process.env.APP_NAME || 'ECMS6',
    APP_VERSION: process.env.APP_VERSION || '1.0.0',
    NODE_ENV: process.env.NODE_ENV || 'development',

    HOST: process.env.HOST || '0.0.0.0',
    PORT: Number(process.env.PORT) || 3000,

    JWT_SECRET: process.env.JWT_SECRET,
    JWT_ISSUER: process.env.JWT_ISSUER || 'ECMS6',
    JWT_AUDIENCE: process.env.JWT_AUDIENCE || 'ECMS6-HEALTH-API'
});

// ============================================
// VALIDAÇÃO DO AMBIENTE
// ============================================

if (
    !Number.isInteger(config.PORT) ||
    config.PORT < 1 ||
    config.PORT > 65535
) {
    throw new Error('[ECMS6] PORT inválida.');
}

if (
    typeof config.JWT_SECRET !== 'string' ||
    config.JWT_SECRET.length < 32
) {
    throw new Error(
        '[ECMS6] JWT_SECRET ausente ou com menos de 32 caracteres.'
    );
}

// ============================================
// APLICAÇÃO EXPRESS
// ============================================

const app = express();

app.disable('x-powered-by');

app.set('config', config);

// ============================================
// MIDDLEWARES
// ============================================

app.use(cors());

app.use(express.json({
    limit: '100kb'
}));

// ============================================
// AUTENTICAÇÃO JWT
// ============================================

function authenticateJWT(req, res, next) {
    const authorization = req.headers.authorization;

    if (!authorization || !authorization.startsWith('Bearer ')) {
        return res.status(401).json({
            success: false,
            error: {
                code: 'UNAUTHORIZED',
                message: 'Token JWT não fornecido.'
            }
        });
    }

    const token = authorization.slice(7).trim();

    if (!token) {
        return res.status(401).json({
            success: false,
            error: {
                code: 'UNAUTHORIZED',
                message: 'Token JWT inválido.'
            }
        });
    }

    try {
        const decoded = jwt.verify(token, config.JWT_SECRET, {
            algorithms: ['HS256'],
            issuer: config.JWT_ISSUER,
            audience: config.JWT_AUDIENCE
        });

        if (decoded.scope !== 'health:read') {
            return res.status(403).json({
                success: false,
                error: {
                    code: 'FORBIDDEN',
                    message: 'Permissão insuficiente.'
                }
            });
        }

        req.jwt = decoded;

        next();

    } catch (error) {
        return res.status(401).json({
            success: false,
            error: {
                code: 'INVALID_TOKEN',
                message: 'Token inválido ou expirado.'
            }
        });
    }
}

// ============================================
// ROTAS DA API
// ============================================

app.use(apiRoutes(authenticateJWT));

// Autenticação e gerenciamento de sessões
app.use('/v1/auth', authRoutes());

// Métricas do host (CPU, RAM, disco, portas, rede, processos, AWS)
app.use('/v1/system', systemRoutes());

// ============================================
// ROTA NÃO ENCONTRADA
// ============================================

app.use((req, res) => {
    res.status(404).json({
        success: false,
        error: {
            code: 'NOT_FOUND',
            message: 'Endpoint não encontrado.',
            path: req.originalUrl,
            method: req.method
        }
    });
});

// ============================================
// TRATAMENTO GLOBAL DE ERROS
// ============================================

app.use((error, req, res, next) => {
    console.error('[ECMS6] Request error:', error);

    if (res.headersSent) {
        return next(error);
    }

    if (error.type === 'entity.parse.failed') {
        return res.status(400).json({
            success: false,
            error: {
                code: 'INVALID_JSON',
                message: 'Corpo JSON inválido.'
            }
        });
    }

    if (error.type === 'entity.too.large') {
        return res.status(413).json({
            success: false,
            error: {
                code: 'PAYLOAD_TOO_LARGE',
                message: 'Corpo da requisição excede o limite permitido.'
            }
        });
    }

    return res.status(500).json({
        success: false,
        error: {
            code: 'INTERNAL_SERVER_ERROR',
            message: 'Erro interno do servidor.'
        }
    });
});

// ============================================
// EXPORTAÇÃO
// ============================================

module.exports = app;
