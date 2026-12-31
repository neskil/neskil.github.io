/* The surfaces and the grass: every material a pad wears, the turf shader's
   uniforms, the shell stack and its three scales (GRASS). */
(function (G3) {
    'use strict';

    var C = G3.CONFIG;
    var P = G3.physics;
    var TX = G3.textures;
    var SH = G3.shaders;
    var DW = G3.draw;
    var R = DW.R;

    // Used by the other drawing files.
    DW.openCup = openCup;
    DW.syncCanopy = syncCanopy;
    DW.syncFairwayEdge = syncFairwayEdge;
    DW.fairwayRim = fairwayRim;
    DW.buildSurfaces = buildSurfaces;
    DW.capAndSides = capAndSides;
    DW.padMaterial = padMaterial;
    DW.worldUv = worldUv;
    DW.lin = lin;
    DW.skyTint = skyTint;
    DW.tintScale = tintScale;
    DW.setGrass = setGrass;
    DW.punchedSlab = punchedSlab;
    DW.addShells = addShells;
    DW.discShape = discShape;
    DW.bareInlays = bareInlays;
    DW.swayShells = swayShells;
    DW.supportUnder = supportUnder;
    DW.bladeBudgetFor = bladeBudgetFor;
    DW.addGrassBlades = addGrassBlades;
    DW.repackGrassBlades = retierGrassBlades;
    DW.updateGrassBlades = updateGrassBlades;

    /* ── the surfaces ───────────────────────────────────────────────────

       One material per surface kind per hole, and one texture behind it,
       shared by every pad that is made of it.

       This used to be the other way round: each pad cloned its own copy of
       the grass with `repeat` set to that pad's size, so a hole with a dozen
       pads uploaded a dozen 512² greens and threw them all away on the next
       hole. The tiling is a property of the pad, not of the texture, so it
       now lives where the pad does — baked into the pad's UVs when the
       geometry is built (`addPad`) — and the texture is a constant that every
       pad can point at. `textures.SCALE` is the number the two halves agree
       on.

       Every surface is Phong, which sounds like a cost and is not: with a
       black specular a Phong material is a Lambert material, and what it buys
       is one number — how wet the ground is. Rain darkens a surface and makes
       it shine, and doing that to the sand and the boards as well as the green
       is the difference between "it is raining" and "there is rain in front of
       the screen". */
    /* The turf splice, as one function every shell material points at. The
       GLSL is shaders.js's; this is only the plumbing, and it is the same
       plumbing for every layer — three.js's own program cache keys on the
       ALPHATEST define, so the six layers still compile the six programs they
       always did and share this source between them. */
    /* How much a surface's slopes are exaggerated in its *light*, by kind
       (shaders.js → RELIEF). A green is the one surface whose small slopes
       are the whole game: a break of a tenth turns its normal by six degrees,
       which under a high sun is under one per cent of brightness, and the
       sculpted greens (courses.js → sculptGreen) came out reading as flat
       tables. Tripling the normal's tilt for the light — only for the light;
       the ground and the ball are untouched — makes the knobs, terraces and
       swales readable from the tee the way a real green's sheen and shadow
       make them. One uniform per material, so it costs nothing per pad. */
    var RELIEF = { green: 3.2 };

    /* What turf and a wood's floor are made of, in one tiling picture: red is
       grass, blade over blade with the dark between them; green is fallen
       leaves and twigs, and blue which colour each leaf has gone. All three
       average a half, so what a smaller copy loses is contrast and not light.
       shaders.js lays it at three sizes, turned, and no tile shows. */
    var _soil = null;
    DW.soilMap = soilMap;
    function soilMap() {
        if (_soil) return _soil;
        var S = 512, seed = 11, i, k;
        function rnd() { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }
        function sheet(draw) {
            var cv = document.createElement('canvas');
            cv.width = cv.height = S;
            var g = G3.paper(cv);
            draw(g);
            var d = g.getImageData(0, 0, S, S).data, out = new Float32Array(S * S), sum = 0, j;
            for (j = 0; j < out.length; j++) { out[j] = d[j * 4]; sum += out[j]; }
            sum /= out.length;
            for (j = 0; j < out.length; j++) out[j] = Math.max(0, Math.min(255, out[j] * 127.5 / sum));
            return out;
        }
        // Drawn again across each edge it crosses, so the picture tiles.
        function wrap(g, x, y, m, fn) {
            for (var a = -1; a <= 1; a++) for (var b = -1; b <= 1; b++) {
                var X = x + a * S, Y = y + b * S;
                if (X < -m || Y < -m || X > S + m || Y > S + m) continue;
                g.save(); g.translate(X, Y); fn(g); g.restore();
            }
        }
        function grey(v) { v = Math.max(0, Math.min(255, Math.round(v))); return 'rgb(' + v + ',' + v + ',' + v + ')'; }
        var grass = sheet(function (g) {
            g.fillStyle = grey(46); g.fillRect(0, 0, S, S);
            g.lineCap = 'round';
            for (i = 0; i < 5200; i++) {
                var deep = i / 5200, x = rnd() * S, y = rnd() * S, len = 16 + rnd() * 30;
                // Blades of one tuft lie much the same way.
                var a = Math.sin(x / S * 12.566) * 1.6 + Math.cos(y / S * 12.566) * 1.6 + (rnd() - 0.5) * 2.2;
                var v = 50 + 120 * deep + (rnd() - 0.5) * 60, w = 1.4 + rnd() * 1.8, bow = (rnd() - 0.5) * 14;
                wrap(g, x, y, 50, function (c) {
                    c.rotate(a);
                    c.strokeStyle = grey(v); c.lineWidth = w;
                    c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(bow, -len * 0.5, 0, -len); c.stroke();
                });
            }
        });
        var hues = [], litter = sheet(function (g) {
            g.fillStyle = grey(40); g.fillRect(0, 0, S, S);
            // Four to seven centimetres long at the size the rough lays them (shaders.js), each over its own shade.
            for (i = 0; i < 4200; i++) {
                var deep = i / 4200, L = { x: rnd() * S, y: rnd() * S, a: rnd() * 6.283, r: 5 + rnd() * 5, w: 0.5 + rnd() * 0.3, h: rnd() * 255, stick: rnd() < 0.02 };
                hues.push(L);
                if (!L.stick) leaf(g, { x: L.x + 1.5, y: L.y + 2, a: L.a, r: L.r * 1.08, w: L.w }, grey(30), grey(30));
                leaf(g, L, grey(56 + 110 * deep + (rnd() - 0.5) * 70), grey(40 + 90 * deep));
            }
        });
        function leaf(g, L, tone, vein) {
            wrap(g, L.x, L.y, 40, function (c) {
                c.rotate(L.a);
                if (L.stick) { c.strokeStyle = tone; c.lineWidth = 2.4; c.beginPath(); c.moveTo(-34, 0); c.lineTo(34, 5); c.stroke(); return; }
                c.fillStyle = tone;
                c.beginPath(); c.moveTo(0, -L.r); c.quadraticCurveTo(L.r * L.w * 1.7, 0, 0, L.r); c.quadraticCurveTo(-L.r * L.w * 1.7, 0, 0, -L.r); c.fill();
                c.strokeStyle = vein; c.lineWidth = 1; c.beginPath(); c.moveTo(0, -L.r); c.lineTo(0, L.r); c.stroke();
            });
        }
        var hue = sheet(function (g) {
            g.fillStyle = grey(110); g.fillRect(0, 0, S, S);
            hues.forEach(function (L) { leaf(g, L, grey(L.h), grey(L.h)); });
        });
        var px = new Uint8Array(S * S * 4);
        for (k = 0; k < S * S; k++) { px[k * 4] = grass[k]; px[k * 4 + 1] = litter[k]; px[k * 4 + 2] = hue[k]; px[k * 4 + 3] = 255; }
        var t = new THREE.DataTexture(px, S, S, THREE.RGBAFormat);
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
        // Seen along the ground from a tee, four reads smeared it into flat streaks
        // (the owner on Mariestad 1: "do we do any anisotropic filtering?").
        t.generateMipmaps = true; t.anisotropy = BLADE_COARSE ? 8 : 16; t.needsUpdate = true;
        return (_soil = { value: t });
    }

    /* Detailed trees and grass (config.js, NATURE_KEY), or the plain ones. What
       a hole is built with stays until the next: Auto stepping down must not
       change the lawn in the middle of a shot. Only the player's own switch
       reaches the turf at once (syncTurf); crowns are built with the hole. */
    DW.rich = function () { return R.richNature !== false; };
    DW.pickNature = function () {
        var n = R.nature || 'auto', low = C.QUALITY_AUTO ? C.QUALITY_AUTO.length - 2 : 4;
        R.richNature = n === 'auto' ? R.quality !== 'low' && !(R.quality === 'auto' && R.autoStep >= low) : n === 'rich';
    };
    DW.syncTurf = function (root) {
        var on = DW.rich();
        if (root) root.traverse(function (o) {
            var m = o.material;
            if (!m || m.onBeforeCompile !== turfShader || (m.defines.TURF_RICH !== undefined) === on) return;
            if (on) m.defines.TURF_RICH = m.userData.richK || '1.0'; else delete m.defines.TURF_RICH;
            m.needsUpdate = true;
        });
    };

    /* Shade on a real course's ground. A shadow took all light but the sky's,
       the fill lamp's too, so the turf and the shrub under a wood were near
       black. Some sun comes through the leaves, greener for it. */
    DW.leafLight = function (shader) {
        shader.fragmentShader = shader.fragmentShader.replace(/getShadowMask\(\)/g, 'mix(vec3(0.21, 0.23, 0.15), vec3(1.0), getShadowMask())');
    };

    function turfShader(shader) {
        /* `this` is the material — onBeforeCompile is called as a method — and
           the mow width rides on it rather than being baked in here, because
           three keys its program cache on this function's own source text.
           One source, one program, one uniform per material: a fairway gets
           the gang mower's wider stripe, a green gets none at all (mowK 0,
           which lands the stripe term on its own midpoint and leaves the
           colour alone), and it costs a uniform rather than a shader apiece. */
        shader.uniforms.mowK = { value: this.userData.mowK };
        // …and the far colour rides on it for the same reason.
        shader.uniforms.shellFar = { value: this.userData.shellFar };
        // …and the nest round the ball, one object every layer shares, so
        // the frame moves it once for all of them (nestBall).
        shader.uniforms.turfNest = R.nest;
        shader.uniforms.turfSight = R.sight;
        shader.uniforms.turfBladeZone = R.bladeZone;
        shader.uniforms.turfBladeShow = R.bladeShow;
        shader.uniforms.cupHole = R.cupHole;
        // …and the ball's track, likewise shared; how tall this grass is
        // rides on the material, as mowK does.
        shader.uniforms.turfTrack = R.track;
        shader.uniforms.turfTrackBox = R.trackBox;
        shader.uniforms.turfTrackW = R.trackW;
        shader.uniforms.shellH = this.userData.shellH;
        shader.uniforms.shellF = { value: this.userData.shellF || 0 };
        shader.uniforms.uGust = DW.GUST;
        shader.uniforms.turfBiome = { value: this.userData.turfBiome || 0 };
        shader.uniforms.canopyMap = R.canopyMap;
        if (this.defines && this.defines.TURF_RICH !== undefined) shader.uniforms.soilMap = soilMap();
        shader.uniforms.canopyBox = R.canopyBox;
        shader.uniforms.forestA = R.forestA;
        shader.uniforms.forestB = R.forestB;
        shader.uniforms.fwyMap = R.fwyMap;
        shader.uniforms.fwyBox = R.fwyBox;
        shader.uniforms.fwyTint = { value: this.userData.fwyTint || new THREE.Vector3(1, 1, 1) };
        shader.uniforms.reliefK = { value: this.userData.relief || 1 };
        shader.vertexShader = SH.RELIEF_VS_HEAD + SH.TURF_VS_HEAD +
            shader.vertexShader.replace('#include <begin_vertex>', SH.TURF_VS_BODY)
                .replace('#include <defaultnormal_vertex>', SH.RELIEF_VS_BODY);
        shader.fragmentShader = SH.TURF_FS_HEAD +
            shader.fragmentShader.replace('#include <alphatest_fragment>', SH.TURF_FS_BODY);
        if (this.defines && this.defines.REAL_SHADE !== undefined) DW.leafLight(shader);
    }

    /* The cup, kept open in the ground (shaders.js → CUP_HOLE). Most pads
       have the hole cut into their geometry, but not every way a cup can be
       laid: a cup in a dish whose level part is narrower than the patch
       (addTerrain drops the patch), a cup on a disc of ground with humps in
       it (discTerrainGeometry has no cut at all), a cup under an inlay that
       is cut for nothing — and each of those came out as unbroken turf where
       the hole should be (the owner's screenshot, v1.271.1: "the cup is not
       showing because some grass texture above"). So the surface itself
       throws away whatever lands in the cup's mouth, on every top and every
       shell, whichever way the hole was built. One source for every top, so
       one cache key and no program per surface. */
    function cupHoleShader(shader) {
        shader.uniforms.cupHole = R.cupHole;
        shader.uniforms.fwyMap = R.fwyMap;
        shader.uniforms.fwyBox = R.fwyBox;
        shader.uniforms.reliefK = { value: this.userData.relief || 1 };
        shader.vertexShader = SH.RELIEF_VS_HEAD + SH.CUP_VS_HEAD +
            shader.vertexShader.replace('#include <begin_vertex>', SH.CUP_VS_BODY)
                .replace('#include <defaultnormal_vertex>', SH.RELIEF_VS_BODY);
        shader.fragmentShader = SH.CUP_FS_HEAD +
            shader.fragmentShader.replace('#include <clipping_planes_fragment>',
                '#include <clipping_planes_fragment>\n' + SH.CUP_FS_BODY)
                .replace('#include <alphatest_fragment>', SH.PATH_GROUND);
        if (this.defines && this.defines.FWY_RIM !== undefined) {
            shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', SH.RIM_TINT);
        }
    }

    /* Where the cup's mouth is, for both splices. Off (w 0) until a hole with
       a cup is built. */
    function openCup(hole) {
        var c = hole && hole.cup;
        if (!c) { R.cupHole.value.set(0, 0, 0, 0); return; }
        R.cupHole.value.set(c.x, c.y, c.z, G3.holeR(hole));
    }

    // A club's wood (tools/auto-course.mjs → `wood`), its bits as such a grid.
    function woodGrid(w) {
        if (w.v) return w;
        var bin = atob(w.b64), n = w.nx * w.nz, i;
        w.x0 = w.z0 = 0;
        w.v = new Uint8Array(n);
        for (i = 0; i < n; i++) w.v[i] = bin.charCodeAt(i >> 3) >> (i & 7) & 1 ? 255 : 0;
        // Where it is conifers, if an April photo has told (trace-kit/kinds.py).
        if (w.fir) {
            bin = atob(w.fir);
            w.firs = new Uint8Array(n);
            for (i = 0; i < n; i++) w.firs[i] = bin.charCodeAt(i >> 3) >> (i & 7) & 1;
        }
        return w;
    }
    DW.woodGrid = woodGrid;
    DW.woodFloor = woodFloor;

    /* The same without its smallest patches: under one tree or a handful on
       mown ground there is grass, not needles, and the brown floor lay there
       as a stain beside the green (Mariestad 18). GROVE cells is 600 m². */
    var GROVE = 12;
    function woodFloor(w) {
        var v = Uint8Array.from(w.v), seen = new Uint8Array(v.length), i, k, q, patch, x, z;
        for (i = 0; i < v.length; i++) {
            if (!v[i] || seen[i]) continue;
            patch = [i]; seen[i] = 1;
            for (k = 0; k < patch.length; k++) {
                x = patch[k] % w.nx; z = (patch[k] - x) / w.nx;
                [[1, 0], [-1, 0], [0, 1], [0, -1]].forEach(function (d) {
                    q = patch[k] + d[0] + d[1] * w.nx;
                    if (x + d[0] < 0 || x + d[0] >= w.nx || z + d[1] < 0 || z + d[1] >= w.nz || !v[q] || seen[q]) return;
                    seen[q] = 1; patch.push(q);
                });
            }
            if (patch.length < GROVE) patch.forEach(function (c) { v[c] = 0; });
        }
        return v;
    }

    /* A grid of yes and no with its corners rounded off (each point a quarter
       itself, the rest its neighbours'), so that a line drawn between its
       points bends instead of stepping. A wood's cells are 7 m across, and
       read as they are they drew its edge as a saw blade (the owner,
       2026-12-26, on Loftahammar 3: "Don't like the jagged edge"). */
    DW.soften = function (v, nx, nz) {
        var out = new Float32Array(v.length), x, z;
        for (z = 0; z < nz; z++) for (x = 0; x < nx; x++) {
            var l = x ? -1 : 0, r = x < nx - 1 ? 1 : 0, n = z * nx + x, u = n - (z ? nx : 0), d = n + (z < nz - 1 ? nx : 0);
            out[n] = (4 * v[n] + 2 * (v[n + l] + v[n + r] + v[u] + v[d]) + v[u + l] + v[u + r] + v[d + l] + v[d + r]) / 16;
        }
        return out;
    };

    /* The ground in the trees of a made-up long course: how far under their
       crowns each place is, in a map over the hole, off the trees as they were
       just built. The turf paints fallen leaves and moss by it (LONG_WOOD,
       shaders.js) and the blades round the ball thin out. It is the turf
       itself and not a sheet over it, so no edge of it stands up from low down. */
    var LEAF_BED = { green: [0.262, 0.194, 0.105], autumn: [0.470, 0.265, 0.095] }, BED_N = 192;
    DW.leafBed = function (theme) {
        var feet = R.trunkFeet || [], i, j, k, x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, far = 5;
        R.leafBed = null;
        if (R.bedTex) { R.bedTex.dispose(); R.bedTex = null; }
        if (!R.crownsTogether || feet.length < 3) return;
        feet.forEach(function (t) { x0 = Math.min(x0, t.x); x1 = Math.max(x1, t.x); z0 = Math.min(z0, t.z); z1 = Math.max(z1, t.z); });
        x0 -= far; z0 -= far; x1 += far; z1 += far;
        var N = BED_N, dx = (x1 - x0) / N, dz = (z1 - z0) / N, sum = new Float32Array(N * N), d = new Uint8Array(N * N * 4);
        feet.forEach(function (t) {
            var r = Math.max(1.1, Math.min(2.4, t.crown * 1.15)), out = r * 2;
            for (k = Math.max(0, Math.floor((t.z - out - z0) / dz)); k < N && z0 + k * dz < t.z + out; k++) {
                for (j = Math.max(0, Math.floor((t.x - out - x0) / dx)); j < N && x0 + j * dx < t.x + out; j++) {
                    var ax = x0 + (j + 0.5) * dx - t.x, az = z0 + (k + 0.5) * dz - t.z;
                    sum[k * N + j] += Math.exp(-(ax * ax + az * az) / (r * r));
                }
            }
        });
        for (i = 0; i < N * N; i++) { d[i * 4] = 255 * (1 - Math.exp(-sum[i])); d[i * 4 + 3] = 255; }
        // Nothing at the rim, which is what the clamped map gives everywhere beyond.
        for (i = 0; i < N; i++) d[i * 4] = d[(N * (N - 1) + i) * 4] = d[i * N * 4] = d[(i * N + N - 1) * 4] = 0;
        var tex = R.bedTex = new THREE.DataTexture(d, N, N, THREE.RGBAFormat);
        tex.minFilter = tex.magFilter = THREE.LinearFilter;
        tex.needsUpdate = true;
        R.canopyMap.value = tex;
        R.canopyBox.value.set(x0, z0, 1 / (x1 - x0), 1 / (z1 - z0));
        var c = new THREE.Color(theme && theme.leaf ? theme.leaf[0] : 0), hue = c.r > c.g ? LEAF_BED.autumn : LEAF_BED.green;
        R.forestA.value.set(hue[0], hue[1], hue[2], 0);
        R.leafBed = function (x, z) {
            j = Math.floor((x - x0) / dx); k = Math.floor((z - z0) / dz);
            return j < 0 || k < 0 || j >= N || k >= N ? 0 : d[(k * N + j) * 4] / 255;
        };
    };

    // Laser canopy cover texture (the baked ground's `canopy`), which says
    // where the rough is forest floor: Sveg's tallhed, Tyresö's woods.
    function syncCanopy(theme, hole) {
        var ground = theme && (theme.tallhed ? G3.SVEG_GROUND : theme.meadow ? G3.TYRESO_GROUND : null);
        var Cg = ground ? ground.canopy : hole && hole.wood && woodGrid(hole.wood);
        if (!Cg || !Cg.v) { R.canopyBox.value.set(0, 0, 0, 0); return; }
        if (!Cg.tex) {
            var n = Cg.nx * Cg.nz, rgba = new Uint8Array(n * 4), i, floor = ground ? Cg.v : DW.soften(woodFloor(Cg), Cg.nx, Cg.nz);
            for (i = 0; i < n; i++) {
                var v = Math.round(floor[i]);
                rgba[i * 4] = v; rgba[i * 4 + 1] = v; rgba[i * 4 + 2] = v; rgba[i * 4 + 3] = 255;
            }
            var svegCanopyTex = Cg.tex = new THREE.DataTexture(rgba, Cg.nx, Cg.nz, THREE.RGBAFormat);
            svegCanopyTex.minFilter = THREE.LinearFilter;
            svegCanopyTex.magFilter = THREE.LinearFilter;
            svegCanopyTex.wrapS = svegCanopyTex.wrapT = THREE.ClampToEdgeWrapping;
            svegCanopyTex.needsUpdate = true;
        }
        R.canopyMap.value = Cg.tex;
        // A club's wood counts its cells from their corners, a baked ground from their middles.
        var half = ground ? Cg.d / 2 : 0;
        R.canopyBox.value.set(Cg.x0 - half, Cg.z0 - half, 1 / (Cg.nx * Cg.d), 1 / (Cg.nz * Cg.d));
    }

    /* The soft edge of a traced fairway. A Home Turf fairway is a union of
       discs laid from the laser scan (courses.js → `fairwayPaint`), and where
       two discs overlap the rough between them comes to a point: a wedge of
       pale, taller grass stabbing into the mown turf, ruled by two straight-
       looking arcs (the owner's screenshot, Sveg 1: "can we fudge these
       lines a bit? smooth them"). Physics keeps the discs; this is paint.

       The discs' distance field is merged with a smooth minimum, which
       fills each notch with a fillet. The outline stays smooth, but the cut
       itself is a cut: FWY_CUT of the change happens within FWY_LINE of the
       outline (about 4 m across), and only the rest runs the long way, from
       FWY_INNER inside to FWY_FEATHER into the rough. All of it on the long
       ramp (until v1.473.0) was 14 m of blur, and from above every fairway
       was a green smear (the owner, 2026-12-22: "perhaps not all fairway and
       rough need to be Smooth?"). It fades the mower bands, colour and blade
       coverage together. The discs and the rough share one texture across the
       estate.

       Its G channel is the sand's (Home Turf only): 0.5 on a bunker's edge,
       under it inside, over it outside, so linear filtering keeps the edge
       sharp at any cell. The grass layers drop every blade over the sand
       (shaders.js, SAND_CUT): a ground triangle straddling a bunker's rim is
       not cut on an estate, and the 23 cm rough it carried stood up through
       the sand as green tufts in the bunker (the owner, v1.423.0: "There is
       also grass over he bunkers"). */
    var FWY_CELL = 0.2, FWY_FILLET = 1.6, FWY_FEATHER = 1.7, FWY_INNER = 0.85, SAND_RANGE = 0.5;
    var FWY_CUT = 0.8, FWY_LINE = 0.36;
    DW.fwyEdge = { key: null, tex: null, box: null };
    function syncFairwayEdge(hole) {
        var pads = (hole && hole.pads) || [];
        var discs = pads.filter(function (p) { return p.fairwayPaint && p.r; });
        var sands = G3.realHole(hole) ? pads.filter(function (p) { return p.kind === 'sand' && p.r && p.inlay; }) : [];
        R.sandFlush = sands.length > 0;
        if (!discs.length && !sands.length) { R.fwyBox.value.set(0, 0, 0, 0); return; }
        var ends = discs.length ? discs : sands;
        // A real course's paths and fields share the texture (scenery.js).
        var sc = hole.scenery && G3.scenery ? hole.scenery : null;
        var key = (sc ? 's' : '') + discs.length + ':' + sands.length + ':' + ends[0].x + ',' + ends[0].z + ':' + ends[ends.length - 1].x;
        if (DW.fwyEdge.key !== key) {
            var pad = FWY_FILLET + FWY_FEATHER + FWY_CELL, x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
            discs.concat(sands).forEach(function (p) {
                x0 = Math.min(x0, p.x - pad); z0 = Math.min(z0, p.z - pad);
                x1 = Math.max(x1, p.x + p.w + pad); z1 = Math.max(z1, p.z + p.d + pad);
            });
            if (sc) { x0 = Math.min(x0, sc.x0 || 0); z0 = Math.min(z0, sc.z0 || 0); x1 = Math.max(x1, sc.w); z1 = Math.max(z1, sc.d); }
            var nx = Math.min(2048, Math.ceil((x1 - x0) / FWY_CELL) + 1);
            var nz = Math.min(2048, Math.ceil((z1 - z0) / FWY_CELL) + 1);
            var cx = (x1 - x0) / (nx - 1), cz = (z1 - z0) / (nz - 1);
            var far = 1e3, d = new Float32Array(nx * nz).fill(far), k = FWY_FILLET;
            discs.forEach(function (p) {
                var cut = p.wave && p.wave.shape, rx = p.w / 2, rz = p.d / 2, ox = p.x + rx, oz = p.z + rz, rm = Math.min(rx, rz);
                var i0 = Math.max(0, Math.floor((p.x - pad - x0) / cx)), i1 = Math.min(nx - 1, Math.ceil((p.x + p.w + pad - x0) / cx));
                var j0 = Math.max(0, Math.floor((p.z - pad - z0) / cz)), j1 = Math.min(nz - 1, Math.ceil((p.z + p.d + pad - z0) / cz));
                for (var j = j0; j <= j1; j++) {
                    var qz = (z0 + j * cz - oz) / rz;
                    for (var i = i0; i <= i1; i++) {
                        var qx = (x0 + i * cx - ox) / rx;
                        var b = cut ? Math.hypot(qx * rx, qz * rz) - G3.physics.padRadius(p, Math.atan2(qz * rz, qx * rx)) :
                            (Math.sqrt(qx * qx + qz * qz) - 1) * rm, at = j * nx + i, a = d[at];
                        // Polynomial smooth minimum (Quilez): min(a, b) less a
                        // bulge where the two are close — the fillet.
                        var h = Math.max(k - Math.abs(a - b), 0) / k;
                        d[at] = Math.min(a, b) - h * h * k * 0.25;
                    }
                }
            });
            var sd = new Float32Array(nx * nz).fill(SAND_RANGE), P = G3.physics;
            sands.forEach(function (p) {
                var ox = p.x + p.w / 2, oz = p.z + p.d / 2, m = SAND_RANGE + FWY_CELL;
                var i0 = Math.max(0, Math.floor((ox - p.r - m - x0) / cx)), i1 = Math.min(nx - 1, Math.ceil((ox + p.r + m - x0) / cx));
                var j0 = Math.max(0, Math.floor((oz - p.r - m - z0) / cz)), j1 = Math.min(nz - 1, Math.ceil((oz + p.r + m - z0) / cz));
                for (var j = j0; j <= j1; j++) {
                    var dz = z0 + j * cz - oz;
                    for (var i = i0; i <= i1; i++) {
                        var dx = x0 + i * cx - ox, at = j * nx + i;
                        var s = Math.sqrt(dx * dx + dz * dz) - P.padRadius(p, Math.atan2(dz, dx));
                        if (s < sd[at]) sd[at] = s;
                    }
                }
            });
            var rgba = new Uint8Array(nx * nz * 4);
            for (var n = 0; n < nx * nz; n++) {
                // Keep the inside of the ramp too. The shader eases it once,
                // after adding the same grass noise on both sides of the cut.
                var v = discs.length ? (1 - FWY_CUT) * Math.min(1, Math.max(0, (FWY_FEATHER - d[n]) / (FWY_FEATHER + FWY_INNER))) +
                    FWY_CUT * Math.min(1, Math.max(0, (FWY_LINE - d[n]) / (2 * FWY_LINE))) : 0;
                rgba[n * 4] = Math.round(v * 255);
                rgba[n * 4 + 1] = Math.round(255 * Math.min(1, Math.max(0, 0.5 + sd[n] / (2 * SAND_RANGE))));
                rgba[n * 4 + 3] = 255;
            }
            if (sc) {
                // Mown ground stays mown: a path stops where a fairway, a
                // tee or a bunker starts.
                var bare = new Uint8Array(nx * nz);
                sc.tees.forEach(function (q) {
                    var m = q.r + 0.1;
                    for (var j = Math.max(0, Math.floor((q.z - m - z0) / cz)); j < nz && z0 + j * cz < q.z + m; j++) {
                        for (var i = Math.max(0, Math.floor((q.x - m - x0) / cx)); i < nx && x0 + i * cx < q.x + m; i++) {
                            if (Math.hypot(x0 + i * cx - q.x, z0 + j * cz - q.z) < m) bare[j * nx + i] = 1;
                        }
                    }
                });
                G3.scenery.paint(sc, rgba, nx, nz, x0, z0, cx, cz, function (n, through) { return bare[n] || !through && d[n] < 0.25 || sd[n] < 0.2; });
            }
            if (DW.fwyEdge.tex) DW.fwyEdge.tex.dispose();
            var tex = new THREE.DataTexture(rgba, nx, nz, THREE.RGBAFormat);
            tex.minFilter = THREE.LinearFilter;
            tex.magFilter = THREE.LinearFilter;
            tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
            tex.needsUpdate = true;
            // Texel centres sit on the grid points, hence the half cell.
            DW.fwyEdge = { key: key, tex: tex, box: [x0 - cx / 2, z0 - cz / 2, 1 / (nx * cx), 1 / (nz * cz)] };
        }
        R.fwyMap.value = DW.fwyEdge.tex;
        R.fwyBox.value.set(DW.fwyEdge.box[0], DW.fwyEdge.box[1], DW.fwyEdge.box[2], DW.fwyEdge.box[3]);
    }

    // The colour a blade sheet averages to, which is what its small mips draw.
    // The rough's colour as it is seen from off, for ground that has to meet it.
    DW.roughTone = function () {
        var m = sheetMean(TX.shellFor('rough', true));
        return R.surf.shells.rough.mean.clone().multiply(new THREE.Color(m[0] / 255, m[1] / 255, m[2] / 255));
    };
    function sheetMean(tex) {
        if (tex.userData && tex.userData.mean) return tex.userData.mean;
        var c = tex.image, d = (c.data || c.getContext('2d').getImageData(0, 0, c.width, c.height).data), m = [0, 0, 0], n = 0, i;
        for (i = 0; i < d.length; i += 4 * 37) { m[0] += d[i]; m[1] += d[i + 1]; m[2] += d[i + 2]; n++; }
        m = m.map(function (v) { return Math.max(1, v / n); });
        (tex.userData || (tex.userData = {})).mean = m;
        return m;
    }

    // Bake the inner ramp once on the bed. Its shell clones inherit a byte
    // per vertex instead of sampling the map per pixel on every layer.
    // Tees share fairway batches but keep zero rim weight.
    function fairwayRim(geo, pad, cx, cz) {
        var pos = geo.attributes.position, rim = new Uint8Array(pos.count);
        if (pad.fairwayPaint) {
            var map = DW.fwyEdge.tex.image, box = R.fwyBox.value;
            for (var i = 0; i < pos.count; i++) {
                var x = Math.floor((pos.getX(i) + cx - box.x) * box.z * map.width);
                var z = Math.floor((pos.getZ(i) + cz - box.y) * box.w * map.height);
                rim[i] = 255 - map.data[4 * (z * map.width + x)];
            }
        }
        geo.setAttribute('fwyRim', new THREE.BufferAttribute(rim, 1, true));
    }

    /* Strata: the cut earth banded by height, for a theme that names its beds
       (`theme.strata`, the canyon's). A canyon wall is the one face on the
       card that is the whole picture, and one flat colour on it read as a
       wall painted red; the eye knows the Grand Canyon by its beds running
       level across every butte. So the colour is a function of *world*
       height, not of the face — the same bed comes out at the same level on
       every cliff on the hole, which is exactly what makes it read as rock
       laid down rather than paint put on. Each stop is [y, colour], the
       colour from that height up; the boundaries wander with x and z, every
       bed carries finer bedding inside it, stains run down the face (the
       desert varnish a wall wears) and cracks run through it, fading out
       with distance before they are finer than a pixel. All of it is noise:
       as two sines, bedding and stains crossed into a plaid on a big face
       (Alpenglow 2's cliff, until v1.529.0). The
       colours are baked into the source — one program, keyed by the palette
       and how wet it is — so there is no uniform to keep in step. */
    function strataOn(mat, stops, damp, crag) {
        function f(n) { return n.toFixed(4); }
        function col(hex) {
            var c = new THREE.Color(hex).multiplyScalar(damp);
            return 'vec3(' + f(c.r) + ', ' + f(c.g) + ', ' + f(c.b) + ')';
        }
        var src = [
            'varying vec3 vStrata;',
            'float rkH(vec3 i) { i = fract(i * 0.3183 + vec3(0.71, 0.113, 0.419)); i *= 17.0; return fract(i.x * i.y * i.z * (i.x + i.y + i.z)); }',
            'float rkN(vec3 p) {',
            '    vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
            '    return mix(mix(mix(rkH(i), rkH(i + vec3(1.0, 0.0, 0.0)), f.x), mix(rkH(i + vec3(0.0, 1.0, 0.0)), rkH(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),',
            '        mix(mix(rkH(i + vec3(0.0, 0.0, 1.0)), rkH(i + vec3(1.0, 0.0, 1.0)), f.x), mix(rkH(i + vec3(0.0, 1.0, 1.0)), rkH(i + vec3(1.0)), f.x), f.y), f.z);',
            '}',
            'vec3 strataAt(vec3 p) {',
            '    float h = p.y + 0.22 * sin(p.x * 0.21 + p.z * 0.09) + 0.16 * sin(p.z * 0.33 - p.x * 0.12);',
            '    float mott = rkN(p * vec3(0.8, 0.5, 0.8)); h += (mott - 0.5) * 0.7;',
            '    vec3 c = ' + col(stops[0][1]) + ';'
        ], i;
        for (i = 1; i < stops.length; i++) {
            src.push('    c = mix(c, ' + col(stops[i][1]) + ', smoothstep(' +
                f(stops[i][0] - 0.12) + ', ' + f(stops[i][0] + 0.12) + ', h));');
        }
        src.push(
            '    float bed = 0.86 + 0.26 * rkN(vec3(p.x * 0.3, h * 4.2, p.z * 0.3));',
            '    float stain = 0.8 + 0.36 * rkN(vec3(p.x * 2.1, p.y * 0.2 + mott, p.z * 2.1));',
            '    float seam = abs(rkN(vec3(p.x * 0.75 + mott, p.y * 0.32, p.z * 0.75)) - 0.5);',
            '    float near = 1.0 - smoothstep(35.0, 90.0, distance(-(viewMatrix[3].xyz * mat3(viewMatrix)), p));',   // r128 gives a Lambert no cameraPosition
            '    float crack = 1.0 - 0.3 * near * smoothstep(0.35, 0.65, mott) * (1.0 - smoothstep(0.008, 0.04, seam));',
            '    return c * bed * stain * crack;',
            '}', '');
        /* A crag is a handful of big planes, which is what the ball meets, and
           lit as they are they were folded paper. So it is broken like the
           mountains behind it (CRAG_GLSL, shaders.js): blocks and clefts out
           of a picture of rock, bright towards the sun and dark away from it.
           And the snow lies where it can: a steep face keeps the bed below. */
        /* …or fluted (`crag: 'fluted'`), the boulders' calm look on a mountain:
           tall ribs of dark rock with sharp edges, one colour, lit by which way
           each side of a rib faces. The beds went round Hakone's cones as
           courses of masonry. Moss lies in drifts where a face leans back. */
        if (crag === 'fluted') src.push(
            'uniform vec3 uCragSun;', 'varying vec3 vStrataN;', SH.CRAG_GLSL,
            'float rkRib(vec3 p) { return 1.0 - abs(2.0 * rkN(p) - 1.0); }',
            'float rkFlute(vec3 p) {',
            '    p.xz += 0.5 * sin(p.y * 0.23 + p.zx * 0.4) + 0.13 * sin(p.y * 1.3 + p.zx * 1.1);',
            // Ribs break off and start again, or a cliff is a curtain.
            '    p.y += 1.3 * rkN(p * vec3(0.5, 0.35, 0.5) + 11.0);',
            '    return rkRib(p * vec3(0.62, 0.13, 0.62)) + 0.45 * rkRib(p * vec3(1.45, 0.42, 1.45) + 5.0) + 0.13 * rkRib(p * vec3(3.6, 1.5, 3.6) + 9.0);',
            '}',
            'vec3 cragAt(vec3 p) {',
            '    vec3 n = normalize(vStrataN);',
            '    vec3 s = uCragSun - n * dot(uCragSun, n); s /= max(length(s), 0.2);',
            '    float high = rkFlute(p), rise = high - rkFlute(p + s * 0.2), grit = cragRock(p * 0.5, n, uCragSun).x;',
            '    vec3 c = strataAt(p) * 1.3 * (0.72 + 0.30 * high) * (1.0 + clamp(2.0 * rise, -0.36, 0.36)) * (0.86 + 0.28 * grit);',
            // An upright cliff is broken blocks, as a mountain's face: in ribs it hung like a curtain (Hakone 3).
            '    vec2 big = cragRock(p * 0.12, n, uCragSun), small = cragRock(p.zyx * 0.41, n.zyx, uCragSun.zyx);',
            '    vec3 wall = strataAt(p) * 1.1 * (0.84 + 0.5 * (big.x * 0.65 + small.x * 0.35)) * (1.0 + clamp(big.y * 0.65 + small.y * 0.4, -0.38, 0.32));',
            '    c = mix(wall, c, smoothstep(0.02, 0.07, abs(n.y)));',
            '    float moss = smoothstep(0.62, 0.86, n.y * 0.55 + rkN(p * vec3(0.7, 0.5, 0.7)) * 0.75 + (grit - 0.5) * 0.3);',
            '    return mix(c, vec3(0.13, 0.21, 0.10) * (0.7 + 0.5 * grit + 0.2 * high), 0.7 * moss);',
            '}', '');
        /* Sandstone: layers of uneven depth, each weathered round, dipping a
           little and dying out along the face (even ledges all the way round
           made Redstone 2's arch a brick one), its face worn into soft swells with
           creases between them. It wore the photo-like picture of the
           mountains at first, stretched and blurred on a wall one stands under. */
        else if (crag === true) src.push(
            'uniform vec3 uCragSun;', 'varying vec3 vStrataN;', SH.CRAG_GLSL,
            'float rkSwell(vec3 p) {',
            '    p += 0.45 * (rkN(p * 0.8 + 3.0) - 0.5);',
            '    float a = abs(2.0 * rkN(p * vec3(0.38, 0.95, 0.38)) - 1.0), b = abs(2.0 * rkN(p.zxy * vec3(1.05, 1.05, 2.6) + 5.0) - 1.0), c = rkN(p * vec3(3.4, 5.2, 3.4) + 9.0);',
            '    return 0.55 * sqrt(a + 0.04) + 0.30 * sqrt(b + 0.03) + 0.15 * c;',
            '}',
            'vec3 cragAt(vec3 p) {',
            '    vec3 n = normalize(vStrataN);',
            '    float steep = 1.0 - smoothstep(0.35, 0.7, abs(n.y) + (rkN(p * 1.7) - 0.5) * 0.3);',
            '    vec3 s = uCragSun - n * dot(uCragSun, n); s /= max(length(s), 0.3);',
            '    float block = rkSwell(p), rise = block - rkSwell(p + s * 0.16), grit = cragRock(p * 0.9, n, uCragSun).x;',
            '    vec3 c = strataAt(p + vec3(0.0, (block - 0.5) * 0.5, 0.0));',
            '    float y = p.y + 0.07 * p.x - 0.05 * p.z + 0.5 * sin(p.x * 0.17 + p.z * 0.13) + 0.22 * block;',
            '    float lay = y * 0.85 + 1.5 * rkN(vec3(3.0, y * 0.55, 8.0)) + 0.35 * rkN(p * vec3(0.5, 0.3, 0.5)), bedN = floor(lay), ledge = lay - bedN;',
            '    float runs = smoothstep(0.38, 0.62, rkN(vec3(p.x * 0.32, bedN * 5.0, p.z * 0.32)));',
            '    float worn = 1.0 + 0.14 * smoothstep(0.35, 0.95, ledge) - 0.26 * smoothstep(0.22, 0.0, ledge) * runs - 0.10 * smoothstep(0.9, 1.0, ledge) * runs;',
            '    c *= mix(1.0, (0.92 + 0.14 * rkH(vec3(bedN, 3.0, 7.0))) * worn, steep);',
            '    c *= 1.0 + clamp(1.5 * rise, -0.26, 0.26) * mix(0.4, 1.0, steep);',
            // Right under the wall: thin layers and grains of sand, each gone before it is finer
            // than a pixel, in place of the picture, which was round smears there (Redstone 4).
            '    float px = max(length(dFdx(p)), length(dFdy(p))), close = 1.0 - smoothstep(0.006, 0.02, px);',
            '    if (close > 0.0) {',
            '        float thin = rkN(vec3(p.x * 1.3, y * 13.0 + 2.0 * rkN(p * 2.3), p.z * 1.3)) - 0.5;',
            '        vec3 q = mat3(0.36, 0.48, -0.80, -0.80, 0.60, 0.0, 0.48, 0.64, 0.60) * p;',
            '        float sand = (rkN(q * 21.0) - 0.5) * 0.6 + (rkN(q.zxy * 57.0 + 3.0) - 0.5) * (1.0 - smoothstep(0.004, 0.010, px));',
            '        c *= 1.0 + close * (0.26 * thin * steep + 0.24 * sand);',
            '        grit = mix(grit, 0.45, close * 0.85);',
            '    }',
            '    return c * (0.80 + 0.36 * block) * (0.91 + 0.22 * grit);',
            '}', '');
        else if (crag) src.push(
            'uniform vec3 uCragSun;', SH.CRAG_GLSL,
            // Broken ribs, as the range behind has them (RG_CRAG).
            'float rkRib(vec3 p) { return 1.0 - abs(2.0 * rkN(p) - 1.0); }',
            'float rkFlute(vec3 p) {',
            '    p.xz += 0.5 * sin(p.y * 0.31 + p.zx * 0.4); p.y += 1.6 * rkN(p * vec3(0.4, 0.3, 0.4) + 11.0);',
            '    return rkRib(p * vec3(0.33, 0.17, 0.33)) + 0.45 * rkRib(p * vec3(0.86, 0.46, 0.86) + 5.0) + 0.12 * rkRib(p * vec3(2.3, 1.6, 2.3) + 9.0);',
            '}',
            'vec3 cragAt(vec3 p) {',
            '    vec3 n = normalize(cross(dFdx(p), dFdy(p)));',
            '    float steep = 1.0 - smoothstep(0.35, 0.7, abs(n.y) + (rkN(p * 1.7) - 0.5) * 0.3);',
            '    vec3 s = uCragSun - n * dot(uCragSun, n); s /= max(length(s), 0.3);',
            '    float rib = rkFlute(p), lit = clamp(1.9 * (rib - rkFlute(p + s * 0.22)), -0.34, 0.30), high = clamp(rib / 1.45, 0.0, 1.0) * 0.8 + 0.2 * cragRock(p * 0.5, n, uCragSun).x;',
            '    vec3 c = strataAt(vec3(p.x, mix(p.y, min(p.y, ' + f(stops[stops.length - 1][0] - 0.8) + '), steep), p.z));',
            '    return c * mix(1.0, 0.72 + 0.46 * high, 0.4 + 0.6 * steep) * (1.0 + lit * mix(0.35, 1.0, steep));',
            '}', '');
        var key = (crag ? 'crag:' + crag + ':' : '') + 'strata:' + damp.toFixed(3) + ':' + JSON.stringify(stops);
        /* …and it keeps the cup open like every other side (cupHoleShader):
           a bench face under Redstone's fourth green slants through the
           shaft, and once the long cup was cut shallower (v1.397.0) its rock
           showed on the cup's floor. */
        mat.onBeforeCompile = function (sh) {
            cupHoleShader.call(mat, sh);
            if (crag) { sh.uniforms.uCragSun = DW.LEAF_U.sunDir; sh.uniforms.uCrag = { value: crag === 'fluted' ? G3.textures.planes() : G3.textures.crag() }; }
            sh.vertexShader = 'varying vec3 vStrata;\n' + (crag === true || crag === 'fluted' ? 'varying vec3 vStrataN;\n' : '') + sh.vertexShader.replace('#include <project_vertex>',
                '#include <project_vertex>\n    vStrata = (modelMatrix * vec4(transformed, 1.0)).xyz;' + (crag === true || crag === 'fluted' ? '\n    vStrataN = mat3(modelMatrix) * normal;' : ''));
            sh.fragmentShader = src.join('\n') + sh.fragmentShader.replace('#include <color_fragment>',
                '#include <color_fragment>\n    diffuseColor.rgb = ' + (crag ? 'cragAt' : 'strataAt') + '(vStrata);');
        };
        if (crag) mat.extensions = { derivatives: true };
        mat.customProgramCacheKey = function () { return key; };
        return mat;
    }

    DW.strataOn = strataOn;

    /* The fins: a pad's open edge seen side-on (addFins). Lit like the
       shells, coloured root to tip by the vertex (the stack's own darkest and
       lightest layer, `shells`), double-sided because an edge is looked at
       from either side, and cut out the way the shells are — alpha to
       coverage on a pixel-wide ramp (shaders.js, TURF_A2C) — so a blade's
       outline is as smooth as the top of the turf's. */
    var SWAY_U = DW.SWAY_U = { uSwayT: { value: 0 }, uSwayW: { value: new THREE.Vector3(0, 0, 0) } };
    var FIN_SWAY_U = { green: { value: 0.015 }, fairway: { value: 0.025 }, rough: { value: 0.04 } };

    function finShader(kind) {
        var ampU = FIN_SWAY_U[kind] || FIN_SWAY_U.rough;
        return function (shader) {
            /* …and it parts round the ball as the shells do (the turf's nest,
               nestBall): a fin along a step beside a long-game lie stood in front
               of the ball and the club head laid behind it (the owner, v1.272.0:
               "can't see the club on fairway"). */
            shader.uniforms.turfNest = R.nest;
            shader.uniforms.turfSight = R.sight;
            shader.uniforms.uSwayT = SWAY_U.uSwayT;
            shader.uniforms.uSwayW = SWAY_U.uSwayW;
            shader.uniforms.uFinSway = ampU;
            shader.vertexShader = 'varying vec3 vFin;\nuniform float uSwayT;\nuniform vec3 uSwayW;\nuniform float uFinSway;\n' +
                shader.vertexShader.replace('#include <begin_vertex>', [
                    '#include <begin_vertex>',
                    // An instance (a tuft on a stream's bank) stands and sways by its own place.
                    '\t#ifdef USE_INSTANCING',
                    '\tmat4 finM = modelMatrix * instanceMatrix;',
                    '\t#else',
                    '\tmat4 finM = modelMatrix;',
                    '\t#endif',
                    '\tvFin = ( finM * vec4( transformed, 1.0 ) ).xyz;',
                    '\t#ifdef USE_MAP',
                    '\tfloat finTip = smoothstep(0.28, 1.0, uv.y);',
                    '\tif (finTip > 0.0 && uFinSway > 0.0) {',
                    '\t\tfloat fPh = dot(vFin.xz, vec2(0.45, 0.71)) - dot(vFin.xz, uSwayW.xy) * 0.25;',
                    '\t\tfloat fRip = 0.58 + 0.42 * sin(uSwayT * 1.45 + fPh);',
                    '\t\tfloat fFl = sin(uSwayT * 2.6 + fPh * 2.3) * (0.14 + uSwayW.z * 0.25);',
                    '\t\tvec2 fOff = (uSwayW.xy * fRip + vec2(fFl, fFl * 0.6)) * finTip * uFinSway;',
                    '\t\t#ifdef USE_INSTANCING',
                    '\t\tfOff = (vec3(fOff.x, 0.0, fOff.y) * mat3(instanceMatrix)).xz / dot(instanceMatrix[1].xyz, instanceMatrix[1].xyz);',
                    '\t\t#endif',
                    '\t\ttransformed.xz += fOff;',
                    '\t\tvFin = ( finM * vec4( transformed, 1.0 ) ).xyz;',
                    '\t}',
                    '\t#endif'
                ].join('\n'));
            shader.fragmentShader = 'varying vec3 vFin;\nuniform vec4 turfNest;\nuniform vec4 turfSight;\n' + shader.fragmentShader.replace('#include <alphatest_fragment>', [
                '  float aFw = fwidth(diffuseColor.a);',
                '#ifdef FIN_FAR',
                // Dark at the root, straw at the tips and a few broad strands: in one
                // tone a tuft some way off was a smooth green fan cut out of paper.
                '  float fFar = smoothstep(0.004, 0.022, max(fwidth(vUv.x), fwidth(vUv.y)));',
                '  float fStrand = 0.5 + 0.5 * sin(vUv.x * 41.0 + 2.6 * sin(vUv.x * 17.0 + vFin.x * 3.0) + vUv.y * 2.0);',
                '  vec3 fTone = vColor * FIN_FAR; fTone = mix(fTone, vec3(0.50, 0.44, 0.25) * dot(vColor, vec3(0.36)), 0.65 * fStrand * smoothstep(0.25, 0.8, vUv.y));',
                '  diffuseColor.rgb = mix(diffuseColor.rgb, fTone * (0.52 + 0.80 * vUv.y) * (0.80 + 0.36 * fStrand), 0.62 * fFar);',
                '#endif',
                '  if (turfNest.w > 0.0) {',
                '    float nd = length(vFin.xz - turfNest.xz) / turfNest.w;',
                '    if (nd < 1.0 && vFin.y > turfNest.y + turfNest.w * mix(0.1, 0.85, smoothstep(0.3, 1.0, nd))) discard;',
                '  }',
                // …and see-through along the eye's line to it (sightBall).
                '  if (turfSight.w > 0.0 && turfNest.w > 0.0) {',
                '    vec2 sab = turfSight.xz - turfNest.xz;',
                '    float st = clamp(dot(vFin.xz - turfNest.xz, sab) / max(dot(sab, sab), 1e-4), 0.0, 1.0);',
                '    if (length(vFin.xz - turfNest.xz - sab * st) < turfSight.w && vFin.y > mix(turfNest.y + turfNest.w * 0.2, turfSight.y, st)) discard;',
                '  }',
                '#ifdef ALPHATEST',
                '  float cover = (diffuseColor.a - ALPHATEST) / max(aFw, 0.02) + 0.5;',
                '  if ( cover <= 0.0 ) discard;',
                '  diffuseColor.a = clamp(cover, 0.0, 1.0);',
                '#endif'
            ].join('\n'));
        };
    }
    function finMaterial(set, kind) {
        var mat = new THREE.MeshLambertMaterial({
            map: TX.fin, vertexColors: true, alphaTest: 0.5, alphaToCoverage: true,
            side: THREE.DoubleSide
        });
        mat.extensions = { derivatives: true };
        mat.onBeforeCompile = finShader(kind);
        mat.customProgramCacheKey = function () { return 'fin-sway'; };
        mat.userData.root = set.root;
        mat.userData.tip = set.tip;
        return mat;
    }

    /* The rolled edge of a real course's bunker (render-bunkers.js). Its solid
       turf was one flat colour, an olive band round the sand, and the blades on
       its far side showed their unlit backs as a dark sawtooth. It takes the
       ground's own tufts and dry drifts (shaders.js → TURF_FS_BODY), laid by the
       same place in the world so they run on across the edge, and every blade is
       lit as its upper side. */
    DW.rimGrass = function () {
        var mat = finMaterial(R.surf.shells.rough, 'rough'), fin = mat.onBeforeCompile, rich = DW.rich();
        if (rich) mat.defines = { TURF_RICH: '' };
        mat.onBeforeCompile = function (shader) {
            fin(shader);
            if (rich) shader.uniforms.soilMap = soilMap();
            shader.fragmentShader = 'uniform sampler2D soilMap;\n' + G3.shaders.ROUGH_ENDS + G3.shaders.LATTICE +
                shader.fragmentShader.split('gl_FrontFacing').join('true').replace('#include <color_fragment>', [
                '#include <color_fragment>',
                '  float rDry = smoothstep(0.34, 0.74, latticeNoise(vFin.xz * 0.12 + vec2(31.7, 5.3)) * 0.55 + latticeNoise(vFin.xz * 0.47 + vec2(3.9, 23.1)) * 0.45);',
                '  float grain = 0.0;',
                '#ifdef TURF_RICH',
                '  vec3 soA = texture2D(soilMap, vFin.xz * 6.5).rgb - 0.5;',
                '  vec3 soB = texture2D(soilMap, mat2(0.80, 0.60, -0.60, 0.80) * vFin.xz * 2.1).rgb - 0.5;',
                '  grain = (soA.r * 1.3 + soB.r * 0.8) * mix(1.0, 0.35, smoothstep(0.05, 0.4, vUv.y));',
                '#endif',
                '  diffuseColor.rgb *= mix(ROUGH_LUSH, ROUGH_DRY, rDry) * RIM_TONE * (1.0 + grain);'
            ].join('\n')).replace('void main() {', 'const vec3 RIM_TONE = vec3(0.85, 0.87, 0.76);\nvoid main() {');
        };
        mat.customProgramCacheKey = function () { return 'fin-rim'; };
        return mat;
    };

    // Cards of long grass (scenery.js): the fins' shader, one side a face.
    // `far`: how much a card brightens once its stems are finer than a pixel. The
    // small copies of the picture average the sunlit ones with the shade inside.
    DW.standingGrass = function (map, far) {
        var mat = new THREE.MeshLambertMaterial({ map: map, vertexColors: true, alphaTest: 0.42, alphaToCoverage: true });
        if (far) mat.defines = { FIN_FAR: 'vec3(' + far + ')' };
        mat.extensions = { derivatives: true };
        mat.onBeforeCompile = finShader('rough');
        mat.customProgramCacheKey = function () { return 'fin-sway'; };
        return mat;
    };

    function buildSurfaces(theme) {
        var traced = DW.grassStyle === GRASS.real && R.fwyBox.value.z > 0;
        var wet = R.weather ? (R.weather.wet || 0) : 0;
        /* A made-up long course that names no long grass of its own gets its
           lawn's, a shade deeper and greener. One cold green did for all of them, and lay
           beside Redstone's, Emberwood's and Lyngvik's yellow lawns like a
           piece of another course (the owner on Ashdown's: "don't match"). */
        if (DW.grassStyle.patches && !R.place && !theme.rough && theme.grass) {
            var lawn = new THREE.Color(theme.grass[1]);
            lawn.setRGB(lawn.r * 0.78, lawn.g * 0.86, lawn.b * 0.86);
            theme = Object.assign({}, theme, { rough: '#' + lawn.getHexString() });
        }
        var tex = TX.surfaces(theme);
        // Wet ground is darker ground, whatever it is made of.
        var damp = new THREE.Color(1, 1, 1).multiplyScalar(1 - wet * 0.24);
        /* Cut earth, and double-sided on purpose.

           A skirt is wound so its outside faces out, which is the only side
           there was ever anything to see from: every pad on the first eleven
           courses stands *above* the surround, so you are always outside the
           wall looking in at the course. A gorge is the first piece of ground
           where the camera goes below the lip and looks at the country's own
           skirts from the inside — and a single-sided wall seen from behind is
           not a wall, it is a hole with the surround showing through it. Two
           units of Dunmore's ravine came out as a mauve gash round the rim.

           Doubling costs nothing anywhere else: a skirt is under the ground it
           hangs from, so the back of one is only ever visible from inside a
           hole in the world, which is exactly the case this is for. */
        var side = new THREE.MeshLambertMaterial({
            color: new THREE.Color(theme.side).multiplyScalar(1 - wet * 0.20),
            side: THREE.DoubleSide
        });
        if (theme.strata) strataOn(side, theme.strata, 1 - wet * 0.20, theme.crag);   // which keeps the cup open too
        // The underside of a deck, where a cup is cut deeper than the deck is
        // thick (a tour hole's island), is in the shaft too (cupHoleShader).
        else side.onBeforeCompile = cupHoleShader;

        function tops(map, shine, dry, soaked) {
            return new THREE.MeshPhongMaterial({
                map: map, color: damp.clone(), shininess: shine,
                specular: new THREE.Color(dry).lerp(new THREE.Color(soaked), wet)
            });
        }

        /* Greens and fairways are the same turf, and this is where they stop
           being the same: a fairway is mown longer, so it is darker, flatter
           and rougher under the light — and it is the one of the two that is
           striped, so it wears the banded map (textures.js, grassTexture)
           while the green wears the plain one. */
        var fairway = new THREE.MeshPhongMaterial({
            map: tex.fairway,
            bumpMap: tex.greenBump,
            bumpScale: 0.055 + wet * 0.03,
            color: damp.clone().multiplyScalar(0.80),
            shininess: 2 + wet * 14,
            specular: new THREE.Color(0x141d12).lerp(new THREE.Color(0x3d4b50), wet)
        });

        var top = {
            fairway: fairway,
            /* Sand is the one flat surface with a height field of its own.
               The rake marks are drawn into the colour map as light and shade,
               which is a picture of them; the bump map is what makes the sun
               actually cross them — and the same light that does that is what
               finds the dish in a scooped bunker (courses.scoop) instead of
               leaving it a beige patch of the wrong shape. Wet sand is darker,
               flatter and shinier: rain fills the furrows in. */
            sand: (function () {
                var m = tops(tex.sand, 6 + wet * 55, 0x22201c, 0x9aa4ac);
                // A theme may tint it (Île Flottante's custard: until v1.226.2
                // its `sand` was never read, and its meringue islands were
                // white on beige with no edge to see).
                if (theme.sand) {
                    // Pale sand goes past white in full sun and its rake marks with it: the paler, the more it gives up.
                    var tint = new THREE.Color(theme.sand), day = R.weather ? DW.sunBalance(theme, R.weather).day : 0;
                    m.color.multiply(tint).multiplyScalar(1 - 0.16 * day * Math.max(0, Math.min(1, (tint.g - 0.6) / 0.25)));
                }
                // Full sun took the pale default past white, rake marks and all.
                else m.color.multiply(new THREE.Color(0xf4e6cc)).multiplyScalar(1 - 0.24 * (R.weather ? DW.sunBalance(theme, R.weather).day : 0));
                m.bumpMap = tex.sandBump;
                m.bumpScale = 0.028 * (1 - wet * 0.55);
                return m;
            })(),
            wood: tops(tex.wood, 8 + wet * 80, 0x151515, 0xb0bcc4),
            /* Rubber matting: no texture, a deep playfield colour (a theme
               may set `rubber`), matt with a dull sheen — the one floor
               that reads as soft. */
            rubber: new THREE.MeshPhongMaterial({
                color: new THREE.Color(theme.rubber || 0x2f3a7a).multiplyScalar(1 - wet * 0.15),
                shininess: 6 + wet * 40,
                specular: new THREE.Color(0x15181f).lerp(new THREE.Color(0x6a7480), wet)
            }),
            // Deck plate (The Helix): plain painted metal, matt, the colour of the station's own skin.
            plate: new THREE.MeshPhongMaterial({ color: 0x4d6078, shininess: 10, specular: 0x141a22 }),
            /* Ice gets the hardest specular on the course and the whitest
               highlight, because that is the only thing separating it from a
               pale patch of floor: the texture underneath it is depth and this
               is the surface over the top of it. Rain barely changes it —
               water on ice is still ice — so unlike every other surface here
               the wet term only takes it a little further the way it already
               was. */
            ice: (function () {
                var m = tops(tex.ice, 90 + wet * 40, 0xdff0ff, 0xffffff);
                if (theme.ice) {   // glacier ice, bluer than a rink: old snow in drifts over blue ice, with cracks and grit
                    m.color.multiply(new THREE.Color(theme.ice));
                    m.extensions = { derivatives: true };
                    m.onBeforeCompile = function (sh) {
                        cupHoleShader.call(m, sh);
                        sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nfloat gsH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\n' +
                            'float gsN(vec2 p) { vec2 i = floor(p), f = p - i; f *= f * (3.0 - 2.0 * f); return mix(mix(gsH(i), gsH(i + vec2(1.0, 0.0)), f.x), mix(gsH(i + vec2(0.0, 1.0)), gsH(i + 1.0), f.x), f.y); }')
                            .replace('#include <map_fragment>', ['#include <map_fragment>', '{',
                                '  vec2 gp = vCupW.xz; float px = max(fwidth(gp.x), fwidth(gp.y));',
                                '  float ga = gsN(gp * 0.35), gb = gsN(gp * 1.3 + 7.0), gc = gsN(gp * 5.0);',
                                '  float gd = mix(gsN(gp * 17.0), 0.5, smoothstep(0.02, 0.06, px)), ge = mix(gsN(gp * mat2(0.8, 0.6, -0.6, 0.8) * 61.0), 0.5, smoothstep(0.005, 0.016, px));',
                                // Old snow, granular, with a ragged edge to the bare ice.
                                '  float lie = ga * 0.50 + gb * 0.26 + gc * 0.14 + gd * 0.07 + ge * 0.05, drift = smoothstep(0.50, 0.56 + px, lie);',
                                // Cracks: long ones, and a net of fine ones between. A noise's half-way line, crooked by a finer noise.
                                '  vec2 gw = gp + 0.22 * vec2(gc, gsN(gp * 5.0 + 11.0)) + 0.04 * vec2(gd, ge);',
                                '  float l1 = abs(gsN(gw * vec2(0.62, 0.34)) - 0.5) / 0.62, l2 = abs(gsN(gw * vec2(1.5, 2.3) + 5.0) - 0.5) / 2.0;',
                                '  float crack = (1.0 - smoothstep(0.004, 0.012 + px, l1)) + 0.6 * (1.0 - smoothstep(0.002, 0.006 + px, l2)) * (1.0 - smoothstep(0.02, 0.08, px));',
                                '  vec3 bareIce = mix(vec3(0.14, 0.31, 0.41), vec3(0.31, 0.48, 0.56), gb * 0.6 + gc * 0.4) * (0.86 + 0.2 * gd + 0.1 * ge);',
                                '  bareIce = mix(bareIce, vec3(0.06, 0.20, 0.30), min(1.0, crack) * 0.85);',
                                '  vec3 snow = vec3(0.53, 0.58, 0.625) * (0.86 + 0.1 * gc + 0.1 * gd + 0.12 * ge);',
                                // A drift is thick in the middle and shows the ice at its rim.
                                '  diffuseColor.rgb = mix(bareIce, snow, drift * (0.72 + 0.28 * smoothstep(0.56, 0.66, lie)));',
                                '}'].join('\n'));
                    };
                    m.customProgramCacheKey = function () { return 'glaciersheet'; };
                }
                return m;
            }()),
            /* Glass, for the grid world: dark, glossy and faintly lit from
               inside, with no texture and no blades — and the grid is part of
               it (gridGlass), so the lines lie exactly on the surface. */
            glass: DW.gridGlass(new THREE.MeshPhongMaterial(Object.assign({
                color: 0x05030f, emissive: 0x10032e, shininess: 260, specular: 0x1c0c38
            }, theme.glass)), theme),
            rough: tops(tex.rough, 3 + wet * 40, 0x000000, 0x7d8a92),
            // The greens get the most of everything: a bump map of the same
            // blades that are in the colour map, so the light rakes across the
            // turf rather than lying on it flat. No bands in that colour map
            // and no stripe in the shells below — a green is cut in one
            // direction and reads as one tone.
            green: new THREE.MeshPhongMaterial({
                map: tex.green,
                bumpMap: tex.greenBump,
                bumpScale: 0.035 + wet * 0.02,
                color: damp.clone(),
                // Wet grass is dark and sheeny, not glittery: a bump map under
                // a hard specular puts a white speck on every blade and the
                // green comes out looking like frost.
                shininess: 4 + wet * 22,
                specular: new THREE.Color(0x1c2a18).lerp(new THREE.Color(0x4a5a60), wet)
            })
        };

        top.green.userData.relief = RELIEF.green;
        if (traced) fairway.defines = { FWY_RIM: '' };

        // Every top keeps the cup open (cupHoleShader) — except the grid's
        // glass, which has a splice of its own and is never cut for a cup.
        for (var tk in top) {
            // (Own property: every material inherits a no-op onBeforeCompile.)
            if (Object.prototype.hasOwnProperty.call(top, tk) &&
                !Object.prototype.hasOwnProperty.call(top[tk], 'onBeforeCompile')) {
                top[tk].onBeforeCompile = cupHoleShader;
            }
        }
        // The ground a Home Turf bunker is laid into stops at its edge
        // (shaders.js → SAND_TEST; off wherever syncFairwayEdge wrote no sand).
        ['rough', 'fairway'].forEach(function (k) {
            if (!R.sandFlush) return;
            if (top[k]) top[k].defines = Object.assign({}, top[k].defines, { SAND_CUT: '' });
        });

        // The earth under long grass, in the shade of the grass (`mean`, below). It shows
        // where the blades run down into a pond, and was pale chips along the far bank.
        if (DW.grassStyle.patches && !R.place && top.rough.color) top.rough.color.multiplyScalar(0.3);
        /* Box material order is +x, -x, +y, -y, +z, -z; an extruded slab has
           just two groups, caps then walls. Both arrays point at the same two
           materials, so a pad picks a shape rather than a look. */
        var pads = {};
        for (var k in top) {
            if (!Object.prototype.hasOwnProperty.call(top, k)) continue;
            pads[k] = {
                box: [side, side, top[k], side, side, side],
                slab: [top[k], side],
                /* An inlay is laid flush into the ground and is only lifted at
                   all to stop it z-fighting with what it is laid into, so the
                   twelve millimetres of wall round its edge is a rendering
                   artefact rather than a step. Painting that wall in cut earth
                   drew a brown ring round every green on the links; painting it
                   in the surface's own turf makes it what it is, which is
                   nothing. */
                inlay: [top[k], top[k]]
            };
        }

        /* A painted rail has a sheen on it in any weather and a hard one in the
           rain; it is also the brightest thing on most holes, which is what
           gives the bloom something to find. Four kinds, four materials, and
           twenty rails between them. */
        // A neon rail: the same paint, lit from inside as well, so the bloom
        // picks it up the way it picks up the grid.
        function glow(mat, color) {
            mat.emissive = new THREE.Color(color).multiplyScalar(0.7);
            return mat;
        }
        function paint(color) {
            return new THREE.MeshPhongMaterial({
                color: new THREE.Color(color).multiplyScalar(1 - wet * 0.16),
                shininess: 22 + wet * 80,
                specular: new THREE.Color(0x2a2f33).lerp(new THREE.Color(0xaab6bd), wet)
            });
        }

        /* The shells. One material per layer per grassy kind, shared by every
           pad wearing it — the same rule as the flat surfaces above, and the
           reason a hole with a dozen greens on it still only has these.

           Three numbers climb with the layer and one shader is spliced in.

           `alphaTest` climbs, so each shell keeps only the blades that reach
           it: the bottom one takes nearly everything, which is what hides the
           pad, and the top one takes the tallest fifth. The colour climbs too,
           because the bottom of a stand of grass is in the shade of the rest
           of it — and the last of it warms towards the light, which is the
           cheap version of the sun coming *through* a blade. Lit rather than
           unlit, so the sun rakes across the turf and a shell in the shadow of
           a rail goes dark with the pad under it.

           The splice is shaders.js's TURF, and it is what makes a course of
           tiled sheets stop looking like a course of tiled sheets: patches at
           a scale no tile has, and the mower's stripes in the light rather
           than only in the lie of the blades. */
        function smooth01(t) { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }
        function shells(kind, tex, base, layers, mow, calm, biome) {
            if (!biome && DW.grassStyle.patches && !R.place) biome = DW.grassStyle.patches[kind];
            var out = [], i, f, mat, tint;
            var warm = new THREE.Color('#dff0ae');
            /* One layer's colour: darker at the roots, and the last of it
               warming towards the light. */
            /* …over a range that narrows as the grass gets paler. Roots at
               0.40 and tips at 1.08 is right for a mid green, where the dark
               underneath is what gives the mat its depth; on a pale one (ice,
               snow, the tour's sea-glass greens) the same spread put the tips
               past white and the roots near grey, and a stack of near-white
               chips over grey reads as frost glittering, not as grass (the
               owner's screenshot, v1.271.1). Measured on the colour as it is
               handed to three.js — see "Light" for why that is the sRGB hex. */
            var bc = new THREE.Color(base);
            var pale = smooth01((0.2126 * bc.r + 0.7152 * bc.g + 0.0722 * bc.b - 0.40) / 0.40);
            var root = 0.40 + 0.30 * pale, tip = 1.08 - 0.10 * pale;
            /* `calm` squeezes that spread about the stack's mean shade (the
               0.43 below), so the far colour stays where it was. The rough's
               blades are long and its sheet coarse, and at the full spread
               the near rough came out as near-black roots and pale tips a
               few pixels apart on a phone: salt-and-pepper rather than grass
               (the owner's screenshot of Dunmore's Waste, v1.298.2, a hole
               that is all rough from shelf to green). */
            if (DW.grassStyle.contrast) calm = DW.grassStyle.contrast[kind];
            if (calm) {
                var mid = root + (tip - root) * 0.43;
                root = mid + (root - mid) * calm;
                tip = mid + (tip - mid) * calm;
            }
            function shade(at) {
                return new THREE.Color(base)
                    .multiplyScalar((root + (tip - root) * at) * (1 - wet * 0.24))
                    .lerp(warm, at * at * 0.16 * (1 - wet) * (1 - pale));
            }
            /* And the colour the whole stack comes to from far enough away
               that the gaps between the blades have closed — which is what
               the shader's LOD leaves standing when it stops cutting out (see
               shaders.js → the turf). It is the one number here that was
               measured rather than chosen: past the LOD the top shell is what
               is left covering the ground, and a frame that converges on its
               own colour comes out a sixth brighter than a supersampled render
               of the same frame, because a stack seen close up is blades *and*
               the shade between them. This is the height whose shade matches
               that render. */
            var mean = shade(0.43);
            for (i = 0; i < layers; i++) {
                f = (i + 0.3) / layers;
                tint = shade(f);
                mat = new THREE.MeshLambertMaterial({
                    map: tex,
                    /* Never quite 0 — a layer that keeps every texel is a
                       sheet of grass-coloured film lying over the pad — and
                       never quite 1, or the top shell is empty on a hole where
                       the turf shader has thinned it. */
                    alphaTest: 0.05 + (layers > 1 ? i / (layers - 1) : 0) * 0.74,
                    color: tint,
                    // Opaque with a cut-out, not blended: alphaTest writes
                    // depth, so six layers sort themselves and cost no more
                    // than six opaque draws.
                    transparent: false,
                    side: THREE.FrontSide,
                    /* Alpha to coverage, which is what the multisampled
                       buffer postfx draws into is for: a blade's edge covers
                       the share of a pixel's samples it actually covers,
                       instead of all or none of them. A hard cut-out on six
                       sheets is what made the turf a field of hard-edged
                       chips that crawled as the camera moved; the turf
                       splice (shaders.js, TURF_A2C) sharpens the alpha to
                       a pixel-wide ramp so the edge is smooth and the blade
                       is not blurred. With no multisampling under it, it is
                       a cut at the same place the alphaTest was. */
                    alphaToCoverage: true
                });
                mat.defines = { TURF_A2C: '' };
                mat.userData.richK = kind === 'rough' ? '1.0' : kind === 'green' ? '0.16' : '0.3';
                if (DW.rich()) mat.defines.TURF_RICH = mat.userData.richK;
                if (kind === 'rough' && DW.grassStyle === GRASS.real) mat.defines.REAL_ROUGH = '';
                if (kind !== 'green' && DW.grassStyle === GRASS.real) mat.defines.REAL_FLOOR = '';
                if (DW.grassStyle === GRASS.real) mat.defines.REAL_SHADE = '';
                if (traced && kind === 'rough') mat.defines.FWY_EDGE = '';
                if (traced && kind === 'fairway') mat.defines.FWY_RIM = '';
                // …and no blade over a Home Turf bunker (syncFairwayEdge).
                if (R.sandFlush) mat.defines.SAND_CUT = '';
                if (DW.grassStyle === GRASS.long && kind !== 'green') mat.defines.LONG_FLOOR = '';
                if (DW.grassStyle === GRASS.long && kind === 'rough') mat.defines.LONG_WOOD = '';
                // Heather or fescue in drifts (themes.js, wild).
                var wildTurf = kind === 'rough' && DW.grassStyle === GRASS.long && R.theme && R.theme.wild;
                if (wildTurf) mat.defines.TURF_WILD = 'vec3(' + wildTurf.turf.map(function (v) { return v.toFixed(3); }).join(', ') + ')';
                /* What that layer has to be multiplied by to arrive at the
                   stack's far colour, which is the only way a per-layer
                   material can converge on a colour that is not its own. */
                mat.userData.shellFar = new THREE.Vector3(
                    mean.r / Math.max(tint.r, 1e-3),
                    mean.g / Math.max(tint.g, 1e-3),
                    mean.b / Math.max(tint.b, 1e-3)
                );
                // Zero is a width, not a missing argument: it is the green,
                // asking for no stripe. Hence the explicit test.
                mat.userData.mowK = mow === 0 ? 0 : Math.PI / (mow || TX.MOW);
                mat.userData.shellH = SHELL_H_U[kind] || { value: 0.1 };
                mat.userData.shellF = layers > 1 ? i / (layers - 1) : 0;
                mat.userData.turfBiome = biome || 0;
                mat.userData.relief = RELIEF[kind] || 1;
                /* The splice asks how much ground a pixel covers, which is a
                   derivative — core in WebGL 2 and an extension in WebGL 1,
                   where a shader that uses `fwidth` without declaring it does
                   not compile. Declaring it costs nothing on a context that
                   already has it. */
                mat.extensions = { derivatives: true };
                mat.onBeforeCompile = turfShader;
                out.push(mat);
            }
            // The roots' colour and the tips', for the fins (finMaterial).
            // (A fin stands upright and catches less of the sun than a shell
            // lying flat, so its roots are taken from higher in the stack.)
            out.root = shade(0.45);
            out.tip = shade(0.95);
            out.mean = mean;
            return out;
        }

        R.surf = {
            traced: traced,
            pads: pads,
            // The cut earth under a pad, shared by every pad on the hole — and
            // by the skirt under a piece of terrain, which is the same stuff.
            side: side,
            shells: {
                // No stripe on a green: the bands in the shader are the
                // fairway's cut, and a green that carries them is a green
                // wearing a fairway's coat (textures.js, SCALE).
                green: shells('green', TX.shellFor('green'), theme.grass[1],
                    SHELL_LAYERS, 0, 0, theme.tallhed ? 1 : theme.meadow ? 1.25 : 0),
                // The same blades, darker, and striped at the width the
                // fairway's own map is banded at so the two patterns agree.
                fairway: shells('fairway', TX.shellFor('fairway', DW.grassStyle === GRASS.long),
                    new THREE.Color(theme.grass[1]).multiplyScalar(0.84).getStyle(),
                    SHELL_LAYERS, TX.MOW_WIDE, 0, theme.tallhed ? 1 : theme.meadow ? 1.25 : 0),
                /* Only the feathered first cut takes any stripe on the rough.
                   It was mown in the same stripes as
                   the fairway until v1.134.1, which on the long game striped
                   every rectangle of property from stake to stake, so the one
                   shape a hole is played on — the fairway's mown edge,
                   wandering through the rough (courses `mow`) — was the one
                   shape you could not see from anywhere. */
                rough: shells('rough', TX.shellFor('rough', DW.grassStyle !== GRASS.mini), theme.rough || '#3c6b34',
                    SHELL_LAYERS, traced ? TX.MOW_WIDE : 0, 0.6, theme.tallhed ? 2 : theme.meadow ? 3 : 0)
            },
            fins: {},
            walls: {
                rail: theme.glow ? glow(paint(theme.rail), theme.rail) : paint(theme.rail),
                blade: paint(0xd8523f),
                gate: paint(0xe0a13a),
                // The split face a ball is played off (Hoodoo Bend → Off the
                // Wall): paler than any bed of the rock, as it is the target.
                slab: paint(0xf3e3c8),
                // A bumper is meant to be aimed at, so it is the one thing on a
                // hole painted a colour nothing else on it wears.
                bumper: paint(0xf0409a),
                /* A mirror (CONFIG.MIRROR) is silvered and shines: the one
                   rail that hands back nearly all of the bounce has to look
                   like nothing else on the hole does: a cyan glass that glows. */
                mirror: new THREE.MeshPhongMaterial({
                    color: theme.mirror || 0xb4bdd9, specular: 0xffffff, shininess: 220,
                    emissive: new THREE.Color(theme.mirror || 0xb4bdd9).multiplyScalar(0.45)
                }),
                beam: paint(0x9a6a3c),
                // A mill's wings are brick, its tower tarred timber, and its
                // sails pale cloth on a timber frame — pale against the dark
                // tower, so a sail reads from the tee (addSails).
                mill: paint(0xa4553b),
                tower: paint(0x4f3d31),
                sails: paint(0x8a5d36),
                cloth: paint(0xf3eee2),
                cap: paint(0x2f2a2c),
                // A lighthouse (courses.lighthouse): white stone, red bands,
                // and a lamp that is lit whatever the sky is doing.
                lighthouse: paint(0xf1ede3),
                stripe: paint(0xc8322c),
                lantern: new THREE.MeshBasicMaterial({ color: 0xfff0b0 }),
                // A tree is not drawn as a box (see addTree); this is only
                // what its trunk is made of, and it is matt because bark is.
                tree: new THREE.MeshLambertMaterial({
                    color: new THREE.Color(0x6b503a).multiplyScalar(1 - wet * 0.25)
                }),
                /* Nor is a rock (see addRock). Matt for the same reason bark
                   is, and tinted per theme off the same key the horizon ridge
                   is cut from, so the stone on a hole and the stone on the
                   skyline behind it are the same rock. */
                rock: new THREE.MeshLambertMaterial({
                    color: new THREE.Color(
                        theme.rock || (theme.ridge && theme.ridge.cap) || 0x8b8578
                    ).multiplyScalar((1 - wet * 0.22) * 0.86)
                })
            },
            // The round trees' own green: a little warmer than either of the two
            // below, which is most of what tells a round tree from a blob.
            leafWarm: new THREE.MeshLambertMaterial({
                color: new THREE.Color(theme.leaf ? theme.leaf[2] : 0x6aa43f).multiplyScalar(1 - wet * 0.22)
            }),
            // A birch's white bark and light leaf (courses.tree `birch`, Home Turf).
            birchBark: new THREE.MeshLambertMaterial({ color: new THREE.Color(0xe6e2d8).multiplyScalar(1 - wet * 0.2) }),
            birchBarkVC: DW.barkify(new THREE.MeshLambertMaterial({ vertexColors: true, color: new THREE.Color(0xffffff).multiplyScalar(1 - wet * 0.18) }), 'birch'),
            // Every other tree's trunk (render-trees.js, stemShape), its shade in the vertices.
            trunkBark: DW.barkify(new THREE.MeshLambertMaterial({ vertexColors: true, color: new THREE.Color(0x4a3c30).multiplyScalar(1 - wet * 0.25) }), 'oak'),
            birchLeaf: new THREE.MeshLambertMaterial({ color: new THREE.Color(0x5a8238).multiplyScalar(1 - wet * 0.22) }),
            // A Scots pine (courses.tree `pine`, Svegs GK): smooth vertex-coloured
            // charcoal-grey lower bark to dusty cinnamon upper bark, tiered needle boughs.
            pineLower: new THREE.MeshLambertMaterial({ color: new THREE.Color(0x4b3f36).multiplyScalar(1 - wet * 0.2) }),
            pineUpper: new THREE.MeshLambertMaterial({ color: new THREE.Color(0x98603c).multiplyScalar(1 - wet * 0.2) }),
            pineBark: DW.barkify(new THREE.MeshLambertMaterial({ vertexColors: true, color: new THREE.Color(0xffffff).multiplyScalar(1 - wet * 0.2) }), 'pine'),
            pineLeaf: new THREE.MeshLambertMaterial({ color: new THREE.Color(0x2c4a2d).multiplyScalar(1 - wet * 0.22) }),
            pineLeaves: [
                new THREE.MeshLambertMaterial({ color: new THREE.Color(0x223d26).multiplyScalar(1 - wet * 0.22) }),
                new THREE.MeshLambertMaterial({ color: new THREE.Color(0x2c4a2d).multiplyScalar(1 - wet * 0.22) }),
                new THREE.MeshLambertMaterial({ color: new THREE.Color(0x375835).multiplyScalar(1 - wet * 0.22) })
            ],
            // A fir's needles, darker and bluer than any broadleaf (addTree).
            fir: new THREE.MeshLambertMaterial({
                color: new THREE.Color(0x2c5638).multiplyScalar(1 - wet * 0.22)
            }),
            /* Two leaf greens, so a treeline is not one colour repeated — or
               a theme's own (`theme.leaf`: the two, then the round trees'
               warm one), which is how the autumn course turns its trees. */
            conifer: theme.woods && theme.woods.conifer !== undefined ? theme.woods.conifer : 0.5,
            leaf: [
                new THREE.MeshLambertMaterial({
                    color: new THREE.Color(theme.leaf ? theme.leaf[0] : 0x3d7a32).multiplyScalar(1 - wet * 0.22)
                }),
                new THREE.MeshLambertMaterial({
                    color: new THREE.Color(theme.leaf ? theme.leaf[1] : 0x59993f).multiplyScalar(1 - wet * 0.22)
                })
            ],
            post: new THREE.MeshLambertMaterial({ color: 0x6b7280 }),
            decor: {
                wood: new THREE.MeshLambertMaterial({
                    color: new THREE.Color(0x5c4228).multiplyScalar(1 - wet * 0.2)
                }),
                woodPale: new THREE.MeshLambertMaterial({
                    color: new THREE.Color(0xb08d57).multiplyScalar(1 - wet * 0.15)
                }),
                rope: new THREE.MeshLambertMaterial({
                    color: new THREE.Color(0x8a7050).multiplyScalar(1 - wet * 0.2)
                }),
                metalDark: new THREE.MeshLambertMaterial({
                    color: new THREE.Color(0x2d3436)
                }),
                buoyRed: new THREE.MeshLambertMaterial({
                    color: new THREE.Color(0xd63031)
                }),
                buoyWhite: new THREE.MeshLambertMaterial({
                    color: new THREE.Color(0xf5f6fa)
                }),
                buoyYellow: new THREE.MeshLambertMaterial({
                    color: new THREE.Color(0xf1c40f)
                }),
                boatHull: new THREE.MeshLambertMaterial({
                    color: new THREE.Color(0x34495e)
                }),
                binBody: new THREE.MeshLambertMaterial({
                    color: new THREE.Color(0x2f3640)
                }),
                model: new THREE.MeshLambertMaterial({
                    vertexColors: true
                })
            }
        };
        if (DW.grassStyle === GRASS.real) {
            /* Greens and tees: one closed layer of close-cut turf each
               (textures.js, cutSheet). A tee has no pattern in it. From
               v1.434.3 it was a mint chequerboard with pale flecks (the owner,
               2026-12-22: "dont like the grass style on the tee"); the checks
               went first and the flecks, loose blade tips on the upper
               layers, with this. */
            var cut = TX.cutSheet(sheetMean(TX.shellFor('green')));
            // Weights that bring the sheet's own mean to 1.
            var cm = sheetMean(cut), cutLuma = 'vec3(' + cm.map(function (v) { return (85 / v).toFixed(5); }).join(', ') + ')';
            R.surf.shells.tee = shells('green', cut, new THREE.Color(theme.grass[1]).multiplyScalar(0.88).getStyle(), 1, 0, 0, 0);
            R.surf.shells.tee[0].defines.TEE_GRASS = '';
            R.surf.shells.green = shells('green', cut, theme.grass[1], 1, 0, 0, theme.tallhed ? 1 : theme.meadow ? 1.25 : 0);
            [R.surf.shells.tee[0], R.surf.shells.green[0]].forEach(function (m) {
                m.defines.CLOSE_CUT = '';
                m.defines.CUT_LUMA = cutLuma;
                // The mat lies 16 mm over its bed: from up high the two shared a
                // depth, and the pale bed came through in specks.
                m.polygonOffset = true;
                m.polygonOffsetFactor = -2;
                m.polygonOffsetUnits = -8;
            });
        }
        ['green', 'fairway', 'rough'].forEach(function (k) {
            R.surf.fins[k] = finMaterial(R.surf.shells[k], k);
        });
        // Match the two stacks at their mean shades. Tinting by the ratio
        // of individual layers makes Low's second layer and High's sixth
        // disagree once shellFar has resolved each to its own distant colour.
        if (traced) {
            var fw = R.surf.shells.fairway, rg = R.surf.shells.rough;
            var a = rg.mean, b = fw.mean;
            // …and at the mean shade of the two blade sheets: the rough's is
            // painted darker, which left a hard line along every fairway.
            var sa = sheetMean(TX.shellFor('rough', DW.grassStyle !== GRASS.mini)), sb = sheetMean(TX.shellFor('fairway'));
            var ratio = new THREE.Vector3(b.r / a.r * sb[0] / sa[0], b.g / a.g * sb[1] / sa[1], b.b / a.b * sb[2] / sa[2]).clampScalar(0.4, 2.5);
            var inverse = new THREE.Vector3(1, 1, 1).divide(ratio);
            rg.forEach(function (m) { m.userData.fwyTint = ratio; });
            fw.forEach(function (m) { m.userData.fwyTint = inverse; });
        }
    }

    /* A box, as two things to draw rather than six.

       three.js makes a box as six faces, each a group of its own so each can
       wear a material, and draws a group at a time: a flat pad was six draw
       calls for the picture and six more for the sun's shadow map, five of
       each in the same earth-coloured paint. The Marble Run's seven floors
       were 84 of its frame's calls. Here the faces are put in the order top,
       then the other five, as two groups — the shape an extruded slab
       already has (caps, then walls) — so a box wears the slab's pair of
       materials and is drawn in two calls a pass. */
    function capAndSides(geo) {
        var ix = geo.index.array, out = new ix.constructor(ix.length), k;
        for (k = 0; k < 6; k++) out[k] = ix[12 + k];            // +y: the top
        for (k = 0; k < 12; k++) out[6 + k] = ix[k];            // +x, -x
        for (k = 0; k < 18; k++) out[18 + k] = ix[18 + k];      // -y, +z, -z
        geo.setIndex(new THREE.BufferAttribute(out, 1));
        geo.clearGroups();
        geo.addGroup(0, 6, 0);
        geo.addGroup(6, 30, 1);
        return geo;
    }

    function padMaterial(kind, shape) {
        var set = R.surf.pads[kind] || R.surf.pads.green;
        return set[shape] || set.box;
    }

    /* The tiling, baked in — and anchored to the world rather than to the pad.

       Every one of these surfaces is a flat top seen from above, so the honest
       UV for it is simply where it is: divide the world x and z by the tile
       size and the texture lies over the course like a sheet, continuous
       across every seam. Written from the *positions* rather than scaled from
       whatever UVs the geometry arrived with, which also means a box, an
       extruded slab and a plane all come out of here agreeing with each other
       — they did not, before, and the mow bands restarting at every pad edge
       was the visible half of that.

       The geometry is in pad-local coordinates at this point, so the pad's own
       centre is what turns it into a world one. A box's vertical faces get
       nonsense UVs out of this and do not care: they wear the earth-coloured
       side material, which has no map on it at all. */
    function worldUv(geo, scale, cx, cz) {
        var uv = geo.attributes.uv, pos = geo.attributes.position, i;
        if (!uv) return;
        for (i = 0; i < uv.count; i++) {
            uv.setXY(i, (cx + pos.getX(i)) / scale, (cz + pos.getZ(i)) / scale);
        }
        uv.needsUpdate = true;
    }

    /* The lit materials in this game hand three.js an sRGB hex as if it were a
       linear albedo and have always looked the way they look because of it —
       that is the palette, and changing it now would be a different game. The
       two *unlit* shaders, the sky and the water, have no lighting to bring
       them back down, so a raw hex out of one of those comes out a stop and a
       half too pale. They get the conversion the palette never had. */
    function lin(hex) {
        var c = new THREE.Color(hex);
        return c.convertSRGBToLinear ? c.convertSRGBToLinear() : c;
    }

    /* The sky, the fog and the horizon are one colour scheme and the weather
       has to be allowed to move all three together. A golden hour that warms
       the light but leaves a noon-blue sky behind it reads as a filter over a
       photograph rather than as an evening. */
    function skyTint(hex, weather, linear) {
        var c = linear ? lin(hex) : new THREE.Color(hex);
        if (weather && weather.tintSky) {
            c.lerp(linear ? lin(weather.tintSky) : new THREE.Color(weather.tintSky),
                (weather.tintAmt === undefined ? 0.4 : weather.tintAmt) * tintScale());
        }
        return c;
    }

    /* The air at the horizon: the theme's fog, which every far thing and the
       foot of the sky fade into. It is handed over unconverted (skyDome says
       why), and by day that is so much paler than it was picked that hills
       two hundred metres off drew as white paper. So by day it goes part of
       the way to its real colour. One function, because the sky, the fog, the
       ridges and the water have to agree or the horizon shows a seam. */
    DW.airTint = airTint;
    DW.deepSky = deepSky;
    function airTint(theme, weather) {
        var c = skyTint(theme.fog, weather, false), d = DW.sunBalance(theme, weather).day;
        return d ? c.lerp(skyTint(theme.fog, weather, true), 0.55 * d) : c;
    }
    // A clear sky is a deeper blue, not a darker one: each colour is pulled away from white.
    function deepSky(c, theme, weather, k) {
        var d = DW.sunBalance(theme, weather).day * k, m = Math.max(c.r, c.g, c.b, 1e-4), p = 1 + d;
        return c.setRGB(m * Math.pow(c.r / m, p), m * Math.pow(c.g / m, p), m * Math.pow(c.b / m, p)).multiplyScalar(1 - 0.12 * d);
    }

    /* How far the weather may move a theme's sky, 1 all the way, named per
       weather (`theme.tintScale`). The grid world takes rain and a golden
       hour, but its sky's whole job is to be dark behind the glow, and
       rain's grey pulled it to a pale lavender that switched the neon off —
       so under rain it keeps most of its own colour, while a golden hour is
       left to turn it the peach of a vaporwave sunset, which is the point. */
    function tintScale() {
        var t = R.theme && R.theme.tintScale, k = t && R.weather ? t[R.weather.id] : undefined;
        return k === undefined ? 1 : k;
    }

    /* ── the grass ──────────────────────────────────────────────────────

       How many shells a green gets, and how tall the mat is. Six is where the
       stack stops reading as stripes from a low camera; a phone gets four,
       because the shells are the one thing here that costs a draw call per
       pad per layer and a phone is where that shows first.

       A fairway gets the same six half again as tall, and the rough the same
       six at twice the height with a wilder lean — which, with the darker
       materials above, is the whole of what tells the three grasses apart
       from a low camera. */
    var SHELL_LAYERS = DW.SHELL_LAYERS = (window.matchMedia && window.matchMedia('(pointer: coarse)').matches) ? 4 : 6;
    var SHELL_HEIGHT = DW.SHELL_HEIGHT = { green: 0.115, fairway: 0.165, rough: 0.26 };
    /* …and on a long hole. Those heights were set against the mini golf
       ball (0.32 across), and the long game's is under half that
       (CONFIG.LONG_BALL): a fairway two of its balls deep swallowed the ball
       and the club head laid behind it, and read as no shorter than the
       rough (the owner, v1.272.0: "can't see the club on fairway … fairway
       is quite short while rough is more high grass"). So a long hole cuts
       its own: the green and the fairway to well under the ball, so it sits
       on them as it does on a real one, and the rough left standing well
       over it, so missing the fairway still looks like a mistake — the nest
       (nestBall) is what keeps a ball in it in sight. setGrass picks one or
       the other as each hole is built; everything that asks how tall the
       grass is reads SHELL_HEIGHT afterwards. */
    var GRASS = {
        mini: { height: { green: 0.115, fairway: 0.165, rough: 0.26 },
                sway: { green: 0.045, fairway: 0.065, rough: 0.10 } },
        // The closer Home Turf camera resolves individual blades. Keep
        // the mower bands in world space and shrink only the blade sheet.
        real: { height: { green: 0.003, fairway: 0.008, rough: 0.042 },
                sway: { green: 0.001, fairway: 0.0028, rough: 0.013 },
                tile: { green: 0.19, fairway: 0.19, rough: 0.31, sand: 0.45 },
                // The rough calmer still: at 0.52 its pale tips over dark
                // roots read as white flecks all over Sveg's rough (the
                // owner, 2026-12-16: "Weird marks in the grass").
                contrast: { green: 0.46, fairway: 0.52, rough: 0.3 } },
        // The blade sheet was drawn against the mini golf ball. At that
        // size the grass under a long hole's low camera broke into flakes as
        // wide as the ball, so it shrinks with the ball (CONFIG.LONG_BALL).
        // The green under a ninth of the ball: at 0.022, on a disc lifted
        // 0.012, a third of the ball was under it (the owner on Long Ling:
        // "Green swallowed the ball").
        long: { height: { green: 0.01, fairway: 0.04, rough: 0.11 },
                sway: { green: 0.004, fairway: 0.016, rough: 0.08 },
                tile: { green: 0.45, fairway: 0.34, rough: 0.36 },
                contrast: { green: 0.6, fairway: 0.56, rough: 0.4 },
                // How strongly the ground varies in broad patches, lush to
                // dry (shaders.js, turfBiome under a half). Not in a tour
                // world, which has colours of its own.
                patches: { fairway: 0.16, rough: 0.2 } }
    };
    /* How far the tips lean, per unit of wind. Each is about 40% of that kind's
       height, so a full gale bends the mat over by half its own height and no
       further — past that the top of the stack visibly slides off the bottom
       of it, which is the one way this technique gives itself away. */
    var SHELL_SWAY = { green: 0.045, fairway: 0.065, rough: 0.10 };
    // The heights the turf's track presses against (shaders.js), one shared
    // uniform per kind so a change of scale reaches every layer at once.
    var SHELL_H_U = { green: { value: 0.115 }, fairway: { value: 0.165 }, rough: { value: 0.26 } };
    DW.grassStyle = GRASS.mini;
    function setGrass(hole) {
        var g = GRASS[G3.sizes(hole).kind], k;
        DW.grassStyle = g;
        for (k in g.height) {
            SHELL_HEIGHT[k] = g.height[k];
            SHELL_SWAY[k] = g.sway[k];
            SHELL_H_U[k].value = g.height[k];
            if (FIN_SWAY_U[k]) FIN_SWAY_U[k].value = g.sway[k] * 0.45;
        }
    }

    var FLAG_W = DW.FLAG_W = 0.76;

    /* Pads are drawn as boxes whose underside reaches the surrounding ground,
       so a raised green reads as a plateau with a cliff instead of a slab
       hovering in the air. Boards are the exception: a jetty is supposed to
       look like a plank over the water, not a causeway through it. */
    /* The pad that holds the cup is built as an extruded shape with a circular
       hole in it rather than as a box, so the hole in the picture is the hole
       the ball falls through. Everything else stays a box: this costs a
       triangulation, and only one pad per hole needs it. */
    /* A rectangular pad's outline as a Shape, built around the pad's centre
       in the plane three.js extrudes — shape-y runs along world -z once the
       rotation after it lays it flat. With `pad.round` its exposed corners
       are quarter-circles (courses.roundCorners), at a chord fine enough
       that the rail standing on the curve hides the facets. A pad with no
       rounding comes out as the four corners it always was. */
    function slabShape(pad) {
        if (pad.lane) return laneShape(pad);
        if (pad.mask) return maskShape(pad);
        var shape = new THREE.Shape();
        var hw = pad.w / 2, hd = pad.d / 2, c = pad.round || {}, ch = pad.cham || {};
        // Counter-clockwise in shape space, each corner as [x, y, its world
        // name, the angle its arc starts at, and whether it is cut straight].
        var corners = [[-hw, -hd, c.nw, Math.PI, ch.nw], [hw, -hd, c.ne, Math.PI * 1.5, ch.ne],
                       [hw, hd, c.se, 0, ch.se], [-hw, hd, c.sw, Math.PI / 2, ch.sw]];
        var i, k, r, ox, oy, a, n, first = true;
        for (i = 0; i < corners.length; i++) {
            r = corners[i][2];
            if (!r) {
                if (first) shape.moveTo(corners[i][0], corners[i][1]);
                else shape.lineTo(corners[i][0], corners[i][1]);
                first = false;
                continue;
            }
            ox = corners[i][0] - Math.sign(corners[i][0]) * r;
            oy = corners[i][1] - Math.sign(corners[i][1]) * r;
            // A chamfer (pad.cham) is the chord between the arc's two ends.
            n = corners[i][4] ? 1 : Math.max(6, Math.ceil(r / 0.12));
            for (k = 0; k <= n; k++) {
                a = corners[i][3] + (Math.PI / 2) * k / n;
                if (first) shape.moveTo(ox + Math.cos(a) * r, oy + Math.sin(a) * r);
                else shape.lineTo(ox + Math.cos(a) * r, oy + Math.sin(a) * r);
                first = false;
            }
        }
        shape.closePath();
        return shape;
    }

    /* A road's outline (courses.road) in the same shape space: its box is
       only its bounds, so the slab, its grass and the hole punched for a cup
       all come off the curve physics.laneOutline walks — the one the ball
       rolls off. A chord of a tenth keeps a two-metre road round to the eye
       at any distance the camera gets to. */
    function laneShape(pad) {
        var cx = pad.x + pad.w / 2, cz = pad.z + pad.d / 2;
        var pts = P.laneOutline(pad.lane, 0.1), shape = new THREE.Shape(), i;
        for (i = 0; i < pts.length; i++) {
            if (i) shape.lineTo(pts[i][0] - cx, -(pts[i][1] - cz));
            else shape.moveTo(pts[i][0] - cx, -(pts[i][1] - cz));
        }
        shape.closePath();
        return shape;
    }

    /* A drawn shape's outline (courses.form): its outer ring, and every
       other ring as a hole in it — the rings the shape's own marching squares
       walked, which are the edge physics.maskHas puts the ball off. */
    function maskShape(pad) {
        var cx = pad.x + pad.w / 2, cz = pad.z + pad.d / 2, shape = null;
        pad.rings.forEach(function (ring, k) {
            var path = k ? new THREE.Path() : (shape = new THREE.Shape()), i;
            for (i = 0; i < ring.length; i++) {
                if (i) path.lineTo(ring[i][0] - cx, -(ring[i][1] - cz));
                else path.moveTo(ring[i][0] - cx, -(ring[i][1] - cz));
            }
            path.closePath();
            if (k) shape.holes.push(path);
        });
        return shape;
    }

    function punchedSlab(pad, thick, cup) {
        var shape = slabShape(pad);
        var hw = pad.w / 2, hd = pad.d / 2;

        if (cup) {
            var hole = new THREE.Path();
            var cx = pad.x + hw, cz = pad.z + hd;
            hole.absarc(cup.x - cx, -(cup.z - cz), R.cupR, 0, Math.PI * 2, true);
            shape.holes.push(hole);
        }

        var geo = new THREE.ExtrudeGeometry(shape, {
            depth: thick, bevelEnabled: false, curveSegments: 28
        });
        geo.rotateX(-Math.PI / 2);       // lay it flat: extrusion now runs +y
        geo.translate(0, -thick, 0);     // top face at y = 0, like the box
        /* On a gravity hole a deck is seen from behind — a ceiling from the
           roof, a wall from outside — so its underside is cut earth, not a
           second lawn with a second cup in it. ExtrudeGeometry writes the
           lids as one group, the bottom (z = 0, now y = −thick) first and the
           top after it, the same count each; split them and send the bottom
           to the side material. */
        if (R.fold.on && geo.groups.length === 2 && geo.groups[0].materialIndex === 0) {
            var lid = geo.groups[0], half = lid.count / 2, walls = geo.groups[1];
            geo.clearGroups();
            geo.addGroup(lid.start, half, 1);
            geo.addGroup(lid.start + half, half, 0);
            geo.addGroup(walls.start, walls.count, 1);
        }
        return geo;
    }

    // The triangles of a bed with any grass standing on them; with `wet`,
    // the ones under water as well.
    var WET_ROOT = 0.008;
    function grownCells(index, growth, wet) {
        var out = [], i, a, b, c;
        function on(v) { return growth[v] > 0 || (wet && growth[v] < 0); }
        for (i = 0; i < index.count; i += 3) {
            a = index.getX(i); b = index.getX(i + 1); c = index.getX(i + 2);
            if (on(a) || on(b) || on(c)) out.push(a, b, c);
        }
        return out;
    }

    /* A triangle between two cuts, a bunker on one side and a green on the
       other, can have every corner inside one of them, and so nothing growing
       on the open turf in its middle: a bare chip beside the sand (Båstad 8).
       It gets a short coat of its own instead. */
    var UNDERCOAT = 0.15, STUBBLE = 0.05, BALD_COAT = 0.35, BALD_STEPS = 4, THIN_OUT = 1.6;
    function undercoat(index, pos, growth, cuts, cx, cz) {
        var bald = [], i, a, b, c, n = BALD_STEPS;
        function open(x, z) {
            for (var k = 0; k < cuts.length; k++) {
                var d = cuts[k];
                if (x >= d.x && x <= d.x + d.w && z >= d.z && z <= d.z + d.d && P.padContains(d, x, z)) return false;
            }
            return true;
        }
        for (i = 0; i < index.length; i += 3) {
            a = index[i]; b = index[i + 1]; c = index[i + 2];
            if (growth[a] || growth[b] || growth[c]) continue;
            for (var u = 0, found = false; u <= n && !found; u++) {
                for (var v = 0; v <= n - u && !found; v++) {
                    var w = n - u - v;
                    found = open(cx + (pos[a * 3] * u + pos[b * 3] * v + pos[c * 3] * w) / n,
                        cz + (pos[a * 3 + 2] * u + pos[b * 3 + 2] * v + pos[c * 3 + 2] * w) / n);
                }
            }
            if (found) bald.push(a, b, c);
        }
        for (i = 0; i < bald.length; i++) growth[bald[i]] = BALD_COAT;
    }

    /* The same lawn with fewer triangles, for far off. A traced course is a
       grid of half-unit cells, most of them on ground that hardly bends inside
       four units. So wherever a square of 8, 4 or 2 cells a side is whole,
       fully grown and flat to within FAR_FLAT, it is drawn as one. A square
       keeps every point on its rim that a neighbour still uses, and every one on
       an open edge, so no gap can open. Anything else (rims of discs,
       waterlines, stitched edges) passes through as it is. */
    var FAR_FLAT = 0.015, FAR_BEND = 0.1;
    function farCells(shape, tris, growth) {
        var size = shape.userData && shape.userData.grid;
        if (!size) return null;
        var nx = size[0], nz = size[1], top = nx * nz, i, j, k, s, a, b, c;
        var p = shape.attributes.position.array, nr = shape.attributes.normal.array;
        var cell = new Uint8Array(top), out = [], squares = [], used = new Uint8Array(shape.attributes.position.count);
        function half(n) {
            a = tris[n]; b = tris[n + 1]; c = tris[n + 2];
            if (a >= top || c !== (b === a + 1 ? a + nz + 1 : a + nz) || (b !== a + 1 && b !== a + nz + 1) || a % nz === nz - 1) return 0;
            return b === a + 1 ? 1 : 2;
        }
        for (k = 0; k < tris.length; k += 3) { s = half(k); if (s) cell[a] |= s; }
        function flat(i0, j0, n) {
            var A = i0 * nz + j0, B = A + n, D = A + n * nz, C = D + n, x, z, v, u, w, m, e;
            for (x = 0; x < n; x++) for (z = 0; z < n; z++) if (cell[A + x * nz + z] !== 3) return false;
            for (x = 0; x <= n; x++) for (z = 0; z <= n; z++) {
                v = A + x * nz + z;
                if (growth && growth[v] < 1) return false;
                u = (p[v * 3] - p[A * 3]) / (p[D * 3] - p[A * 3]);
                w = (p[v * 3 + 2] - p[A * 3 + 2]) / (p[B * 3 + 2] - p[A * 3 + 2]);
                for (m = 0; m < 4; m++) {
                    var q = m ? nr : p, o = m ? m - 1 : 1;
                    e = (1 - u) * ((1 - w) * q[A * 3 + o] + w * q[B * 3 + o]) + u * ((1 - w) * q[D * 3 + o] + w * q[C * 3 + o]) - q[v * 3 + o];
                    if (!(Math.abs(e) < (m ? FAR_BEND : FAR_FLAT))) return false;
                }
            }
            return true;
        }
        for (s = 8; s > 1; s /= 2) {
            for (i = 0; i + s < nx; i += s) for (j = 0; j + s < nz; j += s) {
                if (!flat(i, j, s)) continue;
                a = i * nz + j;
                for (b = 0; b < s; b++) for (c = 0; c < s; c++) cell[a + b * nz + c] = 4;
                squares.push(a, s);
                used[a] = used[a + s] = used[a + s * nz] = used[a + s * nz + s] = 1;
            }
        }
        if (!squares.length) return null;
        // On an open edge the neighbour is another pad, with points of its own.
        for (i = 0; i < nx; i++) for (j = 0; j < nz; j++) {
            a = i * nz + j;
            if (!i || !j || i === nx - 1 || j === nz - 1 || !cell[a] || !cell[a - 1] || !cell[a - nz] || !cell[a - nz - 1]) used[a] = 1;
        }
        for (k = 0; k < tris.length; k += 3) {
            if (half(k) && cell[a] === 4) continue;
            a = tris[k]; b = tris[k + 1]; c = tris[k + 2];
            out.push(a, b, c);
            used[a] = used[b] = used[c] = 1;
        }
        for (k = 0; k < squares.length; k += 2) {
            var rim = [], from = squares[k], n = squares[k + 1], to;
            // Round it the way the cells are wound: up the column, along, back.
            for (i = 0; i < n; i++) if (used[to = from + i]) rim.push(to);
            for (i = 0; i < n; i++) if (used[to = from + n + i * nz]) rim.push(to);
            for (i = 0; i < n; i++) if (used[to = from + n * nz + n - i]) rim.push(to);
            for (i = 0; i < n; i++) if (used[to = from + (n - i) * nz]) rim.push(to);
            if (rim.length === 4) { out.push(rim[0], rim[1], rim[2], rim[0], rim[2], rim[3]); continue; }
            to = from + n / 2 * nz + n / 2;
            for (i = 0; i < rim.length; i++) out.push(rim[i], rim[(i + 1) % rim.length], to);
        }
        return out;
    }

    /* The mat over one pad. Each shell is the pad's own outline lifted a
       little further off it, wearing the blade sheet from textures.js — so a
       green ends up with six flat planes stacked inside twelve centimetres,
       and looks like turf you could putt on.

       The cup's pad is punched here exactly as the pad itself is: a solid
       shell over the hole would grow grass across the one part of the course
       that has to stay a hole.

       Every shell is registered with R.shells, because the wind moves them
       (see `swayShells`) and a mat that does not move is a carpet. */
    function addShells(group, pad, cup, holed, cx, cy, cz, shape, bare, estateCover) {
        // Tee inlays still play as fairway. Batch their shorter cut separately.
        var cutKind = pad.teeGrass ? 'green' : pad.kind;
        var shellKind = pad.teeGrass ? 'tee' : pad.kind;
        var set = R.surf.shells[shellKind];
        if (!set) return;
        var sx = pad.sx || 0, sz = pad.sz || 0;
        // Keep the close-cut apron below the rubber edge of the tee mat.
        var height = pad.mat ? 0.006 : SHELL_HEIGHT[cutKind];
        // Reuse the actual bed vertices for every shell. Cut blades at
        // the waterline so a visibly dry lie cannot drown a ball.
        var growth = null, grown = null, rooted = null, far = null;
        var cuts = estateCover || pad.cuts;
        var shellCached = shape && shape.userData && shape.userData._cached ? shape.userData._shellCache : null;
        if (shellCached) {
            growth = shellCached.growth;
            grown = shellCached.grown;
            rooted = shellCached.rooted;
            far = shellCached.far;
        } else {
            if (shape && (pad.banks || cuts)) {
                var bed = shape.attributes.position, ba = bed.array, bCount = bed.count;
                var cutLen = cuts ? cuts.length : 0, bankLen = pad.banks ? pad.banks.length : 0;
                growth = new Float32Array(bCount).fill(1);
                for (var v = 0; v < bCount; v++) {
                    var x = cx + ba[v * 3], z = cz + ba[v * 3 + 2];
                    for (var cut = 0; cut < cutLen; cut++) {
                        var cc = cuts[cut];
                        if (x < cc.x || x > cc.x + cc.w || z < cc.z || z > cc.z + cc.d) continue;
                        if (P.padContains(cc, x, z)) {
                            // Keep a short undercoat between overlapping mowing
                            // discs. Bare triangles show through as the turf sways.
                            // At nothing at all, the blades lie level with the
                            // ground, which is drawn after them and wins: pale
                            // slivers along the sand (Vreta 7).
                            growth[v] = !estateCover ? 0 : cc.kind === 'fairway' ? UNDERCOAT : STUBBLE;
                            break;
                        }
                    }
                }
                if (cutLen && shape.index) undercoat(shape.index.array, ba, growth, cuts, cx, cz);
                for (v = 0; bankLen && v < bCount; v++) {
                    x = cx + ba[v * 3]; z = cz + ba[v * 3 + 2];
                    for (var k = 0; k < bankLen; k++) {
                        var w = pad.banks[k];
                        if (x < w.x || x > w.x + w.w || z < w.z || z > w.z + w.d) continue;
                        /* Under the water the blades run on down through the bed,
                           not flat on it: at zero every layer shares the bed's own
                           height, and the pond floor flickers as the wind sways
                           them. The root layer alone stays, a little clear of the
                           bed (WET_ROOT), as the pond's dark floor. */
                        growth[v] = Math.min(growth[v], Math.max(-1, (cy + ba[v * 3 + 1] - w.y) / 0.075));
                    }
                }
            }
            /* The rough thins out and gets lower towards the country past the
               stakes (splitCountry). At its full height it ended in a lip a hand
               high there, and the lawn looked laid on top of the land. */
            if (shape && R.country && R.country.horizon && cutKind === 'rough' && !pad.inlay && !pad.r && !pad.lane) {
                bed = shape.attributes.position; ba = bed.array; bCount = bed.count;
                growth = growth || new Float32Array(bCount).fill(1);
                var fences = P.fenceRects(R.country);
                for (v = 0; v < bCount; v++) {
                    if (growth[v] <= 0) continue;
                    x = cx + ba[v * 3]; z = cz + ba[v * 3 + 2];
                    var past = DW.fenceDist(fences, x, z);
                    if (past < 0.01) continue;
                    growth[v] *= Math.max(STUBBLE, Math.min(1, (DW.countryLine(x, z) - past) / THIN_OUT));
                }
            }
            // Ground wholly under water (or under another pad's cut) grows nothing.
            grown = growth && shape.index ? grownCells(shape.index, growth, false) : null;
            rooted = grown ? grownCells(shape.index, growth, true) : null;
            if (shape && shape.index && R.shellBatch) far = farCells(shape, grown || shape.index.array, growth);
            if (shape && shape.userData && shape.userData._cached) {
                shape.userData._shellCache = { growth: growth, grown: grown, rooted: rooted, far: far };
            }
        }
        // For flushPadBatch: which of this ground a far lawn covers.
        if (shape) shape.userData.growth = growth || true;
        // One layer is a mat: no lean, and never put away with distance (updateLOD).
        var mat1 = set.length === 1;
        var tile = mat1 ? TX.CUT_SCALE * (pad.teeGrass ? 1.6 : 1) : TX.SHELL_SCALE[cutKind] * (DW.grassStyle.tile ? DW.grassStyle.tile[cutKind] : 1);
        var sway = mat1 ? 0 : SHELL_SWAY[cutKind];
        // A phase per pad, off its own corner, so the ripple crosses the hole
        // rather than every green waving in unison.
        var phase = (pad.x * 0.7 + pad.z * 1.3) % 6.283;
        var i;

        for (i = 0; i < set.length; i++) {
            var f = (i + 0.3) / set.length;
            var geo, cells = i ? grown : rooted;
            if (cells && !cells.length) continue;
            if (shape) {
                // The ground's own surface, lifted — see the note on
                // TERRAIN_RES for why this is a clone and not a second sample.
                geo = shape.clone();
                if (cells) geo.setIndex(cells);
                var tp = geo.attributes.position, tpa = tp.array, tCount = tp.count, t, gr, hf = height * f;
                if (growth) {
                    for (t = 0; t < tCount; t++) {
                        gr = growth[t];
                        tpa[t * 3 + 1] += (gr < 0 && !i ? -gr * WET_ROOT : hf * gr);
                    }
                } else {
                    for (t = 0; t < tCount; t++) tpa[t * 3 + 1] += hf;
                }
                tp.needsUpdate = true;
            } else if (holed) {
                geo = shellShape(pad, cup, bare);
            } else if (pad.r || pad.round || pad.lane || pad.mask || (bare && bare.length)) {
                geo = shellShape(pad, null, bare);
            } else {
                geo = new THREE.PlaneGeometry(pad.w, pad.d, 1, 1);
                geo.rotateX(-Math.PI / 2);
            }
            // The same world anchoring the pad under it got, at the finer
            // scale the blades tile at — which is what carries the mow bands
            // unbroken from one pad to the next.
            worldUv(geo, tile, cx, cz);
            /* Tilt, and only on the flat outlines above.

               A `shape` is the ground's own surface, sampled from
               `padHeight`, which has *already* applied the pad's cross-fall.
               Shearing that a second time tips the mat twice as far as the
               ground under it, which on a row written with `sz` buries half
               of its grass under its own soil and floats the other half: a
               pale, hard-edged band of bare pad across a hole, ending exactly
               at the row seam. It read as two different surfaces because it
               was one surface with its grass taken off. Every long-game hole
               is written in tilted rows, so every one of them had a stripe of
               it somewhere. */
            if (!shape && (sx || sz)) {
                var m = new THREE.Matrix4();
                m.set(1, 0, 0, 0,
                      sx, 1, sz, 0,
                      0, 0, 1, 0,
                      0, 0, 0, 1);
                geo.applyMatrix4(m);
                geo.computeVertexNormals();
            }
            var meshY = cy + (shape || pad.bumps || pad.field ? 0 : height * f) + DW.discLift(pad);
            if (R.shellBatch && !holed && (pad.field || pad.bumps) && !pad.hover && !pad.ghost) {
                // Any layer over the roots is the one drawn all the way out on
                // some rung (updateLOD), so those come in the larger pieces.
                var sbCell = i ? 32 : 16;
                var sbKey = shellKind + '|' + i + '|' + Math.floor(cx / sbCell) + ',' + Math.floor(cz / sbCell);
                var sbLot = R.shellBatch[sbKey] || (R.shellBatch[sbKey] = {
                    mat: set[i], layer: i, k: sway * f * f * f, f: f, parts: []
                });
                sbLot.parts.push({ geo: geo, far: i ? far : null, x: cx, y: meshY, z: cz, r: Math.hypot(pad.w, pad.d) * 0.5 });
                continue;
            }
            var mesh = new THREE.Mesh(geo, set[i]);
            mesh.position.set(cx, meshY, cz);
            // Lit by the sun and darkened by anything standing on the pad, but
            // casting nothing itself: a cut-out shadow needs a depth material
            // of its own, and six of those per pad would cost more than the
            // shadow is worth on grass this short.
            mesh.receiveShadow = true;
            mesh.renderOrder = 1;
            mesh.visible = i < DW.shellCountFor();
            group.add(mesh);
            R.shells.push({
                mesh: mesh, x: cx, z: cz, r: Math.hypot(pad.w, pad.d) * 0.5, layer: i,
                // The lean is cubed in the layer: the roots barely move and
                // the tips do all of it, which is how a blade actually bends.
                k: sway * f * f * f,
                phase: phase + f * 1.4
            });
        }
    }

    /* The punched outline again, flat this time. `punchedSlab` extrudes; a mat
       has no thickness, so it is the same shape run through ShapeGeometry —
       whose UVs come out in the shape's own coordinates, which is to say world
       units, which is what the caller scales by. */
    /* A round pad's outline as a Shape, in the coordinates the two extruders
       below build in: x is world x and y is *minus* world z, which is what the
       rotateX(-90°) after them undoes. So the shape's own angle runs backwards
       against the world's, and the radius has to be asked for at -b.

       A disc with no wave on it comes out as the circle absarc used to draw.
       One with a wave comes out as a polygon fine enough that the chord never
       cuts more than a few millimetres inside the curve — which matters,
       because the grass mat around this pad is conformed to the *curve*
       (cutUnder) and a coarse outline here would show as a hairline of ground
       between the two. */
    function discShape(pad) {
        var shape = new THREE.Shape();
        // A polygon (physics.padRadius, `sides`): its corners, exactly.
        if (pad.sides) {
            var ns = pad.sides, k, a;
            for (k = 0; k < ns; k++) {
                a = (pad.turn || 0) - k / ns * Math.PI * 2;
                if (k) shape.lineTo(Math.cos(a) * pad.r, -Math.sin(a) * pad.r);
                else shape.moveTo(Math.cos(a) * pad.r, -Math.sin(a) * pad.r);
            }
            shape.closePath();
            return shape;
        }
        if (!pad.wave) {
            shape.absarc(0, 0, pad.r, 0, Math.PI * 2, false);
            return shape;
        }
        var n = Math.max(64, Math.ceil(2 * Math.PI * pad.r / 0.18)), i, b, rr;
        for (i = 0; i < n; i++) {
            b = i / n * Math.PI * 2;
            rr = P.padRadius(pad, -b);
            if (i) shape.lineTo(Math.cos(b) * rr, Math.sin(b) * rr);
            else shape.moveTo(Math.cos(b) * rr, Math.sin(b) * rr);
        }
        shape.closePath();
        return shape;
    }

    function shellShape(pad, cup, bare) {
        var hw = pad.w / 2, hd = pad.d / 2;
        var cx = pad.x + hw, cz = pad.z + hd;
        // The disc's own outline, or the slab's — rounded corners and all.
        var shape = pad.r ? discShape(pad) : slabShape(pad);
        // A cup inside something already cut out needs no hole of its own,
        // and a hole inside a hole is one a ShapeGeometry cannot triangulate.
        if (cup && (bare || []).some(function (q) { return P.padContains(q, cup.x, cup.z); })) cup = null;
        if (cup) {
            var hole = new THREE.Path();
            // A shade wider than the cup, so no blade hangs over the rim.
            hole.absarc(cup.x - cx, -(cup.z - cz), R.cupR * 1.08, 0, Math.PI * 2, true);
            shape.holes.push(hole);
        }
        // And whatever is laid into it that grows nothing (bareInlays): the
        // inlay's own outline, moved from its middle to where it sits in this
        // pad's shape space (y is minus world z, as everywhere here).
        var i, q, ox, oy, pts;
        for (i = 0; i < (bare || []).length; i++) {
            q = bare[i];
            ox = q.x + q.w / 2 - cx;
            oy = -(q.z + q.d / 2 - cz);
            pts = discShape(q).getPoints(40).map(function (p) {
                return new THREE.Vector2(p.x + ox, p.y + oy);
            });
            shape.holes.push(new THREE.Path(pts));
        }
        var geo = new THREE.ShapeGeometry(shape, 36);
        geo.rotateX(-Math.PI / 2);
        return geo;
    }

    /* The inlays a flat pad's grass has to stop at.

       `addTerrain` has always cut its mat round anything laid into it
       (cutUnder: "the grass may not keep a single blade inside one"). A flat
       pad never did — its mat is one sheet over the whole outline — and a
       launch pad is an inlay in a flat green on every course that has one. So
       the wooden disc and the mark painted on it were three centimetres up
       under a lawn eleven and a half tall, and all that showed through the
       blades from the tee was the rim: a thin ring on the grass where a sprung
       face should have been. Deadlift, on a grey moon under a white sun, is
       where it was finally called out, and it was the same on every hole.

       Only an inlay that grows nothing of its own, wholly inside the pad and
       flush with it — or a shorter lawn laid into scrub (below). Grass laid
       into grass of its own height is a lawn on a lawn and, nested, would
       want holes that overlap, which a ShapeGeometry cannot triangulate; and
       anything touching the cup or another hole is left as it was for the same
       reason. */
    function bareInlays(pads, pad, cup) {
        var out = [], i, j, k, q, qx, qz, a, inside, clear, grows;
        if (!SHELL_HEIGHT[pad.kind] || pad.bumps || pad.field) return out;
        /* Biggest first, so where grass is nested in grass the outer lawn is
           the one cut out and the inner one is left to it. */
        var list = (pads || []).slice().sort(function (m, n) { return (n.r || 0) - (m.r || 0); });
        for (i = 0; i < list.length; i++) {
            q = list[i];
            if (q === pad || !q.inlay || !q.r) continue;
            /* Grass laid into scrub is cut out of the scrub too: a Coral Keys
               clifftop is rough with its fairway and green laid on it, and
               scrub a quarter of a unit tall stood straight up through a green
               a tenth of one. A shorter lawn in a longer one is the only grass
               cut; a lawn in a lawn of its own height is left as it was. */
            grows = SHELL_HEIGHT[q.kind];
            if (grows && !(pad.kind === 'rough' && grows < SHELL_HEIGHT.rough)) continue;
            qx = q.x + q.w / 2; qz = q.z + q.d / 2;
            if (Math.abs(P.padHeight(pad, qx, qz) - P.padHeight(q, qx, qz)) > 0.06) continue;
            inside = P.padContains(pad, qx, qz);
            for (k = 0; k < 12 && inside; k++) {
                a = k / 12 * Math.PI * 2;
                inside = P.padContains(pad, qx + Math.cos(a) * q.r * 1.05,
                                            qz + Math.sin(a) * q.r * 1.05);
            }
            if (!inside) continue;
            // A cup is either well clear of the cut or, for a green, well
            // inside it, where the green's own hole stands in for the cup's —
            // or for a holed turntable (Tabletop) or ice under a rug (`layer`).
            clear = !cup || Math.hypot(cup.x - qx, cup.z - qz) > q.r + R.cupR * 1.2 ||
                ((grows || q.layer || (q.turn && !q.sides)) && Math.hypot(cup.x - qx, cup.z - qz) < (q.rIn || q.r) - R.cupR * 1.2);
            for (j = 0; j < out.length && clear; j++) {
                clear = Math.hypot(out[j].x + out[j].w / 2 - qx, out[j].z + out[j].d / 2 - qz) >
                    out[j].r + q.r + 0.02;
            }
            if (clear) out.push(q);
        }
        return out;
    }

    /* The wind, in the grass. One sine per shell with the pad's own phase in
       it, times the layer's height above the roots, along the wind's own
       bearing — so a gust crosses the hole as a wave and a still hole barely
       moves at all. Nothing here is simulated; it is the flag's wind read
       twice. */
    function swayShells(wind) {
        var i, sh, ripple, cam = R.camera ? R.camera.position : null;
        var hasCam = !!cam, cx = hasCam ? cam.x : 0, cz = hasCam ? cam.z : 0;
        for (i = 0; i < R.shells.length; i++) {
            sh = R.shells[i];
            if (!sh.mesh || !sh.mesh.visible || !sh.k) continue;
            // Beyond ~48 u (~260 m), a 3 cm blade sway is sub-pixel invisible;
            // skipping distant chunks avoids hundreds of matrix rebuilds
            // (including during flyover and overhead views).
            if (hasCam) {
                var maxR = 48 + (sh.r || 0);
                var dx = sh.x - cx, dz = sh.z - cz;
                if (dx * dx + dz * dz > maxR * maxR) continue;
            }
            // The wave travels along the wind, so its phase has to depend on
            // where the pad is *down* the wind rather than on the clock alone.
            ripple = 0.62 + 0.38 * Math.sin((R.swayPhase || R.clock) * 1.35 +
                sh.phase - (sh.x * wind.x + sh.z * wind.z) * 0.55);
            sh.mesh.position.x = sh.x + wind.x * sh.k * ripple;
            sh.mesh.position.z = sh.z + wind.z * sh.k * ripple;
            if (!sh.mesh.matrixAutoUpdate) {
                sh.mesh.updateMatrix();
                sh.mesh.updateMatrixWorld(true);
            }
        }
    }

    /* ── Home Turf 3D curved grass blades ──────────────────────────────────

       Life-size Home Turf holes put the camera centimetres behind a real-size
       ball and clubhead, where 4–6 horizontal alpha-tested shell slices read
       as floating flat flecks and clip sideways across the club crown.

       Replace the foreground stack (inside R.bladeZone) with a single opaque
       InstancedBufferGeometry draw call of curved 5-triangle blades (zero
       alphaTest, zero discard = full Early-Z). Four overlapping world-snapped
       concentric rings keep micro-dense slender blades right around the ball
       and clubhead while tapering smoothly into the distant shell stack with
       no hard boundary and zero CPU work while aiming or rotating the camera.
       It stands on real courses and, scaled up by `bladeScale`, on the
       made-up long ones; not in a tour world or on mini golf's felt. */
    // A long hole's grass is drawn against a ball twelve times a real one, seen from further off.
    var BLADE_LONG = 4.2;
    function bladeScale(hole) {
        if (!hole) return 0;
        if (G3.realHole(hole)) return 1;
        return DW.grassStyle === GRASS.long && !hole.place ? BLADE_LONG : 0;   // R.place is the last hole's until setPlace, after the ground
    }

    var BLADE_COARSE = !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);
    var BLADE_MAX = BLADE_COARSE ? 9000 : 13000;
    function bladeBudgetFor() {
        var T = C.QUALITY_TIERS && C.QUALITY_TIERS[R.quality];
        var n = 9500;
        if (T && R.quality !== 'auto' && T.blades) n = T.blades;
        else if (R.quality === 'auto' && R.autoStep !== undefined && C.QUALITY_AUTO) n = DW.autoRung().blades || n;
        if (BLADE_COARSE) n = Math.round(n * 0.68);
        return Math.max(0, Math.min(BLADE_MAX, n));
    }

    // Fast deterministic [0, 1) hash over integer world-grid coords (no Math.sin).
    function bladeHash(ix, iz, k) {
        var h = (Math.imul(ix | 0, 374761393) ^ Math.imul(iz | 0, 668265263) ^ Math.imul(k | 0, 1442695041)) | 0;
        h = Math.imul(h ^ (h >>> 13), 1274126177);
        return ((h ^ (h >>> 16)) >>> 0) * 2.3283064365386963e-10;
    }

    function bladeSmooth01(t) {
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        return t * t * (3 - 2 * t);
    }

    // 4-blade splayed organic tuft base geometry (28 verts, 20 tris per tuft):
    // Each blade is a 7-vertex, 5-triangle 3-segment curved needle (base -> lower -> upper -> tip).
    //   position = (side [-1..+1], t [0..1], taper [1..0])
    //   aBlade   = (offsetX, offsetZ, heightMul, angleOffset)
    var _bladeBase = (function () {
        var specs = [
            [ 0.0000,  0.0000, 1.04, 0.00],
            [ 0.0021,  0.0013, 0.90, 1.58],
            [-0.0019,  0.0016, 0.76, 3.16],
            [ 0.0004, -0.0022, 0.60, 4.74]
        ];
        var pos = [], nor = [], bld = [], idx = [], b, base;
        for (b = 0; b < specs.length; b++) {
            var s = specs[b];
            base = b * 7;
            pos.push(
                -1, 0.00, 1.00,   1, 0.00, 1.00,
                -1, 0.34, 0.78,   1, 0.34, 0.78,
                -1, 0.70, 0.44,   1, 0.70, 0.44,
                 0, 1.00, 0.00
            );
            for (var v = 0; v < 7; v++) {
                nor.push(0, 1, 0);
                bld.push(s[0], s[1], s[2], s[3]);
            }
            idx.push(
                base, base + 1, base + 2,      base + 1, base + 3, base + 2,
                base + 2, base + 3, base + 4,  base + 3, base + 5, base + 4,
                base + 4, base + 5, base + 6
            );
        }
        return {
            pos: new Float32Array(pos),
            nor: new Float32Array(nor),
            bld: new Float32Array(bld),
            idx: new Uint16Array(idx)
        };
    })();

    function instancingSupported() {
        if (!R.renderer) return false;
        var caps = R.renderer.capabilities;
        if (caps && caps.isWebGL2) return true;
        var gl = R.renderer.getContext && R.renderer.getContext();
        return !!(gl && gl.getExtension && gl.getExtension('ANGLE_instanced_arrays'));
    }

    function addGrassBlades(group, hole, theme) {
        R.grassBlades = null;
        R.bladeState = null;
        R.bladeZone.value.set(0, 0, 0, 0);
        var S = bladeScale(hole);
        if (!S || !SH.BLADE_VS_HEAD || !instancingSupported()) return;
        if (!R.surf || !R.surf.shells || !R.surf.shells.rough) return;

        var geo = new THREE.InstancedBufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(_bladeBase.pos, 3));
        geo.setAttribute('normal', new THREE.BufferAttribute(_bladeBase.nor, 3));
        geo.setAttribute('aBlade', new THREE.BufferAttribute(_bladeBase.bld, 4));
        geo.setIndex(new THREE.BufferAttribute(_bladeBase.idx, 1));

        var rootArr = new Float32Array(BLADE_MAX * 4);
        var specArr = new Float32Array(BLADE_MAX * 4);
        var kindArr = new Uint8Array(BLADE_MAX * 4);
        var rootAttr = new THREE.InstancedBufferAttribute(rootArr, 4);
        var specAttr = new THREE.InstancedBufferAttribute(specArr, 4);
        var kindAttr = new THREE.InstancedBufferAttribute(kindArr, 4, true);
        if (THREE.DynamicDrawUsage !== undefined) {
            rootAttr.setUsage(THREE.DynamicDrawUsage);
            specAttr.setUsage(THREE.DynamicDrawUsage);
            kindAttr.setUsage(THREE.DynamicDrawUsage);
        }
        geo.setAttribute('aRoot', rootAttr);
        geo.setAttribute('aSpec', specAttr);
        geo.setAttribute('aKind', kindAttr);
        geo.instanceCount = 0;

        // Match mean colour of the actual rough and fairway blade sheets so the
        // outer rim melts invisibly into the distant shell stack on every theme.
        var smR = sheetMean(TX.shellFor('rough', true));
        var smF = sheetMean(TX.shellFor('fairway', S !== 1));
        var roughS = R.surf.shells.rough;
        var fwyS = R.surf.shells.fairway || roughS;
        var colRough = roughS.mean.clone().multiply(new THREE.Color(smR[0] / 255, smR[1] / 255, smR[2] / 255)).multiplyScalar(1.01);
        var colFwy = fwyS.mean.clone().multiply(new THREE.Color(smF[0] / 255, smF[1] / 255, smF[2] / 255)).multiplyScalar(0.95);
        var wet = R.weather ? (R.weather.wet || 0) : 0;

        var uniforms = {
            uBladeS: { value: S },
            uBladeTime: { value: 0 },
            uBladeWind: { value: new THREE.Vector3(0.4, 0.9, 0.35) },
            uBladeBall: { value: new THREE.Vector4(0, 0, 0, 0) },
            uBladeClub: { value: new THREE.Vector4(0, 0, 0, 0) },
            uBladeZone: R.bladeZone,
            uBladeShow: R.bladeShow,
            uBladeColRough: { value: colRough },
            uBladeColFwy: { value: colFwy },
            uBladeSunDir: DW.LEAF_U.sunDir,
            uBladeSunCol: DW.LEAF_U.sunCol,
            uBladeWet: { value: wet },
            uBladeBiome: { value: theme && theme.tallhed ? 2 : theme && theme.meadow ? 3 : 0 },
            forestA: R.forestA,
            uGust: DW.GUST,
            uBladeMowK: { value: Math.PI / TX.MOW_WIDE },
            uBladeTrack: R.track,
            uBladeTrackBox: R.trackBox,
            uBladeTrackW: R.trackW
        };

        var mat = new THREE.MeshLambertMaterial({
            color: 0xffffff,
            side: THREE.DoubleSide,
            fog: true
        });
        mat.onBeforeCompile = function (sh) {
            for (var k in uniforms) sh.uniforms[k] = uniforms[k];
            sh.vertexShader = SH.BLADE_VS_HEAD + sh.vertexShader
                .replace('#include <beginnormal_vertex>', SH.BLADE_VS_NORMAL)
                .replace('#include <begin_vertex>', SH.BLADE_VS_BODY)
                .replace('#include <lights_lambert_vertex>', SH.BLADE_VS_LIGHTS);
            sh.fragmentShader = SH.BLADE_FS_HEAD + sh.fragmentShader
                .replace('#include <color_fragment>', SH.BLADE_FS_COLOR);
        };
        mat.customProgramCacheKey = function () { return 'g3-grass-blades-6'; };
        mat.userData.bladeUniforms = uniforms;

        var mesh = new THREE.Mesh(geo, mat);
        mesh.name = 'real-grass-blades';
        mesh.frustumCulled = true;
        mesh.castShadow = false;
        mesh.receiveShadow = true;
        mesh.userData.noSSAO = true;
        group.add(mesh);

        R.grassBlades = mesh;
        R.bladeState = {
            hole: hole,
            theme: theme,
            geo: geo,
            mat: mat,
            mesh: mesh,
            uniforms: uniforms,
            rootArr: rootArr,
            specArr: specArr,
            kindArr: kindArr,
            rootAttr: rootAttr,
            specAttr: specAttr,
            kindAttr: kindAttr,
            cx: 1e9,
            cz: 1e9,
            budget: -1,
            S: S,
            rScale: 1,
            innerR: 0,
            outerR: 0,
            show: 1,
            ahead: false,
            job: null
        };
        R.bladeShow.value = 1;

        var start = hole.tee || { x: 0, z: 0 };
        repackGrassBlades(start.x, start.z, bladeBudgetFor());
    }

    // 4 overlapping world-snapped concentric rings of 4-blade tufts with
    // continuous stochastic radial feathering (zero circular step edges):
    // ~9,300 tufts on High = ~37,200 individual 3-segment curved blades in 1 draw.
    var BLADE_RINGS = [
        { rCore: 0.06, rMax: 0.28, step: 0.0066, thinFwy: false },
        { rCore: 0.18, rMax: 0.62, step: 0.0145, thinFwy: false },
        { rCore: 0.42, rMax: 1.15, step: 0.028,  thinFwy: false },
        { rCore: 0.78, rMax: 1.62, step: 0.048,  thinFwy: true }
    ];

    /* With `ms` it works for about that long and returns false until the patch
       is whole: 10 to 50 ms in one go was a dropped frame in mid-flight. Call
       it again with the same numbers to go on, and only while nothing stands
       (bs.show 0), as the buffers are the drawn ones. */
    function repackGrassBlades(cx, cz, budget, ms) {
        var bs = R.bladeState;
        if (!bs || !bs.hole) return true;
        var hole = bs.hole;
        var maxN = Math.max(0, Math.min(BLADE_MAX, budget | 0));
        var job = bs.job && bs.job.cx === cx && bs.job.cz === cz && bs.job.n === maxN ? bs.job : null;
        var until = ms ? performance.now() + ms : 0;
        bs.job = null;
        bs.cx = cx;
        bs.cz = cz;
        bs.budget = maxN;
        if (maxN <= 0) {
            bs.geo.instanceCount = 0;
            bs.innerR = 0;
            bs.outerR = 0;
            R.bladeZone.value.set(0, 0, 0, 0);
            if (!bs.geo.boundingSphere) bs.geo.boundingSphere = new THREE.Sphere();
            bs.geo.boundingSphere.center.set(cx, 0, cz);
            bs.geo.boundingSphere.radius = 0.01;
            return true;
        }

        var ratio = Math.max(0.12, Math.min(1.4, maxN / 9500));
        var rScale = Math.pow(ratio, 0.42);
        var sScale = Math.pow(1 / ratio, 0.14);
        var S = bs.S;
        rScale *= S;
        sScale *= S;
        bs.rScale = rScale;
        var outerFadeStart = 0.68 * rScale;
        var outerFadeEnd = 1.60 * rScale;
        var patchR = 1.62 * rScale;

        // Pre-filter pads and water rects overlapping the blade patch once per
        // repack (typically 1–4 pads, 0 water rects) so the inner grid loop
        // does zero heap allocations and zero full-estate scans.
        var minX = cx - patchR, maxX = cx + patchR;
        var minZ = cz - patchR, maxZ = cz + patchR;
        var allPads = hole.pads || [], nearPads = [], pi, pp;
        for (pi = 0; pi < allPads.length; pi++) {
            pp = allPads[pi];
            if (pp.x > maxX || pp.x + pp.w < minX || pp.z > maxZ || pp.z + pp.d < minZ) continue;
            nearPads.push(pp);
        }
        if (!nearPads.length) {
            bs.geo.instanceCount = 0;
            bs.innerR = 0;
            bs.outerR = 0;
            R.bladeZone.value.set(0, 0, 0, 0);
            if (!bs.geo.boundingSphere) bs.geo.boundingSphere = new THREE.Sphere();
            bs.geo.boundingSphere.center.set(cx, 0, cz);
            bs.geo.boundingSphere.radius = 0.01;
            return true;
        }
        var nearWater = null;
        if (hole.water && hole.water.length) {
            for (pi = 0; pi < hole.water.length; pi++) {
                pp = hole.water[pi];
                if (pp.x > maxX || pp.x + pp.w < minX || pp.z > maxZ || pp.z + pp.d < minZ) continue;
                if (!nearWater) nearWater = [];
                nearWater.push(pp);
            }
        }
        var hasWetGrid = !!hole.wetGrid;

        var traced = !!(R.surf && R.surf.traced && DW.fwyEdge && DW.fwyEdge.tex && R.fwyBox && R.fwyBox.value.z > 0);
        var fwyImg = traced ? DW.fwyEdge.tex.image : null;
        var fwyData = fwyImg ? fwyImg.data : null;
        var fwyW = fwyImg ? fwyImg.width : 0;
        var fwyH = fwyImg ? fwyImg.height : 0;
        var fwyBox = traced ? R.fwyBox.value : null;

        var canGround = bs.theme && (bs.theme.tallhed ? G3.SVEG_GROUND : bs.theme.meadow ? G3.TYRESO_GROUND : null);
        // Where the forest floor lies its own grid says so (render-forest.js), and no blades stand in it.
        var forest = R.forest && R.forest.on ? R.forest.grid : null;
        var canopy = forest || canGround && canGround.canopy;
        var canV = canopy && canopy.v ? canopy.v : null;
        var canStep = forest ? 4 : 1;
        var canNx = canopy ? canopy.nx : 0, canNz = canopy ? canopy.nz : 0;
        var canX0 = canopy ? canopy.x0 - canopy.d * 0.5 : 0;
        var canZ0 = canopy ? canopy.z0 - canopy.d * 0.5 : 0;
        var canInvX = canopy ? 1 / (canopy.nx * canopy.d) : 0;
        var canInvZ = canopy ? 1 / (canopy.nz * canopy.d) : 0;

        var cup = hole.cup;
        var cupKeep2 = cup ? Math.pow(R.cupR * 1.6, 2) : 0;
        var mowK = Math.PI / TX.MOW_WIDE;

        var rootArr = bs.rootArr, specArr = bs.specArr, kindArr = bs.kindArr;
        var count = job ? job.count : 0, minY = job ? job.minY : 1e9, maxY = job ? job.maxY : -1e9;
        var r, ring, rCore, rMax, rMax2, step, thinFwy;
        var i0, i1, j0, j1, ix, iz, h0, h1, tx, tz, dx, dz, d2, dist, keepP;
        var pad, kind, fwy, fwyK, pineZ, baseY, outerTaper, clumpH;

        for (r = job ? job.r : 0; r < BLADE_RINGS.length && count < maxN; r++) {
            ring = BLADE_RINGS[r];
            rCore = ring.rCore * rScale;
            rMax = ring.rMax * rScale;
            rMax2 = rMax * rMax;
            step = ring.step * sScale;
            thinFwy = ring.thinFwy;

            i0 = Math.floor((cx - rMax) / step);
            i1 = Math.ceil((cx + rMax) / step);
            j0 = Math.floor((cz - rMax) / step);
            j1 = Math.ceil((cz + rMax) / step);

            if (job) { j0 = job.iz; job = null; }
            for (iz = j0; iz <= j1 && count < maxN; iz++) {
                if (until && performance.now() > until) {
                    bs.job = { cx: cx, cz: cz, n: maxN, r: r, iz: iz, count: count, minY: minY, maxY: maxY };
                    return false;
                }
                for (ix = i0; ix <= i1 && count < maxN; ix++) {
                    h0 = bladeHash(ix, iz, r * 31 + 1);
                    h1 = bladeHash(ix, iz, r * 31 + 2);
                    tx = (ix + 0.12 + 0.76 * h0) * step;
                    tz = (iz + 0.12 + 0.76 * h1) * step;
                    dx = tx - cx; dz = tz - cz;
                    d2 = dx * dx + dz * dz;
                    if (d2 > rMax2) continue;

                    dist = Math.sqrt(d2);
                    // Continuous stochastic radial feathering so density decays smoothly
                    // with zero visible geometric ring edges at any quality tier.
                    if (dist > rCore) {
                        keepP = 1 - bladeSmooth01((dist - rCore) / Math.max(1e-4, rMax - rCore));
                        if (bladeHash(ix, iz, r * 31 + 11) > keepP) continue;
                        // Seen from further off, the last few tufts of a ring stood alone as dark ticks.
                        if (S > 1 && r === BLADE_RINGS.length - 1 && keepP < 0.3) continue;
                    }

                    if (cup) {
                        var cdx = tx - cup.x, cdz = tz - cup.z;
                        if (cdx * cdx + cdz * cdz < cupKeep2) continue;
                    }

                    var bestPad = null, bestY = -1e9, py;
                    for (pi = 0; pi < nearPads.length; pi++) {
                        pp = nearPads[pi];
                        if (tx < pp.x || tx > pp.x + pp.w || tz < pp.z || tz > pp.z + pp.d) continue;
                        if (!P.padContains(pp, tx, tz)) continue;
                        py = P.padHeight(pp, tx, tz);
                        if (py > bestY + 1e-6 || (pp.inlay && py > bestY - 1e-6)) {
                            bestY = py; bestPad = pp;
                        }
                    }
                    if (!bestPad) continue;
                    pad = bestPad;
                    kind = pad.kind;
                    if ((kind !== 'rough' && kind !== 'fairway') || pad.mat || pad.teeGrass || (pad.oob && !pad.lawn && !R.meadow)) continue;
                    if (R.brickAt && R.brickAt(tx, tz)) continue;   // the yellow road (render-remix.js)
                    // Under the trees of a made-up course a blade here and there (leafBed).
                    if (R.leafBed && kind === 'rough' && bladeHash(ix, iz, r * 31 + 17) < 0.86 * bladeSmooth01((R.leafBed(tx, tz) - 0.34) / 0.3)) continue;

                    fwy = kind === 'fairway' ? 1 : 0;
                    if (fwyData) {
                        var fx = Math.floor((tx - fwyBox.x) * fwyBox.z * fwyW);
                        var fz = Math.floor((tz - fwyBox.y) * fwyBox.w * fwyH);
                        if (fx >= 0 && fx < fwyW && fz >= 0 && fz < fwyH) {
                            var fIdx = 4 * (fz * fwyW + fx);
                            if (fwyData[fIdx + 1] < 132) continue; // strict bunker sand exclusion (G < 0.518)
                            if (fwyData[fIdx + 2] > 118) continue; // a path (scenery.js)
                            fwy = fwyData[fIdx] / 255;
                        }
                    }
                    fwyK = bladeSmooth01((fwy - 0.16) / 0.74);

                    // Thin distant pure fairway in the outermost ring to save budget for rough.
                    if (thinFwy && fwyK > 0.85 && ((ix + iz) & 1)) continue;
                    var bankK = 1;
                    if (nearWater) {
                        for (pi = 0; pi < nearWater.length; pi++) {
                            var ww = nearWater[pi];
                            if (tx >= ww.x && tx <= ww.x + ww.w && tz >= ww.z && tz <= ww.z + ww.d) {
                                if (bestY <= ww.y + 0.002) { bankK = 0; break; }
                                var bk = (bestY - ww.y) / 0.045;
                                if (bk < bankK) bankK = bk;
                            }
                        }
                        if (bankK <= 0) continue;
                    } else if (hasWetGrid) {
                        var wHit = P.waterAt(hole, tx, tz);
                        if (wHit) {
                            if (bestY <= wHit.y + 0.002) continue;
                            bankK = Math.min(1, (bestY - wHit.y) / 0.045);
                        }
                    }

                    pineZ = 0;
                    if (canV) {
                        var cxi = Math.floor((tx - canX0) * canInvX * canNx);
                        var czi = Math.floor((tz - canZ0) * canInvZ * canNz);
                        if (cxi < 0) cxi = 0; else if (cxi >= canNx) cxi = canNx - 1;
                        if (czi < 0) czi = 0; else if (czi >= canNz) czi = canNz - 1;
                        pineZ = canV[(czi * canNx + cxi) * canStep] / 255;
                    }

                    // Through the gap at the ball they were a tuft of lawn in the berry shrub.
                    if (forest && pineZ > 0.55 + 0.3 * h0) continue;

                    baseY = bestY + (pad.inlay ? (DW.discLift(pad) || DW.INLAY_LIFT) : 0) - 0.0010;
                    outerTaper = dist > outerFadeStart ? (1 - bladeSmooth01((dist - outerFadeStart) / Math.max(1e-4, outerFadeEnd - outerFadeStart))) : 1;
                    if (outerTaper < 0.04) continue;

                    // Natural tussock height variation so rough undulates organically.
                    clumpH = 0.76 + 0.48 * bladeHash(ix >> 1, iz >> 1, r * 17 + 9);
                    var clumpShade = 0.35 + 0.65 * bladeHash(ix, iz, r * 31 + 3);
                    var mowSign = Math.sin(tz * mowK) >= 0 ? 0 : Math.PI;

                    var hRnd = bladeHash(ix, iz, r * 31 + 4);
                    var wRnd = bladeHash(ix, iz, r * 31 + 5);
                    var lRnd = bladeHash(ix, iz, r * 31 + 6);
                    var seed = bladeHash(ix, iz, r * 31 + 7);
                    var straw = bladeHash(ix, iz, r * 31 + 8);
                    var yawRnd = bladeHash(ix, iz, r * 31 + 9);

                    // True ~4-inch rough (0.014..0.030 u = 8..16 cm, ~1.3..2.8x ball diameter)
                    // and crisp short manicured fairway (0.0034..0.0060 u = 1.9..3.3 cm).
                    var hRough = (0.014 + Math.pow(hRnd, 0.74) * 0.016) * clumpH * (1 - (forest ? 0.8 : 0.36) * pineZ);
                    var hFwy = 0.0034 + hRnd * 0.0026;
                    hRough *= S; hFwy *= S;
                    var bh = (hRough + (hFwy - hRough) * fwyK) * outerTaper * bankK;
                    if (bh < 0.0010 * S) continue;

                    // Slender real-world needle blade widths near the ball, smoothly
                    // compensating in the mid-ground as radial density tapers down.
                    var wDistMul = 0.86 + 0.84 * bladeSmooth01(dist / Math.max(0.25 * S, 1.25 * rScale));
                    var wRough = (0.00046 + 0.00034 * wRnd) * wDistMul;
                    var wFwy = (0.00044 + 0.00028 * wRnd) * wDistMul;
                    var bw = (wRough + (wFwy - wRough) * fwyK) * S;

                    // Upright graceful posture: rough splays naturally, fairway combs with stripes.
                    var roughYaw = yawRnd * 6.283185;
                    var fwyYaw = mowSign + (yawRnd - 0.5) * 1.1;
                    var byaw = roughYaw + (fwyYaw - roughYaw) * fwyK * 0.80;
                    var blean = (0.18 + 0.38 * lRnd) * (1 - fwyK) + (0.08 + 0.16 * lRnd) * fwyK;

                    if (baseY < minY) minY = baseY;
                    if (baseY + bh > maxY) maxY = baseY + bh;

                    var o = count * 4;
                    rootArr[o] = tx;
                    rootArr[o + 1] = baseY;
                    rootArr[o + 2] = tz;
                    rootArr[o + 3] = bh;

                    specArr[o] = byaw;
                    specArr[o + 1] = blean;
                    specArr[o + 2] = bw;
                    specArr[o + 3] = seed;

                    kindArr[o] = (fwyK * 255) | 0;
                    kindArr[o + 1] = (pineZ * 255) | 0;
                    kindArr[o + 2] = (straw * 255) | 0;
                    kindArr[o + 3] = (clumpShade * 255) | 0;
                    count++;
                }
            }
        }

        bs.geo.instanceCount = count;
        bs.rootAttr.updateRange.offset = 0; bs.rootAttr.updateRange.count = count * 4;
        bs.specAttr.updateRange.offset = 0; bs.specAttr.updateRange.count = count * 4;
        bs.kindAttr.updateRange.offset = 0; bs.kindAttr.updateRange.count = count * 4;
        bs.rootAttr.needsUpdate = true;
        bs.specAttr.needsUpdate = true;
        bs.kindAttr.needsUpdate = true;

        if (!bs.geo.boundingSphere) bs.geo.boundingSphere = new THREE.Sphere();
        if (count > 0) {
            bs.innerR = outerFadeStart;
            bs.outerR = outerFadeEnd;
            R.bladeZone.value.set(cx, cz, bs.innerR, bs.outerR);
            var midY = (minY + maxY) * 0.5;
            var radY = (maxY - minY) * 0.5 + 0.12;
            bs.geo.boundingSphere.center.set(cx, midY, cz);
            bs.geo.boundingSphere.radius = Math.hypot(outerFadeEnd + 0.12, radY);
        } else {
            bs.innerR = 0;
            bs.outerR = 0;
            R.bladeZone.value.set(0, 0, 0, 0);
            bs.geo.boundingSphere.center.set(cx, 0, cz);
            bs.geo.boundingSphere.radius = 0.01;
        }
        return true;
    }

    /* A new tier's blades (render.js → syncShellLayers). A tier the player
       picks is laid at once; Auto's own steps come mid-hole, unasked, so the
       patch sinks and grows for those (updateGrassBlades sees the budget). */
    function retierGrassBlades(cx, cz, budget) {
        if (R.quality === 'auto' && R.bladeState && R.bladeState.budget > 0) return;
        repackGrassBlades(cx, cz, budget);
    }

    var BLADE_SINK = 0.3, BLADE_GROW = 0.7;   // seconds
    // A patch laid ahead of the ball starts to grow with the camera this far off (units), and is full at NEAR.
    var BLADE_SLICE = 2;   // ms of a frame in flight spent laying it
    var BLADE_SEEN = 4.6, BLADE_NEAR = 2.2;   // times the hole's bladeScale
    function updateGrassBlades(dt, world, aim, wind) {
        var bs = R.bladeState;
        if (!bs || !R.grassBlades) {
            R.bladeZone.value.w = 0;
            return;
        }
        var budget = bladeBudgetFor();
        var bx = world && world.ball ? world.ball.x : bs.cx;
        var bz = world && world.ball ? world.ball.z : bs.cz;
        if (budget <= 0 || DW.keptOff(R.grassBlades)) {
            R.grassBlades.visible = false;
            R.bladeShow.value = bs.show = 0;
            R.bladeZone.value.w = 0;
            return;
        }
        var airH = 0;
        if (world && world.moving && world.ball) {
            var topB = P.surfaceTop(bs.hole, bx, bz);
            airH = topB ? (world.ball.y - topB.y) : 99;
        }
        var aloft = !!(R.cam.mode === 'over' || (R.lift || 0) > 0.35 || (R.fly && !R.fly.arrive));
        var highCam = !!(aloft || airH > 1.2 ||
            (R.camera && R.ball && R.camera.position.y - R.ball.position.y > Math.max(2.4, 1.4 * bs.S)));

        /* The patch never moves while it can be seen. It used to follow a
           rolling ball in hops, each one a visible jump of the whole disc (the
           owner, v1.450.0: "like a ring around the ball that updates"). Now it
           sinks into the turf where it stands, is laid again round the ball
           once the ball rests, and grows there.

           A shot's end is known at the strike (R.restSpot), so its patch is
           laid there while the ball is still on its way, and stands by the
           time the camera comes down to it (the owner, 2026-12-25: "The more
           refined grass should come earlier. You should be able to predict
           where the ball will stop?"). The ball's height says nothing about
           that patch; only the camera's own height over it does. */
        var rolling = !!(world && world.moving);
        var rest = rolling && R.restSpot && R.restSpot.hole === bs.hole ? R.restSpot : null;
        var near = 0.06 * bs.rScale, slack = rolling ? 0.28 * bs.rScale : near;
        var ahead = !!rest && Math.hypot(rest.x - bs.cx, rest.z - bs.cz) <= near;
        var dx = bx - bs.cx, dz = bz - bs.cz, off = dx * dx + dz * dz;
        var stale = !!bs.job || budget !== bs.budget || !ahead && off > slack * slack;
        if (stale && bs.show <= 0 && (rest || !rolling && !highCam)) {
            stale = !repackGrassBlades(rest ? rest.x : bx, rest ? rest.z : bz, budget, rest ? BLADE_SLICE : 0);
            bs.ahead = !!rest;   // and so until it is laid again: the camera is still coming down when the ball stops
        }
        var step = Math.min(dt || 0, 0.05);
        /* Laid ahead, it grows as the camera closes in rather than all at once:
           standing while the camera was still far off, it was a speckled disc on
           the turf that gave away where the ball would stop. */
        var want = stale || highCam ? 0 : 1;
        if (!stale && !aloft && bs.ahead && (rolling || highCam)) {
            var close = 1 - bladeSmooth01((R.camera.position.distanceTo(bs.geo.boundingSphere.center) - BLADE_NEAR * bs.S) / ((BLADE_SEEN - BLADE_NEAR) * bs.S));
            want = rolling ? close : close > 0 ? bs.show : 0;
        }
        // Behind the flyover's cut it is simply there.
        if (want < bs.show) bs.show = Math.max(want, bs.show - step / BLADE_SINK);
        else bs.show = R.fly ? want : Math.min(want, bs.show + step / BLADE_GROW);
        R.bladeShow.value = bladeSmooth01(bs.show);
        R.grassBlades.visible = bs.show > 0;

        var u = bs.uniforms;
        u.uBladeTime.value = (R.swayPhase || R.clock) % 36000;
        u.uBladeWind.value.set(wind.x, wind.z, Math.min(1.4, Math.max(0, wind.speed || 0)));

        var drawnR = C.BALL_R * R.look;
        if (R.ball && R.ball.visible && R.nest.value.w > 0) {
            u.uBladeBall.value.set(R.ball.position.x, R.ball.position.y - drawnR, R.ball.position.z, drawnR);
        } else {
            u.uBladeBall.value.set(0, 0, 0, 0);
        }

        var ad = G3.bag && G3.bag.address && G3.bag.address.state;
        if (ad && ad.root && ad.root.visible && ad.mode !== 'through' && aim && aim.show && !(world && world.moving)) {
            var aPos = DW.addressAt();
            var yaw = aim.yaw || 0;
            var id = R.aimClub || (G3.bag.state && G3.bag.state.selected) || '';
            var isWood = id === 'driver' || id === 'wood3' || id === 'wood5' || id === 'hybrid';
            var backOff = (isWood ? 3.2 : 2.0) * drawnR;
            var clubRad = (isWood ? 3.9 : 2.6) * drawnR;
            u.uBladeClub.value.set(aPos.x - Math.sin(yaw) * backOff, aPos.y - drawnR, aPos.z - Math.cos(yaw) * backOff, clubRad);
        } else {
            u.uBladeClub.value.set(0, 0, 0, 0);
        }
        if (bs.outerR > 0 && bs.show > 0) R.bladeZone.value.set(bs.cx, bs.cz, bs.innerR, bs.outerR);
        else R.bladeZone.value.w = 0;
    }

    /* How far down a pad's sides have to go, which is a different question
       from how far down they *can* go.

       A pad's slab used to reach the surrounding ground whatever was in
       between, because that was the only number to hand: courses.js says what
       a pad is, never what is underneath it. On a hole with a raised green
       standing on the fairway below — Tabletop's table on its apron, any tier
       on any course — that meant a metre and a half of side wall driven
       straight through the pad it stands on, two surfaces crossing inside each
       other and a seam flickering along the intersection wherever the depth
       buffer could not choose. From the overview, which is the view that puts
       a raised green against the ground beside it in every frame, that seam
       was the first thing the eye found.

       So the slab stops at the first surface below it instead: the highest pad
       whose footprint this one overlaps, measured over the overlap rather than
       at a centre that may not be inside it at all, so a ramp underneath is
       read where it actually passes. A pad over water, or over nothing, finds
       no support and reaches the surround exactly as before. */
    function supportUnder(pads, pad, cy) {
        if (!pads) return null;
        var best = null;
        for (var i = 0; i < pads.length; i++) {
            var q = pads[i];
            if (q === pad) continue;
            var x0 = Math.max(pad.x, q.x), x1 = Math.min(pad.x + pad.w, q.x + q.w);
            var z0 = Math.max(pad.z, q.z), z1 = Math.min(pad.z + pad.d, q.z + q.d);
            if (x1 - x0 < 0.05 || z1 - z0 < 0.05) continue;
            // A plane's highest point over a rectangle is one of its corners.
            var top = Math.max(
                P.padHeight(q, x0, z0), P.padHeight(q, x1, z0),
                P.padHeight(q, x0, z1), P.padHeight(q, x1, z1));
            if (top > cy - 0.1) continue;          // level with it, or above it
            if (best === null || top > best) best = top;
        }
        return best;
    }
})(window.G3);
