// The picture: a doll's-house cut through one link of the chain. The road runs
// along the top with the lorries on it, the store is underneath, and whoever
// is owed beer stands on the right. All canvas, no images.

const TAU = Math.PI * 2;
const lerp = (a, b, t) => a + (b - a) * t;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const inOut = t => t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2;
const bounce = t => {
    const n = 7.5625, d = 2.75;
    if (t < 1 / d) return n * t * t;
    if (t < 2 / d) return n * (t -= 1.5 / d) * t + 0.75;
    if (t < 2.5 / d) return n * (t -= 2.25 / d) * t + 0.9375;
    return n * (t -= 2.625 / d) * t + 0.984375;
};
const MAX_DRAWN = 160;

export const LOOKS = {
    pub: { sky: ['#0d0b24', '#2a1a40'], wall: '#4a1f2b', wall2: '#3c1723', floor: '#24101a', lorry: '#d8442f', shirt: '#2b2b33', apron: '#f2a516', hat: 'none' },
    depot: { sky: ['#070d22', '#15294a'], wall: '#1f3f56', wall2: '#193448', floor: '#0f2231', lorry: '#f2a516', shirt: '#f26a1b', apron: '#ffe45c', hat: 'beanie' },
    brewery: { sky: ['#1d2a55', '#c4687a'], wall: '#2f5d55', wall2: '#274e48', floor: '#15302d', lorry: '#7fb7a6', shirt: '#e8e2d0', apron: '#8a4b2a', hat: 'cap' },
    farm: { sky: ['#f7a35c', '#ffe2a0'], wall: '#8c2f22', wall2: '#77271c', floor: '#43170f', lorry: '#3f7d3a', shirt: '#3b6ea5', apron: '#2c5382', hat: 'straw' },
};
const ORDER = ['pub', 'depot', 'brewery', 'farm'];

function box(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }

function kegSprite(size, dpr) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = Math.ceil(size * dpr);
    const c = cv.getContext('2d'), r = size / 2;
    c.scale(dpr, dpr);
    const disc = (rad, col) => { c.fillStyle = col; c.beginPath(); c.arc(r, r, rad, 0, TAU); c.fill(); };
    disc(r * 0.97, '#2a150c');
    disc(r * 0.88, '#d8a25c');
    disc(r * 0.72, '#9a5a2a');
    c.save(); c.beginPath(); c.arc(r, r, r * 0.7, 0, TAU); c.clip();
    c.strokeStyle = 'rgba(50,22,8,.5)'; c.lineWidth = Math.max(0.6, r * 0.06);
    for (let i = -2; i <= 2; i++) { c.beginPath(); c.moveTo(r + i * r * 0.3, 0); c.lineTo(r + i * r * 0.3, size); c.stroke(); }
    c.restore();
    disc(r * 0.17, '#2a150c');
    c.strokeStyle = 'rgba(255,240,205,.75)'; c.lineWidth = Math.max(0.8, r * 0.1); c.lineCap = 'round';
    c.beginPath(); c.arc(r, r, r * 0.8, Math.PI * 1.08, Math.PI * 1.5); c.stroke();
    return cv;
}

