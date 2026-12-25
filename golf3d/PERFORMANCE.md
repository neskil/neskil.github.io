# Performance log

One row a hole and device each week, so a slow creep shows. The weekly run
(Fridays) appends to it; anybody may after a change that moves the numbers.
The tool and what it counts: README → "Fewer draws, and each device its own
limits". What was cut and what is left: [REFACTOR.md](REFACTOR.md).

**Method, the same every time**: the standard holes, on the two devices, after
the week's changes.

```sh
node golf3d/tools/perf-budget.mjs --device ipad
node golf3d/tools/perf-budget.mjs --device android
```

Counts, not speed: they are the same on every machine, and nothing here was
measured on a real phone or iPad. "Draws" is the main pass + the shadow pass,
"k tris" the same, "MB" is geometry memory. A hole's MB includes what the page
has already loaded for the holes before it, so compare only whole runs.

## 2026-12-25, v1.545.0 (first entry)

| Hole | iPad draws | iPad k tris | MB | Android draws | Android k tris |
| --- | --- | --- | --- | --- | --- |
| Sveg 1 | 251 + 37 | 907 + 218 | 66.8 | 226 + 37 | 676 + 213 |
| Sveg 3 | 219 + 45 | 1168 + 564 | 79.3 | 198 + 45 | 846 + 560 |
| Mariestad 1 | 306 + 59 | 1158 + 272 | 173.4 | 254 + 59 | 927 + 256 |
| Båstad 7 | 264 + 36 | 1342 + 500 | 216.7 | 231 + 36 | 1097 + 481 |
| Landeryd 5 | 342 + 44 | 1518 + 231 | 240.6 | 251 + 44 | 1083 + 188 |
| Åda 7 | 520 + 57 | 2594 + 378 | 235.1 | 437 + 57 | 2174 + 328 |
| Tyresö 2 | 278 + 66 | 1156 + 368 | 114.2 | 248 + 66 | 1062 + 368 |
| Blossom 5 | 243 + 57 | 571 + 297 | 28.4 | 225 + 57 | 448 + 297 |
| Parkland 2 | 214 + 50 | 481 + 188 | 26.1 | 208 + 50 | 364 + 188 |

The same day before the week's changes (v1.544.0), only Blossom Brook differed.
Blossom 5 on iPad went from 263 + 70 draws to 243 + 57 and from 838 to 868
thousand triangles: lanterns, gates and pagodas are now a draw a colour, which
paid for five banks of azaleas. Blossom 2 (iPad, measured alone) went from
204 + 66 to 217 + 60 draws and 787 to 868 thousand triangles, for its three
rice paddies.

v1.552.0, the same day: the stone walls and stepped ground on Blossom 2
(measured alone) cost iPad 220 + 61 draws and 641 + 337 thousand triangles
(from 217 + 60 and 559 + 309) and 25.8 MB (from 20.1); Android 213 + 61 draws
and 527 + 337 thousand triangles.
