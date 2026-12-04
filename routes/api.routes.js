
'use strict';

const express = require('express');

const {
    publicHealth,
    privateHealth
} = require('../controllers/api_controllers');

// ============================================
// ROTAS DA API
// ============================================

module.exports = function apiRoutes(authenticateJWT) {

    const router = express.Router();

    // ----------------------------------------
    // HEALTH PÚBLICO
    // ----------------------------------------

    router.get(
        '/health',
        publicHealth
    );

    // ----------------------------------------
    // HEALTH PRIVADO - JWT OBRIGATÓRIO
    // ----------------------------------------

    router.get(
        '/v1/api/helath',
        authenticateJWT,
        privateHealth
    );

    return router;
};