function person(c, x, y, h, o, t) {
    // o: { shirt, apron, hat, mood 0..3, phase, wave }
    const sad = o.mood, bob = Math.sin(t * 2 + o.phase) * h * 0.012;
    c.save();
    c.translate(x + (sad > 2 ? Math.sin(t * 38 + o.phase) * 1.1 : 0), y);
    const w = h * 0.36, head = h * 0.17;
    c.fillStyle = 'rgba(0,0,0,.28)'; c.beginPath(); c.ellipse(0, 0, w * 0.75, h * 0.03, 0, 0, TAU); c.fill();
    c.fillStyle = o.legs || '#1d1a24';
    box(c, -w * 0.36, -h * 0.3, w * 0.3, h * 0.3, 3); c.fill();
    box(c, w * 0.06, -h * 0.3, w * 0.3, h * 0.3, 3); c.fill();
    c.translate(0, bob);
    // arms: up and waving when cross
    c.strokeStyle = o.shirt; c.lineWidth = h * 0.085; c.lineCap = 'round';
    const lift = sad > 1 ? -h * 0.17 + Math.sin(t * 9 + o.phase) * h * 0.05 : h * 0.17;
    c.beginPath(); c.moveTo(-w * 0.45, -h * 0.56); c.lineTo(-w * 0.8, -h * 0.56 + lift); c.stroke();
    c.beginPath(); c.moveTo(w * 0.45, -h * 0.56); c.lineTo(w * 0.8, -h * 0.56 + (sad > 1 ? lift * 0.9 : h * 0.17)); c.stroke();
    c.fillStyle = o.shirt; box(c, -w * 0.5, -h * 0.64, w, h * 0.42, w * 0.24); c.fill();
    if (o.apron) { c.fillStyle = o.apron; box(c, -w * 0.32, -h * 0.5, w * 0.64, h * 0.27, 4); c.fill(); }
    if (o.vest) { c.fillStyle = o.vest; c.fillRect(-w * 0.5, -h * 0.42, w, h * 0.045); }
    // head
    const hy = -h * 0.78;
    c.fillStyle = sad > 2 ? '#ee8064' : sad > 1 ? '#f2a585' : '#f4c39c';
    c.beginPath(); c.arc(0, hy, head, 0, TAU); c.fill();
    c.fillStyle = o.hair || '#4b2b1a';
    if (o.hat !== 'beanie') { c.beginPath(); c.arc(0, hy - head * 0.12, head * 1.02, Math.PI * 1.02, Math.PI * 1.98); c.fill(); }
    if (o.hat === 'beanie') { c.fillStyle = '#d8442f'; c.beginPath(); c.arc(0, hy - head * 0.2, head * 1.06, Math.PI, TAU); c.fill(); box(c, -head * 1.12, hy - head * 0.36, head * 2.24, head * 0.36, 3); c.fill(); }
    if (o.hat === 'cap') { c.fillStyle = '#fff3d9'; box(c, -head * 1.05, hy - head * 1.2, head * 2.1, head * 0.75, head * 0.3); c.fill(); }
    if (o.hat === 'straw') { c.fillStyle = '#e8c05a'; c.beginPath(); c.ellipse(0, hy - head * 0.5, head * 1.75, head * 0.28, 0, 0, TAU); c.fill(); box(c, -head * 0.85, hy - head * 1.3, head * 1.7, head * 0.85, head * 0.35); c.fill(); }
    // face
    c.fillStyle = c.strokeStyle = '#2a150c'; c.lineWidth = Math.max(1.2, head * 0.13);
    const blink = Math.sin(t * 0.9 + o.phase * 3) > 0.985 ? 0.15 : 1;
    for (const s of [-1, 1]) {
        c.beginPath(); c.ellipse(s * head * 0.38, hy + head * 0.05, head * 0.11, head * 0.14 * blink, 0, 0, TAU); c.fill();
        if (sad > 1) { c.beginPath(); c.moveTo(s * head * 0.18, hy - head * 0.12); c.lineTo(s * head * 0.6, hy - head * 0.34); c.stroke(); }
    }
    c.beginPath();
    if (sad > 1) { c.ellipse(0, hy + head * 0.55, head * 0.26, head * (0.16 + 0.08 * Math.sin(t * 14)), 0, 0, TAU); c.fill(); }
    else if (sad === 1) { c.moveTo(-head * 0.28, hy + head * 0.52); c.lineTo(head * 0.28, hy + head * 0.52); c.stroke(); }
    else { c.arc(0, hy + head * 0.3, head * 0.36, 0.25, Math.PI - 0.25); c.stroke(); }
    c.restore();
}

export class Scene {
    constructor(canvas) {
        this.cv = canvas;
        this.c = canvas.getContext('2d');
        this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
        this.tier = 'pub';
        this.kegs = [];
        this.pour = 0; this.next = 0;      // the lorry being loaded, the one due next week
        this.owed = 0; this.asked = 1; this.ache = 0;
        this.drive = 0;                    // 0 parked, 1 one place further on
        this.leaving = null;
        this.now = 0; this.speed = 1; this.last = 0;
        this.jobs = [];
        this.sprites = new Map();
        new ResizeObserver(() => this.resize()).observe(canvas);
        this.resize();
        const loop = ms => {
            requestAnimationFrame(loop);
            const dt = Math.min(0.05, (ms - this.last) / 1000 || 0);
            this.last = ms;
            if (!this.cv.offsetParent || document.hidden) return;
            this.now += dt * this.speed;
            this.runJobs();
            this.draw();
        };
        requestAnimationFrame(loop);
    }

