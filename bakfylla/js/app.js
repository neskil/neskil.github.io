import * as S from './sim.js';
import { Scene } from './scene.js';

const $ = id => document.getElementById(id);
const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const store = {
    get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } },
    set(k, v) { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* private mode */ } },
};
const kegs = n => `${n} ${n === 1 ? 'keg' : 'kegs'}`;
const cap = s => s[0].toUpperCase() + s.slice(1);

let run = null;         // { term, links: [{ name, orders, mine }], cur: [orders this shift] }
let shift = null, amount = 0, scale = 20, busy = false;
let picked = 'plain';
const scene = new Scene($('scene'));

// ── Sound ── a few knocks and a pour, made on the spot
let audio = null, soundOn = store.get('bakfylla.sound', true);
function tone(f, dur, { type = 'sine', to = f, vol = 0.16, at = 0 } = {}) {
    if (!soundOn || !audio) return;
    const t = audio.currentTime + at, o = audio.createOscillator(), g = audio.createGain();
    o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g).connect(audio.destination); o.start(t); o.stop(t + dur);
}
const sfx = {
    tick: n => tone(260 + n * 9, 0.05, { type: 'triangle', vol: 0.07 }),
    send: () => { tone(330, 0.09, { type: 'triangle' }); tone(495, 0.14, { type: 'triangle', at: 0.07 }); },
    drop: n => { for (let i = 0; i < Math.min(n, 9); i++) tone(130 - i * 4, 0.13, { to: 55, vol: 0.2, at: 0.22 + i * 0.045 }); },
    slap: () => tone(900, 0.05, { type: 'square', to: 180, vol: 0.05 }),
    angry: () => { tone(150, 0.22, { type: 'sawtooth', to: 95, vol: 0.07 }); tone(140, 0.25, { type: 'sawtooth', to: 80, vol: 0.07, at: 0.16 }); },
    end: () => [392, 330, 262, 196].forEach((f, i) => tone(f, 0.3, { type: 'triangle', at: i * 0.16 })),
};
addEventListener('pointerdown', () => {
    try { audio ||= new (window.AudioContext || window.webkitAudioContext)(); if (audio.state === 'suspended') audio.resume(); } catch (e) { soundOn = false; }
}, { capture: true });
const buzz = ms => { if (soundOn && navigator.vibrate) try { navigator.vibrate(ms); } catch (e) { /* not allowed */ } };
function paintSound() { $('sound').setAttribute('aria-pressed', soundOn); }
$('sound').onclick = () => { soundOn = !soundOn; store.set('bakfylla.sound', soundOn); paintSound(); sfx.send(); };
paintSound();

// ── The face that keeps the score ──
function face(level) {       // 0 fresh … 4 bakfylla
    const skin = ['#f4c39c', '#f3c79a', '#e9cf94', '#cfd08e', '#a9c47f'][level];
    const eye = x => level > 3 ? `<path d="M${x - 3} 15l6 6m0-6l-6 6"/>` : level > 2 ? `<path d="M${x - 3.5} 18h7M${x - 3} 22q3 2 6 0"/>` : level > 1 ? `<path d="M${x - 3.5} 16h7"/><circle cx="${x}" cy="18.5" r="2" fill="#2a150c" stroke="none"/>` : `<circle cx="${x}" cy="18" r="2.2" fill="#2a150c" stroke="none"/>`;
    const mouth = ['M12 25q8 8 16 0', 'M13 27q7 3 14 0', 'M13 28h14', 'M12 30q8-6 16 0', 'M11 29q3-4 6 0t6 0 6 0'][level];
    return `<circle cx="20" cy="20" r="18" fill="${skin}"/><g fill="none" stroke="#2a150c" stroke-width="2.2" stroke-linecap="round">${eye(13)}${eye(27)}<path d="${mouth}"/></g>${level > 1 ? '<path d="M33 6q4 6 0 8t0-8" fill="#8fd3ea"/>' : ''}`;
}
const shiftLevel = ache => [35, 90, 200, 450].filter(x => ache > x).length;

