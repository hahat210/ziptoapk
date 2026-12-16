import * as THREE from 'three';
import { BRAWLERS, getBrawlerById, getScaledStat } from '../../data/brawlers.js';
import { getModeById } from '../../data/modes.js';
import { getMapById } from '../../data/maps.js';
import { AnimationController } from '../render/animationController.js';
import { TILE, MAP_W, MAP_H, HALF_W, HALF_H } from '../render/arenaRenderer.js';
import { TacticalBotAI } from '../ai/botAI.js';

const BOT_NAMES = ['ZypherBot', 'NovaX', 'YıldızAvcı', 'Kıvılcım', 'Gölge', 'Şimşek', 'KaptanZ', 'Kristal', 'Fırtına', 'Vortex'];
const r2 = (n) => Math.round(n * 100) / 100;

export class GameEngine {
  constructor({ renderer, modelManager, sound, storage, firebase, onMatchEnd }) {
    this.renderer = renderer;
    this.modelManager = modelManager;
    this.sound = sound;
    this.storage = storage;
    this.firebase = firebase;
    this.onMatchEnd = onMatchEnd;
    this.ai = new TacticalBotAI(this);

    this.matchMode = getModeById('kale_kapma');
    this.curMap = getMapById('zypher_stadyumu');
    this.difficulty = 'orta';
    this.gridState = [];
    this.jumpPads = [];

    this.entities = [];
    this.projectiles = [];
    this.hazards = [];
    this.floatingNums = [];

    this.running = false;
    this.paused = false;
    this.matchTime = 150;
    this.elapsed = 0;
    this.overtime = false;
    this.scoreT0 = 0;
    this.scoreT1 = 0;
    this.cartX = 0;
    this.stormRadius = 21;
    this.camShake = 0;
    this.bannerT = 0;
    this.eliminatedOrder = [];
    this.tryingBrawlerId = null;

    // Live Firebase Realtime Database Multiplayer State
    this.netRole = 'offline'; // 'offline' | 'host' | 'client'
    this.myNetId = 'p0';
    this.remoteInputs = {};
    this.lastActionSeqByPeer = {};
    this.netSendAcc = 0;
    this.clientActionSeq = 0;
    this.clientPendingAction = null;
    this.brokenWallKeys = new Set();
    this.clientProjMeshes = new Map();
    this.clientHazMeshes = new Map();
    this.nextProjId = 1;
    this.nextHazId = 1;

    this.labelLayer = document.getElementById('label-layer');
    this.killFeed = document.getElementById('kill-feed');
    this.objBanner = document.getElementById('obj-banner');
    this.offArrow = document.getElementById('offscreen-arrow');
    this.projVec = new THREE.Vector3();
  }

  worldToGrid(x, z) {
    return { gx: Math.floor((x + HALF_W) / TILE), gz: Math.floor((z + HALF_H) / TILE) };
  }

  gridToWorld(gx, gz) {
    return { x: (gx + 0.5) * TILE - HALF_W, z: (gz + 0.5) * TILE - HALF_H };
  }

  isSolidTile(gx, gz) {
    if (gx < 0 || gz < 0 || gx >= MAP_W || gz >= MAP_H) return true;
    const c = this.gridState[gz][gx];
    return c === 'S' || c === '#' || c === 'W';
  }

  isProjectileBlocked(gx, gz) {
    if (gx < 0 || gz < 0 || gx >= MAP_W || gz >= MAP_H) return true;
    const c = this.gridState[gz][gx];
    return c === 'S' || c === '#';
  }

  isInBush(x, z) {
    const { gx, gz } = this.worldToGrid(x, z);
    if (gx < 0 || gz < 0 || gx >= MAP_W || gz >= MAP_H) return false;
    return this.gridState[gz][gx] === 'B';
  }

