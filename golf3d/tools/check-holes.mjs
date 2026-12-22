// Focused geometry and playability checks. See golf3d/CLAUDE.md for scope.
import { readFileSync } from 'node:fs';
import { createHash, randomBytes } from 'node:crypto';
import vm from 'node:vm';

const args = process.argv.slice(2);
const styles = ['mini', 'long', 'real', 'worlds'];
const seed = process.env.HOLE_SEED || randomBytes(4).toString('hex');
if (!args.length) {
    console.error('Pass course:hole (one-based), world:id, or styles to sample: ' + styles.join(', '));
    process.exit(2);
}

// Follow the logic suite's script order, including all registered club files.
const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const ctx = vm.createContext({ console, performance, atob });
ctx.window = ctx;
vm.runInContext('const Math = globalThis.Math; const G3 = window.G3 = {};', ctx);
const clubs = [...read('tests.html').matchAll(/<script src=["']js\/(club-[\w-]+)\.js["']/g)].map(m => m[1]);
for (const name of ['config', 'physics', 'courses', 'tour-ground', 'sveg-ground', 'tyreso-ground',
    ...clubs, 'portals', 'portal-worlds', 'audit', 'swing', 'bot']) {
    const path = `js/${name}.js`;
    vm.runInContext(read(path), ctx, { filename: path });
}
const { G3 } = ctx;
const worlds = G3.portals.WORLDS;
const courses = G3.COURSES;
const selected = new Map();
function pick(items, key) {
    const n = createHash('sha256').update(seed + ':' + key).digest().readUInt32BE();
    return items[n % items.length];
}
function styleOf(course) {
    if (course.real) return 'real';
    if (course.group === 'long') return 'long';
    if (G3.CONFIG.MINI_GROUPS.includes(course.group)) return 'mini';
}
function select(target) {
    if (target === 'worlds') target = 'world:' + pick(worlds, target).id;
    else if (styles.includes(target)) {
        const pool = courses.filter(c => !c.isRange && styleOf(c) === target);
        const course = pick(pool, target);
        target = course.id + ':' + pick(course.holes.map((_, i) => i + 1), course.id);
    }
    const [id, num, extra] = target.split(':');
    const hole = id === 'world' ? worlds.find(w => w.id === num)?.hole :
        /^[1-9]\d*$/.test(num) && courses.find(c => c.id === id)?.holes[num - 1];
    if (!hole || extra !== undefined) throw new Error('Unknown hole: ' + target);
    selected.set(target, hole);
}
if (args.some(arg => styles.includes(arg))) console.log('HOLE_SEED=' + seed);
for (const arg of args) select(arg);

// The full suite's "a written fairway holds a ball everywhere on it". Holes of
// one real course share their ground, so it is measured once a course.
const measured = new Map();
function steepFairway(h) {
    if (!h.shaped) return '';
    if (measured.has(h.pads)) return measured.get(h.pads);
    const P = G3.physics;
    let worst = 0, at = '';
    for (const p of h.pads) {
        if (p.kind !== 'fairway') continue;
        const hold = P.holdOf(p.kind, h);
        for (let x = p.x; x <= p.x + p.w + 1e-9; x += 0.3) for (let z = p.z; z <= p.z + p.d + 1e-9; z += 0.3) {
            if (!P.padContains(p, x, z) || (h.fence && P.outOfBounds(h, x, z))) continue;
            const g = P.slopeAt(p, x, z) / hold;
            if (g <= worst) continue;
            if (P.holePadsAt(h, x, z).some(q => q.inlay && q.kind === 'sand' && q.pit && P.padContains(q, x, z))) continue;
            worst = g; at = x.toFixed(1) + ', ' + z.toFixed(1);
        }
    }
    const message = worst > 1 ? `fairway at ${at} is at ${(worst * 100).toFixed(0)}% of what holds a ball` : '';
    measured.set(h.pads, message);
    return message;
}

for (const [target, h] of selected) {
    const errors = [];
    const P = G3.physics;
    for (const point of [h.tee, h.cup]) {
        if (!P.surfaceTop(h, point.x, point.z)) errors.push('tee or cup off ground');
    }
    const portal = target.startsWith('world:');
    if (portal) {
        if (!h.portal || P.outOfBounds(h, h.cup.x, h.cup.z) || target !== 'world:' + h.scene) errors.push('invalid portal');
    } else {
        for (const f of G3.audit.hole(h)) if (f.sev === 'error') errors.push(f.code + ' ' + f.msg);
    }
    if (!portal && steepFairway(h)) errors.push(steepFairway(h));
    // Match the bot limits and planner fallback in tests.html.
    const bag = G3.bagFor(h);
    let result = G3.bot.play(h, portal ? 10 : 8, bag);
    if (!portal && (!result.sunk || result.strokes > h.par + 2)) {
        const planned = G3.bot.play(h, 8, bag, { fan: G3.CONFIG.BOT_FAN, plan: true });
        if (planned.sunk && (!result.sunk || planned.strokes < result.strokes)) result = planned;
    }
    if (!result.sunk || result.strokes > h.par + 2) errors.push('bot did not finish within par + 2');
    console.log(errors.length ? 'FAIL' : 'PASS', target, h.name, result.strokes + '/' + h.par, errors.join(', '));
    if (errors.length) process.exitCode = 1;
}
