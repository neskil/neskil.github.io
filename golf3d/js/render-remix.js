/* Things lifted out of the Portals worlds (tools/bake-remix.mjs → remix/<name>.js)
   and stood on a hole drawn by the game itself. `hole.remix` is a list of

     { k: 'elephant', at: [[x, z, size, yaw, y], …] }          standing still (`turn`: about its own axle, radians a second)
     { strew: [[x, z, rx, rz], …], n, colours, size, keep: [[x, z, r], …] }   flowers, in ovals, off the mown grass
     { road: [[x, z], …], w }                                yellow brick along a line
     { jets: [[x, z, height], …] }                           a fountain's plume at each
     { lamps: [[x, z], …], size }                            gas lamps, lit
     { board: [x, z, files, ranks, square] }                 a chessboard mown into the grass
     { k: 'chessrook', slide: 'chessrook', size, hue }       one that goes with a wall that moves (`wall.of`)
     { k: 'humpback', ring: [x, z, r], w, y, n, size, phase, bob }   swimmers going round (x, z), y up; `bob`: in and out of the sea
     { k: 'rocketred', launch: [[x, z, phase], …], size }     rockets that lift off and come up again (physics.launchAt)
     { k: 'wildebeest', path: [[x, z], …], n, size, speed, spread, sink, gait }   a herd on the move

   `size` is a multiple of the model's own; `y` is worked out from the ground
   when it is left out. `hue`, a colour for each, paints what is white in the model. Each entry is one draw. README → "Remixed worlds". */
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
        var M = G3.REMIX[k].data, p = bytes(M.p, Int16Array), c = bytes(M.c, Uint8Array), n = p.length, i;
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
        // How far along the neck a point is: the long necks sway.
        if (M.n) geo.setAttribute('aNeck', new THREE.BufferAttribute(bytes(M.n, Uint8Array), 1, true));
        geo.userData.shared = true;
        return (made[k] = geo);
    }

    // A model comes when the first hole asks for it: together they are over a megabyte.
    var asked = {};
    function fetchModel(k, then) {
        if (G3.REMIX[k].data) { then(); return; }
        if (asked[k]) { asked[k].push(then); return; }
        var waiting = asked[k] = [then], el = document.createElement('script');
        el.onload = el.onerror = function () {
            delete asked[k];
            if (G3.REMIX[k].data) waiting.forEach(function (f) { f(); });
            else el.remove();       // a dropped download may be asked for again
        };
        el.src = 'js/remix/' + k + '.js?v=' + G3.VERSION;
        document.head.appendChild(el);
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
    function set(mesh, i, x, y, z, size, yaw, pitch, roll) {
        _e.set(pitch || 0, yaw || 0, roll || 0, 'YXZ');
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
        R.remixOf = hole;
        hole.remix.forEach(function (E, k) {
            if (E.strew) { strew(group, hole, E, groundAt); return; }
            if (E.board) { board(group, hole, E.board, groundAt); return; }
            if (E.jets) { jets(group, E.jets, groundAt); return; }
            if (E.lamps) { lamps(group, E, groundAt); return; }
            if (E.road) { brick(group, E, groundAt); return; }
            // (Gone on to another hole before it came: that hole is not to have it.)
            fetchModel(E.k, function () { if (R.remixOf === hole) stand(group, hole, E, k, groundAt); });
        });
    };

    // `hue` goes on the white of a model and leaves its gold and its black alone.
    function sided(m) {
        m.onBeforeCompile = function (s) {
            s.vertexShader = s.vertexShader.replace('#include <color_vertex>',
                'vColor = color; if (color.r < color.b + .06 && color.r > .4) vColor *= instanceColor;');
        };
        m.customProgramCacheKey = function () { return 'remix-sided'; };
        return m;
    }

    // A neck that swings slowly, each animal in its own time.
    function swaying(m) {
        var time = { value: 0 };
        m.onBeforeCompile = function (s) {
            s.uniforms.uSway = time;
            s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aNeck; uniform float uSway;')
                .replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat sw = uSway + instanceMatrix[3].x * 1.7 + instanceMatrix[3].z;\n' +
                    'transformed.x += aNeck * aNeck * .55 * sin(sw * .45); transformed.y += aNeck * aNeck * .22 * sin(sw * .31);');
        };
        m.customProgramCacheKey = function () { return 'remix-sway'; };
        R.jets.push(time);
        return m;
    }

    /* Swimmers on a ring. The body is bent round the circle, and a wave runs down
       it to the flukes. The turn is the solver's own (physics.wallBox's orbit),
       so a whale is solid where it is drawn: portals.js → podWalls. */
    function pod(group, E) {
        var geo = model(E.k), m = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), time = { value: 0 }, L = G3.REMIX[E.k].s * 2, side = E.w < 0 ? 1 : -1, i;
        var turn = { value: 0 }, mesh = new THREE.InstancedMesh(geo, m, E.n);
        m.onBeforeCompile = function (s) {
            s.uniforms.uSwim = time; s.uniforms.uTurn = turn;
            s.uniforms.uPod = { value: new THREE.Vector4(E.ring[2] / E.size, side, L, (E.bob || 0) / E.size) };
            s.vertexShader = s.vertexShader.replace('#include <common>', [
                '#include <common>', 'uniform float uSwim, uTurn; uniform vec4 uPod;',
                'vec4 swim(vec3 p) {',      // where a point is, and the angle round the ring
                '  float me = atan(instanceMatrix[2].x, instanceMatrix[2].z), f = p.z / uPod.z, w = clamp(.24 - f, 0., 1.2), out1 = max(0., abs(p.x) / uPod.z - .1);',
                '  p.y += uPod.z * (.075 * w * w * sin(f * 3.6 + uSwim + me * 3.) + .55 * out1 * (.25 + sin(uSwim * .5 + me * 2.)) * step(0., f));',
                '  float a = p.z / uPod.x, r = uPod.x + uPod.y * p.x;',
                '  if (uPod.w > 0.) p.y += uPod.w * sin((me + uTurn - uPod.y * a) * 3.);',
                '  return vec4(uPod.y * r * cos(a), p.y, r * sin(a), a * uPod.y);',
                '}'].join('\n'))
                .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvec4 sw = swim(position);\n{ float c = cos(sw.w), n = sin(sw.w); objectNormal = vec3(objectNormal.x * c - objectNormal.z * n, objectNormal.y, objectNormal.z * c + objectNormal.x * n); }')
                .replace('#include <begin_vertex>', 'vec3 transformed = swim(position).xyz;');
            // Lit from the sea as well, or a white belly is the green of the ground light.
            s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += diffuseColor.rgb * vec3(.34, .24, .32);');
        };
        m.customProgramCacheKey = function () { return 'remix-pod'; };
        for (i = 0; i < E.n; i++) set(mesh, i, 0, 0, 0, E.size, (E.phase || 0) + i / E.n * 2 * Math.PI);
        mesh.position.set(E.ring[0], E.y, E.ring[1]);
        mesh.frustumCulled = false; mesh.castShadow = false;
        group.add(mesh);
        R.jets.push(time);
        time.rate = E.beat || 1.6;
        R.movers.push({ mesh: mesh, pod: function (t) { mesh.rotation.y = turn.value = (t * E.w) % (2 * Math.PI); } });
    }

    /* Rockets, with their fire and their smoke. Every puff knows when it is let
       go: those on the ground at the lift-off, those of the trail as the tail
       goes by. All of it hangs on the solver's clock. */
    var PUFFS = 84;
    function launch(group, E, groundAt) {
        var L = P.LAUNCH, n = E.launch.length, seed = 17, clock = { value: 0 }, i, j;
        function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
        var ship = new THREE.InstancedMesh(model(E.k), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), n);
        ship.castShadow = true;
        // The flame: white at the bell, then yellow, then red, to a point.
        var fg = new THREE.CylinderGeometry(0.42, 0.02, 1, 12, 8, true), p = fg.attributes.position, c = [], v, w;
        fg.translate(0, -0.5, 0);
        for (i = 0; i < p.count; i++) {
            v = -p.getY(i); w = 1 + 1.5 * v * (1 - v);
            p.setX(i, p.getX(i) * w); p.setZ(i, p.getZ(i) * w);
            c.push(1, Math.max(0.12, 0.95 - v * 0.95), Math.max(0.02, 0.8 - v * 2.4));
        }
        fg.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
        var fire = new THREE.InstancedMesh(fg, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false }), n);
        var pg = new THREE.IcosahedronGeometry(1, 1), a = new Float32Array(n * PUFFS * 4), b = new Float32Array(n * PUFFS * 2);
        var pm = new THREE.MeshLambertMaterial({ color: 0xfff4e6, emissive: 0x6a5a52 }), smoke = new THREE.InstancedMesh(pg, pm, n * PUFFS);
        E.launch.forEach(function (q, k) {
            for (j = 0; j < PUFFS; j++) {
                var o = k * PUFFS + j, t = rnd() * 6.2832, low = j < 40, h = low ? 0 : (j - 40) * 0.72;
                // [bearing, how far it is blown, let go at, its size], [how high it starts, phase]
                a.set([t, low ? 0.9 + rnd() * 2.3 : 0.3, L.go - 0.9 + (low ? rnd() * 2.6 : 0.9 + Math.pow(h / 0.9, 1 / 2.6)), low ? 0.5 + rnd() * 0.6 : 0.6 + rnd() * 0.45], o * 4);
                b.set([h, q[2]], o * 2);
                set(smoke, o, q[0], groundAt(q[0], q[1]) + 0.2, q[1], 1, 0);
            }
        });
        // Lumpy, or it is a string of beads.
        var pn = pg.attributes.normal;
        for (i = 0, p = pg.attributes.position; i < p.count; i++) {
            pn.setXYZ(i, p.getX(i) + 0.35 * Math.sin(p.getY(i) * 5), p.getY(i) + 0.35 * Math.sin(p.getZ(i) * 5 + 1), p.getZ(i) + 0.35 * Math.sin(p.getX(i) * 5 + 2));
            v = 1 + 0.16 * Math.sin(p.getX(i) * 5 + 1) * Math.sin(p.getY(i) * 4.3) + 0.12 * Math.sin(p.getZ(i) * 6.1 + p.getX(i) * 2);
            p.setXYZ(i, p.getX(i) * v, p.getY(i) * v, p.getZ(i) * v);
        }
        pg.setAttribute('aPuff', new THREE.InstancedBufferAttribute(a, 4));
        pg.setAttribute('aFrom', new THREE.InstancedBufferAttribute(b, 2));
        pm.onBeforeCompile = function (s) {
            s.uniforms.uClock = clock;
            s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aPuff; attribute vec2 aFrom; uniform float uClock;')
                .replace('#include <begin_vertex>', ['#include <begin_vertex>',
                    'float age = mod(uClock + aFrom.y, ' + L.T.toFixed(1) + ') - aPuff.z, k = clamp(age / 6., 0., 1.), out1 = 1. - exp(-age * 1.5);',
                    'transformed *= age < 0. || k >= 1. ? 0. : aPuff.w * (.35 + 1.1 * out1) * (1. - k * k);',
                    'transformed += vec3(cos(aPuff.x) * aPuff.y * out1, aFrom.x + aPuff.w * .5 + age * .22, sin(aPuff.x) * aPuff.y * out1);',
                    // None of it round the eye, or the picture is white. (Three gives a Lambert no cameraPosition.)
                    'vec3 mid = instanceMatrix[3].xyz + vec3(cos(aPuff.x) * aPuff.y * out1, aFrom.x + age * .22, sin(aPuff.x) * aPuff.y * out1);',
                    'transformed = mix(mid - instanceMatrix[3].xyz, transformed, smoothstep(5., 11., length((modelViewMatrix * vec4(mid, 1.)).xyz)));'].join('\n'));
        };
        pm.customProgramCacheKey = function () { return 'remix-smoke'; };
        [ship, fire, smoke].forEach(function (m) { m.frustumCulled = false; group.add(m); });
        R.movers.push({ mesh: ship, pod: function (t) {
            clock.value = t % L.T;
            E.launch.forEach(function (q, k) {
                var y = groundAt(q[0], q[1]) + P.launchAt(q[2], t), u = (t + q[2]) % L.T - L.go, lit = Math.max(0, Math.min(1, (u + 0.9) / 0.9)) * (u < L.away ? 1 : 0);
                set(ship, k, q[0], y, q[1], E.size, q[3] || 0);
                _m.makeScale(E.size / 0.13, lit * E.size / 0.13 * (u < 0 ? 0.5 : 1 + Math.min(4, u * 2.2)) * (0.92 + 0.08 * Math.sin(t * 47)), E.size / 0.13);
                _m.setPosition(q[0], y + 3.6 * E.size, q[1]);
                fire.setMatrixAt(k, _m);
            });
            ship.instanceMatrix.needsUpdate = fire.instanceMatrix.needsUpdate = true;
        } });
    }

    function stand(group, hole, E, k, groundAt) {
            if (E.ring) { pod(group, E); return; }
            if (E.launch) { launch(group, E, groundAt); return; }
            var geo = model(E.k), mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), mesh, i;
            if (E.hue) sided(mat);
            else if (geo.attributes.aNeck) swaying(mat);
            if (E.slide) {
                mesh = new THREE.InstancedMesh(geo, mat, 1);
                set(mesh, 0, 0, 0, 0, E.size, Math.PI);
                mesh.frustumCulled = false;
                hole.walls.some(function (w) {
                    if (w.of !== E.slide || !w.move) return false;
                    R.movers.push({ mesh: mesh, wall: w, h: 2 * (groundAt(w.x + w.w / 2, w.z + w.d / 2) - w.base) });
                    return true;
                });
            } else if (E.at) {
                mesh = new THREE.InstancedMesh(geo, mat, E.at.length);
                E.at.forEach(function (a, j) { set(mesh, j, a[0], a[4] === undefined ? groundAt(a[0], a[1]) : a[4], a[1], a[2], a[3]); });
                // `turn` radians a second about its own axle: a mill's wheel.
                if (E.turn) R.jets.push({ value: 0, wheel: function (t) { var a = E.at[0]; set(mesh, 0, a[0], a[4], a[1], a[2], a[3], 0, t * E.turn); mesh.instanceMatrix.needsUpdate = true; } });
                // The tree or beast is where its instances are, not where its model is.
                mesh.frustumCulled = false;
            } else {
                var time = { value: 0 }, H = { E: E, time: time, len: [0], y: [], list: [], d: 0 }, seed = 77 + k;
                var rnd = function () { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
                // The path in steps of about a unit, each with the height of the ground there.
                var pts = along(E.path, 1), j;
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
            if (E.hue) E.hue.forEach(function (h, j) { mesh.setColorAt(j, new THREE.Color(h).convertSRGBToLinear()); });
            mesh.castShadow = true; mesh.receiveShadow = true;
            group.add(mesh);
    }

    // A fountain: drops thrown up and out, each on its own arc, over and over.
    var DROPS = 520;
    function jets(group, list, groundAt) {
        var seed = 31, n = list.length * DROPS, a = new Float32Array(n * 4), geo = new THREE.OctahedronGeometry(0.017, 0), time = { value: 0 };
        function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
        var mat = new THREE.MeshLambertMaterial({ color: 0xf4fbff, emissive: 0x8fa4b4, transparent: true, opacity: 0.7 }), mesh = new THREE.InstancedMesh(geo, mat, n);
        list.forEach(function (q, j) {
            for (var i = 0; i < DROPS; i++) {
                var w = rnd() * 6.2832, ring = i % 3 ? 1 : 0.35;
                a.set([Math.cos(w) * ring * (0.5 + rnd() * 0.3), Math.sin(w) * ring * (0.5 + rnd() * 0.3), q[2] * (ring < 1 ? 1 : 0.55) * (0.85 + rnd() * 0.15), rnd()], (j * DROPS + i) * 4);
                set(mesh, j * DROPS + i, q[0], groundAt(q[0], q[1]) + 0.05, q[1], 1, 0);
            }
        });
        geo.setAttribute('aJet', new THREE.InstancedBufferAttribute(a, 4));
        mat.onBeforeCompile = function (o) {
            o.uniforms.uJet = time;
            // Up and back in 2·sqrt(2h/g); the drop is long while it is quick.
            o.vertexShader = o.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aJet; uniform float uJet;')
                .replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat life = 0.9 * sqrt(aJet.z), f = fract(uJet / life + aJet.w), k = f * 2. - 1.;\n' +
                    'transformed.y *= 1. + 3. * abs(k); transformed *= 0.7 + 0.9 * f; transformed += vec3(aJet.x * f * 1.7, aJet.z * (1. - k * k), aJet.y * f * 1.7);');
        };
        mat.customProgramCacheKey = function () { return 'remix-jet'; };
        mesh.frustumCulled = false;
        group.add(mesh);
        R.jets.push(time);
    }

    // Gas lamps: an iron post, and a globe that is its own light.
    function lamps(group, E, groundAt) {
        var post = new THREE.CylinderGeometry(0.03, 0.06, 1.3, 6), globe = new THREE.SphereGeometry(0.12, 10, 8);
        post.translate(0, 0.65, 0); globe.translate(0, 1.4, 0);
        [[post, new THREE.MeshLambertMaterial({ color: 0x2c332c })], [globe, new THREE.MeshBasicMaterial({ color: 0xffe2a4 })]].forEach(function (g, k) {
            var mesh = new THREE.InstancedMesh(g[0], g[1], E.lamps.length);
            E.lamps.forEach(function (q, j) { set(mesh, j, q[0], groundAt(q[0], q[1]) - 0.03, q[1], E.size, 0); });
            mesh.frustumCulled = false; mesh.castShadow = !k;
            group.add(mesh);
        });
    }

    // The dark squares, laid over the grass and thin enough to see it through. Not on a green, sand or water.
    function board(group, hole, B, groundAt) {
        var m = 8, nx = B[2] * m, nz = B[3] * m, f = B[4] / m, p = [], c = [], ix = [], i, j, x, z, s;
        for (j = 0; j <= nz; j++) for (i = 0; i <= nx; i++) {
            x = B[0] + i * f; z = B[1] + j * f; s = P.surfaceTop(hole, x, z);
            p.push(x, groundAt(x, z) + 0.07, z);
            c.push(s && s.pad && (s.pad.kind === 'rough' || s.pad.kind === 'fairway') && !P.waterAt(hole, x, z) ? 1 : 0);
        }
        for (j = 0; j < nz; j++) for (i = 0; i < nx; i++) {
            if ((Math.floor(i / m) + Math.floor(j / m)) % 2) continue;
            var a = j * (nx + 1) + i, b = a + nx + 1;
            if (c[a] + c[a + 1] + c[b] + c[b + 1] > 0) ix.push(a, b, a + 1, a + 1, b, b + 1);
        }
        var geo = new THREE.BufferGeometry(), mat = new THREE.MeshLambertMaterial({ color: 0x0a3014, transparent: true, opacity: 0.55, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -60 });
        geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
        geo.setAttribute('aOn', new THREE.Float32BufferAttribute(c, 1));
        geo.setIndex(ix); geo.computeVertexNormals();
        mat.onBeforeCompile = function (o) {
            o.vertexShader = o.vertexShader.replace('#include <common>', '#include <common>\nattribute float aOn; varying float vOn;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvOn = aOn;');
            o.fragmentShader = o.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vOn;').replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.a *= vOn;');
        };
        mat.customProgramCacheKey = function () { return 'remix-board'; };
        var mesh = new THREE.Mesh(geo, mat);
        mesh.receiveShadow = true;
        group.add(mesh);
    }

    /* Flowers in clumps of three: a cup of five petals on a stem, dark in the middle. Not on a green, a fairway, sand or water. */
    function bloom() {
        if (made.bloom) return made.bloom;
        var p = [], c = [], put = function (x, y, z, r, g, b) { p.push(x, y, z); c.push(r, g, b); };
        [[0, 0, 1, 0.1], [0.34, 0.2, 0.78, 0.9], [-0.2, 0.36, 0.86, 2.1]].forEach(function (F) {
            var x = F[0], z = F[1], h = F[2], i;
            for (i = 0; i < 2; i++) {
                var a = F[3] + i * 1.57, dx = Math.cos(a) * 0.03, dz = Math.sin(a) * 0.03;
                put(x - dx, 0, z - dz, 0.05, 0.16, 0.03); put(x + dx, 0, z + dz, 0.05, 0.16, 0.03); put(x, h, z, 0.1, 0.3, 0.06);
            }
            // Five round petals, each two faces, cupped.
            for (i = 0; i < 5; i++) {
                var m = F[3] + i * 1.2566, at = function (w, r, y, t) { put(x + Math.cos(m + w) * r, h + y, z + Math.sin(m + w) * r, -1, t, 0); };
                at(0, 0.02, -0.05, 0.16); at(-0.62, 0.21, 0.05, 0.8); at(0.62, 0.21, 0.05, 0.92);
                at(-0.62, 0.21, 0.05, 0.8); at(0, 0.33, 0.1, 1.05); at(0.62, 0.21, 0.05, 0.92);
            }
        });
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
        g.setAttribute('aTone', new THREE.Float32BufferAttribute(c, 3));
        // Lit as the ground is, or half of a field of them is black.
        g.setAttribute('normal', new THREE.Float32BufferAttribute(p.map(function (v, i) { return i % 3 === 1 ? 1 : 0; }), 3));
        g.userData.shared = true;
        return (made.bloom = g);
    }
    function strew(group, hole, E, groundAt) {
        var seed = E.seed || 4711, spots = [], tries = 0, area = 0;
        function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
        E.strew.forEach(function (q) { area += q[2] * q[3]; });
        while (spots.length < E.n && tries++ < E.n * 6) {
            var pick = rnd() * area, i = 0;
            while (pick > E.strew[i][2] * E.strew[i][3] && i + 1 < E.strew.length) { pick -= E.strew[i][2] * E.strew[i][3]; i++; }
            // Thinner towards the edge of the oval.
            var q = E.strew[i], a = rnd() * 6.2832, r = Math.pow(rnd(), 0.62), x = q[0] + Math.cos(a) * q[2] * r, z = q[1] + Math.sin(a) * q[3] * r;
            var s = P.surfaceTop(hole, x, z);
            if (!s || !s.pad || s.pad.kind !== 'rough' || P.waterAt(hole, x, z)) continue;
            if ((E.keep || []).some(function (k) { return Math.hypot(x - k[0], z - k[1]) < k[2]; })) continue;
            spots.push([x, s.y, z]);
        }
        var m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
        m.onBeforeCompile = function (o) {
            o.vertexShader = o.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aTone; attribute vec3 aHue; varying vec3 vHue;')
                .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHue = aTone.x < 0. ? aHue * aTone.y : aTone;');
            o.fragmentShader = o.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vHue;')
                .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = vHue;');
        };
        m.customProgramCacheKey = function () { return 'remix-bloom'; };
        var geo = bloom().clone(), hue = new Float32Array(spots.length * 3), mesh = new THREE.InstancedMesh(geo, m, spots.length), c = new THREE.Color();
        spots.forEach(function (p, i) {
            c.set(E.colours[Math.floor(rnd() * E.colours.length)]).convertSRGBToLinear().multiplyScalar(0.85 + rnd() * 0.3);
            hue[i * 3] = c.r; hue[i * 3 + 1] = c.g; hue[i * 3 + 2] = c.b;
            set(mesh, i, p[0], p[1] - 0.02, p[2], E.size * (0.75 + rnd() * 0.5), rnd() * 6.28);
        });
        geo.setAttribute('aHue', new THREE.InstancedBufferAttribute(hue, 3));
        mesh.frustumCulled = false; mesh.receiveShadow = true;
        group.add(mesh);
    }

    // The road: a strip on the ground, its bricks in a picture that is drawn once.
    function brickMap() {
        if (made.brick) return made.brick;
        var cv = document.createElement('canvas'), g, i, j, seed = 99;
        cv.width = cv.height = 256; g = cv.getContext('2d');
        g.fillStyle = '#8f6f22'; g.fillRect(0, 0, 256, 256);
        for (j = 0; j < 8; j++) for (i = -1; i < 4; i++) {
            seed = (seed * 16807) % 2147483647;
            var t = seed / 2147483647, x = i * 64 + (j % 2) * 32;
            g.fillStyle = 'hsl(' + (43 + t * 7) + ',' + (58 + t * 12) + '%,' + (52 + ((seed >> 7) % 100) / 100 * 12) + '%)';
            [x, i < 0 ? x + 256 : x].forEach(function (u) { g.fillRect(u + 2, j * 32 + 2, 60, 28); });
        }
        made.brick = new THREE.CanvasTexture(cv);
        made.brick.wrapS = made.brick.wrapT = THREE.RepeatWrapping;
        made.brick.encoding = THREE.sRGBEncoding;
        made.brick.anisotropy = 8;
        return made.brick;
    }
    function brick(group, E, groundAt) {
        var pts = along(E.road, 2), p = [], uv = [], ix = [], n = 6, d = 0, i, k;
        // Where the ground is hollow its mesh runs over the hollow in a straight line, and came up through the brick.
        function bed(x, z) {
            var y = groundAt(x, z), top = y;
            [0.4, 0.8].forEach(function (r) {
                top = Math.max(top, (groundAt(x - r, z) + groundAt(x + r, z)) / 2, (groundAt(x, z - r) + groundAt(x, z + r)) / 2);
            });
            return Math.min(top, y + 0.18);
        }
        for (i = 0; i < pts.length; i++) {
            var a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
            if (i) d += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
            for (k = 0; k <= n; k++) {
                var o = (k / n - 0.5) * E.w, x = pts[i][0] + (b[1] - a[1]) / L * o, z = pts[i][1] - (b[0] - a[0]) / L * o;
                p.push(x, bed(x, z) + (k === 0 || k === n ? 0.05 : 0.09), z);
                uv.push(k / n * E.w / 0.9, d / 0.9);
                if (i && k) { var q = i * (n + 1) + k; ix.push(q, q - 1, q - n - 2, q, q - n - 2, q - n - 1); }
            }
        }
        // No grass comes up through it.
        R.brickAt = function (x, z) {
            for (var j = 0; j < pts.length; j++) if (Math.abs(pts[j][1] - z) < E.w / 2 && Math.hypot(pts[j][0] - x, pts[j][1] - z) < E.w / 2 - 0.02) return true;
            return false;
        };
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        geo.setIndex(ix); geo.computeVertexNormals();
        var mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: brickMap(), side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -40 }));
        mesh.receiveShadow = true;
        group.add(mesh);
    }

    // A smooth line through the points, in steps of about 1/fine of a unit.
    function along(P0, fine) {
        var pts = [], j, t;
        for (j = 0; j + 1 < P0.length; j++) {
            var L = Math.hypot(P0[j + 1][0] - P0[j][0], P0[j + 1][1] - P0[j][1]), m = Math.max(1, Math.round(L * fine));
            for (t = 0; t < m; t++) {
                var u = t / m, a = P0[Math.max(0, j - 1)], b = P0[j], c = P0[j + 1], d = P0[Math.min(P0.length - 1, j + 2)];
                pts.push([0, 1].map(function (q) {
                    return 0.5 * (2 * b[q] + (c[q] - a[q]) * u + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * u * u + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * u * u * u);
                }));
            }
        }
        pts.push(P0[P0.length - 1].slice(0, 2));
        return pts;
    }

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
    DW.stepRemix = function (dt) {
        (R.jets || []).forEach(function (t) { t.value = (t.value + dt * (t.rate || 1)) % 3600; if (t.wheel) t.wheel(t.value); });
        for (var i = 0; i < (R.herds || []).length; i++) step(R.herds[i], dt);
    };
}());
