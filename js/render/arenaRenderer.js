import * as THREE from 'three';
import { AnimationController } from './animationController.js';

export const TILE = 1.45;
export const MAP_W = 25;
export const MAP_H = 17;
export const HALF_W = (MAP_W * TILE) / 2;
export const HALF_H = (MAP_H * TILE) / 2;

export class ArenaRenderer {
  constructor(canvas, modelManager) {
    this.canvas = canvas;
    this.modelManager = modelManager;
    this.W = window.innerWidth;
    this.H = window.innerHeight;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x0b1636);

    this.camera = new THREE.PerspectiveCamera(36, this.W / this.H, 0.4, 180);
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      alpha: true,
      powerPreference: 'high-performance'
    });
    this.renderer.setSize(this.W, this.H, false);

    // Stylized Bright Brawl Lighting (Main Key + Sky Fill + Rim Accent)
    this.hemiLight = new THREE.HemisphereLight(0xfefce8, 0x1e3a8a, 1.05);
    this.keyLight = new THREE.DirectionalLight(0xfffbeb, 1.15);
    this.keyLight.position.set(16, 36, 18);
    this.rimLight = new THREE.DirectionalLight(0x38bdf8, 0.55);
    this.rimLight.position.set(-18, 16, -20);
    this.scene.add(this.hemiLight, this.keyLight, this.rimLight);

    // Groups
    this.podiumGroup = new THREE.Group();
    this.arenaGroup = new THREE.Group();
    this.dynGroup = new THREE.Group();
    this.scene.add(this.podiumGroup, this.arenaGroup, this.dynGroup);

    // Shared geometries & textures
    this.projGeo = new THREE.SphereGeometry(0.28, 10, 8);
    this.partGeo = new THREE.BoxGeometry(0.24, 0.24, 0.24);
    this.ringGeo = new THREE.RingGeometry(0.5, 0.9, 24);
    this.crateTex = this.makeCrateTex();
    this.wallTex = this.makeWallTex();
    this.bushTex = this.makeBushTex();

    // Arena dynamic refs
    this.wallMeshes = new Map();
    this.bushMeshes = [];
    this.waterMeshes = [];
    this.padMeshes = [];
    this.castleMesh = null;
    this.cartMesh = null;
    this.stormRing = null;

    // VFX pools
    this.particles = [];
    this.shockwaves = [];

    // Menu 3D Podium Showcase
    this.showcaseRig = null;
    this.showcaseAnim = null;
    this.showcaseYaw = 0.25;
    this.showcaseSpinVel = 0;
    this.podiumRing = null;
    this.buildMenuPodium();

    // 3D Ground Aim Indicator
    this.aimGroup = new THREE.Group();
    this.aimGroup.visible = false;
    this.aimMat = new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.45, side: THREE.DoubleSide });
    this.aimLineMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.76, 1), this.aimMat);
    this.aimLineMesh.rotation.x = -Math.PI / 2;
    this.aimConeMesh = new THREE.Mesh(new THREE.CircleGeometry(1, 20, -0.45, 0.9), this.aimMat);
    this.aimConeMesh.rotation.x = -Math.PI / 2;
    this.aimCircleMesh = new THREE.Mesh(new THREE.RingGeometry(0.78, 1.0, 28), this.aimMat);
    this.aimCircleMesh.rotation.x = -Math.PI / 2;
    this.aimFillMesh = new THREE.Mesh(
      new THREE.CircleGeometry(0.78, 28),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.22, side: THREE.DoubleSide })
    );
    this.aimFillMesh.rotation.x = -Math.PI / 2;
    this.aimGroup.add(this.aimLineMesh, this.aimConeMesh, this.aimCircleMesh, this.aimFillMesh);
    this.scene.add(this.aimGroup);
  }

  mkTex(w, h, fn, rx = 1, ry = 1) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    fn(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    if (rx !== 1 || ry !== 1) {
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.repeat.set(rx, ry);
    }
    return t;
  }

  makeWallTex() {
    return this.mkTex(128, 128, (g, w, h) => {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(0,0,0,0.12)';
      g.fillRect(0, 0, w, 10);
      g.fillRect(0, h / 2 - 4, w, 8);
      g.strokeStyle = 'rgba(9,13,22,0.28)'; g.lineWidth = 6;
      g.strokeRect(3, 3, w - 6, h - 6);
    });
  }

  makeCrateTex() {
    return this.mkTex(128, 128, (g, w, h) => {
      g.fillStyle = '#f59e0b'; g.fillRect(0, 0, w, h);
      g.strokeStyle = '#78350f'; g.lineWidth = 10; g.strokeRect(5, 5, w - 10, h - 10);
      g.fillStyle = '#22c55e';
      g.beginPath(); g.arc(w / 2, h / 2, 22, 0, Math.PI * 2); g.fill();
      g.strokeStyle = '#090d16'; g.lineWidth = 5; g.stroke();
      g.fillStyle = '#fef08a'; g.font = '900 28px sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('⚡', w / 2, h / 2 + 2);
    });
  }

  makeBushTex() {
    return this.mkTex(128, 128, (g, w, h) => {
      g.fillStyle = '#22c55e'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 160; i++) {
        g.fillStyle = i % 2 === 0 ? 'rgba(134,239,172,0.35)' : 'rgba(20,83,45,0.32)';
        g.beginPath();
        g.arc((i * 43) % w, (i * 67) % h, 5 + (i % 6), 0, Math.PI * 2);
        g.fill();
      }
    });
  }

  buildMenuPodium() {
    // Glowing Zypher Stadium Podium Pedestal
    const base = new THREE.Mesh(
      new THREE.CylinderGeometry(1.75, 2.1, 0.42, 28),
      this.modelManager.makeToonMat('#1e3a8a')
    );
    base.position.y = -0.21;
    const topDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(1.62, 1.62, 0.08, 28),
      this.modelManager.makeToonMat('#0ea5e9', '#38bdf8', 0.25)
    );
    topDisc.position.y = 0.02;
    this.podiumRing = new THREE.Mesh(
      new THREE.TorusGeometry(1.72, 0.075, 10, 32),
      new THREE.MeshBasicMaterial({ color: 0xfacc15 })
    );
    this.podiumRing.rotation.x = Math.PI / 2;
    this.podiumRing.position.y = 0.05;

    // Floating Star Emblem Behind Pedestal
    const starHalo = new THREE.Mesh(
      new THREE.RingGeometry(2.1, 2.32, 32),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.32, side: THREE.DoubleSide })
    );
    starHalo.rotation.x = -Math.PI / 2;
    starHalo.position.y = -0.38;

    this.podiumGroup.add(base, topDisc, this.podiumRing, starHalo);
  }

  setMenuMode(active) {
    this.podiumGroup.visible = active;
    this.arenaGroup.visible = !active;
    this.dynGroup.visible = !active;
    if (active) {
      this.aimGroup.visible = false;
      this.scene.background = null; // Reveal animated Brawl Stars CSS background!
    }
  }

  setShowcaseBrawler(def, quality = 'orta') {
    if (this.showcaseRig) {
      this.podiumGroup.remove(this.showcaseRig.root);
      this.showcaseRig = null;
      this.showcaseAnim = null;
    }
    this.showcaseRig = this.modelManager.createBrawlerRig(def, { team: 0, isSelf: true, quality });
    this.showcaseRig.root.scale.setScalar(1.38);
    this.showcaseRig.root.position.set(0, 0.06, 0);
    this.showcaseRig.ring.visible = false;
    this.podiumGroup.add(this.showcaseRig.root);
    this.showcaseAnim = new AnimationController(this.showcaseRig, def.id);
    this.showcaseYaw = 0.22;
  }

  rotateShowcase(deltaRad) {
    this.showcaseYaw += deltaRad;
    this.showcaseSpinVel = deltaRad * 6;
  }

  triggerShowcaseGreet() {
    if (this.showcaseAnim) this.showcaseAnim.triggerGreet();
  }

  clearArena() {
    while (this.arenaGroup.children.length) this.arenaGroup.remove(this.arenaGroup.children[0]);
    while (this.dynGroup.children.length) this.dynGroup.remove(this.dynGroup.children[0]);
    this.wallMeshes.clear();
    this.bushMeshes = [];
    this.waterMeshes = [];
    this.padMeshes = [];
    this.particles = [];
    this.shockwaves = [];
    this.castleMesh = null;
    this.cartMesh = null;
    this.stormRing = null;
  }

  gridToWorld(gx, gz) {
    return { x: (gx + 0.5) * TILE - HALF_W, z: (gz + 0.5) * TILE - HALF_H };
  }

  buildArena(mapDef, modeId, gridState, onCrateSpawn, onJumpPadSpawn) {
    this.clearArena();
    this.scene.background = new THREE.Color(mapDef.sky || '#0b1636');

    // Outer Stadium Platform Rim
    const outerRim = new THREE.Mesh(
      new THREE.BoxGeometry(MAP_W * TILE + 6, 1.4, MAP_H * TILE + 6),
      this.modelManager.makeToonMat('#0f172a')
    );
    outerRim.position.set(0, -0.76, 0);
    this.arenaGroup.add(outerRim);

    // Stylized Corner Stadium Light Towers
    const towerMat = this.modelManager.makeToonMat('#1e293b');
    const bulbMat = new THREE.MeshBasicMaterial({ color: mapDef.accent || '#facc15' });
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([sx, sz]) => {
      const tx = sx * (HALF_W + 1.8), tz = sz * (HALF_H + 1.6);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.34, 5.2, 8), towerMat);
      pole.position.set(tx, 2.6, tz);
      const head = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.55, 0.55), bulbMat);
      head.position.set(tx, 5.3, tz);
      head.lookAt(0, 0, 0);
      this.arenaGroup.add(pole, head);
    });

    // Arena Checkerboard Floor
    const floorTex = this.mkTex(256, 256, (g, w, h) => {
      g.fillStyle = mapDef.floor; g.fillRect(0, 0, w, h);
      g.fillStyle = mapDef.floorAlt;
      g.fillRect(0, 0, w / 2, h / 2);
      g.fillRect(w / 2, h / 2, w / 2, h / 2);
      g.strokeStyle = 'rgba(9,13,22,0.08)'; g.lineWidth = 2;
      g.strokeRect(0, 0, w, h);
    }, MAP_W / 2, MAP_H / 2);
    const floorM = new THREE.Mesh(
      new THREE.PlaneGeometry(MAP_W * TILE, MAP_H * TILE),
      new THREE.MeshLambertMaterial({ map: floorTex })
    );
    floorM.rotation.x = -Math.PI / 2;
    this.arenaGroup.add(floorM);

    const wallMat  = new THREE.MeshToonMaterial({ map: this.wallTex, color: new THREE.Color(mapDef.wall), gradientMap: this.modelManager.toonGradient });
    const solidMat = this.modelManager.makeToonMat(mapDef.solid);
    const bushMat  = new THREE.MeshToonMaterial({ map: this.bushTex, color: new THREE.Color(mapDef.bush), gradientMap: this.modelManager.toonGradient, transparent: true, opacity: 0.9 });
    const waterMat = new THREE.MeshPhongMaterial({ color: new THREE.Color(mapDef.water), shininess: 95, transparent: true, opacity: 0.82 });
    const padBaseM = this.modelManager.makeToonMat('#facc15', '#f59e0b', 0.25);
    const padRingM = new THREE.MeshBasicMaterial({ color: 0x090d16 });

    const wallGeo  = new THREE.BoxGeometry(TILE * 0.96, 1.55, TILE * 0.96);
    const bushGeo  = new THREE.BoxGeometry(TILE * 0.94, 1.12, TILE * 0.94);
    const waterGeo = new THREE.PlaneGeometry(TILE, TILE);

    for (let gz = 0; gz < MAP_H; gz++) {
      for (let gx = 0; gx < MAP_W; gx++) {
        const c = gridState[gz][gx];
        const wp = this.gridToWorld(gx, gz);
        if (c === 'S' || c === '#') {
          const m = new THREE.Mesh(wallGeo, c === 'S' ? solidMat : wallMat);
          m.position.set(wp.x, 0.78, wp.z);
          this.arenaGroup.add(m);
          if (c === '#') this.wallMeshes.set(`${gx},${gz}`, m);
        } else if (c === 'B') {
          const m = new THREE.Mesh(bushGeo, bushMat);
          m.position.set(wp.x, 0.56, wp.z);
          m.userData.phase = (gx * 0.7 + gz * 0.5);
          this.arenaGroup.add(m);
          this.bushMeshes.push(m);
        } else if (c === 'W') {
          const m = new THREE.Mesh(waterGeo, waterMat);
          m.rotation.x = -Math.PI / 2;
          m.position.set(wp.x, 0.04, wp.z);
          this.arenaGroup.add(m);
          this.waterMeshes.push(m);
        } else if (c === 'J') {
          const pg = new THREE.Group();
          const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.70, 0.20, 14), padBaseM);
          disc.position.y = 0.10;
          const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.18, 3), padRingM);
          arrow.position.y = 0.24;
          pg.add(disc, arrow);
          pg.position.set(wp.x, 0, wp.z);
          this.arenaGroup.add(pg);
          this.padMeshes.push(pg);
          onJumpPadSpawn({ x: wp.x, z: wp.z, tx: wp.x * 0.34, tz: wp.z * 0.34 });
        } else if (c === 'C' && modeId === 'son_yildiz') {
          onCrateSpawn(wp.x, wp.z);
        }
      }
    }

    if (modeId === 'kale_kapma') {
      const cg = new THREE.Group();
      const ring = new THREE.Mesh(
        new THREE.RingGeometry(2.7, 3.2, 32),
        new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide })
      );
      ring.rotation.x = -Math.PI / 2; ring.position.y = 0.06;
      const fill = new THREE.Mesh(
        new THREE.CircleGeometry(2.7, 32),
        new THREE.MeshBasicMaterial({ color: 0xfacc15, transparent: true, opacity: 0.18, side: THREE.DoubleSide })
      );
      fill.rotation.x = -Math.PI / 2; fill.position.y = 0.05;
      cg.add(ring, fill);
      cg.userData = { ring, fill };
      this.arenaGroup.add(cg);
      this.castleMesh = cg;
    }

    if (modeId === 'yuk_arabasi') {
      const track = new THREE.Mesh(new THREE.PlaneGeometry(MAP_W * TILE - 5, 1.3), new THREE.MeshLambertMaterial({ color: 0x334155 }));
      track.rotation.x = -Math.PI / 2; track.position.y = 0.03;
      this.arenaGroup.add(track);

      this.cartMesh = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(1.9, 1.1, 1.3), this.modelManager.makeToonMat('#0ea5e9'));
      body.position.y = 0.72;
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(0.45, 0), new THREE.MeshBasicMaterial({ color: 0xfacc15 }));
      core.position.set(0, 1.65, 0);
      const aura = new THREE.Mesh(new THREE.RingGeometry(2.6, 2.95, 28), new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide }));
      aura.rotation.x = -Math.PI / 2; aura.position.y = 0.06;
      this.cartMesh.add(body, core, aura);
      this.cartMesh.userData.core = core;
      this.arenaGroup.add(this.cartMesh);
    }

    if (modeId === 'son_yildiz') {
      this.stormRing = new THREE.Mesh(
        new THREE.RingGeometry(18.5, 24.0, 56),
        new THREE.MeshBasicMaterial({ color: 0x22c55e, transparent: true, opacity: 0.42, side: THREE.DoubleSide })
      );
      this.stormRing.rotation.x = -Math.PI / 2;
      this.stormRing.position.y = 0.12;
      this.arenaGroup.add(this.stormRing);
    }
  }

  removeWallMesh(gx, gz) {
    const k = `${gx},${gz}`;
    const m = this.wallMeshes.get(k);
    if (m) {
      this.arenaGroup.remove(m);
      this.wallMeshes.delete(k);
    }
  }

  createHazardMesh(kind, team, x, z, radius) {
    let mesh;
    if (kind === 'crate') {
      mesh = new THREE.Mesh(new THREE.BoxGeometry(1.18, 1.18, 1.18), new THREE.MeshLambertMaterial({ map: this.crateTex }));
      mesh.position.set(x, 0.59, z);
    } else if (kind === 'battery') {
      mesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.44, 0), new THREE.MeshBasicMaterial({ color: 0x4ade80 }));
      mesh.position.set(x, 0.65, z);
    } else if (kind === 'heal_field' || kind === 'slow_glue') {
      mesh = new THREE.Mesh(
        new THREE.CircleGeometry(radius, 24),
        new THREE.MeshBasicMaterial({ color: kind === 'heal_field' ? 0x22c55e : 0xfacc15, transparent: true, opacity: 0.36, side: THREE.DoubleSide })
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set(x, 0.07, z);
    } else if (kind === 'turret') {
      mesh = new THREE.Group();
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.56, 0.68, 12), this.modelManager.makeToonMat(team === 0 ? '#22c55e' : '#f43f5e'));
      base.position.y = 0.34;
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.50, 0.36, 0.78), this.modelManager.makeToonMat('#06b6d4'));
      head.position.set(0, 0.82, 0.14);
      mesh.add(base, head);
      mesh.position.set(x, 0, z);
    } else {
      mesh = new THREE.Mesh(new THREE.BoxGeometry(1.22, 1.45, 1.22), this.modelManager.makeToonMat('#f59e0b'));
      mesh.position.set(x, 0.72, z);
    }
    this.dynGroup.add(mesh);
    return mesh;
  }

  createProjectileMesh(colorHex, isSuper) {
    const m = new THREE.Mesh(this.projGeo, new THREE.MeshBasicMaterial({ color: colorHex }));
    m.scale.setScalar(isSuper ? 1.85 : 1.0);
    this.dynGroup.add(m);
    return m;
  }

  spawnParticles(x, y, z, color, count = 10, quality = 'orta') {
    const cap = quality === 'dusuk' ? Math.ceil(count * 0.45) : count;
    const mat = new THREE.MeshBasicMaterial({ color });
    for (let i = 0; i < cap; i++) {
      if (this.particles.length > 95) {
        const old = this.particles.shift();
        this.dynGroup.remove(old.mesh);
      }
      const m = new THREE.Mesh(this.partGeo, mat);
      m.position.set(x, y, z);
      this.dynGroup.add(m);
      const a = Math.random() * Math.PI * 2;
      const s = 2.4 + Math.random() * 5.8;
      this.particles.push({
        mesh: m,
        vx: Math.cos(a) * s,
        vy: 3.2 + Math.random() * 5.2,
        vz: Math.sin(a) * s,
        life: 0.42 + Math.random() * 0.32
      });
    }
  }

  spawnShockwave(x, z, color = '#facc15', maxScale = 4.2) {
    const m = new THREE.Mesh(
      this.ringGeo,
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, side: THREE.DoubleSide })
    );
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.10, z);
    this.dynGroup.add(m);
    this.shockwaves.push({ mesh: m, t: 0, maxScale });
  }

  updateAimIndicator(player, aimState) {
    if (!aimState || !aimState.active || aimState.cancelled || !player || !player.alive) {
      this.aimGroup.visible = false;
      return;
    }
    const spec = aimState.isSuper ? player.def.sup : player.def.atk;
    const type = spec.aim;
    this.aimGroup.visible = true;
    const col = aimState.isSuper ? '#facc15' : '#38bdf8';
    this.aimMat.color.set(col);
    this.aimFillMesh.material.color.set(col);

    this.aimLineMesh.visible = type === 'line';
    this.aimConeMesh.visible = type === 'cone';
    this.aimCircleMesh.visible = type === 'circle';
    this.aimFillMesh.visible = type === 'circle';

    const ang = Math.atan2(aimState.dx, aimState.dz);
    if (type === 'line') {
      this.aimLineMesh.scale.set(1, spec.range, 1);
      this.aimLineMesh.position.set(
        player.x + Math.sin(ang) * (spec.range * 0.5),
        0.09,
        player.z + Math.cos(ang) * (spec.range * 0.5)
      );
      this.aimLineMesh.rotation.z = ang;
    } else if (type === 'cone') {
      this.aimConeMesh.scale.setScalar(spec.range);
      this.aimConeMesh.position.set(player.x, 0.09, player.z);
      this.aimConeMesh.rotation.z = ang - Math.PI / 2;
    } else {
      const dist = Math.min(spec.range, Math.max(1.5, aimState.mag * spec.range));
      const tx = player.x + Math.sin(ang) * dist;
      const tz = player.z + Math.cos(ang) * dist;
      const r = spec.radius || 1.85;
      this.aimCircleMesh.scale.setScalar(r);
      this.aimFillMesh.scale.setScalar(r);
      this.aimCircleMesh.position.set(tx, 0.10, tz);
      this.aimFillMesh.position.set(tx, 0.09, tz);
    }
  }

  updateEnvironmentFX(dt, t) {
    // Swaying bushes
    for (let i = 0; i < this.bushMeshes.length; i++) {
      const b = this.bushMeshes[i];
      b.rotation.z = Math.sin(t * 2.2 + b.userData.phase) * 0.035;
    }
    // Pulsing jump pads
    for (let i = 0; i < this.padMeshes.length; i++) {
      this.padMeshes[i].scale.y = 1 + Math.sin(t * 4.5 + i) * 0.12;
    }
    // Rotating payload core
    if (this.cartMesh && this.cartMesh.userData.core) {
      this.cartMesh.userData.core.rotation.y += dt * 3.0;
    }
    // Particles
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.dynGroup.remove(p.mesh);
        this.particles.splice(i, 1);
      } else {
        p.vy -= 15 * dt;
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y = Math.max(0.12, p.mesh.position.y + p.vy * dt);
        p.mesh.position.z += p.vz * dt;
        p.mesh.rotation.x += dt * 8;
        p.mesh.scale.setScalar(Math.max(0.1, p.life * 1.6));
      }
    }
    // Shockwaves
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const s = this.shockwaves[i];
      s.t += dt * 2.6;
      if (s.t >= 1) {
        this.dynGroup.remove(s.mesh);
        this.shockwaves.splice(i, 1);
      } else {
        s.mesh.scale.setScalar(1 + s.t * s.maxScale);
        s.mesh.material.opacity = (1 - s.t) * 0.85;
      }
    }
  }

  renderMenuFrame(dt, t) {
    if (this.showcaseRig) {
      this.showcaseSpinVel *= Math.pow(0.05, dt);
      this.showcaseYaw += this.showcaseSpinVel * dt;
      this.showcaseRig.root.rotation.y = this.showcaseYaw;
      if (this.showcaseAnim) {
        this.showcaseAnim.update(dt, { mode: 'lobby', alive: true });
      }
    }
    if (this.podiumRing) this.podiumRing.rotation.z = t * 0.8;
    this.camera.position.set(0, 2.5, 7.6);
    this.camera.lookAt(0, 1.35, 0);
    this.renderer.render(this.scene, this.camera);
  }

  resize(quality = 'orta') {
    this.W = window.innerWidth;
    this.H = window.innerHeight;
    const dprCap = quality === 'dusuk' ? 0.9 : (quality === 'yuksek' ? 2.0 : 1.35);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, dprCap));
    this.renderer.setSize(this.W, this.H, false);
    this.camera.aspect = this.W / this.H;
    this.camera.updateProjectionMatrix();
  }
}
