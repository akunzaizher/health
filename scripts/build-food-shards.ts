/**
 * 食品库真实数据采集、清洗、翻译、校验与分片编译管线（方案 A）：
 *
 * 产物输出至 public/food-data/：
 * - manifest.json            目录摘要 + 全部非核心常规食品（gzip <= 120 KB）
 * - search-index.json        uint32 32分片位掩码倒排索引
 * - shards/s-00..31.json     32 个紧凑商品分片（单分片 gzip <= 90 KB）
 * - barcodes/b-00..15.json   16 个条码轻量指针桶（barcode -> shardId）
 * - 全目录总 gzip <= 3.5 MB
 *
 * 原始数据源缓存至 .cache/food-sources/（已加入 .gitignore，支持断点重跑）。
 */
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import zlib from 'node:zlib';
import type {
  BrandEntityKind,
  FoodCategory,
  FoodItem,
  FoodLibraryCategory,
  FoodSubCategory,
  GlycemicLevel,
} from '../src/types/health';
import type {
  BarcodeBucketMap,
  CompactBrandSummary,
  CompactFoodRow,
  CompactShardFile,
  FoodCatalogManifest,
  FoodSearchIndex,
} from '../src/types/foodCatalog';
import {
  COMPACT_FOOD_CATEGORIES,
  COMPACT_GI_LEVELS,
  COMPACT_LIBRARY_CATEGORIES,
  COMPACT_SUB_CATEGORIES,
} from '../src/types/foodCatalog';
import {
  BUILTIN_FOOD_DB,
  compareFoodNamesByPinyin,
  getFoodLibraryCategory,
  getFoodLibrarySection,
  getFoodSubCategory,
  isBeverageFoodItem,
  resolveBrandEntityKind,
  resolveFoodBrand,
  stripBrandPrefixFromName,
} from '../src/data/foodDatabase';
import { toPinyinInfo } from '../src/data/pinyinDict';
import { resolveServingUnit } from '../src/utils/servingCopy';
import {
  BARCODE_BUCKET_COUNT,
  FOOD_SHARD_COUNT,
  hashBarcodeToBucket,
  hashBrandToShardId,
  normalizeCatalogFoodNameKey,
} from '../src/services/foodCatalogLoader';
import { resolveCanonicalEntity } from './catalog-pipeline/entityTaxonomy';
import {
  cleanNativeChineseProductName,
  translateFoodProductName,
} from './catalog-pipeline/foodTranslator';
import { validateCandidateNutrition } from './catalog-pipeline/nutritionValidator';
import { CN_REGULAR_SEEDS } from './catalog-pipeline/cnRegularSeeds';

const ROOT_DIR = process.cwd();
const CACHE_DIR = path.join(ROOT_DIR, '.cache', 'food-sources');
const OUT_DIR = path.join(ROOT_DIR, 'public', 'food-data');

const TARGET_REGULAR_COUNT = 1000;
const TARGET_BRAND_COUNT = 1000;
const TARGET_STORE_COUNT = 1000;
const EXISTING_ENTITY_TOPUP_TARGET = 25;
const NEW_STORE_SKU_CAP = 24;
const NEW_BRAND_SKU_CAP = 24;

// 体积硬门控预算（字节）
const BUDGET_MANIFEST_GZIP = 120 * 1024;
const BUDGET_MAX_SHARD_GZIP = 90 * 1024;
const BUDGET_TOTAL_GZIP = 3.5 * 1024 * 1024;

const USDA_DATASETS = {
  foundation: {
    url: 'https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_foundation_food_json_2025-04-24.zip',
    zipName: 'usda-foundation-2025.zip',
    extractDir: 'usda-foundation',
  },
  srLegacy: {
    url: 'https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_sr_legacy_food_json_2018-04.zip',
    zipName: 'usda-sr-legacy-2018.zip',
    extractDir: 'usda-sr-legacy',
  },
  branded: {
    url: 'https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_branded_food_json_2025-04-24.zip',
    zipName: 'usda-branded-2025.zip',
    extractDir: 'usda-branded',
  },
} as const;

interface RawCandidateItem {
  id: string;
  shortName: string;
  fullName: string;
  brand?: string;
  brandKind?: BrandEntityKind;
  brandAliases?: string[];
  origin: string;
  category: FoodCategory;
  subCategory: FoodSubCategory;
  libraryCategory: FoodLibraryCategory;
  isSnack: boolean;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  sodiumMg: number;
  defaultServingG: number;
  intlHealthyServingG: number;
  giLevel?: GlycemicLevel;
  barcode?: string;
  servingHint?: string;
  /** 仅写入 search-index.json 的原始英文检索词元（不写入分片以节省体积） */
  searchTokens: string[];
  /** 需要保留在商品里的精简别名 */
  extraAliases?: string[];
  sourcePriority: number; // 越小越优先
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function inferFoodCategory(sub: FoodSubCategory, isSnack: boolean): FoodCategory {
  if (isSnack || sub === '零食' || sub === '冰品') return '包装零食';
  if (sub === '饮料' || sub === '乳品') return '饮品';
  if (sub === '蔬菜' || sub === '水果') return '蔬果';
  if (sub === '肉禽' || sub === '海鲜' || sub === '蛋豆') return '蛋白质';
  return '主食';
}

function inferDefaultServingG(sub: FoodSubCategory, rawServing?: number): number {
  if (rawServing && Number.isFinite(rawServing) && rawServing >= 5 && rawServing <= 600) {
    return Math.round(rawServing);
  }
  switch (sub) {
    case '饮料':
      return 300;
    case '乳品':
      return 200;
    case '汤羹':
      return 300;
    case '调味':
      return 15;
    case '零食':
      return 35;
    case '冰品':
      return 80;
    case '水果':
    case '蔬菜':
      return 150;
    case '肉禽':
    case '海鲜':
    case '蛋豆':
      return 100;
    default:
      return 120;
  }
}

function inferGiLevel(sub: FoodSubCategory, carbs: number, fiber: number): GlycemicLevel {
  if (carbs < 8) return 'low';
  if (sub === '蔬菜' || sub === '肉禽' || sub === '海鲜' || sub === '蛋豆' || sub === '调味') {
    return 'low';
  }
  if (sub === '零食' || sub === '冰品') return carbs > 45 ? 'high' : 'medium';
  if (fiber >= 5) return 'low';
  if (carbs > 55) return 'high';
  return 'medium';
}

function extractEnglishTokens(text?: string | null): string[] {
  if (!text) return [];
  const words = text.toLowerCase().match(/[a-z0-9]{2,18}/g) ?? [];
  const stop = new Set(['and', 'the', 'with', 'for', 'from', 'inc', 'llc', 'ltd', 'corp', 'foods', 'food', 'natural', 'original', 'style', 'flavor', 'flavored']);
  return Array.from(new Set(words.filter((w) => !stop.has(w)))).slice(0, 8);
}

/** 构造并通过分类/单位/物理营养全量门控的候选条目 */
function buildValidatedCandidate(input: {
  id: string;
  shortName: string;
  brand?: string;
  brandKind?: BrandEntityKind;
  brandAliases?: string[];
  origin: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber?: number;
  sodiumMg: number;
  defaultServingG?: number;
  intlHealthyServingG?: number;
  barcode?: string;
  servingHint?: string;
  rawEnglishDesc?: string;
  extraAliases?: string[];
  explicitCategory?: FoodCategory;
  explicitSubCategory?: FoodSubCategory;
  explicitLibraryCategory?: FoodLibraryCategory;
  explicitIsSnack?: boolean;
  explicitGi?: GlycemicLevel;
  sourcePriority: number;
}): RawCandidateItem | null {
  const shortName = input.shortName.trim();
  if (shortName.length < 2) return null;

  const brand = input.brand?.trim() || undefined;
  const fullName =
    brand && !shortName.startsWith(brand) ? `${brand} ${shortName}` : shortName;

  const kcal = Math.round(input.kcal);
  const protein = round1(Math.max(0, input.protein));
  const carbs = round1(Math.max(0, input.carbs));
  const fat = round1(Math.max(0, input.fat));
  const sodiumMg = Math.round(Math.max(0, input.sodiumMg));
  const fiber = input.fiber ?? 0;

  const prelimServing = input.defaultServingG && input.defaultServingG > 0 ? Math.round(input.defaultServingG) : 100;
  const nutCheck = validateCandidateNutrition({
    name: fullName,
    kcal,
    protein,
    carbs,
    fat,
    fiber,
    sodiumMg,
    defaultServingG: prelimServing,
  });
  if (!nutCheck.ok) return null;

  // 先用临时对象跑现行分类器，保证 13 品类与 5 分类 100% 自洽
  const prelimCat: FoodCategory = input.explicitCategory ?? (input.explicitIsSnack ? '包装零食' : '主食');
  const prelimItem: FoodItem = {
    id: input.id,
    name: fullName,
    ...(brand ? { brand } : {}),
    ...(input.brandKind ? { brandKind: input.brandKind } : {}),
    origin: input.origin,
    category: prelimCat,
    ...(input.explicitSubCategory ? { subCategory: input.explicitSubCategory } : {}),
    ...(input.explicitLibraryCategory ? { libraryCategory: input.explicitLibraryCategory } : {}),
    mealScopes: ['lunch', 'dinner'],
    per100g: { kcal, kj: Math.round(kcal * 4.184), protein, carbs, fat, sodiumMg },
    defaultServingG: prelimServing,
    ...(input.servingHint ? { servingHint: input.servingHint } : {}),
    isSnack: Boolean(input.explicitIsSnack),
  };

  const subCategory = input.explicitSubCategory ?? getFoodSubCategory(prelimItem);
  const isSnack =
    input.explicitIsSnack !== undefined
      ? input.explicitIsSnack
      : subCategory === '零食' || subCategory === '冰品';
  const category = input.explicitCategory ?? inferFoodCategory(subCategory, isSnack);
  prelimItem.subCategory = subCategory;
  prelimItem.category = category;
  prelimItem.isSnack = isSnack;
  const libraryCategory = getFoodLibraryCategory(prelimItem);
  prelimItem.libraryCategory = libraryCategory;

  const defaultServingG = inferDefaultServingG(subCategory, input.defaultServingG);
  const intlHealthyServingG = input.intlHealthyServingG
    ? Math.round(input.intlHealthyServingG)
    : Math.min(defaultServingG, subCategory === '零食' ? 30 : subCategory === '冰品' ? 75 : defaultServingG);

  prelimItem.defaultServingG = defaultServingG;
  prelimItem.intlHealthyServingG = intlHealthyServingG;

  // 检验液态/固态单位与分类自洽（与 scripts/audit-food-library.ts 严格对齐，确保 0 审计异常）
  const unit = resolveServingUnit(prelimItem);
  const AUDIT_SOLID_SNACK =
    /硬糖|软糖|奶糖|(?<!无|0|零|低|少)糖果|棒棒糖|口香糖|饼干|曲奇|威化|薯片|蛋糕|面包|瑞士卷|酥|能量棒|蛋白棒|谷物棒|果冻|芝士条|奶酪棒|奶片|奶粉|蛋白粉|干酪|奶酪|黄油|芝士片/;
  const AUDIT_LIQUID =
    /饮|奶茶|咖啡|拿铁|摩卡|可可$|奶昔|星冰乐|热巧|冰沙|牛奶$|豆浆|豆奶|酸奶$|红茶|绿茶|乌龙|果茶|露$|冲泡|冲调/;
  const AUDIT_DRY_DRINK_MIX =
    /粉(?!色|红)|茶包|茶叶|胶囊|咖啡豆|挂耳|预混料|混合物|三合一|奶茶溶|速溶|热可可|含曲奇杯|1盒250g|1碗320g/;

  if (
    (subCategory === '乳品' || subCategory === '饮料') &&
    /硬糖|软糖|奶糖|(?<!无|0|零|低|少)糖果|饼干|威化|曲奇|薯片|棒棒糖|口香糖/.test(fullName) &&
    !AUDIT_LIQUID.test(fullName)
  ) {
    return null;
  }
  if (unit === 'ml' && AUDIT_SOLID_SNACK.test(fullName) && !AUDIT_LIQUID.test(fullName)) {
    return null;
  }
  if (unit === 'g' && subCategory === '饮料' && !AUDIT_DRY_DRINK_MIX.test(`${fullName} ${input.servingHint ?? ''}`)) {
    return null;
  }
  if (
    (subCategory === '零食' || subCategory === '主食' || subCategory === '肉禽' || subCategory === '海鲜' || subCategory === '蔬菜' || subCategory === '水果' || subCategory === '冰品') &&
    unit === 'ml' &&
    !/ml|毫升/i.test(input.servingHint ?? '')
  ) {
    return null;
  }
  if ((subCategory === '乳品' || subCategory === '饮料') && libraryCategory !== '乳品饮品') {
    return null;
  }
  if ((subCategory === '零食' || subCategory === '冰品') && libraryCategory === '乳品饮品') {
    return null;
  }

  // 清洗条码（仅保留合法 8-14 位数字）
  const cleanBarcode = input.barcode ? input.barcode.replace(/\D/g, '') : '';
  const validBarcode = cleanBarcode.length >= 8 && cleanBarcode.length <= 14 ? cleanBarcode : undefined;

  const searchTokens = new Set<string>();
  for (const t of extractEnglishTokens(input.rawEnglishDesc)) searchTokens.add(t);
  for (const a of input.brandAliases ?? []) {
    for (const t of extractEnglishTokens(a)) searchTokens.add(t);
  }
  for (const a of input.extraAliases ?? []) {
    for (const t of extractEnglishTokens(a)) searchTokens.add(t);
  }

  return {
    id: input.id,
    shortName,
    fullName,
    brand,
    brandKind: brand ? (input.brandKind ?? resolveBrandEntityKind(brand)) : undefined,
    brandAliases: input.brandAliases,
    origin: input.origin,
    category,
    subCategory,
    libraryCategory,
    isSnack,
    kcal,
    protein,
    carbs,
    fat,
    sodiumMg,
    defaultServingG,
    intlHealthyServingG,
    giLevel: input.explicitGi ?? inferGiLevel(subCategory, carbs, fiber),
    barcode: validBarcode,
    servingHint: input.servingHint,
    searchTokens: Array.from(searchTokens),
    extraAliases: input.extraAliases,
    sourcePriority: input.sourcePriority,
  };
}

/* ==================== 下载与解压辅助（本地缓存防重下） ==================== */

async function ensureDownloadedZip(url: string, zipName: string, extractDirName: string): Promise<string> {
  await fsp.mkdir(CACHE_DIR, { recursive: true });
  const zipPath = path.join(CACHE_DIR, zipName);
  const extractDir = path.join(CACHE_DIR, extractDirName);

  const findJsonInDir = (dir: string): string | null => {
    if (!fs.existsSync(dir)) return null;
    for (const entry of fs.readdirSync(dir)) {
      if (entry.toLowerCase().endsWith('.json')) return path.join(dir, entry);
    }
    return null;
  };

  const existingJson = findJsonInDir(extractDir);
  if (existingJson) {
    console.log(`[cache] 已命中解压缓存: ${path.basename(existingJson)}`);
    return existingJson;
  }

  if (!fs.existsSync(zipPath) || fs.statSync(zipPath).size < 1024) {
    console.log(`[download] 正在下载 ${url} ...`);
    const res = await fetch(url);
    if (!res.ok || !res.body) {
      throw new Error(`Download failed ${res.status}: ${url}`);
    }
    const tmpPath = `${zipPath}.part`;
    const fileStream = fs.createWriteStream(tmpPath);
    const reader = res.body.getReader();
    let downloaded = 0;
    let lastLogMb = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      downloaded += value.byteLength;
      if (!fileStream.write(value)) {
        await new Promise<void>((resolve) => fileStream.once('drain', resolve));
      }
      const mb = Math.floor(downloaded / (20 * 1024 * 1024));
      if (mb > lastLogMb) {
        lastLogMb = mb;
        console.log(`  ... ${(downloaded / (1024 * 1024)).toFixed(1)} MB`);
      }
    }
    await new Promise<void>((resolve, reject) => {
      fileStream.end(() => resolve());
      fileStream.on('error', reject);
    });
    await fsp.rename(tmpPath, zipPath);
    console.log(`[download] 完成 ${zipName} (${(downloaded / (1024 * 1024)).toFixed(1)} MB)`);
  }

