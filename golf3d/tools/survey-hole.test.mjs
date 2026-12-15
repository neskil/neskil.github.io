import test from 'node:test';
import assert from 'node:assert/strict';
import { frame, readGrid, survey } from './survey-hole.mjs';
import { readFileSync } from 'node:fs';
import byvallen from '../../laser-forest/js/byvallen.js';

test('north, east and reversed holes retain the viewpoint of the player', () => {
    const tee = [100, 100];
    for (const [green, left] of [[[110, 100], [105, 98]], [[100, 110], [102, 105]], [[90, 100], [95, 102]]]) {
        const line = frame(tee, green);
        assert.deepEqual(line.project(left), { along: 5, left: 2 });
        assert.deepEqual(line.position(5, 2), left);
    }
    assert.throws(() => frame(tee, tee), /metre/);
    assert.throws(() => frame(tee, [100, null]), /projected/);
});

test('an aerial alone gives positions and provenance without inferred heights', () => {
    const input = { tee: [0, 0], green: [6, 8], features: [{ name: 'sand', at: [1, 3], source: 'aerial' }] };
    const s = survey(input, null, 5);
    assert.deepEqual(s.features[2], { name: 'sand', along: 3, left: -1, source: 'aerial' });
    assert.equal(s.metres, 10);
    assert.throws(() => survey(input, null, 0), /step/);
});

test('rectangular grid, centre interpolation, water and missing edges', () => {
    const meta = Buffer.from(JSON.stringify({ format: 'tyreso-1', nw: 3, nh: 2, cell: 2, north: 20,
        east: 10, zBase: 100, zRange: 65535, trees: 2 }));
    const start = (meta.length + 7) & ~3;
    const b = Buffer.alloc(start + 18 + 16);
    b.writeUInt32LE(meta.length);
    meta.copy(b, 4);
    for (let i = 0; i < 6; i++) b.writeUInt16LE(i, start + 2 * i);
    b[start + 12] = 255;
    for (const [i, y] of [10, 30].entries()) {
        const o = start + 18 + 8 * i;
        b.writeUInt16LE(10, o);
        b.writeUInt16LE(y, o + 2);
        b.writeUInt16LE(500, o + 4);
    }
    const grid = readGrid(b);
    assert.equal(grid.sample([22, 12]).height, 102);
    assert.deepEqual(grid.sample([21, 11]), { height: 100, strength: null, water: true });
    const s = survey({ tee: [22, 11], green: [22, 15] }, grid, 2);
    assert.equal(s.features[1].rise, 2);
    assert.deepEqual(s.profile.map(p => p.peakGap), [2, null]);
    assert.throws(() => grid.sample([22, 16]), /Outside model/);
    assert.throws(() => readGrid(b.subarray(0, -1)), /truncated/);
});

test('all Sveg controls match the independent Laser Forest height sampler', () => {
    const b = readFileSync(new URL('../../laser-forest/data/byvallen.bin', import.meta.url));
    const model = byvallen.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
    const grid = readGrid(b);
    for (const hole of byvallen.HOLES) {
        for (const at of [hole.tee, hole.green]) {
            const z = model.meta.zBase + byvallen.groundAt(model, at[1] - model.meta.east, at[0] - model.meta.north);
            assert.ok(Math.abs(grid.sample(at).height - z) < 0.001);
        }
    }
});
