/* Chain Reaction's machines (courses.js → "the adventure course that plays
   itself"; physics.js → "chain reactions"): the dominoes, the books that fall
   as bridges and doors, the seesaws, the cannon and the music box's key.
   What has gone off is read off the hole (`hole.rung`) and how long ago off
   the world's own clock, so a row is seen to reach its end on the tick the
   physics says it has. render-bells.js calls addChain and stepChain. */
(function (G3) {
    'use strict';

    var P = G3.physics;
    var DW = G3.draw;
    var R = DW.R;

    DW.addChain = addChain;
    DW.stepChain = stepChain;

    var TOPPLE = 0.24, FALL = 0.35, FLIP = 0.1, HOLD = 0.35, BACK = 0.7;
    // Painted wood: the colours of one box of dominoes, in the order they stand.
    var PAINT = [0xc8402f, 0xd9772b, 0xe0ad35, 0x6f9a3c, 0x2f8f83, 0x3a6fae, 0x7a4f9c, 0xc2557f];
    var WOOD = 0xc99a5e, DARK = 0x6e4a2c, IRON = 0x3c4048;

    function lam(c) { return new THREE.MeshLambertMaterial({ color: c }); }
    function part(g, geo, mat, x, y, z) {
        var m = new THREE.Mesh(geo, mat);
        m.position.set(x || 0, y || 0, z || 0);
        m.castShadow = m.receiveShadow = true;
        g.add(m);
        return m;
    }
    // A block with its edges taken off, standing on y = 0.
    function block(w, h, d, r) {
        var s = new THREE.Shape(), x = w / 2 - r, y0 = r, y1 = h - r;
        s.moveTo(-x, y0); s.lineTo(x, y0); s.lineTo(x, y1); s.lineTo(-x, y1); s.lineTo(-x, y0);
        var g = new THREE.ExtrudeGeometry(s, { depth: d - 2 * r, bevelEnabled: true, bevelThickness: r, bevelSize: r, bevelSegments: 2 });
        g.translate(0, 0, r - d / 2);
        return g;
    }

    var pipMap = null;
    function pips() {
        if (pipMap) return pipMap;
        var c = document.createElement('canvas'), x = c.getContext('2d');
        c.width = 128; c.height = 256;
        x.fillStyle = '#fff6e0';
        x.fillRect(16, 124, 96, 8);
        [[34, 34], [94, 34], [64, 64], [34, 94], [94, 94], [38, 164], [90, 216]].forEach(function (p) {
            x.beginPath(); x.arc(p[0], p[1], 12, 0, 7); x.fill();
        });
        pipMap = new THREE.CanvasTexture(c);
        pipMap.anisotropy = 4;
        pipMap.userData = { shared: true };
        return pipMap;
    }

    // A cover with its title on it, the way up it is read from the tee.
    function cover(w, h, colour, title) {
        var c = document.createElement('canvas'), x = c.getContext('2d'), k = 512 / Math.max(w, h);
        c.width = Math.round(w * k); c.height = Math.round(h * k);
        var W = c.width, H = c.height;
        x.fillStyle = colour; x.fillRect(0, 0, W, H);
        x.strokeStyle = '#f3e2b8'; x.lineWidth = 7; x.strokeRect(20, 20, W - 40, H - 40);
        x.fillStyle = '#f3e2b8'; x.textAlign = 'center'; x.textBaseline = 'middle';
        title.forEach(function (t, i) {
            var size = H * 0.2;
            do { x.font = '700 ' + size + 'px Georgia, serif'; size *= 0.94; } while (x.measureText(t).width > W - 90);
            x.fillText(t, W / 2, H * (0.5 + (i - (title.length - 1) / 2) * 0.24));
        });
        var tex = new THREE.CanvasTexture(c);
        tex.anisotropy = 4;
        return new THREE.MeshLambertMaterial({ map: tex });
    }

    // A closed book standing on its foot: w wide, h tall, d thick, its front to -z.
    function book(w, h, d, colour, title) {
        var g = new THREE.Group(), skin = lam(colour), page = lam(0xe9dfc4), t = 0.045;
        part(g, block(w, h, t, 0.015), skin, 0, 0, -d / 2 + t / 2);
        part(g, block(w, h, t, 0.015), skin, 0, 0, d / 2 - t / 2);
        part(g, block(t, h, d, 0.015), skin, w / 2 - t / 2, 0, 0);
        part(g, new THREE.BoxGeometry(w - 0.09, h - 0.09, d - 2 * t), page, -0.015, h / 2, 0);
        if (title) {
            var f = part(g, new THREE.PlaneGeometry(w - 0.06, h - 0.06), cover(w, h, '#' + new THREE.Color(colour).getHexString(), title), 0, h / 2, -d / 2 - 0.004);
            f.rotation.y = Math.PI;
            f.castShadow = false;
        }
        return g;
    }

    /* ── building ── */
    function addChain(group, hole) {
        var S = R.bells.chain = { rows: [], looks: [], throwers: [], keys: [] }, by = {}, heads = [];
        (hole.allWalls || []).forEach(function (w) {
            if (w.kind !== 'domino') return;
            if (!by[w.bell]) { by[w.bell] = []; heads.push(w.bell); }
            by[w.bell].push(w);
        });
        heads.forEach(function (n) { S.rows.push(addRow(group, by[n], n)); });
        (hole.looks || []).forEach(function (q) { S.looks.push(addLook(group, q)); });
        (hole.throwers || []).forEach(function (t) { S.throwers.push(t.kind === 'cannon' ? addCannon(group, t) : addSeesaw(group, t, hole)); });
        hole.pads.forEach(function (p) { if (p.turn && p.turn.after !== undefined) S.keys.push(addKey(group, p, hole)); });
        return S;
    }

    function addRow(group, walls, n) {
        var w = walls[0], g = new THREE.Group(), i, tint = new THREE.Color();
        var body = new THREE.InstancedMesh(block(w.w, w.h, w.d, 0.022), lam(0xffffff), walls.length);
        var a = new THREE.PlaneGeometry(w.w * 0.86, w.h * 0.92), b = a.clone();
        a.translate(0, w.h / 2, w.d / 2 + 0.003);
        b.rotateY(Math.PI); b.translate(0, w.h / 2, -w.d / 2 - 0.003);
        var m = new THREE.MeshLambertMaterial({ map: pips(), alphaTest: 0.5 });
        var faces = [new THREE.InstancedMesh(a, m, walls.length), new THREE.InstancedMesh(b, m, walls.length)];
        for (i = 0; i < walls.length; i++) body.setColorAt(i, tint.setHex(PAINT[i % PAINT.length]));
        [body].concat(faces).forEach(function (o) { o.castShadow = o === body; o.receiveShadow = true; o.frustumCulled = false; g.add(o); });
        group.add(g);
        var row = { g: g, meshes: [body].concat(faces), walls: walls, bell: n, at: null, link: 0, click: 0, drawn: -1 };
        layRow(row, -1);
        return row;
    }

    /* How far over number `i` is, `t` seconds after `link` was struck, and
       which way. One on the inside of the row comes to rest on the next. */
    var _o = new THREE.Object3D(), _p = new THREE.Object3D();
    _p.add(_o);
    function layRow(row, t) {
        var i, k, n = row.walls.length, w, q, dir, end;
        for (i = 0; i < n; i++) {
            w = row.walls[i];
            q = t < 0 ? 0 : Math.max(0, Math.min(1, (t - Math.abs(i - row.link) * P.LINK) / TOPPLE));
            dir = i < row.link ? -1 : 1;
            end = i === 0 && dir < 0 || i === n - 1 && dir > 0 ? Math.PI / 2 : 1.22;
            // It turns about the foot of the face it falls towards.
            _p.position.set(w.x + w.w / 2, w.base || 0, w.z + w.d / 2);
            _p.rotation.set(0, w.yaw, 0);
            var a = dir * end * q * q;
            _o.rotation.set(a, 0, 0);
            _o.position.set(0, Math.sin(a) * dir * w.d / 2, dir * w.d / 2 * (1 - Math.cos(a)));
            _p.updateMatrixWorld(true);
            for (k = 0; k < row.meshes.length; k++) row.meshes[k].setMatrixAt(i, _o.matrixWorld);
        }
        row.meshes.forEach(function (m) { m.instanceMatrix.needsUpdate = true; });
    }

    var TITLES = [['HOW TO', 'CROSS', 'A GAP'], ['MIND', 'THE', 'STEP']];
    function addLook(group, q) {
        var g, holder = new THREE.Group();
        if (q.kind === 'bridge') {
            g = book(q.w, q.len, 0.3, q.bell === 1 ? 0x2f6f8f : 0xa8402f, TITLES[q.bell === 1 ? 0 : 1]);
            g.position.z = -0.15;
            holder.position.set(q.x, q.y, q.z);
        } else {
            g = book(q.d, q.w, q.t, 0x7a4f9c, null);
            g.rotation.y = Math.PI / 2;
            g.position.x = -q.t / 2;
            holder.position.set(q.x + q.t, q.y, q.z);
        }
        holder.add(g);
        group.add(holder);
        return { q: q, g: holder, y: q.y, x: holder.position.x };
    }

    /* The seesaw: a trap that lies flat in the floor, hinged at its far end,
       with a crank on the axle out to the side the row comes down. The last
       domino tips the block off its post on to the crank. */
    function addSeesaw(group, t, hole) {
        var g = new THREE.Group(), flap = new THREE.Group(), L = 2 * t.plank.half + 0.2, i;
        var last = null;
        (hole.allWalls || []).forEach(function (w) { if (w.kind === 'domino' && Math.abs(w.z - t.z) < 3 && (!last || w.z > last.z)) last = w; });
        var side = last && last.x + last.w / 2 < t.x ? -1 : 1;
        g.position.set(t.x, t.y || 0, t.z + L / 2);
        // Three boards with a raised edge, so where the ball lies on it can be read.
        for (i = -1; i <= 1; i++) part(flap, block(0.34, 0.03, L, 0.01), lam(i ? WOOD : 0xd9b27a), i * 0.35, 0, -L / 2);
        for (i = 1; i <= 4; i++) part(flap, new THREE.BoxGeometry(1.04, 0.006, 0.05), lam(PAINT[i - 1]), 0, 0.034, -L * i / 4.6);
        var axle = part(flap, new THREE.CylinderGeometry(0.06, 0.06, 1.75, 12), lam(IRON), side * 0.35, 0.03, 0);
        axle.rotation.z = Math.PI / 2;
        var crank = part(flap, block(0.34, 0.75, 0.07, 0.02), lam(0xc8402f), side * 1.02, 0.02, 0);
        crank.rotation.x = 0.55;
        g.add(flap);
        part(g, block(0.24, 1.0, 0.24, 0.02), lam(DARK), side * 1.02, 0, 0.78);
        var weight = part(g, block(0.44, 0.44, 0.44, 0.04), lam(0xe0ad35), side * 1.02, 1.0, 0.72);
        group.add(g);
        return { t: t, g: g, flap: flap, weight: weight, at: null, since: null };
    }

    /* The cannon: a short barrel on two wheels, open at the breech end down
       at the floor, where the ball rolls in. */
    function addCannon(group, t) {
        var g = new THREE.Group(), turn = new THREE.Group(), barrel = new THREE.Group(), red = lam(0xc8402f), i, k;
        g.position.set(t.x, t.y || 0, t.z);
        var pr = [[0.27, 0], [0.42, 0], [0.42, 0.14], [0.36, 0.2], [0.33, 0.85], [0.41, 0.93], [0.41, 1.08], [0.29, 1.08], [0.25, 0.5], [0.27, 0]];
        var tube = part(barrel, new THREE.LatheGeometry(pr.map(function (p) { return new THREE.Vector2(p[0], p[1]); }), 28), lam(0x3a6fae), 0, 0, 0);
        tube.material.side = THREE.DoubleSide;
        part(barrel, new THREE.TorusGeometry(0.37, 0.035, 8, 28), lam(0xe0ad35), 0, 0.5, 0).rotation.x = Math.PI / 2;
        barrel.rotation.x = 0.72;
        barrel.position.set(0, 0.24, -0.2);
        turn.add(barrel);
        for (k = -1; k <= 1; k += 2) {
            var wheel = new THREE.Group();
            wheel.position.set(k * 0.56, 0.4, 0.12);
            wheel.rotation.y = Math.PI / 2;
            part(wheel, new THREE.TorusGeometry(0.34, 0.06, 8, 28), red);
            for (i = 0; i < 3; i++) part(wheel, new THREE.BoxGeometry(0.64, 0.06, 0.05), lam(0xe0ad35)).rotation.z = i * Math.PI / 3;
            part(wheel, new THREE.CylinderGeometry(0.09, 0.09, 0.14, 14), red).rotation.x = Math.PI / 2;
            turn.add(wheel);
        }
        g.add(turn);
        var puffs = [], geo = new THREE.IcosahedronGeometry(0.3, 2);
        for (i = 0; i < 7; i++) {
            var m = part(turn, geo, new THREE.MeshLambertMaterial({ color: 0xe8e4da, transparent: true, depthWrite: false }));
            m.castShadow = false; m.visible = false;
            puffs.push(m);
        }
        group.add(g);
        return { t: t, g: g, turn: turn, barrel: barrel, puffs: puffs, at: null };
    }

    // The music box's key, on the lane's edge by the end of the row.
    function addKey(group, pad, hole) {
        var last = null, t = pad.turn;
        (hole.allWalls || []).forEach(function (w) { if (w.kind === 'domino') last = w; });
        var g = new THREE.Group(), key = new THREE.Group(), brass = lam(0xd2a03c), k;
        var a = Math.atan2(last.z + last.d / 2 - t.cz, last.x + last.w / 2 - t.cx), r = (pad.r || pad.w / 2) + 0.22;
        g.position.set(t.cx + Math.cos(a) * r, 0, t.cz + Math.sin(a) * r);
        part(g, new THREE.CylinderGeometry(0.16, 0.2, 0.12, 20), lam(DARK), 0, 0.06, 0);
        part(key, new THREE.CylinderGeometry(0.05, 0.05, 0.6, 12), brass, 0, 0.3, 0);
        for (k = -1; k <= 1; k += 2) part(key, new THREE.TorusGeometry(0.17, 0.055, 8, 22), brass, k * 0.19, 0.76, 0);
        g.add(key);
        group.add(g);
        return { g: g, key: key, after: t.after, since: null };
    }

    /* ── every frame ── */
    function stepChain(world, rung) {
        var S = R.bells.chain, now = world.time, hole = world.hole, busy = false, i, q, t, c, f;
        for (i = 0; i < S.rows.length; i++) {
            q = S.rows[i];
            if (!((rung >> q.bell) & 1)) q.at = null;
            else if (q.at === null) {
                // Seen to go: from now. Found down already (a second look at the hole): long ago.
                q.at = S.seen ? now : -1e9;
                q.link = (world.links && world.links[q.bell]) || 0;
                q.click = 0;
            }
            t = q.at === null ? -1 : now - q.at;
            var run = Math.max(q.link, q.walls.length - q.link) * P.LINK + TOPPLE;
            f = t < 0 ? -1 : Math.min(t, run);
            if (f !== q.drawn) { layRow(q, f); q.drawn = f; busy = true; }
            while (t > 0 && t < run && q.click < q.walls.length - q.link && t > q.click * P.LINK + TOPPLE * 0.5) {
                if (G3.audio && G3.audio.domino) G3.audio.domino(q.click);
                q.click++;
            }
        }
        for (i = 0; i < S.looks.length; i++) {
            q = S.looks[i];
            c = hole.bells[q.q.bell];
            // It has started to go when the row is all but done, and lands as its bell does.
            var due = world.shutAt && world.shutAt[q.q.bell];
            f = (rung >> q.q.bell) & 1 ? 1 : c && due ? Math.max(0, 1 - (due - now) / FALL) : 0;
            if (f === q.drawn) continue;
            q.drawn = f; busy = true;
            f *= f;
            if (q.q.kind === 'bridge') {
                q.g.rotation.x = f * (Math.PI / 2 + Math.atan(q.q.drop / q.q.len));
                q.g.position.y = q.y - 0.3 * f;
            } else {
                q.g.rotation.z = -f * Math.PI / 2;
                q.g.position.x = q.x - q.q.t * f;
            }
        }
        for (i = 0; i < S.throwers.length; i++) {
            q = S.throwers[i];
            t = q.at === null ? 99 : now - q.at;
            if (t < 0) t = 99;
            if (t < 3) busy = true;
            if (q.flap) {
                f = t < FLIP ? t / FLIP : t < FLIP + HOLD ? 1 : Math.max(0, 1 - (t - FLIP - HOLD) / BACK);
                q.flap.rotation.x = f * 1.15;
                // The block is on its post until the row is down, and on the crank after.
                var down = (rung >> q.t.after) & 1;
                if (!down) q.since = null; else if (q.since === null) q.since = now;
                q.fell = down ? Math.max(0, Math.min(1, (now - q.since) / 0.16)) : 0;
                q.weight.position.set(q.weight.position.x, 1.0 - 0.95 * q.fell * q.fell, 0.72 - 0.28 * q.fell);
                if (q.fell > 0 && q.fell < 1) busy = true;
            } else {
                q.turn.rotation.y = P.throwerYaw(q.t, now);
                f = t < 0.06 ? t / 0.06 : Math.max(0, 1 - (t - 0.06) / 0.5);
                q.barrel.position.set(0, 0.24 - f * 0.1, -0.2 - f * 0.2);
                q.puffs.forEach(function (m, k) {
                    var u = t / (0.9 + k * 0.07);
                    m.visible = u < 1;
                    if (!m.visible) return;
                    var s = 0.6 + 1.6 * Math.sqrt(u), a = k * 2.4;
                    m.scale.setScalar(s * (0.7 + 0.1 * k));
                    m.position.set(Math.cos(a) * 0.5 * Math.sqrt(u), 1.05 + u * 0.7 + 0.15 * Math.sin(a), 0.75 + Math.sqrt(u) * (0.4 + 0.09 * k));
                    m.material.opacity = 0.8 * (1 - u);
                });
                busy = true;
            }
        }
        for (i = 0; i < S.keys.length; i++) {
            q = S.keys[i];
            if (!((rung >> q.after) & 1)) q.since = null;
            else { if (q.since === null) q.since = now; q.key.rotation.y = 2.6 * (now - q.since); busy = true; }
        }
        S.seen = true;
        return busy;
    }

    R.thrown = function (t, time) {
        ((R.bells && R.bells.chain && R.bells.chain.throwers) || []).forEach(function (q) { if (q.t === t) q.at = time; });
    };
})(window.G3 = window.G3 || {});
