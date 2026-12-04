
'use strict';

const os = require('node:os');
const process = require('node:process');

// ============================================
// INFORMAÇÕES DE INICIALIZAÇÃO
// ============================================

const processStartTime = new Date(
    Date.now() - process.uptime() * 1000
);

// ============================================
// FUNÇÕES AUXILIARES
// ============================================

function formatUptime(seconds) {
    const days = Math.floor(seconds / 86400);
    const hours = Math.floor((seconds % 86400) / 3600);
    const minutes = Math.floor((seconds % 3600) / 60);
    const remainingSeconds = Math.floor(seconds % 60);

    return `${days}d ${hours}h ${minutes}m ${remainingSeconds}s`;
}

function getTimestamp() {
    return {
        unix: Date.now(),
        iso: new Date().toISOString(),
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone
    };
}

function getSystemUsername() {
    try {
        return os.userInfo().username;
    } catch {
        return null;
    }
}

// ============================================
// CONTROLLER 1: HEALTH PÚBLICO
// ============================================

function publicHealth(req, res) {
    const config = req.app.get('config');
    const uptime = process.uptime();

    return res.status(200).json({
        success: true,

        service: {
            name: config.APP_NAME,
            description: 'ECMS6 Health API',
            version: config.APP_VERSION,
            status: 'online'
        },

        uptime: {
            seconds: Math.floor(uptime),
            formatted: formatUptime(uptime)
        },

        timestamp: getTimestamp()
    });
}

// ============================================
// CONTROLLER 2: HEALTH PRIVADO
// ============================================

function privateHealth(req, res) {
    const config = req.app.get('config');

    const uptime = process.uptime();

    // Memória do sistema operacional
    const totalMemory = os.totalmem();
    const freeMemory = os.freemem();
    const usedMemory = totalMemory - freeMemory;

    // Processadores
    const cpus = os.cpus();

    // Memória do processo Node.js
    const processMemory = process.memoryUsage();

    return res.status(200).json({
        success: true,

        service: {
            name: config.APP_NAME,
            description: 'ECMS6 Internal Health API',
            version: config.APP_VERSION,
            status: 'online',
            environment: config.NODE_ENV
        },

        server: {
            host: config.HOST,
            port: config.PORT,
            protocol: 'HTTP',
            endpoint: '/v1/api/helath',
            method: 'GET',
            pid: process.pid,
            user: getSystemUsername()
        },

        system: {
            platform: os.platform(),
            architecture: os.arch(),
            operatingSystem: os.type(),
            release: os.release(),
            hostname: os.hostname(),

            cpu: {
                model: cpus[0]?.model || 'Unknown',
                cores: cpus.length,
                speedMHz: cpus[0]?.speed || null
            },

            memory: {
                total: totalMemory,
                free: freeMemory,
                used: usedMemory,

                usagePercent: Number(
                    ((usedMemory / totalMemory) * 100).toFixed(2)
                )
            }
        },

        runtime: {
            engine: 'Node.js',
            nodeVersion: process.version,
            environment: config.NODE_ENV,

            process: {
                pid: process.pid,
                uptime: uptime,
                uptimeFormatted: formatUptime(uptime),
                startTime: processStartTime.toISOString(),

                memoryUsage: {
                    rss: processMemory.rss,
                    heapTotal: processMemory.heapTotal,
                    heapUsed: processMemory.heapUsed,
                    external: processMemory.external,
                    arrayBuffers: processMemory.arrayBuffers
                }
            },

            systemUptime: os.uptime()
        },

        uptime: {
            seconds: uptime,
            formatted: formatUptime(uptime),
            milliseconds: Math.floor(uptime * 1000)
        },

        authentication: {
            method: 'JWT',
            algorithm: 'HS256',
            subject: req.jwt.sub,
            scope: req.jwt.scope
        },

        timestamp: getTimestamp()
    });
}

// ============================================
// EXPORTAÇÃO DOS CONTROLLERS
// ============================================

module.exports = {
    publicHealth,
    privateHealth
};
