/**
 * 食品库全局审计（内置核心 + public/food-data/ 全量 32 分片 + 常规食饮）：
 * 检查唯一性、中文化、分类 / 单位 / 营养数据自洽性、条码桶指针有效性与包体 gzip 预算。
 *
 * 运行：node --import ./scripts/register-ts-loader.mjs scripts/audit-food-library.ts [--json out.json]
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { writeFileSync } from 'node:fs';
import type { FoodItem } from '../src/types/health';
import {
  BUILTIN_FOOD_DB,
  getFoodLibraryCategory,
  getFoodLibrarySection,
  getFoodSubCategory,
  resolveFoodBrand,
  stripBrandPrefixFromName,
} from '../src/data/foodDatabase';
import { resolveServingUnit } from '../src/utils/servingCopy';
import {
  BARCODE_BUCKET_COUNT,
  FOOD_SHARD_COUNT,
  ensureCatalogManifest,
  hashBarcodeToBucket,
  loadAllShardedFoods,
  normalizeCatalogFoodNameKey,
} from '../src/services/foodCatalogLoader';

type Issue = { id: string; name: string; brand?: string; type: string; detail: string };
const issues: Issue[] = [];
const push = (item: Pick<FoodItem, 'id' | 'name' | 'brand'>, type: string, detail: string) =>
  issues.push({ id: item.id, name: item.name, brand: item.brand, type, detail });

const SOLID_SNACK =
  /硬糖|软糖|奶糖|(?<!无|0|零|低|少)糖果|棒棒糖|口香糖|饼干|曲奇|威化|薯片|蛋糕|面包|瑞士卷|酥|能量棒|蛋白棒|谷物棒|果冻|芝士条|奶酪棒|奶片|奶粉|蛋白粉|干酪|奶酪|黄油|芝士片/;
const LIQUID =
  /饮|奶茶|咖啡|拿铁|摩卡|可可$|奶昔|星冰乐|热巧|冰沙|牛奶$|豆浆|豆奶|酸奶$|红茶|绿茶|乌龙|果茶|露$|冲泡|冲调/;
const DRY_DRINK_MIX =
  /粉(?!色|红)|茶包|茶叶|胶囊|咖啡豆|挂耳|预混料|混合物|三合一|奶茶溶|速溶|热可可|含曲奇杯|1盒250g|1碗320g/;
const KANA_HANGUL_RE = /[\u3040-\u30ff\uac00-\ud7af]/;
const ACCENTED_FOREIGN_RE = /[\u00c0-\u024f\u0400-\u04ff]/;
const GARBLED_CN_RE =
  /西罗普|绒面革|我是柳树|斯威特|卡路里免费|超级食物|免费糖|无罪恶|肝素受体|井字游戏|最有价值球员|普京|自营车|水净化剂|投注筹码|\d+\s*氯/;
const UNMATCHED_BRACKET_RE = /(\([^)]*$|^[^(]*\)|（[^）]*$|^[^（]*）)/;
const REPEATED_CJK_WORD_RE = /([\u4e00-\u9fff]{2,4})\1/;
const ALLOWED_REDUPLICATIVE_RE =
  /多多|乐乐|旺旺|哈哈|巴巴|果果|豆豆|圆圆|甜甜|酥酥|脆脆|香香|软软|滑滑|弹弹|爽爽|浓浓|醇醇|厚厚|小小|大大|泡泡|粒粒|丝丝|片片|块块|条条|根根|颗颗|点点|星星|花花|草草|青青|红红|白白|黑黑|黄黄|绿绿|蓝蓝|金金|银银|冰冰|凉凉|热热|暖暖|满满|纯纯|鲜鲜|嫩嫩|糯糯|绵绵|沙沙|波波|啵啵|桃桃|芒芒|葡葡|莓莓|柠柠|橘橘|柚柚|椰椰|芝芝|汁汁|六个核桃核桃|嘎吱嘎吱|皮里皮里|佩里佩里|古斯古斯|巴拉巴拉/;

async function main() {
  const coreItems = BUILTIN_FOOD_DB.filter((f) => !f.id.startsWith('on10k-'));
  const shardedItems = await loadAllShardedFoods();
  // 直接拼接核心与分片（不用 mergeCoreAndShardBrandFoods 静默吞重），让任何核心↔分片 ID/品名冲突都能被 dup-id / dup-name 真实检出
  const allItems = shardedItems.length > 0 ? [...coreItems, ...shardedItems] : BUILTIN_FOOD_DB;

  const subCount: Record<string, number> = {};
  const libCount: Record<string, number> = {};
  const secCount: Record<string, number> = {};
  const storeCounts = new Map<string, number>();
  const brandCounts = new Map<string, number>();
  const ids = new Map<string, number>();
  const normNames = new Map<string, number>();
  const barcodes = new Map<string, number>();

  for (const item of allItems) {
    ids.set(item.id, (ids.get(item.id) ?? 0) + 1);
    const nk = normalizeCatalogFoodNameKey(item.name);
    if (nk) normNames.set(nk, (normNames.get(nk) ?? 0) + 1);
    if (item.barcode) barcodes.set(item.barcode, (barcodes.get(item.barcode) ?? 0) + 1);

    const sub = getFoodSubCategory(item);
    const lib = getFoodLibraryCategory(item);
    const sec = getFoodLibrarySection(item);
    subCount[sub] = (subCount[sub] ?? 0) + 1;
    libCount[lib] = (libCount[lib] ?? 0) + 1;
    secCount[sec] = (secCount[sec] ?? 0) + 1;

    const brand = resolveFoodBrand(item);
    if (sec === '门店精选' && brand) {
      storeCounts.set(brand, (storeCounts.get(brand) ?? 0) + 1);
    } else if (sec === '品牌好物' && brand) {
      brandCounts.set(brand, (brandCounts.get(brand) ?? 0) + 1);
    }

    const unit = resolveServingUnit(item);
    const n = item.name;
    const p = item.per100g;

    // 名称质量检查（外文重音符仅检查品名主体，允许欧洲官方商超品牌名如 Intermarché / Müller / El Corte Inglés）
    const bodyName = brand ? stripBrandPrefixFromName(n, brand) : n;
    if (KANA_HANGUL_RE.test(n)) {
      push(item, 'name-script', '含残留日韩假名/谚文');
    }
    if (ACCENTED_FOREIGN_RE.test(bodyName)) {
      push(item, 'name-foreign', '品名含残留外文重音或西里尔字符');
    }
    if (GARBLED_CN_RE.test(n)) {
      push(item, 'name-garbled', '命中机翻乱码黑名单');
    }
    if (UNMATCHED_BRACKET_RE.test(n)) {
      push(item, 'name-punct', '存在未闭合括号');
    }
    const repMatch = REPEATED_CJK_WORD_RE.exec(n);
    if (repMatch && !ALLOWED_REDUPLICATIVE_RE.test(n)) {
      push(item, 'name-dupword', `品名含重复词「${repMatch[0]}」`);
    }
    if (!/[\u4e00-\u9fff]/.test(n)) {
      push(item, 'name-no-cn', '品名不含中文');
    }

    // 分类冲突
    if (
      (sub === '乳品' || sub === '饮料') &&
      /硬糖|软糖|奶糖|(?<!无|0|零|低|少)糖果|饼干|威化|曲奇|薯片|棒棒糖|口香糖/.test(n) &&
      !LIQUID.test(n)
    ) {
      push(item, 'category', `固体零食被分为 ${sub}`);
    }
    if (sub === '乳品' && lib !== '乳品饮品') push(item, 'category-mismatch', `sub=乳品 lib=${lib}`);
    if (sub === '饮料' && lib !== '乳品饮品') push(item, 'category-mismatch', `sub=饮料 lib=${lib}`);
    if ((sub === '零食' || sub === '冰品') && lib === '乳品饮品') {
      push(item, 'category-mismatch', `sub=${sub} lib=乳品饮品`);
    }

    // 单位
    if (unit === 'ml' && SOLID_SNACK.test(n) && !LIQUID.test(n)) {
      push(item, 'unit', `固体食品单位为 ml (${sub})`);
    }
    if (unit === 'g' && sub === '饮料' && !DRY_DRINK_MIX.test(`${n} ${item.servingHint ?? ''}`)) {
      push(item, 'unit', '即饮饮料单位为 g');
    }
    if (
      item.servingHint &&
      /颗|粒|块|片/.test(item.servingHint) &&
      !/冲调|冲泡/.test(item.servingHint) &&
      unit === 'ml'
    ) {
      push(item, 'unit', `份量「${item.servingHint}」但单位 ml`);
    }

    // 营养自洽
    if (
      [p.kcal, p.protein, p.carbs, p.fat].some(
        (v) => typeof v !== 'number' || !Number.isFinite(v) || v < 0
      )
    ) {
      push(item, 'nutrition', '存在缺失或负值');
      continue;
    }
    const macroSum = p.protein + p.carbs + p.fat + (p.fiber ?? 0);
    if (macroSum > 101) {
      push(item, 'nutrition', `三大营养素合计 ${macroSum.toFixed(1)}g/100g > 100`);
    }
    if (p.kcal > 902) {
      push(item, 'nutrition', `热量 ${p.kcal} > 纯脂肪上限 900`);
    }
    const atwater = 4 * p.protein + 4 * p.carbs + 9 * p.fat;
    const isAlcohol = /酒|啤|鸡尾酒|RIO|锐澳|烧酒|清酒|梅酒|高球|高杯|金麦|微醉|强零|196/.test(n);
    const isPolyolOrFiber =
      /口香糖|木糖醇|薄荷糖|井字游戏|Anytime|X 新鲜|车前子壳|魔芋|高纤维|低碳水|可可粉|黑可可|无糖可可|无糖|零糖|0糖|奇亚籽|亚麻籽|麸皮|泡打粉|代糖|甜味剂/.test(
        n
      );
    const isFermentedSoy = /酱油|老抽|生抽|头抽|本汤|塔玛丽|醋|腐乳/.test(n);
    const maxEnergy = Math.max(p.kcal, atwater);
    if (!isAlcohol && !isPolyolOrFiber && !isFermentedSoy && maxEnergy >= 35) {
      const diff = Math.abs(atwater - p.kcal) / Math.max(maxEnergy, 1);
      if (diff > 0.3 && Math.abs(atwater - p.kcal) > 25) {
        push(
          item,
          'energy',
          `标称 ${p.kcal} kcal vs 宏量推算 ${atwater.toFixed(0)} kcal (偏差 ${(diff * 100).toFixed(0)}%)`
        );
      }
    }
    if (p.kj && Math.abs(p.kj - p.kcal * 4.184) > Math.max(30, p.kcal * 4.184 * 0.06)) {
      push(item, 'energy-kj', `kJ ${p.kj} 与 kcal ${p.kcal} 不匹配`);
    }
    if (
      (p.sodiumMg ?? 0) > 8000 &&
      !/盐|酱|老抽|生抽|味精|鸡精|调味|腐乳|榨菜|咸|底料|粉|汤|高汤|本达志/.test(n)
    ) {
      push(item, 'sodium', `钠 ${p.sodiumMg}mg/100g 偏高`);
    }
  }

  for (const [id, c] of ids) if (c > 1) issues.push({ id, name: '', type: 'dup-id', detail: `重复 ${c} 次` });
  for (const [nk, c] of normNames) {
    if (c > 1) issues.push({ id: nk, name: nk, type: 'dup-name', detail: `归一化品名重复 ${c} 次` });
  }
  for (const [bc, c] of barcodes) {
    if (c > 1) issues.push({ id: bc, name: bc, type: 'dup-barcode', detail: `条码重复 ${c} 次` });
  }

  // 检查 public/food-data/ 包体体积预算与条码桶指针有效性
  const dataDir = path.join(process.cwd(), 'public', 'food-data');
  if (fs.existsSync(dataDir)) {
    const gzSize = (p: string) => zlib.gzipSync(fs.readFileSync(p), { level: 9 }).byteLength;
    const manifestPath = path.join(dataDir, 'manifest.json');
    const indexPath = path.join(dataDir, 'search-index.json');
    let totalGz = gzSize(manifestPath) + gzSize(indexPath);
    const manifestGz = gzSize(manifestPath);
    if (manifestGz > 120 * 1024) {
      issues.push({ id: 'manifest.json', name: 'manifest.json', type: 'budget', detail: `gzip ${(manifestGz / 1024).toFixed(1)}KB > 120KB` });
    }
    let maxShardGz = 0;
    for (let i = 0; i < FOOD_SHARD_COUNT; i++) {
      const sp = path.join(dataDir, 'shards', `s-${String(i).padStart(2, '0')}.json`);
      const gz = gzSize(sp);
      totalGz += gz;
      if (gz > maxShardGz) maxShardGz = gz;
      if (gz > 90 * 1024) {
        issues.push({ id: path.basename(sp), name: path.basename(sp), type: 'budget', detail: `gzip ${(gz / 1024).toFixed(1)}KB > 90KB` });
      }
    }
    const bucketMaps: Array<Record<string, number>> = [];
    for (let b = 0; b < BARCODE_BUCKET_COUNT; b++) {
      const bp = path.join(dataDir, 'barcodes', `b-${String(b).padStart(2, '0')}.json`);
      totalGz += gzSize(bp);
      bucketMaps.push(JSON.parse(fs.readFileSync(bp, 'utf8')));
    }
    if (totalGz > 3.5 * 1024 * 1024) {
      issues.push({ id: 'food-data', name: 'public/food-data', type: 'budget', detail: `total gzip ${(totalGz / (1024 * 1024)).toFixed(2)}MB > 3.5MB` });
    }
    // 抽检所有分片条码是否在对应条码桶中
    for (const item of shardedItems) {
      if (!item.barcode) continue;
      const bid = hashBarcodeToBucket(item.barcode);
      if (typeof bucketMaps[bid][item.barcode] !== 'number') {
        push(item, 'barcode-bucket', `条码 ${item.barcode} 未写入 b-${String(bid).padStart(2, '0')}.json`);
      }
    }

    const manifest = await ensureCatalogManifest();
    if (manifest && manifest.stats.totalItems !== allItems.length) {
      issues.push({
        id: 'manifest.stats.totalItems',
        name: 'manifest.json',
        type: 'stats-mismatch',
        detail: `manifest.stats.totalItems=${manifest.stats.totalItems} !== 实测全库 ${allItems.length}`,
      });
    }
    console.log(
      `包体统计: manifest=${(manifestGz / 1024).toFixed(1)}KB gz | maxShard=${(maxShardGz / 1024).toFixed(1)}KB gz | total=${(totalGz / (1024 * 1024)).toFixed(2)}MB gz | version=${manifest?.version}`
    );
  }

  const byType: Record<string, number> = {};
  for (const i of issues) byType[i.type] = (byType[i.type] ?? 0) + 1;

  const stores20 = [...storeCounts.values()].filter((c) => c >= 20).length;
  const brands20 = [...brandCounts.values()].filter((c) => c >= 20).length;

  console.log('总条目', allItems.length);
  console.log('一级分组', {
    门店精选: `${storeCounts.size} 家 (>=20款: ${stores20} 家, 共 ${secCount['门店精选'] ?? 0} 条)`,
    品牌好物: `${brandCounts.size} 个 (>=20款: ${brands20} 个, 共 ${secCount['品牌好物'] ?? 0} 条)`,
    常规食饮: `${secCount['常规食饮'] ?? 0} 项`,
  });
  console.log('细分品类', subCount);
  console.log('五大分类', libCount);
  console.log('问题统计', byType);

  // 展示前 30 条新增商品名称抽检
  const newSamples = shardedItems.filter((x) => x.id.startsWith('fdc-') || x.id.startsWith('off-')).slice(0, 30);
  if (newSamples.length > 0) {
    console.log('\n== 新增真实商品中文品名抽检（前 30 条） ==');
    for (const s of newSamples) {
      console.log(`  [${getFoodLibrarySection(s)}/${getFoodSubCategory(s)}] ${s.name} (${s.per100g.kcal}kcal, P${s.per100g.protein} C${s.per100g.carbs} F${s.per100g.fat})`);
    }
  }

  const argIdx = process.argv.indexOf('--json');
  if (argIdx > 0) {
    writeFileSync(process.argv[argIdx + 1], JSON.stringify(issues, null, 1), 'utf8');
  } else {
    for (const t of Object.keys(byType)) {
      console.log(`\n== ${t} (前 40) ==`);
      for (const i of issues.filter((x) => x.type === t).slice(0, 40)) {
        console.log(`  ${i.id} | ${i.name} | ${i.detail}`);
      }
    }
  }

  if (issues.length > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
