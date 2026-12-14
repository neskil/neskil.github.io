/* Laser scene logic: pure, no DOM, no three.js. Asserted by tests.html.
 *
 *  - GroundGrid: a bare-earth height grid built from the ground-class
 *    points as nodes arrive, with the holes (under dense canopy, on water)
 *    filled by pull-push. The scene samples it to know how high each point
 *    sits above the ground, which is what colours trees by height and lets
 *    the canopy be cut away from the top.
 *  - buildReplay: turns the points' GPS times into a playback clock with the
 *    hours and days between flight lines squeezed out, so the scan can be
 *    replayed strip by strip in under a minute.
 *  - pickNext / pickEvictions: which octree node to load next, inside a point
 *    budget, given a priority the scene computes from the camera.
 *
 * Loaded by laser-forest/index.html and tests.html as window.VizLaser.
 */
(function (root) {
    'use strict';

    /* Classes (ASPRS) the scene treats specially. Lantmäteriet leaves trees
     * and bushes in class 1, so "vegetation" means 1 and 3–5 above ground. */
    var GROUND = 2, WATER = 9, BUILDING = 6, NOISE = 7, HIGH_NOISE = 18, BRIDGE = 17;

    function isVegetation(cls) { return cls === 1 || cls === 3 || cls === 4 || cls === 5; }
    function isNoise(cls) { return cls === NOISE || cls === HIGH_NOISE; }

    /* ---------- ground grid ----------
     * x0, y0: the grid's lower-left corner; size: its side; cell: cell side.
     * All in the same frame as the decoded positions (origin-relative). */
    function GroundGrid(x0, y0, size, cell) {
        this.x0 = x0;
        this.y0 = y0;
        this.cell = cell;
        this.n = Math.max(1, Math.ceil(size / cell));
        this.size = this.n * cell;
        var nn = this.n * this.n;
        this.sum = new Float64Array(nn);
        this.count = new Uint32Array(nn);
        this.height = new Float32Array(nn);
        this.known = 0;
        this.filled = false;
    }

    /* Add every ground-class point of one decoded node. Returns how many
     * landed in the grid. */
    GroundGrid.prototype.add = function (position, classification, count) {
        var n = this.n, inv = 1 / this.cell, added = 0;
        for (var i = 0; i < count; i++) {
            if (classification[i] !== GROUND) continue;
            var cx = Math.floor((position[i * 3] - this.x0) * inv);
            var cy = Math.floor((position[i * 3 + 1] - this.y0) * inv);
            if (cx < 0 || cy < 0 || cx >= n || cy >= n) continue;
            var k = cy * n + cx;
            if (this.count[k] === 0) this.known++;
            this.sum[k] += position[i * 3 + 2];
            this.count[k]++;
            added++;
        }
        if (added) this.filled = false;
        return added;
    };

    /* Fill `height` from the cells with ground points, interpolating the
     * rest by pull-push: average known cells into ever coarser levels, then
     * fill each unknown fine cell bilinearly from the level above. Holes of
     * any size close without a search, in time linear in the cell count. */
    GroundGrid.prototype.fill = function () {
        var n = this.n, nn = n * n;
        var levels = [];
        var v0 = new Float32Array(nn), w0 = new Float32Array(nn);
        for (var k = 0; k < nn; k++) {
            if (this.count[k]) { v0[k] = this.sum[k] / this.count[k]; w0[k] = 1; }
        }
        levels.push({ n: n, v: v0, w: w0 });
        // Pull: halve until one cell.
        while (levels[levels.length - 1].n > 1) {
            var f = levels[levels.length - 1], cn = Math.ceil(f.n / 2);
            var cv = new Float32Array(cn * cn), cw = new Float32Array(cn * cn);
            for (var y = 0; y < f.n; y++) {
                for (var x = 0; x < f.n; x++) {
                    var fw = f.w[y * f.n + x];
                    if (!fw) continue;
                    var c = (y >> 1) * cn + (x >> 1);
                    cv[c] += f.v[y * f.n + x] * fw;
                    cw[c] += fw;
                }
            }
            for (var c2 = 0; c2 < cn * cn; c2++) {
                if (cw[c2] > 0) { cv[c2] /= cw[c2]; cw[c2] = Math.min(1, cw[c2]); }
            }
            levels.push({ n: cn, v: cv, w: cw });
        }
        // Push: fill each level's holes from the (already filled) level above.
        for (var L = levels.length - 2; L >= 0; L--) {
            var fine = levels[L], coarse = levels[L + 1];
            for (var yy = 0; yy < fine.n; yy++) {
                for (var xx = 0; xx < fine.n; xx++) {
                    var kk = yy * fine.n + xx;
                    if (fine.w[kk] >= 1) continue;
                    // Fine cell centre in coarse-cell units.
                    var u = (xx + 0.5) / 2 - 0.5, t = (yy + 0.5) / 2 - 0.5;
                    var up = sampleBilinear(coarse.v, coarse.n, u, t);
                    fine.v[kk] = fine.w[kk] > 0 ? fine.v[kk] * fine.w[kk] + up * (1 - fine.w[kk]) : up;
                    fine.w[kk] = 1;
                }
            }
        }
        this.height.set(levels[0].v);
        this.filled = true;
        return this;
    };

    function sampleBilinear(arr, n, u, t) {
        if (u < 0) u = 0; if (t < 0) t = 0;
        if (u > n - 1) u = n - 1; if (t > n - 1) t = n - 1;
        var x0 = Math.floor(u), y0 = Math.floor(t);
        var x1 = Math.min(n - 1, x0 + 1), y1 = Math.min(n - 1, y0 + 1);
        var fx = u - x0, fy = t - y0;
        var a = arr[y0 * n + x0], b = arr[y0 * n + x1], c = arr[y1 * n + x0], d = arr[y1 * n + x1];
        return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
    }

    /* Ground height at a point, bilinear between cell centres. */
    GroundGrid.prototype.heightAt = function (x, y) {
        if (!this.filled) this.fill();
        return sampleBilinear(this.height, this.n, (x - this.x0) / this.cell - 0.5, (y - this.y0) / this.cell - 0.5);
    };

    /* Pack heights into RGBA bytes for a texture the vertex shader can read
     * on any WebGL: 16 bits over [base, base + range] in R (high) and G
     * (low), B = 255 where the cell had its own ground points. Filtering
     * would mix high and low bytes, so the shader samples nearest and
     * interpolates itself. */
    GroundGrid.prototype.encode = function (out, base, range) {
        if (!this.filled) this.fill();
        var nn = this.n * this.n, s = 65535 / range;
        for (var k = 0; k < nn; k++) {
            var q = Math.round((this.height[k] - base) * s);
            if (q < 0) q = 0; else if (q > 65535) q = 65535;
            out[k * 4] = q >> 8;
            out[k * 4 + 1] = q & 255;
            out[k * 4 + 2] = this.count[k] ? 255 : 0;
            out[k * 4 + 3] = 255;
        }
        return out;
    };

    /* ---------- flight replay ----------
     * gpsLists: arrays of GPS seconds (relative to the file's minimum).
     * Seconds with returns play at real speed; quiet gaps are squeezed to at
     * most `keepGap` seconds. A gap longer than `stripGap` starts a new
     * strip (one pass of the aircraft). */
    function buildReplay(gpsLists, opt) {
        opt = opt || {};
        var keepGap = opt.keepGap != null ? opt.keepGap : 1.5;
        var stripGap = opt.stripGap != null ? opt.stripGap : 20;
        var span = 0;
        gpsLists.forEach(function (g) {
            for (var i = 0; i < g.length; i++) if (g[i] > span) span = g[i];
        });
        var len = Math.floor(span) + 2;
        var active = new Uint8Array(len);
        gpsLists.forEach(function (g) {
            for (var i = 0; i < g.length; i++) {
                var s = Math.floor(g[i]);
                if (s >= 0 && s < len) active[s] = 1;
            }
        });
        var map = new Float32Array(len + 1);
        var strips = [];
        var acc = 0, quiet = Infinity;
        for (var s2 = 0; s2 < len; s2++) {
            map[s2] = acc;
            if (active[s2]) {
                if (quiet > stripGap) strips.push({ start: acc, gps: s2 });
                quiet = 0;
                acc += 1;
            } else {
                quiet++;
                if (quiet <= keepGap) acc += 1;
            }
        }
        map[len] = acc;
        return {
            map: map,
            total: acc,
            strips: strips,
            /* Playback time of one GPS reading: real seconds within an
             * active second, a fixed point across a squeezed gap. */
            time: function (g) {
                var s = Math.floor(g);
                if (s < 0) return 0;
                if (s >= len) return acc;
                return map[s] + (map[s + 1] - map[s]) * (g - s);
            },
            /* Which strip a playback time falls in (0-based). */
            stripAt: function (t) {
                var lo = 0, hi = strips.length - 1, ans = 0;
                while (lo <= hi) {
                    var mid = (lo + hi) >> 1;
                    if (strips[mid].start <= t) { ans = mid; lo = mid + 1; } else hi = mid - 1;
                }
                return ans;
            },
            /* The GPS second playing at a playback time (inverse of time). */
            gpsAt: function (t) {
                var lo = 0, hi = len;
                while (lo < hi) {
                    var mid = (lo + hi) >> 1;
                    if (map[mid] <= t) lo = mid + 1; else hi = mid;
                }
                var s = Math.max(0, lo - 1);
                var d = map[s + 1] - map[s];
                return s + (d > 0 ? Math.min(1, (t - map[s]) / d) : 0);
            }
        };
    }

    /* ---------- what to load ----------
     * nodes: [{ id, parent, pointCount }]; state: { loaded: {id:true},
     * pending: {id:true} }. A node can load once its parent has (levels are
     * additive, so a child without its parent is a hole with dots in it).
     * Returns the highest-priority loadable node that fits the budget, or
     * null. priority(node) > 0; larger is more wanted. */
    function pickNext(nodes, state, budget, used, priority) {
        var best = null, bestP = 0;
        for (var i = 0; i < nodes.length; i++) {
            var n = nodes[i];
            if (n.pointCount <= 0 || state.loaded[n.id] || state.pending[n.id]) continue;
            if (n.parent && !state.loaded[n.parent]) continue;
            if (used + n.pointCount > budget) continue;
            var p = priority(n);
            if (p > bestP) { best = n; bestP = p; }
        }
        return best;
    }

    /* When the budget is full and the camera has moved on, swap out the
     * least wanted loaded leaves (no loaded children) for a wanted node.
     * Returns the ids to drop, lowest priority first, freeing at least
     * `need` points, and only nodes whose priority is below `below`. */
    function pickEvictions(nodes, state, need, below, priority) {
        var hasChild = {};
        nodes.forEach(function (n) { if (n.parent && state.loaded[n.id]) hasChild[n.parent] = true; });
        var leaves = nodes.filter(function (n) {
            return state.loaded[n.id] && !hasChild[n.id] && n.parent;
        }).map(function (n) { return { n: n, p: priority(n) }; })
          .filter(function (o) { return o.p < below; })
          .sort(function (a, b) { return a.p - b.p; });
        var out = [], freed = 0;
        for (var i = 0; i < leaves.length && freed < need; i++) {
            out.push(leaves[i].n.id);
            freed += leaves[i].n.pointCount;
        }
        return freed >= need ? out : [];
    }

    var api = {
        GROUND: GROUND, WATER: WATER, BUILDING: BUILDING, BRIDGE: BRIDGE,
        NOISE: NOISE, HIGH_NOISE: HIGH_NOISE,
        isVegetation: isVegetation,
        isNoise: isNoise,
        GroundGrid: GroundGrid,
        buildReplay: buildReplay,
        pickNext: pickNext,
        pickEvictions: pickEvictions
    };

    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.VizLaser = api;
})(typeof window !== 'undefined' ? window : globalThis);
