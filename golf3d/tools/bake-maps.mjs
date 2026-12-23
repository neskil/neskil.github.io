#!/usr/bin/env node
// The flat map of a real course on its club's page in the Real courses picker.
//
//   node golf3d/tools/bake-maps.mjs              # every map that is missing or stale
//   node golf3d/tools/bake-maps.mjs ada omberg   # these ones, whatever their state
//   node golf3d/tools/bake-maps.mjs --check      # exits 1 if a map is missing or stale
//
// One SVG per ground (golf3d/maps/<G3.REAL_CLUBS id>.svg), north up (or
// left, for a course much wider than it is tall, so it fills a phone), with fairways, greens, sand and water, a dashed line down each hole and its number
// at the tee. It is baked because drawing holes in the picker meant fetching
// and building whole courses, which was the lag it was once redone for.
// The outlines are traced from physics.surfaceUnder, the answer the ball gets.
// Colours are style.css's (.cm-*). README.md → "The map of Sweden".

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const JS = new URL('../js/', import.meta.url);
const MAPS = new URL('../maps/', import.meta.url);
const LOOK = 1;             // raise it when this file draws differently
const CELL = 0.3;           // world units between samples (5.5 m to the unit)
const MARGIN = 7;           // round the outermost tees and greens
const FIT_W = 400, FIT_H = 560;
const WIDE = 1.5;           // wider than this for its height, and it is laid on its side

/* Which way is north, per ground: [east, north] of a game point, and back.
   The pipeline's courses share one frame (auto-course.mjs); the two hand-made
   estates have their own (bake-tyreso.mjs, REAL-COURSES.md on Sveg). */
const turned = (a, b) => ({ to: (x, z) => [-b * x + a * z, a * x + b * z], from: (e, n) => [a * n - b * e, b * n + a * e] });
const PIPELINE = { to: (x, z) => [-x, z], from: (e, n) => [-e, n] };
const FRAMES = {
    sveg: turned(0.9251, 0.3799),
    tyreso: { to: (x, z) => [-z, -x], from: (e, n) => [-n, -e] }
};

function loadGame() {
    const box = vm.createContext({ console, atob, Buffer });
    box.window = box;
    // A context's own Math is slow to look up; this one is not.
    vm.runInContext('const Math = globalThis.Math; const G3 = window.G3 = {};', box);
    const names = ['config', 'themes', 'physics', 'courses', 'tour-ground', 'sveg-ground', 'tyreso-ground'].map((n) => n + '.js');
    for (const f of names.concat(readdirSync(JS).filter((f) => /^club-.*\.js$/.test(f)).sort())) {
        vm.runInContext(readFileSync(new URL(f, JS), 'utf8'), box, { filename: f });
    }
    return box.G3;
}

const groundsOf = (G3) => G3.REAL_CLUBS.map((c) => c.id).filter((id) => G3.COURSES.some((c) => c.real && c.club === id));

/** What a map is drawn from. Heights, trees and scenery can change without it. */
function stamp(G3, id) {
    const g = { sveg: G3.SVEG_GROUND, tyreso: G3.TYRESO_GROUND }[id] || G3.AUTO_GROUNDS[id] || {};
    const said = ['holes', 'aims', 'fairways', 'bunkers', 'shapes', 'ponds', 'streams', 'rivers', 'sea'].map((k) => g[k] || 0);
    return createHash('sha1').update(JSON.stringify([LOOK, said])).digest('hex').slice(0, 12);
}

const mapUrl = (id) => new URL(`${id}.svg`, MAPS);

function isStale(G3, id) {
    return !existsSync(mapUrl(id)) || !readFileSync(mapUrl(id), 'utf8').includes(`data-from="${stamp(G3, id)}"`);
}

/** What is missing or out of date, in words. tools/check-site.mjs asks. */
export function mapProblems(G3 = loadGame()) {
    return groundsOf(G3).filter((id) => isStale(G3, id))
        .map((id) => `golf3d/maps/${id}.svg is missing or stale: run node golf3d/tools/bake-maps.mjs`);
}

