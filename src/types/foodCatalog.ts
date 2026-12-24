import type {
  BrandEntityKind,
  FoodCategory,
  FoodLibraryCategory,
  FoodSubCategory,
  GlycemicLevel,
} from './health';

/** 13 项细化品类紧凑枚举下标表（构建期与运行期共用，顺序不可随意变更） */
export const COMPACT_SUB_CATEGORIES: readonly FoodSubCategory[] = [
  '主食',
  '菜肴',
  '汤羹',
  '蔬菜',
  '水果',
  '肉禽',
  '海鲜',
  '蛋豆',
  '乳品',
  '饮料',
  '零食',
  '冰品',
  '调味',
] as const;

/** 5 大综合分类紧凑枚举下标表（构建期与运行期共用） */
export const COMPACT_LIBRARY_CATEGORIES: readonly FoodLibraryCategory[] = [
  '主食菜肴',
  '肉蛋蔬果',
  '快餐速食',
  '乳品饮品',
  '零食冰品',
] as const;

/** 7 类 FoodCategory 紧凑枚举下标表（构建期与运行期共用） */
export const COMPACT_FOOD_CATEGORIES: readonly FoodCategory[] = [
  '主食',
  '蛋白质',
  '蔬果',
  '饮品',
  '包装零食',
  '国际餐食',
  '快餐外食',
] as const;

/** GI 等级紧凑枚举下标表（-1 表示未标注） */
export const COMPACT_GI_LEVELS: readonly GlycemicLevel[] = ['low', 'medium', 'high'] as const;

/** 目录级单品牌/门店摘要（用于食品库一级列表零解包秒显） */
export interface CatalogBrandSummary {
  brand: string;
  brandKind: BrandEntityKind;
  count: number;
  minKcal: number;
  maxKcal: number;
  shardId: number;
  aliases?: string[];
}

/**
 * manifest.json 中的紧凑品牌/门店摘要元组：
 * [brand, shardItemCount, minKcal, maxKcal, shardId, aliases?]
 * 仅统计位于分片中的非核心条目（与 BUILTIN_FOOD_DB 核心库严格互斥），前端合并时可直接相加无重复计数。
 */
export type CompactBrandSummary = [
  brand: string,
  count: number,
  minKcal: number,
  maxKcal: number,
  shardId: number,
  aliases?: string[],
];

/**
 * 紧凑商品行元组（去掉重复品牌前缀与冗余英文别名，节省 ~45% 体积）：
 * - brandIdx === -1 表示无品牌常规食品
 * - giIdx === -1 表示未标注 GI
 */
export type CompactFoodRow = [
  id: string,
  shortName: string,
  brandIdx: number,
  originIdx: number,
  subCatIdx: number,
  libCatIdx: number,
  catIdx: number,
  isSnack: 0 | 1,
  kcal: number,
  protein: number,
  carbs: number,
  fat: number,
  sodiumMg: number,
  defG: number,
  healthyG: number,
  giIdx: number,
  barcode?: string | null,
  servingHint?: string | null,
  extraAliases?: string[] | null,
];

/** public/food-data/manifest.json 结构 */
export interface FoodCatalogManifest {
  version: string;
  stats: {
    totalItems: number;
    storeCount: number;
    brandCount: number;
    regularCount: number;
  };
  origins: string[];
  stores: CompactBrandSummary[];
  brands: CompactBrandSummary[];
  /** 饮品库专用紧凑品牌摘要（合并 store/brand，仅统计分片内非核心饮品条目，避免打开饮品库时拉取全量 32 分片） */
  drinkBrands?: CompactBrandSummary[];
  regulars: CompactFoodRow[];
}

/** public/food-data/shards/s-00..31.json 结构 */
export interface CompactShardFile {
  shardId: number;
  brands: string[];
  /** 与 brands 等长：1 = store（门店精选），0 = brand（品牌好物） */
  brandKinds: Array<0 | 1>;
  origins: string[];
  rows: CompactFoodRow[];
}

/** public/food-data/search-index.json 结构（32 位无符号位掩码倒排表） */
export interface FoodSearchIndex {
  version: string;
  /** token -> uint32 位掩码（第 b 位为 1 表示分片 b 含匹配条目） */
  tokenMask: Record<string, number>;
}

/** public/food-data/barcodes/b-00..15.json 结构（barcode -> shardId 轻量指针） */
export type BarcodeBucketMap = Record<string, number>;
