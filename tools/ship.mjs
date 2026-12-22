#!/usr/bin/env node
// Land the branch you are on on master, in seconds.
//
//   node tools/ship.mjs "bigger swing path" [--trailer "Key: value"]…
//   node tools/ship.mjs "bigger swing path" --dry-run    # everything but the pushes
//
// Several sessions push master at once, so a merge that takes minutes to check
// is refused again and again. This keeps the time between fetching master and
// pushing it down to the quick checks, and starts over by itself when master
// has moved:
//
//   1. merge origin/master into this branch (tools/merge-master.mjs);
//   2. bump the version past master's, for each project whose pages this
//      branch changes, unless it is past it already;
//   3. check the result: check-merges, check-site, a syntax check of the
//      scripts this branch changes and, for golf3d, its ui suite and a real
//      load of the page (tools/smoke.mjs);
//   4. push it to master, then the branch.
//
// Test what you changed before you run it. The full suites are CI's, after the
// push, and every push gets its own verdict: step 0 says if the last was red.
//
// A conflict merge-master cannot settle stops it with the merge open. Combine
// the two sides, `git add` and commit, and run it again.

import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { VERSIONED } from './versions.mjs';
import { ROOT } from './serve.mjs';

const TRIES = 6;
const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024 }).trim();
const ok = (...args) => spawnSync('git', args, { cwd: ROOT, stdio: 'ignore' }).status === 0;
const tool = (name, ...args) => {
    const r = spawnSync(process.execPath, [`tools/${name}`, ...args], { cwd: ROOT, encoding: 'utf8' });
    return { ok: r.status === 0, out: `${r.stdout}${r.stderr}`.trim() };
};
function stop(why, out) {
    if (out) console.error(out);
    console.error(`\nNot shipped: ${why}`);
    process.exit(1);
}
const cmp = (a, b) => {
    const x = a.split('.').map(Number), y = b.split('.').map(Number);
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
};

const args = process.argv.slice(2), trailers = [];
let dry = false, summary = '';
while (args.length) {
    const a = args.shift();
    if (a === '--dry-run') dry = true;
    else if (a === '--trailer') trailers.push('--trailer', args.shift() || '');
    else if (a.startsWith('--') || summary) stop(`unknown argument "${a}"`);
    else summary = a;
}
if (!summary) stop('say what is being shipped: node tools/ship.mjs "<summary>"');
const branch = git('rev-parse', '--abbrev-ref', 'HEAD');
if (branch === 'master' || branch === 'HEAD') stop('run it on your session branch, not on master');
if (git('status', '--porcelain', '--untracked-files=no')) stop('commit your work (or finish the open merge) first');

/** What the last finished CI run on master said. Never blocks: no gh, no answer. */
function lastCi() {
    const gh = (path, jq) => {
        const r = spawnSync('gh', ['api', path, '--jq', jq], { cwd: ROOT, encoding: 'utf8', timeout: 15000 });
        return r.status === 0 ? r.stdout.trim() : '';
    };
    const repo = 'repos/neskil/neskil.github.io/actions';
    const run = gh(`${repo}/workflows/ci.yml/runs?branch=master&event=push&per_page=20`,
        '[.workflow_runs[] | select(.conclusion == "success" or .conclusion == "failure")][0] | select(. != null) | [.conclusion, .id, .head_sha[0:8], .html_url] | @tsv');
    if (!run) return;
    const [conclusion, id, sha, url] = run.split('\t');
    if (conclusion === 'success') { console.log(`CI: master was green at ${sha}.`); return; }
    const jobs = gh(`${repo}/runs/${id}/jobs?per_page=50`, '[.jobs[] | select(.conclusion == "failure") | .name] | join(", ")');
    console.log(`CI: master is RED since ${sha} or before (${jobs}). ${url}\n    If that was your change, fix it now. If not, say so in your reply.`);
}

