/* Baked shade and wear: the lip and bowl of a bunker, the shade at the foot
   of a rail or a building, and where the carpet is worn. */
(function (G3) {
    'use strict';

    var P = G3.physics;
    var DW = G3.draw;
    var R = DW.R;

    // Used by the other drawing files.
    DW.addBunkerShade = addBunkerShade;
    DW.addDecorContactShade = addDecorContactShade;
    DW.turfTop = turfTop;
    DW.addRailShade = addRailShade;
    DW.addMoverShade = addMoverShade;
    DW.addWear = addWear;

    /* ── bunker lip, undercut edge, bowl AO & overhanging grass fringe ─────

       Two batched meshes for the whole hole:
       1. `bunker-shade`: hugs the sand perimeter tightly (no inset gap, no
          floating lift) with a crisp dark-brown cut-turf soil/root bevel right
          at the grass edge dropping into a soft, neutral ambient-occlusion
          shadow gradient across the concave sand rim.
       2. `bunker-fringe`: two staggered ribbons of lit alpha-to-coverage grass
          blades (`R.surf.fins.rough`, zero extra shaders) rooted along the
          turf edge and leaning naturally inward over the sand — shorter and
          neater on manicured fairway/green sides, lusher and more overhanging
          on rough banks.

       Visual only: the ball still rolls on `padHeight` and `finShader` parts
       blades around the ball (`turfNest`) and sightline (`turfSight`). */
    function addBunkerShade(group, hole, theme) {
        if (!hole.open || hole.portal || !hole.tee) return;
        var bunkers = hole.pads.filter(function (p) { return p.kind === 'sand' && p.r && p.inlay; });
        if (!bunkers.length) return;
        var SZ = G3.sizes(hole).sand, real = G3.realHole(hole);
        var wet = R.weather ? (R.weather.wet || 0) : 0;
        var sunPos = theme.sunPos || [-12, 16, 10];
        var sunLen = Math.hypot(sunPos[0], sunPos[2]) || 1;
        var sunX = sunPos[0] / sunLen, sunZ = sunPos[2] / sunLen;
        // Scale unlit lip/shadow brightness with theme ambient+sun and wetness
        // so dusk/night/rainy courses never show glowing edges.
        var sunCol = new THREE.Color(theme.sun || 0xffffff);
        var ambCol = new THREE.Color(theme.ambient || 0xb0c0d0);
        var litScale = Math.max(0.32, Math.min(1.12,
            (0.2126 * sunCol.r + 0.7152 * sunCol.g + 0.0722 * sunCol.b) * 0.62 +
            (0.2126 * ambCol.r + 0.7152 * ambCol.g + 0.0722 * ambCol.b) * (theme.ambientI || 0.5) * 0.75
        )) * (1 - wet * 0.22);

        // Fairway blend sampler so bunker fringes match manicured fairway vs rough.
        var traced = !!(R.surf && R.surf.traced && DW.fwyEdge && DW.fwyEdge.tex && R.fwyBox && R.fwyBox.value.z > 0);
        var fwyImg = traced ? DW.fwyEdge.tex.image : null;
        var fwyBox = traced ? R.fwyBox.value : null;
        function fwyAt(wx, wz) {
            if (fwyImg) {
                var ix = Math.floor((wx - fwyBox.x) * fwyBox.z * fwyImg.width);
                var iz = Math.floor((wz - fwyBox.y) * fwyBox.w * fwyImg.height);
                if (ix >= 0 && ix < fwyImg.width && iz >= 0 && iz < fwyImg.height) {
                    return fwyImg.data[4 * (iz * fwyImg.width + ix)] / 255;
                }
            }
            var s = P.surfaceTop(hole, wx, wz);
            return s && s.pad && (s.pad.kind === 'fairway' || s.pad.kind === 'green') ? 0.85 : 0;
        }

        var pos = [], col = [], idx = [], base = 0;
        var BAND = 4; // 5 rings: tucked dark soil cut-edge → undercut foot → 3 soft AO rings

        var useFringe = !!(R.surf && R.surf.fins && R.surf.fins.rough && R.surf.shells && R.surf.shells.rough);
        var fPos = [], fNor = [], fUv = [], fCol = [], fIdx = [], fBase = 0;
        var roughS = useFringe ? R.surf.shells.rough : null;
        var fwyS = useFringe ? (R.surf.shells.fairway || roughS) : null;
        var hRough = DW.SHELL_HEIGHT.rough || SZ.fringe;
        var fringeTile = SZ.tile, lodShade = [], lodFringe = [];

        bunkers.forEach(function (b, bIdx) {
            var bx = b.x + b.w / 2, bz = b.z + b.d / 2;
            var seg = Math.min(96, Math.max(56, Math.round(2 * Math.PI * b.r / SZ.seg)));
            var seed = (bx * 1.37 + bz * 2.13 + bIdx * 3.7);
            var pitK = b.pit && b.pit.depth
                ? Math.max(0.85, Math.min(1.5, b.pit.depth / SZ.pit))
                : 0.9;
            var sandLift = DW.discLift(b) + SZ.lift;
            var probe = SZ.probe;
            var cutW = Math.min(b.r * 0.13, SZ.cut);
            var lipHBase = SZ.lip;
            var aoBase = Math.min(b.r * 0.44, SZ.ao * (0.85 + 0.15 * pitK));

            var rimData = [];
            var i, k, a, cs, sn, rr, hOut, hIn, rise, sunBlock, shadeK, wob, lipH, aoW, fwyW;
            for (i = 0; i < seg; i++) {
                a = i / seg * Math.PI * 2;
                cs = Math.cos(a); sn = Math.sin(a);
                rr = P.padRadius(b, a);
                hOut = P.padHeight(b, bx + cs * (rr + probe), bz + sn * (rr + probe));
                hIn = P.padHeight(b, bx + cs * Math.max(0.05, rr - probe), bz + sn * Math.max(0.05, rr - probe));
                rise = Math.max(0, (hOut - hIn) / (2 * probe));
                // Rim on the sun-ward side casts a slightly stronger lip shadow into the sand.
                sunBlock = 0.5 + 0.5 * (cs * sunX + sn * sunZ);
                shadeK = Math.min(1.35, 0.35 + 0.55 * sunBlock + Math.min(0.45, rise * 1.4));
                wob = 0.85 + 0.15 * Math.sin(a * 5 + seed) + 0.10 * Math.sin(a * 11 - seed * 1.7);
                lipH = lipHBase * (0.8 + 0.4 * Math.min(1, rise * 2.0 + (pitK - 0.85) * 0.5)) * wob;
                aoW = aoBase * (0.65 + 0.55 * shadeK);
                fwyW = useFringe ? fwyAt(bx + cs * (rr + probe * 0.7), bz + sn * (rr + probe * 0.7)) : 0;
                /* A real bunker is cut into the turf, which stands a hand's
                   breadth proud of the sand and is rolled over at the edge.
                   Flush, it was a pale sticker on the lawn. Higher where the
                   ground climbs out of the sand, lower on a mown side. */
                var roll = real ? SZ.roll * Math.min(1.5, 0.8 + rise * 1.6) * (1 - 0.35 * fwyW) * (0.7 + 0.35 * wob) : 0;
                rimData.push({ roll: roll, a: a, cs: cs, sn: sn, rr: rr, lipH: lipH, shadeK: shadeK, wob: wob, fwyW: fwyW });

                // 5 rings tucked strictly inside the grass edge:
                // crisp dark earthy turf-cut edge → tight shadow crease → smooth sand AO
                for (k = 0; k <= BAND; k++) {
                    var r2, y2, cr, cg, cb, al;
                    if (k === 0) {
                        // Tucked right under the overhanging grass rim — never a mud berm outside
                        r2 = real ? rr - 0.0085 : rr + SZ.rim;
                        y2 = P.padHeight(b, bx + cs * r2, bz + sn * r2) + sandLift + (real ? 0 : lipH) + roll * 0.6;
                        cr = 0.22; cg = 0.17; cb = 0.12; al = 0.92;
                    } else if (k === 1) {
                        // Foot of the undercut lip on the sand — crisp earthy shadow line
                        r2 = Math.max(0.04, rr - cutW * (0.85 + 0.3 * wob));
                        y2 = P.padHeight(b, bx + cs * r2, bz + sn * r2) + sandLift;
                        cr = 0.29; cg = 0.25; cb = 0.20;
                        al = Math.min(0.78, 0.48 + 0.24 * shadeK);
                    } else {
                        // Soft cool-neutral ambient-occlusion falloff across the sand bowl
                        var t = (k - 1) / (BAND - 1); // 0.333, 0.667, 1.0
                        r2 = Math.max(0.04, rr - cutW - aoW * t);
                        y2 = P.padHeight(b, bx + cs * r2, bz + sn * r2) + sandLift;
                        var fall = Math.pow(1 - t, 2.2);
                        cr = 0.48; cg = 0.47; cb = 0.45;
                        al = Math.min(0.44, (0.22 + 0.18 * shadeK) * fall);
                    }
                    pos.push(bx + cs * r2, y2, bz + sn * r2);
                    col.push(cr, cg, cb, al);
                }
            }
            // `step` 2 is the bunker from afar: every other point round the rim.
            function shadeRing(out, step) {
                for (var i = 0; i < seg; i += step) for (var j = Math.min(seg, i + step) % seg, k = 0; k < BAND; k++) {
                    var a0 = base + i * (BAND + 1) + k, b0 = base + j * (BAND + 1) + k;
                    out.push(a0, a0 + 1, b0 + 1, a0, b0 + 1, b0);
                }
                return out;
            }
            var ball = { x: bx, y: P.padHeight(b, bx, bz), z: bz, r: b.r * 1.3 };
            lodShade.push(Object.assign({ near: shadeRing([], 1), far: shadeRing([], 2) }, ball));
            idx.push.apply(idx, lodShade[lodShade.length - 1].near);
            base += seg * (BAND + 1);

            // Overhanging 3D grass blade fringe along the bunker rim (2 staggered ribbons).
            // Roots stay tightly grounded inside the adjacent turf (zero floating gap)
            // and tips drape gently inward & flush over the sand lip (y1 <= y0), wound
            // sky-facing (+Y FrontFace) with v mapped 0.18..1.0 for pure feathery blades.
            if (useFringe) {
                var fNear = [], fFar = [];
                var ribbons = [
                    // Primary feathery grass overhang draping organically onto the white sand
                    { rOff: real ? 0.008 : 0.024, leanIn: real ? 0.048 : 0.150, y0Lift: real ? 0.004 : 0.005, y1Lift: real ? 0.002 : 0.002, v0: 0.20, fwyTrim: 0.56, uShift: 0.0 },
                    // Secondary staggered blade layer for fuller clumpy texture on rough banks
                    { rOff: real ? 0.013 : 0.038, leanIn: real ? 0.028 : 0.090, y0Lift: real ? 0.007 : 0.008, y1Lift: real ? 0.004 : 0.004, v0: real ? 0.28 : 0.04, fwyTrim: 0.62, uShift: 0.43 }
                ];
                // Blades up the outside of the roll and over it, so the bank is grass from this side too.
                if (real) [0.066, 0.045, 0.026, 0.012].forEach(function (o, n) {
                    ribbons.push({ rOff: o, tipOff: o - 0.034, y0Lift: 0, y0Roll: [0, 0.2, 0.7, 0.97][n], y1Lift: 0.016, y1Roll: 1.05, v0: 0.10, fwyTrim: 0.4, uShift: 0.21 + n * 0.29 });
                });
                ribbons.forEach(function (rb, n) {
                    var run = 0, px0 = 0, pz0 = 0;
                    for (i = 0; i <= seg; i++) {
                        var d = rimData[i % seg];
                        var r0 = d.rr + rb.rOff;
                        var x0 = bx + d.cs * r0, z0 = bz + d.sn * r0;
                        if (i > 0) run += Math.hypot(x0 - px0, z0 - pz0);
                        px0 = x0; pz0 = z0;
                        var fw = d.fwyW;
                        // Organic clumping so tufts overhang unevenly and reveal the crisp
                        // dark soil cut-edge between blades.
                        var clump = 0.62 + 0.34 * Math.sin(d.a * 9 + seed + rb.uShift * 12) +
                            0.24 * Math.sin(d.a * 19 - seed * 0.8);
                        clump = Math.max(0.32, Math.min(1.28, clump));
                        var overhang = Math.min(b.r * 0.16, rb.leanIn * (1 - rb.fwyTrim * fw) * clump);
                        var r1 = Math.max(0.05, rb.tipOff === undefined ? d.rr - overhang : d.rr + rb.tipOff);
                        var x1 = bx + d.cs * r1, z1 = bz + d.sn * r1;
                        var yGround0 = P.padHeight(b, x0, z0) + sandLift;
                        var yGround1 = P.padHeight(b, x1, z1) + sandLift;
                        // Tightly grounded to terrain so the fringe never floats above the turf
                        // and always slopes gently skyward & inward (y1 <= y0).
                        var y0 = yGround0 + rb.y0Lift + d.roll * (rb.y0Roll === undefined ? 0.95 : rb.y0Roll);
                        var y1 = Math.min(y0 - SZ.sink, yGround1 + d.lipH + rb.y1Lift + d.roll * 0.3);
                        if (rb.tipOff !== undefined) y1 = yGround1 + d.roll * rb.y1Roll + rb.y1Lift * clump;
                        var u = run / fringeTile + rb.uShift;

                        // Smooth sky-facing normal so blades match surrounding sunlit turf
                        var nl = Math.hypot(-d.cs * 0.12, 0.99, -d.sn * 0.12);
                        var nx = -d.cs * 0.12 / nl, ny = 0.99 / nl, nz = -d.sn * 0.12 / nl;

                        // Match surrounding turf mean-to-tip sunlit palette cleanly
                        var rr0 = (roughS.mean.r + (fwyS.mean.r - roughS.mean.r) * fw) * 0.86;
                        var rg0 = (roughS.mean.g + (fwyS.mean.g - roughS.mean.g) * fw) * 0.86;
                        var rb0 = (roughS.mean.b + (fwyS.mean.b - roughS.mean.b) * fw) * 0.86;
                        var tr0 = (roughS.tip.r + (fwyS.tip.r - roughS.tip.r) * fw) * (real ? 1.12 : 0.95);
                        var tg0 = (roughS.tip.g + (fwyS.tip.g - roughS.tip.g) * fw) * (real ? 1.03 : 0.95);
                        var tb0 = (roughS.tip.b + (fwyS.tip.b - roughS.tip.b) * fw) * 0.95;

                        fPos.push(x0, y0, z0, x1, y1, z1);
                        fNor.push(nx, ny, nz, nx, ny, nz);
                        fUv.push(u, rb.v0, u, 1);
                        fCol.push(rr0, rg0, rb0, tr0, tg0, tb0);
                    }
                    // Front face upward (+Y) & inward along clockwise XZ perimeter
                    for (i = 0; i < seg; i++) {
                        var v0 = fBase + i * 2;
                        fNear.push(v0, v0 + 3, v0 + 2, v0, v0 + 1, v0 + 3);
                    }
                    // From afar the overhang alone: the blades on the roll are under a pixel.
                    if (n < (real ? 1 : 2)) for (i = 0; i < seg; i += 2) {
                        var f0 = fBase + i * 2, f1 = fBase + Math.min(seg, i + 2) * 2;
                        fFar.push(f0, f1 + 1, f1, f0, f0 + 1, f1 + 1);
                    }
                    fBase += (seg + 1) * 2;
                });
                /* A real course's sand lies flush and the turf beside it is
                   drawn in coarser cells, which can stand a hair over the rim.
                   From a ball low in a bunker the camera looked in between the
                   two and out at the country, in pale slivers (Vreta 7). So a
                   strip of solid turf, off the blades' roots, runs from the rim
                   out under the ground. */
                if (real) {
                    // From under the ground outside, up over the roll and in to the rim.
                    var ROLL = [[0.09, -0.02, 0, 0.7], [0.055, -0.002, 0, 0.72], [0.03, 0.001, 0.6, 0.78], [0.012, 0.0015, 0.97, 0.9], [0.001, 0.0015, 0.9, 0.8], [-0.01, 0.001, 0.62, 0.58]], RN = ROLL.length;
                    for (i = 0; i <= seg; i++) {
                        var e = rimData[i % seg];
                        ROLL.forEach(function (q, k) {
                            var er = e.rr + q[0], ex = bx + e.cs * er, ez = bz + e.sn * er;
                            // The light sees the roll: it leans out on the far side of its top and in on this one.
                            var lean = k === 2 || k === 1 ? 0.2 : k >= 4 ? -0.45 : 0, speck = 0.93 + 0.14 * Math.abs(Math.sin(i * 12.9898 + k * 78.233) * 43758.5453 % 1);
                            var tone = q[3] * speck * 1.08;
                            fPos.push(ex, P.padHeight(b, ex, ez) + sandLift + q[1] + q[2] * e.roll, ez);
                            fNor.push(e.cs * lean, 1, e.sn * lean);
                            fUv.push(0.35, 0.02);
                            fCol.push((roughS.mean.r + (fwyS.mean.r - roughS.mean.r) * e.fwyW) * tone * 1.12,
                                (roughS.mean.g + (fwyS.mean.g - roughS.mean.g) * e.fwyW) * tone,
                                (roughS.mean.b + (fwyS.mean.b - roughS.mean.b) * e.fwyW) * tone);
                        });
                    }
                    [fNear, fFar].forEach(function (out, far) {
                        for (var i = 0, step = far + 1; i < seg; i += step) for (var k = 0; k < RN - 1; k++) {
                            var u0 = fBase + i * RN + k, u1 = fBase + Math.min(seg, i + step) * RN + k;
                            out.push(u0, u1 + 1, u1, u0, u0 + 1, u1 + 1);
                        }
                    });
                    fBase += (seg + 1) * RN;
                }
                lodFringe.push(Object.assign({ near: fNear, far: fFar }, ball));
                fIdx.push.apply(fIdx, fNear);
            }
        });

        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(col.map(function (v) { return Math.round(v * 255); })), 4, true));
        geo.setIndex(idx);
        bunkerLod(geo, lodShade);
        var tintCol = new THREE.Color(litScale, litScale, litScale);
        var mat = new THREE.ShaderMaterial({
            uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { tint: { value: tintCol } }]),
            vertexShader: [
                'attribute vec4 color;',
                'varying vec4 vCol;',
                '#include <fog_pars_vertex>',
                'void main() {',
                '  vCol = color;',
                '  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);',
                '  gl_Position = projectionMatrix * mvPosition;',
                '  #include <fog_vertex>',
                '}'
            ].join('\n'),
            fragmentShader: [
                'uniform vec3 tint;',
                'varying vec4 vCol;',
                '#include <fog_pars_fragment>',
                'void main() {',
                // Clamped both ways: on a rim seen edge on, a multisampled pixel reads
                // the colour from outside its triangle, and an alpha below nought
                // lit it white, blue or black (a string of sparks along the sand).
                '  gl_FragColor = vec4(clamp(tint * vCol.rgb, 0.0, 1.0), clamp(vCol.a, 0.0, 1.0));',
                '  #include <fog_fragment>',
                '}'
            ].join('\n'),
            fog: true,
            transparent: true, depthWrite: false,
            polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
            side: THREE.DoubleSide
        });
        var mesh = new THREE.Mesh(geo, mat);
        mesh.name = 'bunker-shade';
        mesh.renderOrder = 1;
        group.add(mesh);

        if (useFringe && fIdx.length) {
            var fGeo = new THREE.BufferGeometry();
            fGeo.setAttribute('position', new THREE.Float32BufferAttribute(fPos, 3));
            fGeo.setAttribute('normal', new THREE.BufferAttribute(DW.smallNormals(fNor), 4, true));
            fGeo.setAttribute('uv', new THREE.Float32BufferAttribute(fUv, 2));
            fGeo.setAttribute('color', new THREE.Float32BufferAttribute(fCol, 3));
            fGeo.setIndex(fIdx);
            bunkerLod(fGeo, lodFringe);
            var fMesh = new THREE.Mesh(fGeo, real ? DW.rimGrass() : R.surf.fins.rough);
            fMesh.name = 'bunker-fringe';
            fMesh.receiveShadow = true;
            fMesh.visible = DW.shellCountFor() > 0;
            group.add(fMesh);
            R.shells.push({ mesh: fMesh, x: 0, z: 0, layer: 0, k: 0, phase: 0 });
        }
    }

    /* Båstad 7 has sixty bunkers in one mesh, most of them behind the camera
       or far off, and their edges were 240,000 triangles. The mesh stays one
       draw, and its index is packed anew as the camera moves: the bunkers in
       view, the far ones with every other point and no blades on the roll. */
    var BUNKER_FAR = 20;
    function bunkerLod(geo, parts) {
        parts.forEach(function (p) { p.near = new Uint32Array(p.near); p.far = new Uint32Array(p.far); });
        geo.index.setUsage(THREE.DynamicDrawUsage);
        (R.bunkerLod || (R.bunkerLod = [])).push({ geo: geo, parts: parts, was: '' });
    }
    function packBunkers(cam, over, hasFrust, shot, pad) {
        (R.bunkerLod || []).forEach(function (L) {
            var key = '', pick = L.parts.map(function (p) {
                var c = cam.position, d = Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z) - p.r, out = p.near;
                if (hasFrust && !over) {
                    _ball.center.set(p.x, p.y, p.z); _ball.radius = p.r + 5;
                    if (!DW._cullFrust.intersectsSphere(_ball)) out = null;
                }
                if (out && d > BUNKER_FAR && !(shot && DW.shotNear(shot, p.x, p.z, (pad || 0) + p.r))) out = p.far;
                key += !out ? 0 : out === p.far ? 1 : 2;
                return out;
            });
            if (key === L.was) return;
            L.was = key;
            var index = L.geo.index, at = 0;
            pick.forEach(function (a) { if (a) { index.array.set(a, at); at += a.length; } });
            index.updateRange.offset = 0; index.updateRange.count = at;
            if (at) index.needsUpdate = true;
            L.geo.setDrawRange(0, at);
        });
    }
    var _ball = new THREE.Sphere();
    DW.packBunkers = packBunkers;

    /* Soft baked ground-contact shadow pools under long-game buildings,
       footbridge abutments, and heavy decor (1 draw call for the whole hole).
       Grounds props visually into the turf on both sunny and overcast days. */
    function addDecorContactShade(group, hole) {
        if (!hole.open || hole.portal || R.fold.on || !hole.decor || !hole.decor.length) return;
        var pos = [], alpha = [], idx = [], base = 0;
        function addPool(cx, cz, rx, rz, yaw, strength) {
            var s0 = P.surfaceTop(hole, cx, cz);
            if (!s0) return;
            var w0 = P.waterAt ? P.waterAt(hole, cx, cz) : null;
            if (w0 && w0.y > s0.y - 0.02) return;
            var cs = Math.cos(yaw || 0), sn = Math.sin(yaw || 0);
            var seg = 12, i, a, lx, lz, wx, wz, su, y;
            pos.push(cx, s0.y + turfTop(s0.pad) + 0.014, cz);
            alpha.push(strength);
            for (i = 0; i < seg; i++) {
                a = i / seg * Math.PI * 2;
                lx = Math.cos(a) * rx; lz = Math.sin(a) * rz;
                wx = cx + lx * cs + lz * sn;
                wz = cz - lx * sn + lz * cs;
                su = P.surfaceTop(hole, wx, wz);
                y = su ? su.y + turfTop(su.pad) + 0.014 : s0.y + turfTop(s0.pad) + 0.014;
                pos.push(wx, y, wz);
                alpha.push(0);
            }
            for (i = 0; i < seg; i++) idx.push(base, base + 1 + ((i + 1) % seg), base + 1 + i);
            base += seg + 1;
        }
        for (var i = 0; i < hole.decor.length; i++) {
            var d = hole.decor[i];
            if (!d || typeof d.x !== 'number' || typeof d.z !== 'number') continue;
            var sc = d.scale || 1, yw = d.yaw || 0;
            if (d.kind === 'farmhouse') {
                var fv = d.variant || 0;
                var hw = (fv === 2 ? 5.6 : fv === 1 ? 6.0 : fv === 4 ? 1.9 : 4.2) * sc;
                var hd = (fv === 2 ? 4.4 : fv === 1 ? 3.4 : fv === 4 ? 1.8 : 3.2) * sc;
                addPool(d.x, d.z, hw, hd, yw, 0.44);
            } else if (d.kind === 'manor') {
                addPool(d.x, d.z, 6.8 * sc, 4.0 * sc, yw, 0.44);
            } else if (d.kind === 'footbridge') {
                // Ground the two bank abutments without darkening the stream water.
                var cs = Math.cos(yw), sn = Math.sin(yw);
                addPool(d.x + 1.25 * cs, d.z - 1.25 * sn, 0.75 * sc, 0.85 * sc, yw, 0.36);
                addPool(d.x - 1.25 * cs, d.z + 1.25 * sn, 0.75 * sc, 0.85 * sc, yw, 0.36);
            } else if (d.kind === 'bale' || d.kind === 'sleeper') {
                addPool(d.x, d.z, 0.9 * sc, 0.75 * sc, yw, 0.34);
            } else if (d.kind === 'chalet' || d.kind === 'pagoda' || d.kind === 'shrine') {
                addPool(d.x, d.z, 2.8 * sc, 2.5 * sc, yw, 0.40);
            }
        }
        if (!idx.length) return;
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('aShade', new THREE.Float32BufferAttribute(alpha, 1));
        geo.setIndex(idx);
        geo.computeBoundingSphere();
        var mat = new THREE.ShaderMaterial({
            uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { tint: { value: new THREE.Color(0x0a110b) } }]),
            vertexShader: [
                'attribute float aShade;',
                'varying float vShade;',
                '#include <fog_pars_vertex>',
                'void main() {',
                '  vShade = aShade;',
                '  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);',
                '  gl_Position = projectionMatrix * mvPosition;',
                '  #include <fog_vertex>',
                '}'
            ].join('\n'),
            fragmentShader: [
                'uniform vec3 tint;',
                'varying float vShade;',
                '#include <fog_pars_fragment>',
                'void main() {',
                '  gl_FragColor = vec4(tint, vShade);',
                '  #include <fog_fragment>',
                '}'
            ].join('\n'),
            fog: true, transparent: true, depthWrite: false,
            polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
        });
        var mesh = new THREE.Mesh(geo, mat);
        mesh.name = 'contact-shade';
        mesh.renderOrder = 1;
        group.add(mesh);
    }

    /* Where the visible surface is on a pad: its top, or the tips of its
       grass where the pad is drawn with blades (addShells). Every overlay
       laid on the ground (the rail and mover shade, the wear) sits there — a
       darkening laid on the slab under 0.115 of green blades is hidden by
       them, and a darkening over the tips reads as the same thing from
       above. */
    function turfTop(pad) {
        return pad && DW.SHELL_HEIGHT[pad.kind] ? DW.SHELL_HEIGHT[pad.kind] : 0;
    }

    /* ── the shade at the foot of a rail (v1.321.0) ──────────────────────

       A rail stood on the felt with nothing where the two meet: lit from
       above, the green ran up to the paint at full brightness and every
       rail and block looked pasted on rather than stood there. In a real
       course the foot of a wall is where the light cannot get — ambient
       occlusion, which the lights here do not do — so it is drawn: the
       footprint of every wall that stands still (and every curved rail) is
       painted into one canvas, blurred by the canvas's own shadow, and laid
       on the ground as a darkening, a soft half-unit band that is darkest
       in the corner.

       Two things make it one coat rather than a pile of them. The picture
       is one texture over the whole hole, so where two rails meet the shade
       is the union of them and not twice as dark. And the mesh it is laid
       on is one grid of cells round the walls, each cell drawn once, seated
       on the ground a corner at a time (physics.surfaceUnder) — so it lies
       on a raised table, a slope or a bridge as the felt does — and a cell
       is dropped where its corners are not on one piece of ground (a step,
       an edge over the water) or where it would cover the cup. A corner
       only takes shade from a wall whose side its own ground meets, so a
       rail on a table does not darken the floor below it.

       Mini golf only: a long hole has no rails, and its ground is not
       felt. Moving walls are not in the picture — their shade has to move
       with them, which is addMoverShade's. */
    function addRailShade(group, hole) {
        if (hole.open || hole.portal || !hole.walls || !hole.walls.length || !document.createElement) return;
        var REACH = 0.55, STEP = 0.25, PX = 0.05, i, k;
        var boxes = [], arcs = [];
        for (i = 0; i < hole.walls.length; i++) {
            var w = hole.walls[i];
            if (w.bend) { if (arcs.indexOf(w.bend) < 0) arcs.push(w.bend); continue; }
            if (w.move || w.spin || w.swing || w.sails || w.orbit || w.launch || w.tri || w.ghost) continue;
            if (w.kind === 'unseen' || w.kind === 'slingback' || w.kind === 'train' || w.kind === 'load' || w.kind === 'pendulum') continue;
            if (!(w.h > 0.12)) continue;
            var B = P.wallBox(w, 0);
            // A trunk or a stone (v1.325.0) is shaded as the disc it is played as.
            var prop = w.kind === 'tree' || w.kind === 'rock' || w.kind === 'meteor';
            if (prop) B.hw = B.hd = Math.max(B.hw, B.hd);
            boxes.push({ cx: B.cx, cz: B.cz, hw: B.hw, hd: B.hd, yaw: B.yaw, base: B.base, top: B.top, post: prop || P.isPost(w) });
        }
        if (!boxes.length && !arcs.length) return;
        // Where each wall stands, as a list of rough discs for the height test.
        var feet = boxes.map(function (b) {
            return { x: b.cx, z: b.cz, r: Math.sqrt(b.hw * b.hw + b.hd * b.hd) + REACH, base: b.base, top: b.top };
        });
        var minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
        feet.forEach(function (f) {
            minX = Math.min(minX, f.x - f.r); maxX = Math.max(maxX, f.x + f.r);
            minZ = Math.min(minZ, f.z - f.r); maxZ = Math.max(maxZ, f.z + f.r);
        });
        arcs.forEach(function (a) {
            var r = a.R + a.t / 2 + REACH;
            minX = Math.min(minX, a.cx - r); maxX = Math.max(maxX, a.cx + r);
            minZ = Math.min(minZ, a.cz - r); maxZ = Math.max(maxZ, a.cz + r);
        });
        var spanX = maxX - minX, spanZ = maxZ - minZ;
        if (!(spanX > 0 && spanZ > 0) || spanX * spanZ > 40000) return;
        var px = Math.max(PX, Math.max(spanX, spanZ) / 1024);
        var cw = Math.ceil(spanX / px), ch = Math.ceil(spanZ / px);
        var cv = document.createElement('canvas');
        cv.width = cw; cv.height = ch;
        var ctx = G3.paper(cv);
        if (!ctx) return;
        // Drawn far off the canvas and thrown back on as its shadow, so all
        // that lands is the blur — one fill, so overlaps are a union.
        var OFF = cw + 64;
        ctx.shadowColor = 'rgba(0,0,0,1)';
        ctx.shadowBlur = REACH / px * 0.9;
        ctx.shadowOffsetX = OFF;
        ctx.fillStyle = '#000';
        ctx.strokeStyle = '#000';
        ctx.beginPath();
        boxes.forEach(function (b) {
            var u = (b.cx - minX) / px - OFF, v = (b.cz - minZ) / px;
            if (b.post) {
                ctx.moveTo(u + b.hw / px, v);
                ctx.arc(u, v, b.hw / px, 0, Math.PI * 2);
                return;
            }
            // The box's own axes on the canvas: x is (cos, -sin) of its yaw.
            var c = Math.cos(b.yaw), s = Math.sin(b.yaw), hx = b.hw / px, hz = b.hd / px;
            var pts = [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]];
            for (k = 0; k < 4; k++) {
                var lx = pts[k][0], lz = pts[k][1];
                var X = u + lx * c + lz * s, Y = v - lx * s + lz * c;
                if (k) ctx.lineTo(X, Y); else ctx.moveTo(X, Y);
            }
            ctx.closePath();
        });
        ctx.fill();
        arcs.forEach(function (a) {
            ctx.beginPath();
            ctx.lineWidth = a.t / px;
            ctx.lineCap = 'round';
            var lo = Math.min(a.a0, a.a1), hi = Math.max(a.a0, a.a1);
            ctx.arc((a.cx - minX) / px - OFF, (a.cz - minZ) / px, a.R / px, lo, hi, false);
            ctx.stroke();
        });
        var img;
        try { img = ctx.getImageData(0, 0, cw, ch).data; } catch (e) { return; }
        function shadeAt(x, z) {
            var u = Math.round((x - minX) / px), v = Math.round((z - minZ) / px);
            if (u < 0 || v < 0 || u >= cw || v >= ch) return 0;
            return img[(v * cw + u) * 4 + 3] / 255;
        }
        // The height test: is there a wall standing on this bit of ground?
        // A rail is usually sunk into the felt (its base below the floor), so
        // it counts if the ground's height is anywhere up its side.
        function stands(base, top, y) { return y > base - 0.15 && y < top - 0.05; }
        function footing(x, z, y) {
            var j, f, d;
            for (j = 0; j < feet.length; j++) {
                f = feet[j];
                d = (x - f.x) * (x - f.x) + (z - f.z) * (z - f.z);
                if (d < f.r * f.r && stands(f.base, f.top, y)) return true;
            }
            for (j = 0; j < arcs.length; j++) {
                f = arcs[j];
                d = Math.sqrt((x - f.cx) * (x - f.cx) + (z - f.cz) * (z - f.cz));
                if (Math.abs(d - f.R) < f.t / 2 + REACH && stands(f.base || 0, (f.base || 0) + f.h, y)) return true;
            }
            return false;
        }
        var nx = Math.ceil(spanX / STEP) + 1, nz = Math.ceil(spanZ / STEP) + 1;
        var ys = new Float32Array(nx * nz), lift = new Float32Array(nx * nz), ok = new Uint8Array(nx * nz), lit = new Uint8Array(nx * nz);
        var cupX = hole.cup ? hole.cup.x : 1e9, cupZ = hole.cup ? hole.cup.z : 1e9;
        var cupR = G3.holeR(hole) + 0.3, ix, iz;
        for (iz = 0; iz < nz; iz++) {
            for (ix = 0; ix < nx; ix++) {
                var x = minX + ix * STEP, z = minZ + iz * STEP, n = iz * nx + ix;
                if (shadeAt(x, z) < 0.01 && shadeAt(x + STEP / 2, z + STEP / 2) < 0.01 &&
                    shadeAt(x - STEP / 2, z - STEP / 2) < 0.01) continue;
                var su = P.surfaceUnder(hole, x, z, 1e4);
                if (!su || su.pad.ghost) continue;
                ys[n] = su.y;
                lift[n] = turfTop(su.pad);
                ok[n] = 1;
                lit[n] = footing(x, z, su.y) ? 1 : 0;
                if ((x - cupX) * (x - cupX) + (z - cupZ) * (z - cupZ) < cupR * cupR) ok[n] = 2;
            }
        }
        var pos = [], uv = [], kk = [], idx = [], map = new Int32Array(nx * nz).fill(-1);
        function vert(n) {
            if (map[n] >= 0) return map[n];
            var x = minX + (n % nx) * STEP, z = minZ + Math.floor(n / nx) * STEP;
            map[n] = pos.length / 3;
            pos.push(x, ys[n] + lift[n] + 0.02, z);
            uv.push((x - minX) / (cw * px), 1 - (z - minZ) / (ch * px));
            kk.push(lit[n]);
            return map[n];
        }
        for (iz = 0; iz < nz - 1; iz++) {
            for (ix = 0; ix < nx - 1; ix++) {
                var a = iz * nx + ix, b2 = a + 1, c2 = a + nx, d2 = c2 + 1;
                if (ok[a] !== 1 || ok[b2] !== 1 || ok[c2] !== 1 || ok[d2] !== 1) continue;
                if (!(lit[a] || lit[b2] || lit[c2] || lit[d2])) continue;
                var y0 = Math.min(ys[a], ys[b2], ys[c2], ys[d2]), y1 = Math.max(ys[a], ys[b2], ys[c2], ys[d2]);
                if (y1 - y0 > 0.1) continue;
                var A = vert(a), Bv = vert(b2), C = vert(c2), D = vert(d2);
                idx.push(A, C, Bv, Bv, C, D);
            }
        }
        if (!idx.length) return;
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        geo.setAttribute('foot', new THREE.Float32BufferAttribute(kk, 1));
        geo.setIndex(idx);
        var tex = G3.paperTex(cv);
        tex.minFilter = THREE.LinearFilter;
        tex.generateMipmaps = false;
        var mat = new THREE.ShaderMaterial({
            uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { shade: { value: null }, depth: { value: 0.75 } }]),
            vertexShader: [
                'attribute float foot;',
                'varying vec2 vUv;',
                'varying float vFoot;',
                '#include <common>',
                '#include <fog_pars_vertex>',
                'void main() {',
                '  vUv = uv; vFoot = foot;',
                '  #include <begin_vertex>',
                '  #include <project_vertex>',
                '  #include <fog_vertex>',
                '}'
            ].join('\n'),
            fragmentShader: [
                'uniform sampler2D shade;',
                'uniform float depth;',
                'varying vec2 vUv;',
                'varying float vFoot;',
                '#include <fog_pars_fragment>',
                'void main() {',
                // A little steeper than the blur, so the band stays a crease
                // at the wall rather than a grey halo round it.
                '  float s = texture2D(shade, vUv).a;',
                '  float a = pow(s, 1.3) * depth * vFoot;',
                '  #ifdef USE_FOG',
                '    #ifdef FOG_EXP2',
                '      float f = 1.0 - exp(-fogDensity * fogDensity * fogDepth * fogDepth);',
                '    #else',
                '      float f = smoothstep(fogNear, fogFar, fogDepth);',
                '    #endif',
                '    a *= 1.0 - f;',
                '  #endif',
                '  gl_FragColor = vec4(0.0, 0.0, 0.0, a);',
                '}'
            ].join('\n'),
            fog: true,
            transparent: true, depthWrite: false,
            polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
        });
        mat.uniforms.shade.value = tex;
        mat.addEventListener('dispose', function () { tex.dispose(); });
        var mesh = new THREE.Mesh(geo, mat);
        mesh.name = 'rail-shade';
        mesh.renderOrder = 1;
        group.add(mesh);
    }

    /* The same shade under a wall that moves (v1.325.0): a gate, a blade, a
       flipper. It cannot be in the baked picture, so each gets a small quad
       of its own, hung on the mover's mesh at the ground's height — it
       slides and turns with the wall because it is part of it — with the
       falloff worked out in the shader from the box itself, matching the
       baked band's softness. The ground is read once, under the wall's
       middle: a machine sits on a flat bed (courses.machineKeeps). */
    function addMoverShade(hole) {
        if (hole.open || hole.portal || !R.movers || !R.movers.length) return;
        var REACH = 0.55, mat = null, i, m;
        for (i = 0; i < R.movers.length; i++) {
            m = R.movers[i];
            if (m.rotor || m.dial || m.fade || !m.mesh || !m.wall) continue;
            var w = m.wall, B = P.wallBox(w, 0);
            var su = P.surfaceUnder(hole, B.cx, B.cz, B.top);
            if (!su || su.pad.ghost || su.y < B.base - 0.15 || su.y > B.top - 0.05) continue;
            var hw = B.hw, hd = B.hd, ex = hw + REACH, ez = hd + REACH;
            var geo = new THREE.BufferGeometry();
            geo.setAttribute('position', new THREE.Float32BufferAttribute([-ex, 0, -ez, ex, 0, -ez, -ex, 0, ez, ex, 0, ez], 3));
            geo.setAttribute('hsz', new THREE.Float32BufferAttribute([hw, hd, hw, hd, hw, hd, hw, hd], 2));
            geo.setIndex([0, 2, 1, 1, 2, 3]);
            if (!mat) {
                mat = new THREE.ShaderMaterial({
                    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { depth: { value: 0.75 }, sigma: { value: REACH * 0.45 } }]),
                    vertexShader: [
                        'attribute vec2 hsz;',
                        'varying vec2 vP; varying vec2 vH;',
                        '#include <common>',
                        '#include <fog_pars_vertex>',
                        'void main() {',
                        '  vP = position.xz; vH = hsz;',
                        '  #include <begin_vertex>',
                        '  #include <project_vertex>',
                        '  #include <fog_vertex>',
                        '}'
                    ].join('\n'),
                    fragmentShader: [
                        'uniform float depth; uniform float sigma;',
                        'varying vec2 vP; varying vec2 vH;',
                        '#include <fog_pars_fragment>',
                        'void main() {',
                        // Distance out from the box; the baked band's blurred
                        // edge is half dark at the wall and gaussian beyond.
                        '  float d = length(max(abs(vP) - vH, 0.0));',
                        '  float s = 0.5 * exp(-d * d / (2.0 * sigma * sigma));',
                        '  float a = pow(s, 1.3) * depth;',
                        '  #ifdef USE_FOG',
                        '    #ifdef FOG_EXP2',
                        '      float f = 1.0 - exp(-fogDensity * fogDensity * fogDepth * fogDepth);',
                        '    #else',
                        '      float f = smoothstep(fogNear, fogFar, fogDepth);',
                        '    #endif',
                        '    a *= 1.0 - f;',
                        '  #endif',
                        '  gl_FragColor = vec4(0.0, 0.0, 0.0, a);',
                        '}'
                    ].join('\n'),
                    fog: true,
                    transparent: true, depthWrite: false,
                    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
                });
            }
            var q = new THREE.Mesh(geo, mat);
            q.name = 'mover-shade';
            q.renderOrder = 1;
            // The mesh stands at the box's middle (syncMovers); down to the ground.
            q.position.y = su.y + turfTop(su.pad) - (B.base + m.h / 2) + 0.02;
            m.mesh.add(q);
        }
    }

    /* ── where the carpet is worn (v1.325.0) ─────────────────────────────

       A real course's felt is not one even colour: it is scuffed pale where
       everyone stands to putt off and round the cup where everyone walks up
       to fish the ball out. Two patches of that, laid on the felt the way
       the rail shade is (rings of vertices, each seated on the ground, a
       vertex off the ground dropping its cells): a soft, uneven, slightly
       bleached wash a unit and a bit round the tee and the cup — broken up
       by noise so it reads as wear and not as a spotlight. It never covers
       the cup itself: the ring starts at the rim. A straight path from one
       to the other was the first idea and is wrong on any dogleg — it would
       run through the rails. Mini golf only. */
    function addWear(group, hole) {
        if (hole.open || hole.portal || !hole.tee || !hole.cup) return;
        var pos = [], wr = [], idx = [];
        function patch(cx, cz, y0, r0, R, seed) {
            var SEG = 40, RINGS = 6, k, j, base = pos.length / 3, ok = [];
            for (j = 0; j <= RINGS; j++) {
                var rr = r0 + (R - r0) * j / RINGS;
                for (k = 0; k < SEG; k++) {
                    var a = k / SEG * Math.PI * 2, x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr;
                    var su = P.surfaceUnder(hole, x, z, 1e4);
                    // Only on the floor the patch's middle is on: not over a
                    // rail's table edge on to the ground below.
                    var good = su && !su.pad.ghost && !su.pad.raft && Math.abs(su.y - y0) < 0.3;
                    ok.push(!!good);
                    pos.push(x, (su ? su.y + turfTop(su.pad) : 0) + 0.018, z);
                    // (distance out, 0..1; a seed so the two patches differ)
                    wr.push((rr - r0) / (R - r0), seed);
                }
            }
            for (j = 0; j < RINGS; j++) {
                for (k = 0; k < SEG; k++) {
                    var a0 = j * SEG + k, b0 = j * SEG + (k + 1) % SEG, c0 = a0 + SEG, d0 = b0 + SEG;
                    if (!(ok[a0] && ok[b0] && ok[c0] && ok[d0])) continue;
                    var ys = [pos[(base + a0) * 3 + 1], pos[(base + b0) * 3 + 1], pos[(base + c0) * 3 + 1], pos[(base + d0) * 3 + 1]];
                    if (Math.max.apply(null, ys) - Math.min.apply(null, ys) > 0.1) continue;
                    idx.push(base + a0, base + b0, base + c0, base + b0, base + d0, base + c0);   // face up
                }
            }
        }
        var teeAt = P.surfaceUnder(hole, hole.tee.x, hole.tee.z, 1e4);
        if (teeAt) patch(hole.tee.x, hole.tee.z, teeAt.y, 0.0001, 1.25, 0);
        /* Never round the cup. It was a second patch there ("where everyone
           walks up to fish the ball out") and it read, three times running
           (v1.325.1, the owner's Pendulum score, and Apogee Yard's holes), as a
           pale ring hovering over the hole: it is seated at the top of the
           grass and the lip is at the felt, so from a low seat it stands off
           the cup like a lid. The tee's patch is far from anything it can be
           mistaken for. A test in shader-tests.html holds every hole to it. */
        if (!idx.length) return;
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('wear', new THREE.Float32BufferAttribute(wr, 2));
        geo.setIndex(idx);
        var mat = new THREE.ShaderMaterial({
            uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, { strength: { value: 0.16 } }]),
            vertexShader: [
                'attribute vec2 wear;',
                'varying vec2 vW; varying vec2 vXZ;',
                '#include <common>',
                '#include <fog_pars_vertex>',
                'void main() {',
                '  vW = wear; vXZ = position.xz;',
                '  #include <begin_vertex>',
                '  #include <project_vertex>',
                '  #include <fog_vertex>',
                '}'
            ].join('\n'),
            fragmentShader: [
                'uniform float strength;',
                'varying vec2 vW; varying vec2 vXZ;',
                '#include <fog_pars_fragment>',
                'float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }',
                'float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
                '  return mix(mix(h2(i), h2(i + vec2(1.0, 0.0)), f.x), mix(h2(i + vec2(0.0, 1.0)), h2(i + vec2(1.0, 1.0)), f.x), f.y); }',
                'void main() {',
                '  float r = vW.x;',
                '  vec2 q = vXZ * 2.3 + vW.y * 17.0;',
                '  float n = n2(q) * 0.6 + n2(q * 2.7) * 0.4;',
                // Fades out by the edge, unevenly: the noise eats the rim first.
                '  float edge = 1.0 - smoothstep(0.25, 1.0, r + (n - 0.5) * 0.5);',
                '  float a = strength * edge * (0.55 + 0.6 * n);',
                // The cup's ring (seed 1) at about a third of the tee's: at
                // full strength it read as a white halo round the hole (the
                // owner, v1.325.1: "make the white more subtle").
                '  a *= mix(1.0, 0.35, vW.y);',
                '  #ifdef USE_FOG',
                '    #ifdef FOG_EXP2',
                '      float f = 1.0 - exp(-fogDensity * fogDensity * fogDepth * fogDepth);',
                '    #else',
                '      float f = smoothstep(fogNear, fogFar, fogDepth);',
                '    #endif',
                '    a *= 1.0 - f;',
                '  #endif',
                // Bleached and a touch yellow: felt that has lost its dye.
                '  gl_FragColor = vec4(0.86, 0.85, 0.66, a);',
                '}'
            ].join('\n'),
            fog: true,
            transparent: true, depthWrite: false,
            polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1
        });
        var mesh = new THREE.Mesh(geo, mat);
        mesh.name = 'wear';
        mesh.renderOrder = 1;
        group.add(mesh);
    }
})(window.G3);
