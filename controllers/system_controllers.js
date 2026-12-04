'use strict';

const metrics = require('../services/system-metrics');

// ============================================
// HELPERS
// ============================================

function timestamp() {
    return {
        unix: Date.now(),
        iso: new Date().toISOString()
    };
}

function ok(res, payload) {
    return res.status(200).json({
        success: true,
        ...payload,
        timestamp: timestamp()
    });
}

function fail(res, error, message) {
    console.error('[SYSTEM]', error.message);

    return res.status(500).json({
        success: false,
        error: {
            code: 'SYSTEM_METRICS_ERROR',
            message: message || 'Não foi possível coletar as métricas do sistema.'
        }
    });
}

// ============================================
// GET /v1/system
// ============================================

async function overview(req, res) {
    try {
        return ok(res, await metrics.collectOverview());
    } catch (error) {
        return fail(res, error);
    }
}

// ============================================
// GET /v1/system/cpu
// ============================================

async function cpu(req, res) {
    try {
        const sample = req.query.sample;
        return ok(res, { cpu: await metrics.collectCpu(sample) });
    } catch (error) {
        return fail(res, error);
    }
}

// ============================================
// GET /v1/system/memory
// ============================================

async function memory(req, res) {
    try {
        return ok(res, { memory: await metrics.collectMemory() });
    } catch (error) {
        return fail(res, error);
    }
}

// ============================================
// GET /v1/system/disk
// ============================================

async function disk(req, res) {
    try {
        return ok(res, { disks: await metrics.collectDisks() });
    } catch (error) {
        return fail(res, error);
    }
}

// ============================================
// GET /v1/system/ports
// ============================================

async function ports(req, res) {
    try {
        return ok(res, { ports: await metrics.collectPorts() });
    } catch (error) {
        return fail(res, error);
    }
}

// ============================================
// GET /v1/system/network
// ============================================

async function network(req, res) {
    try {
        return ok(res, { network: await metrics.collectNetwork() });
    } catch (error) {
        return fail(res, error);
    }
}

// ============================================
// GET /v1/system/processes?limit=10
// ============================================

async function processes(req, res) {
    try {
        return ok(res, {
            processes: await metrics.collectProcesses(req.query.limit)
        });
    } catch (error) {
        return fail(res, error);
    }
}

// ============================================
// GET /v1/system/aws
// ============================================

async function aws(req, res) {
    try {
        return ok(res, { aws: await metrics.collectAwsMetadata() });
    } catch (error) {
        return fail(res, error);
    }
}

// ============================================
// EXPORTAÇÃO
// ============================================

module.exports = {
    overview,
    cpu,
    memory,
    disk,
    ports,
    network,
    processes,
    aws
};