/** Bump each project this branch changes for a visitor, where master has caught up. */
function bump() {
    const changed = git('diff', '--name-only', 'origin/master').split('\n');
    const done = [];
    for (const p of VERSIONED) {
        const seen = changed.some((f) => f.startsWith(`${p.dir}/`) && !/\.md$|tests\.html$|^[^/]+\/tools\//.test(f));
        if (!seen) continue;
        const theirs = git('show', `origin/master:${p.src}`).match(p.re)[2];
        const now = () => readFileSync(join(ROOT, p.src), 'utf8').match(p.re)[2];
        // A union of script lists can leave mixed ?v= strings, so write them all either way.
        const r = cmp(now(), theirs) > 0 ? tool('bump-version.mjs', p.dir, now()) : tool('bump-version.mjs', p.dir, '--past', theirs);
        if (!r.ok) stop('the version bump failed', r.out);
        done.push(`${p.dir === 'golf3d' ? '' : p.dir + ' '}v${now()}`);
    }
    return done.join(', ');
}

function check() {
    const changed = git('diff', '--name-only', '--diff-filter=d', 'origin/master', 'HEAD').split('\n');
    for (const f of changed.filter((f) => /\.(js|mjs)$/.test(f) && !f.includes('vendor/'))) {
        const r = spawnSync(process.execPath, ['--check', f], { cwd: ROOT, encoding: 'utf8' });
        // A page's ES module with a .js name is not one to Node: leave those to the page.
        if (r.status !== 0 && !/Cannot use import statement|Unexpected token 'export'|import\.meta/.test(r.stderr)) stop(`${f} does not parse`, r.stderr);
    }
    const jobs = [['check-merges.mjs'], ['check-site.mjs']];
    if (changed.some((f) => f.startsWith('golf3d/'))) jobs.push(['run-tests.mjs', 'golf3d/ui-tests.html'], ['smoke.mjs', 'golf3d/index.html']);
    for (const job of jobs) {
        const r = tool(...job);
        if (!r.ok) stop(`${job.join(' ')} is red`, r.out);
        console.log(`  ok  ${job.join(' ')}`);
    }
}

lastCi();
for (let n = 1; n <= TRIES; n++) {
    git('fetch', '-q', 'origin', 'master');
    const merging = !ok('merge-base', '--is-ancestor', 'origin/master', 'HEAD');
    if (merging) {
        const r = tool('merge-master.mjs');
        if (!r.ok) stop('combine the conflicts above, commit the merge, and run this again', r.out);
        // A list it kept both sides of is worth a look; the rest is routine.
        for (const l of r.out.split('\n')) if (l.startsWith('Kept both')) console.log(l);
    }
    if (!git('diff', '--name-only', 'origin/master')) stop('there is nothing here that master does not have');
    const versions = bump();
    const tag = versions && ` (${versions})`;
    if (merging || git('status', '--porcelain', '--untracked-files=no')) {
        git('commit', '-q', '-a', '-m', merging ? `merge: ${summary}${tag}` : `chore: ${versions}`, ...trailers);
    }
    check();
    if (dry) { console.log(`\nDry run: ${git('rev-parse', '--short', 'HEAD')}${tag} is ready, nothing pushed.`); process.exit(0); }
    const push = spawnSync('git', ['push', 'origin', 'HEAD:refs/heads/master'], { cwd: ROOT, encoding: 'utf8' });
    if (push.status === 0) {
        const own = ok('push', '-u', 'origin', branch);
        console.log(`\nShipped ${git('rev-parse', '--short', 'HEAD')}${tag} to master.${own ? '' : ` Pushing ${branch} itself failed: push it by hand.`}`);
        process.exit(0);
    }
    if (!/rejected|fetch first|non-fast-forward|cannot lock ref/.test(push.stderr)) stop('the push failed', push.stderr);
    console.log(`master moved while this was being checked. Again (${n + 1} of ${TRIES}).`);
}
stop(`master moved ${TRIES} times in a row. Run this again.`);
