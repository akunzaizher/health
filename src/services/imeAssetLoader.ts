import { useEffect, useState } from 'react';

export interface LoadedPinyinDict {
  chars: Record<string, string>;
  phrases: Record<string, string>;
  /** 拼音首字母简拼索引（如 dbq -> ['对不起', ...], sm -> ['什么', ...]），懒加载后一次建成 */
  initialsIndex: Map<string, string[]>;
  /** 全拼+简拼混输索引（如 biang -> ['变革','变更',...], gansm -> ['干什么'], malat -> ['麻辣烫']） */
  hybridIndex: Map<string, string[]>;
  /** 按前 2 字母分桶的词条列表，用于毫秒级未说完词语前缀补全（如 xihong -> 西红柿，duibu -> 对不起） */
  prefix2Index: Map<string, Array<[string, string]>>;
  /** 9 键数字串 -> 拼音短语键列表（如 '6252' -> ['mala', ...]） */
  t9PhraseIndex: Map<string, string[]>;
  /** 全部合法标准音节集合（含全部 417 音节） */
  validSyllables: Set<string>;
  /** 48,000 现代词条集合（供手写连笔双字词联想校验） */
  wordSet: Set<string>;
  /** 首字 -> 常见续字集合（供手写连笔上下文深度联想） */
  bigramNextMap: Map<string, string[]>;
}

const CHAR_TO_T9: Record<string, string> = {
  a: '2', b: '2', c: '2',
  d: '3', e: '3', f: '3',
  g: '4', h: '4', i: '4',
  j: '5', k: '5', l: '5',
  m: '6', n: '6', o: '6',
  p: '7', q: '7', r: '7', s: '7',
  t: '8', u: '8', v: '8',
  w: '9', x: '9', y: '9', z: '9',
};

function pyToT9(py: string): string {
  let out = '';
  for (let i = 0; i < py.length; i++) {
    const d = CHAR_TO_T9[py[i]];
    if (d) out += d;
  }
  return out;
}

let cachedPinyinDict: LoadedPinyinDict | null = null;
let pinyinLoadPromise: Promise<LoadedPinyinDict | null> | null = null;
const pinyinListeners = new Set<() => void>();

function notifyPinyinListeners() {
  for (const fn of pinyinListeners) fn();
}

export function getLoadedPinyinDict(): LoadedPinyinDict | null {
  return cachedPinyinDict;
}

/** 供本地/单测直接注入离线字典 JSON（浏览器端由 ensurePinyinDictLoaded 自动 fetch） */
export function setLoadedPinyinDictFromRaw(raw: {
  chars: Record<string, string>;
  phrases: Record<string, string>;
}): LoadedPinyinDict {
  cachedPinyinDict = buildDerivedIndexes(raw.chars || {}, raw.phrases || {});
  notifyPinyinListeners();
  return cachedPinyinDict;
}

function pushUniqueCapped(map: Map<string, string[]>, key: string, words: string[], cap: number) {
  let bucket = map.get(key);
  if (!bucket) {
    bucket = [];
    map.set(key, bucket);
  }
  if (bucket.length >= cap) return;
  for (let i = 0; i < words.length && bucket.length < cap; i++) {
    const w = words[i];
    if (!bucket.includes(w)) bucket.push(w);
  }
}

