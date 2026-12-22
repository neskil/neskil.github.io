#!/usr/bin/env node
// Run every headless test harness in the repo and fail loudly if any is red.
//
//   node tools/run-tests.mjs            # all suites
//   node tools/run-tests.mjs golf3d     # only suites whose path contains "golf3d"
//   node tools/run-tests.mjs --shard 1/8   # one machine's share of the work (CI runs eight)
//
// The two slow golf3d suites are cut into parts (PARTS) that run side by side,
// each a page load of its own with `?part=2/8`. The page deals its sections and
// its long loops out by that number, and all the parts together are the suite.
//
// Suites are discovered, not listed: any `*tests.html` carrying a
// `<div id="summary">` is one. Add a harness to a new project and it is picked
// up here with no edit to this file — the same trick supply-chain/CLAUDE.md
// uses for its module loader, for the same reason (a hand-kept list goes stale
// the moment someone is in a hurry).

import { readdir, readFile } from 'node:fs/promises';
import { availableParallelism } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer, ROOT } from './serve.mjs';
import { suiteDom } from './chrome.mjs';

const SKIP_DIRS = new Set(['.git', 'node_modules', 'surprise', 'assets']);
const cpus = availableParallelism();
const CONCURRENCY = Number(process.env.TEST_CONCURRENCY) || Math.min(cpus, 4);
const SHADER_SUITE = 'golf3d/shader-tests.html';
const NORMAL_TIMEOUT_MS = Number(process.env.TEST_TIMEOUT_MS) || 180000;
const HEAVY_TIMEOUT_MS = Number(process.env.TEST_HEAVY_TIMEOUT_MS);
// Suites that understand `?part=k/n`, and how many parts to cut each into.
// More parts than cores: they differ in length, and the pool evens them out.
const PARTS = { 'golf3d/tests.html': 8, [SHADER_SUITE]: 8 };
const HEAVY_SUITES = ['golf3d/tests.html', 'golf/tests.html', SHADER_SUITE, 'golf/ui-tests.html'];

async function findSuites(dir = ROOT, out = []) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
        if (entry.name.startsWith('.') || SKIP_DIRS.has(entry.name)) continue;
        const full = join(dir, entry.name);
        if (entry.isDirectory()) {
            await findSuites(full, out);
        } else if (/(?:tests|-check)\.html$/.test(entry.name)) {
            const text = await readFile(full, 'utf8');
            if (text.includes('id="summary"')) out.push(relative(ROOT, full));
        }
    }
    return out.sort((a, b) => {
        const na = a.replace(/\\/g, '/');
        const nb = b.replace(/\\/g, '/');
        const ia = HEAVY_SUITES.indexOf(na);
        const ib = HEAVY_SUITES.indexOf(nb);
        if (ia !== -1 && ib !== -1) return ia - ib;
        if (ia !== -1) return -1;
        if (ib !== -1) return 1;
        return na.localeCompare(nb);
    });
}

/**
 * Read a verdict out of a harness's `#summary`.
 *
 * The eight suites predate any shared contract and each phrase their result
 * differently, so this understands all the shapes in use. It is deliberately
 * strict: a summary it cannot read is reported as a failure, never as a pass,
 * because "the page didn't say" and "the page said everything is fine" must
 * not collapse into the same green tick.
 */
export function parseSummary(dom) {
    const el = dom.match(/<div[^>]*id="summary"[^>]*>([\s\S]*?)<\/div>/i);
    if (!el) return { ok: false, reason: 'no #summary element in the DOM — the page never rendered' };

    const text = el[1].replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
    if (!text) return { ok: false, reason: '#summary is empty — the suite threw before it finished' };

    // "FAILED — 3 of 392 assertions"  (3d-engine-poc)
    const ofAssertions = text.match(/FAILED\s*[—-]\s*(\d+)\s+of\s+(\d+)\s+assertions/i);
    if (ofAssertions) {
        const failed = Number(ofAssertions[1]);
        return { ok: false, passed: Number(ofAssertions[2]) - failed, failed, text };
    }

    // "… 3 failed …" in any arrangement — an explicit count wins over any marker.
    const failedCount = text.match(/(\d+)\s+failed/i);
    if (failedCount) {
        const failed = Number(failedCount[1]);
        const passed = Number((text.match(/(\d+)\s+passed/i) || [, 0])[1]);
        return { ok: failed === 0, passed, failed, text };
    }

    // Success spellings that omit a failure count entirely.
    if (text.startsWith('✓') || /ALL TESTS PASSED/i.test(text)) {
        const passed = Number((text.match(/(\d+)\s+(?:passed|assertions)/i) || [, 0])[1]);
        return { ok: true, passed, failed: 0, text };
    }

    return { ok: false, reason: `could not read a verdict from #summary: "${text}"`, text };
}

function parseFailures(dom) {
    const out = [];
    const re = /<div[^>]*class="[^"]*\bfail\b[^"]*"[^>]*>([\s\S]*?)<\/div>/gi;
    let m;
    while ((m = re.exec(dom)) && out.length < 10) {
        const t = m[1].replace(/<[^>]*>/g, '').replace(/\s+/g, ' ').trim();
        if (t && !/^\d+\s+failed/i.test(t)) out.push(t);
    }
    return out;
}

