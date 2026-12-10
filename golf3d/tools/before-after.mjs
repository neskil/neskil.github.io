#!/usr/bin/env node
// The same camera on the same hole, before and after: one picture, the live
// build on top and the working tree under it.
//
//   node golf3d/tools/before-after.mjs alpine --hole 4 --shot 12,1.6,40@8,0.8,59
//   node golf3d/tools/before-after.mjs emberwood --hole 2 --shot 11,4,8@11,1,40 --shot 13,3.5,90@12.5,2,107
//   node golf3d/tools/before-after.mjs whinstone --hole 3 --views tee,hero --base HEAD~1
//
// `--shot eye@at` places a camera (turntable.html's `views=eye`), and may be
// given more than once; `--views` takes turntable's named views instead
// (tee, plan, n, e, s, w, graze, hero, and `approach`: from 20 units short of
// the cup on the line to the tee, `--near N` to change it). Without either it
// shoots tee and approach — the two that need no coordinates.
// `--base` is any git ref (default origin/master), checked out once into a
// worktree under the system temp folder and reused while it is the same
// commit. The pictures land outside the repo (`--out`, default
// <tmp>/rift-before-after) and are not committed.
//
// This is how a landform rework is shown (CLAUDE.md → "Landform moves"): the
// owner sees only the live site, so a before/after pair from where the hole is
// played is the review.

import { mkdir, writeFile, rm, copyFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { startServer, ROOT } from '../../tools/serve.mjs';
import { findChrome } from '../../tools/chrome.mjs';

const run = promisify(execFile);
const args = process.argv.slice(2);
function opt(name, dflt) {
    const i = args.indexOf('--' + name);
    return i >= 0 ? args[i + 1] : dflt;
}
function all(name) {
    const out = [];
    args.forEach((a, i) => { if (a === '--' + name) out.push(args[i + 1]); });
    return out;
}
const course = args.find((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--')));
if (!course) {
    console.error('usage: before-after.mjs <course> --hole N [--shot x,y,z@x,y,z ...] [--views tee,hero] [--base ref]');
    process.exit(2);
}
const hole = opt('hole', '1');
const base = opt('base', 'origin/master');
const tile = Number(opt('tile', 900));
const outDir = resolve(opt('out', join(tmpdir(), 'rift-before-after')));
const shots = all('shot').map((s) => {
    const [eye, at] = s.split('@');
    return { name: 'eye ' + eye, q: `views=eye&eye=${eye}&at=${at}` };
});
if (!shots.length) {
    (opt('views', 'tee,approach')).split(',').forEach((v) => shots.push({ name: v, q: `views=${v}` }));
}

async function git(...a) {
    return (await run('git', a, { cwd: ROOT, maxBuffer: 8 << 20 })).stdout.trim();
}

// A worktree of the base ref, reused while it is the same commit.
async function baseTree() {
    const sha = await git('rev-parse', base);
    const dir = join(tmpdir(), 'rift-base-' + sha.slice(0, 12));
    if (!existsSync(join(dir, 'golf3d'))) {
        await git('worktree', 'prune');
        await git('worktree', 'add', '--detach', '--force', dir, sha);
    }
    /* The camera is the working tree's: an older turntable.html may not
       know a view (`approach`) this one asks for, and the page is only the
       photographer — the hole and the renderer are still the base's own
       js/, which is what is being compared. */
    await copyFile(join(ROOT, 'golf3d', 'turntable.html'), join(dir, 'golf3d', 'turntable.html'));
    return { dir, sha };
}

async function shoot(chrome, origin, q, file) {
    const url = `${origin}/golf3d/turntable.html?course=${course}&hole=${hole}&tile=${tile}&${q}` +
        (opt('near') ? `&near=${opt('near')}` : '');
    await run(chrome, [
        '--headless=new', '--no-sandbox', '--disable-dev-shm-usage',
        '--enable-unsafe-swiftshader', '--use-gl=angle', '--use-angle=swiftshader',
        '--hide-scrollbars', '--mute-audio', '--no-first-run', '--disable-extensions',
        '--disable-background-networking', '--disable-component-update',
        `--window-size=${tile + 60},${Math.round(tile * 0.66) + 190}`,
        '--virtual-time-budget=120000',
        `--screenshot=${file}`, url
    ], { timeout: 300000, maxBuffer: 32 << 20 });
}

// Two stills one over the other, labelled, cropped to the tile.
async function stack(chrome, a, b, label, file) {
    const top = 87, h = Math.round(tile * 0.66);
    const html = join(outDir, '_stack.html');
    const cell = (src, tag) => `<div style="position:relative;width:${tile}px;height:${h}px;overflow:hidden">` +
        `<img src="${pathToFileURL(src)}" style="position:absolute;left:-12px;top:-${top}px">` +
        `<span style="position:absolute;left:8px;top:6px;background:#000a;color:#fff;font:600 15px monospace;padding:3px 7px">${tag}</span></div>`;
    await writeFile(html, `<body style="margin:0;background:#061220">${cell(a, 'BEFORE · ' + label)}` +
        `<div style="height:6px"></div>${cell(b, 'AFTER · ' + label)}</body>`);
    await run(chrome, ['--headless=new', '--no-sandbox', '--hide-scrollbars', '--allow-file-access-from-files',
        `--window-size=${tile},${2 * h + 6}`, `--screenshot=${file}`, pathToFileURL(html).href],
        { timeout: 120000 });
    await rm(html);
}

async function main() {
    await mkdir(outDir, { recursive: true });
    const chrome = findChrome();
    const { dir, sha } = await baseTree();
    const baseServe = await import(pathToFileURL(join(dir, 'tools', 'serve.mjs')).href);
    const now = await startServer(0), was = await baseServe.startServer(0);
    try {
        for (let i = 0; i < shots.length; i++) {
            const s = shots[i], stem = `${course}-${hole}-${i + 1}`;
            const a = join(outDir, stem + '-before.png'), b = join(outDir, stem + '-after.png');
            await shoot(chrome, was.origin, s.q, a);
            await shoot(chrome, now.origin, s.q, b);
            const out = join(outDir, stem + '.png');
            await stack(chrome, a, b, `${course} ${hole} · ${s.name}`, out);
            console.log(`${out}   (before = ${base} ${sha.slice(0, 7)})`);
        }
    } finally {
        await now.close();
        await was.close();
    }
}

main().catch((e) => { console.error(e); process.exit(1); });
