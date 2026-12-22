// The sculpted-green guardrails (PLAN.md §0), measured on every green of a
// long course rather than eyeballed:
//
//   node golf3d/tools/green-check.mjs parkland           # one course
//   node golf3d/tools/green-check.mjs parkland --hole 5  # one hole
//   node golf3d/tools/green-check.mjs                    # every long course
//
// For each green inlay it prints the peak slope anywhere on the putting
// surface (rule: <= 0.14, Home Turf: <= REAL_HOLD.green), the slope at the cup (<= 0.075), whether the cup
// stands on ground with no relief inside its cup clearing (tests.html's CUP_FLAT
// rule — "flat yes", or how much it rolls by), the rise from the
// lowest to the highest point of the green (how much character it has — a
// flat table reads 0.00), and the worst gap between the green and the ground
// it is laid into (<= 0.002, the same measure as tests.html's "every inlay
// lies flush"). A line ending in "!" breaks a rule.
//
// Plain Node, no install: the same vm load as par-check.mjs.
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const js = join(dirname(fileURLToPath(import.meta.url)), '..', 'js');
const ctx = { console, atob, performance: { now: () => Date.now() } };
ctx.window = ctx;
vm.createContext(ctx);
// Keep hot lookups inside the VM. Reading Math through the context proxy
// for every collision and surface sample dominates a nine-hole simulation.
vm.runInContext('const Math = globalThis.Math; const G3 = window.G3 = {};', ctx);
for (const f of ['config.js', 'physics.js', 'courses.js', 'sveg-ground.js', 'tyreso-ground.js',
    ...readdirSync(js).filter((f) => /^club-.*\.js$/.test(f))]) {
    vm.runInContext(readFileSync(join(js, f), 'utf8'), ctx, { filename: f });
}
const G3 = ctx.G3, P = G3.physics;

const args = process.argv.slice(2);
const hi = args.indexOf('--hole');
const only = hi >= 0 ? Number(args[hi + 1]) : 0;
const named = args.filter((a, i) => !a.startsWith('--') && !(hi >= 0 && i === hi + 1));
const courses = G3.COURSES.filter((c) => named.length ? named.includes(c.id) : c.group === 'long');

const slopeAt = (g, x, z) => {
    const e = 0.05;
    const sx = (P.padHeight(g, x + e, z) - P.padHeight(g, x - e, z)) / (2 * e);
    const sz = (P.padHeight(g, x, z + e) - P.padHeight(g, x, z - e)) / (2 * e);
    return Math.sqrt(sx * sx + sz * sz);
};

let bad = 0;
for (const c of courses) {
    console.log(c.id);
    c.holes.forEach((h, n) => {
        if (only && n + 1 !== only) return;
        // A shared estate repeats every green on each hole. Measure each
        // against its own pin, still failing a missing or ambiguous match.
        const greens = h.pads.filter(g => g.inlay && g.kind === 'green');
        const active = greens.filter(g => P.padContains(g, h.cup.x, h.cup.z));
        if (h.estate && (active.length !== 1 || greens.length !== (h.estate.greenCount || c.holes.length))) {
            console.error(h.name, 'expected one green per hole and one under the active cup');
            bad++;
        }
        for (const g of h.estate ? active : greens) {
            const cx = g.x + g.w / 2, cz = g.z + g.d / 2;
            let peak = 0, at = '', lo = Infinity, top = -Infinity, seam = 0, seamAt = '';
            for (let k = 0; k < 72; k++) {
                const ang = k / 72 * Math.PI * 2, rr = P.padRadius(g, ang);
                for (let t = 0; t <= 12; t++) {
                    const x = cx + Math.cos(ang) * rr * t / 12, z = cz + Math.sin(ang) * rr * t / 12;
                    const y = P.padHeight(g, x, z);
                    lo = Math.min(lo, y); top = Math.max(top, y);
                    if (t < 12) { const sl = slopeAt(g, x, z); if (sl > peak) { peak = sl; at = `${x.toFixed(1)},${z.toFixed(1)}`; } }
                    let hy = -Infinity;
                    for (const o of h.pads) {
                        if (o.inlay || !P.padContains(o, x, z)) continue;
                        hy = Math.max(hy, P.padHeight(o, x, z));
                    }
                    if (hy > -Infinity && Math.abs(y - hy) > seam) { seam = Math.abs(y - hy); seamAt = ` @${x.toFixed(1)},${z.toFixed(1)}`; }
                }
            }
            const onCup = P.padContains(g, h.cup.x, h.cup.z);
            const cup = onCup ? slopeAt(g, h.cup.x, h.cup.z) : NaN;
            /* tests.html: the cup stands on ground with no relief for
               the cup clearing around it — the renderer cuts the hole out of
               a flat patch. A plane is fine; a contour is not, so put the
               pin in a flat pocket (a `terrace` top, sunk or raised). */
            const relief = (x, z) => P.padHeight(g, x, z) -
                (g.y + (g.sx || 0) * (x - g.x) + (g.sz || 0) * (z - g.z));
            const radius = G3.realHole(h) ? G3.authoring.REAL_CUP_FLAT : G3.authoring.CUP_FLAT;
            let flat = 0;
            for (let k = 0; k < 24; k++) for (const f of [0.45, 0.8, 1]) {
                const a2 = k / 24 * Math.PI * 2;
                const fx = h.cup.x + Math.cos(a2) * radius * f, fz = h.cup.z + Math.sin(a2) * radius * f;
                // Off the green inside the clearing is the collar, which the
                // test holds to no relief at all: keep the whole clearing inside.
                if (!P.padContains(g, fx, fz)) { flat = Math.max(flat, 9.999); continue; }
                flat = Math.max(flat, Math.abs(relief(fx, fz) -
                    relief(h.cup.x, h.cup.z)));
            }
            // Home Turf greens keep the scan's fall and grip harder (CONFIG.REAL_HOLD).
            const peakRule = G3.realHole(h) ? G3.CONFIG.REAL_HOLD.green : 0.14;
            const faults = peak > peakRule || !(cup <= 0.075) || seam > 0.002 || flat > 1e-9;
            if (faults) bad++;
            console.log(`  ${String(n + 1).padStart(2)} ${h.name.padEnd(20)} ` +
                `peak ${peak.toFixed(3)} @${at.padEnd(10)} cup ${onCup ? cup.toFixed(3) : ' off '}  ` +
                `flat ${flat > 1e-9 ? flat.toFixed(3) + '!' : 'yes'}  rise ${(top - lo).toFixed(2)}  seam ${seam.toFixed(4)}${seam > 0.002 ? seamAt : ""}  ` +
                `${g.bumps && g.bumps.length ? 'sculpted' : 'plain   '}  ` +
                `r ${g.r.toFixed(1)}${g.rz ? 'x' + g.rz.toFixed(1) : ''}${faults ? '  !' : ''}`);
        }
    });
}
process.exitCode = bad ? 1 : 0;
