export class SoundManager {
  constructor(getSettings) {
    this.getSettings = getSettings;
    this.ctx = null;
    this.activeOsc = 0;
    this.bgmTimer = null;
    this.hidden = false;
    this.musicMode = 'menu'; // 'menu' | 'match'

    document.addEventListener('visibilitychange', () => {
      this.hidden = document.hidden;
      if (this.ctx) {
        if (document.hidden) this.ctx.suspend().catch(() => {});
        else this.ctx.resume().catch(() => {});
      }
    });
  }

  unlock() {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        this.ctx = new AC();
        this.startBGM();
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
    } catch (e) {}
  }

  setMusicMode(mode) {
    this.musicMode = mode;
  }

  vibrate(pattern) {
    if (!this.getSettings().vib) return;
    try {
      if (navigator.vibrate) navigator.vibrate(pattern);
    } catch (e) {}
  }

  tone(f1, f2, dur, type = 'triangle', vol = 0.14, del = 0) {
    const s = this.getSettings();
    if (s.sfx <= 0.01 || !this.ctx || this.hidden || this.activeOsc >= 10) return;
    try {
      this.activeOsc++;
      const t0 = this.ctx.currentTime + del;
      const o = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f1, t0);
      o.frequency.exponentialRampToValueAtTime(Math.max(30, f2), t0 + dur);
      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(vol * s.sfx, t0 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
      o.connect(g);
      g.connect(this.ctx.destination);
      o.onended = () => {
        this.activeOsc = Math.max(0, this.activeOsc - 1);
        try { o.disconnect(); g.disconnect(); } catch (e) {}
      };
      o.start(t0);
      o.stop(t0 + dur + 0.02);
    } catch (e) {
      this.activeOsc = Math.max(0, this.activeOsc - 1);
    }
  }

  click()    { this.tone(540, 760, 0.055, 'sine', 0.11); }
  greet(pitch = 1.0) {
    this.tone(420 * pitch, 680 * pitch, 0.09, 'triangle', 0.14);
    this.tone(680 * pitch, 880 * pitch, 0.11, 'sine', 0.12, 0.07);
  }
  attack(brawlerId) {
    switch (brawlerId) {
      case 'tik':    this.tone(310, 130, 0.08, 'square', 0.12); break;
      case 'vakvak': this.tone(640, 380, 0.09, 'sawtooth', 0.11); this.tone(490, 310, 0.07, 'sawtooth', 0.09, 0.05); break;
      case 'mina':   this.tone(1020, 360, 0.10, 'triangle', 0.13); break;
      case 'blok':   this.tone(290, 520, 0.09, 'triangle', 0.12); break;
      case 'zipzip': this.tone(240, 680, 0.13, 'sine', 0.13); break;
      case 'pamuk':  this.tone(560, 820, 0.11, 'sine', 0.11); break;
      case 'civata': this.tone(1180, 440, 0.07, 'square', 0.09); break;
      default:       this.tone(410, 960, 0.12, 'triangle', 0.13); break;
    }
  }
  hit()      { this.tone(250, 115, 0.06, 'triangle', 0.11); }
  heal()     { this.tone(523, 784, 0.13, 'sine', 0.11); this.tone(784, 1046, 0.14, 'sine', 0.09, 0.06); }
  boing()    { this.tone(210, 680, 0.18, 'sine', 0.15); }
  wallBreak(){ this.tone(190, 65, 0.14, 'sawtooth', 0.15); }
  ko()       { [440, 349, 293, 587].forEach((f, i) => this.tone(f, f * 0.72, 0.10, 'triangle', 0.14, i * 0.04)); this.vibrate([18, 18, 30]); }
  superSfx() { [330, 494, 659, 988].forEach((f, i) => this.tone(f, f * 1.06, 0.18, 'triangle', 0.15, i * 0.04)); this.vibrate([20, 20, 35]); }
  gadget()   { this.tone(480, 920, 0.11, 'sine', 0.14); this.vibrate(14); }
  boxTap(step) { this.tone(360 + step * 110, 520 + step * 140, 0.11, 'triangle', 0.16); this.vibrate(15); }
  boxOpen()  { [523, 659, 784, 1046, 1318].forEach((f, i) => this.tone(f, f * 1.03, 0.24, 'triangle', 0.16, i * 0.06)); this.vibrate([25, 25, 50]); }
  reward()   { [587, 740, 880, 1174].forEach((f, i) => this.tone(f, f * 1.02, 0.18, 'sine', 0.14, i * 0.055)); }
  victory()  { [523, 659, 784, 1046].forEach((f, i) => this.tone(f, f * 1.02, 0.25, 'triangle', 0.15, i * 0.08)); }
  defeat()   { [392, 349, 311, 261].forEach((f, i) => this.tone(f, f * 0.94, 0.24, 'triangle', 0.13, i * 0.10)); }

  startBGM() {
    const menuNotes  = [261.6, 329.6, 392.0, 440.0, 392.0, 329.6, 293.7, 392.0];
    const matchNotes = [523.25, 659.25, 783.99, 659.25, 587.33, 698.46, 880.0, 783.99];
    let step = 0;
    this.bgmTimer = setInterval(() => {
      const s = this.getSettings();
      if (s.bgm <= 0.01 || this.hidden || !this.ctx || this.ctx.state !== 'running' || this.activeOsc >= 6) return;
      const arr = this.musicMode === 'match' ? matchNotes : menuNotes;
      const f = arr[step++ % arr.length];
      const vol = (this.musicMode === 'match' ? 0.042 : 0.028) * s.bgm;
      try {
        this.activeOsc++;
        const t0 = this.ctx.currentTime;
        const o = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        o.type = this.musicMode === 'match' ? 'triangle' : 'sine';
        o.frequency.setValueAtTime(f, t0);
        g.gain.setValueAtTime(0.001, t0);
        g.gain.linearRampToValueAtTime(vol, t0 + 0.015);
        g.gain.exponentialRampToValueAtTime(0.001, t0 + 0.22);
        o.connect(g);
        g.connect(this.ctx.destination);
        o.onended = () => { this.activeOsc = Math.max(0, this.activeOsc - 1); };
        o.start(t0);
        o.stop(t0 + 0.24);
      } catch (e) { this.activeOsc = Math.max(0, this.activeOsc - 1); }
    }, 270);
  }
}
