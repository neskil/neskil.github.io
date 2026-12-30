/* The glacier (courses.js → glacier): a wall of blue ice at the edge of the
   hole, the icefall climbing from it into the mountains, and the towers it has
   dropped on the ice in play. One mesh, flat shaded, coloured by the vertex:
   snow where a face looks up, blue where it is steep, grit in long streaks. */
(function () {
    'use strict';
    var G3 = window.G3, DW = G3.draw;

    function h3(a, b, c) { var n = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return n - Math.floor(n); }
    function noise(x, z, s) {
        var i = Math.floor(x), k = Math.floor(z), f = x - i, e = z - k;
        f = f * f * (3 - 2 * f); e = e * e * (3 - 2 * e);
        var a = h3(i, k, s), b = h3(i + 1, k, s), c = h3(i, k + 1, s), d = h3(i + 1, k + 1, s);
        return a + (b - a) * f + (c - a) * e + (a - b - c + d) * f * e;
    }

    /* On the glacier, or within `pad` of it: no tree is planted there. */
    DW.onGlacier = function (G, x, z, pad) {
        var c = Math.cos(G.a), s = Math.sin(G.a), dx = x - G.x, dz = z - G.z, f = s * dx + c * dz, t = c * dx - s * dz;
        return f > -pad && f < 125 + pad && Math.abs(t) < G.half * (1 + Math.max(0, f) * 0.012) + 2 + 3 * Math.min(1, Math.max(0, f) / 14) + pad;
    };

    /* Glacier ice in the fragment: the big planes are broken by the rock picture
       (CRAG_GLSL), clear blue shows in the clefts, a year's snow lies over the
       last in bands with a little grit between, and what faces up is white. */
    var ICE_FS = [
        'varying vec3 vIce;', 'uniform vec3 uCragSun;', G3.shaders.CRAG_GLSL,
        'float icH(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }',
        'float icN(vec3 p) {',
        '    vec3 i = floor(p), f = p - i; f *= f * (3.0 - 2.0 * f);',
        '    return mix(mix(mix(icH(i), icH(i + vec3(1.0, 0.0, 0.0)), f.x), mix(icH(i + vec3(0.0, 1.0, 0.0)), icH(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),',
        '        mix(mix(icH(i + vec3(0.0, 0.0, 1.0)), icH(i + vec3(1.0, 0.0, 1.0)), f.x), mix(icH(i + vec3(0.0, 1.0, 1.0)), icH(i + vec3(1.0)), f.x), f.y), f.z);',
        '}',
        'vec3 iceAt(vec3 own, vec3 p, inout vec3 glow) {',
        '    vec3 n = normalize(cross(dFdx(p), dFdy(p)));',
        '    vec3 toEye = normalize(-(viewMatrix[3].xyz * mat3(viewMatrix)) - p);',
        '    if (dot(n, toEye) < 0.0) n = -n;',
        '    float wob = icN(p * 0.8), fine = icN(p * 3.1);',
        '    float steep = 1.0 - smoothstep(0.42, 0.72, n.y + (wob - 0.5) * 0.35);',
        '    vec2 big = cragRock(p * vec3(0.16, 0.10, 0.16), n, uCragSun), small = cragRock(p.zyx * 0.47, n.zyx, uCragSun.zyx);',
        '    float high = big.x * 0.6 + small.x * 0.4;',
        // Splits run down the face: thin, and clear blue inside.
        '    float split = abs(icN(vec3(p.x * 0.9 + wob * 0.7, p.y * 0.16, p.z * 0.9)) - 0.5);',
        '    float cleft = clamp(smoothstep(0.62, 0.22, high) + 0.8 * (1.0 - smoothstep(0.01, 0.07, split)), 0.0, 1.0) * steep;',
        '    float lay = p.y * 1.5 + wob * 1.1 + 0.4 * sin(p.x * 0.23 + p.z * 0.19), yr = fract(lay);',
        '    float band = smoothstep(0.0, 0.12, yr) * (1.0 - smoothstep(0.16, 0.42, yr));',
        '    float worn = dot(own, vec3(0.33));',
        '    vec3 c = mix(own, vec3(worn) * vec3(0.90, 1.0, 1.06), 0.62) * 0.9;',
        '    c = mix(c, vec3(0.09, 0.31, 0.50), 0.7 * cleft);',
        '    c *= 1.0 - steep * band * mix(0.05, 0.24, icH(vec3(floor(lay), 2.0, 5.0)));',
        '    c = mix(c, vec3(0.95, 0.97, 1.0) * (0.86 + 0.16 * fine) * (0.4 + 0.65 * worn), (1.0 - steep) * 0.85);',
        '    c *= (0.72 + 0.5 * high) * (1.0 + clamp(big.y * 0.7 + small.y * 0.6, -0.42, 0.4) * mix(0.35, 1.0, steep));',
        // Light comes through where the ice is thin, bluest in the splits; and a wet face catches the sun.
        '    glow = vec3(0.02, 0.07, 0.12) * steep * (0.35 + cleft);',
        '    vec3 nn = normalize(n + (vec3(fine, wob, icN(p.zxy * 2.7)) - 0.5) * 0.5);',
        '    glow += vec3(0.5) * steep * pow(max(0.0, dot(reflect(-toEye, nn), uCragSun)), 28.0);',
        '    return c;',
        '}', ''
    ].join('\n');
    function iceMat(sides) {
        var m = new THREE.MeshLambertMaterial({ vertexColors: true, side: sides, emissive: 0x0c1c24 });
        m.extensions = { derivatives: true };
        m.onBeforeCompile = function (sh) {
            sh.uniforms.uCragSun = DW.LEAF_U.sunDir; sh.uniforms.uCrag = { value: G3.textures.crag() };
            sh.vertexShader = 'varying vec3 vIce;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n    vIce = (modelMatrix * vec4(transformed, 1.0)).xyz;');
            sh.fragmentShader = ICE_FS + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n    vec3 icGlow = vec3(0.0);\n    diffuseColor.rgb = iceAt(diffuseColor.rgb, vIce, icGlow);\n    totalEmissiveRadiance += icGlow;');
        };
        m.customProgramCacheKey = function () { return 'glacier'; };
        return m;
    }
    /* Part facet, part rounded: each corner's light leans on the mean of the
       faces that meet there. All facet, the ice was folded paper. */
    function soften(geo, k) {
        var p = geo.attributes.position.array, n = geo.attributes.normal.array, sum = {}, i, key, s, l;
        function at(i) { return Math.round(p[i] * 50) + ',' + Math.round(p[i + 1] * 50) + ',' + Math.round(p[i + 2] * 50); }
        for (i = 0; i < p.length; i += 3) { s = sum[key = at(i)] || (sum[key] = [0, 0, 0]); s[0] += n[i]; s[1] += n[i + 1]; s[2] += n[i + 2]; }
        for (i = 0; i < p.length; i += 3) {
            s = sum[at(i)]; l = Math.hypot(s[0], s[1], s[2]) || 1;
            n[i] += (s[0] / l - n[i]) * k; n[i + 1] += (s[1] / l - n[i + 1]) * k; n[i + 2] += (s[2] / l - n[i + 2]) * k;
            l = Math.hypot(n[i], n[i + 1], n[i + 2]) || 1; n[i] /= l; n[i + 1] /= l; n[i + 2] /= l;
        }
    }

    DW.addGlacier = function (group, G) {
        var pos = [], col = [];
        function tri(a, b, c, deep) {
            var ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
            var ny = uz * vx - ux * vz, nx = uy * vz - uz * vy, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1;
            var up = Math.max(0, Math.min(1, (Math.abs(ny) / l - 0.35) * 2.2)), k = 0.9 + 0.14 * h3(a[0], a[2], a[1]);
            [a, b, c].forEach(function (p) {
                var low = Math.max(0, Math.min(1, 1 - (p[1] - G.y) / 7)) * (deep || 0);
                pos.push(p[0], p[1], p[2]);
                // Steep: from pale blue at the top to deep blue at the foot. Flat: snow, with grit along the flow.
                var r = 0.62 - 0.36 * low, g = 0.82 - 0.24 * low, bl = 0.93 - 0.1 * low;
                var grit = Math.max(0, noise(p[0] * 0.05 + 3, p[2] * 0.7, 5) - 0.66) * 2.2;
                r += (0.95 - r) * up; g += (0.97 - g) * up; bl += (1 - bl) * up;
                col.push((r - 0.4 * grit) * k, (g - 0.42 * grit) * k, (bl - 0.44 * grit) * k);
            });
        }
        function quad(a, b, c, d, deep) { tri(a, b, c, deep); tri(a, c, d, deep); }

        function stand(sides) {
            var geo = new THREE.BufferGeometry();
            geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
            geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
            geo.computeVertexNormals();
            soften(geo, 0.7);
            var mesh = new THREE.Mesh(geo, iceMat(sides));
            mesh.castShadow = mesh.receiveShadow = true;
            group.add(mesh);
            pos = []; col = [];
        }

        // Laid out as (s along the flow from the face, y, t across), then turned into place.
        var ca = Math.cos(G.a), sa = Math.sin(G.a);
        function put(s, y, t) { return [G.x + ca * t + sa * s, y, G.z - sa * t + ca * s]; }

        // The icefall. `s` runs back from the face, `t` across; it swings and widens on its way up.
        var NS = 78, NT = 36, rows = [], i, j;
        for (i = 0; i <= NS; i++) {
            var s = Math.pow(i / NS, 1.4) * 125, row = [];
            for (j = 0; j <= NT; j++) {
                var t = j / NT * 2 - 1, wide = t * G.half * (1 + s * 0.012), x = G.face(t * G.half) * Math.max(0, 1 - s / 10) + s;
                // Broken across the flow into blocks, worst at the front and on the steep.
                var block = noise(x * 0.42 + 0.5 * Math.sin(wide * 0.4), wide * 0.3, 1), crack = Math.pow(1 - Math.abs(2 * noise(x * 0.36, wide * 0.11 + 4, 2) - 1), 5);
                var y = G.y + 7.4 + 0.13 * s + 5.5 * Math.pow(s / 125, 2);
                y += (block - 0.5) * 2.8 - crack * 3.2 + (noise(x * 1.3, wide * 1.3, 3) - 0.5) * 0.7;
                y -= Math.pow(Math.abs(t), 6) * 4.5;                     // rounded off at the sides
                row.push([x + (i ? (h3(i, j, 7) - 0.5) * 0.5 : 0), y, wide + (h3(i, j, 9) - 0.5) * 0.4]);
            }
            rows.push(row);
        }
        function at(p) { return put(p[0], p[1], p[2]); }
        for (i = 0; i < NS; i++) for (j = 0; j < NT; j++) quad(at(rows[i][j]), at(rows[i][j + 1]), at(rows[i + 1][j + 1]), at(rows[i + 1][j]));
        // Its sides, in six steps down out of sight, split into columns as the face is.
        function side(p, v, out) {
            var y = p[1] + (G.y - 5 - p[1]) * v, sp = Math.pow(1 - Math.abs(2 * noise(p[0] * 0.7, 2, 17) - 1), 3);
            return put(p[0], y, p[2] + out * (v ? 0.5 + 0.38 * (p[1] - y) * Math.min(1, p[0] / 14) + 0.9 * noise(p[0] * 0.9, y * 0.45, 19) - 1.3 * sp : 0));
        }
        for (i = 0; i < NS; i++) for (var e = 0; e < 2; e++) for (var v = 0; v < 6; v++) {
            var A = rows[i][e * NT], B = rows[i + 1][e * NT], o = e ? 1 : -1;
            quad(side(A, v / 6, o), side(B, v / 6, o), side(B, (v + 1) / 6, o), side(A, (v + 1) / 6, o), 1);
        }
        // The face: columns split by cracks, leaning out a little at the top.
        var NU = 84, NV = 9, face = [];
        for (j = 0; j <= NU; j++) {
            var zz = (-1 + 2 * j / NU) * G.half, f = j / NU * NT, a0 = Math.min(NT - 1, Math.floor(f)), top = rows[0][a0][1] + (rows[0][a0 + 1][1] - rows[0][a0][1]) * (f - a0), line = [];
            var split = Math.pow(1 - Math.abs(2 * noise(zz * 0.8, 1, 11) - 1), 3);
            for (i = 0; i <= NV; i++) {
                var up = i / NV, yy = G.y - 1.6 + (top - G.y + 1.6) * up;
                line.push(put(G.face(zz) + (i === NV ? 0 : 0.85 * split * (0.4 + 0.6 * up) + 0.5 * noise(zz * 1.7, yy * 0.9, 13) - 0.25 * up), yy, zz));
            }
            face.push(line);
        }
        for (j = 0; j < NU; j++) for (i = 0; i < NV; i++) quad(face[j][i], face[j][i + 1], face[j + 1][i + 1], face[j + 1][i], 1);

        // The towers: leaning, broken-topped, a skirt of rubble round each.
        function tower(cx, cz, w, h, yaw, base, seed) {
            var n = 14, m = 9, ring = [], q, p;
            for (p = 0; p <= m; p++) {
                var up = p / m, r = w * 0.62 * (1 - 0.42 * up * up), one = [];
                for (q = 0; q < n; q++) {
                    var an = yaw + (q + (h3(q, seed, 1) - 0.5) * 0.7) / n * Math.PI * 2, rr = r * (0.8 + 0.26 * h3(q >> 1, seed, 3) + 0.14 * h3(q, seed, p + 2) + 0.12 * noise(q * 0.7, up * 3, seed));
                    one.push([cx + Math.cos(an) * rr + 0.1 * h * up * up, base - 0.6 + (h + 0.6) * up * (p === m ? 0.78 + 0.3 * h3(q >> 1, seed, 9) + 0.12 * h3(q, seed, 8) : 1), cz + Math.sin(an) * rr]);
                }
                ring.push(one);
            }
            for (p = 0; p < m; p++) for (q = 0; q < n; q++) quad(ring[p][q], ring[p + 1][q], ring[p + 1][(q + 1) % n], ring[p][(q + 1) % n], 0.7);
            var c = [cx + 0.1 * h, base + h * 0.95, cz];
            for (q = 0; q < n; q++) tri(ring[m][q], c, ring[m][(q + 1) % n]);
        }
        // One-sided, so a camera close behind a ball at the foot of one looks through it.
        stand(THREE.DoubleSide);
        G.seracs.forEach(function (S, k) { tower(S[0], S[1], S[2], S[3], S[4], S[5], k + 20); });
        // Lumps along the foot of the wall, inside the line the ball is stopped on.
        for (i = 0; i < 16; i++) {
            var lt = -G.half + 1 + (2 * G.half - 2) * (i + h3(i, 3, 3)) / 16, w = 0.5 + 0.9 * h3(i, 5, 5), at0 = put(G.face(lt) + 0.35, 0, lt);
            tower(at0[0], at0[2], w, w * (0.6 + 0.8 * h3(i, 6, 1)), i, G.y - 0.1, i + 40);
        }

        stand(THREE.FrontSide);
    };
}());
