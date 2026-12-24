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
  function resolveAim(sim, u, aim, range, spd) {
    if (aim && (aim.dx || aim.dy)) {
      const m = Math.hypot(aim.dx, aim.dy) || 1;
      const frac = U.clamp(aim.mag == null ? 1 : aim.mag, 0.25, 1);
      return { a: Math.atan2(aim.dy / m, aim.dx / m), frac, auto: false };
    }
    const t = sim.autoAim(u, range, spd || 0);
    // Projektile fliegen auf Auto-Zielen die volle Reichweite (sonst bleiben sie vor einem zurueckweichenden Ziel stehen)
    const frac = spd > 0 ? 1 : U.clamp(t.mag, 0.35, 1);
    return { a: Math.atan2(t.dy, t.dx), frac, auto: true };
  }

  /* Kegel vor der Einheit (Nahkampf): Treffer innerhalb Laenge und Breite */
  function coneHit(sim, u, a, len, width, dmg, opts) {
    const cx = Math.cos(a), cy = Math.sin(a);
    let n = 0;
    for (const v of sim.units) {
      if (v.team === u.team || !v.alive || v.air || !sim.canSee(u.team, v)) continue;
      const dx = v.x - u.x, dy = v.y - u.y;
      const along = dx * cx + dy * cy;
      if (along < -v.r || along > len + v.r) continue;
      const lat = Math.abs(-dx * cy + dy * cx);
      if (lat > width / 2 + v.r) continue;
      const dd = Math.max(0.001, Math.hypot(dx, dy));
      C.damage(sim, v, dmg, u, { knock: opts && opts.knock ? { dx: dx / dd, dy: dy / dd, dist: opts.knock } : null, status: opts && opts.status, type: opts && opts.type });
      if (opts && opts.chg) C.charge(sim, u, opts.chg, v);
      sim.emit('hit', { x: v.x, y: v.y, style: opts && opts.style || 'punch', targetId: v.id, ownerId: u.id });
      n++;
    }
    return n;
  }

  /* ---------- Angriffsarten ---------- */
  const ATTACK = {
    /* Fächer aus Sternsplittern, naehe = mehr Schaden */
    spread(sim, u, d, r) {
      const at = d.attack, n = at.count, spread = (at.spread || 30) * DEG;
      const rng = at.range * r.frac;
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
      const at = d.attack, rng = at.range * r.frac;
      for (let i = 0; i < at.count; i++) {
        schedule(u, i * at.interval, () => {
          if (!u.alive) return;
          const a = r.a;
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
        speed: at.projSpeed, r: at.width / 2, range: at.range * r.frac, dmg: at.damage * dmgMul(u), pierce: true, chg: at.charge });
      shotEvent(sim, u, at.style, u.x, u.y, r.a);
      return true;
    },
    /* Eislanze: durchdringt und verlangsamt */
    pierce(sim, u, d, r) {
      const at = d.attack;
      C.spawnProjectile(sim, { ownerId: u.id, team: u.team, kind: 'attack', style: at.style, x: u.x, y: u.y, angle: r.a,
        speed: at.projSpeed, r: at.projRadius, range: at.range * r.frac, dmg: at.damage * dmgMul(u), pierce: true, chg: at.charge,
        status: { kind: 'slow', time: at.slowTime, mul: at.slow } });
      shotEvent(sim, u, at.style, u.x, u.y, r.a);
      return true;
    },
    /* Sprint durch die Gegner: trifft alle auf der Strecke, einmal pro Gegner */
    dash(sim, u, d, r) {
      const at = d.attack;
      const dist = at.range * r.frac;
      const vx = Math.cos(r.a), vy = Math.sin(r.a);
      const hit = new Set();
      const dmg = at.damage * dmgMul(u);
      u.dash = { t: 0, T: at.dashTime, vx: vx * dist / at.dashTime, vy: vy * dist / at.dashTime, hit,
        onTick: (s, self) => {
          for (const v of s.units) {
            if (v.team === self.team || !v.alive || hit.has(v.id)) continue;
            if (U.segDist(v.x, v.y, self.px, self.py, self.x, self.y) > at.width / 2 + v.r) continue;
            hit.add(v.id);
            C.damage(s, v, dmg, self, { knock: { dx: vx, dy: vy, dist: 0.6 }, type: 'attack' });
            C.charge(s, self, at.charge, v);
            s.emit('hit', { x: v.x, y: v.y, style: at.style, targetId: v.id, ownerId: self.id });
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
        speed: at.projSpeed, r: at.projRadius, range: at.range * r.frac + 2, dmg: at.damage * dmgMul(u),
        bounces: at.bounces, bounceRange: at.bounceRange, chg: at.charge });
      shotEvent(sim, u, at.style, u.x, u.y, r.a);
      return true;
    },
    /* Scharfschuss, Schaden steigt mit der Entfernung */
    sniper(sim, u, d, r) {
      const at = d.attack;
      let dmg = at.damage * dmgMul(u);
      if (starOn(u) && u.def.star.kind === 'bushDamage' && u.inBush) dmg += u.def.star.damage * dmgMul(u);
      C.spawnProjectile(sim, { ownerId: u.id, team: u.team, kind: 'attack', style: at.style, x: u.x, y: u.y, angle: r.a,
        speed: at.projSpeed, r: at.projRadius, range: at.range * r.frac, dmg, dmgMin: at.minDamage * dmgMul(u), chg: at.charge });
      shotEvent(sim, u, at.style, u.x, u.y, r.a);
      return true;
    },
    /* Kugel zerplatzt in sechs Splitter */
    split(sim, u, d, r) {
      const at = d.attack;
      C.spawnProjectile(sim, { ownerId: u.id, team: u.team, kind: 'attack', style: at.style, x: u.x, y: u.y, angle: r.a,
        speed: at.projSpeed, r: at.projRadius, range: at.range * r.frac, dmg: at.damage * dmgMul(u), chg: at.charge,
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
      const s = d.super, n = s.count, spread = s.spread * DEG, rng = s.range * r.frac;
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
      const s = d.super;
      for (let i = 0; i < s.count; i++) {
        schedule(u, i * s.interval, () => {
          if (!u.alive) return;
          C.spawnProjectile(sim, { ownerId: u.id, team: u.team, kind: 'super', style: s.style, x: u.x, y: u.y, angle: r.a,
            speed: s.projSpeed, r: s.projRadius, range: s.range * r.frac, dmg: s.damage * dmgMul(u), pierce: true, breaksWalls: s.breaksWalls, chg: s.charge });
          shotEvent(sim, u, s.style, u.x, u.y, r.a);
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
      const dmg = s.damage * dmgMul(u);
      for (let i = 0; i < s.count; i++) {
        const a = sim.rng.range(0, TAU), d2 = Math.sqrt(sim.rng.next()) * s.scatter;
        const tx = cx + Math.cos(a) * d2, ty = cy + Math.sin(a) * d2;
        const delay = i * 0.12;
        schedule(u, delay, () => {
          if (!u.alive) return;
          C.spawnLob(sim, { ownerId: u.id, team: u.team, x0: u.x, y0: u.y, x1: tx, y1: ty, flight: s.flight, radius: s.radius,
            style: s.style, height: 2.4, src: u,
            onLand: sm => {
              C.radiusHit(sm, tx, ty, s.radius, u.team, u, dmg, { structures: true, chg: s.charge });
              spawnPuddle(sm, u, tx, ty, s.puddle.time, s.puddle.dps, s.radius);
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
        speed: s.projSpeed, r: s.widthEnd / 2, range: s.range * r.frac, dmg, pierce: true, heal: s.heal * u.lvlMul });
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
          C.radiusHit(sm, tx, ty, s.radius, u.team, u, dmg, { status: { kind: 'stun', time: s.stun }, chg: s.charge });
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
      const p = P.freeSpot(sim.map, u.x + Math.cos(r.a) * dist, u.y + Math.sin(r.a) * dist, 0.5, 3);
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
        schedule(u, s.delay + i * s.interval, () => {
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
        speed: s.projSpeed, r: s.projRadius, range: s.range * r.frac, dmg: s.damage * dmgMul(u),
        status: { kind: 'stun', time: s.stun }, chg: s.charge,
        onHit: (sm, p, t) => {
          if (!t.brawlerId || !t.alive) return;
          const o = sm.unitById(p.ownerId); if (!o) return;
          const dx = o.x - t.x, dy = o.y - t.y, dd = Math.max(0.001, Math.hypot(dx, dy));
          C.knockUnit(sm, t, dx / dd, dy / dd, Math.max(0, dd - 1.1));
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
      u.dash = { t: 0, T, vx: Math.cos(dir) * g.dist / T, vy: Math.sin(dir) * g.dist / T, onTick: null };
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
    if (!canAct(sim, u) || u.dash) return false;
    const d = u.def;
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
      const r = resolveAim(sim, u, aim, d.attack.range, d.attack.projSpeed || 0);
      u.aimAngle = r.a; u.facing = r.a; u.revealT = 1;
      if (u.invulnSpawn) { u.invulnT = 0; u.invulnSpawn = false; }
      u.boostMul = u.nextDamageMul; u.nextDamageMul = 1;
      const ok = ATTACK[d.attack.kind](sim, u, d, r);
      u.boostMul = 1;
      if (!ok) return false;
      u.ammo -= 1; u.attackT = 0; u.attackBuf = 0; u.bufAim = null;
      sim.emit('attack', { unitId: u.id, kind: d.attack.kind, style: d.attack.style, x: u.x, y: u.y, angle: r.a,
        aim: { dx: Math.cos(r.a), dy: Math.sin(r.a), mag: r.frac } });
      return true;
    }

    if (type === 'super') {
      if (u.superCharge < 1 || u.busyT > 0) return false;
      const r = resolveAim(sim, u, aim, d.super.range || 8, d.super.projSpeed || 0);
      u.aimAngle = r.a; u.facing = r.a; u.revealT = 1;
      if (u.invulnSpawn) { u.invulnT = 0; u.invulnSpawn = false; }
      u.boostMul = u.nextDamageMul; u.nextDamageMul = 1;
      const ok = SUPER[d.super.kind](sim, u, d, r);
      u.boostMul = 1;
      if (!ok) return false;
      u.superCharge = 0;
      if (starOn(u) && d.star.kind === 'superShield') u.starState.harden = d.star.time;
      sim.emit('super', { unitId: u.id, kind: d.super.kind, style: d.super.style, x: u.x, y: u.y, angle: r.a,
        aim: { dx: Math.cos(r.a), dy: Math.sin(r.a), mag: r.frac } });
      return true;
    }
    return false;
  };

  A.gadget = function (sim, u) {
    if (!canAct(sim, u) || !gadgetOn(u)) return false;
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
      const r = P.moveCircle(sim.map, u.x, u.y, u.r, ds.vx * dt, ds.vy * dt);
      u.x = r.x; u.y = r.y;
      if (ds.onTick) ds.onTick(sim, u);
      if (ds.t >= ds.T) u.dash = null;
    }
    if (u.attackBuf > 0 && u.attackT >= d.attack.cooldown && u.busyT <= 0 && u.ammo >= 1) {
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
    const t = sim.nearestEnemy(s, s.turretRange, { lineOfSight: true });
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
