'use strict';

// ============================================
// ECMS6 - SYSTEM METRICS (LINUX / WINDOWS)
// ============================================
//
// Coleta métricas do host onde a API está rodando.
// Em produção (VPS Linux/AWS) usa /proc, df, ss e ps.
// Em desenvolvimento (Windows) usa fallbacks nativos.

const os = require('node:os');
const fs = require('node:fs/promises');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');

const execFileAsync = promisify(execFile);

const IS_LINUX = process.platform === 'linux';
const IS_WINDOWS = process.platform === 'win32';

const AWS_IMDS_ENABLED = process.env.AWS_IMDS_ENABLED !== 'false';
const AWS_IMDS_TIMEOUT_MS = Number(process.env.AWS_IMDS_TIMEOUT_MS || 800);
const AWS_CACHE_MS = 5 * 60 * 1000;

const KIB = 1024;

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function round(value, decimals = 1) {
    const factor = 10 ** decimals;
    return Math.round(value * factor) / factor;
}

function clampPercent(value) {
    return round(Math.min(Math.max(value, 0), 100));
}

async function run(file, args, timeout = 5000) {
    const { stdout } = await execFileAsync(file, args, {
        timeout,
        maxBuffer: 4 * 1024 * 1024,
        windowsHide: true
    });

    return stdout;
}

function now() {
    return {
        unix: Date.now(),
        iso: new Date().toISOString()
    };
}

// ============================================
// CPU
// ============================================

function cpuSnapshot() {
    return os.cpus().map((cpu) => ({ ...cpu.times }));
}

async function collectCpu(sampleMs) {
    const requested = Number(sampleMs);
    const fallback = IS_WINDOWS ? 750 : 200;
    const minimum = IS_WINDOWS ? 300 : 50;

    const sample = Number.isFinite(requested) && requested > 0
        ? Math.min(Math.max(requested, minimum), 2000)
        : fallback;

    const before = cpuSnapshot();
    await sleep(sample);
    const after = cpuSnapshot();

    const perCore = [];
    let totalDelta = 0;
    let idleDelta = 0;

    for (let index = 0; index < after.length; index += 1) {
        const beforeCore = before[index] || {};
        const afterCore = after[index] || {};

        const total = ['user', 'nice', 'sys', 'idle', 'irq'].reduce(
            (sum, key) => sum + ((afterCore[key] || 0) - (beforeCore[key] || 0)),
            0
        );

        const idle = (afterCore.idle || 0) - (beforeCore.idle || 0);
        const used = Math.max(total - idle, 0);

        perCore.push({
            core: index,
            usagePercent: total > 0 ? clampPercent((used / total) * 100) : 0
        });

        totalDelta += total;
        idleDelta += idle;
    }

    const load = os.loadavg();
    const cpus = os.cpus();

    return {
        model: cpus[0]?.model || 'Unknown',
        speedMHz: cpus[0]?.speed || null,
        cores: cpus.length,
        sampleMs: sample,
        usagePercent: totalDelta > 0
            ? clampPercent(((totalDelta - idleDelta) / totalDelta) * 100)
            : 0,
        perCore,
        loadAverage: {
            one: round(load[0], 2),
            five: round(load[1], 2),
            fifteen: round(load[2], 2)
        }
    };
}

// ============================================
// MEMÓRIA
// ============================================

async function collectMemory() {
    const total = os.totalmem();
    const free = os.freemem();

    let buffers = 0;
    let cached = 0;
    let available = free;
    let swapTotal = 0;
    let swapFree = 0;

    if (IS_LINUX) {
        try {
            const meminfo = await fs.readFile('/proc/meminfo', 'utf8');
            const map = {};

            for (const line of meminfo.split('\n')) {
                const match = line.match(/^(\w+):\s+(\d+)\s+kB/);
                if (match) {
                    map[match[1]] = Number(match[2]) * KIB;
                }
            }

            buffers = map.Buffers || 0;
            cached = map.Cached || 0;
            available = map.MemAvailable ?? free;
            swapTotal = map.SwapTotal || 0;
            swapFree = map.SwapFree || 0;

        } catch {
            // /proc indisponível: mantém valores do SO
        }
    }

    const used = Math.max(total - available, 0);

    return {
        totalBytes: total,
        usedBytes: used,
        freeBytes: free,
        availableBytes: available,
        usagePercent: total > 0 ? round((used / total) * 100) : 0,
        buffersBytes: buffers,
        cachedBytes: cached,
        swap: {
            totalBytes: swapTotal,
            freeBytes: swapFree,
            usedBytes: Math.max(swapTotal - swapFree, 0),
            usagePercent: swapTotal > 0
                ? round(((swapTotal - swapFree) / swapTotal) * 100)
                : 0
        }
    };
}

// ============================================
// DISCO
// ============================================

