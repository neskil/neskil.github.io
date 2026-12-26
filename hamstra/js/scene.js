// The picture: a doll's-house cut through one link of the chain. The road runs
// along the top with the lorries on it, the store is underneath, and whoever
// is waiting for paper stands on the right. All canvas, no images.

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
    shop: { sky: ['#8fd3f0', '#d8f1f7'], wall: '#f7efe0', wall2: '#ecdfc6', floor: '#c9b48e', lorry: '#d7261e', bib: '#2f8f4e', hat: 'none' },
    warehouse: { sky: ['#58b7e8', '#bfe6f5'], wall: '#b9cbd6', wall2: '#a7bcc9', floor: '#6f8594', lorry: '#f26a1b', bib: '#f26a1b', hat: 'helmet' },
    mill: { sky: ['#6fb3dc', '#fbe3b0'], wall: '#cfe0cf', wall2: '#bdd2be', floor: '#7f9a84', lorry: '#2f6fb5', bib: '#2f6fb5', hat: 'cap' },
    forest: { sky: ['#ef7d57', '#ffd98a'], wall: '#a9713f', wall2: '#986236', floor: '#5a371c', lorry: '#2f7d46', bib: '#8c2f22', hat: 'beanie' },
};
const ORDER = ['shop', 'warehouse', 'mill', 'forest'];
const INK = '#231a12', FUR = '#e3a35c', PALE = '#fff1dc', PINK = '#f2a3a0';

function box(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }

/** One pack from the end: a toilet roll, or in the forest the log it will become. */
function rollSprite(size, dpr, log) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = Math.ceil(size * dpr);
    const c = cv.getContext('2d'), r = size / 2;
    c.scale(dpr, dpr);
    const disc = (rad, col) => { c.fillStyle = col; c.beginPath(); c.arc(r, r, rad, 0, TAU); c.fill(); };
    const ring = (rad, col, w) => { c.strokeStyle = col; c.lineWidth = Math.max(0.5, r * w); c.beginPath(); c.arc(r, r, rad, 0, TAU); c.stroke(); };
    if (log) {
        disc(r * 0.97, '#4a2c16'); disc(r * 0.8, '#efc88c');
        ring(r * 0.58, '#c08d4e', 0.07); ring(r * 0.36, '#c08d4e', 0.07); disc(r * 0.12, '#a87438');
        return cv;
    }
    disc(r * 0.97, '#a89b85'); disc(r * 0.9, '#fffefa');
    ring(r * 0.72, '#e2dacb', 0.06); ring(r * 0.55, '#e2dacb', 0.06);
    disc(r * 0.38, '#b98a5a'); disc(r * 0.27, '#5b3d24');
    return cv;
}