// ── Run state ──
const save = () => store.set('bakfylla.save', run && { term: run.term.id, links: run.links, cur: run.cur });
function load() {
    const s = store.get('bakfylla.save', null), term = s && S.termOf(s.term);
    const good = o => Array.isArray(o) && o.length <= S.WEEKS && o.every(n => n === S.cleanOrder(n));
    if (!term || !Array.isArray(s.links) || s.links.length > 4 || !good(s.cur)) return null;
    if (!s.links.every(l => l && good(l.orders) && l.orders.length === S.WEEKS)) return null;
    return { term, links: s.links.map(l => ({ name: S.cleanName(l.name), orders: l.orders, mine: !!l.mine })), cur: s.cur };
}
const tierNow = () => S.TIERS[run.links.length];
const demandNow = () => run.links.length ? run.links.at(-1).orders : run.term.demand;
const whose = link => link.mine || !link.name ? 'You' : link.name;

function newRun(termId, links = []) { run = { term: S.termOf(termId), links, cur: [] }; }

// ── The shift ──
function openShift() {
    const t = tierNow();
    shift = S.playShift(demandNow(), run.cur);
    if (shift.done) { finishShift(); return; }
    scene.setTier(t.id); scene.show(shift);
    amount = run.cur.length ? run.cur.at(-1) : shift.base;
    $('place').textContent = t.name;
    $('order-label').textContent = `Order from ${t.supplier}`;
    $('pips').innerHTML = '<i></i>'.repeat(S.WEEKS);
    $('owed').textContent = shift.owed;      // what was owed before is no news: no thump
    paintWeek(); paintSlip(); paintStock(); paintOwed(); paintAche(); rescale(); setAmount(amount, true);
    recap(true);
    save();
}
function paintWeek() {
    $('week').textContent = `Week ${shift.week + 1} of ${S.WEEKS}`;
    [...$('pips').children].forEach((p, i) => p.classList.toggle('on', i <= shift.week));
}
function paintStock(n = shift.stock) { $('stock').textContent = n; }
function paintOwed() {
    const p = $('owed-plate'), was = +$('owed').textContent;
    p.hidden = !shift.owed; $('owed').textContent = shift.owed;
    p.classList.remove('new');
    if (shift.owed > was) { void p.offsetWidth; p.classList.add('new'); sfx.angry(); buzz(40); }
}
function paintAche(bump) {
    $('ache').textContent = shift.ache;
    $('face').innerHTML = face(shiftLevel(shift.ache));
    const box = $('ache').closest('.ache');
    box.classList.remove('up');
    if (bump) { void box.offsetWidth; box.classList.add('up'); }
}
function paintSlip(fresh) {
    const n = run.links.length, last = run.links.at(-1), el = $('slip');
    $('slip-from').textContent = n === 0 ? 'The students want' : `${whose(last)}, at ${S.TIERS[n - 1].the}`;
    $('slip-n').textContent = shift.asked;
    $('slip-unit').textContent = shift.asked === 1 ? 'keg' : 'kegs';
    $('slip-why').textContent = n === 0 ? '' : S.excuse(S.playChain(run.term, run.links.map(l => l.orders)).at(-1), shift.week);
    el.classList.remove('new');
    if (fresh) { void el.offsetWidth; el.classList.add('new'); sfx.slap(); }
}
function recap(first) {
    const n = run.links.length, w = shift.week, l = shift.log.at(-1);
    let text;
    if (n === 0 && w === 0) text = 'Slide the glass to pour your order. It arrives in <b>2 weeks</b>.';
    else if (n === 0 && w === 1) text = 'Every keg left over aches <b>1</b> a week. Every keg you owe aches <b>2</b>.';
    else if (n === 0 && w === 2) text = 'The lorry shows what is already on its way. Easy to forget.';
    else if (n > 0 && w === 0) text = run.links.at(-1).mine ? 'Remember what you ordered last shift? <b>Here it comes.</b>' : `Every slip is one ${esc(whose(run.links.at(-1)))} really sent.`;
    else {
        const got = `${kegs(l.arrived)} in, ${l.served} out.`;
        text = l.owed ? `${got} You are <b>${l.owed} short</b>.` : l.stock ? `${got} <b>${l.stock}</b> left over.` : `${got} <b>Spot on.</b>`;
    }
    $('recap').innerHTML = `<span>${text}</span>`;
}

