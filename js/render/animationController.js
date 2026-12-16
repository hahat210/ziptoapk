/**
 * Gerçekçi ve Akıcı 3D İskelet Animasyon Kontrolcüsü (State Machine)
 * Durumlar: IDLE, RUN, ATTACK (3 aşamalı), SUPER, HIT_FLINCH, STUNNED, DEATH, LOBBY, VICTORY, DEFEAT, GREET
 */
const lerp = (a, b, t) => a + (b - a) * Math.min(1, t);

export class AnimationController {
  constructor(rig, brawlerId) {
    this.rig = rig;
    this.brawlerId = brawlerId;
    this.state = 'IDLE';
    this.stateTime = 0;
    this.runCycle = Math.random() * Math.PI * 2;
    this.blinkTimer = 1.5 + Math.random() * 2.5;
    this.blinkProg = 0;
    this.flinchTimer = 0;
    this.flinchDir = 1;
    this.muzzleTimer = 0;
    this.greetTimer = 0;
    this.attackTimer = 0;
    this.attackDur = 0.34;
    this.superTimer = 0;
    this.superDur = 0.58;
  }

  triggerAttack() {
    this.attackTimer = this.attackDur;
    this.muzzleTimer = 0.09;
    this.state = 'ATTACK';
    this.stateTime = 0;
  }

  triggerSuper() {
    this.superTimer = this.superDur;
    this.muzzleTimer = 0.14;
    this.state = 'SUPER';
    this.stateTime = 0;
  }

  triggerHit(dirSign = 1) {
    this.flinchTimer = 0.18;
    this.flinchDir = dirSign;
  }

  triggerGreet() {
    this.greetTimer = 1.05;
  }

