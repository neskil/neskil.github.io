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
// differ only in version numbers, taking the higher, and the ones where both
// sides only added <script> tags to the same list, keeping both. It leaves
// every other conflict in the file for a person (or a session) to read.
//
// It never commits. When it is done it says what is left:
//   - conflicts that are not version-only, still marked in the files;
//   - the version to bump *past* (both sides used numbers; the merge result
//     needs a new one above the higher, in every place the project lists);
// then commit, run the suites, and `node tools/check-merges.mjs` before pushing.

import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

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

/* Two sessions each added a js file at the same spot of a page's script list.
   Both are wanted: ours first, then theirs. Only where every line of the block
   is a script tag and neither side took one of the base's out. */
const SCRIPT_RE = /^\s*<script (?:defer )?src=["]([^"?]+)(?:\?v=[^"]*)?"><\/script>\s*$/;
function unionScripts(ours, base, theirs) {
    const read = (s) => s.split('\n').filter((l) => l.trim()).map((l) => ({ l, src: SCRIPT_RE.exec(l)?.[1] }));
    const [a, o, b] = [ours, base, theirs].map(read);
    if ([...a, ...o, ...b].some((x) => !x.src)) return null;
    const has = (list, x) => list.some((y) => y.src === x.src);
    if (!o.every((x) => has(a, x) && has(b, x))) return null;
    return [...a, ...b.filter((x) => !has(a, x))].map((x) => x.l + '\n').join('');
}

/* Every ?v= in a page changes with every release, so two branches that each
   touched one line of a script list conflict over the whole list. Give all
   three sides the same version and let git merge the block again: what is left
   is what the two sides really both changed, and new tags at the same spot are
   kept from both. */
const BLOCK_RE = /^<<<<<<< [^\n]*\n([\s\S]*?)^\|\|\|\|\|\|\| [^\n]*\n([\s\S]*?)^=======\n([\s\S]*?)^>>>>>>> [^\n]*(?:\n|$)/gm;
function mergeUnversioned(ours, base, theirs) {
    const version = [ours, theirs].flatMap((s) => (s.match(/\?v=\d+\.\d+\.\d+/g) || []).map((v) => v.slice(3)))
        .sort(cmp).pop();
    if (!version || /\r/.test(ours + base + theirs)) return null;
    const dir = mkdtempSync(join(tmpdir(), 'merge-'));
    let text;
    try {
        const files = [ours, base, theirs].map((s, i) => {
            const f = join(dir, String(i));
            writeFileSync(f, s.replace(/\?v=\d+\.\d+\.\d+/g, `?v=${version}`));
            return f;
        });
        // Exits with the number of conflicts; 128 and up is a real error.
        const r = spawnSync('git', ['merge-file', '-p', '--diff3', '-L', 'ours', '-L', 'base', '-L', 'theirs', ...files], { encoding: 'utf8' });
        if (r.status === null || r.status >= 128) return null;
        text = r.stdout;
    } finally {
        rmSync(dir, { recursive: true, force: true });
    }
    let open = 0, lists = 0;
    text = text.replace(BLOCK_RE, (block, a, o, b) => {
        const both = unionScripts(a, o, b);
        if (both === null) { open++; return block; }
        lists++;
        return both;
    });
    return { text, version, open, lists };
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
const merged = tryGit('-c', 'merge.conflictStyle=diff3', 'merge', '--no-ff', '--no-commit', ref);
const unmerged = git('diff', '--name-only', '--diff-filter=U').split('\n').filter(Boolean);
if (merged.ok && !unmerged.length) {
    console.log(`Merged ${ref} with no conflicts (not committed yet).`);
}
if (!merged.ok && !unmerged.length) {
    console.error(merged.out);
    process.exit(2);
}

let settled = 0, lists = 0, highest = null;
const left = [];
for (const file of unmerged) {
    const text = readFileSync(file, 'utf8');
    let open = 0;
    // <<<<<<< ours … [||||||| base …] ======= theirs >>>>>>> (LF or CRLF)
    const out = text.replace(/^<<<<<<< [^\r\n]*\r?\n([\s\S]*?)(?:^\|\|\|\|\|\|\| [^\r\n]*\r?\n([\s\S]*?))?^=======\r?\n([\s\S]*?)^>>>>>>> [^\r\n]*(?:\r?\n|$)/gm,
        (block, ours, base, theirs) => {
            if (mask(ours) !== mask(theirs)) {
                const again = base === undefined ? null : mergeUnversioned(ours, base, theirs);
                if (!again) { open++; return block; }
                if (again.version && (!highest || cmp(again.version, highest) > 0)) highest = again.version;
                open += again.open;
                lists += again.lists;
                if (!again.open) settled++;
                return again.text;
            }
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
if (lists) console.log(`Kept both sides' <script> tags in ${lists} list(s): check the order if one file needs the other.`);
if (highest) console.log(`Both sides set version numbers: the merge needs one above ${highest} — run: node tools/bump-version.mjs <project> --past ${highest}.`);
if (left.length) {
    console.log('\nStill conflicted — read both sides and combine them by hand; never `git checkout --ours/--theirs` a file:');
    for (const l of left) console.log('  ' + l);
    process.exit(1);
}
console.log('\nNo conflicts left. Next: bump the version if asked above, commit, run the suites, then `node tools/check-merges.mjs`.');