    resize() {
        const w = this.cv.clientWidth, h = this.cv.clientHeight;
        if (!w || !h) return;
        this.dpr = Math.min(3, devicePixelRatio || 1);
        this.W = w; this.H = h;
        this.cv.width = Math.round(w * this.dpr); this.cv.height = Math.round(h * this.dpr);
        this.road = Math.round(clamp(h * 0.29, 74, 130));
        this.floor = h - 12;
        this.cv.parentElement.style.setProperty('--road', this.road + 'px');
        this.sprites.clear();
        this.paintBack();
        this.layout(true);
    }

    setTier(id) { this.tier = id; this.paintBack(); }

    /** Jump straight to a state, no animation. */
    show(s) {
        this.jobs.length = 0; this.speed = 1; this.drive = 0; this.leaving = null;
        this.kegs = Array.from({ length: Math.min(MAX_DRAWN, s.stock) }, () => ({}));
        this.next = s.lorries[0] || 0;
        this.owed = s.owed; this.asked = s.asked; this.ache = s.weekAche;
        this.layout(true);
        this.draw();
    }

    // ── Store layout: kegs lie in rows, each row in the dips of the one below ──
    slots(n) {
        const x0 = 12, x1 = this.W * 0.6, top = this.road + 56, room = this.floor - top;
        let d = Math.min(38, room / 3.2);
        for (; d > 5; d -= 0.5) {
            const cols = Math.floor((x1 - x0) / d), rows = Math.floor((room - d) / (d * 0.87)) + 1;
            if (rows * cols - Math.floor(rows / 2) >= n) break;
        }
        const cols = Math.max(2, Math.floor((x1 - x0) / d)), out = [];
        for (let row = 0; out.length < n && row < 80; row++) {
            const odd = row % 2;
            for (let i = 0; i < cols - odd && out.length < n; i++) out.push([x0 + d / 2 + i * d + (odd ? d / 2 : 0), this.floor - d / 2 - row * d * 0.87]);
        }
        return { d, out };
    }

    layout(snap, dur = 0.3) {
        const stay = this.kegs.filter(k => !k.gone), { d, out } = this.slots(stay.length);
        this.d0 = snap ? d : this.size(); this.d1 = d; this.dT = this.now;
        stay.forEach((k, i) => {
            const at = snap || k.x === undefined ? out[i] : this.at(k);
            Object.assign(k, { fx: at[0], fy: at[1], x: out[i][0], y: out[i][1], t0: this.now, dur: snap ? 0 : dur, how: 'slide' });
        });
    }
    size() { return lerp(this.d0, this.d1, clamp((this.now - this.dT) / 0.3, 0, 1)); }

    at(k) {
        const t = k.dur ? clamp((this.now - k.t0) / k.dur, 0, 1) : 1;
        if (k.how === 'fall') return [lerp(k.fx, k.x, inOut(t)), lerp(k.fy, k.y, bounce(t))];
        if (k.how === 'roll') return [lerp(k.fx, k.x, t), lerp(k.fy, k.y, t * t) - Math.sin(t * Math.PI) * 34];
        const e = inOut(t);
        return [lerp(k.fx, k.x, e), lerp(k.fy, k.y, e)];
    }

    after(sec, fn) { this.jobs.push({ t: this.now + sec, fn }); }
    runJobs() {
        for (const j of this.jobs.filter(j => j.t <= this.now).sort((a, b) => a.t - b.t)) {
            this.jobs.splice(this.jobs.indexOf(j), 1);
            j.fn();
        }
    }
    hurry() { if (this.jobs.length) this.speed = 6; }