/** Closed outlines round the set cells of a mask, softened, as an SVG path. */
function trace(mask, w, h, toPage, slack) {
    // Softened over its neighbours, so an outline runs between samples and not along them.
    const f = new Float32Array(w * h);
    for (let y = 1; y < h - 1; y++) {
        for (let x = 1; x < w - 1; x++) {
            const i = y * w + x;
            f[i] = (4 * mask[i] + 2 * (mask[i - 1] + mask[i + 1] + mask[i - w] + mask[i + w]) +
                mask[i - w - 1] + mask[i - w + 1] + mask[i + w - 1] + mask[i + w + 1]) / 16;
        }
    }
    // Marching squares: each crossed cell links two of its edges, set side on the left.
    const next = new Map(), at = new Map(), L = 0.499;
    const edge = (a, b) => {
        const k = a < b ? a * 2 + (b - a === 1 ? 0 : 1) : b * 2 + (a - b === 1 ? 0 : 1);
        if (!at.has(k)) {
            const t = (L - f[a]) / (f[b] - f[a]);
            const ax = a % w, ay = (a - ax) / w, bx = b % w, by = (b - bx) / w;
            at.set(k, [ax + (bx - ax) * t, ay + (by - ay) * t]);
        }
        return k;
    };
    for (let y = 0; y < h - 1; y++) {
        for (let x = 0; x < w - 1; x++) {
            const i = y * w + x, c = [i, i + 1, i + w + 1, i + w], on = c.map((k) => f[k] > L);
            for (let s = 0; s < 4; s++) {
                // Walk in over side s (off to on), out over the next side (on to off).
                if (on[s] || !on[(s + 1) % 4]) continue;
                let e = (s + 1) % 4;
                while (!(on[e] && !on[(e + 1) % 4])) e = (e + 1) % 4;
                next.set(edge(c[s], c[(s + 1) % 4]), edge(c[e], c[(e + 1) % 4]));
            }
        }
    }
    let d = '';
    while (next.size) {
        const first = next.keys().next().value, ring = [];
        for (let k = first; next.has(k);) { const n = next.get(k); next.delete(k); ring.push(toPage(at.get(k))); k = n; }
        let area = 0;
        ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length]; area += p[0] * q[1] - q[0] * p[1]; });
        if (Math.abs(area) / 2 < 1.5) continue;
        const half = ring.length >> 1;
        const pts = thin(ring.slice(0, half + 1), slack).slice(0, -1).concat(thin(ring.slice(half).concat([ring[0]]), slack).slice(0, -1));
        if (pts.length > 2) d += 'M' + pts.map((p) => p.map((v) => +v.toFixed(1)).join(' ')).join('L') + 'Z';
    }
    return d;
}

