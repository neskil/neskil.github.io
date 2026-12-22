// The mown outline of a fairway as discs, for every laser baker (auto-course.mjs,
// bake-tyreso.mjs). In game units: outlines are [[x, z], …], discs [x, z, r].
//
// The outline is rounded off and filled. Each disc is the biggest that fits
// where it stands, and the next is always the one that covers most of what is
// still bare, so a waist, a bulge or a hooked end keeps its shape on a few
// discs. The game feathers their edge (render-grass.js → syncFairwayEdge).

const r2 = (v) => Math.round(v * 100) / 100;

function edgeDist(x, z, poly) {
    let d = Infinity;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [ax, az] = poly[j], dx = poly[i][0] - ax, dz = poly[i][1] - az;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
        d = Math.min(d, Math.hypot(x - ax - t * dx, z - az - t * dz));
    }
    return d;
}

function inside(x, z, poly) {
    let c = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const [ax, az] = poly[i], [bx, bz] = poly[j];
        if ((az > z) !== (bz > z) && x < (bx - ax) * (z - az) / (bz - az) + ax) c = !c;
    }
    return c;
}

// Two passes of corner cutting (Chaikin).
export function rounded(poly) {
    let p = poly;
    for (let pass = 0; pass < 2; pass++) {
        p = p.flatMap((a, i) => {
            const b = p[(i + 1) % p.length];
            return [[a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]];
        });
    }
    return p;
}

// `room(x, z)`, if given, is the widest a disc may be there: what keeps the
// paint off the water. Ground with less than `min` of it is left as rough.
export function fillDiscs(poly, { room = null, cell = 0.16, min = 0.5, done = 0.985, grow = 0.14 } = {}) {
    const xs = poly.map((p) => p[0]), zs = poly.map((p) => p[1]), cells = [];
    for (let z = Math.min(...zs); z <= Math.max(...zs); z += cell) {
        for (let x = Math.min(...xs); x <= Math.max(...xs); x += cell) {
            if (!inside(x, z, poly)) continue;
            const free = room ? room(x, z) : Infinity;
            if (free <= 0) continue;
            // `grow`, a hand's width over the line, fills the notches.
            cells.push({ x, z, r: Math.min(free, edgeDist(x, z, poly) + grow), bare: true });
        }
    }
    const spots = cells.filter((c, i) => c.r >= min + grow && i % 3 === 0), out = [];
    let bare = cells.length;
    while (bare > cells.length * (1 - done)) {
        let best = null, most = 0;
        for (const s of spots) {
            let n = 0;
            for (const c of cells) if (c.bare && (c.x - s.x) ** 2 + (c.z - s.z) ** 2 <= s.r * s.r) n++;
            if (n > most) { most = n; best = s; }
        }
        if (!best || most * cell * cell < 0.05) break;
        for (const c of cells) if (c.bare && (c.x - best.x) ** 2 + (c.z - best.z) ** 2 <= best.r * best.r) { c.bare = false; bare--; }
        out.push([r2(best.x), r2(best.z), r2(best.r)]);
    }
    return out;
}
