/* The things on a golf course that are not the golf course: the dressing the
   long holes are given (courses.dress) and the life that moves through them.

   Two halves, and they are kept apart for the same reason the bag is kept out
   of render.js: neither is the hole, nothing in either has ever been heard of
   by physics.js, and render.js is the file that has to stay readable about the
   things the ball does touch.

   - **The dressing** is built once per hole and never moves. Every piece of it
     — every flower in every patch, every shrub, the cart, the markers, the
     washer, the rakes — goes into *one* mesh with the colour carried per
     vertex, which is one draw call for a hole's worth of props. A phone pays
     for draw calls long before it pays for triangles, and three hundred
     flowers as three hundred meshes would be the most expensive thing on the
     screen.
   - **The life** is a handful of things that do move — a flock overhead,
     ducks on a pond, butterflies over the flowers — each a small group
     stepped every frame off the clock and the wind the rest of the scene
     already uses. None of it touches the ground the ball plays, and none of
     it is there on a mini golf lane: that is a model on a table, and birds
     circling a table are a mobile.

   Everything is added to the hole's group, so render.js's disposeGroup takes
   it away with the hole: the geometry, and the per-hole materials with it. */
window.G3 = window.G3 || {};

(function (G3) {
    'use strict';

    var P = G3.physics;
    var L = G3.life = {};
    var live = { birds: [], ducks: [], flies: [] };

    /* Each course's own colours for what grows on it. Three flower palettes a
       theme (a patch picks one by its variant), three tones of scrub, and the
       birds: a links course is gulls, everywhere else is something dark. The
       hexes go in as the rest of the palette does — sRGB handed over as linear,
       see README → "Light" — so they sit in the same light as the grass. */
    var LOOK = {
        parkland: {
            flowers: [[0xfbf8ee, 0xf4d03f], [0xf4d03f, 0xe8a33d], [0xee9bbd, 0xb7a2e0]],
            scrub: [0x3f7d34, 0x4c8b3b, 0x356c2f], bird: 0x26262e, gull: false,
            fescue: [0x587f39, 0x6a8e42, 0x7b9a4b]
        },
        autumn: {
            flowers: [[0xf2c14e, 0xe8892c], [0xd9542b, 0xf2c14e], [0xb7a2e0, 0xf4efe2]],
            scrub: [0x8a6a2a, 0x9a4a22, 0x6b6a30], bird: 0x26262e, gull: false,
            fescue: [0xa98540, 0xb87838, 0x907b3c]
        },
        spring: {
            flowers: [[0xf4f0fa, 0xf4d03f], [0xe8579a, 0xf7c4da], [0xf4d03f, 0xb7a2e0]],
            scrub: [0x4c8b3b, 0x5f9e45, 0x3f7d34], bird: 0x26262e, gull: false,
            fescue: [0x5e8b3e, 0x729c4a, 0x86a955]
        },
        hakone: {
            flowers: [[0xf7f5ee, 0xf0c24b], [0xd44a2a, 0xf7f5ee], [0xe8a848, 0xc93b28]],
            scrub: [0x264d32, 0x345e3b, 0x8f3422], bird: 0x1e2128, gull: false, stone: 0x6f747a,
            fescue: [0x6e854e, 0x8f8a52, 0xb5a66e]
        },
        links: {
            flowers: [[0xf2a7c6, 0xfbf3f7], [0xf6d743, 0xfffbe6], [0xb9a4e2, 0xf2a7c6]],
            scrub: [0x687d3a, 0x7a8d46, 0x5a6e34], bird: 0xf1f1ee, gull: true, gorse: true, stone: 0x9a978c,
            fescue: [0xc9b46e, 0xb6a25c, 0xd8c682]
        },
        nordic: {
            flowers: [[0xf4f4f8, 0xf4d03f], [0x8aa8e0, 0xf4f4f8], [0xf2a7c6, 0xf4f4f8]],
            scrub: [0x3f5a3a, 0x4a643f, 0x55703f], bird: 0xf1f1ee, gull: true, stone: 0x9a978c,
            fescue: [0xc9b46e, 0xa9a058, 0xd8c98a]
        },
        falsterbo: {
            flowers: [[0xf4f4f8, 0xf4d03f], [0xf2a7c6, 0xfbf3f7], [0x9fb4e0, 0xf4f4f8]],
            scrub: [0x5a6b3c, 0x6f7a44, 0x4e6035], bird: 0xf1f1ee, gull: true, stone: 0xa8a48f,
            fescue: [0xd2c07c, 0xbba964, 0xe0d197]
        },
        tylosand: {
            flowers: [[0xb58ab0, 0xd0a8c8], [0xf4f2e8, 0xe8c84a], [0xa876aa, 0xc29ac4]],
            scrub: [0x3f5530, 0x4c6238, 0x344829], bird: 0xf1f1ee, gull: true, stone: 0x8f8d82,
            fescue: [0xb4a464, 0x9b9050, 0xc5b77a]
        },
        skane: {
            flowers: [[0xf4f4f8, 0xf4d03f], [0xf2c230, 0xfff3c4], [0xe9a7bd, 0xfbf3f7]],
            scrub: [0x47702f, 0x55803a, 0x3c6229], bird: 0x26282e, gull: false, stone: 0x97958a,
            fescue: [0xc4b872, 0xa8a45c, 0xd4c98a]
        },
        ostgota: {
            flowers: [[0xf4f4f8, 0xf4d03f], [0xa876aa, 0xc29ac4], [0xf2c230, 0xfff3c4]],
            scrub: [0x47682f, 0x567538, 0x3c5a2b], bird: 0x26282e, gull: false, stone: 0x97958a,
            fescue: [0xc4b270, 0xa99c58, 0xd4c588]
        },
        landeryd: {
            flowers: [[0xf4f4f8, 0xf4d03f], [0xa876aa, 0xc29ac4], [0xf2c230, 0xfff3c4]],
            scrub: [0x47682f, 0x567538, 0x3c5a2b], bird: 0x26282e, gull: false, stone: 0x97958a,
            fescue: [0xc4b270, 0xa99c58, 0xd4c588]
        },
        bjare: {
            flowers: [[0xb58ab0, 0xd0a8c8], [0xf4f4f8, 0xf4d03f], [0xa876aa, 0xc29ac4]],
            scrub: [0x566b3a, 0x6a4d68, 0x4a5d32], bird: 0x26282e, gull: false, stone: 0x9d9a8e,
            fescue: [0xc9b46e, 0xafa35c, 0xd8c98a]
        },
        sveg: {
            flowers: [[0xf4f2e8, 0xe8c84a], [0xa876aa, 0xc29ac4], [0xf4f2e8, 0xdca0b8]],
            scrub: [0x3b5426, 0x4b622e, 0x324820], bird: 0x26282e, gull: false, stone: 0x868881,
            fescue: [0xb4a464, 0x9b9050, 0xc5b77a]
        },
        heath: {
            flowers: [[0x9a5bb3, 0xc49bd6], [0xf1c40f, 0xe0ac12], [0xc49bd6, 0xf1c40f]],
            scrub: [0x4b5f2f, 0x5b6c31, 0x405429], bird: 0x2a2a30, gull: false, gorse: true, stone: 0x7e7884,
            fescue: [0x8c7b48, 0x7d6a46, 0x9e8954]
        },
        alpine: {
            flowers: [[0xf4f6fc, 0x72a4e8], [0xf4d03f, 0xf4f6fc], [0xc59be6, 0xf4f6fc]],
            scrub: [0x385e38, 0x466d40, 0x2f5232], bird: 0x26262e, gull: false, stone: 0x8e939a,
            fescue: [0x678546, 0x789452, 0x8a9f5e]
        },
        canyon: {
            flowers: [[0xe5533f, 0xf3a03b], [0xf2c94c, 0xe67e22], [0xd35f1f, 0xf6cfa8]],
            scrub: [0x8b9a6c, 0x9ba67b, 0x7b8a5f], bird: 0x3a2b24, gull: false,
            fescue: [0xb99e63, 0xa68952, 0xc9b074]
        },
        mere: {
            flowers: [[0xf4f2e8, 0xf1c40f], [0x8f7fc6, 0xd9d2f5], [0xf4f2e8, 0xc59be6]],
            scrub: [0x4a6332, 0x587238, 0x3d5530], bird: 0x26262e, gull: false, stone: 0x9a9484,
            fescue: [0xb0a062, 0x978a50, 0xc2b476]
        },
        hoodoo: {
            flowers: [[0xf2709c, 0xfbd3e0], [0xf7d154, 0xfff1c2], [0x8f7fd6, 0xd9d2f5]],
            scrub: [0x7f9a6a, 0x93a87a, 0x6e8a5c], bird: 0x3a2b24, gull: false,
            fescue: [0xd0b478, 0xbd9e62, 0xdfc68c]
        }
    };
    var STEM = 0x4d8a36, WOOD = 0x8a6440, DARK = 0x2e3236, WHITE = 0xf2f2ee;
    var MARKER = [0xd9342b, 0xf2f2ee, 0x2f6fd1, 0xf2c230, 0xf2c230, 0x7a1209];   // 3: yellow; 4, 5: Sveg's wooden bears, yellow and red

    // Grass is not paint — it has height, and anything meant to be seen
    // standing in it has to stand above it (render.js, SHELL_HEIGHT).
    var MAT = { fairway: 0.165, rough: 0.26, green: 0.115 };

    function lookFor(name) { return LOOK[name] || LOOK[(G3.THEMES[name] || {}).kin] || LOOK.parkland; }

    /* Who is heard in a theme (audio.js → sing): gulls by the sea, songbirds
       where there is grass and daylight, nobody indoors or on bare rock. */
    var SEA = { seaside: 1, lagoon: 1, galleon: 1 };
    var SILENT = { quarry: 1, volcano: 1, arcade: 1, clockwork: 1, belfry: 1, fairground: 1, icehouse: 1, canyon: 1, hoodoo: 1,
        dream: 1, lunar: 1, midnight: 1, chess: 1, clouds: 1 };
    L.sings = function (name) {
        var t = G3.THEMES[name];
        if (!t || t.birds === false || SILENT[name]) return null;
        return SEA[name] || lookFor(name).gull ? 'gull' : 'song';
    };

    // A small seeded generator, so a patch of flowers is the same patch on
    // every load. Same shape as the one courses.js uses.
    function seeded(seed) {
        var s = (seed >>> 0) || 1;
        return function () {
            s = (s + 0x6d2b79f5) >>> 0;
            var t = s;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    /* ── one mesh for a hole's worth of props ──────────────────────────── */

    var T = null;           // the shapes everything is built from, made once
    function templates() {
        if (T) return T;
        /* Flowers are the many thing here — a couple of hundred to a hole —
           so theirs are the cheapest shapes that still read: a three-sided
           open stem and an eight-faced head. Twenty-odd triangles a flower
           rather than the hundred a capped cylinder and an icosahedron cost. */
        T = {
            blob: new THREE.IcosahedronGeometry(1, 0),
            ball: new THREE.IcosahedronGeometry(1, 1),
            round: new THREE.IcosahedronGeometry(1, 2),
            tuft: new THREE.SphereGeometry(1, 5, 3).toNonIndexed(),
            box: new THREE.BoxGeometry(1, 1, 1).toNonIndexed(),
            post: new THREE.CylinderGeometry(1, 1, 1, 6).toNonIndexed(),
            stem: new THREE.CylinderGeometry(1, 1, 1, 3, 1, true).toNonIndexed(),
            pole: new THREE.CylinderGeometry(1, 1, 1, 5, 1, true).toNonIndexed(),
            head: new THREE.OctahedronGeometry(1, 0),
            wheel: new THREE.CylinderGeometry(1, 1, 1, 10).toNonIndexed()
        };
        T.wisp = wispGeo();
        T.petals = petalGeo();
        /* A meadow's, on the made-up long courses, where one stands beside the
           ball (petals: count, half width, where it is widest, cup, how far
           each second one is shaded). */
        T.daisy = headGeo(11, 0.13, 0.72, 0.10, 0.80, 0.26);
        T.cup = headGeo(5, 0.46, 0.66, 0.62, 0.86, 0.10);
        T.tuft5 = headGeo(9, 0.24, 0.60, 0.42, 0.72, 0.12);
        T.eye = eyeGeo();
        T.stalk = stalkGeo();
        T.stones = [11, 23, 37, 51, 67].map(function (seed) { return stoneGeo(seed); });
        return T;
    }

    /* Five blades of long grass from one root, a unit tall and reaching a
       unit out: flat, pointed, seen from both sides, dark at the foot. Lit
       from above all over, or each blade is a plank with a lit side. */
    function wispGeo() {
        var pos = [], nor = [], col = [], k, a, c, s, w = 0.13, out, up, tri, j;
        for (k = 0; k < 5; k++) {
            a = k * 2.513 + 0.4; c = Math.cos(a); s = Math.sin(a);
            out = 0.35 + 0.65 * ((k * 0.618) % 1); up = 1 - 0.38 * ((k * 0.382) % 1);
            tri = [[c * 0.12 - s * w, 0, s * 0.12 + c * w], [c * 0.12 + s * w, 0, s * 0.12 - c * w], [c * out, up, s * out]];
            [0, 1, 2, 1, 0, 2].forEach(function (v) {
                for (j = 0; j < 3; j++) { pos.push(tri[v][j]); col.push(v === 2 ? 1.08 : 0.55); }
                nor.push(c * 0.3, 0.9, s * 0.3);
            });
        }
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        return g;
    }

    /* A flower: four petals open round a dark eye, a unit from the eye to a
       tip, seen from above and below. As many triangles as the lozenge it took
       over from, which on a stem was a toadstool. */
    function petalGeo() {
        var pos = [], nor = [], col = [], k, j, tri;
        function at(a, r, y) { return [Math.cos(a) * r, y, Math.sin(a) * r]; }
        for (k = 0; k < 4; k++) {
            var a = k * Math.PI * 0.5;
            tri = [at(a, 0.1, -0.5), at(a - 0.62, 1, 0.5), at(a + 0.62, 1, 0.5)];
            [0, 2, 1, 0, 1, 2].forEach(function (v) {
                for (j = 0; j < 3; j++) { pos.push(tri[v][j]); col.push(v ? 1.05 : 0.45); }
                nor.push(0, 1, 0);
            });
        }
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        return g;
    }

    function shapeOf(pos, nor, col) {
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        return g;
    }
    /* A flower head a unit from the eye to a tip: `n` petals, each a narrow root,
       a shoulder `w` either side at `wide`, and a tip, curving up to `cup`. Every
       second one a shade darker and lower, or they run together into a disc. */
    function headGeo(n, w, wide, cup, shade, root) {
        var pos = [], nor = [], col = [], k, j;
        for (k = 0; k < n; k++) {
            var a = k / n * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), tone = k % 2 ? shade : 1, drop = k % 2 ? -0.05 : 0, long = 0.92 + 0.08 * ((k * 0.618) % 1);
            var pt = function (r, side, y) { return [c * r * long - s * side, y + drop, s * r * long + c * side]; };
            var v = [pt(root * 0.5, 0, 0), pt(wide, -w, cup * 0.62), pt(1, -w * 0.34, cup), pt(1, w * 0.34, cup), pt(wide, w, cup * 0.62)], t = [0.55, 0.92, 1.04, 1.04, 0.92];
            [[0, 2, 1], [0, 3, 2], [0, 4, 3], [0, 1, 2], [0, 2, 3], [0, 3, 4]].forEach(function (f, side) {
                f.forEach(function (i) {
                    for (j = 0; j < 3; j++) { pos.push(v[i][j]); col.push(t[i] * tone * (side < 3 ? 1 : 0.78)); }
                    nor.push(c * -0.25, 0.94, s * -0.25);
                });
            });
        }
        return shapeOf(pos, nor, col);
    }
    // The eye: a low dome, darker round its rim.
    function eyeGeo() {
        var pos = [], nor = [], col = [], k;
        for (k = 0; k < 6; k++) {
            var a = k * 1.0472, b = a + 1.0472;
            pos.push(0, 1, 0, Math.cos(b), 0, Math.sin(b), Math.cos(a), 0, Math.sin(a));
            nor.push(0, 1, 0, Math.cos(b) * 0.5, 0.8, Math.sin(b) * 0.5, Math.cos(a) * 0.5, 0.8, Math.sin(a) * 0.5);
            col.push(1.05, 1.05, 1.05, 0.7, 0.62, 0.6, 0.7, 0.62, 0.6);
        }
        return shapeOf(pos, nor, col);
    }
    // A stalk from its root up, thinner at the top and dark at the foot.
    function stalkGeo() {
        var pos = [], nor = [], col = [], k;
        for (k = 0; k < 3; k++) {
            var a = k * 2.0944, b = a + 2.0944, A = [Math.cos(a), Math.sin(a)], B = [Math.cos(b), Math.sin(b)];
            [[A, 0], [B, 1], [B, 0], [A, 0], [A, 1], [B, 1]].forEach(function (v) {
                var t = v[1] ? 0.6 : 1, l = v[1] ? 1.05 : 0.5;
                pos.push(v[0][0] * t, v[1], v[0][1] * t); nor.push(v[0][0] * 0.6, 0.8, v[0][1] * 0.6); col.push(l, l, l);
            });
        }
        return shapeOf(pos, nor, col);
    }

    /* A fieldstone, unit-sized: an icosphere squared off (a superellipsoid, so
       it has faces and corners rather than being a ball), its top flattened
       and its vertices shaken — the same shake for every vertex at the same
       place, so no seam opens. Its facets run into each other and its underside
       is dark, or a wall of them was folded paper. */
    function stoneGeo(seed) {
        var g = new THREE.IcosahedronGeometry(1, 1), pa = g.attributes.position;
        var rnd = seeded(seed), shake = {}, i, x, y, z, l, key, r;
        function sq(v) { return (v < 0 ? -1 : 1) * Math.pow(Math.abs(v), 0.7); }
        for (i = 0; i < pa.count; i++) {
            x = pa.getX(i); y = pa.getY(i); z = pa.getZ(i);
            l = Math.sqrt(x * x + y * y + z * z) || 1;
            x /= l; y /= l; z /= l;
            key = Math.round(x * 500) + ',' + Math.round(y * 500) + ',' + Math.round(z * 500);
            r = shake[key] || (shake[key] = 0.84 + rnd() * 0.3);
            x = sq(x) * r; y = sq(y) * r; z = sq(z) * r;
            if (y > 0) y *= 0.72;                // flat-topped, bedded like a block
            pa.setXYZ(i, x, y, z);
        }
        g.computeVertexNormals();
        var na = g.attributes.normal, sum = {}, col = new Float32Array(pa.count * 3), keys = [];
        for (i = 0; i < pa.count; i++) {
            key = keys[i] = pa.getX(i).toFixed(3) + ',' + pa.getY(i).toFixed(3) + ',' + pa.getZ(i).toFixed(3);
            r = sum[key] || (sum[key] = [0, 0, 0]);
            r[0] += na.getX(i); r[1] += na.getY(i); r[2] += na.getZ(i);
        }
        for (i = 0; i < pa.count; i++) {
            r = sum[keys[i]]; l = Math.hypot(r[0], r[1], r[2]) || 1;
            x = na.getX(i) * 0.3 + r[0] / l * 0.7; y = na.getY(i) * 0.3 + r[1] / l * 0.7; z = na.getZ(i) * 0.3 + r[2] / l * 0.7;
            na.setXYZ(i, x, y, z);
            col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = 0.5 + 0.55 * Math.max(0, Math.min(1, (pa.getY(i) + 0.75) / 1.1));
        }
        g.setAttribute('color', new THREE.BufferAttribute(col, 3));
        return g;
    }

    var _m = new THREE.Matrix4(), _n = new THREE.Matrix3(), _q = new THREE.Quaternion();
    var _e = new THREE.Euler(), _s = new THREE.Vector3(), _v = new THREE.Vector3();
    var _c = new THREE.Color();

    function Batch(cellSize, sway, size) {
        this.cell = cellSize || 0;
        this.sway = !!sway;
        this.buckets = this.cell ? {} : null;
        this.offset = 0;
        this.p = size ? new Float32Array(size) : [];
        this.n = size ? new Float32Array(size) : [];
        this.c = size ? new Float32Array(size) : [];
        if (this.sway) this.s = size ? new Float32Array(size) : [];
    }
    /* One shape into the batch: moved, turned (yaw about y, then pitch and
       roll in its own frame) and scaled, and painted one colour. */
    Batch.prototype.add = function (geo, hex, x, y, z, sx, sy, sz, yaw, pitch, roll, sway) {
        // A forest floor can fill millions of floats. Count the vertices
        // in each cell first, then expand the shapes straight into the
        // final GPU buffers in addTo. Small unpartitioned batches stay eager.
        if (this.buckets) {
            var ck = Math.floor(x / this.cell) + ',' + Math.floor(z / this.cell);
            var cell = this.buckets[ck] || (this.buckets[ck] = { size: 0, shapes: [] });
            cell.size += geo.attributes.position.count * 3;
            cell.shapes.push([geo, hex, x, y, z, sx, sy, sz, yaw, pitch, roll, sway]);
            return;
        }
        _e.set(pitch || 0, yaw || 0, roll || 0, 'YXZ');
        _q.setFromEuler(_e);
        _m.compose(_v.set(x, y, z), _q, _s.set(sx, sy, sz));
        _n.getNormalMatrix(_m);
        _c.set(hex);
        var j = this.offset;
        var pa = geo.attributes.position, na = geo.attributes.normal, ca = geo.attributes.color, i;
        var swX = sway ? sway.x : x, swZ = sway ? sway.z : z, swY0 = sway ? sway.y0 : y;
        var swK = sway && sway.k !== undefined ? sway.k : 1;
        for (i = 0; i < pa.count; i++) {
            _v.fromBufferAttribute(pa, i).applyMatrix4(_m);
            this.p[j] = _v.x; this.p[j + 1] = _v.y; this.p[j + 2] = _v.z;
            if (this.sway) {
                this.s[j] = swX; this.s[j + 1] = swZ; this.s[j + 2] = Math.max(0, _v.y - swY0) * swK;
            }
            _v.fromBufferAttribute(na, i).applyMatrix3(_n).normalize();
            this.n[j] = _v.x; this.n[j + 1] = _v.y; this.n[j + 2] = _v.z;
            this.c[j] = ca ? _c.r * ca.getX(i) : _c.r;
            this.c[j + 1] = ca ? _c.g * ca.getY(i) : _c.g;
            this.c[j + 2] = ca ? _c.b * ca.getZ(i) : _c.b;
            j += 3;
        }
        this.offset = j;
    };
    /* `glow` makes it unlit — lava, neon, a lamp — which is a material that
       ignores the sun rather than a brighter colour: a lit orange in shadow is
       brown, and lava in shadow is still lava. */
    Batch.prototype.mesh = function (glow) {
        if (!this.p.length) return null;
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
        var m = new THREE.Mesh(g, glow
            ? new THREE.MeshBasicMaterial({ vertexColors: true })
            : new THREE.MeshLambertMaterial({ vertexColors: true }));
        m.castShadow = !glow;
        m.receiveShadow = !glow;
        return m;
    };
    Batch.prototype.addTo = function (group, glow, shadow, swayAmp, dress) {
        var mat = glow
            ? new THREE.MeshBasicMaterial({ vertexColors: true })
            : new THREE.MeshLambertMaterial({ vertexColors: true });
        if (this.sway && swayAmp && G3.render && G3.render.addWorldSway) {
            G3.render.addWorldSway(mat, swayAmp, 0.95);
        }
        if (dress) dress(mat);
        var cs = shadow !== undefined ? shadow : !glow;
        if (!this.buckets) {
            if (!this.p.length) return;
            var g = new THREE.BufferGeometry();
            g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
            g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
            g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
            if (this.sway) g.setAttribute('aSway', new THREE.Float32BufferAttribute(this.s, 3));
            var m = new THREE.Mesh(g, mat);
            m.castShadow = cs;
            m.receiveShadow = !glow;
            group.add(m);
            return;
        }
        var ck, cell, sub, sg, sm, i;
        /* A cell is worth a draw of its own for what leaving it out saves.
           Those of under 300 triangles go in one together. */
        var few = { size: 0, shapes: [] };
        for (ck in this.buckets) {
            cell = this.buckets[ck];
            if (cell.size >= 2700) continue;
            few.size += cell.size;
            for (i = 0; i < cell.shapes.length; i++) few.shapes.push(cell.shapes[i]);
            delete this.buckets[ck];
        }
        this.buckets.few = few;
        for (ck in this.buckets) {
            cell = this.buckets[ck];
            if (!cell.size) continue;
            sub = new Batch(0, this.sway, cell.size);
            for (i = 0; i < cell.shapes.length; i++) sub.add.apply(sub, cell.shapes[i]);
            sg = new THREE.BufferGeometry();
            sg.setAttribute('position', new THREE.BufferAttribute(sub.p, 3));
            sg.setAttribute('normal', new THREE.BufferAttribute(sub.n, 3));
            sg.setAttribute('color', new THREE.BufferAttribute(sub.c, 3));
            if (this.sway) sg.setAttribute('aSway', new THREE.BufferAttribute(sub.s, 3));
            sg.computeBoundingSphere();
            sm = new THREE.Mesh(sg, mat);
            sm.castShadow = cs;
            sm.receiveShadow = !glow;
            sm.frustumCulled = true;
            group.add(sm);
        }
    };
    Batch.prototype.count = function () { return this.p.length / 9; };

    /* ── the dressing ──────────────────────────────────────────────────── */

    function groundAt(hole, x, z) {
        // Nothing wild grows up through a farmer's crop.
        if (hole.outFields && P.inField(hole.outFields, x, z)) return null;
        var g = P.surfaceTop(hole, x, z);
        return g ? g : null;
    }
    // Where the top of the grass is, which is what a thing lying on it rests on.
    function matTop(hole, x, z) {
        var g = groundAt(hole, x, z);
        // The renderer's own answer when it has one: a long hole cuts its
        // fairway shorter (render.js → setGrass).
        var R = G3.render, h = R && R.grassHeight ? R.grassHeight(g ? g.pad.kind : '') : null;
        return g ? g.y + (h !== null ? h : (MAT[g.pad.kind] || 0)) * 0.6 : null;
    }

    function patchPlane(hole, cx, cz) {
        var g0 = groundAt(hole, cx, cz);
        if (!g0) return null;
        var gx = groundAt(hole, cx + 0.5, cz), gz = groundAt(hole, cx, cz + 0.5);
        return { y: g0.y, dx: gx ? (gx.y - g0.y) * 2 : 0, dz: gz ? (gz.y - g0.y) * 2 : 0 };
    }

    function flowers(b, hole, it, look) {
        var rnd = seeded(it.seed), pal = look.flowers[it.variant % look.flowers.length];
        var pl = patchPlane(hole, it.x, it.z);
        if (!pl) return;
        var real = G3.realHole && G3.realHole(hole);
        var k = real ? 1 / G3.CONFIG.LONG_M : 1;
        var spread = real ? it.r * 0.32 : it.r;
        var roughH = real
            ? ((G3.render && G3.render.grassHeight && G3.render.grassHeight('rough')) || 0.042)
            : MAT.rough;
        var paths = (real && hole.scenery && hole.scenery.paths) || [];
        var dst = b.flora || b;
        var n = Math.round(it.r * it.r * 18), i, a, rr, ox, oz, x, z, gy, h, top, sw;
        for (i = 0; i < n; i++) {
            a = rnd() * Math.PI * 2;
            rr = Math.sqrt(rnd()) * spread;
            ox = Math.cos(a) * rr; oz = Math.sin(a) * rr;
            x = it.x + ox; z = it.z + oz;
            if (paths.length && G3.onTrack(paths, x, z, 0.03)) continue;     // none out of the paving
            gy = pl.y + ox * pl.dx + oz * pl.dz;
            sw = { x: x, z: z, y0: gy, k: real ? 1.35 : 1.0 };
            // Taller in the middle of a clump than at its edge, and every one
            // standing clear of the rough it grows in.
            if (real) {
                h = roughH + (0.04 + 0.14 * (1 - rr / spread) * rnd() + 0.04 * rnd()) * k;
                dst.add(T.stem, STEM, x, gy + h / 2 - 0.005, z, 0.0014, h, 0.0014, 0, (rnd() - 0.5) * 0.35, (rnd() - 0.5) * 0.35, sw);
                top = gy + h;
                dst.add(T.petals, pal[rnd() < 0.72 ? 0 : 1], x, top, z, 0.0085, 0.005, 0.0085, rnd() * 6.28, 0, 0, sw);
            } else {
                h = roughH + 0.06 + 0.17 * (1 - rr / it.r) * rnd() + 0.06 * rnd();
                var lx = (rnd() - 0.5) * 0.4, lz = (rnd() - 0.5) * 0.4, hue = pal[rnd() < 0.72 ? 0 : 1], size = 0.05 + 0.024 * rnd();
                dst.add(T.stalk, STEM, x, gy - 0.02, z, 0.0075, h + 0.02, 0.0075, 0, lx, lz, sw);
                // Where the leaning stalk ends (its turn, yaw nought).
                var hx = x - h * Math.sin(lz), hy = gy + h * Math.cos(lz) * Math.cos(lx), hz = z + h * Math.cos(lz) * Math.sin(lx);
                // White and cream are daisies with a yellow eye, purples a ragged head, the rest cups.
                _c.set(hue);
                var white = Math.min(_c.r, _c.g, _c.b) > 0.62, purple = !white && _c.b > _c.g * 1.12 && _c.r < _c.b * 1.35;
                var head = white ? T.daisy : purple ? T.tuft5 : T.cup, yaw = rnd() * 6.28, tip = 0.15 + 0.4 * rnd();
                if (head === T.cup) size *= 0.86;
                _c.multiplyScalar(white ? 0.80 : 0.92);
                dst.add(head, _c.getHex(), hx, hy, hz, size, size, size, yaw, tip, 0, sw);
                dst.add(T.eye, white ? 0xd9a21c : purple ? 0x6d4a78 : 0x8a6a1c, hx, hy + size * 0.03, hz, size * 0.27, size * 0.17, size * 0.27, yaw, tip, 0, sw);
                // Its leaves, one tuft to every second flower.
                if (i % 2) dst.add(T.wisp, i % 4 === 1 ? 0x4c7a30 : 0x5d8638, x, gy - 0.02, z, 0.10, roughH + 0.05 + 0.05 * rnd(), 0.10, yaw, 0, 0, sw);
            }
        }
    }

    /* Fescue (Lyngvik Links and long-course rough): a stand of fine grass on
       the rough between the holes, a good deal taller than the rough and
       leaning every way, densest in the middle of a stand. Not solid: the ball
       goes through it, and the rough under it is what it plays as. */
    var FESCUE = [0xcdb877, 0xbca560, 0xdccd94];
    function fescue(b, hole, it, look) {
        var rnd = seeded(it.seed), pal = look.fescue || FESCUE;
        var pl = patchPlane(hole, it.x, it.z);
        if (!pl) return;
        var dst = b.flora || b;
        var n = Math.round(it.r * it.r * 22), i, a, rr, ox, oz, x, z, gy, h, lean;
        // Painted tussocks where the renderer has them, or each is a few flat spikes.
        if (b.straw) for (i = 0, n = Math.round(it.r * it.r * 8); i < n; i++) {
            a = i * 2.4 + rnd(); rr = Math.sqrt((i + rnd()) / n) * it.r;
            x = it.x + Math.cos(a) * rr; z = it.z + Math.sin(a) * rr;
            gy = groundAt(hole, x, z);
            if (!gy || gy.pad.kind !== 'rough') continue;
            h = 0.4 + 0.4 * (1 - 0.6 * rr / it.r) * (0.5 + 0.5 * rnd());
            b.straw.push({ x: x, y: gy.y - 0.02, z: z, w: h * (1.9 + 0.6 * rnd()), h: h, yaw: rnd() * 6.28, hex: pal[(it.variant + (rnd() < 0.3 ? 1 : 0)) % pal.length] });
        }
        if (b.straw) return;
        for (i = 0; i < n; i++) {
            a = rnd() * Math.PI * 2;
            rr = rnd() * it.r;
            ox = Math.cos(a) * rr; oz = Math.sin(a) * rr;
            x = it.x + ox; z = it.z + oz;
            gy = pl.y + ox * pl.dx + oz * pl.dz;
            h = MAT.rough + 0.2 + 0.42 * (1 - 0.6 * rr / it.r) * (0.6 + 0.4 * rnd());
            lean = (rnd() - 0.5) * 0.5;
            dst.add(T.wisp, pal[(it.variant + (rnd() < 0.3 ? 1 : 0)) % pal.length], x, gy - 0.03, z,
                0.16, h, 0.16, rnd() * 6.28, lean, (rnd() - 0.5) * 0.3, { x: x, z: z, y0: gy, k: 0.85 });
        }
    }

    function shrub(b, hole, it, look) {
        var rnd = seeded(it.seed), g = groundAt(hole, it.x, it.z), i, a, k, s, x, z, hex;
        if (!g) return;
        k = 2 + Math.floor(rnd() * 3);
        for (i = 0; i < k; i++) {
            a = rnd() * Math.PI * 2;
            s = it.r * (i ? 0.55 + rnd() * 0.3 : 0.85 + rnd() * 0.2);
            x = it.x + (i ? Math.cos(a) * it.r * 0.55 : 0);
            z = it.z + (i ? Math.sin(a) * it.r * 0.55 : 0);
            hex = look.scrub[(it.variant + i) % look.scrub.length];
            /* In leaf cards where the renderer has them (v1.358.0, the
               owner: "Bushes could also use the new leaf type"), the same
               cards as the trees'; else the faceted blob it was. */
            if (b.bushes && G3.render && G3.render.leafBushes) {
                var gy = groundAt(hole, x, z);
                b.bushes.push({ x: x, y: (gy ? gy.y : g.y) - 0.05, z: z, s: s * 1.05, yaw: rnd() * 6.28, hex: hex });
                rnd(); rnd();
                continue;
            }
            b.add(T.blob, hex, x, g.y + s * 0.55, z, s, s * 0.78, s, rnd() * 6.28, rnd() * 0.4, rnd() * 0.4);
        }
        // Gorse flowers the whole year round, which is the one thing everybody
        // knows about it.
        if (look.gorse) {
            var dst = b.flora || b;
            var sw = { x: it.x, z: it.z, y0: g.y, k: 0.22 };
            for (i = 0; i < 26; i++) {
                a = rnd() * Math.PI * 2;
                k = Math.sqrt(rnd());
                // Over the clump like a cap: high in the middle, down at the sides.
                var pea = !G3.realHole(hole) && G3.draw && G3.draw.blossoms && (T.pea || (T.pea = G3.draw.blossoms(4, 0.5))), ps = pea ? 0.085 : 0.075;
                dst.add(pea || T.head, i % 4 ? 0xf3c623 : 0xe0a818, it.x + Math.cos(a) * it.r * 0.95 * k,
                    g.y + it.r * (1.12 - 0.6 * k * k + 0.1 * rnd()), it.z + Math.sin(a) * it.r * 0.95 * k,
                    ps, ps * 0.9, ps, pea ? i * 2.4 : 0, 0, 0, sw);
            }
        }
    }

    // Timber-edged wooden plank decks with peeled round log side rails (Svegs GK Hole 2).
    /* Sveg 2's: a low deck of grey boards between two peeled logs, with a
       green mat let into it (the club's photo of the red tee). Its top is
       where render.js sets a ball teed on a `mat` pad down. */
    function teeMat(b, hole, it) {
        var g = groundAt(hole, it.x, it.z);
        if (!g) return;
        var s = Math.sin(it.yaw), c = Math.cos(it.yaw), k;
        var BOARD = [0x625b50, 0x544d43, 0x6a6357, 0x5a5348], LOG = [0x3d352b, 0x473e33];
        // `across` to the player's left, `along` down the hole.
        function part(geo, hex, across, y, along, w, h, d, pitch, twist) {
            b.add(geo, hex, it.x + across * c + along * s, g.y + y, it.z - across * s + along * c, w, h, d, it.yaw + (twist || 0), pitch);
        }
        part(T.box, 0x15120e, 0, 0.0, 0, 0.5, 0.05, 0.35);
        for (k = 0; k < 9; k++) part(T.box, BOARD[(k * 7) % 4], (k - 4) * 0.059, 0.031, 0, 0.056, 0.016, 0.37 + (k % 3) * 0.006);
        part(T.box, 0x0a4420, 0, 0.0435, 0.005, 0.34, 0.007, 0.33);
        for (k = -1; k <= 1; k += 2) {
            // The log along the side, on the end of the bearer it lies across.
            part(T.wheel, LOG[(k + 1) / 2], k * 0.285, 0.05, 0.01, 0.024, 0.42, 0.024, Math.PI / 2, k * 0.03);
            part(T.wheel, 0x84745c, k * 0.285, 0.05, 0.01, 0.019, 0.424, 0.019, Math.PI / 2, k * 0.03);
        }
        if (it.variant === 1) for (k = -1; k <= 1; k += 2) {
            bear(b, 0x7a1209, it.x + k * 0.36 * c + 0.1 * s, g.y, it.z - k * 0.36 * s + 0.1 * c, it.yaw);
        }
    }

    // Sveg's tee marker: a bear sawn out of a board, standing side on to the player.
    function bear(b, col, x, y0, z, yaw) {
        var s = Math.sin(yaw), c = Math.cos(yaw), K = 0.085 / 0.285;   // 47 cm tall, off the club's tee photos
        function pt(along, yOff) { return [x + s * along * K, y0 + yOff * K, z + c * along * K]; }
        var p;
        p = pt(0.08, 0.07);  b.add(T.box, col, p[0], p[1], p[2], 0.045 * K, 0.14 * K, 0.06 * K, yaw);
        p = pt(-0.08, 0.07); b.add(T.box, col, p[0], p[1], p[2], 0.045 * K, 0.14 * K, 0.065 * K, yaw);
        p = pt(0, 0.17);     b.add(T.box, col, p[0], p[1], p[2], 0.05 * K, 0.13 * K, 0.22 * K, yaw);
        p = pt(-0.09, 0.19); b.add(T.ball, col, p[0], p[1], p[2], 0.028 * K, 0.05 * K, 0.05 * K, yaw);
        p = pt(0.04, 0.24);  b.add(T.ball, col, p[0], p[1], p[2], 0.032 * K, 0.045 * K, 0.065 * K, yaw);
        p = pt(0.14, 0.20);  b.add(T.box, col, p[0], p[1], p[2], 0.046 * K, 0.085 * K, 0.095 * K, yaw, 0.22);
        p = pt(0.19, 0.185); b.add(T.box, col, p[0], p[1], p[2], 0.036 * K, 0.05 * K, 0.055 * K, yaw);
        p = pt(0.115, 0.255); b.add(T.ball, col, p[0], p[1], p[2], 0.022 * K, 0.024 * K, 0.024 * K, yaw);
    }

    function teeMarker(b, hole, it) {
        var g = groundAt(hole, it.x, it.z);
        if (!g) return;
        var top = g.y + MAT.fairway + 0.07;
        if (hole.estate && (hole.estate.course === 'tyreso' || hole.estate.course === 'tyreso-back')) {
            // Tyresö has low ribbed red domes. A full-size marker on a post
            // makes the neighbouring tees look like a second row of pins.
            b.add(T.post, 0x81201c, it.x, g.y + 0.035, it.z, 0.077, 0.068, 0.077);
            b.add(T.ball, 0xe03226, it.x, g.y + 0.069, it.z, 0.078, 0.057, 0.078);
            b.add(T.post, 0xb6241b, it.x, g.y + 0.078, it.z, 0.080, 0.009, 0.080);
            return;
        }
        if (hole.scenery && /^(landeryd|vesterby)/.test((hole.estate && hole.estate.course) || '')) {
            // Landeryd's: a low dark plate, bent down the middle, with the
            // club's white mark and a yellow bar for the tee.
            var ly = it.at ? Math.atan2(it.at.ux, it.at.uz) : Math.atan2(hole.cup.x - hole.tee.x, hole.cup.z - hole.tee.z);
            b.add(T.box, 0x141b2b, it.x, g.y + 0.09, it.z, 0.13, 0.17, 0.03, ly, -0.15);
            b.add(T.box, 0xe9e7df, it.x - Math.sin(ly) * 0.017, g.y + 0.115, it.z - Math.cos(ly) * 0.017, 0.03, 0.07, 0.012, ly, -0.15);
            b.add(T.box, 0xd9a92c, it.x - Math.sin(ly) * 0.019, g.y + 0.045, it.z - Math.cos(ly) * 0.019, 0.1, 0.018, 0.012, ly, -0.15);
            return;
        }
        if (hole.scenery && /^ada(-back)?$/.test((hole.estate && hole.estate.course) || '')) {
            // Åda's: a round black sign on a short peg, the tee's number in white.
            var ay = it.at ? Math.atan2(it.at.ux, it.at.uz) : Math.atan2(hole.cup.x - hole.tee.x, hole.cup.z - hole.tee.z);
            var as = Math.sin(ay), ac = Math.cos(ay);
            b.add(T.post, 0x141414, it.x, g.y + 0.04, it.z, 0.018, 0.1, 0.018);
            b.add(T.post, 0x141414, it.x, g.y + 0.14, it.z, 0.15, 0.022, 0.15, ay, Math.PI / 2);
            // 57 in strokes: [across, up, wide, high].
            [[-0.027, 0.028, 0.036, 0.01], [-0.040, 0.016, 0.01, 0.03], [-0.027, 0.003, 0.036, 0.01], [-0.014, -0.011, 0.01, 0.03], [-0.027, -0.025, 0.036, 0.01],
                [0.027, 0.028, 0.036, 0.01], [0.040, 0.012, 0.01, 0.03], [0.032, -0.014, 0.01, 0.032]].forEach(function (q) {
                b.add(T.box, 0xf2f0ea, it.x - as * 0.013 - ac * q[0], g.y + 0.14 + q[1], it.z - ac * 0.013 + as * q[0], q[2], q[3], 0.006, ay);
            });
            return;
        }
        if (it.variant === 4 || it.variant === 5) {
            // Both wooden cutouts face down the hole.
            var col = MARKER[it.variant], tee = it.at || hole.tee;
            var target = hole.aim || hole.cup;
            var yaw = it.at ? it.yaw : Math.atan2(target.x - tee.x, target.z - tee.z);
            bear(b, col, it.x, g.y, it.z, yaw);
            return;
        }
        if (hole.scenery && lifeScale(hole) < 1) {
            // A painted ball the size of a fist or two, spiked down into the grass.
            b.add(T.post, DARK, it.x, g.y + 0.03, it.z, 0.016, 0.08, 0.016);
            b.add(it.at ? T.ball : T.round, MARKER[it.variant % MARKER.length], it.x, g.y + 0.115, it.z, 0.085, 0.08, 0.085);
            return;
        }
        b.add(T.post, DARK, it.x, g.y + (top - g.y) / 2, it.z, 0.025, top - g.y, 0.025);
        b.add(T.ball, MARKER[it.variant % MARKER.length], it.x, top + 0.1, it.z, 0.13, 0.12, 0.13);
    }

    /* Low bilberry bushes at the foot of Sveg's pines (tallhed). The floor of
       the wood itself, shrubs, heather, lichen and stones, is render-forest.js's. */
    function tallhed(b, hole, it) {
        var rnd = seeded(it.seed || 77), BIL = [0x3b5723, 0x4a662a, 0x314a1e];
        var a = rnd() * 6.283, rr = (0.13 + rnd() * 0.21) * (it.r || 1.6), x = it.x + Math.cos(a) * rr, z = it.z + Math.sin(a) * rr;
        var surface = groundAt(hole, x, z);
        if (surface && surface.pad.kind === 'rough' && b.bushes) {
            b.bushes.push({ x: x, y: surface.y, z: z, s: 0.08 + rnd() * 0.10, yaw: rnd() * 6.28, hex: BIL[(it.seed || 77) % 3] });
        }
    }

    function washer(b, hole, it) {
        var g = groundAt(hole, it.x, it.z);
        if (!g) return;
        var y = g.y, yaw = it.yaw;
        b.add(T.post, 0x2f5d3a, it.x, y + 0.48, it.z, 0.035, 0.96, 0.035);
        b.add(T.box, 0x2f7a46, it.x, y + 1.02, it.z, 0.24, 0.3, 0.18, yaw);
        b.add(T.post, DARK, it.x + Math.cos(yaw) * 0.14, y + 1.2, it.z - Math.sin(yaw) * 0.14, 0.012, 0.22, 0.012, yaw, 0, 1.2);
        // …and the towel, which is always there and always slightly grubby.
        b.add(T.box, 0xe9e2cf, it.x - Math.sin(yaw) * 0.1, y + 0.72, it.z - Math.cos(yaw) * 0.1, 0.16, 0.28, 0.02, yaw);
    }

    function bin(b, hole, it) {
        var g = groundAt(hole, it.x, it.z);
        if (!g) return;
        b.add(T.post, 0x2f5d3a, it.x, g.y + 0.3, it.z, 0.19, 0.6, 0.19);
        b.add(T.post, DARK, it.x, g.y + 0.62, it.z, 0.21, 0.05, 0.21);
    }

    /* The golf cart by the tee, the thing a player stands closest to: worked out
       once a colour, in metres, its nose along +z, and laid in the hole's own
       batch like the rest. A moulded body with arches cut in it, two seats, a
       roof on four poles, and two bags of clubs strapped on behind. */
    var _carts = {};
    function cartGeo(variant) {
        if (_carts[variant]) return _carts[variant];
        var b = new Batch(), body = variant ? 0x2e6b46 : 0xe4e2da, roof = variant ? 0xe4e2da : 0x2e6b46, SEAT = 0x4a4138, TRIM = 0x26282a, STEEL = 0xaab0b4, i, k;
        // A side view [z, y] drawn out across the cart, its edges rounded off.
        function slab(draw, wide, round, hex, x) {
            var s = new THREE.Shape();
            draw(s);
            var g = new THREE.ExtrudeGeometry(s, { depth: wide - round * 2, bevelEnabled: true, bevelSize: round, bevelThickness: round, bevelSegments: 1, curveSegments: 5 });
            g.translate(0, 0, -(wide / 2 - round));
            g.rotateY(-Math.PI / 2);
            b.add(g.index ? g.toNonIndexed() : g, hex, x || 0, 0, 0, 1, 1, 1);
        }
        function rod(p, q, r, hex) {
            var d = new THREE.Vector3(q[0] - p[0], q[1] - p[1], q[2] - p[2]), L = d.length(), g = (r < 0.01 ? T.stem : r < 0.05 ? T.pole : T.post).clone();
            g.scale(r, L, r);
            g.applyMatrix4(new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize())));
            b.add(g, hex, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2, 1, 1, 1);
        }
        slab(function (s) {                             // the nose, over the front wheels
            s.moveTo(0.42, 0.27); s.lineTo(0.5, 0.27); s.absarc(0.74, 0.24, 0.25, Math.PI, 0, true); s.lineTo(1.1, 0.27);
            s.quadraticCurveTo(1.2, 0.5, 1.04, 0.66); s.quadraticCurveTo(0.86, 0.84, 0.6, 0.94); s.lineTo(0.5, 0.94); s.lineTo(0.42, 0.4);
        }, 1.16, 0.045, body);
        slab(function (s) {                             // the tail, under the seats and the bags
            s.moveTo(-1.1, 0.3); s.lineTo(-0.98, 0.27); s.absarc(-0.72, 0.24, 0.25, Math.PI, 0, true); s.lineTo(-0.16, 0.27);
            s.lineTo(-0.12, 0.62); s.lineTo(-0.74, 0.66); s.lineTo(-1.08, 0.6); s.quadraticCurveTo(-1.18, 0.45, -1.1, 0.3);
        }, 1.16, 0.045, body);
        b.add(T.box, TRIM, 0, 0.27, 0.14, 1.1, 0.07, 0.72);                     // the floor
        b.add(T.box, TRIM, 0, 0.36, 1.19, 0.96, 0.11, 0.07);                      // bumpers
        b.add(T.box, TRIM, 0, 0.38, -1.17, 0.9, 0.1, 0.07);
        for (i = -1; i <= 1; i += 2) {
            slab(function (s) { s.moveTo(-0.6, 0.67); s.lineTo(-0.12, 0.68); s.lineTo(-0.1, 0.78); s.lineTo(-0.6, 0.76); }, 0.5, 0.03, SEAT, i * 0.27);
            slab(function (s) { s.moveTo(-0.62, 0.82); s.lineTo(-0.54, 0.82); s.lineTo(-0.64, 1.2); s.lineTo(-0.71, 1.2); }, 0.5, 0.03, SEAT, i * 0.27);
            rod([i * 0.52, 0.92, 0.6], [i * 0.5, 1.76, 0.36], 0.018, STEEL);
            rod([i * 0.52, 0.6, -0.78], [i * 0.5, 1.76, -0.72], 0.018, STEEL);
            rod([i * 0.5, 0.74, -0.14], [i * 0.5, 0.92, -0.2], 0.014, STEEL);
            rod([i * 0.5, 0.92, -0.2], [i * 0.5, 0.92, -0.6], 0.016, TRIM);
            b.add(T.ball, 0xf2f1e6, i * 0.4, 0.62, 1.12, 0.095, 0.06, 0.05);   // lamps
            b.add(T.box, 0x9c1c16, i * 0.44, 0.53, -1.175, 0.12, 0.05, 0.03);
            for (k = -1; k <= 1; k += 2) {
                var z = k > 0 ? 0.74 : -0.72;
                b.add(T.wheel, 0x1b1c1e, i * 0.5, 0.21, z, 0.21, 0.17, 0.21, 0, 0, Math.PI / 2);
                b.add(T.wheel, 0xc6c8c6, i * 0.51, 0.21, z, 0.115, 0.17, 0.115, 0, 0, Math.PI / 2);
                b.add(T.post, 0x55585a, i * 0.515, 0.21, z, 0.04, 0.17, 0.04, 0, 0, Math.PI / 2);
            }
            // A bag, leaning back in the well, and the clubs that stand in it.
            var x = i * 0.27, hex = i < 0 ? 0x24324a : 0x7b2e2e;
            rod([x, 0.58, -0.88], [x, 1.26, -1.04], 0.13, hex);
            rod([x, 1.22, -1.03], [x, 1.32, -1.055], 0.145, 0x1c1d1f);
            rod([x, 0.72, -1.03], [x, 0.98, -1.09], 0.075, hex);
            [[-0.06, 0.02, 1], [0.05, 0.05, 1], [0.02, -0.06, 0], [-0.04, -0.05, 0], [0.07, -0.03, 0]].forEach(function (c, n) {
                var top = 1.62 - n * 0.045, hx = x + c[0] * 1.5, hz = -1.12 + c[1] * 1.4;
                rod([x + c[0], 1.3, -1.05 + c[1]], [hx, top, hz], 0.007, STEEL);
                if (c[2]) b.add(T.blob, 0x1d1f22, hx, top + 0.02, hz + 0.02, 0.05, 0.038, 0.06);
                else b.add(T.box, 0xb4b9bd, hx, top + 0.01, hz + 0.02, 0.018, 0.055, 0.06);
            });
        }
        rod([-0.5, 1.02, -0.99], [0.5, 1.02, -0.99], 0.014, STEEL);
        // The roof, its corners rounded, on a gutter in the trim's colour.
        [[1.2, 1.5, 0.05, roof, 1.775], [1.14, 1.44, 0.03, TRIM, 1.755]].forEach(function (r) {
            var s = new THREE.Shape(), w = r[0] / 2 - 0.03, l = r[1] / 2 - 0.03, q = 0.13;
            s.moveTo(-w + q, -l); s.lineTo(w - q, -l); s.quadraticCurveTo(w, -l, w, -l + q); s.lineTo(w, l - q); s.quadraticCurveTo(w, l, w - q, l);
            s.lineTo(-w + q, l); s.quadraticCurveTo(-w, l, -w, l - q); s.lineTo(-w, -l + q); s.quadraticCurveTo(-w, -l, -w + q, -l);
            var g = new THREE.ExtrudeGeometry(s, { depth: r[2], bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.025, bevelSegments: 1, curveSegments: 3 });
            g.rotateX(-Math.PI / 2);
            b.add(g.index ? g.toNonIndexed() : g, r[3], 0, r[4], -0.17, 1, 1, 1);
        });
        // The wheel and its column, on the left.
        var ring = new THREE.TorusGeometry(0.17, 0.016, 4, 12).toNonIndexed();
        b.add(ring, TRIM, -0.27, 1.0, 0.3, 1, 1, 1, 0, 0.95);
        rod([-0.27, 0.72, 0.5], [-0.27, 1.0, 0.3], 0.02, TRIM);
        rod([-0.42, 0.985, 0.29], [-0.12, 0.985, 0.29], 0.012, TRIM);
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3));
        return (_carts[variant] = g);
    }
    function cart(b, hole, it) {
        var g = groundAt(hole, it.x, it.z);
        if (g) b.add(cartGeo(it.variant ? 1 : 0), 0xffffff, it.x, g.y, it.z, 1, 1, 1, it.yaw);
    }

    function rake(b, hole, it) {
        var c = Math.cos(it.yaw), s = Math.sin(it.yaw), len = 1.5;
        // Lying on the grass, which tilts: sit it on the mat at both ends.
        var h1 = matTop(hole, it.x - s * len / 2, it.z - c * len / 2);
        var h2 = matTop(hole, it.x + s * len / 2, it.z + c * len / 2);
        if (h1 === null || h2 === null) return;
        var pitch = -Math.atan2(h2 - h1, len), y = (h1 + h2) / 2 + 0.02;
        var handle = it.variant ? 0xe7b416 : WOOD;
        b.add(T.post, handle, it.x, y, it.z, 0.018, len, 0.018, it.yaw, pitch + Math.PI / 2);
        var hx = it.x + s * len / 2, hz = it.z + c * len / 2;
        b.add(T.box, DARK, hx, h2 + 0.03, hz, 0.46, 0.035, 0.05, it.yaw, pitch);
        for (var k = 0; k < 7; k++) {
            var o = (k - 3) * 0.065;
            b.add(T.box, DARK, hx + c * o + s * 0.04, h2 + 0.02, hz - s * o + c * 0.04,
                0.012, 0.012, 0.08, it.yaw, pitch);
        }
    }

    // Local (lx, lz) to world for a thing turned by `yaw` (its length along local z).
    function local(it, lx, lz) {
        var c = Math.cos(it.yaw), s = Math.sin(it.yaw);
        return [it.x + lx * c + lz * s, it.z - lx * s + lz * c];
    }

    /* A park bench behind the tee (v1.310.0): slats on two cast ends. */
    function bench(b, hole, it) {
        var g = groundAt(hole, it.x, it.z);
        if (!g) return;
        var y = g.y, yaw = it.yaw + Math.PI / 2, p, k;
        var o = { x: it.x, z: it.z, yaw: yaw };
        for (k = -1; k <= 1; k += 2) {
            p = local(o, 0, k * 0.72);
            b.add(T.box, DARK, p[0], y + 0.22, p[1], 0.42, 0.44, 0.06, yaw);
        }
        for (k = 0; k < 3; k++) {
            p = local(o, -0.12 + k * 0.12, 0);
            b.add(T.box, WOOD, p[0], y + 0.46, p[1], 0.1, 0.035, 1.6, yaw);
        }
        for (k = 0; k < 2; k++) {
            p = local(o, -0.22, 0);
            b.add(T.box, WOOD, p[0], y + 0.62 + k * 0.14, p[1], 0.035, 0.09, 1.6, yaw, 0, -0.18);
        }
    }

    /* A field boundary out past the stakes: dry stone on the heath and the
       links, post and rail round the park, laid along the ground. */
    var WALLS = { parkland: 'rail', canyon: 'rail', hoodoo: 'rail', alpine: 'stone', hakone: 'stone' };
    function wall(b, hole, it, look) {
        var kind = WALLS[look.name] || 'stone', rnd = seeded(it.seed || 1);
        var n, k, q, p, g, hgt;
        if (kind === 'rail') {
            n = Math.max(2, Math.round(it.len / 1.8));
            var prev = null;
            for (k = 0; k <= n; k++) {
                q = -it.len / 2 + it.len * k / n;
                p = local(it, 0, q);
                g = groundAt(hole, p[0], p[1]);
                if (!g) { prev = null; continue; }
                b.add(T.box, 0x7a5a3a, p[0], g.y + 0.5, p[1], 0.11, 1.0, 0.11, it.yaw);
                if (prev) {
                    var mz = (q + prev.q) / 2, mp = local(it, 0, mz), dy = g.y - prev.y;
                    var pitch = -Math.atan2(dy, it.len / n);
                    for (var r2 = 0; r2 < 2; r2++) {
                        b.add(T.box, 0x9a7650, mp[0], (g.y + prev.y) / 2 + 0.42 + r2 * 0.36, mp[1],
                            0.06, 0.1, Math.hypot(it.len / n, dy) + 0.06, it.yaw, pitch);
                    }
                }
                prev = { q: q, y: g.y };
            }
            return;
        }
        /* Dry stone, a gärsgård (v1.338.0, the owner: "more like this
           reference" — a Swedish field wall of rounded fieldstone laid with no
           mortar). Three courses of different stones, each stone its own
           size, set a little off line and tipped, each course shifted half a
           stone against the one below so the joints never stack; narrower
           going up, the top row ragged where a stone is missing or a big
           one sits proud. Grey-brown with the odd stone darker, pale lichen
           on a few and moss and grass at the foot. The old wall was one box
           repeated every 0.42, which read as a brick fence. */
        // The stones apart, in weathered rock (render-bushes.js, cragify), whose lichen is its own.
        var base = look.stone || 0x8d877c, st = T.stones, sb = b.stones || b, c, stoneY;
        var COURSES = [
            { y: -0.04, hy: 0.25, wx: 0.40, lo: 0.34, hi: 0.54, gap: 0.00, tone: 0.9 },
            { y: 0.32, hy: 0.21, wx: 0.34, lo: 0.28, hi: 0.46, gap: 0.04, tone: 1.0 },
            { y: 0.58, hy: 0.17, wx: 0.27, lo: 0.22, hi: 0.38, gap: 0.14, tone: 1.06 }
        ];
        for (c = 0; c < COURSES.length; c++) {
            var C = COURSES[c];
            q = -it.len / 2 + C.lo * (c * 0.9 + rnd() * 0.6);
            while (q < it.len / 2 - C.lo) {
                var hl = C.lo + rnd() * (C.hi - C.lo), hx = C.wx * (0.88 + rnd() * 0.24);
                var hy = C.hy * (0.78 + rnd() * 0.42), at = q + hl;
                q += hl * 2 * (0.8 + rnd() * 0.1);
                if (at > it.len / 2) break;
                if (rnd() < C.gap) continue;        // a missing stone in the coping
                p = local(it, (rnd() - 0.5) * 0.1, at);
                g = groundAt(hole, p[0], p[1]);
                if (!g) continue;
                var tone = (0.74 + rnd() * 0.36) * C.tone * 0.66;   // lit as sRGB-as-linear, it would burn out chalk-white
                _c.setHex(base).multiplyScalar(tone);
                if (rnd() < 0.18) _c.multiplyScalar(0.78);      // a dark, wet stone
                stoneY = g.y + C.y + hy;
                var yw = it.yaw + (rnd() - 0.5) * 0.3;
                sb.add(st[Math.floor(rnd() * st.length)], _c.getHex(), p[0], stoneY, p[1],
                    hx, hy, hl, yw, (rnd() - 0.5) * 0.22, (rnd() - 0.5) * 0.18);
                if (c === 2 && rnd() < 0.3) {       // a big one set proud on the top
                    _c.setHex(base).multiplyScalar(tone * 1.1);
                    sb.add(st[Math.floor(rnd() * st.length)], _c.getHex(), p[0], stoneY + hy * 0.9, p[1],
                        hx * 0.8, hy * 0.85, hl * 0.7, yw + 1, 0.1, 0.1);
                }
                if (rnd() < 0.3 && sb === b) {      // lichen, pale and flat on the top
                    _c.setHex(rnd() < 0.5 ? 0xb9bd8e : 0xcfc99a);
                    b.add(T.blob, _c.getHex(), p[0] + (rnd() - 0.5) * hx, stoneY + hy * 0.8, p[1] + (rnd() - 0.5) * hl,
                        0.08 + rnd() * 0.08, 0.025, 0.08 + rnd() * 0.08, rnd() * 6.28);
                }
                if (c === 0 && sb === b && rnd() < 0.45) {      // moss and grass hiding the foot
                    var side = rnd() < 0.5 ? -1 : 1, mp = local(it, side * (hx + 0.02), at + (rnd() - 0.5) * hl);
                    _c.setHex(rnd() < 0.5 ? 0x55702f : 0x46602a);
                    b.add(T.blob, _c.getHex(), mp[0], g.y + 0.04, mp[1],
                        0.16 + rnd() * 0.12, 0.09 + rnd() * 0.06, 0.18 + rnd() * 0.14, rnd() * 6.28);
                }
            }
        }
    }

    /* A three-sided timber shelter with a pitched roof, open to the hole. */
    function shelter(b, hole, it) {
        var g = groundAt(hole, it.x, it.z);
        if (!g) return;
        var y = g.y, yaw = it.yaw, p, k;
        var TIMBER = 0x7d5b3c, DARKW = 0x5e432c, ROOF = 0x4a3f3a;
        b.add(T.box, 0x9a9184, it.x, y + 0.06, it.z, 2.4, 0.12, 2.0, yaw);           // floor
        p = local(it, 0, -0.95);
        b.add(T.box, TIMBER, p[0], y + 0.95, p[1], 2.3, 1.8, 0.1, yaw);              // back
        for (k = -1; k <= 1; k += 2) {
            p = local(it, k * 1.15, -0.2);
            b.add(T.box, TIMBER, p[0], y + 0.95, p[1], 0.1, 1.8, 1.5, yaw);          // sides
            p = local(it, k * 1.15, 0.92);
            b.add(T.box, DARKW, p[0], y + 0.95, p[1], 0.14, 1.9, 0.14, yaw);         // front posts
        }
        for (k = -1; k <= 1; k += 2) {
            p = local(it, k * 0.68, 0);
            b.add(T.box, ROOF, p[0], y + 2.12, p[1], 1.45, 0.08, 2.4, yaw, 0, k * 0.55);
        }
        p = local(it, 0, -0.55);
        b.add(T.box, WOOD, p[0], y + 0.45, p[1], 1.9, 0.07, 0.36, yaw);              // seat
    }

    // Local dimensions in metres. Convert around each prop's foot so
    // surveyed positions and spacing stay in course coordinates.
    var LIFE_SIZE = { cart: 1.1, washer: 1, bin: 1.3, bench: 1, shelter: 1, rake: 1, teemarker: 1, wall: 1 };
    function lifeSize(b, k, ox, oy, oz, lift) {
        return {
            bushes: b.bushes,
            add: function (geo, hex, x, y, z, sx, sy, sz, yaw, pitch, roll) {
                b.add(geo, hex, ox + (x - ox) * k, oy + lift + (y - oy) * k, oz + (z - oz) * k,
                    sx * k, sy * k, sz * k, yaw, pitch, roll);
            }
        };
    }

    var BUILD = {
        flowers: flowers, fescue: fescue, shrub: shrub, tallhed: tallhed, teemat: teeMat, teemarker: teeMarker, washer: washer,
        bin: bin, cart: cart, rake: rake, bench: bench, wall: wall, shelter: shelter
    };

    /* ── the life ──────────────────────────────────────────────────────── */

    /* The birds, ducks and butterflies are modelled in metres too, which a
       long hole draws at a metre to the unit. A real course has LONG_M of
       them to the unit, and there a duck came out three metres long. */
    function lifeScale(hole) {
        return G3.realHole && G3.realHole(hole) ? 1 / G3.CONFIG.LONG_M : 1;
    }

    function wingGeo(span, chord) {
        // One wing as a flat triangle, root at the origin, reaching out +x.
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute([
            0, 0, chord * 0.5, span, 0, -chord * 0.2, 0, 0, -chord * 0.5,
            0, 0, -chord * 0.5, span, 0, -chord * 0.2, 0, 0, chord * 0.5
        ], 3));
        g.computeVertexNormals();
        return g;
    }

    /* A flock that circles the hole. Birds are seen against the sky from a
       long way below, so they are shapes rather than models: a body and two
       wings that beat, and glide for a beat every so often, the way a real
       flock does. On a links course they are gulls — bigger, paler, slower,
       and gliding more than they flap. */
    function flock(group, hole, look) {
        var b = hole.bounds, rnd = seeded(hole.name.length * 7919 + Math.round(b.maxZ * 13));
        var cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
        var top = Math.max(hole.tee.y || 0, hole.cup.y || 0);
        var n = look.flock || 5 + Math.floor(rnd() * 3), i;
        var size = look.size || (look.gull ? 1.5 : 1);
        var mat = new THREE.MeshLambertMaterial({ color: look.bird, side: THREE.DoubleSide });
        var wing = wingGeo(0.42 * size, 0.24 * size);
        var body = new THREE.ConeGeometry(0.06 * size, 0.42 * size, 5);
        body.rotateX(Math.PI / 2);
        var f = {
            cx: cx, cz: cz,
            R: Math.max(12, Math.hypot(b.maxX - b.minX, b.maxZ - b.minZ) * 0.35),
            y: top + 9 + rnd() * 4,
            w: (0.12 + rnd() * 0.06) * (rnd() < 0.5 ? -1 : 1) * (look.gull ? 0.7 : 1),
            a0: rnd() * Math.PI * 2,
            gull: look.gull,
            birds: []
        };
        /* One draw for all the bodies and one for each side's wings: three a
           bird was twenty-odd draws for a hundred triangles. The groups below
           are only the sums; stepFlock copies them into the instances. */
        var other = wing.clone().scale(-1, 1, 1);
        // Mirrored, so wound the other way: put it back.
        for (i = 0; i < 6; i += 3) {
            ['position', 'normal'].forEach(function (k) {
                var a = other.attributes[k], x = [a.getX(i), a.getY(i), a.getZ(i)];
                a.setXYZ(i, a.getX(i + 2), a.getY(i + 2), a.getZ(i + 2));
                a.setXYZ(i + 2, x[0], x[1], x[2]);
            });
        }
        other.computeVertexNormals();
        f.drawn = [body, wing, other].map(function (geo) {
            var m = new THREE.InstancedMesh(geo, mat, n);
            m.name = 'flock';
            m.frustumCulled = false;       // it is three.js's one bird at the origin that it would test
            group.add(m);
            return m;
        });
        for (i = 0; i < n; i++) {
            var g = new THREE.Group(), l = new THREE.Object3D(), r = new THREE.Object3D();
            g.add(l);
            g.add(r);
            f.birds.push({
                g: g, l: l, r: r,
                dx: (rnd() - 0.5) * 4, dy: (rnd() - 0.5) * 1.2, dz: (rnd() - 0.5) * 4,
                ph: rnd() * 6.28, beat: (look.gull ? 6 : 10) + rnd() * 2
            });
        }
        /* Life size, a flock circling the whole estate would be specks doing
           180 km/h. Over a real hole it circles the hole being played, some
           twenty-five metres up, at a bird's own pace. */
        var k = lifeScale(hole);
        if (k < 1) {
            var hx = hole.cup.x - hole.tee.x, hz = hole.cup.z - hole.tee.z;
            f.cx = hole.tee.x + hx * 0.5;
            f.cz = hole.tee.z + hz * 0.5;
            f.R = Math.max(10, Math.hypot(hx, hz) * 0.35);
            f.y = top + 4 + rnd() * 1.5;
            f.w = (f.w < 0 ? -1 : 1) * (look.gull ? 9 : 11) * k / f.R;
            f.loose = 0.4;
            f.birds.forEach(function (bd) {
                bd.g.scale.setScalar(k);
                bd.dx *= f.loose; bd.dy *= f.loose; bd.dz *= f.loose;
            });
        }
        live.birds.push(f);
    }

    function stepFlock(f, t) {
        var i, k, bd, a, ox, oz, beat, glide, loose = f.loose || 1;
        for (i = 0; i < f.birds.length; i++) {
            bd = f.birds[i];
            a = f.a0 + f.w * t + Math.sin(t * 0.21 + bd.ph) * 0.05;
            // Each bird keeps its own loose station on the circle and drifts
            // about it, so the flock breathes rather than flying in formation.
            ox = Math.cos(a) * (f.R + bd.dx + Math.sin(t * 0.37 + bd.ph) * 1.2 * loose);
            oz = Math.sin(a) * (f.R + bd.dz + Math.cos(t * 0.29 + bd.ph) * 1.2 * loose);
            bd.g.position.set(f.cx + ox, f.y + bd.dy + Math.sin(t * 0.5 + bd.ph) * 0.6 * loose, f.cz + oz);
            // Facing along the circle, and banked into it.
            k = f.w > 0 ? 1 : -1;
            bd.g.rotation.set(0, -a - (k > 0 ? 0 : Math.PI), 0.32 * k, 'YXZ');
            glide = Math.sin(t * (f.gull ? 0.45 : 0.7) + bd.ph * 3) > (f.gull ? 0.1 : 0.55);
            beat = glide ? 0.12 : Math.sin(t * bd.beat + bd.ph) * 0.7;
            bd.l.rotation.z = beat;
            bd.r.rotation.z = -beat;
            bd.g.updateMatrixWorld();
            f.drawn[0].setMatrixAt(i, bd.g.matrixWorld);
            f.drawn[1].setMatrixAt(i, bd.l.matrixWorld);
            f.drawn[2].setMatrixAt(i, bd.r.matrixWorld);
        }
        for (i = 0; i < 3; i++) f.drawn[i].instanceMatrix.needsUpdate = true;
    }

    /* Ducks, on any water that is not the sea. A pair to a pond, paddling a
       slow figure of eight inside its banks and turning the way they swim.
       Merged into 1 vertex-colored mesh per duck (1 draw instead of 4) and
       capped to the 6 ponds nearest the active hole on large multi-stream
       estates so distant ditches do not spawn dozens of off-screen ducks. */
    function duckGeo(drake) {
        var b = new Batch();
        var plum = drake ? 0x9a9a92 : 0x8a6a48;
        var head = drake ? 0x1f6b3a : 0x7a5a3c;
        var bill = 0xe8a53a;
        b.add(T.ball, plum, 0, 0.06, 0, 0.17 * 0.8, 0.17 * 0.55, 0.17 * 1.25);
        b.add(T.ball, head, 0, 0.2, 0.17, 0.075, 0.075, 0.075);
        b.add(T.box, bill, 0, 0.19, 0.26, 0.05, 0.025, 0.08);
        var tail = new THREE.ConeGeometry(0.05, 0.12, 4).toNonIndexed();
        b.add(tail, plum, 0, 0.12, -0.22, 1, 1, 1, 0, -2.2, 0);
        tail.dispose();
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3));
        g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3));
        g.computeBoundingSphere();
        return g;
    }

    /* Where in a pond a figure of eight stays afloat all the way round: { x, z,
       ax, az }, the largest there is, or null. A pond's box is not its water:
       an island green stands in the middle of one (the owner on Over the
       Water: "the duck swam into the island"), and a traced shape is half
       lawn. The box is felt out on a grid once, and every point of the path
       has to have water a duck's length either side of it. */
    function swim(hole, p, size) {
        var N = 36, dx = p.w / N, dz = p.d / N, wet = [], i, k, m, g, spots = [];
        for (k = 0; k < N; k++) for (i = 0; i < N; i++) {
            g = groundAt(hole, p.x + (i + 0.5) * dx, p.z + (k + 0.5) * dz);
            wet.push(!g || g.y < p.y - 0.05);
        }
        function open(x, z) {
            var ci = Math.floor((x - p.x) / dx), ck = Math.floor((z - p.z) / dz);
            return ci >= 0 && ck >= 0 && ci < N && ck < N && wet[ck * N + ci];
        }
        var room = 0.42 * size;
        function clear(x, z) {
            return open(x, z) && open(x - room, z) && open(x + room, z) && open(x, z - room) && open(x, z + room);
        }
        function round(cx, cz, ax, az) {
            for (var j = 0; j < 40; j++) {
                var a = j / 40 * Math.PI * 2;
                if (!clear(cx + Math.sin(a) * ax, cz + Math.sin(a * 2) * az * 0.6)) return false;
            }
            return true;
        }
        for (k = 1; k < 12; k++) for (i = 1; i < 12; i++) {
            var x = p.x + p.w * i / 12, z = p.z + p.d * k / 12;
            if (clear(x, z)) spots.push({ x: x, z: z, off: Math.hypot(i - 6, k - 6) });
        }
        spots.sort(function (a, b) { return a.off - b.off; });      // the middle first
        var W = Math.max(0.4, p.w / 2 - 0.9), D = Math.max(0.4, p.d / 2 - 0.9), sq = Math.min(W, D);
        var sizes = [1, 0.75, 0.5, 0.35, 0.25, 0.16, 0.1];
        for (m = 0; m < sizes.length; m++) {
            var ways = [[W, D], [sq, sq], [W, sq * 0.4], [sq * 0.4, D]];
            for (i = 0; i < spots.length; i++) for (k = 0; k < ways.length; k++) {
                var ax = ways[k][0] * sizes[m], az = ways[k][1] * sizes[m];
                if (Math.max(ax, az) < 0.6 * size) continue;        // turning on the spot
                if (round(spots[i].x, spots[i].z, ax, az)) return { x: spots[i].x, z: spots[i].z, ax: ax, az: az };
            }
        }
        return null;
    }

    function ducks(group, hole, sea) {
        if (sea) return;
        var size = lifeScale(hole);
        var w = hole.water || [], ponds = [], i, k;
        for (i = 0; i < w.length; i++) {
            var p = w[i];
            if (p.w < 3 || p.d < 3 || p.grid || p.hot) continue;
            ponds.push({ p: p, idx: i });
        }
        if (ponds.length > 6) {
            var refX = hole.tee && hole.cup ? (hole.tee.x + hole.cup.x) * 0.5 : (hole.tee ? hole.tee.x : 0);
            var refZ = hole.tee && hole.cup ? (hole.tee.z + hole.cup.z) * 0.5 : (hole.tee ? hole.tee.z : 0);
            ponds.sort(function (a, b) {
                var da = Math.hypot(a.p.x + a.p.w / 2 - refX, a.p.z + a.p.d / 2 - refZ);
                var db = Math.hypot(b.p.x + b.p.w / 2 - refX, b.p.z + b.p.d / 2 - refZ);
                return da - db;
            });
        }
        // The six nearest that have room, felt out in that order: it is not free.
        ponds = ponds.reduce(function (out, o) {
            if (out.length < 6 && (o.way = swim(hole, o.p, size))) out.push(o);
            return out;
        }, []);
        if (!ponds.length) return;
        var duckMat = new THREE.MeshLambertMaterial({ vertexColors: true });
        var drakeTpl = duckGeo(true), henTpl = duckGeo(false);
        for (i = 0; i < ponds.length; i++) {
            var p = ponds[i].p, pi = ponds[i].idx;
            var way = ponds[i].way, ax = way.ax, az = way.az;
            // A life-size duck paddles at 0.7 m/s at most.
            var slow = size < 1 ? Math.min(1, 0.7 * size / (0.09 * Math.hypot(ax, az * 1.2))) : 1;
            for (k = 0; k < 2; k++) {
                var d = new THREE.Mesh((k === 0 ? drakeTpl : henTpl).clone(), duckMat);
                d.castShadow = size >= 1;       // life-size, its shade on the water is a few pixels
                d.scale.setScalar(size);
                group.add(d);
                live.ducks.push({
                    g: d, cx: way.x, cz: way.z, y: p.y,
                    ax: ax, az: az, size: size,
                    w: (0.09 + k * 0.012) * slow, ph: k * 0.9 + pi, lx: 0, lz: 0
                });
            }
        }
        drakeTpl.dispose();
        henTpl.dispose();
    }

    function stepDuck(d, t) {
        var a = d.ph + d.w * t;
        var x = d.cx + Math.sin(a) * d.ax, z = d.cz + Math.sin(a * 2) * d.az * 0.6;
        var vx = x - d.lx, vz = z - d.lz;
        d.g.position.set(x, d.y + Math.sin(t * 1.7 + d.ph) * 0.012 * d.size, z);
        if (vx * vx + vz * vz > 1e-8 * d.size * d.size) d.g.rotation.y = Math.atan2(vx, vz);
        d.g.rotation.z = Math.sin(t * 1.3 + d.ph) * 0.04;
        d.lx = x;
        d.lz = z;
    }

    /* One side of a butterfly, flying towards +z: a fore wing, a hind wing and
       half the body, pale at the root with a dark hem and a spot. */
    function wingGeo() {
        var pos = [], nor = [], col = [], k;
        function put(p, y, tone) { pos.push(p[0], y, p[1]); nor.push(0, 1, 0); col.push(tone, tone, tone); }
        function lobe(root, rim, y) {
            var mid = rim.map(function (p) { return [root[0] + (p[0] - root[0]) * 0.8, root[1] + (p[1] - root[1]) * 0.8]; });
            for (k = 0; k + 1 < rim.length; k++) {
                put(root, y, 0.7); put(mid[k], y, 1.05); put(mid[k + 1], y, 1.05);
                put(mid[k], y, 0.34); put(rim[k], y, 0.12); put(rim[k + 1], y, 0.12);
                put(mid[k], y, 0.34); put(rim[k + 1], y, 0.12); put(mid[k + 1], y, 0.34);
            }
        }
        lobe([0.004, 0.006], [[0.012, 0.03], [0.05, 0.062], [0.082, 0.066], [0.092, 0.05], [0.08, 0.022], [0.06, 0.004], [0.02, -0.002]], 0);
        lobe([0.004, -0.004], [[0.03, 0.004], [0.062, -0.002], [0.07, -0.024], [0.056, -0.046], [0.034, -0.052], [0.014, -0.034]], -0.002);
        [[0.052, 0.036]].forEach(function (c) {
            for (k = 0; k < 4; k++) { put(c, 0.0015, 0.12); put([c[0] + 0.008 * Math.cos(k * 1.571), c[1] + 0.008 * Math.sin(k * 1.571)], 0.0015, 0.12); put([c[0] + 0.008 * Math.cos((k + 1) * 1.571), c[1] + 0.008 * Math.sin((k + 1) * 1.571)], 0.0015, 0.12); }
        });
        [[[0, 0.034], [0.006, 0.01], [0, -0.045]]].forEach(function (b) { b.forEach(function (p) { put(p, 0.004, 0.08); }); });
        return shapeOf(pos, nor, col);
    }

    /* Butterflies, over the flower patches: two wings that clap shut and open
       again many times a second, wandering about the patch on a path that
       never quite repeats. */
    function butterflies(group, hole, dressing) {
        var patches = (dressing || []).filter(function (it) { return it.kind === 'flowers'; });
        var cols = [0xfdfbf3, 0xf6d743, 0xf0913a, 0x7fb3f0], i, k, n = 0;
        // The wings are 22 cm across in metres, so half that is still a big one.
        var size = lifeScale(hole), real = size < 1;
        var turf = real && G3.render && G3.render.grassHeight ? G3.render.grassHeight('rough') : MAT.rough;
        for (i = 0; i < patches.length && n < 6; i += 2) {
            var it = patches[i], g = groundAt(hole, it.x, it.z);
            if (!g) continue;
            var mat = new THREE.MeshLambertMaterial({ color: cols[n % cols.length], side: THREE.DoubleSide });
            mat.vertexColors = true;
            mat.color.multiplyScalar(0.85);
            var wing = wingGeo();
            var bf = new THREE.Group(), l = new THREE.Mesh(wing, mat), r = new THREE.Mesh(wing, mat);
            r.scale.x = -1;
            bf.add(l);
            bf.add(r);
            bf.scale.setScalar(real ? size * 0.5 : 1);
            group.add(bf);
            live.flies.push({
                g: bf, l: l, r: r, x: it.x, z: it.z, y: g.y + turf + 0.25 * size, size: size,
                rr: real ? it.r * 0.32 : it.r + 0.4, ph: n * 1.7 + it.r, lx: it.x, lz: it.z
            });
            n++;
        }
        for (k = 0; k < live.flies.length; k++) stepFly(live.flies[k], 0);
    }

    function stepFly(f, t) {
        var a = t * 0.9 + f.ph;
        var x = f.x + Math.sin(a) * f.rr * Math.cos(a * 0.37 + f.ph);
        var z = f.z + Math.cos(a * 1.13) * f.rr * Math.sin(a * 0.29 + 1);
        var y = f.y + (0.35 * (0.5 + 0.5 * Math.sin(a * 1.9 + f.ph)) + 0.12 * Math.sin(t * 7 + f.ph)) * f.size;
        var vx = x - f.lx, vz = z - f.lz;
        f.g.position.set(x, y, z);
        if (vx * vx + vz * vz > 1e-8 * f.size * f.size) f.g.rotation.y = Math.atan2(vx, vz);
        var flap = 0.25 + 1.0 * Math.abs(Math.sin(t * 16 + f.ph));
        f.l.rotation.z = flap;
        f.r.rotation.z = -flap;
        f.lx = x;
        f.lz = z;
    }

    /* ── the worlds round the drawn holes ─────────────────────────────────

       A mini golf hole is a slab standing on something — the sea, a quarry
       floor, an arcade carpet, the moon — and for a long while the something
       was all there was: a model on a table, with an empty horizon behind it.
       Each theme now gets a little world of its own round the slab: a
       lighthouse out at sea with its lamp turning, gears the size of houses
       grinding round the clockwork course, a Ferris wheel over the fairground,
       a volcano smoking behind the cinder cone, sheep on the highland,
       penguins on the ice, a rocket on the moon and a satellite going over.

       The rules are the long game's with one difference. Nothing here is
       solid and nothing here is on the hole: every piece stands off the
       slab, outside its bounds by a clear margin, so the ball can never pass
       through any of it. The difference is the camera. A drawn hole is
       watched from just behind the tee, so nothing is put in the corridor
       behind it — the one place a prop would stand between the player and the
       shot.

       Built the same way as the dressing: everything still goes into one
       lit mesh and one unlit one (for the things that glow), and the things
       that move are a handful of small groups, each one of six motions —
       turn, bob, smoke, rise, wander, leap. */

    var rigs = [];          // everything in the world that moves

    // The shapes the worlds are built from, beyond the dressing's.
    function moreTemplates() {
        if (T.cone) return;
        T.cone = new THREE.ConeGeometry(1, 1, 8).toNonIndexed();
        T.ring = new THREE.TorusGeometry(1, 0.22, 4, 16).toNonIndexed();
        T.disc = new THREE.CylinderGeometry(1, 1, 1, 14).toNonIndexed();
        T.frustum = new THREE.CylinderGeometry(0.2, 1, 1, 12).toNonIndexed();
        // A mill chimney's taper: a little narrower at the top than the foot.
        T.taper = new THREE.CylinderGeometry(0.72, 1, 1, 10).toNonIndexed();
        // A window: one face towards +z, which is all of a window anyone sees.
        T.quad = new THREE.PlaneGeometry(1, 1).toNonIndexed();
        // A dome: the top half of a ball, its rim at y = 0.
        T.dome = new THREE.SphereGeometry(1, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2).toNonIndexed();
        /* A ridge roof: a prism with its ridge along x, a unit wide in z and a
           unit tall, standing on y = 0 — gable ends at the two sides. */
        var pr = new THREE.BufferGeometry(), A = [-0.5, 0, -0.5], B = [-0.5, 0, 0.5], C = [-0.5, 1, 0],
            D = [0.5, 0, -0.5], E = [0.5, 0, 0.5], F = [0.5, 1, 0];
        pr.setAttribute('position', new THREE.Float32BufferAttribute([].concat(
            A, B, C, D, F, E,           // the gables
            B, F, C, B, E, F,           // the front slope
            A, F, D, A, C, F,           // the back slope
            A, E, B, A, D, E), 3));     // the underside
        pr.computeVertexNormals();
        T.prism = pr;
    }

    // A spot in a band round the hole: `inner` to `outer` units out from the
    // edge of its bounds, on a bearing from its middle, kept out of the
    // corridor behind the tee the camera watches from.
    function placer(hole, rnd) {
        var b = hole.bounds, cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
        var hx = (b.maxX - b.minX) / 2, hz = (b.maxZ - b.minZ) / 2;
        var dx = hole.cup.x - hole.tee.x, dz = hole.cup.z - hole.tee.z, L = Math.hypot(dx, dz) || 1;
        var ux = dx / L, uz = dz / L;
        var api = {
            cx: cx, cz: cz, hx: hx, hz: hz,
            // Out of the camera's corridor and off the hole's own footprint.
            clear: function (x, z, m) {
                var ax = x - hole.tee.x, az = z - hole.tee.z;
                var along = ax * ux + az * uz, across = Math.abs(ax * uz - az * ux);
                // The prop's own size counts, as much here as at the hole.
                if (along < 2 + m && along > -16 - m && across < 7 + m) return false;
                return !(x > b.minX - m && x < b.maxX + m && z > b.minZ - m && z < b.maxZ + m);
            },
            /* Somewhere the player will look: beyond the far end of the
               hole along the line of play, and off to one side of it so the
               flag is not standing in front of it. For the landmarks — a
               lighthouse put on a random bearing is a lighthouse behind you. */
            ahead: function (dist, side) {
                var c = ux, s = uz;
                var edge = Math.min(Math.abs(c) > 1e-6 ? hx / Math.abs(c) : 1e9,
                                    Math.abs(s) > 1e-6 ? hz / Math.abs(s) : 1e9);
                var k = rnd() < 0.5 ? -1 : 1;
                return { x: cx + c * (edge + dist) + s * side * k, z: cz + s * (edge + dist) - c * side * k, a: Math.atan2(s, c) };
            },
            spot: function (inner, outer, m) {
                for (var k = 0; k < 40; k++) {
                    var a = rnd() * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
                    var edge = Math.min(Math.abs(c) > 1e-6 ? hx / Math.abs(c) : 1e9,
                                        Math.abs(s) > 1e-6 ? hz / Math.abs(s) : 1e9);
                    var d = edge + inner + (outer - inner) * rnd();
                    var x = cx + c * d, z = cz + s * d;
                    if (api.clear(x, z, (m || 1) + 1.2)) return { x: x, z: z, a: a };
                }
                return null;
            }
        };
        return api;
    }

    function rig(o) { rigs.push(o); return o; }

    /* ── Curio Hall's rooms (the owner on Lighthouse, 4/10: "Backgrounds could
       be imtpvenmed on these courers") ──

       Each of the three halls stood in an empty dark. Each has a room now: a
       set piece across the far end, square to the line of play and wide enough
       to fill a phone's picture, and a floor of its own round the hole. All of
       it stands outside the hole's box, and none of it is solid. */
    function hallOf(w) {
        var b = w.hole.bounds, cx = (b.minX + b.maxX) / 2, cz = (b.minZ + b.maxZ) / 2;
        /* Its own frame: the middle of the hole, +z the way the tee looks at
           the cup, so the set stands square to the first picture. */
        var h = w.hole, yaw = Math.atan2(h.cup.x - h.tee.x, h.cup.z - h.tee.z), c = Math.abs(Math.cos(yaw)), s = Math.abs(Math.sin(yaw));
        var hx = (b.maxX - b.minX) / 2, hz = (b.maxZ - b.minZ) / 2, g = new THREE.Group();
        g.position.set(cx, w.ground(cx, b.maxZ + 6), cz);
        g.rotation.y = yaw;
        w.group.add(g);
        return { g: g, hx: hx * c + hz * s, hz: hz * c + hx * s, end: hz * c + hx * s };
    }
    function hallMat(hex, glow, o) {
        var m = { color: hex, emissive: glow || 0x000000, fog: false };
        for (var k in o) m[k] = o[k];
        return new THREE.MeshLambertMaterial(m);
    }
    function put(g, geo, mat, x, y, z) {
        var m = new THREE.Mesh(geo, mat);
        m.position.set(x, y, z);
        g.add(m);
        return m;
    }
    // A round floor under the hole with a lit rim.
    function hallFloor(H, hex, rim) {
        var r = Math.max(H.hx, H.hz) + 9;
        var f = put(H.g, new THREE.CircleGeometry(r, 72), new THREE.MeshLambertMaterial({ color: hex }), 0, 0.04, 0);
        f.rotation.x = -Math.PI / 2;
        f.receiveShadow = true;
        var e = put(H.g, new THREE.RingGeometry(r - 0.22, r, 96), new THREE.MeshBasicMaterial({ color: rim }), 0, 0.06, 0);
        e.rotation.x = -Math.PI / 2;
    }

    /* The playroom (Chain Reaction): what a toy sees. Papered walls a long way
       off with a window on the side the sun comes in from, a rug on the
       boards, the lanes standing on wooden blocks, and round them the things a
       child has left on the floor, each as big as a house. */
    function letterMat(ch, hex) {
        var c = document.createElement('canvas'), x = c.getContext('2d'), col = '#' + new THREE.Color(hex).getHexString();
        c.width = c.height = 256;
        x.fillStyle = '#e8cfa0'; x.fillRect(0, 0, 256, 256);
        x.strokeStyle = col; x.lineWidth = 20; x.strokeRect(24, 24, 208, 208);
        x.fillStyle = col; x.textAlign = 'center'; x.textBaseline = 'middle';
        x.font = '700 168px Georgia, serif';
        x.fillText(ch, 128, 138);
        var t = new THREE.CanvasTexture(c);
        t.anisotropy = 4;
        return new THREE.MeshLambertMaterial({ map: t });
    }
    function wallpaper(w, h) {
        var c = document.createElement('canvas'), x = c.getContext('2d'), i;
        c.width = c.height = 256;
        x.fillStyle = '#a9c2ba'; x.fillRect(0, 0, 256, 256);
        x.fillStyle = '#c3d5cb'; x.fillRect(0, 0, 128, 256);
        x.fillStyle = '#efd48c';
        for (i = 0; i < 2; i++) {
            // A small star on every stripe.
            x.beginPath();
            for (var k = 0; k < 10; k++) {
                var a = k * Math.PI / 5 - Math.PI / 2, r = k % 2 ? 7 : 17;
                x.lineTo(64 + i * 128 + Math.cos(a) * r, 64 + i * 128 + Math.sin(a) * r);
            }
            x.fill();
        }
        var t = new THREE.CanvasTexture(c);
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(w / 5, h / 5);
        t.anisotropy = 4;
        return new THREE.MeshLambertMaterial({ map: t, emissive: 0x2a2c28, fog: false });
    }
    /* A piece built of plain-coloured meshes, painted into a batch where it
       stands and taken off the scene: one draw for a whole room of toys. A mesh
       marked `userData.own` stays itself. */
    function bank(batch, piece) {
        var e = new THREE.Euler(), q = new THREE.Quaternion(), at = new THREE.Vector3(), s = new THREE.Vector3(), done = [];
        piece.updateWorldMatrix(true, true);
        piece.traverse(function (m) {
            if (!m.isMesh || m.userData.own) return;
            m.matrixWorld.decompose(at, q, s);
            e.setFromQuaternion(q, 'YXZ');
            batch.add(m.geometry.toNonIndexed(), m.material.color.getHex(), at.x, at.y, at.z, s.x, s.y, s.z, e.y, e.x, e.z);
            done.push(m);
        });
        done.forEach(function (m) { if (m.parent) m.parent.remove(m); m.geometry.dispose(); });
    }

    function playroom(w) {
        var H = hallOf(w), hole = w.hole, y0 = w.ground(w.cx, hole.bounds.maxZ + 6), i, k, p, m;
        var X = H.hx + 26, Z0 = -H.hz - 24, Z1 = H.end + 24, HT = 30, D = Z1 - Z0, zm = (Z0 + Z1) / 2;
        var HUES = [0xc8402f, 0xe0ad35, 0x3a6fae, 0x6f9a3c, 0x7a4f9c, 0xd9772b], ivory = hallMat(0xf0e8d6, 0x2a2822);
        function lam(c) { return new THREE.MeshLambertMaterial({ color: c }); }
        var loose = [];
        function solid(geo, mat, x, y, z) { var q = put(H.g, geo, mat, x, y, z); loose.push(q); return q; }
        // The woodwork and the curtains: one mesh, clear of the haze like the walls.
        var room = new Batch();
        // The walls, their skirting, and the picture rail.
        [[2 * X, 0, Z1, Math.PI], [2 * X, 0, Z0, 0], [D, X, zm, -Math.PI / 2], [D, -X, zm, Math.PI / 2]].forEach(function (q) {
            put(H.g, new THREE.PlaneGeometry(q[0], HT), wallpaper(q[0], HT), q[1], HT / 2, q[2]).rotation.y = q[3];
            [[2.6, 1.3, 0.8], [0.7, 15, 0.5]].forEach(function (b) {
                var rail = put(H.g, new THREE.BoxGeometry(q[0], b[0], b[2]), ivory, q[1], b[1], q[2]);
                rail.rotation.y = q[3];
                bank(room, rail);
            });
        });
        // Two windows down the far wall and one in each side: a bright pane in a painted frame.
        function window3(x, z, yaw) {
            var g = new THREE.Group(), a, sky = new THREE.MeshBasicMaterial({ color: 0xd3ebf5, fog: false }), cloth = hallMat(0xd98a72, 0x3a1c14);
            g.position.set(x, 15.5, z); g.rotation.y = yaw;
            put(g, new THREE.PlaneGeometry(9, 13), sky, 0, 0, 0.3).userData.own = true;
            for (a = -1; a <= 1; a++) put(g, new THREE.BoxGeometry(0.5, 13.6, 0.6), ivory, a * 4.6, 0, 0.5);
            for (a = -1; a <= 1; a++) put(g, new THREE.BoxGeometry(9.7, 0.5, 0.6), ivory, 0, a * 6.6, 0.5);
            put(g, new THREE.BoxGeometry(11.5, 0.5, 1.6), ivory, 0, -7, 0.9);
            for (a = -1; a <= 1; a += 2) for (k = 0; k < 5; k++) {
                put(g, new THREE.CylinderGeometry(0.42, 0.52, 15, 10), cloth, a * (5.2 + k * 0.62), -0.2, 1 + (k % 2) * 0.25);
            }
            H.g.add(g);
            bank(room, g);
        }
        window3(-10, Z1, Math.PI); window3(10, Z1, Math.PI);
        window3(X, zm, -Math.PI / 2); window3(-X, zm, Math.PI / 2);
        m = room.mesh();
        m.material = hallMat(0xffffff, 0x2a2822, { vertexColors: true });
        m.castShadow = false;
        w.group.add(m);
        // The rug.
        [[0xb4473a, 0], [0xe6d3a8, 0.9], [0x3d6d8c, 1.5]].forEach(function (q, n) {
            var r = put(H.g, new THREE.PlaneGeometry(2 * H.hx + 13 - 2 * q[1], 2 * H.hz + 13 - 2 * q[1]), lam(q[0]), 0, 0.05 + n * 0.02, 0);
            r.rotation.x = -Math.PI / 2;
            r.receiveShadow = true;
        });
        // Wooden blocks under the lanes, a pair every few units, so they stand on something.
        var stack = [], o = new THREE.Object3D(), tint = new THREE.Color(), wood = [0xc99a5e, 0xb98346, 0xd6ab6e];
        hole.pads.forEach(function (pad) {
            if (pad.gate || pad.turn || pad.w < 1.5) return;
            var top = (pad.y || 0) - 0.55, c = Math.max(1, Math.round(pad.d / 3.4));
            for (i = 0; i < c; i++) for (k = -1; k <= 1; k += 2) {
                var y = y0, u = 0, hh;
                o.position.x = pad.x + pad.w / 2 + k * (pad.w / 2 - 0.85);
                o.position.z = pad.z + pad.d * (i + 0.5) / c;
                for (; y < top - 0.05; y += hh) {
                    hh = Math.min(1.1, top - y);
                    o.position.y = y + hh / 2;
                    o.scale.set(1.1, hh, 1.1);
                    o.rotation.y = (u++ % 2 ? 0.09 : -0.06) * k;
                    o.updateMatrix();
                    stack.push(o.matrix.clone());
                }
            }
        });
        if (stack.length) {
            m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), lam(0xffffff), stack.length);
            stack.forEach(function (q, n) { m.setMatrixAt(n, q); m.setColorAt(n, tint.setHex(wood[n % 3])); });
            m.castShadow = m.receiveShadow = true;
            m.frustumCulled = false;
            w.group.add(m);
        }
        // Letter blocks, in heaps.
        var WORD = 'NESKILGOLF';
        for (i = 0; i < 7; i++) {
            p = w.spot(3.5, 13, 2);
            if (!p) continue;
            var s = 2 + w.rnd() * 0.7, high = 1 + (i % 3 === 0 ? 1 : 0);
            for (k = 0; k < high; k++) {
                m = put(w.group, new THREE.BoxGeometry(s, s, s), letterMat(WORD.charAt((i * 2 + k) % 10), HUES[(i + k) % 6]), p.x, y0 + s * (k + 0.5), p.z);
                m.rotation.y = w.rnd() * 6.28;
                m.castShadow = m.receiveShadow = true;
            }
        }
        // Crayons, lying where they rolled.
        for (i = 0; i < 6; i++) {
            p = w.spot(3, 14, 2.4);
            if (!p) continue;
            var g = new THREE.Group(), hue = lam(HUES[i]);
            put(g, new THREE.CylinderGeometry(0.42, 0.42, 4.2, 16), hue, 0, 0, 0);
            put(g, new THREE.CylinderGeometry(0.44, 0.44, 0.3, 16), lam(0x2c2a28), 0, 1.5, 0);
            put(g, new THREE.CylinderGeometry(0.44, 0.44, 0.3, 16), lam(0x2c2a28), 0, -1.5, 0);
            put(g, new THREE.CylinderGeometry(0.12, 0.36, 0.8, 16), hue, 0, 2.5, 0);
            g.position.set(p.x, y0 + 0.43, p.z);
            g.rotation.set(Math.PI / 2, 0, w.rnd() * 6.28);
            w.group.add(g);
            bank(w.b, g);
        }
        // A humming top, still going.
        if ((p = w.spot(4, 9, 2))) {
            var top = new THREE.Group(), tb = new Batch();
            for (i = 0; i < 8; i++) {
                put(top, new THREE.CylinderGeometry(1.5, 0.12, 1.5, 4, 1, false, i * Math.PI / 4, Math.PI / 4), lam(HUES[i % 4]), 0, 0.85, 0);
                put(top, new THREE.CylinderGeometry(0.3, 1.5, 0.6, 4, 1, false, i * Math.PI / 4, Math.PI / 4), lam(HUES[(i + 1) % 4]), 0, 1.9, 0);
            }
            put(top, new THREE.CylinderGeometry(0.1, 0.1, 1.2, 10), lam(0xe8cfa0), 0, 2.7, 0);
            put(top, new THREE.SphereGeometry(0.24, 12, 10), lam(HUES[0]), 0, 3.3, 0);
            bank(tb, top);
            m = tb.mesh();
            m.castShadow = true;
            m.rotation.z = 0.1;
            spinner(w.group, p.x, y0, p.z, 'y', 4.5).add(m);
        }
        // Stacking rings, a striped ball, and a toy chest against the far wall.
        var t = new THREE.Group();
        put(t, new THREE.CylinderGeometry(0.3, 0.3, 6, 14), lam(0xe8cfa0), 0, 3, 0);
        for (i = 0; i < 5; i++) put(t, new THREE.TorusGeometry(1.9 - i * 0.28, 0.55, 12, 32), lam(HUES[i]), 0, 0.6 + i * 1.05, 0).rotation.x = Math.PI / 2;
        t.position.set(-H.hx - 7, 0, H.end + 6);
        H.g.add(t);
        var ball = new THREE.Group();
        for (i = 0; i < 6; i++) put(ball, new THREE.SphereGeometry(2.6, 8, 20, i * Math.PI / 3, Math.PI / 3), lam(i % 2 ? 0xf0e8d6 : HUES[i / 2]), 0, 0, 0);
        ball.position.set(H.hx + 8, 2.6, H.end + 4);
        ball.rotation.set(0.5, 0.4, 0.3);
        H.g.add(ball);
        // The chest: painted, with panels, a lid that stands open a hand's breadth and a brass lock.
        var chest = lam(0x4f8076), trim = lam(0xe8dcc0), cx = -14;
        solid(new THREE.BoxGeometry(13, 5.4, 5), chest, cx, 2.7, Z1 - 4);
        for (i = -1; i <= 1; i++) solid(new THREE.BoxGeometry(3.5, 3.6, 0.2), trim, cx + i * 4.2, 2.7, Z1 - 6.5);
        for (i = -1; i <= 1; i++) solid(new THREE.BoxGeometry(3.0, 3.1, 0.24), chest, cx + i * 4.2, 2.7, Z1 - 6.55);
        solid(new THREE.BoxGeometry(13.6, 0.7, 5.6), trim, cx, 6.1, Z1 - 3.8).rotation.x = 0.12;
        solid(new THREE.BoxGeometry(1, 1.2, 0.3), lam(0xd2a03c), cx, 5.2, Z1 - 6.6);
        // A shelf's worth of picture books, leaning, on the other side.
        for (i = 0; i < 9; i++) {
            var bh = 6 + w.rnd() * 2.6;
            solid(new THREE.BoxGeometry(1.1, bh, 4.6), lam(HUES[i % 6]), 8.5 + i * 1.16, bh / 2, Z1 - 3.4);
            solid(new THREE.BoxGeometry(1.12, 0.35, 0.1), trim, 8.5 + i * 1.16, bh * 0.8, Z1 - 5.72);
        }
        [t, ball].concat(loose).forEach(function (q) { bank(w.b, q); });
    }

    // The music room: velvet between two gilt columns, organ pipes, footlights.
    function concertHall(w) {
        var H = hallOf(w), W = 72, HT = 17, z = H.end + 17, i, k, x;
        hallFloor(H, 0x3a2016, 0xf2c14e);
        var geo = new THREE.PlaneGeometry(W, HT, 232, 1), p = geo.attributes.position;
        for (i = 0; i < p.count; i++) {
            x = p.getX(i);
            p.setZ(i, 0.55 * Math.sin(x * 1.9) + 0.25 * Math.sin(x * 4.3 + 1));
        }
        geo.computeVertexNormals();
        put(H.g, geo, hallMat(0x7c1020, 0x1c0408, { side: THREE.DoubleSide }), 0, HT / 2, z).rotation.y = Math.PI;
        var gilt = hallMat(0xe2b04a, 0x4a3008), pale = hallMat(0xf3dfae, 0x3a2c10);
        // The pelmet: a gilt beam and a row of swags under it.
        put(H.g, new THREE.BoxGeometry(W, 1.1, 1), gilt, 0, HT - 0.3, z - 1);
        var swag = new THREE.CircleGeometry(2.1, 20, Math.PI, Math.PI), red = hallMat(0x9c1a2c, 0x26060c, { side: THREE.DoubleSide });
        for (i = -6; i <= 6; i++) {
            var sw = put(H.g, swag, red, i * 4.2, HT - 0.8, z - 1.1);
            sw.scale.y = 1.15;
        }
        for (k = -1; k <= 1; k += 2) {
            // Organ pipes, tall in the middle of each stand.
            for (i = 0; i < 9; i++) {
                var h = 5.2 + 3.6 * Math.cos((i - 4) * 0.34);
                x = k * 11 + (i - 4) * 0.86;
                put(H.g, new THREE.CylinderGeometry(0.34, 0.34, h, 14), i % 2 ? pale : gilt, x, 1.6 + h / 2, z - 2.6);
            }
            put(H.g, new THREE.BoxGeometry(9, 1.7, 1.6), hallMat(0x4a2a1c, 0x120804), k * 11, 0.85, z - 2.6);
            put(H.g, new THREE.CylinderGeometry(0.95, 1.1, HT, 20), pale, k * 21, HT / 2, z - 1.6);
        }
        var bulb = new THREE.SphereGeometry(0.2, 10, 8), lit = new THREE.MeshBasicMaterial({ color: 0xffdf9a, fog: false });
        for (i = -9; i <= 9; i++) put(H.g, bulb, lit, i * 1.9, 0.35, z - 5);
        G3.draw.fuse(H.g);
    }

    // The hall of light: silver arches over the hole, and a fanlight of the spectrum.
    function glassHall(w) {
        var H = hallOf(w), SPEC = [0xef4444, 0xf97316, 0xfacc15, 0x22c55e, 0x38bdf8, 0x4f46e5, 0x9333ea], i, k;
        var R0 = H.hx + 10, z = H.end + 15, silver = hallMat(0xdfe6fb, 0x343a66);
        hallFloor(H, 0x2b2358, 0x7df9ff);
        for (i = 0; i < 5; i++) put(H.g, new THREE.TorusGeometry(R0, 0.2, 8, 48, Math.PI), silver, 0, 0, 4 - H.hz + i * (2 * H.hz + 9) / 4);
        for (k = 0; k < 7; k++) {
            var a0 = Math.PI * k / 7;
            put(H.g, new THREE.RingGeometry(3.4, R0 + 1.5, 16, 1, a0 + 0.02, Math.PI / 7 - 0.04), new THREE.MeshBasicMaterial({
                color: SPEC[k], transparent: true, opacity: 0.42, side: THREE.DoubleSide, fog: false, depthWrite: false
            }), 0, 0, z);
            var rib = put(H.g, new THREE.BoxGeometry(0.22, R0 + 1.5, 0.3), silver, 0, 0, z);
            rib.geometry.translate(0, (R0 + 1.5) / 2, 0);
            rib.rotation.z = a0 - Math.PI / 2;
        }
        put(H.g, new THREE.TorusGeometry(3.4, 0.26, 8, 32, Math.PI), silver, 0, 0, z);
        put(H.g, new THREE.TorusGeometry(R0 + 1.5, 0.34, 8, 64, Math.PI), silver, 0, 0, z);
        G3.draw.fuse(H.g);
    }

    // The water garden: a moon gate on the lake, a colonnade, lilies and lotus.
    function waterGarden(w) {
        var H = hallOf(w), z = H.end + 16, stone = hallMat(0xfbeee2, 0x3a3038), lilies = new THREE.Group(), i, k, x, p, s, a;
        var gate = put(H.g, new THREE.TorusGeometry(6.4, 0.85, 14, 56), stone, 0, 6, z);
        gate.castShadow = true;
        put(H.g, new THREE.BoxGeometry(9, 0.9, 3), stone, 0, 0.2, z);
        for (k = -1; k <= 1; k += 2) {
            for (i = 0; i < 5; i++) {
                x = k * (10.5 + i * 3.6);
                put(H.g, new THREE.CylinderGeometry(0.42, 0.5, 6.4, 14), stone, x, 3.2, z + i * 0.5);
            }
            var beam = put(H.g, new THREE.BoxGeometry(18, 0.7, 1.2), stone, k * 17.7, 6.6, z + 1);
            beam.rotation.y = -k * 0.137;
        }
        var pad = new THREE.CircleGeometry(1, 26, 0.35, Math.PI * 2 - 0.5), petal = new THREE.SphereGeometry(1, 8, 6);
        var greens = [0x3f9a6a, 0x55ad74, 0x2f8567].map(function (c) { return new THREE.MeshLambertMaterial({ color: c, side: THREE.DoubleSide }); });
        var pinks = [0xff9ec4, 0xffd3e2].map(function (c) { return new THREE.MeshLambertMaterial({ color: c, emissive: 0x40202c }); });
        for (i = 0; i < 26; i++) {
            p = w.spot(1.5, 12, 1);
            if (!p) continue;
            s = 0.6 + w.rnd() * 0.9;
            var l = put(lilies, pad, greens[i % 3], p.x, w.ground(p.x, p.z) + 0.07 + i * 0.002, p.z);
            l.rotation.set(-Math.PI / 2, 0, w.rnd() * 6.28);
            l.scale.set(s, s, 1);
            if (i % 3) continue;
            for (k = 0; k < 7; k++) {
                a = k * 0.898;
                var q = put(lilies, petal, pinks[k % 2], p.x + Math.cos(a) * 0.2, w.ground(p.x, p.z) + 0.3, p.z + Math.sin(a) * 0.2);
                q.scale.set(0.12, 0.3, 0.05);
                q.rotation.set(0, -a + Math.PI / 2, 0);
                q.rotateX(0.55);
            }
        }
        w.group.add(lilies);
        G3.draw.fuse(lilies);
        G3.draw.fuse(H.g);
    }


    // ── the kit: things that stand still ──

    function rocks(b, x, y, z, s, hex, rnd) {
        var k = 2 + Math.floor(rnd() * 2);
        for (var i = 0; i < k; i++) {
            var f = i ? 0.5 + rnd() * 0.3 : 1;
            b.add(T.blob, hex, x + (i ? (rnd() - 0.5) * s * 1.4 : 0), y + s * f * 0.35,
                z + (i ? (rnd() - 0.5) * s * 1.4 : 0), s * f, s * f * (0.6 + rnd() * 0.3), s * f,
                rnd() * 6.28, rnd() * 0.5, rnd() * 0.5);
        }
    }
    function pine(b, x, y, z, s, leaf, snow) {
        b.add(T.post, 0x5a3f2a, x, y + s * 0.35, z, s * 0.09, s * 0.7, s * 0.09);
        b.add(T.cone, leaf, x, y + s * 1.05, z, s * 0.6, s * 1.1, s * 0.6);
        b.add(T.cone, leaf, x, y + s * 1.6, z, s * 0.42, s * 0.85, s * 0.42);
        if (snow) b.add(T.cone, 0xf4f8fb, x, y + s * 1.92, z, s * 0.2, s * 0.32, s * 0.2);
    }
    function palm(b, x, y, z, s, rnd) {
        var lean = (rnd() - 0.5) * 0.5, dir = rnd() * 6.28, px = x, pz = z, py = y, i;
        for (i = 0; i < 5; i++) {
            var t = lean * (i + 1) / 5;
            b.add(T.post, 0x8a6a45, px, py + s * 0.25, pz, s * 0.08 * (1 - i * 0.08), s * 0.52, s * 0.08, dir, t);
            px += Math.sin(dir) * Math.sin(t) * s * 0.5;
            pz += Math.cos(dir) * Math.sin(t) * s * 0.5;
            py += Math.cos(t) * s * 0.5;
        }
        for (i = 0; i < 7; i++) {
            b.add(T.box, i % 2 ? 0x3f8f3a : 0x4fa043, px, py, pz, s * 0.16, s * 0.04, s * 1.0,
                i / 7 * 6.28, 0.45 + rnd() * 0.25);
        }
        b.add(T.ball, 0x6b4a2a, px + s * 0.08, py - s * 0.08, pz, s * 0.08, s * 0.08, s * 0.08);
    }
    function crystal(b, x, y, z, s, hex, rnd) {
        b.add(T.head, hex, x, y + s * 0.6, z, s * 0.28, s, s * 0.28, rnd() * 6.28, (rnd() - 0.5) * 0.5, (rnd() - 0.5) * 0.5);
        b.add(T.head, hex, x + s * 0.3, y + s * 0.3, z - s * 0.1, s * 0.16, s * 0.55, s * 0.16, rnd() * 6.28, 0.4, -0.3);
    }
    function snowman(b, x, y, z, s, yaw) {
        b.add(T.ball, 0xf6f9fc, x, y + s * 0.4, z, s * 0.45, s * 0.42, s * 0.45);
        b.add(T.ball, 0xf6f9fc, x, y + s * 1.0, z, s * 0.32, s * 0.3, s * 0.32);
        b.add(T.ball, 0xf6f9fc, x, y + s * 1.42, z, s * 0.22, s * 0.22, s * 0.22);
        var fx = Math.sin(yaw), fz = Math.cos(yaw);
        b.add(T.cone, 0xe8762c, x + fx * s * 0.27, y + s * 1.42, z + fz * s * 0.27, s * 0.04, s * 0.2, s * 0.04, yaw, Math.PI / 2);
        b.add(T.box, 0x222222, x, y + s * 1.7, z, s * 0.3, s * 0.18, s * 0.3, yaw);
    }
    function grave(b, x, y, z, s, yaw, cross) {
        if (cross) {
            b.add(T.box, 0x8d9097, x, y + s * 0.55, z, s * 0.1, s * 1.1, s * 0.1, yaw);
            b.add(T.box, 0x8d9097, x, y + s * 0.78, z, s * 0.5, s * 0.1, s * 0.1, yaw);
        } else {
            b.add(T.box, 0x7d8189, x, y + s * 0.35, z, s * 0.55, s * 0.7, s * 0.12, yaw, 0, 0.08);
            b.add(T.disc, 0x7d8189, x, y + s * 0.7, z, s * 0.275, s * 0.12, s * 0.275, yaw, Math.PI / 2);
        }
    }
    function deadTree(b, x, y, z, s, rnd) {
        b.add(T.post, 0x3b3330, x, y + s * 0.8, z, s * 0.09, s * 1.6, s * 0.09, 0, (rnd() - 0.5) * 0.2);
        for (var i = 0; i < 4; i++) {
            var a = rnd() * 6.28, h = y + s * (0.9 + i * 0.22);
            b.add(T.post, 0x3b3330, x + Math.sin(a) * s * 0.25, h, z + Math.cos(a) * s * 0.25,
                s * 0.04, s * 0.7, s * 0.04, a, 0.9 + rnd() * 0.3);
        }
    }
    function tent(b, x, y, z, s, a, c) {
        b.add(T.post, 0xf2efe6, x, y + s * 0.45, z, s * 0.8, s * 0.9, s * 0.8);
        b.add(T.cone, a, x, y + s * 1.25, z, s * 0.95, s * 0.75, s * 0.95);
        b.add(T.cone, c, x, y + s * 1.25, z, s * 0.97, s * 0.3, s * 0.97, 0.39);
        b.add(T.post, 0x555555, x, y + s * 1.75, z, s * 0.03, s * 0.4, s * 0.03);
    }

    /* A park bandstand: an eight-sided white deck on a brick plinth,
       eight posts and a green roof with a finial, turned to face the hole. */
    function bandstand(w, x, z) {
        var y = w.ground(x, z), i, a;
        w.b.add(T.disc, 0x9a4a32, x, y + 0.3, z, 3.1, 0.6, 3.1);
        w.b.add(T.disc, WHITE, x, y + 0.66, z, 3.2, 0.12, 3.2);
        for (i = 0; i < 8; i++) {
            a = i / 8 * Math.PI * 2;
            w.b.add(T.post, WHITE, x + Math.cos(a) * 2.8, y + 2.0, z + Math.sin(a) * 2.8, 0.09, 2.7, 0.09);
            w.b.add(T.box, WHITE, x + Math.cos(a + 0.39) * 2.62, y + 1.15, z + Math.sin(a + 0.39) * 2.62, 2.1, 0.07, 0.07, -(a + 0.39) + Math.PI / 2);
        }
        w.b.add(T.disc, WHITE, x, y + 3.38, z, 3.3, 0.12, 3.3);
        w.b.add(T.cone, 0x2f6b4a, x, y + 4.15, z, 3.55, 1.5, 3.55);
        w.b.add(T.post, 0xd8b04a, x, y + 5.15, z, 0.05, 0.6, 0.05);
        w.b.add(T.ball, 0xd8b04a, x, y + 5.5, z, 0.12, 0.12, 0.12);
    }
    // A slatted park bench, its length along local x, facing `yaw`.
    function parkBench(w, x, z, yaw) {
        var y = w.ground(x, z), c = Math.cos(yaw), sn = Math.sin(yaw);
        function at(lx, lz) { return [x + lx * c + lz * sn, z - lx * sn + lz * c]; }
        var q = at(0, 0);
        w.b.add(T.box, 0x8a6440, q[0], y + 0.45, q[1], 1.6, 0.06, 0.45, yaw);
        q = at(0, -0.22);
        w.b.add(T.box, 0x8a6440, q[0], y + 0.75, q[1], 1.6, 0.32, 0.05, yaw);
        [-0.7, 0.7].forEach(function (lx) {
            var r = at(lx, 0);
            w.b.add(T.box, DARK, r[0], y + 0.24, r[1], 0.06, 0.48, 0.5, yaw);
        });
    }

    // ── the kit: things that move ──

    // A group that turns about one of its axes at a steady rate.
    function spinner(group, x, y, z, axis, w, ph) {
        var g = new THREE.Group();
        g.position.set(x, y, z);
        group.add(g);
        rig({ step: function (t) { g.rotation[axis] = (ph || 0) + w * t; } });
        return g;
    }

    /* Smoke and steam: a handful of puffs on one emitter, each rising,
       swelling and thinning out over its life and then starting again at the
       bottom, staggered so the column never empties. Grey and soft, or —
       for embers — small, bright and unlit. */
    function smoke(group, x, y, z, o) {
        var n = o.n || 6, puffs = [], i;
        var geo = o.ember ? new THREE.OctahedronGeometry(0.08, 0) : new THREE.IcosahedronGeometry(0.5, 1);
        for (i = 0; i < n; i++) {
            var m = new THREE.Mesh(geo, o.ember
                ? new THREE.MeshBasicMaterial({ color: o.colour, transparent: true, depthWrite: false })
                : new THREE.MeshLambertMaterial({ color: o.colour, transparent: true, depthWrite: false }));
            group.add(m);
            puffs.push(m);
        }
        rig({
            step: function (t) {
                for (var k = 0; k < n; k++) {
                    var age = ((t / o.period) + k / n) % 1, p = puffs[k];
                    var sway = Math.sin(t * 0.7 + k * 2.1) * (o.spread || 0.6) * age;
                    p.position.set(x + sway + (o.driftX || 0.6) * age * o.rise * 0.2,
                        y + age * o.rise, z + Math.cos(t * 0.5 + k) * (o.spread || 0.6) * age);
                    var sc = o.ember ? 1 : (o.size || 1) * (0.5 + age * 1.6);
                    p.scale.set(sc, sc, sc);
                    p.material.opacity = (o.ember ? 1 : (o.alpha || 0.55)) * (1 - age) * Math.min(1, age * 6);
                }
            }
        });
    }

    /* Steam lying on warm water: `smoke` seen from close by, where its round
       puffs show as balls. One soft patch, always facing the camera, so there
       is no edge to see. */
    var steamTex = null;
    function steam(group, x, y, z, size) {
        if (!steamTex) {
            var c = document.createElement('canvas'), g = c.getContext('2d'), f;
            c.width = c.height = 64;
            f = g.createRadialGradient(32, 32, 0, 32, 32, 32);
            f.addColorStop(0, 'rgba(255,255,255,1)');
            f.addColorStop(0.45, 'rgba(255,255,255,0.42)');
            f.addColorStop(1, 'rgba(255,255,255,0)');
            g.fillStyle = f;
            g.fillRect(0, 0, 64, 64);
            steamTex = new THREE.CanvasTexture(c);
            steamTex.userData = { shared: true };
        }
        var n = 5, puffs = [], i, m;
        for (i = 0; i < n; i++) {
            m = new THREE.Sprite(new THREE.SpriteMaterial({ map: steamTex, transparent: true, depthWrite: false }));
            group.add(m);
            puffs.push(m);
        }
        rig({
            step: function (t) {
                for (var k = 0; k < n; k++) {
                    var age = (t / 9 + k / n) % 1, p = puffs[k], sc = size * (0.45 + age * 0.8);
                    p.position.set(x + Math.sin(k * 2.4) * size * 0.3 + age * size * 0.5, y + sc * 0.22 + age * 1.6, z + Math.cos(k * 2.4) * size * 0.3);
                    p.scale.set(sc, sc * 0.8, 1);
                    p.material.opacity = 0.22 * Math.sin(Math.PI * age);
                }
            }
        });
    }

    // Things that rise and are let go of: balloons, mostly.
    function risers(group, x, y, z, o) {
        var items = [], i;
        for (i = 0; i < o.n; i++) {
            var g = new THREE.Group();
            var ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28, 1),
                new THREE.MeshLambertMaterial({ color: o.colours[i % o.colours.length] }));
            ball.scale.y = 1.2;
            g.add(ball);
            var str = new THREE.Mesh(new THREE.BoxGeometry(0.01, 0.6, 0.01),
                new THREE.MeshLambertMaterial({ color: 0xdddddd }));
            str.position.y = -0.62;
            g.add(str);
            group.add(g);
            items.push(g);
        }
        rig({
            step: function (t) {
                for (var k = 0; k < items.length; k++) {
                    var age = ((t / o.period) + k / items.length) % 1;
                    items[k].position.set(x + Math.sin(t * 0.6 + k * 1.7) * 1.2 + age * 3,
                        y + age * o.rise, z + Math.cos(t * 0.4 + k) * 1.2);
                    items[k].visible = age < 0.97;
                }
            }
        });
    }

    /* Something that walks about: a slow circle round a spot of its own,
       slowing almost to a stop and setting off again (so a field of sheep is
       never in step), facing the way it goes and bobbing as it walks. */
    function walker(group, g, hx, hz, y, r, w, ph, bob) {
        group.add(g);
        rig({
            step: function (t) {
                var a = ph + w * (t - 0.9 * Math.sin(t * 0.5 + ph) / 0.5);
                var speed = 1 - 0.9 * Math.cos(t * 0.5 + ph);
                g.position.set(hx + Math.cos(a) * r, y + Math.abs(Math.sin(t * 6 + ph)) * bob * speed, hz + Math.sin(a) * r);
                g.rotation.y = -a + (w > 0 ? 0 : Math.PI);
                g.rotation.z = Math.sin(t * 6 + ph) * 0.06 * speed;
            }
        });
    }
    function sheep(rnd) {
        var g = new THREE.Group(), wool = new THREE.MeshLambertMaterial({ color: 0xf1efe8 });
        var dark = new THREE.MeshLambertMaterial({ color: 0x2b2b2b });
        var body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), wool);
        body.scale.set(0.8, 0.75, 1.15);
        body.position.y = 0.55;
        g.add(body);
        var head = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.22, 0.28), dark);
        head.position.set(0, 0.62, 0.5);
        g.add(head);
        for (var i = 0; i < 4; i++) {
            var leg = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.32, 0.07), dark);
            leg.position.set(i % 2 ? 0.17 : -0.17, 0.16, i < 2 ? 0.25 : -0.25);
            g.add(leg);
        }
        g.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
        return g;
    }
    function penguin() {
        var g = new THREE.Group();
        var black = new THREE.MeshLambertMaterial({ color: 0x1d2228 });
        var white = new THREE.MeshLambertMaterial({ color: 0xf4f6f8 });
        var orange = new THREE.MeshLambertMaterial({ color: 0xf0a030 });
        var body = new THREE.Mesh(new THREE.IcosahedronGeometry(0.28, 1), black);
        body.scale.set(0.85, 1.35, 0.8);
        body.position.y = 0.38;
        g.add(body);
        var belly = new THREE.Mesh(new THREE.IcosahedronGeometry(0.22, 1), white);
        belly.scale.set(0.8, 1.3, 0.5);
        belly.position.set(0, 0.36, 0.12);
        g.add(belly);
        var head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 1), black);
        head.position.y = 0.8;
        g.add(head);
        var beak = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.12, 5), orange);
        beak.rotation.x = Math.PI / 2;
        beak.position.set(0, 0.78, 0.17);
        g.add(beak);
        g.traverse(function (o) { if (o.isMesh) o.castShadow = true; });
        return g;
    }

    /* A fish that leaps: every few seconds, somewhere new in a band of sea
       round the hole, an arc out of the water and back in, and a ring that
       spreads where it went in. Where it comes up next is a hash of which
       leap this is, so it is the same sea on every load. */
    function leaper(group, hole, rnd, inner, outer, y, hex) {
        var P0 = placer(hole, rnd);
        var fish = new THREE.Mesh(new THREE.IcosahedronGeometry(0.16, 0),
            new THREE.MeshLambertMaterial({ color: hex }));
        fish.scale.set(0.5, 0.6, 1.6);
        var ring = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.42, 20),
            new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false }));
        ring.rotation.x = -Math.PI / 2;
        group.add(fish);
        group.add(ring);
        var period = 3.2 + rnd() * 2, ph = rnd() * 10, spots = [], k;
        for (k = 0; k < 8; k++) spots.push(P0.spot(inner, outer, 0.5) || { x: P0.cx, z: P0.cz + P0.hz + 6, a: 0 });
        rig({
            step: function (t) {
                // Floored both ways: the clock can stand below zero, and a
                // negative `%` indexed past the list and threw in the frame.
                var c = Math.floor((t + ph) / period), u = (t + ph) / period - c;
                var sp = spots[((c % spots.length) + spots.length) % spots.length], dir = sp.a + 1.3;
                if (u < 0.22) {
                    var f = u / 0.22;
                    fish.visible = true;
                    fish.position.set(sp.x + Math.cos(dir) * (f - 0.5) * 1.4, y + Math.sin(f * Math.PI) * 0.9,
                        sp.z + Math.sin(dir) * (f - 0.5) * 1.4);
                    fish.rotation.set(-Math.cos(f * Math.PI) * 1.1, -dir + Math.PI / 2, 0, 'YXZ');
                } else fish.visible = false;
                if (u > 0.2 && u < 0.6) {
                    var g2 = (u - 0.2) / 0.4;
                    ring.visible = true;
                    ring.position.set(sp.x + Math.cos(dir) * 0.7, y + 0.03, sp.z + Math.sin(dir) * 0.7);
                    ring.scale.set(0.6 + g2 * 2.2, 0.6 + g2 * 2.2, 1);
                    ring.material.opacity = 0.7 * (1 - g2);
                } else ring.visible = false;
            }
        });
    }

    // A streak across the sky every so often, low over the horizon.
    function shootingStar(group, hole, rnd) {
        var P0 = placer(hole, rnd);
        var m = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 3.2),
            new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false }));
        group.add(m);
        var period = 7 + rnd() * 4;
        rig({
            step: function (t) {
                var c = Math.floor(t / period), u = (t % period) / period;
                if (u > 0.12) { m.visible = false; return; }
                var f = u / 0.12, a = (c * 2.39996) % 6.283;
                var R0 = 60, x = P0.cx + Math.cos(a) * R0, z = P0.cz + Math.sin(a) * R0;
                m.visible = true;
                m.position.set(x + Math.sin(a) * (f - 0.5) * 40, 28 - f * 9, z - Math.cos(a) * (f - 0.5) * 40);
                m.rotation.set(-0.22, -a + Math.PI / 2 + Math.PI / 2, 0, 'YXZ');
                m.material.opacity = Math.sin(f * Math.PI);
            }
        });
    }

    // A gear: a rim, spokes and teeth, as one mesh that turns.
    function gearMesh(r, teeth, hex) {
        var b = new Batch(), i, a;
        b.add(T.ring, hex, 0, 0, 0, r * 0.85, r * 0.85, r * 0.85 * 1.4, 0, 0, 0);
        b.add(T.disc, hex, 0, 0, 0, r * 0.22, r * 0.3, r * 0.22, 0, Math.PI / 2);
        for (i = 0; i < 6; i++) {
            a = i / 6 * Math.PI * 2;
            b.add(T.box, hex, Math.cos(a) * r * 0.45, Math.sin(a) * r * 0.45, 0, r * 0.8, r * 0.1, r * 0.12, 0, 0, a);
        }
        for (i = 0; i < teeth; i++) {
            a = i / teeth * Math.PI * 2;
            b.add(T.box, hex, Math.cos(a) * r * 1.02, Math.sin(a) * r * 1.02, 0, r * 0.2, r * 0.14, r * 0.3, 0, 0, a);
        }
        return b.mesh();
    }

    // ── the recipes: one little world per theme ──

    /* The mountain behind Cinder Cone: a flank that steepens to the rim and
       is cut by gullies, ash-grey at the top and dark at the foot, with three
       streams of lava coming down it from a glowing crater. */
    function volcanoCone(x, y, z, seed) {
        var RIM = 3.4, FOOT = 19, H = 16.5, SEG = 96, N = 26, pos = [], col = [], idx = [], i, j, a, q, o, k;
        function high(q, a) {               // q: 0 at the rim, 1 at the foot
            var cut = Math.sin(a * 9 + seed) * 0.5 + Math.sin(a * 17 + seed * 2.3) * 0.3 + Math.sin(a * 31 + q * 3) * 0.2;
            return H * Math.pow(1 - q, 1.75) + cut * 1.1 * Math.sin(Math.PI * Math.min(1, q * 1.15 + 0.08)) + (q < 0.02 ? Math.sin(a * 5 + seed) * 0.5 : 0);
        }
        function at(q, a, lift) {
            var r = RIM + (FOOT - RIM) * q;
            return [Math.cos(a) * r, high(q, a) + lift, Math.sin(a) * r];
        }
        var top = new THREE.Color(0x6a4d49), foot = new THREE.Color(0x2b2024), c = new THREE.Color();
        for (i = -1; i <= N; i++) for (j = 0; j <= SEG; j++) {
            a = j / SEG * Math.PI * 2; q = Math.max(0, i / N);
            o = i < 0 ? [Math.cos(a) * RIM * 0.72, H - 1.6, Math.sin(a) * RIM * 0.72] : at(q, a, 0);
            pos.push(o[0], o[1], o[2]);
            c.copy(top).lerp(foot, Math.min(1, q * 1.7));
            if (i < 0) c.setHex(0xa8401c);
            col.push(c.r, c.g, c.b);
            if (i >= 0 && j) { k = (i + 1) * (SEG + 1) + j; idx.push(k, k - 1, k - SEG - 2, k, k - SEG - 2, k - SEG - 1); }
        }
        var g = new THREE.BufferGeometry(), own = new THREE.Group(), m;
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        g.setIndex(idx); g.computeVertexNormals();
        // Big and dark enough to stand out of the haze: it takes two thirds of the fog.
        var stone = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
        stone.onBeforeCompile = function (sh) {
            sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>',
                THREE.ShaderChunk.fog_fragment.replace('fogColor, fogFactor', 'fogColor, fogFactor * 0.62'));
        };
        stone.customProgramCacheKey = function () { return 'volcano'; };
        own.add(new THREE.Mesh(g, stone));
        // The streams, and the lake they run out of, in one unlit mesh.
        pos = []; col = []; idx = [];
        var hot = new THREE.Color(0xffc05a), cool = new THREE.Color(0xc22a08);
        for (k = 0; k < 5; k++) {
            var a0 = -Math.PI / 2 + (k - 2) * 0.62 + Math.sin(seed + k * 2) * 0.16, end = 0.5 + 0.35 * Math.abs(Math.sin(seed * 3 + k * 1.9)), base = pos.length / 3;
            for (i = 0; i <= 40; i++) {
                q = i / 40 * end;
                a = a0 + 0.1 * Math.sin(q * 15 + k * 2) + 0.05 * Math.sin(q * 34 + k);
                var wide = (0.34 + 0.22 * Math.sin(q * 21 + k)) * (1 - 0.75 * i / 40) / (RIM + (FOOT - RIM) * q);
                c.copy(hot).lerp(cool, Math.min(1, i / 28));
                for (j = -1; j <= 1; j++) { o = at(q, a + j * wide, 0.14); pos.push(o[0], o[1], o[2]); col.push(c.r, c.g, c.b); }
                if (i) { o = base + i * 3; idx.push(o, o + 1, o - 3, o + 1, o - 2, o - 3, o + 1, o + 2, o - 2, o + 2, o - 1, o - 2); }
            }
        }
        g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        g.setIndex(idx);
        own.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false })));
        m = new THREE.Mesh(new THREE.CircleGeometry(RIM * 0.95, 48), new THREE.MeshBasicMaterial({ color: 0xff7a24 }));
        m.rotation.x = -Math.PI / 2; m.position.y = H - 0.9; own.add(m);
        own.position.set(x, y, z);
        return own;
    }

    var WORLD = {
        seaside: function (w) {
            var s = w.ahead(36 + w.rnd() * 6, 8 + w.rnd() * 3);
            lighthouse(w, s.x, s.z);
            /* A palm island out in the bay (the owner, v1.284.0): ahead of
               the tee as the lighthouse is, but on its own bearing, so the
               two never stand on top of each other. */
            for (var k = 0, q; k < 8; k++) {
                q = w.ahead(24 + w.rnd() * 10, 14 + w.rnd() * 8);
                if (Math.hypot(q.x - s.x, q.z - s.z) > 16) { isle(w, q.x, q.z); break; }
            }
            for (var i = 0; i < 4; i++) {
                var p = w.spot(6, 16, 1.5);
                if (p) rocks(w.b, p.x, w.ground(p.x, p.z) - 0.3, p.z, 0.7 + w.rnd() * 0.8, 0x8c8478, w.rnd);
            }
            leaper(w.group, w.hole, w.rnd, 5, 18, w.ground(0, 0), 0x9fb7c4);
            leaper(w.group, w.hole, w.rnd, 5, 18, w.ground(0, 0), 0xb7c4cc);
            w.flock({ bird: 0xf1f1ee, gull: true });
        },
        lagoon: function (w) {
            for (var i = 0; i < 3; i++) {
                var p = w.spot(7, 20, 2.5);
                if (!p) continue;
                var y = w.ground(p.x, p.z);
                w.b.add(T.ball, 0xe8d39a, p.x, y - 0.5, p.z, 1.8 + w.rnd(), 0.75, 1.6 + w.rnd(), w.rnd() * 6);
                palm(w.b, p.x, y + 0.1, p.z, 1.8 + w.rnd() * 0.6, w.rnd);
                if (w.rnd() < 0.6) palm(w.b, p.x + 0.8, y + 0.05, p.z - 0.5, 1.4, w.rnd);
            }
            leaper(w.group, w.hole, w.rnd, 4, 16, w.ground(0, 0), 0xf0a14a);
            leaper(w.group, w.hole, w.rnd, 4, 16, w.ground(0, 0), 0x7fc1d9);
            leaper(w.group, w.hole, w.rnd, 4, 16, w.ground(0, 0), 0xf0a14a);
            w.flock({ bird: 0xf4f4f0, gull: true });
        },
        quarry: function (w) {
            /* A working pit rather than a desert with boxes in it (v1.281.0):
               the benches of the quarry face cut in steps behind the hole,
               in bands of sandstone; a tower crane turning with a block on
               its hook; a conveyor tipping onto a gravel heap with the dust
               coming off it; stacks of cut blocks, a site hut, and the odd
               boulder that came down. */
            var i, p;
            benches(w);
            p = w.spot(12, 18, 4);
            if (p) crane(w, p.x, p.z);
            p = w.spot(6, 14, 3);
            if (p) conveyor(w, p.x, p.z, w.rnd() * 6.28);
            for (i = 0; i < 4; i++) {
                p = w.spot(4, 14, 1.6);
                if (p) blockStack(w, p.x, p.z, w.rnd() * 6.28);
            }
            p = w.spot(5, 12, 2);
            if (p) hut(w, p.x, p.z, Math.atan2(w.cx - p.x, w.cz - p.z));
            for (i = 0; i < 4; i++) {
                p = w.spot(4, 18, 1.5);
                if (p) rocks(w.b, p.x, w.ground(p.x, p.z), p.z, 0.5 + w.rnd() * 0.8, 0x9a8f80, w.rnd);
            }
            w.flock({ bird: 0x222226 });
        },
        highland: function (w) {
            var i, p;
            for (i = 0; i < 12; i++) {
                p = w.spot(4, 24, 1.2);
                if (p) pine(w.b, p.x, w.ground(p.x, p.z) - 0.1, p.z, 1.6 + w.rnd() * 1.4, 0x2f5a35, false);
            }
            for (i = 0; i < 5; i++) {
                p = w.spot(4, 16, 1.2);
                if (p) rocks(w.b, p.x, w.ground(p.x, p.z), p.z, 0.5 + w.rnd() * 0.7, 0x7a7a6e, w.rnd);
            }
            for (i = 0; i < 5; i++) {
                p = w.spot(4, 12, 2);
                if (p) walker(w.group, sheep(w.rnd), p.x, p.z, w.ground(p.x, p.z), 0.8 + w.rnd(), (w.rnd() < 0.5 ? 1 : -1) * 0.12, w.rnd() * 6, 0.04);
            }
            w.flock({ bird: 0x2a221c, size: 2.4, flock: 2 });
        },
        park: function (w) {
            /* Half Moon Park: a town putting green in its park. Limes round
               it, a bandstand ahead of the tee where the player looks, beds
               of flowers, benches and lamps along the paths, and a pale half
               moon up in the afternoon sky — the course's own shape. */
            var i, p, y, s, k;
            var LEAF = [0x3f7d34, 0x4c8b3b, 0x356c2f], BLOOM = [0xe8579a, 0xf4d03f, 0xf4f0fa, 0xd9342b, 0xb7a2e0];
            /* Off the water. The placer keeps clear of the pads and nothing
               else, and a pond can run well past them (Over the Top's boating
               lake): a lime, a lamp or a bench is not stood in it. */
            var wet = function (q, m) {
                return (w.hole.water || []).some(function (r) {
                    return !r.grid && q.x > r.x - m && q.x < r.x + r.w + m && q.z > r.z - m && q.z < r.z + r.d + m;
                });
            };
            var spot = function (inner, outer, m) {
                for (var t = 0; t < 8; t++) {
                    var q = w.spot(inner, outer, m);
                    if (!q || !wet(q, (m || 1) + 0.4)) return q;
                }
                return null;
            };
            var b = w.ahead(16 + w.rnd() * 4, 9 + w.rnd() * 3);
            if (b && wet(b, 3.5)) b = null;
            if (b) bandstand(w, b.x, b.z);
            for (i = 0; i < 12; i++) {
                p = spot(5, 24, 2.4);
                if (!p || (b && Math.hypot(p.x - b.x, p.z - b.z) < 6)) continue;
                y = w.ground(p.x, p.z); s = 1.6 + w.rnd() * 1.1;
                w.b.add(T.post, 0x5e4630, p.x, y + s * 0.6, p.z, s * 0.09, s * 1.2, s * 0.09);
                for (k = 0; k < 3; k++) {
                    w.b.add(T.ball, LEAF[(i + k) % 3], p.x + (w.rnd() - 0.5) * s * 0.6, y + s * (1.5 + k * 0.32),
                        p.z + (w.rnd() - 0.5) * s * 0.6, s * (0.75 - k * 0.12), s * (0.62 - k * 0.1), s * (0.75 - k * 0.12), w.rnd() * 6);
                }
            }
            for (i = 0; i < 4; i++) {
                p = spot(2.5, 9, 1.4);
                if (!p) continue;
                y = w.ground(p.x, p.z);
                w.b.add(T.disc, 0x6b4a2e, p.x, y + 0.06, p.z, 1.3, 0.12, 1.3);
                for (k = 0; k < 16; k++) {
                    var a = k * 2.39996, r = 1.15 * Math.sqrt((k + 0.5) / 16);
                    w.b.add(T.stem, STEM, p.x + Math.cos(a) * r, y + 0.22, p.z + Math.sin(a) * r, 0.02, 0.3, 0.02);
                    w.b.add(T.head, BLOOM[(i + (k % 3)) % BLOOM.length], p.x + Math.cos(a) * r, y + 0.4, p.z + Math.sin(a) * r, 0.09, 0.07, 0.09, a);
                }
            }
            /* A bed a hole asks for in the gap between two of its pads
               (`hole.beds`, rectangles: The Terrace's flowerbed, until v1.556.0). A planter
               of soil from the lawn below up to just under the kerbs, so the
               gap reads as a bed and not a pit, and flowers in rows over it. */
            (w.hole.beds || []).forEach(function (bd, n) {
                var gx = bd.x + bd.w / 2, gz = bd.z + bd.d / 2, base = w.ground(gx, gz), top = bd.y === undefined ? 0.06 : bd.y;
                var nx = Math.max(2, Math.round(bd.w / 0.42)), nz = Math.max(2, Math.round(bd.d / 0.42)), ix, iz, fx, fz;
                w.b.add(T.box, 0x6b4a2e, gx, (base + top) / 2, gz, bd.w, top - base, bd.d);
                for (ix = 0; ix < nx; ix++) {
                    for (iz = 0; iz < nz; iz++) {
                        fx = bd.x + (ix + 0.5) * bd.w / nx + (w.rnd() - 0.5) * 0.12;
                        fz = bd.z + (iz + 0.5) * bd.d / nz + (w.rnd() - 0.5) * 0.12;
                        w.b.add(T.stem, STEM, fx, top + 0.16, fz, 0.02, 0.3, 0.02);
                        w.b.add(T.head, BLOOM[(n + ix + iz) % BLOOM.length], fx, top + 0.34, fz, 0.1, 0.08, 0.1, w.rnd() * 6);
                    }
                }
            });
            /* A landing stage a hole asks for on its lake (`hole.stages`,
               rectangles: Over the Top's). Planks a little under the lawn,
               from the bank out over the water on piles. */
            (w.hole.stages || []).forEach(function (st) {
                var mx = st.x + st.w / 2, wy = -0.6, top, n, k;
                (w.hole.water || []).forEach(function (r) {
                    if (mx > r.x && mx < r.x + r.w && st.z + st.d / 2 > r.z && st.z + st.d / 2 < r.z + r.d) wy = r.y;
                });
                // A park's pond stands a hand above its lawn (theme.surroundY),
                // so the deck is set off the water, not the grass.
                top = Math.max(w.ground(mx, st.z - 0.4), wy) + 0.12;
                w.b.add(T.box, 0x9a7650, mx, top - 0.05, st.z + st.d / 2 - 0.2, st.w, 0.1, st.d + 0.4);
                n = Math.max(3, Math.round((st.d + 0.4) / 0.28));
                for (k = 1; k < n; k++) {
                    w.b.add(T.box, 0x6a4e34, mx, top + 0.003, st.z - 0.4 + k * (st.d + 0.4) / n, st.w, 0.01, 0.03);
                }
                for (k = 0; k < 3; k++) {
                    var pz = st.z + 0.4 + k * (st.d - 0.55) / 2;
                    w.b.add(T.post, 0x5e4630, st.x + 0.08, (top + wy - 0.3) / 2, pz, 0.12, top - wy + 0.3 + 0.12, 0.12);
                    w.b.add(T.post, 0x5e4630, st.x + st.w - 0.08, (top + wy - 0.3) / 2, pz, 0.12, top - wy + 0.3 + 0.12, 0.12);
                }
            });
            for (i = 0; i < 4; i++) {
                p = spot(2, 7, 1);
                if (!p) continue;
                parkBench(w, p.x, p.z, Math.atan2(w.cx - p.x, w.cz - p.z));
            }
            for (i = 0; i < 4; i++) {
                p = spot(1.5, 8, 0.6);
                if (!p) continue;
                y = w.ground(p.x, p.z);
                w.b.add(T.post, DARK, p.x, y + 1.2, p.z, 0.06, 2.4, 0.06);
                w.b.add(T.post, DARK, p.x, y + 0.12, p.z, 0.14, 0.24, 0.14);
                w.glow.add(T.ball, 0xfff3c8, p.x, y + 2.5, p.z, 0.2, 0.24, 0.2);
            }
            for (i = 0; i < 3; i++) {
                p = spot(3, 12, 2);
                if (!p) continue;
                y = w.ground(p.x, p.z);
                w.b.add(T.box, LEAF[2], p.x, y + 0.45, p.z, 3.2, 0.9, 0.8, p.a + Math.PI / 2);
            }
            p = w.ahead(80, -22);
            if (p) {
                var moon = new THREE.Mesh(new THREE.CircleGeometry(5, 32, 0, Math.PI),
                    new THREE.MeshBasicMaterial({ color: 0xf6f4ea, transparent: true, opacity: 0.55, fog: false, depthWrite: false }));
                moon.position.set(p.x, w.ground(p.x, p.z) + 26, p.z);
                moon.rotation.y = Math.atan2(w.cx - p.x, w.cz - p.z);   // its face to the hole
                w.group.add(moon);
            }
            w.flock({ bird: 0x26262e });
        },
        works: function (w) {
            /* Less, and further (v1.328.0): a paved yard with a kerb, the mill
               town in a crescent behind the tee rather than a ring, and down
               the line of play the moor running out to moonlit hills, two
               tower windmills turning on it and the moon over them. */
            var i, p, R0 = Math.max(w.hx, w.hz), edge = R0 + 17, back = w.aim + Math.PI;
            plaza(w, edge, 'setts', '#262a32', 0x22252c, 0.5);
            // The yard's own chimneys, brick, with a band at the top and smoke.
            for (i = 0; i < 2; i++) {
                p = w.spot(8, 14, 2);
                if (!p) continue;
                var y = w.ground(p.x, p.z), h = 7 + w.rnd() * 5;
                w.b.add(T.taper, 0x6b3f33, p.x, y + h / 2, p.z, 0.75, h, 0.75);
                w.b.add(T.post, 0x3a3a3a, p.x, y + h + 0.2, p.z, 0.62, 0.4, 0.62);
                w.b.add(T.post, 0x4a3028, p.x, y + 0.4, p.z, 0.95, 0.8, 0.95);
                smoke(w.group, p.x, y + h + 0.6, p.z, { colour: 0x9a9a9a, period: 6, rise: 7, n: 7, size: 1.3, alpha: 0.5 });
            }
            // The yard's stock: a coal heap or two, crates on pallets, drums.
            for (i = 0; i < 2; i++) {
                p = w.spot(6, 12, 3);
                if (!p) continue;
                var hy = w.ground(p.x, p.z), hr = 1.8 + w.rnd() * 1.2;
                w.b.add(T.cone, 0x1e1e22, p.x, hy + hr * 0.42, p.z, hr, hr * 0.85, hr, w.rnd() * 3);
                w.b.add(T.cone, 0x2a2a30, p.x + hr * 0.5, hy + hr * 0.25, p.z - hr * 0.3, hr * 0.6, hr * 0.5, hr * 0.6, w.rnd() * 3);
            }
            for (i = 0; i < 3; i++) {
                p = w.spot(4, 12, 1.8);
                if (!p) continue;
                var sy = w.ground(p.x, p.z), syaw = w.rnd() * 6.28, sc = Math.cos(syaw), ss = Math.sin(syaw), j, n2 = 2 + Math.floor(w.rnd() * 3);
                w.b.add(T.box, 0x6b5236, p.x, sy + 0.06, p.z, 2.6, 0.12, 1.2, syaw);
                for (j = 0; j < n2; j++) {
                    var ox = (j % 2 - 0.5) * 1.15, oy = Math.floor(j / 2) * 0.95;
                    w.b.add(T.box, j % 3 ? 0x8a6a40 : 0x7a5a36, p.x + ox * sc, sy + 0.6 + oy, p.z - ox * ss, 1.05, 0.9, 1.0, syaw + (w.rnd() - 0.5) * 0.15);
                }
            }
            for (i = 0; i < 3; i++) {
                p = w.spot(3, 11, 1.2);
                if (!p) continue;
                var dy = w.ground(p.x, p.z), dc = [0x2f6b9a, 0xb04a32, 0x3f5a3a][i % 3];
                for (var d = 0; d < 4; d++) {
                    w.b.add(T.post, dc, p.x + (d % 2) * 0.75 - 0.37, dy + 0.5, p.z + Math.floor(d / 2) * 0.75 - 0.37, 0.34, 1.0, 0.34);
                }
            }
            // Lamps round the yard, sodium-warm against the blue.
            for (i = 0; i < 8; i++) {
                var a = i / 8 * Math.PI * 2 + 0.3, lr = R0 + 7;
                var lx = w.cx + Math.cos(a) * lr, lz = w.cz + Math.sin(a) * lr;
                if (!w.clear(lx, lz, 0.6)) continue;
                var ly = w.ground(lx, lz);
                w.b.add(T.post, 0x23262c, lx, ly + 2, lz, 0.08, 4, 0.08);
                w.b.add(T.box, 0x23262c, lx, ly + 4, lz, 0.8, 0.12, 0.2, -a);
                w.glow.add(T.ball, 0xffc46a, lx - Math.cos(a) * 0.35, ly + 3.88, lz - Math.sin(a) * 0.35, 0.2, 0.12, 0.2);
            }
            // The mill town behind the tee: sheds, then mills, then the tall
            // spinning mills with every floor lit.
            var chim = skyline(w, w.far, {
                arc: [back, 1.3],
                rows: [{ r: edge - R0 + 5, w: [6, 10], h: [4, 6], gap: 1 }, { r: edge - R0 + 18, w: [8, 14], h: [8, 13], gap: 3 },
                    { r: edge - R0 + 34, w: [10, 16], h: [13, 19], gap: 4 }],
                walls: [0x6b3a2e, 0x5a3328, 0x7a4434, 0x63382c, 0x4e3a34],
                trim: 0x2e2826, roofCol: [0x2e3440, 0x343a46, 0x283038],
                roofs: ['saw', 'saw', 'flat', 'pitch'],
                towers: 0, stacks: 0.35,
                lit: 0xffcf6a, dark: 0x1a1c22, litShare: 0.52
            });
            // Tall mill chimneys among its roofs, smoking.
            for (i = 0; i < 4; i++) {
                var ca = back + (w.rnd() - 0.5) * 2.2, cr = edge + 22 + w.rnd() * 20;
                var cx2 = w.cx + Math.cos(ca) * cr, cz2 = w.cz + Math.sin(ca) * cr;
                if (!w.clear(cx2, cz2, 3)) continue;
                var cy = w.ground(cx2, cz2) - 0.5, ch = 20 + w.rnd() * 10;
                w.far.add(T.taper, 0x6b3a2e, cx2, cy + ch / 2, cz2, 1.4, ch, 1.4);
                w.far.add(T.post, 0x2e2826, cx2, cy + ch, cz2, 1.15, 0.8, 1.15);
                if (i < 2) smoke(w.group, cx2, cy + ch + 0.6, cz2, { colour: 0x7a7c84, period: 9, rise: 12, n: 5, size: 2.4, alpha: 0.4, spread: 1.6 });
            }
            var ga = back + (w.rnd() < 0.5 ? -1 : 1) * 0.9;
            p = { x: w.cx + Math.cos(ga) * (edge + 30), z: w.cz + Math.sin(ga) * (edge + 30) };
            if (w.clear(p.x, p.z, 12)) gasholder(w, w.far, p.x, p.z, 8);
            ga = back + (ga > back ? -1.5 : 1.5);
            p = { x: w.cx + Math.cos(ga) * (edge + 6), z: w.cz + Math.sin(ga) * (edge + 6) };
            if (w.clear(p.x, p.z, 3)) waterTower(w, w.far, p.x, p.z);
            // Out on the moor, down the line of play: two tower mills.
            for (i = 0; i < 2; i++) {
                p = w.ahead(46 + w.rnd() * 20, 16 + w.rnd() * 18);
                if (w.clear(p.x, p.z, 8)) towerMill(w, w.far, p.x, p.z, 13 + w.rnd() * 4);
            }
            moon(w, 140, 34, 0xf2efe2, 7);
            w.flock({ bird: 0x1e1e22 });
        },
        playroom: playroom,
        arcade: function (w) {
            var i, p, cols = NEON, R0 = Math.max(w.hx, w.hz);
            for (i = 0; i < 8; i++) {
                p = w.spot(4, 18, 1);
                if (!p) continue;
                var y = w.ground(p.x, p.z), h = 1.5 + w.rnd() * 3, c = cols[i % 4];
                w.b.add(T.post, 0x2a1d3d, p.x, y + h / 2, p.z, 0.25, h, 0.25);
                w.glow.add(T.ring, c, p.x, y + h + 0.1, p.z, 0.45, 0.45, 0.45 * 1.4, 0, Math.PI / 2);
            }
            for (i = 0; i < 5; i++) {
                p = w.spot(6, 16, 1.5);
                if (!p) continue;
                var g = spinner(w.group, p.x, w.ground(p.x, p.z) + 2.5 + w.rnd() * 2, p.z, 'y', 0.6 + w.rnd(), w.rnd() * 6);
                var shape = new THREE.Mesh(i % 2 ? new THREE.OctahedronGeometry(0.6, 0) : new THREE.TorusGeometry(0.6, 0.12, 6, 16),
                    new THREE.MeshBasicMaterial({ color: cols[i % 4] }));
                shape.rotation.x = 0.5;
                g.add(shape);
            }
            for (i = 0; i < 3; i++) {
                p = w.spot(5, 14, 2);
                if (p) w.b.add(T.ball, 0xd8dde3, p.x, w.ground(p.x, p.z) + 0.9, p.z, 0.9, 0.9, 0.9);
            }
            /* The machines, in a ring round the table facing in: cabinets in
               twos and threes along it with a pinball machine now and then. */
            var ring = R0 + 13, n = Math.floor(Math.PI * 2 * ring / 1.15), a0 = w.rnd() * 6.28, k = 0;
            for (i = 0; i < n; i++) {
                // Gaps between the banks, so it is a room and not a fence.
                if (i % 7 === 6 || i % 7 === 5) continue;
                var a = a0 + i / n * Math.PI * 2, mx = w.cx + Math.cos(a) * ring, mz = w.cz + Math.sin(a) * ring;
                if (!w.clear(mx, mz, 1.2)) continue;
                var yaw = Math.atan2(w.cx - mx, w.cz - mz);
                if (i % 7 === 3) pinTable(w, mx, mz, yaw, k++);
                else cabinet(w, mx, mz, yaw, k++);
            }
            hallWalls(w, w.far, R0 + 44, 12);
        },
        clockwork: function (w) {
            /* Less, and further (v1.328.0): the court is a paved circle with
               the dial in it and a kerb round it; the town is a crescent behind
               the tee, not a wall on every side; and down the line of play the
               view runs out over open country — cypresses, one gear train
               standing in the fields, a small town on a rise — to mountains
               on the skyline (theme.ridge). */
            var i, p, a, R0 = Math.max(w.hx, w.hz), R = Math.max(16, R0 + 9), edge = R + 9, back = w.aim + Math.PI;
            plaza(w, edge, 'setts', '#4a4038', 0x3a322a, 0.5);
            courtDial(w, R);
            // A place on the court off the line of play: the view past the
            // flag is the horizon, and a gear the size of a house stood in it
            // was all a portrait phone saw from the tee.
            function aside(inner, outer, m) {
                for (var k = 0; k < 8; k++) {
                    var q = w.spot(inner, outer, m);
                    if (q && Math.abs(((q.a - w.aim) % 6.283 + 9.425) % 6.283 - 3.1416) > 0.8) return q;
                }
                return null;
            }
            // Gas lamps round the rim of the dial, lit for the dusk.
            for (i = 0; i < 8; i++) {
                a = i / 8 * Math.PI * 2 + 0.2;
                var lx = w.cx + Math.cos(a) * (R + 0.9), lz = w.cz + Math.sin(a) * (R + 0.9);
                if (!w.clear(lx, lz, 0.6)) continue;
                var ly = w.ground(lx, lz);
                w.b.add(T.post, 0x2a2622, lx, ly + 0.2, lz, 0.2, 0.4, 0.2);
                w.b.add(T.post, 0x2a2622, lx, ly + 1.7, lz, 0.07, 3.0, 0.07);
                w.b.add(T.cone, 0x2a2622, lx, ly + 3.6, lz, 0.3, 0.28, 0.3);
                w.glow.add(T.ball, 0xffd58a, lx, ly + 3.25, lz, 0.2, 0.27, 0.2);
            }
            // Two gears on the court, not three: with the clock face and the
            // orrery a third made the court a scrapyard.
            for (i = 0; i < 2; i++) {
                p = aside(5, 15, 3);
                if (!p) continue;
                var r = 1.4 + w.rnd() * 2.2, y = w.ground(p.x, p.z);
                // Alternately lying flat and standing on edge, alternately
                // turning each way, and slower the bigger they are — the way
                // a train of gears really goes.
                gear(w, p.x, i % 2 ? y + r + 0.2 : y + 0.3, p.z, r, i % 2 === 0,
                    (i % 2 ? -1 : 1) * 0.5 / r, i % 3 ? 0xb08d3c : 0x8a8f96, p.a);
            }
            // Cogs that came off something, lying where they fell.
            for (i = 0; i < 2; i++) {
                p = w.spot(3, 12, 1);
                if (!p) continue;
                var cr = 0.35 + w.rnd() * 0.5, cy = w.ground(p.x, p.z) + 0.08, k;
                w.b.add(T.ring, 0x9c7a34, p.x, cy, p.z, cr, cr, cr * 0.9, 0, Math.PI / 2);
                for (k = 0; k < 8; k++) {
                    var ta = k / 8 * Math.PI * 2;
                    w.b.add(T.box, 0x9c7a34, p.x + Math.cos(ta) * cr * 1.15, cy, p.z + Math.sin(ta) * cr * 1.15,
                        cr * 0.25, cr * 0.18, cr * 0.25, -ta);
                }
            }
            // …a clock face the size of a house, still telling the time,
            p = aside(12, 16, 4);
            if (p) clockFace(w, p.x, p.z);
            // and an orrery ahead of the tee, where the player looks.
            for (i = 0; i < 6; i++) {
                p = w.ahead(12 + w.rnd() * 5, 9 + w.rnd() * 5);
                if (w.clear(p.x, p.z, 7.5)) { orrery(w, p.x, p.z); break; }
            }

            var town = {
                walls: [0x8a6a4a, 0x7a5a3e, 0x9a7a58, 0x6e5440, 0xa08466],
                trim: 0x4a3828, roofCol: [0x3e4a52, 0x4a5258, 0x7a4a32, 0x3a3f46, 0xa8763a],
                roofs: ['pitch', 'pitch', 'dome', 'flat', 'pitch'],
                towers: 0.12, clocks: 0xfff0c8, stacks: 0.55,
                lit: 0xffc870, dark: 0x2e2620, litShare: 0.34
            };
            // The court's own town, behind the tee: two rows on an arc.
            town.rows = [{ r: edge - R0 + 6, w: [4, 7], h: [5, 9], gap: 1.4 }, { r: edge - R0 + 19, w: [5, 9], h: [8, 14], gap: 2.2 }];
            town.arc = [back, 1.2];
            var chim = skyline(w, w.far, town);
            // A small town on a rise far off down the line of play.
            p = w.ahead(84 + w.rnd() * 10, 20 + w.rnd() * 10);
            hillTown(w, w.far, p.x, p.z, 11, 13, town);
            // One gear train standing out in the fields, the town clock's
            // works too big to keep indoors.
            // Off to one side and not too big: at full size it was a wall
            // across the view on any hole that bends towards it.
            for (i = 0; i < 4; i++) {
                p = w.ahead(50 + w.rnd() * 10, 22 + w.rnd() * 8);
                if (w.clear(p.x, p.z, 11)) { gearTrain(w, p.x, p.z, [4.5, 6.5, 3.5], [0xb08d3c, 0x8a8f96, 0xa8643a], 0.07); break; }
            }
            // Cypresses in the country, never in the town's arc.
            for (i = 0; i < 14; i++) {
                a = w.rnd() * Math.PI * 2;
                var off = Math.abs(((a - back) % 6.283 + 9.425) % 6.283 - 3.1416);
                if (off < 1.35) continue;
                var cd = edge + 8 + w.rnd() * 60, tx = w.cx + Math.cos(a) * cd, tz = w.cz + Math.sin(a) * cd;
                if (!w.clear(tx, tz, 1.5)) continue;
                var th = 4.5 + w.rnd() * 3.5, ty = w.ground(tx, tz) - 0.2;
                cypress(w.far, tx, ty, tz, th, w.rnd() < 0.5 ? 0x2e3a26 : 0x34422a);
                if (w.rnd() < 0.5) cypress(w.far, tx + 1.3, ty, tz + 0.6, th * 0.75, 0x2a3522);
            }
            // Steam off a couple of the chimneys.
            for (i = 0; i < 2 && chim.length; i++) {
                var ch = chim.splice(Math.floor(w.rnd() * chim.length), 1)[0];
                smoke(w.group, ch.x, ch.y, ch.z, { colour: 0xece2d2, period: 8 + w.rnd() * 3, rise: 9, n: 5, size: 1.7, alpha: 0.42, spread: 1.2 });
            }
            airship(w, R0 + 28, 11);
            w.flock({ bird: 0x3a3a3a });
        },
        mill: function (w) {
            var i, p = w.ahead(28 + w.rnd() * 4, 7 + w.rnd() * 2);
            windmill(w, p.x, p.z);
            for (i = 0; i < 6; i++) {
                p = w.spot(4, 16, 1.2);
                if (p) w.b.add(T.disc, 0xd9b45a, p.x, w.ground(p.x, p.z) + 0.45, p.z, 0.6, 0.9, 0.6, w.rnd() * 3, Math.PI / 2);
            }
            for (i = 0; i < 6; i++) {
                p = w.spot(5, 20, 1.5);
                if (p) pine(w.b, p.x, w.ground(p.x, p.z), p.z, 1.4 + w.rnd(), 0x3f7d34, false);
            }
            w.flock({ bird: 0x2a2a30 });
        },
        belfry: function (w) {
            var i, p;
            for (i = 0; i < 10; i++) {
                p = w.spot(3, 12, 0.8);
                if (p) grave(w.b, p.x, w.ground(p.x, p.z), p.z, 0.9 + w.rnd() * 0.4, p.a + (w.rnd() - 0.5) * 0.4, w.rnd() < 0.35);
            }
            for (i = 0; i < 4; i++) {
                p = w.spot(5, 16, 1.5);
                if (p) deadTree(w.b, p.x, w.ground(p.x, p.z), p.z, 1.6 + w.rnd(), w.rnd);
            }
            for (i = 0; i < 3; i++) {
                p = w.spot(3, 10, 1);
                if (!p) continue;
                var y = w.ground(p.x, p.z);
                w.b.add(T.post, 0x222428, p.x, y + 1.2, p.z, 0.05, 2.4, 0.05);
                w.glow.add(T.ball, 0xffd98a, p.x, y + 2.5, p.z, 0.16, 0.2, 0.16);
            }
            w.flock({ bird: 0x5c6068, flock: 9 });
        },
        icehouse: function (w) {
            var i, p;
            for (i = 0; i < 8; i++) {
                p = w.spot(4, 18, 1);
                if (p) crystal(w.b, p.x, w.ground(p.x, p.z) - 0.1, p.z, 0.8 + w.rnd() * 1.4, i % 2 ? 0xbfe6f5 : 0xdff3fb, w.rnd);
            }
            for (i = 0; i < 6; i++) {
                p = w.spot(6, 22, 1.2);
                if (p) pine(w.b, p.x, w.ground(p.x, p.z), p.z, 1.5 + w.rnd(), 0x2e5640, true);
            }
            for (i = 0; i < 2; i++) {
                p = w.spot(3, 9, 1);
                if (p) snowman(w.b, p.x, w.ground(p.x, p.z), p.z, 1.1, p.a + Math.PI);
            }
            for (i = 0; i < 4; i++) {
                p = w.spot(3, 10, 1.5);
                if (p) walker(w.group, penguin(), p.x, p.z, w.ground(p.x, p.z), 0.6 + w.rnd() * 0.8, (w.rnd() < 0.5 ? 1 : -1) * 0.2, w.rnd() * 6, 0.05);
            }
        },
        fairground: function (w) {
            var i, p = w.ahead(32 + w.rnd() * 4, 8 + w.rnd() * 2), cols = [[0xd8342f, 0xf2efe6], [0x2f6fd1, 0xf2c94c], [0x2e9e5b, 0xf2efe6]];
            ferris(w, p.x, p.z);
            for (i = 0; i < 3; i++) {
                p = w.spot(5, 14, 2);
                if (p) tent(w.b, p.x, w.ground(p.x, p.z), p.z, 1.6 + w.rnd() * 0.6, cols[i][0], cols[i][1]);
            }
            p = w.spot(4, 10, 1.5);
            if (p) risers(w.group, p.x, w.ground(p.x, p.z) + 1.2, p.z,
                { n: 6, period: 14, rise: 22, colours: [0xd8342f, 0xf2c94c, 0x2f6fd1, 0x2e9e5b, 0xff7ab6] });
            for (i = 0; i < 10; i++) {
                p = w.spot(2.5, 8, 0.5);
                if (p) w.glow.add(T.ball, [0xffe14f, 0xff7ab6, 0x7fe0ff][i % 3], p.x, w.ground(p.x, p.z) + 0.25, p.z, 0.12, 0.12, 0.12);
            }
        },
        volcano: function (w) {
            var i, p = w.ahead(60 + w.rnd() * 8, 10 + w.rnd() * 4);
            if (p) {
                var y = w.ground(p.x, p.z) - 1;
                // A cone with its top off, and the crater glowing in the hole.
                w.group.add(volcanoCone(p.x, y - 0.8, p.z, w.rnd() * 6));
                smoke(w.group, p.x, y + 15.5, p.z, { colour: 0x55504c, period: 9, rise: 18, n: 9, size: 4, alpha: 0.45, spread: 2.5 });
                smoke(w.group, p.x, y + 15.5, p.z, { colour: 0xffa040, period: 3.5, rise: 9, n: 10, ember: true, spread: 1.6 });
            }
            for (i = 0; i < 4; i++) {
                p = w.spot(5, 16, 2);
                if (!p) continue;
                var gy = w.ground(p.x, p.z), r = 0.9 + w.rnd() * 1.1;
                w.glow.add(T.disc, 0xff5a14, p.x, gy + 0.02, p.z, r, 0.06, r * 0.8, w.rnd() * 3);
                rocks(w.b, p.x + r, gy, p.z, 0.5, 0x2a2224, w.rnd);
                smoke(w.group, p.x, gy + 0.2, p.z, { colour: 0xffb050, period: 2.6, rise: 2.5, n: 5, ember: true, spread: 0.6 });
            }
            for (i = 0; i < 6; i++) {
                p = w.spot(4, 18, 1);
                if (p) crystal(w.b, p.x, w.ground(p.x, p.z) - 0.1, p.z, 0.7 + w.rnd(), 0x1d1a22, w.rnd);
            }
        },
        /* Fractal Gardens: a sculpture garden standing in the lake. Plinths of
           the holes' own pale stone, each with a solid on it — a ball, a cone,
           a ring on edge, a cube on its corner — and out over the water ahead
           a torus knot the size of a house, turning slowly. */
        dream: function (w) {
            waterGarden(w);
            var i, p, y, s, c, cols = [0xf6c1d3, 0xc7b6ff, 0xffdcb0, 0xa6e3d4];
            p = w.ahead(34 + w.rnd() * 6, 10 + w.rnd() * 3);
            if (p) {
                var g = spinner(w.group, p.x, w.ground(p.x, p.z) + 9, p.z, 'y', 0.09, w.rnd() * 6);
                var knot = new THREE.Mesh(new THREE.TorusKnotGeometry(4.2, 1.1, 120, 14, 2, 3),
                    new THREE.MeshLambertMaterial({ color: 0xf3b6cf }));
                knot.rotation.x = 0.5;
                g.add(knot);
            }
            for (i = 0; i < 8; i++) {
                p = w.spot(3, 15, 1.6);
                if (!p) continue;
                y = w.ground(p.x, p.z); s = 0.7 + w.rnd() * 0.6; c = cols[i % 4];
                w.b.add(T.box, 0xece1d4, p.x, y + s, p.z, s * 1.3, s * 2, s * 1.3, w.rnd() * 3);
                y += s * 2;
                if (i % 4 === 0) w.b.add(T.ball, c, p.x, y + s * 0.8, p.z, s * 0.8, s * 0.8, s * 0.8);
                else if (i % 4 === 1) w.b.add(T.cone, c, p.x, y + s * 0.9, p.z, s * 0.8, s * 1.8, s * 0.8);
                else if (i % 4 === 2) w.b.add(T.ring, c, p.x, y + s * 0.95, p.z, s * 0.8, s * 0.8, s * 0.8, w.rnd() * 3);
                else w.b.add(T.box, c, p.x, y + s * 0.85, p.z, s, s, s, w.rnd() * 3, 0.62, 0.79);
            }
        },
        /* Prism Pavilion: the pavilion's furniture, out on the black water.
           A mirror ball the size of a house turning slowly overhead ahead of
           the hole, and glass prisms on plinths, each throwing its spectrum
           across the water as a fan of light — unlit and added on, so the
           colours glow against the night as light does. */
        prism: function (w) {
            glassHall(w);
            var i, k, p, y, s, g, SPEC = [0xef4444, 0xf97316, 0xfacc15, 0x22c55e, 0x3b82f6, 0x4f46e5, 0x9333ea];
            p = w.ahead(30 + w.rnd() * 6, 9 + w.rnd() * 3);
            if (p) {
                g = spinner(w.group, p.x, w.ground(p.x, p.z) + 11, p.z, 'y', 0.12, w.rnd() * 6);
                g.add(new THREE.Mesh(new THREE.IcosahedronGeometry(3.6, 2), new THREE.MeshPhongMaterial({
                    color: 0xdfe6fb, specular: 0xffffff, shininess: 120, flatShading: true, emissive: 0x2a2450
                })));
                var wire = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 30, 4),
                    new THREE.MeshBasicMaterial({ color: 0x1a1530 }));
                wire.position.y = 3.6 + 15;
                g.add(wire);
            }
            var glass = new THREE.MeshPhongMaterial({
                color: 0xe0f2ff, emissive: 0x2a3a66, specular: 0xffffff, shininess: 200, transparent: true, opacity: 0.7
            });
            var beams = SPEC.map(function (c) {
                return new THREE.MeshBasicMaterial({
                    color: c, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending,
                    depthWrite: false, side: THREE.DoubleSide
                });
            });
            for (i = 0; i < 6; i++) {
                p = w.spot(3, 14, 1.8);
                if (!p) continue;
                y = w.ground(p.x, p.z); s = 0.7 + w.rnd() * 0.5;
                w.b.add(T.box, 0x2c2850, p.x, y + s * 0.8, p.z, s * 1.5, s * 1.6, s * 1.5, w.rnd() * 3);
                g = new THREE.Group();
                g.position.set(p.x, y + s * 2.25, p.z);
                g.rotation.y = w.rnd() * 6.28;
                var pr = new THREE.Mesh(new THREE.CylinderGeometry(s * 0.75, s * 0.75, s * 1.4, 3), glass);
                pr.rotation.x = Math.PI / 2;
                g.add(pr);
                // The spectrum: seven strips fanning out of the prism's far face.
                for (k = 0; k < 7; k++) {
                    var len = 5 + s * 3, strip = new THREE.Mesh(new THREE.PlaneGeometry(len, s * 0.22), beams[k]);
                    strip.geometry.translate(len / 2 + s * 0.4, 0, 0);
                    strip.rotation.y = -0.18 + k * 0.06;
                    strip.rotation.z = -0.06;
                    g.add(strip);
                }
                w.group.add(g);
            }
        },
        /* Encore Hall: the hall round the stage, in the dark. Speaker
           stacks, light trusses each throwing a cone of warm light down,
           and music notes in gold hanging in the air, turning and bobbing. */
        stage: function (w) {
            concertHall(w);
            var i, p, y, s, yaw, g;
            var gold = new THREE.MeshPhongMaterial({
                color: 0xf2c14e, emissive: 0x6a4308, specular: 0xffffff, shininess: 90
            });
            var light = new THREE.MeshBasicMaterial({
                color: 0xffd9a0, transparent: true, opacity: 0.035, blending: THREE.AdditiveBlending,
                depthWrite: false, side: THREE.DoubleSide
            });
            for (i = 0; i < 4; i++) {
                p = w.spot(3, 12, 2.2);
                if (!p) continue;
                y = w.ground(p.x, p.z); s = 0.8 + w.rnd() * 0.4; yaw = w.rnd() * 6.28;
                w.b.add(T.box, 0x141117, p.x, y + s, p.z, s * 1.2, s * 2, s, yaw);
                w.b.add(T.box, 0x3b3640, p.x + Math.sin(yaw) * s * 0.51, y + s, p.z + Math.cos(yaw) * s * 0.51,
                    s * 1.0, s * 1.8, 0.04, yaw);
            }
            for (i = 0; i < 3; i++) {
                p = w.spot(4, 14, 3);
                if (!p) continue;
                y = w.ground(p.x, p.z); yaw = w.rnd() * 6.28;
                w.b.add(T.box, 0x26242b, p.x, y + 3.2, p.z, 0.22, 6.4, 0.22, 0);
                w.b.add(T.box, 0x26242b, p.x, y + 6.3, p.z, 2.2, 0.2, 0.2, yaw);
                w.b.add(T.box, 0x1a181d, p.x + Math.cos(yaw) * 0.8, y + 6.0, p.z - Math.sin(yaw) * 0.8, 0.4, 0.45, 0.4, yaw);
                var cone = new THREE.Mesh(new THREE.ConeGeometry(1.7, 6, 24, 1, true), light);
                cone.position.set(p.x + Math.cos(yaw) * 0.8, y + 3, p.z - Math.sin(yaw) * 0.8);
                w.group.add(cone);
            }
            var headGeo = new THREE.SphereGeometry(0.3, 14, 10), stemGeo = new THREE.BoxGeometry(0.06, 1.0, 0.06);
            var flagGeo = new THREE.BoxGeometry(0.34, 0.09, 0.05);
            for (i = 0; i < 8; i++) {
                p = w.spot(2, 15, 1.5);
                if (!p) continue;
                (function (base, ph) {
                    g = new THREE.Group();
                    g.position.set(p.x, base, p.z);
                    var head = new THREE.Mesh(headGeo, gold);
                    head.scale.set(1.25, 0.85, 0.7); head.rotation.z = 0.4;
                    var stem = new THREE.Mesh(stemGeo, gold);
                    stem.position.set(0.32, 0.5, 0);
                    var tail = new THREE.Mesh(flagGeo, gold);
                    tail.position.set(0.47, 0.88, 0); tail.rotation.z = -0.6;
                    g.add(head, stem, tail);
                    w.group.add(g);
                    var me = g;
                    rig({ step: function (t) { me.position.y = base + Math.sin(t * 0.9 + ph) * 0.25; me.rotation.y = ph + t * 0.45; } });
                })(w.ground(p.x, p.z) + 2.2 + w.rnd() * 2.6, w.rnd() * 6.28);
            }
        },
        lunar: function (w) {
            var i, p;
            for (i = 0; i < 10; i++) {
                // Mostly small, now and then a big one: the size of a crater
                // goes the way the size of what made it does.
                var r = 0.8 + Math.pow(w.rnd(), 2.2) * 3.4;
                p = w.spot(3, 24, r * CRATER_REACH * 1.12);
                if (p && w.ground3) crater(w, p.x, p.z, r);
            }
            p = w.spot(10, 16, 3);
            if (p) rocket(w, p.x, p.z);
            // A ringed planet hanging over the horizon ahead: low enough to be
            // in a camera that is looking down at a golf ball.
            p = w.ahead(95, 12);
            if (p) {
                // Rising out of the horizon rather than hanging over it.
                var py = w.ground(p.x, p.z) + 5;
                var pl = new THREE.Mesh(new THREE.IcosahedronGeometry(9, 2),
                    new THREE.MeshBasicMaterial({ color: 0x5b8fd9, fog: false }));
                pl.position.set(p.x, py, p.z);
                w.group.add(pl);
                var rg = spinner(w.group, p.x, py, p.z, 'y', 0.02, 0);
                var band = new THREE.Mesh(new THREE.RingGeometry(11, 15, 40),
                    new THREE.MeshBasicMaterial({ color: 0xd9c7a0, side: THREE.DoubleSide, transparent: true, opacity: 0.7, fog: false }));
                band.rotation.x = -1.2;
                rg.add(band);
            }
            satellite(w);
            shootingStar(w.group, w.hole, w.rnd);
            shootingStar(w.group, w.hole, w.rnd);
        },
        /* Every Way Up: the station's hull round the hole, a few modules and
           solar wings standing on it out in the dark, and the earth rising
           ahead — big, blue and lit from the side, its clouds turning. */
        station: function (w) {
            var i, p;
            for (i = 0; i < 5; i++) {
                p = w.spot(12, 30, 3);
                if (p) stationModule(w, p.x, p.z);
            }
            p = w.ahead(110, 10);
            if (p) earth(w, p.x, w.ground(p.x, p.z) + 4, p.z);
            satellite(w);
            shootingStar(w.group, w.hole, w.rnd);
        }
    };
    WORLD.midnight = WORLD.clockwork;

    // A pressurised module on its truss, with a pair of solar wings.
    function stationModule(w, x, z) {
        var y = w.ground(x, z), rnd = w.rnd, len = 3 + rnd() * 3, a = rnd() * Math.PI;
        w.b.add(T.post, 0x8d96a3, x, y + 0.9, z, 0.18, 1.8, 0.18);
        var g = new THREE.Group();
        g.position.set(x, y + 2.2, z);
        g.rotation.y = a;
        var hull = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, len, 14),
            new THREE.MeshLambertMaterial({ color: 0xdfe4ea }));
        hull.rotation.z = Math.PI / 2;
        g.add(hull);
        var wing = new THREE.MeshLambertMaterial({ color: 0x23407a, emissive: 0x0a1630 });
        [-1, 1].forEach(function (sd) {
            var wg = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.05, 4.2), wing);
            wg.position.set(sd * len * 0.3, 0, sd * 2.6);
            g.add(wg);
        });
        var lamp = new THREE.Mesh(new THREE.OctahedronGeometry(0.12, 0), new THREE.MeshBasicMaterial({ color: 0x5fd4ff }));
        lamp.position.set(len / 2 + 0.1, 0, 0);
        g.add(lamp);
        var ph = rnd() * 2;
        rig({ step: function (t) { lamp.visible = ((t + ph) % 2) < 0.3; } });
        w.group.add(g);
    }

    // The earth: ocean, land and cloud painted on a canvas, turning slowly.
    function earth(w, x, y, z) {
        var cv = document.createElement('canvas'), W = 512, H = 256, c = G3.paper(cv), rnd = w.rnd, i;
        c.fillStyle = '#1f5fae'; c.fillRect(0, 0, W, H);
        for (i = 0; i < 26; i++) {
            c.fillStyle = rnd() < 0.5 ? '#3f7d43' : '#8a7a4a';
            c.beginPath();
            c.ellipse(rnd() * W, H * (0.2 + rnd() * 0.6), 20 + rnd() * 60, 10 + rnd() * 30, rnd() * 3, 0, 6.3);
            c.fill();
        }
        c.fillStyle = 'rgba(255,255,255,0.75)';
        for (i = 0; i < 70; i++) {
            c.beginPath();
            c.ellipse(rnd() * W, rnd() * H, 10 + rnd() * 40, 3 + rnd() * 8, 0, 0, 6.3);
            c.fill();
        }
        c.fillStyle = '#f4f8ff'; c.fillRect(0, 0, W, 14); c.fillRect(0, H - 14, W, 14);
        var g = spinner(w.group, x, y, z, 'y', 0.015, 0);
        g.add(new THREE.Mesh(new THREE.SphereGeometry(34, 40, 24),
            new THREE.MeshLambertMaterial({ map: G3.paperTex(cv), fog: false, emissive: 0x0b1a33 })));
        g.add(new THREE.Mesh(new THREE.SphereGeometry(35.6, 40, 24),
            new THREE.MeshBasicMaterial({ color: 0x6fb8ff, transparent: true, opacity: 0.16, fog: false, side: THREE.BackSide })));
    }

    /* An impact crater, as a piece of the plain itself.

       It used to be a dark disc with a torus on it, which from any distance
       is a grey doughnut lying on the moon. What makes a crater read is the
       light on it: an inner wall that faces the sun on one side of the bowl
       and turns away from it on the other, a crisp lit crest, and a flank
       that falls away outside until it is the plain again. So this is a
       height field round (x, z), and the shading is the sun on its normals.

       It is drawn in the plain's own material (render.js hands it over as
       `groundMat`), with the texture laid on by world position exactly as
       the surround's is, so where the flank meets the plain there is no
       seam: the same rock carries straight across. The vertex colour only
       ever *darkens or lightens* that rock — white on the flank, so the
       outer edge is the plain to the pixel; the floor in shadow-grey and the
       crest a little bright.

       The plain cannot be dug into from here — the surround is one mesh and
       this is drawn on it — so the bowl is made the other way up: the rim
       rises out of the plain and the inner wall falls to a floor at the
       plain's own level, painted dark, which the eye takes for depth. The
       crest wanders round the circle and up and down it from the seed, so no
       two are the same circle; the bigger ones keep a peak in the middle, as
       real ones do; and about one in three is fresh, with bright rays thrown
       across its ejecta. `CRATER_REACH` is how far out the flank runs, in
       rims — what `spot` has to keep clear of the hole. */
    var CRATER_REACH = 2.1;

    function crater(w, x, z, r) {
        var rnd = w.rnd, g = w.ground3;
        var H = r * (0.15 + rnd() * 0.06), reach = CRATER_REACH;
        var w1 = rnd() * 6.28, w2 = rnd() * 6.28, w3 = rnd() * 6.28;
        var fresh = rnd() < 0.35, nRays = 5 + Math.floor(rnd() * 5), rayPh = rnd() * 6.28;
        var peak = r > 2.4 ? H * 0.5 : 0;

        function rimAt(a) { return r * (1 + 0.07 * Math.sin(3 * a + w1) + 0.04 * Math.sin(5 * a + w2)); }
        function crestAt(a) { return H * (1 + 0.2 * Math.sin(2 * a + w3) + 0.08 * Math.sin(7 * a + w1)); }
        function smooth(t) { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }
        // Height over the plain at q rims out along bearing a: a dished floor
        // (and a peak), a wall up to the crest, and a flank falling away
        // concave until it is a hair under the plain.
        function lift(q, a) {
            var c = crestAt(a), h;
            if (q < 0.48) h = c * 0.05 * (q / 0.48) * (q / 0.48) + peak * Math.pow(Math.max(0, 1 - q / 0.2), 1.5);
            else if (q < 1) h = c * 0.05 + c * 0.95 * Math.pow(smooth((q - 0.48) / 0.52), 1.9);
            else h = c * Math.pow(1 - smooth((q - 1) / (reach - 1)), 2.6);
            return h + 0.035 - 0.07 * smooth((q - reach + 0.2) / 0.2);
        }
        // How much lighter or darker than the plain's own rock.
        function shade(q, a) {
            if (q < 0.48) return 0.62 + 0.1 * (q / 0.48);
            if (q < 1) return 0.72 + 0.4 * Math.pow(smooth((q - 0.5) / 0.5), 2);
            var k = 1.12 - 0.12 * smooth((q - 1) / (reach - 1) * 1.8);
            if (fresh) {
                var ray = Math.pow(Math.max(0, Math.cos((a + rayPh) * nRays * 0.5)), 10);
                k += ray * 0.22 * (1 - smooth((q - 1) / (reach - 1)));
            }
            return k;
        }
        // Rings closer together where the profile turns: through the wall
        // and over the crest.
        var qs = [0, 0.08, 0.16, 0.26, 0.36, 0.48, 0.58, 0.68, 0.77, 0.85, 0.91, 0.96, 1,
                  1.04, 1.1, 1.18, 1.3, 1.45, 1.62, 1.82, 1.95, reach];
        var segs = Math.max(30, Math.round(r * 18)), i, j, k;
        var V = [];
        for (i = 0; i < qs.length; i++) {
            for (j = 0; j < segs; j++) {
                var a = j / segs * Math.PI * 2, rr = rimAt(a), d = qs[i] * rr;
                var vx = x + Math.cos(a) * d, vz = z + Math.sin(a) * d;
                // The normal off the profile, by differences along the bearing
                // and across it.
                var e = 0.02, dq = e / rr;
                var hr = (lift(qs[i] + dq, a) - lift(Math.max(0, qs[i] - dq), a)) / (qs[i] > dq ? 2 * e : e);
                var ht = (lift(qs[i], a + 0.02) - lift(qs[i], a - 0.02)) / (0.04 * Math.max(d, 0.05));
                var nx = -(hr * Math.cos(a) - ht * Math.sin(a)), nz = -(hr * Math.sin(a) + ht * Math.cos(a));
                var nl = Math.hypot(nx, 1, nz);
                V.push([vx, w.ground(vx, vz) + lift(qs[i], a), vz, nx / nl, 1 / nl, nz / nl, shade(qs[i], a)]);
            }
        }
        function put(v) {
            v = V[v];
            g.p.push(v[0], v[1], v[2]);
            g.n.push(v[3], v[4], v[5]);
            g.c.push(v[6], v[6], v[6]);
            g.uv.push(v[0] / g.tile, v[2] / g.tile);
        }
        for (i = 0; i + 1 < qs.length; i++) {
            for (j = 0; j < segs; j++) {
                k = (j + 1) % segs;
                var a0 = i * segs + j, a1 = i * segs + k, b0 = (i + 1) * segs + j, b1 = (i + 1) * segs + k;
                // Counter-clockwise seen from above, so the face is the top.
                put(a0); put(a1); put(b0);
                put(a1); put(b1); put(b0);
            }
        }
    }

    // ── the set pieces, which are too big for the kit ──

    function clockFace(w, x, z) {
        var y = w.ground(x, z), R = 3.2, face = new THREE.Group(), i, a;
        face.position.set(x, y + R + 0.6, z);
        face.rotation.y = Math.atan2(w.cx - x, w.cz - z);
        w.group.add(face);
        var b = new Batch();
        b.add(T.disc, 0xf3ead2, 0, 0, 0, R, 0.25, R, 0, Math.PI / 2);
        b.add(T.ring, 0xb08d3c, 0, 0, 0.1, R, R, R * 0.8);
        for (i = 0; i < 12; i++) {
            a = i / 12 * Math.PI * 2;
            b.add(T.box, 0x2d2a26, Math.cos(a) * R * 0.82, Math.sin(a) * R * 0.82, 0.15, 0.12, i % 3 ? 0.3 : 0.55, 0.05, 0, 0, a - Math.PI / 2);
        }
        face.add(b.mesh());
        w.b.add(T.post, 0x6b5a3a, x, y + 0.45, z, 0.25, 0.9, 0.25);
        // The hands go round — the minute hand at a minute a second, so you
        // can see it move, and the hour hand twelve times slower.
        var hands = [[R * 0.75, 0.1, 1 / 9.55], [R * 0.5, 0.16, 1 / 114.6]].map(function (hd) {
            var pivot = new THREE.Group();
            pivot.position.z = 0.22;
            face.add(pivot);
            var m = new THREE.Mesh(new THREE.BoxGeometry(hd[1], hd[0], 0.04), new THREE.MeshLambertMaterial({ color: 0x1e1c1a }));
            m.position.y = hd[0] / 2;
            pivot.add(m);
            return { g: pivot, w: hd[2] };
        });
        rig({ step: function (t) { for (var k = 0; k < hands.length; k++) hands[k].g.rotation.z = -t * hands[k].w * 6.283 - k * 2; } });
    }

    function gear(w, x, y, z, r, flat, rate, hex, facing) {
        var hold = new THREE.Group();
        hold.position.set(x, y, z);
        if (flat) hold.rotation.x = -Math.PI / 2;
        else hold.rotation.y = facing;
        w.group.add(hold);
        var turn = new THREE.Group();
        hold.add(turn);
        turn.add(gearMesh(r, Math.round(r * 7), hex));
        var ph = w.rnd() * 6;
        rig({ step: function (t) { turn.rotation.z = ph + rate * t; } });
    }

    /* ── the clockwork court's own (v1.327.0) ──

       It was a brown sky over a brown floor with five gears on it, and the
       floor ran flat to the horizon with nothing on it at all: the one course
       named for a place that had no place round it. What it is now, from the
       hole outwards: the court's floor is a clock — a dial laid into the setts
       with the hole as its hub and two hands sweeping round under the slab;
       gas lamps round the dial's rim; an orrery and a pendulum among the
       gears; and past them the town the court belongs to, roofs and domes and
       clock towers lit in their windows, with giant gear trains turning
       behind the roofs, steam off the chimneys and an airship going round. */

    var dialTex = null;
    function dialTexture() {
        if (dialTex) return dialTex;
        var cv = document.createElement('canvas'), s = 1024, c = s / 2, g, i, a, r;
        cv.width = cv.height = s;
        g = G3.paper(cv);
        function ring(r0, col) { g.beginPath(); g.arc(c, c, r0, 0, 6.2832); g.fillStyle = col; g.fill(); }
        ring(c, '#22170a');           // the bronze rim
        ring(c * 0.965, '#1c140c');
        ring(c * 0.95, '#3e2c12');    // the chapter ring, old brass
        ring(c * 0.70, '#1c140c');
        ring(c * 0.685, '#1e1a17');   // the dial plate: dark stone
        // The minute track: sixty ticks, every fifth a long one.
        g.strokeStyle = '#140d06';
        for (i = 0; i < 60; i++) {
            a = i / 60 * Math.PI * 2;
            g.lineWidth = i % 5 ? 4 : 9;
            r = i % 5 ? 0.90 : 0.87;
            g.beginPath();
            g.moveTo(c + Math.sin(a) * c * r, c - Math.cos(a) * c * r);
            g.lineTo(c + Math.sin(a) * c * 0.94, c - Math.cos(a) * c * 0.94);
            g.stroke();
        }
        // Roman numerals, each turned so its foot is towards the hub, XII
        // at the top of the canvas (which the mesh turns to face down the hole).
        var NUM = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
        g.fillStyle = '#120b05';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.font = 'bold ' + Math.round(s * 0.085) + 'px Georgia, "Times New Roman", serif';
        for (i = 0; i < 12; i++) {
            a = i / 12 * Math.PI * 2;
            g.save();
            g.translate(c + Math.sin(a) * c * 0.775, c - Math.cos(a) * c * 0.775);
            g.rotate(a);
            g.fillText(NUM[i], 0, 0);
            g.restore();
        }
        dialTex = G3.paperTex(cv);
        dialTex.anisotropy = 4;
        return dialTex;
    }

    /* The dial in the floor, with the hole at its hub, and its two hands.
       It is ground, not a prop — laid flat at the floor's own height, a slab's
       depth below anything the ball rolls on — so it is drawn under the hole
       on purpose and is kept out of the world's batch, which the suite holds
       clear of the hole's footprint. */
    function courtDial(w, R) {
        var y = w.ground(w.cx, w.cz), h = w.hole;
        var dx = h.cup.x - h.tee.x, dz = h.cup.z - h.tee.z, L = Math.hypot(dx, dz) || 1;
        var face = new THREE.Group();
        face.position.set(w.cx, y, w.cz);
        // XII down the line of play, so the numerals read upright from the tee.
        face.rotation.y = Math.atan2(-dx / L, -dz / L);
        w.group.add(face);
        var geo = new THREE.CircleGeometry(R, 96);
        geo.rotateX(-Math.PI / 2);
        var mat = new THREE.MeshLambertMaterial({ map: dialTexture(), polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
        var disc = new THREE.Mesh(geo, mat);
        disc.position.y = 0.05;
        disc.receiveShadow = true;
        face.add(disc);
        // Spade hands in gilt, flat on the dial and bright against its dark
        // plate: the minute hand round in two minutes, the hour hand twelve
        // times slower.
        var steel = new THREE.MeshLambertMaterial({ color: 0x9c7a3a });
        var hands = [[R * 0.86, R * 0.045, 1 / 120], [R * 0.6, R * 0.07, 1 / 1440]].map(function (hd, k) {
            var sh = new THREE.Shape(), len = hd[0], wd = hd[1];
            sh.moveTo(-wd * 0.5, -len * 0.14);
            sh.lineTo(wd * 0.5, -len * 0.14);
            sh.lineTo(wd * 0.35, len * 0.72);
            sh.lineTo(wd * 1.3, len * 0.8);
            sh.lineTo(0, len);
            sh.lineTo(-wd * 1.3, len * 0.8);
            sh.lineTo(-wd * 0.35, len * 0.72);
            sh.closePath();
            var hg = new THREE.ShapeGeometry(sh);
            hg.rotateX(-Math.PI / 2);
            var m = new THREE.Mesh(hg, steel);
            m.position.y = 0.09 + k * 0.03;
            m.receiveShadow = true;
            face.add(m);
            return { m: m, w: hd[2], ph: w.rnd() * 6.28 };
        });
        rig({ step: function (t) { for (var k = 0; k < 2; k++) hands[k].m.rotation.y = -(hands[k].ph + t * hands[k].w * 6.283); } });
    }

    /* One building of a town, facing the hole: the walls, a string course,
       its roof (pitched, domed, spired, flat or sawtooth), maybe a chimney
       stack, and a grid of windows on the face towards the hole with a share
       of them lit — in the unlit batch, so they glow through the dusk. A
       tower gets a lit clock face near the top instead of its upper windows.
       Pushes the top of its chimney, if it has one, on to `chimneys`. */
    function building(w, far, x, z, bw, bh, bd, tower, o, chimneys) {
        var yaw = Math.atan2(w.cx - x, w.cz - z), c = Math.cos(yaw), s = Math.sin(yaw), i;
        var y = w.ground(x, z) - 0.5;
        far.add(T.box, o.walls[Math.floor(w.rnd() * o.walls.length)], x, y + bh / 2, z, bw, bh, bd, yaw);
        far.add(T.box, o.trim, x, y + bh - 0.3, z, bw + 0.3, 0.45, bd + 0.3, yaw);
        var roof = tower ? 'spire' : o.roofs[Math.floor(w.rnd() * o.roofs.length)];
        var rc = o.roofCol[Math.floor(w.rnd() * o.roofCol.length)];
        if (roof === 'pitch') {
            far.add(T.prism, rc, x, y + bh, z, bw * 1.06, bw * 0.42, bd * 1.08, yaw);
        } else if (roof === 'dome') {
            far.add(T.dome, rc, x, y + bh, z, bw * 0.42, bw * 0.42, bw * 0.42, yaw);
            far.add(T.post, o.trim, x, y + bh + bw * 0.42 + 0.5, z, 0.12, 1.0, 0.12);
        } else if (roof === 'spire') {
            far.add(T.cone, rc, x, y + bh + bw * 0.9, z, bw * 0.62, bw * 1.8, bw * 0.62, yaw + Math.PI / 4);
        } else if (roof === 'saw') {
            // A works shed's sawtooth: three north lights in a row, glazed.
            for (i = 0; i < 3; i++) {
                var lx = (i - 1) * bw / 3;
                far.add(T.box, rc, x + lx * c, y + bh + 0.7, z - lx * s, bw / 3 * 0.9, 1.4, bd, yaw, 0, 0.5);
                w.glow.add(T.box, o.lit, x + lx * c + 0.25 * c, y + bh + 0.65, z - lx * s - 0.25 * s, 0.12, 1.0, bd * 0.8, yaw, 0, 0.5);
            }
        } else {
            far.add(T.box, o.trim, x, y + bh + 0.3, z, bw * 0.9, 0.6, bd * 0.9, yaw);
        }
        if (!tower && chimneys && w.rnd() < (o.stacks || 0.5)) {
            var sx = (w.rnd() - 0.5) * bw * 0.6, sh = 1.4 + w.rnd() * 1.6;
            far.add(T.box, o.trim, x + sx * c, y + bh + sh / 2 + 0.4, z - sx * s, 0.7, sh, 0.7, yaw);
            chimneys.push({ x: x + sx * c, y: y + bh + sh + 0.4, z: z - sx * s });
        }
        var fz = bd / 2 + 0.05, nx = Math.max(1, Math.floor(bw / 1.9)), ny = Math.max(1, Math.floor((bh - 1.5) / 2.4));
        if (tower && o.clocks) {
            var cr = bw * 0.36, cy = y + bh - cr - 0.9;
            w.glow.add(T.disc, o.clocks, x + s * fz, cy, z + c * fz, cr, 0.1, cr, yaw, Math.PI / 2);
            far.add(T.ring, o.trim, x + s * (fz + 0.05), cy, z + c * (fz + 0.05), cr, cr, cr * 0.8, yaw);
            far.add(T.box, 0x1e1a16, x + s * (fz + 0.1), cy + cr * 0.3, z + c * (fz + 0.1), 0.14, cr * 0.65, 0.05, yaw, 0, 0.4);
            far.add(T.box, 0x1e1a16, x + s * (fz + 0.1), cy, z + c * (fz + 0.1), cr * 0.5, 0.16, 0.05, yaw, 0, 0.2);
            ny = Math.max(0, ny - 2);
        }
        for (var iy = 0; iy < ny; iy++) {
            for (var ix = 0; ix < nx; ix++) {
                var wx = (ix - (nx - 1) / 2) * (bw / nx), wy = y + 1.6 + iy * 2.4;
                var lit = w.rnd() < o.litShare;
                (lit ? w.glow : far).add(T.quad, lit ? o.lit : o.dark, x + wx * c + s * fz, wy, z - wx * s + c * fz,
                    0.62, 1.05, 1, yaw);
            }
        }
    }

    /* A town round the hole, as one batch that casts no shadow (the shadow
       camera stops well short of it): rows of buildings on rings, the back
       rows taller so the roofs climb away. Not the whole way round — a wall
       of buildings on every bearing was a horizon with no distance in it —
       but on an arc (`o.arc`: the bearing it is centred on and how far
       either side it runs), the houses getting lower towards each end so
       the town peters out into the country instead of stopping at a line.
       `o` names the palette and the shapes, so a works town and a
       clockmakers' town are the same code. Returns the chimney tops, for
       steam. */
    function skyline(w, far, o) {
        var rows = o.rows, chimneys = [], k, ring, ang, x, z, bw, bd, bh;
        var R0 = Math.max(w.hx, w.hz), mid = o.arc[0], half = o.arc[1];
        for (k = 0; k < rows.length; k++) {
            ring = R0 + rows[k].r;
            ang = mid - half;
            while (ang < mid + half) {
                bw = rows[k].w[0] + w.rnd() * (rows[k].w[1] - rows[k].w[0]);
                var step = (bw + 0.6 + w.rnd() * rows[k].gap) / ring;
                ang += step / 2;
                x = w.cx + Math.cos(ang) * ring;
                z = w.cz + Math.sin(ang) * ring;
                var off = Math.abs(ang - mid) / half;
                ang += step / 2;
                if (off > 1 || !w.clear(x, z, bw)) continue;
                // The ends of the arc: lower, and gappier.
                var fade = 1 - Math.pow(off, 3);
                if (w.rnd() > 0.35 + 0.65 * fade) continue;
                bd = bw * (0.7 + w.rnd() * 0.5);
                var tower = off < 0.7 && w.rnd() < (o.towers || 0) * (k ? 1.4 : 0.4);
                bh = tower ? rows[k].h[1] * (1.5 + w.rnd() * 0.5) : rows[k].h[0] + w.rnd() * (rows[k].h[1] - rows[k].h[0]);
                bh = Math.max(3, bh * (0.45 + 0.55 * fade));
                if (tower) { bw = Math.min(bw, 4 + w.rnd() * 1.5); bd = bw; }
                building(w, far, x, z, bw, bh, bd, tower, o, chimneys);
            }
        }
        return chimneys;
    }

    /* A small town far off on its own, round (px, pz): a cluster of houses
       on a rise with one or two towers standing out of it — the landmark on
       the horizon a portrait phone can see past the flag. */
    function hillTown(w, far, px, pz, rad, n, o) {
        var placed = [], i, t, x, z, d;
        for (i = 0; i < n * 3 && placed.length < n; i++) {
            t = w.rnd() * Math.PI * 2; d = rad * Math.sqrt(w.rnd());
            x = px + Math.cos(t) * d; z = pz + Math.sin(t) * d;
            if (!w.clear(x, z, 4)) continue;
            var near = false;
            for (var j = 0; j < placed.length; j++) if (Math.hypot(placed[j][0] - x, placed[j][1] - z) < 5) near = true;
            if (near) continue;
            placed.push([x, z]);
            var tower = placed.length <= (o.townTowers || 2), core = 1 - d / rad;
            var bw = tower ? 3.6 + w.rnd() : 4 + w.rnd() * 3.5;
            var bh = tower ? 18 + w.rnd() * 8 : 4 + core * 7 + w.rnd() * 3;
            building(w, far, x, z, bw, bh, tower ? bw : bw * (0.8 + w.rnd() * 0.4), tower, o, null);
        }
    }

    // A cypress: a tall dark flame of a tree, for country with a long view.
    function cypress(b, x, y, z, h, hex) {
        b.add(T.post, 0x4a3a2a, x, y + h * 0.06, z, h * 0.03, h * 0.12, h * 0.03);
        b.add(T.ball, hex, x, y + h * 0.52, z, h * 0.13, h * 0.46, h * 0.13);
    }

    /* A paved court laid on the ground round the hole — setts out to a kerb,
       and the country beyond it. Ground, like the dial: draped on the plain
       a hair proud of it, in the surround's own de-tiled splice
       (render.js → groundMat.paved), and kept out of the world's batch. */
    function plaza(w, R, kind, tint, kerb, fine) {
        if (!w.paved) return;
        // `fine` shrinks the stones: at the country's own tiling a sett is a
        // paving slab beside a golf ball.
        var RINGS = 18, SECT = 72, pos = [], uv = [], idx = [], i, j, r, a, x, z, tile = (w.tile || 9) * (fine || 1);
        for (i = 0; i <= RINGS; i++) {
            r = R * i / RINGS;
            for (j = 0; j <= SECT; j++) {
                a = j / SECT * Math.PI * 2;
                x = w.cx + Math.cos(a) * r; z = w.cz + Math.sin(a) * r;
                pos.push(x, w.ground(x, z) + 0.025, z);
                uv.push(x / tile, z / tile);
            }
        }
        for (i = 0; i < RINGS; i++) {
            for (j = 0; j < SECT; j++) {
                var p0 = i * (SECT + 1) + j, p1 = p0 + SECT + 1;
                // Wound to face up: outward then round is a downward normal.
                idx.push(p0, p0 + 1, p1, p0 + 1, p1 + 1, p1);
            }
        }
        var g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        g.setIndex(idx);
        g.computeVertexNormals();
        var mat = w.paved(kind, tint);
        mat.polygonOffset = true;
        mat.polygonOffsetFactor = -1;
        mat.polygonOffsetUnits = -1;
        var m = new THREE.Mesh(g, mat);
        m.receiveShadow = true;
        w.group.add(m);
        // The kerb round its edge.
        var n = Math.ceil(Math.PI * 2 * R / 1.4);
        for (i = 0; i < n; i++) {
            a = (i + 0.5) / n * Math.PI * 2;
            x = w.cx + Math.cos(a) * R; z = w.cz + Math.sin(a) * R;
            if (!w.clear(x, z, 0.5)) continue;
            w.b.add(T.box, kerb, x, w.ground(x, z) + 0.1, z, Math.PI * 2 * R / n + 0.04, 0.28, 0.45, -a + Math.PI / 2);
        }
    }

    // A train of gears standing on edge, half sunk in the ground and meshing,
    // each turning against its neighbour at the rate its size gives it.
    function gearTrain(w, x, z, sizes, hexes, w0) {
        var y = w.ground(x, z), face = Math.atan2(w.cx - x, w.cz - z);
        var tx = Math.cos(face), tz = -Math.sin(face), u = 0, rate = w0;
        for (var i = 0; i < sizes.length; i++) {
            if (i) {
                u += (sizes[i - 1] + sizes[i]) * 0.97;
                rate = -rate * sizes[i - 1] / sizes[i];
            }
            gear(w, x + tx * u, y + sizes[i] * 0.55, z + tz * u, sizes[i], false, rate, hexes[i % hexes.length], face);
        }
    }

    /* An orrery as tall as a house: a brass column on a stepped plinth, the
       sun lit on top of it, and the planets on arms going round it each at
       its own pace — the ringed one slowest. */
    function orrery(w, x, z) {
        var y = w.ground(x, z), H = 4.6, BR = 0xc9974a, k;
        w.b.add(T.disc, 0x4a3a2a, x, y + 0.3, z, 2.2, 0.6, 2.2);
        w.b.add(T.disc, 0x6b5a3a, x, y + 0.75, z, 1.6, 0.3, 1.6);
        w.b.add(T.post, BR, x, y + H / 2 + 0.6, z, 0.22, H, 0.22);
        w.b.add(T.ring, BR, x, y + H + 0.6, z, 1.25, 1.25, 1.0, 0, Math.PI / 2);
        w.glow.add(T.ball, 0xffd27a, x, y + H + 1.35, z, 0.75, 0.75, 0.75);
        var PL = [[2.4, 0.22, 0x9aa3ad, 0.5], [3.6, 0.34, 0x6aa0d8, 0.31], [5.0, 0.3, 0xc4603a, 0.2], [6.8, 0.55, 0xd9b77a, 0.11]];
        for (k = 0; k < PL.length; k++) {
            // Each arm, its drop and its planet are one mesh that turns.
            var g = spinner(w.group, x, y + H + 0.9 - k * 0.42, z, 'y', PL[k][3], w.rnd() * 6.28);
            var pb = new Batch(), L = PL[k][0], pr = PL[k][1];
            pb.add(T.box, BR, L / 2, 0, 0, L, 0.07, 0.07);
            pb.add(T.box, BR, L, 0.25, 0, 0.06, 0.5, 0.06);
            pb.add(T.ball, PL[k][2], L, 0.55 + pr, 0, pr, pr, pr);
            // The last one is ringed.
            if (k === PL.length - 1) pb.add(T.ring, 0xe6d3a0, L, 0.55 + pr, 0, pr * 1.7, pr * 1.7, pr * 0.5, 0, -1.2);
            g.add(pb.mesh());
        }
    }

    /* A long-case pendulum out in the open: a brass frame, the rod, and a
       bob the size of a cartwheel swinging across the line of sight. */
    function pendulum(w, x, z) {
        // Face on to the hole: the frame across the line of sight, the bob's
        // face towards the player and its swing from side to side.
        var y = w.ground(x, z), H = 9, yaw = Math.atan2(w.cx - x, w.cz - z);
        var c = Math.cos(yaw), s = Math.sin(yaw), BR = 0xb08d3c;
        w.b.add(T.post, BR, x - c * 2.6, y + H / 2, z + s * 2.6, 0.2, H, 0.2);
        w.b.add(T.post, BR, x + c * 2.6, y + H / 2, z - s * 2.6, 0.2, H, 0.2);
        w.b.add(T.box, 0x6b5a3a, x, y + H + 0.2, z, 6.0, 0.5, 0.6, yaw);
        w.b.add(T.box, 0x4a3a2a, x, y + 0.15, z, 6.4, 0.3, 1.4, yaw);
        var pivot = new THREE.Group();
        pivot.position.set(x, y + H - 0.1, z);
        pivot.rotation.y = yaw;
        w.group.add(pivot);
        var swing = new THREE.Group();
        pivot.add(swing);
        var rod = new THREE.Mesh(new THREE.BoxGeometry(0.1, 6.4, 0.1), new THREE.MeshLambertMaterial({ color: 0x8a8f96 }));
        rod.position.y = -3.2;
        swing.add(rod);
        var bob = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.1, 0.3, 24), new THREE.MeshLambertMaterial({ color: 0xd4b25a }));
        bob.rotation.x = Math.PI / 2;
        bob.position.y = -6.9;
        bob.castShadow = rod.castShadow = true;
        swing.add(bob);
        var ph = w.rnd() * 6;
        rig({ step: function (t) { swing.rotation.z = Math.sin(t * 1.2 + ph) * 0.38; } });
    }

    /* An airship going round the town: a canvas envelope with brass ribs,
       a gondola, tail fins and a propeller turning, on a slow wide circle. */
    function airship(w, R, H) {
        var g = spinner(w.group, w.cx, w.ground(w.cx, w.cz) + H, w.cz, 'y', -0.035, w.rnd() * 6.28);
        var ship = new THREE.Group();
        ship.position.x = R;
        g.add(ship);
        var CLOTH = 0xd9c49a, BRASS = 0xb08d3c, sb = new Batch(), i;
        sb.add(T.ball, CLOTH, 0, 0, 0, 2.2, 2.2, 6.4);
        for (i = -2; i <= 2; i++) {
            var k = Math.sqrt(1 - Math.pow(i * 1.4 / 6.4, 2));
            sb.add(T.ring, BRASS, 0, 0, i * 1.4, 2.16 * k, 2.16 * k, 1);
        }
        sb.add(T.box, 0x5a3f2a, 0, -2.6, 0, 0.9, 0.7, 2.6);
        sb.add(T.box, 0x3a2a1e, 0, -2.0, 0, 0.12, 1.0, 0.12);
        for (i = 0; i < 4; i++) {
            var fa = i * Math.PI / 2;
            sb.add(T.box, CLOTH, Math.sin(fa) * 2.0, Math.cos(fa) * 2.0, -5.4, 0.08, 1.8, 1.8, 0, 0, -fa);
        }
        var body = sb.mesh();
        body.castShadow = false;
        ship.add(body);
        var prop = spinner(ship, 0, -2.6, -1.6, 'z', 9, 0), pb = new Batch();
        pb.add(T.box, BRASS, 0, 0, 0, 0.12, 1.5, 0.05);
        pb.add(T.box, BRASS, 0, 0, 0, 1.5, 0.12, 0.05);
        prop.add(pb.mesh());
    }

    /* ── the works' own (v1.327.0) ──

       Windmill Works was a grey floor under the stars with three chimneys
       standing on it, and the night beyond them was a flat band of haze. It is
       a mill town on the night shift now: the yard is setts, and round it the
       brick mills stand with their windows lit, sawtooth sheds glowing along
       their north lights, a gasholder in its frame, a water tank on legs, tower
       windmills turning on the skyline, and a full moon coming up over it. */

    // A tower windmill on the skyline: a brick tower, a cap, four sails turning
    // on one mesh, lit windows up the tower.
    function towerMill(w, far, x, z, H) {
        var y = w.ground(x, z) - 0.5, yaw = Math.atan2(w.cx - x, w.cz - z), c = Math.cos(yaw), s = Math.sin(yaw), i;
        far.add(T.taper, 0x5a3a30, x, y + H / 2, z, H * 0.2, H, H * 0.2);
        far.add(T.cone, 0x2e3440, x, y + H + H * 0.1, z, H * 0.17, H * 0.22, H * 0.17);
        for (i = 0; i < 3; i++) {
            w.glow.add(T.quad, 0xffcf6a, x + s * H * 0.185 * (1 - i * 0.08), y + H * (0.3 + i * 0.22), z + c * H * 0.185 * (1 - i * 0.08),
                H * 0.035, H * 0.06, 1, yaw);
        }
        var face = new THREE.Group();
        face.position.set(x + s * H * 0.2, y + H * 0.98, z + c * H * 0.2);
        face.rotation.y = yaw;
        w.group.add(face);
        var hub = spinner(face, 0, 0, 0, 'z', 0.5 + w.rnd() * 0.3, w.rnd() * 6), sb = new Batch();
        for (i = 0; i < 4; i++) {
            var a = i * Math.PI / 2, ca = Math.cos(a), sa = Math.sin(a), L = H * 0.62;
            sb.add(T.box, 0x3a2e26, -sa * L / 2, ca * L / 2, 0, H * 0.025, L, H * 0.025, 0, 0, a);
            sb.add(T.box, 0xcfc6b2, -sa * L * 0.58 + ca * H * 0.05, ca * L * 0.58 + sa * H * 0.05, 0, H * 0.1, L * 0.78, H * 0.01, 0, 0, a);
        }
        var sails = sb.mesh();
        sails.castShadow = false;
        hub.add(sails);
    }

    // A gasholder: the bell in its ring of lattice columns, banded with the
    // guide rails round the top.
    function gasholder(w, far, x, z, R) {
        var y = w.ground(x, z), H = R * 1.1, i, a;
        far.add(T.disc, 0x4a5a52, x, y + H * 0.42, z, R * 0.92, H * 0.84, R * 0.92);
        far.add(T.dome, 0x52625a, x, y + H * 0.84, z, R * 0.92, R * 0.18, R * 0.92);
        for (i = 0; i < 12; i++) {
            a = i / 12 * Math.PI * 2;
            far.add(T.box, 0x6a3a30, x + Math.cos(a) * R, y + H / 2, z + Math.sin(a) * R, 0.35, H, 0.35, -a);
        }
        for (i = 0; i < 3; i++) far.add(T.ring, 0x6a3a30, x, y + H * (0.36 + i * 0.32), z, R, R, R * 0.25, 0, Math.PI / 2);
    }

    function waterTower(w, far, x, z) {
        var y = w.ground(x, z), i, a;
        for (i = 0; i < 4; i++) {
            a = i / 4 * Math.PI * 2 + 0.78;
            far.add(T.box, 0x3a3a40, x + Math.cos(a) * 1.6, y + 4, z + Math.sin(a) * 1.6, 0.25, 8.2, 0.25, 0, 0.1 * Math.sin(a), -0.1 * Math.cos(a));
        }
        far.add(T.box, 0x4a4e58, x, y + 9.4, z, 4.2, 2.8, 4.2, 0.4);
        far.add(T.cone, 0x2e3440, x, y + 11.3, z, 3.2, 1.0, 3.2, 0.4);
    }

    // A full moon over the horizon ahead, with a halo, out of the fog.
    function moon(w, dist, side, hex, size) {
        var p = w.ahead(dist, side), y = w.ground(p.x, p.z);
        var g = new THREE.Group();
        g.position.set(p.x, y + size * 4.6, p.z);
        g.rotation.y = Math.atan2(w.cx - p.x, w.cz - p.z);
        w.group.add(g);
        g.add(new THREE.Mesh(new THREE.CircleGeometry(size, 40),
            new THREE.MeshBasicMaterial({ color: hex, fog: false, toneMapped: false })));
        // The halo is a soft glow behind it (textures.js → dot), added on.
        var halo = new THREE.Mesh(new THREE.PlaneGeometry(size * 6, size * 6),
            new THREE.MeshBasicMaterial({ color: hex, map: G3.textures && G3.textures.dot, transparent: true, opacity: 0.22,
                blending: THREE.AdditiveBlending, fog: false, depthWrite: false, toneMapped: false }));
        halo.position.z = -0.05;
        g.add(halo);
    }

    /* ── the parlour's own (v1.327.0) ──

       Pinball Parlour was a purple floor under the stars with a few neon
       posts on it: a basement with nothing in it. It is the arcade now —
       arcade carpet underfoot, a ring of cabinets round the table with their
       screens lit and their marquees glowing, pinball machines among them,
       and far out the walls of the hall, lined with neon tube and signs. The
       stars stay: the roof is still nominally the sky. */

    var NEON = [0xff4fa3, 0x4fe3ff, 0xffe14f, 0x9b6bff, 0x5bff9a];

    // An upright cabinet facing `yaw`: the body, the angled panel, the screen
    // lit, the marquee over it lit in its own colour.
    function cabinet(w, x, z, yaw, k) {
        var y = w.ground(x, z), c = Math.cos(yaw), s = Math.sin(yaw);
        var body = [0x1c1630, 0x2a1238, 0x10202e, 0x2e1a1a][k % 4], neon = NEON[k % NEON.length];
        function at(lz) { return [x + s * lz, z + c * lz]; }
        w.b.add(T.box, body, x, y + 1.0, z, 0.95, 2.0, 0.85, yaw);
        w.b.add(T.box, neon, x - c * 0.49, y + 1.0, z + s * 0.49, 0.03, 1.6, 0.6, yaw);   // side art stripe
        w.b.add(T.box, neon, x + c * 0.49, y + 1.0, z - s * 0.49, 0.03, 1.6, 0.6, yaw);
        var q = at(0.5);
        w.b.add(T.box, 0x15121c, q[0], y + 1.02, q[1], 0.95, 0.12, 0.42, yaw, -0.3);
        q = at(0.43);
        w.glow.add(T.quad, [0x7fe7ff, 0x9dff9a, 0xffb0e0, 0xfff1a0][k % 4], q[0], y + 1.5, q[1], 0.66, 0.5, 1, yaw, -0.18);
        q = at(0.36);
        w.glow.add(T.quad, neon, q[0], y + 1.9, q[1], 0.86, 0.22, 1, yaw);
        w.glow.add(T.ball, NEON[(k + 2) % NEON.length], at(0.62)[0] - c * 0.15, y + 1.12, at(0.62)[1] + s * 0.15, 0.04, 0.04, 0.04);
    }

    // A pinball machine: the table on its legs, tilted to the player, and
    // the backbox standing up behind it with its glass lit.
    function pinTable(w, x, z, yaw, k) {
        var y = w.ground(x, z), c = Math.cos(yaw), s = Math.sin(yaw), i, neon = NEON[k % NEON.length];
        for (i = 0; i < 4; i++) {
            var lx = (i % 2 - 0.5) * 0.6, lz = (i < 2 ? -0.5 : 0.5) * 1.1;
            w.b.add(T.box, 0x2a2a30, x + lx * c + lz * s, y + 0.4, z - lx * s + lz * c, 0.06, 0.8, 0.06, yaw);
        }
        w.b.add(T.box, 0x1a1428, x, y + 0.92, z, 0.74, 0.3, 1.4, yaw, -0.06);
        w.glow.add(T.box, 0x231a40, x, y + 1.08, z, 0.64, 0.02, 1.28, yaw, -0.06);
        w.glow.add(T.ball, neon, x - s * 0.2, y + 1.1, z - c * 0.2, 0.06, 0.03, 0.06);
        w.glow.add(T.ball, NEON[(k + 1) % NEON.length], x + c * 0.15 - s * 0.35, y + 1.1, z - s * 0.15 - c * 0.35, 0.06, 0.03, 0.06);
        w.b.add(T.box, 0x1a1428, x - s * 0.66, y + 1.55, z - c * 0.66, 0.74, 0.9, 0.18, yaw);
        w.glow.add(T.quad, neon, x - s * 0.56, y + 1.58, z - c * 0.56, 0.62, 0.7, 1, yaw);
    }

    // A neon sign: the word on a canvas, the tube's own colour as a blur
    // round a white-hot core, added on so it glows against the dark.
    function neonSign(text, hex) {
        var cv = document.createElement('canvas'), g = G3.paper(cv), col = '#' + ('00000' + hex.toString(16)).slice(-6);
        cv.width = 512; cv.height = 128;
        // As big as fits: a long word is set smaller rather than cut off.
        var px = 84;
        g.font = 'bold ' + px + 'px "Arial Black", Arial, sans-serif';
        px = Math.min(px, Math.floor(px * 440 / Math.max(1, g.measureText(text).width)));
        g.font = 'bold ' + px + 'px "Arial Black", Arial, sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.shadowColor = col;
        g.shadowBlur = 22;
        g.lineWidth = 9;
        g.strokeStyle = col;
        g.strokeText(text, 256, 66);
        g.shadowBlur = 8;
        g.lineWidth = 3;
        g.strokeStyle = '#ffffff';
        g.strokeText(text, 256, 66);
        var t = G3.paperTex(cv);
        return new THREE.MeshBasicMaterial({ map: t, transparent: true, blending: THREE.AdditiveBlending,
            depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide });
    }

    /* The walls of the hall: a ring of dark panels a long way out, two runs
       of neon tube along them, and signs over the top. */
    function hallWalls(w, far, R, H) {
        var n = Math.ceil(Math.PI * 2 * R / 6), i, a, x, z, yaw, k;
        for (i = 0; i < n; i++) {
            a = i / n * Math.PI * 2;
            x = w.cx + Math.cos(a) * R; z = w.cz + Math.sin(a) * R;
            yaw = Math.atan2(w.cx - x, w.cz - z);
            var y = w.ground(x, z) - 0.5, wd = Math.PI * 2 * R / n + 0.1;
            far.add(T.box, i % 2 ? 0x2c2140 : 0x33264a, x, y + H / 2, z, wd, H, 1.0, yaw);
            far.add(T.box, 0x0c0a12, x + Math.sin(yaw) * 0.55, y + 0.6, z + Math.cos(yaw) * 0.55, wd, 1.2, 0.2, yaw);
            w.glow.add(T.box, NEON[0], x + Math.sin(yaw) * 0.55, y + 3.2, z + Math.cos(yaw) * 0.55, wd, 0.16, 0.08, yaw);
            w.glow.add(T.box, NEON[1], x + Math.sin(yaw) * 0.55, y + H - 1.6, z + Math.cos(yaw) * 0.55, wd, 0.16, 0.08, yaw);
            // Every third panel a pilaster of upright tube between the runs.
            if (i % 3 === 0) {
                w.glow.add(T.box, NEON[3], x + Math.sin(yaw) * 0.56 - Math.cos(yaw) * wd / 2, y + (H + 1.6) / 2, z + Math.cos(yaw) * 0.56 + Math.sin(yaw) * wd / 2,
                    0.14, H - 4.8, 0.08, yaw);
            }
        }
        var WORDS = [['PINBALL', NEON[0]], ['ARCADE', NEON[1]], ['TILT', NEON[2]], ['HI-SCORE', NEON[3]], ['FREE PLAY', NEON[4]]];
        // The first straight down the line of play, the rest spaced round.
        var p0 = w.ahead(R - Math.max(w.hx, w.hz) - 1.5, 0), a0 = Math.atan2(p0.z - w.cz, p0.x - w.cx);
        for (k = 0; k < WORDS.length; k++) {
            a = a0 + k / WORDS.length * Math.PI * 2;
            // Stood well off the wall: the sign is flat and the wall curves,
            // and its ends sank into the panels behind it.
            x = w.cx + Math.cos(a) * (R - 3); z = w.cz + Math.sin(a) * (R - 3);
            var sign = new THREE.Mesh(new THREE.PlaneGeometry(18, 4.5), neonSign(WORDS[k][0], WORDS[k][1]));
            sign.position.set(x, w.ground(x, z) + H * 0.55, z);
            sign.rotation.y = Math.atan2(w.cx - x, w.cz - z);
            w.group.add(sign);
        }
    }

    function lighthouse(w, x, z) {
        var y = w.ground(x, z);
        rocks(w.b, x, y - 0.6, z, 2.6, 0x7d766c, w.rnd);
        for (var i = 0; i < 4; i++) {
            w.b.add(T.post, i % 2 ? 0xd8342f : 0xf2efe6, x, y + 1.2 + i * 1.6, z, 1.1 - i * 0.12, 1.6, 1.1 - i * 0.12);
        }
        w.b.add(T.post, 0x2d2f33, x, y + 7.8, z, 0.85, 0.3, 0.85);
        w.glow.add(T.post, 0xfff2b0, x, y + 8.3, z, 0.6, 0.8, 0.6);
        w.b.add(T.cone, 0xd8342f, x, y + 9.1, z, 0.85, 0.9, 0.85);
        // The lamp turns, and throws a beam you can see in the haze.
        var g = spinner(w.group, x, y + 8.3, z, 'y', 0.9, 0);
        var beam = new THREE.Mesh(new THREE.ConeGeometry(1.4, 16, 12, 1, true),
            new THREE.MeshBasicMaterial({ color: 0xfff4c0, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }));
        // Narrow end at the lamp, wide end sixteen units out.
        beam.rotation.z = -Math.PI / 2;
        beam.position.x = -8;
        g.add(beam);
    }

    /* A desert island: a low sandy dome with a cap of grass on it, a ring
       of surf round its foot, rocks at the waterline, a thatched hut and a
       stand of palms, leaning every which way. Big enough to read across the
       bay and low enough that it never competes with the lighthouse. */
    function isle(w, x, z) {
        var y = w.ground(x, z), b = w.b, r = w.rnd, i, a, d;
        var R = 5.2 + r() * 1.4, yaw = r() * 6.28;
        b.add(T.ball, 0xe6d3a0, x, y - 0.55, z, R, 1.25, R * 0.78, yaw);
        b.add(T.ball, 0xd9c48e, x + R * 0.35, y - 0.6, z - R * 0.2, R * 0.6, 0.9, R * 0.45, yaw);
        b.add(T.ball, 0x5a9e46, x - R * 0.08, y + 0.05, z + R * 0.04, R * 0.66, 0.7, R * 0.5, yaw);
        b.add(T.ring, 0xf4f8fa, x, y + 0.02, z, R * 1.02, R * 0.8, 0.5, yaw, Math.PI / 2);
        for (i = 0; i < 5; i++) {
            a = r() * 6.28; d = R * (0.85 + r() * 0.2);
            rocks(b, x + Math.cos(a) * d, y - 0.3, z + Math.sin(a) * d * 0.78, 0.35 + r() * 0.4, 0x8c8478, r);
        }
        // The hut: a box of planks under a steep thatch.
        a = r() * 6.28;
        var hx = x + Math.cos(a) * R * 0.3, hz = z + Math.sin(a) * R * 0.25;
        b.add(T.box, 0x8a6a45, hx, y + 0.9, hz, 1.3, 1.0, 1.1, a);
        b.add(T.cone, 0xc9a45c, hx, y + 1.85, hz, 1.25, 1.1, 1.15, a + 0.39);
        for (i = 0; i < 6; i++) {
            a = i / 6 * 6.28 + r() * 0.6; d = R * (0.15 + r() * 0.45);
            palm(b, x + Math.cos(a) * d, y + 0.35, z + Math.sin(a) * d * 0.78, 2.0 + r() * 1.0, r);
        }
    }

    function derrick(w, x, z) {
        var y = w.ground(x, z);
        w.b.add(T.post, 0x7a5a3a, x - 0.8, y + 3, z, 0.12, 6.2, 0.12, 0, 0, 0.13);
        w.b.add(T.post, 0x7a5a3a, x + 0.8, y + 3, z, 0.12, 6.2, 0.12, 0, 0, -0.13);
        var g = new THREE.Group();
        g.position.set(x, y + 5.8, z);
        w.group.add(g);
        var boom = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 8), new THREE.MeshLambertMaterial({ color: 0x7a5a3a }));
        boom.position.z = 3;
        boom.rotation.x = -0.35;
        g.add(boom);
        var load = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.7, 0.9), new THREE.MeshLambertMaterial({ color: 0xa89c88 }));
        load.position.set(0, 0.2, 6.6);
        g.add(load);
        var ph = w.rnd() * 6;
        rig({ step: function (t) { g.rotation.y = Math.sin(t * 0.15 + ph) * 1.1; } });
    }

    /* ── the quarry's own ── */

    /* The face of the pit: benches cut in steps on an arc round the far
       side of the hole, each a band of a different sandstone with a pale lip
       along its edge, rising away from the tee. Solid all the way back, so
       from any angle it is a hillside cut into steps rather than a row of
       shelves. */
    function benches(w) {
        var hole = w.hole, b = hole.bounds;
        var dx = hole.cup.x - hole.tee.x, dz = hole.cup.z - hole.tee.z, L = Math.hypot(dx, dz) || 1;
        var aim = Math.atan2(dz / L, dx / L);
        var half = Math.max(b.maxX - b.minX, b.maxZ - b.minZ) / 2;
        var R0 = half + 16, TIERS = 4, STEP = 3.2, RISE = 2.0, SPAN = 1.05;
        var bands = [0xc9a273, 0xb88c5b, 0xd6b585, 0xa97f52, 0xc49a68, 0xbf9563];
        var k, t, th, r0, r1, rm, x, z, g, top, len, n, jr, tone;
        for (k = 0; k < TIERS; k++) {
            r1 = R0 + TIERS * STEP + 5;
            n = Math.ceil(SPAN * 2 * (R0 + k * STEP) / 2.6);
            for (t = 0; t < n; t++) {
                th = aim - SPAN + (t + 0.5) * SPAN * 2 / n;
                // Each block of the face is cut a little proud or shy of its
                // neighbours and a little higher or lower, and wears one of
                // two neighbouring bands, so the face reads as rock someone
                // took a saw to rather than as tiers of seats.
                jr = (w.rnd() - 0.5) * 1.1;
                r0 = R0 + k * STEP + jr;
                rm = (r0 + r1) / 2;
                len = SPAN * 2 * rm / n + 0.6;
                x = w.cx + Math.cos(th) * rm;
                z = w.cz + Math.sin(th) * rm;
                g = w.ground(w.cx + Math.cos(th) * r0, w.cz + Math.sin(th) * r0);
                top = g + RISE * (k + 1) + (w.rnd() - 0.3) * 0.7;
                tone = bands[(k + (w.rnd() < 0.3 ? 1 : 0)) % bands.length];
                w.b.add(T.box, tone, x, (top + g - 3) / 2, z, len, top - g + 3, r1 - r0, -th - Math.PI / 2);
                // Spoil and fallen blocks at the foot of a face, now and then.
                if (w.rnd() < 0.22) {
                    w.b.add(T.box, bands[(k + 2) % bands.length], w.cx + Math.cos(th) * (r0 - 1.0),
                        g + RISE * k + 0.3, w.cz + Math.sin(th) * (r0 - 1.0), 1.0, 0.65, 0.75, w.rnd() * 3);
                } else if (w.rnd() < 0.25) {
                    rocks(w.b, w.cx + Math.cos(th) * (r0 - 0.8), g + RISE * k, w.cz + Math.sin(th) * (r0 - 0.8),
                        0.45 + w.rnd() * 0.4, 0xa89474, w.rnd);
                }
            }
        }
    }

    // Cut blocks stacked to be taken away: three, two and one.
    function blockStack(w, x, z, yaw) {
        var g = w.ground(x, z), c = Math.cos(yaw), s = Math.sin(yaw), i, j, u;
        var tone = [0xd9c6a2, 0xc9b28a, 0xe2d2b2];
        for (j = 0; j < 3; j++) {
            for (i = 0; i < 3 - j; i++) {
                u = (i - (2 - j) / 2) * 1.05;
                w.b.add(T.box, tone[(i + j) % 3], x + c * u, g + 0.35 + j * 0.7, z - s * u,
                    1.0, 0.68, 0.72, yaw + (w.rnd() - 0.5) * 0.08);
            }
        }
        // A pallet under it.
        w.b.add(T.box, 0x8a6a45, x, g + 0.03, z, 3.4, 0.08, 1.0, yaw);
    }

    // The site hut: a cabin with a lean-to roof, a door and a window.
    function hut(w, x, z, yaw) {
        var g = w.ground(x, z), fx = Math.sin(yaw), fz = Math.cos(yaw);
        w.b.add(T.box, 0xdcd0b6, x, g + 0.75, z, 2.4, 1.5, 1.6, yaw);
        w.b.add(T.box, 0x8a5636, x, g + 1.62, z, 2.7, 0.12, 1.95, yaw, 0.12);
        w.b.add(T.box, 0x5b4636, x + fx * 0.81 - fz * 0.55, g + 0.6, z + fz * 0.81 + fx * 0.55, 0.5, 1.0, 0.04, yaw);
        w.b.add(T.box, 0x6d8fa3, x + fx * 0.81 + fz * 0.45, g + 0.95, z + fz * 0.81 - fx * 0.45, 0.6, 0.4, 0.04, yaw);
        w.b.add(T.box, 0xf2c21b, x + fx * 0.82 + fz * 0.45, g + 0.95, z + fz * 0.82 - fx * 0.45, 0.66, 0.06, 0.03, yaw);
    }

    /* A conveyor up on to a gravel heap: the belt on its legs, pitched up
       from the ground to over the top of the cone, and the dust coming off
       the heap where it tips. */
    function conveyor(w, x, z, yaw) {
        var g = w.ground(x, z), c = Math.sin(yaw), s = Math.cos(yaw), L = 7, H = 3.2;
        var hx = x + c * L, hz = z + s * L, hg = w.ground(hx, hz);
        var pitch = -Math.atan2(H + hg - g, L);
        w.b.add(T.cone, 0xa99a86, hx + c * 0.6, hg + 1.6, hz + s * 0.6, 2.8, 3.4, 2.8);
        w.b.add(T.box, 0x3b3a38, x + c * L / 2, g + 0.3 + H / 2, z + s * L / 2, 0.7, 0.12,
            Math.hypot(L, H + hg - g) + 0.4, yaw, pitch);
        w.b.add(T.box, 0xe0a526, x + c * L / 2, g + 0.2 + H / 2, z + s * L / 2, 0.76, 0.1,
            Math.hypot(L, H + hg - g) + 0.3, yaw, pitch);
        for (var i = 1; i <= 3; i++) {
            var f = i / 4, lx = x + c * L * f, lz = z + s * L * f, lg = w.ground(lx, lz);
            var top = g + 0.2 + (H + hg - g) * f;
            w.b.add(T.post, 0x6b6660, lx, (top + lg) / 2, lz, 0.07, top - lg, 0.07);
        }
        smoke(w.group, hx + c * 0.5, hg + 3.3, hz + s * 0.5,
            { colour: 0xe6d2ab, period: 7, rise: 4, n: 6, size: 1.2, alpha: 0.32, spread: 0.9 });
    }

    /* A tower crane: a lattice mast, the jib and its counterweight turning
       slowly back and forth, and a block of stone on the hook swinging under
       the trolley. */
    function crane(w, x, z) {
        var y = w.ground(x, z), H = 8.5, i, yel = 0xf2c21b;
        var steel = new THREE.MeshLambertMaterial({ color: yel });
        for (i = 0; i < 4; i++) {
            w.b.add(T.box, yel, x + (i % 2 ? 0.35 : -0.35), y + H / 2, z + (i < 2 ? 0.35 : -0.35), 0.1, H, 0.1);
        }
        for (i = 0; i < 7; i++) {
            w.b.add(T.box, yel, x, y + 0.6 + i * 1.2, z + 0.35, 0.75, 0.06, 0.06, 0, 0, i % 2 ? 0.9 : -0.9);
            w.b.add(T.box, yel, x + 0.35, y + 0.6 + i * 1.2, z, 0.06, 0.06, 0.75, 0, i % 2 ? 0.9 : -0.9);
        }
        w.b.add(T.box, 0x3b3a38, x, y + H + 0.45, z, 0.8, 0.9, 0.8);
        var g = new THREE.Group();
        g.position.set(x, y + H + 1, z);
        w.group.add(g);
        var jib = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.35, 9), steel);
        jib.position.z = 3.2;
        g.add(jib);
        var weight = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.8, 1.0), new THREE.MeshLambertMaterial({ color: 0x8d8a84 }));
        weight.position.set(0, -0.2, -1.0);
        g.add(weight);
        var mast = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.4, 0.12), steel);
        mast.position.set(0, 0.8, 0);
        g.add(mast);
        var hook = new THREE.Group();
        hook.position.set(0, -0.2, 6.2);
        g.add(hook);
        var cable = new THREE.Mesh(new THREE.BoxGeometry(0.03, 4, 0.03), new THREE.MeshLambertMaterial({ color: 0x2b2b2b }));
        cable.position.y = -2;
        hook.add(cable);
        var load = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.75, 0.8), new THREE.MeshLambertMaterial({ color: 0xd9c6a2 }));
        load.position.y = -4.35;
        hook.add(load);
        [jib, weight, mast, cable, load].forEach(function (m) { m.castShadow = true; });
        // The jib works the side away from the hole and never swings over it.
        var away = Math.atan2(x - w.cx, z - w.cz), ph = w.rnd() * 6;
        rig({
            step: function (t) {
                g.rotation.y = away + Math.sin(t * 0.12 + ph) * 0.7;
                hook.rotation.x = Math.sin(t * 0.9 + ph) * 0.06;
                hook.rotation.z = Math.cos(t * 0.7 + ph) * 0.04;
            }
        });
    }

    function windmill(w, x, z) {
        var y = w.ground(x, z);
        w.b.add(T.cone, 0xe9e1cf, x, y + 3.2, z, 1.8, 6.4, 1.8);
        w.b.add(T.cone, 0x6b3f2a, x, y + 6.9, z, 1.1, 1.4, 1.1);
        var hub = spinner(w.group, x, y + 6.2, z, 'z', 0.7, 0);
        hub.parent.remove(hub);
        var face = new THREE.Group();
        face.position.set(x, y + 6.2, z);
        face.rotation.y = Math.atan2(w.cx - x, w.cz - z);
        w.group.add(face);
        hub.position.set(0, 0, 1.2);
        face.add(hub);
        var sailM = new THREE.MeshLambertMaterial({ color: 0xf2efe6 }), frame = new THREE.MeshLambertMaterial({ color: 0x5c4228 });
        for (var i = 0; i < 4; i++) {
            var arm = new THREE.Group();
            arm.rotation.z = i * Math.PI / 2;
            hub.add(arm);
            var spar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 4.4, 0.1), frame);
            spar.position.y = 2.2;
            arm.add(spar);
            var sail = new THREE.Mesh(new THREE.BoxGeometry(0.9, 3.4, 0.04), sailM);
            sail.position.set(0.5, 2.5, 0);
            arm.add(sail);
        }
    }

    function ferris(w, x, z) {
        var y = w.ground(x, z), R = 6.5, cab = [];
        w.b.add(T.post, 0x6c6f78, x - 1.2, y + R / 2 + 0.6, z, 0.18, R + 1.4, 0.18, 0, 0, 0.18);
        w.b.add(T.post, 0x6c6f78, x + 1.2, y + R / 2 + 0.6, z, 0.18, R + 1.4, 0.18, 0, 0, -0.18);
        var face = new THREE.Group();
        face.position.set(x, y + R + 1.2, z);
        face.rotation.y = Math.atan2(w.cx - x, w.cz - z);
        w.group.add(face);
        var wheel = new THREE.Group();
        face.add(wheel);
        var rimB = new Batch(), i, a, cols = [0xd8342f, 0xf2c94c, 0x2f6fd1, 0x2e9e5b, 0xff7ab6, 0x9b6bff];
        rimB.add(T.ring, 0xe0e3e8, 0, 0, 0, R, R, R * 0.6);
        for (i = 0; i < 12; i++) {
            a = i / 12 * Math.PI * 2;
            rimB.add(T.box, 0xc9ccd2, Math.cos(a) * R / 2, Math.sin(a) * R / 2, 0, R, 0.08, 0.08, 0, 0, a);
        }
        wheel.add(rimB.mesh());
        var lights = new Batch();
        for (i = 0; i < 24; i++) {
            a = i / 24 * Math.PI * 2;
            lights.add(T.ball, cols[i % cols.length], Math.cos(a) * R, Math.sin(a) * R, 0.2, 0.12, 0.12, 0.12);
        }
        wheel.add(lights.mesh(true));
        for (i = 0; i < 8; i++) {
            a = i / 8 * Math.PI * 2;
            var c = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.8, 0.9), new THREE.MeshLambertMaterial({ color: cols[i % cols.length] }));
            var hang = new THREE.Group();
            hang.position.set(Math.cos(a) * R, Math.sin(a) * R, 0);
            c.position.y = -0.55;
            hang.add(c);
            wheel.add(hang);
            cab.push(hang);
        }
        rig({
            step: function (t) {
                wheel.rotation.z = t * 0.12;
                // The cabins hang: whatever the wheel does, they stay level.
                for (var k = 0; k < cab.length; k++) cab[k].rotation.z = -wheel.rotation.z;
            }
        });
    }

    function rocket(w, x, z) {
        var y = w.ground(x, z);
        w.b.add(T.disc, 0x55575c, x, y + 0.15, z, 2.2, 0.3, 2.2);
        w.b.add(T.post, 0xf0f0ec, x, y + 3.2, z, 0.75, 5.6, 0.75);
        w.b.add(T.post, 0xd8342f, x, y + 4.4, z, 0.78, 0.5, 0.78);
        w.b.add(T.cone, 0xd8342f, x, y + 6.8, z, 0.75, 1.6, 0.75);
        for (var i = 0; i < 4; i++) {
            var a = i * Math.PI / 2 + 0.4;
            w.b.add(T.box, 0xd8342f, x + Math.cos(a) * 0.95, y + 1.1, z + Math.sin(a) * 0.95, 0.08, 1.5, 0.7, -a);
        }
        w.glow.add(T.disc, 0x7fd4ff, x + 0.76, y + 5.2, z, 0.22, 0.04, 0.22, 0, 0, Math.PI / 2);
        // A flag beside it, standing in airless stillness.
        w.b.add(T.post, 0xc0c0c0, x + 3, y + 1.1, z + 1.5, 0.03, 2.2, 0.03);
        w.b.add(T.box, 0x2f6fd1, x + 3.45, y + 1.95, z + 1.5, 0.9, 0.55, 0.02);
    }

    function satellite(w) {
        var g = spinner(w.group, w.cx, w.ground(w.cx, w.cz) + 22, w.cz, 'y', 0.11, w.rnd() * 6);
        var body = new THREE.Group();
        body.position.x = 26;
        g.add(body);
        var m = new THREE.MeshLambertMaterial({ color: 0xd8d8d0 });
        body.add(new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.7, 0.9), m));
        var panel = new THREE.MeshLambertMaterial({ color: 0x2f4f8f });
        var pl = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.04, 0.8), panel);
        pl.position.x = 1.7;
        body.add(pl);
        var pr = pl.clone();
        pr.position.x = -1.7;
        body.add(pr);
        var blink = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), new THREE.MeshBasicMaterial({ color: 0xff4040 }));
        blink.position.y = 0.5;
        body.add(blink);
        rig({ step: function (t) { blink.visible = (t % 1.6) < 0.25; } });
    }

    function world(group, hole, themeName, ground, groundMat) {
        var recipe = WORLD[themeName];
        if (!recipe) return { props: 0, glow: 0 };
        moreTemplates();
        var rnd = seeded(hole.name.length * 2654435 + Math.round((hole.cup.x + 31) * (hole.cup.z + 17) * 97));
        var P0 = placer(hole, rnd);
        var w = {
            group: group, hole: hole, rnd: rnd, cx: P0.cx, cz: P0.cz,
            b: new Batch(), glow: new Batch(),
            spot: P0.spot, ahead: P0.ahead, clear: P0.clear, hx: P0.hx, hz: P0.hz,
            // The bearing of the line of play, tee to cup.
            aim: Math.atan2(hole.cup.z - hole.tee.z, hole.cup.x - hole.tee.x),
            // A paved court's material, where the ground has one (plaza).
            paved: groundMat && groundMat.paved, tile: groundMat && groundMat.tile,
            // Scenery too far out for the shadow camera (a town on the
            // horizon): one more batch, lit but casting no shadow.
            far: new Batch(),
            ground: function (x, z) { return ground ? ground(x, z) : 0; },
            // Ground of the plain's own (craters): drawn in its material, so
            // it carries uvs as well, at the plain's tiling.
            ground3: groundMat ? { p: [], n: [], c: [], uv: [], tile: groundMat.tile } : null,
            flock: function (look) { flock(group, hole, look); }
        };
        recipe(w);
        var props = w.b.count(), glow = w.glow.count(), m, meshes = [];
        if ((m = w.b.mesh())) { group.add(m); meshes.push(m); }
        if ((m = w.glow.mesh(true))) { group.add(m); meshes.push(m); }
        if ((m = w.far.mesh())) { m.castShadow = false; group.add(m); meshes.push(m); props += w.far.count(); }
        if (w.ground3 && w.ground3.p.length) {
            var gg = new THREE.BufferGeometry();
            gg.setAttribute('position', new THREE.Float32BufferAttribute(w.ground3.p, 3));
            gg.setAttribute('normal', new THREE.Float32BufferAttribute(w.ground3.n, 3));
            gg.setAttribute('color', new THREE.Float32BufferAttribute(w.ground3.c, 3));
            gg.setAttribute('uv', new THREE.Float32BufferAttribute(w.ground3.uv, 2));
            m = new THREE.Mesh(gg, groundMat.material());
            m.receiveShadow = true;
            m.castShadow = true;
            group.add(m); meshes.push(m);
            props += w.ground3.p.length / 9;
        }
        return { props: props, glow: glow, meshes: meshes };
    }

    /* ── the two calls render.js makes ─────────────────────────────────── */

    /* Everything for one hole, into its group. `themeName` picks the colours;
       `sea` says the water around the hole is the sea, which ducks do not
       paddle about on. */
    var built = { props: 0, glow: 0, meshes: [] };

    L.build = function (group, hole, themeName, sea, ground, groundMat) {
        live.birds = [];
        live.ducks = [];
        live.flies = [];
        rigs = [];
        built = { props: 0, glow: 0, meshes: [] };
        if (!hole) return;
        templates();
        if (!hole.open) {
            built = world(group, hole, themeName, ground, groundMat);
            L.update(0, 0);
            return;
        }
        var cell = hole.open && (hole.estate || (hole.dressing && hole.dressing.length > 60)) ? 48 : 0;
        var look = Object.assign({ name: themeName }, lookFor(themeName)), b = new Batch(cell), flat = new Batch(cell), flora = new Batch(cell, true), i, it;
        b.bushes = flat.bushes = [];
        b.straw = G3.draw && G3.draw.strawStands ? [] : null;
        b.flora = flat.flora = flora;
        var real = G3.realHole && G3.realHole(hole), g0;
        b.stones = !real && G3.draw && G3.draw.cragify ? new Batch(cell) : null;
        for (i = 0; i < (hole.dressing || []).length; i++) {
            it = hole.dressing[i];
            if (it.kind === 'tallhed') tallhed(flat, hole, it, look);
            else if (real && LIFE_SIZE[it.kind]) {
                g0 = groundAt(hole, it.x, it.z);
                if (!g0) continue;
                var lift = g0.pad.inlay ? G3.render.discLift(g0.pad) : 0;
                var scale = LIFE_SIZE[it.kind] / G3.CONFIG.LONG_M;
                BUILD[it.kind](lifeSize(b, scale, it.x, g0.y, it.z, lift), hole, it, look);
            } else if (BUILD[it.kind]) BUILD[it.kind](b, hole, it, look);
        }
        b.addTo(group, false, true);
        if (b.stones) b.stones.addTo(group, false, true, 0, G3.draw.cragify);
        flat.addTo(group, false, false);
        flora.addTo(group, false, false, 0.17);
        if (b.bushes.length) G3.render.leafBushes(group, b.bushes, real ? null : { made: true });
        if (b.straw && b.straw.length) G3.draw.strawStands(group, b.straw);
        flock(group, hole, look);
        ducks(group, hole, sea);
        // Steam off a hot spring, thin enough to putt through and see the flag.
        (hole.water || []).forEach(function (p) {
            if (p.hot) steam(group, p.x + p.w / 2, p.y, p.z + p.d / 2, Math.max(p.w, p.d) * 0.7);
        });
        butterflies(group, hole, hole.dressing);
        L.update(0, 0);
    };

    L.update = function (dt, t) {
        var i;
        for (i = 0; i < live.birds.length; i++) stepFlock(live.birds[i], t);
        for (i = 0; i < live.ducks.length; i++) stepDuck(live.ducks[i], t);
        for (i = 0; i < live.flies.length; i++) stepFly(live.flies[i], t);
        for (i = 0; i < rigs.length; i++) rigs[i].step(t);
    };

    L.swim = swim;      // for the tests
    // One bird, for the tests to watch move.
    L.peek = function () {
        return {
            bird: live.birds.length && live.birds[0].birds.length ? live.birds[0].birds[0].g : null,
            flock: live.birds.length ? live.birds[0].drawn : null,    // what is drawn of them
            duck: live.ducks.length ? live.ducks[0].g : null,
            fly: live.flies.length ? live.flies[0].g : null,
            // The props a drawn hole's world was built into, for the tests to
            // check where every vertex of them stands.
            world: built.meshes
        };
    };

    // What is alive on the hole, for the tests to count.
    L.census = function () {
        return {
            birds: live.birds.reduce(function (n, f) { return n + f.birds.length; }, 0),
            ducks: live.ducks.length,
            butterflies: live.flies.length,
            rigs: rigs.length,
            props: built.props,
            glow: built.glow
        };
    };

})(window.G3);
