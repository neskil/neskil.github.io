#!/usr/bin/env node
// Bake Svegs GK from Lantmäteriet's laser scan (laser-forest/data/byvallen.bin)
// directly into the game's true surveyed frame — no warp, no stretching.
//
//   node golf3d/tools/bake-sveg.mjs [--exag 2.5] [--talus 1.125] [--smooth 0.35] [--step 0.5]
//                                   [--report] [--dry] [--viz path.png]
//
// Reads laser-forest/data/byvallen.bin (already power-line-free from
// tools/bake-byvallen.mjs) and golf3d/tools/traces/sveg-tees.json (the tees and
// the 1 m ground round them), so the bake is reproducible from the repo alone.
// The horizon (tools/bake-horizon.py) is carried over from the file it writes.
// Writes golf3d/js/sveg-ground.js with:
//   - G3.SVEG_GROUND: 0.5-unit height grid (base64 Uint16 -> Float32Array at load),
//     heights at 2.5× true proportion, greens graded & tees levelled, slopes eased,
//     outer ~25 units faded smoothly to 0 to meet the surround.
//   - G3.SVEG_DATA:
//       canopy:    2-unit canopy-cover grid (base64 Uint8, 0..255) driving the
//                  tallhed forest-floor shader in shaders.js.
//       fairways:  greedy inscribed discs [[cx, cz, r], ...] covering the laser-
//                  strength mown corridors.
//       bunkers:   [[holeIdx, cx, cz, rx, rz], ...] dark open ovals beside greens
//                  and fairways, matched against the surveyed course.
//       trees:     packed [x, z, h, species(0=pine,1=birch), crown] from the
//                  real scan, true height (no 2.5×), clear of pads/lanes.
//       holes:     true surveyed tee/green centres in the new frame.
//       red:       red tee mat on hole 2.
//       assets:    spline-mapped old buildings, posts, pylons, bales, hedges,
//                  fence boxes, ditch, swale, footbridges, and dogleg aims
//                  (also printed cleanly with --dump-assets for courses.js).

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { deflateSync } from 'node:zlib';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const require = createRequire(import.meta.url);
const B = require(join(root, 'laser-forest', 'js', 'byvallen.js'));

const args = process.argv.slice(2);
function opt(name, def) { const i = args.indexOf('--' + name); return i < 0 ? def : Number(args[i + 1]); }
function strOpt(name) { const i = args.indexOf('--' + name); return i < 0 ? null : args[i + 1]; }
const EXAG = opt('exag', 2.5);
const STEP = opt('step', 0.5);
/* The steepest rough, in baked (EXAG) units per unit, and how much of the
   3×3 smoothing pass is kept. Both were set when the course was played at
   2.5× height: TALUS 0.5 is a true grade of 0.2, which planed every bank and
   crease steeper than that, and the full pass blurred what was left. Played
   at true height (G3.realRelief, v1.417.0) the rough holds to 0.55
   (CONFIG.REAL_HOLD), so since v1.428.0 the rough may reach a true 0.45 and
   only a third of the blur is kept. Fairway, green and tee limits below are
   unchanged. */
const TALUS = opt('talus', 1.125);
const SMOOTH = opt('smooth', 0.35);
const LONG_M = 5.5;
// Greens follow the scan (owner, 2026-12-16). A pocket POCKET units round each
// pin follows the local plane up to 1.6% and eases over POCKET_EASE. The rest
// of the putting surface keeps its fall, held to GREEN_GRADE, and the bank
// round it is the scan's. Mown ground is held to MOWN_GRADE. Both stay under
// CONFIG.REAL_HOLD (green 0.3, fairway 0.42) with the diagonal and the
// interpolation. CUP_OFF is each pin's offset from its green, as courses.js.
const CUP_OFF = [[1, -1.1], [0.7, 0.9], [-1.1, 0.9], [-1.1, -0.9], [0.8, -0.8], [1.1, 1], [-1.1, -0.8], [-1.1, 1], [-0.9, -0.8]];
// Grades in baked (EXAG) units: divide by EXAG for the true grade. MOWN_GRADE
// was 0.24 (a true 0.096) while the course was played at 2.5× height; at true
// height (v1.428.0) a fairway may fall a true 0.18, under REAL_HOLD.fairway.
const POCKET = 1.9, POCKET_EASE = 1.2, GREEN_GRADE = 0.2, MOWN_GRADE = opt('mown', 0.45);
const REPORT = args.includes('--report');
const DRY = args.includes('--dry');
const DUMP_ASSETS = args.includes('--dump-assets');
const VIZ = strOpt('viz');

// ---- The true surveyed frame (no warp) -------------------------------------
// Tee 1 (N 6876750, E 471859) sits at game (3, 0) with hole 1 along +x;
// right-handed (+z is right when facing +x). Green 1 lands at (54.69, 0).
const N0 = B.HOLES[0].tee[0], E0 = B.HOLES[0].tee[1];
const dN1 = B.HOLES[0].green[0] - N0, dE1 = B.HOLES[0].green[1] - E0;
const L1 = Math.hypot(dN1, dE1);
const COS = dN1 / L1, SIN = -dE1 / L1; // 0.92504189, 0.37986511

export function toGame(N, E) {
    const dN = N - N0, dE = E - E0;
    return [3 + (COS * dN - SIN * dE) / LONG_M, (SIN * dN + COS * dE) / LONG_M];
}
export function toReal(x, z) {
    const dx = (x - 3) * LONG_M, dz = z * LONG_M;
    return [N0 + COS * dx + SIN * dz, E0 - SIN * dx + COS * dz];
}

// ---- Old hand-built layout (at 0518a00f / e489e618) for spline prior -------
const OLD_HOLES = [
    { tee: [3, 0],       green: [54.7, 0, 3.6, 3.8] },
    { tee: [61.3, -1.7], green: [71.2, 15.45, 3.1, 3.2] },
    { tee: [78.4, 13.7], green: [77, 108.5, 3.5, 3.9] },
    { tee: [66.5, 108],  green: [70.5, 51.8, 3.6, 3.8] },
    { tee: [60.3, 52.8], green: [58.5, 25.5, 3.2, 3.5] },
    { tee: [47, 16.5],   green: [46.5, 94, 3.5, 4.1] },
    { tee: [44, 78.6],   green: [21.7, 20.5, 3.7, 3.5] },
    { tee: [22, 29],     green: [32.2, 79.8, 3.4, 3.8] },
    { tee: [21.7, 75.5], green: [4.5, 15.8, 3.8, 3.6] }
];

// New true surveyed holes (same green radii as surveyed, true tee & green centres).
const NEW_HOLES = B.HOLES.map((h, i) => {
    const t = toGame(h.tee[0], h.tee[1]);
    const g = toGame(h.green[0], h.green[1]);
    return {
        n: h.n, par: h.par,
        tee: [round2(t[0]), round2(t[1])],
        green: [round2(g[0]), round2(g[1]), OLD_HOLES[i].green[2], OLD_HOLES[i].green[3]]
    };
});

function round2(v) { return Math.round(v * 100) / 100; }

// Thin-plate spline: old game (x, z) -> new game (x, z), fit on the 18
// tee/green pairs. Used ONLY at bake time to project the fairway corridor prior
// and old hand-placed assets into the true surveyed frame.
const ctrl = [];
OLD_HOLES.forEach((o, i) => {
    const n = NEW_HOLES[i];
    ctrl.push({ ox: o.tee[0], oz: o.tee[1], nx: n.tee[0], nz: n.tee[1] });
    ctrl.push({ ox: o.green[0], oz: o.green[1], nx: n.green[0], nz: n.green[1] });
});
function U(r2) { return r2 < 1e-12 ? 0 : 0.5 * r2 * Math.log(r2); }
function solve(A, b) {
    const n = b.length, M = A.map((r, i) => r.concat([b[i]]));
    for (let c = 0; c < n; c++) {
        let p = c;
        for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
        [M[c], M[p]] = [M[p], M[c]];
        for (let r = 0; r < n; r++) {
            if (r === c) continue;
            const f = M[r][c] / M[c][c];
            for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k];
        }
    }
    return M.map((r, i) => r[n] / r[i]);
}
function fitTPS(fromX, fromZ, toKey) {
    const n = ctrl.length, A = [], b = [];
    for (let i = 0; i < n; i++) {
        const row = [];
        for (let j = 0; j < n; j++) row.push(U((ctrl[i][fromX] - ctrl[j][fromX]) ** 2 + (ctrl[i][fromZ] - ctrl[j][fromZ]) ** 2));
        row.push(1, ctrl[i][fromX], ctrl[i][fromZ]);
        A.push(row); b.push(ctrl[i][toKey]);
    }
    for (const k of ['1', fromX, fromZ]) {
        A.push(ctrl.map(c => (k === '1' ? 1 : c[k])).concat([0, 0, 0]));
        b.push(0);
    }
    const w = solve(A, b);
    return (x, z) => {
        let v = w[n] + w[n + 1] * x + w[n + 2] * z;
        for (let i = 0; i < n; i++) v += w[i] * U((x - ctrl[i][fromX]) ** 2 + (z - ctrl[i][fromZ]) ** 2);
        return v;
    };
}
const oldToNewX = fitTPS('ox', 'oz', 'nx');
const oldToNewZ = fitTPS('ox', 'oz', 'nz');
const newToOldX = fitTPS('nx', 'nz', 'ox');
const newToOldZ = fitTPS('nx', 'nz', 'oz');
function mapPt(x, z) { return [round2(oldToNewX(x, z)), round2(oldToNewZ(x, z))]; }
function mapYaw(x, z, yaw) {
    // Transform a direction vector (sin(yaw), cos(yaw)) through local Jacobian.
    const e = 0.05;
    const dx = Math.sin(yaw) * e, dz = Math.cos(yaw) * e;
    const [x0, z0] = [oldToNewX(x, z), oldToNewZ(x, z)];
    const [x1, z1] = [oldToNewX(x + dx, z + dz), oldToNewZ(x + dx, z + dz)];
    return round2(Math.atan2(x1 - x0, z1 - z0));
}

