/* The simulation. No three.js, no canvas, no DOM — everything in here is a
   pure function of a world object, which is what lets tests.html play whole
   rounds headlessly and lets the renderer draw a predicted arc by cloning the
   world and running it forward.

   The one rule worth protecting, inherited from the 2D game: the game loop,
   the renderer and the tests must never grow their own copy of the
   integrator. Everything calls advance(), which subdivides whatever dt it is
   handed into steps small enough that the ball cannot pass through a wall. A
   frame at 8fps and a fixed 1/120 test step therefore produce the same
   physics, only sampled differently.

   The 3D part, in one paragraph: the course is a set of axis-aligned pads,
   each of which is a flat or tilted quad. While the ball is grounded it lives
   exactly on the pad under it and only x/z are integrated — the height comes
   from the pad, and the pad's gradient supplies the acceleration, which is how
   a breaking green and a ramp are the same piece of code. When the ground
   falls away (a ledge, the lip of a ramp, a lofted shot) the ball goes
   airborne, gravity takes over, and it lands on whatever pad it meets. Walls
   are boxes with a base and a top, so a ball above a rail flies over it.
   That is the whole model. */
(function (G3) {
    'use strict';

    var C = G3.CONFIG;

    // Rolling under exponential drag has a closed form, so a substep uses it
    // rather than "decay the velocity, then move at the new velocity". That
    // shortcut carries an O(dt) bias which only vanishes while the substep cap
    // is subdividing; below walking pace the cap stops firing and a 30Hz
    // caller quietly rolls the ball short of a 120Hz one. With the integral,
    // distance over a substep is exact at any dt.
    var LN = {};
    (function () {
        for (var k in C.FRICTION) {
            if (Object.prototype.hasOwnProperty.call(C.FRICTION, k)) LN[k] = Math.log(C.FRICTION[k]);
        }
    })();

    function frictionOf(kind) {
        return C.FRICTION[kind] !== undefined ? C.FRICTION[kind] : C.FRICTION_DEFAULT;
    }
    function lnFrictionOf(kind) {
        return LN[kind] !== undefined ? LN[kind] : Math.log(C.FRICTION_DEFAULT);
    }
    // What a landing keeps, per surface. See CONFIG.LANDING.
    function landingOf(kind, long) {
        return (long && C.LANDING_LONG[kind]) || C.LANDING[kind] || C.LANDING_DEFAULT;
    }
    // What one landing keeps of the ground speed: the surface's whole grip
    // from a real fall, less of it from a hop. See CONFIG.LAND_FIRM.
    function landGrip(grip, impact) {
        return 1 - (1 - grip) * Math.min(1, impact / C.LAND_FIRM);
    }
    // The constant part of the ground's drag, per surface. See CONFIG.ROLL.
    function rollOf(kind) {
        return C.ROLL[kind] !== undefined ? C.ROLL[kind] : C.ROLL_DEFAULT;
    }
    // The speed below which this surface starts to sit a ball down. See CONFIG.SIT.
    function sitOf(kind, hole) {
        var stimp = kind === 'green' ? G3.stimpOf(hole) : 0;
        if (stimp) {
            var S = C.REAL_STIMP;
            return S.SIT[0] + (S.SIT[1] - S.SIT[0]) * (stimp - S.FROM[0]) / (S.FROM[1] - S.FROM[0]);
        }
        return C.SIT[kind] !== undefined ? C.SIT[kind] : C.SIT_DEFAULT;
    }
    // The steepest lie this surface will hold a stopped ball on. See CONFIG.HOLD.
    function holdOf(kind, hole) {
        if (hole && C.REAL_HOLD && C.REAL_HOLD[kind] !== undefined && G3.realHole(hole)) return C.REAL_HOLD[kind];
        return C.HOLD[kind] !== undefined ? C.HOLD[kind] : C.HOLD_DEFAULT;
    }

    /* How hard down is, on this hole.

       One number, and it is the cheapest hole-shaped idea in the file: nothing
       about the course changes and everything about playing it does. At a
       third of a g a wedge hangs for three seconds and carries twenty units, a
       launch pad throws the ball three times as high, and a ramp that used to
       stop a ball rolls it off the end — because carry goes as 1/g, apex goes
       as 1/g, and the gradient a surface will hold a ball on does not move at
       all. Every club in the bag is a different club and not one of their
       numbers changed.

       It belongs to the hole rather than to a zone the ball wanders in and out
       of, and that is a design decision rather than a shortcut: gravity you
       can be half inside is gravity nobody can aim in, and the first thing a
       player does with a shot they cannot predict is stop trying. */
    /* How far over the ball's middle the ground may be and still be climbed
       on to (CONFIG.STEP_UP). A long hole's ball is smaller (G3.ballR) and its
       middle that much nearer the ground, so the reach is measured from the
       ground rather than the middle: the same kerb stops it, or does not, at
       either size, and no long hole's terrain had to be rebuilt. */
    function stepUp(hole) {
        return C.STEP_UP + C.BALL_R - G3.ballR(hole);
    }

    function gravityOf(hole) {
        return C.GRAVITY * (hole && hole.gravity ? hole.gravity : 1);
    }

    /* ── pads: the ground ───────────────────────────────────────────────── */

    /* A pad is { x, z, w, d, y, sx, sz, kind }: an axis-aligned footprint, a
       height at its (x, z) corner, and a gradient. Height anywhere on it is
       that plane evaluated at the point. Tilt both components and you get a
       diagonal fall line, which is all a breaking green is.

       Two things may be added to that, and neither changes anything the solver
       does — which is the point of putting them here. The whole simulation
       asks the ground exactly two questions, "how high are you" and "which way
       do you fall", and as long as those two agree with each other it does not
       care what shape the answer came from.

         bumps   a list of { cx, cz, r, a }: a rise of `a` at (cx, cz) fading
                 to nothing at radius r. The profile is a raised cosine,
                 a·(cos(πt) + 1)/2 for t = distance / r, because it is the
                 cheapest curve that is flat at the top *and* flat where it
                 meets the ground. Both matter: a crease at the summit is a
                 ridge the ball feels and nobody drew, and a crease at the foot
                 is a step at the edge of every hill on the course. Negative
                 `a` is a hollow. Overlap them and they add, which is how a
                 field of dunes is written — see `dunes()` in courses.js.

         r       a radius: the pad is the disc inscribed in its footprint
                 rather than the footprint itself. Greens want to be round, and
                 a round green on rolling ground is the difference between a
                 golf course and a diagram of one. A disc still carries the
                 x/z/w/d of its bounding square, so everything that only wants
                 to know how much room a pad takes up — the hole's bounds, the
                 renderer's placement, the eject-from-a-face backstop — needs
                 to know nothing about it.

       Nothing above is a special case anywhere else in this file. A ramp, a
       breaking green, a dune field and a crowned green are all one code path,
       and the only function that had to learn anything new is padGrad.

       ── ground that does something ──

       Two more, and they are a different kind of thing: the ones above change
       where the ground *is*, and these change what it does to a ball sitting
       on it. They still live on the pad rather than in a list of gadgets
       somewhere, because the alternative is a second kind of object with its
       own footprint, its own overlap rules and its own place in every lookup —
       and a travelator is not an object standing on the floor, it *is* the
       floor.

         push    { x, z }: an acceleration applied to a grounded ball, in units
                 per second squared. A belt. It is not a shove — it is a force
                 the ball is under the whole time it is on the pad, so drag
                 balances it at |push| / -ln(friction) and the belt has a
                 speed of its own that a ball approaches from either side.
                 A pad with one is never a lie that holds: see the rest check
                 at the bottom of substep, and the reason a belt you can fall
                 asleep on is not a belt.

         spring  an upward speed, in units per second, given to any ball that
                 touches the pad — rolling on to it or landing on it, because a
                 trampoline does not care how you arrived. sqrt(2·GRAVITY·h) is
                 what reaches height h, so 8.5 clears two units. It fades on
                 each firing within a shot (CONFIG.SPRING_DECAY) and that is
                 the whole of what stops a ball bouncing until the clock does.

       And one that belongs to the hole rather than to a pad, because it is a
       relation between two places and not a property of either:

         warps   [{ x, z, r, tx, tz, yaw }]: a mouth of radius r at (x, z) that
                 puts the ball down at (tx, tz) travelling along `yaw` at the
                 speed it arrived with. One way, so a two-way pipe is written
                 as two of them and a chute is written as one.

         loops   [{ x, z, yaw, R, shift }]: a loop-the-loop whose foot is at
                 (x, z), entered rolling along `yaw`. See "the loop" below. */
    /* A bump is a raised cosine of radius r and height a, measured from its
       *spine* — and the spine need not be a point. A hump (cx, cz) is the
       one every dune and hummock is; `line: [x0, z0, x1, z1]` lays the same
       profile along a segment, which is a smooth ridge or, with a below
       zero, a trough with curved sides (a half-pipe); `ring: { cx, cz, R,
       a0, a1 }` lays it round a circle or an arc of one, which is a curved
       channel or a banked turn. Height only ever asks how far the point is
       from the spine, and the slope asks which way, so the three are one
       code path past `spine` and nothing downstream knows the difference.

       `spine` writes the offset from the nearest point of the spine into
       _sp and returns its squared length. */
    var _sp = { x: 0, z: 0 };
    function spine(m, x, z) {
        var dx, dz, t;
        if (m.line) {
            var L = m.line, ex = L[2] - L[0], ez = L[3] - L[1];
            var ll = ex * ex + ez * ez;
            t = ll > 0 ? ((x - L[0]) * ex + (z - L[1]) * ez) / ll : 0;
            t = t < 0 ? 0 : (t > 1 ? 1 : t);
            dx = x - (L[0] + ex * t); dz = z - (L[1] + ez * t);
        } else if (m.ring) {
            var g = m.ring, ox = x - g.cx, oz = z - g.cz;
            /* A filled ring is a table: everything inside the circle is on
               the spine, so the profile is at its full height all the way
               across and the flank falls away from the rim (courses
               `mesa`). Level ground, exactly — which is what a cup needs. */
            if (g.fill && ox * ox + oz * oz <= g.R * g.R) {
                _sp.x = 0; _sp.z = 0;
                return 0;
            }
            var ang = Math.atan2(oz, ox);
            if (g.a0 !== undefined) {
                // An arc: an angle outside it is measured from the nearer
                // end, so the channel stops in a rounded end, not a cliff.
                var span = g.a1 - g.a0, rel = ang - g.a0;
                rel -= Math.floor(rel / (Math.PI * 2)) * Math.PI * 2;
                if (rel > span) ang = (rel - span < Math.PI * 2 - rel) ? g.a1 : g.a0;
            }
            dx = x - (g.cx + Math.cos(ang) * g.R);
            dz = z - (g.cz + Math.sin(ang) * g.R);
        } else if (m.brow) {
            /* The edge of a terrace: a line that weaves across the hole
               (courses `brow`). Past it the ground is at its full height for
               as far as the pad goes; short of it, it falls away over `r`. */
            var u = m.brow[1] * x + m.brow[2], v = m.brow[4] * x + m.brow[5];
            dz = z - m.brow[6] - m.brow[0] * Math.sin(u) - m.brow[3] * Math.sin(v);
            if (dz >= 0) {
                _sp.x = 0; _sp.z = 0;
                return 0;
            }
            // Square to the line rather than straight down the hole.
            t = m.brow[0] * m.brow[1] * Math.cos(u) + m.brow[3] * m.brow[4] * Math.cos(v);
            dz /= 1 + t * t;
            dx = -dz * t;
        } else {
            dx = x - m.cx; dz = z - m.cz;
        }
        _sp.x = dx; _sp.z = dz;
        return dx * dx + dz * dz;
    }

    /* A ruled ramp made a natural bank (courses `naturalBanks`): what to add
       to a row of ground that climbs `h` between z0 and z1 so that its foot
       and its brow are lines that weave, each its own way, with the ground
       easing over them instead of folding. The foot wanders up to m0 out in
       front of z0 and up to n0 behind it, the brow up to m1 past z1 and n1
       short of it. Nothing at
       x0 and x1, where the hole meets the country round it. The slope goes
       into `out` when it is asked for. */
    var BANK_EASE = 0.25, BANK_FADE = 3;
    function bankAt(m, x, z, out) {
        var B = m.bank;
        if (out) { out.x = 0; out.z = 0; }
        if (z <= B.z0 - B.m0 || z >= B.z1 + B.m1 || x <= B.x0 || x >= B.x1) return 0;
        var w = B.w, f = Math.min(1, (x - B.x0) / BANK_FADE, (B.x1 - x) / BANK_FADE);
        var A = B.m0 + B.n0, N = B.m1 + B.n1;
        var a = B.z0 + B.n0 - A * (0.5 + 0.3 * Math.sin(w[0] * x + w[1]) + 0.2 * Math.sin(w[2] * x + w[3]));
        var b = B.z1 - B.n1 + N * (0.5 + 0.3 * Math.sin(w[4] * x + w[5]) + 0.2 * Math.sin(w[6] * x + w[7]));
        var L = b - a, t = (z - a) / L, e = BANK_EASE, v = 1 / (1 - e), s, ds, D = B.z1 - B.z0;
        if (t <= 0) { s = 0; ds = 0; }
        else if (t >= 1) { s = 1; ds = 0; }
        else if (t < e) { s = v * t * t / (2 * e); ds = v * t / e; }
        else if (t > 1 - e) { s = 1 - v * (1 - t) * (1 - t) / (2 * e); ds = v * (1 - t) / e; }
        else { s = v * (t - e / 2); ds = v; }
        var c = z <= B.z0 ? 0 : z >= B.z1 ? 1 : (z - B.z0) / D, F = f * f * (3 - 2 * f), up = B.h * (s - c);
        if (out) {
            var da = -A * (0.3 * w[0] * Math.cos(w[0] * x + w[1]) + 0.2 * w[2] * Math.cos(w[2] * x + w[3]));
            var db = N * (0.3 * w[4] * Math.cos(w[4] * x + w[5]) + 0.2 * w[6] * Math.cos(w[6] * x + w[7]));
            var dF = f >= 1 ? 0 : 6 * f * (1 - f) / BANK_FADE * (x - B.x0 < B.x1 - x ? 1 : -1);
            out.x = F * B.h * ds * (-da - t * (db - da)) / L + dF * up;
            out.z = F * B.h * (ds / L - (z > B.z0 && z < B.z1 ? 1 / D : 0));
        }
        return F * up;
    }
    var _bk = { x: 0, z: 0 };

    /* ── surfaces that are a function ───────────────────────────────

       Challenge mode's ground, and the one kind of pad whose height is not
       a sum of humps: `pad.field` is a list of terms, each a closed-form
       function with a closed-form gradient, and `pad.calm` a list of places
       ({ x, z, r0, r1 }) where the whole field is faded out — flat inside r0,
       full strength past r1, a smoothstep between — because a cup and a tee
       need flat ground wherever the dice put them.

         wave    [kx, kz], a, ph   a·sin(kx·x + kz·z + ph): a sea of ridges
         ripple  [cx, cz], k, a, fall   a·cos(k·r)·e^(-fall·r): a stone in a pond
         saddle  [cx, cz], a, s    a·(dx² - dz²)/s²: a pass between two hills
         gauss   [cx, cz], a, s    a·e^(-r²/2s²): one smooth hill, or a well
         spiral  [cx, cz], k, n, a  a·sin(k·r − n·θ): n grooves winding inwards
         helix   [cx, cz], from, dir, a   a·(θ − from)/2π: a spiral ramp, `a` a turn
         rose    [cx, cz], n, R, a, rot, tw   a·cos(n(θ − rot − tw·r))·(r/R)²e^(1−(r/R)²):
                 n petal hills and n valleys between them, biggest at r = R,
                 twisted into a pinwheel by tw
         lemniscate [cx, cz], c, a, s, rot   a·e^(−(F/s)²) with F the figure of
                 eight (X²+Z²)² − 2(X²−Z²) in units of c: a groove (a < 0) or a
                 ridge (a > 0) along the curve, broad and flat where it crosses
         terrace [cx, cz], a, n, step, r0, w, p   a·(S(t)/n − 1): a stepped cone
                 of n flat treads, `step` deep, risers a fraction w of a tread,
                 a flat top r0 across, round or (p > 2) squared off by a p-norm.
                 Zero on the top, −a past the foot: a ziggurat (a > 0) or an
                 amphitheatre (a < 0), with the cup on the zero either way
         edge    [x0, z0, x1, z1], a, s, b, k   nothing inside the box; past
                 it the ground rises (a > 0) or falls (a < 0) over s units and
                 rolls in dunes b·sin(kx)·sin(kz): what the run-off does

       height = plane + bumps + M·F, where F is the sum of the terms and M the
       product of the calm masks; the gradient is M∇F + F∇M, which is the one
       line here that is easy to get wrong, and the suite checks it against a
       finite difference. */
    var _fg = { x: 0, z: 0 }, _mg = { x: 0, z: 0 };
    function fieldAt(terms, x, z, g) {
        var f = 0, i, t, dx, dz, r, v, e, d;
        g.x = 0; g.z = 0;
        for (i = 0; i < terms.length; i++) {
            t = terms[i];
            if (t.wave) {
                v = t.wave[0] * x + t.wave[1] * z + (t.ph || 0);
                f += t.a * Math.sin(v);
                d = t.a * Math.cos(v);
                g.x += d * t.wave[0]; g.z += d * t.wave[1];
            } else if (t.ripple) {
                dx = x - t.ripple[0]; dz = z - t.ripple[1];
                r = Math.sqrt(dx * dx + dz * dz);
                e = Math.exp(-(t.fall || 0) * r);
                f += t.a * Math.cos(t.k * r) * e;
                if (r > 1e-6) {
                    d = t.a * e * (-t.k * Math.sin(t.k * r) - (t.fall || 0) * Math.cos(t.k * r)) / r;
                    g.x += d * dx; g.z += d * dz;
                }
            } else if (t.saddle) {
                dx = x - t.saddle[0]; dz = z - t.saddle[1];
                v = t.a / (t.s * t.s);
                f += v * (dx * dx - dz * dz);
                g.x += 2 * v * dx; g.z -= 2 * v * dz;
            } else if (t.spiral) {
                // a·sin(k·r − n·θ): n arms winding in to the middle. The slope
                // has a radial part and a part round the circle, and the
                // second is 1/r of the angular derivative.
                dx = x - t.spiral[0]; dz = z - t.spiral[1];
                r = Math.sqrt(dx * dx + dz * dz);
                v = t.k * r - t.n * Math.atan2(dz, dx);
                f += t.a * Math.sin(v);
                if (r > 1e-6) {
                    d = t.a * Math.cos(v);
                    var dr = d * t.k / r, dt = -d * t.n / (r * r);
                    g.x += dr * dx - dt * dz;
                    g.z += dr * dz + dt * dx;
                }
            } else if (t.helix) {
                // c·θ, θ measured on from the branch cut `from`, climbing the way
                // `dir` turns: a spiral stair with no steps. The cut must lie
                // where there is no ground.
                dx = x - t.helix[0]; dz = z - t.helix[1];
                r = dx * dx + dz * dz;
                v = (Math.atan2(dz, dx) - t.from) * t.dir;
                v -= Math.floor(v / (2 * Math.PI)) * 2 * Math.PI;
                f += t.a * v / (2 * Math.PI);
                if (r > 1e-6) {
                    d = t.a * t.dir / (2 * Math.PI) / r;
                    g.x -= d * dz; g.z += d * dx;
                }
            } else if (t.grid) {
                /* A baked height map: the ground of somewhere else, sampled
                   on a square grid and read back bilinearly (the World
                   Tour's holes sculpted to a Portals world — portals.js,
                   tools/bake-ground.mjs). Off the grid it is the edge
                   carried on, level. The slope is the cell's own, so it
                   steps at a cell edge the way the mesh drawn from the same
                   samples does. */
                var G = t.grid, fx = (x - G.x0) / G.d, fz = (z - G.z0) / G.d;
                fx = fx < 0 ? 0 : fx > G.nx - 1 ? G.nx - 1 : fx;
                fz = fz < 0 ? 0 : fz > G.nz - 1 ? G.nz - 1 : fz;
                var ix = Math.min(G.nx - 2, Math.floor(fx)), iz = Math.min(G.nz - 2, Math.floor(fz));
                var ux = fx - ix, uz = fz - iz, o = iz * G.nx + ix, H = G.h;
                var h00 = H[o], h10 = H[o + 1], h01 = H[o + G.nx], h11 = H[o + G.nx + 1];
                f += (t.a === undefined ? 1 : t.a) * ((h00 * (1 - ux) + h10 * ux) * (1 - uz) + (h01 * (1 - ux) + h11 * ux) * uz);
                if (fx > 0 && fx < G.nx - 1) g.x += (t.a === undefined ? 1 : t.a) * ((h10 - h00) * (1 - uz) + (h11 - h01) * uz) / G.d;
                if (fz > 0 && fz < G.nz - 1) g.z += (t.a === undefined ? 1 : t.a) * ((h01 - h00) * (1 - ux) + (h11 - h10) * ux) / G.d;
            } else if (t.rose) {
                /* In polar terms f = a·cos(nφ)·w(r), φ = θ − rot − tw·r and
                   w = q·e^(1−q), q = r²/R². Both parts of the slope carry a
                   1/r or 1/r² that w's r² cancels, so it is written with e^(1−q)
                   and nothing divides by r at the middle. */
                dx = x - t.rose[0]; dz = z - t.rose[1];
                var R2 = t.R * t.R, rq = (dx * dx + dz * dz) / R2, ex = Math.exp(1 - rq);
                var tw = t.tw || 0, rr = Math.sqrt(dx * dx + dz * dz);
                v = t.n * (Math.atan2(dz, dx) - (t.rot || 0) - tw * rr);
                var cs = Math.cos(v), sn = Math.sin(v);
                f += t.a * cs * rq * ex;
                // fr/r and fθ/r²: radial and round-the-circle, over r.
                var frr = t.a * ex / R2 * (cs * (2 - 2 * rq) + t.n * tw * sn * rr);
                var fth = -t.a * t.n * sn * ex / R2;
                g.x += frr * dx - fth * dz;
                g.z += frr * dz + fth * dx;
            } else if (t.lemniscate) {
                var lc = Math.cos(t.rot || 0), ls = Math.sin(t.rot || 0), c = t.c;
                dx = x - t.lemniscate[0]; dz = z - t.lemniscate[1];
                var X = (dx * lc + dz * ls) / c, Z = (-dx * ls + dz * lc) / c, Q = X * X + Z * Z;
                var F = Q * Q - 2 * (X * X - Z * Z);
                e = Math.exp(-(F * F) / (t.s * t.s));
                f += t.a * e;
                d = t.a * e * (-2 * F / (t.s * t.s)) / c;
                var FX = 4 * X * (Q - 1), FZ = 4 * Z * (Q + 1);
                g.x += d * (FX * lc - FZ * ls);
                g.z += d * (FX * ls + FZ * lc);
            } else if (t.terrace) {
                /* t counts the treads still above this point; S(t) is t
                   floored, plus a smoothstep up the riser that ends each
                   tread. A tread is level, so a ball can stop on any of them. */
                dx = x - t.terrace[0]; dz = z - t.terrace[1];
                var p = t.p || 2, adx = Math.abs(dx), adz = Math.abs(dz), u, ux = 0, uz = 0;
                if (p === 2) {
                    u = Math.sqrt(dx * dx + dz * dz);
                    if (u > 1e-9) { ux = dx / u; uz = dz / u; }
                } else {
                    u = Math.pow(Math.pow(adx, p) + Math.pow(adz, p), 1 / p);
                    if (u > 1e-9) {
                        ux = (dx < 0 ? -1 : 1) * Math.pow(adx / u, p - 1);
                        uz = (dz < 0 ? -1 : 1) * Math.pow(adz / u, p - 1);
                    }
                }
                var n = t.n, st = t.step, w = t.w || 0.35;
                var tt = (n * st + (t.r0 || 0) - u) / st, S, dS = 0;
                if (tt >= n) S = n;
                else if (tt <= 0) S = 0;
                else {
                    var k = Math.floor(tt), fr = tt - k, y = (fr - (1 - w)) / w;
                    if (y <= 0) S = k;
                    else { S = k + y * y * y * (y * (6 * y - 15) + 10); dS = 30 * y * y * (1 - y) * (1 - y) / w; }
                }
                f += t.a * (S / n - 1);
                // dS/dt · dt/du (−1/step) · ∇u
                d = -t.a / n * dS / st;
                g.x += d * ux; g.z += d * uz;
            } else if (t.edge) {
                /* Nothing inside the box; outside it, the ground goes
                   somewhere over the first s units past the edge — up into a
                   lip (a > 0), down off a drop (a < 0) — and rolls in dunes
                   of height b and wavenumber k as it does. d is how far
                   outside the box, S its smoothstep, M the dunes:
                   f = S·M, ∇f = M·S'·∇d + S·∇M. */
                var E = t.edge, ox = x < E[0] ? x - E[0] : x > E[2] ? x - E[2] : 0;
                var oz = z < E[1] ? z - E[1] : z > E[3] ? z - E[3] : 0;
                var od = Math.sqrt(ox * ox + oz * oz);
                if (od > 1e-9) {
                    // smootherstep, not smoothstep: C2, so the slope has no kink where the ramp ends
                    var eu = Math.min(od / t.s, 1), eS = eu * eu * eu * (eu * (6 * eu - 15) + 10);
                    var edS = eu < 1 ? 30 * eu * eu * (1 - eu) * (1 - eu) / t.s : 0;
                    var ek = t.k || 0, eb = t.b || 0, sx = Math.sin(ek * x), sz = Math.sin(ek * z);
                    var eM = t.a + eb * sx * sz;
                    f += eS * eM;
                    g.x += eM * edS * ox / od + eS * eb * ek * Math.cos(ek * x) * sz;
                    g.z += eM * edS * oz / od + eS * eb * ek * sx * Math.cos(ek * z);
                }
            } else if (t.gauss) {
                dx = x - t.gauss[0]; dz = z - t.gauss[1];
                v = t.a * Math.exp(-(dx * dx + dz * dz) / (2 * t.s * t.s));
                f += v;
                g.x -= v * dx / (t.s * t.s); g.z -= v * dz / (t.s * t.s);
            }
        }
        return f;
    }
    function calmAt(calm, x, z, g) {
        var m = 1, i, c, dx, dz, d, u, s, ds, k;
        g.x = 0; g.z = 0;
        // A surveyed pin levels the field at its own height. These pockets
        // never overlap. The original Challenge masks still fade to zero.
        g.level = 0;
        if (!calm) return 1;
        for (i = 0; i < calm.length; i++) {
            c = calm[i];
            dx = x - c.x; dz = z - c.z;
            var q = dx * dx + dz * dz;
            if (q >= c.r1 * c.r1) continue;
            g.level = c.level || 0;
            if (q <= c.r0 * c.r0) { g.x = 0; g.z = 0; return 0; }
            d = Math.sqrt(q);
            u = (d - c.r0) / (c.r1 - c.r0);
            s = u * u * (3 - 2 * u);
            ds = 6 * u * (1 - u) / (c.r1 - c.r0);
            // Product rule over the masks: the running gradient scales by
            // this one, and this one's own slope scales by the running value.
            k = ds * m / d;
            g.x = g.x * s + k * dx;
            g.z = g.z * s + k * dz;
            m *= s;
        }
        return m;
    }

    /* ── a crag's crown: drawn rock is rock ────────────────────────────

       A crag nobody plays (courses `granite`, `pad.crown`) used to wear its
       faceted top as scenery only — render.addCrown drew it and the ball
       played the flat disc it stood on, on the argument that nothing in the
       bag reaches it. On the long game everything reaches it: a wedge peaks
       a dozen units up, so a ball flew in one side of Hakone's peaks and out
       of the other (the owner, v1.351: "you can pass thru them").

       So the crown is ground now, and this is the one copy of its shape:
       rings drawn in and up, jittered, to an apex, triangulated once per pad
       (cached here, never written on the pad — pads are plain data the tests
       compare). The renderer builds its mesh from these very triangles, so the
       rock the ball meets is the rock that is drawn, to the vertex. Every
       triangle of a ring gap lies between two of the n rays out of the
       middle (only the radii are jittered, never the angles), so a point is
       looked up in its own wedge; only the apex fan, off-centre, is walked.

       `pad.crown` is `true` (the alpine outcrop: three rings, a low cone) or
       { h, rings, jit, n, peak }: h the apex height as a fraction of the
       smaller radius, rings [[radius fraction, height fraction, jitter scale]…]
       from the rim in, jit how hard each vertex is shaken (jh its height alone, if
       different), peak the apex's offset as a
       fraction of the radii. */
    var _crowns = typeof WeakMap !== 'undefined' ? new WeakMap() : null;
    function crownHash(x, z) {
        var n = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
        return n - Math.floor(n);
    }
    var CROWN_PLAIN = { h: 0.9, rings: [[1, 0], [0.62, 0.45], [0.28, 0.82]], jit: 1, n: 18, peak: [0.08, -0.06] };
    function crownOf(pad) {
        var c = _crowns && _crowns.get(pad);
        if (c) return c;
        var o = pad.crown === true ? CROWN_PLAIN : pad.crown;
        var cx = pad.x + pad.w / 2, cz = pad.z + pad.d / 2, n = o.n || 18;
        var rings = o.rings || CROWN_PLAIN.rings, jit = o.jit === undefined ? 1 : o.jit;
        var h = Math.min(pad.rx || pad.r, pad.rz || pad.r) * (o.h || CROWN_PLAIN.h);
        var pts = [], k, i, a, rr, ring, pk = o.peak || CROWN_PLAIN.peak;
        for (k = 0; k < rings.length; k++) {
            ring = [];
            for (i = 0; i < n; i++) {
                a = i / n * Math.PI * 2;
                var jr = k ? 1 + (crownHash(cx + i, cz + k) - 0.5) * 0.5 * jit * (rings[k][2] === undefined ? 1 : rings[k][2]) : 0.99;
                var jh = k ? 1 + (crownHash(cz + i, cx - k) - 0.5) * 0.4 * (o.jh === undefined ? jit : o.jh) : 1;
                rr = padRadius(pad, a) * rings[k][0] * jr;
                ring.push([Math.cos(a) * rr, rings[k][1] * h * jh, Math.sin(a) * rr]);
            }
            pts.push(ring);
        }
        var apex = [(pad.rx || pad.r) * pk[0], h, (pad.rz || pad.r) * pk[1]];
        var tris = [], fan = [], R = 0;
        for (k = 0; k < rings.length - 1; k++) {
            for (i = 0; i < n; i++) {
                var A = pts[k][i], B = pts[k][(i + 1) % n], C2 = pts[k + 1][i], D = pts[k + 1][(i + 1) % n];
                tris.push([A, C2, B], [B, C2, D]);
            }
        }
        for (i = 0; i < n; i++) fan.push([pts[rings.length - 1][i], apex, pts[rings.length - 1][(i + 1) % n]]);
        for (i = 0; i < n; i++) R = Math.max(R, Math.sqrt(pts[0][i][0] * pts[0][i][0] + pts[0][i][2] * pts[0][i][2]));
        c = { cx: cx, cz: cz, n: n, gaps: rings.length - 1, tris: tris, fan: fan, R2: R * R };
        if (_crowns) _crowns.set(pad, c);
        return c;
    }
    // The height of triangle T over (x, z), with its slope in g, or NaN if the
    // point is not over it.
    function overTri(T, x, z, g) {
        var A = T[0], B = T[1], C2 = T[2];
        var e1x = B[0] - A[0], e1z = B[2] - A[2], e2x = C2[0] - A[0], e2z = C2[2] - A[2];
        var det = e1x * e2z - e2x * e1z;
        if (Math.abs(det) < 1e-12) return NaN;
        var px = x - A[0], pz = z - A[2];
        var u = (px * e2z - e2x * pz) / det, v = (e1x * pz - px * e1z) / det;
        if (u < -1e-9 || v < -1e-9 || u + v > 1 + 1e-9) return NaN;
        var e1y = B[1] - A[1], e2y = C2[1] - A[1];
        if (g) {
            g.x = (e1y * e2z - e2y * e1z) / det;
            g.z = (e2y * e1x - e1y * e2x) / det;
        }
        return A[1] + u * e1y + v * e2y;
    }
    // How far the crown stands over its pad's top at (x, z); 0 off it.
    function crownAt(pad, x, z, g) {
        var c = crownOf(pad), dx = x - c.cx, dz = z - c.cz, y, k, i;
        if (g) { g.x = 0; g.z = 0; }
        if (dx * dx + dz * dz >= c.R2) return 0;
        var a = Math.atan2(dz, dx);
        if (a < 0) a += Math.PI * 2;
        var s = Math.floor(a / (Math.PI * 2) * c.n) % c.n;
        for (k = 0; k < c.gaps; k++) {
            i = (k * c.n + s) * 2;
            y = overTri(c.tris[i], dx, dz, g);
            if (y === y) return y;
            y = overTri(c.tris[i + 1], dx, dz, g);
            if (y === y) return y;
        }
        for (i = 0; i < c.fan.length; i++) {
            y = overTri(c.fan[i], dx, dz, g);
            if (y === y) return y;
        }
        if (g) { g.x = 0; g.z = 0; }
        return 0;           // on the flat lip between the rim and the outline
    }
    // Every triangle of a crown, relative to the pad's middle and top: render.addCrown's mesh.
    function crownTris(pad) {
        var c = crownOf(pad);
        return c.tris.concat(c.fan);
    }
    var _cg = { x: 0, z: 0 };
    var _bumpGrids = typeof WeakMap !== 'undefined' ? new WeakMap() : null;
    var BUMP_STEP = 6;
    function bumpGrid(pad) {
        var b = pad.bumps;
        if (!b || b.length <= 12) return null;
        var c = _bumpGrids && _bumpGrids.get(pad);
        /* The same array, not only the same count: an estate's ground tile
           can be handed a new bumps array of the same length after it was
           first asked a height, and the old index then sums humps that are
           no longer there (Båstad 1's rough stood 0.13 under its bunker). */
        if (c && c.b === b && c.n === b.length) return c.rows;
        var i, m, x0, x1, z0, z1, ix, iz, ix0, ix1, iz0, iz1, row, cell;
        var minIx = Infinity, maxIx = -Infinity, minIz = Infinity, maxIz = -Infinity;
        var boxes = new Int32Array(b.length * 4);
        for (i = 0; i < b.length; i++) {
            m = b[i];
            m._r2 = m.r * m.r;
            if (m.line) {
                var L = m.line;
                x0 = Math.min(L[0], L[2]) - m.r; x1 = Math.max(L[0], L[2]) + m.r;
                z0 = Math.min(L[1], L[3]) - m.r; z1 = Math.max(L[1], L[3]) + m.r;
            } else if (m.ring) {
                var rr = m.ring.R + m.r;
                x0 = m.ring.cx - rr; x1 = m.ring.cx + rr;
                z0 = m.ring.cz - rr; z1 = m.ring.cz + rr;
            } else if (m.bank) {
                x0 = m.bank.x0; x1 = m.bank.x1;
                z0 = m.bank.z0 - m.bank.m0; z1 = m.bank.z1 + m.bank.m1;
            } else if (m.brow) {
                // From the lowest the line comes to the far edge of the pad.
                x0 = pad.x; x1 = pad.x + pad.w;
                z0 = m.brow[6] - Math.abs(m.brow[0]) - Math.abs(m.brow[3]) - m.r * 2; z1 = pad.z + pad.d;
            } else {
                x0 = m.cx - m.r; x1 = m.cx + m.r;
                z0 = m.cz - m.r; z1 = m.cz + m.r;
            }
            ix0 = Math.floor(x0 / BUMP_STEP); ix1 = Math.floor(x1 / BUMP_STEP);
            iz0 = Math.floor(z0 / BUMP_STEP); iz1 = Math.floor(z1 / BUMP_STEP);
            boxes[i * 4] = ix0; boxes[i * 4 + 1] = ix1;
            boxes[i * 4 + 2] = iz0; boxes[i * 4 + 3] = iz1;
            if (ix0 < minIx) minIx = ix0;
            if (ix1 > maxIx) maxIx = ix1;
            if (iz0 < minIz) minIz = iz0;
            if (iz1 > maxIz) maxIz = iz1;
        }
        var nx = maxIx - minIx + 1, nz = maxIz - minIz + 1, rows;
        if (nx > 0 && nz > 0 && nx * nz <= 120000) {
            var cells = new Array(nx * nz);
            for (i = 0; i < b.length; i++) {
                m = b[i];
                ix0 = boxes[i * 4] - minIx; ix1 = boxes[i * 4 + 1] - minIx;
                iz0 = boxes[i * 4 + 2] - minIz; iz1 = boxes[i * 4 + 3] - minIz;
                for (iz = iz0; iz <= iz1; iz++) {
                    var off = iz * nx;
                    for (ix = ix0; ix <= ix1; ix++) {
                        cell = cells[off + ix];
                        if (!cell) cells[off + ix] = [m];
                        else cell.push(m);
                    }
                }
            }
            rows = { step: BUMP_STEP, inv: 1 / BUMP_STEP, x0: minIx, z0: minIz, nx: nx, nz: nz, cells: cells };
        } else {
            rows = { step: BUMP_STEP };
            for (i = 0; i < b.length; i++) {
                m = b[i];
                ix0 = boxes[i * 4]; ix1 = boxes[i * 4 + 1];
                iz0 = boxes[i * 4 + 2]; iz1 = boxes[i * 4 + 3];
                for (iz = iz0; iz <= iz1; iz++) {
                    row = rows[iz] || (rows[iz] = {});
                    for (ix = ix0; ix <= ix1; ix++) {
                        cell = row[ix] || (row[ix] = []);
                        cell.push(m);
                    }
                }
            }
        }
        if (_bumpGrids) _bumpGrids.set(pad, { b: b, n: b.length, rows: rows });
        return rows;
    }

    function padHeight(pad, x, z) {
        var h = pad.y + (pad.sx || 0) * (x - pad.x) + (pad.sz || 0) * (z - pad.z);
        if (pad.crown) h += crownAt(pad, x, z);
        if (pad.field) {
            var fm = calmAt(pad.calm, x, z, _mg);
            h += _mg.level + fm * (fieldAt(pad.field, x, z, _fg) - _mg.level);
        }
        var b = pad.bumps, i, m, dx, dz, q;
        if (b) {
            if (b.length > 12) {
                var bg = bumpGrid(pad);
                if (bg) b = estateCell(bg, x, z);
            }
            for (i = 0; i < b.length; i++) {
                m = b[i];
                if (m.bank) { h += bankAt(m, x, z); continue; }
                if (m.line || m.ring || m.brow) {
                    q = spine(m, x, z);
                } else {
                    dx = x - m.cx; dz = z - m.cz;
                    q = dx * dx + dz * dz;
                }
                // The cheap reject first: on a course-sized dune field most
                // humps are nowhere near the point and never cost a sqrt.
                if (q >= (m._r2 || m.r * m.r)) continue;
                h += m.a * 0.5 * (Math.cos(Math.PI * Math.sqrt(q) / m.r) + 1);
            }
        }
        return h;
    }

    /* Which way the ground falls, as (dh/dx, dh/dz). For a plain pad this is
       just its tilt; a hump adds its own radial slope, dh/dd = -aπ/2r·sin(πd/r)
       spread over the direction from its middle. Written into `out` because
       the grounded branch of the integrator asks for it on every substep and
       an allocation per substep is an allocation per substep. */
    var _grad = { x: 0, z: 0 };
    function padGrad(pad, x, z, out) {
        out = out || _grad;
        out.x = pad.sx || 0;
        out.z = pad.sz || 0;
        if (pad.field) {
            var fm = calmAt(pad.calm, x, z, _mg), ff = fieldAt(pad.field, x, z, _fg) - _mg.level;
            out.x += fm * _fg.x + ff * _mg.x;
            out.z += fm * _fg.z + ff * _mg.z;
        }
        if (pad.crown) {
            crownAt(pad, x, z, _cg);
            out.x += _cg.x;
            out.z += _cg.z;
        }
        var b = pad.bumps, i, m, dx, dz, q, d, k;
        if (b) {
            if (b.length > 12) {
                var bg = bumpGrid(pad);
                if (bg) b = estateCell(bg, x, z);
            }
            for (i = 0; i < b.length; i++) {
                m = b[i];
                if (m.bank) {
                    bankAt(m, x, z, _bk);
                    out.x += _bk.x; out.z += _bk.z;
                    continue;
                }
                if (m.line || m.ring || m.brow) {
                    q = spine(m, x, z);
                    dx = _sp.x; dz = _sp.z;
                } else {
                    dx = x - m.cx; dz = z - m.cz;
                    q = dx * dx + dz * dz;
                }
                if (q >= (m._r2 || m.r * m.r)) continue;
                d = Math.sqrt(q);
                if (d < 1e-6) continue;          // the summit is flat
                k = -m.a * 0.5 * Math.PI / m.r * Math.sin(Math.PI * d / m.r) / d;
                out.x += k * dx;
                out.z += k * dz;
            }
        }
        return out;
    }

    // How steep the ground is here, as a gradient. Only the settling rule and
    // the tests need the magnitude on its own.
    function slopeAt(pad, x, z) {
        var g = padGrad(pad, x, z, _slope);
        return Math.sqrt(g.x * g.x + g.z * g.z);
    }
    var _slope = { x: 0, z: 0 };

    /* How far a round pad reaches in one direction, which is not the same
       answer in every direction.

       A green is a shape that was mown rather than one that was compassed, so
       an inlaid disc carries a handful of low harmonics — its `wave` — that
       pull the edge in and out again over the course of a turn. The angle is
       measured the way the renderer measures it, atan2(dz, dx), so the outline
       the ball rolls off is the outline that was drawn.

       The one rule the wave obeys is that it only ever bites **inwards**: the
       radius runs between `pad.rIn` and `pad.r` and never past it. Everything
       that reasons about a disc from the outside — the dune field's keep-outs,
       the room a cup needs, the tests that walk a green's rim for out of
       bounds — measures against pad.r, and a shape that stays inside that
       circle cannot break any of them. A pad with no wave is the circle it
       always was. */
    function padRadius(pad, ang) {
        var w = pad.wave, i, s, r = pad.r, c, n;
        /* A round pad may be a regular polygon (`sides`, turned by `turn`):
           a hexagonal rink. `pad.r` is the corner and `pad.rIn` the middle of
           a side, so it stays inside its circle like everything else here. */
        if (pad.sides) {
            c = Math.PI * 2 / pad.sides;
            s = ang - (pad.turn || 0);
            s -= c * Math.floor(s / c) + c / 2;
            return pad.rIn / Math.cos(s);
        }
        /* A round pad may be an oval, and a bunker usually is: a circle is
           what a compass draws, and a hollow scraped out of a hillside is
           longer one way than the other. `rx` and `rz` are the semi-axes and
           `pad.r` the longer of the two — which is what everything measuring a
           disc from the outside keeps using, since an ellipse inside its own
           bounding circle can no more break a clearance than a wave can.

           The branch is skipped for a true circle, which is most of them, and
           this is asked on every substep. */
        if (pad.rx && pad.rx !== pad.rz) {
            c = Math.cos(ang) * pad.rz;
            n = Math.sin(ang) * pad.rx;
            r = pad.rx * pad.rz / Math.sqrt(c * c + n * n);
        }
        if (!w) return r;
        /* A mapped outline (courses.cutTo): the radius itself, every so many
           degrees round from +x, which is how a real green, bunker or square
           tee comes in. It replaces the oval as well as the wave. */
        if (w.shape) {
            n = w.shape.length;
            s = ang / (Math.PI * 2) * n;
            i = Math.floor(s);
            s -= i;
            i = ((i % n) + n) % n;
            return w.shape[i] + (w.shape[(i + 1) % n] - w.shape[i]) * s;
        }
        s = -w.bite;
        for (i = 0; i < w.terms.length; i++) {
            s += w.terms[i][1] * Math.sin(w.terms[i][0] * ang + w.terms[i][2]);
        }
        /* Bays (courses.island): the sea let into the shore round one bearing,
           `[bearing, depth, half-width]`, depth a fraction of the radius and
           the profile a raised cosine, so the shore turns into a bay without a
           corner at either end of it. */
        if (w.bays) {
            for (i = 0; i < w.bays.length; i++) {
                c = ang - w.bays[i][0];
                c -= Math.round(c / (Math.PI * 2)) * Math.PI * 2;
                if (c < 0) c = -c;
                if (c < w.bays[i][2]) s -= w.bays[i][1] * 0.5 * (1 + Math.cos(Math.PI * c / w.bays[i][2]));
            }
        }
        return r * (1 + s);
    }

    function padContains(pad, x, z) {
        if (pad.r) {
            var dx = x - (pad.x + pad.w / 2), dz = z - (pad.z + pad.d / 2);
            var q = dx * dx + dz * dz;
            /* The two cheap answers first. This is asked of every pad on the
               hole on every substep, and the trigonometry above is only worth
               paying for in the band between the wave's troughs and its
               crests — which is a tenth of the disc. */
            if (q > pad.r * pad.r) return false;
            if ((!pad.wave && !pad.sides) || q <= pad.rIn * pad.rIn) return true;
            var rr = padRadius(pad, Math.atan2(dz, dx));
            return q <= rr * rr;
        }
        if (z < pad.z || z > pad.z + pad.d) return false;
        // A road (courses.road): the box is only its bounds — see laneHas.
        if (pad.lane) return x >= pad.x && x <= pad.x + pad.w && laneHas(pad.lane, x, z);
        // A drawn shape (courses.form): the box is only its bounds — see maskHas.
        if (pad.mask) return x >= pad.x && x <= pad.x + pad.w && maskHas(pad.mask, x, z) &&
            (!pad.cell || cellHas(pad.cell, x, z));
        /* Holes in the ground (Challenge mode's `voids`): circles where the
           pad is simply not there, so a ball rolling over one drops through. */
        if (pad.voids) {
            for (var vi = 0; vi < pad.voids.length; vi++) {
                var vd = pad.voids[vi], vx = x - vd.x, vz = z - vd.z;
                if (vx * vx + vz * vz < vd.r * vd.r) return false;
            }
        }
        if (!pad.west && !pad.east) {
            if (x < pad.x || x > pad.x + pad.w) return false;
            return !pad.round || !cornerCut(pad, x, z);
        }
        /* A mown edge (courses.mow) — and the clamp bounds first, which are
           every place the curve can reach, so a point well clear of the line
           never pays for the trigonometry. */
        var wEdge = pad.west, eEdge = pad.east;
        if (wEdge) {
            if (x < wEdge.lo) return false;
        } else if (x < pad.x) {
            return false;
        }
        if (eEdge) {
            if (x > eEdge.hi) return false;
        } else if (x > pad.x + pad.w) {
            return false;
        }
        if (wEdge && !(wEdge.lo <= wEdge.hi && x >= wEdge.hi) && x < mowEdge(wEdge, z)) return false;
        if (eEdge && !(eEdge.lo <= eEdge.hi && x <= eEdge.lo) && x > mowEdge(eEdge, z)) return false;
        return true;
    }

    /* A rounded corner (courses.roundCorners): `pad.round` names a radius
       for any of sw, se, nw and ne — s and w being the low z and the low x —
       and the ground in the corner square outside that quarter-circle is not
       there. Asked only of a point already inside the rectangle, so the
       corner is the only thing left to rule on. */
    function cornerCut(pad, x, z) {
        var c = pad.round;
        var west = x < pad.x + pad.w / 2, south = z < pad.z + pad.d / 2;
        var r = south ? (west ? c.sw : c.se) : (west ? c.nw : c.ne);
        if (!r) return false;
        var ox = west ? pad.x + r - x : x - (pad.x + pad.w - r);
        var oz = south ? pad.z + r - z : z - (pad.z + pad.d - r);
        /* A corner named in `pad.cham` is cut off at forty-five degrees
           instead (endless.js): the line between the same two points the
           arc would join, so the ground it gives up is the triangle beyond. */
        if (pad.cham && pad.cham[south ? (west ? 'sw' : 'se') : (west ? 'nw' : 'ne')]) return ox + oz > r;
        return ox > 0 && oz > 0 && ox * ox + oz * oz > r * r;
    }

    /* ── the mown line ──

       A fairway is not a strip: the mower follows the ground and the eye, and
       the edge it leaves wanders across the hole and rounds off at either end.
       `courses.mow` writes one as a *ribbon* — a centre line and a half-width
       down the hole, each a list of knots eased into one another so a fairway
       that jogs between rows bends instead of stepping, a few long sines on
       each side so the two edges do not wander together, and a quarter-ellipse
       at each end so the fairway finishes in a curve rather than a line across
       the hole.

       A pad carries it as `west` and/or `east`: {r: ribbon, s: -1 or 1, lo,
       hi}. The pad either side of a seam holds the *same* edge object, so the
       fairway and the rough beside it agree to the bit about where one stops
       and the other starts — there is no gap to fall through and no overlap
       for the surface lookup to argue over. `lo` and `hi` clamp the curve
       inside the row cells it was cut between, which is what keeps every pad
       a real pad whatever the sines do.

       Plain data, evaluated here, because this is where the ball asks. The
       pad's own x and w stay the cell it was written as, so everything that
       reads a pad as a rectangle — the editor, the audit's seams — still sees
       the straight row the hole was authored in, and only the two things that
       have to agree about the curve (this, and the terrain the renderer
       draws) ever see it. */
    function knot(list, z) {
        var i, a, b, t;
        if (z <= list[0][0]) return list[0][1];
        for (i = 1; i < list.length; i++) {
            b = list[i];
            if (z > b[0]) continue;
            a = list[i - 1];
            t = b[0] - a[0];
            if (t <= 1e-9) return b[1];
            t = (z - a[0]) / t;
            return a[1] + (b[1] - a[1]) * t * t * (3 - 2 * t);
        }
        return list[list.length - 1][1];
    }

    // How much of its width a ribbon has `d` in from an end rounded over `t`:
    // a quarter-ellipse, so the edge arrives at the tip square to the hole.
    function cap(d, t) {
        if (!t || d >= t) return 1;
        if (d <= 0) return 0;
        d = 1 - d / t;
        return Math.sqrt(1 - d * d);
    }

    // Two-slot pure lookup cache: adjacent fairway and rough pads share the
    // exact same edge object, and minimap scanlines hold z constant across a row.
    var _me0 = null, _mz0 = NaN, _mx0 = 0;
    var _me1 = null, _mz1 = NaN, _mx1 = 0;
    function mowEdge(e, z) {
        if (e === _me0 && z === _mz0) return _mx0;
        if (e === _me1 && z === _mz1) return _mx1;
        var r = e.r, w = e.s < 0 ? r.w : r.e, n = 0, i, x;
        for (i = 0; i < w.length; i++) n += w[i][1] * Math.sin(w[i][0] * z + w[i][2]);
        x = knot(r.c, z) + e.s * cap(z - r.z0, r.t0) * cap(r.z1 - z, r.t1) * (knot(r.h, z) + n);
        x = x < e.lo ? e.lo : x > e.hi ? e.hi : x;
        _me1 = _me0; _mz1 = _mz0; _mx1 = _mx0;
        _me0 = e; _mz0 = z; _mx0 = x;
        return x;
    }

    /* ── the road ──

       Every pad above is a rectangle with something done to it — a corner
       rounded, a side mown, a disc inscribed in it — and every one of them
       still has four sides that run along x and z. Which is why every bend on
       a drawn hole was a right angle: a road that turns was two rectangles
       meeting at a corner, and the best that could be done for it was to
       round the outside of that corner off.

       `pad.lane` is ground laid along a line rather than over a box: a road of
       one width whose centreline is a chain of straights and arcs of circles,
       each leaving in the direction the last one arrived in, so the road bends
       without a kink anywhere along it (courses.road writes one the way a
       driver would — so far straight on, then round a radius through so many
       degrees). The pad's x/z/w/d are its bounds and nothing more, so
       everything that only wants to know roughly where a pad is — the hole's
       bounds, the camera, the slab's depth — is unchanged; everything that
       asks where the ground actually *is* comes here.

         hw     half the road's width
         cap0   true for a round end where the road starts, cap1 where it
         cap1   finishes; otherwise it stops square across itself
         segs   the pieces, in order, each `s0` along the road from its start:
                  a straight  { x0, z0, ux, uz, len }
                  an arc      { cx, cz, R, a0, sweep, len } — angles atan2's,
                              as courses.arc measures them, the sweep signed
                              and never more than half a turn, so the wedge
                              below is two cross products and no atan2

       Height is not the road's business. A road is a pad, so its level is
       pad.y and anything shaped into it is `bumps` like any other pad's — a
       banked turn is a `channel` laid along the outside of an arc — and
       padHeight and padGrad never learn the road is there.

       Asked of every pad under the ball on every substep, so the cheap answers
       go first: the bounds (padContains), then per piece the band of radius or
       the span along it, and the sideways test last. */
    var LANE_EPS = 1e-9;
    function laneHas(L, x, z) {
        var segs = L.segs, hw = L.hw, i, g, px, pz, t, q;
        for (i = 0; i < segs.length; i++) {
            g = segs[i];
            if (g.R) {
                px = x - g.cx; pz = z - g.cz;
                q = px * px + pz * pz;
                if (q < g.in2 || q > g.out2) continue;
                // Inside the wedge: past the start radius and short of the
                // end one, both in the turn's own sense.
                if ((g.sx * pz - g.sz * px) * g.turn < -LANE_EPS) continue;
                if ((g.ex * pz - g.ez * px) * g.turn > LANE_EPS) continue;
                return true;
            }
            px = x - g.x0; pz = z - g.z0;
            t = px * g.ux + pz * g.uz;
            if (t < -LANE_EPS || t > g.len + LANE_EPS) continue;
            t = px * g.uz - pz * g.ux;
            if (t <= hw && t >= -hw) return true;
        }
        if (L.cap0) {
            px = x - L.x0; pz = z - L.z0;
            if (px * px + pz * pz <= hw * hw) return true;
        }
        if (!L.cap1) return false;
        px = x - L.x1; pz = z - L.z1;
        return px * px + pz * pz <= hw * hw;
    }

    /* Where a road is at `s` along it: the point on the centreline and the
       unit vector square to it on the side a positive (yaw-wise) turn bends
       towards, written into `out` as [x, z, nx, nz]. Not hot — the renderer
       walks a road with it once, to draw it, and the rails are laid off it —
       so it is a plain search through the pieces. */
    function lanePoint(L, s, out) {
        var segs = L.segs, i, g, t, a;
        out = out || [0, 0, 0, 0];
        for (i = 0; i < segs.length - 1 && s > segs[i].s0 + segs[i].len; i++) { /* find it */ }
        g = segs[i];
        t = Math.max(0, Math.min(g.len, s - g.s0));
        if (!g.R) {
            out[0] = g.x0 + g.ux * t; out[1] = g.z0 + g.uz * t;
            out[2] = g.uz; out[3] = -g.ux;
            return out;
        }
        a = g.a0 + g.sweep * t / g.len;
        out[0] = g.cx + Math.cos(a) * g.R; out[1] = g.cz + Math.sin(a) * g.R;
        // A positive turn of yaw is clockwise in atan2's sense (turn -1) and
        // bends towards its centre, so that side's normal points inwards on
        // it and outwards on a turn the other way.
        out[2] = g.turn * Math.cos(a); out[3] = g.turn * Math.sin(a);
        return out;
    }

    /* Where to sample a road so that no chord is longer than `step`: both
       ends of every straight, and an arc cut evenly. Shared by the outline
       below and by the renderer's ribbon, so the two agree to the vertex. */
    function laneCuts(L, step) {
        var cuts = [], i, k, g, n;
        for (i = 0; i < L.segs.length; i++) {
            g = L.segs[i];
            n = g.R ? Math.max(2, Math.ceil(g.len / step)) : 1;
            for (k = 0; k < n; k++) cuts.push(g.s0 + g.len * k / n);
        }
        cuts.push(L.length);
        return cuts;
    }

    /* A road's outline, walked once round anticlockwise (atan2's sense, as
       every other outline in the game is walked): along the side a positive
       turn bends towards, round the far end, back along the other side and
       round the near end. `step` is the longest chord on a curve. */
    function laneOutline(L, step) {
        var cuts = laneCuts(L, step), near = [], far = [], out, i, k, p = [0, 0, 0, 0];
        var m = Math.max(4, Math.ceil(Math.PI * L.hw / step));
        for (i = 0; i < cuts.length; i++) {
            lanePoint(L, cuts[i], p);
            near.push([p[0] + p[2] * L.hw, p[1] + p[3] * L.hw]);
            far.push([p[0] - p[2] * L.hw, p[1] - p[3] * L.hw]);
        }
        out = near;
        // A round end, from the + side round to the - side through `dir`.
        function end(x, z, nx, nz, dx, dz) {
            for (k = 1; k < m; k++) {
                var t = Math.PI * k / m, c = Math.cos(t), s = Math.sin(t);
                out.push([x + (nx * c + dx * s) * L.hw, z + (nz * c + dz * s) * L.hw]);
            }
        }
        lanePoint(L, L.length, p);
        if (L.cap1) end(p[0], p[1], p[2], p[3], -p[3], p[2]);
        for (i = far.length - 1; i >= 0; i--) out.push(far[i]);
        lanePoint(L, 0, p);
        if (L.cap0) end(p[0], p[1], -p[2], -p[3], p[3], -p[2]);
        return out;
    }

    /* ── the drawn shape ──

       `pad.mask` is ground whose outline is a picture rather than a box: a
       spiral, a fractal, a maze, the Mandelbrot set (courses.form). It is
       authored as a signed distance — negative inside, positive outside —
       and courses.js samples that once, on a square grid `d` apart, so the
       ball never runs the author's function: it reads the grid back
       bilinearly here and is on the ground wherever that is not positive.
       The outline the renderer draws and the rails stand along are the same
       grid's marching squares, which put the edge exactly where this
       interpolation crosses zero along every cell side.

         x0, z0   the grid's first sample; nx, nz how many each way
         d        the spacing
         v        the samples, row by row (z outer, x inner)

       Off the grid is outside. Height is not the shape's business: a drawn
       shape is a pad, its level `y` and its tilt `sx`/`sz` like any other. */
    function maskHas(m, x, z) {
        var fx = (x - m.x0) / m.d, fz = (z - m.z0) / m.d;
        if (fx < 0 || fz < 0 || fx > m.nx - 1 || fz > m.nz - 1) return false;
        var ix = Math.min(m.nx - 2, Math.floor(fx)), iz = Math.min(m.nz - 2, Math.floor(fz));
        var ux = fx - ix, uz = fz - iz, o = iz * m.nx + ix, v = m.v;
        return (v[o] * (1 - ux) + v[o + 1] * ux) * (1 - uz) +
            (v[o + m.nx] * (1 - ux) + v[o + m.nx + 1] * ux) * uz <= 0;
    }

    /* A Voronoi cell (courses.form with `cell`): ground that is this seed's
       because no other seed is nearer — the lower index taking a tie, so
       every point of a tiling is in exactly one cell. Three cells meet at a
       point no grid can interpolate, and a sampled edge leaves a pinhole
       there; so a cell's grid is drawn a little wide and this has the last
       word, exactly. */
    function cellHas(c, x, z) {
        var s = c.seeds, i = c.i, dx = x - s[i][0], dz = z - s[i][1], mine = dx * dx + dz * dz, j, q;
        for (j = 0; j < s.length; j++) {
            if (j === i) continue;
            dx = x - s[j][0]; dz = z - s[j][1];
            q = dx * dx + dz * dz;
            if (q < mine || (q === mine && j < i)) return false;
        }
        return true;
    }

    /* The floor of the cup, as a pad the rest of the code can treat like any
       other. It has no footprint of its own: surfaceUnder() hands it back for
       points inside the cup, and its friction is what stops a ball that has
       dropped in from rattling about down there. */
    var CUP_PAD = { x: 0, z: 0, w: 0, d: 0, y: 0, kind: 'cup', sx: 0, sz: 0 };

    /* The pad the ball is standing on: the highest one under the point that is
       not above `ceil`. The ceiling is what makes bridges work — a ball on the
       ground below a walkway must not be teleported onto it, and a ball on the
       walkway must not fall through to the ground.

       Inside the cup there is no green at all — the ground there is the floor
       of the hole, a cup's depth below. That one substitution is what makes the
       cup a hole rather than a rule: a ball whose centre crosses the rim runs
       out of support and falls, exactly as it would over any other edge.

       And under a pad that `stands` there is no ground at all (v1.126.0). A
       standing disc — Redstone's mesa, The Ait's island, every cliff on Coral
       Keys — is ground of its own with sides, drawn as a solid slab all the
       way down, and it is laid *over* ground that carries on underneath it:
       the commons under the mesa, the island's beach under a headland or a
       shelf. To the ceiling rule that is exactly a bridge. A ball on the beach
       looked up, saw the cliff's top above its ceiling, passed over it, and
       was handed the beach running on beneath — so the kerb backstop never
       fired (there was ground ahead the ball could stand on) and neither did
       the mid-air face test (there was support at the ball's own height). A
       putt rolled straight into the face of The Shelf and came to rest a unit
       inside the cliff, on sand nobody could see; a low iron flew into it and
       out of the far side. Redstone's mesa, "short and left meets rock and
       comes back", let the ball roll under three units of rock.

       So a standing pad that is over the ceiling here is a statement that the
       point is *inside* it, and nothing below can be stood on. That is the
       answer a cliff over nothing already got, which is what the backstop and
       the face test were written for: no support, ground above, so a face.
       It costs a flag read on the branch that was already skipping the pad,
       which is only taken beside a riser or under a bridge, and a bridge does
       not stand. */
    var INLAY_EPS = 1e-6;

    var EMPTY_CELL = [];
    function estateCell(rows, x, z) {
        if (rows.cells) {
            var ix = Math.floor(x * rows.inv) - rows.x0;
            if (ix < 0 || ix >= rows.nx) return EMPTY_CELL;
            var iz = Math.floor(z * rows.inv) - rows.z0;
            if (iz < 0 || iz >= rows.nz) return EMPTY_CELL;
            return rows.cells[iz * rows.nx + ix] || EMPTY_CELL;
        }
        var row = rows[Math.floor(z / rows.step)];
        return (row && row[Math.floor(x / rows.step)]) || EMPTY_CELL;
    }

    function buildFlatGrid(step, items, boxes, count, minIx, maxIx, minIz, maxIz) {
        var nx = maxIx - minIx + 1, nz = maxIz - minIz + 1, i, ix, iz, ix0, ix1, iz0, iz1, cell, row;
        if (count > 0 && nx > 0 && nz > 0 && nx * nz <= 120000) {
            var cells = new Array(nx * nz);
            for (i = 0; i < count; i++) {
                var item = items[i];
                ix0 = boxes[i * 4] - minIx; ix1 = boxes[i * 4 + 1] - minIx;
                iz0 = boxes[i * 4 + 2] - minIz; iz1 = boxes[i * 4 + 3] - minIz;
                for (iz = iz0; iz <= iz1; iz++) {
                    var off = iz * nx;
                    for (ix = ix0; ix <= ix1; ix++) {
                        cell = cells[off + ix];
                        if (!cell) cells[off + ix] = [item];
                        else cell.push(item);
                    }
                }
            }
            return { step: step, inv: 1 / step, x0: minIx, z0: minIz, nx: nx, nz: nz, cells: cells };
        }
        var rows = { step: step };
        for (i = 0; i < count; i++) {
            var it = items[i];
            ix0 = boxes[i * 4]; ix1 = boxes[i * 4 + 1];
            iz0 = boxes[i * 4 + 2]; iz1 = boxes[i * 4 + 3];
            for (iz = iz0; iz <= iz1; iz++) {
                row = rows[iz] || (rows[iz] = {});
                for (ix = ix0; ix <= ix1; ix++) {
                    cell = row[ix] || (row[ix] = []);
                    cell.push(it);
                }
            }
        }
        return rows;
    }

    function makeGrid(items, step, margin) {
        if (!items || !items.length) return { step: step, inv: 1 / step, x0: 0, z0: 0, nx: 0, nz: 0, cells: EMPTY_CELL };
        var inv = 1 / step, m = margin || 0, boxes = new Int32Array(items.length * 4);
        var minIx = Infinity, maxIx = -Infinity, minIz = Infinity, maxIz = -Infinity, i, p, ix0, ix1, iz0, iz1;
        for (i = 0; i < items.length; i++) {
            p = items[i];
            ix0 = Math.floor((p.x - m) * inv); ix1 = Math.floor((p.x + p.w + m) * inv);
            iz0 = Math.floor((p.z - m) * inv); iz1 = Math.floor((p.z + p.d + m) * inv);
            boxes[i * 4] = ix0; boxes[i * 4 + 1] = ix1;
            boxes[i * 4 + 2] = iz0; boxes[i * 4 + 3] = iz1;
            if (ix0 < minIx) minIx = ix0;
            if (ix1 > maxIx) maxIx = ix1;
            if (iz0 < minIz) minIz = iz0;
            if (iz1 > maxIz) maxIz = iz1;
        }
        return buildFlatGrid(step, items, boxes, items.length, minIx, maxIx, minIz, maxIz);
    }

    var _padCaches = typeof WeakMap !== 'undefined' ? new WeakMap() : null;
    var _wallCaches = typeof WeakMap !== 'undefined' ? new WeakMap() : null;
    function gridBounds(G) {
        if (G._maxH !== undefined) return;
        var h = G.h, hi = -Infinity, lo = Infinity, i;
        for (i = 0; i < h.length; i++) {
            if (h[i] > hi) hi = h[i];
            if (h[i] < lo) lo = h[i];
        }
        G._maxH = hi;
        G._minH = lo;
    }
    function fieldTermMax(ft, bx0, bx1, bz0, bz1) {
        if (ft.grid) {
            gridBounds(ft.grid);
            var fa = ft.a === undefined ? 1 : ft.a;
            return Math.max(0, fa * ft.grid._maxH, fa * ft.grid._minH);
        }
        if (ft.wave) return Math.abs(ft.a);
        if (ft.ripple) return (ft.fall || 0) >= 0 ? Math.abs(ft.a) : Infinity;
        if (ft.gauss || ft.lemniscate) return Math.max(0, ft.a);
        if (ft.rose || ft.spiral) return Math.abs(ft.a);
        if (ft.helix) return Math.max(0, ft.a);
        if (ft.terrace) return Math.max(0, -ft.a);
        if (ft.edge) return Math.max(0, (ft.a || 0) + Math.abs(ft.b || 0));
        if (ft.saddle) {
            var v = ft.a / (ft.s * ft.s);
            var dx0 = bx0 - ft.saddle[0], dx1 = bx1 - ft.saddle[0];
            var dz0 = bz0 - ft.saddle[1], dz1 = bz1 - ft.saddle[1];
            var maxDx2 = Math.max(dx0 * dx0, dx1 * dx1);
            var maxDz2 = Math.max(dz0 * dz0, dz1 * dz1);
            return Math.max(0, v > 0 ? v * maxDx2 : -v * maxDz2);
        }
        return Infinity;
    }
    function padCache(hole) {
        var pads = hole.pads || EMPTY_CELL, waters = hole.water || EMPTY_CELL;
        var hasWet = !!hole.wetGrid;
        var c = _padCaches && _padCaches.get(hole);
        if (c && c.nPads === pads.length && c.nWater === waters.length && c.hasWet === hasWet) return c;
        var i, k, p, padRows = hole.padRows || null;
        var maxPadY = -Infinity, maxWaterY = -Infinity;
        var STEP = 8, inv = 1 / STEP, ix0, ix1, iz0, iz1;

        if (!padRows && pads.length > 12) {
            var pBoxes = new Int32Array(pads.length * 4);
            var pMinIx = Infinity, pMaxIx = -Infinity, pMinIz = Infinity, pMaxIz = -Infinity;
            for (i = 0; i < pads.length; i++) {
                p = pads[i];
                var px0 = p.west ? Math.min(p.x, p.west.lo) : p.x;
                var px1 = p.east ? Math.max(p.x + p.w, p.east.hi) : p.x + p.w;
                ix0 = Math.floor(px0 * inv); ix1 = Math.floor(px1 * inv);
                iz0 = Math.floor(p.z * inv); iz1 = Math.floor((p.z + p.d) * inv);
                pBoxes[i * 4] = ix0; pBoxes[i * 4 + 1] = ix1;
                pBoxes[i * 4 + 2] = iz0; pBoxes[i * 4 + 3] = iz1;
                if (ix0 < pMinIx) pMinIx = ix0;
                if (ix1 > pMaxIx) pMaxIx = ix1;
                if (iz0 < pMinIz) pMinIz = iz0;
                if (iz1 > pMaxIz) pMaxIz = iz1;
            }
            padRows = buildFlatGrid(STEP, pads, pBoxes, pads.length, pMinIx, pMaxIx, pMinIz, pMaxIz);
        }
        for (i = 0; i < pads.length; i++) {
            p = pads[i];
            var bx0 = p.west ? Math.min(p.x, p.west.lo) : p.x;
            var bx1 = p.east ? Math.max(p.x + p.w, p.east.hi) : p.x + p.w;
            var sx = p.sx || 0, sz = p.sz || 0;
            var py = p.y + Math.max(sx * (bx0 - p.x), sx * (bx1 - p.x)) + Math.max(0, sz * p.d);
            if (p.crown) {
                var co = p.crown === true ? CROWN_PLAIN : p.crown;
                py += Math.min(p.rx || p.r, p.rz || p.r) * (co.h || CROWN_PLAIN.h) * 1.5;
            }
            if (p.bumps) {
                for (k = 0; k < p.bumps.length; k++) py += p.bumps[k].bank ? Math.abs(p.bumps[k].bank.h) : Math.max(0, p.bumps[k].a);
            }
            if (p.field) {
                var fMax = 0;
                for (k = 0; k < p.field.length; k++) {
                    var fm = fieldTermMax(p.field[k], bx0, bx1, p.z, p.z + p.d);
                    if (!isFinite(fm)) { fMax = Infinity; break; }
                    fMax += fm;
                }
                if (p.calm && isFinite(fMax)) {
                    for (k = 0; k < p.calm.length; k++) {
                        if (p.calm[k].level && p.calm[k].level > fMax) fMax = p.calm[k].level;
                    }
                }
                py += fMax;
            }
            if (py > maxPadY) maxPadY = py;
        }
        if (isFinite(maxPadY)) maxPadY += 0.25;
        var wx0 = Infinity, wx1 = -Infinity, wz0 = Infinity, wz1 = -Infinity, waterRows = null;
        for (i = 0; i < waters.length; i++) {
            var wt = waters[i];
            if (wt.y > maxWaterY) maxWaterY = wt.y;
            if (wt.x < wx0) wx0 = wt.x;
            if (wt.x + wt.w > wx1) wx1 = wt.x + wt.w;
            if (wt.z < wz0) wz0 = wt.z;
            if (wt.z + wt.d > wz1) wz1 = wt.z + wt.d;
        }
        if (waters.length > 8) waterRows = makeGrid(waters, 8, 0);
        if (hasWet) {
            gridBounds(hole.wetGrid);
            if (hole.wetGrid._maxH + WET_Y > maxWaterY) maxWaterY = hole.wetGrid._maxH + WET_Y;
        }
        c = {
            nPads: pads.length, nWater: waters.length, hasWet: hasWet,
            padRows: padRows, maxPadY: maxPadY, maxWaterY: maxWaterY,
            wx0: wx0, wx1: wx1, wz0: wz0, wz1: wz1, waterRows: waterRows
        };
        if (_padCaches) _padCaches.set(hole, c);
        return c;
    }

    function wallCache(hole) {
        var walls = hole.walls || EMPTY_CELL;
        var c = _wallCaches && _wallCaches.get(hole);
        if (c && c.nWalls === walls.length) return c;
        var i, w, wallRows = hole.treeRows || null, dynWalls = [], real = G3.realHole(hole);
        var maxWallTop = -Infinity, hasSweep = false, hasOrbit = false, unseated = false;
        var STEP = 8, inv = 1 / STEP, ix0, ix1, iz0, iz1;
        var buildWallRows = !wallRows && walls.length > 20;
        var statWalls = buildWallRows ? [] : null;
        var wBoxes = buildWallRows ? new Int32Array(walls.length * 4) : null;
        var wMinIx = Infinity, wMaxIx = -Infinity, wMinIz = Infinity, wMaxIz = -Infinity;
        for (i = 0; i < walls.length; i++) {
            w = walls[i];
            if (w.seat && w.base === undefined) unseated = true;
            if (w.sails || w.launch) maxWallTop = Infinity;
            else {
                var wt = (w.base || 0) + (real && isTrunk(w) ? foliage(w).top : w.h);
                if (wt > maxWallTop) maxWallTop = wt;
            }
            if (w.swing && w.swing.snap && w.swing.hinge) hasSweep = true;
            if (w.orbit) hasOrbit = true;
            var isDyn = !!(w.move || w.spin || w.swing || w.sails || w.orbit || w.launch);
            if (isDyn) {
                if (buildWallRows || hole.treeRows) dynWalls.push(w);
            } else if (buildWallRows) {
                var reach = (w.w + w.d) / 2 + 0.5;
                if (real && w._foliage) reach = Math.max(reach, w._foliage.radius);
                var wcx = w.x + w.w / 2, wcz = w.z + w.d / 2;
                ix0 = Math.floor((wcx - reach) * inv); ix1 = Math.floor((wcx + reach) * inv);
                iz0 = Math.floor((wcz - reach) * inv); iz1 = Math.floor((wcz + reach) * inv);
                var si = statWalls.length;
                statWalls.push(w);
                wBoxes[si * 4] = ix0; wBoxes[si * 4 + 1] = ix1;
                wBoxes[si * 4 + 2] = iz0; wBoxes[si * 4 + 3] = iz1;
                if (ix0 < wMinIx) wMinIx = ix0;
                if (ix1 > wMaxIx) wMaxIx = ix1;
                if (iz0 < wMinIz) wMinIz = iz0;
                if (iz1 > wMaxIz) wMaxIz = iz1;
            }
        }
        if (buildWallRows) wallRows = buildFlatGrid(STEP, statWalls, wBoxes, statWalls.length, wMinIx, wMaxIx, wMinIz, wMaxIz);
        if (unseated) maxWallTop = Infinity;
        c = {
            nWalls: walls.length, wallRows: wallRows, dynWalls: dynWalls, real: real,
            maxWallTop: maxWallTop, hasSweep: hasSweep, hasOrbit: hasOrbit
        };
        // Only freeze into WeakMap once courses.build() has seated every wall.
        if (_wallCaches && !unseated) _wallCaches.set(hole, c);
        return c;
    }

    function holePadsAt(hole, x, z) {
        var hc = padCache(hole);
        return hc.padRows ? estateCell(hc.padRows, x, z) : hole.pads;
    }

    function holeWallsAt(hole, x, z) {
        var hc = wallCache(hole);
        if (!hc.wallRows) return hole.walls;
        var cell = estateCell(hc.wallRows, x, z);
        return hc.dynWalls.length ? cell.concat(hc.dynWalls) : cell;
    }

    function holeWallsNear(hole, x, z, r) {
        var hc = wallCache(hole);
        if (!hc.wallRows) return hole.walls;
        var rows = hc.wallRows, step = rows.step;
        var ix0 = Math.floor((x - r) / step), ix1 = Math.floor((x + r) / step);
        var iz0 = Math.floor((z - r) / step), iz1 = Math.floor((z + r) / step);
        if (ix0 === ix1 && iz0 === iz1) {
            var c0 = estateCell(rows, x, z);
            return hc.dynWalls.length ? c0.concat(hc.dynWalls) : c0;
        }
        var out = hc.dynWalls.length ? hc.dynWalls.slice() : [], ix, iz, row, cell, k;
        if (rows.cells) {
            var ax0 = Math.max(0, ix0 - rows.x0), ax1 = Math.min(rows.nx - 1, ix1 - rows.x0);
            var az0 = Math.max(0, iz0 - rows.z0), az1 = Math.min(rows.nz - 1, iz1 - rows.z0);
            for (iz = az0; iz <= az1; iz++) {
                var off = iz * rows.nx;
                for (ix = ax0; ix <= ax1; ix++) {
                    cell = rows.cells[off + ix];
                    if (!cell) continue;
                    for (k = 0; k < cell.length; k++) out.push(cell[k]);
                }
            }
            return out;
        }
        for (iz = iz0; iz <= iz1; iz++) {
            row = rows[iz];
            if (!row) continue;
            for (ix = ix0; ix <= ix1; ix++) {
                cell = row[ix];
                if (!cell) continue;
                for (k = 0; k < cell.length; k++) out.push(cell[k]);
            }
        }
        return out;
    }

    function surfaceUnder(hole, x, z, ceil) {
        var best = null, bestY = -Infinity, pads = hole.pads, i, h, buried = false;
        var hc = padCache(hole);
        if (hc.padRows) pads = estateCell(hc.padRows, x, z);
        for (i = 0; i < pads.length; i++) {
            if (!padContains(pads[i], x, z)) continue;
            h = padHeight(pads[i], x, z);
            if (h > ceil) {
                if (pads[i].stands) buried = true;
                continue;
            }
            /* Highest wins, as it always has. The second clause is the one
               exception the game allows to "pads must not overlap": a pad
               marked `inlay` is laid *into* the one below it at the same
               height — a round green on rolling ground — and takes the tie.

               Without it the lookup would be deciding between two pads that
               are the same height by whichever came first in the array, which
               is the order-dependence the overlap rule exists to prevent. With
               it the answer is the same whatever the order, and the surface is
               continuous either way: an inlay only ever changes what the
               ground is *made of* underfoot, never where it is. */
            if (h > bestY + INLAY_EPS ||
                (pads[i].inlay && h > bestY - INLAY_EPS)) {
                bestY = h; best = pads[i];
            }
        }
        /* Inside a standing pad, below its top: in the rock, not under a deck.
           Before the cup on purpose — a cup cut into a clifftop green is a
           shaft in that rock too, and below the green the shaft's floor is the
           only floor there is, as it is on any green with nothing under it. */
        if (buried) return null;

        var cup = hole.cup;
        if (cup && best !== null && Math.abs(bestY - cup.y) < 0.06) {
            var cdx = x - cup.x, cdz = z - cup.z;
            if (cdx * cdx + cdz * cdz < G3.holeR(hole) * G3.holeR(hole)) {
                var floor = cup.y - G3.cupDepth(hole);
                return floor > ceil ? null : { pad: CUP_PAD, y: floor };
            }
        }
        return best ? { pad: best, y: bestY } : null;
    }

    // Highest pad at a point, ignoring any ceiling. Used to place the ball and
    // the cup from course data that only carries x/z.
    function surfaceTop(hole, x, z) {
        var s = surfaceUnder(hole, x, z, Infinity);
        // …and the top of what stands there: a camera or a line on the ground goes over a teapot too.
        var top = s && hole.things ? thingTop(hole, x, z) : null;
        return top === null ? s : { pad: s.pad, y: Math.max(s.y, top) };
    }

    /* Is the ball's centre inside the ground at this point? Pads are surfaces
       rather than solids, so "inside" has to be said in terms of them: there
       is ground here, and every bit of it is above the centre — nothing to
       stand on, and a face between the ball and the daylight. Being under a
       bridge is not this: there the deck is above the ball but the ground
       below is what surfaceUnder hands back, so it never fires.

       The centre, not the crown. A sphere resting on a surface has its centre
       a radius above it, so a centre below the surface is a ball that is in
       the hillside rather than on it — and measuring from the crown instead
       leaves a radius-deep band around every riser where the ball is already
       inside the face and nothing has noticed. */
    function inFace(hole, x, z, y) {
        return !surfaceUnder(hole, x, z, y) && !!surfaceUnder(hole, x, z, Infinity);
    }

    /* Last resort for a ball that is inside a face and cannot be got out by
       undoing the step that put it there — one that came down the face itself,
       or arrived by some route where the previous position was buried too.
       Shove the centre through the nearest edge of the pad it is under,
       preferring an edge that leaves it in the open.

       Without this the ball has nowhere to go: every step restores a position
       that is itself inside the hill, so it sinks until it is out of the
       world. That is the ball falling through the terrace risers. */
    function ejectFromFace(hole, b, events) {
        var s = surfaceUnder(hole, b.x, b.z, Infinity);
        if (!s || s.pad === CUP_PAD || !s.pad.w || !s.pad.d) return;
        var pad = s.pad, r = G3.ballR(hole);
        var ways = [
            { d: b.x - pad.x, x: pad.x - r, z: b.z, nx: -1, nz: 0 },
            { d: pad.x + pad.w - b.x, x: pad.x + pad.w + r, z: b.z, nx: 1, nz: 0 },
            { d: b.z - pad.z, x: b.x, z: pad.z - r, nx: 0, nz: -1 },
            { d: pad.z + pad.d - b.z, x: b.x, z: pad.z + pad.d + r, nx: 0, nz: 1 }
        ];
        ways.sort(function (a, c) { return a.d - c.d; });
        var pick = ways[0], i;
        for (i = 0; i < ways.length; i++) {
            if (!inFace(hole, ways[i].x, ways[i].z, b.y)) { pick = ways[i]; break; }
        }
        b.x = pick.x; b.z = pick.z;
        if (pick.nx && b.vx * pick.nx < 0) b.vx = -b.vx * C.RESTITUTION;
        if (pick.nz && b.vz * pick.nz < 0) b.vz = -b.vz * C.RESTITUTION;
        events.bounce = true;
    }

    /* Out of bounds, the way a real course means it: a line you may cross,
       and are only punished for stopping beyond.

       The older courses do not need this — they are fenced, and a ball that
       leaves one has physically fallen out of the world, which OOB_Y already
       catches in mid-air. An open course has no fence and no cliff: the ground
       runs to the horizon, so nothing ever falls off it and there has to be a
       boundary that is a *rule* rather than a shape. `hole.fence` is that
       rectangle, and this is checked once, when the ball comes to rest, so a
       ball that runs across the line and back is exactly as fine as it would
       be with a white stake beside it.

       It may also be a *list* of rectangles, in which case in-bounds is inside
       any of them. That is not generality for its own sake: two overlapping
       rectangles make an L, and an L is a dogleg — a hole that bends because
       cutting the corner puts you off the property, which is exactly how a
       real course bends a hole it has no room to bend with trees. */
    function inRect(f, x, z) {
        return x >= f.x && x <= f.x + f.w && z >= f.z && z <= f.z + f.d;
    }

    /* …less the farmland inside it (`hole.outFields`, REAL-COURSES.md →
       "Farmland"): a real course's boundary runs along a field, not along a
       rectangle, and a ball that stops in the farmer's wheat is out. Each is a
       ring [x, z, x, z, …], with its box kept beside it in `box`. */
    function inField(fields, x, z) {
        for (var i = 0; i < fields.length; i++) {
            var f = fields[i].p, b = fields[i].box, on = false;
            if (x < b[0] || x > b[2] || z < b[1] || z > b[3]) continue;
            for (var k = 0, q = f.length - 2; k < f.length; q = k, k += 2) {
                if ((f[k + 1] > z) !== (f[q + 1] > z) &&
                    x < f[k] + (z - f[k + 1]) / (f[q + 1] - f[k + 1]) * (f[q] - f[k])) on = !on;
            }
            if (on) return true;
        }
        return false;
    }

    function outOfBounds(hole, x, z) {
        var f = hole.fence, i;
        if (!f) return false;
        if (hole.outFields && inField(hole.outFields, x, z)) return true;
        if (f.length === undefined) return !inRect(f, x, z);
        for (i = 0; i < f.length; i++) if (inRect(f[i], x, z)) return false;
        return true;
    }

    /* …or among a world's own things: a forged hole (forge.js) marks the
       cells of its grid where something of the world's stands, off the line
       of play — a tree, a rod, a hull — and a ball may roll through one but
       may not stop in it, because it would be resting inside a trunk.
       `hole.outGrid` is `{ x0, z0, d, nx, nz, on }`, `on` keyed by cell
       index; a cell is the square of side `d` round its grid point. */
    function outCell(hole, x, z) {
        var g = hole.outGrid;
        if (!g) return false;
        var i = Math.round((x - g.x0) / g.d), k = Math.round((z - g.z0) / g.d);
        if (i < 0 || k < 0 || i >= g.nx || k >= g.nz) return false;
        return !!g.on[k * g.nx + i];
    }

    /* …but never where the hole is played. The forge marks a cell out when
       something of the world stood there from above, and it cleared only a
       2.2 ring round the cup (tools/forge.mjs → outsOf), so on a 3-wide
       green there were out cells on the putting surface — the owner's ball
       came to rest a putt from the cup on The Pop-Up Book and was called
       out of bounds (v1.246.1, "How can this be out of bounds?"). The tee,
       the green and the painted fairway are drawn clear of the world's
       things (backdrop.mjs → sculpt), so there is nothing there to be out
       among. A cell is dropped when its square touches any of them — every
       non-ghost pad — which means a ball at rest on one is never out by
       the grid, wherever on it, and the ground off them keeps every cell
       the forge gave it. Done once, when the hole is built. */
    function clearOutsOnPlay(hole) {
        var g = hole.outGrid;
        if (!g) return;
        var played = hole.pads.filter(function (p) { return !p.ghost && p.kind !== 'rough'; });
        var h = g.d / 2, n = 0, key, k, i, cx, cz, a, b, hit, j;
        var at = [-h, 0, h];
        for (key in g.on) {
            if (!g.on[key]) continue;
            k = Math.floor(key / g.nx); i = key % g.nx;
            cx = g.x0 + i * g.d; cz = g.z0 + k * g.d;
            hit = false;
            for (j = 0; j < played.length && !hit; j++) {
                for (a = 0; a < 3 && !hit; a++) for (b = 0; b < 3 && !hit; b++) {
                    if (padContains(played[j], cx + at[a], cz + at[b])) hit = true;
                }
            }
            if (hit) delete g.on[key]; else n++;
        }
        g.n = n;
    }

    /* …and the trunks among them, which the ball hits (batch 3, the Tree
       City: "the tree should have collision"). `hole.solidGrid` is the same
       grid as `outGrid`, its `on` a height over the ground for each cell
       that stands: the middle of each thing the world has standing on the
       hole (forge.mjs → solidOf), so a crown is rolled under and a trunk is
       struck. Each cell is a round post of half a cell, as tall as the thing
       is, which gives a rail's bounce: a ball over the top flies on. Only the
       cells round the ball are looked at, so a hole of four hundred costs
       what a hole of four does. */
    function collideSolid(world, events) {
        var g = world.hole.solidGrid, b = world.ball, gi, gk, i, k, t, cx, cz, dx, dz, q, d, nx, nz, vn;
        var br = G3.ballR(world.hole), rr = g.d / 2 + br;
        gi = Math.round((b.x - g.x0) / g.d); gk = Math.round((b.z - g.z0) / g.d);
        for (k = gk - 1; k <= gk + 1; k++) for (i = gi - 1; i <= gi + 1; i++) {
            if (i < 0 || k < 0 || i >= g.nx || k >= g.nz) continue;
            t = g.on[k * g.nx + i];
            if (!t || b.y - br >= g.h[k * g.nx + i] + t) continue;
            cx = g.x0 + i * g.d; cz = g.z0 + k * g.d;
            dx = b.x - cx; dz = b.z - cz; q = dx * dx + dz * dz;
            if (q >= rr * rr) continue;
            d = Math.sqrt(q);
            if (d > 1e-9) { nx = dx / d; nz = dz / d; } else { nx = 0; nz = -1; }
            b.x = cx + nx * rr; b.z = cz + nz * rr;
            vn = b.vx * nx + b.vz * nz;
            if (vn < 0) {
                b.vx -= (1 + C.RESTITUTION) * vn * nx;
                b.vz -= (1 + C.RESTITUTION) * vn * nz;
                events.bounce = true;
            }
        }
    }

    /* Things standing on the ground, struck where they are drawn (The Sugar
       Gate's crockery, portals.js). `hole.things` is a list of slices, each a
       rounded box lying flat: middle `x`, `z`, half sizes `w`, `d`, corner
       radius `c` (all three the same is a round one), turned `a` from the x
       axis, solid from `y0` to `y1`. A teapot is a stack of them, so a ball
       goes under its belly as far as the foot and over its lid only when it
       clears it. `thingEdge` is the way out of one: how far the point is
       outside the edge (less than nothing inside), and the way the edge
       faces there, in `n`. */
    var _tn = { x: 0, z: 0 };
    function thingEdge(t, x, z, n) {
        var ca = Math.cos(t.a || 0), sa = Math.sin(t.a || 0), dx = x - t.x, dz = z - t.z;
        var u = dx * ca + dz * sa, v = dz * ca - dx * sa;
        var su = u < 0 ? -1 : 1, sv = v < 0 ? -1 : 1;
        var qu = Math.abs(u) - t.w + t.c, qv = Math.abs(v) - t.d + t.c, d, nu, nv;
        if (qu > 0 && qv > 0) {
            d = Math.sqrt(qu * qu + qv * qv);
            nu = qu / d; nv = qv / d;
        } else if (qu > qv) { d = qu; nu = 1; nv = 0; } else { d = qv; nu = 0; nv = 1; }
        nu *= su; nv *= sv;
        n.x = nu * ca - nv * sa; n.z = nu * sa + nv * ca;
        return d - t.c;
    }

    /* The side of a thing gives a rail's bounce. Its top is no lie to play
       from: a ball that comes down on one hops on, off the nearest edge. */
    var THING_HOP = 1.4, THING_OFF = 1.6;
    function collideThings(world, was, events) {
        var ts = world.hole.things, b = world.ball, br = G3.ballR(world.hole), i, t, d, vn, n = _tn;
        for (i = 0; i < ts.length; i++) {
            t = ts[i];
            if (b.y - br >= t.y1 || b.y + br <= t.y0) continue;
            d = thingEdge(t, b.x, b.z, n);
            if (d >= br) continue;
            vn = b.vx * n.x + b.vz * n.z;
            if (d < 0 && was - br >= t.y1 - 1e-6) {
                b.y = t.y1 + br;
                b.vy = Math.max(-b.vy * C.RESTITUTION * 0.5, THING_HOP);
                if (vn < THING_OFF) { b.vx += (THING_OFF - vn) * n.x; b.vz += (THING_OFF - vn) * n.z; }
                world.lift = world.air = world.spin = 0;
                b.bite = 0;
                events.bounce = true;
                continue;
            }
            b.x += (br - d) * n.x; b.z += (br - d) * n.z;
            if (vn < 0) {
                b.vx -= (1 + C.RESTITUTION) * vn * n.x;
                b.vz -= (1 + C.RESTITUTION) * vn * n.z;
                events.bounce = true;
            }
        }
    }

    // How high the things stand here, or null where there is none: for the camera and the map.
    function thingTop(hole, x, z) {
        var ts = hole.things, top = null, i;
        if (ts) for (i = 0; i < ts.length; i++) {
            if ((top === null || ts[i].y1 > top) && thingEdge(ts[i], x, z, _tn) < 0) top = ts[i].y1;
        }
        return top;
    }

    // The boundary as a list, whatever it was authored as. The renderer walks
    // it to plant the stakes and the hole's bounds are its extent.
    function fenceRects(hole) {
        var f = hole.fence;
        if (!f) return [];
        return f.length === undefined ? [f] : f;
    }

    function markOutOfBounds(world, events) {
        var b = world.ball;
        if (world.sunk || world.splash || world.out) return;
        /* …or on ground that is out wherever it is: a pad marked `oob` (the
           floor of Redstone's canyon, far below everything that is played) is
           somewhere a ball can be seen to land and may never be played from. */
        var lie = surfaceUnder(world.hole, b.x, b.z, b.y + stepUp(world.hole));
        if (!outOfBounds(world.hole, b.x, b.z) && !(lie && lie.pad.oob) && !outCell(world.hole, b.x, b.z)) return;
        world.out = true;
        events.out = true;
    }

    /* The mouth the ball is over, if any, and only if the ball is low enough
       to go down it. A pipe is a hole in the floor: a putt finds it and a
       lofted shot sails across the top of it, which is what makes "keep it
       down" a thing a hole can ask for without a single wall.

       The exit is placed on whatever ground is at the far end and the ball
       leaves along the pipe's own yaw at the speed it went in. Not the
       direction it arrived from: a pipe has a mouth, and coming out of one
       pointing wherever you happened to enter would make the far end
       unaimable — which is the one thing the far end has to be. */
    function warpUnder(hole, b) {
        var ws = hole.warps, i, w, s;
        if (!ws) return null;
        for (i = 0; i < ws.length; i++) {
            w = ws[i];
            var dx = b.x - w.x, dz = b.z - w.z;
            if (dx * dx + dz * dz > w.r * w.r) continue;
            s = surfaceUnder(hole, b.x, b.z, b.y + stepUp(hole));
            if (!s || b.y - G3.ballR(hole) > s.y + C.WARP_MOUTH) continue;
            return w;
        }
        return null;
    }

    /* ── the wormhole ───────────────────────────────────────────────────

       What happens between the two ends (v1.129.0). For a hundred releases
       a pipe was a teleport: the step that found the ball over a mouth put
       it down rolling out of the far end, and the player saw a ball blink
       out of one place and into another — which reads as a bug, not as a
       pipe. The owner asked for a black hole that swallows it and another
       that opens in the sky and lets it out.

       So taking a pipe starts a ride, `world.warping`, and while it is set
       the step is the ride and nothing else — no ground, no walls, no cup,
       no water, no question of being at rest — exactly as it is on a loop
       (`world.ride`). The ball is *carried*, along a path that is a pure
       function of the time since it went in (`warpPoint`), in three parts
       (CONFIG.WARP_SWALLOW / WARP_DARK / WARP_DROP):

         swallow  a spiral into the middle of the mouth, turning the way the
                  ball was already going round it and sinking as it goes.
                  The ball's own velocity is carried in and faded out over
                  the first part of it, so it does not stop dead at the rim.
         dark     the ball is nowhere; it sits at the sky portal, unseen,
                  while the renderer opens the portal round it.
         drop     out of the portal and down to the exit: a fall from rest
                  in the height, and in the run a curve that leaves the
                  portal still and reaches the ground at the pace the ball
                  will roll on with, so the landing carries straight into the
                  roll instead of jerking.

       And the ride ends where the teleport always did: on the ground at
       exactly (tx, tz), at exactly the speed it went in, along exactly the
       pipe's yaw, with no vertical speed — then the lock, as before. So the
       only thing the ride changes about any shot is the clock, about a
       second of it, and every hole built round a pipe is the hole it was.
       The one place that second could matter is a hole with something
       moving on it, where the ball now arrives a second later into a
       different phase of the machine.

       The path is not physics and does not pretend to be: nothing collides
       with it, it cannot be stopped, and it is the same path every time for
       the same entry. Which is what lets the bot, the lab and the tests run
       it headless and get the answer the screen will show, and what lets
       the replay carry it as numbers (`cloneWarp`). The renderer draws the
       ball where this says and both black holes round it (render.js, "the
       black hole"). */
    /* The great wheel (`hole.wheel`, The Great Wheel on Clockwork Court): a
       Ferris wheel facing the tee, its cars going past the end of a dock. A
       ball that comes to the dock's end no faster than `most` waits there for
       the next car, rides it, and is tipped out over the rail on to a deck:
       from the gold car (number 0) at the top, from any other at `off` of a
       turn. It keeps the line it came in on (how far off the middle) and the
       pace, so both still count. Faster than `most` it runs on between the
       cars. Everything is a function of the world's clock, so the caddie, the
       replay and the picture agree on which car is where. */
    var WHEEL_TIP = 0.62;                            // how high the ball is lifted over the rail
    function wheelTurn(q, k, t) {                    // car k's turn from the bottom, 0..1
        var f = (t / q.every - k) / q.cars;
        return f - Math.floor(f);
    }
    function wheelCar(q, k, t, out) {
        var a = wheelTurn(q, k, t) * 2 * Math.PI;
        out = out || {};
        out.x = q.x + q.side * q.R * Math.sin(a);
        out.y = q.y + q.R * (1 - Math.cos(a));
        return out;
    }
    function boardWheel(world, events) {
        var q = world.hole.wheel, b = world.ball, k;
        if (!world.grounded || b.z < q.z - 0.3 || b.z > q.z + 0.45 || Math.abs(b.x - q.x) > q.w / 2 || b.y > q.y + 0.5) return false;
        var sp = Math.sqrt(b.vx * b.vx + b.vz * b.vz);
        if (sp > q.most) return false;
        // The next car to come to the bottom.
        k = Math.ceil(world.time / q.every - 1e-6);
        world.aboard = { car: ((k % q.cars) + q.cars) % q.cars, at: k * q.every, dx: b.x - q.x, sp: Math.max(q.least, sp * q.keep), out: 0 };
        b.vx = b.vy = b.vz = 0;
        events.aboard = true;
        return true;
    }
    var _wc = {};
    /* The geyser (`hole.geyser`, Eruption on Cinder Cone): a vent in the floor
       of a crater that blows for `blow` seconds, `every` so often. A ball on
       it is thrown `up`, and `x`, `z` along, on top of the pace it has: lying
       still it comes down in one place, rolling through it as it blows it goes
       further. A ball on the vent is never at rest. geyserHeat is how near it
       is, 0 to 1 over the last `warn` seconds, for the picture. */
    function geyserBlows(q, t) { return t - Math.floor(t / q.every) * q.every >= q.every - q.blow; }
    function geyserHeat(q, t) {
        var left = q.every - q.blow - (t - Math.floor(t / q.every) * q.every);
        return left <= 0 ? 1 : Math.max(0, 1 - left / q.warn);
    }
    function onGeyser(q, b) { return (b.x - q.cx) * (b.x - q.cx) + (b.z - q.cz) * (b.z - q.cz) < q.r * q.r; }
    function blowBall(world, events) {
        var q = world.hole.geyser, b = world.ball;
        if (!world.grounded || !onGeyser(q, b) || !geyserBlows(q, world.time)) return false;
        world.grounded = false;
        world.slowFor = 0;
        b.vx = b.vx * q.keep + q.x;
        b.vz = b.vz * q.keep + q.z;
        b.vy = q.up;
        b.y += 0.05;
        events.land = true;
        events.erupt = true;
        return true;
    }
    /* The hollow tree (`hole.flume`, The Avenue): a fallen trunk that is wet
       and steep inside. A ball rolling anywhere on its floor is carried along
       it (+z) up to `pace`, kept to its middle, and shot out of the far end,
       `up` and `out`. A ball in it is never at rest. */
    function inFlume(q, b) { return Math.abs(b.x - q.x) < q.half + 0.1 && b.z > q.z0 && b.z < q.z1; }
    function rideFlume(world, dt, events) {
        var q = world.hole.flume, b = world.ball, u;
        if (!world.grounded || !inFlume(q, b)) return;
        u = Math.min(1, dt * 2.6);
        b.vz += (q.pace - b.vz) * u;
        b.vx += ((q.x - b.x) * 2.5 - b.vx) * u;
        world.slowFor = 0;
        if (b.z > q.z1 - 0.7 && b.vz > 0) {
            world.grounded = false;
            b.vz = q.out; b.vy = q.up; b.y += 0.05;
            events.land = true;
            events.flung = true;
        }
    }
    /* The water wheel (`hole.mill`, Two Brooks). A ball that goes into the
       brook between the wheel and `up` along x floats down to it, a bucket
       takes it up and over in half a turn, and it is tipped into a chute that
       shoots it out at `c1`. The chute runs along +z from `c0`, each [x, y, z].
       A ball that drops into the chute, or on to the top of the wheel, goes
       along too. The buckets are on the world's clock. */
    var MILL = { float: 4.2, slip: 4.5 };
    function millChute(q, z) {
        var u = Math.max(0, Math.min(1, (z - q.c0[2]) / (q.c1[2] - q.c0[2]))), s = u * u * (3 - 2 * u);
        return [q.c0[0] + (q.c1[0] - q.c0[0]) * s, q.c0[1] + (q.c1[1] - q.c0[1]) * u];
    }
    function boardMill(world, events, w) {
        var b = world.ball;
        world.aboard = w;
        b.vx = b.vy = b.vz = 0; b.bite = 0; world.spin = 0; world.lift = 0;
        events.land = true;
        events.mill = true;
        return true;
    }
    function inRace(q, x) { return x > q.x - 0.6 && x < q.up; }
    function meetMill(world, events) {
        var q = world.hole.mill, b = world.ball, r = G3.ballR(world.hole), c;
        if (b.z > q.c0[2] && b.z < q.c1[2] - 0.5 && b.vy <= 0) {
            c = millChute(q, b.z);
            if (Math.abs(b.x - c[0]) < 0.6 && Math.abs(b.y - r - c[1]) < 0.35) return boardMill(world, events, { leg: 2 });
        }
        if (world.grounded && Math.abs(b.z - q.z) < 1 && Math.abs(b.x - q.x) < q.R && b.y > q.y + 1.5) return boardMill(world, events, { leg: 1, at: world.time - 0.44 * q.every });
        return false;
    }
    function rideMill(world, dt, events) {
        var q = world.hole.mill, w = world.aboard, b = world.ball, r = G3.ballR(world.hole), was = [b.x, b.y, b.z], a, e = 1 - Math.exp(-dt * 7), c, v;
        if (w.leg === 0) {
            // Down the brook, drawn to the middle of it.
            b.x -= MILL.float * dt * Math.min(1, 0.25 + (w.t += dt));
            c = raceZ(q, b.x);
            b.z += (c - b.z) * (1 - Math.exp(-dt * 2.2));
            b.y = q.y + r * 0.3 + 0.05 * Math.sin(w.t * 7);
            if (b.x <= q.x) {
                w.leg = 1;
                a = q.every / q.n;
                w.at = Math.ceil(world.time / a) * a;
            }
        } else if (w.leg === 1) {
            a = Math.PI * 2 * Math.max(0, world.time - w.at) / q.every;
            b.x += (q.x - (q.R - 0.35) * Math.sin(a) - b.x) * e;
            b.y += (q.hub - (q.R - 0.35) * Math.cos(a) + r - b.y) * (world.time < w.at ? 0 : e);
            b.z += (q.z - 0.72 - b.z) * e;        // on the lip of the bucket, where it is seen
            if (a >= Math.PI) w.leg = 2;
        } else {
            v = MILL.slip + (q.out - MILL.slip) * Math.max(0, (b.z - q.c0[2]) / (q.c1[2] - q.c0[2]));
            b.z += v * dt;
            c = millChute(q, b.z);
            b.x += (c[0] - b.x) * e; b.y += (c[1] + r - b.y) * e;
            if (b.z >= q.c1[2]) {
                c = (q.c1[0] - q.c0[0]) / (q.c1[2] - q.c0[2]);
                b.vx = c * q.out * 0.4; b.vy = q.toss; b.vz = q.out;
                world.aboard = null; world.grounded = false; world.inAir = true; world.moving = true;
                events.flung = true;
                return;
            }
        }
        b.vx = (b.x - was[0]) / dt; b.vy = (b.y - was[1]) / dt; b.vz = (b.z - was[2]) / dt;
        world.grounded = true; world.inAir = false; world.moving = true; world.slowFor = 0;
    }
    // The middle of the brook at x.
    function raceZ(q, x) {
        var p = q.race, i;
        for (i = 1; i < p.length - 1 && x > p[i][0]; i++) { /* the stretch x is in */ }
        return p[i - 1][1] + (p[i][1] - p[i - 1][1]) * Math.max(0, Math.min(1, (x - p[i - 1][0]) / (p[i][0] - p[i - 1][0])));
    }

    /* The dragon of the gorge (`hole.ryu`, Crimson Bridge). It lies coiled in
       a pool, and a ball that comes down in there is its pearl: it takes the
       ball up, flies it round the hole and sets it down at `drop`. `pts` is
       one closed line, the coil first: the body lies along it behind the head
       wherever the head is, so asleep and flying are the same sum. The head
       rests at point `rest` and lets go at point `drop`. */
    var RYU = { wake: 0.9, claw: 0.95, per: 14, wide: 4.4 }, ryuFor = null, ryuLine = null;
    function ryuTrack(q) {
        if (ryuFor === q) return ryuLine;
        var n = q.pts.length, i, j, k, u, p = [], s = [0], L = { p: p, s: s };
        for (i = 0; i <= n * RYU.per; i++) {
            j = Math.floor(i / RYU.per) % n; u = i % RYU.per / RYU.per;
            var a = q.pts[(j + n - 1) % n], b = q.pts[j], c = q.pts[(j + 1) % n], d = q.pts[(j + 2) % n], v = [];
            for (k = 0; k < 3; k++) v.push(0.5 * (2 * b[k] + (c[k] - a[k]) * u + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * u * u + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * u * u * u));
            p.push(v);
            if (i) s.push(s[i - 1] + Math.hypot(v[0] - p[i - 1][0], v[1] - p[i - 1][1], v[2] - p[i - 1][2]));
        }
        L.length = s[s.length - 1]; L.rest = s[q.rest * RYU.per]; L.drop = s[q.drop * RYU.per];
        ryuFor = q; ryuLine = L;
        return L;
    }
    // The point `s` along that line, which goes round and round.
    function ryuAt(L, s, out) {
        s = (s % L.length + L.length) % L.length;
        var lo = 0, hi = L.s.length - 1, m, u;
        while (hi - lo > 1) { m = (lo + hi) >> 1; if (L.s[m] <= s) lo = m; else hi = m; }
        u = (s - L.s[lo]) / (L.s[hi] - L.s[lo] || 1);
        for (m = 0; m < 3; m++) out[m] = L.p[lo][m] + (L.p[hi][m] - L.p[lo][m]) * u;
        return out;
    }
    // Where its head is along the line, `t` seconds after it took the ball.
    function ryuHead(q, t) {
        var L = ryuTrack(q), u = Math.max(0, Math.min(1, (t - RYU.wake) / (q.T - RYU.wake)));
        // Away gently, and slowing to a glide for the landing.
        return L.rest + (L.drop - L.rest) * (0.55 * u + 0.45 * u * u * (3 - 2 * u)) ;
    }
    var _ry = [0, 0, 0];
    function meetRyu(world, dt, events) {
        var q = world.hole.ryu, b = world.ball, d = Math.hypot(b.x - q.x, b.z - q.z), y = b.y - G3.ballR(world.hole) - q.y;
        // In the water, or against the coils and the neck that stand out of it.
        if (d > q.r || y > (d < 1.5 ? 3.6 : 0.5)) {
            // The rock round the pool is wet, and what lies on it slides in.
            if (world.grounded && d < RYU.wide && y < 1) {
                d = Math.max(0.1, d); b.vx += (-(b.x - q.x) / d * 2.4 - b.vx) * Math.min(1, dt * 3); b.vz += (-(b.z - q.z) / d * 2.4 - b.vz) * Math.min(1, dt * 3);
                world.slowFor = 0;
            }
            return false;
        }
        world.aboard = { t: 0, x: b.x, y: b.y, z: b.z };
        b.vx = b.vy = b.vz = 0; b.bite = 0; world.spin = 0; world.lift = 0;
        events.land = true;
        events.ryu = true;
        return true;
    }
    function rideRyu(world, dt, events) {
        var q = world.hole.ryu, w = world.aboard, b = world.ball, x = b.x, y = b.y, z = b.z, e, L = ryuTrack(q);
        w.t += dt;
        ryuAt(L, ryuHead(q, w.t), _ry);
        e = Math.min(1, w.t / RYU.wake); e = e * e * (3 - 2 * e);
        b.x = w.x + (_ry[0] - w.x) * e; b.y = w.y + (_ry[1] - RYU.claw - w.y) * e; b.z = w.z + (_ry[2] - w.z) * e;
        b.vx = (b.x - x) / dt; b.vy = (b.y - y) / dt; b.vz = (b.z - z) / dt;
        world.grounded = false; world.inAir = true; world.moving = true; world.slowFor = 0;
        if (w.t >= q.T) {
            world.aboard = null;
            b.vx = 0; b.vy = 0; b.vz = 1.5;
            events.flung = true;
        }
    }

    /* The whirlwind (`hole.whirl`, The Punchbowl). Its foot goes to and fro
       from x0 to x1 about the line `z`, `every` seconds there and back, on
       ground at `y`. What it meets, on the ground or in the air, goes round
       and up in it for WHIRL.T seconds and is thrown at (tx, tz), ground at
       `ty`, `fly` seconds on, further to a side by `lean` of how far to that
       side the whirlwind is by then. A ball lying in its way waits for it. */
    var WHIRL = { T: 3.6, r: 2.6, high: 12, turns: 27, out: 11, band: 3.6 };
    function whirlAt(q, t) {
        var a = 2 * Math.PI * t / q.every;
        return [(q.x0 + q.x1) / 2 + (q.x1 - q.x0) / 2 * Math.sin(a), q.z + 0.7 * Math.sin(2 * a + 1)];
    }
    // How far out the wall of it is, `h` over the ground.
    function whirlWide(h) { return 0.55 + 0.05 * h + 0.011 * h * h; }
    function meetWhirl(world, dt, events) {
        var q = world.hole.whirl, b = world.ball, c = whirlAt(q, world.time), h = b.y - q.y, d = Math.hypot(b.x - c[0], b.z - c[1]);
        // Going up it is on its way out of it.
        if (b.vy < 3 && h < WHIRL.high && d < (h < 1.5 ? WHIRL.r : whirlWide(h) + 0.5)) {
            world.aboard = { t: 0, x: b.x, y: b.y, z: b.z };
            b.vx = b.vy = b.vz = 0; b.bite = 0; world.spin = world.lift = world.air = 0;
            events.land = true;
            events.whirl = true;
            return true;
        }
        // Drawn in to the line it comes along, so that it cannot pass one by.
        if (world.grounded && inWhirlsWay(q, b) && Math.hypot(b.vx, b.vz) < 1.2 && Math.abs(b.z - q.z) > 0.6) b.z += (b.z > q.z ? -0.9 : 0.9) * dt;
        return false;
    }
    function inWhirlsWay(q, b) { return b.x > q.x0 - 1.4 && b.x < q.x1 + 1.4 && Math.abs(b.z - q.z) < WHIRL.band && b.y < q.y + 1.5; }
    function rideWhirl(world, dt, events) {
        var q = world.hole.whirl, w = world.aboard, b = world.ball, x = b.x, y = b.y, z = b.z, c = whirlAt(q, world.time), tx = q.tx + q.lean * (c[0] - (q.x0 + q.x1) / 2), u, h, a, r, e;
        w.t += dt;
        u = Math.min(1, w.t / WHIRL.T); h = 0.4 + (WHIRL.out - 0.4) * Math.pow(u, 1.5);
        // The turns run out just as it is going the way it is thrown.
        a = Math.atan2(q.tz - c[1], tx - c[0]) - Math.PI / 2 - WHIRL.turns * (1 - Math.pow(u, 1.15)); r = whirlWide(h) + 0.35;
        e = Math.min(1, w.t / 0.6); e = e * e * (3 - 2 * e);
        b.x = w.x + (c[0] + Math.cos(a) * r - w.x) * e; b.y = w.y + (q.y + h - w.y) * e; b.z = w.z + (c[1] + Math.sin(a) * r - w.z) * e;
        b.vx = (b.x - x) / dt; b.vy = (b.y - y) / dt; b.vz = (b.z - z) / dt;
        world.grounded = false; world.inAir = true; world.moving = true; world.slowFor = 0;
        if (u >= 1) {
            world.aboard = null;
            b.vx = (tx - b.x) / q.fly; b.vz = (q.tz - b.z) / q.fly;
            b.vy = (q.ty - b.y) / q.fly + gravityOf(world.hole) * q.fly / 2;
            events.flung = true;
        }
    }

    /* The frog (`hole.frog`, Twin Lakes). It sits on a lily pad at (x, z), on
       water at `y`. What comes down within its reach is taken on the tongue
       and swallowed; it leaps to the pad at (x1, z1), water at `y1`, and spits
       the ball at (tx, tz), ground at `ty`, `fly` seconds off. */
    var FROG = { reach: 5.2, high: 3.2, snap: 0.18, gulp: 0.42, off: 1.15, leap: 1.45, up: 8, sit: 0.85, mouth: 2.9, out: 2.6 };
    // The middle of the frog's pad-side `t` seconds after the catch: x, y, z, and how far through the leap.
    function frogAt(q, t) {
        var u = Math.max(0, Math.min(1, (t - FROG.off) / FROG.leap));
        return [q.x + (q.x1 - q.x) * u, q.y + (q.y1 - q.y) * u + FROG.up * 4 * u * (1 - u), q.z + (q.z1 - q.z) * u, u];
    }
    function meetFrog(world, dt, events) {
        var q = world.hole.frog, b = world.ball;
        if (b.vy > 0.5 || b.y > q.y + FROG.high || b.y < q.y - 0.6 || Math.hypot(b.x - q.x, b.z - q.z) > FROG.reach) return false;
        world.aboard = { t: 0, x: b.x, y: b.y, z: b.z };
        b.vx = b.vy = b.vz = 0; b.bite = 0; world.spin = world.lift = world.air = 0;
        events.land = true;
        events.frog = true;
        return true;
    }
    function rideFrog(world, dt, events) {
        var q = world.hole.frog, w = world.aboard, b = world.ball, was = w.t, p, u, L;
        w.t += dt;
        p = frogAt(q, w.t);
        // Held on the tongue, in along it, and then inside.
        u = Math.max(0, Math.min(1, (w.t - FROG.snap) / (FROG.gulp - FROG.snap)));
        b.x = w.x + (p[0] - w.x) * u; b.y = w.y + (p[1] + FROG.mouth - 0.4 - w.y) * u; b.z = w.z + (p[2] - w.z) * u;
        b.vx = b.vy = b.vz = 0;
        world.grounded = false; world.inAir = true; world.moving = true; world.slowFor = 0;
        if (was < FROG.off && w.t >= FROG.off) events.frogLeap = true;
        if (was < FROG.off + FROG.leap && w.t >= FROG.off + FROG.leap) events.frogDown = true;
        if (w.t >= FROG.off + FROG.leap + FROG.sit) {
            world.aboard = null;
            L = Math.hypot(q.tx - q.x1, q.tz - q.z1);
            b.x += (q.tx - q.x1) / L * FROG.out; b.z += (q.tz - q.z1) / L * FROG.out;
            b.vx = (q.tx - b.x) / q.fly; b.vz = (q.tz - b.z) / q.fly;
            b.vy = (q.ty - b.y) / q.fly + gravityOf(world.hole) * q.fly / 2;
            events.flung = true;
            events.frogSpit = true;
        }
    }

    /* The wild geese (`hole.goose`, Back Down). A white one stands at (x, z)
       with grey ones about it, on ground at `y`. What comes down among them it
       picks up in its bill, carries along `pts` (the line is the dragon's,
       `ryuTrack`) and lets go of at point `drop`, `T` seconds later. */
    var GOOSE = { reach: 4.2, high: 3.4, peck: 0.55, off: 1.1, beak: 3.55, bill: 1.82 };
    // How far along its line it is `t` seconds after it took the ball.
    function gooseRun(q, t) {
        var L = ryuTrack(q), u = Math.max(0, Math.min(1, (t - GOOSE.off) / (q.T - GOOSE.off)));
        // A run to get off the ground, then an even pace.
        return L.rest + (L.drop - L.rest) * (u < 0.2 ? u * u / 0.36 : (u - 0.1) / 0.9);
    }
    var _gs = [0, 0, 0], _gt = [0, 0, 0];
    // Where it is `s` along it, and the way it is going: x, y, z, ux, uz, climb.
    function gooseAt(q, s) {
        var L = ryuTrack(q), d;
        ryuAt(L, s, _gs); ryuAt(L, s + 1.2, _gt);
        d = Math.hypot(_gt[0] - _gs[0], _gt[2] - _gs[2]) || 1;
        return [_gs[0], q.y + _gs[1], _gs[2], (_gt[0] - _gs[0]) / d, (_gt[2] - _gs[2]) / d, (_gt[1] - _gs[1]) / d];
    }
    function meetGoose(world, dt, events) {
        var q = world.hole.goose, b = world.ball;
        if (b.vy > 0.5 || b.y > q.y + GOOSE.high || Math.hypot(b.x - q.x, b.z - q.z) > GOOSE.reach) return false;
        world.aboard = { t: 0, x: b.x, y: b.y, z: b.z };
        b.vx = b.vy = b.vz = 0; b.bite = 0; world.spin = world.lift = world.air = 0;
        events.land = true;
        events.goose = true;
        return true;
    }
    function rideGoose(world, dt, events) {
        var q = world.hole.goose, w = world.aboard, b = world.ball, was = w.t, x = b.x, y = b.y, z = b.z, p, u;
        w.t += dt;
        p = gooseAt(q, gooseRun(q, w.t));
        // It lies where it fell until the bill has it.
        u = Math.max(0, Math.min(1, (w.t - GOOSE.peck) / (GOOSE.off - GOOSE.peck))); u = u * u * (3 - 2 * u);
        b.x = w.x + (p[0] + p[3] * GOOSE.beak - w.x) * u; b.y = w.y + (p[1] + GOOSE.bill - w.y) * u; b.z = w.z + (p[2] + p[4] * GOOSE.beak - w.z) * u;
        b.vx = (b.x - x) / dt; b.vy = (b.y - y) / dt; b.vz = (b.z - z) / dt;
        world.grounded = false; world.inAir = true; world.moving = true; world.slowFor = 0;
        if (was < GOOSE.off && w.t >= GOOSE.off) events.gooseUp = true;
        if (w.t >= q.T) {
            world.aboard = null;
            b.vx = p[3] * 4; b.vz = p[4] * 4; b.vy = 0;
            events.flung = true;
        }
    }

    /* The Dala horse (`hole.dala`, Neighbours). It stands at (x, z), broadside.
       What comes down by it hops on to the saddle and rides along `pts` (a
       closed line, `ryuTrack`, each point's height over the ground) to point
       `drop`, `T` seconds later. There it rears, `rear` seconds long, and the
       ball goes off its back at (tx, tz), `fly` seconds away. */
    var DALA = { reach: 4.6, high: 5, off: 0.95, stride: 4.2, hop: 0.55, rear: 0.6, seat: 3.0, at: -0.4 };
    function dalaRun(q, t) {
        var L = ryuTrack(q), u = Math.max(0, Math.min(1, (t - DALA.off) / (q.T - DALA.off)));
        return L.rest + (L.drop - L.rest) * (0.6 * u + 0.4 * u * u * (3 - 2 * u));
    }
    function dalaRear(q, t) {
        var u = Math.max(0, Math.min(1, (t - q.T) / DALA.rear));
        return 0.85 * u * u * (3 - 2 * u);
    }
    var _da = [0, 0, 0], _db = [0, 0, 0];
    // Where its feet are, `s` along: x, y, z, the way it goes (ux, uz), the climb, how fully it gallops (0 to 1) and how far it is over the ground.
    function dalaAt(hole, s) {
        var L = ryuTrack(hole.dala), g, d, run, home = L.rest + L.length;
        ryuAt(L, s, _da); ryuAt(L, s + 1, _db);
        d = Math.hypot(_db[0] - _da[0], _db[2] - _da[2]) || 1;
        run = Math.max(0, Math.min(1, (s - L.rest) / 3, (home - s) / 3, Math.abs(s - L.drop) / 3));
        g = dalaGround(hole, _da[0], _da[2]) + Math.max(0, _da[1]);
        var over = Math.max(0, _da[1]), hop = DALA.hop * run * Math.abs(Math.sin((s - L.rest) / DALA.stride * Math.PI)) * Math.max(0, 1 - over);
        return [_da[0], g + hop, _da[2], (_db[0] - _da[0]) / d, (_db[2] - _da[2]) / d, (dalaGround(hole, _db[0], _db[2]) + Math.max(0, _db[1]) - g) / d, run, over];
    }
    // The ground under it: over the pond, the water it leaps.
    function dalaGround(hole, x, z) {
        var g = surfaceTop(hole, x, z), w = waterAt(hole, x, z);
        return Math.max(g ? g.y : 0, w ? w.y : -99);
    }
    function meetDala(world, dt, events) {
        var q = world.hole.dala, b = world.ball;
        if (b.vy > 0.5 || Math.hypot(b.x - q.x, b.z - q.z) > DALA.reach || b.y > dalaGround(world.hole, q.x, q.z) + DALA.high) return false;
        world.aboard = { t: 0, x: b.x, y: b.y, z: b.z };
        b.vx = b.vy = b.vz = 0; b.bite = 0; world.spin = world.lift = world.air = 0;
        events.land = true;
        events.dala = true;
        return true;
    }
    function rideDala(world, dt, events) {
        var q = world.hole.dala, w = world.aboard, b = world.ball, was = w.t, x = b.x, y = b.y, z = b.z, p, u, r, ax, ay;
        w.t += dt;
        p = dalaAt(world.hole, dalaRun(q, w.t)); r = dalaRear(q, w.t);
        // The saddle, turned about the hind feet when it rears.
        ax = DALA.at + 1.5; ay = DALA.seat;
        var sx = -1.5 + ax * Math.cos(r) - ay * Math.sin(r), sy = ax * Math.sin(r) + ay * Math.cos(r);
        u = Math.max(0, Math.min(1, (w.t - 0.12) / (DALA.off - 0.3)));
        b.x = w.x + (p[0] + p[3] * sx - w.x) * u; b.y = w.y + (p[1] + sy - w.y) * u + 9 * u * (1 - u); b.z = w.z + (p[2] + p[4] * sx - w.z) * u;
        b.vx = (b.x - x) / dt; b.vy = (b.y - y) / dt; b.vz = (b.z - z) / dt;
        world.grounded = false; world.inAir = true; world.moving = true; world.slowFor = 0;
        if (was < DALA.off && w.t >= DALA.off) events.dalaGo = true;
        if (was < q.T && w.t >= q.T) events.dala = true;
        if (w.t >= q.T + DALA.rear) {
            world.aboard = null;
            // Not every ball to the same blade of grass.
            b.vx = (q.tx + (w.x - q.x) * 0.3 - b.x) / q.fly; b.vz = (q.tz + (w.z - q.z) * 0.3 - b.z) / q.fly;
            b.vy = (dalaGround(world.hole, q.tx, q.tz) - b.y) / q.fly + gravityOf(world.hole) * q.fly / 2;
            events.flung = true;
        }
    }

    /* The mole (`hole.delver`, The Bowl). It stands up out of its hill at
       (x, z). What comes down within its reach it takes in its paws and goes
       under with, along `pts` (a closed line, `ryuTrack`) to point `drop`;
       there it comes up `T` seconds after the catch and throws the ball at
       (tx, tz), `fly` seconds off. */
    var DELVER = { reach: 4.4, high: 5.2, grab: 0.45, off: 1.25, deep: 1.1, tall: 2.9, arm: 1.9, up: 0.5, toss: 0.85 };
    // How far along its line it is `t` seconds after the catch, and how far up out of the ground (1 to 0).
    function delverRun(q, t) {
        var L = ryuTrack(q), u = Math.max(0, Math.min(1, (t - DELVER.off) / (q.T - DELVER.off)));
        return L.rest + (L.drop - L.rest) * (0.35 * u + 0.65 * u * u * (3 - 2 * u));
    }
    function delverUp(q, t) {
        var u = t < q.T ? 1 - (t - DELVER.grab - 0.15) / (DELVER.off - DELVER.grab - 0.15) : (t - q.T) / DELVER.up;
        u = Math.max(0, Math.min(1, u));
        return u * u * (3 - 2 * u);
    }
    var _ml = [0, 0, 0];
    // The point `s` along it, on the ground.
    function delverAt(hole, s) {
        ryuAt(ryuTrack(hole.delver), s, _ml);
        var g = surfaceTop(hole, _ml[0], _ml[2]);
        return [_ml[0], g ? g.y : hole.delver.y || 0, _ml[2]];
    }
    function meetDelver(world, dt, events) {
        var q = world.hole.delver, b = world.ball, g;
        if (b.vy > 0.5 || Math.hypot(b.x - q.x, b.z - q.z) > DELVER.reach) return false;
        g = surfaceTop(world.hole, q.x, q.z);
        if (b.y > g.y + DELVER.high) return false;
        world.aboard = { t: 0, x: b.x, y: b.y, z: b.z };
        b.vx = b.vy = b.vz = 0; b.bite = 0; world.spin = world.lift = world.air = 0;
        events.land = true;
        events.delve = true;
        return true;
    }
    function rideDelver(world, dt, events) {
        var q = world.hole.delver, w = world.aboard, b = world.ball, was = w.t, p, u, k, L;
        w.t += dt;
        p = delverAt(world.hole, delverRun(q, w.t));
        k = delverUp(q, w.t);
        u = Math.max(0, Math.min(1, (w.t - 0.12) / (DELVER.grab - 0.12))); u = u * u * (3 - 2 * u);
        // In its paws, out in front of it: to the tee at home, to the throw at the far end.
        var fx = 0, fz = -1, side = (w.x - q.x) * 0.5;
        if (w.t >= q.T) { fx = q.tx - p[0]; fz = q.tz - p[2]; L = Math.hypot(fx, fz); fx /= L; fz /= L; }
        b.x = w.x + (p[0] + fx * DELVER.arm * k - w.x) * u; b.z = w.z + (p[2] + fz * DELVER.arm * k - w.z) * u;
        b.y = w.y + (p[1] - DELVER.deep + (DELVER.deep + DELVER.tall) * k - w.y) * u;
        b.vx = b.vy = b.vz = 0;
        world.grounded = false; world.inAir = true; world.moving = true; world.slowFor = 0;
        if (was < DELVER.grab + 0.2 && w.t >= DELVER.grab + 0.2) events.delveDig = true;
        if (was < q.T && w.t >= q.T) events.delveUp = true;
        if (w.t >= q.T + DELVER.toss) {
            world.aboard = null;
            k = surfaceTop(world.hole, q.tx, q.tz).y;
            b.vx = (q.tx + side - b.x) / q.fly; b.vz = (q.tz - b.z) / q.fly;
            b.vy = (k - b.y) / q.fly + gravityOf(world.hole) * q.fly / 2;
            events.flung = true;
        }
    }

    /* The mountain train (`hole.tozan`, Switchback Ridge). Each of `legs` is
       [x, z, x1, z1] from its left end to its right, both ends lying along x,
       so the train's nose always points to +x: up the first leg forwards, the
       second backwards, the third forwards. `d` is how far from the left end
       the wagon stands. What comes down by the train hops into the wagon; at
       the top it is tipped out at (tx, tz), `fly` seconds off. */
    var TOZAN = { reach: 5, high: 4, mid: 2.2, load: 0.9, leg: 2.35, wait: 0.4, tip: 0.5, bed: 1.85, car: 4.7 };
    var tozanFor = null, tozanLegs = null;
    function tozanTrack(q) {
        if (tozanFor === q) return tozanLegs;
        tozanLegs = q.legs.map(function (l) {
            var n = 60, p = [], s = [0], i, u, m = (l[2] - l[0]) * 1.5;
            for (i = 0; i <= n; i++) {
                u = i / n;
                var h = u * u * (3 - 2 * u), a = u * (1 - u) * (1 - u), b = u * u * (u - 1);
                p.push([l[0] + (l[2] - l[0]) * h + m * (a + b), l[1] + (l[3] - l[1]) * h]);
                if (i) s.push(s[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
            }
            return { p: p, s: s, length: s[n] };
        });
        tozanFor = q;
        return tozanLegs;
    }
    // A point of the line: x, z and the way +x along it; past the right end it runs straight on.
    function tozanPoint(q, leg, d) {
        var L = tozanTrack(q)[leg], n = L.s.length - 1, i = 1, u, a, b, k;
        if (d >= L.length) return [L.p[n][0] + d - L.length, L.p[n][1], 1, 0];
        if (d <= 0) return [L.p[0][0] + d, L.p[0][1], 1, 0];
        while (L.s[i] < d) i++;
        a = L.p[i - 1]; b = L.p[i]; u = (d - L.s[i - 1]) / (L.s[i] - L.s[i - 1]); k = Math.hypot(b[0] - a[0], b[1] - a[1]);
        return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, (b[0] - a[0]) / k, (b[1] - a[1]) / k];
    }
    function tozanEnd(q) { return TOZAN.load + q.legs.length * (TOZAN.leg + TOZAN.wait) - TOZAN.wait; }
    // Where the wagon is `t` seconds after the ball got in: the leg, and how far from its left end.
    function tozanRun(q, t) {
        var k = Math.max(0, Math.min(q.legs.length - 1, Math.floor((t - TOZAN.load) / (TOZAN.leg + TOZAN.wait))));
        var u = Math.max(0, Math.min(1, (t - TOZAN.load - k * (TOZAN.leg + TOZAN.wait)) / TOZAN.leg)), L = tozanTrack(q)[k].length;
        u = 0.5 * u + 0.5 * u * u * (3 - 2 * u);
        return [k, L * (k % 2 ? 1 - u : u)];
    }
    function tozanGround(hole, x, z) { var s = surfaceTop(hole, x, z); return s ? s.y : 0; }
    function meetTozan(world, dt, events) {
        var q = world.hole.tozan, b = world.ball;
        if (b.vy > 0.5 || Math.hypot(b.x - q.legs[0][0] - TOZAN.mid, b.z - q.legs[0][1]) > TOZAN.reach) return false;
        if (b.y > tozanGround(world.hole, q.legs[0][0], q.legs[0][1]) + TOZAN.high) return false;
        world.aboard = { t: 0, x: b.x, y: b.y, z: b.z };
        b.vx = b.vy = b.vz = 0; b.bite = 0; world.spin = world.lift = world.air = 0;
        events.land = true;
        events.tozan = true;
        return true;
    }
    function rideTozan(world, dt, events) {
        var q = world.hole.tozan, w = world.aboard, b = world.ball, was = w.t, x = b.x, y = b.y, z = b.z, r, p, u, k, end = tozanEnd(q), g;
        w.t += dt;
        r = tozanRun(q, w.t);
        p = tozanPoint(q, r[0], r[1]);
        // A hop into the wagon.
        u = Math.max(0, Math.min(1, (w.t - 0.1) / (TOZAN.load - 0.35)));
        b.x = w.x + (p[0] - w.x) * u; b.z = w.z + (p[1] - w.z) * u;
        b.y = w.y + (tozanGround(world.hole, p[0], p[1]) + TOZAN.bed - w.y) * u + 12 * u * (1 - u);
        b.vx = (b.x - x) / dt; b.vy = (b.y - y) / dt; b.vz = (b.z - z) / dt;
        world.grounded = false; world.inAir = true; world.moving = true; world.slowFor = 0;
        for (k = 0; k < q.legs.length; k++) { g = TOZAN.load + k * (TOZAN.leg + TOZAN.wait) - 0.15; if (was < g && w.t >= g) events.tozanGo = true; }
        if (w.t >= end + TOZAN.tip) {
            world.aboard = null;
            g = tozanGround(world.hole, q.tx, q.tz); u = (w.x - q.legs[0][0] - TOZAN.mid) * 0.5;
            b.vx = (q.tx + u - b.x) / q.fly; b.vz = (q.tz - b.z) / q.fly;
            b.vy = (g - b.y) / q.fly + gravityOf(world.hole) * q.fly / 2;
            events.flung = true;
        }
    }

    /* The giant (`hole.giant`, Long Ling). He stands `side` to the left of a
       trodden dish at (x, z), on ground at `y`. What rolls into the dish goes
       to the middle of it, what flies into him drops at his feet, and
       GIANT.hit seconds later he hits it at (tx, tz), ground at `ty`, `fly`
       seconds off. render-giant.js swings by the same clock. */
    var GIANT = { hit: 3.1, load: 0.6, side: 4.1, foot: 1.25, wide: 5.2, r: 0.7, body: 2.3, high: 9.4 };
    function meetGiant(world, dt, events) {
        var q = world.hole.giant, b = world.ball, L = Math.hypot(q.tx - q.x, q.tz - q.z), ux = (q.tx - q.x) / L, uz = (q.tz - q.z) / L;
        var dx = b.x - q.x, dz = b.z - q.z, d = Math.hypot(dx, dz), y = b.y - G3.ballR(world.hole) - q.y, n, k, fx, fz, e;
        if (b.vy > 3) return false;     // he has just hit it
        if (d < GIANT.r && y < 0.9) {
            world.aboard = { t: 0, x: b.x, y: b.y, z: b.z };
            b.vx = b.vy = b.vz = 0; b.bite = 0; world.spin = world.lift = world.air = 0;
            events.land = true;
            events.giant = true;
            return true;
        }
        // Left of the throw is (uz, -ux).
        fx = q.x + uz * GIANT.side; fz = q.z - ux * GIANT.side;
        if (world.grounded && y < 1.5) {
            for (k = -1; k < 2; k += 2) {       // round his feet, not through them
                n = Math.hypot(b.x - fx - ux * GIANT.foot * k, b.z - fz - uz * GIANT.foot * k);
                if (n < 1 && n > 0.001) { e = 1 / n; b.x += (b.x - fx - ux * GIANT.foot * k) * (e - 1); b.z += (b.z - fz - uz * GIANT.foot * k) * (e - 1); }
            }
            if (d < GIANT.wide) {
                n = Math.min(1, dt * 3);
                b.vx += (-dx / d * 3 - b.vx) * n; b.vz += (-dz / d * 3 - b.vz) * n;
                world.slowFor = 0;
            }
            return false;
        }
        n = Math.hypot(b.x - fx, b.z - fz);
        if (n < GIANT.body && y > 0.6 && y < GIANT.high) {
            // Off his chest, and down in front of him.
            b.vx = -uz * 2.6; b.vz = ux * 2.6; b.vy = Math.min(b.vy, 0); world.spin = world.lift = world.air = 0;
            if (!world.struck) events.land = true;
            world.struck = true;
        } else world.struck = false;
        return false;
    }
    function rideGiant(world, dt, events) {
        var q = world.hole.giant, w = world.aboard, b = world.ball, r = G3.ballR(world.hole), was = w.t, e;
        w.t += dt;
        e = Math.min(1, w.t / GIANT.load); e = e * e * (3 - 2 * e);
        b.x = w.x + (q.x - w.x) * e; b.z = w.z + (q.z - w.z) * e; b.y = w.y + (q.y + r - w.y) * e;
        b.vx = b.vy = b.vz = 0;
        world.grounded = false; world.inAir = true; world.moving = true; world.slowFor = 0;
        if (was < GIANT.hit - 0.45 && w.t >= GIANT.hit - 0.45) events.giantSwing = true;
        if (w.t >= GIANT.hit) {
            world.aboard = null;
            b.vx = (q.tx - b.x) / q.fly; b.vz = (q.tz - b.z) / q.fly;
            b.vy = (q.ty - b.y) / q.fly + gravityOf(world.hole) * q.fly / 2;
            events.flung = true;
        }
    }

    /* The trebuchet (`hole.treb`, The Ravine). A ball that comes down in the
       yard round (x, z) runs to its pouch, one that hits the frame drops into
       it, and it is hurled at (tx, tz), where the ground is `ty`: `fly`
       seconds in the air from where the sling lets go. The arm turns about
       (`ps` along the throw, `py` up), `arm` long, with the sling `rope` long
       on the end of it; both the ball and render-treb.js go by trebAt. */
    var TREB = { py: 4.4, ps: 0.33, arm: 5, rope: 2.6, low: -0.944, high: 1.75, free: -4.4, load: 0.7, wait: 1.35, swing: 1.1, wide: 4.2, r: 1.3 };
    // At `u` of the swing, 0 loaded and 1 let go: the arm's angle, the sling's, and the pouch as [along, up].
    function trebAt(u) {
        var a = TREB.low + (TREB.high - TREB.low) * u, g = TREB.free * Math.pow(u, 1.25);
        return [a, g, TREB.ps - TREB.arm * Math.cos(a) + TREB.rope * Math.cos(g), Math.max(0.3, TREB.py + TREB.arm * Math.sin(a) + TREB.rope * Math.sin(g))];
    }
    function trebSwing(t) { var u = Math.max(0, Math.min(1, (t - TREB.wait) / TREB.swing)); return Math.pow(u, 1.6); }
    function meetTreb(world, dt, events) {
        var q = world.hole.treb, b = world.ball, dx = b.x - q.x, dz = b.z - q.z, d = Math.hypot(dx, dz), y = b.y - G3.ballR(world.hole) - q.y, n;
        if (d < TREB.r && y < (d < 1 ? 5.4 : 0.9)) {
            world.aboard = { t: 0, x: b.x, y: b.y, z: b.z };
            b.vx = b.vy = b.vz = 0; b.bite = 0; world.spin = world.lift = world.air = 0;
            events.land = true;
            events.treb = true;
            return true;
        }
        if (world.grounded && d < TREB.wide && y < 1.5) {
            // The yard is trodden into a dish, and what is in it goes to the pouch.
            n = Math.min(1, dt * 3);
            b.vx += (-dx / d * 3 - b.vx) * n; b.vz += (-dz / d * 3 - b.vz) * n;
            world.slowFor = 0;
        }
        return false;
    }
    function rideTreb(world, dt, events) {
        var q = world.hole.treb, w = world.aboard, b = world.ball, r = G3.ballR(world.hole), x = b.x, y = b.y, z = b.z, p, e, L = Math.hypot(q.tx - q.x, q.tz - q.z), was = w.t;
        w.t += dt;
        p = trebAt(trebSwing(w.t)); e = Math.min(1, w.t / TREB.load); e = e * e * (3 - 2 * e);
        b.x = w.x + (q.x + (q.tx - q.x) / L * p[2] - w.x) * e;
        b.z = w.z + (q.z + (q.tz - q.z) / L * p[2] - w.z) * e;
        b.y = w.y + (q.y + p[3] - 0.1 + r - w.y) * e;
        if (was < TREB.wait && w.t >= TREB.wait) events.heave = true;
        b.vx = (b.x - x) / dt; b.vy = (b.y - y) / dt; b.vz = (b.z - z) / dt;
        world.grounded = false; world.inAir = true; world.moving = true; world.slowFor = 0;
        if (w.t >= TREB.wait + TREB.swing) {
            world.aboard = null;
            b.vx = (q.tx - b.x) / q.fly; b.vz = (q.tz - b.z) / q.fly;
            b.vy = (q.ty - b.y) / q.fly + gravityOf(world.hole) * q.fly / 2;
            events.flung = true;
        }
    }

    /* The hot-air balloon (`hole.balloon`, Long Meadow). It stands at (x, z)
       on ground at `y`, its envelope a ball of radius `R` with its middle `up`
       over that. A ball that flies into the envelope drops down the side of
       it, one that rolls to the basket is aboard, and it is flown to `to`,
       `T` seconds, and tipped out there. */
    var BALLOON = { half: 0.75, burn: 1.1, tip: 1.3, wide: 4.8 };
    // Where the floor of the basket is, `t` seconds after the ball came aboard.
    function balloonAt(q, t) {
        function s(u) { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); }
        var u = s((t - BALLOON.burn) / (q.T - BALLOON.burn)), v = Math.max(0, Math.min(1, t / q.T));
        return [q.x + (q.to[0] - q.x) * u - 2.2 * Math.sin(Math.PI * u) * Math.sin(Math.PI * u), q.y + (q.y1 + BALLOON.tip - q.y) * s((v - 0.4) / 0.6) + q.high * s((v - 0.06) / 0.4) * (1 - s((v - 0.52) / 0.48)), q.z + (q.to[1] - q.z) * u];
    }
    function meetBalloon(world, dt, events) {
        var q = world.hole.balloon, b = world.ball, r = G3.ballR(world.hole), dx = b.x - q.x, dz = b.z - q.z, dy, d, n;
        if (Math.abs(dx) < BALLOON.half && Math.abs(dz) < BALLOON.half && b.y - r < q.y + 1) {
            world.aboard = { t: 0, x: b.x, y: b.y, z: b.z };
            b.vx = b.vy = b.vz = 0; b.bite = 0; world.spin = 0; world.lift = 0;
            events.land = true;
            events.balloon = true;
            return true;
        }
        d = Math.hypot(dx, dz);
        if (world.grounded && b.y < q.y + 2 && d < BALLOON.wide) {
            // The hollow is worn smooth: what is in it goes to the basket.
            n = Math.min(1, dt * 3);
            b.vx += (-dx / d * 3.4 - b.vx) * n; b.vz += (-dz / d * 3.4 - b.vz) * n;
            world.slowFor = 0;
            return false;
        }
        if (b.y < q.y + 2) return false;
        dy = b.y - q.y - q.up; d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        // Under its widest the envelope narrows to the basket, and a ball that
        // has slid off it slowly follows it in.
        n = Math.hypot(dx, dz);
        if (dy < 0 && d > q.R + r && n > 1 && n < q.R + 2 && Math.hypot(b.vx, b.vz) < 6 && b.vy < 0 && world.inAir) {
            d = Math.min(1, dt * 12);
            b.vx += (-dx / n * 2 - b.vx) * d; b.vz += (-dz / n * 2 - b.vz) * d;
            return false;
        }
        if (d > q.R + r) return false;
        n = (b.vx * dx + b.vy * dy + b.vz * dz) / d;
        if (n < -2) {
            // Cloth full of air: it gives, and the ball has nothing left but its weight.
            b.vx = (b.vx - n * dx / d) * 0.12; b.vz = (b.vz - n * dz / d) * 0.12; b.vy = Math.min(0, b.vy) * 0.25;
            b.bite = 0; world.spin = 0; world.lift = 0;
            events.cloth = true;
        } else if (n < 0) { b.vx -= n * dx / d; b.vy -= n * dy / d; b.vz -= n * dz / d; }
        // Nothing lies on the top of it.
        n = Math.hypot(dx, dz) || 1;
        b.vx += dx / n * 3 * dt; b.vz += (dz || 0.01) / n * 3 * dt;
        // …and nothing slides off it fast enough to miss the hollow.
        n = Math.max(1, Math.hypot(b.vx, b.vz) / 0.8);
        b.vx /= n; b.vz /= n;
        world.grounded = false; world.inAir = true; world.moving = true; world.slowFor = 0;
        b.x = q.x + dx / d * (q.R + r); b.y = q.y + q.up + dy / d * (q.R + r); b.z = q.z + dz / d * (q.R + r);
        return false;
    }
    function rideBalloon(world, dt, events) {
        var q = world.hole.balloon, w = world.aboard, b = world.ball, r = G3.ballR(world.hole), was = [b.x, b.y, b.z], p, e;
        w.t += dt;
        p = balloonAt(q, w.t); e = Math.min(1, w.t / 0.5);
        b.x = w.x + (p[0] - w.x) * e; b.y = w.y + (p[1] + 0.68 + r - w.y) * e; b.z = w.z + (p[2] - w.z) * e;
        b.vx = (b.x - was[0]) / dt; b.vy = (b.y - was[1]) / dt; b.vz = (b.z - was[2]) / dt;
        world.grounded = true; world.inAir = false; world.moving = true; world.slowFor = 0;
        if (w.t >= q.T) {
            world.aboard = null; world.grounded = false; world.inAir = true;
            b.vx = 0; b.vy = 1.5; b.vz = 2.6;
            events.flung = true;
        }
    }

    /* The big wave (`hole.breaker`, Round the Point): a crest across the bay
       from x0 to x1 that comes in along +z at `v`, from z0 to z1, a new one
       every `every` seconds. A ball that goes into the bay floats until the
       next one gets to it, rides on its face, and is thrown out on the beach
       where the wave breaks: at `out`, [x from, x to, z], by where it was
       along the crest. A ball that flies into the wave is on it at once. */
    var ROLL = { grow: 8, ahead: 0.5, up: 0.25, fly: 1.05, toss: 9.3, back: 6, front: 1.9, end: 3.5 };
    function rollAt(q, t) { return q.z0 + q.v * (t - Math.floor(t / q.every) * q.every); }
    // How high the crest is at x when it is at z = c.
    function rollTall(q, x, c) {
        function s(u) { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); }
        return q.h * s((c - q.z0) / ROLL.grow) * (1 - s((c - q.z1) / ROLL.end)) * s((x - q.x0 + 0.6) / 4.4) * s((q.x1 - x) / 7) * (0.93 + 0.07 * Math.sin(x * 0.9 + 2));
    }
    // …and how far ahead of c, or behind it: a crest does not come in ruled, and both ends drag.
    function rollBend(q, x, t) {
        function s(u) { u = Math.max(0, Math.min(1, u)); return u * u * (3 - 2 * u); }
        var a = s((q.x0 + 4 - x) / 4), b = s((x - q.x1 + 6) / 6);
        return 0.5 * Math.sin(x * 0.42 + 1) + 0.18 * Math.sin(x * 1.1 - t * 0.7) - 1.6 * a * a - 2.4 * b * b;
    }
    function boardWave(world, events, leg) {
        var b = world.ball;
        world.aboard = { leg: leg, t: 0, x: b.x, s: 0 };
        b.vx = b.vy = b.vz = 0; b.bite = 0; world.spin = 0; world.lift = 0;
        events.land = true;
        events[leg ? 'breaker' : 'plop'] = true;
        return true;
    }
    function inBay(q, b) { return b.x > q.x0 - 1.2 && b.x < q.x1 - 0.8 && b.z > q.z0 + 5 && b.z < q.z1 + 1; }
    function meetWave(world, events) {
        var q = world.hole.breaker, b = world.ball, c, u, h;
        if (world.grounded || !inBay(q, b)) return false;
        c = rollAt(q, world.time); u = b.z - c;
        if (u > ROLL.front || u < -ROLL.back || c > q.z1) return false;
        h = rollTall(q, b.x, c) * (u > 0 ? 1 - u / ROLL.front : Math.pow(1 + u / ROLL.back, 2));
        if (h < 0.5 || b.y - G3.ballR(world.hole) > q.y + h) return false;
        return boardWave(world, events, u > -1.2 ? 1 : 0);
    }
    function rideBreaker(world, dt, events) {
        var q = world.hole.breaker, w = world.aboard, b = world.ball, r = G3.ballR(world.hole), was = [b.x, b.y, b.z], c = rollAt(q, world.time), e = 1 - Math.exp(-dt * 6), u, x;
        w.t += dt;
        if (w.leg === 0) {
            u = b.z - c;
            // It feels the swell go under it.
            b.y = q.y + r * 0.3 + 0.05 * Math.sin(w.t * 5) + (u < 0 ? rollTall(q, b.x, c) * Math.pow(Math.max(0, 1 + u / ROLL.back), 2) * 0.9 : 0);
            if (u > 0 && u < 1.6) { w.leg = 1; w.t = 0; events.breaker = true; }
        } else {
            // Down the line and back, as a surfer does.
            x = Math.max(q.x0 + 4.6, Math.min(q.x1 - 6, w.x)) + 1.2 * Math.sin(w.t * 1.7);
            b.x += (x - b.x) * e;
            b.z += q.v * dt + (c + rollBend(q, b.x, world.time) + ROLL.ahead - b.z) * e;
            b.y += (q.y + rollTall(q, b.x, c) * ROLL.up + r - b.y) * e;
            if (c >= q.z1) {
                u = (b.x - q.x0) / (q.x1 - q.x0);
                b.vx = (q.out[0] + (q.out[1] - q.out[0]) * u - b.x) / ROLL.fly;
                b.vz = (q.out[2] - b.z) / ROLL.fly;
                b.vy = ROLL.toss;
                world.aboard = null; world.grounded = false; world.inAir = true; world.moving = true;
                events.flung = true;
                return;
            }
        }
        b.vx = (b.x - was[0]) / dt; b.vy = (b.y - was[1]) / dt; b.vz = (b.z - was[2]) / dt;
        world.grounded = true; world.inAir = false; world.moving = true; world.slowFor = 0;
    }

    /* The monster in the loch (`hole.monster`, on Dunmore Heath): its humps,
       `at` along x on the line `z`, rise and sink one after the other, `every`
       seconds round, about the water's level `y`. A ball that comes down on
       one that is up is thrown at (tx, tz), off to a side by `lean` of how far
       off the hump's middle it came down. One that is under is water. */
    var HUMP = { half: 1.9, deep: 1.15, drop: 1.5, low: -0.65, high: 1.45, lag: 1.15 };
    function humpTop(q, i, t) { return HUMP.low + (HUMP.high - HUMP.low) * (0.5 + 0.5 * Math.sin(2 * Math.PI * t / q.every - i * HUMP.lag)); }
    function rideMonster(world, events) {
        var q = world.hole.monster, b = world.ball, r = G3.ballR(world.hole), i, dx, dz = (b.z - q.z) / HUMP.deep, top;
        if (Math.abs(dz) > 1 || b.vy > 0 || b.y - r > q.y + HUMP.high) return;
        for (i = 0; i < q.at.length; i++) {
            dx = b.x - q.at[i];
            if (Math.abs(dx) > HUMP.half) continue;
            top = humpTop(q, i, world.time) - HUMP.drop * dx * dx / (HUMP.half * HUMP.half) - 0.7 * dz * dz;
            if (top < 0 || b.y - r > q.y + top) continue;
            b.vx = (q.tx + q.lean * dx - b.x) / q.fly;
            b.vz = (q.tz - b.z) / q.fly;
            b.vy = q.up;
            b.y = q.y + top + r + 0.02;
            b.bite = 0; world.spin = 0; world.lift = 0; world.grounded = false;
            events.land = true;
            events.monster = true;       // no `firstLand`: the camera would close in, and through its head
            return;
        }
    }

    /* An avalanche (`hole.avalanche`, Knife Edge): a steep field of snow, an
       oval `rx` by `rz` about (x, z) with a ragged rim (snowRim). A ball that
       touches it stops dead, the slab breaks, and after half a second it goes
       down with the snow towards (tx, tz), `fan` to a side by how far along
       the field it came down, and is left there. */
    var SNOW = { wait: 0.55, g: 9, slow: 1.7 };
    function snowRim(a) { return 1 + 0.07 * Math.sin(3 * a + 1) + 0.05 * Math.sin(5 * a + 4); }
    function onSnow(q, x, z) {
        var u = (x - q.x) / q.rx, v = (z - q.z) / q.rz;
        return Math.hypot(u, v) < snowRim(Math.atan2(v, u)) - 0.03;
    }
    // How far down a run of length L the snow is, 0 to 1, `t` seconds after it was touched.
    function snowRunAt(q, L, t) {
        t = Math.max(0, t - SNOW.wait);
        var up = Math.min(q.pace / SNOW.g, Math.sqrt(L / SNOW.g)), s = t < up ? SNOW.g * t * t / 2 : SNOW.g * up * up / 2 + SNOW.g * up * (t - up);
        // Eased out over the last of it, as the ground flattens.
        s /= L;
        return s < 0.6 ? s : 1 - 0.4 * Math.exp(-(s - 0.6) / 0.4);
    }
    function snowRun(q, w) { return snowRunAt(q, w.L, w.t); }
    function meetSnow(world, events) {
        var q = world.hole.avalanche, b = world.ball, r = G3.ballR(world.hole), s;
        if (!onSnow(q, b.x, b.z)) return false;
        s = surfaceTop(world.hole, b.x, b.z);
        if (!s || b.y - r > s.y + 0.12) return false;
        var tx = q.tx + q.fan * (b.z - q.z) / q.rz, tz = q.tz;
        world.aboard = { t: 0, x0: b.x, z0: b.z, tx: tx, tz: tz, L: Math.hypot(tx - b.x, tz - b.z) };
        b.vx = b.vy = b.vz = 0; b.bite = 0; world.spin = 0; world.lift = 0;
        events.land = true;
        events.avalanche = true;
        return true;
    }
    function rideSnow(world, dt, events) {
        var q = world.hole.avalanche, w = world.aboard, b = world.ball, was = snowRun(q, w), u, s;
        w.t += dt;
        u = snowRun(q, w);
        var dx = (w.tx - w.x0) / w.L, dz = (w.tz - w.z0) / w.L, v = (u - was) * w.L / dt;
        b.x = w.x0 + dx * u * w.L; b.z = w.z0 + dz * u * w.L;
        s = surfaceTop(world.hole, b.x, b.z);
        if (s) b.y = s.y + G3.ballR(world.hole);
        b.vx = dx * v; b.vz = dz * v; b.vy = 0;
        world.grounded = true; world.inAir = false; world.moving = true; world.slowFor = 0;
        if (w.t > SNOW.wait + 0.5 && v < SNOW.slow) {
            world.aboard = null;
            events.snowOff = true;
            // The carry ended on the snow. Said only now: the camera comes down close to a ball that has landed, and this ride wants room.
            if (!world.firstLand) world.firstLand = { x: w.x0, y: b.y, z: w.z0 };
        }
    }
    function rideWheel(world, dt, events) {
        var q = world.hole.wheel, w = world.aboard, b = world.ball, br = G3.ballR(world.hole), was = { x: b.x, y: b.y, z: b.z };
        var gold = w.car === 0, off = w.at + (gold ? 0.5 : q.off) * q.cars * q.every, u;
        if (world.time < w.at) {
            u = 1 - Math.exp(-dt * 6);               // waiting, eased to where the car will take it
            b.z += (q.z - b.z) * u;
        } else if (world.time < off) {
            wheelCar(q, w.car, world.time, _wc);
            b.x = _wc.x + w.dx; b.y = _wc.y + br;
            b.z += (q.z - b.z) * (1 - Math.exp(-dt * 6));
        } else {
            // Tipped out over the rail, on to the deck.
            wheelCar(q, w.car, off, _wc);
            w.out += dt * Math.max(w.sp, 1.6);
            u = Math.min(1, w.out / q.reach);
            b.x = _wc.x + w.dx; b.y = _wc.y + br + WHEEL_TIP * 4 * u * (1 - u); b.z = q.z + q.reach * u;
            if (u >= 1) {
                b.y = _wc.y + br;
                b.vx = b.vy = 0; b.vz = w.sp;
                world.aboard = null;
                world.grounded = true;
                events.wheelOff = gold ? 2 : 1;
                return;
            }
        }
        b.vx = (b.x - was.x) / dt; b.vy = (b.y - was.y) / dt; b.vz = (b.z - was.z) / dt;
        world.grounded = true; world.inAir = false; world.moving = true;
    }

    /* The roller coaster (`hole.coaster`, courses.coaster): a track through
       the air that the ball rides on its own pace. Climbs cost it and drops
       give it back, so the putt has to be worth the highest hill: too soft
       and it runs back out on to the tee. Up to `crest` the rails hold it only
       a little (`hold`, in weights), so a ball too quick for the bend of the
       hill leaves the track there and is an ordinary ball in the air. Past the crest the rails hold it, and
       on the last climb a chain (`chain`, a speed) sees that it arrives. */
    function trackAt(q, s, out) {
        var n = q.pts.length - 1, f = Math.max(0, Math.min(n - 1e-6, s / q.length * n)), i = Math.floor(f), u = f - i, a = q.pts[i], b = q.pts[i + 1], k;
        out = out || {};
        for (k in a) out[k] = a[k] + (b[k] - a[k]) * u;
        return out;
    }
    var _tk = {};
    function placeOnTrack(world) {
        var q = world.hole.coaster || (world.hole.dragon || world.hole.striker).path, w = world.aboard, b = world.ball, p = trackAt(q, w.s, _tk), r = G3.ballR(world.hole);
        b.x = p.x + p.ux * r; b.y = p.y + p.uy * r; b.z = p.z + p.uz * r;
        b.vx = p.tx * w.v; b.vy = p.ty * w.v; b.vz = p.tz * w.v;
    }
    function boardTrack(world, events) {
        var q = world.hole.coaster, b = world.ball, a = q.pts[0];
        if (!world.grounded || b.y > a.y + 0.5) return false;
        var on = (b.x - a.x) * a.tx + (b.z - a.z) * a.tz, off = (b.x - a.x) * a.tz - (b.z - a.z) * a.tx, v = b.vx * a.tx + b.vz * a.tz;
        if (on < 0 || on > 0.5 || Math.abs(off) > q.w / 2 || v <= 0.05) return false;
        world.aboard = { s: on, v: v, t: 0 };
        placeOnTrack(world);
        events.aboard = true;
        return true;
    }
    function rideTrack(world, dt, events) {
        var q = world.hole.coaster, w = world.aboard, b = world.ball, g = gravityOf(world.hole), p = trackAt(q, w.s, _tk), e;
        w.t += dt;
        if (w.s < q.crest && w.v > 0 && w.v * w.v * p.k + g * p.uy * q.hold < 0) {
            // Off the hill and into the air.
            world.aboard = null;
            world.grounded = false; world.inAir = true;
            return;
        }
        w.v += (-g * p.ty - q.drag * w.v) * dt;
        if (w.s > q.crest && w.v < q.chain) w.v = q.chain;
        w.s += w.v * dt;
        if (w.s <= 0) {
            w.s = 0;
            placeOnTrack(world);
            b.vy = 0;
            world.aboard = null;
            world.grounded = true;
            return;
        }
        if (w.s >= q.length) {
            e = q.pts[q.pts.length - 1];
            w.s = q.length;
            placeOnTrack(world);
            b.x += e.tx * 0.02; b.z += e.tz * 0.02; b.vy = 0;
            world.aboard = null;
            world.grounded = true;
            events.wheelOff = 1;
            return;
        }
        placeOnTrack(world);
        world.grounded = true; world.inAir = false; world.moving = true;
    }

    /* A flying saucer (`hole.saucer`, Beam Me Up on Every Way Up). A ball that
       comes to rest in the circle under it (`x`, `z`, `r`) is drawn up the beam,
       flown over the gap and let go over the green, `scale` times as far from
       the middle of the circle on the green (`gx`, `gz`) as it lay from the
       middle of its own. So the circle is a small map of the green, and the
       mark in it (saucerMark) is where the pin is: a ball that stops on the
       mark, `mark` across the middle, is let go right over the cup. */
    var SAUCER = { up: 1.5, fly: 2, hover: 0.35, high: 3.4, drop: 1.1 };
    function saucerMark(hole) {
        var q = hole.saucer;
        return { x: q.x + (hole.cup.x - q.gx) / q.scale, z: q.z + (hole.cup.z - q.gz) / q.scale };
    }
    function inBeam(q, b) { return (b.x - q.x) * (b.x - q.x) + (b.z - q.z) * (b.z - q.z) < q.r * q.r; }
    function boardSaucer(world, events) {
        var q = world.hole.saucer, b = world.ball;
        var m = saucerMark(world.hole), c = world.hole.cup, on = (b.x - m.x) * (b.x - m.x) + (b.z - m.z) * (b.z - m.z) < q.mark * q.mark;
        world.aboard = { t: 0, x0: b.x, y0: b.y, z0: b.z, dx: b.x - q.x, dz: b.z - q.z,
            ex: on ? c.x - q.gx : (b.x - q.x) * q.scale, ez: on ? c.z - q.gz : (b.z - q.z) * q.scale };
        b.vx = b.vy = b.vz = 0;
        events.beam = true;
    }
    // Where the saucer's middle is `t` seconds into a trip, and home again after (`t` past the drop).
    function saucerAt(hole, t, out) {
        var q = hole.saucer, u = Math.max(0, Math.min(1, (t - SAUCER.up) / SAUCER.fly)), s = u * u * (3 - 2 * u);
        out = out || {};
        out.x = q.x + (q.gx - q.x) * s;
        out.z = q.z + (q.gz - q.z) * s;
        out.y = q.y + SAUCER.high + 1.2 * Math.sin(Math.PI * s);
        return out;
    }
    var _sa = {};
    function rideSaucer(world, dt, events) {
        var q = world.hole.saucer, w = world.aboard, b = world.ball, r = G3.ballR(world.hole), u, k, e;
        w.t += dt;
        saucerAt(world.hole, w.t, _sa);
        if (w.t < SAUCER.up) {
            u = w.t / SAUCER.up; u = u * u * (3 - 2 * u);
            b.x = w.x0; b.z = w.z0; b.y = w.y0 + (_sa.y - 0.5 - w.y0) * u;
        } else {
            u = Math.min(1, (w.t - SAUCER.up) / SAUCER.fly);
            k = u * u * (3 - 2 * u);
            b.x = _sa.x + w.dx + (w.ex - w.dx) * k; b.z = _sa.z + w.dz + (w.ez - w.dz) * k; b.y = _sa.y - 0.5;
            u = (w.t - SAUCER.up - SAUCER.fly) / SAUCER.hover;
            if (u > 0) {
                e = surfaceTop(world.hole, b.x, b.z);
                e = (e ? e.y : q.y) + r + SAUCER.drop;
                u = Math.min(1, u);
                b.y += (e - b.y) * u * u * (3 - 2 * u);
            }
        }
        b.vx = b.vy = b.vz = 0;
        world.grounded = true; world.inAir = false; world.moving = true;
        if (w.t < SAUCER.up + SAUCER.fly + SAUCER.hover) return;
        world.aboard = null;
        world.grounded = false;
        world.dropped = world.time;
        events.wheelOff = 1;
    }

    /* A high striker, the fairground's test of strength (`hole.striker`, The
       Lighthouse on Seaside Green). A ball that rolls in at the door at `x`,
       `z` goes up the shaft as high as its pace takes it: `high` for `pace`,
       and by the square of it, as a thrown ball would. Within `lo` to `hi`
       of `high` it is caught in the lantern room, the lamp comes on
       (`world.litAt`) and it goes down the slide (`path`) to leave at `let`.
       Past `hi` it is out through the roof, thrown `over` to the side. From
       `mid` up it falls back as far as the window there and out behind the
       tower; short of that all the way, and out at the door again. */
    var STRIKER = { g: 9, slide: 5.2, rest: 0.45 };
    function meetStriker(world, events) {
        var q = world.hole.striker, b = world.ball, sp;
        if (!world.grounded || b.vz <= 0 || b.z < q.z || b.z > q.z + 0.6 || Math.abs(b.x - q.x) > q.half) return false;
        sp = Math.sqrt(b.vx * b.vx + b.vz * b.vz);
        world.aboard = { t: 0, h: q.high * sp * sp / (q.pace * q.pace), sp: sp, x0: b.x, y0: b.y, z0: b.z, s: null, v: 0 };
        world.litAt = null;
        b.vx = b.vy = b.vz = 0;
        events.aboard = true;
        return true;
    }
    function leaveStriker(world, events, x, y, z, vx, vy, vz) {
        var b = world.ball;
        b.x = x; b.y = y; b.z = z; b.vx = vx; b.vy = vy; b.vz = vz;
        world.aboard = null;
        world.grounded = false; world.inAir = true;
        events.wheelOff = 1;
    }
    function rideStriker(world, dt, events) {
        var q = world.hole.striker, w = world.aboard, b = world.ball, g = STRIKER.g, k = w.h / q.high, v0 = Math.sqrt(2 * g * w.h), y, e, up;
        w.t += dt;
        world.grounded = true; world.inAir = false; world.moving = true;
        if (w.s !== null) {
            // In the lantern room a moment, then down the slide.
            if (w.t < STRIKER.rest) return;
            w.v = Math.min(STRIKER.slide, w.v + 6 * dt);
            w.s = Math.min(q.path.length, w.s + w.v * dt);
            placeOnTrack(world);
            if (w.s < q.path.length) return;
            e = q.path.pts[q.path.pts.length - 1];
            b.vx = e.tx * q.let; b.vz = e.tz * q.let; b.vy = 0;
            b.x += e.tx * 0.02; b.z += e.tz * 0.02;
            world.aboard = null;
            events.wheelOff = 1;
            return;
        }
        y = v0 * w.t - g * w.t * w.t / 2; up = w.t < v0 / g;
        b.x = w.x0 + (q.x - w.x0) * Math.min(1, w.t * 6);
        b.z = w.z0 + (q.z + q.in - w.z0) * Math.min(1, w.t * 6);
        b.y = w.y0 + Math.max(0, y);
        if (k > q.hi && y >= q.high) { leaveStriker(world, events, q.x, b.y + 0.9, q.z + q.in, q.over, Math.max(3.5, v0 - g * w.t), 0.6); events.roof = true; return; }
        if (up) return;
        if (k >= q.lo && k <= q.hi) { w.s = 0; w.t = 0; world.litAt = world.time; events.lamp = true; return; }
        if (k >= q.mid && y <= q.mid * q.high) { leaveStriker(world, events, q.x, b.y, q.z + q.deep, 0, 0.5, 1.7); return; }
        if (y > 0) return;
        world.aboard = null;
        b.x = q.x; b.y = w.y0; b.z = q.z - 0.02;
        b.vx = 0; b.vy = 0; b.vz = -Math.min(3, w.sp * 0.45);
        events.wheelOff = 1;
    }

    /* A ship's cannon (`hole.cannon`, Fire! on Tidewater Reach). A ball that
       comes within `r` of the breech is loaded. The barrel swings `arc` to
       either side on the world's clock, and the ball goes the way it points
       at the moment it is fired: by the player's tap (`flip`), or by the fuse
       when that has burned down. How far is always the same, so the shot is
       one thing, the moment. Nobody taps for the bot and the demo, whose fuse
       is a short one (`world.autoFlip`). */
    var CANNON = { least: 0.35, fuse: 9, quick: 1.2 };
    function cannonYaw(q, t) { return q.arc * Math.sin(q.rate * t); }
    // The shot it would fire at `t`, `u` of the way (0 the muzzle, 1 the mark on the deck).
    function cannonShot(hole, t, u, out) {
        var q = hole.cannon, a = cannonYaw(q, t), c = Math.cos(q.up), s = Math.sin(q.up), g = gravityOf(hole);
        var y0 = q.y + q.len * s, vy = q.v * s, T = (vy + Math.sqrt(vy * vy + 2 * g * (y0 - q.ship.y - G3.ballR(hole)))) / g * u, d = q.len * c + q.v * c * T;
        out.x = q.x + Math.sin(a) * d; out.z = q.z + Math.cos(a) * d; out.y = y0 + vy * T - g * T * T / 2;
        return out;
    }
    function loadCannon(world, events) {
        var q = world.hole.cannon, b = world.ball, dx = b.x - q.x, dz = b.z - q.z;
        if (!world.grounded || dx * dx + dz * dz > q.r * q.r) return false;
        world.aboard = { t: 0, x0: b.x, y0: b.y, z0: b.z };
        world.flipAt = null;
        b.vx = b.vy = b.vz = 0;
        events.loaded = true;
        return true;
    }
    function rideCannon(world, dt, events) {
        var q = world.hole.cannon, w = world.aboard, b = world.ball, a = cannonYaw(q, world.time), u, c = Math.cos(q.up), s = Math.sin(q.up);
        w.t += dt;
        u = Math.min(1, w.t / CANNON.least); u = u * u * (3 - 2 * u);
        b.x = w.x0 + (q.x - w.x0) * u; b.z = w.z0 + (q.z - w.z0) * u; b.y = w.y0 + (q.y - w.y0) * u;
        world.grounded = true; world.inAir = false; world.moving = true;
        if (w.t < CANNON.least || (world.flipAt === null && w.t < (world.autoFlip ? CANNON.quick : CANNON.fuse))) return;
        world.aboard = null;
        world.grounded = false;
        world.flipAt = world.time;            // on the fuse as on a tap: when the smoke began
        b.x = q.x + Math.sin(a) * q.len * c; b.z = q.z + Math.cos(a) * q.len * c; b.y = q.y + q.len * s;
        b.vx = Math.sin(a) * q.v * c; b.vz = Math.cos(a) * q.v * c; b.vy = q.v * s;
        b.bite = q.bite;
        events.fired = true;
    }

    /* A dragon (`hole.dragon`, The Dragon on Cinder Cone): its jaws open and
       shut on the world's clock, open for the first `open` of every `every`
       seconds. A ball that rolls between them is swallowed and carried along
       `path` (courses.coaster's points) at `gulp`, whatever it came in at,
       and leaves the tail with `keep` of the pace it had: so the stroke's
       weight is still the length of the putt at the far end, and how far off
       the middle of the mouth it went in is how far off the pin it comes out
       (`lean`). Against shut
       jaws it bounces. dragonJaw is how far open they are, 0 to 1. */
    function dragonJaw(q, t) {
        var u = t - Math.floor(t / q.every) * q.every, s = q.snap;
        var k = u < q.open ? Math.min(1, u / s + 0.5) : Math.max(0, 0.5 - (u - q.open) / s, 0.5 - (q.every - u) / s);
        return k * k * (3 - 2 * k);
    }
    function meetDragon(world, events) {
        var q = world.hole.dragon, b = world.ball, a = q.path.pts[0], sp;
        if (!world.grounded || b.vz <= 0 || b.z < a.z || b.z > a.z + 0.45 || Math.abs(b.x - a.x) > q.path.w / 2) return false;
        if (world.time - Math.floor(world.time / q.every) * q.every >= q.open) {
            b.z = a.z - 0.01;
            b.vz *= -0.45; b.vx *= 0.6;
            events.bite = true;
            return false;
        }
        sp = Math.sqrt(b.vx * b.vx + b.vz * b.vz);
        world.aboard = { s: 0, v: q.gulp, t: 0, sp: Math.max(q.least, sp * q.keep), off: (b.x - a.x) * q.lean };
        placeOnTrack(world);
        events.aboard = true;
        return true;
    }
    function rideDragon(world, dt, events) {
        var q = world.hole.dragon, w = world.aboard, b = world.ball, e;
        w.t += dt;
        w.s = Math.min(q.path.length, w.s + w.v * dt);
        if (w.s >= q.path.length) w.v = w.sp;
        placeOnTrack(world);
        world.grounded = true; world.inAir = false; world.moving = true;
        if (w.s < q.path.length) return;
        e = q.path.pts[q.path.pts.length - 1];
        // Off the middle of the mouth is off the line at the tail.
        var h = Math.atan2(e.tx, e.tz) + w.off;
        b.vx = Math.sin(h) * w.sp; b.vz = Math.cos(h) * w.sp; b.vy = 0;
        b.x += e.tx * 0.02; b.z += e.tz * 0.02;
        world.aboard = null;
        events.wheelOff = 1;
    }

    /* Molehills (`hole.mole`, courses.moleHole). Its warps are all ends of one
       burrow: a ball that goes down any of them comes up at the hill the mole
       is looking out of when it gets there, `hole.mole.every` seconds a hill
       in the order of the list. The exit is worked out as the ball goes in,
       from the time it will be let out. */
    function moleAt(hole, t) {
        var n = hole.warps.length, k = Math.floor(t / hole.mole.every) % n;
        return k < 0 ? k + n : k;
    }

    function takeWarp(world, events) {
        var b = world.ball, hole = world.hole;
        var w = warpUnder(hole, b);
        if (!w) return false;
        var hop = !!hole.mole;
        if (hop) {
            var up = hole.warps[moleAt(hole, world.time + C.WARP_SWALLOW + C.WARP_DARK)];
            w = { x: w.x, z: w.z, r: w.r, tx: up.tx, tz: up.tz, yaw: up.yaw, up: up };
        }
        // `pace`, `sky`: a rift in a stone circle lets every ball go alike, and from higher (The Whins).
        var sp = w.pace || Math.sqrt(b.vx * b.vx + b.vz * b.vz);
        var out = surfaceTop(hole, w.tx, w.tz);
        var dx = b.x - w.x, dz = b.z - w.z;
        var D = Math.max(C.WARP_BACK[0], Math.min(C.WARP_BACK[1], sp * C.WARP_DROP * 0.5));
        if (hop) D = Math.hypot(w.tx - w.up.x, w.tz - w.up.z);
        var ey = (out ? out.y : 0) + G3.ballR(hole);
        world.warping = {
            w: w, sp: sp, t: 0,
            // Where it went in, and how it was going: the spiral starts here.
            x0: b.x, y0: b.y, z0: b.z, vx0: b.vx, vz0: b.vz,
            r0: Math.sqrt(dx * dx + dz * dz), a0: Math.atan2(dz, dx),
            // Round the way it was already turning about the middle.
            turn: dx * b.vz - dz * b.vx < 0 ? -1 : 1,
            /* The exit, and the portal over it. `k` is the curve of the run
               down: s^k from the portal to the exit, which leaves at rest and
               arrives at sp when k = sp·DROP/D — exactly 2, uniform
               acceleration, wherever the back distance was not clamped. */
            ey: ey, back: D,
            k: Math.max(1, Math.min(6, sp * C.WARP_DROP / D)),
            px: w.tx - Math.sin(w.yaw) * D, py: hop ? ey - 0.3 : ey + (w.sky || C.WARP_UP), hop: hop, pz: w.tz - Math.cos(w.yaw) * D
        };
        world.grounded = false;
        world.fall = null;
        events.warp = true;
        placeOnWarp(world);
        return true;
    }

    function warpLength() { return C.WARP_SWALLOW + C.WARP_DARK + C.WARP_DROP; }

    /* Which part of the ride `t` seconds in is, and how far through it:
       { phase: 'swallow' | 'dark' | 'drop', s: 0..1 }. */
    function warpPhase(wr, t, out) {
        out = out || {};
        if (t === undefined) t = wr.t;
        if (t < C.WARP_SWALLOW) { out.phase = 'swallow'; out.s = t / C.WARP_SWALLOW; }
        else if (t < C.WARP_SWALLOW + C.WARP_DARK) { out.phase = 'dark'; out.s = (t - C.WARP_SWALLOW) / C.WARP_DARK; }
        else { out.phase = 'drop'; out.s = Math.min(1, (t - C.WARP_SWALLOW - C.WARP_DARK) / C.WARP_DROP); }
        return out;
    }

    // Where the ball's middle is `t` seconds into the ride, into out.x/y/z.
    var _wph = {};
    function warpAt(wr, t, out) {
        var w = wr.w, ph = warpPhase(wr, t, _wph), s = ph.s;
        if (ph.phase === 'swallow') {
            var r = wr.r0 * (1 - Math.pow(s, 1.5));
            var a = wr.a0 + wr.turn * C.WARP_TURNS * 2 * Math.PI * s * s;
            var carry = t * (1 - s) * (1 - s);
            out.x = w.x + Math.cos(a) * r + wr.vx0 * carry;
            out.z = w.z + Math.sin(a) * r + wr.vz0 * carry;
            out.y = wr.y0 - C.WARP_SINK * s * s;
        } else if (ph.phase === 'dark') {
            out.x = wr.px; out.y = wr.py; out.z = wr.pz;
        } else {
            var run = wr.back * Math.pow(s, wr.k);
            out.x = wr.px + Math.sin(w.yaw) * run;
            out.z = wr.pz + Math.cos(w.yaw) * run;
            // Out of the sky, or thrown up out of a molehill.
            out.y = wr.ey + (wr.py - wr.ey) * (1 - s * s) + (wr.hop ? 3.6 * s * (1 - s) : 0);
        }
        return out;
    }

    /* The ball's place and velocity `t` seconds in, for anything that wants
       the ride without a world — the renderer's portal, the replay, the
       tests. The velocity is a difference over a millisecond either side,
       kept inside the part of the ride `t` is in, because it is only ever
       for looking at: the camera's pull, the trail, the spin of the ball. */
    var _wa = { x: 0, y: 0, z: 0 }, _wb = { x: 0, y: 0, z: 0 }, _wq = {};
    function warpPoint(wr, t, out) {
        out = out || {};
        if (t === undefined) t = wr.t;
        warpAt(wr, t, out);
        var ph = warpPhase(wr, t, _wq).phase, h = 1e-3, lo = t - h, hi = t + h;
        var a0 = ph === 'swallow' ? 0 : ph === 'dark' ? C.WARP_SWALLOW : C.WARP_SWALLOW + C.WARP_DARK;
        var a1 = ph === 'swallow' ? C.WARP_SWALLOW : ph === 'dark' ? C.WARP_SWALLOW + C.WARP_DARK : warpLength();
        lo = Math.max(a0, lo); hi = Math.min(a1 - 1e-9, hi);
        warpAt(wr, lo, _wa); warpAt(wr, hi, _wb);
        var span = hi - lo;
        out.vx = span > 0 ? (_wb.x - _wa.x) / span : 0;
        out.vy = span > 0 ? (_wb.y - _wa.y) / span : 0;
        out.vz = span > 0 ? (_wb.z - _wa.z) / span : 0;
        out.phase = ph;
        return out;
    }

    var _wp = {};
    function placeOnWarp(world) {
        var b = world.ball, p = warpPoint(world.warping, world.warping.t, _wp);
        b.x = p.x; b.y = p.y; b.z = p.z;
        b.vx = p.vx; b.vy = p.vy; b.vz = p.vz;
    }

    /* A step of the ride. The phase changes are events, for the sound and
       the light: `warpOpen` the moment the sky portal starts to open, and
       `warpOut` on the landing — after which the ball is on the ground at the
       exit, rolling, exactly where the instant pipe used to leave it. */
    function rideWarp(world, dt, events) {
        var wr = world.warping, was = wr.t;
        wr.t += dt;
        if (was < C.WARP_SWALLOW && wr.t >= C.WARP_SWALLOW) events.warpOpen = true;
        if (wr.t < warpLength()) { placeOnWarp(world); return; }
        var b = world.ball, w = wr.w;
        b.x = w.tx; b.z = w.tz; b.y = wr.ey;
        b.vx = Math.sin(w.yaw) * wr.sp;
        b.vz = Math.cos(w.yaw) * wr.sp;
        b.vy = 0;
        world.warping = null;
        world.grounded = true;
        world.warpFor = C.WARP_LOCK;
        events.warpOut = true;
    }

    // A copy that can be stepped on its own; the pipe and the numbers that
    // were fixed when the ball went in are shared, only the clock is not.
    function cloneWarp(wr) {
        if (!wr) return null;
        var c = {}, k;
        for (k in wr) if (Object.prototype.hasOwnProperty.call(wr, k)) c[k] = wr[k];
        return c;
    }

    /* ── the loop ───────────────────────────────────────────────────────

       A loop-the-loop, and the one piece of track in the game the ball rides
       *on the inside of*. Everything else here is a height field — ground is a
       y for every (x, z) — and a height field cannot have a ceiling, so the
       loop is not ground at all: it is a track the ball is carried along, one
       number at a time, the way a pipe is a mouth and an exit.

       What makes it a ride rather than a teleport is that the number is
       honest. The ball's place on the track is an angle θ round the loop
       (0 at the foot, π at the top, 2π back at the foot) and its speed along
       the track obeys the same three things a rolling ball obeys anywhere
       else: gravity along the slope it is on, the boards' drag, and their
       rolling resistance. So the speed at the top is what the speed at the
       foot pays for, which is v² − 4gR less the friction, and that is the
       whole of the skill.

       And the track only holds the ball while the ball is pressing on it. Out
       at angle θ the track has to supply v²/R of push towards the middle of
       the loop and gravity supplies −g·cos θ of it; when v²/R + g·cos θ goes
       negative the track would have to *pull*, it cannot, and the ball comes
       off and falls — which is what a ball that only just reaches the top of
       a loop really does. Too slow to reach a quarter of the way round and it
       never gets that far: it runs back down and out of the mouth the way it
       went in.

       The loop is a corkscrew by `shift`, as every real one is: the track
       steps sideways as it goes round so that the way out runs beside the way
       in rather than through it. The speed is along the whole of that spiral,
       so the arc length per radian is √(R² + (shift/2π)²) rather than R.

       `R` is the radius of the path of the ball's middle. The track's own
       surface is a ball's radius further out, which is what render.js draws. */
    function loopFrame(L) {
        var fx = Math.sin(L.yaw), fz = Math.cos(L.yaw);
        var k = (L.shift || 0) / (2 * Math.PI);
        return { fx: fx, fz: fz, lx: fz, lz: -fx, k: k, re: Math.sqrt(L.R * L.R + k * k) };
    }

    // Where on the loop θ is: the ball's middle, and the unit direction it is
    // travelling when it moves forwards along the track.
    function loopPoint(L, F, base, th, out) {
        var s = Math.sin(th), c = Math.cos(th);
        out.x = L.x + F.fx * L.R * s + F.lx * F.k * th;
        out.z = L.z + F.fz * L.R * s + F.lz * F.k * th;
        out.y = base + L.R * (1 - c);
        out.tx = (F.fx * L.R * c + F.lx * F.k) / F.re;
        out.tz = (F.fz * L.R * c + F.lz * F.k) / F.re;
        out.ty = L.R * s / F.re;
        return out;
    }
    var _lp = { x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0 };

    // The height of the ball's middle at the foot of a loop: one ball radius
    // over whatever floor it stands on.
    function loopBase(hole, L) {
        var s = surfaceTop(hole, L.x, L.z);
        return (s ? s.y : 0) + G3.ballR(hole);
    }

    /* Has a rolling ball just arrived in the mouth? It has to be on the floor,
       inside the lane, at most LOOP_MOUTH past the foot, and going the right
       way — a ball crossing the foot sideways or backwards has not entered a
       loop, it has walked under one. */
    function loopUnder(hole, world) {
        var ls = hole.loops, b = world.ball, i, L, F, rx, rz, fwd, lat, along;
        if (!ls || !world.grounded) return null;
        for (i = 0; i < ls.length; i++) {
            L = ls[i];
            // The lock is the loop just left; the next one down the lane is open.
            if (world.loopFor > 0 && world.loopLast === L) continue;
            F = loopFrame(L);
            rx = b.x - L.x; rz = b.z - L.z;
            fwd = rx * F.fx + rz * F.fz;
            if (fwd < 0 || fwd > C.LOOP_MOUTH) continue;
            lat = rx * F.lx + rz * F.lz;
            if (lat > C.LOOP_LANE || lat < -C.LOOP_LANE) continue;
            /* Heading up the lane, within forty-five degrees of it. Anything
               more across than that meets the kerbs of the track rather than
               the track, and "more than zero" let a ball rolling dead across
               the foot in with a speed up the lane of 1e-16. */
            along = b.vx * F.fx + b.vz * F.fz;
            if (along <= 0 || along * along < 0.5 * (b.vx * b.vx + b.vz * b.vz)) continue;
            return { loop: L, frame: F, th: fwd / F.re, v: along, base: loopBase(hole, L) };
        }
        return null;
    }

    function takeLoop(world, events) {
        var r = loopUnder(world.hole, world);
        if (!r) return false;
        world.ride = r;
        world.grounded = false;
        events.loop = true;
        placeOnLoop(world);
        return true;
    }

    function placeOnLoop(world) {
        var r = world.ride, b = world.ball;
        loopPoint(r.loop, r.frame, r.base, r.th, _lp);
        b.x = _lp.x; b.y = _lp.y; b.z = _lp.z;
        b.vx = _lp.tx * r.v; b.vy = _lp.ty * r.v; b.vz = _lp.tz * r.v;
    }

    // Off the loop and back on the floor at θ (0 or 2π), rolling along the
    // loop's own line at speed v — forwards out of the far end, or backwards
    // out of the mouth.
    function leaveLoop(world, th, v) {
        var r = world.ride, b = world.ball, F = r.frame;
        loopPoint(r.loop, F, r.base, th, _lp);
        b.x = _lp.x; b.z = _lp.z; b.y = r.base;
        b.vx = F.fx * v; b.vz = F.fz * v; b.vy = 0;
        world.ride = null;
        world.grounded = true;
        world.loopFor = C.LOOP_LOCK;
        world.loopLast = r.loop;
    }

    function rideLoop(world, dt, events) {
        var r = world.ride, F = r.frame, L = r.loop;
        var grav = gravityOf(world.hole);
        // Gravity along the track: the climb per unit of track is R·sin θ / re.
        r.v -= grav * L.R * Math.sin(r.th) / F.re * dt;
        r.v *= Math.pow(frictionOf('wood'), dt);
        var rr = rollOf('wood') * dt;
        if (r.v > rr) r.v -= rr;
        else if (r.v < -rr) r.v += rr;
        else r.v = 0;
        r.th += r.v * dt / F.re;

        if (r.th >= 2 * Math.PI) {
            leaveLoop(world, 2 * Math.PI, r.v);
            events.loopRound = true;
            return;
        }
        if (r.th <= 0) {
            leaveLoop(world, 0, r.v);
            return;
        }
        /* Is the track still pushing? The push it has to supply towards the
           middle is the speed round the circle squared over R, less what
           gravity already supplies; the circle's share of the speed is R/re
           of it, the rest being the corkscrew's sideways drift. */
        var vc = r.v * L.R / F.re;
        if (vc * vc / L.R + grav * Math.cos(r.th) < 0) {
            placeOnLoop(world);           // the velocity it leaves with
            world.fall = { loop: L, frame: F, base: r.base };
            world.ride = null;
            world.grounded = false;
            world.loopFor = C.LOOP_LOCK;
            world.loopLast = L;
            events.loopFell = true;
            return;
        }
        placeOnLoop(world);
    }

    /* A ball that has come off the top is falling *inside* the loop, and the
       track is all round it. So it is caught again the moment its middle is
       a radius from the loop's middle: put back on the track at that angle,
       with the part of its velocity that runs along the track and none of the
       part that hit it. That is where a failed loop really goes — down onto
       the far side and out — and without it the ball fell straight through
       the boards. */
    function catchOnLoop(world, events) {
        var f = world.fall, L = f.loop, F = f.frame, b = world.ball;
        var fwd = (b.x - L.x) * F.fx + (b.z - L.z) * F.fz;
        var up = b.y - (f.base + L.R);
        if (fwd * fwd + up * up < L.R * L.R) return false;
        var th = Math.atan2(fwd, -up);
        if (th < 0) th += 2 * Math.PI;
        loopPoint(L, F, f.base, th, _lp);
        world.ride = { loop: L, frame: F, th: th, base: f.base,
            v: b.vx * _lp.tx + b.vy * _lp.ty + b.vz * _lp.tz };
        world.fall = null;
        events.bounce = true;
        placeOnLoop(world);
        return true;
    }

    function waterAt(hole, x, z) {
        var w = hole.water, i;
        if (w && w.length) {
            if (w.length > 4) {
                var hc = padCache(hole);
                if (x >= hc.wx0 && x <= hc.wx1 && z >= hc.wz0 && z <= hc.wz1) {
                    var list = hc.waterRows ? estateCell(hc.waterRows, x, z) : w;
                    for (i = 0; i < list.length; i++) {
                        if (x >= list[i].x && x <= list[i].x + list[i].w && z >= list[i].z && z <= list[i].z + list[i].d) return list[i];
                    }
                }
            } else {
                for (i = 0; i < w.length; i++) {
                    if (x >= w[i].x && x <= w[i].x + w[i].w && z >= w[i].z && z <= w[i].z + w[i].d) return w[i];
                }
            }
        }
        return hole.wetGrid ? wetCell(hole.wetGrid, x, z) : null;
    }

    /* The world's own water on a forged hole (batch 7, `hole.wetGrid`;
       forge.js → wetGrid). Until then a world's river or lake was one of the
       world's things to the forge: out where a ball stopped, rolled straight
       across — "the tee should not be in water. It should be an actual water
       hazard instead" (glowwood), "water is not actual hazard" (Chess). Now
       each wet cell of the grid is water a hair over the ground the sampler
       read there (the water's own surface), so a ball that touches down in it
       drowns exactly as in a pond, with the same drop; one flown over it goes
       on. The world draws the water: nothing is added to the picture. Each
       cell's water is one object, made the first time it is asked for. */
    var WET_Y = 0.06;
    function wetCell(g, x, z) {
        var i = Math.round((x - g.x0) / g.d), k = Math.round((z - g.z0) / g.d);
        if (i < 0 || k < 0 || i >= g.nx || k >= g.nz) return null;
        var c = k * g.nx + i;
        if (!g.on[c]) return null;
        var o = g.cells[c];
        if (!o) o = g.cells[c] = { x: g.x0 + (i - 0.5) * g.d, z: g.z0 + (k - 0.5) * g.d, w: g.d, d: g.d, y: g.h[c] + WET_Y, wet: true };
        return o;
    }

    /* ── lava, and the crust that sets on it ────────────────────────────

       Lava is water that is drawn hot: a `hole.water` rectangle with `lava:
       true`. Played exactly as a pond is — under its surface is a splash, the
       shot is replayed a stroke down — so everything that already knows about
       water (the bot's toGo, the drop back, the hole lab) knows about lava
       without a line of its own. What it adds is the **crust** (`hole.crusts`,
       each `{ x, z, w, d, period, open, phase }`): a rectangle of the lava
       that sets solid for `open` seconds out of every `period` and melts for
       the rest. Under it the hole has a pad at the crust's own level, so
       while it is set it is ground like any other, and while it is molten the
       lava's surface (a hair above that pad) is over a ball standing on it.

       It is a gate in time laid on the floor, which nothing else on the
       course is: every timing hole before it is a wall. The clock is the
       world's own (`world.time`), which keeps on running while the player
       aims (game.js) and is the one the renderer reads the crust's glow off,
       so the crust you see is the crust the ball meets. The picture leads
       the melt by CRUST_WARN: the seams glow for that long before the crust
       goes, so nobody is drowned by a change they could not see coming.

       The same gate stands in the sea at Seaside Green (`seaside` 2): a
       `tide` rectangle is water drawn at `low` and played as if it were
       flush with the ground, and what comes and goes in it is a whale's
       back, a crust with a `pad` of its own for its shape. */
    function crustSet(c, t) {
        var u = (t + (c.phase || 0)) % c.period;
        if (u < 0) u += c.period;
        return u < c.open;
    }

    /* Where in its cycle a crust is, for the picture: `set` is 1 while it is
       solid and 0 while it is molten, `warn` climbs from 0 to 1 over the last
       CRUST_WARN seconds before the melt. */
    function crustPhase(c, t, out) {
        out = out || {};
        var u = (t + (c.phase || 0)) % c.period;
        if (u < 0) u += c.period;
        var warn = C.CRUST_WARN || 1;
        out.set = u < c.open ? 1 : 0;
        out.warn = u < c.open ? Math.max(0, Math.min(1, (u - (c.open - warn)) / warn)) : 1;
        out.age = u;
        return out;
    }

    function crustAt(hole, x, z) {
        var cs = hole.crusts, i, c;
        if (!cs) return null;
        for (i = 0; i < cs.length; i++) {
            c = cs[i];
            // A crust with a pad of its own (the whale) is that pad's shape.
            if (c.pad ? padContains(c.pad, x, z)
                : x >= c.x && x <= c.x + c.w && z >= c.z && z <= c.z + c.d) return c;
        }
        return null;
    }

    /* ── bells ──────────────────────────────────────────────────────────

       A bell (courses.js → Bellwater) is a wall that changes the hole when a
       ball strikes it: gates open or shut, the lake goes down. Which bells
       have rung is a set of bits, and every set is a hole of its own, made
       the first time it is asked for (`bellState`) and kept: the same tee,
       cup and ground with other walls and other water. Ringing one puts that
       hole in the world (`world.hole`), so nothing that reads a hole (the
       water, the drop, the preview, the caddie) knows there are bells at all.

       `hole.bells[i]`: `mode` is 'once' (it stays rung), 'swap' (each ring
       undoes the last) or 'timed' (it gives out after `secs` on the world's
       clock, which runs on while the player aims). A gate is a wall with
       `gate: { bells: bits, open }`: `open` until those bells have rung, or
       shut until then. Water with `levels` stands at levels[how many have
       rung]. A bell will not ring twice inside BELL_HUSH, or a ball rattling
       at its foot would swap a gate back and forth. */
    var BELL_HUSH = 1.2, BELL_GIVE = 0.16;
    function bitCount(m) { var n = 0; while (m) { n += m & 1; m >>= 1; } return n; }
    function gateOpen(w, rung) {
        var all = (rung & w.gate.bells) === w.gate.bells;
        return w.gate.open ? !all : all;
    }
    function bellState(hole, rung) {
        var base = hole.bellBase || hole, kept = base._bellStates;
        if (!kept) {
            kept = {};
            Object.defineProperty(base, '_bellStates', { value: kept });
            base.bellBase = base;
            base.rung = 0;
            base.allWalls = base.walls;
            base.allPads = base.pads.concat(base.later || []);
        }
        if (kept[rung]) return kept[rung];
        // The hole as built is state 0, and keeps its own walls list in step.
        var v = rung ? Object.assign({}, base) : base;
        v.rung = rung;
        v.walls = base.allWalls.filter(function (w) { return !w.gate || !gateOpen(w, rung); });
        // Ground that is not there yet (`later`: a bridge that has to fall first).
        if (base.later) v.pads = base.allPads.filter(function (p) { return !p.gate || gateOpen(p, rung); });
        v.water = base.water.map(function (w) {
            return w.levels ? Object.assign({}, w, { y: w.levels[Math.min(bitCount(rung), w.levels.length - 1)] }) : w;
        });
        return (kept[rung] = v);
    }
    function ringBell(world, w, events) {
        var i = w.bell, base = world.hole.bellBase, bit = 1 << i, was = world.hole.rung, now;
        if (!base) return;
        var at = world.rungAt || (world.rungAt = []);
        if (at[i] !== undefined && world.time - at[i] < BELL_HUSH) return;
        at[i] = world.time;
        now = base.bells[i].mode === 'swap' ? was ^ bit : was | bit;
        if (base.bells[i].mode === 'timed') (world.shutAt || (world.shutAt = []))[i] = world.time + base.bells[i].secs;
        events.rang = w;
        // Which domino it was: the row has that much less left to fall.
        if (w.link !== undefined && now !== was) (world.links || (world.links = []))[i] = w.link;
        if (now !== was) world.hole = bellState(base, now);
    }
    /* A timed bell giving out. Asked every substep, and by the game while the
       player aims. A world made afresh (a drop after the water) has lost the
       hour it rang at, and gets the whole time again. */
    function tickBells(world, events) {
        var hole = world.hole, bells = hole.bells, i;
        if (!bells || !hole.rung) return;
        for (i = 0; i < bells.length; i++) {
            if (bells[i].mode === 'after') { tickChain(world, i, events); continue; }
            if (bells[i].mode !== 'timed' || !(hole.rung & (1 << i))) continue;
            var s = world.shutAt || (world.shutAt = []);
            if (s[i] === undefined) s[i] = world.time + bells[i].secs;
            if (world.time < s[i]) continue;
            s[i] = undefined;
            world.hole = bellState(hole, hole.rung & ~(1 << i));
            if (events) events.lapsed = i;
        }
    }
    /* ── chain reactions (courses.js → Chain Reaction) ──

       A row of dominoes is a bell with a long rope. Any domino the ball
       knocks (`wall.knock`: it gives way, and the ball rolls on a little
       slower) rings the row's bell, and an 'after' bell rings by itself when
       the row has run out: `secs` after it for the whole row, less LINK for
       every domino the ball was already past. That one does the work: a book
       falls and is a bridge (`hole.later`), a wall comes down across the way,
       a turntable starts (`pad.turn.after`), or a thrower goes off.

       A thrower (`hole.throwers`: seesaw or cannon) is a dish the ball stops
       in, and a throw. It goes off when its bell has rung and the ball is in
       the dish, whichever is last, so a ball that gets there late is only
       waiting for less. The shot is not over while a row is falling or a ball
       is waiting to be thrown (`chainBusy`), so the bot, the preview and the
       path the camera reads all see the whole machine run. */
    var LINK = 0.055, DISH = { drag: 5.5, plank: 3.2, pull: 9, wait: 0.45 };
    function tickChain(world, i, events) {
        var hole = world.hole, c = hole.bells[i], bit = 1 << i, s;
        if ((hole.rung & bit) || !(hole.rung & (1 << c.of))) return;
        s = world.shutAt || (world.shutAt = []);
        if (s[i] === undefined || s[i] === null) s[i] = world.time + Math.max(0.2, c.secs - ((world.links && world.links[c.of]) || 0) * LINK);
        if (world.time < s[i]) return;
        s[i] = undefined;
        world.hole = bellState(hole, hole.rung | bit);
        if (events) events.fell = c;
    }
    function inDish(t, b) {
        var dx = b.x - t.x, dz = b.z - t.z;
        if (t.plank) return Math.abs(dx) < t.r && Math.abs(dz) < t.plank.half && Math.abs(b.y - (t.y || 0)) < 0.6;
        return dx * dx + dz * dz < t.r * t.r && Math.abs(b.y - (t.y || 0)) < 0.6;
    }
    function throwerYaw(t, time) {
        return t.yaw + (t.swing ? t.swing.a * Math.sin(t.swing.w * time + (t.swing.ph || 0)) : 0);
    }
    function takeDish(world, dt, events) {
        var ts = world.hole.throwers, b = world.ball, i, t, k, dx, dz, on = -1;
        for (i = 0; i < ts.length; i++) if (inDish(ts[i], b)) on = i;
        if (on < 0) { world.dish = -1; world.dishFor = 0; return false; }
        // A ball played out of the dish it lies in is let go.
        if (world.dish === undefined) world.dish = on;
        if (world.dish === -1) { world.dish = on + 100; world.dishFor = 0; }
        if (world.dish < 100) return false;
        t = ts[on];
        k = Math.exp(-(t.plank ? DISH.plank : DISH.drag) * dt);
        dx = t.x - b.x; dz = t.z - b.z;
        b.vx = b.vx * k + dx * DISH.pull * dt;
        b.vz = b.vz * k + (t.plank ? 0 : dz * DISH.pull * dt);
        if (!(world.hole.rung & (1 << t.after)) || Math.hypot(b.vx, b.vz) > 1.2) return false;
        world.dishFor = (world.dishFor || 0) + dt;
        if (world.dishFor < (t.wait || DISH.wait)) return false;
        /* A seesaw is a plank: `v` and `up` are for a ball in the middle of it,
           and one nearer the pivot (`plank.pivot` past the middle) is thrown
           less far, one out at the end further. So where it stops is the aim. */
        var yaw = throwerYaw(t, world.time), f = t.plank ? (t.plank.pivot + dz) / t.plank.pivot : 1;
        if (!t.plank) { b.x = t.x; b.z = t.z; }
        b.vx = Math.sin(yaw) * t.v * f; b.vz = Math.cos(yaw) * t.v * f; b.vy = t.up * f;
        b.y += 0.05;
        world.grounded = false;
        world.dish = -1; world.dishFor = 0;
        events.thrown = t;
        return true;
    }
    function chainBusy(world) {
        var hole = world.hole, r = hole.rung || 0, i, c;
        for (i = 0; i < hole.bells.length; i++) {
            c = hole.bells[i];
            if (c.mode === 'after' && !(r & (1 << i)) && (r & (1 << c.of))) return true;
        }
        return !!hole.throwers && world.dish >= 100 && !!(r & (1 << hole.throwers[world.dish - 100].after));
    }
    // A turntable waiting for its row stands still until then.
    function turning(hole, pad) {
        return pad.turn && (pad.turn.after === undefined || !!((hole.rung || 0) & (1 << pad.turn.after)));
    }
    // The bell this hole has to have rung next (`needs`, in order), or null.
    function bellDue(hole) {
        var n = hole && hole.bells && hole.needs, i;
        if (n && hole.anyBell && hole.rung) return null;     // one was enough
        for (i = 0; n && i < n.length; i++) if (!((hole.rung || 0) & (1 << n[i]))) return hole.bells[n[i]];
        return null;
    }
    /* The hole as the caddie should see it: with a bell still to ring, the
       bell is the cup. It is solid, so nothing drops there. */
    function bellGoal(hole) {
        var b = bellDue(hole);
        if (!b) return hole;
        if (!hole._bellGoal) {
            Object.defineProperty(hole, '_bellGoal', { value: Object.assign({}, hole, { cup: { x: b.x, y: b.y, z: b.z } }) });
        }
        return hole._bellGoal;
    }

    /* ── walls: boxes that may slide or spin ────────────────────────────── */

    /* A wall is authored as an unrotated footprint (min corner + size) plus a
       base and a height, so a course reads like the 2D one. `yaw` rotates it
       about its own centre, `move` slides it on a sine, `spin` turns it. The
       renderer calls this same function for the mesh transform, so a blade the
       player sees and the blade the ball hits cannot drift apart. */
    /* Where along its run a train is, from -amp to +amp: `phase` is a
       distance (units) along the run, not an angle. */
    function runOffset(m, t) {
        var span = 2 * m.amp, u = (t * m.speed + (m.phase || 0)) % span;
        if (u < 0) u += span;
        return u - m.amp;
    }

    /* How long a moving wall takes to come back to where it was. */
    function movePeriod(m) {
        return m.run ? 2 * Math.abs(m.amp) / Math.abs(m.speed) : 2 * Math.PI / Math.abs(m.speed);
    }

    /* A ferry's run (`move.dwell`): `amp` either side of the middle like a
       slide, but it lies still for `dwell` of its round at each end and eases
       in and out of the crossing. It starts a round at the near end, about to
       lie there. */
    var _ferry = { o: 0, v: 0 };
    function ferryAt(m, t, out) {
        var u = (t * m.speed + (m.phase || 0)) / (2 * Math.PI), go = 0.5 - m.dwell, back, k;
        u -= Math.floor(u);
        back = u >= 0.5;
        k = Math.max(0, ((back ? u - 0.5 : u) - m.dwell) / go);
        out.o = (back ? 1 : -1) * m.amp * (1 - 2 * k * k * (3 - 2 * k));
        out.v = (back ? -1 : 1) * m.amp * 12 * k * (1 - k) / go * m.speed / (2 * Math.PI);
        return out;
    }

    /* A river (`pad.river`, courses.river): a road of water that carries the
       ball along it. Which way the water goes at (x, z), written into
       `_flow`: along the road at `v`, and round each island in it the way
       water goes round a post (the flow round a cylinder), so a ball keeps
       to the side it came in on and an island parts two that were a hand
       apart. Dead water, in front of an island or behind one, still drifts
       off to a side: nothing waits there for ever. */
    var RIVER = { grip: 10, dead: 0.6 }, _flow = { x: 0, z: 0 };
    function flowAt(pad, x, z) {
        var L = pad.lane, R = pad.river, i, g, px, pz, d, t, ux = 0, uz = 1, best = Infinity, off, fx, fz, k, c, q, ix = 0, iz = 0;
        for (i = 0; i < L.segs.length; i++) {
            g = L.segs[i];
            if (g.R) {
                px = x - g.cx; pz = z - g.cz; d = Math.sqrt(px * px + pz * pz) || 1;
                t = Math.atan2(pz, px) - g.a0;
                t -= 2 * Math.PI * Math.round(t / (2 * Math.PI));
                t = g.sweep > 0 ? Math.max(0, t - g.sweep, -t) : Math.max(0, t, g.sweep - t);
                off = Math.abs(d - g.R) + t * g.R;
                if (off < best) { best = off; k = g.sweep > 0 ? 1 : -1; ux = -pz / d * k; uz = px / d * k; ix = -px / (d * d); iz = -pz / (d * d); }
            } else {
                px = x - g.x0; pz = z - g.z0; t = px * g.ux + pz * g.uz;
                off = Math.abs(px * g.uz - pz * g.ux) + Math.max(0, -t, t - g.len);
                if (off < best) { best = off; ux = g.ux; uz = g.uz; ix = iz = 0; }
            }
        }
        fx = ux; fz = uz;
        for (i = 0; i < R.isles.length; i++) {
            c = R.isles[i];
            px = x - c.x; pz = z - c.z; q = Math.max(px * px + pz * pz, c.r * c.r);
            k = c.r * c.r / q; d = 2 * (px * ux + pz * uz) / q;
            fx += k * (ux - d * px); fz += k * (uz - d * pz);
        }
        d = Math.sqrt(fx * fx + fz * fz);
        if (d < RIVER.dead) { fx += uz * RIVER.dead; fz -= ux * RIVER.dead; }
        // Round a bend it presses inwards as much as the ball would run wide.
        _flow.x = (fx + ix * R.v / RIVER.grip) * R.v; _flow.z = (fz + iz * R.v / RIVER.grip) * R.v;
        return _flow;
    }

    /* A beach (`pad.surf`, courses.beach): one wave after another runs up it
       along +z at `v`, a new one every `every` seconds from `from`, and dies
       at `to`. This is where the crest of the last one is, and null between
       one wave's end and the next one's start. */
    function crestAt(s, t) {
        var u = t + (s.phase || 0);
        u -= Math.floor(u / s.every) * s.every;
        var z = s.from + s.v * u;
        return z > s.to ? null : z;
    }
    /* What it does to a ball: anything on the face of the wave or just behind
       the crest is brought up to the wave's own speed and carried along. A
       ball going faster than that runs out ahead of it. */
    var SURF = { face: 0.7, back: 1.3, grip: 9 };
    function ridden(pad, b, t) {
        var c = crestAt(pad.surf, t);
        return c !== null && b.z < c + SURF.face && b.z > c - SURF.back;
    }

    /* A rocket on its pad (portals.js → The Countdown, `wall.launch`): how far
       from standing it is, up or down, `T` seconds round. It stands, lifts off
       and is gone, and the next comes up out of the pad. render-remix.js draws
       it from the same sum. */
    var LAUNCH = { T: 20, go: 11, away: 5, up: 3, pit: 13 };
    function launchAt(phase, t) {
        var u = ((t + phase) % LAUNCH.T + LAUNCH.T) % LAUNCH.T, s = u - LAUNCH.go;
        if (s <= 0) return 0;
        if (s < LAUNCH.away) return 0.9 * Math.pow(s, 2.6);
        s = Math.min(1, (LAUNCH.T - u) / LAUNCH.up);
        return -LAUNCH.pit * s * s * (3 - 2 * s);
    }

    function wallBox(w, t, out) {
        var cx = w.x + w.w / 2, cz = w.z + w.d / 2;
        var yaw = w.yaw || 0;
        var vx = 0, vz = 0, spin = 0;

        if (w.move) {
            var o, v;
            if (w.move.run) {
                /* A train: one way at a steady `speed` (units a second, signed)
                   over a run `amp` either side of its middle, and back to the
                   far end the moment it reaches the near one — a belt of track
                   rather than a shuttle. The jump is made off the hole, where
                   the run's ends are, and the renderer fades a car out there. */
                o = runOffset(w.move, t);
                v = w.move.speed;
            } else if (w.move.dwell) {
                ferryAt(w.move, t, _ferry);
                o = _ferry.o;
                v = _ferry.v;
            } else {
                o = Math.sin(t * w.move.speed + (w.move.phase || 0)) * w.move.amp;
                v = Math.cos(t * w.move.speed + (w.move.phase || 0)) * w.move.amp * w.move.speed;
            }
            if (w.move.axis === 'z') { cz += o; vz = v; } else { cx += o; vx = v; }
        }
        if (w.spin) {
            spin = w.spin;
            yaw += w.spin * t;
        }
        /* A flipper: a bat that sweeps between two angles instead of going
           round. It is the third way a wall is allowed to move and the first
           one with a *rest*, which is the whole of why it plays differently
           from a blade — a spinner is always coming round again and the shot
           is a gap in a cycle, a flipper stops at each end and the shot is a
           moment. Eased at both ends by the cosine, because a bat that
           reversed at full speed would be a bat that teleports.

           `spin` is set to the angular rate rather than to zero, so the solver
           gives the ball the same shove off a moving flipper as it does off a
           blade (wallPointVelocity). A bat that swept through the ball without
           hitting it would look exactly like this and play like a wall. */
        if (w.swing) {
            var sw = w.swing, rate;
            var ph = t * sw.speed + (sw.phase || 0);
            if (sw.tap) {
                tapAt(sw.tap, t, SNAP);
                yaw += sw.from + (sw.to - sw.from) * SNAP.p;
                rate = (sw.to - sw.from) * SNAP.dp;
            } else if (sw.snap) {
                snapAt(sw.snap, ph, SNAP);
                yaw += sw.from + (sw.to - sw.from) * SNAP.p;
                rate = (sw.to - sw.from) * SNAP.dp * sw.speed;
            } else {
                var half = (sw.to - sw.from) / 2;
                rate = half * Math.sin(ph) * sw.speed;
                yaw += sw.from + half * (1 - Math.cos(ph));
            }
            spin += rate;
            /* A hinged one (courses.flipper with `hinge`) turns about one end,
               the way a real flipper does, so its middle goes round the hinge
               at `reach` along the bat — and a middle that moves has a
               velocity, which is what makes wallPointVelocity's rigid turn
               about the middle the same turn about the hinge. */
            if (sw.hinge) {
                cx = sw.hinge.x + Math.cos(yaw) * sw.reach;
                cz = sw.hinge.z - Math.sin(yaw) * sw.reach;
                vx += rate * (cz - sw.hinge.z);
                vz -= rate * (cx - sw.hinge.x);
            }
        }
        /* An orbit (courses.dial): the wall goes round a point at `w`
           radians a second, turning as it goes so it keeps the same face to
           the middle — a piece of a ring that rotates. Its middle has the
           velocity ω × r, as a hinged bat's does, so the ring carries a ball
           it meets on its face round with it. */
        if (w.orbit) {
            var ob = w.orbit, oa = ob.w * t + (ob.phase || 0);
            var oc = Math.cos(oa), os = Math.sin(oa), rx = cx - ob.x, rz = cz - ob.z;
            // A positive turn goes as yaw does: (x, z) → (x cos + z sin, z cos − x sin).
            cx = ob.x + rx * oc + rz * os;
            cz = ob.z - rx * os + rz * oc;
            yaw += oa;
            spin += ob.w;
            vx += ob.w * (cz - ob.z);
            vz -= ob.w * (cx - ob.x);
        }
        // `out` lets a caller reuse one object rather than allocate per call —
        // the solver across thousands of substeps, the renderer once per mover
        // per frame. Omitting it is for the one-off: a test, an inspector.
        var B = out || {};
        B.cx = cx; B.cz = cz;
        B.hw = w.w / 2; B.hd = w.d / 2;
        B.yaw = yaw; B.spin = spin;
        B.vx = vx; B.vz = vz;
        B.base = (w.base || 0) + (w.launch ? launchAt(w.launch.phase, t) : 0);
        B.top = B.base + w.h;
        B.src = w;
        if (w.sails) millSail(w.sails, t, B);
        return B;
    }

    /* A flipper that fires (courses.flipper with `snap`): the way a real one
       moves, which is not a sine. It lies at rest most of the beat, comes up
       through its whole arc in a sliver of it at a constant rate — the punch,
       and the only part of the beat with any pace in it — holds at the top,
       and falls back eased. A ball the bat meets on the way up leaves with
       the bat's own speed at that point added (wallPointVelocity), which at
       the tip is several times a putt's; one that meets it at rest or held
       is turned the way a rail turns it.

       `up`, `hold` and `down` are shares of the beat (one turn of phase);
       what is left over is rest. `p` is the share of the arc, `dp` its rate
       per radian of phase. */
    var SNAP = { p: 0, dp: 0 };
    function snapAt(s, ph, out) {
        var f = ph / (2 * Math.PI);
        f -= Math.floor(f);
        if (f < s.up) {
            out.p = f / s.up; out.dp = 1 / s.up;
        } else if (f < s.up + s.hold) {
            out.p = 1; out.dp = 0;
        } else if (f < s.up + s.hold + s.down) {
            var u = (f - s.up - s.hold) / s.down;
            out.p = (1 + Math.cos(Math.PI * u)) / 2;
            out.dp = -Math.PI * Math.sin(Math.PI * u) / (2 * s.down);
        } else {
            out.p = 0; out.dp = 0;
        }
        out.dp /= 2 * Math.PI;
        return out;
    }

    /* A flipper the player fires (courses.flipper with `tap`; hole.taps lists
       them). It lies at rest until the screen is tapped, and then goes up,
       holds and falls back in the seconds `up`, `hold` and `down` say.
       `world.flipAt` is when that was. The bats are shared by every world on
       the hole, so each sets them to its own tap before it reads them, as the
       rafts do. */
    function tapAt(s, t, out) {
        var u = s.at === null ? Infinity : t - s.at;
        out.p = out.dp = 0;
        if (u < 0) return out;
        if (u < s.up) { out.p = u / s.up; out.dp = 1 / s.up; }
        else if (u < s.up + s.hold) out.p = 1;
        else if (u < s.up + s.hold + s.down) {
            u = (u - s.up - s.hold) / s.down;
            out.p = (1 + Math.cos(Math.PI * u)) / 2;
            out.dp = -Math.PI * Math.sin(Math.PI * u) / (2 * s.down);
        }
        return out;
    }
    function poseBats(world) {
        var taps = world.hole.taps, i, at = world.flipAt === undefined ? null : world.flipAt;
        for (i = 0; i < taps.length; i++) taps[i].swing.tap.at = at;
    }
    // Fire them, if they are down. True if they fired.
    function flip(world) {
        var taps = world.hole.taps, q = world.aboard;
        if (world.hole.cannon) {
            if (!q || q.t < CANNON.least || world.flipAt !== null) return false;
            world.flipAt = world.time;
            return true;
        }
        if (!taps || !world.moving) return false;
        var s = taps[0].swing.tap;
        if (world.flipAt !== null && world.flipAt !== undefined && world.time - world.flipAt < s.up + s.hold + s.down) return false;
        world.flipAt = world.time;
        world.flips = (world.flips || 0) + 1;
        return true;
    }
    /* Nobody taps for the bot, the lab or the demo, so there the bats fire by
       themselves (`world.autoFlip`, which game.js turns off for a player): as
       the ball lies on a bat, `autoFlip` of the way out from the hinge. */
    function autoFlip(world) {
        var taps = world.hole.taps, b = world.ball, i, sw, yaw, dx, dz, along, off, len;
        for (i = 0; i < taps.length; i++) {
            sw = taps[i].swing;
            yaw = (taps[i].yaw || 0) + sw.from;
            dx = b.x - sw.hinge.x; dz = b.z - sw.hinge.z;
            len = 2 * sw.reach;
            along = (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / len;
            off = Math.abs(dx * Math.sin(yaw) + dz * Math.cos(yaw));
            if (along > world.autoFlip && along < 1.1 && off < taps[i].d / 2 + G3.ballR(world.hole) + 0.12) { flip(world); return; }
        }
    }

    /* Whether a ball at (x, z) is somewhere a firing bat will sweep. A ball
       that comes to a stop there is not at rest, because the bat is about to
       hit it: the shot carries on until it does (substep's rest test), the way
       a ball that rolls down on to a real flipper is flipped rather than left
       lying in its path to be swept through. The arc is tried at eight angles
       past rest, which at a radian's arc is a sixth of a unit at the tip —
       inside the ball's own width. */
    var SWEEP = { cx: 0, cz: 0, hw: 0, hd: 0, yaw: 0 };
    function inSweep(hole, x, z) {
        if (!wallCache(hole).hasSweep) return false;
        var walls = hole.walls, i, k, w, sw, yaw;
        for (i = 0; i < walls.length; i++) {
            w = walls[i]; sw = w.swing;
            if (!sw || !sw.snap || !sw.hinge) continue;
            SWEEP.hw = w.w / 2; SWEEP.hd = w.d / 2;
            for (k = 1; k <= 8; k++) {
                yaw = (w.yaw || 0) + sw.from + (sw.to - sw.from) * k / 8;
                SWEEP.yaw = yaw;
                SWEEP.cx = sw.hinge.x + Math.cos(yaw) * sw.reach;
                SWEEP.cz = sw.hinge.z - Math.sin(yaw) * sw.reach;
                if (circleBox(x, z, G3.ballR(hole), SWEEP)) return true;
            }
        }
        return false;
    }

    /* Whether a ball at (x, z) lies in the band a turning ring's walls sweep
       (courses.dial). A ring has a door in it, and a ball that stops in the
       doorway is in the way of the wall coming round behind the door: it is
       not at rest until the wall has pushed it into the room either side. */
    function inOrbit(hole, x, z) {
        if (!wallCache(hole).hasOrbit) return false;
        var walls = hole.walls, i, w, o, dx, dz, br = G3.ballR(hole);
        for (i = 0; i < walls.length; i++) {
            w = walls[i]; o = w.orbit;
            if (!o || o.air) continue;      // (a whale goes by overhead)
            dx = x - o.x; dz = z - o.z;
            if (Math.abs(Math.sqrt(dx * dx + dz * dz) - o.r) < w.d / 2 + br) return true;
        }
        return false;
    }

    /* A windmill's sails: the fourth way a wall moves, and the first that
       turns in the *upright* plane. Four sails go round a hub in front of the
       mill door, and only one of them can ever reach the ground — the one
       nearest pointing straight down — so the box the ball meets is the foot
       of that one sail: a sail's width across, centred on its tip, starting
       at the tip and reaching a unit up. Which sail it is changes every
       quarter turn; the box does not care which.

       θ is the turn off straight down, and the renderer turns its sails by
       the same θ about the hub (render.addSails), so the tip the eye follows
       is the tip the ball meets. When that sail is down in front of the door
       the door is shut; a quarter turn later it is a gap between two sails
       with daylight under both. `vx` is the tip's own speed across the door,
       so a sail that comes down on a ball shoves it the way the sail is
       going, as a blade would. */
    function millSail(sl, t, B) {
        var q = Math.PI / 2, th = t * sl.speed + (sl.phase || 0);
        var phi = th - q * Math.round(th / q);
        B.cx = sl.hx + sl.len * Math.sin(phi);
        B.vx = sl.len * Math.cos(phi) * sl.speed;
        B.hw = sl.width / 2;
        B.yaw = 0; B.spin = 0;
        B.base = sl.hy - sl.len * Math.cos(phi);
        B.top = B.base + 1;
    }

    /* The sails of a full-sized mill (courses.gristmill), which a ball meets
       in the air: any of the four, anywhere along its length. The arm at
       angle θ off straight down lies along (sin θ, −cos θ), as the renderer
       turns it. A ball that hits one loses most of its pace, comes back off
       the side it came from and takes the sail's own motion there with it. */
    function airSail(sl, w, t, b, br, events) {
        var hz = w.z + w.d / 2, dz = b.z - hz, dx = b.x - sl.hx, dy = b.y - sl.hy, reach = w.d / 2 + br;
        if (Math.abs(dz) >= reach || dx * dx + dy * dy > (sl.len + br) * (sl.len + br)) return;
        for (var k = 0; k < 4; k++) {
            var th = t * sl.speed + (sl.phase || 0) + k * Math.PI / 2, s = Math.sin(th), c = Math.cos(th);
            var along = dx * s - dy * c;
            if (along < 0.2 * sl.len || Math.abs(dx * c + dy * s) > sl.width / 2 + br) continue;
            var side = Math.abs(b.vz) > 0.05 ? (b.vz > 0 ? -1 : 1) : (dz < 0 ? -1 : 1);
            b.z = hz + side * reach;
            b.vz = side * Math.abs(b.vz) * 0.22;
            b.vx = b.vx * 0.4 + sl.speed * along * c;
            b.vy = b.vy * 0.4 + sl.speed * along * s;
            events.bounce = events.struck = true;
            return;
        }
    }

    /* Circle vs (possibly rotated) box, in the xz plane. Returns the outward
       normal in world space and the penetration depth, or null.

       The degenerate case matters: if the ball's centre has ended up inside
       the box — a spinning blade can sweep over a resting ball — there is no
       closest-point direction to use, so it escapes through the nearest face
       instead. Without that branch the ball sticks inside the wall and the
       reflection flips sign every step. */
    function circleBox(px, pz, r, B) {
        var s = Math.sin(B.yaw), c = Math.cos(B.yaw);
        var rx = px - B.cx, rz = pz - B.cz;
        // Inverse of THREE's Y rotation, so `yaw` means the same thing to the
        // physics and to the mesh.
        var lx = rx * c - rz * s;
        var lz = rx * s + rz * c;

        var qx = Math.max(-B.hw, Math.min(lx, B.hw));
        var qz = Math.max(-B.hd, Math.min(lz, B.hd));
        var dx = lx - qx, dz = lz - qz;
        var d2 = dx * dx + dz * dz;
        var nlx, nlz, depth;

        if (d2 > r * r) return null;

        if (d2 > 1e-12) {
            var d = Math.sqrt(d2);
            nlx = dx / d; nlz = dz / d;
            depth = r - d;
        } else {
            var left = lx + B.hw, right = B.hw - lx;
            var back = lz + B.hd, front = B.hd - lz;
            var m = Math.min(left, right, back, front);
            if (m === left) { nlx = -1; nlz = 0; depth = left + r; }
            else if (m === right) { nlx = 1; nlz = 0; depth = right + r; }
            else if (m === back) { nlx = 0; nlz = -1; depth = back + r; }
            else { nlx = 0; nlz = 1; depth = front + r; }
        }

        // Back to world: the forward rotation.
        return {
            nx: nlx * c + nlz * s,
            nz: -nlx * s + nlz * c,
            depth: depth,
            // Contact point, needed for the surface velocity of a spinner.
            cx: B.cx + (qx * c + qz * s),
            cz: B.cz + (-qx * s + qz * c)
        };
    }

    /* Velocity of the wall's surface at a contact point: its slide velocity
       plus ω × r for the spin. This is what lets a windmill blade knock a
       resting ball along instead of pinning it against the floor. */
    function wallPointVelocity(B, x, z) {
        var rx = x - B.cx, rz = z - B.cz;
        return { x: B.vx + B.spin * rz, z: B.vz - B.spin * rx };
    }

    /* ── world ──────────────────────────────────────────────────────────── */

    function ballTop(hole, x, z) {
        var s = surfaceTop(hole, x, z);
        return (s ? s.y : 0) + G3.ballR(hole);
    }

    function createWorld(hole, from, time) {
        if (hole.rafts) poseRafts({ hole: hole, time: 0, rocks: null });    // as another world left them
        if (hole.hours) poseCup({ hole: hole, time: time || 0, cupAt: null });
        if (hole.taps) poseBats({ hole: hole, flipAt: null });
        var y = from.y !== undefined ? from.y : ballTop(hole, from.x, from.z);
        return {
            hole: hole,
            ball: { x: from.x, y: y, z: from.z, vx: 0, vy: 0, vz: 0 },
            origin: { x: from.x, y: y, z: from.z },  // where this shot was played from
            time: time || 0,
            pinStart: 0, pinLift: 0,
            grounded: true,
            moving: false,
            spin: 0,            // sidespin, signed; bends the ball in flight only
            slowFor: 0,
            sunk: false,
            splash: false,
            burnt: false,       // the splash was lava
            out: false,
            sprung: 0,          // springs fired this shot; each is worth less
            boosted: 0,         // speed tiles fired this shot
            boostOn: null,      // the speed tile the ball is on, if any
            split: 0,           // three balls this stroke, and the other two: see "multiball"
            twins: null,
            waits: false,
            litAt: null,        // when the lighthouse's lamp came on
            flipAt: null,       // when the flippers were last tapped
            autoFlip: 0.45,     // …and where they fire by themselves: see `autoFlip`
            lean: null,         // how a labyrinth's board leans, and who leans it: see "a tilting board"
            want: null,
            autoLean: true,
            steer: null,
            afloat: false,      // in a river's water: see `flowAt`
            broom: null,        // how hard the ice is being swept, and who sweeps it: see "sweeping"
            autoSweep: true,
            rocks: null,        // the rafts the ball has set rocking: see "a raft"
            loose: hole.loose ? hole.loose.map(looseCopy) : null,   // see "loose balls"
            cupAt: null,        // where a cup that moves was as the ball went in: see "the hour cup"
            looseLive: false,   // one of them is rolling
            warpFor: 0,         // seconds before a mouth will swallow again
            warping: null,      // inside a pipe: see "the wormhole"
            ride: null,         // on a loop: { loop, frame, th, v, base }
            fall: null,         // off the top of one, and inside it
            loopFor: 0,         // seconds before a loop will take the ball again
            holed: false,       // been on the floor of the cup, and cannot get out
            whirl: null,        // the ball's spin while it is at the cup
            cupAge: 0,          // how long it has rattled in there, see cupContact
            overCup: false,     // has the ball been over the mouth? see cupContact
            rungAt: null,       // when each bell was last rung: see "bells"
            shutAt: null        // …and when a timed one gives out
        };
    }

    function cloneWorld(w) {
        var b = w.ball;
        return {
            hole: w.hole,
            ball: { x: b.x, y: b.y, z: b.z, vx: b.vx, vy: b.vy, vz: b.vz, bite: b.bite || 0 },
            origin: { x: w.origin.x, y: w.origin.y, z: w.origin.z },
            time: w.time,
            pinStart: w.pinStart, pinLift: w.pinLift,
            grounded: w.grounded,
            spin: w.spin || 0,
            lift: w.lift || 0,
            air: w.air || 0,
            inAir: !!w.inAir,
            cd: w.cd || 0,
            windX: w.windX || 0,
            windZ: w.windZ || 0,
            slowFor: w.slowFor,
            moving: w.moving,
            sunk: w.sunk,
            splash: w.splash,
            burnt: !!w.burnt,
            out: w.out,
            sprung: w.sprung || 0,
            split: w.split || 0,
            twins: w.twins ? w.twins.map(cloneWorld) : null,
            waits: !!w.waits,
            flipAt: w.flipAt === undefined ? null : w.flipAt,
            autoFlip: w.autoFlip,
            lean: w.lean ? { x: w.lean.x, z: w.lean.z } : null,
            want: w.want ? { x: w.want.x, z: w.want.z } : null,
            autoLean: w.autoLean,
            steer: w.steer ? { leg: w.steer.leg, at: w.steer.at, x: w.steer.x, z: w.steer.z } : null,
            afloat: !!w.afloat,
            broom: w.broom ? { k: w.broom.k, side: w.broom.side } : null,
            autoSweep: w.autoSweep,
            rocks: w.rocks ? w.rocks.slice() : null,
            saw: w.saw ? { k: w.saw.k, v: w.saw.v } : null,
            loose: w.loose ? w.loose.map(looseCopy) : null,
            cupAt: w.cupAt === undefined ? null : w.cupAt,
            smashAt: w.smashAt,
            looseLive: !!w.looseLive,
            warpFor: w.warpFor || 0,
            warping: cloneWarp(w.warping),
            ride: w.ride ? { loop: w.ride.loop, frame: w.ride.frame, th: w.ride.th,
                v: w.ride.v, base: w.ride.base } : null,
            loopFor: w.loopFor || 0,
            loopLast: w.loopLast || null,
            fall: w.fall,
            age: w.age || 0,
            brushed: w.brushed ? w.brushed.slice() : null,
            holed: !!w.holed,
            whirl: w.whirl ? { x: w.whirl.x, y: w.whirl.y, z: w.whirl.z } : null,
            cupAge: w.cupAge || 0,
            overCup: w.overCup,
            rungAt: w.rungAt ? w.rungAt.slice() : null,
            shutAt: w.shutAt ? w.shutAt.slice() : null,
            links: w.links ? w.links.slice() : null,
            dish: w.dish,
            dishFor: w.dishFor || 0
        };
    }

    /* Aim is a compass yaw in the xz plane; loft lifts the shot out of it.
       A lofted ball leaves the ground immediately, which is the whole point —
       it is how you carry a rail, a bunker or a pond instead of going round.

       `bite` is backspin, and it is the third number a shot has ever carried.
       It is the fraction of the ball's *ground* speed that the first landing
       takes away, spent once and gone — which is what backspin does and, more
       to the point, the only property that separates two clubs of the same
       loft and the same power. The simulation still does not hear the word
       "club": it is handed an angle, a speed and now a number for how much the
       first bounce costs. config.js decides which club supplies which. */
    /* ── the flight ─────────────────────────────────────────────────────

       A struck ball with backspin on it is lifted, square to the way it is
       going, and the spin wears off as it flies (CONFIG.AIR_*). That is the
       whole of the model and it is enough: lift does no work, so the ball
       lands at the pace a plain arc would have given it, and the run after
       it is the run the turf is tuned for — but it comes off the face low,
       climbs, hangs past halfway and falls more steeply than it rose, which
       is the shape a drive has and a parabola never does.

       How hard a launch is lifted depends on its loft (`liftFor`,
       CONFIG.AIR_LIFT, read between the bag's own lofts): every face spins
       the ball, so the wedges climb on their spin the way the irons do
       rather than flying a plain arc. `hole` is taken for the day a course
       wants its own air; nothing reads it yet. */
    function liftFor(hole, loft) {
        var t = C.AIR_LIFT, deg = loft * 180 / Math.PI, i, a, b;
        if (!(loft > 0)) return 0;
        if (deg <= t[0][0]) return t[0][1];
        for (i = 1; i < t.length; i++) {
            a = t[i - 1]; b = t[i];
            if (deg <= b[0]) return a[1] + (b[1] - a[1]) * (deg - a[0]) / (b[0] - a[0]);
        }
        return t[t.length - 1][1];
    }

    function flies(hole, loft) {
        return liftFor(hole, loft) > 0;
    }

    /* ── the long game's air (CONFIG.AIR) ─────────────────────────────

       On a long hole a lofted ball flies through real air at LONG_M metres
       to the unit: the earth's gravity, drag as the square of the speed, and
       backspin's lift square to the way it is going, also as the square of
       the speed. The ball comes off the face fast and low, climbs on its
       spin, is slowed by the air through the top, and falls steeper and much
       slower than it rose — the flight the long game never had. */
    function airOf(hole, loft) {
        var real = G3.realHole && G3.realHole(hole) && C.AIR.REAL;
        var t = real ? C.AIR.REAL : C.AIR.CLUBS, deg = loft * 180 / Math.PI, i, a, b, u;
        if (deg <= t[0].deg) return t[0];
        for (i = 1; i < t.length; i++) {
            a = t[i - 1]; b = t[i];
            if (deg <= b.deg) {
                u = (deg - a.deg) / (b.deg - a.deg);
                return { deg: deg, v: a.v + (b.v - a.v) * u, cl: a.cl + (b.cl - a.cl) * u,
                         launch: a.launch === undefined ? undefined : a.launch + (b.launch - a.launch) * u,
                         cd: a.cd === undefined ? undefined : a.cd + (b.cd - a.cd) * u,
                         p0: a.p0 === undefined ? undefined : a.p0 + (b.p0 - a.p0) * u };
            }
        }
        return t[t.length - 1];
    }
    /* The angle the ball leaves the face at. Everywhere but Home Turf it is
       the club's loft, as it always was. On a real course it is the launch a
       real swing gets out of that loft (AIR.REAL: about half a wedge's loft,
       a little over a driver's), so the flight is a real club's flight and
       the loft is only what the bag says on the label. */
    function launchOf(hole, loft) {
        if (!airy(hole, loft)) return loft;
        var a = airOf(hole, loft);
        return a.launch === undefined ? loft : a.launch * Math.PI / 180;
    }
    /* The lift a strike of this power carries. A real course's lift falls off
       as the swing gets quicker (AIR.REAL_LIFT: the club's `cl` is for a
       strike of its `p0`, and goes as (p0 / power) to that power): a faster
       swing spins the ball less for its speed, so the scratch bag climbs
       higher than the bogey one but does not balloon. Everywhere else, `cl`. */
    function liftOf(a, power) {
        if (!a.p0 || !(power > 0)) return a.cl;
        return a.cl * Math.pow(a.p0 / power, C.AIR.REAL_LIFT || 0);
    }
    // Does a shot of this loft fly the long game's air on this hole?
    function airy(hole, loft) {
        return loft > 0 && G3.longHole(hole);
    }
    /* How much faster than real time the air is flown (AIR.PACE): a flight
       played PACE times over keeps its shape exactly if gravity goes as
       PACE², the launch as PACE and the spin's wear as PACE — the drag and
       the lift, as the square of the speed, look after themselves. */
    function airPace() {
        var A = C.AIR;
        return A.PACE > 0 ? A.PACE : Math.sqrt(C.GRAVITY * C.LONG_M / A.G);
    }
    // The air's gravity, in units per second squared.
    /* …times the hole's own gravity, since long holes in a world fly this
       air too (G3.longHole): the Cloud Kingdom's 0.7 is a floatier drive. */
    function airGrav(hole) { var s = airPace(); return C.AIR.G / C.LONG_M * s * s * (hole && hole.gravity ? hole.gravity : 1); }
    /* One step of the air: drag and lift, as accelerations on the velocity
       as it was, then the spin wears off. Gravity is the caller's. */
    function airStep(b, world, dt) {
        var A = C.AIR, k = A.K * C.LONG_M;
        /* The air may be moving (Home Turf's wind, set at the strike): drag
           acts on how fast the ball goes through it. Lift stays with the
           speed over the ground: read through the wind as well, a tailwind
           took so much of a driver's lift that it carried shorter. */
        var vx = b.vx, vy = b.vy, vz = b.vz;
        var v = Math.sqrt(vx * vx + vy * vy + vz * vz);
        if (v < 1e-6) return;
        var h = Math.sqrt(vx * vx + vz * vz), lf = k * world.air * v * dt;
        var ax = vx - (world.windX || 0), az = vz - (world.windZ || 0);
        var dr = k * (world.cd || A.CD) * (ax === vx && az === vz ? v : Math.sqrt(ax * ax + vy * vy + az * az)) * dt;
        b.vx -= dr * ax; b.vy -= dr * vy; b.vz -= dr * az;
        // Lift: square to the velocity in its own upright plane, (−vy·ĥ, |h|).
        if (h > 1e-6) {
            b.vy += lf * h;
            b.vx -= lf * vy * vx / h;
            b.vz -= lf * vy * vz / h;
        }
        world.air *= Math.exp(-A.SPIN * airPace() * dt);
    }
    /* What a shape's bend is spread over, for swing.js: the seconds a
       plain flight is up, where sidespin turns the ball at a steady rate.
       In the long game's air the turn goes with the speed as well
       (`substep`: Magnus, as the square of it), so it is steady per unit of
       ground instead, and this is the ground covered over AIR.VREF — which
       is what keeps a draw's start line the line it lands back on. */
    function bendTime(hole, power, loft, topped) {
        if (!airy(hole, loft)) return hangTime(hole, power, loft, topped);
        var ab = { vx: 0, vy: 0, vz: 0 }, aw = { air: liftOf(airOf(hole, loft), power) * (topped ? C.SHAPE.TOPPED_LIFT : 1), cd: airOf(hole, loft).cd };
        var sp = power * airOf(hole, loft).v * airPace(), ag = airGrav(hole), ay = 0, d = 0, at = 0, adt = C.SIM_DT / 2;
        var la = launchOf(hole, loft);
        ab.vz = Math.cos(la) * sp; ab.vy = Math.sin(la) * sp;
        while (at < 30) {
            airStep(ab, aw, adt);
            ab.vy -= ag * adt;
            ay += ab.vy * adt;
            d += ab.vz * adt;
            at += adt;
            if (ay <= 0 && ab.vy < 0) break;
        }
        return d / C.AIR.VREF;
    }

    function carryFlight(world, dt) {
        var b = world.ball;
        var h = Math.sqrt(b.vx * b.vx + b.vz * b.vz);
        var lf = world.lift * dt;
        // Square to the velocity in its own upright plane: (−vy·ĥ, |h|),
        // scaled by the speed it already carries. Both components come off
        // the velocity as it was.
        if (h > 1e-4) {
            var k = 1 - lf * b.vy / h;
            b.vy += lf * h;
            b.vx *= k;
            b.vz *= k;
        }
        world.lift *= Math.exp(-C.AIR_DECAY * dt);
    }

    /* How long a full flight off flat ground lasts, for the swing's shapes
       (swing.js), which bend a ball by the time it spends in the air. A
       plain arc has a formula; a lifted one is flown, on the same step. */
    function hangTime(hole, power, loft, topped) {
        if (airy(hole, loft)) {
            var ab = { vx: 0, vy: 0, vz: 0 }, aw = { air: liftOf(airOf(hole, loft), power) * (topped ? C.SHAPE.TOPPED_LIFT : 1), cd: airOf(hole, loft).cd };
            var sp = power * airOf(hole, loft).v * airPace(), ag = airGrav(hole), ay = 0, at = 0, adt = C.SIM_DT / 2;
            var la = launchOf(hole, loft);
            ab.vz = Math.cos(la) * sp; ab.vy = Math.sin(la) * sp;
            while (at < 30) {
                airStep(ab, aw, adt);
                ab.vy -= ag * adt;
                ay += ab.vy * adt;
                at += adt;
                if (ay <= 0 && ab.vy < 0) break;
            }
            return at;
        }
        var g = gravityOf(hole);
        var vy = Math.sin(loft) * power, h = Math.cos(loft) * power;
        if (!flies(hole, loft)) return 2 * vy / g;
        var lift = liftFor(hole, loft), y = 0, t = 0, dt = C.SIM_DT / 4, lf, k;
        while (t < 30) {
            lf = lift * dt;
            k = 1 - lf * vy / h;
            vy += lf * h;
            h *= k;
            lift *= Math.exp(-C.AIR_DECAY * dt);
            vy -= g * dt;
            y += vy * dt;
            t += dt;
            if (y <= 0 && vy < 0) break;
        }
        return t;
    }

    /* What a sloping lie does to a lofted shot on a long hole
       (CONFIG.SLOPE_LIE): `turn` on the yaw, downhill, and `up` on the
       launch. A level lie, a tee and a mat are nothing. Every shot comes
       through launch, so the aim line, the bot and the ball agree. */
    var _lie = { turn: 0, up: 0 };
    function lieTilt(hole, x, z, yaw, launchAngle) {
        var S = C.SLOPE_LIE, under = surfaceTop(hole, x, z);
        _lie.turn = 0; _lie.up = 0;
        if (!under || !S || S.SHARE <= 0) return _lie;
        var g = padGrad(under.pad, x, z, _slope), gx = g.x, gz = g.z;
        var steep = Math.sqrt(gx * gx + gz * gz);
        if (steep <= S.FROM) return _lie;
        // Eased in past FROM, so a green or a mown tee's fall changes nothing.
        var k = S.SHARE * (steep - S.FROM) / steep;
        var ahead = (gx * Math.sin(yaw) + gz * Math.cos(yaw)) * k;     // climbing along the aim
        var side = (gx * Math.cos(yaw) - gz * Math.sin(yaw)) * k;      // climbing towards larger yaw
        _lie.turn = Math.max(-S.MOST, Math.min(S.MOST, -side * Math.tan(launchAngle)));
        _lie.up = Math.max(-launchAngle * 0.35, Math.min(S.MOST, Math.atan(ahead)));
        return _lie;
    }

    // The turn a club of this loft would get from the ball's lie, for the HUD.
    function lieTurn(world, yaw, loft) {
        if (!airy(world.hole, loft)) return 0;
        return lieTilt(world.hole, world.ball.x, world.ball.z, yaw, launchOf(world.hole, loft)).turn;
    }

    // `topped` is a shot struck with little backspin: TOPPED_LIFT of the lift, none on a mini course.
    function launch(world, yaw, power, loft, bite, topped) {
        /* The ceiling is the longest club's ceiling, plus its overdraw, plus
           what a clean strike at the top of that overdraw is worth (deliver).
           The meter is allowed past a full swing and the gate is allowed to
           pay out on top of it, so the simulation has to be too — a clamp that
           knows about only the first two silently ate the whole of the prize
           on the one club big enough to reach it. */
        var top = (G3.realHole(world.hole) ? C.AIR.REAL_MAX : C.MAX_POWER) * (1 + C.OVERDRAW) * (1 + C.OVER_GAIN);
        var p = Math.max(0, Math.min(top, power));
        if (p < C.MIN_POWER && (p < C.REAL_PUTT.MIN_POWER || loft > 0 || !G3.realHole(world.hole))) return false;
        var l = Math.max(0, Math.min(C.MAX_LOFT, loft || 0));
        // On a long hole a lofted ball is struck into real air (CONFIG.AIR).
        var air = airy(world.hole, l) ? airOf(world.hole, l) : null;
        /* A real course's launch is read off a table that starts at the
           driver, so a topped 7 iron's few degrees came out as a drive. It is
           the club's own launch and speed there, brought down by the topping. */
        var own = air && topped && air.launch !== undefined ? Math.min(C.MAX_LOFT, l / C.SHAPE.TOPPED_LOFT) : 0;
        if (own) air = airOf(world.hole, own);
        var cl = air ? liftOf(air, p) : 0;
        if (air) p *= air.v * airPace();
        var la = own ? launchOf(world.hole, own) * C.SHAPE.TOPPED_REAL : air ? launchOf(world.hole, l) : l;
        var b = world.ball;
        if (air) {
            var tilt = lieTilt(world.hole, b.x, b.z, yaw, la);
            yaw += tilt.turn;
            la += tilt.up;
        }
        var flat = Math.cos(la) * p;
        var blow = air && G3.windOf(world.hole);
        // Metres a second into the air's own units, on its faster clock.
        world.windX = blow ? blow.x * blow.ms * C.REAL_WIND.FELT / C.LONG_M * airPace() : 0;
        world.windZ = blow ? blow.z * blow.ms * C.REAL_WIND.FELT / C.LONG_M * airPace() : 0;
        // Only a putter starts with zero loft. A chip rolling out keeps the pin.
        var cup = world.hole.cup;
        world.pinLift = 0;
        world.pinStart = !l && cup && G3.realHole(world.hole) ?
            Math.min(C.REAL_PIN.START / C.LONG_M, Math.hypot(b.x - cup.x, b.z - cup.z)) : 0;
        world.origin.x = b.x; world.origin.y = b.y; world.origin.z = b.z;
        b.vx = Math.sin(yaw) * flat;
        b.vz = Math.cos(yaw) * flat;
        b.vy = Math.sin(la) * p;
        b.bite = Math.max(0, Math.min(0.95, bite || 0));
        world.moving = true;
        world.steer = null;
        world.dish = undefined;
        world.spin = 0;
        world.splash = false;
        world.burnt = false;
        world.out = false;
        world.fell = false;
        world.overCup = world.holed = false;
        world.whirl = null;
        world.cupAge = 0;
        world.brushed = null;
        world.sprung = 0;
        world.boosted = 0;      // speed tiles fired this shot
        world.boostOn = null;
        world.split = 0;        // see "multiball"
        world.twins = null;
        world.waits = false;
        world.rocks = null;
        world.saw = null;
        world.warpFor = 0;
        world.warping = null;
        world.ride = null;
        world.aboard = null;
        world.fall = null;
        world.loopFor = 0;
        world.age = 0;
        world.firstLand = null;
        world.hopLand = null;
        world.touches = [];     // every touchdown and when, for the line drawn behind the ball
        world.carry = 0;
        world.lift = air || topped ? 0 : liftFor(world.hole, l);
        world.air = air ? cl * (topped ? C.SHAPE.TOPPED_LIFT : 1) : 0;
        // A real course's clubs carry their own drag too (AIR.REAL); 0 is CD.
        world.cd = air && air.cd !== undefined ? air.cd : 0;
        world.inAir = !!air;
        world.ranOff = false;
        if (b.vy > 0.01) world.grounded = false;
        return true;
    }

    /* ── overdraw ───────────────────────────────────────────────────────

       How far past a full swing the meter was wound, as 0 at the ceiling and 1
       at the very end of the overdraw. Everything about spray is expressed in
       this number rather than in raw power, because a putter thrashed and a
       driver thrashed are the same mistake. */
    function overdraw(power, ceiling) {
        if (!ceiling || !C.OVERDRAW) return 0;
        return Math.max(0, Math.min(1, (power / ceiling - 1) / C.OVERDRAW));
    }

    /* What the club actually delivers, given what the meter says. Below a full
       swing these are the same number and always have been. Above one the
       meter's linear reading is topped up by CONFIG.OVER_GAIN, squared in the
       overdraw so that almost all of it sits at the very end — the same place
       the spray curve puts almost all of the risk.

       Both the shot and the preview of it go through here, or the cone would
       be drawing a shorter ball than the one that gets played. */
    function deliver(power, ceiling, gain) {
        var t = overdraw(power, ceiling);
        if (!t) return power;
        var full = power * (1 + C.OVER_GAIN * t * t);
        // Real-course calibration affects only the extra pull above 100%.
        return gain === undefined ? full : ceiling + (full - ceiling) * gain;
    }

    /* What a club can deliver from where the ball lies: a bunker most of
       all, and the rough a little (below). Out of sand an iron keeps CONFIG's
       `club.sand` of its ceiling and no more: a cap rather than a scale, so a
       half swing out of a bunker is the same half swing it always was, and
       only the top of the meter is gone. A club with no `sand` — the putter,
       both wedges, anything from EXTRA_CLUBS — loses nothing, and one whose
       `sand` is 0 (the driver) cannot be played from there at all (playable).

       `kind` is the surface under the ball (surfaceUnder's pad.kind). The
       shot, its preview, the distance readout and the bot all ask here, so
       the cone never draws a shot out of a bunker that will not be played. */
    function lieCeiling(club, kind) {
        if (!club) return Infinity;
        if (kind === 'sand') return club.sand !== undefined ? club.power * club.sand : Infinity;
        /* Off the fairway — rough, or an island's beach — every lofted club
           keeps CONFIG.LIE_POWER of its swing: a small cut, so the fairway
           pays (the owner, v1.335.0). Most of what the rough costs is spin
           (LIE_SPIN). The putter rolls the ball and is never cut. */
        var k = C.LIE_POWER && C.LIE_POWER[kind];
        return k !== undefined && club.loft > 0 ? club.power * k : Infinity;
    }
    /* The lie a pad gives a ball sitting on it, as lieCeiling reads it.
       A beach is sand underfoot — it rolls and lands as sand — but it is
       not a bunker: the island holes are discs of beach with grass laid in
       them (courses → `island`), and reading the whole shore as a bunker
       took the driver away and a fifth of every iron's pace anywhere off
       the grass, so a lagoon the hole asks you to carry could not be
       carried from the beach (v1.330.2). A beach plays as rough (LIE_POWER). */
    /* What a pad plays as from a lie. `hole` is optional, and matters on
       one kind of course only: ground several holes share (Lyngvik Links,
       `hole.estate`), where the ball can come to rest on another hole's
       green. That green is not this hole's, and treating it as one handed a
       player the putter fifty units from their own cup — the bot putted to
       and fro on the second green until it gave up. Off a wrong green you
       play the whole bag, as from the fringe (real golf gives relief from a
       wrong green for the same reason). */
    function lieOf(pad, hole) {
        if (!pad) return null;
        if (hole && hole.estate && pad.kind === 'green' && hole.cup &&
            !padContains(pad, hole.cup.x, hole.cup.z)) return 'fairway';
        return pad.kind === 'sand' && pad.beach ? 'beach' : pad.kind;
    }
    function fromLie(power, club, kind) {
        return Math.min(power, lieCeiling(club, kind));
    }
    // The share of a strike's backspin (`bite`) the lie lets through.
    function lieSpin(kind) {
        var k = C.LIE_SPIN && C.LIE_SPIN[kind];
        return k === undefined ? 1 : k;
    }
    // Whether the club can be swung from this lie at all.
    function playable(club, kind) {
        return lieCeiling(club, kind) >= C.MIN_POWER;
    }

    /* How wild the shot gets, as the half-angle it can leave off line by and
       the fraction of its weight it can be out by. Nothing at or inside a full
       swing sprays at all — inside 100% the ball goes exactly where the cone
       points, which is the whole reason to stay there. Past it the two numbers
       climb on an exponential rather than in step with the meter: a curve that
       is nearly flat where the overdraw starts and near vertical where it
       ends. See CONFIG.SPRAY_*. */
    function spray(over) {
        var t = Math.max(0, Math.min(1, over || 0));
        if (t <= 0) return { yaw: 0, power: 0 };
        var k = C.SPRAY_CURVE;
        var e = (Math.exp(k * t) - 1) / (Math.exp(k) - 1);
        return { yaw: C.SPRAY_YAW * e, power: C.SPRAY_POWER * e };
    }

    /* The shot that is actually played, given the one that was asked for. Two
       draws, not one: a thrashed shot misses left-or-right and heavy-or-light
       independently, the way a real one does — pull it and catch it thin and
       you have made two mistakes, not the same mistake twice. `rand` returns
       [0, 1) and defaults to Math.random; the tests hand in something
       repeatable. Inside a full swing this returns its arguments untouched. */
    function sprayShot(yaw, power, over, rand) {
        var s = spray(over);
        if (!s.yaw && !s.power) return { yaw: yaw, power: power };
        var r = rand || Math.random;
        return {
            yaw: yaw + (r() * 2 - 1) * s.yaw,
            power: power * (1 + (r() * 2 - 1) * s.power)
        };
    }

    /* Length of a vector, by sqrt of the sum of squares rather than by
       Math.hypot — here and everywhere else in this file that sits inside the
       substep.

       They are not the same function. hypot rescales its arguments first, so
       that a vector whose components would square to infinity, or underflow to
       nothing, still comes back with the right answer; it pays for that guard
       on every call, and measured in V8 it costs some fifteen times the sqrt.
       Nothing the solver holds is anywhere near those magnitudes — a ball's
       speed is single digits and a hole is under a hundred units across — so
       the guard buys accuracy that is already there and the sqrt is exact over
       the whole range. The substep asks for this on every step and the wall
       loop asked for one per wall, which is why it was worth a third of the
       preview path. */
    function speedOf(b) { return Math.sqrt(b.vx * b.vx + b.vy * b.vy + b.vz * b.vz); }
    function groundSpeed(b) { return Math.sqrt(b.vx * b.vx + b.vz * b.vz); }

    /* ── the step ───────────────────────────────────────────────────────── */

    var SCRATCH = {};

    /* A pop bumper: the one wall that is round, and the one that hands the
       ball more than it was given.

       It was a square post for a long time — "the solver only knows boxes" —
       and it played like one: a ball that met a face came straight back, one
       that met a corner went somewhere neither of you chose, and a table of
       them was a field of little walls painted pink. A circle is the cheaper
       collider of the two (a distance and a square root, no transform), and it
       is the honest shape for the thing drawn: every point of a round post
       turns the ball by the angle it met it at, so a line at one is a line off
       it, which is what lets a bumper be aimed at rather than merely avoided.

       And it fires. The ball leaves along the normal at `give` of the speed it
       arrived with, or at `kick` if that is more (CONFIG.BUMPER), so a ball
       that reaches one at all is thrown off it at a pace of its own — and that
       pace does not care how hard the shot was, which on a hole built round a
       bumper makes the weight the bumper's business and the line yours.
       `events.bumped` names the post, so the table can light the one that
       fired (render.bumped) and the game can ring it.

       A `post` (courses.post) is the same circle with no coil in it: a rubber
       ring on a peg, which a pinball table has as many of as it has bumpers.
       It turns a ball like a bumper and gives back what a rail does, so a
       carom off one still asks how hard — which is what it is for, standing
       in front of the bumpers where a kick would make every glancing line an
       ace at any weight.

       Only a square, unturned, motionless wall of one of those two kinds is
       round: the editor lets any wall wear the kind, and a long one wearing it
       is a pink rail rather than a very wide circle. */
    function isPost(w) {
        return (w.kind === 'bumper' || w.kind === 'post' || w.kind === 'pillar' || w.kind === 'bell') &&
            w.w === w.d && !w.yaw && !w.move && !w.spin && !w.swing;
    }

    /* A tree is played round its trunk, and its trunk is round. It was the
       box `courses.tree` lays out, 0.62 a side, round a trunk drawn about 0.4
       across — so a ball bounced off the air beside the bark, and off a
       corner sticking out farther still (the owner, v1.313.0: "the hitbox is
       tight so you can play around the trees"). Now a square, still tree is
       a circle TRUNK of its half-width, the radius render.addTree draws the
       foot of the trunk at, and it gives back what a rail does: a post
       without the rubber. Real courses also model branches and softer wood. */
    var TRUNK = 0.62;
    function isTrunk(w) {
        return w.kind === 'tree' && w.w === w.d && !w.yaw && !w.move && !w.spin && !w.swing;
    }

    /* A pine this low is a young one: branches from the ground up, drawn as a
       spruce in a pine's green (render-trees.js, addTree). With a grown one's
       flat pads it was a pancake on a stick (the owner, 2026-12-29: "Some
       bushes appear a bit flat"). */
    function youngPine(w) { return !!(w.pine && w.still && w.h < 1.7); }

    // A porous crown above a bare stem. Use the same position hash and
    // proportions as addTree. The laser grid indexes a one-unit margin.
    function foliage(w) {
        if (w._foliage) return w._foliage;
        var x = w.x + w.w / 2, z = w.z + w.d / 2;
        var a = Math.sin(x * 12.9898 + z * 78.233) * 43758.5453;
        a -= Math.floor(a);
        var young = youngPine(w), pine = w.pine && !young, spruce = w.spruce || young;
        var h = w.h * (w.pine || w.spruce ? 0.95 + a * 0.25 : (1.05 + a * 0.5) * 0.78);
        var foot = h * (pine ? 0.52 - a * 0.06 : spruce ? 0.06 : w.birch ? 0.66 : 0.7);
        var half = h * (pine ? 0.24 + a * 0.045 : spruce ? 0.42 : 0.31);
        var radius = Math.min(1, Math.max(0.36, h * (pine ? 0.24 : 0.28)));
        var shape = { radius: radius, mid: foot + half, half: half,
            top: foot + 2 * half, stem: h * 0.86, seed: a };
        Object.defineProperty(w, '_foliage', { value: shape, configurable: true });
        return shape;
    }

    // Sample once per tree per shot. The closest point on the incoming
    // line selects the gap, spray of leaves or branch so replay and the
    // aiming preview agree. A thin edge is much more likely to let it by.
    function brushCrown(world, w, c, dx, dy, dz, events) {
        var x = dx / c.radius, z = dz / c.radius, y = dy / c.half;
        if (x * x + y * y + z * z >= 1) return;
        var seen = world.brushed;
        if (seen && seen.indexOf(w) >= 0) return;
        if (!seen) seen = world.brushed = [];
        seen.push(w);
        var b = world.ball, u = b.vx / c.radius, v = b.vy / c.half, s = b.vz / c.radius;
        var t = Math.max(0, -(x * u + y * v + z * s) / (u * u + v * v + s * s || 1));
        x += t * u; y += t * v; z += t * s;
        var depth = Math.sqrt(Math.max(0, 1 - x * x - y * y - z * z));
        var pick = Math.sin(c.seed * 91 + Math.floor(x * 5) * 17 + Math.floor(y * 5) * 37 + Math.floor(z * 5) * 13) * 43758.5453;
        pick -= Math.floor(pick);
        if (pick > 0.85 * depth) return;
        var snag = pick < 0.18 * depth * depth;
        var branch = !snag && pick < 0.39 * depth * depth;
        var keep = snag ? 0.13 : branch ? 0.38 : 0.88 - 0.32 * depth;
        var turn = (c.seed < 0.5 ? -1 : 1) * (branch ? 0.55 + depth * 0.42 : depth * 0.1);
        var cos = Math.cos(turn), sin = Math.sin(turn), oldX = b.vx;
        b.vx = keep * (oldX * cos - b.vz * sin);
        b.vz = keep * (oldX * sin + b.vz * cos);
        b.vy = snag ? Math.min(0, b.vy * keep) : b.vy * keep;
        b.bite *= keep;
        world.spin *= keep;
        world.air *= keep;
        if (branch) events.bounce = true;
    }

    function popBumper(b, w, dx, dz, events, br, radius, wood) {
        var rr = (radius === undefined ? w.w / 2 : radius) + br, q = dx * dx + dz * dz, d, nx, nz, vn, out;
        if (q >= rr * rr) return;
        d = Math.sqrt(q);
        if (d > 1e-9) { nx = dx / d; nz = dz / d; } else { nx = 0; nz = -1; }
        b.x = w.x + w.w / 2 + nx * rr;
        b.z = w.z + w.d / 2 + nz * rr;
        vn = b.vx * nx + b.vz * nz;
        if (vn < 0) {
            out = w.kind !== 'bumper' ? -vn * C.RESTITUTION :
                Math.max(-vn * C.BUMPER.give, C.BUMPER.kick);
            b.vx += (out - vn) * nx;
            b.vz += (out - vn) * nz;
            if (wood) {
                // Bark takes energy out of both the rebound and a glancing skim.
                b.vx *= 0.55; b.vz *= 0.55; b.vy *= 0.65;
                b.bite *= 0.45;
                wood.spin *= 0.45;
                wood.air *= 0.55;
            }
            if (w.kind === 'bell') {
                // Bronze this heavy takes the pace out of the ball, which
                // drops at its foot, unless the bell says otherwise (`give`).
                var tv = b.vx * nz - b.vz * nx, k = w.give || BELL_GIVE;
                b.vx = -vn * k * nx + tv * nz * Math.max(k, 0.5);
                b.vz = -vn * k * nz - tv * nx * Math.max(k, 0.5);
                b.bite *= 0.4;
            }
            events.bounce = true;
            if (w.kind === 'bumper') events.bumped = w;
            if (w.note && -vn > 0.3) events.chimed = w;
            if (w.bell !== undefined && -vn > 0.3) events.struckBell = w;
        }
    }

    /* ── bricks ─────────────────────────────────────────────────────────

       A wall that can be knocked through (courses.brickwork). Each brick
       costs a ball `toll`, in speed squared, so a fast ball goes through and
       is slower after it and a slow one comes back as it would off a rail. A
       ball is wider than the joint between two, so the one beside it goes
       free with it (BRICK_PAIR seconds). A brick that is down stays down for
       the rest of the hole: the world's hole becomes one without it, the way
       a bell changes the hole, and `hole.down` says which are gone. */
    var BRICK_PAIR = 0.12;
    function smash(world, w, hit, events) {
        var b = world.ball, vn = b.vx * hit.nx + b.vz * hit.nz, v2 = b.vx * b.vx + b.vz * b.vz;
        var pair = world.smashAt !== undefined && world.time - world.smashAt < BRICK_PAIR, toll = pair ? 0 : w.toll;
        if (vn >= 0 || (!pair && vn * vn < w.toll)) return false;
        var k = Math.sqrt(Math.max(0, v2 - toll) / v2), hole = world.hole;
        (events.smashed || (events.smashed = [])).push({ wall: w, vx: b.vx, vz: b.vz });
        events.bounce = true;
        b.vx *= k; b.vz *= k;
        if (!pair) world.smashAt = world.time;
        world.hole = Object.assign({}, hole, {
            walls: hole.walls.filter(function (o) { return o !== w; }),
            down: (hole.down || []).concat([w.brick])
        });
        return true;
    }

    function collideWalls(world, dt, events) {
        var b = world.ball, hole = world.hole, br = G3.ballR(hole);
        var hc = wallCache(hole);
        if (b.y - br >= hc.maxWallTop) return;
        var walls = hc.wallRows ? estateCell(hc.wallRows, b.x, b.z) : hole.walls;
        var dyn = hc.wallRows ? hc.dynWalls : EMPTY_CELL;
        var total = walls.length + dyn.length, i, w, B, hit, vn, wv, wn, dx, dz, reach;
        for (i = 0; i < total; i++) {
            w = i < walls.length ? walls[i] : dyn[i - walls.length];
            // A ball flying over a rail, or rolling under a raised beam, does
            // not touch it. Vertical overlap first: it is the cheapest test,
            // and it needs none of the trigonometry.
            var crown = hc.real && w._foliage;
            var height = b.y - (w.base || 0) - (w.launch ? launchAt(w.launch.phase, world.time) : 0);
            if (height - br >= (crown ? crown.top : w.h) || height + br <= 0) continue;
            if (crown) {
                dx = b.x - (w.x + w.w / 2); dz = b.z - (w.z + w.d / 2);
                if (Math.abs(dx) > crown.radius || Math.abs(dz) > crown.radius) continue;
                var stem = w.w / 2 * TRUNK;
                if (height < crown.stem && dx * dx + dz * dz < (stem + br) * (stem + br)) {
                    popBumper(b, w, dx, dz, events, br, stem, world);
                } else if (!world.grounded && Math.abs(height - crown.mid) < crown.half) {
                    brushCrown(world, w, crown, dx, height - crown.mid, dz, events);
                }
                continue;
            }

            /* Then the bounding-circle reject, which is what keeps a hole with
               twenty rails from costing twenty box transforms per substep —
               and it has to be read off the wall's own numbers to do that,
               because the transform *is* the expensive half. It used to be
               measured from the box wallBox had already built, so every wall
               on the hole paid the whole transform to be told it was nowhere
               near; that reject cost more than the collision it was skipping.

               The radius is the half-perimeter rather than the half-diagonal,
               which is never smaller and wants no square root — a rail, which
               is long and thin, is the shape it is tightest on, and on a post
               the slack is a few centimetres of a hole. A wall that slides
               carries its whole travel in there as well, so the circle covers
               it wherever on the stroke the clock has put it; one that turns,
               or that swings, does not move its middle at all. */
            if (w.orbit) {
                /* A ring's chord is measured where the ring has carried it.
                   Every chord of one ring turns by the same angle, so its
                   cosine and sine are worked out once per moment and kept on
                   the ring — a ring is fifty chords, and fifty transforms a
                   substep is the cost this reject is here to save. */
                var ob = w.orbit, rg = ob.ring || ob, ox = w.x + w.w / 2 - ob.x, oz = w.z + w.d / 2 - ob.z;
                if (rg.at !== world.time) {
                    var oa = ob.w * world.time + (ob.phase || 0);
                    rg.at = world.time; rg.cos = Math.cos(oa); rg.sin = Math.sin(oa);
                }
                dx = b.x - (ob.x + ox * rg.cos + oz * rg.sin);
                dz = b.z - (ob.z - ox * rg.sin + oz * rg.cos);
                reach = (w.w + w.d) / 2 + br;
            } else {
                dx = b.x - (w.x + w.w / 2); dz = b.z - (w.z + w.d / 2);
                reach = (w.w + w.d) / 2 + (w.move ? Math.abs(w.move.amp) : 0) +
                    (w.swing && w.swing.hinge ? 2 * Math.abs(w.swing.reach) : 0) + br;
            }
            if (dx * dx + dz * dz > reach * reach) continue;
            // A post is round and has a coil in it, and is no box at all.
            if (isPost(w)) { popBumper(b, w, dx, dz, events, br); continue; }
            if (isTrunk(w)) { popBumper(b, w, dx, dz, events, br, w.w / 2 * TRUNK); continue; }

            if (w.sails && w.sails.air) { airSail(w.sails, w, world.time, b, br, events); continue; }
            B = wallBox(w, world.time, SCRATCH);
            // A sail's own height is in the box rather than on the wall: the
            // wall is the whole disc the sails turn in, and the box is the one
            // sail that is down.
            if (w.sails && (b.y - br >= B.top || b.y + br <= B.base)) continue;
            hit = circleBox(b.x, b.z, br, B);
            if (!hit) continue;
            // A brick goes over too, if it is hit hard enough: see "bricks".
            if (w.toll && smash(world, w, hit, events)) continue;
            // A domino goes over, and the ball goes on.
            if (w.knock) {
                if (b.vx * hit.nx + b.vz * hit.nz < -0.25) {
                    b.vx *= w.knock; b.vz *= w.knock;
                    events.bounce = true;
                    events.struckBell = w;
                    continue;
                }
            }

            b.x += hit.nx * hit.depth;
            b.z += hit.nz * hit.depth;

            vn = b.vx * hit.nx + b.vz * hit.nz;
            /* A ferry's bow goes the way the ball on its deck is going, so
               what counts is how fast the one meets the other: a ball riding
               against it is leaning on a rail, not run into by a wall. */
            if (w.kind === 'bow') {
                vn -= B.vx * hit.nx + B.vz * hit.nz;
                if (vn < 0) {
                    b.vx -= (1 + (w.give || C.RESTITUTION)) * vn * hit.nx;
                    b.vz -= (1 + (w.give || C.RESTITUTION)) * vn * hit.nz;
                    if (vn < -0.3) events.bounce = true;
                }
                continue;
            }
            if (vn < 0) {
                /* A slingshot (courses.sling) is a rail with a kicker behind
                   its rubber: a ball that meets it at more than a crawl is
                   fired back off its face at the kicker's pace or what it
                   brought, whichever is more — the bumper's rule along a
                   line. A ball rolling along it, or leaning on it, is under
                   the trip and gets a rail. */
                var back = -vn * (w.kind === 'mirror' ? C.MIRROR : w.give || C.RESTITUTION);
                if (w.kick && -vn > C.SLING.trip) {
                    back = Math.max(-vn * C.SLING.give, w.kick === true ? C.SLING.kick : w.kick);
                    events.kicked = w;
                }
                b.vx += (back - vn) * hit.nx;
                b.vz += (back - vn) * hit.nz;
                events.bounce = true;
                if (w.bell !== undefined && -vn > 0.3) events.struckBell = w;
                // A bar with a `note` rings when it is struck, not leant on.
                if (w.note && -vn > 0.3) events.chimed = w;
            }
            wv = wallPointVelocity(B, hit.cx, hit.cz);
            wn = wv.x * hit.nx + wv.z * hit.nz;
            if (wn > 0) {
                b.vx += wv.x;
                b.vz += wv.z;
                events.bounce = true;
                events.struck = true;
            }
        }
        if (events.struckBell) {
            w = events.struckBell;
            events.struckBell = null;
            ringBell(world, w, events);
        }
    }

    /* The cup, as a solid body meeting solid things and no rules at all.

       Within reach of the hole the ball is a rigid sphere with a spin of its
       own (world.whirl, radians a second), and four things can touch it: the
       rim, the wall of the liner, its floor and the flagstick. Each touch is
       the same sum (`touch`): what comes back along the normal, and friction
       across it, which trades pace for spin and spin for pace. Everything a
       putt does at a hole falls out of that. A ball crossing the edge tips
       over it. A slow one falls against the far wall, rattles and lies on the
       floor. One that catches the side is carried round the rim and either
       runs out of pace and drops, or is let go on a new line: a lip-out. A
       fast one has hardly fallen by the far edge, and hops over it.

       "Holed" is what happened rather than a threshold: the ball has been on
       the floor of the cup and cannot climb back over the rim (`holed`), and
       it has come to rest down there (`sunk`). */

    /* One touch, along the unit normal (nx, ny, nz) towards the ball. The
       friction can at most stop the slip at the contact, which for a solid
       ball (I = 2/5 mR²) takes 2/7 of it: past that it is rolling. Below
       `soft` nothing bounces, or a ball lying on something would buzz.
       Returns how hard the ball came in. */
    function touch(b, w, nx, ny, nz, R, e, mu, soft) {
        var vn = b.vx * nx + b.vy * ny + b.vz * nz;
        if (vn >= 0) return 0;
        var j = -(1 + (vn < -soft ? e : 0)) * vn;
        // The ball's own skin at the contact: v + whirl × (-R n), less the normal part.
        var sx = b.vx - vn * nx - R * (w.y * nz - w.z * ny);
        var sy = b.vy - vn * ny - R * (w.z * nx - w.x * nz);
        var sz = b.vz - vn * nz - R * (w.x * ny - w.y * nx);
        var slip = Math.sqrt(sx * sx + sy * sy + sz * sz);
        b.vx += j * nx; b.vy += j * ny; b.vz += j * nz;
        if (slip > 1e-9) {
            var f = Math.min(mu * j, slip / 3.5) / slip, k = 2.5 * f / R;
            b.vx -= f * sx; b.vy -= f * sy; b.vz -= f * sz;
            w.x += k * (ny * sz - nz * sy);
            w.y += k * (nz * sx - nx * sz);
            w.z += k * (nx * sy - ny * sx);
        }
        return -vn;
    }

    /* The flagstick: a vertical pole stood in the middle of the cup. On a
       long hole it is there from the floor of the cup to its top, so a putt
       at the middle meets it as well as a pitch flown at the flag. A mini
       golf pin is only there below the rim: a ball that has dropped lies
       beside it, and one crossing over the hole is not stopped by it, which
       those holes are built on. A substep moves the ball at most half its
       radius (advance), so a point test cannot step through it. */
    function pinContact(world, events) {
        var b = world.ball, hole = world.hole, cup = hole.cup;
        var dx = b.x - cup.x, dz = b.z - cup.z;
        // Cheap reject before reading size getters: ball + pin radius is well under 1 unit.
        if (dx > 1 || dx < -1 || dz > 1 || dz < -1) return false;
        // Distance, not elapsed time, keeps a tap-in and a long putt in sync
        // with the ball. Hold the highest point through a lip-out or rollback.
        var start = world.pinStart;
        if (start && world.pinLift < 1) {
            var clear = Math.min(start * 0.45, C.REAL_PIN.CLEAR / C.LONG_M);
            var u = Math.min(1, (start - Math.sqrt(dx * dx + dz * dz)) / (start - clear));
            if (u > 0) world.pinLift = Math.max(world.pinLift, u * u * (3 - 2 * u));
        }
        var P = C.PIN, S = G3.sizes(hole), R = S.ballR, reach = R + (S.pinFootR || S.pinReach);
        if (dx > reach || dx < -reach || dz > reach || dz < -reach) return false;
        var top = G3.longHole(hole) ? S.pinTop : -R;
        var lift = (world.pinLift || 0) * C.REAL_PIN.LIFT / C.LONG_M;
        var floor = cup.y - S.cupDepth + lift;
        if (b.y < floor || b.y > cup.y + top + lift + R) return false;
        if (b.y < cup.y && !world.overCup) return false;     // under a raised green
        var d2 = dx * dx + dz * dz;
        if (d2 >= reach * reach) return false;
        var d = Math.sqrt(d2), nx, nz;
        if (d > 1e-6) { nx = dx / d; nz = dz / d; }
        else {
            // Dead centre: send it back the way it came.
            var h = Math.sqrt(b.vx * b.vx + b.vz * b.vz);
            nx = h > 1e-9 ? -b.vx / h : 1; nz = h > 1e-9 ? -b.vz / h : 0;
        }
        // Below the lip a falling ball can glance off the top edge of the
        // wider ferrule. Resolve against the closest point on that cylinder
        // as well as the shaft, so a hit from above has an upward normal.
        var ny = 0, depth = R + S.pinReach - d;
        if (S.pinFootR && b.y < floor + S.pinFootH + R) {
            var side = Math.max(0, d - S.pinFootR), above = Math.max(0, b.y - floor - S.pinFootH);
            var gap = Math.sqrt(side * side + above * above);
            if (R - gap > depth && gap > 0) {
                nx *= side / gap; nz *= side / gap; ny = above / gap;
                depth = R - gap;
            }
        }
        if (depth <= 0) return false;
        b.x += nx * depth; b.y += ny * depth; b.z += nz * depth;
        var soft = cupSoft(hole, R);
        var hit = touch(b, whirlOf(world, R), nx, ny, nz, R, P.RESTITUTION, P.FRICTION, soft);
        if (hit <= soft) return false;      // leaning on it, not striking it
        events.pinHit = Math.max(events.pinHit || 0, hit);
        return true;
    }

    // The slowest knock that still bounces, scaled to the ball it is asked of.
    function cupSoft(hole, R) { return 0.3 * Math.sqrt(gravityOf(hole) * R); }

    // The ball's spin near the cup. On the ground it is rolling.
    function whirlOf(world, R) {
        var w = world.whirl || (world.whirl = { x: 0, y: 0, z: 0 });
        if (world.grounded) { w.x = world.ball.vz / R; w.y = 0; w.z = -world.ball.vx / R; }
        return w;
    }

    /* How high the lip is on this side. The cup is cut into the green as it
       lies, so on a slope the rim leans with it. A level rim there stood
       proud of the grass on the low side, and a ball coming up the hill
       stubbed on it. */
    function lipY(hole, ux, uz) {
        var cup = hole.cup, H = G3.holeR(hole) * 1.002;
        var s = surfaceUnder(hole, cup.x + ux * H, cup.z + uz * H, cup.y + stepUp(hole));
        return s && Math.abs(s.y - cup.y) < H * 0.6 ? s.y : cup.y;
    }

    function cupContact(world, events, dt) {
        var b = world.ball, hole = world.hole, cup = hole.cup;
        var dx = b.x - cup.x, dz = b.z - cup.z;
        var R = G3.ballR(hole), H = G3.holeR(hole), hr = H + R;
        var d2 = dx * dx + dz * dz;
        // Out of reach of the rim: nothing about the cup applies, whatever
        // height the ball is at. (Testing the height here instead would hand
        // the shaft to every ball on a level below the green.)
        if (d2 > hr * hr) { world.overCup = false; world.whirl = null; world.cupAge = 0; return false; }
        var d = Math.sqrt(d2);
        var w = whirlOf(world, R);
        // On the grass beside the hole, the grass is all that holds it up.
        if (world.grounded) return false;
        var ux = d > 1e-9 ? dx / d : 1, uz = d > 1e-9 ? dz / d : 0;
        if (b.y > cup.y + R * 2 + H * 0.6) return false;
        var lip = lipY(hole, ux, uz), soft = cupSoft(hole, R), hit;

        /* The mouth of the cup is open from above and from nowhere else.

           The shaft is modelled as a cylinder with no sides above the rim,
           which is fine while the only way to reach it is across the green.
           Give a hole a raised green with an open edge — a tabletop, a summit,
           a crater wall — and a ball can fly in *under* the putting surface,
           arrive inside the mouth on the way past, and be counted as holed
           from below. That is a hole in one that never touched the green.

           So the shaft only accepts a ball that has been over it: centre
           inside the mouth, at or above the rim. A putt crossing the lip
           qualifies, a lob dropping in qualifies, and a shot passing beneath
           the green does not. The flag clears as soon as the ball is out of
           reach of the rim again, so a lip-out cannot bank the permission. */
        if (d < H && b.y >= lip) world.overCup = true;

        if (b.y >= lip || !world.overCup) {
            // The rim edge: from the ball's middle to the nearest point of
            // the rim circle, in the upright plane that holds them both.
            var rx = d - H, ry = b.y - lip, rd = Math.sqrt(rx * rx + ry * ry);
            if (rd < R && rd > 1e-9) {
                var nx = (rx / rd) * ux, ny = ry / rd, nz = (rx / rd) * uz;
                var depth = R - rd, vy0 = Math.max(b.vy, 0);
                b.x += nx * depth; b.y += ny * depth; b.z += nz * depth;
                hit = touch(b, w, nx, ny, nz, R, C.CUP_RESTITUTION, C.CUP_FRICTION, soft);
                /* The lip is turf, not a steel edge. A fast ball is only a
                   hair down when it meets the far side, the normal there is
                   nearly straight up, and a rigid edge would throw it a unit
                   and a half into the air, over the rail and off the course.
                   So a hard knock crushes the turf and gets back a share of
                   its upward kick (C.LIP_GIVE). A gentle one, a ball riding
                   round the rim, keeps all of it: it is only being held up. */
                if (hit > soft && b.vy > vy0) {
                    var firm = Math.min(1, (hit / soft - 1) / 3);
                    b.vy = vy0 + (b.vy - vy0) * (1 - firm * (1 - C.LIP_GIVE));
                }
                if (hit > soft) events.rim = true;
            }
            return false;
        }
        if (d >= H) return false;

        // Under the rim: out of the wind and the flight's air, at plain gravity…
        world.inAir = false;
        world.spin = world.lift = 0;
        // …between the wall of the liner…
        if (d > H - R) {
            b.x = cup.x + ux * (H - R);
            b.z = cup.z + uz * (H - R);
            if (touch(b, w, -ux, 0, -uz, R, C.CUP_RESTITUTION, C.CUP_FRICTION, soft) > soft) events.rim = true;
        }
        // …and its floor.
        var floor = cup.y - G3.cupDepth(hole) + R, g = gravityOf(hole), tau = Math.sqrt(R / g);
        if (b.y <= floor) {
            b.y = floor;
            if (touch(b, w, 0, 1, 0, R, C.CUP_FLOOR, C.CUP_FRICTION, soft) > soft) events.rim = true;
            var keep = Math.exp(-C.CUP_DRAG * dt / tau);
            b.vx *= keep; b.vz *= keep;
            w.x *= keep; w.y *= keep; w.z *= keep;
            var apex = b.y + (b.vy > 0 ? b.vy * b.vy / (2 * g) : 0);
            if (!world.holed && apex + R < cup.y) {
                world.holed = true;
                events.holed = true;
            }
        }
        if (world.holed) {
            world.cupAge = (world.cupAge || 0) + dt / tau;
            if (b.y === floor && Math.abs(b.vy) < soft &&
                (groundSpeed(b) < soft * 0.3 || world.cupAge > C.CUP_SETTLE)) {
                b.vx = b.vy = b.vz = 0;
                world.sunk = true;
                world.moving = false;
                events.sunk = true;
                return true;
            }
        }
        return false;
    }

    /* ── gravity wells ──

       A hole's `wells` ([{ x, z, pull, core }]) pull the ball towards them
       across the ground, in the air and on the floor alike — a black hole in
       the grid world, a gravity anomaly on the moon. The pull is
       pull / (d² + core²) towards the middle, softened by the core so it is
       finite everywhere; a ball that gets inside the core is gone (`out`, so
       the shot is replayed from where it was played, a stroke down). It is a
       horizontal force only: what holds the ball on the ground is still the
       ground, and gravity is still down. */
    var _well = { x: 0, z: 0 }, SWIRL_CAP = 0.4;
    function wellPull(hole, x, z, vx, vz) {
        _well.x = 0; _well.z = 0;
        var ws = hole.wells, i, w, dx, dz, q, k;
        if (!ws) return _well;
        for (i = 0; i < ws.length; i++) {
            w = ws[i];
            dx = w.x - x; dz = w.z - z;
            q = dx * dx + dz * dz;
            /* `reach` (a whirlpool's, The Maelstrom): past it the water is
               slack. The pull and the swirl fade to nothing at it, smoothly,
               so a ball can come to rest on the ring outside. A well without
               one (the black holes) reaches everywhere, as before. */
            var fade = 1;
            if (w.reach) {
                if (q >= w.reach * w.reach) continue;
                fade = 1 - q / (w.reach * w.reach);
                fade *= fade;
            }
            k = fade * w.pull / ((q + w.core * w.core) * Math.sqrt(q + 1e-9));
            _well.x += k * dx; _well.z += k * dz;
            /* And `swirl` carries the ball round the well as well as in, at
               swirl·r/(r² + core²): strongest a core out from the eye and
               falling off as 1/r past it. Positive is anticlockwise seen from
               above (+x to +z). */
            if (w.swirl) {
                k = fade * w.swirl / (q + w.core * w.core);
                /* But not for ever. A push that went on whatever the ball
                   was doing could hold one going round at the radius where
                   the pull is just what a circle needs, the push paying for
                   the friction: the owner's ball "got stuck in orbit round
                   the black hole" (v1.219.0), one tee putt in twelve going
                   round at 3.5 for ever, and no shot in the game is timed
                   out. So once a shot is C.SWIRL_WAIT old (the callers pass
                   the velocity only then) the push fades out as the ball's
                   speed round the eye comes up to SWIRL_CAP of the speed that
                   circle would need: a ball going round is too slow to stay
                   up, and the water takes it in and down. Every shot that is
                   played is over long before the wait (the ace share and its
                   window are unchanged); what is still moving then is a ball
                   the current has taken. */
                if (vx !== undefined && q > 1e-6) {
                    var r = Math.sqrt(q), sg = w.swirl > 0 ? 1 : -1;
                    var cap = SWIRL_CAP * Math.sqrt(fade * w.pull / (q + w.core * w.core) * r);
                    var vt = sg * (vx * dz - vz * dx) / r;
                    var f = cap > 1e-6 ? (cap - vt) / (0.25 * cap) : 0;
                    k *= f <= 0 ? 0 : f >= 1 ? 1 : f;
                }
                _well.x += k * dz; _well.z -= k * dx;
            }
        }
        return _well;
    }
    /* ── magnet strips ──

       A hole's `magnets` ([{ x0, z0, x1, z1, pull, reach }]) are steel strips
       set into the floor along a segment. A rolling ball within `reach` of
       one is pulled across towards its line, at pull·sin(π·s/reach) for an
       offset s, so the pull is nothing on the line and nothing at the edge
       of its reach and strongest halfway; and the part of its speed across
       the strip is damped while it is in reach. So a slow ball that comes
       near is caught and runs along the strip to its end, where nothing
       holds it any more and it goes straight on; a fast one crosses with
       its line bent a little. The question is the weight, and a strip is a
       rail the ball can choose to leave by being struck harder. Ground only:
       a ball in the air is not held (README → "Magnet strips"). */
    var _mag = { x: 0, z: 0, n: 0 };
    function magnetPull(hole, x, z) {
        _mag.x = 0; _mag.z = 0; _mag.n = 0;
        var ms = hole.magnets, i, m, ax, az, L2, t, nx, nz, sd, reach, f, L;
        if (!ms) return _mag;
        for (i = 0; i < ms.length; i++) {
            m = ms[i];
            ax = m.x1 - m.x0; az = m.z1 - m.z0;
            L2 = ax * ax + az * az;
            if (L2 < 1e-9) continue;
            t = ((x - m.x0) * ax + (z - m.z0) * az) / L2;
            if (t < 0 || t > 1) continue;
            L = Math.sqrt(L2);
            nx = -az / L; nz = ax / L;
            sd = (m.x0 - x) * nx + (m.z0 - z) * nz;        // towards the line
            reach = m.reach || 0.7;
            if (sd >= reach || sd <= -reach) continue;
            f = (m.pull === undefined ? 14 : m.pull) * Math.sin(Math.PI * sd / reach);
            _mag.x += f * nx; _mag.z += f * nz;
            _mag.n = i + 1;
            _mag.nx = nx; _mag.nz = nz; _mag.fade = 1 - Math.abs(sd) / reach;
        }
        return _mag;
    }
    var MAGNET_DAMP = 6;
    function magnetise(hole, b, dt) {
        var mp = magnetPull(hole, b.x, b.z);
        if (!mp.n) return false;
        b.vx += mp.x * dt;
        b.vz += mp.z * dt;
        var across = b.vx * mp.nx + b.vz * mp.nz;
        var keep = Math.exp(-MAGNET_DAMP * mp.fade * dt);
        b.vx -= across * (1 - keep) * mp.nx;
        b.vz -= across * (1 - keep) * mp.nz;
        return true;
    }

    function swallowed(world, events) {
        var ws = world.hole.wells, b = world.ball, i, w;
        if (!ws) return false;
        for (i = 0; i < ws.length; i++) {
            w = ws[i];
            if ((b.x - w.x) * (b.x - w.x) + (b.z - w.z) * (b.z - w.z) < w.core * w.core) {
                b.vx = b.vy = b.vz = 0;
                world.out = true;
                world.swallowed = true;
                world.moving = false;
                events.out = true;
                events.swallowed = true;
                return true;
            }
        }
        return false;
    }

    /* Ducks and drakes: a ball that comes on to such water (`water.skim`) low
       and fast skips off it like a flat stone. It leaves `keep` of its run on
       the water each time and goes up again at `up` of what is left, so the
       hops get shorter, and under `v` it goes in. */
    function skims(world, w, events) {
        var b = world.ball, s = w.skim, run = Math.sqrt(b.vx * b.vx + b.vz * b.vz);
        if (run < s.v || b.vy > 0 || -b.vy > run * 0.7) return false;
        b.vx *= s.keep; b.vz *= s.keep;
        b.vy = run * s.keep * s.up;
        b.y = w.y + G3.ballR(world.hole) + 0.001;
        world.skims = (world.skims || 0) + 1;
        events.skim = world.skims;
        return true;
    }

    function drown(world, events) {
        var b = world.ball;
        var w = waterAt(world.hole, b.x, b.z);
        if (!w || b.y - G3.ballR(world.hole) > w.y) return false;
        // A crust that has set is ground, whatever is under it.
        if ((w.lava || w.tide) && world.hole.crusts) {
            var cr = crustAt(world.hole, b.x, b.z);
            if (cr && crustSet(cr, world.time)) return false;
        }
        /* A cup is lined. On Coral Keys the greens sit a third of a unit over
           a sea sheet that runs under the whole hole, and the bottom of a cup
           is CUP_DEPTH down — under the sea's surface. Without this a ball
           falling into the cup crossed the waterline a substep before it was
           low enough to count as holed, and a holed putt came back as a
           splash and a stroke. */
        var cup = world.hole.cup;
        if (cup && cup.y > w.y) {
            var cdx = b.x - cup.x, cdz = b.z - cup.z;
            if (cdx * cdx + cdz * cdz < G3.holeR(world.hole) * G3.holeR(world.hole)) return false;
        }
        if (world.hole.mill && inRace(world.hole.mill, b.x) && Math.abs(b.z - world.hole.mill.z) < 7) return boardMill(world, events, { leg: 0, t: 0 });
        if (world.hole.breaker && inBay(world.hole.breaker, b)) return boardWave(world, events, 0);
        if (w.skim && skims(world, w, events)) return false;
        b.y = w.low === undefined ? w.y : w.low;
        b.vx = b.vy = b.vz = 0;
        world.splash = true;
        world.moving = false;
        events.splash = true;
        if (w.lava) { world.burnt = true; events.lava = true; }
        return true;
    }

    /* What a spring is worth this time. Each firing within one shot is worth
       SPRING_DECAY of the last, and once it would be under the speed a landing
       settles at the pad has nothing left to give and behaves like ground.
       Bounded, deterministic, and the reason a trampoline cannot hold a shot
       open until MAX_SHOT_SECONDS closes it. */
    /* A pad with a `throws` (the great drum on Hakone's Two Valleys) sends the
       ball one way, { x, z }, whatever way it came: a target, not a floor. */
    function throwOff(pad, b) {
        if (!pad.throws) return;
        b.vx = b.vx * pad.throws.keep + pad.throws.x;
        b.vz = b.vz * pad.throws.keep + pad.throws.z;
    }
    function springKick(world, pad) {
        if (!pad || !pad.spring) return 0;
        var v = pad.spring * Math.pow(C.SPRING_DECAY, world.sprung);
        return v > C.LAND_REST ? v : 0;
    }

    // Scratch for the gradient under the ball: written before it is read on
    // every substep, never held on to.
    var _lie = { x: 0, z: 0 };

    /* One stretch of v' = -a·v - c, from v0, for at most `t` seconds and never
       below `floor`. v(t) = (v0 + c/a)·e^(-at) - c/a, which holds for a
       negative `a` as well (the sitting-down stretch below can have one), and
       the straight line v0 - c·t when `a` is nothing. Writes the speed it
       ends on, the distance and the time into `out`. */
    function coast(v0, a, c, t, floor, out) {
        var T, q;
        if (Math.abs(a) < 1e-9) {
            T = c > 0 ? Math.min(t, (v0 - floor) / c) : t;
            out.v = v0 - c * T;
            out.cover = (v0 - 0.5 * c * T) * T;
        } else {
            q = c / a;
            T = (floor + q) * (v0 + q) > 0 && Math.abs(floor + q) > 1e-12 ?
                Math.log((v0 + q) / (floor + q)) / a : Infinity;
            T = Math.min(t, T >= 0 ? T : Infinity);
            var e = Math.exp(-a * T);
            out.v = (v0 + q) * e - q;
            out.cover = (v0 + q) * (1 - e) / a - q * T;
        }
        if (out.v < floor) out.v = floor;
        out.t = T;
        return out;
    }

    /* What one step of rolling does to a ball's ground speed on this surface:
       the drag, the rolling resistance, and below CONFIG.SIT the grass
       sitting the ball down. That last one is a rolling resistance that grows
       as the ball slows, from the surface's own c at sit·(1 - c/h) to the
       whole of its hold h = g·HOLD at a standstill, so the ground that will
       keep a stopped ball on a slope is the same ground that stops a slow one
       there — and still linear in v, so the step stays exact. Only on turf,
       which is the long game's (`hole.long`): mini golf's green is felt, and
       its putts are built to the pace they always had. Answers false when the
       surface has nothing to add to the pure drag. */
    var _seg = { v: 0, cover: 0, t: 0 };
    var _run = { v: 0, cover: 0 };
    function runOut(kind, grav, s0, dt, turf, out, hole) {
        var a = -lnFrictionOf(kind), c = rollOf(kind), sit = turf ? sitOf(kind, hole) : 0;
        var h = sit > 0 ? grav * holdOf(kind, hole) : 0;
        var vx = h > c ? sit * (1 - c / h) : 0;       // where sitting down takes over
        if (c <= 0 && vx <= 0) return false;
        var v = s0, left = dt, cover = 0;
        if (v > vx) {
            coast(v, a, c, left, vx, _seg);
            v = _seg.v; cover += _seg.cover; left -= _seg.t;
        }
        if (left > 0 && vx > 0 && v > 0) {
            coast(v, a - h / sit, h, left, 0, _seg);
            v = _seg.v; cover += _seg.cover;
        }
        out.v = v > 0 ? v : 0;
        out.cover = cover;
        return true;
    }

    /* ── a raft ─────────────────────────────────────────────────────────

       A deck afloat on the water (`pad.raft`, courses.raft): it lies still
       until a ball rolls on to it, then goes down on the side the ball came
       on by and rocks back and forth through level until it has died away.
       The ball feels it as what it is, a slope that changes, through the same
       pad.sx, pad.sz every ramp has.

       What sets it going is where the ball boards: the further out from the
       middle, the harder it rocks, and always along the line from there to
       the middle. It starts from level, so there is never a step to trip on
       at the edge the ball comes over. Which raft, when and from where is the
       world's (`world.rocks`); the tilt is worked out from that and the
       world's own clock, so a copy of the world played ahead (the bot, the
       hole lab) rocks the raft the way the real one will.

       The pads are shared by every world on the hole, though, so a world
       sets them to its own tilt before it reads them: here at each substep,
       and again when the frame is drawn (render.js). */
    var LIFT_LEAN = 0.7;    // seconds a lift takes to lean, once it is down (courses.hoist)
    function poseRafts(world) {
        var rafts = world.hole.rafts, i, k, p, r, on, u, s;
        for (i = 0; i < rafts.length; i++) {
            p = rafts[i];
            r = p.raft;
            if (p.leaf) { p.sz = leafLean(p.leaf, world.time); continue; }
            if (p.saw) {                      // a see-saw: see "a see-saw"
                p.sz = -p.saw.amp * (world.saw ? world.saw.k : -1);
                p.y = p.saw.y - p.sz * (p.saw.cz - p.z);
                continue;
            }
            if (!r) {                         // a ferry: see `pad.ferry` in substep
                p.z = p.ferry.z + ferryAt(p.ferry, world.time, _ferry).o;
                continue;
            }
            p.sx = p.sz = 0;
            on = null;
            for (k = 0; world.rocks && k < world.rocks.length; k++) if (world.rocks[k].pad === p) on = world.rocks[k];
            u = on ? (world.time - on.t) / r.last : 1;
            if (u < 1) {
                s = -r.amp * (1 - u) * (1 - u) * Math.sin(2 * Math.PI * (world.time - on.t) / r.period);
                p.sx = s * on.x;
                p.sz = s * on.z;
            }
            r.dy = 0;
            if (r.sink) {                     // a lift: down with the ball on it, then it leans it off
                u = on ? world.time - on.t - r.sink.wait : 0;
                s = Math.max(0, Math.min(1, u / r.sink.time));
                r.dy = -r.sink.by * s * s * (3 - 2 * s);
                s = Math.max(0, Math.min(1, (u - r.sink.time) / LIFT_LEAN));
                p.sz = -r.sink.lean * s * s * (3 - 2 * s);
            }
            if (r.tilt && world.lean) {       // a labyrinth's board: see "a tilting board"
                p.sx = -r.tilt.amp * world.lean.x;
                p.sz = -r.tilt.amp * world.lean.z;
            }
            p.y = r.y + r.dy - p.sx * (r.cx - p.x) - p.sz * (r.cz - p.z);
            // A cup cut in the deck goes up and down with it.
            if (r.cup) world.hole.cup.y = padHeight(p, world.hole.cup.x, world.hole.cup.z);
        }
    }

    /* ── a tilting board ────────────────────────────────────────────────

       A labyrinth (`raft.tilt`, courses.labyrinth): a board the player leans
       while the ball rolls on it. `world.want` is where the player's thumb
       asks for, each axis -1 to 1, +x and +z the way the ball should go, and
       `world.lean` follows it as quickly as a hand on a knob would. The board
       is level whenever the ball is not on it, so its edge is always where
       the lane left it.

       The bot, the lab and the demo have no thumb: there `world.autoLean`
       works the board along `tilt.path`, looking a few times a second. */
    var LEAN = { follow: 7, look: 0.16, reach: 0.55, pace: 1.9, near: 1.5, gain: 0.8, still: 2 };
    function leanBoard(world, dt) {
        var pad = world.hole.board, b = world.ball, w = null, k;
        if (!world.lean) world.lean = { x: 0, z: 0 };
        if (world.moving && b.y > pad.raft.y - 1 && padContains(pad, b.x, b.z)) w = world.autoLean ? steerBoard(world, pad.raft.tilt.path) : world.want;
        k = 1 - Math.exp(-LEAN.follow * dt);
        world.lean.x += ((w ? w.x : 0) - world.lean.x) * k;
        world.lean.z += ((w ? w.z : 0) - world.lean.z) * k;
    }
    function steerBoard(world, path) {
        var b = world.ball, s = world.steer, i, d, best = Infinity, t, v;
        if (!s) {
            s = world.steer = { leg: 0, at: -1, x: 0, z: 0 };
            for (i = 0; i < path.length; i++) {
                d = Math.hypot(path[i][0] - b.x, path[i][1] - b.z);
                if (d < best) { best = d; s.leg = i; }
            }
        }
        if (world.time - s.at < LEAN.look) return s;
        s.at = world.time;
        while (s.leg < path.length - 1 && Math.hypot(path[s.leg][0] - b.x, path[s.leg][1] - b.z) < LEAN.reach) s.leg++;
        t = path[s.leg];
        d = Math.hypot(t[0] - b.x, t[1] - b.z) || 1;
        v = Math.min(LEAN.pace, LEAN.near * d + 0.4);
        s.x = Math.max(-1, Math.min(1, ((t[0] - b.x) / d * v - b.vx) * LEAN.gain));
        s.z = Math.max(-1, Math.min(1, ((t[1] - b.z) / d * v - b.vz) * LEAN.gain));
        return s;
    }

    /* ── sweeping ───────────────────────────────────────────────────────

       A curling sheet (`pad.sheet`, courses.sheet): pebbled ice, which slows
       a ball sooner than smooth ice does (`drag`), until somebody sweeps in
       front of it. `world.broom` is how hard, k from 0 to 1, and it dies away
       by itself, so the player has to keep rubbing (game.js, sweepRub).
       Swept ice hardly slows the ball at all (`ease`), and sweeping to one
       side of it, `side` from -1 to 1 with + the way +x lies, turns it that
       way (`turn`, radians a second).

       The bot, the lab and the demo do not rub: there `world.autoSweep`
       sweeps straight on whenever the ball looks like stopping short of the
       cup, and leaves the turning to the player. */
    var SWEEP = { drag: 1.9, ease: 0.25, fade: 2.6, turn: 0.5, spare: 1.1 };
    function brush(world, k, side) {
        if (!world.moving || !world.hole.sheet) return false;
        var q = world.broom || (world.broom = { k: 0, side: 0 });
        q.k = Math.min(1, q.k + k);
        q.side += (side - q.side) * 0.4;
        return true;
    }
    function autoSweep(world) {
        var b = world.ball, cup = world.hole.cup, dx = cup.x - b.x, dz = cup.z - b.z, d = Math.sqrt(dx * dx + dz * dz), s = speedOf(b);
        if (s < 0.05 || b.vx * dx + b.vz * dz <= 0) return;
        if ((s - SWEEP.spare) / (-lnFrictionOf('ice') * SWEEP.drag) > d) return;
        world.broom = { k: 0.7, side: 0 };
    }
    // What the broom makes of the ice under the ball: the power its friction is taken to.
    function swept(world, dt) {
        var q = world.broom, b = world.ball, a, c, s, vx;
        if (world.autoSweep) { autoSweep(world); q = world.broom; }
        if (!q || q.k < 0.001) return SWEEP.drag;
        a = SWEEP.turn * q.k * q.side * dt;
        c = Math.cos(a); s = Math.sin(a); vx = b.vx;
        b.vx = vx * c + b.vz * s;
        b.vz = b.vz * c - vx * s;
        return SWEEP.drag + (SWEEP.ease - SWEEP.drag) * q.k;
    }

    /* A drawbridge (`pad.leaf`, courses.drawbridge): one leaf on a hinge at
       its near end, going up and down on the world's clock whatever is on it.
       It lies flat for `down` seconds of every `every`, and is `amp` steep at
       the top. Flat it is a bridge, and on its way up or down it is a ramp. */
    function leafLean(q, t) {
        var u = t - Math.floor(t / q.every) * q.every - q.down;
        return u <= 0 ? 0 : q.amp * (0.5 - 0.5 * Math.cos(2 * Math.PI * u / (q.every - q.down)));
    }

    /* ── a see-saw ──────────────────────────────────────────────────────

       A plank on a pivot (`pad.saw`, courses.seesaw) that the ball itself
       tips over. It stands with the tee's end down, held there by a small
       counterweight, so the ball rolls up it, and once it is far enough past
       the middle its own weight brings the far end down. How far past, and
       how quickly, is the ball's distance out along the arm: a ball that
       only just gets over tips it early and rolls down the other side, and a
       fast one is off the high end before the plank has moved. `world.saw`
       is where it is, k from -1 (as it stands) to 1, and how fast it goes. */
    var SAW = { load: 34, back: 0.16, thud: 0.18 };
    function tipSaw(world, dt) {
        var rafts = world.hole.rafts, i, p, b = world.ball, q = world.saw, u = 0;
        for (i = 0; i < rafts.length; i++) {
            p = rafts[i];
            if (!p.saw) continue;
            if (!q) q = world.saw = { k: -1, v: 0 };
            if (world.grounded && world.moving && padContains(p, b.x, b.z) && Math.abs(b.y - G3.ballR(world.hole) - padHeight(p, b.x, b.z)) < 0.1) {
                u = (b.z - p.saw.cz) / (p.d / 2);
            }
            q.v += SAW.load * (u - SAW.back) * dt;
            q.k += q.v * dt;
            if (Math.abs(q.k) > 1) {
                q.k = q.k > 0 ? 1 : -1;
                q.v = -q.v * SAW.thud;
            }
        }
    }

    function boardRaft(world, pad) {
        var k, r = pad.raft, on = world.rocks || (world.rocks = []);
        for (k = 0; k < on.length; k++) if (on[k].pad === pad) return;
        on.push({ pad: pad, t: world.time, x: (world.ball.x - r.cx) / r.R, z: (world.ball.z - r.cz) / r.R });
    }

    // Is this raft still rocking? Nothing comes to rest on it until it is not.
    function rocking(world, pad) {
        return !!world.rocks && world.rocks.some(function (on) {
            return on.pad === pad && world.time - on.t < pad.raft.last;
        });
    }

    /* ── loose balls ────────────────────────────────────────────────────

       Balls that lie on the hole and are not the player's (`hole.loose`,
       courses.bowl and courses.poolBall): bowls round the pin, a rack of
       pool balls. The player's ball knocks them, they knock each other, and
       they come off the rails; one that finds a hole in the floor is gone.
       Each is a disc on flat ground: { x, z, y, r, m }, `m` its weight in
       player's balls (a light one goes on ahead and lets the ball follow, a
       heavy one sends it back) and `drag` what it loses beyond the cloth's
       own roll.

       `hole.loose` is where they lie as a stroke is played; the world has
       its own copy to move. When the stroke is over, and it is not over until
       they lie still, the world's hole becomes one with them where they
       stopped (`looseState`), the way a bell changes the hole, so the bot,
       the drop and the preview all see the table as it is. */
    var LOOSE_GIVE = 0.88, LOOSE_RAIL = 0.72, LOOSE_STILL = 0.12, LOOSE_LEAN = 5;
    function looseCopy(l) {
        return { x: l.x, z: l.z, y: l.y || 0, r: l.r, m: l.m, drag: l.drag || 0, look: l.look, vx: l.vx || 0, vz: l.vz || 0, gone: !!l.gone };
    }
    function looseState(hole, loose) {
        return Object.assign({}, hole, { loose: loose.map(function (l) {
            var c = looseCopy(l);
            c.vx = c.vz = 0;
            return c;
        }) });
    }
    // The player's ball against one of them.
    function strikeLoose(world, l, events) {
        var b = world.ball, br = G3.ballR(world.hole), dx = b.x - l.x, dz = b.z - l.z, dy = 0, reach = l.r + br;
        if (world.grounded) reach = 2 * Math.sqrt(l.r * br);      // both on the floor, so they meet nearer
        else dy = b.y - (l.y + l.r);
        var d2 = dx * dx + dy * dy + dz * dz;
        if (d2 >= reach * reach || d2 < 1e-9) return;
        var d = Math.sqrt(d2), nx = dx / d, ny = dy / d, nz = dz / d, push = reach - d;
        b.x += nx * push; b.y += ny * push; b.z += nz * push;
        var vn = (b.vx - l.vx) * nx + b.vy * ny + (b.vz - l.vz) * nz;
        if (vn >= 0) return;
        var j = -(1 + LOOSE_GIVE) * vn / (1 + 1 / l.m);
        b.vx += j * nx; b.vy += j * ny; b.vz += j * nz;
        l.vx -= j * nx / l.m; l.vz -= j * nz / l.m;
        world.looseLive = true;
        world.looseHit = true;
        if (vn < -0.3) { events.bounce = true; events.clack = Math.max(events.clack || 0, -vn); }
    }
    function stepLoose(world, dt, events) {
        var hole = world.hole, all = world.loose, i, k, l, o, w, hit, dx, dz, d, reach, vn, s, live = false;
        for (i = 0; i < all.length; i++) if (!all[i].gone) strikeLoose(world, all[i], events);
        if (!world.looseLive) return;
        for (i = 0; i < all.length; i++) {
            l = all[i];
            if (l.gone) continue;
            for (k = i + 1; k < all.length; k++) {
                o = all[k];
                if (o.gone) continue;
                dx = o.x - l.x; dz = o.z - l.z; reach = 2 * Math.sqrt(l.r * o.r);
                d = dx * dx + dz * dz;
                if (d >= reach * reach || d < 1e-9) continue;
                d = Math.sqrt(d); dx /= d; dz /= d;
                l.x -= dx * (reach - d) / 2; l.z -= dz * (reach - d) / 2;
                o.x += dx * (reach - d) / 2; o.z += dz * (reach - d) / 2;
                vn = (o.vx - l.vx) * dx + (o.vz - l.vz) * dz;
                if (vn >= 0) continue;
                s = -(1 + LOOSE_GIVE) * vn / (1 / l.m + 1 / o.m);
                l.vx -= s * dx / l.m; l.vz -= s * dz / l.m;
                o.vx += s * dx / o.m; o.vz += s * dz / o.m;
                if (vn < -0.3) events.clack = Math.max(events.clack || 0, -vn);
            }
            /* None lies in the way of the cup it is too big to fall in: the
               green is a shade proud there and they roll off it. */
            var cx = l.x - hole.cup.x, cz = l.z - hole.cup.z, clear = l.r + G3.holeR(hole) + 0.06, cd = Math.sqrt(cx * cx + cz * cz);
            var proud = l.r >= G3.holeR(hole) && cd < clear;
            if (proud) {
                l.vx += (cd > 1e-3 ? cx / cd : 1) * LOOSE_LEAN * dt;
                l.vz += (cd > 1e-3 ? cz / cd : 0) * LOOSE_LEAN * dt;
            }
            s = Math.sqrt(l.vx * l.vx + l.vz * l.vz);
            if (s < LOOSE_STILL && !proud) { l.vx = l.vz = 0; continue; }
            live = true;
            var under = surfaceUnder(hole, l.x, l.z, l.y + 0.2), fell = !under || (under.pad === CUP_PAD && !(l.r >= G3.holeR(hole)));
            if (fell) {
                l.gone = true;
                events.potted = l;
                continue;
            }
            var kind = under.pad === CUP_PAD ? 'green' : under.pad.kind, cover = s * dt, v = s;
            if (runOut(kind, gravityOf(hole), s, dt, false, _run, hole)) { cover = _run.cover; v = _run.v; }
            else v = s * Math.pow(frictionOf(kind), dt);
            v *= Math.exp(-l.drag * dt);
            l.x += l.vx / s * cover; l.z += l.vz / s * cover;
            l.vx *= v / s; l.vz *= v / s;
            for (k = 0; k < hole.walls.length; k++) {
                w = hole.walls[k];
                dx = l.x - (w.x + w.w / 2); dz = l.z - (w.z + w.d / 2);
                reach = (w.w + w.d) / 2 + l.r;
                if (dx * dx + dz * dz > reach * reach) continue;
                hit = circleBox(l.x, l.z, l.r, wallBox(w, world.time, SCRATCH));
                if (!hit) continue;
                l.x += hit.nx * hit.depth; l.z += hit.nz * hit.depth;
                vn = l.vx * hit.nx + l.vz * hit.nz;
                if (vn < 0) { l.vx -= (1 + LOOSE_RAIL) * vn * hit.nx; l.vz -= (1 + LOOSE_RAIL) * vn * hit.nz; }
            }
        }
        world.looseLive = live;
    }
    // The stroke is over: what still rolls runs out, and the hole is the one they lie on now.
    function layLoose(world) {
        var ball = world.ball, i;
        if (world.looseLive) {
            world.ball = { x: 1e6, y: 1e6, z: 1e6, vx: 0, vy: 0, vz: 0 };
            for (i = 0; i < 1200 && world.looseLive; i++) stepLoose(world, C.SIM_DT, {});
            world.ball = ball;
        }
        world.looseHit = false;
        world.hole = looseState(world.hole, world.loose);
    }

    /* ── the hour cup ───────────────────────────────────────────────────

       A cup that moves on (`hole.hours`, courses.hours): it is at one of
       `at`, the hours round a clock's face, and every `every` seconds of the
       world's clock it is at the next. So a putt is aimed at where the cup
       will be when the ball gets there. A ball that has started to drop keeps
       its cup (`world.cupAt`), and one that stops on an hour is not at rest:
       the cup is on its way round to it, and it falls in when it opens.

       `hole.cup` is shared by every world on the hole, so each sets it to its
       own hour before it reads it, as the rafts' decks are. */
    function hourOf(hole, t) {
        var h = hole.hours, n = h.at.length;
        return ((Math.floor(t / h.every) + (h.from || 0)) % n + n) % n;
    }
    function poseCup(world) {
        var hole = world.hole, i = world.cupAt === null || world.cupAt === undefined ? hourOf(hole, world.time) : world.cupAt;
        hole.cup.x = hole.hours.at[i].x;
        hole.cup.z = hole.hours.at[i].z;
        return i;
    }
    function onHour(hole, b) {
        var R = G3.holeR(hole);
        return hole.hours.at.some(function (a) { return (b.x - a.x) * (b.x - a.x) + (b.z - a.z) * (b.z - a.z) < R * R; });
    }

    function substep(world, dt, events) {
        world.time += dt;
        if (world.hole.hours) {
            var hc = world.hole.cup, hin = world.ball, hd = Math.hypot(hin.x - hc.x, hin.z - hc.z);
            if (world.cupAt === null && world.overCup && !world.grounded && hd < G3.holeR(world.hole)) world.cupAt = hourOf(world.hole, world.time - dt);
            else if (world.cupAt !== null && !world.holed && !world.overCup) world.cupAt = null;
            var ho = poseCup(world);
            if (world.hour !== undefined && world.hour !== ho) {
                events.hour = ho;
                world.slowFor = 0;      // the ground may have gone from under it
            }
            world.hour = ho;
        }
        if (world.loose && !world.ride && !world.warping) stepLoose(world, dt, events);
        if (world.hole.rafts) {
            tipSaw(world, dt);
            if (world.hole.board) leanBoard(world, dt);
            poseRafts(world);
        }
        if (world.broom) world.broom.k *= Math.exp(-SWEEP.fade * dt);
        if (world.hole.taps) {
            if (world.autoFlip) autoFlip(world);
            poseBats(world);
        }
        if (world.hole.rung) tickBells(world, events);
        var b = world.ball, hole = world.hole, wasY = b.y;
        var grav = gravityOf(hole);

        /* On a loop, the loop is the whole of the step: no ground under the
           ball, no walls (the track has kerbs of its own), no cup, and no
           question of being at rest — a ball that has stopped on a loop is
           about to run back down it. */
        if (world.ride) {
            rideLoop(world, dt, events);
            return;
        }
        // …and inside a pipe the pipe is: see "the wormhole".
        if (world.warping) {
            rideWarp(world, dt, events);
            return;
        }
        // …and in a car of the great wheel the car is, and on a roller coaster the track.
        if (world.aboard) { (hole.avalanche ? rideSnow : hole.mill ? rideMill : hole.breaker ? rideBreaker : hole.balloon ? rideBalloon : hole.ryu ? rideRyu : hole.treb ? rideTreb : hole.giant ? rideGiant : hole.dala ? rideDala : hole.tozan ? rideTozan : hole.delver ? rideDelver : hole.goose ? rideGoose : hole.frog ? rideFrog : hole.whirl ? rideWhirl : hole.striker ? rideStriker : hole.cannon ? rideCannon : hole.saucer ? rideSaucer : hole.dragon ? rideDragon : hole.coaster ? rideTrack : rideWheel)(world, dt, events); return; }
        if (world.grounded) { world.fall = null; world.inAir = false; }
        if (hole.wheel && boardWheel(world, events)) return;
        if (hole.coaster && boardTrack(world, events)) return;
        if (hole.geyser) blowBall(world, events);
        if (hole.flume) rideFlume(world, dt, events);
        if (hole.avalanche && meetSnow(world, events)) return;
        if (hole.monster) rideMonster(world, events);
        if (hole.mill && meetMill(world, events)) return;
        if (hole.breaker && meetWave(world, events)) return;
        if (hole.balloon && meetBalloon(world, dt, events)) return;
        if (hole.ryu && meetRyu(world, dt, events)) return;
        if (hole.treb && meetTreb(world, dt, events)) return;
        if (hole.whirl && meetWhirl(world, dt, events)) return;
        if (hole.giant && meetGiant(world, dt, events)) return;
        if (hole.frog && meetFrog(world, dt, events)) return;
        if (hole.goose && meetGoose(world, dt, events)) return;
        if (hole.dala && meetDala(world, dt, events)) return;
        if (hole.delver && meetDelver(world, dt, events)) return;
        if (hole.tozan && meetTozan(world, dt, events)) return;
        if (hole.dragon && meetDragon(world, events)) return;
        if (hole.cannon && loadCannon(world, events)) return;
        if (hole.striker && meetStriker(world, events)) return;

        if (world.grounded) {
            var here = surfaceUnder(hole, b.x, b.z, b.y + stepUp(hole));
            if (!here) {                       // the pad vanished under us
                world.grounded = false;
                b.vy = 0;
            } else {
                var pad = here.pad;
                if (hole.throwers && takeDish(world, dt, events)) return;
                // A key (a pad with a `note`) sounds once, as the ball rolls on to it.
                if (pad.note && world.keyPad !== pad) events.keyed = pad;
                world.keyPad = pad;
                if (pad.raft) boardRaft(world, pad);
                /* The gradient of the ground under the ball rather than the
                   pad's own tilt, so a hump accelerates the ball exactly as a
                   ramp does and neither this line nor anything below it knows
                   the difference. */
                var g = padGrad(pad, b.x, b.z, _lie);
                var sx = g.x, sz = g.z;

                // Downhill acceleration on a tilted plane, projected into the
                // horizontal: g * gradient / (1 + |gradient|²).
                if (sx || sz) {
                    var k = grav / (1 + sx * sx + sz * sz);
                    b.vx -= k * sx * dt;
                    b.vz -= k * sz * dt;
                }

                /* And the belt, which is the same idea with a different cause:
                   a slope accelerates the ball because of where the ground is
                   and a travelator because of what it is doing, and neither of
                   them is anything the rest of the step needs to know about.
                   Drag balances it — see the note in config.js — so a pad with
                   a push has a speed rather than a shove, and a ball put down
                   on one against the run of it is turned round rather than
                   stopped. */
                if (pad.tilt) {                  // a pinball table: it runs down to the flippers
                    b.vx += pad.tilt.x * dt;
                    b.vz += pad.tilt.z * dt;
                }
                if (pad.pull) {                  // a dish with a magnet under it (The Flippers)
                    var plx = pad.pull.x - b.x, plz = pad.pull.z - b.z, pld = Math.hypot(plx, plz) || 1;
                    b.vx += plx / pld * pad.pull.a * dt;
                    b.vz += plz / pld * pad.pull.a * dt;
                }
                if (pad.push) {
                    b.vx += pad.push.x * dt;
                    b.vz += pad.push.z * dt;
                }
                /* A fan (`pad.wind`, courses.breeze): air across the floor.
                   Unlike a belt it pushes a ball that is already moving with
                   it less and less, up to the speed of the air. */
                if (pad.wind) {
                    var wd = pad.wind, along = b.vx * wd.x + b.vz * wd.z;
                    var gust = wd.a * Math.max(0, 1 - along / wd.v);
                    b.vx += wd.x * gust * dt;
                    b.vz += wd.z * gust * dt;
                }
                /* A turntable (`pad.turn`): a belt bent into a circle. The deck
                   at (x, z) moves at ω × r, and the same drag that slows the
                   ball on any floor is drag *relative to the floor* here — so
                   the push is the drag the deck's own speed would cost,
                   -ln(friction)·u, which makes the deck's speed the ball's
                   terminal one, exactly as a belt's push sets its run. Nothing
                   pulls inward, so a ball carried round drifts out to the rim
                   and is let off it: the turntable curves a line, it does not
                   keep a ball. ω is a turn about +y counted the way three.js
                   counts `rotation.y` (+x towards −z), so the renderer turns
                   the deck's marks by ω·t and they cannot disagree. */
                if (pad.turn && turning(hole, pad)) {
                    var tk = -lnFrictionOf(pad.kind) * pad.turn.w * dt;
                    b.vx += tk * (b.z - pad.turn.cz);
                    b.vz -= tk * (b.x - pad.turn.cx);
                }
                /* A ferry (`pad.ferry`, courses.ferry): a deck that goes up and
                   down the hole and takes the ball along. The turntable's rule
                   again, the drag the deck's own speed would cost, and with
                   it whatever the deck's speed changes by: a ball lies on the
                   boat as it lay on the quay, and is not left behind when it
                   casts off. */
                if (pad.ferry) {
                    var was = ferryAt(pad.ferry, world.time - dt, _ferry).v, now = ferryAt(pad.ferry, world.time, _ferry).v;
                    b.vz += now - was - lnFrictionOf(pad.kind) * now * dt;
                }
                // The river takes the ball along (`flowAt`).
                if (pad.river) {
                    var fl = flowAt(pad, b.x, b.z);
                    if (!world.afloat) events.surf = true;
                    b.vx += (RIVER.grip * (fl.x - b.vx) - lnFrictionOf(pad.kind) * b.vx) * dt;
                    b.vz += (RIVER.grip * (fl.z - b.vz) - lnFrictionOf(pad.kind) * b.vz) * dt;
                }
                world.afloat = !!pad.river;
                // A wave under the ball (`crestAt`): it lifts the ball along with it.
                if (pad.surf && b.vz < pad.surf.v && ridden(pad, b, world.time)) {
                    if (world.surfed !== true) events.surf = true;
                    world.surfed = true;
                    b.vz += (SURF.grip * (pad.surf.v - b.vz) - lnFrictionOf(pad.kind) * pad.surf.v) * dt;
                } else if (!pad.surf) world.surfed = false;
                /* A speed tile (`pad.boost`): a pinball rollover. Once per
                   crossing it adds `boost` to the ball's speed along whatever
                   heading it already has — the direction is the player's and
                   only the pace is the tile's, which is the whole difference
                   from a belt. `world.boostOn` is the tile the ball is on, so
                   it fires on the way on and not again until the ball has left
                   it; a ball rolling back over it is kicked back the way it is
                   going. Grounded only: a ball in the air flies over one. */
                if (pad.boost) {
                    if (world.boostOn !== pad) {
                        var bs = Math.sqrt(b.vx * b.vx + b.vz * b.vz);
                        if (bs > 0.05) {
                            var bf = (bs + pad.boost) / bs;
                            b.vx *= bf;
                            b.vz *= bf;
                            world.boosted = (world.boosted || 0) + 1;
                            events.boost = pad;
                            if (pad.split && !world.split) { world.split = pad.split; events.split = pad; }
                        }
                        world.boostOn = pad;
                    }
                } else {
                    world.boostOn = null;
                }
                if (hole.wells) {
                    var wp = world.age > C.SWIRL_WAIT ? wellPull(hole, b.x, b.z, b.vx, b.vz) : wellPull(hole, b.x, b.z);
                    b.vx += wp.x * dt;
                    b.vz += wp.z * dt;
                }
                if (hole.magnets) magnetise(hole, b, dt);

                var fr = frictionOf(pad.kind), slick = pad.sheet ? swept(world, dt) : 1;
                var decay = Math.pow(fr, dt * slick);
                var travel = (decay - 1) / (lnFrictionOf(pad.kind) * slick);   // ∫₀^dt k^s ds

                /* Rolling resistance, the constant half of the drag (CONFIG.ROLL),
                   and the grass sitting the ball down as it slows (CONFIG.SIT).
                   Both keep the speed on v' = -a·v - c, which has an exact
                   solution, so the step stays as frame-rate independent as the
                   pure decay above; runOut has the arithmetic. decay and
                   travel are rewritten as the factors of v0 that this step
                   keeps and covers, so nothing below has to know. */
                var s0 = Math.sqrt(b.vx * b.vx + b.vz * b.vz);
                if (s0 > 1e-9 && runOut(pad.kind, grav, s0, dt, !!hole.long, _run, hole)) {
                    travel = _run.cover / s0;
                    decay = _run.v / s0;
                }
                var climb = b.vx * sx + b.vz * sz;                   // rise rate along the lie

                var nx = b.x + b.vx * travel;
                var nz = b.z + b.vz * travel;
                var lift = b.y + stepUp(hole);
                var next = surfaceUnder(hole, nx, nz, lift);

                // A kerb taller than STEP_UP stops the ball. Walls do this job
                // properly; this is the backstop for pads that simply end in a
                // step, resolved one axis at a time so the bounce is sane. The
                // extra lookups only happen when there really is ground ahead
                // that the ball cannot climb, which is rare.
                if (!next && surfaceUnder(hole, nx, nz, Infinity)) {
                    if (!surfaceUnder(hole, nx, b.z, lift) && surfaceUnder(hole, nx, b.z, Infinity)) {
                        nx = b.x; b.vx = -b.vx * C.RESTITUTION; events.bounce = true;
                    }
                    if (!surfaceUnder(hole, b.x, nz, lift) && surfaceUnder(hole, b.x, nz, Infinity)) {
                        nz = b.z; b.vz = -b.vz * C.RESTITUTION; events.bounce = true;
                    }
                    next = surfaceUnder(hole, nx, nz, lift);
                    /* And the corner between the two (v1.126.0). A face that
                       runs square to an axis is always caught by one of the
                       two tests above; a face that runs across them — the
                       curved side of a disc that stands, a cliff on Coral Keys
                       — can be crossed by the step as a whole while neither
                       half of it alone reaches the rock. Let through, the ball
                       ran on into the cliff, found nothing under it and fell
                       inside it, and the last-resort shove put it out through
                       the nearest side of the cliff's bounding box: on a
                       headland, that is the sea. Both axes are blocked, then,
                       and both bounce. */
                    if (!next && surfaceUnder(hole, nx, nz, Infinity)) {
                        nx = b.x; b.vx = -b.vx * C.RESTITUTION;
                        nz = b.z; b.vz = -b.vz * C.RESTITUTION;
                        events.bounce = true;
                        next = surfaceUnder(hole, nx, nz, lift);
                    }
                }

                b.x = nx; b.z = nz;
                b.vx *= decay;
                b.vz *= decay;

                if (!next) {
                    // Ran off the edge. Keep whatever vertical rate the lie was
                    // giving us, so leaving the lip of a ramp is a jump and
                    // walking off a ledge is a drop.
                    world.grounded = false;
                    world.ranOff = true;    // off a sculpted hole's ground, it stops there (below)
                    b.vy = climb > 0 ? climb : 0;
                } else if (next.pad === CUP_PAD) {
                    // Over the edge of the cup, going the way the green goes.
                    // cupContact has it from here.
                    world.grounded = false;
                    b.vy = climb;
                } else if (next.y + G3.ballR(hole) < b.y - C.DROP) {
                    world.grounded = false;
                    b.vy = climb > 0 ? climb : 0;
                } else {
                    b.y = next.y + G3.ballR(hole);
                    /* On the ground the ground is the height, so a grounded
                       ball has no vertical speed of its own. The cup's lip can
                       hand one a little as the ball grazes it, and kept, that
                       was counted by speedOf for ever: a ball sitting still
                       beside the hole, never slow enough to be at rest, until
                       the shot clock ran out. */
                    b.vy = 0;
                    // Rolled on to a launch pad. A trampoline does not ask how
                    // you got there, so this is the same event as landing on
                    // one and it goes through the same counter.
                    var roll = springKick(world, next.pad);
                    if (roll) {
                        world.grounded = false;
                        world.sprung++;
                        b.vy = roll;
                        throwOff(next.pad, b);
                        events.land = true;
                        events.sprung = next.pad;
                        if (next.pad.note) events.keyed = next.pad;
                    }
                }
            }
        } else {
            var px = b.x, pz = b.z, py = b.y;
            /* Sidespin, and only here: a ball bends in the air and rolls where
               the ground tells it to. The push is square to where the ball is
               going and proportional to how fast it is going, so the curve is
               at its hardest off the clubface and eases as the shot runs out —
               which is why a bent shot looks like a banana and not an arc of a
               circle. */
            if (world.spin) {
                var gs = Math.sqrt(b.vx * b.vx + b.vz * b.vz);
                if (gs > 1e-4) {
                    // Both components come off the velocity as it was: turning
                    // one and then reading it back to turn the other is a
                    // rotation of the wrong thing by the wrong amount.
                    var ovx = b.vx, ovz = b.vz;
                    // In the long game's air, as the square of the speed (bendTime).
                    var sa = C.SPIN_ACCEL * world.spin * gs * (world.inAir ? gs / C.AIR.VREF : 1) * dt;
                    b.vx += (ovz / gs) * sa;
                    b.vz += (-ovx / gs) * sa;
                }
            }
            if (world.inAir) {
                airStep(b, world, dt);
                b.vy -= airGrav(hole) * dt;
            } else {
                if (world.lift) carryFlight(world, dt);
                b.vy -= grav * dt;
            }
            if (hole.wells) {
                var wa = world.age > C.SWIRL_WAIT ? wellPull(hole, b.x, b.z, b.vx, b.vz) : wellPull(hole, b.x, b.z);
                b.vx += wa.x * dt;
                b.vz += wa.z * dt;
            }
            b.x += b.vx * dt;
            b.z += b.vz * dt;
            b.y += b.vy * dt;
            if (world.fall && catchOnLoop(world, events)) return;

            var brAir = G3.ballR(hole), hcAir = padCache(hole);
            var land = (b.y - brAir > hcAir.maxPadY && py > hcAir.maxPadY)
                ? null : surfaceUnder(hole, b.x, b.z, b.y);

            /* A cliff met in mid-air. Pads are surfaces, not solids, so
               nothing in the model stops a ball flying into the *side* of
               something: it sails on through the hillside and out of the
               world underneath. That is how a ball vanishes into a terrace
               riser, and how one used to arrive in the mouth of a raised cup
               from below and be counted as holed.

               There is no support at the ball's own height (that is what a
               null `land` means) and yet there is ground here, so the centre
               is inside something. The one thing left to decide is which way
               it got in, and the height it started the step at says so: a
               centre that was above this ground has come down onto the top of
               it and wants a landing, and one that was below it has flown into
               the face and wants a wall.

               The face is resolved one axis at a time, like the kerb backstop
               on the ground, so a glancing blow slides along it instead of
               stopping dead — and if that still leaves the ball inside (it
               came down the face itself, say), it is pushed out bodily rather
               than left to sink. It costs a lookup, and only over a void or a
               riser, which is the only place the ball can be inside
               anything. */
            if (!land && !(b.y - brAir > hcAir.maxPadY && py > hcAir.maxPadY)) {
                var col = surfaceUnder(hole, b.x, b.z, Infinity);
                if (col && py >= col.y) {
                    land = col;             // came down on top of it
                } else if (col) {
                    if (inFace(hole, b.x, pz, b.y)) {
                        b.x = px; b.vx = -b.vx * C.RESTITUTION; events.bounce = true;
                    }
                    if (inFace(hole, px, b.z, b.y)) {
                        b.z = pz; b.vz = -b.vz * C.RESTITUTION; events.bounce = true;
                    }
                    // The corner, as on the ground: across a curved face the
                    // whole step can be in the rock when neither half of it
                    // is. Where the ball came from is still open air, so it
                    // goes back there; only a ball that was already inside is
                    // left for the shove.
                    if (inFace(hole, b.x, b.z, b.y)) {
                        if (!inFace(hole, px, pz, b.y)) {
                            b.x = px; b.vx = -b.vx * C.RESTITUTION;
                            b.z = pz; b.vz = -b.vz * C.RESTITUTION;
                            events.bounce = true;
                        } else {
                            ejectFromFace(hole, b, events);
                        }
                    }
                    land = surfaceUnder(hole, b.x, b.z, b.y);
                }
            }

            // The floor of the cup is cupContact's, with the rest of the hole.
            if (land && land.pad !== CUP_PAD && b.y - G3.ballR(hole) <= land.y) {
                b.y = land.y + G3.ballR(hole);
                if (!world.firstLand) world.firstLand = { x: b.x, y: b.y, z: b.z };
                // …and where the hop after it comes down: the tracer draws through one bounce.
                else if (!world.hopLand) world.hopLand = { x: b.x, y: b.y, z: b.z };
                if (world.touches && world.touches.length < 40) world.touches.push({ x: b.x, y: b.y, z: b.z, t: world.time });
                world.lift = 0;          // the flight is over; a hop is a plain arc
                world.air = 0;           // …and in the long game's air, a hop without spin
                var impact = -b.vy;
                var kick = springKick(world, land.pad);
                if (kick) {
                    // A launch pad keeps the run on: it is a thing you cross
                    // on the way somewhere, not a thing you land in.
                    world.sprung++;
                    b.vy = kick;
                    throwOff(land.pad, b);
                    events.sprung = land.pad;
                    if (land.pad.note) events.keyed = land.pad;
                } else {
                    var lands = landingOf(land.pad.kind, G3.longHole(hole));
                    var grip = landGrip(lands.grip, Math.max(0, impact));
                    if (land.pad.kind === 'rubber') {
                        /* A rubber face throws the ball back off itself, not
                           straight up: the fall is reflected about the face's
                           own normal, so a stone that leans turns a skip
                           towards the way it leans down (Ducks and Drakes,
                           v1.288.0). On a level stone it is exactly the rule
                           below. Every other surface keeps the plain one — a
                           green that kicked every pitch down its slope would
                           be a different game. */
                        var lg = padGrad(land.pad, b.x, b.z);
                        var nx = -lg.x, nz = -lg.z, nl = Math.sqrt(nx * nx + 1 + nz * nz);
                        nx /= nl; nz /= nl;
                        var ny = 1 / nl;
                        var vn = b.vx * nx + b.vy * ny + b.vz * nz;
                        var tx = b.vx - vn * nx, ty = b.vy - vn * ny, tz = b.vz - vn * nz;
                        var out = vn < 0 ? -vn * lands.bounce : 0;
                        b.vx = tx * grip + out * nx;
                        b.vz = tz * grip + out * nz;
                        b.vy = ty * grip + out * ny;
                    } else {
                        b.vx *= grip;
                        b.vz *= grip;
                        b.vy = impact * lands.bounce;
                    }
                }
                /* Backspin, spent on the first thing the ball touches. It is
                   taken off the ground speed rather than off the bounce,
                   because what a checked wedge does is arrive and stay — the
                   hop is the same hop and the run after it is not. */
                if (b.bite) {
                    b.vx *= (1 - b.bite);
                    b.vz *= (1 - b.bite);
                    b.bite = 0;
                }
                /* Most of the bend does not survive the ground. What is left
                   still shapes a second hop; nothing survives to the roll,
                   where the slope is the only thing entitled to steer.

                   It comes off a launch pad as well as off ordinary ground,
                   and deliberately: a trampoline is contact, and a shot that
                   kept its whole curve through one would come off the pad
                   bending exactly as hard as it arrived — which is not what
                   anything hitting anything does. */
                world.spin *= C.SPIN_LAND;
                events.land = true;
                if (b.vy < C.LAND_REST) {
                    b.vy = 0;
                    world.grounded = true;
                    world.inAir = false;    // rolling: the ground's physics now
                }
            }
        }

        collideWalls(world, dt, events);
        if (hole.solidGrid) collideSolid(world, events);
        if (hole.things) collideThings(world, wasY, events);

        /* And the pipes, after the walls have had their say — a mouth set into
           the floor beside a rail should swallow the ball that has just come
           off the rail, not the one that is still inside it. */
        if (world.warpFor > 0) world.warpFor -= dt;
        else if (hole.warps && takeWarp(world, events)) return;

        // …and the loops, on the same terms: after the walls.
        if (world.loopFor > 0) world.loopFor -= dt;
        if (hole.loops && takeLoop(world, events)) return;

        if (hole.cup) pinContact(world, events);
        if (cupContact(world, events, dt)) return;
        if (b.y - G3.ballR(hole) <= padCache(hole).maxWaterY && drown(world, events)) return;
        if (swallowed(world, events)) return;

        if (b.y < C.OOB_Y) {
            b.vx = b.vy = b.vz = 0;
            world.out = true;
            world.fell = true;      // off the world, not over a line (game.js startPenalty)
            world.moving = false;
            events.out = true;
            return;
        }
        /* …or off the edge of a sculpted hole's ground (`hole.edge`, set by
           portals.js → world for a `ghost` pad carrying a grid). The grid
           is all the ground there is; the world drawn round it runs on, so
           a ball rolled off the patch used to fall six units through that
           picture before OOB_Y ended the shot (b4-06, the moor: "Ball fell
           thru world" — a third of all tee shots over every line and club
           left a 24-unit patch). Now it is out the moment it drops below the
           ground at the nearest edge: flown over the line it flies on, and
           comes down out where it would have landed. */
        if (hole.edge) {
            var eg = hole.edge;
            if (b.x < eg.x0 || b.x > eg.x1 || b.z < eg.z0 || b.z > eg.z1) {
                var ex = Math.max(eg.x0, Math.min(eg.x1, b.x)), ez = Math.max(eg.z0, Math.min(eg.z1, b.z));
                var lip = surfaceTop(hole, ex, ez);
                /* A ball rolling on the ground is stopped on the edge rather
                   than let drop half its size through the world drawn there
                   (batch 7, Wool on the Thorn: "the ball fall thru solid
                   ground if you miss.. that shouldn't happen"). The world's
                   ground runs on past the patch, often higher than its last
                   row, and the ball was seen to sink into it. */
                var rolled = world.grounded || world.ranOff;
                if (lip && rolled) { b.x = ex; b.z = ez; b.y = lip.y + G3.ballR(hole); }
                if (!lip || rolled || b.y < lip.y + G3.ballR(hole) * 0.5) {
                    b.vx = b.vy = b.vz = 0;
                    world.out = true;
                    world.fell = true;
                    world.moving = false;
                    events.out = true;
                    return;
                }
            }
        }

        /* At rest — if the ground under the ball will hold it there.

           This is the one place static friction lives (CONFIG.HOLD). The drag
           above is proportional to speed and so has nothing to say about a
           stopped ball; asked on its own it would let one sit anywhere,
           including halfway up a ramp. So a slow ball is at rest when the lie
           beneath it is shallower than its surface's angle of repose, and
           otherwise it is not at rest at all — it creeps on downhill until it
           finds somewhere that is, which is what a ball does.

           Two timers cover the cases with no lie to ask. A ball that is not
           grounded has nothing under it to hold it — leaning on a rail, or
           perched on the lip of the cup with the green missing beneath — and
           settles on the short one. And a grounded ball that has crept at
           under walking pace for STUCK seconds is not on a hillside at all,
           it is jammed against something; without that backstop a ball wedged
           against a rail on a bank would run out the shot clock. */
        // In the cup it is at rest when cupContact says so.
        var stopSp = (hole && hole.estate && hole.estate.real) ? C.REAL_STOP_SPEED : C.STOP_SPEED;
        var slow = !(world.overCup && b.y < hole.cup.y) && speedOf(b) < stopSp;
        if (!slow) {
            world.slowFor = 0;
        } else {
            world.slowFor += dt;
            var settled;
            if (world.grounded) {
                var lie = surfaceUnder(hole, b.x, b.z, b.y + stepUp(hole));
                /* A travelator is never a lie that holds, whatever its
                   gradient says. The drag above is the only thing that ever
                   balances a belt, and drag is zero at zero speed — so without
                   this a ball that arrived slowly enough would be declared at
                   rest on a moving floor and sit there, which is both wrong
                   and the exact bug a player would report as "the belt is
                   broken". The STUCK backstop still catches a ball the belt is
                   holding against a wall, because that one really has stopped. */
                /* A well is a slope too, as far as holding the ball goes: its
                   pull over gravity is the gradient it is worth. */
                var wellSlope = 0;
                if (hole.wells) {
                    var wr = wellPull(hole, b.x, b.z);
                    wellSlope = Math.sqrt(wr.x * wr.x + wr.z * wr.z) / grav;
                }
                if (hole.magnets) {
                    var mr = magnetPull(hole, b.x, b.z);
                    wellSlope += Math.sqrt(mr.x * mr.x + mr.z * mr.z) / grav;
                }
                // On a tilted table it is at rest once it lies against something.
                if (lie && (lie.pad.tilt || lie.pad.pull)) settled = world.slowFor > 0.5;
                else settled = (lie && !lie.pad.push && !lie.pad.wind && !turning(hole, lie.pad) && !lie.pad.ferry &&
                        slopeAt(lie.pad, b.x, b.z) + wellSlope <= holdOf(lie.pad.kind, hole)) ||
                    world.slowFor > C.STUCK;
            } else {
                settled = world.slowFor > C.SLOPE_SETTLE;
            }
            // Nor while a row of dominoes is still falling, or in a dish about to throw it.
            if (settled && hole.bells && chainBusy(world)) settled = false;
            if (settled && lie && ((lie.pad.raft && rocking(world, lie.pad)) || lie.pad.ferry)) settled = false;
            // On a labyrinth the player may still move it: at rest once it has been left alone a while.
            if (settled && lie && lie.pad.raft && lie.pad.raft.tilt && world.slowFor < LEAN.still) settled = false;
            // On a beach it is waiting for the next wave.
            if (settled && lie && (lie.pad.surf || lie.pad.river)) settled = false;
            if (settled && hole.ryu && Math.hypot(b.x - hole.ryu.x, b.z - hole.ryu.z) < RYU.wide && b.y < hole.ryu.y + 1.5) settled = false;
            if (settled && hole.giant && b.y < hole.giant.y + 1.5 && Math.hypot(b.x - hole.giant.x, b.z - hole.giant.z) < GIANT.wide) settled = false;
            if (settled && hole.whirl && inWhirlsWay(hole.whirl, b)) settled = false;
            if (settled && hole.treb && Math.hypot(b.x - hole.treb.x, b.z - hole.treb.z) < TREB.wide && b.y < hole.treb.y + 1.5) settled = false;
            if (settled && hole.balloon && Math.hypot(b.x - hole.balloon.x, b.z - hole.balloon.z) < BALLOON.wide) settled = false;
            // A see-saw is on its way one way or the other.
            if (settled && lie && (lie.pad.saw || lie.pad.leaf)) settled = false;
            // …nor on a table where something is still rolling.
            if (settled && world.looseLive) settled = false;
            // On one of the clock's hours it is waiting for the cup to come round.
            if (settled && hole.hours && world.grounded && onHour(hole, b)) settled = false;
            // Come to rest in a saucer's beam, it is picked up.
            if (settled && hole.saucer && world.grounded && inBeam(hole.saucer, b)) { settled = false; boardSaucer(world, events); return; }
            if (settled && hole.flume && inFlume(hole.flume, b)) settled = false;
            // On a geyser's vent it is waiting for the next eruption.
            if (settled && hole.geyser && world.grounded && onGeyser(hole.geyser, b)) settled = false;
            // In a firing bat's path it is not at rest, it is waiting to be hit.
            if (settled && inSweep(hole, b.x, b.z)) settled = false;
            // …and in a turning ring's track it is waiting to be pushed off it.
            if (settled && inOrbit(hole, b.x, b.z)) settled = false;
            /* And on a crust it is not at rest, it is waiting for the melt:
               the shot is not over until the lava has had its say, so a
               ball that stops on the crust is a splash to the bot and the
               hole lab exactly as it is to the player watching it go. */
            var on = settled && hole.crusts && crustAt(hole, b.x, b.z);
            if (on && on.open < on.period) {      // The Whale stays up: she is ground
                var lw = waterAt(hole, b.x, b.z);
                if (lw && (lw.lava || lw.tide) && b.y - G3.ballR(hole) <= lw.y) settled = false;
            }
            if (settled) {
                b.vx = b.vy = b.vz = 0;
                if (world.moving) events.rest = true;
                world.moving = false;
                world.carry = world.firstLand ? Math.hypot(world.firstLand.x - world.origin.x, world.firstLand.z - world.origin.z) : 0;
                markOutOfBounds(world, events);
            }
        }
    }

    // Can this step touch the cup?
    function nearCup(hole, b, move) {
        var cup = hole.cup;
        if (!cup) return false;
        var dx = b.x - cup.x, dz = b.z - cup.z, reach = G3.holeR(hole) + G3.ballR(hole) + move;
        return dx * dx + dz * dz <= reach * reach && Math.abs(b.y - cup.y) <= G3.cupDepth(hole) + 2 * G3.ballR(hole) + move;
    }

    /* Subdivide dt so the ball never travels more than half its radius per
       step, which is what keeps it from crossing a wall between samples. The
       cap is a safety valve: at MAX_SUBSTEPS and full power a step is ~0.01
       units, far inside the margin. */
    /* ── multiball ──────────────────────────────────────────────────────

       A speed tile with `split` makes three balls of one, the other two
       turned that many radians to either side. Each of the two is a world of
       its own (`world.twins`), stepped by the same rules on the same hole, so
       rails, bumpers, drains and the cup are the same to all three. They do
       not meet each other.

       One dropped is the hole holed: the ball that did it changes places with
       the player's (`events.swapped`, which of the two it was), and from then
       on it is the player's. Otherwise the stroke goes on until all three are
       done, and the one that lies nearest the pin is played next; a ball that
       is lost costs nothing while another is on the table. */
    var TWIN_KEEPS = { hole: 1, twins: 1, origin: 1, time: 1, split: 1, waits: 1 };
    function swapTwin(world, i, events) {
        var w = world.twins[i], k, t;
        for (k in w) if (!TWIN_KEEPS[k]) { t = world[k]; world[k] = w[k]; w[k] = t; }
        (events.swapped || (events.swapped = [])).push(i);
    }
    function lostBall(w) { return w.out || w.splash; }
    function advance(world, dt, events) {
        var i, w, ev, live = 0, best, d, near;
        events = events || {};
        if (world.waits) world.time += dt;
        else advanceBall(world, dt, events);
        if (world.split && !world.twins && !done(world)) {
            world.twins = [];
            [-world.split, world.split].forEach(function (a) {
                var c = Math.cos(a), s = Math.sin(a), b = world.ball;
                w = cloneWorld(world);
                w.twins = null;
                w.touches = [];
                w.boostOn = world.boostOn;
                w.ball.vx = b.vx * c + b.vz * s;
                w.ball.vz = b.vz * c - b.vx * s;
                world.twins.push(w);
            });
            return events;
        }
        if (!world.twins || world.sunk) return events;
        for (i = 0; i < world.twins.length; i++) {
            w = world.twins[i];
            if (done(w)) continue;
            advanceBall(w, dt, ev = {});
            if (ev.bounce) events.bounce = true;
            if (ev.kicked) events.kicked = ev.kicked;
            if (ev.popped) events.popped = ev.popped;
            if ((w.holed || w.sunk) && !world.holed) {
                world.waits = false;
                swapTwin(world, i, events);
                if (ev.holed) events.holed = ev.holed;
                return events;
            }
            if (!done(w)) live++;
        }
        if (world.waits || done(world)) {
            if (live) {
                // The player's is down or lost first: it waits for the others,
                // or if it is lost one that still runs takes its place.
                if (lostBall(world)) {
                    for (i = 0; done(world.twins[i]); i++);
                    swapTwin(world, i, events);
                    events.out = events.splash = false;
                } else { world.waits = true; world.moving = true; }
            } else {
                best = -1;
                near = lostBall(world) ? Infinity : Math.hypot(world.ball.x - world.hole.cup.x, world.ball.z - world.hole.cup.z);
                world.twins.forEach(function (w, k) {
                    d = lostBall(w) ? Infinity : Math.hypot(w.ball.x - world.hole.cup.x, w.ball.z - world.hole.cup.z);
                    if (d < near) { near = d; best = k; }
                });
                world.waits = false;
                world.moving = false;
                if (best >= 0) { swapTwin(world, best, events); events.out = events.splash = false; }
            }
        }
        return events;
    }

    function advanceBall(world, dt, events) {
        events = events || {};
        if (world.sunk || world.splash || world.out) return events;
        world.age = (world.age || 0) + dt;

        var hole = world.hole, b = world.ball, sp = speedOf(b), br = G3.ballR(hole);
        var stepSize = br * 0.5, maxSteps = C.MAX_SUBSTEPS;
        /* Away from the cup and flagstick on a long/real hole, substepping at
           half of a 0.0116-unit ball radius hits MAX_SUBSTEPS on every frame
           of a 200 m drive. The smallest solid outside the cup is a tree trunk
           (r >= 0.25), so a coarser step in open flight/roll keeps identical
           cup physics while cutting long-shot substeps by ~6x. */
        if (G3.longHole(hole) && hole.cup) {
            var lip = G3.holeR(hole) + br + sp * dt, reach = lip + 0.35;
            if (Math.abs(b.x - hole.cup.x) > reach || Math.abs(b.z - hole.cup.z) > reach) {
                if (G3.realHole(hole)) stepSize = world.inAir ? 0.0232 : 0.045;
            }
        }
        var steps = Math.min(
            maxSteps,
            Math.max(1, Math.ceil(sp * dt / stepSize))
        );
        /* At the cup the ball is falling, rolling round an edge and knocking
           about, so the step is held to a fraction of the time it takes to
           fall its own radius as well as to a fraction of that radius. */
        var atCup = nearCup(hole, b, sp * dt);
        if (atCup) {
            steps = Math.min(C.MAX_SUBSTEPS * 3, Math.max(steps, Math.ceil(sp * dt / (br / 5)),
                Math.ceil(dt / (0.1 * Math.sqrt(br / gravityOf(hole))))));
        }
        var h = dt / steps, i;
        for (i = 0; i < steps; i++) {
            substep(world, h, events);
            // For whoever is drawing it: a cup is crossed in a step or two.
            if (atCup && events.path) events.path.push((i + 1) / steps, b.x, b.y, b.z);
            if (world.sunk || world.splash || world.out) break;
        }
        if (world.looseHit && done(world)) layLoose(world);
        return events;
    }

    function done(w) { return w.sunk || w.splash || w.out || !w.moving; }

    // Run a world forward until the ball stops, drowns, drops or falls off.
    // Used by the tests and the practice bot; the game advances per frame.
    function settle(world, maxSeconds, dt) {
        dt = dt || C.SIM_DT;
        var limit = Math.ceil((maxSeconds || C.MAX_SHOT_SECONDS) / dt), i;
        for (i = 0; i < limit; i++) {
            advance(world, dt);
            if (done(world)) break;
        }
        return world;
    }

    /* Does one shot get a ball out of where it lies? Played from `from` on a
       copy of the world: true if it drops, or comes to rest more than `reach`
       away on something playable; false if it comes back, stays, or ends in
       the water or out. The World Tour asks it of a stopped ball over every
       line and weight in the bag (game.js → the stuck check): a ball no shot
       moves is in a hazard, whatever the ground there looks like. */
    function escapes(hole, from, time, yaw, power, loft, bite, reach) {
        var w = createWorld(hole, from, time);
        if (!launch(w, yaw, power, loft, bite)) return false;
        settle(w, 12);
        if (w.sunk) return true;
        if (w.splash || w.out) return false;
        var dx = w.ball.x - from.x, dz = w.ball.z - from.z, r = reach === undefined ? 0.6 : reach;
        return dx * dx + dz * dz > r * r;
    }

    /* ── the drop ───────────────────────────────────────────────────────

       After the water the player may take the shot again from where the
       last was played (stroke and distance, what the game always did) or
       drop where the ball left the playable ground (game.js → the penalty
       card). This is where that is. Out of bounds is never offered it — that
       is stroke and distance only, Rule 18.2 — though the search itself
       answers for any track.

       `track` is the ball's path through the shot, in order, as game.js
       sampled it. The **crossing** is the last point on it over ground a
       ball may be played from: over land, not under water, inside the
       stakes, not on an `oob` pad or in a world's out cell. Flown over a
       pond, that is the bank it last crossed, the way the rule reads.

       From there, the nearest spot a ball will sit still and dry — no
       nearer the hole than the crossing — tried out to two club lengths
       round it and then back along the line it came in on. Each candidate is
       settled on a copy of the world from rest, so a bank too steep to hold a
       ball, or one that runs it back in, is not offered. Null when nothing
       is: the card then offers the replay only. */
    var DROP_RINGS = [0, 0.35, 0.7, 1.1, 1.6, 2.2];
    var DROP_BEARINGS = 12;

    function dryAt(hole, x, z) {
        var s = surfaceTop(hole, x, z);
        if (!s || s.pad.oob) return null;
        if (outOfBounds(hole, x, z) || outCell(hole, x, z)) return null;
        var eg = hole.edge;
        if (eg && (x < eg.x0 || x > eg.x1 || z < eg.z0 || z > eg.z1)) return null;
        var w = waterAt(hole, x, z);
        // Half the mini golf ball, at either size: a question about how far
        // the ground sits over the water, not about the ball (see stepUp).
        if (w && s.y <= w.y + C.BALL_R * 0.5) {
            if (!((w.lava || w.tide) && hole.crusts)) return null;
            var cr = crustAt(hole, x, z);
            if (!cr) return null;
        }
        if (hole.wells) {
            for (var i = 0; i < hole.wells.length; i++) {
                var wl = hole.wells[i], r = wl.core * 2 + G3.ballR(hole);
                if ((x - wl.x) * (x - wl.x) + (z - wl.z) * (z - wl.z) < r * r) return null;
            }
        }
        return s;
    }

    function restsAt(hole, x, z, time) {
        if (!dryAt(hole, x, z)) return null;
        var w = createWorld(hole, { x: x, z: z }, time);
        w.moving = true;
        settle(w, 3);
        if (w.sunk || w.splash || w.out || w.moving) return null;
        var b = w.ball, dx = b.x - x, dz = b.z - z;
        if (dx * dx + dz * dz > 0.25 * 0.25) return null;
        if (!dryAt(hole, b.x, b.z)) return null;
        /* …and it stays there when it is put down there. A ball that creeps
           to a stop on a bank passes the settle above, and the drop places
           the ball where it stopped, not where it was let go: on Homeward a
           line stop crept still beside the pond and, set down on that very
           spot, rolled in (v1.337.0). */
        var again = createWorld(hole, { x: b.x, y: b.y, z: b.z }, time);
        again.moving = true;
        settle(again, 5);
        var ax = again.ball.x - b.x, az = again.ball.z - b.z;
        if (again.sunk || again.splash || again.out || again.moving || ax * ax + az * az > 0.25 * 0.25) return null;
        return { x: b.x, y: b.y, z: b.z };
    }

    function dropSpot(hole, track, time) {
        if (!track || !track.length) return null;
        var i, k, at = -1;
        for (i = track.length - 1; i >= 0; i--) {
            if (dryAt(hole, track[i].x, track[i].z)) { at = i; break; }
        }
        if (at < 0) return null;
        var cross = track[at], cup = hole.cup;
        var far = cup ? Math.sqrt((cross.x - cup.x) * (cross.x - cup.x) + (cross.z - cup.z) * (cross.z - cup.z)) : Infinity;
        // The line in: the way the ball was travelling as it crossed, so the
        // first ring is laid back up it rather than on into the hazard.
        var back = { x: 0, z: -1 };
        for (k = at - 1; k >= 0; k--) {
            var bx = track[k].x - cross.x, bz = track[k].z - cross.z, bl = Math.sqrt(bx * bx + bz * bz);
            if (bl > 0.3) { back.x = bx / bl; back.z = bz / bl; break; }
        }
        var cands = [], seen = 0;
        for (i = 0; i < DROP_RINGS.length; i++) {
            var r = DROP_RINGS[i], n = r ? DROP_BEARINGS : 1;
            for (k = 0; k < n; k++) {
                // Bearing 0 is straight back up the line; then alternately
                // either side of it, so a tie goes to the spot behind.
                var j = k === 0 ? 0 : (k % 2 ? 1 : -1) * Math.ceil(k / 2);
                var a = Math.atan2(back.x, back.z) + j * Math.PI * 2 / DROP_BEARINGS;
                cands.push({ x: cross.x + Math.sin(a) * r, z: cross.z + Math.cos(a) * r, d: r + Math.abs(j) * 0.001 });
            }
        }
        // …and further back along the track, for a bank with no lie on it.
        for (k = at - 1; k >= 0 && seen < 40; k--) {
            var tx = track[k].x - cross.x, tz = track[k].z - cross.z, td = Math.sqrt(tx * tx + tz * tz);
            if (td <= DROP_RINGS[DROP_RINGS.length - 1]) continue;
            cands.push({ x: track[k].x, z: track[k].z, d: td + 10 });
            seen++;
        }
        for (i = 0; i < cands.length; i++) {
            var c = cands[i];
            if (cup) {
                var cd = Math.sqrt((c.x - cup.x) * (c.x - cup.x) + (c.z - cup.z) * (c.z - cup.z));
                if (cd < far || cd < G3.holeR(hole) * 3) continue;
            }
            var spot = restsAt(hole, c.x, c.z, time);
            // Where it settled, not where it was put, is what is no nearer.
            if (spot && cup && Math.sqrt((spot.x - cup.x) * (spot.x - cup.x) + (spot.z - cup.z) * (spot.z - cup.z)) < far - 0.05) spot = null;
            if (spot) {
                spot.cross = { x: cross.x, y: cross.y, z: cross.z };
                return spot;
            }
        }
        return null;
    }

    /* ── the line back ──────────────────────────────────────────────────

       dropSpot is one spot, the nearest lie by the crossing. The owner asked
       to choose it ("select the line for the drop — drag a slider on the
       screen for the placement"), and that is the other relief a penalty
       area gives (Rule 17.1d(2), back on the line): on the line from the
       hole through where the ball crossed, as far back as you like, so the
       next shot is played from a distance you would rather have.

       The line is a row of stops for the card's slider. The first is
       dropSpot's spot, so leaving the slider alone drops where the card
       always did. Then lies walked back along the line in steps sized to the
       hole, each settled from rest like the first and each further from the
       hole than the one before; a step whose point on the line will not hold
       a ball is tried a little to either side (inside a club length of it,
       which the rule allows) before it is given up.

       dropLine starts it from the first spot; walkLine walks it, `budget`
       settles at a time, and says whether there is more. A settle is a
       millisecond or so and a hole can want dozens, so the card walks it a
       slice a frame rather than freezing on the frame it opens. */
    var LINE_STOPS = 9;
    var LINE_STEPS = 16;
    var LINE_SIDE = [0, 0.5, -0.5, 1, -1];

    function dropLine(hole, first) {
        var cross = first.cross, cup = hole.cup;
        var line = { cross: cross, spots: [first], k: 1, s: 0, done: true };
        if (!cup || !cross) return line;
        var ox = cross.x - cup.x, oz = cross.z - cup.z, far = Math.sqrt(ox * ox + oz * oz);
        if (far < 1e-3) return line;
        line.dx = ox / far; line.dz = oz / far;
        line.step = Math.max(0.8, Math.min(6, far * 0.07));
        line.last = Math.sqrt((first.x - cup.x) * (first.x - cup.x) + (first.z - cup.z) * (first.z - cup.z));
        line.done = false;
        return line;
    }

    function walkLine(hole, line, time, budget) {
        var cup = hole.cup, left = budget || 1;
        while (!line.done && left > 0) {
            if (line.k > LINE_STEPS || line.spots.length >= LINE_STOPS) { line.done = true; break; }
            var back = line.step * line.k, side = LINE_SIDE[line.s];
            var x = line.cross.x + line.dx * back - line.dz * side;
            var z = line.cross.z + line.dz * back + line.dx * side;
            var found = false;
            if (dryAt(hole, x, z)) {
                left--;
                var spot = restsAt(hole, x, z, time);
                if (spot) {
                    var d = Math.sqrt((spot.x - cup.x) * (spot.x - cup.x) + (spot.z - cup.z) * (spot.z - cup.z));
                    // Further back than the last stop, by enough to be a choice.
                    if (d >= line.last + line.step * 0.5) {
                        spot.cross = line.cross;
                        line.spots.push(spot);
                        line.last = d;
                        found = true;
                    }
                }
            }
            if (found || ++line.s >= LINE_SIDE.length) { line.k++; line.s = 0; }
        }
        return !line.done;
    }

    function simulateShot(hole, from, yaw, power, loft, time, bite) {
        var w = createWorld(hole, from, time);
        if (!launch(w, yaw, power, loft, bite)) return w;
        return settle(w);
    }

    /* Sample the next few seconds of a shot for the aiming preview. It stops
       where the shot stops being a shot and starts being a roll — a landing,
       the water, the cup — because drawing the whole roll would turn the game
       into a calculator.

       A wall is the exception. If you are lined up against a rail then the
       rail *is* the shot, and stopping the dots at the paint tells you nothing
       about the half you actually care about. So the path rides through the
       first ricochet and carries on, the point where it turns is tagged
       `bounce` so the dots can mark the kiss, and the window is opened a
       little further so the way out is long enough to aim by — a ball that
       spends its whole window reaching the wall would otherwise come off it in
       three dots. A second wall inside that window is where honest prediction
       ends, so that is where it stops. */
    function previewPath(world, yaw, power, loft, seconds, bite, spin, topped) {
        var w = cloneWorld(world);
        if (!launch(w, yaw, power, loft, bite, topped)) return [];
        // A shaped shot (swing.js) bends from the clubface on; launch() clears
        // the spin, so it goes on after, exactly as the game plays it.
        w.spin = spin || 0;
        var pts = [{ x: w.ball.x, y: w.ball.y, z: w.ball.z }];
        var steps = Math.ceil((seconds || 0.7) / C.SIM_DT);
        var grant = Math.ceil(steps * 0.6);
        var turn = -1, i, ev, p;
        for (i = 0; i < steps; i++) {
            ev = advance(w, C.SIM_DT, {});
            // A pipe is where the prediction stops. Carrying on would draw a
            // dotted line straight across the hole from one mouth to the
            // other, which is a picture of the ball travelling through ground
            // it never touches. A loop is the same, and for a better reason
            // still: a line drawn round it would say whether the shot makes
            // the top, which is the one thing the loop is asking you.
            if (ev.warp || ev.loop) break;
            p = { x: w.ball.x, y: w.ball.y, z: w.ball.z };
            pts.push(p);
            if (ev.land || ev.splash || ev.sunk || ev.out || !w.moving) break;
            if (!ev.bounce) continue;
            // Contact can span two steps while the ball is still against the
            // wall; that is one ricochet, not two.
            if (turn >= 0 && i > turn + 1) break;
            if (turn < 0) { turn = i; p.bounce = true; steps += grant; }
        }
        return pts;
    }

    G3.physics = {
        isPost: isPost,
        poseRafts: poseRafts,
        crestAt: crestAt,
        poseBats: poseBats,
        flip: flip,
        moleAt: moleAt, wheelCar: wheelCar, wheelTurn: wheelTurn, trackAt: trackAt,
        looseCopy: looseCopy,
        brush: brush,
        flowAt: flowAt,
        poseCup: poseCup,
        isTrunk: isTrunk,
        youngPine: youngPine,
        foliage: foliage,
        TRUNK: TRUNK,
        inSweep: inSweep,
        inOrbit: inOrbit, launchAt: launchAt, LAUNCH: LAUNCH,
        maskHas: maskHas,
        padHeight: padHeight,
        padContains: padContains,
        mowEdge: mowEdge,
        lanePoint: lanePoint,
        laneCuts: laneCuts,
        laneOutline: laneOutline,
        padRadius: padRadius,
        crownTris: crownTris,
        surfaceUnder: surfaceUnder,
        lieTilt: lieTilt,
        lieTurn: lieTurn,
        magnetPull: magnetPull,
        surfaceTop: surfaceTop,
        thingTop: thingTop,
        waterAt: waterAt,
        crustAt: crustAt,
        crustSet: crustSet,
        bellState: bellState,
        turning: turning,
        throwerYaw: throwerYaw,
        LINK: LINK,
        tickBells: tickBells,
        bellDue: bellDue,
        bellGoal: bellGoal,
        gateOpen: gateOpen,
        crustPhase: crustPhase,
        fieldAt: fieldAt,
        wallBox: wallBox,
        runOffset: runOffset,
        movePeriod: movePeriod,
        circleBox: circleBox,
        wallPointVelocity: wallPointVelocity,
        ballTop: ballTop,
        createWorld: createWorld,
        flies: flies,
        liftFor: liftFor,
        hangTime: hangTime,
        airOf: airOf,
        airy: airy,
        bendTime: bendTime,
        airPace: airPace,
        cloneWorld: cloneWorld,
        launch: launch,
        overdraw: overdraw,
        deliver: deliver,
        lieCeiling: lieCeiling,
        fromLie: fromLie,
        lieOf: lieOf,
        lieSpin: lieSpin,
        playable: playable,
        spray: spray,
        sprayShot: sprayShot,
        advance: advance,
        pinContact: pinContact,
        settle: settle,
        done: done,
        simulateShot: simulateShot,
        escapes: escapes,
        dropSpot: dropSpot,
        dropLine: dropLine,
        walkLine: walkLine,
        dryAt: dryAt,
        previewPath: previewPath,
        speedOf: speedOf,
        groundSpeed: groundSpeed,
        frictionOf: frictionOf,
        wellPull: wellPull,
        rollOf: rollOf,
        sitOf: sitOf,
        landingOf: landingOf,
        holdOf: holdOf,
        gravityOf: gravityOf,
        stepUp: stepUp,
        padGrad: padGrad,
        slopeAt: slopeAt,
        outOfBounds: outOfBounds, inField: inField, outCell: outCell, clearOutsOnPlay: clearOutsOnPlay,
        fenceRects: fenceRects,
        warpUnder: warpUnder,
        warpPoint: warpPoint,
        warpPhase: warpPhase,
        warpLength: warpLength,
        cloneWarp: cloneWarp,
        loopFrame: loopFrame,
        loopPoint: loopPoint,
        loopBase: loopBase,
        springKick: springKick,
        STRIKER: STRIKER, leafLean: leafLean,
        cannonYaw: cannonYaw,
        millChute: millChute, balloonAt: balloonAt, TREB: TREB, WHIRL: WHIRL, GIANT: GIANT, FROG: FROG, frogAt: frogAt, DALA: DALA, dalaRun: dalaRun, dalaRear: dalaRear, dalaAt: dalaAt, TOZAN: TOZAN, tozanTrack: tozanTrack, tozanPoint: tozanPoint, tozanRun: tozanRun, tozanEnd: tozanEnd, DELVER: DELVER, delverRun: delverRun, delverUp: delverUp, delverAt: delverAt, GOOSE: GOOSE, gooseAt: gooseAt, gooseRun: gooseRun, whirlAt: whirlAt, whirlWide: whirlWide, trebAt: trebAt, trebSwing: trebSwing, ryuTrack: ryuTrack, ryuAt: ryuAt, ryuHead: ryuHead, RYU: RYU, BALLOON: BALLOON, rollAt: rollAt, rollTall: rollTall, rollBend: rollBend, ROLL: ROLL, humpTop: humpTop, HUMP: HUMP, snowRim: snowRim, snowRun: snowRun, snowRunAt: snowRunAt, onSnow: onSnow, cannonShot: cannonShot, CANNON: CANNON,
        saucerMark: saucerMark, saucerAt: saucerAt, SAUCER: SAUCER,
        dragonJaw: dragonJaw, trackAt: trackAt,
        geyserBlows: geyserBlows, geyserHeat: geyserHeat,
        holePadsAt: holePadsAt,
        holeWallsAt: holeWallsAt,
        holeWallsNear: holeWallsNear,
        makeGrid: makeGrid
    };

})(window.G3);
