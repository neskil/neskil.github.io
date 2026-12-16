// Dump a baked club's ground (holes, trees, water) to JSON for plotclub.py.
const fs = require('fs');
let got;
global.window = { G3: { addAutoClub: (meta, raw) => { got = { meta, raw }; } } };
eval(fs.readFileSync(process.argv[2], 'utf8'));
const r = got.raw;
console.log(Object.keys(r).map((k) => k + ':' + (Array.isArray(r[k]) ? 'arr' + r[k].length : typeof r[k])).join(' '));
fs.writeFileSync(process.argv[3], JSON.stringify(r));
