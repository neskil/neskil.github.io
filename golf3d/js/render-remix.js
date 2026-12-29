/* Things lifted out of the Portals worlds (tools/bake-remix.mjs → remix-data.js)
   and stood on a hole drawn by the game itself. `hole.remix` is a list of

     { k: 'elephant', at: [[x, z, size, yaw, y], …] }          standing still
     { k: 'wildebeest', path: [[x, z], …], n, size, speed, spread, sink, gait }   a herd on the move

   `size` is a multiple of the model's own; `y` is worked out from the ground
   when it is left out. Each entry is one draw. README → "Remixed worlds". */
(function () {
    'use strict';
    var G3 = window.G3, P = G3.physics, DW = G3.draw, R = DW.R, made = {};

    function bytes(s, T) {
        var b = atob(s), u = new Uint8Array(b.length), i;
        for (i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
        return new T(u.buffer);
    }
    function model(k) {
        if (made[k]) return made[k];
        var M = G3.REMIX[k], p = bytes(M.p, Int16Array), c = bytes(M.c, Uint8Array), n = p.length, i;
        var pos = new Float32Array(n), col = new Float32Array(n);
        for (i = 0; i < n; i++) { pos[i] = p[i] / 32767 * M.s; col[i] = Math.pow(c[i] / 255, 2); }
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
        geo.setIndex(new THREE.BufferAttribute(bytes(M.i, Uint16Array), 1));
        geo.computeVertexNormals();
        if (M.l) {
            var l = bytes(M.l, Int16Array), leg = new Float32Array(l.length);
            for (i = 0; i < l.length; i++) leg[i] = i % 4 ? l[i] / 1000 : l[i];
            geo.setAttribute('aLeg', new THREE.BufferAttribute(leg, 4));
        }
        geo.userData.shared = true;
        return (made[k] = geo);
    }

    /* A gallop: each leg swings about its hip and folds at the knee on the way
       forward, the hind pair half a stride behind; the body rocks with it. */
    function running(m, time) {
        m.onBeforeCompile = function (s) {
            s.uniforms.uRun = time;
            s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aLeg; attribute float aPhase; uniform float uRun;')
                .replace('#include <begin_vertex>', [
                    '#include <begin_vertex>',
                    'float ph = uRun + aPhase;',
                    'if (aLeg.x != 0.) {',
                    '  float a = ph + aLeg.x * .35 + (aLeg.w > 0. ? 0. : 2.6), sw = .62 * sin(a), bend = -1.25 * max(0., cos(a)) * smoothstep(.45, .6, aLeg.y);',
                    '  if (aLeg.w < 0.) bend *= -.7;',
                    '  float kn = aLeg.z * .5; vec2 q = vec2(transformed.y - kn, transformed.z - aLeg.w);',
                    '  if (aLeg.y > .45) { float c = cos(bend), n = sin(bend); q = vec2(q.x * c - q.y * n, q.y * c + q.x * n); }',
                    '  q.x += kn - aLeg.z; float c2 = cos(sw), n2 = sin(sw);',
                    '  q = vec2(q.x * c2 + q.y * n2, q.y * c2 - q.x * n2);',
                    '  transformed.y = q.x + aLeg.z; transformed.z = q.y + aLeg.w;',
                    '}',
                    'float rock = .09 * sin(ph + .6); transformed.y += .07 * sin(ph * 1. + 1.) + rock * transformed.z;'
                ].join('\n'));
        };
        m.customProgramCacheKey = function () { return 'remix-run'; };
        return m;
    }

    var _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
    function set(mesh, i, x, y, z, size, yaw, pitch) {
        _e.set(pitch || 0, yaw || 0, 0, 'YXZ');
        _m.compose(_p.set(x, y, z), _q.setFromEuler(_e), _s.set(size, size, size));
        mesh.setMatrixAt(i, _m);
    }

    DW.addRemix = function (group, hole) {
        if (!hole.remix || !G3.REMIX) return;
        // The ground there, or `sink` under the water where a river is deeper than that.
        function groundAt(x, z, sink) {
            var s = P.surfaceTop(hole, x, z), w = P.waterAt(hole, x, z), y = s ? s.y : 0;
            return w && w.y - (sink || 0) > y ? w.y - (sink || 0) : y;
        }
        hole.remix.forEach(function (E, k) {
            var geo = model(E.k), mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), mesh, i;
            if (E.at) {
                mesh = new THREE.InstancedMesh(geo, mat, E.at.length);
                E.at.forEach(function (a, j) { set(mesh, j, a[0], a[4] === undefined ? groundAt(a[0], a[1]) : a[4], a[1], a[2], a[3]); });
                // The tree or beast is where its instances are, not where its model is.
                mesh.frustumCulled = false;
            } else {
                var time = { value: 0 }, H = { E: E, time: time, len: [0], y: [], list: [], d: 0 }, seed = 77 + k;
                var rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
                var pts = [], P0 = E.path, j, t;
                // The path in steps of about a unit, each with the height of the ground there.
                for (j = 0; j + 1 < P0.length; j++) {
                    var L = Math.hypot(P0[j + 1][0] - P0[j][0], P0[j + 1][1] - P0[j][1]), m = Math.max(1, Math.round(L));
                    for (t = 0; t < m; t++) {
                        var u = t / m, a = P0[Math.max(0, j - 1)], b = P0[j], c = P0[j + 1], d = P0[Math.min(P0.length - 1, j + 2)];
                        pts.push([0, 1].map(function (q) {
                            return 0.5 * (2 * b[q] + (c[q] - a[q]) * u + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * u * u + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * u * u * u);
                        }));
                    }
                }
                pts.push(P0[P0.length - 1].slice(0, 2));
                for (j = 0; j < pts.length; j++) {
                    if (j) H.len[j] = H.len[j - 1] + Math.hypot(pts[j][0] - pts[j - 1][0], pts[j][1] - pts[j - 1][1]);
                    H.y[j] = groundAt(pts[j][0], pts[j][1], E.sink);
                }
                H.pts = pts; H.total = H.len[pts.length - 1];
                geo = geo.clone();
                var ph = new Float32Array(E.n);
                for (i = 0; i < E.n; i++) {
                    ph[i] = rnd() * 6.283;
                    H.list.push({ at: (i + rnd() * 0.8) / E.n * H.total, off: (rnd() + rnd() - 1) * E.spread, size: E.size * (rnd() < 0.18 ? 0.68 : 0.9 + rnd() * 0.2), k: 0 });
                }
                geo.setAttribute('aPhase', new THREE.InstancedBufferAttribute(ph, 1));
                mesh = new THREE.InstancedMesh(geo, running(mat, time), E.n);
                mesh.frustumCulled = false;
                H.mesh = mesh;
                R.herds.push(H);
                step(H, 0);
            }
            mesh.castShadow = true; mesh.receiveShadow = true;
            group.add(mesh);
        });
    };

    function step(H, dt) {
        H.d = (H.d + dt * H.E.speed) % H.total;
        H.time.value = (H.time.value + dt * 8.5 * (H.E.gait || 1)) % 6283.185;
        for (var i = 0; i < H.list.length; i++) {
            var A = H.list[i], d = (A.at + H.d) % H.total, j = A.k;
            if (H.len[j] > d) j = 0;
            while (H.len[j + 1] < d) j++;
            A.k = j;
            var a = H.pts[j], b = H.pts[j + 1], w = H.len[j + 1] - H.len[j], u = (d - H.len[j]) / w, dx = (b[0] - a[0]) / w, dz = (b[1] - a[1]) / w;
            // Grown in at one end and away at the other, both out of sight.
            var k = Math.min(1, d / 2, (H.total - d) / 2);
            set(H.mesh, i, a[0] + (b[0] - a[0]) * u - dz * A.off, H.y[j] + (H.y[j + 1] - H.y[j]) * u, a[1] + (b[1] - a[1]) * u + dx * A.off,
                A.size * Math.max(0.01, k), Math.atan2(dx, dz), -Math.atan2(H.y[j + 1] - H.y[j], w) * 0.8);
        }
        H.mesh.instanceMatrix.needsUpdate = true;
    }
    DW.stepRemix = function (dt) { for (var i = 0; i < (R.herds || []).length; i++) step(R.herds[i], dt); };
}());