  hasLineOfSight(x0, z0, x1, z1) {
    const dx = x1 - x0, dz = z1 - z0;
    const dist = Math.hypot(dx, dz);
    const steps = Math.max(1, Math.ceil(dist / (TILE * 0.45)));
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const g = this.worldToGrid(x0 + dx * t, z0 + dz * t);
      if (this.isProjectileBlocked(g.gx, g.gz)) return false;
    }
    return true;
  }

  breakWall(gx, gz) {
    if (gx < 0 || gz < 0 || gx >= MAP_W || gz >= MAP_H) return;
    if (this.gridState[gz][gx] !== '#') return;
    this.gridState[gz][gx] = '.';
    this.brokenWallKeys.add(`${gx},${gz}`);
    this.renderer.removeWallMesh(gx, gz);
    const wp = this.gridToWorld(gx, gz);
    this.renderer.spawnParticles(wp.x, 0.85, wp.z, this.curMap.wall, 10, this.storage.data.settings.gfx);
    this.sound.wallBreak();
  }

  clearMatch() {
    this.running = false;
    this.paused = false;
    this.firebase?.stopLiveMatchListeners();
    this.netRole = 'offline';
    this.remoteInputs = {};
    this.lastActionSeqByPeer = {};
    this.clientPendingAction = null;
    this.brokenWallKeys.clear();
    this.clientProjMeshes.clear();
    this.clientHazMeshes.clear();

    this.entities = [];
    this.projectiles = [];
    this.hazards = [];
    this.floatingNums.forEach((f) => f.el.remove());
    this.floatingNums = [];
    this.labelLayer.innerHTML = '';
    this.killFeed.innerHTML = '';
    this.offArrow.style.display = 'none';
    this.renderer.clearArena();
  }

  /** Build synchronized roster for Online Room matches (Real humans + AI bots filling remaining spots) */
  buildRoomRoster(room, modeId) {
    const mode = getModeById(modeId);
    const humans = Object.values(room.players || {});
    const roster = [];

    if (mode.id === 'egitim_magarasi') {
      const h = humans[0];
      if (h) roster.push({ id: h.uid, name: h.nick, brawlerId: h.brawlerId, team: 0, isBot: false, sx: -6, sz: 0, powerLevel: h.powerLevel || 1, starPower: Boolean(h.starPower) });
      return roster;
    }

    if (mode.teamBased) {
      const sp0 = [[-14, -4], [-14, 0], [-14, 4]];
      const sp1 = [[14, -4], [14, 0], [14, 4]];
      const t0 = [], t1 = [];
      for (const h of humans) {
        if ((h.team || 0) === 0 && t0.length < 3) t0.push(h);
        else if (t1.length < 3) t1.push(h);
        else if (t0.length < 3) t0.push(h);
      }
      t0.forEach((h, i) => roster.push({ id: h.uid, name: h.nick, brawlerId: h.brawlerId, team: 0, isBot: false, sx: sp0[i][0], sz: sp0[i][1], powerLevel: h.powerLevel || 1, starPower: Boolean(h.starPower) }));
      for (let i = t0.length; i < 3; i++) {
        roster.push({ id: `b0_${i}`, name: BOT_NAMES[i], brawlerId: BRAWLERS[(i + 1) % BRAWLERS.length].id, team: 0, isBot: true, sx: sp0[i][0], sz: sp0[i][1], powerLevel: 3, starPower: false });
      }
      t1.forEach((h, i) => roster.push({ id: h.uid, name: h.nick, brawlerId: h.brawlerId, team: 1, isBot: false, sx: sp1[i][0], sz: sp1[i][1], powerLevel: h.powerLevel || 1, starPower: Boolean(h.starPower) }));
      for (let i = t1.length; i < 3; i++) {
        roster.push({ id: `b1_${i}`, name: BOT_NAMES[i + 3], brawlerId: BRAWLERS[(i + 4) % BRAWLERS.length].id, team: 1, isBot: true, sx: sp1[i][0], sz: sp1[i][1], powerLevel: 3, starPower: false });
      }
      return roster;
    }

    // Solo Showdown (10 players)
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const sx = r2(Math.cos(a) * 13.5), sz = r2(Math.sin(a) * 8.4);
      const h = humans[i];
      if (h) {
        roster.push({ id: h.uid, name: h.nick, brawlerId: h.brawlerId, team: i, isBot: false, sx, sz, powerLevel: h.powerLevel || 1, starPower: Boolean(h.starPower) });
      } else {
        roster.push({ id: `bs_${i}`, name: BOT_NAMES[i % BOT_NAMES.length], brawlerId: BRAWLERS[i % BRAWLERS.length].id, team: i, isBot: true, sx, sz, powerLevel: 3, starPower: false });
      }
    }
    return roster;
  }

  startMatch({ modeId, mapId, brawlerId, difficulty = 'orta', tryMode = false, netRole = 'offline', roster = null, myNetId = 'p0' }) {
    this.clearMatch();
    this.netRole = netRole;
    this.myNetId = myNetId;
    this.tryingBrawlerId = tryMode ? brawlerId : null;
    this.matchMode = getModeById(modeId);
    this.curMap = getMapById(mapId);
    this.difficulty = difficulty;
    this.gridState = this.curMap.grid.map((row) => row.split(''));
    this.jumpPads = [];
    this.eliminatedOrder = [];

    this.renderer.setMenuMode(false);
    this.renderer.buildArena(
      this.curMap,
      this.matchMode.id,
      this.gridState,
      (x, z) => {
        if (this.netRole !== 'client') this.spawnHazard('crate', -1, 'world', x, z, 0.72, 2600, 999);
      },
      (jp) => this.jumpPads.push(jp)
    );

    this.matchTime = this.matchMode.dur;
    this.elapsed = 0;
    this.overtime = false;
    this.scoreT0 = 0;
    this.scoreT1 = 0;
    this.cartX = 0;
    this.stormRadius = 21.0;
    this.camShake = 0;

    if (Array.isArray(roster) && roster.length > 0) {
      for (const r of roster) {
        this.createEntity({
          ...r,
          isSelf: r.id === this.myNetId
        });
      }
    } else {
      const nick = this.storage.data.profile.nick || 'ZypherOyuncu';
      const mySaveBrawler = this.storage.data.brawlers[brawlerId] || { level: 1, starPowerUnlocked: false };
      const myPowerLvl = tryMode ? 11 : mySaveBrawler.level;
      const myStarPower = tryMode ? true : Boolean(mySaveBrawler.starPowerUnlocked);
      const avgBotLevel = Math.max(1, Math.min(11, Math.round(myPowerLvl)));

      if (this.matchMode.id === 'egitim_magarasi') {
        this.createEntity({ id: 'p0', name: nick, brawlerId, team: 0, isBot: false, isSelf: true, sx: -6, sz: 0, powerLevel: myPowerLvl, starPower: myStarPower });
        this.createEntity({ id: 'd1', name: 'Sabit Bot', brawlerId: 'tik', team: 1, isBot: true, isSelf: false, sx: 4, sz: -3.2, powerLevel: 1, isDummy: true, dummyKind: 'tank' });
        this.createEntity({ id: 'd2', name: 'Hareketli Bot', brawlerId: 'zipzip', team: 1, isBot: true, isSelf: false, sx: 5, sz: 3.2, powerLevel: 1, isDummy: true, dummyKind: 'mover' });
        this.createEntity({ id: 'd3', name: 'Atış Botu', brawlerId: 'civata', team: 1, isBot: true, isSelf: false, sx: 9.2, sz: 0, powerLevel: 1, isDummy: true, dummyKind: 'shooter' });
      } else if (this.matchMode.teamBased) {
        const sp0 = [[-14, -4], [-14, 0], [-14, 4]];
        const sp1 = [[14, -4], [14, 0], [14, 4]];
        this.createEntity({ id: 'p0', name: nick, brawlerId, team: 0, isBot: false, isSelf: true, sx: sp0[0][0], sz: sp0[0][1], powerLevel: myPowerLvl, starPower: myStarPower });
        for (let i = 1; i < 3; i++) {
          const rb = BRAWLERS[Math.floor(Math.random() * BRAWLERS.length)].id;
          this.createEntity({ id: `b0_${i}`, name: BOT_NAMES[i], brawlerId: rb, team: 0, isBot: true, isSelf: false, sx: sp0[i][0], sz: sp0[i][1], powerLevel: avgBotLevel, starPower: avgBotLevel >= 9 });
        }
        for (let i = 0; i < 3; i++) {
          const rb = BRAWLERS[Math.floor(Math.random() * BRAWLERS.length)].id;
          this.createEntity({ id: `b1_${i}`, name: BOT_NAMES[i + 3], brawlerId: rb, team: 1, isBot: true, isSelf: false, sx: sp1[i][0], sz: sp1[i][1], powerLevel: avgBotLevel, starPower: avgBotLevel >= 9 });
        }
      } else {
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * Math.PI * 2;
          const sx = Math.cos(a) * 13.5, sz = Math.sin(a) * 8.4;
          if (i === 0) {
            this.createEntity({ id: 'p0', name: nick, brawlerId, team: 0, isBot: false, isSelf: true, sx, sz, powerLevel: myPowerLvl, starPower: myStarPower });
          } else {
            const rb = BRAWLERS[i % BRAWLERS.length].id;
            this.createEntity({ id: `bs_${i}`, name: BOT_NAMES[i % BOT_NAMES.length], brawlerId: rb, team: i, isBot: true, isSelf: false, sx, sz, powerLevel: avgBotLevel, starPower: avgBotLevel >= 9 });
          }
        }
      }
    }

    // Hook up Firebase Live Multiplayer listeners
    if (this.netRole === 'host' && this.firebase) {
      this.firebase.subscribeLiveInputs((inputsMap) => {
        this.remoteInputs = inputsMap || {};
      });
    } else if (this.netRole === 'client' && this.firebase) {
      this.firebase.subscribeLiveState(
        (snap) => this.applyNetworkSnapshot(snap),
        (res) => this.handleRemoteMatchEnd(res)
      );
    }

    this.running = true;
    this.paused = false;
    this.sound.setMusicMode('match');

    const netTag = this.netRole === 'host' ? '🌐 CANLI ODA (HOST) • ' : (this.netRole === 'client' ? '🌐 CANLI ODA • ' : '');
    this.objBanner.textContent = `${netTag}${this.matchMode.icon} ${this.matchMode.goal}`;
    this.objBanner.classList.add('show');
    this.bannerT = 3.8;
  }

  createEntity({ id, name, brawlerId, team, isBot, isSelf, sx, sz, powerLevel = 1, starPower = false, isDummy = false, dummyKind = '' }) {
    const def = getBrawlerById(brawlerId);
    const myTeam = this.getSelf()?.team ?? 0;
    const isAllyVisual = isSelf || (this.matchMode.teamBased && team === myTeam);
    const rig = this.modelManager.createBrawlerRig(def, { team: isAllyVisual ? 0 : 1, isSelf, quality: this.storage.data.settings.gfx });
    rig.root.position.set(sx, 0, sz);
    this.renderer.dynGroup.add(rig.root);

    const anim = new AnimationController(rig, def.id);
    const maxHp = getScaledStat(def.hp, powerLevel);

    const labelEl = document.createElement('div');
    labelEl.className = 'ent-label';
    const emEl = document.createElement('div'); emEl.className = 'ent-emote'; emEl.style.display = 'none';
    const nEl = document.createElement('div');
    nEl.className = 'ent-name ' + (isSelf ? 'self' : (isAllyVisual ? 'ally' : 'enemy'));
    nEl.textContent = (isBot && !isDummy ? '🤖 ' : '') + name;
    const hpTr = document.createElement('div'); hpTr.className = 'ent-hp-track';
    const hpFl = document.createElement('div');
    hpFl.className = 'ent-hp-fill' + (!isAllyVisual ? ' enemy' : '');
    const hpTxt = document.createElement('span'); hpTxt.className = 'ent-hp-num'; hpTxt.textContent = String(maxHp);
    hpTr.append(hpFl, hpTxt);

    const amEl = document.createElement('div'); amEl.className = 'ent-ammo';
    const notches = [];
    for (let i = 0; i < 3; i++) {
      const nt = document.createElement('div'); nt.className = 'ent-notch';
      const nf = document.createElement('div'); nf.className = 'ent-notch-fill';
      nt.appendChild(nf); amEl.appendChild(nt); notches.push(nf);
    }
    const cubeBadge = document.createElement('div'); cubeBadge.className = 'ent-cube-badge'; cubeBadge.style.display = 'none';
    labelEl.append(emEl, cubeBadge, nEl, hpTr, amEl);
    this.labelLayer.appendChild(labelEl);

    const ent = {
      id, name, brawlerId, def, team, isBot, isSelf, isDummy, dummyKind,
      powerLevel, starPower,
      x: sx, y: 0, z: sz, targetX: sx, targetY: 0, targetZ: sz, targetRot: team === 0 ? Math.PI / 2 : -Math.PI / 2,
      spawnX: sx, spawnZ: sz, rot: team === 0 ? Math.PI / 2 : -Math.PI / 2,
      vx: 0, vz: 0, lastMoveVx: 0, lastMoveVz: 0,
      hp: maxHp, maxHp, ammo: 3, reloadT: 0, atkCd: 0,
      superCharge: this.matchMode.id === 'egitim_magarasi' ? 100 : 0,
      gadgetUses: 3, gadgetCd: 0,
      alive: true, respawnT: 0, shieldT: 2.0, tinShield: 0, tinShieldT: 0,
      sprintT: 0, invisT: 0, stunT: 0, slowT: 0,
      lastCombatT: 3.0, leapT: 0, leapDur: 0.55, leapSx: 0, leapSz: 0, leapTx: 0, leapTz: 0, leapDmg: 0, leapRad: 0,
      dashT: 0, dashDx: 0, dashDz: 0, dashHitIds: new Set(),
      cubes: 0, kills: 0, deaths: 0, dmgDealt: 0, healDone: 0,
      animPhase: Math.random() * 6, emoteT: 0, emoteTxt: '', dustCd: 0,
      aiPath: null, aiPathT: 0, aiStuckT: 0, aiLastX: sx, aiLastZ: sz, aiStrafe: Math.random() < 0.5 ? 1 : -1,
      aiRetreatLock: 0, aiMemory: null,
      rig, anim, labelEl, emEl, hpFl, hpTxt, notches, cubeBadge
    };
    this.entities.push(ent);
    return ent;
  }

  getSelf() {
    return this.entities.find((e) => e.isSelf) || null;
  }

  // ---- LOCAL PLAYER ACTION ENTRYPOINTS (CLIENT-AWARE) ----
  handleLocalAttack(dx, dz, mag = 0.85, worldPt = null) {
    const me = this.getSelf();
    if (!me || !me.alive) return;
    if (worldPt) {
      const rx = worldPt.x - me.x, rz = worldPt.z - me.z;
      const l = Math.hypot(rx, rz) || 1;
      dx = rx / l; dz = rz / l;
      mag = Math.min(1, l / me.def.atk.range);
    }
    if (this.netRole === 'client') {
      this.queueClientAction('atk', dx, dz, mag);
      me.anim.triggerAttack();
      this.sound.attack(me.def.id);
    } else {
      this.fireAttack(me, dx, dz, mag);
    }
  }

  handleLocalSuper(dx, dz, mag = 0.85, worldPt = null) {
    const me = this.getSelf();
    if (!me || !me.alive) return;
    if (worldPt) {
      const rx = worldPt.x - me.x, rz = worldPt.z - me.z;
      const l = Math.hypot(rx, rz) || 1;
      dx = rx / l; dz = rz / l;
      mag = Math.min(1, l / me.def.sup.range);
    }
    if (this.netRole === 'client') {
      if (me.superCharge >= 100) {
        this.queueClientAction('sup', dx, dz, mag);
        me.anim.triggerSuper();
        this.sound.superSfx();
      }
    } else {
      this.fireSuper(me, dx, dz, mag);
    }
  }

  handleLocalGadget() {
    const me = this.getSelf();
    if (!me || !me.alive) return;
    if (this.netRole === 'client') {
      if (me.gadgetUses > 0 && me.gadgetCd <= 0) {
        this.queueClientAction('gad', Math.sin(me.rot), Math.cos(me.rot), 1);
        this.sound.gadget();
      }
    } else {
      this.useGadget(me);
    }
  }

  handleLocalEmote(txt) {
    const me = this.getSelf();
    if (!me || !me.alive) return;
    if (this.netRole === 'client') {
      this.queueClientAction('em', 0, 0, 0, txt);
      this.showEmote(me, txt);
    } else {
      this.showEmote(me, txt);
    }
  }

  queueClientAction(kind, ax, az, mag, em = '') {
    this.clientActionSeq += 1;
    this.clientPendingAction = { seq: this.clientActionSeq, kind, ax: r2(ax || 0), az: r2(az || 1), mag: r2(mag || 0.8), em };
    this.netSendAcc = 999; // flush immediately on next frame
  }

  canSee(viewer, target) {
    if (!target.alive) return false;
    if (viewer === target) return true;
    if (this.matchMode.teamBased && viewer.team === target.team) return true;
    if (target.invisT > 0 && Math.hypot(viewer.x - target.x, viewer.z - target.z) > 2.4) return false;
    if (this.isInBush(target.x, target.z)) {
      const d = Math.hypot(viewer.x - target.x, viewer.z - target.z);
      if (d > 3.8 && target.lastCombatT > 1.15) return false;
    }
    return true;
  }

  findAutoAimForSelf() {
    const me = this.getSelf();
    if (!me || !me.alive) return null;
    let best = null, bd = 999;
    for (const o of this.entities) {
      if (o === me || !o.alive) continue;
      if (this.matchMode.teamBased && o.team === me.team) continue;
      if (!this.canSee(me, o)) continue;
      const d = Math.hypot(o.x - me.x, o.z - me.z);
      if (d < bd) { bd = d; best = o; }
    }
    if (best) {
      const d = Math.hypot(best.x - me.x, best.z - me.z) || 1;
      return { dx: (best.x - me.x) / d, dz: (best.z - me.z) / d };
    }
    return { dx: Math.sin(me.rot), dz: Math.cos(me.rot) };
  }

  spawnHazard(kind, team, ownerId, x, z, radius, hp, ttl) {
    const mesh = this.renderer.createHazardMesh(kind, team, x, z, radius);
    this.hazards.push({ id: this.nextHazId++, kind, team, ownerId, x, z, radius, hp, maxHp: hp, ttl, mesh, fireCd: 0.55 });
  }

  spawnDmgText(x, y, z, txt, col) {
    const el = document.createElement('div');
    el.className = 'dmg-float';
    el.textContent = txt;
    el.style.color = col;
    this.labelLayer.appendChild(el);
    this.floatingNums.push({ el, x, y, z, life: 0.78 });
  }

  addKillFeed(killer, victim) {
    const div = document.createElement('div');
    div.className = 'kf-item';
    const myTeam = this.getSelf()?.team ?? 0;
    const kS = document.createElement('span');
    kS.textContent = killer.name;
    kS.style.color = (killer.isSelf || (this.matchMode.teamBased && killer.team === myTeam)) ? '#4ade80' : '#fb7185';
    const mS = document.createElement('span'); mS.textContent = ' 💥 ';
    const vS = document.createElement('span');
    vS.textContent = victim.name;
    vS.style.color = (victim.isSelf || (this.matchMode.teamBased && victim.team === myTeam)) ? '#4ade80' : '#fb7185';
    div.append(kS, mS, vS);
    this.killFeed.prepend(div);
    while (this.killFeed.children.length > 4) this.killFeed.lastChild.remove();
    setTimeout(() => { try { div.remove(); } catch (e) {} }, 4000);
  }

  showEmote(ent, txt) {
    if (!ent || !ent.alive) return;
    ent.emoteTxt = txt;
    ent.emEl.textContent = txt;
    ent.emEl.style.display = 'block';
    ent.emoteT = 2.4;
    this.sound.click();
  }

  damageEntity(attacker, target, rawDmg, knockX = 0, knockZ = 0) {
    if (!target.alive || target.shieldT > 0) return;
    const cubeMult = attacker ? (1 + (attacker.cubes || 0) * 0.12) : 1;
    let dmg = Math.round(rawDmg * cubeMult);

    if (target.def.id === 'tik' && target.starPower && target.hp < target.maxHp * 0.4) {
      dmg = Math.round(dmg * 0.8);
    }

    target.lastCombatT = 0;
    target.anim.triggerHit(knockX >= 0 ? 1 : -1);

    if (target.tinShield > 0) {
      const abs = Math.min(target.tinShield, dmg);
      target.tinShield -= abs;
      dmg -= abs;
    }

    if (dmg > 0) {
      target.hp -= dmg;
      if (attacker) {
        attacker.dmgDealt += dmg;
        attacker.superCharge = Math.min(100, attacker.superCharge + Math.min(28, dmg * 0.022));
      }
      this.spawnDmgText(target.x, 2.05, target.z, `-${dmg}`, '#fda4af');
      if (attacker && attacker.isSelf) {
        this.sound.hit();
        this.camShake = Math.min(0.32, this.camShake + 0.08);
      }
    } else {
      this.spawnDmgText(target.x, 2.05, target.z, 'KALKAN', '#38bdf8');
    }

    if (knockX || knockZ) {
      target.vx += knockX;
      target.vz += knockZ;
    }

    if (target.hp <= 0) {
      target.hp = 0;
      target.alive = false;
      target.deaths += 1;
      target.respawnT = target.isDummy ? 2.5 : this.matchMode.respawn;
      target.rig.root.visible = false;
      target.labelEl.style.display = 'none';
      this.renderer.spawnParticles(target.x, 0.9, target.z, target.def.colors.primary, 14, this.storage.data.settings.gfx);
      this.renderer.spawnParticles(target.x, 1.1, target.z, target.def.colors.secondary, 8, this.storage.data.settings.gfx);
      this.renderer.spawnShockwave(target.x, target.z, target.def.colors.primary, 2.8);
      this.sound.ko();

      if (attacker && attacker !== target) {
        attacker.kills += 1;
        this.addKillFeed(attacker, target);
        if (this.matchMode.id === 'takim_kapismasi') {
          if (attacker.team === 0) this.scoreT0 += 1;
          else this.scoreT1 += 1;
        }
      }
      if (this.matchMode.id === 'son_yildiz') {
        this.eliminatedOrder.push(target.id);
        this.spawnHazard('battery', -1, 'world', target.x, target.z, 0.65, 1, 999);
      }
    }
  }

  healEntity(healer, target, amt) {
    if (!target.alive) return;
    const real = Math.min(target.maxHp - target.hp, Math.round(amt));
    if (real <= 0) return;
    target.hp += real;
    if (healer) healer.healDone += real;
    this.spawnDmgText(target.x, 2.15, target.z, `+${real}`, '#4ade80');
    this.sound.heal();
  }

  fireAttack(ent, dx, dz, mag = 0.85, worldPt = null) {
    if (!ent || !ent.alive || ent.ammo < 1 || ent.atkCd > 0 || ent.stunT > 0) return;
    if (worldPt) {
      const rx = worldPt.x - ent.x, rz = worldPt.z - ent.z;
      const l = Math.hypot(rx, rz) || 1;
      dx = rx / l; dz = rz / l;
      mag = Math.min(1, l / ent.def.atk.range);
    }
    const a = ent.def.atk;
    ent.ammo -= 1;
    ent.atkCd = a.cd;
    ent.lastCombatT = 0;
    ent.invisT = 0;
    ent.rot = Math.atan2(dx, dz);
    ent.anim.triggerAttack();
    if (ent.isSelf || Math.hypot(ent.x - (this.getSelf()?.x || 0), ent.z - (this.getSelf()?.z || 0)) < 14) {
      this.sound.attack(ent.def.id);
    }

    let scaledDmg = getScaledStat(a.dmg, ent.powerLevel);
    let scaledMaxDmg = a.maxDmg ? getScaledStat(a.maxDmg, ent.powerLevel) : scaledDmg;
    const scaledHeal = a.heal ? getScaledStat(a.heal, ent.powerLevel) : 0;

    if (ent.def.id === 'mina' && ent.starPower && this.isInBush(ent.x, ent.z)) {
      scaledDmg = Math.round(scaledDmg * 1.18);
      scaledMaxDmg = Math.round(scaledMaxDmg * 1.18);
    }

    const baseAng = ent.rot;
    if (a.kind === 'lob' || a.kind === 'firework_lob') {
      const dist = Math.min(a.range, Math.max(2.0, mag * a.range));
      const tx = ent.x + Math.sin(baseAng) * dist;
      const tz = ent.z + Math.cos(baseAng) * dist;
      const rad = (ent.def.id === 'feri' && ent.starPower) ? a.radius * 1.18 : a.radius;
      this.spawnProjectile(ent, a.kind, false, ent.x, ent.z, tx, tz, a.speed, scaledDmg, rad, a.col, 0);
    } else {
      const cnt = a.pellets || 1;
      for (let i = 0; i < cnt; i++) {
        const off = cnt > 1 ? ((i / (cnt - 1)) - 0.5) * (a.spread || 0.4) : 0;
        const ang = baseAng + off;
        this.spawnProjectile(
          ent, a.kind, false, ent.x, ent.z,
          ent.x + Math.sin(ang) * a.range,
          ent.z + Math.cos(ang) * a.range,
          a.speed, scaledDmg, 0.36, a.col, 0, scaledHeal, scaledMaxDmg
        );
      }
    }
  }

  fireSuper(ent, dx, dz, mag = 0.85, worldPt = null) {
    if (!ent || !ent.alive || ent.superCharge < 100 || ent.stunT > 0) return;
    if (worldPt) {
      const rx = worldPt.x - ent.x, rz = worldPt.z - ent.z;
      const l = Math.hypot(rx, rz) || 1;
      dx = rx / l; dz = rz / l;
      mag = Math.min(1, l / ent.def.sup.range);
    }
    const s = ent.def.sup;
    ent.superCharge = 0;
    ent.lastCombatT = 0;
    ent.invisT = 0;
    ent.rot = Math.atan2(dx, dz);
    ent.anim.triggerSuper();
    this.sound.superSfx();
    this.renderer.spawnShockwave(ent.x, ent.z, s.col, 3.2);
    if (ent.isSelf) this.camShake = 0.28;

    if (ent.def.id === 'vakvak' && ent.starPower) {
      this.healEntity(ent, ent, 500);
    }

    const scaledDmg = getScaledStat(s.dmg, ent.powerLevel);
    const ang = ent.rot;
    const dist = Math.min(s.range, Math.max(2.0, mag * s.range));
    const tx = ent.x + Math.sin(ang) * dist;
    const tz = ent.z + Math.cos(ang) * dist;

    if (s.kind === 'dash_knock') {
      ent.dashT = 0.44;
      ent.dashDx = Math.sin(ang);
      ent.dashDz = Math.cos(ang);
      ent.dashHitIds.clear();
    } else if (s.kind === 'mega_wave') {
      for (let i = -2; i <= 2; i++) {
        const a = ang + i * 0.16;
        this.spawnProjectile(ent, 'wave', true, ent.x, ent.z, ent.x + Math.sin(a) * s.range, ent.z + Math.cos(a) * s.range, 16.5, scaledDmg, 0.72, s.col, 0);
      }
    } else if (s.kind === 'bounce_marble') {
      this.spawnProjectile(ent, 'bounce', true, ent.x, ent.z, ent.x + Math.sin(ang) * s.range, ent.z + Math.cos(ang) * s.range, 24, scaledDmg, s.radius, s.col, 3);
    } else if (s.kind === 'cube_wall') {
      const wallHp = (ent.def.id === 'blok' && ent.starPower) ? 3300 : 2400;
      [-1.35, 0, 1.35].forEach((off) => {
        const wx = tx + Math.cos(ang) * off, wz = tz - Math.sin(ang) * off;
        this.spawnHazard('temp_wall', ent.team, ent.id, wx, wz, 0.72, wallHp, 7.5);
      });
    } else if (s.kind === 'spring_leap') {
      ent.leapT = 0.54; ent.leapDur = 0.54;
      ent.leapSx = ent.x; ent.leapSz = ent.z;
      ent.leapTx = tx; ent.leapTz = tz;
      ent.leapDmg = scaledDmg; ent.leapRad = s.radius;
    } else if (s.kind === 'heal_field') {
      this.spawnHazard('heal_field', ent.team, ent.id, tx, tz, s.radius, 1, 5.2);
    } else if (s.kind === 'mini_turret') {
      for (let i = this.hazards.length - 1; i >= 0; i--) {
        if (this.hazards[i].kind === 'turret' && this.hazards[i].ownerId === ent.id) {
          this.renderer.dynGroup.remove(this.hazards[i].mesh);
          this.hazards.splice(i, 1);
        }
      }
      this.spawnHazard('turret', ent.team, ent.id, tx, tz, 0.72, getScaledStat(2700, ent.powerLevel), 18.0);
    } else if (s.kind === 'firework_rain') {
      for (let i = 0; i < 5; i++) {
        const rx = tx + (Math.random() - 0.5) * 3.8;
        const rz = tz + (Math.random() - 0.5) * 3.8;
        this.spawnProjectile(ent, 'firework_super', true, ent.x, ent.z, rx, rz, 11.5 + i * 1.1, scaledDmg, 2.25, s.col, 0);
      }
    }
  }

  useGadget(ent) {
    if (!ent || !ent.alive || ent.gadgetUses <= 0 || ent.gadgetCd > 0 || ent.stunT > 0) return;
    const g = ent.def.gad;
    ent.gadgetUses -= 1;
    ent.gadgetCd = g.cd;
    this.sound.gadget();
    this.renderer.spawnParticles(ent.x, 1.15, ent.z, ent.def.colors.accent, 8, this.storage.data.settings.gfx);

    if (g.kind === 'tin_shield') {
      ent.tinShield = 1300;
      ent.tinShieldT = 2.8;
    } else if (g.kind === 'quick_sprint') {
      ent.sprintT = 1.7;
    } else if (g.kind === 'back_hop') {
      ent.vx -= Math.sin(ent.rot) * 14.5;
      ent.vz -= Math.cos(ent.rot) * 14.5;
    } else if (g.kind === 'slow_glue') {
      this.spawnHazard('slow_glue', ent.team, ent.id, ent.x, ent.z, 2.9, 1, 5.0);
    } else if (g.kind === 'invis_cloak') {
      ent.invisT = 1.8;
      ent.sprintT = 1.8;
    } else if (g.kind === 'instant_heal') {
      let best = ent;
      for (const o of this.entities) {
        if (o.alive && o.team === ent.team && o.hp / o.maxHp < best.hp / best.maxHp && Math.hypot(o.x - ent.x, o.z - ent.z) < 8.5) {
          best = o;
        }
      }
      this.healEntity(ent, best, 1250);
    } else if (g.kind === 'instant_reload') {
      ent.ammo = 3;
      ent.reloadT = 0;
      ent.sprintT = 1.6;
    } else if (g.kind === 'stun_pop') {
      this.renderer.spawnShockwave(ent.x, ent.z, '#facc15', 4.2);
      for (const o of this.entities) {
        if (o.alive && o !== ent && (!this.matchMode.teamBased || o.team !== ent.team)) {
          const dx = o.x - ent.x, dz = o.z - ent.z, d = Math.hypot(dx, dz) || 1;
          if (d < 4.2) {
            o.stunT = 1.2;
            this.damageEntity(ent, o, 460, (dx / d) * 11, (dz / d) * 11);
          }
        }
      }
    }
  }

  spawnProjectile(owner, kind, isSuper, sx, sz, tx, tz, spd, dmg, radius, col, bounces, heal = 0, maxDmg = dmg) {
    const mesh = this.renderer.createProjectileMesh(col, isSuper);
    mesh.position.set(sx, 0.92, sz);
    const dx = tx - sx, dz = tz - sz, dist = Math.hypot(dx, dz) || 1;
    const isLob = kind === 'lob' || kind === 'firework_lob' || kind === 'firework_super';
    this.projectiles.push({
      id: this.nextProjId++,
      owner, team: owner.team, kind, isSuper, mesh,
      x: sx, y: 0.92, z: sz, sx, sz, tx, tz,
      vx: (dx / dist) * spd, vz: (dz / dist) * spd,
      totalDist: dist, traveled: 0, dmg, maxDmg, heal, radius, col, bounces, isLob
    });
  }

  moveEntity(ent, mx, mz, dt) {
    if (!ent.alive || ent.stunT > 0) return;
    let spd = ent.def.speed;
    if (ent.sprintT > 0) spd *= 1.42;
    if (ent.slowT > 0) spd *= 0.55;
    if (ent.def.id === 'tik' && ent.starPower && ent.hp < ent.maxHp * 0.4) spd *= 1.10;

    const oldX = ent.x, oldZ = ent.z;
    const nx = ent.x + (mx * spd + ent.vx) * dt;
    const nz = ent.z + (mz * spd + ent.vz) * dt;
    ent.vx *= Math.pow(0.02, dt);
    ent.vz *= Math.pow(0.02, dt);

    const r = ent.def.radius;
    const canX = !this.isSolidTile(this.worldToGrid(nx + r, ent.z).gx, this.worldToGrid(nx + r, ent.z).gz) &&
                 !this.isSolidTile(this.worldToGrid(nx - r, ent.z).gx, this.worldToGrid(nx - r, ent.z).gz);
    const canZ = !this.isSolidTile(this.worldToGrid(ent.x, nz + r).gx, this.worldToGrid(ent.x, nz + r).gz) &&
                 !this.isSolidTile(this.worldToGrid(ent.x, nz - r).gx, this.worldToGrid(ent.x, nz - r).gz);
    if (canX) ent.x = nx;
    if (canZ) ent.z = nz;

    for (const hz of this.hazards) {
      if (hz.kind !== 'temp_wall') continue;
      const dx = ent.x - hz.x, dz = ent.z - hz.z;
      const minD = r + hz.radius;
      const d = Math.hypot(dx, dz) || 0.001;
      if (d < minD) {
        ent.x = hz.x + (dx / d) * minD;
        ent.z = hz.z + (dz / d) * minD;
      }
    }

    ent.lastMoveVx = (ent.x - oldX) / Math.max(0.001, dt);
    ent.lastMoveVz = (ent.z - oldZ) / Math.max(0.001, dt);
    const actualSpeed = Math.hypot(ent.lastMoveVx, ent.lastMoveVz);

    if (Math.hypot(mx, mz) > 0.1) {
      const targetRot = Math.atan2(mx, mz);
      let diff = targetRot - ent.rot;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      ent.rot += diff * Math.min(1, dt * 16);
      ent.animPhase += dt * actualSpeed;
    }

    ent.dustCd -= dt;
    if (actualSpeed > 2.5 && ent.dustCd <= 0 && ent.y < 0.1 && this.storage.data.settings.gfx !== 'dusuk') {
      ent.dustCd = 0.24;
      this.renderer.spawnParticles(ent.x, 0.08, ent.z, '#e2e8f0', 1, this.storage.data.settings.gfx);
    }
  }

  // ---- HOST NETWORK SNAPSHOT EXPORT ----
  buildNetworkSnapshot() {
    return {
      t: r2(this.matchTime),
      ov: this.overtime ? 1 : 0,
      s0: Math.round(this.scoreT0),
      s1: Math.round(this.scoreT1),
      cx: r2(this.cartX),
      sr: r2(this.stormRadius),
      bw: Array.from(this.brokenWallKeys),
      e: this.entities.map((e) => ({
        id: e.id,
        x: r2(e.x), y: r2(e.y), z: r2(e.z), r: r2(e.rot),
        hp: Math.round(e.hp), mh: Math.round(e.maxHp),
        am: e.ammo, rl: r2(e.reloadT), sp: Math.round(e.superCharge),
        gu: e.gadgetUses, gc: r2(e.gadgetCd),
        al: e.alive ? 1 : 0, sh: (e.shieldT > 0 || e.tinShield > 0) ? 1 : 0,
        iv: e.invisT > 0 ? 1 : 0, st: e.stunT > 0 ? 1 : 0,
        cb: e.cubes, kl: e.kills, dm: Math.round(e.dmgDealt), hl: Math.round(e.healDone),
        em: e.emoteT > 0 ? e.emoteTxt : ''
      })),
      p: this.projectiles.map((pr) => ({
        id: pr.id, x: r2(pr.x), y: r2(pr.y), z: r2(pr.z), c: pr.col, s: pr.isSuper ? 1 : 0
      })),
      h: this.hazards.map((hz) => ({
        id: hz.id, k: hz.kind, tm: hz.team, x: r2(hz.x), z: r2(hz.z), rd: r2(hz.radius)
      }))
    };
  }

  // ---- CLIENT NETWORK SNAPSHOT APPLY ----
  applyNetworkSnapshot(snap) {
    if (!snap || this.netRole !== 'client' || !this.running) return;
    this.matchTime = snap.t ?? this.matchTime;
    this.overtime = Boolean(snap.ov);
    this.scoreT0 = snap.s0 ?? 0;
    this.scoreT1 = snap.s1 ?? 0;
    this.cartX = snap.cx ?? 0;
    this.stormRadius = snap.sr ?? 21;

    if (Array.isArray(snap.bw)) {
      for (const key of snap.bw) {
        if (!this.brokenWallKeys.has(key)) {
          const [gx, gz] = key.split(',').map(Number);
          this.breakWall(gx, gz);
        }
      }
    }

    if (Array.isArray(snap.e)) {
      for (const se of snap.e) {
        const ent = this.entities.find((x) => x.id === se.id);
        if (!ent) continue;
        const prevHp = ent.hp;
        const prevAlive = ent.alive;
        ent.targetX = se.x;
        ent.targetY = se.y;
        ent.targetZ = se.z;
        ent.targetRot = se.r;
        ent.hp = se.hp;
        ent.maxHp = se.mh;
        ent.ammo = se.am;
        ent.reloadT = se.rl;
        ent.superCharge = se.sp;
        ent.gadgetUses = se.gu;
        ent.gadgetCd = se.gc;
        ent.alive = Boolean(se.al);
        ent.shieldT = se.sh ? 0.5 : 0;
        ent.invisT = se.iv ? 0.5 : 0;
        ent.stunT = se.st ? 0.5 : 0;
        ent.cubes = se.cb || 0;
        ent.kills = se.kl || 0;
        ent.dmgDealt = se.dm || 0;
        ent.healDone = se.hl || 0;

        if (se.em && se.em !== ent.emoteTxt) {
          this.showEmote(ent, se.em);
        }
        if (prevAlive && ent.alive && se.hp < prevHp) {
          ent.anim.triggerHit(1);
          this.spawnDmgText(ent.x, 2.05, ent.z, `-${prevHp - se.hp}`, '#fda4af');
        } else if (prevAlive && ent.alive && se.hp > prevHp + 40) {
          this.spawnDmgText(ent.x, 2.1, ent.z, `+${se.hp - prevHp}`, '#4ade80');
        }
        if (prevAlive && !ent.alive) {
          this.renderer.spawnParticles(ent.x, 0.9, ent.z, ent.def.colors.primary, 12, this.storage.data.settings.gfx);
          this.sound.ko();
        }
      }
    }

    // Sync Projectiles visually
    const seenP = new Set();
    if (Array.isArray(snap.p)) {
      for (const sp of snap.p) {
        seenP.add(sp.id);
        let m = this.clientProjMeshes.get(sp.id);
        if (!m) {
          m = this.renderer.createProjectileMesh(sp.c, Boolean(sp.s));
          this.clientProjMeshes.set(sp.id, m);
        }
        m.position.set(sp.x, sp.y, sp.z);
      }
    }
    for (const [id, m] of this.clientProjMeshes.entries()) {
      if (!seenP.has(id)) {
        this.renderer.dynGroup.remove(m);
        this.clientProjMeshes.delete(id);
      }
    }

    // Sync Hazards visually
    const seenH = new Set();
    if (Array.isArray(snap.h)) {
      for (const sh of snap.h) {
        seenH.add(sh.id);
        let m = this.clientHazMeshes.get(sh.id);
        if (!m) {
          m = this.renderer.createHazardMesh(sh.k, sh.tm, sh.x, sh.z, sh.rd);
          this.clientHazMeshes.set(sh.id, m);
        }
        m.position.x = sh.x;
        m.position.z = sh.z;
      }
    }
    for (const [id, m] of this.clientHazMeshes.entries()) {
      if (!seenH.has(id)) {
        this.renderer.dynGroup.remove(m);
        this.clientHazMeshes.delete(id);
      }
    }
  }

  handleRemoteMatchEnd(payload) {
    if (!payload || !this.running) return;
    this.running = false;
    const me = this.getSelf();
    const myTeam = me ? me.team : 0;
    const won = this.matchMode.id === 'son_yildiz'
      ? (payload.winnerId === me?.id)
      : (payload.winnerTeam === myTeam);
    const placement = won ? 1 : (this.matchMode.id === 'son_yildiz' ? 5 : 2);
    const isMvp = Boolean(me && payload.mvpId === me.id);
    const mvp = this.entities.find((e) => e.id === payload.mvpId) || this.entities[0];

    const progressionResult = this.storage.recordMatchResult({
      modeId: this.matchMode.id,
      mapName: this.curMap.name,
      brawlerId: me ? me.brawlerId : this.storage.data.profile.selectedBrawler,
      won,
      placement,
      kills: me ? me.kills : 0,
      damage: me ? me.dmgDealt : 0,
      healing: me ? me.healDone : 0,
      isMvp
    });

    if (won) this.sound.victory();
    else this.sound.defeat();

    if (this.onMatchEnd) {
      this.onMatchEnd({
        titleTxt: won ? '🏆 ZAFER!' : '😢 YENİLGİ',
        won,
        placement,
        mode: this.matchMode,
        map: this.curMap,
        entities: this.entities.filter((e) => !e.isDummy),
        mvp,
        isMvp,
        progressionResult
      });
    }
  }

  finishMatch(winnerTeam, titleTxt) {
    if (!this.running) return;
    this.running = false;

    const me = this.getSelf();
    let placement = 1;
    let won = false;
    let winnerId = '';

    if (this.matchMode.id === 'son_yildiz') {
      const alive = this.entities.filter((e) => e.alive);
      winnerId = alive[0]?.id || '';
      if (me && me.alive) {
        placement = 1;
        won = true;
      } else {
        const idx = this.eliminatedOrder.indexOf(me?.id);
        placement = idx >= 0 ? (10 - idx) : alive.length + 1;
        won = placement <= 4;
      }
    } else {
      won = winnerTeam === (me?.team ?? 0);
      placement = won ? 1 : 2;
    }

    let mvp = this.entities[0];
    let bestContrib = -1;
    for (const e of this.entities) {
      if (e.isDummy) continue;
      const contrib = e.kills * 900 + e.dmgDealt + e.healDone * 1.15 + ((this.matchMode.teamBased && e.team === winnerTeam) ? 600 : 0);
      if (contrib > bestContrib) {
        bestContrib = contrib;
        mvp = e;
      }
    }

    if (this.netRole === 'host' && this.firebase) {
      this.firebase.publishMatchResult({
        winnerTeam,
        winnerId,
        mvpId: mvp?.id || '',
        finishedAt: Date.now()
      });
    }

    const isMvp = Boolean(me && mvp === me);
    const progressionResult = this.storage.recordMatchResult({
      modeId: this.matchMode.id,
      mapName: this.curMap.name,
      brawlerId: me ? me.brawlerId : this.storage.data.profile.selectedBrawler,
      won,
      placement,
      kills: me ? me.kills : 0,
      damage: me ? me.dmgDealt : 0,
      healing: me ? me.healDone : 0,
      isMvp
    });

    if (won) this.sound.victory();
    else this.sound.defeat();

    if (this.onMatchEnd) {
      this.onMatchEnd({
        titleTxt,
        won,
        placement,
        mode: this.matchMode,
        map: this.curMap,
        entities: this.entities.filter((e) => !e.isDummy),
        mvp,
        isMvp,
        progressionResult
      });
    }
  }

  update(dt, t, inputManager) {
    if (!this.running || this.paused) return;
    this.elapsed += dt;
    if (this.bannerT > 0) {
      this.bannerT -= dt;
      if (this.bannerT <= 0) this.objBanner.classList.remove('show');
    }
    if (this.camShake > 0) this.camShake = Math.max(0, this.camShake - dt * 2.6);

    // ---- ONLINE CLIENT LOOP (INTERPOLATED 60 FPS VIEW + INPUT UPLINK) ----
    if (this.netRole === 'client') {
      this.netSendAcc += dt;
      if (this.netSendAcc >= 0.065) {
        this.netSendAcc = 0;
        const mv = inputManager.getMoveVector();
        const act = this.clientPendingAction;
        this.firebase?.sendClientInput({
          mx: r2(mv.x),
          mz: r2(mv.z),
          act: act || null,
          ts: Date.now()
        });
        this.clientPendingAction = null;
      }

      const me = this.getSelf();
      for (const e of this.entities) {
        const oldX = e.x, oldZ = e.z;
        e.x += (e.targetX - e.x) * Math.min(1, dt * 14);
        e.y += (e.targetY - e.y) * Math.min(1, dt * 14);
        e.z += (e.targetZ - e.z) * Math.min(1, dt * 14);
        let dR = e.targetRot - e.rot;
        while (dR > Math.PI) dR -= Math.PI * 2;
        while (dR < -Math.PI) dR += Math.PI * 2;
        e.rot += dR * Math.min(1, dt * 14);
        if (e.emoteT > 0) { e.emoteT -= dt; if (e.emoteT <= 0) { e.emEl.style.display = 'none'; e.emoteTxt = ''; } }

        const vis = me ? this.canSee(me, e) : true;
        e.rig.root.visible = e.alive && vis;
        e.labelEl.style.display = (e.alive && vis) ? 'flex' : 'none';
        e.rig.root.position.set(e.x, e.y, e.z);
        e.rig.root.rotation.y = e.rot;
        e.rig.shieldSphere.visible = e.shieldT > 0;
        const spd = Math.hypot((e.x - oldX) / Math.max(0.001, dt), (e.z - oldZ) / Math.max(0.001, dt));
        e.anim.update(dt, {
          speed: spd,
          stunned: e.stunT > 0,
          alive: e.alive,
          mode: 'match',
          superReady: e.superCharge >= 100,
          inBush: this.isInBush(e.x, e.z),
          invisible: e.invisT > 0
        });
      }

      if (this.renderer.cartMesh) this.renderer.cartMesh.position.x = this.cartX;
      if (this.renderer.stormRing) this.renderer.stormRing.scale.setScalar(this.stormRadius / 19.2);
      this.renderer.updateEnvironmentFX(dt, t);
      this.updateCameraAndHUD(dt, me, inputManager);
      this.renderer.renderer.render(this.renderer.scene, this.renderer.camera);
      return;
    }

    // ---- HOST / OFFLINE AUTHORITATIVE SIMULATION ----
    if (this.matchMode.id !== 'egitim_magarasi') {
      this.matchTime = Math.max(0, this.matchTime - dt);
      if (this.matchTime <= 0) {
        if (this.matchMode.teamBased && this.scoreT0 === this.scoreT1 && !this.overtime) {
          this.overtime = true;
          this.matchTime = 30;
          this.objBanner.textContent = '⏱️ UZATMA! İLK ÖNE GEÇEN KAZANIR!';
          this.objBanner.classList.add('show');
          this.bannerT = 3.0;
        } else {
          const wTeam = this.scoreT0 >= this.scoreT1 ? 0 : 1;
          this.finishMatch(wTeam, wTeam === 0 ? '🏆 ZAFER!' : '😢 YENİLGİ');
          return;
        }
      }
    }

    const me = this.getSelf();
    if (me && me.alive && me.leapT <= 0 && me.dashT <= 0) {
      const mv = inputManager.getMoveVector();
      this.moveEntity(me, mv.x, mv.z, dt);
    }

    for (const e of this.entities) {
      if (!e.alive) {
        e.respawnT -= dt;
        if (e.respawnT <= 0 && this.matchMode.id !== 'son_yildiz') {
          e.alive = true;
          e.hp = e.maxHp;
          e.ammo = 3;
          e.x = e.spawnX;
          e.z = e.spawnZ;
          e.shieldT = 2.0;
          e.rig.root.visible = true;
          e.labelEl.style.display = 'flex';
        }
        continue;
      }

      if (e.shieldT > 0) e.shieldT -= dt;
      if (e.atkCd > 0) e.atkCd -= dt;
      if (e.gadgetCd > 0) e.gadgetCd = Math.max(0, e.gadgetCd - dt);
      if (e.sprintT > 0) e.sprintT -= dt;
      if (e.invisT > 0) e.invisT -= dt;
      if (e.stunT > 0) e.stunT -= dt;
      if (e.slowT > 0) e.slowT -= dt;
      if (e.tinShieldT > 0) {
        e.tinShieldT -= dt;
        if (e.tinShieldT <= 0) e.tinShield = 0;
      }
      if (e.emoteT > 0) {
        e.emoteT -= dt;
        if (e.emoteT <= 0) { e.emEl.style.display = 'none'; e.emoteTxt = ''; }
      }

      if (e.ammo < 3) {
        e.reloadT += dt;
        if (e.reloadT >= e.def.atk.reload) {
          e.reloadT = 0;
          e.ammo = Math.min(3, e.ammo + 1);
        }
      }

      e.lastCombatT += dt;
      if (e.lastCombatT >= 3.0 && e.hp < e.maxHp) {
        e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.10 * dt);
      }

      if (e.dashT > 0) {
        e.dashT -= dt;
        this.moveEntity(e, e.dashDx * 2.5, e.dashDz * 2.5, dt);
        const fg = this.worldToGrid(e.x + e.dashDx * 0.95, e.z + e.dashDz * 0.95);
        this.breakWall(fg.gx, fg.gz);
        for (const o of this.entities) {
          if (o !== e && o.alive && (!this.matchMode.teamBased || o.team !== e.team) && !e.dashHitIds.has(o.id)) {
            if (Math.hypot(o.x - e.x, o.z - e.z) < 1.55) {
              e.dashHitIds.add(o.id);
              this.damageEntity(e, o, getScaledStat(e.def.sup.dmg, e.powerLevel), e.dashDx * 14, e.dashDz * 14);
            }
          }
        }
      }

      if (e.leapT > 0) {
        e.leapT -= dt;
        const p = 1 - Math.max(0, e.leapT / e.leapDur);
        e.x = e.leapSx + (e.leapTx - e.leapSx) * p;
        e.z = e.leapSz + (e.leapTz - e.leapSz) * p;
        e.y = Math.sin(p * Math.PI) * 3.9;
        if (e.leapT <= 0) {
          e.y = 0;
          this.renderer.spawnParticles(e.x, 0.4, e.z, e.def.colors.secondary, 10, this.storage.data.settings.gfx);
          this.renderer.spawnShockwave(e.x, e.z, e.def.colors.secondary, 3.6);
          this.sound.boing();
          if (e.leapDmg > 0) {
            for (const o of this.entities) {
              if (o !== e && o.alive && (!this.matchMode.teamBased || o.team !== e.team) && Math.hypot(o.x - e.x, o.z - e.z) < e.leapRad) {
                if (e.def.id === 'zipzip' && e.starPower) o.slowT = Math.max(o.slowT, 0.7);
                this.damageEntity(e, o, e.leapDmg, (o.x - e.x) * 4, (o.z - e.z) * 4);
              }
            }
          }
        }
      }

      for (const jp of this.jumpPads) {
        if (e.leapT <= 0 && Math.hypot(e.x - jp.x, e.z - jp.z) < 0.72) {
          e.leapT = 0.56; e.leapDur = 0.56;
          e.leapSx = e.x; e.leapSz = e.z;
          e.leapTx = jp.tx; e.leapTz = jp.tz;
          e.leapDmg = 0; e.leapRad = 0;
          this.sound.boing();
        }
      }

      // Remote Human Players controlled via Firebase RTDB Inputs (or Bot AI if disconnected!)
      if (!e.isSelf && !e.isBot && e.leapT <= 0 && e.dashT <= 0) {
        const inp = this.remoteInputs[e.id];
        if (inp && Date.now() - (inp.ts || 0) < 8000) {
          const mx = Math.max(-1, Math.min(1, Number(inp.mx) || 0));
          const mz = Math.max(-1, Math.min(1, Number(inp.mz) || 0));
          this.moveEntity(e, mx, mz, dt);
          if (inp.act && inp.act.seq && inp.act.seq !== this.lastActionSeqByPeer[e.id]) {
            this.lastActionSeqByPeer[e.id] = inp.act.seq;
            if (inp.act.kind === 'atk') this.fireAttack(e, inp.act.ax, inp.act.az, inp.act.mag);
            else if (inp.act.kind === 'sup') this.fireSuper(e, inp.act.ax, inp.act.az, inp.act.mag);
            else if (inp.act.kind === 'gad') this.useGadget(e);
            else if (inp.act.kind === 'em' && inp.act.em) this.showEmote(e, inp.act.em);
          }
        } else if (Date.now() - (inp?.ts || 0) >= 8000 && this.elapsed > 4) {
          // Graceful Bot takeover if friend drops connection
          this.ai.update(e, dt);
        }
      } else if (e.isBot && e.leapT <= 0 && e.dashT <= 0) {
        this.ai.update(e, dt);
      }

      const vis = me ? this.canSee(me, e) : true;
      e.rig.root.visible = vis;
      e.labelEl.style.display = vis ? 'flex' : 'none';
      e.rig.root.position.set(e.x, e.y, e.z);
      e.rig.root.rotation.y = e.rot;
      e.rig.shieldSphere.visible = e.shieldT > 0 || e.tinShield > 0;

      const curSpd = Math.hypot(e.lastMoveVx, e.lastMoveVz);
      e.anim.update(dt, {
        speed: curSpd,
        stunned: e.stunT > 0,
        alive: e.alive,
        mode: 'match',
        superReady: e.superCharge >= 100,
        inBush: this.isInBush(e.x, e.z),
        invisible: e.invisT > 0
      });
    }

    // Projectiles
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const pr = this.projectiles[i];
      pr.x += pr.vx * dt;
      pr.z += pr.vz * dt;
      pr.traveled += Math.hypot(pr.vx * dt, pr.vz * dt);
      if (pr.isLob) pr.y = 0.9 + Math.sin(Math.min(1, pr.traveled / pr.totalDist) * Math.PI) * 3.6;
      pr.mesh.position.set(pr.x, pr.y, pr.z);

      let remove = pr.traveled >= pr.totalDist;
      const g = this.worldToGrid(pr.x, pr.z);
      if (!pr.isLob && this.isProjectileBlocked(g.gx, g.gz)) {
        if (pr.isSuper && pr.kind === 'wave') this.breakWall(g.gx, g.gz);
        else if (pr.bounces > 0) {
          pr.bounces--;
          const gPrev = this.worldToGrid(pr.x - pr.vx * dt, pr.z - pr.vz * dt);
          if (gPrev.gx !== g.gx) pr.vx *= -1;
          else pr.vz *= -1;
          this.sound.click();
        } else {
          remove = true;
        }
      }

      if (!pr.isLob && !remove) {
        for (const o of this.entities) {
          if (!o.alive || o === pr.owner) continue;
          if (Math.hypot(o.x - pr.x, o.z - pr.z) < o.def.radius + pr.radius) {
            if (this.matchMode.teamBased && o.team === pr.team) {
              if (pr.heal > 0) {
                this.healEntity(pr.owner, o, pr.heal);
                remove = true;
                break;
              }
            } else {
              const dmg = pr.kind === 'sniper'
                ? pr.dmg + (pr.maxDmg - pr.dmg) * Math.min(1, pr.traveled / pr.totalDist)
                : pr.dmg;
              this.damageEntity(
                pr.owner, o, dmg,
                pr.kind === 'wave' ? pr.vx * 0.48 : 0,
                pr.kind === 'wave' ? pr.vz * 0.48 : 0
              );
              if (pr.kind !== 'wave') { remove = true; break; }
            }
          }
        }
        if (!remove) {
          for (let h = this.hazards.length - 1; h >= 0; h--) {
            const hz = this.hazards[h];
            if ((hz.kind === 'crate' || hz.kind === 'turret' || hz.kind === 'temp_wall') && hz.team !== pr.team) {
              if (Math.hypot(hz.x - pr.x, hz.z - pr.z) < hz.radius + pr.radius) {
                hz.hp -= pr.dmg;
                remove = true;
                if (hz.hp <= 0) {
                  this.renderer.dynGroup.remove(hz.mesh);
                  this.hazards.splice(h, 1);
                  this.renderer.spawnParticles(hz.x, 0.7, hz.z, '#f59e0b', 8, this.storage.data.settings.gfx);
                  if (hz.kind === 'crate') this.spawnHazard('battery', -1, 'world', hz.x, hz.z, 0.65, 1, 999);
                }
                break;
              }
            }
          }
        }
      }

      if (remove) {
        if (pr.isLob) {
          this.renderer.spawnParticles(pr.x, 0.5, pr.z, pr.col, 9, this.storage.data.settings.gfx);
          this.renderer.spawnShockwave(pr.x, pr.z, pr.col, pr.radius * 1.1);
          if (pr.kind === 'firework_super') {
            const cg = this.worldToGrid(pr.x, pr.z);
            this.breakWall(cg.gx, cg.gz);
          }
          for (const o of this.entities) {
            if (o.alive && o !== pr.owner && (!this.matchMode.teamBased || o.team !== pr.team)) {
              if (Math.hypot(o.x - pr.x, o.z - pr.z) < pr.radius + o.def.radius * 0.5) {
                this.damageEntity(pr.owner, o, pr.dmg);
              }
            }
          }
          for (let h = this.hazards.length - 1; h >= 0; h--) {
            const hz = this.hazards[h];
            if ((hz.kind === 'crate' || hz.kind === 'turret') && hz.team !== pr.team && Math.hypot(hz.x - pr.x, hz.z - pr.z) < pr.radius + hz.radius) {
              hz.hp -= pr.dmg;
              if (hz.hp <= 0) {
                this.renderer.dynGroup.remove(hz.mesh);
                this.hazards.splice(h, 1);
                if (hz.kind === 'crate') this.spawnHazard('battery', -1, 'world', hz.x, hz.z, 0.65, 1, 999);
              }
            }
          }
        }
        this.renderer.dynGroup.remove(pr.mesh);
        this.projectiles.splice(i, 1);
      }
    }

    // Hazards
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const hz = this.hazards[i];
      hz.ttl -= dt;
      if (hz.ttl <= 0) {
        this.renderer.dynGroup.remove(hz.mesh);
        this.hazards.splice(i, 1);
        continue;
      }
      if (hz.kind === 'battery') {
        hz.mesh.rotation.y += dt * 3.4;
        hz.mesh.position.y = 0.62 + Math.sin(t * 5 + i) * 0.12;
        for (const e of this.entities) {
          if (e.alive && Math.hypot(e.x - hz.x, e.z - hz.z) < 1.05) {
            e.cubes += 1;
            e.maxHp += 400;
            e.hp += 400;
            hz.ttl = 0;
            this.sound.heal();
            this.spawnDmgText(e.x, 2.25, e.z, '⚡ +GÜÇ KÜPÜ', '#4ade80');
            break;
          }
        }
      } else if (hz.kind === 'heal_field') {
        const owner = this.entities.find((x) => x.id === hz.ownerId);
        for (const e of this.entities) {
          if (e.alive && e.team === hz.team && Math.hypot(e.x - hz.x, e.z - hz.z) < hz.radius) {
            e.hp = Math.min(e.maxHp, e.hp + 540 * dt);
            if (owner && owner.starPower) e.sprintT = Math.max(e.sprintT, 0.25);
          }
        }
      } else if (hz.kind === 'slow_glue') {
        for (const e of this.entities) {
          if (e.alive && (!this.matchMode.teamBased || e.team !== hz.team) && Math.hypot(e.x - hz.x, e.z - hz.z) < hz.radius) {
            e.slowT = Math.max(e.slowT, 0.35);
          }
        }
      } else if (hz.kind === 'turret') {
        hz.fireCd -= dt;
        const owner = this.entities.find((x) => x.id === hz.ownerId);
        const fast = owner && owner.starPower;
        const range = fast ? 10.0 : 8.6;
        if (hz.fireCd <= 0) {
          const tgt = this.entities.find((o) =>
            o.alive && (!this.matchMode.teamBased || o.team !== hz.team) &&
            (!owner || this.canSee(owner, o)) &&
            Math.hypot(o.x - hz.x, o.z - hz.z) < range
          );
          if (tgt) {
            hz.fireCd = fast ? 0.48 : 0.64;
            hz.mesh.rotation.y = Math.atan2(tgt.x - hz.x, tgt.z - hz.z);
            const dmg = owner ? getScaledStat(350, owner.powerLevel) : 350;
            this.spawnProjectile(owner || { team: hz.team, cubes: 0 }, 'spark', false, hz.x, hz.z, tgt.x, tgt.z, 21, dmg, 0.26, '#22d3ee', 0);
          }
        }
      }
    }

    // Mode Win Rules
    if (this.matchMode.id === 'kale_kapma') {
      const t0In = this.entities.some((e) => e.alive && e.team === 0 && Math.hypot(e.x, e.z) < 3.2);
      const t1In = this.entities.some((e) => e.alive && e.team === 1 && Math.hypot(e.x, e.z) < 3.2);
      const col = (t0In && !t1In) ? 0x22c55e : ((t1In && !t0In) ? 0xf43f5e : 0xfacc15);
      if (this.renderer.castleMesh) {
        this.renderer.castleMesh.userData.ring.material.color.setHex(col);
        this.renderer.castleMesh.userData.fill.material.color.setHex(col);
      }
      if (t0In && !t1In) this.scoreT0 = Math.min(100, this.scoreT0 + dt * 4.8);
      else if (t1In && !t0In) this.scoreT1 = Math.min(100, this.scoreT1 + dt * 4.8);
      if (this.scoreT0 >= 100) { this.finishMatch(0, '🏆 BÖLGE FETHEDİLDİ!'); return; }
      if (this.scoreT1 >= 100) { this.finishMatch(1, '😢 RAKİP BÖLGEYİ ALDI'); return; }
    } else if (this.matchMode.id === 'takim_kapismasi') {
      if (this.scoreT0 >= 25) { this.finishMatch(0, '🏆 ZAFER!'); return; }
      if (this.scoreT1 >= 25) { this.finishMatch(1, '😢 YENİLGİ'); return; }
    } else if (this.matchMode.id === 'yuk_arabasi') {
      const t0In = this.entities.filter((e) => e.alive && e.team === 0 && Math.hypot(e.x - this.cartX, e.z) < 3.0).length;
      const t1In = this.entities.filter((e) => e.alive && e.team === 1 && Math.hypot(e.x - this.cartX, e.z) < 3.0).length;
      this.cartX = Math.max(-13, Math.min(13, this.cartX + (t0In - t1In) * 1.85 * dt));
      if (this.renderer.cartMesh) this.renderer.cartMesh.position.x = this.cartX;
      this.scoreT0 = Math.round(((this.cartX + 13) / 26) * 100);
      this.scoreT1 = 100 - this.scoreT0;
      if (this.cartX >= 12.6) { this.finishMatch(0, '🏆 VAGON HEDEFE ULAŞTI!'); return; }
      if (this.cartX <= -12.6) { this.finishMatch(1, '😢 RAKİP VAGONU İTTİ'); return; }
    } else if (this.matchMode.id === 'son_yildiz') {
      this.stormRadius = Math.max(2.6, this.stormRadius - dt * 0.145);
      if (this.renderer.stormRing) this.renderer.stormRing.scale.setScalar(this.stormRadius / 19.2);
      for (const e of this.entities) {
        if (e.alive && Math.hypot(e.x, e.z) > this.stormRadius) {
          this.damageEntity(null, e, 380 * dt);
        }
      }
      const aliveList = this.entities.filter((e) => e.alive);
      this.scoreT0 = aliveList.length;
      this.scoreT1 = 10;
      if (this.netRole === 'offline' && me && !me.alive) {
        this.finishMatch(1, `☠️ ELENDİN (#${aliveList.length + 1})`);
        return;
      }
      if (aliveList.length <= 1) {
        const won = aliveList[0] && aliveList[0].isSelf;
        this.finishMatch(won ? 0 : 1, won ? '🏆 SON YILDIZ SENSİN! (#1)' : '😢 ELENDİN!');
        return;
      }
    }

    // Host publishes live state snapshot at ~15 Hz to Firebase RTDB
    if (this.netRole === 'host' && this.firebase) {
      this.netSendAcc += dt;
      if (this.netSendAcc >= 0.066) {
        this.netSendAcc = 0;
        this.firebase.publishLiveState(this.buildNetworkSnapshot());
      }
    }

    this.renderer.updateEnvironmentFX(dt, t);
    this.updateCameraAndHUD(dt, me, inputManager);
    this.renderer.renderer.render(this.renderer.scene, this.renderer.camera);
  }

  updateCameraAndHUD(dt, me, inputManager) {
    if (me) {
      const leadX = inputManager.aimState.active ? inputManager.aimState.dx * 1.9 : 0;
      const leadZ = inputManager.aimState.active ? inputManager.aimState.dz * 1.9 : 0;
      const aspectBoost = Math.max(1.0, 1.56 / Math.max(0.6, this.renderer.W / this.renderer.H));
      const dist = 21.5 * aspectBoost;
      const cam = this.renderer.camera;
      cam.position.x += (me.x + leadX - cam.position.x) * Math.min(1, dt * 7.5) + (this.camShake ? (Math.random() - 0.5) * this.camShake : 0);
      cam.position.y += (dist * 0.84 - cam.position.y) * Math.min(1, dt * 7.5);
      cam.position.z += (me.z + leadZ + dist * 0.54 - cam.position.z) * Math.min(1, dt * 7.5);
      cam.lookAt(cam.position.x, 0.5, cam.position.z - dist * 0.54);
      this.renderer.updateAimIndicator(me, inputManager.aimState);

      const sp = Math.floor(me.superCharge);
      document.getElementById('sup-pct').textContent = `${sp}%`;
      document.getElementById('sup-pad').classList.toggle('ready', sp >= 100);
      document.getElementById('gad-cnt').textContent = String(me.gadgetUses);
      document.getElementById('gad-btn').classList.toggle('cd', me.gadgetCd > 0 || me.gadgetUses <= 0);
    }

    const W = this.renderer.W, H = this.renderer.H;
    const cam = this.renderer.camera;
    for (const e of this.entities) {
      if (!e.alive || !e.rig.root.visible) continue;
      this.projVec.set(e.x, e.y + 2.45, e.z).project(cam);
      e.labelEl.style.left = `${(this.projVec.x * 0.5 + 0.5) * W}px`;
      e.labelEl.style.top  = `${(-this.projVec.y * 0.5 + 0.5) * H}px`;
      e.hpFl.style.width   = `${Math.max(0, (e.hp / e.maxHp) * 100)}%`;
      e.hpTxt.textContent  = String(Math.ceil(e.hp));
      if (e.cubes > 0) {
        e.cubeBadge.style.display = 'inline-block';
        e.cubeBadge.textContent = `⚡${e.cubes}`;
      }
      for (let k = 0; k < 3; k++) {
        e.notches[k].style.width = `${e.ammo > k ? 100 : (e.ammo === k ? (e.reloadT / e.def.atk.reload) * 100 : 0)}%`;
      }
    }

    for (let i = this.floatingNums.length - 1; i >= 0; i--) {
      const f = this.floatingNums[i];
      f.life -= dt;
      f.y += dt * 1.45;
      if (f.life <= 0) {
        f.el.remove();
        this.floatingNums.splice(i, 1);
      } else {
        this.projVec.set(f.x, f.y, f.z).project(cam);
        f.el.style.left = `${(this.projVec.x * 0.5 + 0.5) * W}px`;
        f.el.style.top  = `${(-this.projVec.y * 0.5 + 0.5) * H}px`;
        f.el.style.opacity = String(Math.min(1, f.life * 2));
      }
    }

    if (this.matchMode.id === 'kale_kapma' || this.matchMode.id === 'yuk_arabasi') {
      const ox = this.matchMode.id === 'yuk_arabasi' ? this.cartX : 0;
      this.projVec.set(ox, 1.0, 0).project(cam);
      if (Math.abs(this.projVec.x) > 0.92 || Math.abs(this.projVec.y) > 0.92) {
        const ang = Math.atan2(-this.projVec.y, this.projVec.x);
        const ax = Math.max(44, Math.min(W - 44, (this.projVec.x * 0.5 + 0.5) * W));
        const ay = Math.max(66, Math.min(H - 66, (-this.projVec.y * 0.5 + 0.5) * H));
        this.offArrow.style.display = 'flex';
        this.offArrow.style.left = `${ax}px`;
        this.offArrow.style.top = `${ay}px`;
        this.offArrow.style.transform = `translate(-50%,-50%) rotate(${ang}rad)`;
      } else {
        this.offArrow.style.display = 'none';
      }
    } else {
      this.offArrow.style.display = 'none';
    }

    document.getElementById('hud-s0').textContent = this.matchMode.id === 'son_yildiz'
      ? `Kalan: ${this.scoreT0}` : `${Math.floor(this.scoreT0)}${this.matchMode.id === 'kale_kapma' || this.matchMode.id === 'yuk_arabasi' ? '%' : ''}`;
    document.getElementById('hud-s1').textContent = this.matchMode.id === 'son_yildiz'
      ? `Fırtına` : `${Math.floor(this.scoreT1)}${this.matchMode.id === 'kale_kapma' || this.matchMode.id === 'yuk_arabasi' ? '%' : ''}`;
    const mm = Math.floor(this.matchTime / 60);
    const ss = Math.floor(this.matchTime % 60);
    document.getElementById('hud-time').textContent = this.matchMode.id === 'egitim_magarasi'
      ? 'EĞİTİM'
      : `${this.overtime ? '⚡' : ''}${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
  }
}
