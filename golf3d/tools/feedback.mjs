#!/usr/bin/env node
// The owner's feedback copies, filed and turned into a work list. The rules are in
// golf3d/FORGE-FEEDBACK.md; the record is the ledger in golf3d/RATINGS.md.
//
//   node golf3d/tools/feedback.mjs add paste.txt      # file a copy, print its brief (or - for stdin)
//   node golf3d/tools/feedback.mjs add paste.txt --dry-run
//   node golf3d/tools/feedback.mjs open               # what is still to do, worst first
//   node golf3d/tools/feedback.mjs hole world-pins:0  # everything known about a hole
//   node golf3d/tools/feedback.mjs done world-pins:0 "One plain sentence on what changed."
//
// `add` can be run twice on one paste: a line already in the ledger is not written
// again. `open` is worked out from the ledger and from REWORKED (js/forge.js), so
// neither it nor any other list of what is left is kept by hand.

import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const older = (a, b) => {
    const x = a.split('.').map(Number), y = b.split('.').map(Number);
    for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0);
    return false;
};
const fail = why => { console.error(why); process.exit(2); };

/* ── the game's own data ── */

function loadGame() {
    const ctx = vm.createContext({ console, performance, atob });
    ctx.window = ctx;
    vm.runInContext('const Math = globalThis.Math; const G3 = window.G3 = {};', ctx);
    const clubs = [...read('tests.html').matchAll(/<script src=["']js\/(club-[\w-]+)\.js["']/g)].map(m => m[1]);
    for (const name of ['config', 'physics', 'courses', 'tour-ground', 'sveg-ground', 'tyreso-ground',
        ...clubs, 'portals', 'portal-worlds', 'forge-maps', 'forge']) {
        vm.runInContext(read(`js/${name}.js`), ctx, { filename: name });
    }
    return ctx.G3;
}
const G3 = loadGame();
const holeAt = id => {
    const [course, n] = id.split(':');
    if (course.startsWith('world-')) return G3.portals.WORLDS.find(w => 'world-' + w.id === course)?.hole;
    return G3.COURSES.find(c => c.id === course)?.holes[n];
};

/* ── the paste ── */

// A field that starts one of the parts after a line's note.
const TAIL = / · (?=(?:played \d|on v\d|rated before the rework))/;

function parseLine(line) {
    const head = line.match(/^(b\d+-\d+)(?: \[([^\]]+)\])? · (.+)$/);
    if (head) {
        if (/ · \((?:not rated|sent already)/.test(line)) return { kind: 'waiting' };
        const m = head[3].match(/^(.*?) · ([\w-]+) · par (\d+)(?: · gen \{.*?\})? · (keep|fix|drop) · (.*)$/);
        return m && { kind: 'forge', id: head[1], key: head[2] || '1:' + head[1], title: m[1], world: m[2], par: m[3], rest: m[4] + ' · ' + m[5] };
    }
    if (line.startsWith('(older) ')) return { kind: 'forge', rest: line.slice(8), older: true };
    const m = line.match(/^([\w-]+:\d+) · (.*?) · par (\d+|\?) · (.*)$/);
    if (!m) return null;
    const [, id, name, par, rest] = m;
    const title = name.split(' · ')[0];
    const [, front, note = ''] = rest.match(/^(.*?)(?: · (?:comment|note): (.*))?$/s);
    // The note is the owner's words and may hold a " · " of its own, so the tail is split off it.
    const [said, ...after] = (note || front).split(TAIL);
    const bits = note ? front.split(' · ') : said.split(' · ');
    const tail = after.join(' · ');
    return {
        kind: 'released', id, title, par, note: note ? said.trim() : '',
        score: rest.match(/^score (\d+)\/10/)?.[1], verdict: rest,
        took: bits.map(b => b.match(/^took (\d+)/)?.[1] || b.match(/^gave.*/)?.[0]).find(Boolean),
        played: tail.match(/played (\d+)/)?.[1], cards: tail.match(/cards ([\dx,]+)/)?.[1], gaveUp: tail.match(/gave up (\d+)/)?.[1],
        on: tail.match(/on v([\d.]+)/)?.[1], old: tail.match(/rated before the rework in v([\d.]+)/)?.[1]
    };
}

function parsePaste(text) {
    const lines = text.split('\n').map(l => l.trim()).filter(Boolean);
    const at = lines.findIndex(l => l.startsWith('FORGE FEEDBACK'));
    if (at < 0) fail('No line starts with FORGE FEEDBACK: is this the whole paste?');
    const out = { build: lines[at].match(/build v([\d.]+)/)?.[1], items: [], waiting: 0, unread: [] };
    if (!out.build) fail('No "build vX.Y.Z" in the first line.');
    for (const line of lines.slice(at + 1)) {
        if (/^(Claude: |recipe \{|RELEASED MAPS|NEW MAPS)/.test(line)) continue;
        const it = parseLine(line);
        if (!it) out.unread.push(line);
        else if (it.kind === 'waiting') out.waiting++;
        else out.items.push(it);
    }
    return out;
}

function ledgerLine(it) {
    if (it.kind === 'forge') {
        return it.older ? `- (older) ${it.rest}` : `- ${it.id} ${it.title} [${it.key}] · ${it.world} · par ${it.par} · ${it.rest}`;
    }
    const took = it.took ? `${it.took} (${it.par})` : `par ${it.par}`;
    return [`- \`${it.id}\` ${it.title}`, it.score || it.verdict, took, it.note ? `"${it.note}"` : 'no note',
        it.cards ? 'cards ' + it.cards : 'played ' + (it.played || 1), it.gaveUp && 'gave up ' + it.gaveUp,
        it.old ? `*(old, v${it.old})*` : it.on && 'on v' + it.on].filter(Boolean).join(' · ');
}

/* ── the ledger ── */

const RATINGS = 'RATINGS.md';
function readLedger(text) {
    const from = text.indexOf('\n## The ledger\n'), rows = [];
    let copy = '', build = '';
    for (const line of text.slice(from).split('\n')) {
        const h = line.match(/^### (Copy of [\d-]+) \(builds? v([\d.]+)/);
        if (h) { copy = h[1]; build = h[2]; continue; }
        const m = line.match(/^- `([\w-]+:\d+)` (.+?) · (\d+) · (.*)$/);
        if (!m) continue;
        rows.push({
            id: m[1], title: m[2], score: +m[3], rest: m[4], copy, line,
            v: m[4].match(/ on v([\d.]+)$/)?.[1] || build, old: /\*\(old, v[\d.]+\)\*$/.test(m[4]),
            note: m[4].match(/"(.*)"/)?.[1] || ''
        });
    }
    return rows;   // newest copy first, as the file is
}
const stale = row => {
    const r = G3.forge.REWORKED[row.id];
    return row.old || (!!r && older(row.v, r[0]));
};

/* ── what is printed ── */

// Where a hole is written, by its name in the source.
let SOURCE = null;
function sourceOf(id) {
    const name = holeAt(id)?.name;
    if (!name) return null;
    SOURCE ||= readdirSync(new URL('js/', root)).filter(f => /^(courses|portals|club-.*)\.js$/.test(f))
        .map(f => [f, read('js/' + f).split('\n')]);
    const quoted = [`'${name}'`, `"${name}"`, `'${name.replace(/'/g, "\\'")}'`];
    for (const [f, lines] of SOURCE) {
        const n = lines.findIndex(l => /\bname:|build\(/.test(l) && quoted.some(q => l.includes(q)));
        if (n >= 0) return `golf3d/js/${f}:${n + 1}`;
    }
    return null;
}
function brief(id, rows) {
    const mine = rows.filter(r => r.id === id), r = G3.forge.REWORKED[id], now = mine[0];
    const [course, n] = id.split(':');
    console.log(`\n${id} ${holeAt(id)?.name || now?.title || ''}${now ? ` · ${now.score}/10${stale(now) ? ' (before its last rework)' : ''}` : ''}`);
    if (now) console.log(`  says: ${now.note ? `"${now.note}"` : '(no note)'}`);
    for (const p of mine.slice(1)) console.log(`  before: ${p.score}/10, v${p.v}${p.note ? `, "${p.note}"` : ''}`);
    if (r) console.log(`  last rework: v${r[0]}, ${r[2]}`);
    console.log(`  source: ${sourceOf(id) || 'not found by name'} · play: golf3d/?course=${course}&hole=${+n + 1}`);
}
// Still to do: the newest score of a hole that is still there and was not reworked since.
function openRows(rows) {
    const seen = new Set();
    return rows.filter(r => !seen.has(r.id) && seen.add(r.id) && holeAt(r.id) && !stale(r))
        .sort((a, b) => a.score - b.score || a.id.localeCompare(b.id));
}

/* ── the commands ── */

function add(args) {
    const dry = args.includes('--dry-run'), src = args.find(a => a !== '--dry-run');
    if (!src) fail('Which file? `add paste.txt`, or `add -` for stdin.');
    const paste = parsePaste(readFileSync(src === '-' ? 0 : src, 'utf8'));
    const text = read(RATINGS), have = new Set(text.split('\n'));
    // The same score of the same hole on the same build, however the line was worded by hand.
    const filed = new Set(readLedger(text).map(r => [r.id, r.score, r.note, r.v].join('|')));
    const known = it => have.has(ledgerLine(it)) ||
        filed.has([it.id, it.score, it.note, it.on || paste.build].join('|'));
    const fresh = paste.items.filter(it => !known(it));
    const lines = fresh.map(ledgerLine);
    const released = fresh.filter(i => i.kind === 'released'), forge = fresh.filter(i => i.kind === 'forge');
    if (lines.length) {
        const day = new Date().toISOString().slice(0, 10);
        const count = [[forge.length, 'new map'], [released.length, 'released hole']]
            .map(([n, what]) => n && `${n} ${what}${n > 1 ? 's' : ''}`).filter(Boolean).join(' and ');
        const section = `### Copy of ${day} (build v${paste.build}), ${count}\n\n${lines.join('\n')}\n\n`;
        const mark = '\n## The ledger\n\n';
        if (!text.includes(mark)) fail('RATINGS.md has no "## The ledger" heading.');
        if (dry) console.log(section);
        else writeFileSync(new URL(RATINGS, root), text.replace(mark, () => mark + section));
    }
    console.log(`${dry ? 'Would file' : 'Filed'} ${lines.length} new, ${paste.items.length - lines.length} already in the ledger` +
        (paste.waiting ? `. Unrated or sent before: ${paste.waiting} of the forge's maps` : '') + '.');
    if (paste.unread.length) {
        console.log(`\nCOULD NOT READ ${paste.unread.length} lines. File them by hand:\n` + paste.unread.join('\n'));
        process.exitCode = 1;
    }
    for (const it of forge) {
        console.log('\n' + ledgerLine(it).slice(2));
        const m = G3.FORGE.maps.find(x => x.id === it.id && G3.forge.keyOf(x.id) === it.key);
        if (m) console.log('  gen ' + JSON.stringify(m.gen));
    }
    const rows = dry ? readLedger(text.replace('\n## The ledger\n', () => `\n## The ledger\n\n### Copy of now (build v${paste.build})\n${lines.join('\n')}\n`))
        : readLedger(read(RATINGS));
    const ids = paste.items.filter(i => i.kind === 'released').map(i => i.id);
    const todo = ids.filter(id => !stale(rows.find(r => r.id === id) || { id, v: paste.build }));
    todo.forEach(id => brief(id, rows));
    const gone = ids.filter(id => !todo.includes(id));
    if (gone.length) console.log(`\nReworked since they were scored, nothing to do: ${gone.join(' ')}`);
}

function done(args) {
    const [id, why] = args;
    if (!id || !why) fail('done <course:n> "One plain sentence on what changed."');
    if (!holeAt(id)) fail(`There is no hole ${id}. The number counts from 0, as in the paste.`);
    const [ma, mi, pa] = G3.VERSION.split('.').map(Number);
    // Newer than any build the old score can be from; ship.mjs only ever goes higher.
    const scored = readLedger(read(RATINGS)).filter(r => r.id === id).map(r => r.v);
    const v = scored.some(s => !older(s, G3.VERSION)) || !scored.length ? `${ma}.${mi}.${pa + 1}` : G3.VERSION;
    const at = new Date().toISOString().slice(0, 16) + 'Z';
    const line = `        '${id}': ['${v}', '${at}', '${why.replace(/\\/g, '\\\\').replace(/'/g, '’')}'],`;
    const file = new URL('js/forge.js', root), lines = readFileSync(file, 'utf8').split('\n');
    const top = lines.findIndex(l => l.includes('var REWORKED = {'));
    const was = lines.findIndex((l, i) => i > top && l.startsWith(`        '${id}': [`));
    if (was >= 0) {
        const last = !lines[was].trimEnd().endsWith(',');
        lines.splice(was, 1);
        if (last) lines[was - 1] = lines[was - 1].replace(/,\s*$/, '');
    }
    lines.splice(top + 1, 0, line);
    writeFileSync(file, lines.join('\n'));
    console.log(line.trim());
}

const [cmd, ...args] = process.argv.slice(2);
if (cmd === 'add') add(args);
else if (cmd === 'done') done(args);
else if (cmd === 'hole' && args.length) { const rows = readLedger(read(RATINGS)); args.forEach(id => brief(id, rows)); }
else if (cmd === 'open') {
    const rows = openRows(readLedger(read(RATINGS)));
    const show = r => console.log(`${String(r.score).padStart(2)}  ${r.id.padEnd(20)} ${r.title}${r.note ? ` · "${r.note}"` : ''}  [v${r.v}]`);
    console.log('To rework, worst first:');
    rows.filter(r => r.score < 7).forEach(show);
    console.log('\nLiked (7 or more). Do only what the note asks for:');
    rows.filter(r => r.score >= 7 && r.note).forEach(show);
} else fail('feedback.mjs add <file|-> [--dry-run] | open | hole <course:n>… | done <course:n> "what changed"');
