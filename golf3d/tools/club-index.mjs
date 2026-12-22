#!/usr/bin/env node
// Writes js/clubs.js: what the picker needs to know about every real course
// before its ground is fetched — the club's pin, its courses, hole names and pars
// and which file holds the data. index.html loads that instead of the ground
// files (674 KB gzipped of a 2.4 MB page, for courses most rounds never open);
// courses.js → loadClub fetches a club's own file when it is first played.
//
//   node golf3d/tools/club-index.mjs
//
// Run it after auto-course.mjs, or after changing a deferred hole's name or par or a club's
// description. tests.html fails if the file no longer matches the courses.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const js = join(dirname(fileURLToPath(import.meta.url)), '..', 'js');
const page = readFileSync(join(js, '..', 'tests.html'), 'utf8');
const clubFiles = [...page.matchAll(/<script [^>]*\bjs\/(club-[\w-]+\.js)"/g)].map((m) => m[1]);
const onDisk = readdirSync(js).filter((f) => /^club-[\w-]+\.js$/.test(f));
const missing = onDisk.filter((f) => !clubFiles.includes(f));
if (missing.length) { console.error(`tests.html does not load ${missing.join(', ')}`); process.exit(1); }

const ctx = vm.createContext({ console, atob, Buffer });
ctx.window = ctx;
// Keep terrain calculations in the VM off the global proxy (as in check-holes).
vm.runInContext('const Math = globalThis.Math; const G3 = window.G3 = {};', ctx);
const run = (f) => vm.runInContext(readFileSync(join(js, f), 'utf8'), ctx, { filename: f });
for (const f of ['config.js', 'themes.js', 'physics.js', 'courses.js', 'tour-ground.js', 'sveg-ground.js', 'tyreso-ground.js']) run(f);
const metas = [];
const add = ctx.G3.addAutoClub;
let from = '';
ctx.G3.addAutoClub = (meta, ground) => { metas.push({ file: from, meta }); add(meta, ground); };
for (const f of clubFiles) { from = f; run(f); }

const files = { sveg: 'sveg-ground.js', tyreso: 'tyreso-ground.js' };
for (const m of metas) files[m.meta.club.id] = m.file;
// The catalogue needs a scorecard even for courses built on first use.
// Eager courses already carry these fields. Keep one line per course.
const cards = [];
for (const c of ctx.G3.COURSES) {
    if (!Object.getOwnPropertyDescriptor(c, 'holes').get) continue;
    const holes = c.holes.map(({ name, par }) => ({ name, par }));
    cards.push(`        ${JSON.stringify(c.id)}: ${JSON.stringify(holes)}`);
}

const text = `/* Scorecards for deferred courses and the index of real clubs.
   Written by golf3d/tools/club-index.mjs: do not edit by hand. */
(function (G3) {
    'use strict';
    G3.CLUB_FILES = ${JSON.stringify(files)};
    G3.COURSE_CARDS = {
${cards.join(',\n')}
    };
${metas.map((m) => `    G3.addAutoClub(${JSON.stringify(m.meta)}, null);`).join('\n')}
})(window.G3);
`;
writeFileSync(join(js, 'clubs.js'), text);
console.log(`wrote js/clubs.js (${(text.length / 1024).toFixed(1)} KB): ${Object.keys(files).length} clubs, ${cards.length} scorecards`);
