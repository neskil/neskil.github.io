# Cut the ground round each tee out of Lantmäteriet's 1 m height model, for a
# course whose tees stand on built-up banks the course grid is too coarse for.
# usage: python3 -I tee-banks.py dtm.npy tees.json     (cogwin.py writes the .npy)
#   tees.json lists `tees`: { n, at: [N, E], bearing, w, l, y }, half width and
#   half length in metres, y the level of the top. `half` (metres) is how far
#   round it to cut, 20 if left out. Fills in `ground` for each: heights in cm over `base`,
#   1 m apart, rows from the north. Heights © Lantmäteriet, CC BY 4.0.
import sys, json, numpy as np
z = np.load(sys.argv[1]); m = json.load(open(sys.argv[1] + '.json'))
doc = json.load(open(sys.argv[2]))
for t in doc['tees']:
    n, e = t['at']; r = t.get('half', 20)
    c0 = int(round(e - r - m['E0'])); r0 = int(round(m['N1'] - n - r))
    g = z[r0:r0 + 2 * r + 1, c0:c0 + 2 * r + 1]
    base = float(np.floor(g.min()))
    t['ground'] = {'E': m['E0'] + c0 + 0.5, 'N': m['N1'] - r0 - 0.5, 'n': 2 * r + 1, 'base': base,
                   'cm': [int(v) for v in np.round((g - base) * 100).ravel()]}
head = {k: v for k, v in doc.items() if k != 'tees'}
with open(sys.argv[2], 'w') as f:
    f.write('{' + ''.join(json.dumps(k) + ': ' + json.dumps(v, ensure_ascii=False) + ',\n' for k, v in head.items()))
    f.write('"tees": [\n' + ',\n'.join(json.dumps(t, separators=(',', ':')) for t in doc['tees']) + '\n]}\n')
