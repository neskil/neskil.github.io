/* Mist that lies on the ground of a made-up long course: a few thin layers
   that follow the land, thickest in the hollows and over the water, drifting on
   the wind. It parts round the ball, and closes again behind it. The flat banks
   (weather.js, buildMist) could not be used out here: rolling ground cut them
   off in hard-edged ovals. Scenery only, and none of it on a green. */
(function () {
    'use strict';
    var G3 = window.G3, DW = G3.draw, R = DW.R, P = G3.physics, C = G3.CONFIG;

    // How much of it each sky has, on the few courses it belongs to (theme.groundMist).
    // Anywhere else only a misty morning has it (the owner: "Not all maps need the ground fog").
    var SKY = { mist: 0.85, golden: 0.6, drizzle: 0.6, overcast: 0.5, rain: 0.5, fair: 0.33, clear: 0.3 };
    var CELL = 1.25, LAYERS = 4, TALL = 1.05, HOLLOW = 7, CLIFF = 1.3, CLEAR = 1.5;
    var TOUCH = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    var tex = null, M = null;

    // Soft lumps that tile, in two sizes: red the big ones, green the small.
    function lumps() {
        if (tex) return tex;
        var S = 128, d = new Uint8Array(S * S * 4), i, k;
        function h(x, y, n, s) { x = (x % n + n) % n; y = (y % n + n) % n; var v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); }
        function noise(u, v, n, s) {
            var x = u * n, y = v * n, a = Math.floor(x), b = Math.floor(y), f = x - a, e = y - b;
            f = f * f * (3 - 2 * f); e = e * e * (3 - 2 * e);
            return (h(a, b, n, s) * (1 - f) + h(a + 1, b, n, s) * f) * (1 - e) + (h(a, b + 1, n, s) * (1 - f) + h(a + 1, b + 1, n, s) * f) * e;
        }
        function fbm(u, v, n, s) { return noise(u, v, n, s) * 0.53 + noise(u, v, n * 2, s + 1) * 0.27 + noise(u, v, n * 4, s + 2) * 0.13 + noise(u, v, n * 8, s + 3) * 0.07; }
        for (i = 0; i < S; i++) for (k = 0; k < S; k++) {
            var o = (i * S + k) * 4;
            d[o] = 255 * fbm(k / S, i / S, 4, 1); d[o + 1] = 255 * fbm(k / S, i / S, 6, 9); d[o + 2] = 0; d[o + 3] = 255;
        }
        tex = new THREE.DataTexture(d, S, S, THREE.RGBAFormat);
        tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
        tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.generateMipmaps = true; tex.needsUpdate = true;
        tex.userData = { keep: true };
        return tex;
    }

    /* The trunks and stakes that stand up through it. A sheet cut by a post
       ended in a ruled line across it, one a layer. So every place knows the
       nearest post (how far off it is each way, and how thick), and the sheet
       thins away on the last of the way down to where a post meets it, seen
       from the eye (FS). By distance alone it did not do: a sheet is seen so
       flat that half a unit of it is a hair's breadth on the trunk. */
    var POSTS = 384, REACH = 4;
    function posts(root, tex, at) {
        var x0 = at.x, z0 = at.y, px = at.z, out = tex.image.data, off = new Float32Array(POSTS * POSTS).fill(REACH), next = off.slice(), m = new THREE.Matrix4();
        function post(x, z, r) {
            var i0 = Math.max(0, Math.floor((x - REACH - x0) / px)), i1 = Math.min(POSTS - 1, Math.ceil((x + REACH - x0) / px));
            var k0 = Math.max(0, Math.floor((z - REACH - z0) / px)), k1 = Math.min(POSTS - 1, Math.ceil((z + REACH - z0) / px));
            for (var k = k0; k <= k1; k++) for (var i = i0; i <= i1; i++) {
                var dx = x - x0 - (i + 0.5) * px, dz = z - z0 - (k + 0.5) * px, e = Math.hypot(dx, dz), o = k * POSTS + i;
                if (e >= off[o]) { next[o] = Math.min(next[o], e); continue; }
                next[o] = off[o]; off[o] = e; o *= 4;
                out[o] = Math.round(127 + dx / REACH * 127); out[o + 1] = Math.round(127 + dz / REACH * 127); out[o + 2] = Math.max(1, Math.min(255, r * 255));
            }
        }
        (R.trunkFeet || []).forEach(function (t) { post(t.x, t.z, t.r); });
        root.traverse(function (s) {
            if (s.name !== 'stakes' || !s.isInstancedMesh) return;
            for (var i = 0; i < s.count; i++) { s.getMatrixAt(i, m); post(m.elements[12], m.elements[14], 0.08); }
        });
        // How much nearer it is than the next one, or the sheet had a step in it halfway between two.
        for (var j = 0; j < off.length; j++) out[j * 4 + 3] = Math.min(255, (next[j] - off[j]) * 255);
        tex.needsUpdate = true;
    }

    var VS = [
        'attribute float aThick; attribute float aLayer; attribute vec2 aSlope;',
        'uniform float uTall, uTime;',
        'varying vec3 vAt; varying float vThick; varying float vLayer; varying float vDeep; varying vec3 vUp;',
        'void main() {',
        '  vThick = aThick; vLayer = aLayer;',
        // The upper layers stand only where it lies thick.
        '  vAt = position + vec3(0.0, 0.16 + uTall * aLayer * (0.35 + 0.65 * aThick), 0.0);',
        // Heaving a little (upwards: a trough lets the ground through in ovals), so where it meets a stone is a wandering line and not a ruled one.
        '  vAt.y += (0.03 + 0.15 * aLayer) * aThick * (2.0 + sin(position.x * 0.9 + uTime * 0.35 + aLayer * 2.4) + sin(position.z * 1.1 - uTime * 0.27 + aLayer * 4.1));',
        // Which way the sheet faces, the heave with it: see the fold in FS.
        '  float heave = (0.03 + 0.15 * aLayer) * aThick;',
        '  vUp = vec3(-aSlope.x - heave * 0.9 * cos(position.x * 0.9 + uTime * 0.35 + aLayer * 2.4), 1.0, -aSlope.y - heave * 1.1 * cos(position.z * 1.1 - uTime * 0.27 + aLayer * 4.1));',
        '  vec4 mv = modelViewMatrix * vec4(vAt, 1.0);',
        '  vDeep = -mv.z;',
        '  gl_Position = projectionMatrix * mv;',
        '}'
    ].join('\n');
    var FS = [
        'uniform sampler2D uLumps; uniform vec2 uDrift; uniform float uTime, uAmount;',
        'uniform sampler2D uPosts; uniform vec3 uPostsAt;',
        'uniform vec4 uBall; uniform vec4 uTail; uniform vec3 uTint, uGlow, uSun, uFog; uniform vec2 uFogAt;',
        'varying vec3 vAt; varying float vThick; varying float vLayer; varying float vDeep; varying vec3 vUp;',
        'void main() {',
        '  vec2 p = vAt.xz;',
        /* The way the ball came is pushed clear and fills in again: how far from
           the line between it and where it was a moment ago, and round that line
           the mist is turned, more the nearer. */
        '  vec2 ab = uTail.xy - uBall.xy;',
        '  float t = clamp(dot(p - uBall.xy, ab) / max(dot(ab, ab), 1e-4), 0.0, 1.0);',
        '  vec2 off = p - uBall.xy - ab * t;',
        '  float d = length(off) / (uBall.w * mix(1.0, 0.45, t));',
        '  float turn = exp(-d * 0.9) * (0.5 + uTail.w) * (vLayer + 0.6);',
        '  float cs = cos(turn), sn = sin(turn);',
        '  vec2 q = p + (mat2(cs, sn, -sn, cs) * off - off) * step(0.001, uBall.w);',
        '  vec2 wob = texture2D(uLumps, q * 0.021 - uDrift * 0.4 + vLayer * 0.13).rg - 0.5;',
        '  float a = texture2D(uLumps, q * 0.031 + wob * 0.16 - uDrift).r;',
        '  float b = texture2D(uLumps, q * 0.083 - wob * 0.22 - uDrift * 2.1 + vec2(0.0, uTime * 0.004) + vLayer * 0.31).g;',
        /* Seen flat, the lumps are squeezed into long white streaks across the
           fairway (Whinstone 2). So the flatter the eye meets the sheet, the
           less of them is left: a soft veil, thicker and thinner in broad drifts. */
        '  vec3 eye = normalize(vAt - cameraPosition);',
        '  float flat0 = 1.0 - smoothstep(0.05, 0.30, abs(eye.y));',
        '  float broad = texture2D(uLumps, q * 0.009 + wob * 0.05 - uDrift * 0.5).r;',
        '  float n = mix(a * 0.68 + b * 0.32, 0.5 + (broad - 0.5) * 1.5 + (a - 0.5) * 0.18, flat0 * 0.92);',
        '  float need = mix(0.60, 0.30, vThick) + vLayer * 0.14;',
        '  float m = smoothstep(need + 0.04 * flat0, need + 0.30 + 0.22 * flat0, n) * (1.0 - 0.2 * flat0) * smoothstep(0.02, 0.35, vThick) * (1.0 - 0.45 * vLayer);',
        '  m *= mix(1.0, smoothstep(0.55, 1.35, d), step(0.001, uBall.w));',
        // Not on the lens, and gone before the fog has it.
        '  m *= smoothstep(1.2, 4.5, vDeep) * (1.0 - smoothstep(uFogAt.x + 0.55 * (uFogAt.y - uFogAt.x), uFogAt.y, vDeep));',
        /* Where a sheet folds over a rise it is seen edge-on, and its edge is a
           ruled line with the next fold showing through: it thins away there. */
        '  m *= smoothstep(0.004, 0.05, -dot(eye, normalize(vUp)));',
        // Least in the lowest sheet, which lies on the turf: opened there, the bare grass was a dark hole in the mist.
        // The nearest post (posts): how far past this place the eye's line meets it, how much lower, and how far to the side.
        '  vec2 pc = floor((p - uPostsAt.xy) / uPostsAt.z) + 0.5;',
        '  vec4 pt = texture2D(uPosts, pc / ' + POSTS + '.0) * 255.0;',
        '  if (pt.b > 0.5 && m > 0.003) {',
        '    vec2 po = uPostsAt.xy + pc * uPostsAt.z + (floor(pt.rg + 0.5) - 127.0) * ' + (REACH / 127).toFixed(6) + ' - p;',
        '    float flat_ = max(length(eye.xz), 0.05); vec2 pd = eye.xz / flat_;',
        '    float ps = dot(po, pd), pr = pt.b / 255.0;',
        '    float side = 1.0 - smoothstep(pr * 0.9, pr + 0.16, abs(po.x * pd.y - po.y * pd.x));',
        '    float low = 1.0 - smoothstep(0.0, 0.34, max(ps - pr, 0.0) * abs(eye.y) / flat_);',
        '    m *= 1.0 - side * low * mix(0.6, 1.0, min(1.0, vLayer * 3.0)) * smoothstep(-0.5, 0.0, ps) * (1.0 - smoothstep(1.0, 3.0, length(po))) * smoothstep(0.0, 200.0, pt.a);',
        '  }',
        '  float into = max(dot(eye, uSun), 0.0);',
        '  vec3 col = uTint * (0.86 + 0.24 * n) + uGlow * (0.10 + 0.55 * pow(into, 5.0));',
        '  col = mix(col, uFog, smoothstep(uFogAt.x, uFogAt.y, vDeep));',
        '  gl_FragColor = vec4(col, clamp(m * uAmount, 0.0, 1.0));',
        '}'
    ].join('\n');

    // Layers for the tier in force: they are fill, which is what a slow phone lacks.
    function layersNow() {
        if (R.quality === 'low') return 0;
        var s = DW.shellCountFor();
        s = s >= 6 ? LAYERS : s >= 4 ? 3 : s >= 3 ? 2 : 1;
        return TOUCH && R.quality === 'auto' ? Math.min(2, s) : s;
    }
    DW.mistLayers = layersNow;

    DW.addGroundMist = function (group, hole, theme) {
        M = null;
        var wd = G3.weather && G3.weather.wind;
        if (wd) DW.GUST.value.set(Math.cos(wd.dir), Math.sin(wd.dir), DW.GUST.value.z, DW.GUST.value.w);
        var sky = R.weather && SKY[R.weather.id], own = theme.groundMist === undefined ? (R.weather && R.weather.id === 'mist' ? 1 : 0) : theme.groundMist;
        if (!sky || !own || !hole.open || !hole.pads || G3.realHole(hole) || G3.sizes(hole).kind !== 'long' || R.place || R.fold.on) return;
        var x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
        hole.pads.forEach(function (p) {
            x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x + p.w); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z + p.d);
        });
        var nx = Math.ceil((x1 - x0) / CELL) + 1, nz = Math.ceil((z1 - z0) / CELL) + 1, n = nx * nz;
        if (!(n > 9) || n > 40000) return;
        var y = new Float32Array(n), thick = new Float32Array(n), kinds = new Array(n), i, k, v, x, z, s, w;
        for (i = 0; i < nx; i++) for (k = 0; k < nz; k++) {
            v = i * nz + k; x = x0 + i * CELL; z = z0 + k * CELL;
            s = P.surfaceTop(hole, x, z); w = P.waterAt(hole, x, z);
            if (w && (!s || w.y > s.y)) { y[v] = w.y; kinds[v] = w.lava ? '' : 'water'; }
            else if (s) {
                y[v] = s.y; kinds[v] = s.pad.kind;
                // Over the crown of a small hump and not through it.
                for (var h = 0; h < 4; h++) {
                    var near = P.surfaceTop(hole, x + (h & 1 ? 0.6 : -0.6) * CELL, z + (h & 2 ? 0.6 : -0.6) * CELL);
                    if (near && near.y > y[v] && near.y - s.y < 0.5) y[v] = near.y;
                }
            }
            else { y[v] = NaN; kinds[v] = ''; }
        }
        // Mist lies more level than the land: the dips are filled, the rises are not cut.
        var land = y.slice(), pass, prev;
        for (pass = 0; pass < 4; pass++) {
            prev = y.slice();
            for (i = 1; i < nx - 1; i++) for (k = 1; k < nz - 1; k++) {
                v = i * nz + k;
                if (!kinds[v]) continue;
                var m4 = 0;
                [v + 1, v - 1, v + nz, v - nz].forEach(function (j) { m4 += isNaN(prev[j]) || Math.abs(prev[j] - prev[v]) > CLIFF ? prev[v] : prev[j]; });
                y[v] = Math.max(land[v], Math.min(land[v] + 0.6, prev[v] * 0.4 + m4 * 0.15));
            }
        }
        // How far a place lies below the land round it: eight looks, HOLLOW out.
        var far = Math.round(HOLLOW / CELL), tee = hole.tee || hole.start || {}, cup = hole.cup;
        for (i = 0; i < nx; i++) for (k = 0; k < nz; k++) {
            v = i * nz + k;
            if (!kinds[v]) continue;
            var sum = 0, seen = 0, a, b, u;
            for (a = -1; a <= 1; a++) for (b = -1; b <= 1; b++) {
                if (!a && !b) continue;
                u = i + a * far; w = k + b * far;
                if (u < 0 || w < 0 || u >= nx || w >= nz || isNaN(y[u * nz + w])) continue;
                sum += land[u * nz + w]; seen++;
            }
            var low = seen ? Math.max(-1, Math.min(1, (sum / seen - land[v]) / 0.7)) : 0;
            x = x0 + i * CELL; z = z0 + k * CELL;
            var t = kinds[v] === 'water' ? 0.58 : kinds[v] === 'rough' ? 0.72 + 0.4 * low : kinds[v] === 'fairway' ? 0.5 + 0.45 * low : 0;
            // Thins to nothing at the end of the ground, round the tee and by the flag.
            t *= Math.min(1, Math.min(x - x0, x1 - x, z - z0, z1 - z) / 4 + 0.05);
            if (tee.x !== undefined) t *= Math.max(0, Math.min(1, (Math.hypot(x - tee.x, z - tee.z) - 2) / 5));
            if (cup) t *= Math.max(0, Math.min(1, (Math.hypot(x - cup.x, z - cup.z) - 4) / 5));
            thick[v] = Math.max(0, Math.min(1, t));
        }
        // A ledge: the layer stops short of it rather than hanging down it as a curtain.
        var soft = thick.slice();
        for (i = 0; i < nx; i++) for (k = 0; k < nz; k++) {
            v = i * nz + k;
            [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (o) {
                var q = i + o[0], r = k + o[1], at = q * nz + r;
                if (q < 0 || r < 0 || q >= nx || r >= nz) { soft[v] = 0; return; }
                if (!kinds[at] || kinds[at] === 'green' || Math.abs(y[at] - y[v]) > CLIFF) soft[v] = 0;
                else soft[v] = Math.min(soft[v], thick[at] + 0.25);
            });
        }
        var pos = [], th = [], tilt = [], idx = [], at = new Int32Array(n).fill(-1);
        // Rise over run between two neighbours, or from the one there is.
        function slope(p, q, j) {
            if (isNaN(y[p]) || Math.abs(y[p] - y[j]) > CLIFF) p = j;
            if (isNaN(y[q]) || Math.abs(y[q] - y[j]) > CLIFF) q = j;
            return p === q ? 0 : (y[q] - y[p]) / (CELL * (p === j || q === j ? 1 : 2));
        }
        function vert(j) {
            if (at[j] < 0) {
                at[j] = th.length;
                pos.push(x0 + Math.floor(j / nz) * CELL, y[j], z0 + (j % nz) * CELL);
                th.push(soft[j]);
                var a = Math.floor(j / nz), b = j % nz;
                tilt.push(slope(a > 0 ? j - nz : j, a < nx - 1 ? j + nz : j, j), slope(b > 0 ? j - 1 : j, b < nz - 1 ? j + 1 : j, j));
            }
            return at[j];
        }
        for (i = 0; i < nx - 1; i++) for (k = 0; k < nz - 1; k++) {
            v = i * nz + k;
            var c4 = [v, v + 1, v + nz + 1, v + nz];
            if (c4.some(function (j) { return isNaN(y[j]); }) || !c4.some(function (j) { return soft[j] > 0; })) continue;
            // …nor across one, corner to corner.
            var ys = c4.map(function (j) { return y[j]; });
            if (Math.max.apply(null, ys) - Math.min.apply(null, ys) > CLIFF) continue;
            c4 = c4.map(vert);
            idx.push(c4[0], c4[1], c4[2], c4[0], c4[2], c4[3]);
        }
        if (!idx.length) return;
        var geo = new THREE.InstancedBufferGeometry(), lay = new Float32Array(LAYERS);
        for (i = 0; i < LAYERS; i++) lay[i] = i / (LAYERS - 1);
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('aThick', new THREE.Float32BufferAttribute(th, 1));
        geo.setAttribute('aSlope', new THREE.Float32BufferAttribute(tilt, 2));
        geo.setAttribute('aLayer', new THREE.InstancedBufferAttribute(lay, 1));
        geo.setIndex(idx);
        geo.instanceCount = Math.max(1, layersNow());
        geo.computeBoundingSphere();
        // Filled at the first frame (stepGroundMist): the trees are not all up yet.
        var none = new THREE.DataTexture(new Uint8Array(POSTS * POSTS * 4), POSTS, POSTS, THREE.RGBAFormat);
        none.magFilter = none.minFilter = THREE.NearestFilter;
        var mat = new THREE.ShaderMaterial({
            vertexShader: VS, fragmentShader: FS, transparent: true, depthWrite: false, side: THREE.DoubleSide,
            uniforms: {
                uLumps: { value: lumps() }, uDrift: { value: new THREE.Vector2() }, uTime: { value: 0 }, uAmount: { value: 0 }, uTall: { value: TALL },
                uPosts: { value: none }, uPostsAt: { value: new THREE.Vector3(x0, z0, Math.max(x1 - x0, z1 - z0) / POSTS) },
                uBall: { value: new THREE.Vector4() }, uTail: { value: new THREE.Vector4() },
                uTint: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() }, uSun: { value: new THREE.Vector3(0, 1, 0) },
                uFog: { value: new THREE.Color() }, uFogAt: { value: new THREE.Vector2(40, 180) }
            }
        });
        mat.addEventListener('dispose', function () { none.dispose(); });
        var mesh = new THREE.Mesh(geo, mat);
        mesh.name = 'ground-mist';
        mesh.renderOrder = 1.7;      // over the water, under the ball's trail and the aim
        mesh.castShadow = mesh.receiveShadow = false;
        group.add(mesh);
        M = { mesh: mesh, amount: Math.min(1, sky * own), clock: 0, feet: null };
    };

    function stepAir(dt, ball) {
        var t = DW.WAKE.value, g = DW.GUST.value, w = G3.weather && G3.weather.wind, k = 1 - Math.exp(-dt * 0.9);
        if (ball) {
            if (Math.hypot(t.x - ball.x, t.y - ball.z) > 60) { t.x = ball.x; t.y = ball.z; }
            t.x += (ball.x - t.x) * k; t.y += (ball.z - t.y) * k;
            t.w = Math.min(2, Math.hypot(t.x - ball.x, t.y - ball.z) * 0.5);
        }
        if (w) {
            g.z = (g.z + dt * (0.9 + 1.5 * w.speed)) % 6283.1853;
            g.w = Math.min(1, 0.25 + 0.9 * w.speed) * (R.quality === 'low' ? 0 : 1);
        }
    }

    // Off the camera and the ball, once a frame (render.js).
    DW.stepGroundMist = function (dt, ball) {
        stepAir(dt, ball);
        if (!M || !M.mesh.parent) return;
        var u = M.mesh.material.uniforms, W = G3.weather, n = layersNow();
        var amount = M.amount * 0.72 * (W ? W.atmosphere : 1);
        M.mesh.visible = n > 0 && amount > 0.01;
        if (!M.mesh.visible) return;
        M.mesh.geometry.instanceCount = n;
        if (M.feet !== R.trunkFeet) { M.feet = R.trunkFeet; posts(R.scene, u.uPosts.value, u.uPostsAt.value); }
        // Fewer layers are each a little denser.
        u.uAmount.value = Math.min(0.62, amount * (1 + 0.12 * (LAYERS - n)));
        M.clock += dt;
        u.uTime.value = M.clock;
        var wind = W && W.wind;
        if (wind) { u.uDrift.value.x += (wind.x * 0.006 + 0.002) * dt; u.uDrift.value.y += (wind.z * 0.006 + 0.001) * dt; }
        var fog = R.scene.fog;
        if (fog) { u.uFog.value.copy(fog.color); u.uFogAt.value.set(fog.near, fog.far); }
        if (R.sun) {
            u.uSun.value.copy(R.sun.position).sub(R.sun.target.position).normalize();
            u.uGlow.value.copy(R.sun.color).multiplyScalar(Math.min(1, R.sun.intensity) * 0.5);
        }
        u.uTint.value.copy(u.uFog.value).lerp(WHITE, 0.3);
        if (!ball) { u.uBall.value.w = 0; return; }
        u.uBall.value.set(ball.x, ball.z, ball.y, CLEAR);
        u.uTail.value.copy(DW.WAKE.value);
    };
    var WHITE = new THREE.Color(0xffffff);

    /* Steam off a hot spring: one upright sheet that turns to face the eye,
       with thin wisps climbing it, torn and leaning over on the wind as they
       go. Round soft puffs hung over the ground as smudges (Hakone 2). Gives
       back its step, (seconds) → nothing. */
    var STEAM_VS = [
        'uniform vec2 uSize, uLean; varying vec2 vUv; varying float vFar;',
        'void main() {',
        '  vUv = uv;',
        '  vec3 at = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;',
        '  vec2 to = normalize(cameraPosition.xz - at.xz + vec2(1e-4));',
        '  at += vec3(to.y, 0.0, -to.x) * (uv.x - 0.5) * uSize.x;',
        '  at.y += uv.y * uSize.y; at.xz += uLean * uv.y * uv.y;',
        '  vec4 mv = viewMatrix * vec4(at, 1.0); vFar = -mv.z;',
        '  gl_Position = projectionMatrix * mv;',
        '}'
    ].join('\n');
    var STEAM_FS = [
        'uniform sampler2D uLumps; uniform vec2 uSize, uFogAt; uniform float uTime, uSeed, uAmount; uniform vec3 uTint, uFog;',
        'varying vec2 vUv; varying float vFar;',
        'void main() {',
        '  vec2 p = vec2((vUv.x - 0.5) * uSize.x, vUv.y * uSize.y) * 0.16;',
        '  vec2 w = texture2D(uLumps, p * 0.55 + vec2(uSeed, uSeed - uTime * 0.022)).rg - 0.5;',
        '  float up = vUv.y;',
        '  float a = texture2D(uLumps, p * vec2(1.0, 0.62) + w * (0.34 + 0.4 * up) + vec2(uSeed, -uTime * 0.034)).r;',
        '  float b = texture2D(uLumps, p * vec2(2.3, 1.4) - w * (0.4 + 0.5 * up) + vec2(-uSeed, -uTime * 0.07)).g;',
        '  float x = abs(vUv.x - 0.5 + w.x * 0.5 * up) * 2.0;',
        '  float k = smoothstep(0.42, 0.86, a * 0.62 + b * 0.38 + 0.06 * (1.0 - up)) * (1.0 - smoothstep(0.25, 0.92, x));',
        '  k *= smoothstep(0.0, 0.34, up + w.y * 0.25 * up) * (1.0 - smoothstep(0.28, 0.95, up + w.x * 0.4));',
        // Thinner the nearer the eye: a shot is played through it.
        '  k *= mix(0.45, 1.0, smoothstep(8.0, 26.0, vFar)) * smoothstep(1.5, 5.0, vFar) * smoothstep(0.0, 0.06, up) * (1.0 - smoothstep(0.92, 1.0, up)) * smoothstep(0.0, 0.08, vUv.x) * smoothstep(0.0, 0.08, 1.0 - vUv.x);',
        '  float f = smoothstep(uFogAt.x, uFogAt.y, vFar);',
        '  gl_FragColor = vec4(mix(uTint, uFog, f), k * uAmount * (1.0 - 0.7 * f));',
        '}'
    ].join('\n');
    DW.steamVeil = function (group, x, y, z, w, h, amount) {
        var u = {
            uLumps: { value: lumps() }, uSize: { value: new THREE.Vector2(w, h) }, uLean: { value: new THREE.Vector2() },
            uTime: { value: 0 }, uSeed: { value: Math.abs(x * 0.37 + z * 0.61) % 1 }, uAmount: { value: amount },
            uTint: { value: new THREE.Color(0xf2f6f8) }, uFog: { value: new THREE.Color() }, uFogAt: { value: new THREE.Vector2(40, 180) }
        };
        var m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({
            vertexShader: STEAM_VS, fragmentShader: STEAM_FS, uniforms: u, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
        m.name = 'steam'; m.position.set(x, y, z); m.frustumCulled = false; m.renderOrder = 1.8;
        m.raycast = function () {};
        group.add(m);
        return function (t) {
            var fog = R.scene && R.scene.fog, wind = G3.weather && G3.weather.wind;
            u.uTime.value = t;
            if (wind) u.uLean.value.set(wind.x, wind.z).multiplyScalar(h * 0.5);
            if (fog) { u.uFog.value.copy(fog.color); u.uFogAt.value.set(fog.near, fog.far); u.uTint.value.copy(fog.color).lerp(WHITE, 0.55); }
        };
    };
})();
