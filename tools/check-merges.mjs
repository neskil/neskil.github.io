#!/usr/bin/env node
// Did a merge drop somebody's work?
//
//   node tools/check-merges.mjs                 # the merge you are about to push (HEAD, if it is one)
//   node tools/check-merges.mjs origin/master..HEAD   # every merge in a range
//   node tools/check-merges.mjs --last 40       # the last 40 merges in master's history, side branches included
//   node tools/check-merges.mjs <sha> [<sha>…]  # particular merges
//
// The failure it exists for (.agents/AGENTS.md → "Merging master"): a conflict
// that looked like nothing but version strings gets resolved with
// `git checkout --ours <file>` (or --theirs, or `git checkout <branch> -- <file>`),
// which takes that side's *whole file*, not just the conflicting lines. Every
// other change the losing side made to that file vanishes. The merge commits
// cleanly, the suites may still pass, and the owner finds out on the phone
// that a fix they were told had shipped is gone.
//
// How it looks: for each merge M with parents A and B and merge base O, every
// line either side *added* since O (git diff O..A, O..B) should still be
// somewhere in M's copy of that file. The one legitimate way to lose one is a
// real conflict: the other side edited the same lines, and the resolution
// chose. So a lost line is excused only where the other side's own diff
// touched the same place in O (give or take NEAR lines); anywhere else it is
// a drop.
// Version strings (?v=, G3.VERSION and friends) are masked before comparing,
// because bumping past the other side's version is the *correct* resolution
// and rewrites exactly those lines. Blank and punctuation-only lines are
// ignored.
//
// Exit code 1 if any merge looks like it dropped work. Dependency-free.

import { execFileSync } from 'node:child_process';

function git(...args) {
    return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
}
function tryGit(...args) {
    try { return git(...args); } catch { return null; }
}

// Version strings in any of the shapes the site's projects use.
const VERSION_RES = [
    /\?v=[0-9][0-9A-Za-z.\-]*/g,
    /\bv?\d+\.\d+\.\d+\b/g,
];
function mask(line) {
    let s = line;
    for (const re of VERSION_RES) s = s.replace(re, '<V>');
    return s.trim();
}
function meaningful(line) {
    const s = line.trim();
    return s.length >= 4 && /[A-Za-z0-9]/.test(s);
}

// file → { lines: [{ text, at }], spans: [[from, to]] }, from a unified diff
// with no context. `at` and the spans are line numbers in the merge base, so
// the two sides' changes can be laid against each other.
function changes(from, to) {
    const out = new Map();
    const diff = tryGit('diff', '--no-color', '--no-renames', '--unified=0', from, to);
    if (diff === null) return out;
    let file = null, at = 0;
    for (const line of diff.split('\n')) {
        if (line.startsWith('+++ ')) {
            file = line === '+++ /dev/null' ? null : line.slice(6);   // "+++ b/<path>"
            if (file && !out.has(file)) out.set(file, { lines: [], spans: [] });
        } else if (line.startsWith('@@')) {
            const m = /^@@ -(\d+)(?:,(\d+))?/.exec(line);
            at = Number(m[1]);
            const n = m[2] === undefined ? 1 : Number(m[2]);
            if (file) out.get(file).spans.push([at, at + Math.max(n, 1) - 1]);
        } else if (file && line.startsWith('+') && !line.startsWith('+++')) {
            const body = line.slice(1);
            if (meaningful(body)) out.get(file).lines.push({ text: body, at });
        }
    }
    return out;
}
// Lines of slack either way: a resolution often reflows a line or two round
// the conflict it settled.
const NEAR = 3;
function overlaps(at, spans) {
    return spans.some(([a, b]) => at >= a - NEAR && at <= b + NEAR);
}

function fileAt(rev, path) {
    return tryGit('show', `${rev}:${path}`);
}

const MARKER_LINE_RE = /^(?:<<<<<<< |>>>>>>> )/;

function findConflictMarkers(text) {
    const lines = text.split(/\r?\n/), hits = [];
    for (let i = 0; i < lines.length; i++) {
        if (MARKER_LINE_RE.test(lines[i])) hits.push({ line: i + 1, text: lines[i] });
    }
    return hits;
}

