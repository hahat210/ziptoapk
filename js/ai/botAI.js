import { MAP_W, MAP_H } from '../render/arenaRenderer.js';

const DIFF_PROFILES = {
  kolay: { leadAccuracy: 0.45, aimSpread: 0.34, dodgeWeight: 0.35, fireChance: 0.48, reactionSec: 0.42 },
  orta:  { leadAccuracy: 0.75, aimSpread: 0.14, dodgeWeight: 0.72, fireChance: 0.78, reactionSec: 0.22 },
  zor:   { leadAccuracy: 0.95, aimSpread: 0.04, dodgeWeight: 1.00, fireChance: 0.96, reactionSec: 0.08 }
};

export class TacticalBotAI {
  constructor(engine) {
    this.engine = engine;
  }

  findPathAStar(sx, sz, tx, tz) {
    const s = this.engine.worldToGrid(sx, sz);
    let g = this.engine.worldToGrid(tx, tz);
    if (this.engine.isSolidTile(g.gx, g.gz)) {
      // Snap goal to nearest walkable neighbor
      let found = false;
      for (let r = 1; r <= 2 && !found; r++) {
        for (let dz = -r; dz <= r && !found; dz++) {
          for (let dx = -r; dx <= r && !found; dx++) {
            if (!this.engine.isSolidTile(g.gx + dx, g.gz + dz)) {
              g = { gx: g.gx + dx, gz: g.gz + dz };
              found = true;
            }
          }
        }
      }
      if (!found) return null;
    }
    if (s.gx === g.gx && s.gz === g.gz) return null;

    const open = [{ gx: s.gx, gz: s.gz, g: 0, f: Math.abs(s.gx - g.gx) + Math.abs(s.gz - g.gz), p: null }];
    const closed = new Uint8Array(MAP_W * MAP_H);
    const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    let steps = 0;

    while (open.length && steps++ < 110) {
      let bi = 0;
      for (let i = 1; i < open.length; i++) if (open[i].f < open[bi].f) bi = i;
      const cur = open.splice(bi, 1)[0];
      if (cur.gx === g.gx && cur.gz === g.gz) {
        let node = cur;
        while (node.p && node.p.p) node = node.p;
        return this.engine.gridToWorld(node.gx, node.gz);
      }
      closed[cur.gz * MAP_W + cur.gx] = 1;
      for (let d = 0; d < 4; d++) {
        const nx = cur.gx + dirs[d][0];
        const nz = cur.gz + dirs[d][1];
        if (this.engine.isSolidTile(nx, nz) || closed[nz * MAP_W + nx]) continue;
        const ng = cur.g + 1;
        open.push({ gx: nx, gz: nz, g: ng, f: ng + Math.abs(nx - g.gx) + Math.abs(nz - g.gz), p: cur });
      }
    }
    return null;
  }

  /** Find nearest cover/bush tile away from threat for healing cycle */
  findSafeRetreatPoint(bot, threat) {
    let best = null;
    let bestScore = -9999;
    const bg = this.engine.worldToGrid(bot.x, bot.z);
    for (let dz = -5; dz <= 5; dz++) {
      for (let dx = -5; dx <= 5; dx++) {
        const gx = bg.gx + dx, gz = bg.gz + dz;
        if (this.engine.isSolidTile(gx, gz)) continue;
        const wp = this.engine.gridToWorld(gx, gz);
        const dThreat = threat ? Math.hypot(wp.x - threat.x, wp.z - threat.z) : 8;
        const dBot = Math.hypot(wp.x - bot.x, wp.z - bot.z);
        const isBush = this.engine.gridState[gz]?.[gx] === 'B';
        const nearWall =
          this.engine.isSolidTile(gx + 1, gz) || this.engine.isSolidTile(gx - 1, gz) ||
          this.engine.isSolidTile(gx, gz + 1) || this.engine.isSolidTile(gx, gz - 1);
        const score = dThreat * 1.4 - dBot * 0.65 + (isBush ? 4.2 : 0) + (nearWall ? 2.2 : 0);
        if (score > bestScore) {
          bestScore = score;
          best = wp;
        }
      }
    }
    return best || { x: bot.spawnX, z: bot.spawnZ };
  }

