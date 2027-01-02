/* The foot of a near tree on a real course (the owner's photos, 2026-12-23):
   a trunk flares into roots, and the turf gives up round it. A broadleaf
   stands in bare soil with chips, twigs and nettles, a pine on an island of
   straw-coloured grass and needles. Three things a tree, in two meshes a cell:
   the patch on the ground, and the flared foot with what grows and lies round
   it. Nothing here is solid: the foot is no wider than what the ball meets
   (physics.isTrunk), bar the root tips, which are flat to the ground.

   Built a cell at a time as the camera comes near, faded out by distance in
   the shader before the cell is left out, and nearer on a lower graphics tier
   (LOD below), so nothing pops. */
(function (G3) {
    'use strict';

    var DW = G3.draw, P = G3.physics;
    var R = DW.R;

    DW.stepRoots = stepRoots;
    DW.buildRoots = buildRoots;
    DW.stemOf = stemOf;

    /* By lodProfile's tier, from the lowest: how far off the foot and the
       ground patch are drawn, and whether twigs, nettles and straw are. */
    var LOD = [
        { foot: 9, ground: 18, extras: false },
        { foot: 15, ground: 30, extras: true },
        { foot: 22, ground: 42, extras: true }
    ];
    var FILM = { foot: 36, ground: 60, extras: true };      // the flyover
    var FADE = 0.7;             // it starts to go at this much of that distance
    var CELL = 16;
    var KEEP = 90;              // a cell this far off is let go of
    var SPOKES = 8;             // of the ground patch
    var RINGS = [1, 0.62, 0.36, 0.19, 0.08, 0];     // up the flare, in parts of its height
    // Where the roots go: turns round the stem, reach past it in stems, half width in radians.
    var ROOTS = [[0.3, 1.35, 0.24], [1.3, 0.7, 0.3], [2.25, 1.5, 0.22], [3.45, 0.95, 0.28], [4.5, 1.45, 0.24], [5.45, 0.8, 0.28]];
    var LOAM = new THREE.Color(0.60, 0.74, 0.74);
    var FURROWS = 0.2;          // how much stem the bark tile goes across
    // Colours are over the bark tile's own average, which is about 0.68.
    var KIND = {
        oak: { tint: [0.42, 0.34, 0.27], spread: 4.6, room: 0.22, tile: 0 },
        pine: { tint: [0.40, 0.31, 0.25], spread: 4.4, room: 0.3, tile: 1 },
        birch: { tint: [0.19, 0.18, 0.168], spread: 4, room: 0.26, tile: 0 }
    };

    /* One sheet of four: soil, straw, the ragged edge both are cut by, bark. */
    var SHEET = 1024, _sheet = null;
    function rng(s) {
        return function () { s = (s + 0x6d2b79f5) >>> 0; var t = Math.imul(s ^ (s >>> 15), s | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    }
    function sheet() {
        if (_sheet) return _sheet;
        var cv = document.createElement('canvas'), S = SHEET / 2, rnd = rng(41), i, k;
        cv.width = cv.height = SHEET;
        var g = G3.paper(cv);
        g.lineCap = 'round';
        function tone(c, d) { return 'rgb(' + c.map(function (v) { return Math.max(0, Math.min(255, Math.round(v * d))); }).join(',') + ')'; }
        function inTile(x, y, draw) {
            g.save();
            g.beginPath(); g.rect(x, y, S, S); g.clip();
            g.translate(x, y);
            draw();
            g.restore();
        }
        function litter(n, cols, len, wide, radial) {
            for (var j = 0; j < n; j++) {
                var x = rnd() * S, y = rnd() * S, a = radial ? Math.atan2(y - S / 2, x - S / 2) + (rnd() - 0.5) * 1.5 : rnd() * 6.283;
                var l = len * (0.4 + rnd());
                g.strokeStyle = tone(cols[Math.floor(rnd() * cols.length)], 0.75 + rnd() * 0.5);
                g.lineWidth = wide * (0.5 + rnd());
                g.beginPath(); g.moveTo(x, y);
                g.quadraticCurveTo(x + Math.cos(a + 0.3) * l * 0.5, y + Math.sin(a + 0.3) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l);
                g.stroke();
            }
        }
        function blots(n, cols, size, alpha) {
            for (var j = 0; j < n; j++) {
                g.globalAlpha = alpha * (0.4 + rnd() * 0.6);
                g.fillStyle = tone(cols[Math.floor(rnd() * cols.length)], 0.8 + rnd() * 0.4);
                g.beginPath(); g.ellipse(rnd() * S, rnd() * S, size * (0.3 + rnd()), size * (0.2 + rnd() * 0.6), rnd() * 3.1, 0, 6.3); g.fill();
            }
            g.globalAlpha = 1;
        }
        // The roots going on over the ground from where the foot leaves them, along the same turns.
        function runners(col) {
            ROOTS.forEach(function (r) {
                var a = r[0], x = S / 2 + Math.cos(a) * S * 0.12, y = S / 2 + Math.sin(a) * S * 0.12, w = 9, n = 13 + Math.round(r[1] * 9);
                for (var j = 0; j < n; j++) {
                    a += (rnd() - 0.5) * 0.62;
                    var x2 = x + Math.cos(a) * 8, y2 = y + Math.sin(a) * 8;
                    g.lineWidth = w + 4; g.strokeStyle = 'rgba(24,15,8,0.3)';
                    g.beginPath(); g.moveTo(x + 2, y + 3); g.lineTo(x2 + 2, y2 + 3); g.stroke();
                    g.lineWidth = w; g.strokeStyle = tone(col, 0.72 + rnd() * 0.3);
                    g.beginPath(); g.moveTo(x, y); g.lineTo(x2, y2); g.stroke();
                    g.lineWidth = w * 0.35; g.strokeStyle = tone(col, 1.05 + rnd() * 0.2);
                    g.beginPath(); g.moveTo(x - 1, y - 2); g.lineTo(x2 - 1, y2 - 2); g.stroke();
                    x = x2; y = y2; w *= 0.92;
                }
            });
        }
        inTile(0, 0, function () {
            g.fillStyle = 'rgb(74,52,34)'; g.fillRect(0, 0, S, S);
            blots(240, [[58, 40, 26], [92, 66, 43], [50, 36, 25], [84, 80, 40]], 34, 0.4);
            litter(3800, [[92, 68, 46], [54, 38, 25], [100, 76, 52], [80, 57, 38], [62, 44, 29]], 5, 1.2);
            runners([68, 53, 39]);
        });
        inTile(S, 0, function () {
            var way = g.createRadialGradient(S / 2, S / 2, S * 0.08, S / 2, S / 2, S * 0.48);
            way.addColorStop(0, 'rgb(86,60,40)'); way.addColorStop(0.5, 'rgb(114,86,56)'); way.addColorStop(1, 'rgb(126,112,66)');
            g.fillStyle = way; g.fillRect(0, 0, S, S);
            blots(160, [[112, 78, 48], [170, 142, 88], [128, 96, 58]], 32, 0.35);
            litter(3600, [[116, 78, 48], [84, 58, 38], [146, 106, 64]], 9, 1.1);
            runners([78, 59, 44]);
            litter(2600, [[168, 142, 90], [150, 124, 76], [186, 162, 108], [122, 118, 58]], 17, 1.1, true);
            for (i = 0; i < 9; i++) {
                // Cones.
                k = [S * (0.2 + rnd() * 0.6), S * (0.2 + rnd() * 0.6)];
                g.fillStyle = 'rgb(62,42,28)'; g.beginPath(); g.ellipse(k[0], k[1], 4, 3, rnd() * 3, 0, 6.3); g.fill();
                g.fillStyle = 'rgb(128,94,64)'; g.beginPath(); g.ellipse(k[0] - 1, k[1] - 1, 2, 1.3, 0, 0, 6.3); g.fill();
            }
        });
        // Bark: long furrows that join and part, lighter ridges between them. Up the stem is up the sheet.
        inTile(S, S, function () {
            g.fillStyle = 'rgb(176,172,166)'; g.fillRect(0, 0, S, S);
            for (i = -1; i < 26; i++) {
                for (var pass = 0; pass < 3; pass++) {
                    var x = i * S / 25 + (rnd() - 0.5) * 8;
                    g.strokeStyle = pass ? tone([214, 208, 198], 0.8 + rnd() * 0.36) : 'rgb(64,56,50)';
                    g.lineWidth = pass ? 2 + rnd() * 3 : 7 + rnd() * 5;
                    if (pass) x += 9 + rnd() * 4;
                    g.beginPath(); g.moveTo(x, -8);
                    for (k = 0; k <= S; k += 22) { x += (rnd() - 0.5) * 11; if (pass && rnd() < 0.24) g.moveTo(x, k); else g.lineTo(x, k); }
                    g.stroke();
                }
            }
            for (i = 0; i < 260; i++) {
                g.strokeStyle = 'rgba(58,50,44,' + (0.3 + rnd() * 0.5) + ')'; g.lineWidth = 1 + rnd() * 2;
                var cx = rnd() * S, cy = rnd() * S;
                g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + 8 + rnd() * 12, cy + (rnd() - 0.5) * 12); g.stroke();
            }
            blots(90, [[196, 204, 184], [210, 212, 200]], 7, 0.5);
        });
        // The edge: high in the middle, broken up by two sizes of blotch, nothing by the rim.
        var N = 128, small = document.createElement('canvas'), grid = [], c;
        small.width = small.height = N;
        var sg = small.getContext('2d'), im = sg.createImageData(N, N);
        for (i = 0; i < 34 * 34; i++) grid.push(rnd());
        var soft = function (u, v) {
            var a = Math.floor(u), b = Math.floor(v), f = u - a, h = v - b;
            f = f * f * (3 - 2 * f); h = h * h * (3 - 2 * h);
            var q = function (m, n) { return grid[(n % 34) * 34 + m % 34]; };
            return (q(a, b) * (1 - f) + q(a + 1, b) * f) * (1 - h) + (q(a, b + 1) * (1 - f) + q(a + 1, b + 1) * f) * h;
        };
        for (i = 0; i < N * N; i++) {
            var ux = (i % N + 0.5) / N, uy = (Math.floor(i / N) + 0.5) / N, d = Math.hypot(ux - 0.5, uy - 0.5) * 2;
            c = 1.2 - d * 1.05 + (soft(ux * 7, uy * 7) - 0.5) * 0.85 + (soft(ux * 32, uy * 32) - 0.5) * 0.6;
            c = Math.max(0, Math.min(1, c)) * Math.max(0, Math.min(1, (0.97 - d) * 7));
            im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = Math.round(c * 255);
            im.data[i * 4 + 3] = 255;
        }
        sg.putImageData(im, 0, 0);
        inTile(0, S, function () { g.drawImage(small, 0, 0, S, S); });
        _sheet = G3.paperTex(cv);
        _sheet.flipY = false;
        _sheet.anisotropy = 4;
        return _sheet;
    }

    /* aBase: where on the ragged edge (ground only), how solid, and what it is:
       0 ground, 1 bark, 2 its own colour and nothing off the sheet. */
    function material(foot) {
        var m = new THREE.MeshLambertMaterial({ map: sheet(), vertexColors: true, transparent: true, depthWrite: foot,
            side: foot ? THREE.DoubleSide : THREE.FrontSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
        var u = m.userData.u = { uBand: { value: new THREE.Vector2(1, 2) }, uClear: { value: new THREE.Vector4(1e6, 1e6, 1e6, 1e6) },
            soilMap: { value: null }, uFine: { value: 0 } };
        m.onBeforeCompile = function (sh) {
            if (foot) DW.peek(sh, true);     // the bark goes see-through with its trunk
            sh.uniforms.uBand = u.uBand;
            sh.uniforms.uClear = u.uClear;
            sh.uniforms.soilMap = u.soilMap;
            sh.uniforms.uFine = u.uFine;
            // A leaf is lit the same from both sides.
            sh.vertexShader = '#undef DOUBLE_SIDED\n' + sh.vertexShader
                .replace('#include <common>', '#include <common>\nattribute vec4 aBase;\nuniform vec2 uBand;\nuniform vec4 uClear;\nvarying vec4 vBase;\nvarying vec4 vOff;\nvarying vec3 vGr;\nvarying float vFade;')
                .replace('#include <project_vertex>', ['#include <project_vertex>',
                    'vBase = aBase;',
                    'vOff = position.xzxz - uClear;',
                    'vGr = position;',
                    'vFade = 1.0 - smoothstep(uBand.x, uBand.y, length(mvPosition.xyz));'].join('\n'));
            sh.fragmentShader = '#undef DOUBLE_SIDED\n' + sh.fragmentShader
                .replace('#include <common>', '#include <common>\nvarying vec4 vBase;\nvarying vec4 vOff;\nvarying vec3 vGr;\nvarying float vFade;\nuniform sampler2D soilMap;\nuniform float uFine;')
                .replace('#include <map_fragment>', [
                    'vec2 bUv = vUv;',
                    // The sheet is spread over metres; the turf's own litter (soilMap) gives it what lies there at its true size.
                    'vec3 bSo = vec3(0.0), bFi = vec3(0.0);',
                    'if (uFine > 0.5 && vBase.w < 1.5) {',
                    '  vec2 bAt = vBase.w < 0.5 ? vGr.xz * 2.9 : (vUv - 0.505) * vec2(3.4, 2.6);',
                    '  bSo = texture2D(soilMap, bAt).rgb - 0.5;',
                    '  bFi = texture2D(soilMap, vBase.w < 0.5 ? mat2(0.80, 0.60, -0.60, 0.80) * vGr.xz * 6.5 : bAt * 2.7 + 0.3).rgb - 0.5;',
                    // Cracks in bark have ragged lips.
                    '  if (vBase.w > 0.5) bUv = clamp(bUv + vec2(bSo.r * 0.015 + bFi.r * 0.012, 0.0), 0.503, 0.997);',
                    '}',
                    'vec3 bTex = texture2D(map, bUv).rgb;',
                    'float bEdge = texture2D(map, vBase.xy).r;',
                    'if (uFine > 0.5 && vBase.w < 0.5) {',
                    '  float bPine = step(0.5, vUv.x);',
                    // Crumbs of soil, or needles lying crossed, each a few centimetres.
                    '  bTex *= mix(vec3(0.84, 0.84, 0.76) * (1.0 + bFi.g * 1.3 + bFi.r * 0.5), vec3(0.84 + bFi.r * 1.7), bPine);',
                    // Leaves blown up against it, thicker towards the grass.
                    '  float bLf = smoothstep(0.0, 0.07, bSo.g - mix(0.42, 0.02, smoothstep(0.95, 0.4, bEdge)) - bPine * 0.16);',
                    '  vec3 bLc = mix(vec3(0.22, 0.155, 0.085), vec3(0.45, 0.345, 0.19), clamp(0.5 + bSo.b * 1.3, 0.0, 1.0));',
                    '  bTex = mix(bTex, bLc * (0.75 + bSo.g * 1.3), bLf);',
                    // Whole right by the stem, or the foot of the bare trunk shows through.
                    '  bEdge += bSo.g * 0.5 + bFi.r * 0.25 + smoothstep(0.22, 0.10, length(fract(vUv * 2.0) - 0.5));',
                    '}',
                    'else if (vBase.w < 1.5) bTex *= 1.0 + bSo.r * 0.75 + bFi.g * 0.7;',
                    'float bA = vBase.z * vFade;',
                    'if (vBase.w > 1.5) bTex = vec3(1.0);',
                    // The ball and the golfer lie and stand in the grass, so it stays round them.
                    'else if (vBase.w < 0.5) bA *= smoothstep(0.3, 0.72, bEdge) * smoothstep(0.03, 0.09, length(vOff.xy)) * smoothstep(0.1, 0.2, length(vOff.zw));',
                    'if (bA < 0.01) discard;',
                    'diffuseColor.rgb *= bTex;',
                    'diffuseColor.a *= bA;'].join('\n'));
        };
        m.customProgramCacheKey = function () { return 'tree-roots3' + (foot ? '-foot2' : ''); };
        return m;
    }

    function Sink() { this.p = []; this.n = []; this.c = []; this.u = []; this.b = []; this.i = []; this.count = 0; }
    Sink.prototype.v = function (x, y, z, nx, ny, nz, c, k, u, v, bx, by, a, w) {
        this.p.push(x, y, z); this.n.push(nx, ny, nz); this.c.push(c[0] * k, c[1] * k, c[2] * k);
        this.u.push(u, v); this.b.push(bx, by, a, w);
        return this.count++;
    };
    Sink.prototype.mesh = function (mat, name, order) {
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2));
        g.setAttribute('aBase', new THREE.Float32BufferAttribute(this.b, 4));
        g.setIndex(this.i);
        g.computeBoundingSphere();
        var m = new THREE.Mesh(g, mat);
        m.name = name; m.receiveShadow = true; m.renderOrder = order; m.matrixAutoUpdate = false;
        m.userData.noSSAO = true;
        return m;
    };

    /* The middle and the radius of a stem at each ring of its model, so the
       foot closes round it whatever way it leans. `geo` starts with the stem
       (render-trees.js, barkTube), `sides` round. */
    function stemOf(geo, sides, m, rings) {
        var q = geo.attributes.position, out = [], v = new THREE.Vector3(), r, k;
        for (r = 0; r < rings; r++) {
            var s = { x: 0, y: 0, z: 0, r: 0 }, first = new THREE.Vector3();
            for (k = 0; k < sides; k++) {
                v.fromBufferAttribute(q, r * sides + k).applyMatrix4(m);
                if (!k) first.copy(v);
                s.x += v.x / sides; s.y += v.y / sides; s.z += v.z / sides;
            }
            s.r = Math.hypot(first.x - s.x, first.z - s.z);
            out.push(s);
        }
        return out;
    }
    function stemAt(stem, y) {
        var i = 0;
        while (i < stem.length - 2 && y > stem[i + 1].y) i++;
        var a = stem[i], b = stem[i + 1], k = (y - a.y) / (b.y - a.y || 1);
        return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, r: Math.max(0.004, a.r + (b.r - a.r) * k) };
    }

    // The lie of the ground round a tree: heights on two rings of spokes, and how far the patch may go.
    function lieOf(t, hole) {
        var top = P.surfaceTop(hole, t.x, t.z);
        if (!top) return null;
        var K = KIND[t.kind], kind = top.pad.kind, s = stemAt(t.stem, top.y), rnd = rng(Math.floor(DW.treeHash(t.x, t.z) * 1e6));
        var L = { y: top.y, r: s.r, yaw: rnd() * 6.283, rnd: rnd, a: [], b: [] }, tries, k;
        var paths = (hole.scenery && hole.scenery.paths) || [];
        var wide = Math.min(1, s.r * K.spread + K.room) * (0.8 + rnd() * 0.5) * (hole.estate ? 1 : 0.72);
        for (tries = 0; tries < 4; tries++, wide *= 0.68) {
            var bad = !!(paths.length && G3.onTrack && G3.onTrack(paths, t.x, t.z, wide * 0.8));
            L.a.length = L.b.length = 0;
            for (k = 0; k < SPOKES && !bad; k++) {
                var an = k / SPOKES * 6.283, c = Math.cos(an) * wide, d = Math.sin(an) * wide;
                var n = P.surfaceUnder(hole, t.x + c / 2, t.z + d / 2, top.y + 0.6), f = P.surfaceUnder(hole, t.x + c, t.z + d, top.y + 0.6);
                if (!n || !f || n.pad.kind !== kind || f.pad.kind !== kind || Math.abs(f.y - top.y) > 0.6 || P.waterAt(hole, t.x + c, t.z + d)) bad = true;
                else { L.a.push(n.y); L.b.push(f.y); }
            }
            if (!bad) break;
        }
        // Nothing to lay it on (the edge of a green, a bank, a road): the foot alone, down to what is there.
        L.wide = tries < 4 && (kind === 'rough' || kind === 'fairway') ? wide : 0;
        if (!L.wide) {
            L.wide0 = Math.max(0.1, s.r * 2.4);
            for (k = 0; k < SPOKES * 2; k++) {
                var ak = k / SPOKES * 6.283, rk = L.wide0 * (k < SPOKES ? 0.5 : 1);
                var g = P.surfaceUnder(hole, t.x + Math.cos(ak) * rk, t.z + Math.sin(ak) * rk, top.y + 0.3);
                (k < SPOKES ? L.a : L.b)[k % SPOKES] = Math.max(top.y - 0.35, g ? g.y : top.y);
            }
        }
        L.up = DW.turfUp(t.x, t.z, DW.grassStyle.height[kind] || 0.01) + 0.010;     // the tips of the grass
        return L;
    }
    function groundAt(L, rho, an) {
        var w = L.wide || L.wide0, q = rho / w * 2, s = ((an / 6.283) % 1 + 1) % 1 * SPOKES, i = Math.floor(s) % SPOKES, f = s - Math.floor(s), j = (i + 1) % SPOKES;
        var a = L.a[i] * (1 - f) + L.a[j] * f, b = L.b[i] * (1 - f) + L.b[j] * f;
        return q < 1 ? L.y + (a - L.y) * q : a + (b - a) * Math.min(1, q - 1);
    }
    // The patch stands on the grass tips, a little prouder by the stem.
    function mound(L, rho) { return L.up + Math.max(0, 1 - rho / (L.wide || 0.3)) * Math.min(0.03, L.r * 0.35); }

    function addGround(G, t, L) {
        if (!L.wide) return;
        var tile = KIND[t.kind].tile, c0 = G.count, c = [1, 1, 1], k, ring, white = 0.92 + L.rnd() * 0.16;
        function put(rho, an, a) {
            var u = 0.25 + Math.cos(an - L.yaw) * rho / L.wide * 0.245, v = 0.25 + Math.sin(an - L.yaw) * rho / L.wide * 0.245;
            G.v(t.x + Math.cos(an) * rho, groundAt(L, rho, an) + mound(L, rho), t.z + Math.sin(an) * rho, 0, 1, 0, c, white, u + tile * 0.5, v, u, v + 0.5, a, 0);
        }
        put(0, 0, 1);
        for (ring = 1; ring <= 2; ring++) for (k = 0; k < SPOKES; k++) put(L.wide * ring / 2, k / SPOKES * 6.283, 1);
        for (k = 0; k < SPOKES; k++) {
            var n = (k + 1) % SPOKES, a = c0 + 1 + k, b = c0 + 1 + n, d = a + SPOKES, e = b + SPOKES;
            G.i.push(c0, b, a, a, b, e, a, e, d);
        }
    }

    function addFoot(G, t, L, hole) {
        var K = KIND[t.kind], r = L.r, high = Math.min(0.75, r * 8), flare = r * 2.6, turns = [], i, k;
        // A row of points on each root's back and one either side of it.
        ROOTS.forEach(function (q) { turns.push(q[0] - q[2] * 1.5, q[0], q[0] + q[2] * 1.5); });
        turns.sort(function (a, b) { return a - b; });
        // The bark turns back on itself six times round, so its furrows are as wide on a thin stem as on a stout one.
        var bark = Math.max(0.2, Math.min(1, r * 6.283 / 6 / FURROWS));
        var n = turns.length, c0 = G.count, thick = 0.8 + L.rnd() * 0.45, moss = L.rnd() * 6.283;
        var reach = turns.map(function (an) {
            return ROOTS.reduce(function (o, q) {
                var d = Math.abs(an - q[0]); d = Math.min(d, 6.283 - d) / q[2];
                return o + q[1] * thick * Math.exp(-d * d * 1.6);
            }, 0.12);
        });
        // Rings evenly up the stem over the flare, close together in it.
        var ys = [high, (high + flare) / 2, flare].concat(RINGS.slice(1).map(function (q) { return q * flare; }));
        ys.forEach(function (y, row) {
            var s = stemAt(t.stem, L.y + y), f = Math.max(0, 1 - y / flare), out = Math.pow(f, 2.3);
            for (k = 0; k <= n; k++) {
                var q = k % n, an = turns[q] + L.yaw, rad = s.r * 1.035 + r * reach[q] * out;
                var px = s.x + Math.cos(an) * rad, pz = s.z + Math.sin(an) * rad, base = L.y;
                if (f > 0) base += (groundAt(L, rad, an) + mound(L, rad) - L.y) * f;
                // Down through the grass on a made-up course, or the bare trunk shows under it as a second stump.
                if (row === ys.length - 1) base -= hole.estate ? 0.03 : L.up + 0.03;
                // The slope of the flare and the turn of the roots, near enough.
                var side = (reach[(q + 1) % n] - reach[(q + n - 1) % n]) * out * 0.8, ny = 1.6 * reach[q] * Math.pow(f, 1.3);
                var nx = Math.cos(an) + Math.sin(an) * side, nz = Math.sin(an) - Math.cos(an) * side, l = Math.hypot(nx, ny, nz);
                var deep = 1 - f * 0.42 * (1 - Math.min(1, reach[q] / 1.1)), green = t.kind === 'pine' ? 0 : Math.max(0, Math.cos(an - moss)) * Math.min(1, f * 1.6) * 0.4;
                var col = [K.tint[0] * (1 - green * 0.45) , K.tint[1] * (1 + green * 0.25), K.tint[2] * (1 - green * 0.5)];
                var u = (1 - Math.abs((k / n * 6) % 2 - 1)) * bark;
                G.v(px, base + y, pz, nx / l, ny / l, nz / l, col, 1.42 * deep * (0.94 + 0.06 * f),
                    0.505 + u * 0.49, 0.505 + (1 - Math.min(1, y / high)) * 0.49, 0, 0, row ? 1 : 0, 1);
            }
        });
        for (i = 0; i < ys.length - 1; i++) for (k = 0; k < n; k++) {
            var a = c0 + i * (n + 1) + k, b = a + n + 1;
            G.i.push(a, a + 1, b + 1, a, b + 1, b);
        }
    }

    var STRAW = [[0.62, 0.50, 0.28], [0.54, 0.42, 0.23], [0.68, 0.57, 0.36], [0.42, 0.43, 0.20]];
    var NETTLE = [[0.13, 0.235, 0.075], [0.175, 0.29, 0.095], [0.10, 0.185, 0.065]];
    var TWIG = [0.27, 0.205, 0.14];
    function addExtras(G, t, L) {
        if (!L.wide) return;
        var rnd = L.rnd, w = L.wide, foot = L.r * 1.3, i, j;
        function spot(from, to) {
            var an = rnd() * 6.283, rho = foot + (w - foot) * (from + (to - from) * rnd());
            return { x: t.x + Math.cos(an) * rho, z: t.z + Math.sin(an) * rho, y: groundAt(L, rho, an) + mound(L, rho), an: an, rho: rho };
        }
        function blade(p, h, wide, lean, c) {
            var a = rnd() * 6.283, dx = Math.cos(a) * wide / 2, dz = Math.sin(a) * wide / 2, b = rnd() * 6.283;
            var k = G.v(p.x - dx, p.y - 0.01, p.z - dz, 0, 1, 0, c, 0.62, 0, 0, 0, 0, 1, 2);
            G.v(p.x + dx, p.y - 0.01, p.z + dz, 0, 1, 0, c, 0.62, 0, 0, 0, 0, 1, 2);
            G.v(p.x + Math.cos(b) * lean, p.y + h, p.z + Math.sin(b) * lean, 0, 1, 0, c, 1.15, 0, 0, 0, 0, 1, 2);
            G.i.push(k, k + 1, k + 2);
        }
        function leaf(x, y, z, a, len, c) {
            var ca = Math.cos(a), sa = Math.sin(a), k = G.count, h = len * 0.36;
            G.v(x, y, z, 0, 1, 0, c, 0.7, 0, 0, 0, 0, 1, 2);
            G.v(x + ca * len * 0.45 - sa * h, y + len * 0.22, z + sa * len * 0.45 + ca * h, 0, 1, 0, c, 1, 0, 0, 0, 0, 1, 2);
            G.v(x + ca * len, y + len * 0.05, z + sa * len, 0, 1, 0, c, 1.15, 0, 0, 0, 0, 1, 2);
            G.v(x + ca * len * 0.45 + sa * h, y + len * 0.22, z + sa * len * 0.45 - ca * h, 0, 1, 0, c, 1, 0, 0, 0, 0, 1, 2);
            G.i.push(k, k + 1, k + 2, k, k + 2, k + 3);
        }
        function twig(p, len) {
            var a = rnd() * 6.283, x = p.x, z = p.z, y = p.y + 0.001, half = 0.0019, k = G.count, c = TWIG;
            for (j = 0; j < 4; j++) {
                G.v(x - Math.sin(a) * half, y, z + Math.cos(a) * half, 0, 1, 0, c, 0.75, 0, 0, 0, 0, 1, 2);
                G.v(x + Math.sin(a) * half, y + 0.004, z - Math.cos(a) * half, 0, 1, 0, c, 1.2, 0, 0, 0, 0, 1, 2);
                if (j) G.i.push(k + j * 2 - 2, k + j * 2 - 1, k + j * 2 + 1, k + j * 2 - 2, k + j * 2 + 1, k + j * 2);
                a += (rnd() - 0.5) * 0.9; half *= 0.75; y += j === 1 ? 0.004 : -0.002;
                x += Math.cos(a) * len / 3; z += Math.sin(a) * len / 3;
            }
        }
        if (t.kind === 'pine') {
            // Unmown grass gone to straw, in tufts, thicker towards the edge of the island.
            for (i = 0; i < 9; i++) {
                var p = spot(0.15, 0.8), c = STRAW[Math.floor(rnd() * STRAW.length)], tall = 0.03 + rnd() * 0.05;
                for (j = 0; j < 5; j++) blade({ x: p.x + (rnd() - 0.5) * 0.03, y: p.y, z: p.z + (rnd() - 0.5) * 0.03 }, tall * (0.5 + rnd() * 0.7), 0.0045, tall * 0.7, c);
            }
            twig(spot(0.1, 0.5), 0.16);
            if (rnd() < 0.2 && w > 0.4) {
                // A young birch or rowan come up beside it, where no mower goes.
                var q = spot(0.05, 0.25), up = 0.22 + rnd() * 0.16;
                blade(q, up, 0.012, 0.02, TWIG);
                for (i = 0; i < 16; i++) {
                    var at = 0.25 + 0.75 * i / 16, out = (1.1 - at) * 0.07;
                    var sa = rnd() * 6.283;
                    leaf(q.x + Math.cos(sa) * out, q.y + up * at, q.z + Math.sin(sa) * out, sa, 0.045, NETTLE[1]);
                }
            }
            return;
        }
        for (i = 0; i < 3; i++) twig(spot(0.15, 0.7), 0.12 + rnd() * 0.14);
        for (i = 0; i < 12; i++) blade(spot(0.3, 0.7), 0.025 + rnd() * 0.03, 0.0035, 0.025, NETTLE[1]);
        if (rnd() < 0.55) for (i = 0; i < 2; i++) {
            var m = spot(0, 0.3);
            for (j = 0; j < 20; j++) {
                var na = j * 2.4 + rnd(), nr = 0.05 * Math.sqrt(j / 20), lift = 0.008 + (1 - j / 20) * 0.045 * (0.6 + 0.4 * rnd());
                leaf(m.x + Math.cos(na) * nr, m.y + lift, m.z + Math.sin(na) * nr, na, 0.016 + rnd() * 0.01, NETTLE[j % 3]);
            }
        }
    }

    // With the scene, before anything is compiled, so its program is ready with the rest.
    function buildRoots(scene) {
        if (R.roots) return;
        var F = R.roots = { ground: material(false), foot: material(true), group: new THREE.Group(), cells: null, stems: null, reach: null };
        F.group.name = 'tree-roots';
        [F.ground, F.foot].forEach(function (mat) {
            var G = new Sink();
            for (var k = 0; k < 3; k++) G.v(k * 0.01, -500, (k % 2) * 0.01, 0, 1, 0, [1, 1, 1], 1, 0, 0, 0, 0, 1, 0);
            G.i.push(0, 1, 2);
            F.group.add(G.mesh(mat, 'tree-roots', -3));
        });
        scene.add(F.group);
    }

    var _m = new THREE.Matrix4(), SLICE = 2.5;       // ms of a frame spent on trees coming near
    // Every trunk of the hole by the cell it stands in.
    function cellsOf() {
        var cells = {}, list = (R.stems || []).slice();
        [[R.pineLOD, 'pine', 6], [R.birchLOD, 'birch', 7]].forEach(function (k) {
            if (k[0]) k[0].items.forEach(function (t) {
                if (!t.far) list.push({ x: t.x, z: t.z, kind: k[1], geo: (t.v ? k[0].t0b : k[0].t0a).geometry, sides: k[2], m: t.mT });
            });
        });
        list.forEach(function (t) {
            var i = Math.floor(t.x / CELL), j = Math.floor(t.z / CELL), key = i + ',' + j;
            (cells[key] || (cells[key] = { x: (i + 0.5) * CELL, z: (j + 0.5) * CELL, list: [], ground: null, foot: null, lies: null, laid: false, done: false })).list.push(t);
        });
        return Object.keys(cells).map(function (k) { return cells[k]; });
    }

    /* A cell in steps, so a thick wood is no hitch: the lie of the ground for a
       few trees a frame (`until`, the clock's), then the patches, then the feet
       once the camera is near enough to see them. */
    function build(F, c, hole, until) {
        var G, bare, i;
        if (!c.lies) c.lies = [];
        while (c.lies.length < c.list.length) {
            var t = c.list[c.lies.length];
            if (!t.stem) t.stem = stemOf(t.geo, t.sides, _m.fromArray(t.m), 3);
            c.lies.push(lieOf(t, hole));
            if (performance.now() > until) return;
        }
        G = new Sink();
        if (!c.laid) {
            for (i = 0; i < c.list.length; i++) if (c.lies[i]) addGround(G, c.list[i], c.lies[i]);
            if (G.count) F.group.add(c.ground = G.mesh(F.ground, 'tree-ground', -3));
            c.laid = true;
            return;
        }
        for (i = 0; i < c.list.length; i++) if (c.lies[i]) addFoot(G, c.list[i], c.lies[i], hole);
        // The twigs and leaves last, so a low tier leaves them off the end.
        bare = G.i.length;
        for (i = 0; i < c.list.length; i++) if (c.lies[i]) addExtras(G, c.list[i], c.lies[i]);
        if (G.count) { F.group.add(c.foot = G.mesh(F.foot, 'tree-foot', -0.5)); c.bare = bare; }
        c.done = true; c.lies = null;
    }
    function letGo(F, c) {
        [c.ground, c.foot].forEach(function (m) { if (m) { F.group.remove(m); m.geometry.dispose(); } });
        c.ground = c.foot = c.lies = null; c.done = c.laid = false;
    }

    /* What the flyover is about to see, laid while its first picture is still
       faded over: nearest first, for as long as AHEAD milliseconds. The rest
       comes a slice a frame, and is laid before the camera is near enough. */
    var AHEAD = 260;
    DW.layAhead = function (cells, reach, off, middle, size, lay) {
        var until = performance.now() + AHEAD, todo = [];
        cells.forEach(function (c) {
            var d, m;
            if (c.done || (d = off(c)) > reach) return;
            m = middle(c);
            if (DW.inFront(m[0], m[1], size)) todo.push([d, c]);
        });
        todo.sort(function (a, b) { return a[0] - b[0]; });
        for (var i = 0; i < todo.length; i++) {
            for (var n = 0; n < 50 && !todo[i][1].done; n++) {
                if (performance.now() > until) return;
                lay(todo[i][1], until);
            }
        }
    };
    // Whether any of a cell this wide is on the side the camera looks to.
    DW.inFront = function (x, z, size) {
        var e = R.camera.matrixWorld.elements, p = R.camera.position;
        return (x - p.x) * -e[8] + (z - p.z) * -e[10] > -size;
    };

    /* Every frame, with the shade at their feet (render-figure.js). The trees
       of a real course are one set for all its holes, so what is built stays
       from hole to hole. */
    function stepRoots(on, hole, dt, ball, man) {
        var F = R.roots;
        if (!F) return;
        F.group.visible = on;
        if (!on) return;
        var first = !F.cells || F.stems !== R.stems || F.pines !== R.pineLOD || F.pads !== hole.pads;
        if (first) {
            if (F.cells) F.cells.forEach(function (c) { letGo(F, c); });
            F.stems = R.stems; F.pines = R.pineLOD; F.pads = hole.pads;
            F.cells = cellsOf();
        }
        var prof = DW.lodProfile(), film = !!prof.film, cut = film !== !!F.film;
        var L = film ? FILM : LOD[prof.tier], cam = R.camera.position, side = CELL * 0.71, next = null, near = 1e9;
        // A change of tier draws in or out over a second, the flyover's at its cuts.
        F.film = film;
        var k = first || cut || !F.reach ? 1 : 1 - Math.exp(-3 * (dt || 0));
        F.reach = F.reach || { foot: 0, ground: 0 };
        F.reach.foot += (L.foot - F.reach.foot) * k;
        F.reach.ground += (L.ground - F.reach.ground) * k;
        F.foot.userData.u.uBand.value.set(F.reach.foot * FADE, F.reach.foot);
        F.ground.userData.u.uBand.value.set(F.reach.ground * FADE, F.reach.ground);
        F.ground.userData.u.uClear.value.set(ball ? ball.x : 1e6, ball ? ball.z : 1e6, man ? man.x : 1e6, man ? man.z : 1e6);
        var rich = !!(DW.rich && DW.rich());
        [F.foot, F.ground].forEach(function (m) {
            m.userData.u.uFine.value = rich ? 1 : 0;
            m.userData.u.soilMap.value = rich ? DW.soilMap().value : null;
        });
        var damp = 1 - (R.weather ? R.weather.wet || 0 : 0) * 0.22;
        F.foot.color.setScalar(damp); F.ground.color.setScalar(damp);
        // A made-up course's grass is a purer green, and by it this soil was brick red and the roots pale.
        if (!hole.estate) { F.ground.color.multiply(LOAM); F.foot.color.multiplyScalar(0.74); }
        // Before it sets off, the trees it is about to see; and the tee's at the other cut.
        if (cut || film && first) DW.layAhead(F.cells, F.reach.ground + 6, function (c) { return Math.hypot(c.x - cam.x, c.z - cam.z) - side; },
            function (c) { return [c.x, c.z]; }, CELL, function (c, until) { build(F, c, hole, until); });
        var shot = !film && DW.shotForecast ? DW.shotForecast(hole) : null;
        var shotNext = null, shotNear = 1e9, sKeep = F.reach.ground + 6 + CELL;
        F.cells.forEach(function (c) {
            var d = Math.hypot(c.x - cam.x, c.z - cam.z) - side;
            var need = (c.laid ? F.reach.foot : F.reach.ground) + 6;
            if (!c.done) {
                if (d < need && d < near && (!film || DW.inFront(c.x, c.z, CELL))) { near = d; next = c; }
            }
            var sOff = shot && DW.shotNear(shot, c.x, c.z, sKeep + side) ? Math.max(0, DW.shotPathDist(shot, c.x, c.z) - side) : Infinity;
            if (shot && !c.done && sOff < need) {
                var score = sOff + 0.15 * Math.hypot(c.x - shot.x, c.z - shot.z);
                if (score < shotNear) { shotNear = score; shotNext = c; }
            }
            if (!film && d > KEEP && (!shot || sOff > sKeep) && (c.done || c.lies)) letGo(F, c);
            syncRootCell(F, c, cam, L);
        });
        if (shotNext && (!next || near > 10)) next = shotNext;
        if (next) {
            build(F, next, hole, performance.now() + (film ? SLICE * 2 : SLICE));
            syncRootCell(F, next, cam, L);
        }
    }
    function syncRootCell(F, c, cam, L) {
        if (c.ground) c.ground.visible = seen(c.ground, cam, F.reach.ground);
        if (c.foot) {
            c.foot.visible = seen(c.foot, cam, F.reach.foot);
            c.foot.geometry.setDrawRange(0, L.extras ? Infinity : c.bare);
        }
    }
    function seen(m, cam, reach) {
        var b = m.geometry.boundingSphere;
        return b.center.distanceTo(cam) < reach + b.radius;
    }
})(window.G3);
