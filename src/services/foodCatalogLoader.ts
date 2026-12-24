import type {
  BrandEntityKind,
  FoodItem,
  MealType,
} from '../types/health';
import type {
  BarcodeBucketMap,
  CatalogBrandSummary,
  CompactBrandSummary,
  CompactFoodRow,
  CompactShardFile,
  FoodCatalogManifest,
  FoodSearchIndex,
} from '../types/foodCatalog';
import {
  COMPACT_FOOD_CATEGORIES,
  COMPACT_GI_LEVELS,
  COMPACT_LIBRARY_CATEGORIES,
  COMPACT_SUB_CATEGORIES,
} from '../types/foodCatalog';
import {
  compareFoodNamesByPinyin,
  fuzzySearchFoods,
  isBeverageFoodItem,
  resolveBrandEntityKind,
  resolveFoodBrand,
  stripBrandPrefixFromName,
} from '../data/foodDatabase';
import { toPinyinInfo } from '../data/pinyinDict';

export const FOOD_SHARD_COUNT = 32;
export const BARCODE_BUCKET_COUNT = 16;
export const MAX_SEARCH_SHARDS = 8;

const S_SNACK: MealType[] = ['snack'];
const S_MEAL: MealType[] = ['lunch', 'dinner'];
const S_ALL: MealType[] = ['breakfast', 'lunch', 'dinner', 'late_night'];
const S_DRINK: MealType[] = ['breakfast', 'late_night'];

