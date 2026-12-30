/* Bushes, and the stones by the streams, for the made-up courses (the real ones keep the
   leaf cards of render-trees.js, whose leaf is the trees' own).

   A bush is a dark, leafy heart with painted sprigs standing out of it in
   tiers: leaves large enough to be seen as leaves, pale at the tip and deep at
   the foot, so the light seems to fall into it. */
(function () {
    'use strict';
    var G3 = window.G3, DW = G3.draw, R = DW.R;
    var _shape = {}, _tex = null, _stone = null;

    function seeded(s) {
        s = (s * 2654435761) >>> 0 || 1;
        return function () { s = (s + 0x6d2b79f5) >>> 0; var t = Math.imul(s ^ (s >>> 15), s | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    }
    function grey(v, warm) { v = Math.max(0, Math.min(1, v)); return 'rgb(' + Math.round(255 * v * (1 - 0.03 + 0.03 * warm)) + ',' + Math.round(255 * v) + ',' + Math.round(255 * v * (0.86 - 0.2 * warm)) + ')'; }

    /* One leaf from its stalk at x, y, `len` long, pointing `a` (0 is up). Each
       half has its own light, with the rib between. */
    function leaf(g, x, y, len, a, v) {
        var w = len * 0.3;
        g.save(); g.translate(x, y); g.rotate(a);
        for (var s = -1; s <= 1; s += 2) {
            var f = g.createLinearGradient(0, 0, 0, -len), k = v * (s < 0 ? 1 : 0.84);
            f.addColorStop(0, grey(k * 0.55, 0)); f.addColorStop(0.55, grey(k * 0.86, 0.4)); f.addColorStop(1, grey(k * 1.08, 1));
            g.fillStyle = f;
            g.beginPath(); g.moveTo(0, 0);
            g.bezierCurveTo(s * w * 1.25, -len * 0.22, s * w * 1.05, -len * 0.7, 0, -len);
            g.closePath(); g.fill();
        }
        g.strokeStyle = grey(v * 1.12, 0.8); g.lineWidth = Math.max(1, len * 0.03);
        g.beginPath(); g.moveTo(0, -len * 0.05); g.lineTo(0, -len * 0.86); g.stroke();
        g.restore();
    }

    // Left a sprig on nothing, right leaves over leaves with no gap (the heart). Grey: the bush's own colour tints it.
    function leaves() {
        if (_tex) return _tex;
        var S = 512, cv = document.createElement('canvas'), g, i, j, rnd = seeded(31);
        cv.width = S * 2; cv.height = S;
        g = G3.paper(cv);
        g.lineCap = 'round';
        // The sprig: three shoots from one foot, the back ones first and darker.
        [[-0.52, 0.80, 0.62], [0.55, 0.78, 0.68], [0.02, 0.96, 0.95]].forEach(function (T) {
            var ex = S / 2 + Math.sin(T[0]) * S * 0.74 * T[1], ey = S - Math.cos(T[0]) * S * 0.80 * T[1], mx = S / 2 + (ex - S / 2) * 0.35, my = S - (S - ey) * 0.6;
            g.strokeStyle = grey(T[2] * 0.45, 0); g.lineWidth = 6;
            g.beginPath(); g.moveTo(S / 2, S); g.quadraticCurveTo(mx, my, ex, ey); g.stroke();
            for (i = 0; i < 10; i++) {
                var t = 0.1 + 0.9 * i / 9, q = 1 - t, x = S / 2 * q * q + 2 * mx * q * t + ex * t * t, y = S * q * q + 2 * my * q * t + ey * t * t;
                var side = i === 9 ? 0 : i % 2 ? 1 : -1;
                leaf(g, x, y, S * (0.205 - 0.05 * t) * (0.9 + 0.2 * rnd()), T[0] * 0.8 + side * (1.05 - 0.4 * t) + (rnd() - 0.5) * 0.25, T[2] * (0.78 + 0.26 * t) * (0.92 + 0.16 * rnd()));
            }
        });
        g.save();
        g.beginPath(); g.rect(S, 0, S, S); g.clip();
        g.fillStyle = grey(0.2, 0); g.fillRect(S, 0, S, S);
        for (j = 0; j < 4; j++) for (i = 0; i < 95; i++) {
            var lx = S + rnd() * S, ly = rnd() * S, la = (rnd() - 0.5) * 3.4, lv = 0.34 + 0.16 * j + 0.1 * rnd(), ll = S * (0.11 + 0.04 * rnd());
            // Over the edge and in again at the other side.
            for (var ox = -1; ox <= 1; ox++) for (var oy = -1; oy <= 1; oy++) {
                if (lx + ox * S > S - 90 && lx + ox * S < 2 * S + 90 && ly + oy * S > -90 && ly + oy * S < S + 90) leaf(g, lx + ox * S, ly + oy * S, ll, la, lv);
            }
        }
        g.restore();
        _tex = G3.paperTex(cv);
        _tex.anisotropy = 4;
        _tex.userData = { keep: true };
        return _tex;
    }

    /* About two across and a unit high, as the card bush is (every theme's
       `size` counts on it). `lo` for the lowest tier. */
    DW.sprigBush = function (seed, lo) {
        var key = seed + (lo ? 'l' : 'h');
        if (_shape[key]) return _shape[key];
        var rnd = seeded(seed * 17 + 5), pos = [], nor = [], col = [], uv = [], idx = [], i, j, k;
        function vert(p, n, c, u, v) {
            var l = Math.hypot(n[0], n[1], n[2]) || 1;
            pos.push(p[0], p[1], p[2]); nor.push(n[0] / l, n[1] / l, n[2] / l); col.push(c, c, c); uv.push(u, v);
            return pos.length / 3 - 1;
        }
        // Mounds: a big one and some round it. Together they are the outline.
        var M = [[0, 0.34, 0, 0.56]], n = lo ? 2 : 3 + (rnd() < 0.5 ? 1 : 0), a0 = rnd() * 6.28;
        for (k = 0; k < n; k++) {
            var a = a0 + k / n * 6.28 + (rnd() - 0.5) * 0.7, d = 0.40 + 0.18 * rnd();
            M.push([Math.cos(a) * d, 0.18 + 0.14 * rnd(), Math.sin(a) * d, 0.30 + 0.12 * rnd()]);
        }
        function deep(p, m) {       // how far in under another mound
            var w = 0;
            M.forEach(function (o) { if (o !== m) w = Math.max(w, 1 - Math.hypot(p[0] - o[0], p[1] - o[1], p[2] - o[2]) / o[3]); });
            return Math.max(0, w);
        }
        M.forEach(function (m, mi) {
            // The heart: rings of the opaque half.
            var RINGS = 3, SEG = lo ? 5 : 7, base = pos.length / 3, r = m[3] * 0.62;
            for (i = 0; i <= RINGS; i++) for (j = 0; j <= SEG; j++) {
                var f = i / RINGS * 1.9, th = j / SEG * 6.2832, nn = [Math.sin(f) * Math.cos(th), Math.cos(f), Math.sin(f) * Math.sin(th)];
                var y = i < RINGS ? m[1] + nn[1] * r : -0.15, in2 = i < RINGS ? 1 : 0.85;       // the last one is in the ground
                vert([m[0] + nn[0] * r * in2, y, m[2] + nn[2] * r * in2], [nn[0], nn[1] + 0.3, nn[2]], 0.2 + 0.45 * Math.max(0, y), 0.51 + 0.48 * j / SEG, 0.02 + 0.6 * i / RINGS);
                if (i < RINGS && j < SEG) { var b = base + i * (SEG + 1) + j; idx.push(b, b + 1, b + SEG + 2, b, b + SEG + 2, b + SEG + 1); }
            }
            // The sprigs, in tiers down the mound like a thatch, the top ones upright.
            var many = Math.round((lo ? 9 : 21) * (mi ? 0.6 : 1)), off = rnd() * 6.28;
            for (i = 0; i < many; i++) {
                var up = 1 - (i + 0.4) / many * 1.12, rr = Math.sqrt(Math.max(0, 1 - up * up)), t2 = off + i * 2.39996;
                var out = [Math.cos(t2) * rr, up, Math.sin(t2) * rr];
                var at = [m[0] + out[0] * r * 0.8, m[1] + out[1] * r * 0.8, m[2] + out[2] * r * 0.8];
                if (deep(at, m) > 0.45) continue;
                var len = m[3] * (0.72 + 0.22 * rnd()) * (lo ? 1.35 : 1), wide = len * 0.56;
                // It grows out and up, and is seen flat on from outside.
                var gr = [out[0] * 0.85 + (rnd() - 0.5) * 0.5, Math.max(0.5, out[1] * 0.75 + 0.62 - 0.3 * rr), out[2] * 0.85 + (rnd() - 0.5) * 0.5], gl = Math.hypot(gr[0], gr[1], gr[2]);
                gr = gr.map(function (q) { return q / gl; });
                var sx = -Math.sin(t2 + (rnd() - 0.5) * 0.9), sz = Math.cos(t2 + (rnd() - 0.5) * 0.9), flip = rnd() < 0.5, tone = 0.9 + 0.2 * rnd(), q4 = [];
                [[-1, 0], [1, 0], [1, 1], [-1, 1]].forEach(function (q) {
                    var p = [at[0] + sx * wide * q[0] + gr[0] * len * q[1], at[1] + gr[1] * len * q[1], at[2] + sz * wide * q[0] + gr[2] * len * q[1]];
                    var lit = (0.46 + 0.62 * Math.max(0, Math.min(1, p[1] / 0.95))) * (q[1] ? 1.06 : 0.74) * (1 - 0.5 * deep(p, m)) * tone;
                    q4.push(vert(p, [out[0] + sx * q[0] * 0.35, out[1] + 0.45, out[2] + sz * q[0] * 0.35], lit, ((q[0] < 0) !== flip ? 0.004 : 0.496), q[1] ? 0.996 : 0.004));
                });
                idx.push(q4[0], q4[1], q4[2], q4[0], q4[2], q4[3]);
            }
        });
        // The lowest, round the foot of each mound and up over its dark heart: it has no straight edge to the ground.
        M.forEach(function (m) {
            var ring = lo ? 5 : 2 * Math.round(6 + 6 * (m[3] - 0.3)), a1 = rnd() * 6.28;
            for (i = 0; i < ring; i++) {
                var a2 = a1 + i / ring * 6.2832 + (rnd() - 0.5) * 0.3, cx = Math.cos(a2), cz = Math.sin(a2), under = i % 2, o2 = m[3] * (under ? 0.66 : 0.56);
                if (deep([m[0] + cx * o2, m[1], m[2] + cz * o2], m) > 0.3) continue;
                var s2 = m[3] * (under ? 0.85 : 0.95) * (0.88 + 0.24 * rnd()) * (lo ? 1.2 : 1), hw = s2 * 0.62, lie = 0.42 + 0.2 * rnd(), rise = Math.sqrt(1 - lie * lie), q5 = [], tn = 0.85 + 0.25 * rnd();
                [[-1, 0], [1, 0], [1, 1], [-1, 1]].forEach(function (q) {
                    var o3 = o2 + s2 * lie * q[1];
                    q5.push(vert([m[0] + cx * o3 - cz * hw * q[0], (under ? 0.04 : 0.2) * (0.6 + m[3]) + s2 * rise * q[1], m[2] + cz * o3 + cx * hw * q[0]], [cx, 0.8, cz], (q[1] ? 0.86 : 0.42) * (under ? 0.9 : 1) * tn, q[0] < 0 ? 0.004 : 0.496, q[1] ? 0.996 : 0.004));
                });
                idx.push(q5[0], q5[1], q5[2], q5[0], q5[2], q5[3]);
            }
        });
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setIndex(idx);
        return (_shape[key] = g);
    };

    DW.sprigMat = function () {
        var m = new THREE.MeshLambertMaterial({ map: leaves(), vertexColors: true, alphaTest: 0.4, side: THREE.DoubleSide });
        m.alphaToCoverage = true;       // for peek
        m.onBeforeCompile = function (sh) {
            DW.peek(sh);
            sh.uniforms.uLeafSunDir = DW.LEAF_U.sunDir;
            sh.uniforms.uLeafSunCol = DW.LEAF_U.sunCol;
            sh.uniforms.uWake = DW.WAKE; sh.uniforms.turfNest = R.nest;
            sh.vertexShader = sh.vertexShader
                .replace('#include <common>', '#include <common>\nuniform vec3 uLeafSunDir, uLeafSunCol;\nuniform vec4 uWake, turfNest;')
                // The ball brushing by: the side it passes gives way.
                .replace('#include <begin_vertex>', ['#include <begin_vertex>', '#ifdef USE_INSTANCING', 'if (turfNest.w > 0.0) {',
                    '  vec2 bwAt = (instanceMatrix * vec4(transformed, 1.0)).xz - turfNest.xz, bwAb = uWake.xy - turfNest.xz;',
                    '  bwAt -= bwAb * clamp(dot(bwAt, bwAb) / max(dot(bwAb, bwAb), 1e-4), 0.0, 1.0);',
                    '  float bwD = length(bwAt);',
                    '  vec3 bwTo = vec3(bwAt.x, 0.0, bwAt.y) / max(bwD, 0.05) * (1.0 - smoothstep(0.1, 0.9, bwD)) * 0.35 * clamp(transformed.y * 2.0, 0.0, 1.0);',
                    '  transformed.xz += (bwTo * mat3(instanceMatrix)).xz / dot(instanceMatrix[0].xyz, instanceMatrix[0].xyz);',
                    '}', '#endif'].join('\n'))
                // Seen from its back a leaf has the light of its front, and the sun behind it comes through.
                .replace('#include <lights_lambert_vertex>', ['#include <lights_lambert_vertex>',
                    'vec4 bwP = vec4(transformed, 1.0);', '#ifdef USE_INSTANCING', 'bwP = instanceMatrix * bwP;', '#endif', 'bwP = modelMatrix * bwP;',
                    'float bwS = clamp(dot(normalize(bwP.xyz + viewMatrix[3].xyz * mat3(viewMatrix)), uLeafSunDir), 0.0, 1.0);',
                    'vec3 bwGlow = uLeafSunCol * vec3(1.1, 1.1, 0.5) * (0.05 + 0.5 * bwS * bwS * bwS) * smoothstep(0.1, 0.9, position.y);',
                    'vIndirectFront += bwGlow;',
                    '#ifdef DOUBLE_SIDED', 'vLightBack = vLightFront;', 'vIndirectBack = vIndirectFront;', '#endif'].join('\n'));
        };
        m.customProgramCacheKey = function () { return 'sprig-bush'; };
        return DW.addSway(m, 0.05, 0.05, 0.95);
    };
    /* A spray of `n` pea flowers, about a unit across: each two wings folded up
       from a keel, seen from both sides. For gorse and whatever else flowers
       on a bush; solid chips were gold bars from beside the ball. */
    DW.blossoms = function (n, size) {
        var pos = [], nor = [], col = [], k, s, a, c, d, x, y, z, up;
        for (k = 0; k < n; k++) {
            a = k * 2.39996; d = Math.sqrt((k + 0.3) / n);
            x = Math.cos(a) * d; z = Math.sin(a) * d; y = 0.35 * Math.sin(k * 1.9) - 0.3 * d; up = size * (0.85 + 0.3 * ((k * 0.618) % 1));
            c = Math.cos(a * 1.7); s = Math.sin(a * 1.7);
            [-1, 1].forEach(function (w) {
                // The foot, the tip, and the wing between them.
                var P = [[0, 0, 0], [c * up, up * 1.0, s * up], [c * up * 0.35 - s * w * up * 0.8, up * 0.95, s * up * 0.35 + c * w * up * 0.8]];
                [0, 1, 2, 1, 0, 2].forEach(function (v) {
                    pos.push(x + P[v][0], y + P[v][1], z + P[v][2]); nor.push(x * 0.4, 1, z * 0.4);
                    var f = v === 0 ? 0.62 : v === 1 ? 0.92 : 1.1; col.push(f, f * (v === 0 ? 0.86 : 1), f);
                });
            });
        }
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        return g;
    };

    /* Hewn rock for the stones of a made-up course: broad planes in one calm
       colour, each a shade lighter or darker by how it leans to the sun, their
       edges a little worn, a fine grain, and dry lichen on what looks up. The
       planes are cells in the world, so no two stones are cut alike. The first
       version laid the crags' picture over them in black and white, and a
       smooth lump in a photograph of rock was "a bit uncanny valley" (the
       owner, 2026-12-30): keep the contrast down and the shapes large. */
    DW.cragify = function (m) {
        var prev = m.onBeforeCompile;
        m.onBeforeCompile = function (sh) {
            if (prev) prev(sh);
            sh.uniforms.uCrag = { value: G3.textures.crag() };
            sh.uniforms.uCragSun = DW.LEAF_U.sunDir;
            sh.vertexShader = sh.vertexShader
                .replace('#include <common>', '#include <common>\nvarying vec3 vStone;\nvarying vec3 vStoneN;')
                .replace('#include <project_vertex>', ['#include <project_vertex>',
                    'vec4 stAt = vec4(transformed, 1.0); vec3 stN = normal;',
                    '#ifdef USE_INSTANCING',
                    'stAt = instanceMatrix * stAt; stN = mat3(instanceMatrix) * stN;',
                    '#endif',
                    'vStone = (modelMatrix * stAt).xyz; vStoneN = mat3(modelMatrix) * stN;'].join('\n'));
            sh.fragmentShader = sh.fragmentShader
                .replace('#include <common>', '#include <common>\nvarying vec3 vStone;\nvarying vec3 vStoneN;\nuniform vec3 uCragSun;\n' + G3.shaders.CRAG_GLSL + ['',
                    'vec3 hewHash(vec3 c) { c = fract(c * vec3(0.1031, 0.1030, 0.0973)); c += dot(c, c.yxz + 33.33); return fract((c.xxy + c.yxx) * c.zyx); }',
                    // The lean of the plane this place is on (xyz), running into the next one over a finger's breadth, and how far on the edge it is.
                    'vec4 hew(vec3 p) {',
                    '  p += 0.07 * sin(p.yzx * 5.0 + 1.3 * p.zxy);',
                    '  vec3 o = floor(p - 0.5), sum = vec3(0.0); float all = 1e-6, top = 0.0;',
                    '  for (int k = 0; k < 8; k++) {',
                    '    float fk = float(k);',
                    '    vec3 c = o + vec3(mod(fk, 2.0), mod(floor(fk * 0.5), 2.0), floor(fk * 0.25)), h = hewHash(c + 7.0);',
                    '    vec3 v = c + 0.2 + 0.6 * h - p; float w = exp(-75.0 * dot(v, v)) + 1e-9;',
                    '    sum += (fract(h * 7.31) - 0.5) * w; all += w; top = max(top, w);',
                    '  }',
                    '  return vec4(sum / all, 1.0 - top / all);',
                    '}'].join('\n'))
                .replace('#include <color_fragment>', ['#include <color_fragment>', '{',
                    '  vec3 n = normalize(vStoneN), p = vStone;',
                    '  float grit = cragRock(p * 1.7, n, uCragSun).x, broad = cragRock(p.zyx * 0.31, n.zyx, uCragSun.zyx).x;',
                    '  vec4 cut = hew(p * 1.35);',
                    '  vec3 lean = cut.xyz - n * dot(cut.xyz, n);',
                    '  vec3 c = diffuseColor.rgb * (1.0 + 1.25 * dot(lean, uCragSun)) * (0.90 + 0.20 * broad) * (0.86 + 0.28 * grit) * (0.88 + 0.24 * cragRock(p.yzx * 7.0, n.yzx, uCragSun.yzx).x);',
                    '  c *= 1.0 + 0.13 * smoothstep(0.1, 0.5, cut.w) * smoothstep(-0.3, 0.5, n.y);',
                    '  float crust = smoothstep(0.42, 0.80, broad * 0.6 + grit * 0.4) * smoothstep(0.1, 0.8, n.y);',
                    '  c = mix(c, vec3(dot(c, vec3(0.34))) * vec3(1.16, 1.19, 1.02), 0.4 * crust);',
                    '  diffuseColor.rgb = c;', '}'].join('\n'));
        };
        var key = m.customProgramCacheKey ? m.customProgramCacheKey() : '';
        m.customProgramCacheKey = function () { return key + '|stone2'; };
        return m;
    };

    /* A field stone: a ball pushed in and out, faced off here and there, dark
       and mossy at the foot. The colours are for a white-lit stone of the
       course's own colour, which came out as chalk. */
    DW.fieldStone = function () {
        if (_stone) return _stone;
        var g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position, n = p.count, i, k, at = {}, col = [], nor = [], P0 = [], flat = [], cut = [], rnd = seeded(12);
        for (k = 0; k < 7; k++) { var a = rnd() * 6.28, y = rnd() * 1.5 - 0.5, r = Math.sqrt(Math.max(0, 1 - y * y)); cut.push([Math.cos(a) * r, y, Math.sin(a) * r, 0.74 + 0.16 * rnd()]); }
        for (i = 0; i < n; i++) {
            var v = [p.getX(i), p.getY(i), p.getZ(i)], s = 1;
            cut.forEach(function (c) { var d = v[0] * c[0] + v[1] * c[1] + v[2] * c[2]; if (d > 0) s = Math.min(s, c[3] / d); });
            s *= 1 + 0.045 * Math.sin(v[0] * 7 + 1) * Math.sin(v[1] * 6 + 2) * Math.sin(v[2] * 8);
            P0.push([v[0] * s, v[1] * s * 0.62, v[2] * s * 0.82]);
        }
        // One normal a corner, so the facets round into each other.
        for (i = 0; i < n; i += 3) {
            var A = P0[i], B = P0[i + 1], C = P0[i + 2], u = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], w = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
            var N = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
            var nl = Math.hypot(N[0], N[1], N[2]) || 1; flat.push([N[0] / nl, N[1] / nl, N[2] / nl]);
            for (k = 0; k < 3; k++) { var key = P0[i + k].map(function (q) { return q.toFixed(3); }).join(), o = at[key] || (at[key] = [0, 0, 0]); o[0] += N[0]; o[1] += N[1]; o[2] += N[2]; }
        }
        for (i = 0; i < n; i++) {
            var q = P0[i], m = at[q.map(function (z) { return z.toFixed(3); }).join()], l = Math.hypot(m[0], m[1], m[2]) || 1;
            var fl = flat[Math.floor(i / 3)];       // …most of the way: it is still broken stone
            nor.push(m[0] / l * 0.6 + fl[0] * 0.4, m[1] / l * 0.6 + fl[1] * 0.4, m[2] / l * 0.6 + fl[2] * 0.4);
            p.setXYZ(i, q[0], q[1], q[2]);
            var high = Math.max(0, Math.min(1, (q[1] + 0.12) / 0.55)), sp = 0.9 + 0.2 * Math.abs(Math.sin(q[0] * 9.1 + q[2] * 12.7) * Math.sin(q[1] * 14 + q[0] * 5)), moss = Math.max(0, 0.8 - 1.5 * high);
            var c0 = (0.36 + 0.30 * high) * sp;
            col.push(c0 * (1 - 0.35 * moss), c0 * (1 - 0.08 * moss), c0 * (1 - 0.5 * moss));
        }
        g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        return (_stone = g);
    };
})();