function rescale() {
    const need = Math.max(shift.asked + shift.owed, amount, shift.base) * 1.25;
    scale = [20, 40, 60, S.MAX_ORDER].find(m => m >= need) || S.MAX_ORDER;
    const gap = { 20: 5, 40: 10, 60: 20, 99: 25 }[scale];
    let html = '';
    for (let v = gap; v < scale; v += gap) html += `<span style="bottom:${v / scale * 92}%">${v}</span>`;
    $('marks').innerHTML = html;
    $('glass').setAttribute('aria-valuemax', scale);
}
function setAmount(n, quiet) {
    n = Math.min(S.cleanOrder(n), S.MAX_ORDER);
    if (n !== amount && !quiet) { sfx.tick(n); buzz(6); }
    amount = n;
    if (n > scale) rescale();
    $('amount').textContent = n;
    $('beer').style.height = Math.min(1, n / scale) * 92 + '%';
    $('beer').classList.toggle('none', n === 0);
    $('glass').setAttribute('aria-valuenow', n);
    $('glass').setAttribute('aria-valuetext', kegs(n));
    $('send').textContent = n ? `Order ${n}` : 'Order nothing';
    scene.pour = n;
}

const glass = $('glass');
const pourTo = e => { const r = glass.getBoundingClientRect(); setAmount(Math.min(scale, (r.bottom - 5 - e.clientY) / (r.height - 5) / 0.92 * scale)); };
glass.addEventListener('pointerdown', e => { if (busy) return; glass.setPointerCapture(e.pointerId); pourTo(e); });
glass.addEventListener('pointermove', e => { if (!busy && glass.hasPointerCapture(e.pointerId)) pourTo(e); });
glass.addEventListener('keydown', e => {
    const d = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 5, PageDown: -5 }[e.key];
    if (busy) return;
    if (d) { e.preventDefault(); setAmount(amount + d); }
    else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); setAmount(e.key === 'Home' ? 0 : scale); }
    else if (e.key === 'Enter') $('send').click();
});
for (const [id, d] of [['less', -1], ['more', 1]]) {
    let timer = 0, held = false;
    const stop = () => clearTimeout(timer);
    $(id).addEventListener('pointerdown', () => {
        held = false;
        const again = wait => { timer = setTimeout(() => { held = true; if (!busy) setAmount(amount + d); again(65); }, wait); };
        again(380);
    });
    for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) $(id).addEventListener(ev, stop);
    $(id).addEventListener('contextmenu', e => e.preventDefault());
    $(id).onclick = () => { if (!held && !busy) setAmount(amount + d); held = false; };
}
document.querySelector('.stage').addEventListener('pointerdown', () => scene.hurry());

$('send').onclick = () => {
    if (busy) { scene.hurry(); return; }
    if (!shift || shift.done) return;
    busy = true;
    $('game').classList.add('busy');
    sfx.send(); buzz(15);
    const sent = amount;
    const token = shift, before = shift.stock;
    run.cur.push(sent); save();
    S.order(shift, sent);
    if (shift.done) { setTimeout(() => { if (token === shift) finishShift(); }, 350); return; }
    scene.sent = sent;
    const mine = fn => (...a) => { if (token === shift && busy) fn(...a); };
    scene.week(shift, sent, {
        drop: mine(n => { sfx.drop(n); paintWeek(); setTimeout(mine(() => paintStock(before + n)), 350); }),
        ask: mine(() => paintSlip(true)),
        serve: mine(() => setTimeout(mine(() => paintStock()), 200)),
        done: mine(() => {
            busy = false; $('game').classList.remove('busy');
            paintStock(); paintOwed(); paintAche(shift.weekAche > 0);
            rescale(); setAmount(amount, true); recap();
        }),
    });
};
$('quit').onclick = () => { stopShift(); title(); };
function stopShift() { shift = null; busy = false; scene.jobs.length = 0; $('game').classList.remove('busy'); }