function hamster(c, x, y, h, o, t) {
    // o: { bib, hat, mood 0..3, phase, fur, scarf }
    const m = o.mood, fur = o.fur || FUR;
    const oval = (ox, oy, rx, ry, col, rot = 0) => { c.fillStyle = col; c.beginPath(); c.ellipse(ox, oy, rx, ry, rot, 0, TAU); c.fill(); };
    c.save();
    c.translate(x + (m > 2 ? Math.sin(t * 38 + o.phase) * 1.1 : 0), y);
    oval(0, 0, h * 0.33, h * 0.035, 'rgba(0,0,0,.2)');
    const hop = m > 1 ? Math.abs(Math.sin(t * 7 + o.phase)) * h * 0.035 : 0;
    c.translate(0, -hop + Math.sin(t * 2 + o.phase) * h * 0.006);
    oval(-h * 0.13, -h * 0.025, h * 0.1, h * 0.04, PINK); oval(h * 0.13, -h * 0.025, h * 0.1, h * 0.04, PINK);
    oval(0, -h * 0.25, h * 0.3, h * 0.25, fur);
    oval(0, -h * 0.21, h * 0.2, h * 0.19, PALE);
    if (o.bib) {
        c.fillStyle = o.bib; box(c, -h * 0.17, -h * 0.34, h * 0.34, h * 0.28, h * 0.05); c.fill();
        c.fillStyle = 'rgba(255,255,255,.35)'; c.fillRect(-h * 0.09, -h * 0.2, h * 0.18, h * 0.025);
    }
    // head
    const hy = -h * 0.63, r = h * 0.24;
    for (const s of [-1, 1]) { oval(s * r * 0.78, hy - r * 0.78, r * 0.36, r * 0.36, fur); oval(s * r * 0.78, hy - r * 0.78, r * 0.19, r * 0.19, PINK); }
    oval(0, hy, r * 1.12, r, fur);
    c.fillStyle = PALE; c.beginPath(); c.moveTo(0, hy - r); c.quadraticCurveTo(-r * 0.3, hy - r * 0.4, -r * 0.12, hy); c.lineTo(r * 0.12, hy); c.quadraticCurveTo(r * 0.3, hy - r * 0.4, 0, hy - r); c.fill();
    const puff = r * (0.34 + m * 0.1);                      // the crosser, the fuller the cheeks
    for (const s of [-1, 1]) oval(s * (r * 0.42 + puff * 0.5), hy + r * 0.38, puff * 1.1, puff, PALE);
    oval(0, hy + r * 0.38, r * 0.46, r * 0.42, PALE);
    if (o.scarf) { c.fillStyle = o.scarf; box(c, -r * 1.02, hy + r * 0.82, r * 2.04, r * 0.36, r * 0.17); c.fill(); box(c, r * 0.3, hy + r * 0.95, r * 0.38, r * 0.85, r * 0.1); c.fill(); }
    // paws: folded when calm, up and waving when cross
    c.strokeStyle = fur; c.lineWidth = h * 0.085; c.lineCap = 'round';
    for (const s of [-1, 1]) {
        const px = m > 1 ? s * h * 0.36 : s * h * 0.1, py = m > 1 ? -h * 0.55 + Math.sin(t * 9 + o.phase + s) * h * 0.05 : -h * 0.3;
        c.beginPath(); c.moveTo(s * h * 0.24, -h * 0.36); c.lineTo(px, py); c.stroke();
        oval(px, py, h * 0.048, h * 0.048, PINK);
    }
    if (o.hat === 'helmet') { c.fillStyle = '#ffd23f'; c.beginPath(); c.ellipse(0, hy - r * 0.55, r * 0.85, r * 0.72, 0, Math.PI, TAU); c.fill(); box(c, -r * 1.05, hy - r * 0.62, r * 2.1, r * 0.2, r * 0.1); c.fill(); }
    if (o.hat === 'cap') { c.fillStyle = '#2f6fb5'; c.beginPath(); c.ellipse(0, hy - r * 0.55, r * 0.8, r * 0.6, 0, Math.PI, TAU); c.fill(); box(c, -r * 1.25, hy - r * 0.64, r * 1.5, r * 0.18, r * 0.09); c.fill(); }
    if (o.hat === 'beanie') { c.fillStyle = '#d7261e'; c.beginPath(); c.ellipse(0, hy - r * 0.5, r * 0.88, r * 0.78, 0, Math.PI, TAU); c.fill(); c.fillStyle = '#fff'; box(c, -r * 0.98, hy - r * 0.66, r * 1.96, r * 0.27, r * 0.12); c.fill(); }
    // face
    c.fillStyle = c.strokeStyle = INK; c.lineWidth = Math.max(1.2, r * 0.1);
    const blink = Math.sin(t * 0.9 + o.phase * 3) > 0.985 ? 0.15 : 1;
    for (const s of [-1, 1]) {
        oval(s * r * 0.44, hy - r * 0.08, r * 0.15, r * 0.18 * blink, INK);
        if (blink === 1) oval(s * r * 0.44 + r * 0.05, hy - r * 0.14, r * 0.05, r * 0.05, '#fff');
        if (m > 1) { c.beginPath(); c.moveTo(s * r * 0.2, hy - r * 0.28); c.lineTo(s * r * 0.66, hy - r * 0.46); c.stroke(); }
    }
    oval(0, hy + r * 0.2, r * 0.13, r * 0.09, '#e0706c');
    if (m > 1) { oval(0, hy + r * 0.52, r * 0.17, r * (0.15 + 0.07 * Math.sin(t * 14)), '#7a2a22'); c.fillStyle = '#fff'; c.fillRect(-r * 0.07, hy + r * 0.38, r * 0.14, r * 0.12); }
    else { c.beginPath(); c.moveTo(-r * 0.2, hy + r * 0.36); c.quadraticCurveTo(-r * 0.1, hy + r * (m ? 0.42 : 0.5), 0, hy + r * 0.34); c.quadraticCurveTo(r * 0.1, hy + r * (m ? 0.42 : 0.5), r * 0.2, hy + r * 0.36); c.stroke(); }
    c.restore();
}

