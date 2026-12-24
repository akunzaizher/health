import type { FoodItem, WaterDrinkCategory } from '../types/health';
import {
  BUILTIN_FOOD_DB,
  fuzzySearchFoods,
  getFoodSubCategory,
  isBeverageFoodItem,
  resolveBrandEntityKind,
  resolveFoodBrand,
} from '../data/foodDatabase';
import {
  isAllowedFoodItemByChineseBrand,
  searchCatalogAsync,
} from '../services/foodCatalogLoader';
import { sortDrinkLibrarySearchEntries } from './foodLibraryIndex';

export type BeverageTwoCharTag =
  | '乳饮'
  | '茶饮'
  | '咖啡'
  | '果汁'
  | '蔬汁'
  | '奶茶'
  | '饮料';

export const BEVERAGE_TWO_CHAR_TAGS: readonly BeverageTwoCharTag[] = [
  '乳饮',
  '茶饮',
  '咖啡',
  '果汁',
  '蔬汁',
  '奶茶',
  '饮料',
] as const;

export type DrinkLibrarySection = '品牌好物' | '常规饮品';

export const DRINK_LIBRARY_SECTIONS: readonly DrinkLibrarySection[] = [
  '品牌好物',
  '常规饮品',
] as const;

/**
 * 为每款饮品分配准确的二字标签：乳饮、茶饮、咖啡、果汁、蔬汁、奶茶、饮料。
 * 判定顺序保证混合饮品（如「厚乳拿铁」「2果3蔬酸奶」「羽衣甘蓝纤体瓶」「伯牙绝弦」）落入最精准品类。
 */
export function getBeverageTwoCharTag(item: FoodItem): BeverageTwoCharTag {
  const n = item.name;
  const brand = resolveFoodBrand(item) ?? '';
  const sub = getFoodSubCategory(item);

  // 1. 咖啡（仅显式「鸳鸯奶茶/咖啡奶茶」归入奶茶）
  if (
    !/鸳鸯奶茶|咖啡奶茶/.test(n) &&
    /咖啡|美式|拿铁|摩卡|卡布奇诺|玛奇朵|馥芮白|澳瑞白|星冰乐|冷萃|生椰拿铁|生酪拿铁|橙C美式|耶加雪菲|浓缩|coffee|latte|espresso|americano|cappuccino|mocha/i.test(
      n
    )
  ) {
    return '咖啡';
  }

  // 2. 奶茶（含现制轻乳茶/鲜奶茶/奶盖茶/波波牛乳/经典罐装奶茶）
  if (
    /奶茶|轻乳茶|乳茶|鲜奶茶|伯牙绝弦|桂馥兰香|花田乌龙|万里木兰|青青糯山|醒时春山|白雾红尘|寻香山茶|烤奶|波波牛乳|珍珠奶|芋泥波波|芝芝莓莓|芝士奶盖|奶盖茶|豆乳玉麒麟|厚乳炖奶|烧仙草|椰云|抹云|宝藏茶|抹茶奶绿|茉莉奶绿|阿萨姆奶茶|优乐美|香飘飘|杨枝甘露|甘露/.test(
      n
    ) ||
    (brand === '霸王茶姬' && !/纯茶|美式|咖啡|果茶|柠檬茶/.test(n))
  ) {
    return '奶茶';
  }

  // 3. 乳饮（乳制品与植物蛋白奶/奶昔）
  if (
    sub === '乳品' ||
    /牛奶|鲜奶|牛乳|纯奶|酸奶|发酵乳|开菲尔|脱脂奶|低脂奶|水牛奶|羊奶|牦牛奶|骆驼奶|乳酸菌|养乐多|益力多|优酸乳|AD钙奶|营养快线|旺仔牛奶|豆浆|豆奶|燕麦奶|椰奶|椰乳|椰汁|杏仁奶|杏仁露|核桃乳|核桃露|巴旦木露|植物奶|奶昔|奶啤|乳饮/.test(
      n
    )
  ) {
    return '乳饮';
  }

  // 4. 蔬汁（纯蔬汁及果蔬复合汁，排除蔬菜风味气泡水）
  if (
    /蔬菜汁|蔬汁|果蔬汁|蔬果汁|番茄汁|西红柿汁|胡萝卜汁|胡萝卜复合|胡萝卜果汁|混合橙胡萝卜|芹菜汁|羽衣甘蓝|苦瓜汁|青汁|甜菜根汁|蔬菜的浓汁|蔬菜饮料/.test(
      n
    ) &&
    !/气泡水|苏打水|汽水/.test(n)
  ) {
    return '蔬汁';
  }

  // 5. 果汁（排除果茶/气泡水/汽水/可乐）
  if (
    /果汁|橙汁|苹果汁|葡萄汁|桃汁|芒果汁|西柚汁|蔓越莓汁|蓝莓汁|石榴汁|樱桃汁|柠檬汁|青柠汁|菠萝汁|梨汁|西瓜汁|百香果汁|杨梅汁|山楂汁|椰子水|柠檬水|鲜榨|棒打鲜橙|满杯百香果|多肉葡萄|多肉青提|霸气橙子|霸气玉油柑|果饮|果昔|苹果醋|味全每日C|汇源|农夫果园|美汁源|果粒橙|纯果乐/.test(
      n
    ) &&
    !/茶|气泡|苏打|汽水|可乐/.test(n)
  ) {
    return '果汁';
  }

  // 6. 茶饮
  if (
    /茶|乌龙|绿茶|红茶|白茶|黑茶|普洱|茉莉|龙井|铁观音|大红袍|岩茶|玄米|大麦茶|菊花茶|花茶|凉茶|王老吉|加多宝|东方树叶|抹茶|酸梅汤|茶π|冰红茶|果茶|纯茶/.test(
      n
    )
  ) {
    return '茶饮';
  }

  // 7. 饮料（含包装饮用水/汽水/气泡水/运动饮料/功能饮料/酒精饮品等）
  return '饮料';
}