// Old fairway rows from courses.js svegGround() (used ONLY as a dilated prior
// so farmland/meadows outside the golf corridors are never marked as fairway).
const OLD_FWY_ROWS = [
    [-3, 2,   [10, 51]],
    [2, 5,    [13, 40, 62.6, 66]],
    [5, 8,    [64, 68]],
    [8, 12,   [65, 70]],
    [12, 16,  [67, 73]],
    [16, 23,  [3, 9, 23, 29]],
    [23, 27,  [3, 9, 28, 33, 82, 89]],
    [27, 34,  [8, 15, 31, 36, 49, 55, 57, 62, 86, 95]],
    [34, 40,  [10, 18, 35, 40, 50, 57, 58, 63, 90, 99.5]],
    [40, 46,  [12, 20, 25, 30, 39, 45, 51, 57, 58, 63, 91, 99.5]],
    [46, 54,  [13, 19, 29, 36, 41, 47, 51, 57, 89, 99]],
    [54, 61,  [14, 19, 29, 36, 42, 47, 51, 56, 67, 72, 86, 95]],
    [61, 69,  [28, 35, 42, 47, 50, 55, 66, 70, 83, 91]],
    [69, 76,  [29, 35, 42, 46, 48, 53, 65, 69, 81, 88]],
    [76, 84,  [46, 51, 65, 69, 78, 85]],
    [84, 90,  [45, 50, 65, 69, 76, 83]],
    [90, 96,  [65, 69, 74, 81]],
    [96, 104, [74, 80]]
];
function inOldFairway(ox, oz) {
    for (const [z0, z1, edges] of OLD_FWY_ROWS) {
        if (oz < z0 || oz > z1) continue;
        for (let i = 0; i < edges.length; i += 2) {
            if (ox >= edges[i] && ox <= edges[i + 1]) return true;
        }
    }
    return false;
}

const OLD_BUNKERS = [
    [1, 53, -5.2, 1.55, 0.92], [1, 56.7, -5.4, 1.2, 0.95],
    [2, 69.95, 11.9, 0.65, 0.56], [2, 70.15, 19.45, 0.8, 0.68], [2, 75.18, 16.2, 0.75, 1.04],
    [3, 81, 105.5, 0.94, 1.26], [3, 80.95, 109.95, 0.5, 0.69],
    [3, 73, 104.6, 1, 1.4], [3, 72.6, 110.4, 0.86, 1.13],
    [5, 62.35, 27.4, 0.8, 1.03],
    [6, 50.6, 95.1, 0.82, 1.26], [6, 43.7, 89, 0.91, 1.18],
    [8, 34.15, 72.9, 0.78, 1.16], [8, 34.55, 74.95, 0.69, 0.81],
    [8, 36.2, 77.85, 0.79, 1.05], [8, 28.25, 81.9, 0.74, 1.10],
    [9, 13.35, 43.28, 0.94, 1.35], [9, 12.3, 40.36, 0.99, 1.32]
];

// Red mat on hole 2: 16 m forward and 2.5 m right of tee 2 along tee 2 -> green 2.
const RED_MAT = (() => {
    const t = NEW_HOLES[1].tee, g = NEW_HOLES[1].green;
    const dx = g[0] - t[0], dz = g[1] - t[1], len = Math.hypot(dx, dz);
    const ux = dx / len, uz = dz / len;
    // Right of facing (ux, uz) in right-handed (x east-ish, z right of +x): (-uz, ux)
    // Check: when facing +x (1,0), right is +z (0,1) = (-uz, ux)? No, (-0, 1) = (0, 1)! Yes!
    const fwd = 16 / LONG_M, right = 2.5 / LONG_M;
    return [round2(t[0] + ux * fwd - uz * right), round2(t[1] + uz * fwd + ux * right)];
})();

// Second hole controls are metres down the shot and left of it. Use the
// surveyed centre of the green, independently of the day's pin position.
const [tx2, tz2] = NEW_HOLES[1].tee, [gx2, gz2] = NEW_HOLES[1].green;
const length2 = Math.hypot(gx2 - tx2, gz2 - tz2);
const ux2 = (gx2 - tx2) / length2, uz2 = (gz2 - tz2) / length2;
function fromSecondTee(along, left) {
    return [round2(tx2 + (ux2 * along + uz2 * left) / LONG_M),
        round2(tz2 + (uz2 * along - ux2 * left) / LONG_M)];
}
function secondLine(x, z) {
    return [LONG_M * ((x - tx2) * ux2 + (z - tz2) * uz2),
        LONG_M * ((x - tx2) * uz2 - (z - tz2) * ux2)];
}

/* The tees as they lie (2026-12-23). The survey's picks were off: 8's was in the
   woods 14 m from the real one, 4's on the path 20 m in front of it, 6's among
   the pines beside it. Read off the aerials, the 1 m height model and the
   club's own tee photos. Everything above keeps the old picks, because the
   mowing corridors and hole 2's sand and pines were fitted to them. */
const TEES = JSON.parse(readFileSync(join(here, 'traces', 'sveg-tees.json'), 'utf8'));
const PLINTHS = TEES.tees.map(t => {
    const b = t.bearing * Math.PI / 180, dN = Math.cos(b), dE = Math.sin(b);
    const [x, z] = toGame(t.at[0], t.at[1]);
    return { t, x, z, w: t.w / LONG_M, l: t.l / LONG_M, ux: COS * dN - SIN * dE, uz: SIN * dN + COS * dE };
});
PLINTHS.forEach(p => {
    if (!p.t.n) return;
    const at = p.t.n === 2 ? TEES.mats[0] : p.t.play || p.t.at;
    NEW_HOLES[p.t.n - 1].tee = toGame(at[0], at[1]).map(round2);
});
RED_MAT.splice(0, 2, ...toGame(TEES.mats[1][0], TEES.mats[1][1]).map(round2));
// How far outside a tee's level top a place is, in units (less than nothing on it).
function offPlinth(p, x, z) {
    const dx = x - p.x, dz = z - p.z;
    const a = Math.abs(dx * p.ux + dz * p.uz) - p.l, c = Math.abs(dz * p.ux - dx * p.uz) - p.w;
    return Math.max(a, c) < 0 ? Math.max(a, c) : Math.hypot(Math.max(a, 0), Math.max(c, 0));
}

// ---- Load laser model (byvallen.bin) ---------------------------------------
const buf = readFileSync(join(root, 'laser-forest', 'data', 'byvallen.bin'));
const model = B.parse(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength));
const M = model.meta;

function realHeightAt(N, E) {
    return B.groundAt(model, E - M.east, N - M.north) + M.zBase;
}
function realStrengthAt(N, E) {
    const n = model.n, c = M.cell;
    let u = (E - M.east) / c - 0.5, v = (N - M.north) / c - 0.5;
    if (u < 0) u = 0; if (v < 0) v = 0;
    if (u > n - 1) u = n - 1; if (v > n - 1) v = n - 1;
    const x0 = Math.floor(u), y0 = Math.floor(v);
    const x1 = Math.min(n - 1, x0 + 1), y1 = Math.min(n - 1, y0 + 1);
    const fx = u - x0, fy = v - y0, s = model.strength;
    return (s[y0 * n + x0] * (1 - fx) + s[y0 * n + x1] * fx) * (1 - fy) +
           (s[y1 * n + x0] * (1 - fx) + s[y1 * n + x1] * fx) * fy;
}
function realWaterAt(N, E) {
    const n = model.n, c = M.cell;
    const ix = Math.max(0, Math.min(n - 1, Math.floor((E - M.east) / c)));
    const iy = Math.max(0, Math.min(n - 1, Math.floor((N - M.north) / c)));
    return model.water[iy * n + ix] > 0;
}

// ---- Grid domain & outer fade ----------------------------------------------
// Playable estate sits inside x [-10..100], z [-20..120].
// Outer box extends ~25 units past the estate so the height field fades cleanly
// down to y = 0 where the rough tiles meet the flat surround.
const BOX = { x0: -32, z0: -44, x1: 124, z1: 146 };
const INNER = { x0: -7, z0: -19, x1: 99, z1: 121 }; // full laser height inside
const FADE = 25;                                    // units to fade smoothly to 0

// Floor height: lowest real ground inside the OB perimeter.
let floor = Infinity;
for (let z = -14; z <= 118; z += 1) {
    for (let x = -6; x <= 96; x += 1) {
        const [N, E] = toReal(x, z);
        if (E < M.east || N < M.north || E > M.east + M.size || N > M.north + M.size) continue;
        floor = Math.min(floor, realHeightAt(N, E));
    }
}
const toGameY = m => Math.max(0, (m - floor) / LONG_M * EXAG);

const nx = Math.round((BOX.x1 - BOX.x0) / STEP) + 1;
const nz = Math.round((BOX.z1 - BOX.z0) / STEP) + 1;
let h = new Float64Array(nx * nz);
let outside = 0;
for (let k = 0; k < nz; k++) {
    const z = BOX.z0 + k * STEP;
    for (let i = 0; i < nx; i++) {
        const x = BOX.x0 + i * STEP;
        const [N, E] = toReal(x, z);
        if (E < M.east || N < M.north || E > M.east + M.size || N > M.north + M.size) outside++;
        h[k * nx + i] = toGameY(realHeightAt(N, E));
    }
}

function smooth3x3(a, w, hh) {
    const o = new Float64Array(a.length);
    for (let k = 0; k < hh; k++) for (let i = 0; i < w; i++) {
        let s = 0, wt = 0;
        for (let dk = -1; dk <= 1; dk++) for (let di = -1; di <= 1; di++) {
            const kk = k + dk, ii = i + di;
            if (kk < 0 || ii < 0 || kk >= hh || ii >= w) continue;
            const f = (2 - Math.abs(di)) * (2 - Math.abs(dk));
            s += f * a[kk * w + ii]; wt += f;
        }
        o[k * w + i] = s / wt;
    }
    return o;
}
function smoothstep(t) { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); }

