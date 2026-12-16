import { getEffectiveFirebaseConfig, isFirebaseConfigured } from './firebaseConfig.js';

const FB_VER = '10.14.1';

function genRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

/**
 * Firebase Web SDK v10+ Modüler Servisi
 * - Anonim Authentication (şifresiz otomatik giriş)
 * - Firestore: Bulut profil kaydı + Global Liderlik Tablosu
 * - Realtime Database: 6 haneli oda lobisi + CANLI çok oyunculu maç senkronizasyonu
 */
export class FirebaseService {
  constructor() {
    this.app = null;
    this.auth = null;
    this.db = null;
    this.rtdb = null;
    this.user = null;
    this.status = 'offline'; // 'offline' | 'connecting' | 'online' | 'error'
    this.statusMessage = 'Bağlanılıyor...';
    this.mods = {};

    this.currentRoomCode = null;
    this.isRoomHost = false;
    this.roomData = null;

    this.roomUnsub = null;
    this.inputsUnsub = null;
    this.stateUnsub = null;
    this.resultUnsub = null;

    this.onStatusChange = null;
    this.onRoomChange = null;
    this.onMatchStartSignal = null;
    this.lastStartedAt = 0;
  }

  setStatus(status, message) {
    this.status = status;
    this.statusMessage = message;
    if (typeof this.onStatusChange === 'function') {
      this.onStatusChange(status, message);
    }
  }

  async init() {
    const cfg = getEffectiveFirebaseConfig();
    if (!isFirebaseConfigured(cfg)) {
      this.setStatus('offline', 'Çevrimdışı Mod — API Key yok');
      return false;
    }

    this.setStatus('connecting', 'Firebase bulutuna bağlanılıyor...');
    try {
      const [appMod, authMod, fsMod, dbMod] = await Promise.all([
        import(`https://www.gstatic.com/firebasejs/${FB_VER}/firebase-app.js`),
        import(`https://www.gstatic.com/firebasejs/${FB_VER}/firebase-auth.js`),
        import(`https://www.gstatic.com/firebasejs/${FB_VER}/firebase-firestore.js`),
        import(`https://www.gstatic.com/firebasejs/${FB_VER}/firebase-database.js`)
      ]);

      this.mods = { appMod, authMod, fsMod, dbMod };
      const existing = appMod.getApps();
      this.app = existing.length ? existing[0] : appMod.initializeApp(cfg);
      this.auth = authMod.getAuth(this.app);
      this.db = fsMod.getFirestore(this.app);
      if (cfg.databaseURL) {
        this.rtdb = dbMod.getDatabase(this.app);
      }

      const cred = await authMod.signInAnonymously(this.auth);
      this.user = cred.user;
      this.setStatus('online', `🟢 Çevrimiçi • ${cfg.projectId}`);
      return true;
    } catch (err) {
      console.warn('[Zypher Firebase] Bağlantı hatası:', err);
      const code = err?.code || '';
      if (code.includes('operation-not-allowed') || code.includes('configuration-not-found')) {
        this.setStatus('error', '⚠️ Firebase Authentication > Anonymous açılmalı!');
      } else {
        this.setStatus('error', 'Çevrimdışı (Ağ veya kural hatası)');
      }
      return false;
    }
  }

  isOnline() {
    return this.status === 'online' && Boolean(this.user);
  }

  getUid() {
    return this.user?.uid || null;
  }

  // ---- FIRESTORE CLOUD PROFILE & LEADERBOARD ----
  async syncCloudProfile(saveData) {
    if (!this.isOnline() || !this.db) return false;
    try {
      const { doc, setDoc } = this.mods.fsMod;
      const uid = this.user.uid;
      await setDoc(doc(this.db, 'users', uid), {
        profile: saveData.profile,
        currencies: saveData.currencies,
        trophies: saveData.trophies,
        brawlers: saveData.brawlers,
        stats: {
          totalWins: saveData.stats.totalWins,
          wins3v3: saveData.stats.wins3v3,
          winsSolo: saveData.stats.winsSolo,
          totalKills: saveData.stats.totalKills,
          totalDamage: saveData.stats.totalDamage,
          mvpCount: saveData.stats.mvpCount
        },
        syncedAt: Date.now()
      }, { merge: true });

      await setDoc(doc(this.db, 'leaderboard', uid), {
        uid,
        nick: saveData.profile.nick,
        avatarId: saveData.profile.avatarId,
        trophies: saveData.trophies.totalTrophies,
        wins: saveData.stats.totalWins,
        level: saveData.profile.level,
        updatedAt: Date.now()
      }, { merge: true });
      return true;
    } catch (err) {
      console.warn('[Zypher Firebase] Firestore eşitleme atlandı:', err?.message || err);
      return false;
    }
  }