  /** Compute lateral dodging vector against incoming enemy projectiles & lob AoE circles */
  computeDodgeVector(bot, prof) {
    let dxSum = 0, dzSum = 0;
    for (const pr of this.engine.projectiles) {
      if (pr.owner === bot) continue;
      if (this.engine.matchMode.teamBased && pr.team === bot.team) continue;

      if (pr.isLob) {
        const dLand = Math.hypot(bot.x - pr.tx, bot.z - pr.tz);
        if (dLand < pr.radius + 1.4) {
          const awayX = bot.x - pr.tx;
          const awayZ = bot.z - pr.tz;
          const l = Math.hypot(awayX, awayZ) || 1;
          dxSum += (awayX / l) * 2.2;
          dzSum += (awayZ / l) * 2.2;
        }
      } else {
        const rx = bot.x - pr.x;
        const rz = bot.z - pr.z;
        const dist = Math.hypot(rx, rz);
        if (dist > 8.5) continue;
        const pSpd = Math.hypot(pr.vx, pr.vz) || 1;
        const pnx = pr.vx / pSpd, pnz = pr.vz / pSpd;
        const ahead = rx * pnx + rz * pnz;
        if (ahead < 0) continue; // Moving away
        const perp = rx * (-pnz) + rz * pnx;
        if (Math.abs(perp) < bot.def.radius + pr.radius + 0.85) {
          const sign = perp >= 0 ? 1 : -1;
          dxSum += (-pnz) * sign * 2.0;
          dzSum += (pnx) * sign * 2.0;
        }
      }
    }
    const len = Math.hypot(dxSum, dzSum);
    if (len < 0.05) return { x: 0, z: 0 };
    return { x: (dxSum / len) * prof.dodgeWeight, z: (dzSum / len) * prof.dodgeWeight };
  }

  /** Predictive Lead Targeting based on enemy velocity vector */
  computeLeadDirection(bot, target, projSpeed, prof) {
    const dx = target.x - bot.x;
    const dz = target.z - bot.z;
    const dist = Math.hypot(dx, dz) || 1;
    const travelT = Math.min(0.85, dist / Math.max(8, projSpeed));
    const leadFactor = prof.leadAccuracy;
    const predX = target.x + (target.lastMoveVx || 0) * travelT * leadFactor;
    const predZ = target.z + (target.lastMoveVz || 0) * travelT * leadFactor;
    const baseAng = Math.atan2(predX - bot.x, predZ - bot.z);
    const noise = (Math.random() - 0.5) * prof.aimSpread;
    const ang = baseAng + noise;
    return { dx: Math.sin(ang), dz: Math.cos(ang), dist };
  }

