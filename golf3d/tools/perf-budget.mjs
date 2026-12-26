#!/usr/bin/env node
// What one frame costs, per device and hole, against the numbers kept in
// perf-baseline.json. This is how performance is tracked over time.
//
//   node golf3d/tools/perf-budget.mjs                      # every device and hole, about a minute and a half
//   node golf3d/tools/perf-budget.mjs --device android sveg:1 mariestad:1
//   node golf3d/tools/perf-budget.mjs --save               # keep what it finds as the new baseline
//   node golf3d/tools/perf-budget.mjs --rows 25 sveg:1     # …and what the draws are
//
// Counts, not milliseconds: draws, triangles, pixels and megabytes are the
// same on every machine, so a change of 3% is a change and not a busy server.
// The GPU is never asked to draw (the calls are stubbed), which is why it is
// quick. `cpu` is the page's own time for a frame on this machine: compare it
// between two runs here, never with a phone. Exits 1 when a count is more than
// a tenth over its baseline.

import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { startServer } from '../../tools/serve.mjs';
import { withPage } from '../../tools/chrome.mjs';

// Pages as the owner's devices show them: CSS size less the browser's bars.
const DEVICES = {
    android: { width: 412, height: 785, dpr: 2.625, touch: true },
    iphone: { width: 390, height: 700, dpr: 3, touch: true },
    ipad: { width: 1180, height: 820, dpr: 2, touch: true },
    pc: { width: 1920, height: 1080, dpr: 1, touch: false },
};
// Pine courses, parkland and dense ones, the two with most in the sun's map (sveg:3, bastad:7), two made-up long holes and two minis full of machines.
const HOLES = ['sveg:1', 'sveg:3', 'mariestad:1', 'bastad:7', 'landeryd:5', 'ada:7', 'tyreso:2', 'blossom:5', 'parkland:2', 'curio:5', 'cinder:4'];
const SLACK = 1.10;
const KEYS = ['draws', 'shadowDraws', 'kTris', 'shadowKTris', 'geoMB'];

const argv = process.argv.slice(2);
const take = (flag) => { const i = argv.indexOf(flag); return i < 0 ? null : argv.splice(i, 2)[1]; };
const has = (flag) => { const i = argv.indexOf(flag); if (i < 0) return false; argv.splice(i, 1); return true; };
const only = take('--device'), rows = +(take('--rows') || 0), save = has('--save');
const holes = argv.length ? argv : HOLES;
if (only && !DEVICES[only]) { console.error('Devices: ' + Object.keys(DEVICES).join(', ')); process.exit(2); }

const file = new URL('./perf-baseline.json', import.meta.url);
const baseline = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};

// Before the page's own scripts: no pixels are drawn, and once the hole is up
// the game's loop is held so that only the frames asked for are run.
const INIT = `(() => {
    const G = window.WebGL2RenderingContext && WebGL2RenderingContext.prototype;
    if (G) for (const k of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced', 'blitFramebuffer']) G[k] = () => {};
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (f) => raf((t) => { if (!window.__hold) f(t); });
})()`;

const READY = `!!(window.G3 && G3.game && G3.render && G3.render.state.ready &&
    document.getElementById('loader').classList.contains('gone'))`;

