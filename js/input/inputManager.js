import * as THREE from 'three';

export class InputManager {
  constructor({ canvas, getCamera, getSettings, onAttack, onSuper, onGadget, onEmote, onPause, findAutoAim }) {
    this.canvas = canvas;
    this.getCamera = getCamera;
    this.getSettings = getSettings;
    this.onAttack = onAttack;
    this.onSuper = onSuper;
    this.onGadget = onGadget;
    this.onEmote = onEmote;
    this.onPause = onPause;
    this.findAutoAim = findAutoAim;

    this.active = false;
    this.keys = {};
    this.moveState = { pid: null, ox: 0, oy: 0, dx: 0, dz: 0 };
    this.aimState = { pid: null, isSuper: false, ox: 0, oy: 0, dx: 0, dz: 0, mag: 0, active: false, cancelled: false, startT: 0 };

    this.raycaster = new THREE.Raycaster();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.hitPt = new THREE.Vector3();

    this.moveZone = document.getElementById('move-zone');
    this.moveJoy  = document.getElementById('move-joy');
    this.moveKnob = document.getElementById('move-knob');
    this.atkPad   = document.getElementById('atk-pad');
    this.atkKnob  = document.getElementById('atk-knob');
    this.supPad   = document.getElementById('sup-pad');
    this.supKnob  = document.getElementById('sup-knob');
    this.gadBtn   = document.getElementById('gad-btn');
    this.emoteBtn = document.getElementById('emote-btn');
    this.emoteWheel = document.getElementById('emote-wheel');

    this.bindEvents();
  }

  setActive(flag) {
    this.active = flag;
    if (!flag) this.resetAll();
  }

  resetAll() {
    this.moveState.pid = null;
    this.moveState.dx = 0;
    this.moveState.dz = 0;
    this.moveJoy.style.display = 'none';
    this.aimState.pid = null;
    this.aimState.active = false;
    this.aimState.cancelled = false;
    this.atkKnob.style.transform = '';
    this.supKnob.style.transform = '';
    this.emoteWheel.classList.remove('visible');
  }

  getMoveVector() {
    let mx = this.moveState.dx + (this.keys.KeyD || this.keys.ArrowRight ? 1 : 0) - (this.keys.KeyA || this.keys.ArrowLeft ? 1 : 0);
    let mz = this.moveState.dz + (this.keys.KeyS || this.keys.ArrowDown ? 1 : 0) - (this.keys.KeyW || this.keys.ArrowUp ? 1 : 0);
    const mg = Math.hypot(mx, mz);
    if (mg > 1) { mx /= mg; mz /= mg; }
    return { x: mx, z: mz };
  }