export type DrinkSearchEntry =
  | {
      kind: 'brand_group';
      brand: string;
      brandKind: 'store' | 'brand';
      count: number;
      minKcal: number;
      maxKcal: number;
      items: FoodItem[];
    }
  | {
      kind: 'single';
      item: FoodItem;
    };

/**
 * 饮品库搜索结果分组与排序：
 * - 同一品牌（无论 store/brand，例如星巴克）合并为单个品牌好物组；
 * - 无品牌常规饮品保持独立条目；
 * - 严格按「品牌好物 > 常规饮品」层级排序，各层内部保留相关性顺序。
 */
export function groupBeveragesForSearch(items: readonly FoodItem[]): DrinkSearchEntry[] {
  const brandIndexMap = new Map<string, number>();
  const entries: DrinkSearchEntry[] = [];

  for (const item of items) {
    const brand = resolveFoodBrand(item);
    if (!brand) {
      entries.push({ kind: 'single', item });
      continue;
    }
    const kcal = item.per100g.kcal;
    const existingIdx = brandIndexMap.get(brand);
    if (existingIdx !== undefined) {
      const group = entries[existingIdx] as Extract<DrinkSearchEntry, { kind: 'brand_group' }>;
      group.items.push(item);
      group.count = group.items.length;
      if (kcal < group.minKcal) group.minKcal = kcal;
      if (kcal > group.maxKcal) group.maxKcal = kcal;
      if (resolveBrandEntityKind(brand, item.brandKind) === 'store') {
        group.brandKind = 'store';
      }
    } else {
      brandIndexMap.set(brand, entries.length);
      entries.push({
        kind: 'brand_group',
        brand,
        brandKind: resolveBrandEntityKind(brand, item.brandKind),
        count: 1,
        minKcal: kcal,
        maxKcal: kcal,
        items: [item],
      });
    }
  }

  return sortDrinkLibrarySearchEntries(entries);
}

export const WATER_DRINK_CATEGORIES: ReadonlyArray<{
  id: WaterDrinkCategory;
  label: string;
}> = [
  { id: 'plain_water', label: '纯水' },
  { id: 'tea', label: '茶饮' },
  { id: 'coffee', label: '咖啡' },
  { id: 'dairy_plant', label: '乳饮' },
  { id: 'juice', label: '果蔬汁' },
  { id: 'soda_sports', label: '汽水' },
  { id: 'alcohol_other', label: '其他' },
];

