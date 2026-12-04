
'use strict';

const http = require('node:http');

const app = require('./server');
const { pool, testDatabaseConnection } = require('./config/database');

const config = app.get('config');

const PORT = config.PORT;
const HOST = config.HOST;

const server = http.createServer(app);

let shuttingDown = false;

// ============================================
// INICIALIZAÇÃO
// ============================================

async function startServer() {
    let database;

    try {
        database = await testDatabaseConnection();
    } catch (error) {
        console.error('[ECMS6] Startup failed:', error.message);

        await pool.end().catch(() => {});

        process.exit(1);
    }

    console.log('');
    console.log('[POSTGRES] Connection successful');
    console.log(`[POSTGRES] Database: ${database.database}`);
    console.log(`[POSTGRES] User: ${database.username}`);

    server.listen(PORT, HOST, () => {
        console.log('');
        console.log('========================================');
        console.log('           ECMS6 HEALTH SERVER');
        console.log('========================================');
        console.log(`Status: ONLINE`);
        console.log(`Host: ${HOST}`);
        console.log(`Port: ${PORT}`);
        console.log(`Public: http://localhost:${PORT}/health`);
        console.log(`Private: http://localhost:${PORT}/v1/api/helath`);
        console.log(`Auth: http://localhost:${PORT}/v1/auth`);
        console.log(`JWT: ENABLED`);
        console.log(`PostgreSQL: CONNECTED`);
        console.log(`PID: ${process.pid}`);
        console.log(`Node.js: ${process.version}`);
        console.log('========================================');
        console.log('');
    });
}

// ============================================
// ENCERRAMENTO SEGURO
// ============================================

function shutdown(signal) {
    if (shuttingDown) return;

    shuttingDown = true;

    console.log(`\n[ECMS6] Signal received: ${signal}`);
    console.log('[ECMS6] Starting graceful shutdown...');

    server.close(async (error) => {
        if (error) {
            console.error('[ECMS6] Shutdown error:', error);
            process.exitCode = 1;
        } else {
            console.log('[ECMS6] HTTP server closed.');
        }

        await pool.end().catch(() => {});
        console.log('[ECMS6] PostgreSQL pool closed.');
    });

    // Proteção contra encerramento indefinido
    const forceExit = setTimeout(() => {
        console.error('[ECMS6] Forced shutdown.');
        process.exit(1);
    }, 10000);

    forceExit.unref();
}

// ============================================
// EVENTOS DO PROCESSO
// ============================================

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

process.on('uncaughtException', (error) => {
    console.error('[ECMS6] Uncaught Exception:', error);
    shutdown('uncaughtException');
});

process.on('unhandledRejection', (reason) => {
    console.error('[ECMS6] Unhandled Rejection:', reason);
    shutdown('unhandledRejection');
});

// ============================================
// EXECUÇÃO
// ============================================

startServer();
