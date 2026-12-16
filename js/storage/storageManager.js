import { BRAWLERS, getBrawlerById, getUpgradeCost } from '../../data/brawlers.js';
import {
  TROPHY_ROAD,
  QUEST_TEMPLATES,
  getRankForTrophies,
  computeTrophyDelta
} from '../../data/progression.js';

export const SAVE_KEY = 'zypher_stars_save_v1';
const IDB_NAME = 'ZypherStarsDB_v1';
const IDB_STORE = 'saves';

function createDefaultBrawlers() {
  const map = {};
  for (const b of BRAWLERS) {
    map[b.id] = {
      unlocked: b.unlockTrophies === 0,
      level: 1,
      trophies: 0,
      highestTrophies: 0,
      rank: 1,
      starPowerUnlocked: false
    };
  }
  return map;
}

function createInitialQuests() {
  return QUEST_TEMPLATES.map((q) => ({
    ...q,
    progress: 0,
    claimed: false
  }));
}

export function createDefaultSave() {
  const now = Date.now();
  return {
    version: 1,
    profile: {
      uid: 'zs_' + Math.random().toString(36).slice(2, 10),
      nick: 'ZypherOyuncu',
      avatarId: 'bolt',
      unlockedAvatars: ['bolt', 'shield', 'duck', 'orb', 'robot', 'fire'],
      xp: 0,
      level: 1,
      selectedBrawler: 'tik',
      selectedMode: 'kale_kapma',
      selectedMap: 'zypher_stadyumu',
      botDifficulty: 'orta',
      createdAt: now,
      updatedAt: now
    },
    currencies: {
      gold: 160,
      gems: 20,
      powerPoints: 60
    },
    trophies: {
      totalTrophies: 0,
      highestTrophies: 0,
      winStreak: 0,
      claimedRoadMilestones: []
    },
    brawlers: createDefaultBrawlers(),
    quests: {
      items: createInitialQuests(),
      dailyFreeClaimedDay: '',
      shopRefreshDay: ''
    },
    stats: {
      totalWins: 0,
      wins3v3: 0,
      winsSolo: 0,
      totalKills: 0,
      totalDamage: 0,
      totalHealing: 0,
      mvpCount: 0,
      matchesPlayed: 0,
      matchHistory: []
    },
    settings: {
      sfx: 0.85,
      bgm: 0.50,
      vib: true,
      gfx: 'orta',
      autoAim: true,
      leftHand: false,
      btnSize: 1.0,
      btnOp: 0.92,
      btnY: 18
    }
  };
}

export class StorageManager {
  constructor() {
    this.data = this.loadFromLocal();
    this.idb = null;
    this.initIndexedDB();
  }

  mergeWithDefault(raw) {
    const def = createDefaultSave();
    if (!raw || typeof raw !== 'object') return def;
    const out = {
      ...def,
      ...raw,
      profile: { ...def.profile, ...(raw.profile || {}) },
      currencies: { ...def.currencies, ...(raw.currencies || {}) },
      trophies: { ...def.trophies, ...(raw.trophies || {}) },
      quests: { ...def.quests, ...(raw.quests || {}) },
      stats: { ...def.stats, ...(raw.stats || {}) },
      settings: { ...def.settings, ...(raw.settings || {}) },
      brawlers: createDefaultBrawlers()
    };
    if (raw.brawlers) {
      for (const b of BRAWLERS) {
        if (raw.brawlers[b.id]) {
          out.brawlers[b.id] = { ...out.brawlers[b.id], ...raw.brawlers[b.id] };
        }
      }
    }
    if (!Array.isArray(out.quests.items) || out.quests.items.length === 0) {
      out.quests.items = createInitialQuests();
    }
    if (!out.brawlers[out.profile.selectedBrawler]?.unlocked) {
      out.profile.selectedBrawler = 'tik';
    }
    this.recalcTotalTrophies(out);
    return out;
  }