// One pass of 3×3 binomial smooth, blended in at SMOOTH.
{ const sm = smooth3x3(h, nx, nz); for (let i = 0; i < h.length; i++) h[i] += (sm[i] - h[i]) * SMOOTH; }

// Fade outer ~25 units smoothly down to 0 so the course blends into surroundY
// without a cliff block at the rim.
for (let k = 0; k < nz; k++) {
    const z = BOX.z0 + k * STEP;
    for (let i = 0; i < nx; i++) {
        const x = BOX.x0 + i * STEP;
        const dx = Math.max(INNER.x0 - x, 0, x - INNER.x1);
        const dz = Math.max(INNER.z0 - z, 0, z - INNER.z1);
        const dist = Math.hypot(dx, dz);
        if (dist > 0) {
            const w = 1 - smoothstep(dist / FADE);
            h[k * nx + i] *= w;
        }
    }
}

function steepest(a) {
    let m = 0;
    for (let k = 1; k < nz - 1; k++) for (let i = 1; i < nx - 1; i++) {
        const gx = (a[k * nx + i + 1] - a[k * nx + i - 1]) / (2 * STEP);
        const gz = (a[(k + 1) * nx + i] - a[(k - 1) * nx + i]) / (2 * STEP);
        m = Math.max(m, Math.hypot(gx, gz));
    }
    return m;
}
const steepest0 = steepest(h);

// Thermal relaxation: ease slopes steeper than TALUS (reused from bake-sveg-ground.mjs).
import { fairwayLimits, finishGrades } from './laser-fairway.mjs';
const lim = TALUS * STEP * 0.7;
let limits;
function ease(a, pinned) {
    let n = 0;
    for (; n < 750; n++) {
        let moved = 0;
        for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
            const o = k * nx + i;
            const nb = [i > 0 ? o - 1 : -1, i < nx - 1 ? o + 1 : -1, k > 0 ? o - nx : -1, k < nz - 1 ? o + nx : -1];
            for (const j of nb) {
                if (j < 0) continue;
                const d = a[o] - a[j] - (limits ? Math.min(limits[o], limits[j]) : lim);
                if (d <= 1e-4) continue;
                const po = pinned && pinned[o], pj = pinned && pinned[j];
                if (po && pj) continue;
                const mv = d * 0.25;
                if (po) { a[j] += 2 * mv; moved += mv; }
                else if (pj) { a[o] -= 2 * mv; moved += mv; }
                else { a[o] -= mv; a[j] += mv; moved += mv; }
            }
        }
        if (moved < 1e-3) break;
    }
    return n;
}
let passes = ease(h, null);
const raw = h.slice();

function atGrid(arr, x, z) {
    const fx = Math.min(nx - 1, Math.max(0, (x - BOX.x0) / STEP));
    const fz = Math.min(nz - 1, Math.max(0, (z - BOX.z0) / STEP));
    const i = Math.min(nx - 2, Math.floor(fx)), k = Math.min(nz - 2, Math.floor(fz));
    const u = fx - i, v = fz - k;
    return (arr[k * nx + i] * (1 - u) + arr[k * nx + i + 1] * u) * (1 - v) +
           (arr[(k + 1) * nx + i] * (1 - u) + arr[(k + 1) * nx + i + 1] * u) * v;
}

// Grade greens (tilt <= 1.6% true) and tees (tilt <= 1.2%), then re-ease with pads pinned.
function plane(cx, cz, r, cap) {
    let n = 0, sxx = 0, szz = 0, sxz = 0, sh = 0, sxh = 0, szh = 0;
    for (let dz = -r; dz <= r; dz += STEP / 2) for (let dx = -r; dx <= r; dx += STEP / 2) {
        if (dx * dx + dz * dz > r * r) continue;
        const v = atGrid(raw, cx + dx, cz + dz);
        n++; sxx += dx * dx; szz += dz * dz; sxz += dx * dz; sh += v; sxh += dx * v; szh += dz * v;
    }
    const c = sh / n, det = sxx * szz - sxz * sxz;
    let gx = (sxh * szz - szh * sxz) / det, gz = (szh * sxx - sxh * sxz) / det;
    const g = Math.hypot(gx, gz);
    if (g > cap) { gx *= cap / g; gz *= cap / g; }
    return { c, gx, gz };
}

// Level tees first (smaller ease) and greens second (nearly flat base so
// the approach stays inside REAL_HOLD.green, and an adjacent
// tee's ease skirt like tee 2 beside green 1 can never tilt a green).
// A tee is a teeing ground about ten metres across (TEE_FLAT, 5.5 m), eased
// back over TEE_EASE: at 1.9 and 2.2 each was a 21 m plateau with a 12 m
// skirt (the owner, v1.423.0: "tee box too big").
const TEE_FLAT = 1.0, TEE_EASE = 1.4;
const flats = [];
NEW_HOLES.forEach((g, i) => {
    const [tx, tz] = g.tee;
    flats.push({ cx: tx, cz: tz, rx: TEE_FLAT, rz: TEE_FLAT, ease: TEE_EASE, p: plane(tx, tz, TEE_FLAT, 0.012), what: 'tee ' + (i + 1) });
});
flats.push({ cx: RED_MAT[0], cz: RED_MAT[1], rx: 1.2, rz: 1.2, ease: 2.0, p: plane(RED_MAT[0], RED_MAT[1], 1.2, 0.012), what: 'red mat' });
NEW_HOLES.forEach((g, i) => {
    const cx = g.green[0] + CUP_OFF[i][0], cz = g.green[1] + CUP_OFF[i][1];
    const p = plane(cx, cz, POCKET, 0.016 * EXAG);
    p.c = Math.round(p.c * 100) / 100; // seatLaserTurf levels only the last 1.32 m.
    flats.push({ cx, cz, rx: POCKET, rz: POCKET, ease: POCKET_EASE, p, what: 'green ' + (i + 1) });
});

const pin = new Uint8Array(nx * nz);
for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
    const x = BOX.x0 + i * STEP, z = BOX.z0 + k * STEP;
    let v = h[k * nx + i];
    for (const f of flats) {
        const dx = x - f.cx, dz = z - f.cz;
        const e = Math.hypot(dx / f.rx, dz / f.rz);
        const d = (e - 1) * Math.min(f.rx, f.rz);
        if (d > f.ease) continue;
        const previous = v;
        const w = 1 - smoothstep(d / f.ease);
        const target = f.p.c + f.p.gx * dx + f.p.gz * dz;
        v = v * (1 - w) + target * w;
        // Only hold the actual playing surfaces fixed. Let the apron
        // between the second mat and green one relax to a walkable grade.
        if (f.what.startsWith('green')) {
            if (d <= 0) pin[k * nx + i] = 2 + flats.indexOf(f);
            else if (pin[k * nx + i] >= 2 + NEW_HOLES.length + 1) v = previous;
        } else if (d <= (f.what === 'red mat' ? -0.77 : -0.08)) pin[k * nx + i] = 2 + flats.indexOf(f);
    }
    h[k * nx + i] = v;
}
passes += ease(h, pin);

// Re-clamp outer rim strictly to 0 so edge vertices sit flush on surround.
for (let k = 0; k < nz; k++) {
    h[k * nx] = 0; h[k * nx + nx - 1] = 0;
}
for (let i = 0; i < nx; i++) {
    h[i] = 0; h[(nz - 1) * nx + i] = 0;
}

// ---- Project all laser trees into the new frame ----------------------------
const rawTrees = [];
for (let i = 0; i < model.trees.count; i++) {
    const E = M.east + model.trees.x[i];
    const N = M.north + model.trees.y[i];
    const [x, z] = toGame(N, E);
    if (x < BOX.x0 - 5 || x > BOX.x1 + 5 || z < BOX.z0 - 5 || z > BOX.z1 + 5) continue;
    rawTrees.push({
        x, z,
        h: model.trees.h[i] / LONG_M,         // true scale (no 2.5×!)
        crown: model.trees.crown[i] / LONG_M,
        strength: model.trees.strength[i],
        hm: model.trees.h[i]
    });
}

// ---- Playable-area 0.5u grids: strength, crown cover, prior ----------------
const PBOX = { x0: -10, z0: -20, x1: 102, z1: 124 };
const PSTEP = 0.5;
const pnx = Math.round((PBOX.x1 - PBOX.x0) / PSTEP) + 1;
const pnz = Math.round((PBOX.z1 - PBOX.z0) / PSTEP) + 1;

let pStr = new Float64Array(pnx * pnz);
const pWater = new Uint8Array(pnx * pnz);
const pCrown = new Uint8Array(pnx * pnz);
const pPriorRaw = new Uint8Array(pnx * pnz);

for (let k = 0; k < pnz; k++) {
    const z = PBOX.z0 + k * PSTEP;
    for (let i = 0; i < pnx; i++) {
        const x = PBOX.x0 + i * PSTEP;
        const [N, E] = toReal(x, z);
        pStr[k * pnx + i] = realStrengthAt(N, E);
        if (realWaterAt(N, E)) pWater[k * pnx + i] = 1;
        const ox = newToOldX(x, z), oz = newToOldZ(x, z);
        if (inOldFairway(ox, oz)) pPriorRaw[k * pnx + i] = 1;
    }
}
const pStrSmooth = smooth3x3(pStr, pnx, pnz);

// Mark tree crowns on the playable grid (a tree covers its crown radius).
for (const t of rawTrees) {
    const cr = Math.max(0.4, t.crown * 0.85);
    const ix0 = Math.max(0, Math.floor((t.x - cr - PBOX.x0) / PSTEP));
    const ix1 = Math.min(pnx - 1, Math.ceil((t.x + cr - PBOX.x0) / PSTEP));
    const iz0 = Math.max(0, Math.floor((t.z - cr - PBOX.z0) / PSTEP));
    const iz1 = Math.min(pnz - 1, Math.ceil((t.z + cr - PBOX.z0) / PSTEP));
    for (let k = iz0; k <= iz1; k++) {
        const z = PBOX.z0 + k * PSTEP;
        for (let i = ix0; i <= ix1; i++) {
            const x = PBOX.x0 + i * PSTEP;
            if ((x - t.x) ** 2 + (z - t.z) ** 2 <= cr * cr) pCrown[k * pnx + i] = 1;
        }
    }
}

