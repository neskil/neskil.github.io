#!/usr/bin/env node
// Multi-scenario performance profiler for Rift Golf (golf3d).
//
//   node golf3d/tools/perf-profile.mjs                  # full Node + browser WebGL suite
//   node golf3d/tools/perf-profile.mjs --cpu-only       # pure Node VM benchmarks only
//   node golf3d/tools/perf-profile.mjs --json /tmp/p.json
//
// Simulates real load-time freezes and gameplay stress situations:
//   1. Cold JS script parse/eval & eager course construction cost
//   2. Lazy course / real-club estate materialization cost
//   3. Physics hot paths: trajectory preview sweeps, multi-ball flights,
//      dune-field & laser-grid surface lookups, moving-machine wall collisions
//   4. Minimap pixel rasterization across classic, dune, estate & portal holes
//   5. Browser cold boot: loader stages, texture generation, shader warmPrograms,
//      LongTask (>50 ms) main-thread freezes
//   6. Hole & theme transitions (same-theme vs cross-theme vs estate vs real club)
//   7. Frame-time stress simulations (JS CPU ms p50/p95/max, draw calls, tris):
//      - Heavy woods & shared estate flyover/pan (Lyngvik, Blossom 5, Sveg 1)
//      - Continuous aim-preview dragging on moving-machine & long holes
//      - Ball flight + bunker/water/rough particle FX bursts
//      - Opening the Course Picker & rasterizing hole plans
//      - Live Portals World Tour backdrop prepare & dual-renderer frames

import { readFileSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import vm from 'node:vm';
import { startServer } from '../../tools/serve.mjs';
import { findChrome } from '../../tools/chrome.mjs';

const args = process.argv.slice(2);
const cpuOnly = args.includes('--cpu-only');
const jsonIdx = args.indexOf('--json');
const jsonOut = jsonIdx >= 0 ? args[jsonIdx + 1] : '';

const root = new URL('../', import.meta.url);
const read = (p) => readFileSync(new URL(p, root), 'utf8');

function stats(arr) {
    if (!arr.length) return { n: 0, mean: 0, p50: 0, p95: 0, max: 0, sum: 0 };
    const s = [...arr].sort((a, b) => a - b);
    const sum = s.reduce((a, b) => a + b, 0);
    const pick = (q) => s[Math.min(s.length - 1, Math.floor(s.length * q))];
    return {
        n: s.length,
        mean: +(sum / s.length).toFixed(3),
        p50: +pick(0.5).toFixed(3),
        p95: +pick(0.95).toFixed(3),
        max: +s[s.length - 1].toFixed(3),
        sum: +sum.toFixed(2)
    };
}

function createGolfVm(loadClubs = false) {
    const ctx = vm.createContext({ console, performance, atob, setTimeout, clearTimeout });
    ctx.window = ctx;
    vm.runInContext('const Math = globalThis.Math; const G3 = window.G3 = {};', ctx);
    const scriptTimes = {};
    const baseScripts = [
        'config', 'themes', 'physics', 'courses', 'tour-ground', 'clubs',
        'portals', 'portal-worlds', 'endless', 'forge-maps', 'forge',
        'swing', 'flyover', 'bot'
    ];
    const clubScripts = loadClubs
        ? ['sveg-ground', 'tyreso-ground', 'club-bastad', 'club-falsterbo']
        : [];
    // Insert ground scripts before courses/portals if requested so real courses can build.
    const list = loadClubs
        ? ['config', 'themes', 'physics', 'sveg-ground', 'tyreso-ground',
           'courses', 'tour-ground', 'clubs', 'club-bastad', 'club-falsterbo',
           'portals', 'portal-worlds', 'endless', 'forge-maps', 'forge',
           'swing', 'flyover', 'bot']
        : baseScripts;

    for (const name of list) {
        const path = `js/${name}.js`;
        const code = read(path);
        const t0 = performance.now();
        vm.runInContext(code, ctx, { filename: path });
        scriptTimes[name] = +(performance.now() - t0).toFixed(2);
    }
    // Minimal canvas stub for minimap.render pixel benchmarking in pure Node
    const noop = () => {};
    const ctx2d = new Proxy({
        createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) })
    }, {
        get(target, prop) {
            return prop in target ? target[prop] : noop;
        }
    });
    ctx.document = {
        createElement(tag) {
            if (tag !== 'canvas') return {};
            return { width: 0, height: 0, style: {}, getContext: () => ctx2d };
        }
    };
    const mmCode = read('js/minimap.js');
    const tMm = performance.now();
    vm.runInContext(mmCode, ctx, { filename: 'js/minimap.js' });
    scriptTimes.minimap = +(performance.now() - tMm).toFixed(2);
    return { ctx, G3: ctx.G3, scriptTimes };
}