function finishShift() {
    const done = shift;
    stopShift();
    run.links.push({ name: '', orders: run.cur, mine: true });
    run.cur = [];
    save(); sfx.end();
    if (run.links.length === S.TIERS.length) { keepBest(); morning(); } else shiftOver(done);
}
function keepBest() {
    if (!run.links.every(l => l.mine)) return;
    const ache = S.chainAche(S.playChain(run.term, run.links.map(l => l.orders)));
    const best = store.get('bakfylla.best', {}) || {}, id = run.term.id;
    if (!best[id] || ache < best[id].ache) { best[id] = { ache, grade: S.gradeOf(run.term, ache) }; store.set('bakfylla.best', best); }
}

// ── Sheets ──
function sheet(html, over) {
    const el = $('sheet');
    el.className = over ? 'over' : '';
    el.innerHTML = `<div class="page">${html}</div>`;
    el.hidden = false; el.scrollTop = 0;
    $('game').inert = true;
    const h = el.querySelector('h1, h2');
    if (h) { h.tabIndex = -1; h.style.outline = 'none'; h.focus({ preventScroll: true }); }
}
function closeSheet() { $('sheet').hidden = true; $('sheet').innerHTML = ''; $('game').inert = false; }
const on = (id, fn) => { const el = $(id); if (el) el.onclick = fn; };

const poster = () => {
    const keg = (x, y) => `<g transform="translate(${x} ${y})"><circle r="15" fill="#2a150c"/><circle r="13.4" fill="#d8a25c"/><circle r="10.6" fill="#9a5a2a"/><circle r="2.6" fill="#2a150c"/></g>`;
    const you = (x, s, shirt, bib, level) => `<g transform="translate(${x} 160) scale(${s})"><path d="M-17 0v-44q0-14 17-14t17 14V0z" fill="${shirt}"/><path d="M-11 0v-34h22V0z" fill="${bib}"/><g transform="translate(-20 -98)">${face(level)}</g></g>`;
    return `<div class="poster" aria-hidden="true"><svg viewBox="0 0 390 168" preserveAspectRatio="xMidYMax slice">
        <rect width="390" height="168" fill="#2a2031"/><circle cx="195" cy="150" r="118" fill="#3c2f45"/>
        ${[[18, 145], [48, 145], [33, 119], [342, 145], [372, 145], [357, 119]].map(k => keg(...k)).join('')}
        ${you(92, 0.86, '#2b2b33', '#f2a516', 0)}${you(158, 0.94, '#f26a1b', '#ffe45c', 1)}${you(230, 1.02, '#e8e2d0', '#8a4b2a', 3)}${you(303, 1.12, '#3b6ea5', '#2c5382', 4)}
        <rect y="160" width="390" height="8" fill="#1b1420"/></svg></div>`;
};