    /** Play one week: s is the state after it. on.{drop, ask, serve, done} fire along the way. */
    week(s, sent, on) {
        this.speed = this.calm ? 6 : 1;
        this.leaving = { kegs: this.next, t0: this.now };
        const coming = this.next;
        this.driveT = this.now; this.driving = true;
        this.after(0.3, () => {
            this.leaving.kegs = 0;
            const before = this.kegs.length, add = Math.min(coming, MAX_DRAWN - before);
            for (let i = 0; i < add; i++) this.kegs.push({});
            const { d, out } = this.slots(this.kegs.length);
            this.d0 = this.size(); this.d1 = d; this.dT = this.now;
            this.kegs.forEach((k, i) => {
                if (i < before) { const a = this.at(k); Object.assign(k, { fx: a[0], fy: a[1], x: out[i][0], y: out[i][1], t0: this.now, dur: 0.3, how: 'slide' }); return; }
                Object.assign(k, { fx: this.hatchX(), fy: this.road - 14, x: out[i][0], y: out[i][1], t0: this.now + (i - before) * Math.min(0.045, 0.4 / add), dur: 0.5, how: 'fall' });
            });
            on.drop(coming);
        });
        const wait = coming ? 1.0 : 0.6;
        this.after(wait, () => { this.asked = s.asked; on.ask(); });
        this.after(wait + 0.3, () => {
            const live = this.kegs.filter(k => !k.gone);
            const go = Math.max(0, live.length - Math.min(MAX_DRAWN, s.stock));
            live.slice(live.length - go).reverse().forEach((k, i) => {
                const a = this.at(k);
                Object.assign(k, { gone: true, fx: a[0], fy: a[1], x: this.W * 0.84, y: this.floor - 24, t0: this.now + i * Math.min(0.05, 0.35 / go), dur: 0.42, how: 'roll' });
            });
            on.serve(s.served);
        });
        this.after(wait + 0.95, () => {
            this.kegs = this.kegs.filter(k => !k.gone);
            while (this.kegs.length < Math.min(MAX_DRAWN, s.stock)) this.kegs.push({});
            this.layout(false);
            this.owed = s.owed; this.ache = s.weekAche;
            this.driving = false; this.leaving = null; this.next = sent;
            on.done();
            this.speed = 1;
        });
    }

    hatchX() { return this.W * 0.13; }

    mood() { return this.owed === 0 ? 0 : this.owed <= this.asked * 0.5 ? 1 : this.owed <= this.asked * 1.5 ? 2 : 3; }