  async fetchLeaderboard(localSave) {
    const localEntry = {
      uid: this.user?.uid || localSave.profile.uid,
      nick: localSave.profile.nick,
      avatarId: localSave.profile.avatarId,
      trophies: localSave.trophies.totalTrophies,
      wins: localSave.stats.totalWins,
      level: localSave.profile.level,
      isSelf: true
    };

    if (this.isOnline() && this.db) {
      try {
        const { collection, query, orderBy, limit, getDocs } = this.mods.fsMod;
        const q = query(collection(this.db, 'leaderboard'), orderBy('trophies', 'desc'), limit(25));
        const snap = await getDocs(q);
        const rows = [];
        snap.forEach((d) => {
          const v = d.data();
          rows.push({ ...v, isSelf: v.uid === localEntry.uid });
        });
        if (!rows.some((r) => r.isSelf)) rows.push(localEntry);
        rows.sort((a, b) => b.trophies - a.trophies);
        return { source: 'firebase', rows };
      } catch (err) {
        console.warn('[Zypher Firebase] Liderlik alınamadı:', err?.message || err);
      }
    }

    const rivals = [
      { nick: 'ZypherKral', avatarId: 'crown', trophies: 4820, wins: 312, level: 42 },
      { nick: 'NovaAvcı',   avatarId: 'star',  trophies: 3490, wins: 224, level: 34 },
      { nick: 'MinaPro',    avatarId: 'orb',   trophies: 2610, wins: 178, level: 27 },
      { nick: 'KaptanX',    avatarId: 'duck',  trophies: 1840, wins: 132, level: 21 },
      { nick: 'AlevFeri',   avatarId: 'fire',  trophies: 1290, wins: 94,  level: 16 },
      { nick: 'RoboCıvata', avatarId: 'robot', trophies: 820,  wins: 61,  level: 12 },
      { nick: 'YıldızTık',  avatarId: 'shield',trophies: 410,  wins: 34,  level: 8 },
      { nick: 'GölgeZıp',   avatarId: 'bolt',  trophies: 165,  wins: 16,  level: 5 }
    ];
    const rows = [...rivals, localEntry].sort((a, b) => b.trophies - a.trophies);
    return { source: 'offline', rows };
  }

  // ---- REALTIME DATABASE: ROOM LOBBY ----
  async createRoom(playerInfo, config) {
    if (!this.isOnline() || !this.rtdb) {
      return { ok: false, error: 'Firebase bağlantısı hazır değil. İnternetini ve Authentication > Anonymous ayarını kontrol et.' };
    }

    this.leaveRoom();
    const code = genRoomCode();
    const uid = this.user.uid;
    const roomObj = {
      code,
      hostUid: uid,
      modeId: config.modeId,
      mapId: config.mapId,
      difficulty: config.difficulty,
      createdAt: Date.now(),
      match: { active: false, startedAt: 0 },
      players: {
        [uid]: {
          uid,
          nick: playerInfo.nick,
          brawlerId: playerInfo.brawlerId,
          powerLevel: playerInfo.powerLevel || 1,
          starPower: Boolean(playerInfo.starPower),
          trophies: playerInfo.trophies || 0,
          team: 0,
          ready: true,
          isHost: true
        }
      }
    };

    try {
      const { ref, set, onDisconnect } = this.mods.dbMod;
      const rRef = ref(this.rtdb, `rooms/${code}`);
      await set(rRef, roomObj);
      onDisconnect(rRef).remove();

      this.currentRoomCode = code;
      this.isRoomHost = true;
      this.lastStartedAt = 0;
      this.subscribeToRoom(code);
      return { ok: true, code, room: roomObj };
    } catch (err) {
      console.warn('[Zypher RTDB] Oda kurma hatası:', err);
      return { ok: false, error: 'Oda kurulamadı! Realtime Database test kurallarını kontrol et.' };
    }
  }

