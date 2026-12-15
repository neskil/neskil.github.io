#!/usr/bin/env node
// A read-only survey in metres. See LASER-COURSES.md for source checks.
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const { HOLES } = createRequire(import.meta.url)('../../laser-forest/js/byvallen.js');
const byvallen = fileURLToPath(new URL('../../laser-forest/data/byvallen.bin', import.meta.url));

function point(p) {
    if (!Array.isArray(p) || p.length !== 2 || !p.every(Number.isFinite))
        throw new Error('Expected [north, east] in projected metres.');
    return p;
}

// Positive left when looking from tee towards the centre of the green.
export function frame(tee, green) {
    const [n, e] = point(tee), [gn, ge] = point(green);
    const metres = Math.hypot(gn - n, ge - e);
    if (metres < 1) throw new Error('Tee and green must be at least one metre apart.');
    const u = (gn - n) / metres, v = (ge - e) / metres;
    return {
        metres,
        project(p) {
            const [pn, pe] = point(p);
            return { along: (pn - n) * u + (pe - e) * v, left: (pn - n) * v - (pe - e) * u };
        },
        position(along, left = 0) { return [n + along * u + left * v, e + along * v - left * u]; }
    };
}

// Both processed models use cell centres, a south-west origin and the same
// packed elevation, strength and crown records. A raw LAZ is a different file.
export function readGrid(b) {
    if (b.length < 4) throw new Error('Expected a processed grid header.');
    const size = b.readUInt32LE(0);
    if (size > b.length - 4 || size > 1048576) throw new Error('Expected a processed grid header.');
    const m = JSON.parse(b.subarray(4, 4 + size).toString('utf8'));
    if (!['byvallen-1', 'tyreso-1'].includes(m.format)) throw new Error('Unsupported grid format.');
    const w = m.nw ?? m.n, h = m.nh ?? m.n;
    const start = Math.ceil((size + 4) / 4) * 4, intensity = start + w * h * 2, trees = intensity + w * h;
    if (![w, h, m.trees].every(Number.isSafeInteger) || w < 1 || h < 1 || m.trees < 0 ||
        ![m.cell, m.north, m.east, m.zBase, m.zRange].every(Number.isFinite) || m.cell <= 0 ||
        m.zRange < 0 || trees + 8 * m.trees > b.length) throw new Error('Invalid or truncated survey grid.');
    function sample(at) {
        const [north, east] = point(at);
        const x = (east - m.east) / m.cell, y = (north - m.north) / m.cell;
        if (x < 0 || y < 0 || x >= w || y >= h)
            throw new Error('Outside model at ' + [north, east].join(', ') + '. Check the tile and coordinate order.');
        const fx = Math.max(0, x - 0.5), fy = Math.max(0, y - 0.5);
        const i = Math.floor(fx), j = Math.floor(fy);
        const cell = (a, r) => b.readUInt16LE(start + 2 * (Math.min(r, h - 1) * w + Math.min(a, w - 1)));
        const row = r => cell(i, r) * (1 - fx + i) + cell(i + 1, r) * (fx - i);
        const z = row(j) * (1 - fy + j) + row(j + 1) * (fy - j);
        const s = b[intensity + Math.floor(y) * w + Math.floor(x)];
        return { height: m.zBase + z * m.zRange / 65535, water: s === 255, strength: s === 255 ? null : s / 254 };
    }
    const peaks = [];
    for (let p = trees; p < trees + 8 * m.trees; p += 8) {
        peaks.push({ at: [m.north + b.readUInt16LE(p + 2) / 10, m.east + b.readUInt16LE(p) / 10],
            height: b.readUInt16LE(p + 4) / 100 });
    }
    return { sample, peaks, cell: m.cell };
}

const round = n => Math.round(n * 100) / 100 || 0;
export function survey(data, grid, step = 10) {
    const line = frame(data.tee, data.green);
    if (!Number.isFinite(step) || step <= 0 || line.metres / step > 10000)
        throw new Error('Use a positive step and at most 10000 stations. Check units.');
    const base = grid ? grid.sample(data.tee).height : null;
    const peaks = grid ? grid.peaks.filter(t => t.height >= 4).map(t => line.project(t.at)) : [];
    function measure(name, at) {
        const { along, left } = line.project(at);
        const row = { name, along: round(along), left: round(left) };
        if (grid) {
            const s = grid.sample(at);
            row.height = round(s.height);
            row.rise = round(s.height - base);
            row.strength = s.strength === null ? null : round(s.strength);
            row.water = s.water;
        }
        return row;
    }
    const features = [measure('tee', data.tee), measure('green', data.green)];
    for (const f of data.features ?? []) {
        if (!f || typeof f.name !== 'string') throw new Error('Each feature needs a name and at.');
        features.push({ ...measure(f.name, f.at), source: f.source ?? 'unspecified' });
    }
    const profile = [];
    for (let i = 0; i * step < line.metres; i++) {
        const a = i * step;
        const row = measure('station', line.position(a));
        if (grid) {
            let left = Infinity, right = Infinity;
            for (const t of peaks) {
                if (t.along < a - step / 2 || t.along >= a + step / 2 || Math.abs(t.left) > 30) continue;
                if (t.left >= 0) left = Math.min(left, t.left);
                else right = Math.min(right, -t.left);
            }
            row.leftTree = Number.isFinite(left) ? round(left) : null;
            row.rightTree = Number.isFinite(right) ? round(right) : null;
            row.peakGap = Number.isFinite(left + right) ? round(left + right) : null;
        }
        delete row.name;
        profile.push(row);
    }
    return { metres: round(line.metres), cell: grid?.cell ?? null, step, features, profile };
}

function main() {
    const { values: v } = parseArgs({ options: {
        sveg: { type: 'string' }, survey: { type: 'string' }, model: { type: 'string' },
        step: { type: 'string' }, json: { type: 'boolean' }, help: { type: 'boolean' }
    } });
    if (v.help) {
        console.log('node golf3d/tools/survey-hole.mjs (--sveg 1..9 | --survey file.json) [--model file.bin] [--step 10] [--json]');
        return;
    }
    if (!!v.sveg === !!v.survey) throw new Error('Choose either --sveg 1..9 or --survey file.json.');
    const data = v.sveg ? HOLES.find(h => h.n === Number(v.sveg)) :
        JSON.parse(readFileSync(v.survey, 'utf8').replace(/^\uFEFF/, ''));
    if (!data) throw new Error('Unknown hole.');
    const file = v.model || (v.sveg ? byvallen : null);
    const result = survey(data, file ? readGrid(readFileSync(file)) : null, Number(v.step ?? 10));
    if (v.json) console.log(JSON.stringify(result, null, 2));
    else {
        console.log('Surveyed metres along the tee-to-green line. Positive offsets are left.');
        console.table(result.features);
        if (file) {
            console.log('Tree peaks within 30 m either side. A null gap has at least one unobserved edge.');
            console.table(result.profile);
        }
    }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    try { main(); } catch (err) { console.error(err.message); process.exitCode = 1; }
}
