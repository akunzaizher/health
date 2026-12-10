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

const STORAGE_KEY = 'vital_lite_keyboard_prefs_v2';
const LEGACY_STORAGE_KEY_V1 = 'vital_lite_keyboard_prefs_v1';

/**
 * 新版 100% 默认尺寸基准：
 * - 键盘大小 100% 对应旧版 125%
 * - 键位大小 100% 对应旧版 105%
 */
export const KEYBOARD_SCALE_BASE_FACTOR = 1.25;
export const KEY_SCALE_BASE_FACTOR = 1.05;

export const DEFAULT_KEYBOARD_PREFS: KeyboardSizePrefs = {
  keyboardScale: 100,
  keyScale: 100,
  lastMode: 'qwerty',
};

export function getEffectiveKeyboardScaleFactor(keyboardScalePct: number): number {
  return (clampScale(keyboardScalePct) / 100) * KEYBOARD_SCALE_BASE_FACTOR;
}

export function getEffectiveKeyScaleFactor(keyScalePct: number): number {
  return (clampScale(keyScalePct) / 100) * KEY_SCALE_BASE_FACTOR;
}

function clampScale(n: number): number {
  if (!Number.isFinite(n)) return 100;
  return Math.max(80, Math.min(125, Math.round(n)));
}

function snapStep5(n: number): number {
  return clampScale(Math.round(n / 5) * 5);
}

function normalizeMode(_m: unknown): PersistentImeMode {
  return 'qwerty';
}

function readStored(): KeyboardSizePrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<KeyboardSizePrefs>;
      return {
        keyboardScale: clampScale(parsed.keyboardScale ?? 100),
        keyScale: clampScale(parsed.keyScale ?? 100),
        lastMode: normalizeMode(parsed.lastMode),
      };
    }

    // 兼容旧版 v1 存储：将用户先前手调的旧比例平滑折算到新 100%（旧 125% / 105%）基准
    const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY_V1);
    if (legacyRaw) {
      const parsed = JSON.parse(legacyRaw) as Partial<KeyboardSizePrefs>;
      const oldKb = clampScale(parsed.keyboardScale ?? 100);
      const oldKy = clampScale(parsed.keyScale ?? 100);
      const migrated: KeyboardSizePrefs =
        oldKb === 100 && oldKy === 100
          ? DEFAULT_KEYBOARD_PREFS
          : {
              keyboardScale: snapStep5(oldKb / KEYBOARD_SCALE_BASE_FACTOR),
              keyScale: snapStep5(oldKy / KEY_SCALE_BASE_FACTOR),
              lastMode: normalizeMode(parsed.lastMode),
            };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(migrated));
      return migrated;
    }

    return DEFAULT_KEYBOARD_PREFS;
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