// Dilate old fairway prior by ~6 units (12 cells at 0.5u) via exact 2-pass EDT.
function edt(mask, w, hh, insideVal) {
    // Felzenszwalb-Huttenlocher squared Euclidean distance to cells != insideVal.
    const INF = 1e12;
    const f = new Float64Array(w * hh);
    for (let i = 0; i < w * hh; i++) f[i] = mask[i] === insideVal ? INF : 0;
    const d = new Float64Array(w * hh);
    const v = new Int32Array(Math.max(w, hh));
    const z = new Float64Array(Math.max(w, hh) + 1);
    function dt1d(src, dst, n, stride, off) {
        let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF;
        for (let q = 1; q < n; q++) {
            const fq = src[off + q * stride];
            let s;
            while (true) {
                const p = v[k];
                s = ((fq + q * q) - (src[off + p * stride] + p * p)) / (2 * q - 2 * p);
                if (s <= z[k]) k--; else break;
            }
            k++; v[k] = q; z[k] = s; z[k + 1] = INF;
        }
        k = 0;
        for (let q = 0; q < n; q++) {
            while (z[k + 1] < q) k++;
            const p = v[k];
            dst[off + q * stride] = (q - p) * (q - p) + src[off + p * stride];
        }
    }
    const tmp = new Float64Array(w * hh);
    for (let y = 0; y < hh; y++) dt1d(f, tmp, w, 1, y * w);
    for (let x = 0; x < w; x++) dt1d(tmp, d, hh, w, x);
    for (let i = 0; i < w * hh; i++) d[i] = Math.sqrt(d[i]);
    return d;
}

const distToPrior = edt(pPriorRaw, pnx, pnz, 0);
const pPrior = new Uint8Array(pnx * pnz);
const PRIOR_DILATE = 5.5 / PSTEP;
for (let k = 0; k < pnz; k++) {
    const z = PBOX.z0 + k * PSTEP;
    for (let i = 0; i < pnx; i++) {
        const x = PBOX.x0 + i * PSTEP;
        const o = k * pnx + i;
        if (distToPrior[o] > PRIOR_DILATE) continue;
        // Clip out the non-course farmland north of Hole 1 and the big oval
        // hayfield meadow west of Hole 9.
        if (z < -4.2 && x < 50) continue;
        if (z > 24 && x < 4.0) continue;
        // Keep the open lawn between Hole 1 and Hole 7/9 from swallowing rough.
        if (x < 18 && z > 4.5 && z < 12.5) continue;
        pPrior[o] = 1;
    }
}
// Also ensure tees and greens themselves are inside the prior (radius 5u).
for (const hh of NEW_HOLES) {
    for (const [cx, cz, rr] of [[hh.tee[0], hh.tee[1], 3.5], [hh.green[0], hh.green[1], 5.5]]) {
        for (let k = 0; k < pnz; k++) {
            const z = PBOX.z0 + k * PSTEP;
            if (Math.abs(z - cz) > rr) continue;
            for (let i = 0; i < pnx; i++) {
                const x = PBOX.x0 + i * PSTEP;
                if ((x - cx) ** 2 + (z - cz) ** 2 <= rr * rr) pPrior[k * pnx + i] = 1;
            }
        }
    }
}

// ---- Fairway mask ----------------------------------------------------------
// Mown fairways are bright in ground laser strength (>= FWY_THRESH), open
// (no tree crown overhead), not water, and inside the dilated corridor prior.
const FWY_THRESH = 0.62;
const fwyMask = new Uint8Array(pnx * pnz);
let fwyPixels = 0;
for (let i = 0; i < pnx * pnz; i++) {
    if (pPrior[i] && !pCrown[i] && !pWater[i] && pStrSmooth[i] >= FWY_THRESH) {
        fwyMask[i] = 1;
        fwyPixels++;
    }
}
// Morphological open/close lightly: heal 1-cell speckle without swallowing bunkers.
function morph(src, w, hh, val) {
    const out = Uint8Array.from(src);
    for (let k = 1; k < hh - 1; k++) for (let i = 1; i < w - 1; i++) {
        const o = k * w + i;
        if (src[o] === val) continue;
        if (src[o - 1] === val || src[o + 1] === val || src[o - w] === val || src[o + w] === val) out[o] = val;
    }
    return out;
}
const fwyClean = morph(morph(fwyMask, pnx, pnz, 1), pnx, pnz, 0);
fwyPixels = 0;
for (let i = 0; i < pnx * pnz; i++) {
    if (!pPrior[i] || pWater[i]) fwyClean[i] = 0;
    if (fwyClean[i]) fwyPixels++;
}

// Greedy inscribed-circle cover on the distance transform of fwyClean.
const fwyDist = edt(fwyClean, pnx, pnz, 1); // distance in cells to outside
const covered = new Uint8Array(pnx * pnz);
const fairwayDiscs = [];
let coveredCount = 0;
while (coveredCount < fwyPixels * 0.91) {
    let bestIdx = -1, bestR = 0;
    for (let i = 0; i < pnx * pnz; i++) {
        if (!fwyClean[i] || covered[i]) continue;
        if (fwyDist[i] > bestR) { bestR = fwyDist[i]; bestIdx = i; }
    }
    const rUnits = bestR * PSTEP;
    if (bestIdx < 0 || rUnits < 1.2) break;
    const ix = bestIdx % pnx, iz = Math.floor(bestIdx / pnx);
    const cx = PBOX.x0 + ix * PSTEP, cz = PBOX.z0 + iz * PSTEP;
    // Slight inflation (+0.18u) seals small triangular pinholes between adjacent discs.
    const rOut = round2(rUnits + 0.18);
    fairwayDiscs.push([round2(cx), round2(cz), rOut]);
    const rCells = Math.ceil((rOut) / PSTEP);
    for (let dk = -rCells; dk <= rCells; dk++) {
        const kk = iz + dk; if (kk < 0 || kk >= pnz) continue;
        for (let di = -rCells; di <= rCells; di++) {
            const ii = ix + di; if (ii < 0 || ii >= pnx) continue;
            if ((di * PSTEP) ** 2 + (dk * PSTEP) ** 2 <= rOut * rOut) {
                const o = kk * pnx + ii;
                if (fwyClean[o] && !covered[o]) { covered[o] = 1; coveredCount++; }
            }
        }
    }
}

const NEW_DITCH = [[9.6, 23], [10.3, 22.85], [11.1, 22.75]].map(([x, z]) => mapPt(x, z));

// ---- Bunkers: native 2 m dark sand ovals in open bright mown turf ----------
// Detected directly on byvallen.bin's native 2 m ground-strength grid (before
// coarse resampling) so crisp 4-10 m sand traps stay sharp: sand reads
// minS <= 0.42 against surrounding mown grass (>= 0.72), clear of tree crowns.
const distToFwy = edt(fwyClean, pnx, pnz, 0);
const bn = model.n, bc = M.cell;
const crown2m = new Uint8Array(bn * bn);
const treeNear2m = new Uint8Array(bn * bn);
for (let i = 0; i < model.trees.count; i++) {
    const tx = model.trees.x[i], ty = model.trees.y[i], cr = Math.max(1.4, model.trees.crown[i] * 0.78);
    const ix0 = Math.max(0, Math.floor((tx - cr) / bc)), ix1 = Math.min(bn - 1, Math.ceil((tx + cr) / bc));
    const iy0 = Math.max(0, Math.floor((ty - cr) / bc)), iy1 = Math.min(bn - 1, Math.ceil((ty + cr) / bc));
    for (let y = iy0; y <= iy1; y++) for (let x = ix0; x <= ix1; x++) {
        if (((x + 0.5) * bc - tx) ** 2 + ((y + 0.5) * bc - ty) ** 2 <= cr * cr) crown2m[y * bn + x] = 1;
    }
    const sr = cr + 5.5; // tree shadow / needle duff halo (~5.5 m)
    const sx0 = Math.max(0, Math.floor((tx - sr) / bc)), sx1 = Math.min(bn - 1, Math.ceil((tx + sr) / bc));
    const sy0 = Math.max(0, Math.floor((ty - sr) / bc)), sy1 = Math.min(bn - 1, Math.ceil((ty + sr) / bc));
    for (let y = sy0; y <= sy1; y++) for (let x = sx0; x <= sx1; x++) {
        if (((x + 0.5) * bc - tx) ** 2 + ((y + 0.5) * bc - ty) ** 2 <= sr * sr) treeNear2m[y * bn + x] = 1;
    }
}
const bnk2m = new Uint8Array(bn * bn);
for (let y = 6; y < bn - 6; y++) for (let x = 6; x < bn - 6; x++) {
    const k = y * bn + x;
    if (crown2m[k] || model.water[k]) continue;
    const s = model.strength[k];
    if (s > 0.62 || s < 0.14) continue;
    const E = M.east + (x + 0.5) * bc, N = M.north + (y + 0.5) * bc;
    const [gx0, gz0] = toGame(N, E);
    if (gx0 < PBOX.x0 || gx0 > PBOX.x1 || gz0 < PBOX.z0 || gz0 > PBOX.z1) continue;
    const pi = Math.round((gx0 - PBOX.x0) / PSTEP), pk = Math.round((gz0 - PBOX.z0) / PSTEP);
    const po = pk * pnx + pi;
    if (!pPrior[po]) continue;
    if (NEW_DITCH.some(q => Math.hypot(gx0 - q[0], gz0 - q[1]) < 3.5)) continue;
    let nearGreen = -1, nearGreenDist = Infinity, blockedPad = false;
    for (let hi = 0; hi < NEW_HOLES.length; hi++) {
        const hh = NEW_HOLES[hi], [cx, cz, rx, rz] = hh.green;
        const dg = Math.hypot(gx0 - cx, gz0 - cz);
        if (dg < nearGreenDist) { nearGreenDist = dg; nearGreen = hi; }
        if (((gx0 - cx) / (rx * 0.85)) ** 2 + ((gz0 - cz) / (rz * 0.85)) ** 2 <= 1) blockedPad = true;
        if (Math.hypot(gx0 - hh.tee[0], gz0 - hh.tee[1]) < 2.8) blockedPad = true;
    }
    if (blockedPad || Math.hypot(gx0 - RED_MAT[0], gz0 - RED_MAT[1]) < 2.2) continue;
    const isGreenside = nearGreen !== 6 && nearGreen !== 8 && nearGreenDist <= (nearGreen === 7 ? 8.5 : 6.8);
    // Fairway bunkers only occur on Hole 9's left fairway bend (open sand traps).
    const isFairwaySide = !isGreenside && !treeNear2m[k] && distToFwy[po] <= 2.2 / PSTEP && gx0 < 12 && gz0 > 38 && gz0 < 52;
    if (!isGreenside && !isFairwaySide) continue;
    // Count bright mown-grass directions on a 10 m (5-cell) ring.
    let br = 0;
    for (let a = 0; a < 16; a++) {
        const rx = Math.round(x + Math.cos(a * Math.PI / 8) * 5);
        const ry = Math.round(y + Math.sin(a * Math.PI / 8) * 5);
        if (rx < 0 || ry < 0 || rx >= bn || ry >= bn) continue;
        const sv = model.strength[ry * bn + rx];
        if (sv >= 0.72 && sv >= s + 0.14) br++;
    }
    if (isGreenside ? br >= 6 : br >= 7) bnk2m[k] = 1;
}