function buildDerivedIndexes(
  chars: Record<string, string>,
  phrases: Record<string, string>
): LoadedPinyinDict {
  const validSyllables = new Set<string>(Object.keys(chars));
  const initialsIndex = new Map<string, string[]>();
  const hybridIndex = new Map<string, string[]>();
  const prefix2Index = new Map<string, Array<[string, string]>>();
  const t9PhraseIndex = new Map<string, string[]>();
  const wordSet = new Set<string>();
  const bigramNextMap = new Map<string, string[]>();

  // 切分器：最大正向匹配把 48,000 个词库拼音键切分成音节序列
  const splitToSyllables = (pyKey: string): string[] => {
    let idx = 0;
    const syls: string[] = [];
    while (idx < pyKey.length) {
      let matched = '';
      const maxLen = Math.min(6, pyKey.length - idx);
      for (let len = maxLen; len >= 1; len--) {
        const sub = pyKey.slice(idx, idx + len);
        if (validSyllables.has(sub)) {
          matched = sub;
          break;
        }
      }
      if (!matched) {
        syls.push(pyKey[idx]);
        idx += 1;
      } else {
        syls.push(matched);
        idx += matched.length;
      }
    }
    return syls;
  };

  for (const [pyKey, wordsStr] of Object.entries(phrases)) {
    const words = wordsStr.split(' ');
    if (words.length === 0) continue;

    // 收集双字/多字词条及首字续字关联（供手写连笔上下文词组深度猜测）
    for (let wi = 0; wi < words.length; wi++) {
      const w = words[wi];
      wordSet.add(w);
      if (w.length >= 2) {
        for (let ci = 0; ci < w.length - 1; ci++) {
          const prevC = w[ci];
          const nextC = w[ci + 1];
          let nextArr = bigramNextMap.get(prevC);
          if (!nextArr) {
            nextArr = [];
            bigramNextMap.set(prevC, nextArr);
          }
          if (nextArr.length < 48 && !nextArr.includes(nextC)) {
            nextArr.push(nextC);
          }
        }
      }
    }

    // 2 字母前缀分桶（仅保留词频最高的前 2 个词，兼顾未说完补全召回率与检索速度）
    if (pyKey.length >= 3) {
      const p2 = pyKey.slice(0, 2);
      let pBucket = prefix2Index.get(p2);
      if (!pBucket) {
        pBucket = [];
        prefix2Index.set(p2, pBucket);
      }
      pBucket.push([pyKey, words.slice(0, 2).join(' ')]);
    }

    // T9 数字键映射
    const t9 = pyToT9(pyKey);
    if (t9.length >= 2) {
      let arr = t9PhraseIndex.get(t9);
      if (!arr) {
        arr = [];
        t9PhraseIndex.set(t9, arr);
      }
      if (arr.length < 16) arr.push(pyKey);
    }

    const syls = splitToSyllables(pyKey);
    const inits = syls.map((s) => s[0] ?? '').join('');

    // 简拼首字母映射（如 dbq -> 对不起，nh -> 你好，ml -> 麻辣，sm -> 什么，xlh -> 西兰花）
    if (inits.length >= 2 && inits.length <= 5) {
      pushUniqueCapped(initialsIndex, inits, words, 28);
    }

    // 全拼+首字母混输索引（如 biang -> 变革/变更，gansm -> 干什么，malat -> 麻辣烫，fyu -> 鲱鱼）
    const topWords = words.slice(0, 4);
    if (syls.length === 2) {
      const [s0, s1] = syls;
      if (s0.length >= 2 && s1.length >= 1) {
        pushUniqueCapped(hybridIndex, s0 + s1[0], topWords, 20);
      }
      if (s0.length >= 1 && s1.length >= 2) {
        pushUniqueCapped(hybridIndex, s0[0] + s1, topWords, 14);
      }
    } else if (syls.length === 3) {
      const [s0, s1, s2] = syls;
      pushUniqueCapped(hybridIndex, s0 + s1[0] + s2[0], topWords, 16);
      pushUniqueCapped(hybridIndex, s0 + s1 + s2[0], topWords, 14);
      pushUniqueCapped(hybridIndex, s0[0] + s1[0] + s2, topWords, 10);
    } else if (syls.length === 4) {
      const [s0, s1, s2, s3] = syls;
      pushUniqueCapped(hybridIndex, s0 + s1 + s2 + s3[0], topWords, 10);
      pushUniqueCapped(hybridIndex, s0 + s1 + s2[0] + s3[0], topWords, 10);
    }
  }

  return {
    chars,
    phrases,
    initialsIndex,
    hybridIndex,
    prefix2Index,
    t9PhraseIndex,
    validSyllables,
    wordSet,
    bigramNextMap,
  };
}

