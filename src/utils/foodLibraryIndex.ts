import { compareFoodNamesByPinyin, getFoodPinyinInitial } from '../data/foodDatabase';
import { FOOD_LIBRARY_SECTIONS } from '../data/foodDatabase';
import type { FoodLibrarySection } from '../types/health';

export const FAVORITE_INDEX_KEY = '★';

export const ALPHABET_INDEX_KEYS = [
  'A',
  'B',
  'C',
  'D',
  'E',
  'F',
  'G',
  'H',
  'I',
  'J',
  'K',
  'L',
  'M',
  'N',
  'O',
  'P',
  'Q',
  'R',
  'S',
  'T',
  'U',
  'V',
  'W',
  'X',
  'Y',
  'Z',
  '#',
] as const;

export const FOOD_INDEX_KEYS = [FAVORITE_INDEX_KEY, ...ALPHABET_INDEX_KEYS] as const;

export interface IndexedEntryRow<T> {
  sectionKey: string;
  isSectionStart: boolean;
  item: T;
}

export interface IndexedListModel<T> {
  rows: IndexedEntryRow<T>[];
  availableKeys: Set<string>;
  keyToStartIndex: Map<string, number>;
  favoriteCount: number;
}

/**
 * 将列表按「★ 收藏优先（排在 A 前面） + A~Z 拼音首字母 + #」稳定分组排序。
 */
export function buildFavoriteIndexedList<T>(
  items: T[],
  options: {
    getSortName: (item: T) => string;
    isFavorite: (item: T) => boolean;
    alreadySorted?: boolean;
  }
): IndexedListModel<T> {
  const { getSortName, isFavorite, alreadySorted = false } = options;
  const favItems: T[] = [];
  const normalItems: T[] = [];

  for (const item of items) {
    if (isFavorite(item)) {
      favItems.push(item);
    } else {
      normalItems.push(item);
    }
  }

  if (!alreadySorted) {
    favItems.sort((a, b) => compareFoodNamesByPinyin(getSortName(a), getSortName(b)));
    normalItems.sort((a, b) => compareFoodNamesByPinyin(getSortName(a), getSortName(b)));
  }

  const rows: IndexedEntryRow<T>[] = [];
  const availableKeys = new Set<string>();
  const keyToStartIndex = new Map<string, number>();

  for (let i = 0; i < favItems.length; i++) {
    const isStart = i === 0;
    if (isStart) {
      availableKeys.add(FAVORITE_INDEX_KEY);
      keyToStartIndex.set(FAVORITE_INDEX_KEY, rows.length);
    }
    rows.push({
      sectionKey: FAVORITE_INDEX_KEY,
      isSectionStart: isStart,
      item: favItems[i],
    });
  }

  let prevKey = '';
  for (let i = 0; i < normalItems.length; i++) {
    const item = normalItems[i];
    const key = getFoodPinyinInitial(getSortName(item));
    const isStart = key !== prevKey;
    if (isStart) {
      availableKeys.add(key);
      keyToStartIndex.set(key, rows.length);
      prevKey = key;
    }
    rows.push({
      sectionKey: key,
      isSectionStart: isStart,
      item,
    });
  }

  return {
    rows,
    availableKeys,
    keyToStartIndex,
    favoriteCount: favItems.length,
  };
}

/**
 * 解析 A~# 跳选目标键：
 * - 若目标键存在内容则直接命中；
 * - 否则优先向后取最近有内容的键（如点 I 跳至 J），若之后无内容则向前取最近可用键。
 */
export function resolveJumpIndexKey(
  targetKey: string,
  availableKeys: Set<string>,
  keys: readonly string[] = FOOD_INDEX_KEYS
): string | null {
  if (availableKeys.size === 0) return null;
  if (availableKeys.has(targetKey)) return targetKey;

  const targetIdx = keys.indexOf(targetKey);
  if (targetIdx < 0) return null;

  for (let i = targetIdx + 1; i < keys.length; i++) {
    if (availableKeys.has(keys[i])) return keys[i];
  }
  for (let i = targetIdx - 1; i >= 0; i--) {
    if (availableKeys.has(keys[i])) return keys[i];
  }
  return null;
}

/**
 * 将触控/指针在右侧索引条上的纵向坐标映射为对应索引键（★ / A–Z / #）。
 */
export function getIndexKeyFromClientY(
  clientY: number,
  railTop: number,
  railHeight: number,
  keys: readonly string[] = FOOD_INDEX_KEYS
): string {
  if (keys.length === 0) return FAVORITE_INDEX_KEY;
  const safeH = Math.max(1, railHeight);
  const ratio = Math.min(0.999999, Math.max(0, (clientY - railTop) / safeH));
  const idx = Math.floor(ratio * keys.length);
  return keys[Math.min(keys.length - 1, Math.max(0, idx))];
}

/**
 * 食品库一级分组（门店精选 ↔ 品牌好物 ↔ 常规食品）按方向循环步进。
 */
export function stepFoodLibrarySection(
  current: FoodLibrarySection,
  delta: -1 | 1
): FoodLibrarySection {
  const idx = FOOD_LIBRARY_SECTIONS.indexOf(current);
  const safeIdx = idx >= 0 ? idx : 0;
  return FOOD_LIBRARY_SECTIONS[
    (safeIdx + delta + FOOD_LIBRARY_SECTIONS.length) % FOOD_LIBRARY_SECTIONS.length
  ];
}

/**
 * 食品库搜索结果层级排序：门店精选 > 品牌好物 > 常规食品（各层内部保持相关性顺序）。
 */
export function sortFoodLibrarySearchEntries<
  T extends { kind: 'brand_group' | 'single'; brandKind?: 'store' | 'brand' },
>(entries: readonly T[]): T[] {
  const getTier = (entry: T): number => {
    if (entry.kind === 'brand_group') {
      return entry.brandKind === 'store' ? 0 : 1;
    }
    return 2;
  };
  return entries
    .map((entry, idx) => ({ entry, idx, tier: getTier(entry) }))
    .sort((a, b) => a.tier - b.tier || a.idx - b.idx)
    .map((x) => x.entry);
}

/**
 * 饮品库搜索结果层级排序：品牌好物 > 常规饮品（各层内部保持相关性顺序）。
 */
export function sortDrinkLibrarySearchEntries<
  T extends { kind: 'brand_group' | 'single' },
>(entries: readonly T[]): T[] {
  const getTier = (entry: T): number => (entry.kind === 'brand_group' ? 0 : 1);
  return entries
    .map((entry, idx) => ({ entry, idx, tier: getTier(entry) }))
    .sort((a, b) => a.tier - b.tier || a.idx - b.idx)
    .map((x) => x.entry);
}