const seen2m = new Uint8Array(bn * bn);
// The meadow beside tee 2 is as bright as mown grass. Replace only the
// discs centred on that opening with the narrow cut between the tree lines.
const maskDiscs = fairwayDiscs.length;
for (let i = fairwayDiscs.length - 1; i >= 0; i--) {
    const [along, left] = secondLine(...fairwayDiscs[i]);
    if (along > -7 && along < 92 && left > -22 && left < 10) fairwayDiscs.splice(i, 1);
}
for (const [along, left, radius] of [
    [28, -1, 6.1], [33, -1, 6.5], [39, -0.5, 6.7], [47, 1, 6.5], [54, 1, 6],
    [61, 1.5, 6.5], [69, 2, 6.5], [77, 2, 6.5], [84, 2, 7], [92, 1, 8]
]) fairwayDiscs.push([...fromSecondTee(along, left), round2(radius / LONG_M)]);

// No fairway on a tee's shoulders: a disc that reaches one is drawn in, or dropped.
for (let i = fairwayDiscs.length - 1; i >= 0; i--) {
    const d = fairwayDiscs[i], room = Math.min(...PLINTHS.map(p => offPlinth(p, d[0], d[1]))) - 0.35;
    if (room >= d[2]) continue;
    if (room < 0.9) fairwayDiscs.splice(i, 1); else d[2] = round2(room);
}

limits = fairwayLimits(fairwayDiscs, BOX, nx, nz, STEP, TALUS * STEP);
for (let i = 0; i < limits.length; i++) if (limits[i] < TALUS * STEP) limits[i] = STEP * MOWN_GRADE;
NEW_HOLES.forEach(g => {
    const [cx, cz, rx, rz] = g.green, R = Math.max(rx, rz) + 0.3;
    for (let i = 0; i < limits.length; i++) {
        const x = BOX.x0 + (i % nx) * STEP, z = BOX.z0 + Math.floor(i / nx) * STEP;
        if (Math.hypot(x - cx, z - cz) <= R) limits[i] = Math.min(limits[i], STEP * GREEN_GRADE);
    }
});
// Leave room for the ninth's drainage ditch carved in courses.js. (Until
// v1.428.0 a second box, x 11..30 and z 10..25, was held nearly flat for a
// hand-drawn swale; it sat on the real crease right of hole 1 and wiped it
// out, so the scan's own crease is kept instead.)
for (let i = 0; i < limits.length; i++) {
    const x = BOX.x0 + (i % nx) * STEP, z = BOX.z0 + Math.floor(i / nx) * STEP;
    if (x > 3 && x < 10 && z > 21 && z < 27) limits[i] = STEP * 0.09;
}
passes += ease(h, pin);
finishGrades(h, nx, limits, pin, id => id > NEW_HOLES.length + 2);

/* The banks the tees stand on (2026-12-23; the owner on hole 2: "they are a bit
   higher and aligned on the same ridge"). Half a metre to nearly two of level
   built-up ground with sharp shoulders: narrower than this grid can hold, so
   each tee gets a small grid of its own, holding what has to be added to this
   one. Zero at its edges and on every green. */
finishGrades(h, nx, limits, pin, id => id > NEW_HOLES.length + 2);
const fineTees = PLINTHS.map(p => {
    const t = p.t, g = t.ground, d = t.step || 0.25, reach = ((g.n - 1) / 2 - 1) / LONG_M / Math.SQRT2;
    const x0 = Math.floor((p.x - reach) / STEP) * STEP, z0 = Math.floor((p.z - reach) / STEP) * STEP;
    const n = Math.round(2 * Math.ceil(reach / STEP) * STEP / d) + 1, ease = (t.ease || 1.1) / LONG_M;
    const scan = (x, z) => {
        const [N, E] = toReal(x, z), c = Math.max(0, Math.min(g.n - 1.001, E - g.E)), r = Math.max(0, Math.min(g.n - 1.001, g.N - N));
        const i = Math.floor(c), k = Math.floor(r), u = c - i, v = r - k, o = k * g.n + i, q = g.cm;
        return g.base + ((q[o] * (1 - u) + q[o + 1] * u) * (1 - v) + (q[o + g.n] * (1 - u) + q[o + g.n + 1] * u) * v) / 100;
    };
    const want = new Float64Array(n * n), held = new Uint8Array(n * n);
    for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) {
        const x = x0 + i * d, z = z0 + k * d, off = offPlinth(p, x, z), w = 1 - smoothstep(off / ease);
        const top = t.y + (t.slope || 0) * ((x - p.x) * p.ux + (z - p.z) * p.uz) * LONG_M;
        want[k * n + i] = toGameY(scan(x, z) * (1 - w) + top * w);
        held[k * n + i] = off <= 0 ? 1 : 0;
    }
    // The shoulders to the steepest the rough may be, the level top kept.
    for (let pass = 0, moved = 1; pass < 400 && moved > 1e-3; pass++) {
        moved = 0;
        for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) for (const [di, dk] of [[1, 0], [0, 1]]) {
            if (i + di >= n || k + dk >= n) continue;
            const o = k * n + i, j = o + di + dk * n, diff = want[o] - want[j], over = Math.abs(diff) - TALUS * 0.7 * d;
            if (over <= 1e-4 || (held[o] && held[j])) continue;
            const m = Math.sign(diff) * over * 0.25;
            if (held[o]) want[j] += 2 * m; else if (held[j]) want[o] -= 2 * m; else { want[o] -= m; want[j] += m; }
            moved += Math.abs(m);
        }
    }
    const out = new Int16Array(n * n);
    for (let k = 1; k < n - 1; k++) for (let i = 1; i < n - 1; i++) {
        const x = x0 + i * d, z = z0 + k * d;
        let w = smoothstep(Math.min(i, k, n - 1 - i, n - 1 - k) * d / 0.9);
        for (const hh of NEW_HOLES) w *= smoothstep((Math.hypot(x - hh.green[0], z - hh.green[1]) - Math.max(hh.green[2], hh.green[3]) + 0.35) / 0.45);
        out[k * n + i] = Math.round((want[k * n + i] - atGrid(h, x, z)) * w * 1000);
    }
    return { x0, z0, d, nx: n, nz: n, exag: EXAG, q: 0.001, b64: Buffer.from(out.buffer).toString('base64') };
});

const detectedBunkers = [];
for (let y = 0; y < bn; y++) for (let x = 0; x < bn; x++) {
    const start = y * bn + x;
    if (!bnk2m[start] || seen2m[start]) continue;
    const q = [start]; seen2m[start] = 1;
    const cells = [];
    while (q.length) {
        const cur = q.pop();
        cells.push(cur);
        const ux = cur % bn, uy = (cur / bn) | 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const xx = ux + dx, yy = uy + dy;
            if (xx < 0 || yy < 0 || xx >= bn || yy >= bn) continue;
            const nxt = yy * bn + xx;
            if (bnk2m[nxt] && !seen2m[nxt]) { seen2m[nxt] = 1; q.push(nxt); }
        }
    }
    const areaM2 = cells.length * bc * bc;
    if (areaM2 < 20 || areaM2 > 450) continue;
    let sx = 0, sz = 0, minStr = 1;
    const pts = cells.map(u => {
        minStr = Math.min(minStr, model.strength[u]);
        const E = M.east + (u % bn + 0.5) * bc, N = M.north + (((u / bn) | 0) + 0.5) * bc;
        return toGame(N, E);
    });
    if (minStr > 0.43) continue; // real sand traps dip <= 0.43 (damp grass stays > 0.47)
    for (const p of pts) { sx += p[0]; sz += p[1]; }
    const mx = sx / pts.length, mz = sz / pts.length;
    let vx = 0, vz = 0;
    for (const p of pts) { vx += (p[0] - mx) ** 2; vz += (p[1] - mz) ** 2; }
    const rx = Math.max(0.65, Math.min(1.8, 2 * Math.sqrt(vx / pts.length + 0.04)));
    const rz = Math.max(0.65, Math.min(1.8, 2 * Math.sqrt(vz / pts.length + 0.04)));
    if (Math.max(rx / rz, rz / rx) > 3.0) continue;
    // Assign to nearest hole (by distance to green, or tee-green segment).
    let bestH = 0, bestD = Infinity;
    NEW_HOLES.forEach((hh, hi) => {
        const d = Math.hypot(mx - hh.green[0], mz - hh.green[1]);
        if (d < bestD) { bestD = d; bestH = hi; }
    });
    if (bestD > 11) {
        let bestSeg = Infinity;
        NEW_HOLES.forEach((hh, hi) => {
            const dx = hh.green[0] - hh.tee[0], dz = hh.green[1] - hh.tee[1];
            const t = Math.max(0, Math.min(1, ((mx - hh.tee[0]) * dx + (mz - hh.tee[1]) * dz) / (dx * dx + dz * dz)));
            const d = Math.hypot(mx - (hh.tee[0] + dx * t), mz - (hh.tee[1] + dz * t));
            if (d < bestSeg) { bestSeg = d; bestH = hi; }
        });
    }
    detectedBunkers.push({ hole: bestH + 1, x: round2(mx), z: round2(mz), rx: round2(rx), rz: round2(rz), areaM2: Math.round(areaM2), minStr: round2(minStr) });
}
detectedBunkers.sort((a, b) => a.hole - b.hole || a.z - b.z);

