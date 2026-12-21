// Limit the grade of the cells under the mown corridors only. Allow for the
// diagonal slope, bilinear interpolation and centimetre height quantisation.
// Rough, banks and bluffs outside the ball roll area retain the scan relief.
export function fairwayLimits(discs, box, nx, nz, step, limit) {
    const limits = new Float64Array(nx * nz).fill(limit);
    for (const [x, z, r] of discs) {
        const cx = (x - box.x0) / step, cz = (z - box.z0) / step, R = r / step + 2;
        for (let row = Math.max(0, Math.ceil(cz - R)); row <= Math.min(nz - 1, cz + R); row++) {
            for (let col = Math.max(0, Math.ceil(cx - R)); col <= Math.min(nx - 1, cx + R); col++) {
                if ((col - cx) ** 2 + (row - cz) ** 2 <= R * R) {
                    limits[row * nx + col] = Math.min(limit, step * 0.188);
                }
            }
        }
    }
    return limits;
}

// A long, steep bank may still be relaxing after hundreds of thermal passes.
// Sweep from the pinned cells to get the highest and lowest attainable grades,
// then project the relaxed surface into that interval. Each edge is visited
// in both directions, so a corrective slope stops at a flat tee or green.
export function finishGrades(h, nx, limits, pinned, keepTilt) {
    const lo = new Float64Array(h.length).fill(-Infinity);
    const hi = new Float64Array(h.length).fill(Infinity);
    // Grouped anchors are applied from the last green back to tee one.
    function spread() {
        let changed;
        function edge(i, j) {
            const delta = Math.min(limits[i], limits[j]);
            if (lo[j] - delta > lo[i] + 1e-7) { lo[i] = lo[j] - delta; changed = true; }
            if (hi[j] + delta < hi[i] - 1e-7) { hi[i] = hi[j] + delta; changed = true; }
        }
        do {
            changed = false;
            for (let i = 0; i < h.length; i++) {
                if (i % nx) edge(i, i - 1);
                if (i >= nx) edge(i, i - nx);
            }
            for (let i = h.length - 1; i >= 0; i--) {
                if ((i + 1) % nx) edge(i, i + 1);
                if (i + nx < h.length) edge(i, i + nx);
            }
        } while (changed);
    }
    // A tee apron can touch a levelled green. Give the latter priority.
    const groups = new Map();
    pinned.forEach((id, i) => {
        if (id < 2) return;
        if (!groups.has(id)) groups.set(id, []);
        groups.get(id).push(i);
    });
    for (const id of Array.from(groups.keys()).sort((a, b) => b - a)) {
        const cells = groups.get(id);
        const y = cells.reduce((sum, i) => sum + h[i], 0) / cells.length;
        // Shift a graded green as a whole if the adjacent bank constrains it.
        // Tees and legacy bakes still use one height across the group.
        const tilted = keepTilt && keepTilt(id);
        const offset = i => tilted ? h[i] - y : 0;
        const minHeight = Math.max(...cells.map(i => lo[i] - offset(i)));
        const maxHeight = Math.min(...cells.map(i => hi[i] - offset(i)));
        if (minHeight > maxHeight + 1e-5) throw new Error('Conflicting anchors at ' + id);
        const level = Math.max(minHeight, Math.min(maxHeight, y));
        if (Math.abs(level - y) > 0.02) console.log('Apron adjustment', id, (level - y).toFixed(3));
        for (const i of cells) lo[i] = hi[i] = level + offset(i);
        spread();
    }
    for (let i = 0; i < h.length; i++) {
        if (lo[i] > hi[i] + 1e-5) throw new Error('Incompatible tee/green heights near grid index ' + i);
        lo[i] = hi[i] = Math.max(lo[i], Math.min(hi[i], h[i]));
    }
    spread();
    for (let i = 0; i < h.length; i++) h[i] = (lo[i] + hi[i]) / 2;
}
