import type { GhostFrame, ReplayFrame } from '@/lib/game/types';

const DB_NAME = 'nightline_vesper_media_v1';
const DB_VERSION = 1;
const STORE_GHOSTS = 'ghosts';
const STORE_REPLAYS = 'replays';

export interface StoredGhostRun {
  eventId: string;
  vehicleId: string;
  timeSec: number;
  score: number;
  savedAt: string;
  frames: GhostFrame[];
}

export interface StoredReplayClip {
  id: string;
  label: string;
  vehicleId: string;
  savedAt: string;
  frames: ReplayFrame[];
}

const memoryGhosts = new Map<string, StoredGhostRun>();
const memoryReplays = new Map<string, StoredReplayClip>();

function canUseIdb(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function openDb(): Promise<IDBDatabase | null> {
  if (!canUseIdb()) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_GHOSTS)) {
          db.createObjectStore(STORE_GHOSTS, { keyPath: 'eventId' });
        }
        if (!db.objectStoreNames.contains(STORE_REPLAYS)) {
          db.createObjectStore(STORE_REPLAYS, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveGhostRun(run: StoredGhostRun): Promise<void> {
  memoryGhosts.set(run.eventId, run);
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_GHOSTS, 'readwrite');
      tx.objectStore(STORE_GHOSTS).put(run);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function loadGhostRun(eventId: string): Promise<StoredGhostRun | null> {
  const mem = memoryGhosts.get(eventId);
  if (mem) return mem;
  const db = await openDb();
  if (!db) return null;
  return new Promise<StoredGhostRun | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_GHOSTS, 'readonly');
      const req = tx.objectStore(STORE_GHOSTS).get(eventId);
      req.onsuccess = () => {
        const val = (req.result as StoredGhostRun | undefined) ?? null;
        if (val) memoryGhosts.set(eventId, val);
        resolve(val);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function listGhostRuns(): Promise<StoredGhostRun[]> {
  const db = await openDb();
  if (!db) return Array.from(memoryGhosts.values());
  return new Promise<StoredGhostRun[]>((resolve) => {
    try {
      const tx = db.transaction(STORE_GHOSTS, 'readonly');
      const req = tx.objectStore(STORE_GHOSTS).getAll();
      req.onsuccess = () => {
        const items = Array.isArray(req.result) ? (req.result as StoredGhostRun[]) : [];
        for (const item of items) memoryGhosts.set(item.eventId, item);
        resolve(items);
      };
      req.onerror = () => resolve(Array.from(memoryGhosts.values()));
    } catch {
      resolve(Array.from(memoryGhosts.values()));
    }
  });
}

export async function deleteGhostRun(eventId: string): Promise<void> {
  memoryGhosts.delete(eventId);
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_GHOSTS, 'readwrite');
      tx.objectStore(STORE_GHOSTS).delete(eventId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function saveReplayClip(clip: StoredReplayClip): Promise<void> {
  memoryReplays.set(clip.id, clip);
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_REPLAYS, 'readwrite');
      tx.objectStore(STORE_REPLAYS).put(clip);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function listReplayClips(): Promise<StoredReplayClip[]> {
  const db = await openDb();
  if (!db) return Array.from(memoryReplays.values());
  return new Promise<StoredReplayClip[]>((resolve) => {
    try {
      const tx = db.transaction(STORE_REPLAYS, 'readonly');
      const req = tx.objectStore(STORE_REPLAYS).getAll();
      req.onsuccess = () => {
        const items = Array.isArray(req.result) ? (req.result as StoredReplayClip[]) : [];
        resolve(items);
      };
      req.onerror = () => resolve(Array.from(memoryReplays.values()));
    } catch {
      resolve(Array.from(memoryReplays.values()));
    }
  });
}