  await fsp.mkdir(extractDir, { recursive: true });
  console.log(`[extract] 正在解压 ${zipName} -> ${extractDirName} ...`);
  execFileSync('tar', ['-xf', zipPath, '-C', extractDir], { stdio: 'inherit' });

  const jsonFile = findJsonInDir(extractDir);
  if (!jsonFile) {
    throw new Error(`No JSON file found after extracting ${zipPath}`);
  }
  return jsonFile;
}

/**
 * 低内存流式扫描大 JSON 数组（专用于 2.5 GB USDA Branded Foods JSON，峰值内存 < 150 MB）。
 * 找到顶层数组 `[` 后，按花括号深度与字符串转义状态切分出每个顶层 `{...}` 对象交给回调处理。
 */
async function streamJsonArrayObjects(
  jsonPath: string,
  onObject: (obj: Record<string, unknown>) => void
): Promise<number> {
  let count = 0;
  let inTopArray = false;
  let depth = 0;
  let inString = false;
  let escapeNext = false;
  const chunks: string[] = [];

  const stream = fs.createReadStream(jsonPath, { encoding: 'utf8', highWaterMark: 256 * 1024 });

  for await (const rawChunk of stream) {
    const chunk = rawChunk as string;
    let sliceStart = depth > 0 ? 0 : -1;

    for (let i = 0; i < chunk.length; i++) {
      const ch = chunk[i];

      if (!inTopArray) {
        if (ch === '[') {
          inTopArray = true;
        }
        continue;
      }

      if (inString) {
        if (escapeNext) {
          escapeNext = false;
        } else if (ch === '\\') {
          escapeNext = true;
        } else if (ch === '"') {
          inString = false;
        }
        continue;
      }

      if (ch === '"') {
        inString = true;
        continue;
      }

      if (ch === '{') {
        if (depth === 0) {
          sliceStart = i;
          chunks.length = 0;
        }
        depth += 1;
      } else if (ch === '}') {
        depth -= 1;
        if (depth === 0 && sliceStart >= 0) {
          chunks.push(chunk.slice(sliceStart, i + 1));
          const jsonText = chunks.join('');
          chunks.length = 0;
          sliceStart = -1;
          try {
            const parsed = JSON.parse(jsonText) as Record<string, unknown>;
            onObject(parsed);
            count += 1;
          } catch {
            // 忽略极个别损坏对象
          }
        }
      } else if (ch === ']' && depth === 0) {
        return count;
      }
    }

    if (depth > 0 && sliceStart >= 0) {
      chunks.push(chunk.slice(sliceStart));
    }
  }
  return count;
}

function extractUsdaNutrients(obj: Record<string, unknown>): {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber: number;
  sodiumMg: number;
} | null {
  let kcal = -1;
  let protein = -1;
  let carbs = -1;
  let fat = -1;
  let fiber = 0;
  let sodiumMg = 0;

  const list = obj.foodNutrients as Array<Record<string, unknown>> | undefined;
  if (Array.isArray(list)) {
    for (let i = 0; i < list.length; i++) {
      const fn = list[i];
      const nutrient = (fn.nutrient as Record<string, unknown> | undefined) ?? fn;
      const num = String(nutrient.number ?? nutrient.id ?? '');
      const unit = String(nutrient.unitName ?? '').toLowerCase();
      const rawVal = Number(fn.amount ?? fn.value);
      if (!Number.isFinite(rawVal) || rawVal < 0) continue;

      if ((num === '208' || num === '1008' || num === '957' || num === '958') && unit !== 'kj') {
        if (kcal < 0 || num === '208' || num === '1008') kcal = rawVal;
      } else if (num === '203' || num === '1003') {
        protein = rawVal;
      } else if (num === '205' || num === '1005') {
        carbs = rawVal;
      } else if (num === '204' || num === '1004') {
        fat = rawVal;
      } else if (num === '291' || num === '1079') {
        fiber = rawVal;
      } else if (num === '307' || num === '1093') {
        sodiumMg = unit === 'g' ? rawVal * 1000 : rawVal;
      }
    }
  }

  if (kcal < 0 || protein < 0 || carbs < 0 || fat < 0) return null;
  return { kcal, protein, carbs, fat, fiber, sodiumMg };
}

/* ==================== Open Food Facts 异步定点采集（CN + 欧亚主流商超） ==================== */

interface OffHitLite {
  code?: string;
  product_name?: string;
  product_name_en?: string;
  product_name_zh?: string;
  brands?: string[] | string;
  stores?: string[] | string;
  serving_quantity?: number | string;
  nutriments?: Record<string, unknown>;
}