async function collectDisksLinux() {
    const stdout = await run('df', ['-kP']);
    const lines = stdout.trim().split('\n').slice(1);
    const disks = [];

    for (const line of lines) {
        const parts = line.trim().split(/\s+/);

        if (parts.length < 6) {
            continue;
        }

        const [filesystem, blocks, used, available, capacity] = parts;
        const mount = parts.slice(5).join(' ');

        const blocksNumber = Number(blocks);
        const usedNumber = Number(used);
        const availableNumber = Number(available);

        if (!Number.isFinite(blocksNumber)) {
            continue;
        }

        disks.push({
            filesystem,
            mount,
            totalBytes: blocksNumber * KIB,
            usedBytes: usedNumber * KIB,
            availableBytes: availableNumber * KIB,
            usagePercent: Number(String(capacity).replace('%', '')) || 0
        });
    }

    return disks;
}

async function statfsDisk(root) {
    const stats = await fs.statfs(root);
    const total = stats.blocks * stats.bsize;
    const free = stats.bfree * stats.bsize;
    const available = stats.bavail * stats.bsize;

    return {
        filesystem: root,
        mount: root,
        totalBytes: total,
        usedBytes: total - free,
        availableBytes: available,
        usagePercent: total > 0 ? round(((total - free) / total) * 100) : 0
    };
}

async function collectDisksWindows() {
    const disks = [];

    for (const letter of 'CDEFGHIJKLMNOPQRSTUVWXYZ') {
        const root = `${letter}:\\`;

        try {
            disks.push(await statfsDisk(root));
        } catch {
            // unidade inexistente
        }
    }

    return disks;
}

async function collectDisks() {
    if (IS_WINDOWS) {
        return collectDisksWindows();
    }

    try {
        return await collectDisksLinux();
    } catch {
        try {
            return [await statfsDisk('/')];
        } catch {
            return [];
        }
    }
}

// ============================================
// PORTAS
// ============================================

function parseSs(stdout) {
    const ports = [];

    for (const line of stdout.split('\n')) {
        const trimmed = line.trim();

        if (!trimmed || /^Netid\s/i.test(trimmed) || /^State\s/i.test(trimmed)) {
            continue;
        }

        const parts = trimmed.split(/\s+/);

        if (parts.length < 5) {
            continue;
        }

        const [netid, state, , , local, peer] = parts;
        const match = local.match(/^(.*):(\d+)$/);

        if (!match) {
            continue;
        }

        const processMatch = trimmed.match(/users:\(\("([^"]+)",pid=(\d+)/);

        ports.push({
            protocol: netid,
            state,
            address: match[1],
            port: Number(match[2]),
            peer: peer || null,
            process: processMatch ? processMatch[1] : null,
            pid: processMatch ? Number(processMatch[2]) : null
        });
    }

    return ports.sort((a, b) => a.port - b.port);
}

async function collectPortsWindows() {
    const stdout = await run('netstat', ['-ano', '-p', 'tcp'], 10000);
    const ports = [];

    for (const line of stdout.split('\n')) {
        const parts = line.trim().split(/\s+/);

        if (parts.length < 5 || parts[3] !== 'LISTENING') {
            continue;
        }

        const local = parts[1];
        const match = local.match(/^(.*):(\d+)$/);

        if (!match) {
            continue;
        }

        ports.push({
            protocol: 'tcp',
            state: 'LISTEN',
            address: match[1],
            port: Number(match[2]),
            peer: null,
            process: null,
            pid: Number(parts[4])
        });
    }

    try {
        const tasks = await run('tasklist', ['/FO', 'CSV', '/NH'], 10000);
        const names = {};

        for (const line of tasks.split('\n')) {
            const match = line.match(/^"([^"]+)","(\d+)"/);
            if (match) {
                names[Number(match[2])] = match[1];
            }
        }

        for (const port of ports) {
            port.process = names[port.pid] || null;
        }

    } catch {
        // sem mapeamento de processo
    }

    return ports.sort((a, b) => a.port - b.port);
}

async function collectPorts() {
    if (IS_WINDOWS) {
        try {
            return await collectPortsWindows();
        } catch {
            return [];
        }
    }

    try {
        return parseSs(await run('ss', ['-lntup']));
    } catch {
        try {
            return parseSs(await run('ss', ['-lntu']));
        } catch {
            return [];
        }
    }
}

// ============================================
// REDE
// ============================================

async function collectNetwork() {
    const interfaces = Object.entries(os.networkInterfaces()).map(([name, addresses]) => ({
        name,
        addresses: (addresses || []).map((item) => ({
            address: item.address,
            family: item.family,
            mac: item.mac,
            internal: item.internal,
            cidr: item.cidr
        }))
    }));

    if (!IS_LINUX) {
        return { interfaces, counters: [], totals: null };
    }

    try {
        const text = await fs.readFile('/proc/net/dev', 'utf8');
        const counters = [];
        let rxBytes = 0;
        let txBytes = 0;

        for (const line of text.split('\n').slice(2)) {
            const [namePart, rest] = line.split(':');

            if (!rest) {
                continue;
            }

            const columns = rest.trim().split(/\s+/).map(Number);

            const entry = {
                name: namePart.trim(),
                rxBytes: columns[0] || 0,
                rxPackets: columns[1] || 0,
                txBytes: columns[8] || 0,
                txPackets: columns[9] || 0
            };

            rxBytes += entry.rxBytes;
            txBytes += entry.txBytes;

            counters.push(entry);
        }

        return { interfaces, counters, totals: { rxBytes, txBytes } };
    } catch {
        return { interfaces, counters: [], totals: null };
    }
}

