// The forge's eyes: load Portals worlds in a headless browser and sample the
// ground ahead of their flights, as candidate patches for a hole. Used by
// tools/forge.mjs; runnable on its own to look at one world:
//
//   node golf3d/tools/forge-sample.mjs glider-country            # prints the patches
//   node golf3d/tools/forge-sample.mjs still-on-the-sprue --u 0.35 --turn -0.5 --d 0.5 --map
//                                     # …and a plan of what stands on one (o low, O over a unit)
//   node golf3d/tools/forge-sample.mjs storm-savanna --d 0.5 --ground both
//                                     # the ground from one render per patch, checked
//                                     # cell by cell against a raycast per cell
//
// Needs the local server on 8899 (python3 -m http.server 8899 from the repo
// root). A world is loaded through the game by borrowing a tour hole's page
// and swapping its world for the one asked for (a request intercept: nothing
// on disk changes), so it is built exactly as the game builds it.
import { createRequire } from 'node:module';
const require = createRequire('/opt/');
const { chromium } = require('playwright');

/* One patch is a rectangle of the hole's own ground, golf units: x across
   (-W/2..W/2), z along the line of play (-BACK..L), sampled every `d`. Its
   origin (the tee) is `ahead` scale-units in front of the flight's point at
   `u`, and its +z runs along the flight's heading turned by `turn`.
   `ground` is how its heights are read: 'render' (the default, one render
   per patch, `rendered` below), 'ray' (backdrop.mjs → groundAt once per
   cell, as it was until batch 2: minutes a world) or 'both' (the render,
   with the raycast kept beside it as `rayH` to check it against). */
