'use strict';

const express = require('express');

const { authenticate } = require('../middleware/auth.middleware');
const {
    register,
    login,
    refresh,
    logout,
    me
} = require('../controllers/auth_controllers');

// ============================================
// ROTAS DE AUTENTICAÇÃO  (montadas em /v1/auth)
// ============================================

module.exports = function authRoutes() {

    const router = express.Router();

    // ----------------------------------------
    // PÚBLICAS
    // ----------------------------------------

    router.post('/register', register);

    router.post('/login', login);

    router.post('/refresh', refresh);

    router.post('/logout', logout);

    // ----------------------------------------
    // PROTEGIDA - JWT OBRIGATÓRIO
    // ----------------------------------------

    router.get('/me', authenticate, me);

    return router;
};
