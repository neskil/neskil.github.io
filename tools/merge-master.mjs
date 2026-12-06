#!/usr/bin/env node
// Merge origin/master into the branch you are on, settling the conflicts that
// are only version strings — hunk by hunk, never file by file — and checking
// that nothing was dropped.
//
//   node tools/merge-master.mjs              # fetch, merge origin/master, settle versions
//   node tools/merge-master.mjs <ref>        # merge something else (a feature branch into master)
//
// Why it exists (.agents/AGENTS.md → "Merging master"): the owner's sessions
// run in parallel, so master moves under every one of them and the merge
// almost always conflicts on the same few lines — G3.VERSION and the ?v=
// strings. Resolving that with `git checkout --ours <file>` takes the whole
// file from one side and silently throws away everything else the other side
// changed in it. This settles exactly the conflict blocks whose two sides
// differ only in version numbers, taking the higher, and leaves every other
// conflict in the file for a person (or a session) to read.
//
// It never commits. When it is done it says what is left:
//   - conflicts that are not version-only, still marked in the files;
//   - the version to bump *past* (both sides used numbers; the merge result
//     needs a new one above the higher, in every place the project lists);
// then commit, run the suites, and `node tools/check-merges.mjs` before pushing.

import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';

function git(...args) {
    return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 });
}
function tryGit(...args) {
    try { return { ok: true, out: git(...args) }; } catch (e) { return { ok: false, out: String(e.stdout || '') + String(e.stderr || '') }; }
}

const VERSION_RE = /\d+\.\d+\.\d+/g;
const MARKER_RE = /^(?:<<<<<<< |>>>>>>> )/m;
function mask(s) {
    return s.replace(/\r\n/g, '\n').replace(/\?v=[0-9][0-9A-Za-z.\-]*/g, '?v=<V>').replace(VERSION_RE, '<V>');
}
function cmp(a, b) {
    const x = a.split('.').map(Number), y = b.split('.').map(Number);
    for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
    return 0;
}
function top(text) {
    let best = null;
    for (const v of text.match(VERSION_RE) || []) if (!best || cmp(v, best) > 0) best = v;
    return best;
}

const ref = process.argv[2] || 'origin/master';
if (git('status', '--porcelain', '--untracked-files=no').trim()) {
    console.error('The working tree has uncommitted changes. Commit them first: a merge on top of them is how work gets lost.');
    process.exit(2);
}
if (ref.startsWith('origin/')) {
    const r = tryGit('fetch', 'origin', ref.slice('origin/'.length));
    if (!r.ok) { console.error(r.out); process.exit(2); }
}
const merged = tryGit('merge', '--no-ff', '--no-commit', ref);
const unmerged = git('diff', '--name-only', '--diff-filter=U').split('\n').filter(Boolean);
if (merged.ok && !unmerged.length) {
    console.log(`Merged ${ref} with no conflicts (not committed yet).`);
}
if (!merged.ok && !unmerged.length) {
    console.error(merged.out);
    process.exit(2);
}

let settled = 0, highest = null;
const left = [];
for (const file of unmerged) {
    const text = readFileSync(file, 'utf8');
    let open = 0;
    // <<<<<<< ours … [||||||| base …] ======= theirs >>>>>>> (LF or CRLF)
    const out = text.replace(/^<<<<<<< [^\r\n]*\r?\n([\s\S]*?)(?:^\|\|\|\|\|\|\| [^\r\n]*\r?\n[\s\S]*?)?^=======\r?\n([\s\S]*?)^>>>>>>> [^\r\n]*(?:\r?\n|$)/gm,
        (block, ours, theirs) => {
            if (mask(ours) !== mask(theirs)) { open++; return block; }
            const a = top(ours), b = top(theirs);
            const pick = !b || (a && cmp(a, b) >= 0) ? ours : theirs;
            const v = top(pick);
            if (v && (!highest || cmp(v, highest) > 0)) highest = v;
            settled++;
            return pick;
        });
    if (out !== text) writeFileSync(file, out);
    // Never stage a file that still carries conflict markers — even if a block
    // did not match the pattern above, leaving it unmerged stops a plain commit
    // from shipping markers.
    const stillMarked = MARKER_RE.test(out);
    if (open || stillMarked) {
        const detail = open ? `${open} conflict${open > 1 ? 's' : ''}` : 'unresolved conflict markers';
        left.push(`${file} (${detail})`);
    } else {
        git('add', '--', file);
    }
}

if (settled) console.log(`Settled ${settled} version-only conflict block(s), each to the higher version.`);
if (highest) console.log(`Both sides set version numbers: the merge needs one above ${highest} — run: node tools/bump-version.mjs <project> --past ${highest}.`);
if (left.length) {
    console.log('\nStill conflicted — read both sides and combine them by hand; never `git checkout --ours/--theirs` a file:');
    for (const l of left) console.log('  ' + l);
    process.exit(1);
}
console.log('\nNo conflicts left. Next: bump the version if asked above, commit, run the suites, then `node tools/check-merges.mjs`.');