// ---- Canopy-cover grid (for tallhed forest-floor shader) -------------------
// Coarse 2-unit grid over BOX: 0 = open meadow/fairway/farmland, 255 = dense
// pine-heath woods. Computed from real pine/forest trees in byvallen.bin.
const CSTEP = 2;
const cnx = Math.round((BOX.x1 - BOX.x0) / CSTEP) + 1;
const cnz = Math.round((BOX.z1 - BOX.z0) / CSTEP) + 1;
let canopyF = new Float64Array(cnx * cnz);
for (const t of rawTrees) {
    // Exclude sparse isolated meadow birches west of z=5, x<50 from turning the
    // whole farmland meadow into pine floor: weight by density (each tree adds
    // smoothly inside 3.5u radius, saturating at ~2-3 neighbouring trees).
    const r = 3.5;
    const ix0 = Math.max(0, Math.floor((t.x - r - BOX.x0) / CSTEP));
    const ix1 = Math.min(cnx - 1, Math.ceil((t.x + r - BOX.x0) / CSTEP));
    const iz0 = Math.max(0, Math.floor((t.z - r - BOX.z0) / CSTEP));
    const iz1 = Math.min(cnz - 1, Math.ceil((t.z + r - BOX.z0) / CSTEP));
    for (let k = iz0; k <= iz1; k++) {
        const z = BOX.z0 + k * CSTEP;
        for (let i = ix0; i <= ix1; i++) {
            const x = BOX.x0 + i * CSTEP;
            const d = Math.hypot(x - t.x, z - t.z);
            if (d < r) canopyF[k * cnx + i] += 0.45 * (1 - d / r);
        }
    }
}
canopyF = smooth3x3(canopyF, cnx, cnz);
const canopyU8 = new Uint8Array(cnx * cnz);
for (let i = 0; i < cnx * cnz; i++) {
    canopyU8[i] = Math.max(0, Math.min(255, Math.round(Math.min(1, canopyF[i]) * 255)));
}

// ---- Map old assets into the new frame -------------------------------------
const OLD_FENCE = [
    { x: -6, z: -8, w: 68, d: 14 }, { x: 50, z: -9.5, w: 8.3, d: 1.6 }, { x: 50, z: -12, w: 6.6, d: 2.5 },
    { x: 62, z: -5, w: 4, d: 11 }, { x: 66, z: 1, w: 3, d: 5 },
    { x: 69, z: 5, w: 3, d: 1 }, { x: -6, z: 6, w: 84, d: 6 },
    { x: -6, z: 12, w: 110, d: 110 }
];
// Re-fit outer OB fence cleanly in the new frame (keeps farmland left of 1 and
// private property left of 2 out of bounds, and all woodland on 3–9 playable).
const NEW_FENCE = [
    { x: -6, z: -8, w: 66, d: 14 },
    { x: 50, z: -11, w: 9, d: 3.5 },
    { x: 60, z: -2, w: 6, d: 10 },
    { x: 65, z: 4, w: 4, d: 8 },
    { x: -6, z: 6, w: 80, d: 8 },
    { x: -6, z: 14, w: 102, d: 106 }
];

function insideFence(x, z, margin = 0) {
    return NEW_FENCE.some(r => x >= r.x - margin && x <= r.x + r.w + margin && z >= r.z - margin && z <= r.z + r.d + margin);
}

const NEW_AIM = {
    2: mapPt(95.5, 41),
    5: mapPt(54, 53),
    6: mapPt(44, 50),
    7: mapPt(29.2, 46.4)
};

// ---- Filter laser trees for golf3d -----------------------------------------
// Species: leafy birches return higher laser strength in July than pine needles.
const BIRCH_STR = 0.140;
// Sort tallest first so canopy trees win minimum-spacing checks over saplings.
const sortedTrees = rawTrees.slice().sort((a, b) => b.h - a.h);
const bakedTrees = [];
const MIN_TREE_SEP = 0.92; // >= 0.92u (~5 m) prevents audit 'stone-on-stone' overlap
// Spatial hash for fast separation check.
const gridHash = new Map();
function hKey(ix, iz) { return ix + ',' + iz; }

// Match the dark components to the bunker count in the hole surveys.
// Shadows beside 4, 5 and 6 and the two dark approaches to 3 are ambiguous.
// Keep both pairs on 3 and the back-right on 8 using the mapped survey for
// sand that the 2022 scan did not separate cleanly. Coordinates are in game units.
const bunkerList = [];
function sand(n, x, z, rx, rz) { bunkerList.push([n, x, z, rx, rz]); }
for (const b of detectedBunkers) {
    if (b.hole === 4 || (b.hole === 5 && b.x < 60) || (b.hole === 6 && b.z < 91)) continue;
    if (b.hole === 2) continue;
    if (b.hole === 3 && b.z < 104) sand(3, 74.7, 110.1, 0.72, 0.69);
    else if (b.hole === 3 && b.x < 68) sand(3, 66.78, 112.02, b.rx, b.rz);
    else if (b.hole === 6 && b.x < 40) sand(6, 48.75, 98.1, 0.82, 1.1);
    else if (b.hole === 8 && b.x < 25) sand(8, 24.04, 85.23, b.rx, b.rz);
    else sand(b.hole, b.x, b.z, b.rx, b.rz);
}
// On 2 the low returns include the shaded left tree line. The club
// foregreen view and aerial agree on one short-left trap and two behind.
// Retain those bearings with room for the enlarged putting surface.
sand(2, ...fromSecondTee(87, 3.2), 0.60, 0.55);
sand(2, ...fromSecondTee(123.5, 16.6), 0.70, 0.54);
sand(2, ...fromSecondTee(125, -14.2), 0.58, 0.57);
if (bunkerList.length !== 18) throw new Error('Check new sand candidates against the 9 hole surveys.');
const mappedOldBunkers = OLD_BUNKERS.map(b => {
    const [nx0, nz0] = mapPt(b[1], b[2]);
    return { hole: b[0], x: nx0, z: nz0, rx: b[3], rz: b[4] };
});

for (const t of sortedTrees) {
    if (t.hm < 3.0) continue; // skip low brush/slash
    if (!insideFence(t.x, t.z, 10)) continue;
    // Clear of greens (+1.2u), tees (+1.8u), red mat (+1.4u).
    let blocked = false;
    for (const hh of NEW_HOLES) {
        const [gx, gz, rx, rz] = hh.green;
        if (((t.x - gx) / (rx + 1.2)) ** 2 + ((t.z - gz) / (rz + 1.2)) ** 2 <= 1) { blocked = true; break; }
        if (Math.hypot(t.x - hh.tee[0], t.z - hh.tee[1]) < 1.9) { blocked = true; break; }
    }
    if (blocked || PLINTHS.some(p => offPlinth(p, t.x, t.z) < 0.45)) continue;
    if (Math.hypot(t.x - RED_MAT[0], t.z - RED_MAT[1]) < 1.5) continue;
    // Clear of water (hole 9 ditch + any scan water).
    const [N, E] = toReal(t.x, t.z);
    if (realWaterAt(N, E)) continue;
    if (NEW_DITCH.some(q => Math.hypot(t.x - q[0], t.z - q[1]) < 1.5)) continue;
    // Clear of detected bunkers & mapped bunkers (+0.7u).
    if (bunkerList.some(([, x, z, rx, rz]) => ((t.x - x) / (rx + 0.7)) ** 2 + ((t.z - z) / (rz + 0.7)) ** 2 <= 1)) continue;
    // Keep tee-shot and camera lanes clear (reused from old svegGround()).
    let inLane = false;
    for (let hi = 0; hi < NEW_HOLES.length; hi++) {
        const hh = NEW_HOLES[hi];
        const targets = [[hh.green[0], hh.green[1]]];
        if (NEW_AIM[hi]) targets.push(NEW_AIM[hi]);
        for (const tgt of targets) {
            const dx = tgt[0] - hh.tee[0], dz = tgt[1] - hh.tee[1], n = Math.hypot(dx, dz) || 1;
            const rx = t.x - hh.tee[0], rz = t.z - hh.tee[1];
            const along = (rx * dx + rz * dz) / n, side = (rx * dz - rz * dx) / n;
            if (along < 4 && along > -8.5 && Math.abs(side) < 2.8) { inLane = true; break; }
            if ((hi === 1 || hi === 7) && along >= 4 && along < 16 && Math.abs(side) < 1.06) { inLane = true; break; }
            if (along >= 4 && along < 5 && Math.abs(side) < 2.4) { inLane = true; break; }
        }
        if (inLane) break;
    }
    if (inLane) continue;
    // Adaptive minimum separation: dense (~1.1u) near fairways/greens, slightly
    // thinner (~1.9u) deep in the perimeter woods to keep total tree count lean.
    const px = Math.round((t.x - PBOX.x0) / PSTEP), pz = Math.round((t.z - PBOX.z0) / PSTEP);
    const dFwy = (px >= 0 && px < pnx && pz >= 0 && pz < pnz) ? distToFwy[pz * pnx + px] * PSTEP : 99;
    const minSep = dFwy < 8 ? 1.15 : dFwy < 16 ? 1.55 : 2.1;
    const cx = Math.floor(t.x / 2.5), cz = Math.floor(t.z / 2.5);
    let tooClose = false;
    for (let dz = -1; dz <= 1 && !tooClose; dz++) for (let dx = -1; dx <= 1; dx++) {
        const cell = gridHash.get(hKey(cx + dx, cz + dz));
        if (!cell) continue;
        for (const o of cell) {
            if ((o.x - t.x) ** 2 + (o.z - t.z) ** 2 < minSep * minSep) { tooClose = true; break; }
        }
    }
    if (tooClose) continue;
    const species = t.strength >= BIRCH_STR ? 1 : 0; // 1 = birch, 0 = pine
    const entry = { x: round2(t.x), z: round2(t.z), h: round2(Math.max(1.2, Math.min(4.8, t.h))), s: species, c: round2(t.crown) };
    bakedTrees.push(entry);
    const k = hKey(cx, cz);
    if (!gridHash.has(k)) gridHash.set(k, []);
    gridHash.get(k).push(entry);
}