/** 全球真实连锁商超/药妆/折扣店清单（通过 Open Food Facts 官方公开 Search-a-licious 接口按 stores 检索） */
const OFF_STORE_QUERIES: Array<{ storeSlug: string; canonicalBrand: string; origin: string; pageSize?: number }> = [
  // 英国
  { storeSlug: 'tesco', canonicalBrand: 'Tesco', origin: '英国' },
  { storeSlug: 'sainsbury', canonicalBrand: "Sainsbury's", origin: '英国' },
  { storeSlug: 'asda', canonicalBrand: 'Asda', origin: '英国' },
  { storeSlug: 'morrisons', canonicalBrand: 'Morrisons', origin: '英国' },
  { storeSlug: 'waitrose', canonicalBrand: '维特罗斯', origin: '英国' },
  { storeSlug: 'marks-spencer', canonicalBrand: '玛莎百货', origin: '英国' },
  { storeSlug: 'co-op', canonicalBrand: 'Co-op UK', origin: '英国' },
  { storeSlug: 'iceland', canonicalBrand: 'Iceland', origin: '英国' },
  { storeSlug: 'boots', canonicalBrand: 'Boots', origin: '英国' },
  { storeSlug: 'holland-barrett', canonicalBrand: 'Holland & Barrett', origin: '英国' },
  { storeSlug: 'ocado', canonicalBrand: 'Ocado', origin: '英国' },
  { storeSlug: 'greggs', canonicalBrand: 'Greggs', origin: '英国' },
  { storeSlug: 'farmfoods', canonicalBrand: 'Farmfoods', origin: '英国' },
  { storeSlug: 'nisa', canonicalBrand: 'Nisa', origin: '英国' },
  // 爱尔兰
  { storeSlug: 'dunnes-stores', canonicalBrand: 'Dunnes Stores', origin: '爱尔兰' },
  { storeSlug: 'centra', canonicalBrand: 'Centra', origin: '爱尔兰' },
  // 法国
  { storeSlug: 'carrefour', canonicalBrand: '家乐福', origin: '法国' },
  { storeSlug: 'auchan', canonicalBrand: '欧尚', origin: '法国' },
  { storeSlug: 'leclerc', canonicalBrand: 'E.Leclerc', origin: '法国' },
  { storeSlug: 'intermarche', canonicalBrand: 'Intermarché', origin: '法国' },
  { storeSlug: 'super-u', canonicalBrand: 'Système U', origin: '法国' },
  { storeSlug: 'casino', canonicalBrand: 'Casino', origin: '法国' },
  { storeSlug: 'monoprix', canonicalBrand: 'Casino', origin: '法国' },
  { storeSlug: 'picard', canonicalBrand: 'Picard', origin: '法国' },
  { storeSlug: 'biocoop', canonicalBrand: 'Biocoop', origin: '法国' },
  { storeSlug: 'cora', canonicalBrand: 'Cora', origin: '法国' },
  { storeSlug: 'grand-frais', canonicalBrand: 'Grand Frais', origin: '法国' },
  { storeSlug: 'la-vie-claire', canonicalBrand: 'La Vie Claire', origin: '法国' },
  { storeSlug: 'match', canonicalBrand: 'Supermarché Match', origin: '法国' },
  { storeSlug: 'g20', canonicalBrand: 'G20', origin: '法国' },
  // 德国与奥地利
  { storeSlug: 'rewe', canonicalBrand: 'REWE', origin: '德国' },
  { storeSlug: 'edeka', canonicalBrand: 'Edeka', origin: '德国' },
  { storeSlug: 'kaufland', canonicalBrand: 'Kaufland', origin: '德国' },
  { storeSlug: 'penny', canonicalBrand: 'Penny', origin: '德国' },
  { storeSlug: 'netto', canonicalBrand: 'Netto', origin: '德国' },
  { storeSlug: 'dm', canonicalBrand: 'dm', origin: '德国' },
  { storeSlug: 'rossmann', canonicalBrand: 'Rossmann', origin: '德国' },
  { storeSlug: 'alnatura', canonicalBrand: 'Alnatura', origin: '德国' },
  { storeSlug: 'lidl', canonicalBrand: 'Lidl', origin: '德国' },
  { storeSlug: 'aldi', canonicalBrand: '奥乐齐', origin: '德国' },
  { storeSlug: 'tegut', canonicalBrand: 'Tegut', origin: '德国' },
  { storeSlug: 'globus', canonicalBrand: 'Globus', origin: '德国' },
  { storeSlug: 'norma', canonicalBrand: 'Norma', origin: '德国' },
  { storeSlug: 'muller', canonicalBrand: 'Müller', origin: '德国' },
  { storeSlug: 'denns', canonicalBrand: "Denn's Biomarkt", origin: '德国' },
  { storeSlug: 'budni', canonicalBrand: 'Budni', origin: '德国' },
  { storeSlug: 'billa', canonicalBrand: 'Billa', origin: '奥地利' },
  { storeSlug: 'hofer', canonicalBrand: 'Hofer', origin: '奥地利' },
  { storeSlug: 'spar', canonicalBrand: 'SPAR', origin: '奥地利' },
  { storeSlug: 'mpreis', canonicalBrand: 'MPreis', origin: '奥地利' },
  // 瑞士
  { storeSlug: 'migros', canonicalBrand: 'Migros', origin: '瑞士' },
  { storeSlug: 'coop', canonicalBrand: 'Coop', origin: '瑞士' },
  { storeSlug: 'denner', canonicalBrand: 'Denner', origin: '瑞士' },
  { storeSlug: 'volg', canonicalBrand: 'Volg', origin: '瑞士' },
  { storeSlug: 'manor', canonicalBrand: 'Manor', origin: '瑞士' },
  // 西班牙与葡萄牙
  { storeSlug: 'mercadona', canonicalBrand: 'Mercadona', origin: '西班牙' },
  { storeSlug: 'dia', canonicalBrand: 'Dia', origin: '西班牙' },
  { storeSlug: 'eroski', canonicalBrand: 'Eroski', origin: '西班牙' },
  { storeSlug: 'el-corte-ingles', canonicalBrand: 'El Corte Inglés', origin: '西班牙' },
  { storeSlug: 'alcampo', canonicalBrand: 'Alcampo', origin: '西班牙' },
  { storeSlug: 'consum', canonicalBrand: 'Consum', origin: '西班牙' },
  { storeSlug: 'ahorramas', canonicalBrand: 'Ahorramas', origin: '西班牙' },
  { storeSlug: 'bonpreu', canonicalBrand: 'Bonpreu', origin: '西班牙' },
  { storeSlug: 'caprabo', canonicalBrand: 'Caprabo', origin: '西班牙' },
  { storeSlug: 'hiperdino', canonicalBrand: 'HiperDino', origin: '西班牙' },
  { storeSlug: 'gadis', canonicalBrand: 'Gadis', origin: '西班牙' },
  { storeSlug: 'froiz', canonicalBrand: 'Froiz', origin: '西班牙' },
  { storeSlug: 'masymas', canonicalBrand: 'Masymas', origin: '西班牙' },
  { storeSlug: 'continente', canonicalBrand: 'Continente', origin: '葡萄牙' },
  { storeSlug: 'pingo-doce', canonicalBrand: 'Pingo Doce', origin: '葡萄牙' },
  { storeSlug: 'minipreco', canonicalBrand: 'Minipreço', origin: '葡萄牙' },
  // 意大利
  { storeSlug: 'esselunga', canonicalBrand: 'Esselunga', origin: '意大利' },
  { storeSlug: 'conad', canonicalBrand: 'Conad', origin: '意大利' },
  { storeSlug: 'eurospin', canonicalBrand: 'Eurospin', origin: '意大利' },
  { storeSlug: 'pam', canonicalBrand: 'Pam Panorama', origin: '意大利' },
  { storeSlug: 'bennet', canonicalBrand: 'Bennet', origin: '意大利' },
  { storeSlug: 'tigros', canonicalBrand: 'Tigros', origin: '意大利' },
  { storeSlug: 'iper', canonicalBrand: 'Iper', origin: '意大利' },
  { storeSlug: 'crai', canonicalBrand: 'Crai', origin: '意大利' },
  { storeSlug: 'famila', canonicalBrand: 'Famila', origin: '意大利' },
  { storeSlug: 'todis', canonicalBrand: 'Todis', origin: '意大利' },
  // 荷兰与比利时
  { storeSlug: 'albert-heijn', canonicalBrand: 'Albert Heijn', origin: '荷兰' },
  { storeSlug: 'jumbo', canonicalBrand: 'Jumbo', origin: '荷兰' },
  { storeSlug: 'plus', canonicalBrand: 'Plus', origin: '荷兰' },
  { storeSlug: 'dirk', canonicalBrand: 'Dirk', origin: '荷兰' },
  { storeSlug: 'hoogvliet', canonicalBrand: 'Hoogvliet', origin: '荷兰' },
  { storeSlug: 'vomar', canonicalBrand: 'Vomar', origin: '荷兰' },
  { storeSlug: 'ekoplaza', canonicalBrand: 'Ekoplaza', origin: '荷兰' },
  { storeSlug: 'dekamarkt', canonicalBrand: 'Dekamarkt', origin: '荷兰' },
  { storeSlug: 'kruidvat', canonicalBrand: 'Kruidvat', origin: '荷兰' },
  { storeSlug: 'delhaize', canonicalBrand: 'Delhaize', origin: '比利时' },
  { storeSlug: 'colruyt', canonicalBrand: 'Colruyt', origin: '比利时' },
  { storeSlug: 'okay', canonicalBrand: 'OKay', origin: '比利时' },
  // 波兰与北欧
  { storeSlug: 'biedronka', canonicalBrand: 'Biedronka', origin: '波兰' },
  { storeSlug: 'zabka', canonicalBrand: 'Żabka', origin: '波兰' },
  { storeSlug: 'dino', canonicalBrand: 'Dino', origin: '波兰' },
  { storeSlug: 'lewiatan', canonicalBrand: 'Lewiatan', origin: '波兰' },
  { storeSlug: 'stokrotka', canonicalBrand: 'Stokrotka', origin: '波兰' },
  { storeSlug: 'ica', canonicalBrand: 'ICA', origin: '瑞典' },
  { storeSlug: 'willys', canonicalBrand: 'Willys', origin: '瑞典' },
  { storeSlug: 'hemkop', canonicalBrand: 'Hemköp', origin: '瑞典' },
  { storeSlug: 'city-gross', canonicalBrand: 'City Gross', origin: '瑞典' },
  { storeSlug: 'rema-1000', canonicalBrand: 'REMA 1000', origin: '挪威' },
  { storeSlug: 'meny', canonicalBrand: 'Meny', origin: '挪威' },
  { storeSlug: 's-market', canonicalBrand: 'S-Market', origin: '芬兰' },
  { storeSlug: 'k-market', canonicalBrand: 'K-Market', origin: '芬兰' },
  { storeSlug: 'fotex', canonicalBrand: 'Føtex', origin: '丹麦' },
  // 澳新、加拿大、南非、亚洲
  { storeSlug: 'woolworths', canonicalBrand: 'Woolworths', origin: '澳大利亚' },
  { storeSlug: 'coles', canonicalBrand: 'Coles', origin: '澳大利亚' },
  { storeSlug: 'iga', canonicalBrand: 'IGA', origin: '澳大利亚' },
  { storeSlug: 'harris-farm', canonicalBrand: 'Harris Farm', origin: '澳大利亚' },
  { storeSlug: 'countdown', canonicalBrand: 'Countdown', origin: '新西兰' },
  { storeSlug: 'new-world', canonicalBrand: 'New World', origin: '新西兰' },
  { storeSlug: 'paknsave', canonicalBrand: "PAK'nSAVE", origin: '新西兰' },
  { storeSlug: 'loblaws', canonicalBrand: 'Loblaws', origin: '加拿大' },
  { storeSlug: 'sobeys', canonicalBrand: 'Sobeys', origin: '加拿大' },
  { storeSlug: 'metro', canonicalBrand: 'Metro Canada', origin: '加拿大' },
  { storeSlug: 'farm-boy', canonicalBrand: 'Farm Boy', origin: '加拿大' },
  { storeSlug: 'longos', canonicalBrand: "Longo's", origin: '加拿大' },
  { storeSlug: 'save-on-foods', canonicalBrand: 'Save-On-Foods', origin: '加拿大' },
  { storeSlug: 'freshco', canonicalBrand: 'FreshCo', origin: '加拿大' },
  { storeSlug: 'food-basics', canonicalBrand: 'Food Basics', origin: '加拿大' },
  { storeSlug: 'shoppers-drug-mart', canonicalBrand: 'Shoppers Drug Mart', origin: '加拿大' },
  { storeSlug: 'giant-tiger', canonicalBrand: 'Giant Tiger', origin: '加拿大' },
  { storeSlug: 'pick-n-pay', canonicalBrand: 'Pick n Pay', origin: '南非' },
  { storeSlug: 'checkers', canonicalBrand: 'Checkers', origin: '南非' },
  { storeSlug: 'fairprice', canonicalBrand: 'FairPrice', origin: '新加坡' },
  { storeSlug: 'cold-storage', canonicalBrand: 'Cold Storage', origin: '新加坡' },
  { storeSlug: 'sheng-siong', canonicalBrand: 'Sheng Siong', origin: '新加坡' },
  { storeSlug: 'parknshop', canonicalBrand: '百佳超市', origin: '中国香港' },
  { storeSlug: 'wellcome', canonicalBrand: '惠康超市', origin: '中国香港' },
  { storeSlug: 'aeon', canonicalBrand: '永旺', origin: '日本' },
  { storeSlug: 'seiyu', canonicalBrand: 'Seiyu', origin: '日本' },
  { storeSlug: 'ito-yokado', canonicalBrand: 'Ito-Yokado', origin: '日本' },
  { storeSlug: 'seijo-ishii', canonicalBrand: 'Seijo Ishii', origin: '日本' },
  { storeSlug: 'kaldi', canonicalBrand: 'Kaldi', origin: '日本' },
  { storeSlug: 'gyomu-super', canonicalBrand: 'Gyomu Super', origin: '日本' },
  { storeSlug: 'emart', canonicalBrand: 'Emart', origin: '韩国' },
  { storeSlug: 'lotte-mart', canonicalBrand: 'Lotte Mart', origin: '韩国' },
  { storeSlug: 'homeplus', canonicalBrand: 'Homeplus', origin: '韩国' },
];