export function ensurePinyinDictLoaded(): Promise<LoadedPinyinDict | null> {
  if (cachedPinyinDict) return Promise.resolve(cachedPinyinDict);
  if (pinyinLoadPromise) return pinyinLoadPromise;
  if (typeof fetch === 'undefined') return Promise.resolve(null);

  pinyinLoadPromise = fetch('/ime/pinyin-dict.json')
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json() as Promise<{ chars: Record<string, string>; phrases: Record<string, string> }>;
    })
    .then((raw) => {
      cachedPinyinDict = buildDerivedIndexes(raw.chars || {}, raw.phrases || {});
      notifyPinyinListeners();
      return cachedPinyinDict;
    })
    .catch(() => {
      pinyinLoadPromise = null;
      return null;
    });

  return pinyinLoadPromise;
}

export function usePinyinDictVersion(): number {
  const [ver, setVer] = useState(() => (cachedPinyinDict ? 1 : 0));
  useEffect(() => {
    if (cachedPinyinDict) {
      setVer(1);
      return;
    }
    const cb = () => setVer((v) => v + 1);
    pinyinListeners.add(cb);
    void ensurePinyinDictLoaded();
    return () => {
      pinyinListeners.delete(cb);
    };
  }, []);
  return ver;
}

/* ==================== 离线手写笔画模型懒加载 ==================== */

export interface LoadedHandwritingModel {
  chars: string[];
  strokeCounts: Uint8Array;
  effStrokeCounts: Uint8Array;
  aspectBytes: Uint8Array;
  freqBytes: Uint8Array;
  /** 256 维 8×8×4 功率归一化方向墨迹特征（4-bit 量化已解包至 0..15） */
  features: Uint8Array;
  /** 每个模板 256 维向量的 L2 范数 */
  norms: Float32Array;
  /** 64 维 4×4×4 粗尺度金字塔 L2 单位向量（抗连笔偏移与快速全库初筛） */
  coarseFeatures: Float32Array;
  /** 64 维 8×8 方向无关空间墨迹密度 L2 单位向量（抗草书/连笔角度偏差） */
  spatialFeatures: Float32Array;
}

const HW_GRID = 8;
const HW_DIRS = 4;
const FEAT_DIM = HW_GRID * HW_GRID * HW_DIRS; // 256
const COARSE_DIM = 4 * 4 * HW_DIRS; // 64
const SPATIAL_DIM = HW_GRID * HW_GRID; // 64
const PACKED_BYTES = FEAT_DIM / 2; // 128
const REC_SIZE = 4 + PACKED_BYTES; // 132

let cachedHwModel: LoadedHandwritingModel | null = null;
let hwLoadPromise: Promise<LoadedHandwritingModel | null> | null = null;
const hwListeners = new Set<() => void>();

function notifyHwListeners() {
  for (const fn of hwListeners) fn();
}

export function getLoadedHandwritingModel(): LoadedHandwritingModel | null {
  return cachedHwModel;
}

export function setLoadedHandwritingModelFromBuffer(buf: ArrayBuffer): LoadedHandwritingModel {
  cachedHwModel = parseHandwritingModelBuffer(buf);
  notifyHwListeners();
  return cachedHwModel;
}

