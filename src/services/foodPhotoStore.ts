import type { FoodPhotoRecordMeta } from '../types/health';

export const FOOD_PHOTO_TTL_MS = 24 * 60 * 60 * 1000;
export const FOOD_PHOTOS_CHANGED_EVENT = 'vitallite:food-photos-changed';

const DB_NAME = 'vitallite_food_photos_v1';
const DB_VERSION = 1;
const STORE_NAME = 'photos';

interface StoredFoodPhotoEntry extends FoodPhotoRecordMeta {
  blob?: Blob;
  dataUrl?: string;
}

export type ActiveFoodPhotoItem = FoodPhotoRecordMeta & {
  previewUrl: string;
};

// 无 IndexedDB 环境（如 Node 单测或隐私受限浏览器）的无缝降级内存存储
const memoryStore = new Map<string, StoredFoodPhotoEntry>();

export function resetMemoryFoodPhotoStoreForTests(): void {
  memoryStore.clear();
}

function hasIndexedDb(): boolean {
  return typeof indexedDB !== 'undefined' && indexedDB !== null;
}

function emitPhotosChanged(): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new Event(FOOD_PHOTOS_CHANGED_EVENT));
  }
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const commaIdx = dataUrl.indexOf(',');
  if (commaIdx < 0) {
    return new Blob([], { type: 'image/jpeg' });
  }
  const header = dataUrl.slice(0, commaIdx);
  const body = dataUrl.slice(commaIdx + 1);
  const mimeMatch = /data:([^;]+)/i.exec(header);
  const mime = mimeMatch ? mimeMatch[1] : 'image/jpeg';
  const isBase64 = /;base64/i.test(header);

  if (!isBase64) {
    return new Blob([decodeURIComponent(body)], { type: mime });
  }

  let binary: string;
  if (typeof atob === 'function') {
    binary = atob(body);
  } else {
    binary = '';
  }

  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    if (typeof FileReader !== 'undefined') {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => reject(reader.error ?? new Error('READ_BLOB_FAILED'));
      reader.readAsDataURL(blob);
      return;
    }
    blob
      .arrayBuffer()
      .then((buf) => {
        const bytes = new Uint8Array(buf);
        let bin = '';
        for (let i = 0; i < bytes.length; i++) {
          bin += String.fromCharCode(bytes[i]);
        }
        const b64 = typeof btoa === 'function' ? btoa(bin) : '';
        resolve(`data:${blob.type || 'image/jpeg'};base64,${b64}`);
      })
      .catch(reject);
  });
}

let dbPromise: Promise<IDBDatabase> | null = null;

function openPhotoDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
          store.createIndex('expiresAtMs', 'expiresAtMs', { unique: false });
          store.createIndex('createdAtMs', 'createdAtMs', { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        dbPromise = null;
        reject(req.error ?? new Error('IDB_OPEN_FAILED'));
      };
    } catch (err) {
      dbPromise = null;
      reject(err);
    }
  });
  return dbPromise;
}

function stripToMeta(entry: StoredFoodPhotoEntry): FoodPhotoRecordMeta {
  const { blob: _b, dataUrl: _d, ...meta } = entry;
  void _b;
  void _d;
  return { ...meta };
}

function buildPreviewUrl(entry: StoredFoodPhotoEntry): string {
  if (
    entry.blob &&
    typeof URL !== 'undefined' &&
    typeof URL.createObjectURL === 'function'
  ) {
    try {
      return URL.createObjectURL(entry.blob);
    } catch {
      // fall through
    }
  }
  return entry.dataUrl ?? '';
}

export function revokeFoodPhotoPreviewUrls(urls: string[]): void {
  if (typeof URL === 'undefined' || typeof URL.revokeObjectURL !== 'function') return;
  for (const u of urls) {
    if (u && u.startsWith('blob:')) {
      try {
        URL.revokeObjectURL(u);
      } catch {
        // ignore
      }
    }
  }
}

export function formatPhotoRemainingLabel(expiresAtMs: number, nowMs = Date.now()): string {
  const remMs = Math.max(0, expiresAtMs - nowMs);
  if (remMs >= 60 * 60 * 1000) {
    return `${Math.max(1, Math.ceil(remMs / (60 * 60 * 1000)))}h`;
  }
  return `${Math.max(1, Math.ceil(remMs / (60 * 1000)))}m`;
}

async function readAllEntries(): Promise<StoredFoodPhotoEntry[]> {
  if (!hasIndexedDb()) {
    return Array.from(memoryStore.values());
  }
  try {
    const db = await openPhotoDb();
    return await new Promise<StoredFoodPhotoEntry[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as StoredFoodPhotoEntry[]) ?? []);
      req.onerror = () => reject(req.error ?? new Error('IDB_GET_ALL_FAILED'));
    });
  } catch {
    return Array.from(memoryStore.values());
  }
}

async function readEntryById(id: string): Promise<StoredFoodPhotoEntry | null> {
  if (!hasIndexedDb()) {
    return memoryStore.get(id) ?? null;
  }
  try {
    const db = await openPhotoDb();
    return await new Promise<StoredFoodPhotoEntry | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(id);
      req.onsuccess = () => resolve((req.result as StoredFoodPhotoEntry | undefined) ?? null);
      req.onerror = () => reject(req.error ?? new Error('IDB_GET_FAILED'));
    });
  } catch {
    return memoryStore.get(id) ?? null;
  }
}