    // ── Painting ──
    paintBack() {
        if (!this.W) return;
        const { W, H, road, floor } = this, L = LOOKS[this.tier];
        const cv = this.back = document.createElement('canvas');
        const pad = this.pad = 24;                       // the picture sways, so paint past its edges
        cv.width = (W + pad * 2) * this.dpr; cv.height = (H + pad * 2) * this.dpr;
        const c = cv.getContext('2d');
        c.scale(this.dpr, this.dpr); c.translate(pad, pad);
        const g = c.createLinearGradient(0, 0, 0, road);
        g.addColorStop(0, L.sky[0]); g.addColorStop(1, L.sky[1]);
        c.fillStyle = g; c.fillRect(-pad, -pad, W + pad * 2, road + pad);
        let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        if (this.tier === 'farm') {
            c.fillStyle = '#fff1c4'; c.beginPath(); c.arc(W * 0.52, road - 22, 25, 0, TAU); c.fill();
            c.fillStyle = 'rgba(255,241,196,.3)'; c.beginPath(); c.arc(W * 0.52, road - 22, 40, 0, TAU); c.fill();
            c.fillStyle = '#c98a35'; c.beginPath(); c.moveTo(-pad, road); c.quadraticCurveTo(W * 0.25, road - 48, W * 0.6, road - 18); c.quadraticCurveTo(W * 0.85, road - 42, W + pad, road - 20); c.lineTo(W + pad, road); c.fill();
            c.strokeStyle = '#8f5c1d'; c.lineWidth = 1.5;
            for (let x = -pad; x < W + pad; x += 7) { const h = 7 + rnd() * 9; c.beginPath(); c.moveTo(x, road); c.lineTo(x + 2, road - h); c.stroke(); }
        } else {
            c.fillStyle = '#fff'; const stars = this.tier === 'brewery' ? 9 : 34;
            for (let i = 0; i < stars; i++) { c.globalAlpha = 0.25 + rnd() * 0.6; c.fillRect(rnd() * W, rnd() * road * 0.7, 1.6, 1.6); }
            c.globalAlpha = 1;
            const mx = { pub: 0.5, depot: 0.62, brewery: 0.9 }[this.tier] * W;
            c.fillStyle = '#fff3d9'; c.beginPath(); c.arc(mx, 26, 11, 0, TAU); c.fill();
            c.fillStyle = L.sky[0]; c.beginPath(); c.arc(mx + 5, 23, 10, 0, TAU); c.fill();
            // skyline
            c.fillStyle = 'rgba(6,5,18,.62)';
            for (let x = -pad; x < W + pad;) {
                const w = 20 + rnd() * 30, h = 16 + rnd() * 34;
                c.fillStyle = 'rgba(6,5,18,.62)'; c.fillRect(x, road - h, w, h);
                if (rnd() < 0.4) { c.beginPath(); c.moveTo(x - 2, road - h); c.lineTo(x + w / 2, road - h - 12); c.lineTo(x + w + 2, road - h); c.fill(); }
                c.fillStyle = 'rgba(255,205,110,.55)';
                for (let i = 0; i < 3; i++) if (rnd() < 0.45) c.fillRect(x + 4 + rnd() * (w - 11), road - h + 5 + rnd() * (h - 12), 3, 4);
                x += w + 1;
            }
        }
        // the store under the road
        c.fillStyle = L.wall; c.fillRect(-pad, road, W + pad * 2, H - road + pad);
        c.fillStyle = L.wall2;
        if (this.tier === 'pub') {
            for (let y = road + 10, r = 0; y < H; y += 13, r++) for (let x = -pad - (r % 2) * 15; x < W + pad; x += 30) if (rnd() < 0.8) { box(c, x, y, 28, 11, 2); c.fill(); }
        } else if (this.tier === 'depot') {
            for (let x = -pad; x < W + pad; x += 16) c.fillRect(x, road, 7, H);
        } else if (this.tier === 'brewery') {
            for (let y = road + 8; y < H; y += 24) for (let x = -pad; x < W + pad; x += 24) { box(c, x, y, 22, 22, 3); c.fill(); }
            for (const [x, r] of [[W * 0.2, 44], [W * 0.46, 36]]) {      // copper kettles
                const y = floor - 20;
                const cg = c.createLinearGradient(x - r, 0, x + r, 0); cg.addColorStop(0, '#8a4524'); cg.addColorStop(0.35, '#e09a5c'); cg.addColorStop(1, '#6f3419');
                c.globalAlpha = 0.6; c.fillStyle = cg;
                box(c, x - r, y - r * 1.5, r * 2, r * 1.5 + 20, 8); c.fill();
                c.beginPath(); c.arc(x, y - r * 1.5, r, Math.PI, TAU); c.fill();
                c.fillRect(x - 5, road, 10, y - r * 2.45 - road + 4); c.globalAlpha = 1;
            }
        } else {
            for (let x = -pad; x < W + pad; x += 22) c.fillRect(x, road, 2.5, H);
            c.strokeStyle = 'rgba(255,240,214,.22)'; c.lineWidth = 7;
            c.strokeRect(W * 0.08, road + 34, W * 0.48, floor - road - 34);
            c.beginPath(); c.moveTo(W * 0.08, road + 34); c.lineTo(W * 0.56, floor); c.moveTo(W * 0.56, road + 34); c.lineTo(W * 0.08, floor); c.stroke();
        }
        // lamplight
        const lg = c.createRadialGradient(W * 0.5, road + 10, 5, W * 0.5, road + 20, W * 0.7);
        lg.addColorStop(0, 'rgba(255,205,120,.34)'); lg.addColorStop(1, 'rgba(255,205,120,0)');
        c.fillStyle = lg; c.fillRect(-pad, road, W + pad * 2, H);
        c.fillStyle = L.floor; c.fillRect(-pad, floor, W + pad * 2, H - floor + pad);
        // the road, with a hatch in it
        c.fillStyle = '#17141f'; c.fillRect(-pad, road, W + pad * 2, 11);
        c.fillStyle = 'rgba(255,243,217,.5)'; for (let x = -pad; x < W + pad; x += 26) c.fillRect(x, road + 4.5, 12, 1.8);
        const hx = this.hatchX();
        c.fillStyle = L.floor; c.fillRect(hx - 24, road, 48, 13);
        c.fillStyle = '#f2a516'; c.fillRect(hx - 27, road, 3, 15); c.fillRect(hx + 24, road, 3, 15);
    }

