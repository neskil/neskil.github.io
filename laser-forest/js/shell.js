/* Laser Forest — the page shell.
 *
 * Renderer, loop, HUD, the two panels (Data and Controls), control widgets,
 * the legend, the readout and the orbit camera. The one scene (js/scene.js)
 * registers with LaserApp.register and is started; it never touches the
 * canvas, the loop, the HUD or the body.
 *
 * Trimmed from the 3D Observatory's shell (viz-poc/js/app.js): one scene, so
 * no switcher or quality ladder, and an orbit that can also pan, because a
 * 2.5 km laser tile is a place to move around in, not an object to turn.
 *
 * Scene contract: id, title, blurb, accent, init(ctx) -> { scene, camera }.
 * Optional: hint, legend (array or function), controls (array or function),
 * renderData(box) (fills the Data panel once), update(dt, t), resize(w, h),
 * onPointerDown/Up(pointer), onFiles(fileList), dispose().
 */
(function () {
    'use strict';

    var mod = null, built = null, renderer = null, clock = null, running = false;
    var el = {};
    var pointer = { x: 0, y: 0, px: 0, py: 0, inside: false };
    var reducedMotion = false;
    var controlSpecs = [];

    /* ---------- small helpers ---------- */

    function esc(s) {
        return String(s).replace(/[&<>"]/g, function (c) {
            return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
        });
    }

    function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }

    var fpsAcc = 0, fpsFrames = 0;
    function tickFps(dt) {
        fpsAcc += dt;
        fpsFrames++;
        if (fpsAcc >= 0.5) {
            if (el.fps) el.fps.textContent = Math.round(fpsFrames / fpsAcc) + ' fps';
            fpsAcc = 0;
            fpsFrames = 0;
        }
    }

    function setAccent(hex) {
        var n = parseInt(String(hex).replace('#', ''), 16);
        var root = document.documentElement;
        root.style.setProperty('--accent', hex);
        root.style.setProperty('--accent-rgb', [(n >> 16) & 255, (n >> 8) & 255, n & 255].join(', '));
    }

    /* ---------- readout ---------- */

    var readout = {
        show: function (title, rows) {
            if (!el.readout) return;
            var html = '<div class="readout-title">' + esc(title) + '</div>';
            for (var i = 0; i < rows.length; i++) {
                html += '<div class="readout-row"><span>' + esc(rows[i][0]) + '</span><b>' + esc(rows[i][1]) + '</b></div>';
            }
            el.readout.innerHTML = html;
            el.readout.classList.add('show');
        },
        hide: function () {
            if (el.readout) el.readout.classList.remove('show');
        }
    };

    /* ---------- legend ---------- */

    function paintLegend() {
        if (!el.legend) return;
        var rows = mod && mod.legend;
        if (typeof rows === 'function') rows = rows();
        if (!rows || !rows.length) { el.legend.hidden = true; el.legend.innerHTML = ''; return; }
        var html = '';
        for (var i = 0; i < rows.length; i++) {
            html += '<span class="legend-row"><span class="legend-chip" style="background:' + esc(rows[i].color) +
                    '"></span>' + esc(rows[i].label) + '</span>';
        }
        el.legend.innerHTML = html;
        el.legend.hidden = false;
    }

    /* ---------- controls ---------- */

    function paintControls() {
        if (!el.controlsBody) return;
        var specs = mod && mod.controls;
        if (typeof specs === 'function') specs = specs();
        controlSpecs = specs || [];
        el.controlsBody.innerHTML = '';
        for (var i = 0; i < controlSpecs.length; i++) el.controlsBody.appendChild(buildControl(controlSpecs[i]));
    }

    function labelRow(label, value) {
        var row = document.createElement('div');
        row.className = 'ctl-row';
        row.innerHTML = '<span class="ctl-label">' + esc(label) + '</span><span class="ctl-value">' + esc(value) + '</span>';
        return row;
    }

    function paintFill(input, spec) {
        input.style.setProperty('--fill', ((spec.value - spec.min) / (spec.max - spec.min) * 100).toFixed(1) + '%');
    }

    function buildControl(spec) {
        var wrap = document.createElement('div');
        wrap.className = 'ctl';

        if (spec.type === 'toggle') {
            var btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'ctl-toggle';
            btn.setAttribute('aria-pressed', spec.value ? 'true' : 'false');
            btn.innerHTML = '<span>' + esc(spec.label) + '</span><span class="ctl-switch"></span>';
            btn.addEventListener('click', function () {
                spec.value = !spec.value;
                btn.setAttribute('aria-pressed', spec.value ? 'true' : 'false');
                if (spec.apply) spec.apply(spec.value);
            });
            wrap.appendChild(btn);
            return wrap;
        }

        if (spec.type === 'choice') {
            wrap.appendChild(labelRow(spec.label, ''));
            var row = document.createElement('div');
            row.className = 'ctl-choices';
            spec.options.forEach(function (opt) {
                var b = document.createElement('button');
                b.type = 'button';
                b.className = 'ctl-choice';
                b.textContent = opt[1];
                b.setAttribute('aria-pressed', opt[0] === spec.value ? 'true' : 'false');
                b.addEventListener('click', function () {
                    spec.value = opt[0];
                    row.querySelectorAll('.ctl-choice').forEach(function (o) { o.setAttribute('aria-pressed', 'false'); });
                    b.setAttribute('aria-pressed', 'true');
                    if (spec.apply) spec.apply(spec.value);
                });
                row.appendChild(b);
            });
            wrap.appendChild(row);
            return wrap;
        }

        if (spec.type === 'action') {
            var act = document.createElement('button');
            act.type = 'button';
            act.className = 'ctl-action';
            act.textContent = spec.label;
            act.addEventListener('click', function () { if (spec.apply) spec.apply(); });
            wrap.appendChild(act);
            return wrap;
        }

        var fmt = spec.format || function (v) { return String(v); };
        var head = labelRow(spec.label, fmt(spec.value));
        var out = head.querySelector('.ctl-value');
        var input = document.createElement('input');
        input.type = 'range';
        input.min = spec.min;
        input.max = spec.max;
        input.step = spec.step;
        input.value = spec.value;
        input.setAttribute('aria-label', spec.label);
        paintFill(input, spec);
        input.addEventListener('input', function () {
            spec.value = parseFloat(input.value);
            out.textContent = fmt(spec.value);
            paintFill(input, spec);
            if (spec.apply) spec.apply(spec.value);
        });
        wrap.appendChild(head);
        wrap.appendChild(input);
        return wrap;
    }

    /* One control moving another (an animation driving a slider) must show,
     * or the panel lies about the state of the scene. Does not call apply. */
    function setControl(id, value) {
        for (var i = 0; i < controlSpecs.length; i++) {
            if (controlSpecs[i].id !== id) continue;
            var spec = controlSpecs[i];
            spec.value = value;
            var node = el.controlsBody.children[i];
            if (!node) return;
            var toggle = node.querySelector('.ctl-toggle');
            if (toggle) { toggle.setAttribute('aria-pressed', value ? 'true' : 'false'); return; }
            var choices = node.querySelectorAll('.ctl-choice');
            if (choices.length && spec.options) {
                for (var j = 0; j < choices.length; j++) {
                    choices[j].setAttribute('aria-pressed', spec.options[j] && spec.options[j][0] === value ? 'true' : 'false');
                }
                return;
            }
            var range = node.querySelector('input[type="range"]');
            if (range) {
                range.value = value;
                paintFill(range, spec);
                var out = node.querySelector('.ctl-value');
                if (out) out.textContent = (spec.format || String)(value);
            }
            return;
        }
    }

    /* ---------- loop ---------- */

    function ctx() {
        return {
            THREE: window.THREE,
            renderer: renderer,
            width: window.innerWidth,
            height: window.innerHeight,
            dpr: renderer ? renderer.getPixelRatio() : 1,
            canvas: renderer ? renderer.domElement : null,
            readout: readout,
            reducedMotion: reducedMotion,
            pointer: pointer
        };
    }

    function frame() {
        requestAnimationFrame(frame);
        if (!running) return;
        var dt = Math.min(clock.getDelta(), 0.1);
        if (mod && mod.update) mod.update(dt, clock.elapsedTime);
        if (built && built.scene && built.camera) renderer.render(built.scene, built.camera);
        tickFps(dt);
    }

    function resize() {
        if (!renderer) return;
        var w = window.innerWidth, h = window.innerHeight;
        renderer.setSize(w, h, false);
        if (mod && mod.resize) mod.resize(w, h);
    }

    function onPointerDown(e) {
        pointer.px = e.clientX;
        pointer.py = e.clientY;
        pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
        pointer.y = -(e.clientY / window.innerHeight) * 2 + 1;
        if (mod && mod.onPointerDown) mod.onPointerDown(pointer, e);
    }

    function onPointerUp(e) {
        pointer.px = e.clientX;
        pointer.py = e.clientY;
        if (mod && mod.onPointerUp) mod.onPointerUp(pointer, e);
    }

    /* A dropped file goes to the scene; a stray drop must never navigate away. */
    function onDragOver(e) {
        if (!e.dataTransfer) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = mod && mod.onFiles ? 'copy' : 'none';
    }

    function onDrop(e) {
        e.preventDefault();
        var files = e.dataTransfer && e.dataTransfer.files;
        if (files && files.length && mod && mod.onFiles) mod.onFiles(files);
    }

    /* ---------- chrome ---------- */

    var KEY = 'laserforest.ui';
    var ui = { info: false, panel: '', hidden: false };

    function loadUi() {
        var saved = null;
        try { saved = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { saved = null; }
        if (saved && typeof saved === 'object') {
            ui.info = !!saved.info;
            ui.panel = saved.panel === 'controls' || saved.panel === 'data' ? saved.panel : '';
            ui.hidden = !!saved.hidden;
        } else {
            ui.info = window.innerWidth >= 900;
        }
    }

    function saveUi() {
        try { localStorage.setItem(KEY, JSON.stringify(ui)); } catch (e) { /* private mode */ }
    }

    function syncUi() {
        el.info.hidden = !ui.info;
        el.controls.hidden = ui.panel !== 'controls';
        el.data.hidden = ui.panel !== 'data';
        el.chrome.classList.toggle('hidden', ui.hidden);
        el.chrome.classList.toggle('panel-open', !!ui.panel);
        el.reveal.hidden = !ui.hidden;
        setPressed('btn-info', ui.info);
        setPressed('btn-controls', ui.panel === 'controls');
        setPressed('btn-data', ui.panel === 'data');
        // The map inside the Data panel measures itself; it has no size while hidden.
        if (ui.panel === 'data') window.dispatchEvent(new Event('laser-data-shown'));
    }

    function setPressed(id, on) {
        var b = document.getElementById(id);
        if (b) b.setAttribute('aria-pressed', on ? 'true' : 'false');
    }

    function openPanel(name) {
        ui.panel = name || '';
        if (ui.panel && window.innerWidth < 680) ui.info = false;
        syncUi();
        saveUi();
    }

    function fsElement() { return document.fullscreenElement || document.webkitFullscreenElement || null; }
    function fsSupported() {
        var d = document.documentElement;
        return !!(d.requestFullscreen || d.webkitRequestFullscreen);
    }
    function toggleFullscreen() {
        var d = document.documentElement;
        if (fsElement()) (document.exitFullscreen || document.webkitExitFullscreen).call(document);
        else {
            var p = (d.requestFullscreen || d.webkitRequestFullscreen).call(d);
            if (p && p.catch) p.catch(function () {});
        }
    }

    function wireChrome() {
        var byId = function (id) { return document.getElementById(id); };
        byId('btn-info').addEventListener('click', function () {
            ui.info = !ui.info;
            if (ui.info && window.innerWidth < 680) ui.panel = '';
            syncUi(); saveUi();
        });
        byId('btn-controls').addEventListener('click', function () { openPanel(ui.panel === 'controls' ? '' : 'controls'); });
        byId('btn-data').addEventListener('click', function () { openPanel(ui.panel === 'data' ? '' : 'data'); });
        byId('controls-close').addEventListener('click', function () { openPanel(''); });
        byId('data-close').addEventListener('click', function () { openPanel(''); });
        byId('btn-hide').addEventListener('click', function () { ui.hidden = true; syncUi(); saveUi(); });
        el.reveal.addEventListener('click', function () { ui.hidden = false; syncUi(); saveUi(); });

        var full = byId('btn-full');
        if (!fsSupported()) full.remove();
        else {
            full.addEventListener('click', toggleFullscreen);
            var onFs = function () { setPressed('btn-full', !!fsElement()); window.setTimeout(resize, 60); };
            document.addEventListener('fullscreenchange', onFs);
            document.addEventListener('webkitfullscreenchange', onFs);
        }

        // f fullscreen, h hide, i notes, c controls, d data, Escape closes.
        // Never while typing: the Data panel has a login form.
        window.addEventListener('keydown', function (e) {
            if (e.metaKey || e.ctrlKey || e.altKey) return;
            var tag = (e.target && e.target.tagName) || '';
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
            var k = e.key.toLowerCase();
            if (k === 'f' && fsSupported()) toggleFullscreen();
            else if (k === 'h') { ui.hidden = !ui.hidden; syncUi(); saveUi(); }
            else if (k === 'i') { ui.info = !ui.info; syncUi(); saveUi(); }
            else if (k === 'c') openPanel(ui.panel === 'controls' ? '' : 'controls');
            else if (k === 'd') openPanel(ui.panel === 'data' ? '' : 'data');
            else if (k === 'escape') {
                if (ui.panel) openPanel('');
                else if (ui.info) { ui.info = false; syncUi(); saveUi(); }
            } else return;
            e.preventDefault();
        });
    }

    /* ---------- boot ---------- */

    function fail(title, text) {
        el.boot.classList.remove('gone');
        el.boot.style.display = '';
        var sp = document.getElementById('boot-spinner');
        if (sp) sp.style.display = 'none';
        document.getElementById('boot-title').textContent = title;
        document.getElementById('boot-text').innerHTML = text;
    }

    function register(m) {
        mod = m;
    }

    function start() {
        ['stage', 'chrome', 'readout', 'legend', 'fps', 'boot'].forEach(function (id) { el[id] = document.getElementById(id); });
        el.info = document.getElementById('info-card');
        el.controls = document.getElementById('controls-panel');
        el.controlsBody = document.getElementById('controls-body');
        el.data = document.getElementById('data-panel');
        el.dataBody = document.getElementById('data-body');
        el.reveal = document.getElementById('btn-reveal');
        reducedMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

        if (!window.THREE) {
            fail('Renderer missing', 'three.js did not load. Serve the repo root over http(s) rather than opening the file.');
            return;
        }
        if (!mod) {
            fail('Nothing to show', 'The scene did not register. Check the &lt;script&gt; tags in index.html.');
            return;
        }
        try {
            renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false, powerPreference: 'high-performance' });
        } catch (e) { renderer = null; }
        if (!renderer || !renderer.getContext()) {
            fail('WebGL unavailable', 'This browser will not give the page a WebGL context, so there is nothing to draw.');
            return;
        }
        renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
        renderer.setSize(window.innerWidth, window.innerHeight, false);
        renderer.outputEncoding = THREE.sRGBEncoding;
        el.stage.appendChild(renderer.domElement);
        clock = new THREE.Clock();

        loadUi();
        wireChrome();

        window.addEventListener('resize', resize);
        window.addEventListener('orientationchange', function () { setTimeout(resize, 120); });
        window.addEventListener('dragover', onDragOver);
        window.addEventListener('drop', onDrop);
        el.stage.addEventListener('pointerdown', onPointerDown);
        el.stage.addEventListener('pointerup', onPointerUp);
        el.stage.addEventListener('contextmenu', function (e) { e.preventDefault(); });
        document.addEventListener('visibilitychange', function () {
            running = !document.hidden;
            if (running) clock.getDelta();
        });

        if (mod.accent) setAccent(mod.accent);
        document.getElementById('info-title').textContent = mod.title || '';
        document.getElementById('info-text').textContent = mod.blurb || '';
        var hint = document.getElementById('info-hint');
        hint.textContent = mod.hint || '';
        hint.style.display = mod.hint ? '' : 'none';

        built = mod.init(ctx());
        if (mod.renderData) mod.renderData(el.dataBody);
        paintControls();
        paintLegend();
        syncUi();
        resize();

        running = true;
        frame();
        el.boot.classList.add('gone');
        window.setTimeout(function () { el.boot.style.display = 'none'; }, 600);
    }

    /* ---------- orbit camera ----------
     *
     * Spherical state eased toward a target every frame (the Observatory's),
     * plus panning: right-drag or shift-drag with a mouse, two fingers on a
     * touch screen. Panning slides the target across the ground plane in the
     * camera's own frame, scaled by distance so it tracks the finger.
     */
    function makeOrbit(camera, dom, opt) {
        opt = opt || {};
        var o = {
            theta: opt.theta || 0, phi: opt.phi || 1, radius: opt.radius || 10,
            tTheta: opt.theta || 0, tPhi: opt.phi || 1, tRadius: opt.radius || 10,
            minRadius: opt.minRadius || 1, maxRadius: opt.maxRadius || 100,
            minPhi: opt.minPhi || 0.05, maxPhi: opt.maxPhi || 1.5,
            spin: opt.spin || 0,
            target: opt.target || new THREE.Vector3(),
            bounds: opt.bounds || null,      // { minX, maxX, minZ, maxZ } for the target
            enabled: true, dragging: false, moved: 0, hold: 0
        };
        var pts = new Map(), last = { x: 0, y: 0 }, mode = '', pinch = 0, mid = null;

        function spread() {
            var a = null, b = null;
            pts.forEach(function (v) { if (!a) a = v; else if (!b) b = v; });
            if (!a || !b) return null;
            return { d: Math.hypot(a.x - b.x, a.y - b.y), x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        }

        function pan(dx, dy) {
            var k = o.radius * 2 * Math.tan(camera.fov * Math.PI / 360) / Math.max(1, dom.clientHeight || window.innerHeight);
            var st = Math.sin(o.theta), ct = Math.cos(o.theta);
            // Screen right is (cos, 0, -sin); dragging down pushes the ground
            // away from the camera, scaled up as the view flattens out.
            var fwd = k / Math.max(0.35, Math.cos(o.phi));
            o.target.x += -ct * dx * k - st * dy * fwd;
            o.target.z += st * dx * k - ct * dy * fwd;
            if (o.bounds) {
                o.target.x = clamp(o.target.x, o.bounds.minX, o.bounds.maxX);
                o.target.z = clamp(o.target.z, o.bounds.minZ, o.bounds.maxZ);
            }
            o.hold = 2.5;
            if (o.onPan) o.onPan();
        }

        function down(e) {
            pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (pts.size === 1) {
                if (!o.enabled) return;
                o.dragging = true;
                o.moved = 0;
                mode = e.button === 2 || e.shiftKey ? 'pan' : 'turn';
                last.x = e.clientX;
                last.y = e.clientY;
                if (dom.setPointerCapture) { try { dom.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ } }
            } else if (pts.size === 2) {
                o.dragging = false;
                var s = spread();
                pinch = s ? s.d : 0;
                mid = s;
            }
        }

        function move(e) {
            if (!pts.has(e.pointerId)) return;
            pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
            if (pts.size >= 2) {
                var s = spread();
                if (s && pinch > 0 && s.d > 0) o.tRadius = clamp(o.tRadius * (pinch / s.d), o.minRadius, o.maxRadius);
                if (s && mid) pan(s.x - mid.x, s.y - mid.y);
                pinch = s ? s.d : 0;
                mid = s;
                o.hold = 2;
                return;
            }
            if (!o.dragging || !o.enabled) return;
            var dx = e.clientX - last.x, dy = e.clientY - last.y;
            last.x = e.clientX;
            last.y = e.clientY;
            o.moved += Math.abs(dx) + Math.abs(dy);
            if (mode === 'pan') { pan(dx, dy); return; }
            o.tTheta -= dx * 0.005;
            o.tPhi = clamp(o.tPhi - dy * 0.005, o.minPhi, o.maxPhi);
            o.hold = 1.6;
        }

        function up(e) {
            pts.delete(e.pointerId);
            if (pts.size < 2) { pinch = 0; mid = null; }
            if (pts.size === 0) o.dragging = false;
        }

        function wheel(e) {
            e.preventDefault();
            o.tRadius = clamp(o.tRadius * Math.exp(e.deltaY * 0.0012), o.minRadius, o.maxRadius);
            o.hold = 1.2;
        }

        dom.addEventListener('pointerdown', down);
        dom.addEventListener('pointermove', move);
        dom.addEventListener('pointerup', up);
        dom.addEventListener('pointercancel', up);
        dom.addEventListener('wheel', wheel, { passive: false });

        o.update = function (dt) {
            if (o.hold > 0) o.hold -= dt;
            if (o.spin && !o.dragging && o.hold <= 0) o.tTheta += o.spin * dt;
            var k = Math.min(1, dt * 6);
            o.theta += (o.tTheta - o.theta) * k;
            o.phi += (o.tPhi - o.phi) * k;
            o.radius += (o.tRadius - o.radius) * k;
            var sp = Math.sin(o.phi);
            camera.position.set(
                o.target.x + o.radius * sp * Math.sin(o.theta),
                o.target.y + o.radius * Math.cos(o.phi),
                o.target.z + o.radius * sp * Math.cos(o.theta)
            );
            camera.lookAt(o.target);
        };

        o.dispose = function () {
            dom.removeEventListener('pointerdown', down);
            dom.removeEventListener('pointermove', move);
            dom.removeEventListener('pointerup', up);
            dom.removeEventListener('pointercancel', up);
            dom.removeEventListener('wheel', wheel);
            pts.clear();
        };

        return o;
    }

    /* How far back a camera must sit for a sphere of this radius to fit on
     * both axes: the fov is vertical, so portrait phones need the horizontal. */
    function fitDistance(camera, radius) {
        var vHalf = camera.fov * Math.PI / 360;
        var hHalf = Math.atan(Math.tan(vHalf) * camera.aspect);
        return radius / Math.sin(Math.min(vHalf, hHalf));
    }

    window.LaserApp = {
        register: register,
        start: start,
        makeOrbit: makeOrbit,
        fitDistance: fitDistance,
        setControl: setControl,
        refreshLegend: paintLegend,
        openPanel: openPanel,
        readout: readout,
        clamp: clamp,
        /** The registered scene, for tests.html. */
        scene: function () { return mod; }
    };
    // Cache-busting version: tools/bump-version.mjs laser-forest writes it,
    // tools/check-site.mjs holds every ?v= in index.html to it.
    window.LaserApp.VERSION = '1.0.0';
})();
