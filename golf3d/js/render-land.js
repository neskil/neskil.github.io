/* The country beyond the hole: the surround, the skirt that joins it to the
   hole, and the hills on the horizon. */
(function (G3) {
    'use strict';

    var P = G3.physics;
    var TX = G3.textures;
    var SH = G3.shaders;
    var DW = G3.draw;
    var R = DW.R;

    // Used by the other drawing files.
    DW.surNoise = surNoise;
    DW.groundMaterial = groundMaterial;
    DW.skirtPlan = skirtPlan;
    DW.addSkirt = addSkirt;
    DW.addSurround = addSurround;
    DW.ridgeBand = ridgeBand;
    DW.addRange = addRange;

    /* ── the country beyond the hole ────────────────────────────────────

       Everything from the edge of the course to the fog. It used to be one
       flat 600-unit square with a small rock texture repeated across it a
       hundred and fifty times, and it looked like exactly that: a tiled sheet
       of lino with the course sitting on top.

       Three things wrong with it, and they need three different fixes.

       **It tiled.** Fixed in the shader — see SUR_* in shaders.js — with noise
       whose period nothing else on the plane shares.

       **It was flat.** A course stands in country, and country rolls. The
       surround now rolls too, but only where rolling cannot hurt: dead flat
       out to the last corner of the hole and a margin beyond it, then easing
       into its full relief over the next fifty units. That ramp is not a
       nicety. The pads' skirts reach down to `surroundY - 0.5` and the links
       courses run their rough out to meet this mesh; ground that moved
       underneath either would open a gap between the hole and the world it is
       standing in, which is the one seam on the course a player is close
       enough to see.

       **It was a square, subdivided once.** Relief needs vertices, and a grid
       fine enough to hold a hill at forty units would be spending the same
       triangles at two hundred and eighty, where a whole hillside is four
       pixels of fog. So it is rings and sectors instead, on a radius that
       grows as a power of the ring index — about three units between rings
       where the hills are legible, forty out at the rim nobody can see. Twelve
       thousand triangles buys what a grid would have wanted eighty thousand
       for.

       The rim is still three hundred units out, which is what the fog needs:
       past the far end of the thickest weather, so the horizon is a fade and
       never an edge. */

    var SUR_R = 300;        // to the rim, and the thickest fog ends before it
    var SUR_SECT = 96;      // wedges round; enough that a ridge is not faceted
    var SUR_RINGS = 64;
    var SUR_TILE = DW.SUR_TILE = 9;       // world units per repeat of the rock texture
    /* Where the relief starts and where it is fully grown, measured out from
       the hole's own last corner. */
    var SUR_FLAT = 8, SUR_RAMP = 55;

    /* A value noise of its own, and deliberately not the shader's: this one
       runs once per vertex at build time on the CPU, and the two never have to
       agree about anything. Two octaves — a fifty-unit swell with an
       eighteen-unit one riding on it — which is as much shape as ground seen
       through fog can show. */
    function surHash(x, z) {
        var n = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
        return n - Math.floor(n);
    }
    function surNoise(x, z) {
        var i = Math.floor(x), j = Math.floor(z);
        var fx = x - i, fz = z - j;
        fx = fx * fx * (3 - 2 * fx);
        fz = fz * fz * (3 - 2 * fz);
        var a = surHash(i, j), b = surHash(i + 1, j);
        var c = surHash(i, j + 1), d = surHash(i + 1, j + 1);
        return (a + (b - a) * fx) + ((c + (d - c) * fx) - (a + (b - a) * fx)) * fz;
    }
    /* How far up this piece of ground is, given where it is in the world and
       how far it is from the middle of the hole. The two arguments are two
       different questions: the shape is world-space, so six holes on one
       course are standing in six different parts of the same country rather
       than six copies of one hill; the ramp is measured from the hole's own
       centre, because what it is protecting is the seam round *this* hole. */
    function surRelief(wx, wz, r, amp, flatR) {
        var k = (r - flatR) / SUR_RAMP;
        if (k <= 0) return 0;
        k = k >= 1 ? 1 : k * k * (3 - 2 * k);
        var n = surNoise(wx * 0.020, wz * 0.020) * 0.64 + surNoise(wx * 0.056, wz * 0.056) * 0.36;
        return (n - 0.5) * 2 * amp * k;
    }

    function surroundGeometry(amp, flatR, cx, cz) {
        var pos = [], uv = [], idx = [], i, j, rr, a;

        function vert(px, pz, r) {
            pos.push(px, amp ? surRelief(cx + px, cz + pz, r, amp, flatR) : 0, pz);
            // The tiling rides on the world position, not on the ring index:
            // rings that grow apart would otherwise stretch the rock with them.
            uv.push((cx + px) / SUR_TILE, (cz + pz) / SUR_TILE);
        }

        vert(0, 0, 0);
        for (i = 1; i <= SUR_RINGS; i++) {
            rr = SUR_R * Math.pow(i / SUR_RINGS, 2.2);
            for (j = 0; j < SUR_SECT; j++) {
                a = j / SUR_SECT * Math.PI * 2;
                vert(Math.cos(a) * rr, Math.sin(a) * rr, rr);
            }
        }
        function at(ring, k) { return ring === 0 ? 0 : 1 + (ring - 1) * SUR_SECT + (k % SUR_SECT); }
        // Wound the same way the pads' tops are, so the face looks up.
        for (j = 0; j < SUR_SECT; j++) idx.push(at(0, 0), at(1, j + 1), at(1, j));
        for (i = 1; i < SUR_RINGS; i++) {
            for (j = 0; j < SUR_SECT; j++) {
                idx.push(at(i, j), at(i, j + 1), at(i + 1, j + 1));
                idx.push(at(i, j), at(i + 1, j + 1), at(i + 1, j));
            }
        }

        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
        geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
        geo.setIndex(idx);
        geo.computeVertexNormals();
        return geo;
    }

    /* A surveyed estate (Home Turf) is the land as the laser found it, levelled
       so its border sits at nought, and inside the border the land is free to
       fall lower than the country's floor: Båstad's lowest fairway is five
       units under it, and over half of Äppelgården is. The floor is a flat
       disc drawn under the whole hole, so wherever the course dipped below
       it the floor was drawn *over* the course — a pale plain with the greens
       and their water underneath it, on every estate past the first two.

       So on an estate the floor is tucked under the ground it lies beneath:
       each vertex goes down to below the lowest ground anywhere in the
       triangles round it. A triangle is flat, so it is then under the ground
       at every point of it, not only at its corners. Out past the estate's
       edge nothing is found and the floor stays where it was, so the country
       still meets the border a hand's breadth below it. */
    var TUCK_GAP = 0.6, lowGround = null;
    function tuckSurround(geo, hole, theme, cx, cz) {
        var pads = hole.pads, x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, q, p;
        for (q = 0; q < pads.length; q++) {
            p = pads[q];
            x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x + p.w);
            z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z + p.d);
        }
        if (!(x1 > x0 && z1 > z0)) return;
        // The lowest ground in each two-unit cell, from a one-unit sweep. The
        // holes of one estate share their pads, so the last sweep is kept.
        var C = 2, nx = Math.ceil((x1 - x0) / C) + 1, nz = Math.ceil((z1 - z0) / C) + 1;
        var swept = hole.estate && lowGround && lowGround.pads === pads;
        var lo = swept ? lowGround.lo : new Float32Array(nx * nz), i, j, x, z, s, k, any = false;
        if (!swept) for (k = 0; k < lo.length; k++) lo[k] = Infinity;
        for (x = x0; x <= x1 && !swept; x += 1) {
            for (z = z0; z <= z1; z += 1) {
                s = P.surfaceUnder(hole, x, z, Infinity);
                if (!s) continue;
                k = Math.floor((z - z0) / C) * nx + Math.floor((x - x0) / C);
                if (s.y < lo[k]) lo[k] = s.y;
            }
        }
        lowGround = hole.estate ? { pads: pads, lo: lo } : null;
        for (k = 0; k < lo.length; k++) if (lo[k] - TUCK_GAP < theme.surroundY) { any = true; break; }
        if (!any) return;       // the course stands clear of the floor everywhere

        var pos = geo.attributes.position, n = pos.count, v, ring, rr, ra, rb, rho, m, a0, a1, b0, b1, ci, cj, y;
        function ringR(ix) { return ix <= 0 ? 0 : SUR_R * Math.pow(Math.min(ix, SUR_RINGS) / SUR_RINGS, 2.2); }
        for (v = 0; v < n; v++) {
            ring = v === 0 ? 0 : 1 + Math.floor((v - 1) / SUR_SECT);
            rr = ringR(ring); ra = ringR(ring - 1); rb = ringR(ring + 1);
            // Far enough to reach every corner of every triangle at this vertex.
            rho = Math.hypot(rb - ra, Math.PI * 2 * rb / SUR_SECT) + C;
            x = cx + pos.getX(v); z = cz + pos.getZ(v);
            if (x + rho < x0 || x - rho > x1 || z + rho < z0 || z - rho > z1) continue;
            a0 = Math.max(0, Math.floor((x - rho - x0) / C)); a1 = Math.min(nx - 1, Math.floor((x + rho - x0) / C));
            b0 = Math.max(0, Math.floor((z - rho - z0) / C)); b1 = Math.min(nz - 1, Math.floor((z + rho - z0) / C));
            m = Infinity;
            for (cj = b0; cj <= b1; cj++) for (ci = a0; ci <= a1; ci++) if (lo[cj * nx + ci] < m) m = lo[cj * nx + ci];
            if (m === Infinity) continue;
            y = m - TUCK_GAP - theme.surroundY;     // the mesh stands at surroundY
            if (y < pos.getY(v)) pos.setY(v, y);
        }
        pos.needsUpdate = true;
        geo.computeVertexNormals();
    }

    /* The same fault on a drawn course: the floor is half a unit under
       Whinstone and Lyngvik, their dips go three and a half down, and the
       floor was drawn over the bottom of every one as a pale, pitted sheet.
       A drawn course is smaller than an estate and its bank meets the floor
       at the floor's own height, so tucking would open a gap round it. The
       floor is cut away under the course instead: what is wholly under its
       ground goes, and what straddles the edge is quartered until the pieces
       are small. It is flat there, so the pieces cannot part. One plain
       sheet of it lies deep under the course, so a hair of a gap between two
       rows of ground shows earth and not sky. */
    var FLOOR_LEAF = 0.8, FLOOR_DEEP = 5;
    function cutSurround(geo, hole, cx, cz) {
        var pads = hole.pads.filter(function (p) { return !p.stands && !p.inlay && !p.hover; });
        var x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
        pads.forEach(function (p) {
            x0 = Math.min(x0, p.x - cx); x1 = Math.max(x1, p.x + p.w - cx);
            z0 = Math.min(z0, p.z - cz); z1 = Math.max(z1, p.z + p.d - cz);
        });
        if (!(x1 > x0 && z1 > z0)) return;
        var seen = {};
        function under(x, z) {
            var key = Math.round(x * 64) + ',' + Math.round(z * 64);
            if (seen[key] === undefined) {
                seen[key] = pads.some(function (p) { return P.padContains(p, cx + x, cz + z); });
            }
            return seen[key];
        }
        var pos = Array.prototype.slice.call(geo.attributes.position.array);
        var uv = Array.prototype.slice.call(geo.attributes.uv.array);
        var old = geo.index.array, idx = [], mids = {}, i;
        function mid(a, b) {
            var key = a < b ? a + ',' + b : b + ',' + a, k;
            if (mids[key] === undefined) {
                mids[key] = pos.length / 3;
                for (k = 0; k < 3; k++) pos.push((pos[a * 3 + k] + pos[b * 3 + k]) / 2);
                for (k = 0; k < 2; k++) uv.push((uv[a * 2 + k] + uv[b * 2 + k]) / 2);
            }
            return mids[key];
        }
        function walk(a, b, c) {
            var ax = pos[a * 3], az = pos[a * 3 + 2], bx = pos[b * 3], bz = pos[b * 3 + 2];
            var qx = pos[c * 3], qz = pos[c * 3 + 2];
            var lx = Math.min(ax, bx, qx), hx = Math.max(ax, bx, qx), lz = Math.min(az, bz, qz), hz = Math.max(az, bz, qz);
            if (hx <= x0 || lx >= x1 || hz <= z0 || lz >= z1) { idx.push(a, b, c); return; }
            // A lattice about a leaf apart over the triangle.
            var n = Math.max(2, Math.ceil(Math.max(hx - lx, hz - lz) / FLOOR_LEAF)), all = true, some = false, u, v, w, t;
            for (u = 0; u <= n && (all || !some); u++) {
                for (v = 0; v <= n - u; v++) {
                    w = n - u - v;
                    t = under((ax * u + bx * v + qx * w) / n, (az * u + bz * v + qz * w) / n);
                    if (t) some = true; else all = false;
                }
            }
            if (all) return;
            if (!some || Math.max(hx - lx, hz - lz) <= FLOOR_LEAF) { idx.push(a, b, c); return; }
            var ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
            walk(a, ab, ca); walk(ab, b, bc); walk(ca, bc, c); walk(ab, bc, ca);
        }
        for (i = 0; i < old.length; i += 3) walk(old[i], old[i + 1], old[i + 2]);
        var q = pos.length / 3;
        [[x0, z0], [x0, z1], [x1, z1], [x1, z0]].forEach(function (c) {
            pos.push(c[0], -FLOOR_DEEP, c[1]);
            uv.push((cx + c[0]) / SUR_TILE, (cz + c[1]) / SUR_TILE);
        });
        idx.push(q, q + 1, q + 2, q, q + 2, q + 3);
        geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
        geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
        geo.setIndex(idx);
        // three writes into a normal attribute it finds, and the one here is as
        // long as the uncut floor: the new corners were lit by nothing, in black.
        geo.deleteAttribute('normal');
        geo.computeVertexNormals();
    }

    /* The splice that de-tiles it, as one function every surround points at —
       the same plumbing as `turfShader`, and for the same reason: three keys
       its program cache on this function's source, so every course in a round
       shares one compile. */
    function surroundShader(shader) {
        // The country keeps the cup open as well (cupHoleShader): a tour
        // island's cup goes down to the plain it floats over, and its floor
        // and the plain z-fought at the bottom of the hole.
        shader.uniforms.cupHole = R.cupHole;
        if (this && this.defines && 'MEADOW' in this.defines) for (var k in MEADOW) shader.uniforms[k] = MEADOW[k];
        shader.vertexShader = SH.SUR_VS_HEAD +
            shader.vertexShader.replace('#include <begin_vertex>', SH.SUR_VS_BODY);
        shader.fragmentShader = 'uniform vec4 cupHole;\n#define CUP_GROW 0.99\n' + SH.SUR_FS_HEAD +
            shader.fragmentShader
                .replace('#include <clipping_planes_fragment>',
                    '#include <clipping_planes_fragment>\n' + SH.cupTest('vSur'))
                .replace('#include <map_fragment>', SH.SUR_FS_BODY);
    }

    /* The country the course is standing on, as a material. Three things ask
       for it — the surround itself, the skirt that gets from the course down to
       it, and the rim round a pond — and they must ask the same way: the tint
       is cached by colour in textures.js, so two holes on one course stand on
       the same rock rather than redrawing it, and the splice above is what
       de-tiles it. A second copy of these six lines is a second answer to
       "what is the ground made of". */
    function groundMaterial(theme) {
        var mat = new THREE.MeshLambertMaterial({
            // `paving` lays the floor in setts or carpet instead (textures.js).
            map: TX.rock(theme.surround === 'rock'
                ? (theme.ground || '#9c8466')
                : (theme.floor || '#3f4450'), theme.paving)
        });
        if (R.meadow) {
            mat.defines = { MEADOW: '' };
            if (theme.wild) mat.defines.TURF_WILD = 'vec3(' + theme.wild.turf.map(function (v) { return v.toFixed(3); }).join(', ') + ')';
        }
        mat.onBeforeCompile = surroundShader;
        return mat;
    }

    /* Out here on a made-up long course is meadow (SUR_FS_BODY, MEADOW): by the
       line where the rough stops it has the rough's own colour, and goes over
       to the country's in tongues, a few units on. It was one flat, pale paint
       up to a clean line. `uPast` says how far past that line a place is. */
    var MEADOW = { uPast: { value: null }, uPastBox: { value: new THREE.Vector4() }, uMeadRough: { value: new THREE.Color() }, uMeadTile: { value: null } };
    var PAST = 128, _tile = null;
    DW.isMeadow = function (hole, theme) {
        return !!(hole.open && hole.fence && hole.stakes !== false && theme.fringe && theme.surround === 'floor' && !theme.paving &&
            !hole.horizon && !R.place && !R.fold.on && G3.sizes(hole).kind === 'long' && !G3.realHole(hole));
    };
    // Short grass from above, tuft by tuft, that tiles. Its mean is brought to a half.
    function meadowTile() {
        if (_tile) return _tile;
        var S = 512, cv = document.createElement('canvas'), g, i, k, ox, oy, s = 77;
        function rnd() { s = (s * 16807) % 2147483647; return s / 2147483647; }
        cv.width = cv.height = S;
        g = G3.paper(cv);
        g.fillStyle = 'rgb(58,58,58)'; g.fillRect(0, 0, S, S);
        g.lineCap = 'round';
        for (i = 0; i < 1500; i++) {
            var x = rnd() * S, y = rnd() * S, deep = i / 1500, dry = rnd() < 0.12;
            for (k = 0; k < 7; k++) {
                var a = rnd() * 6.28, l = 9 + 20 * rnd(), v = Math.round(55 + 130 * deep * (0.6 + 0.4 * rnd()) + 30 * rnd()), bx = Math.cos(a) * l, by = Math.sin(a) * l, c = (rnd() - 0.5) * 9;
                g.strokeStyle = 'rgb(' + v + ',' + v + ',' + (dry ? 220 : 40) + ')'; g.lineWidth = 1.4 + 1.5 * rnd();
                for (ox = -S; ox <= S; ox += S) for (oy = -S; oy <= S; oy += S) {
                    if (x + ox < -40 || x + ox > S + 40 || y + oy < -40 || y + oy > S + 40) continue;
                    g.beginPath(); g.moveTo(x + ox, y + oy); g.quadraticCurveTo(x + ox + bx * 0.5 + c, y + oy + by * 0.5 - c, x + ox + bx, y + oy + by); g.stroke();
                }
            }
        }
        var im = g.getImageData(0, 0, S, S), d = im.data, sum = 0;
        for (i = 0; i < d.length; i += 4) sum += d[i];
        sum = 127.5 / (sum / (S * S));
        for (i = 0; i < d.length; i += 4) d[i] = Math.min(255, d[i] * sum);
        g.putImageData(im, 0, 0);
        _tile = G3.paperTex(cv);
        _tile.wrapS = _tile.wrapT = THREE.RepeatWrapping;
        _tile.anisotropy = 8;
        _tile.userData = { keep: true };
        return _tile;
    }
    DW.layMeadow = function (hole) {
        var old = MEADOW.uPast.value;
        if (old) { old.dispose(); MEADOW.uPast.value = null; }
        if (!R.meadow) return;
        var x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, fences = P.fenceRects(hole), d = new Uint8Array(PAST * PAST * 4), i, k;
        fences.forEach(function (f) { x0 = Math.min(x0, f.x); x1 = Math.max(x1, f.x + f.w); z0 = Math.min(z0, f.z); z1 = Math.max(z1, f.z + f.d); });
        x0 -= 22; z0 -= 22; x1 += 22; z1 += 22;
        for (k = 0; k < PAST; k++) for (i = 0; i < PAST; i++) {
            var x = x0 + (i + 0.5) / PAST * (x1 - x0), z = z0 + (k + 0.5) / PAST * (z1 - z0), o = (k * PAST + i) * 4;
            d[o] = Math.max(0, Math.min(255, (DW.fenceDist(fences, x, z) - DW.countryLine(x, z) + 2) / 16 * 255)); d[o + 3] = 255;
        }
        var t = new THREE.DataTexture(d, PAST, PAST, THREE.RGBAFormat);
        t.magFilter = t.minFilter = THREE.LinearFilter;
        t.needsUpdate = true;
        MEADOW.uPast.value = t;
        MEADOW.uPastBox.value.set(x0, z0, 1 / (x1 - x0), 1 / (z1 - z0));
        MEADOW.uMeadRough.value.copy(DW.roughTone());
        MEADOW.uMeadTile.value = meadowTile();
    };

    /* ── the skirt ──────────────────────────────────────────────────────

       How the long game gets from its own ground down to the country around
       it, instead of ending in a cliff.

       An open hole is a piece of country rather than a slab on a table:
       `commons` grows every row by a margin of rough so the ground leaves the
       property at exactly the height and tilt of the row it continues, and
       there is no step at the stakes. What none of that ever did was get from
       *there* to `theme.surroundY`, which on the heath is three units further
       down and on a hole that climbs is seven. The whole drop was taken in one
       edge, and every angle except the tee showed it: a green wedge on a flat
       plane, with the cut running the width of the picture. The tee is the one
       seat that cannot see it, which is why it lasted as long as it did.

       So the ground falls away instead. The shape is read off the hole rather
       than named: a bearing at a time, march in from outside until there is
       ground, and that is where the country ends and at what height. A hole
       that climbs four units has a different edge height on every side and
       this picks all of them up, which a single number could not.

       Four things make it fit rather than merely exist:

       - **A hillside's length comes from its height.** Seven units of fall in
         seven units of ground is a one-in-one bank, which from the hero angle
         reads as the cliff it replaced. So the run is `SKIRT_RUN` times the
         drop — the deepest one on the hole, so the ring stays a ring — and the
         flat the surround holds around the course is widened to match it.
       - **It tucks under.** The inner ring is `SKIRT_TUCK` *inside* the edge it
         found, so it disappears under the slab rather than trying to meet a
         jagged row-end with a radial ring. The pads are drawn on top of it and
         hide the join.
       - **It is a curve, not a ramp.** `SKIRT_STEPS` rings and a smoothstep, so
         the ground rolls over at the top and flattens out at the bottom the way
         a hillside does. A straight ramp reads as a ramp.
       - **It finishes a hair proud of the surround**, for the same reason a
         pond's rim does: two faces at exactly one height flicker against each
         other.

       The drawn holes do not get one and should not. A slab in the sea is the
       house style there and reads as a model on a table on purpose. */
    var SKIRT_RUN = 2.6;        // units of fall spread per unit of drop
    var SKIRT_MIN = 6;          // …but never a shorter bank than this
    var SKIRT_MAX = 22;         // …nor one that runs to the horizon
    var SKIRT_TUCK = 0.6;       // how far inside the ground's edge it starts
    var SKIRT_SECT = DW.SKIRT_SECT = 96;        // bearings, as many as the surround has wedges
    var SKIRT_STEPS = 5;        // rings across it, so the fall is a curve
    var SKIRT_LIP = DW.SKIRT_LIP = 0.03;       // …ending this far over the surround, not on it
    var SKIRT_SHOULDER = DW.SKIRT_SHOULDER = 0.9;   // level ground past the edge before the fall
    var SKIRT_SINK = DW.SKIRT_SINK = 0.015;     // …a hair under the slab, so the two never fight

    /* Where the ground ends on one bearing, and how high it is there. Marched
       from outside in, because what is wanted is the *outer* edge: a hole with
       a lake or a ravine in it has ground on both sides of a gap, and coming
       from the middle would stop at the near lip of it. Coarse first and then
       fine over the last stride, which is some six samples a bearing rather
       than two hundred. */
    function groundEdge(hole, cx, cz, ang, rMax) {
        var ca = Math.cos(ang), sa = Math.sin(ang), r, s, g;
        for (r = rMax; r > 0.5; r -= 1) {
            if (P.surfaceTop(hole, cx + ca * r, cz + sa * r)) break;
        }
        if (r <= 0.5) return null;
        for (s = r + 1; s > r; s -= 0.15) {
            g = P.surfaceTop(hole, cx + ca * s, cz + sa * s);
            if (g) return { r: s, y: g.y };
        }
        return { r: r, y: P.surfaceTop(hole, cx + ca * r, cz + sa * r).y };
    }

    /* The shape of the fall, worked out once and read by two things — the
       skirt draws it, and the surround has to know how much flat to keep
       around the course so the noise and the bank are never arguing over the
       same vertex. Null for the holes that do not get one. */
    function skirtPlan(hole, theme) {
        if (!hole.open || theme.surround === 'water') return null;
        // A portal world's islands hang in the air: no bank down to anything.
        if (hole.portal && !hole.grounded) return null;
        // Nor from glass that floats (Challenge mode's forms).
        if (hole.pads.every(function (p) { return p.inlay || p.hover && p.kind === 'glass'; })) return null;

        var b = hole.bounds;
        var cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
        /* Where to start marching from, and it is **not** `hole.bounds`. On an
           open hole those are the property line, deliberately — they are what
           the camera frames, and framing the ground would show the player a
           postage stamp in the middle of a county. The ground runs on past the
           stakes by every margin `commons` grew, so a march begun at the fence
           begins *inside* the course: it finds ground on the first sample and
           reports the middle of a fairway as the edge of the world. On The Dell
           that was twenty-eight bearings out of ninety-six. So the start is read
           off the pads, which are the ground. */
        var reach = 0, q, p, j, e;
        for (q = 0; q < hole.pads.length; q++) {
            p = hole.pads[q];
            reach = Math.max(reach, Math.hypot(
                Math.max(Math.abs(p.x - cx), Math.abs(p.x + p.w - cx)),
                Math.max(Math.abs(p.z - cz), Math.abs(p.z + p.d - cz))));
        }

        var edge = [], drop = 0;
        for (j = 0; j < SKIRT_SECT; j++) {
            e = groundEdge(hole, cx, cz, j / SKIRT_SECT * Math.PI * 2, reach + 2);
            edge.push(e);
            if (e) drop = Math.max(drop, e.y - theme.surroundY);
        }
        // A course already lying near the country around it — the links is half
        // a unit above its own — has nothing worth falling.
        if (drop < 0.35) return null;

        var width = Math.max(SKIRT_MIN, Math.min(SKIRT_MAX, drop * SKIRT_RUN));
        return { cx: cx, cz: cz, edge: edge, width: width, outer: reach + width + 2 };
    }

    function addSkirt(group, hole, theme, plan) {
        if (!plan) return;
        var pos = [], uv = [], idx = [], j, k, e, t, r, ang, ca, sa, foot, lake = hole.scenery && hole.scenery.lake;

        /* The first ring is tucked under the slab; the second is the
           shoulder, level with the edge and a little past it, and only then
           does the curve begin. Without the shoulder the triangle from the
           tuck to the first ring of the fall was already dropping where it
           crossed the slab's edge, and the slab's cut face showed above the
           bank as a thin brown line round the whole hole — the "faint line
           where the ground meets the bank" the owner saw. */
        for (j = 0; j < SKIRT_SECT; j++) {
            e = plan.edge[j];
            if (!e) continue;
            ang = j / SKIRT_SECT * Math.PI * 2;
            ca = Math.cos(ang); sa = Math.sin(ang);
            r = e.r - SKIRT_TUCK;
            pos.push(ca * r, e.y - SKIRT_SINK, sa * r);
            uv.push((plan.cx + ca * r) / SUR_TILE, (plan.cz + sa * r) / SUR_TILE);
            for (k = 0; k <= SKIRT_STEPS; k++) {
                t = k / SKIRT_STEPS;
                foot = lake && plan.cx + ca * e.r > lake.x ? lake.y - 1.5 : theme.surroundY;
                r = e.r + SKIRT_SHOULDER + (plan.width - SKIRT_SHOULDER) * t;
                pos.push(ca * r,
                    foot + SKIRT_LIP +
                        (1 - t * t * (3 - 2 * t)) * (e.y - SKIRT_SINK - foot),
                    sa * r);
                uv.push((plan.cx + ca * r) / SUR_TILE, (plan.cz + sa * r) / SUR_TILE);
            }
        }
        // Every bearing found ground, or the ring has a gap in it and is not a
        // ring; the march only fails on a hole with no pads at all.
        var ring = SKIRT_STEPS + 2, a0, a1;
        if (pos.length !== SKIRT_SECT * ring * 3) return;

        for (j = 0; j < SKIRT_SECT; j++) {
            a0 = j * ring; a1 = ((j + 1) % SKIRT_SECT) * ring;
            for (k = 0; k < ring - 1; k++) {
                idx.push(a0 + k, a1 + k, a1 + k + 1);
                idx.push(a0 + k, a1 + k + 1, a0 + k + 1);
            }
        }

        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
        geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(uv), 2));
        geo.setIndex(idx);
        geo.computeVertexNormals();

        var mesh = new THREE.Mesh(geo, groundMaterial(theme));
        mesh.position.set(plan.cx, 0, plan.cz);
        mesh.receiveShadow = true;
        group.add(mesh);
    }

    // The eclipse is painted in directions on the normal sky dome. The corona
    // is radial, with a moving diamond of sunlight just outside the moon.
    var ECLIPSE_FS = SH.LATTICE + `
        varying vec3 vDir;
        uniform float epoch, age;
        uniform vec3 veil, ember, axis;
        uniform float radius;
        float dust(vec2 p) {
            float sum = 0.;
            for (int i=0; i<6; i++) {
                sum += (latticeNoise(p)-.5) * exp2(-.83*float(i));
                p = mat2(1.63,1.24,-1.24,1.63)*p + 9.53;
            }
            return sum;
        }
        void main(){
            vec3 d = normalize(vDir);
            vec2 p = vec2(d.x+.36*d.z,d.y+.28*d.x-.11*d.z);
            float f = dust(p*5.+epoch*3.7);
            float n = dust(p*vec2(14.,29.)+1.8*f);
            float band = exp(-abs(p.y+.24*f)*5.);
            vec3 c = vec3(.003,.005,.022) + veil*(.04+.58*band)*pow(max(.0,.46+n+.5*f),2.);
            c += vec3(.06,.24,.42)*band*max(0.,.38-n-f);
            c += ember*.075*exp(-abs(d.y+.12+.09*n)*10.);
            vec2 q = d.xy-axis.xy;
            float r = length(d-axis);
            float edge = r-radius;
            float a = atan(q.y,q.x);
            vec2 u = q/max(length(q),.0001);
            float rays = .6 + .5*latticeNoise(u*22.+age*.04) + .32*latticeNoise(u*93.);
            float corona = exp(-max(edge,0.)*18.*rays);
            c += ember*(.46*corona*corona + .055*exp(-max(edge,0.)*6.));
            c += vec3(1.,.65,.26)*1.5*exp(-abs(edge)*290.);
            vec2 diamond = u-vec2(cos(.68+age*.024),sin(.68+age*.024));
            float spark = exp(-length(diamond)*7.-abs(edge)*69.);
            c += vec3(3.,2.2,1.4)*spark;
            float plume = pow(latticeNoise(u*61.+age*.09),3.);
            c += vec3(.85,.45,.13)*exp(-abs(edge)*(40.+85.*plume))*plume;
            c = mix(vec3(.004,.004,.018)+veil*.04*pow(min(1.,r/radius),6.),c,smoothstep(-.002,.0002,edge));
            c += vec3(1.,.86,.58)*exp(-abs(edge)*860.)*(1.1+.22*sin(a*45.));
            gl_FragColor = vec4(c,1.);
        }`;

    DW.riftWorld = function (group, hole) {
        var cx = (hole.bounds.minX + hole.bounds.maxX) / 2;
        var cz = (hole.bounds.minZ + hole.bounds.maxZ) / 2;
        var phase = hole.rift - 1, x = hole.tee.x;
        var veil = [0x8457ee, 0x349ccb, 0xcb578c, 0x5861ea, 0x35c9ac, 0xe56843];
        var sun = [0xff8839, 0x67ccff, 0xffab55, 0xc084ff, 0xffca78, 0xffb248];
        var sky = R.sky, clock = { value: 0 };
        var axis = new THREE.Vector3(0.025 * Math.sin(phase * 1.6), -0.017, 1).normalize();
        var radius = 0.062 + 0.011 * Math.sin(phase * 1.36);
        sky.fragmentShader = ECLIPSE_FS;
        Object.assign(sky.uniforms, {
            epoch: { value: phase }, age: clock, axis: { value: axis }, radius: { value: radius },
            veil: { value: new THREE.Color(veil[phase]) }, ember: { value: new THREE.Color(sun[phase]) }
        });
        var seed = 293 + phase;
        function rand() { seed = seed * 16807 % 2147483647; return seed / 2147483647; }
        // The stars are on the same camera-centred sphere as the eclipse.
        var stars = [], colours = [], i, a, r, y;
        for (i = 0; i < 18000; i++) {
            y = 2 * rand() - 1;
            a = rand() * Math.PI * 2;
            r = Math.sqrt(1 - y * y);
            var dx = r * Math.sin(a), dz = r * Math.cos(a);
            if (Math.hypot(dx - axis.x, y - axis.y, dz - axis.z) < radius) continue;
            stars.push(dx * 98, y * 98, dz * 98);
            var l = 0.25 + Math.pow(rand(), 4) * 0.75;
            colours.push(l, l * 0.94, Math.min(1, l * 1.4));
        }
        var field = new THREE.BufferGeometry();
        field.setAttribute('position', new THREE.Float32BufferAttribute(stars, 3));
        field.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
        R.skyMesh.add(new THREE.Points(field, new THREE.PointsMaterial({
            vertexColors: true, size: 0.31, fog: false
        })));

        // An astrolabe in ruins. Batch the voussoirs, pillars, minute marks
        // and lamps by material so a hundred individual stones cost one draw.
        var stone = [], gold = [], light = [], shards = [];
        var meshes = [], posts = [], bulbs = [];
        var obj = new THREE.Object3D();
        function piece(list, px, py, pz, w, h, depth, tilt, yaw) {
            obj.position.set(px, py, pz);
            obj.scale.set(w, h, depth);
            obj.rotation.set(0, yaw || 0, tilt || 0);
            obj.updateMatrix();
            list.push(obj.matrix.clone());
        }
        function batch(list, geo, mat) {
            var m = new THREE.InstancedMesh(geo, mat, list.length);
            list.forEach(function (t, j) { m.setMatrixAt(j, t); });
            m.frustumCulled = false;
            group.add(m);
            meshes.push(m);
            return m;
        }
        function arch(z, radius, tilt, count) {
            var step = Math.PI * 2 / count;
            for (var j = 0; j < count; j++) {
                if (j % 23 === 3 || j % 23 === 4 || j % 31 === 8 || rand() < 0.065) continue;
                var angle = j * step + tilt, c = Math.cos(angle), s = Math.sin(angle);
                // Leave the eclipse clear from the tee.
                if (s > 0 && Math.abs(c) < 0.52) continue;
                function block(list, rad, width, length, deep, offset) {
                    piece(list, x + c * rad, s * rad - 0.8, z + offset, width, length, deep, angle);
                }
                block(stone, radius, 0.66, radius * step * 0.94, 0.85, 0);
                block(gold, radius - 0.31, 0.09, radius * step * 0.92, 0.98, 0);
                block(gold, radius + 0.32, 0.08, radius * step * 0.97, 0.92, 0);
                block(light, radius, j % 4 ? 0.13 : 0.43, 0.038, 0.05, -0.445);
                if (!(j % 8)) block(gold, radius + 0.51, 0.45, 0.26, 1, 0);
            }
        }
        var far = hole.bounds.maxZ;
        arch(far + 5, 5.4, 0.08 + phase, 64);
        arch(far + 13, 8.7, 0.45 - phase, 84);
        // A procession of broken obelisks and the lights along the crossing.
        [-1, 1].forEach(function (sign) {
            for (var j = 0; j < 13; j++) {
                var px = (sign < 0 ? hole.bounds.minX : hole.bounds.maxX) + sign * (2.6 + rand() * 4);
                var z = 4 + j * 2.9, h = 0.6 + rand() * 7, lean = (rand() - 0.5) * 0.42;
                piece(stone, px, h - 5, z, 0.82, 10, 0.82, lean);
                piece(gold, px - 4.7 * Math.sin(lean), h - 0.3, z, 0.95, 0.17, 0.95, lean);
                piece(light, px - 4.45 * Math.sin(lean), h - 0.55, z, 0.86, 0.055, 0.86, lean);
            }
        });
        // The outer edges of the two runs carry lights. Keep the inside
        // open so the shortcut and the landing are visible from the tee.
        if (!phase) hole.pads.forEach(function (p) {
            if (!p.lane) return;
            var side = p.lane.x0 < x ? -1 : 1;
            for (var k = 0; k <= 9; k++) {
                var pt = P.lanePoint(p.lane, p.lane.length * k / 9);
                var lx = pt[0] + side * pt[2] * (p.lane.hw + 0.26);
                var lz = pt[1] + side * pt[3] * (p.lane.hw + 0.26);
                var ly = P.padHeight(p, pt[0] + side * pt[2] * p.lane.hw, pt[1] + side * pt[3] * p.lane.hw);
                piece(posts, lx, ly - 0.14, lz, 0.16, 1.1, 0.16);
                piece(bulbs, lx, ly + 0.52, lz, 0.11, 0.24, 0.11);
            }
        });
        for (i = 0; i < 210; i++) {
            a = rand() * Math.PI * 2; r = 27 + 41 * rand();
            var size = 0.12 + Math.pow(rand(), 4) * 1.65;
            var altitude = (rand() - 0.5) * 27;
            if (Math.abs(altitude - 2) < 3 + r * 0.064) altitude -= 6 + r * 0.07;
            piece(shards, r * Math.cos(a), altitude, r * Math.sin(a),
                size, size * (0.5 + rand()), size * 0.81, rand() * 6, a);
        }
        // Warm drifting dust catches the light in front of the cold stars.
        var motes = [], motesGeo = new THREE.BufferGeometry();
        for (i = 0; i < 780; i++) {
            motes.push(cx + (rand() - 0.5) * 38, (rand() - 0.5) * 20, cz + (rand() - 0.5) * 42);
        }
        motesGeo.setAttribute('position', new THREE.Float32BufferAttribute(motes, 3));
        group.add(new THREE.Points(motesGeo, new THREE.ShaderMaterial({
            uniforms: { age: clock }, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
            vertexShader: `
                uniform float age;
                varying float brightness;
                void main() {
                    vec3 p = position;
                    float t = age*.33 + p.z*2.;
                    p.xy += vec2(sin(t),cos(.69*t+p.x))*.65;
                    vec4 v = modelViewMatrix*vec4(p,1.);
                    brightness = (.55+.45*sin(t*2.+p.x))*smoothstep(2.,8.,-v.z);
                    gl_PointSize = clamp(85./max(-v.z,1.),2.,13.);
                    gl_Position = projectionMatrix*v;
                }`,
            fragmentShader: `
                varying float brightness;
                void main() {
                    float r = length(gl_PointCoord-.5);
                    gl_FragColor = vec4(1.,.67,.3,brightness*(exp(-r*9.)+.6*exp(-r*r*90.)));
                }`
        })));
        var box = new THREE.BoxGeometry(1, 1, 1);
        batch(stone, box, new THREE.MeshLambertMaterial({ color: 0x090a1d, emissive: 0x03020a, fog: false }));
        var brass = batch(gold, box, new THREE.MeshStandardMaterial({ color: 0xe3913d, metalness: 0.32, roughness: 0.42, fog: false }));
        var lamp = batch(light, box, new THREE.MeshBasicMaterial({ color: 0xffedb0, fog: false }));
        var belt = batch(shards, new THREE.DodecahedronGeometry(1), new THREE.MeshLambertMaterial({
            color: 0x181229, fog: false
        }));
        belt.position.set(cx, 0, cz);
        // The lane lamps attach to the playing rails, separate from
        // the scenery that must stand clear of the deck and tee camera.
        var scenery = meshes.slice();
        if (posts.length) {
            batch(posts, box, brass.material);
            batch(bulbs, box, lamp.material);
        }
        // The halo marks the jump like the rings on the launch pad.
        var halo;
        if (!phase) {
            halo = new THREE.Group();
            halo.position.set(x, 1.32, cz - 0.5);
            var rim = new THREE.MeshBasicMaterial({ color: 0x6bf7ff });
            for (var j = 0; j < 3; j++) {
                var arc = new THREE.Mesh(new THREE.TorusGeometry(1.64, 0.035, 6, 48, 1.8), rim);
                arc.rotation.z = j * Math.PI * 2 / 3;
                halo.add(arc);
            }
            group.add(halo);
        }
        function orbit(time) {
            if (halo) halo.rotation.z = time * 0.36;
            clock.value = time;
            belt.rotation.y = time * 0.009;
            belt.position.y = Math.sin(time * 0.16) * 0.65;
            belt.updateMatrix();
        }
        return { meshes: scenery, props: stone.length + gold.length + shards.length, glow: light.length, step: orbit };
    };

    function addSurround(group, hole, theme, plan) {
        var cx = (hole.bounds.minX + hole.bounds.maxX) / 2;
        var cz = (hole.bounds.minZ + hole.bounds.maxZ) / 2;

        /* Where the ground out here is, for anything standing on it that the
           renderer did not lay itself (life.js). The same arithmetic the mesh
           below is built from, rather than a second copy of it. */
        R.groundAt = function () { return theme.surroundY; };
        R.groundMat = null;
        R.surFlat = 0;
        R.creekAt = null;

        if (hole.rift) return;  // life.js builds the ruins instead of a station floor
        if (theme.surround === 'water') {
            // The sea makes its own shape out of its own waves, and it is flat
            // by definition; it keeps the plane it always had.
            var sea = new THREE.Mesh(new THREE.PlaneGeometry(600, 600), DW.waterMaterial(theme, {}));
            sea.rotation.x = -Math.PI / 2;
            sea.position.set(cx, theme.surroundY, cz);
            R.seaPlane = sea;
            group.add(sea);
            return;
        }

        var mat = groundMaterial(theme);

        // Out to the far corner of the hole, and then the margin. A dogleg's
        // bounding box is bigger than the hole in it, which is the safe way
        // round to be wrong.
        var flatR = Math.hypot(hole.bounds.maxX - cx, hole.bounds.maxZ - cz) + SUR_FLAT;
        // …and past the skirt, where there is one. The noise and the bank both
        // move the same vertices, and ground that rolls under a hillside puts a
        // hump through it.
        if (plan) flatR = Math.max(flatR, plan.outer);
        /* …and under a floor that is part of the hole (Redstone's canyon
           floor, `oob`): it runs well past the stakes, it is drawn down to
           meet this ground at its edge, and it has no skirt to keep the
           noise away from it, so the flat has to reach past it instead. */
        else if (hole.pads.some(function (p) { return p.oob && !p.stands; })) {
            hole.pads.forEach(function (p) {
                flatR = Math.max(flatR, 2 + Math.hypot(
                    Math.max(Math.abs(p.x - cx), Math.abs(p.x + p.w - cx)),
                    Math.max(Math.abs(p.z - cz), Math.abs(p.z + p.d - cz))));
            });
        }
        var amp = theme.relief || 0;
        R.surFlat = flatR;
        R.groundAt = function (x, z) {
            return theme.surroundY + (amp ? surRelief(x, z, Math.hypot(x - cx, z - cz), amp, flatR) : 0);
        };
        var geo = surroundGeometry(amp, flatR, cx, cz);
        if (G3.realHole && G3.realHole(hole)) tuckSurround(geo, hole, theme, cx, cz);
        else if (hole.open) cutSurround(geo, hole, cx, cz);
        var lake = hole.scenery && hole.scenery.lake;
        if (lake) {
            // The open side of a lake: the country goes down under it at the shore.
            var lp = geo.attributes.position, lk, ly;
            for (lk = 0; lk < lp.count; lk++) {
                ly = (lake.y - 2.5 - theme.surroundY) * Math.max(0, Math.min(1, (G3.lakeOff(lake, cx + lp.getX(lk), cz + lp.getZ(lk)) + 8) / 8));
                if (ly < lp.getY(lk)) lp.setY(lk, ly);
            }
            geo.computeVertexNormals();
        }
        var mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(cx, theme.surroundY, cz);
        mesh.receiveShadow = true;
        mesh.userData.surround = true;      // shader-tests: the floor stays under an estate
        group.add(mesh);
        /* …and the same ground for anything life.js lays into it (the moon's
           craters): this material with a vertex colour to darken or lighten
           it, and the tiling to lay the rock on by world position, so a
           crater's flank carries straight on into the plain. */
        R.groundMat = {
            tile: SUR_TILE,
            material: function () {
                var m = groundMaterial(theme);
                m.vertexColors = true;
                return m;
            },
            /* …and a paved court laid on that ground (life.js → plaza): the
               same de-tiling splice over setts instead of the country's rock,
               so the court and the country it ends in are one kind of thing. */
            paved: function (kind, tint) {
                var m = new THREE.MeshLambertMaterial({ map: TX.rock(tint, kind) });
                m.onBeforeCompile = surroundShader;
                return m;
            }
        };
    }

    /* ── the hills on the horizon ───────────────────────────────────────

       Real ranges, standing on the ground the course stands on, two hundred
       units out.

       They were painted first — a silhouette computed in the sky shader from
       the ray's own compass direction — and painting is genuinely the cheaper
       answer: no vertices, no draw call, and a skyline as fine as the screen
       is. What it cannot do is be somewhere. A painted range is fixed to the
       dome, so it does not shift as the player walks up the fairway, it cannot
       pass behind the flag or in front of the sun, one range cannot occlude
       another except in the order the code happens to draw them, and light on
       it is a dot product with a direction rather than with a slope. All of
       that is what "distant scenery" is made of, and none of it survives being
       flat. So: geometry.

       **Two bands, as annuli.** For each ring of a band the height is a ridged
       fractal noise sampled at the vertex's own place in the world — folded
       about its middle (`1 - |2n-1|`), which turns the blobs a plain noise
       makes into the creases a mountain has — tapered by a sine across the
       band so both edges come back to nothing. The far band is lower, wider
       out, and hazier, and the two overlap by a few units so the near one's
       feet are always inside the far one rather than beside it.

       **They are buried, not placed.** The mesh's origin is `RIDGE_SINK`
       *below* the surround, so the taper's ends are under the ground rather
       than meeting it at a visible hem — which matters because the ground out
       there rolls by up to a theme's `relief`, and a hem laid exactly on a
       nominal height would be above the ground on one bearing and below it on
       the next. Sunk deeper than any relief can lift, the join is the ground's
       own edge every time, and the surround's own rises read as foothills in
       front of the range instead of as a seam through it.

       **Nothing lights them.** At two hundred units every vertex of every
       range is the same distance from the same sun, so a light would spend a
       per-frame calculation arriving at what the build already knows. The
       rock, the snow, the sun on the western faces and the haze eating the
       feet are all folded into one vertex colour here, and the shader
       (shaders.js → the hills on the horizon) hands it to the frame buffer
       untouched. That is also what keeps them the same colour as the sky they
       stand against: three.js's fog would have painted them out entirely at
       this distance, and its tone map and encode would have moved them off the
       colour the raw sky shader writes.

       The heights are small — a "mountain" here is nine to seventeen units.
       That is not modesty, it is arithmetic: at two hundred units and an eye
       four above the ground, seventeen units is 0.065 radians, and this camera
       is pitched down at a golf ball and has about 0.06 radians of sky above
       the horizon to give. A range built to look like a photograph would top
       out a screen and a half above the frame. */

    var RIDGE_SECT = 384;   // wedges round: 0.016 rad each, so a crest is a
                            // crest rather than a row of facets
    var RIDGE_RINGS = 6;
    var RIDGE_SINK = DW.RIDGE_SINK = 7;     // how far under the surround the skirts start
    /* Inner and outer radius, how much of the theme's peak height this band
       gets, and how much extra air is in front of it. */
    var RIDGE_BANDS = DW.RIDGE_BANDS = [
        { r0: 168, r1: 238, k: 1.00, haze: 0.00 },
        { r0: 230, r1: 292, k: 0.70, haze: 0.38 }
    ];

    /* Ridged fractal noise, on the surround's own hash. Each octave is folded
       about its middle before it is added, which is the whole difference
       between a hill and a mountain: `vnoise` alone gives rounded lumps with
       rounded troughs, and one fold turns every trough into a crest and leaves
       the valleys wide. `rough` is the octave falloff — 0.4 is a moor, 0.6 is
       an alp. */
    function ridgeNoise(x, z, rough) {
        var v = 0, a = 0.5, w = 0, i, n;
        for (i = 0; i < 4; i++) {
            n = surNoise(x, z);
            v += a * (1 - Math.abs(2 * n - 1));
            w += a;
            x = x * 2.07 + 3.1;
            z = z * 2.07 + 7.7;
            a *= rough;
        }
        return v / w;
    }

    function ridgeBand(band, ridge, theme, weather, cx, cz, lake) {
        var peak = ridge.peak * band.k;
        var pos = [], tint = [], idx = [], i, j, t, rr, ang, px, pz, h, over;

        for (i = 0; i <= RIDGE_RINGS; i++) {
            t = i / RIDGE_RINGS;
            rr = band.r0 + (band.r1 - band.r0) * t;
            for (j = 0; j < RIDGE_SECT; j++) {
                ang = j / RIDGE_SECT * Math.PI * 2;
                px = Math.cos(ang) * rr;
                pz = Math.sin(ang) * rr;
                // The crest runs round the middle of the band and both edges
                // come back to the ground, so the range has a front and a back
                // rather than an outline.
                h = peak * ridgeNoise((cx + px) * 0.011, (cz + pz) * 0.011, ridge.rough) *
                    Math.sin(Math.PI * t);
                // Over a lake only the far band shows: a low shore across it.
                if (lake) {
                    over = Math.max(0, Math.min(1, (cx + px - lake.x) / 60));
                    h = h * (1 - 0.8 * over) + (lake.y - (band.haze ? 0.4 : 9) - theme.surroundY) * over;
                }
                pos.push(px, RIDGE_SINK + h, pz);
                tint.push(0, 0, 0);           // filled below, off the normals
            }
        }
        function at(ring, k) { return ring * RIDGE_SECT + (k % RIDGE_SECT); }
        for (i = 0; i < RIDGE_RINGS; i++) {
            for (j = 0; j < RIDGE_SECT; j++) {
                idx.push(at(i, j), at(i, j + 1), at(i + 1, j + 1));
                idx.push(at(i, j), at(i + 1, j + 1), at(i + 1, j));
            }
        }

        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
        geo.setIndex(idx);
        geo.computeVertexNormals();

        /* And now the light and the air, once, here — see the note above on
           why this is not a material's job.

           `air` is how much of the range the weather leaves: a clear day gets
           nearly all of it, a sea fog has no business leaving a mountain range
           crisply drawn above the water it has just swallowed. A theme can
           thin it (`ridge.air`, more than one): a night range has to come out
           darker than the sky behind it, and two thirds of its own colour
           over a fog bluer than that sky never can. */
        var air = Math.max(0, Math.min(1, (1.45 - 0.45 * weather.fog) * (ridge.air || 1))) * (1 - band.haze);
        var fog = DW.airTint(theme, weather), day = DW.sunBalance(theme, weather).day;
        var rock = new THREE.Color(ridge.colour);
        var cap = new THREE.Color(ridge.cap);
        var nrm = geo.attributes.normal.array;
        var col = new THREE.Color();
        var sun = _ridgeSun.copy(R.sunDir).normalize();
        var out = new Float32Array(pos.length);
        for (i = 0; i < pos.length / 3; i++) {
            /* How far up this range's own height it is: nought at the ground
               it stands on, one at the tallest peak the band can have. The
               sink comes back off first — measured from the buried hem, every
               vertex would read as half a mountain further up than it is, and
               the whole range would come out wearing the colour of its own
               summit. */
            var f = Math.max(0, Math.min(1, (pos[i * 3 + 1] - RIDGE_SINK) / Math.max(peak, 1e-3)));
            /* Aerial perspective — but a *linear* ramp off a high floor, and
               that is the one number in here that had to be found by looking.
               The obvious curve is a square off nothing, and it is what the
               sky's own haze uses: air thickens with distance, so the foot of
               a far hill should be nearly the colour of the air. It comes out
               as a pale smear. The reason is that this camera cannot see a
               range from top to bottom — it has about a fifteenth of a radian
               of sky over the horizon, a range fills most of it, and the part
               it fills is the part where a squared fade has already given
               everything away. Off a floor of a third, the whole visible slice
               of a hill carries some rock. */
            // A far hill goes blue before it goes pale: only its foot is the air's own colour.
            var blue = day * Math.min(1, f * 2.2);
            col.setRGB(fog.r * (1 - 0.42 * blue), fog.g * (1 - 0.26 * blue), fog.b * (1 - 0.08 * blue));
            col.lerp(rock, (0.30 + 0.70 * f) * air);
            // Snow, or bare sunlit rock — whatever the theme calls the top of
            // its own hills — and only on the last of the height.
            if (f > 0.78) col.lerp(cap, Math.min(1, (f - 0.78) / 0.20) * 0.45 * air);
            // The slope facing the sun is the lit one. This is the half a
            // painted skyline could never have: it is the *ground's* tilt, so
            // one face of a crest is lit and the other is not.
            var nl = nrm[i * 3] * sun.x + nrm[i * 3 + 1] * sun.y + nrm[i * 3 + 2] * sun.z;
            var lit = 1 + (Math.max(0, nl) * 0.30 - 0.12) * air * weather.sun;
            out[i * 3] = col.r * lit;
            out[i * 3 + 1] = col.g * lit;
            out[i * 3 + 2] = col.b * lit;
            // A shore across the water is blue with distance, not white.
            if (lake && (over = Math.max(0, Math.min(0.85, (cx + pos[i * 3] - lake.x) / 60)))) {
                out[i * 3] += (fog.r * 0.72 - out[i * 3]) * over;
                out[i * 3 + 1] += (fog.g * 0.8 - out[i * 3 + 1]) * over;
                out[i * 3 + 2] += (fog.b * 0.88 - out[i * 3 + 2]) * over;
            }
        }
        geo.setAttribute('tint', new THREE.BufferAttribute(out, 3));
        geo.deleteAttribute('normal');      // baked; nothing reads it again
        return geo;
    }

    var _ridgeSun = new THREE.Vector3();

    /* A mountain range round the hole, for a theme that names one
       (`theme.range`, the alpine course's): scenery only, never solid, and
       well outside the property — it starts past the skirt and runs a
       hundred-odd units out, between the hole and the horizon ridges.

       Drums are what the first attempt was, and the arithmetic of a disc
       cannot be anything else, so this is ground instead: a ring of terrain
       whose height is ridged noise — one minus the folded value noise, three
       octaves, squared — which is what draws sharp crests with gullies
       between them rather than rounded hills. It rises out of the valley
       over its first thirty units, so it stands *behind* the hole rather
       than beside it, and the near ring is kept lower than the far so the
       massif climbs away from the course. It is coloured a pixel at a time
       (rangeShader): snow
       above a ragged snowline where the ground is gentle enough to hold it
       (so the gullies fill and the steep faces stay rock), rock on anything
       steep, and dark forest on the low slopes. */
    /* Four kinds of range come out of the one function (v1.310.0, the
       owner: "more geometry to the maps … some mountains or height"):

         the default — ridged noise, sharp crests and gullies: an alp;
         `soft`      — the same octaves unfolded, so round-shouldered hills
                       with valleys between: a park's downs, a heath's fells;
         `terrace`   — the height snapped to that many benches with a steep
                       riser between, flat-shaded: mesas and buttes;
         `patchy`    — a slow mask that drops most of the ring below the
                       base, so what is left stands apart: islands in a sea.

       `scale` stretches the noise for broader landforms. */
    function rangeHeight(R, x, z, r, r0) {
        var sc = R.scale || 1, f = [1 / (46 * sc), 1 / (21 * sc), 1 / (9 * sc)], w = [0.62, 0.28, 0.1], h = 0, k, n, rid;
        for (k = 0; k < 3; k++) {
            n = surNoise(x * f[k] + 31.7 * k, z * f[k] - 17.3 * k);
            if (R.soft) { h += w[k] * n * n * 1.5; continue; }
            rid = 1 - Math.abs(2 * n - 1);
            h += w[k] * rid * rid;
        }
        // A last, small octave, for a broken crest.
        if (!R.soft && !R.terrace) h += 0.07 * (surNoise(x / 4.3 + 11.9, z / 4.3 - 5.1) - 0.5);
        if (R.terrace) {
            var q = h * R.terrace, fl = Math.floor(q), fr = q - fl;
            // Mostly bench, with a short steep riser at the top of each step.
            h = (fl + Math.max(0, (fr - 0.78) / 0.22)) / R.terrace;
        }
        var t = (r - r0) / (R.rise || 30), env = t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
        var climb = 0.55 + 0.45 * Math.min(1, (r - r0) / (R.depth || 110));
        var out = env * climb * R.peak * (0.18 + 0.95 * h);
        if (R.patchy) {
            var m = surNoise(x / 38 + 7.1, z / 38 - 3.3), lo = R.patchy;
            m = m <= lo ? 0 : m >= lo + 0.22 ? 1 : (m - lo) / 0.22;
            out = out * m * m * (3 - 2 * m) - (1 - m) * 3;
        }
        return out;
    }

    /* What grows or lies where on the mountains, a pixel at a time (v1.525.0).
       It was a colour a triangle, chosen by the height of its middle, so a
       snow line, a beach or the top of the woods ran along the triangles'
       edges as a row of spikes: white ones on Coral Keys, green on Dunmore.
       Now each line is a height with some noise in it, and the faces only
       shape the light. */
    var RANGE_BANDS = 6;
    function rangeUniforms(R, base) {
        function col(c) { c = new THREE.Color(c); return new THREE.Vector3(c.r, c.g, c.b); }
        var bands = [], i, b;
        for (i = 0; i < RANGE_BANDS; i++) {
            b = R.bands && R.bands[Math.min(i, R.bands.length - 1)];
            var v = b ? col(b[1]) : new THREE.Vector3();
            bands.push(new THREE.Vector4(v.x, v.y, v.z, b && i < R.bands.length ? base + R.peak * b[0] : 1e6));
        }
        return {
            rgRock: { value: col(R.rock || '#6f737a') }, rgSnow: { value: col(R.snow || '#f2f6fa') },
            rgWood: { value: col(R.forest || '#2e4a34') }, rgSand: { value: col(R.sand || '#e3d3a0') },
            rgBands: { value: bands },
            rgSun: DW.LEAF_U.sunDir, uCrag: { value: R.soft && !R.moor ? null : G3.textures.planes() }, uCrowns: { value: R.jungle || R.crowns ? G3.textures.crowns() : null }, rgClear: { value: R.clear || 1 },
            rgCarve: { value: R.jungle ? 0.9 : R.soft ? 0.35 : R.patchy ? 0.45 : R.bands ? 0.75 : 0.9 },
            rgDay: { value: DW.R.theme && DW.R.weather ? DW.sunBalance(DW.R.theme, DW.R.weather).day : 0 },
            // The heights: snow, trees, beach; and the peak, or 0 without beds.
            rgLine: { value: new THREE.Vector4(base + R.peak * (R.snowline || 0.5), base + R.peak * (R.treeline || 0.2),
                R.beach ? base + 1.5 + R.beach : -1e6, R.peak * (R.bands ? -1 : 1)) }
        };
    }
    function rangeShader(shader) {
        var u = this.userData.range, k;
        for (k in u) shader.uniforms[k] = u[k];
        shader.vertexShader = this.userData.cover + SH.RANGE_VS_HEAD +
            shader.vertexShader.replace('#include <begin_vertex>', SH.RANGE_VS_BODY);
        shader.fragmentShader = (this.userData.crag ? '#define RG_CRAG\n' : '') + this.userData.cover + SH.RANGE_FS_HEAD +
            shader.fragmentShader.replace('#include <color_fragment>', SH.RANGE_FS_BODY)
                .replace('#include <fog_fragment>', SH.RANGE_FS_FOG);
    }

    function addRange(group, hole, theme, plan) {
        var R = theme.range;
        G3.render.state.rangeAt = null;
        if (!R || !hole.open) return;
        var b = hole.bounds, cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
        var gap = R.gap === undefined ? 8 : R.gap, depth = R.depth || 110;
        var round = (plan ? plan.outer : Math.hypot(b.maxX - cx, b.maxZ - cz) + 30) + gap;
        /* Where the range's foot is on a bearing. A circle round the middle
           of the hole stands seventy units off the side of a long thin one,
           which from the tee is a skyline and not a valley; so the foot
           follows the hole's own outline — the ground's edge on that bearing
           (the skirt's march), past the bank — and the mountains rise just
           beyond the woods on every side (v1.234.0). Smoothed over a few
           bearings, so a dogleg's corner does not make a notch. */
        function footAt(a) {
            if (!plan) return round;
            var f = ((a / (Math.PI * 2)) % 1 + 1) % 1 * SKIRT_SECT, sum = 0, wsum = 0, i, e, w;
            for (i = -3; i <= 3; i++) {
                e = plan.edge[((Math.floor(f) + i) % SKIRT_SECT + SKIRT_SECT) % SKIRT_SECT];
                if (!e) continue;
                w = 4 - Math.abs(i);
                sum += w * e.r; wsum += w;
            }
            return wsum ? sum / wsum + plan.width + gap : round;
        }
        // Crests are the skyline, so a crag gets a finer grid than a round hill.
        var K = R.soft ? 18 : 26, N = R.soft ? 168 : 224, base = theme.surroundY - 1.5, lake = hole.scenery && hole.scenery.lake;
        /* By a lake (a real one, scenery.js) nothing stands in the water, and
           the land behind is a plain with one wooded hill to the north, which
           is Omberg over Vättern. */
        function top(x, z, rr, foot) {
            var h = base + rangeHeight(R, x, z, rr, foot);
            if (!lake) return h;
            var north = Math.max(0, (z - cz) / rr), over = Math.max(0, Math.min(1, (x - lake.x + 24) / 24));
            h = base + (h - base) * (0.4 + 0.9 * north * north * north);
            return h + (lake.y - 5 - h) * over;
        }
        /* Where the mountainside is, for the woods to stand on (addWoods):
           the same function the rings are sampled from, so a fir on the
           lower slopes stands on the slope give or take the facets. Null
           inside the range's foot. */
        G3.render.state.rangeAt = function (x, z) {
            var rr = Math.hypot(x - cx, z - cz), f0 = footAt(Math.atan2(z - cz, x - cx));
            if (rr <= f0 || rr >= f0 + depth) return null;
            return { y: top(x, z, rr, f0), tree: base + R.peak * (R.treeline || 0.2) };
        };
        var rings = [], k, j, rr, a, x, z, feet = [];
        for (j = 0; j < N; j++) feet.push(footAt(j / N * Math.PI * 2));
        for (k = 0; k <= K; k++) {
            var ring = [];
            for (j = 0; j < N; j++) {
                a = j / N * Math.PI * 2;
                rr = feet[j] + depth * Math.pow(k / K, 1.25);
                x = cx + Math.cos(a) * rr; z = cz + Math.sin(a) * rr;
                ring.push([x, top(x, z, rr, feet[j]), z]);
            }
            rings.push(ring);
        }
        var e1 = new THREE.Vector3(), e2 = new THREE.Vector3();
        /* How steep the hill is at each corner of the grid, off its
           neighbours: the ground is coloured by it (rangeShader), and the
           hills are lit by it. Crags kept most of their facets until
           v1.596.0, and stood behind the trees like folded paper; now the
           shader carves gullies in them instead (`rgCarve`). */
        var lit = rings.map(function (ring, k) {
            return ring.map(function (v, j) {
                var u = rings[Math.max(0, k - 1)][j], d = rings[Math.min(K, k + 1)][j];
                var l = ring[(j + N - 1) % N], r = ring[(j + 1) % N];
                e1.set(r[0] - l[0], r[1] - l[1], r[2] - l[2]);
                e2.set(d[0] - u[0], d[1] - u[1], d[2] - u[2]);
                e1.cross(e2).normalize();
                return [e1.x, e1.y, e1.z];
            });
        });
        var pos = [], nor = [], steep = [], round1 = R.soft || R.bands ? 1 : 0.85;
        function tri() {
            var p = arguments[0][0], q = arguments[1][0], w = arguments[2][0], i, v, m;
            e1.set(q[0] - p[0], q[1] - p[1], q[2] - p[2]);
            e2.set(w[0] - p[0], w[1] - p[1], w[2] - p[2]);
            e1.cross(e2).normalize();
            for (i = 0; i < 3; i++) {
                v = arguments[i][0]; m = arguments[i][1];
                e2.set(m[0], m[1], m[2]).multiplyScalar(round1).addScaledVector(e1, 1 - round1).normalize();
                pos.push(v[0] - cx, v[1], v[2] - cz);
                nor.push(e2.x, e2.y, e2.z);
                steep.push(m[1]);
            }
        }
        for (k = 0; k < K; k++) {
            for (j = 0; j < N; j++) {
                var j1 = (j + 1) % N, A = rings[k][j], B = rings[k][j1], C2 = rings[k + 1][j], D = rings[k + 1][j1];
                if (lake && Math.max(A[1], B[1], C2[1], D[1]) < lake.y - 1) continue;
                var a1 = [A, lit[k][j]], b1 = [B, lit[k][j1]], c1 = [C2, lit[k + 1][j]], d1 = [D, lit[k + 1][j1]];
                // Wound so the face looks up (outward and round is down).
                tri(a1, b1, c1);
                tri(b1, d1, c1);
            }
        }
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
        geo.setAttribute('steep', new THREE.Float32BufferAttribute(steep, 1));
        var mat = new THREE.MeshLambertMaterial();
        mat.userData.range = rangeUniforms(R, base);
        mat.userData.crag = !R.soft;
        // What grows on it (themes.js): forest to the treeline, crowns on a soft hill's woods, farmland, or heather and rock.
        mat.userData.cover = (R.bands ? '#define RG_BEDS\n' : '') + ['jungle', 'crowns', 'fields', 'moor'].map(function (k) { return R[k] ? '#define RG_' + k.toUpperCase() + '\n' : ''; }).join('');
        mat.extensions = { derivatives: true };
        mat.onBeforeCompile = rangeShader;
        mat.customProgramCacheKey = function () { return 'range' + (R.soft ? '' : ':crag') + mat.userData.cover; };
        var mesh = new THREE.Mesh(geo, mat);
        mesh.position.set(cx, 0, cz);
        group.add(mesh);
    }
})(window.G3);
