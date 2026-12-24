import { useSyncExternalStore } from 'react';

const FREQ_STORAGE_KEY = 'vital_lite_ime_freq_v1';

interface FreqRecord {
  count: number;
  lastUsed: number;
}

type FreqMap = Record<string, FreqRecord>;

function readFreqMap(): FreqMap {
  try {
    const raw = localStorage.getItem(FREQ_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === 'object') {
      return parsed as FreqMap;
    }
    return {};
  } catch {
    return {};
  }
}

let freqMap: FreqMap = readFreqMap();
let freqVersion = 0;
const listeners = new Set<() => void>();

function notify() {
  freqVersion += 1;
  listeners.forEach((fn) => fn());
}

function persist() {
  try {
    localStorage.setItem(FREQ_STORAGE_KEY, JSON.stringify(freqMap));
  } catch {
    // 忽略隐私模式存储限制
  }
}

/**
 * 记录用户选中的候选字/词频率，用于动态将常用候选排到前面
 */
export function recordImeCandidateUsage(text: string): void {
  const clean = text.trim();
  if (!clean) return;
  const prev = freqMap[clean];
  freqMap = {
    ...freqMap,
    [clean]: {
      count: (prev?.count ?? 0) + 1,
      lastUsed: Date.now(),
    },
  };
  // 控制缓存规模，最多保留 400 个高频词条
  const keys = Object.keys(freqMap);
  if (keys.length > 400) {
    keys.sort((a, b) => (freqMap[b].count * 10 + freqMap[b].lastUsed / 1e11) - (freqMap[a].count * 10 + freqMap[a].lastUsed / 1e11));
    const trimmed: FreqMap = {};
    for (let i = 0; i < 320; i++) {
      trimmed[keys[i]] = freqMap[keys[i]];
    }
    freqMap = trimmed;
  }
  persist();
  notify();
}

export function getImeCandidateBoost(text: string): number {
  const rec = freqMap[text];
  if (!rec) return 0;
  // 频率权重 + 近期轻微加权
  return rec.count * 100 + Math.min(50, Math.floor((rec.lastUsed % 1e9) / 2e7));
}

export function getImeCacheCount(): number {
  return Object.keys(freqMap).length;
}

/**
 * 清除输入法词频缓存，恢复系统默认排序
 */
export function clearImeCandidateCache(): void {
  freqMap = {};
  try {
    localStorage.removeItem(FREQ_STORAGE_KEY);
  } catch {
    // ignore
  }
  notify();
}

export function exportImeCandidateCache(): Record<string, { count: number; lastUsed: number }> {
  const out: Record<string, { count: number; lastUsed: number }> = {};
  for (const [k, v] of Object.entries(freqMap)) {
    if (
      v &&
      typeof v.count === 'number' &&
      Number.isFinite(v.count) &&
      v.count > 0 &&
      typeof v.lastUsed === 'number' &&
      Number.isFinite(v.lastUsed)
    ) {
      out[k] = { count: Math.round(v.count), lastUsed: Math.round(v.lastUsed) };
    }
  }
  return out;
}

export function importImeCandidateCache(raw: unknown): void {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
  const next: FreqMap = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!k.trim() || !v || typeof v !== 'object') continue;
    const rec = v as Record<string, unknown>;
    if (
      typeof rec.count === 'number' &&
      Number.isFinite(rec.count) &&
      rec.count > 0 &&
      typeof rec.lastUsed === 'number' &&
      Number.isFinite(rec.lastUsed)
    ) {
      next[k] = { count: Math.round(rec.count), lastUsed: Math.round(rec.lastUsed) };
    }
  }
  freqMap = next;
  persist();
  notify();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useImeFreqVersion(): number {
  return useSyncExternalStore(
    subscribe,
    () => freqVersion,
    () => 0
  );
}