    lorry(x, kegs, label, dim) {
        const c = this.c, y = this.road + 1, k = clamp(this.road / 100, 0.8, 1.15), L = LOOKS[this.tier];
        c.save(); c.translate(x, y); c.scale(k, k);
        c.globalAlpha = dim ? 0.9 : 1;
        c.fillStyle = '#fff3d9'; box(c, -24, -47, 64, 37, 5); c.fill();
        c.fillStyle = L.lorry; box(c, -46, -36, 21, 26, [8, 2, 2, 3]); c.fill();
        c.fillRect(-24, -17, 64, 4);
        c.fillStyle = '#bfe3ee'; box(c, -43, -32, 11, 10, 3); c.fill();
        c.fillStyle = '#ffd75e'; c.fillRect(-47, -17, 3, 5);
        c.fillStyle = '#2a2230'; c.fillRect(-46, -11, 86, 4);
        for (const wx of [-34, 8, 28]) {
            c.fillStyle = '#0d0b14'; c.beginPath(); c.arc(wx, -6, 7, 0, TAU); c.fill();
            c.fillStyle = '#b9b3c4'; c.beginPath(); c.arc(wx, -6, 2.8, 0, TAU); c.fill();
        }
        c.fillStyle = kegs ? '#2a150c' : 'rgba(42,21,12,.35)';
        c.font = '24px "Bowlby One", Impact, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(kegs, 8, -31);
        if (label) {
            c.font = '600 11.5px Barlow, sans-serif';
            const w = c.measureText(label).width + 12;
            c.fillStyle = 'rgba(13,11,20,.72)'; box(c, 6 - w / 2, -67, w, 16, 8); c.fill();
            c.fillStyle = '#fff3d9'; c.fillText(label, 6, -58.5);
        }
        c.restore();
    }

    people() {
        const { c, W, floor, now } = this, m = this.mood(), h = clamp((floor - this.road - 120) / 1.12, 56, 112);   // clear of the slip
        const i = ORDER.indexOf(this.tier);
        if (i === 0) {
            const overall = ['#d8442f', '#3f8fd0', '#f2a516'];         // student overalls, one colour per programme
            [[0.7, 0.86, 1], [0.93, 0.9, 2], [0.815, 1, 0]].forEach(([x, k, n]) =>
                person(c, W * x, floor + 2, h * k, { shirt: overall[n], legs: overall[n], mood: m, phase: n * 2.1, hair: ['#4b2b1a', '#d9a441', '#1f1a1a'][n] }, now));
            return;
        }
        const you = LOOKS[ORDER[i - 1]];
        person(c, W * 0.82, floor + 2, h * 1.12, { shirt: you.shirt, apron: you.apron, hat: you.hat, vest: i === 2 ? '#ffe45c' : null, mood: m, phase: 1 }, now);
    }

    draw() {
        const { c, W, H, dpr, now } = this;
        if (!W) return;
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        c.save();
        const woozy = this.calm ? 0 : clamp((this.ache - 8) / 70, 0, 1);
        this.wooze = lerp(this.wooze || 0, woozy, 0.03);
        if (this.wooze > 0.01) {
            c.translate(W / 2, H / 2);
            c.rotate(Math.sin(now * 0.9) * 0.018 * this.wooze);
            c.translate(-W / 2 + Math.sin(now * 0.7) * 5 * this.wooze, -H / 2);
        }
        c.drawImage(this.back, -this.pad, -this.pad, W + this.pad * 2, H + this.pad * 2);

        const d = this.size(), key = Math.round(d);
        if (!this.sprites.has(key)) this.sprites.set(key, kegSprite(key, dpr));
        const sp = this.sprites.get(key);
        this.people();
        for (const k of this.kegs) {
            if (this.now < k.t0 && k.how === 'fall') continue;
            const [x, y] = this.at(k);
            if (k.gone && k.dur && this.now - k.t0 >= k.dur) continue;
            c.drawImage(sp, x - d / 2, y - d / 2, d, d);
        }

        // lorries: one due next week, one being loaded as you pour
        const a = W * 0.43, b = W * 0.83;
        if (this.driving) {
            const t = clamp((now - this.driveT) / 0.3, 0, 1), out = clamp((now - this.driveT - 0.75) / 0.45, 0, 1);
            if (this.leaving) this.lorry(lerp(lerp(a, this.hatchX() + 14, inOut(t)), -80, out * out), this.leaving.kegs, '');
            const f = clamp((now - this.driveT - 0.6) / 0.6, 0, 1);
            this.lorry(lerp(b, a, inOut(f)), this.sent, '');
        } else {
            this.lorry(a, this.next, 'next week');
            this.lorry(b, this.pour, 'your order', true);
        }
        c.restore();
        if (this.wooze > 0.3) {                                        // seeing double
            c.save(); c.globalAlpha = 0.22 * this.wooze;
            c.drawImage(this.cv, 7 * this.wooze * Math.sin(now * 0.6), 0, W, H);
            c.restore();
        }
    }
}
