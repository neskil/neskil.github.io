/* The big wave at Round the Point (courses.js → `hole.breaker`, the ride is
   physics.rideBreaker): one sheet of water across the bay, bent every frame
   into a wave that throws its lip forward over the ball, and one cloud of
   puffs for the spray off the lip and the white water where it breaks. All of
   it is read off the world's clock, the one that carries the ball. */
(function () {
    'use strict';
    var G3 = window.G3, DW = G3.draw, R = DW.R, P = G3.physics;

    var NX = 46, SPRAY = 130, BURST = 170;
    /* The section of it, [along z from the crest, height], heights as a part
       of the crest's. The first is the swell, the second the same water when
       the lip has gone over: up the back, out along the lip, in under it and
       down the hollow face. */
    var SWELL = [[-10, 0], [-7.5, 0.02], [-5.4, 0.1], [-3.8, 0.27], [-2.6, 0.5], [-1.6, 0.74], [-0.8, 0.91], [-0.2, 0.99], [0.15, 1], [0.4, 0.97], [0.6, 0.91], [0.8, 0.82], [0.98, 0.72], [1.15, 0.61], [1.32, 0.49], [1.5, 0.37], [1.72, 0.26], [2.0, 0.16], [2.4, 0.08], [2.9, 0.03], [3.6, 0]];
    var CURL = [[-10, 0], [-7.5, 0.02], [-5.4, 0.1], [-3.8, 0.27], [-2.6, 0.5], [-1.6, 0.75], [-0.7, 0.93], [0.1, 1.02], [0.8, 1.02], [1.4, 0.93], [1.85, 0.78], [2.05, 0.62], [1.75, 0.74], [1.25, 0.83], [0.7, 0.8], [0.32, 0.66], [0.2, 0.47], [0.36, 0.27], [0.85, 0.11], [1.8, 0.03], [3.2, 0]];
    var NZ = SWELL.length - 1, LIP = 11;

    function rnd(k) { var s = Math.sin(k * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); }
    function smooth(u) { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); }
    function puffMap() {
        var c = document.createElement('canvas'), x = c.getContext('2d'), i;
        c.width = c.height = 64;
        for (i = 0; i < 18; i++) {
            var a = rnd(i) * 6.28, q = rnd(i + 40) * 14, X = 32 + Math.cos(a) * q, Y = 32 + Math.sin(a) * q, r = 6 + rnd(i + 80) * 9;
            var gr = x.createRadialGradient(X, Y, 0, X, Y, r);
            gr.addColorStop(0, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
            x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
        }
        return new THREE.CanvasTexture(c);
    }
    // `aSec` is [place along the section 0 to 1, foam 0 to 1, how much of it is there].
    function water(clock) {
        var m = new THREE.MeshPhongMaterial({ color: 0xffffff, specular: 0x8fb8bc, shininess: 60, side: THREE.DoubleSide, transparent: true });
        m.onBeforeCompile = function (sh) {
            sh.uniforms.uRoll = clock;
            sh.vertexShader = 'attribute vec3 aSec;\nvarying vec3 vSec;\nvarying vec3 vSea;\n' + sh.vertexShader.replace('#include <begin_vertex>',
                '#include <begin_vertex>\nvSec = aSec; vSea = position;');
            sh.fragmentShader = [
                'varying vec3 vSec;', 'varying vec3 vSea;', 'uniform vec2 uRoll;',
                'float rH(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }',
                'float rN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
                '    return mix(mix(rH(i), rH(i + vec2(1.0, 0.0)), f.x), mix(rH(i + vec2(0.0, 1.0)), rH(i + vec2(1.0)), f.x), f.y); }'
            ].join('\n') + '\n' + sh.fragmentShader.replace('#include <color_fragment>', [
                '#include <color_fragment>',
                // Water goes up the face and over, so the streaks run along the section.
                'float along = vSec.x * 9.0 - uRoll.x * 1.3;',
                'float lace = rN(vec2(vSea.x * 2.1, along)) * 0.55 + rN(vec2(vSea.x * 5.3, along * 2.1 + 7.0)) * 0.3 + rN(vec2(vSea.x * 11.0, along * 4.0)) * 0.15;',
                'float froth = smoothstep(0.8 - vSec.y * 0.72, 0.92 - vSec.y * 0.62, lace) * smoothstep(0.02, 0.2, vSec.y);',
                'float foam = rN(vec2(vSea.x * 9.0, along * 5.0)) * 0.5 + rN(vec2(vSea.x * 23.0, along * 13.0 + 5.0)) * 0.3 + rN(vec2(vSea.x * 47.0, along * 27.0)) * 0.2;',
                'float top = clamp((vSea.y - uRoll.y) / 3.2, 0.0, 1.0);',
                'vec3 sea = mix(vec3(0.012, 0.17, 0.25), vec3(0.016, 0.36, 0.41), smoothstep(0.05, 0.75, top));',
                'sea = mix(sea, vec3(0.06, 0.52, 0.5), smoothstep(0.6, 1.0, top) * 0.7);',
                'sea *= 0.9 + 0.22 * rN(vec2(vSea.x * 3.2, along * 1.4 + 3.0));',
                'diffuseColor.rgb = mix(sea, mix(vec3(0.42, 0.68, 0.72), vec3(0.95, 0.99, 0.99), smoothstep(0.25, 0.7, foam)), froth * (0.55 + 0.45 * smoothstep(0.2, 0.5, foam)));',
                'diffuseColor.a = max(vSec.z * smoothstep(0.0, 0.16, top), froth * vSec.z);'
            ].join('\n')).replace('#include <emissivemap_fragment>',
                // Sun through the thin of it.
                '#include <emissivemap_fragment>\ntotalEmissiveRadiance += sea * (0.12 + 0.3 * smoothstep(0.45, 1.0, top)) * (1.0 - froth);');
        };
        return m;
    }

    DW.addBreaker = function (group, q) {
        var n = (NX + 1) * (NZ + 1), g = new THREE.BufferGeometry(), idx = [], i, k, a, clock = { value: new THREE.Vector2(0, q.y) };
        g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
        g.setAttribute('aSec', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
        for (k = 0; k < NZ; k++) for (i = 0; i < NX; i++) {
            a = k * (NX + 1) + i;
            idx.push(a, a + NX + 1, a + 1, a + 1, a + NX + 1, a + NX + 2);
        }
        g.setIndex(idx);
        var m = new THREE.Mesh(g, water(clock));
        m.frustumCulled = false; m.renderOrder = 3; m.userData.moves = true; m.raycast = function () {};
        group.add(m);
        var c = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({
            map: puffMap(), color: 0xf4fafa, transparent: true, opacity: 0.42, depthWrite: false }), SPRAY + BURST);
        c.frustumCulled = false; c.renderOrder = 4; c.userData.moves = true; c.raycast = function () {};
        group.add(c);
        R.breaker = { q: q, m: m, puffs: c, clock: clock };
        DW.stepBreaker({ time: 0 });
    };
    var bend = P.rollBend;
    var _m = new THREE.Matrix4(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _q = new THREE.Quaternion();
    DW.stepBreaker = function (world) {
        var S = R.breaker, q = S.q, t = world.time, c = P.rollAt(q, t), i, k, j = 0, x, h, u, v, a, b, z, w;
        var pos = S.m.geometry.attributes.position, sec = S.m.geometry.attributes.aSec, ends = q.z1 + P.ROLL.end;
        S.m.visible = c < ends + 0.2;
        S.clock.value.x = t;
        if (S.m.visible) {
            var fade = 1 - smooth((c - q.z1 - 1) / 2.2);
            for (k = 0; k <= NZ; k++) for (i = 0; i <= NX; i++, j++) {
                x = q.x0 - 0.4 + (q.x1 - q.x0 + 0.8) * i / NX;
                h = P.rollTall(q, x, c);
                // The lip goes over once the wave stands up, the middle of it first.
                w = smooth((c - q.z0 - 5) / 5 + 0.25 * Math.sin(x * 0.55)) * smooth((h / q.h - 0.35) / 0.4) * fade;
                a = SWELL[k]; b = CURL[k];
                u = a[0] + (b[0] - a[0]) * w; v = a[1] + (b[1] - a[1]) * w;
                if (k === LIP) v += w * 0.05 * Math.sin(x * 1.3 + t * 3);
                z = c + u * (0.55 + 0.45 * h / q.h) + bend(q, x, t);
                pos.setXYZ(j, x, q.y + 0.03 + h * v, z);
                a = k <= LIP ? 0.16 + 0.3 * smooth(1 - Math.abs(k - 4) / 3) + 0.64 * Math.pow(smooth((k - 7) / (LIP - 7)), 1.5) : 0.8 * smooth((LIP + 1.6 - k) / 1.6) + 0.5 * smooth((k - NZ + 4) / 3);
                a = Math.max(a * (0.3 + 0.7 * w), 1 - fade);
                sec.setXYZ(j, k / NZ, a, (k === 0 || k === NZ || i === 0 || i === NX ? 0 : 1) * smooth(h / 0.5));
            }
            pos.needsUpdate = sec.needsUpdate = true;
            S.m.geometry.computeVertexNormals();
        }
        var turn = R.camera ? R.camera.quaternion : _q;
        function put(i, x, y, z, w, h) { _p.set(x, y, z); _s.set(w, h, 1); _m.compose(_p, turn, _s); S.puffs.setMatrixAt(i, _m); }
        // Spray torn off the lip and left behind.
        for (i = 0; i < SPRAY; i++) {
            u = t * (0.85 + 0.3 * rnd(i)) + rnd(i + 200); k = Math.floor(u); u -= k;
            x = q.x0 + 2 + (q.x1 - q.x0 - 5) * rnd(i * 3 + k * 17);
            a = 1.1 * u / (0.85 + 0.3 * rnd(i));      // seconds since it left
            z = c - a * q.v;
            h = c < ends && z > q.z0 ? P.rollTall(q, x, z) : 0;
            w = h / q.h < 0.5 ? 0 : (0.2 + 0.9 * u) * Math.min(1, u * 8) * (1 - u) * 1.5;
            put(i, x, q.y + h * 0.97 + 0.6 * Math.sin(u * 2.6) * (0.5 + rnd(i + 90)), z + 1.2 + a * q.v * (0.5 + 0.25 * rnd(i + 130)) + bend(q, x, t), w * 1.7, w * 0.7);
        }
        // White water where it breaks, running on to the sand.
        a = (c - q.z1) / q.v;
        if (a < 0) a += q.every;
        for (i = 0; i < BURST; i++) {
            u = (a - 0.25 * rnd(i + 300)) / (1.3 + 0.9 * rnd(i + 310));
            x = q.x0 + 2 + (q.x1 - q.x0 - 4) * rnd(i + 320);
            w = u <= 0 || u >= 1 ? 0 : (0.8 + 2.0 * u) * Math.min(1, u * 7) * (1 - u) * 1.3;
            put(SPRAY + i, x, q.y + 0.25 + (0.1 + 1.9 * Math.pow(rnd(i + 330), 2)) * Math.sin(Math.min(1, u * 1.25) * 3.14) * 0.9, q.z1 + 1 + 5.5 * Math.sqrt(Math.max(0, u)) * (0.1 + 0.9 * rnd(i + 340)), w * 1.5, w * 0.42);
        }
        S.puffs.instanceMatrix.needsUpdate = true;
    };
})();