export class Scene {
    constructor(canvas) {
        this.cv = canvas;
        this.c = canvas.getContext('2d');
        this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
        this.tier = 'shop';
        this.packs = [];
        this.loading = 0; this.next = 0;      // the lorry being loaded, the one due next week
        this.owed = 0; this.asked = 1; this.panic = 0;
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

    setTier(id) { this.tier = id; this.sprites.clear(); this.paintBack(); }

    /** Jump straight to a state, no animation. */
    show(s) {
        this.jobs.length = 0; this.speed = 1; this.drive = 0; this.leaving = null;
        this.packs = Array.from({ length: Math.min(MAX_DRAWN, s.stock) }, () => ({}));
        this.next = s.lorries[0] || 0;
        this.owed = s.owed; this.asked = s.asked; this.panic = s.weekPanic;
        this.layout(true);
        this.draw();
    }

    // ── Store layout: packs lie in rows, each row in the dips of the one below ──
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
        const stay = this.packs.filter(k => !k.gone), { d, out } = this.slots(stay.length);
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
        this.leaving = { packs: this.next, t0: this.now };
        const coming = this.next;
        this.driveT = this.now; this.driving = true;
        this.after(0.3, () => {
            this.leaving.packs = 0;
            const before = this.packs.length, add = Math.min(coming, MAX_DRAWN - before);
            for (let i = 0; i < add; i++) this.packs.push({});
            const { d, out } = this.slots(this.packs.length);
            this.d0 = this.size(); this.d1 = d; this.dT = this.now;
            this.packs.forEach((k, i) => {
                if (i < before) { const a = this.at(k); Object.assign(k, { fx: a[0], fy: a[1], x: out[i][0], y: out[i][1], t0: this.now, dur: 0.3, how: 'slide' }); return; }
                Object.assign(k, { fx: this.hatchX(), fy: this.road - 14, x: out[i][0], y: out[i][1], t0: this.now + (i - before) * Math.min(0.045, 0.4 / add), dur: 0.5, how: 'fall' });
            });
            on.drop(coming);
        });
        const wait = coming ? 1.0 : 0.6;
        this.after(wait, () => { this.asked = s.asked; on.ask(); });
        this.after(wait + 0.3, () => {
            const live = this.packs.filter(k => !k.gone);
            const go = Math.max(0, live.length - Math.min(MAX_DRAWN, s.stock));
            live.slice(live.length - go).reverse().forEach((k, i) => {
                const a = this.at(k);
                Object.assign(k, { gone: true, fx: a[0], fy: a[1], x: this.W * 0.84, y: this.floor - 24, t0: this.now + i * Math.min(0.05, 0.35 / go), dur: 0.42, how: 'roll' });
            });
            on.serve(s.served);
        });
        this.after(wait + 0.95, () => {
            this.packs = this.packs.filter(k => !k.gone);
            while (this.packs.length < Math.min(MAX_DRAWN, s.stock)) this.packs.push({});
            this.layout(false);
            this.owed = s.owed; this.panic = s.weekPanic;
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
        const pad = this.pad = 2;
        cv.width = (W + pad * 2) * this.dpr; cv.height = (H + pad * 2) * this.dpr;
        const c = cv.getContext('2d');
        c.scale(this.dpr, this.dpr); c.translate(pad, pad);
        const g = c.createLinearGradient(0, 0, 0, road);
        g.addColorStop(0, L.sky[0]); g.addColorStop(1, L.sky[1]);
        c.fillStyle = g; c.fillRect(-pad, -pad, W + pad * 2, road + pad);
        let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
        const oval = (x, y, rx, ry, col) => { c.fillStyle = col; c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, TAU); c.fill(); };
        const low = this.tier === 'forest', sx = { shop: 0.12, warehouse: 0.3, mill: 0.62, forest: 0.62 }[this.tier] * W, sy = low ? road - 26 : this.tier === 'mill' ? 36 : 24;
        oval(sx, sy, low ? 36 : 22, low ? 36 : 22, 'rgba(255,250,215,.45)'); oval(sx, sy, low ? 24 : 14, low ? 24 : 14, '#fff6c9');
        for (let i = 0; i < 4; i++) { const x = W * (0.1 + i * 0.29 + rnd() * 0.08), y = 12 + rnd() * road * 0.25; c.globalAlpha = low ? 0.35 : 0.85; for (const [dx, k] of [[-13, 0.7], [0, 1], [14, 0.75]]) oval(x + dx, y, 13 * k, 8 * k, '#fff'); c.globalAlpha = 1; }
        const tree = (x, h, col) => { c.fillStyle = '#5a371c'; c.fillRect(x - 2, road - h * 0.2, 4, h * 0.2); c.fillStyle = col; for (const [y, w] of [[0.1, 0.27], [0.36, 0.21], [0.6, 0.15]]) { c.beginPath(); c.moveTo(x - h * w, road - h * y); c.lineTo(x, road - h * (y + 0.42)); c.lineTo(x + h * w, road - h * y); c.fill(); } };
        if (low) {
            for (let x = -pad; x < W + pad; x += 17) tree(x + rnd() * 8, 38 + rnd() * 22, '#3f6b4a');
            for (let x = -pad; x < W + pad; x += 34) tree(x + rnd() * 14, 46 + rnd() * 30, '#23492f');
        } else if (this.tier === 'mill') {
            for (let x = -pad; x < W + pad; x += 24) tree(x + rnd() * 10, 24 + rnd() * 16, '#7fae86');
            c.fillStyle = '#b5564a'; c.fillRect(W * 0.18, road - 42, 92, 42); c.fillRect(W * 0.18 + 66, road - 84, 14, 60);
            c.fillStyle = '#fff'; c.fillRect(W * 0.18 + 66, road - 78, 14, 7);
            for (let i = 0; i < 4; i++) oval(W * 0.18 + 78 + i * 13, road - 90 - i * 5, 7 + i * 3, 5 + i * 2.2, 'rgba(255,255,255,.75)');
            c.fillStyle = '#fbe3b0'; for (let i = 0; i < 4; i++) c.fillRect(W * 0.18 + 8 + i * 15, road - 32, 9, 11);
        } else {
            const paint = this.tier === 'shop' ? ['#e8776a', '#f3c15f', '#7fb7a6', '#d99ab0', '#8fa9d6'] : ['#9fb4c0', '#8ea6b4', '#aebfca'];
            for (let x = -pad, i = 0; x < W + pad; i++) {
                const w = 26 + rnd() * 26, h = 22 + rnd() * 30;
                c.fillStyle = paint[i % paint.length]; c.fillRect(x, road - h, w, h);
                if (this.tier === 'shop') { c.fillStyle = '#8a4a3a'; c.beginPath(); c.moveTo(x - 2, road - h); c.lineTo(x + w / 2, road - h - 13); c.lineTo(x + w + 2, road - h); c.fill(); }
                c.fillStyle = 'rgba(255,255,255,.75)'; for (let k = 6; k < w - 8; k += 11) c.fillRect(x + k, road - h + 8, 6, 8);
                x += w + 2;
            }
        }
        // the store under the road
        c.fillStyle = L.wall; c.fillRect(-pad, road, W + pad * 2, H - road + pad);
        c.fillStyle = L.wall2;
        if (this.tier === 'shop') {                       // shelves, already looking thin
            for (let y = road + 12; y < floor - 8; y += 18) for (let x = -pad; x < W + pad; x += 18) if ((Math.round((x + pad) / 18) + Math.round((y - road) / 18)) % 2) c.fillRect(x, y, 18, 18);
            for (let k = 1; k < 4; k++) {
                const y = road + 30 + (floor - road - 30) * k / 3.4;
                c.fillStyle = '#c99a5b'; c.fillRect(8, y, W * 0.57, 5);
                for (let x = 16; x < W * 0.53; x += 15) if (rnd() < 0.32) { c.globalAlpha = 0.5; c.fillStyle = ['#e8776a', '#7fb7a6', '#f3c15f'][Math.floor(rnd() * 3)]; box(c, x, y - 15, 10, 15, 2); c.fill(); c.globalAlpha = 1; }
            }
        } else if (this.tier === 'warehouse') {
            for (let x = -pad; x < W + pad; x += 16) c.fillRect(x, road, 7, H);
            c.strokeStyle = '#2f6fb5'; c.lineWidth = 5; c.globalAlpha = 0.45;
            for (const x of [10, W * 0.3, W * 0.59]) { c.beginPath(); c.moveTo(x, road + 30); c.lineTo(x, floor); c.stroke(); }
            c.strokeStyle = '#f26a1b'; for (let k = 1; k < 4; k++) { const y = road + 20 + (floor - road - 20) * k / 3.6; c.beginPath(); c.moveTo(8, y); c.lineTo(W * 0.59, y); c.stroke(); }
            c.globalAlpha = 1;
        } else if (this.tier === 'mill') {                // the paper machine
            for (let y = road + 8; y < H; y += 24) for (let x = -pad; x < W + pad; x += 24) { box(c, x, y, 22, 22, 3); c.fill(); }
            c.globalAlpha = 0.6;
            const y0 = road + (floor - road) * 0.42, rolls = [0.1, 0.25, 0.4, 0.54].map((k, i) => [W * k, y0 + (i % 2 ? 26 : -12)]);
            c.strokeStyle = '#fff'; c.lineWidth = 6; c.lineJoin = 'round'; c.beginPath(); c.moveTo(-pad, y0 - 30); for (const [x, y] of rolls) c.lineTo(x, y); c.lineTo(W * 0.6, y0 + 60); c.stroke();
            for (const [x, y] of rolls) { oval(x, y, 21, 21, '#7f98a6'); oval(x, y, 15, 15, '#a9bfca'); oval(x, y, 4, 4, '#55707f'); }
            c.globalAlpha = 1;
        } else {
            for (let y = road + 14; y < H; y += 22) { c.fillRect(-pad, y, W + pad * 2, 3); }
            c.strokeStyle = 'rgba(255,240,214,.28)'; c.lineWidth = 7;
            c.strokeRect(W * 0.08, road + 34, W * 0.48, floor - road - 34);
            c.beginPath(); c.moveTo(W * 0.08, road + 34); c.lineTo(W * 0.56, floor); c.moveTo(W * 0.56, road + 34); c.lineTo(W * 0.08, floor); c.stroke();
        }
        c.fillStyle = L.floor; c.fillRect(-pad, floor, W + pad * 2, H - floor + pad);
        // the road, with a hatch in it
        c.fillStyle = '#4b4a52'; c.fillRect(-pad, road, W + pad * 2, 11);
        c.fillStyle = 'rgba(255,255,255,.8)'; for (let x = -pad; x < W + pad; x += 26) c.fillRect(x, road + 4.5, 12, 1.8);
        const hx = this.hatchX();
        c.fillStyle = L.floor; c.fillRect(hx - 24, road, 48, 13);
        c.fillStyle = '#d7261e'; c.fillRect(hx - 27, road, 3, 15); c.fillRect(hx + 24, road, 3, 15);
    }

    lorry(x, packs, label, dim) {
        const c = this.c, y = this.road + 1, k = clamp(this.road / 100, 0.8, 1.15), L = LOOKS[this.tier];
        c.save(); c.translate(x, y); c.scale(k, k);
        c.globalAlpha = dim ? 0.9 : 1;
        c.fillStyle = '#fffdf6'; box(c, -24, -47, 64, 37, 5); c.fill();
        c.fillStyle = L.lorry; box(c, -46, -36, 21, 26, [8, 2, 2, 3]); c.fill();
        c.fillRect(-24, -17, 64, 4);
        c.fillStyle = '#bfe3ee'; box(c, -43, -32, 11, 10, 3); c.fill();
        c.fillStyle = '#ffd75e'; c.fillRect(-47, -17, 3, 5);
        c.fillStyle = '#2a2230'; c.fillRect(-46, -11, 86, 4);
        for (const wx of [-34, 8, 28]) {
            c.fillStyle = '#0d0b14'; c.beginPath(); c.arc(wx, -6, 7, 0, TAU); c.fill();
            c.fillStyle = '#b9b3c4'; c.beginPath(); c.arc(wx, -6, 2.8, 0, TAU); c.fill();
        }
        c.fillStyle = packs ? INK : 'rgba(35,26,18,.35)';
        c.font = '26px "Titan One", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
        c.fillText(packs, 8, -31);
        if (label) {
            c.font = '600 11.5px Barlow, sans-serif';
            const w = c.measureText(label).width + 12;
            c.fillStyle = 'rgba(35,26,18,.85)'; box(c, 6 - w / 2, -67, w, 16, 8); c.fill();
            c.fillStyle = '#fffdf6'; c.fillText(label, 6, -58.5);
        }
        c.restore();
    }

    people() {
        const { c, W, floor, now } = this, m = this.mood(), h = clamp((floor - this.road - 120) / 1.12, 56, 112);   // clear of the slip
        const i = ORDER.indexOf(this.tier);
        if (i === 0) {
            const fur = [FUR, '#b98a6a', '#f0d2a0'], scarf = ['#d7261e', '#2f6fb5', '#8a4aa0'];
            [[0.7, 0.84, 1], [0.93, 0.88, 2], [0.815, 1, 0]].forEach(([x, k, n]) =>
                hamster(c, W * x, floor + 2, h * k, { fur: fur[n], scarf: scarf[n], mood: m, phase: n * 2.1 }, now));
            return;
        }
        const you = LOOKS[ORDER[i - 1]];
        hamster(c, W * 0.82, floor + 2, h * 1.12, { bib: you.bib, hat: you.hat, mood: m, phase: 1 }, now);
    }

    draw() {
        const { c, W, H, dpr, now } = this;
        if (!W) return;
        c.setTransform(dpr, 0, 0, dpr, 0, 0);
        c.save();
        this.fuss = lerp(this.fuss || 0, this.calm ? 0 : clamp((this.panic - 8) / 70, 0, 1), 0.03);
        c.drawImage(this.back, -this.pad, -this.pad, W + this.pad * 2, H + this.pad * 2);

        const d = this.size(), key = Math.round(d);
        if (!this.sprites.has(key)) this.sprites.set(key, rollSprite(key, dpr, this.tier === 'forest'));
        const sp = this.sprites.get(key);
        this.people();
        for (const k of this.packs) {
            if (this.now < k.t0 && k.how === 'fall') continue;
            const [x, y] = this.at(k);
            if (k.gone && k.dur && this.now - k.t0 >= k.dur) continue;
            c.drawImage(sp, x - d / 2, y - d / 2, d, d);
        }

        // lorries: one due next week, one being loaded as you pour
        const a = W * 0.43, b = W * 0.83;
        if (this.driving) {
            const t = clamp((now - this.driveT) / 0.3, 0, 1), out = clamp((now - this.driveT - 0.75) / 0.45, 0, 1);
            if (this.leaving) this.lorry(lerp(lerp(a, this.hatchX() + 14, inOut(t)), -80, out * out), this.leaving.packs, '');
            const f = clamp((now - this.driveT - 0.6) / 0.6, 0, 1);
            this.lorry(lerp(b, a, inOut(f)), this.sent, '');
        } else {
            this.lorry(a, this.next, 'next week');
            this.lorry(b, this.loading, 'your order', true);
        }
        c.restore();
        // panic: torn-off sheets in the air, more of them the worse it gets
        const sheets = Math.round(this.fuss * 16);
        for (let i = 0; i < sheets; i++) {
            const v = 26 + (i * 37 % 23), y = (now * v + i * 97) % (H + 30) - 15, x = (i * 83.7 % W) + Math.sin(now * 1.4 + i) * 16;
            c.save(); c.translate(x, y); c.rotate(Math.sin(now * 1.8 + i * 2) * 0.7); c.scale(1, 0.55 + 0.45 * Math.cos(now * 2.3 + i));
            c.fillStyle = '#fffefa'; c.strokeStyle = 'rgba(35,26,18,.28)'; c.lineWidth = 1;
            c.beginPath(); c.rect(-7, -6, 14, 12); c.fill(); c.stroke(); c.restore();
        }
    }
}