  update(bot, dt) {
    if (!bot.alive || bot.stunT > 0) return;

    // Training Cave Dummies
    if (bot.isDummy) {
      if (bot.dummyKind === 'mover') {
        const nx = bot.spawnX + Math.sin(performance.now() * 0.0022) * 3.6;
        bot.lastMoveVx = (nx - bot.x) / Math.max(0.001, dt);
        bot.x = nx;
        bot.rot = bot.lastMoveVx >= 0 ? Math.PI / 2 : -Math.PI / 2;
      } else if (bot.dummyKind === 'shooter') {
        bot.atkCd -= dt;
        const me = this.engine.entities.find((e) => e.isSelf && e.alive);
        if (me && bot.atkCd <= 0 && Math.hypot(me.x - bot.x, me.z - bot.z) < 10.5) {
          const d = Math.hypot(me.x - bot.x, me.z - bot.z) || 1;
          this.engine.fireAttack(bot, (me.x - bot.x) / d, (me.z - bot.z) / d);
          bot.atkCd = 1.6;
        }
      }
      return;
    }

    const eng = this.engine;
    const prof = DIFF_PROFILES[eng.difficulty] || DIFF_PROFILES.orta;
    const mode = eng.matchMode;
    const role = bot.def.role;
    const hpRatio = bot.hp / bot.maxHp;

    // 1. Fair Vision Perception & Last-Seen Bush Memory
    let nearestFoe = null;
    let nearestDist = 999;
    let lowHpFoe = null;
    let lowHpDist = 999;
    let woundedAlly = null;
    let lowestAllyRatio = 0.78;

    for (const o of eng.entities) {
      if (o === bot || !o.alive) continue;
      if (mode.teamBased && o.team === bot.team) {
        const r = o.hp / o.maxHp;
        if (r < lowestAllyRatio && Math.hypot(o.x - bot.x, o.z - bot.z) < 12) {
          lowestAllyRatio = r;
          woundedAlly = o;
        }
        continue;
      }
      if (!eng.canSee(bot, o)) {
        // Remember if we just saw them enter a bush!
        if (bot.aiMemory && bot.aiMemory.id === o.id && bot.aiMemory.ttl > 0 && eng.isInBush(o.x, o.z)) {
          bot.aiMemory.bushCheck = true;
        }
        continue;
      }
      const d = Math.hypot(o.x - bot.x, o.z - bot.z);
      if (d < nearestDist) {
        nearestDist = d;
        nearestFoe = o;
      }
      if (o.hp / o.maxHp < 0.45 && d < lowHpDist) {
        lowHpDist = d;
        lowHpFoe = o;
      }
    }

    if (nearestFoe) {
      bot.aiMemory = { id: nearestFoe.id, x: nearestFoe.x, z: nearestFoe.z, ttl: 2.2, bushCheck: false };
    } else if (bot.aiMemory && bot.aiMemory.ttl > 0) {
      bot.aiMemory.ttl -= dt;
    }

    // 2. Utility-Based Behavior Selection
    bot.aiReactT = (bot.aiReactT || 0) - dt;
    bot.aiStrafeT = (bot.aiStrafeT || 1.0) - dt;
    if (bot.aiStrafeT <= 0) {
      bot.aiStrafe *= -1;
      bot.aiStrafeT = 0.65 + Math.random() * 0.9;
    }

    // Critical HP Retreat & Heal Cycle (stay out of combat 3s to regen!)
    const inCriticalHp = hpRatio < 0.34 && !(mode.id === 'son_yildiz' && Math.hypot(bot.x, bot.z) > eng.stormRadius - 2.5);
    if (inCriticalHp) bot.aiRetreatLock = 2.6;
    if (bot.aiRetreatLock > 0) {
      bot.aiRetreatLock -= dt;
      if (hpRatio > 0.72) bot.aiRetreatLock = 0;
    }

    let goalX = 0, goalZ = 0;
    let shouldHoldFireForRegen = false;

    if (mode.id === 'son_yildiz' && Math.hypot(bot.x, bot.z) > Math.max(3.5, eng.stormRadius - 3.2)) {
      // Priority 1: Escape poison storm!
      goalX = 0; goalZ = 0;
    } else if (bot.aiRetreatLock > 0) {
      // Priority 2: Tactical retreat to cover/bush for 3s passive regen
      const safe = this.findSafeRetreatPoint(bot, nearestFoe);
      goalX = safe.x; goalZ = safe.z;
      shouldHoldFireForRegen = nearestDist > 4.2;
    } else if (role === 'Destek' && woundedAlly) {
      // Support chases wounded ally to heal
      goalX = woundedAlly.x; goalZ = woundedAlly.z;
    } else if (role === 'Suikastçı' && lowHpFoe && lowHpDist < 12) {
      // Assassin hunts <45% HP targets
      goalX = lowHpFoe.x; goalZ = lowHpFoe.z;
    } else if (mode.id === 'kale_kapma') {
      const ang = bot.animPhase * 0.3 + (bot.team * 1.5);
      goalX = Math.cos(ang) * 1.9;
      goalZ = Math.sin(ang) * 1.9;
      if (nearestFoe && nearestDist < 7 && role === 'Keskin Nişancı') {
        // Sniper holds outer edge of hot zone
        goalX = bot.x - (nearestFoe.x - bot.x) * 0.4;
        goalZ = bot.z - (nearestFoe.z - bot.z) * 0.4;
      }
    } else if (mode.id === 'yuk_arabasi') {
      goalX = eng.cartX + (bot.team === 0 ? -1.4 : 1.4);
      goalZ = ((bot.id.charCodeAt(0) % 3) - 1) * 1.4;
    } else if (mode.id === 'son_yildiz') {
      // Prioritize nearby power cube, then crate, then enemy
      const cube = eng.hazards.find((h) => h.kind === 'battery' && Math.hypot(h.x - bot.x, h.z - bot.z) < 11);
      const crate = eng.hazards.find((h) => h.kind === 'crate' && Math.hypot(h.x - bot.x, h.z - bot.z) < 9.5);
      if (cube) { goalX = cube.x; goalZ = cube.z; }
      else if (crate && (!nearestFoe || nearestDist > 6.5)) { goalX = crate.x; goalZ = crate.z; }
      else if (nearestFoe) { goalX = nearestFoe.x; goalZ = nearestFoe.z; }
      else {
        const patrolR = Math.min(8, eng.stormRadius * 0.45);
        goalX = Math.cos(bot.id.charCodeAt(0) + eng.elapsed * 0.25) * patrolR;
        goalZ = Math.sin(bot.id.charCodeAt(0) + eng.elapsed * 0.25) * patrolR;
      }
    } else if (nearestFoe) {
      goalX = nearestFoe.x; goalZ = nearestFoe.z;
    } else {
      goalX = Math.sin(eng.elapsed * 0.4 + bot.id.charCodeAt(0)) * 5;
      goalZ = Math.cos(eng.elapsed * 0.4 + bot.id.charCodeAt(0)) * 4;
    }

    // 3. A* Pathing + Stuck Recovery + Steering + Dodge Blending
    bot.aiPathT -= dt;
    bot.aiStuckT += dt;
    if (bot.aiStuckT > 0.65) {
      if (Math.hypot(bot.x - bot.aiLastX, bot.z - bot.aiLastZ) < 0.35) {
        bot.aiStrafe *= -1;
        bot.aiPath = this.findPathAStar(bot.x, bot.z, goalX, goalZ);
      }
      bot.aiLastX = bot.x; bot.aiLastZ = bot.z; bot.aiStuckT = 0;
    }
    if (bot.aiPathT <= 0) {
      bot.aiPathT = 0.48;
      bot.aiPath = this.findPathAStar(bot.x, bot.z, goalX, goalZ);
    }

    let mx = 0, mz = 0;
    const idealRange =
      role === 'Keskin Nişancı' ? bot.def.atk.range * 0.85 :
      role === 'Alan Hasarı' || role === 'Kontrol' ? bot.def.atk.range * 0.80 :
      role === 'Tank' || role === 'Yakın Hasar' || role === 'Suikastçı' ? bot.def.atk.range * 0.48 :
      bot.def.atk.range * 0.72;

    if (!inCriticalHp && nearestFoe && nearestDist < bot.def.atk.range * 1.05 && eng.hasLineOfSight(bot.x, bot.z, nearestFoe.x, nearestFoe.z)) {
      const dx = nearestFoe.x - bot.x, dz = nearestFoe.z - bot.z;
      const len = Math.hypot(dx, dz) || 1;
      const nx = dx / len, nz = dz / len;
      let radial = 0;
      if (nearestDist > idealRange + 1.0) radial = 0.78;
      else if (nearestDist < idealRange - 1.1) radial = -0.82;
      mx = nx * radial + (-nz) * bot.aiStrafe * 0.75;
      mz = nz * radial + (nx) * bot.aiStrafe * 0.75;
      // Pull lightly toward objective in Hot Zone / Payload
      if (mode.id === 'kale_kapma' || mode.id === 'yuk_arabasi') {
        const odx = goalX - bot.x, odz = goalZ - bot.z, od = Math.hypot(odx, odz) || 1;
        if (od > 2.8) { mx += (odx / od) * 0.52; mz += (odz / od) * 0.52; }
      }
    } else {
      const wp = bot.aiPath || { x: goalX, z: goalZ };
      const dx = wp.x - bot.x, dz = wp.z - bot.z, d = Math.hypot(dx, dz) || 1;
      if (d > 0.45) { mx = dx / d; mz = dz / d; }
    }

    // Blend Active Projectile Dodge
    const dodge = this.computeDodgeVector(bot, prof);
    mx += dodge.x * 1.15;
    mz += dodge.z * 1.15;
    const mLen = Math.hypot(mx, mz);
    if (mLen > 1) { mx /= mLen; mz /= mLen; }

    eng.moveEntity(bot, mx, mz, dt);

    // 4. Smart Combat Firing, Super & Gadget Usage
    if (bot.aiReactT > 0) return;

    // Support Healing Ally
    if (role === 'Destek' && woundedAlly && Math.hypot(woundedAlly.x - bot.x, woundedAlly.z - bot.z) < bot.def.atk.range) {
      const aim = this.computeLeadDirection(bot, woundedAlly, bot.def.atk.speed, prof);
      if (bot.superCharge >= 100) {
        eng.fireSuper(bot, aim.dx, aim.dz);
        bot.aiReactT = prof.reactionSec;
        return;
      }
      if (bot.ammo >= 1) {
        eng.fireAttack(bot, aim.dx, aim.dz);
        bot.aiReactT = prof.reactionSec;
        return;
      }
    }

    // Check bush probe shot if enemy just ducked into bush in front of us
    if (!nearestFoe && bot.aiMemory && bot.aiMemory.bushCheck && bot.aiMemory.ttl > 0.8 && bot.ammo >= 2 && !shouldHoldFireForRegen) {
      const dx = bot.aiMemory.x - bot.x, dz = bot.aiMemory.z - bot.z, d = Math.hypot(dx, dz) || 1;
      if (d < bot.def.atk.range) {
        eng.fireAttack(bot, dx / d, dz / d);
        bot.aiMemory.bushCheck = false;
        bot.aiReactT = prof.reactionSec * 1.5;
        return;
      }
    }

    // Break power crates in Son Yıldız
    if (mode.id === 'son_yildiz' && (!nearestFoe || nearestDist > 7.5)) {
      const crate = eng.hazards.find((h) => h.kind === 'crate' && Math.hypot(h.x - bot.x, h.z - bot.z) < bot.def.atk.range * 0.9);
      if (crate && bot.ammo >= 1) {
        const d = Math.hypot(crate.x - bot.x, crate.z - bot.z) || 1;
        eng.fireAttack(bot, (crate.x - bot.x) / d, (crate.z - bot.z) / d);
        bot.aiReactT = prof.reactionSec;
        return;
      }
    }

    // Enemy Combat
    const combatTarget = (role === 'Suikastçı' && lowHpFoe && lowHpDist < bot.def.sup.range) ? lowHpFoe : nearestFoe;
    if (combatTarget && !shouldHoldFireForRegen) {
      const d = Math.hypot(combatTarget.x - bot.x, combatTarget.z - bot.z);
      const isLob = bot.def.atk.kind === 'lob' || bot.def.atk.kind === 'firework_lob';
      const hasLOS = isLob || eng.hasLineOfSight(bot.x, bot.z, combatTarget.x, combatTarget.z);

      if (hasLOS && d <= Math.max(bot.def.atk.range, bot.def.sup.range) * 1.05 && Math.random() < prof.fireChance) {
        const aim = this.computeLeadDirection(bot, combatTarget, bot.def.atk.speed, prof);
        if (bot.superCharge >= 100 && d <= bot.def.sup.range) {
          eng.fireSuper(bot, aim.dx, aim.dz);
          bot.aiReactT = prof.reactionSec;
        } else if (bot.ammo >= 1 && d <= bot.def.atk.range * 1.05) {
          eng.fireAttack(bot, aim.dx, aim.dz);
          bot.aiReactT = prof.reactionSec;
        }
      }
    }

    // Tactical Gadget Triggers
    if (bot.gadgetUses > 0 && bot.gadgetCd <= 0) {
      const gk = bot.def.gad.kind;
      if ((gk === 'tin_shield' || gk === 'instant_heal' || gk === 'back_hop' || gk === 'invis_cloak') && hpRatio < 0.5 && nearestFoe && nearestDist < 8) {
        eng.useGadget(bot);
      } else if (gk === 'quick_sprint' && nearestFoe && nearestDist > 4 && nearestDist < 8.5) {
        eng.useGadget(bot);
      } else if (gk === 'instant_reload' && bot.ammo < 1 && nearestFoe && nearestDist < bot.def.atk.range) {
        eng.useGadget(bot);
      } else if ((gk === 'slow_glue' || gk === 'stun_pop') && nearestFoe && nearestDist < 4.2) {
        eng.useGadget(bot);
      }
    }
  }
}