function runCpuBenchmarks() {
    console.log('\n=== 1. Cold Script Evaluation (Node VM, Boot Path) ===');
    // Average over 3 fresh VM boots to reduce JIT noise
    const bootRuns = [];
    for (let r = 0; r < 3; r++) bootRuns.push(createGolfVm(false).scriptTimes);
    const bootAvg = {};
    let bootTotal = 0;
    for (const k of Object.keys(bootRuns[0])) {
        const avg = +(bootRuns.reduce((s, x) => s + x[k], 0) / bootRuns.length).toFixed(2);
        bootAvg[k] = avg;
        bootTotal += avg;
    }
    bootAvg.total = +bootTotal.toFixed(2);
    for (const [k, ms] of Object.entries(bootAvg)) {
        if (ms >= 1.5 || k === 'total') console.log(`  ${k.padEnd(18)} ${String(ms.toFixed(2)).padStart(7)} ms`);
    }

    console.log('\n=== 2. Course Materialization / First-Access Freeze ===');
    const { G3 } = createGolfVm(true);
    const materializeTargets = [
        'seaside', 'parkland', 'whinstone', 'blossom', 'clockwork', 'curio',
        'lyngvik', 'hakone', 'sveg', 'tyreso', 'bastad', 'portals'
    ];
    const courseBuildMs = {};
    for (const id of materializeTargets) {
        const t0 = performance.now();
        const c = G3.courseById(id);
        const n = c && c.holes ? c.holes.length : 0;
        const ms = +(performance.now() - t0).toFixed(2);
        courseBuildMs[id] = { holes: n, ms };
        console.log(`  ${id.padEnd(22)} (${n} holes) ${String(ms.toFixed(2)).padStart(7)} ms`);
    }

    console.log('\n=== 3. Physics, Aim Preview & Flight Stress ===');
    const P = G3.physics;
    const holeCases = [
        ['parkland:2', G3.courseById('parkland').holes[1]],
        ['blossom:5', G3.courseById('blossom').holes[4]],
        ['whinstone:3', G3.courseById('whinstone').holes[2]],
        ['lyngvik:2', G3.courseById('lyngvik').holes[1]],
        ['sveg:1', G3.courseById('sveg').holes[0]],
        ['bastad:1', G3.courseById('bastad').holes[0]],
        ['clockwork:4', G3.courseById('clockwork').holes[3]],
        ['parlour:5', G3.courseById('parlour').holes[4]],
        ['world:table', G3.portals.byId('table').hole]
    ];

    const physicsResults = {};
    for (const [label, hole] of holeCases) {
        const bag = G3.bagFor(hole);
        const club = bag.find((c) => c.id === 'driver') || bag.find((c) => c.id === 'mallet') || bag[0];
        const aimAt = hole.aim || hole.cup;
        const baseYaw = Math.atan2(aimAt.x - hole.tee.x, aimAt.z - hole.tee.z);

        // A: 60-frame continuous aim-drag preview sweep
        const w0 = P.createWorld(hole, { x: hole.tee.x, z: hole.tee.z }, 0);
        const previewSamples = [];
        for (let f = 0; f < 60; f++) {
            w0.time = f / 60;
            const yaw = baseYaw + Math.sin(f * 0.1) * 0.35;
            const pwr = club.power * (0.55 + 0.45 * ((f % 20) / 20));
            const t0 = performance.now();
            P.previewPath(w0, yaw, pwr, club.loft, hole.longGame ? 2.6 : 1.0, club.bite || 0, 0, false);
            previewSamples.push(performance.now() - t0);
        }

        // B: 24 full-shot flights to rest across a fan of angles
        const flightSamples = [];
        for (let s = 0; s < 24; s++) {
            const w = P.createWorld(hole, { x: hole.tee.x, z: hole.tee.z }, s * 0.2);
            const yaw = baseYaw + ((s / 23) - 0.5) * 0.5;
            const t0 = performance.now();
            P.launch(w, yaw, club.power * 0.92, club.loft, club.bite || 0);
            P.settle(w, 10, 1 / 60);
            flightSamples.push(performance.now() - t0);
        }

        const pr = stats(previewSamples);
        const fl = stats(flightSamples);
        physicsResults[label] = { previewMs: pr, flightMs: fl };
        console.log(
            `  ${label.padEnd(14)} preview 60f: mean=${pr.mean.toFixed(3)}ms p95=${pr.p95.toFixed(3)}ms sum=${pr.sum.toFixed(1)}ms | ` +
            `settle 24x: mean=${fl.mean.toFixed(3)}ms max=${fl.max.toFixed(2)}ms`
        );
    }

    console.log('\n=== 4. Minimap Rasterization (Picker Thumbnail Cost, 180x120) ===');
    const minimapResults = {};
    let mmSum = 0;
    for (const [label, hole] of holeCases) {
        const t0 = performance.now();
        G3.minimap.render(hole, 180, 120, hole.theme || 'parkland');
        const ms = +(performance.now() - t0).toFixed(2);
        minimapResults[label] = ms;
        mmSum += ms;
        console.log(`  ${label.padEnd(14)} ${String(ms.toFixed(2)).padStart(7)} ms`);
    }
    console.log(`  ${'TOTAL (9 plans)'.padEnd(14)} ${String(mmSum.toFixed(2)).padStart(7)} ms`);

    console.log('\n=== 5. Caddie Bot Search (Autoplay / Stuck Check) ===');
    const botResults = {};
    for (const [label, hole] of [['seaside:3', G3.courseById('seaside').holes[2]], ['parkland:2', G3.courseById('parkland').holes[1]], ['sveg:1', G3.courseById('sveg').holes[0]]]) {
        const bag = G3.bagFor(hole);
        const t0 = performance.now();
        G3.bot.bestShot(hole, { x: hole.tee.x, y: hole.tee.y || 0, z: hole.tee.z }, 0, bag, { fan: 12 });
        const ms = +(performance.now() - t0).toFixed(2);
        botResults[label] = ms;
        console.log(`  ${label.padEnd(14)} ${String(ms.toFixed(2)).padStart(7)} ms`);
    }

    return { bootAvg, courseBuildMs, physicsResults, minimapResults, botResults };
}