function title() {
    const best = store.get('bakfylla.best', {}) || {}, week = S.termOf(S.weekId(new Date()));
    const terms = [...S.TERMS, week], saved = load();
    if (!terms.some(t => t.id === picked)) picked = 'plain';
    const going = saved && saved.links.length < 4 && (saved.links.length || saved.cur.length);
    sheet(`<a class="home" href="../index.html">← neskil</a>
        <h1>Bakfylla</h1>
        <p class="lead">The beer game where your worst customer is you.</p>
        ${poster()}
        ${going ? `<button type="button" class="go" id="resume">Back to ${S.TIERS[saved.links.length].the}, week ${Math.min(saved.cur.length + 1, S.WEEKS)}</button>` : ''}
        <p>Run a student pub for one term. Then run the depot that has to fill the orders you just placed. Then the brewery behind it, then the farm.</p>
        <div class="terms" role="group" aria-label="Pick a term">${terms.map(t => `<button type="button" data-term="${t.id}" aria-pressed="${t.id === picked}"><b>${t.name}</b><span>${t.blurb}</span>${best[t.id] ? `<em>${S.GRADES[best[t.id].grade]?.name || ''}<br>${+best[t.id].ache} ache</em>` : ''}</button>`).join('')}</div>
        <button type="button" class="${going ? 'plain' : 'go'}" id="begin">${going ? 'Start a new night' : 'Open the pub'}</button>
        <p class="small"><i>Bakfylla</i> is Swedish for hangover: you order now and suffer later. About six minutes for all four shifts, and it saves as you go.</p>`);
    document.querySelectorAll('[data-term]').forEach(b => b.onclick = () => {
        picked = b.dataset.term;
        document.querySelectorAll('[data-term]').forEach(x => x.setAttribute('aria-pressed', x === b));
    });
    on('resume', () => { run = saved; closeSheet(); openShift(); });
    on('begin', () => { newRun(picked); intro(); });
}

function intro() {
    const n = run.links.length, t = tierNow(), last = run.links.at(-1);
    openShift();
    const lines = n === 0
        ? ['Each week the students ask, and you hand over what you have.', 'Then you order. It takes <b>two weeks</b> to arrive.', 'Kegs left over ache. Kegs you owe ache twice as much.']
        : [`Your customer is <b>${last.mine ? 'you' : esc(whose(last))}</b>, and every slip is a real one.`, `You order from ${t.supplier}, still two weeks away.`, n === 3 ? 'The sun is up. So is the wave.' : 'What you order here lands on the next shift.'];
    sheet(`<div class="clock" aria-hidden="true">${t.clock}</div><h2>${n === 0 ? 'You run the pub' : `Now you run ${t.the}`}</h2>
        <ul class="rules">${lines.map(l => `<li>${l}</li>`).join('')}</ul>
        <button type="button" class="go" id="start">Start the shift</button>`, true);
    on('start', closeSheet);
}

const pct = (v, max) => Math.max(v > 0 ? 2.5 : 0, v / max * 100);
function shiftOver(done) {
    const n = run.links.length, t = S.TIERS[n - 1], next = S.TIERS[n];
    const asked = done.demand, sent = done.orders, max = Math.max(...asked, ...sent, 1);
    const a = Math.max(...asked), b = Math.max(...sent);
    const who = n === 1 ? 'The students' : `${whose(run.links[n - 2])}`;
    const line = b > a ? `${who === 'You' ? 'Past you' : esc(who)} never asked for more than ${kegs(a)}. You asked ${next.the} for ${b}.` : 'You never asked for more than you were asked for. Suspiciously sober.';
    sheet(`<div class="clock" aria-hidden="true">${next.clock}</div><h2>${line}</h2>
        <div class="chart"><div class="key"><span>You ordered</span><span class="line">${n === 1 ? 'Students' : who === 'You' ? 'Past you' : esc(who)} asked</span></div>
        <div class="bars" id="bars">${sent.map((q, i) => `<button type="button" style="--i:${i}" aria-label="Week ${i + 1}: asked ${asked[i]}, ordered ${q}"><span class="b" style="height:${pct(q, max)}%"></span><span class="a" style="bottom:${asked[i] / max * 100}%"></span></button>`).join('')}</div>
        <div class="axis"><span>Week 1</span><span>Week ${S.WEEKS}</span></div><p class="read" id="read">Tap a week to see its numbers.</p></div>
        <div class="stats"><div><b>${done.ache}</b><span>headache this shift</span></div><div><b>${Math.max(...done.log.map(l => l.owed))}</b><span>most kegs owed</span></div></div>
        <button type="button" class="go" id="on">Now fill those orders</button>
        <p class="small">You are about to run ${next.the}. Those bars are your customer.</p>
        ${friendBox(`Or make a friend run ${next.the}`, 'They get a link with your orders in it, and have to deliver every one.', 'Send them the link')}`);
    wireBars($('bars'), i => { $('read').textContent = `Week ${i + 1}: asked ${asked[i]}, ordered ${sent[i]}.`; });
    on('on', intro);
    wireFriend(() => `I ran ${t.the} in Bakfylla. Now you run ${next.the} and fill my orders. Sorry.`);
}
function wireBars(el, show) { [...el.children].forEach((b, i) => b.onclick = () => { [...el.children].forEach(x => x.classList.toggle('on', x === b)); show(i); }); }