async function measure(id, n, rows) {
    window.__hold = true;
    const R = G3.render, S = R.state, gl = S.renderer, course = G3.courseById(id);
    if (!course) throw new Error('no course ' + id);
    if (!G3.clubReady(course)) await new Promise((go) => G3.loadClub(course, go));
    /* The same picture every time: Auto held at the step the device starts on,
       or it follows how busy this machine is, and one sky and one scatter of
       everything that is drawn by lot. */
    S.govTest = true;
    R.setAutoStep(S.liveCoarse ? 1 : 0);
    let seed = 7;
    Math.random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    G3.game.newRound(id, n - 1);
    const st = G3.game.state;
    const frame = () => {
        const t = performance.now();
        R.frame(1 / 60, st.world, { show: true, yaw: st.aim.yaw, power: 0, loft: 12 });
        return performance.now() - t;
    };
    // Long enough for the bag to settle and the pond's reflections to be taken.
    for (let i = 0; i < 150; i++) frame();
    const c = { draws: 0, shadowDraws: 0, tris: 0, shadowTris: 0 }, by = {};
    const was = gl.renderBufferDirect;
    gl.renderBufferDirect = function (cam, scene, g, m, o, grp) {
        const range = g.drawRange, all = (g.index || g.attributes.position || { count: 0 }).count;
        const a = Math.max(range.start, grp ? grp.start : 0);
        const b = Math.min(all, range.start + range.count, grp ? grp.start + grp.count : Infinity);
        const times = o.isInstancedMesh ? o.count : g.isInstancedBufferGeometry ? Math.min(g.instanceCount, g._maxInstanceCount || 1) : 1;
        const tris = Math.max(0, b - a) / 3 * times, shadow = !!cam.isOrthographicCamera && !!m.isMeshDepthMaterial;
        c[shadow ? 'shadowDraws' : 'draws']++;
        c[shadow ? 'shadowTris' : 'tris'] += tris;
        let p = o, name = o.name;
        while (!name && p.parent) { p = p.parent; name = p.name && p.name + '/'; }
        const k = (shadow ? 'shadow  ' : 'picture ') + (name || '-') + ' ' + m.type.replace(/^Mesh|Material$/g, '') +
            (m.map && m.map.image ? ' map' + m.map.image.width : '') + (m.transparent ? ' see-through' : '') + ' #' + (m.color ? m.color.getHexString() : '');
        (by[k] = by[k] || [0, 0])[0]++; by[k][1] += tris;
        return was.apply(this, arguments);
    };
    // The sun's map is drawn every other frame at rest: count one that has it.
    S.shadowTick = 1;
    frame();
    gl.renderBufferDirect = was;
    const times = [];
    for (let i = 0; i < 60; i++) times.push(frame());
    let bytes = 0;
    const seen = new Set();
    const add = (a) => { const arr = a && (a.array || (a.data && a.data.array)); if (arr && !seen.has(arr)) { seen.add(arr); bytes += arr.byteLength; } };
    S.scene.traverse((o) => { if (!o.geometry) return; Object.values(o.geometry.attributes).forEach(add); add(o.geometry.index); add(o.instanceMatrix); });
    const el = gl.domElement;
    return {
        draws: c.draws, shadowDraws: c.shadowDraws, kTris: Math.round(c.tris / 1000), shadowKTris: Math.round(c.shadowTris / 1000),
        geoMB: +(bytes / 1e6).toFixed(1), mpix: +(el.width * el.height / 1e6).toFixed(2), programs: gl.info.programs.length,
        cpu: +times.sort((a, b) => a - b)[30].toFixed(1),
        rows: rows ? Object.entries(by).sort((a, b) => b[1][0] - a[1][0]).slice(0, rows).map(([k, v]) => v[0] + ' draws ' + (v[1] / 1000).toFixed(1) + 'k  ' + k) : [],
    };
}

async function run(origin, name) {
    const d = DEVICES[name], [id, n] = holes[0].split(':'), out = {};
    await withPage(170000, async (page) => {
        const ask = async (expression) => {
            const r = await page.send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
            if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text);
            return r.result.value;
        };
        await page.send('Page.enable');
        await page.send('Emulation.setDeviceMetricsOverride', { width: d.width, height: d.height, deviceScaleFactor: d.dpr, mobile: d.touch });
        await page.send('Emulation.setTouchEmulationEnabled', { enabled: d.touch });
        await page.send('Page.addScriptToEvaluateOnNewDocument', { source: INIT });
        await page.goto(`${origin}/golf3d/index.html?course=${id}&hole=${n}&fly=0&demo=0&live=0&weather=clear`);
        while (!await ask(READY)) await new Promise((go) => setTimeout(go, 200));
        for (const hole of holes) {
            const [c, k] = hole.split(':');
            out[hole] = await ask(`(${measure})(${JSON.stringify(c)}, ${+k || 1}, ${rows})`);
        }
    });
    return out;
}

const server = await startServer(0);
let worse = 0;
try {
    const names = only ? [only] : Object.keys(DEVICES), found = {};
    // Two browsers at a time: each compiles a hundred shaders on this machine's cores.
    for (let i = 0; i < names.length; i += 2) {
        await Promise.all(names.slice(i, i + 2).map(async (name) => { found[name] = await run(server.origin, name); }));
    }
    for (const name of names) {
        console.log('\n' + name + '\n  ' + ['hole'.padEnd(14), 'draws', '+shadow', 'k tris', '+shadow', 'geo MB', 'Mpix', 'progs', 'cpu ms'].map((s, i) => i ? s.padStart(8) : s).join(''));
        for (const hole of holes) {
            const m = found[name][hole], b = (baseline[name] || {})[hole];
            console.log('  ' + hole.padEnd(14) + [m.draws, m.shadowDraws, m.kTris, m.shadowKTris, m.geoMB, m.mpix, m.programs, m.cpu].map((v) => String(v).padStart(8)).join(''));
            m.rows.forEach((r) => console.log('      ' + r));
            for (const k of KEYS) {
                if (!b || !b[k] || Math.abs(m[k] / b[k] - 1) < 0.02) continue;
                const over = m[k] > b[k] * SLACK;
                if (over) worse++;
                console.log(`      ${over ? '✗' : '·'} ${k} ${b[k]} → ${m[k]} (${m[k] > b[k] ? '+' : ''}${Math.round((m[k] / b[k] - 1) * 100)}%)`);
            }
            if (save) (baseline[name] = baseline[name] || {})[hole] = Object.fromEntries([...KEYS, 'mpix'].map((k) => [k, m[k]]));
        }
    }
    if (save) { writeFileSync(file, JSON.stringify(baseline, null, 1) + '\n'); console.log('\nSaved as the baseline.'); }
    else if (worse) { console.log(`\n✗ ${worse} counts more than a tenth over the baseline. Cut them, or --save and say why in REFACTOR.md.`); process.exitCode = 1; }
    else console.log('\n✓ Nothing more than a tenth over the baseline.');
} finally {
    await server.close();
}
