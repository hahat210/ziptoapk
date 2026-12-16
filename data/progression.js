export const TROPHY_ROAD = [
  { id: 'tr_10',    trophies: 10,    type: 'gold',    amount: 75,  label: '75 Altın',             icon: '🪙' },
  { id: 'tr_25',    trophies: 25,    type: 'box',     amount: 1,   label: 'Zypher Kutusu',        icon: '🎁' },
  { id: 'tr_50',    trophies: 50,    type: 'brawler', brawlerId: 'mina', label: 'YENİ: Mina',     icon: '🔮' },
  { id: 'tr_80',    trophies: 80,    type: 'pp',      amount: 50,  label: '50 Güç Puanı',         icon: '⚡' },
  { id: 'tr_100',   trophies: 100,   type: 'gems',    amount: 15,  label: '15 Elmas',             icon: '💎' },
  { id: 'tr_150',   trophies: 150,   type: 'brawler', brawlerId: 'blok', label: 'YENİ: Blok',     icon: '🧱' },
  { id: 'tr_200',   trophies: 200,   type: 'gold',    amount: 150, label: '150 Altın',            icon: '🪙' },
  { id: 'tr_250',   trophies: 250,   type: 'megabox', amount: 1,   label: 'Mega Kutu',            icon: '📦' },
  { id: 'tr_320',   trophies: 320,   type: 'pp',      amount: 90,  label: '90 Güç Puanı',         icon: '⚡' },
  { id: 'tr_400',   trophies: 400,   type: 'brawler', brawlerId: 'pamuk', label: 'YENİ: Pamuk',   icon: '🧸' },
  { id: 'tr_500',   trophies: 500,   type: 'avatar',  avatarId: 'crown', label: 'Taç Avatarı',    icon: '👑' },
  { id: 'tr_600',   trophies: 600,   type: 'gold',    amount: 300, label: '300 Altın',            icon: '🪙' },
  { id: 'tr_700',   trophies: 700,   type: 'gems',    amount: 25,  label: '25 Elmas',             icon: '💎' },
  { id: 'tr_800',   trophies: 800,   type: 'brawler', brawlerId: 'zipzip', label: 'YENİ: Zıpzıp', icon: '🌀' },
  { id: 'tr_1000',  trophies: 1000,  type: 'megabox', amount: 1,   label: 'Mega Kutu',            icon: '📦' },
  { id: 'tr_1250',  trophies: 1250,  type: 'pp',      amount: 180, label: '180 Güç Puanı',        icon: '⚡' },
  { id: 'tr_1500',  trophies: 1500,  type: 'brawler', brawlerId: 'civata', label: 'YENİ: Cıvata', icon: '🤖' },
  { id: 'tr_2000',  trophies: 2000,  type: 'gold',    amount: 500, label: '500 Altın',            icon: '🪙' },
  { id: 'tr_2500',  trophies: 2500,  type: 'megabox', amount: 1,   label: 'Mega Kutu',            icon: '📦' },
  { id: 'tr_3000',  trophies: 3000,  type: 'brawler', brawlerId: 'feri', label: 'YENİ: Feri',     icon: '🎆' },
  { id: 'tr_4000',  trophies: 4000,  type: 'gems',    amount: 50,  label: '50 Elmas',             icon: '💎' },
  { id: 'tr_5000',  trophies: 5000,  type: 'avatar',  avatarId: 'star', label: 'Zypher Efsanesi', icon: '🌟' },
  { id: 'tr_6000',  trophies: 6000,  type: 'gold',    amount: 1000,label: '1000 Altın',           icon: '🪙' },
  { id: 'tr_7500',  trophies: 7500,  type: 'megabox', amount: 2,   label: '2x Mega Kutu',         icon: '📦' },
  { id: 'tr_10000', trophies: 10000, type: 'gems',    amount: 150, label: '150 Elmas + Şampiyon', icon: '🏆' }
];

// Rank 1..35 thresholds (Brawl Stars curve)
export const RANK_THRESHOLDS = [
  0, 10, 20, 30, 40, 60, 80, 100, 120, 140,
  160, 180, 200, 220, 240, 260, 280, 300, 340, 380,
  420, 460, 500, 550, 600, 650, 700, 750, 800, 850,
  900, 950, 1000, 1100, 1250
];