const CHROME_FLAGS = [
    '--headless=new', '--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu',
    '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader',
    '--hide-scrollbars', '--mute-audio', '--autoplay-policy=no-user-gesture-required',
    '--no-first-run', '--disable-extensions', '--disable-background-networking',
    '--disable-component-update', '--disable-default-apps', '--disable-sync',
    '--metrics-recording-only', '--window-size=412,915'
];

async function withCdpPage(timeoutMs, fn) {
    const browser = spawn(findChrome(), [...CHROME_FLAGS, '--remote-debugging-pipe', 'about:blank'], {
        windowsHide: true,
        stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe']
    });
    const input = browser.stdio[3], output = browser.stdio[4];
    let seq = 0, buf = '', rejectRun;
    const pending = new Map(), handlers = new Map();
    const stopped = new Promise((_, reject) => { rejectRun = reject; });
    browser.on('error', rejectRun);
    browser.once('exit', (code) => rejectRun(new Error('Chrome exited (' + code + ')')));
    output.setEncoding('utf8');
    output.on('data', (chunk) => {
        buf += chunk;
        let pos;
        while ((pos = buf.indexOf('\0')) >= 0) {
            const msg = JSON.parse(buf.slice(0, pos));
            buf = buf.slice(pos + 1);
            if (msg.method) handlers.get(msg.method)?.(msg.params);
            const cb = pending.get(msg.id);
            if (!cb) continue;
            pending.delete(msg.id);
            if (msg.error) cb({ __err: msg.error.message });
            else cb(msg.result);
        }
    });
    function send(method, params, sessionId) {
        return new Promise((resolve, reject) => {
            const id = ++seq;
            pending.set(id, (res) => {
                if (res && res.__err) reject(new Error(res.__err));
                else resolve(res);
            });
            input.write(JSON.stringify({ id, method, params, sessionId }) + '\0');
        });
    }
    const timer = setTimeout(() => rejectRun(new Error('CDP timeout')), timeoutMs);
    try {
        return await Promise.race([
            (async () => {
                const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
                const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
                await send('Page.enable', {}, sessionId);
                await send('Runtime.enable', {}, sessionId);
                return fn({
                    send: (m, p = {}) => send(m, p, sessionId),
                    goto: (url) => send('Page.navigate', { url }, sessionId),
                    evalJson: async (expr) => {
                        const r = await send('Runtime.evaluate', {
                            expression: expr,
                            awaitPromise: true,
                            returnByValue: true
                        }, sessionId);
                        if (r.exceptionDetails) {
                            throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
                        }
                        return r.result.value;
                    }
                });
            })(),
            stopped
        ]);
    } finally {
        clearTimeout(timer);
        browser.kill();
    }
}

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

