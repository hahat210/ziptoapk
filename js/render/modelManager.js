import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

/**
 * Çift Katmanlı 3D Model Yöneticisi:
 * - Katman 1: assets/models/manifest.json üzerinden ücretsiz CC0 .glb modellerini GLTFLoader ile yükleyip
 *   otomatik stilize MeshToonMaterial + parlak kenar vurgusuna dönüştürür.
 * - Katman 2 (Offline Fallback / Varsayılan): 8 Zypher Stars savaşçısı için çok eklemli hiyerarşik
 *   iskelet rig (hips -> spine -> chest -> head/eyes/eyelids/brows/hat, shoulder -> upperArm -> forearm -> hand -> weapon,
 *   hip -> thigh -> shin -> foot) + toon gölgelendirme + opsiyonel siyah kontur (inverted-hull outline).
 */
export class ModelManager {
  constructor() {
    this.loader = new GLTFLoader();
    this.manifest = null;
    this.glbTemplates = new Map();
    this.toonGradient = this.createToonGradient();
    this.outlineMat = new THREE.MeshBasicMaterial({ color: 0x090d16, side: THREE.BackSide });
  }

  createToonGradient() {
    const data = new Uint8Array([92, 92, 92, 255, 178, 178, 178, 255, 255, 255, 255, 255]);
    const tex = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
    tex.minFilter = THREE.NearestFilter;
    tex.magFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    return tex;
  }

  async loadManifest() {
    try {
      const res = await fetch('./assets/models/manifest.json');
      if (!res.ok) return;
      this.manifest = await res.json();
      if (this.manifest && this.manifest.enableExternalGLB && this.manifest.models) {
        const entries = Object.entries(this.manifest.models);
        await Promise.all(entries.map(([id, info]) => this.tryLoadGLB(id, info)));
      }
    } catch (e) {
      // Offline or manifest skipped -> Layer 2 procedural rigs handle everything cleanly
    }
  }

  async tryLoadGLB(id, info) {
    const urls = [info.localPath, info.cdnFallback].filter(Boolean);
    for (const url of urls) {
      try {
        const gltf = await new Promise((resolve, reject) => {
          this.loader.load(url, resolve, undefined, reject);
        });
        const scene = gltf.scene;
        this.applyStylizedToon(scene);
        this.glbTemplates.set(id, { scene, scale: info.scale || 1.0 });
        return;
      } catch (e) {}
    }
  }