async function fetchSearchALiciousWithRetry(url: string): Promise<{ hits?: OffHitLite[] } | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 14000);
      const res = await fetch(url, {
        headers: { 'User-Agent': 'VitalLiteHealthCatalogBuilder/1.0' },
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (res.ok) {
        return (await res.json()) as { hits?: OffHitLite[] };
      }
    } catch {
      await new Promise((r) => setTimeout(r, 350 * (attempt + 1)));
    }
  }
  return null;
}

async function loadOffApiProducts(): Promise<
  Array<{ product: OffHitLite; canonicalBrand: string; origin: string }>
> {
  await fsp.mkdir(CACHE_DIR, { recursive: true });
  const cacheFile = path.join(CACHE_DIR, 'off-sal-stores-v2.json');
  if (fs.existsSync(cacheFile)) {
    const cached = JSON.parse(await fsp.readFile(cacheFile, 'utf8')) as Array<{
      product: OffHitLite;
      canonicalBrand: string;
      origin: string;
    }>;
    console.log(`[cache] 已命中 OFF Search-a-licious 全球商超缓存: ${cached.length} 条原始商品`);
    return cached;
  }

  const fields = 'code,product_name,product_name_en,product_name_zh,brands,stores,serving_quantity,nutriments';
  const collected: Array<{ product: OffHitLite; canonicalBrand: string; origin: string }> = [];

  // 并发度 4 稳定拉取 140+ 家全球真实商超/药妆/便利店商品
  let cursor = 0;
  let doneCount = 0;
  const worker = async () => {
    while (cursor < OFF_STORE_QUERIES.length) {
      const q = OFF_STORE_QUERIES[cursor++];
      const url = `https://search.openfoodfacts.org/search?q=stores:${encodeURIComponent(q.storeSlug)}&page_size=${q.pageSize ?? 70}&fields=${fields}`;
      const data = await fetchSearchALiciousWithRetry(url);
      for (const hit of data?.hits ?? []) {
        collected.push({ product: hit, canonicalBrand: q.canonicalBrand, origin: q.origin });
      }
      doneCount += 1;
      if (doneCount % 35 === 0) {
        console.log(`  [off-sal] 已采集 ${doneCount}/${OFF_STORE_QUERIES.length} 家商超，累计 ${collected.length} 条`);
      }
    }
  };
  await Promise.all(Array.from({ length: 4 }, () => worker()));
  console.log(`[off-sal] 全球商超拉取总计: ${collected.length} 条`);

  await fsp.writeFile(cacheFile, JSON.stringify(collected));
  return collected;
}

function parseOffCandidate(
  p: OffHitLite,
  forcedStoreBrand: string,
  origin: string,
  seq: number
): RawCandidateItem | null {
  const nut = p.nutriments;
  if (!nut) return null;
  const kcal = Number(nut['energy-kcal_100g'] ?? nut['energy-kcal']);
  const protein = Number(nut.proteins_100g ?? nut.proteins);
  const carbs = Number(nut.carbohydrates_100g ?? nut.carbohydrates);
  const fat = Number(nut.fat_100g ?? nut.fat);
  const fiber = Number(nut.fiber_100g ?? 0) || 0;
  let sodiumMg = Number(nut.sodium_100g ?? 0) * 1000;
  if (!Number.isFinite(sodiumMg) || sodiumMg <= 0) {
    const saltG = Number(nut.salt_100g ?? 0);
    sodiumMg = Number.isFinite(saltG) && saltG > 0 ? saltG * 400 : 0;
  }
  if (!Number.isFinite(kcal) || !Number.isFinite(protein) || !Number.isFinite(carbs) || !Number.isFinite(fat)) {
    return null;
  }

  const brandList = Array.isArray(p.brands)
    ? p.brands.map((b) => String(b).replace(/^[a-z]{2}:/i, '').trim())
    : String(p.brands ?? '')
        .split(',')
        .map((b) => b.trim());
  const primaryBrand = brandList.find(Boolean) ?? '';

  // 确认商品归属该商超（若是知名第三方品牌如可口可乐/雀巢，不强行挂到商超；归给其自有品牌或直接归并）
  const resolved = resolveCanonicalEntity(primaryBrand, primaryBrand, [forcedStoreBrand]);
  const isStoreMatch =
    !resolved ||
    resolved.brand === forcedStoreBrand ||
    resolved.kind === 'store' ||
    primaryBrand.toLowerCase().includes(forcedStoreBrand.toLowerCase().split(' ')[0]);
  const finalBrand = isStoreMatch ? forcedStoreBrand : resolved.brand;
  const finalKind: BrandEntityKind = isStoreMatch ? 'store' : resolved.kind;

  const rawZh = (p.product_name_zh ?? '').trim();
  const rawEn = (p.product_name_en ?? '').trim();
  const rawName = (p.product_name ?? '').trim();

  let shortName: string | null = null;
  if (rawZh && /[\u4e00-\u9fff]{2}/.test(rawZh)) {
    shortName = cleanNativeChineseProductName(rawZh, finalBrand);
  }
  if (!shortName && rawName && /[\u4e00-\u9fff]{2}/.test(rawName)) {
    shortName = cleanNativeChineseProductName(rawName, finalBrand);
  }
  if (!shortName && rawEn) {
    shortName = translateFoodProductName(rawEn, undefined, primaryBrand || finalBrand);
  }
  if (!shortName && rawName) {
    shortName = translateFoodProductName(rawName, undefined, primaryBrand || finalBrand);
  }
  if (!shortName) return null;

  const servingQ = Number(p.serving_quantity);
  return buildValidatedCandidate({
    id: `off-${seq}`,
    shortName,
    brand: finalBrand,
    brandKind: finalKind,
    brandAliases: resolved && resolved.brand === finalBrand ? resolved.aliases : [finalBrand],
    origin,
    kcal,
    protein,
    carbs,
    fat,
    fiber,
    sodiumMg,
    defaultServingG: Number.isFinite(servingQ) && servingQ > 0 ? servingQ : undefined,
    barcode: p.code,
    rawEnglishDesc: rawEn || rawName,
    sourcePriority: origin.startsWith('中国') ? 18 : 22,
  });
}

/* ==================== 索引构建与打包输出 ==================== */

function addSearchIndexTokensForItem(
  tokenMask: Map<string, number>,
  shardBit: number,
  name: string,
  brand?: string,
  extraTokens?: readonly string[]
) {
  const mark = (tok: string) => {
    const k = tok.trim().toLowerCase();
    if (!k) return;
    tokenMask.set(k, ((tokenMask.get(k) ?? 0) | shardBit) >>> 0);
  };

  const sources = [name, brand ?? ''].filter(Boolean);
  for (const text of sources) {
    const cjkRuns = text.match(/[\u4e00-\u9fff]+/g) ?? [];
    for (const run of cjkRuns) {
      if (run.length === 1) {
        mark(run);
      } else {
        // 索引全部唯一中文单字与 2-gram，保证任意单字（如「汁」「茶」「饼」）及子串召回不漏分片
        for (const ch of run) {
          mark(ch);
        }
        for (let i = 0; i < run.length - 1; i++) {
          mark(run.slice(i, i + 2));
        }
        const py = toPinyinInfo(run);
        if (py.initials.length >= 2 && py.initials.length <= 8) {
          mark(py.initials);
        }
      }
    }
    const ascii = text.toLowerCase().match(/[a-z0-9]{2,16}/g) ?? [];
    for (const w of ascii) mark(w);
  }
  if (extraTokens) {
    for (const t of extraTokens) mark(t);
  }
}

function toCompactRow(
  item: RawCandidateItem,
  brandIdx: number,
  originIdx: number
): CompactFoodRow {
  const subIdx = COMPACT_SUB_CATEGORIES.indexOf(item.subCategory);
  const libIdx = COMPACT_LIBRARY_CATEGORIES.indexOf(item.libraryCategory);
  const catIdx = COMPACT_FOOD_CATEGORIES.indexOf(item.category);
  const giIdx = item.giLevel ? COMPACT_GI_LEVELS.indexOf(item.giLevel) : -1;

  const row: CompactFoodRow = [
    item.id,
    item.shortName,
    brandIdx,
    originIdx,
    subIdx >= 0 ? subIdx : 1,
    libIdx >= 0 ? libIdx : 0,
    catIdx >= 0 ? catIdx : 0,
    item.isSnack ? 1 : 0,
    item.kcal,
    item.protein,
    item.carbs,
    item.fat,
    item.sodiumMg,
    item.defaultServingG,
    item.intlHealthyServingG,
    giIdx,
  ];
  const hasBarcode = Boolean(item.barcode);
  const hasHint = Boolean(item.servingHint);
  const hasAliases = Boolean(item.extraAliases && item.extraAliases.length > 0);
  if (hasBarcode || hasHint || hasAliases) {
    row.push(item.barcode ?? null);
  }
  if (hasHint || hasAliases) {
    row.push(item.servingHint ?? null);
  }
  if (hasAliases) {
    row.push(item.extraAliases ?? null);
  }
  return row;
}

async function loadLegacyOnlineItems(): Promise<FoodItem[]> {
  const out: FoodItem[] = [];
  // 迁出前端主包的次级品牌库（零删除，全部保留写入 public/food-data/ 分片与常规增补）
  const wave2Path = path.join(ROOT_DIR, 'scripts', 'catalog-pipeline', 'brandProductsWave2.ts');
  if (fs.existsSync(wave2Path)) {
    const m = (await import('./catalog-pipeline/brandProductsWave2')) as {
      BRAND_PRODUCTS_WAVE2: FoodItem[];
    };
    out.push(...m.BRAND_PRODUCTS_WAVE2);
  }
  const snacksPath = path.join(ROOT_DIR, 'scripts', 'catalog-pipeline', 'catalogSnacksIce2000.ts');
  if (fs.existsSync(snacksPath)) {
    const m = (await import('./catalog-pipeline/catalogSnacksIce2000')) as {
      CATALOG_SNACKS_ICE_2000: FoodItem[];
    };
    out.push(...m.CATALOG_SNACKS_ICE_2000);
  }

  // 任务 4 之后旧线上大文件迁至 scripts/catalog-pipeline/legacyOnlineSeeds.ts；之前仍在 src/data/catalogOnline10k.ts
  const migratedPath = path.join(ROOT_DIR, 'scripts', 'catalog-pipeline', 'legacyOnlineSeeds.ts');
  if (fs.existsSync(migratedPath)) {
    const mod = (await import('./catalog-pipeline/legacyOnlineSeeds')) as {
      CATALOG_ONLINE_10K: FoodItem[];
    };
    out.push(...mod.CATALOG_ONLINE_10K);
  } else {
    const origPath = path.join(ROOT_DIR, 'src', 'data', 'catalogOnline10k.ts');
    if (fs.existsSync(origPath)) {
      const mod = (await import('../src/data/catalogOnline10k')) as {
        CATALOG_ONLINE_10K: FoodItem[];
      };
      out.push(...mod.CATALOG_ONLINE_10K);
    }
  }
  return out;
}