export async function samplePatches(browser, world, recipe) {
    const p = await browser.newPage({ viewport: { width: 320, height: 240 } });
    await p.addInitScript(() => { try { localStorage.setItem('loftLinks.tutorial', 'done'); } catch (e) { /* ignore */ } });
    await p.route(/js\/portals\.js/, async (route) => {
        const r = await route.fetch();
        const t = (await r.text()).replace(/"carnival": \["carnival-on-the-frozen-river", \{[^\]]*\}\]/,
            `"carnival": ["${world}", {"u": 0.5, "scale": 1.8}]`);
        await route.fulfill({ response: r, body: t });
    });
    // The world's scene and renderer, for looking straight down on a patch
    // (`stood` below). backdrop.mjs keeps them to itself; this copy of it,
    // served to this page only, hands them over. Nothing on disk changes.
    await p.route(/js\/backdrop\.mjs/, async (route) => {
        const r = await route.fetch();
        await route.fulfill({ response: r, body: (await r.text()) + '\nwindow.__forgeBD = { get cur() { return cur; }, get engine() { return engine; }, THREE };\n' });
    });
    let out = null;
    const t0 = Date.now();
    try {
        await p.goto('http://localhost:8899/golf3d/index.html?world=carnival&fly=0&demo=0&live=1', { timeout: 120000 });
        await p.waitForFunction(() => window.G3 && G3.render && G3.render.live && G3.backdrop.current && window.__forgeBD, null, { timeout: 150000 });
        const tLoad = Date.now() - t0;
        out = await p.evaluate((R) => {
            const B = G3.backdrop, D = B.debug();
            let tGround = 0, tStood = 0, tRay = 0;
            /* What stands on a patch, seen from straight above. The ground
               probe (groundAt) skips anything small or instanced on purpose,
               so it cannot see a rod, a post or a tree trunk on the line of
               play — and the ball cannot hit any of them; it rolls through
               (b1-10's rods). So the world is drawn from above, orthographic,
               over the patch, and its depth read back: every cell gets the
               height of the highest solid thing over the ground there, in
               golf units. The camera starts `CEIL` units over the patch's
               highest ground, so a canopy above that is not counted and what
               stands under it is. Only what writes depth is drawn, which is
               what the game itself treats as solid (backdrop.mjs →
               markSoftDepth): glows, sprites and water sheets are left out. */
            const CEIL = 5, PX = 2;
            function stood(q, s, c, sn, ox, oz) {
                const { cur, engine, THREE } = window.__forgeBD;
                const v = q.h.filter((x) => x !== null);
                if (!v.length) return null;
                const hi = Math.max(...v), W = (q.nx - 1) * q.d, Lz = (q.nz - 1) * q.d;
                const cx = q.x0 + W / 2, cz = q.z0 + Lz / 2;
                const top = hi + CEIL * s, far = top - Math.min(...v) + 4 * s;
                const cam = new THREE.OrthographicCamera(-(W / 2 + q.d / 2) * s, (W / 2 + q.d / 2) * s, (Lz / 2 + q.d / 2) * s, -(Lz / 2 + q.d / 2) * s, 0, far);
                cam.position.set(ox + s * (cx * c + cz * sn), top, oz + s * (-cx * sn + cz * c));
                // Golf +x to the right of the picture and +z up it.
                cam.up.set(sn, 0, c);
                cam.lookAt(cam.position.x, top - 1, cam.position.z);
                cam.updateMatrixWorld(true);
                const w = q.nx * PX, h = q.nz * PX, r = engine.renderer, sc = cur.scene;
                const rt = new THREE.WebGLRenderTarget(w, h);
                rt.depthTexture = new THREE.DepthTexture(w, h);
                const out = new THREE.WebGLRenderTarget(w, h);
                const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
                    uniforms: { t: { value: rt.depthTexture } },
                    vertexShader: 'varying vec2 v; void main() { v = uv; gl_Position = vec4(position.xy, 0., 1.); }',
                    fragmentShader: 'uniform sampler2D t; varying vec2 v; void main() { float d = texture2D(t, v).r * 65535.; float hi = floor(d / 256.); gl_FragColor = vec4(hi / 255., (d - hi * 256.) / 255., 0., 1.); }'
                }));
                const qs = new THREE.Scene(); qs.add(quad);
                const bg = sc.background, fog = sc.fog, keep = r.getRenderTarget(), ac = r.autoClear;
                /* Drawn twice: everything, then with every instanced mesh
                   hidden (batch 7). The game clears only instanced things off
                   a fairway band (backdrop.mjs → sculpt: trees, stones, tufts),
                   so what stands in the second picture is drawn whatever the
                   hole does — glowwood's root arch beside the tee, which the
                   forge left off the trunks because it stood on the band, and
                   the owner hit straight through: "one tree that is hollow
                   from the tee". `fixed` is that second picture. */
                const read = () => {
                    const buf = new Uint8Array(w * h * 4);
                    r.setRenderTarget(rt); r.render(sc, cam);
                    r.setRenderTarget(out); r.render(qs, new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1));
                    r.readRenderTargetPixels(out, 0, 0, w, h, buf);
                    return buf;
                };
                let buf, fbuf, rgb = null;
                const hidden = [];
                try {
                    sc.background = null; sc.fog = null; r.autoClear = true;
                    buf = read();
                    /* …and its colours, on request (tools/world-hole.mjs): water
                       that is a painted floor, a road, a bed of flowers. */
                    if (R.colour) {
                        const cb = new Uint8Array(w * h * 4);
                        r.readRenderTargetPixels(rt, 0, 0, w, h, cb);
                        rgb = new Array(q.nx * q.nz);
                        for (let k = 0; k < q.nz; k++) for (let i = 0; i < q.nx; i++) {
                            const t = [0, 0, 0];
                            for (let a = 0; a < PX; a++) for (let e = 0; e < PX; e++) {
                                const j = ((k * PX + a) * w + (q.nx - 1 - i) * PX + e) * 4;
                                for (let m = 0; m < 3; m++) t[m] += 255 * Math.pow(cb[j + m] / 255, 1 / 2.2) / (PX * PX);
                            }
                            rgb[k * q.nx + i] = t.map(Math.round);
                        }
                    }
                    sc.traverse((o) => { if (o.isInstancedMesh && o.visible) { o.visible = false; hidden.push(o); } });
                    fbuf = read();
                } finally {
                    for (const o of hidden) o.visible = true;
                    sc.background = bg; sc.fog = fog; r.autoClear = ac; r.setRenderTarget(keep);
                    rt.depthTexture.dispose(); rt.dispose(); out.dispose(); quad.geometry.dispose(); quad.material.dispose();
                }
                const cells = (b) => {
                    const res = new Array(q.nx * q.nz).fill(0);
                    for (let k = 0; k < q.nz; k++) for (let i = 0; i < q.nx; i++) {
                        const g = q.h[k * q.nx + i];
                        if (g === null) continue;
                        let m = 0;
                        for (let a = 0; a < PX; a++) for (let e = 0; e < PX; e++) {
                            // Picture x runs with golf -x (the camera looks down), so mirror it.
                            const px = (q.nx - 1 - i) * PX + e, py = k * PX + a, j = (py * w + px) * 4;
                            const d = (b[j] * 256 + b[j + 1]) / 65535;
                            if (d >= 0.9999) continue;
                            m = Math.max(m, (top - d * far - g) / s);
                        }
                        res[k * q.nx + i] = +m.toFixed(2);
                    }
                    return res;
                };
                /* …and what stands low, by rays (batch 7's copy, the Tree
                   City: "some trees dont have collision"). Under a roof of
                   crowns the picture from above sees the crowns or, where
                   they are over CEIL, the ground: of that wood's trunks it
                   found fifteen. Nor will a picture from lower down do: cut
                   at a trunk's height, it was full of something its shaders
                   draw round any camera close to them, which no ray finds.
                   So each cell is crossed by two short level rays, along x
                   and along z, at each of `LOWS` over its own ground, and
                   what they strike that is not the ground (higher than the
                   ground there by a third of a unit) is standing. `low` is
                   the highest of `LOWS` struck, per cell. */
                const low = new Array(q.nx * q.nz).fill(0), LOWS = [0.5, 1.5, 3];
                const meshes = [];
                const pb = new THREE.Box3(), wb = new THREE.Box3();
                {
                    const corners = [[q.x0, q.z0], [q.x0 + W, q.z0], [q.x0, q.z0 + Lz], [q.x0 + W, q.z0 + Lz]];
                    for (const [gx, gz] of corners) pb.expandByPoint(new THREE.Vector3(ox + s * (gx * c + gz * sn), lo(v) - s, oz + s * (-gx * sn + gz * c)));
                    pb.max.y = hi + 4 * s;
                }
                function lo(a) { return Math.min(...a); }
                sc.updateMatrixWorld();
                sc.traverseVisible((o) => {
                    if (!o.isMesh || o.frustumCulled === false || !o.geometry) return;
                    const m = Array.isArray(o.material) ? o.material[0] : o.material;
                    if (!m || (m.transparent && m.depthWrite === false)) return;
                    if (o.isInstancedMesh) { if (!o.boundingBox) o.computeBoundingBox(); wb.copy(o.boundingBox).applyMatrix4(o.matrixWorld); }
                    else { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); wb.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld); }
                    if (wb.intersectsBox(pb)) meshes.push(o);
                });
                const rc = new THREE.Raycaster(), o3 = new THREE.Vector3(), d3 = new THREE.Vector3();
                const ux = new THREE.Vector3(c, 0, -sn), uz = new THREE.Vector3(sn, 0, c);
                for (let k = 0; k < q.nz; k++) for (let i = 0; i < q.nx; i++) {
                    const cI = k * q.nx + i, g = q.h[cI];
                    if (g === null) continue;
                    const gx = q.x0 + i * q.d, gz = q.z0 + k * q.d, wx = ox + s * (gx * c + gz * sn), wz = oz + s * (-gx * sn + gz * c);
                    for (const lh of LOWS) {
                        let hit = false;
                        for (const u of [ux, uz]) {
                            o3.set(wx, g + lh * s, wz).addScaledVector(u, -q.d * s / 2);
                            rc.set(o3, d3.copy(u)); rc.far = q.d * s;
                            for (const x of rc.intersectObjects(meshes, false)) {
                                // Not the ground rising across the cell: the ground under the hit is well below it.
                                const hx = Math.round(((x.point.x - ox) * c - (x.point.z - oz) * sn) / s / q.d - q.x0 / q.d);
                                const hz = Math.round(((x.point.x - ox) * sn + (x.point.z - oz) * c) / s / q.d - q.z0 / q.d);
                                const gh = hx >= 0 && hz >= 0 && hx < q.nx && hz < q.nz ? q.h[hz * q.nx + hx] : null;
                                if (gh !== null && x.point.y - gh > s / 3) { hit = true; break; }
                            }
                            if (hit) break;
                        }
                        if (hit) low[cI] = lh;
                    }
                }
                return { all: cells(buf), fixed: cells(fbuf), low, rgb };
            }
            /* The ground of a patch, from one render rather than a raycast
               per cell (backdrop.mjs → groundUnder, one ray at a time, is
               most of a world's time). The world is drawn from straight
               above, orthographic, one pixel a cell centred on it, writing
               each fragment's world height into a float target; the depth
               test keeps the nearest. groundUnder's rules for what is ground
               are kept by what is drawn, and how:
               - only meshes; nothing skinned or instanced, nothing with a
                 bounding radius under 30, nothing hidden (or under something
                 hidden), no BackSide material, no transparent one that
                 writes no depth: everything else is left off the layer the
                 camera draws;
               - a face is front or back as the ray would find it (FrontSide
                 culls the back, DoubleSide draws both), and a back face, or
                 one whose normal points less than 0.3 up, is discarded, so
                 what is under it shows: the ray's `continue`. The normal is
                 the object-space face normal turned by the model matrix and
                 normalised, as the ray's transformDirection does;
               - the camera sits at the flight's height, where the ray
                 starts, and sees 4000 down, as far as the ray goes.
               Checked cell by cell against the raycast (README → "The
               forge", Speed). */
            const { THREE } = window.__forgeBD, LAYER = 30, GPX = R.gpx || 9;
            const groundMat = (side) => new THREE.ShaderMaterial({
                side,
                vertexShader: 'varying vec3 vO; varying float vY; void main() { vO = position; vec4 w = modelMatrix * vec4(position, 1.); vY = w.y; gl_Position = projectionMatrix * viewMatrix * w; }',
                fragmentShader: 'varying vec3 vO; varying float vY; uniform mat3 nm; uniform float wet; void main() { if (!gl_FrontFacing) discard; vec3 n = normalize(nm * cross(dFdx(vO), dFdy(vO))); if (abs(n.y) < 0.3) discard; gl_FragColor = vec4(vY, wet, 0., 1.); }',
                uniforms: { nm: { value: new THREE.Matrix3() }, wet: { value: 0 } }
            });
            /* Is this mesh water? (batch 5: three of five new maps were laid
               on a world's lake, sea or pool, read as ground, as Red Sails
               had been on its sea in batch 2 — rated fun 1, dropped.) Portals'
               kit names its water (kit-ocean, kit-lake, kit-river, …) and most
               hand-made worlds name theirs too; a mesh or any group it is in
               whose name says water is wet. Failing a name: a flat sheet with
               a see-through shader material, which is what a hand-made pool
               is. Wet cells go back with the ground (`wet`), and the forge
               keeps the tee, the green and the landing off them. */
            const WET = /kit-(ocean|lake|river|waterfall|sea|underwater-surface)|water|lake|pond|pool|\bsea\b|ocean|river|canal|tide|lagoon|fountain/i;
            const DRY = /floor|bed|bank|shore|ice|rock|underwater-floor/i;
            const wetByName = (o) => { for (let p = o; p; p = p.parent) if (p.name && WET.test(p.name) && !DRY.test(p.name)) return true; return false; };
            const wetOf = (o, m) => {
                if (wetByName(o)) return 1;
                const g = o.geometry;
                if (!g.boundingBox) g.computeBoundingBox();
                const b = g.boundingBox, sx = b.max.x - b.min.x, sy = b.max.y - b.min.y, sz = b.max.z - b.min.z;
                const flat = sy < 0.01 * Math.max(sx, sz) || sz < 0.01 * Math.max(sx, sy) && o.rotation && Math.abs(Math.abs(o.rotation.x) - Math.PI / 2) < 0.05;
                return m && (m.isShaderMaterial || m.isMeshPhysicalMaterial) && m.transparent && flat ? 1 : 0;
            };
            function rendered(q, s, c, sn, ox, oz, flightY) {
                const { cur, engine, THREE } = window.__forgeBD;
                const r = engine.renderer, sc = cur.scene;
                const W = (q.nx - 1) * q.d, Lz = (q.nz - 1) * q.d, cx = q.x0 + W / 2, cz = q.z0 + Lz / 2;
                const cam = new THREE.OrthographicCamera(-(W / 2 + q.d / 2) * s, (W / 2 + q.d / 2) * s, (Lz / 2 + q.d / 2) * s, -(Lz / 2 + q.d / 2) * s, 0, 4000);
                cam.position.set(ox + s * (cx * c + cz * sn), flightY, oz + s * (-cx * sn + cz * c));
                cam.up.set(sn, 0, c);
                cam.lookAt(cam.position.x, flightY - 1, cam.position.z);
                cam.updateMatrixWorld(true);
                cam.layers.set(LAYER);
                // GPX pixels a cell, odd, and the cell read off the middle
                // one, whose centre is the cell's point: at one pixel a cell
                // the rasteriser's snapping of vertices to its sub-pixel grid
                // tilted a slope's heights by about 2% of a cell against the
                // ray's, enough to tip a near tie between two cups.
                const w = q.nx * GPX, h = q.nz * GPX;
                const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true });
                const swapped = [];
                const bg = sc.background, fog = sc.fog, ov = sc.overrideMaterial, keep = r.getRenderTarget(), ac = r.autoClear, cc = new THREE.Color(), ca = r.getClearAlpha();
                r.getClearColor(cc);
                const buf = new Float32Array(w * h * 4);
                try {
                    sc.updateMatrixWorld();
                    sc.traverseVisible((o) => {
                        if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || !o.material) return;
                        const m = Array.isArray(o.material) ? o.material[0] : o.material;
                        if (!m || m.side === THREE.BackSide) return;
                        /* See-through and writing no depth is not ground — unless it is
                           named water: the Mountain's tarn is drawn so, and the forge laid
                           its tee on the tarn's bed, under the water (batch 5). Such a
                           sheet is read as wet ground at its surface. */
                        if (m.transparent && m.depthWrite === false && !wetByName(o)) return;
                        if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
                        if (o.geometry.boundingSphere.radius * o.matrixWorld.getMaxScaleOnAxis() < 30) return;
                        const one = (x) => {
                            // A group drawn BackSide only ever shows the ray a
                            // face looking down, which it passes through: nothing.
                            if (x.side === THREE.BackSide) return new THREE.MeshBasicMaterial({ visible: false });
                            const g = groundMat(x.side === THREE.DoubleSide ? THREE.DoubleSide : THREE.FrontSide);
                            g.uniforms.nm.value.setFromMatrix4(o.matrixWorld);
                            g.uniforms.wet.value = wetOf(o, x);
                            return g;
                        };
                        swapped.push([o, o.material, o.layers.mask]);
                        o.material = Array.isArray(o.material) ? o.material.map(one) : one(o.material);
                        o.layers.enable(LAYER);
                    });
                    sc.background = null; sc.fog = null; sc.overrideMaterial = null; r.autoClear = true;
                    r.setClearColor(0x000000, 0);
                    r.setRenderTarget(rt); r.clear(); r.render(sc, cam);
                    r.readRenderTargetPixels(rt, 0, 0, w, h, buf);
                } finally {
                    for (const [o, m, mask] of swapped) {
                        (Array.isArray(o.material) ? o.material : [o.material]).forEach((x) => x.dispose());
                        o.material = m; o.layers.mask = mask;
                    }
                    sc.background = bg; sc.fog = fog; sc.overrideMaterial = ov; r.autoClear = ac; r.setClearColor(cc, ca); r.setRenderTarget(keep);
                    rt.dispose();
                }
                const out = new Array(q.nx * q.nz), wet = new Array(q.nx * q.nz).fill(0), mid = (GPX - 1) / 2;
                let miss = 0, nw = 0;
                for (let k = 0; k < q.nz; k++) for (let i = 0; i < q.nx; i++) {
                    // Picture x runs with golf -x (the camera looks down), as in `stood`.
                    const j = ((k * GPX + mid) * w + (q.nx - 1 - i) * GPX + mid) * 4;
                    if (buf[j + 3] < 0.5) { out[k * q.nx + i] = null; miss++; } else out[k * q.nx + i] = +buf[j].toFixed(3);
                    if (buf[j + 1] > 0.5) { wet[k * q.nx + i] = 1; nw++; }
                }
                return { h: out, miss, wet: nw ? wet : null };
            }
            // The world's own scale: how fast its flight goes and how high
            // over the ground (backdrop.mjs → autoScale, the same rule).
            const below = [];
            for (let u = 0.08; u <= 0.92; u += 0.07) {
                const q = B.pathAt(u), g = B.groundAt(q[0], q[2], q[1]);
                if (g !== null) below.push(q[1] - g);
            }
            below.sort((a, b) => a - b);
            let s = Math.min(3, Math.max(0.6, D.length / Math.max(5, D.duration) / 9));
            if (below.length >= 4) s = Math.min(s * 1.6, below[below.length >> 1] / (4.2 * 0.8));
            s = Math.max(0.5, Math.min(3, s)) * (R.scaleK || 1);
            const patches = [];
            /* `at` ({ x, z, yaw, scale, y }) is one patch put exactly there
               instead (tools/world-hole.mjs): `y` is the height the ground is
               looked for from, the flight's where the forge does it. */
            if (R.at) s = R.at.scale;
            for (const u of R.at ? [0] : R.us) for (const turn of R.at ? [0] : R.turns) {
                const a = R.at ? [R.at.x, R.at.y, R.at.z] : B.pathAt(u), b = B.pathAt(Math.min(1, u + 0.01));
                let hx = b[0] - a[0], hz = b[2] - a[2];
                const hl = Math.hypot(hx, hz) || 1; hx /= hl; hz /= hl;
                const yaw = R.at ? R.at.yaw : Math.atan2(hx, hz) + turn, c = Math.cos(yaw), sn = Math.sin(yaw);
                const ox = a[0] + Math.sin(yaw) * (R.at ? 0 : R.ahead) * s, oz = a[2] + Math.cos(yaw) * (R.at ? 0 : R.ahead) * s;
                const nx = Math.round(R.W / R.d) + 1, nz = Math.round((R.L + R.back) / R.d) + 1;
                const tg = performance.now();
                const ray = () => {
                    const h = new Array(nx * nz);
                    let miss = 0;
                    for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) {
                        const gx = -R.W / 2 + i * R.d, gz = -R.back + k * R.d;
                        const wx = ox + s * (gx * c + gz * sn), wz = oz + s * (-gx * sn + gz * c);
                        const g = B.groundAt(wx, wz, a[1]);
                        h[k * nx + i] = g === null ? null : +g.toFixed(3);
                        if (g === null) miss++;
                    }
                    return { h, miss };
                };
                const grid = { nx, nz, d: R.d, x0: -R.W / 2, z0: -R.back };
                const how = R.ground || 'render';
                const got = how === 'ray' ? ray() : rendered(grid, s, c, sn, ox, oz, a[1]);
                const h = got.h, miss = got.miss;
                tGround += performance.now() - tg;
                const tr = performance.now();
                const check = how === 'both' ? ray() : null;
                tRay += performance.now() - tr;
                const q = { u, turn, yaw, scale: s, ox, oz, flightY: a[1], nx, nz, d: R.d, x0: -R.W / 2, z0: -R.back, h, miss };
                if (got.wet) q.wet = got.wet;
                /* The world's own flight over the patch, in its golf units
                   (batch 7: "it should follow the wood corridor", the Bamboo
                   Sea). Portals' makers keep their camera's line clear of the
                   world's things (vendor/portals → makePath), so it is the way
                   through a wood the sampler cannot see from above — thin
                   bamboo under a canopy higher than CEIL. A point a golf unit
                   apart, from a little behind the tee to past the patch's end. */
                const du = s / Math.max(1, D.length), line = [];
                for (let v = Math.max(0, u - (R.back + 4) * du); v <= Math.min(1, u + (R.L + 12) * du); v += du) {
                    const pp = B.pathAt(v), dx = (pp[0] - ox) / s, dz = (pp[2] - oz) / s;
                    const gx = dx * c - dz * sn, gz = dx * sn + dz * c;
                    if (gz < -R.back - 4 || gz > R.L + 12) continue;
                    line.push([+gx.toFixed(2), +gz.toFixed(2)]);
                }
                if (line.length >= 2) q.line = line;
                if (check) {
                    q.rayH = check.h;
                    // What the ray passes through on the first cells the two
                    // disagree on, to say why (README → "The forge", Speed).
                    q.diag = [];
                    const { THREE: T, cur: CW } = window.__forgeBD, rc = new T.Raycaster();
                    for (let k = 0; k < nz && q.diag.length < 8; k++) for (let i = 0; i < nx && q.diag.length < 8; i++) {
                        const x = h[k * nx + i], y = check.h[k * nx + i];
                        if (x !== null && y !== null && Math.abs(x - y) / s <= 0.002) continue;
                        if (x === null && y === null) continue;
                        const gx = -R.W / 2 + i * R.d, gz = -R.back + k * R.d;
                        const wx = ox + s * (gx * c + gz * sn), wz = oz + s * (-gx * sn + gz * c);
                        rc.set(new T.Vector3(wx, a[1], wz), new T.Vector3(0, -1, 0)); rc.far = 4000;
                        const all = rc.intersectObjects(CW.scene.children, true), h0 = all[0];
                        const hits = all.slice(0, 4).map((hh) => {
                            const n = hh.face ? hh.face.normal.clone().transformDirection(hh.object.matrixWorld).y : null;
                            const m = Array.isArray(hh.object.material) ? hh.object.material[0] : hh.object.material;
                            return `${hh.object.type}:${hh.object.name || '?'} y${hh.point.y.toFixed(3)} n${n === null ? '-' : n.toFixed(2)} side${m && m.side} r${hh.object.geometry && hh.object.geometry.boundingSphere ? (hh.object.geometry.boundingSphere.radius * hh.object.matrixWorld.getMaxScaleOnAxis()).toFixed(0) : '?'}`;
                        });
                        // The first face it hits, and the cell's point: a
                        // cell on that face's edge is where the two part.
                        let tri = '';
                        if (h0 && h0.face) {
                            const P = h0.object.geometry.attributes.position, M = h0.object.matrixWorld;
                            const vs = [h0.face.a, h0.face.b, h0.face.c].map((j) => new T.Vector3().fromBufferAttribute(P, j).applyMatrix4(M));
                            tri = ` tri ${vs.map((v) => `(${v.x.toFixed(2)},${v.y.toFixed(2)},${v.z.toFixed(2)})`).join('')} at (${wx.toFixed(2)},${wz.toFixed(2)})`;
                        }
                        q.diag.push(`cell ${i},${k}${tri} render ${x} ray ${y}: ${hits.join(' | ')}`);
                    }
                }
                /* `stood` once for each length the patch will be cut to
                   (`crops`, golf units; forge.mjs samples once at the longest
                   and crops): its camera sits CEIL over the highest ground of
                   the patch it is shown, so a longer patch reaching a rise
                   would lift it over a canopy and count every tree under it
                   (Flinching Forest at 70 against 42: 1,160 cells standing
                   for 275, and the patch read as covered). Each crop is drawn
                   as it would be on its own; a shorter one with the same
                   highest and lowest ground as a longer one already drawn is
                   the same picture, row for row, and is cut from it. */
                const ts = performance.now();
                q.stoodBy = {}; q.fixedBy = {}; q.lowBy = {};
                const drawn = [];
                for (const L of (R.crops || [R.L]).slice().sort((x, y) => y - x)) {
                    const nzL = Math.min(nz, Math.round((L + R.back) / R.d) + 1);
                    const qc = nzL === nz ? q : Object.assign({}, q, { nz: nzL, h: h.slice(0, nzL * nx) });
                    const v = qc.h.filter((x) => x !== null), hi = v.length ? Math.max(...v) : null, lo = v.length ? Math.min(...v) : null;
                    const same = drawn.find((x) => x.hi === hi && x.lo === lo && x.res);
                    let res = null;
                    if (same) res = { all: same.res.all.slice(0, nzL * nx), fixed: same.res.fixed.slice(0, nzL * nx), low: same.res.low.slice(0, nzL * nx) };
                    else try { res = stood(qc, s, c, sn, ox, oz); } catch (e) { q.stoodErr = String(e.message || e).slice(0, 120); }
                    drawn.push({ hi, lo, res });
                    q.stoodBy[L] = res ? res.all : null;
                    q.fixedBy[L] = res ? res.fixed : null;
                    q.lowBy[L] = res ? res.low : null;
                }
                q.stood = q.stoodBy[R.L] !== undefined ? q.stoodBy[R.L] : null;
                q.fixed = q.fixedBy[R.L] !== undefined ? q.fixedBy[R.L] : null;
                q.low = q.lowBy[R.L] !== undefined ? q.lowBy[R.L] : null;
                if (R.colour && drawn[0].res) q.rgb = drawn[0].res.rgb;
                tStood += performance.now() - ts;
                patches.push(q);
            }
            return { world: D.id, scale: s, patches, t: { ground: Math.round(tGround), stood: Math.round(tStood), check: Math.round(tRay) } };
        }, recipe);
        out.t.load = tLoad;
    } catch (e) {
        out = { world, error: String(e.message || e).slice(0, 160) };
    }
    await p.close();
    return out;
}