export const WATER_DRINK_CATEGORY_LABEL_MAP: Record<WaterDrinkCategory, string> = {
  plain_water: '纯水',
  tea: '茶饮',
  coffee: '咖啡',
  dairy_plant: '乳饮',
  juice: '果蔬汁',
  soda_sports: '汽水',
  alcohol_other: '其他',
};

export function classifyBeverageCategory(item: FoodItem): WaterDrinkCategory {
  const n = item.name;
  const sub = getFoodSubCategory(item);

  if (/白开水|凉白开|温开水|冰水|矿泉水|纯净水|饮用天然水|天然水|山泉水|熟水|饮用水|蒸馏水|泉水|喝开水|神纤水|淡盐水|苏打水|气泡水|巴黎水|圣培露|普娜|芙丝|百岁山|怡宝.*(纯净|本优|怡宝露)|景田|昆仑山|依云|纯悦|冰露|恒大冰泉|泉阳泉|润田|天地精华|长白雪|涵养泉|优悦/.test(n)) {
    return 'plain_water';
  }
  if (/咖啡|美式|拿铁|摩卡|卡布奇诺|玛奇朵|馥芮白|澳瑞白|星冰乐|冷萃|生椰拿铁|coffee|latte|espresso/i.test(n)) {
    return 'coffee';
  }
  if (/啤酒|葡萄酒|红酒|白酒|清酒|米酒|果酒|梅酒|微醺|微醉|强零|高球|高杯|鸡尾酒|威士忌|伏特加|朗姆|白兰地|香槟|起泡酒|锐澳|rio|乌苏|青岛|百威|喜力|科罗娜/i.test(n)) {
    return 'alcohol_other';
  }
  if (
    sub === '乳品' ||
    /牛奶|鲜奶|牛乳|纯奶|豆浆|豆奶|燕麦奶|椰奶|椰乳|椰汁|杏仁奶|核桃乳|核桃露|杏仁露|巴旦木露|养乐多|乳酸菌|益力多|奶昔|AD钙奶|营养快线|旺仔牛奶|优酸乳|奶啤|乳饮/.test(n)
  ) {
    return 'dairy_plant';
  }
  if (/可乐|雪碧|芬达|七喜|美年达|激浪|汽水|汤力水|电解质|脉动|红牛|东鹏|魔爪|佳得乐|宝矿力|运动饮料|能量饮料|魔力氨基酸/.test(n)) {
    return 'soda_sports';
  }
  if (/果汁|果蔬汁|蔬果汁|橙汁|桃汁|苹果汁|葡萄汁|芒果汁|西柚汁|蔓越莓汁|蓝莓汁|石榴汁|樱桃汁|柠檬汁|青柠汁|番茄汁|胡萝卜汁|菠萝汁|梨汁|西瓜汁|百香果汁|椰子水|柠檬水|蜂蜜水|果饮|果昔|苹果醋/.test(n)) {
    return 'juice';
  }
  if (/茶|乌龙|绿茶|红茶|白茶|花茶|普洱|茉莉|冰红茶|凉茶|王老吉|加多宝|东方树叶|伯牙绝弦|多肉|杨枝甘露|甘露|轻乳茶|奶茶|柠檬茶|抹茶|大麦茶|菊花茶|酸梅汤/.test(n)) {
    return 'tea';
  }
  return 'alcohol_other';
}

let cachedBuiltinBeverages: FoodItem[] | null = null;
function getBuiltinBeverages(): FoodItem[] {
  if (!cachedBuiltinBeverages) {
    cachedBuiltinBeverages = BUILTIN_FOOD_DB.filter((item) => isBeverageFoodItem(item));
  }
  return cachedBuiltinBeverages;
}

export function getHydrationBeveragePool(customFoods: FoodItem[]): FoodItem[] {
  const customDrinks = customFoods.filter((item) => isBeverageFoodItem(item));
  if (customDrinks.length === 0) return getBuiltinBeverages();
  return [...customDrinks, ...getBuiltinBeverages()];
}