/** 确定性 32 位 FNV-1a 哈希（构建期与运行期共用） */
function fnv1a32(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/** 稳定品牌分片哈希（0..31），同一门店/品牌全部商品归属同一分片 */
export function hashBrandToShardId(brand: string): number {
  const key = brand.trim().toLowerCase();
  if (!key) return 0;
  return fnv1a32(key) % FOOD_SHARD_COUNT;
}

/** 稳定条码分桶哈希（0..15） */
export function hashBarcodeToBucket(barcode: string): number {
  const digits = barcode.replace(/\D/g, '');
  if (!digits) return 0;
  return fnv1a32(digits) % BARCODE_BUCKET_COUNT;
}

/** 归一化品名键（用于核心库与分片去重合并） */
export function normalizeCatalogFoodNameKey(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[\s·・\-_/()（）\[\]【】'",，。.:：]/g, '');
}

/** 根据品牌与短名还原完整显示名称，避免拆断「维他奶」「百事可乐」等连体名 */
function composeFullItemName(brand: string | undefined, shortName: string): string {
  const cleanShort = shortName.trim();
  if (!brand) return cleanShort;
  const cleanBrand = brand.trim();
  if (!cleanBrand) return cleanShort;
  if (cleanShort.startsWith(cleanBrand)) return cleanShort;
  return `${cleanBrand} ${cleanShort}`;
}

/** 解包单条紧凑商品行 */
export function unpackCompactRow(
  row: CompactFoodRow,
  brands: readonly string[],
  origins: readonly string[],
  brandKinds?: readonly (0 | 1)[]
): FoodItem {
  const [
    id,
    shortName,
    brandIdx,
    originIdx,
    subCatIdx,
    libCatIdx,
    catIdx,
    isSnackFlag,
    kcal,
    protein,
    carbs,
    fat,
    sodiumMg,
    defG,
    healthyG,
    giIdx,
    barcode,
    servingHint,
    extraAliases,
  ] = row;

  const brand = brandIdx >= 0 ? brands[brandIdx] : undefined;
  const rawBrandKind =
    brandIdx >= 0 && brandKinds && brandIdx < brandKinds.length
      ? brandKinds[brandIdx]
      : undefined;
  const brandKind: BrandEntityKind | undefined = brand
    ? rawBrandKind === 1
      ? 'store'
      : rawBrandKind === 0
        ? 'brand'
        : resolveBrandEntityKind(brand)
    : undefined;
  const subCategory = COMPACT_SUB_CATEGORIES[subCatIdx] ?? '菜肴';
  const libraryCategory = COMPACT_LIBRARY_CATEGORIES[libCatIdx] ?? '主食菜肴';
  const category = COMPACT_FOOD_CATEGORIES[catIdx] ?? '主食';
  const isSnack = isSnackFlag === 1;
  const giLevel = giIdx >= 0 && giIdx < COMPACT_GI_LEVELS.length ? COMPACT_GI_LEVELS[giIdx] : undefined;
  const name = composeFullItemName(brand, shortName);

  const mealScopes: MealType[] = isSnack
    ? S_SNACK
    : libraryCategory === '乳品饮品'
      ? S_DRINK
      : libraryCategory === '肉蛋蔬果' || !brand
        ? S_ALL
        : S_MEAL;

  const item: FoodItem = {
    id,
    name,
    ...(brand ? { brand } : {}),
    ...(brandKind ? { brandKind } : {}),
    origin: originIdx >= 0 && originIdx < origins.length ? origins[originIdx] : '全球',
    category,
    subCategory,
    libraryCategory,
    mealScopes,
    isSnack,
    ...(giLevel ? { giLevel } : {}),
    per100g: {
      kcal,
      kj: Math.round(kcal * 4.184),
      protein,
      carbs,
      fat,
      sodiumMg,
    },
    defaultServingG: defG,
    intlHealthyServingG: healthyG,
    ...(barcode ? { barcode } : {}),
    ...(servingHint ? { servingHint } : {}),
    ...(extraAliases && extraAliases.length > 0 ? { aliases: extraAliases } : {}),
  };
  return item;
}

/** 解包整个分片文件 */
export function unpackShardRows(shard: CompactShardFile): FoodItem[] {
  const out: FoodItem[] = new Array(shard.rows.length);
  for (let i = 0; i < shard.rows.length; i++) {
    out[i] = unpackCompactRow(shard.rows[i], shard.brands, shard.origins, shard.brandKinds);
  }
  return out;
}

/** 解包 manifest.json 中的非核心常规食品行 */
export function unpackRegularRows(manifest: FoodCatalogManifest): FoodItem[] {
  const out: FoodItem[] = new Array(manifest.regulars.length);
  for (let i = 0; i < manifest.regulars.length; i++) {
    out[i] = unpackCompactRow(manifest.regulars[i], [], manifest.origins);
  }
  return out;
}

/**
 * 合并同一门店/品牌的核心库条目与分片条目：
 * - 按 ID 与归一化品名严格去重；
 * - 手编核心条目优先保留，避免重复卡片或计数翻倍。
 */
export function mergeCoreAndShardBrandFoods(
  coreItems: readonly FoodItem[],
  shardItems: readonly FoodItem[]
): FoodItem[] {
  const merged: FoodItem[] = [];
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();

  const pushUnique = (item: FoodItem) => {
    if (seenIds.has(item.id)) return;
    const norm = normalizeCatalogFoodNameKey(item.name);
    if (norm && seenNames.has(norm)) return;
    seenIds.add(item.id);
    if (norm) seenNames.add(norm);
    merged.push(item);
  };

  for (let i = 0; i < coreItems.length; i++) pushUnique(coreItems[i]);
  for (let i = 0; i < shardItems.length; i++) pushUnique(shardItems[i]);
  return merged;
}

/** 判定门店或品牌是否为官方中文名（含汉字，过滤纯英文海外品牌/门店） */
export function isOfficialChineseBrandName(brand: string): boolean {
  const trimmed = brand.trim();
  if (!trimmed) return false;
  return /[\u4e00-\u9fff]/.test(trimmed);
}

/** 判定单个食物条目是否符合官方中文名品牌/门店过滤策略（常规无品牌食饮与用户自定义食品始终保留） */
export function isAllowedFoodItemByChineseBrand(
  item: FoodItem,
  customIdSet?: ReadonlySet<string>
): boolean {
  if (customIdSet && customIdSet.has(item.id)) return true;
  const brand = resolveFoodBrand(item);
  if (!brand) return true;
  return isOfficialChineseBrandName(brand);
}

/** 纯饮品品牌集合（避免分片中极少数误标条目把纯饮品品牌漏进食品库） */
export const PURE_BEVERAGE_BRANDS: ReadonlySet<string> = new Set([
  '可口可乐', '百事', '芬达', '美汁源', '纯果乐', '三得利', '魔爪',
  '百岁山', '农夫山泉', '怡宝', '景田', '娃哈哈', '依云', '巴黎水',
  '圣培露', '昆仑山', '恒大冰泉', '屈臣氏', '雪碧', '七喜', '美年达',
  '北冰洋', '大窑', '健力宝', '元气森林', '东方树叶', '果子熟了', '脉动',
  '宝矿力水特', '外星人', '佳得乐', '红牛', '东鹏', '东鹏特饮', '战马',
  '乐虎', '王老吉', '加多宝', '汇源', '椰树', '六个核桃', '露露',
  '维他奶', '养乐多', '益力多', '喜茶', '霸王茶姬', '蜜雪冰城', '茶百道',
  '古茗', '沪上阿姨', '一点点', 'CoCo都可', '乐乐茶', '茶颜悦色',
  '书亦烧仙草', '益禾堂', '甜啦啦',
]);

/** 判定条目是否应在食品库与餐食搜索中作为饮品排除 */
export function isFoodLibraryExcludedBeverage(item: FoodItem): boolean {
  if (isBeverageFoodItem(item)) return true;
  const brand = resolveFoodBrand(item);
  return Boolean(brand && PURE_BEVERAGE_BRANDS.has(brand));
}

export interface MergeCatalogDirectoryOptions {
  /** 默认仅保留官方中文名门店与品牌（可通过选项关闭以做底层分片完整性校验） */
  chineseBrandsOnly?: boolean;
  /** 始终保留的品牌集合（如用户自定义食品所属品牌） */
  preserveBrands?: ReadonlySet<string>;
  /** 排除饮品与纯饮品品牌（食品库视图使用；默认 false 以保持底层校验兼容） */
  excludeBeverages?: boolean;
}

/**
 * 合并内置核心库与 manifest.json，生成食品库 3 大分组的轻量目录视图（无需解包 32 个分片）：
 * - stores / brands：核心库聚合计数 + manifest 分片计数直接合并（因构建期保证核心与分片严格互斥）
 * - regulars：核心常规食品 + manifest.regulars 去重合并
 */
export function mergeCatalogDirectory(
  coreFoods: readonly FoodItem[],
  manifest: FoodCatalogManifest | null,
  options?: MergeCatalogDirectoryOptions
): {
  stores: CatalogBrandSummary[];
  brands: CatalogBrandSummary[];
  regulars: FoodItem[];
} {
  const chineseBrandsOnly = options?.chineseBrandsOnly ?? true;
  const preserveBrands = options?.preserveBrands;
  const excludeBeverages = options?.excludeBeverages ?? false;
  const entityMap = new Map<string, CatalogBrandSummary>();
  const coreRegulars: FoodItem[] = [];

  for (let i = 0; i < coreFoods.length; i++) {
    const item = coreFoods[i];
    if (excludeBeverages && isFoodLibraryExcludedBeverage(item)) continue;
    const brand = resolveFoodBrand(item);
    if (!brand) {
      coreRegulars.push(item);
      continue;
    }
    const kind = resolveBrandEntityKind(brand, item.brandKind);
    const kcal = item.per100g.kcal;
    const existing = entityMap.get(brand);
    if (existing) {
      existing.count += 1;
      if (kcal < existing.minKcal) existing.minKcal = kcal;
      if (kcal > existing.maxKcal) existing.maxKcal = kcal;
      if (kind === 'store') existing.brandKind = 'store';
    } else {
      entityMap.set(brand, {
        brand,
        brandKind: kind,
        count: 1,
        minKcal: kcal,
        maxKcal: kcal,
        shardId: hashBrandToShardId(brand),
      });
    }
  }

  const shardDrinkCountByBrand = new Map<string, number>();
  if (excludeBeverages && manifest?.drinkBrands) {
    for (let i = 0; i < manifest.drinkBrands.length; i++) {
      const [b, c] = manifest.drinkBrands[i];
      shardDrinkCountByBrand.set(b, (shardDrinkCountByBrand.get(b) ?? 0) + c);
    }
  }

  const mergeCompactList = (list: readonly CompactBrandSummary[], kind: BrandEntityKind) => {
    for (let i = 0; i < list.length; i++) {
      const [brand, count, minKcal, maxKcal, shardId, aliases] = list[i];
      let effectiveCount = count;
      if (excludeBeverages) {
        if (PURE_BEVERAGE_BRANDS.has(brand)) continue;
        effectiveCount = count - (shardDrinkCountByBrand.get(brand) ?? 0);
        if (effectiveCount <= 0) continue;
      }
      const existing = entityMap.get(brand);
      if (existing) {
        existing.count += effectiveCount;
        if (minKcal < existing.minKcal) existing.minKcal = minKcal;
        if (maxKcal > existing.maxKcal) existing.maxKcal = maxKcal;
        existing.shardId = shardId;
        if (kind === 'store') existing.brandKind = 'store';
        if (aliases && aliases.length > 0) {
          existing.aliases = existing.aliases
            ? Array.from(new Set([...existing.aliases, ...aliases]))
            : [...aliases];
        }
      } else {
        entityMap.set(brand, {
          brand,
          brandKind: kind,
          count: effectiveCount,
          minKcal,
          maxKcal,
          shardId,
          ...(aliases && aliases.length > 0 ? { aliases: [...aliases] } : {}),
        });
      }
    }
  };

  if (manifest) {
    mergeCompactList(manifest.stores, 'store');
    mergeCompactList(manifest.brands, 'brand');
  }

  const stores: CatalogBrandSummary[] = [];
  const brands: CatalogBrandSummary[] = [];
  for (const entry of entityMap.values()) {
    if (
      chineseBrandsOnly &&
      !isOfficialChineseBrandName(entry.brand) &&
      !(preserveBrands && preserveBrands.has(entry.brand))
    ) {
      continue;
    }
    if (entry.brandKind === 'store') stores.push(entry);
    else brands.push(entry);
  }
  stores.sort((a, b) => compareFoodNamesByPinyin(a.brand, b.brand));
  brands.sort((a, b) => compareFoodNamesByPinyin(a.brand, b.brand));

  const manifestRegulars = manifest
    ? excludeBeverages
      ? unpackRegularRows(manifest).filter((it) => !isFoodLibraryExcludedBeverage(it))
      : unpackRegularRows(manifest)
    : [];
  const regulars = mergeCoreAndShardBrandFoods(coreRegulars, manifestRegulars);

  return { stores, brands, regulars };
}

/**
 * 合并核心饮品与 manifest.drinkBrands，生成饮品库 2 大分组轻量目录（无需解包 32 个分片）：
 * - brands（品牌好物）：统一合并 store/brand 实体（如星巴克/喜茶/农夫山泉），仅计入饮品数量；
 * - regulars（常规饮品）：核心常规饮品 + manifest.regulars 中的无品牌饮品去重合并。
 */
export function mergeDrinkCatalogDirectory(
  coreBeverages: readonly FoodItem[],
  manifest: FoodCatalogManifest | null,
  options?: MergeCatalogDirectoryOptions
): {
  brands: CatalogBrandSummary[];
  regulars: FoodItem[];
} {
  const chineseBrandsOnly = options?.chineseBrandsOnly ?? true;
  const preserveBrands = options?.preserveBrands;
  const entityMap = new Map<string, CatalogBrandSummary>();
  const coreRegulars: FoodItem[] = [];

  for (let i = 0; i < coreBeverages.length; i++) {
    const item = coreBeverages[i];
    if (!isBeverageFoodItem(item)) continue;
    const brand = resolveFoodBrand(item);
    if (!brand) {
      coreRegulars.push(item);
      continue;
    }
    const kind = resolveBrandEntityKind(brand, item.brandKind);
    const kcal = item.per100g.kcal;
    const existing = entityMap.get(brand);
    if (existing) {
      existing.count += 1;
      if (kcal < existing.minKcal) existing.minKcal = kcal;
      if (kcal > existing.maxKcal) existing.maxKcal = kcal;
      if (kind === 'store') existing.brandKind = 'store';
    } else {
      entityMap.set(brand, {
        brand,
        brandKind: kind,
        count: 1,
        minKcal: kcal,
        maxKcal: kcal,
        shardId: hashBrandToShardId(brand),
      });
    }
  }

  const shardDrinkBrands = manifest?.drinkBrands ?? [];
  for (let i = 0; i < shardDrinkBrands.length; i++) {
    const [brand, count, minKcal, maxKcal, shardId, aliases] = shardDrinkBrands[i];
    const existing = entityMap.get(brand);
    if (existing) {
      existing.count += count;
      if (minKcal < existing.minKcal) existing.minKcal = minKcal;
      if (maxKcal > existing.maxKcal) existing.maxKcal = maxKcal;
      existing.shardId = shardId;
      if (aliases && aliases.length > 0) {
        existing.aliases = existing.aliases
          ? Array.from(new Set([...existing.aliases, ...aliases]))
          : [...aliases];
      }
    } else {
      entityMap.set(brand, {
        brand,
        brandKind: resolveBrandEntityKind(brand),
        count,
        minKcal,
        maxKcal,
        shardId,
        ...(aliases && aliases.length > 0 ? { aliases: [...aliases] } : {}),
      });
    }
  }

  const brands: CatalogBrandSummary[] = [];
  for (const entry of entityMap.values()) {
    if (
      chineseBrandsOnly &&
      !isOfficialChineseBrandName(entry.brand) &&
      !(preserveBrands && preserveBrands.has(entry.brand))
    ) {
      continue;
    }
    brands.push(entry);
  }
  brands.sort((a, b) => compareFoodNamesByPinyin(a.brand, b.brand));

  const manifestDrinkRegulars = manifest
    ? unpackRegularRows(manifest).filter((it) => isBeverageFoodItem(it) && !resolveFoodBrand(it))
    : [];
  const regulars = mergeCoreAndShardBrandFoods(coreRegulars, manifestDrinkRegulars);
  regulars.sort((a, b) => compareFoodNamesByPinyin(a.name, b.name));

  return { brands, regulars };
}

/* ==================== 异步请求防乱序守卫 ==================== */

export function createLatestRequestGuard(): {
  next: () => number;
  isCurrent: (token: number) => boolean;
} {
  let seq = 0;
  return {
    next: () => {
      seq += 1;
      return seq;
    },
    isCurrent: (token: number) => token === seq,
  };
}

/* ==================== 静态资产双端加载与内存缓存 ==================== */

type JsonFetcher = (relPath: string) => Promise<unknown>;

let customFetcher: JsonFetcher | null = null;
let cachedManifest: FoodCatalogManifest | null = null;
let manifestPromise: Promise<FoodCatalogManifest | null> | null = null;
let cachedSearchIndex: FoodSearchIndex | null = null;
let searchIndexPromise: Promise<FoodSearchIndex | null> | null = null;

const cachedShards = new Map<number, FoodItem[]>();
const shardPromises = new Map<number, Promise<FoodItem[] | null>>();
const cachedBarcodeBuckets = new Map<number, BarcodeBucketMap>();
const barcodeBucketPromises = new Map<number, Promise<BarcodeBucketMap | null>>();
const cachedBrandFoodsMap = new Map<string, FoodItem[]>();
let cachedBrandFoodsCoreRef: readonly FoodItem[] | null = null;
let backgroundPrefetchStarted = false;

export function setFoodCatalogFetcherForTest(fetcher: JsonFetcher | null): void {
  customFetcher = fetcher;
}

export function resetFoodCatalogLoaderCache(): void {
  cachedManifest = null;
  manifestPromise = null;
  cachedSearchIndex = null;
  searchIndexPromise = null;
  cachedShards.clear();
  shardPromises.clear();
  cachedBarcodeBuckets.clear();
  barcodeBucketPromises.clear();
  cachedBrandFoodsMap.clear();
  cachedBrandFoodsCoreRef = null;
  backgroundPrefetchStarted = false;
}

export function getCachedCatalogManifest(): FoodCatalogManifest | null {
  return cachedManifest;
}

async function fetchFoodDataJson<T>(relPath: string): Promise<T> {
  if (customFetcher) {
    return (await customFetcher(relPath)) as T;
  }

  // Node 测试/审计环境自动读取本地 public/food-data/（忽略查询串 ?v=...）
  if (
    typeof window === 'undefined' &&
    typeof process !== 'undefined' &&
    process.versions?.node
  ) {
    const cleanRel = relPath.split('?')[0];
    const fsMod = 'node:fs/promises';
    const pathMod = 'node:path';
    const fs = (await import(/* @vite-ignore */ fsMod)) as typeof import('node:fs/promises');
    const path = (await import(/* @vite-ignore */ pathMod)) as typeof import('node:path');
    const fullPath = path.resolve(process.cwd(), 'public', 'food-data', cleanRel);
    const raw = await fs.readFile(fullPath, 'utf8');
    return JSON.parse(raw) as T;
  }

  if (typeof fetch === 'undefined') {
    throw new Error('fetch unavailable');
  }
  const res = await fetch(`/food-data/${relPath}`);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for /food-data/${relPath}`);
  }
  return (await res.json()) as T;
}

function withManifestVersion(relPath: string): string {
  const ver = cachedManifest?.version;
  return ver ? `${relPath}?v=${encodeURIComponent(ver)}` : relPath;
}

export async function ensureCatalogManifest(): Promise<FoodCatalogManifest | null> {
  if (cachedManifest) return cachedManifest;
  if (manifestPromise) return manifestPromise;

  manifestPromise = fetchFoodDataJson<FoodCatalogManifest>('manifest.json')
    .then((data) => {
      cachedManifest = data;
      return data;
    })
    .catch(() => {
      manifestPromise = null;
      return null;
    });
  return manifestPromise;
}

export async function ensureSearchIndex(): Promise<FoodSearchIndex | null> {
  if (cachedSearchIndex) return cachedSearchIndex;
  if (searchIndexPromise) return searchIndexPromise;

  searchIndexPromise = fetchFoodDataJson<FoodSearchIndex>(withManifestVersion('search-index.json'))
    .then((data) => {
      cachedSearchIndex = data;
      return data;
    })
    .catch(() => {
      searchIndexPromise = null;
      return null;
    });
  return searchIndexPromise;
}

async function loadShardInternal(shardId: number): Promise<FoodItem[] | null> {
  const sid = ((shardId % FOOD_SHARD_COUNT) + FOOD_SHARD_COUNT) % FOOD_SHARD_COUNT;
  const cached = cachedShards.get(sid);
  if (cached) return cached;
  const inflight = shardPromises.get(sid);
  if (inflight) return inflight;

  const padded = String(sid).padStart(2, '0');
  const p = fetchFoodDataJson<CompactShardFile>(withManifestVersion(`shards/s-${padded}.json`))
    .then((raw) => {
      const items = unpackShardRows(raw);
      cachedShards.set(sid, items);
      shardPromises.delete(sid);
      return items;
    })
    .catch(() => {
      shardPromises.delete(sid);
      return null;
    });

  shardPromises.set(sid, p);
  return p;
}

export async function ensureShardLoaded(shardId: number): Promise<FoodItem[]> {
  const items = await loadShardInternal(shardId);
  return items ?? [];
}

async function ensureBarcodeBucketLoaded(bucketId: number): Promise<BarcodeBucketMap | null> {
  const bid = ((bucketId % BARCODE_BUCKET_COUNT) + BARCODE_BUCKET_COUNT) % BARCODE_BUCKET_COUNT;
  const cached = cachedBarcodeBuckets.get(bid);
  if (cached) return cached;
  const inflight = barcodeBucketPromises.get(bid);
  if (inflight) return inflight;

  const padded = String(bid).padStart(2, '0');
  const p = fetchFoodDataJson<BarcodeBucketMap>(withManifestVersion(`barcodes/b-${padded}.json`))
    .then((raw) => {
      cachedBarcodeBuckets.set(bid, raw);
      barcodeBucketPromises.delete(bid);
      return raw;
    })
    .catch(() => {
      barcodeBucketPromises.delete(bid);
      return null;
    });

  barcodeBucketPromises.set(bid, p);
  return p;
}

function resolveBrandShardId(brand: string, manifest: FoodCatalogManifest | null): number {
  if (manifest) {
    const found =
      manifest.stores.find((s) => s[0] === brand) ??
      manifest.brands.find((b) => b[0] === brand);
    if (found) return found[4];
  }
  return hashBrandToShardId(brand);
}

/**
 * 同步读取已缓存分片中的某门店/品牌完整商品列表（零异步等待、零 loading 闪烁）。
 * 对应分片尚未缓存时返回 null。
 */
export function getCachedBrandFoodsSync(
  brand: string,
  corePool: readonly FoodItem[] = []
): FoodItem[] | null {
  const targetBrand = brand.trim();
  if (!targetBrand) return [];
  if (corePool !== cachedBrandFoodsCoreRef) {
    cachedBrandFoodsMap.clear();
    cachedBrandFoodsCoreRef = corePool;
  }
  const hit = cachedBrandFoodsMap.get(targetBrand);
  if (hit) return hit;

  const shardId = resolveBrandShardId(targetBrand, cachedManifest);
  const shardItems = cachedShards.get(shardId);
  if (!shardItems) return null;

  const coreMatches = corePool.filter((it) => resolveFoodBrand(it) === targetBrand);
  const brandShardItems = shardItems.filter((it) => resolveFoodBrand(it) === targetBrand);
  const merged = mergeCoreAndShardBrandFoods(coreMatches, brandShardItems);
  merged.sort((a, b) =>
    compareFoodNamesByPinyin(
      stripBrandPrefixFromName(a.name, targetBrand),
      stripBrandPrefixFromName(b.name, targetBrand)
    )
  );
  cachedBrandFoodsMap.set(targetBrand, merged);
  return merged;
}

/**
 * 后台空闲分批预热 manifest 与全部 32 个本地分片，确保打开食品库与进入任意门店/品牌时秒开零加载。
 */
export function prefetchFoodCatalogInBackground(): void {
  if (typeof window === 'undefined' || backgroundPrefetchStarted) return;
  backgroundPrefetchStarted = true;

  const scheduleIdle = (cb: () => void) => {
    const w = window as Window & {
      requestIdleCallback?: (fn: () => void, opts?: { timeout: number }) => number;
    };
    if (typeof w.requestIdleCallback === 'function') {
      w.requestIdleCallback(cb, { timeout: 600 });
    } else {
      window.setTimeout(cb, 60);
    }
  };

  void ensureCatalogManifest().then((manifest) => {
    if (!manifest) {
      backgroundPrefetchStarted = false;
      return;
    }
    let nextSid = 0;
    const batchSize = 2;
    const runNextBatch = () => {
      const batch: Promise<unknown>[] = [];
      while (nextSid < FOOD_SHARD_COUNT && batch.length < batchSize) {
        const sid = nextSid;
        nextSid += 1;
        if (!cachedShards.has(sid)) {
          batch.push(loadShardInternal(sid));
        }
      }
      if (nextSid >= FOOD_SHARD_COUNT) return;
      if (batch.length === 0) {
        scheduleIdle(runNextBatch);
        return;
      }
      void Promise.all(batch).then(() => {
        scheduleIdle(runNextBatch);
      });
    };
    scheduleIdle(runNextBatch);
  });
}

/**
 * 加载某一家门店/品牌的全部商品（仅拉取其对应的单个分片），并与核心库同品牌条目去重合并。
 * 断网或分片不可用时优雅降级返回核心库已有条目，并标记 offlineFallback = true。
 */
export async function ensureBrandFoodsLoaded(
  brand: string,
  corePool: readonly FoodItem[] = []
): Promise<{ items: FoodItem[]; offlineFallback: boolean }> {
  const targetBrand = brand.trim();
  if (!targetBrand) {
    return { items: [], offlineFallback: false };
  }
  if (corePool !== cachedBrandFoodsCoreRef) {
    cachedBrandFoodsMap.clear();
    cachedBrandFoodsCoreRef = corePool;
  }
  const memoized = cachedBrandFoodsMap.get(targetBrand);
  if (memoized) {
    return { items: memoized, offlineFallback: false };
  }

  const coreMatches = corePool.filter((it) => resolveFoodBrand(it) === targetBrand);
  const manifest = await ensureCatalogManifest();
  const shardId = resolveBrandShardId(targetBrand, manifest);

  const shardItems = await loadShardInternal(shardId);
  if (shardItems === null) {
    return { items: coreMatches, offlineFallback: true };
  }

  const brandShardItems = shardItems.filter((it) => resolveFoodBrand(it) === targetBrand);
  const merged = mergeCoreAndShardBrandFoods(coreMatches, brandShardItems);
  merged.sort((a, b) =>
    compareFoodNamesByPinyin(
      stripBrandPrefixFromName(a.name, targetBrand),
      stripBrandPrefixFromName(b.name, targetBrand)
    )
  );
  if (corePool === cachedBrandFoodsCoreRef) {
    cachedBrandFoodsMap.set(targetBrand, merged);
  }
  return { items: merged, offlineFallback: false };
}

/**
 * 同步读取已缓存分片中某品牌的全部饮品条目（过滤掉非饮品食物）。
 */
export function getCachedBrandBeveragesSync(
  brand: string,
  corePool: readonly FoodItem[] = []
): FoodItem[] | null {
  const all = getCachedBrandFoodsSync(brand, corePool);
  if (all === null) return null;
  return all.filter((it) => isBeverageFoodItem(it));
}

/**
 * 按需加载某品牌的全部饮品条目（仅拉取单分片，并严格过滤掉非饮品食物）。
 */
export async function ensureBrandBeveragesLoaded(
  brand: string,
  corePool: readonly FoodItem[] = []
): Promise<{ items: FoodItem[]; offlineFallback: boolean }> {
  const res = await ensureBrandFoodsLoaded(brand, corePool);
  return {
    items: res.items.filter((it) => isBeverageFoodItem(it)),
    offlineFallback: res.offlineFallback,
  };
}

/* ==================== 位掩码倒排检索与条码 O(1) 查询 ==================== */

function extractSearchQueryTokenGroups(rawQuery: string): {
  exactTokens: string[];
  softPinyinTokens: string[];
} {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return { exactTokens: [], softPinyinTokens: [] };
  const exact = new Set<string>();
  const softPy = new Set<string>();

  const asciiWords = q.match(/[a-z0-9]{2,}/g) ?? [];
  for (const w of asciiWords) exact.add(w);

  const cjkRuns = q.match(/[\u4e00-\u9fff]+/g) ?? [];
  for (const run of cjkRuns) {
    if (run.length === 1) {
      exact.add(run);
    } else {
      for (let i = 0; i < run.length - 1; i++) {
        exact.add(run.slice(i, i + 2));
      }
      // 完整段拼音简拼仅作为同音兜底软权重，绝不进入精确交集 intersectMask 误杀带前缀词（如「脱脂希腊酸奶」）
      const py = toPinyinInfo(run);
      if (py.initials.length >= 2) softPy.add(py.initials);
    }
  }
  return {
    exactTokens: Array.from(exact),
    softPinyinTokens: Array.from(softPy),
  };
}

/** 从用户输入抽取用于查 tokenMask 的规范检索词元（中文 2-gram、单字、拼音简拼、英文词） */
export function extractSearchQueryTokens(rawQuery: string): string[] {
  const g = extractSearchQueryTokenGroups(rawQuery);
  return Array.from(new Set([...g.exactTokens, ...g.softPinyinTokens]));
}

function bitmaskToShardIds(mask: number): number[] {
  const ids: number[] = [];
  const u = mask >>> 0;
  for (let bit = 0; bit < FOOD_SHARD_COUNT; bit++) {
    if ((u & ((1 << bit) >>> 0)) !== 0) {
      ids.push(bit);
    }
  }
  return ids;
}

function findMatchingManifestBrandShards(
  query: string,
  manifest: FoodCatalogManifest | null
): number[] {
  if (!manifest) return [];
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const hitShards = new Set<number>();
  const scan = (list: readonly CompactBrandSummary[]) => {
    for (let i = 0; i < list.length; i++) {
      const [brand, , , , shardId, aliases] = list[i];
      if (brand.toLowerCase().includes(q)) {
        hitShards.add(shardId);
        continue;
      }
      if (aliases) {
        for (let j = 0; j < aliases.length; j++) {
          if (aliases[j].toLowerCase().includes(q)) {
            hitShards.add(shardId);
            break;
          }
        }
      }
    }
  };
  scan(manifest.stores);
  scan(manifest.brands);
  return Array.from(hitShards);
}

/**
 * 异步全库检索：
 * 1. 先查核心内置库 + customFoods + manifest.regulars + 已缓存分片；
 * 2. 结合 manifest 品牌直达 + search-index.json 32 位位掩码交集，算出最相关候选分片；
 * 3. 单次最多拉取 maxShards（默认 MAX_SEARCH_SHARDS = 8）个分片，避免极宽泛单字并发拉满 32 片；
 * 4. 断网或拉取失败时自动降级返回核心库结果并标记 offlineFallback = true。
 */
export async function searchCatalogAsync(
  query: string,
  options: {
    customFoods?: readonly FoodItem[];
    coreFoods?: readonly FoodItem[];
    mealType?: MealType;
    maxShards?: number;
  } = {}
): Promise<{
  items: FoodItem[];
  offlineFallback: boolean;
  totalCandidateShards: number;
}> {
  const q = query.trim();
  const coreFoods = options.coreFoods ?? [];
  const customFoods = options.customFoods ?? [];
  const maxShards = Math.max(1, Math.min(FOOD_SHARD_COUNT, options.maxShards ?? MAX_SEARCH_SHARDS));

  const filterByMeal = (pool: readonly FoodItem[]): FoodItem[] => {
    if (!options.mealType) return [...pool];
    const mt = options.mealType;
    return pool.filter((f) => {
      if (mt === 'snack') return Boolean(f.isSnack) || f.mealScopes.includes('snack');
      return !f.isSnack && f.mealScopes.includes(mt);
    });
  };

  if (!q) {
    return {
      items: filterByMeal([...customFoods, ...coreFoods]),
      offlineFallback: false,
      totalCandidateShards: 0,
    };
  }

  // 先拉取 manifest 以获得当前版本号 ?v=<version>，确保后续 search-index / shard 请求与 SW 版本严格对齐
  const manifest = await ensureCatalogManifest();
  const searchIndex = await ensureSearchIndex();

  let offlineFallback = !manifest || !searchIndex;

  // 1. 计算分片候选优先级：manifest 品牌/门店直接命中 > 精确词元 tokenMask 交集命中 > 高频并集命中
  const shardScores = new Map<number, number>();
  const bump = (sid: number, delta: number) => {
    shardScores.set(sid, (shardScores.get(sid) ?? 0) + delta);
  };

  const brandHitShards = findMatchingManifestBrandShards(q, manifest);
  for (const sid of brandHitShards) bump(sid, 100);

  let unionMask = 0;
  let intersectMask = 0xffffffff;
  let matchedExactCount = 0;

  if (searchIndex) {
    const { exactTokens, softPinyinTokens } = extractSearchQueryTokenGroups(q);
    for (const tok of exactTokens) {
      const m = searchIndex.tokenMask[tok];
      if (typeof m === 'number' && m !== 0) {
        const um = m >>> 0;
        matchedExactCount += 1;
        unionMask = (unionMask | um) >>> 0;
        intersectMask = (intersectMask & um) >>> 0;
        const ids = bitmaskToShardIds(um);
        // 越稀有的词元（命中的分片越少），对分片的相关度加权越高
        const weight = Math.max(1, Math.round(32 / ids.length));
        for (const sid of ids) bump(sid, weight);
      }
    }
    // 仅当精确中文 2-gram / ASCII 未命中时，使用拼音简拼软权重召回同音词（避免污染精确交集排序）
    if (matchedExactCount === 0) {
      for (const tok of softPinyinTokens) {
        const m = searchIndex.tokenMask[tok];
        if (typeof m === 'number' && m !== 0) {
          const ids = bitmaskToShardIds(m >>> 0);
          for (const sid of ids) bump(sid, 4);
        }
      }
    }
  }

  if (matchedExactCount > 0 && intersectMask !== 0) {
    for (const sid of bitmaskToShardIds(intersectMask)) {
      bump(sid, 40);
    }
  }

  const allCandidateShards = Array.from(shardScores.entries())
    .sort((a, b) => {
      if (b[1] !== a[1]) return b[1] - a[1];
      // 已缓存分片优先，避免额外网络往返
      const aCached = cachedShards.has(a[0]) ? 1 : 0;
      const bCached = cachedShards.has(b[0]) ? 1 : 0;
      if (bCached !== aCached) return bCached - aCached;
      return a[0] - b[0];
    })
    .map(([sid]) => sid);

  const selectedShards = allCandidateShards.slice(0, maxShards);

  const fetchedResults = await Promise.all(selectedShards.map((sid) => loadShardInternal(sid)));
  const shardPool: FoodItem[] = [];
  for (const res of fetchedResults) {
    if (res === null) {
      offlineFallback = true;
    } else {
      for (let i = 0; i < res.length; i++) shardPool.push(res[i]);
    }
  }

  const regulars = manifest ? unpackRegularRows(manifest) : [];
  const combinedBase = mergeCoreAndShardBrandFoods([...customFoods, ...coreFoods], [
    ...regulars,
    ...shardPool,
  ]);

  const scoped = filterByMeal(combinedBase);
  const ranked = fuzzySearchFoods(q, scoped);

  return {
    items: ranked,
    offlineFallback,
    totalCandidateShards: allCandidateShards.length,
  };
}

/**
 * 离线/静态分片条码 O(1) 查库：
 * 1. 计算 hashBarcodeToBucket(digits) -> 仅拉取 1 个 barcodes/b-XX.json 指针表；
 * 2. 命中后仅拉取 1 个目标分片 shards/s-YY.json 精确匹配 barcode；
 * 3. 未命中或断网时静默返回 null，确保调用方可无感回退 L2 Open Food Facts。
 */
export async function lookupCatalogBarcodeAsync(rawBarcode: string): Promise<FoodItem | null> {
  const clean = rawBarcode.replace(/\D/g, '');
  if (clean.length < 8) return null;

  const bucketId = hashBarcodeToBucket(clean);
  const bucket = await ensureBarcodeBucketLoaded(bucketId);
  if (!bucket) return null;

  const shardId = bucket[clean];
  if (typeof shardId !== 'number') return null;

  if (shardId === -1) {
    const manifest = await ensureCatalogManifest();
    if (!manifest) return null;
    const regulars = unpackRegularRows(manifest);
    return regulars.find((it) => it.barcode === clean) ?? null;
  }

  const shardItems = await loadShardInternal(shardId);
  if (!shardItems) return null;

  return shardItems.find((it) => it.barcode === clean) ?? null;
}

/** 读取全量分片 + manifest 常规食品（专供全库单测与 scripts/audit-food-library.ts 使用） */
export async function loadAllShardedFoods(): Promise<FoodItem[]> {
  const manifest = await ensureCatalogManifest();
  const regulars = manifest ? unpackRegularRows(manifest) : [];
  const allShardIds = Array.from({ length: FOOD_SHARD_COUNT }, (_, i) => i);
  const shards = await Promise.all(allShardIds.map((sid) => ensureShardLoaded(sid)));
  const combined: FoodItem[] = [...regulars];
  for (const list of shards) {
    for (let i = 0; i < list.length; i++) combined.push(list[i]);
  }
  return combined;
}
