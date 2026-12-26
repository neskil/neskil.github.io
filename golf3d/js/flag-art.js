/* The flags on the Pro Shop's Flags shelf: what is printed on each.

   A bought flag flies on every pin in place of the course's own (flag.js,
   DESIGNS). It is painted on the same cloth by the same `paint`; only the
   picture differs, and that is what is here. balls.js → FLAGS has the names
   and the prices, and an item's id is its key in ART.

   `draw(g, x0, W, H)` paints over the plain cloth colour, from the edge of
   the sleeve (x0) to the fly (W). The back of the flag is the front in a
   mirror, so a picture must survive being one: anything with letters in it
   goes in `lines`, which flag.js sets the right way round on both faces.
   They are seen from thirty metres as well as from three, so each is one
   strong shape first and its detail after. */
(function (G3) {
    'use strict';

    var TAU = Math.PI * 2;

    function disc(g, x, y, r) { g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); }
    function ring(g, x, y, r) { g.beginPath(); g.arc(x, y, r, 0, TAU); g.stroke(); }

    // A leaf from (x, y), `len` long at angle `a`, `w` across its middle.
    function leaf(g, x, y, a, len, w) {
        g.save();
        g.translate(x, y);
        g.rotate(a);
        g.beginPath();
        g.moveTo(0, 0);
        g.quadraticCurveTo(len * 0.45, -w, len, 0);
        g.quadraticCurveTo(len * 0.45, w, 0, 0);
        g.fill();
        g.restore();
    }

    // A repeatable random, so a flag is painted the same every time.
    function seeded(s) {
        return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    }

    // A golf club from grip to head, along +x from the origin.
    function clubShape(g, len, thick) {
        g.fillRect(0, -thick * 0.75, len * 0.26, thick * 1.5);
        g.fillRect(len * 0.24, -thick * 0.38, len * 0.72, thick * 0.76);
        g.beginPath();                                      // the iron: heel, sole, toe
        g.moveTo(len * 0.93, -thick * 0.45);
        g.lineTo(len * 1.03, -thick * 0.5);
        g.lineTo(len * 1.08, thick * 4.6);
        g.quadraticCurveTo(len * 1.05, thick * 5.9, len * 0.98, thick * 5.2);
        g.closePath();
        g.fill();
    }

    // Six petals round a middle.
    function flower(g, x, y, r, petal, tip, heart) {
        for (var i = 0; i < 6; i++) {
            var a = i / 6 * TAU - Math.PI / 2;
            g.fillStyle = petal;
            g.beginPath(); g.ellipse(x + Math.cos(a) * r * 0.58, y + Math.sin(a) * r * 0.58, r * 0.44, r * 0.31, a, 0, TAU); g.fill();
            g.fillStyle = tip;
            g.beginPath(); g.ellipse(x + Math.cos(a) * r * 0.56, y + Math.sin(a) * r * 0.56, r * 0.25, r * 0.11, a, 0, TAU); g.fill();
        }
        g.fillStyle = heart;
        disc(g, x, y, r * 0.24);
    }

    var ART = {
        'flag-red': { cloth: '#d3262b', draw: function (g, x0, W, H) {
            g.fillStyle = 'rgba(90,0,8,0.28)';                 // the hem, turned and sewn
            g.fillRect(W - H * 0.05, 0, H * 0.05, H);
            g.fillRect(x0, 0, W, H * 0.035);
            g.fillRect(x0, H * 0.965, W, H * 0.035);
        } },

        'flag-deck': { cloth: '#f6ecd6', draw: function (g, x0, W, H) {
            var n = 9, s = H / n;
            for (var i = 0; i < n; i += 2) {
                g.fillStyle = '#1c7c86';
                g.fillRect(x0, i * s, W, s);
                g.fillStyle = '#e8643c';
                g.fillRect(x0, i * s + s * 1.44, W, s * 0.12);
            }
        } },

        'flag-check': { cloth: '#f7f6f1', draw: function (g, x0, W, H) {
            var s = H / 5;
            g.fillStyle = '#16171a';
            for (var y = 0; y < 5; y++) for (var x = 0; x0 + x * s < W; x++) if ((x + y) % 2 === 0) g.fillRect(x0 + x * s, y * s, s, s);
        } },

        // Oscar, of the signal flags: man overboard.
        'flag-oscar': { cloth: '#f7cf1d', draw: function (g, x0, W, H) {
            g.fillStyle = '#d8262c';
            g.beginPath(); g.moveTo(x0, 0); g.lineTo(W, 0); g.lineTo(W, H); g.closePath(); g.fill();
        } },

        // A handkerchief: ironed in four, and a word sewn in the middle.
        'flag-white': { cloth: '#fbfaf5', ink: '#b3262b', lines: [['fine.', 0.3]], draw: function (g, x0, W, H) {
            var mx = (x0 + W) / 2;
            g.fillStyle = 'rgba(40,50,70,0.05)';
            g.fillRect(x0, 0, mx - x0, H / 2);
            g.fillRect(mx, H / 2, W - mx, H / 2);
            g.fillStyle = 'rgba(40,50,70,0.13)';
            g.fillRect(mx, 0, H * 0.008, H);
            g.fillRect(x0, H / 2, W, H * 0.008);
            g.strokeStyle = '#8fa3b8';
            g.lineWidth = H * 0.012;
            g.strokeRect(x0 + H * 0.07, H * 0.07, W - x0 - H * 0.14, H * 0.86);
            g.strokeRect(x0 + H * 0.1, H * 0.1, W - x0 - H * 0.2, H * 0.8);
        } },

        // A wreath of the kind painted on old Swedish chests.
        'flag-folk': { cloth: '#1d3a66', draw: function (g, x0, W, H) {
            var cx = (x0 + W) / 2, cy = H * 0.5, side, i, t, x, y;
            for (side = -1; side <= 1; side += 2) {
                g.strokeStyle = '#8fb573';
                g.lineWidth = H * 0.018;
                g.beginPath();
                g.moveTo(cx, cy);
                g.bezierCurveTo(cx + side * H * 0.3, cy - H * 0.42, cx + side * H * 0.38, cy + H * 0.5, cx + side * H * 0.64, cy - H * 0.02);
                g.stroke();
                for (i = 1; i < 7; i++) {                       // leaves in pairs along the stem
                    t = 0.2 + i * 0.105;
                    x = 3 * (1 - t) * (1 - t) * t * 0.3 + 3 * (1 - t) * t * t * 0.38 + t * t * t * 0.64;
                    y = -3 * (1 - t) * (1 - t) * t * 0.42 + 3 * (1 - t) * t * t * 0.5 - t * t * t * 0.02;
                    g.fillStyle = i % 2 ? '#8fb573' : '#5f9a6b';
                    leaf(g, cx + side * x * H, cy + y * H, side > 0 ? -1.15 : Math.PI + 1.15, H * 0.15, H * 0.042);
                    leaf(g, cx + side * x * H, cy + y * H, side > 0 ? 1.45 : Math.PI - 1.45, H * 0.13, H * 0.038);
                }
                flower(g, cx + side * H * 0.6, cy - H * 0.05, H * 0.15, '#f2b632', '#fdf3d6', '#c8372d');
                g.fillStyle = '#f6efe0';
                for (i = 0; i < 5; i++) disc(g, cx + side * H * (0.2 + i * 0.105), H * (i % 2 ? 0.86 : 0.89), H * 0.013);
                for (i = 0; i < 5; i++) disc(g, cx + side * H * (0.2 + i * 0.105), H * (i % 2 ? 0.14 : 0.11), H * 0.013);
            }
            flower(g, cx, cy, H * 0.27, '#d8412f', '#f7c9b0', '#f2b632');
            g.strokeStyle = '#f2b632';
            g.lineWidth = H * 0.014;
            g.strokeRect(x0 + H * 0.04, H * 0.045, W - x0 - H * 0.08, H * 0.91);
        } },

        // A red sun going down behind a sea of seigaiha, the woodblock wave.
        'flag-wave': { cloth: '#f3e8d2', draw: function (g, x0, W, H) {
            g.fillStyle = '#cf3a2b';
            disc(g, x0 + (W - x0) * 0.62, H * 0.4, H * 0.27);
            var r = H * 0.155, row, x, k;
            for (row = 0; row < 8; row++) {
                var y = H * 0.56 + row * r * 0.5;
                for (x = x0 - r + (row % 2 ? r : 0); x < W + r; x += r * 2) {
                    for (k = 0; k < 4; k++) {
                        g.fillStyle = k % 2 ? '#f3e8d2' : row < 2 ? '#3f6f9e' : row < 4 ? '#2a5284' : '#1b3763';
                        disc(g, x, y, r * (1 - k * 0.24));
                    }
                }
            }
        } },

        // Where the skull would be, a ball; for the bones, two irons.
        'flag-pirate': { cloth: '#15161a', draw: function (g, x0, W, H) {
            var cx = (x0 + W) / 2, cy = H * 0.5, side, i, j;
            g.fillStyle = '#ece7d8';
            for (side = -1; side <= 1; side += 2) {
                g.save();
                g.translate(cx - side * H * 0.43, H * 0.13);
                g.scale(side, 1);
                g.rotate(0.71);
                clubShape(g, H * 1.06, H * 0.034);
                g.restore();
            }
            g.fillStyle = '#15161a';
            disc(g, cx, cy - H * 0.04, H * 0.265);
            g.fillStyle = '#f4f0e4';
            disc(g, cx, cy - H * 0.04, H * 0.235);
            g.fillStyle = '#c3bdad';
            for (j = -3; j <= 3; j++) for (i = -3; i <= 3; i++) {
                var dx = (i + (j & 1) * 0.5) * H * 0.066, dy = j * H * 0.058;
                if (dx * dx + dy * dy < H * H * 0.041) disc(g, cx + dx, cy - H * 0.04 + dy, H * 0.017);
            }
            g.fillStyle = '#c4302b';                            // the pirate's kerchief
            g.beginPath();
            g.arc(cx, cy - H * 0.04, H * 0.245, Math.PI * 1.07, Math.PI * 1.93);
            g.quadraticCurveTo(cx, cy - H * 0.16, cx - H * 0.239, cy - H * 0.093);
            g.fill();
            leaf(g, cx + H * 0.22, cy - H * 0.11, 0.35, H * 0.17, H * 0.035);
            leaf(g, cx + H * 0.22, cy - H * 0.11, 0.95, H * 0.15, H * 0.035);
            g.fillStyle = '#f4f0e4';
            for (i = -1; i <= 1; i++) disc(g, cx + i * H * 0.1, cy - H * (i ? 0.185 : 0.205), H * 0.018);
        } },

        // The cup in a laurel wreath, gold thread on the green of a winner's jacket.
        'flag-champion': { cloth: '#14613f', draw: function (g, x0, W, H) {
            var cx = (x0 + W) / 2, cy = H * 0.5, side, i, a, r = H * 0.35;
            g.strokeStyle = 'rgba(232,196,106,0.13)';           // damask
            g.lineWidth = H * 0.008;
            for (i = -6; i < 16; i++) {
                g.beginPath(); g.moveTo(x0 + i * H * 0.15, 0); g.lineTo(x0 + i * H * 0.15 + H, H); g.stroke();
                g.beginPath(); g.moveTo(x0 + i * H * 0.15 + H, 0); g.lineTo(x0 + i * H * 0.15, H); g.stroke();
            }
            g.fillStyle = '#14613f';
            disc(g, cx, cy, H * 0.44);
            var gold = g.createLinearGradient(0, 0, 0, H);
            gold.addColorStop(0, '#fbe7a6'); gold.addColorStop(0.5, '#d9a93f'); gold.addColorStop(1, '#a87420');
            g.fillStyle = g.strokeStyle = gold;
            g.lineWidth = H * 0.022;
            g.strokeRect(x0 + H * 0.05, H * 0.05, W - x0 - H * 0.1, H * 0.9);
            g.lineWidth = H * 0.008;
            g.strokeRect(x0 + H * 0.085, H * 0.085, W - x0 - H * 0.17, H * 0.83);
            for (side = -1; side <= 1; side += 2) {
                g.lineWidth = H * 0.012;
                g.beginPath();
                if (side > 0) g.arc(cx, cy, r, -0.95, Math.PI / 2 - 0.06);
                else g.arc(cx, cy, r, Math.PI / 2 + 0.06, Math.PI + 0.95);
                g.stroke();
                for (i = 0; i < 9; i++) {
                    a = Math.PI / 2 - 0.22 - i * 0.26;
                    var lx = cx + side * Math.cos(a) * r, ly = cy + Math.sin(a) * r, along = side > 0 ? a - Math.PI / 2 : Math.PI - a + Math.PI / 2;
                    leaf(g, lx, ly, along + side * 0.5, H * 0.125, H * 0.032);
                    leaf(g, lx, ly, along - side * 0.5, H * 0.11, H * 0.028);
                }
            }
            // The cup.
            g.beginPath();
            g.moveTo(cx - H * 0.13, cy - H * 0.2);
            g.lineTo(cx + H * 0.13, cy - H * 0.2);
            g.bezierCurveTo(cx + H * 0.13, cy, cx + H * 0.06, cy + H * 0.05, cx + H * 0.022, cy + H * 0.075);
            g.lineTo(cx + H * 0.022, cy + H * 0.13);
            g.lineTo(cx + H * 0.085, cy + H * 0.165); g.lineTo(cx + H * 0.085, cy + H * 0.2);
            g.lineTo(cx - H * 0.085, cy + H * 0.2); g.lineTo(cx - H * 0.085, cy + H * 0.165);
            g.lineTo(cx - H * 0.022, cy + H * 0.13); g.lineTo(cx - H * 0.022, cy + H * 0.075);
            g.bezierCurveTo(cx - H * 0.06, cy + H * 0.05, cx - H * 0.13, cy, cx - H * 0.13, cy - H * 0.2);
            g.fill();
            g.lineWidth = H * 0.02;
            g.beginPath(); g.ellipse(cx - H * 0.135, cy - H * 0.1, H * 0.06, H * 0.075, 0, Math.PI * 0.4, Math.PI * 1.6); g.stroke();
            g.beginPath(); g.ellipse(cx + H * 0.135, cy - H * 0.1, H * 0.06, H * 0.075, 0, Math.PI * 1.4, Math.PI * 2.6); g.stroke();
        } },

        // An old star atlas, with a constellation nobody else has found: the Golfer.
        'flag-stars': { cloth: '#18285c', draw: function (g, x0, W, H) {
            var cx = x0 + (W - x0) * 0.5, cy = H * 0.5, rand = seeded(77), i, a;
            var glow = g.createRadialGradient(cx, cy, 0, cx, cy, H * 0.95);
            glow.addColorStop(0, 'rgba(92,118,215,0.75)'); glow.addColorStop(1, 'rgba(14,22,58,0.25)');
            g.fillStyle = glow;
            g.fillRect(x0, 0, W, H);
            for (i = 0; i < 90; i++) {
                g.fillStyle = 'rgba(235,240,255,' + (0.25 + rand() * 0.55).toFixed(2) + ')';
                disc(g, x0 + rand() * (W - x0), rand() * H, H * (0.0025 + rand() * 0.005));
            }
            g.strokeStyle = 'rgba(226,190,108,0.55)';
            g.lineWidth = H * 0.006;
            ring(g, cx, cy, H * 0.3);
            for (i = 0; i < 12; i++) {
                a = i / 12 * TAU;
                g.beginPath();
                g.moveTo(cx + Math.cos(a) * H * 0.46, cy + Math.sin(a) * H * 0.46);
                g.lineTo(cx + Math.cos(a) * W, cy + Math.sin(a) * W);
                g.stroke();
            }
            g.strokeStyle = '#e2be6c';
            g.lineWidth = H * 0.012;
            ring(g, cx, cy, H * 0.46);
            g.lineWidth = H * 0.005;
            ring(g, cx, cy, H * 0.435);
            for (i = 0; i < 72; i++) {
                a = i / 72 * TAU;
                g.beginPath();
                g.moveTo(cx + Math.cos(a) * H * 0.435, cy + Math.sin(a) * H * 0.435);
                g.lineTo(cx + Math.cos(a) * H * (i % 6 ? 0.45 : 0.46), cy + Math.sin(a) * H * (i % 6 ? 0.45 : 0.46));
                g.stroke();
            }
            // Head, shoulders, hands high behind, hips, knees and feet; the club; the ball away.
            var P = [[0.02, -0.25], [0.01, -0.14], [-0.13, -0.2], [-0.03, 0.04], [-0.1, 0.17], [-0.12, 0.31], [0.07, 0.16], [0.09, 0.31],
                [-0.27, -0.09], [0.27, -0.13]];
            var L = [[0, 1], [1, 2], [1, 3], [3, 4], [4, 5], [3, 6], [6, 7], [2, 8]];
            g.strokeStyle = 'rgba(255,240,200,0.9)';
            g.lineWidth = H * 0.011;
            L.forEach(function (l) {
                g.beginPath();
                g.moveTo(cx + P[l[0]][0] * H, cy + P[l[0]][1] * H);
                g.lineTo(cx + P[l[1]][0] * H, cy + P[l[1]][1] * H);
                g.stroke();
            });
            P.forEach(function (p, k) {
                var r = H * (k === 9 ? 0.05 : k === 0 ? 0.04 : 0.028), x = cx + p[0] * H, y = cy + p[1] * H;
                g.fillStyle = '#fff6da';
                g.beginPath();
                for (var q = 0; q < 8; q++) g.lineTo(x + Math.cos(q * Math.PI / 4) * r * (q % 2 ? 0.34 : 1), y + Math.sin(q * Math.PI / 4) * r * (q % 2 ? 0.34 : 1));
                g.fill();
            });
        } }
    };

    G3.FLAG_ART = ART;
})(window.G3 = window.G3 || {});
