import type { DevNote, RepoMeta } from '../types/cockpit';

const DB_NAME = 'repo-cockpit-db';
const DB_VERSION = 2;
const REPOS_STORE = 'repos';
const META_STORE = 'meta';
const DEV_NOTES_STORE = 'devNotes';

export interface CachedSyncMeta {
  lastSyncedAt: string | null;
  rateLimitRemaining: number | null;
  rateLimitTotal: number | null;
}

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(REPOS_STORE)) {
        db.createObjectStore(REPOS_STORE, { keyPath: 'fullName' });
      }
      if (!db.objectStoreNames.contains(META_STORE)) {
        db.createObjectStore(META_STORE);
      }
      if (!db.objectStoreNames.contains(DEV_NOTES_STORE)) {
        db.createObjectStore(DEV_NOTES_STORE, { keyPath: 'fullName' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('IndexedDB 열기에 실패했습니다.'));
  });
}

export async function getAllCachedRepos(): Promise<RepoMeta[]> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(REPOS_STORE, 'readonly');
    const store = tx.objectStore(REPOS_STORE);
    const req = store.getAll();
    req.onsuccess = () => resolve((req.result as RepoMeta[]) ?? []);
    req.onerror = () => reject(req.error);
  });
}

export async function saveCachedRepos(repos: RepoMeta[]): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(REPOS_STORE, 'readwrite');
    const store = tx.objectStore(REPOS_STORE);
    store.clear();
    for (const repo of repos) {
      store.put(repo);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function upsertCachedRepo(repo: RepoMeta): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(REPOS_STORE, 'readwrite');
    tx.objectStore(REPOS_STORE).put(repo);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getCachedSyncMeta(): Promise<CachedSyncMeta> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(META_STORE, 'readonly');
    const req = tx.objectStore(META_STORE).get('syncMeta');
    req.onsuccess = () => {
      resolve(
        (req.result as CachedSyncMeta | undefined) ?? {
          lastSyncedAt: null,
          rateLimitRemaining: null,
          rateLimitTotal: null,
        },
      );
    };
    req.onerror = () => reject(req.error);
  });
}

export async function saveCachedSyncMeta(meta: CachedSyncMeta): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(META_STORE, 'readwrite');
    tx.objectStore(META_STORE).put(meta, 'syncMeta');
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function getAllDevNotes(): Promise<Record<string, DevNote>> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DEV_NOTES_STORE, 'readonly');
    const req = tx.objectStore(DEV_NOTES_STORE).getAll();
    req.onsuccess = () => {
      const map: Record<string, DevNote> = {};
      for (const note of (req.result as DevNote[]) ?? []) {
        if (note && typeof note.fullName === 'string') {
          map[note.fullName] = note;
        }
      }
      resolve(map);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function saveDevNote(note: DevNote): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DEV_NOTES_STORE, 'readwrite');
    if (note.content.trim() === '') {
      tx.objectStore(DEV_NOTES_STORE).delete(note.fullName);
    } else {
      tx.objectStore(DEV_NOTES_STORE).put(note);
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function clearAllCachedData(): Promise<void> {
  const db = await openDatabase();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([REPOS_STORE, META_STORE, DEV_NOTES_STORE], 'readwrite');
    tx.objectStore(REPOS_STORE).clear();
    tx.objectStore(META_STORE).clear();
    tx.objectStore(DEV_NOTES_STORE).clear();
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}