// Restore the two pairs of trunks from the hand-built hole at 54 and
// 70 m. Fill the thinned shoulders with surveyed crowns and estimated
// neighbours. Last two fields are tree height in metres and optional birch.
const secondTrees = [
    [5, 14, 12.2, 1], [11.3, 12.6, 17], [16.6, 8.8, 18.6], [23.2, 13, 17.5],
    [21, 17.8, 16.9], [22, 9, 14.3], [26.5, 8, 19.2], [31, 10, 17.9],
    [31.3, 19.3, 16.4], [37.7, 19.3, 16.6], [43, 12.3, 19.5], [45.8, 15.5, 19.2],
    [50.4, 11.5, 17], [55.8, 9.4, 19], [66, 14.8, 19.3], [77, 13.5, 18.5],
    [82, 12, 17.4], [87, 18, 18], [23, -14.5, 14, 1], [30, -12, 17],
    [33, -8, 15], [39, -9, 15], [50, -7, 17.4], [28, -21, 16.6],
    [56, -19, 19], [77, -17.4, 18], [44.3, -5.8, 13], [48, -15.5, 17],
    [54, 7, 19], [54, -6, 16], [70, 6.8, 19], [70, -6.9, 16],
    [78, -9, 14, 1], [81, -6.9, 15.5, 1], [86, -8, 15, 1], [79, 8.4, 17],
    [62, -8.5, 18], [39, -18, 15], [32, -23, 16], [38, -26, 17],
    [41, -14, 14], [48, -21, 17], [54, -23, 14]
];
for (const [along, left, height, species = 0] of secondTrees) {
    const [x, z] = fromSecondTee(along, left);
    if (bakedTrees.some(t => Math.hypot(t.x - x, t.z - z) < 0.55)) continue;
    bakedTrees.push({ x, z, h: round2(height / LONG_M), s: species, c: 0.6 });
}

// ---- Report ----------------------------------------------------------------
if (REPORT) {
    let lo = Infinity, hi = -Infinity;
    for (const v of h) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    console.log(`grid ${nx}×${nz} at ${STEP} (${(STEP * LONG_M).toFixed(2)} m), exag ${EXAG}, ${outside} samples outside byvallen`);
    console.log(`steepest before easing ${(steepest0 * 100).toFixed(0)}%, after ${(steepest(h) * 100).toFixed(0)}% (${passes} passes)`);
    console.log(`heights ${lo.toFixed(2)} .. ${hi.toFixed(2)} units (y=0 -> ${floor.toFixed(1)} m a.s.l.)`);
    NEW_HOLES.forEach((g, i) => {
        const [tx, tz] = g.tee, [gx, gz] = g.green;
        console.log(`H${i + 1}: tee (${tx},${tz}) y=${atGrid(h, tx, tz).toFixed(2)}  green (${gx},${gz}) y=${atGrid(h, gx, gz).toFixed(2)}  len=${(Math.hypot(gx - tx, gz - tz) * LONG_M).toFixed(0)}m`);
    });
    console.log(`fairway mask: ${fwyPixels} cells, covered ${(coveredCount / fwyPixels * 100).toFixed(1)}% by ${maskDiscs} discs, ${fairwayDiscs.length} after the hole 2 correction`);
    const birches = bakedTrees.filter(t => t.s === 1).length;
    console.log(`trees: ${bakedTrees.length} total (${bakedTrees.length - birches} pine, ${birches} birch = ${(birches / bakedTrees.length * 100).toFixed(1)}%)`);
    // Check hole 4's lone pine!
    const h4 = NEW_HOLES[3];
    const h4Trees = bakedTrees.filter(t => {
        const dx = h4.green[0] - h4.tee[0], dz = h4.green[1] - h4.tee[1], len = Math.hypot(dx, dz);
        const rx = t.x - h4.tee[0], rz = t.z - h4.tee[1];
        const along = (rx * dx + rz * dz) / len * LONG_M;
        const side = Math.abs(rx * dz - rz * dx) / len * LONG_M;
        return along > 120 && along < 180 && side < 15;
    });
    console.log('H4 mid-fairway trees (120..180m, side<15m):', h4Trees);
    console.log(`\ndetected bunkers (${detectedBunkers.length}):`);
    for (const b of detectedBunkers) {
        let bestOld = null, bestD = Infinity;
        for (const o of mappedOldBunkers) {
            const d = Math.hypot(b.x - o.x, b.z - o.z);
            if (d < bestD) { bestD = d; bestOld = o; }
        }
        console.log(`  H${b.hole} (${b.x}, ${b.z}) r=(${b.rx}, ${b.rz}) area=${b.areaM2}m² minStr=${b.minStr}  [nearest old H${bestOld.hole} d=${bestD.toFixed(1)}u]`);
    }
    console.log(`\nspline-mapped old bunkers (${mappedOldBunkers.length}):`);
    for (const o of mappedOldBunkers) {
        let bestDet = null, bestD = Infinity;
        for (const b of detectedBunkers) {
            const d = Math.hypot(b.x - o.x, b.z - o.z);
            if (d < bestD) { bestD = d; bestDet = b; }
        }
        console.log(`  old H${o.hole} -> (${o.x}, ${o.z}) r=(${o.rx}, ${o.rz})  [nearest detected d=${bestD.toFixed(1)}u]`);
    }
}

if (DUMP_ASSETS) {
    const oldDecor = [
        ['hedge', 65.8, -10.5, { w: 13, yaw: Math.PI / 2 }],
        ['farmhouse', 1.5, 5.2, { yaw: 0.28, variant: 2, scale: 0.28 }],
        ['farmhouse', -5, 0, { yaw: 1.52, variant: 1, scale: 0.32 }],
        ['farmhouse', -4, 13, { yaw: 1.5, variant: 1, scale: 0.32 }],
        ['farmhouse', 31.7, -17.7, { yaw: 1.15, scale: 0.30 }],
        ['farmhouse', 35.4, -15.8, { yaw: 1.25, scale: 0.30 }],
        ['farmhouse', 39.2, -7.75, { yaw: 1.25, variant: 3, scale: 0.24 }],
        ['farmhouse', 69, -7, { yaw: 1.4, scale: 0.30 }],
        ['farmhouse', 67, -9, { yaw: 1.5, variant: 1, scale: 0.30 }],
        ['farmhouse', 70, -13, { yaw: 1.8, scale: 0.30 }],
        ['farmhouse', 69, -17, { yaw: 1.9, variant: 3, scale: 0.24 }],
        ['farmhouse', 74, -1, { yaw: 1.1, scale: 0.30 }],
        ['farmhouse', 75, -20, { yaw: 1.5, scale: 0.30 }],
        ['farmhouse', 77, -10, { yaw: 1.8, variant: 1, scale: 0.30 }],
        ['farmhouse', 79, 115, { variant: 1, scale: 0.30 }],
        ['farmhouse', 28.1, 33.1, { yaw: 0.7, variant: 3, scale: 0.26 }],
        ['farmhouse', 2.4, -2.5, { yaw: 0.2, variant: 4, scale: 0.30 }],
        ['farmhouse', 75.5, 13.8, { yaw: 0.85, variant: 4, scale: 0.30 }],
        ['farmhouse', 63.2, 108.5, { yaw: 2.9, variant: 4, scale: 0.30 }],
        ['farmhouse', 49.8, 16.8, { yaw: 0.3, variant: 4, scale: 0.30 }],
        ['bale', 26.5, -12.5, {}], ['bale', 30.2, -14.8, {}],
        ['bale', 42.0, -13.6, {}], ['bale', 47.4, -14.2, {}],
        ['bellpost', 41.2, -4.2, { yaw: 0.4 }],
        ['sleeper', 56.9, -6.35, { yaw: 0.15, w: 1.45, tiers: 3 }],
        ['svegpost', 27.5, -2.6, { variant: 2 }],
        ['svegpost', 82.0, 81.2, { variant: 2 }],
        ['svegpost', 66.2, 79.0, { variant: 2 }],
        ['svegpost', 52.8, 66.8, { variant: 2 }],
        ['svegpost', 35.2, 49.5, { variant: 2 }],
        ['svegpost', 11.4, 43.0, { variant: 2 }],
        ['svegpost', 4.1, 1.4, { yaw: 1.57, variant: 3 }],
        ['svegpost', 60.6, -0.2, { yaw: 0.52, variant: 3 }],
        ['svegpost', 76.9, 14.5, { yaw: 0.0, variant: 3 }],
        ['svegpost', 65.1, 106.8, { yaw: 3.14, variant: 3 }],
        ['svegpost', 61.6, 51.4, { yaw: 3.14, variant: 3 }],
        ['svegpost', 45.6, 17.5, { yaw: 0.0, variant: 3 }],
        ['svegpost', 45.3, 77.2, { yaw: 3.14, variant: 3 }],
        ['svegpost', 20.6, 29.8, { yaw: 0.2, variant: 3 }],
        ['svegpost', 23.1, 74.2, { yaw: 3.3, variant: 3 }],
        ['hedge', 57.92, -10.87, { w: 5.4, yaw: -1.013 }],
        ['hedge', 54.48, -16.39, { w: 5.2, yaw: -1.013, variant: 1 }]
    ];
    console.log('\n--- MAPPED ASSETS ---');
    console.log('RED_MAT:', RED_MAT);
    console.log('NEW_DITCH:', NEW_DITCH);
    console.log('NEW_AIM:', NEW_AIM);
    console.log('SWALE:', [[27, 15], [17.3, 15.2], [16, 17.9], [16, 21.9], [16.2, 23.2]].map(([x, z]) => mapPt(x, z)));
    console.log('FOOTBRIDGES:', [[16, 19.9, 0], [12.45, 22.35, Math.PI / 2 - 0.28]].map(([x, z, yaw]) => [...mapPt(x, z), mapYaw(x, z, yaw)]));
    console.log('PYLONS:', [[76.2, 14.5], [71.7, 20.7], [66.8, 30.5], [65.2, 42.5], [65.5, 55.5]].map(([x, z]) => mapPt(x, z)));
    for (const [kind, x, z, opts] of oldDecor) {
        const [nx0, nz0] = mapPt(x, z);
        const o2 = { ...opts };
        if (o2.yaw !== undefined) o2.yaw = mapYaw(x, z, o2.yaw);
        console.log(`  ${kind}(${nx0}, ${nz0}, ${JSON.stringify(o2)})`);
    }
}