/** Douglas-Peucker: drops the points a straight line already passes within `slack` of. */
function thin(pts, slack) {
    if (pts.length < 3) return pts;
    const a = pts[0], b = pts[pts.length - 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9;
    let far = 0, at = 0;
    for (let i = 1; i < pts.length - 1; i++) {
        const off = Math.abs((pts[i][0] - a[0]) * (b[1] - a[1]) - (pts[i][1] - a[1]) * (b[0] - a[0])) / l;
        if (off > far) { far = off; at = i; }
    }
    return far <= slack ? [a, b] : thin(pts.slice(0, at + 1), slack).slice(0, -1).concat(thin(pts.slice(at), slack));
}

/** Numbers stand on their tees, eased apart where two tees share a corner. */
function spread(marks, r, w, h) {
    for (let round = 0; round < 200; round++) {
        let moved = false;
        marks.forEach((a, i) => marks.slice(i + 1).forEach((b) => {
            const dx = b.x - a.x, dy = b.y - a.y, l = Math.hypot(dx, dy) || 0.01, need = 2 * r + 1.5 - l;
            if (need <= 0.01) return;
            const ux = l > 0.02 ? dx / l : 1, uy = l > 0.02 ? dy / l : 0;
            a.x -= ux * need / 2; a.y -= uy * need / 2; b.x += ux * need / 2; b.y += uy * need / 2;
            moved = true;
        }));
        marks.forEach((m) => { m.x = Math.min(w - r - 2, Math.max(r + 2, m.x)); m.y = Math.min(h - r - 2, Math.max(r + 2, m.y)); });
        if (!moved) return;
    }
}

function draw(G3, id, frame = FRAMES[id] || PIPELINE, up = 'up') {
    const P = G3.physics, ground = G3.AUTO_GROUNDS[id];
    const holes = [];
    G3.COURSES.filter((c) => c.real && c.club === id).forEach((c) => c.holes.forEach((hole, i) => {
        const line = [hole.tee].concat(hole.aim || [], hole.cup).map((p) => frame.to(p.x, p.z));
        const n = holes.length + 1, known = ground && ground.holes.find((g) => g.n === n);
        const run = line.slice(1).reduce((s, p, k) => s + Math.hypot(p[0] - line[k][0], p[1] - line[k][1]), 0);
        holes.push({ n, course: c.id, i, par: hole.par, m: Math.round((known && known.m) || run * G3.CONFIG.LONG_M), line });
    }));
    const es = holes.flatMap((q) => q.line.map((p) => p[0])), ns = holes.flatMap((q) => q.line.map((p) => p[1]));
    const west = Math.min(...es) - MARGIN, east = Math.max(...es) + MARGIN;
    const south = Math.min(...ns) - MARGIN, north = Math.max(...ns) + MARGIN;
    if (up === 'up' && (east - west) / (north - south) > WIDE) {
        const turn = { to: (x, z) => { const p = frame.to(x, z); return [-p[1], p[0]]; }, from: (e, n) => frame.from(n, -e) };
        return draw(G3, id, turn, 'left');
    }
    const k = Math.min(FIT_W / (east - west), FIT_H / (north - south));
    const W = Math.round((east - west) * k), H = Math.round((north - south) * k);

    // Two samples past the frame on every side, so an outline closes out of sight.
    const w = Math.ceil((east - west) / CELL) + 7, h = Math.ceil((north - south) / CELL) + 7;
    const cut = { water: new Uint8Array(w * h), fairway: new Uint8Array(w * h), green: new Uint8Array(w * h), sand: new Uint8Array(w * h) };
    const estate = G3.courseById(holes[0].course).holes[0];
    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const [gx, gz] = frame.from(west + (x - 3) * CELL, north - (y - 3) * CELL), i = y * w + x;
            const s = P.surfaceUnder(estate, gx, gz, Infinity), pond = P.waterAt(estate, gx, gz);
            if (pond && (!s || s.y <= pond.y + 0.01)) cut.water[i] = 1;
            else if (s && cut[s.pad.kind]) {
                cut[s.pad.kind][i] = 1;
                if (s.pad.kind === 'green') cut.fairway[i] = 1;   // no seam where the apron meets it
            }
        }
    }
    const toPage = (p) => [(p[0] - 3) * CELL * k, (p[1] - 3) * CELL * k];
    const shape = (cls, kind, slack) => `<path class="cm-${cls}" d="${trace(cut[kind], w, h, toPage, slack)}"/>`;
    const page = (p) => [(p[0] - west) * k, (north - p[1]) * k];

    const R = 10, marks = holes.map((q) => { const p = page(q.line[0]); return { q, x: p[0], y: p[1] }; });
    spread(marks, R, W, H);
    const f1 = (v) => +v.toFixed(1);
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" data-north="${up}" data-from="${stamp(G3, id)}">` +
        shape('fairway', 'fairway', 0.3) + shape('water', 'water', 0.3) + shape('green', 'green', 0.12) + shape('sand', 'sand', 0.12) +
        `<path class="cm-line" d="${holes.map((q) => 'M' + q.line.map((p) => page(p).map(f1).join(' ')).join('L')).join('')}"/>` +
        marks.map((m) => `<g class="cm-hole" data-course="${m.q.course}" data-hole="${m.q.i}" data-n="${m.q.n}" data-par="${m.q.par}" data-m="${m.q.m}">` +
            `<circle cx="${f1(m.x)}" cy="${f1(m.y)}" r="${R}"/><text x="${f1(m.x)}" y="${f1(m.y + 4.4)}">${m.q.n}</text></g>`).join('') +
        '</svg>\n';
}

function main() {
    const args = process.argv.slice(2), G3 = loadGame();
    if (args[0] === '--check') {
        const bad = mapProblems(G3);
        bad.forEach((b) => console.error(b));
        process.exit(bad.length ? 1 : 0);
    }
    const all = groundsOf(G3), unknown = args.filter((id) => !all.includes(id));
    if (unknown.length) throw new Error(`no real course on the ground "${unknown.join('", "')}"`);
    const todo = args.length ? args : all.filter((id) => isStale(G3, id));
    mkdirSync(MAPS, { recursive: true });
    for (const id of todo) {
        const svg = draw(G3, id);
        writeFileSync(mapUrl(id), svg);
        console.log(id, Math.round(svg.length / 1024) + ' KB');
    }
    console.log(todo.length, 'maps written');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main();
