// Hamstra — the rules, with no DOM. tests.html imports this directly.
//
// One link of the chain is played at a time, from the corner shop upstream. Whatever a
// link orders becomes the demand the next link has to serve, so by the third
// shift the customer shouting at you is you. A link's own supplier always
// delivers in full, LEAD weeks later: every shortage is of your own making.
//
// A week: the lorry due today is unloaded, the customer asks, you hand over
// what you can (what you cannot is owed), the week's panic is counted, and
// then you order. After the last order the season runs TAIL more weeks on its
// own, so that an order placed at the end still has to be lived with.

export const WEEKS = 14;
export const LEAD = 2;
export const TAIL = LEAD;
export const MAX_ORDER = 99;
export const STOCK_PANIC = 1;   // per pack left in store, per week
export const OWED_PANIC = 2;    // per pack owed, per week

export const TIERS = [
    { id: 'shop', name: 'The corner shop', the: 'the shop', clock: '08:00', supplier: 'the warehouse' },
    { id: 'warehouse', name: 'The warehouse', the: 'the warehouse', clock: '11:30', supplier: 'the paper mill' },
    { id: 'mill', name: 'The paper mill', the: 'the paper mill', clock: '15:00', supplier: 'the forest' },
    { id: 'forest', name: 'The forest', the: 'the forest', clock: '18:30', supplier: 'the tree nursery' },
];

const steps = (...runs) => runs.flatMap(([n, v]) => Array(n).fill(v));

// The ids are from when this was a pub; links already sent carry them.
export const TERMS = [
    { id: 'plain', name: 'An ordinary spring', blurb: 'Demand goes up once, a little, and stays there.', demand: steps([3, 4], [11, 7]) },
    { id: 'exam', name: 'The rumour', blurb: 'One wild week in the shop, then back to normal.', demand: steps([4, 4], [1, 12], [9, 4]) },
    { id: 'kickoff', name: 'Flu season', blurb: 'Everyone needs more paper for a month, until they don’t.', demand: steps([3, 5], [4, 9], [7, 5]) },
];

