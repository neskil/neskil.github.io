// Hole Through the Earth: the screens, the finger, the labels and the clock.
import * as G from './geo.js';
import { createAim, viewFromAim } from './aim.js';
import { createView } from './view.js';

const $ = id => document.getElementById(id);
const params = new URLSearchParams(location.search);
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const store = {
    get(k) { try { return JSON.parse(localStorage.getItem('hole.' + k)); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem('hole.' + k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
};
const now = () => params.has('t') ? new Date(params.get('t')) : new Date();
const km = x => Math.round(x).toLocaleString('en-US') + ' km';
const lerp = (a, b, k) => a + (b - a) * k;
const smooth = x => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };

const glc = $('gl'), ink = $('ink'), pen = ink.getContext('2d');
let view = null;
try { view = createView(glc); } catch (e) { console.error(e); }

let origin = store.get('home');
if (!origin || !Number.isFinite(origin.lat)) origin = G.guessHome(Intl.DateTimeFormat().resolvedOptions().timeZone);
const S = {
    mode: 'intro', home: origin, basis: null, open: 0, openTo: 0, zoom: 1, zoomTo: 1, mark: null, guess: null,
    fall: null, flash: 0, heat: 0, game: null, spot: null, camera: false,
};
const aim = createAim({ onSource });

function setHome(p) {
    S.home = p;
    S.basis = G.basisAt(p.lat, p.lon);
    aim.state.decl = G.declination(p.lat, p.lon);
    $('where-name').textContent = p.name;
    S.spot = null;
}
setHome(origin);

// ── Screens ──
let layoutDirty = true;
function show(mode) {
    S.mode = mode;
    document.body.dataset.mode = mode;
    $('toast').classList.remove('on');
    for (const f of document.querySelectorAll('.face')) f.hidden = f.dataset.face !== mode;
    $('where').disabled = $('settings').disabled = mode === 'fall';
    layoutDirty = true;
}
let toastTimer = 0;
function toast(text, ms = 4200) {
    $('toast').textContent = text;
    $('toast').classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => $('toast').classList.remove('on'), ms);
}
let told = false;
function onSource(s) {
    $('motion').checked = s === 'motion';
    if (told || S.mode === 'intro' || (S.linked && s !== 'refused')) return;
    told = true;
    if (s === 'motion') {
        if (aim.state.relative) toast('This phone gives no compass direction, so drag sideways to set north.', 7000);
    } else if (s === 'refused' && navigator.maxTouchPoints > 0 && !S.linked) toast('Motion is switched off, so drag to look around.');
    else if (!S.linked) toast('Drag to look around. On a phone, you aim by moving it.');
}

const box = { w: 0, h: 0, k: 1, c: [0, 0], ax: [1, 1], focal: 1 };
let quality = 2;
function layout() {
    layoutDirty = false;
    const w = innerWidth, h = innerHeight, panel = $('panel').getBoundingClientRect();
    const side = panel.top < 10 && panel.left > 10;
    const top = side ? 6 : $('where').getBoundingClientRect().bottom + 6;
    const right = side ? panel.left : w, bottom = side ? h - 6 : panel.top - 8;
    box.w = w; box.h = h;
    box.to = { c: [right / 2, (top + bottom) / 2], ax: [Math.min(right / 2 - 6, (bottom - top) * .95), Math.max(60, (bottom - top) / 2)] };
    const d = Math.min(devicePixelRatio || 1, 3);
    box.k = Math.min(d, quality);
    glc.width = Math.round(w * box.k); glc.height = Math.round(h * box.k);
    ink.width = Math.round(w * d); ink.height = Math.round(h * d);
    box.d = d;
}
addEventListener('resize', () => { layoutDirty = true; });
if (window.ResizeObserver) new ResizeObserver(() => { layoutDirty = true; }).observe($('panel'));

// ── Opening ──
$('open').onclick = async () => {
    show('look');
    S.openTo = 1;
    S.open = .62;
    if (navigator.vibrate) navigator.vibrate([30, 60, 50, 40, 90]);
    const linked = S.linked;
    if (linked) { S.mark = linked; toast('Someone dug through to ' + linked.name + '. Follow the arrow.', 6000); aim.lookAt(...towards(linked)); }
    await aim.start();
};
function towards(p) { const a = G.aimAt(S.home, p); return [a.az, a.dip]; }

const link = /^#to=(-?[\d.]+),(-?[\d.]+)$/.exec(location.hash);
if (link && Math.abs(+link[1]) <= 90 && Math.abs(+link[2]) <= 180) {
    const p = { lat: +link[1], lon: +link[2] }, d = G.describe(p, now());
    S.linked = { ...p, name: spotName(d) };
    $('intro-text').textContent = 'Someone looked through their floor and found ' + S.linked.name + '. It is under yours too. Hold the phone like a tray, screen up.';
}
function spotName(d) {
    if (d.near.km < 60) return d.near.city.name;
    const t = d.title;
    return d.land ? t : 'the ' + t;
}

// ── Looking: what is at the end of the line ──
let lastText = 0, weatherKey = '', weatherSince = 0;
const weather = new Map();
const WORDS = [[0, 'clear'], [2, 'some cloud'], [3, 'overcast'], [48, 'fog'], [57, 'drizzle'], [67, 'rain'], [77, 'snow'], [82, 'showers'], [86, 'snow showers'], [99, 'thunder']];
function readout(t) {
    if (S.mode !== 'look' || t - lastText < 90) return;
    lastText = t;
    const { az, dip } = aim.state;
    const p = G.through(S.home, az, dip);
    S.spot = p;
    $('fall').disabled = !p || dip < 1;
    if (!p) {
        set('aim', 'Looking ' + G.compass(az)); set('place', 'That way is sky');
        set('near', 'Point at the floor. The world is down there.'); set('now', ''); set('core', '');
        return;
    }
    const d = G.describe(p, now());
    set('aim', `Looking ${G.compass(az)}, ${Math.round(dip)}° down, ${km(p.km)} through`);
    set('place', d.title);
    set('near', d.near.km < 30 ? `At ${d.near.city.name}` : `${km(d.near.km)} from ${d.near.city.name}`);
    const key = Math.round(p.lat) + ',' + Math.round(p.lon);
    if (key !== weatherKey) { weatherKey = key; weatherSince = t; }
    else if (t - weatherSince > 900 && !weather.has(key)) fetchWeather(key);
    const w = weather.get(key);
    set('now', `${d.clock.text}${d.clock.solar ? ' by the sun' : ''}, ${d.light}${w ? `, ${w}` : ''}`);
    const parts = G.layersAlong(dip), all = parts.reduce((s, x) => s + x.km, 0);
    set('core', parts.map(x => `<i class="${x.id}" style="width:${(x.km / all * 100).toFixed(1)}%"></i>`).join(''), true);
}
const shown = {};
function set(id, text, html) {
    if (shown[id] === text) return;
    shown[id] = text;
    if (html || text === '') $(id).innerHTML = text; else $(id).textContent = text;
}
async function fetchWeather(key) {
    weather.set(key, '');
    const [lat, lon] = key.split(',');
    try {
        const r = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code`);
        const c = (await r.json()).current;
        if (Number.isFinite(c.temperature_2m)) weather.set(key, `${Math.round(c.temperature_2m)}°, ${(WORDS.find(x => c.weather_code <= x[0]) || WORDS[1])[1]}`);
    } catch (e) { /* offline: the line simply goes without it */ }
}

// ── Falling through ──
$('fall').onclick = () => {
    if (!S.spot) return;
    const { az, dip } = aim.state, to = S.spot, d = G.describe(to, now());
    S.fall = { t: 0, len: calm ? 2.5 : 9, from: S.home, to: { ...to, name: spotName(d), title: d.title }, dip, dir: G.localToEarth(S.basis, G.dirOf(az, dip)), chord: to.km / G.R_KM };
    S.mark = null; S.guess = null;
    aim.cancelLook();
    show('fall');
    if (navigator.vibrate) navigator.vibrate(60);
};
function stepFall(dt) {
    const f = S.fall;
    if (!f) return S.basis.up;
    f.t += dt / f.len;
    const x = Math.min(1, f.t), s = (1 - Math.cos(Math.PI * x)) / 2;   // a real fall's timing, sped up
    const eye = S.basis.up.map((u, i) => u + f.dir[i] * f.chord * s);
    const r = Math.min(6371, Math.hypot(...eye) * G.R_KM);
    S.heat = smooth((6371 - r) / 900) * smooth(x * 6) * smooth((1 - x) * 6);
    S.openTo = 1; S.open = Math.max(S.open, 1 + smooth(x * 5) * .9 * smooth((1 - x) * 8));
    S.flash = smooth((x - .93) / .07);
    const layer = r < 1221 ? 'Inner core' : r < 3480 ? 'Outer core' : r < 6346 ? 'Mantle' : 'Crust';
    set('fall-layer', layer);
    set('fall-depth', km(6371 - r) + ' deep');
    set('fall-time', `${Math.round(x * 40)} minutes into a fall of about 40`);
    if (x >= 1) {
        S.fall = null; S.heat = 0; S.open = 0; S.openTo = 1;
        const back = f.from.guest ? { ...f.from } : { ...f.from, name: f.from.name };
        setHome({ lat: f.to.lat, lon: f.to.lon, name: f.to.title, guest: true });
        S.mark = back;
        show('look');
        aim.lookAt(...towards(back));
        toast(`You came out in ${f.to.name}. The arrow points back through to ${back.name}.`, 7000);
        if (navigator.vibrate) navigator.vibrate([40, 40, 40]);
    }
    return S.fall ? eye : S.basis.up;
}

// ── Finding a place ──
function lister(input, list, pick, empty) {
    const draw = () => {
        const q = input.value;
        const hits = q.trim() ? G.searchCities(q, 7) : empty();
        list.replaceChildren(...hits.map(c => {
            const li = document.createElement('li'), b = document.createElement('button'), n = document.createElement('b'), s = document.createElement('span');
            b.type = 'button'; n.textContent = c.name; s.textContent = c.note || c.country || '';
            b.append(n, s); b.onclick = () => pick(c); li.append(b);
            return li;
        }));
        if (!hits.length) { const li = document.createElement('li'); li.textContent = 'No city by that name here.'; list.append(li); }
    };
    input.oninput = draw;
    return () => { input.value = ''; draw(); };
}
const fillFind = lister($('find-q'), $('find-list'), c => {
    $('sheet-find').close();
    S.mark = { lat: c.lat, lon: c.lon, name: c.name };
    S.zoomTo = 1;
    if (aim.state.source === 'motion') toast('Follow the arrow to ' + c.name + '.');
    else aim.lookAt(...towards(c));
}, () => [
    ...(S.home.guest ? [{ ...origin, note: 'Where you started' }] : []),
    ...['Tokyo', 'New York', 'Sydney', 'Cape Town', 'Rio de Janeiro'].map(n => G.TARGETS.find(c => c.name === n)).filter(c => c && G.groundKm(c, S.home) > 500),
]);
$('find').onclick = () => { fillFind(); $('sheet-find').showModal(); };

// ── Where the floor is ──
function moveTo(p, keep) {
    origin = p;
    if (keep) store.set('home', p);
    setHome(p);
    S.mark = null;
    $('sheet-where').close();
    if (S.mode === 'guess' || S.mode === 'result' || S.mode === 'score') stopGame();
}
const fillWhere = lister($('where-q'), $('where-list'), c => moveTo({ name: c.name, lat: c.lat, lon: c.lon }, true),
    () => S.home.guest ? [{ ...origin, note: 'Go back home' }] : []);
$('where').onclick = () => {
    fillWhere();
    $('where-text').textContent = S.home.guest ? `You fell through to here: ${S.home.name}.`
        : S.home.guessed ? `Your clock suggests ${S.home.name}. A few kilometres make no difference, a few hundred do.` : `Your floor is in ${S.home.name}.`;
    $('sheet-where').showModal();
};
$('gps').onclick = () => {
    if (!navigator.geolocation) return toast('This browser has no position to give. Pick a city instead.');
    $('gps').disabled = true;
    navigator.geolocation.getCurrentPosition(r => {
        $('gps').disabled = false;
        // A hundredth of a degree is plenty, and all that is remembered.
        const p = { lat: +r.coords.latitude.toFixed(2), lon: +r.coords.longitude.toFixed(2) };
        const near = G.nearestCity(p);
        moveTo({ ...p, name: near.km < 40 ? near.city.name : 'Your floor' }, true);
    }, () => { $('gps').disabled = false; $('gps-note').textContent = 'The phone would not say where it is. Pick a city instead.'; }, { timeout: 10000, maximumAge: 600000 });
};

// ── Settings ──
$('settings').onclick = () => {
    $('motion').checked = aim.state.source === 'motion';
    $('motion').disabled = !aim.hasMotion();
    $('motion-note').textContent = aim.hasMotion() ? 'Off means you drag with a finger instead.' : 'No motion sensor has answered in this browser, so drag instead.';
    $('nudge').textContent = Math.round(aim.state.nudge) + '°';
    $('use-camera').checked = S.camera;
    $('sheet-settings').showModal();
};
$('motion').onchange = e => { told = true; aim.setSource(e.target.checked ? 'motion' : 'drag'); };
$('nudge').onclick = () => { aim.state.nudge = 0; $('nudge').textContent = '0°'; };
let stream = null;
async function setCamera(on) {
    const v = $('camera');
    if (!on) {
        if (stream) for (const t of stream.getTracks()) t.stop();
        stream = null; S.camera = false; v.hidden = true; v.srcObject = null;
        return;
    }
    try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        v.srcObject = stream; v.hidden = false;
        await v.play();
        S.camera = true;
    } catch (e) {
        await setCamera(false);
        $('use-camera').checked = false;
        $('camera-note').textContent = 'The camera did not start, so you keep the drawn floor.';
    }
}
$('use-camera').onchange = e => setCamera(e.target.checked);
for (const d of document.querySelectorAll('dialog')) d.addEventListener('click', e => { if (e.target === d) d.close(); });

// ── Sharing ──
async function send(text, url) {
    try {
        if (navigator.share) return await navigator.share({ text, url });
        await navigator.clipboard.writeText(text + ' ' + url);
        toast('Copied. Paste it to someone.');
    } catch (e) { if (e.name !== 'AbortError') toast(url, 9000); }
}
const base = () => location.origin + location.pathname;
$('share').onclick = () => {
    if (!S.spot) return toast('Point at the floor first.');
    const d = G.describe(S.spot, now());
    send(`Straight through my floor is ${spotName(d)}. It's under yours too:`, `${base()}#to=${S.spot.lat.toFixed(1)},${S.spot.lon.toFixed(1)}`);
};

// ── The game ──
function startGame(seed) {
    S.game = { places: G.deal(S.home, seed), i: 0, out: [] };
    S.mark = null; S.guess = null; S.zoomTo = 1;
    nextRound();
}
function nextRound() {
    const g = S.game;
    S.openTo = 0; S.mark = null; S.guess = null;
    set('round', `Place ${g.i + 1} of ${g.places.length}`);
    set('target', g.places[g.i].name);
    show('guess');
}
function stopGame() { S.game = null; S.guess = null; S.mark = null; S.openTo = 1; show('look'); }
$('play').onclick = () => {
    const today = G.daySeed(now());
    const first = store.get('played') !== today;
    startGame(first ? today : (Math.random() * 1e9) | 0);
};
$('quit').onclick = stopGame;
$('done').onclick = stopGame;
$('again').onclick = () => startGame((Math.random() * 1e9) | 0);
$('dig').onclick = () => {
    const g = S.game, place = g.places[g.i], { az, dip } = aim.state;
    const hit = G.through(S.home, az, dip);
    if (!hit) return;
    const deg = G.angleBetween({ az, dip }, G.aimAt(S.home, place)), miss = G.groundKm(hit, place);
    g.out.push({ name: place.name, deg, miss });
    S.guess = { ...hit, name: 'You dug here' };
    S.mark = { lat: place.lat, lon: place.lon, name: place.name };
    S.openTo = 1;
    if (navigator.vibrate) navigator.vibrate([20, 40, 60]);
    set('res-word', G.verdict(deg));
    set('res-km', km(miss) + ' off');
    const d = G.describe(hit, now());
    set('res-text', `You came out in ${spotName(d)}. ${place.name} was ${Math.round(deg)}° away, and the arrow shows which way.`);
    $('next').textContent = g.i + 1 < g.places.length ? 'Next place' : 'See the total';
    show('result');
    if (aim.state.source !== 'motion') setTimeout(() => { if (S.mode === 'result') aim.lookAt(...towards(place)); }, 1300);
};
$('next').onclick = () => {
    const g = S.game;
    if (++g.i < g.places.length) return nextRound();
    const mean = g.out.reduce((s, x) => s + x.deg, 0) / g.out.length;
    const best = store.get('best');
    store.set('played', G.daySeed(now()));
    const record = !Number.isFinite(best) || mean < best;
    if (record) store.set('best', Math.round(mean * 10) / 10);
    set('score-word', record && Number.isFinite(best) ? 'Your best yet' : Number.isFinite(best) ? `Your best is ${Math.round(best)}°` : G.verdict(mean));
    set('score-deg', `${Math.round(mean)}° off on average`);
    $('tally').replaceChildren(...g.out.map(x => {
        const li = document.createElement('li'), a = document.createElement('span'), b = document.createElement('span');
        a.textContent = x.name; b.textContent = `${Math.round(x.deg)}°, ${km(x.miss)}`;
        li.append(a, b);
        return li;
    }));
    S.mark = null; S.guess = null;
    show('score');
};
$('score-share').onclick = () => {
    const o = S.game.out, mean = o.reduce((s, x) => s + x.deg, 0) / o.length;
    send(`I pointed through the floor at ${o.map(x => x.name).join(', ')} and was ${Math.round(mean)}° off on average. Try it:`, base());
};

// ── Finger: one drags, two zoom ──
const fingers = new Map();
let pinch = 0;
const degPerPx = () => 1 / (box.focal * Math.PI / 180);
ink.addEventListener('pointerdown', e => { ink.setPointerCapture(e.pointerId); fingers.set(e.pointerId, [e.clientX, e.clientY]); pinch = 0; aim.cancelLook(); });
ink.addEventListener('pointermove', e => {
    const f = fingers.get(e.pointerId);
    if (!f) return;
    const dx = e.clientX - f[0], dy = e.clientY - f[1];
    f[0] = e.clientX; f[1] = e.clientY;
    if (S.fall) return;
    if (fingers.size === 1) aim.drag(dx * degPerPx(), dy * degPerPx());
    else if (fingers.size === 2) {
        const [a, b] = [...fingers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (pinch) zoomBy(d / pinch);
        pinch = d;
    }
});
const zoomBy = k => { S.zoomTo = Math.max(.75, Math.min(5, S.zoomTo * k)); };
for (const t of ['pointerup', 'pointercancel']) ink.addEventListener(t, e => { fingers.delete(e.pointerId); pinch = 0; });
ink.addEventListener('wheel', e => { e.preventDefault(); zoomBy(Math.exp(-e.deltaY * .0015)); }, { passive: false });
addEventListener('keydown', e => {
    if (e.target.closest('input, dialog') || S.fall) return;
    const step = { ArrowLeft: [4, 0], ArrowRight: [-4, 0], ArrowUp: [0, 4], ArrowDown: [0, -4] }[e.key];
    if (step) { aim.cancelLook(); aim.drag(...step); e.preventDefault(); }
    else if (e.key === '+' || e.key === '=') zoomBy(1.2);
    else if (e.key === '-') zoomBy(1 / 1.2);
});

// ── Labels ──
const BIG = [['PACIFIC OCEAN', 5, -150], ['PACIFIC OCEAN', -38, -125], ['PACIFIC OCEAN', 35, 172], ['ATLANTIC OCEAN', 30, -42], ['ATLANTIC OCEAN', -28, -15],
    ['INDIAN OCEAN', -22, 78], ['SOUTHERN OCEAN', -62, 120], ['SOUTHERN OCEAN', -62, -150], ['ARCTIC OCEAN', 84, -150]].map(x => ({ name: x[0], v: G.toVec(x[1], x[2]), sea: true }))
    .concat([['ANTARCTICA', -82, 60], ['AUSTRALIA', -25, 134], ['RUSSIA', 63, 98], ['CANADA', 58, -108], ['UNITED STATES', 40, -99], ['BRAZIL', -9, -52],
        ['CHINA', 35, 100], ['INDIA', 22, 79], ['GREENLAND', 73, -41], ['ALGERIA', 27, 2], ['DR CONGO', -3, 23], ['ARGENTINA', -36, -66],
        ['KAZAKHSTAN', 48, 67], ['MONGOLIA', 46, 104], ['SAUDI ARABIA', 24, 45], ['MEXICO', 25, -103], ['SOUTH AFRICA', -30, 23], ['INDONESIA', -1, 114], ['SWEDEN', 63, 16]]
        .map(x => ({ name: x[0], v: G.toVec(x[1], x[2]) })));
const CITY = G.CITIES.slice(0, 900);
let stuck = new Set();
const FACE = '"Familjen Grotesk", system-ui, sans-serif';
let eye = S.basis.up, cam = null, local = null;

function project(v) {
    const r = [v[0] - eye[0], v[1] - eye[1], v[2] - eye[2]], z = G.dot(r, cam.fwd);
    return { x: box.c[0] + G.dot(r, cam.right) / z * box.focal, y: box.c[1] - G.dot(r, cam.up) / z * box.focal, z };
}
const within = (x, y, m = .86) => Math.hypot((x - box.c[0]) / box.ax[0], (y - box.c[1]) / box.ax[1]) < m;

function drawInk() {
    const c = pen;
    c.setTransform(box.d, 0, 0, box.d, 0, 0);
    c.clearRect(0, 0, box.w, box.h);
    c.lineJoin = 'round'; c.textBaseline = 'middle';
    const openness = S.fall ? 0 : smooth((S.open - .75) / .25);
    if (openness > .01) {
        c.globalAlpha = openness;
        const taken = [], keep = new Set();
        const place = (s, x, y, w, h) => {
            const b = [x - 3, y - h / 2 - 2, x + w + 3, y + h / 2 + 2];
            if (!within(b[0], b[1]) || !within(b[2], b[3]) || !within(b[0], b[3]) || !within(b[2], b[1])) return false;
            if (taken.some(t => b[0] < t[2] && b[2] > t[0] && b[1] < t[3] && b[3] > t[1])) return false;
            taken.push(b); keep.add(s);
            return true;
        };
        taken.push([box.c[0] - 20, box.c[1] - 20, box.c[0] + 20, box.c[1] + 20]);
        for (const m of [S.mark, S.guess]) if (m) {
            const p = project(G.toVec(m.lat, m.lon));
            if (p.z > 0) taken.push([p.x - 16, p.y - 40, p.x + 16, p.y + 14]);
        }
        const letters = S.mode !== 'intro' && aim.state.source !== 'motion' ? rosePoints() : [];
        for (const r of letters) taken.push([r.x - 14, r.y - 11, r.x + 14, r.y + 11]);
        const text = (s, x, y, fill) => { c.strokeStyle = 'rgba(6,10,18,.72)'; c.lineWidth = 3.5; c.strokeText(s, x, y); c.fillStyle = fill; c.fillText(s, x, y); };
        for (const b of BIG) {
            const p = project(b.v);
            if (p.z < .1 || !within(p.x, p.y)) continue;
            c.font = `${b.sea ? 'italic ' : ''}600 12px ${FACE}`; c.letterSpacing = '1.5px';
            const w = c.measureText(b.name).width;
            if (place(b.name, p.x - w / 2, p.y, w, 14)) text(b.name, p.x - w / 2, p.y, b.sea ? '#a9cdee' : '#fff1cf');
        }
        c.letterSpacing = '0px';
        c.font = `500 13px ${FACE}`;
        // Whoever had a label last frame goes first, so names do not flicker.
        const min = 2600 / (S.zoom * S.zoom);
        const list = CITY.filter(k => k.pop > min).sort((a, b) => stuck.has(b.name) - stuck.has(a.name) || b.pop - a.pop);
        let n = 0;
        for (const k of list) {
            if (n >= 22) break;
            const p = project(k.v);
            if (p.z < .06 || !within(p.x, p.y)) continue;
            if (k.w === undefined) k.w = c.measureText(k.name).width;
            const left = stuck.has(k.name + '<');
            const sideL = left || p.x + k.w + 10 > box.c[0] + box.ax[0] * .8;
            const x = sideL ? p.x - 7 - k.w : p.x + 7;
            if (!place(k.name, x, p.y, k.w, 14)) continue;
            if (sideL) keep.add(k.name + '<');
            n++;
            c.beginPath(); c.arc(p.x, p.y, 2.4, 0, 7); c.fillStyle = '#fff'; c.fill(); c.strokeStyle = 'rgba(6,10,18,.6)'; c.lineWidth = 1; c.stroke();
            text(k.name, x, p.y, '#fff');
        }
        stuck = keep;
        if (S.guess && S.mark) {
            c.beginPath();
            let pendown = false;
            for (const v of G.arc(S.guess, S.mark)) {
                const p = project(v);
                if (p.z > .02 && within(p.x, p.y, .9)) { pendown ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y); pendown = true; } else pendown = false;
            }
            c.setLineDash([6, 5]); c.strokeStyle = '#fff'; c.lineWidth = 2; c.stroke(); c.setLineDash([]);
        }
        if (S.guess) pin(S.guess, '#1d1a16', '#f1ede4');
        if (S.mark) pin(S.mark, '#d43d12', '#fff', true);
    }
    if (!S.fall && S.mode !== 'intro' && (S.mode === 'guess' || aim.state.source !== 'motion')) rose();
    if (S.mode === 'look' || S.mode === 'guess') reticle();
}
function chip(s, x, y, bg, fg) {
    pen.font = `600 14px ${FACE}`;
    const w = pen.measureText(s).width + 18;
    x = Math.max(8, Math.min(box.w - w - 8, x - w / 2));
    pen.fillStyle = bg; pen.beginPath();
    pen.roundRect ? pen.roundRect(x, y - 13, w, 26, 8) : pen.rect(x, y - 13, w, 26);
    pen.fill(); pen.fillStyle = fg; pen.fillText(s, x + 9, y + .5);
}
function pin(m, bg, fg, arrow) {
    const p = project(G.toVec(m.lat, m.lon)), c = pen;
    if (p.z > 0 && within(p.x, p.y, .88)) {
        c.beginPath(); c.arc(p.x, p.y, 5, 0, 7); c.fillStyle = bg; c.fill(); c.strokeStyle = fg; c.lineWidth = 2; c.stroke();
        c.beginPath(); c.moveTo(p.x, p.y - 6); c.lineTo(p.x, p.y - 16); c.stroke();
        return chip(m.name, p.x, p.y - 28, bg, fg);
    }
    if (!arrow) return;
    // Off the edge: an arrow on the rim, pointing the short way round.
    const r = G.toVec(m.lat, m.lon).map((v, i) => v - eye[i]);
    const a = Math.atan2(-G.dot(r, cam.up), G.dot(r, cam.right));
    const x = box.c[0] + Math.cos(a) * box.ax[0] * .74, y = box.c[1] + Math.sin(a) * box.ax[1] * .74;
    c.save(); c.translate(x, y); c.rotate(a);
    c.beginPath(); c.moveTo(22, 0); c.lineTo(-10, -15); c.lineTo(-3, 0); c.lineTo(-10, 15); c.closePath();
    c.fillStyle = bg; c.strokeStyle = fg; c.lineWidth = 2.5; c.stroke(); c.fill(); c.restore();
    const off = Math.round(Math.acos(Math.max(-1, Math.min(1, G.dot(G.norm(r), cam.fwd)))) / G.RAD);
    chip(`${m.name}, ${off}°`, x - Math.cos(a) * 30, y - Math.sin(a) * 34, bg, fg);
}
function rosePoints() {
    const out = [];
    for (let i = 0; i < 8; i++) for (const dip of [8, 34, 62]) {
        if (dip === 62 && i % 2) continue;
        const d = G.dirOf(i * 45, dip), z = G.dot(d, local.fwd);
        if (z < .2) continue;
        const x = box.c[0] + G.dot(d, local.right) / z * box.focal, y = box.c[1] - G.dot(d, local.up) / z * box.focal;
        if (within(x, y, .84) && Math.hypot(x - box.c[0], y - box.c[1]) > 28) out.push({ i, x, y });
    }
    return out;
}
function rose() {
    const c = pen, dark = S.open > .5;
    c.textAlign = 'center';
    c.globalAlpha = dark ? .8 : 1;
    for (const { i, x, y } of rosePoints()) {
        c.font = `700 ${i % 2 ? 13 : 19}px ${FACE}`;
        const s = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][i];
        if (dark) { c.strokeStyle = 'rgba(6,10,18,.7)'; c.lineWidth = 3; c.strokeText(s, x, y); }
        c.fillStyle = i === 0 ? (dark ? '#ff8a66' : '#d43d12') : dark ? '#f1ede4' : '#4b4034';
        c.fillText(s, x, y);
    }
    c.globalAlpha = 1; c.textAlign = 'left';
}
function reticle() {
    const [x, y] = box.c, c = pen;
    for (const [w, s] of [[5, 'rgba(20,14,10,.45)'], [2.2, S.open > .5 ? '#fff' : '#d43d12']]) {
        c.strokeStyle = s; c.lineWidth = w; c.lineCap = 'round';
        c.beginPath(); c.arc(x, y, 13, 0, 7); c.stroke();
        c.beginPath(); c.moveTo(x, y); c.lineTo(x + .01, y); c.stroke();
    }
}

// ── The loop ──
let last = 0, slow = 0, booted = false;
function step(t, dt) {
    if (layoutDirty) layout();
    const k = booted ? 1 - Math.exp(-dt / .09) : 1;
    box.c = box.c.map((v, i) => lerp(v, box.to.c[i], k));
    box.ax = box.ax.map((v, i) => lerp(v, box.to.ax[i], k));
    booted = true;
    S.zoom = lerp(S.zoom, S.zoomTo, 1 - Math.exp(-dt / .1));
    box.focal = Math.max(box.ax[1], box.ax[0] * .8) / Math.tan(31 * G.RAD) * S.zoom;
    if (S.open < S.openTo) S.open = Math.min(S.openTo, S.open + dt / (calm ? .3 : 1.1) * (1.25 - S.open));
    else if (S.open > S.openTo) S.open = Math.max(S.openTo, S.open - dt / .35);
    if (S.mode === 'intro') local = viewFromAim(150 + t / 900, 58 + Math.sin(t / 4000) * 4);
    else local = aim.update(dt);
    eye = stepFall(dt);
    if (!S.fall) S.flash = Math.max(0, S.flash - dt / .7);
    cam = { right: G.localToEarth(S.basis, local.right), up: G.localToEarth(S.basis, local.up), fwd: G.localToEarth(S.basis, local.fwd) };
    const sun = G.sunVec(now());
    if (S.mode === 'guess') {
        const down = aim.state.dip > 1;
        $('dig').disabled = !down;
        set('guess-hint', down ? 'Point straight at it through the floor, then dig.' : 'Lower. Everywhere on Earth is below the horizon.');
    }
    readout(t);
    if (view) view.draw({ scale: box.k, centre: box.c, axes: box.ax, focal: box.focal, open: S.mode === 'intro' ? .62 : S.open, eye, sun, earth: cam, local, time: t / 1000,
        heat: S.heat, camera: S.camera, sunLocal: G.dot(S.basis.up, sun), flash: S.flash });
    drawInk();
}
function frame(t) {
    const raw = (t - last) / 1000;
    last = t;
    step(t, Math.min(.05, Math.max(0, raw)));
    // A phone that cannot keep up gets fewer pixels rather than fewer frames.
    if (raw > .034 && raw < .5) { if (++slow > 45 && quality > .8) { quality = Math.max(.75, quality - .5); slow = 0; layoutDirty = true; } }
    else slow = Math.max(0, slow - .5);
    if (!window.__hold) requestAnimationFrame(frame);
}
if (!view) toast('This browser cannot draw the planet (it needs WebGL 2), but the directions still work.', 9000);
window.__hole = { S, aim, step, box, setHome };
show('intro');
requestAnimationFrame(frame);
