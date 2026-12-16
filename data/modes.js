export const MODES = [
  {
    id: 'kale_kapma',
    name: 'Kale Kapma',
    subtitle: '3v3 • Sıcak Bölge',
    badge: '3v3',
    icon: '🚩',
    accent: '#ef4444',
    bg: 'linear-gradient(135deg,#dc2626,#7f1d1d)',
    goal: 'Ortadaki Zypher Bölgesini elinde tutarak %100 hakimiyete ilk ulaş!',
    teamBased: true,
    size: 6,
    dur: 150,
    target: 100,
    respawn: 3.5,
    bpm: 128
  },
  {
    id: 'takim_kapismasi',
    name: 'Takım Kapışması',
    subtitle: '3v3 • Ödül Avı',
    badge: '3v3',
    icon: '⚔️',
    accent: '#0ea5e9',
    bg: 'linear-gradient(135deg,#0284c7,#1e3a8a)',
    goal: 'Süre dolmadan 25 indirmeye ulaş veya önde bitir!',
    teamBased: true,
    size: 6,
    dur: 120,
    target: 25,
    respawn: 3.0,
    bpm: 136
  },
  {
    id: 'son_yildiz',
    name: 'Son Yıldız',
    subtitle: '10 Kişi • Hesaplaşma',
    badge: 'SOLO',
    icon: '☠️',
    accent: '#22c55e',
    bg: 'linear-gradient(135deg,#16a34a,#14532d)',
    goal: 'Zehirli fırtınadan kaç, güç kutularını kır ve ayakta kalan son yıldız ol!',
    teamBased: false,
    size: 10,
    dur: 180,
    target: 1,
    respawn: 999,
    bpm: 122
  },
  {
    id: 'yuk_arabasi',
    name: 'Yük Arabası',
    subtitle: '3v3 • Enerji Vagonu',
    badge: '3v3',
    icon: '🚃',
    accent: '#f59e0b',
    bg: 'linear-gradient(135deg,#d97706,#78350f)',
    goal: 'Zypher Enerji Vagonunun yanında durup rakip üsse kadar it!',
    teamBased: true,
    size: 6,
    dur: 150,
    target: 100,
    respawn: 3.5,
    bpm: 132
  },
  {
    id: 'egitim_magarasi',
    name: 'Eğitim Mağarası',
    subtitle: 'Serbest Antrenman',
    badge: 'DENE',
    icon: '🎯',
    accent: '#a855f7',
    bg: 'linear-gradient(135deg,#9333ea,#4c1d95)',
    goal: 'Eğitim botlarıyla tüm savaşçıları (kilitliler dâhil) özgürce dene!',
    teamBased: true,
    size: 1,
    dur: 999,
    target: 999,
    respawn: 1.5,
    bpm: 112
  }
];

export function getModeById(id) {
  return MODES.find((m) => m.id === id) || MODES[0];
}