const friendBox = (h, p, cta) => `<div class="friend"><h3>${h}</h3><p class="small">${p}</p>
    <label>Your name<input id="name" maxlength="16" autocomplete="given-name" enterkeyhint="done" value="${esc(store.get('bakfylla.name', '') || '')}"></label>
    <button type="button" class="plain" id="share">${cta}</button></div>`;
function wireFriend(text) {
    on('share', async () => {
        const name = S.cleanName($('name').value);
        if (!name) { $('name').focus(); toast('Add your name so they know who to blame'); return; }
        store.set('bakfylla.name', name);
        const links = run.links.map(l => l.mine ? { ...l, name } : l);
        const url = location.origin + location.pathname + '#c=' + S.encodeChain(run.term.id, links);
        try {
            if (navigator.share) await navigator.share({ title: 'Bakfylla', text: text(), url });
            else { await navigator.clipboard.writeText(url); toast('Link copied'); }
        } catch (e) { if (e.name !== 'AbortError') prompt('Copy this link', url); }
    });
}
let toastTimer;
function toast(t) { $('toast').textContent = t; $('toast').classList.add('on'); clearTimeout(toastTimer); toastTimer = setTimeout(() => $('toast').classList.remove('on'), 2600); }

// ── The morning after ──
function morning() {
    const lists = run.links.map(l => l.orders), term = run.term;
    const own = S.playChain(term, lists), ache = S.chainAche(own), grade = S.gradeOf(term, ache);
    const drank = Math.max(...term.demand), asked = Math.max(...lists[3]);
    const allMine = run.links.every(l => l.mine), wild = asked > drank * 1.5;
    sheet(`<div class="clock" aria-hidden="true">The morning after</div>
        <h2>${wild ? `The students never drank more than ${kegs(drank)} a week. The field was asked for ${asked}.` : `The students drank up to ${kegs(drank)} a week, and the field was asked for ${asked}. No wave at all.`}</h2>
        <div class="verdict"><h2>${S.GRADES[grade].name}</h2><p>${S.GRADES[grade].line}</p><svg viewBox="0 0 40 40" aria-hidden="true">${face(grade)}</svg></div>
        <h3>Same students, other habits</h3>
        <div class="seg" role="group" aria-label="Who placed the orders">${[{ id: 'own', name: allMine ? 'You' : 'You lot' }, ...S.RULES].map((r, i) => `<button type="button" data-rule="${r.id}" aria-pressed="${!i}">${r.name}</button>`).join('')}</div>
        <p id="rule-text"></p>
        <div id="wave"></div>
        <button type="button" class="go" id="again">Try for a clearer head</button>
        ${friendBox('Show them what happened', 'The link opens this page with everyone’s orders in it.', 'Send the morning after')}
        <p class="small">Supply chain people call this the bullwhip effect. Nobody in the chain is careless; each one adds a little just in case, and two weeks of not knowing does the rest.</p>`);
    document.querySelector('.clock').style.fontSize = '30px';
    const show = id => {
        const rule = S.RULES.find(r => r.id === id), use = rule ? S.runRule(term, rule) : lists;
        const played = rule ? S.playChain(term, use) : own, total = S.chainAche(played);
        const max = Math.max(...term.demand, ...use.flat(), 1);
        const rows = [{ who: 'Students drank', v: term.demand, pub: 1 }, ...use.map((v, i) => ({ who: rule ? `${S.TIERS[i].name} ordered` : `${whose(run.links[i])} at ${S.TIERS[i].the}`, v }))];
        $('wave').innerHTML = `<div class="wave"><div class="heads"><span>Kegs a week</span><span></span><span>Most</span></div>
            ${rows.map(r => `<div class="row ${r.pub ? 'pub' : ''}"><span class="who">${esc(cap(r.who))}</span><div class="bars">${r.v.map((q, i) => `<button type="button" tabindex="-1" aria-hidden="true" data-w="${i}" style="--i:${i}"><span class="b" style="height:${pct(q, max)}%"></span></button>`).join('')}</div><span class="top">${Math.max(...r.v)}</span></div>`).join('')}
            <p class="read" id="read">Tap a week to follow it up the chain.</p>
            <details><summary>Show every number</summary><div class="scroll"><table><tr><th>Week</th>${term.demand.map((_, i) => `<th>${i + 1}</th>`).join('')}</tr>${rows.map(r => `<tr><th>${esc(cap(r.who))}</th>${r.v.map(q => `<td>${q}</td>`).join('')}</tr>`).join('')}</table></div></details></div>`;
        $('wave').querySelectorAll('[data-w]').forEach(b => b.onclick = () => {
            const w = +b.dataset.w;
            $('wave').querySelectorAll('[data-w]').forEach(x => x.classList.toggle('on', +x.dataset.w === w));
            $('read').textContent = `Week ${w + 1}: ${rows.map(r => r.v[w]).join(' → ')}`;
        });
        document.querySelectorAll('[data-rule]').forEach(b => b.setAttribute('aria-pressed', b.dataset.rule === id));
        const diff = total === ache ? 'the same as' : total < ache ? `${ache - total} less than` : `${total - ache} more than`;
        $('rule-text').innerHTML = rule ? `${rule.text} <b>Headache ${total}</b>, ${diff} ${allMine ? 'yours' : 'yours together'}.` : `<b>Headache ${ache}</b> over the four shifts: ${own.map(s => s.ache).join(' + ')}. Tap a habit to replay the same term with it.`;
    };
    document.querySelectorAll('[data-rule]').forEach(b => b.onclick = () => show(b.dataset.rule));
    show('own');
    on('again', () => { picked = term.id; run = null; save(); title(); });
    wireFriend(() => wild ? `The students drank ${drank} kegs a week at most. The field was asked for ${asked}. ${S.GRADES[grade].name}.` : `${S.GRADES[grade].name}: headache ${ache} in Bakfylla.`);
}

