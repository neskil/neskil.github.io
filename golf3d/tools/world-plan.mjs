// A Portals world photographed from straight above, with its coordinates and
// its flight drawn on: the map a hole inside it is designed on. No tour hole
// is needed; any world by its vendor id.
//
//   node golf3d/tools/world-plan.mjs /tmp/out hill-of-round-doors plain-with-two-sides
//   node golf3d/tools/world-plan.mjs /tmp/out hill-of-round-doors --box -200,-100,100,300 --u 0.3
//   …  --cut 40    leave out everything over this world height (a roof, a canopy, clouds)
//
// Writes <out>-<world>.png (world +x to the right, +z up, a line every 50
// units and a dot every tenth of the flight) and prints the objects that are
// big and stand up, by name, with their boxes. Needs the server on 8899.
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const require = createRequire('/opt/');
const { chromium } = require('playwright');
const args = process.argv.slice(2), flags = {}, ids = [];
for (let i = 0; i < args.length; i++) { if (args[i].startsWith('--')) flags[args[i].slice(2)] = args[++i]; else ids.push(args[i]); }
const out = ids.shift();
const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
async function one(world) {
    const p = await b.newPage({ viewport: { width: 480, height: 320 } });
    await p.addInitScript(() => { try { localStorage.setItem('loftLinks.tutorial', 'done'); } catch (e) { /* private */ } });
    await p.route(/js\/portals\.js/, async (route) => {
        const r = await route.fetch();
        await route.fulfill({ response: r, body: (await r.text()).replace(/"carnival": \["carnival-on-the-frozen-river", \{[^\]]*\}\]/, `"carnival": ["${world}", {"u": ${flags.u || 0.3}, "scale": 1.8}]`) });
    });
    await p.route(/js\/backdrop\.mjs/, async (route) => {
        const r = await route.fetch();
        await route.fulfill({ response: r, body: (await r.text()) + '\nwindow.__forgeBD = { get cur() { return cur; }, get engine() { return engine; }, THREE };\n' });
    });
    try {
        await p.goto('http://localhost:8899/golf3d/index.html?world=carnival&fly=0&demo=0&live=1', { timeout: 120000 });
        await p.waitForFunction(() => window.G3 && G3.render && G3.render.live && G3.backdrop.current && window.__forgeBD, null, { timeout: 200000 });
        await p.waitForTimeout(1500);
        const res = await p.evaluate(([box, cut, fly]) => {
            const { cur, engine, THREE } = window.__forgeBD, B = G3.backdrop, sc = cur.scene, r = engine.renderer;
            const path = []; for (let i = 0; i <= 100; i++) path.push(B.pathAt(i / 100));
            if (!box) {
                const xs = path.map((q) => q[0]), zs = path.map((q) => q[2]), m = 120;
                box = [Math.min(...xs) - m, Math.min(...zs) - m, Math.max(...xs) + m, Math.max(...zs) + m];
            }
            const W = box[2] - box[0], H = box[3] - box[1], k = 1500 / Math.max(W, H), w = Math.round(W * k), h = Math.round(H * k);
            const rt = new THREE.WebGLRenderTarget(w, h, { samples: 0 });
            rt.texture.colorSpace = THREE.SRGBColorSpace;
            const shots = [];
            function snap(cam, w, h, flip) {
                const rt = new THREE.WebGLRenderTarget(w, h), buf = new Uint8Array(w * h * 4);
                const keep = r.getRenderTarget(), fog = sc.fog, bg = sc.background;
                if (flip) sc.fog = null;
                r.setRenderTarget(rt); r.clear(); r.render(sc, cam); r.readRenderTargetPixels(rt, 0, 0, w, h, buf);
                r.setRenderTarget(keep); sc.fog = fog; sc.background = bg; rt.dispose();
                const c = document.createElement('canvas'); c.width = w; c.height = h;
                const g = c.getContext('2d'), im = g.createImageData(w, h);
                for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
                    const s = ((h - 1 - y) * w + (flip ? w - 1 - x : x)) * 4, d = (y * w + x) * 4;
                    for (let q = 0; q < 3; q++) im.data[d + q] = 255 * Math.pow(buf[s + q] / 255, 1 / 2.2);
                    im.data[d + 3] = 255;
                }
                g.putImageData(im, 0, 0);
                return [c, g];
            }
            const top = cut === null ? 1500 : cut;
            const cam = new THREE.OrthographicCamera(-W / 2, W / 2, H / 2, -H / 2, 0, 4000);
            cam.position.set((box[0] + box[2]) / 2, top, (box[1] + box[3]) / 2);
            cam.up.set(0, 0, 1); cam.lookAt(cam.position.x, top - 1, cam.position.z); cam.updateMatrixWorld(true);
            const [c, g] = snap(cam, w, h, true);
            const X = (x) => (x - box[0]) * k, Y = (z) => h - (z - box[1]) * k;
            g.font = '13px sans-serif'; g.lineWidth = 1;
            const step = Math.max(W, H) > 1200 ? 100 : Math.max(W, H) > 350 ? 50 : 20;
            for (let x = Math.ceil(box[0] / step) * step; x < box[2]; x += step) { g.strokeStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.moveTo(X(x), 0); g.lineTo(X(x), h); g.stroke(); g.fillStyle = '#000'; g.fillText(x, X(x) + 2, 12); g.fillStyle = '#ff0'; g.fillText(x, X(x) + 1, 11); }
            for (let z = Math.ceil(box[1] / step) * step; z < box[3]; z += step) { g.strokeStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.moveTo(0, Y(z)); g.lineTo(w, Y(z)); g.stroke(); g.fillStyle = '#000'; g.fillText(z, 3, Y(z) - 1); g.fillStyle = '#ff0'; g.fillText(z, 2, Y(z) - 2); }
            g.strokeStyle = '#f0f'; g.lineWidth = 2; g.beginPath(); path.forEach((q, i) => g[i ? 'lineTo' : 'moveTo'](X(q[0]), Y(q[2]))); g.stroke();
            path.forEach((q, i) => { if (i % 10) return; g.fillStyle = '#f0f'; g.beginPath(); g.arc(X(q[0]), Y(q[2]), 4, 0, 7); g.fill(); g.fillStyle = '#fff'; g.fillText('.' + i / 10 + ' y' + Math.round(q[1]), X(q[0]) + 6, Y(q[2]) + 4); });
            shots.push(['', c.toDataURL('image/png')]);
            const big = [], bb = new THREE.Box3();
            sc.updateMatrixWorld();
            sc.traverseVisible((o) => {
                if (!o.isMesh && !o.isGroup) return;
                if (!o.name) return;
                try { bb.setFromObject(o); } catch (e) { return; }
                if (bb.isEmpty()) return;
                const s = bb.getSize(new THREE.Vector3());
                if (s.x > 2500 || Math.max(s.x, s.y, s.z) < 4) return;
                big.push(`${o.name}${o.isInstancedMesh ? ' x' + o.count : ''} [${[bb.min.x, bb.min.z, bb.max.x, bb.max.z].map(Math.round)}] y ${Math.round(bb.min.y)}..${Math.round(bb.max.y)}`);
            });
            return { shots, box, big: big.slice(0, 70), path: path.filter((q, i) => i % 10 === 0).map((q) => q.map(Math.round).join(',')).join('  ') };
        }, [flags.box ? flags.box.split(',').map(Number) : null, flags.cut === undefined ? null : +flags.cut, +flags.fly || 0]);
        writeFileSync(`${out}-${world}.png`, Buffer.from(res.shots[0][1].split(',')[1], 'base64'));
        console.log(`== ${world} box ${res.box.map(Math.round)}\n   flight ${res.path}\n   ${res.big.join('\n   ')}`);
    } catch (e) { console.log('== ' + world + ' FAILED ' + e.message.slice(0, 300)); }
    await p.close();
}
const q = ids.slice();
await Promise.all([0, 1, 2].map(async () => { while (q.length) await one(q.shift()); }));
await b.close();
