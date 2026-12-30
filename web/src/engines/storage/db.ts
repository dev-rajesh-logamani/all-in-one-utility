import type { AppSettings, RecentItem, ThemeMode } from '../../types/app';

const SETTINGS_KEY = 'calmtools:settings:v1';
const THEME_KEY = 'calmtools:theme';
const DB_NAME = 'calmtools-db';
const DB_VERSION = 1;
const STORE_RECENTS = 'recents';

export const DEFAULT_SETTINGS: AppSettings = {
  theme: 'system',
  colorScheme: 'emerald',
  customAccent: '#0E694F',
  defaultAudioFormat: 'wav',
  defaultImageFormat: 'image/webp',
  defaultImageQuality: 0.88,
  autoSilenceTrim: true,
  favorites: ['audio-trim', 'voice-recorder', 'image-converter', 'archive-extractor'],
};

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    const theme = (localStorage.getItem(THEME_KEY) as ThemeMode | null) ?? 'system';
    if (!raw) return { ...DEFAULT_SETTINGS, theme };
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      theme: parsed.theme ?? theme,
      favorites: Array.isArray(parsed.favorites) ? parsed.favorites : DEFAULT_SETTINGS.favorites,
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    localStorage.setItem(THEME_KEY, settings.theme);
  } catch {
    // ignore storage quota errors
  }
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_RECENTS)) {
        const store = db.createObjectStore(STORE_RECENTS, { keyPath: 'id' });
        store.createIndex('createdAt', 'createdAt', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function listRecents(limit = 16): Promise<RecentItem[]> {
  try {
    const db = await openDB();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_RECENTS, 'readonly');
      const store = tx.objectStore(STORE_RECENTS);
      const req = store.getAll();
      req.onsuccess = () => {
        const items = (req.result as RecentItem[]).sort((a, b) => b.createdAt - a.createdAt);
        resolve(items.slice(0, limit));
      };
      req.onerror = () => reject(req.error);
    });
  } catch {
    return [];
  }
}

export async function addRecent(item: RecentItem): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_RECENTS, 'readwrite');
      tx.objectStore(STORE_RECENTS).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore if IDB unavailable
  }
}

export async function clearRecents(): Promise<void> {
  try {
    const db = await openDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_RECENTS, 'readwrite');
      tx.objectStore(STORE_RECENTS).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}