function checkMerge(sha) {
    const parents = git('rev-list', '--parents', '-n', '1', sha).trim().split(/\s+/).slice(1);
    if (parents.length < 2) return null;
    const [a, b] = parents;
    const base = tryGit('merge-base', a, b);
    if (!base) return null;
    const o = base.trim();
    const sides = [
        { name: 'first parent', rev: a, ch: changes(o, a) },
        { name: 'second parent', rev: b, ch: changes(o, b) },
    ];
    const drops = [];
    const markers = [];
    const checkedMarkers = new Set();
    let resolved = 0;
    sides.forEach((side, i) => {
        const other = sides[1 - i];
        for (const [path, c] of side.ch) {
            const merged = fileAt(sha, path);
            if (merged !== null && !checkedMarkers.has(path)) {
                checkedMarkers.add(path);
                const hits = findConflictMarkers(merged);
                if (hits.length) markers.push({ path, hits });
            }
            if (!c.lines.length) continue;
            if (merged === null) {
                // Deleted in the merge. Only a drop if the other side did not delete it.
                if (fileAt(other.rev, path) !== null) drops.push({ side, path, lost: c.lines.map((l) => l.text), deleted: true });
                continue;
            }
            const have = new Set(merged.split('\n').map(mask));
            const theirs = other.ch.get(path);
            const lost = [];
            for (const l of c.lines) {
                if (have.has(mask(l.text))) continue;
                // Where the other side edited the same lines, losing this one is
                // how the conflict was settled; anywhere else it is a drop.
                if (theirs && overlaps(l.at, theirs.spans)) resolved++;
                else lost.push(l.text);
            }
            if (lost.length) drops.push({ side, path, lost, deleted: false });
        }
    });
    return { sha, subject: git('log', '-1', '--format=%s', sha).trim(), drops, markers, resolved };
}

function mergesIn(args) {
    const lastAt = args.indexOf('--last');
    if (lastAt >= 0) {
        const n = Number(args[lastAt + 1]) || 20;
        const ref = tryGit('rev-parse', '--verify', '-q', 'origin/master') ? 'origin/master' : 'HEAD';
        return git('rev-list', '--merges', '-n', String(n), ref).trim().split('\n').filter(Boolean);
    }
    if (!args.length) {
        const head = git('rev-parse', 'HEAD').trim();
        const n = git('rev-list', '--parents', '-n', '1', head).trim().split(/\s+/).length - 1;
        return n >= 2 ? [head] : [];
    }
    const out = [];
    for (const a of args) {
        if (a.includes('..')) out.push(...git('rev-list', '--merges', a).trim().split('\n').filter(Boolean));
        else out.push(git('rev-parse', a).trim());
    }
    return out;
}

const merges = mergesIn(process.argv.slice(2));
if (!merges.length) {
    console.log('No merge commits to check.');
    process.exit(0);
}
let bad = 0;
for (const sha of merges) {
    const r = checkMerge(sha);
    if (!r) continue;
    if (!r.drops.length && !r.markers.length) {
        console.log(`ok    ${sha.slice(0, 9)} ${r.subject}${r.resolved ? `  (${r.resolved} line(s) settled where both sides edited the same lines)` : ''}`);
        continue;
    }
    bad++;
    const tag = r.drops.length && r.markers.length ? 'BAD ' : r.markers.length ? 'MARK' : 'DROP';
    console.log(`${tag}  ${sha.slice(0, 9)} ${r.subject}`);
    for (const m of r.markers) {
        console.log(`        ${m.path} — ${m.hits.length} committed conflict marker line(s)`);
        for (const h of m.hits.slice(0, 4)) console.log(`          L${h.line}: ${h.text.trim().slice(0, 110)}`);
        if (m.hits.length > 4) console.log(`          … and ${m.hits.length - 4} more`);
    }
    for (const f of r.drops) {
        const why = f.deleted ? 'file deleted by the merge' : `${f.lost.length} line(s) lost, where the other side had not touched them`;
        console.log(`        ${f.path} — ${f.side.name} (${f.side.rev.slice(0, 9)}): ${why}`);
        for (const l of f.lost.slice(0, 4)) console.log(`          - ${l.trim().slice(0, 110)}`);
        if (f.lost.length > 4) console.log(`          … and ${f.lost.length - 4} more`);
    }
}
if (bad) {
    console.log(`\n${bad} merge(s) failed verification (dropped work or committed conflict markers). See .agents/AGENTS.md → "Merging master".`);
    process.exit(1);
}
console.log(`\n${merges.length} merge(s) checked — nothing dropped, no conflict markers.`);
