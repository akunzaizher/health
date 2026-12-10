/**
 * 食品库全局审计：分类 / 单位 / 营养数据自洽性检查。
 * 运行：node --import ./scripts/register-ts-loader.mjs scripts/audit-food-library.ts [--json out.json]
 */
import {
  BUILTIN_FOOD_DB,
  getFoodLibraryCategory,
  getFoodSubCategory,
} from '../src/data/foodDatabase.ts';
import { resolveServingUnit } from '../src/utils/servingCopy.ts';
import { writeFileSync } from 'node:fs';

type Issue = { id: string; name: string; brand?: string; type: string; detail: string };
const issues: Issue[] = [];
const push = (item: any, type: string, detail: string) =>
  issues.push({ id: item.id, name: item.name, brand: item.brand, type, detail });

const SOLID_SNACK = /硬糖|软糖|奶糖|(?<!无|0|零|低|少)糖果|棒棒糖|口香糖|饼干|曲奇|威化|薯片|蛋糕|面包|瑞士卷|酥|能量棒|蛋白棒|谷物棒|果冻|芝士条|奶酪棒|奶片|奶粉|蛋白粉|干酪|奶酪|黄油|芝士片/;
const LIQUID = /饮|奶茶|咖啡|拿铁|摩卡|可可$|奶昔|星冰乐|热巧|冰沙|牛奶$|豆浆|豆奶|酸奶$|红茶|绿茶|乌龙|果茶|露$|冲泡|冲调/;
const DRY_DRINK_MIX = /粉(?!色|红)|茶包|茶叶|胶囊|咖啡豆|挂耳|预混料|混合物|三合一|奶茶溶|速溶|热可可|含曲奇杯|1盒250g|1碗320g/;

const subCount: Record<string, number> = {};
const libCount: Record<string, number> = {};
const ids = new Map<string, number>();

for (const item of BUILTIN_FOOD_DB) {
  ids.set(item.id, (ids.get(item.id) ?? 0) + 1);
  const sub = getFoodSubCategory(item);
  const lib = getFoodLibraryCategory(item);
  subCount[sub] = (subCount[sub] ?? 0) + 1;
  libCount[lib] = (libCount[lib] ?? 0) + 1;
  const unit = resolveServingUnit(item);
  const n = item.name;
  const p = item.per100g;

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
  if ((sub === '零食' || sub === '冰品') && lib === '乳品饮品') push(item, 'category-mismatch', `sub=${sub} lib=乳品饮品`);
  // 单位
  if (unit === 'ml' && SOLID_SNACK.test(n) && !LIQUID.test(n)) push(item, 'unit', `固体食品单位为 ml (${sub})`);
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
  if ([p.kcal, p.protein, p.carbs, p.fat].some((v) => typeof v !== 'number' || !Number.isFinite(v) || v < 0)) {
    push(item, 'nutrition', '存在缺失或负值');
    continue;
  }
  const macroSum = p.protein + p.carbs + p.fat + (p.fiber ?? 0);
  if (macroSum > 101) push(item, 'nutrition', `三大营养素合计 ${macroSum.toFixed(1)}g/100g > 100`);
  if (p.kcal > 902) push(item, 'nutrition', `热量 ${p.kcal} > 纯脂肪上限 900`);
  const atwater = 4 * p.protein + 4 * p.carbs + 9 * p.fat;
  const isAlcohol = /酒|啤|鸡尾酒|RIO|锐澳|烧酒|清酒|梅酒|高球|高杯|金麦|微醉|强零/.test(n);
  const isPolyolOrFiber = /口香糖|木糖醇|薄荷糖|井字游戏|Anytime|X 新鲜|车前子壳|魔芋果冻|高纤维|低碳水|可可粉|黑可可|无糖可可/.test(n);
  const isFermentedSoy = /酱油|老抽|生抽|头抽|本汤|塔玛丽/.test(n);
  if (!isAlcohol && !isPolyolOrFiber && !isFermentedSoy && p.kcal >= 40) {
    const diff = Math.abs(atwater - p.kcal) / p.kcal;
    if (diff > 0.3 && Math.abs(atwater - p.kcal) > 25) {
      push(item, 'energy', `标称 ${p.kcal} kcal vs 宏量推算 ${atwater.toFixed(0)} kcal (偏差 ${(diff * 100).toFixed(0)}%)`);
    }
  }
  if (p.kj && Math.abs(p.kj - p.kcal * 4.184) > Math.max(30, p.kcal * 4.184 * 0.06)) {
    push(item, 'energy-kj', `kJ ${p.kj} 与 kcal ${p.kcal} 不匹配`);
  }
  if ((p.sodiumMg ?? 0) > 8000 && !/盐|酱|老抽|生抽|味精|鸡精|调味|腐乳|榨菜|咸|底料|粉|汤|高汤|本达志/.test(n)) {
    push(item, 'sodium', `钠 ${p.sodiumMg}mg/100g 偏高`);
  }
  if (/无糖|零糖|0糖/.test(n) && (p.sugar ?? 0) > 0.5) push(item, 'sugar', `标无糖但糖 ${p.sugar}g`);
}

for (const [id, c] of ids) if (c > 1) issues.push({ id, name: '', type: 'dup-id', detail: `重复 ${c} 次` });

const byType: Record<string, number> = {};
for (const i of issues) byType[i.type] = (byType[i.type] ?? 0) + 1;

console.log('总条目', BUILTIN_FOOD_DB.length);
console.log('细分品类', subCount);
console.log('五大分类', libCount);
console.log('问题统计', byType);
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