export function getRankForTrophies(trophies) {
  let rank = 1;
  for (let i = 0; i < RANK_THRESHOLDS.length; i++) {
    if (trophies >= RANK_THRESHOLDS[i]) rank = i + 1;
    else break;
  }
  return Math.min(35, rank);
}

export function getRankColor(rank) {
  if (rank >= 30) return '#ef4444';
  if (rank >= 25) return '#22c55e';
  if (rank >= 20) return '#a855f7';
  if (rank >= 15) return '#0ea5e9';
  if (rank >= 10) return '#facc15';
  if (rank >= 5)  return '#cbd5e1';
  return '#d97706';
}

export function computeTrophyDelta({ modeId, won, placement = 1, brawlerTrophies = 0, winStreak = 0, isMvp = false }) {
  if (modeId === 'egitim_magarasi') return { base: 0, streak: 0, mvp: 0, total: 0 };

  let base = 0;
  let streak = 0;
  const mvp = isMvp ? 2 : 0;

  if (modeId === 'son_yildiz') {
    const soloWin = [10, 8, 6, 4, 2, 0, -1, -2, -4, -6];
    const idx = Math.max(0, Math.min(9, placement - 1));
    base = soloWin[idx];
    if (brawlerTrophies < 60 && base < 0) base = Math.max(-1, base);
    if (brawlerTrophies < 30 && base < 0) base = 0;
    if (placement <= 4 && winStreak >= 2) streak = Math.min(2, winStreak - 1);
  } else {
    if (won) {
      base = 8;
      if (winStreak >= 2) streak = Math.min(2, winStreak - 1);
    } else {
      if (brawlerTrophies < 40) base = 0;
      else if (brawlerTrophies < 100) base = -1;
      else if (brawlerTrophies < 200) base = -2;
      else if (brawlerTrophies < 350) base = -3;
      else if (brawlerTrophies < 500) base = -4;
      else if (brawlerTrophies < 750) base = -5;
      else base = -6;
    }
  }

  return { base, streak, mvp, total: base + streak + mvp };
}

export const AVATARS = [
  { id: 'bolt',   icon: '⚡', label: 'Zypher Şimşek', free: true },
  { id: 'shield', icon: '🛡️', label: 'Muhafız',       free: true },
  { id: 'duck',   icon: '🦆', label: 'Vakvak',        free: true },
  { id: 'orb',    icon: '🔮', label: 'Kristal',       free: true },
  { id: 'robot',  icon: '🤖', label: 'Robo',          free: true },
  { id: 'fire',   icon: '🔥', label: 'Alev',          free: true },
  { id: 'crown',  icon: '👑', label: 'Kraliyet',      free: false },
  { id: 'star',   icon: '🌟', label: 'Efsane',        free: false }
];

export const QUEST_TEMPLATES = [
  { id: 'q_win3',   kind: 'wins',     target: 3,     title: '3 Maç Kazan',            reward: { gold: 120, pp: 40 },  tier: 'Günlük' },
  { id: 'q_dmg15k', kind: 'damage',   target: 15000, title: '15.000 Hasar Ver',       reward: { gold: 140, pp: 50 },  tier: 'Günlük' },
  { id: 'q_ko6',    kind: 'kills',    target: 6,     title: '6 Rakip İndir',          reward: { gold: 100, gems: 5 }, tier: 'Günlük' },
  { id: 'q_play5',  kind: 'matches',  target: 5,     title: '5 Maç Oyna',             reward: { gold: 180, pp: 60 },  tier: 'Haftalık' },
  { id: 'q_mvp2',   kind: 'mvp',      target: 2,     title: '2 Kez Yıldız Oyuncu Ol', reward: { gold: 220, gems: 12 },tier: 'Haftalık' },
  { id: 'q_heal4k', kind: 'healing',  target: 4000,  title: '4.000 Can İyileştir',    reward: { gold: 160, pp: 60 },  tier: 'Haftalık' }
];