async function main() {
  const startMs = Date.now();
  console.log('=== 食品库真实数据扩充与 32 分片编译流水线 ===');

  // 1. 拆分内置手编核心 (2,296 条) 与旧线上清洗条目 (7,717 条)
  const coreItems = BUILTIN_FOOD_DB.filter((f) => !f.id.startsWith('on10k-'));
  const legacyOnlineItems = await loadLegacyOnlineItems();
  console.log(`[base] 内置手编核心: ${coreItems.length} 条 | 既有已清洗线上: ${legacyOnlineItems.length} 条`);

  // 全局去重集合（核心库条目先占坑，保证分片与核心库 0 重叠）
  const usedIds = new Set<string>();
  const usedNames = new Set<string>();
  const usedBarcodes = new Set<string>();

  const coreBrandCounts = new Map<string, number>();
  const existingStoreSet = new Set<string>();
  const existingBrandSet = new Set<string>();
  let coreRegularCount = 0;

  for (const item of coreItems) {
    usedIds.add(item.id);
    usedNames.add(normalizeCatalogFoodNameKey(item.name));
    if (item.barcode) usedBarcodes.add(item.barcode.replace(/\D/g, ''));

    const brand = resolveFoodBrand(item);
    if (!brand) {
      coreRegularCount += 1;
    } else {
      coreBrandCounts.set(brand, (coreBrandCounts.get(brand) ?? 0) + 1);
      const kind = resolveBrandEntityKind(brand, item.brandKind);
      if (kind === 'store') existingStoreSet.add(brand);
      else existingBrandSet.add(brand);
    }
  }

  // 2. 清洗并保留既有线上条目进入分片/常规池（对旧 on10k-* 严格过滤乱码机翻与错误营养值，重跑最新分类器）
  const ON10K_REJECT_RE =
    /[\u00c0-\u024f\u0400-\u04ff\u3040-\u30ff\uac00-\ud7af]|\d+\s*氯|(\([^)]*$|^[^(]*\)|（[^）]*$|^[^（]*）)|肝素受体|井字游戏|最有价值球员|普京|自营车|水净化剂|投注筹码|补零|咬鸡蛋|升壳|风格潜艇|意大利.*子$|仍然柠檬水|闪闪发光|所有免费|饮食(?!纤维)|旧自然|绍德|加莱塔|帕洛米塔斯|罗洛斯|佩丘加|阿尔巴科拉|贝比达|弗雷萨|卡马龙|伊兹加拉|弗里特基|瓦尔祖塔特|洛迪·|大井大茶|孝杰|占蓬|乌龙门|福库虾饺|哈戈|努耶斯|弗兰博埃萨|米尔蒂洛|乔托·莫斯|德拉吉|提利比比|鳄鱼皮克|德拉戈洛|可可巴哈|迈阿密皮克|施瓦普|维斯帕|巴拉巴拉|米卡米|胜町|要点\s*-|随机混合|焦糖床上|水果公园|调整后的|大份额|市场、面食|不加糖的|原味鸡肉味|可爱的热|佩里戈尔|格拉瓦德|麦提莎弗兰博兹|阿尔门德拉斯|菲纳斯·希尔巴斯|卡内拉|阿曼德斯|塞威特|蒂姆·霍顿斯|保加利亚利亚酸奶|Mkp2|Lt2x|\bGR\b|\bPk\b|Parteno|Kundeki|Kako Saya|Mmmax|Choc&Choc|Jagariko|Jagabee|Ristretto|香草味鸡蛋奶油|鱼炸玉米饼调味料、鱼炸玉米饼|烧烤浸汉堡王|饼干山姆俱乐部|纸盒汤日清波莱特|日清汤|大份额比萨|汉堡排焙煎咖哩|拉面纱丽|维罗纳咖啡馆|海盐醋爆米花.*M与S|瓦尔祖塔特|帕拉·密罗达斯|德·波洛|德帕沃|阿吞·布兰科|萨博尔·阿韦纳|巴哈·恩·索迪奥|康格拉达斯|梅迪亚诺|阿苏卡尔|特鲁斯考科|杜泽|萨拉塔|作者：|主食餐点|烟200克|斯瓦克托|精灵零|熔体混合物|梅尔蒂基斯|山核桃之夜|梅奥$|拉卡卡韦特|、塔克$/i;
  const ALLOWED_DUP_RE = /六个核桃核桃|嘎吱嘎吱|皮里皮里|佩里佩里|古斯古斯|多多|波波|桃桃|芒芒|芝芝|汁汁/;

  const preservedShardItems: RawCandidateItem[] = [];
  const preservedRegularItems: RawCandidateItem[] = [];
  const legacyBrandCounts = new Map<string, number>();
  let rejectedLegacyCount = 0;

  for (const item of legacyOnlineItems) {
    const isOn10k = item.id.startsWith('on10k-');
    const brand = resolveFoodBrand(item) ?? undefined;
    let rawShort = brand ? stripBrandPrefixFromName(item.name, brand) : item.name;
    let cleanShort = rawShort.trim();

    if (isOn10k) {
      if (ON10K_REJECT_RE.test(item.name) || ON10K_REJECT_RE.test(cleanShort)) {
        rejectedLegacyCount += 1;
        continue;
      }
      // 过滤多段中点外语音译（如「X·Y·Z」）或不含常见中文食品词的中点音译
      if (
        (cleanShort.match(/·/g)?.length ?? 0) >= 2 ||
        (/·/.test(cleanShort) &&
          !/(?:茶|奶|咖啡|果|汁|饼|糕|糖|面|饭|粥|汤|鸡|牛|猪|鱼|虾|肉|豆|芝士|巧克力|草莓|芒果|葡萄|桃|柠檬|抹茶|燕麦|坚果|原味|香草|焦糖|薯片|可乐)/.test(
            cleanShort
          ))
      ) {
        rejectedLegacyCount += 1;
        continue;
      }
      // 清洗常见格式瑕疵与知名产品规范译名
      cleanShort = cleanShort
        .replace(/^双人双人冰淇淋$/, '经典双奶双糖冰淇淋')
        .replace(/^意大利婚礼$/, '意式婚礼浓汤')
        .replace(/蛋黄酱酱/g, '蛋黄酱')
        .replace(/\(([^()]+)\)/g, '（$1）')
        .replace(/（(\d+g装)）\s*（\1）/g, '（$1）')
        .replace(/消化（饼干）（原味）/g, '原味消化饼干')
        .replace(/消化（饼干）（淡）/g, '低脂消化饼干')
        .replace(/\s*-\s*$/g, '')
        .replace(/^\s*-\s*/g, '')
        .replace(/\s*-\s*\d+\s*G$/i, '')
        .replace(/\s*（100G）$/i, '')
        .replace(/\s+/g, ' ')
        .trim();
      // 去掉前置重量 + 重复品牌（如「160 克哈瑞宝巧克力棉花糖」->「巧克力棉花糖」）
      if (brand && /^\d+\s*(?:克|g)/i.test(cleanShort)) {
        cleanShort = cleanShort
          .replace(/^\d+\s*(?:克|g)\s*/i, '')
          .replace(new RegExp(brand.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'), '')
          .trim();
      }
      // 液态饮料误标「（330g装）」统一规范为「（330ml）」
      if (
        item.per100g.kcal < 120 &&
        /(?:可乐|雪碧|芬达|汽水|茶|汁|奶|水|咖啡|啤酒|饮)/.test(cleanShort) &&
        !/饼干|蛋糕|糖|奶酪|芝士|麦片|燕麦|巧克力豆/.test(cleanShort)
      ) {
        cleanShort = cleanShort.replace(/（(\d+)g装）/g, '（$1ml）');
      }
      // 折叠重复词（如「酱油酱油酱油」「巧克力巧克力」「牛奶牛奶」「芝士芝士」）
      if (!ALLOWED_DUP_RE.test(cleanShort)) {
        cleanShort = cleanShort.replace(/([\u4e00-\u9fff]{2,4})\1+/g, '$1');
      }
      // 清洗后至少含 2 个汉字且不是裸品牌重复
      const cjkLen = (cleanShort.match(/[\u4e00-\u9fff]/g) ?? []).length;
      if (cjkLen < 2 || (brand && cleanShort === brand)) {
        rejectedLegacyCount += 1;
        continue;
      }
      // 营养数据强复核（拦截 NFC橙汁 5kcal、维他命水 138kcal、原味可乐 17kcal 等脏数据）
      if (
        (/100%.*橙汁|NFC橙汁/.test(item.name) && item.per100g.kcal < 25) ||
        (/维他命水/.test(item.name) && item.per100g.kcal > 80)
      ) {
        rejectedLegacyCount += 1;
        continue;
      }
      const legacyNutCheck = validateCandidateNutrition({
        name: brand && !cleanShort.startsWith(brand) ? `${brand} ${cleanShort}` : cleanShort,
        kcal: item.per100g.kcal,
        protein: item.per100g.protein,
        carbs: item.per100g.carbs,
        fat: item.per100g.fat,
        sodiumMg: item.per100g.sodiumMg ?? 0,
        defaultServingG: Math.min(item.defaultServingG, 600),
      });
      if (!legacyNutCheck.ok) {
        rejectedLegacyCount += 1;
        continue;
      }
    }

    const unpackedFullName =
      brand && !cleanShort.startsWith(brand) ? `${brand} ${cleanShort}` : cleanShort;
    const norm = normalizeCatalogFoodNameKey(item.name);
    const unpackedNorm = normalizeCatalogFoodNameKey(unpackedFullName);
    if (usedIds.has(item.id) || usedNames.has(norm) || usedNames.has(unpackedNorm)) continue;
    usedIds.add(item.id);
    usedNames.add(norm);
    usedNames.add(unpackedNorm);

    const rawBc = item.barcode ? item.barcode.replace(/\D/g, '') : '';
    let barcode: string | undefined;
    if (rawBc.length >= 8 && rawBc.length <= 14 && !usedBarcodes.has(rawBc)) {
      usedBarcodes.add(rawBc);
      barcode = rawBc;
    }

    // 用最新分类器重算 subCategory 与 libraryCategory，保证旧条目与新规则完全一致
    const freshItem: FoodItem = {
      ...item,
      name: unpackedFullName,
      subCategory: undefined,
      libraryCategory: undefined,
    };
    const subCategory = getFoodSubCategory(freshItem);
    const libraryCategory = getFoodLibraryCategory({ ...freshItem, subCategory });
    const kind = brand ? resolveBrandEntityKind(brand, item.brandKind) : undefined;
    const defaultServingG =
      item.defaultServingG > 600
        ? subCategory === '饮料'
          ? /矿泉水|纯净水|饮用水/.test(unpackedFullName)
            ? 500
            : 330
          : 250
        : item.defaultServingG;
    const intlHealthyServingG = Math.min(item.intlHealthyServingG ?? defaultServingG, defaultServingG);

    const searchTokens = new Set<string>();
    for (const a of item.aliases ?? []) {
      for (const t of extractEnglishTokens(a)) searchTokens.add(t);
    }

    const row: RawCandidateItem = {
      id: item.id,
      shortName: cleanShort,
      fullName: unpackedFullName,
      brand,
      brandKind: kind,
      origin: item.origin ?? '全球',
      category: item.category,
      subCategory,
      libraryCategory,
      isSnack: Boolean(item.isSnack),
      kcal: item.per100g.kcal,
      protein: item.per100g.protein,
      carbs: item.per100g.carbs,
      fat: item.per100g.fat,
      sodiumMg: item.per100g.sodiumMg ?? 0,
      defaultServingG,
      intlHealthyServingG,
      giLevel: item.giLevel,
      barcode,
      servingHint: item.servingHint,
      searchTokens: Array.from(searchTokens),
      sourcePriority: 1,
    };

    if (!brand) {
      preservedRegularItems.push(row);
    } else {
      preservedShardItems.push(row);
      legacyBrandCounts.set(brand, (legacyBrandCounts.get(brand) ?? 0) + 1);
      if (kind === 'store') existingStoreSet.add(brand);
      else existingBrandSet.add(brand);
    }
  }
  console.log(`[base] 旧线上库清洗淘汰异常/乱码条目: ${rejectedLegacyCount} 条`);

  console.log(
    `[base] 既有门店: ${existingStoreSet.size} 家 | 既有品牌: ${existingBrandSet.size} 个 | 既有常规食品: ${coreRegularCount + preservedRegularItems.length} 项`
  );

  // 3. 补齐常规食品至精确 1,000 项（CN_REGULAR_SEEDS 优先 + USDA Foundation / SR Legacy 补齐）
  const extraRegulars: RawCandidateItem[] = [...preservedRegularItems];
  const targetExtraRegulars = TARGET_REGULAR_COUNT - coreRegularCount;

  for (const seed of CN_REGULAR_SEEDS) {
    if (extraRegulars.length >= targetExtraRegulars) break;
    const norm = normalizeCatalogFoodNameKey(seed.name);
    if (usedIds.has(seed.id) || usedNames.has(norm)) continue;
    const cand = buildValidatedCandidate({
      id: seed.id,
      shortName: seed.name,
      origin: seed.origin,
      kcal: seed.kcal,
      protein: seed.protein,
      carbs: seed.carbs,
      fat: seed.fat,
      sodiumMg: seed.sodiumMg,
      defaultServingG: seed.defaultServingG,
      intlHealthyServingG: seed.intlHealthyServingG,
      servingHint: seed.servingHint,
      explicitCategory: seed.category,
      explicitSubCategory: seed.subCategory,
      explicitLibraryCategory: seed.libraryCategory,
      explicitIsSnack: seed.isSnack,
      explicitGi: seed.giLevel,
      sourcePriority: 5,
    });
    if (!cand) continue;
    usedIds.add(cand.id);
    usedNames.add(norm);
    extraRegulars.push(cand);
  }

  // 下载并解压 USDA Foundation & SR Legacy（若常规食品不足 1,000 则补足，同时提取 SR Legacy 连锁餐饮菜单）
  const [foundationJson, srLegacyJson, brandedJson] = await Promise.all([
    ensureDownloadedZip(
      USDA_DATASETS.foundation.url,
      USDA_DATASETS.foundation.zipName,
      USDA_DATASETS.foundation.extractDir
    ),
    ensureDownloadedZip(
      USDA_DATASETS.srLegacy.url,
      USDA_DATASETS.srLegacy.zipName,
      USDA_DATASETS.srLegacy.extractDir
    ),
    ensureDownloadedZip(
      USDA_DATASETS.branded.url,
      USDA_DATASETS.branded.zipName,
      USDA_DATASETS.branded.extractDir
    ),
  ]);

  if (extraRegulars.length < targetExtraRegulars) {
    let regSeq = 1;
    for (const jsonPath of [foundationJson, srLegacyJson]) {
      const parsed = JSON.parse(await fsp.readFile(jsonPath, 'utf8')) as Record<string, unknown>;
      const arr = (parsed.FoundationFoods ?? parsed.SRLegacyFoods ?? []) as Array<Record<string, unknown>>;
      for (const obj of arr) {
        if (extraRegulars.length >= targetExtraRegulars) break;
        const desc = String(obj.description ?? '');
        const foodCat = String((obj.foodCategory as Record<string, unknown> | undefined)?.description ?? '');
        if (/fast foods|restaurant|baby foods|meals, entrees/i.test(foodCat)) continue;
        const cn = translateFoodProductName(desc, foodCat);
        if (!cn) continue;
        const norm = normalizeCatalogFoodNameKey(cn);
        if (usedNames.has(norm)) continue;
        const nuts = extractUsdaNutrients(obj);
        if (!nuts) continue;
        const cand = buildValidatedCandidate({
          id: `usda-reg-${regSeq++}`,
          shortName: cn,
          origin: '全球',
          kcal: nuts.kcal,
          protein: nuts.protein,
          carbs: nuts.carbs,
          fat: nuts.fat,
          fiber: nuts.fiber,
          sodiumMg: nuts.sodiumMg,
          rawEnglishDesc: desc,
          sourcePriority: 10,
        });
        if (!cand) continue;
        usedIds.add(cand.id);
        usedNames.add(norm);
        extraRegulars.push(cand);
      }
    }
  }
  console.log(
    `[regular] 常规食品汇总: 核心 ${coreRegularCount} + manifest ${extraRegulars.length} = ${coreRegularCount + extraRegulars.length} 项`
  );

  // 4. 收集按实体分桶的真实门店 & 品牌候选池（Open Food Facts 定点 + USDA SR Legacy 连锁餐 + USDA Branded Foods 全量流式）
  interface EntityPool {
    brand: string;
    kind: BrandEntityKind;
    aliases: Set<string>;
    items: RawCandidateItem[];
    seenLocalNames: Set<string>;
  }
  const storePools = new Map<string, EntityPool>();
  const brandPools = new Map<string, EntityPool>();

  const pushToPool = (cand: RawCandidateItem) => {
    if (!cand.brand || !cand.brandKind) return;
    const targetMap = cand.brandKind === 'store' ? storePools : brandPools;
    let pool = targetMap.get(cand.brand);
    if (!pool) {
      pool = {
        brand: cand.brand,
        kind: cand.brandKind,
        aliases: new Set<string>(cand.brandAliases ?? []),
        items: [],
        seenLocalNames: new Set<string>(),
      };
      targetMap.set(cand.brand, pool);
    } else if (cand.brandAliases) {
      for (const a of cand.brandAliases) pool.aliases.add(a);
    }

    // 每个实体候选池最多暂存 80 条（足够挑出多样性最佳的 24-30 条，避免内存膨胀）
    if (pool.items.length >= 80) return;

    const normName = normalizeCatalogFoodNameKey(cand.fullName);
    if (usedNames.has(normName) || pool.seenLocalNames.has(normName)) return;
    pool.seenLocalNames.add(normName);
    pool.items.push(cand);
  };

  // 4A. Open Food Facts 亚洲及欧美商超定点采集
  const offRawList = await loadOffApiProducts();
  let offAccepted = 0;
  for (let i = 0; i < offRawList.length; i++) {
    const cand = parseOffCandidate(
      offRawList[i].product,
      offRawList[i].canonicalBrand,
      offRawList[i].origin,
      i + 1
    );
    if (cand) {
      pushToPool(cand);
      offAccepted += 1;
    }
  }
  console.log(`[off] 校验通过并入候选池: ${offAccepted} 条 (门店池 ${storePools.size} 家 / 品牌池 ${brandPools.size} 个)`);

  // 4B. USDA SR Legacy 中的官方连锁快餐/餐厅条目（Fast Foods / Restaurant Foods）
  {
    const srData = JSON.parse(await fsp.readFile(srLegacyJson, 'utf8')) as {
      SRLegacyFoods?: Array<Record<string, unknown>>;
    };
    let srChainAccepted = 0;
    const knownRestaurantPrefixes: Array<[RegExp, string]> = [
      [/^MCDONALD'?S\b/i, '麦当劳'],
      [/^BURGER KING\b/i, '汉堡王'],
      [/^KENTUCKY FRIED CHICKEN\b|^KFC\b/i, '肯德基'],
      [/^WENDY'?S\b/i, "Wendy's"],
      [/^TACO BELL\b/i, '塔可钟'],
      [/^SUBWAY\b/i, '赛百味'],
      [/^DOMINO'?S\b/i, '达美乐'],
      [/^PIZZA HUT\b/i, '必胜客'],
      [/^PAPA JOHN'?S\b/i, '棒约翰'],
      [/^LITTLE CAESARS\b/i, 'Little Caesars'],
      [/^OLIVE GARDEN\b/i, 'Olive Garden'],
      [/^APPLEBEE'?S\b/i, "Applebee's"],
      [/^CHILI'?S\b/i, "Chili's"],
      [/^DENNY'?S\b/i, "Denny's"],
      [/^CRACKER BARREL\b/i, 'Cracker Barrel'],
      [/^T\.?G\.?I\.?\s*FRIDAY'?S\b/i, 'TGI Fridays'],
      [/^CHICK-FIL-A\b/i, 'Chick-fil-A'],
      [/^POPEYES\b/i, '博派炸鸡'],
      [/^ARBY'?S\b/i, "Arby's"],
      [/^DUNKIN'?/i, '唐恩都乐'],
      [/^STARBUCKS\b/i, '星巴克'],
      [/^CARL'?S JR\b|^HARDEE'?S\b/i, "Carl's Jr."],
      [/^PANDA EXPRESS\b/i, 'Panda Express'],
    ];
    for (const obj of srData.SRLegacyFoods ?? []) {
      const desc = String(obj.description ?? '');
      const foodCat = String((obj.foodCategory as Record<string, unknown> | undefined)?.description ?? '');
      if (!/fast foods|restaurant/i.test(foodCat)) continue;
      let matchedStore: string | null = null;
      let cleanedDesc = desc;
      for (const [re, storeName] of knownRestaurantPrefixes) {
        if (re.test(desc)) {
          matchedStore = storeName;
          cleanedDesc = desc.replace(re, '').replace(/^[\s,:-]+/, '');
          break;
        }
      }
      if (!matchedStore) continue;
      const cn = translateFoodProductName(cleanedDesc, foodCat, matchedStore);
      if (!cn) continue;
      const nuts = extractUsdaNutrients(obj);
      if (!nuts) continue;
      const cand = buildValidatedCandidate({
        id: `usda-sr-${obj.fdcId ?? srChainAccepted}`,
        shortName: cn,
        brand: matchedStore,
        brandKind: 'store',
        origin: '美国',
        kcal: nuts.kcal,
        protein: nuts.protein,
        carbs: nuts.carbs,
        fat: nuts.fat,
        fiber: nuts.fiber,
        sodiumMg: nuts.sodiumMg,
        rawEnglishDesc: desc,
        sourcePriority: 12,
      });
      if (cand) {
        pushToPool(cand);
        srChainAccepted += 1;
      }
    }
    console.log(`[usda-sr] 官方连锁餐饮入池: ${srChainAccepted} 条`);
  }

  // 4C. USDA Branded Foods 2025 全量流式解析（~45 万条真实 FDA 营养标签商品）
  console.log('[usda-branded] 正在流式扫描 USDA Branded Foods 全量 JSON ...');
  let usdaScanned = 0;
  let usdaAccepted = 0;
  await streamJsonArrayObjects(brandedJson, (obj) => {
    usdaScanned += 1;
    if (usdaScanned % 100000 === 0) {
      console.log(
        `  ... 已扫描 ${usdaScanned.toLocaleString()} 条 | 入池 ${usdaAccepted.toLocaleString()} 条 | 门店候选 ${storePools.size} | 品牌候选 ${brandPools.size}`
      );
    }

    const brandOwner = typeof obj.brandOwner === 'string' ? obj.brandOwner : '';
    const brandName = typeof obj.brandName === 'string' ? obj.brandName : '';
    const subbrand = typeof obj.subbrandName === 'string' ? obj.subbrandName : '';
    const entity = resolveCanonicalEntity(brandOwner, brandName || subbrand);
    if (!entity) return;

    // 提前剪枝：如果该实体池已经满 80 条，直接跳过解析与翻译，大幅提速
    const poolMap = entity.kind === 'store' ? storePools : brandPools;
    const existingPool = poolMap.get(entity.brand);
    if (existingPool && existingPool.items.length >= 80) return;

    const desc = typeof obj.description === 'string' ? obj.description : '';
    const usdaCat = typeof obj.brandedFoodCategory === 'string' ? obj.brandedFoodCategory : '';
    const shortName = translateFoodProductName(desc, usdaCat, brandName || brandOwner);
    if (!shortName) return;

    const nuts = extractUsdaNutrients(obj);
    if (!nuts) return;

    const servingRaw = Number(obj.servingSize);
    const servingUnit = String(obj.servingSizeUnit ?? '').toLowerCase();
    const servingG =
      Number.isFinite(servingRaw) && servingRaw > 0 && (servingUnit === 'g' || servingUnit === 'ml' || servingUnit === 'grm')
        ? servingRaw
        : undefined;
    const fdcId = String(obj.fdcId ?? usdaScanned);
    const gtinUpc = typeof obj.gtinUpc === 'string' ? obj.gtinUpc : undefined;

    const cand = buildValidatedCandidate({
      id: `fdc-${fdcId}`,
      shortName,
      brand: entity.brand,
      brandKind: entity.kind,
      brandAliases: entity.aliases,
      origin: '美国',
      kcal: nuts.kcal,
      protein: nuts.protein,
      carbs: nuts.carbs,
      fat: nuts.fat,
      fiber: nuts.fiber,
      sodiumMg: nuts.sodiumMg,
      defaultServingG: servingG,
      barcode: gtinUpc,
      rawEnglishDesc: desc,
      sourcePriority: 25,
    });
    if (cand) {
      pushToPool(cand);
      usdaAccepted += 1;
    }
  });
  console.log(
    `[usda-branded] 扫描完成 ${usdaScanned.toLocaleString()} 条 | 入池 ${usdaAccepted.toLocaleString()} 条 | 门店池 ${storePools.size} 家 | 品牌池 ${brandPools.size} 个`
  );

  // 5. 多样性挑款器（优先选中文/有条码/覆盖更多细化品类的代表性商品）
  const pickDiverseItems = (pool: EntityPool, limit: number): RawCandidateItem[] => {
    const sorted = [...pool.items].sort((a, b) => {
      if (a.sourcePriority !== b.sourcePriority) return a.sourcePriority - b.sourcePriority;
      const aBc = a.barcode ? 1 : 0;
      const bBc = b.barcode ? 1 : 0;
      if (bBc !== aBc) return bBc - aBc;
      return a.shortName.length - b.shortName.length;
    });

    const chosen: RawCandidateItem[] = [];
    const bySub = new Map<FoodSubCategory, RawCandidateItem[]>();
    for (const item of sorted) {
      const arr = bySub.get(item.subCategory) ?? [];
      arr.push(item);
      bySub.set(item.subCategory, arr);
    }

    // 轮询不同细分品类挑选，确保单店/单品牌商品多样性最佳
    const queues = Array.from(bySub.values());
    let progressed = true;
    while (chosen.length < limit && progressed) {
      progressed = false;
      for (const q of queues) {
        if (chosen.length >= limit) break;
        const next = q.shift();
        if (!next) continue;
        const norm = normalizeCatalogFoodNameKey(next.fullName);
        if (usedIds.has(next.id) || usedNames.has(norm)) continue;
        usedIds.add(next.id);
        usedNames.add(norm);
        if (next.barcode) {
          if (usedBarcodes.has(next.barcode)) {
            next.barcode = undefined;
          } else {
            usedBarcodes.add(next.barcode);
          }
        }
        chosen.push(next);
        progressed = true;
      }
    }
    return chosen;
  };

  const finalShardItems: RawCandidateItem[] = [...preservedShardItems];
  const entityAliasesMap = new Map<string, Set<string>>();
  const recordAliases = (brand: string, aliases?: Iterable<string>) => {
    if (!aliases) return;
    let set = entityAliasesMap.get(brand);
    if (!set) {
      set = new Set<string>();
      entityAliasesMap.set(brand, set);
    }
    for (const a of aliases) {
      const clean = a.trim();
      if (clean && clean !== brand && set.size < 4) set.add(clean);
    }
  };

  // 5A. 先为既有门店 & 既有品牌补齐（单实体已有 < 25 款者从真实候选池尽量补足至 25 款）
  let topUpAdded = 0;
  for (const store of existingStoreSet) {
    const existingCount = (coreBrandCounts.get(store) ?? 0) + (legacyBrandCounts.get(store) ?? 0);
    const pool = storePools.get(store);
    if (!pool) continue;
    recordAliases(store, pool.aliases);
    const need = Math.max(0, EXISTING_ENTITY_TOPUP_TARGET - existingCount);
    if (need > 0) {
      const picked = pickDiverseItems(pool, need);
      finalShardItems.push(...picked);
      topUpAdded += picked.length;
    }
  }
  for (const brand of existingBrandSet) {
    const existingCount = (coreBrandCounts.get(brand) ?? 0) + (legacyBrandCounts.get(brand) ?? 0);
    const pool = brandPools.get(brand);
    if (!pool) continue;
    recordAliases(brand, pool.aliases);
    const need = Math.max(0, EXISTING_ENTITY_TOPUP_TARGET - existingCount);
    if (need > 0) {
      const picked = pickDiverseItems(pool, need);
      finalShardItems.push(...picked);
      topUpAdded += picked.length;
    }
  }
  console.log(`[select] 既有门店/品牌补齐新增: ${topUpAdded} 条`);

  // 5B. 遴选新增真实门店（排除既有，满 20 款优先，最多至 TARGET_STORE_COUNT）
  const newStoreCandidates = Array.from(storePools.values())
    .filter((p) => !existingStoreSet.has(p.brand) && !existingBrandSet.has(p.brand) && p.items.length >= 1)
    .sort((a, b) => {
      const a20 = a.items.length >= 20 ? 1 : 0;
      const b20 = b.items.length >= 20 ? 1 : 0;
      if (b20 !== a20) return b20 - a20;
      const aCn = /[\u4e00-\u9fff]/.test(a.brand) ? 1 : 0;
      const bCn = /[\u4e00-\u9fff]/.test(b.brand) ? 1 : 0;
      if (bCn !== aCn) return bCn - aCn;
      return b.items.length - a.items.length;
    });

  const maxNewStores = Math.max(0, TARGET_STORE_COUNT - existingStoreSet.size);
  let addedStores = 0;
  let addedStores20Plus = 0;
  for (const pool of newStoreCandidates) {
    if (addedStores >= maxNewStores) break;
    const picked = pickDiverseItems(pool, NEW_STORE_SKU_CAP);
    if (picked.length === 0) continue;
    finalShardItems.push(...picked);
    recordAliases(pool.brand, pool.aliases);
    addedStores += 1;
    if (picked.length >= 20) addedStores20Plus += 1;
  }
  console.log(
    `[select] 新增真实门店: ${addedStores} 家（其中 >=20 款 ${addedStores20Plus} 家）| 门店总计: ${existingStoreSet.size + addedStores} 家`
  );

  // 5C. 遴选新增真实品牌（排除既有与已选门店，满 20 款优先，精确凑至 TARGET_BRAND_COUNT）
  const chosenStoreNames = new Set<string>([...existingStoreSet]);
  for (const it of finalShardItems) {
    if (it.brand && it.brandKind === 'store') chosenStoreNames.add(it.brand);
  }

  const newBrandCandidates = Array.from(brandPools.values())
    .filter((p) => !existingBrandSet.has(p.brand) && !chosenStoreNames.has(p.brand) && p.items.length >= 1)
    .sort((a, b) => {
      const a20 = a.items.length >= 20 ? 1 : 0;
      const b20 = b.items.length >= 20 ? 1 : 0;
      if (b20 !== a20) return b20 - a20;
      const aCn = /[\u4e00-\u9fff]/.test(a.brand) ? 1 : 0;
      const bCn = /[\u4e00-\u9fff]/.test(b.brand) ? 1 : 0;
      if (bCn !== aCn) return bCn - aCn;
      return b.items.length - a.items.length;
    });

  const maxNewBrands = Math.max(0, TARGET_BRAND_COUNT - existingBrandSet.size);
  let addedBrands = 0;
  let addedBrands20Plus = 0;
  for (const pool of newBrandCandidates) {
    if (addedBrands >= maxNewBrands) break;
    const picked = pickDiverseItems(pool, NEW_BRAND_SKU_CAP);
    if (picked.length === 0) continue;
    finalShardItems.push(...picked);
    recordAliases(pool.brand, pool.aliases);
    addedBrands += 1;
    if (picked.length >= 20) addedBrands20Plus += 1;
  }
  console.log(
    `[select] 新增真实品牌: ${addedBrands} 个（其中 >=20 款 ${addedBrands20Plus} 个）| 品牌总计: ${existingBrandSet.size + addedBrands} 个`
  );

  // 6. 编译 32 个分片、manifest.json、search-index.json 与 16 个条码指针桶
  const shardGroups: RawCandidateItem[][] = Array.from({ length: FOOD_SHARD_COUNT }, () => []);
  const barcodeBuckets: BarcodeBucketMap[] = Array.from({ length: BARCODE_BUCKET_COUNT }, () => ({}));
  const tokenMask = new Map<string, number>();

  // 统计每个品牌/门店在分片中的聚合元数据（与核心库互斥）
  const shardEntityMeta = new Map<
    string,
    { brand: string; kind: BrandEntityKind; count: number; minKcal: number; maxKcal: number; shardId: number }
  >();
  const shardDrinkBrandMeta = new Map<
    string,
    { brand: string; count: number; minKcal: number; maxKcal: number; shardId: number }
  >();

  for (const item of finalShardItems) {
    if (!item.brand) continue;
    const sid = hashBrandToShardId(item.brand);
    shardGroups[sid].push(item);

    const shardBit = (1 << sid) >>> 0;
    addSearchIndexTokensForItem(tokenMask, shardBit, item.fullName, item.brand, item.searchTokens);

    if (item.barcode) {
      const bid = hashBarcodeToBucket(item.barcode);
      barcodeBuckets[bid][item.barcode] = sid;
    }

    const kind = item.brandKind ?? resolveBrandEntityKind(item.brand);
    const meta = shardEntityMeta.get(item.brand);
    if (meta) {
      meta.count += 1;
      if (item.kcal < meta.minKcal) meta.minKcal = item.kcal;
      if (item.kcal > meta.maxKcal) meta.maxKcal = item.kcal;
      if (kind === 'store') meta.kind = 'store';
    } else {
      shardEntityMeta.set(item.brand, {
        brand: item.brand,
        kind,
        count: 1,
        minKcal: item.kcal,
        maxKcal: item.kcal,
        shardId: sid,
      });
    }

    if (
      isBeverageFoodItem({
        name: item.fullName,
        subCategory: item.subCategory,
        category: item.category,
        libraryCategory: item.libraryCategory,
      })
    ) {
      const dm = shardDrinkBrandMeta.get(item.brand);
      if (dm) {
        dm.count += 1;
        if (item.kcal < dm.minKcal) dm.minKcal = item.kcal;
        if (item.kcal > dm.maxKcal) dm.maxKcal = item.kcal;
      } else {
        shardDrinkBrandMeta.set(item.brand, {
          brand: item.brand,
          count: 1,
          minKcal: item.kcal,
          maxKcal: item.kcal,
          shardId: sid,
        });
      }
    }
  }

  // 清空并重建输出目录
  await fsp.rm(OUT_DIR, { recursive: true, force: true });
  await fsp.mkdir(path.join(OUT_DIR, 'shards'), { recursive: true });
  await fsp.mkdir(path.join(OUT_DIR, 'barcodes'), { recursive: true });

  const version = `v${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${finalShardItems.length + extraRegulars.length}`;

  let totalRawBytes = 0;
  let totalGzipBytes = 0;
  let maxShardGzipBytes = 0;
  let maxShardName = '';

  const writeJsonMeasured = async (relPath: string, payload: unknown) => {
    const json = JSON.stringify(payload);
    const rawBuf = Buffer.from(json, 'utf8');
    const gzBuf = zlib.gzipSync(rawBuf, { level: 9 });
    await fsp.writeFile(path.join(OUT_DIR, relPath), rawBuf);
    totalRawBytes += rawBuf.byteLength;
    totalGzipBytes += gzBuf.byteLength;
    return { raw: rawBuf.byteLength, gz: gzBuf.byteLength };
  };

  // 6A. 写入 32 个分片
  for (let sid = 0; sid < FOOD_SHARD_COUNT; sid++) {
    const list = shardGroups[sid];
    list.sort((a, b) => compareFoodNamesByPinyin(a.fullName, b.fullName));
    const brands: string[] = [];
    const brandKinds: Array<0 | 1> = [];
    const brandIndex = new Map<string, number>();
    const origins: string[] = [];
    const originIndex = new Map<string, number>();

    const rows: CompactFoodRow[] = [];
    for (const item of list) {
      const b = item.brand!;
      let bIdx = brandIndex.get(b);
      if (bIdx === undefined) {
        bIdx = brands.length;
        brandIndex.set(b, bIdx);
        brands.push(b);
        brandKinds.push(item.brandKind === 'store' ? 1 : 0);
      }
      let oIdx = originIndex.get(item.origin);
      if (oIdx === undefined) {
        oIdx = origins.length;
        originIndex.set(item.origin, oIdx);
        origins.push(item.origin);
      }
      rows.push(toCompactRow(item, bIdx, oIdx));
    }

    const shardPayload: CompactShardFile = {
      shardId: sid,
      brands,
      brandKinds,
      origins,
      rows,
    };
    const rel = `shards/s-${String(sid).padStart(2, '0')}.json`;
    const size = await writeJsonMeasured(rel, shardPayload);
    if (size.gz > maxShardGzipBytes) {
      maxShardGzipBytes = size.gz;
      maxShardName = rel;
    }
  }

  // 6B. 将 manifest.regulars 中的条码一并写入条码指针桶（shardId = -1 表示位于 manifest.regulars）
  for (const reg of extraRegulars) {
    if (reg.barcode) {
      const bid = hashBarcodeToBucket(reg.barcode);
      barcodeBuckets[bid][reg.barcode] = -1;
    }
  }

  // 写入 16 个条码指针桶
  let totalBarcodes = 0;
  let barcodesGzip = 0;
  for (let bid = 0; bid < BARCODE_BUCKET_COUNT; bid++) {
    const bucket = barcodeBuckets[bid];
    totalBarcodes += Object.keys(bucket).length;
    const rel = `barcodes/b-${String(bid).padStart(2, '0')}.json`;
    const size = await writeJsonMeasured(rel, bucket);
    barcodesGzip += size.gz;
  }

  // 6C. 写入 manifest.json
  const manifestOrigins: string[] = [];
  const manifestOriginIdx = new Map<string, number>();
  extraRegulars.sort((a, b) => compareFoodNamesByPinyin(a.fullName, b.fullName));
  const regularRows: CompactFoodRow[] = extraRegulars.map((item) => {
    let oIdx = manifestOriginIdx.get(item.origin);
    if (oIdx === undefined) {
      oIdx = manifestOrigins.length;
      manifestOriginIdx.set(item.origin, oIdx);
      manifestOrigins.push(item.origin);
    }
    return toCompactRow(item, -1, oIdx);
  });

  const manifestStores: CompactBrandSummary[] = [];
  const manifestBrands: CompactBrandSummary[] = [];
  for (const meta of shardEntityMeta.values()) {
    const aliases = Array.from(entityAliasesMap.get(meta.brand) ?? []);
    const tuple: CompactBrandSummary =
      aliases.length > 0
        ? [meta.brand, meta.count, meta.minKcal, meta.maxKcal, meta.shardId, aliases]
        : [meta.brand, meta.count, meta.minKcal, meta.maxKcal, meta.shardId];
    if (meta.kind === 'store') manifestStores.push(tuple);
    else manifestBrands.push(tuple);
  }
  manifestStores.sort((a, b) => compareFoodNamesByPinyin(a[0], b[0]));
  manifestBrands.sort((a, b) => compareFoodNamesByPinyin(a[0], b[0]));

  const manifestDrinkBrands: CompactBrandSummary[] = Array.from(shardDrinkBrandMeta.values())
    .map((meta): CompactBrandSummary => {
      const aliases = Array.from(entityAliasesMap.get(meta.brand) ?? []);
      return aliases.length > 0
        ? [meta.brand, meta.count, meta.minKcal, meta.maxKcal, meta.shardId, aliases]
        : [meta.brand, meta.count, meta.minKcal, meta.maxKcal, meta.shardId];
    })
    .sort((a, b) => compareFoodNamesByPinyin(a[0], b[0]));

  // 统计核心 + 分片合并后的真实总门店/总品牌数
  const allStoreSet = new Set<string>([...existingStoreSet, ...manifestStores.map((x) => x[0])]);
  const allBrandSet = new Set<string>([...existingBrandSet, ...manifestBrands.map((x) => x[0])]);
  const manifestPayload: FoodCatalogManifest = {
    version,
    stats: {
      totalItems: coreItems.length + finalShardItems.length + extraRegulars.length,
      storeCount: allStoreSet.size,
      brandCount: allBrandSet.size,
      regularCount: coreRegularCount + extraRegulars.length,
    },
    origins: manifestOrigins,
    stores: manifestStores,
    brands: manifestBrands,
    drinkBrands: manifestDrinkBrands,
    regulars: regularRows,
  };
  const manifestSize = await writeJsonMeasured('manifest.json', manifestPayload);

  // 6D. 写入 search-index.json
  const tokenMaskObj: Record<string, number> = {};
  for (const [k, v] of Array.from(tokenMask.entries()).sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
    tokenMaskObj[k] = v >>> 0;
  }
  const indexPayload: FoodSearchIndex = {
    version,
    tokenMask: tokenMaskObj,
  };
  const indexSize = await writeJsonMeasured('search-index.json', indexPayload);

  // 7. 计算总分布统计与硬体积门控校验
  const mergedCountsByStore = new Map<string, number>();
  const mergedCountsByBrand = new Map<string, number>();
  for (const s of allStoreSet) {
    const c = (coreBrandCounts.get(s) ?? 0) + (shardEntityMeta.get(s)?.count ?? 0);
    mergedCountsByStore.set(s, c);
  }
  for (const b of allBrandSet) {
    const c = (coreBrandCounts.get(b) ?? 0) + (shardEntityMeta.get(b)?.count ?? 0);
    mergedCountsByBrand.set(b, c);
  }
  const stores20Plus = Array.from(mergedCountsByStore.values()).filter((n) => n >= 20).length;
  const brands20Plus = Array.from(mergedCountsByBrand.values()).filter((n) => n >= 20).length;

  console.log('\n=== 构建完成统计报告 ===');
  console.log(`版本: ${version} | 耗时: ${((Date.now() - startMs) / 1000).toFixed(1)}s`);
  console.log(`全库总条目: ${manifestPayload.stats.totalItems.toLocaleString()} 条（核心内置 ${coreItems.length} + 分片 ${finalShardItems.length} + 常规增补 ${extraRegulars.length}）`);
  console.log(`门店精选: ${allStoreSet.size} 家（其中 >=20 款: ${stores20Plus} 家）`);
  console.log(`品牌好物: ${allBrandSet.size} 个（其中 >=20 款: ${brands20Plus} 个）`);
  console.log(`常规食品: ${manifestPayload.stats.regularCount} 项`);
  console.log(`离线条码索引: ${totalBarcodes.toLocaleString()} 条（16 桶合计 gzip ${(barcodesGzip / 1024).toFixed(1)} KB）`);
  console.log(`倒排词元数: ${tokenMask.size.toLocaleString()}（search-index.json 原始 ${(indexSize.raw / 1024).toFixed(1)} KB / gzip ${(indexSize.gz / 1024).toFixed(1)} KB）`);
  console.log(`manifest.json: 原始 ${(manifestSize.raw / 1024).toFixed(1)} KB / gzip ${(manifestSize.gz / 1024).toFixed(1)} KB（预算 <= 120 KB）`);
  console.log(`最大单分片: ${maxShardName} gzip ${(maxShardGzipBytes / 1024).toFixed(1)} KB（预算 <= 90 KB）`);
  console.log(`public/food-data/ 全目录: 原始 ${(totalRawBytes / (1024 * 1024)).toFixed(2)} MB / gzip ${(totalGzipBytes / (1024 * 1024)).toFixed(2)} MB（预算 <= 3.50 MB）`);

  const budgetErrors: string[] = [];
  if (manifestSize.gz > BUDGET_MANIFEST_GZIP) {
    budgetErrors.push(`manifest.json gzip ${(manifestSize.gz / 1024).toFixed(1)} KB > 120 KB`);
  }
  if (maxShardGzipBytes > BUDGET_MAX_SHARD_GZIP) {
    budgetErrors.push(`max shard ${maxShardName} gzip ${(maxShardGzipBytes / 1024).toFixed(1)} KB > 90 KB`);
  }
  if (totalGzipBytes > BUDGET_TOTAL_GZIP) {
    budgetErrors.push(`total gzip ${(totalGzipBytes / (1024 * 1024)).toFixed(2)} MB > 3.50 MB`);
  }
  if (budgetErrors.length > 0) {
    throw new Error(`体积硬门控超标:\n- ${budgetErrors.join('\n- ')}`);
  }
  console.log('✓ 所有体积硬门控全部绿灯！');
}

main().catch((err) => {
  console.error('[build-food-shards] FAILED:', err);
  process.exit(1);
});