  update(dt, { speed = 0, stunned = false, alive = true, mode = 'match', won = false, superReady = false, inBush = false, invisible = false } = {}) {
    const b = this.rig.bones;
    const smooth = Math.min(1, dt * 14);
    this.stateTime += dt;

    // Periodic Eye Blinking
    this.blinkTimer -= dt;
    if (this.blinkTimer <= 0) {
      this.blinkProg = 0.16;
      this.blinkTimer = 2.4 + Math.random() * 3.0;
    }
    if (this.blinkProg > 0) this.blinkProg = Math.max(0, this.blinkProg - dt);
    const lidRot = this.blinkProg > 0 ? 0.18 : -0.85;
    for (const lid of this.rig.eyelids) lid.rotation.x = lerp(lid.rotation.x, lidRot, dt * 24);

    // Muzzle Flash
    if (this.muzzleTimer > 0) {
      this.muzzleTimer -= dt;
      this.rig.muzzleFlash.visible = true;
      this.rig.muzzleFlash.rotation.z += dt * 25;
      const ms = 0.8 + Math.random() * 0.6;
      this.rig.muzzleFlash.scale.setScalar(ms);
    } else {
      this.rig.muzzleFlash.visible = false;
    }

    // Spin Prop (Tık's key etc.)
    if (this.rig.spinProp) {
      this.rig.spinProp.rotation.z += dt * (speed > 0.5 ? 9.0 : 3.2);
    }

    // Super Ready Ring Pulse
    if (this.rig.superRing) {
      this.rig.superRing.visible = superReady && alive && mode === 'match';
      if (this.rig.superRing.visible) {
        const pulse = 1 + Math.sin(this.stateTime * 7) * 0.08;
        this.rig.superRing.scale.setScalar(pulse);
      }
    }

    // Hit Flash Emissive + Directional Flinch
    if (this.flinchTimer > 0) this.flinchTimer = Math.max(0, this.flinchTimer - dt);
    for (const mat of this.rig.flashMats) {
      if (mat.emissive) {
        if (this.flinchTimer > 0.04) {
          mat.emissive.setHex(0xffffff);
          mat.emissiveIntensity = 0.85;
        } else {
          mat.emissive.setHex(0x000000);
          mat.emissiveIntensity = 0;
        }
      }
      if (invisible || inBush) {
        mat.transparent = true;
        mat.opacity = invisible ? 0.28 : 0.62;
      } else {
        mat.transparent = false;
        mat.opacity = 1.0;
      }
    }

    // Stun Stars Ring
    this.rig.stunStars.visible = stunned && alive;
    if (this.rig.stunStars.visible) {
      this.rig.stunStars.rotation.y += dt * 6.5;
    }

    // Target bone poses
    let hipsY = 0.52, hipsRotX = 0, hipsRotY = 0, hipsScaleX = 1, hipsScaleY = 1, hipsScaleZ = 1;
    let spineRotX = 0, chestRotY = 0, chestRotZ = 0;
    let headRotX = 0, headRotY = 0;
    let shLX = 0, shLZ = 0.14, shRX = -0.15, shRZ = -0.14;
    let foLX = -0.25, foRX = -0.45;
    let hipLX = 0, hipRX = 0, shinLX = 0, shinRX = 0;

    if (mode === 'lobby') {
      const t = this.stateTime;
      if (this.greetTimer > 0) {
        // Special Interactive Tap Pose / Salute
        this.greetTimer = Math.max(0, this.greetTimer - dt);
        const p = 1 - this.greetTimer / 1.05;
        const hop = Math.sin(p * Math.PI) * 0.35;
        hipsY = 0.52 + hop;
        shRX = -2.3 + Math.sin(p * Math.PI * 3) * 0.25;
        shRZ = -0.45;
        shLX = -0.6;
        chestRotY = Math.sin(p * Math.PI * 2) * 0.25;
        hipsScaleY = 1 + hop * 0.22;
        hipsScaleX = 1 - hop * 0.10;
        hipsScaleZ = hipsScaleX;
      } else {
        // Confident Hero Breathing + Looking Around
        hipsY = 0.52 + Math.sin(t * 2.6) * 0.025;
        hipsScaleY = 1 + Math.sin(t * 2.6) * 0.02;
        headRotY = Math.sin(t * 1.1) * 0.22;
        shRX = -0.35 + Math.sin(t * 2.6) * 0.06;
        shLX = 0.12 - Math.sin(t * 2.6) * 0.05;
      }
    } else if (mode === 'podium') {
      const t = this.stateTime;
      if (won) {
        // Victory Dance & Weapon Flourish
        const hop = Math.abs(Math.sin(t * 6.5));
        hipsY = 0.52 + hop * 0.36;
        hipsRotY = Math.sin(t * 3.2) * 0.45;
        shLX = -2.1 + Math.sin(t * 10) * 0.3;
        shRX = -2.2 - Math.sin(t * 10) * 0.3;
        hipLX = hop * 0.35;
        hipRX = -hop * 0.35;
        hipsScaleY = 1 + hop * 0.12;
      } else {
        // Defeat Slump
        hipsY = 0.46;
        spineRotX = 0.32;
        headRotX = 0.38;
        shLX = 0.18; shRX = 0.18;
        shLZ = 0.06; shRZ = -0.06;
      }
    } else if (!alive) {
      // DEATH state: knockback & shrink
      hipsRotX = -1.2;
      hipsScaleX = hipsScaleY = hipsScaleZ = 0.08;
    } else if (stunned) {
      // STUNNED state
      const sw = Math.sin(this.stateTime * 11);
      chestRotZ = sw * 0.24;
      headRotY = Math.cos(this.stateTime * 9) * 0.45;
      shLX = -0.5; shRX = -0.5;
    } else if (this.superTimer > 0) {
      // SUPER Dramatic Hero Animation
      this.superTimer = Math.max(0, this.superTimer - dt);
      const p = 1 - this.superTimer / this.superDur;
      if (this.brawlerId === 'zipzip') {
        hipsRotX = p * Math.PI * 2;
        shLX = -2.2; shRX = -2.2;
      } else if (this.brawlerId === 'tik') {
        spineRotX = 0.45;
        chestRotY = p * Math.PI * 2;
        shRX = -1.55;
      } else {
        const burst = Math.sin(p * Math.PI);
        spineRotX = -0.18 + burst * 0.42;
        shLX = -1.7 * burst;
        shRX = -1.9 * burst;
        hipsScaleY = 1 + burst * 0.16;
        hipsScaleX = hipsScaleZ = 1 - burst * 0.08;
      }
    } else if (this.attackTimer > 0) {
      // 3-PHASE ATTACK: Anticipation (0..0.25) -> Release (0.25..0.6) -> Recoil (0.6..1.0)
      this.attackTimer = Math.max(0, this.attackTimer - dt);
      const p = 1 - this.attackTimer / this.attackDur;
      if (p < 0.25) {
        const k = p / 0.25;
        chestRotY = -0.42 * k;
        shRX = -0.8 * k;
        hipsScaleY = 1 - 0.06 * k;
      } else if (p < 0.62) {
        const k = (p - 0.25) / 0.37;
        chestRotY = -0.42 + 0.92 * k;
        shRX = -1.65;
        foRX = -0.15;
        spineRotX = 0.16 * k;
        hipsScaleY = 1 + 0.08 * Math.sin(k * Math.PI);
      } else {
        const k = (p - 0.62) / 0.38;
        chestRotY = 0.5 * (1 - k);
        shRX = -1.65 * (1 - k) - 0.2 * k;
        spineRotX = -0.10 * Math.sin(k * Math.PI);
      }
    } else if (speed > 0.4) {
      // RUN State: synced leg bend, cross-arm swing, hip bob, forward lean
      this.runCycle += dt * (speed * 2.15);
      const s = Math.sin(this.runCycle);
      const c = Math.cos(this.runCycle);
      hipsY = 0.52 + Math.abs(c) * 0.10;
      spineRotX = 0.16;
      chestRotY = -s * 0.16;
      hipLX = s * 0.85;
      hipRX = -s * 0.85;
      shinLX = Math.max(0, -s) * 0.78;
      shinRX = Math.max(0, s) * 0.78;
      shLX = -s * 0.72;
      shRX = s * 0.42 - 0.35;
      foLX = -0.48;
      foRX = -0.52;
    } else {
      // IDLE State: breathing, gentle knee flex, head glance
      const t = this.stateTime;
      hipsY = 0.52 + Math.sin(t * 2.8) * 0.022;
      hipsScaleY = 1 + Math.sin(t * 2.8) * 0.018;
      headRotY = Math.sin(t * 0.9) * 0.16;
      shRX = -0.25 + Math.sin(t * 2.8) * 0.05;
      shLX = 0.08 - Math.sin(t * 2.8) * 0.04;
    }

    // Apply directional hit flinch overlay
    if (this.flinchTimer > 0) {
      const fk = this.flinchTimer / 0.18;
      spineRotX -= 0.26 * fk;
      chestRotZ += 0.22 * this.flinchDir * fk;
      hipsScaleY *= (1 - 0.10 * fk);
      hipsScaleX *= (1 + 0.08 * fk);
      hipsScaleZ *= (1 + 0.08 * fk);
    }

    // Smoothly apply to bones
    b.hips.position.y = lerp(b.hips.position.y, hipsY, smooth);
    b.hips.rotation.x = lerp(b.hips.rotation.x, hipsRotX, smooth);
    b.hips.rotation.y = lerp(b.hips.rotation.y, hipsRotY, smooth);
    b.hips.scale.set(
      lerp(b.hips.scale.x, hipsScaleX, smooth),
      lerp(b.hips.scale.y, hipsScaleY, smooth),
      lerp(b.hips.scale.z, hipsScaleZ, smooth)
    );
    b.spine.rotation.x = lerp(b.spine.rotation.x, spineRotX, smooth);
    b.chest.rotation.y = lerp(b.chest.rotation.y, chestRotY, smooth);
    b.chest.rotation.z = lerp(b.chest.rotation.z, chestRotZ, smooth);
    b.head.rotation.x  = lerp(b.head.rotation.x, headRotX, smooth);
    b.head.rotation.y  = lerp(b.head.rotation.y, headRotY, smooth);

    b.shoulderL.rotation.x = lerp(b.shoulderL.rotation.x, shLX, smooth);
    b.shoulderL.rotation.z = lerp(b.shoulderL.rotation.z, shLZ, smooth);
    b.shoulderR.rotation.x = lerp(b.shoulderR.rotation.x, shRX, smooth);
    b.shoulderR.rotation.z = lerp(b.shoulderR.rotation.z, shRZ, smooth);
    b.forearmL.rotation.x  = lerp(b.forearmL.rotation.x, foLX, smooth);
    b.forearmR.rotation.x  = lerp(b.forearmR.rotation.x, foRX, smooth);

    b.hipL.rotation.x  = lerp(b.hipL.rotation.x, hipLX, smooth);
    b.hipR.rotation.x  = lerp(b.hipR.rotation.x, hipRX, smooth);
    b.shinL.rotation.x = lerp(b.shinL.rotation.x, shinLX, smooth);
    b.shinR.rotation.x = lerp(b.shinR.rotation.x, shinRX, smooth);
  }
}