// ============================================
// PROCESSOS
// ============================================

async function collectProcessesWindows(limit) {
    const stdout = await run('tasklist', ['/FO', 'CSV', '/NH'], 10000);
    const rows = [];

    for (const line of stdout.split('\n')) {
        // tasklist CSV: "name","pid","session","session#","mem usage"
        const match = line.match(
            /^"([^"]+)","(\d+)","([^"]*)","([^"]*)","([^"]*)"/
        );

        if (!match) {
            continue;
        }

        rows.push({
            name: match[1],
            pid: Number(match[2]),
            session: match[3],
            sessionNumber: Number(match[4]) || null,
            memoryBytes: Number(String(match[5]).replace(/[^\d]/g, '')) * KIB,
            status: null,
            user: null
        });
    }

    return rows
        .sort((a, b) => b.memoryBytes - a.memoryBytes)
        .slice(0, limit);
}

async function collectProcesses(limit = 10) {
    const size = Math.min(Math.max(Number(limit) || 10, 1), 50);

    if (IS_WINDOWS) {
        try {
            return await collectProcessesWindows(size);
        } catch {
            return [];
        }
    }

    try {
        const stdout = await run('ps', [
            '-eo', 'pid,ppid,comm,%cpu,%mem,rss,etime',
            '--sort=-%cpu'
        ]);

        return stdout.trim().split('\n').slice(1, size + 1).map((line) => {
            const parts = line.trim().split(/\s+/);

            return {
                pid: Number(parts[0]),
                ppid: Number(parts[1]),
                name: parts[2],
                cpuPercent: Number(parts[3]),
                memoryPercent: Number(parts[4]),
                rssBytes: Number(parts[5]) * KIB,
                elapsed: parts[6]
            };
        });

    } catch {
        return [];
    }
}

// ============================================
// AWS IMDS (EC2 METADATA)
// ============================================

let awsCache = { at: 0, data: null };

async function collectAwsMetadata() {
    if (!AWS_IMDS_ENABLED) {
        return { available: false, reason: 'disabled' };
    }

    if (awsCache.data && Date.now() - awsCache.at < AWS_CACHE_MS) {
        return awsCache.data;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), AWS_IMDS_TIMEOUT_MS);

    try {
        const tokenResponse = await fetch(
            'http://169.254.169.254/latest/api/token',
            {
                method: 'PUT',
                headers: { 'X-aws-ec2-metadata-token-ttl-seconds': '21600' },
                signal: controller.signal
            }
        );

        if (!tokenResponse.ok) {
            throw new Error('IMDS token unavailable');
        }

        const token = await tokenResponse.text();

        const get = async (path) => {
            const response = await fetch(
                `http://169.254.169.254/latest/${path}`,
                {
                    headers: { 'X-aws-ec2-metadata-token': token },
                    signal: controller.signal
                }
            );

            return response.ok ? (await response.text()).trim() : null;
        };

        const [
            instanceId,
            instanceType,
            region,
            availabilityZone,
            publicIpv4,
            privateIpv4,
            amiId
        ] = await Promise.all([
            get('meta-data/instance-id'),
            get('meta-data/instance-type'),
            get('meta-data/placement/region'),
            get('meta-data/placement/availability-zone'),
            get('meta-data/public-ipv4'),
            get('meta-data/local-ipv4'),
            get('meta-data/ami-id')
        ]);

        const data = {
            available: true,
            instanceId,
            instanceType,
            region,
            availabilityZone,
            publicIpv4: publicIpv4 && publicIpv4 !== 'null' ? publicIpv4 : null,
            privateIpv4,
            amiId
        };

        awsCache = { at: Date.now(), data };

        return data;

    } catch (error) {
        return {
            available: false,
            reason: error.name === 'AbortError' ? 'timeout' : 'unreachable'
        };

    } finally {
        clearTimeout(timer);
    }
}

// ============================================
// AGREGAÇÃO
// ============================================

function collectSystemInfo() {
    return {
        hostname: os.hostname(),
        platform: os.platform(),
        arch: os.arch(),
        type: os.type(),
        release: os.release(),
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        uptimeSeconds: os.uptime(),
        processUptimeSeconds: process.uptime(),
        nodeVersion: process.version,
        pid: process.pid
    };
}

async function collectOverview() {
    const [cpu, memory, disks, network, aws] = await Promise.all([
        collectCpu(),
        collectMemory(),
        collectDisks(),
        collectNetwork(),
        collectAwsMetadata()
    ]);

    return {
        system: collectSystemInfo(),
        cpu,
        memory,
        disks,
        network,
        aws,
        timestamp: now()
    };
}

module.exports = {
    collectCpu,
    collectMemory,
    collectDisks,
    collectPorts,
    collectNetwork,
    collectProcesses,
    collectAwsMetadata,
    collectSystemInfo,
    collectOverview
};