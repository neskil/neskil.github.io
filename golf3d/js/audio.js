/* Synthesised sound effects — no audio files to ship, and nothing is created
   until the first putt, because browsers refuse to start an AudioContext
   before a gesture and a suspended context logs a warning on every load.

   Same shape as the 2D game's audio module, retuned: this course has bigger
   drops, so it needs a landing thud and a machinery hum the flat one did not.

   Three rules about when this file is allowed to make a sound, all of them
   about not being the tab somebody is hunting for:

   - **It starts muted.** A game that begins talking to a room is a game that
     gets closed, so the first visit is silent and the speaker chip is the
     invitation. After that the choice is remembered, whichever way it went.
   - **Nothing plays into a tab you are not looking at.** visibilitychange and
     the window's own focus duck the master gain to nothing and then suspend
     the whole context, so a backgrounded round costs no audio thread and,
     more to the point, makes no noise.
   - **The bed is quiet and the band is optional.** Everything routes through
     one master gain, which is the only thing mute, the duck and the fade have
     to touch — see `setAwake`.

   The music itself is in music.js, which owns the notes and knows nothing
   about the game; this file owns the context it plays into. */
(function (G3) {
    'use strict';

    var C = G3.CONFIG;
    var ctx = null;
    var master = null;       // everything, effects and bed and band alike
    var muted = true;        // …until localStorage says otherwise
    var music = true;
    var awake = true;        // false while the tab is hidden or unfocused

    try {
        // No stored preference is a first visit, and a first visit is silent.
        var storedMute = localStorage.getItem(C.MUTE_KEY);
        if (storedMute !== null) muted = storedMute === '1';
        music = localStorage.getItem(C.MUSIC_KEY) !== '0';
    } catch (e) { /* ignore */ }

    function ensure() {
        if (muted) return null;
        if (!ctx) {
            var AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return null;
            ctx = new AC();
            master = ctx.createGain();
            master.gain.value = awake ? 1 : 0;
            master.connect(ctx.destination);
        }
        // A hidden tab has no frames and no input, so nothing should be asking
        // — but a stray timer might, and waking the context to serve it is
        // exactly the noise this file is trying not to make.
        if (!awake) return null;
        if (ctx.state === 'suspended') ctx.resume();
        // The weather asked for a sound bed before there was a context to put
        // it in — which is always, since the weather is chosen when the hole
        // loads and the context cannot exist until the player has touched
        // something. First effect of the round is what actually starts it.
        if (pending && !bed) startBed();
        startMusic();
        return ctx;
    }

    function startMusic() {
        if (!music || muted || !ctx || !G3.music || G3.music.playing) return;
        G3.music.start(ctx, master);
    }

    /* Tab out, and the whole thing goes away: the master gain falls to nothing
       over a tenth of a second — a hard cut clicks — and once it has, the
       context is suspended, which stops the bed's loop, the band's clock and
       the audio thread with them. Coming back is the same in reverse, plus a
       nudge to music.js to stop counting from wherever its clock froze. */
    function setAwake(on) {
        if (awake === on) return;
        awake = on;
        if (!ctx || !master) return;
        var t = ctx.currentTime;
        master.gain.cancelScheduledValues(t);
        master.gain.setTargetAtTime(on ? 1 : 0, t, 0.04);
        if (on) {
            if (ctx.state === 'suspended') {
                var r = ctx.resume();
                if (r && r.then) r.then(function () { if (G3.music) G3.music.resync(); });
                else if (G3.music) G3.music.resync();
            } else if (G3.music) {
                G3.music.resync();
            }
        } else {
            // Long enough for the fade to finish, short enough that a glance
            // at another tab is silent by the time you get there.
            setTimeout(function () {
                if (!awake && ctx && ctx.state === 'running') ctx.suspend();
            }, 220);
        }
    }

    function watchFocus() {
        document.addEventListener('visibilitychange', function () {
            setAwake(!document.hidden);
        });
        // Alt-tabbing to another application leaves the tab visible, and it is
        // still the same "I am not here" the player means by it.
        window.addEventListener('blur', function () { setAwake(false); });
        window.addEventListener('focus', function () {
            if (!document.hidden) setAwake(true);
        });
    }
    watchFocus();

    function tone(freq, dur, type, gain, slideTo) {
        var c = ensure();
        if (!c) return;
        var o = c.createOscillator(), g = c.createGain();
        o.type = type || 'sine';
        o.frequency.setValueAtTime(freq, c.currentTime);
        if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, c.currentTime + dur);
        g.gain.setValueAtTime(0.0001, c.currentTime);
        g.gain.exponentialRampToValueAtTime(gain || 0.2, c.currentTime + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
        o.connect(g).connect(master);
        o.start();
        o.stop(c.currentTime + dur + 0.02);
    }

    // Filtered white noise, which is most of what a golf course sounds like:
    // sand, splashes and the thump of a ball into a cup.
    function noise(dur, freq, q, gain, type) {
        var c = ensure();
        if (!c) return;
        var n = Math.floor(c.sampleRate * dur);
        var buf = c.createBuffer(1, n, c.sampleRate);
        var d = buf.getChannelData(0), i;
        for (i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
        var src = c.createBufferSource();
        src.buffer = buf;
        var f = c.createBiquadFilter();
        f.type = type || 'bandpass';
        f.frequency.value = freq;
        f.Q.value = q || 1;
        var g = c.createGain();
        g.gain.value = gain || 0.2;
        src.connect(f).connect(g).connect(master);
        src.start();
    }

    /* ── the bed ────────────────────────────────────────────────────────

       Everything above is a sound that happens. This is the sound that is
       always happening: wind through the noise floor, and rain on top of it
       when there is rain. Both are the same second of looped white noise
       through different filters — a lowpass so narrow it is more of a hiss
       than a sound for the wind, and a bandpass up in the sibilance for the
       rain — with the wind's cutoff and gain riding a slow LFO so it breathes
       instead of sitting there.

       One buffer, two filters, two gains, and it never restarts: changing the
       weather ramps the gains and leaves the loop running, which is why a
       squall can arrive without a click. */
    var bed = null;
    var pending = null;

    function noiseLoop(c, seconds) {
        var n = Math.floor(c.sampleRate * seconds);
        var buf = c.createBuffer(1, n, c.sampleRate);
        var d = buf.getChannelData(0), i, last = 0;
        for (i = 0; i < n; i++) {
            // Brown-ish rather than white: a flat spectrum reads as static,
            // and the low end is what makes it read as air.
            last = (last + (Math.random() * 2 - 1) * 0.14) * 0.985;
            d[i] = last;
        }
        // Crossfade the tail into the head so the loop point is inaudible.
        var fade = Math.min(n >> 3, Math.floor(c.sampleRate * 0.25));
        for (i = 0; i < fade; i++) {
            var k = i / fade;
            d[i] = d[i] * k + d[n - fade + i] * (1 - k);
        }
        return buf;
    }

    function startBed() {
        var c = ctx;
        if (!c || bed) return;
        var src = c.createBufferSource();
        src.buffer = noiseLoop(c, 4);
        src.loop = true;

        var windF = c.createBiquadFilter();
        windF.type = 'lowpass';
        windF.frequency.value = 420;
        windF.Q.value = 0.6;
        var windG = c.createGain();
        windG.gain.value = 0;

        var rainF = c.createBiquadFilter();
        rainF.type = 'bandpass';
        rainF.frequency.value = 3200;
        rainF.Q.value = 0.35;
        var rainG = c.createGain();
        rainG.gain.value = 0;

        src.connect(windF).connect(windG).connect(master);
        src.connect(rainF).connect(rainG).connect(master);

        // The gust: one slow oscillator on the wind's gain and another, slower
        // still, on its cutoff. Nothing else in the game breathes, and without
        // this the wind is a fan.
        var lfo = c.createOscillator();
        lfo.frequency.value = 0.07;
        var lfoG = c.createGain();
        lfoG.gain.value = 0;
        lfo.connect(lfoG).connect(windG.gain);

        var lfo2 = c.createOscillator();
        lfo2.frequency.value = 0.041;
        var lfo2G = c.createGain();
        lfo2G.gain.value = 160;
        lfo2.connect(lfo2G).connect(windF.frequency);

        src.start();
        lfo.start();
        lfo2.start();
        /* Running water: two narrow bands of the same noise, each wandering
           on a clock of its own, which is a burble where one band is a tap
           left on. Silent until `brook` says there is some near the ball. */
        var brookG = c.createGain();
        brookG.gain.value = 0;
        brookG.connect(master);
        [[620, 1.6, 230, 0.83, 1.31], [1450, 2.2, 520, 1.27, 2.17]].forEach(function (b) {
            var f = c.createBiquadFilter();
            f.type = 'bandpass';
            f.frequency.value = b[0];
            f.Q.value = b[1];
            [b[3], b[4]].forEach(function (hz) {
                var o = c.createOscillator(), g = c.createGain();
                o.frequency.value = hz;
                g.gain.value = b[2] / 2;
                o.connect(g).connect(f.frequency);
                o.start();
            });
            src.connect(f).connect(brookG);
        });

        bed = { windG: windG, rainG: rainG, lfoG: lfoG, windF: windF, brookG: brookG };
        if (pending) applyBed(pending);
    }

    function applyBed(w) {
        if (!bed || !ctx) return;
        var t = ctx.currentTime;
        var wind = Math.max(0, Math.min(1, (w && w.wind) || 0));
        var rain = Math.max(0, Math.min(1, (w && w.rain) || 0));
        // Two seconds to cross over, which is about how long a hole takes to
        // load and long enough that nobody hears it happen.
        bed.windG.gain.cancelScheduledValues(t);
        // A third of what it was. The bed used to be the loudest thing in the
        // game and the only one that never stopped, which is the recipe for a
        // sound nobody can name and everybody wants off; under the band it is
        // air rather than hiss, and on a still hole it is barely there at all.
        bed.windG.gain.setTargetAtTime(0.003 + wind * 0.019, t, 0.9);
        bed.rainG.gain.cancelScheduledValues(t);
        bed.rainG.gain.setTargetAtTime(rain * 0.030, t, 0.9);
        bed.lfoG.gain.setTargetAtTime(0.002 + wind * 0.011, t, 0.9);
        bed.windF.frequency.setTargetAtTime(320 + wind * 520, t, 0.9);
        applyBrook();
    }

    var brook = 0;
    function applyBrook() {
        if (bed && ctx) bed.brookG.gain.setTargetAtTime(muted ? 0 : brook * 0.06, ctx.currentTime, 0.6);
    }

    /* ── birds ──────────────────────────────────────────────────────────

       One short phrase, then a long quiet: a bird that never stops is the hiss
       the bed was turned down for. Which kind sings is the theme's (life.js →
       sings); rain thins them out and a downpour sends them home. */
    var birds = null, birdTimer = 0, birdGap = 1;

    function whistle(at, f0, f1, dur, gain, out, type) {
        var o = ctx.createOscillator(), g = ctx.createGain();
        o.type = type || 'sine';
        o.frequency.setValueAtTime(f0, at);
        o.frequency.exponentialRampToValueAtTime(f1, at + dur);
        g.gain.setValueAtTime(0.0001, at);
        g.gain.exponentialRampToValueAtTime(gain, at + dur * 0.25);
        g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
        o.connect(g).connect(out);
        o.start(at);
        o.stop(at + dur + 0.02);
    }

    function sing(kind) {
        var c = ensure();
        if (!c) return;
        var t = c.currentTime + 0.05, far = 0.4 + Math.random() * 0.6, f = 0.92 + Math.random() * 0.16, i, out = master;
        if (c.createStereoPanner) {
            out = c.createStereoPanner();
            out.pan.value = Math.random() * 1.4 - 0.7;
            out.connect(master);
        }
        if (kind === 'gull') {
            var calls = 2 + Math.floor(Math.random() * 3);
            for (i = 0; i < calls; i++) whistle(t + i * 0.34, 1250 * f, 820 * f, 0.28, 0.016 * far, out, 'triangle');
            return;
        }
        var who = Math.random();
        if (who < 0.4) {            // a great tit: two notes, sawing
            for (i = 0; i < 6; i++) whistle(t + i * 0.17, (i % 2 ? 3300 : 4300) * f, (i % 2 ? 3250 : 4200) * f, 0.12, 0.014 * far, out);
        } else if (who < 0.75) {    // a blackbird: slow, low and fluted
            for (i = 0; i < 4; i++) {
                var n = [1900, 2350, 2100, 1700][(i + Math.floor(far * 4)) % 4] * f;
                whistle(t + i * 0.3, n, n * (i % 2 ? 1.12 : 0.9), 0.24, 0.02 * far, out);
            }
        } else {                    // a chaffinch: a run down the stairs
            for (i = 0; i < 9; i++) whistle(t + i * 0.085, (4600 - i * 230) * f, (4000 - i * 230) * f, 0.06, 0.013 * far, out);
        }
    }

    function nextBird(first) {
        clearTimeout(birdTimer);
        birdTimer = 0;
        if (!birds || muted) return;
        birdTimer = setTimeout(function () {
            // Never the thing that wakes the context: that is a press's.
            if (awake && ctx && ctx.state === 'running') sing(birds);
            nextBird();
        }, (first ? 2500 : 7000 + Math.random() * 11000) * birdGap);
    }

    // What the club is made of, as far as an ear can tell.
    var VOICE = { driver: 'wood', wood3: 'wood', pitch: 'wedge', wedge: 'wedge', lob: 'wedge', chipper: 'wedge', putter: 'putter', mallet: 'mallet' };

    var A = {
        /* The weather hands over its own record and the bed reads two numbers
           off it. Called on every hole load, whether or not there is a context
           yet: if there is not, the profile is remembered and the first putt
           of the round starts the loop. */
        ambience: function (w, sings) {
            pending = w || null;
            var rain = (w && w.rain) || 0;
            birdGap = rain > 0.1 ? 2.5 : 1;
            birds = rain > 0.6 ? null : sings || null;
            nextBird(true);
            if (muted) { if (bed) applyBed(null); return; }
            if (ctx && !bed) startBed();
            startMusic();
            applyBed(pending);
        },

        // How near the ball is to running water, 0 to 1 (game.js, syncBrook).
        brook: function (level) {
            if (Math.abs(level - brook) < 0.02 && (level || !brook)) return;
            brook = level;
            applyBrook();
        },

        /* The strike: the click of the face, a body that drops in pitch with
           the power behind it, and a thump you feel more than hear on a big
           one. What they are made of is the club's: the crack of a big hollow
           head, an iron's click and the turf after it, a wedge that is mostly
           turf, a putter's tick, a mallet's knock. Sand takes the click away. */
        putt: function (power, club, lie) {
            var p = Math.max(0.15, Math.min(1, power)), v = VOICE[club] || 'iron';
            if (v === 'putter') {
                noise(0.014, 2800, 1.6, 0.05 + p * 0.05);
                tone(900, 0.05, 'sine', 0.08 + p * 0.08, 740);
                tone(330, 0.07, 'triangle', 0.09 + p * 0.07, 200);
                return;
            }
            if (v === 'mallet') {
                noise(0.02, 1300, 1.2, 0.07 + p * 0.07);
                tone(450, 0.08, 'triangle', 0.14 + p * 0.1, 260);
                if (p > 0.45) tone(120, 0.12, 'sine', 0.05 + p * 0.08, 55);
                return;
            }
            var sand = lie === 'sand' || lie === 'beach', click = sand ? 0.35 : lie === 'rough' ? 0.65 : 1;
            if (v === 'wood') {
                noise(0.03, 3400 - p * 700, 1, (0.06 + p * 0.09) * click);
                tone(1250, 0.07, 'triangle', (0.04 + p * 0.07) * click, 760);
                tone(230 + p * 190, 0.12, 'triangle', 0.14 + p * 0.12, 65);
                if (p > 0.35) tone(95 + p * 40, 0.18, 'sine', 0.08 + p * 0.13, 40);
            } else if (v === 'wedge') {
                noise(0.03, 1900, 1.1, (0.05 + p * 0.05) * click);
                noise(0.1, 420, 0.8, 0.09 + p * 0.1, 'lowpass');
                tone(210 + p * 120, 0.08, 'triangle', 0.1 + p * 0.07, 70);
            } else {
                noise(0.028, 2700 - p * 600, 1.4, (0.07 + p * 0.09) * click);
                tone(1700, 0.035, 'triangle', (0.02 + p * 0.03) * click, 1300);
                tone(190 + p * 210, 0.1, 'triangle', 0.14 + p * 0.12, 60);
                noise(0.08, 380, 0.8, 0.04 + p * 0.09, 'lowpass');
                if (p > 0.45) tone(90 + p * 40, 0.16, 'sine', 0.05 + p * 0.1, 40);
            }
            if (sand) noise(0.24, 2400, 0.7, 0.05 + p * 0.06, 'highpass');
            else if (lie === 'rough') noise(0.13, 1200, 0.7, 0.03 + p * 0.05);
        },

        /* One notch of the ratchet as the shot is wound back. Quiet, short and
           rising, so a long pull sounds like a long pull. */
        tick: function (frac) {
            var p = Math.max(0, Math.min(1, frac));
            tone(420 + p * 620, 0.028, 'square', 0.022 + p * 0.03);
        },
        bounce: function (speed) {
            var p = Math.max(0.1, Math.min(1, speed / 12));
            tone(320 + p * 220, 0.06, 'square', 0.03 + p * 0.05, 180);
        },
        // Two balls meeting: a click for pool balls, a knock of wood for bowls (`r` is the struck one's radius).
        clack: function (speed, r) {
            var p = Math.max(0.12, Math.min(1, speed / 9)), wood = r > 0.3;
            tone(wood ? 420 : 1900, wood ? 0.07 : 0.03, 'triangle', 0.05 + p * 0.12, wood ? 170 : 1200);
            noise(wood ? 0.04 : 0.02, wood ? 700 : 3200, 1.6, 0.03 + p * 0.07);
        },
        // Through a brick wall: the thud, and the bricks coming down after it.
        smash: function (speed) {
            var p = Math.max(0.3, Math.min(1, speed / 12));
            tone(110, 0.14, 'triangle', 0.1 + p * 0.1, 55);
            noise(0.12, 900, 0.8, 0.12 + p * 0.1, 'lowpass');
            [90, 160, 250, 330].forEach(function (t) { setTimeout(function () { noise(0.04, 1500 + t * 3, 1.4, 0.05); }, t); });
        },
        // A pop bumper firing: the bell and the coil together, bright and
        // short, and the same whatever hit it, because the bumper decides.
        pop: function () {
            tone(1320, 0.09, 'triangle', 0.07, 1760);
            tone(660, 0.05, 'square', 0.035, 330);
        },
        land: function (speed) {
            var p = Math.max(0.1, Math.min(1, speed / 10));
            noise(0.07, 180 + p * 120, 1.2, 0.05 + p * 0.07, 'lowpass');
        },
        // The rattle of the rim: the ball catching the edge of the cup and
        // either dropping or being thrown back out.
        rim: function (speed) {
            var p = Math.max(0.1, Math.min(1, speed / 8));
            tone(520 + p * 260, 0.05, 'triangle', 0.05 + p * 0.06, 240);
            noise(0.05, 900, 2.5, 0.04 + p * 0.05);
        },
        // A club through nothing but air.
        brush: function (k) { noise(0.15, 1500 + 700 * k, 0.8, 0.03 + 0.05 * k, 'bandpass'); },
        whoosh: function () { noise(0.28, 700, 0.9, 0.12, 'bandpass'); },
        sand: function () { noise(0.22, 2600, 0.7, 0.09, 'highpass'); },
        /* The bag's inspect show (bag.js `inspect`), a beat at a time: the
           shing of steel drawn, the swish of a toss or a twirl, the slap of
           a catch, and a glint you can hear. */
        inspect: function (beat) {
            if (beat === 'draw' || beat === 'hero') {
                noise(0.3, 1400, 0.9, 0.07, 'bandpass');
                tone(1900, 0.32, 'triangle', 0.045, 2900);
                tone(3800, 0.22, 'sine', 0.02, 4400);
            } else if (beat === 'toss' || beat === 'twirl' || beat === 'swish') {
                noise(0.2, beat === 'swish' ? 1100 : 800, 1.1, 0.06, 'bandpass');
            } else if (beat === 'catch') {
                noise(0.06, 260, 1.2, 0.12, 'lowpass');
                tone(150, 0.12, 'sine', 0.12, 70);
                tone(2600, 0.16, 'triangle', 0.035, 2500);
            } else if (beat === 'tap') {
                // The putter swinging through, as a plumb bob: a soft tick.
                tone(1250, 0.05, 'triangle', 0.03, 1100);
                noise(0.12, 700, 1.4, 0.035, 'bandpass');
            } else if (beat === 'glint') {
                tone(2900, 0.14, 'sine', 0.035, 3600);
                tone(4350, 0.2, 'sine', 0.02, 5200);
            }
        },
        /* A pipe (physics.js, "the wormhole"): a falling thrum as the ball
           goes down the mouth, and a rising one with a breath of air as the
           sky opens over the exit. Two slid tones and a noise, no files. */
        warpIn: function (style) {
            if (style === 1) {
                // Hyperspace jump: crisp rising turbine + sub-bass punch.
                tone(160, 0.55, 'sawtooth', 0.045, 980);
                tone(110, 0.45, 'sine', 0.14, 42);
                noise(0.50, 2200, 1.4, 0.06, 'bandpass');
            } else if (style === 2) {
                // Warp speed ("engage"): twin-harmonic rising warp sweep.
                tone(180, 0.50, 'sine', 0.11, 640);
                tone(270, 0.48, 'triangle', 0.06, 960);
                noise(0.38, 1800, 2.0, 0.04, 'bandpass');
            } else if (style === 3) {
                // Wormhole slipstream: shimmering detuned glide.
                tone(240, 0.52, 'sine', 0.10, 110);
                tone(362, 0.48, 'triangle', 0.055, 185);
                noise(0.45, 1100, 1.1, 0.05, 'bandpass');
            } else {
                tone(220, 0.45, 'sine', 0.12, 55);
                tone(330, 0.3, 'triangle', 0.05, 90);
            }
        },
        // The flag going off like a rocket as the camera dives for the cup
        // (render.js → startDive): a climbing rasp over a rush of air.
        rocket: function () {
            tone(140, 0.6, 'sawtooth', 0.045, 1400);
            noise(0.7, 1600, 0.7, 0.07);
        },
        warpOpen: function (style) {
            if (style === 1) {
                // Dropping out of hyperspace: crisp downward snap + air rush.
                tone(540, 0.38, 'sine', 0.11, 78);
                noise(0.42, 1600, 0.9, 0.06);
            } else if (style === 2) {
                // Dropping out of warp: clean harmonic decel sweep.
                tone(520, 0.42, 'sine', 0.10, 160);
                tone(780, 0.32, 'triangle', 0.045, 240);
                noise(0.35, 1200, 1.2, 0.04);
            } else if (style === 3) {
                // Emerging from wormhole: airy rising bloom.
                tone(90, 0.48, 'sine', 0.12, 260);
                tone(182, 0.42, 'triangle', 0.05, 390);
                noise(0.45, 1100, 0.7, 0.05);
            } else {
                tone(48, 0.5, 'sine', 0.14, 140);
                noise(0.5, 900, 0.6, 0.05);
            }
        },
        splash: function () {
            noise(0.4, 900, 0.6, 0.2);
            tone(420, 0.35, 'sine', 0.1, 90);
        },
        // A ball skipping off the water, the n-th time: a short plip, higher each time.
        skim: function (n) {
            noise(0.08, 1500, 0.8, 0.12);
            tone(480 * Math.pow(1.12, Math.min(n, 8)), 0.09, 'sine', 0.09, 240);
        },
        /* Lava (physics → "lava, and the crust"): a hiss that falls away and
           a low glug, where water has its splash. */
        sizzle: function () {
            noise(0.7, 4200, 0.5, 0.16, 'highpass');
            noise(0.35, 700, 1.2, 0.08);
            tone(110, 0.4, 'sine', 0.08, 55);
        },
        out: function () {
            tone(300, 0.5, 'sawtooth', 0.08, 60);
        },
        sink: function () {
            noise(0.09, 260, 3, 0.16);               // the ball hitting the cup
            [523.25, 659.25, 783.99, 1046.5].forEach(function (f, i) {
                setTimeout(function () { tone(f, 0.22, 'sine', 0.13); }, 70 + i * 85);
            });
        },
        // The Easter egg's rubber ducks (celebrate.js 'cele-ducks'): a squeeze, and the big one's quack.
        squeak: function () {
            var f = 1150 + Math.random() * 500;
            tone(f, 0.07, 'square', 0.035, f * 1.35);
            setTimeout(function () { tone(f * 1.3, 0.09, 'square', 0.03, f * 0.85); }, 60);
        },
        quack: function () {
            tone(420, 0.16, 'sawtooth', 0.09, 250);
            noise(0.14, 900, 2.5, 0.05);
            setTimeout(function () { tone(400, 0.18, 'sawtooth', 0.08, 230); }, 190);
        },
        // An adder rearing up (snakes.js).
        hiss: function () { noise(0.7, 5200, 0.8, 0.045); },
        // The caddie companion (critter.js, what its acts `say`): quiet, since it has a lot to say.
        critter: function (what) {
            var f = 1 + (Math.random() - 0.5) * 0.12;
            if (what === 'honk') {
                tone(330 * f, 0.17, 'sawtooth', 0.05, 415 * f);
                tone(495 * f, 0.15, 'square', 0.014, 560 * f);
                noise(0.10, 1100, 2.5, 0.025);
            } else if (what === 'tap') { noise(0.03, 2600, 3, 0.09); tone(900 * f, 0.03, 'triangle', 0.03, 500 * f); }
            else if (what === 'creak') tone(140 * f, 0.4, 'sawtooth', 0.022, 230 * f);
            else if (what === 'squelch') { noise(0.12, 700, 4, 0.08); tone(210 * f, 0.12, 'sine', 0.05, 420 * f); }
            else if (what === 'chime') [660, 990, 1320].forEach(function (n, i) { setTimeout(function () { tone(n * f, 0.5, 'sine', 0.03); }, i * 90); });
            // Two notes a hair apart, so that they beat against each other.
            else if (what === 'vision') { tone(220, 1.6, 'sine', 0.05, 330); tone(223, 1.6, 'sine', 0.05, 336); tone(880 * f, 1.2, 'sine', 0.012, 1320 * f); }
            else if (what === 'fizzle') { tone(520 * f, 0.5, 'triangle', 0.04, 130 * f); noise(0.25, 900, 1.5, 0.02); }
            else if (what === 'plop') { tone(300 * f, 0.14, 'sine', 0.07, 760 * f); noise(0.3, 1300, 0.9, 0.05); }
            else if (what === 'pop') { tone(420 * f, 0.07, 'sine', 0.10, 1100 * f); noise(0.03, 1800, 1.5, 0.05); }
            else if (what === 'gulp') { tone(330 * f, 0.13, 'sine', 0.08, 120 * f); setTimeout(function () { tone(150 * f, 0.12, 'sine', 0.06, 260 * f); }, 150); }
            else if (what === 'pour') noise(1.5, 950, 1.1, 0.035);
            else if (what === 'sift') noise(1.5, 4200, 0.7, 0.022);
            else if (what === 'pat') noise(0.07, 480, 1.2, 0.09, 'lowpass');
            // The air going out of a frog.
            else if (what === 'pfft') { tone(210 * f, 0.7, 'sawtooth', 0.035, 95 * f); noise(0.7, 1500, 1.2, 0.03); }
            else if (what === 'grunt') tone(170 * f, 0.22, 'sawtooth', 0.04, 120 * f);
            else if (what === 'ribbit' || what === 'croak') {
                // A run of short pulses, the second half higher; a croak only goes down.
                var low = what === 'croak' ? 120 : 190;
                for (var i = 0; i < 6; i++) (function (n) {
                    setTimeout(function () { tone((what === 'croak' ? low - n * 5 : low + (n > 2 ? 130 : 0) + n * 8) * f, 0.035, 'sawtooth', 0.045, low * f); }, n * 32);
                })(i);
            } else if (what === 'eep') tone(1500 * f, 0.22, 'sine', 0.035, 850 * f);
            else { tone(1250 * f, 0.06, 'sine', 0.045, 1750 * f); setTimeout(function () { tone(1500 * f, 0.07, 'sine', 0.035, 1900 * f); }, 80); }
        },
        /* A bronze bell as big as a shed (Bellwater). A bell's partials are not
           a chord: the hum an octave under, a minor third in the middle, and
           the high ones gone first. `n` is which bell of a peal. */
        bell: function (n, speed) {
            var f = [196, 246.9, 293.7][n || 0], p = Math.max(0.45, Math.min(1, (speed || 6) / 9));
            [[0.5, 5, 0.05], [1, 3.8, 0.1], [1.19, 2.8, 0.055], [1.5, 1.9, 0.035], [2, 2.4, 0.06], [2.74, 1.0, 0.03], [3.76, 0.5, 0.022], [5.4, 0.22, 0.02]]
                .forEach(function (q) { tone(f * q[0], q[1], 'sine', q[2] * p); });
            noise(0.05, 2400, 1, 0.05 * p);
        },
        // A wooden domino going over on the next: number `i` of the row, up a scale of wood blocks.
        domino: function (i) {
            var f = 392 * Math.pow(2, [0, 2, 4, 7, 9][i % 5] / 12 + Math.floor(i / 5) % 4 * 0.5);
            tone(f, 0.09, 'triangle', 0.07);
            noise(0.025, 1900 + (i % 3) * 300, 1.4, 0.07);
        },
        // Into the mill race: a plop, and old timber taking the weight.
        mill: function () {
            noise(0.3, 900, 0.7, 0.16, 'lowpass');
            tone(420, 0.12, 'sine', 0.12, 180);
            tone(92, 0.9, 'triangle', 0.09, 70);
        },
        // The dragon wakes: water, a rising growl, and a gong a long way off.
        ryu: function () {
            noise(1.1, 900, 0.5, 0.24, 'lowpass');
            tone(62, 1.5, 'sawtooth', 0.1, 138);
            tone(93, 1.4, 'triangle', 0.12, 196);
            noise(1.8, 260, 0.8, 0.28, 'lowpass');
            tone(196, 2.4, 'sine', 0.07, 192);
            tone(294.7, 1.9, 'sine', 0.04, 290);
        },
        // The Dala horse: a whinny that shakes on its way down, then wooden hooves.
        neigh: function () { [[620, 980], [980, 760], [840, 700], [760, 610], [680, 520], [560, 400], [430, 300]].forEach(function (f, i) { setTimeout(function () { tone(f[0], 0.11, 'sawtooth', 0.09, f[1]); }, i * 85); }); },
        gallop: function () { for (var k = 0; k < 13; k++) [0, 95, 180].forEach(function (d, j) { setTimeout(function () { tone(j === 2 ? 240 : 300, 0.05, 'triangle', 0.2, 150); noise(0.03, 1500, 3, 0.12); }, 120 + k * 390 + d); }); },
        // The mountain train: two strokes of the bell and its horn, then wheels over the joints for a leg.
        tozan: function () { tone(1320, 0.5, 'sine', 0.16); tone(2640, 0.3, 'sine', 0.05); setTimeout(function () { tone(1320, 0.6, 'sine', 0.16); tone(2640, 0.3, 'sine', 0.05); }, 260); },
        tozanGo: function () {
            tone(392, 0.28, 'triangle', 0.13); tone(494, 0.28, 'triangle', 0.11);
            for (var k = 0; k < 7; k++) [0, 90].forEach(function (d) { setTimeout(function () { noise(0.05, 700, 2.2, 0.2); tone(118, 0.05, 'square', 0.05); }, 260 + k * 310 + d); });
        },
        // The mole: earth on the move under the grass, then a burst of it.
        delve: function () { for (var k = 0; k < 21; k++) setTimeout(function () { noise(0.26, 150 + 90 * Math.random(), 0.9, 0.34); if (Math.random() < 0.5) noise(0.05, 900, 1.2, 0.08); }, k * 200); },
        delveUp: function () { noise(0.5, 260, 0.7, 0.5); tone(70, 0.3, 'sine', 0.3, 45); },
        // The wild geese: a honk as the ball is taken, then the flock answering over the beat of wings.
        goose: function () { tone(330, 0.13, 'sawtooth', 0.12, 470); setTimeout(function () { tone(480, 0.24, 'sawtooth', 0.14, 310); }, 120); },
        gooseUp: function () {
            [0, 420, 700, 1300, 2100, 2500, 3600, 4700, 5900].forEach(function (d, i) {
                setTimeout(function () { var f = 300 + 47 * (i * 3 % 5); tone(f, 0.1, 'sawtooth', 0.07, f * 1.4); setTimeout(function () { tone(f * 1.45, 0.2, 'sawtooth', 0.08, f * 0.95); }, 95); }, d);
            });
            for (var k = 0; k < 7; k++) setTimeout(function () { noise(0.22, 420, 0.8, 0.22); }, k * 330);
        },
        // The frog: a slap of the tongue and a gulp, a croak as it goes, the pad taking its weight, and a pop.
        frog: function () {
            noise(0.07, 2200, 1.2, 0.35);
            setTimeout(function () { tone(260, 0.16, 'sine', 0.25, 90); }, 330);
        },
        frogLeap: function () {
            for (var i = 0; i < 7; i++) setTimeout(function () { tone(118, 0.045, 'sawtooth', 0.09, 104); noise(0.04, 480, 3, 0.12); }, i * 42);
        },
        frogDown: function () { noise(0.5, 620, 0.7, 0.4); tone(86, 0.25, 'sine', 0.2, 52); },
        frogSpit: function () { tone(190, 0.12, 'sine', 0.3, 520); noise(0.08, 1300, 1, 0.3); },
        // The giant: stone grinding on stone and a deep hum, then the tree through the air and the crack of it.
        giant: function () {
            noise(1.7, 130, 0.9, 0.4);
            tone(62, 1.5, 'sine', 0.16, 48);
            tone(93, 1.3, 'triangle', 0.05, 70);
        },
        giantSwing: function () {
            noise(0.5, 520, 1.1, 0.4);
            setTimeout(function () { noise(0.09, 1500, 0.8, 0.6); tone(120, 0.25, 'sine', 0.28, 50); }, 440);
        },
        // Up in the whirlwind: air going round, faster and faster.
        whirl: function () {
            noise(3.6, 420, 0.8, 0.3);
            noise(1.2, 700, 1.6, 0.14);
            tone(150, 3.5, 'sine', 0.05, 420);
            tone(226, 3.4, 'triangle', 0.025, 640);
        },
        // The trebuchet: a ball in the leather, then the trigger, the weight coming down and the air torn.
        treb: function () {
            noise(0.12, 700, 0.8, 0.2, 'lowpass');
            tone(74, 1.2, 'sawtooth', 0.03, 96);
            noise(1.1, 340, 6, 0.1);
        },
        heave: function () {
            noise(0.07, 1500, 1.2, 0.3);
            tone(110, 0.8, 'triangle', 0.14, 52);
            noise(1.0, 620, 0.7, 0.3);
            noise(0.5, 180, 0.7, 0.3, 'lowpass');
        },
        // A balloon's burner, twice, and the wicker taking the weight.
        burner: function () {
            tone(130, 0.2, 'triangle', 0.08, 90);
            noise(1.7, 420, 0.6, 0.26, 'lowpass');
            noise(1.7, 1500, 0.5, 0.06);
        },
        // Against cloth full of air.
        cloth: function () {
            noise(0.2, 320, 0.7, 0.24, 'lowpass');
            tone(84, 0.26, 'sine', 0.16, 58);
        },
        // Into the bay, where it floats.
        plop: function () {
            noise(0.22, 1100, 0.7, 0.16, 'lowpass');
            tone(460, 0.14, 'sine', 0.12, 170);
        },
        // A big wave picking the ball up: a long roar that swells and goes over.
        breaker: function () {
            noise(3.8, 260, 0.5, 0.34, 'lowpass');
            noise(2.6, 900, 0.5, 0.1);
            noise(1.2, 2600, 0.6, 0.05);
        },
        // The monster, struck on the back: a slap of wet hide and a surprised low call.
        monster: function () {
            noise(0.14, 520, 0.8, 0.2, 'lowpass');
            tone(150, 0.9, 'sawtooth', 0.05, 62);
            tone(76, 1.2, 'sine', 0.2, 118);
        },
        // A slab of snow breaking away, and the roar of it going down.
        avalanche: function () {
            noise(0.12, 1500, 0.7, 0.16);
            tone(58, 1.1, 'sine', 0.2);
            noise(3.6, 190, 0.5, 0.42, 'lowpass');
            noise(3.0, 700, 0.5, 0.09);
        },
        // Something big and flat landing: a book, a door.
        thump: function () {
            tone(92, 0.22, 'sine', 0.2);
            noise(0.09, 420, 0.8, 0.14, 'lowpass');
        },
        gate: function () {
            [0, 70, 140, 210, 280].forEach(function (t, i) { setTimeout(function () { noise(0.06, 300 + i * 40, 1.2, 0.09, 'lowpass'); }, t); });
        },
        /* An instrument played by the ball (Encore Hall): a key it rolls on
           to, a bar or a drum it strikes (courses.js `note`). `n` is the
           note — a pitch and a voice — and the speed sets how hard it is
           played, so a ball creeping over the keys plays them softly. */
        note: function (n, speed) {
            var f = n.f, p = Math.max(0.25, Math.min(1, (speed || 3) / 7));
            switch (n.voice) {
                case 'piano':
                    tone(f, 1.1, 'triangle', 0.11 * p);
                    tone(f * 2, 0.45, 'sine', 0.035 * p);
                    break;
                case 'bar':           // a xylophone's bar: wood, bright and short
                    tone(f, 0.4, 'sine', 0.13 * p);
                    tone(f * 3.98, 0.07, 'sine', 0.045 * p);
                    break;
                case 'pluck':
                    tone(f, 0.7, 'triangle', 0.09 * p);
                    tone(f * 2, 0.18, 'sawtooth', 0.012 * p);
                    break;
                case 'brass':
                    tone(f, 0.32, 'sawtooth', 0.045 * p);
                    tone(f * 0.5, 0.32, 'square', 0.02 * p);
                    break;
                case 'drum':          // a tom or the kick: a thump that falls in pitch
                    tone(f, 0.32, 'sine', 0.26 * p, f * 0.55);
                    noise(0.05, 500, 1, 0.06 * p, 'lowpass');
                    break;
                case 'taiko':         // the great drum: a skin two metres across and the wood behind it
                    tone(f, 1.3, 'sine', 0.5, f * 0.62);
                    tone(f * 1.6, 0.35, 'sine', 0.22, f * 0.9);
                    noise(0.09, 420, 0.8, 0.22, 'lowpass');
                    break;
                case 'snare':
                    noise(0.2, 1900, 0.7, 0.16 * p);
                    tone(f, 0.08, 'triangle', 0.06 * p, f * 0.8);
                    break;
                case 'cymbal':
                    noise(0.9, 6500, 0.5, 0.07 * p, 'highpass');
                    noise(0.3, 3200, 2, 0.03 * p);
                    break;
                default:
                    tone(f, 0.4, 'sine', 0.1 * p);
            }
        },
        ace: function () {
            [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach(function (f, i) {
                setTimeout(function () { tone(f, 0.35, 'triangle', 0.15); }, i * 90);
            });
        },
        toggleMute: function () {
            muted = !muted;
            try { localStorage.setItem(C.MUTE_KEY, muted ? '1' : '0'); } catch (e) { /* ignore */ }
            // The bed and the band are loops, not effects: muting has to reach
            // in and stop them, because nothing is going to stop asking.
            if (muted) {
                if (G3.music) G3.music.stop();
                applyBed(null);
                nextBird();
            } else {
                // Unmuting is the gesture the context has been waiting for, so
                // this is where a first-visit round actually gets its sound.
                ensure();
                applyBed(pending);
                nextBird(true);
                startMusic();
            }
            return muted;
        },
        isMuted: function () { return muted; },

        /* The band, separately. Some people want a course with weather on it
           and nothing else, and "sound" and "music" being one switch is how you
           end up with neither. */
        toggleMusic: function () {
            music = !music;
            try { localStorage.setItem(C.MUSIC_KEY, music ? '1' : '0'); } catch (e) { /* ignore */ }
            if (!music) { if (G3.music) G3.music.stop(); }
            else { ensure(); startMusic(); }
            return music;
        },
        hasMusic: function () { return music; }
    };

    G3.audio = A;

})(window.G3);
