#!/usr/bin/env node
// Writes js/clubs.js: what the picker needs to know about every real course
// before its ground is fetched — the club's pin, its courses, each hole's par
// and which file holds the data. index.html loads that instead of the ground
// files (674 KB gzipped of a 2.4 MB page, for courses most rounds never open);
// courses.js → loadClub fetches a club's own file when it is first played.
//
//   node golf3d/tools/club-index.mjs
//
// Run it after auto-course.mjs, or after changing a hole's par or a club's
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
const run = (f) => vm.runInContext(readFileSync(join(js, f), 'utf8'), ctx, { filename: f });
for (const f of ['config.js', 'themes.js', 'physics.js', 'courses.js', 'tour-ground.js', 'sveg-ground.js', 'tyreso-ground.js']) run(f);
const metas = [];
const add = ctx.G3.addAutoClub;
let from = '';
ctx.G3.addAutoClub = (meta, ground) => { metas.push({ file: from, meta }); add(meta, ground); };
for (const f of clubFiles) { from = f; run(f); }

const files = { sveg: 'sveg-ground.js', tyreso: 'tyreso-ground.js' };
for (const m of metas) files[m.meta.club.id] = m.file;
const pars = {};
for (const c of ctx.G3.COURSES) if (c.real) pars[c.id] = c.holes.map((h) => h.par);

const text = `/* What the game knows about its real courses before their ground is fetched.
   Written by golf3d/tools/club-index.mjs: do not edit by hand. */
(function (G3) {
    'use strict';
    G3.CLUB_FILES = ${JSON.stringify(files)};
    G3.REAL_PARS = ${JSON.stringify(pars)};
${metas.map((m) => `    G3.addAutoClub(${JSON.stringify(m.meta)}, null);`).join('\n')}
})(window.G3);
`;
writeFileSync(join(js, 'clubs.js'), text);
console.log(`wrote js/clubs.js (${(text.length / 1024).toFixed(1)} KB): ${Object.keys(files).length} clubs, ${Object.keys(pars).length} courses`);
