/* The ground itself: pads cut to shape, sculpted terrain, the fins along a
   lawn's open edge and the shallows round an island. */
(function (G3) {
    'use strict';

    var P = G3.physics;
    var TX = G3.textures;
    var DW = G3.draw;
    var R = DW.R;

    // Used by the other drawing files.
    DW.discLift = discLift;
    DW.estateEdges = estateEdges;
    DW.mownSteps = mownSteps;
    DW.sandIn = sandIn;
    DW.fenceDist = fenceDist;
    DW.countryLine = countryLine;
    DW.addFins = addFins;
    DW.addPad = addPad;

    /* ── shaped pads ────────────────────────────────────────────────────

       Two pad shapes the older courses never needed, both of them for
       Whinstone Links, and both drawn from the same two questions the solver
       asks the ground: how high is it here, and what shape is its footprint.
       Nothing below re-derives a height — every vertex is `padHeight`, so the
       picture and the simulation cannot drift apart on a hillside any more
       than they can on a ramp.

         a disc     an outline that is a circle rather than a rectangle. Built
                    as an extruded shape, which is the same code the cup's own
                    pad has always used, so a round green punches its hole
                    exactly as a square one does.
         terrain    a rectangle whose top is subdivided and pushed up and down
                    by `padHeight`, with a skirt round its outline. This is the
                    rolling ground.

       The grass over a piece of terrain is the *same geometry* as the terrain,
       cloned and lifted, rather than a second surface sampled from the same
       height field. That is not a saving, it is a correctness rule. Sampled
       independently at a coarser step the mat cuts the corner off every hump
       it crosses — sinking into the ground on the convex half and floating off
       it on the concave half — and a hillside comes out streaked with bright
       crescents where the two surfaces cross. Cloned, they cannot disagree,
       because there is only one surface.

       Which makes TERRAIN_RES the one judgement call: it is paid seven times
       over on every pad, so it is a metre and a bit rather than the half metre
       the ground alone would like. A dune is five to eleven units across, so
       that is still ten segments and more over the interesting part of one,
       and nothing on the course shows a facet. */
    var TERRAIN_RES = 1.0;
    // A disc green is laid *into* the ground at the same height, so its top
    // face and the terrain's are coplanar. A hair of lift is what stops the
    // two z-fighting over the whole green; it is a third of a millimetre at
    // the scale of the ball and no ball has ever noticed it.
    var INLAY_LIFT = DW.INLAY_LIFT = 0.012;
    /* What a round pad is drawn lifted by. Every disc gets the hair; one
       laid into another round one (a rug on the ice of a hexagonal rink, on
       a green hexagon) says which `layer` it is, and gets a hair more for
       each, or the two coplanar tops flicker against each other. */
    function discLift(pad) {
        /* A Home Turf bunker is drawn flush (a hair, so `|| INLAY_LIFT` keeps
           it): the ground under it is cut away in the shader (SAND_TEST), so
           there is nothing to fight, and at life size the hair is 6.6 cm —
           the sand stood up off the turf as a raised plate where a bunker's
           grass should stand over the sand at its edge. */
        if (pad.kind === 'sand' && R.sandFlush) return SAND_LIFT;
        // Ground of its own (a mesa) is the bed, not laid into one. Lifted too,
        // it lay level with its bunkers and grew through them (The Rim).
        if (pad.stands && !pad.inlay && !pad.layer) return 0;
        return pad.r ? INLAY_LIFT * (1 + (pad.layer || 0)) : 0;
    }
    var SAND_LIFT = 0.0004;

    // The outline of a pad, as world-space points, going round once. Used for
    // the skirt below and nowhere else — everything that needs the *inside*
    // of a pad asks physics.
    function padOutline(pad, step, lined) {
        var pts = [], i, n, a;
        var cx = pad.x + pad.w / 2, cz = pad.z + pad.d / 2;
        if (pad.lane) return P.laneOutline(pad.lane, Math.min(step, 0.25));
        if (pad.mask) return pad.rings[0];
        /* Ground drawn on lines of its own is walled along the same ones: a
           wall on finer steps than the turf stood out past it as a bright hair. */
        var g = lined && !pad.round && gridLines(pad, step);
        if (g) {
            var nx = g.xs.length - 1, nz = g.zs.length - 1;
            var point = function (x, z) {
                if (!pad.west && !pad.east) { pts.push([x, z]); return; }
                var e = edgesAt(pad, z);
                pts.push([e[0] + (x - pad.x) / pad.w * (e[1] - e[0]), z]);
            };
            for (i = 0; i < nx; i++) point(g.xs[i], g.zs[0]);
            for (i = 0; i < nz; i++) point(g.xs[nx], g.zs[i]);
            for (i = nx; i > 0; i--) point(g.xs[i], g.zs[nz]);
            for (i = nz; i > 0; i--) point(g.xs[0], g.zs[i]);
            return pts;
        }
        if (pad.r) {
            n = Math.max(24, Math.ceil(2 * Math.PI * pad.r / step));
            for (i = 0; i < n; i++) {
                a = i / n * Math.PI * 2;
                var rr = P.padRadius(pad, a);
                pts.push([cx + Math.cos(a) * rr, cz + Math.sin(a) * rr]);
            }
            return pts;
        }
        /* A mown pad is walked the same way round as a rectangle — along its
           near end, up its east side, back along its far end, down its west —
           with the two sides sampled finely enough that the earth wall under
           them follows the curve rather than cutting its corners. */
        if (pad.west || pad.east) {
            n = Math.max(2, Math.ceil(pad.d / Math.min(step, 0.5)));
            var wv = [], ev = [], z, ed, q;
            for (i = 0; i <= n; i++) {
                z = pad.z + pad.d * i / n;
                ed = edgesAt(pad, z);
                wv.push([ed[0], z]);
                ev.push([ed[1], z]);
            }
            var across = function (p0, p1) {
                var m = Math.max(1, Math.round(Math.abs(p1[0] - p0[0]) / step));
                for (q = 0; q < m; q++) pts.push([p0[0] + (p1[0] - p0[0]) * q / m, p0[1]]);
            };
            across(wv[0], ev[0]);
            for (i = 0; i < n; i++) pts.push(ev[i]);
            across(ev[n], wv[n]);
            for (i = n; i > 0; i--) pts.push(wv[i]);
            return pts;
        }
        var sides = [
            [pad.x, pad.z, pad.x + pad.w, pad.z],
            [pad.x + pad.w, pad.z, pad.x + pad.w, pad.z + pad.d],
            [pad.x + pad.w, pad.z + pad.d, pad.x, pad.z + pad.d],
            [pad.x, pad.z + pad.d, pad.x, pad.z]
        ];
        if (pad.round) return roundedOutline(pad, step);
        for (i = 0; i < sides.length; i++) {
            var s0 = sides[i];
            var len = Math.hypot(s0[2] - s0[0], s0[3] - s0[1]);
            n = Math.max(1, Math.round(len / step));
            for (var k = 0; k < n; k++) {
                var t = k / n;
                pts.push([s0[0] + (s0[2] - s0[0]) * t, s0[1] + (s0[3] - s0[1]) * t]);
            }
        }
        return pts;
    }

    /* A rounded rectangle (courses.roundCorners), walked the way padOutline
       walks a square one — near end, east side, far end, west side — with
       each rounded corner as an arc of its own rather than as the corner
       points squashed on to it. */
    function roundedOutline(pad, step) {
        var c = pad.round, pts = [], i, k, n, r, t;
        var x0 = pad.x, z0 = pad.z, x1 = pad.x + pad.w, z1 = pad.z + pad.d;
        // Each corner in walking order: where it is, its radius, and the
        // bearing its arc starts at (atan2 of z, x about its centre).
        var corners = [[x0, z0, c.sw || 0, Math.PI], [x1, z0, c.se || 0, Math.PI * 1.5],
                       [x1, z1, c.ne || 0, 0], [x0, z1, c.nw || 0, Math.PI / 2]];
        var ch = pad.cham || {}, cham = [ch.sw, ch.se, ch.ne, ch.nw];
        for (i = 0; i < 4; i++) {
            var cn = corners[i], nx = corners[(i + 1) % 4];
            r = cn[2];
            if (r && cham[i]) {
                // Cut at forty-five degrees (pad.cham): the chord between the
                // arc's two ends, walked at the outline's own step.
                var sxn = cn[0] === x0 ? 1 : -1, szn = cn[1] === z0 ? 1 : -1;
                // From the point on the side arriving to the point on the side leaving.
                var p0 = i % 2 === 0 ? [cn[0], cn[1] + szn * r] : [cn[0] + sxn * r, cn[1]];
                var p1 = i % 2 === 0 ? [cn[0] + sxn * r, cn[1]] : [cn[0], cn[1] + szn * r];
                n = Math.max(1, Math.ceil(r * Math.SQRT2 / Math.min(step, 0.3)));
                for (k = 0; k < n; k++) pts.push([p0[0] + (p1[0] - p0[0]) * k / n, p0[1] + (p1[1] - p0[1]) * k / n]);
            } else if (r) {
                var ox = cn[0] + (cn[0] === x0 ? r : -r), oz = cn[1] + (cn[1] === z0 ? r : -r);
                n = Math.max(4, Math.ceil(r * Math.PI / 2 / Math.min(step, 0.15)));
                for (k = 0; k < n; k++) {
                    t = cn[3] + Math.PI / 2 * k / n;
                    pts.push([ox + Math.cos(t) * r, oz + Math.sin(t) * r]);
                }
            } else {
                pts.push([cn[0], cn[1]]);
            }
            // …then the straight between this corner's curve and the next's.
            var ax = cn[0], az = cn[1], bx = nx[0], bz = nx[1];
            var len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len;
            var from = r, to = len - nx[2];
            n = Math.max(1, Math.round((to - from) / step));
            for (k = 0; k < n; k++) {
                t = from + (to - from) * k / n;
                pts.push([ax + ux * t, az + uz * t]);
            }
        }
        return pts;
    }

    /* Where a point in a pad's rectangle is pulled to by its rounded
       corners: unchanged if it is on the ground, and radially on to the arc
       if it is in the corner the curve gave up. The terrain grid goes through
       this so a contoured pad's edge is the curve and not a staircase. */
    function ontoRound(pad, x, z, out) {
        var c = pad.round, west = x < pad.x + pad.w / 2, south = z < pad.z + pad.d / 2;
        var r = south ? (west ? c.sw : c.se) : (west ? c.nw : c.ne);
        out[0] = x; out[1] = z;
        if (!r) return out;
        var ox = west ? pad.x + r : pad.x + pad.w - r, oz = south ? pad.z + r : pad.z + pad.d - r;
        var dx = x - ox, dz = z - oz;
        if ((west ? dx > 0 : dx < 0) || (south ? dz > 0 : dz < 0)) return out;
        if (pad.cham && pad.cham[(south ? 's' : 'n') + (west ? 'w' : 'e')]) {
            // A chamfer: slid square on to the cut, the way the arc pulls radially.
            var ux = Math.abs(dx), uz = Math.abs(dz), over = (ux + uz - r) / 2;
            if (over <= 0) return out;
            out[0] = ox + Math.sign(dx) * (ux - over); out[1] = oz + Math.sign(dz) * (uz - over);
            return out;
        }
        var l = Math.hypot(dx, dz);
        if (l <= r) return out;
        out[0] = ox + dx / l * r; out[1] = oz + dz / l * r;
        return out;
    }

    /* The wall of earth under a piece of terrain: one quad per outline segment,
       from the ground down to `base`. A box would not do — the top of a box is
       flat and the whole point of this pad is that its top is not. */
    // The seam of two strips can run on under a bunker, whose dish is finer
    // than the wall's steps: there it stood up through the sand as a dark slit.
    function sunk(pad, q) {
        return !pad.inlay && R.sandIn && R.sandIn.some(function (h) { return P.padContains(h.pad, q[0], q[1]); }) ? 0.15 : 0;
    }
    function skirtGeometry(pad, base, cx, cy, cz) {
        if (pad.weathered && pad.r && !pad.facets) return weatheredSkirt(pad, base, cx, cy, cz);
        /* On ground with humps the rim is walked at the terrain's own step:
           a two-unit chord across the hollow between two mounds stood up out
           of the grass as a dark sliver (The Summit Shrine's ring). */
        var humps = pad.bumps && pad.bumps.length && !pad.field;
        var pts = padOutline(pad, humps ? terrainRes(pad) : TERRAIN_RES * 2, humps);
        var n = pts.length;
        var pos = new Float32Array(n * 6 * 3);
        var i, j = 0, a, b, ay, by;
        for (i = 0; i < n; i++) {
            a = pts[i]; b = pts[(i + 1) % n];
            ay = P.padHeight(pad, a[0], a[1]) - cy - sunk(pad, a);
            by = P.padHeight(pad, b[0], b[1]) - cy - sunk(pad, b);
            var ax = a[0] - cx, az = a[1] - cz, bx = b[0] - cx, bz = b[1] - cz;
            // Never above the rim: where a shaped green dips under `base` the
            // wall stood up out of it as a dark lip.
            var ab = Math.min(base, ay - 0.1), bb = Math.min(base, by - 0.1);
            // Two triangles, wound so the outside faces out.
            pos[j++] = ax; pos[j++] = ay; pos[j++] = az;
            pos[j++] = bx; pos[j++] = bb; pos[j++] = bz;
            pos[j++] = bx; pos[j++] = by; pos[j++] = bz;
            pos[j++] = ax; pos[j++] = ay; pos[j++] = az;
            pos[j++] = ax; pos[j++] = ab; pos[j++] = az;
            pos[j++] = bx; pos[j++] = bb; pos[j++] = bz;
        }
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geo.computeVertexNormals();
        return roundRock(geo);
    }

    /* …and the same wall on a cliff that is weathered (courses `cliff`,
       `butte`) with contours on its top, which is what a sculpted green makes
       of a clifftop. As one quad a chord it was a drum with corners. It is
       drawn in rows, each pulled in from the outline as `weatherWall` does it
       and for the same reasons: only ever in, and never at the rim. The waves
       run along the outline rather than round the middle, for a shelf can be
       four times as long as it is wide. On an island the sea has also eaten a
       notch into the foot. */
    var WEATHER_STEP = 0.35;
    function weatheredSkirt(pad, base, cx, cy, cz) {
        var pts = padOutline(pad, WEATHER_STEP, true), n = pts.length, run = [0], i, k, q;
        for (i = 0; i < n; i++) {
            q = pts[(i + 1) % n];
            run.push(run[i] + Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]));
        }
        var turn = Math.PI * 2 / run[n], w1 = Math.max(3, Math.round(run[n] / 3.4)) * turn, w2 = Math.max(5, Math.round(run[n] / 1.5)) * turn;
        var seed = pad.x * 0.37 + pad.z * 0.61, top = pts.map(function (p) { return P.padHeight(pad, p[0], p[1]) - cy; });
        var tall = Math.max.apply(null, top) - base, rows = Math.min(9, Math.max(3, Math.ceil(tall / 0.3)));
        var foot = pad.shelf ? pad.shelf.y + 0.55 - cy : null;
        var at = [];
        for (i = 0; i < n; i++) {
            var a = pts[(i + n - 1) % n], b = pts[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
            // Inwards, off the chord between the two neighbours (the outline is walked with the ground on its left).
            var ix = -(b[1] - a[1]) / l, iz = (b[0] - a[0]) / l, low = Math.min(base, top[i] - 0.1);
            for (k = 0; k <= rows; k++) {
                var y = top[i] + (low - top[i]) * k / rows, below = top[i] - y, wy = y + cy;
                var f = 0.5 + 0.32 * Math.sin(run[i] * w1 + seed + wy * 0.5) +
                    0.18 * Math.sin(run[i] * w2 - seed * 1.7 + wy * 1.3 + Math.sin(run[i] * w1 * 2 + seed) * 1.2);
                var gully = Math.min(1, Math.max(0, (f - 0.55) / 0.4));
                var cut = WEATHER_DEEP * (0.3 * f + 0.7 * gully * gully * (3 - 2 * gully)) * Math.min(1, below / 0.5);
                if (foot !== null) cut += 0.3 * Math.max(0, 1 - Math.pow((y - foot) / 0.4, 2)) * Math.min(1, below / 0.5);
                at.push([pts[i][0] - cx + ix * cut, y, pts[i][1] - cz + iz * cut]);
            }
        }
        var pos = [];
        function put(v) { pos.push(v[0], v[1], v[2]); }
        for (i = 0; i < n; i++) for (k = 0; k < rows; k++) {
            var A = at[i * (rows + 1) + k], B = at[(i + 1) % n * (rows + 1) + k];
            var C2 = at[i * (rows + 1) + k + 1], D = at[(i + 1) % n * (rows + 1) + k + 1];
            put(A); put(D); put(B); put(A); put(C2); put(D);
        }
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.computeVertexNormals();
        return roundRock(geo, 6);
    }

    /* Cut the ground away under anything laid into it.

       An inlay — a round green, a bunker — sits a hair above the terrain and
       is opaque, so at first glance the ground beneath it cannot matter. It
       does, twice. The terrain grows grass, and a stack of blades a sixth of a
       unit tall goes straight up through a bunker that is only twelve
       millimetres above it: sand with a lawn on it. And the cup is a hole
       punched through the green, so the ground behind that hole is what you
       see when you look into it — an unbroken sheet of turf where the hole
       should be, which is a green with no hole in it at all.

       The ground and the grass on it want opposite rules, and get them.

       The *ground* loses only triangles that are entirely under an inlay,
       because it must not leave a gap: cut it any harder and there is a ragged
       hole of open sky a grid cell wide around every green on the course. What
       survives inside the rim is hidden under the disc, so it costs nothing.

       The *grass* may not keep a single blade inside one, because it is a
       sixth of a unit tall and the disc is twelve millimetres up: one
       surviving triangle is a tuft standing in the sand. It used to lose every
       triangle with so much as a corner under an inlay, and that left a grid
       cell of bare ground all the way round every green and every bunker on
       the course — a pale, stair-stepped ring, cut to the terrain grid rather
       than to the thing it was supposed to be a collar for. It read as a
       mistake because it was one: the shape of it came from the mesh and not
       from the hole.

       So the grass is *conformed* to the outline instead. A triangle wholly
       inside an inlay goes, as before; a triangle that straddles the rim keeps
       its place and has each corner that fell inside pulled out onto the
       outline itself — radially, and back onto the ground's own height field
       at its new spot, so the mat still lies on the ground it grew from. The
       mesh is indexed, so a corner moved for one triangle moves for every
       triangle that shares it and the mat cannot tear. What comes out is grass
       that stops exactly where the green starts, on the same curve the disc is
       drawn from and with no ground showing between the two. */
    var COVER_STEPS = 8, COVER_INSET = 0.04;
    function cutUnder(geo, cover, cx, cz, any, pad, cy) {
        var pos = geo.attributes.position, idx = geo.index;
        if (!idx || !cover.length) return geo;
        var pa = pos.array, ia = idx.array, vCount = pos.count, iCount = idx.count;
        var cLen = cover.length;
        // One-based inlay indices. A surveyed estate can exceed 255 discs.
        // Wrapping them pulls bank vertices towards a different fairway.
        var inside = new Uint16Array(vCount), i, j, wx, wz;
        for (i = 0; i < vCount; i++) {
            wx = cx + pa[i * 3]; wz = cz + pa[i * 3 + 2];
            for (j = 0; j < cLen; j++) {
                var cj = cover[j];
                if (wx < cj.x || wx > cj.x + cj.w || wz < cj.z || wz > cj.z + cj.d) continue;
                if (P.padContains(cj, wx, wz)) {
                    inside[i] = j + 1;
                    break;
                }
            }
        }
        var keep = [], pockets = {}, stays = new Uint8Array(vCount), a, b, c, n;
        // Under a disc and clear of its rim: the disc is drawn as a polygon,
        // whose sides fall a little inside the curve physics uses.
        function inCover(x, z) {
            var bx = cx + x, bz = cz + z;
            for (var k = 0; k < cLen; k++) {
                var d = cover[k];
                if (bx < d.x || bx > d.x + d.w || bz < d.z || bz > d.z + d.d) continue;
                var qx = bx, qz = bz;
                if (d.r) {
                    var dx = qx - d.x - d.w * 0.5, dz = qz - d.z - d.d * 0.5;
                    var q2 = dx * dx + dz * dz;
                    if (q2 > d.r * d.r) continue;
                    var l = Math.sqrt(q2) || 1;
                    qx += dx / l * COVER_INSET; qz += dz / l * COVER_INSET;
                }
                if (P.padContains(d, qx, qz)) return true;
            }
            return false;
        }
        // Every point of a fine lattice over the triangle under some disc.
        // The middle and the edge midpoints alone missed the notch where two
        // discs meet, which left slits of open sky beside fairways.
        var invSteps = 1 / COVER_STEPS;
        function covered(a, b, c) {
            var ax = pa[a * 3], az = pa[a * 3 + 2];
            var bx = pa[b * 3], bz = pa[b * 3 + 2];
            var qx = pa[c * 3], qz = pa[c * 3 + 2];
            var st = COVER_STEPS, u, v, w;
            for (u = 0; u <= st; u++) {
                for (v = 0; v <= st - u; v++) {
                    w = st - u - v;
                    if (!inCover((ax * u + bx * v + qx * w) * invSteps, (az * u + bz * v + qz * w) * invSteps)) return false;
                }
            }
            return true;
        }
        function round(v) { return !!cover[inside[v] - 1].r; }
        // All of it inside one disc's inner circle: no lattice needed.
        function deep(a, b, c) {
            var ia0 = inside[a];
            if (ia0 !== inside[b] || ia0 !== inside[c]) return false;
            var d = cover[ia0 - 1];
            if (!d.r) return false;
            var r = Math.min(d.rIn || 0, d.r) - COVER_INSET;
            if (r <= 0) return false;
            var r2 = r * r, ox = d.x + d.w * 0.5 - cx, oz = d.z + d.d * 0.5 - cz;
            var dx = pa[a * 3] - ox, dz = pa[a * 3 + 2] - oz;
            if (dx * dx + dz * dz > r2) return false;
            dx = pa[b * 3] - ox; dz = pa[b * 3 + 2] - oz;
            if (dx * dx + dz * dz > r2) return false;
            dx = pa[c * 3] - ox; dz = pa[c * 3 + 2] - oz;
            return dx * dx + dz * dz <= r2;
        }
        for (i = 0; i < iCount; i += 3) {
            a = ia[i]; b = ia[i + 1]; c = ia[i + 2];
            n = (inside[a] ? 1 : 0) + (inside[b] ? 1 : 0) + (inside[c] ? 1 : 0);
            // Three corners inside different mowing discs can still span
            // uncovered rough between them. Keep the solid ground underneath
            // only where the triangle really reaches past the discs. Kept
            // under an overlap, its long flat face poked through the turf as
            // a dark patch (Sveg 5's approach).
            // One disc's waved rim is not convex either, so the same goes for
            // three corners in the same disc.
            if (n === 3 && (any && R.estateEdges || !R.estateEdges && !(round(a) && round(b) && round(c)) || deep(a, b, c) || covered(a, b, c))) continue;
            // …and is cut finer below: the pocket between two of them.
            if (!R.estateEdges && (n === 3 || n === 2 && inside[a] !== inside[b] && inside[b] !== inside[c] && inside[a] !== inside[c])) pockets[keep.length] = true;
            keep.push(a, b, c);
            stays[a] = stays[b] = stays[c] = 1;
        }
        geo.setIndex(keep);
        /* And then the corners that stayed while standing inside something —
           in a second pass, so that a vertex is moved once whichever of its
           triangles is walked first, and so that the walk above sees every
           triangle in the shape it was built with. */
        // A surveyed estate cuts its bunkers in the shader.
        // A coarse ground triangle can bridge a hollow in a sculpted green
        // and show through it (The Tarn). Trim it just inside the rim as
        // for a bunker, keeping the small overlap that seals the edge.
        var discs = R.estateEdges ? [] : cover.filter(function (d) {
            return d.r && (any || d.kind === 'sand' || (d.kind === 'green' && d.sculpted));
        });
        if (any) {
            for (i = 0; i < vCount; i++) {
                if (inside[i] && stays[i] && !(!R.estateEdges && cover[inside[i] - 1].r)) {
                    conform(pos, i, cover[inside[i] - 1], cx, cz, pad, cy);
                }
            }
            pos.needsUpdate = true;
        }
        if (discs.length) cutRound(geo, discs, cx, cz, cy, any ? pad : null, pockets);
        return geo;
    }

    /* The ground stops at a bunker's rim. The sand is dished and the grid is
       coarse, so a triangle across the rim spanned the dish and stood up out
       of the sand as a wedge of grass. Lowering its inner corner (v1.519.0)
       only made the wedge thinner. It is cut along the rim instead, a hair
       inside it, and the cut edge lies just under the sand, so there is
       neither a chip nor a gap. The turf (`turf`, its pad) is cut on the rim
       itself, and round greens and fairways the same way: pulling its corners
       out to the rim (`conform`) left triangles lying right across a bunker
       smaller than two cells (one of Lyngvik's was all but buried), and
       folded cells over each other beside a green, in bright square chips.
       A triangle with its corners in different discs (`pockets`) can hold a
       gap between them that no corner sees: it is quartered three times
       first. Dropped, it left bare wedges between a bunker and the edge of a
       fairway (Blossom 5, until v1.529.2). */
    var RIM_TUCK = 0.03;
    /* A green's drawn rim is a chain of chords, up to this far inside its
       curve. Turf cut on the curve itself left the pale bed bare along each
       of them, as a white line round the green (Parkland 5). Not at sand,
       whose lip the grass must not hang over. */
    var TURF_TUCK = 0.05;
    function cutRound(geo, discs, cx, cz, cy, turf, pockets) {
        var idx = geo.index.array, pos = geo.attributes.position, n0 = pos.count, keep = [], made = {}, count = n0;
        // How far outside the nearest rim a point is; under it is < 0.
        function off(x, z, who) {
            var least = Infinity, k, d, dx, dz, o;
            for (k = 0; k < discs.length; k++) {
                d = discs[k];
                dx = x - d.x - d.w / 2; dz = z - d.z - d.d / 2;
                o = Math.sqrt(dx * dx + dz * dz);
                if (o > d.r + 6) continue;
                o -= P.padRadius(d, Math.atan2(dz, dx)) - (!turf ? RIM_TUCK : d.kind === 'sand' ? 0 : TURF_TUCK);
                if (o < least) { least = o; if (who) who.at = d; }
            }
            return least;
        }
        var s = [], any = false, v, t;
        for (v = 0; v < n0; v++) {
            s[v] = off(cx + pos.getX(v), cz + pos.getZ(v));
            if (s[v] < 0) any = true;
        }
        if (!any) return;
        var names = Object.keys(geo.attributes), attrs = names.map(function (k) {
            var a = geo.attributes[k];
            return { name: k, size: a.itemSize, src: a, data: Array.prototype.slice.call(a.array, 0, a.count * a.itemSize), norm: a.normalized };
        });
        var P3 = attrs[names.indexOf('position')].data, mids = {};
        function between(a, b, f) {
            for (var k = 0; k < attrs.length; k++) {
                var A = attrs[k];
                for (var i = 0; i < A.size; i++) A.data.push(A.data[a * A.size + i] + (A.data[b * A.size + i] - A.data[a * A.size + i]) * f);
            }
            return count++;
        }
        function mid(a, b) {
            var key = Math.min(a, b) + '_' + Math.max(a, b);
            if (mids[key] === undefined) {
                var m = mids[key] = between(a, b, 0.5);
                s[m] = off(cx + P3[m * 3], cz + P3[m * 3 + 2]);
            }
            return mids[key];
        }
        function cut(a, b) {
            var t2;
            if (a > b) { t2 = a; a = b; b = t2; }
            var key = a + '_' + b, lo = 0, hi = 1, m, n, f, who = {};
            if (made[key] !== undefined) return made[key];
            var ax = cx + P3[a * 3], az = cz + P3[a * 3 + 2], bx = cx + P3[b * 3], bz = cz + P3[b * 3 + 2], under = s[a] < 0;
            // The rim is a curve, so it is searched for rather than read off.
            for (n = 0; n < 12; n++) {
                m = (lo + hi) / 2;
                if ((off(ax + (bx - ax) * m, az + (bz - az) * m) < 0) === under) lo = m; else hi = m;
            }
            f = (lo + hi) / 2;
            m = between(a, b, f);
            s[m] = 0;
            off(ax + (bx - ax) * f, az + (bz - az) * f, who);
            P3[m * 3 + 1] = P.padHeight(turf || who.at, ax + (bx - ax) * f, az + (bz - az) * f) - cy - (turf ? 0 : 0.004);
            return (made[key] = m);
        }
        function clip(T, finer) {
            var poly = [], i, a, b;
            if (finer) {
                var ab = mid(T[0], T[1]), bc = mid(T[1], T[2]), ca = mid(T[2], T[0]);
                [[T[0], ab, ca], [ab, T[1], bc], [ca, bc, T[2]], [ab, bc, ca]].forEach(function (q) { clip(q, finer - 1); });
                return;
            }
            for (i = 0; i < 3; i++) {
                a = T[i]; b = T[(i + 1) % 3];
                if (s[a] >= 0) poly.push(a);
                if ((s[a] >= 0) !== (s[b] >= 0)) poly.push(cut(a, b));
            }
            for (i = 1; i + 1 < poly.length; i++) keep.push(poly[0], poly[i], poly[i + 1]);
        }
        for (t = 0; t < idx.length; t += 3) clip([idx[t], idx[t + 1], idx[t + 2]], pockets[t] ? 3 : 0);
        if (count > n0) attrs.forEach(function (A) {
            geo.setAttribute(A.name, new THREE.BufferAttribute(new A.src.array.constructor(A.data), A.size, A.norm));
        });
        geo.setIndex(keep);
    }

    /* One vertex of the grass mat, pushed out of an inlay and onto its edge.

       Straight out from the inlay's middle, which is not quite the nearest
       point on a waved outline but is within a millimetre of it at the depth
       of wave a green carries — and unlike the nearest point it cannot fold
       two neighbouring vertices onto the same place. The height comes back
       off the pad the mat belongs to, because the vertex has moved across
       ground that rolls. */
    function conform(pos, i, inlay, cx, cz, pad, cy) {
        // A square strip laid in (a tour fairway) has no radius to be pulled
        // on to — padRadius of one is NaN — so its edge is left ragged by half
        // a cell, under the strip.
        if (!inlay.r) return;
        var qx = inlay.x + inlay.w / 2, qz = inlay.z + inlay.d / 2;
        var dx = cx + pos.getX(i) - qx, dz = cz + pos.getZ(i) - qz;
        var d = Math.hypot(dx, dz);
        var ang = d > 1e-6 ? Math.atan2(dz, dx) : 0;
        var rr = P.padRadius(inlay, ang);
        var wx = qx + Math.cos(ang) * rr, wz = qz + Math.sin(ang) * rr;
        pos.setX(i, wx - cx);
        pos.setZ(i, wz - cz);
        if (pad) pos.setY(i, P.padHeight(pad, wx, wz) - cy);
    }

    /* One axis of the terrain grid, as a list of coordinates rather than a
       segment count — which is the whole reason this is not PlaneGeometry any
       more. A pad that holds the cup needs a square hole in it for the cup's
       own patch, and a hole cut at the nearest grid line is a hole in the
       wrong place. Insert the cut's two edges into the coordinate list and
       drop the grid lines between them, and the hole comes out exactly where
       it was asked for with the quads around it still meeting it corner to
       corner. */
    function axis(a, b, res, cut, spans, keep) {
        var n = Math.max(1, Math.round((b - a) / res)), i, k, t, v = [];
        for (i = 0; i <= n; i++) {
            t = a + (b - a) * i / n;
            if (cut && !keep && t > cut[0] - 1e-4 && t < cut[1] + 1e-4) continue;
            v.push(t);
        }
        if (spans) {
            for (k = 0; k < spans.length; k++) {
                var s0 = Math.max(a, spans[k][0]), s1 = Math.min(b, spans[k][1]);
                if (s1 - s0 < 1e-3) continue;
                var sn = Math.max(1, Math.round((s1 - s0) / spans[k][2]));
                for (i = 0; i <= sn; i++) {
                    t = s0 + (s1 - s0) * i / sn;
                    if (cut && !keep && t > cut[0] - 1e-4 && t < cut[1] + 1e-4) continue;
                    v.push(t);
                }
            }
        }
        if (cut) v.push(cut[0], cut[1]);
        v.sort(function (p, q) { return p - q; });
        if (spans) {
            var out = [v[0]];
            for (i = 1; i < v.length; i++) if (v[i] - out[out.length - 1] > 1e-3) out.push(v[i]);
            if (out[out.length - 1] < b - 1e-4) out.push(b);
            return out;
        }
        return v;
    }

    /* Where a pad's sides are at a given z: its own cell, unless one side is
       a mown line (courses.mow), in which case physics says where — the one
       function the ball asks as well, so the grass stops where the fairway
       does. */
    function edgesAt(pad, z) {
        return [pad.west ? P.mowEdge(pad.west, z) : pad.x,
                pad.east ? P.mowEdge(pad.east, z) : pad.x + pad.w];
    }

    /* The grid of a mown pad, row by row, stretched between its two edges.

       The columns are still the cell's own — what is moved is each row of
       vertices, squeezed or spread so its first and last land exactly on the
       edges at that z. That keeps the grid a grid (no triangle collapses to a
       line, so the normals are the ground's) and makes the edge exact at
       every row, which is also the row the pad on the other side samples, so
       the two meet vertex for vertex.

       The cup's square is the one thing that may not move: the grid has a
       hole cut for it at fixed columns and a patch stitched into that hole.
       So the squeeze is done either side of it and the columns through it are
       left where they are. A mown line never comes within a patch of a pin —
       there is a green over every cup on a mown hole — and if one did, the
       edge gives way rather than the hole, a few centimetres under a green
       where nothing is drawn on top of the ground but grass.

       On a wide pad only the columns near the line move. A fairway's rounded
       end pulls its edge in by several units over the last row, and spread
       over the whole pad that slanted every row beside it: on Lyngvik it
       drew a strip of grass across the burn, ten units from any fairway. */
    function mownFit(pad, xs, zs, cx, cz, cut) {
        if (!pad.west && !pad.east) return null;
        var nx = xs.length, x0 = xs[0], x1 = xs[nx - 1], lo = [], hi = [], j, e;
        var ca = cut ? cut.x - cut.h : 0, cb = cut ? cut.x + cut.h : 0;
        for (j = 0; j < zs.length; j++) {
            e = edgesAt(pad, cz + zs[j]);
            lo.push(cut ? Math.min(e[0] - cx, ca - 0.05) : e[0] - cx);
            hi.push(cut ? Math.max(e[1] - cx, cb + 0.05) : e[1] - cx);
        }
        function reach(edge, at) {
            return 2 + 2.5 * edge.reduce(function (m, v) { return Math.max(m, Math.abs(v - at)); }, 0);
        }
        var rl = reach(lo, x0), rr = reach(hi, x1);
        if (rl + rr < (cut ? 2 * Math.min(ca - x0, x1 - cb) : x1 - x0)) return function (i, j) {
            var x = xs[i];
            if (x < x0 + rl) return lo[j] + (x - x0) / rl * (x0 + rl - lo[j]);
            if (x > x1 - rr) return hi[j] - (x1 - x) / rr * (hi[j] - x1 + rr);
            return x;
        };
        return function (i, j) {
            var x = xs[i];
            if (!cut) return lo[j] + (x - x0) / (x1 - x0) * (hi[j] - lo[j]);
            if (x <= ca) return ca - x0 < 1e-6 ? lo[j] : lo[j] + (x - x0) / (ca - x0) * (ca - lo[j]);
            if (x >= cb) return x1 - cb < 1e-6 ? hi[j] : cb + (x - cb) / (x1 - cb) * (hi[j] - cb);
            return x;
        };
    }

    /* A rectangle of ground, subdivided and pushed into shape by the same
       function the ball stands on — with a square missing from it where the
       cup goes, if this is the pad the cup is cut into.

       Indexed, because the ground is meant to be smooth: `computeVertexNormals`
       on a shared vertex averages the faces that meet there, and on a
       non-indexed grid every triangle would get its own normal and a dune
       would come out looking like a pile of shards. */
    /* Fine rows and columns only where the small humps are (v1.519.0).

       One bunker's lip in a long row asks for half-unit cells, and used to get
       them from end to end, with every layer of grass over it paying again.
       So the grid is planned as if the small humps were not there, and drawn
       fine through the bands of it they stand in. Null where that saves less
       than a fifth. */
    var SMALL = [1.6, 2.2, 3];
    // The humps under `small` wide, and the step the rest of them ask for.
    function sorted(humps, small) {
        var least = Infinity, little = [], i;
        for (i = 0; i < humps.length; i++) {
            if (sizeOf(humps[i]) < small) little.push(humps[i]); else least = Math.min(least, sizeOf(humps[i]));
        }
        return { little: little, base: Math.max(TERRAIN_MIN, Math.min(TERRAIN_RES, least / 3)) };
    }
    function fineSpans(pad, res) {
        var on = humpsOn(pad), best = null, all = pad.w * pad.d / (res * res);
        SMALL.forEach(function (small) {
            var s = sorted(on, small), base = s.base;
            if (!s.little.length || base <= res) return;
            var x = bands(s.little, 'cx', pad.x, pad.x + pad.w), z = bands(s.little, 'cz', pad.z, pad.z + pad.d);
            var cells = ((pad.w - x.len) / base + x.len / res) * ((pad.d - z.len) / base + z.len / res);
            if (cells < all * 0.8 && (!best || cells < best.cells)) best = { cells: cells, base: base, x: x, z: z };
        });
        return best;
    }
    /* Pads either side of a mown line meet along a curve, so they have to walk
       it by the same steps, or slits of sky open between two chords. The
       ground that one line joins up shares one set of steps, fine where any of
       it has to be, whatever lengths its pads were cut to. */
    function mownSteps(pads) {
        var plain = pads.filter(function (p) {
            return (p.west || p.east) && !p.r && !p.inlay && !p.lane && !p.res && !p.resZ && !p.field && !p.voids && !p.refine;
        });
        var lines = [], sets = [], at = new Map();
        function group(line) {
            var i = lines.indexOf(line);
            if (i < 0) { i = lines.length; lines.push(line); sets.push(i); }
            while (sets[i] !== i) i = sets[i];
            return i;
        }
        plain.forEach(function (p) {
            if (p.west && p.east) sets[group(p.west.r)] = group(p.east.r);
        });
        var joined = {};
        plain.forEach(function (p) {
            var g = group((p.west || p.east).r);
            (joined[g] || (joined[g] = [])).push(p);
        });
        Object.keys(joined).forEach(function (g) {
            var ends = [], out = [];
            joined[g].forEach(function (p) { ends.push(p.z, p.z + p.d); });
            ends.sort(function (a, b) { return a - b; });
            ends = ends.filter(function (z, i) { return !i || z - ends[i - 1] > 1e-4; });
            for (var i = 0; i + 1 < ends.length; i++) out.push(steps(joined[g], ends[i], ends[i + 1]));
            joined[g].forEach(function (p) {
                var zs = [p.z];
                out.forEach(function (o) {
                    if (o.z0 > p.z - 1e-4 && o.z1 < p.z + p.d + 1e-4) zs = zs.concat(o.zs);
                });
                at.set(p, zs);
            });
        });
        // From one end of a pad in the group to the next: the steps after z0.
        function steps(all, z0, z1) {
            var humps = [], res = TERRAIN_RES, base, spans = [], least;
            all.forEach(function (p) {
                if (p.z > z0 + 1e-4 || p.z + p.d < z1 - 1e-4) return;
                humpsOn(p).forEach(function (h) {
                    if (h.cz + h.r > z0 && h.cz - h.r < z1 && humps.indexOf(h) < 0) humps.push(h);
                });
            });
            humps.forEach(function (h) { res = Math.max(TERRAIN_MIN, Math.min(res, sizeOf(h) / 3)); });
            base = res; least = (z1 - z0) / res;
            SMALL.forEach(function (small) {
                var s = sorted(humps, small), z, n;
                if (!s.little.length || s.base <= res) return;
                z = bands(s.little, 'cz', z0, z1);
                n = (z1 - z0 - z.len) / s.base + z.len / res;
                if (n < least) { least = n; base = s.base; spans = z; }
            });
            return { z0: z0, z1: z1, zs: stepped(z0, z1, base, res, spans).slice(1) };
        }
        return at;
    }
    // Where the grid lines of a plain pad run, in the world; null for the rest.
    function gridLines(pad, res) {
        if (pad.r || pad.inlay || pad.lane || pad.res || pad.resZ || pad.field || pad.voids || pad.refine) return null;
        var zs = R.mownAt && R.mownAt.get(pad), fine = fineSpans(pad, res);
        if (!zs && !fine) return null;
        return {
            xs: stepped(pad.x, pad.x + pad.w, fine ? fine.base : res, res, fine ? fine.x : []),
            zs: zs || stepped(pad.z, pad.z + pad.d, fine.base, res, fine.z)
        };
    }
    // The stretches of one side of a pad that some hump stands in, joined up.
    function bands(humps, mid, lo, hi) {
        var out = [], len = 0;
        humps.map(function (h) { return [Math.max(lo, h[mid] - h.r), Math.min(hi, h[mid] + h.r)]; })
            .filter(function (s) { return s[1] > s[0]; })
            .sort(function (p, q) { return p[0] - q[0]; })
            .forEach(function (s) {
                var last = out[out.length - 1];
                if (last && s[0] < last[1] + TERRAIN_RES) last[1] = Math.max(last[1], s[1]);
                else out.push(s);
            });
        // A sliver left over at an end would be a row of needles.
        if (out.length && out[0][0] < lo + TERRAIN_RES) out[0][0] = lo;
        if (out.length && out[out.length - 1][1] > hi - TERRAIN_RES) out[out.length - 1][1] = hi;
        out.forEach(function (s) { len += s[1] - s[0]; });
        out.len = len;
        return out;
    }
    // Those lines round the pad's own middle, with the cup's square left out.
    function around(lines, mid, cut, at) {
        var v = lines.map(function (t) { return t - mid; });
        if (!cut) return v;
        v = v.filter(function (t) { return t < at - cut.h - 1e-4 || t > at + cut.h + 1e-4; });
        v.push(at - cut.h, at + cut.h);
        return v.sort(function (p, q) { return p - q; });
    }
    // One axis: `base` cells, and `res` ones through the bands.
    function stepped(a, b, base, res, spans) {
        var v = [a], at = a;
        function run(to, step) {
            var n = Math.max(1, Math.round((to - at) / step)), from = at, i;
            if (to - at < 1e-4) return;
            for (i = 1; i <= n; i++) v.push(i === n ? to : from + (to - from) * i / n);
            at = to;
        }
        spans.forEach(function (s) { run(s[0], base); run(s[1], res); });
        run(b, base);
        return v;
    }
    // Grid tiles meet at full edges. Tee and stream refinements subdivide
    // just one side of an edge, leaving open cracks if the coarser neighbour
    // spans that elevation change with a single straight triangle.
    function tileAxes(pad, res, cx, cz, cut) {
        var xSpans = pad.refine ? pad.refine.map(function (r) { return [r.x0 - cx, r.x1 - cx, r.res]; }) : null;
        var zSpans = pad.refine ? pad.refine.map(function (r) { return [r.z0 - cz, r.z1 - cz, r.res]; }) : null;
        // The lines the cup's square drops leave a coarse row and column right
        // across the pad; a drain in one of them (pad.voids) needs them kept.
        // So does a mini hole's curved ground: without them a crater round a cup
        // was drawn with one cell for each of its four sides (The Cone).
        var keep = !!pad.voids || !!(R.miniGround && pad.bumps && pad.bumps.length);
        var lines = gridLines(pad, res);
        if (lines) return { xs: around(lines.xs, cx, cut, cut && cut.x), zs: around(lines.zs, cz, cut, cut && cut.z) };
        return {
            xs: axis(-pad.w / 2, pad.w / 2, res, cut && [cut.x - cut.h, cut.x + cut.h], xSpans, keep),
            zs: axis(-pad.d / 2, pad.d / 2, pad.resZ || res, cut && [cut.z - cut.h, cut.z + cut.h], zSpans, keep)
        };
    }
    function estateEdges(pads) {
        var data = new Map(), at = new Map();
        function key(x, z) { return x.toFixed(5) + ',' + z.toFixed(5); }
        pads.forEach(function (p) {
            if (p.r || p.inlay || !p.field || !p.field[0] || !p.field[0].grid) return;
            var grid = tileAxes(p, terrainRes(p), p.x + p.w / 2, p.z + p.d / 2, null);
            data.set(p, grid);
            at.set(key(p.x, p.z), grid);
        });
        // Split only boundary triangles. Propagating every stream sample
        // across the whole row and column multiplies Tyresö's vertices by 11.
        function missing(local, other) {
            var extra = [], j = 0;
            for (var i = 0; i + 1 < local.length; i++) {
                while (j < other.length && other[j] < local[i + 1] - 1e-6) {
                    if (other[j] > local[i] + 1e-6) (extra[i] || (extra[i] = [])).push(other[j]);
                    j++;
                }
            }
            return extra;
        }
        data.forEach(function (g, p) {
            var east = at.get(key(p.x + p.w, p.z)), north = at.get(key(p.x, p.z + p.d));
            if (east) {
                g.east = missing(g.zs, east.zs);
                east.west = missing(east.zs, g.zs);
            }
            if (north) {
                g.north = missing(g.xs, north.xs);
                north.south = missing(north.xs, g.xs);
            }
        });
        return data;
    }

    function terrainGeometry(pad, res, cx, cy, cz, cut, cover, anyCut) {
        var edges = !cut && R.estateEdges && R.estateEdges.get(pad);
        var grid = edges || tileAxes(pad, res, cx, cz, cut);
        var xs = grid.xs, zs = grid.zs;
        var nx = xs.length, nz = zs.length;
        var pos = new Float32Array(nx * nz * 3);
        var uv = new Float32Array(nx * nz * 2);
        var idx = [], i, j, k, x, fit = mownFit(pad, xs, zs, cx, cz, cut);

        var extra = [];
        function vertex(x, z) {
            var index = nx * nz + extra.length / 3;
            extra.push(x, P.padHeight(pad, cx + x, cz + z) - cy, z);
            return index;
        }
        function splitEdgeCell() {
            var west = i === 0 && edges.west && edges.west[j];
            var north = j === nz - 2 && edges.north && edges.north[i];
            var east = i === nx - 2 && edges.east && edges.east[j];
            var south = j === 0 && edges.south && edges.south[i];
            if (!west && !north && !east && !south) return false;
            var mid = vertex((xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2);
            var last = a, t;
            function to(next) { idx.push(last, next, mid); last = next; }
            if (west) for (t = 0; t < west.length; t++) to(vertex(xs[i], west[t]));
            to(b);
            if (north) for (t = 0; t < north.length; t++) to(vertex(north[t], zs[j + 1]));
            to(c);
            if (east) for (t = east.length - 1; t >= 0; t--) to(vertex(xs[i + 1], east[t]));
            to(d);
            if (south) for (t = south.length - 1; t >= 0; t--) to(vertex(south[t], zs[j]));
            to(a);
            return true;
        }
        var rp = [0, 0], zz;
        for (i = 0; i < nx; i++) {
            for (j = 0; j < nz; j++) {
                k = i * nz + j;
                x = fit ? fit(i, j) : xs[i];
                zz = zs[j];
                // A rounded corner bends the grid on to its curve.
                if (pad.round) {
                    ontoRound(pad, cx + x, cz + zz, rp);
                    x = rp[0] - cx; zz = rp[1] - cz;
                }
                pos[k * 3] = x;
                pos[k * 3 + 1] = P.padHeight(pad, cx + x, cz + zz) - cy;
                pos[k * 3 + 2] = zz;
            }
        }
        for (i = 0; i < nx - 1; i++) {
            for (j = 0; j < nz - 1; j++) {
                if (cut &&
                    xs[i] >= cut.x - cut.h - 1e-4 && xs[i + 1] <= cut.x + cut.h + 1e-4 &&
                    zs[j] >= cut.z - cut.h - 1e-4 && zs[j + 1] <= cut.z + cut.h + 1e-4) continue;
                var a = i * nz + j, b = i * nz + j + 1;
                var c = (i + 1) * nz + j + 1, d = (i + 1) * nz + j;
                if (edges && splitEdgeCell()) continue;
                // Wound so the face looks up: see the note on the plane's own
                // rotation above — a triangle going round this way in x/z has
                // its normal along +y.
                idx.push(a, b, c, a, c, d);
            }
        }

        if (extra.length) {
            var joined = new Float32Array(pos.length + extra.length);
            joined.set(pos);
            joined.set(extra, pos.length);
            pos = joined;
            uv = new Float32Array(pos.length / 3 * 2);
        }
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        geo.setIndex(idx);
        // Its rows and columns, which farCells reads the squares back from.
        geo.userData.grid = [nx, nz];
        // …and then take out whatever is laid into this pad. Two cuts on one
        // grid: the square for the cup's own patch is a hole in the *index*
        // built above, and this is the same idea applied to the inlays.
        if (cover) cutUnder(geo, cover, cx, cz, anyCut, pad, cy);
        geo.computeVertexNormals();
        fieldNormals(geo, pad, cx, cz);
        return geo;
    }

    /* Light a real estate's laser ground by the ground, not by the mesh.

       The scan is a grid of samples a few metres apart, read back bilinearly,
       and the mesh drawn over it is coarser still in play. Normals averaged
       from those triangles keep every crease, and each tile averages only its
       own faces, so the edges between tiles showed as seams: on Sveg the
       ground read as polygons (the owner, 2026-12-15). Here each vertex takes
       the slope of the height field itself across one sample either side.
       That is continuous from tile to tile and smooths the facets, while the
       surface the ball rolls on stays exactly where it was. */
    function fieldNormals(geo, pad, cx, cz, any) {
        /* A mini golf hole's mounds and banks are written as curves, so they
           are lit as curves: the slope is asked of the ground a hand's width
           either side. Averaged off the triangles, The Cone was a cut gem
           (the owner, circling it, v1.540.0: "Non smooth in my mind"). */
        var curved = pad.bumps && pad.bumps.length && (R.miniGround || pad.bumps.some(function (m) { return m.brow; }));
        if (!R.estateEdges && !curved) return;
        var grid = pad.field && pad.field[0] && pad.field[0].grid;
        if (!grid && !pad.fairwayPaint && !any && !curved) return;
        var coarse = grid ? grid.d : curved ? 0.08 : 0.5, e = coarse;
        // A tee's own bank (courses.js → svegField) is finer than the course.
        var banks = (pad.field || []).filter(function (t) { return t.fine; }).map(function (t) { return t.grid; });
        var pos = geo.attributes.position, nor = geo.attributes.normal, i, x, z, gx, gz, l;
        for (i = 0; i < pos.count; i++) {
            x = cx + pos.getX(i); z = cz + pos.getZ(i);
            e = coarse;
            for (var b = 0; b < banks.length; b++) {
                var B = banks[b];
                if (x > B.x0 && z > B.z0 && x < B.x0 + (B.nx - 1) * B.d && z < B.z0 + (B.nz - 1) * B.d) e = Math.min(e, B.d);
            }
            gx = (P.padHeight(pad, x + e, z) - P.padHeight(pad, x - e, z)) / (2 * e);
            gz = (P.padHeight(pad, x, z + e) - P.padHeight(pad, x, z - e)) / (2 * e);
            if (!isFinite(gx) || !isFinite(gz)) continue;
            l = Math.sqrt(gx * gx + 1 + gz * gz);
            nor.setXYZ(i, -gx / l, 1 / l, -gz / l);
        }
        nor.needsUpdate = true;
    }

    // How far a disc's lip reaches out and under (discTerrainGeometry). The
    // sink also covers ground drawn coarser than the disc beside it.
    var LIP_OUT = 0.12, LIP_SINK = 0.06;

    /* The top of a disc of ground, as rings and sectors rather than as a grid.

       A dished bunker on Whinstone is a disc pad with humps in it, and a grid
       clipped to a circle would give it a staircase for a rim — which on the
       one pad whose whole outline the player can see would be the first thing
       the eye found. Rings go round the outline instead, so the edge is the
       edge, and the middle is subdivided finely enough to hold the dish. */
    var BENCH_R = 8, BENCH_CELL = 0.45;
    function discTerrainGeometry(pad, res, cx, cy, cz) {
        var r = pad.r;
        var bumped = pad.bumps && pad.bumps.length > 0;
        var rings, sect;
        if (pad.fairwayPaint && pad.res) {
            // Laser-traced fairway patches carry an explicit grid-matched res;
            // honor it directly instead of clamping to bunker-lip density.
            rings = Math.max(3, Math.round(r / res));
            sect = Math.max(24, Math.round(2 * Math.PI * r / Math.max(res, 0.72)));
        } else if (pad.kind === 'sand') {
            rings = Math.max(bumped ? 8 : 4, Math.round(r / Math.min(res, bumped ? 0.22 : 0.4)));
            sect = Math.min(96, Math.max(56, Math.round(2 * Math.PI * r / Math.min(res, 0.14))));
        } else {
            rings = Math.max(bumped ? 5 : 3, Math.round(r / Math.min(res, bumped ? 0.35 : 0.5)));
            // A waved rim needs sectors of its own: the tightest harmonic on one
            // is a fifth of a turn, and a rim sampled coarser than that reads as a
            // polygon rather than as a shape.
            sect = Math.max(28, Math.round(2 * Math.PI * r /
                Math.min(res, pad.wave ? 0.3 : 0.6)));
            // A mapped green turns at its own radii (courses.cutTo), so give each
            // one a vertex: a chord across a corner left the lip below short of it.
            // So does a tee, whose corners came out as two cuts of a saw.
            if ((pad.kind === 'green' || pad.teeGrass) && pad.wave && pad.wave.shape) {
                var radii = pad.wave.shape, turn = Math.PI * 2 / radii.length;
                // Twice that on one with a side running nearly at its middle.
                var steep = radii.some(function (v, k) { return Math.abs(radii[(k + 1) % radii.length] - v) > v * turn * 0.8; });
                sect = Math.ceil(sect / radii.length) * radii.length * (steep ? 2 : 1);
            }
        }
        /* A wide bench on a made-up course (Redstone 2's is 68 long): its rim
           wants sectors 0.3 apart, and carried in to the middle they were
           slivers, 110,000 triangles to a layer of turf. So every second one
           ends where the rest are still BENCH_CELL apart, and again further in. */
        var wide = r > BENCH_R && !R.estateEdges && !pad.fairwayPaint && (pad.kind === 'rough' || pad.kind === 'fairway') && !pad.teeGrass;
        if (wide) {
            rings = Math.round(r / Math.min(res, BENCH_CELL));
            sect = Math.ceil(sect / 16) * 16;
        }
        var pos = [], idx = [], i, j, rr, a, px, pz;
        var rads = new Float32Array(sect), cosA = new Float32Array(sect), sinA = new Float32Array(sect);
        var stepA = Math.PI * 2 / sect;
        for (j = 0; j < sect; j++) {
            a = j * stepA;
            rads[j] = P.padRadius(pad, a);
            cosA[j] = Math.cos(a);
            sinA[j] = Math.sin(a);
        }

        // Sectors to a step on each ring, and where each ring's vertices start.
        var skip = [1], first = [0], reach = 0;
        for (j = 0; j < sect; j++) reach = Math.max(reach, rads[j]);
        pos.push(0, P.padHeight(pad, cx, cz) - cy, 0);          // the middle
        for (i = 1; i <= rings; i++) {
            var frac = i / rings, every = 1;
            while (wide && every < 16 && reach * frac * stepA * every * 2 <= BENCH_CELL) every *= 2;
            skip[i] = every; first[i] = pos.length / 3;
            for (j = 0; j < sect; j += every) {
                // Every ring is the outline scaled down, so the rim is the
                // outline itself and the wave on it reaches all the way in
                // rather than being a ripple on the last ring alone.
                rr = rads[j] * frac;
                px = cosA[j] * rr; pz = sinA[j] * rr;
                pos.push(px, P.padHeight(pad, cx + px, cz + pz) - cy, pz);
            }
        }
        /* The lip of a lifted disc on a real course: one ring more, turned
           down into the ground. The disc is drawn a hair over the turf
           (discLift: 13 cm on a green at life size) and the ground under it
           is cut away, so from a ball lying below a green the camera looked
           in under the rim and out at the trees (the owner's screenshot,
           Sveg 1). Part of the disc rather than a wall of its own, so the
           grass grows down it: a bare wall read as a white kerb. */
        var lip = !!R.estateEdges && pad.inlay && pad.kind !== 'sand';
        // …and not where the rim runs under a green: nothing shows there, and
        // Sveg 4's fairway hung its lip in the cup.
        var roofs = (pad.cuts || []).filter(function (p) { return p.kind === 'green'; }), under = [];
        if (lip) {
            var lipDrop = discLift(pad) + LIP_SINK;
            first[rings + 1] = pos.length / 3; skip[rings + 1] = 1;
            for (j = 0; j < sect; j++) {
                rr = rads[j] + LIP_OUT;
                px = cosA[j] * rr; pz = sinA[j] * rr;
                pos.push(px, P.padHeight(pad, cx + px, cz + pz) - cy - lipDrop, pz);
                under.push(roofs.some(function (g) { return P.padContains(g, cx + px, cz + pz); }));
            }
            rings++;
        }
        function at(ring, j) { return ring === 0 ? 0 : first[ring] + (j % sect) / skip[ring]; }
        for (j = 0; j < sect; j += skip[1]) idx.push(at(0, 0), at(1, j + skip[1]), at(1, j));
        for (i = 1; i < rings; i++) {
            var s0 = skip[i], s1 = skip[i + 1];
            for (j = 0; j < sect; j += s0) {
                if (s1 < s0) {      // two steps outside to one inside: a fan of three
                    idx.push(at(i, j), at(i + 1, j + s1), at(i + 1, j));
                    idx.push(at(i, j), at(i, j + s0), at(i + 1, j + s1));
                    idx.push(at(i, j + s0), at(i + 1, j + s0), at(i + 1, j + s1));
                    continue;
                }
                if (lip && i === rings - 1 && under[j] && under[(j + 1) % sect]) continue;
                idx.push(at(i, j), at(i, j + s0), at(i + 1, j + s0));
                idx.push(at(i, j), at(i + 1, j + s0), at(i + 1, j));
            }
        }
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
        geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
        geo.setIndex(idx);
        geo.computeVertexNormals();
        // Lit as the level turf it continues, or the lip shows as a dark ring.
        // Off the triangles' own slope, the rim itself would lean outward too.
        if (lip || pad.fairwayPaint || (pad.kind === 'sand' && (pad.bumps || pad.field))) fieldNormals(geo, pad, cx, cz, lip);
        if (pad.kind === 'fairway' && R.surf.traced) DW.fairwayRim(geo, pad, cx, cz);
        return geo;
    }

    /* The top of a shaped road (courses.road with a `bank`, or any bumps),
       as a ribbon rather than a grid: rows square across the road at every
       step along it, so the edge is the outline physics walks and a banked
       turn is drawn along the curve it is banked round. Every vertex is
       padHeight, as everywhere else. A round end is a fan off the middle of
       the last row, and the stretch of road under an inlay is cut and the
       grass conformed to it as a grid's is (cutUnder). */
    function laneTerrainGeometry(pad, res, cx, cy, cz, cover, anyCut) {
        var L = pad.lane, step = Math.min(res, 0.3), cuts = [], i, j, k, g, n;
        for (i = 0; i < L.segs.length; i++) {
            g = L.segs[i];
            n = Math.max(1, Math.ceil(g.len / step));
            for (k = 0; k < n; k++) cuts.push(g.s0 + g.len * k / n);
        }
        cuts.push(L.length);
        var m = Math.max(4, 2 * Math.ceil(L.hw / 0.3)), pos = [], idx = [], at = [0, 0, 0, 0], u;
        function vert(px, pz) {
            pos.push(px - cx, P.padHeight(pad, px, pz) - cy, pz - cz);
            return pos.length / 3 - 1;
        }
        for (i = 0; i < cuts.length; i++) {
            P.lanePoint(L, cuts[i], at);
            for (j = 0; j <= m; j++) {
                u = L.hw * (2 * j / m - 1);
                vert(at[0] + at[2] * u, at[1] + at[3] * u);
            }
        }
        // Row i along the road, column j across it towards the + side
        // (lanePoint's normal), wound so every face looks up.
        for (i = 0; i < cuts.length - 1; i++) {
            for (j = 0; j < m; j++) {
                var a = i * (m + 1) + j, b = a + 1, c = a + m + 2, d = a + m + 1;
                idx.push(a, c, b, a, d, c);
            }
        }
        if (L.cap0 || L.cap1) {
            // Far end from the + side round to the - side, near end the other
            // way, each bulging away from the road (as laneOutline walks them).
            var q = Math.max(4, Math.ceil(Math.PI * L.hw / step));
            [[0, -1], [cuts.length - 1, 1]].forEach(function (e) {
                if (!(e[1] > 0 ? L.cap1 : L.cap0)) return;
                P.lanePoint(L, cuts[e[0]], at);
                var f = e[1], row = e[0] * (m + 1), mid = row + m / 2, prev = f > 0 ? row + m : row, t, cur;
                var nx = at[2] * f, nz = at[3] * f, dx = -at[3] * f, dz = at[2] * f;
                for (k = 1; k <= q; k++) {
                    t = Math.PI * k / q;
                    cur = k === q ? (f > 0 ? row : row + m)
                        : vert(at[0] + (nx * Math.cos(t) + dx * Math.sin(t)) * L.hw,
                               at[1] + (nz * Math.cos(t) + dz * Math.sin(t)) * L.hw);
                    idx.push(mid, cur, prev);
                    prev = cur;
                }
            });
        }
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
        geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(pos.length / 3 * 2), 2));
        geo.setIndex(idx);
        if (cover && cover.length) cutUnder(geo, cover, cx, cz, anyCut, pad, cy);
        geo.computeVertexNormals();
        return geo;
    }

    /* The flat square the cup is cut out of, which is what the hole in the
       grid above is a hole for. It is flat because courses.js promises it is:
       nothing rolls within CUP_FLAT of a cup, and this patch is well inside
       that. `bore` is the radius of the hole in it — the cup's own for the
       ground, a shade wider for the grass, so no blade hangs over the rim. */
    function cupPatch(cut, y, bore) {
        var shape = new THREE.Shape();
        shape.moveTo(cut.x - cut.h, -(cut.z - cut.h));
        shape.lineTo(cut.x + cut.h, -(cut.z - cut.h));
        shape.lineTo(cut.x + cut.h, -(cut.z + cut.h));
        shape.lineTo(cut.x - cut.h, -(cut.z + cut.h));
        shape.lineTo(cut.x - cut.h, -(cut.z - cut.h));
        var hole = new THREE.Path();
        hole.absarc(cut.x, -cut.z, bore, 0, Math.PI * 2, true);
        shape.holes.push(hole);
        var geo = new THREE.ShapeGeometry(shape, 36);
        geo.rotateX(-Math.PI / 2);
        geo.translate(0, y, 0);
        return geo;
    }

    /* The top of a disc pad, as an extruded shape — with the cup punched out
       of it if this is the pad the cup is cut into. Same construction as
       punchedSlab above; the only difference is that the outline is an arc. */
    function discGeometry(pad, thick, cup, holed) {
        var shape = DW.discShape(pad);
        if (holed) {
            var cx = pad.x + pad.w / 2, cz = pad.z + pad.d / 2;
            var hole = new THREE.Path();
            hole.absarc(cup.x - cx, -(cup.z - cz), R.cupR, 0, Math.PI * 2, true);
            shape.holes.push(hole);
        }
        var geo = new THREE.ExtrudeGeometry(shape, {
            depth: thick, bevelEnabled: false, curveSegments: 44,
            // A weathered wall is cut into, so it needs rings to cut.
            steps: pad.weathered ? Math.min(12, Math.max(1, Math.ceil(thick / 1.1))) : 1
        });
        geo.rotateX(-Math.PI / 2);      // lay it flat: extrusion now runs +y
        geo.translate(0, -thick / 2, 0);// centred on its middle, like the box
        // (A disc that stands — a green on a pillar, laid over the end of a
        // road — has a real wall, and keeps the wall's own light.)
        if (pad.inlay && !pad.stands) levelRim(geo);
        return geo;
    }

    /* A canyon wall, weathered (courses.butte marks the pads that want it).

       An extruded disc's wall is a drum: one perfect vertical face all the
       way round, lit the same from top to bottom, and a butte drawn that way
       read as a stack of tins however its beds were coloured. A real wall is
       buttresses and the gullies between them, cut back further where the
       rock is softer. So the wall is drawn in rings and every ring is pulled
       *in* from the outline by a recess that is a function of where it is —
       round the wall and up it — with a narrow deep gully where two waves
       agree and a shallow one elsewhere. Only ever in, and never at the rim:
       the outline at the top is the one the ball plays off, and a face that
       bulged past it would be rock a ball flies through. The recess fades in
       over the first unit below the rim, so the cap and the wall still meet
       on the edge they share. Flat-shaded afterwards, which is what puts a lit
       side and a shadowed side on every buttress. */
    var WEATHER_DEEP = 0.45;     // the deepest a gully cuts back into a wall

    /* A granite crag's face (courses `facets`, the alpine crags): not a
       drum with grooves in it but a handful of big planes. A few knots are
       set round the crag, each cut in from the outline by its own depth (up
       to a third of the radius), and the face between two knots is the
       straight chord joining them — a true plane, which the flat shading
       lights as one. The depths change from one band of height to the next
       and the face is blended between bands, so the planes lean and the
       crag steps back where a bed is softer. Never outside the outline (a
       chord of a convex outline lies inside it, and the result is clamped
       to it anyway), and never at the rim. */
    /* `memo` is the wall's: a knot's angle and the outline's radius there,
       by knot, which every vertex of the face asked for again — four
       outline walks a vertex, and most of a crag hole's build on a phone.
       Same numbers, worked out once a knot. */
    function facetRadius(pad, a, wy, seed, rOut, memo) {
        var n = 6 + Math.floor(DW.treeHash(seed, 3.1) * 3), step = Math.PI * 2 / n;
        var u = ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2) / step, i = Math.floor(u);
        memo = memo || {};
        function knot(k) {
            var m = memo[k];
            if (!m) {
                var ka = (k + (DW.treeHash(seed + k * 1.7, 9.1) - 0.5) * 0.5) * step;
                m = memo[k] = { a: ka, r: P.padRadius(pad, ka) };
            }
            return m;
        }
        function chord(band) {
            var k0 = knot(i), k1 = knot(i + 1);
            // the jitter can move a knot past `a`; step back or on one knot.
            if (a < k0.a - 1e-9 && u - i < 0.5) { k1 = k0; k0 = knot(i - 1); }
            else if (a > k1.a) { k0 = k1; k1 = knot(i + 2); }
            var a0 = k0.a, a1 = k1.a;
            var c0 = 0.03 + 0.3 * DW.treeHash(seed + (((i % n) + n) % n) * 7.3, band * 3.7 + 1.3);
            var c1 = 0.03 + 0.3 * DW.treeHash(seed + ((((i + 1) % n) + n) % n) * 7.3, band * 3.7 + 1.3);
            var r0 = k0.r * (1 - c0), r1 = k1.r * (1 - c1);
            var ax = Math.cos(a0) * r0, az = Math.sin(a0) * r0, bx = Math.cos(a1) * r1, bz = Math.sin(a1) * r1;
            var ex = bx - ax, ez = bz - az, dx = Math.cos(a), dz = Math.sin(a);
            var den = dx * ez - dz * ex;
            if (Math.abs(den) < 1e-9) return rOut;
            return Math.min(rOut, (ax * ez - az * ex) / den);
        }
        var b = wy / 2.2, j = Math.floor(b), v = b - j;
        v = v * v * (3 - 2 * v);
        return chord(j) * (1 - v) + chord(j + 1) * v;
    }

    function weatherWall(geo, pad, thick, cy) {
        var pos = geo.attributes.position, gs = geo.groups, k, i, end;
        var seed = pad.x * 0.37 + pad.z * 0.61, memo = {};
        for (k = 0; k < gs.length; k++) {
            if (gs[k].materialIndex !== 1) continue;
            for (i = gs[k].start, end = gs[k].start + gs[k].count; i < end; i++) {
                var x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
                var r = Math.sqrt(x * x + z * z), below = thick / 2 - y;
                if (r < 1e-6 || below < 1e-4) continue;
                var a = Math.atan2(z, x), wy = cy - thick / 2 + y, cut;
                if (pad.facets) {
                    // Under a crown the flare to the rim is kept short: 0.7 of
                    // it faced down and drew a dark seam right round the crag.
                    cut = (r - facetRadius(pad, a, wy, seed, r, memo)) * Math.min(1, below / (pad.crown ? 0.12 : 0.7));
                } else {
                    var m1 = Math.max(3, Math.round(r * 1.6)), m2 = Math.max(5, Math.round(r * 3.1));
                    var f = 0.5 + 0.32 * Math.sin(a * m1 + seed + wy * 0.35) +
                        0.18 * Math.sin(a * m2 - seed * 1.7 + wy * 0.9 + Math.sin(a * m1 * 2 + seed) * 1.2);
                    var gully = f < 0.55 ? 0 : f > 0.95 ? 1 : (f - 0.55) / 0.4;
                    gully = gully * gully * (3 - 2 * gully);
                    cut = Math.min(WEATHER_DEEP, r * 0.06) * (0.25 * f + 0.75 * gully) * Math.min(1, below / 0.9);
                }
                var q = (r - cut) / r;
                pos.setX(i, x * q);
                pos.setZ(i, z * q);
            }
        }
        pos.needsUpdate = true;
        geo.computeVertexNormals();
        roundRock(geo, 6);
    }

    /* A canyon's wall is lit as one worn face. Each triangle lit by its own
       slope was a fold in paper, and the slivers of a gully a comb of light and
       dark strips (Redstone 4, Hoodoo Bend 3). So where faces meet they share a
       light, the larger the face the more of it, and only a real corner stays
       one. `worn` rounds of a weathered wall's points taking after the ones next
       to them do away with the comb. The shape the ball meets is as it was. */
    var ROCK_CORNER = 0.25;
    function roundRock(geo, worn) {
        // Hakone's weathered cliffs too; its plain walls keep their flat panels.
        if (!R.theme || R.theme.crag !== true && !(worn && R.theme.crag === 'fluted')) return geo;
        if (geo.index) { var flat = geo.toNonIndexed(); geo.setIndex(null); Object.keys(flat.attributes).forEach(function (k) { geo.setAttribute(k, flat.attributes[k]); }); }
        var p = geo.attributes.position, nor = geo.attributes.normal, n = p.count, at = {}, face = [], keys = [], i, k, j;
        for (i = 0; i < n; i += 3) {
            var ax = p.getX(i), ay = p.getY(i), az = p.getZ(i), ux = p.getX(i + 1) - ax, uy = p.getY(i + 1) - ay, uz = p.getZ(i + 1) - az, wx = p.getX(i + 2) - ax, wy = p.getY(i + 2) - ay, wz = p.getZ(i + 2) - az;
            var f = [uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx, 0];
            f[3] = Math.hypot(f[0], f[1], f[2]);
            face.push(f);
            for (k = 0; k < 3; k++) {
                var key = Math.round(p.getX(i + k) * 200) + ',' + Math.round(p.getY(i + k) * 200) + ',' + Math.round(p.getZ(i + k) * 200);
                keys.push(key); (at[key] || (at[key] = [])).push(f);
            }
        }
        for (i = 0; i < n; i++) {
            var own = face[Math.floor(i / 3)], all = at[keys[i]], big = own, sx = 0, sy = 0, sz = 0;
            for (j = 0; j < all.length; j++) if (all[j][3] > big[3] * 5) big = all[j];
            for (j = 0; j < all.length; j++) {
                var q = all[j];
                if (q[0] * big[0] + q[1] * big[1] + q[2] * big[2] < ROCK_CORNER * q[3] * big[3]) continue;
                sx += q[0]; sy += q[1]; sz += q[2];
            }
            var l = Math.hypot(sx, sy, sz);
            if (l > 1e-9) nor.setXYZ(i, sx / l, sy / l, sz / l);
        }
        if (worn) {
            // Not the ground on top, which keeps its own light. The underside of an overhang too: left out, its slivers were streaks (Hakone 3 and 6).
            var N = {}, M, c;
            for (i = 0; i < n; i++) if (face[Math.floor(i / 3)][1] < 0.8 * face[Math.floor(i / 3)][3]) N[keys[i]] = [nor.getX(i), nor.getY(i), nor.getZ(i)];
            for (; worn > 0; worn--) {
                M = {};
                for (i = 0; i < n; i++) {
                    c = keys[i];
                    if (!N[c]) continue;
                    if (!M[c]) M[c] = N[c].slice();
                    for (k = 1; k < 3; k++) {
                        var o = N[keys[i - i % 3 + (i + k) % 3]];
                        if (o) { M[c][0] += o[0]; M[c][1] += o[1]; M[c][2] += o[2]; }
                    }
                }
                Object.keys(M).forEach(function (q) { var v = M[q], d = Math.hypot(v[0], v[1], v[2]) || 1; N[q] = [v[0] / d, v[1] / d, v[2] / d]; });
            }
            for (i = 0; i < n; i++) if (N[keys[i]] && face[Math.floor(i / 3)][1] < 0.8 * face[Math.floor(i / 3)][3]) nor.setXYZ(i, N[keys[i]][0], N[keys[i]][1], N[keys[i]][2]);
        }
        nor.needsUpdate = true;
        return geo;
    }

    /* A granite top for a crag nobody plays (courses `crown`): the cut
       face's outline at the rim, then rings drawn in and up, jittered, to a
       point — so a crag reads as an outcrop rather than a drum with a lid on
       it. The triangles are physics.crownTris, the same ones the ball meets:
       since v1.352 the crown is ground, not scenery (physics → "a crag's
       crown"). Drawn in the cut-earth material, so a theme's strata (and its
       snowline) run on up it. */
    function addCrown(group, pad, cy) {
        var cx = pad.x + pad.w / 2, cz = pad.z + pad.d / 2, tris = P.crownTris(pad), pos = [], i, T;
        for (i = 0; i < tris.length; i++) {
            T = tris[i];
            pos.push(T[0][0], T[0][1], T[0][2], T[1][0], T[1][1], T[1][2], T[2][0], T[2][1], T[2][2]);
        }
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.computeVertexNormals();
        roundRock(geo, 3);
        var mesh = new THREE.Mesh(geo, R.surf.side);
        mesh.position.set(cx, cy, cz);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);
    }

    /* Point an inlay's rim wall at the sky.

       An inlay is flush with the ground it is laid into and is lifted twelve
       millimetres only so the two do not z-fight, so the band of wall that
       lift exposes is a rendering artefact rather than a step — and shaded as
       a wall, with the sun raking across it, twelve millimetres is enough to
       draw a lit hairline right round every green on the links. The wall is
       already painted in the surface's own turf (buildSurfaces); giving it the
       turf's *normal* as well is the other half of the same argument, and it
       is what makes the seam read as nothing rather than as an edge.

       Nothing is lost by it: a wall this tall carries no shape worth lighting,
       and the geometry is untouched — a ball still rolls off the rim exactly
       where it did. */
    function levelRim(geo) {
        var groups = geo.groups, nrm = geo.attributes.normal, g, i, end;
        for (g = 0; g < groups.length; g++) {
            if (groups[g].materialIndex !== 1) continue;   // the walls, not the cap
            end = groups[g].start + groups[g].count;
            for (i = groups[g].start; i < end; i++) nrm.setXYZ(i, 0, 1, 0);
        }
        nrm.needsUpdate = true;
    }

    /* A piece of rolling ground: the subdivided top, and the wall of earth
       under it. Drawn as two meshes rather than one because the top has to be
       a grid to follow the humps and the sides have to be a strip to follow
       the outline, and a box is neither. */
    /* How much room the cup's flat patch takes, either side of the pin. Kept
       in step with courses.CUP_PATCH, which is the number tests.html asserts
       every cup has clear of its own pad edge. */
    var CUP_PATCH = 0.8;

    // Whether the ground all round a square of half-side h about (x, z) is at y.
    function levelSquare(pad, x, z, h, y) {
        var n = 8, i, t;
        for (i = 0; i <= n; i++) {
            t = -h + 2 * h * i / n;
            if (Math.abs(P.padHeight(pad, x + t, z - h) - y) > 0.004 ||
                Math.abs(P.padHeight(pad, x + t, z + h) - y) > 0.004 ||
                Math.abs(P.padHeight(pad, x - h, z + t) - y) > 0.004 ||
                Math.abs(P.padHeight(pad, x + h, z + t) - y) > 0.004) return false;
        }
        return true;
    }

    /* Does this hump really stand on this pad? One lying in the next pad and
       only just reaching over the seam has next to no height left here, and a
       bunker's lip doing that made whole rows of Lyngvik twice as fine each
       way, grass and all. */
    function onPad(pad, h) {
        return Math.hypot(Math.max(pad.x - h.cx, 0, h.cx - pad.x - pad.w),
            Math.max(pad.z - h.cz, 0, h.cz - pad.z - pad.d)) < h.r * 0.8;
    }
    /* …and the bunkers cut into it, which want a fine grid round the rim as
       much as their lips do (R.sandIn, set while a hole's ground is built). */
    var SAND_SIZE = 1.4;
    function sizeOf(h) { return h.size || h.r; }
    function sandIn(pads) {
        return pads.filter(function (p) { return p.kind === 'sand' && p.r && p.inlay; }).map(function (p) {
            return { cx: p.x + p.w / 2, cz: p.z + p.d / 2, r: p.r + 0.3, size: SAND_SIZE, pad: p };
        });
    }
    function humpsOn(pad) {
        return (pad.bumps || []).concat(pad.inlay ? [] : R.sandIn || []).filter(function (h) { return onPad(pad, h); });
    }

    /* How finely to subdivide a piece of ground — asked of the ground rather
       than fixed, because the two things that are made of it are three
       different sizes now.

       TERRAIN_RES was picked for Whinstone, where a dune is five to eleven
       units across and a metre of grid is ten segments over the interesting
       part of one. A mini golf lane's contour is a metre across, and the same
       grid would give it two — a hump drawn as a tent. So the step comes off
       the smallest hump actually on the pad, three segments to its radius,
       and it is paid for by every shell over the pad as well as by the ground
       itself, which is why it is floored rather than left to shrink. */
    var TERRAIN_MIN = 0.45, TERRAIN_FINE = 0.2;
    // …and a mini golf hole's, whose whole hill is on the screen at once.
    var TERRAIN_MINI = 0.22;

    function terrainRes(pad) {
        /* Explicit per-pad resolution first, so a coarse outer fade tile on a
           baked grid stays light and a fine local pad keeps its detail. */
        if (R.miniGround && pad.bumps && pad.bumps.length) return Math.min(TERRAIN_MINI, Math.max(TERRAIN_FINE, pad.res || TERRAIN_MINI));
        if (pad.res) return Math.max(TERRAIN_FINE, pad.res);
        // A function surface has no smallest hump to read a scale off, and its
        // waves are a few units long: a fixed fine grid, at the floor.
        if (pad.field) return TERRAIN_MIN;
        var least = Infinity;
        humpsOn(pad).forEach(function (h) { least = Math.min(least, sizeOf(h)); });
        if (!isFinite(least)) return TERRAIN_RES;
        return Math.max(TERRAIN_MIN, Math.min(TERRAIN_RES, least / 3));
    }

    /* Bare rock where carved ground stands too steep to grow anything.

       A cut canyon (`ravine`) has red walls because its walls are skirts —
       the earth under a pad, drawn in the theme's `side` colour. A carved one
       (courses.gully) has no skirts in it: its walls are the ground itself,
       and drawn as ground they are turf on a sixty-degree slope, which reads
       as a grassy dip rather than as a canyon. So on a pad marked `rock` the
       terrain is split by how steep each triangle is: past ROCK_NY the
       triangle leaves the turf mesh for a mesh of its own in the skirt's
       colour, and leaves the grass shells too. A partition rather than an
       overlay, so there is nothing coplanar to fight. Scenery only — the
       ball still plays the pad's own surface on it. */
    // Bedded moorland stone, from the burn up.
    var CLIFF = [[-99, '#4e4a47'], [-2.2, '#6f675f'], [-1.4, '#8d8175'], [-0.6, '#75695f'], [0.1, '#9c8f80'], [0.8, '#80756a'], [1.4, '#a0968a']];
    var ROCK_NY = 0.72;          // a face's normal.y below this is rock (~44°)

    /* The line between the two runs through the triangles, where the smooth
       normal passes ROCK_NY, so the edge of the turf is a line and not the
       teeth of the grid it is drawn on. */
    function splitSteep(geo) {
        var idx = geo.index.array, names = Object.keys(geo.attributes), nor = geo.attributes.normal, n0 = nor.count, keep = [], steep = [], more = {}, made = {}, count = n0;
        names.forEach(function (k) { more[k] = []; });
        function at(a, b) {
            var key = Math.min(a, b) + '_' + Math.max(a, b), f, A = nor.getY(a), B = nor.getY(b);
            if (made[key] !== undefined) return made[key];
            f = Math.max(0.02, Math.min(0.98, (ROCK_NY - A) / (B - A)));
            names.forEach(function (k) {
                var t = geo.attributes[k], s = t.itemSize, i;
                for (i = 0; i < s; i++) more[k].push(t.array[a * s + i] * (1 - f) + t.array[b * s + i] * f);
            });
            return (made[key] = count++);
        }
        for (var t = 0; t < idx.length; t += 3) {
            var v = [idx[t], idx[t + 1], idx[t + 2]], r = v.map(function (i) { return nor.getY(i) < ROCK_NY; }), k = r[0] + r[1] + r[2];
            if (k === 0 || k === 3) { (k ? steep : keep).push(v[0], v[1], v[2]); continue; }
            // The corner that is alone on its side, first.
            while (r[0] !== (k === 1)) { v.push(v.shift()); r.push(r.shift()); }
            var p = at(v[0], v[1]), q = at(v[0], v[2]);
            (k === 1 ? steep : keep).push(v[0], p, q);
            (k === 1 ? keep : steep).push(p, v[1], v[2], p, v[2], q);
        }
        if (!steep.length) return null;
        names.forEach(function (k) {
            if (!more[k].length) return;
            var t = geo.attributes[k], a = new t.array.constructor(t.array.length + more[k].length), g;
            a.set(t.array); a.set(more[k], t.array.length);
            g = new THREE.BufferAttribute(a, t.itemSize, t.normalized);
            geo.setAttribute(k, g);
        });
        geo.setIndex(keep);
        var out = new THREE.BufferGeometry();
        out.setAttribute('position', geo.attributes.position);
        out.setAttribute('normal', geo.attributes.normal);
        out.setIndex(steep);
        return out;
    }

    /* The country past the stakes, drawn as country.

       Every long hole is a rectangle of ground: the rows a hole is written
       in, grown a dozen units of rough on every side so a ball that crosses
       the line lands on something. Drawn as rough to the edge, that is a
       green mat on the heather with a bank round it — the stakes in the
       middle of a lawn and the lawn stopping in a straight line. So the
       rough beyond the stakes is drawn in the surround's own ground, the
       same stuff the bank and the country beyond it are made of, with no
       grass on it: the slab's edge stops reading because there is nothing
       different on either side of it, and the change is where the stakes
       are. Not on the line itself — the rough runs on past the stakes in
       tongues and comes back in bays, by a noise of where you are, between
       half a unit and seven and a half out, so the edge of the hole is the
       shape of the country and not of the fence. Scenery only: the ground is
       rough either way, and out of bounds is the stakes' business. A
       partition of the triangles rather than an overlay, like splitSteep,
       and the grass is cut to the same line. Returns the country's share, or
       null when there is none. */
    // How far outside the stakes a point is (0 inside them).
    function fenceDist(fences, x, z) {
        var d = Infinity, i, f, dx, dz;
        for (i = 0; i < fences.length; i++) {
            f = fences[i];
            dx = Math.max(f.x - x, 0, x - (f.x + f.w));
            dz = Math.max(f.z - z, 0, z - (f.z + f.d));
            d = Math.min(d, Math.sqrt(dx * dx + dz * dz));
        }
        return d;
    }
    // …and how far out the rough runs before the country takes over there.
    function countryLine(x, z) {
        var j = (DW.surNoise(x * 0.09, z * 0.09) - 0.5) * 7 + (DW.surNoise(x * 0.27 + 7, z * 0.27 - 3) - 0.5) * 2.2;
        return Math.max(0.5, 3.5 + j);
    }
    function countryAt(fences, x, z) {
        var d = fenceDist(fences, x, z);
        if (d < 0.5) return false;
        return d > countryLine(x, z);
    }
    /* It used to hand out whole triangles by where their middles fell, and
       on a course whose ground is a coarse grid (Sveg's is a unit a cell,
       five and a half metres) that was a saw blade: the pale country meeting
       the rough in straight steps with a corner every few metres (the
       owner's screenshot: "can we fudge these lines a bit? smooth them").
       So a triangle the line runs through is now cut along it: the line is
       found on each edge it crosses, by where the distance past it changes
       sign, and both halves share the new vertices, so the rough, its grass
       (cut by the same call on its own bed) and the country meet without a
       gap. Every attribute the bed carries is carried to the cut. */
    function splitCountry(geo, hole, cx, cz) {
        var fences = P.fenceRects(hole);
        var idx = geo.index.array, pos = geo.attributes.position, n0 = pos.count, keep = [], out = [];
        var s = new Float32Array(n0), any = false, v, t, x, z;
        for (v = 0; v < n0; v++) {
            x = cx + pos.getX(v); z = cz + pos.getZ(v);
            // Past the line is > 0. Within half a unit of the stakes it is
            // never country, which countryLine's own floor already gives.
            s[v] = fenceDist(fences, x, z) - countryLine(x, z);
            if (s[v] > 0) any = true;
        }
        if (!any) return null;
        // Copy every attribute out to growable arrays, for the cut vertices.
        var names = Object.keys(geo.attributes), attrs = names.map(function (k) {
            var a = geo.attributes[k];
            return { name: k, size: a.itemSize, src: a, data: Array.prototype.slice.call(a.array, 0, a.count * a.itemSize), norm: a.normalized };
        });
        var made = {}, count = n0;
        function cut(a, b) {
            var key = a < b ? a + '_' + b : b + '_' + a;
            if (made[key] !== undefined) return made[key];
            var f = s[a] / (s[a] - s[b]), k, i;
            for (k = 0; k < attrs.length; k++) {
                var A = attrs[k], sz = A.size;
                for (i = 0; i < sz; i++) A.data.push(A.data[a * sz + i] + (A.data[b * sz + i] - A.data[a * sz + i]) * f);
            }
            made[key] = count;
            return count++;
        }
        // Sutherland–Hodgman on one triangle, keeping the side `past` wants,
        // fanned back into triangles.
        function clip(tri, past, into) {
            var poly = [], i, a, b, ia, ib;
            for (i = 0; i < 3; i++) {
                a = tri[i]; b = tri[(i + 1) % 3];
                ia = (s[a] > 0) === past; ib = (s[b] > 0) === past;
                if (ia) poly.push(a);
                if (ia !== ib) poly.push(cut(a, b));
            }
            for (i = 1; i + 1 < poly.length; i++) into.push(poly[0], poly[i], poly[i + 1]);
        }
        for (t = 0; t < idx.length; t += 3) {
            var tri = [idx[t], idx[t + 1], idx[t + 2]];
            var p0 = s[tri[0]] > 0, p1 = s[tri[1]] > 0, p2 = s[tri[2]] > 0;
            if (p0 && p1 && p2) out.push(tri[0], tri[1], tri[2]);
            else if (!p0 && !p1 && !p2) keep.push(tri[0], tri[1], tri[2]);
            else { clip(tri, false, keep); clip(tri, true, out); }
        }
        if (!out.length) return null;
        if (count > n0) {
            attrs.forEach(function (A) {
                var Ctor = A.src.array.constructor, arr = new Ctor(A.data);
                geo.setAttribute(A.name, new THREE.BufferAttribute(arr, A.size, A.norm));
            });
            pos = geo.attributes.position;
        }
        geo.setIndex(keep);
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', pos);
        if (geo.attributes.normal) g.setAttribute('normal', geo.attributes.normal);
        if (geo.attributes.uv) g.setAttribute('uv', geo.attributes.uv.clone());
        g.setIndex(out);
        return g;
    }

    /* The fins along a lawn's open edges.

       A pad's grass is a stack of flat shells, which from above is turf and
       from the side is what it is: a row of parallel sheets, ending in a
       hard line one over the other at the edge of a raised green or a tour
       island. So wherever an edge of grass is *open* — nothing beside it at
       its own height, no rail standing on it — a strip of blades seen
       side-on (textures.js, finTexture) stands along it, the height of the
       grass, and the edge reads as the edge of a lawn.

       Open is asked of the hole, not of the pad: a probe a hand's breadth
       outside each stretch of the outline, and the surface the ball would
       find there (physics.surfaceTop). Ground at the same height means the
       lawn carries on into the next pad — a seam, which a fin would draw as
       a hedge across the course — and so does a step lower than the grass is
       tall (a tee box a few centimetres proud of the fairway grew one, the
       first time); ground above means the edge is under somebody else's
       skirt. A rail on the edge hides it. What is left is a
       drop: the side of an island, a tier, a green over water. One mesh per
       kind of grass for the whole hole, so it costs three draws at most. */
    var FIN_STEP = 0.2, FIN_TILE = 0.9, FIN_PROBE = 0.12, FIN_DROP = 0.15, FIN_LONG_DROP = 0.5;
    function walledAt(hole, x, z) {
        var ws = hole.walls || [], i, w, cx, cz, c, sn, rx, rz;
        for (i = 0; i < ws.length; i++) {
            w = ws[i];
            if (w.move || w.spin || w.swing || w.sails || w.orbit || w.launch) continue;
            cx = w.x + w.w / 2; cz = w.z + w.d / 2;
            c = Math.cos(w.yaw || 0); sn = Math.sin(w.yaw || 0);
            rx = x - cx; rz = z - cz;
            // The inverse of THREE's Y rotation, as physics.circleBox has it.
            if (Math.abs(rx * c - rz * sn) <= w.w / 2 + 0.1 &&
                Math.abs(rx * sn + rz * c) <= w.d / 2 + 0.1) return true;
        }
        return false;
    }
    function addFins(group, hole) {
        var long = G3.longHole(hole);
        var acc = {}, i, k, pad, pts, n, a, b, L, tx, tz, nx, nz, mx, mz, ya, yb, ym, top, H, lift, run, o, kind, mat, wild;
        for (i = 0; i < hole.pads.length; i++) {
            pad = hole.pads[i];
            kind = pad.kind;
            if (!R.surf.fins[kind] || !DW.SHELL_HEIGHT[kind] || pad.oob || pad.ghost ||
                (pad.inlay && !pad.stands)) continue;
            H = DW.SHELL_HEIGHT[kind] * 0.92;
            lift = discLift(pad);
            pts = padOutline(pad, FIN_STEP);
            n = pts.length;
            if (n < 3) continue;
            wild = R.country && kind === 'rough' && !pad.inlay && !pad.r && !pad.lane ? P.fenceRects(R.country) : null;
            o = acc[kind] || (acc[kind] = { pos: [], uv: [], col: [], idx: [], run: 0 });
            for (k = 0; k < n; k++) {
                a = pts[k]; b = pts[(k + 1) % n];
                tx = b[0] - a[0]; tz = b[1] - a[1];
                L = Math.sqrt(tx * tx + tz * tz);
                if (L < 1e-4) continue;
                tx /= L; tz /= L;
                mx = (a[0] + b[0]) / 2; mz = (a[1] + b[1]) / 2;
                // Outward is whichever side of the stretch the pad is not on.
                nx = tz; nz = -tx;
                if (P.padContains(pad, mx + nx * 0.05, mz + nz * 0.05)) { nx = -nx; nz = -nz; }
                if (P.padContains(pad, mx + nx * 0.05, mz + nz * 0.05)) continue;
                ym = P.padHeight(pad, mx, mz) + lift;
                top = P.surfaceTop(hole, mx + nx * FIN_PROBE, mz + nz * FIN_PROBE);
                // A step lower than the grass is tall is hidden by the grass
                // below it: only a real drop shows the stack.
                if (top && top.y > ym - Math.max(FIN_DROP, H)) continue;
                /* On a long hole a step inside the course is a bank between
                   rows (the skirt draws it), not a cliff, and a fin along one
                   is a hedge across the line of play. There they stand at the
                   course's own edge and over a real drop — a canyon's lip. */
                if (long && top && top.y > ym - FIN_LONG_DROP) continue;
                /* Past the ragged line the bed is drawn as the country's own
                   ground (splitCountry), so blades along its edge were a
                   ruler-straight green hedge across the heather. */
                if (wild && countryAt(wild, mx, mz)) continue;
                if (walledAt(hole, mx, mz)) continue;
                ya = P.padHeight(pad, a[0], a[1]) + lift;
                yb = P.padHeight(pad, b[0], b[1]) + lift;
                run = o.pos.length / 3;
                // A few millimetres out, so it stands in front of the skirt.
                o.pos.push(a[0] + nx * 0.004, ya - 0.012, a[1] + nz * 0.004,
                           b[0] + nx * 0.004, yb - 0.012, b[1] + nz * 0.004,
                           b[0] + nx * 0.004, yb + H, b[1] + nz * 0.004,
                           a[0] + nx * 0.004, ya + H, a[1] + nz * 0.004);
                o.uv.push(o.run / FIN_TILE, 0, (o.run + L) / FIN_TILE, 0,
                          (o.run + L) / FIN_TILE, 1, o.run / FIN_TILE, 1);
                o.run += L;
                o.idx.push(run, run + 1, run + 2, run, run + 2, run + 3);
            }
        }
        for (kind in acc) {
            o = acc[kind];
            if (!o.idx.length) continue;
            mat = R.surf.fins[kind];
            var root = mat.userData.root, tip = mat.userData.tip, q;
            for (q = 0; q < o.pos.length / 12; q++) {
                o.col.push(root.r, root.g, root.b, root.r, root.g, root.b,
                           tip.r, tip.g, tip.b, tip.r, tip.g, tip.b);
            }
            var geo = new THREE.BufferGeometry();
            geo.setAttribute('position', new THREE.Float32BufferAttribute(o.pos, 3));
            geo.setAttribute('uv', new THREE.Float32BufferAttribute(o.uv, 2));
            geo.setAttribute('color', new THREE.Float32BufferAttribute(o.col, 3));
            geo.setIndex(o.idx);
            geo.computeVertexNormals();
            var mesh = new THREE.Mesh(geo, mat);
            mesh.name = 'fins-' + kind;
            mesh.receiveShadow = true;
            mesh.renderOrder = 1;
            mesh.visible = DW.shellCountFor() > 0;
            group.add(mesh);
            // With the shells, so the quality switch shows and hides it with
            // them; it has no lean of its own (k 0).
            R.shells.push({ mesh: mesh, x: 0, z: 0, layer: 0, k: 0, phase: 0 });
        }
    }

    /* Bare country, as one material a hole. It used to be a new one per pad,
       and pads are batched by material (flushPadBatch), so Sveg's surround was
       twenty-nine draws of the same rock. */
    function bareGround(theme) {
        var S = R.surf;
        if (S.bareGround && S.bareMeadow !== R.meadow) S.bareGround = null;     // the same colours, laid for a hole of another kind
        S.bareMeadow = R.meadow;
        return S.bareGround || (S.bareGround = DW.groundMaterial(theme));
    }

    function addTerrain(group, pad, theme, cup, pads) {
        var cx = pad.x + pad.w / 2, cz = pad.z + pad.d / 2;
        var cy = P.padHeight(pad, cx, cz);
        // Whatever is laid into this pad, so the ground under it can be
        // taken away rather than left growing grass through a bunker.
        var cover = [], q;
        var px0 = pad.west ? Math.min(pad.x, pad.west.lo) : pad.x;
        var px1 = pad.east ? Math.max(pad.x + pad.w, pad.east.hi) : pad.x + pad.w;
        var pz0 = pad.z, pz1 = pad.z + pad.d;
        for (q = 0; q < (pads || []).length; q++) {
            var other = pads[q];
            if (!other.inlay || other === pad) continue;
            if (other.x > px1 || other.x + other.w < px0 ||
                other.z > pz1 || other.z + other.d < pz0) continue;
            cover.push(other);
        }
        /* And the holes in it (pad.voids): each is cut the way an inlay is,
           and its rim conformed onto the circle, so a hole in the glass is a
           clean round mouth with the grid floor showing far below. */
        var holes = (pad.voids || []).map(function (v) {
            return { x: v.x - v.r, z: v.z - v.r, w: 2 * v.r, d: 2 * v.r, r: v.r, inlay: true };
        });
        /* An inlay is laid *into* the ground rather than standing on it, so
           its earth wall is a hand's breadth of cut sand and not a column down
           to the surround — and it is lifted the same hair a flat inlay is, or
           its rim z-fights with the ground it is exactly flush with. */
        // …and a hovering one (a portal world's island) is a slab, as in addPad.
        var base = pad.inlay ? -0.4 : pad.hover ? -0.9 : (theme.surroundY - 0.5) - cy;
        var lift = pad.inlay ? (discLift(pad) || INLAY_LIFT) : 0;
        var mat = R.surf.pads[pad.kind]
            ? R.surf.pads[pad.kind].slab[0] : R.surf.pads.green.slab[0];

        /* Is the cup cut into this pad? Same question addPad asks, and the
           same answer: it has to be inside the footprint and the pad has to be
           the surface the cup's own mouth is at. */
        /* …and never a road: the cup's patch is a square cut out of the
           rectangular grid, and a road's ground is a ribbon. A cup goes on a
           level road (a slab, punched like any other) or on a green laid at
           the end of it. */
        var holed = cup && P.padContains(pad, cup.x, cup.z) &&
            Math.abs(P.padHeight(pad, cup.x, cup.z) - cup.y) < 0.06 && !pad.r && !pad.lane &&
            /* …and not when something is laid over it there. A green inlaid
               flush into rough (Dunmore's punchbowl) is level with the cup
               too, and the rough took the cup for its own: a square of rough
               and its grass stitched into the middle of the round green (the
               owner's screenshot, v1.298.2). The inlay is the surface the cup
               is in; the ground under it is cut away. */
            !cover.some(function (c) { return P.padContains(c, cup.x, cup.z); });
        var cut = null;
        if (holed) {
            // Clamped to what the pad can actually spare, though courses.js
            // asserts there is always more than enough.
            var room = Math.min(cup.x - pad.x, pad.x + pad.w - cup.x,
                                cup.z - pad.z, pad.z + pad.d - cup.z) - 0.05;
            cut = { x: cup.x - cx, z: cup.z - cz, h: Math.min(CUP_PATCH, room) };
            /* …and to the ground that is level with the cup. The patch is
               flat, so where the ground round the cup is not — a cup on a
               mound or in a dish whose level part is narrower than the
               patch (endless.js) — its edge would stand proud of the slope
               or sink below it as a square step. Shrink it until all of its
               edge is on the level, and the grid carries the slope. */
            var cyc = P.padHeight(pad, cup.x, cup.z);
            while (cut.h > R.cupR + 0.1 && !levelSquare(pad, cup.x, cup.z, cut.h, cyc)) cut.h -= 0.05;
            if (cut.h < R.cupR + 0.1) { cut = null; holed = false; }
        }

        var bareOob = pad.oob && !pad.lawn;
        var skipSkirt = (pad.inlay && pad.field) ||
            (R.padBatch && pad.field && pad.field[0] && pad.field[0].grid && !pad.hover && !pad.stands);
        var canCache = !!(R.estateCache && !holed && !pad.ghost && !pad.hue && !pad.hover && !holes.length);
        var cached = canCache ? R.estateCache.map.get(pad) : null;
        var geo, rockGeo, wild, skirtGeo, grassOn, estateCover;

        if (cached) {
            geo = cached.geo;
            rockGeo = cached.rockGeo;
            wild = cached.wild;
            skirtGeo = cached.skirtGeo;
            grassOn = cached.grassOn;
            estateCover = cached.estateCover;
            if (bareOob) mat = bareGround(theme);
        } else {
            var res = terrainRes(pad);
            // Fine enough to cut a drain round: at a whole unit a cell Magna
            // Save's was a ragged gap and Bumper City's two were not cut at
            // all, though a ball fell down them (v1.475.0).
            (pad.voids || []).forEach(function (v) { res = Math.min(res, v.r / 5); });
            /* A round pad with a shape of its own (Crimson Bridge's mesa) can
               have a green laid into it like any other ground, so it is cut
               under the green the same way; an inlay's own disc is not. */
            var discCover = pad.r && !pad.inlay && cover.length;
            geo = pad.r
                ? (discCover ? cutUnder(discTerrainGeometry(pad, res, cx, cy, cz), cover, cx, cz, false, pad, cy)
                    : discTerrainGeometry(pad, res, cx, cy, cz))
                : pad.lane
                    ? laneTerrainGeometry(pad, res, cx, cy, cz, cover, false)
                    : terrainGeometry(pad, res, cx, cy, cz, cut, cover.concat(holes), holes.length > 0);
            /* Ground that is out of play wherever it is (courses `oob`, the floor
               of Redstone's canyon) is the country rather than the course: the
               surround's own rock, tiled the way the surround is, with nothing
               growing on it — so the floor between the buttes carries straight
               on into the plain past the stakes instead of reading as a lawn. */
            /* …except a `lawn` (endless.js → gardens): out of play, but a lawn
               to look at, so it is drawn as the grass it is. */
            var padTile = (pad.kind === 'sand' && DW.grassStyle.tile && DW.grassStyle.tile.sand) || TX.SCALE[pad.kind] || TX.SCALE.green;
            DW.worldUv(geo, bareOob ? DW.SUR_TILE : padTile, cx, cz);
            if (bareOob) mat = bareGround(theme);
            if (holes.length) DW.addVoidRims(group, pad);
            if (pad.hue) { DW.tintRainbow(geo, pad, cx, cy, cz, DW.RAINBOW_GLASS); mat = DW.rainbowGlass(); }
            rockGeo = pad.rock && !pad.r ? splitSteep(geo) : null;
            wild = R.country && pad.kind === 'rough' && !pad.oob && !pad.inlay && !pad.r && !pad.lane
                ? splitCountry(geo, R.country, cx, cz) : null;
            if (wild) DW.worldUv(wild, DW.SUR_TILE, cx, cz);
            skirtGeo = skipSkirt ? null : skirtGeometry(pad, base, cx, cy, cz);
            estateCover = R.estateEdges && R.estateEdges.has(pad) && cover.length ? cover : null;
            grassOn = geo;
            if (cover.length && pad.lane) {
                grassOn = laneTerrainGeometry(pad, res, cx, cy, cz, cover, true);
            } else if (discCover) {
                grassOn = cutUnder(discTerrainGeometry(pad, res, cx, cy, cz), cover, cx, cz, true, pad, cy);
            } else if (cover.length && !pad.r && !estateCover) {
                // Its drains too, or the grass grows across them (v1.594.0).
                grassOn = terrainGeometry(pad, res, cx, cy, cz, cut, cover.concat(holes), true);
                if (rockGeo) splitSteep(grassOn);
                if (wild) splitCountry(grassOn, R.country, cx, cz);
            }
            if (canCache) {
                geo.userData._cached = true;
                if (wild) wild.userData._cached = true;
                if (rockGeo) rockGeo.userData._cached = true;
                if (skirtGeo) skirtGeo.userData._cached = true;
                if (grassOn && grassOn !== geo) grassOn.userData._cached = true;
                R.estateCache.map.set(pad, {
                    geo: geo, wild: wild, rockGeo: rockGeo, skirtGeo: skirtGeo,
                    grassOn: grassOn, estateCover: estateCover
                });
            }
        }

        if (wild && R.country.horizon && R.landTone) DW.stripPart(wild, cx, cy + lift, cz);
        else if (wild) {
            var landMat = bareGround(theme);
            if (R.padBatch && !holed && (pad.field || pad.bumps) && !pad.hover && !pad.ghost &&
                wild.attributes.position && wild.attributes.normal && wild.attributes.uv && !wild.attributes.color) {
                // Few triangles, so in large pieces: a draw call saved is worth more.
                var wbKey = landMat.uuid + '|0|' + Math.floor(cx / 96) + ',' + Math.floor(cz / 96);
                var wbLot = R.padBatch[wbKey] || (R.padBatch[wbKey] = { mat: landMat, castShadow: false, parts: [] });
                wbLot.parts.push({ geo: wild, x: cx, y: cy + lift, z: cz, keep: canCache });
            } else {
                var land = new THREE.Mesh(wild, landMat);
                land.position.set(cx, cy + lift, cz);
                land.receiveShadow = true;
                group.add(land);
            }
        }
        var batchBase = R.padBatch && !holed && (pad.field || pad.bumps) && !pad.hover && !pad.ghost &&
            pad.tint === undefined && !pad.hue && !pad.push && !pad.spring && !pad.turn && !pad.boost &&
            geo.attributes.position && geo.attributes.normal && geo.attributes.uv && !geo.attributes.color;
        if (batchBase) {
            var baseCS = !pad.field && !pad.inlay;
            // The rough is most of what is far off, and past the near lawn little of it is drawn.
            var pbCell = pad.kind === 'rough' ? 48 : 32;
            var pbKey = mat.uuid + '|' + (baseCS ? '1' : '0') + '|' + Math.floor(cx / pbCell) + ',' + Math.floor(cz / pbCell);
            var pbLot = R.padBatch[pbKey] || (R.padBatch[pbKey] = { mat: mat, castShadow: baseCS, parts: [] });
            pbLot.parts.push({ geo: geo, x: cx, y: cy + lift, z: cz, keep: canCache, lawn: !bareOob && grassOn === geo });
        } else {
            var mesh = new THREE.Mesh(geo, mat);
            mesh.position.set(cx, cy + lift, cz);
            mesh.receiveShadow = true;
            /* A world's baked ground (`field`, a tour hole's or a forged map's)
               and the strips draped a hair over it cast nothing. Each would shade
               the other at a depth the shadow map cannot tell apart, and on a
               phone that is acne: the Glowwood's tee shot came back as black
               sawtooth across the whole fairway (v1.345.3; Apogee's was the same
               fault on a pad's sides — see lights()). The world's relief is too
               gentle for its own shadow to be missed; the ball, flag and set
               pieces still cast on it. */
            mesh.castShadow = !pad.field && !pad.inlay;
            group.add(mesh);
        }
        if (rockGeo) {
            var rock = new THREE.Mesh(rockGeo, R.surf.cliff || (R.surf.cliff = DW.strataOn(new THREE.MeshLambertMaterial(), CLIFF, 1, true)));
            rock.position.set(cx, cy + lift, cz);
            rock.receiveShadow = true;
            rock.castShadow = !pad.field;
            group.add(rock);
        }

        /* …except a strip mown into ground that rolls (a tour hole's fairway
           on a baked field): it has no edge of its own to wall, and a skirt
           hung off its middle height stood up as a box wherever the ground
           beside it was lower. Similarly, tiled estate host pads whose grid
           fades flush into the surround need no invisible underground skirts
           around every interior seam. */
        if (skirtGeo) {
            /* An inlay's wall is only the hair it is lifted by. In the colour
               of earth that was a pale line drawn round every green and
               fairway, so on mown ground it is mown too (as the flat inlays
               are: render-grass.js, `inlay`), and so is the seam along a
               mown line. */
            var mown = pad.inlay ? pad.kind !== 'sand' : (pad.west || pad.east) && !pad.rock && !pad.oob;
            var wallMat = mown && !pad.stands && !pad.hover ? mat : R.surf.side;
            if (R.padBatch && !pad.hover && !pad.ghost && skirtGeo.attributes.position && skirtGeo.attributes.normal) {
                var skKey = 'wall|' + wallMat.uuid + '|0|' + Math.floor(cx / 32) + ',' + Math.floor(cz / 32);
                var skLot = R.padBatch[skKey] || (R.padBatch[skKey] = { mat: wallMat, castShadow: false, parts: [] });
                skLot.parts.push({ geo: skirtGeo, x: cx, y: cy + lift, z: cz, keep: canCache });
            } else {
                var skirt = new THREE.Mesh(skirtGeo, wallMat);
                skirt.position.set(cx, cy + lift, cz);
                skirt.receiveShadow = true;
                group.add(skirt);
            }
        }

        /* The grass gets the ground's own surface to stand on, and where
           anything is laid into the pad it gets its *own* copy cut harder —
           see cutUnder. Its UVs are rewritten at the blades' own scale inside
           addShells, so building it already tiled for the ground costs
           nothing. */
        /* A disc's grass is the disc's own ground: the square grid with
           things cut out of it is for a rectangle. (It used to be handed the
           grid with the disc itself as the thing to cut — which is how a
           domed fairway on Coral Keys came out as a square mat.) */
        // Sliding a rough vertex to one fairway rim can fold the grass
        // away from another where two mowing discs overlap (Sveg 1).
        // Keep the stitched bed and taper the blades under the inlays.
        if (!bareOob) DW.addShells(group, pad, cup, false, cx, cy, cz, grassOn, null, estateCover);
        if (grassOn !== geo && !canCache) grassOn.dispose();

        // …and the cup's patch, which is a second flat surface stitched into
        // the hole left in the grid, with its own mat of grass over it.
        if (cut) {
            var py = P.padHeight(pad, cup.x, cup.z) - cy;
            var patch = cupPatch(cut, py, R.cupR);
            DW.worldUv(patch, TX.SCALE[pad.kind] || TX.SCALE.green, cx, cz);
            // A rainbow pad's patch is coloured with it, or it is a black tile.
            if (pad.hue) DW.tintRainbow(patch, pad, cx, cy, cz, DW.RAINBOW_GLASS);
            var pm = new THREE.Mesh(patch, mat);
            pm.position.set(cx, cy + lift, cz);
            pm.receiveShadow = true;
            group.add(pm);
            DW.addShells(group, pad, cup, false, cx, cy, cz,
                cupPatch(cut, py, R.cupR * 1.08));
        }
    }

    /* The shallows round an island (courses.island's `shelf`), told to the
       sea's own shader (SHOAL, shaders.js) as a small map of how near a shore
       each place is: 1 at the beach, 0 SHOAL_OUT off it. It was a flat
       turquoise sheet laid on the water, and the sea showed through it in
       dark, hard-edged blotches, with no ripple on it (Coral Keys). */
    var SHOAL_OUT = 9, SHOAL_N = 160;
    DW.shoalMap = function (hole) {
        var keys = (hole.pads || []).filter(function (p) { return p.shelf; });
        if (!keys.length) return null;
        var x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, N = SHOAL_N, d = new Uint8Array(N * N * 4), i, k;
        keys.forEach(function (p) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x + p.w); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z + p.d); });
        x0 -= SHOAL_OUT + 1; z0 -= SHOAL_OUT + 1; x1 += SHOAL_OUT + 1; z1 += SHOAL_OUT + 1;
        var px = (x1 - x0) / N, pz = (z1 - z0) / N;
        keys.forEach(function (p) {
            var pts = padOutline(p, 0.6), n = pts.length;
            var i0 = Math.max(0, Math.floor((p.x - SHOAL_OUT - x0) / px)), i1 = Math.min(N - 1, Math.ceil((p.x + p.w + SHOAL_OUT - x0) / px));
            var k0 = Math.max(0, Math.floor((p.z - SHOAL_OUT - z0) / pz)), k1 = Math.min(N - 1, Math.ceil((p.z + p.d + SHOAL_OUT - z0) / pz));
            for (k = k0; k <= k1; k++) for (i = i0; i <= i1; i++) {
                var x = x0 + (i + 0.5) * px, z = z0 + (k + 0.5) * pz, best = 1e9, inside = false, a, b, j, o = (k * N + i) * 4;
                if (d[o] === 255) continue;
                for (j = 0; j < n; j++) {
                    a = pts[j]; b = pts[(j + 1) % n];
                    if (a[1] > z !== b[1] > z && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) inside = !inside;
                    best = Math.min(best, (a[0] - x) * (a[0] - x) + (a[1] - z) * (a[1] - z));
                }
                d[o] = Math.max(d[o], inside ? 255 : 255 * Math.max(0, 1 - Math.sqrt(best) / SHOAL_OUT));
            }
        });
        var tex = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
        tex.magFilter = tex.minFilter = THREE.LinearFilter;
        tex.needsUpdate = true;
        return { map: tex, at: new THREE.Vector4(x0, z0, 1 / (x1 - x0), 1 / (z1 - z0)) };
    };

    /* The beach running down under the water. The island is a slab to the
       ball, and drawn as one it was a coin of concrete stood in the lagoon
       (Coral Keys, until v1.529.0); this goes over its side: steep off the
       rim, where a ball going in drops, then out flat into the shallows,
       wet sand at the foot. */
    var BEACH_FOOT = [[0, 0, 1], [0.1, 0.35, 0.97], [0.3, 0.72, 0.86], [0.75, 1.12, 0.66]];
    function addBeachFoot(group, pad, pts) {
        var cx = pad.x + pad.w / 2, cz = pad.z + pad.d / 2, n = pts.length, m = BEACH_FOOT.length;
        var pos = [], col = [], idx = [], i, k, b = pad.y - pad.shelf.y;
        for (i = 0; i < n; i++) {
            var p = pts[i], dx = p[0] - cx, dz = p[1] - cz, l = Math.hypot(dx, dz) || 1;
            var y = P.padHeight(pad, p[0], p[1]), wide = 0.75 + 0.5 * DW.surNoise(p[0] * 0.3, p[1] * 0.3);
            for (k = 0; k < m; k++) {
                var f = BEACH_FOOT[k], q = [p[0] + dx / l * f[0] * wide, p[1] + dz / l * f[0] * wide];
                pos.push(q[0], y - f[1] * (y - pad.y + b), q[1]);
                col.push(f[2], f[2], f[2]);
                if (k < m - 1) {
                    var A = i * m + k, B = (i + 1) % n * m + k;
                    idx.push(A, B, A + 1, B, B + 1, A + 1);
                }
            }
        }
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        geo.setIndex(idx);
        geo.computeVertexNormals();
        var sand = DW.padMaterial('sand', 'slab')[0];
        var mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: sand.color, vertexColors: true }));
        mesh.receiveShadow = true;
        mesh.name = 'beach-foot';
        group.add(mesh);
    }

    function addPad(group, pad, theme, cup, pads) {
        // The ground under a crust is the lava's to draw (addLava, addCrust).
        if (pad.kind === 'crust') return;
        if (pad.shelf && pad.beach) addBeachFoot(group, pad, padOutline(pad, 0.35));
        // …and a pad with holes in it (pad.voids), which only the terrain path cuts.
        if (pad.bumps || pad.field || pad.voids) { addTerrain(group, pad, theme, cup, pads); return; }
        var cx = pad.x + pad.w / 2, cz = pad.z + pad.d / 2;
        var sx = pad.sx || 0, sz = pad.sz || 0;
        // The slab's own top: a crag's crown stands on it and is not part of it.
        var cy = pad.crown ? pad.y + sx * (cx - pad.x) + sz * (cz - pad.z) : P.padHeight(pad, cx, cz);
        var rise = (Math.abs(sx) * pad.w + Math.abs(sz) * pad.d) / 2;
        var holed = cup && P.padContains(pad, cup.x, cup.z) &&
            Math.abs(P.padHeight(pad, cup.x, cup.z) - cup.y) < 0.06;
        // A slab standing on another pad stops just inside it; one standing on
        // nothing reaches the surrounding ground as it always did. Either way
        // it is deep enough for the shaft, because a cup that comes out of the
        // bottom of its own green is worse than any seam.
        // A sea cliff (courses.cliff, `sheer`) stands partly on its island and
        // partly over the water, and has to go all the way down on both: cut
        // off at the island's top, its seaward face would stop a hand's
        // breadth over the waves with daylight under it.
        var floor = pad.sheer ? null : DW.supportUnder(pads, pad, cy);
        var least = holed ? R.cupD + 0.25 : 0.2;
        /* Every slab reaches down to something — the pad below it, or the
           ground the whole course is standing on. There used to be one
           exception: a `wood` pad was drawn three tenths of a unit thick
           whatever it was doing, because the first wooden thing in the file
           was a bridge and a bridge is a plank.

           It was wrong the moment anything else was made of wood. A ramp cut
           into a lane, a chute down the side of a pinball table, a travelator
           set into a floor — each of those is a piece of *ground*, with solid
           ground either side of it going down two and a half units to the
           surround, and each was drawn as a wafer floating over a hole in the
           world. From the tee you could not tell. Turn the view a quarter and
           Plunger Lane's chute was a plank with daylight under it.

           There is no exception now. A boardwalk over the sea comes out as a
           timber causeway rather than as a floating sheet, which is both what
           a jetty is and the only version of it that has an underneath. */
        var thick = floor !== null
            ? Math.max(least, cy - floor + 0.06 + rise)
            : Math.max(0.6, cy - (theme.surroundY - 0.4) + rise);
        // A disc green is laid into the ground it sits in rather than standing
        // on it, so it needs no more depth than the cup does. A disc marked
        // `stands` is the other thing — ground of its own with sides, a mesa
        // or an island (courses.js) — and goes down like any other slab;
        // drawn three tenths thick, Redstone's mesa was a plate of scrub
        // floating three units over the fairway.
        if (pad.r && !pad.stands) thick = holed ? R.cupD + 0.25 : 0.3;
        // And a hovering platform is a slab with daylight under it, which is
        // the whole of what it is (Challenge mode's raised tee).
        // …unless it says how far down it goes (`deck`: a tour hole stood on
        // a bank of its world, portals.js → world, `plinth`).
        if (pad.hover) thick = Math.max(least, pad.deck || 0.4);
        /* On a gravity hole every slab is a deck, not a plinth: the fold
           (R.fold) bends what stands above its floor height and leaves the
           country below alone, so a slab that went down to the surround would
           be half folded and half not. */
        if (R.fold.on) thick = holed ? R.cupD + 0.25 : 0.45;
        var boxed = !pad.r && !(holed || pad.round || pad.lane || pad.mask);
        var geo = pad.r
            ? discGeometry(pad, thick, cup, holed)
            : !boxed
                ? DW.punchedSlab(pad, thick, holed ? cup : null)
                : DW.capAndSides(new THREE.BoxGeometry(pad.w, thick, pad.d));
        if ((holed || pad.round || pad.lane || pad.mask) && !pad.r) {
            // The box is centred on its own middle; the extruded slab is built
            // that way too, so both share the placement below.
            geo.translate(0, thick / 2, 0);
        }
        if (pad.r && pad.weathered) weatherWall(geo, pad, thick, cy);
        if (sx || sz) {
            // Shear about the pad's own centre: y' = y + sx·x + sz·z. Vertical
            // edges stay vertical, so a tilted pad still meets its neighbours.
            var m = new THREE.Matrix4();
            m.set(1, 0, 0, 0,
                  sx, 1, sz, 0,
                  0, 0, 1, 0,
                  0, 0, 0, 1);
            geo.applyMatrix4(m);
            geo.computeVertexNormals();
            if (pad.r && pad.weathered) roundRock(geo, 6);
        }
        // The tiling rides on the pad rather than on the texture, which is
        // what lets every pad of a kind share one material (buildSurfaces).
        var bareOob = pad.oob && !pad.lawn;
        var padTile = (pad.kind === 'sand' && DW.grassStyle.tile && DW.grassStyle.tile.sand) || TX.SCALE[pad.kind] || TX.SCALE.green;
        DW.worldUv(geo, bareOob ? DW.SUR_TILE : padTile, cx, cz);
        // A box is a cap and its sides as well, since capAndSides.
        var look = DW.padMaterial(pad.kind, pad.inlay && !pad.stands ? 'inlay' : 'slab');
        /* A pad with a `tint` (Prism Pavilion's spectrum) is its kind's own
           top in that colour, with its weave and not its grass, and bare:
           the colour is the point, and blades over it would be the theme's
           grass again. One material per tint. */
        if (pad.tint !== undefined) {
            var tints = R.surf.tints || (R.surf.tints = {});
            look = look.map(function (m) {
                if (m === R.surf.side) return m;
                var key = pad.kind + ':' + pad.tint + ':' + m.uuid;
                if (!tints[key]) {
                    tints[key] = m.clone();
                    tints[key].color = new THREE.Color(pad.tint);
                    // The colour is the felt's own, not a wash over the theme's grass.
                    tints[key].map = null;
                    tints[key].onBeforeCompile = m.onBeforeCompile;
                    if (m.customProgramCacheKey) tints[key].customProgramCacheKey = m.customProgramCacheKey;
                }
                return tints[key];
            });
        }
        // Challenge glass in its family's colour, flat pads as well as terrain.
        if (pad.hue && pad.kind === 'glass') {
            DW.tintRainbow(geo, pad, cx, cy - thick / 2, cz, DW.RAINBOW_GLASS);
            look = look.map(function (m) { return m === R.surf.side ? m : DW.rainbowGlass(); });
        }
        // Out of play is bare rock, as it is in addTerrain: a ledge under a
        // rim or the top of a butte nobody can reach wears no grass.
        if (bareOob) {
            var bare = bareGround(theme);
            look = look.map(function (m) { return m === R.surf.side ? m : bare; });
        }
        var mesh = new THREE.Mesh(geo, look);
        mesh.position.set(cx, cy - thick / 2 + discLift(pad), cz);
        mesh.receiveShadow = true;
        mesh.castShadow = true;
        group.add(mesh);
        if (pad.crown) addCrown(group, pad, cy);
        if (bareOob) return;

        // …and the grass standing on it, if it is the sort of pad that grows.
        if (pad.tint !== undefined) return;
        DW.addShells(group, pad, cup, holed, cx, cy, cz, null,
            DW.bareInlays(pads, pad, holed ? cup : null));
    }
})(window.G3);
