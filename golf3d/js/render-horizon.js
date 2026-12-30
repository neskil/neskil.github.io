/* The real land round a real course: the ridge it lies under, the plain in
   front of it, the bay past that. Off the height model
   (tools/bake-horizon.py → raw.horizon), and in place of the made-up range
   and ridges for a club that has it. REAL-COURSES.md → "The view past the
   course" says how to give a club one. */
(function (G3) {
    'use strict';

    var P = G3.physics;
    var SH = G3.shaders;
    var DW = G3.draw;
    var R = DW.R;

    DW.landRound = landRound;
    DW.addLand = addLand;
    DW.landFog = landFog;
    // The theme's floor, as it is worn here: the plain floor is a pale mint.
    var LAND_TINT = new THREE.Color(0.58, 0.60, 0.40);

    // …and by the property's edge, as dark as the rough it meets there.
    var EDGE_TONE = new THREE.Color(0.68, 0.70, 0.68);
    // …and what makes the rough's own colour, in that light, the colour its blades come out as.
    var ROUGH_TONE = new THREE.Color(0.96, 1.10, 1.09);
    var WATER = 0, WOOD = 1, FIELD = 2, GRASS = 3, TOWN = 4, HEATH = 5;
    // One number for every course: how tall the land is drawn, 1 being true.
    var LAND_HEIGHT = 1;
    var SECT = 720;         // half a degree, the bake's own spacing
    var CROP_LIT = 0.94;      // a crop's stalks as the land's own shader draws them
    var WEDGES = 16;        // drawn in slices, so the ones behind the camera are not
    var TRUE_OUT = 50;      // this far past the property it lies where it really does
    var TRUE_MAX = 225;     // …or this far from the hole, at most
    var RIM = 292;          // and everything further is drawn in by here
    var FAR_M = 25000;
    var FAR_RINGS = 26;
    var NEAR_AT = [-2, 1, 4, 8, 13, 19, 26, 34, 42, 50];
    var EASE = 45;          // the property's edge is levelled: the land's own height comes back over this
    var UNDER = 7;          // how far the old flat floor is sunk out there
    var CANOPY_M = 14;

    function bytes(b64) {
        var s = atob(b64), a = new Uint8Array(s.length);
        for (var i = 0; i < a.length; i++) a[i] = s.charCodeAt(i);
        return a;
    }

    function smooth(t) { return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t); }

    /* The land as one hole sees it. A camera with 400 units of depth cannot
       hold 25 km, and does not have to: what is far off only has to be in the
       right direction and at the right angle above the eye. So each bearing
       from the hole's middle is true to the metre for TRUE_OUT units past the
       property, and from there the distance is squeezed into what is left
       before RIM, with every height scaled to keep its angle. */
    function landRound(hole) {
        var Z = hole.horizon;
        if (!Z) return null;
        if (hole._land) return hole._land;
        if (!Z.H) { Z.H = bytes(Z.h); Z.K = bytes(Z.k); }
        // x0…x1 and z0…z1 are the property. `turn` is how the game lies on the map.
        var x0 = Z.x0, z0 = Z.z0, x1 = x0 + Z.w, z1 = z0 + Z.d, sn = Z.turn[0], cs = Z.turn[1];
        var up = hole.landExag * LAND_HEIGHT / Z.m, step = Math.log(Z.r1 / Z.r0) / (Z.rings - 1);
        var vx = (hole.tee.x + hole.cup.x) / 2, vz = (hole.tee.z + hole.cup.z) / 2;
        vx = Math.max(x0 + 4, Math.min(x1 - 4, vx)); vz = Math.max(z0 + 4, Math.min(z1 - 4, vz));
        var under = P.surfaceUnder(hole, vx, vz, Infinity);
        var lake = hole.scenery && hole.scenery.lake;
        var eye = (under ? under.y : 0) + 0.5, far = FAR_M / Z.m;

        // Height (m over the property's edge), and how much of it is each kind
        // of country, at a real place given in the game's units.
        var out = { h: 0, wood: 0, kind: 0 };
        function real(x, z) {
            var dx = (x - (x0 + x1) / 2) * Z.m, dz = (z - (z0 + z1) / 2) * Z.m;
            var e = cs * dz - sn * dx, n = cs * dx + sn * dz, d = Math.max(Z.r0, Math.hypot(e, n));
            var a = Math.atan2(e, n) / (Math.PI * 2) * Z.ang, i = Math.min(Z.rings - 1.001, Math.log(d / Z.r0) / step);
            a = (a + Z.ang) % Z.ang;
            var a0 = Math.floor(a), i0 = Math.floor(i), fa = a - a0, fi = i - i0, a1 = (a0 + 1) % Z.ang;
            var p = i0 * Z.ang + a0 % Z.ang, q = i0 * Z.ang + a1, r = p + Z.ang, s = q + Z.ang, T = Z.H, K = Z.K;
            out.h = ((T[p] * (1 - fa) + T[q] * fa) * (1 - fi) + (T[r] * (1 - fa) + T[s] * fa) * fi) * Z.q - Z.base;
            out.wood = ((K[p] === WOOD) * (1 - fa) + (K[q] === WOOD) * fa) * (1 - fi) + ((K[r] === WOOD) * (1 - fa) + (K[s] === WOOD) * fa) * fi;
            out.kind = K[(fi < 0.5 ? 0 : Z.ang) + (fa < 0.5 ? p : q)];
            if (out.kind === WATER) {
                // Level with the water about it, and not with the banks it is read between.
                var hw = 0, wn = 0;
                [p, q, r, s].forEach(function (c) { if (K[c] === WATER) { hw += T[c]; wn++; } });
                out.h = hw / wn * Z.q - Z.base;
            }
            return out;
        }
        // A level sheet of water at a real distance, as drawn at r.
        function sheetY(level, dist, r) {
            return eye + (level - dist * dist * Z.m * Z.m / 14.6e6 * up - eye) * r / dist;
        }
        // The other way: the level of the sheet that is at `y` there.
        function levelOf(y, r, dist) { return eye + (y - eye) * dist / r + dist * dist * Z.m * Z.m / 14.6e6 * up; }
        // Where the property ends on a bearing.
        function exit(ux, uz) {
            var tx = ux > 1e-6 ? (x1 - vx) / ux : ux < -1e-6 ? (x0 - vx) / ux : Infinity;
            var tz = uz > 1e-6 ? (z1 - vz) / uz : uz < -1e-6 ? (z0 - vz) / uz : Infinity;
            return Math.min(tx, tz);
        }
        function trueTo(ex) { return Math.min(ex + TRUE_OUT, TRUE_MAX); }
        // What is drawn `r` from the middle, `past` the property: how far off
        // it really is, and its height as drawn.
        function put(ux, uz, r, ex, floor) {
            var rT = trueTo(ex), dist = r <= rT ? r : rT * Math.pow(far / rT, (r - rT) / (RIM - rT));
            var s = real(vx + ux * dist, vz + uz * dist), x = vx + ux * r, z = vz + uz * r;
            var gap = Math.hypot(Math.max(0, x0 - x, x - x1), Math.max(0, z0 - z, z - z1));
            // The far side of the bay is partly under the bulge of the sea.
            var h = s.h - dist * dist * Z.m * Z.m / 14.6e6;
            var y = eye + (h * up - eye) * r / dist;
            y = floor + (y - floor) * smooth(gap / EASE);
            /* A lake that runs off the ground (Omberg's) has a sheet of its
               own out to the horizon (lakeSheet): the water here goes under
               it, and what stands above it is the far shore. */
            var sunk = !!lake && s.kind === WATER && (lake.sea || (lake.south ? z < lake.z1 : x > lake.x - 8));
            if (sunk) y = Math.min(y, sheetY(lake.y, dist, r)) - Math.max(0.6, 1.5 * r / dist);
            return { sunk: sunk, y: y, dist: dist, k: r / dist, gap: gap, wood: s.wood, kind: s.kind, h: h };
        }
        hole._land = {
            x: vx, z: vz, x0: x0, z0: z0, x1: x1, z1: z1, exit: exit, trueTo: trueTo, put: put, up: up, sheetY: sheetY, levelOf: levelOf,
            // For the trees: the ground, and how wooded it is, at a place as drawn.
            at: function (x, z, floor) {
                var dx = x - vx, dz = z - vz, r = Math.hypot(dx, dz) || 1e-6, ux = dx / r, uz = dz / r;
                return put(ux, uz, r, exit(ux, uz), floor);
            }
        };
        return hole._land;
    }

    /* A lake out to the horizon, for scenery.js: level where the land lies true
       and drawn in with it past that. A flat sheet instead is cut off by the
       camera's far plane, which leaves a strip of sky under the horizon. */
    function lakeSheet(hole, lake) {
        var L = landRound(hole);
        if (!L) return null;
        if (lake.sea) return seaSheet(L, lake);
        var pos = [], idx = [], ROWS = 26, N = 240, i, j, a, r, q, ux, uz, from, to, cut, v, t;
        var out = lake.south ? L.z - lake.z1 : lake.x0 - L.x;
        for (j = 0; j <= N; j++) {
            a = j / N * Math.PI * 2; ux = Math.cos(a); uz = Math.sin(a);
            // `out`: how far it is to the lake's side; `t`: how much of the bearing goes there.
            t = lake.south ? -uz : ux;
            cut = out / (t || 1e-9);
            from = 0; to = RIM;
            if (t > 1e-6) from = Math.min(RIM, Math.max(0, cut));
            else if (out > 0) from = RIM;
            else if (t < -1e-6) to = Math.min(RIM, cut);
            for (i = 0; i <= ROWS; i++) {
                r = from + (to - from) * i / ROWS;
                q = L.put(ux, uz, Math.max(r, 1e-3), L.exit(ux, uz), 0);
                pos.push(L.x + ux * r, L.sheetY(lake.y, q.dist, Math.max(r, 1e-3)), L.z + uz * r);
                if (i < ROWS && j < N) {
                    v = j * (ROWS + 1) + i;
                    idx.push(v, v + ROWS + 1, v + 1, v + 1, v + ROWS + 1, v + ROWS + 2);
                }
            }
        }
        return level(pos, idx);
    }
    /* The sea on more than one side: its tiles inside the property, and past
       that a ring all round out to the horizon. The land is higher where there
       is any, so the ring goes under it; inside the property it would have
       shown in every hollow near sea level. */
    function seaSheet(L, lake) {
        var pos = [], idx = [], ROWS = 26, STEP = 4, i, j, v;
        function at(x, z) {
            var r = Math.hypot(x - L.x, z - L.z) || 1e-3;
            pos.push(x, L.sheetY(lake.y, r, r), z);
        }
        lake.tiles.forEach(function (t) {
            var n = Math.max(1, Math.ceil(t.w / STEP)), m = Math.max(1, Math.ceil(t.d / STEP));
            v = pos.length / 3;
            for (j = 0; j <= m; j++) for (i = 0; i <= n; i++) at(t.x + t.w * i / n, t.z + t.d * j / m);
            for (j = 0; j < m; j++) for (i = 0; i < n; i++) {
                var k = v + j * (n + 1) + i;
                idx.push(k, k + n + 1, k + 1, k + 1, k + n + 1, k + n + 2);
            }
        });
        // The property's corners are bearings of their own, or the ring cuts across them.
        var turns = [];
        for (j = 0; j < 240; j++) turns.push(j / 240 * Math.PI * 2);
        [[L.x0, L.z0], [L.x0, L.z1], [L.x1, L.z0], [L.x1, L.z1]].forEach(function (c) {
            turns.push((Math.atan2(c[1] - L.z, c[0] - L.x) + Math.PI * 2) % (Math.PI * 2));
        });
        turns.sort(function (a, b) { return a - b; });
        turns.push(turns[0] + Math.PI * 2);
        v = pos.length / 3;
        turns.forEach(function (a, j) {
            var ux = Math.cos(a), uz = Math.sin(a), ex = L.exit(ux, uz) - 3;     // a little under the tiles, or a hairline shows
            for (i = 0; i <= ROWS; i++) {
                var r = ex + (RIM - ex) * i / ROWS, k = v + j * (ROWS + 1) + i;
                pos.push(L.x + ux * r, L.sheetY(lake.y, L.put(ux, uz, r, ex, 0).dist, r), L.z + uz * r);
                if (i < ROWS && j < turns.length - 1) idx.push(k, k + ROWS + 1, k + 1, k + 1, k + ROWS + 1, k + ROWS + 2);
            }
        });
        return level(pos, idx);
    }
    function level(pos, idx) {
        var i, g = new THREE.BufferGeometry(), up = new Float32Array(pos.length), uv = new Float32Array(pos.length / 3 * 2);
        for (i = 0; i < up.length; i += 3) { up[i + 1] = 1; uv[i / 3 * 2] = pos[i]; uv[i / 3 * 2 + 1] = pos[i + 2]; }
        g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
        g.setAttribute('normal', new THREE.BufferAttribute(up, 3));
        g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
        g.setIndex(idx);
        return g;
    }

    /* How far you can see, in units: 35 km on a clear day, under two in a
       mist. The scene's own fog is written for made-up country and is solid at
       280 units, which is the foot of the ridge. */
    function sight(weather) { return 1500 * Math.pow(weather.fog, 2.6); }
    function landFog(hole, weather) {
        if (!hole.horizon || weather.fog < 0.8) return;     // a mist stays as thick as it was
        var v = sight(weather);
        R.fogNear = Math.max(R.fogNear, v * 0.05);
        R.fogFar = Math.max(R.fogFar, v * 1.5);
    }

    DW.lakeSheet = lakeSheet;
    function material() {
        var mat = new THREE.MeshLambertMaterial({ vertexColors: true });
        mat.onBeforeCompile = landShader;
        return mat;
    }
    function landShader(shader) {
        shader.vertexShader = 'attribute vec3 land;\nvarying vec3 vLand;\n' + SH.SUR_VS_HEAD +
            shader.vertexShader.replace('#include <begin_vertex>', SH.SUR_VS_BODY + '\n\tvLand = land;');
        shader.fragmentShader = 'varying vec3 vLand;\n' + SH.SUR_FS_HEAD + shader.fragmentShader
            .replace('#include <map_fragment>', SH.LAND_FS_BODY)
            .replace('#include <fog_fragment>', SH.LAND_FS_FOG);
    }

    /* The course's own ground past the ragged line (render-ground.js,
       splitCountry), in the land's shader and in the colour of the land it
       meets. In a tint of its own it was a pale green ribbon round the whole
       property, ruler-straight on the outside, between two woods. One mesh. */
    var strip = null, tone = new THREE.Color(), kinds = [0, 0, 0], STRIP_FADE = 9;
    DW.stripPart = function (geo, x, y, z) {
        var p = geo.attributes.position, n = geo.attributes.normal, idx = geo.index.array, map = {}, i, v, k;
        var fences = G3.physics.fenceRects(R.country);
        if (!strip) strip = { pos: [], nrm: [], col: [], land: [], idx: [] };
        for (i = 0; i < idx.length; i++) {
            v = idx[i];
            if (map[v] === undefined) {
                map[v] = strip.pos.length / 3;
                var crop = R.landTone(x + p.getX(v), z + p.getZ(v), tone, kinds);
                k = 1 - kinds[0] * 0.2;     // as the land's own first row
                // Where the rough ends it is still that meadow, and the land's darker green comes on over some metres.
                var gx = x + p.getX(v), gz = z + p.getZ(v);
                var lush = (1 - smooth((DW.fenceDist(fences, gx, gz) - DW.countryLine(gx, gz)) / STRIP_FADE)) * (1 - kinds[0]) * (1 - kinds[1]);
                if (!crop) tone.lerp(R.roughTone, lush);
                strip.pos.push(x + p.getX(v), y + p.getY(v), z + p.getZ(v));
                strip.nrm.push(n.getX(v), n.getY(v), n.getZ(v));
                strip.col.push(tone.r * k, tone.g * k, tone.b * k);
                strip.land.push(kinds[0], kinds[1], kinds[2]);
            }
            strip.idx.push(map[v]);
        }
    };
    DW.flushStrip = function (group) {
        if (!strip) return;
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(strip.pos, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(strip.nrm, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(strip.col, 3));
        g.setAttribute('land', new THREE.Float32BufferAttribute(strip.land, 3));
        g.setIndex(strip.idx);
        strip = null;
        var mat = material();
        if (DW.rich()) {
            // It lies a few steps from the rough, so it has the turf's own blades and tufts (soilMap).
            mat.onBeforeCompile = function (sh) {
                landShader(sh);
                sh.uniforms.soilMap = DW.soilMap();
                sh.fragmentShader = 'uniform sampler2D soilMap;\n' + sh.fragmentShader.replace(SH.LAND_FS_BODY, SH.LAND_FS_BODY + SH.LAND_FS_NEAR);
            };
            mat.customProgramCacheKey = function () { return 'land-strip'; };
        }
        var m = new THREE.Mesh(g, mat);
        m.name = 'land-strip';
        m.receiveShadow = true;
        group.add(m);
    };

    // As dark as the crowns on the course (render-trees.js, fillCanopy), or the
    // forest turns to meadow at its edge: conifers or leafy by its own trees.
    function woodTone(hole) {
        var trees = hole.scenery && hole.scenery.trees || [], fir = 0;
        trees.forEach(function (t) { if (t.pine || t.spruce) fir++; });
        return new THREE.Color('#1c2c10').lerp(new THREE.Color('#0c180e'), trees.length ? fir / trees.length : 1);
    }

    function addLand(group, hole, theme, weather, surround) {
        var L = landRound(hole);
        if (!L) return false;
        var floor = -0.15, i, j, a, r, q, v, n = NEAR_AT.length, rows = n + FAR_RINGS;

        // The flat floor goes down out of the way outside the property.
        var sp = surround.geometry.attributes.position, sx, sz;
        for (i = 0; i < sp.count; i++) {
            sx = surround.position.x + sp.getX(i); sz = surround.position.z + sp.getZ(i);
            if (sx < L.x0 || sz < L.z0 || sx > L.x1 || sz > L.z1) sp.setY(i, Math.min(sp.getY(i), -UNDER - 12));
        }
        R.groundAt = function (x, z) { return L.at(x, z, floor).y; };

        // Darker than they look here: the palette is read as linear light
        // (README → "Light"), and the floor's own texture halves its green.
        var C = {}, c = new THREE.Color();
        C[WATER] = new THREE.Color('#3a5a70'); C[WOOD] = woodTone(hole);
        C[FIELD] = new THREE.Color('#8a7a3c'); C[GRASS] = new THREE.Color(theme.floor).multiply(LAND_TINT);
        C[TOWN] = new THREE.Color('#5c5444'); C[HEATH] = new THREE.Color('#5a5a34');
        var green = C[GRASS].clone().multiplyScalar(1.2);
        var crops = hole.scenery && hole.scenery.crops || [], tones = {};
        function cropAt(x, z) {
            var f = crops.filter(function (f) { return G3.physics.inField([f], x, z); })[0];
            if (!f || f.kind === 'pasture') return null;
            return tones[f.kind] || (tones[f.kind] = new THREE.Color(G3.cropTone(f.kind)).multiplyScalar(CROP_LIT));
        }
        // What the land is at the property's edge, for the strip that meets it (landStrip).
        var near = C[GRASS].clone().multiply(EDGE_TONE);
        R.landTone = function (x, z, col, land) {
            var dx = x - L.x, dz = z - L.z, r = Math.hypot(dx, dz) || 1e-6, ux = dx / r, uz = dz / r, ex = L.exit(ux, uz);
            var q = L.put(ux, uz, ex + 0.5, ex, floor), crop = cropAt(L.x + ux * (ex - 0.8), L.z + uz * (ex - 0.8));
            // The water out there is on a coarse map: it colours only the last of the course's own ground, or a dry field had a pond in it (Sveg 1).
            var wet = q.kind === WATER && r > ex - 1.5;
            col.copy(wet ? C[WATER] : crop || near).lerp(C[WOOD], wet ? 0 : q.wood * 0.95);
            land[0] = wet ? 0 : q.wood; land[1] = wet ? 1 : 0; land[2] = 1 - Math.exp(-r / sight(weather));
            return !!crop;
        };
        R.roughTone = new THREE.Color(theme.rough || theme.floor).multiply(LAND_TINT).multiply(EDGE_TONE).multiply(ROUGH_TONE);
        var S1 = SECT + 1, N = rows * S1;
        var pos = new Float32Array(N * 3), tru = new Float32Array(N * 3), col = new Float32Array(N * 3), land = new Float32Array(N * 3);
        var v0 = sight(weather), sunk = new Uint8Array(N), wet = new Uint8Array(N), lev = new Float32Array(N), rad = new Float32Array(N * 2);
        for (j = 0; j <= SECT; j++) {
            a = (j % SECT) / SECT * Math.PI * 2;
            var ux = Math.cos(a), uz = Math.sin(a), ex = L.exit(ux, uz), rT = L.trueTo(ex);
            // A field that runs off the property goes on past it: cut along the edge, it lay there like a carpet.
            var crop = cropAt(L.x + ux * (ex - 0.8), L.z + uz * (ex - 0.8));
            for (i = 0; i < rows; i++) {
                r = i < n ? ex + NEAR_AT[i] * (rT - ex) / TRUE_OUT : rT + (RIM - rT) * (i - n + 1) / FAR_RINGS;
                q = L.put(ux, uz, r, ex, floor);
                sunk[i * S1 + j] = q.sunk ? 1 : 0;
                // A lake or a river (waterSheet): its bed goes under the sheet drawn on it.
                rad[(i * S1 + j) * 2] = r; rad[(i * S1 + j) * 2 + 1] = q.dist;
                if (q.kind === WATER && !q.sunk) {
                    wet[i * S1 + j] = 1; lev[i * S1 + j] = q.y;
                    q.y -= BED_M * L.up * q.k * smooth(q.gap / 6);
                }
                v = (i * S1 + j) * 3;
                /* A wood's first rows are trees (addWoods) and the rest of it is
                   its height, each crown a little different or it is a wall
                   with a level top. */
                var tall = q.wood * smooth((q.gap - 9) / 12) * CANOPY_M * L.up * q.k *
                    (0.7 + 0.6 * DW.surNoise(j * 0.83 + i * 7.1, i * 3.7 + j * 0.31));
                pos[v] = ux * r; pos[v + 1] = q.y + tall; pos[v + 2] = uz * r;
                tru[v] = ux * q.dist; tru[v + 1] = q.h * L.up + (q.kind === WATER ? 0 : tall / q.k * 0.5); tru[v + 2] = uz * q.dist;
                // Which crop grows in a field is a slow noise's to say.
                c.copy(C[q.kind]);
                if (q.kind === FIELD && DW.surNoise((L.x + ux * q.dist) * 0.021, (L.z + uz * q.dist) * 0.021) > 0.45) c.copy(green);
                if (q.kind !== WOOD && q.kind !== WATER) c.lerp(C[GRASS], 1 - smooth(q.gap / 30)).lerp(near, 1 - smooth(q.gap / 60));
                if (crop && q.kind !== WATER) c.lerp(crop, 1 - smooth((q.gap - (q.kind === FIELD ? 40 : 14)) / 16));
                c.lerp(C[WOOD], q.kind === WATER ? 0 : q.wood * 0.95);
                col[v] = c.r; col[v + 1] = c.g; col[v + 2] = c.b;
                land[v] = q.kind === WATER ? 0 : q.wood;
                land[v + 1] = q.kind === WATER ? 1 : 0;
                land[v + 2] = 1 - Math.exp(-q.dist / v0);
            }
        }
        /* Water under a lake's own sheet is never seen, only the bank that
           comes up out of it: that is the shore's colour all the way down.
           Left blue, it ran up the far side like a curtain. */
        for (i = 0; i < rows; i++) for (j = 0; j <= SECT; j++) {
            if (!sunk[i * S1 + j] && !wet[i * S1 + j]) continue;
            v = (i * S1 + j) * 3;
            var from = -1;
            [[1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 0], [2, 0]].some(function (o) {
                var k = i + o[0], m = (j + o[1] + SECT) % SECT;
                if (k < 0 || k >= rows || sunk[k * S1 + m] || wet[k * S1 + m]) return false;
                from = (k * S1 + m) * 3;
                return true;
            });
            if (from < 0) {
                if (wet[i * S1 + j]) { land[v] = land[v + 1] = 0; col[v] = C[GRASS].r; col[v + 1] = C[GRASS].g; col[v + 2] = C[GRASS].b; }
                continue;
            }
            for (var e = 0; e < 3; e++) { col[v + e] = col[from + e]; if (e < 2) land[v + e] = land[from + e]; }
        }
        // Lit by the slope it really has, not the one it is squeezed to.
        var idx = [];
        for (i = 0; i < rows - 1; i++) for (j = 0; j < SECT; j++) {
            v = i * S1 + j;
            idx.push(v, v + 1, v + S1 + 1, v, v + S1 + 1, v + S1);
        }
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(tru, 3));
        g.setIndex(idx);
        g.computeVertexNormals();
        var nrm = g.attributes.normal, mat = material(), per = SECT / WEDGES, w;
        for (i = 0; i < rows; i++) {        // the first bearing and the last are one
            v = i * S1;
            nrm.setXYZ(v + SECT, nrm.getX(v), nrm.getY(v), nrm.getZ(v));
        }
        // The side of a wood is stems and shade; only its top is in the sun.
        for (v = 0; v < N; v++) {
            var side = 1 - land[v * 3] * (0.2 + 0.4 * smooth((0.97 - nrm.getY(v)) / 0.3));
            for (i = 0; i < 3; i++) col[v * 3 + i] *= side;
        }
        function cut(src, w0) {
            var o = new Float32Array(rows * (per + 1) * 3);
            for (var k = 0; k < rows; k++) o.set(src.subarray((k * S1 + w0) * 3, (k * S1 + w0 + per + 1) * 3), k * (per + 1) * 3);
            return new THREE.BufferAttribute(o, 3);
        }
        var six = [];
        for (i = 0; i < rows - 1; i++) for (j = 0; j < per; j++) {
            v = i * (per + 1) + j;
            six.push(v, v + 1, v + per + 2, v, v + per + 2, v + per + 1);
        }
        for (w = 0; w < WEDGES; w++) {
            var part = new THREE.BufferGeometry();
            part.setAttribute('position', cut(pos, w * per));
            part.setAttribute('normal', cut(nrm.array, w * per));
            part.setAttribute('color', cut(col, w * per));
            part.setAttribute('land', cut(land, w * per));
            part.setIndex(six);
            var mesh = new THREE.Mesh(part, mat);
            mesh.position.set(L.x, 0, L.z);
            mesh.name = 'land-round';
            group.add(mesh);
        }
        waterSheet(group, L, mat, wet, lev, rad, rows, S1, C[WATER], v0);
        return true;
    }
    /* The lakes and rivers out there, flat. The map says what each point is and
       not where the shore goes, so blue painted on the points ran up every bank
       to the next one, in peaks (the owner at Sveg 1: "what's with the blue
       here?"). A sheet at the water's own level instead, a step wider than its
       points: the ground comes up through it, and that is the shore. */
    var BED_M = 5;
    function waterSheet(group, L, mat, wet, lev, rad, rows, S1, blue, v0) {
        var pos = [], nrm = [], col = [], land = [], idx = [], i, j, k;
        for (i = 0; i < rows - 1; i++) for (j = 0; j < S1 - 1; j++) {
            var c = [i * S1 + j, i * S1 + j + 1, (i + 1) * S1 + j + 1, (i + 1) * S1 + j], level = 0, n = 0;
            for (k = 0; k < 4; k++) if (wet[c[k]]) { level += L.levelOf(lev[c[k]], rad[c[k] * 2], rad[c[k] * 2 + 1]); n++; }
            if (!n) continue;
            var at = pos.length / 3;
            for (k = 0; k < 4; k++) {
                var r = rad[c[k] * 2], dist = rad[c[k] * 2 + 1], a = (c[k] % S1) / SECT * Math.PI * 2;
                pos.push(Math.cos(a) * r, (wet[c[k]] ? lev[c[k]] : L.sheetY(level / n, dist, r)) + 0.02, Math.sin(a) * r);
                nrm.push(0, 1, 0); col.push(blue.r, blue.g, blue.b);
                land.push(0, 1, 1 - Math.exp(-dist / v0));
            }
            idx.push(at, at + 1, at + 2, at, at + 2, at + 3);
        }
        if (!idx.length) return;
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        g.setAttribute('land', new THREE.Float32BufferAttribute(land, 3));
        g.setIndex(idx);
        var m = new THREE.Mesh(g, mat);
        m.position.set(L.x, 0, L.z);
        m.name = 'land-water';
        group.add(m);
    }
})(window.G3);
