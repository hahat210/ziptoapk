import { StorageManager } from './storage/storageManager.js';
import { FirebaseService } from './firebase/firebaseService.js';
import { SoundManager } from './audio/soundManager.js';
import { ModelManager } from './render/modelManager.js';
import { ArenaRenderer } from './render/arenaRenderer.js';
import { InputManager } from './input/inputManager.js';
import { GameEngine } from './game/gameEngine.js';
import { UIManager } from './ui/uiManager.js';

const TIPS = [
  'İpucu: Çalıların içinde saklanarak rakiplerine sürpriz pusu kurabilirsin!',
  'İpucu: 3 saniye boyunca hasar almadan beklersen canın otomatik yenilenir.',
  'İpucu: Ana menüdeki 3D savaşçını sürükleyerek döndür, dokunarak selamlat!',
  'İpucu: Takım / Oda Kur ekranından 6 haneli kodla arkadaşlarınla farklı internetlerden canlı oyna!',
  'İpucu: Kilitli savaşçıları Savaşçılar ekranından "DENE" ile Eğitim Mağarasında test et!'
];

async function bootstrap() {
  const fill = document.getElementById('splash-fill');
  const tipEl = document.getElementById('splash-tip');
  const tapEl = document.getElementById('splash-tap');
  const splash = document.getElementById('splash-screen');

  tipEl.textContent = TIPS[Math.floor(Math.random() * TIPS.length)];
  fill.style.width = '28%';

  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }

  const storage = new StorageManager();
  const sound = new SoundManager(() => storage.data.settings);
  const firebase = new FirebaseService();
  const modelManager = new ModelManager();

  fill.style.width = '54%';
  await modelManager.loadManifest();

  const canvas = document.getElementById('gl-canvas');
  const renderer = new ArenaRenderer(canvas, modelManager);

  let ui = null;
  let engine = null;

  engine = new GameEngine({
    renderer,
    modelManager,
    sound,
    storage,
    firebase,
    onMatchEnd: (summary) => ui.showPostMatch(summary)
  });

  const input = new InputManager({
    canvas,
    getCamera: () => renderer.camera,
    getSettings: () => storage.data.settings,
    onAttack: (dx, dz, mag, worldPt) => engine.handleLocalAttack(dx, dz, mag, worldPt),
    onSuper: (dx, dz, mag, worldPt) => engine.handleLocalSuper(dx, dz, mag, worldPt),
    onGadget: () => engine.handleLocalGadget(),
    onEmote: (txt) => engine.handleLocalEmote(txt),
    onPause: () => {
      if (engine.running && !engine.paused) {
        if (engine.netRole === 'offline') engine.paused = true;
        input.resetAll();
        ui.openModal('pause-modal');
      }
    },
    findAutoAim: () => engine.findAutoAimForSelf()
  });

  ui = new UIManager({ storage, firebase, sound, renderer, engine, input });
  ui.applyVisualSettings();

  firebase.onStatusChange = () => {
    ui.refreshMenuUI();
    if (document.getElementById('room-modal').classList.contains('visible')) {
      ui.renderRoomModal();
    }
  };
  firebase.onRoomChange = (room, notice) => {
    ui.currentRoom = room;
    ui.refreshMenuUI();
    if (document.getElementById('room-modal').classList.contains('visible')) {
      ui.renderRoomModal();
    }
    if (notice) ui.toast('⚠️ ' + notice);
  };
  firebase.onMatchStartSignal = (matchData) => {
    ui.toast('⚔️ Oda sahibi maçı başlattı! Arenaya bağlanılıyor...');
    ui.launchOnlineClientMatch(matchData);
  };

  firebase.init();

  let ignorePortrait = false;
  const checkOrient = () => {
    renderer.resize(storage.data.settings.gfx);
    if (!ignorePortrait) {
      document.getElementById('portrait-warn').classList.toggle('show', window.innerHeight > window.innerWidth);
    }
  };
  document.getElementById('btn-ignore-portrait').onclick = () => {
    ignorePortrait = true;
    document.getElementById('portrait-warn').classList.remove('show');
  };
  window.addEventListener('resize', checkOrient);
  window.addEventListener('orientationchange', () => setTimeout(checkOrient, 120));
  checkOrient();

  fill.style.width = '100%';
  tapEl.style.display = 'inline-block';

  const dismissSplash = () => {
    if (splash.classList.contains('hidden')) return;
    sound.unlock();
    sound.boxTap(2);
    try {
      document.documentElement.requestFullscreen?.().catch(() => {});
      screen.orientation?.lock?.('landscape').catch(() => {});
    } catch (e) {}
    splash.classList.add('hidden');
    ui.enterMenu();
  };
  splash.addEventListener('click', dismissSplash);

  let lastT = performance.now();
  let fpsF = 0, fpsT = 0, lowTicks = 0;

  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.04, Math.max(0.001, (now - lastT) / 1000 || 0.016));
    lastT = now;
    const t = now * 0.001;

    fpsF++;
    fpsT += dt;
    if (fpsT >= 0.6) {
      const fps = Math.round(fpsF / fpsT);
      const pill = document.getElementById('hud-tech');
      if (pill) {
        const tag = engine.netRole === 'host' ? 'CANLI HOST' : (engine.netRole === 'client' ? 'CANLI ODA' : (firebase.isOnline() ? 'BULUT' : 'YEREL'));
        pill.textContent = `${fps} FPS • ${tag}`;
      }
      if (engine.running && fps < 26 && storage.data.settings.gfx !== 'dusuk') {
        lowTicks++;
        if (lowTicks >= 5) {
          storage.data.settings.gfx = 'dusuk';
          storage.save();
          ui.applyVisualSettings();
          lowTicks = 0;
        }
      } else {
        lowTicks = 0;
      }
      fpsF = 0;
      fpsT = 0;
    }

    if (engine.running) {
      engine.update(dt, t, input);
    } else if (document.getElementById('menu-ui').classList.contains('visible')) {
      renderer.renderMenuFrame(dt, t);
    } else if (document.getElementById('end-modal').classList.contains('visible')) {
      for (const e of engine.entities) {
        if (!e.isDummy && e.rig) {
          e.rig.root.visible = true;
          e.anim.update(dt, { mode: 'podium', alive: true, won: e.team === 0 });
        }
      }
      renderer.renderer.render(renderer.scene, renderer.camera);
    }
  }
  requestAnimationFrame(loop);
}

bootstrap();