  bindEvents() {
    this.moveZone.addEventListener('pointerdown', (e) => {
      if (!this.active || this.moveState.pid !== null) return;
      e.preventDefault();
      this.moveState.pid = e.pointerId;
      this.moveState.ox = e.clientX;
      this.moveState.oy = e.clientY;
      this.moveJoy.style.left = `${e.clientX}px`;
      this.moveJoy.style.top = `${e.clientY}px`;
      this.moveJoy.style.display = 'block';
      this.moveKnob.style.transform = 'translate(-50%, -50%)';
    });

    const bindStick = (padEl, isSuper) => {
      padEl.addEventListener('pointerdown', (e) => {
        if (!this.active || this.aimState.pid !== null) return;
        e.preventDefault();
        e.stopPropagation();
        const r = padEl.getBoundingClientRect();
        this.aimState.pid = e.pointerId;
        this.aimState.isSuper = isSuper;
        this.aimState.ox = r.left + r.width / 2;
        this.aimState.oy = r.top + r.height / 2;
        this.aimState.dx = 0;
        this.aimState.dz = 0;
        this.aimState.mag = 0;
        this.aimState.active = true;
        this.aimState.cancelled = false;
        this.aimState.startT = performance.now();
      });
    };
    bindStick(this.atkPad, false);
    bindStick(this.supPad, true);

    window.addEventListener('pointermove', (e) => {
      if (!this.active) return;
      if (e.pointerId === this.moveState.pid) {
        let dx = e.clientX - this.moveState.ox;
        let dy = e.clientY - this.moveState.oy;
        const maxR = 46;
        const d = Math.hypot(dx, dy);
        if (d > maxR) { dx = (dx / d) * maxR; dy = (dy / d) * maxR; }
        this.moveKnob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
        this.moveState.dx = d > 6 ? dx / maxR : 0;
        this.moveState.dz = d > 6 ? dy / maxR : 0;
      } else if (e.pointerId === this.aimState.pid) {
        let dx = e.clientX - this.aimState.ox;
        let dy = e.clientY - this.aimState.oy;
        const maxR = 44;
        const d = Math.hypot(dx, dy);
        if (d > maxR) { dx = (dx / d) * maxR; dy = (dy / d) * maxR; }
        const knob = this.aimState.isSuper ? this.supKnob : this.atkKnob;
        knob.style.transform = `translate(${dx}px, ${dy}px)`;
        this.aimState.mag = Math.min(1, d / maxR);
        this.aimState.cancelled = d < 12 && (performance.now() - this.aimState.startT > 170);
        if (d > 4) {
          this.aimState.dx = dx / d;
          this.aimState.dz = dy / d;
        }
      }
    });

    const handleEnd = (e) => {
      if (e.pointerId === this.moveState.pid) {
        this.moveState.pid = null;
        this.moveState.dx = 0;
        this.moveState.dz = 0;
        this.moveJoy.style.display = 'none';
      } else if (e.pointerId === this.aimState.pid) {
        const dtMs = performance.now() - this.aimState.startT;
        if (this.active && !this.aimState.cancelled) {
          let fx = this.aimState.dx;
          let fz = this.aimState.dz;
          const isShortTap = this.aimState.mag < 0.25 && dtMs < 240;
          if (isShortTap && this.getSettings().autoAim) {
            const auto = this.findAutoAim();
            if (auto) { fx = auto.dx; fz = auto.dz; }
          }
          if (fx || fz) {
            if (this.aimState.isSuper) this.onSuper(fx, fz, this.aimState.mag || 0.75);
            else this.onAttack(fx, fz, this.aimState.mag || 0.75);
          }
        }
        this.aimState.pid = null;
        this.aimState.active = false;
        this.atkKnob.style.transform = '';
        this.supKnob.style.transform = '';
      }
    };

    window.addEventListener('pointerup', handleEnd);
    window.addEventListener('pointercancel', () => this.resetAll());

    this.gadBtn.addEventListener('pointerdown', (e) => {
      if (!this.active) return;
      e.preventDefault();
      e.stopPropagation();
      this.onGadget();
    });

    this.emoteBtn.addEventListener('pointerdown', (e) => {
      if (!this.active) return;
      e.preventDefault();
      e.stopPropagation();
      this.emoteWheel.classList.toggle('visible');
    });

    this.emoteWheel.querySelectorAll('.ew-btn').forEach((btn) => {
      btn.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        e.stopPropagation();
        this.onEmote(btn.dataset.em);
        this.emoteWheel.classList.remove('visible');
      });
    });

    // Desktop Mouse & Keyboard
    this.canvas.addEventListener('mousedown', (e) => {
      if (!this.active) return;
      const cam = this.getCamera();
      const mx = (e.clientX / window.innerWidth) * 2 - 1;
      const my = -(e.clientY / window.innerHeight) * 2 + 1;
      this.raycaster.setFromCamera({ x: mx, y: my }, cam);
      this.raycaster.ray.intersectPlane(this.groundPlane, this.hitPt);
      if (e.button === 0) this.onAttack(null, null, 0.85, this.hitPt);
      else if (e.button === 2) this.onSuper(null, null, 0.85, this.hitPt);
    });
    window.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('keydown', (e) => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      this.keys[e.code] = true;
      if (this.active) {
        if (e.code === 'Space' || e.code === 'KeyE') {
          e.preventDefault();
          const auto = this.findAutoAim();
          if (auto) this.onSuper(auto.dx, auto.dz, 0.8);
        }
        if (e.code === 'KeyQ' || e.code === 'ShiftLeft') this.onGadget();
        if (e.code === 'Escape') this.onPause();
      }
    });
    window.addEventListener('keyup', (e) => { this.keys[e.code] = false; });
    window.addEventListener('blur', () => { this.keys = {}; this.resetAll(); });
  }
}
