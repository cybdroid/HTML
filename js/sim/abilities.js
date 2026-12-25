/* Krawall Arena - Faehigkeiten (Besitzer: H1 Engine). DOM-frei.
 * Angriffe (10 Arten), Supers (10), Gadgets (10), Sternkraefte (10), Geschuetze und Minen.
 * Einstieg von sim.js: fire(sim,u,'attack'|'super',aim), gadget(sim,u), tickUnit(sim,u,dt), tickWorld(sim,dt,playing). */
(function (root) {
  'use strict';
  const KA = root.KA;
  const U = KA.util;
  const P = KA.Physics;
  const C = KA.Combat;
  const A = KA.Abilities = {};
  const TAU = U.TAU;
  const DEG = Math.PI / 180;

  const starOn = u => u.level >= KA.STAR_LEVEL;
  const gadgetOn = u => u.level >= KA.GADGET_LEVEL;
  /* Schadensmultiplikator eines Schusses: Level, Kraftwuerfel und Zack-Boost (boostMul, nur fuer den laufenden Angriff) */
  const dmgMul = u => u.lvlMul * (u.cubeMul || 1) * (u.boostMul || 1);

  /* Verzoegerte Aktionen (Salven, Blitze) */
  function schedule(u, delay, fn) { (u.salvo || (u.salvo = [])).push({ t: delay, fn }); }

  /* Schuss-Ereignis fuer jede einzelne Kugel */
  function shotEvent(sim, u, style, x, y, a) {
    sim.emit('shot', { unitId: u.id, style, x, y, angle: a });
  }

  /* Angriffsrichtung: manuell (aim) oder Auto-Zielen. Liefert { a, frac } */
  /* Verzoegerte Einschlaege, die auch nach dem Tod des Schuetzen ankommen (S1-07) */
  function announce(sim, delay, fn) { (sim.delayed || (sim.delayed = [])).push({ t: delay, fn }); }

  /* Angriffsrichtung: manuell (aim) oder Auto-Zielen. opt.tp: Zielpunkt-Faehigkeit (nur dann wirkt die Zielstick-Laenge, S1-08);
   * opt.los: Sichtlinie beim Auto-Zielen (Wuerfe ueber Mauern brauchen sie nicht). Liefert { a, frac, auto }. */
  function resolveAim(sim, u, aim, range, spd, opt) {
    opt = opt || {};
    const tp = !!opt.tp;
    if (aim && (aim.dx || aim.dy)) {
      const m = Math.hypot(aim.dx, aim.dy) || 1;
      const frac = tp ? U.clamp(aim.mag == null ? 1 : aim.mag, 0.25, 1) : 1;
      return { a: Math.atan2(aim.dy / m, aim.dx / m), frac, auto: false, dist: range * U.clamp(aim.mag == null ? 1 : aim.mag, 0.4, 1) };
    }
    const t = sim.autoAim(u, range, spd || 0, opt.los !== false);
    return { a: Math.atan2(t.dy, t.dx), frac: tp ? U.clamp(t.mag, 0.35, 1) : 1, auto: true, dist: range * U.clamp(t.mag, 0.25, 1) };
  }

  /* Salven bleiben auf den Zielpunkt gerichtet, auch wenn der Schuetze dabei laeuft (sonst faechern sie weit auf) */
  function salvoAngle(u, r, x0, y0) {
    const tx = x0 + Math.cos(r.a) * r.dist, ty = y0 + Math.sin(r.a) * r.dist;
    return () => (Math.hypot(tx - u.x, ty - u.y) > 1 ? Math.atan2(ty - u.y, tx - u.x) : r.a);
  }

  /* Kegel vor der Einheit (Nahkampf): Treffer innerhalb Laenge und Breite. Wand verdeckt (S1-10), Gebuesch nicht,
   * Tresor/Kisten/Geschuetze im Kegel zaehlen (S1-03). Laden je wirksamem Treffer (S1-06). */
  function coneHit(sim, u, a, len, width, dmg, opts) {
    const cx = Math.cos(a), cy = Math.sin(a);
    const inCone = (x, y, rr) => {
      const dx = x - u.x, dy = y - u.y;
      const along = dx * cx + dy * cy;
      if (along < -rr || along > len + rr) return -1;
      if (Math.abs(-dx * cy + dy * cx) > width / 2 + rr) return -1;
      return Math.max(0.001, Math.hypot(dx, dy));
    };
    let n = 0;
    for (const v of sim.units) {
      if (v.team === u.team || !v.alive || v.air) continue;
      if (v.cloakT > 0 && v.revealT <= 0) continue;
      if (!P.lineClear(sim.map, u.x, u.y, v.x, v.y)) continue;
      const dd = inCone(v.x, v.y, v.r);
      if (dd < 0) continue;
      const knock = opts && opts.knock ? { dx: (v.x - u.x) / dd, dy: (v.y - u.y) / dd, dist: opts.knock } : null;
      const dealt = C.damage(sim, v, dmg, u, { knock, status: opts && opts.status, type: opts && opts.type });
      if (dealt > 0 && opts && opts.chg) C.charge(sim, u, opts.chg, v);
      sim.emit('hit', { x: v.x, y: v.y, style: opts && opts.style || 'punch', targetId: v.id, ownerId: u.id });
      n++;
    }
    for (const s of sim.structures) {
      if (s.team === u.team || !s.alive) continue;
      if (inCone(s.x, s.y, s.r) < 0 || !P.lineClear(sim.map, u.x, u.y, s.x, s.y)) continue;
      const dealt = C.damage(sim, s, dmg, u, { type: opts && opts.type });
      if (dealt > 0 && opts && opts.chg) C.charge(sim, u, opts.chg, s);
      n++;
    }
    return n;
  }

  /* ---------- Angriffsarten ---------- */
  const ATTACK = {
    /* Fächer aus Sternsplittern, naehe = mehr Schaden */
    spread(sim, u, d, r) {
      const at = d.attack, n = at.count, spread = (at.spread || 30) * DEG;
      const rng = at.range;   // volle Reichweite; mag nur bei Zielpunkt-Faehigkeiten (S1-08)
      for (let i = 0; i < n; i++) {
        const a = r.a + (n > 1 ? (i / (n - 1) - 0.5) * spread : 0);
        C.spawnProjectile(sim, { ownerId: u.id, team: u.team, kind: 'attack', style: at.style, x: u.x, y: u.y, angle: a,
          speed: at.projSpeed, r: at.projRadius, range: rng, dmg: at.damage * dmgMul(u) * 0.55, dmgMin: at.damage * dmgMul(u), chg: at.charge });
        shotEvent(sim, u, at.style, u.x, u.y, a);
      }
      return true;
    },
    /* Salve aus geraden Naegeln */
    burst(sim, u, d, r) {
      const at = d.attack, rng = at.range, angle = salvoAngle(u, r, u.x, u.y);
      for (let i = 0; i < at.count; i++) {
        schedule(u, i * at.interval, () => {
          if (!u.alive) return;
          const a = angle();
          C.spawnProjectile(sim, { ownerId: u.id, team: u.team, kind: 'attack', style: at.style, x: u.x, y: u.y, angle: a,
            speed: at.projSpeed, r: at.projRadius, range: rng, dmg: at.damage * dmgMul(u), chg: at.charge });
          shotEvent(sim, u, at.style, u.x, u.y, a);
        });
      }
      u.busyT = at.count * at.interval;
      return true;
    },
    /* Kurzer Tatzenhagel: vier Schlaege im Kegel */
    melee(sim, u, d, r) {
      const at = d.attack;
      for (let i = 0; i < at.count; i++) {
        schedule(u, i * at.interval, () => {
          if (!u.alive) return;
          coneHit(sim, u, r.a, at.range, at.width, at.damage * dmgMul(u), { knock: 0.4, style: 'punch', chg: at.charge });
        });
      }
      u.busyT = at.count * at.interval;
      return true;
    },
    /* Bogen ueber Mauern, Feuerpfuetze am Ziel */
    lob(sim, u, d, r) {
      const at = d.attack, dist = at.range * r.frac;
      const tx = u.x + Math.cos(r.a) * dist, ty = u.y + Math.sin(r.a) * dist;
      const dmg = at.damage * dmgMul(u);
      const pud = at.puddle;
      C.spawnLob(sim, { ownerId: u.id, team: u.team, x0: u.x, y0: u.y, x1: tx, y1: ty, flight: at.flight, radius: at.radius,
        style: at.style, src: u,
        onLand: s => {
          C.radiusHit(s, tx, ty, at.radius, u.team, u, dmg, { structures: true, chg: at.charge });
          spawnPuddle(s, u, tx, ty, pud.time + (starOn(u) && u.def.star.kind === 'burnLonger' ? u.def.star.time : 0), pud.dps, at.radius);
        }
      });
      return true;
    },
    /* Breite Klangwelle, die alles auf dem Weg trifft */
    wave(sim, u, d, r) {
      const at = d.attack;
      C.spawnProjectile(sim, { ownerId: u.id, team: u.team, kind: 'attack', style: at.style, x: u.x, y: u.y, angle: r.a,
        speed: at.projSpeed, r: at.width / 2, range: at.range, dmg: at.damage * dmgMul(u), pierce: true, chg: at.charge, rg: [at.width / 2, (at.widthEnd || at.width) / 2] });
      shotEvent(sim, u, at.style, u.x, u.y, r.a);
      return true;
    },
    /* Eislanze: durchdringt und verlangsamt */
    pierce(sim, u, d, r) {
      const at = d.attack;
      C.spawnProjectile(sim, { ownerId: u.id, team: u.team, kind: 'attack', style: at.style, x: u.x, y: u.y, angle: r.a,
        speed: at.projSpeed, r: at.projRadius, range: at.range, dmg: at.damage * dmgMul(u), pierce: true, chg: at.charge,
        status: { kind: 'slow', time: at.slowTime, mul: at.slow } });
      shotEvent(sim, u, at.style, u.x, u.y, r.a);
      return true;
    },
    /* Sprint durch die Gegner: trifft alle auf der Strecke, einmal pro Gegner */
    dash(sim, u, d, r) {
      const at = d.attack;
      const dist = at.range;
      const vx = Math.cos(r.a), vy = Math.sin(r.a);
      const hit = new Set();
      const dmg = at.damage * dmgMul(u);
      u.dash = { t: 0, x0: u.x, y0: u.y, T: at.dashTime, vx: vx * dist / at.dashTime, vy: vy * dist / at.dashTime, hit,
        onTick: (s, self) => {
          for (const v of s.units) {
            if (v.team === self.team || !v.alive || hit.has(v.id)) continue;
            if (U.segDist(v.x, v.y, self.px, self.py, self.x, self.y) > at.width / 2 + v.r) continue;
            hit.add(v.id);
            const dealt = C.damage(s, v, dmg, self, { knock: { dx: vx, dy: vy, dist: 0.6 }, type: 'attack' });
            if (dealt > 0) C.charge(s, self, at.charge, v);
            s.emit('hit', { x: v.x, y: v.y, style: at.style, targetId: v.id, ownerId: self.id });
          }
          for (const st of s.structures) {   // Tresor/Kiste/Geschuetz im Weg (S1-03)
            if (st.team === self.team || !st.alive || hit.has(st.id)) continue;
            if (U.segDist(st.x, st.y, self.px, self.py, self.x, self.y) > at.width / 2 + st.r) continue;
            hit.add(st.id);
            const dealt = C.damage(s, st, dmg, self, { type: 'attack' });
            if (dealt > 0) C.charge(s, self, at.charge, st);
          }
        } };
      shotEvent(sim, u, at.style, u.x, u.y, r.a);
      u.facing = r.a;
      return true;
    },
    /* Funkenkugel springt zu weiteren Gegnern */
    bounce(sim, u, d, r) {
      const at = d.attack;
      C.spawnProjectile(sim, { ownerId: u.id, team: u.team, kind: 'attack', style: at.style, x: u.x, y: u.y, angle: r.a,
        speed: at.projSpeed, r: at.projRadius, range: at.range + 2, dmg: at.damage * dmgMul(u),
        bounces: at.bounces, bounceRange: at.bounceRange, chg: at.charge });
      shotEvent(sim, u, at.style, u.x, u.y, r.a);
      return true;
    },
    /* Scharfschuss, Schaden steigt mit der Entfernung */
    sniper(sim, u, d, r) {
      const at = d.attack;
      const bonus = starOn(u) && u.def.star.kind === 'bushDamage' && u.inBush ? u.def.star.damage * dmgMul(u) : 0;   // +500 auf Schaden und Mindestschaden (S1-15)
      const dmg = at.damage * dmgMul(u) + bonus;
      C.spawnProjectile(sim, { ownerId: u.id, team: u.team, kind: 'attack', style: at.style, x: u.x, y: u.y, angle: r.a,
        speed: at.projSpeed, r: at.projRadius, range: at.range, dmg, dmgMin: at.minDamage * dmgMul(u) + bonus, chg: at.charge });
      shotEvent(sim, u, at.style, u.x, u.y, r.a);
      return true;
    },
    /* Kugel zerplatzt in sechs Splitter */
    split(sim, u, d, r) {
      const at = d.attack;
      C.spawnProjectile(sim, { ownerId: u.id, team: u.team, kind: 'attack', style: at.style, x: u.x, y: u.y, angle: r.a,
        speed: at.projSpeed, r: at.projRadius, range: at.range, dmg: at.damage * dmgMul(u), chg: at.charge,
        split: { count: at.splitCount, dmg: at.splitDamage * dmgMul(u), range: at.splitRange, speed: at.splitSpeed, style: 'shardSmall', chg: at.splitCharge } });
      shotEvent(sim, u, at.style, u.x, u.y, r.a);
      return true;
    }
  };
  A.ATTACK = ATTACK;

  /* Pfuetze am Boden: Brand fuer Gegner */
  function spawnPuddle(sim, u, x, y, time, dps, r) {
    C.spawnArea(sim, { kind: 'fire', team: u.team, ownerId: u.id, x, y, r, T: time, dps, style: 'puddle' });
  }
  A.spawnPuddle = spawnPuddle;

  /* ---------- Supers ---------- */
  const SUPER = {
    /* Neun schwere Splitter, Rueckstoss, zerstoert Mauern */
    blast(sim, u, d, r) {
      const s = d.super, n = s.count, spread = s.spread * DEG, rng = s.range;
      const status = starOn(u) && d.star.kind === 'superSlow' ? { kind: 'slow', time: d.star.time, mul: d.star.slow } : null;
      for (let i = 0; i < n; i++) {
        const a = r.a + (i / (n - 1) - 0.5) * spread;
        C.spawnProjectile(sim, { ownerId: u.id, team: u.team, kind: 'super', style: s.style, x: u.x, y: u.y, angle: a,
          speed: s.projSpeed, r: s.projRadius, range: rng, dmg: s.damage * dmgMul(u), knock: s.knockback, breaksWalls: s.breaksWalls, status, chg: s.charge });
        shotEvent(sim, u, s.style, u.x, u.y, a);
      }
      return true;
    },
    /* Zwoelf Bohrer, durchschlagen Gegner und Mauern */
    barrage(sim, u, d, r) {
      const s = d.super, angle = salvoAngle(u, r, u.x, u.y);
      for (let i = 0; i < s.count; i++) {
        schedule(u, i * s.interval, () => {
          if (!u.alive) return;
          const a = angle();
          C.spawnProjectile(sim, { ownerId: u.id, team: u.team, kind: 'super', style: s.style, x: u.x, y: u.y, angle: a,
            speed: s.projSpeed, r: s.projRadius, range: s.range, dmg: s.damage * dmgMul(u), pierce: true, breaksWalls: s.breaksWalls, chg: s.charge });
          shotEvent(sim, u, s.style, u.x, u.y, a);
        });
      }
      u.busyT = s.count * s.interval;
      return true;
    },
    /* Sprung ueber Mauern, Einschlag mit Rueckstoss */
    leap(sim, u, d, r) {
      const s = d.super, dist = s.range * r.frac;
      const tx = u.x + Math.cos(r.a) * dist, ty = u.y + Math.sin(r.a) * dist;
      const dmg = s.damage * dmgMul(u);
      sim.startAir(u, tx, ty, { T: s.time, height: 2.2, radius: s.radius, onLand: (sm, unit) => {
        C.radiusHit(sm, unit.x, unit.y, s.radius, unit.team, unit, dmg, { knock: s.knockback, structures: true, type: 'super', chg: s.charge });
        if (s.breaksWalls) C.breakTiles(sm, unit.x, unit.y, s.radius * 0.8);
      } });
      return true;
    },
    /* Fuenf Kolben auf ein grosses Gebiet */
    rain(sim, u, d, r) {
      const s = d.super, dist = s.range * r.frac;
      const cx = u.x + Math.cos(r.a) * dist, cy = u.y + Math.sin(r.a) * dist;
      const dmg = s.damage * dmgMul(u), ox = u.x, oy = u.y;   // Ursprung beim Wurf merken (Schuetze kann sterben)
      for (let i = 0; i < s.count; i++) {
        const a = sim.rng.range(0, TAU), d2 = Math.sqrt(sim.rng.next()) * s.scatter;
        const tx = cx + Math.cos(a) * d2, ty = cy + Math.sin(a) * d2;
        const delay = i * 0.12;
        announce(sim, delay, () => {
          C.spawnLob(sim, { ownerId: u.id, team: u.team, x0: ox, y0: oy, x1: tx, y1: ty, flight: s.flight, radius: s.radius,
            style: s.style, height: 2.4, src: u,
            onLand: sm => {
              C.radiusHit(sm, tx, ty, s.radius, u.team, u, dmg, { structures: true, chg: s.charge });
              spawnPuddle(sm, u, tx, ty, s.puddle.time + (starOn(u) && d.star.kind === 'burnLonger' ? d.star.time : 0), s.puddle.dps, s.radius);   // Zaehe Glut auch im Regen (S1-20)
            } });
        });
      }
      return true;
    },
    /* Riesige Heilwelle; mit Sternkraft zusaetzlich Schaden an Gegnern */
    healwave(sim, u, d, r) {
      const s = d.super;
      const dmg = starOn(u) && d.star.kind === 'healDamage' ? d.star.damage * u.lvlMul : 0;
      C.spawnProjectile(sim, { ownerId: u.id, team: u.team, kind: 'super', style: s.style, x: u.x, y: u.y, angle: r.a,
        speed: s.projSpeed, r: s.width / 2, range: s.range, dmg, pierce: true, heal: s.heal * u.lvlMul, rg: [s.width / 2, s.widthEnd / 2] });
      shotEvent(sim, u, s.style, u.x, u.y, r.a);
      return true;
    },
    /* Blitzeis: Einschlag mit Betaeubung, danach Eisflaeche */
    freezezone(sim, u, d, r) {
      const s = d.super, dist = s.range * r.frac;
      const tx = u.x + Math.cos(r.a) * dist, ty = u.y + Math.sin(r.a) * dist;
      const dmg = s.damage * dmgMul(u);
      C.spawnLob(sim, { ownerId: u.id, team: u.team, x0: u.x, y0: u.y, x1: tx, y1: ty, flight: s.flight, radius: s.radius,
        style: s.style, height: 1.2, src: u,
        onLand: sm => {
          C.radiusHit(sm, tx, ty, s.radius, u.team, u, dmg, { status: { kind: 'freeze', time: s.stun }, structures: true, chg: s.charge });   // Eisblock = freeze (S1-23), auch Tresore (S1-20)
          C.spawnArea(sm, { kind: 'ice', team: u.team, ownerId: u.id, x: tx, y: ty, r: s.radius, T: s.zoneTime, status: { kind: 'slow', time: 0.4, mul: s.slow } });
        } });
      return true;
    },
    /* Unsichtbar und schneller; der erste Treffer danach macht mehr Schaden */
    cloak(sim, u, d) {
      const s = d.super;
      u.cloakT = s.time;
      u.speedT = s.time; u.speedMul = s.speedMul;
      u.nextDamageMul = s.nextDamageMul;
      sim.emit('status', { unitId: u.id, status: 'cloak' });
      return true;
    },
    /* Schraubgeschuetz wird aufgestellt */
    turret(sim, u, d, r) {
      const s = d.super;
      const dist = Math.max(1, s.range * r.frac);
      const p = P.landSpot(sim.map, u.x + Math.cos(r.a) * dist, u.y + Math.sin(r.a) * dist, 0.5, u.x, u.y);
      // Nur ein Geschuetz pro Schuetze: das alte wird entfernt (S1-16)
      for (const o of sim.structures) if (o.kind === 'turret' && o.alive && o.ownerId === u.id) C.structureDeath(sim, o, null);
      const hp = Math.round(s.hp * u.lvlMul * (starOn(u) && d.star.kind === 'turretHp' ? d.star.mul : 1));
      sim.spawnStructure({ kind: 'turret', team: u.team, ownerId: u.id, x: p.x, y: p.y, r: 0.5, hp, maxHp: hp,
        facing: r.a, life: 25, rate: s.rate, turretRange: s.turretRange, projSpeed: s.projSpeed, projRadius: s.projRadius,
        damage: s.damage * u.lvlMul, nextShot: 0.35, boostT: 0, chg: s.charge });
      return true;
    },
    /* Drei Blitze nacheinander im Zielgebiet */
    strike(sim, u, d, r) {
      const s = d.super, dist = s.range * r.frac;
      const cx = u.x + Math.cos(r.a) * dist, cy = u.y + Math.sin(r.a) * dist;
      const dmg = s.damage * dmgMul(u);
      for (let i = 0; i < s.count; i++) {
        const a = sim.rng.range(0, TAU), d2 = Math.sqrt(sim.rng.next()) * s.scatter;
        const x = cx + Math.cos(a) * d2, y = cy + Math.sin(a) * d2;
        const T = s.delay + i * s.interval;
        C.spawnArea(sim, { kind: 'warn', team: u.team, ownerId: u.id, x, y, r: s.radius, T });   // Warnkreis am Boden: man kann ausweichen
        announce(sim, T, () => {   // angekuendigt: kommt auch nach dem Tod (S1-07)
          sim.emit('lightning', { x, y, r: s.radius });
          C.radiusHit(sim, x, y, s.radius, u.team, u, dmg, { structures: true, type: 'super', chg: s.charge });
          if (s.breaksWalls) C.breakTiles(sim, x, y, s.radius * 0.7);
        });
      }
      u.busyT = s.delay + s.count * s.interval;
      return true;
    },
    /* Enterhaken: zieht den ersten Gegner heran und betaeubt ihn */
    hook(sim, u, d, r) {
      const s = d.super;
      C.spawnProjectile(sim, { ownerId: u.id, team: u.team, kind: 'super', style: s.style, x: u.x, y: u.y, angle: r.a,
        speed: s.projSpeed, r: s.projRadius, range: s.range, dmg: s.damage * dmgMul(u),
        status: { kind: 'stun', time: s.stun }, chg: s.charge,
        onHit: (sm, p, t) => {
          if (!t.brawlerId || !t.alive || t.invulnT > 0 || t.air) return;   // Eisblock/Spawnschutz nicht ziehbar (S1-18)
          const o = sm.unitById(p.ownerId); if (!o) return;
          const dx = o.x - t.x, dy = o.y - t.y, dd = Math.max(0.001, Math.hypot(dx, dy));
          const k = Math.max(0, dd - 1.1);
          // Zug als kurzer Flug: ueber Wasser und Huegel, Landung auf freier Kachel (S1-18)
          sm.startAir(t, t.x + dx / dd * k, t.y + dy / dd * k, { T: 0.25, height: 0.2, event: false });
        } });
      shotEvent(sim, u, s.style, u.x, u.y, r.a);
      return true;
    }
  };
  A.SUPER = SUPER;

  /* ---------- Gadgets ---------- */
  const GADGET = {
    /* Kurzer Sprint */
    dash(sim, u, d) {
      const g = d.gadget, dir = u.mx || u.my ? Math.atan2(u.my, u.mx) : u.facing;
      const T = 0.2;
      u.dash = { t: 0, x0: u.x, y0: u.y, T, vx: Math.cos(dir) * g.dist / T, vy: Math.sin(dir) * g.dist / T, onTick: null };
      u.facing = dir;
      return true;
    },
    reload(sim, u) { u.ammo = u.maxAmmo; return true; },
    shield(sim, u, d) { C.applyStatus(u, 'shield', d.gadget.time, 1 - d.gadget.reduce); return true; },
    knock(sim, u, d) {
      const g = d.gadget;
      C.radiusHit(sim, u.x, u.y, g.radius, u.team, u, g.damage * dmgMul(u), { knock: g.knockback });
      return true;
    },
    healzone(sim, u, d) {
      const g = d.gadget;
      C.spawnArea(sim, { kind: 'heal', team: u.team, ownerId: u.id, x: u.x, y: u.y, r: g.radius, T: g.time, hps: g.hps * u.lvlMul });
      return true;
    },
    iceblock(sim, u, d) {
      const g = d.gadget;
      u.invulnT = g.time; u.invulnSpawn = false;
      u.frozenT = Math.max(u.frozenT, g.time);
      C.heal(sim, u, g.heal * u.lvlMul, u);
      return true;
    },
    overclock(sim, u, d) {
      const g = d.gadget;
      let t = null;
      for (const s of sim.structures) if (s.kind === 'turret' && s.alive && s.ownerId === u.id) { t = s; break; }
      if (t) { t.hp = t.maxHp; t.boostT = g.time; sim.emit('status', { unitId: u.id, status: 'speed' }); }
      else u.ammo = Math.min(u.maxAmmo, u.ammo + 1);
      return true;
    },
    speedboost(sim, u, d) { const g = d.gadget; u.speedT = g.time; u.speedMul = g.mul; return true; },
    mine(sim, u, d) {
      const g = d.gadget;
      sim.spawnStructure({ kind: 'mine', team: u.team, ownerId: u.id, x: u.x, y: u.y, r: 0.45, hp: 1, maxHp: 1,
        life: g.life, arm: 0.5, trigger: g.trigger, blast: g.radius, damage: g.damage * u.lvlMul });
      return true;
    },
    /* Wirbelklinge: trifft alle nahen Gegner und heilt Zack um den verursachten Schaden */
    spin(sim, u, d) {
      const g = d.gadget;
      let sum = 0;
      for (const v of sim.units) {
        if (v.team === u.team || !v.alive) continue;
        if (Math.hypot(v.x - u.x, v.y - u.y) > g.radius + v.r) continue;
        sum += C.damage(sim, v, g.damage * dmgMul(u), u, { type: 'gadget' });
      }
      if (sum > 0) C.heal(sim, u, sum, u);
      return true;
    }
  };
  A.GADGET = GADGET;

  /* ---------- Einstieg ---------- */
  function canAct(sim, u) {
    return u.alive && sim.phase === 'playing' && u.stunT <= 0 && !u.air;
  }

  /* Angriff oder Super. aim = { dx, dy, mag } oder null (Auto-Zielen). fromBuffer: Aufruf aus dem Eingabepuffer */
  A.fire = function (sim, u, type, aim, fromBuffer) {
    if (!canAct(sim, u)) return false;
    const d = u.def;
    if (u.dash) {   // Angriff waehrend des Dashs wird gepuffert statt verschluckt (S1-22)
      if (type === 'attack' && !fromBuffer) { u.attackBuf = 0.2; u.bufAim = aim; }
      return false;
    }
    if (u.frozenT > 0) return false;

    if (u.hasBall) {    // Krawallball (Modus H2): Angriff/Super des Traegers ist der Schuss, onAction liefert false ohne Ball
      if (!sim.mode.onAction) return false;
      if (type === 'attack' && u.attackT < d.attack.cooldown) return false;
      if (type === 'super' && u.superCharge < 1) return false;
      let aimObj = aim;
      if (!aimObj) { const r = resolveAim(sim, u, null, 6); aimObj = { dx: Math.cos(r.a), dy: Math.sin(r.a), mag: r.frac }; }
      if (!sim.mode.onAction(sim, u, type, aimObj)) return false;
      u.aimAngle = u.facing = Math.atan2(aimObj.dy, aimObj.dx);
      u.revealT = 1;
      if (type === 'attack') u.attackT = 0;
      else u.superCharge = 0;
      return true;
    }

    if (type === 'attack') {
      const cd = d.attack.cooldown;
      if (u.attackT < cd || u.busyT > 0) {               // Eingabepuffer: bis 0,2 s merken
        if (!fromBuffer) { u.attackBuf = 0.2; u.bufAim = aim; }
        return false;
      }
      if (u.ammo < 1) {
        if (u.noAmmoT <= 0) { u.noAmmoT = 0.6; sim.emit('noAmmo', { unitId: u.id }); }
        return false;
      }
      const r = resolveAim(sim, u, aim, d.attack.range, d.attack.projSpeed || 0, { los: d.attack.kind !== 'lob', tp: d.attack.kind === 'lob' });
      u.aimAngle = r.a; u.facing = r.a; u.revealT = 1;
      if (u.invulnSpawn) { u.invulnT = 0; u.invulnSpawn = false; }
      u.boostMul = u.nextDamageMul; u.nextDamageMul = 1;
      const ok = ATTACK[d.attack.kind](sim, u, d, r);
      u.boostMul = 1;
      if (!ok) return false;
      u.ammo -= 1; u.attackT = 0; u.attackBuf = 0; u.bufAim = null;
      u.regenBlock = 3;   // Angreifen setzt die Regeneration auf 3 s zurueck (S1-13)
      sim.emit('attack', { unitId: u.id, kind: d.attack.kind, style: d.attack.style, x: u.x, y: u.y, angle: r.a,
        aim: { dx: Math.cos(r.a), dy: Math.sin(r.a), mag: r.frac } });
      return true;
    }

    if (type === 'super') {
      if (u.superCharge < 1 || u.busyT > 0) return false;
      const tpS = ['leap', 'rain', 'freezezone', 'turret', 'strike'].includes(d.super.kind);
      const r = resolveAim(sim, u, aim, d.super.range || 8, d.super.projSpeed || 0, { los: !tpS, tp: tpS });
      u.aimAngle = r.a; u.facing = r.a; u.revealT = 1;
      if (u.invulnSpawn) { u.invulnT = 0; u.invulnSpawn = false; }
      u.boostMul = u.nextDamageMul; u.nextDamageMul = 1;
      const ok = SUPER[d.super.kind](sim, u, d, r);
      u.boostMul = 1;
      if (!ok) return false;
      u.superCharge = 0; u.regenBlock = 3;
      if (starOn(u) && d.star.kind === 'superShield') u.starState.harden = d.star.time;
      sim.emit('super', { unitId: u.id, kind: d.super.kind, style: d.super.style, x: u.x, y: u.y, angle: r.a,
        aim: { dx: Math.cos(r.a), dy: Math.sin(r.a), mag: r.frac } });
      return true;
    }
    return false;
  };

  A.gadget = function (sim, u) {
    if (!canAct(sim, u) || !gadgetOn(u) || u.frozenT > 0) return false;   // Eingefroren: keine Gadgets (S1-23)
    if (u.gadgetUses <= 0 || u.gadgetCd > 0 || u.hasBall) return false;
    const d = u.def;
    const fn = GADGET[d.gadget.kind];
    if (!fn || !fn(sim, u, d)) return false;
    u.gadgetUses -= 1;
    u.gadgetCd = d.gadget.cd;
    sim.emit('gadget', { unitId: u.id, kind: d.gadget.kind, x: u.x, y: u.y, angle: u.facing });
    return true;
  };

  /* Jeder Tick pro Einheit: Sternkraefte, Salven, Dash, Puffer, Tarnung */
  A.tickUnit = function (sim, u, dt) {
    const st = u.starState, d = u.def;
    const sOn = starOn(u);
    st.speedMul = sOn && d.star.kind === 'speed' ? d.star.mul : 1;
    st.regenMul = sOn && d.star.kind === 'regen' ? d.star.mul : 1;
    if (st.harden > 0) st.harden -= dt;
    u.noAmmoT = Math.max(0, (u.noAmmoT || 0) - dt);
    if (u.salvo && u.salvo.length) {
      const list = u.salvo, keep = [];
      for (let i = 0; i < list.length; i++) {
        const s = list[i];
        s.t -= dt;
        if (s.t <= 0) s.fn(sim, u); else keep.push(s);
      }
      u.salvo = keep;
    }
    if (u.dash) {
      const ds = u.dash;
      ds.t += dt;
      if (u.attackBuf > 0) u.attackBuf = 0.2;   // Puffer haelt im Dash, damit er nach dem Dash noch greift (S1-22)
      const r = P.moveCircle(sim.map, u.x, u.y, u.r, ds.vx * dt, ds.vy * dt);
      u.x = r.x; u.y = r.y;
      if (ds.onTick) ds.onTick(sim, u);
      if (ds.t >= ds.T) { u.dash = null; sim.emit('dash', { unitId: u.id, x0: ds.x0, y0: ds.y0, x1: u.x, y1: u.y }); }   // Dash-Ereignis (S1-11)
    }
    if (u.attackBuf > 0 && u.attackT >= d.attack.cooldown && u.busyT <= 0 && u.ammo >= 1 && !u.dash) {
      u.attackBuf = 0;
      A.fire(sim, u, 'attack', u.bufAim, true);
    }
    if (u.cloakT > 0) {                       // Tarnung fliegt auf, wenn ein Gegner nah dran ist
      const rr = d.super.revealRange || 2;
      for (const v of sim.units) {
        if (v.team !== u.team && v.alive && U.dist2(u.x, u.y, v.x, v.y) < rr * rr) { u.revealT = Math.max(u.revealT, 0.25); break; }
      }
    }
  };

  /* Welt-Ebene: Geschuetze, Minen, Lebensdauer von Strukturen */
  A.tickWorld = function (sim, dt, playing) {
    for (const s of sim.structures) {
      if (!s.alive) continue;
      if (s.life != null) { s.life -= dt; if (s.life <= 0) { C.structureDeath(sim, s, null); continue; } }
      if (!playing) continue;
      if (s.boostT > 0) s.boostT -= dt;
      if (s.kind === 'turret') updateTurret(sim, s, dt);
      else if (s.kind === 'mine') updateMine(sim, s, dt);
    }
  };

  function updateTurret(sim, s, dt) {
    s.nextShot -= dt;
    if (s.nextShot > 0) return;
    const t = sim.nearestEnemy(s, s.turretRange, { lineOfSight: true, structures: true });   // Geschuetze beschiessen auch Tresore (S1-20)
    if (!t) return;
    const a = Math.atan2(t.y - s.y, t.x - s.x);
    s.facing = a;
    C.spawnProjectile(sim, { ownerId: s.ownerId, team: s.team, kind: 'turret', style: 'turret', x: s.x, y: s.y, angle: a,
      speed: s.projSpeed, r: s.projRadius, range: s.turretRange + 1, dmg: s.damage, dmgType: 'turret', chg: s.chg });
    sim.emit('shot', { unitId: s.ownerId, style: 'turret', x: s.x, y: s.y, angle: a });
    s.nextShot = s.rate / (s.boostT > 0 ? 2 : 1);
  }

  function updateMine(sim, s, dt) {
    s.arm = Math.max(0, (s.arm || 0) - dt);
    if (s.arm > 0) return;
    for (const v of sim.units) {
      if (v.team === s.team || !v.alive || v.air) continue;
      if (Math.hypot(v.x - s.x, v.y - s.y) > s.trigger) continue;
      s.alive = false;
      sim.emit('explosion', { x: s.x, y: s.y, r: s.blast, style: 'mine' });
      C.radiusHit(sim, s.x, s.y, s.blast, s.team, s, s.damage, { knock: 1.2, structures: true, type: 'gadget' });
      C.structureDeath(sim, s, null);
      return;
    }
  }

  A.resolveAim = resolveAim;
  A.canAct = canAct;
})(typeof globalThis !== 'undefined' ? globalThis : window);
