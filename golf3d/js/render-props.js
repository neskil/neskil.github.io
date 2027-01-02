/* What stands about: rocks, garden, quarry and mountain props, and the
   arcade's dressings. */
(function (G3) {
    'use strict';

    var C = G3.CONFIG;
    var P = G3.physics;
    var TX = G3.textures;
    var DW = G3.draw;
    var R = DW.R;

    // Used by the other drawing files.
    DW.addDecor = addDecor;
    DW.addTurbine = addTurbine;
    DW.bobDecor = bobDecor;
    DW.glowPosts = glowPosts;
    DW.slopeTop = slopeTop;
    DW.addWall = addWall;
    DW.addWhale = addWhale;
    DW.trainSeen = trainSeen;

    /* A rock.

       Solid all the way up, unlike a tree — courses.js says why — so the three
       lumps drawn here are the three lumps the ball bounces off, near enough
       that nothing about it reads as a lie. Every dimension comes out of where
       it stands, through the same hash a canopy uses, so an outcrop of five is
       five different stones and it is the same five on every load. */
    function addRock(group, wall) {
        var B = P.wallBox(wall, 0);
        if (wall.move) { addAsteroid(group, wall, B); return; }
        if (R.outcrops && wall.kind === 'rock') { R.outcrops.push(B); return; }
        var a = DW.treeHash(B.cx * 1.31, B.cz), b = DW.treeHash(B.cz, B.cx * 2.07);
        var s = Math.max(B.hw, B.hd), i, mesh, geo, f;
        for (i = 0; i < 3; i++) {
            f = 1 - i * 0.32;
            geo = new THREE.IcosahedronGeometry(s * f * (0.9 + a * 0.5), i ? 0 : 1);
            // Chip the edges and shear the crown. Coincident vertices on
            // adjacent faces must move together to keep the stone closed.
            var p = geo.attributes.position;
            for (var j = 0; j < p.count; j++) {
                var x = p.getX(j), y = p.getY(j), z = p.getZ(j);
                var r = 0.94 + 0.10 * Math.sin(x * 7 + y * 3 + a * 11) * Math.cos(z * 6 + b * 9);
                p.setXYZ(j, x * r + y * 0.13, y * r, z * r);
            }
            geo.computeVertexNormals();
            geo.scale(1, 0.72 + b * 0.45, 1);
            DW.stand(group, geo, R.surf.walls.rock,
                B.cx + (i ? s * (a - 0.42) * (i === 1 ? 1.3 : -1.2) : 0),
                B.base + wall.h * (i ? 0.24 : 0.46),
                B.cz + (i ? s * (b - 0.42) * (i === 1 ? -1.2 : 1.3) : 0),
                a * 6.283, (a + b) * 3.141, b * 6.283);
        }
    }

    /* A meteorite that slides on its `move` (Hang Time): one stone filling
       the wall's box, cratered and lit smooth, carried by the movers, and
       small ones in orbit round it (the owner: "The small stones can orbit
       around the big one?"), turned by syncMovers (`moons`). They are only
       drawn: the ball meets the big one. */
    function addAsteroid(group, wall, B) {
        var g = new THREE.Group(), moons = [], i, j, k;
        // Dents pressed into the sphere: [direction, half-angle's cosine, depth].
        var pits = [[0.2, 0.35, -0.9, 0.86, 0.16], [-0.7, 0.1, -0.6, 0.92, 0.12], [0.6, -0.3, -0.7, 0.94, 0.1],
                    [-0.2, 0.9, -0.3, 0.9, 0.12], [0.9, 0.3, 0.1, 0.9, 0.13], [-0.8, 0.2, 0.55, 0.88, 0.13]];
        function stone(size, detail, dents, seed) {
            var geo = new THREE.SphereGeometry(size, detail * 2, detail), p = geo.attributes.position;
            for (j = 0; j < p.count; j++) {
                var x = p.getX(j) / size, y = p.getY(j) / size, z = p.getZ(j) / size;
                var r = 1 + 0.07 * Math.sin(x * 3.1 + y * 2.3 + seed) * Math.cos(z * 2.7 - y + seed) +
                    0.03 * Math.sin(x * 7 + seed) * Math.sin(y * 6 + z * 5);
                for (k = 0; dents && k < pits.length; k++) {
                    var q = pits[k], l = Math.sqrt(q[0] * q[0] + q[1] * q[1] + q[2] * q[2]);
                    var c = (x * q[0] + y * q[1] + z * q[2]) / l, u = (c - q[3]) / (1 - q[3]);
                    if (u > 0) r -= q[4] * u * u * (3 - 2 * Math.min(1, u));
                }
                p.setXYZ(j, x * r * size, y * r * size * 0.92, z * r * size);
            }
            geo.computeVertexNormals();
            var mesh = new THREE.Mesh(geo, R.surf.walls.rock);
            mesh.castShadow = mesh.receiveShadow = true;
            return mesh;
        }
        g.add(stone(wall.w * 0.54, 28, true, 1));
        // [orbit radius, size, tilt, rate, start], in stone widths.
        [[0.82, 0.1, 0.28, 1.1, 0], [0.98, 0.07, -0.42, -0.8, 2.1], [0.9, 0.055, 0.1, 1.5, 4.2]].forEach(function (o, n) {
            var ring = new THREE.Group(), arm = new THREE.Group(), m = stone(wall.w * o[1], 9, false, n * 2 + 3);
            ring.rotation.set(o[2], 0, o[2] * 0.7);
            m.position.x = wall.w * o[0];
            arm.add(m);
            ring.add(arm);
            g.add(ring);
            moons.push({ arm: arm, rate: o[3], at: o[4] });
        });
        g.position.set(B.cx, B.base + wall.h / 2, B.cz);
        group.add(g);
        R.movers.push({ mesh: g, wall: wall, h: wall.h, moons: moons });
    }

    /* Visual decor: props drawn to dress the hole. They are non-solid and have
       no presence in physics.js. Geometries are disposed cleanly by disposeGroup. */
    var PROP_SCALE = { barrel: 0.45, crate: 0.45, palm: 0.75, pine: 1.8, sign: 2.2, windmill: 1.8 };

    /* The mountain's own (Alpenglow Pass): a timber chalet, a cairn, a
       chairlift on its cable and a waterfall off a cliff band. None of them
       is solid — decor never is — so each stands where nothing is played
       through it, and each reads the ground it stands on rather than being
       told a height: the lift's towers find the hillside under each one and
       a waterfall finds the water (or the ground) at its own foot. */
    var _fallTex = null;
    function fallTexture() {
        if (_fallTex) return _fallTex;
        var c = document.createElement('canvas'), g, i, x;
        c.width = 64; c.height = 128;
        g = G3.paper(c);
        g.fillStyle = 'rgba(214,240,240,0.55)';
        g.fillRect(0, 0, 64, 128);
        for (i = 0; i < 46; i++) {
            x = (i * 37) % 64;
            g.fillStyle = 'rgba(255,255,255,' + (0.25 + ((i * 13) % 7) / 10) + ')';
            g.fillRect(x, ((i * 53) % 128) - 40, 1 + (i % 3), 50 + (i * 29) % 70);
        }
        _fallTex = G3.paperTex(c);
        _fallTex.wrapS = _fallTex.wrapT = THREE.RepeatWrapping;
        return _fallTex;
    }
    function groundUnder(hole, theme, wx, wz) {
        var w = hole && P.waterAt ? P.waterAt(hole, wx, wz) : null;
        var g = hole && P.surfaceTop ? P.surfaceTop(hole, wx, wz) : null;
        if (w && (!g || w.y > g.y)) return w.y;
        if (g) return g.y;
        return theme && theme.surroundY !== undefined ? theme.surroundY : 0;
    }
    /* Blossom Brook's garden (v1.333.0, the owner: "Make it full Japan
       theme … more hills and other Japanese stuff"): a torii gate in
       vermilion with its black top rail, a stone lantern (tōrō), and a
       five-storey pagoda for the country out past the stakes. Scenery all
       three: the ball goes nowhere near them (courses.blossom puts them out
       of play). */
    var GARDEN = null;
    /* Lyngvik Links (the owner's photographs of a Danish links): the white
       manor that is the clubhouse, a landmark on the skyline from every hole
       — a long two-storey block, a pediment over a colonnade on the front,
       a hipped slate roof and a wing at each end — and the flag on a green
       you are not playing, so the next hole can be seen from this one. Both
       scenery: the house stands out of bounds, and a pin is a stick in a
       green the ball is not aimed at, drawn plain (the hole's own flag is
       the cloth one). Front faces +z. */
    var LYNG = null;
    var PIN_CLOTH = [0xd9342b, 0xf2c21b, 0x2f6fd1, 0xf2f2ee, 0xe8762a, 0x2fa35a];
    function addLyngProp(dg, d, kind, hole, theme) {
        if (!LYNG) LYNG = {
            white: new THREE.MeshLambertMaterial({ color: 0xf1efe8 }),
            roof: new THREE.MeshLambertMaterial({ color: 0x3b4048 }),
            glass: new THREE.MeshLambertMaterial({ color: 0x2b3442 }),
            stone: new THREE.MeshLambertMaterial({ color: 0xb9b4a6 }),
            pole: new THREE.MeshLambertMaterial({ color: 0xf4f4f0 }),
            cloth: PIN_CLOTH.map(function (c) { return DW.addFlagSway(new THREE.MeshLambertMaterial({ color: c, side: THREE.DoubleSide })); })
        };
        var M = LYNG, i, k, m;
        function box(w, h, dd, mat, x, y, z) {
            m = new THREE.Mesh(new THREE.BoxGeometry(w, h, dd), mat);
            m.position.set(x, y, z);
            m.castShadow = true;
            m.receiveShadow = true;
            dg.add(m);
            return m;
        }
        if (kind === 'pin') {
            var ph = d.long ? 1.08 : 2.4;
            var pr = d.long ? 0.015 : 0.030;
            m = new THREE.Mesh(new THREE.CylinderGeometry(pr * 0.9, pr, ph, 6), M.pole);
            m.position.set(0, ph / 2, 0);
            dg.add(m);
            var fw = d.long ? 0.36 : 0.9, fh = d.long ? 0.21 : 0.55;
            var fg = new THREE.PlaneGeometry(1, 1, 5, 1);
            fg.translate(0.5, 0, 0);
            if (d.check) {
                if (!M.svegFlag) {
                    var fc = document.createElement('canvas');
                    fc.width = 64; fc.height = 40;
                    var fctx = G3.paper(fc);
                    for (var fy = 0; fy < 4; fy++) for (var fx = 0; fx < 6; fx++) {
                        fctx.fillStyle = (fx + fy) % 2 ? '#1a1b1e' : '#f2c835';
                        fctx.fillRect(fx * 11, fy * 10, 11, 10);
                    }
                    var ftex = G3.paperTex(fc);
                    ftex.minFilter = THREE.LinearFilter;
                    M.svegFlag = DW.addFlagSway(new THREE.MeshLambertMaterial({ map: ftex, side: THREE.DoubleSide }));
                }
                m = new THREE.Mesh(fg, M.svegFlag);
            } else if (d.blue) {
                if (!M.tyresoFlag) M.tyresoFlag = DW.addFlagSway(new THREE.MeshLambertMaterial({ color: 0x225ca8, side: THREE.DoubleSide }));
                m = new THREE.Mesh(fg, M.tyresoFlag);
            } else {
                m = new THREE.Mesh(fg, M.cloth[(d.variant || 0) % M.cloth.length]);
            }
            m.scale.set(fw, fh, 1);
            m.position.set(0, ph - fh * 0.55, 0);
            m.rotation.y = 0.5 + (d.variant || 0) * 0.37;
            m.castShadow = true;
            dg.add(m);
            (R.bgFlags || (R.bgFlags = [])).push({
                m: m, parentYaw: dg.rotation.y || 0,
                ph: ((d.x || 0) * 0.73 + (d.z || 0) * 1.19 + (d.variant || 0)) % 6.283
            });
        } else if (kind === 'footbridge') {
            // Timber crossings at Sveg and Tyresö. Merge the 17 planks/stringers
            // and 2 rails into 2 meshes per bridge instead of 19 separate draws.
            if (!M.plank) M.plank = new THREE.MeshLambertMaterial({ color: 0x805939 });
            var pParts = [], rParts = [];
            for (i = -7; i <= 7; i++) pParts.push({ geo: new THREE.BoxGeometry(0.17, 0.075, 0.82), x: i * 0.18, y: 0.17, z: 0 });
            for (i = -1; i <= 1; i += 2) {
                pParts.push({ geo: new THREE.BoxGeometry(2.65, 0.32, 0.12), x: 0, y: -0.02, z: i * 0.32 });
                if (d.variant !== 1) { rParts.push({ geo: new THREE.BoxGeometry(2.7, 0.11, 0.065), x: 0, y: 0.22, z: i * 0.42 }); continue; }
                // Tyresö's: posts, a handrail and crossed boards between them.
                for (k = 0; k <= 4; k++) {
                    var rx = (k / 2 - 1) * 1.3;
                    rParts.push(barPart([rx, 0.1, i * 0.41], [rx, 0.42, i * 0.41], 0.02));
                    if (k < 4) rParts.push(barPart([rx, 0.21, i * 0.41], [rx + 0.65, 0.39, i * 0.41], 0.011), barPart([rx, 0.39, i * 0.41], [rx + 0.65, 0.21, i * 0.41], 0.011));
                }
                rParts.push(barPart([-1.34, 0.42, i * 0.41], [1.34, 0.42, i * 0.41], 0.02));
            }
            var pm = new THREE.Mesh(DW.mergePlacedGeos(pParts, 0, 0, 0), M.plank);
            pm.castShadow = pm.receiveShadow = true;
            dg.add(pm);
            var rm = new THREE.Mesh(DW.mergePlacedGeos(rParts, 0, 0, 0), d.variant === 1 ? M.plank : M.roof);
            rm.castShadow = rm.receiveShadow = true;
            dg.add(rm);
        } else if (kind === 'net') {
            /* Home Turf's (courses.js → svegGround): a safety net on two
               posts, `w` long along the prop's own x, drawn see-through. */
            if (!M.net) {
                M.net = new THREE.MeshLambertMaterial({ color: 0x5f7a5a, transparent: true, opacity: 0.45,
                    side: THREE.DoubleSide, depthWrite: false });
                M.post = new THREE.MeshLambertMaterial({ color: 0x9aa0a4 });
                M.mesh = new THREE.LineBasicMaterial({ color: 0x243828, transparent: true, opacity: 0.42 });
            }
            if (d.line) { addLineFence(dg, d, hole, theme, M); return; }
            // Variant 1 is Sveg 2's: green net sagging between two bare steel
            // posts, 2.6 m high.
            var steel = d.variant === 1, nw = d.w || 3, nh = steel ? 2.5 / G3.CONFIG.LONG_M : 1.5, sag = steel ? 0.16 : 0;
            var top = function (u) { return nh * (1 - sag * (1 - 4 * u * u)); };      // u from -0.5 to 0.5
            var cloth = new THREE.PlaneGeometry(nw, nh, steel ? 10 : 1, 1), cp = cloth.attributes.position;
            for (i = 0; i < cp.count; i++) cp.setY(i, cp.getY(i) > 0 ? top(cp.getX(i) / nw) : 0);
            m = new THREE.Mesh(cloth, M.net);
            var cords = [];
            for (i = 1; i < 15; i++) {
                var u = i / 15 - 0.5, f = i / 15;
                cords.push(u * nw, 0, 0, u * nw, top(u), 0);
                for (var q = 0; q < (steel ? 6 : 1); q++) {
                    var u0 = steel ? q / 6 - 0.5 : -0.5, u1 = steel ? (q + 1) / 6 - 0.5 : 0.5;
                    cords.push(u0 * nw, top(u0) * f, 0, u1 * nw, top(u1) * f, 0);
                }
            }
            var weave = new THREE.BufferGeometry();
            weave.setAttribute('position', new THREE.Float32BufferAttribute(cords, 3));
            dg.add(new THREE.LineSegments(weave, M.mesh));
            m.position.y = 0.01;
            dg.add(m);
            for (i = -1; i <= 1; i += 2) {
                m = new THREE.Mesh(new THREE.CylinderGeometry(steel ? 0.0075 : 0.04, steel ? 0.0075 : 0.05, nh + 0.15, 7), M.post);
                m.position.set(i * nw / 2, (nh + 0.15) / 2 - (steel ? 0.12 : 0), 0);
                m.castShadow = true;
                dg.add(m);
            }
        } else if (kind === 'farmhouse') {
            /* Home Turf's farms (courses.js → SVEG):
               variant 0 = falu-red 2-story Byvallen farmhouse
               variant 1 = falu-red long barn
               variant 2 = Svegs GK Clubhouse 621 (white-railed veranda & dormer)
               variant 3 = weathered dark timber log barn (`timmerlada`, silver roof)
               variant 4 = small red-roofed open-front tee starter shelter */
            if (!M.falu) {
                M.falu = new THREE.MeshLambertMaterial({ color: 0x8e2a1e });
                M.slate = new THREE.MeshLambertMaterial({ color: 0x2f2f33 });
                M.tin = new THREE.MeshLambertMaterial({ color: 0x45484b });
            }
            if (!M.svegTimber) {
                M.svegTimber = new THREE.MeshLambertMaterial({ color: 0x5c4a3a });
                M.svegSleeper = new THREE.MeshLambertMaterial({ color: 0x3b2c20 });
                M.svegTinPale = new THREE.MeshLambertMaterial({ color: 0x8e9499 });
            }
            var fv = d.variant || 0;
            if (fv === 2) {
                var cw = 9.2, cd = 5.4, ch = 5.0, crh = 2.4;
                box(cw, ch + 1.0, cd, M.falu, 0, (ch - 1.0) / 2, 0);
                var cgs = new THREE.Shape();
                cgs.moveTo(-cd / 2 - 0.45, 0); cgs.lineTo(cd / 2 + 0.45, 0); cgs.lineTo(0, crh); cgs.lineTo(-cd / 2 - 0.45, 0);
                var crg = new THREE.ExtrudeGeometry(cgs, { depth: cw + 0.7, bevelEnabled: false });
                crg.translate(0, 0, -(cw + 0.7) / 2); crg.rotateY(Math.PI / 2);
                m = new THREE.Mesh(crg, M.slate); m.position.set(0, ch, 0); m.castShadow = true; dg.add(m);
                var cge = new THREE.Shape();
                cge.moveTo(-cd / 2, 0); cge.lineTo(cd / 2, 0); cge.lineTo(0, crh - 0.18); cge.lineTo(-cd / 2, 0);
                var cgg = new THREE.ExtrudeGeometry(cge, { depth: cw - 0.02, bevelEnabled: false });
                cgg.translate(0, 0, -(cw - 0.02) / 2); cgg.rotateY(Math.PI / 2);
                m = new THREE.Mesh(cgg, M.falu); m.position.set(0, ch, 0); dg.add(m);
                for (i = -1; i <= 1; i += 2) for (k = -1; k <= 1; k += 2) {
                    box(0.24, ch + 1.0, 0.24, M.white, i * cw / 2, (ch - 1.0) / 2, k * cd / 2);
                }
                box(cw * 0.84, 0.35, 2.2, M.svegTimber, 0, 0.18, cd / 2 + 1.1);
                box(cw * 0.86, 0.14, 2.4, M.slate, 0, 2.75, cd / 2 + 1.15);
                box(cw * 0.86, 0.12, 0.08, M.white, 0, 2.66, cd / 2 + 2.32);
                for (i = -3; i <= 3; i++) box(0.14, 2.5, 0.14, M.white, i * 1.15, 1.5, cd / 2 + 2.05);
                box(cw * 0.84, 0.10, 0.12, M.white, 0, 1.15, cd / 2 + 2.05);
                box(cw * 0.84, 0.08, 0.08, M.white, 0, 0.65, cd / 2 + 2.05);
                for (k = 0; k < 2; k++) for (i = -2; i <= 2; i++) {
                    if (k === 0 && i === 0) {
                        box(1.3, 2.1, 0.08, M.white, 0, 1.15, cd / 2 + 0.03);
                        box(1.0, 1.9, 0.06, M.glass, 0, 1.15, cd / 2 + 0.07);
                    } else {
                        box(0.95, 1.1, 0.08, M.white, i * 1.75, 1.5 + k * 2.15, cd / 2 + 0.03);
                        box(0.72, 0.84, 0.06, M.glass, i * 1.75, 1.5 + k * 2.15, cd / 2 + 0.07);
                    }
                }
                // Gabled roof dormer + chimney
                box(2.3, 1.45, 1.5, M.falu, 0, ch + 0.55, cd / 2 - 0.18);
                var dgs = new THREE.Shape();
                dgs.moveTo(-1.35, 0); dgs.lineTo(1.35, 0); dgs.lineTo(0, 0.72); dgs.lineTo(-1.35, 0);
                var drg = new THREE.ExtrudeGeometry(dgs, { depth: 1.85, bevelEnabled: false });
                drg.translate(0, 0, -0.92);
                m = new THREE.Mesh(drg, M.slate); m.position.set(0, ch + 1.25, cd / 2 - 0.12); m.castShadow = true; dg.add(m);
                box(0.95, 0.88, 0.08, M.white, 0, ch + 0.62, cd / 2 + 0.59);
                box(0.72, 0.64, 0.06, M.glass, 0, ch + 0.62, cd / 2 + 0.63);
                box(0.65, 1.4, 0.65, M.roof, cw * 0.26, ch + crh * 0.72, -0.3);
            } else if (fv === 3) {
                var lw = 8.4, ld = 4.8, lh = 3.2, lrh = 1.9;
                box(lw, lh + 0.9, ld, M.svegTimber, 0, (lh - 0.9) / 2, 0);
                var lgs = new THREE.Shape();
                lgs.moveTo(-ld / 2 - 0.35, 0); lgs.lineTo(ld / 2 + 0.35, 0); lgs.lineTo(0, lrh); lgs.lineTo(-ld / 2 - 0.35, 0);
                var lrg = new THREE.ExtrudeGeometry(lgs, { depth: lw + 0.5, bevelEnabled: false });
                lrg.translate(0, 0, -(lw + 0.5) / 2); lrg.rotateY(Math.PI / 2);
                m = new THREE.Mesh(lrg, M.svegTinPale); m.position.set(0, lh, 0); m.castShadow = true; dg.add(m);
                var lge = new THREE.Shape();
                lge.moveTo(-ld / 2, 0); lge.lineTo(ld / 2, 0); lge.lineTo(0, lrh - 0.16); lge.lineTo(-ld / 2, 0);
                var lgg = new THREE.ExtrudeGeometry(lge, { depth: lw - 0.02, bevelEnabled: false });
                lgg.translate(0, 0, -(lw - 0.02) / 2); lgg.rotateY(Math.PI / 2);
                m = new THREE.Mesh(lgg, M.svegTimber); m.position.set(0, lh, 0); dg.add(m);
                for (i = 0; i < 4; i++) box(lw + 0.04, 0.08, ld + 0.04, M.svegSleeper, 0, 0.55 + i * 0.72, 0);
                for (i = -1; i <= 1; i += 2) for (k = -1; k <= 1; k += 2) {
                    box(0.32, lh + 0.8, 0.32, M.svegSleeper, i * (lw / 2 + 0.06), (lh - 0.8) / 2, k * (ld / 2 + 0.06));
                }
                box(2.1, 2.3, 0.08, M.svegSleeper, 0, 1.15, ld / 2 + 0.05);
            } else if (fv === 4) {
                var sw = 2.6, sd = 1.8, sh = 2.2;
                for (i = -1; i <= 1; i += 2) for (k = -1; k <= 1; k += 2) {
                    box(0.14, sh + 0.4, 0.14, M.svegTimber, i * sw / 2, (sh - 0.4) / 2, k * sd / 2);
                }
                box(sw, sh * 0.78, 0.10, M.svegTimber, 0, sh * 0.42, -sd / 2);
                box(sw * 0.75, 0.85, 0.06, M.white, 0, sh * 0.55, -sd / 2 + 0.08);
                m = new THREE.Mesh(new THREE.BoxGeometry(sw + 0.55, 0.14, sd + 0.65), M.falu);
                m.position.set(0, sh + 0.12, 0); m.rotation.x = 0.22; m.castShadow = true; dg.add(m);
            } else {
                var barn = fv === 1;
                var fw = barn ? 9 : 6.5, fd = barn ? 5 : 4.4, fh = barn ? 3.6 : 4.6, rh = barn ? 2.2 : 2.0;
                box(fw, fh + 1, fd, M.falu, 0, (fh - 1) / 2, 0);
                var gs = new THREE.Shape();
                gs.moveTo(-fd / 2 - 0.35, 0); gs.lineTo(fd / 2 + 0.35, 0); gs.lineTo(0, rh); gs.lineTo(-fd / 2 - 0.35, 0);
                var rg = new THREE.ExtrudeGeometry(gs, { depth: fw + 0.5, bevelEnabled: false });
                rg.translate(0, 0, -(fw + 0.5) / 2);
                rg.rotateY(Math.PI / 2);
                m = new THREE.Mesh(rg, barn ? M.tin : M.slate);
                m.position.set(0, fh, 0);
                m.castShadow = true;
                dg.add(m);
                var ge = new THREE.Shape();
                ge.moveTo(-fd / 2, 0); ge.lineTo(fd / 2, 0); ge.lineTo(0, rh - 0.2); ge.lineTo(-fd / 2, 0);
                var gg = new THREE.ExtrudeGeometry(ge, { depth: fw - 0.02, bevelEnabled: false });
                gg.translate(0, 0, -(fw - 0.02) / 2);
                gg.rotateY(Math.PI / 2);
                m = new THREE.Mesh(gg, M.falu);
                m.position.set(0, fh, 0);
                dg.add(m);
                for (i = -1; i <= 1; i += 2) for (k = -1; k <= 1; k += 2) {
                    box(0.22, fh + 1, 0.22, M.white, i * fw / 2, (fh - 1) / 2, k * fd / 2);
                }
                if (barn) {
                    box(2.4, 2.6, 0.08, M.white, 0, 1.3, fd / 2 + 0.02);
                    box(2.0, 2.3, 0.06, M.falu, 0, 1.2, fd / 2 + 0.07);
                } else {
                    for (k = 0; k < 2; k++) for (i = -1; i <= 1; i++) {
                        box(0.95, 1.05, 0.08, M.white, i * 2.0, 1.5 + k * 2.0, fd / 2 + 0.02);
                        box(0.7, 0.8, 0.06, M.glass, i * 2.0, 1.5 + k * 2.0, fd / 2 + 0.07);
                    }
                    box(0.6, 1.2, 0.6, M.roof, fw * 0.25, fh + rh * 0.7, 0);
                }
            }
        } else if (kind === 'pylon') {
            // Wooden H-frame overhead power-line poles & sagging catenary wires (Svegs GK);
            // variant 1 stands Tyresö's steel masts instead, 2 is weathered grey.
            if (!M.svegCreos) {
                M.svegCreos = new THREE.MeshLambertMaterial({ color: 0x5e432c });
                M.poleGrey = new THREE.MeshLambertMaterial({ color: 0x8d877c });
                M.svegWire = new THREE.LineBasicMaterial({ color: 0x22262a, transparent: true, opacity: 0.55 });
            }
            var pyH = d.h || 2.8, sep = d.span || 0.72, armW = sep + 0.55, wireAt = armW * 0.42;
            var pGrp = new THREE.Group();
            pGrp.rotation.y = d.arm || 0;
            dg.add(pGrp);
            var lattice = d.variant === 1, poleWood = d.variant === 2 ? M.poleGrey : M.svegCreos;
            if (lattice) addLatticeMast(pGrp, pyH, M);
            else {
                // One mesh of wood and one of insulators: a line has a dozen poles in view.
                var wood = [
                    { geo: new THREE.BoxGeometry(sep + 0.12, 0.035, 0.035), x: 0, y: pyH - 0.45, z: 0 },
                    { geo: new THREE.BoxGeometry(armW, 0.048, 0.048), x: 0, y: pyH - 0.14, z: 0 }
                ], pots = [];
                for (i = -1; i <= 1; i++) {
                    if (i) wood.push({ geo: new THREE.CylinderGeometry(0.032, 0.052, pyH + 0.5, 7), x: i * sep / 2, y: pyH / 2 - 0.25, z: 0 });
                    pots.push({ geo: new THREE.BoxGeometry(0.03, 0.06, 0.03), x: i * wireAt, y: pyH - 0.09, z: 0 });
                }
                m = new THREE.Mesh(DW.mergePlacedGeos(wood, 0, 0, 0), poleWood);
                m.castShadow = true; pGrp.add(m);
                pGrp.add(new THREE.Mesh(DW.mergePlacedGeos(pots, 0, 0, 0), M.white));
            }
            if (d.to) {
                // From this pole's insulators to the next one's, wherever its
                // ground, height and arm put them.
                var tx = d.to.x - d.x, tz = d.to.z - d.z, ty = decorY(d.to, hole, theme) - dg.position.y;
                var sag = Math.min(0.45, Math.sqrt(tx * tx + tz * tz) * 0.028);
                var pts = [], SEG = 16;
                var wirePt = function (out, down, t) {
                    var ax = out * Math.cos(d.arm), az = -out * Math.sin(d.arm);
                    var bx = tx + out * Math.cos(d.to.arm), bz = tz - out * Math.sin(d.to.arm);
                    var ay = pyH - down, by = ty + d.to.h - down;
                    pts.push(ax + (bx - ax) * t, ay + (by - ay) * t - 4 * sag * t * (1 - t), az + (bz - az) * t);
                };
                var strung = lattice ? LATTICE_WIRES.map(function (w) { return [w[0] / G3.CONFIG.LONG_M, w[1] / G3.CONFIG.LONG_M]; }) :
                    [[-wireAt, 0.07], [0, 0.07], [wireAt, 0.07]];
                strung.forEach(function (w) {
                    for (k = 0; k < SEG; k++) {
                        wirePt(w[0], w[1], k / SEG);
                        wirePt(w[0], w[1], (k + 1) / SEG);
                    }
                });
                var wg = new THREE.BufferGeometry();
                wg.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
                var wires = new THREE.LineSegments(wg, M.svegWire);
                wires.name = 'power-wires';
                wires.userData.strung = strung.length;       // shader-tests follows each to the next pole
                dg.add(wires);
            }
        } else if (kind === 'bale') {
            if (!M.svegBale) M.svegBale = new THREE.MeshLambertMaterial({ color: 0xe9ece8 });
            var br = d.r || 0.145, bh = d.h || 0.22;
            m = new THREE.Mesh(new THREE.CylinderGeometry(br, br * 1.03, bh, 12), M.svegBale);
            m.position.set(0, bh / 2 - 0.02, 0); m.castShadow = true; dg.add(m);
        } else if (kind === 'bellpost') {
            if (!M.svegTimber) M.svegTimber = new THREE.MeshLambertMaterial({ color: 0x5c4a3a });
            if (!M.svegYellow) M.svegYellow = new THREE.MeshLambertMaterial({ color: 0xe8c43a });
            box(0.07, 0.55, 0.07, M.svegTimber, 0, 0.24, 0);
            box(0.16, 0.14, 0.03, M.white, 0, 0.44, 0.045);
            m = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.068, 0.08, 8), M.svegYellow);
            m.position.set(0, 0.55, 0); m.castShadow = true; dg.add(m);
        } else if (kind === 'sleeper') {
            if (!M.svegSleeper) M.svegSleeper = new THREE.MeshLambertMaterial({ color: 0x3b2c20 });
            var slW = d.w || 1.35, slT = d.tiers || 3, slSeg = 5;
            for (k = 0; k < slT; k++) for (i = 0; i < slSeg; i++) {
                var su = (i / (slSeg - 1)) - 0.5;
                m = new THREE.Mesh(new THREE.BoxGeometry(slW / slSeg + 0.07, 0.058, 0.08), M.svegSleeper);
                m.position.set(su * slW, k * 0.052 + 0.02, -su * su * 0.34);
                m.rotation.y = -su * 0.62; m.castShadow = true; dg.add(m);
            }
        } else if (kind === 'svegpost') {
            if (!M.svegGreen) {
                M.svegGreen = new THREE.MeshLambertMaterial({ color: 0x26733b });
                M.svegYellow = new THREE.MeshLambertMaterial({ color: 0xe8c43a });
                M.svegBlue = new THREE.MeshLambertMaterial({ color: 0x1d4e89 });
            }
            var pv = d.variant || 1;
            if (pv === 1 || pv === 2) {
                m = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.024, 0.38, 7), pv === 1 ? M.white : M.roof);
                m.position.set(0, 0.18, 0); dg.add(m);
                m = new THREE.Mesh(new THREE.CylinderGeometry(0.0255, 0.0255, 0.10, 7), pv === 1 ? M.svegGreen : M.svegYellow);
                m.position.set(0, 0.28, 0); dg.add(m);
            } else if (pv >= 10) {
                // The sign by a tee: its number in blue on white, the tee's
                // colour across a corner. Hole 2's carries the second round's too.
                var red = pv >= 20, hn = pv - (red ? 19 : 9), two = hn === 2, key = 'svegSign' + pv;
                if (!M[key]) {
                    var sc = document.createElement('canvas'), sg = sc.getContext('2d');
                    sc.width = two ? 256 : 128; sc.height = 128;
                    sg.fillStyle = '#f1f1ec'; sg.fillRect(0, 0, sc.width, 128);
                    sg.textAlign = 'center'; sg.textBaseline = 'middle';
                    (two ? [hn, hn + 9] : [hn]).forEach(function (v, k) {
                        sg.fillStyle = red ? '#c8321f' : '#e6bb2c';
                        sg.beginPath(); sg.moveTo(k * 128, 0); sg.lineTo(k * 128 + 40, 0); sg.lineTo(k * 128, 40); sg.fill();
                        sg.fillStyle = '#153f9c'; sg.font = 'bold 88px sans-serif';
                        sg.fillText(String(v), k * 128 + 68, 70);
                    });
                    M[key] = new THREE.MeshLambertMaterial({ map: new THREE.CanvasTexture(sc) });
                }
                var bw = two ? 0.12 : 0.07;
                box(0.01, 0.15, 0.01, M.white, 0, 0.07, 0);
                box(bw, 0.066, 0.005, M.white, 0, 0.165, 0.007);
                m = new THREE.Mesh(new THREE.PlaneGeometry(bw, 0.066), M[key]);
                m.position.set(0, 0.165, 0.0115); dg.add(m);
            } else {
                // Keep the blue face proud of the white board's front only; a
                // coplanar back face at z = 0.004 z-fought in diagonal stripes
                // whenever a tee sign was seen from behind.
                box(0.04, 0.32, 0.04, M.white, 0, 0.15, 0);
                box(0.17, 0.13, 0.020, M.white, 0, 0.30, 0.024);
                box(0.14, 0.10, 0.006, M.svegBlue, 0, 0.30, 0.036);
            }
        } else if (kind === 'hedge') {
            // …and a bush line, `w` long: low lumps of leaf in a row.
            if (!M.hedge) M.hedge = DW.addLocalSway(new THREE.MeshLambertMaterial({ color: 0x3a5a34, flatShading: true }), 0.025, 0.15);
            var hw = d.w || 6, n = Math.max(2, Math.round(hw / 0.7)), hs = 1 + (d.variant || 0);
            for (i = 0; i < n; i++) {
                var fr = Math.sin((i + 1) * 12.9898 * hs) * 43758.5453; fr -= Math.floor(fr);
                var r0 = 0.45 + fr * 0.25;
                m = new THREE.Mesh(new THREE.IcosahedronGeometry(r0, 0), M.hedge);
                m.position.set(-hw / 2 + (i + 0.5) * hw / n, r0 * 0.75, (fr - 0.5) * 0.3);
                m.scale.set(1.2, 0.9 + fr * 0.4, 1);
                m.castShadow = true;
                dg.add(m);
            }
        }
    }

    /* Clipped azaleas, the way a Japanese garden keeps them (karikomi):
       round cushions grown into one another, tight as a hedge. Each is a dark
       heart of leaves over leaves with short sprigs lying up it like shingles,
       cut to one round, and white flowers in handfuls on the crown. */
    function addAzalea(dg, d) {
        var rolls = 0;
        function roll() { return DW.treeHash(d.x * 1.3 + rolls++ * 0.77, d.z * 0.9); }
        function sheet() { return { pos: [], nrm: [], col: [], uv: [], idx: [] }; }
        function vert(S, p, n, c, u, v) {
            var l = Math.hypot(n[0], n[1], n[2]) || 1;
            S.pos.push(p[0], p[1], p[2]); S.nrm.push(n[0] / l, n[1] / l, n[2] / l); S.col.push(c[0], c[1], c[2]); S.uv.push(u, v);
            return S.pos.length / 3 - 1;
        }
        function mesh(S, mat) {
            var geo = new THREE.BufferGeometry();
            [['position', S.pos, 3], ['normal', S.nrm, 3], ['color', S.col, 3], ['uv', S.uv, 2]].forEach(function (a) {
                geo.setAttribute(a[0], new THREE.Float32BufferAttribute(a[1], a[2]));
            });
            geo.setIndex(S.idx);
            var m = new THREE.Mesh(geo, mat);
            m.castShadow = S === L;      // the flowers' own shade would lie in the leaves'
            m.receiveShadow = true;
            dg.add(m);
        }
        var L = sheet(), F = sheet(), M = [], n = 7, FLAT = 0.8, k;
        for (k = 0; k < n; k++) M.push([(k - (n - 1) / 2) * 0.95 + (roll() - 0.5) * 0.3, (k % 2 ? 0.55 : -0.3) + (roll() - 0.5) * 0.3, 0.62 + 0.5 * roll()]);
        M.forEach(function (m, mi) {
            var r = m[2], tint = mi % 3 ? [0.33, 0.62, 0.27] : [0.41, 0.69, 0.29], i, j;
            // On the round, at height `up` (1 the crown) and `a` about it, `f` of the way out.
            function at(up, a, f) {
                var o = Math.sqrt(Math.max(0, 1 - up * up));
                f *= 1 + 0.035 * Math.sin(a * 3 + mi) * o + 0.03 * Math.sin(a * 5 + up * 6 + mi * 2);
                return [m[0] + Math.cos(a) * o * r * f, up * r * f * FLAT, m[1] + Math.sin(a) * o * r * f];
            }
            // How far in under a neighbour: dark there, and nothing grows.
            function deep(p) {
                var w = 0;
                M.forEach(function (q) { if (q !== m) w = Math.max(w, 1 - Math.hypot(p[0] - q[0], p[1] / FLAT, p[2] - q[1]) / q[2]); });
                return Math.max(0, w);
            }
            function lit(p, k2) {
                var v = (0.42 + 0.62 * Math.min(1, p[1] / 0.75)) * (1 - 0.5 * Math.min(1, deep(p) * 2.5)) * k2;
                return [tint[0] * v, tint[1] * v, tint[2] * v];
            }
            // The heart, each patch with the whole of the leafy half on it, turned over now and then.
            var SEG = 12, RINGS = 5;
            for (j = 0; j < RINGS; j++) for (i = 0; i < SEG; i++) {
                var flip = roll() < 0.5, q = [];
                [[0, 0], [1, 0], [1, 1], [0, 1]].forEach(function (c) {
                    var up = Math.cos((j + c[1]) / RINGS * 1.75), p = at(up, (i + c[0]) / SEG * 6.2832, 0.95);
                    if (j + c[1] === RINGS) p[1] = -0.45;       // into the ground, where it falls away
                    q.push(vert(L, p, [p[0] - m[0], p[1] + 0.1, p[2] - m[1]], lit(p, 0.95), 0.51 + 0.48 * (flip ? 1 - c[0] : c[0]), 0.01 + 0.98 * c[1]));
                });
                L.idx.push(q[0], q[1], q[2], q[0], q[2], q[3]);
            }
            var many = Math.round(115 * r * r) + 24, off = roll() * 6.28;
            for (i = 0; i < many; i++) {
                var up = 1 - (i + 0.5) / many * 1.14, a = off + i * 2.39996, foot = at(up, a, 0.93);
                if (deep(foot) > 0.12) continue;
                var o = Math.sqrt(Math.max(0, 1 - up * up)), out = [Math.cos(a) * o, up, Math.sin(a) * o];
                // Up the side and a little out; on the crown whichever way it likes.
                var way = up > 0.75 ? roll() * 6.28 : a + Math.PI + (roll() - 0.5) * 1.1, w = up > 0.75 ? 1 : up;
                var g = [Math.cos(way) * w + out[0] * 0.5, Math.max(0, o) + out[1] * 0.5, Math.sin(way) * w + out[2] * 0.5], gl = Math.hypot(g[0], g[1], g[2]);
                var sx = g[1] * out[2] - g[2] * out[1], sy = g[2] * out[0] - g[0] * out[2], sz = g[0] * out[1] - g[1] * out[0], sl = Math.hypot(sx, sy, sz) || 1;
                var len = 0.24 + 0.08 * roll(), wide = len * 0.55, tone = 0.95 + 0.3 * roll(), turn = roll() < 0.5, c4 = [];
                [[-1, 0], [1, 0], [1, 1], [-1, 1]].forEach(function (c) {
                    var p = [foot[0] + sx / sl * wide * c[0] + g[0] / gl * len * c[1], foot[1] + sy / sl * wide * c[0] + g[1] / gl * len * c[1], foot[2] + sz / sl * wide * c[0] + g[2] / gl * len * c[1]];
                    c4.push(vert(L, p, [out[0], out[1] + 0.25, out[2]], lit(p, tone * (c[1] ? 1.22 : 0.8)), (c[0] < 0) !== turn ? 0.004 : 0.496, c[1] ? 0.996 : 0.004));
                });
                L.idx.push(c4[0], c4[1], c4[2], c4[0], c4[2], c4[3]);
            }
            // Flowers by the handful, five petals each, thicker towards the top.
            var posies = Math.round(20 * r) + 4;
            for (j = 0; j < posies; j++) {
                var pa = roll() * 6.28, pu = 1 - 0.72 * Math.pow(roll(), 1.3), some = 4 + Math.floor(roll() * 5);
                for (i = 0; i < some; i++) {
                    var fu = Math.max(0.1, Math.min(0.999, pu + (roll() - 0.5) * 0.18)), fa = pa + (roll() - 0.5) * 0.30 / Math.max(0.3, Math.sqrt(1 - fu * fu)) / r, c0 = at(fu, fa, 1.10);
                    if (deep(c0) > 0) continue;
                    var fo = Math.sqrt(1 - fu * fu), N = [Math.cos(fa) * fo + (roll() - 0.5) * 0.7, fu + 0.15, Math.sin(fa) * fo + (roll() - 0.5) * 0.7], nl = Math.hypot(N[0], N[1], N[2]);
                    var A = new THREE.Vector3(N[0] / nl, N[1] / nl, N[2] / nl), B = new THREE.Vector3(-Math.sin(fa), 0, Math.cos(fa)), C = new THREE.Vector3().crossVectors(A, B).normalize();
                    B.crossVectors(C, A);
                    var sz2 = 0.027 + 0.011 * roll(), spin = roll() * 6.28, mid = vert(F, c0, N, [0.80, 0.84, 0.62], 0, 0), e, h;
                    for (e = 0; e < 5; e++) {
                        var rim = [];
                        for (h = -1; h <= 1; h += 2) {
                            var t = spin + e * 1.2566 + h * 0.56, u = Math.cos(t) * sz2, v2 = Math.sin(t) * sz2, cup = 0.35 * sz2;
                            rim.push(vert(F, [c0[0] + B.x * u + C.x * v2 + A.x * cup, c0[1] + B.y * u + C.y * v2 + A.y * cup, c0[2] + B.z * u + C.z * v2 + A.z * cup], N, [0.97, 0.95, 0.91], 0, 0));
                        }
                        F.idx.push(mid, rim[0], rim[1]);
                    }
                }
            }
        });
        mesh(L, DW.sprigMat());
        var petal = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
        // A flower seen from its back has the light of its front, or the crown is dotted with brown.
        petal.onBeforeCompile = function (sh) {
            sh.vertexShader = sh.vertexShader.replace('#include <lights_lambert_vertex>',
                '#include <lights_lambert_vertex>\n#ifdef DOUBLE_SIDED\nvLightBack = vLightFront;\nvIndirectBack = vIndirectFront;\n#endif');
        };
        petal.customProgramCacheKey = function () { return 'azalea-petal'; };
        mesh(F, petal);
    }

    function addGardenProp(dg, kind) {
        GARDEN = {
            red: new THREE.MeshLambertMaterial({ color: 0xc8402a }),
            black: new THREE.MeshLambertMaterial({ color: 0x2a2624 }),
            stone: new THREE.MeshLambertMaterial({ color: 0x9a968c }),
            glow: new THREE.MeshBasicMaterial({ color: 0xffe2a8 })
        };
        var G = GARDEN, i, m;
        function part(geo, mat, x, y, z) {
            m = new THREE.Mesh(geo, mat);
            m.position.set(x, y, z);
            m.castShadow = true;
            m.receiveShadow = true;
            dg.add(m);
            return m;
        }
        if (kind === 'torii') {
            // Two posts leaning in a hair, the tie beam (nuki) through them,
            // and the kasagi on top: black, its ends swept up.
            for (i = -1; i <= 1; i += 2) {
                part(new THREE.CylinderGeometry(0.17, 0.21, 3.9, 10), G.red, i * 1.6, 1.95, 0).rotation.z = i * 0.025;
                part(new THREE.CylinderGeometry(0.26, 0.26, 0.3, 10), G.black, i * 1.6, 0.15, 0);
            }
            part(new THREE.BoxGeometry(4.0, 0.24, 0.22), G.red, 0, 3.05, 0);
            part(new THREE.BoxGeometry(0.22, 0.6, 0.18), G.red, 0, 3.45, 0);
            part(new THREE.BoxGeometry(4.5, 0.26, 0.36), G.red, 0, 3.86, 0);
            var kasa = new THREE.BoxGeometry(5.3, 0.22, 0.46, 12, 1, 1), kp = kasa.attributes.position;
            for (i = 0; i < kp.count; i++) { var kx = kp.getX(i) / 2.65; kp.setY(i, kp.getY(i) + 0.28 * kx * kx * kx * kx); }
            kasa.computeVertexNormals();
            part(kasa, G.black, 0, 4.1, 0);
        } else if (kind === 'toro') {
            // Base, post, the fire box (lit), its roof, and the jewel on top.
            part(new THREE.CylinderGeometry(0.42, 0.5, 0.22, 6), G.stone, 0, 0.11, 0);
            part(new THREE.CylinderGeometry(0.14, 0.17, 0.75, 8), G.stone, 0, 0.6, 0);
            part(new THREE.CylinderGeometry(0.36, 0.32, 0.14, 6), G.stone, 0, 1.04, 0);
            part(new THREE.BoxGeometry(0.42, 0.36, 0.42), G.stone, 0, 1.29, 0);
            part(new THREE.BoxGeometry(0.2, 0.18, 0.44), G.glow, 0, 1.3, 0);
            part(new THREE.BoxGeometry(0.44, 0.18, 0.2), G.glow, 0, 1.3, 0);
            part(new THREE.ConeGeometry(0.58, 0.32, 6), G.stone, 0, 1.63, 0);
            part(new THREE.SphereGeometry(0.11, 8, 6), G.stone, 0, 1.86, 0);
        }
    }

    // The stone a cairn is piled of: the theme's rock, in field stones (render-bushes.js).
    function cairnStone() {
        return R.surf.cairn || (R.surf.cairn = DW.cragify(new THREE.MeshLambertMaterial({ vertexColors: true, color: R.surf.walls.rock.color.clone().multiplyScalar(1.55) })));
    }

    function addAlpineProp(dg, d, kind, hole, theme) {
        var surf = R.surf.decor, stone = R.surf.walls.rock, m, i, k;
        function box(w, h, dd, mat, x, y, z) {
            var b = new THREE.Mesh(new THREE.BoxGeometry(w, h, dd), mat);
            b.position.set(x, y, z);
            b.castShadow = true;
            b.receiveShadow = true;
            dg.add(b);
            return b;
        }
        if (kind === 'cairn') {
            for (i = 0; i < 4; i++) {
                // Worn stones piled flat; they were four folded lumps of one grey.
                var sr = 0.46 - i * 0.08;
                m = new THREE.Mesh(DW.fieldStone(), cairnStone());
                m.scale.set(sr, sr * 0.92, sr * (1.05 + 0.1 * (i % 2)));
                m.position.set((i % 2 ? 0.05 : -0.04), 0.18 + i * 0.36, (i % 3 ? -0.04 : 0.05));
                m.rotation.y = i * 1.3;
                m.castShadow = true;
                dg.add(m);
            }
        } else if (kind === 'lift') {
            /* Towers every ten units along `yaw` for `w`, each standing on
               whatever ground is under it, a pair of cables strung between
               their heads and a chair on them every few units. */
            var len = d.w || 40, span = 10, n = Math.max(1, Math.round(len / span)), tops = [];
            var sy = Math.sin(d.yaw || 0), cy = Math.cos(d.yaw || 0);
            for (i = 0; i <= n; i++) {
                var lz = i * len / n;
                var gy = groundUnder(hole, theme, d.x + sy * lz, d.z + cy * lz) - dg.position.y;
                var top = gy + 6.2;
                box(0.32, top - gy, 0.32, surf.metalDark, 0, (top + gy) / 2, lz);
                box(2.0, 0.16, 0.24, surf.metalDark, 0, top, lz);
                tops.push(new THREE.Vector3(0, top, lz));
            }
            for (k = -1; k <= 1; k += 2) {
                for (i = 0; i < n; i++) {
                    var a = tops[i].clone(), b = tops[i + 1].clone(), seg = b.clone().sub(a);
                    var cab = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, seg.length(), 4), surf.metalDark);
                    cab.position.set(k * 0.9, (a.y + b.y) / 2 - 0.15, (a.z + b.z) / 2);
                    cab.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), seg.normalize());
                    dg.add(cab);
                    for (var t = 0.25; t < 1; t += 0.5) {
                        var cz = a.z + (b.z - a.z) * t, cyy = a.y + (b.y - a.y) * t - 0.15;
                        var chair = new THREE.Group();
                        chair.position.set(k * 0.9, cyy, cz);
                        var seatMat = k < 0 ? surf.buoyRed : surf.boatHull;
                        var hanger = new THREE.Mesh(new THREE.BoxGeometry(0.03, 1.0, 0.03), surf.metalDark);
                        hanger.position.set(0, -0.5, 0); hanger.castShadow = true; chair.add(hanger);
                        var seat = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.08, 0.5), seatMat);
                        seat.position.set(0, -1.0, 0); seat.castShadow = true; chair.add(seat);
                        var back = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.45, 0.06), seatMat);
                        back.position.set(0, -0.8, -0.24); back.castShadow = true; chair.add(back);
                        dg.add(chair);
                        (R.swings || (R.swings = [])).push({ g: chair, ph: i * 1.9 + t * 4.3 + k * 0.7 });
                    }
                }
            }
        } else if (kind === 'waterfall') {
            // A sheet of falling water from the lip it is placed on down to
            // whatever is at its foot, and the spray where it lands.
            var foot = groundUnder(hole, theme, d.x + Math.sin(d.yaw || 0) * 0.9, d.z + Math.cos(d.yaw || 0) * 0.9);
            var drop = Math.max(0.5, dg.position.y - foot), wide = d.w || 1.6;
            var tex = fallTexture().clone();
            tex.needsUpdate = true;
            tex.repeat.set(Math.max(1, wide / 1.2), Math.max(1, drop / 2.5));
            var sheet = new THREE.Mesh(new THREE.PlaneGeometry(wide, drop, 1, 4), new THREE.MeshBasicMaterial({
                map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide, color: 0xeaf8f6
            }));
            var sp = sheet.geometry.attributes.position;
            for (i = 0; i < sp.count; i++) {
                // Out over the lip at the top and plumb below it.
                var f = 0.5 - sp.getY(i) / drop;
                sp.setZ(i, 0.55 * (1 - f) * (1 - f) + 0.2);
            }
            sheet.position.set(0, -drop / 2, 0.15);
            dg.add(sheet);
            var mist = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false });
            /* The spray is as big as the fall that makes it: a spring three
               units off a quarry face under a mountain cataract's spray was
               a snowball sat in the pool. */
            var spray = Math.max(0.3, Math.min(1, drop / 8));
            for (i = 0; i < 5; i++) {
                m = new THREE.Mesh(new THREE.IcosahedronGeometry((0.45 + (i % 3) * 0.2) * spray, 1), mist);
                m.position.set((i - 2) * wide * 0.22, -drop + 0.25 * spray, (0.6 + (i % 2) * 0.3) * spray);
                dg.add(m);
            }
        }
    }

    /* The quarry's own dressing (courses.js → blocks, cart): cut stone
       stacked on a pallet to be taken away, three and two and one, and a
       tipping wagon on a stub of narrow-gauge track with a load of spoil in
       it. Built in the prop's own frame, facing +z, like the rest. */
    function addQuarryProp(dg, d, kind) {
        var S = R.surf;
        var stone = S.cutStone || (S.cutStone = [0xd9c6a2, 0xc9b28a, 0xe2d2b2].map(function (c) {
            return new THREE.MeshLambertMaterial({ color: c });
        }));
        var dark = S.decor.metalDark;
        var wood = S.quarryWood || (S.quarryWood = new THREE.MeshLambertMaterial({ color: 0x8a6a45 }));
        function box(w, h, l, mat, x, y, z, ry) {
            var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), mat);
            m.position.set(x, y, z);
            if (ry) m.rotation.y = ry;
            m.castShadow = true;
            m.receiveShadow = true;
            dg.add(m);
            return m;
        }
        if (kind === 'blocks') {
            box(2.2, 0.08, 0.8, wood, 0, 0.04, 0);
            var i, j, k = d.variant || 0;
            for (j = 0; j < 3; j++) {
                for (i = 0; i < 3 - j; i++) {
                    box(0.66, 0.46, 0.5, stone[(i + j + k) % 3], (i - (2 - j) / 2) * 0.7, 0.31 + j * 0.47, 0,
                        ((i * 7 + j * 3 + k) % 5 - 2) * 0.03);
                }
            }
            return;
        }
        // The cart: two rails and their sleepers, the wheels, the tub, and
        // the spoil heaped in it.
        var rail = S.cartRail || (S.cartRail = new THREE.MeshLambertMaterial({ color: 0x5e5a55 }));
        box(0.05, 0.05, 2.6, rail, -0.28, 0.06, 0);
        box(0.05, 0.05, 2.6, rail, 0.28, 0.06, 0);
        for (var s2 = -1.1; s2 <= 1.11; s2 += 0.44) box(0.8, 0.05, 0.12, wood, 0, 0.02, s2);
        var wheel = new THREE.CylinderGeometry(0.14, 0.14, 0.06, 10);
        [[-0.3, -0.32], [0.3, -0.32], [-0.3, 0.32], [0.3, 0.32]].forEach(function (p) {
            var m = new THREE.Mesh(wheel, dark);
            m.rotation.z = Math.PI / 2;
            m.position.set(p[0], 0.22, p[1]);
            dg.add(m);
        });
        var tub = S.cartTub || (S.cartTub = new THREE.MeshLambertMaterial({ color: 0xb04a32 }));
        box(0.66, 0.08, 1.0, dark, 0, 0.36, 0);
        box(0.06, 0.4, 1.0, tub, -0.33, 0.6, 0);
        box(0.06, 0.4, 1.0, tub, 0.33, 0.6, 0);
        box(0.66, 0.4, 0.06, tub, 0, 0.6, -0.5);
        box(0.66, 0.4, 0.06, tub, 0, 0.6, 0.5);
        var heap = new THREE.Mesh(new THREE.IcosahedronGeometry(0.36, 0), S.cutStone[1]);
        heap.scale.set(0.85, 0.5, 1.25);
        heap.position.set(0, 0.8, 0);
        heap.castShadow = true;
        dg.add(heap);
    }

    // The height a prop stands at: its own, or the ground (or water) under it.
    // A bar from a to b ([x, y, z]), thick `r`, `r2` at b, as a part to merge.
    function barPart(a, b, r, r2) {
        var from = new THREE.Vector3(a[0], a[1], a[2]), dir = new THREE.Vector3(b[0], b[1], b[2]).sub(from);
        var g = new THREE.CylinderGeometry(r2 || r, r, dir.length(), 5, 1, true);
        g.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(
            new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize())));
        g.translate(from.x + dir.x / 2, from.y + dir.y / 2, from.z + dir.z / 2);
        return { geo: g, x: 0, y: 0, z: 0 };
    }

    // Wire netting: one diamond of the weave, repeated, see-through.
    function chainLinkTexture() {
        var c = document.createElement('canvas'), n = c.width = c.height = 64, g = c.getContext('2d'), q;
        g.strokeStyle = '#fff'; g.lineWidth = 6;
        g.beginPath();
        for (q = -1; q <= 1; q++) {
            g.moveTo(q * n - 8, -8); g.lineTo(q * n + n + 8, n + 8);
            g.moveTo(q * n + n + 8, -8); g.lineTo(q * n - 8, n + 8);
        }
        g.stroke();
        var t = new THREE.CanvasTexture(c);
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = 4;
        return t;
    }

    /* A fence along `line` (world [x, z], courses.js → tyresoFences), its
       posts evenly spaced and each panel on its own ground. Variant 2 is the
       iron one by Tyresö's tees: 4 m of wire netting on slim steel posts, a
       rail at two thirds and long stays down from every post in `line` that
       is an end or carries a true third value. Variant 3 is the low one across
       the path from it, two red rails on dark posts. */
    function addLineFence(dg, d, hole, theme, M) {
        var U = 1 / G3.CONFIG.LONG_M, iron = d.variant === 2, H = (iron ? 4 : 0.95) * U, line = d.line, pts = [], i, k, n, t;
        for (i = 0; i + 1 < line.length; i++) {
            var a = line[i], b = line[i + 1];
            n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / ((iron ? 2.7 : 2.4) * U)));
            for (k = 0; k < n; k++) { t = k / n; pts.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, !k && (!i || a[2])]); }
        }
        pts.push([b[0], b[1], true]);
        var at = pts.map(function (p) { return [p[0] - d.x, groundUnder(hole, theme, p[0], p[1]) - dg.position.y, p[1] - d.z]; });
        var up = function (q, f) { return [at[q][0], at[q][1] + H * f, at[q][2]]; }, add = function (parts, mat) {
            var m = new THREE.Mesh(DW.mergePlacedGeos(parts, 0, 0, 0), mat);
            m.castShadow = true;
            dg.add(m);
        };
        var posts = [], rails = [], last = at.length - 1;
        if (!iron) {
            if (!M.redRail) {
                M.redRail = new THREE.MeshLambertMaterial({ color: 0x8c3a26 });
                M.darkPost = new THREE.MeshLambertMaterial({ color: 0x3a312c });
            }
            for (i = 0; i <= last; i++) posts.push(barPart(up(i, -0.2), up(i, 1), 0.012));
            for (i = 0; i < last; i++) rails.push(barPart(up(i, 0.88), up(i + 1, 0.88), 0.0105), barPart(up(i, 0.46), up(i + 1, 0.46), 0.0105));
            add(posts, M.darkPost); add(rails, M.redRail);
            return;
        }
        if (!M.chain) {
            M.chain = new THREE.MeshLambertMaterial({ color: 0x99a196, map: chainLinkTexture(), transparent: true, opacity: 0.8,
                side: THREE.DoubleSide, depthWrite: false });
            M.steel = new THREE.MeshLambertMaterial({ color: 0x8d9682 });
        }
        var P3 = [], UV = [], run = 0, cell = 0.1 * U;
        for (i = 0; i < last; i++) {
            var w = Math.hypot(at[i + 1][0] - at[i][0], at[i + 1][2] - at[i][2]), q = [up(i, 0.01), up(i + 1, 0.01), up(i + 1, 1), up(i, 1)];
            [0, 1, 2, 0, 2, 3].forEach(function (c) {
                P3.push(q[c][0], q[c][1], q[c][2]);
                UV.push((run + (c === 1 || c === 2 ? w : 0)) / cell, c > 1 ? H / cell : 0);
            });
            run += w;
            rails.push(barPart(up(i, 0.99), up(i + 1, 0.99), 0.0035), barPart(up(i, 0.62), up(i + 1, 0.62), 0.003));
        }
        var cloth = new THREE.BufferGeometry();
        cloth.setAttribute('position', new THREE.Float32BufferAttribute(P3, 3));
        cloth.setAttribute('uv', new THREE.Float32BufferAttribute(UV, 2));
        cloth.computeVertexNormals();
        dg.add(new THREE.Mesh(cloth, M.chain));
        for (i = 0; i <= last; i++) {
            posts.push(barPart(up(i, -0.05), up(i, 1), pts[i][2] ? 0.0085 : 0.006));
            for (k = -1; pts[i][2] && k <= 1; k += 2) {
                if (at[i + 2 * k]) posts.push(barPart(up(i, 0.98), up(i + 2 * k, 0.02), 0.0055), barPart(up(i, 0.5), up(i + k, 0.02), 0.0055));
            }
        }
        add(posts.concat(rails), M.steel);
    }

    /* A steel mast of Tyresö's 70 kV line: two lattice legs, three crossarms,
       all along the group's own x. The legs are bars, their bracing lines. */
    function addLatticeMast(g, H, M) {
        var U = 1 / G3.CONFIG.LONG_M, bars = [], lace = [], s, i, j, k, N = 13;
        if (!M.mast) {
            M.mast = new THREE.MeshLambertMaterial({ color: 0x59636a });
            M.lace = new THREE.LineBasicMaterial({ color: 0x59636a });
        }
        // Closer together downwards, as the bays of a real one are taller there.
        var lvl = function (k) { var t = k / N; return H * (1 - Math.pow(1 - t, 1.25)); };
        var half = function (y) { return (0.95 - 0.62 * Math.max(0, y) / H) * U; };
        var corner = function (s, j, y) {
            var h = half(y);
            return [s * 3.1 * U + (j === 0 || j === 3 ? -h : h), y, j < 2 ? -h : h];
        };
        for (s = -1; s <= 1; s += 2) {
            for (j = 0; j < 4; j++) {
                bars.push(barPart(corner(s, j, -0.15), corner(s, j, H), 0.016, 0.010));
                for (k = 0; k < N; k++) {
                    var a = corner(s, j, lvl(k)), b = corner(s, (j + 1) % 4, lvl(k + 1));
                    lace.push(a[0], a[1], a[2], b[0], b[1], b[2]);
                    a = corner(s, (j + 1) % 4, lvl(k)); b = corner(s, j, lvl(k + 1));
                    lace.push(a[0], a[1], a[2], b[0], b[1], b[2]);
                }
            }
        }
        for (i = 0; i < 3; i++) {
            var y = H - i * 4.3 * U;
            for (k = -1; k <= 1; k += 2) bars.push(barPart([-5.3 * U, y, k * 0.3 * U], [5.3 * U, y, k * 0.3 * U], 0.018));
        }
        LATTICE_WIRES.forEach(function (w) {
            var x = w[0] * U, y = H - w[1] * U;
            bars.push(barPart([x, y, 0], [x, y + 0.9 * U, 0], 0.012));
        });
        var m = new THREE.Mesh(DW.mergePlacedGeos(bars, 0, 0, 0), M.mast);
        m.castShadow = true;
        g.add(m);
        var lg = new THREE.BufferGeometry();
        lg.setAttribute('position', new THREE.Float32BufferAttribute(lace, 3));
        g.add(new THREE.LineSegments(lg, M.lace));
    }
    // Its seven wires: metres out along the arm, and down from the top.
    var LATTICE_WIRES = [[-5.2, 0.9], [5.2, 0.9], [-5.2, 5.2], [5.2, 5.2], [-5.2, 9.5], [0, 9.5], [5.2, 9.5]];

    function decorY(d, hole, theme) {
        var kind = d.kind;
        var x = d.x, y = d.y, z = d.z;
        if (!d.explicitY && hole) {
            var isAquatic = (kind === 'buoy' || kind === 'piling' || kind === 'boat' || kind === 'rowboat' || kind === 'sailboat');
            var w = P.waterAt ? P.waterAt(hole, x, z) : null;
            var surfTop = P.surfaceTop ? P.surfaceTop(hole, x, z) : null;
            if (isAquatic) {
                if (w) y = w.y;
                else if (theme && theme.surroundY !== undefined) y = theme.surroundY;
                else if (surfTop) y = surfTop.y;
            } else {
                if (surfTop) y = surfTop.y;
                else if (w) y = w.y;
                else if (theme && theme.surroundY !== undefined) y = theme.surroundY;
            }
        }
        return y;
    }

    function addDecor(group, item, theme, hole) {
        var d = item || {};
        var kind = d.kind;
        var x = d.x, y = decorY(d, hole, theme), z = d.z;
        var s = d.scale || 1;
        var yaw = d.yaw || 0;
        var dg = new THREE.Group();
        dg.position.set(x, y, z);
        dg.rotation.y = yaw;
        if (d.pitch) dg.rotation.x = d.pitch;
        if (d.roll) dg.rotation.z = d.roll;
        if (s !== 1) dg.scale.set(s, s, s);

        var surf = R.surf.decor;
        if (!surf) return;

        if (kind === 'planet') {
            // The rock under Little Planet's round lawn (cinder 3), a ball of it hanging over the lava.
            var pg = new THREE.IcosahedronGeometry(1, 4), pp = pg.attributes.position, pv = new THREE.Vector3();
            for (var pi = 0; pi < pp.count; pi++) {
                pv.fromBufferAttribute(pp, pi);
                var lump = 1 + 0.035 * Math.sin(pv.x * 7 + pv.z * 5) + 0.03 * Math.sin(pv.y * 9 + pv.x * 4);
                // Flat on top, inside the lawn.
                pp.setXYZ(pi, pv.x * lump * 0.985, Math.min(0, pv.y * lump), pv.z * lump * 0.985);
            }
            pg.computeVertexNormals();
            var rock = new THREE.Mesh(pg, new THREE.MeshLambertMaterial({ map: TX.rock('#7a5a4e'), color: 0xffffff }));
            rock.scale.set(d.r, d.r * 0.78, d.r);
            rock.position.y = 0.05;
            dg.add(rock);
        }
        if (kind === 'buoy') {
            // A floating nautical can/marker buoy.
            var keelGeo = new THREE.CylinderGeometry(0.12, 0.05, 0.35, 7);
            var keel = new THREE.Mesh(keelGeo, surf.metalDark);
            keel.position.y = -0.22;
            dg.add(keel);

            var floatGeo = new THREE.CylinderGeometry(0.28, 0.24, 0.38, 8);
            var floatMesh = new THREE.Mesh(floatGeo, d.variant === 1 ? surf.buoyYellow : surf.buoyRed);
            floatMesh.position.y = 0.12;
            floatMesh.castShadow = true;
            dg.add(floatMesh);

            var bandGeo = new THREE.CylinderGeometry(0.29, 0.29, 0.12, 8);
            var band = new THREE.Mesh(bandGeo, surf.buoyWhite);
            band.position.y = 0.15;
            dg.add(band);

            var topGeo = new THREE.ConeGeometry(0.18, 0.42, 8);
            var topMesh = new THREE.Mesh(topGeo, d.variant === 1 ? surf.buoyYellow : surf.buoyRed);
            topMesh.position.y = 0.48;
            topMesh.castShadow = true;
            dg.add(topMesh);

            var lampGeo = new THREE.SphereGeometry(0.06, 6, 6);
            var lamp = new THREE.Mesh(lampGeo, surf.buoyWhite);
            lamp.position.y = 0.72;
            dg.add(lamp);

            dg.rotation.z += 0.08;
            dg.rotation.x -= 0.05;
        } else if (kind === 'piling') {
            // A cluster of 3 timber mooring pilings with rope lashing.
            var p1 = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 1.8, 7), surf.wood);
            p1.position.set(0, 0.5, 0);
            p1.rotation.y = 0.3;
            p1.castShadow = true;
            p1.receiveShadow = true;
            dg.add(p1);

            var p2 = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.12, 1.5, 7), surf.wood);
            p2.position.set(-0.16, 0.35, 0.12);
            p2.rotation.z = -0.04;
            p2.castShadow = true;
            p2.receiveShadow = true;
            dg.add(p2);

            var p3 = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 1.3, 7), surf.wood);
            p3.position.set(0.14, 0.25, -0.10);
            p3.rotation.x = 0.05;
            p3.castShadow = true;
            p3.receiveShadow = true;
            dg.add(p3);

            var rope = new THREE.Mesh(new THREE.TorusGeometry(0.24, 0.04, 5, 10), surf.rope);
            rope.position.set(0, 0.82, 0);
            rope.rotation.x = Math.PI / 2;
            dg.add(rope);
        } else if (kind === 'bench') {
            // Outdoor slatted park bench.
            var legMat = surf.metalDark;
            var woodMat = surf.woodPale;
            var legGeo = new THREE.BoxGeometry(0.06, 0.44, 0.42);
            var leftLeg = new THREE.Mesh(legGeo, legMat);
            leftLeg.position.set(-0.48, 0.22, 0);
            leftLeg.castShadow = true;
            dg.add(leftLeg);

            var rightLeg = new THREE.Mesh(legGeo, legMat);
            rightLeg.position.set(0.48, 0.22, 0);
            rightLeg.castShadow = true;
            dg.add(rightLeg);

            var i;
            for (i = -1; i <= 1; i++) {
                var slat = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.035, 0.09), woodMat);
                slat.position.set(0, 0.44, i * 0.12);
                slat.castShadow = true;
                dg.add(slat);
            }

            var backSupportGeo = new THREE.BoxGeometry(0.05, 0.40, 0.05);
            var bs1 = new THREE.Mesh(backSupportGeo, legMat);
            bs1.position.set(-0.48, 0.60, -0.19);
            bs1.rotation.x = -0.15;
            dg.add(bs1);

            var bs2 = new THREE.Mesh(backSupportGeo, legMat);
            bs2.position.set(0.48, 0.60, -0.19);
            bs2.rotation.x = -0.15;
            dg.add(bs2);

            for (i = 0; i < 2; i++) {
                var backSlat = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.09, 0.03), woodMat);
                backSlat.position.set(0, 0.54 + i * 0.14, -0.18 - i * 0.02);
                backSlat.rotation.x = -0.15;
                backSlat.castShadow = true;
                dg.add(backSlat);
            }
        } else if (kind === 'boat' || kind === 'rowboat') {
            // Authentic 3D wooden rowboat or dinghy (CC0 Kenney Watercraft Kit).
            var modelName = (d.variant === 1) ? 'dinghy' : 'rowboat';
            var mesh = G3.getModelMesh ? G3.getModelMesh(modelName, surf.model) : null;
            if (mesh) {
                mesh.position.y = -0.12;
                mesh.scale.set(0.85, 0.85, 0.85);
                dg.add(mesh);
            }
            dg.rotation.z += 0.03;
            dg.rotation.x -= 0.02;
        } else if (kind === 'sailboat') {
            // Elegant single-masted coastal sailboat (CC0 Kenney Watercraft Kit).
            var sMesh = G3.getModelMesh ? G3.getModelMesh('sailboat', surf.model) : null;
            if (sMesh) {
                sMesh.position.y = -0.18;
                sMesh.scale.set(0.75, 0.75, 0.75);
                dg.add(sMesh);
            }
            dg.rotation.z += 0.02;
            dg.rotation.x -= 0.01;
        } else if (kind === 'skyline' || kind === 'cabinet' || kind === 'marquee' || kind === 'lamp' ||
                   kind === 'jukebox' || kind === 'claw' || kind === 'fruit') {
            addArcadeProp(dg, d, kind);
        } else if (kind === 'manor' || kind === 'chalet' || kind === 'pagoda' || kind === 'shrine') {
            DW.addBuilding(dg, kind);
        } else if (kind === 'cairn' || kind === 'lift' || kind === 'waterfall') {
            addAlpineProp(dg, d, kind, hole, theme);
        } else if (kind === 'torii' || kind === 'toro') {
            addGardenProp(dg, kind);
            // A lantern is eight pieces and a pagoda twenty-odd: a draw a colour, not a draw a piece.
            DW.mergeStaticGroup(dg);
        } else if (kind === 'azalea') {
            addAzalea(dg, d);
        } else if (kind === 'pin' || kind === 'net' || kind === 'hedge' ||
                   kind === 'farmhouse' || kind === 'footbridge' || kind === 'pylon' ||
                   kind === 'bale' || kind === 'bellpost' || kind === 'sleeper' || kind === 'svegpost') {
            addLyngProp(dg, d, kind, hole, theme);
            if (hole && hole.estate && dg.children.length >= 4) DW.mergeStaticGroup(dg);
        } else if (kind === 'blocks' || kind === 'cart') {
            addQuarryProp(dg, d, kind);
        } else if (kind === 'dialface') {
            addDialFace(dg);
        } else if (kind === 'turbine') {
            addTurbine(dg, d);
        } else if (PROP_SCALE[kind]) {
            // Land props from the CC0 kits: barrel, crate, palm, pine, sign, windmill.
            var pMesh = G3.getModelMesh ? G3.getModelMesh(kind, surf.model) : null;
            if (pMesh) {
                var ps = PROP_SCALE[kind];
                pMesh.scale.set(ps, ps, ps);
                dg.add(pMesh);
            }
        } else if (kind === 'bin') {
            // Park / course waste receptacle
            var binGeo = new THREE.CylinderGeometry(0.20, 0.18, 0.58, 8);
            var binMesh = new THREE.Mesh(binGeo, surf.binBody);
            binMesh.position.y = 0.29;
            binMesh.castShadow = true;
            dg.add(binMesh);

            var lidGeo = new THREE.CylinderGeometry(0.22, 0.22, 0.06, 8);
            var lid = new THREE.Mesh(lidGeo, surf.metalDark);
            lid.position.y = 0.60;
            dg.add(lid);
        }

        group.add(dg);
        /* Anything floating rides the water rather than standing on it: it
           rises and falls and rolls a little, each at a rate of its own. A
           piling is driven into the bottom and stays put. */
        if (kind === 'buoy' || kind === 'boat' || kind === 'rowboat' || kind === 'sailboat') {
            (R.bobbers || (R.bobbers = [])).push({
                g: dg, y: dg.position.y, rx: dg.rotation.x, rz: dg.rotation.z,
                ph: (x * 1.7 + z * 2.3) % 6.283, k: kind === 'buoy' ? 1.6 : 1
            });
        } else if (kind === 'palm' || kind === 'pine') {
            (R.canopies || (R.canopies = [])).push({
                g: dg, k: kind === 'palm' ? 0.04 : 0.028,
                ph: (x * 1.3 + z * 2.1) % 6.283, x: x, z: z,
                rx: dg.rotation.x, rz: dg.rotation.z
            });
        }
    }

    /* ── the arcade's dressings (courses.skyline, cabinet, marquee, lamp) ──

       All four are self-lit (MeshBasicMaterial): the parlour is a basement at
       night and what you see of a city or a cabinet in the dark is its
       lights. The windows and the screen are one small canvas each, drawn
       once and shared, so a skyline of a dozen towers is a dozen boxes and
       one texture. Nothing here is solid — decor never is (courses.decor). */
    var _arcadeTex = {};
    function arcadeTex(name) {
        if (_arcadeTex[name]) return _arcadeTex[name];
        var cv = document.createElement('canvas'), g2, i, j, rnd = seededRandom(name.length * 97 + 13);
        if (name === 'windows') {
            cv.width = 64; cv.height = 64;
            g2 = G3.paper(cv);
            g2.fillStyle = '#120a1f'; g2.fillRect(0, 0, 64, 64);
            var lit = ['#ffd58a', '#ffe9b8', '#7fe8ff', '#ff8fd0'];
            for (i = 0; i < 4; i++) for (j = 0; j < 8; j++) {
                var r = rnd();
                g2.fillStyle = r < 0.42 ? '#241736' : lit[Math.floor(rnd() * lit.length)];
                g2.fillRect(i * 16 + 4, j * 8 + 2, 8, 4);
            }
        } else if (name === 'screen') {
            cv.width = 64; cv.height = 64;
            g2 = G3.paper(cv);
            var gr = g2.createLinearGradient(0, 0, 0, 64);
            gr.addColorStop(0, '#1b0e3d'); gr.addColorStop(1, '#3a1260');
            g2.fillStyle = gr; g2.fillRect(0, 0, 64, 64);
            g2.fillStyle = '#ff4fa3'; g2.fillRect(8, 40, 48, 3);
            for (i = 0; i < 6; i++) { g2.fillStyle = i % 2 ? '#3ee0ff' : '#ffd23f'; g2.fillRect(10 + i * 8, 14 + (i % 3) * 6, 5, 5); }
        } else if (name === 'reels') {
            cv.width = 192; cv.height = 64;
            g2 = G3.paper(cv);
            for (i = 0; i < 3; i++) {
                g2.fillStyle = '#fbf6ea'; g2.fillRect(i * 64 + 4, 2, 56, 60);
                g2.fillStyle = '#d8283a'; g2.font = 'bold 48px sans-serif';
                g2.textAlign = 'center'; g2.textBaseline = 'middle';
                g2.fillText('7', i * 64 + 32, 34);
            }
        } else {
            // A marquee's words, in neon: the glow is the canvas's own shadow.
            cv.width = 512; cv.height = 96;
            g2 = G3.paper(cv);
            g2.fillStyle = '#0d0618'; g2.fillRect(0, 0, 512, 96);
            g2.font = 'bold 62px sans-serif'; g2.textAlign = 'center'; g2.textBaseline = 'middle';
            g2.shadowColor = '#ff4fa3'; g2.shadowBlur = 18;
            g2.fillStyle = '#ffd1ec'; g2.fillText(name.slice(5), 256, 50);
            g2.strokeStyle = '#3ee0ff'; g2.lineWidth = 4; g2.shadowColor = '#3ee0ff';
            g2.strokeRect(8, 8, 496, 80);
        }
        var tex = G3.paperTex(cv);
        if (name === 'windows') { tex.wrapS = tex.wrapT = THREE.RepeatWrapping; }
        _arcadeTex[name] = tex;
        return tex;
    }

    function seededRandom(seed) {
        var s = (seed % 2147483647 + 2147483647) % 2147483647 || 1;
        return function () { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
    }

    var ARCADE_HUES = [0xff4fa3, 0x3ee0ff, 0xffd23f, 0x9b6bff];

    function addArcadeProp(dg, d, kind) {
        var m, geo, i, rnd = seededRandom(Math.round(d.x * 131 + d.z * 977) + 7);
        if (kind === 'skyline') {
            /* Towers along local x, d.w long, standing on the floor. The window
               texture is repeated by each face's own size so a tall tower has
               more floors rather than taller windows. */
            var len = d.w || 8, x0 = -len / 2, roof = new THREE.MeshBasicMaterial({ color: 0x150c22 });
            var win = new THREE.MeshBasicMaterial({ map: arcadeTex('windows') });
            var tallest = null, tH = 0;
            while (x0 < len / 2 - 0.4) {
                var bw = 0.7 + rnd() * 0.7, bd = 0.8 + rnd() * 0.8, bh = 2.4 + rnd() * 4.6;
                geo = new THREE.BoxGeometry(bw, bh, bd);
                var uv = geo.attributes.uv;
                for (i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * bw * 1.4, uv.getY(i) * bh * 0.9);
                // Its walls and its roof apart (a box's faces are six to an index), so the row fuses into two meshes.
                var faces = Array.prototype.slice.call(geo.index.array), top = geo.clone();
                geo.clearGroups(); top.clearGroups();
                top.setIndex(faces.splice(12, 12));
                geo.setIndex(faces);
                m = new THREE.Mesh(geo, win);
                m.position.set(x0 + bw / 2, bh / 2, (rnd() - 0.5) * 0.8);
                dg.add(m);
                top = new THREE.Mesh(top, roof);
                top.position.copy(m.position);
                dg.add(top);
                if (bh > tH) { tH = bh; tallest = m; }
                x0 += bw + 0.08 + rnd() * 0.25;
            }
            if (tallest) {
                // A red light on the tallest roof, blinking (glowPosts).
                var beacon = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6),
                    new THREE.MeshBasicMaterial({ color: 0xff3344 }));
                beacon.position.set(tallest.position.x, tH + 0.12, tallest.position.z);
                beacon.userData.moves = true;
                dg.add(beacon);
                (R.lamps || (R.lamps = [])).push({ mesh: beacon, k: -1, blink: true });
            }
            DW.fuse(dg);
        } else if (kind === 'cabinet') {
            /* An upright, by its side profile: the classic cabinet outline —
               kick plate, control panel jutting out, the screen set back
               under the marquee's overhang — extruded across its width, with
               a neon line round both sides so it reads as a machine from
               behind as well as from in front. A box with a screen on it read
               as a box. */
            var hue = ARCADE_HUES[d.variant % ARCADE_HUES.length];
            var shell = new THREE.MeshLambertMaterial({ color: new THREE.Color(hue).multiplyScalar(0.3) });
            var side = new THREE.Shape(), prof = [
                [0.36, 0], [0.36, 0.86], [0.56, 0.98], [0.5, 1.06], [0.22, 1.12],
                [0.3, 1.78], [0.46, 1.84], [0.46, 2.1], [-0.4, 2.1], [-0.4, 0]
            ];
            side.moveTo(prof[0][0], prof[0][1]);
            for (i = 1; i < prof.length; i++) side.lineTo(prof[i][0], prof[i][1]);
            side.closePath();
            geo = new THREE.ExtrudeGeometry(side, { depth: 0.86, bevelEnabled: false });
            geo.rotateY(-Math.PI / 2);            // profile in (z, y), extruded along x
            geo.translate(0.43, 0, 0);
            m = new THREE.Mesh(geo, shell);
            m.castShadow = true;
            dg.add(m);
            var trim = new THREE.LineBasicMaterial({ color: hue });
            [-0.435, 0.435].forEach(function (sx) {
                var pts = prof.concat([prof[0]]).map(function (q) { return new THREE.Vector3(sx, q[1], q[0]); });
                dg.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), trim));
            });
            // The screen, lying in the recess between the panel and the hood.
            m = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.62), new THREE.MeshBasicMaterial({ map: arcadeTex('screen') }));
            m.position.set(0, 1.45, 0.27); m.rotation.x = -0.12; dg.add(m);
            m = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.22), new THREE.MeshBasicMaterial({ color: hue }));
            m.position.set(0, 1.97, 0.465); dg.add(m);
            for (i = 0; i < 3; i++) {
                m = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.04, 10),
                    new THREE.MeshBasicMaterial({ color: ARCADE_HUES[(d.variant + i + 1) % ARCADE_HUES.length] }));
                m.position.set(-0.2 + i * 0.2, 1.03, 0.44); m.rotation.x = 0.55; dg.add(m);
            }
            // And the light it throws on the floor in front of it.
            m = new THREE.Mesh(new THREE.CircleGeometry(0.9, 24), new THREE.MeshBasicMaterial({
                color: hue, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false
            }));
            m.rotation.x = -Math.PI / 2; m.position.set(0, 0.02, 0.7); dg.add(m);
        } else if (kind === 'jukebox') {
            /* A jukebox: a cabinet with a round head, a lit arch over the
               front and a row of coloured tubes standing in the grille. */
            var jh = ARCADE_HUES[d.variant % ARCADE_HUES.length];
            var wood = new THREE.MeshLambertMaterial({ color: 0x3a1f2e });
            m = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.15, 0.62), wood);
            m.position.y = 0.575; m.castShadow = true; dg.add(m);
            m = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 0.62, 24, 1, false, -Math.PI / 2, Math.PI), wood);
            m.rotation.x = Math.PI / 2; m.rotation.z = Math.PI / 2; m.position.y = 1.15; dg.add(m);
            m = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.05, 8, 24, Math.PI), new THREE.MeshBasicMaterial({ color: jh }));
            m.position.set(0, 1.15, 0.32); dg.add(m);
            for (i = 0; i < 5; i++) {
                m = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.62, 8),
                    new THREE.MeshBasicMaterial({ color: ARCADE_HUES[(d.variant + i) % ARCADE_HUES.length] }));
                m.position.set(-0.3 + i * 0.15, 0.62, 0.32); dg.add(m);
            }
            m = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.3), new THREE.MeshBasicMaterial({ map: arcadeTex('screen') }));
            m.position.set(0, 1.12, 0.315); dg.add(m);
        } else if (kind === 'claw') {
            /* A claw machine: a lit base, a glass case with prizes heaped in
               it and the claw hanging over them, and a sign on the roof. */
            var ch = ARCADE_HUES[d.variant % ARCADE_HUES.length];
            var baseMat = new THREE.MeshLambertMaterial({ color: new THREE.Color(ch).multiplyScalar(0.45) });
            m = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.85, 1.0), baseMat);
            m.position.y = 0.425; m.castShadow = true; dg.add(m);
            m = new THREE.Mesh(new THREE.BoxGeometry(0.96, 1.0, 0.96), new THREE.MeshPhongMaterial({
                color: 0xbfe8ff, transparent: true, opacity: 0.22, shininess: 120, specular: 0xffffff, depthWrite: false
            }));
            m.position.y = 1.35; dg.add(m);
            for (i = 0; i < 7; i++) {
                m = new THREE.Mesh(new THREE.SphereGeometry(0.11 + rnd() * 0.05, 10, 8),
                    new THREE.MeshLambertMaterial({ color: ARCADE_HUES[i % ARCADE_HUES.length] }));
                m.position.set((rnd() - 0.5) * 0.65, 0.95 + rnd() * 0.12, (rnd() - 0.5) * 0.65); dg.add(m);
            }
            m = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.5, 6), R.surf.decor.metalDark);
            m.position.set(0.1, 1.6, 0); dg.add(m);
            m = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.16, 6, 1, true), R.surf.chrome || R.surf.decor.metalDark);
            m.position.set(0.1, 1.3, 0); m.rotation.x = Math.PI; dg.add(m);
            m = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.22, 1.0), new THREE.MeshBasicMaterial({ color: ch }));
            m.position.y = 1.96; dg.add(m);
        } else if (kind === 'fruit') {
            /* A fruit machine: three reels showing sevens behind a window, a
               lit crown, and the lever down the right-hand side. */
            var fh = ARCADE_HUES[d.variant % ARCADE_HUES.length];
            var fbody = new THREE.MeshLambertMaterial({ color: new THREE.Color(fh).multiplyScalar(0.4) });
            m = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.7, 0.62), fbody);
            m.position.y = 0.85; m.castShadow = true; dg.add(m);
            m = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.3), new THREE.MeshBasicMaterial({ map: arcadeTex('reels') }));
            m.position.set(0, 1.2, 0.315); dg.add(m);
            m = new THREE.Mesh(new THREE.BoxGeometry(0.87, 0.24, 0.64), new THREE.MeshBasicMaterial({ color: fh }));
            m.position.y = 1.82; dg.add(m);
            m = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.55, 8), R.surf.chrome || R.surf.decor.metalDark);
            m.position.set(0.5, 1.25, 0.05); dg.add(m);
            m = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 10), new THREE.MeshBasicMaterial({ color: 0xff3344 }));
            m.position.set(0.5, 1.55, 0.05); dg.add(m);
        } else if (kind === 'marquee') {
            var mw = d.w || 4;
            var sign = new THREE.Mesh(new THREE.PlaneGeometry(mw, mw * 96 / 512),
                new THREE.MeshBasicMaterial({ map: arcadeTex('text:' + (d.text || 'ARCADE')), side: THREE.DoubleSide }));
            // Faces -z, back down the table to whoever is reading it.
            sign.position.y = 2.6; sign.rotation.y = Math.PI; dg.add(sign);
            for (i = -1; i <= 1; i += 2) {
                m = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 6), R.surf.decor.metalDark);
                m.position.set(i * mw * 0.4, 1.3, -0.03); dg.add(m);
            }
        } else {
            // A lamp in the baize: a round insert, or an arrow along +z.
            var col = ARCADE_HUES[d.variant >> 1 & 3], shape;
            if (d.variant & 1) {
                shape = new THREE.Shape();
                shape.moveTo(0, 0.26); shape.lineTo(0.17, -0.12); shape.lineTo(0, -0.04); shape.lineTo(-0.17, -0.12);
                shape.closePath();
                geo = new THREE.ShapeGeometry(shape);
            } else {
                geo = new THREE.CircleGeometry(0.13, 20);
            }
            var lampMat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.5, depthWrite: false });
            m = new THREE.Mesh(geo, lampMat);
            m.rotation.x = -Math.PI / 2;
            if (d.variant & 1) m.rotation.z = Math.PI;      // +z after the lay-down
            // Over the baize's blades rather than under them (SHELL_HEIGHT).
            m.position.y = DW.SHELL_HEIGHT.green + 0.01;
            dg.add(m);
            var lamps = R.lamps || (R.lamps = []);
            lamps.push({ mesh: m, k: lamps.filter(function (l) { return !l.blink; }).length });
        }
    }

    /* The Whale's whale (courses.js, seaside 2). `o` is where her back starts,
       the way it runs, its width and length, and the pad the ball rolls on:
       built along local +z, with the top of her at that pad's own height, so
       what is drawn is the ground. She blows now and then. */
    var WHALE_BLOW = 6, WHALE_JET = 24;
    function addWhale(group, o) {
        var g = new THREE.Group(), body = new THREE.Group(), i, k, a;
        g.position.set(o.x, 0, o.z);
        g.userData.moves = true;   // or render.js freezes her where she was built
        g.rotation.y = o.yaw;
        g.add(body);
        var hl = o.len / 2, hw = o.w / 2, N = 96;
        // The height of her back at a point of hers: the ground the ball rolls on.
        var sn = Math.sin(o.yaw), cs = Math.cos(o.yaw);
        // Down under the quays, one of which has a hollow in it.
        function under(wx, wz) { return 1.2 * Math.max(0, o.pad.x - wx - 0.12, wz - o.pad.z - o.pad.d - 0.12); }
        function backY(x, z) {
            var wx = o.x + x * cs + z * sn, wz = o.z - x * sn + z * cs, q = o.pad;
            return Math.max(0, G3.physics.padHeight(q, wx, wz) - q.y) - under(wx, wz);
        }
        // Rings from the middle of the back out over the shoulder and down.
        var RINGS = [];
        for (k = 0; k <= 14; k++) RINGS.push([k / 14, -0.02, 0x46687f]);
        RINGS = RINGS.concat([[1.05, -0.05, 0x3d5c73],
            [1.12, -0.18, 0x36536a], [1.17, -0.42, 0x2f485d], [1.12, -0.7, 0x9fb4bb], [0.9, -1.0, 0xc4d2d4]]);
        var pos = [], col = [], idx = [], c = new THREE.Color();
        RINGS.forEach(function (r) {
            c.setHex(r[2]).convertSRGBToLinear();
            for (i = 0; i < N; i++) {
                a = i / N * Math.PI * 2;
                var ca = Math.cos(a), sa = Math.sin(a);
                var x = Math.sign(ca) * Math.pow(Math.abs(ca), 0.4) * hw, z = Math.sign(sa) * Math.pow(Math.abs(sa), 0.4) * hl;
                // The shoulder goes out by as much on every side.
                var out = r[0] > 1 ? (r[0] - 1) * 1.6 : 0;
                var px = x * Math.min(1, r[0]), pz = hl + z * Math.min(1, r[0]);
                pos.push(px + ca * out, r[1] + (r[0] <= 1 ? backY(px, pz) :
                    -under(o.x + (px + ca * out) * cs + (pz + sa * out) * sn, o.z - (px + ca * out) * sn + (pz + sa * out) * cs)), pz + sa * out);
                col.push(c.r, c.g, c.b);
            }
        });
        for (k = 0; k < RINGS.length - 1; k++) for (i = 0; i < N; i++) {
            var p = k * N + i, q = k * N + (i + 1) % N;
            idx.push(p, q, p + N, q, q + N, p + N);
        }
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        geo.setIndex(idx);
        geo.computeVertexNormals();
        var skin = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
        var hide = new THREE.MeshLambertMaterial({ color: 0x2a4256, side: THREE.DoubleSide });
        var white = new THREE.MeshLambertMaterial({ color: 0xeef3f2 });
        var dark = new THREE.MeshLambertMaterial({ color: 0x141c24 });
        var back = new THREE.Mesh(geo, skin);
        back.receiveShadow = true;
        body.add(back);
        function ball(mat, r, x, y, z, sx, sy, sz) {
            var m = new THREE.Mesh(new THREE.SphereGeometry(r, 18, 12), mat);
            m.position.set(x, y, z);
            m.scale.set(sx, sy, sz);
            body.add(m);
            return m;
        }
        // An eye either side near the far quay, and a flipper behind each.
        [-1, 1].forEach(function (s) {
            ball(white, 0.13, s * (hw + 0.2), -0.24, o.len * 0.7, 0.6, 1, 1);
            ball(dark, 0.08, s * (hw + 0.27), -0.23, o.len * 0.7, 0.6, 1, 1);
            ball(hide, 0.5, s * (hw + 0.55), -0.5, o.len * 0.5, 1.25, 0.16, 0.6).rotation.set(0, s * 0.5, -s * 0.3);
        });
        // The blowhole.
        var hole = new THREE.Mesh(new THREE.CircleGeometry(0.13, 20), dark);
        hole.rotation.x = -Math.PI / 2;
        hole.scale.y = 1.4;
        hole.position.set(0, backY(0, o.len * 0.62) - 0.008, o.len * 0.62);
        body.add(hole);
        // The tail, out of the water on the harbour side.
        var way = new THREE.CatmullRomCurve3([[0.4, -0.5, 1.5], [1.4, -0.62, 1.0], [2.2, -0.35, 0.7], [2.6, 0.35, 0.6], [2.55, 0.95, 0.6]]
            .map(function (v) { return new THREE.Vector3(v[0], v[1], v[2]); }));
        var tube = new THREE.TubeGeometry(way, 28, 1, 12, false), tp = tube.attributes.position, at = new THREE.Vector3();
        for (i = 0; i <= 28; i++) {
            way.getPointAt(i / 28, at);
            var fat = 0.52 - 0.40 * i / 28;
            for (k = 0; k <= 12; k++) {
                var n = i * 13 + k;
                tp.setXYZ(n, at.x + (tp.getX(n) - at.x) * fat, at.y + (tp.getY(n) - at.y) * fat, at.z + (tp.getZ(n) - at.z) * fat);
            }
        }
        tube.computeVertexNormals();
        body.add(new THREE.Mesh(tube, hide));
        var fl = new THREE.Shape();
        fl.moveTo(0, -0.1);
        fl.bezierCurveTo(0.25, 0.1, 0.7, 0.15, 0.95, 0.5);
        fl.bezierCurveTo(0.6, 0.5, 0.25, 0.42, 0, 0.26);
        fl.bezierCurveTo(-0.25, 0.42, -0.6, 0.5, -0.95, 0.5);
        fl.bezierCurveTo(-0.7, 0.15, -0.25, 0.1, 0, -0.1);
        var fluke = new THREE.Mesh(new THREE.ExtrudeGeometry(fl, { depth: 0.05, bevelEnabled: true,
            bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2, curveSegments: 10 }), hide);
        fluke.position.set(2.55, 0.92, 0.57);
        fluke.rotation.y = -0.5;
        body.add(fluke);
        // The spout.
        var jet = [], mist = new THREE.SpriteMaterial({ map: TX.dot, color: 0xf2fbff, transparent: true, opacity: 0.55, depthWrite: false });
        for (i = 0; i < WHALE_JET; i++) {
            var sp = new THREE.Sprite(mist);
            sp.visible = false;
            g.add(sp);
            jet.push(sp);
        }
        group.add(g);
        var top = backY(0, o.len * 0.62);
        return {
            body: body,
            // She stays up, and blows for a moment every WHALE_BLOW seconds.
            step: function (f, cr, clock) {
                var since = clock % WHALE_BLOW, blow = since < 1.6 ? Math.sin(Math.PI * since / 1.6) : 0;
                for (var j = 0; j < WHALE_JET; j++) {
                    var s = jet[j], t = (clock * 1.5 + j / WHALE_JET) % 1, b = j * 2.4;
                    s.visible = blow > 0.02;
                    if (!s.visible) continue;
                    var h = 4 * t * (1.25 - t) * 1.1, w = 0.03 + t * t * 0.55;
                    s.position.set(Math.cos(b) * w, top + h * (0.4 + 0.6 * blow), o.len * 0.62 + Math.sin(b) * w);
                    s.scale.setScalar(0.1 + t * 0.2);
                }
            }
        };
    }


    /* A clock's face let into a floor (The Carousel): the chapter ring, the
       minute track and the numerals in old brass, and nothing between them, so
       the green shows through. XII is up the hole from the tee. */
    var _dialFace = null;
    function addDialFace(dg) {
        if (!_dialFace) {
            var cv = document.createElement('canvas'), s = 1024, c = s / 2, i, a, k;
            cv.width = cv.height = s;
            var g = G3.paper(cv), NUM = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
            g.strokeStyle = g.fillStyle = '#e0bb62';
            [[0.985, 9], [0.90, 4], [0.66, 6]].forEach(function (r) {
                g.lineWidth = r[1]; g.beginPath(); g.arc(c, c, c * r[0], 0, 6.2832); g.stroke();
            });
            for (i = 0; i < 60; i++) {
                a = i / 60 * Math.PI * 2; k = i % 5 ? 4 : 10;
                g.lineWidth = k; g.beginPath();
                g.moveTo(c + Math.sin(a) * c * 0.90, c - Math.cos(a) * c * 0.90);
                g.lineTo(c + Math.sin(a) * c * 0.97, c - Math.cos(a) * c * 0.97); g.stroke();
            }
            g.textAlign = 'center'; g.textBaseline = 'middle';
            g.font = 'bold ' + Math.round(s * 0.09) + 'px Georgia, "Times New Roman", serif';
            for (i = 0; i < 12; i++) {
                a = i / 12 * Math.PI * 2;
                g.save(); g.translate(c + Math.sin(a) * c * 0.78, c - Math.cos(a) * c * 0.78); g.rotate(a);
                g.fillText(NUM[i], 0, 0); g.restore();
            }
            var tex = G3.paperTex(cv);
            tex.anisotropy = 4;
            _dialFace = new THREE.MeshLambertMaterial({ map: tex, transparent: true, depthWrite: false,
                polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
        }
        var geo = new THREE.CircleGeometry(1, 64);
        geo.rotateX(-Math.PI / 2);
        geo.rotateY(Math.PI);          // up the canvas is up the hole (+z)
        var m = new THREE.Mesh(geo, _dialFace);
        m.receiveShadow = true;
        dg.add(m);
    }

    /* A blade drawn as a clock's double-ended hand, in the box the ball meets:
       dark steel sides, and a gilt spade hand painted along the top. */
    var _hand = null;
    function clockHand(geo, wall) {
        if (!_hand) {
            var cv = document.createElement('canvas');
            cv.width = 1024; cv.height = 48;
            var g = G3.paper(cv);
            g.fillStyle = '#23262c'; g.fillRect(0, 0, 1024, 48);
            g.fillStyle = '#d9ad4e';
            g.beginPath();
            g.moveTo(8, 24); g.lineTo(120, 4); g.lineTo(100, 17); g.lineTo(924, 17); g.lineTo(904, 4);
            g.lineTo(1016, 24); g.lineTo(904, 44); g.lineTo(924, 31); g.lineTo(100, 31); g.lineTo(120, 44);
            g.closePath(); g.fill();
            var side = new THREE.MeshPhongMaterial({ color: 0x2b2f37, shininess: 40, specular: 0x444a55 });
            var top = new THREE.MeshLambertMaterial({ map: G3.paperTex(cv) });
            _hand = [side, side, top, side, side, side];   // BoxGeometry's faces: ±x, +y, -y, ±z
        }
        return _hand;
    }

    /* A wind turbine (courses.autoGround, from OSM's `generator:source=wind`
       nodes): a tapered white tower `d.h` units to the hub, a nacelle, and a
       three-bladed rotor `d.w` units in radius that turns (R.rotors,
       bobDecor). Drawn at life size, so a 40 m hub stands over the trees the
       way it does from the real tee: the landmark a course is known by. The
       rotor faces the group's -z, so `yaw` is the way the wind comes from. */
    var _turbineGeo = null;
    function addTurbine(dg, d) {
        var h = d.h || 7.5, r = d.w || 3.5;
        if (!_turbineGeo) {
            // One blade along +y from the hub: wide at the root, a thin tip,
            // and a little twist so it catches the light as it turns.
            var sh = new THREE.Shape();
            sh.moveTo(-0.5, 0); sh.lineTo(0.5, 0); sh.lineTo(0.35, 0.22); sh.lineTo(0.08, 1); sh.lineTo(-0.04, 1);
            sh.lineTo(-0.3, 0.25); sh.lineTo(-0.5, 0);
            var bg = new THREE.ShapeGeometry(sh);
            bg.rotateY(0.18);
            _turbineGeo = { blade: bg, white: new THREE.MeshLambertMaterial({ color: 0xe8ebec, side: THREE.DoubleSide }),
                grey: new THREE.MeshLambertMaterial({ color: 0xb9bfc3 }), dark: new THREE.MeshLambertMaterial({ color: 0x3b4247 }) };
        }
        var tower = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.05, r * 0.085, h, 14), _turbineGeo.white);
        tower.position.y = h / 2;
        tower.castShadow = true;
        dg.add(tower);
        var nac = new THREE.Mesh(new THREE.BoxGeometry(r * 0.16, r * 0.15, r * 0.42), _turbineGeo.white);
        nac.position.set(0, h + r * 0.02, r * 0.1);
        nac.castShadow = true;
        dg.add(nac);
        // The maker's dark band along either side of the nacelle.
        var band = new THREE.Mesh(new THREE.BoxGeometry(r * 0.164, r * 0.05, r * 0.3), _turbineGeo.dark);
        band.position.set(0, h + r * 0.03, r * 0.13);
        dg.add(band);
        var rotor = new THREE.Group();
        rotor.position.set(0, h + r * 0.02, -r * 0.14);
        var hub = new THREE.Mesh(new THREE.ConeGeometry(r * 0.075, r * 0.16, 12), _turbineGeo.grey);
        hub.rotation.x = -Math.PI / 2;
        rotor.add(hub);
        for (var k = 0; k < 3; k++) {
            var b = new THREE.Mesh(_turbineGeo.blade, _turbineGeo.white);
            b.scale.set(r * 0.13, r, 1);
            b.rotation.z = k * Math.PI * 2 / 3;
            b.castShadow = true;
            rotor.add(b);
        }
        rotor.rotation.z = ((d.x * 7.3 + d.z * 3.1) % 6.283);
        dg.add(rotor);
        // About 30 turns a minute for a 40 m rotor; slower for a bigger one.
        (R.rotors || (R.rotors = [])).push({ g: rotor, w: Math.min(3.4, 11 / Math.max(2, r)) });
    }

    // The floating decor, on the same clock as the waves and a little rougher
    // when the wind is up; wind turbines spin faster in stronger gusts, and
    // hanging alpine lift chairs swing gently on their cables.
    function bobDecor(dt, wind) {
        var i, b, t = R.clock, ws = Math.min(1.4, Math.max(0, wind.speed || 0)), sea = 1 + Math.min(1.5, ws);
        for (i = 0; i < (R.bobbers || []).length; i++) {
            b = R.bobbers[i];
            b.g.position.y = b.y + Math.sin(t * 1.3 + b.ph) * 0.05 * sea;
            b.g.rotation.x = b.rx + Math.sin(t * 1.1 + b.ph * 1.3) * 0.05 * b.k * sea;
            b.g.rotation.z = b.rz + Math.cos(t * 0.9 + b.ph) * 0.06 * b.k * sea;
        }
        var spinK = 0.45 + ws * 0.85;
        for (i = 0; i < (R.rotors || []).length; i++) {
            b = R.rotors[i];
            if (b.ang === undefined) b.ang = b.g.rotation.z;
            b.ang = (b.ang + (dt || 0) * b.w * spinK) % 6.283;
            b.g.rotation.z = b.ang;
        }
        if (R.steam) DW.stepSteam(dt || 0);
        if ((R.herds && R.herds.length) || (R.jets && R.jets.length)) DW.stepRemix(dt || 0);
        var sw = R.swings;
        if (sw && sw.length) {
            var phT = R.swayPhase || t;
            var swAmt = 0.025 + ws * 0.075;
            for (i = 0; i < sw.length; i++) {
                b = sw[i];
                b.g.rotation.z = Math.sin(phT * 1.35 + b.ph) * swAmt + wind.x * 0.04;
                b.g.rotation.x = Math.cos(phT * 1.05 + b.ph * 1.4) * swAmt * 0.55 + wind.z * 0.025;
            }
        }
    }

    /* A pop bumper and a rubber post, drawn as the round things they are
       (physics.isPost) rather than as the box the solver used to meet.

       A bumper is built the way a real one is, from the table up: a dark
       base flush with the baize, a pale body, the chrome ring that is the part
       that fires, and a coloured cap with a lamp in it. The caps take turns
       through three colours down the list so a table of them reads as a
       table of them, and each has a material of its own so it can light on
       its own: `R.bumped` (called by the game off `events.bumped`) fires the
       flash, a pool of light opens on the baize under it, and both fade over
       a quarter of a second in `glowPosts`. Between hits the caps breathe a
       little, out of step with each other — a pinball table is never dark.

       A post is a chrome peg with a black rubber ring round it at the height
       of the ball's middle, which is where the ball meets it. */
    var POST_CAPS = [0xff4fa3, 0x3ee0ff, 0xffd23f];
    function addPost(group, wall) {
        // Measured from the ground it stands on: courses.bumper sinks the
        // solid a tenth below the baize, so that is where the table is.
        var r = wall.w / 2, base = 0, top = wall.h - 0.1;
        var g = new THREE.Group(), mesh, m2, k = (R.posts || (R.posts = [])).length;
        g.position.set(wall.x + r, (wall.base || 0) + 0.1, wall.z + wall.d / 2);
        function part(geo, mat, y) {
            var m = new THREE.Mesh(geo, mat);
            m.position.y = y;
            m.castShadow = true;
            m.receiveShadow = true;
            g.add(m);
            return m;
        }
        var chrome = R.surf.chrome || (R.surf.chrome = new THREE.MeshPhongMaterial({
            color: 0xc9d2da, shininess: 140, specular: 0xffffff
        }));
        /* A pillar (courses.pillar): a column of coloured glass on a
           silver foot, with a silver collar at the ball's height — where it
           is struck — and a cap. Every pillar has a glass of its own colour. */
        if (wall.kind === 'pillar') {
            var tint = wall.tint === undefined ? 0xbfe6ff : wall.tint, ht = wall.h - 0.1;
            var glassy = new THREE.MeshPhongMaterial({
                color: tint, emissive: new THREE.Color(tint).multiplyScalar(0.12),
                specular: 0xffffff, shininess: 200, transparent: true, opacity: 0.62
            });
            part(new THREE.CylinderGeometry(r * 1.06, r * 1.1, 0.08, 28), chrome, 0.04);
            part(new THREE.CylinderGeometry(r * 0.97, r, ht - 0.14, 28), glassy, 0.08 + (ht - 0.14) / 2);
            mesh = part(new THREE.TorusGeometry(r * 0.99, 0.03, 8, 32), chrome, C.BALL_R);
            mesh.rotation.x = Math.PI / 2;
            part(new THREE.CylinderGeometry(r * 1.04, r * 0.99, 0.08, 28), chrome, ht - 0.02);
            group.add(g);
            return;
        }
        /* A drum (Encore Hall): a pop bumper drawn as the drum it is — a
           lacquered shell in the wall's `tint`, chrome hoops top and bottom,
           and a white head that is the lamp, so it flashes when it is hit.
           A cymbal is a post: a chrome stand with a brass disc over it. */
        if (wall.drum) {
            var shell = new THREE.MeshPhongMaterial({ color: wall.tint || 0xb3202f, shininess: 110, specular: 0xffffff });
            var head = new THREE.MeshPhongMaterial({
                color: 0xf4f1ea, emissive: new THREE.Color(wall.tint || 0xb3202f), emissiveIntensity: 0.5,
                shininess: 30, specular: 0x444444
            });
            part(new THREE.CylinderGeometry(r, r, top - 0.06, 32), shell, (top - 0.06) / 2);
            mesh = part(new THREE.TorusGeometry(r, 0.035, 8, 36), chrome, 0.05);
            mesh.rotation.x = Math.PI / 2;
            mesh = part(new THREE.TorusGeometry(r, 0.04, 8, 36), chrome, top - 0.04);
            mesh.rotation.x = Math.PI / 2;
            part(new THREE.CylinderGeometry(r * 0.97, r * 0.97, 0.03, 32), head, top - 0.04);
            for (var lug = 0; lug < 6; lug++) {
                var la = lug * Math.PI / 3;
                m2 = part(new THREE.BoxGeometry(0.05, top * 0.4, 0.05), chrome, top * 0.5);
                m2.position.x = Math.cos(la) * r * 1.01; m2.position.z = Math.sin(la) * r * 1.01;
            }
            var halo = new THREE.Mesh(new THREE.CircleGeometry(r * 1.9, 28), new THREE.MeshBasicMaterial({
                color: wall.tint || 0xb3202f, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false
            }));
            halo.rotation.x = -Math.PI / 2;
            halo.position.y = 0.012;
            g.add(halo);
            group.add(g);
            R.posts.push({ wall: wall, lamp: head, pool: halo, flash: 0, ph: k * 2.1 });
            return;
        }
        if (wall.cymbal) {
            var brass = R.surf.cymbal || (R.surf.cymbal = new THREE.MeshPhongMaterial({
                color: 0xd9a93a, emissive: 0x3a2808, shininess: 160, specular: 0xfff2c0
            }));
            part(new THREE.CylinderGeometry(r * 0.35, r * 0.45, 1.1, 10), chrome, 0.55);
            part(new THREE.CylinderGeometry(r * 1.2, r * 1.3, 0.05, 16), R.surf.decor.metalDark, 0.025);
            part(new THREE.ConeGeometry(wall.cymbal, 0.09, 40, 1, true), brass, 1.16);
            part(new THREE.CylinderGeometry(wall.cymbal * 0.995, wall.cymbal, 0.012, 40), brass, 1.11);
            group.add(g);
            return;
        }
        if (wall.kind === 'post') {
            var rubber = R.surf.rubber || (R.surf.rubber = new THREE.MeshLambertMaterial({ color: 0x17151c }));
            part(new THREE.CylinderGeometry(r * 0.42, r * 0.48, top - base, 14), chrome, base + (top - base) / 2);
            mesh = part(new THREE.TorusGeometry(r * 0.74, r * 0.26, 8, 22), rubber, C.BALL_R);
            mesh.rotation.x = Math.PI / 2;
            part(new THREE.CylinderGeometry(r * 0.56, r * 0.5, 0.05, 14), chrome, top);
            group.add(g);
            return;
        }
        var colour = POST_CAPS[k % POST_CAPS.length];
        var lamp = new THREE.MeshPhongMaterial({
            color: new THREE.Color(colour).lerp(new THREE.Color(0xffffff), 0.35),
            emissive: new THREE.Color(colour), emissiveIntensity: 0.5,
            shininess: 90, specular: 0xffffff
        });
        var body = R.surf.postBody || (R.surf.postBody = new THREE.MeshPhongMaterial({
            color: 0xf1ecf4, shininess: 60, specular: 0x8a8a8a
        }));
        part(new THREE.CylinderGeometry(r * 1.08, r * 1.14, 0.06, 24), R.surf.decor.metalDark, 0.03);
        part(new THREE.CylinderGeometry(r * 0.86, r * 0.9, top - 0.14, 24), body, 0.06 + (top - 0.14) / 2);
        mesh = part(new THREE.TorusGeometry(r * 0.92, 0.035, 8, 28), chrome, C.BALL_R);
        mesh.rotation.x = Math.PI / 2;
        part(new THREE.CylinderGeometry(r * 1.0, r * 0.94, 0.1, 24), lamp, top - 0.03);
        part(new THREE.SphereGeometry(r * 0.62, 18, 8, 0, Math.PI * 2, 0, Math.PI / 2), lamp, top + 0.02);
        var pool = new THREE.Mesh(new THREE.CircleGeometry(r * 2.3, 28), new THREE.MeshBasicMaterial({
            color: colour, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false
        }));
        pool.rotation.x = -Math.PI / 2;
        pool.position.y = 0.012;
        g.add(pool);
        group.add(g);
        R.posts.push({ wall: wall, lamp: lamp, pool: pool, flash: 0, ph: k * 2.1 });
    }

    // The table answering a hit (game.js, off physics' events.bumped).
    R.bumped = function (wall) {
        for (var i = 0; i < (R.posts || []).length; i++) {
            if (R.posts[i].wall === wall) { R.posts[i].flash = 1; return; }
        }
    };

    function glowPosts(dt) {
        var i, p, t = R.clock || 0;
        for (i = 0; i < (R.posts || []).length; i++) {
            p = R.posts[i];
            p.flash = Math.max(0, p.flash - dt * 4);
            p.lamp.emissiveIntensity = 0.45 + 0.15 * Math.sin(t * 1.7 + p.ph) + p.flash * 1.6;
            p.pool.material.opacity = 0.08 + p.flash * 0.55;
        }
        /* The lamps chase: a wave runs down the list, each lit a beat after
           the one before it, the way the inserts on a table point at a shot. */
        for (i = 0; i < (R.lamps || []).length; i++) {
            p = R.lamps[i];
            if (p.blink) { p.mesh.visible = (t % 1.6) < 0.25; continue; }
            p.mesh.material.opacity = 0.35 + 0.65 * Math.pow(Math.max(0, Math.cos(t * 3.2 - p.k * 0.9)), 6);
        }
    }

    /* A turning ring (courses.dial), drawn whole off the first of its chords
       to be met — one curved wall with its door left out, in a group that
       turns about the ring's middle. syncMovers turns the group by the angle
       physics.wallBox turns every chord by, so the ring drawn and the chords
       the ball meets cannot part company. */
    function addDial(group, wall) {
        var o = wall.orbit, ring = o.ring, i;
        for (i = 0; i < R.movers.length; i++) if (R.movers[i].dial === ring) return;
        var n = Math.max(12, Math.ceil(ring.R * (ring.a1 - ring.a0) / 0.12)), shape = new THREE.Shape(), a;
        var ro = ring.R + ring.t / 2, ri = ring.R - ring.t / 2;
        for (i = 0; i <= n; i++) {
            a = ring.a0 + (ring.a1 - ring.a0) * i / n;
            if (i) shape.lineTo(Math.cos(a) * ro, -Math.sin(a) * ro);
            else shape.moveTo(Math.cos(a) * ro, -Math.sin(a) * ro);
        }
        for (i = n; i >= 0; i--) {
            a = ring.a0 + (ring.a1 - ring.a0) * i / n;
            shape.lineTo(Math.cos(a) * ri, -Math.sin(a) * ri);
        }
        shape.closePath();
        var geo = new THREE.ExtrudeGeometry(shape, { depth: ring.h, bevelEnabled: false });
        geo.rotateX(-Math.PI / 2);
        var mesh = new THREE.Mesh(geo, R.surf.walls[wall.kind] || R.surf.walls.rail);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        var g = new THREE.Group();
        g.position.set(ring.cx, ring.base, ring.cz);
        g.rotation.y = o.phase || 0;
        g.add(mesh);
        group.add(g);
        R.movers.push({ dial: ring, mesh: g, wall: wall });
    }

    /* A kerb up the side of a ramp (courses.kerbTop): the top of the box is
       drawn a kerb's height above the plane the ramp is tilted on instead of
       level at the highest point it guards. Only what is drawn — the ball
       meets the box physics built. `top` is the local height of the top
       face; anything below it is the side and stays where it is. */
    var _kv = new THREE.Vector3(), _ke = new THREE.Euler();
    var KERB_OVER = 0.3;        // courses.RAIL_T: how far a rail runs on past its pad
    function rampAlong(s, len, tilt) {
        if (!tilt || len < 1) return Math.max(0, Math.min(len, s));
        var k = Math.max(0, Math.min(1, (tilt < 0 ? s - KERB_OVER : len - KERB_OVER - s) / (len - KERB_OVER)));
        return tilt < 0 ? k * len : len - k * len;
    }
    function slopeTop(geo, sl, cx, cy, cz, yaw, top) {
        var pos = geo.attributes.position, i, wy, sx, sz;
        var foot = Infinity;
        for (i = 0; i < pos.count; i++) foot = Math.min(foot, pos.getY(i));
        _ke.set(0, yaw || 0, 0);
        for (i = 0; i < pos.count; i++) {
            // All but the foot: a rounded rail's shoulders go with its top.
            if (pos.getY(i) < foot + 1e-6) continue;
            _kv.set(pos.getX(i), 0, pos.getZ(i)).applyEuler(_ke);
            // Level past the ramp's own ends, and for the reach the next rail overhangs its top.
            sx = cx + _kv.x - sl.x0; sz = cz + _kv.z - sl.z0;
            if (sl.w !== undefined) { sx = rampAlong(sx, sl.w, sl.sx); sz = rampAlong(sz, sl.d, sl.sz); }
            wy = sl.y + sl.sx * sx + sl.sz * sz + sl.h;
            pos.setY(i, pos.getY(i) - top + wy - cy);
        }
        pos.needsUpdate = true;
        geo.computeVertexNormals();
    }

    /* A wall's coat: its kind's, or a lacquer of its own `tint` (Encore
       Hall's bars, a piano's fallboard), one per colour. */
    function wallMat(wall) {
        if (wall.tint === undefined) return R.surf.walls[wall.kind] || R.surf.walls.rail;
        var key = 'lacquer:' + wall.tint, mats = R.surf.tinted || (R.surf.tinted = {});
        return mats[key] || (mats[key] = new THREE.MeshPhongMaterial({
            color: wall.tint, shininess: 120, specular: 0xffffff,
            emissive: new THREE.Color(wall.tint).multiplyScalar(0.12)
        }));
    }

    /* The lintel of a rock arch (Hoodoo Bend → Slalom): a wall whose `base` is
       well off the ground, drawn as the hoodoos' own banded rock with a
       weathered top. The underside stays where the ball meets it, flat and at
       the wall's base; the faces are only ever cut into, never built out. */
    function addLintel(group, wall) {
        var B = P.wallBox(wall, 0), geo = new THREE.BoxGeometry(wall.w, wall.h, wall.d, 28, 14, 8);
        var pos = geo.attributes.position, i, seed = wall.x * 0.7 + wall.z * 0.3;
        for (i = 0; i < pos.count; i++) {
            var x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
            var up = y / wall.h + 0.5, wy = B.base + wall.h * up;
            // Rounded over at the top, front to back, and saddled in the middle.
            var end = Math.abs(x) / (wall.w / 2), side = z / (wall.d / 2);
            var top = up * up * up;
            var drop = top * (0.9 * (1 - end * end) + 0.8 * side * side + 0.25 * Math.sin(x * 1.9 + seed));
            // Beds of different hardness: the soft ones stand back.
            var bed = 0.5 + 0.5 * Math.sin(wy * 2.6 + 0.5 * Math.sin(x * 0.8 + seed));
            var flute = Math.pow(0.5 + 0.5 * Math.sin(x * 2.3 + seed + 0.6 * Math.sin(wy)), 3);
            var cut = Math.min(1, up * 6) * (0.16 * bed + 0.3 * flute) + 0.7 * top;
            pos.setY(i, y - Math.max(0, drop));
            pos.setZ(i, z - side * cut);
        }
        geo.computeVertexNormals();
        var mesh = new THREE.Mesh(geo, R.surf.side);
        mesh.position.set(B.cx, B.base + wall.h / 2, B.cz);
        mesh.rotation.y = B.yaw;
        mesh.castShadow = mesh.receiveShadow = true;
        group.add(mesh);
    }

    /* The cleaved sandstone face a ball is played off (Hoodoo Bend → Off the
       Wall): paler and smoother than the weathered red-orange spires so it
       still reads from the tee as the bank target, while wearing real
       sedimentary cross-bedding, mineral grain, hairline fractures and subtle
       edge weathering instead of flat white paint. Cached per R.surf. */
    function slabFaceMaterial() {
        if (R.surf.slabFace) return R.surf.slabFace;
        var S = 512, c = document.createElement('canvas');
        c.width = c.height = S;
        var ctx = c.getContext('2d');
        var b = document.createElement('canvas');
        b.width = b.height = S;
        var bctx = b.getContext('2d');

        // Deterministic PRNG so the rock face is identical across runs.
        var st = 0x51ab73;
        function rnd() { st = (st * 1664525 + 1013904223) >>> 0; return st / 4294967296; }

        // Base pale warm Navajo sandstone / buff travertine.
        ctx.fillStyle = '#dec196';
        ctx.fillRect(0, 0, S, S);
        bctx.fillStyle = '#808080';
        bctx.fillRect(0, 0, S, S);

        // Horizontal sedimentary bedding bands with gentle organic wave.
        var bands = [
            '#cc9c6d', '#ead3ae', '#c08758', '#e3c59a',
            '#b87b4d', '#eedac0', '#d2a678', '#dfc094'
        ];
        var y, x, bi, bh, ph, amp, col;
        for (bi = 0; bi < 42; bi++) {
            y = (bi / 42) * S + (rnd() - 0.5) * 10;
            bh = 5 + rnd() * 20;
            ph = rnd() * Math.PI * 2;
            amp = 1.5 + rnd() * 4.5;
            col = bands[bi % bands.length];
            ctx.save();
            ctx.globalAlpha = 0.34 + rnd() * 0.36;
            ctx.fillStyle = col;
            ctx.beginPath();
            ctx.moveTo(0, y);
            for (x = 0; x <= S; x += 32) {
                ctx.lineTo(x, y + Math.sin(x * 0.015 + ph) * amp + Math.sin(x * 0.043 + ph * 1.7) * amp * 0.35);
            }
            ctx.lineTo(S, y + bh);
            for (x = S; x >= 0; x -= 32) {
                ctx.lineTo(x, y + bh + Math.sin(x * 0.015 + ph) * amp);
            }
            ctx.closePath();
            ctx.fill();
            ctx.restore();

            // Subtle bedding relief in the bump map.
            bctx.save();
            bctx.globalAlpha = 0.16 + rnd() * 0.14;
            bctx.fillStyle = (bi & 1) ? '#969696' : '#6a6a6a';
            bctx.fillRect(0, y, S, bh * 0.65);
            bctx.restore();
        }

        // Thin darker iron-rich parting seams between strata.
        for (bi = 0; bi < 16; bi++) {
            y = (0.06 + rnd() * 0.88) * S;
            ph = rnd() * Math.PI * 2;
            ctx.save();
            ctx.strokeStyle = 'rgba(128, 72, 38, ' + (0.20 + rnd() * 0.22).toFixed(2) + ')';
            ctx.lineWidth = 1.2 + rnd() * 1.8;
            ctx.beginPath();
            for (x = 0; x <= S; x += 16) {
                var py = y + Math.sin(x * 0.018 + ph) * 3.2;
                if (x === 0) ctx.moveTo(x, py); else ctx.lineTo(x, py);
            }
            ctx.stroke();
            ctx.restore();

            bctx.save();
            bctx.strokeStyle = 'rgba(40, 40, 40, 0.25)';
            bctx.lineWidth = 1.5;
            bctx.beginPath();
            for (x = 0; x <= S; x += 16) {
                var bpy = y + Math.sin(x * 0.018 + ph) * 3.2;
                if (x === 0) bctx.moveTo(x, bpy); else bctx.lineTo(x, bpy);
            }
            bctx.stroke();
            bctx.restore();
        }

        // Fine sandstone mineral grain.
        for (bi = 0; bi < 3800; bi++) {
            var gx = rnd() * S, gy = rnd() * S, gs = 1 + rnd() * 2.1;
            var bright = rnd() > 0.5;
            ctx.fillStyle = bright ? 'rgba(255,246,230,0.13)' : 'rgba(122,74,42,0.12)';
            ctx.fillRect(gx, gy, gs, gs);
            bctx.fillStyle = bright ? 'rgba(165,165,165,0.16)' : 'rgba(90,90,90,0.16)';
            bctx.fillRect(gx, gy, gs, gs);
        }

        // A few natural hairline cleavage fractures across the split face.
        for (bi = 0; bi < 5; bi++) {
            var fx = (0.14 + rnd() * 0.72) * S;
            var fy = rnd() * S * 0.35;
            var len = S * (0.28 + rnd() * 0.42);
            var drift = (rnd() - 0.5) * 0.38;
            ctx.save();
            ctx.strokeStyle = 'rgba(108, 66, 40, 0.24)';
            ctx.lineWidth = 1.1;
            ctx.beginPath();
            ctx.moveTo(fx, fy);
            var segs = 12, si, cx = fx, cy = fy;
            for (si = 1; si <= segs; si++) {
                cx += drift * (len / segs) + (rnd() - 0.5) * 6;
                cy += len / segs;
                ctx.lineTo(cx, cy);
            }
            ctx.stroke();
            ctx.restore();
        }

        // Soft desert-varnish rainwater streaks from the weathered top rim.
        for (bi = 0; bi < 24; bi++) {
            var sx = rnd() * S, sw = 3 + rnd() * 14, sh = S * (0.10 + rnd() * 0.26);
            var sg = ctx.createLinearGradient(0, 0, 0, sh);
            sg.addColorStop(0, 'rgba(132, 74, 42, ' + (0.16 + rnd() * 0.16).toFixed(2) + ')');
            sg.addColorStop(1, 'rgba(132, 74, 42, 0)');
            ctx.fillStyle = sg;
            ctx.fillRect(sx, 0, sw, sh);
        }

        // Gentle grounding tint at top rim, bottom plinth seam, and spire edges.
        var topG = ctx.createLinearGradient(0, 0, 0, S * 0.12);
        topG.addColorStop(0, 'rgba(155, 92, 54, 0.30)');
        topG.addColorStop(1, 'rgba(155, 92, 54, 0)');
        ctx.fillStyle = topG;
        ctx.fillRect(0, 0, S, S * 0.12);

        var botG = ctx.createLinearGradient(0, S * 0.84, 0, S);
        botG.addColorStop(0, 'rgba(145, 84, 48, 0)');
        botG.addColorStop(1, 'rgba(145, 84, 48, 0.36)');
        ctx.fillStyle = botG;
        ctx.fillRect(0, S * 0.84, S, S * 0.16);

        var leftG = ctx.createLinearGradient(0, 0, S * 0.10, 0);
        leftG.addColorStop(0, 'rgba(142, 82, 46, 0.34)');
        leftG.addColorStop(1, 'rgba(142, 82, 46, 0)');
        ctx.fillStyle = leftG;
        ctx.fillRect(0, 0, S * 0.10, S);

        var rightG = ctx.createLinearGradient(S * 0.90, 0, S, 0);
        rightG.addColorStop(0, 'rgba(142, 82, 46, 0)');
        rightG.addColorStop(1, 'rgba(142, 82, 46, 0.34)');
        ctx.fillStyle = rightG;
        ctx.fillRect(S * 0.90, 0, S * 0.10, S);

        var colTex = new THREE.CanvasTexture(c);
        colTex.anisotropy = 4;
        var bumpTex = new THREE.CanvasTexture(b);
        bumpTex.anisotropy = 4;
        var wet = (R.weather && R.weather.wet) || 0;
        R.surf.slabFace = new THREE.MeshLambertMaterial({
            map: colTex,
            bumpMap: bumpTex,
            bumpScale: 0.045,
            color: new THREE.Color(0xffffff).multiplyScalar(1 - wet * 0.22)
        });
        return R.surf.slabFace;
    }

    /* A cleaved canyon rock wall (Hoodoo Bend → Off the Wall): the striking
       face stays geometrically flat at the physics plane so bounces match what
       the eye sees, while its back, ends, broken sandstone crest and plinth
       down to the canyon floor are sculpted out of the canyon's own banded
       rock so it reads as a natural sheared cliff face rather than a floating
       white box. */
    function addSlabWall(group, wall) {
        var B = P.wallBox(wall, 0), seed = wall.x * 0.7 + wall.z * 0.3;
        // Which local ±z face looks toward the tee (near origin)?
        var nx = Math.sin(B.yaw), nz = Math.cos(B.yaw);
        var frontSign = (nx * (-B.cx) + nz * (-B.cz)) >= 0 ? 1 : -1;

        var geo = new THREE.BoxGeometry(wall.w, wall.h, wall.d, 28, 20, 6);
        var pos = geo.attributes.position, i;
        var halfW = wall.w / 2, halfD = wall.d / 2;
        for (i = 0; i < pos.count; i++) {
            var x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
            var up = y / wall.h + 0.5, wy = B.base + wall.h * up;
            var end = Math.abs(x) / halfW;
            var isFront = z * frontSign > 0.001;

            // Natural stepped/weathered sandstone crest along the top rim,
            // concentrated above up = 0.75 so the bounce zone stays crisp.
            var ridge = 0.18 + 0.34 * (1 - end * end)
                + 0.18 * Math.sin(x * 1.15 + seed)
                + 0.10 * Math.sin(x * 2.85 + seed * 1.7);
            var drop = Math.pow(up, 5) * Math.max(0, ridge);
            pos.setY(i, y - drop);

            if (isFront) {
                // Keep the entire playable striking face flush with the physics
                // plane; only bevel the very top weathered lip slightly inward.
                var lip = up > 0.92 ? ((up - 0.92) / 0.08) : 0;
                if (lip > 0) pos.setZ(i, z - frontSign * lip * lip * 0.12);
            } else {
                // Sculpt the back face as a rugged canyon rock wall: sedimentary
                // beds, vertical buttress flutes, and thicker rock toward the
                // base (bulging away from the play side so it never enters play).
                var back = Math.max(0, -z * frontSign / halfD);
                var bed = 0.5 + 0.5 * Math.sin(wy * 2.3 + 0.45 * Math.sin(x * 0.7 + seed));
                var butt = 0.5 + 0.5 * Math.sin(x * 1.45 + seed * 0.9 + 0.35 * Math.sin(wy * 1.1));
                var flare = (1 - up) * (1 - up) * 0.65;
                var bulge = back * (0.12 + 0.32 * bed + 0.36 * butt + flare) * (1 - 0.55 * up * up);
                pos.setZ(i, z - frontSign * bulge);
            }
        }
        geo.computeVertexNormals();

        // BoxGeometry groups: 0:+x, 1:-x, 2:+y, 3:-y, 4:+z, 5:-z
        var rock = R.surf.side, face = slabFaceMaterial();
        var mats = [
            rock, rock, rock, rock,
            frontSign > 0 ? face : rock,
            frontSign < 0 ? face : rock
        ];
        var mesh = new THREE.Mesh(geo, mats);
        mesh.position.set(B.cx, B.base + wall.h / 2, B.cz);
        mesh.rotation.y = B.yaw;
        mesh.castShadow = mesh.receiveShadow = true;
        group.add(mesh);

        // Anchor the wall down to the canyon floor with a weathered sandstone
        // plinth so it never floats above the floor in low/graze views.
        var floorY = Math.min(B.base - 0.4, (R.theme && R.theme.surroundY !== undefined ? R.theme.surroundY : -4.6) - 0.2);
        var plinthTop = B.base + 0.25;
        var plinthH = plinthTop - floorY;
        if (plinthH > 0.3) {
            var pGeo = new THREE.BoxGeometry(wall.w + 0.6, plinthH, wall.d + 0.5, 22, 10, 6);
            var pPos = pGeo.attributes.position;
            var pHalfD = (wall.d + 0.5) / 2;
            for (i = 0; i < pPos.count; i++) {
                var px = pPos.getX(i), py = pPos.getY(i), pz = pPos.getZ(i);
                var pup = py / plinthH + 0.5, pwy = floorY + plinthH * pup;
                var pSide = pz * frontSign > 0 ? 1 : -1;
                var pBed = 0.5 + 0.5 * Math.sin(pwy * 2.5 + 0.5 * Math.sin(px * 0.8 + seed));
                var pButt = 0.5 + 0.5 * Math.sin(px * 1.5 + seed * 1.3);
                var talus = (1 - pup) * (1 - pup) * 1.1;
                // Keep the front top edge tucked under the cleaved face so no
                // rock lip sticks out in front of the bounce plane.
                if (pSide > 0) {
                    var frontOut = (1 - pup * pup) * (0.25 * pBed + 0.25 * pButt + talus * 0.55) - pup * pup * 0.28;
                    pPos.setZ(i, pz + frontSign * frontOut);
                } else {
                    var backOut = 0.22 + 0.35 * pBed + 0.38 * pButt + talus;
                    pPos.setZ(i, pz - frontSign * backOut);
                }
            }
            pGeo.computeVertexNormals();
            var plinth = new THREE.Mesh(pGeo, rock);
            plinth.position.set(B.cx, floorY + plinthH / 2, B.cz);
            plinth.rotation.y = B.yaw;
            plinth.castShadow = plinth.receiveShadow = true;
            group.add(plinth);
        }
    }

    var TALL_BOARD = 1.4;
    function addWall(group, wall) {
        if (wall.kind === 'lintel') { addLintel(group, wall); return; }
        if (wall.kind === 'slab') { addSlabWall(group, wall); return; }
        // Bellwater's (render-bells.js); its gates are laid by addGates.
        if (wall.gate) return;
        if (wall.kind === 'bell') { DW.addBell(group, wall); return; }
        if (wall.kind === 'gong') { DW.addGong(group, wall); return; }
        if (wall.kind === 'viaduct') { if (wall.viaduct) DW.addViaduct(group, wall.viaduct); return; }
        if (wall.kind === 'arch') { if (wall.arch) DW.addArch(group, wall.arch); return; }
        if (wall.kind === 'wreck') { if (wall.wreck) DW.addWreck(group, wall.wreck); return; }
        if (wall.kind === 'gristmill') { if (wall.gristmill) DW.addGristmill(group, wall.gristmill); return; }
        if (wall.sails && wall.sails.air) return;       // drawn with the mill
        if (wall.kind === 'ruin') { if (wall.ruin) DW.addRuin(group, wall.ruin); return; }
        if (wall.kind === 'henge') { if (wall.henge) DW.addHenge(group, wall.henge); return; }
        if (wall.kind === 'mill') return;   // drawn by render-mill.js
        if (wall.kind === 'log') { if (wall.log) DW.addHollowLog(group, wall.log); return; }
        if (wall.kind === 'serac') { if (wall.glacier) DW.addGlacier(group, wall.glacier); return; }
        if (wall.kind === 'ashlar' || wall.kind === 'archway') { DW.addAshlar(group, wall); return; }
        if (wall.orbit && wall.orbit.ring) { addDial(group, wall); return; }
        if (wall.kind === 'tree') { DW.addTree(group, wall); return; }
        if (wall.erratic) return;       // scenery.js draws it, in granite
        if (wall.kind === 'rock' || wall.kind === 'meteor') { addRock(group, wall); return; }
        if (P.isPost(wall)) { addPost(group, wall); return; }
        // A slingshot is drawn whole off its face; its two backs are in it.
        // An unseen wall is the solid part of something drawn as
        // something else: a fir's needles (portals.js → fir), a cairn (courses.js).
        if (wall.porthole) { addPorthole(group, wall); return; }
        if (wall.kind === 'slingback' || wall.kind === 'unseen' || wall.kind === 'brick' || wall.kind === 'alien' || wall.kind === 'maze') return;    // a brick: render-machines.addBricks
        if (wall.tri) { addSling(group, wall); return; }
        if (wall.sails) { DW.addSails(group, wall); return; }
        if (wall.kind === 'duck') { DW.addDuck(group, wall); return; }
        if (wall.kind === 'train') { addTrain(group, wall); return; }
        if (wall.kind === 'load') { addLoad(group, wall); return; }
        if (wall.kind === 'pendulum') { addPendulum(group, wall); return; }
        if (wall.kind === 'books') { addBooks(group, wall); return; }
        if (wall.kind === 'gear' && wall.move) { addGear(group, wall); return; }
        if (wall.kind === 'sun') { addSun(group, wall); return; }
        var B = P.wallBox(wall, 0);
        if (wall.swing && wall.kind === 'blade') { addFlipper(group, wall, B); return; }
        var still = !(wall.move || wall.spin || wall.swing);
        var geo = (still && DW.roundRailGeo(wall, R.joins && R.joins.get(wall))) || new THREE.BoxGeometry(wall.w, wall.h, wall.d);
        // One material per kind, shared by every wall wearing it (see
        // buildSurfaces) — a hole has up to twenty rails and one coat of paint.
        // …and a wall that never moves is drawn with the rest of its kind.
        if (!(wall.move || wall.spin || wall.swing)) {
            if (wall.slope) slopeTop(geo, wall.slope, B.cx, B.base + wall.h / 2, B.cz, B.yaw, wall.h / 2);
            // On a hole with `boards`, one too tall to look over is a screen: see-through while the ball is behind it.
            var tall = R.boards && wall.h >= TALL_BOARD, from = group.children.length, lots = R.standing;
            if (tall) R.standing = null;
            DW.stand(group, geo, wallMat(wall),
                B.cx, B.base + wall.h / 2, B.cz, 0, B.yaw, 0);
            if (tall) {
                R.standing = lots;
                DW.addScreen(group, from, { cx: B.cx, cz: B.cz, hw: wall.w / 2, hd: wall.d / 2, yaw: B.yaw, base: B.base, top: B.base + wall.h });
            }
            if (wall.tower) addTower(group, wall.tower);
            return;
        }
        var mesh = new THREE.Mesh(geo, wall.hand ? clockHand(geo, wall) : wallMat(wall));
        mesh.position.set(B.cx, B.base + wall.h / 2, B.cz);
        mesh.rotation.y = B.yaw;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        group.add(mesh);

        if (wall.move || wall.spin || wall.swing) {
            R.movers.push({ mesh: mesh, wall: wall, h: wall.h });
            if (wall.spin || wall.swing) {
                // A blade needs something to turn on, or it reads as a floating
                // plank; so does a flipper, and on a flipper the pivot is the
                // thing that says which end is hinged.
                var post = new THREE.Mesh(
                    new THREE.CylinderGeometry(0.16, 0.2, wall.h + 1.5, 12),
                    R.surf.post
                );
                post.position.set(B.cx, B.base + (wall.h + 1.5) / 2 - 0.3, B.cz);
                post.castShadow = true;
                group.add(post);
            }
        }
    }

    /* A timber front with a round window in it, and a brass ring round the
       window on both faces (courses.js → porthole, whose strips are what the
       ball meets). */
    function addPorthole(group, wall) {
        var o = wall.porthole, sh = new THREE.Shape(), ring = new THREE.Path();
        sh.moveTo(0, 0); sh.lineTo(o.w, 0); sh.lineTo(o.w, o.h); sh.lineTo(0, o.h); sh.lineTo(0, 0);
        ring.absarc(o.at, o.y - o.base, o.r, 0, Math.PI * 2, true);
        sh.holes.push(ring);
        var from = group.children.length, lots = R.standing;
        R.standing = null;
        DW.stand(group, new THREE.ExtrudeGeometry(sh, { depth: wall.d, bevelEnabled: false, curveSegments: 40 }),
            wallMat({ kind: 'beam' }), o.x, o.base, wall.z, 0, 0, 0);
        var brass = R.surf.cymbal || (R.surf.cymbal = new THREE.MeshPhongMaterial({
            color: 0xd9a93a, emissive: 0x3a2808, shininess: 160, specular: 0xfff2c0
        }));
        [wall.z, wall.z + wall.d].forEach(function (z) {
            DW.stand(group, new THREE.TorusGeometry(o.r + 0.05, 0.08, 10, 44), brass, o.x + o.at, o.y, z, 0, 0, 0);
        });
        R.standing = lots;
        DW.addScreen(group, from, { cx: o.x + o.w / 2, cz: wall.z + wall.d / 2, hw: o.w / 2, hd: wall.d / 2, base: o.base, top: o.base + o.h });
    }

    /* Books (portals.js → The Orrery): a wall drawn as the books it is.
       With `row` they stand side by side along the wall's length, spines
       out on its -z face (the face the tee looks at) and every one flush
       with it, so the ball meets a spine where it meets the wall; the row's
       two ends are exact, because a gap between two rows is the hole. With
       `stack` they lie one on another, the bottom one the wall's whole box
       — the only one a ball is low enough to touch — and the rest smaller
       and a little askew. Still, so batched with the rails (stand). */
    function addBooks(group, wall) {
        var B = P.wallBox(wall, 0), S = R.surf;
        var M = S.books || (S.books = {
            leather: [0x5c1c17, 0x1e2b47, 0x1f3b29, 0x7a4b22, 0x2b1e15, 0x6b5421, 0x42192f, 0x8a2f1f].map(function (c) {
                return new THREE.MeshLambertMaterial({ color: c });
            }),
            page: new THREE.MeshLambertMaterial({ color: 0xe6dabd }),
            gilt: new THREE.MeshPhongMaterial({ color: 0xc9a14a, shininess: 60, specular: 0x7a5a22 })
        });
        var c = Math.cos(B.yaw), s = Math.sin(B.yaw), y0 = B.base + 0.1;
        var seed = Math.abs(Math.sin(B.cx * 12.9898 + B.cz * 78.233) * 43758.5453) % 1;
        function rnd() { seed = (seed * 9301 + 0.49297) % 1; seed = Math.abs(Math.sin(seed * 43758.5453)) % 1; return seed; }
        function put(w, h, d, mat, lx, ly, lz, ry) {
            DW.stand(group, new THREE.BoxGeometry(w, h, d), mat,
                B.cx + lx * c + lz * s, y0 + ly, B.cz - lx * s + lz * c, 0, B.yaw + (ry || 0), 0);
        }
        var x, t, hgt, dd, lz, leather, k;
        if (wall.row) {
            for (x = -B.hw; x < B.hw - 1e-3; x += t) {
                t = 0.15 + rnd() * 0.17;
                if (B.hw - (x + t) < 0.12) t = B.hw - x;
                hgt = 0.68 + rnd() * 0.42;
                dd = 2 * B.hd * (0.78 + rnd() * 0.22);
                lz = -B.hd + dd / 2;
                leather = M.leather[Math.floor(rnd() * M.leather.length)];
                // the spine across the front, the two boards, and the pages between
                put(t, hgt, 0.035, leather, x + t / 2, hgt / 2, -B.hd + 0.0175);
                put(0.03, hgt, dd, leather, x + 0.015, hgt / 2, lz);
                put(0.03, hgt, dd, leather, x + t - 0.015, hgt / 2, lz);
                put(t - 0.06, hgt - 0.035, dd - 0.04, M.page, x + t / 2, (hgt - 0.035) / 2, lz + 0.02);
                if (rnd() < 0.6) {
                    put(t + 0.004, 0.028, 0.04, M.gilt, x + t / 2, hgt * 0.84, -B.hd + 0.016);
                    put(t + 0.004, 0.028, 0.04, M.gilt, x + t / 2, hgt * 0.16, -B.hd + 0.016);
                }
            }
            return;
        }
        var y = 0, n = wall.stack || 3, w, d, ox, oz, ry, side;
        for (k = 0; k < n; k++) {
            t = 0.17 + rnd() * 0.08;
            w = 2 * B.hw * (k ? 0.8 + rnd() * 0.17 : 1);
            d = 2 * B.hd * (k ? 0.8 + rnd() * 0.17 : 1);
            ox = k ? (rnd() - 0.5) * 0.16 : 0; oz = k ? (rnd() - 0.5) * 0.16 : 0;
            ry = k ? (rnd() - 0.5) * 0.3 : 0;
            side = rnd() < 0.5 ? -1 : 1;
            leather = M.leather[Math.floor(rnd() * M.leather.length)];
            var cr = Math.cos(ry), sr = Math.sin(ry);
            // boards top and bottom, the spine down one long side, the pages
            put(w, 0.03, d, leather, ox, y + 0.015, oz, ry);
            put(w, 0.03, d, leather, ox, y + t - 0.015, oz, ry);
            put(0.035, t, d, leather, ox + side * (w / 2 - 0.0175) * cr, y + t / 2, oz - side * (w / 2 - 0.0175) * sr, ry);
            put(w - 0.06, t - 0.05, d - 0.05, M.page, ox - side * 0.0125 * cr, y + t / 2, oz + side * 0.0125 * sr, ry);
            y += t;
        }
    }

    /* A gear for a gate (First Gear had it until v1.558.0; no hole does now): a slider drawn as a
       cog wheel standing on its edge, half sunk in a slot in the floor and
       rolling along the rack in it as it slides, so the thing that moves is
       a machine part rather than a plank. Its axle is across the way it
       slides; its middle sits just above the floor, so at a ball's height
       it is as wide as the wall's box and the ball meets the teeth where it
       meets the wall. The slot and the rack stand still and are batched
       (stand); the wheel rides R.movers and syncMovers turns it by how far
       it has come (`roll`). */
    function addGear(group, wall) {
        var S = R.surf, mv = wall.move, alongZ = mv.axis === 'z';
        var iron = S.gearIron || (S.gearIron = new THREE.MeshPhongMaterial({ color: 0x5d636b, specular: 0x9aa3ad, shininess: 50 }));
        var brass = S.gearBrass || (S.gearBrass = new THREE.MeshPhongMaterial({ color: 0xc9a14a, specular: 0xffe2a0, shininess: 80 }));
        var slot = S.gearSlot || (S.gearSlot = new THREE.MeshLambertMaterial({ color: 0x1b1d21 }));
        var B0 = P.wallBox(wall, 0), thick = alongZ ? wall.w : wall.d, half = (alongZ ? wall.d : wall.w) / 2;
        var R0 = half - 0.06, cy = 0.05, k;
        // The slot and its rack, the whole length of the travel.
        var run = Math.abs(mv.amp || 0) + half + 0.05, sw = thick + 0.08;
        var cx0 = wall.x + wall.w / 2, cz0 = wall.z + wall.d / 2;
        // (proud of the felt by a hair, or the turf's shells cover it)
        DW.stand(group, new THREE.BoxGeometry(alongZ ? sw : 2 * run, 0.04, alongZ ? 2 * run : sw), slot, cx0, 0.006, cz0);
        for (k = -run + 0.08; k < run - 0.04; k += 0.16) {
            DW.stand(group, new THREE.BoxGeometry(alongZ ? sw * 0.6 : 0.06, 0.02, alongZ ? 0.06 : sw * 0.6), iron,
                cx0 + (alongZ ? 0 : k), 0.03, cz0 + (alongZ ? k : 0));
        }
        // The wheel, built with its axle along x.
        var g = new THREE.Group(), wheel = new THREE.Group();
        function part(geo, mat, y, z, rx) {
            var m = new THREE.Mesh(geo, mat);
            m.position.set(0, y, z);
            if (rx) m.rotation.x = rx;
            m.castShadow = true;
            wheel.add(m);
            return m;
        }
        part(new THREE.CylinderGeometry(R0, R0, thick, 32).rotateZ(Math.PI / 2), iron, 0, 0);
        part(new THREE.CylinderGeometry(R0 * 0.72, R0 * 0.72, thick + 0.03, 28).rotateZ(Math.PI / 2), slot, 0, 0);
        for (k = 0; k < 4; k++) part(new THREE.BoxGeometry(thick + 0.02, 0.09, R0 * 1.45), iron, 0, 0, k * Math.PI / 4);
        part(new THREE.CylinderGeometry(0.13, 0.13, thick + 0.12, 16).rotateZ(Math.PI / 2), brass, 0, 0);
        var teeth = 16;
        for (k = 0; k < teeth; k++) {
            var a = k / teeth * Math.PI * 2;
            part(new THREE.BoxGeometry(thick, 0.1, 0.13), iron, Math.cos(a) * (R0 + 0.04), Math.sin(a) * (R0 + 0.04), -a + Math.PI / 2);
        }
        // (turned a quarter in a group of its own for a slide along x, so
        // the roll below is always about the wheel's own axle)
        var turn = new THREE.Group();
        turn.position.y = cy - (B0.base + wall.h / 2);
        if (!alongZ) turn.rotation.y = Math.PI / 2;
        turn.add(wheel);
        g.add(turn);
        g.position.set(B0.cx, B0.base + wall.h / 2, B0.cz);
        group.add(g);
        R.movers.push({ mesh: g, wall: wall, h: wall.h, roll: wheel, r: R0 + 0.04, x0: cx0, z0: cz0 });
    }

    /* The orrery's sun (portals.js → The Orrery): a brass ball on a
       turned column at the spindle the arm swings round, with a ring at the
       height of the arm. The wall is the column's box and the same turned
       an eighth, so the foot is drawn round them both (1.4 of the box's
       half-width, its corners); the ball is above anything a ball on the
       table could touch. */
    function addSun(group, wall) {
        var B = P.wallBox(wall, 0), S = R.surf, y0 = B.base + 0.1, r = Math.min(B.hw, B.hd);
        var brass = S.brass || (S.brass = new THREE.MeshPhongMaterial({
            color: 0xb98a32, specular: 0xffe2a0, shininess: 90, emissive: 0x2a1a06
        }));
        var dark = S.brassDark || (S.brassDark = new THREE.MeshPhongMaterial({
            color: 0x5a3d16, specular: 0x7a5a2a, shininess: 40
        }));
        DW.stand(group, new THREE.CylinderGeometry(r * 1.3, r * 1.4, 0.14, 24), dark, B.cx, y0 + 0.07, B.cz);
        DW.stand(group, new THREE.CylinderGeometry(r * 0.42, r * 0.6, 0.7, 20), brass, B.cx, y0 + 0.49, B.cz);
        DW.stand(group, new THREE.TorusGeometry(r * 0.75, 0.035, 8, 32), brass, B.cx, y0 + 0.6, B.cz, Math.PI / 2, 0, 0);
        DW.stand(group, new THREE.CylinderGeometry(0.05, 0.05, 0.5, 8), dark, B.cx, y0 + 1.05, B.cz);
        DW.stand(group, new THREE.SphereGeometry(r * 0.78, 24, 16), brass, B.cx, y0 + 1.25 + r * 0.6, B.cz);
    }

    /* A lighthouse's tower (courses.lighthouse), stood on its base over
       the door: a tapering column in red and white bands, a dark gallery, a
       lit lantern and a red cap. Scenery only — it starts at the top of the
       base and the base is the whole of what plays — and it never moves.
       Not batched with the still walls: it is drawn see-through while it
       hides the ball (render-camera.js → stepScreens). */
    function addTower(group, tw) {
        var W = R.surf.walls, r = tw.r, y = tw.top, x = tw.x, z = tw.z;
        var from = group.children.length;
        var lots = R.standing;
        R.standing = null;
        var BANDS = 4, BAND = 0.62, k, r0, r1;
        for (k = 0; k < BANDS; k++) {
            r0 = r * (1 - k * 0.075);
            r1 = r * (1 - (k + 1) * 0.075);
            DW.stand(group, new THREE.CylinderGeometry(r1, r0, BAND, 16), k % 2 ? W.lighthouse : W.stripe,
                x, y + BAND * (k + 0.5), z);
        }
        y += BANDS * BAND;
        DW.stand(group, new THREE.CylinderGeometry(r1 + 0.16, r1 + 0.16, 0.12, 16), W.cap, x, y + 0.06, z);
        DW.stand(group, new THREE.CylinderGeometry(r1 * 0.62, r1 * 0.62, 0.55, 12), W.lantern, x, y + 0.12 + 0.275, z);
        DW.stand(group, new THREE.ConeGeometry(r1 * 0.85, 0.55, 16), W.stripe, x, y + 0.67 + 0.275, z);
        DW.stand(group, new THREE.SphereGeometry(0.07, 8, 6), W.cap, x, y + 1.27, z);
        R.standing = lots;
        DW.addScreen(group, from, { cx: x, cz: z, hw: r, hd: r, base: tw.top, top: y + 1.3 });
    }

    /* A crane's load (courses.js → load): a block of cut stone on a cable,
       hanging from a trolley that runs along the jib — which is what the
       wall's slide is, so the block rides R.movers like any slider and the
       cable and trolley ride with it. The tower and the jib stand still and
       are drawn once, from `wall.hang`: the jib's height, the two ends of
       its run, and where the mast stands. */
    function addLoad(group, wall) {
        var hang = wall.hang, B = P.wallBox(wall, 0);
        var stone = R.surf.loadStone || (R.surf.loadStone = new THREE.MeshLambertMaterial({ color: 0xd9c6a2 }));
        var steel = R.surf.craneSteel || (R.surf.craneSteel = new THREE.MeshLambertMaterial({ color: 0xf2c21b }));
        var dark = R.surf.decor.metalDark;
        var cy = B.base + wall.h / 2, g = new THREE.Group();
        function part(parent, geo, mat, x, y, z) {
            var m = new THREE.Mesh(geo, mat);
            m.position.set(x, y, z);
            m.castShadow = true;
            parent.add(m);
            return m;
        }
        // The block, with a band of strap round it where the sling holds it.
        part(g, new THREE.BoxGeometry(wall.w, wall.h, wall.d), stone, 0, 0, 0).receiveShadow = true;
        part(g, new THREE.BoxGeometry(wall.w + 0.04, 0.08, wall.d + 0.04), dark, 0, wall.h * 0.18, 0);
        // The sling up to the hook, the cable up to the trolley, the trolley.
        part(g, new THREE.BoxGeometry(0.03, 0.5, 0.03), dark, -wall.w * 0.3, wall.h / 2 + 0.2, 0).rotation.z = -0.5;
        part(g, new THREE.BoxGeometry(0.03, 0.5, 0.03), dark, wall.w * 0.3, wall.h / 2 + 0.2, 0).rotation.z = 0.5;
        var cable = hang.y - (cy + wall.h / 2 + 0.4);
        part(g, new THREE.BoxGeometry(0.04, cable, 0.04), dark, 0, wall.h / 2 + 0.4 + cable / 2, 0);
        part(g, new THREE.BoxGeometry(0.5, 0.25, 0.5), dark, 0, hang.y - cy - 0.05, 0);
        g.position.set(B.cx, cy, B.cz);
        group.add(g);
        R.movers.push({ mesh: g, wall: wall, h: wall.h });
        // The jib, along the run and out past the mast to the counterweight.
        var ax = hang.to[0] - hang.from[0], az = hang.to[1] - hang.from[1], L = Math.hypot(ax, az);
        var yaw = Math.atan2(ax, az);
        var jib = part(group, new THREE.BoxGeometry(0.4, 0.4, L), steel,
            (hang.from[0] + hang.to[0]) / 2, hang.y + 0.3, (hang.from[1] + hang.to[1]) / 2);
        jib.rotation.y = yaw;
        var ux = ax / L, uz = az / L;
        part(group, new THREE.BoxGeometry(1.0, 0.9, 1.0), R.surf.post || dark,
            hang.from[0] - ux * 0.9, hang.y, hang.from[1] - uz * 0.9).rotation.y = yaw;
        // The mast: four legs and their braces, from the ground to the jib.
        var mx = hang.mast[0], mz = hang.mast[1], H = hang.y - hang.ground, i;
        for (i = 0; i < 4; i++) {
            part(group, new THREE.BoxGeometry(0.1, H + 0.5, 0.1), steel,
                mx + (i % 2 ? 0.35 : -0.35), hang.ground + H / 2, mz + (i < 2 ? 0.35 : -0.35));
        }
        for (i = 0; i < Math.floor(H / 1.1); i++) {
            part(group, new THREE.BoxGeometry(0.8, 0.06, 0.06), steel, mx, hang.ground + 0.6 + i * 1.1, mz + 0.35)
                .rotation.z = i % 2 ? 0.8 : -0.8;
            part(group, new THREE.BoxGeometry(0.06, 0.06, 0.8), steel, mx + 0.35, hang.ground + 0.6 + i * 1.1, mz)
                .rotation.x = i % 2 ? 0.8 : -0.8;
        }
        part(group, new THREE.BoxGeometry(0.9, 0.8, 0.9), dark, mx, hang.y + 0.75, mz);
    }

    /* A clock's pendulum (courses.js → pendulum): the brass bob rides
       R.movers like any slider, the rod hangs from the pivot and tilts to it
       (render.syncMovers), and a frame of two posts and a beam holds it up
       over the line, with the clock's face on the beam where `dial` asks. */
    function addPendulum(group, wall) {
        var pv = wall.pivot, B = P.wallBox(wall, 0), r = wall.w / 2;
        var brass = R.surf.brassBob || (R.surf.brassBob = new THREE.MeshPhongMaterial({ color: 0xc9983a, shininess: 50, specular: 0x5a4a28 }));
        var timber = R.surf.clockWood || (R.surf.clockWood = new THREE.MeshLambertMaterial({ color: 0x5b3420 }));
        var white = R.surf.clockFace || (R.surf.clockFace = new THREE.MeshLambertMaterial({ color: 0xf3ead2 }));
        var dark = R.surf.decor.metalDark;
        function part(parent, geo, mat, x, y, z) {
            var m = new THREE.Mesh(geo, mat);
            m.position.set(x, y, z);
            m.castShadow = true;
            parent.add(m);
            return m;
        }
        var bob = new THREE.Group(), z = B.cz, cy = B.base + wall.h / 2;
        part(bob, new THREE.CylinderGeometry(r, r, wall.d, 32), brass, 0, 0, 0).rotation.x = Math.PI / 2;
        part(bob, new THREE.TorusGeometry(r * 0.72, 0.03, 6, 28), dark, 0, 0, -wall.d / 2);
        bob.position.set(B.cx, cy, z);
        group.add(bob);
        // The rod's middle is its pivot, and it is as long as the drop at rest.
        var rod = new THREE.Group(), L = pv.y - cy;
        part(rod, new THREE.BoxGeometry(0.07, 1, 0.07), brass, 0, -0.5, 0);
        rod.position.set(pv.x, pv.y, z);
        rod.scale.y = L;
        group.add(rod);
        R.movers.push({ mesh: bob, wall: wall, h: wall.h, rod: rod });
        var H = pv.y + 0.2 - pv.foot, i;
        for (i = -1; i < 2; i += 2) {
            part(group, new THREE.BoxGeometry(0.2, H, 0.2), timber, pv.x + i * pv.span, pv.foot + H / 2, z);
        }
        part(group, new THREE.BoxGeometry(2 * pv.span + 0.5, 0.24, 0.3), timber, pv.x, pv.y + 0.16, z);
        if (!pv.dial) return;
        part(group, new THREE.CylinderGeometry(0.72, 0.72, 0.2, 32), timber, pv.x, pv.y + 0.75, z).rotation.x = Math.PI / 2;
        part(group, new THREE.CylinderGeometry(0.62, 0.62, 0.24, 32), white, pv.x, pv.y + 0.75, z).rotation.x = Math.PI / 2;
        for (i = 0; i < 12; i++) {
            var a = i / 12 * Math.PI * 2;
            part(group, new THREE.BoxGeometry(0.05, i % 3 ? 0.09 : 0.16, 0.03), dark,
                pv.x + Math.sin(a) * 0.5, pv.y + 0.75 + Math.cos(a) * 0.5, z - 0.13).rotation.z = -a;
        }
        // Ten past ten as a clock is sold, seen from the tee (+x is the
        // player's left), or both hands up for 'midnight'.
        var late = pv.dial === 'midnight';
        part(group, new THREE.BoxGeometry(0.06, 0.34, 0.03), dark, pv.x + (late ? 0 : 0.13), pv.y + (late ? 0.92 : 0.83), z - 0.14)
            .rotation.z = late ? 0 : -1.0;
        part(group, new THREE.BoxGeometry(0.045, 0.46, 0.03), dark, pv.x - (late ? 0 : 0.19), pv.y + (late ? 0.98 : 0.87), z - 0.14)
            .rotation.z = late ? 0 : 1.05;
    }

    /* A car of a model train (portals.js → train): an engine — wheels, a
       boiler, a chimney, a dome, a cab and a lamp — or a coach with a row
       of lit windows down each side. It is the box the solver meets drawn
       as what it is, built in the box's own frame about its middle so it
       rides R.movers like any slider; the engine is turned to face the way
       its train runs. A train runs round and starts again at the far end of
       its run (physics.runOffset), which happens off the hole, and a car
       fades out over the last stretch of the run and in over the first, so
       the jump is never seen. Every car owns its materials, because its
       opacity is its own; none of them changes after it is built but that. */
    var TRAIN_LIVERY = [
        { engine: 0x1f5a3a, coach: 0x8c2a2e, trim: 0xc9a24a },
        { engine: 0x26428c, coach: 0xc08a2a, trim: 0xd9d2c0 }
    ];
    var TRAIN_FADE = 1.6;
    function addTrain(group, wall) {
        var L = wall.w, D = wall.d, H = wall.h, B = P.wallBox(wall, 0);
        var liv = TRAIN_LIVERY[wall.livery || 0] || TRAIN_LIVERY[0];
        var mats = [];
        function mat(o, lit) {
            o.transparent = true;
            var m = lit ? new THREE.MeshPhongMaterial(o) : new THREE.MeshLambertMaterial(o);
            mats.push(m);
            return m;
        }
        var paint = mat({ color: wall.car === 'engine' ? liv.engine : liv.coach, shininess: 60, specular: 0x444444 }, true);
        var black = mat({ color: 0x1a1a1e });
        var roof = mat({ color: 0x3a3a40 });
        var trim = mat({ color: liv.trim, shininess: 90, specular: 0x888888 }, true);
        var red = mat({ color: 0xb3262a });
        var glass = mat({ color: 0xffd98a, emissive: 0xffc861, emissiveIntensity: 0.9 }, true);
        var car = new THREE.Group(), body = new THREE.Group();
        var g = -H / 2 - (wall.base || 0);         // the ground, in the box's frame
        function box(w, h, d, m, x, y, z) {
            var o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
            o.position.set(x, y, z); o.castShadow = true; o.receiveShadow = true;
            body.add(o); return o;
        }
        function cyl(r0, r1, len, m, x, y, z, along) {
            var o = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, len, 16), m);
            if (along === 'x') o.rotation.z = Math.PI / 2;
            if (along === 'z') o.rotation.x = Math.PI / 2;
            o.position.set(x, y, z); o.castShadow = true;
            body.add(o); return o;
        }
        function wheels(xs, r) {
            xs.forEach(function (x) {
                [-1, 1].forEach(function (s) { cyl(r, r, 0.07, black, x, g + r, s * D * 0.4, 'z'); });
            });
        }
        // The frame and the buffers, both kinds.
        box(L - 0.06, 0.1, D * 0.82, black, 0, g + 0.27, 0);
        [-1, 1].forEach(function (e) {
            [-1, 1].forEach(function (s) { cyl(0.04, 0.04, 0.1, trim, e * (L / 2 - 0.02), g + 0.3, s * D * 0.28, 'x'); });
        });
        if (wall.car === 'engine') {
            var r = D * 0.27, x0 = -L * 0.12, x1 = L / 2 - 0.1, by = g + 0.32 + r;
            wheels([L * 0.28, L * 0.04, -L * 0.2], 0.17);
            wheels([L / 2 - 0.22], 0.1);
            cyl(r, r, x1 - x0, paint, (x0 + x1) / 2, by, 0, 'x');                   // the boiler
            cyl(r * 1.04, r * 1.04, 0.22, black, x1 - 0.06, by, 0, 'x');           // smokebox
            [0.3, 0.62].forEach(function (f) { cyl(r * 1.06, r * 1.06, 0.04, trim, x0 + (x1 - x0) * f, by, 0, 'x'); });
            cyl(0.08, 0.11, 0.34, black, x1 - 0.2, by + r + 0.14, 0);              // chimney
            cyl(0.12, 0.12, 0.04, black, x1 - 0.2, by + r + 0.31, 0);
            var dome = new THREE.Mesh(new THREE.SphereGeometry(0.11, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), trim);
            dome.position.set((x0 + x1) / 2, by + r - 0.02, 0); body.add(dome);
            var lamp = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), glass);
            lamp.position.set(L / 2 - 0.02, by + r * 0.4, 0); body.add(lamp);
            box(0.06, 0.12, D * 0.86, red, L / 2 - 0.03, g + 0.28, 0);              // buffer beam
            // The cab: walls, a window each side and to the front, a roof.
            var cx0 = -L / 2 + 0.06, cx1 = x0 + 0.06, cw = cx1 - cx0, ch = by + r + 0.2 - (g + 0.32);
            box(cw, ch, D * 0.84, paint, (cx0 + cx1) / 2, g + 0.32 + ch / 2, 0);
            [-1, 1].forEach(function (s) {
                box(cw * 0.5, ch * 0.3, 0.02, glass, (cx0 + cx1) / 2 + cw * 0.06, g + 0.32 + ch * 0.66, s * D * 0.425);
            });
            box(cw + 0.12, 0.06, D * 0.94, roof, (cx0 + cx1) / 2, g + 0.32 + ch + 0.03, 0);
        } else {
            var bh = H * 0.62, y0 = g + 0.33;
            wheels([L / 2 - 0.3, L / 2 - 0.55, -L / 2 + 0.3, -L / 2 + 0.55], 0.1);
            box(L - 0.12, bh, D * 0.82, paint, 0, y0 + bh / 2, 0);
            box(L - 0.12, 0.04, D * 0.835, trim, 0, y0 + bh * 0.42, 0);
            // A rounded roof: half a cylinder along the car, a little wider.
            var rg = new THREE.CylinderGeometry(D * 0.45, D * 0.45, L - 0.06, 16, 1, false, 0, Math.PI);
            rg.rotateZ(Math.PI / 2);               // its axis along the car, the half that is left on top
            rg.scale(1, 0.4, 1);
            var top = new THREE.Mesh(rg, roof);
            top.position.set(0, y0 + bh, 0);
            top.castShadow = true; body.add(top);
            var n = Math.max(2, Math.floor((L - 0.4) / 0.36)), k, step = (L - 0.4) / n;
            for (k = 0; k < n; k++) {
                [-1, 1].forEach(function (s) {
                    box(step * 0.62, bh * 0.32, 0.02, glass, -L / 2 + 0.2 + step * (k + 0.5), y0 + bh * 0.68, s * D * 0.415);
                });
            }
        }
        if ((wall.facing || 1) < 0) body.rotation.y = Math.PI;
        car.add(body);
        car.position.set(B.cx, B.base + H / 2, B.cz);
        group.add(car);
        R.movers.push({ mesh: car, wall: wall, h: H, fade: mats, seen: 1 });
        if (wall.track) addTrack(group, wall.track[0], wall.track[1], B.cz, B.base - (wall.base || 0), D);
    }

    /* The track a train runs on, across the ground it crosses (portals.js →
       train's `track`): two steel rails at the wheels' gauge on sleepers,
       drawn only — a ball rolls over a level crossing's rails. The Level
       Crossing's lane stands over the world's own track, which hid it, so
       its trains ran across bare turf (the owner, v1.225.0: "would be nicer
       if the rails were above the fairway"). */
    var trackMats = null;
    function addTrack(group, x0, x1, z, y, D) {
        if (!trackMats) trackMats = {
            rail: new THREE.MeshPhongMaterial({ color: 0x9aa0a8, shininess: 80, specular: 0x666666 }),
            sleeper: new THREE.MeshLambertMaterial({ color: 0x4a3322 })
        };
        // On the turf's pile, which stands about 0.1 over the pad (under it
        // the track was not seen at all).
        var LIFT = 0.09;
        var len = x1 - x0, n = Math.max(2, Math.round(len / 0.34)), k, step = len / n, o;
        for (k = 0; k < n; k++) {
            o = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.03, D * 1.15), trackMats.sleeper);
            o.position.set(x0 + step * (k + 0.5), y + LIFT + 0.015, z);
            o.receiveShadow = true;
            group.add(o);
        }
        [-1, 1].forEach(function (s) {
            o = new THREE.Mesh(new THREE.BoxGeometry(len, 0.045, 0.05), trackMats.rail);
            o.position.set(x0 + len / 2, y + LIFT + 0.03 + 0.0225, z + s * D * 0.4);
            o.receiveShadow = true;
            group.add(o);
        });
    }

    // How far into its run a train's car is from the nearer end, 0 to 1.
    function trainSeen(wall, t) {
        var m = wall.move, u = P.runOffset(m, t) + m.amp, e = Math.min(u, 2 * m.amp - u);
        return Math.max(0, Math.min(1, e / TRAIN_FADE));
    }

    /* A flipper, drawn as a pinball flipper rather than as the box it is to
       the solver: a bat that tapers from a round heel to a round tip, a white
       body over a red rubber band at the height of the ball's middle, and a
       chrome cap on the pin it turns about — the heel end for a hinged one
       (courses.flipper `hinge`), the middle for one that is not. The outline
       is the box's own length and, at the heel, its thickness; the tip is a
       quarter narrower than the box, which is a few millimetres of lie at the
       one end and the whole difference between a bat and a plank.

       Built in the bat's own frame about its middle, so it rides R.movers
       exactly as the box did (syncMovers puts the middle where wallBox says
       and turns it to its yaw). */
    /* A slingshot (courses.slingshot): a white triangle of plastic on the
       table with a lit insert let into its top, and a band of rubber round
       its three sides at the height the ball meets it — the face the kicker
       is behind in the hole's own pink. Lit and flashed like a pop bumper
       (R.posts, glowPosts), off the same event. Built in world coordinates:
       the shape's points are the table's. */
    var SLING_RUBBER = 0xff4fa3;
    function addSling(group, wall) {
        var tri = wall.tri, base = wall.base || 0, h = wall.h, k;
        var mx = (tri[0].x + tri[1].x + tri[2].x) / 3, mz = (tri[0].z + tri[1].z + tri[2].z) / 3;
        // The triangle pulled in (or pushed out) towards its middle by `d`.
        function grown(d) {
            return tri.map(function (p) {
                var dx = p.x - mx, dz = p.z - mz, r = Math.sqrt(dx * dx + dz * dz) || 1;
                return { x: p.x + dx / r * d, z: p.z + dz / r * d };
            });
        }
        function shapeOf(pts, hole) {
            var sh = new THREE.Shape();
            sh.moveTo(pts[0].x, pts[0].z);
            for (k = 1; k < pts.length; k++) sh.lineTo(pts[k].x, pts[k].z);
            sh.closePath();
            if (hole) {
                var hp = new THREE.Path();
                hp.moveTo(hole[0].x, hole[0].z);
                for (k = hole.length - 1; k >= 1; k--) hp.lineTo(hole[k].x, hole[k].z);
                hp.closePath();
                sh.holes.push(hp);
            }
            return sh;
        }
        function slab(shape, depth, top, mat) {
            var geo = new THREE.ExtrudeGeometry(shape, { depth: depth, bevelEnabled: false });
            geo.rotateX(Math.PI / 2);              // shape's y → world z, extruded down
            geo.translate(0, top, 0);
            var m = new THREE.Mesh(geo, mat);
            m.castShadow = true;
            m.receiveShadow = true;
            group.add(m);
            return m;
        }
        var body = R.surf.flipperBody || (R.surf.flipperBody = new THREE.MeshPhongMaterial({
            color: 0xf5f2f7, shininess: 70, specular: 0x9a9a9a
        }));
        var rubber = R.surf.slingRubber || (R.surf.slingRubber = new THREE.MeshLambertMaterial({ color: SLING_RUBBER }));
        var top = base + h;
        slab(shapeOf(grown(-0.12)), h, top, body);
        slab(shapeOf(grown(0.02), grown(-0.12)), 0.16, C.BALL_R + 0.08, rubber);
        var lamp = new THREE.MeshPhongMaterial({
            color: 0x3ee0ff, emissive: 0x3ee0ff, emissiveIntensity: 0.5, shininess: 90
        });
        slab(shapeOf(grown(-0.34)), 0.012, top + 0.012, lamp).castShadow = false;
        var pool = slab(shapeOf(grown(0.35)), 0.004, 0.014, new THREE.MeshBasicMaterial({
            color: SLING_RUBBER, transparent: true, opacity: 0.08, depthWrite: false,
            blending: THREE.AdditiveBlending
        }));
        pool.castShadow = pool.receiveShadow = false;
        R.posts.push({ wall: wall, lamp: lamp, pool: pool, flash: 0, ph: mx * 1.3 });
    }

    function addFlipper(group, wall, B) {
        var len = wall.w, t = wall.d, h = wall.h, sw = wall.swing;
        var heel = sw.hinge ? (sw.reach > 0 ? -1 : 1) : -1;   // which end is the heel, in local x
        function outline(grow) {
            var r0 = t / 2 + grow, r1 = t * 0.375 + grow;
            var x0 = heel * (len / 2 - t / 2), x1 = -heel * (len / 2 - t * 0.375);
            var shape = new THREE.Shape(), k, a, n = 12;
            // Round the heel, then the tip, joined by the two tangents.
            for (k = 0; k <= n; k++) {
                a = Math.PI / 2 + k / n * Math.PI;
                if (heel > 0) a += Math.PI;
                var px = x0 + Math.cos(a) * r0, pz = Math.sin(a) * r0;
                if (k) shape.lineTo(px, pz); else shape.moveTo(px, pz);
            }
            for (k = 0; k <= n; k++) {
                a = -Math.PI / 2 + k / n * Math.PI;
                if (heel > 0) a += Math.PI;
                shape.lineTo(x1 + Math.cos(a) * r1, Math.sin(a) * r1);
            }
            shape.closePath();
            return shape;
        }
        function slab(shape, depth, y0, mat) {
            var geo = new THREE.ExtrudeGeometry(shape, { depth: depth, bevelEnabled: false, curveSegments: 6 });
            geo.rotateX(Math.PI / 2);              // shape's y → world z, extruded down
            geo.translate(0, y0 + depth, 0);
            var m = new THREE.Mesh(geo, mat);
            m.castShadow = true;
            m.receiveShadow = true;
            return m;
        }
        var fBodyCol = R.theme && R.theme.flipperBody ? R.theme.flipperBody : 0xf5f2f7;
        var fTrimCol = R.theme && R.theme.flipperTrim ? R.theme.flipperTrim : 0xd8283a;
        var fPinCol = R.theme && R.theme.flipperPin ? R.theme.flipperPin : 0xc9d2da;
        var body = R.surf.flipperBody || (R.surf.flipperBody = new THREE.MeshPhongMaterial({
            color: fBodyCol, shininess: 70, specular: 0x9a9a9a
        }));
        var rubber = R.surf.flipperRubber || (R.surf.flipperRubber = new THREE.MeshLambertMaterial({ color: fTrimCol }));
        var bat = new THREE.Group();
        // Centred on the box's middle in y, which is where syncMovers puts it.
        bat.add(slab(outline(-0.02), h, -h / 2, body));
        bat.add(slab(outline(0.015), 0.16, C.BALL_R - 0.08 - (B.base + h / 2) + (wall.base || 0) + 0.1, rubber));
        bat.position.set(B.cx, B.base + h / 2, B.cz);
        bat.rotation.y = B.yaw;
        group.add(bat);
        R.movers.push({ mesh: bat, wall: wall, h: h });

        var px = sw.hinge ? sw.hinge.x : B.cx, pz = sw.hinge ? sw.hinge.z : B.cz;
        var chrome = R.surf.chrome || (R.surf.chrome = new THREE.MeshPhongMaterial({
            color: fPinCol, shininess: 140, specular: 0xffffff
        }));
        var pin = new THREE.Mesh(new THREE.CylinderGeometry(t * 0.32, t * 0.36, h + 0.06, 16), chrome);
        pin.position.set(px, B.base + (h + 0.06) / 2, pz);
        pin.castShadow = true;
        group.add(pin);
    }
})(window.G3);
