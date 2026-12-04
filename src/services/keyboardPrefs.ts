import { useSyncExternalStore } from 'react';

export type PersistentImeMode = 'qwerty';

export interface KeyboardSizePrefs {
  /** 键盘整体大小缩放百分比：80 – 125（默认 100） */
  keyboardScale: number;
  /** 单个键位大小缩放百分比：80 – 125（默认 100） */
  keyScale: number;
  /** 仅保留全键拼音模式 */
  lastMode: PersistentImeMode;
}

const STORAGE_KEY = 'vital_lite_keyboard_prefs_v1';

export const DEFAULT_KEYBOARD_PREFS: KeyboardSizePrefs = {
  keyboardScale: 100,
  keyScale: 100,
  lastMode: 'qwerty',
};

function clampScale(n: number): number {
  if (!Number.isFinite(n)) return 100;
  return Math.max(80, Math.min(125, Math.round(n)));
}

function normalizeMode(_m: unknown): PersistentImeMode {
  return 'qwerty';
}

function readStored(): KeyboardSizePrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_KEYBOARD_PREFS;
    const parsed = JSON.parse(raw) as Partial<KeyboardSizePrefs>;
    return {
      keyboardScale: clampScale(parsed.keyboardScale ?? 100),
      keyScale: clampScale(parsed.keyScale ?? 100),
      lastMode: normalizeMode(parsed.lastMode),
    };
  } catch {
    return DEFAULT_KEYBOARD_PREFS;
  }
}

let currentPrefs: KeyboardSizePrefs = readStored();
const listeners = new Set<() => void>();

export function getKeyboardPrefs(): KeyboardSizePrefs {
  return currentPrefs;
}

export function setKeyboardPrefs(patch: Partial<KeyboardSizePrefs>): void {
  const next: KeyboardSizePrefs = {
    keyboardScale:
      patch.keyboardScale !== undefined
        ? clampScale(patch.keyboardScale)
        : currentPrefs.keyboardScale,
    keyScale:
      patch.keyScale !== undefined ? clampScale(patch.keyScale) : currentPrefs.keyScale,
    lastMode:
      patch.lastMode !== undefined ? normalizeMode(patch.lastMode) : currentPrefs.lastMode,
  };
  if (
    next.keyboardScale === currentPrefs.keyboardScale &&
    next.keyScale === currentPrefs.keyScale &&
    next.lastMode === currentPrefs.lastMode
  ) {
    return;
  }
  currentPrefs = next;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(currentPrefs));
  } catch {
    // 忽略隐私模式存储限制
  }
  listeners.forEach((fn) => fn());
}

export function resetKeyboardPrefs(): void {
  setKeyboardPrefs({ keyboardScale: 100, keyScale: 100 });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useKeyboardPrefs(): KeyboardSizePrefs {
  return useSyncExternalStore(subscribe, getKeyboardPrefs, () => DEFAULT_KEYBOARD_PREFS);
}