  async joinRoom(rawCode, playerInfo) {
    const code = String(rawCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (code.length < 4) return { ok: false, error: '6 haneli oda kodunu gir.' };
    if (!this.isOnline() || !this.rtdb) {
      return { ok: false, error: 'Firebase bağlantısı kurulamadı. İnternetini kontrol et.' };
    }

    try {
      const { ref, get, update, onDisconnect } = this.mods.dbMod;
      const rRef = ref(this.rtdb, `rooms/${code}`);
      const snap = await get(rRef);
      if (!snap.exists()) return { ok: false, error: `"${code}" kodlu oda bulunamadı!` };
      const existing = snap.val();
      const players = existing.players || {};
      if (Object.keys(players).length >= 10) return { ok: false, error: 'Oda dolu! (Max 10 oyuncu)' };

      let t0 = 0, t1 = 0;
      Object.values(players).forEach((p) => { if (p.team === 0) t0++; else t1++; });

      this.leaveRoom();
      const uid = this.user.uid;
      const pRef = ref(this.rtdb, `rooms/${code}/players/${uid}`);
      await update(pRef, {
        uid,
        nick: playerInfo.nick,
        brawlerId: playerInfo.brawlerId,
        powerLevel: playerInfo.powerLevel || 1,
        starPower: Boolean(playerInfo.starPower),
        trophies: playerInfo.trophies || 0,
        team: t0 <= t1 ? 0 : 1,
        ready: true,
        isHost: false
      });
      onDisconnect(pRef).remove();

      this.currentRoomCode = code;
      this.isRoomHost = (existing.hostUid === uid);
      this.lastStartedAt = existing.match?.startedAt || 0;
      this.subscribeToRoom(code);
      return { ok: true, code, room: existing };
    } catch (err) {
      console.warn('[Zypher RTDB] Odaya katılma hatası:', err);
      return { ok: false, error: 'Odaya katılınamadı: ' + (err?.message || 'Ağ hatası') };
    }
  }

  subscribeToRoom(code) {
    if (this.roomUnsub) { try { this.roomUnsub(); } catch (e) {} this.roomUnsub = null; }
    const { ref, onValue } = this.mods.dbMod;
    const rRef = ref(this.rtdb, `rooms/${code}`);
    this.roomUnsub = onValue(rRef, (snap) => {
      if (!snap.exists()) {
        // Room closed by host
        this.roomData = null;
        this.currentRoomCode = null;
        this.isRoomHost = false;
        this.stopLiveMatchListeners();
        if (this.onRoomChange) this.onRoomChange(null, 'Oda sahibi odadan ayrıldı.');
        return;
      }
      const val = snap.val();
      this.roomData = val;
      this.isRoomHost = (val.hostUid === this.user?.uid);
      if (this.onRoomChange) this.onRoomChange(val, null);

      // Trigger match start automatically on clients when host starts match!
      const m = val.match;
      if (m && m.active && m.startedAt && m.startedAt !== this.lastStartedAt) {
        this.lastStartedAt = m.startedAt;
        if (!this.isRoomHost && this.onMatchStartSignal) {
          this.onMatchStartSignal(m);
        }
      }
    });
  }

  async updateRoomConfig(patch) {
    if (!this.currentRoomCode || !this.isRoomHost || !this.rtdb) return;
    try {
      const { ref, update } = this.mods.dbMod;
      await update(ref(this.rtdb, `rooms/${this.currentRoomCode}`), patch);
    } catch (e) {}
  }

  async updateMyRoomPlayer(patch) {
    if (!this.currentRoomCode || !this.user || !this.rtdb) return;
    try {
      const { ref, update } = this.mods.dbMod;
      await update(ref(this.rtdb, `rooms/${this.currentRoomCode}/players/${this.user.uid}`), patch);
    } catch (e) {}
  }

  async toggleRoomPlayerTeam(targetUid) {
    if (!this.currentRoomCode || !this.isRoomHost || !this.roomData?.players?.[targetUid]) return;
    const cur = this.roomData.players[targetUid].team || 0;
    try {
      const { ref, update } = this.mods.dbMod;
      await update(ref(this.rtdb, `rooms/${this.currentRoomCode}/players/${targetUid}`), { team: cur === 0 ? 1 : 0 });
    } catch (e) {}
  }

  // ---- REALTIME DATABASE: LIVE MATCH SYNC ----
  async broadcastMatchStart(matchConfig) {
    if (!this.currentRoomCode || !this.isRoomHost || !this.rtdb) return false;
    const { ref, set } = this.mods.dbMod;
    const startedAt = Date.now();
    this.lastStartedAt = startedAt;
    try {
      // Clear previous live state & inputs cleanly
      await set(ref(this.rtdb, `rooms/${this.currentRoomCode}/live`), {
        inputs: {},
        state: null,
        result: null
      });
      await set(ref(this.rtdb, `rooms/${this.currentRoomCode}/match`), {
        ...matchConfig,
        active: true,
        startedAt
      });
      return true;
    } catch (err) {
      console.warn('[Zypher RTDB] Maç başlatma yayın hatası:', err);
      return false;
    }
  }

  async publishLiveState(snapshot) {
    if (!this.currentRoomCode || !this.isRoomHost || !this.rtdb) return;
    try {
      const { ref, set } = this.mods.dbMod;
      await set(ref(this.rtdb, `rooms/${this.currentRoomCode}/live/state`), snapshot);
    } catch (e) {}
  }

  async publishMatchResult(resultPayload) {
    if (!this.currentRoomCode || !this.isRoomHost || !this.rtdb) return;
    try {
      const { ref, set, update } = this.mods.dbMod;
      await set(ref(this.rtdb, `rooms/${this.currentRoomCode}/live/result`), resultPayload);
      await update(ref(this.rtdb, `rooms/${this.currentRoomCode}/match`), { active: false });
    } catch (e) {}
  }

  async sendClientInput(inputPayload) {
    if (!this.currentRoomCode || this.isRoomHost || !this.rtdb || !this.user) return;
    try {
      const { ref, set } = this.mods.dbMod;
      await set(ref(this.rtdb, `rooms/${this.currentRoomCode}/live/inputs/${this.user.uid}`), inputPayload);
    } catch (e) {}
  }

  subscribeLiveInputs(callback) {
    if (this.inputsUnsub) { try { this.inputsUnsub(); } catch (e) {} this.inputsUnsub = null; }
    if (!this.currentRoomCode || !this.rtdb) return;
    const { ref, onValue } = this.mods.dbMod;
    this.inputsUnsub = onValue(ref(this.rtdb, `rooms/${this.currentRoomCode}/live/inputs`), (snap) => {
      callback(snap.exists() ? snap.val() : {});
    });
  }

  subscribeLiveState(onState, onResult) {
    this.stopLiveMatchListeners();
    if (!this.currentRoomCode || !this.rtdb) return;
    const { ref, onValue } = this.mods.dbMod;
    this.stateUnsub = onValue(ref(this.rtdb, `rooms/${this.currentRoomCode}/live/state`), (snap) => {
      if (snap.exists() && onState) onState(snap.val());
    });
    this.resultUnsub = onValue(ref(this.rtdb, `rooms/${this.currentRoomCode}/live/result`), (snap) => {
      if (snap.exists() && onResult) onResult(snap.val());
    });
  }

  stopLiveMatchListeners() {
    if (this.inputsUnsub) { try { this.inputsUnsub(); } catch (e) {} this.inputsUnsub = null; }
    if (this.stateUnsub)  { try { this.stateUnsub();  } catch (e) {} this.stateUnsub = null; }
    if (this.resultUnsub) { try { this.resultUnsub(); } catch (e) {} this.resultUnsub = null; }
  }

  leaveRoom() {
    this.stopLiveMatchListeners();
    if (this.roomUnsub) {
      try { this.roomUnsub(); } catch (e) {}
      this.roomUnsub = null;
    }
    if (this.currentRoomCode && this.rtdb && this.user) {
      try {
        const { ref, remove } = this.mods.dbMod;
        if (this.isRoomHost) {
          remove(ref(this.rtdb, `rooms/${this.currentRoomCode}`));
        } else {
          remove(ref(this.rtdb, `rooms/${this.currentRoomCode}/players/${this.user.uid}`));
        }
      } catch (e) {}
    }
    this.currentRoomCode = null;
    this.isRoomHost = false;
    this.roomData = null;
    if (this.onRoomChange) this.onRoomChange(null, null);
  }
}