  applyStylizedToon(root) {
    root.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      const old = obj.material;
      const col = old.color ? old.color.clone() : new THREE.Color(0xffffff);
      obj.material = new THREE.MeshToonMaterial({
        color: col,
        map: old.map || null,
        gradientMap: this.toonGradient
      });
    });
  }

  makeToonMat(hex, emissive = 0x000000, emissiveIntensity = 0) {
    return new THREE.MeshToonMaterial({
      color: new THREE.Color(hex),
      gradientMap: this.toonGradient,
      emissive: new THREE.Color(emissive),
      emissiveIntensity
    });
  }

  addOutline(mesh, thickness = 1.08, enabled = true) {
    if (!enabled) return;
    const outline = new THREE.Mesh(mesh.geometry, this.outlineMat);
    outline.scale.setScalar(thickness);
    outline.userData.isOutline = true;
    mesh.add(outline);
  }

  createBrawlerRig(def, { team = 0, isSelf = false, quality = 'orta' } = {}) {
    const useOutline = quality !== 'dusuk';
    const root = new THREE.Group();

    // Ground Contact Shadow
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(def.radius * 1.12, 16),
      new THREE.MeshBasicMaterial({ color: 0x090d16, transparent: true, opacity: 0.38, depthWrite: false })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.03;
    root.add(shadow);

    // Team / Player Ground Ring
    const ringCol = isSelf ? 0xfacc15 : (team === 0 ? 0x22c55e : 0xf43f5e);
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(def.radius * 0.96, def.radius * 1.28, 24),
      new THREE.MeshBasicMaterial({ color: ringCol, side: THREE.DoubleSide, transparent: true, opacity: 0.92 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.05;
    root.add(ring);

    // Super Ready Golden Ring
    const superRing = new THREE.Mesh(
      new THREE.RingGeometry(def.radius * 1.28, def.radius * 1.48, 24),
      new THREE.MeshBasicMaterial({ color: 0xfacc15, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
    );
    superRing.rotation.x = -Math.PI / 2;
    superRing.position.y = 0.06;
    superRing.visible = false;
    root.add(superRing);

    const mPrimary   = this.makeToonMat(def.colors.primary);
    const mSecondary = this.makeToonMat(def.colors.secondary);
    const mAccent    = this.makeToonMat(def.colors.accent);
    const mSkin      = this.makeToonMat(def.colors.skin);
    const mVisor     = this.makeToonMat(def.colors.visor, def.colors.visor, 0.35);
    const mDark      = this.makeToonMat('#111827');
    const mWhite     = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const mPupil     = new THREE.MeshBasicMaterial({ color: 0x090d16 });
    const flashMats  = [mPrimary, mSecondary, mAccent, mSkin];

    // Layer 1 external GLB override check
    const ext = this.glbTemplates.get(def.id);

    // Hierarchical Skeleton: hips -> spine -> chest -> head / shoulders; hips -> legs
    const hips = new THREE.Group();
    hips.position.y = 0.52;
    root.add(hips);

    const spine = new THREE.Group();
    spine.position.y = 0.10;
    hips.add(spine);

    const chest = new THREE.Group();
    chest.position.y = 0.24;
    spine.add(chest);

    const head = new THREE.Group();
    head.position.y = 0.44;
    chest.add(head);

    const shoulderL = new THREE.Group(); shoulderL.position.set(-0.44, 0.26, 0); chest.add(shoulderL);
    const shoulderR = new THREE.Group(); shoulderR.position.set( 0.44, 0.26, 0); chest.add(shoulderR);
    const forearmL  = new THREE.Group(); forearmL.position.set(0, -0.28, 0); shoulderL.add(forearmL);
    const forearmR  = new THREE.Group(); forearmR.position.set(0, -0.28, 0); shoulderR.add(forearmR);
    const handR     = new THREE.Group(); handR.position.set(0, -0.24, 0.04); forearmR.add(handR);

    const hipL  = new THREE.Group(); hipL.position.set(-0.18, 0, 0); hips.add(hipL);
    const hipR  = new THREE.Group(); hipR.position.set( 0.18, 0, 0); hips.add(hipR);
    const shinL = new THREE.Group(); shinL.position.set(0, -0.26, 0); hipL.add(shinL);
    const shinR = new THREE.Group(); shinR.position.set(0, -0.26, 0); hipR.add(shinR);

    const eyelids = [];
    const brows = [];
    let spinProp = null;

    if (ext) {
      const glbMesh = ext.scene.clone(true);
      glbMesh.scale.setScalar(ext.scale);
      hips.add(glbMesh);
    } else {
      // ---- PELVIS / BELT ----
      const pelvis = new THREE.Mesh(new THREE.CylinderGeometry(0.30, 0.34, 0.22, 12), mDark);
      this.addOutline(pelvis, 1.07, useOutline);
      hips.add(pelvis);

      // ---- TORSO / CHEST ----
      const torsoScale = def.id === 'tik' ? 1.18 : (def.id === 'mina' || def.id === 'feri' ? 0.90 : 1.0);
      const chestMesh = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.32 * torsoScale, 0.24 * torsoScale, 6, 12),
        mPrimary
      );
      chestMesh.position.y = 0.12;
      this.addOutline(chestMesh, 1.07, useOutline);
      chest.add(chestMesh);

      // Chest Emblem
      const emblem = new THREE.Mesh(new THREE.OctahedronGeometry(0.11, 0), mAccent);
      emblem.position.set(0, 0.16, 0.31 * torsoScale);
      emblem.scale.set(1, 1, 0.45);
      chest.add(emblem);

      // ---- HEAD + EXPRESSIVE EYES / EYELIDS / BROWS ----
      const headMesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.39, 16, 14),
        def.id === 'vakvak' ? mPrimary : (def.id === 'civata' ? mPrimary : mSkin)
      );
      headMesh.position.y = 0.22;
      this.addOutline(headMesh, 1.06, useOutline);
      head.add(headMesh);

      [-0.14, 0.14].forEach((ex, i) => {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.085, 10, 8), mWhite);
        eye.position.set(ex, 0.24, 0.33);
        const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.048, 8, 8), mPupil);
        pupil.position.set(ex, 0.24, 0.40);
        const lid = new THREE.Mesh(
          new THREE.SphereGeometry(0.092, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.52),
          def.id === 'vakvak' ? mPrimary : mSkin
        );
        lid.position.set(ex, 0.24, 0.33);
        lid.rotation.x = -0.85;
        eyelids.push(lid);

        const brow = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.036, 0.04), mDark);
        brow.position.set(ex, 0.35, 0.36);
        brow.rotation.z = i === 0 ? -0.14 : 0.14;
        brows.push(brow);

        head.add(eye, pupil, lid, brow);
      });

      // ---- LIMBS (UPPER/LOWER ARMS & LEGS) ----
      const mkCapsule = (r, len, mat, parent, py) => {
        const m = new THREE.Mesh(new THREE.CapsuleGeometry(r, len, 4, 8), mat);
        m.position.y = py;
        this.addOutline(m, 1.09, useOutline);
        parent.add(m);
        return m;
      };
      mkCapsule(0.10, 0.16, mPrimary, shoulderL, -0.13);
      mkCapsule(0.095, 0.14, mSecondary, forearmL, -0.12);
      mkCapsule(0.10, 0.16, mPrimary, shoulderR, -0.13);
      mkCapsule(0.095, 0.14, mSecondary, forearmR, -0.12);

      // Hands (Big Brawl-style fists)
      const fL = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), mAccent);
      fL.position.y = -0.25; this.addOutline(fL, 1.1, useOutline); forearmL.add(fL);
      const fR = new THREE.Mesh(new THREE.SphereGeometry(0.12, 8, 8), mAccent);
      this.addOutline(fR, 1.1, useOutline); handR.add(fR);

      // Thighs, Shins, Boots
      mkCapsule(0.115, 0.12, mDark, hipL, -0.12);
      mkCapsule(0.105, 0.12, mSecondary, shinL, -0.12);
      mkCapsule(0.115, 0.12, mDark, hipR, -0.12);
      mkCapsule(0.105, 0.12, mSecondary, shinR, -0.12);

      const bootGeo = new THREE.BoxGeometry(0.22, 0.12, 0.30);
      const bootL = new THREE.Mesh(bootGeo, mDark); bootL.position.set(0, -0.24, 0.05); shinL.add(bootL);
      const bootR = new THREE.Mesh(bootGeo, mDark); bootR.position.set(0, -0.24, 0.05); shinR.add(bootR);

      // ---- BRAWLER-UNIQUE SILHOUETTES, HATS & WEAPONS ----
      if (def.id === 'tik') {
        const helm = new THREE.Mesh(new THREE.CylinderGeometry(0.43, 0.45, 0.36, 12), mSecondary);
        helm.position.y = 0.42; this.addOutline(helm, 1.07, useOutline);
        const crest = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.24, 0.56), mPrimary);
        crest.position.set(0, 0.65, -0.02); head.add(helm, crest);
        // Energy Broadsword
        const blade = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.10, 1.35), mVisor);
        blade.position.set(0, 0, 0.68); this.addOutline(blade, 1.08, useOutline);
        const hilt = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.10, 0.10), mSecondary);
        hilt.position.set(0, 0, 0.12); handR.add(blade, hilt);
        // Spinning Power Key on Back
        spinProp = new THREE.Group(); spinProp.position.set(0, 0.18, -0.46);
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.11, 0.08), mSecondary);
        const k1 = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.05, 6, 10), mSecondary); k1.position.x = -0.24;
        const k2 = k1.clone(); k2.position.x = 0.24;
        spinProp.add(bar, k1, k2); chest.add(spinProp);
      } else if (def.id === 'vakvak') {
        const beak = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.13, 0.32), mAccent);
        beak.position.set(0, 0.14, 0.40); this.addOutline(beak, 1.08, useOutline);
        const hat = new THREE.Mesh(new THREE.BoxGeometry(0.92, 0.28, 0.34), mDark);
        hat.position.set(0, 0.62, 0);
        const skull = new THREE.Mesh(new THREE.OctahedronGeometry(0.09, 0), mSecondary);
        skull.position.set(0, 0.62, 0.19); head.add(beak, hat, skull);
        // Hydro Blaster Cannon
        const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.85, 10), mSecondary);
        barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0, 0.44);
        this.addOutline(barrel, 1.08, useOutline); handR.add(barrel);
      } else if (def.id === 'mina') {
        const visor = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.20, 0.18), mVisor);
        visor.position.set(0, 0.28, 0.34);
        const hood = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10, 0, Math.PI * 2, 0, Math.PI * 0.56), mSecondary);
        hood.position.y = 0.26; head.add(visor, hood);
        // Prism Sniper Rifle
        const rifle = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.16, 1.25), mPrimary);
        rifle.position.set(0, 0.02, 0.56); this.addOutline(rifle, 1.08, useOutline);
        const scope = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.38, 8), mAccent);
        scope.rotation.x = Math.PI / 2; scope.position.set(0, 0.15, 0.45);
        handR.add(rifle, scope);
      } else if (def.id === 'blok') {
        const hardHat = new THREE.Mesh(new THREE.SphereGeometry(0.45, 14, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), mAccent);
        hardHat.position.y = 0.32; this.addOutline(hardHat, 1.07, useOutline);
        const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 0.05, 14), mAccent);
        brim.position.set(0, 0.34, 0.06); head.add(hardHat, brim);
        // Energy Cube Launcher
        const cube = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.44, 0.44), mPrimary);
        cube.position.set(0, 0.02, 0.34); this.addOutline(cube, 1.08, useOutline); handR.add(cube);
      } else if (def.id === 'pamuk') {
        const earL = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), mPrimary); earL.position.set(-0.32, 0.56, 0);
        const earR = earL.clone(); earR.position.x = 0.32;
        const nurseCap = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.18, 0.22), mSecondary); nurseCap.position.y = 0.62;
        const cross = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.06, 0.05), mAccent); cross.position.set(0, 0.62, 0.12);
        head.add(earL, earR, nurseCap, cross);
        // Healing Orb Staff
        const staff = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.95, 8), mSecondary);
        staff.rotation.x = Math.PI / 2; staff.position.set(0, 0, 0.42);
        const orb = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 10), mVisor);
        orb.position.set(0, 0, 0.92); handR.add(staff, orb);
      } else if (def.id === 'zipzip') {
        const cowl = new THREE.Mesh(new THREE.ConeGeometry(0.40, 0.62, 8), mSecondary);
        cowl.position.set(0, 0.68, -0.04); this.addOutline(cowl, 1.07, useOutline); head.add(cowl);
        // Spring coils around legs
        const sp = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.055, 6, 14), mAccent);
        sp.rotation.x = Math.PI / 2; sp.position.y = -0.15; hips.add(sp);
        // Twin Shock Gauntlets
        const gL = new THREE.Mesh(new THREE.DodecahedronGeometry(0.20, 0), mPrimary); gL.position.y = -0.26; forearmL.add(gL);
        const gR = new THREE.Mesh(new THREE.DodecahedronGeometry(0.20, 0), mPrimary); gR.position.z = 0.08; handR.add(gR);
      } else if (def.id === 'civata') {
        const ant = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.44, 6), mAccent); ant.position.y = 0.72;
        const tip = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), mVisor); tip.position.y = 0.95;
        const screen = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.22, 0.12), mVisor); screen.position.set(0, 0.24, 0.35);
        head.add(ant, tip, screen);
        // Dual Power Cells on Back
        const c1 = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.50, 10), mSecondary); c1.position.set(-0.14, 0.16, -0.40);
        const c2 = c1.clone(); c2.position.x = 0.14; chest.add(c1, c2);
        // Plasma Repeater
        const gun = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 0.78), mSecondary);
        gun.position.set(0, 0, 0.44); this.addOutline(gun, 1.08, useOutline); handR.add(gun);
      } else {
        // Feri (Efsanevi)
        const starHat = new THREE.Mesh(new THREE.ConeGeometry(0.44, 0.68, 6), mSecondary);
        starHat.position.set(0, 0.72, 0); this.addOutline(starHat, 1.07, useOutline);
        const ringHat = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.06, 6, 14), mAccent);
        ringHat.rotation.x = Math.PI / 2; ringHat.position.y = 0.42; head.add(starHat, ringHat);
        // Supernova Rocket Launcher
        const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.96, 10), mPrimary);
        tube.rotation.x = Math.PI / 2; tube.position.set(0, 0.06, 0.46); this.addOutline(tube, 1.08, useOutline);
        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.30, 8), mSecondary);
        cone.rotation.x = Math.PI / 2; cone.position.set(0, 0.06, 0.98); handR.add(tube, cone);
      }
    }

    // Muzzle Flash at Weapon Tip
    const muzzleFlash = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.28, 0),
      new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.95 })
    );
    muzzleFlash.position.set(0, 0, 0.95);
    muzzleFlash.visible = false;
    handR.add(muzzleFlash);

    // Shield Sphere (Spawn shield / Aegis Gadget)
    const shieldSphere = new THREE.Mesh(
      new THREE.SphereGeometry(1.02, 16, 12),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.28, wireframe: true })
    );
    shieldSphere.position.y = 1.0;
    shieldSphere.visible = false;
    root.add(shieldSphere);

    // Stunned Spinning 3D Stars Ring
    const stunStars = new THREE.Group();
    stunStars.position.y = 2.15;
    const starMat = new THREE.MeshBasicMaterial({ color: 0xfacc15 });
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2;
      const st = new THREE.Mesh(new THREE.OctahedronGeometry(0.14, 0), starMat);
      st.position.set(Math.cos(a) * 0.45, 0, Math.sin(a) * 0.45);
      stunStars.add(st);
    }
    stunStars.visible = false;
    root.add(stunStars);

    return {
      root,
      bones: { hips, spine, chest, head, shoulderL, shoulderR, forearmL, forearmR, handR, hipL, hipR, shinL, shinR },
      eyelids,
      brows,
      spinProp,
      muzzleFlash,
      shieldSphere,
      stunStars,
      ring,
      superRing,
      flashMats
    };
  }
}
