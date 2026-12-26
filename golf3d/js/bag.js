/* The bag: the club picker, modelled rather than laid out.

   Built to the real thing's proportions, because the first pass was drawn from
   memory and came out looking like a bin: a cart bag is about 35 inches tall
   with a 9 to 10.5 inch cuff — call it four times as tall as it is wide, where
   mine had been under two — and it holds a 45 inch driver, 35.5 inch wedges and
   a 34 inch putter. Those are the numbers below, in metres, which is why the
   driver towers over the rest of the heads and the putter barely clears the
   cuff. Sources are in the README.

   It is furniture, not course — it stands in front of the camera rather than on
   the green, at a fixed offset in camera space, so it never occludes the hole,
   never has to be dodged, and never pretends to be something the ball could
   hit. That is why it lives here and not in render.js: render.js draws the
   world the simulation knows about, and this file draws a thing the simulation
   has never heard of.

   Clubs are built from `CONFIG.CLUBS`, and each head is tilted by that club's
   own loft — so the difference between the driver and the wedge is not a label,
   it is the angle of the face you are looking at. Add a fifth club to the
   config and it appears in the bag, in the fan, with a label, pickable.

   Interaction: the bag sits low in the corner, mostly off the bottom of the
   screen, showing only its cuff and the heads standing in it — enough to say
   "your clubs are here" and small enough to ignore. Click it and the clubs
   come *out* of the bag and line up across the middle of the view, each turning
   slowly so the face can be seen from every side, and the club under the
   pointer is named and explained above them (that part is DOM, in game.js —
   text belongs in text). Click one to take it and they drop back in the bag.
   Everything the mouse can do here the number keys can do too. */
(function (G3) {
    'use strict';

    var C = G3.CONFIG;

    var B = {
        rig: null,           // the bag, parked in the corner
        side: -1,            // which corner: -1 the left, 1 the right (`setSide`)
        clubRig: null,       // the clubs, which travel out of it
        clubs: [],           // { group, meshes, label, target, now }
        pickables: [],
        expanded: false,
        settled: false,        // shut, still, and nothing left to ease
        selected: null,
        ray: null,
        ndc: null,
        ready: false,
        hover: null,
        // Where the rig is, as a blend between tucked away and front and
        // centre. Everything about the open state is this number.
        open01: 0,
        // How the open row is arranged, and how big it can be — both read off
        // the shape of the screen, so they are recomputed rather than baked.
        cols: 0,
        openScale: 2,
        openY: -0.26,
        crest: 1.31          // how tall the bag stands with its clubs in it
    };

    /* ── colour ────────────────────────────────────────────────────────── */

    /* Every colour below is written in sRGB — the same hex the stylesheet uses
       — and converted here, once, at the point it is written.

       This is not a nicety. three.js at r128 hands a material colour to the
       shader untouched and then encodes the finished frame to sRGB on the way
       out, so a colour written dark is lit as though it were much lighter and
       leaves lighter still: #2a3138 leather came back off the screen as a mid
       grey. That is the whole reason the bag read as a beige bucket rather
       than the black cart bag it was modelled as, and why four clubs whose
       heads are three different greys all arrived the same shade of white.
       Converting on the way in puts the written palette back on the screen. */
    function ink(hex) { return new THREE.Color(hex).convertSRGBToLinear(); }

    /* A canvas is drawn in sRGB too, and three.js will decode it for us if it
       is told what it is holding. Without this the labels come out of the same
       double-encoding the materials did: pale, washed and low in contrast. */
    function srgbCanvas(cv) {
        var t = G3.paperTex(cv);
        if (THREE.sRGBEncoding !== undefined) t.encoding = THREE.sRGBEncoding;
        t.anisotropy = 4;
        return t;
    }

    /* One typeface, in two weights, for every word this file draws — the
       names on the club cards and the maker's patch on the bag alike. What
       the first pass did instead, and why it did not work, is under `labels`
       below. */
    var FACE = '"Barlow Semi Condensed", system-ui, -apple-system, "Segoe UI", sans-serif';
    var FIGS = '"JetBrains Mono", ui-monospace, "SFMono-Regular", monospace';

    /* One palette per club, and it is the same palette everywhere the club
       appears: the ring on its ferrule in the bag, the paint on the head
       itself, the halo behind it when it is in hand, its name on its label,
       and the two figures under the name. Four coloured rings standing in
       the cuff is what makes the shut bag read as four *different* clubs at a
       glance — and it is already the picker's legend before the picker opens.

       `steel` and `shine` are the second half of that, and they were what the
       row was missing. Colour on a ferrule two millimetres tall is a legend;
       colour on the *head* is what tells four clubs apart at the size a phone
       shows them, and a real bag does it the same way — a driver crown is
       painted near black, an iron is polished chrome, a lob wedge is a dull
       raw finish that deliberately does not flash. Three finishes, not one
       grey, and the difference is a shade and a shininess rather than a new
       material per club.

       Two of these are new because two clubs had no entry at all: `look()`
       falls back to the pitch's green, so the mallet and the checker — both
       handed out a hole at a time — arrived wearing another club's colour on
       a hole where they are the only unfamiliar thing in the bag. */
    /* `finish` is the third of them, and it is what a shade and a shininess
       could never say on their own: a polished head *reflects the place it is
       standing*, and a brushed one smears the same reflection into a streak.
       Both are envMap work rather than colour work — see `studioEnv` — and
       naming the finish here is what keeps one club's look in one line.

       The wedge is chrome now rather than the raw grey it was. That entry
       used to carry the whole job of telling it from the iron, on a shade of
       grey four millimetres tall; it is told apart by its *shape* now — its
       own high-toed outline and a sole you can see the bounce on — which
       reads at any size, and it frees the finish to be the mirror a real
       chrome wedge is. The iron takes the brushed one in its place, which is
       what a players' blade actually wears. */
    var CLUB_LOOK = {
        putter:  { name: '#7dd3fc', metal: 0x38bdf8, steel: 0x515f72, shine: 34, finish: 'satin' },
        driver:  { name: '#8ab4ff', metal: 0x1f6fff, steel: 0x2f3b4f, shine: 82, finish: 'pvd' },
        wood3:   { name: '#f87171', metal: 0xef4444, steel: 0x2f3b4f, shine: 82, finish: 'pvd' },
        iron5:   { name: '#fdba74', metal: 0xf97316, steel: 0x9aa6b4, shine: 76, finish: 'brushed' },
        iron:    { name: '#c4b5fd', metal: 0x8b5cf6, steel: 0x9aa6b4, shine: 76, finish: 'brushed' },
        iron9:   { name: '#fda4af', metal: 0xf43f5e, steel: 0x9aa6b4, shine: 76, finish: 'brushed' },
        pitch:   { name: '#86efac', metal: 0x22c55e, steel: 0x929daa, shine: 70, finish: 'satin' },
        chipper: { name: '#bef264', metal: 0x65a30d, steel: 0x929daa, shine: 70, finish: 'satin' },
        wedge:   { name: '#fde68a', metal: 0xeab308, steel: 0x76828f, shine: 96, finish: 'chrome' },
        lob:     { name: '#e2e8f0', metal: 0xcbd5e1, steel: 0x64748b, shine: 88, finish: 'chrome' },
        mallet:  { name: '#f0abfc', metal: 0xc026d3, steel: 0x4a5568, shine: 30, finish: 'satin' },
        checker: { name: '#5eead4', metal: 0x14b8a6, steel: 0x8d97a3, shine: 24, finish: 'brushed' }
    };
    function look(id) { return CLUB_LOOK[id] || CLUB_LOOK.pitch; }

    /* What each finish does to the metal, and all four are now the same two
       numbers: how much of it is metal, and how rough that metal is.

       They used to be a reflectivity, a shininess and a highlight colour,
       which is the Phong way of saying it — a blend between a painted colour
       and a reflected room, with a hand-picked specular on top to stop three
       lamps turning every head into a white dot. The heads are standard
       (metalness/roughness) materials now, so the two numbers *are* the
       finish: at `metalness: 1` there is no painted colour left to blend
       with, the colour tints the reflection itself the way a real metal
       does, and `roughness` blurs the room rather than dimming it. That is
       the difference between a club that is grey where it is not shiny and
       one that is dark where the room is dark — which is what metal looks
       like.

       Nothing is perfectly smooth. A wedge at 0.11 is a mirror with a
       machined head's worth of haze on it; below about 0.05 a head picks up
       every mip seam in the room and flashes as it turns. `streak` still
       asks for the brushed texture below, which is a roughness map now
       rather than a specular one — the grain *is* where the metal is rougher,
       so it combs the reflection instead of combing a highlight. */
    var FINISH = {
        chrome:  { metal: 1.00, rough: 0.11, streak: false },
        brushed: { metal: 0.92, rough: 0.36, streak: true },
        satin:   { metal: 0.80, rough: 0.48, streak: true },
        pvd:     { metal: 1.00, rough: 0.24, streak: false }
    };

    /* How much of the room a metal is allowed to pick up. A metal is lit by
       *nothing else* — at `metalness: 1` there is no diffuse term for the
       scene's own lights to land on — so this is the one number that says
       how bright the bag reads. A touch over 1, because the room is a
       canvas and its whitest softbox is still only a canvas white; much
       over, and a chrome wedge under the bloom pass is a lamp. */
    var ENV_LIGHT = 1.1;
    function finishOf(club) {
        return FINISH[club ? look(club.id).finish : 'satin'] || FINISH.satin;
    }

    /* ── materials ─────────────────────────────────────────────────────── */

    /* Where the highlights come from is the room below, not a picked
       specular colour. That was the Phong answer and it had to be hand-tuned
       to stay honest — a white highlight on every metal is what turned four
       heads into four white blobs, so the speculars were written grey and
       the shininess low enough to spread the dot into a sheen. A metal's
       highlight is a reflection of something; give it something to reflect
       and the tuning is the room's job. */
    /* ── the room the metal reflects ───────────────────────────────────── */

    /* Something for chrome to be chrome *at*. This is the one thing three
       lamps and a high shininess could not buy: a polished head is not a
       bright grey object, it is a mirror, and a mirror with nothing in front
       of it is a grey object. Lit and no more, every head in the row came
       back the same pale slate — which is exactly what the first pass looked
       like, and why turning one in the picker showed you nothing but its
       outline changing.

       So: one equirectangular strip, drawn once, standing in for the place
       the bag is parked. Sky overhead, a warm band at the horizon, dark
       ground below, and three soft lamps for the light itself. The lamps are
       the working half — they are what sweeps across a crown as it turns
       and along a wedge's sole as the camera comes round, and motion in a
       highlight is the whole difference between metal and paint.

       It is deliberately not the course's own sky. A reflection has to read
       at four millimetres tall against whatever is behind it, and the real
       sky over a night hole is black: a mirror of it is indistinguishable
       from a matte black head. This one is the same fair weather everywhere,
       which is what a product shot does and for the same reason.

       Equirectangular rather than a cube map because it is one canvas rather
       than six, and `MixOperation` rather than the default multiply because
       multiply can only ever darken — a chrome head needs the room *added*
       to it, not used as a stencil. */
    var _env = null;
    function studioEnv() {
        if (_env) return _env;
        var W = 256, H = 128;
        var cv = document.createElement('canvas');
        cv.width = W; cv.height = H;
        var g = G3.paper(cv);

        var sky = g.createLinearGradient(0, 0, 0, H);
        /* A product-shot room rather than a sky: a lit cyclorama, a pale
           floor, and softboxes standing round it at head height.

           It used to be written dark on purpose, because under Phong's
           `MixOperation` the room was blended *over* a painted colour that
           the scene's own lamps were already lighting — a bright room came
           back as a white blob with bloom round it. A metal on a standard
           material has no painted colour to fall back on: the room is the
           only light it has, so a dark room is a black club. That is exactly
           what the first standard pass looked like — five heads in silhouette
           against the fairway. The floor is the half that matters most: a
           blade's face and a wedge's sole look sideways and down, into the
           bottom of this strip, and the old floor there was #0c1015. */
        sky.addColorStop(0.00, '#c3d4e6');     // zenith
        sky.addColorStop(0.34, '#94a9bf');
        sky.addColorStop(0.47, '#b9a891');     // the horizon's own warmth
        sky.addColorStop(0.53, '#6b737d');     // a pale studio floor under it
        sky.addColorStop(1.00, '#3a4048');
        g.fillStyle = sky;
        g.fillRect(0, 0, W, H);

        /* The lights. Soft-edged everywhere, because a bar drawn hard comes
           back off a curved head as a cut-out rectangle.

           Two kinds. The round ones are overhead lamps, and they are what
           sweeps across a crown as it turns. The tall ones are softboxes
           standing *across* the horizon, and they are the chrome stripe — the
           long bright band down the side of a shaft or along the top line of
           an iron that is the first thing anyone means by "it looks like
           metal". Nothing overhead can put that there: a vertical surface
           only ever sees the horizon. */
        [[0.20, 0.20, 0.16, 'rgba(255, 252, 244, 0.62)'],
         [0.62, 0.28, 0.10, 'rgba(206, 228, 250, 0.46)'],
         [0.88, 0.16, 0.07, 'rgba(255, 240, 216, 0.38)']].forEach(function (bar) {
            var cx = bar[0] * W, cy = bar[1] * H, r = bar[2] * W;
            var glow = g.createRadialGradient(cx, cy, 0, cx, cy, r);
            glow.addColorStop(0, bar[3]);
            glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
            g.fillStyle = glow;
            g.fillRect(cx - r, cy - r, r * 2, r * 2);
        });
        [[0.08, 0.035, 'rgba(255, 250, 240, 0.70)'],
         [0.40, 0.050, 'rgba(236, 244, 255, 0.62)'],
         [0.71, 0.030, 'rgba(255, 246, 232, 0.55)']].forEach(function (box) {
            var cx = box[0] * W, hw = box[1] * W;
            var y0 = 0.30 * H, y1 = 0.62 * H;
            var across = g.createLinearGradient(cx - hw, 0, cx + hw, 0);
            across.addColorStop(0, 'rgba(255, 255, 255, 0)');
            across.addColorStop(0.5, box[2]);
            across.addColorStop(1, 'rgba(255, 255, 255, 0)');
            g.fillStyle = across;
            g.fillRect(cx - hw, y0, hw * 2, y1 - y0);
        });

        _env = G3.paperTex(cv);
        _env.mapping = THREE.EquirectangularReflectionMapping;
        if (THREE.sRGBEncoding !== undefined) _env.encoding = THREE.sRGBEncoding;
        return _env;
    }

    /* The grain on a head that is not a mirror. A brushed or milled face is
       polished in one direction only, so its highlight is a streak rather
       than a dot — and a streak is what says "machined" at the size these are
       drawn. It rides on `roughnessMap`, so the grain is where the metal is
       rougher: the colour underneath is untouched and what is combed is how
       sharply each line of it gives the room back. (On the Phong pass this
       was a `specularMap`, which combed the highlight and left the
       reflection alone — the same picture doing half the work.) */
    var _brush = null;
    function brushTexture() {
        if (_brush) return _brush;
        var W = 64, H = 64;
        var cv = document.createElement('canvas');
        cv.width = W; cv.height = H;
        var g = G3.paper(cv);
        g.fillStyle = '#b4b4b4';
        g.fillRect(0, 0, W, H);
        /* Streaks along one axis, at a handful of weights, so the grain is
           uneven the way a real brushed face is rather than a comb.

           Sown from a counter rather than from `Math.random`, so the picture
           is the same one on every load. A texture that differs run to run
           makes a before-and-after screenshot pair differ for a reason that
           has nothing to do with the change under it, and this repo settles
           anything visual by looking at exactly such a pair. */
        var seed = 12345;
        function rnd() { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }
        for (var i = 0; i < 150; i++) {
            var x = rnd() * W;
            var v = 0.5 + rnd() * 0.5;
            g.strokeStyle = 'rgba(255, 255, 255, ' + (0.10 * v).toFixed(3) + ')';
            g.lineWidth = 0.5 + rnd() * 1.5;
            g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke();
            g.strokeStyle = 'rgba(0, 0, 0, ' + (0.10 * v).toFixed(3) + ')';
            g.beginPath();
            g.moveTo(x + 1.2, 0); g.lineTo(x + 1.2, H); g.stroke();
        }
        _brush = G3.paperTex(cv);
        _brush.wrapS = _brush.wrapT = THREE.RepeatWrapping;
        _brush.repeat.set(3, 3);
        return _brush;
    }

    /* The same room, blurred by roughness — which is the thing a standard
       material cannot do without. `roughness` on a physical material is
       answered by reading the environment from a prefiltered mip chain: a
       mirror takes the sharp level, a satin head takes a smeared one, and
       both are looking at the *same room*, which is what makes four finishes
       read as four finishes rather than four greys. Handed a raw
       equirectangular strip instead, r128's physical shader has no chain to
       walk and the reflection drops out altogether — a black club, not a
       rough one. So the strip is the source and this is what the materials
       are given.

       Built once, lazily, at the point the context is known — the same bargain
       `TX.prepare` makes in textures.js. If there is no renderer yet, or the
       build is a three.js without a PMREM generator in it, the strip goes out
       unfiltered: every finish then reads as the same polished one, which is
       a worse-looking bag and still a bag. */
    var _radiance = null, _radianceTried = false;
    /* The shop's showcase (below) builds its clubs and bags for a second
       WebGL context, which cannot sample this one's filtered room: it hands
       its own in here for the length of the build. */
    var _envOverride = null;
    function studioRadiance() {
        if (_envOverride) return _envOverride;
        if (_radianceTried) return _radiance || studioEnv();
        _radianceTried = true;
        var renderer = G3.render && G3.render.state && G3.render.state.renderer;
        if (!renderer || !THREE.PMREMGenerator) return studioEnv();
        try {
            var gen = new THREE.PMREMGenerator(renderer);
            _radiance = gen.fromEquirectangular(studioEnv()).texture;
            gen.dispose();
        } catch (e) {
            _radiance = null;
        }
        return _radiance || studioEnv();
    }

    /* The filtered room again, after the browser took the graphics memory and
       gave it back (render.js `afterLoss`). It is drawn, not uploaded, so
       three.js has nothing to restore it from and every metal turns black.
       The materials all hold `tex`, so the new picture goes in under it. */
    function refilter(renderer, tex) {
        if (!tex || !renderer || !THREE.PMREMGenerator) return;
        var gen = new THREE.PMREMGenerator(renderer), from, to;
        from = renderer.properties.get(gen.fromEquirectangular(studioEnv()).texture);
        to = renderer.properties.get(tex);
        to.__webglTexture = from.__webglTexture;
        to.__webglInit = true;
        gen.dispose();
    }

    /* One metal, built from a finish rather than from four loose numbers at
       each call site. Everything that is meant to look like steel goes
       through here, so "what does chrome look like" is answered once.

       `over.rough` is the one thing a call site may argue with, because a
       club's own polish is a club's business: see `polish` below. */
    function metal(color, fin, over) {
        var m = new THREE.MeshStandardMaterial({
            color: ink(color),
            metalness: over && over.metal !== undefined ? over.metal : fin.metal,
            roughness: over && over.rough !== undefined ? over.rough : fin.rough,
            envMap: studioRadiance(),
            envMapIntensity: over && over.light !== undefined ? over.light : ENV_LIGHT
        });
        if (fin.streak) m.roughnessMap = brushTexture();
        return m;
    }

    /* A club's own `shine` — 24 for the checker, 96 for the wedge — against
       the roughness its finish starts from. It used to be a Phong
       `shininess`, which is a highlight's *tightness*, and the nearest honest
       thing to that in a standard material is how polished the surface is: a
       96 comes out around two thirds of its finish's roughness and a 24 at
       about a fifth rougher than it. Two numbers rather than a second table,
       because "what this club is made of" wants to stay on the one line in
       CLUB_LOOK that says it. */
    function polish(fin, shine) {
        var k = 1.25 - 0.6 * Math.max(0, Math.min(1, (shine || 60) / 100));
        return Math.max(0.05, fin.rough * k);
    }

    /* `club` is optional: the bag's own body has no club and takes the
       defaults. Everything a head is made of is built here rather than in
       `buildHead` so that one club owns one set of materials — which is what
       lets the club in hand be lit on its own without every other head
       lighting up with it. */
    function mats(club) {
        var L = club ? look(club.id) : null;
        var steel = L ? L.steel : 0x929daa;
        var shine = L ? L.shine : 70;
        var fin = finishOf(club);
        var out = {
            /* The paint: the club's own colour, on the parts of a head that
               are allowed to be any colour at all — a driver's sole plate and
               alignment mark, a mallet's sight line. It is
               the same hex as the ferrule below it and as the name on the
               card, so a club is one colour in three places rather than a
               grey head with a coloured collar under it. */
            paint: new THREE.MeshStandardMaterial({
                color: ink(L ? L.metal : 0x38bdf8),
                /* Paint is the one thing on a head that is *not* metal, and
                   saying so is what keeps the club's colour its colour: at
                   `metalness: 0.1` the room lands on it as a sheen over the
                   colour rather than instead of it, which is a lacquered
                   panel. Rougher than the steel beside it, and given less of
                   the room, for the same reason. */
                metalness: 0.10, roughness: 0.34,
                envMap: studioRadiance(), envMapIntensity: 0.85
            }),
            dark: new THREE.MeshLambertMaterial({ color: ink(0x353d47) }),
            /* The inside of the bag, which used to be the outside of the
               world: a cylinder is single-sided, so looking down into the
               mouth looked straight through the far wall at the sea.

               It is lit by nothing the scene owns — a light out here
               reaches the far wall and no other — so it is painted rather
               than lit: bright at the rim where the daylight gets in, dark
               at the bottom of the well. A flat tone made the mouth a hole
               cut in the bag; the fall-off is what makes it a depth. */
            liner: new THREE.MeshBasicMaterial({ map: linerTexture(), side: THREE.BackSide }),
            well: new THREE.MeshBasicMaterial({ color: ink(0x0a0d11) }),
            crown: metal(L ? L.steel : 0x36435a, fin, { rough: polish(fin, shine) }),
            /* A putter insert is the one part of a club that is deliberately
               soft — a polymer face, there to deaden the strike — so it is
               the one part with no metal in it at all. */
            insert: new THREE.MeshStandardMaterial({
                color: ink(0x1e2932), metalness: 0.0, roughness: 0.78,
                envMap: studioRadiance(), envMapIntensity: 0.5
            }),
            /* The shaft. Chrome whoever is holding it — a shaft is the one
               part of a club nobody finishes to match the head — and the one
               place the reflection is doing the most work per triangle: a
               plain grey rod against a bright sky is a scratch on the frame,
               and the same rod with the room in it is a shaft. */
            steel: metal(0x8d98a4, FINISH.chrome, { rough: 0.16 }),
            grip: new THREE.MeshLambertMaterial({ color: ink(0x1d2127) }),
            // Gloss black plastic: the ferrule between shaft and hosel.
            ferrule: new THREE.MeshStandardMaterial({
                color: ink(0x121418), metalness: 0.0, roughness: 0.22,
                envMap: studioRadiance(), envMapIntensity: 0.9
            }),
            head: metal(steel, fin, { rough: polish(fin, shine) }),
            /* And the milled face, which is the one metal that is a picture
               rather than a colour. It keeps the club's own finish so a
               chrome wedge's grooves flash and a brushed iron's do not — but
               never the brushed streak, which would cross its own grooves. */
            grooves: new THREE.MeshStandardMaterial({
                map: faceTexture(club), bumpMap: faceTexture(club), bumpScale: 0.0016,
                /* Milled, so always a little rougher than the rest of the
                   head it sits in, and given less of the room: a face is
                   grooves lit from the side, not a second mirror. */
                metalness: fin.metal * 0.92, roughness: Math.min(0.9, fin.rough + 0.10),
                envMap: studioRadiance(), envMapIntensity: ENV_LIGHT * 0.6,
                side: THREE.DoubleSide
            }),
            // Painted white: a driver's face surround, a sleeve's index band,
            // a two-ball's discs.
            white: new THREE.MeshStandardMaterial({
                color: ink(0xeef1f4), metalness: 0.0, roughness: 0.32,
                envMap: studioRadiance(), envMapIntensity: 0.7
            }),
            // Polished weights and screws.
            chrome: metal(0xd4dce4, FINISH.chrome, { rough: 0.08 })
        };
        // The finish's pattern, on every part of a head that wears one.
        out.fx = fxUniforms();
        out._fxMats = [];
        clubFx(out.head, CF_PART.head, out);
        clubFx(out.crown, CF_PART.head, out);
        clubFx(out.paint, CF_PART.paint, out);
        clubFx(out.grip, CF_PART.grip, out);
        // A showcase's set is its own: painted with the finish it is showing,
        // never with the one the bag is wearing.
        if (_show) return out;
        _sets.push({ club: club || null, M: out });
        paintSet(_sets[_sets.length - 1]);
        return out;
    }

    /* The Pro Shop's club finishes (balls.js → CLUB_FINISHES). Every material
       set `mats` hands out is kept, so a finish is a recolour of materials
       that already exist — the paint panels, the head's steel and the grips —
       and never a rebuild or a recompile. A finish's `null` is "the club's own
       colour", which is how the bag ships. */
    var _sets = [];
    var _finish = null;
    function paintSet(set, finish) {
        var L = set.club ? look(set.club.id) : null, f = finish === undefined ? _finish : finish, M = set.M;
        M.paint.color.copy(ink(f && f.paint != null ? f.paint : (L ? L.metal : 0x38bdf8)));
        M.head.color.copy(ink(f && f.head != null ? f.head : (L ? L.steel : 0x929daa)));
        M.crown.color.copy(ink(f && f.head != null ? f.head : (L ? L.steel : 0x36435a)));
        M.grip.color.copy(ink(f && f.grip != null ? f.grip : 0x1d2127));
        // The extreme finishes glow: an emissive on the paint (and a little
        // on the head), which `glowTick` breathes. Zero for everything else.
        M.paint.emissive.copy(ink(f && f.emissive != null ? f.emissive : 0x000000));
        M.head.emissive.copy(ink(f && f.headGlow != null ? f.headGlow : 0x000000));
        M.crown.emissive.copy(M.head.emissive);
        M.paint.emissiveIntensity = M.head.emissiveIntensity = M.crown.emissiveIntensity = 1;
        // A shaft is chrome unless the finish says otherwise.
        M.steel.color.copy(ink(f && f.shaft != null ? f.shaft : 0x8d98a4));
        fxPaint(M, f);
    }
    function setFinish(finish) {
        _finish = finish || null;
        _glowT = 0;
        for (var i = 0; i < _sets.length; i++) paintSet(_sets[i]);
        // The colours are in the fused parts' vertices: fuse them again.
        _painted++;
        B.settled = false;
    }

    /* Fire flickers, ice breathes. Only intensities change — no colour, no
       material, no recompile — and nothing at all unless the finish glows. */
    var _glowT = 0;
    function glowLevel(finish, t) {
        if (finish.glow === 'fire') {
            return 0.78 + 0.16 * Math.sin(t * 9.1) + 0.10 * Math.sin(t * 23.7 + 1.3) + 0.06 * Math.sin(t * 41.0);
        }
        return 0.80 + 0.20 * Math.sin(t * 1.6);
    }
    function glowSet(M, k) {
        M.paint.emissiveIntensity = k;
        M.head.emissiveIntensity = M.crown.emissiveIntensity = 0.6 + 0.4 * k;
    }
    function glowTick(dt) {
        if (!_finish || !(_finish.glow || _finish.animated)) return;
        _glowT += dt || 0;
        var k = _finish.glow ? glowLevel(_finish, _glowT) : 1;
        for (var i = 0; i < _sets.length; i++) {
            if (_finish.glow) glowSet(_sets[i].M, k);
            fxTime(_sets[i].M, _glowT, k);
        }
    }

    /* ── the finishes' own shader ──────────────────────────────────────

       A finish used to be four colours, and next to the balls (a shader
       each) and the bags (a print each) the shelf read as a paint chart:
       Inferno was an orange iron, and the driver — whose shell paints itself
       (`driverSkin`) — wore every finish exactly as it shipped. Now each
       finish is also a pattern worked out per pixel on the head, the paint,
       the grip and the driver's crown: hammered brass, forged carbon,
       verdigris, metal flake, crackled ice, guilloché, diamond-cut gold,
       frost, lava, Damascus, oil slick, a nebula.

       One program per part, whatever the finish: the pattern is picked by a
       uniform (`uCfMode`), so buying, equipping or previewing a finish is
       still a change of numbers and never a compile ("The number of lights
       in the scene must never change" is the same rule for programs, and
       shader-tests holds it). Every material set carries its own uniforms
       (`M.fx`), because the shop's showcase wears the finish on the shelf
       while the bag wears the one equipped.

       The pattern is laid in the mesh's own coordinates, in centimetres
       (`vCfP`), so it is stuck to the metal as the club turns, and its
       detail fades out where a pixel covers more of it than it can show
       (`cfLod`): the bag in the corner draws a head forty pixels wide. A
       bump is measured in the same centimetres against the same pixel, so a
       hammered head is as hammered in the corner as in the shop. */
    var CF_MODES = {
        brass: 1, stealth: 2, patina: 3, flake: 4, crackle: 5, guilloche: 6,
        trophy: 7, frost: 8, lava: 9, damascus: 10, oilslick: 11, nebula: 12,
        wood: 13, marble: 14, stained: 15
    };
    var CF_GRIPS = { plain: 0, wrap: 1, cord: 2, glow: 3 };
    // Which parts of a club a pattern is worked on: the define each program gets.
    var CF_PART = { head: 0, paint: 1, crown: 2, grip: 3 };

    function fxUniforms() {
        return {
            uCfMode: { value: 0 }, uCfTime: { value: 0 }, uCfGlow: { value: 1 },
            uCfA: { value: new THREE.Color(0, 0, 0) },
            uCfB: { value: new THREE.Color(0, 0, 0) },
            uCfC: { value: new THREE.Color(0, 0, 0) },
            uCfGrip: { value: 0 },
            uCfOne: { value: 1 },
            uCfD: { value: new THREE.Color(0, 0, 0) },
            uCfBase: { value: new THREE.Color(0, 0, 0) }
        };
    }
    function fxPaint(M, f) {
        var u = M.fx;
        if (!u) return;
        var nextMode = f && f.fx ? (CF_MODES[f.fx] || 0) : 0;
        var nextGrip = f && f.gripStyle ? (CF_GRIPS[f.gripStyle] || 0) : 0;
        var modeChanged = u.uCfMode.value !== nextMode;
        var gripChanged = u.uCfGrip.value !== nextGrip;
        u.uCfMode.value = nextMode;
        u.uCfGrip.value = nextGrip;
        u.uCfA.value.copy(ink(f && f.fxA != null ? f.fxA : 0x000000));
        u.uCfB.value.copy(ink(f && f.fxB != null ? f.fxB : 0x000000));
        u.uCfC.value.copy(ink(f && f.fxC != null ? f.fxC : 0x000000));
        u.uCfD.value.copy(ink(f && f.gripAccent != null ? f.gripAccent : 0x000000));
        u.uCfBase.value.copy(ink(f && f.head != null ? f.head : 0x000000));
        u.uCfGlow.value = 1;
        // The driver's ring and hairline take the finish's paint.
        if (M.ring) M.ring.copy(ink(f && f.paint != null ? f.paint : M.ringOwn));
        if ((modeChanged || gripChanged) && M._fxMats) {
            for (var i = 0; i < M._fxMats.length; i++) {
                var e = M._fxMats[i];
                if ((e.part === CF_PART.grip && gripChanged) || (e.part !== CF_PART.grip && modeChanged)) {
                    e.m.needsUpdate = true;
                }
            }
        }
    }
    function fxTime(M, t, k) {
        if (!M.fx) return;
        M.fx.uCfTime.value = t;
        M.fx.uCfGlow.value = k;
    }

    var CF_VS = [
        'varying vec3 vCfP;', 'varying vec3 vCfN;', 'varying float vCfS;', ''
    ].join('\n');
    var CF_VS_BODY = [
        '#include <begin_vertex>',
        '\tvCfP = position * 100.0;',
        '\tvCfN = normal;',
        // How many view units one unit of this mesh is: a bump is measured in
        // the mesh's centimetres, and the bag is drawn scaled.
        '\tvCfS = length((modelViewMatrix * vec4(1.0, 0.0, 0.0, 0.0)).xyz);'
    ].join('\n');

    var CF_DECLS = [
        'uniform int uCfMode;', 'uniform int uCfGrip;', 'uniform float uCfTime;', 'uniform float uCfGlow;',
        'uniform vec3 uCfA;', 'uniform vec3 uCfB;', 'uniform vec3 uCfC;', 'uniform vec3 uCfD;', 'uniform vec3 uCfBase;',
        'varying vec3 vCfP;', 'varying vec3 vCfN;', 'varying float vCfS;',
        /* The loops below run to `CF_ONE`, which is always 1 — but on WebGL2
           it is a uniform, so the compiler cannot know that. Chrome on
           Windows hands every shader to Direct3D's compiler, which unrolls a
           loop it can count and inlines every call: fbm's four octaves at
           seventeen call sites, the voronoi's twenty-seven cells at six, all
           written out in full in every program that wears a finish. Each of
           the five took 10 to 15 seconds to compile on a first visit, before
           the page could show anything; with loops it cannot count, 2.6. The
           pattern is the same to the last bit. WebGL1's GLSL only allows a
           loop that counts to a constant, so there it stays one. */
        'uniform int uCfOne;',
        '#if __VERSION__ >= 300',
        '#define CF_ONE uCfOne',
        '#else',
        '#define CF_ONE 1',
        '#endif'
    ].join('\n');
    var CF_HASH_FN = [
        'float cfHash(vec3 p) {',
        '  p = fract(p * 0.3183099 + vec3(0.71, 0.113, 0.419));',
        '  p *= 17.0;',
        '  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));',
        '}',
        'vec3 cfHash3(vec3 p) {',
        '  return vec3(cfHash(p), cfHash(p + vec3(19.1, 7.3, 3.9)), cfHash(p + vec3(5.7, 31.3, 11.1)));',
        '}'
    ].join('\n');
    var CF_NOISE_FN = [
        'float cfNoise(vec3 x) {',
        '  vec3 i = floor(x), f = fract(x);',
        '  f = f * f * (3.0 - 2.0 * f);',
        '  return mix(mix(mix(cfHash(i), cfHash(i + vec3(1.0, 0.0, 0.0)), f.x),',
        '                 mix(cfHash(i + vec3(0.0, 1.0, 0.0)), cfHash(i + vec3(1.0, 1.0, 0.0)), f.x), f.y),',
        '             mix(mix(cfHash(i + vec3(0.0, 0.0, 1.0)), cfHash(i + vec3(1.0, 0.0, 1.0)), f.x),',
        '                 mix(cfHash(i + vec3(0.0, 1.0, 1.0)), cfHash(i + vec3(1.0, 1.0, 1.0)), f.x), f.y), f.z);',
        '}'
    ].join('\n');
    var CF_FBM_FN = [
        'float cfFbm(vec3 p) {',
        '  float s = 0.0, a = 0.5;',
        '  for (int i = 0; i < 4 * CF_ONE; i++) { s += a * cfNoise(p); p = p * 2.03 + vec3(1.7, 9.2, 4.1); a *= 0.5; }',
        '  return s / 0.9375;',
        '}'
    ].join('\n');
    var CF_VORONOI_FN = [
        // Distance to the nearest and second-nearest of a jittered lattice,
        // and the nearest one's cell and point.
        'vec2 cfVoronoi(vec3 p, out vec3 cell, out vec3 at) {',
        '  vec3 i = floor(p), f = fract(p);',
        '  float d1 = 8.0, d2 = 8.0;',
        '  cell = i; at = p;',
        '  for (int z = -1; z <= CF_ONE; z++) for (int y = -1; y <= CF_ONE; y++) for (int x = -1; x <= CF_ONE; x++) {',
        '    vec3 g = vec3(float(x), float(y), float(z));',
        '    vec3 o = g + cfHash3(i + g) * 0.85 + 0.075;',
        '    vec3 r = o - f;',
        '    float d = dot(r, r);',
        '    if (d < d1) { d2 = d1; d1 = d; cell = i + g; at = i + o; }',
        '    else if (d < d2) { d2 = d; }',
        '  }',
        '  return vec2(sqrt(d1), sqrt(d2));',
        '}'
    ].join('\n');
    var CF_FILM_FN = [
        // A thin film: the colour a layer of this thickness reflects.
        'vec3 cfFilm(float t) {',
        '  return clamp(0.5 + 0.5 * cos(6.28318 * (t + vec3(0.0, 0.33, 0.67))), 0.0, 1.0);',
        '}'
    ].join('\n');
    var CF_PLANE_FN = [
        // The face of the mesh a pixel is on, as a flat pair: what a pattern
        // that is drawn rather than grown (a hex, a guilloché) is laid on.
        'vec2 cfPlane(vec3 p) {',
        '  vec3 q = abs(vCfN);',
        '  return q.x > q.y && q.x > q.z ? p.zy : (q.y > q.z ? p.xz : p.xy);',
        '}'
    ].join('\n');
    var CF_BUMP_FN = [
        // Three.js's own perturbNormalArb, handed a height in the mesh's
        // centimetres: `vCfS` turns it into view units.
        'vec3 cfBump(vec3 n, float h, vec3 vpos) {',
        '  vec3 dpx = dFdx(vpos), dpy = dFdy(vpos);',
        '  float hv = h * 0.01 * vCfS;',
        '  float dhx = dFdx(hv), dhy = dFdy(hv);',
        '  vec3 r1 = cross(dpy, n), r2 = cross(n, dpx);',
        '  float det = dot(dpx, r1);',
        '  vec3 g = sign(det) * (dhx * r1 + dhy * r2);',
        '  return normalize(abs(det) * n - g);',
        '}'
    ].join('\n');

    var CF_FS = [
        CF_DECLS, CF_HASH_FN, CF_NOISE_FN, CF_FBM_FN, CF_VORONOI_FN, CF_FILM_FN, CF_PLANE_FN, CF_BUMP_FN,
        // Everything a finish does, per pixel. `alb`, `ro` and `me` arrive as
        // the material's own and leave as the finish's; `em` is light the
        // metal gives out, `h` a height for the bump. `fr` is 1 edge-on.
        'void cfShade(int part, vec3 p, float lod, float fr, vec3 n, vec3 v,',
        '             inout vec3 alb, inout float ro, inout float me, inout vec3 em, inout float h) {',
        '  float t = uCfTime;',
        '  vec3 cell, at;',
        // The driver's crown is carbon until a finish is on it: start it
        // from the finish's own head, as a metal.
        '  if (part == 2) { alb = uCfBase; me = 0.9; ro = 0.3; }',
        '  if (uCfMode == 1) {', // Clubhouse Brass: hammered, with an old patina in it
        '    vec2 vo = cfVoronoi(p * 2.1, cell, at);',
        '    h = (vo.x * vo.x - 0.3) * 0.022 * lod;',
        '    float ridge = 1.0 - smoothstep(0.0, 0.16, vo.y - vo.x);',
        '    float pat = cfFbm(p * 0.7 + 2.0);',
        '    float tone = cfHash(cell);',
        '    alb *= 0.88 + 0.24 * tone;',
        '    alb = mix(alb, alb * vec3(0.42, 0.40, 0.28), smoothstep(0.52, 0.78, pat) * 0.7);',
        '    ro = mix(0.16 + 0.10 * tone, 0.42, ridge * lod);',
        '    if (part == 1) { ro = 0.30; h *= 0.3; }',
        '  } else if (uCfMode == 2) {', // Blackout: bead-blasted, a laser-etched honeycomb only the light finds
        '    vec2 q = cfPlane(p) * 1.35;',
        '    vec2 hx = vec2(1.0, 1.7320508);',
        '    vec2 ha = mod(q, hx) - hx * 0.5, hb = mod(q - hx * 0.5, hx) - hx * 0.5;',
        '    vec2 hc = dot(ha, ha) < dot(hb, hb) ? ha : hb;',
        '    vec2 ab = abs(hc);',
        '    float edge = 0.5 - max(dot(ab, normalize(hx)), ab.x);',
        '    float line = (1.0 - smoothstep(0.02, 0.06, edge)) * lod;',
        '    float grit = cfNoise(p * 38.0);',
        '    alb *= 0.85 + 0.25 * grit * lod;',
        '    ro = mix(0.62 + 0.12 * (grit - 0.5) * lod, 0.14, line);',
        '    alb = mix(alb, alb * 0.6, line);',
        '    h = -line * 0.004;',
        '    if (part == 1) { ro = 0.16; alb *= 0.6; h = 0.0; }',
        '    if (part == 2) {', // the crown is forged carbon: chopped tow pressed into a marble
        '      vec3 w = p + 0.6 * vec3(cfNoise(p * 0.8), cfNoise(p * 0.8 + 5.0), cfNoise(p * 0.8 + 9.0));',
        '      vec2 fo = cfVoronoi(w * vec3(1.4, 0.7, 2.4), cell, at);',
        '      float sh = cfHash(cell);',
        '      float sheen = 0.5 + 0.5 * sin(dot(w, cfHash3(cell) * 30.0));',
        '      alb = vec3(0.012 + 0.05 * sh * sh + 0.03 * sheen * sh);',
        '      ro = 0.20 + 0.10 * (1.0 - sh); me = 0.25; h = 0.0;',
        '    }',
        '  } else if (uCfMode == 3) {', // Raw Copper: heat colour and a verdigris bloom
        '    float heat = cfFbm(p * 0.35 + 3.1);',
        '    alb *= mix(vec3(1.10, 0.92, 0.80), vec3(0.95, 0.62, 0.70), smoothstep(0.35, 0.75, heat));',
        '    float n0 = cfFbm(p * 0.9) + 0.22 * cfNoise(p * 5.0);',
        '    float ver = smoothstep(0.70, 0.80, n0);',
        '    float spot = smoothstep(0.82, 0.90, cfFbm(p * 2.6 + 7.7));',
        '    ver = max(ver, spot * 0.7) * (0.55 + 0.45 * cfNoise(p * 6.0));',
        '    alb = mix(alb, uCfA * (0.55 + 0.6 * cfNoise(p * 9.0)), ver);',
        '    ro = mix(ro * 0.9, 0.82, ver); me = mix(me, 0.0, ver);',
        '    h = ver * 0.012 * lod;',
        '    if (part == 1) { ver = 0.0; }',
        '  } else if (uCfMode == 4) {', // Racing Green: metal-flake lacquer
        '    vec3 fc = floor(p * 24.0);',
        '    vec3 fd = normalize(cfHash3(fc) * 2.0 - 1.0);',
        '    float glint = smoothstep(0.86, 0.99, abs(dot(fd, v))) * step(0.5, cfHash(fc + 3.3));',
        '    float flk = glint * lod * lod;',
        '    me = 0.55; ro = 0.30;',
        '    alb *= 0.9 + 0.2 * cfNoise(p * 11.0);',
        '    em += uCfA * flk * 0.45;',
        '    alb = mix(alb, uCfA, flk * 0.3);',
        // A lacquer: the edge goes to the coat, the way a candy paint does.
        '    alb = mix(alb, alb * 0.35, fr * 0.5);',
        '    if (part == 1) { me = 0.05; ro = 0.22; em *= 0.3; }',
        '  } else if (uCfMode == 5) {', // Glacier: frosted metal crackled like old ice
        '    vec2 vo = cfVoronoi(p * 1.3 + 0.4 * cfNoise(p * 2.0), cell, at);',
        '    float crack = 1.0 - smoothstep(0.0, 0.07, vo.y - vo.x);',
        '    float frost = cfFbm(p * 3.2);',
        '    alb = mix(alb, alb * vec3(0.86, 0.95, 1.08), frost * 0.5);',
        '    alb = mix(alb, uCfA, crack * 0.85);',
        '    ro = mix(0.40 + 0.20 * frost, 0.10, crack);',
        '    em += uCfA * crack * 0.22 + uCfB * pow(fr, 3.0) * 0.22;',
        '    h = -crack * 0.006 * lod + frost * 0.002 * lod;',
        '    if (part == 1) { ro = 0.12; em += uCfB * 0.08; }',
        '  } else if (uCfMode == 6) {', // Rose Gold: engine-turned guilloché, and pearl in the paint
        '    vec2 q = cfPlane(p);',
        '    float r = length(q - vec2(-1.5, -1.0));',
        '    float ang = atan(q.y + 1.0, q.x + 1.5);',
        '    float g = sin(r * 26.0 + sin(ang * 18.0) * 2.2);',
        '    float g2 = sin(q.x * 22.0 + sin(q.y * 6.0) * 2.0);',
        '    float cut = mix(g, g2, smoothstep(-0.2, 0.2, sin(q.y * 1.7)));',
        '    h = cut * 0.0035 * lod;',
        '    ro = 0.18 + 0.12 * (0.5 + 0.5 * cut) * lod;',
        '    alb *= 0.94 + 0.10 * cut * lod;',
        '    if (part == 1) {',
        '      h = 0.0; ro = 0.20; me = 0.15;',
        '      alb = mix(alb, uCfA, fr * 0.7);',
        '      em += cfFilm(fr * 0.8 + 0.1) * fr * 0.05;',
        '    }',
        '  } else if (uCfMode == 7) {', // Tour Gold: diamond-cut facets and a glint that runs across them
        '    vec2 vo = cfVoronoi(p * 0.85, cell, at);',
        '    vec3 tilt = cfHash3(cell + 1.7) * 2.0 - 1.0;',
        '    float seam = 1.0 - smoothstep(0.0, 0.05, vo.y - vo.x);',
        // Each facet falls to nothing at its edge, so neighbours meet in a
        // bevel rather than a step (a step in a height is a line of sparks).
        '    h = dot(p - at / 0.85, tilt) * 0.22 * lod * smoothstep(0.0, 0.12, vo.y - vo.x);',
        '    ro = mix(0.08 + 0.06 * cfHash(cell), 0.30, seam * lod);',
        '    alb *= 0.92 + 0.16 * cfHash(cell + 4.0);',
        '    float sweep = p.x * 0.55 + p.y * 0.35 + p.z * 0.25 - (mod(t * 3.2, 28.0) - 10.0);',
        '    float band = exp(-sweep * sweep * 1.8);',
        '    em += uCfA * band * (0.12 + 0.5 * step(0.55, cfHash(cell + 9.0)));',
        '    if (part == 1) { h = 0.0; ro = 0.12; me = 0.0; em *= 0.0; }', // the fills: black lacquer
        '  } else if (uCfMode == 8) {', // Frostbite: hoarfrost grown over glowing ice
        '    float f1 = 1.0 - abs(cfNoise(p * 1.6) * 2.0 - 1.0);',
        '    float f2 = 1.0 - abs(cfNoise(p * 3.7 + 4.0) * 2.0 - 1.0);',
        '    float fern = pow(f1, 5.0) + 0.6 * pow(f2, 7.0);',
        '    float rime = smoothstep(0.35, 0.75, fern) * (0.55 + 0.45 * cfFbm(p * 0.6));',
        '    vec2 vo = cfVoronoi(p * 0.9, cell, at);',
        '    float vein = 1.0 - smoothstep(0.0, 0.09, vo.y - vo.x);',
        '    alb = mix(alb, vec3(0.92, 0.97, 1.0), rime);',
        '    ro = mix(ro, 0.85, rime); me = mix(me, 0.0, rime);',
        '    vec3 sc = floor(p * 7.0);',
        '    float spark = step(0.94, cfHash(sc)) * smoothstep(0.75, 1.0, abs(dot(normalize(cfHash3(sc) - 0.5), v)));',
        '    em += vec3(0.85, 0.95, 1.0) * spark * lod * (0.6 + 0.4 * sin(t * 5.0 + cfHash(sc) * 30.0));',
        '    em += uCfA * vein * uCfGlow * 0.9 * (1.0 - rime);',
        '    h = rime * 0.01 * lod - vein * 0.004 * lod;',
        '    if (part == 1) {',
        '      float sh = cfNoise(p * 1.5 + vec3(0.0, t * 0.4, 0.0));',
        '      em += uCfB * (0.25 + 0.75 * sh) * uCfGlow * 0.6;',
        '      alb = mix(alb, vec3(0.92, 0.97, 1.0), rime * 0.5);',
        '    }',
        '  } else if (uCfMode == 9) {', // Inferno: charred, with lava moving in the cracks
        '    vec3 flow = vec3(0.0, -t * 0.22, t * 0.05);',
        '    float wv = cfFbm(p * 0.6 + flow * 0.5);',
        '    float ridge = 1.0 - abs(cfNoise(p * 0.85 + wv * 1.6 + flow) * 2.0 - 1.0);',
        '    float crack = pow(clamp(ridge, 0.0, 1.0), 7.0);',
        '    float hot = smoothstep(0.25, 0.9, crack);',
        '    float ash = cfNoise(p * 14.0);',
        '    alb = mix(alb * (0.7 + 0.5 * ash), vec3(0.35, 0.06, 0.01), hot);',
        '    ro = mix(0.78, 0.45, hot); me = mix(0.25, 0.0, hot);',
        '    vec3 lava = mix(uCfA, uCfB, smoothstep(0.4, 0.95, crack));',
        '    em += lava * crack * (0.55 + 0.6 * uCfGlow) * 1.6;',
        '    h = -hot * 0.008 * lod + ash * 0.002 * lod;',
        '    if (part == 1) {', // the fills are flames, climbing
        '      float fl = cfFbm(vec3(p.x * 1.6, p.y * 1.1 - t * 2.4, p.z * 1.6 + t * 0.3));',
        '      float lick = smoothstep(0.35, 0.8, fl);',
        '      em += mix(uCfA * 0.6, uCfB * 1.4, lick) * (0.4 + 0.8 * lick) * uCfGlow;',
        '      h = 0.0;',
        '    }',
        '  } else if (uCfMode == 10) {', // Damascus: folded steel, etched so its layers show
        '    float w = cfFbm(p * 0.35) * 4.0 + cfFbm(p * 1.1 + 7.0) * 0.9;',
        '    float layer = sin((p.x * 0.5 + p.y * 1.0 + p.z * 0.4 + w) * 11.0);',
        '    float bright = smoothstep(-0.35, 0.35, layer);',
        '    bright = mix(0.5, bright, lod);',
        '    alb = mix(uCfA, alb, bright);',
        '    ro = mix(0.48, 0.14, bright);',
        '    h = bright * 0.0035 * lod;',
        '    if (part == 1) { alb = mix(alb, uCfB, 0.6); ro = 0.25; }',
        '  } else if (uCfMode == 11) {', // Oil Slick: a thin film over black chrome
        '    float th = cfFbm(p * 0.45 + vec3(t * 0.04, t * 0.02, 0.0)) * 1.8 + (1.0 - fr) * 0.9;',
        '    vec3 film = cfFilm(th);',
        '    alb = mix(alb, film * 0.95 + 0.05, 0.9);',
        '    me = 1.0; ro = 0.12;',
        '    em += film * 0.05;',
        '    if (part == 1) { alb = uCfA; me = 0.2; ro = 0.18; em = film * fr * 0.12; }',
        '  } else if (uCfMode == 12) {', // Nebula: deep space in the head, stars in it
        '    vec3 dr = vec3(t * 0.015, t * 0.01, -t * 0.012);',
        '    vec3 wq = p * 0.32 + dr;',
        '    vec3 wp = wq + 1.3 * vec3(cfFbm(wq + 1.0), cfFbm(wq + 4.7), cfFbm(wq + 9.1));',
        '    float cl = cfFbm(wp);',
        '    float cl2 = cfFbm(wp * 1.9 + 3.3);',
        '    vec3 neb = mix(uCfA, uCfB, smoothstep(0.35, 0.7, cl2));',
        '    neb = mix(neb, uCfC, smoothstep(0.62, 0.8, cl) * 0.8);',
        '    float dens = smoothstep(0.38, 0.78, cl);',
        '    vec3 sc = floor(p * 4.5);',
        '    vec3 sf = fract(p * 4.5) - 0.5 - (cfHash3(sc) - 0.5) * 0.6;',
        '    float sz = cfHash(sc + 2.2);',
        '    float star = step(0.86, sz) * (1.0 - smoothstep(0.0, 0.10 + 0.08 * sz, length(sf)));',
        '    star *= 0.55 + 0.45 * sin(t * (1.5 + 3.0 * sz) + sz * 40.0);',
        '    alb = mix(alb, neb * 0.25, dens);',
        '    me = 0.35; ro = 0.28;',
        '    em += neb * dens * dens * 1.1 * uCfGlow + vec3(0.95, 0.95, 1.0) * star * mix(0.4, 1.0, lod) * 1.6;',
        '    if (part == 1) { em += neb * 0.35 + uCfC * 0.15; }',
        // ── The tiers' new finishes (v1.329.0). ──
        '  } else if (uCfMode == 13) {', // Persimmon: oiled wood, the grain running through the head
        '    vec3 a0 = alb;',
        '    vec3 wq = p * 0.45 + 0.9 * vec3(cfNoise(p * 0.12), cfNoise(p * 0.12 + 3.0), cfNoise(p * 0.12 + 6.0));',
        '    float ring = fract(length(wq.xz + vec2(3.1, 1.7)) * 2.2 + cfNoise(wq * 0.8) * 0.5);',
        '    float late = smoothstep(0.45, 0.85, ring) * (1.0 - smoothstep(0.9, 1.0, ring));',
        // Fine straight grain along the head as well as the rings across it.
        '    float streak = cfNoise(vec3(p.x * 0.35, p.y * 6.0, p.z * 0.35));',
        '    float pore = cfNoise(vec3(p.x * 0.7, p.y * 9.0, p.z * 0.7)) * lod;',
        '    vec3 wood = mix(uCfB, a0, 0.35 + 0.4 * cfFbm(p * 0.3));',
        '    alb = mix(wood, uCfA, clamp(late * 0.9 + (streak - 0.5) * 0.5 * lod, 0.0, 1.0)) * (0.85 + 0.25 * pore);',
        '    me = 0.0; ro = 0.30 - 0.08 * late;',
        '    h = -late * 0.002 * lod + pore * 0.0015 * lod;',
        '    if (part == 1) { alb = a0; ro = 0.2; h = 0.0; }', // the fills: red lacquer
        '  } else if (uCfMode == 14) {', // Carrara: white marble, grey veins and the odd one in gold leaf
        '    vec3 mq = p * 0.22;',
        '    vec3 mw = mq + 1.2 * vec3(cfFbm(mq * 1.3), cfFbm(mq * 1.3 + 4.1), cfFbm(mq * 1.3 + 8.7));',
        '    float v1 = 1.0 - abs(sin((mw.x + mw.y * 0.6 + mw.z * 0.3) * 6.0 + cfNoise(mw * 2.0) * 4.0));',
        '    float vein = pow(clamp(v1, 0.0, 1.0), 9.0);',
        '    float fine = pow(1.0 - abs(cfNoise(mw * 5.0) * 2.0 - 1.0), 14.0) * lod;',
        '    float gm = step(0.6, cfNoise(mq * 0.9 + 11.0));',
        '    float gold = vein * gm;',
        '    alb = mix(alb, alb * vec3(0.92, 0.92, 0.95), cfNoise(mq * 3.0) * 0.5);',
        '    alb = mix(alb, uCfA, max(vein * (1.0 - gm) * 0.8, fine * 0.35));',
        '    alb = mix(alb, uCfB, gold);',
        '    me = gold; ro = mix(0.14, 0.22, gold);',
        '    h = -vein * 0.002 * lod;',
        '    if (part == 1) { alb = uCfB; me = 1.0; ro = 0.25; h = 0.0; }', // the fills: gold
        '  } else if (uCfMode == 15) {', // Stained Glass: panes held in lead, lit from inside
        '    vec2 vo = cfVoronoi(p * 0.85, cell, at);',
        '    float lead = 1.0 - smoothstep(0.05, 0.12, vo.y - vo.x);',
        '    float pick = cfHash(cell);',
        '    vec3 pane = pick < 0.25 ? uCfA : (pick < 0.5 ? uCfB : (pick < 0.75 ? uCfC : uCfD));',
        '    float tex = 0.75 + 0.35 * cfNoise(p * 2.2 + cell);',
        // The light moves through the window, pane by pane.
        '    float sweep = sin(dot(at / 0.85, vec3(0.5, 0.8, 0.3)) * 0.7 - t * 1.4) * 0.5 + 0.5;',
        '    float lit = (0.45 + 0.75 * sweep) * tex;',
        '    alb = mix(pane * 0.3, vec3(0.04, 0.04, 0.05), lead);',
        '    me = 0.6 * lead; ro = mix(0.08, 0.55, lead);',
        '    em += pane * lit * (1.0 - lead) * (0.8 + 0.5 * (1.0 - fr)) * mix(0.6, 1.0, lod);',
        '    h = lead * 0.006 * lod;',
        '    if (part == 1) { em *= 1.3; h = 0.0; }',
        '  }',
        '}',
        // The grips: a leather wrap, a cord, or a wrap whose seams glow.
        'void cfGripShade(vec3 p, float lod, inout vec3 alb, inout vec3 em) {',
        '  if (uCfGrip == 0) return;',
        '  float ang = atan(p.z, p.x) / 6.28318;',
        '  if (uCfGrip == 2) {',
        '    float a = sin((ang * 40.0 + p.y * 3.0) * 6.28318), b = sin((ang * 40.0 - p.y * 3.0) * 6.28318);',
        '    float x = (0.5 + 0.25 * (a + b)) * lod;',
        '    alb *= 0.75 + 0.45 * x;',
        '    alb = mix(alb, uCfD, step(0.82, x) * 0.6);',
        '    return;',
        '  }',
        '  float s = fract(ang + p.y / 2.1);',
        '  float seam = 1.0 - smoothstep(0.0, 0.06, min(s, 1.0 - s));',
        '  float stitch = (1.0 - smoothstep(0.0, 0.025, abs(s - 0.12))) * step(0.5, fract((ang * 30.0 - p.y * 1.5)));',
        '  float perf = (1.0 - smoothstep(0.08, 0.14, length(fract(vec2(ang * 18.0, p.y * 1.6)) - 0.5))) * step(0.25, s) * step(s, 0.95);',
        '  alb *= 1.0 - seam * 0.55 - perf * 0.35 * lod;',
        '  alb *= 0.92 + 0.12 * cfNoise(p * 9.0);',
        '  alb = mix(alb, uCfD, stitch * lod);',
        '  if (uCfGrip == 3) {',
        '    float pulse = 0.65 + 0.35 * sin(uCfTime * 2.0 - p.y * 0.4);',
        '    em += uCfD * (seam * 1.2 + stitch * 0.6) * pulse * uCfGlow;',
        '  }',
        '}',
        ''
    ].join('\n');

    /* Per-finish specialization of the club shader.
       Compiling all 15 finishes (6 Voronoi + 20 FBM call sites) into four PBR
       materials took ~19.4 s on cold Windows Firefox even when stock clubs
       (`uCfMode == 0`) were equipped. Splitting `cfShade` by `uCfMode == N`
       means stock clubs inject zero extra GLSL (reusing plain Three.js PBR
       programs), and an equipped finish compiles only its own snippet and the
       exact helpers it calls. */
    var _cfSplit = (function () {
        var re = /^  (?:\} else )?if \(uCfMode == (\d+)\) \{$/gm;
        var hits = [], m;
        while ((m = re.exec(CF_FS)) !== null) {
            hits.push({ mode: +m[1], start: m.index, bodyStart: m.index + m[0].length });
        }
        var gripIdx = CF_FS.indexOf('void cfGripShade(');
        var endShade = CF_FS.lastIndexOf('\n  }\n}\n', gripIdx > 0 ? gripIdx : CF_FS.length);
        var modes = {};
        for (var i = 0; i < hits.length; i++) {
            var end = i + 1 < hits.length ? hits[i + 1].start : (endShade >= 0 ? endShade : CF_FS.length);
            modes[hits[i].mode] = CF_FS.slice(hits[i].bodyStart, end);
        }
        var gripFn = gripIdx >= 0 ? CF_FS.slice(gripIdx) : '';
        return { modes: modes, gripFn: gripFn };
    })();

    var _cfCache = {};
    function cfShaderFor(part, mode, grip, mask) {
        if (part === CF_PART.grip) {
            if (!grip) return null;
            var gk = 'g:' + grip;
            if (_cfCache[gk]) return _cfCache[gk];
            _cfCache[gk] = {
                head: [CF_DECLS, CF_HASH_FN, CF_NOISE_FN, _cfSplit.gripFn, ''].join('\n'),
                body: [
                    '#include <emissivemap_fragment>',
                    '\t{',
                    '\t\tfloat cfLod = 1.0 - smoothstep(0.08, 0.35, length(fwidth(vCfP)));',
                    '\t\tvec3 cfAlb = diffuseColor.rgb, cfEm = vec3(0.0);',
                    '\t\tcfGripShade(vCfP, cfLod, cfAlb, cfEm);',
                    '\t\tdiffuseColor.rgb = cfAlb;',
                    '\t\ttotalEmissiveRadiance += cfEm;',
                    '\t}'
                ].join('\n')
            };
            return _cfCache[gk];
        }
        if (!mode || !_cfSplit.modes[mode]) return null;
        var ck = part + ':' + mode + ':' + (mask || '');
        if (_cfCache[ck]) return _cfCache[ck];
        var snippet = _cfSplit.modes[mode];
        // Blackout's forged-carbon crown (`part == 2`) is the only branch in
        // mode 2 that calls `cfVoronoi`; drop it on head/paint so FXC skips
        // compiling the 3x3x3 Voronoi loop for those materials.
        if (mode === 2 && part !== CF_PART.crown) {
            snippet = snippet.replace(/\n    if \(part == 2\) \{[\s\S]*?\n    \}/, '');
        }
        var head = [CF_DECLS];
        if (/\bcf(Hash|Hash3|Noise|Fbm|Voronoi)\b/.test(snippet)) head.push(CF_HASH_FN);
        if (/\bcf(Noise|Fbm)\b/.test(snippet)) head.push(CF_NOISE_FN);
        if (/\bcfFbm\b/.test(snippet)) head.push(CF_FBM_FN);
        if (/\bcfVoronoi\b/.test(snippet)) head.push(CF_VORONOI_FN);
        if (/\bcfFilm\b/.test(snippet)) head.push(CF_FILM_FN);
        if (/\bcfPlane\b/.test(snippet)) head.push(CF_PLANE_FN);
        head.push(CF_BUMP_FN);
        head.push([
            'void cfShade(int part, vec3 p, float lod, float fr, vec3 n, vec3 v,',
            '             inout vec3 alb, inout float ro, inout float me, inout vec3 em, inout float h) {',
            '  float t = uCfTime;',
            '  vec3 cell, at;',
            part === CF_PART.crown ? '  alb = uCfBase; me = 0.9; ro = 0.3;' : '',
            snippet,
            '}',
            ''
        ].join('\n'));
        var glowLine = (mode === 8 || mode === 9)
            ? '\t\ttotalEmissiveRadiance *= mix(1.0, ' + (part === CF_PART.paint ? '0.5' : '0.12') + ', cfW);'
            : '';
        var body = [
            '#include <emissivemap_fragment>',
            '\t{',
            '\t\tfloat cfLod = 1.0 - smoothstep(0.05, 0.3, length(fwidth(vCfP)));',
            '\t\tvec3 cfV = normalize(vViewPosition);',
            '\t\tfloat cfFr = pow(1.0 - clamp(abs(dot(normal, cfV)), 0.0, 1.0), 2.0);',
            '\t\tvec3 cfAlb = diffuseColor.rgb, cfEm = vec3(0.0);',
            '\t\tfloat cfRo = roughnessFactor, cfMe = metalnessFactor, cfH = 0.0;',
            '\t\tcfShade(' + part + ', vCfP, cfLod, cfFr, normal, cfV, cfAlb, cfRo, cfMe, cfEm, cfH);',
            '\t\tfloat cfW = ' + (mask || '1.0') + ';',
            '\t\tdiffuseColor.rgb = mix(diffuseColor.rgb, cfAlb, cfW);',
            '\t\troughnessFactor = clamp(mix(roughnessFactor, cfRo, cfW), 0.04, 1.0);',
            '\t\tmetalnessFactor = mix(metalnessFactor, cfMe, cfW);',
            glowLine,
            '\t\ttotalEmissiveRadiance += cfEm * cfW;',
            '\t\tnormal = cfBump(normal, cfH * cfW, -vViewPosition);',
            '\t}'
        ].filter(Boolean).join('\n');
        _cfCache[ck] = { head: head.join('\n'), body: body };
        return _cfCache[ck];
    }

    /* Hands a material the finish's pattern, on top of whatever its own
       onBeforeCompile already does (the driver's shell paints itself first). */
    function clubFx(m, part, M, mask) {
        var u = M.fx;
        if (M._fxMats) M._fxMats.push({ m: m, part: part });
        var own = m.onBeforeCompile, ownKey = m.customProgramCacheKey;
        var hadOwn = own && own !== THREE.Material.prototype.onBeforeCompile;
        m.extensions = m.extensions || {};
        m.extensions.derivatives = true;
        m.onBeforeCompile = function (sh, r) {
            if (hadOwn) own.call(this, sh, r);
            var glsl = cfShaderFor(part, u.uCfMode.value | 0, u.uCfGrip.value | 0, mask);
            if (!glsl) return;
            Object.keys(u).forEach(function (k) { sh.uniforms[k] = u[k]; });
            sh.vertexShader = CF_VS + sh.vertexShader.replace('#include <begin_vertex>', CF_VS_BODY);
            sh.fragmentShader = glsl.head + sh.fragmentShader.replace('#include <emissivemap_fragment>', glsl.body);
        };
        var base = hadOwn && ownKey ? ownKey.call(m) : '';
        m.customProgramCacheKey = function () {
            var tag = part === CF_PART.grip ? (u.uCfGrip.value | 0) : (u.uCfMode.value | 0);
            if (!tag) return base;
            return base + '|club-fx-1-' + part + '-' + tag;
        };
        return m;
    }

    // Daylight falling into an open bag, drawn: a strip, light at the top.
    var _liner = null;
    function linerTexture() {
        if (_liner) return _liner;
        var cv = document.createElement('canvas');
        cv.width = 4; cv.height = 64;
        var g = G3.paper(cv);
        var grd = g.createLinearGradient(0, 0, 0, 64);
        // All of the fall-off is in the top hand's width: that is what shows.
        grd.addColorStop(0, '#4c555f');
        grd.addColorStop(0.045, '#262d34');
        grd.addColorStop(0.13, '#0e1216');
        grd.addColorStop(1, '#0a0d11');
        g.fillStyle = grd;
        g.fillRect(0, 0, 4, 64);
        _liner = srgbCanvas(cv);
        return _liner;
    }

    /* Grooves, drawn: a dozen lines across a face is a texture, not geometry.

       Two faces rather than one, because the two clubs that wear them are
       not making the same claim. An iron's grooves are a handful of wide
       lines over the middle of the face; a wedge's are twice as many, twice
       as fine, run the whole way across, and sit in a face that has been
       milled between them — that milling is most of why a wedge photographs
       the way it does, and it is the thing the old single texture had no way
       to say. Both are cached per shape rather than per club: five clubs
       asking for the same picture should not draw it five times.

       The same canvas goes in as `bumpMap` as well as `map`, which is what
       makes a groove an incision rather than a stripe — the lines catch the
       light along one edge and lose it along the other as the head turns. */
    var _faces = {};
    /* Which face a club wears. Four, because there are four ways a real face
       here is finished: an iron's grooves, a wedge's grooves over milling,
       the checker's spin face (milled in a fine check, which is the joke in
       its name and also exactly what a spin-milled face looks like), and a
       putter's plain milling with no grooves at all. The driver's face is
       painted into its shell; see `drvFaceArt`. */
    function faceKind(club) {
        var id = club ? club.id : '';
        if (id === 'putter' || id === 'mallet') return 'putter';
        if (id === 'wedge' || id === 'lob') return 'milled';
        if (id === 'checker') return 'checker';
        return 'grooved';
    }
    function faceTexture(club) {
        var key = faceKind(club);
        if (_faces[key]) return _faces[key];
        var N = 128;
        var cv = document.createElement('canvas');
        cv.width = cv.height = N;
        var g = G3.paper(cv);
        var m, y;

        if (key === 'putter') {
            g.fillStyle = '#bcc6d0';
            g.fillRect(0, 0, N, N);
            for (m = 0; m < N; m += 2) {
                g.fillStyle = m % 4 ? 'rgba(255, 255, 255, 0.10)' : 'rgba(20, 28, 36, 0.10)';
                g.fillRect(0, m, N, 1);
            }
            _faces[key] = srgbCanvas(cv);
            return _faces[key];
        }

        var fine = key !== 'grooved';
        g.fillStyle = fine ? '#c9d4de' : '#b6c1cc';
        g.fillRect(0, 0, N, N);

        if (fine) {
            // The milling: fine passes across the face, under the grooves
            // rather than instead of them.
            g.lineWidth = 1;
            for (m = 0; m < N; m += 2) {
                g.strokeStyle = 'rgba(255, 255, 255, ' + (m % 4 ? 0.05 : 0.11) + ')';
                g.beginPath(); g.moveTo(0, m + 0.5); g.lineTo(N, m + 0.5); g.stroke();
            }
        }
        if (key === 'checker') {
            for (var cy = 0; cy < N; cy += 8) {
                for (var cx = (cy / 8) % 2 ? 8 : 0; cx < N; cx += 16) {
                    g.fillStyle = 'rgba(24, 32, 41, 0.10)';
                    g.fillRect(cx, cy, 8, 8);
                }
            }
        }

        var step = fine ? 8 : 12, pad = fine ? 4 : 10;
        g.lineWidth = fine ? 2.5 : 4;
        for (y = step; y < N - step / 2; y += step) {
            g.strokeStyle = 'rgba(24, 32, 41, 0.72)';
            g.beginPath(); g.moveTo(pad, y); g.lineTo(N - pad, y); g.stroke();
            // The lip under each groove, which is the half a flat line was
            // missing: an edge that has been cut has a bright side.
            g.lineWidth = 1;
            g.strokeStyle = 'rgba(255, 255, 255, 0.30)';
            g.beginPath();
            g.moveTo(pad, y + (fine ? 2 : 3)); g.lineTo(N - pad, y + (fine ? 2 : 3));
            g.stroke();
            g.lineWidth = fine ? 2.5 : 4;
        }
        _faces[key] = srgbCanvas(cv);
        return _faces[key];
    }

    /* The driver's crown: a 2x2 twill of carbon fibre, each tow a dark
       bundle lit along its length, the way a weave catches the light
       differently on the cells that run across it. One 64px tile covers
       8mm of crown (see the UVs in `driverShell`) — 2mm tows. At 3mm and
       in mid greys it read as a wicker basket; dark, fine and under a
       clear coat it reads as what a carbon crown is, black with a weave in
       it when you look closely. */
    var _carbon = null;
    function carbonTexture() {
        if (_carbon) return _carbon;
        var N = 64, C = 16;
        var cv = document.createElement('canvas');
        cv.width = cv.height = N;
        var g = G3.paper(cv);
        for (var j = 0; j < N / C; j++) {
            for (var i = 0; i < N / C; i++) {
                var across = (i + j) % 2 === 0;
                var x = i * C, y = j * C;
                var grad = across
                    ? g.createLinearGradient(x, y, x, y + C)
                    : g.createLinearGradient(x, y, x + C, y);
                grad.addColorStop(0.0, '#07080a');
                grad.addColorStop(0.5, '#2a2f36');
                grad.addColorStop(1.0, '#07080a');
                g.fillStyle = grad;
                g.fillRect(x, y, C, C);
            }
        }
        _carbon = srgbCanvas(cv);
        _carbon.wrapS = _carbon.wrapT = THREE.RepeatWrapping;
        return _carbon;
    }

    /* ── one club ──────────────────────────────────────────────────────── */

    // Real lengths, in metres. A driver is 45 inches, a 7 iron 38 with the 5
    // and the 9 a step either side of it, wedges 35.5,
    // a putter 34 — and the mallet is a putter, which it was not until the
    // mallet had a head of its own: it fell through to the default 0.95.
    var LENGTHS = {
        driver: 1.14, wood3: 1.09, iron5: 0.98, iron: 0.97, iron9: 0.96,
        pitch: 0.95, chipper: 0.95, wedge: 0.91, lob: 0.89, checker: 0.92,
        putter: 0.86, mallet: 0.86
    };

    /* Grip, shaft, ferrule, head — bottom to top, because that is the order
       they are stacked in and the order they read in. The head is a different
       shape per club and is turned by the club's own loft about the axis across
       the face, which is the whole point of looking at it: an open face means
       the ball goes up. */
    /* A shaft tapers from a 0.0085 grip end to a 0.0055 tip, so a shortened
       stand-in for it (see STUB below) is cut from the same cone rather than
       drawn as a uniform rod: its cut end takes whatever radius the full
       shaft would have had at that height. */
    function taperedShaft(len, height, sides) {
        height = Math.min(height, len);
        var rTop = 0.0055, rBottom = 0.0085;
        var rCut = rBottom + (rTop - rBottom) * ((len - height) / len);
        return new THREE.CylinderGeometry(rTop, rCut, height, sides || 10);
    }

    /* How much shaft shows near the head once the picker has wrapped into a
       grid of more than one row (see relayoutOpen / syncStubs). A shaft is
       real-world length — 0.86 to 1.14 metres — and a row is 0.42 apart, so
       drawn whole every club's shaft runs on well past the row under it and
       out the far side of whatever club is parked there. Cut to a stub short
       enough to clear the next row down, a club still reads as a club — head,
       ferrule and a hand's width of shaft — without appearing to belong to
       its neighbour's card — and short enough to end behind its own card
       rather than poking out under it, which read as a stray line hanging off
       every card in the grid. */
    var STUB = 0.22;

    /* What a finger lands on: found by the raycaster, never drawn. At no
       opacity it was still ten draws a frame over the corner of the screen. */
    function unseen() { return new THREE.MeshBasicMaterial({ visible: false }); }
    function buildClub(club, M) {
        var g = new THREE.Group();
        var len = _show ? _show.len : _forBall ? ballShaft(club.id, _forBall === 'man') : (LENGTHS[club.id] || 0.95);

        var fullGeo = taperedShaft(len, len, _show ? 28 : 10);
        var stubLen = Math.min(len, STUB);
        var stubGeo = taperedShaft(len, stubLen);
        var shaft = new THREE.Mesh(fullGeo, M.steel);
        shaft.position.y = len / 2;
        g.add(shaft);

        // The grip is at the bottom, down in the bag, and the head at the top
        // where it can be seen and clicked. Rubber grips are about 10 inches.
        var grip = new THREE.Mesh(new THREE.CylinderGeometry(0.0105, 0.0135, 0.25, 10), M.grip);
        grip.position.y = 0.125;
        g.add(grip);
        var cap = new THREE.Mesh(new THREE.CylinderGeometry(0.0135, 0.012, 0.014, 10), M.dark);
        cap.position.y = 0.007;
        g.add(cap);

        var head = new THREE.Group();
        head.position.y = len - 0.004;
        /* The loft is in the head now, as the face leaning back from the
           hosel: turning the whole head by it bent every hosel off its
           shaft. See `mount`. */
        var built = buildHead(club, M);
        head.add(built);
        // The ball's copy is mirrored whole, golfer and all (`buildAddress`).
        if (!_forBall) head.scale.x = handed();
        g.add(head);

        /* The ferrule: the joint between shaft and hosel, and the part that
           does most for "this is a golf club". A real one is a short black
           sleeve that runs from the shaft's own width out to the hosel's,
           so the one flows into the other. It used to be a 30mm bead in the
           club's colour, fatter than the hosel above it, with a black collar
           under it and a gap of bare shaft between the two — a shaft with a
           head stuck on, which was the thing everybody noticed.

           It ends where `mount` seats the hosel, and its top is the width
           that hosel is at the top, which is different for every head. The
           club's colour is still here — it is the legend that tells a shut
           bag's clubs apart — as a ring at the foot of the ferrule, the way
           a fitter's trim ring sits on a real one. */
        var neck = built.userData.neck || 0.0068;
        var seat = len - 0.004 + HOSEL_SEAT, fl = 0.021;
        var ferrule = new THREE.Mesh(new THREE.LatheGeometry([
            [0.0059, 0], [0.0061, 0.005], [0.0061 + (neck - 0.0061) * 0.55, 0.013],
            [neck - 0.0005, 0.019], [neck - 0.0005, fl]
        ].map(function (q) { return new THREE.Vector2(q[0], q[1]); }), 24), M.ferrule);
        ferrule.position.y = seat - fl + 0.0005;
        g.add(ferrule);
        var trim = new THREE.Mesh(
            new THREE.CylinderGeometry(0.0064, 0.0064, 0.005, 24, 1, true),
            new THREE.MeshStandardMaterial({
                color: ink(look(club.id).metal), metalness: 0.15, roughness: 0.30,
                envMap: studioRadiance(), envMapIntensity: 0.9
            }));
        trim.position.y = seat - fl + 0.0045;
        g.add(trim);

        var hit = new THREE.Mesh(
            new THREE.BoxGeometry(0.20, 0.20, 0.24),
            unseen()
        );
        hit.position.set(0, len + 0.02, 0.05);
        hit.userData.clubId = club.id;
        g.add(hit);

        /* Everything that has to hang *beside* the head without turning with
           it goes in here, and `update` keeps its yaw the negative of the
           club's own. Two things need that and both are new: the card, which
           is anchored on the head's own bounding box and would swing out of
           line the moment the head was turned to show its face; and the halo
           behind the club in hand, which is a sprite and would orbit the
           shaft rather than stay behind the thing it is marking. */
        var pivot = new THREE.Group();
        g.add(pivot);

        g.userData.clubId = club.id;
        g.userData.len = len;
        return {
            group: g, hit: hit, head: head, len: len, pivot: pivot, at: built.userData.at,
            shaft: shaft, fullGeo: fullGeo, stubGeo: stubGeo, stubLen: stubLen,
            grip: grip, cap: cap
        };
    }

    /* Heads, modelled from photographs and spec sheets rather than guessed
       at. Real sizes throughout: the USGA caps a driver at 127mm heel to toe
       and 71mm tall; a 7 iron is 76–80mm of blade with a 6–8mm topline and a
       17–24mm sole, and its toe stands no more than about 0.62 of its length;
       a wedge is a taller teardrop with a wide, cambered sole; an Anser putter
       is 100mm of face with a flange behind it and a weight at each end.

       And one look per head rather than one shape per head, because the row
       is a shop window: the driver is a carbon-crowned, ring-skirted modern
       driver after the TaylorMade SIM2 Max; the irons are perimeter-weighted
       cavity backs with a two-tone medallion in the cavity, after PXG; the
       wedges are muscle-back teardrops with a cambered sole; the putter is a
       heel-toe Anser blade on a plumber's neck; and the mallet is a two-ball,
       which is the one putter anybody can name from across a room.

       Everything is built in the head's own frame, and that frame is the club
       as it stands in a bag — grip down in the well, head up where it can be
       seen. The origin is where the shaft ends, +Y runs on past it to the
       sole, +X is the way the face looks, and Z is heel to toe with the head
       hung out to +Z from a hosel at z = 0. Two ways of drawing in it recur
       often enough to have names: `backward` extrudes an outline drawn *on
       the face* back into the head, and `upward` extrudes an outline drawn
       *from above* up off the sole. */

    // From p toward q by d, never past half the edge.
    function toward(p, q, d) {
        var dx = q[0] - p[0], dy = q[1] - p[1];
        var L = Math.sqrt(dx * dx + dy * dy) || 1;
        d = Math.min(d, L / 2);
        return [p[0] + dx / L * d, p[1] + dy / L * d];
    }

    /* A polygon with every corner rounded by its own radius. A club head is a
       handful of straight-ish edges and a handful of very different curves —
       a sharp leading edge, a round toe, a heel that blends into the neck —
       and writing it as corners and radii is what keeps an outline readable
       and tunable, where a run of hand-placed Béziers was neither. */
    function roundPoly(pts, radii, into) {
        var sh = into || new THREE.Shape();
        var n = pts.length;
        for (var i = 0; i < n; i++) {
            var p = pts[i];
            var r = typeof radii === 'number' ? radii : radii[i];
            var a = toward(p, pts[(i + n - 1) % n], r), b = toward(p, pts[(i + 1) % n], r);
            if (i === 0) sh.moveTo(a[0], a[1]); else sh.lineTo(a[0], a[1]);
            sh.quadraticCurveTo(p[0], p[1], b[0], b[1]);
        }
        sh.closePath();
        return sh;
    }

    /* Normals that are smooth across a curve and sharp across an edge.

       r128's ExtrudeGeometry is not indexed and computes its normals per
       face, so every bevel came out faceted — a row of flat strips round a
       toe where there should be one highlight sliding round it. Averaging
       every face at a corner the other way smooths the leading edge of a
       blade into a pillow. This averages only the faces within `deg` of
       each other, which is what a modelling package calls an auto-smooth
       angle. */
    function creased(geo, deg) {
        var pos = geo.attributes.position, n = pos.count;
        var lim = Math.cos(deg * Math.PI / 180);
        var fn = new Float32Array(n * 3);
        var a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
        var i, j, k;
        for (i = 0; i < n; i += 3) {
            a.fromBufferAttribute(pos, i);
            b.fromBufferAttribute(pos, i + 1).sub(a);
            c.fromBufferAttribute(pos, i + 2).sub(a);
            b.cross(c);
            var L = b.length();
            if (L > 0) b.multiplyScalar(1 / L);
            for (k = 0; k < 3; k++) { fn[(i + k) * 3] = b.x; fn[(i + k) * 3 + 1] = b.y; fn[(i + k) * 3 + 2] = b.z; }
        }
        var buckets = {};
        for (i = 0; i < n; i++) {
            var key = Math.round(pos.getX(i) * 1e5) + ',' + Math.round(pos.getY(i) * 1e5) + ',' +
                Math.round(pos.getZ(i) * 1e5);
            (buckets[key] || (buckets[key] = [])).push(i);
        }
        var out = new Float32Array(n * 3);
        Object.keys(buckets).forEach(function (key) {
            var list = buckets[key];
            for (var x = 0; x < list.length; x++) {
                var p = list[x] * 3, sx = 0, sy = 0, sz = 0;
                for (var y = 0; y < list.length; y++) {
                    var q = list[y] * 3;
                    if (fn[p] * fn[q] + fn[p + 1] * fn[q + 1] + fn[p + 2] * fn[q + 2] >= lim) {
                        sx += fn[q]; sy += fn[q + 1]; sz += fn[q + 2];
                    }
                }
                var m = Math.sqrt(sx * sx + sy * sy + sz * sz) || 1;
                out[p] = sx / m; out[p + 1] = sy / m; out[p + 2] = sz / m;
            }
        });
        geo.setAttribute('normal', new THREE.BufferAttribute(out, 3));
        return geo;
    }

    /* An outline drawn on the face — x heel to toe, y topline down to the
       sole — pushed back into the head from `front`. The bevel grows the
       outline by its own size, so the solid starts at `front` exactly and
       ends `depth + 2 * bevel` behind it. `plain` is for a part a few
       millimetres across, seen from two metres. */
    function backward(shape, depth, bevel, front, plain) {
        var geo = new THREE.ExtrudeGeometry(shape, {
            depth: depth, curveSegments: plain ? 3 : 14, bevelEnabled: bevel > 0,
            bevelSegments: plain ? 1 : 3, bevelSize: bevel, bevelThickness: bevel
        });
        geo.rotateY(-Math.PI / 2);           // extrusion runs to -x, outline x to +z
        geo.translate(front - bevel, 0, 0);
        return creased(geo, 40);
    }

    /* An outline drawn from above — x the way the face looks, y heel to toe —
       stood up off a sole at `sole`, `height` tall including its bevels. */
    function upward(shape, height, bevel, sole) {
        var geo = new THREE.ExtrudeGeometry(shape, {
            depth: Math.max(0.0002, height - 2 * bevel), curveSegments: 14,
            bevelEnabled: bevel > 0, bevelSegments: 3, bevelSize: bevel, bevelThickness: bevel
        });
        geo.rotateX(Math.PI / 2);            // outline y to +z, extrusion to -y
        geo.translate(0, sole - bevel, 0);
        return creased(geo, 40);
    }

    // A round bar from a to b — a neck, a crank, a weight screw.
    function rod(mat, a, b, r0, r1, seg) {
        var d = new THREE.Vector3().subVectors(b, a);
        var m = new THREE.Mesh(new THREE.CylinderGeometry(r1, r0, d.length(), seg || 16), mat);
        m.position.copy(a).addScaledVector(d, 0.5);
        m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
        return m;
    }
    function v3(x, y, z) { return new THREE.Vector3(x, y, z); }

    /* The face itself, as a flat plate cut to an outline drawn in the face
       plane, with fresh UVs over its own box: `ShapeGeometry` hands out the
       shape's own coordinates as texture coordinates, which for a head
       measured in metres is the first 8% of the picture stretched over the
       whole face. Shrunk about its middle by `inset`, so the grooves stop
       short of the edge the way milling does. */
    function facePlate(shape, inset) {
        var geo = new THREE.ShapeGeometry(shape, 16);
        geo.computeBoundingBox();
        var b = geo.boundingBox;
        var cx = (b.min.x + b.max.x) / 2, cy = (b.min.y + b.max.y) / 2;
        geo.translate(-cx, -cy, 0);
        geo.scale(inset, inset, 1);
        geo.translate(cx, cy, 0);

        geo.computeBoundingBox();
        b = geo.boundingBox;
        var w = b.max.x - b.min.x, hh = b.max.y - b.min.y;
        var pos = geo.attributes.position, uv = geo.attributes.uv;
        for (var i = 0; i < pos.count; i++) {
            uv.setXY(i, (pos.getX(i) - b.min.x) / w, (pos.getY(i) - b.min.y) / hh);
        }
        uv.needsUpdate = true;
        return geo;
    }

    /* ── the address frame ──────────────────────────────────────────────── */

    /* Every head below is built the way it sits behind a ball — soled on the
       ground — and only then hung on the shaft by `mount`. In this frame y is
       up off the ground, +x is the way the face looks, the toe is toward -z
       and the hosel rises from the heel, toward +z.

       It used to be the other way about: heads were drawn straight in the
       bag's frame, with the shaft running square into the top of every one,
       and that frame could not say the two angles that make a club look like
       a club. One is the lie — the 58 to 70 degrees between shaft and ground,
       which is why a club held upright hangs its head off to one side instead
       of standing on the shaft like a T. The other is loft as the face
       leaning back *from the hosel*: turning a whole head by its loft also
       turned its hosel, so a 58 degree wedge sat on a shaft bent through 58
       degrees. Here a face is lofted and the hosel is not.

       A head builder adds its parts to an address-frame group and returns
       where its hosel ends and at what lie; `mount` does the rest. */

    // The shaft runs this way out of the hosel, in the address frame.
    function shaftDir(lie) { return v3(0, Math.sin(lie), Math.cos(lie)); }

    /* Hangs an address-frame head on the bag frame's shaft: the hosel's top
       goes to the end of the shaft and the shaft's own direction to -y, which
       is a turn about x alone because a square-soled shaft has no x in it.
       The toe then comes up off the horizontal by 90 degrees less the lie,
       which is exactly how a club held upright hangs. The top is let down
       from the very end of the shaft to leave room for the ferrule, which
       `buildClub` sizes to the hosel's width at the top — `at.r`. */
    var HOSEL_SEAT = -0.011;
    function mount(a, at) {
        var turn = new THREE.Group();
        a.position.set(-at.top.x, -at.top.y, -at.top.z);
        turn.add(a);
        turn.rotation.x = at.lie + Math.PI / 2;
        var g = new THREE.Group();
        g.position.y = HOSEL_SEAT;
        g.add(turn);
        g.userData.neck = at.r;
        g.userData.at = at;
        return g;
    }

    /* Bakes a group's meshes into `into` in the group's own frame, and pushes
       anything below `floor` up onto it. That is what lets an iron's blade be
       drawn flat, as it always was, and then lofted: leaning a blade back
       about its leading edge swings the foot of its back below the ground,
       and the sole that is built under it in this frame is where that metal
       belongs. */
    function settle(group, into, floor) {
        group.updateMatrixWorld(true);
        group.traverse(function (o) {
            if (!o.isMesh) return;
            var geo = o.geometry.clone();
            geo.applyMatrix4(o.matrixWorld);
            var pos = geo.attributes.position, moved = false;
            for (var i = 0; i < pos.count; i++) {
                if (pos.getY(i) < floor) { pos.setY(i, floor); moved = true; }
            }
            if (moved && !geo.index) creased(geo, 40);
            into.add(new THREE.Mesh(geo, o.material));
        });
    }

    /* A turned part — a hosel, a neck, a sleeve — from a profile of
       [radius, distance along] pairs, stood on `base` and pointing along
       `dir`. A lathe rather than a cylinder because a hosel is not a tube:
       it flares into the head it grows out of. */
    function turned(mat, base, dir, profile, seg) {
        var geo = new THREE.LatheGeometry(profile.map(function (p) {
            return new THREE.Vector2(p[0], p[1]);
        }), seg || 28);
        var m = new THREE.Mesh(geo, mat);
        m.quaternion.setFromUnitVectors(v3(0, 1, 0), dir.clone().normalize());
        m.position.copy(base);
        return m;
    }

    /* ── the driver ─────────────────────────────────────────────────────── */

    /* After the TaylorMade SIM2 Max, from photographs: a 460cc pear, glossy
       carbon crown, a white frame round the face and the heel, a blue forged
       ring for a skirt, a dark face with the Twist Face scorelines, and a
       sole with a keel running back to a weight.

       From above it is a broad pear — a wide face, its widest point a third
       of the way back, a big round toe and a heel that runs nearly straight
       back from the hosel: 125mm heel to toe and 112 face to back. A closed
       curve through points rather than corners and radii, because a 460cc
       head has no corners anywhere. */
    var DRV_PLAN = [
        [0.006, -0.057], [0.003, -0.094], [-0.012, -0.113], [-0.038, -0.120],
        [-0.070, -0.114], [-0.096, -0.092], [-0.110, -0.058], [-0.104, -0.026],
        [-0.084, -0.004], [-0.054, 0.006], [-0.024, 0.006], [-0.004, -0.006],
        [0.004, -0.028]
    ];
    var DRV_C = { x: -0.050, z: -0.057 };      // where the bearings are taken from
    var DRV_LIE = 58 * Math.PI / 180;
    /* The face: a bulge across it and a roll up it, both about 300mm in
       radius — the curvature every wood has — leaning back by the club's loft
       about a point 28mm off the ground. The head is cut by this surface, so
       the face's outline is whatever the head's own front makes of it: round
       at the toe, low at the heel, nearly straight along the sole. */
    var DRV_FACE = { y: 0.028, z: -0.057, bulge: 0.30, roll: 0.28 };
    function drvFaceX(y, z, tl) {
        var dy = y - DRV_FACE.y, dz = z - DRV_FACE.z;
        return -dy * tl - dz * dz / (2 * DRV_FACE.bulge) - dy * dy / (2 * DRV_FACE.roll);
    }
    /* The line round the head where the crown meets the skirt: highest at
       the toe, lowest at the back — a modern driver's skirt is tall at the
       front and nearly gone at the tail. */
    function drvEdge(x, z) {
        var back = Math.max(0, Math.min(1, -x / 0.11));
        var toe = Math.max(0, Math.min(1, -(z + 0.057) / 0.063));
        return 0.031 - 0.008 * back + 0.004 * toe * (1 - back);
    }
    /* How high the crown stands at (x, z): a dome peaking about a third of
       the way back and a little toward the toe, falling off to the heel. */
    function drvCrown(x, z) {
        var u = (x + 0.036) / 0.062, w = (z + 0.062) / 0.074;
        return 0.039 + 0.028 * Math.exp(-u * u - w * w);
    }
    // The sole, cambered heel to toe and lifting toward the back.
    function drvBase(x, z) {
        var dz = z + 0.060, dx = Math.max(0, -x - 0.030);
        return dz * dz / 0.34 + dx * dx / 0.5;
    }
    // How square each half is: the crown rounder at the back than at the
    // face, where it has to stand up to meet the top of a tall face.
    function drvPow(top, cosBearing) {
        return top ? 2.3 + 1.4 * smooth01((cosBearing - 0.2) / 0.8) : 4.2;
    }
    function smooth01(t) { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }

    // The plan's radius from DRV_C at any bearing, off a table of the curve.
    var _drvTable = null;
    function drvRadius(a) {
        if (!_drvTable) {
            var curve = new THREE.CatmullRomCurve3(DRV_PLAN.map(function (p) {
                return v3(p[0], 0, p[1]);
            }), true, 'centripetal');
            _drvTable = curve.getSpacedPoints(720).map(function (p) {
                var dx = p.x - DRV_C.x, dz = p.z - DRV_C.z;
                return { a: Math.atan2(dz, dx), r: Math.sqrt(dx * dx + dz * dz) };
            }).sort(function (u, w) { return u.a - w.a; });
        }
        /* The first entry at or past this bearing, by halving. It was a walk
           along the table from the start, and the artwork below asks once a
           pixel — half a million times a driver, 360 steps a time on
           average: 1.1 s of a 2 s boot on a desktop and several seconds on a
           phone, and again the first time the driver was taken in hand. The
           table is sorted by bearing, so the entry the walk stopped at is the
           one this finds, and the answer is the same number. */
        var t = _drvTable, n = t.length, lo = 0, hi = n;
        while (lo < hi) {
            var mid = (lo + hi) >> 1;
            if (t[mid].a < a) lo = mid + 1; else hi = mid;
        }
        if (lo >= n) return t[0].r;
        var p = t[(lo + n - 1) % n], q = t[lo];
        var la = lo === 0 ? p.a - 2 * Math.PI : p.a;
        return p.r + (q.r - p.r) * (a - la) / ((q.a - la) || 1);
    }
    // The sole's height under any point of the plan, for parts that sit on it.
    function drvSoleY(x, z) {
        var dx = x - DRV_C.x, dz = z - DRV_C.z;
        var a = Math.atan2(dz, dx), R = drvRadius(a);
        var s = Math.min(1, Math.sqrt(dx * dx + dz * dz) / R);
        var e = drvEdge(DRV_C.x + Math.cos(a) * R, DRV_C.z + Math.sin(a) * R);
        var n = drvPow(false, Math.cos(a));
        return e - (e - drvBase(x, z)) * Math.pow(1 - Math.pow(s, n), 1 / n);
    }

    /* The shell: one closed surface, swept round the plan a bearing at a
       time. Each bearing is a profile from the middle of the sole out to the
       edge and back in over the crown, and each half of it is a superellipse
       — so the sole is flat with a rounded edge, the skirt stands up, and the
       crown domes into a height read off `drvCrown` — and then everything in
       front of the face surface is pushed back onto it.

       The last build was a sphere squashed into a box and sliced flat at the
       front: square shoulders, a letterbox face and a crown that never
       rose. Every one of those was a choice of exponent, and none of them is
       how a driver looks.

       `sk` runs from -1 in the middle of the sole through 0 at the skirt line
       to +1 in the middle of the crown, smoothly, so the shader can paint the
       skirt as a band of the profile rather than of height — which is what
       keeps the ring the same width all the way round a skirt that is 20mm
       tall at the toe and 10 at the tail. */
    /* The sweep itself: every vertex of the shell, handed to `emit` with its
       number. Two things walk it — the shell, at either fineness, and the
       measure of the face below — so that there is one copy of the shape. */
    function drvSweep(NT, NP, emit) {
        var rows = [], i, j;
        for (i = NP - 1; i >= 0; i--) rows.push({ top: false, phi: i / NP * Math.PI / 2 });
        for (i = 1; i < NP; i++) rows.push({ top: true, phi: i / NP * Math.PI / 2 });
        var nr = rows.length;
        emit(0, DRV_C.x, drvBase(DRV_C.x, DRV_C.z), DRV_C.z, -1);
        for (j = 0; j < NT; j++) {
            var a = -Math.PI + j / NT * 2 * Math.PI;
            var ca = Math.cos(a), sa = Math.sin(a), R = drvRadius(a);
            var e = drvEdge(DRV_C.x + ca * R, DRV_C.z + sa * R);
            for (i = 0; i < nr; i++) {
                var row = rows[i], n = drvPow(row.top, ca);
                var s = Math.pow(Math.cos(row.phi), 2 / n), h = Math.pow(Math.sin(row.phi), 2 / n);
                var x = DRV_C.x + ca * R * s, z = DRV_C.z + sa * R * s;
                var y = row.top ? e + (drvCrown(x, z) - e) * h : e - (e - drvBase(x, z)) * h;
                emit(1 + i * NT + j, x, y, z, (row.top ? 1 : -1) * row.phi / (Math.PI / 2));
            }
        }
        emit(nr * NT + 1, DRV_C.x, drvCrown(DRV_C.x, DRV_C.z), DRV_C.z, 1);
        return nr;
    }

    /* How fine the shell is swept. `FINE` is the one the picker shows: the
       row is opened to look at the heads, a driver's fills a fifth of a
       phone's width there, and its face is cut by pushing vertices back, so
       the cut is only as clean as the mesh is fine. It is 38,000 triangles —
       five times any other club and as many as the other six in a long bag
       together — and it was also what stood in the shut bag in the corner
       and at the ball, forty pixels wide, and what the shadow map drew: on a
       long hole, more than half of every frame's triangles were one driver
       head drawn three times. So those three take `COARSE`, a seventh of
       it, and the fine one is put on only while the row is open
       (`fineShells`). Both wear the one material, which paints by position
       rather than by triangle, so the artwork does not move between them. */
    var DRV_FINE = { nt: 240, np: 40 }, DRV_COARSE = { nt: 96, np: 14 };

    /* Where the face lies on the shell, for the material to lay its artwork
       on: measured off the fine sweep whichever shell is being made, so a
       coarse head and a fine one are painted the same. */
    var _drvFaces = {};
    function drvFaceBox(tl) {
        var key = tl.toFixed(5);
        if (_drvFaces[key]) return _drvFaces[key];
        var face = { z0: 1, z1: -1, y0: 1, y1: -1 };
        drvSweep(DRV_FINE.nt, DRV_FINE.np, function (k, x, y, z) {
            if (x <= drvFaceX(y, z, tl)) return;
            face.z0 = Math.min(face.z0, z); face.z1 = Math.max(face.z1, z);
            face.y0 = Math.min(face.y0, y); face.y1 = Math.max(face.y1, y);
        });
        return (_drvFaces[key] = face);
    }

    function driverShell(tl, coarse) {
        var NT = coarse ? DRV_COARSE.nt : DRV_FINE.nt, NP = coarse ? DRV_COARSE.np : DRV_FINE.np;
        var nr = 2 * NP - 1, count = nr * NT + 2;
        var P = new Float32Array(count * 3), SK = new Float32Array(count), UV = new Float32Array(count * 2);

        drvSweep(NT, NP, function (k, x, y, z, sk) {
            var fx = drvFaceX(y, z, tl);
            if (x > fx) x = fx;
            P[k * 3] = x; P[k * 3 + 1] = y; P[k * 3 + 2] = z;
            SK[k] = sk;
            UV[k * 2] = z / 0.008; UV[k * 2 + 1] = x / 0.008;
        });
        var i, j;

        var idx = [];
        function at(r, c) { return 1 + r * NT + (c % NT); }
        for (j = 0; j < NT; j++) {
            idx.push(0, at(0, j), at(0, j + 1));
            for (i = 0; i < nr - 1; i++) {
                idx.push(at(i, j), at(i + 1, j), at(i, j + 1));
                idx.push(at(i + 1, j), at(i + 1, j + 1), at(i, j + 1));
            }
            idx.push(at(nr - 1, j), count - 1, at(nr - 1, j + 1));
        }
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(P, 3));
        geo.setAttribute('sk', new THREE.BufferAttribute(SK, 1));
        geo.setAttribute('uv', new THREE.BufferAttribute(UV, 2));
        geo.setIndex(idx);
        geo.computeVertexNormals();
        geo.userData.face = drvFaceBox(tl);
        return geo;
    }

    // Each shell is made once and shared: the bag's driver and the one at
    // the ball are the same club.
    var _drvShells = {};
    function driverShellOnce(tl, coarse) {
        var key = tl.toFixed(5) + (coarse ? ':coarse' : ':fine');
        return _drvShells[key] || (_drvShells[key] = driverShell(tl, coarse));
    }

    /* The bag's own drivers, which wear the fine shell while the row is open
       and the coarse one otherwise. The fine one is only made when it is
       first wanted — by a hole whose bag has a driver in it (`warm`), or by
       the row opening. */
    var _drvFine = [], _fineOn = false, _forBall = false, _show = null;
    function shownAll(o) { for (; o; o = o.parent) if (!o.visible) return false; return true; }
    /* Asked per driver and every frame rather than once per opening: the
       club in hand comes back into the row a few frames after the row
       starts to open (`inHand`), and a driver judged while it was still
       hidden would be read coarse for the whole of the picker. */
    function fineShells(on) {
        on = !!on;
        if (!on && !_fineOn) return;
        _fineOn = on;
        _drvFine.forEach(function (d) {
            var fine = on && shownAll(d.mesh.parent);
            if (fine === !!d.fine) return;
            d.fine = fine;
            d.mesh.geometry = driverShellOnce(d.tl, !fine);
        });
    }

    /* The artwork, drawn flat and laid on the shell from straight above (the
       crown) and straight below (the sole) — one square of plan, 140mm a
       side, for each. Drawn a pixel at a time where a shape is a distance
       from an edge of the head, so the white frame follows the real outline
       and not an approximation of it, and with the canvas for lettering.
       Transparent wherever the carbon should show through. */
    var DRV_ART = { x0: -0.116, z0: -0.128, span: 0.140, px: 512 };
    function drvArt(paint, letter) {
        var N = DRV_ART.px, cv = document.createElement('canvas');
        cv.width = cv.height = N;
        var g = G3.paper(cv);
        var img = null, step = DRV_ART.span / N;
        function pixels() {
            img = g.createImageData(N, N);
            var d = img.data;
            for (var jy = 0; jy < N; jy++) {
                // Canvas rows run down the plan from the face: a texture's v is
                // flipped on upload, so the top row is the far end of x.
                var x = DRV_ART.x0 + (1 - (jy + 0.5) / N) * DRV_ART.span;
                for (var ix = 0; ix < N; ix++) {
                    var z = DRV_ART.z0 + (ix + 0.5) / N * DRV_ART.span;
                    var dx = x - DRV_C.x, dz = z - DRV_C.z, ang = Math.atan2(dz, dx);
                    var R = drvRadius(ang), r = Math.sqrt(dx * dx + dz * dz);
                    var c = paint(x, z, (R - r), ang, step);
                    if (!c) continue;
                    var k = (jy * N + ix) * 4;
                    d[k] = c[0]; d[k + 1] = c[1]; d[k + 2] = c[2]; d[k + 3] = Math.round(255 * c[3]);
                }
            }
        }
        function lay() {
            if (!img) pixels();
            g.putImageData(img, 0, 0);
            if (letter) {
                letter(g, function (x, z) {
                    return [(z - DRV_ART.z0) / DRV_ART.span * N, (1 - (x - DRV_ART.x0) / DRV_ART.span) * N];
                }, N / DRV_ART.span);
            }
        }
        lay();
        var t = srgbCanvas(cv);
        t.anisotropy = 8;
        /* Lettered artwork is set in the page's own typeface, which may not
           have arrived when the bag is built. It is drawn once and kept
           (`drvArtOnce`), so `watchFonts` lays it again when the face lands
           — the pixels are kept for that, the lettering alone is redrawn —
           and then lets go of them. `setHand` lays it again too, and that
           is rare enough to work the pixels out afresh. */
        if (letter) {
            t.reletter = function () { lay(); t.needsUpdate = true; };
            t.letGo = function () { img = null; };
        }
        return t;
    }
    // Coverage of "inside by `inside` metres", antialiased over a pixel.
    function cover(inside, step) { return Math.max(0, Math.min(1, inside / step + 0.5)); }

    function drvCrownArt(tl) {
        return drvArt(function (x, z, edge, ang, step) {
            /* The frame's run back along the heel, narrowing to nothing a
               little over halfway down it. Its run along the top of the face
               is painted in the shader, where the face itself is known. */
            var along = smooth01((-x - 0.012) / 0.058);
            var heelSide = smooth01((Math.sin(ang) - 0.25) / 0.35);
            var frame = heelSide * cover(0.012 * (1 - along) - edge, step);
            /* A small alignment mark in the middle, behind the frame — the
               maker's mark sits there on the real thing. A short bar across
               and a shorter one back from it. */
            var mx = x + 0.0145, mz = z + 0.057;
            var mark = Math.max(
                cover(0.0007 - Math.abs(mx), step) * cover(0.0034 - Math.abs(mz), step),
                cover(0.0006 - Math.abs(mz), step) * cover(0.0024 - Math.abs(mx + 0.0024), step));
            var a = Math.max(frame, mark);
            return a > 0 ? [238, 241, 244, a] : null;
        });
    }

    function drvSoleArt(tl, L) {
        var ring = new THREE.Color(L.metal), blue = [ring.r * 255, ring.g * 255, ring.b * 255];
        return drvArt(function (x, z, edge, ang, step) {
            var lead = drvFaceX(0.004, z, tl) - x;          // back from the leading edge
            var mid = z + 0.057;
            /* The speed pocket: a slot across the sole a centimetre behind
               the leading edge, its back lip catching the light. */
            var span = cover(0.033 - Math.abs(mid), step);
            var slot = span * cover(0.0019 - Math.abs(lead - 0.0102), step);
            if (slot > 0) return [8, 10, 12, slot];
            var lip = span * cover(0.0006 - Math.abs(lead - 0.0128), step);
            if (lip > 0) return [150, 162, 174, lip];
            // A plate of brushed titanium across the front of the sole.
            var plate = cover(0.020 - lead, step) * cover(edge - 0.0015, step);
            if (plate > 0) return [74, 82, 92, plate];
            /* Stripes of the club's colour along each side of the keel, and
               a yellow-green tick outside each — the SIM2's accent colour. */
            var kx = -x - 0.044;
            if (kx > 0 && kx < 0.046) {
                var half = 0.0105 + 0.004 * kx / 0.046;
                var off = Math.abs(mid) - half;
                var st = cover(0.0009 - Math.abs(off - 0.0018), step);
                if (st > 0) return [blue[0], blue[1], blue[2], st];
                var tick = cover(0.0007 - Math.abs(off - 0.0046), step) * cover(0.006 - Math.abs(kx - 0.012), step);
                if (tick > 0) return [196, 228, 58, tick];
            }
            return null;
        }, function (g, px, k) {
            /* The name, in white, across the sole between the plate and the
               keel. Set to read from underneath with the face nearest you —
               which, on a canvas laid on from above, is the right way up
               mirrored top to bottom. A right-hander's head is the model
               mirrored (`handed`), so its name is written backwards. */
            var at = px(-0.0315, -0.057);
            g.save();
            g.translate(at[0], at[1]);
            g.scale(handed(), -1);
            g.fillStyle = '#eef1f4';
            g.font = 'italic 800 ' + (0.0105 * k).toFixed(1) + 'px ' + FACE;
            g.textAlign = 'center';
            g.textBaseline = 'middle';
            g.fillText('RIFT', 0, 0);
            g.restore();
        });
    }

    /* The face: charcoal, finely milled across, with the Twist Face lines —
       five rows, each a line and a dot on either side of the middle and a
       short line between them on the middle three, drawn in toward the
       corners where the face is narrower. Twice as wide as it is tall, as
       the face is, so the dots stay round. */
    function drvFaceArt() {
        var W = 512, H = 256, cv = document.createElement('canvas');
        cv.width = W; cv.height = H;
        var g = G3.paper(cv);
        g.fillStyle = '#1c1f23';
        g.fillRect(0, 0, W, H);
        for (var m = 0; m < H; m += 2) {
            g.fillStyle = 'rgba(255, 255, 255, ' + (0.02 + 0.03 * ((m * 7919) % 5) / 5).toFixed(3) + ')';
            g.fillRect(0, m, W, 1);
        }
        g.strokeStyle = g.fillStyle = 'rgba(236, 240, 244, 0.9)';
        g.lineWidth = 3;
        g.lineCap = 'round';
        [[0.31, 0.27], [0.40, 0.21], [0.49, 0.19], [0.58, 0.21], [0.67, 0.27]].forEach(function (row, i) {
            var y = row[0] * H, l = row[1] * W, c = W / 2;
            g.beginPath(); g.moveTo(l, y); g.lineTo(c - 0.085 * W, y); g.stroke();
            g.beginPath(); g.moveTo(c + 0.085 * W, y); g.lineTo(W - l, y); g.stroke();
            g.beginPath(); g.arc(c - 0.062 * W, y, 3, 0, 2 * Math.PI); g.fill();
            g.beginPath(); g.arc(c + 0.062 * W, y, 3, 0, 2 * Math.PI); g.fill();
            if (i > 0 && i < 4) {
                g.beginPath(); g.moveTo(c - 0.030 * W, y); g.lineTo(c + 0.030 * W, y); g.stroke();
            }
        });
        var t = srgbCanvas(cv);
        t.anisotropy = 8;
        return t;
    }

    /* Each piece of artwork is drawn once and kept. A driver is modelled
       twice — in the bag, and again as the club in hand at the ball
       (`addressClub`) — and the second copy used to paint the same half a
       million pixels over again, on the frame the club was first shown.
       Nothing disposes of these, and two materials may share a texture. */
    var _drvArtKept = {};
    function drvArtOnce(key, make) {
        return _drvArtKept[key] || (_drvArtKept[key] = make());
    }

    /* The shell's one material, painted in its shader: carbon under a clear
       coat where no artwork covers it, the artwork from above or below
       depending on which half of the profile a pixel is on, the ring and the
       hairline over it as bands of the profile, and the face wherever the
       pixel lies on the face surface. Painted per pixel because every
       boundary drawn on triangles came out as a saw blade.

       The artwork goes through `sRGBToLinear` by hand: three.js decodes a
       texture for the slots it knows (`map`), and a sampler of our own is
       handed the canvas's bytes as they are — which read as linear made a
       charcoal face a pale grey. */
    function driverSkin(L, tl, face, M) {
        var m = new THREE.MeshPhysicalMaterial({
            map: carbonTexture(), metalness: 0.25, roughness: 0.42,
            clearcoat: 1.0, clearcoatRoughness: 0.05,
            envMap: studioRadiance(), envMapIntensity: ENV_LIGHT
        });
        var uni = {
            uCrownArt: { value: drvArtOnce('crown:' + tl.toFixed(5), function () { return drvCrownArt(tl); }) },
            uSoleArt: { value: drvArtOnce('sole:' + tl.toFixed(5) + ':' + L.metal, function () { return drvSoleArt(tl, L); }) },
            uFaceArt: { value: drvArtOnce('face', drvFaceArt) },
            uRing: { value: ink(L.metal) },
            uTanLoft: { value: tl },
            uFaceBox: { value: new THREE.Vector4(face.z1 - 0.002, face.y0 - 0.001,
                face.z1 - face.z0 - 0.004, face.y1 - face.y0 + 0.002) }
        };
        function f(n) { return n.toFixed(5); }
        m.onBeforeCompile = function (sh) {
            Object.keys(uni).forEach(function (k) { sh.uniforms[k] = uni[k]; });
            sh.vertexShader = 'attribute float sk;\nvarying float vSk;\nvarying vec3 vLocal;\n' +
                sh.vertexShader.replace('#include <begin_vertex>',
                    '#include <begin_vertex>\n\tvSk = sk;\n\tvLocal = position;');
            sh.fragmentShader = [
                'uniform sampler2D uCrownArt;', 'uniform sampler2D uSoleArt;', 'uniform sampler2D uFaceArt;',
                'uniform vec3 uRing;', 'uniform float uTanLoft;', 'uniform vec4 uFaceBox;',
                'varying float vSk;', 'varying vec3 vLocal;', ''
            ].join('\n') + sh.fragmentShader.replace('#include <metalnessmap_fragment>', [
                '#include <metalnessmap_fragment>',
                '\tvec2 dPlan = vec2((vLocal.z - ' + f(DRV_ART.z0) + ') / ' + f(DRV_ART.span) + ',',
                '\t\t(vLocal.x - ' + f(DRV_ART.x0) + ') / ' + f(DRV_ART.span) + ');',
                '\tvec4 dTop = sRGBToLinear(texture2D(uCrownArt, dPlan));',
                '\tvec4 dBot = sRGBToLinear(texture2D(uSoleArt, dPlan));',
                '\tfloat dUp = smoothstep(-0.01, 0.01, vSk);',
                '\tvec3 dCarbon = diffuseColor.rgb;',
                '\tvec3 dCol = mix(mix(dCarbon * 0.85, dBot.rgb, dBot.a), mix(dCarbon, dTop.rgb, dTop.a), dUp);',
                '\tfloat dPaint = mix(dBot.a, dTop.a, dUp);',
                '\tfloat dRough = mix(mix(0.52, roughnessFactor, dUp), 0.34, dPaint);',
                '\tfloat dMetal = mix(metalnessFactor, 0.0, dPaint);',
                '\tfloat dCoat = mix(0.6, 1.0, dUp);',
                /* The ring: round the back and both sides, the whole skirt
                   from the sole's edge up to the crown's, with a hairline of
                   the same blue a little way up the crown. */
                '\tvec2 dRel = vLocal.xz - vec2(' + f(DRV_C.x) + ', ' + f(DRV_C.z) + ');',
                '\tfloat dFwd = dRel.x / max(length(dRel), 1e-5);',
                '\tfloat dRear = 1.0 - smoothstep(0.30, 0.55, dFwd);',
                '\tfloat dRing = dRear * smoothstep(-0.30, -0.27, vSk) * (1.0 - smoothstep(0.018, 0.026, vSk));',
                '\tfloat dHair = dRear * smoothstep(0.075, 0.085, vSk) * (1.0 - smoothstep(0.100, 0.110, vSk));',
                '\tdCol = mix(dCol, uRing, max(dRing, dHair));',
                '\tdRough = mix(dRough, 0.30, dRing);',
                '\tdMetal = mix(dMetal, 0.6, dRing);',
                '\tdCoat = mix(dCoat, 0.4, dRing);',
                // The face, wherever the pixel is on the face surface.
                '\tfloat dY = vLocal.y - ' + f(DRV_FACE.y) + ', dZ = vLocal.z - ' + f(DRV_FACE.z) + ';',
                '\tfloat dFx = -dY * uTanLoft - dZ * dZ / ' + f(2 * DRV_FACE.bulge) +
                    ' - dY * dY / ' + f(2 * DRV_FACE.roll) + ';',
                /* The white frame along the top of the face: a band of the
                   crown a few millimetres deep behind the face edge, widening
                   toward the heel, and only on the crown — the skirt round
                   the toe and the sole's leading edge stay dark. */
                '\tfloat dBehind = dFx - vLocal.x;',
                '\tfloat dWide = 0.0040 + 0.0065 * smoothstep(-0.034, 0.0, vLocal.z);',
                '\tfloat dFrame = (1.0 - smoothstep(dWide - 0.0003, dWide + 0.0003, dBehind)) *',
                '\t\tsmoothstep(0.28, 0.34, vSk);',
                '\tdCol = mix(dCol, vec3(0.85, 0.88, 0.90), dFrame);',
                '\tdRough = mix(dRough, 0.34, dFrame);',
                '\tdMetal = mix(dMetal, 0.0, dFrame);',
                '\tfloat dOn = smoothstep(-0.0007, -0.0002, vLocal.x - dFx);',
                '\tvec2 dFuv = vec2((uFaceBox.x - vLocal.z) / uFaceBox.z, (vLocal.y - uFaceBox.y) / uFaceBox.w);',
                '\tdCol = mix(dCol, sRGBToLinear(texture2D(uFaceArt, dFuv)).rgb, dOn);',
                '\tdRough = mix(dRough, 0.40, dOn);',
                '\tdMetal = mix(dMetal, 0.45, dOn);',
                '\tdCoat = mix(dCoat, 0.0, dOn);',
                '\tdiffuseColor.rgb = dCol;',
                '\troughnessFactor = dRough;',
                '\tmetalnessFactor = dMetal;'
            ].join('\n')).replace('#include <lights_physical_fragment>',
                '#include <lights_physical_fragment>\n#ifdef CLEARCOAT\n\tmaterial.clearcoat *= dCoat;\n#endif');
        };
        m.customProgramCacheKey = function () { return 'loft-driver-skin-2'; };
        /* The finish's pattern goes on the carbon, and only the carbon: the
           face, its white frame and the artwork stay the driver's own. The
           ring and the hairline take the finish's paint (`fxPaint`). */
        if (M && M.fx) {
            M.ring = uni.uRing.value;
            M.ringOwn = L.metal;
            clubFx(m, CF_PART.crown, M, '(1.0 - dPaint) * (1.0 - dOn) * (1.0 - dFrame) * (1.0 - max(dRing, dHair))');
            fxPaint(M, _show ? null : _finish);
        }
        return m;
    }

    function buildDriver(a, M, club) {
        var L = look(club.id);
        var tl = Math.tan(club.loft || 0);
        var fw = club.id === 'wood3';
        var sx = fw ? 0.84 : 1, sy = fw ? 0.78 : 1, sz = fw ? 0.84 : 1;
        var head = fw ? new THREE.Group() : a;
        if (fw) { head.scale.set(sx, sy, sz); a.add(head); }
        // The shop's showcase is a close-up: it is the fine shell from the start.
        var shell = driverShellOnce(tl, !_show);
        var skinned = new THREE.Mesh(shell, driverSkin(L, tl, shell.userData.face, M));
        head.add(skinned);
        if (!_forBall && !_show) _drvFine.push({ mesh: skinned, tl: tl });

        // Gloss black: the keel and the neck.
        var gloss = new THREE.MeshPhysicalMaterial({
            color: ink(0x15181c), metalness: 0.3, roughness: 0.32,
            clearcoat: 1.0, clearcoatRoughness: 0.06,
            envMap: studioRadiance(), envMapIntensity: ENV_LIGHT
        });

        /* The keel, which on a SIM2 is the "inertia generator": a raised
           spine down the back of the sole, narrow at the front and widening
           to a weight at the tail. Its top is buried in the shell and its
           foot follows the sole down, standing proudest at the back. */
        var keel = upward(roundPoly([
            [-0.044, -0.0635], [-0.044, -0.0505], [-0.103, -0.0455], [-0.103, -0.0685]
        ], [0.004, 0.004, 0.008, 0.008]), 0.010, 0.0016, 0);
        var kp = keel.attributes.position;
        for (var i = 0; i < kp.count; i++) {
            var kx = kp.getX(i), kz = kp.getZ(i);
            var proud = 0.0006 + 0.0038 * smooth01((-kx - 0.046) / 0.030);
            var up = Math.max(0, Math.min(1, -kp.getY(i) / 0.010));
            kp.setY(i, drvSoleY(kx, kz) - proud + up * (proud + 0.004));
        }
        creased(keel, 40);
        head.add(new THREE.Mesh(keel, gloss));
        // The weight in the tail of it, with a hex socket.
        var wy = drvSoleY(-0.098, -0.057) - 0.0045;
        head.add(rod(M.chrome, v3(-0.098, wy, -0.057), v3(-0.098, wy + 0.004, -0.057), 0.0075, 0.0075, 32));
        head.add(rod(M.insert, v3(-0.098, wy - 0.0003, -0.057), v3(-0.098, wy + 0.001, -0.057), 0.0028, 0.0028, 6));

        /* The hosel: a neck flaring out of the heel, then the adjustable
           sleeve — black, with the white index band every one has — which
           the club's ferrule runs into. The shaft's line is 17mm behind the leading edge,
           which is the face progression of a modern driver: the face stands
           that far ahead of the shaft. */
        var lie = fw ? 57.5 : DRV_LIE;
        var d = shaftDir(lie);
        var base = v3(-0.017 * sx, 0, -0.024 * sz);
        a.add(turned(gloss, base.clone().addScaledVector(d, 0.016 * sy), d, [
            [0, 0], [0.0135 * sx, 0.002], [0.0128 * sx, 0.022], [0.0098, 0.031], [0.0086, 0.038], [0.0086, 0.040], [0, 0.040]
        ]));
        a.add(turned(M.insert, base.clone().addScaledVector(d, 0.056 * sy), d, [
            [0, 0], [0.0083, 0], [0.0081, 0.026], [0, 0.026]
        ]));
        a.add(turned(M.white, base.clone().addScaledVector(d, 0.056 * sy + 0.0185), d, [
            [0.0084, 0], [0.0084, 0.0016]
        ]));
        return { top: base.clone().addScaledVector(d, 0.056 * sy + 0.026), lie: lie, r: 0.0081 };
    }

    /* ── irons and wedges ───────────────────────────────────────────────── */

    /* One family, four members. Lengths in metres: `len` heel to toe, `heel`
       and `toe` the blade's height at each end, `neck` how much hosel stands
       above the blade, `sole` the sole's width front to back, `cavity` a
       perimeter-weighted back (else a muscle), `drop` a teardrop topline that
       climbs to a high toe, and `bounce` how far the trailing edge of the
       sole hangs below the leading one, per metre of sole. `lie` is the
       angle between shaft and ground, which climbs as the shaft shortens. */
    var IRONS = {
        iron5:   { len: 0.080, heel: 0.031, toe: 0.047, neck: 0.035, sole: 0.018, cavity: true, lie: 61.5 },
        iron:    { len: 0.078, heel: 0.033, toe: 0.050, neck: 0.036, sole: 0.019, cavity: true, lie: 62.5 },
        iron9:   { len: 0.076, heel: 0.035, toe: 0.053, neck: 0.038, sole: 0.021, cavity: true, lie: 63 },
        pitch:   { len: 0.075, heel: 0.036, toe: 0.054, neck: 0.040, sole: 0.022, cavity: true, lie: 63.5 },
        chipper: { len: 0.075, heel: 0.036, toe: 0.054, neck: 0.040, sole: 0.022, cavity: true, lie: 63.5 },
        wedge:   { len: 0.080, heel: 0.029, toe: 0.059, neck: 0.044, sole: 0.026, drop: true, bounce: 0.14, lie: 64 },
        lob:     { len: 0.079, heel: 0.029, toe: 0.060, neck: 0.045, sole: 0.023, drop: true, bounce: 0.08, lie: 64 },
        checker: { len: 0.078, heel: 0.031, toe: 0.056, neck: 0.042, sole: 0.024, drop: true, bounce: 0.08, lie: 64 }
    };

    function bladeOutline(p, S) {
        if (p.drop) {
            return roundPoly([
                [0.001, S - p.heel], [p.len * 0.55, S - p.heel - 0.009],
                [p.len - 0.004, S - p.toe + 0.004], [p.len, S - p.toe * 0.42],
                [p.len - 0.016, S], [0.006, S], [-0.002, S - 0.013]
            ], [0.004, 0.030, 0.022, 0.022, 0.014, 0.007, 0.004]);
        }
        return roundPoly([
            [0.001, S - p.heel], [p.len - 0.015, S - p.toe],
            [p.len, S - p.toe + 0.021], [p.len - 0.010, S],
            [0.006, S], [-0.002, S - 0.013]
        ], [0.004, 0.016, 0.014, 0.010, 0.007, 0.004]);
    }

    /* An iron's steel is one skin: the hosel, the heel it bends round into, the
       blade, its back and its sole, swept from the top of the hosel to the tip
       of the toe as a ring of points a station at a time. It used to be a
       plate, a rim, a bar for the sole and a tube for the hosel pushed into
       each other, and at the foot they did not meet: the bar stood out in
       front of the face as a shelf (the owner: "the lower part is a bit
       bad"). One skin has no joints to get wrong, and at IRON_COARSE it is a
       quarter of the triangles the parts were ("way to many polygons …
       please be efficient"). The shop's close-up asks for IRON_FINE.

       Everything is in the address frame. A ring starts at the leading edge
       and goes up the face, over the topline, down the back and forward along
       the sole. */
    var IRON_FINE = { blade: 34, heel: 9, neck: 3 }, IRON_COARSE = { blade: 13, heel: 4, neck: 1 };
    var IRON_TOP = 0.0056;          // the topline's thickness
    var IRON_FLOOR = 0.0034;        // the face's own, in the bottom of a cavity
    var IRON_MUSCLE = 0.0030;       // how much more a wedge's muscle has

    // How high the blade starts and ends `z` along it from the heel, measured up the face.
    function bladeSpan(p, S) {
        var pts = bladeOutline(p, S).getPoints(10);
        function at(z) {
            var lo = Infinity, hi = -Infinity;
            for (var i = 0; i < pts.length; i++) {
                var u = pts[i], v = pts[(i + 1) % pts.length];
                if ((u.x - z) * (v.x - z) > 0 || u.x === v.x) continue;
                var y = S - (u.y + (v.y - u.y) * (z - u.x) / (v.x - u.x));
                lo = Math.min(lo, y); hi = Math.max(hi, y);
            }
            return [lo, hi];
        }
        // The heel's own corners belong to the hosel: carried straight on instead.
        var h0 = at(0.014)[1], slope = (at(0.024)[1] - h0) / 0.010;
        function span(z) { return z < 0.014 ? [0, h0 + slope * (z - 0.014)] : at(z); }
        span.tip = pts.reduce(function (m, v) { return Math.max(m, v.x); }, 0);
        return span;
    }

    // The back of the blade at `z`: how deep it is, and where the sole's bar meets it.
    function ironBack(p, L, z, s0) {
        var c = Math.cos(L), sn = Math.max(0.02, Math.sin(L));
        var hollow = p.cavity ? smooth01((z - 0.0115) / 0.0028) * smooth01((p.len - 0.0080 - z) / 0.0028) : 0;
        var n = p.cavity ? IRON_TOP + (IRON_FLOOR - IRON_TOP) * hollow : IRON_TOP + IRON_MUSCLE;
        var bar = 0.0105;
        return { n: n, hollow: hollow,
            s: Math.min((p.sole - 0.0012 - n * c) / sn, (bar + n * sn) / c) + s0 };
    }

    function ironRing(p, L, z, span, depth) {
        var c = Math.cos(L), sn = Math.sin(L);
        var s0 = span[0], s1 = span[1], h = s1 - s0;
        var g = Math.min(1, h / 0.024), T = IRON_TOP * depth;
        var k = ironBack(p, L, z, s0), n = T + (k.n - IRON_TOP) * depth * smooth01(g), i;
        // `s` up the face from the leading edge, `d` back into the head.
        function F(s, d) { d += (IRON_TOP - T) / 2; return [-s * sn - d * c, s * c - d * sn]; }
        var out = [];
        for (i = 0; i < 4; i++) out.push(F(s0 + 0.0012 * g + (h - 0.0024 * g) * i / 3, 0));
        out.push(F(s1 - 0.0002 * g, 0.0006 * depth), F(s1, T * 0.5), F(s1 - 0.0003 * g, T - 0.0006 * depth));
        var sB = Math.min(k.s, s0 + h * 0.62), back;
        if (p.cavity) {
            var sA = s1 - 0.0058 * g;
            back = [[s1 - 0.0016 * g, T], [sA, T], [sA - 0.0012 * g, n + (T - n) * 0.12], [sA - 0.0026 * g, n],
                    [(sA + sB) / 2, n], [sB + 0.0022 * g, n], [sB, n + (T - n) * 0.25]];
        } else {
            var up = Math.min(s1 - 0.004 * g, sB + 0.016 * g);
            back = [[s1 - 0.0016 * g, T], [(s1 + up) / 2, T + 0.0002 * g], [up, T + (n - T) * 0.12],
                    [up + (sB - up) * 0.25, T + (n - T) * 0.62], [up + (sB - up) * 0.48, n], [up + (sB - up) * 0.75, n], [sB, n]];
        }
        back.forEach(function (q) { out.push(F(q[0], q[1])); });

        /* The sole, on the ground rather than on the face: from the back of
           the bar down to the trailing edge and forward over its camber to
           the leading edge, which a wedge carries clear by its bounce. Past
           the turn of the toe it draws in under the blade and is gone. */
        var toe = 1 - smooth01((g - 0.3) / 0.7), y0 = s0 * c, x0 = -s0 * sn;
        var w = -(p.sole * (1 - 0.25 * smooth01((z - p.len * 0.6) / (p.len * 0.4))));
        w = Math.min(w, F(sB, n)[0]);
        var hb = Math.max(0.0012, F(sB, n)[1] - y0 - 0.0008) * (1 - 0.5 * toe);
        var lead = (p.bounce || 0.03) * p.sole * g, x1 = x0 - 0.0010 * g;
        out.push([w + 0.0012 * g, y0 + hb], [w, y0 + hb * 0.72], [w, y0 + hb * 0.36],
                 [w + (x1 - w) * 0.10, y0 + hb * 0.06], [w + (x1 - w) * 0.42, y0],
                 [w + (x1 - w) * 0.78, y0 + lead * 0.55], [x1, y0 + lead + 0.0002],
                 [x0 - 0.0002 * g, y0 + lead * 0.6 + 0.0007 * g]);
        for (i = 14; i < 22; i++) {
            var u = (i - 13.5) / 8, e = F(s0 + 0.0012 * g * Math.abs(2 * u - 1), T * (1 - u));
            out[i] = [out[i][0] + (e[0] - out[i][0]) * toe, out[i][1] + (e[1] - out[i][1]) * toe];
        }
        return out;
    }

    function ironShell(p, L, lie, top, neck, q) {
        var S = p.neck + p.heel, spanAt = bladeSpan(p, S);
        var c = Math.cos(L), s = Math.sin(L);
        var rings = [], i, j;

        /* The bend: a fan of rings round a line in the crook between hosel and
           topline, `rf` off both. A ring is held as (x, how far from that
           line), which is what the hosel's circle and the blade's section are
           both written in, so one melts into the other as the fan turns. */
        var rf = p.drop ? 0.0075 : 0.0055, R = 0.0076;
        var first = 0, heel = ironRing(p, L, first, spanAt(first), 1);
        var yP = rf + heel.reduce(function (m, v) { return Math.max(m, v[1]); }, 0);
        var Ay = yP - Math.cos(lie) * (rf + R);
        var Az = top.z + (Ay - top.y) / Math.tan(lie);
        var zP = Az - Math.sin(lie) * (rf + R);
        var N = heel.length, d = shaftDir(lie);
        // Where each point of a ring goes on the hosel's circle, leading edge first. Turned by the
        // loft, so the face runs up into the front of the hosel without a twist.
        var ang = heel.map(function (v, k) {
            return L + (k < 4 ? -0.65 + 1.3 * k / 3 : k < 7 ? 0.65 + 0.35 * (k - 3)
                : k < 14 ? 1.7 + 0.27 * (k - 6) : 3.59 + 0.227 * (k - 13));
        });
        function circle(r, k) { return [top.x + r * Math.cos(ang[k]), r * Math.sin(ang[k])]; }

        // The top of the hosel, turned in under the ferrule, and down to the bend.
        var A = v3(top.x, Ay, Az), run = top.clone().sub(A).dot(d);
        var U = v3(0, Math.cos(lie), -Math.sin(lie));
        function neckRing(along, r) {
            return heel.map(function (v, k) {
                var o = circle(r, k);
                return v3(o[0], A.y + d.y * along + U.y * o[1], A.z + d.z * along + U.z * o[1]);
            });
        }
        rings.push(neckRing(run, neck * 0.78), neckRing(run, neck - 0.0002), neckRing(run - 0.0004, neck));
        for (i = 1; i < q.neck; i++) rings.push(neckRing(run * (1 - i / q.neck), neck + (R - neck) * i / q.neck));
        for (i = 0; i <= q.heel; i++) {
            var f = 1 - i / q.heel, th = lie * f, e = 1 - Math.pow(1 - f, 2.1);
            e = e + (smooth01(f) - e) * 0.35;
            rings.push(heel.map(function (v, k) {
                var o = circle(R, k);
                var x = v[0] + (o[0] - v[0]) * (e + smooth01(f)) / 2, r = (yP - v[1]) + (rf + R - o[1] - (yP - v[1])) * e;
                return v3(x, Math.max(0, yP - Math.cos(th) * r), zP + Math.sin(th) * r);
            }));
        }

        /* Along the blade, crowded where it changes: the walls of the cavity
           and the turn of the toe. */
        var z0 = -zP, len = spanAt.tip, tip = len - 0.00002, zs = [];
        var at = p.cavity ? [0.0102, 0.0118, 0.0142, 0.024, p.len * 0.5, len - 0.022, len - 0.015, len - 0.0110, len - 0.0080, len - 0.0052, len - 0.0028, len - 0.0010, tip]
            : [0.012, 0.020, p.len * 0.38, p.len * 0.52, p.len * 0.64, len - 0.022, len - 0.016, len - 0.0110, len - 0.0072, len - 0.0044, len - 0.0024, len - 0.0009, tip];
        at = at.filter(function (z) { return z > z0 + 0.0008; });
        for (i = 0; i < q.blade; i++) {
            var u = (i + 1) / q.blade * at.length - 1, lo = Math.floor(u), prev = lo < 0 ? z0 : at[lo];
            zs.push(prev + ((at[lo + 1] === undefined ? tip : at[lo + 1]) - prev) * (u - lo));
        }
        zs.forEach(function (z) {
            // The edge at the toe is round front to back as well.
            var m = 1 - Math.min(1, (len - z) / 0.0036), depth = 0.25 + 0.75 * Math.sqrt(1 - m * m);
            rings.push(ironRing(p, L, z, spanAt(z), depth).map(function (v) { return v3(v[0], Math.max(0, v[1]), -z); }));
        });

        var pos = [], uv = [], idx = [];
        rings.forEach(function (ring) {
            ring.forEach(function (v) { pos.push(v.x, v.y, v.z); uv.push(-v.z, v.y); });
        });
        for (i = 0; i < rings.length - 1; i++) {
            for (j = 0; j < N; j++) {
                var a0 = i * N + j, a1 = i * N + (j + 1) % N, b0 = a0 + N, b1 = a1 + N;
                idx.push(a0, b0, a1, a1, b0, b1);
            }
        }
        // The tip of the toe, shut with a point in the middle of its last ring.
        var last = rings[rings.length - 1], mid = v3(0, 0, 0), li = (rings.length - 1) * N;
        last.forEach(function (v) { mid.addScaledVector(v, 1 / N); });
        pos.push(mid.x, mid.y, mid.z - 0.0001); uv.push(-mid.z, mid.y);
        for (j = 0; j < N; j++) idx.push(li + j, rings.length * N, li + (j + 1) % N);
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        geo.setIndex(idx);
        geo.computeVertexNormals();
        geo.userData.heel = z0;       // where the blade starts and the bend is over
        return geo;
    }

    /* The skin, and on it the three things that are not steel: the grooves on
       the face, and the medallion in the cavity or the stripe on the muscle.
       Those are drawn on the face, standing on its sole at y = S in the bag's
       old frame, then turned over into the address frame and leaned back by
       the loft about the leading edge, as the skin is. */
    function buildIron(a, M, club) {
        var p = IRONS[club.id] || IRONS.iron, L = club.loft || 0;
        var S = p.neck + p.heel;            // where the sole is
        var lie = p.lie * Math.PI / 180, neck = 0.0068;
        /* The hosel's front stands a few millimetres ahead of the leading
           edge: offset, which every iron has and which is half of what makes
           one look like an iron rather than a hatchet. It rises at the club's
           lie and does not lean with the face. */
        var top = v3(-0.004, 0.0085, -0.003).addScaledVector(shaftDir(lie), 0.056);
        var skin = ironShell(p, L, lie, top, neck, _show ? IRON_FINE : IRON_COARSE);
        a.add(new THREE.Mesh(skin, M.head));

        var g = new THREE.Group();
        if (p.cavity) {
            /* The medallion, after PXG: a dark plate with the club's colour
               standing on it, in the bottom of the cavity where the eye goes
               first. It is what tells a 7 iron from a pitch from behind. */
            var zc = p.len * 0.47, slope = (p.toe - p.heel) / p.len;
            var low = ironBack(p, L, zc, 0).s, high = bladeSpan(p, S)(zc)[1] - 0.0084;
            var yc = S - (low + high) / 2 - 0.0006, tall = Math.min(0.0062, (high - low) / 2 - 0.0012);
            function plate(w, h) {
                return roundPoly([
                    [zc - w, yc - h + slope * w], [zc + w, yc - h - slope * w],
                    [zc + w, yc + h - slope * w * 0.4], [zc - w, yc + h + slope * w * 0.4]
                ], Math.min(h, 0.003));
            }
            g.add(new THREE.Mesh(backward(plate(0.019, tall), 0.0006, 0.0004, -IRON_FLOOR + 0.0003, !_show), M.insert));
            g.add(new THREE.Mesh(backward(plate(0.0145, tall * 0.55), 0.0006, 0.0003, -IRON_FLOOR - 0.0008, !_show), M.paint));
        } else {
            // The stripe across a wedge's muscle, in the club's colour.
            var zs = p.len * 0.50, ys = S - (ironBack(p, L, zs, 0).s + 0.0052);
            var stripe = roundPoly([
                [zs - 0.016, ys - 0.0012], [zs + 0.016, ys - 0.0012],
                [zs + 0.016, ys + 0.0012], [zs - 0.016, ys + 0.0012]
            ], 0.0011);
            g.add(new THREE.Mesh(backward(stripe, 0.0004, 0.0003, -IRON_TOP - IRON_MUSCLE + 0.0004, !_show), M.paint));
        }

        // The grooves, on a plate cut to the face's own outline and drawn in
        // from the heel to where the face is flat.
        var plateGeo = facePlate(bladeOutline(p, S), p.drop ? 0.88 : 0.84);
        plateGeo.computeBoundingBox();
        var px0 = plateGeo.boundingBox.min.x, px1 = plateGeo.boundingBox.max.x, from = Math.max(px0, skin.userData.heel + 0.0012);
        plateGeo.translate(-px1, 0, 0);
        plateGeo.scale((px1 - from) / (px1 - px0), 1, 1);
        plateGeo.translate(px1, 0, 0);
        plateGeo.rotateY(-Math.PI / 2);
        plateGeo.translate(0.0003, 0, 0);
        g.add(new THREE.Mesh(plateGeo, M.grooves));

        var flip = new THREE.Group();
        flip.rotation.x = Math.PI;
        flip.position.y = S;
        flip.add(g);
        var lofted = new THREE.Group();
        lofted.rotation.z = L;
        lofted.add(flip);
        settle(lofted, a, 0.0004);
        return { top: top, lie: lie, r: neck };
    }

    /* ── putters ────────────────────────────────────────────────────────── */

    /* The Anser: a face block, a low flange behind it, a weight standing at
       heel and toe, a sight line on the flange, and a plumber's neck — down
       off the shaft, across, and down again into the heel. The head is drawn
       standing on its sole at y = S, the way the irons are, and turned over
       into the address frame; the neck is drawn there. */
    var PUTTER_LIE = 70 * Math.PI / 180;
    function soled(g, S) {
        var flip = new THREE.Group();
        flip.rotation.x = Math.PI;
        flip.position.y = S;
        flip.add(g);
        return flip;
    }
    function buildBlade(a, M) {
        var S = 0.056, H = 0.023, top = S - H;
        var g = new THREE.Group();
        g.add(new THREE.Mesh(upward(roundPoly([
            [-0.0055, -0.0045], [-0.0055, 0.0945], [-0.0115, 0.0945], [-0.0115, -0.0045]
        ], [0.002, 0.002, 0.003, 0.003]), H, 0.0015, S), M.head));
        g.add(new THREE.Mesh(upward(roundPoly([
            [-0.010, -0.002], [-0.010, 0.092], [-0.032, 0.089], [-0.032, 0.001]
        ], [0.002, 0.002, 0.010, 0.010]), 0.0080, 0.0015, S), M.head));
        [[-0.004, 0.011], [0.079, 0.093]].forEach(function (zz) {
            g.add(new THREE.Mesh(upward(roundPoly([
                [-0.010, zz[0]], [-0.010, zz[1]], [-0.029, zz[1] - 0.002], [-0.029, zz[0] + 0.002]
            ], [0.002, 0.002, 0.006, 0.006]), 0.019, 0.0018, S), M.head));
        });
        var sight = new THREE.Mesh(new THREE.BoxGeometry(0.017, 0.0010, 0.0024), M.paint);
        sight.position.set(-0.021, S - 0.0080 - 0.0002, 0.045);
        g.add(sight);
        var dot = new THREE.Mesh(new THREE.BoxGeometry(0.004, 0.0008, 0.0018), M.paint);
        dot.position.set(-0.0085, top - 0.0002, 0.045);
        g.add(dot);

        var face = facePlate(roundPoly([
            [0.000, top + 0.0025], [0.090, top + 0.0025], [0.090, S - 0.0025], [0.000, S - 0.0025]
        ], 0.0025), 1);
        face.rotateY(-Math.PI / 2);
        face.translate(-0.0038, 0, 0);
        g.add(new THREE.Mesh(face, M.grooves));

        a.add(soled(g, S));

        /* The neck: up out of the heel, across toward the heel and a little
           forward of the face, and from there the shaft's own line at the
           putter's lie — so the bend is in the neck, where a plumber's neck
           has it, and the shaft runs straight out of it. */
        var d = shaftDir(PUTTER_LIE);
        var n0 = v3(-0.008, H - 0.002, -0.016), n1 = v3(-0.008, H + 0.013, -0.016);
        var n2 = v3(-0.0005, H + 0.013, -0.004), top2 = n2.clone().addScaledVector(d, 0.030);
        a.add(rod(M.head, n0, n1, 0.0060, 0.0058));
        a.add(rod(M.head, n1, n2, 0.0056, 0.0056));
        a.add(rod(M.head, n2, top2, 0.0058, 0.0062));
        [n1, n2].forEach(function (at) {
            var elbow = new THREE.Mesh(new THREE.SphereGeometry(0.0058, 14, 10), M.head);
            elbow.position.copy(at);
            a.add(elbow);
        });
        return { top: top2, lie: PUTTER_LIE, r: 0.0062 };
    }

    /* The two-ball: a half-moon mallet with two white discs on its back,
       lined up behind the ball — the alignment aid the design is named for,
       and why it reads as itself at any size. The club's colour runs along
       the top of the face, and the face is a dark insert. */
    function buildMallet(a, M) {
        var S = 0.056, H = 0.024, top = S - H;
        var g = new THREE.Group();
        g.add(new THREE.Mesh(upward(roundPoly([
            [-0.004, -0.004], [-0.004, 0.100], [-0.030, 0.102], [-0.070, 0.084],
            [-0.076, 0.048], [-0.070, 0.012], [-0.030, -0.006]
        ], [0.004, 0.004, 0.020, 0.022, 0.030, 0.022, 0.020]), H, 0.003, S), M.head));
        [-0.030, -0.057].forEach(function (x) {
            g.add(rod(M.insert, v3(x, top + 0.0004, 0.048), v3(x, top - 0.0008, 0.048), 0.0122, 0.0122, 32));
            g.add(rod(M.white, v3(x, top + 0.0002, 0.048), v3(x, top - 0.0016, 0.048), 0.0104, 0.0104, 32));
        });
        var band = new THREE.Mesh(new THREE.BoxGeometry(0.0045, 0.0012, 0.084), M.paint);
        band.position.set(-0.0105, top - 0.0003, 0.048);
        g.add(band);
        var insert = new THREE.Mesh(new THREE.BoxGeometry(0.0018, H - 0.009, 0.086), M.insert);
        insert.position.set(-0.004 + 0.0030 + 0.0006, S - H / 2, 0.048);
        g.add(insert);
        a.add(soled(g, S));
        // A slant neck: one straight bend from the shaft into the heel.
        var base = v3(-0.006, H - 0.002, -0.013);
        var top2 = base.clone().add(v3(0.004, 0, 0)).addScaledVector(shaftDir(PUTTER_LIE), 0.050);
        a.add(rod(M.head, base, top2, 0.0064, 0.0060));
        return { top: top2, lie: PUTTER_LIE, r: 0.0060 };
    }

    function buildHead(club, M) {
        var a = new THREE.Group(), at;
        if (club.id === 'driver' || club.id === 'wood3') at = buildDriver(a, M, club);
        else if (club.id === 'putter') at = buildBlade(a, M);
        else if (club.id === 'mallet') at = buildMallet(a, M);
        else at = buildIron(a, M, club);
        return mount(a, at);
    }

    /* ── the bag itself ────────────────────────────────────────────────── */

    /* A cart bag: 0.89 tall, a 0.26 cuff, and the details that make it one
       rather than a cylinder — a moulded top with a rolled lip, a divider
       cross in the mouth, a printed band under the cuff, padded pockets, a
       strap and a rubber foot.

       Where those details *sit* matters as much as having them. The bag stands
       mostly below the bottom of the screen on purpose, so everything that
       says "golf bag" rather than "bin" has to live in the hand's width of it
       that shows: the cuff, the piping under it, the band with the name on
       it and the carry handle. The pockets, the strap and the foot are still
       modelled, and are still the first things you see if the window is tall
       enough to show them, but they are no longer carrying the silhouette on
       their own. */
    var BAG_H = 0.89, BAG_R = 0.13, WELL = 0.72;

    /* Which way round the bag is standing, as an angle about its own axis.
       `place` twists the whole rig by -TWIST so it is seen from the corner
       rather than square on, which means the part of it facing the camera is
       this far round from local +z. Anything meant to be *read* — the name on
       the side — is centred here rather than on the bag's nominal front. */
    var TWIST = 0.62, FACING = TWIST;

    /* The body's outline, foot to cuff, as [height, radius] in metres.

       One outline rather than a stack of cylinders, because the stack is what
       the last pass looked like: five tubes of slightly different widths, each
       with its own hard step, which reads as a bin assembled from parts. And
       one outline because everything else on the bag is fitted *to* it — the
       band, the piping, the pockets are all read off `radiusAt`, so none of
       them can float off the taper the way a fixed-radius ring did (the old
       seams were 0.99 of the cuff's radius on a body that narrows to 0.86, so
       the lower one hung a centimetre clear of the bag all the way round).

       Straight between the foot and the cuff, so a band wrapped anywhere on it
       is an exact cone rather than an approximation of one. */
    var BODY_LINE = [[0.06, BAG_R * 0.88], [0.80, BAG_R * 1.0], [BAG_H - 0.06, BAG_R * 1.0]];
    function radiusAt(y) {
        var L = BODY_LINE;
        if (y <= L[0][0]) return L[0][1];
        for (var i = 1; i < L.length; i++) {
            if (y <= L[i][0]) {
                var t = (y - L[i - 1][0]) / (L[i][0] - L[i - 1][0]);
                return L[i - 1][1] + (L[i][1] - L[i - 1][1]) * t;
            }
        }
        return L[L.length - 1][1];
    }

    function lathe(pts, mat, seg) {
        return new THREE.Mesh(new THREE.LatheGeometry(pts.map(function (p) {
            return new THREE.Vector2(p[1], p[0]);
        }), seg || 48), mat);
    }

    // A band laid on the body between two heights, `out` proud of it. `from`
    // and `span` make it a panel rather than a ring.
    function wrap(y0, y1, out, mat, from, span) {
        var m = new THREE.Mesh(new THREE.CylinderGeometry(
            radiusAt(y1) + out, radiusAt(y0) + out, y1 - y0, 48, 1, true,
            from || 0, span || Math.PI * 2), mat);
        m.position.y = (y0 + y1) / 2;
        return m;
    }

    function piping(y, mat) {
        var m = new THREE.Mesh(new THREE.TorusGeometry(radiusAt(y) + 0.002, 0.0042, 6, 48), mat);
        m.rotation.x = Math.PI / 2;
        m.position.y = y;
        return m;
    }

    /* A padded pocket: flat across the middle, rolling down into the body at
       every edge. The boxes it replaces stood off the curve on their corners —
       a flat slab touching a round bag along one line — which is a crate
       strapped to a bin. Built on `radiusAt`, so it sits on the taper. */
    function puffAt(y, a, y0, y1, mid, span, depth) {
        var s = (a - mid) / span + 0.5, t = (y - y0) / (y1 - y0);
        var k = (1 - Math.pow(Math.abs(2 * s - 1), 3)) * (1 - Math.pow(Math.abs(2 * t - 1), 3));
        var r = radiusAt(y) + 0.001 + depth * Math.max(0, k);
        return v3(r * Math.sin(a), y, r * Math.cos(a));
    }
    function puff(y0, y1, mid, span, depth, mat) {
        var NU = 28, NV = 18, pos = [], idx = [];
        for (var v = 0; v <= NV; v++) {
            for (var u = 0; u <= NU; u++) {
                var p = puffAt(y0 + (y1 - y0) * v / NV, mid + (u / NU - 0.5) * span, y0, y1, mid, span, depth);
                pos.push(p.x, p.y, p.z);
            }
        }
        for (v = 0; v < NV; v++) {
            for (u = 0; u < NU; u++) {
                var a = v * (NU + 1) + u, b = a + 1, c = a + NU + 1, d = c + 1;
                idx.push(a, b, c, b, d, c);
            }
        }
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setIndex(idx);
        geo.computeVertexNormals();
        return new THREE.Mesh(geo, mat);
    }
    // A zip run across a pocket at height `y`, following the pad's own curve.
    function zip(y, y0, y1, mid, span, depth, mat) {
        var pts = [];
        for (var i = 0; i <= 12; i++) {
            var a = mid + (i / 12 - 0.5) * span * 0.84;
            var p = puffAt(y, a, y0, y1, mid, span, depth);
            pts.push(p.multiplyScalar(1 + 0.0025 / Math.hypot(p.x, p.z)));
        }
        return new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.0032, 5), mat);
    }

    /* The name on the side, printed on the band rather than stuck on as a
       patch. A bag with nothing on it is a container; a bag with a maker on
       it is somebody's. The canvas is transparent round the letters, so the
       band shows through and the name reads as ink, not as a label. */
    var _monos = {};
    function monogramTexture(inkHex, accentHex) {
        var main = inkHex || BAG_INK.navy, acc = accentHex || BAG_INK.accent, key = main + acc;
        if (_monos[key]) return _monos[key];
        var cv = document.createElement('canvas');
        cv.width = 512; cv.height = 320;
        var g = G3.paper(cv);
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        // Big enough to survive being a centimetre of curved canvas on a
        // laptop: a maker's mark nobody can read is a smudge.
        g.fillStyle = main;
        g.font = '800 178px ' + FACE;
        g.fillText('RIFT', 256, 108);
        g.fillStyle = acc;
        g.fillRect(96, 200, 320, 12);
        g.fillStyle = main;
        g.font = '700 84px ' + FACE;
        if ('letterSpacing' in g) g.letterSpacing = '18px';
        g.fillText('GOLF', 265, 266);
        _monos[key] = srgbCanvas(cv);
        return _monos[key];
    }

    /* The bag's own palette, which is a tour bag's: a deep navy body, a white
       band under the cuff to carry the name, the page's own sky-blue accent
       for the piping, and near-black for everything that takes wear — the
       moulded top, the foot, the strap.

       The grey it replaces was chosen to be calm, and it was calm the way a
       bin is: every part a slightly different mid grey, so nothing separated
       from anything and the bag read as one lump. Two tones and an accent is
       the least it takes for the cuff, the band and the body to read as
       three parts of one made thing. */
    var BAG_INK = { navy: '#1b2b4b', white: '#eef2f7', accent: '#38bdf8', black: '#191e26' };

    /* Woven nylon, lit by the same studio room the clubs reflect. Lambert lit
       the bag from the course's own lamps alone, so it was a different bag on
       every hole and a black one at night; the room is the same fair weather
       everywhere, and it is what puts the soft highlight down the curve that
       makes a cylinder read as round. Never metal: a sheen, not a mirror. */
    function nylon(hex, rough, env) {
        return new THREE.MeshStandardMaterial({
            color: ink(hex), metalness: 0, roughness: rough,
            envMap: studioRadiance(), envMapIntensity: env
        });
    }

    /* ── the bag's skins (the Pro Shop's Bags shelf, balls.js → BAG_SKINS) ──

       A skin is a repaint of the six materials the body is made of plus a
       print on the body's cloth, and never a rebuild: every one of the six
       carries a `map` from the start (a white texel when the skin is plain),
       so changing skins swaps a texture and a few numbers and compiles
       nothing (CLAUDE.md, "Nothing is compiled while a hole is played").

       The prints are drawn once each, tileable, and laid round the body by
       cylindrical UVs (`wrapUV`): four repeats round, about four and a half
       up, so a leopard's rosettes are the size of a hand on a real bag. */
    var BAG_REPEAT = [4, 4.4];
    var _white1 = null;
    function whiteTexel() {
        if (_white1) return _white1;
        var cv = document.createElement('canvas');
        cv.width = cv.height = 2;
        var g = G3.paper(cv);
        g.fillStyle = '#fff';
        g.fillRect(0, 0, 2, 2);
        _white1 = srgbCanvas(cv);
        return _white1;
    }

    function seededRnd(seed) {
        var s = seed >>> 0 || 1;
        return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    }

    /* Draw `fn(g, ox, oy)` nine times, offset a tile each way, so whatever
       crosses an edge comes back in on the far one and the print tiles. */
    function tiled(g, N, fn) {
        for (var oy = -N; oy <= N; oy += N) for (var ox = -N; ox <= N; ox += N) fn(ox, oy);
    }

    function blob(g, x, y, r, n, rnd, wob) {
        g.beginPath();
        var pts = [];
        for (var i = 0; i < n; i++) {
            var a = i / n * Math.PI * 2, rr = r * (1 - wob / 2 + rnd() * wob);
            pts.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr]);
        }
        for (i = 0; i <= n; i++) {
            var p = pts[i % n], q = pts[(i + 1) % n];
            var mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2;
            if (i === 0) g.moveTo(mx, my); else g.quadraticCurveTo(p[0], p[1], mx, my);
        }
        g.closePath();
    }

    var PRINTS = {
        /* Leopard: a warm tan hide, each rosette a broken ring of near-black
           spots round a centre a shade deeper than the ground, and a scatter
           of small solid spots between. */
        leopard: function (g, N) {
            var rnd = seededRnd(11), i;
            var base = g.createLinearGradient(0, 0, N, N);
            base.addColorStop(0, '#d7a15a'); base.addColorStop(0.5, '#e2b06a'); base.addColorStop(1, '#cf9650');
            g.fillStyle = base; g.fillRect(0, 0, N, N);
            for (i = 0; i < 900; i++) {
                g.fillStyle = rnd() < 0.5 ? 'rgba(255,236,190,0.10)' : 'rgba(120,70,20,0.10)';
                g.fillRect(rnd() * N, rnd() * N, 2 + rnd() * 5, 1 + rnd() * 2);
            }
            var ros = [];
            // Jittered grid, so rosettes never pile up or leave a bald patch.
            var cells = 5;
            for (var cy = 0; cy < cells; cy++) for (var cx = 0; cx < cells; cx++) {
                ros.push([(cx + 0.2 + rnd() * 0.6 + (cy % 2) * 0.5) * N / cells, (cy + 0.2 + rnd() * 0.6) * N / cells, N / cells * (0.26 + rnd() * 0.1)]);
            }
            ros.forEach(function (r) {
                var seg = 4 + Math.floor(rnd() * 3), rot = rnd() * 6.28, sh = [];
                for (var k = 0; k < seg; k++) sh.push([rot + k / seg * 6.28 + (rnd() - 0.5) * 0.4, 0.55 + rnd() * 0.3]);
                var spin = rnd() * 6.28, sq = 0.75 + rnd() * 0.25;
                tiled(g, N, function (ox, oy) {
                    g.save();
                    g.translate(r[0] + ox, r[1] + oy);
                    g.rotate(spin);
                    g.scale(1, sq);
                    g.fillStyle = '#b8742e';
                    blob(g, 0, 0, r[2] * 0.85, 9, seededRnd(r[0] * 7 | 0), 0.35); g.fill();
                    g.fillStyle = '#20150c';
                    sh.forEach(function (q) {
                        g.save();
                        g.rotate(q[0]);
                        g.beginPath();
                        g.ellipse(r[2], 0, r[2] * 0.26, r[2] * q[1] * 0.9, 0, 0, Math.PI * 2);
                        g.fill();
                        g.restore();
                    });
                    g.restore();
                });
            });
            for (i = 0; i < 46; i++) {
                var x = rnd() * N, y = rnd() * N, rr = 3 + rnd() * 6;
                tiled(g, N, function (ox, oy) {
                    g.fillStyle = '#24170d';
                    blob(g, x + ox, y + oy, rr, 6, seededRnd(i + 3), 0.5); g.fill();
                });
            }
        },
        /* Zebra: bold black stripes that wander and fork across a cream hide. */
        zebra: function (g, N) {
            var rnd = seededRnd(5), i;
            g.fillStyle = '#efe8da'; g.fillRect(0, 0, N, N);
            g.fillStyle = '#16161a';
            for (i = 0; i < 9; i++) {
                var y0 = (i + rnd() * 0.3) * N / 9, a1 = rnd() * 6.28, a2 = rnd() * 6.28, w = N / 9 * (0.32 + rnd() * 0.18);
                tiled(g, N, function (ox, oy) {
                    g.beginPath();
                    for (var x = 0; x <= N; x += 8) {
                        var y = y0 + Math.sin(x / N * 6.28 + a1) * N * 0.035 + Math.sin(x / N * 12.57 + a2) * N * 0.018;
                        var ww = w * (0.6 + 0.4 * Math.sin(x / N * 6.28 * 2 + a2));
                        if (x === 0) g.moveTo(x + ox, y - ww / 2 + oy); else g.lineTo(x + ox, y - ww / 2 + oy);
                    }
                    for (x = N; x >= 0; x -= 8) {
                        var y2 = y0 + Math.sin(x / N * 6.28 + a1) * N * 0.035 + Math.sin(x / N * 12.57 + a2) * N * 0.018;
                        var w2 = w * (0.6 + 0.4 * Math.sin(x / N * 6.28 * 2 + a2));
                        g.lineTo(x + ox, y2 + w2 / 2 + oy);
                    }
                    g.closePath();
                    g.fill();
                });
            }
        },
        /* The clubhouse tartan: a red ground, dark green and navy bands
           woven over it both ways, a thin yellow overcheck. */
        tartan: function (g, N) {
            g.fillStyle = '#9e1b22'; g.fillRect(0, 0, N, N);
            var bands = [[0.00, 0.18, 'rgba(18,52,32,0.72)'], [0.30, 0.10, 'rgba(14,24,52,0.70)'],
                [0.50, 0.18, 'rgba(18,52,32,0.72)'], [0.80, 0.10, 'rgba(14,24,52,0.70)'],
                [0.245, 0.012, 'rgba(240,200,70,0.85)'], [0.745, 0.012, 'rgba(240,240,230,0.7)']];
            bands.forEach(function (b) {
                g.fillStyle = b[2];
                g.fillRect(b[0] * N, 0, b[1] * N, N);
                g.fillRect(0, b[0] * N, N, b[1] * N);
            });
            // The twill: fine diagonals, so it reads as cloth and not as a grid.
            g.strokeStyle = 'rgba(0,0,0,0.12)';
            g.lineWidth = 1;
            for (var d = -N; d < N; d += 4) { g.beginPath(); g.moveTo(d, 0); g.lineTo(d + N, N); g.stroke(); }
        },
        /* Embossed crocodile: rows of rounded scales, each lighter in the
           middle and dark in the creases between. */
        croc: function (g, N) {
            var rnd = seededRnd(23);
            g.fillStyle = '#0d1f16'; g.fillRect(0, 0, N, N);
            var rows = 8, cols = 6;
            for (var r = 0; r < rows; r++) {
                for (var c = 0; c < cols; c++) {
                    var w = N / cols, h = N / rows, x = (c + (r % 2) * 0.5) * w, y = r * h;
                    var ww = w * (0.82 + rnd() * 0.1), hh = h * (0.78 + rnd() * 0.1);
                    tiled(g, N, function (ox, oy) {
                        var gr = g.createRadialGradient(x + ox + w / 2, y + oy + h / 2, 1, x + ox + w / 2, y + oy + h / 2, ww * 0.6);
                        gr.addColorStop(0, '#3f6e4c'); gr.addColorStop(0.7, '#21402c'); gr.addColorStop(1, '#13281b');
                        g.fillStyle = gr;
                        g.beginPath();
                        if (g.roundRect) g.roundRect(x + ox + (w - ww) / 2, y + oy + (h - hh) / 2, ww, hh, Math.min(ww, hh) * 0.35);
                        else g.rect(x + ox + (w - ww) / 2, y + oy + (h - hh) / 2, ww, hh);
                        g.fill();
                    });
                }
            }
        },
        /* Woodland camo in fairway greens. */
        camo: function (g, N) {
            var rnd = seededRnd(41);
            g.fillStyle = '#5b6b3a'; g.fillRect(0, 0, N, N);
            [['#3b4a26', 16], ['#8a8a55', 12], ['#24301a', 12]].forEach(function (layer) {
                for (var i = 0; i < layer[1]; i++) {
                    var x = rnd() * N, y = rnd() * N, r = N * (0.05 + rnd() * 0.07), sx = 1 + rnd() * 0.8;
                    var sd = (rnd() * 1e6) | 0;
                    tiled(g, N, function (ox, oy) {
                        g.save(); g.translate(x + ox, y + oy); g.scale(sx, 1);
                        g.fillStyle = layer[0];
                        blob(g, 0, 0, r, 9, seededRnd(sd), 0.7); g.fill();
                        g.restore();
                    });
                }
            });
        },
        /* Carbon fibre: a two-by-two twill of dark tows, each with a sheen
           across its weave. */
        carbon: function (g, N) {
            var n = 16, s = N / n;
            g.fillStyle = '#101216'; g.fillRect(0, 0, N, N);
            for (var y = 0; y < n; y++) {
                for (var x = 0; x < n; x++) {
                    var along = ((x + y) >> 1) % 2 === 0;
                    var gr = along ? g.createLinearGradient(x * s, 0, x * s + s, 0) : g.createLinearGradient(0, y * s, 0, y * s + s);
                    gr.addColorStop(0, '#15181d'); gr.addColorStop(0.5, '#3a4048'); gr.addColorStop(1, '#15181d');
                    g.fillStyle = gr;
                    g.fillRect(x * s + 0.5, y * s + 0.5, s - 1, s - 1);
                }
            }
        }
    };
    /* ── the tiers' new prints (v1.329.0) ── */
    /* Houndstooth is not drawn, it is woven: a 2/2 twill (a cell shows the
       warp where (x + y) mod 4 < 2, the weft elsewhere) with four dark
       threads and four light in both directions, which is all a houndstooth
       is. Eight-pixel threads, eight teeth to a tile. */
    PRINTS.houndstooth = function (g, N) {
        var c = 8, n = N / c, rnd = seededRnd(17), x, y;
        var dark = '#16161a', light = '#efe6d2';
        for (y = 0; y < n; y++) {
            for (x = 0; x < n; x++) {
                var warpUp = (x + y) % 4 < 2;
                var isDark = warpUp ? (x % 8) < 4 : (y % 8) < 4;
                g.fillStyle = isDark ? dark : light;
                g.fillRect(x * c, y * c, c, c);
            }
        }
        // Wool: a little fuzz of both colours over the weave.
        for (var i = 0; i < 2600; i++) {
            g.fillStyle = rnd() < 0.5 ? 'rgba(239,230,210,0.10)' : 'rgba(22,22,26,0.12)';
            g.fillRect(rnd() * N, rnd() * N, 1 + rnd() * 3, 1);
        }
    };
    /* Argyle: tall diamonds on a lattice (navy at the corners, burgundy and
       moss in turn between them), a cream overcheck stitched through their
       middles parallel to their sides. Four diamonds across a tile and two
       up, so the lattice and the overcheck both come back in at the edges. */
    PRINTS.argyle = function (g, N) {
        var W = N / 4, H = N / 2, i, j, rnd = seededRnd(29);
        g.fillStyle = '#1d2c52'; g.fillRect(0, 0, N, N);
        function diamond(cx, cy) {
            g.beginPath();
            g.moveTo(cx, cy - H / 2); g.lineTo(cx + W / 2, cy); g.lineTo(cx, cy + H / 2); g.lineTo(cx - W / 2, cy);
            g.closePath(); g.fill();
        }
        for (j = -1; j <= 2; j++) {
            for (i = -1; i <= 4; i++) {
                g.fillStyle = ((i % 2) + 2) % 2 === 0 ? '#7a1c2c' : '#4d6b3a';
                diamond(i * W + W / 2, j * H + H / 2);
            }
        }
        // The knit: fine vertical stitches all over.
        for (var k = 0; k < 3200; k++) {
            g.fillStyle = rnd() < 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.10)';
            g.fillRect(rnd() * N, rnd() * N, 1, 2 + rnd() * 3);
        }
        g.strokeStyle = 'rgba(238,227,200,0.85)';
        g.lineWidth = 2.2;
        if (g.setLineDash) g.setLineDash([7, 5]);
        var slope = H / W;
        for (var kk = -6; kk <= 6; kk++) {
            g.beginPath(); g.moveTo(-N, slope * -N + kk * H); g.lineTo(2 * N, slope * 2 * N + kk * H); g.stroke();
            g.beginPath(); g.moveTo(-N, -slope * -N + kk * H); g.lineTo(2 * N, -slope * 2 * N + kk * H); g.stroke();
        }
        if (g.setLineDash) g.setLineDash([]);
    };
    /* Aloha: palm fronds and hibiscus on deep teal, scattered on a jittered
       grid so nothing piles up, every one drawn nine times so the shirt
       tiles. Fronds first, flowers over them. */
    PRINTS.tropical = function (g, N) {
        var rnd = seededRnd(53), i;
        var base = g.createLinearGradient(0, 0, 0, N);
        base.addColorStop(0, '#0f5a5e'); base.addColorStop(1, '#0b4a50');
        g.fillStyle = base; g.fillRect(0, 0, N, N);
        function frond(x, y, len, ang, col) {
            g.save(); g.translate(x, y); g.rotate(ang);
            g.strokeStyle = col; g.fillStyle = col; g.lineWidth = len * 0.025;
            g.beginPath(); g.moveTo(0, 0); g.quadraticCurveTo(len * 0.5, -len * 0.12, len, 0); g.stroke();
            for (var k = 1; k < 14; k++) {
                var u = k / 14, px = len * u, py = -len * 0.12 * 4 * u * (1 - u) * 0.5;
                var leaf = len * 0.32 * Math.sin(Math.PI * Math.min(1, u * 1.15));
                [-1, 1].forEach(function (side) {
                    g.save(); g.translate(px, py); g.rotate(side * 0.95 + 0.25);
                    g.beginPath(); g.ellipse(leaf * 0.5, 0, leaf * 0.5, len * 0.022, 0, 0, Math.PI * 2); g.fill();
                    g.restore();
                });
            }
            g.restore();
        }
        function hibiscus(x, y, r, rot, petal, eye) {
            g.save(); g.translate(x, y); g.rotate(rot);
            for (var k = 0; k < 5; k++) {
                g.save(); g.rotate(k / 5 * Math.PI * 2);
                var gr = g.createRadialGradient(0, -r * 0.2, r * 0.05, 0, -r * 0.55, r * 0.6);
                gr.addColorStop(0, eye); gr.addColorStop(0.35, petal); gr.addColorStop(1, petal);
                g.fillStyle = gr;
                g.beginPath(); g.ellipse(0, -r * 0.55, r * 0.42, r * 0.55, 0, 0, Math.PI * 2); g.fill();
                g.restore();
            }
            g.strokeStyle = '#ffe9a8'; g.lineWidth = r * 0.06;
            g.beginPath(); g.moveTo(0, 0); g.lineTo(r * 0.55, -r * 0.35); g.stroke();
            g.fillStyle = '#ffd23f';
            for (k = 0; k < 5; k++) { g.beginPath(); g.arc(r * (0.45 + 0.03 * k), -r * (0.28 + 0.03 * k), r * 0.05, 0, Math.PI * 2); g.fill(); }
            g.restore();
        }
        var fronds = [], flowers = [], cells = 4, cx, cy;
        for (cy = 0; cy < cells; cy++) for (cx = 0; cx < cells; cx++) {
            fronds.push([(cx + rnd()) * N / cells, (cy + rnd()) * N / cells, N * (0.26 + rnd() * 0.1), rnd() * 6.28,
                rnd() < 0.5 ? '#1f7a4a' : '#2c9a5c']);
            if ((cx + cy) % 2 === 0) flowers.push([(cx + 0.2 + rnd() * 0.6) * N / cells, (cy + 0.2 + rnd() * 0.6) * N / cells,
                N * (0.06 + rnd() * 0.025), rnd() * 6.28, rnd() < 0.5 ? '#f06a4f' : '#ff8fb3']);
        }
        fronds.forEach(function (f) { tiled(g, N, function (ox, oy) { frond(f[0] + ox, f[1] + oy, f[2], f[3], f[4]); }); });
        for (i = 0; i < 18; i++) {
            var lx = rnd() * N, ly = rnd() * N, lr = N * 0.035, la = rnd() * 6.28;
            tiled(g, N, function (ox, oy) {
                g.save(); g.translate(lx + ox, ly + oy); g.rotate(la);
                g.fillStyle = 'rgba(240,250,245,0.75)';
                g.beginPath(); g.ellipse(0, 0, lr, lr * 0.35, 0, 0, Math.PI * 2); g.fill();
                g.restore();
            });
        }
        flowers.forEach(function (f) { tiled(g, N, function (ox, oy) { hibiscus(f[0] + ox, f[1] + oy, f[2], f[3], f[4], '#8a0f2a'); }); });
    };

    /* Dala: rows of horses on falu red, facing each way in turn, with the
       kurbits (a climbing flower of teardrop strokes) between them. */
    PRINTS.dala = function (g, N) {
        var rnd = seededRnd(31), i;
        g.fillStyle = '#b3261e'; g.fillRect(0, 0, N, N);
        for (i = 0; i < 700; i++) {
            g.fillStyle = rnd() < 0.5 ? 'rgba(255,170,120,0.05)' : 'rgba(60,0,0,0.07)';
            g.fillRect(rnd() * N, rnd() * N, 10 + rnd() * 26, 2);
        }
        function drop(x, y, len, w, ang, col) {
            g.save(); g.translate(x, y); g.rotate(ang); g.fillStyle = col;
            g.beginPath(); g.moveTo(0, 0);
            g.quadraticCurveTo(w, -len * 0.55, 0, -len); g.quadraticCurveTo(-w, -len * 0.55, 0, 0);
            g.fill(); g.restore();
        }
        function horse(x, y, s, face) {
            g.save(); g.translate(x, y); g.scale(s * face, s);
            g.fillStyle = '#f5efdf';
            g.beginPath();
            g.moveTo(-34, 40); g.lineTo(-34, -4);
            g.quadraticCurveTo(-32, -18, -16, -17); g.lineTo(6, -15);
            g.quadraticCurveTo(14, -22, 14, -44); g.lineTo(19, -52); g.lineTo(23, -44);
            g.lineTo(42, -32); g.lineTo(39, -21); g.lineTo(28, -21);
            g.quadraticCurveTo(34, -6, 33, 8); g.lineTo(33, 40); g.lineTo(18, 40); g.lineTo(16, 17);
            g.quadraticCurveTo(0, 11, -17, 17); g.lineTo(-19, 40);
            g.closePath(); g.fill();
            // Saddle, bridle, mane, eye.
            g.fillStyle = '#1d3a6b'; g.beginPath(); g.moveTo(-14, -17); g.lineTo(8, -15); g.quadraticCurveTo(8, 6, -3, 9); g.quadraticCurveTo(-14, 6, -14, -17); g.fill();
            g.strokeStyle = '#f0b429'; g.lineWidth = 3;
            g.beginPath(); g.moveTo(-14, -15); g.quadraticCurveTo(-13, 6, -3, 9); g.quadraticCurveTo(8, 6, 8, -13); g.stroke();
            g.beginPath(); g.moveTo(24, -43); g.lineTo(28, -22); g.stroke();
            for (var k = 0; k < 4; k++) drop(12 - k * 1.5, -12 - k * 8, 13, 4, -1.5, '#2f7a4d');
            for (k = 0; k < 5; k++) drop(-3, -4, 7, 2.6, k / 5 * 6.283, '#f0b429');
            g.fillStyle = '#16161a'; g.beginPath(); g.arc(25, -37, 2, 0, 6.3); g.fill();
            g.restore();
        }
        function kurbits(x, y, s) {
            g.save(); g.translate(x, y); g.scale(s, s);
            g.strokeStyle = '#2f7a4d'; g.lineWidth = 4;
            g.beginPath(); g.moveTo(0, 42); g.quadraticCurveTo(6, 16, 0, -6); g.stroke();
            [[-1, 30], [1, 24], [-1, 12], [1, 8]].forEach(function (l) { drop(0, l[1], 26, 9, l[0] * 1.15, l[1] > 20 ? '#2f7a4d' : '#f5efdf'); });
            for (var k = -3; k <= 3; k++) drop(0, -4, 34 - Math.abs(k) * 3, 8, k * 0.42, k % 2 ? '#f0b429' : '#f5efdf');
            for (k = -2; k <= 2; k++) drop(0, -4, 17, 5, k * 0.42, '#1d3a6b');
            g.fillStyle = '#f0b429'; g.beginPath(); g.arc(0, -4, 6, 0, 6.3); g.fill();
            g.restore();
        }
        for (var r = 0; r < 2; r++) for (var c = 0; c < 2; c++) {
            var cx = (c + 0.5) * N / 2, cy = (r + 0.5) * N / 2, horseCell = (r + c) % 2 === 0, fc = r % 2 ? -1 : 1;
            tiled(g, N, function (ox, oy) {
                if (horseCell) horse(cx + ox, cy + oy + 10, 2.4, fc); else kurbits(cx + ox, cy + oy - 10, 2.3);
            });
        }
    };
    /* Arcade: the bowling-alley carpet of 1993. Squiggles, comets, rings and
       triangles in four neons on near-black, on a jittered grid. */
    PRINTS.arcade = function (g, N) {
        var rnd = seededRnd(93), i, cells = 4, neon = ['#ff3fa4', '#22e6d8', '#ffe14a', '#8a5cff', '#ff7a2a'];
        g.fillStyle = '#14101f'; g.fillRect(0, 0, N, N);
        for (i = 0; i < 420; i++) {
            g.fillStyle = neon[Math.floor(rnd() * 5)];
            g.globalAlpha = 0.55;
            g.fillRect(rnd() * N, rnd() * N, 2, 2);
        }
        g.globalAlpha = 1;
        g.lineCap = g.lineJoin = 'round';
        for (var cy = 0; cy < cells; cy++) for (var cx = 0; cx < cells; cx++) {
            var x = (cx + 0.25 + rnd() * 0.5) * N / cells, y = (cy + 0.25 + rnd() * 0.5) * N / cells;
            var kind = (cx + cy * 2) % 5, a = rnd() * 6.28, s = N / cells * (0.36 + rnd() * 0.12);
            var c1 = neon[(cx * 2 + cy) % 5], c2 = neon[(cx * 2 + cy + 2) % 5];
            tiled(g, N, function (ox, oy) {
                g.save(); g.translate(x + ox, y + oy); g.rotate(a);
                g.strokeStyle = c1; g.fillStyle = c1; g.lineWidth = 11;
                var k;
                if (kind === 0) {
                    g.beginPath(); g.moveTo(-s, 0);
                    for (k = 0; k < 4; k++) g.quadraticCurveTo(-s + (k + 0.5) * s / 2, k % 2 ? s * 0.5 : -s * 0.5, -s + (k + 1) * s / 2, 0);
                    g.stroke();
                } else if (kind === 1) {
                    g.beginPath(); g.moveTo(0, -s * 0.7); g.lineTo(s * 0.65, s * 0.45); g.lineTo(-s * 0.65, s * 0.45); g.closePath(); g.stroke();
                    g.fillStyle = c2; g.beginPath(); g.arc(0, 0.06 * s, s * 0.16, 0, 6.3); g.fill();
                } else if (kind === 2) {
                    // A comet: a ball and three tails.
                    [[-0.3, 0.7, c2], [0, 1, c1], [0.3, 0.7, c2]].forEach(function (t) {
                        g.strokeStyle = t[2]; g.lineWidth = 9;
                        g.beginPath(); g.moveTo(-s * 0.4, t[0] * s * 0.7); g.lineTo(-s * 0.4 - s * 0.7 * t[1], t[0] * s * 0.7); g.stroke();
                    });
                    g.beginPath(); g.arc(0, 0, s * 0.34, 0, 6.3); g.fill();
                } else if (kind === 3) {
                    g.beginPath(); g.moveTo(-s, s * 0.3);
                    for (k = 1; k <= 5; k++) g.lineTo(-s + k * s * 0.4, k % 2 ? -s * 0.3 : s * 0.3);
                    g.stroke();
                } else {
                    g.beginPath(); g.arc(0, 0, s * 0.42, 0, 6.3); g.stroke();
                    g.strokeStyle = c2; g.lineWidth = 8;
                    g.beginPath(); g.ellipse(0, 0, s * 0.8, s * 0.22, 0, 0, 6.3); g.stroke();
                }
                g.restore();
            });
        }
    };

    var _prints = {};
    function printTexture(id) {
        if (!id || !PRINTS[id]) return whiteTexel();
        if (_prints[id]) return _prints[id];
        var cv = document.createElement('canvas');
        cv.width = cv.height = 512;
        PRINTS[id](G3.paper(cv), 512);
        var t = srgbCanvas(cv);
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.repeat.set(BAG_REPEAT[0], BAG_REPEAT[1]);
        _prints[id] = t;
        return t;
    }

    /* UVs for a print: once round the bag in u, metres up it in v (over the
       bag's height), whatever the geometry's own were. */
    function wrapUV(geo) {
        var p = geo.attributes.position, uv = new Float32Array(p.count * 2);
        var old = geo.attributes.uv;
        for (var i = 0; i < p.count; i++) {
            var x = p.getX(i), z = p.getZ(i), a = Math.atan2(x, z);
            if (a < 0) a += Math.PI * 2;
            // A lathe keeps its own u, which already runs 0 to 1 round with the seam split.
            uv[i * 2] = old && geo.type === 'LatheGeometry' ? old.getX(i) : a / (Math.PI * 2);
            uv[i * 2 + 1] = p.getY(i) / BAG_H;
        }
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        return geo;
    }

    var STOCK_SKIN = { body: 0x1b2b4b, band: 0xeef2f7, accent: 0x38bdf8, trim: 0x191e26, ink: 0x1b2b4b, inkAccent: 0x38bdf8 };
    function hexStr(n) { return '#' + ('000000' + (n >>> 0).toString(16)).slice(-6); }

    function bagMats() {
        function mk(rough, env) {
            return new THREE.MeshStandardMaterial({
                color: 0xffffff, map: whiteTexel(), metalness: 0, roughness: rough,
                envMap: studioRadiance(), envMapIntensity: env
            });
        }
        var BM = {
            body: mk(0.52, 1.0), white: mk(0.6, 0.75), accent: mk(0.5, 0.45),
            rubber: mk(0.7, 0.8), lid: mk(0.62, 0.8), pad: mk(0.95, 0.8),
            mono: new THREE.MeshStandardMaterial({
                map: monogramTexture(), transparent: true, metalness: 0, roughness: 0.6,
                envMap: studioRadiance(), envMapIntensity: 0.75,
                polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2
            })
        };
        BM.body.side = THREE.DoubleSide;
        return BM;
    }

    var _padLight = new THREE.Color(0xffffff);

    /* Put a skin on a set of bag materials. `skin` null is the stock bag. */
    function paintBag(BM, skin) {
        var k = skin || STOCK_SKIN;
        function v(name) { return k[name] != null ? k[name] : STOCK_SKIN[name]; }
        BM.body.map = printTexture(k.print);
        BM.body.color.copy(k.print ? new THREE.Color(0xffffff) : ink(v('body')));
        BM.body.roughness = k.rough != null ? k.rough : 0.52;
        BM.body.metalness = k.metal || 0;
        BM.white.map = k.bandPrint ? printTexture(k.bandPrint) : whiteTexel();
        BM.white.color.copy(k.bandPrint ? new THREE.Color(0xffffff) : ink(v('band')));
        BM.accent.color.copy(ink(v('accent')));
        BM.accent.metalness = k.accentMetal ? 0.85 : 0;
        BM.accent.roughness = k.accentMetal ? 0.28 : 0.5;
        BM.rubber.color.copy(ink(v('trim')));
        BM.lid.color.copy(ink(k.lid != null ? k.lid : v('trim')));
        BM.lid.metalness = k.lidMetal ? 0.85 : 0;
        BM.lid.roughness = k.lidMetal ? 0.25 : 0.62;
        // The padding round the mouth: the trim's own colour, as brushed cloth.
        BM.pad.color.copy(ink(v('trim'))).lerp(_padLight, 0.035);
        BM.mono.map = monogramTexture(hexStr(v('ink')), hexStr(v('inkAccent')));
    }

    /* ── the mouth ──

       A padded collar, and dividers the clubs go down between. It was a flat
       lid to look at (the owner, 2026-12-23: "can the top of the bag be
       improved"): the lining was one grey as far down as anyone could see, and
       the clubs came up through a cross that passed behind them.

       DIV is where the walls stand, in metres across the bag. They make
       nine holes, and SLOTS (by `closedSpot`) has the middle of each, where a
       shaft comes through. Move one and move the other.

       Two meshes for all of it: what is painted dark (the lining and the
       walls, wound inside out because the lining's material draws back faces)
       and what is padded and lit (the collar and the walls' tops). */
    var DIV = { x: [-0.047, 0.042], z: [-0.055, 0.045], half: 0.0042, deep: 0.20, top: 0.004, sag: 0.005 };

    // Quads between rows of points, `n` to a row, into one indexed geometry.
    function meshOf(parts) {
        var pos = [], uv = [], idx = [];
        parts.forEach(function (p) {
            var base = pos.length / 3, n = p.rows[0].length;
            p.rows.forEach(function (row) {
                row.forEach(function (q) {
                    pos.push(q[0], q[1], q[2]);
                    uv.push(0.5, 1 - (BAG_H - q[1]) / WELL);
                });
            });
            for (var r = 0; r + 1 < p.rows.length; r++) {
                for (var i = 0; i + 1 < n; i++) {
                    var a = base + r * n + i, b = a + 1, c = a + n, d = c + 1;
                    if (p.flip) idx.push(a, c, b, b, c, d);
                    else idx.push(a, b, c, b, d, c);
                }
            }
        });
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
        geo.setIndex(idx);
        geo.computeVertexNormals();
        return geo;
    }

    // A profile of [height, radius] turned round the bag's axis, as rows.
    function ringRows(line, seg) {
        return line.map(function (p) {
            var row = [];
            for (var i = 0; i <= seg; i++) {
                var a = i / seg * Math.PI * 2;
                row.push([p[1] * Math.sin(a), p[0], p[1] * Math.cos(a)]);
            }
            return row;
        });
    }

    function buildMouth() {
        var R = BAG_R, inner = R * 0.985, inside = [], padding = [], i;
        inside.push({ rows: ringRows([[BAG_H - WELL - 0.005, R * 0.84], [BAG_H - 0.006, inner]], 48) });

        // The collar: a roll as thick as a thumb, a little flat on top.
        var roll = [], c = R * 1.065, w = R * 0.085;
        for (i = 0; i <= 9; i++) {
            var t = -0.55 + (Math.PI + 1.1) * i / 9;
            roll.push([BAG_H - 0.002 + 0.0125 * Math.sin(t), c + w * Math.cos(t)]);
        }
        padding.push({ rows: ringRows(roll, 48) });

        [['x', DIV.x], ['z', DIV.z]].forEach(function (way) {
            way[1].forEach(function (at) {
                var alongX = way[0] === 'z', end = Math.sqrt(inner * inner - at * at), N = 8;
                // Along the wall, up, and across it, as a point of the bag.
                var P = function (s, y, o) { return alongX ? [s, y, at + o] : [at + o, y, s]; };
                var top = function (u) { return BAG_H - DIV.top - DIV.sag * (1 - u * u); };
                var cap = [], low = [[], []], high = [[], []], k, u;
                for (k = 0; k <= N; k++) {
                    u = k / N * 2 - 1;
                    var row = [];
                    for (i = 0; i <= 4; i++) {
                        var b = Math.PI * i / 4;
                        row.push(P(u * end, top(u) + 0.0052 * Math.sin(b), -DIV.half * 1.25 * Math.cos(b)));
                    }
                    cap.push(row);
                    [-1, 1].forEach(function (sd, j) {
                        high[j].push(P(u * end, top(u), sd * DIV.half));
                        low[j].push(P(u * end, BAG_H - DIV.deep, sd * DIV.half));
                    });
                }
                padding.push({ rows: cap, flip: !alongX });
                [0, 1].forEach(function (j) {
                    inside.push({ rows: [low[j], high[j]], flip: (j === 1) === alongX });
                });
            });
        });
        return { inside: meshOf(inside), padding: meshOf(padding) };
    }

    // The strap's path is half an ellipse over the collar at -x, leaning out.
    function liftHandle() {
        var rows = [], N = 16, S = 8, r = BAG_R * 1.075;
        for (var k = 0; k <= N; k++) {
            var a = Math.PI * k / N, ca = Math.cos(a), sa = Math.sin(a), row = [];
            var bow = 0.9 * ca * 0.36, up = 0.050 * sa;      // round the rim, and up off it
            var grip = 1 + 0.35 * Math.pow(sa, 6);
            for (var i = 0; i <= S; i++) {
                var b = i / S * Math.PI * 2;
                var wide = 0.0105 * grip * Math.cos(b), thick = 0.0050 * grip * Math.sin(b);
                var rad = r + 0.012 * sa + wide, th = -Math.PI / 2 + bow + thick * ca / r;
                row.push([rad * Math.sin(th), BAG_H - 0.006 + up + thick * sa, rad * Math.cos(th)]);
            }
            rows.push(row);
        }
        return meshOf([{ rows: rows }]);
    }

    function buildBody(M, BM) {
        var g = new THREE.Group();
        BM = BM || bagMats();
        var body = BM.body, white = BM.white, accent = BM.accent, rubber = BM.rubber, lid = BM.lid;
        var side = { side: THREE.DoubleSide };
        body.setValues(side);

        /* Open at the top, both here and at the cuff. A capped cylinder is a
           pair of solid discs lying across the mouth: the clubs came *through*
           the lid rather than standing in the bag, which is most of why the
           first pass read as a bin with sticks in it. The lining below is what
           the mouth shows now. */
        var cloth = lathe(BODY_LINE.map(function (p) { return [p[0], p[1]]; }), body);
        wrapUV(cloth.geometry);
        g.add(cloth);

        // The lining, the dividers and the floor of the well (`buildMouth`).
        var R = BAG_R, mouth = buildMouth();
        g.add(new THREE.Mesh(mouth.inside, M.liner));
        g.add(new THREE.Mesh(mouth.padding, BM.pad));
        var floor = new THREE.Mesh(new THREE.CircleGeometry(R * 0.84, 20), M.well);
        floor.rotation.x = -Math.PI / 2;
        floor.position.y = BAG_H - WELL;
        g.add(floor);

        /* The moulded cuff, flaring out to carry the padded collar. It is the
           part of the bag that shows on every screen, so it is the part given
           the most shape. */
        g.add(lathe([
            [BAG_H - 0.075, R * 0.99], [BAG_H - 0.074, R * 1.02], [BAG_H - 0.046, R * 1.035],
            [BAG_H - 0.026, R * 1.065], [BAG_H - 0.010, R * 1.11]
        ], lid));

        /* The band with the name on it, piped top and bottom. Below about
           y = 0.55 the bag is off the bottom of the screen on a phone, so this
           is the last thing down it that is guaranteed to show. */
        var b0 = 0.565, b1 = 0.785;
        g.add(wrap(b0, b1, 0.0012, white));
        g.add(piping(b0, accent));
        g.add(piping(b1, accent));
        // …and once more in the seam between the cuff and its collar.
        var seam = new THREE.Mesh(new THREE.TorusGeometry(R * 1.105, 0.0036, 6, 48), accent);
        seam.rotation.x = Math.PI / 2;
        seam.position.y = BAG_H - 0.013;
        g.add(seam);

        /* Centred on the face the camera is actually looking at, not on the
           bag's own front: the rig stands turned off-axis so it reads as an
           object with sides, and a mark centred on local +z spent half of
           itself round the side. FACING is that turn. */
        if (!_show) _monoMat = BM.mono;
        var mono = wrap(0.605, 0.745, 0.0022, BM.mono, FACING - 0.7, 1.4);
        g.add(mono);

        /* The lift handle: a flat strap standing on the collar at the back,
           clear of the mouth. It is the one part of a bag nobody mistakes
           for anything else. */
        var handle = new THREE.Mesh(liftHandle(), lid);
        g.add(handle);

        // The foot: a rubber base, rounded under, and proud of the body by a
        // lip so it reads as a separate, harder part.
        g.add(lathe([
            [0.0, 0], [0.0, R * 0.78], [0.006, R * 0.86], [0.02, R * 0.905],
            [0.07, R * 0.915], [0.078, R * 0.895], [0.082, R * 0.86]
        ], rubber));

        /* Pockets: a long apparel pocket down the side and a ball pocket on
           the front, each with its zip. Both are the body's own navy and are
           told apart from it by their shape alone: a white pocket was tried,
           and flat white on a curve reads as a sticker, not a pad. */
        var front = [0.16, 0.44, FACING + 0.08, 1.0, 0.034];
        g.add(wrapPuff(puff(front[0], front[1], front[2], front[3], front[4], body)));
        g.add(zip(0.40, front[0], front[1], front[2], front[3], front[4], rubber));
        g.add(piping(0.13, accent));
        var flank = [0.12, 0.54, FACING + 1.35, 0.85, 0.032];
        g.add(wrapPuff(puff(flank[0], flank[1], flank[2], flank[3], flank[4], body)));
        g.add(zip(0.5, flank[0], flank[1], flank[2], flank[3], flank[4], accent));

        /* The strap, slung off the far side: anchored under the band and above
           the foot, hanging clear of the body between, with a pad on it. */
        var sa = FACING - 1.55, sx = Math.sin(sa), sz = Math.cos(sa);
        var strapPts = [[0.70, 0], [0.62, 0.035], [0.48, 0.055], [0.34, 0.04], [0.22, 0]].map(function (p) {
            var r = radiusAt(p[0]) + 0.006 + p[1];
            return v3(r * sx, p[0], r * sz);
        });
        var strap = new THREE.CatmullRomCurve3(strapPts);
        g.add(new THREE.Mesh(new THREE.TubeGeometry(strap, 28, 0.0075, 6), rubber));
        var padPts = [];
        for (var i = 0; i <= 8; i++) padPts.push(strap.getPoint(0.28 + 0.36 * i / 8));
        var pad = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(padPts), 16, 0.016, 8), body);
        g.add(pad);

        var hit = new THREE.Mesh(
            new THREE.CylinderGeometry(0.2, 0.2, BAG_H, 12),
            unseen()
        );
        hit.position.y = BAG_H / 2;
        hit.userData.bag = true;
        g.add(hit);

        return { group: g, hit: hit, mono: mono, handle: handle };
    }
    function wrapPuff(mesh) { wrapUV(mesh.geometry); return mesh; }

    /* ── the googly eyes, and the mouth ──

       The bag is the one doing the talking in the tutorial and the swing tips
       (game.js `syncTutor`), so it has a face: two stick-on googly eyes on
       the cuff and a mouth on the band under them, the parts of the bag every
       screen shows. Like the real thing each eye is a white back with a loose
       black pupil inside, and the pupil is a weight on a spring: it sags to
       the bottom under gravity, rattles when the bag speaks (`talk`) or is
       opened, and drifts towards whatever the bag is looking at (`lookAt`,
       the speech bubble).

       It has to read at forty pixels across (the owner, 2026-12-21: "can this
       guy read a bit more clear?"). So the eyes sit on the dark cuff with a
       thin dark rim, not white on the white band, and have no clear dome: a
       see-through white shell turned the pupils grey. And no bolder than that:
       the first try, a fifth bigger with thick black rims and a mouth right
       across the band, was "a bit too much" (the owner, 2026-12-22). The
       mouth stands where the name is, and the name steps aside while the face is on rather than
       showing in pieces behind it.

       The face hangs in a group of its own, turned about the bag's axis every
       frame so that it faces the camera whichever corner the bag stands in;
       the rig's own twist would otherwise put it round the side. */
    var EYE = { y: 0.796, r: 0.044, rim: 0.0028, out: 0.012, gap: 0.80, travel: 0.40 };
    /* The mouth, in metres up the bag and radians round it: `lip` is how far
       the corners turn up, `shut` and `open` how tall it is closed (a smile
       drawn as one thick line) and wide open. */
    var MOUTH = { y: 0.703, half: 0.30, lip: 0.014, shut: 0.010, open: 0.034, n: 24 };
    function buildEyes() {
        var g = new THREE.Group();
        function flat(hex, more) {
            var m = new THREE.MeshBasicMaterial({ color: ink(hex), fog: false });
            if (more) m.setValues(more);
            return m;
        }
        var white = flat(0xffffff), black = flat(0x08080a), rim = flat(0x4b515b), red = flat(0xe0484f, { side: THREE.DoubleSide });
        var paper = flat(0xffffff, { side: THREE.DoubleSide }), dark = flat(0x1c0a10, { side: THREE.DoubleSide });
        var eyes = [];
        [-1, 1].forEach(function (s) {
            var a = s * EYE.gap / 2;
            var r = radiusAt(EYE.y) + EYE.out;
            var eye = new THREE.Group();
            eye.position.set(r * Math.sin(a), EYE.y, r * Math.cos(a));
            eye.rotation.y = a;
            eye.add(new THREE.Mesh(new THREE.CircleGeometry(EYE.r, 32), white));
            eye.add(new THREE.Mesh(new THREE.TorusGeometry(EYE.r, EYE.rim, 8, 32), rim));
            // The glint rides on the pupil, so it never washes over it.
            var pupil = new THREE.Group();
            pupil.add(new THREE.Mesh(new THREE.CircleGeometry(EYE.r * 0.54, 24), black));
            var glint = new THREE.Mesh(new THREE.CircleGeometry(EYE.r * 0.17, 14), white);
            glint.position.set(-EYE.r * 0.2, EYE.r * 0.22, 0.003);
            pupil.add(glint);
            pupil.position.z = 0.004;
            eye.add(pupil);
            g.add(eye);
            // Pupil offset in the eye's plane, in units of the room it has.
            eyes.push({ group: eye, pupil: pupil, x: 0, y: -1, vx: 0, vy: 0 });
        });
        /* A paper sticker behind, so the mouth shows on a black or a printed
           band too; the dark of it; and the tongue. */
        var mouth = [
            { mesh: lipMesh(paper), out: 0.0036, pad: 0.004 },
            { mesh: lipMesh(dark), out: 0.0052, pad: 0 },
            { mesh: lipMesh(red), out: 0.0068, pad: 0, tongue: true }
        ];
        mouth.forEach(function (m) { shapeLip(m, 1, 1); m.mesh.geometry.computeBoundingBox(); g.add(m.mesh); });
        B.eyes = { group: g, eyes: eyes, mouth: mouth, gape: 0, look: null, talk: 0, t: 0, show: 0, pop: 0 };
        g.visible = false;
        return g;
    }

    // A strip two points deep, bent round the bag by `shapeLip`.
    function lipMesh(mat) {
        var geo = new THREE.BufferGeometry(), idx = [], n = MOUTH.n;
        geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array((n + 1) * 6), 3));
        for (var i = 0; i < n; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
        geo.setIndex(idx);
        var m = new THREE.Mesh(geo, mat);
        m.frustumCulled = false;
        return m;
    }

    // One layer of the mouth, `gape` open (0 a smile, 1 wide), at `size`.
    function shapeLip(m, gape, size) {
        var pos = m.mesh.geometry.attributes.position, n = MOUTH.n;
        var tall = MOUTH.shut + (MOUTH.open - MOUTH.shut) * gape;
        // Open, it is a little narrower, as a mouth is.
        var half = MOUTH.half * (1 - 0.16 * gape), r0 = radiusAt(MOUTH.y);
        for (var i = 0; i <= n; i++) {
            // Bunched towards the corners, where the outline turns fastest.
            var u = -Math.cos(Math.PI * i / n), round = Math.sqrt(Math.max(0, 1 - u * u));
            var a = u * (half + m.pad / r0), lip = MOUTH.lip * (1 - 0.5 * gape) * u * u;
            var top = lip + (MOUTH.shut / 2 + tall * 0.12 * gape + m.pad) * round;
            var low = lip - (tall - MOUTH.shut / 2 + m.pad) * round;
            if (m.tongue) {
                a *= 0.62;
                low = MOUTH.lip * (1 - 0.5 * gape) * 0.38 * u * u - (tall - MOUTH.shut / 2 - 0.006) * (0.72 + 0.28 * round);
                top = low + tall * 0.42 * gape * round;
            }
            for (var k = 0; k < 2; k++) {
                var y = MOUTH.y + 0.012 + (k ? low : top) * size, r = radiusAt(y) + m.out;
                pos.setXYZ(i * 2 + k, r * Math.sin(a * size), y, r * Math.cos(a * size));
            }
        }
        pos.needsUpdate = true;
        if (m.tongue) m.mesh.visible = gape > 0.12;
    }

    function eyeTick(dt) {
        var E = B.eyes;
        if (!E) return;
        dt = Math.max(0, Math.min(0.25, dt || 0));
        E.t += dt;
        // Face the camera from either corner, tipped a little towards the middle.
        E.group.rotation.y = -TWIST * B.side - 0.18 * B.side;
        var talking = E.talk > 0;
        if (talking) E.talk = Math.max(0, E.talk - dt);
        /* Only while it is saying something (a tutorial step or a swing tip):
           the eyes pop on with a little overshoot, the bag rises out of the
           corner to say it (`bagSpot` reads B.lift) and bobs while it talks;
           when the bubble goes, the eyes come off and it sinks back. */
        var on = !!E.look || talking;
        E.show += ((on ? 1 : 0) - E.show) * (1 - Math.pow(on ? 0.0005 : 0.002, dt));
        E.pop += ((talking ? 1 : 0) - E.pop) * (1 - Math.pow(0.02, dt));
        var sc = E.show < 0.01 ? 0 : Math.min(1.12, E.show * 1.25) - Math.max(0, E.show - 0.9) * 1.2;
        E.group.visible = E.show > 0.01 && !B.expanded && B.open01 < 0.6;
        if (B.mono) B.mono.visible = !E.group.visible;
        B.lift = E.show;
        B.bob = E.pop * Math.sin(E.t * 13) + 0.35 * E.show * Math.sin(E.t * 2.1);
        if (!E.group.visible) return;
        /* The mouth flaps while the bag talks, two beats out of step so it
           is not a metronome, and rests as a smile while the bubble is up. */
        var gape = talking ? 0.10 + 0.80 * Math.abs(Math.sin(E.t * 10) * Math.cos(E.t * 3.7)) : 0;
        E.gape += (gape - E.gape) * (1 - Math.pow(1e-9, dt));
        if (E.gape < 0.002) E.gape = 0;
        var size = Math.max(0.001, sc);
        if (E.gape !== E.drawnGape || size !== E.drawnSize) {
            E.mouth.forEach(function (m) { shapeLip(m, E.gape, size); });
            E.eyes.forEach(function (e) { e.group.scale.setScalar(size); });
            E.drawnGape = E.gape; E.drawnSize = size;
        }
        var room = EYE.r * EYE.travel;
        // The spring in small steps, so a slow frame does not fling the pupils.
        var n = Math.ceil(dt / 0.02), full = dt;
        dt = full / Math.max(1, n);
        for (var step = 0; step < n; step++) E.eyes.forEach(spring);
        E.eyes.forEach(function (e) {
            e.pupil.position.x = e.x * room;
            e.pupil.position.y = e.y * room;
        });
        function spring(e) {
            // Where it hangs: the bottom, or the way it is looking.
            if (talking && Math.random() < dt * 9) {
                e.vx += (Math.random() - 0.5) * 14;
                e.vy += (Math.random() - 0.2) * 12;
            }
            loose(e, E.look ? E.look.x : 0, E.look ? E.look.y : -1, dt);
        }
    }
    /* One step of a loose pupil, { x, y, vx, vy } in units of the room it has,
       towards (tx, ty). The caddie companion's are the same (critter.js). */
    function loose(e, tx, ty, dt) {
        var k = 90, damp = 6;
        e.vx += ((tx - e.x) * k - e.vx * damp) * dt;
        e.vy += ((ty - e.y) * k - e.vy * damp) * dt;
        e.x += e.vx * dt;
        e.y += e.vy * dt;
        // The rim: a loose pupil bounces off it rather than leaving the eye.
        var d = Math.sqrt(e.x * e.x + e.y * e.y);
        if (d > 1) {
            var nx = e.x / d, ny = e.y / d, vn = e.vx * nx + e.vy * ny;
            e.x = nx; e.y = ny;
            if (vn > 0) { e.vx -= 1.6 * vn * nx; e.vy -= 1.6 * vn * ny; }
        }
    }

    // Rattle the eyes for `secs`: the bag is saying something.
    function talk(secs) {
        if (!B.eyes) return;
        B.eyes.talk = Math.max(B.eyes.talk, secs == null ? 0.9 : secs);
        B.eyes.eyes.forEach(function (e) { e.vy += 9; e.vx += (Math.random() - 0.5) * 10; });
    }

    // Look towards a point on the screen (0..1 from the top left), or null to
    // let the pupils fall.
    function lookAt(sx, sy) {
        if (!B.eyes) return;
        if (sx == null) { B.eyes.look = null; return; }
        var bx = B.side < 0 ? 0.1 : 0.9, by = 0.92;
        var dx = sx - bx, dy = by - sy;
        var d = Math.sqrt(dx * dx + dy * dy) || 1;
        B.eyes.look = { x: dx / d * 0.8, y: dy / d * 0.8 };
    }

    /* ── labels ────────────────────────────────────────────────────────── */

    /* One typeface (FACE and FIGS, at the top of this file), in two weights,
       for everything on a label.

       The first pass gave each club a *font* of its own — the driver in a
       heavy sans, the wedge in an italic serif, the chipper in a monospace —
       on the theory that four different faces would read as four different
       personalities. Four faces on four cards standing side by side read as
       four different games. A club is told apart by its colour and by the
       shape of the head above the card; the type's whole job is to be read
       at a glance from across a phone, and the face that does that best is
       the one the rest of the page is already set in.

       Labels are drawn on a canvas, and a canvas draws with whatever font the
       browser has *at the moment fillText runs*. The web font arrives a
       heartbeat later than the first frame does, so every label was being
       baked in the fallback face and kept it for the rest of the round —
       which is a good half of why the type never looked like the page's.
       Redrawing once the font is in costs four canvases, once. */
    var _labelled = [];
    var _monoMat = null;
    // The driver's lettered artwork, laid again in the face that has arrived
    // (or not at all) or for the other hand, and the pixels kept for it let go.
    function reletterArt(draw) {
        Object.keys(_drvArtKept).forEach(function (k) {
            var t = _drvArtKept[k];
            if (!t.reletter) return;
            if (draw) t.reletter();
            t.letGo();
        });
    }

    function watchFonts() {
        if (!document.fonts || !document.fonts.ready) { reletterArt(false); return; }
        document.fonts.ready.then(function () {
            reletterArt(true);
            redrawCards();
            // The name on the bag, inked again in the face that has arrived.
            Object.keys(_monos).forEach(function (k) { _monos[k].dispose(); });
            _monos = {};
            if (B.bagMats) paintBag(B.bagMats, _skin);
        })['catch'](function () { /* no fonts API, no redraw, no harm */ });
    }

    /* ── one label ─────────────────────────────────────────────────────── */

    /* What a label has to answer is "what does this club do", and the two
       numbers that answer it are the loft and the ceiling on power. They used
       to be a line of shorthand — `pwr 14 · loft 22°` — which is the data and
       none of the meaning: 14 is in units nobody outside physics.js has ever
       seen, and a number of degrees is only a picture if you already have the
       picture.

       So both are drawn as well as written. The loft is the face itself, at
       the angle it is really set to, with the launch line off it: a wedge's
       card shows a face lying right back and a line going up, a putter's
       shows a face standing straight and a line along the ground. The power
       is a bar filled against the biggest club in the bag, so "the driver is
       the reach club" is a length rather than a claim. The figures stay
       underneath for anyone who wants them. */

    /* The card, and the band across the top of it. The band is new and it is
       carrying two facts that were only ever in the DOM panel above the row:
       which number key takes this club, and whether it is the one in hand.
       The first is the reason the band exists on every card rather than only
       on one — a picker that has to be clicked is a picker that is slower
       than the keyboard it is hiding, and "KEY 3" on the card is where
       somebody looking at the clubs will actually see it. */
    /* A card comes in two shapes, and which one is drawn is the layout's
       business rather than the club's.

       One shape could not do both jobs. Side by side in a row there is width
       going spare and height there is not, so the loft and the power stand in
       two columns; wrapped into a grid on a phone it is the other way round —
       two columns on a card a third of a screen wide is two columns of
       nothing, and the figures were coming out nine pixels tall. Stacked, the
       same card spends its width on the figures instead, and they land at
       twice the size on the screen that could least afford the small ones.

       Both are drawn at a size the canvas can be read at and then scaled to
       the frustum (`fitOpen`), so these are proportions rather than pixels. */
    var CARDS = {
        row:  { w: 400, h: 190, band: 28, world: 0.30 },
        grid: { w: 328, h: 252, band: 28, world: 0.285 }
    };
    var CARD = CARDS.row;

    function maxPower() {
        var m = 0;
        C.CLUBS.forEach(function (c) { m = Math.max(m, c.power); });
        return m || 1;
    }

    function roundRect(g, x, y, w, h, r) {
        if (g.roundRect) { g.beginPath(); g.roundRect(x, y, w, h, r); return; }
        g.beginPath();
        g.moveTo(x + r, y);
        g.arcTo(x + w, y, x + w, y + h, r);
        g.arcTo(x + w, y + h, x, y + h, r);
        g.arcTo(x, y + h, x, y, r);
        g.arcTo(x, y, x + w, y, r);
        g.closePath();
    }

    /* The loft, drawn: a ball on the ground, the face set at the club's own
       angle behind it, and the line the ball leaves on. Four degrees is a
       number; this is what four degrees does, and what forty-two does instead.

       The club stands behind the ball, where it stands at address — drawn
       over the ball it read as a club buried in it, and the launch line
       started from thin air instead of from the ball it is launching. */
    function drawLoft(g, cx, cy, deg, tint) {
        var rad = deg * Math.PI / 180;
        var R = 34;
        var bx = cx + 9, by = cy - 5;   // the ball, sitting on the ground

        // The ground, running under both.
        g.strokeStyle = 'rgba(148, 176, 199, 0.45)';
        g.lineWidth = 2;
        g.beginPath(); g.moveTo(cx - 26, cy); g.lineTo(bx + R, cy); g.stroke();

        /* The face, leaned back by the loft: the top tips away from the ball,
           which is what opening a face looks like from the side. Drawn first,
           so the ball sits in front of it rather than behind. */
        g.save();
        g.translate(cx, cy);
        g.rotate(-rad);
        g.fillStyle = tint;
        g.fillRect(-5, -26, 5, 26);
        g.fillStyle = 'rgba(255, 255, 255, 0.32)';
        g.fillRect(-5, -26, 5, 5);
        g.restore();

        // The line off the face, from the ball rather than from the club.
        var grad = g.createLinearGradient(bx, by, bx + R * Math.cos(rad), by - R * Math.sin(rad));
        grad.addColorStop(0, tint);
        grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        g.strokeStyle = grad;
        g.lineWidth = 4;
        g.beginPath();
        g.moveTo(bx, by);
        g.lineTo(bx + R * Math.cos(rad), by - R * Math.sin(rad));
        g.stroke();

        g.fillStyle = 'rgba(233, 244, 255, 0.92)';
        g.beginPath(); g.arc(bx, by, 5, 0, Math.PI * 2); g.fill();
    }

    // The ceiling on power, against the biggest club in the bag.
    function drawPower(g, x, y, w, h, frac, tint) {
        roundRect(g, x, y, w, h, h / 2);
        g.fillStyle = 'rgba(148, 176, 199, 0.20)';
        g.fill();
        roundRect(g, x, y, Math.max(h, w * frac), h, h / 2);
        g.fillStyle = tint;
        g.fill();
    }

    /* Two of these per club: the ordinary card, and the one the club in hand
       wears. A picker whose only answer to "which one am I holding" is a
       slightly brighter lump of chrome is a picker that has to be counted
       rather than read, and the club in hand is the one fact the row exists
       to change. So the card says it: the border and the name's underline
       take the club's own colour, and a chip along the bottom spells it out
       in words. Two canvases a club, drawn once at load and swapped by
       pointer — cheaper than tinting a sprite and legible in a way a tint
       is not. */
    function labelTexture(club, held) {
        var W = CARD.w, H = CARD.h, BAND_H = CARD.band;
        var cv = document.createElement('canvas');
        cv.width = W; cv.height = H;
        var g = G3.paper(cv);
        var tint = look(club.id);
        g.clearRect(0, 0, W, H);

        /* The card. Darker and more opaque than it was: it is read against
           bright grass and brighter water, and a card you have to squint
           through is a card nobody reads. */
        roundRect(g, 4, 4, W - 8, H - 8, 24);
        /* All but opaque. The card stands in front of its own shaft and in
           front of whatever the course is doing behind it, and at 0.94 a
           chrome shaft came through the middle of every name as a pale
           stripe. */
        g.fillStyle = held ? 'rgba(7, 22, 34, 0.985)' : 'rgba(5, 16, 26, 0.975)';
        g.fill();
        g.strokeStyle = held ? tint.name : 'rgba(125, 211, 252, 0.32)';
        g.lineWidth = held ? 5 : 3;
        g.stroke();

        /* The band. Painted inside the card's own rounded outline — a
           rectangle across the top of a rounded card puts two square corners
           back on it — and in the club's colour only when the club is in
           hand, which is the difference between a strip of information and a
           badge. */
        g.save();
        roundRect(g, 4, 4, W - 8, H - 8, 24);
        g.clip();
        g.globalAlpha = held ? 0.22 : 0.10;
        g.fillStyle = held ? tint.name : '#9fb6c9';
        g.fillRect(4, 4, W - 8, BAND_H);
        g.restore();

        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.font = '800 16px ' + FACE;
        g.fillStyle = held ? tint.name : 'rgba(167, 160, 136, 0.82)';
        var bandText = (held ? 'IN HAND' : 'KEY ' + club.key) +
            ' \u00b7 LOFT ' + Math.round(club.loft * 180 / Math.PI) + '\u00b0';
        if (club.bite) bandText += ' \u00b7 BITE ' + Math.round(club.bite * 100) + '%';
        if (LIE && LIE[club.id] && LIE[club.id].lie) bandText += ' \u00b7 ' + LIE[club.id].lie.toUpperCase();
        g.fillText(bandText, W / 2, 4 + BAND_H / 2);

        /* The name, in the page's own face, in one flat colour: a gradient
           across four letters is a smear at the size this is read from. */
        g.fillStyle = tint.name;
        g.font = '800 46px ' + FACE;
        g.fillText(club.name, W / 2, BAND_H + 42);

        var rule = BAND_H + 74;
        g.strokeStyle = 'rgba(148, 176, 199, 0.20)';
        g.lineWidth = 2;
        g.beginPath(); g.moveTo(40, rule); g.lineTo(W - 40, rule); g.stroke();

        g.textAlign = 'left';
        var deg = Math.round(club.loft * 180 / Math.PI);
        var frac = figures(club).power / maxPower();

        if (CARD === CARDS.grid) stackedFigures(g, W, H, rule, deg, club, frac, tint);
        else sideBySideFigures(g, W, H, rule, deg, club, frac, tint);

        return srgbCanvas(cv);
    }

    /* The card's two distances, in the hole's own metres (G3.distance) —
       the same scale, rounding and band the picker's "reach" line and the
       meter use, so the card and the line above the row never disagree.
       They used to be in the long game's metres on every hole: a mini
       lane's mallet read 70–100 on its card and 20–20 m over it. Carry and
       total are measured on a fairway; rough on purpose, like the meter. */
    var SCALE = C.LONG_M;
    function setScale(s) {
        s = s || 1;
        if (s === SCALE) return;
        SCALE = s;
        redrawCards();
    }
    function cardCarry(club) {
        var f = figures(club);
        if (!f.carry) return '\u2014';
        var m = f.carry * SCALE, n = G3.distance.near(null, SCALE);
        // One figure, rounded the way the bands are.
        return m < n ? '<' + n : String(G3.distance.round(m));
    }
    function cardTotal(club) {
        var f = figures(club);
        if (!f.total) return String(f.power);
        var b = G3.distance.band(f.total, null, SCALE);
        return b ? b[0] + '\u2013' + b[1] : '<' + G3.distance.near(null, SCALE);
    }

    /* A figure with its unit after it, smaller, on the same baseline — a
       bare "40–50" read as a score as easily as a distance. */
    function figure(g, text, x, y, size) {
        g.fillStyle = '#ebe4cf';
        g.font = '700 ' + size + 'px ' + FIGS;
        g.fillText(text, x, y);
        if (text === '\u2014') return;
        var w = g.measureText(text).width;
        g.fillStyle = 'rgba(235, 228, 207, 0.6)';
        g.font = '700 ' + Math.round(size * 0.5) + 'px ' + FACE;
        g.fillText(' m', x + w, y + size * 0.12);
    }

    /* The club's power against the strongest in the bag, as a strip along
       the card's foot. It sat beside the total and the total ran into it
       once it was a band ("190–260"). */
    function powerStrip(g, W, H, frac, tint) {
        drawPower(g, 26, H - 22, W - 52, 8, frac, tint);
    }

    /* Side by side, for a card standing in a row: carry on the left, total
       on the right, the loft drawn between them. */
    function sideBySideFigures(g, W, H, rule, deg, club, frac, tint) {
        var top = rule + 22;
        var x2 = Math.round(W * 0.50);

        g.fillStyle = 'rgba(167, 160, 136, 0.9)';
        g.font = '700 15px ' + FACE;
        g.fillText('CARRY', 28, top);
        g.fillText('TOTAL \u00b7 FULL SWING', x2, top);

        figure(g, cardCarry(club), 28, top + 34, 34);
        figure(g, cardTotal(club), x2, top + 34, 34);

        drawLoft(g, 140, top + 40, deg, tint.name);
        powerStrip(g, W, H, frac, tint.name);
    }

    /* Stacked, for a card in a grid: carry on line one with the loft beside
       it, total on line two, the power strip at the foot. */
    function stackedFigures(g, W, H, rule, deg, club, frac, tint) {
        var mid = rule + 54;                 // the carry line
        var low = H - 40;                    // …and the total line

        g.fillStyle = 'rgba(167, 160, 136, 0.9)';
        g.font = '700 16px ' + FACE;
        g.fillText('CARRY', 26, mid - 32);
        g.fillText('TOTAL \u00b7 FULL SWING', 26, low - 32);

        figure(g, cardCarry(club), 26, mid, 40);
        figure(g, cardTotal(club), 26, low, 40);

        drawLoft(g, W - 108, mid + 6, deg, tint.name);
        powerStrip(g, W, H, frac, tint.name);

        g.strokeStyle = 'rgba(148, 176, 199, 0.14)';
        g.lineWidth = 2;
        g.beginPath();
        g.moveTo(26, (mid + low) / 2 - 20); g.lineTo(W - 26, (mid + low) / 2 - 20);
        g.stroke();
    }

    /* The halo behind the club in hand: white in the middle and gone by the
       rim, so the sprite's own `color` is what tints it. Drawn once and
       shared by every club, since the tint is the material's and not the
       texture's. */
    var _halo = null;
    function haloTexture() {
        if (_halo) return _halo;
        var cv = document.createElement('canvas');
        cv.width = cv.height = 128;
        var g = G3.paper(cv);
        var grd = g.createRadialGradient(64, 64, 2, 64, 64, 62);
        grd.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
        grd.addColorStop(0.42, 'rgba(255, 255, 255, 0.34)');
        grd.addColorStop(1, 'rgba(255, 255, 255, 0)');
        g.fillStyle = grd;
        g.fillRect(0, 0, 128, 128);
        _halo = srgbCanvas(cv);
        return _halo;
    }

    function hazeTexture() {
        var cv = document.createElement('canvas');
        cv.width = cv.height = 128;
        var g = G3.paper(cv);
        var grd = g.createRadialGradient(64, 64, 4, 64, 64, 64);
        grd.addColorStop(0, 'rgba(4, 14, 24, 0.85)');
        grd.addColorStop(0.55, 'rgba(4, 14, 24, 0.42)');
        grd.addColorStop(1, 'rgba(4, 14, 24, 0)');
        g.fillStyle = grd;
        g.fillRect(0, 0, 128, 128);
        return srgbCanvas(cv);
    }

    function buildLabel(club) {
        var idle = labelTexture(club, false);
        var sprite = new THREE.Sprite(new THREE.SpriteMaterial({
            map: idle, transparent: true, opacity: 0, depthTest: false
        }));
        sprite.userData.idle = idle;
        sprite.userData.held = labelTexture(club, true);
        sizeLabel(sprite);
        sprite.renderOrder = 20;
        return sprite;
    }

    function sizeLabel(sprite) {
        sprite.scale.set(CARD.world, CARD.world * CARD.h / CARD.w, 1);
    }

    /* Swap every card to the other shape and redraw it: two canvases a club,
       and only when the arrangement actually changes shape — a window resized,
       a phone turned over, or a hole handing out a bag of a different size.
       Redrawing rather than scaling one texture is the whole point: a stacked
       card is not a squashed row card, it is a different arrangement of the
       same four readings. */
    function setCardShape(want) {
        if (CARD === want) return;
        CARD = want;
        redrawCards();
    }

    /* Both faces of every card, drawn again from whatever is true now — the
       shape the layout has asked for, or the typeface that has just arrived.
       Which face is showing survives the swap; the card under it does not
       otherwise change. */
    /* What the lie leaves a club, when it is not the club's own card: out of
       a bunker an iron reaches only its sand ceiling (physics.fromLie), and a
       card promising its fairway distance there would be the one figure on
       screen that is wrong. `LIE` is club id → { power, carry, total }, from
       game.js syncLie, measured the way the club's own card is; a club not in
       it — every club off the sand, and the wedges and putter in it — reads
       its own. Redrawn only when it changes, which is once a lie. */
    var LIE = null;
    function figures(club) { return (LIE && LIE[club.id]) || club; }
    function setLie(map) {
        var key = map ? JSON.stringify(map) : '';
        if (key === (LIE ? JSON.stringify(LIE) : '')) return;
        LIE = map || null;
        redrawCards();
    }

    function redrawCards() {
        _labelled.forEach(function (c) {
            var held = c.label.material.map === c.label.userData.held;
            c.label.userData.idle = labelTexture(c.club, false);
            c.label.userData.held = labelTexture(c.club, true);
            c.label.material.map = held ? c.label.userData.held : c.label.userData.idle;
            c.label.material.needsUpdate = true;
            sizeLabel(c.label);
        });
    }

    // Which of a card's two faces is showing, swapped rather than redrawn.
    function faceLabel(label, held) {
        var want = held ? label.userData.held : label.userData.idle;
        if (label.material.map === want) return;
        label.material.map = want;
        label.material.needsUpdate = true;
    }

    /* ── layout ────────────────────────────────────────────────────────── */

    /* The open row, in numbers.

       The gaps first: clubs in a single row stand closer together than a label
       is wide and the labels are staggered to two heights to survive it, which
       is a trick that only works once — a wrapped grid has to hold its labels
       a full label apart instead. Then what a row costs in height: from the
       top of a head down to the bottom of the label hanging under it, which is
       further in a staggered row than a level one.

       Everything the fit below does is arithmetic on these six numbers and the
       frustum, so a new club, a new label size or a phone nobody has held yet
       all come out right without a new constant. */
    /* How far round each club stands in the open row, and it is the whole
       reason the row is worth opening. A head is built with its face looking
       down +X and its toe out to +Z, and the rig squares itself up to the
       camera when it opens — so at a yaw of nothing you are looking at the
       *back* of every head in the bag. The face is the part that differs
       between a driver and a wedge; a row that hides it is a row of grey
       lumps with captions.

       Three quarters of the way round rather than square on to it: a face
       seen flat is a disc and tells you nothing about how far back it leans,
       and the lean is the other half of what a club is. This shows both. */
    var OPEN_YAW = -0.72;

    var HEAD_TOP = 0.21;                   // head above the row's own line

    /* Everything else about the arrangement is the card's own size, so it is
       worked out from the card rather than tuned to one: how far apart two
       clubs stand is a card and a gap, how far apart two rows stand is a card
       and the head of the row below it, and how far the block reaches under
       the line the heads are on is half a card and the drop.

       The cards used to be closer together than they are wide and staggered
       to two heights to survive it, which is a trick that works exactly once
       and was the reason a five-club bag on a phone came out as a pile.
       Standing them a card apart costs width — and width is what a single row
       is *for*, so a screen without it now wraps into a grid instead of
       overlapping its way through.

       These hang off the card rather than off the bag, and that is what keeps
       the fit from chasing its own tail. The shape a card is drawn in depends
       on how many columns there are; the room a column needs depends on the
       card; so measuring a candidate arrangement against whatever card
       happens to be drawn at that moment is a loop, and one that flips
       between two arrangements a frame apart at the window sizes where they
       are close. Every candidate is measured against the card *it* would
       use, so the answer is the frustum's alone. */
    function derive(card) {
        var halfH = card.world * card.h / card.w / 2;
        card.col = card.world + 0.05;         // two clubs, side by side
        card.half = card.world / 2 + 0.01;    // half a card, and a hair over
        // Low enough that the whole head clears the top of its own card. A
        // card that covers the head is a caption standing in front of the
        // thing it captions, and the head — the face, and how far back it
        // leans — is what the row is opened to compare.
        // Clearing it by a hair rather than a stride: on a phone, where the
        // row wraps, a wide gap left every head floating on its own over a
        // card that looked unrelated to it.
        card.drop = halfH + 0.025;
        card.tail = card.drop + halfH;
        // A row has to clear the heads of the row under it, not just its own
        // card: the head stands HEAD_TOP above its line and the card hangs
        // `tail` below.
        card.stack = card.tail + HEAD_TOP + 0.055;
        return card;
    }
    derive(CARDS.row);
    derive(CARDS.grid);

    /* Which card an arrangement is drawn with: a row has width to spend on
       two columns of figures, a grid has not. */
    function cardFor(cols, n) {
        return cols === n && n > 1 ? CARDS.row : CARDS.grid;
    }

    var OPEN_DEPTH = 1.3;      // how far in front of the lens the clubs come
    var MAX_OPEN = 2;          // and how big they are allowed to get there

    /* And where the scrim hangs, which is a compromise with one number on
       each side. Too near and it is in front of the heads; too far and the
       ground under a camera zoomed all the way in can come between it and
       the lens, leaving a bright wedge along the bottom of the frame. The
       row occupies 1.1 to 1.5 out from the lens at full size, and the
       closest the camera is ever allowed to the ball is four units, so
       1.62 clears the first with room and the second by miles. */
    var SCRIM_DEPTH = 1.62;
    var SCRIM = 0.86;          // …and how dark it gets, fully open
    var LAYER = 1;             // the bag's own camera layer (see build)
    var AMB = 1.0;             // its ambient, fully open, on that layer alone (0.55 left
                               // the row's heads near black: the owner, v1.413.4)
    var CORNER = 0.42;         // the lamp that stays with the bag in its corner
    var SPOT = 2.2;            // the spotlight, fully open…
    var SPOT_REACH = 2.6;      // …and how far it carries, in front of the lens

    /* And the corner the shut bag stands in, in the same spirit: how far out
       toward the left edge, and how far its tallest head crests above whatever
       the shot controls are using along the bottom. Fractions of the frame,
       not distances in metres — a fixed offset in camera space is a different
       place on every screen, and the one that tucked the bag into the corner
       of a laptop put it off the side of a phone held upright, where the
       frustum is half as wide but exactly as tall. */
    var BAG_DEPTH = 1.5, BAG_SCALE = 0.46;
    var BAG_EDGE = 0.74;       // 1 would be the left edge itself
    var BAG_CLEAR = 0.20;      // in half-heights, above the controls' top
    /* …and however deep the controls are, the heads crest somewhere between
       these two. A tall monitor makes the meter a thin strip near the bottom,
       and a bag that only had to clear that would sink out of sight. */
    var BAG_LOW = -0.52, BAG_HIGH = -0.28;

    /* The band of the screen the clubs may use. Not the whole of it: the panel
       naming the club is along the top and the power meter and Swing are along
       the bottom, and a label that lands under either is a label nobody can
       read.

       Both of those are DOM, and how much room they take is a font size, a
       line count and a phone away from anything the renderer knows — so game.js
       measures them and says (`setBand`), in fractions of the stage's height.
       These are the fallbacks for the frame before it has. */
    var BAND = { top: 0.22, bottom: 0.20 };

    /* The clubs actually in the bag on this hole. Everything that arranges,
       measures or picks a club works off this rather than off `B.clubs`,
       which is the whole modelled set — so a hole played out of two clubs
       gets two clubs in the mouth of the bag, two heads in the open row, and
       no way to select a third. */
    function live() {
        var out = [], i;
        for (i = 0; i < B.clubs.length; i++) if (B.clubs[i].on) out.push(B.clubs[i]);
        return out;
    }

    /* Hand the bag this hole's clubs, by id and in order. Called on every
       hole, because a hole that says nothing is still saying "all five". */
    function setBag(clubs) {
        var want = {}, i;
        (clubs || C.CLUBS).forEach(function (c) { want[c.id] = 1; });
        for (i = 0; i < B.clubs.length; i++) {
            B.clubs[i].on = !!want[B.clubs[i].id];
            B.clubs[i].group.visible = B.clubs[i].on && !inHand(B.clubs[i]);
        }
        var row = live();
        B.crest = 0;
        row.forEach(function (c, i2) {
            c.spot.closed = closedSpot(i2, row.length);
            /* Snapped rather than animated into place. The bag changes between
               holes, with the screen going through a hole card either way, and
               a club sliding across the corner of the view to a new slot on
               the first frame of a new hole reads as a glitch rather than as
               an arrangement. */
            var rest = restSpot(c);
            c.now.x = rest.x; c.now.y = rest.y; c.now.z = rest.z;
            c.now.rz = rest.rz; c.now.rx = rest.rx; c.now.ry = rest.ry;
            c.now.lift = 0; c.now.glow = 0; c.now.labelOp = 0;
            B.crest = Math.max(B.crest, BAG_H - WELL + c.len);
        });
        relayoutOpen(row.length);
        B.settled = false;
    }

    /* The middles of the nine holes the dividers (DIV) make of the mouth, for
       a bag in the left corner: back row, middle row, front row, left to right. */
    var SLOTS = [
        [-0.074, -0.078], [-0.002, -0.088], [0.068, -0.080],
        [-0.084, -0.005], [-0.002, -0.005], [0.082, -0.005],
        [-0.072, 0.072], [-0.002, 0.082], [0.068, 0.072]
    ];
    /* Which holes a bag of so many clubs uses, longest club first. The row runs
       long to short, so this is back to front: no head stands before another.
       The front left hole is the last to be used, being off a phone's edge. */
    var SLOTTED = [
        [], [4], [3, 5], [0, 4, 5], [0, 2, 4, 8], [0, 1, 4, 5, 7], [0, 1, 3, 5, 4, 8],
        [0, 1, 3, 2, 4, 5, 7], [0, 1, 3, 2, 4, 5, 7, 8], [0, 1, 3, 2, 4, 5, 6, 7, 8]
    ];

    /* Where each club sits when the bag is shut: one to a hole (the owner,
       2026-12-23: "Spread the clubs out as well in the different holes"),
       leaning out a little from the well and in towards the screen. Past nine
       clubs, which no hole hands out, they share. */
    function closedSpot(i, n) {
        var slot = SLOTS[n > 9 ? i % 9 : SLOTTED[n][i]], side = -B.side;
        var px = slot[0] * side + (i > 8 ? 0.014 : 0), pz = slot[1];
        // The grip, on the floor of the well: nearer the middle than the hole
        // is, and nearer the edge of the screen, so the shaft leans off both.
        var gx = px * 0.55 - 0.042 * side, gz = pz * 0.55 + 0.018;
        // Each head turned a little further round than the last.
        var ry = (n > 1 ? i / (n - 1) * 2 - 1 : 0) * 1.1 * side;
        /* The lean as the group's own angles, which are applied z, y, x: `rz`
           for how far it goes across, and `rx` for what is left to go forward. */
        var up = v3(px - gx, WELL, pz - gz).normalize();
        var rz = -Math.asin(up.x / Math.cos(ry));
        var rx = Math.atan2(up.z, up.y) - Math.atan2(Math.sin(rz) * Math.sin(ry), Math.cos(rz));
        return { x: gx, y: BAG_H - WELL, z: gz, rz: rz, rx: rx, ry: ry, scale: 1 };
    }

    /* Where a club rests while the bag is shut: in its hole, every one of
       them, the club in hand included — though that one is not drawn there
       (see `inHand`). It used to stand beside the bag (`heldSpot`, through
       v1.176.0), which was the one way to tell which club was taken until
       the club stood at the ball as well; then it was in two places at once
       (the owner: "showing the club next to the bag when it's also by the
       ball?"). */
    function restSpot(c) {
        return c.spot.closed;
    }

    /* The club in hand is in the player's hands, not in the bag: hidden
       while the bag is shut, and back in the row the moment it opens, so
       the picker still shows every club with the one taken lit. It leaves
       and rejoins at its hole in the bag's mouth, so the
       swap happens where the clubs are small and close together. */
    function inHand(c) {
        return c.id === B.selected && B.open01 < 0.04;
    }

    /* And where it goes when the bag opens: out of it altogether and right up
       to the camera, heads at eye level with the shafts running down out of
       frame.

       A club is 45 inches of shaft and four of head. Shown whole at a size
       where the head can be read it is a lamp post, and the head is the entire
       thing you are choosing between — so the row is aligned on the heads
       (`-len` puts every one of them at the same height) and cropped by the
       bottom of the screen.

       `cols` is what makes this survive a phone held upright. One row of four
       is right on a laptop and runs off both edges of a portrait screen, which
       is half as wide as it is tall: the frustum is a fixed shape and the row
       was not. Fewer columns and more rows, and the whole thing is then scaled
       to what the frustum will actually take (see `fitOpen`). */
    function openSpot(i, cols, rows, n, len) {
        var card = cardFor(cols, n);
        var col = i % cols;
        var row = Math.floor(i / cols);
        // The last row of a grid is usually short, and a short row left-aligned
        // under a full one reads as a mistake rather than as an arrangement —
        // five clubs two abreast used to hang the fifth off the left. Each row
        // is centred on what is actually in it.
        var inRow = Math.min(cols, n - row * cols);
        return {
            x: (col - (inRow - 1) / 2) * card.col,
            // Rows stack downward, and the block is recentred on itself so
            // adding one does not push the first row off the top.
            y: -len + 0.15 - row * card.stack + (rows - 1) * card.stack / 2,
            z: 0, rz: 0, rx: 0, ry: OPEN_YAW * handed(), scale: 1
        };
    }

    /* What a given arrangement costs: half its width, half its height, and
       where its own middle sits relative to the line the clubs are laid out
       on. The last one matters because the block is not symmetrical — every
       label hangs below its head — so centring it means knowing how far off
       centre it already is. */
    function openMetrics(cols, rows, n) {
        var card = cardFor(cols, n);
        var top = HEAD_TOP;
        var bottom = -card.tail - (rows - 1) * card.stack;
        return {
            halfW: (cols - 1) / 2 * card.col + card.half,
            halfH: (top - bottom) / 2,
            // openSpot recentres the rows on the layout line, so the block's
            // middle moves back up by half of what the extra rows added.
            mid: (top + bottom) / 2 + (rows - 1) * card.stack / 2
        };
    }

    /* How big the arrangement can be at OPEN_DEPTH, and where it has to sit to
       be centred in the band it is allowed. Both half-extents of the frustum
       are known there and both of the block are known from the layout, so this
       is a division rather than a guess — which is the whole difference
       between fitting every screen and fitting the one it was tuned on. */
    function fitOpen(camera, aspect, cols, rows, n) {
        var halfH = Math.tan((camera.fov || 52) * Math.PI / 360) * OPEN_DEPTH;
        var halfW = halfH * aspect;
        var m = openMetrics(cols, rows, n);
        // The band, in the same units as the frustum: the middle of the screen
        // is 0 and the top edge is 1, so a strip taking a fifth of the height
        // off the top brings the ceiling down to 0.6.
        var top = 1 - 2 * BAND.top, bottom = -(1 - 2 * BAND.bottom);
        var widthScale = halfW * 0.94 / m.halfW;
        var heightScale = halfH * (top - bottom) / 2 / m.halfH;
        var scale = Math.min(MAX_OPEN, widthScale, heightScale);
        return {
            cols: cols,
            rows: rows,
            scale: scale,
            y: halfH * (top + bottom) / 2 - m.mid * scale
        };
    }

    /* Every arrangement the bag could be laid out in, measured, and the one
       that draws the clubs biggest wins.

       This used to halve the columns until the row was either usable or
       unhalvable, guarded by a rule about whether narrowing could help at all
       — and it got a phone wrong in both directions at once. Held upright it
       kept a five-club row that fitted only because the cards were allowed to
       overlap; on its side it dropped to a row so small the cards were
       unreadable and then had a rule saying not to try anything else. Asking
       every candidate what scale it would actually get is both shorter and
       right: wrapping wins when a row has run out of width, and cannot win
       when the band above and below is what is pinching, because a taller
       block scores worse in the same band and simply loses.

       A row is still what the clubs are *for* — heads side by side, compared
       at a glance — so it holds the tie: an arrangement with more rows has to
       be a clear margin better before it takes the row's place, rather than
       winning on a hundredth. */
    function openFit(camera, aspect) {
        var n = live().length;
        var best = null, seen = {}, rows, cols, fit;
        if (!n) return fitOpen(camera, aspect, 1, 1, 1);
        for (rows = 1; rows <= n; rows++) {
            cols = Math.ceil(n / rows);
            /* Counting by rows rather than by columns is what keeps the
               candidates balanced — five clubs get 5, 3, 2 and 1 across,
               never the ragged 4 that leaves one club alone under four. Two
               row counts can land on the same width (five clubs in four rows
               and in three both come to 2 across), and the second is the same
               arrangement measured twice. */
            if (seen[cols]) continue;
            seen[cols] = 1;
            fit = fitOpen(camera, aspect, cols, Math.ceil(n / cols), n);
            if (!best || fit.scale > best.scale * 1.06) best = fit;
        }
        return best;
    }

    /* Swap a club between its real shaft and the stub cut from the same cone
       (see STUB, above `buildClub`) — grip and cap go with it, since a stub
       does not reach far enough down to need them. Cheap to call every time
       the arrangement changes: it is a geometry pointer and two booleans,
       not a rebuild. */
    function applyStub(c, on) {
        if (c.stubOn === on) return;
        c.stubOn = on;
        c.shaft.geometry = on ? c.stubGeo : c.fullGeo;
        c.shaft.position.y = on ? c.len - c.stubLen / 2 : c.len / 2;
        c.grip.visible = !on;
        c.cap.visible = !on;
    }

    /* Only a wrapped grid — more than one row — sets a club's shaft back to
       its stub; a single row has nothing under it for a long shaft to run
       into, and the bag when shut wants every club whole. */
    function syncStubs() {
        var row = live();
        var grid = B.expanded && B.cols !== row.length;
        // …all but a club being inspected, which is twirled whole.
        row.forEach(function (c) { applyStub(c, grid && !(INS.on && c.id === INS.id)); });
    }

    /* Re-place the clubs for a new arrangement. Only the open half changes —
       the bag itself is the same bag whatever shape the window is. */
    function relayoutOpen(cols) {
        var row = live();
        var n = row.length;
        var rows = Math.ceil(n / cols);
        B.cols = cols;
        setCardShape(cardFor(cols, n));
        syncStubs();
        row.forEach(function (c, i) {
            c.spot.open = openSpot(i, cols, rows, n, c.len);
            /* Every card hangs at the same height now. The row used to drop
               alternate ones to stagger them into two heights, which is what
               a row of cards closer together than they are wide needs — and
               they now stand a full card apart (see `metrics`), so there is
               nothing left to dodge. A level row is also the one you can read
               across: five cards at two heights are compared a pair at a
               time. */
            if (c.label) {
                c.label.position.set(c.labelBase.x, c.labelBase.y - CARD.drop, c.labelBase.z);
            }
        });
    }

    function build(scene) {
        var M = mats();
        B.rig = new THREE.Group();
        B.pickables = [];
        B.clubs = [];
        _labelled = [];

        B.bagMats = bagMats();
        paintBag(B.bagMats, _skin);
        var body = buildBody(M, B.bagMats);
        B.rig.add(body.group);
        B.rig.add(buildEyes());
        B.pickables.push(body.hit);
        B.mono = body.mono;
        B.handle = body.handle;
        turnHandle();

        /* The clubs live in a rig of their own so that opening the bag can
           carry *them* into the middle of the view while the bag itself stays
           where it was. Closed, the two rigs sit on top of each other and the
           clubs are simply in the bag. */
        B.clubRig = new THREE.Group();

        /* Every club the game knows about is modelled, not just the ones in
           today's bag: a hole may hand out a club the default bag does not
           have (courses.bagFor), and rebuilding a putter's geometry on the tee
           of hole four is not something to do a hole at a time. `setBag` is
           what decides which of them are in the bag, in play and on screen. */
        C.ALL_CLUBS.forEach(function (club, i) {
            var built = buildClub(club, mats(club));
            var spot = { closed: closedSpot(i, C.ALL_CLUBS.length), open: null };
            var label = buildLabel(club);

            built.pivot.add(label);
            /* Hung on the club's own axis, and at the same height on every
               club. It used to be centred on the head instead, on the grounds
               that a driver's body, a blade's toe and a mallet's wings all sit
               at a different offset from the shaft — which is true of the
               head and is exactly why it is the wrong thing to hang a card
               from. Five clubs are laid out by their shafts, so five cards
               hung off five differently-shaped heads come out at five
               different heights and five different offsets: a row of cards
               that reads as five things dropped rather than a row, and, once
               the cards were big enough to read, one that overlapped its
               neighbours in the places the heads happened to lean.

               So the anchor is the shaft, and how far below it the card hangs
               is the arrangement's business (`metrics`/`relayoutOpen`) — far
               enough that the head above it stays in full view, which is what
               the row is being opened to look at. The head's own box is still
               read here, for the halo, which is a marker *on* the head and
               does belong to it. */
            built.head.updateMatrixWorld(true);
            var headBox = new THREE.Box3().setFromObject(built.head);
            var headMid = headBox.getCenter(new THREE.Vector3());

            /* The halo: a disc of the club's own colour behind its head, lit
               only for the club in hand and half lit for the one under the
               pointer. Emissive alone was doing that job and could not — a
               driver crown is nearly black on purpose, and the light needed
               to make a black crown glow is the light that floods a chrome
               blade white, so the club being marked was the one you could
               see least of. A halo marks a club without touching how the
               club itself is lit, and it is the same colour as the name on
               its card, so the answer to "which one is in my hand" is a
               colour rather than a brightness. */
            var halo = new THREE.Sprite(new THREE.SpriteMaterial({
                map: haloTexture(), color: ink(look(club.id).metal),
                transparent: true, opacity: 0, depthTest: false, depthWrite: false
            }));
            /* Not additive, and no bigger than the head it is behind. Both
               were the first version and both were wrong for the same reason:
               the picture goes through bloom on the way out, so an additive
               sprite the size of a club head comes back as a coloured cloud
               the size of a fist and the marker is louder than the thing it
               is marking. */
            halo.scale.set(0.15, 0.15, 1);
            halo.position.set(headMid.x, headMid.y, headMid.z);
            halo.renderOrder = 8;
            built.pivot.add(halo);

            B.clubRig.add(built.group);
            B.pickables.push(built.hit);
            _labelled.push({ club: club, label: label });
            B.clubs.push({
                id: club.id,
                club: club,
                len: built.len,
                group: built.group,
                head: built.head,
                label: label,
                pivot: built.pivot,
                halo: halo,
                hit: built.hit,
                labelBase: { x: 0, y: built.len - 0.02, z: 0 },
                headMid: headMid.clone(),
                spot: spot,
                shaft: built.shaft, fullGeo: built.fullGeo, stubGeo: built.stubGeo,
                stubLen: built.stubLen, grip: built.grip, cap: built.cap, stubOn: false,
                now: { x: spot.closed.x, y: spot.closed.y, z: spot.closed.z, rz: spot.closed.rz, rx: spot.closed.rx, ry: spot.closed.ry, scale: 1, lift: 0, glow: 0, labelOp: 0, spin: 0 }
            });
        });

        buildInspect(B.clubRig);

        // No shadows: it is a metre from the lens and would smear one across
        // the whole hole.
        B.clubRig.traverse(function (o) { o.castShadow = false; o.receiveShadow = false; });
        B.rig.traverse(function (o) { o.castShadow = false; o.receiveShadow = false; });
        scene.add(B.clubRig);
        /* A soft dark haze behind the bag. Chrome shafts against a bright sky
           are nearly invisible without something to sit against, and this is
           cheaper and calmer than an outline. */
        var haze = new THREE.Sprite(new THREE.SpriteMaterial({
            map: hazeTexture(), transparent: true, opacity: 0.3, depthWrite: false
        }));
        // Wider than the bag: chrome against a bright sky needs something
        // behind it.
        haze.scale.set(1.9, 2.0, 1);
        haze.position.set(0.11, 0.72, -0.3);
        B.haze = haze;
        B.rig.add(haze);

        /* The four lamps below are carried *beside* the two rigs, not inside
           them (`follow` keeps each carrier on its rig). Inside, hiding a rig
           hid its lamps, and a light that leaves the scene changes the
           program of every lit material in it: the flyover, the victory lap,
           the dive and the replay all put the bag away, so the whole course
           was compiled a second time on the frame the sweep landed and the
           player was handed the club — fifteen-odd shaders, a stall of most
           of a second on a phone — and again in the other direction after
           every holed putt. Out here they are always in the scene and only
           ever turned to nothing (`lightRig`), which is what the spotlight
           below was already doing for the same reason. */
        B.rigLights = new THREE.Group();
        B.clubLights = new THREE.Group();
        scene.add(B.rigLights);
        scene.add(B.clubLights);

        B.corner = new THREE.PointLight(0xfff2dd, CORNER, 3.2);
        B.corner.position.set(0.6, 1.2, 0.9);
        B.rigLights.add(B.corner);

        /* Lights that travel with the clubs. The bag's lamp stays in the
           corner when the picker opens, and the course's own sun is behind
           the row — without these the heads come forward into their own
           shadow and every one of them is the same flat grey.

           One lamp was not enough of one: at 0.22 the row was lit only
           enough to prove it was unlit, and chrome with nothing to reflect
           reads as slate. So three, which is a studio rather than a torch:
           a warm key in front and above, off to the side so the crowns
           take a highlight down one edge instead of a flat wash; a cool
           fill low on the other side to open the shadow under each head
           without flattening it back out; and a rim behind, which is what
           actually separates a shaft from the sky it stands against. */
        B.lamp = new THREE.PointLight(0xfff6e6, 0.95, 7);
        B.lamp.position.set(0.55, 1.05, 1.4);
        B.clubLights.add(B.lamp);

        B.fill = new THREE.PointLight(0xcfe2ff, 0.38, 6);
        B.fill.position.set(-0.85, 0.25, 1.0);
        B.clubLights.add(B.fill);

        B.rim = new THREE.PointLight(0xffe9c6, 0.45, 5);
        B.rim.position.set(0.1, 1.35, -1.0);
        B.clubLights.add(B.rim);

        /* And a spotlight, because the studio above was still only half the
           light on the row. The other half was the course's: its sky, its sun
           and its fill land on the heads like on anything else, and they are
           whatever the hole's weather made them — the same five clubs read
           bright on a clear afternoon and murky at dusk. This one is the
           course's least: hung above the lens, aimed at the middle of the
           row, the same light on every hole under every sky (and render.js
           turns the course's own down while it is on). `place` aims it every
           frame.

           Its reach is short on purpose. The row is a metre and a half from
           it and the turf behind is further; with no reach it lit a bright
           pool on the grass, through the scrim, and barely touched the clubs
           it was there for. The gentle decay keeps the near and far heads of
           the row within a third of each other.

           It is always in the scene and only ever turned to nothing. A light
           added or removed changes every lit material's program, which is a
           recompile of the whole course the moment you open the bag. */
        B.spot = new THREE.SpotLight(0xfff7ea, 0, SPOT_REACH, 0.75, 0.6, 0.4);
        scene.add(B.spot);
        scene.add(B.spot.target);

        /* There was a lit pool drawn behind the row as well — what a
           spotlight looks like from the seats. On a phone, where the row wraps
           into a grid, it was a big pale ellipse on the turf between the
           cards, and the owner read it as bad lighting. The scrim is darker
           instead (SCRIM), so the row stands out by what is behind it being
           quiet rather than by a glow. */

        /* The scrim: the course, dimmed, while the row is out.

           The picker has always claimed to dim the course behind the clubs
           and what actually did it was a CSS gradient over the whole canvas —
           which dims the clubs by exactly as much, because they are drawn on
           that canvas. The clubs are the one thing that should not be dimmed,
           so a curtain over the top can never be the answer; it has to be
           hung *behind* them, in the scene.

           Which is what this is: a plane sized to the frustum, held a little
           further from the lens than the row, with its depth test on and its
           depth write off. Transparent objects are drawn after opaque ones,
           so by the time this is painted every club has already written its
           own depth — and every fragment of the scrim that lands behind a
           club is thrown away by that. The result is the course going dark
           and the row staying exactly as lit as it was, out of one plane and
           no second pass. */
        B.scrim = new THREE.Mesh(
            new THREE.PlaneGeometry(1, 1),
            new THREE.MeshBasicMaterial({
                color: ink(0x030a14), transparent: true, opacity: 0,
                depthWrite: false, fog: false
            })
        );
        B.scrim.renderOrder = 6;
        B.scrim.visible = false;
        B.scrim.frustumCulled = false;
        scene.add(B.scrim);

        scene.add(B.rig);

        // How high the bag stands, from the clubs actually in it: the tallest
        // head, from the well it rests in. A longer club in the config makes
        // the bag sit lower rather than poking out of the top of the corner.
        // The default bag, so there is one before the first hole has asked
        // for its own — and B.crest and the arrangement with it.
        setBag(C.CLUBS);

        // And redraw the labels — and the name on the bag — once the page's
        // own typeface has actually arrived.
        watchFonts();

        /* An ambient of the bag's own, for the row's shadowed sides once the
           course's sky is no longer lighting them (see LAYER). Nothing while
           the bag is shut. */
        B.amb = new THREE.HemisphereLight(0xe8f1ff, 0x262c36, 0);
        scene.add(B.amb);

        /* Everything the bag draws and every light it owns lives on a layer
           of its own. The camera normally looks at both, so a shut bag is in
           the scene like anything else; with the picker open the course is
           drawn alone and blurred, and then the bag's layer on its own — and
           a light only counts on a layer the camera is looking at, so the row
           is lit by the bag's studio and spotlight and nothing of the hole's
           weather (postfx.js `backdrop`). */
        [B.rig, B.clubRig, B.spot, B.spot.target, B.scrim, B.amb].forEach(function (root) {
            root.traverse(function (o) { o.layers.set(LAYER); });
        });
        inFront(B.rig);
        inFront(B.clubRig);
        /* …drawn on its own layer. The lights are on both. A light on one
           layer is not counted in a pass that looks only at the other, and a
           count that changes is every lit program compiled again: the first
           time the picker opened on a hole, the course (drawn alone, without
           the bag's six lights) and the bag (without the course's three)
           each needed a second set of shaders, and three.js threw the first
           set away while it was at it, so closing the picker compiled them
           all a third time. Now every pass counts every light, and which of
           them a pass is lit by is said with their strength (`lightPass`). */
        bagLights().forEach(function (l) { l.layers.enable(0); l.layers.enable(LAYER); });

        fuseWarm();
        buildAddress(scene);

        B.ray = new THREE.Raycaster();
        B.ray.layers.set(LAYER);
        B.ndc = new THREE.Vector2();
        B.ready = true;
        setSelected(C.DEFAULT_CLUB);
        if (PAL.id) buildCaddie();
        return B.rig;
    }

    /* ── per frame ─────────────────────────────────────────────────────── */

    var _off = new THREE.Vector3();

    /* Parked in the corner of the frame and turned off-axis so it reads as an
       object with sides. Opening slides the whole rig from there to the middle
       of the view, squaring it up to the camera on the way.

       Where that corner is gets worked out the same way the open row does:
       against the frustum, so the bag stands in the same place on a laptop, a
       phone on its side and a phone held upright. It is deliberately half off
       the bottom and half off the left — only the cuff and the heads standing
       in it are meant to show — but half off is a fraction, and the fixed
       offsets this used before were a quarter of the way into a wide screen
       and clean off the side of a narrow one. */
    // Where the shut bag stands, in camera space. `place` puts it there and
    // `screenBox` measures it there, so the two cannot disagree.
    function bagSpot(camera, aspect, risen) {
        var bagH = Math.tan((camera.fov || 52) * Math.PI / 360) * BAG_DEPTH;
        var bagW = bagH * aspect;
        // Cresting just above the controls, wherever they have ended up: the
        // heads are what say "your clubs are here", so they are the part that
        // has to clear the meter, and the rest of the bag can go under it.
        var crest = Math.max(BAG_LOW, Math.min(BAG_HIGH,
            BAG_CLEAR - (1 - 2 * BAND.bottom)));
        var lift = (risen ? 1 : B.lift || 0) * 0.16 * BAG_SCALE + (risen ? 0 : B.bob || 0) * 0.012 * BAG_SCALE;
        return { x: B.side * bagW * BAG_EDGE, y: bagH * crest - B.crest * BAG_SCALE + lift, z: -BAG_DEPTH, w: bagW };
    }

    function place(camera, aspect) {
        if (!B.ready) return;
        var k = B.open01;

        var at = bagSpot(camera, aspect);
        var depth = B.cornerDepth || 1;
        var cx = at.x * depth, cy = at.y * depth, cz = at.z * depth;
        var shutScale = BAG_SCALE * depth;
        put(B.rig, camera, cx, cy, cz, shutScale, TWIST * B.side, 0.1);
        // The wiggle of a bag that is talking (eyeTick).
        if (B.bob) B.rig.rotateZ(B.bob * 0.045 * B.side);
        follow(B.rigLights, B.rig);


        /* How the clubs are arranged, how big they get and how high they sit
           are all measured against this window, every frame — the lens opens as
           the ball speeds up and a phone can be turned over mid-round, so none
           of the three is a constant. The rearrangement itself only runs when
           the answer changes. */
        var fit = openFit(camera, aspect);
        if (fit.cols !== B.cols) relayoutOpen(fit.cols);
        B.openScale = fit.scale;
        B.openY = fit.y;
        // The frustum at the row, in the club rig's own units: what the
        // inspect show is measured against (`poseInspect`).
        B.insH = Math.tan((camera.fov || 52) * Math.PI / 360) * OPEN_DEPTH / (fit.scale || 1);
        B.insD = OPEN_DEPTH / (fit.scale || 1);
        B.insA = aspect;

        /* The scrim, a little further out than the row and sized to whatever
           the frustum is there. Wider than it needs to be on purpose: the
           camera's own aspect is what this is measured against, and a plane
           cut to it exactly shows a hairline of undimmed course down the edge
           the moment the lens opens between the measurement and the frame. */
        if (B.scrim) {
            var sh = Math.tan((camera.fov || 52) * Math.PI / 360) * SCRIM_DEPTH;
            // Not drawn when the course behind is blurred instead (`backdrop`).
            B.scrim.visible = k > 0.005 && !B.backdrop;
            B.scrim.material.opacity = SCRIM * k;
            B.scrim.scale.set(sh * aspect * 2.4, sh * 2.4, 1);
            put(B.scrim, camera, 0, 0, -SCRIM_DEPTH, 1, 0, 0);
            // put() sets the scale from its own argument; this one is set
            // from the frustum above, so it goes back afterwards.
            B.scrim.scale.set(sh * aspect * 2.4, sh * 2.4, 1);
        }

        /* The spotlight, on the middle of the band the row is laid out in
           (fitOpen): above the lens and a little to the right, pointed down
           at it. */
        if (B.spot) {
            var oh = Math.tan((camera.fov || 52) * Math.PI / 360) * OPEN_DEPTH;
            var mid = oh * (BAND.bottom - BAND.top);
            atCamera(B.spot.position, camera, oh * aspect * 0.3, oh * 1.6, -0.15);
            atCamera(B.spot.target.position, camera, 0, mid, -OPEN_DEPTH);
        }

        // The clubs: the same place when shut, the middle of the view when
        // open, squaring up to the camera as they come.
        put(B.clubRig, camera,
            cx + (0 - cx) * k,
            cy + (B.openY - cy) * k,
            cz + (-OPEN_DEPTH - cz) * k,
            shutScale + (B.openScale - shutScale) * k,   // up to the lens
            TWIST * B.side * (1 - k),
            0.1 - 0.1 * k);
        // The clubs wiggle with the bag they are standing in.
        if (B.bob && k < 0.01) B.clubRig.rotateZ(B.bob * 0.045 * B.side);
        follow(B.clubLights, B.clubRig);
        /* How far a lamp carries comes in with it. On a real course the bag is
           a fifth of the size and as much nearer the lens, and with the reach
           left as it was its lamps lit the golfer and a pool of grass round the
           ball: "what's up with the spot light on the guy? No natural
           lighting?" Out in the row they are the size they are anywhere. */
        reaching(B.corner, depth);
        [B.lamp, B.fill, B.rim].forEach(function (l) { reaching(l, depth + (1 - depth) * k); });
    }
    function reaching(l, by) {
        if (!l) return;
        if (l.userData.reach === undefined) l.userData.reach = l.distance;
        l.distance = l.userData.reach * by;
    }

    /* ── the caddie companion (critter.js) ──────────────────────────────

       The Pro Shop's animal (balls.js → CADDIES), stood beside the shut bag on
       the side nearer the middle: on the bag's layer, in its light and as far
       forward in the depth range. Built when one is worn and thrown away when
       it is not, so a player with none, which is the default, pays nothing.
       It is not part of the bag's box (`screenBox`): the swing pad does not
       move for it. */
    var PAL = { it: null, id: null, say: null, box: null, ball: null, seat: null, up: 0 };
    var PAL_OUT = 0.285, PAL_UP = 0.435;       // from the bag's foot, in its metres
    function setCaddie(id) {
        id = id || null;
        if (PAL.id === id && (PAL.it || !id)) return;
        PAL.id = id;
        if (PAL.it) { PAL.it.root.parent.remove(PAL.it.root); PAL.it.dispose(); PAL.it = null; }
        if (id && B.ready) buildCaddie();
    }
    function buildCaddie() {
        var it = PAL.it = G3.critter.make(PAL.id);
        it.root.traverse(function (o) { o.layers.set(LAYER); });
        inFront(it.root);
        it.onSay = function (what) { if (PAL.say) PAL.say(what); };
        it.root.visible = false;
        B.rig.parent.add(it.root);
    }
    function placeCaddie(dt, camera, aspect) {
        var it = PAL.it;
        if (!it) return;
        var k = B.open01, on = B.rig.visible && k < 0.6;
        it.root.visible = on;
        PAL.box = null;
        if (!on) return;
        var at = bagSpot(camera, aspect), depth = B.cornerDepth || 1, S = BAG_SCALE;
        var t = Math.tan((camera.fov || 52) * Math.PI / 360) * BAG_DEPTH;
        /* On a phone the stroke card stands across the foot of the screen, bag
           and all, just when there is something to have an opinion about. So
           it hops up and sits on the card, back over the bag, and down again
           when the card goes. */
        var seat = PAL.seat, over = seat && Math.abs(at.x) / (t * aspect) < 1 &&
            seat.left < (at.x - B.side * PAL_OUT * S) / (t * aspect) && seat.right > (at.x - B.side * PAL_OUT * S) / (t * aspect);
        if (over) PAL.top = seat.top;
        PAL.up = Math.max(0, Math.min(1, PAL.up + (over ? dt : -dt) / 0.35));
        var up = PAL.up * PAL.up * (3 - 2 * PAL.up);
        var x = at.x - B.side * PAL_OUT * S * (1 - 0.9 * up);
        // Up with the bag when the controls push it up, its feet never under the
        // edge of the screen, and down out of the way as the clubs come out.
        var y = Math.max(at.y - (B.lift || 0) * 0.16 * S + PAL_UP * S, -t + 0.012);
        if (up) y = Math.max(y, y + (PAL.top * t - y) * up + 0.05 * Math.sin(Math.PI * up));
        y -= k * 0.5;
        put(it.root, camera, x * depth, y * depth, at.z * depth, S * depth, -Math.atan2(x, BAG_DEPTH) - 0.16 * B.side, 0.06);
        it.side = -B.side > 0 ? 1 : -1;
        var hw = 0.13 * S, hh = G3.critter.TALL * S;
        PAL.box = { x0: (x - hw) / (t * aspect), x1: (x + hw) / (t * aspect), y0: y / t, y1: (y + hh) / t };
        if (PAL.ball) {
            _head.copy(PAL.ball).project(camera);
            var behind = _head.z > 1, dx = (behind ? 0 : _head.x) - (PAL.box.x0 + PAL.box.x1) / 2, dy = (behind ? 1 : _head.y) - PAL.box.y1, d = Math.max(0.35, Math.hypot(dx * aspect, dy));
            it.look = { x: Math.max(-1, Math.min(1, dx * aspect / d)), y: Math.max(-1, Math.min(1, dy / d)) };
        } else it.look = null;
        it.tense = AD.mode === 'pull' ? Math.min(1, Math.abs(AD.want)) : 0;
        it.tick(dt);
    }
    var caddie = {
        // A ball on its way, to be watched, or null.
        watch: function (ball) { PAL.ball = ball || null; },
        // What stands across the foot of the screen, { left, right, top } in -1..1, or null.
        seat: function (box) { PAL.seat = box || null; },
        // What it thinks of that: an act (critter.js → ACTS).
        react: function (act) { if (PAL.it) PAL.it.play(act); },
        // Is this point of the screen (-1..1) on it? A tap there is a poke.
        hit: function (nx, ny) { var b = PAL.box; return !!(PAL.it && b && !B.expanded && nx >= b.x0 && nx <= b.x1 && ny >= b.y0 && ny <= b.y1); },
        onSay: function (fn) { PAL.say = fn; },
        state: PAL
    };

    // A point given in the camera's own frame, written into `out` in the world's.
    function atCamera(out, camera, x, y, z) {
        _off.set(x, y, z);
        _off.applyQuaternion(camera.quaternion);
        out.copy(camera.position).add(_off);
    }

    /* The part of the screen the shut bag covers, as fractions of the canvas
       from its top left: { left, right, top, bottom }, clipped to the frame.
       game.js asks so the swipe lane can stand clear of it.

       Worked from the camera handed in rather than from where the rig was
       last put, because the question comes on a resize — a phone turned over
       — and the rig is not moved until the next frame. The bag and its clubs
       are measured in their own space and posed here exactly as `put` poses
       them. Measured on every call, not kept: which clubs stand in the bag
       changes from hole to hole. `risen` asks for the box of the bag once it
       has come up to speak (`eyeTick`): the speech bubble is placed before the
       bag starts to rise, and stood on the driver when it arrived. */
    var _corner = null, _pose = null, _inv = null, _m = null;
    function screenBox(camera, aspect, risen) {
        if (!B.ready || B.expanded || B.open01 > 0.01) return null;
        if (!_pose) {
            _corner = new THREE.Vector3();
            _pose = new THREE.Object3D();
            _inv = new THREE.Matrix4();
            _m = new THREE.Matrix4();
        }
        var at = bagSpot(camera, aspect, risen);
        _pose.position.set(at.x, at.y, at.z);
        _pose.quaternion.set(0, 0, 0, 1);
        _pose.rotateY(TWIST * B.side);
        _pose.rotateX(0.1);
        _pose.scale.setScalar(BAG_SCALE);
        _pose.updateMatrix();
        var t = Math.tan((camera.fov || 52) * Math.PI / 360);
        var x0 = 1, x1 = -1, y0 = 1, y1 = -1;
        /* Each mesh's own box, projected one at a time: one box round the
           lot, turned off-axis by the bag's twist, was nearly twice as wide
           on the screen as the bag. Meshes only — the rig also carries a
           sprite, a quad turned to the camera whose box says nothing about
           where the bag is. The invisible hit boxes count, on purpose: they
           reach a little past the drawn bag, which is the room anything else
           should leave it. A tap is judged tighter (`onShutBag`). */
        [B.rig, B.clubRig].forEach(function (rig) {
            rig.updateMatrixWorld(true);
            _inv.copy(rig.matrixWorld).invert();
            rig.traverseVisible(function (o) {
                if (!o.isMesh || !o.geometry || o.name === 'club-fused') return;   // its parts are here too
                if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
                var g = o.geometry.boundingBox;
                // An empty geometry boxes to NaN, and one NaN poisons the rest.
                if (!isFinite(g.min.x + g.min.y + g.min.z + g.max.x + g.max.y + g.max.z)) return;
                _m.multiplyMatrices(_pose.matrix, _m.multiplyMatrices(_inv, o.matrixWorld));
                for (var i = 0; i < 8; i++) {
                    _corner.set(i & 1 ? g.max.x : g.min.x,
                                i & 2 ? g.max.y : g.min.y,
                                i & 4 ? g.max.z : g.min.z).applyMatrix4(_m);
                    if (_corner.z > -0.01) continue;
                    var nx = _corner.x / (-_corner.z * t * aspect), ny = _corner.y / (-_corner.z * t);
                    x0 = Math.min(x0, nx); x1 = Math.max(x1, nx);
                    y0 = Math.min(y0, ny); y1 = Math.max(y1, ny);
                }
            });
        });
        if (x1 < x0 || y1 < y0) return null;
        var c = function (v) { return Math.max(0, Math.min(1, v)); };
        return { left: c((x0 + 1) / 2), right: c((x1 + 1) / 2), top: c((1 - y1) / 2), bottom: c((1 - y0) / 2) };
    }

    /* The bag is furniture on the glass, so nothing on the course may cover
       it. It hangs in the scene in front of the eye, though, and with the
       camera low and nearly level (a chip on Home Turf) that spot is under
       the turf at any distance: it was first pulled towards the eye, then
       hidden, and the coach's bubble pointed at bare grass (the owner,
       2026-12-21: "The bag is not showing"). So everything on the two rigs is
       drawn into the front hundredth of the depth range, ahead of all the
       ground the near plane does not cut away, and still sorts against
       itself. A tenth was not enough: a flat view brings the turf right up to
       the near plane, and a strip of it lay across the clubs (`cornerDepth`
       narrows it again on Home Turf, where the eye is lowest). The shading
       pass (postfx.js SSAO, an override material) reads depths as distances,
       so it keeps the real ones. */
    var FRONT = 0.01;
    function frontOn(renderer, scene) {
        if (!scene || !scene.overrideMaterial) renderer.getContext().depthRange(0, FRONT * (B.cornerDepth || 1));
    }
    function frontOff(renderer) { renderer.getContext().depthRange(0, 1); }
    function inFront(root) {
        root.traverse(function (o) { o.onBeforeRender = frontOn; o.onAfterRender = frontOff; });
    }

    function put(rig, camera, x, y, z, scale, twistY, twistX) {
        _off.set(x, y, z);
        _off.applyQuaternion(camera.quaternion);
        rig.position.copy(camera.position).add(_off);
        rig.quaternion.copy(camera.quaternion);
        rig.rotateY(twistY);
        rig.rotateX(twistX);
        rig.scale.setScalar(scale);
    }

    /* A shut bag is a still object. It rides in camera space so it still has
       to be *placed* every frame — the lens opens as the ball speeds up, and a
       phone can be turned over mid-round — but once the clubs have eased back
       into it there is nothing left to ease: the closed spin is multiplied by
       open01, which is zero, and every club is already where it is going. So
       the loop below stops running until something asks it to start again, and
       what can ask is exactly four things (below). Four traverses of four club
       models a frame is not much; it is also not nothing, and it was buying
       precisely no change on screen. */
    /* Off screen for the length of something that is not the game — the intro
       flyover is the only caller. Both rigs, because the bag and the clubs in
       it are two groups hung off the scene rather than one: they are placed
       from the camera every frame and would otherwise ride along on a shot
       that is meant to look like nobody is holding anything. */
    function setVisible(on) {
        if (!B.ready) return;
        on = !!on;
        if (B.rig && B.rig.visible === on) return;
        if (B.rig) B.rig.visible = on;
        if (B.clubRig) B.clubRig.visible = on;
        lightRig();
    }

    function bagLights() {
        return [B.corner, B.lamp, B.fill, B.rim, B.spot, B.amb].filter(Boolean);
    }

    /* What every light of the bag's is giving this frame. The four lamps
       brighten as the row opens — in the bag the clubs are a corner ornament
       and should sit in the scene's own light, out in the row they are the
       thing being read and get the full studio — and go out with the bag
       when it is put away. `B.pass` is the picker's split draw (`lightPass`):
       0 while the course is drawn alone, 1 otherwise. */
    function lightRig() {
        var k = B.open01, pass = B.pass === 0 ? 0 : 1;
        var on = (B.rig && !B.rig.visible ? 0 : 1) * pass;
        if (B.corner) B.corner.intensity = CORNER * on;
        if (B.lamp) B.lamp.intensity = (0.30 + 1.35 * k) * on;
        if (B.fill) B.fill.intensity = (0.12 + 0.38 * k) * on;
        if (B.rim) B.rim.intensity = (0.14 + 0.45 * k) * on;
        if (B.spot) B.spot.intensity = SPOT * k * pass * (1 + 0.45 * inspectBlend() + 0.5 * Math.min(1, INS.flash));
        if (B.amb) B.amb.intensity = AMB * k * pass;
    }

    /* The picker's backdrop draws the frame in two passes (postfx.js
       `backdrop`): the course alone, then the bag alone over the blur of it.
       Each is lit by its own lights only — which used to be done by layer,
       and is done here by strength, so the light count never changes. `on`
       is whether the bag's lights are lit for the pass about to be drawn. */
    function lightPass(on) {
        B.pass = on ? 1 : 0;
        lightRig();
    }

    // The lift handle stands at the back whichever corner the bag is seen from.
    function turnHandle() {
        if (B.handle) B.handle.rotation.y = B.side > 0 ? Math.PI : 0;
    }

    /* Which corner the shut bag stands in: the left, or the right when the
       swing pad has gone to the left (game.js `placeLane`; the owner,
       v1.215.0: "switch side for the bag if you switch the place for the
       finger touch area"). Mirrored, not moved: it turns to face the middle
       from whichever corner, and its lamp goes round to the inside with it. */
    function setSide(side) {
        side = side > 0 ? 1 : -1;
        if (side === B.side) return false;
        B.side = side;
        turnHandle();
        live().forEach(function (c, i, row) { c.spot.closed = closedSpot(i, row.length); });
        if (B.corner) B.corner.position.x = -0.6 * side;
        B.settled = false;
        return true;
    }

    /* ── a still club is one draw ──────────────────────────────────────

       A club is eight or nine meshes, each with a material of its own so the
       picker can light it alone. Shut in the bag that was some fifty draws a
       frame, on every hole, for a hundred pixels in a corner, and the club at
       the ball another ten, twice (the golfer's shade draws it too). So the
       plain painted and metal parts are copied into one mesh, with colour,
       roughness, metalness and share of the room written per vertex: the same
       pixels. Anything with a picture on it or a finish's pattern (`clubFx`)
       stays as it was.

       The originals are hidden by their layers, never by `visible`, which the
       stubs and `shownAll` read. */
    var _fuseMats = {}, _painted = 0;
    // Which parts can share a mesh: the same pictures, seen from the same sides.
    function fuseKey(m) {
        return [m.map, m.bumpMap, m.roughnessMap].map(function (t) { return t ? t.uuid : ''; })
            .concat(m.bumpMap ? m.bumpScale : 0, m.side).join();
    }
    function fuseMat(like) {
        var key = fuseKey(like);
        if (_fuseMats[key]) return _fuseMats[key];
        var m = _fuseMats[key] = new THREE.MeshStandardMaterial({
            vertexColors: true, roughness: 1, metalness: 1, envMap: studioRadiance(), envMapIntensity: 1, side: like.side,
            map: like.map, bumpMap: like.bumpMap, bumpScale: like.bumpScale, roughnessMap: like.roughnessMap
        });
        m.onBeforeCompile = function (sh) {
            var CH = THREE.ShaderChunk;
            sh.vertexShader = 'attribute vec3 aFinish;\nvarying vec3 vFinish;\n' +
                sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n\tvFinish = aFinish;');
            sh.fragmentShader = 'varying vec3 vFinish;\n' + sh.fragmentShader
                .replace('#include <envmap_physical_pars_fragment>',
                    CH.envmap_physical_pars_fragment.replace(/envMapIntensity/g, 'vFinish.z'))
                .replace('#include <roughnessmap_fragment>', CH.roughnessmap_fragment.replace('= roughness;', '= vFinish.x;'))
                .replace('#include <metalnessmap_fragment>', CH.metalnessmap_fragment.replace('= metalness;', '= vFinish.y;'));
        };
        m.customProgramCacheKey = function () { return 'club-fused-1'; };
        return m;
    }
    function fusible(o) {
        var m = o.material;
        if (!o.isMesh || !m || m.type !== 'MeshStandardMaterial' || !o.layers.mask) return false;
        if (m.normalMap || m.metalnessMap || m.alphaMap || m.emissiveMap || m.vertexColors || m.transparent || m.flatShading ||
            m.envMap !== studioRadiance()) return false;
        if (m.emissiveIntensity && m.emissive.getHex()) return false;
        if (m.onBeforeCompile !== THREE.Material.prototype.onBeforeCompile && m.customProgramCacheKey()) return false;
        var a = o.geometry.attributes;
        return !!(a.position && a.normal && (a.uv || !(m.map || m.bumpMap || m.roughnessMap)));
    }
    // Everything fusible that shows under `roots`, as a mesh or a few in `into`'s own frame.
    var _fv = new THREE.Vector3(), _fn = new THREE.Matrix3(), _fm = new THREE.Matrix4(), _fi = new THREE.Matrix4();
    function fuse(roots, into) {
        var lots = {}, f = { meshes: [], parts: [], mask: 0, on: false };
        function walk(o) {
            if (!o.visible) return;
            if (fusible(o)) { var key = fuseKey(o.material); (lots[key] || (lots[key] = [])).push(o); }
            o.children.forEach(walk);
        }
        roots.forEach(walk);
        into.updateMatrixWorld(true);
        _fi.copy(into.matrixWorld).invert();
        Object.keys(lots).forEach(function (key) {
            var parts = lots[key], a = parts[0];
            if (parts.length < 2) return;
            var mesh = new THREE.Mesh(fusedGeo(parts), fuseMat(a.material));
            mesh.name = 'club-fused';
            mesh.layers.mask = f.mask = a.layers.mask;
            mesh.castShadow = a.castShadow; mesh.receiveShadow = a.receiveShadow;
            mesh.onBeforeRender = a.onBeforeRender; mesh.onAfterRender = a.onAfterRender;
            into.add(mesh);
            f.meshes.push(mesh);
            f.parts = f.parts.concat(parts);
        });
        fuseShow(f, true);
        return f;
    }
    function fusedGeo(parts) {
        var verts = 0, idx = 0, at = 0, ia = 0;
        parts.forEach(function (o) {
            verts += o.geometry.attributes.position.count;
            idx += (o.geometry.index || o.geometry.attributes.position).count;
        });
        var P3 = new Float32Array(verts * 3), N3 = new Float32Array(verts * 3), C3 = new Float32Array(verts * 3);
        var F3 = new Float32Array(verts * 3), U2 = new Float32Array(verts * 2);
        var I = verts > 65535 ? new Uint32Array(idx) : new Uint16Array(idx);
        parts.forEach(function (o) {
            var g = o.geometry, p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv, m = o.material, k, j;
            _fm.multiplyMatrices(_fi, o.matrixWorld);
            _fn.getNormalMatrix(_fm);
            for (k = 0; k < p.count; k++) {
                j = (at + k) * 3;
                _fv.fromBufferAttribute(p, k).applyMatrix4(_fm).toArray(P3, j);
                _fv.fromBufferAttribute(n, k).applyMatrix3(_fn).normalize().toArray(N3, j);
                m.color.toArray(C3, j);
                F3[j] = m.roughness; F3[j + 1] = m.metalness; F3[j + 2] = m.envMapIntensity;
                if (uv) { U2[(at + k) * 2] = uv.getX(k); U2[(at + k) * 2 + 1] = uv.getY(k); }
            }
            // A mirrored part (a right-hander's head) turns its triangles inside out.
            var flip = _fm.determinant() < 0, cnt = (g.index || p).count;
            for (k = 0; k < cnt; k++) {
                j = flip ? k - k % 3 + 2 - k % 3 : k;
                I[ia++] = (g.index ? g.index.getX(j) : j) + at;
            }
            at += p.count;
        });
        var geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(P3, 3));
        geo.setAttribute('normal', new THREE.BufferAttribute(N3, 3));
        geo.setAttribute('uv', new THREE.BufferAttribute(U2, 2));
        geo.setAttribute('color', new THREE.BufferAttribute(C3, 3));
        geo.setAttribute('aFinish', new THREE.BufferAttribute(F3, 3));
        geo.setIndex(new THREE.BufferAttribute(I, 1));
        return geo;
    }
    /* A material for each look there is, in the scene from the start and never
       shown, so a hole compiles them behind the loading screen (render.js,
       warmPrograms) and not when the bag first settles. */
    function fuseWarm() {
        var had = {}, none = new THREE.BufferGeometry();
        none.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3));
        B.clubRig.traverse(function (o) {
            if (!fusible(o)) return;
            var m = fuseMat(o.material);
            had[m.uuid] = m;
        });
        Object.keys(had).forEach(function (k) {
            var o = new THREE.Mesh(none, had[k]);
            o.name = 'club-fused';
            o.visible = false;
            B.clubRig.add(o);
        });
    }
    function fuseShow(f, on) {
        if (f.on === on) return;
        f.on = on;
        f.meshes.forEach(function (m) { m.visible = on; });
        f.parts.forEach(function (o) { o.layers.mask = on ? 0 : f.mask; });
    }
    function unfuse(f) {
        if (!f) return null;
        fuseShow(f, false);
        f.meshes.forEach(function (m) { if (m.parent) m.parent.remove(m); m.geometry.dispose(); });
        return null;
    }
    // The shut bag's, kept while the same clubs stand in it the same way.
    function fuseBag() {
        var on = B.clubs.filter(function (c) { return c.on && c.group.visible; });
        var key = [_painted, B.side, lefty].concat(on.map(function (c) { return c.id; })).join();
        if (B.fused && B.fusedKey === key) { fuseShow(B.fused, true); return; }
        unfuse(B.fused);
        B.fusedKey = key;
        B.fused = fuse(on.map(function (c) { return c.group; }), B.clubRig);
    }
    function partBag() { if (B.fused) fuseShow(B.fused, false); }

    // A carrier of lights, kept on the rig it lights.
    function follow(lights, rig) {
        lights.position.copy(rig.position);
        lights.quaternion.copy(rig.quaternion);
        lights.scale.copy(rig.scale);
    }

    function update(dt, camera, aspect, real) {
        if (!B.ready) return;
        // The real-course seat is closer to everything, so the shut bag and
        // its lamps come in with it, at the same size on screen.
        B.cornerDepth = real ? 0.2 : 1;
        glowTick(dt);
        eyeTick(dt);
        fineShells(B.expanded || B.open01 > 0.002);
        placeCaddie(dt, camera, aspect);
        if (B.settled && !B.expanded) { place(camera, aspect); return; }
        partBag();

        var moved = 0;
        function ease1(now, to, k) {
            var d = (to - now) * k;
            if (Math.abs(d) > moved) moved = Math.abs(d);
            return now + d;
        }

        dt = Math.max(0, Math.min(0.25, dt || 0));
        var ease = 1 - Math.pow(0.0008, dt);      // ~0.25s to settle
        tickInspect(dt);
        var ik = inspectBlend();
        B.open01 += ((B.expanded ? 1 : 0) - B.open01) * ease;
        if (B.open01 < 0.001) B.open01 = 0;
        place(camera, aspect);
        if (B.haze) B.haze.material.opacity = 0.3 * (1 - B.open01);
        // The rig brightens as it opens (lightRig).
        lightRig();
        B.clubs.forEach(function (c) {
            // A club that is not in this hole's bag is not on screen and has
            // no slot in the arrangement to be moved towards.
            if (!c.on || !c.spot.open) return;
            var chosen = c.id === B.selected;
            c.group.visible = !inHand(c);
            var to = B.expanded ? c.spot.open : restSpot(c);
            var under = B.expanded && B.hover === c.id;
            // Kept small: at the zoom the open row uses, a tenth of a unit is
            // a fifth of the screen and the club in hand floats away from the
            // others instead of standing a little proud of them.
            /* The club under the pointer stands up as well as the one in
               hand, and further, because a hover has to answer *before* the
               click: the row is five near-identical silhouettes and the one
               thing a player wants to know while moving across them is which
               one they are about to take. */
            /* Shut, the club in hand is not drawn in the bag at all (see
               `inHand`), so there is nothing to lift. */
            var lift = under ? 0.042 : (chosen && B.expanded ? 0.022 : 0);
            var glow = chosen ? 1 : (under ? 0.62 : 0);

            c.now.x = ease1(c.now.x, to.x, ease);
            c.now.y = ease1(c.now.y, to.y, ease);
            c.now.z = ease1(c.now.z, to.z, ease);
            c.now.rz = ease1(c.now.rz, to.rz, ease);
            c.now.rx = ease1(c.now.rx, to.rx, ease);
            c.now.ry = ease1(c.now.ry, to.ry, ease);
            /* No size bump for the club in hand. The open row is aligned on
               the *heads*, and scaling a club scales its length, so a 1.08
               bump lifted the driver's head four times further than the lift
               itself did — invisible in the bag, a hundred pixels out of line
               in the picker. It is marked by the glow and the panel instead. */
            c.now.scale = ease1(c.now.scale, to.scale, ease);
            c.now.lift = ease1(c.now.lift, lift, ease);
            c.now.glow = ease1(c.now.glow, glow, ease);

            c.group.position.set(c.now.x, c.now.y + c.now.lift, c.now.z);
            /* The clubs stand at OPEN_YAW and hold still in the row — a card
               is not worth reading while it orbits past — with one exception:
               the club under the pointer turns gently on its own axis, which
               is the only way to inspect the face and loft from every side.
               Kept to a calm showcase rate (~16°/s) and tracked per club so
               hovering never causes an accumulated spin jump. Unhovering
               eases the club back to OPEN_YAW via the shortest route. */
            if (under) {
                c.now.spin += dt * 0.28;
                if (c.now.spin > Math.PI) c.now.spin -= 2 * Math.PI;
                else if (c.now.spin < -Math.PI) c.now.spin += 2 * Math.PI;
            } else if (c.now.spin !== 0) {
                c.now.spin = ease1(c.now.spin, 0, ease);
                if (Math.abs(c.now.spin) < 0.001) c.now.spin = 0;
            }
            var turn = c.now.ry + B.open01 * c.now.spin;
            c.group.rotation.set(c.now.rx, turn, c.now.rz);
            c.group.scale.setScalar(c.now.scale);
            // …and whatever hangs beside the head rather than on it stays put
            // while it turns. See `pivot` in buildClub.
            if (c.pivot) c.pivot.rotation.y = -turn;

            /* The inspect show (above): the club being shown takes the
               show's pose, and the rest of the row sinks out from under it. */
            var shown = ik > 0 && c.id === INS.id;
            if (shown) poseInspect(c, ik);
            else if (ik > 0) {
                c.group.position.y -= 0.9 * ik;
                c.group.scale.multiplyScalar(1 - 0.3 * ik);
            }

            // The club in hand catches a light of its own. Every club owns its
            // materials, so this stays on the one club it is meant for.
            /* Gentle. A driver crown is nearly black, and any more than
               this floods it pale blue — the club in hand ends up the one you
               can see least of. */
            /* And only while the row is out. Shut, the club in hand is at
               the ball rather than in the bag (`inHand`); and lit in the
               bag it was a lamp on the one club with nothing behind it,
               which bloom turned into a white blob with a coloured ring. */
            /* Every head in the open row carries a little of it, so the
               row reads as lit clubs rather than one lit club and eight
               silhouettes (the owner, v1.413.4: "the clubs should be lit up
               as well"). */
            var e = (0.05 + 0.08 * c.now.glow) * B.open01 + (shown ? 0.16 * Math.min(1, INS.flash) * ik : 0);
            c.group.traverse(function (o) {
                if (o.material && o.material.emissive) o.material.emissive.setRGB(e * 0.45, e * 0.7, e);
            });
            // The halo does the rest, and it is the half that shows on a dark
            // crown. Only while the row is open: a coloured glow behind a club
            // standing in a shut bag is a light source nothing in the corner
            // of the screen explains.
            if (c.halo) {
                /* Dimmer than it was, because the metal behind it is not the
                   flat grey it was drawn against: a polished head already
                   carries its own highlight, and a halo bright enough to
                   mark a slate blade blooms straight over a chrome one. */
                c.halo.material.opacity = 0.36 * c.now.glow * B.open01 * (1 - ik);
                c.halo.visible = c.halo.material.opacity > 0.01;
            }

            // The full write-up still lives in the panel above (game.js,
            // where it can be read by a screen reader); this is the fast
            // version, floating right over the club it belongs to, all four
            // up together the moment the row is open so every club can be
            // compared at a glance rather than one at a time.
            if (c.label) {
                c.now.labelOp = ease1(c.now.labelOp, B.expanded && !INS.on ? 1 : 0, ease);
                c.label.material.opacity = c.now.labelOp;
                c.label.visible = c.now.labelOp > 0.01;
                faceLabel(c.label, chosen);
                /* And the cards that are neither in hand nor under the
                   pointer stand back. Five cards at the same weight is five
                   things asking to be read at once; a card at three quarters
                   is still legible and is plainly not the one being talked
                   about. */
                c.label.material.color.setScalar(0.72 + 0.28 * c.now.glow);
            }
        });

        // Shut, and nothing moved worth a pixel: stop until something changes.
        B.settled = !B.expanded && B.open01 === 0 && moved < 1e-5;
        if (B.settled) fuseBag();
    }

    /* ── inspect ───────────────────────────────────────────────────────

       The owner (v1.376.0): "add a inspect club … over the top cool
       animations for the club, similar to battlefield and call of duty have
       inspect weapon animations". So: with the row open, one club leaves it
       and is shown off for eight or nine seconds while the others sink out of
       the way — drawn with a spin, tossed end over end and caught, brought
       up to the lens with its face tilted into the light, twirled like a
       baton, and stood in a hero pose before it goes back in the row.

       It is all choreography on the club that is already in the row: no new
       model, no new light (the count must never change — README), and the
       sparks and the glint are sprites, the one kind of material the row
       already draws (the halo, the cards), so nothing new is compiled the
       first time a club is inspected.

       The pose is written as tracks of keys against time, in the club rig's
       own frame, about a point on the shaft (`d` below the top of the head)
       that slides between the head — for the close-up, which turns the head
       in place — and the middle of the club, which is where a toss and a
       twirl turn it. It is blended in from the club's place in the row and
       back out to it, so starting or skipping one never jumps. */
    var INS = {
        id: null, t: 0, on: false,
        r: null,           // the routine playing (ROUTINES)
        beat: 0,           // the next of its beats to fire
        flash: 0,          // the glint, 1 the moment it fires
        jolt: 0,           // the catch, in seconds since
        sparks: [], star: null, onBeat: null
    };
    var INS_IN = 0.5, INS_OUT = 0.7;
    var TAU = Math.PI * 2;

    /* Keys: [time, value, ease into it]. Ease 's' is smoothstep, 'o' eases
       out (fast then settling), 'i' eases in, 'b' overshoots and comes back
       (a catch), 'l' is linear. */
    function easeK(u, e) {
        if (e === 'o') return 1 - Math.pow(1 - u, 3);
        if (e === 'i') return u * u * u;
        if (e === 'l') return u;
        if (e === 'b') { var s = 1.9; u -= 1; return u * u * ((s + 1) * u + s) + 1; }
        return u * u * (3 - 2 * u);
    }
    function trk(keys, t) {
        if (t <= keys[0][0]) return keys[0][1];
        for (var i = 0; i < keys.length - 1; i++) {
            var a = keys[i], b = keys[i + 1];
            if (t < b[0]) return a[1] + (b[1] - a[1]) * easeK((t - a[0]) / (b[0] - a[0]), b[2]);
        }
        return keys[keys.length - 1][1];
    }

    /* Four routines, one to each kind of club (the owner, v1.391.0:
       "different animations for different clubs, and more slow close ups
       as well. Not only spin and flips"). Each is mostly slow close-ups —
       the head brought up to the lens and turned under the light — with one
       flourish of its own between them:

         woods   — the showroom: the face, the crown, the sole, one whip.
         irons   — the blade check: sighted down its length like a barrel,
                   the grooves raked by the light, the loft in profile, one
                   toss, the back of the blade.
         wedges  — the face laid open: rolled open until the bounce shows,
                   one baton turn, a slow ride up the shaft to the head.
         putters — reading the line: hung by the grip as a plumb bob and
                   swung like a stroke, the top line from above, a slow
                   turntable.

       Spin offsets are added to OPEN_YAW: SQUARE squares the face to the lens,
       PROF stands it side on (the loft in profile), BACK shows the back.
       A positive flip tips the head toward the lens (the crown, or a top
       line), a negative one away (the sole). Every routine starts and ends
       anywhere it likes: it is blended in from the row and back out to it. */
    var SQUARE = -Math.PI / 2 - OPEN_YAW, PROF = -OPEN_YAW, BACK = SQUARE + Math.PI;
    var ROUTINES = {
        woods: {
            dur: 8.8,
            tr: {
                spin: [[0, 0], [0.8, SQUARE, 's'], [2.6, SQUARE + 0.15, 's'], [4.4, SQUARE + 0.9, 's'],
                       [5.9, SQUARE - 0.3, 's'], [6.7, SQUARE - 0.3 + TAU, 'o'], [8.8, SQUARE - 0.1 + TAU, 's']],
                flip: [[0, 0], [2.6, 0], [3.3, 1.05, 's'], [4.4, 0.95, 's'], [5.1, -0.95, 's'],
                       [5.9, -0.85, 's'], [6.6, 0, 's']],
                tilt: [[0, 0], [0.8, 0.18, 's'], [2.6, -0.12, 's'], [5.9, 0.1, 's'], [6.9, 0.36, 's'], [8.8, 0.3, 's']],
                yaw: [[0, 0], [0.8, 0.4, 's'], [2.6, -0.4, 's'], [3.0, 0, 's'], [6.9, 0], [8.8, -0.25, 's']],
                pivot: [[0, 0.1], [0.9, 0.05, 's'], [5.9, 0.05], [6.3, 0.3, 's'], [6.9, 0.12, 's']],
                x: [[0, 0], [6.9, 0], [7.4, 0.1, 's']],
                y: [[0, -0.1], [0.9, -0.05, 's'], [5.9, -0.08, 's'], [6.9, -0.18, 's'], [8.8, -0.12, 's']],
                z: [[0, 0.04], [0.8, 0.12, 's'], [1.5, 0.56, 's'], [2.6, 0.5, 'l'], [3.3, 0.46, 's'],
                    [5.9, 0.46], [6.5, 0.04, 's'], [7.2, 0.14, 's']],
                scale: [[0, 0.8], [0.8, 0.86, 'o'], [5.9, 0.86], [6.9, 0.84, 's']]
            },
            beats: [[0.05, 'draw'], [1.7, 'glint', { flash: 1.1 }], [3.4, 'glint', { flash: 1 }],
                    [5.2, 'glint', { flash: 0.9 }], [6.0, 'twirl'], [6.7, 'catch', { sparks: 20, jolt: 1, flash: 1.3 }],
                    [7.2, 'hero']]
        },
        irons: {
            dur: 9.2,
            tr: {
                spin: [[0, 0], [0.7, 0.4, 's'], [1.9, 0.6, 's'], [2.4, SQUARE, 's'], [3.9, SQUARE + 0.1, 's'],
                       [4.5, PROF - 0.5, 's'], [5.4, PROF - 0.25, 's'], [6.3, PROF - 0.25 + TAU * 0.5, 's'],
                       [6.8, BACK, 's'], [8.0, BACK + 0.35, 's'], [9.2, BACK + 0.35]],
                flip: [[0, 0], [5.4, 0], [6.3, -TAU, 's'], [6.5, -TAU + 0.12, 'o'], [8.0, -TAU + 0.18, 's'], [8.4, -TAU, 's']],
                // Laid flat across the screen to sight down it, then rocked
                // under the light so it rakes the grooves.
                tilt: [[0, 0], [0.7, Math.PI / 2, 's'], [1.9, Math.PI / 2 + 0.08, 'l'], [2.4, 0.2, 's'],
                       [3.0, -0.18, 's'], [3.6, 0.22, 's'], [4.1, 0, 's'], [6.6, 0], [8.0, 0.1, 's'], [8.6, 0.34, 's']],
                yaw: [[0, 0], [0.7, -0.5, 's'], [1.9, 0.25, 's'], [2.4, 0, 's'], [4.5, 0.2, 's'], [5.4, -0.2, 's'], [5.7, 0, 's'],
                      [6.8, -0.4, 's'], [8.0, 0.35, 's'], [8.4, 0, 's']],
                pivot: [[0, 0.1], [0.7, 0.45, 's'], [1.9, 0.45], [2.4, 0.04, 's'], [5.4, 0.04], [5.6, 0.5, 's'],
                        [6.3, 0.5], [6.6, 0.05, 's'], [8.2, 0.05], [8.6, 0.12, 's']],
                x: [[0, 0], [0.7, 0.3, 's'], [1.9, -0.25, 'l'], [2.4, 0, 's'], [8.4, 0], [8.7, 0.1, 's']],
                y: [[0, -0.1], [0.7, 0.1, 's'], [1.9, 0.1], [2.4, -0.05, 's'], [3.9, -0.05], [4.5, -0.14, 's'],
                    [5.4, -0.14], [5.6, -0.05, 's'], [6.0, 0.4, 'o'],
                    [6.3, -0.06, 'i'], [8.4, -0.08], [8.8, -0.18, 's']],
                z: [[0, 0.04], [0.7, 0.3, 's'], [1.9, 0.36, 'l'], [2.6, 0.6, 's'], [3.9, 0.54, 'l'], [4.5, 0.46, 's'],
                    [5.4, 0.44], [5.7, 0.04, 's'], [6.3, 0.04], [6.9, 0.52, 's'], [8.2, 0.48], [8.7, 0.12, 's']],
                scale: [[0, 0.8], [0.7, 0.84, 's'], [9.2, 0.84]]
            },
            beats: [[0.05, 'draw'], [1.2, 'glint', { flash: 0.8 }], [2.9, 'glint', { flash: 1.1 }],
                    [4.6, 'glint', { flash: 0.9 }], [5.6, 'toss'], [6.3, 'catch', { sparks: 16, jolt: 1, flash: 1.1 }],
                    [7.4, 'glint', { flash: 1 }], [8.6, 'hero']]
        },
        wedges: {
            dur: 9.0,
            tr: {
                // Rolled open a little at a time until the sole is facing out.
                spin: [[0, 0], [0.8, SQUARE, 's'], [2.8, SQUARE + 0.3, 's'], [4.6, SQUARE + 1.2, 's'], [5.2, SQUARE + 0.6, 's'],
                       [6.2, SQUARE + 0.6], [8.0, SQUARE - 0.2, 's'], [9.0, SQUARE - 0.4, 's']],
                flip: [[0, 0], [0.8, -0.28, 's'], [2.8, -0.42, 's'], [4.6, -1.0, 's'], [5.2, 0, 's'], [6.2, 0],
                       [7.0, 0.3, 's'], [8.0, 0.2, 's'], [8.5, 0, 's']],
                // One turn of the baton in the plane of the screen.
                tilt: [[0, 0], [0.8, -0.1, 's'], [4.6, 0.1, 's'], [5.2, 0, 's'], [6.2, TAU, 's'], [8.0, TAU + 0.1, 's'],
                       [8.5, TAU + 0.34, 's']],
                yaw: [[0, 0], [0.8, -0.3, 's'], [2.8, 0.3, 's'], [4.6, -0.2, 's'], [5.2, 0, 's'], [8.0, 0.25, 's'], [9.0, 0, 's']],
                // The ride up the shaft: the point it turns about slides from
                // the ferrule to the head while it stays close to the lens.
                pivot: [[0, 0.1], [0.8, 0.05, 's'], [4.6, 0.05], [5.2, 0.5, 's'], [6.2, 0.5], [6.6, 0.4, 's'],
                        [8.0, 0.04, 's'], [8.5, 0.12, 's']],
                x: [[0, 0], [6.2, 0], [6.7, 0.2, 's'], [8.0, 0.1, 's'], [8.5, 0.1, 's']],
                y: [[0, -0.1], [0.8, -0.04, 's'], [4.6, -0.08, 's'], [5.2, 0, 's'], [6.2, 0], [6.7, -0.42, 's'],
                    [8.0, -0.2, 's'], [8.6, -0.18, 's']],
                z: [[0, 0.04], [0.8, 0.2, 's'], [1.6, 0.58, 's'], [4.6, 0.5, 'l'], [5.1, 0.02, 's'], [6.2, 0.02],
                    [6.7, 0.5, 's'], [8.0, 0.56, 'l'], [8.6, 0.12, 's']],
                scale: [[0, 0.8], [0.8, 0.86, 's'], [4.8, 0.86], [5.2, 0.72, 's'], [6.2, 0.72], [6.6, 0.86, 's']]
            },
            beats: [[0.05, 'draw'], [1.8, 'glint', { flash: 1 }], [3.6, 'glint', { flash: 0.9 }], [5.2, 'twirl'],
                    [6.2, 'catch', { sparks: 18, jolt: 1, flash: 1.2 }], [7.6, 'glint', { flash: 1.1 }], [8.5, 'hero']]
        },
        putters: {
            dur: 9.4,
            tr: {
                spin: [[0, 0], [0.9, SQUARE, 's'], [3.4, SQUARE], [4.2, SQUARE + 0.2, 's'], [5.8, SQUARE - 0.1, 's'],
                       [8.0, SQUARE - 0.1 + TAU, 's'], [9.4, SQUARE + TAU, 's']],
                flip: [[0, 0], [3.6, 0], [4.3, 1.15, 's'], [5.6, 1.05, 's'], [6.1, 0, 's']],
                // Hung head down from the grip, and swung like a stroke.
                tilt: [[0, 0], [0.9, Math.PI, 's'], [1.5, Math.PI + 0.16, 's'], [2.1, Math.PI - 0.16, 's'],
                       [2.7, Math.PI + 0.14, 's'], [3.2, Math.PI, 's'], [3.9, TAU, 's'], [8.0, TAU], [8.6, TAU + 0.3, 's']],
                yaw: [[0, 0], [3.9, 0], [4.3, -0.35, 's'], [5.6, 0.35, 's'], [6.0, 0, 's']],
                pivot: [[0, 0.1], [0.9, 0.9, 's'], [3.2, 0.9], [3.9, 0.05, 's'], [8.0, 0.05], [8.5, 0.12, 's']],
                x: [[0, 0], [8.0, 0], [8.5, 0.1, 's']],
                y: [[0, -0.1], [0.9, 0.66, 's'], [3.2, 0.66], [3.9, -0.04, 's'], [8.0, -0.06], [8.6, -0.18, 's']],
                z: [[0, 0.04], [0.9, 0.08, 's'], [3.2, 0.1], [3.9, 0.3, 's'], [4.5, 0.58, 's'], [5.6, 0.54, 'l'],
                    [6.2, 0.48, 's'], [8.0, 0.44], [8.6, 0.12, 's']],
                scale: [[0, 0.8], [0.9, 0.7, 's'], [3.2, 0.7], [3.9, 0.86, 's']]
            },
            beats: [[0.05, 'draw'], [1.5, 'tap'], [2.1, 'tap'], [2.7, 'tap'], [4.6, 'glint', { flash: 1.1 }],
                    [6.4, 'glint', { flash: 0.9 }], [7.9, 'glint', { flash: 1 }], [8.6, 'hero', { sparks: 14 }]]
        }
    };
    var FAMILY = {
        driver: 'woods', wood3: 'woods',
        iron5: 'irons', iron: 'irons', iron9: 'irons', checker: 'irons',
        pitch: 'wedges', chipper: 'wedges', wedge: 'wedges', lob: 'wedges',
        putter: 'putters', mallet: 'putters'
    };
    // Unknown ids (a club added later) get a routine by loft.
    function routineFor(club) {
        var f = FAMILY[club.id];
        if (!f) {
            var deg = (club.loft || 0) * 180 / Math.PI;
            f = deg < 8 ? 'putters' : deg < 18 ? 'woods' : deg < 40 ? 'irons' : 'wedges';
        }
        return ROUTINES[f];
    }

    function starTexture() {
        var cv = document.createElement('canvas');
        cv.width = cv.height = 128;
        var g = G3.paper(cv);
        var grd = g.createRadialGradient(64, 64, 1, 64, 64, 30);
        grd.addColorStop(0, 'rgba(255, 255, 255, 1)');
        grd.addColorStop(0.35, 'rgba(255, 246, 214, 0.55)');
        grd.addColorStop(1, 'rgba(255, 240, 200, 0)');
        g.fillStyle = grd;
        g.fillRect(0, 0, 128, 128);
        // Four rays, thin and long: a star off polished steel.
        g.globalCompositeOperation = 'lighter';
        [[0, 1], [1, 0]].forEach(function (d) {
            var lg = g.createLinearGradient(64 - 62 * d[0], 64 - 62 * d[1], 64 + 62 * d[0], 64 + 62 * d[1]);
            lg.addColorStop(0, 'rgba(255, 250, 230, 0)');
            lg.addColorStop(0.5, 'rgba(255, 250, 230, 0.95)');
            lg.addColorStop(1, 'rgba(255, 250, 230, 0)');
            g.fillStyle = lg;
            if (d[0]) g.fillRect(2, 62, 124, 4); else g.fillRect(62, 2, 4, 124);
        });
        return srgbCanvas(cv);
    }

    // The sprites, made once with the row and kept hidden until used.
    function buildInspect(rig) {
        var tex = starTexture();
        function sprite() {
            var s = new THREE.Sprite(new THREE.SpriteMaterial({
                map: tex, transparent: true, opacity: 0, depthTest: false, depthWrite: false,
                blending: THREE.AdditiveBlending
            }));
            s.visible = false;
            s.renderOrder = 9;
            rig.add(s);
            return s;
        }
        INS.star = sprite();
        for (var i = 0; i < 26; i++) INS.sparks.push({ s: sprite(), life: 0, vx: 0, vy: 0, vz: 0, size: 0 });
    }

    function inspectClub() {
        if (!INS.on) return null;
        for (var i = 0; i < B.clubs.length; i++) if (B.clubs[i].id === INS.id && B.clubs[i].on) return B.clubs[i];
        return null;
    }

    /* Start one. Only with the row open, and only a club in it; a second
       call for the club being shown starts it again. */
    function inspect(id) {
        if (!B.ready || !B.expanded) return false;
        var c = B.clubs.filter(function (k) { return k.id === id && k.on; })[0];
        if (!c) return false;
        if (INS.on && INS.id !== id) syncStubs();
        INS.r = routineFor(c.club);
        INS.id = id; INS.t = 0; INS.on = true; INS.beat = 0; INS.flash = 0; INS.jolt = 9;
        // A wrapped grid cuts every shaft to a stub (`syncStubs`); a club
        // being twirled needs the whole of it.
        applyStub(c, false);
        B.hover = id;
        B.settled = false;
        return true;
    }

    // Cut it short: straight to the way back into the row.
    function stopInspect() {
        if (!INS.on) return;
        if (INS.t < INS.r.dur - INS_OUT) {
            INS.t = INS.r.dur - INS_OUT;
            INS.beat = INS.r.beats.length;
        }
    }

    function isInspecting() { return INS.on; }

    // How far into the show the row is: 0 none, 1 fully.
    function inspectBlend() {
        if (!INS.on) return 0;
        var a = Math.min(1, INS.t / INS_IN), b = Math.min(1, (INS.r.dur - INS.t) / INS_OUT);
        return easeK(Math.max(0, Math.min(a, b)), 's');
    }

    var _iq = new THREE.Quaternion(), _iq2 = new THREE.Quaternion(), _ie = new THREE.Euler();
    var _ip = new THREE.Vector3(), _iv = new THREE.Vector3(), _ix = new THREE.Vector3(1, 0, 0);
    var _iy = new THREE.Vector3(0, 1, 0), _iz = new THREE.Vector3(0, 0, 1);
    var _ia = new THREE.Quaternion();

    /* The club being shown, posed: its row pose (already on the group) eased
       toward the show's. The middle of the screen in the rig's frame is where
       the camera's axis crosses it — the rig is placed `openY` up and scaled
       by `openScale`, so that is -openY / openScale. */
    function poseInspect(c, k) {
        var sc = showPose(INS.r.tr, INS.t, INS.jolt, c.len, B.insH || 0.4, B.insD || 0.8, B.insA || 1);
        _iv.y -= B.openY / (B.openScale || 1);
        INS.near = _near;

        c.group.position.lerp(_iv, k);
        _ie.copy(c.group.rotation);
        _iq2.setFromEuler(_ie).slerp(_iq, k);
        c.group.quaternion.copy(_iq2);
        c.group.scale.setScalar(c.group.scale.x + (sc - c.group.scale.x) * k);
        // The card's anchor is counter-turned against the club (`pivot`);
        // in the show that would leave it pointing anywhere, so it is hidden.
        if (c.pivot) c.pivot.rotation.y = 0;
    }

    /* A routine's pose at `t`, about the middle of a screen `H` half-heights
       tall and `D` from the lens: turned to `_iq`, standing at `_iv`, at the
       scale it returns. The row's show and the shop's (`showClub`) are both
       this. */
    var _near = 0;
    function showPose(TR, t, since, len, H, D, A) {
        // Every club drawn the same length on screen, whatever its own.
        // …and a little shorter on a screen held upright, which is half as
        // wide as it is tall and has a twirl to fit across it.
        var sc = trk(TR.scale, t) * 2 * H / len * Math.max(0.78, Math.min(1, 0.6 + 0.4 * A));
        // The catch: a small drop and recoil, like a weight landing in a hand.
        var jolt = since < 0.5 ? -0.08 * Math.exp(-since * 9) * Math.cos(since * 26) : 0;

        var hand = handed();
        _iq.setFromAxisAngle(_iy, OPEN_YAW + trk(TR.spin, t));
        _ia.setFromAxisAngle(_iy, trk(TR.yaw, t)); _iq.premultiply(_ia);
        _ia.setFromAxisAngle(_iz, trk(TR.tilt, t)); _iq.premultiply(_ia);
        _ia.setFromAxisAngle(_ix, trk(TR.flip, t) + 0.12 * Math.min(1, trk(TR.z, t) * 3)); _iq.premultiply(_ia);
        // Written for the heads as modelled; a mirrored head's show is the mirror.
        _iq.y *= hand; _iq.z *= hand;

        // Where the pivot sits on the club, and where on the screen it goes.
        _ip.set(0, len * (1 - trk(TR.pivot, t)), 0).multiplyScalar(sc).applyQuaternion(_iq);
        /* Nearness is eased so the close-ups really are close: a track's 0.55
           is nearly three quarters of the way to the lens, while the small
           values a routine passes through between them barely move. */
        _near = 1 - Math.pow(1 - Math.min(0.9, trk(TR.z, t)), 1.7);
        _iv.set(trk(TR.x, t) * H * hand, (trk(TR.y, t) + jolt) * H, _near * D).sub(_ip);
        return sc;
    }

    // A point on the head of the club being shown, in the rig's frame.
    function headInRig(c, out) {
        c.group.updateMatrix();
        return out.copy(c.headMid || _iv.set(0, c.len, 0)).applyMatrix4(c.group.matrix);
    }

    var _ih = new THREE.Vector3();
    function burst(c, n) {
        headInRig(c, _ih);
        var tint = ink(look(c.id).metal);
        var u = (B.insH || 0.4) / 0.4;      // to the frame, like the show
        for (var i = 0, made = 0; i < INS.sparks.length && made < n; i++) {
            var p = INS.sparks[i];
            if (p.life > 0) continue;
            made++;
            var a = Math.random() * TAU, up = Math.random() * 2 - 1, sp = (0.35 + Math.random() * 0.75) * u;
            var r = Math.sqrt(1 - up * up);
            p.vx = Math.cos(a) * r * sp; p.vy = up * sp + 0.25 * u; p.g = 1.1 * u; p.vz = Math.sin(a) * r * sp * 0.4;
            p.life = 0.55 + Math.random() * 0.45;
            p.max = p.life;
            p.size = (0.03 + Math.random() * 0.05) * u;
            p.s.position.copy(_ih);
            p.s.material.color.copy(Math.random() < 0.5 ? tint : _white);
            p.s.material.rotation = Math.random() * TAU;
            p.s.visible = true;
        }
    }
    var _white = new THREE.Color(1, 0.96, 0.86);

    // Everything the show does in a frame that is not the club itself.
    function tickInspect(dt) {
        var c = inspectClub();
        var i, p;
        if (INS.on && !c) INS.on = false;
        if (INS.on) {
            INS.t += dt;
            INS.jolt += dt;
            var beats = INS.r.beats;
            while (INS.beat < beats.length && INS.t >= beats[INS.beat][0]) {
                var k = beats[INS.beat++], b = k[2] || {};
                b.name = k[1];
                if (b.flash) INS.flash = b.flash;
                if (b.jolt) INS.jolt = 0;
                if (b.sparks && c) burst(c, b.sparks);
                if (INS.onBeat) { try { INS.onBeat(b.name, INS.id); } catch (e) { /* sound is a nicety */ } }
            }
            if (INS.t >= INS.r.dur) { INS.on = false; INS.id = null; B.settled = false; syncStubs(); }
        }
        INS.flash = Math.max(0, INS.flash - dt * 2.6);
        if (INS.star) {
            var f = INS.flash, on = f > 0.01 && c;
            INS.star.visible = !!on;
            if (on) {
                headInRig(c, INS.star.position);
                var s = (0.12 + 0.34 * Math.sin(Math.min(1, f) * Math.PI) * Math.min(f, 1.3)) * (B.insH || 0.4) / 0.4 * (1 - 0.65 * (INS.near || 0));
                INS.star.scale.set(s, s, 1);
                INS.star.material.opacity = Math.min(1, f * 1.4);
                INS.star.material.rotation += dt * 2.2;
            }
        }
        for (i = 0; i < INS.sparks.length; i++) {
            p = INS.sparks[i];
            if (p.life <= 0) continue;
            p.life -= dt;
            if (p.life <= 0) { p.s.visible = false; continue; }
            p.vy -= (p.g || 1.1) * dt;
            p.vx *= Math.pow(0.2, dt); p.vz *= Math.pow(0.2, dt);
            p.s.position.x += p.vx * dt; p.s.position.y += p.vy * dt; p.s.position.z += p.vz * dt;
            var u = p.life / p.max;
            p.s.material.opacity = Math.min(1, u * 1.6);
            var z = p.size * (0.4 + 0.6 * u);
            p.s.scale.set(z, z, 1);
        }
    }

    /* ── picking ───────────────────────────────────────────────────────── */

    /* Returns 'bag', a club id, or null.

       Closed, the whole thing is one target: anywhere on the bag or the clubs
       poking out of it opens it. Open, a click takes the club whose *head* is
       nearest it on screen — not the first box a ray happens to cross. The fan
       is seen from an angle, so the shafts and heads overlap in depth, and a
       ray aimed squarely at one head will pass through its neighbour's box on
       the way there; screen distance is both easier to reason about and what
       the player is actually pointing at. */
    var _head = new THREE.Vector3();

    // How far a point up the club is from the click, in screen terms.
    function screenGap(group, up, nx, ny, aspect, camera) {
        _head.set(0, up, 0);
        group.localToWorld(_head);
        _head.project(camera);
        return Math.hypot((_head.x - nx) * aspect, _head.y - ny);
    }

    /* Where a card is on the screen, as a rectangle. A sprite always faces the
       lens, so its size in the frame is its world size over the frustum's at
       the depth it is standing — no projection of corners needed, and it is
       the same arithmetic `fitOpen` sizes the row with, run backwards.

       Returns the half-extents alongside the middle, both in the same -1..1
       the pointer arrives in. */
    var _card = new THREE.Vector3(), _cardScale = new THREE.Vector3();
    function cardRect(label, camera) {
        // How big it is drawn is its *world* scale, which is what the sprite
        // shader measures off the model matrix — the rig it hangs in is scaled
        // to the frustum every frame, so the sprite's own numbers are half the
        // answer.
        label.getWorldScale(_cardScale);
        _card.setFromMatrixPosition(label.matrixWorld);
        _card.applyMatrix4(camera.matrixWorldInverse);
        var dist = -_card.z;
        if (dist <= 0.01) return null;
        var halfH = Math.tan((camera.fov || 52) * Math.PI / 360) * dist;
        var halfW = halfH * (camera.aspect || 1);
        // applyMatrix4 divides through by w, so this lands in the same -1..1
        // the pointer arrives in.
        _card.applyMatrix4(camera.projectionMatrix);
        return {
            x: _card.x, y: _card.y,
            hx: _cardScale.x / 2 / halfW, hy: _cardScale.y / 2 / halfH
        };
    }

    function pick(nx, ny, camera, scene) {
        if (!B.ready) return null;
        // Mid-show the row is not there to be picked from (game.js stops it).
        if (INS.on) return null;
        scene.updateMatrixWorld(true);

        if (B.expanded) {
            var aspect = camera.aspect || 1;
            var best = null, bestD = 0.2;       // a generous target in a row

            /* The card first, and by the rectangle it actually occupies.

               It is the biggest, squarest thing on the screen with a club's
               name written across it, so it is what a finger goes for — and
               for a long time the only thing that answered was the head above
               it, which on a phone is a chrome lump the width of a thumbnail.
               A picker you have to aim at is a picker that loses to the
               keyboard it is standing in for.

               Cards do not overlap each other (see `metrics`), so the first
               one the point falls inside is the answer; there is no nearest
               to work out. */
            var hit = null;
            live().forEach(function (c) {
                if (hit || !c.label || !c.label.visible) return;
                var r = cardRect(c.label, camera);
                if (!r) return;
                if (Math.abs(nx - r.x) <= r.hx && Math.abs(ny - r.y) <= r.hy) hit = c.id;
            });
            if (hit) return hit;

            live().forEach(function (c) {
                var d = Math.min(
                    screenGap(c.group, c.len - 0.02, nx, ny, aspect, camera),
                    screenGap(c.group, c.len + 0.1, nx, ny, aspect, camera)
                );
                if (d < bestD) { bestD = d; best = c.id; }
            });
            if (best) return best;
        }

        if (!B.expanded) return onShutBag(nx, ny, camera) ? 'bag' : null;
        B.ndc.set(nx, ny);
        B.ray.setFromCamera(B.ndc, camera);
        return B.ray.intersectObjects(B.pickables, false).length ? 'bag' : null;
    }

    /* The shut bag, as a finger sees it: the box each drawn part covers on the
       screen, with a few pixels round it.

       A ray only answers on leather or steel, and a thumb that came down
       between two of the shafts went to the course instead, so the parts are
       boxes and not meshes. It used to be one box round the lot, invisible hit
       boxes included, with a margin on top: on a phone it reached twice as far
       across the course as the bag did, and a drag to aim opened the picker
       (the owner, 2026-12-22: "a bit aggressive make it smaller"). So only
       what is drawn counts here, part by part. The bottom needs no margin: the
       bag runs off the foot of the screen. */
    var TAP_PAD = 0.024;    // of half the screen's height: ~10 px on a phone
    var _tapM = null, _tapV = null;
    function onShutBag(nx, ny, camera) {
        if (!B.rig || !B.rig.visible) return false;
        if (!_tapM) { _tapM = new THREE.Matrix4(); _tapV = new THREE.Vector3(); }
        var padX = TAP_PAD / (camera.aspect || 1), found = false;
        // The bag is round, and the corners of a round thing's box are air.
        var k = 0.74;
        function part(o) {
            if (found || !o.isMesh || !o.geometry || o.userData.bag || o.userData.clubId) return;
            // The parts answer for it: one box round every club takes the drags beside the bag.
            if (o.name === 'club-fused') return;
            if (!o.geometry.boundingBox) o.geometry.computeBoundingBox();
            var g = o.geometry.boundingBox;
            if (!isFinite(g.min.x + g.min.y + g.min.z + g.max.x + g.max.y + g.max.z)) return;
            _tapM.multiplyMatrices(camera.matrixWorldInverse, o.matrixWorld);
            var x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
            for (var i = 0; i < 8; i++) {
                _tapV.set((g.max.x + g.min.x + (i & 1 ? k : -k) * (g.max.x - g.min.x)) / 2,
                          i & 2 ? g.max.y : g.min.y,
                          (g.max.z + g.min.z + (i & 4 ? k : -k) * (g.max.z - g.min.z)) / 2).applyMatrix4(_tapM);
                if (_tapV.z > -0.01) continue;
                _tapV.applyMatrix4(camera.projectionMatrix);
                x0 = Math.min(x0, _tapV.x); x1 = Math.max(x1, _tapV.x);
                y0 = Math.min(y0, _tapV.y); y1 = Math.max(y1, _tapV.y);
            }
            found = nx >= x0 - padX && nx <= x1 + padX && ny >= y0 - TAP_PAD && ny <= y1 + TAP_PAD;
        }
        B.rig.traverseVisible(part);
        k = 1;
        if (!found) B.clubRig.traverseVisible(part);
        return found;
    }

    /* The four things that can give the bag something to do again. Anything
       that changes where a club is going, or how it is lit, has to come
       through one of these — which is what makes the early-out in update()
       safe to trust. */
    /* Opening forgets the last hover. On a phone there is no pointer to
       move off a club, so whatever was touched last stayed "under the
       pointer" for good — and the panel and Inspect named that club, not
       the one in hand (the owner, v1.391.0). A mouse hovers again on its
       next move. */
    function setExpanded(on) {
        if (on && !B.expanded) B.hover = null;
        B.expanded = !!on; B.settled = false; if (!B.expanded) endInspect(); syncStubs();
    }
    function toggle() { setExpanded(!B.expanded); return B.expanded; }
    // Shutting the bag ends a show where it stands; the clubs ease home with it.
    function endInspect() {
        INS.on = false; INS.id = null; INS.flash = 0;
        INS.sparks.forEach(function (p) { p.life = 0; p.s.visible = false; });
        if (INS.star) INS.star.visible = false;
    }
    function setSelected(id) { B.selected = id; B.settled = false; }
    function setHover(id) { if (INS.on) return; if (id !== B.hover) B.settled = false; B.hover = id; }
    function isExpanded() { return B.expanded; }

    /* Whether the renderer is blurring the course behind the open row, in
       which case the scrim stands down — it would be a dark plane over the
       blur. Without the post chain (an old phone) the scrim is the backdrop. */
    function setBackdrop(on) { B.backdrop = !!on; }

    /* What the DOM is using at the top and the bottom of the stage, as
       fractions of its height. Clamped rather than trusted: a mid-transition
       measurement or a stage of no height should move the clubs a little, not
       fold them into a point. */
    function setBand(top, bottom) {
        if (top > 0) BAND.top = Math.max(0.06, Math.min(0.45, top));
        if (bottom > 0) BAND.bottom = Math.max(0.06, Math.min(0.45, bottom));
    }

    /* ── the club at the ball ──────────────────────────────────────────── */

    /* The club in hand, stood behind the ball the way it would be addressed:
       soled on the ground, face square to the aim, shaft leaning off at its
       own lie to where the player's hands would be. It is the same model the
       bag holds — `buildClub` again — at the ball's own scale, so a ball that
       is 0.16 of a unit across its radius gets a club seven and a half times
       life size, which is to say the right size for that ball.

       Unlike everything else in this file it is *in* the course: on the
       course's layer, under the course's light, casting a shadow on the
       grass. Nothing in the simulation knows about it; a wall it stands
       through is a wall it stands through.

       And the touch swing swings it (swing.js `clubPose`). Not as a golfer
       would: the camera stands about where the player's shins are, so a real
       backswing — the head a metre and a half behind the ball and over a
       shoulder — is out of the picture a tenth of the way back and through
       the lens shortly after. So the club turns about a point half way up
       its own shaft (`HANDS`), in the plane the shaft and the aim lie in,
       which is a short wristy swing whose head lifts as it goes back and
       stays where it can be seen; and how far back it may go is read off the
       camera every frame (`backMax`). The finish is ahead of the ball, where
       there is all the room in the world.

       **On a real course somebody is holding it** (golfer.js; "only enable
       the human for real golf course type", the owner). They are life size
       and so are their clubs, `LIFE`, and they carry the club round a real
       arc. Everything that is theirs hangs off `AD.manned`; every other
       course has the club alone, as it was. */
    var BALL_M = 0.02135;        // a golf ball's radius, metres
    /* The club at the ball is drawn shorter than it is in the bag. At real
       length, seven and a half times life size, the shaft ran from the ball
       up past the top of a phone's screen — the grip lost behind the HUD —
       and the owner found it too long (v1.220.1: 0.8; v1.223.0: fifteen per
       cent shorter again). The head stays life size to the ball; only the
       shaft is cut. */
    var BALL_SHAFT = 0.68;
    var HANDS = 0.55 * BALL_SHAFT;   // head to the point the club turns about, metres
    var SWING_BACK = 1.35, SWING_FINISH = 1.75;      // a whole turn each way, radians
    /* A metre of the course in this frame's metres, which are the ball's: a
       real course draws the ball `ballLook` times its size so that it can be
       seen, and nothing else. The first golfer was cut to the phone and their
       clubs to them, and "the golf club is now scaled super weird" (the
       owner); now both are the size they are beside a real flagstick. */
    var LIFE = 1 / G3.SIZES.real.ballLook;
    var GRIP_AT = 0.125;         // the hold point below the butt, metres
    /* A player holds a club flatter than its lie, hands lower than the maker
       drew them: how much, radians. A putter is held at its own. */
    var FLAT = 0.10, FLAT_PUTT = 0.02;
    function hasGolfer(hole) { return C.GOLFER && G3.realHole(hole); }
    function ballShaft(id, manned) { return (LENGTHS[id] || 0.95) * (manned ? 1 : BALL_SHAFT); }
    var AD = {
        root: null, sh: null, slot: null, man: null,
        built: {},               // club id (+ ':man') -> { holder, axis, pivot, up }
        key: null, id: null, manned: false,
        mode: 'rest',            // rest | pull | through
        want: 0, now: 0, from: 0,        // turns (swing.js `clubPose`)
        plane: 0, planeWant: 0,          // flat -1 … steep +1 (swing.js `swipePlane`)
        t: 0, frac: 0, away: 0, gone: 0, back: SWING_BACK,
        // What the golfer is up to (`actUpdate`): the act, the shot they have yet
        // to answer, the cheer for a ball holed, the last act out of each list,
        // and the hole they last struck one on.
        act: null, owed: null, cheer: null, told: { BAD: null, GOOD: null, IDLE: null, HERE: null }, came: { hole: null, at: v3(0, 0, 0) }, struck: null, stood: null,
        dice: Math.random,
        idle: 0, seen: 0, hole: null,
        // Whether this putt gets a read, how long since a press, and game.js's say in it.
        read: false, quiet: 0, may: null
    };
    var NEAR_MAN = 1.0;          // the camera this close behind them, metres, and they go
    var GLANCE = { EVERY: 7, FOR: 1.6, PEEK: 2 };             // seconds
    /* What they get up to (golfer.js ACTS), drawn at random by these weights,
       the silliest least often, and never the same one twice running (the
       owner: "just do random stuff, have 5 or more animations", the rarest
       with a lower chance). A bad shot or a good
       one is answered at the next ball, where the camera has come to
       rest behind them: at the old one it is gone inside a second. Left
       waiting they find something to do every EVERY seconds. An act
       comes on and goes off over IN and OUT, and the moment a swing starts
       it is over (CUT): the club is what the player swings. */
    var ACT = { BAD: { fling: 25, slam: 18, knee: 18, why: 15, facepalm: 14, tantrum: 12, dizzy: 10, topple: 9, boom: 5 },
                GOOD: { pump: 1, bow: 1, gunslinger: 1 }, HERE: { rise: 1, drop: 1, portal: 1, twist: 1, dust: 1, beam: 1 },
                // By what the ball did for the score (game.js `cheerFor`); an ace is champagne more often than not.
                CHEER: { ace: { champagne: 60, chopper: 12, wheel: 10, slide: 10, flip: 8 }, great: { chopper: 1, flip: 1, wheel: 1, slide: 1 },
                         good: { dance: 1, guitar: 1, disco: 1, horse: 1, kicks: 1, floss: 1 },
                         long: { pump: 1, bow: 1, gunslinger: 1 }, par: { salute: 1, phew: 1 }, over: { shrug: 1, inspect: 1 }, bad: { slump: 2, facepalm: 1 } },
                IDLE: { hello: 15, twirl: 15, scout: 15, lean: 14, balance: 14, limber: 13, nap: 12, wiggle: 10, dizzy: 5, topple: 4 },
                // As far as they go to the next ball on foot, metres (from further off they
                // would start behind the camera), and backwards; and how often it is backwards.
                WALK: 4, MOON: 3, MOONS: 0.3,
                AFTER: 0.45, EVERY: 13, SETTLED: 2.5, IN: 0.25, OUT: 0.45, CUT: 0.10,
                /* Down on the green to read it (golfer.js ACTS.read), once a putt at
                   most: after QUIET seconds with no press, from NEAR to FAR metres
                   out, and not every time. BASE is how often on a short flat one,
                   and STEEP (at a fall of TILT) and LONG (at FAR) are added to it. */
                READ: { QUIET: 5, NEAR: 2, FAR: 25, BASE: 0.35, STEEP: 0.4, LONG: 0.25, TILT: 0.03, GONE: 0.22 } };
    // Asked for less movement, they are simply there.
    var STILL = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var _held = { pos: null, quat: null }, _stance = null;
    var _cam = new THREE.Vector3(), _cup = new THREE.Vector3();

    function isPutter(id) {
        var c = C.ALL_CLUBS.filter(function (k) { return k.id === id; })[0];
        return !c || (c.loft || 0) < 9 * Math.PI / 180;
    }

    function addressClub(id, manned) {
        var key = manned ? id + ':man' : id;
        if (AD.built[key]) return fuseHeld(AD.built[key]);
        var club = C.ALL_CLUBS.filter(function (k) { return k.id === id; })[0];
        if (!club) return null;
        _forBall = manned ? 'man' : true;
        var c;
        try { c = buildClub(club, mats(club)); } finally { _forBall = false; }
        c.group.remove(c.hit);
        c.group.remove(c.pivot);
        /* Undo `mount`: that hung an address-frame head on an upright shaft,
           and this stands the whole club back up on the head. */
        var turn = -(c.at.lie + Math.PI / 2);
        var holder = new THREE.Group();
        holder.add(c.group);
        c.group.rotation.x = turn;
        var seat = v3(0, c.len - 0.004 + HOSEL_SEAT, 0).applyAxisAngle(v3(1, 0, 0), turn);
        c.group.position.copy(c.at.top).sub(seat);

        /* Then the head to the ball: the sole on the ground, the middle of
           the face behind the middle of the ball and a finger's width off
           it. Read off the head itself, so a new head needs nothing here. */
        var size = manned ? LIFE : 1;
        holder.scale.setScalar(size);
        holder.updateMatrixWorld(true);
        var box = new THREE.Box3().setFromObject(c.head);
        holder.position.set(-box.max.x - BALL_M - 0.006, -box.min.y, -(box.min.z + box.max.z) / 2);

        var d = shaftDir(c.at.lie);
        var made = {
            holder: holder,
            pivot: c.at.top.clone().multiplyScalar(size).add(holder.position).addScaledVector(d, manned ? (c.len - GRIP_AT) * size : HANDS),
            up: d.clone(),
            // aim × shaft: turning about it by a positive angle carries the
            // head toward the target.
            axis: v3(0, -d.z, d.y).normalize()
        };
        if (manned) {
            var flat = isPutter(id) ? FLAT_PUTT : FLAT, over = v3(1, 0, 0);
            holder.rotation.x = flat;
            [holder.position, made.pivot, made.up, made.axis].forEach(function (v) { v.applyAxisAngle(over, flat); });
        }
        holder.traverse(function (o) { if (o.isMesh) { o.castShadow = true; o.receiveShadow = !!manned; } });
        AD.built[key] = made;
        fuseHeld(made);
        return made;
    }
    function fuseHeld(made) {
        if (made.painted === _painted) return made;
        unfuse(made.fused);
        made.painted = _painted;
        made.fused = fuse([made.holder], made.holder);
        return made;
    }

    /* The clubs a hole hands out, modelled for the ball before the hole is
       shown. A club in hand is built the first time it is taken, which was
       the frame the picker closed on it: twenty to fifty milliseconds of a
       desktop's frame for a wedge or a driver and several frames of a
       phone's, once for every club in the bag. A hole is loaded behind the
       loading screen or the wipe, so that is where they are built now —
       each once a visit (`AD.built`). */
    function addressWarm(clubs, hole) {
        if (!AD.root) return;
        (clubs || []).forEach(function (c) { addressClub(c.id, hasGolfer(hole)); });
        // …and the fine shell of a driver this bag carries, for the row.
        _drvFine.forEach(function (d) { if (shownAll(d.mesh.parent)) driverShellOnce(d.tl, false); });
    }

    function buildAddress(scene) {
        AD.root = new THREE.Group();
        AD.sh = new THREE.Group();
        AD.slot = new THREE.Group();
        AD.root.add(AD.sh);
        AD.sh.add(AD.slot);
        AD.man = G3.golfer.build(_outfit, _body);
        AD.root.add(AD.man.root);
        _held.pos = v3(0, 0, 0); _held.quat = new THREE.Quaternion();
        _stance = { turn: 0, plane: 0, putt: false, grip: v3(0, 0, 0), shaft: null, axis: null, eye: v3(0, 0, 0),
                  gone: 0, cup: null, glance: v3(0, 0, 0), glanced: 0, peeked: 0, lead: 0, trail: 0, act: null, level: levelAt, air: { x: 0, z: 0 }, board: false };
        /* Mirrored in z: the heads are modelled with the hosel toward +z,
           which from behind the ball is a left-hander's club, and the shaft
           leaning right runs under the club chip. Flipped, it leans left
           toward the bag it came out of. */
        var k = C.BALL_R / BALL_M;
        AD.root.scale.set(k, k, lefty ? k : -k);
        AD.root.visible = false;
        scene.add(AD.root);
    }

    function addressTake(id) {
        var key = AD.manned ? id + ':man' : id;
        if (AD.key === key) return fuseHeld(AD.built[key]);
        var made = addressClub(id, AD.manned);
        if (!made) return null;
        while (AD.slot.children.length) AD.slot.remove(AD.slot.children[0]);
        AD.slot.add(made.holder);
        // `sh` sits on the pivot (or goes where the hands are) and the slot
        // puts the club back where it was — so no turn at all is the club at
        // address.
        AD.sh.position.copy(made.pivot);
        AD.sh.scale.setScalar(1);
        AD.slot.position.copy(made.pivot).negate();
        AD.key = key;
        AD.id = id;
        return made;
    }

    /* What the golfer is standing on: the ground under each foot, measured
       from the ground under the ball. Nowhere to stand (off the side of an
       island green) or a drop too deep to reach is a board at the ball's own
       level instead. `ground(x, z)` is the course's (render.js). */
    var _foot = new THREE.Vector3();
    function footing(made, ground, atBall) {
        var S = LIFE, y0 = AD.root.position.y, k = Math.abs(AD.root.scale.x) * S, dy = [null, null];
        /* Rise and fall from the course's own ground under the ball, not from
           where the ball is drawn: a range mat lifts the picture of it. */
        var under = ground ? ground(AD.root.position.x, AD.root.position.z, y0) : null;
        if (under === null) under = y0;
        _level.under = under;
        AD.root.updateMatrixWorld(true);
        for (var i = 0; ground && i < 2; i++) {
            _foot.set(made.pivot.x + (i ? -1 : 1) * G3.golfer.STANCE * S, 0, made.pivot.z + G3.golfer.FEET * S);
            AD.root.localToWorld(_foot);
            var y = ground(_foot.x, _foot.z, y0);
            if (y !== null && y - under > -0.24 * k) dy[i] = (y - under) / k;
        }
        /* A bank too steep for the knees lifts the whole figure, club and all:
           better a club head over the ball than a golfer sunk to the knees. */
        var top = Math.max(dy[0] || 0, dy[1] || 0), over = Math.max(0, top - G3.golfer.UPHILL);
        if (over && over < 1.2) {
            if (dy[0] !== null) dy[0] -= over;
            if (dy[1] !== null) dy[1] -= over;
            if (atBall) { AD.root.position.y += over * k; AD.root.updateMatrixWorld(true); }
            _level.under += over * k;
        } else if (over) dy = [null, null];       // a wall, not a bank
        // One foot against a rail stands as high as the other.
        _stance.lead = dy[0] !== null ? dy[0] : dy[1] || 0;
        _stance.trail = dy[1] !== null ? dy[1] : dy[0] || 0;
        _stance.board = !!ground && dy[0] === null && dy[1] === null;
    }

    /* How far back a whole turn may go, in radians: far enough that the head
       gets no nearer the camera than 0.3 of the way to it. Only when the
       camera is behind the ball and near the line — from the side or from
       above there is nothing to run into. */
    function backMax(camera) {
        AD.root.updateMatrixWorld(true);
        AD.root.worldToLocal(_cam.copy(camera.position));
        if (_cam.x >= 0 || Math.abs(_cam.z) > 1.5) return SWING_BACK;
        return Math.min(SWING_BACK, Math.asin(Math.min(1, 0.3 * -_cam.x / HANDS)));
    }

    /* Called by the renderer every frame. `show` is "a shot is being aimed";
       the club also stays for the moment after a strike, where it stood, to
       finish its swing. `stage` is "this is a view the golfer belongs in", which stays true
       while the ball is away: they hold their finish and watch it go, until
       the camera has walked past them. `lap` is the camera's way round
       them (render-camera.js), or null, and that is when a cheer is seen.
       `air` is the wind, { x, z } in metres a second. */
    function addressUpdate(dt, show, ball, yaw, camera, look, stage, ground, hole, lap, air) {
        if (!AD.root) return;
        AD.manned = hasGolfer(hole);
        AD.man.root.visible = AD.manned;
        AD.man.t += dt;
        _air = air || null;
        if (hole !== AD.hole) { AD.hole = hole; AD.act = AD.owed = AD.cheer = null; }
        if (show) AD.cheer = null;                       // the same hole again
        if (AD.cheer && AD.manned) { cheerUpdate(dt, lap, camera, ground); return; }
        if (AD.mode === 'through') {
            AD.t += dt;
            AD.now = G3.swing.clubThrough(AD.from, AD.t, AD.frac, isPutter(AD.id));
            AD.gone = Math.min(1, AD.t / 0.45);
            AD.root.updateMatrixWorld(true);
            AD.root.worldToLocal(_cam.copy(camera.position));
            // The golfer goes when the camera reaches them, or is about to:
            // from closer than this they are a cap sliding off the picture.
            if ((AD.t > 0.7 && (show || !stage || !AD.manned)) ||
                (AD.manned && AD.t > 0.3 && _cam.x > -NEAR_MAN * LIFE)) {
                AD.mode = 'rest'; AD.away = 1; AD.want = AD.planeWant = AD.plane = 0;
                // Straight on to the next one, if it is waiting: they may only have to walk.
                if (AD.manned && show) { AD.away = AD.now = AD.gone = 0; AD.seen = 0; }
            }
        } else {
            if (AD.away) {
                // Put away after the shot; back at address for the next one.
                AD.now = 0;
                if (show) AD.away = 0;
            }
            AD.gone = 0;
            AD.plane += (AD.planeWant - AD.plane) * (1 - Math.pow(1e-4, dt));
            AD.now += (AD.want - AD.now) * (1 - Math.pow(AD.mode === 'pull' ? 1e-9 : 1e-4, dt));
        }
        var on = !!B.selected && !AD.away && (!!stage || !AD.manned) && (AD.mode === 'through' || !!show);
        AD.root.visible = on;
        if (!on) { AD.seen = 0; AD.act = null; return; }
        // The club that struck the ball stays in hand till the ball stops.
        var made = addressTake(AD.manned && AD.mode === 'through' && AD.id ? AD.id : B.selected);
        if (!made) { AD.root.visible = false; return; }
        if (AD.mode !== 'through') {
            // Drawn at the ball's own enlargement, on a real course too
            // (config.js → REAL_M), so the head is the right size beside it.
            var radius = C.BALL_R * (look || 1);
            var k = radius / BALL_M;
            AD.root.scale.set(k, k, lefty ? k : -k);
            AD.root.position.set(ball.x, ball.y - radius, ball.z);
            AD.root.rotation.y = yaw - Math.PI / 2;
            if (AD.manned) footing(made, ground, true);
            else AD.back = backMax(camera);
        }
        if (!AD.seen && AD.manned) arriving(ball, hole);
        AD.seen += dt;
        if (!AD.manned) {
            AD.sh.quaternion.setFromAxisAngle(made.axis, AD.now < 0 ? AD.now * AD.back : AD.now * SWING_FINISH);
            return;
        }
        AD.quiet += dt;
        actUpdate(dt);
        manPose(dt, made, ball, camera, ground);
    }

    // The golfer is posed in real metres, and hands the club back.
    function manPose(dt, made, ball, camera, ground) {
        var S = LIFE;
        AD.man.root.scale.setScalar(S);
        _stance.turn = AD.now;
        _stance.plane = AD.plane;
        _stance.act = AD.act;
        _level.ground = ground;
        // The wind, turned into their frame, which may be a mirror of the course.
        var ca = Math.cos(AD.root.rotation.y), sa = Math.sin(AD.root.rotation.y), side = AD.root.scale.z < 0 ? -1 : 1;
        _stance.air.x = _air ? _air.x * ca - _air.z * sa : 0;
        _stance.air.z = _air ? (_air.x * sa + _air.z * ca) * side : 0;
        _stance.putt = isPutter(AD.id);
        _stance.grip.copy(made.pivot).multiplyScalar(1 / S);
        _stance.shaft = made.up;
        _stance.axis = made.axis;
        _stance.gone = AD.gone;
        _stance.cup = null;
        if (reading() && AD.hole.cup) {
            AD.root.updateMatrixWorld(true);
            _stance.cup = AD.root.worldToLocal(_cup.set(AD.hole.cup.x, AD.hole.cup.y || 0, AD.hole.cup.z)).multiplyScalar(1 / S);
        }
        if (AD.gone) {
            AD.root.updateMatrixWorld(true);
            AD.root.worldToLocal(_stance.eye.copy(ball)).multiplyScalar(1 / S);
        }
        /* Waiting, they look over at the camera now and then: that, and the
           loose eyes, are the whole of their character. */
        var wait = AD.mode === 'rest' ? AD.man.t % GLANCE.EVERY : 0;
        var over = wait > GLANCE.EVERY - GLANCE.FOR ? 1 : 0;
        // …and, halfway to the next one, up at where they are going.
        var up = wait > GLANCE.PEEK && wait < GLANCE.PEEK + GLANCE.FOR ? 1 : 0;
        _stance.glanced += (over - _stance.glanced) * (1 - Math.pow(0.002, dt));
        _stance.peeked += (up - _stance.peeked) * (1 - Math.pow(0.002, dt));
        AD.root.updateMatrixWorld(true);
        AD.root.worldToLocal(_stance.glance.copy(camera.position)).multiplyScalar(1 / S);
        G3.golfer.pose(AD.man, _stance, _held);
        AD.sh.position.copy(_held.pos).multiplyScalar(S);
        AD.sh.quaternion.copy(_held.quat);
        AD.sh.scale.setScalar(Math.max(0.001, AD.man.wield));
    }

    // The ground at a point of the golfer's frame, in it, against the ground under the
    // ball as in `footing`: where a thrown club lands, and what they walk on.
    var _level = { ground: null, under: 0, at: new THREE.Vector3() }, _air = null;
    function levelAt(x, z) {
        var S = LIFE, v = _level.at.set(x * S, 0, z * S);
        if (!_level.ground) return 0;
        AD.root.localToWorld(v);
        var y = _level.ground(v.x, v.z, AD.root.position.y);
        return y === null ? 0 : (y - _level.under) / (Math.abs(AD.root.scale.x) * S);
    }

    function drawn(how) {
        var list = ACT[how] || ACT.CHEER[how], last = AD.told[how], all = 0, got = null, name;
        for (name in list) if (name !== last) all += list[name];
        var at = AD.dice() * all;
        for (name in list) if (name !== last) { got = name; if ((at -= list[name]) < 0) break; }
        return (AD.told[how] = got || last);
    }
    function startAct(name, w) { AD.act = { name: name, t: 0, w: w || 0, v: AD.dice() }; AD.idle = 0; }
    /* They come to a ball instead of being there all at once, one way or
       another (golfer.js ACTS, the arrivals). Once for each time it lies
       somewhere new: a look at the map and back is not another. */
    function arriving(ball, hole) {
        var c = AD.came;
        if (AD.mode !== 'rest' || (c.hole === hole && c.at.distanceToSquared(ball) < 0.01)) return;
        c.hole = hole; c.at.copy(ball);
        AD.man.tread = null;
        AD.quiet = 0;
        AD.read = !STILL && AD.dice() < readChance(ball, hole);
        if (STILL) return;
        // Where they stood for the last one, if they need only walk from there.
        var s = AD.stood, k = Math.abs(AD.root.scale.x) * LIFE, far = s && s.hole === hole ? s.at.distanceTo(AD.root.position) / k : Infinity;
        if (far < 0.10) return;
        if (far > ACT.WALK) { startAct(drawn('HERE'), 1); return; }
        startAct(far < ACT.MOON && far > 0.8 && AD.dice() < ACT.MOONS ? 'moonwalk' : 'walk', 1);
        AD.root.updateMatrix();
        AD.act.from = new THREE.Matrix4().copy(AD.root.matrix).invert().multiply(s.from);
        for (var i = 12; i < 15; i++) AD.act.from.elements[i] /= LIFE;
        AD.act.dur = G3.golfer.ACTS[AD.act.name].takes(far);
    }
    // How likely they are to get down and read this putt, 0 to 1.
    function readChance(ball, hole) {
        var W = ACT.READ, P = G3.physics, cup = hole && hole.cup;
        if (!cup || !P || !P.surfaceUnder) return 0;
        var far = Math.hypot(cup.x - ball.x, cup.z - ball.z) * C.LONG_M;
        if (far < W.NEAR || far > W.FAR) return 0;
        // The fall of the green over a metre, at the ball and half way.
        function top(x, z) { var s = P.surfaceUnder(hole, x, z, ball.y + 0.3); return s && s.pad.kind === 'green' ? s.y : null; }
        var d = 0.5 / C.LONG_M, tilt = 0;
        for (var i = 0; i < 2; i++) {
            var x = ball.x + (cup.x - ball.x) * i / 2, z = ball.z + (cup.z - ball.z) * i / 2;
            var h = [top(x - d, z), top(x + d, z), top(x, z - d), top(x, z + d)];
            if (h.indexOf(null) >= 0) { if (!i) return 0; continue; }
            tilt = Math.max(tilt, Math.hypot(h[1] - h[0], h[3] - h[2]) / (2 * d));
        }
        return W.BASE + W.STEEP * Math.min(1, tilt / W.TILT) + W.LONG * far / W.FAR;
    }
    function reading() { return !!AD.act && AD.act.name === 'read'; }
    function actUpdate(dt) {
        var a = AD.act;
        if (!a) {
            if (AD.mode !== 'rest') return;
            AD.idle += dt;
            if (AD.owed && AD.seen > ACT.AFTER) {
                var how = AD.owed;
                AD.owed = null;
                startAct(drawn(how));
            } else if (AD.read && AD.quiet > ACT.READ.QUIET && AD.seen > ACT.SETTLED && isPutter(AD.id) && (!AD.may || AD.may())) {
                AD.read = false;
                startAct('read');
            } else if (AD.idle > ACT.EVERY && AD.seen > ACT.SETTLED) {
                startAct(drawn('IDLE'));
            }
            return;
        }
        a.t += dt;
        if (AD.mode !== 'rest') a.w -= dt / ACT.CUT;
        else if (a.quit) a.w -= dt / ACT.READ.GONE;
        else if (a.t < (a.dur || G3.golfer.ACTS[a.name].dur)) a.w = Math.min(1, a.w + dt / ACT.IN);
        else a.w -= dt / ACT.OUT;
        if (a.w <= 0) AD.act = null;
    }

    /* A good one holed: they celebrate where they stand, which is where they
       played it from (AD.root has not moved since the strike), and the camera
       comes to them. From the top each time it does, since a replay may come
       first, and not before it is there (`lap.here`). */
    function cheerUpdate(dt, lap, camera, ground) {
        var c = AD.cheer, made = lap && addressTake(B.selected || AD.id);
        AD.root.visible = !!made;
        AD.act = null;
        if (!made) { c.t = 0; return; }
        if (!c.t) {
            AD.mode = 'rest'; AD.now = AD.want = AD.gone = 0;
            footing(made, ground);
        }
        c.t += lap.here ? dt : 1e-6;
        var act = G3.golfer.ACTS[c.name];
        AD.act = { name: c.name, t: act.loop ? c.t : c.t % act.dur, w: Math.min(1, c.t / ACT.IN), v: c.v };
        manPose(dt, made, AD.root.position, camera, ground);
        AD.act = null;
    }

    /* A lefty's club: the heads are modelled as a left-hander's, so a
       lefty is the model as it was made and a righty the mirror of it. At the
       ball the whole rig is mirrored (`buildAddress`); in the bag, the open
       row and the shop it is each head, face to back about its own shaft
       (`buildClub`), and the row and the inspect show turn the other way to
       match. Only signs change; nothing is built again. */
    var lefty = false;
    function handed() { return lefty ? 1 : -1; }
    function setHand(left) {
        if (lefty === !!left) return;
        lefty = !!left;
        if (AD.root) AD.root.scale.z = handed() * Math.abs(AD.root.scale.x);
        B.clubs.forEach(function (c) {
            c.head.scale.x = handed();
            c.headMid.x *= -1;
            c.halo.position.x = c.headMid.x;
        });
        if (B.cols) relayoutOpen(B.cols);
        B.settled = false;
        reletterArt(true);
    }

    var address = {
        setHand: setHand,
        get lefty() { return lefty; },
        // The thumb, mid-gesture (see swing.js `clubPose`).
        swing: function (load, up, plane) {
            if (!AD.root || AD.mode === 'through') return;
            AD.mode = 'pull';
            AD.want = G3.swing.clubPose(load, up, isPutter(B.selected));
            AD.planeWant = plane || 0;
        },
        // The gesture ended without a shot: back to address.
        rest: function () {
            if (AD.mode !== 'pull') return;
            AD.mode = 'rest';
            AD.want = AD.planeWant = 0;
        },
        // The ball has gone. `frac` is the swing as a fraction of a full one.
        strike: function (frac) {
            if (!AD.root) return;
            /* Struck as the thumb crossed the line, which is the club at the
               ball whatever the easing had got to — a fast swipe is three
               frames long and the club must not still be on its way down. */
            AD.from = Math.max(AD.now, -0.1);
            AD.mode = 'through';
            AD.t = 0;
            AD.frac = frac;
            AD.away = 0;
            AD.act = AD.owed = null;
            AD.struck = AD.hole;
            AD.came.hole = null;
            AD.root.updateMatrix();
            AD.stood = { hole: AD.hole, at: AD.root.position.clone(), from: AD.root.matrix.clone() };
        },
        // Through the air and not the ball, which is still there: they answer for it at once.
        whiff: function (frac) {
            address.strike(frac);
            AD.owed = 'BAD';
        },
        /* A press or a key: the wait starts again, and whoever is lying on the
           green gets up at once, since the player may be about to aim. */
        still: function () {
            AD.quiet = 0;
            if (reading()) AD.act.quit = true;
        },
        reading: reading,
        // How the last shot went, 'BAD' or 'GOOD': they answer at the next ball.
        react: function (how) { AD.owed = how; },
        /* Holed, and worth a cheer: `name` is an act. Answers the spot they
           struck it from and which way round it the camera should go to keep
           them in front of the flag, or null when they never struck one here. */
        cheer: function (name) {
            if (!AD.root || !AD.manned || !AD.hole || AD.struck !== AD.hole) return null;
            AD.cheer = { name: ACT.CHEER[name] ? drawn(name) : name, t: 0, v: AD.dice() };
            var p = AD.root.position;
            return { x: p.x, y: p.y, z: p.z, dir: lefty ? 1 : -1 };
        },
        state: AD
    };

    /* The Pro Shop's bag skin (balls.js → BAG_SKINS), worn by the bag in the
       corner. A repaint of materials that already exist: see `paintBag`. */
    var _skin = null;
    function setSkin(skin) {
        _skin = skin || null;
        if (B.bagMats) paintBag(B.bagMats, _skin);
    }

    /* The Pro Shop's outfit (balls.js → OUTFITS), on the golfer at the ball. */
    var _outfit = null, _body = 'm';
    function setOutfit(fit) {
        _outfit = fit || null;
        if (AD.man) G3.golfer.dress(AD.man, _outfit, _body);
    }
    // Which of the two of them it is (golfer.js → BODIES); true if that is a change.
    function setBody(body) {
        var was = _body;
        _body = body === 'f' ? 'f' : 'm';
        if (was === _body) return false;
        setOutfit(_outfit);
        return true;
    }

    /* ── the shop's showcase ────────────────────────────────────────────

       The real club and the real bag, built for the Pro Shop's preview
       (render.js → createBallPreview), which draws on a WebGL context of its
       own. So: its own materials (`_show` keeps them out of `_sets`, and so
       out of `setFinish`, which paints what the bag is wearing — the shop
       shows what is on the shelf), the room it can sample handed in as
       `env`, and the fine driver shell from the start.

       A club is stood at address, sole on the floor, as `addressClub` stands
       one at the ball. The preview frames the head and lets the shaft run out
       of the picture; `show` is the club's own inspect routine (ROUTINES) for
       that stage, which twirls the whole of it. */
    function showClub(id, finish, env) {
        var club = C.ALL_CLUBS.filter(function (k) { return k.id === id; })[0];
        if (!club) return null;
        _show = { len: LENGTHS[id] || 0.95 };
        _envOverride = env || null;
        var c, M;
        try { M = mats(club); c = buildClub(club, M); } finally { _show = null; _envOverride = null; }
        c.group.remove(c.hit);
        c.group.remove(c.pivot);
        var turn = -(c.at.lie + Math.PI / 2);
        var holder = new THREE.Group();
        holder.add(c.group);
        c.group.rotation.x = turn;
        var seat = v3(0, c.len - 0.004 + HOSEL_SEAT, 0).applyAxisAngle(v3(1, 0, 0), turn);
        c.group.position.copy(c.at.top).sub(seat);
        holder.updateMatrixWorld(true);
        var box = new THREE.Box3().setFromObject(c.head);
        // The middle of the head on the origin, its sole on the floor.
        holder.position.set(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
        var root = new THREE.Group();
        root.add(holder);
        var set = { club: club, M: M };
        paintSet(set, finish || null);
        var t = 0;

        var show = null;
        // Where the club stands inside `root`, which the show moves.
        c.group.updateMatrix(); holder.updateMatrix();
        var inRoot = holder.matrix.clone().multiply(c.group.matrix), outRoot = inRoot.clone().invert();
        var restP = v3(0, 0, 0), restQ = new THREE.Quaternion(), restS = v3(1, 1, 1);
        var W = new THREE.Matrix4(), P = new THREE.Matrix4();
        return {
            /* Start the show; `onBeat(name)` is told its beats. */
            startShow: function (onBeat) {
                show = { r: routineFor(club), t: 0, beat: 0, jolt: 9, flash: 0, onBeat: onBeat };
            },
            stopShow: function () { show = null; root.matrixAutoUpdate = true; root.updateMatrix(); },
            showing: function () { return !!show; },
            /* Turned by hand it is the head and a hand's width of shaft: the
               whole of one, tipped toward the lens, is all there would be to see. */
            crop: function (on) {
                var h = on ? 0.085 : c.len;
                if (c.cut === h) return;
                c.cut = h;
                if (on && !c.cutGeo) c.cutGeo = taperedShaft(c.len, h, 28);
                c.shaft.geometry = on ? c.cutGeo : c.fullGeo;
                c.shaft.position.y = c.len - h / 2;
                c.grip.visible = c.cap.visible = !on;
            },
            /* A frame of it. `cam` looks at `at` from `D` away with half a
               height of `H` there. Returns the glint, 0 to about 1. */
            tickShow: function (dt, cam, at, H, D) {
                var s = show;
                if (!s) return 0;
                s.t += dt; s.jolt += dt;
                while (s.beat < s.r.beats.length && s.t >= s.r.beats[s.beat][0]) {
                    var b = s.r.beats[s.beat++], o = b[2] || {};
                    if (o.flash) s.flash = o.flash;
                    if (o.jolt) s.jolt = 0;
                    if (s.onBeat) s.onBeat(b[1]);
                }
                s.flash = Math.max(0, s.flash - dt * 2.6);
                if (s.t >= s.r.dur) { this.stopShow(); return 0; }
                var k = easeK(Math.max(0, Math.min(1, s.t / INS_IN, (s.r.dur - s.t) / INS_OUT)), 's');
                var sc = showPose(s.r.tr, s.t, s.jolt, c.len, H, D, cam.aspect);
                // The screen's own axes, then from where it stands on the stage to there and back.
                _iv.applyQuaternion(cam.quaternion).add(at);
                _iq.premultiply(cam.quaternion);
                P.copy(root.parent.matrixWorld);
                W.multiplyMatrices(P, inRoot).decompose(restP, restQ, restS);
                restP.lerp(_iv, k);
                restQ.slerp(_iq, k);
                restS.setScalar(1 + (sc - 1) * k);
                W.compose(restP, restQ, restS);
                root.matrixAutoUpdate = false;
                root.matrix.copy(P.invert()).multiply(W).multiply(outRoot);
                root.matrixWorldNeedsUpdate = true;
                return s.flash;
            },
            group: root,
            hand: handed(),
            head: box.translate(holder.position.clone()),
            paint: function (f) { finish = f || null; paintSet(set, finish); },
            tick: function (dt) {
                if (!finish || !(finish.glow || finish.animated)) return;
                t += dt || 0;
                var k = finish.glow ? glowLevel(finish, t) : 1;
                if (finish.glow) glowSet(M, k);
                fxTime(M, t, k);
            },
            dispose: function () { disposeTree(root); }
        };
    }

    function showBag(skin, env) {
        _show = {};
        _envOverride = env || null;
        var body, BM;
        try {
            BM = bagMats();
            body = buildBody(mats(), BM);
        } finally { _show = null; _envOverride = null; }
        body.group.remove(body.hit);
        paintBag(BM, skin || null);
        return {
            group: body.group,
            paint: function (k) { paintBag(BM, k || null); },
            dispose: function () { disposeTree(body.group); }
        };
    }

    /* The golfer, for the Outfits shelf: another of the same person, facing
       +z, holding their glove on the hand the player's own golfer does. */
    function showGolfer(fit, body) {
        var man = G3.golfer.build(fit, body || _body), holder = new THREE.Group();
        man.root.rotation.y = Math.PI;
        man.mesh.castShadow = false;
        holder.add(man.root);
        return {
            group: holder,
            wear: function (f, b) { G3.golfer.dress(man, f, b || _body); },
            tick: function (dt) {
                man.root.scale.x = lefty ? 1 : -1;
                G3.golfer.idle(man, dt);
            }
        };
    }

    // A caddie companion, for the Caddies shelf: the same one, going through what it does.
    function showCaddie(id) {
        var it = G3.critter.make(id), t = 0, n = 0;
        var list = ['foresee', 'joy', 'idle', 'wrong', 'bad', 'trick', 'right', 'ace', 'splash', 'sand', 'meh'].filter(it.knows);
        it.still = false;
        return {
            group: it.root,
            id: id,
            poke: function () { it.play(list[n++ % list.length]); t = 0; },
            tick: function (dt) {
                if (!it.act && (t += dt) > 1.6) { it.play(list[n++ % list.length]); t = 0; }
                it.tick(dt);
            },
            dispose: it.dispose
        };
    }

    /* Materials only. The geometry may be the file's shared cache (a
       driver's shell is built once and worn by every driver), and the
       textures certainly are; disposing either would pull them out from
       under the bag in the corner. */
    function disposeTree(root) {
        root.traverse(function (o) {
            if (!o.isMesh) return;
            [].concat(o.material || []).forEach(function (m) { m.dispose(); });
        });
    }

    G3.bag = {
        setSkin: setSkin,
        setOutfit: setOutfit,
        setBody: setBody,
        setCaddie: setCaddie,
        caddie: caddie,
        loose: loose,
        showClub: showClub,
        showBag: showBag,
        showGolfer: showGolfer,
        showCaddie: showCaddie,
        studioEnv: studioEnv,
        refilter: refilter,
        relight: function (renderer) { refilter(renderer, _radiance); },
        PRINTS: Object.keys(PRINTS),
        setFinish: setFinish,
        // The club shader's patterns, and which one each set is wearing (shader-tests).
        FX_MODES: CF_MODES,
        fxModes: function () { return _sets.filter(function (s) { return s.club; }).map(function (s) { return s.M.fx.uCfMode.value; }); },
        address: address,
        addressUpdate: addressUpdate,
        build: build,
        update: update,
        pick: pick,
        toggle: toggle,
        setBag: setBag,
        setLie: setLie,
        setScale: setScale,
        figures: figures,
        setVisible: setVisible,
        lightPass: lightPass,
        addressWarm: addressWarm,
        // The golfer and the club in hand while they stand at the ball (render-figure.js).
        addressRoot: function () { return AD.root && AD.manned && AD.root.visible ? AD.root : null; },
        addressMan: function () { return AD.man.mesh; },
        setExpanded: setExpanded,
        setSelected: setSelected,
        setHover: setHover,
        inspect: inspect,
        stopInspect: stopInspect,
        isInspecting: isInspecting,
        // fn(beat, clubId): 'draw', 'glint', 'toss', 'catch', 'twirl', 'hero'.
        onInspectBeat: function (fn) { INS.onBeat = fn; },
        inspectState: INS,      // the show's clock, for a headless driver
        setBand: setBand,
        screenBox: screenBox,
        talk: talk,
        lookAt: lookAt,
        setSide: setSide,
        handed: handed,
        isExpanded: isExpanded,
        setBackdrop: setBackdrop,
        LAYER: LAYER,
        // The palette, so the DOM can say a club in the same colour the canvas
        // does rather than keeping a second copy of it.
        look: look,
        state: B
    };

})(window.G3);
