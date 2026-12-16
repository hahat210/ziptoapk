import { BRAWLERS, RARITIES, getBrawlerById, getScaledStat, getUpgradeCost } from '../../data/brawlers.js';
import { MODES, getModeById } from '../../data/modes.js';
import { MAPS, getMapById } from '../../data/maps.js';
import { TROPHY_ROAD, AVATARS, getRankColor, RANK_THRESHOLDS } from '../../data/progression.js';
import { getEffectiveFirebaseConfig, saveFirebaseConfigOverride } from '../firebase/firebaseConfig.js';

export class UIManager {
  constructor({ storage, firebase, sound, renderer, engine, input }) {
    this.storage = storage;
    this.firebase = firebase;
    this.sound = sound;
    this.renderer = renderer;
    this.engine = engine;
    this.input = input;

    this.inspectBrawlerId = storage.data.profile.selectedBrawler;
    this.boxState = null;
    this.currentRoom = null;
    this.toastTimer = null;

    this.bindMenuControls();
    this.bindPodiumInteraction();
  }

  toast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => el.classList.remove('show'), 2400);
  }

  openModal(id) {
    document.getElementById('menu-drawer').classList.remove('visible');
    document.querySelectorAll('.modal-bg').forEach((m) => m.classList.remove('visible'));
    if (id) document.getElementById(id).classList.add('visible');
  }

  closeAllModals() {
    document.querySelectorAll('.modal-bg').forEach((m) => m.classList.remove('visible'));
  }

  refreshMenuUI() {
    const d = this.storage.data;
    const bDef = getBrawlerById(d.profile.selectedBrawler);
    const bSave = d.brawlers[bDef.id];
    const mode = getModeById(d.profile.selectedMode);
    const map = getMapById(d.profile.selectedMap);
    const ava = AVATARS.find((a) => a.id === d.profile.avatarId) || AVATARS[0];

    // Top-left Profile
    document.getElementById('prof-ava').textContent = ava.icon;
    document.getElementById('prof-nick').textContent = d.profile.nick;
    document.getElementById('prof-lvl').textContent = `Seviye ${d.profile.level}`;

    // Trophy Road Mini Bar
    const nextMs = this.storage.getNextRoadMilestone();
    const curT = d.trophies.totalTrophies;
    document.getElementById('tr-mini-val').textContent = `🏆 ${curT}`;
    document.getElementById('tr-mini-next').textContent = `Sıradaki: ${nextMs.trophies} (${nextMs.icon})`;
    const pct = Math.min(100, Math.round((curT / Math.max(1, nextMs.trophies)) * 100));
    document.getElementById('tr-mini-fill').style.width = `${pct}%`;

    const unclaimedRoad = this.storage.getUnclaimedRoadCount();
    const roadDot = document.getElementById('dot-road');
    roadDot.textContent = String(unclaimedRoad);
    roadDot.classList.toggle('show', unclaimedRoad > 0);

    // Top-right Currencies
    document.getElementById('res-gold').textContent = String(d.currencies.gold);
    document.getElementById('res-gems').textContent = String(d.currencies.gems);
    document.getElementById('res-pp').textContent = String(d.currencies.powerPoints);

    // Online Dot
    document.getElementById('online-dot').classList.toggle('online', this.firebase.isOnline());

    // Side Column Notification Badges
    const qCnt = this.storage.getUnclaimedQuestCount();
    const qDot = document.getElementById('dot-quests');
    qDot.textContent = String(qCnt);
    qDot.classList.toggle('show', qCnt > 0);

    const shopDot = document.getElementById('dot-shop');
    shopDot.textContent = '!';
    shopDot.classList.toggle('show', this.storage.canClaimDailyFree());

    // Hero Overhead Badge
    const rankEl = document.getElementById('oh-rank');
    rankEl.textContent = `RÜTBE ${bSave.rank}`;
    rankEl.style.background = getRankColor(bSave.rank);
    document.getElementById('oh-trophies').textContent = `🏆 ${bSave.trophies}`;
    document.getElementById('oh-name').textContent = bDef.name.toUpperCase();
    document.getElementById('oh-power').textContent = `GÜÇ ${bSave.level}${bSave.starPowerUnlocked ? ' ★' : ''}`;

    // Bottom-left Team/Room chip
    document.getElementById('team-room-label').textContent = this.firebase.currentRoomCode
      ? `Oda: ${this.firebase.currentRoomCode}`
      : 'Takım / Oda Kur';

    // Bottom-right Event Selector Card
    const evBtn = document.getElementById('btn-event-select');
    evBtn.style.background = mode.bg;
    document.getElementById('ev-ico').textContent = mode.icon;
    document.getElementById('ev-name').textContent = mode.name;
    document.getElementById('ev-sub').textContent = `${map.name} • ${mode.badge}`;
  }

  enterMenu() {
    this.engine.clearMatch();
    this.input.setActive(false);
    this.renderer.setMenuMode(true);
    this.sound.setMusicMode('menu');

    document.getElementById('menu-bg').classList.remove('hidden');
    document.getElementById('hud').classList.remove('visible');
    document.getElementById('touch-controls').classList.remove('visible');
    document.getElementById('train-bar').classList.remove('visible');
    document.getElementById('menu-ui').classList.add('visible');
    this.closeAllModals();

    const bDef = getBrawlerById(this.storage.data.profile.selectedBrawler);
    this.renderer.setShowcaseBrawler(bDef, this.storage.data.settings.gfx);
    this.refreshMenuUI();
  }

  launchMatch({ modeId, mapId, brawlerId, tryMode = false } = {}) {
    const d = this.storage.data;
    const mId = modeId || d.profile.selectedMode;
    const mpId = mapId || d.profile.selectedMap;
    const bId = brawlerId || d.profile.selectedBrawler;

    this.closeAllModals();
    document.getElementById('menu-bg').classList.add('hidden');
    document.getElementById('menu-ui').classList.remove('visible');
    document.getElementById('hud').classList.add('visible');
    document.getElementById('touch-controls').classList.add('visible');

    // Training Cave live brawler switcher (lets player try ALL 8 brawlers including locked!)
    const tb = document.getElementById('train-bar');
    if (mId === 'egitim_magarasi') {
      tb.innerHTML = BRAWLERS.map((b) =>
        `<button class="tb-btn ${b.id === bId ? 'active' : ''}" data-tb="${b.id}" title="${b.name}">${b.icon}</button>`
      ).join('');
      tb.classList.add('visible');
      tb.querySelectorAll('.tb-btn').forEach((btn) => {
        btn.onclick = () => {
          this.sound.click();
          this.launchMatch({ modeId: 'egitim_magarasi', mapId: mpId, brawlerId: btn.dataset.tb, tryMode: true });
        };
      });
    } else {
      tb.classList.remove('visible');
    }

    this.input.setActive(true);
    this.engine.startMatch({
      modeId: mId,
      mapId: mpId,
      brawlerId: bId,
      difficulty: d.profile.botDifficulty,
      tryMode
    });
  }

  // ---- 360° DRAGGABLE & TAPPABLE 3D PODIUM ----
  bindPodiumInteraction() {
    const zone = document.getElementById('podium-touch-zone');
    let pid = null, startX = 0, lastX = 0, moved = false;

    zone.addEventListener('pointerdown', (e) => {
      if (pid !== null) return;
      this.sound.unlock();
      pid = e.pointerId;
      startX = lastX = e.clientX;
      moved = false;
      zone.setPointerCapture(e.pointerId);
    });
    zone.addEventListener('pointermove', (e) => {
      if (e.pointerId !== pid) return;
      const dx = e.clientX - lastX;
      lastX = e.clientX;
      if (Math.abs(e.clientX - startX) > 6) moved = true;
      this.renderer.rotateShowcase(dx * 0.014);
    });
    const endP = (e) => {
      if (e.pointerId !== pid) return;
      pid = null;
      if (!moved) {
        const bDef = getBrawlerById(this.storage.data.profile.selectedBrawler);
        this.renderer.triggerShowcaseGreet();
        this.sound.greet(bDef.voicePitch);
      }
    };
    zone.addEventListener('pointerup', endP);
    zone.addEventListener('pointercancel', () => { pid = null; });
  }

  // ---- BRAWLERS SCREEN (RARITIES, POWER 1-11, UPGRADE, TRY LOCKED) ----
  renderBrawlersModal() {
    const d = this.storage.data;
    const grid = document.getElementById('brawler-grid');
    grid.innerHTML = '';

    for (const b of BRAWLERS) {
      const bs = d.brawlers[b.id];
      const rar = RARITIES[b.rarity];
      const card = document.createElement('div');
      card.className = 'b-card' + (this.inspectBrawlerId === b.id ? ' selected' : '') + (bs.unlocked ? '' : ' locked');
      card.style.background = rar.bg;
      card.innerHTML = `
        <span class="b-rarity" style="color:${rar.color}">${rar.label}</span>
        <div class="b-ico">${bs.unlocked ? b.icon : '🔒'}</div>
        <div class="b-name">${b.name}</div>
        <div class="b-meta">${bs.unlocked ? `Güç ${bs.level} • 🏆${bs.trophies}` : `${b.unlockTrophies} 🏆 veya 💎${b.shopGems}`}</div>
      `;
      card.onclick = () => {
        this.sound.click();
        this.inspectBrawlerId = b.id;
        this.renderBrawlersModal();
      };
      grid.appendChild(card);
    }

    const b = getBrawlerById(this.inspectBrawlerId);
    const bs = d.brawlers[b.id];
    const rar = RARITIES[b.rarity];
    const scaledHp = getScaledStat(b.hp, bs.level);
    const scaledDmg = getScaledStat(b.atk.dmg, bs.level);
    const cost = getUpgradeCost(bs.level);

    const detail = document.getElementById('brawler-detail');
    detail.innerHTML = `
      <div>
        <div style="display:flex;align-items:center;gap:8px;margin-bottom:4px;">
          <span style="font-size:28px;">${b.icon}</span>
          <div>
            <b style="font-size:17px;color:${rar.color}">${b.name} — ${b.title}</b>
            <div style="font-size:11px;color:#cbd5e1;">${b.role} • Güç ${bs.level}/11 • Rütbe ${bs.rank} (🏆 ${bs.trophies})</div>
          </div>
        </div>
        <p style="font-size:11.5px;color:#cbd5e1;margin-bottom:6px;line-height:1.4;">${b.bio}</p>
        <div style="font-size:11.5px;display:grid;grid-template-columns:1fr 1fr;gap:4px;">
          <div>❤️ Can: <b style="color:#4ade80">${scaledHp}</b></div>
          <div>🎯 Hasar: <b style="color:#fde047">${scaledDmg}${b.atk.pellets > 1 ? 'x' + b.atk.pellets : ''}</b></div>
          <div>⚡ Süper: <b style="color:#38bdf8">${b.sup.name}</b></div>
          <div>🔧 Alet: <b style="color:#a855f7">${b.gad.name}</b></div>
        </div>
        <div style="margin-top:6px;font-size:11px;color:${bs.starPowerUnlocked ? '#fde047' : '#94a3b8'};">
          ★ Yıldız Gücü (Sv.9): <b>${b.starPower.name}</b> — ${b.starPower.desc}
        </div>
      </div>
      <div style="display:flex;flex-direction:column;gap:7px;">
        ${bs.unlocked ? `
          <button id="bd-select" class="z-btn green">${d.profile.selectedBrawler === b.id ? '✓ SEÇİLİ SAVAŞÇI' : '▶ SEÇ'}</button>
          <button id="bd-upg" class="z-btn gold" ${!cost ? 'disabled' : ''}>
            ${cost ? `⬆️ YÜKSELT (Sv.${bs.level + 1}) • 🪙${cost.gold} ⚡${cost.pp}` : '★ MAKSİMUM SEVİYE'}
          </button>
        ` : `
          <button id="bd-buy" class="z-btn gold">💎 ${b.shopGems} ELMAS İLE AÇ</button>
          <div style="font-size:11px;color:#fde047;text-align:center;">veya Kupa Yolunda ${b.unlockTrophies} 🏆 ile Ücretsiz Aç!</div>
        `}
        <button id="bd-try" class="z-btn purple">🎯 EĞİTİM MAĞARASINDA DENE</button>
      </div>
    `;

    const selBtn = document.getElementById('bd-select');
    if (selBtn) {
      selBtn.onclick = () => {
        d.profile.selectedBrawler = b.id;
        this.storage.save();
        this.renderer.setShowcaseBrawler(b, d.settings.gfx);
        this.firebase.updateMyRoomPlayer({ brawlerId: b.id, powerLevel: bs.level, starPower: Boolean(bs.starPowerUnlocked) });
        this.refreshMenuUI();
        this.renderBrawlersModal();
        this.sound.greet(b.voicePitch);
      };
    }

    const upgBtn = document.getElementById('bd-upg');
    if (upgBtn && cost) {
      upgBtn.onclick = () => {
        const res = this.storage.upgradeBrawler(b.id);
        if (!res.ok) { this.toast('⚠️ ' + res.error); return; }
        this.sound.reward();
        this.toast(res.unlockedStarPower ? `★ ${b.name} Sv.${res.newLevel} + YILDIZ GÜCÜ AÇILDI!` : `⬆️ ${b.name} Güç Seviyesi ${res.newLevel} oldu!`);
        this.refreshMenuUI();
        this.renderBrawlersModal();
      };
    }

    const buyBtn = document.getElementById('bd-buy');
    if (buyBtn) {
      buyBtn.onclick = () => {
        const res = this.storage.buyBrawlerWithGems(b.id);
        if (!res.ok) { this.toast('⚠️ ' + res.error); return; }
        this.sound.boxOpen();
        this.toast(`🎉 ${b.name} kadrona katıldı!`);
        this.refreshMenuUI();
        this.renderBrawlersModal();
      };
    }

    document.getElementById('bd-try').onclick = () => {
      this.sound.click();
      this.launchMatch({ modeId: 'egitim_magarasi', mapId: d.profile.selectedMap, brawlerId: b.id, tryMode: true });
    };
  }

  // ---- 25-TIER HORIZONTAL TROPHY ROAD ----
  renderTrophyRoadModal() {
    const d = this.storage.data;
    const bestT = d.trophies.highestTrophies;
    document.getElementById('road-summary').textContent = `Mevcut: 🏆 ${d.trophies.totalTrophies} • Rekor: 🏆 ${bestT}`;
    const track = document.getElementById('road-scroll');
    track.innerHTML = '';

    for (const m of TROPHY_ROAD) {
      const reached = bestT >= m.trophies;
      const claimed = d.trophies.claimedRoadMilestones.includes(m.id);
      const claimable = reached && !claimed;

      const node = document.createElement('div');
      node.className = 'road-node' + (claimable ? ' claimable' : (claimed ? ' claimed' : (reached ? ' reached' : '')));
      node.innerHTML = `
        <span class="road-t">🏆 ${m.trophies}</span>
        <div style="font-size:32px;">${m.icon}</div>
        <b style="font-size:11.5px;color:#ffffff;">${m.label}</b>
        <button class="z-btn sm ${claimable ? 'green' : 'dark'}" ${claimable ? '' : 'disabled'}>
          ${claimed ? '✓ ALINDI' : (claimable ? 'AL!' : 'KİLİTLİ')}
        </button>
      `;
      if (claimable) {
        node.querySelector('button').onclick = () => {
          const res = this.storage.claimRoadMilestone(m.id);
          if (!res.ok) return;
          this.sound.reward();
          this.refreshMenuUI();
          this.renderTrophyRoadModal();
          if (res.reward.openBox) {
            this.openBoxModal(res.reward.openBox);
          } else if (res.reward.brawler) {
            this.toast(`🎉 YENİ SAVAŞÇI AÇILDI: ${res.reward.brawler.name}!`);
          } else {
            this.toast(`🎁 Ödül Alındı: ${res.reward.label}`);
          }
          this.firebase.syncCloudProfile(this.storage.data);
        };
      }
      track.appendChild(node);
    }
  }

  // ---- SHOP & INTERACTIVE STARR DROP / MEGA BOX OPENER ----
  renderShopModal() {
    const d = this.storage.data;
    const grid = document.getElementById('shop-grid');
    grid.innerHTML = '';
    const freeAvail = this.storage.canClaimDailyFree();

    const cards = [
      {
        ico: '🎁', title: 'Günlük Ücretsiz', sub: '+80 Altın & +30 Güç Puanı',
        btn: freeAvail ? 'ÜCRETSİZ AL' : '✓ ALINDI', disabled: !freeAvail, cls: 'green',
        action: () => {
          const r = this.storage.claimDailyFree();
          if (r) { this.sound.reward(); this.toast('🎁 Günlük ödül alındı! +80 🪙 +30 ⚡'); this.refreshMenuUI(); this.renderShopModal(); }
        }
      },
      {
        ico: '🌟', title: 'Zypher Yıldız Kutusu', sub: 'Altın, Güç Puanı & Savaşçı Şansı',
        btn: '🪙 120 ALTIN', disabled: d.currencies.gold < 120, cls: 'gold',
        action: () => {
          if (d.currencies.gold < 120) return;
          d.currencies.gold -= 120; this.storage.save(); this.refreshMenuUI();
          this.openBoxModal('box');
        }
      },
      {
        ico: '📦', title: 'Mega Kutu', sub: 'Dev Ödül + %42 Yeni Savaşçı Şansı!',
        btn: '💎 30 ELMAS', disabled: d.currencies.gems < 30, cls: 'purple',
        action: () => {
          if (d.currencies.gems < 30) return;
          d.currencies.gems -= 30; this.storage.save(); this.refreshMenuUI();
          this.openBoxModal('megabox');
        }
      }
    ];

    // Add locked brawler shop offers
    for (const b of BRAWLERS) {
      if (!d.brawlers[b.id].unlocked) {
        cards.push({
          ico: b.icon, title: b.name, sub: `${RARITIES[b.rarity].label} Savaşçı`,
          btn: `💎 ${b.shopGems} ELMAS`, disabled: d.currencies.gems < b.shopGems, cls: 'gold',
          action: () => {
            const res = this.storage.buyBrawlerWithGems(b.id);
            if (res.ok) { this.sound.boxOpen(); this.toast(`🎉 ${b.name} açıldı!`); this.refreshMenuUI(); this.renderShopModal(); }
          }
        });
      }
    }

    for (const c of cards) {
      const el = document.createElement('div');
      el.className = 'shop-card';
      el.innerHTML = `
        <div style="font-size:38px;">${c.ico}</div>
        <b style="font-size:13.5px;color:#fde047;">${c.title}</b>
        <span style="font-size:11px;color:#cbd5e1;">${c.sub}</span>
        <button class="z-btn sm ${c.cls}" style="width:100%;" ${c.disabled ? 'disabled' : ''}>${c.btn}</button>
      `;
      if (!c.disabled) el.querySelector('button').onclick = c.action;
      grid.appendChild(el);
    }
  }

  openBoxModal(kind = 'box') {
    this.boxState = { kind, taps: 0, maxTaps: 3, opened: false };
    const stage = document.getElementById('box-stage');
    stage.textContent = kind === 'megabox' ? '📦' : '🌟';
    document.getElementById('box-title').textContent = kind === 'megabox' ? 'MEGA KUTU!' : 'ZYPHER YILDIZ KUTUSU!';
    document.getElementById('box-hint').textContent = 'Açmak için kutuya 3 kez dokun!';
    document.getElementById('box-rewards').innerHTML = '';
    document.getElementById('btn-box-close').style.display = 'none';
    this.openModal('box-modal');
  }

  tapBox() {
    if (!this.boxState || this.boxState.opened) return;
    const stage = document.getElementById('box-stage');
    this.boxState.taps += 1;
    stage.classList.remove('shake');
    void stage.offsetWidth;
    stage.classList.add('shake');

    if (this.boxState.taps < this.boxState.maxTaps) {
      this.sound.boxTap(this.boxState.taps);
      const rem = this.boxState.maxTaps - this.boxState.taps;
      document.getElementById('box-hint').textContent = `Çatlıyor! ${rem} dokunuş kaldı...`;
      return;
    }

    this.boxState.opened = true;
    const rew = this.storage.rollBoxRewards(this.boxState.kind);
    this.sound.boxOpen();
    stage.textContent = rew.newBrawler ? rew.newBrawler.icon : '✨';
    document.getElementById('box-hint').textContent = rew.newBrawler ? `🎉 YENİ SAVAŞÇI ÇIKTI: ${rew.newBrawler.name.toUpperCase()}!` : 'Harika Ödüller Kazandın!';

    const pills = [
      `<div class="box-rew-pill">🪙 +${rew.gold} Altın</div>`,
      `<div class="box-rew-pill">⚡ +${rew.pp} Güç Puanı</div>`
    ];
    if (rew.gems > 0) pills.push(`<div class="box-rew-pill">💎 +${rew.gems} Elmas</div>`);
    if (rew.newBrawler) pills.unshift(`<div class="box-rew-pill hero">${rew.newBrawler.icon} YENİ SAVAŞÇI: ${rew.newBrawler.name}!</div>`);

    document.getElementById('box-rewards').innerHTML = pills.join('');
    document.getElementById('btn-box-close').style.display = 'inline-flex';
    this.refreshMenuUI();
    this.firebase.syncCloudProfile(this.storage.data);
  }

  // ---- QUESTS / ZYPHER PASS ----
  renderQuestsModal() {
    const list = document.getElementById('quests-list');
    list.innerHTML = '';
    for (const q of this.storage.data.quests.items) {
      const done = q.progress >= q.target;
      const pct = Math.min(100, Math.round((q.progress / q.target) * 100));
      const rewTxt = [
        q.reward.gold ? `🪙${q.reward.gold}` : '',
        q.reward.pp ? `⚡${q.reward.pp}` : '',
        q.reward.gems ? `💎${q.reward.gems}` : ''
      ].filter(Boolean).join(' ');

      const row = document.createElement('div');
      row.className = 'quest-row';
      row.innerHTML = `
        <div style="flex:1;">
          <div style="display:flex;justify-content:space-between;align-items:center;">
            <span><b style="color:#38bdf8;">[${q.tier}]</b> ${q.title}</span>
            <span style="color:#fde047;">${q.progress}/${q.target}</span>
          </div>
          <div class="q-bar"><div class="q-fill" style="width:${pct}%"></div></div>
        </div>
        <button class="z-btn sm ${done && !q.claimed ? 'green' : 'dark'}" ${done && !q.claimed ? '' : 'disabled'}>
          ${q.claimed ? '✓ ALINDI' : (done ? `AL (${rewTxt})` : rewTxt)}
        </button>
      `;
      if (done && !q.claimed) {
        row.querySelector('button').onclick = () => {
          const res = this.storage.claimQuest(q.id);
          if (res.ok) {
            this.sound.reward();
            this.toast(`🎁 Görev ödülü alındı! ${rewTxt}`);
            this.refreshMenuUI();
            this.renderQuestsModal();
          }
        };
      }
      list.appendChild(row);
    }
  }

  // ---- EVENT / MODE & MAP SELECTOR ----
  renderEventsModal() {
    const d = this.storage.data;
    const grid = document.getElementById('event-grid');
    grid.innerHTML = '';
    for (const m of MODES) {
      const card = document.createElement('div');
      card.className = 'event-card' + (d.profile.selectedMode === m.id ? ' selected' : '');
      card.style.background = m.bg;
      card.innerHTML = `
        <span class="b-rarity">${m.badge}</span>
        <div style="font-size:34px;">${m.icon}</div>
        <b style="font-size:14px;color:#ffffff;">${m.name}</b>
        <span style="font-size:10.5px;color:#fef08a;">${m.subtitle}</span>
      `;
      card.onclick = () => {
        this.sound.click();
        d.profile.selectedMode = m.id;
        this.storage.save();
        this.refreshMenuUI();
        this.renderEventsModal();
      };
      grid.appendChild(card);
    }

    const mapSel = document.getElementById('ev-map-select');
    mapSel.innerHTML = MAPS.map((mp) => `<option value="${mp.id}" ${mp.id === d.profile.selectedMap ? 'selected' : ''}>${mp.name}</option>`).join('');
    document.getElementById('ev-diff-select').value = d.profile.botDifficulty;
  }

  // ---- PROFILE & STATS MODAL ----
  renderProfileModal() {
    const d = this.storage.data;
    document.getElementById('prof-nick-input').value = d.profile.nick;
    document.getElementById('ps-trophies').textContent = String(d.trophies.totalTrophies);
    document.getElementById('ps-best').textContent = String(d.trophies.highestTrophies);
    document.getElementById('ps-3v3').textContent = String(d.stats.wins3v3);
    document.getElementById('ps-solo').textContent = String(d.stats.winsSolo);
    document.getElementById('ps-mvp').textContent = String(d.stats.mvpCount);
    document.getElementById('ps-kills').textContent = String(d.stats.totalKills);

    const strip = document.getElementById('ava-strip');
    strip.innerHTML = '';
    for (const a of AVATARS) {
      const unlocked = a.free || d.profile.unlockedAvatars.includes(a.id);
      const btn = document.createElement('button');
      btn.className = 'ava-btn' + (d.profile.avatarId === a.id ? ' selected' : '') + (unlocked ? '' : ' locked');
      btn.textContent = unlocked ? a.icon : '🔒';
      btn.title = a.label;
      if (unlocked) {
        btn.onclick = () => {
          d.profile.avatarId = a.id;
          this.storage.save();
          this.refreshMenuUI();
          this.renderProfileModal();
          this.sound.click();
        };
      }
      strip.appendChild(btn);
    }
  }

  // ---- FIREBASE ROOM & LIVE MULTIPLAYER MODAL ----
  async launchOnlineHostMatch() {
    const room = this.firebase.roomData;
    if (!room || !this.firebase.isRoomHost) {
      this.launchMatch();
      return;
    }
    const d = this.storage.data;
    const modeId = d.profile.selectedMode;
    const mapId = d.profile.selectedMap;
    const difficulty = d.profile.botDifficulty;
    const roster = this.engine.buildRoomRoster(room, modeId);

    const ok = await this.firebase.broadcastMatchStart({ modeId, mapId, difficulty, roster });
    if (!ok) {
      this.toast('⚠️ Oda yayını yapılamadı, yerel maç açılıyor...');
      this.launchMatch();
      return;
    }

    this.closeAllModals();
    document.getElementById('menu-bg').classList.add('hidden');
    document.getElementById('menu-ui').classList.remove('visible');
    document.getElementById('hud').classList.add('visible');
    document.getElementById('touch-controls').classList.add('visible');
    document.getElementById('train-bar').classList.remove('visible');

    this.input.setActive(true);
    this.engine.startMatch({
      modeId,
      mapId,
      brawlerId: d.profile.selectedBrawler,
      difficulty,
      netRole: 'host',
      roster,
      myNetId: this.firebase.getUid()
    });
  }

  launchOnlineClientMatch(matchData) {
    if (!matchData || !Array.isArray(matchData.roster)) return;
    this.closeAllModals();
    document.getElementById('menu-bg').classList.add('hidden');
    document.getElementById('menu-ui').classList.remove('visible');
    document.getElementById('hud').classList.add('visible');
    document.getElementById('touch-controls').classList.add('visible');
    document.getElementById('train-bar').classList.remove('visible');

    this.input.setActive(true);
    this.engine.startMatch({
      modeId: matchData.modeId,
      mapId: matchData.mapId,
      brawlerId: this.storage.data.profile.selectedBrawler,
      difficulty: matchData.difficulty || 'orta',
      netRole: 'client',
      roster: matchData.roster,
      myNetId: this.firebase.getUid()
    });
  }

  renderRoomModal() {
    document.getElementById('fb-status-pill').textContent = this.firebase.statusMessage;
    const cfg = getEffectiveFirebaseConfig();
    document.getElementById('fb-api-key').value = cfg.apiKey || '';
    document.getElementById('fb-project-id').value = cfg.projectId || '';
    document.getElementById('fb-db-url').value = cfg.databaseURL || '';

    const box = document.getElementById('room-members-box');
    const playBtn = document.getElementById('btn-room-play');
    const leaveBtn = document.getElementById('btn-room-leave');

    if (this.currentRoom) {
      const players = Object.values(this.currentRoom.players || {});
      const isHost = this.firebase.isRoomHost;
      leaveBtn.style.display = 'inline-flex';
      playBtn.disabled = !isHost;
      playBtn.textContent = isHost ? `⚔️ CANLI MAÇI BAŞLAT (${players.length} Kişi)` : '⏳ ODA SAHİBİ BEKLENİYOR';

      box.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:8px;background:#1e3a8a;padding:7px 10px;border-radius:10px;border:2px solid #facc15;">
          <span style="font-size:15px;font-weight:900;color:#fde047;letter-spacing:1.5px;">KOD: ${this.currentRoom.code}</span>
          <button id="btn-copy-room" class="z-btn sm gold">📋 Kopyala</button>
        </div>
        ${players.map((p) => {
          const b = getBrawlerById(p.brawlerId);
          const teamCol = (p.team || 0) === 0 ? '#4ade80' : '#fb7185';
          const teamLbl = (p.team || 0) === 0 ? 'TAKIM A' : 'TAKIM B';
          return `<div class="quest-row" style="margin-bottom:5px;border-left:5px solid ${teamCol};">
            <span>${p.isHost ? '👑 ' : '👤 '}<b>${p.nick}</b> • ${b.icon} ${b.name} (Güç ${p.powerLevel || 1})</span>
            <div style="display:flex;align-items:center;gap:6px;">
              <span style="color:#fde047;">🏆${p.trophies || 0}</span>
              ${isHost ? `<button class="z-btn sm dark" data-swap-team="${p.uid}">${teamLbl}</button>` : `<span style="color:${teamCol};font-size:10.5px;">${teamLbl}</span>`}
            </div>
          </div>`;
        }).join('')}
        <div style="font-size:10.5px;color:#93c5fd;margin-top:4px;">Boş kalan yerler otomatik akıllı botlarla dolar. Kodu arkadaşına gönder, farklı internetten bağlansın!</div>
      `;

      const copyBtn = document.getElementById('btn-copy-room');
      if (copyBtn) {
        copyBtn.onclick = () => {
          try { navigator.clipboard?.writeText(this.currentRoom.code); } catch (e) {}
          this.toast(`📋 Oda kodu kopyalandı: ${this.currentRoom.code}`);
        };
      }
      box.querySelectorAll('[data-swap-team]').forEach((btn) => {
        btn.onclick = () => {
          this.sound.click();
          this.firebase.toggleRoomPlayerTeam(btn.dataset.swapTeam);
        };
      });
    } else {
      leaveBtn.style.display = 'none';
      playBtn.disabled = false;
      playBtn.textContent = '⚔️ YEREL MAÇ';
      box.innerHTML = '<div style="font-size:12px;color:#94a3b8;padding:8px;">Aktif oda yok. <b>Oda Oluştur</b> diyerek 6 haneli kod al veya arkadaşının kodunu girip <b>Katıl</b>!</div>';
    }
  }

  // ---- GLOBAL LEADERBOARD ----
  async renderLeaderboardModal() {
    const list = document.getElementById('lb-list');
    list.innerHTML = '<div style="padding:18px;text-align:center;color:#94a3b8;">Liderlik tablosu yükleniyor...</div>';
    this.openModal('leaderboard-modal');
    const { source, rows } = await this.firebase.fetchLeaderboard(this.storage.data);
    document.getElementById('lb-source').textContent = source === 'firebase' ? '🌐 Firebase Global Sıralama' : '📡 Yerel Lig Sıralaması (Firebase ile Global olur)';
    list.innerHTML = rows.map((r, i) => {
      const ava = AVATARS.find((a) => a.id === r.avatarId)?.icon || '⚡';
      return `<div class="lb-row ${r.isSelf ? 'self' : ''}">
        <span><b>#${i + 1}</b> ${ava} ${r.nick} ${r.isSelf ? '(SEN)' : ''}</span>
        <span style="color:#fde047;">🏆 ${r.trophies} • ${r.wins || 0} Zafer</span>
      </div>`;
    }).join('');
  }

  // ---- SETTINGS + EXPORT/IMPORT ----
  renderSettingsModal() {
    const s = this.storage.data.settings;
    document.getElementById('set-sfx').value = Math.round(s.sfx * 100);
    document.getElementById('set-bgm').value = Math.round(s.bgm * 100);
    document.getElementById('set-vib').textContent = s.vib ? 'AÇIK' : 'KAPALI';
    document.getElementById('set-auto').textContent = s.autoAim ? 'AÇIK' : 'KAPALI';
    document.getElementById('set-left').textContent = s.leftHand ? 'AÇIK' : 'KAPALI';
    document.getElementById('set-gfx').textContent = s.gfx.toUpperCase();
    document.getElementById('set-bsz').value = Math.round(s.btnSize * 100);
    document.getElementById('set-bop').value = Math.round(s.btnOp * 100);
    document.getElementById('set-by').value = s.btnY;
  }

  applyVisualSettings() {
    const s = this.storage.data.settings;
    document.body.classList.toggle('low-gfx', s.gfx === 'dusuk');
    document.body.classList.toggle('left-handed', s.leftHand);
    const ac = document.getElementById('action-cluster');
    ac.style.transform = `scale(${s.btnSize})`;
    ac.style.opacity = String(s.btnOp);
    ac.style.bottom = `${s.btnY}px`;
    this.renderer.resize(s.gfx);
  }

  // ---- POST-MATCH PODIUM + TROPHY BAR ANIMATION ----
  showPostMatch({ titleTxt, won, mode, map, entities, mvp, isMvp, progressionResult }) {
    this.input.setActive(false);
    document.getElementById('hud').classList.remove('visible');
    document.getElementById('touch-controls').classList.remove('visible');
    document.getElementById('train-bar').classList.remove('visible');

    document.getElementById('end-title').textContent = titleTxt;
    document.getElementById('end-sub').textContent = `${mode.name} • ${map.name}${isMvp ? ' • ★ YILDIZ OYUNCU (+20 🪙 +2 🏆)' : ''}`;

    const pr = progressionResult;
    const dT = pr.trophyDelta.total;
    document.getElementById('tg-delta').textContent = `${dT >= 0 ? '+' : ''}${dT} 🏆`;
    document.getElementById('tg-delta').style.color = dT >= 0 ? '#4ade80' : '#fb7185';
    document.getElementById('tg-rank').textContent = `Rütbe ${pr.newRank}${pr.rankUp ? ' (ATLANDI!)' : ''}`;
    document.getElementById('tg-rewards').textContent = `+${pr.goldEarned} 🪙  +${pr.ppEarned} ⚡`;

    const curThreshold = RANK_THRESHOLDS[Math.max(0, pr.newRank - 1)] || 0;
    const nextThreshold = RANK_THRESHOLDS[Math.min(RANK_THRESHOLDS.length - 1, pr.newRank)] || (curThreshold + 50);
    const fillPct = Math.max(5, Math.min(100, Math.round(((pr.newBrawlerTrophies - curThreshold) / Math.max(1, nextThreshold - curThreshold)) * 100)));
    const tgFill = document.getElementById('tg-fill');
    tgFill.style.width = '0%';
    requestAnimationFrame(() => { setTimeout(() => { tgFill.style.width = `${fillPct}%`; }, 80); });

    const tb = document.getElementById('end-tbody');
    tb.innerHTML = '';
    entities.slice().sort((a, b) => (b.kills * 1000 + b.dmgDealt) - (a.kills * 1000 + a.dmgDealt)).forEach((e) => {
      const tr = document.createElement('tr');
      const td1 = document.createElement('td');
      td1.textContent = (e.isBot ? '🤖 ' : '') + e.name;
      td1.style.color = e.isSelf ? '#fde047' : ((mode.teamBased && e.team === 0) ? '#4ade80' : '#fb7185');
      if (e === mvp) {
        const sp = document.createElement('span');
        sp.className = 'mvp-tag';
        sp.textContent = 'YILDIZ OYUNCU';
        td1.appendChild(sp);
      }
      tr.innerHTML = `<td>${e.def.icon} ${e.def.name}</td><td>${e.kills}</td><td>${e.dmgDealt}</td><td>${e.healDone}</td>`;
      tr.prepend(td1);
      tb.appendChild(tr);
    });

    const qBox = document.getElementById('end-quests');
    if (pr.questUpdates && pr.questUpdates.length) {
      qBox.innerHTML = pr.questUpdates.map((q) =>
        `<span class="b-rarity" style="background:#1e3a8a;color:${q.completed ? '#4ade80' : '#bae6fd'};font-size:10.5px;padding:3px 9px;">${q.completed ? '✓ ' : ''}${q.title} (${q.progress}/${q.target})</span>`
      ).join(' ');
    } else {
      qBox.innerHTML = '';
    }

    this.openModal('end-modal');
    this.firebase.syncCloudProfile(this.storage.data);
  }

  bindMenuControls() {
    document.getElementById('btn-play-main').onclick = () => {
      this.sound.unlock();
      this.sound.click();
      if (this.firebase.currentRoomCode) {
        if (this.firebase.isRoomHost) this.launchOnlineHostMatch();
        else this.toast('⏳ Oda sahibinin maçı başlatması bekleniyor...');
      } else {
        this.launchMatch();
      }
    };
    document.getElementById('btn-brawlers').onclick = () => {
      this.sound.click();
      this.inspectBrawlerId = this.storage.data.profile.selectedBrawler;
      this.renderBrawlersModal();
      this.openModal('brawlers-modal');
    };
    document.getElementById('btn-trophy-road').onclick = () => {
      this.sound.click();
      this.renderTrophyRoadModal();
      this.openModal('road-modal');
    };
    document.getElementById('btn-shop').onclick = () => {
      this.sound.click();
      this.renderShopModal();
      this.openModal('shop-modal');
    };
    document.getElementById('btn-quests').onclick = () => {
      this.sound.click();
      this.renderQuestsModal();
      this.openModal('quests-modal');
    };
    document.getElementById('btn-event-select').onclick = () => {
      this.sound.click();
      this.renderEventsModal();
      this.openModal('events-modal');
    };
    document.getElementById('btn-profile').onclick = () => {
      this.sound.click();
      this.renderProfileModal();
      this.openModal('profile-modal');
    };
    document.getElementById('btn-friends').onclick = () => {
      this.sound.click();
      this.renderRoomModal();
      this.openModal('room-modal');
    };
    document.getElementById('btn-team-chip').onclick = () => {
      this.sound.click();
      this.renderRoomModal();
      this.openModal('room-modal');
    };

    // Hamburger Drawer
    document.getElementById('btn-drawer').onclick = () => {
      this.sound.click();
      document.getElementById('menu-drawer').classList.toggle('visible');
    };
    document.getElementById('dr-settings').onclick = () => { this.sound.click(); this.renderSettingsModal(); this.openModal('settings-modal'); };
    document.getElementById('dr-lb').onclick = () => { this.sound.click(); this.renderLeaderboardModal(); };
    document.getElementById('dr-firebase').onclick = () => { this.sound.click(); this.renderRoomModal(); this.openModal('room-modal'); };
    document.getElementById('dr-guide').onclick = () => { this.sound.click(); this.openModal('guide-modal'); };

    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.onclick = () => {
        this.sound.click();
        document.getElementById(btn.dataset.close).classList.remove('visible');
      };
    });

    // Profile Save
    document.getElementById('btn-save-profile').onclick = () => {
      const clean = document.getElementById('prof-nick-input').value.replace(/[^a-zA-Z0-9çğıöşüÇĞİÖŞÜ _-]/g, '').trim().slice(0, 14);
      if (clean.length >= 2) this.storage.data.profile.nick = clean;
      this.storage.save();
      this.refreshMenuUI();
      this.closeAllModals();
      this.sound.click();
      this.toast('✓ Profil kaydedildi!');
      this.firebase.syncCloudProfile(this.storage.data);
    };

    // Events map & diff change
    document.getElementById('ev-map-select').onchange = (e) => {
      this.storage.data.profile.selectedMap = e.target.value;
      this.storage.save();
      this.refreshMenuUI();
    };
    document.getElementById('ev-diff-select').onchange = (e) => {
      this.storage.data.profile.botDifficulty = e.target.value;
      this.storage.save();
    };

    // Box Opener
    document.getElementById('box-stage').onclick = () => this.tapBox();
    document.getElementById('btn-box-close').onclick = () => {
      this.sound.click();
      this.closeAllModals();
      this.refreshMenuUI();
    };

    // Firebase Room & Config buttons
    const buildMyRoomInfo = () => {
      const d = this.storage.data;
      const bs = d.brawlers[d.profile.selectedBrawler] || { level: 1, starPowerUnlocked: false };
      return {
        uid: d.profile.uid,
        nick: d.profile.nick,
        brawlerId: d.profile.selectedBrawler,
        powerLevel: bs.level,
        starPower: Boolean(bs.starPowerUnlocked),
        trophies: d.trophies.totalTrophies
      };
    };

    document.getElementById('btn-room-create').onclick = async () => {
      this.sound.click();
      const d = this.storage.data;
      const res = await this.firebase.createRoom(
        buildMyRoomInfo(),
        { modeId: d.profile.selectedMode, mapId: d.profile.selectedMap, difficulty: d.profile.botDifficulty }
      );
      if (!res.ok) {
        this.toast('⚠️ ' + res.error);
      } else {
        this.currentRoom = res.room;
        this.renderRoomModal();
        this.refreshMenuUI();
        this.toast(`🌐 Canlı Oda Açıldı: ${res.code}`);
      }
    };

    document.getElementById('btn-room-join').onclick = async () => {
      this.sound.click();
      const code = document.getElementById('inp-room-code').value;
      const res = await this.firebase.joinRoom(code, buildMyRoomInfo());
      if (!res.ok) this.toast('⚠️ ' + res.error);
      else {
        this.currentRoom = res.room;
        this.renderRoomModal();
        this.refreshMenuUI();
        this.toast(`✓ ${res.code} odasına bağlandın!`);
      }
    };

    document.getElementById('btn-room-leave').onclick = () => {
      this.sound.click();
      this.firebase.leaveRoom();
      this.currentRoom = null;
      this.renderRoomModal();
      this.refreshMenuUI();
      this.toast('Odadan ayrıldın.');
    };

    document.getElementById('btn-room-play').onclick = () => {
      this.sound.click();
      if (this.firebase.currentRoomCode && this.firebase.isRoomHost) {
        this.launchOnlineHostMatch();
      } else if (!this.firebase.currentRoomCode) {
        this.launchMatch();
      }
    };

    document.getElementById('btn-fb-connect').onclick = async () => {
      const cfg = {
        apiKey: document.getElementById('fb-api-key').value.trim(),
        projectId: document.getElementById('fb-project-id').value.trim(),
        databaseURL: document.getElementById('fb-db-url').value.trim(),
        authDomain: document.getElementById('fb-project-id').value.trim() ? `${document.getElementById('fb-project-id').value.trim()}.firebaseapp.com` : ''
      };
      saveFirebaseConfigOverride(cfg);
      const ok = await this.firebase.init();
      this.renderRoomModal();
      this.refreshMenuUI();
      this.toast(ok ? '🌐 Firebase bağlantısı kuruldu!' : '⚠️ Çevrimdışı modda devam ediliyor.');
      if (ok) this.firebase.syncCloudProfile(this.storage.data);
    };

    // Settings bindings
    const s = () => this.storage.data.settings;
    document.getElementById('set-sfx').oninput = (e) => { s().sfx = +e.target.value / 100; this.storage.save(); };
    document.getElementById('set-bgm').oninput = (e) => { s().bgm = +e.target.value / 100; this.storage.save(); };
    document.getElementById('set-vib').onclick = () => { s().vib = !s().vib; this.storage.save(); this.renderSettingsModal(); };
    document.getElementById('set-auto').onclick = () => { s().autoAim = !s().autoAim; this.storage.save(); this.renderSettingsModal(); };
    document.getElementById('set-left').onclick = () => { s().leftHand = !s().leftHand; this.storage.save(); this.applyVisualSettings(); this.renderSettingsModal(); };
    document.getElementById('set-gfx').onclick = () => {
      const order = ['dusuk', 'orta', 'yuksek'];
      s().gfx = order[(order.indexOf(s().gfx) + 1) % 3];
      this.storage.save();
      this.applyVisualSettings();
      this.renderSettingsModal();
    };
    document.getElementById('set-bsz').oninput = (e) => { s().btnSize = +e.target.value / 100; this.storage.save(); this.applyVisualSettings(); };
    document.getElementById('set-bop').oninput = (e) => { s().btnOp = +e.target.value / 100; this.storage.save(); this.applyVisualSettings(); };
    document.getElementById('set-by').oninput = (e) => { s().btnY = +e.target.value; this.storage.save(); this.applyVisualSettings(); };

    // JSON Export / Import / Reset
    document.getElementById('btn-export-json').onclick = () => {
      const box = document.getElementById('json-io-box');
      box.value = this.storage.exportJSON();
      box.select();
      try { navigator.clipboard?.writeText(box.value); } catch (e) {}
      this.toast('📋 Yedek JSON hazırlandı ve kopyalandı!');
    };
    document.getElementById('btn-import-json').onclick = () => {
      const res = this.storage.importJSON(document.getElementById('json-io-box').value);
      if (!res.ok) { this.toast('⚠️ ' + res.error); return; }
      this.applyVisualSettings();
      this.refreshMenuUI();
      this.toast('✓ Kayıt başarıyla geri yüklendi!');
    };
    let resetArmed = false;
    document.getElementById('btn-reset-save').onclick = (e) => {
      if (!resetArmed) {
        resetArmed = true;
        e.target.textContent = 'EMİN MİSİN? TEKRAR BAS';
        setTimeout(() => { resetArmed = false; e.target.textContent = '🗑️ VERİYİ SIFIRLA'; }, 3500);
        return;
      }
      resetArmed = false;
      this.storage.resetAll();
      this.applyVisualSettings();
      this.enterMenu();
      this.toast('🔄 Tüm veriler sıfırlandı.');
    };

    // Pause, Fullscreen & End Match buttons
    const toggleFS = () => {
      try {
        if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
        else document.exitFullscreen?.().catch(() => {});
      } catch (e) {}
    };
    document.getElementById('btn-hud-fs').onclick = toggleFS;
    document.getElementById('btn-pause').onclick = () => {
      if (!this.engine.running) return;
      this.engine.paused = true;
      this.input.resetAll();
      this.openModal('pause-modal');
    };
    document.getElementById('btn-resume').onclick = () => {
      this.closeAllModals();
      this.engine.paused = false;
    };
    document.getElementById('btn-pause-set').onclick = () => {
      this.renderSettingsModal();
      this.openModal('settings-modal');
    };
    document.getElementById('btn-pause-menu').onclick = () => this.enterMenu();
    document.getElementById('btn-end-retry').onclick = () => this.launchMatch({ tryMode: Boolean(this.engine.tryingBrawlerId), brawlerId: this.engine.tryingBrawlerId || undefined });
    document.getElementById('btn-end-menu').onclick = () => this.enterMenu();
  }
}
