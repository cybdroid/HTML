/* Krawall Arena - Kampf (Besitzer: H1 Engine). DOM-frei.
 * Schaden/Heilung/Tod, Status-Effekte, Projektile (mit Sweep), Wuerfe im Bogen, Flaechen (Feuer, Heilung, Eis, Warnung). */
(function (root) {
  'use strict';
  const KA = root.KA;
  const U = KA.util;
  const P = KA.Physics;
  const C = KA.Combat = {};

  /* Multiplikator auf eingehenden Schaden: Schild, Panzerung, Harte Schale */
  function takenMul(u) {
    let m = u.shieldT > 0 ? u.shieldMul : 1;          // Schild-Gadget (Dickes Fell) und Schild-Status
    if (u.starState.harden > 0) m *= 0.7;             // Harte Schale nach dem Super
    if (u.def.star.kind === 'lowHpArmor' && u.level >= KA.STAR_LEVEL && u.hp < u.maxHp * u.def.star.below) m *= 1 - u.def.star.reduce;
    return m;
  }
  C.takenMul = takenMul;

  /* Schaden an Einheit oder Struktur. opts: { knock:{dx,dy,dist}, type, status:{kind,time,mul}, revealOnHit }
   * Rueckgabe: tatsaechlich abgezogener Schaden. */
  C.damage = function (sim, target, amount, src, opts) {
    opts = opts || {};
    if (!target || !(amount > 0)) return 0;
    const killer = src && src.brawlerId !== undefined ? src : (src && src.ownerId != null ? sim.unitById(src.ownerId) : null);
    if (target.brawlerId === undefined) {           // Struktur
      if (!target.alive) return 0;
      const dmg = Math.min(target.hp, amount);
      target.hp -= amount;
      sim.emit('damage', { targetId: target.id, srcId: src ? src.id : null, amount: Math.round(amount), x: target.x, y: target.y, dmgType: opts.type || 'attack' });
      if (killer && killer.stats) killer.stats.damage += dmg;   // Tresor/Kisten zaehlen in der Statistik (S1-14)
      if (target.hp <= 0) C.structureDeath(sim, target, killer);
      return dmg;
    }
    if (!target.alive || target.invulnT > 0) return 0;
    const amt = Math.max(0, Math.round(amount * takenMul(target)));
    if (amt <= 0) return 0;
    target.hp -= amt;
    target.hurtT = 0.3;
    target.regenBlock = 3;
    if (opts.revealOnHit !== false) target.revealT = Math.max(target.revealT, 1.0);
    target.stats.taken += amt;
    if (killer && killer !== target) killer.stats.damage += amt;
    sim.emit('damage', { targetId: target.id, srcId: src ? src.id : null, amount: amt, x: target.x, y: target.y, dmgType: opts.type || 'attack' });
    if (opts.knock && opts.knock.dist > 0) C.knockUnit(sim, target, opts.knock.dx, opts.knock.dy, opts.knock.dist);
    if (opts.status) C.applyStatus(target, opts.status.kind, opts.status.time, opts.status.mul);
    if (target.hp <= 0) { target.hp = 0; C.die(sim, target, killer); }
    return amt;
  };

  C.heal = function (sim, unit, amount, src) {
    if (!unit || !unit.alive || !(amount > 0)) return 0;
    const add = Math.min(unit.maxHp - unit.hp, amount);
    if (add <= 0) return 0;
    unit.hp += add;
    if (src && src.stats) src.stats.healing += add;
    sim.emit('heal', { targetId: unit.id, amount: Math.round(add), x: unit.x, y: unit.y });
    return add;
  };

  /* Besitzer eines Geschosses/einer Wirkung (Einheit oder Struktur mit ownerId) */
  C.ownerOf = function (sim, src) {
    if (!src) return null;
    if (src.brawlerId !== undefined) return src;
    return src.ownerId != null ? sim.unitById(src.ownerId) : null;
  };

  /* Super-Ladung: src laedt amount je wirksamem Treffer auf einen GEGNER (S1-06); Strukturen nur mit halbem Wert.
   * amount 0 = laedt nicht. Meldet 'superReady' genau beim Uebergang auf volle Ladung (S1-11). */
  C.charge = function (sim, src, amount, target) {
    if (!src || src.brawlerId === undefined || !(amount > 0) || !target || target.team === src.team) return;
    const a = target.brawlerId === undefined ? amount * 0.5 : amount;
    const before = src.superCharge;
    src.superCharge = Math.min(1, before + a);
    if (before < 1 && src.superCharge >= 1 && sim) sim.emit('superReady', { unitId: src.id });
  };

  /* Statuseffekte. kind: slow | stun | freeze | shield | speed | cloak | burn.
   * Meldet 'status' genau dann, wenn der Effekt vorher nicht aktiv war (S1-11). */
  function applyStatusRaw(u, kind, time, mul) {
    time = time || 0;
    switch (kind) {
      case 'slow': u.slowMul = Math.min(u.slowMul < 1 ? u.slowMul : 1, mul == null ? 0.5 : mul); u.slowT = Math.max(u.slowT, time); break;
      case 'stun': u.stunT = Math.max(u.stunT, time); break;
      case 'freeze': u.frozenT = Math.max(u.frozenT, time); break;
      case 'shield': u.shieldT = Math.max(u.shieldT, time); u.shieldMul = mul == null ? 0.55 : mul; break;
      case 'speed': u.speedT = Math.max(u.speedT, time); u.speedMul = mul == null ? 1.3 : mul; break;
      case 'cloak': u.cloakT = Math.max(u.cloakT, time); break;
      case 'burn': u.burnT = Math.max(u.burnT, time); break;
    }
    return u;
  }
  C.applyStatus = function (u, kind, time, mul) {
    const was = kind === 'slow' ? u.slowT : kind === 'stun' ? u.stunT : kind === 'freeze' ? u.frozenT : kind === 'shield' ? u.shieldT
      : kind === 'speed' ? u.speedT : kind === 'cloak' ? u.cloakT : kind === 'burn' ? u.burnT : 0;
    applyStatusRaw(u, kind, time, mul);
    if (!(was > 0) && C._cur) C._cur.emit('status', { unitId: u.id, status: kind });
    return u;
  };

  /* Tod: Respawn-Zeit, Statistik, Kristalle (alle) und Kraftwuerfel (Showdown) fallen lassen, Modus-Hook.
   * Laufende Salven enden; bereits angekuendigte Einschlaege (sim.delayed) kommen trotzdem an (S1-07). */
  C.die = function (sim, u, killer) {
    if (!u.alive) return;
    u.alive = false; u.hp = 0; u.air = null; u.dash = null; u.z = 0;
    u.salvo = null; u.busyT = 0; u.attackBuf = 0; u.bufAim = null;
    u.deathOrder = ++sim._deaths;
    u.stats.deaths++;
    const respawnOn = !!sim.mode.respawn;
    u.respawnT = respawnOn ? (sim.mode.respawnTime || 3) : 0;
    if (killer && killer !== u && killer.team !== u.team) killer.stats.kills++;
    // Alle Kristalle fallen lassen (nicht nur 12, S1-21)
    const n = u.gems;
    for (let i = 0; i < n; i++) {
      const a = (i / Math.max(1, n)) * U.TAU + sim.rng.range(0, 0.5);
      const d = sim.rng.range(0.6, 1.4);
      sim.spawnPickup({ kind: 'gem', x: u.x + Math.cos(a) * d, y: u.y + Math.sin(a) * d, z: 0, throwFrom: { x: u.x, y: u.y } });
    }
    u.gems = 0;
    // Showdown: ein Besiegter laesst die Haelfte seiner Kraftwuerfel fallen (aufgerundet, mind. 1)
    if (sim.mode.id === 'showdown' && u.cubes > 0) {
      const k = Math.min(u.cubes, Math.max(1, Math.ceil(u.cubes / 2)));
      for (let i = 0; i < k; i++) {
        const a = (i / k) * U.TAU + sim.rng.range(0, 0.5), d = sim.rng.range(0.6, 1.4);
        sim.spawnPickup({ kind: 'cube', x: u.x + Math.cos(a) * d, y: u.y + Math.sin(a) * d, z: 0, throwFrom: { x: u.x, y: u.y } });
      }
      u.cubes -= k;
      u.cubeMul = 1 + 0.1 * u.cubes;
    }
    sim.emit('death', { unitId: u.id, killerId: killer ? killer.id : null, x: u.x, y: u.y });
    if (killer && killer !== u && killer.team !== u.team && killer.def.star.kind === 'killHeal' && killer.level >= KA.STAR_LEVEL) {
      C.heal(sim, killer, killer.def.star.heal, killer);
    }
    if (sim.mode.onDeath) sim.mode.onDeath(sim, u, killer || null);
  };

  C.structureDeath = function (sim, s, killer) {
    if (!s.alive) return;
    s.alive = false; s.hp = 0;
    sim.emit('structureDeath', { id: s.id, kind: s.kind, x: s.x, y: s.y });
    if (sim.mode.onStructureDeath) sim.mode.onStructureDeath(sim, s, killer || null);
  };

  /* Wirkung in Kreis: Gegner (alle Teams ungleich `team`), Strukturen eingeschlossen */
  C.radiusHit = function (sim, x, y, r, team, src, dmg, opts) {
    let n = 0;
    for (const v of sim.units) {
      if (v.team === team || !v.alive || v.air) continue;
      const d = Math.hypot(v.x - x, v.y - y);
      if (d > r + v.r) continue;
      const dd = Math.max(0.001, d);
      const knock = opts && opts.knock ? { dx: (v.x - x) / dd, dy: (v.y - y) / dd, dist: opts.knock } : null;
      const dealt = C.damage(sim, v, dmg, src, { knock, status: opts && opts.status, type: opts && opts.type, revealOnHit: false });
      if (dealt > 0 && opts && opts.chg) C.charge(sim, C.ownerOf(sim, src), opts.chg, v);   // nur wirksame Treffer (S1-06)
      n++;
    }
    if (opts && opts.structures) {
      for (const s of sim.structures) {
        if (s.team === team || !s.alive) continue;
        if (Math.hypot(s.x - x, s.y - y) > r + s.r) continue;
        const dealt = C.damage(sim, s, dmg, src, { type: opts.type });
        if (dealt > 0 && opts.chg) C.charge(sim, C.ownerOf(sim, src), opts.chg, s);
        n++;
      }
    }
    return n;
  };

  /* Kachelbruch im Radius (Mauern, Kisten, Gebuesch) */
  C.breakTiles = function (sim, x, y, r) {
    const m = sim.map;
    let count = 0;
    const x0 = Math.floor(x - r), x1 = Math.floor(x + r), y0 = Math.floor(y - r), y1 = Math.floor(y + r);
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
      const t = m.get(tx, ty);
      if (!KA.tileBreakable(t)) continue;
      const cx = KA.util.clamp(x, tx, tx + 1), cy = KA.util.clamp(y, ty, ty + 1);
      if ((x - cx) * (x - cx) + (y - cy) * (y - cy) > r * r) continue;
      m.set(tx, ty, KA.T.FLOOR);
      sim.emit('tileBreak', { tx, ty, tile: t });
      count++;
    }
    return count;
  };

  /* Geschoss erzeugen. opts: { ownerId, team, kind, style, x, y, angle|vx/vy, speed, r, range, dmg, dmgMin,
   *   pierce, bounces, bounceRange, breaksWalls, knock, status, dmgType, split:{count,dmg,range,speed,style}, onHit } */
  C.spawnProjectile = function (sim, o) {
    const sp = o.speed == null ? 10 : o.speed;
    const a = o.angle == null ? 0 : o.angle;
    const p = {
      id: sim._newId(), ownerId: o.ownerId, team: o.team, kind: o.kind || 'shot', style: o.style || 'shot',
      x: o.x, y: o.y, px: o.x, py: o.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp,
      r: o.r || 0.2, z: 0, traveled: 0, range: o.range || 8, w: o.w || 0,
      dmg: o.dmg || 0, dmgMin: o.dmgMin == null ? null : o.dmgMin, speed: sp,
      pierce: !!o.pierce, bounces: o.bounces || 0, bounceRange: o.bounceRange || 4,
      breaksWalls: !!o.breaksWalls, knock: o.knock || 0, status: o.status || null, chg: o.chg || 0,
      dmgType: o.dmgType || 'attack', split: o.split || null, onHit: o.onHit || null,
      hitIds: o.hit ? o.hit.slice() : [], dead: false, rg: o.rg || null
    };
    if (o.vx != null) { p.vx = o.vx; p.vy = o.vy; p.speed = Math.hypot(p.vx, p.vy); }
    sim.projectiles.push(p);
    return p;
  };

  /* Ein Geschoss mit Bogen (Wuerfe): landet bei k=1 und ruft onLand */
  C.spawnLob = function (sim, o) {
    const l = {
      id: sim._newId(), ownerId: o.ownerId, team: o.team, style: o.style || 'flask',
      x0: o.x0, y0: o.y0, x1: o.x1, y1: o.y1, t: 0, T: Math.max(0.05, o.flight || 0.8),
      radius: o.radius || 1.2, x: o.x0, y: o.y0, z: 0, px: o.x0, py: o.y0, pz: 0,
      height: o.height == null ? 1.6 : o.height, onLand: o.onLand || null, dead: false, src: o.src || null
    };
    sim.lobs.push(l);
    return l;
  };

  /* Flaeche am Boden: kind fire|heal|ice|warn|gas. opts: { r, T, dps, hps, tickT, status, onEnd, team, ownerId, style } */
  C.spawnArea = function (sim, o) {
    const a = {
      id: sim._newId(), ownerId: o.ownerId, team: o.team, kind: o.kind, style: o.style || o.kind,
      x: o.x, y: o.y, r: o.r || 1.5, t: 0, T: o.T == null ? 3 : o.T, dps: o.dps || 0, hps: o.hps || 0,
      tickT: 0, status: o.status || null, onEnd: o.onEnd || null, dead: false, dmg: o.dmg || 0
    };
    sim.areas.push(a);
    return a;
  };

  /* Projektil-Schritt: Sweep gegen Wande, Treffer auf Gegner, Bouncing, Split, Reichweite */
  function stepProjectiles(sim, dt) {
    const list = sim.projectiles;
    const map = sim.map;
    const n = list.length, rev = !!sim._rev;   // Richtung wechselt pro Tick (reihenfolgeneutral)
    for (let idx = 0; idx < n; idx++) {
      const p = list[rev ? n - 1 - idx : idx];
      if (p.dead) continue;
      p.px = p.x; p.py = p.y;
      const full = Math.hypot(p.vx, p.vy) * dt;
      if (full <= 0) continue;
      const len = Math.min(full, Math.max(0, p.range - p.traveled));
      if (len <= 0) { endProj(sim, p, 'range'); continue; }
      const k = len / full;
      const ex = p.x + p.vx * dt * k, ey = p.y + p.vy * dt * k;
      const wt = P.sweepWall(map, p.x, p.y, ex, ey, 0, KA.tileBlocksShot);
      if (wt >= 0) {
        p.x = p.x + (ex - p.x) * wt; p.y = p.y + (ey - p.y) * wt;
        p.traveled += len * wt;
        if (p.breaksWalls) C.breakTiles(sim, p.x, p.y, 0.9);
        if (p.split) splitProj(sim, p, p.x, p.y);
        endProj(sim, p, 'wall');
        continue;
      }
      p.x = ex; p.y = ey; p.traveled += len;
      if (p.rg) p.r = U.lerp(p.rg[0], p.rg[1], U.clamp(p.traveled / Math.max(0.01, p.range), 0, 1));
      checkProjHits(sim, p);
      if (p.dead) continue;
      if (p.traveled >= p.range - 1e-6) endProj(sim, p, 'range');
    }
  }

  function endProj(sim, p, reason) {
    if (p.dead) return;
    p.dead = true;
    sim.emit('projEnd', { x: p.x, y: p.y, style: p.style, reason });
  }

  /* Alle Treffer entlang des Segments (px,py)->(x,y), in Reihenfolge der Entfernung */
  function checkProjHits(sim, p) {
    const hitsList = [];
    const friendly = p.heal != null;                  // Heilwelle: trifft Verbuendete (heilen) und Gegner (Schaden)
    for (const v of sim.units) {
      if (!v.alive || v.air || p.hitIds.indexOf(v.id) >= 0) continue;
      if (v.team === p.team && !friendly) continue;
      if (v.team !== p.team && v.cloakT > 0 && v.revealT <= 0) continue;   // Tarnung verdeckt; Gebuesch nicht (S1-04)
      if (!P.lineClear(sim.map, p.px, p.py, v.x, v.y)) continue;           // Wand verdeckt (S1-10)
      const d = U.segDist(v.x, v.y, p.px, p.py, p.x, p.y);
      if (d < p.r + v.r) hitsList.push({ t: v, d: Math.hypot(v.x - p.px, v.y - p.py) });
    }
    if (p.hitStructures !== false) {
      for (const s of sim.structures) {
        if (s.team === p.team || !s.alive || p.hitIds.indexOf(s.id) >= 0) continue;
        const d = U.segDist(s.x, s.y, p.px, p.py, p.x, p.y);
        if (d < p.r + s.r) hitsList.push({ t: s, d: Math.hypot(s.x - p.px, s.y - p.py) });
      }
    }
    if (!hitsList.length) return;
    hitsList.sort((a, b) => a.d - b.d);
    for (const h of hitsList) {
      if (p.dead) break;
      onProjHit(sim, p, h.t);
    }
  }

  function onProjHit(sim, p, target) {
    p.hitIds.push(target.id);
    const owner = sim.unitById(p.ownerId);
    const dx = target.x - p.x, dy = target.y - p.y, dd = Math.max(0.001, Math.hypot(dx, dy));
    sim.emit('hit', { x: p.x, y: p.y, style: p.style, targetId: target.id, ownerId: p.ownerId });
    if (p.heal != null && target.team === p.team) {
      if (target.brawlerId !== undefined) C.heal(sim, target, p.heal, owner);
    } else {
      let dmg = p.dmg;
      if (p.dmgMin != null) dmg = U.lerp(p.dmgMin, p.dmg, U.clamp(p.traveled / Math.max(0.01, p.range), 0, 1));
      const knock = p.knock > 0 ? { dx: dx / dd, dy: dy / dd, dist: p.knock } : null;
      let dealt = 0;
      if (dmg > 0) dealt = C.damage(sim, target, dmg, owner || p, { knock, status: p.status, type: p.dmgType });
      else if (p.status && target.brawlerId !== undefined) C.applyStatus(target, p.status.kind, p.status.time, p.status.mul);
      if (dealt > 0 && p.chg && owner) C.charge(sim, owner, p.chg, target);   // nur wirksame Treffer laden (S1-06)
    }
    if (p.onHit) p.onHit(sim, p, target);
    if (p.split && !p.pierce) splitProj(sim, p, p.x, p.y);
    if (p.bounces > 0) {
      const nxt = nextBounceTarget(sim, p, p.x, p.y);
      if (nxt) {
        p.bounces--;
        const ax = nxt.x - p.x, ay = nxt.y - p.y, al = Math.max(0.001, Math.hypot(ax, ay));
        p.vx = ax / al * p.speed; p.vy = ay / al * p.speed;
        p.range = Math.max(p.range, p.traveled + 1.5);
        return;
      }
    }
    if (!p.pierce) endProj(sim, p, 'hit');
  }

  function nextBounceTarget(sim, p, x, y) {
    let best = null, bd = p.bounceRange * p.bounceRange;
    for (const v of sim.units) {
      if (v.team === p.team || !v.alive || p.hitIds.indexOf(v.id) >= 0) continue;
      if (!sim.canSee(p.team, v)) continue;
      const d2 = U.dist2(x, y, v.x, v.y);
      if (d2 < bd) { bd = d2; best = v; }
    }
    return best;
  }

  /* Kartaetsche: zerplatzt in Splitter (gleichmaessig verteilt) */
  function splitProj(sim, p, x, y) {
    const s = p.split; if (!s || p.didSplit) return;
    p.didSplit = true;
    for (let i = 0; i < s.count; i++) {
      const a = (i / s.count) * U.TAU + (p.id % 7) * 0.05;
      C.spawnProjectile(sim, {
        ownerId: p.ownerId, team: p.team, kind: 'split', style: s.style || 'shardSmall',
        x, y, angle: a, speed: s.speed || 12, r: 0.15, range: s.range || 2.6, dmg: s.dmg || 0,
        dmgType: p.dmgType, status: p.status, pierce: false, chg: s.chg || 0, hit: p.hitIds
      });
      sim.emit('shot', { unitId: p.ownerId, style: s.style || 'shardSmall', x, y, angle: a });
    }
    p.split = null;
  }

  function stepLobs(sim, dt) {
    for (const l of sim.lobs) {
      if (l.dead) continue;
      l.t += dt; l.px = l.x; l.py = l.y; l.pz = l.z;
      const k = Math.min(1, l.t / l.T);
      l.x = U.lerp(l.x0, l.x1, k); l.y = U.lerp(l.y0, l.y1, k);
      l.z = Math.sin(Math.PI * k) * l.height;
      if (k >= 1) {
        l.dead = true; l.z = 0;
        sim.emit('explosion', { x: l.x1, y: l.y1, r: l.radius, style: l.style });
        if (l.onLand) l.onLand(sim, l);
      }
    }
  }

  function stepAreas(sim, dt) {
    for (const a of sim.areas) {
      if (a.dead) continue;
      a.t += dt; a.tickT += dt;
      if (a.kind === 'fire' && a.tickT >= 0.4) {
        a.tickT -= 0.4;
        const src = sim.unitById(a.ownerId) || null;
        for (const v of sim.units) {
          if (v.team === a.team || !v.alive || v.air) continue;
          if (Math.hypot(v.x - a.x, v.y - a.y) > a.r + v.r) continue;
          C.damage(sim, v, a.dps * 0.4, src, { type: 'fire', revealOnHit: false });
          C.applyStatus(v, 'burn', 0.5);
          if (a.status) C.applyStatus(v, a.status.kind, a.status.time, a.status.mul);
        }
        for (const s of sim.structures) {   // Pfuetzen schaden auch Tresoren und Kisten (S1-20)
          if (s.team === a.team || !s.alive) continue;
          if (Math.hypot(s.x - a.x, s.y - a.y) > a.r + s.r) continue;
          C.damage(sim, s, a.dps * 0.4, src, { type: 'fire' });
        }
      } else if (a.kind === 'heal' && a.tickT >= 0.2) {
        a.tickT -= 0.2;
        const src = sim.unitById(a.ownerId) || null;
        for (const v of sim.units) {
          if (v.team !== a.team || !v.alive) continue;
          if (Math.hypot(v.x - a.x, v.y - a.y) > a.r + v.r) continue;
          C.heal(sim, v, a.hps * 0.2, src);
        }
      } else if (a.kind === 'ice' && a.tickT >= 0.2) {
        a.tickT -= 0.2;
        for (const v of sim.units) {
          if (v.team === a.team || !v.alive || v.air) continue;
          if (Math.hypot(v.x - a.x, v.y - a.y) > a.r + v.r) continue;
          C.applyStatus(v, 'slow', 0.35, a.status && a.status.mul != null ? a.status.mul : 0.4);
        }
      }
      if (a.kind === 'warn' && a.t >= a.T) {
        a.dead = true;
        if (a.onEnd) a.onEnd(sim, a);
      } else if (a.t >= a.T) a.dead = true;
    }
  }

  C.tickWorld = function (sim, dt) {
    stepProjectiles(sim, dt);
    stepLobs(sim, dt);
    stepAreas(sim, dt);
  };

  /* Einheit wird durch Stoss/Rueckstoss bewegt (mit Kollision, nie in einer Wand) */
  C.knockUnit = function (sim, u, dx, dy, dist) {
    if (u.air) return;
    const r = P.moveCircle(sim.map, u.x, u.y, u.r, dx * dist, dy * dist);
    u.x = r.x; u.y = r.y;
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