// Injected before any script runs on the page to capture LongTasks, loadStages,
// texture builds, buildHole sub-phases, and frame timings cleanly.
const INIT_PROBE = `
window.__PERF = {
    navStart: performance.now(),
    dclMs: 0,
    firstFrameMs: 0,
    longTasks: [],
    stages: [],
    buildHoles: [],
    texSurfaces: []
};
document.addEventListener('DOMContentLoaded', function () {
    window.__PERF.dclMs = performance.now();
}, { once: true });
try {
    new PerformanceObserver(function (list) {
        list.getEntries().forEach(function (e) {
            window.__PERF.longTasks.push({ start: +e.startTime.toFixed(1), dur: +e.duration.toFixed(1) });
        });
    }).observe({ entryTypes: ['longtask'] });
} catch (e) {}
`;

async function runBrowserBenchmarks() {
    const { origin, close } = await startServer(0);
    try {
        console.log('\n=== 6. Browser Cold Boot, Hole Transitions & Gameplay Stress ===');
        return await withCdpPage(240000, async (page) => {
            await page.send('Page.addScriptToEvaluateOnNewDocument', { source: INIT_PROBE });
            const bootUrl = `${origin}/golf3d/index.html?course=parkland&hole=2&fly=0&demo=0&live=0`;
            await page.goto(bootUrl);

            // Wait until loader is gone and first frame has rendered
            for (let i = 0; i < 400; i++) {
                const ready = await page.evalJson(`Boolean(
                    window.G3 && G3.game && G3.render && G3.render.state.ready &&
                    document.getElementById('loader') &&
                    document.getElementById('loader').classList.contains('gone')
                )`);
                if (ready) break;
                await pause(50);
            }

            // Install method wrappers for subsequent transitions & frame scenarios
            const coldBoot = await page.evalJson(`(function () {
                const nav = performance.getEntriesByType('navigation')[0];
                const R = G3.render, RS = R.state;
                const origSurfaces = G3.textures.surfaces;
                G3.textures.surfaces = function (th) {
                    const t0 = performance.now();
                    const out = origSurfaces.apply(this, arguments);
                    window.__PERF.texSurfaces.push({ ms: +(performance.now() - t0).toFixed(2) });
                    return out;
                };
                const origBuild = R.buildHole;
                R.buildHole = function (hole, themeName) {
                    const t0 = performance.now();
                    const out = origBuild.apply(this, arguments);
                    window.__PERF.buildHoles.push({
                        hole: hole && hole.name,
                        theme: themeName,
                        ms: +(performance.now() - t0).toFixed(2),
                        warmMs: +(RS.warmMs || 0).toFixed(2),
                        programs: RS.renderer.info.programs ? RS.renderer.info.programs.length : 0
                    });
                    return out;
                };
                return {
                    dclMs: +window.__PERF.dclMs.toFixed(1),
                    domInteractive: nav ? +nav.domInteractive.toFixed(1) : 0,
                    loadEventEnd: nav ? +nav.loadEventEnd.toFixed(1) : 0,
                    warmMs: +(RS.warmMs || 0).toFixed(1),
                    programs: RS.renderer.info.programs ? RS.renderer.info.programs.length : 0,
                    calls: RS.renderer.info.render.calls,
                    triangles: RS.renderer.info.render.triangles,
                    geometries: RS.renderer.info.memory.geometries,
                    textures: RS.renderer.info.memory.textures,
                    longTasks: window.__PERF.longTasks.slice()
                };
            })()`);

            const ltSum = coldBoot.longTasks.reduce((s, x) => s + x.dur, 0);
            const ltMax = coldBoot.longTasks.reduce((m, x) => Math.max(m, x.dur), 0);
            console.log(
                `  Cold boot (parkland:2): DCL=${coldBoot.dclMs}ms warmPrograms=${coldBoot.warmMs}ms ` +
                `programs=${coldBoot.programs} calls=${coldBoot.calls} tris=${coldBoot.triangles}`
            );
            console.log(
                `  Boot LongTasks (>50ms): count=${coldBoot.longTasks.length} max=${ltMax.toFixed(1)}ms sum=${ltSum.toFixed(1)}ms ` +
                `[geoms=${coldBoot.geometries}, tex=${coldBoot.textures}]`
            );

            // Scenario A: Hole & Theme & Club Transitions (one step per eval so progress streams)
            console.log('\n  --- Hole & Course Transition Freezes ---');
            const transitionSteps = [
                { label: 'same-course H2->H3 (parkland:3)', course: 'parkland', hole: 2 },
                { label: 'cross-theme mini (clockwork:4)', course: 'clockwork', hole: 3 },
                { label: 'cross-theme heavy trees (blossom:5)', course: 'blossom', hole: 4 },
                { label: 'return visited theme (parkland:5)', course: 'parkland', hole: 4 },
                { label: 'shared 6-hole estate (lyngvik:2)', course: 'lyngvik', hole: 1 },
                { label: 'same estate next hole (lyngvik:3)', course: 'lyngvik', hole: 2 },
                { label: 'real club fetch+build (sveg:1)', course: 'sveg', hole: 0 },
                { label: 'real club next hole (sveg:2)', course: 'sveg', hole: 1 },
                { label: 'auto club fetch+build (bastad:1)', course: 'bastad', hole: 0 }
            ];
            const transitions = [];
            for (const st of transitionSteps) {
                const t = await page.evalJson(`(async function () {
                    const st = ${JSON.stringify(st)};
                    const R = G3.render, RS = R.state;
                    window.__PERF.texSurfaces.length = 0;
                    window.__PERF.buildHoles.length = 0;
                    const tFetch0 = performance.now();
                    const c = G3.courseById(st.course);
                    if (!G3.clubReady(c)) {
                        await new Promise((go) => G3.loadClub(c, go));
                    }
                    const fetchMs = +(performance.now() - tFetch0).toFixed(2);
                    const tSync0 = performance.now();
                    G3.game.newRound(st.course, st.hole);
                    const syncFreezeMs = +(performance.now() - tSync0).toFixed(2);
                    const bh = window.__PERF.buildHoles[window.__PERF.buildHoles.length - 1] || {};
                    const texMs = +window.__PERF.texSurfaces.reduce((s, x) => s + x.ms, 0).toFixed(2);
                    const w = G3.game.state.world;
                    const tFrame0 = performance.now();
                    R.frame(1 / 60, w, { show: true, yaw: G3.game.state.aim.yaw, power: 0, loft: 12 });
                    const firstFrameMs = +(performance.now() - tFrame0).toFixed(2);
                    return {
                        label: st.label,
                        fetchMs,
                        syncFreezeMs,
                        buildHoleMs: bh.ms || 0,
                        texMs,
                        warmMs: bh.warmMs || 0,
                        firstFrameMs,
                        calls: RS.renderer.info.render.calls,
                        triangles: RS.renderer.info.render.triangles,
                        geometries: RS.renderer.info.memory.geometries,
                        textures: RS.renderer.info.memory.textures
                    };
                })()`);
                transitions.push(t);
                console.log(
                    `  ${t.label.padEnd(36)} syncFreeze=${String(t.syncFreezeMs.toFixed(1)).padStart(6)}ms ` +
                    `(build=${t.buildHoleMs.toFixed(1)}ms tex=${t.texMs.toFixed(1)}ms warm=${t.warmMs.toFixed(1)}ms fetch=${t.fetchMs.toFixed(1)}ms) ` +
                    `calls=${String(t.calls).padStart(3)} tris=${t.triangles}`
                );
            }

            // Scenario B: Gameplay Frame Stress Simulations
            // Temporarily stub renderer.render inside the tight JS loop (after 1 real frame)
            // so we get clean, repeatable JS frame CPU timings (aim preview, physics,
            // foliage/grass LOD, movers, FX) without spending 60s in SwiftShader rasterizer.
            const frameScenarios = await page.evalJson(`(async function () {
                const R = G3.render, RS = R.state, P = G3.physics;
                const realRender = RS.renderer.render.bind(RS.renderer);

                function runFrames(courseId, holeIdx, frames, setupFn, stepFn) {
                    G3.game.newRound(courseId, holeIdx);
                    const st = G3.game.state;
                    if (setupFn) setupFn(st);
                    // One real GL render so calls/triangles are measured accurately
                    stepFn(st, 0);
                    const calls = RS.renderer.info.render.calls;
                    const triangles = RS.renderer.info.render.triangles;
                    // Measure pure JS CPU time across the remaining frames
                    RS.renderer.render = function () {};
                    const jsOnly = [];
                    for (let f = 1; f <= frames; f++) {
                        const t0 = performance.now();
                        stepFn(st, f);
                        jsOnly.push(performance.now() - t0);
                    }
                    RS.renderer.render = realRender;
                    return { jsMs: jsOnly, calls, triangles };
                }

                const out = {};

                // 1. Heavy estate panning + foliage sway (Lyngvik H2)
                out.estatePan_lyngvik2 = runFrames('lyngvik', 1, 60, null, (st, f) => {
                    const yaw = st.aim.yaw + Math.sin(f * 0.14) * 0.8;
                    RS.cam.yaw = yaw;
                    R.frame(1 / 60, st.world, { show: true, yaw, power: 0, loft: 12, club: 'driver' });
                });

                // 2. Heavy cherry-blossom woods + aim drag preview (Blossom H5)
                out.aimDrag_blossom5 = runFrames('blossom', 4, 60, null, (st, f) => {
                    const yaw = st.aim.yaw + (f - 30) * 0.015;
                    const power = 18 + (f % 15) * 1.4;
                    RS.cam.yaw = yaw;
                    R.frame(1 / 60, st.world, { show: true, yaw, power, loft: 12, over: (f % 10) * 0.05, club: 'driver' });
                });

                // 3. Moving machines + continuous aim prediction (Clockwork H4)
                out.movingMachines_clockwork4 = runFrames('clockwork', 3, 60, null, (st, f) => {
                    st.world.time += 1 / 60;
                    const yaw = st.aim.yaw + Math.sin(f * 0.09) * 0.25;
                    R.frame(1 / 60, st.world, { show: true, yaw, power: 15, loft: 0, club: 'mallet' });
                });

                // 4. Real laser-scan course drive flight + sand/grass FX (Sveg H1)
                out.realDriveFlight_sveg1 = runFrames('sveg', 0, 60, (st) => {
                    P.launch(st.world, st.aim.yaw, st.club.power * 0.95, st.club.loft, st.club.bite || 0);
                    if (G3.groundfx && G3.groundfx.strike) {
                        G3.groundfx.strike(st.world.ball.x, st.world.ball.y, st.world.ball.z, st.aim.yaw, 'fairway', 1, st.world.hole);
                    }
                }, (st) => {
                    const ev = P.advance(st.world, 1 / 60, {});
                    if (ev.bounced && G3.groundfx && G3.groundfx.bounce) {
                        G3.groundfx.bounce(st.world.ball.x, st.world.ball.y, st.world.ball.z, 6, 'rough', st.world.hole);
                    }
                    R.frame(1 / 60, st.world, { show: false, yaw: st.aim.yaw, power: 0, loft: 12, club: 'driver' });
                });

                // 5. Course picker open & tab switch (Mini golf -> Long game)
                const tMenu0 = performance.now();
                document.getElementById('btn-courses').click();
                const openClickMs = +(performance.now() - tMenu0).toFixed(2);
                await new Promise((r) => setTimeout(r, 80));
                const tTab0 = performance.now();
                const longTab = document.querySelector('[data-tab="long"]');
                if (longTab) longTab.click();
                const switchTabMs = +(performance.now() - tTab0).toFixed(2);
                await new Promise((r) => setTimeout(r, 200));
                const plansDrawn = document.querySelectorAll('#menu canvas[data-course]').length;

                return {
                    scenarios: out,
                    picker: { openClickMs, switchTabMs, plansCanvasCount: plansDrawn }
                };
            })()`);

            console.log('\n  --- Frame Stress Scenarios (60 frames JS CPU + Draw Calls) ---');
            const summarizedScenarios = {};
            for (const [name, data] of Object.entries(frameScenarios.scenarios)) {
                const js = stats(data.jsMs);
                summarizedScenarios[name] = { js, calls: data.calls, triangles: data.triangles };
                console.log(
                    `  ${name.padEnd(28)} JS: p50=${js.p50.toFixed(2)}ms p95=${js.p95.toFixed(2)}ms max=${js.max.toFixed(2)}ms | ` +
                    `calls=${String(data.calls).padStart(3)} tris=${data.triangles}`
                );
            }
            console.log(
                `  Course Picker UI: openClick=${frameScenarios.picker.openClickMs}ms ` +
                `longTabClick=${frameScenarios.picker.switchTabMs}ms canvases=${frameScenarios.picker.plansCanvasCount}`
            );

            return {
                coldBoot,
                transitions,
                scenarios: summarizedScenarios,
                picker: frameScenarios.picker
            };
        });
    } finally {
        await close();
    }
}

async function main() {
    const t0 = performance.now();
    const cpu = runCpuBenchmarks();
    const browser = cpuOnly ? null : await runBrowserBenchmarks();
    const report = {
        timestamp: new Date().toISOString(),
        elapsedSec: +((performance.now() - t0) / 1000).toFixed(2),
        cpu,
        browser
    };
    if (jsonOut) {
        writeFileSync(jsonOut, JSON.stringify(report, null, 2));
        console.log(`\nSaved JSON report to ${jsonOut}`);
    }
    console.log(`\nCompleted profiling suite in ${report.elapsedSec}s.`);
}

main().catch((err) => {
    console.error(err);
    process.exit(1);
});
