export const RARITIES = {
  baslangic:   { id: 'baslangic',   label: 'BAŞLANGIÇ',   color: '#94a3b8', bg: 'linear-gradient(135deg,#475569,#1e293b)', glow: 'rgba(148,163,184,0.4)' },
  nadir:       { id: 'nadir',       label: 'NADİR',       color: '#22c55e', bg: 'linear-gradient(135deg,#16a34a,#14532d)', glow: 'rgba(34,197,94,0.45)' },
  super_nadir: { id: 'super_nadir', label: 'SÜPER NADİR', color: '#0ea5e9', bg: 'linear-gradient(135deg,#0284c7,#1e3a8a)', glow: 'rgba(14,165,233,0.45)' },
  destansi:    { id: 'destansi',    label: 'DESTANSI',    color: '#a855f7', bg: 'linear-gradient(135deg,#9333ea,#4c1d95)', glow: 'rgba(168,85,247,0.5)' },
  gizemli:     { id: 'gizemli',     label: 'GİZEMLİ',     color: '#f43f5e', bg: 'linear-gradient(135deg,#e11d48,#881337)', glow: 'rgba(244,63,94,0.5)' },
  efsanevi:    { id: 'efsanevi',    label: 'EFSANEVİ',    color: '#facc15', bg: 'linear-gradient(135deg,#eab308,#92400e)', glow: 'rgba(250,204,21,0.6)' }
};