const PREFERRED_QUICK_DRINK_IDS: Record<WaterDrinkCategory, readonly string[]> = {
  plain_water: [
    'water-boiled',
    'water-cool-boiled',
    'water-mineral',
    'water-purified',
    'wtr-nf-red',
    'wtr-bss-570',
    'wtr-yb-pure',
    'water-soda-unsweet',
  ],
  tea: [
    'water-barley-tea',
    'water-chrysanthemum-tea',
    'wtr-yb-oolong',
  ],
  coffee: ['americano-breakfast'],
  dairy_plant: ['milk-pure', 'milk-skim', 'soy-milk-unsweet'],
  juice: [],
  soda_sports: ['water-electrolyte-plain', 'water-sparkling', 'snack-genki-sparkling', 'snack-cola'],
  alcohol_other: [],
};

export function getQuickDrinksForCategory(
  category: WaterDrinkCategory,
  customFoods: FoodItem[],
  limit = 8
): FoodItem[] {
  const pool = getHydrationBeveragePool(customFoods);
  const byId = new Map<string, FoodItem>();
  for (const item of pool) byId.set(item.id, item);

  const out: FoodItem[] = [];
  const used = new Set<string>();
  for (const id of PREFERRED_QUICK_DRINK_IDS[category]) {
    const hit = byId.get(id);
    if (hit && !used.has(hit.id)) {
      used.add(hit.id);
      out.push(hit);
    }
    if (out.length >= limit) return out;
  }

  for (const item of pool) {
    if (out.length >= limit) break;
    if (used.has(item.id)) continue;
    if (classifyBeverageCategory(item) !== category) continue;
    used.add(item.id);
    out.push(item);
  }
  return out;
}

export function getDefaultPlainWaterItem(): FoodItem {
  const found = getBuiltinBeverages().find((f) => f.id === 'water-boiled');
  if (found) return found;
  return {
    id: 'water-boiled',
    name: '白开水',
    origin: '全球',
    category: '饮品',
    subCategory: '饮料',
    libraryCategory: '乳品饮品',
    mealScopes: ['breakfast', 'lunch', 'dinner', 'late_night'],
    per100g: {
      kcal: 0,
      kj: 0,
      protein: 0,
      carbs: 0,
      fat: 0,
      saturatedFat: 0,
      transFat: 0,
      sugar: 0,
      sodiumMg: 0,
    },
    defaultServingG: 250,
    intlHealthyServingG: 250,
    servingHint: '1杯250ml',
    isSnack: false,
    giLevel: 'low',
  };
}

export function getDefaultDrinkForCategory(
  category: WaterDrinkCategory,
  customFoods: FoodItem[]
): FoodItem {
  if (category === 'plain_water') {
    return getDefaultPlainWaterItem();
  }
  const hits = getQuickDrinksForCategory(category, customFoods, 1);
  return hits[0] ?? getDefaultPlainWaterItem();
}

export function formatShortDrinkName(item: FoodItem): string {
  const brand = resolveFoodBrand(item);
  if (!brand) return item.name.replace(/（[^）]*）/g, '').trim() || item.name;
  return item.name;
}

export async function searchHydrationBeveragesAsync(
  query: string,
  customFoods: FoodItem[],
  category: WaterDrinkCategory | 'all' = 'all'
): Promise<{ items: FoodItem[]; offlineFallback: boolean }> {
  const q = query.trim();
  const localPool = getHydrationBeveragePool(customFoods);
  const customIdSet = new Set(customFoods.map((f) => f.id));

  const filterCat = (list: FoodItem[]) =>
    list.filter((item) => {
      if (!isBeverageFoodItem(item)) return false;
      if (!isAllowedFoodItemByChineseBrand(item, customIdSet)) return false;
      if (category !== 'all' && classifyBeverageCategory(item) !== category) return false;
      return true;
    });

  if (!q) {
    return {
      items: filterCat(localPool).slice(0, 120),
      offlineFallback: false,
    };
  }

  const res = await searchCatalogAsync(q, {
    customFoods,
    coreFoods: localPool,
  });
  const base = res.items.length > 0 ? res.items : fuzzySearchFoods(q, localPool);
  return {
    items: filterCat(base).slice(0, 120),
    offlineFallback: res.offlineFallback,
  };
}
