'use strict';

const fs = require('node:fs');
const path = require('node:path');

const { Pool } = require('pg');

// ============================================
// VALIDAÇÃO DO AMBIENTE
// ============================================

const requiredVariables = [
    'DB_HOST',
    'DB_PORT',
    'DB_NAME',
    'DB_USER',
    'DB_PASSWORD'
];

for (const variable of requiredVariables) {
    if (!process.env[variable]) {
        throw new Error(`Missing environment variable: ${variable}`);
    }
}

const dbPort = Number(process.env.DB_PORT);

if (!Number.isInteger(dbPort) || dbPort < 1 || dbPort > 65535) {
    throw new Error('Invalid environment variable: DB_PORT');
}

// O schema é interpolado como identificador SQL (identificadores não podem
// ser parametrizados com $1), por isso precisa ser validado estritamente.
const authSchema = process.env.DB_SCHEMA || 'auth';

if (!/^[a-z_][a-z0-9_]{0,62}$/i.test(authSchema)) {
    throw new Error('Invalid environment variable: DB_SCHEMA');
}

// ============================================
// SSL / TLS
// ============================================

const sslEnabled = process.env.DB_SSL !== 'false';

let ssl = false;

if (sslEnabled) {
    ssl = {
        rejectUnauthorized:
            process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false'
    };

    // Provedores gerenciados (ex.: Vultr) usam uma CA privada. Quando
    // DB_SSL_CA é informado, o certificado é carregado para validar o
    // servidor mesmo com rejectUnauthorized habilitado.
    if (process.env.DB_SSL_CA) {
        const caPath = path.isAbsolute(process.env.DB_SSL_CA)
            ? process.env.DB_SSL_CA
            : path.resolve(__dirname, '..', process.env.DB_SSL_CA);

        if (!fs.existsSync(caPath)) {
            throw new Error(`DB_SSL_CA certificate not found: ${caPath}`);
        }

        ssl.ca = fs.readFileSync(caPath, 'utf8');
    }
}

// ============================================
// POOL DE CONEXÕES
// ============================================

const pool = new Pool({
    host: process.env.DB_HOST,
    port: dbPort,
    database: process.env.DB_NAME,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,

    ssl,

    max: 10,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
    application_name: 'ECMS6-API'
});

pool.on('error', (error) => {
    console.error('[POSTGRES] Unexpected pool error:', error.message);
});

// ============================================
// HEALTHCHECK DO BANCO
// ============================================

async function testDatabaseConnection() {
    const result = await pool.query(`
        SELECT
            current_database() AS database,
            current_user AS username,
            NOW() AS server_time
    `);

    return result.rows[0];
}

// ============================================
// EXPORTAÇÃO
// ============================================

module.exports = {
    pool,
    authSchema,
    testDatabaseConnection
};
