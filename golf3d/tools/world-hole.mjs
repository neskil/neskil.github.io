// A long hole laid by hand inside a Portals world, with the world's own things
// solid: the ground, what stands on it and its water, baked for the ball.
//
//   node golf3d/tools/world-hole.mjs cake castle        # bake these (world-holes.json)
//   node golf3d/tools/world-hole.mjs cake --fresh       # …sampling the world again
//   node golf3d/tools/world-hole.mjs cake --dry         # the plan only, nothing written
//
// Find the spot with tools/world-plan.mjs (a photograph from above with world
// coordinates), write the hole into tools/world-holes.json, bake it, and give
// it a line in portals.js (`inside`). README → "Inside the worlds" has the
// vocabulary of a spec. Sampling needs the server on 8899; the samples are kept
// in ~/.cache/rift-golf-worlds, so a second bake takes a second.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { samplePatches } from './forge-sample.mjs';

const here = dirname(fileURLToPath(import.meta.url)), args = process.argv.slice(2);
const SPECS = JSON.parse(readFileSync(join(here, 'world-holes.json'), 'utf8'));
const ids = args.filter((a) => !a.startsWith('--')), fresh = args.includes('--fresh'), dry = args.includes('--dry');
const CACHE = join(homedir(), '.cache', 'rift-golf-worlds'), BACK = 12;
mkdirSync(CACHE, { recursive: true });

let browser = null;
async function sample(id, S) {
    const dx = S.cup[0] - S.tee[0], dz = S.cup[1] - S.tee[1], yaw = S.yaw === undefined ? Math.atan2(dx, dz) : S.yaw;
    const R = { at: { x: S.tee[0], z: S.tee[1], yaw, scale: S.scale, y: S.from || 900 }, W: S.W, L: Math.ceil(Math.hypot(dx, dz) / S.scale) + S.past, back: BACK, d: 1, us: [0], turns: [0], ahead: 0, colour: true };
    const f = join(CACHE, id + '-' + createHash('sha1').update(S.world + JSON.stringify(R)).digest('hex').slice(0, 10) + '.json');
    if (!fresh && existsSync(f)) return JSON.parse(readFileSync(f, 'utf8'));
    if (!browser) {
        const { chromium } = createRequire('/opt/')('playwright');
        browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    }
    const r = await samplePatches(browser, S.world, R);
    if (r.error) throw new Error(id + ': ' + r.error);
    writeFileSync(f, JSON.stringify(r.patches[0]));
    return r.patches[0];
}

