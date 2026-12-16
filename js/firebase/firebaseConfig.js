/**
 * ZYPHER STARS — Firebase Web SDK (v10+ Modular) Yapılandırması
 * Proje: zypher-stars-web (Realtime Database + Firestore + Anonim Auth)
 */
export const FIREBASE_CONFIG = {
  apiKey: "AIzaSyBbcBzUVrNyYbmwksTG_TDDSJUsskWULHg",
  authDomain: "zypher-stars-web.firebaseapp.com",
  databaseURL: "https://zypher-stars-web-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "zypher-stars-web",
  storageBucket: "zypher-stars-web.firebasestorage.app",
  messagingSenderId: "1067079045162",
  appId: "1:1067079045162:web:000be3a517d3d190327353",
  measurementId: "G-63ZPQDZFPX"
};

const OVERRIDE_KEY = 'zypher_stars_firebase_override_v1';

export function getEffectiveFirebaseConfig() {
  try {
    const raw = localStorage.getItem(OVERRIDE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.apiKey && parsed.projectId) {
        return { ...FIREBASE_CONFIG, ...parsed };
      }
    }
  } catch (e) {}
  return { ...FIREBASE_CONFIG };
}

export function saveFirebaseConfigOverride(cfg) {
  try {
    if (!cfg || !cfg.apiKey) {
      localStorage.removeItem(OVERRIDE_KEY);
    } else {
      localStorage.setItem(OVERRIDE_KEY, JSON.stringify(cfg));
    }
  } catch (e) {}
}

export function isFirebaseConfigured(cfg = getEffectiveFirebaseConfig()) {
  return Boolean(cfg && cfg.apiKey && cfg.apiKey.trim().length > 8 && cfg.projectId && cfg.projectId.trim().length > 2);
}