if (import.meta.url === 'file://' + process.argv[1]) {
    const world = process.argv[2], one = (n, d) => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] : d; };
    const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
    const r = await samplePatches(b, world, { us: one('--u', '0.3,0.5,0.7').split(',').map(Number), turns: one('--turn', '0').split(',').map(Number), ahead: 3, W: +one('--W', 16), L: +one('--L', 24), back: +one('--back', 3), d: +one('--d', 1), scaleK: 1, ground: one('--ground', 'render'), gpx: +one('--gpx', 9) });
    await b.close();
    if (r.error) { console.log(r.error); process.exit(1); }
    console.log(world, 'scale', r.scale.toFixed(2), 'ms', JSON.stringify(r.t));
    for (const q of r.patches) {
        const v = q.h.filter((x) => x !== null);
        const lo = Math.min(...v), hi = Math.max(...v);
        const st = q.stood ? q.stood.filter((x) => x >= 0.15).length : '?';
        if (q.rayH) {
            // --ground both: the render against the raycast, cell by cell.
            let same = 0, nul = 0, worst = 0, off = 0;
            q.h.forEach((x, k) => {
                const y = q.rayH[k];
                if (x === null || y === null) { if (x === y) same++; else nul++; return; }
                const e = Math.abs(x - y) / q.scale;
                worst = Math.max(worst, e);
                if (e <= 0.002) same++; else off++;
            });
            (q.diag || []).forEach((l) => console.log('    ' + l));
            console.log(`  check: ${same}/${q.h.length} cells agree, ${nul} ground on one side only, ${off} off by more than 0.002 (worst ${worst.toFixed(3)} golf units)`);
        }
        const nw = q.wet ? q.wet.reduce((a, x) => a + x, 0) : 0;
        console.log(`u ${q.u} turn ${q.turn} miss ${q.miss}/${q.h.length} relief ${((hi - lo) / q.scale).toFixed(2)} golf units, flight ${((q.flightY - lo) / q.scale).toFixed(1)} over, ${st} cells with something standing, ${nw} wet${q.stoodErr ? ' (' + q.stoodErr + ')' : ''}`);
        if (process.argv.includes('--map') && q.stood) {
            for (let k = q.nz - 1; k >= 0; k--) {
                let row = '';
                // ~ water, F something the game cannot clear off a fairway (not instanced), o/O what it can.
                for (let i = 0; i < q.nx; i++) { const t = q.stood[k * q.nx + i]; row += q.wet && q.wet[k * q.nx + i] ? '~' : q.low && q.low[k * q.nx + i] >= 1.5 ? 'T' : q.fixed && q.fixed[k * q.nx + i] >= 0.15 ? 'F' : t < 0.15 ? '.' : t < 1 ? 'o' : 'O'; }
                console.log('  ' + row);
            }
        }
    }
}