function bake(id, S, q) {
    const { nx, nz, x0, z0, scale: s } = q, n = nx * nz, c = Math.cos(q.yaw), sn = Math.sin(q.yaw);
    const X = (i) => x0 + i, Z = (k) => z0 + k;
    const each = (f) => { for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) f(k * nx + i, X(i), Z(k), i, k); };
    const toGolf = (wx, wz) => { const dx = (wx - q.ox) / s, dz = (wz - q.oz) / s; return [dx * c - dz * sn, dx * sn + dz * c]; };
    const toWorld = (gx, gz) => [q.ox + s * (gx * c + gz * sn), q.oz + s * (-gx * sn + gz * c)];
    const T = S.things, lo = T.floor !== undefined ? T.floor : Math.min(...q.h.filter((v) => v !== null));
    // The grid's zero is a tenth under the lowest ground: backdrop.mjs → sculpt takes 0 for "no ground".
    const y0 = lo - 0.1 * s, raw = q.h.map((v) => v === null ? (S.bare === undefined ? 0.1 : (S.bare - y0) / s) : Math.max(0.1, (v - y0) / s));
    /* What stands: anything over the floor, where the floor is one height, or
       over the ground as it is once everything narrower than 2 × `open` has
       been taken off it (an opening: lowest round about, then highest of those). */
    let base;
    if (T.floor !== undefined) base = raw.map(() => 0.1);
    else {
        const pass = (a, f) => {
            const row = new Array(n), out = new Array(n), r = T.open;
            each((j, x, z, i, k) => { let v = a[j]; for (let e = Math.max(0, i - r); e <= Math.min(nx - 1, i + r); e++) v = f(v, a[k * nx + e]); row[j] = v; });
            each((j, x, z, i, k) => { let v = row[j]; for (let e = Math.max(0, k - r); e <= Math.min(nz - 1, k + r); e++) v = f(v, row[e * nx + i]); out[j] = v; });
            return out;
        };
        base = pass(pass(raw, Math.min), Math.max);
    }
    const thing = raw.map((v, j) => v - base[j] > T.over ? 1 : 0);
    // `level`: [x0, z0, x1, z1] boxes that are floor whatever the sampler saw there (a courtyard).
    const inBox = (b, x, z) => x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3];
    let h = raw.slice();
    // Overhead things (a leaning stone) are played under: the ground there is the floor.
    if (T.overhead) h = h.map((v, j) => thing[j] ? base[j] : v);
    for (const b of S.level || []) {
        const v = []; each((j, x, z) => { if (inBox(b, x, z) && !thing[j]) v.push(h[j]); });
        const y = v.sort((a, e) => a - e)[v.length >> 1];
        each((j, x, z) => { if (inBox(b, x, z)) { h[j] = y; thing[j] = 0; } });
    }
    // The land is smoothed; the things on it keep their edges.
    const hard = (j) => thing[j] && !T.overhead;
    for (let p = 0; p < (S.smooth || 0); p++) {
        const b = h.slice();
        each((j, x, z, i, k) => {
            if (hard(j)) return;
            let t = h[j] * 3, m = 3;
            for (let a = -1; a <= 1; a++) for (let e = -1; e <= 1; e++) {
                const ii = i + e, kk = k + a; if (ii < 0 || kk < 0 || ii >= nx || kk >= nz) continue;
                const o = kk * nx + ii; if (!hard(o)) { t += h[o]; m++; }
            }
            b[j] = t / m;
        });
        h = b;
    }
    const at = (x, z) => h[Math.round(z - z0) * nx + Math.round(x - x0)];
    for (const [fx, fz, r0, r1] of S.flat || []) {
        const y = at(fx, fz);
        each((j, x, z) => { const r = Math.hypot(x - fx, z - fz); if (r >= r1 || hard(j)) return; const u = Math.max(0, (r - r0) / (r1 - r0)); h[j] = y + (h[j] - y) * u * u * (3 - 2 * u); });
    }
    // Water: by its colour from above, or by where it is said to lie, in the world's coordinates.
    const wet = new Array(n).fill(0);
    if (q.wet) q.wet.forEach((v, j) => { if (v) wet[j] = 1; });
    // A transparent river can leave the depth of its bed in the sample.
    // Lift submerged cells to the water surface before baking the lie.
    if (S.waterLevel !== undefined) each((j) => {
        if (q.h[j] !== null && q.h[j] <= S.waterLevel) {
            wet[j] = 1;
            h[j] = (S.waterLevel - y0) / s;
        }
    });
    if (S.wetColour) { const W = S.wetColour; q.rgb.forEach((p, j) => { if (p[0] < W.r && p[2] > W.b && p[2] > p[0] * W.br) wet[j] = 1; }); }
    for (const w of S.wetWorld || []) each((j, x, z) => {
        const [wx, wz] = toWorld(x, z);
        if (w.line) for (let e = 0; e + 3 < w.line.length; e += 2) {
            const [ax, az, bx, bz] = w.line.slice(e, e + 4), dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((wx - ax) * dx + (wz - az) * dz) / (dx * dx + dz * dz)));
            if (Math.hypot(wx - ax - dx * t, wz - az - dz * t) < w.r) wet[j] = 1;
        }
        if (w.ring && inBox(w.ring, wx, wz) && !inBox(w.but, wx, wz)) wet[j] = 1;
    });
    each((j) => { if (thing[j]) wet[j] = 0; });
    /* Hard cells (physics.collideSolid), [cell, height over the grid]: a thing
       in the grid at its own height is a post a hair under its top, so it is
       struck from the side and landed on from above; a trunk is a post on the
       ground, as tall as it stands. */
    const solid = [];
    each((j, x, z, i, k) => {
        if (hard(j)) { solid.push([j, -0.1]); return; }
        for (const b of S.solidBox || []) if (inBox(b, x, z) && thing[j]) { solid.push([j, b[4]]); return; }
        // The rim of a thing overhead is overhead too.
        if (T.overhead) for (let a = -2; a <= 2; a++) for (let e = -2; e <= 2; e++) if (thing[(k + a) * nx + i + e]) return;
        // …and what its colour gives away: [least r, g, b, most r, g, b, height], a zip's brass teeth.
        for (const p of S.solidColour || []) if (!thing[j] && [0, 1, 2].every((m) => q.rgb[j][m] >= p[m] && q.rgb[j][m] <= p[m + 3])) { solid.push([j, p[6]]); return; }
        const t = thing[j] ? 0 : S.trunks === 'low' ? (q.low && q.low[j] >= 1.5 ? Math.max(q.stood[j], q.low[j] >= 3 ? 8 : 2) : 0) : S.trunks === 'stood' ? (q.stood[j] > 0.6 ? q.stood[j] : 0) : 0;
        if (t && !wet[j]) solid.push([j, +Math.min(12, t).toFixed(1)]);
    });
    const G = { x0, z0, d: 1, nx, nz };
    // Hundredths, each as the step from the one before: a third of the size, and it zips well (portals.js → unpack).
    let last = 0; G.q = h.map((v) => { const u = Math.round(v * 100), e = u - last; last = u; return e; });
    G.solid = solid; G.things = thing.reduce((a, v, j) => { if (v && !T.overhead) a.push(j); return a; }, []);
    // …and the cells as steps too.
    last = 0; G.things = G.things.map((j) => { const e = j - last; last = j; return e; });
    G.solid = solid.filter((p) => p[1] !== -0.1);
    G.wet = wet.reduce((a, v, j) => { if (v) a.push(j); return a; }, []);
    G.at = { x: +q.ox.toFixed(2), z: +q.oz.toFixed(2), y: +y0.toFixed(3), yaw: +q.yaw.toFixed(5), scale: s };
    const cup = toGolf(...S.cup);
    console.log(`${id}: ${nx} x ${nz}, heights ${Math.min(...h).toFixed(1)} to ${Math.max(...h).toFixed(1)}, ${thing.filter(Boolean).length} cells of things, ${G.solid.length} trunks, ${G.wet.length} wet; cup ${cup.map((v) => v.toFixed(1))}`);
    if (args.includes('--map')) for (let k = nz - 1; k >= 0; k--) {
        let r = ''; for (let i = nx - 1; i >= 0; i--) { const j = k * nx + i; r += wet[j] ? '~' : thing[j] ? (T.overhead ? '=' : '#') : solid.some((p) => p[0] === j) ? 'T' : String(Math.min(9, Math.floor(h[j]))); }
        console.log(String(Z(k)).padStart(4) + ' ' + r);
    }
    return G;
}

const file = join(here, '..', 'js', 'tour-ground.js');
const got = await Promise.all((ids.length ? ids : Object.keys(SPECS)).map(async (id) => [id, await sample(id, SPECS[id])]));
if (browser) await browser.close();
for (const [id, q] of got) {
    const G = bake(id, SPECS[id], q);
    if (dry) continue;
    const text = readFileSync(file, 'utf8'), line = `    G3.TOUR_GROUND['${id}'] = ${JSON.stringify(G)};`;
    const re = new RegExp(`^    G3\\.TOUR_GROUND\\['${id}'\\] = .*$`, 'm');
    writeFileSync(file, re.test(text) ? text.replace(re, () => line) : text.replace(/\}\)\(window\.G3\);\s*$/, line + '\n})(window.G3);\n'));
}
process.exit(0);   // a page's last request can hold node open