// ---- Optional diagnostic PNG visualization ---------------------------------
if (VIZ) {
    const W = pnx * 3, H = pnz * 3;
    const rgb = Buffer.alloc(W * H * 3);
    function put(px, py, c) {
        if (px < 0 || py < 0 || px >= W || py >= H) return;
        const o = (py * W + px) * 3;
        rgb[o] = c[0]; rgb[o + 1] = c[1]; rgb[o + 2] = c[2];
    }
    // Base: ground strength (greyscale), fairway mask tinted green, discs outlined bright green.
    for (let k = 0; k < pnz; k++) for (let i = 0; i < pnx; i++) {
        const o = k * pnx + i;
        const s = Math.round(pStr[o] * 210);
        let r = s, g = s, b = s;
        if (fwyClean[o]) { r = Math.round(s * 0.55); g = Math.min(255, Math.round(s * 0.9 + 50)); b = Math.round(s * 0.5); }
        if (covered[o]) { r = Math.round(r * 0.7); g = Math.min(255, g + 35); b = Math.round(b * 0.7); }
        if (pWater[o]) { r = 30; g = 80; b = 180; }
        for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 3; dx++) put(i * 3 + dx, k * 3 + dy, [r, g, b]);
    }
    function toPx(x, z) { return [Math.round((x - PBOX.x0) / PSTEP * 3), Math.round((z - PBOX.z0) / PSTEP * 3)]; }
    function drawEllipse(x, z, rx, rz, col, fill) {
        const [cx, cz] = toPx(x, z);
        const rpx = Math.round(rx / PSTEP * 3), rpz = Math.round(rz / PSTEP * 3);
        for (let dy = -rpz - 1; dy <= rpz + 1; dy++) for (let dx = -rpx - 1; dx <= rpx + 1; dx++) {
            const e = (dx / Math.max(1, rpx)) ** 2 + (dy / Math.max(1, rpz)) ** 2;
            if (fill ? e <= 1 : (e <= 1.05 && e >= 0.78)) put(cx + dx, cz + dy, col);
        }
    }
    // Fairway disc outlines (subtle cyan)
    for (const [x, z, r] of fairwayDiscs) drawEllipse(x, z, r, r, [100, 230, 180], false);
    // Trees: pine dark green, birch cyan/white
    for (const t of bakedTrees) {
        const [px, py] = toPx(t.x, t.z);
        const col = t.s === 1 ? [255, 255, 160] : [18, 95, 32];
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) put(px + dx, py + dy, col);
    }
    // Old mapped bunkers (magenta rings) vs detected bunkers (orange filled)
    for (const o of mappedOldBunkers) drawEllipse(o.x, o.z, o.rx, o.rz, [230, 60, 230], false);
    for (const b of detectedBunkers) drawEllipse(b.x, b.z, b.rx, b.rz, [255, 165, 40], true);
    // Tees (blue) and Greens (red)
    for (const hh of NEW_HOLES) {
        drawEllipse(hh.green[0], hh.green[1], hh.green[2], hh.green[3], [240, 50, 50], false);
        drawEllipse(hh.tee[0], hh.tee[1], 1.4, 1.4, [40, 140, 255], true);
    }
    function crc32(bb) { let c, r = ~0; for (let i = 0; i < bb.length; i++) { c = (r ^ bb[i]) & 255; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; r = (r >>> 8) ^ c; } return ~r >>> 0; }
    function ch(t, d) { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td)); return Buffer.concat([l, td, c]); }
    const rawPng = Buffer.alloc((W * 3 + 1) * H);
    for (let y = 0; y < H; y++) { rawPng[y * (W * 3 + 1)] = 0; rgb.copy(rawPng, y * (W * 3 + 1) + 1, y * W * 3, (y + 1) * W * 3); }
    const ih = Buffer.alloc(13); ih.writeUInt32BE(W, 0); ih.writeUInt32BE(H, 4); ih[8] = 8; ih[9] = 2;
    mkdirSync(dirname(VIZ), { recursive: true });
    writeFileSync(VIZ, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ch('IHDR', ih), ch('IDAT', deflateSync(rawPng)), ch('IEND', Buffer.alloc(0))]));
    console.log(`wrote viz ${VIZ} (${W}x${H})`);
}

// ---- Write golf3d/js/sveg-ground.js ----------------------------------------
if (!DRY) {
    // Pack heights as little-endian Uint16 (1 cm = 0.01 game units) -> base64.
    const hU16 = new Uint16Array(nx * nz);
    for (let i = 0; i < nx * nz; i++) {
        hU16[i] = Math.max(0, Math.min(65535, Math.round(h[i] * 100)));
    }
    const hB64 = Buffer.from(hU16.buffer).toString('base64');
    const cB64 = Buffer.from(canopyU8.buffer).toString('base64');

    // Pack trees compactly: [x, z, h, species] (all rounded to 0.01).
    const treeList = bakedTrees.map(t => [t.x, t.z, t.h, t.s]);

    const payload = {
        x0: BOX.x0, z0: BOX.z0, d: STEP, nx, nz, exag: EXAG,
        ctrl: NEW_HOLES.map(g => [g.tee[0], g.tee[1], g.green[0], g.green[1]]),
        hb64: hB64,
        canopy: { x0: BOX.x0, z0: BOX.z0, d: CSTEP, nx: cnx, nz: cnz, b64: cB64 },
        // The tees: [hole (0 for one of the second nine's), x, z, half width, half length, bearing].
        plinths: PLINTHS.map(p => [p.t.n, round2(p.x), round2(p.z), round2(p.w), round2(p.l), round2(Math.atan2(p.uz, p.ux))]),
        fine: fineTees,
        fairways: fairwayDiscs,
        bunkers: bunkerList,
        trees: treeList
    };
    const out = join(root, 'golf3d', 'js', 'sveg-ground.js');
    const horizon = (readFileSync(out, 'utf8').match(/^    raw\.horizon = .*\n/m) || [''])[0];
    const text = `/* Svegs GK baked from Lantmäteriet's laser scan (Laserdata Nedladdning,
   skog © Lantmäteriet, processed, CC BY 4.0; laser-forest/data/byvallen.bin)
   in the course's true surveyed frame (no warp), heights ×${EXAG} true
   proportion, greens graded & tees levelled, outer 25 units faded to 0.
   Generated by golf3d/tools/bake-sveg.mjs: do not edit by hand. */
(function (G3) {
    'use strict';
    function b64Bytes(b64) {
        if (typeof atob === 'function') {
            var bin = atob(b64), m = bin.length, a = new Uint8Array(m);
            for (var j = 0; j < m; j++) a[j] = bin.charCodeAt(j);
            return a;
        }
        var T = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
        var len = b64.length, pad = b64.endsWith('==') ? 2 : b64.endsWith('=') ? 1 : 0;
        var out = new Uint8Array((len * 3 >> 2) - pad), p = 0;
        for (var i = 0; i < len; i += 4) {
            var c0 = T.indexOf(b64[i]), c1 = T.indexOf(b64[i + 1]);
            var c2 = T.indexOf(b64[i + 2]), c3 = T.indexOf(b64[i + 3]);
            out[p++] = (c0 << 2) | (c1 >> 4);
            if (p < out.length) out[p++] = ((c1 & 15) << 4) | (c2 >> 2);
            if (p < out.length) out[p++] = ((c2 & 3) << 6) | c3;
        }
        return out;
    }
    function decodeU16(b64, scale) {
        var b = b64Bytes(b64), n = b.length >> 1, out = new Float32Array(n);
        for (var i = 0; i < n; i++) out[i] = (b[i * 2] | (b[i * 2 + 1] << 8)) * scale;
        return out;
    }
    function decodeU8(b64) { return b64Bytes(b64); }
    var raw = ${JSON.stringify(payload)};
    raw.h = decodeU16(raw.hb64, 0.01);
${horizon}    delete raw.hb64;
    raw.canopy.v = decodeU8(raw.canopy.b64);
    delete raw.canopy.b64;
    raw.fine.forEach(function (g) {
        var b = b64Bytes(g.b64);
        g.h = new Float32Array(b.length >> 1);
        for (var i = 0; i < g.h.length; i++) g.h[i] = ((b[i * 2] | b[i * 2 + 1] << 8) << 16 >> 16) * g.q;
        delete g.b64;
    });
    G3.SVEG_GROUND = raw;
})(window.G3);
`;
    writeFileSync(out, text);
    console.log(`wrote golf3d/js/sveg-ground.js (${(text.length / 1024).toFixed(0)} KB)`);
}