export function parseHandwritingModelBuffer(buf: ArrayBuffer): LoadedHandwritingModel {
  const view = new DataView(buf);
  const bytes = new Uint8Array(buf);
  const magic = String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]);
  if (magic !== 'HW02') {
    throw new Error(`Unsupported handwriting model header: ${magic}`);
  }
  const count = view.getUint16(4, true);
  const charsByteLen = view.getUint32(6, true);
  const charsText = new TextDecoder('utf-8').decode(bytes.subarray(10, 10 + charsByteLen));
  const chars = Array.from(charsText);

  const strokeCounts = new Uint8Array(count);
  const effStrokeCounts = new Uint8Array(count);
  const aspectBytes = new Uint8Array(count);
  const freqBytes = new Uint8Array(count);
  const features = new Uint8Array(count * FEAT_DIM);
  const norms = new Float32Array(count);
  const coarseFeatures = new Float32Array(count * COARSE_DIM);
  const spatialFeatures = new Float32Array(count * SPATIAL_DIM);

  let offset = 10 + charsByteLen;
  for (let i = 0; i < count; i++) {
    strokeCounts[i] = bytes[offset];
    effStrokeCounts[i] = bytes[offset + 1];
    aspectBytes[i] = bytes[offset + 2];
    freqBytes[i] = bytes[offset + 3];

    const fBase = i * FEAT_DIM;
    const pBase = offset + 4;
    let normSq = 0;
    for (let j = 0; j < PACKED_BYTES; j++) {
      const b = bytes[pBase + j];
      const hi = b >> 4;
      const lo = b & 0x0f;
      features[fBase + (j << 1)] = hi;
      features[fBase + (j << 1) + 1] = lo;
      normSq += hi * hi + lo * lo;
    }
    norms[i] = normSq > 0 ? Math.sqrt(normSq) : 1;

    // 1. 预计算 4×4×4 粗尺度金字塔单位向量（2×2 空间池化）
    const cBase = i * COARSE_DIM;
    let cNormSq = 0;
    for (let cy = 0; cy < 4; cy++) {
      for (let cx = 0; cx < 4; cx++) {
        const cd = cBase + (cy * 4 + cx) * HW_DIRS;
        const f00 = fBase + ((cy * 2) * HW_GRID + cx * 2) * HW_DIRS;
        const f10 = fBase + ((cy * 2) * HW_GRID + cx * 2 + 1) * HW_DIRS;
        const f01 = fBase + ((cy * 2 + 1) * HW_GRID + cx * 2) * HW_DIRS;
        const f11 = fBase + ((cy * 2 + 1) * HW_GRID + cx * 2 + 1) * HW_DIRS;
        for (let d = 0; d < HW_DIRS; d++) {
          const v = features[f00 + d] + features[f10 + d] + features[f01 + d] + features[f11 + d];
          coarseFeatures[cd + d] = v;
          cNormSq += v * v;
        }
      }
    }
    const cInv = cNormSq > 1e-6 ? 1 / Math.sqrt(cNormSq) : 0;
    for (let k = 0; k < COARSE_DIM; k++) coarseFeatures[cBase + k] *= cInv;

    // 2. 预计算 8×8 方向无关空间墨迹密度单位向量
    const sBase = i * SPATIAL_DIM;
    let sNormSq = 0;
    for (let cell = 0; cell < SPATIAL_DIM; cell++) {
      const fb = fBase + cell * HW_DIRS;
      const v = features[fb] + features[fb + 1] + features[fb + 2] + features[fb + 3];
      spatialFeatures[sBase + cell] = v;
      sNormSq += v * v;
    }
    const sInv = sNormSq > 1e-6 ? 1 / Math.sqrt(sNormSq) : 0;
    for (let k = 0; k < SPATIAL_DIM; k++) spatialFeatures[sBase + k] *= sInv;

    offset += REC_SIZE;
  }

  return {
    chars,
    strokeCounts,
    effStrokeCounts,
    aspectBytes,
    freqBytes,
    features,
    norms,
    coarseFeatures,
    spatialFeatures,
  };
}

export function ensureHandwritingModelLoaded(): Promise<LoadedHandwritingModel | null> {
  if (cachedHwModel) return Promise.resolve(cachedHwModel);
  if (hwLoadPromise) return hwLoadPromise;
  if (typeof fetch === 'undefined') return Promise.resolve(null);

  hwLoadPromise = fetch('/ime/handwriting-model.bin?v=2')
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.arrayBuffer();
    })
    .then((buf) => {
      cachedHwModel = parseHandwritingModelBuffer(buf);
      notifyHwListeners();
      return cachedHwModel;
    })
    .catch(() => {
      hwLoadPromise = null;
      return null;
    });

  return hwLoadPromise;
}

export function useHandwritingModelVersion(): number {
  const [ver, setVer] = useState(() => (cachedHwModel ? 1 : 0));
  useEffect(() => {
    if (cachedHwModel) {
      setVer(1);
      return;
    }
    const cb = () => setVer((v) => v + 1);
    hwListeners.add(cb);
    void ensureHandwritingModelLoaded();
    return () => {
      hwListeners.delete(cb);
    };
  }, []);
  return ver;
}
