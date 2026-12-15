// ============================================================
//  RideSwift — Smoke Test HTTP Client + Reporter
// ============================================================

import { CONFIG } from './config.js';

// ── ANSI Colors ──────────────────────────────────────────────
const C = {
    reset: '\x1b[0m',
    bold: '\x1b[1m',
    dim: '\x1b[2m',
    green: '\x1b[32m',
    red: '\x1b[31m',
    yellow: '\x1b[33m',
    cyan: '\x1b[36m',
    magenta: '\x1b[35m',
    white: '\x1b[37m',
    bgGreen: '\x1b[42m',
    bgRed: '\x1b[41m',
};

const icon = {
    pass: `${C.green}✔${C.reset}`,
    fail: `${C.red}✘${C.reset}`,
    skip: `${C.yellow}⊘${C.reset}`,
    info: `${C.cyan}ℹ${C.reset}`,
    section: `${C.magenta}▶${C.reset}`,
};

// ── Results Store ─────────────────────────────────────────────
const results = { pass: 0, fail: 0, skip: 0, errors: [] };

// ── HTTP Helper ───────────────────────────────────────────────
export async function request({
    method = 'GET',
    path,
    body,
    token,
    merchantId,
    merchantCode,
    query,
}) {
    let url = `${CONFIG.BASE_URL}${path}`;

    if (query && Object.keys(query).length > 0) {
        const params = new URLSearchParams(
            Object.entries(query).filter(([, v]) => v !== undefined && v !== null && v !== '')
        );
        url += `?${params.toString()}`;
    }

    const headers = { 'Content-Type': 'application/json' };
    if (token)       headers['Authorization'] = `Bearer ${token}`;
    if (merchantId)  headers['x-merchant-id'] = merchantId;
    if (merchantCode) headers['x-merchant-code'] = merchantCode;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), CONFIG.TIMEOUT_MS);

    try {
        const res = await fetch(url, {
            method,
            headers,
            body: body ? JSON.stringify(body) : undefined,
            signal: controller.signal,
        });

        clearTimeout(timeout);
        let json = null;

        try { json = await res.json(); } catch (_) {}

        return { status: res.status, ok: res.ok, json };
    } catch (err) {
        clearTimeout(timeout);
        return { status: 0, ok: false, json: null, error: err.message };
    }
}

// ── Test Runner ───────────────────────────────────────────────
export async function test(name, fn) {
    try {
        const result = await fn();
        if (result && result._skip) {
            results.skip++;
            console.log(`  ${icon.skip} ${C.yellow}SKIP${C.reset}  ${name}`);
            return null;
        }
        results.pass++;
        console.log(`  ${icon.pass} ${C.green}PASS${C.reset}  ${name}`);
        return result;
    } catch (err) {
        results.fail++;
        const msg = err.message || String(err);
        results.errors.push({ name, msg });
        console.log(`  ${icon.fail} ${C.red}FAIL${C.reset}  ${name}`);
        console.log(`       ${C.dim}${msg}${C.reset}`);
        if (CONFIG.STOP_ON_FIRST_FAIL) {
            printSummary();
            process.exit(1);
        }
        return null;
    }
}

export function section(title) {
    console.log(`\n${icon.section} ${C.bold}${C.magenta}${title}${C.reset}`);
    console.log(`  ${C.dim}${'─'.repeat(50)}${C.reset}`);
}

// ── Assertion Helper ──────────────────────────────────────────
export function expect(res, { status, statusRange, bodyCheck, name } = {}) {
    const label = name || 'Response';

    if (res.error) {
        throw new Error(`${label}: Network error — ${res.error}`);
    }

    if (status && res.status !== status) {
        throw new Error(
            `${label}: Expected HTTP ${status}, got ${res.status}. ` +
            `Body: ${JSON.stringify(res.json)?.slice(0, 200)}`
        );
    }

    if (statusRange) {
        const [min, max] = statusRange;
        if (res.status < min || res.status > max) {
            throw new Error(
                `${label}: Expected status ${min}–${max}, got ${res.status}. ` +
                `Body: ${JSON.stringify(res.json)?.slice(0, 200)}`
            );
        }
    }

    if (bodyCheck && typeof bodyCheck === 'function') {
        bodyCheck(res.json);
    }

    return res.json;
}

export function printSummary() {
    const total = results.pass + results.fail + results.skip;
    console.log(`\n${'═'.repeat(60)}`);
    console.log(`${C.bold}  SMOKE TEST SUMMARY${C.reset}`);
    console.log(`${'═'.repeat(60)}`);
    console.log(`  Total   : ${total}`);
    console.log(`  ${C.green}Passed${C.reset}  : ${results.pass}`);
    console.log(`  ${C.red}Failed${C.reset}  : ${results.fail}`);
    console.log(`  ${C.yellow}Skipped${C.reset} : ${results.skip}`);

    if (results.errors.length > 0) {
        console.log(`\n${C.red}${C.bold}  Failed Tests:${C.reset}`);
        results.errors.forEach((e, i) => {
            console.log(`  ${i + 1}. ${C.red}${e.name}${C.reset}`);
            console.log(`     ${C.dim}${e.msg}${C.reset}`);
        });
    }

    console.log(`\n  ${results.fail === 0
        ? `${C.bgGreen}${C.bold}  ALL TESTS PASSED  ${C.reset}`
        : `${C.bgRed}${C.bold}  SOME TESTS FAILED  ${C.reset}`
    }\n`);
}

export { results };