async function runSuite(origin, path) {
    const started = Date.now();
    const [suite] = path.split('?');
    // The Sveg nine pushed a passing golf3d run to 609 s on a busy
    // desktop. Give its logic and shader runs headroom when Chrome is
    // competing for CPU. An explicit heavy-suite limit still wins.
    const heavyLimit = HEAVY_TIMEOUT_MS || (suite.startsWith('golf3d/') ? 1200000 : 600000);
    const timeoutMs = HEAVY_SUITES.includes(suite) ? heavyLimit : NORMAL_TIMEOUT_MS;
    try {
        const dom = await suiteDom(`${origin}/${path}`, { timeoutMs, parseSummary });
        const verdict = parseSummary(dom);
        return { path, ...verdict, failures: verdict.ok ? [] : parseFailures(dom), ms: Date.now() - started };
    } catch (err) {
        const timedOut = err.killed || /ETIMEDOUT/.test(String(err.code));
        return {
            path,
            ok: false,
            reason: timedOut
                ? `browser timed out after ${Math.round(timeoutMs / 1000)}s — the suite hung or the machine is overloaded`
                : `browser failed: ${err.message}`,
            ms: Date.now() - started,
        };
    }
}

/** Run `items` with a bounded number in flight, preserving input order. */
async function pool(items, limit, worker) {
    const results = new Array(items.length);
    let next = 0;
    await Promise.all(
        Array.from({ length: Math.min(limit, items.length) }, async () => {
            while (next < items.length) {
                const i = next++;
                results[i] = await worker(items[i]);
            }
        })
    );
    return results;
}

async function main() {
    const filters = process.argv.slice(2);
    let shard = null;
    const at = filters.indexOf('--shard');
    if (at >= 0) {
        const m = /^(\d+)\/(\d+)$/.exec(filters.splice(at, 2)[1] || '');
        shard = m && { k: Number(m[1]), n: Number(m[2]) };
        if (!shard || shard.k < 1 || shard.k > shard.n) {
            console.error('--shard needs k/n, e.g. --shard 1/8');
            process.exit(2);
        }
    }
    let suites = (await findSuites()).map((s) => s.replace(/\\/g, '/'));
    if (filters.length) suites = suites.filter((s) => filters.some((f) => s.includes(f)));

    suites = suites.flatMap((s) => PARTS[s]
        ? Array.from({ length: PARTS[s] }, (_, i) => `${s}?part=${i + 1}/${PARTS[s]}`)
        : [s]);
    // Dealt out in turn, so every machine gets some of each slow suite.
    if (shard) suites = suites.filter((_, i) => i % shard.n === shard.k - 1);

    if (!suites.length) {
        console.error(filters.length ? `No suites match ${filters.join(', ')}` : 'No suites found');
        process.exit(1);
    }

    const { origin, close } = await startServer();
    console.log(`Running ${suites.length} suite${suites.length === 1 ? '' : 's'} against ${origin}\n`);

    const active = new Map();
    let done = 0;
    const heartbeat = setInterval(() => {
        if (!active.size) return;
        const now = Date.now();
        const items = [...active.entries()]
            .map(([p, t0]) => `${p} (${Math.round((now - t0) / 1000)}s)`)
            .join(', ');
        console.log(`  ... ${done}/${suites.length} done; running: ${items}`);
    }, 20000);
    if (heartbeat.unref) heartbeat.unref();

    let results;
    try {
        const run = async (path) => {
            active.set(path, Date.now());
            try {
                const r = await runSuite(origin, path);
                done++;
                const detail = r.ok ? `${r.passed} passed` : r.reason || `${r.failed} failed, ${r.passed} passed`;
                console.log(`[${String(done).padStart(2)}/${suites.length}] ${r.ok ? 'PASS' : 'FAIL'}  ${r.path.padEnd(38)} ${detail}  (${(r.ms / 1000).toFixed(1)}s)`);
                if (!r.ok && r.failures && r.failures.length) {
                    for (const f of r.failures) console.log(`         ${f}`);
                }
                return r;
            } finally {
                active.delete(path);
            }
        };
        // SwiftShader uses multiple CPU threads even for one browser. On
        // small runners let it finish before starting the simulation suites.
        const isShader = (path) => path.startsWith(SHADER_SUITE);
        if (suites.some(isShader) && cpus <= 2 && !process.env.TEST_CONCURRENCY) {
            const first = await pool(suites.filter(isShader), 1, run);
            results = [...first, ...await pool(suites.filter((path) => !isShader(path)), CONCURRENCY, run)];
        } else {
            results = await pool(suites, CONCURRENCY, run);
        }
    } finally {
        clearInterval(heartbeat);
        await close();
    }

    let totalPassed = 0;
    let totalFailed = 0;
    for (const r of results) {
        totalPassed += r.passed || 0;
        totalFailed += r.failed || 0;
    }

    const bad = results.filter((r) => !r.ok);
    console.log(
        `\n${results.length - bad.length}/${results.length} suites green — ` +
        `${totalPassed} assertions passed${totalFailed ? `, ${totalFailed} failed` : ''}`
    );

    if (bad.length) {
        console.error(`\nRed: ${bad.map((r) => r.path).join(', ')}`);
        process.exit(1);
    }
}

// Only when run directly — parseSummary is exported, and importing it must not
// kick off a twenty-second browser run as a side effect.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
    main().catch((err) => {
        console.error(err.message || err);
        process.exit(1);
    });
}