// ── A link from a friend ──
function invited(got) {
    const links = got.links.map(l => ({ ...l, mine: false })), n = links.length;
    history.replaceState(null, '', location.pathname + location.search);
    if (n === S.TIERS.length) { run = { term: got.term, links, cur: [] }; morning(); return; }
    const last = links[n - 1], from = last.name || 'A friend', t = S.TIERS[n];
    sheet(`<a class="home" href="../index.html">← neskil</a><h1>Bakfylla</h1>${poster()}
        <h2>${esc(from)} ran ${S.TIERS[n - 1].the}. You run ${t.the}.</h2>
        <p>Every week a slip arrives with what ${esc(from)} really ordered, and you have to fill it. Their biggest was ${kegs(Math.max(...last.orders))}.</p>
        <button type="button" class="go" id="take">Take the shift</button>
        <button type="button" class="plain" id="own">Start at the pub instead</button>
        ${load() ? '<p class="small">Taking the shift replaces the night you have saved on this phone.</p>' : ''}`);
    on('take', () => { newRun(got.term.id, links); intro(); });
    on('own', title);
}
function route() {
    const m = /^#c=(.+)$/.exec(location.hash), got = m && S.decodeChain(m[1]);
    if (got) { stopShift(); invited(got); return true; }
    if (m) { history.replaceState(null, '', location.pathname); title(); toast('That link is damaged, so here is a fresh start'); return true; }
    return false;
}
addEventListener('hashchange', route);
if (!route()) title();