export const BRAWLERS = [
  {
    id: 'tik',
    name: 'Tık',
    title: 'Zırhlı Yıldız Muhafızı',
    role: 'Tank',
    rarity: 'baslangic',
    unlockTrophies: 0,
    shopGems: 0,
    icon: '🛡️',
    bio: 'Zypher çekirdeğiyle güçlendirilmiş ağır zırhlı tank. Geniş enerji yayıyla yakın mesafeyi domine eder, süperiyle duvarları parçalar.',
    hp: 5600,
    speed: 6.45,
    radius: 0.62,
    colors: { primary: '#ef4444', secondary: '#facc15', accent: '#38bdf8', skin: '#f1c27d', visor: '#0ea5e9' },
    voicePitch: 0.84,
    atk: {
      name: 'Yıldız Kılıç Yayı',
      desc: 'Geniş açılı üçlü yakın enerji kesisi.',
      kind: 'arc_melee',
      dmg: 780,
      range: 3.6,
      speed: 19,
      pellets: 3,
      spread: 0.68,
      reload: 1.15,
      cd: 0.30,
      aim: 'cone',
      col: '#fde047'
    },
    sup: {
      name: 'Zypher Hücumu',
      desc: 'Kalkanını öne alıp ileri atılır, tahta duvarları yıkar ve rakipleri savurur.',
      kind: 'dash_knock',
      dmg: 1420,
      range: 7.8,
      radius: 1.55,
      breaksWalls: true,
      aim: 'line',
      col: '#f59e0b'
    },
    gad: {
      name: 'Aegis Kalkanı',
      kind: 'tin_shield',
      cd: 9,
      desc: '2.8 sn boyunca 1300 hasar emen elektrikli zırh kalkanı açar.'
    },
    starPower: {
      name: 'Çelik Kararlılık',
      desc: 'Canı %40 altına düştüğünde gelen hasarı %20 azaltır ve +%10 hız kazanır.'
    }
  },
  {
    id: 'vakvak',
    name: 'Vakvak',
    title: 'Köpük Korsanı',
    role: 'Yakın Hasar',
    rarity: 'nadir',
    unlockTrophies: 0,
    shopGems: 0,
    icon: '🦆',
    bio: 'Basınçlı hidro-topuyla yakın temasta yıkıcı hasar verir. Dev dalga süperiyle engelleri ve rakipleri süpürür.',
    hp: 3900,
    speed: 6.75,
    radius: 0.56,
    colors: { primary: '#facc15', secondary: '#0284c7', accent: '#f97316', skin: '#fde047', visor: '#38bdf8' },
    voicePitch: 1.25,
    atk: {
      name: 'Hidro Saçma',
      desc: 'Yakından yıkıcı 5 yüksek basınçlı enerji küresi fırlatır.',
      kind: 'shotgun',
      dmg: 350,
      range: 5.9,
      speed: 20,
      pellets: 5,
      spread: 0.48,
      reload: 1.32,
      cd: 0.36,
      aim: 'cone',
      col: '#38bdf8'
    },
    sup: {
      name: 'Tsunami Dalgası',
      desc: 'Duvarları yıkan ve çarptığı tüm düşmanları geriye iten dev dalga.',
      kind: 'mega_wave',
      dmg: 1260,
      range: 8.6,
      radius: 2.3,
      breaksWalls: true,
      aim: 'cone',
      col: '#0ea5e9'
    },
    gad: {
      name: 'Turbo Dalış',
      kind: 'quick_sprint',
      cd: 8,
      desc: '1.7 sn boyunca +%45 hız patlaması kazandırır.'
    },
    starPower: {
      name: 'Köpük Bariyeri',
      desc: 'Süper kullandığında anında 500 can yeniler.'
    }
  },
  {
    id: 'mina',
    name: 'Mina',
    title: 'Kristal Nişancı',
    role: 'Keskin Nişancı',
    rarity: 'super_nadir',
    unlockTrophies: 50,
    shopGems: 49,
    icon: '🔮',
    bio: 'Lazer vizörlü uzun menzil uzmanı. Enerji bilyesi uzağa gittikçe güçlenerek tek atışta yıkım yaratır.',
    hp: 2700,
    speed: 6.85,
    radius: 0.50,
    colors: { primary: '#0ea5e9', secondary: '#ec4899', accent: '#facc15', skin: '#f5d0b5', visor: '#f472b6' },
    voicePitch: 1.32,
    atk: {
      name: 'Prizma Işını',
      desc: 'Menzil uzadıkça hasarı katlanan uzun menzilli enerji bilyesi.',
      kind: 'sniper',
      dmg: 700,
      maxDmg: 1650,
      range: 13.8,
      speed: 29,
      pellets: 1,
      spread: 0,
      reload: 1.42,
      cd: 0.40,
      aim: 'line',
      col: '#38bdf8'
    },
    sup: {
      name: 'Seken Dev Küre',
      desc: 'Duvarlardan 3 kez seken yüksek hasarlı plazma küresi.',
      kind: 'bounce_marble',
      dmg: 1580,
      range: 16.5,
      radius: 0.72,
      breaksWalls: false,
      aim: 'line',
      col: '#e879f9'
    },
    gad: {
      name: 'Taktik Sıçrama',
      kind: 'back_hop',
      cd: 8,
      desc: 'Tehlikeden hızla geriye sıçrayıp mesafe açar.'
    },
    starPower: {
      name: 'Pusu Odağı',
      desc: 'Çalı içinden yapılan saldırılar +%18 ekstra hasar verir.'
    }
  },
  {
    id: 'blok',
    name: 'Blok',
    title: 'Arena Mimarı',
    role: 'Kontrol',
    rarity: 'super_nadir',
    unlockTrophies: 150,
    shopGems: 59,
    icon: '🧱',
    bio: 'Duvarların arkasından alan bombaları yağdırır, anında enerji bariyeri örerek geçiş yollarını kapatır.',
    hp: 3500,
    speed: 6.55,
    radius: 0.56,
    colors: { primary: '#f97316', secondary: '#2563eb', accent: '#facc15', skin: '#eab896', visor: '#fde047' },
    voicePitch: 0.94,
    atk: {
      name: 'Kütle Bombası',
      desc: 'Duvar üstünden fırlatılan ve düştüğü yerde patlayan alan küpü.',
      kind: 'lob',
      dmg: 960,
      range: 9.4,
      speed: 12.5,
      radius: 1.85,
      reload: 1.50,
      cd: 0.42,
      aim: 'circle',
      col: '#fb923c'
    },
    sup: {
      name: 'Kalkan Duvarı',
      desc: 'Seçilen noktaya 7 sn boyunca geçişi ve mermileri kesen 3’lü enerji duvarı kurar.',
      kind: 'cube_wall',
      dmg: 450,
      range: 8.6,
      radius: 1.8,
      breaksWalls: false,
      aim: 'circle',
      col: '#f59e0b'
    },
    gad: {
      name: 'Manyetik Zemin',
      kind: 'slow_glue',
      cd: 10,
      desc: '5 sn boyunca rakipleri %45 yavaşlatan enerji alanı bırakır.'
    },
    starPower: {
      name: 'Güçlü Temel',
      desc: 'Kurulan enerji duvarları %40 daha fazla cana sahip olur.'
    }
  },
  {
    id: 'pamuk',
    name: 'Pamuk',
    title: 'Yıldız Şifacısı',
    role: 'Destek',
    rarity: 'destansi',
    unlockTrophies: 400,
    shopGems: 79,
    icon: '🧸',
    bio: 'Takımını ayakta tutan destek uzmanı. Enerji kapsülleri rakiplere hasar verirken dostları anında iyileştirir.',
    hp: 3700,
    speed: 6.75,
    radius: 0.56,
    colors: { primary: '#ec4899', secondary: '#ffffff', accent: '#22c55e', skin: '#fde2e4', visor: '#4ade80' },
    voicePitch: 1.22,
    atk: {
      name: 'Şifa Kapsülü',
      desc: 'Rakibe hasar verir, takım arkadaşına değdiğinde can yeniler.',
      kind: 'heal_bolt',
      dmg: 700,
      heal: 720,
      range: 10.0,
      speed: 21,
      pellets: 1,
      spread: 0,
      reload: 1.22,
      cd: 0.34,
      aim: 'line',
      col: '#4ade80'
    },
    sup: {
      name: 'Yıldız Şifa Alanı',
      desc: '5 sn boyunca içindeki tüm dostları hızla iyileştiren geniş şifa çemberi.',
      kind: 'heal_field',
      dmg: 0,
      range: 7.8,
      radius: 3.5,
      breaksWalls: false,
      aim: 'circle',
      col: '#22c55e'
    },
    gad: {
      name: 'Acil Şifa Dalgası',
      kind: 'instant_heal',
      cd: 9,
      desc: 'En yakın yaralı takım arkadaşını veya kendini anında +1250 iyileştirir.'
    },
    starPower: {
      name: 'Huzur Aurası',
      desc: 'Şifa Alanı içindeki dostlar +%15 hareket hızı kazanır.'
    }
  },
  {
    id: 'zipzip',
    name: 'Zıpzıp',
    title: 'Gölge Sıçrayıcısı',
    role: 'Suikastçı',
    rarity: 'destansi',
    unlockTrophies: 800,
    shopGems: 89,
    icon: '🌀',
    bio: 'Şimşek hızındaki suikastçı! Duvarların üstünden takla atarak hedefinin üstüne iner ve hızla işi bitirir.',
    hp: 3300,
    speed: 7.75,
    radius: 0.52,
    colors: { primary: '#a855f7', secondary: '#22c55e', accent: '#facc15', skin: '#e9d5ff', visor: '#4ade80' },
    voicePitch: 1.42,
    atk: {
      name: 'Çift Şok Darbesi',
      desc: 'Çok hızlı dolan yakın-orta menzilli ikili enerji darbesi.',
      kind: 'double_punch',
      dmg: 570,
      range: 4.7,
      speed: 25,
      pellets: 2,
      spread: 0.14,
      reload: 0.92,
      cd: 0.26,
      aim: 'line',
      col: '#c084fc'
    },
    sup: {
      name: 'Yıldız Sıçraması',
      desc: 'Duvar üstünden havada takla atarak hedefe zıplar, inişte şok dalgası patlatır.',
      kind: 'spring_leap',
      dmg: 1450,
      range: 9.6,
      radius: 2.4,
      breaksWalls: false,
      aim: 'circle',
      col: '#4ade80'
    },
    gad: {
      name: 'Fantom Pelerini',
      kind: 'invis_cloak',
      cd: 10,
      desc: '1.8 sn görünmezlik ve +%25 hız patlaması sağlar.'
    },
    starPower: {
      name: 'Sert İniş',
      desc: 'Süper inişinde yakalanan rakipleri 0.7 sn yavaşlatır.'
    }
  },
  {
    id: 'civata',
    name: 'Cıvata',
    title: 'Plazma Mühendisi',
    role: 'Orta Menzil',
    rarity: 'gizemli',
    unlockTrophies: 1500,
    shopGems: 129,
    icon: '🤖',
    bio: 'Çift çekirdekli savaş robotu. Üçlü kıvılcım yaylım ateşi ve otomatik hedef alan mini taretiyle bölgeyi kilitler.',
    hp: 4100,
    speed: 6.0,
    radius: 0.58,
    colors: { primary: '#64748b', secondary: '#06b6d4', accent: '#ef4444', skin: '#cbd5e1', visor: '#22d3ee' },
    voicePitch: 0.76,
    atk: {
      name: 'Üçlü Plazma',
      desc: 'Orta menzilde yüksek isabetli 3 enerji kıvılcımı.',
      kind: 'triple_burst',
      dmg: 440,
      range: 9.2,
      speed: 23,
      pellets: 3,
      spread: 0.20,
      reload: 1.32,
      cd: 0.36,
      aim: 'cone',
      col: '#22d3ee'
    },
    sup: {
      name: 'Otonom Mini Taret',
      desc: 'Görünür rakiplere otomatik lazer sıkan 2700 canlı taret kurar.',
      kind: 'mini_turret',
      dmg: 350,
      range: 7.2,
      radius: 1.2,
      breaksWalls: false,
      aim: 'circle',
      col: '#06b6d4'
    },
    gad: {
      name: 'Aşırı Şarj',
      kind: 'instant_reload',
      cd: 9,
      desc: '3 mermiyi anında doldurur ve 1.6 sn hız artışı verir.'
    },
    starPower: {
      name: 'Çift Çekirdek',
      desc: 'Mini taret %25 daha hızlı ateş eder ve +%15 menzil kazanır.'
    }
  },
  {
    id: 'feri',
    name: 'Feri',
    title: 'Süpernova Fişekçisi',
    role: 'Alan Hasarı',
    rarity: 'efsanevi',
    unlockTrophies: 3000,
    shopGems: 199,
    icon: '🎆',
    bio: 'Efsanevi gökyüzü patlatıcısı! Havadan düşen yıldız fişekleri ve duvar yıkan roket yağmuruyla arenayı aydınlatır.',
    hp: 2950,
    speed: 6.9,
    radius: 0.52,
    colors: { primary: '#f43f5e', secondary: '#facc15', accent: '#38bdf8', skin: '#ffe4e6', visor: '#fde047' },
    voicePitch: 1.30,
    atk: {
      name: 'Süpernova Fişeği',
      desc: 'Kavisli uçup düştüğü geniş alanda patlayan yıldız fişeği.',
      kind: 'firework_lob',
      dmg: 930,
      range: 10.0,
      speed: 14.0,
      radius: 2.1,
      reload: 1.50,
      cd: 0.42,
      aim: 'circle',
      col: '#f472b6'
    },
    sup: {
      name: 'Roket Yağmuru',
      desc: 'Duvarları yıkan 5 ardışık süpernova roketini hedef bölgeye yağdırır.',
      kind: 'firework_rain',
      dmg: 690,
      range: 10.8,
      radius: 3.9,
      breaksWalls: true,
      aim: 'circle',
      col: '#facc15'
    },
    gad: {
      name: 'Şok Patlaması',
      kind: 'stun_pop',
      cd: 10,
      desc: 'Etrafındaki rakipleri 1.2 sn sersemletir ve geriye savurur.'
    },
    starPower: {
      name: 'Kıvılcım Dalgaları',
      desc: 'Ana saldırının patlama yarıçapı %18 büyür.'
    }
  }
];

export function getBrawlerById(id) {
  return BRAWLERS.find((b) => b.id === id) || BRAWLERS[0];
}

// Power Level 1..11 scaling: +7% HP & Damage per level above 1
export function getScaledStat(baseValue, powerLevel = 1) {
  const lvl = Math.max(1, Math.min(11, powerLevel));
  return Math.round(baseValue * (1 + (lvl - 1) * 0.07));
}

export function getUpgradeCost(currentLevel) {
  if (currentLevel >= 11) return null;
  const goldTable = [0, 35, 70, 120, 185, 270, 380, 520, 700, 950, 1250];
  const ppTable   = [0, 20, 35, 55, 85, 120, 165, 220, 290, 380, 500];
  return { gold: goldTable[currentLevel], pp: ppTable[currentLevel] };
}