function mulberry(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6D2B79F5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** ISO week of a date, as the id of that week's term: "w202652". */
export function weekId(date) {
    const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
    d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
    const y = d.getUTCFullYear();
    const w = Math.ceil(((d - Date.UTC(y, 0, 1)) / 86400000 + 1) / 7);
    return 'w' + y + String(w).padStart(2, '0');
}

/** The term behind an id, or null. A week id always deals the same demand. */
export function termOf(id) {
    const fixed = TERMS.find(t => t.id === id);
    if (fixed) return fixed;
    const m = /^w(20\d\d)(0[1-9]|[1-4]\d|5[0-3])$/.exec(id || '');
    if (!m) return null;
    const rnd = mulberry(+m[1] * 100 + +m[2]);
    let level = 4 + Math.floor(rnd() * 3);
    const demand = [level, level];
    while (demand.length < WEEKS) {
        if (rnd() < 0.3) level = Math.max(2, Math.min(9, level + (rnd() < 0.5 ? -1 : 1) * (2 + Math.floor(rnd() * 2))));
        demand.push(level);
    }
    return { id, name: `Week ${+m[2]} special`, blurb: 'A new season every Monday, the same for everyone.', demand };
}

export const cleanOrder = n => Math.max(0, Math.min(MAX_ORDER, Math.round(Number(n) || 0)));

/** A shift at one link, week 1 already opened and waiting for its order. */
export function startShift(demand) {
    const base = demand[0];
    const s = {
        demand: demand.slice(), base, week: 0, done: false,
        stock: base, owed: 0, lorries: Array(LEAD).fill(base),
        arrived: 0, asked: 0, served: 0, panic: 0, weekPanic: 0,
        orders: [], log: [],
    };
    openWeek(s);
    return s;
}

function openWeek(s) {
    s.arrived = s.lorries.shift();
    s.stock += s.arrived;
    s.asked = s.demand[Math.min(s.week, s.demand.length - 1)];
    const want = s.owed + s.asked;
    s.served = Math.min(s.stock, want);
    s.stock -= s.served;
    s.owed = want - s.served;
    s.weekPanic = s.stock * STOCK_PANIC + s.owed * OWED_PANIC;
    s.panic += s.weekPanic;
    s.log.push({ week: s.week, arrived: s.arrived, asked: s.asked, served: s.served, stock: s.stock, owed: s.owed, onRoad: s.lorries.reduce((a, b) => a + b, 0), panic: s.weekPanic });
}

/** Place this week's order and open the next week. */
export function order(s, n) {
    if (s.done) return s;
    const q = cleanOrder(n);
    s.orders.push(q);
    s.lorries.push(q);
    s.week++;
    if (s.week < WEEKS) { openWeek(s); return s; }
    // The tail: no more orders, and the customer goes on asking as last time.
    for (let i = 0; i < TAIL; i++) { openWeek(s); s.lorries.push(0); s.week++; }
    s.done = true;
    return s;
}

export function playShift(demand, orders) {
    const s = startShift(demand);
    for (const q of orders) order(s, q);
    return s;
}

/** Every link of a chain, from the lists of orders placed so far. */
export function playChain(term, orderLists) {
    const out = [];
    let demand = term.demand;
    for (const orders of orderLists) {
        out.push(playShift(demand, orders));
        demand = orders;
    }
    return out;
}

// ── The other ways it could have gone ──
// Each rule sees only what a player sees.
export const RULES = [
    {
        id: 'panic', name: 'Panic', text: 'Top up to a full store and forget what is already on the road.',
        pick: s => s.asked + (s.base - (s.stock - s.owed)),
    },
    {
        id: 'count', name: 'Count lorries', text: 'Top up too, but count every pack already on its way.',
        pick: (s, c) => {
            c.f = c.f === undefined ? s.asked : c.f + 0.5 * (s.asked - c.f);
            const have = s.stock - s.owed + s.lorries.reduce((a, b) => a + b, 0);
            return c.f * (LEAD + 1) - have + 0.001;
        },
    },
    {
        id: 'pass', name: 'Pass it on', text: 'Order exactly what was asked for. Nothing clever, no panic.',
        pick: s => s.asked,
    },
];

/** The orders at every link when the whole chain follows one rule. */
export function runRule(term, rule) {
    const lists = [];
    let demand = term.demand;
    for (let t = 0; t < TIERS.length; t++) {
        const s = startShift(demand), c = {};
        while (!s.done) order(s, rule.pick(s, c));
        lists.push(s.orders);
        demand = s.orders;
    }
    return lists;
}

export const chainPanic = shifts => shifts.reduce((n, s) => n + s.panic, 0);

/** How bad it got: 0 calm … 4 hamstring, against the best of the three rules. */
export const GRADES = [
    { name: 'Calm paws', line: 'You passed the wave along and it died out.', upTo: 1.5 },
    { name: 'A bit twitchy', line: 'One extra pack. For guests.', upTo: 2.5 },
    { name: 'Stocking up', line: 'The hall cupboard no longer closes.', upTo: 4 },
    { name: 'Full cheeks', line: 'You sleep on it now. It is quite soft.', upTo: 8 },
    { name: 'Total hamster', line: 'A forest fell because somebody sneezed.', upTo: Infinity },
];
export const parOf = term => Math.min(...RULES.map(r => chainPanic(playChain(term, runRule(term, r)))));
export const gradeOf = (term, panic) => {
    const par = parOf(term);
    return GRADES.findIndex(g => panic <= par * g.upTo);
};

/** Why the last you ordered that: the state they were in when they did. */
export function excuse(shift, week) {
    const l = shift.log[Math.min(week, WEEKS - 1)], q = shift.orders[Math.min(week, WEEKS - 1)];
    const prev = week > 0 ? shift.orders[week - 1] : shift.base;
    const pick = (...a) => a[week % a.length];
    if (l.owed > 0 && q > l.asked) return pick(`I owe ${l.owed}. Send everything!`, `${l.owed} short and they're shouting!`, `Where are my packs? I owe ${l.owed}!`);
    if (l.owed > 0) return pick(`I owe ${l.owed}, but it's coming. Right?`, `Short by ${l.owed}. Staying calm.`);
    if (q === 0) return pick(`Nothing. I have ${l.stock} in here already.`, `Please, no more. ${l.stock} is plenty.`);
    if (q > l.asked * 1.5 && q > l.asked + 2) return pick('Better safe than sorry!', 'Just in case. You never know.');
    if (q < l.asked) return l.stock > l.asked ? `Easing off. ${l.stock} left over.` : 'A bit less this time.';
    if (q === prev) return pick('Same again, please.', 'The usual.');
    return q > prev ? 'A few more than last week.' : 'A little less, thanks.';
}

// ── Links ── term.name~orders.name~orders…  An order is two base-36 digits.
const enc = list => list.map(n => n.toString(36).padStart(2, '0')).join('');
export const cleanName = s => String(s || '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 16);

export function encodeChain(termId, links) {
    return [termId, ...links.map(l => encodeURIComponent(cleanName(l.name)).replace(/[.~]/g, c => '%' + c.charCodeAt(0).toString(16).toUpperCase()) + '~' + enc(l.orders))].join('.');
}

/** The chain in a link, or null if any part of it is not one we could have made. */
export function decodeChain(text) {
    try {
        const [id, ...parts] = String(text).split('.');
        const term = termOf(id);
        if (!term || !parts.length || parts.length > TIERS.length) return null;
        const links = parts.map(p => {
            const cut = p.lastIndexOf('~'), code = p.slice(cut + 1);
            if (cut < 0 || !new RegExp(`^[0-9a-z]{${WEEKS * 2}}$`).test(code)) throw 0;
            const orders = code.match(/../g).map(c => parseInt(c, 36));
            if (orders.some(n => n > MAX_ORDER)) throw 0;
            return { name: cleanName(decodeURIComponent(p.slice(0, cut))), orders };
        });
        return { term, links };
    } catch (e) { return null; }
}