  loadFromLocal() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (raw) return this.mergeWithDefault(JSON.parse(raw));
    } catch (e) {}
    return createDefaultSave();
  }

  initIndexedDB() {
    if (typeof indexedDB === 'undefined') return;
    try {
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => {
        this.idb = req.result;
        // Restore from IDB if localStorage was wiped
        try {
          if (!localStorage.getItem(SAVE_KEY)) {
            const tx = this.idb.transaction(IDB_STORE, 'readonly');
            const g = tx.objectStore(IDB_STORE).get('primary');
            g.onsuccess = () => {
              if (g.result && g.result.payload) {
                this.data = this.mergeWithDefault(g.result.payload);
                this.save();
              }
            };
          }
        } catch (e) {}
      };
    } catch (e) {}
  }

  save() {
    this.data.profile.updatedAt = Date.now();
    this.recalcTotalTrophies(this.data);
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.data));
    } catch (e) {}
    if (this.idb) {
      try {
        const tx = this.idb.transaction(IDB_STORE, 'readwrite');
        tx.objectStore(IDB_STORE).put({ id: 'primary', payload: this.data, ts: Date.now() });
      } catch (e) {}
    }
  }

  recalcTotalTrophies(state = this.data) {
    let sum = 0;
    for (const b of BRAWLERS) {
      const bs = state.brawlers[b.id];
      if (bs) {
        bs.trophies = Math.max(0, Math.round(bs.trophies || 0));
        bs.rank = getRankForTrophies(bs.trophies);
        if (bs.trophies > (bs.highestTrophies || 0)) bs.highestTrophies = bs.trophies;
        sum += bs.trophies;
      }
    }
    state.trophies.totalTrophies = sum;
    if (sum > state.trophies.highestTrophies) state.trophies.highestTrophies = sum;
  }

  getUnclaimedRoadCount() {
    const t = this.data.trophies.highestTrophies;
    const claimed = this.data.trophies.claimedRoadMilestones;
    return TROPHY_ROAD.filter((m) => t >= m.trophies && !claimed.includes(m.id)).length;
  }

  getNextRoadMilestone() {
    const claimed = this.data.trophies.claimedRoadMilestones;
    return TROPHY_ROAD.find((m) => !claimed.includes(m.id)) || TROPHY_ROAD[TROPHY_ROAD.length - 1];
  }

  getUnclaimedQuestCount() {
    return this.data.quests.items.filter((q) => !q.claimed && q.progress >= q.target).length;
  }

  canClaimDailyFree() {
    const today = new Date().toISOString().slice(0, 10);
    return this.data.quests.dailyFreeClaimedDay !== today;
  }

  claimDailyFree() {
    if (!this.canClaimDailyFree()) return null;
    this.data.quests.dailyFreeClaimedDay = new Date().toISOString().slice(0, 10);
    this.data.currencies.gold += 80;
    this.data.currencies.powerPoints += 30;
    this.save();
    return { gold: 80, pp: 30 };
  }

  claimRoadMilestone(milestoneId) {
    const m = TROPHY_ROAD.find((x) => x.id === milestoneId);
    if (!m) return { ok: false };
    if (this.data.trophies.highestTrophies < m.trophies) return { ok: false, reason: 'Kupa yetersiz!' };
    if (this.data.trophies.claimedRoadMilestones.includes(m.id)) return { ok: false, reason: 'Zaten alındı!' };

    this.data.trophies.claimedRoadMilestones.push(m.id);
    let rewardResult = { type: m.type, label: m.label, icon: m.icon, amount: m.amount || 1 };

    if (m.type === 'gold') {
      this.data.currencies.gold += m.amount;
    } else if (m.type === 'pp') {
      this.data.currencies.powerPoints += m.amount;
    } else if (m.type === 'gems') {
      this.data.currencies.gems += m.amount;
    } else if (m.type === 'avatar') {
      if (!this.data.profile.unlockedAvatars.includes(m.avatarId)) {
        this.data.profile.unlockedAvatars.push(m.avatarId);
      }
    } else if (m.type === 'brawler') {
      const bs = this.data.brawlers[m.brawlerId];
      if (bs && !bs.unlocked) {
        bs.unlocked = true;
        rewardResult.brawler = getBrawlerById(m.brawlerId);
      } else {
        this.data.currencies.gold += 250;
        rewardResult.fallbackGold = 250;
      }
    } else if (m.type === 'box' || m.type === 'megabox') {
      rewardResult.openBox = m.type;
    }

    this.save();
    return { ok: true, reward: rewardResult };
  }

  upgradeBrawler(brawlerId) {
    const bs = this.data.brawlers[brawlerId];
    if (!bs || !bs.unlocked) return { ok: false, error: 'Savaşçı kilitli!' };
    if (bs.level >= 11) return { ok: false, error: 'Maksimum Güç Seviyesi (11)!' };
    const cost = getUpgradeCost(bs.level);
    if (this.data.currencies.gold < cost.gold) return { ok: false, error: `${cost.gold} Altın gerekli!` };
    if (this.data.currencies.powerPoints < cost.pp) return { ok: false, error: `${cost.pp} Güç Puanı gerekli!` };

    this.data.currencies.gold -= cost.gold;
    this.data.currencies.powerPoints -= cost.pp;
    bs.level += 1;
    let unlockedStarPower = false;
    if (bs.level >= 9 && !bs.starPowerUnlocked) {
      bs.starPowerUnlocked = true;
      unlockedStarPower = true;
    }
    this.save();
    return { ok: true, newLevel: bs.level, unlockedStarPower };
  }

  buyBrawlerWithGems(brawlerId) {
    const def = getBrawlerById(brawlerId);
    const bs = this.data.brawlers[brawlerId];
    if (!def || !bs || bs.unlocked) return { ok: false, error: 'Zaten açık!' };
    if (this.data.currencies.gems < def.shopGems) return { ok: false, error: `${def.shopGems} Elmas gerekli!` };
    this.data.currencies.gems -= def.shopGems;
    bs.unlocked = true;
    this.save();
    return { ok: true, brawler: def };
  }

  rollBoxRewards(boxKind = 'box') {
    const isMega = boxKind === 'megabox';
    const gold = isMega ? (180 + Math.floor(Math.random() * 160)) : (55 + Math.floor(Math.random() * 55));
    const pp   = isMega ? (90 + Math.floor(Math.random() * 80))   : (25 + Math.floor(Math.random() * 35));
    const gems = isMega ? (8 + Math.floor(Math.random() * 14))    : (Math.random() < 0.45 ? (3 + Math.floor(Math.random() * 5)) : 0);

    this.data.currencies.gold += gold;
    this.data.currencies.powerPoints += pp;
    this.data.currencies.gems += gems;

    // Chance to unlock a locked brawler early!
    const locked = BRAWLERS.filter((b) => !this.data.brawlers[b.id].unlocked);
    let newBrawler = null;
    const dropChance = isMega ? 0.42 : 0.16;
    if (locked.length > 0 && Math.random() < dropChance) {
      newBrawler = locked[Math.floor(Math.random() * locked.length)];
      this.data.brawlers[newBrawler.id].unlocked = true;
    }

    this.save();
    return { isMega, gold, pp, gems, newBrawler };
  }

  claimQuest(questId) {
    const q = this.data.quests.items.find((x) => x.id === questId);
    if (!q || q.claimed || q.progress < q.target) return { ok: false };
    q.claimed = true;
    if (q.reward.gold) this.data.currencies.gold += q.reward.gold;
    if (q.reward.pp)   this.data.currencies.powerPoints += q.reward.pp;
    if (q.reward.gems) this.data.currencies.gems += q.reward.gems;
    this.save();
    return { ok: true, reward: q.reward };
  }

  recordMatchResult({ modeId, mapName, brawlerId, won, placement, kills, damage, healing, isMvp }) {
    if (modeId === 'egitim_magarasi') {
      return {
        trophyDelta: { base: 0, streak: 0, mvp: 0, total: 0 },
        goldEarned: 0,
        ppEarned: 0,
        rankUp: false,
        newRank: this.data.brawlers[brawlerId]?.rank || 1,
        newBrawlerTrophies: this.data.brawlers[brawlerId]?.trophies || 0,
        prevBrawlerTrophies: this.data.brawlers[brawlerId]?.trophies || 0,
        questUpdates: []
      };
    }

    const bs = this.data.brawlers[brawlerId];
    const prevTrophies = bs.trophies;
    const prevRank = bs.rank;

    const isPositive = modeId === 'son_yildiz' ? placement <= 4 : won;
    if (isPositive) this.data.trophies.winStreak += 1;
    else this.data.trophies.winStreak = 0;

    const trophyDelta = computeTrophyDelta({
      modeId,
      won,
      placement,
      brawlerTrophies: bs.trophies,
      winStreak: this.data.trophies.winStreak,
      isMvp
    });

    bs.trophies = Math.max(0, bs.trophies + trophyDelta.total);
    bs.rank = getRankForTrophies(bs.trophies);
    if (bs.trophies > bs.highestTrophies) bs.highestTrophies = bs.trophies;

    let rankBonusGold = 0;
    const rankUp = bs.rank > prevRank;
    if (rankUp) rankBonusGold = (bs.rank - prevRank) * 25;

    const goldEarned = (isPositive ? 35 : 15) + (isMvp ? 20 : 0) + rankBonusGold;
    const ppEarned = isPositive ? 18 : 8;
    this.data.currencies.gold += goldEarned;
    this.data.currencies.powerPoints += ppEarned;

    // XP & Account level
    this.data.profile.xp += isPositive ? 40 : 18;
    const xpNeed = 100 + this.data.profile.level * 45;
    if (this.data.profile.xp >= xpNeed) {
      this.data.profile.xp -= xpNeed;
      this.data.profile.level += 1;
    }

    // Stats
    this.data.stats.matchesPlayed += 1;
    this.data.stats.totalKills += kills;
    this.data.stats.totalDamage += damage;
    this.data.stats.totalHealing += healing;
    if (isMvp) this.data.stats.mvpCount += 1;
    if (isPositive) {
      this.data.stats.totalWins += 1;
      if (modeId === 'son_yildiz') this.data.stats.winsSolo += 1;
      else this.data.stats.wins3v3 += 1;
    }

    this.data.stats.matchHistory.unshift({
      ts: Date.now(),
      modeId,
      mapName,
      brawlerId,
      won: isPositive,
      placement,
      kills,
      damage,
      delta: trophyDelta.total,
      isMvp
    });
    if (this.data.stats.matchHistory.length > 20) this.data.stats.matchHistory.pop();

    // Update Quests
    const questUpdates = [];
    for (const q of this.data.quests.items) {
      if (q.claimed) continue;
      let add = 0;
      if (q.kind === 'wins' && isPositive) add = 1;
      else if (q.kind === 'matches') add = 1;
      else if (q.kind === 'kills') add = kills;
      else if (q.kind === 'damage') add = damage;
      else if (q.kind === 'healing') add = healing;
      else if (q.kind === 'mvp' && isMvp) add = 1;
      if (add > 0) {
        const before = q.progress;
        q.progress = Math.min(q.target, q.progress + add);
        if (q.progress > before) questUpdates.push({ title: q.title, progress: q.progress, target: q.target, completed: q.progress >= q.target });
      }
    }

    this.save();
    return {
      trophyDelta,
      goldEarned,
      ppEarned,
      rankUp,
      rankBonusGold,
      newRank: bs.rank,
      prevBrawlerTrophies: prevTrophies,
      newBrawlerTrophies: bs.trophies,
      questUpdates
    };
  }

  exportJSON() {
    return JSON.stringify(this.data, null, 2);
  }

  importJSON(jsonStr) {
    try {
      const parsed = JSON.parse(jsonStr);
      if (!parsed || !parsed.profile || !parsed.brawlers) {
        return { ok: false, error: 'Geçersiz Zypher Stars yedek dosyası!' };
      }
      this.data = this.mergeWithDefault(parsed);
      this.save();
      return { ok: true };
    } catch (e) {
      return { ok: false, error: 'JSON okunamadı: ' + e.message };
    }
  }

  resetAll() {
    this.data = createDefaultSave();
    this.save();
  }
}