async function putEntry(entry: StoredFoodPhotoEntry): Promise<void> {
  if (!hasIndexedDb()) {
    memoryStore.set(entry.id, entry);
    return;
  }
  try {
    const db = await openPhotoDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IDB_PUT_FAILED'));
      tx.onabort = () => reject(tx.error ?? new Error('IDB_PUT_ABORTED'));
    });
  } catch {
    memoryStore.set(entry.id, entry);
  }
}

async function removeEntryById(id: string): Promise<void> {
  if (!hasIndexedDb()) {
    memoryStore.delete(id);
    return;
  }
  try {
    const db = await openPhotoDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IDB_DELETE_FAILED'));
      tx.onabort = () => reject(tx.error ?? new Error('IDB_DELETE_ABORTED'));
    });
  } catch {
    memoryStore.delete(id);
  }
}

export async function purgeExpiredFoodPhotos(nowMs = Date.now()): Promise<number> {
  const entries = await readAllEntries();
  const expiredIds = entries
    .filter((item) => !Number.isFinite(item.expiresAtMs) || item.expiresAtMs <= nowMs)
    .map((item) => item.id);

  if (expiredIds.length === 0) return 0;

  if (!hasIndexedDb()) {
    for (const id of expiredIds) memoryStore.delete(id);
    emitPhotosChanged();
    return expiredIds.length;
  }

  try {
    const db = await openPhotoDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      for (const id of expiredIds) store.delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IDB_PURGE_FAILED'));
      tx.onabort = () => reject(tx.error ?? new Error('IDB_PURGE_ABORTED'));
    });
  } catch {
    for (const id of expiredIds) memoryStore.delete(id);
  }

  emitPhotosChanged();
  return expiredIds.length;
}

export async function saveFoodPhotoRecord(params: {
  dataUrl: string;
  meta: Omit<FoodPhotoRecordMeta, 'id' | 'createdAtMs' | 'expiresAtMs'>;
  nowMs?: number;
}): Promise<FoodPhotoRecordMeta> {
  const createdAtMs = params.nowMs ?? Date.now();
  const id = `photo-${createdAtMs}-${Math.random().toString(36).slice(2, 8)}`;
  const meta: FoodPhotoRecordMeta = {
    ...params.meta,
    id,
    createdAtMs,
    expiresAtMs: createdAtMs + FOOD_PHOTO_TTL_MS,
  };

  const entry: StoredFoodPhotoEntry = hasIndexedDb()
    ? { ...meta, blob: dataUrlToBlob(params.dataUrl) }
    : { ...meta, dataUrl: params.dataUrl };

  await putEntry(entry);
  await purgeExpiredFoodPhotos(createdAtMs);
  emitPhotosChanged();
  return meta;
}

export async function updateFoodPhotoRecord(
  id: string,
  patch: Partial<FoodPhotoRecordMeta>
): Promise<FoodPhotoRecordMeta | null> {
  const existing = await readEntryById(id);
  if (!existing) return null;
  const updated: StoredFoodPhotoEntry = {
    ...existing,
    ...patch,
    id: existing.id,
    createdAtMs: existing.createdAtMs,
    expiresAtMs: existing.expiresAtMs,
  };
  await putEntry(updated);
  emitPhotosChanged();
  return stripToMeta(updated);
}

export async function listActiveFoodPhotos(nowMs = Date.now()): Promise<ActiveFoodPhotoItem[]> {
  await purgeExpiredFoodPhotos(nowMs);
  const entries = await readAllEntries();
  return entries
    .filter((e) => e.expiresAtMs > nowMs)
    .sort((a, b) => b.createdAtMs - a.createdAtMs)
    .map((e) => ({
      ...stripToMeta(e),
      previewUrl: buildPreviewUrl(e),
    }));
}

export async function getFoodPhotoPreview(
  id: string,
  nowMs = Date.now()
): Promise<{ meta: FoodPhotoRecordMeta; previewUrl: string; dataUrl?: string } | null> {
  const entry = await readEntryById(id);
  if (!entry) return null;
  if (entry.expiresAtMs <= nowMs) {
    await removeEntryById(id);
    emitPhotosChanged();
    return null;
  }
  return {
    meta: stripToMeta(entry),
    previewUrl: buildPreviewUrl(entry),
    dataUrl: entry.dataUrl,
  };
}

export async function getFoodPhotoDataUrl(id: string, nowMs = Date.now()): Promise<string | null> {
  const entry = await readEntryById(id);
  if (!entry) return null;
  if (entry.expiresAtMs <= nowMs) {
    await removeEntryById(id);
    emitPhotosChanged();
    return null;
  }
  if (entry.dataUrl) return entry.dataUrl;
  if (entry.blob) {
    return await blobToDataUrl(entry.blob);
  }
  return null;
}

export async function deleteFoodPhotoRecord(id: string): Promise<void> {
  await removeEntryById(id);
  emitPhotosChanged();
}

export async function clearAllFoodPhotos(): Promise<void> {
  memoryStore.clear();
  if (!hasIndexedDb()) {
    emitPhotosChanged();
    return;
  }
  try {
    const db = await openPhotoDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IDB_CLEAR_FAILED'));
      tx.onabort = () => reject(tx.error ?? new Error('IDB_CLEAR_ABORTED'));
    });
  } catch {
    // ignore
  }
  emitPhotosChanged();
}
