'use strict';

const express = require('express');

const { authenticate } = require('../middleware/auth.middleware');
const {
    overview,
    cpu,
    memory,
    disk,
    ports,
    network,
    processes,
    aws
} = require('../controllers/system_controllers');

// ============================================
// ROTAS DE SISTEMA  (montadas em /v1/system)
// ============================================
//
// Todas exigem access token JWT válido.
// Para restringir a papéis específicos, adicione
// requireRole('admin') junto de authenticate.

module.exports = function systemRoutes() {

    const router = express.Router();

    router.use(authenticate);

    router.get('/', overview);

    router.get('/cpu', cpu);

    router.get('/memory', memory);

    router.get('/disk', disk);

    router.get('/ports', ports);

    router.get('/network', network);

    router.get('/processes', processes);

    router.get('/aws', aws);

    return router;
};