/* Krawall Arena - Bot-KI (Besitzer: H2). KA.BotManager.create(sim) -> { tick(dt) }.
 * Steuert alle Einheiten mit isBot. Nutzt nur dieselben Methoden wie der Spieler:
 * setMove, fireAttack, fireSuper, useGadget. Wahrnehmung nur ueber sim.canSee (Gebuesch) und Sichtlinien.
 * Menschliches Verhalten: Reaktionszeit und Zielfehler nach skill, Vorhalten bei Projektilen, Feuerpausen,
 * Ausweichen vor Geschossen, Rueckzug bei wenig Leben, Abstand nach Reichweite, Stuck-Erkennung. */
(function (root) {
  'use strict';
  const KA = root.KA, U = KA.util, N = KA.Nav;

  /* Anteil der Reichweite, auf dem die Klasse kaempft (Abstand halten vs. reinlaufen) */
  const RATIO = { dmg: 0.62, sniper: 0.9, tank: 0.12, lob: 0.7, support: 0.45, control: 0.7, assassin: 0.15, fighter: 0.4 };
  /* Klassen, die bei zu grosser Naehe zurueckweichen */
  const RANGED = { dmg: true, sniper: true, lob: true, control: true, support: true };
  /* Angriffsarten ohne Sichtlinienpruefung (Wurf, Nahkampf, Sprung, Dash) */
  const NO_LOS = { melee: true, dash: true, lob: true, leap: true, slam: true };

  /* Bot-Stellschrauben (Reaktion, Zielfehler, Feuerpause) kommen aus KA.Matchmaking.TUNE */
  const T = () => KA.Matchmaking.TUNE;
  const DV = { x: 0, y: 0 };
  const ZERO = { x: 0, y: 0 };

  function norm(x, y) {
    const l = Math.hypot(x, y);
    return l < 1e-6 ? { x: 0, y: 0 } : { x: x / l, y: y / l };
  }

  KA.BotManager = {
    create(sim) {
      const rng = new KA.RNG(sim.seed != null ? sim.seed * 31 + 7 : undefined);
      const mode = typeof sim.mode === 'string' ? KA.Modes[sim.mode] : sim.mode;
      const brains = new Map();
      let grid = null, gridT = -99;
      const homeCache = {};

      function home(team) {
        if (homeCache[team]) return homeCache[team];
        const pts = (sim.map.spawns[team] || []).map(p => ({ x: Number.isInteger(p.x) ? p.x + 0.5 : p.x, y: Number.isInteger(p.y) ? p.y + 0.5 : p.y }));
        const h = pts.length
          ? { x: pts.reduce((a, p) => a + p.x, 0) / pts.length, y: pts.reduce((a, p) => a + p.y, 0) / pts.length }
          : { x: sim.map.w / 2, y: sim.map.h / 2 };
        homeCache[team] = h;
        return h;
      }

      function newBrain(u) {
        return {
          side: rng.next() < 0.5 ? -1 : 1,
          strafeDir: rng.next() < 0.5 ? -1 : 1, strafeT: 0,
          think: rng.next() * 0.2, lastThink: -1,
          mx: 0, my: 0,
          path: null, pathGoal: null, pathT: 0, wp: 0,
          target: null, targetKey: null, reactT: 0,
          range: 6, speed: 12, aimErr: T().aimBase + (1 - u.skill) * T().aimSpan,
          wantFire: false, wantSuper: false, wantGadget: false,
          superTgt: null, superRange: 6,
          holdT: 0, superHold: 0, gadgetT: 0,
          retreat: false, heal: false, kick: null,
          lx: u.x, ly: u.y, stuckT: 0, unstuckT: 0, ux: 0, uy: 0
        };
      }

      /* Ziel: sichtbare Gegner (Gebuesch beachten), sonst Gebaeude in Reichweite.
       * Bis zu welcher Entfernung man sich anlaufen laesst: im Showdown vorsichtiger (wer zuerst laeuft, stirbt zuerst). */
      /* Showdown: nur kaempfen, wenn im Vorteil (Leben, Wuerfel, Reichweite), der Gegner verletzt ist
       * oder man selbst gerade getroffen wird. Sonst weicht man aus. */
      function sdGate(u, e) {
        const hu = u.hp / u.maxHp, he = e.hp / e.maxHp;
        if ((u.hurtT || 0) > 0 && u.skill >= T().sdRespondSkill) return true;   // schwache Bots wehren sich nicht sofort
        if (he <= 0.45) return true;
        if (hu - he >= 0.25) return true;
        if ((u.cubes || 0) - (e.cubes || 0) >= 2) return true;
        return (def2range(u) - def2range(e)) >= 2;
      }
      function def2range(v) { const d = v.def || KA.BRAWLERS[v.brawlerId]; return d.attack.range || 6; }

      /* Naechstes Gebuschfeld, das von sichtbaren Gegnern mindestens 5 Kacheln entfernt liegt */
      function healSpot(u) {
        const list = sim.modeState && sim.modeState.bushes;
        if (!list || !list.length) return null;
        let best = null, bd = 1e9;
        for (const q of list) {
          const d = Math.hypot(q.x - u.x, q.y - u.y);
          if (d >= bd) continue;
          const gz = sim.modeState && sim.modeState.gas;
          if (gz && gz.on && !(q.x > gz.x0 && q.x < gz.x1 && q.y > gz.y0 && q.y < gz.y1)) continue;
          let ok = true;
          for (const e of sim.units) {
            if (!e.alive || e.team === u.team) continue;
            if (Math.hypot(e.x - q.x, e.y - q.y) < 5) { ok = false; break; }
          }
          if (ok) { bd = d; best = q; }
        }
        return best;
      }

      function pickTarget(u, range, healing) {
        let best = null, bs = 1e9;
        const isSd = !!mode && mode.id === 'showdown';
        const engage = isSd ? Math.max(6, range * 1.0 + 1.5) : 16;
        for (const e of sim.units) {
          if (!e.alive || e.team === u.team || e.air) continue;
          if (!sim.canSee(u.team, e)) continue;
          const d = Math.hypot(e.x - u.x, e.y - u.y);
          if (d > engage) continue;
          if (isSd && !sdGate(u, e)) continue;
          if (healing && d > range * 0.8) continue;
          const s = d + (e.hp / e.maxHp) * 3 - (e.gems || 0) * 0.4 - (e.hasBall ? 1 : 0);
          if (s < bs) { bs = s; best = { ref: e, isStruct: false, d }; }
        }
        if (best) return best;
        let sb = null, sd = 1e9;
        for (const s of sim.structures) {
          if (!s.alive || s.team === u.team) continue;
          const d = Math.hypot(s.x - u.x, s.y - u.y);
          if (d < sd && (NO_LOS[(u.def || KA.BRAWLERS[u.brawlerId]).attack.kind] || sim.lineOfSight(u.x, u.y, s.x, s.y))) { sd = d; sb = s; }
        }
        if (sb && sd < range * 1.1) return { ref: sb, isStruct: true, d: sd };
        return null;
      }

      function aimFor(u, b, t, range, speed) {
        const r = t.ref;
        let px = r.x, py = r.y;
        if (!t.isStruct) {
          const tt = t.d / (speed || 12);
          px += (r.vx || 0) * tt * 0.9; py += (r.vy || 0) * tt * 0.9;
        }
        const dx = px - u.x, dy = py - u.y, len = Math.hypot(dx, dy) || 1;
        const a = Math.atan2(dy, dx) + (rng.next() * 2 - 1) * b.aimErr;
        return { dx: Math.cos(a), dy: Math.sin(a), mag: U.clamp((len + 0.2) / range, 0.12, 1) };
      }

      function followPath(u, b, gx, gy) {
        const far = !b.pathGoal || Math.hypot(b.pathGoal.x - gx, b.pathGoal.y - gy) > 2.5;
        if (!b.path || b.pathT <= 0 || far) {
          b.path = N.path(grid, u.x, u.y, gx, gy, 2500) || [];
          b.pathGoal = { x: gx, y: gy };
          b.pathT = 1.0;
          b.wp = 0;
        }
        const path = b.path;
        if (!path.length) return norm(gx - u.x, gy - u.y);
        while (b.wp < path.length - 1 && Math.hypot(path[b.wp].x - u.x, path[b.wp].y - u.y) < 0.6) b.wp++;
        const lim = Math.min(path.length - 1, b.wp + 10);
        for (let i = lim; i > b.wp; i--) {
          if (N.clearLine(grid, u.x, u.y, path[i].x, path[i].y)) { b.wp = i; break; }
        }
        const p = path[b.wp];
        return norm(p.x - u.x, p.y - u.y);
      }

      /* Bewegung zu (gx,gy): direkt, wenn die Sicht frei ist, sonst ueber A* */
      function steerTo(u, b, gx, gy, reach) {
        const dx = gx - u.x, dy = gy - u.y;
        if (Math.hypot(dx, dy) < reach) return ZERO;
        if (N.clearLine(grid, u.x, u.y, gx, gy)) return norm(dx, dy);
        return followPath(u, b, gx, gy);
      }

      /* Bemerkt der Bot diesen Beschuss rechtzeitig? Je Schuetze fuer 0,6 s gewuerfelt, abhaengig vom Koennen.
       * Ohne das wichen alle Bots jedem Schuss perfekt aus und man traf sie kaum. */
      function notices(u, b, ownerId) {
        const memo = b.dodgeMemo || (b.dodgeMemo = new Map());
        let m = memo.get(ownerId);
        if (!m) { m = { t: -1, yes: false }; memo.set(ownerId, m); }
        if (sim.time > m.t) { m.t = sim.time + 0.6; m.yes = rng.next() < T().dodgeBase + T().dodgeSpan * u.skill; }
        return m.yes;
      }

      /* Ausweichen: Geschosse fliegen auf uns zu, Wurfziele, Feuer- und Warnflaechen */
      function dodge(u, b) {
        let dx = 0, dy = 0;
        const pr = sim.projectiles;
        for (let i = 0; i < pr.length; i++) {
          const p = pr[i];
          if (p.team === u.team) continue;
          const sp = Math.hypot(p.vx, p.vy);
          if (sp < 0.5) continue;
          const ux = p.vx / sp, uy = p.vy / sp;
          const rx = u.x - p.x, ry = u.y - p.y;
          const along = rx * ux + ry * uy;
          if (along < 0 || along > 4) continue;
          const px = rx - ux * along, py = ry - uy * along;
          const pd = Math.hypot(px, py);
          if (pd > (p.r || 0.2) + (u.r || 0.4) + 0.35 || !notices(u, b, p.ownerId)) continue;
          if (pd < 0.05) { dx += -uy * b.side; dy += ux * b.side; }
          else { dx += px / pd * 1.4; dy += py / pd * 1.4; }
        }
        const lobs = sim.lobs || [];
        for (let i = 0; i < lobs.length; i++) {
          const l = lobs[i];
          if (l.team === u.team) continue;
          const ld = Math.hypot(u.x - l.x1, u.y - l.y1);
          if (ld < (l.radius || 1.3) + 0.6 && notices(u, b, l.ownerId)) {
            const k = ld < 0.05 ? 0 : 1 / ld;
            dx += (u.x - l.x1) * k * 1.2 + (ld < 0.05 ? b.side : 0);
            dy += (u.y - l.y1) * k * 1.2;
          }
        }
        const ar = sim.areas || [];
        for (let i = 0; i < ar.length; i++) {
          const a = ar[i];
          if (a.team === u.team || !(a.kind === 'fire' || a.kind === 'warn' || a.kind === 'gas')) continue;
          const ad = Math.hypot(u.x - a.x, u.y - a.y);
          if (ad < (a.r || 1) + 0.3 && ad > 0.05 && (a.kind !== 'warn' || notices(u, b, a.ownerId))) {
            dx += (u.x - a.x) / ad; dy += (u.y - a.y) / ad;
          }
        }
        DV.x = dx; DV.y = dy;
        return DV;
      }

      /* Gadget-Wunsch je Art */
      function gadgetWanted(u, b, def, t, allyHurt, hasTurret) {
        const g = def.gadget;
        if (!g) return false;
        const hpF = u.hp / u.maxHp;
        const d = t ? t.d : 99;
        switch (g.kind) {
          case 'dash': return !!t && ((b.retreat && d < 6) || (d > def.attack.range * 1.2 && d < def.attack.range * 2.4));
          case 'reload': return u.ammo < 1 && !!t && d < 12;
          case 'shield': return !!t && d < 6.5;
          case 'knock': return !!t && d < 3.2;
          case 'healzone': return hpF < 0.7 || !!allyHurt;
          case 'iceblock': return hpF < 0.35 && !!t && d < 7;
          case 'speedboost': return b.retreat || (!!t && d > def.attack.range * 1.2);
          case 'mine': return !!t && d < 7 && !t.isStruct;
          case 'overclock': return !!t && hasTurret && d < 9;
          case 'spin': return !!t && d < (g.radius || 2.1) * 0.95;
          default: return !!t;
        }
      }

      function hpF0(u) { return u.hp / u.maxHp; }

      function gasOn() { return !!(sim.modeState && sim.modeState.gas && sim.modeState.gas.on); }
      function gasOut(u) {
        const g = sim.modeState.gas, m = 1.5;
        return u.x < g.x0 + m || u.x > g.x1 - m || u.y < g.y0 + m || u.y > g.y1 - m;
      }

      /* Modusziel vor Zweikampf: Ball immer, Angriff/Kristall ausserhalb der Reichweite, Verstecken nur bei Countdown oder 5+ Kristallen */
      function modeGoalFirst(u, obj, d) {
        const dObj = Math.hypot(obj.x - u.x, obj.y - u.y);
        if (obj.kind === 'ball') return true;
        if (obj.kind === 'hide') return (u.gems || 0) >= 5 || !!(sim.modeState && sim.modeState.cd && sim.modeState.cd.team === u.team);
        if (obj.kind === 'attack') return d > 3.5;
        if (obj.kind === 'gem') return d > 3.5 && dObj < 7;
        return false;
      }

      function think(u, b) {
        const def = u.def || KA.BRAWLERS[u.brawlerId];
        const att = def.attack, sup = def.super;
        const cls = KA.Matchmaking.classOf(u.brawlerId);
        const range = att.range || 6;
        const now = sim.time;
        const dtThink = b.lastThink < 0 ? 0.2 : Math.max(0.05, now - b.lastThink);
        b.lastThink = now;
        b.range = range;
        b.speed = att.projSpeed || 12;

        /* Zielwahl und Reaktionszeit (Anfaenger brauchen laenger) */
        const sd = !!mode && mode.id === 'showdown';
        if (sd) {
          if (!b.heal && hpF0(u) < 0.45) b.heal = true;
          else if (b.heal && hpF0(u) >= 0.85) b.heal = false;
        }
        const tgt = pickTarget(u, range, !!b.heal);
        const key = tgt ? (tgt.isStruct ? 's' : 'u') + tgt.ref.id : null;
        if (key !== b.targetKey) {
          b.targetKey = key;
          b.reactT = !key ? 0 : tgt.isStruct ? 0.15 : (T().reactBase - T().reactSpan * u.skill) + rng.next() * 0.12;
        }
        b.target = tgt;
        const d = tgt ? tgt.d : 99;

        /* Rueckzug bei wenig Leben */
        const hpF = u.hp / u.maxHp;
        if (b.retreat) { if (hpF > 0.6 || !tgt || d > 12) b.retreat = false; }
        else if (hpF < 0.3 && tgt && !tgt.isStruct && d < 9) b.retreat = true;

        /* Verbuendete: Heilziel und Begleitung */
        let allyHurt = null, ally = null;
        for (const e of sim.units) {
          if (!e.alive || e.team !== u.team || e === u) continue;
          const de = Math.hypot(e.x - u.x, e.y - u.y);
          if (e.hp / e.maxHp < 0.7 && de < 9 && (!allyHurt || e.hp / e.maxHp < allyHurt.hp / allyHurt.maxHp)) allyHurt = e;
          if (cls === 'support' && (!ally || de < Math.hypot(ally.x - u.x, ally.y - u.y))) ally = e;
        }
        const obj = mode && mode.objective ? mode.objective(sim, u) : null;

        /* Traeger im Krawallball: Schuss aufs Tor, Pass oder vorlaufen */
        b.kick = null;
        let mv = ZERO;
        if (sim.ball && sim.ball.carrierId === u.id) {
          const goal = obj || { x: sim.map.w / 2, y: 0.5 };
          const dg = Math.hypot(goal.x - u.x, goal.y - u.y);
          if (dg <= 8.5) {
            const aim = aimFor(u, b, { ref: goal, isStruct: true, d: dg }, 9, 12);
            b.kick = { aim, super: u.superCharge >= 1 && dg <= 11 };
          } else {
            let pass = null, pd = 1e9;
            for (const m of sim.units) {
              if (!m.alive || m.team !== u.team || m === u) continue;
              const dm = Math.hypot(m.x - goal.x, m.y - goal.y), dd = Math.hypot(m.x - u.x, m.y - u.y);
              if (dm > dg - 3 || dd > 8.5 || dd < 2) continue;
              if (!N.clearLine(grid, u.x, u.y, m.x, m.y)) continue;
              if (dm < pd) { pd = dm; pass = m; }
            }
            let pressed = false;
            for (const e of sim.units) if (e.alive && e.team !== u.team && Math.hypot(e.x - u.x, e.y - u.y) < 2.6) { pressed = true; break; }
            if (pass && pressed) {
              const dd = Math.hypot(pass.x - u.x, pass.y - u.y);
              b.kick = { aim: aimFor(u, b, { ref: pass, isStruct: true, d: dd }, 9, 12), super: false };
            }
            mv = steerTo(u, b, goal.x, goal.y, 0.6);
          }
        } else if (gasOn() && gasOut(u)) {
          const gz = sim.modeState.gas;
          mv = steerTo(u, b, (gz.x0 + gz.x1) / 2, (gz.y0 + gz.y1) / 2, 0.5);
        } else if (sd && b.heal) {
          /* Zum Heilen ins Gebuesch; im Gebuesch stehen bleiben (Regeneration) */
          if (sim.map.get(Math.floor(u.x), Math.floor(u.y)) === KA.T.BUSH) mv = ZERO;
          else { const q = healSpot(u); mv = q ? steerTo(u, b, q.x, q.y, 0.4) : ZERO; }
        } else if (sd && !tgt) {
          /* Gegner in der Naehe, ohne Angriffsgrund: weg von ihm */
          let near = null, nd = 8;
          for (const e of sim.units) {
            if (!e.alive || e.team === u.team || e.air || !sim.canSee(u.team, e)) continue;
            const de = Math.hypot(e.x - u.x, e.y - u.y);
            if (de < nd) { nd = de; near = e; }
          }
          if (near) mv = steerTo(u, b, u.x + (u.x - near.x) * 2, u.y + (u.y - near.y) * 2, 0.5);
          else if (obj) mv = steerTo(u, b, obj.x, obj.y, 0.6);
        } else if (b.retreat) {
          /* Rueckzug: zum eigenen Startplatz; ohne Teamstartplatz (Showdown) vom naechsten Gegner weg */
          if (sim.map.spawns[u.team] && sim.map.spawns[u.team].length) {
            const h = home(u.team);
            mv = steerTo(u, b, h.x, h.y, 1.0);
          } else if (tgt) {
            mv = steerTo(u, b, u.x + (u.x - tgt.ref.x) * 2, u.y + (u.y - tgt.ref.y) * 2, 0.5);
          }
        } else if (!sd && obj && !b.retreat && modeGoalFirst(u, obj, d)) {
          mv = steerTo(u, b, obj.x, obj.y, obj.kind === 'attack' ? range * 0.7 : 0.4);
        } else if (tgt && !tgt.isStruct) {
          const pref = Math.max(1.4, Math.min(range * 0.95, range * (RATIO[cls] || 0.5)));
          if (d > pref + 1.0) {
            mv = steerTo(u, b, tgt.ref.x, tgt.ref.y, 0.5);
          } else if (d < pref * 0.55 && RANGED[cls]) {
            const k = d < 0.05 ? 1 : 1 / d;
            const bx = u.x - (tgt.ref.x - u.x) * k * 3, by = u.y - (tgt.ref.y - u.y) * k * 3;
            mv = steerTo(u, b, bx, by, 0.5);
          } else {
            /* Auf Abstand seitlich laufen */
            b.strafeT -= dtThink;
            if (b.strafeT <= 0) { b.strafeDir = -b.strafeDir; b.strafeT = 0.9 + rng.next() * 0.8; }
            const tx = tgt.ref.x - u.x, ty = tgt.ref.y - u.y, dl = Math.hypot(tx, ty) || 1;
            const ap = U.clamp((d - pref) * 0.5, -0.6, 0.6);
            mv = { x: (-ty / dl) * b.strafeDir * 0.7 + (tx / dl) * ap, y: (tx / dl) * b.strafeDir * 0.7 + (ty / dl) * ap };
          }
        } else if (tgt && tgt.isStruct) {
          mv = d > range * 0.75 ? steerTo(u, b, tgt.ref.x, tgt.ref.y, 0.5) : ZERO;
        } else if (cls === 'support' && ally) {
          const da = Math.hypot(ally.x - u.x, ally.y - u.y);
          mv = da > 3 ? steerTo(u, b, ally.x, ally.y, 2.5) : ZERO;
        } else if (obj) {
          mv = steerTo(u, b, obj.x, obj.y, 0.6);
        }
        b.mx = mv.x; b.my = mv.y;

        /* Festhaengen erkennen: will laufen, kommt aber nicht vom Fleck */
        const moved = Math.hypot(u.x - b.lx, u.y - b.ly);
        b.lx = u.x; b.ly = u.y;
        if (Math.hypot(mv.x, mv.y) > 0.5 && moved < 0.12) b.stuckT += dtThink;
        else b.stuckT = Math.max(0, b.stuckT - dtThink);
        if (b.stuckT > 0.9) {
          b.stuckT = 0; b.unstuckT = 0.6;
          const a = rng.next() * Math.PI * 2;
          b.ux = Math.cos(a); b.uy = Math.sin(a);
          b.path = null;
        }

        /* Wuensche fuer Angriff, Super und Gadget */
        b.wantFire = false; b.wantSuper = false; b.wantGadget = false;
        b.superTgt = null; b.superHeal = false;
        const hasTurret = sim.structures.some(s => s.kind === 'turret' && s.team === u.team && s.alive);
        if (tgt) {
          const noLos = !!NO_LOS[att.kind];
          b.wantFire = d <= range * 0.95 && (noLos || sim.lineOfSight(u.x, u.y, tgt.ref.x, tgt.ref.y));
          const sr = sup.kind === 'turret' ? 7.5 : (sup.range || (sup.kind === 'cloak' ? 6 : range));
          if (u.superCharge >= 1 && d <= sr * 0.95) { b.wantSuper = true; b.superTgt = tgt; b.superRange = sr; }
        }
        if (!b.wantSuper && sup.kind === 'healwave' && allyHurt && u.superCharge >= 1) {
          const da = Math.hypot(allyHurt.x - u.x, allyHurt.y - u.y);
          if (da <= (sup.range || 9) * 0.9) {
            b.wantSuper = true;
            b.superHeal = true;
            b.superTgt = { ref: allyHurt, isStruct: false, d: da };
            b.superRange = sup.range || 9;
          }
        }
        const healer = def.gadget && def.gadget.kind === 'healzone';
        b.wantGadget = gadgetWanted(u, b, def, tgt, healer ? allyHurt : null, hasTurret);
        if (healer && allyHurt && !tgt) b.wantGadget = true;
      }

      function tickMove(u, b, dt) {
        let mx = b.mx, my = b.my;
        if (b.unstuckT > 0) { b.unstuckT -= dt; mx = b.ux; my = b.uy; }
        const dv = dodge(u, b);
        mx += dv.x; my += dv.y;
        const L = Math.hypot(mx, my);
        if (L > 1) { mx /= L; my /= L; }
        sim.setMove(u.id, mx, my);
      }

      function tickAct(u, b, dt) {
        b.holdT -= dt; b.superHold -= dt; b.gadgetT -= dt;
        if (b.reactT > 0) b.reactT -= dt;

        /* Ballschuss des Traegers */
        if (b.kick) {
          const k = b.kick;
          b.kick = null;
          if (!u.hasBall) return;
          if (k.super && sim.fireSuper(u.id, k.aim)) return;
          sim.fireAttack(u.id, k.aim);
          return;
        }

        if (b.wantGadget && b.gadgetT <= 0) {
          b.gadgetT = 0.7 + rng.next() * 0.6;
          sim.useGadget(u.id);
        }
        if (!b.target || b.reactT > 0) {
          if (b.wantSuper && b.superHeal && u.superCharge >= 1 && b.superHold <= 0) {
            b.superHold = sim.fireSuper(u.id, aimFor(u, b, b.superTgt, b.superRange, 14)) ? 0.8 : 0.4;
          }
          return;
        }

        if (b.wantSuper && b.superTgt && u.superCharge >= 1 && b.superHold <= 0 && (b.superHeal || (b.target && b.reactT <= 0))) {
          const ok = sim.fireSuper(u.id, aimFor(u, b, b.superTgt, b.superRange, 14));
          b.superHold = ok ? 0.8 : 0.4;
          return;
        }
        if (b.wantFire && b.holdT <= 0 && u.ammo >= 1) {
          const ok = sim.fireAttack(u.id, aimFor(u, b, b.target, b.range, b.speed));
          b.holdT = ok ? (T().holdBase + (1 - u.skill) * T().holdSpan) * (0.6 + rng.next() * 0.8) : 0.12;
        }
      }

      return {
        brains,
        tick(dt) {
          if (!sim || sim.result) return;
          if (!grid || sim.time - gridT >= 0.5) { grid = N.grid(sim.map); gridT = sim.time; }
          /* Reihenfolge pro Tick abwechseln, damit kein Team bei gleichzeitigen Aktionen systematisch zuerst handelt */
          const list = sim.units, rev = ((sim.time * 60) | 0) % 2 === 1;
          for (let k = 0; k < list.length; k++) {
            const u = rev ? list[list.length - 1 - k] : list[k];
            if (!u.isBot) continue;
            let b = brains.get(u.id);
            if (!b) { b = newBrain(u); brains.set(u.id, b); }
            if (!u.alive) { b.target = null; b.kick = null; b.path = null; b.retreat = false; continue; }
            b.pathT -= dt;
            b.think -= dt;
            if (b.think <= 0) { b.think = 0.16 + rng.next() * 0.1; think(u, b); }
            tickMove(u, b, dt);
            tickAct(u, b, dt);
          }
        }
      };
    }
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
