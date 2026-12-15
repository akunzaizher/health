export interface CandidateNutritionInput {
  name: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber?: number;
  sodiumMg?: number;
  defaultServingG?: number;
}

export interface NutritionValidationResult {
  ok: boolean;
  reason?: string;
}

const ALCOHOL_RE = /酒|啤酒|葡萄酒|红酒|白酒|清酒|威士忌|伏特加|朗姆|白兰地|梅酒|果酒|微醺|微醉|高球|高杯|鸡尾酒|香槟|起泡酒/;
const ATWATER_EXEMPT_RE =
  /酒|啤酒|葡萄酒|红酒|白酒|清酒|无糖|0糖|零糖|代糖|木糖醇|赤藓糖醇|麦芽糖醇|山梨糖醇|甜菊|魔芋|膳食纤维|奇亚籽|亚麻籽|洋车前子|麦麸|酱油|生抽|老抽|醋|腐乳|可可粉|咖啡粉|泡打粉|酵母/;
const CONDIMENT_HIGH_SODIUM_RE =
  /盐|酱油|生抽|老抽|味极鲜|蚝油|耗油|腐乳|咸菜|榨菜|梅干菜|萝卜干|橄榄菜|雪菜|鸡精|味精|汤底|火锅底料|汤料|腌料|调料|调味|泡菜|辣白菜|酱|豆瓣|咖喱块|味增|味噌|虾皮|话梅|酸黄瓜|酸豆角|高汤/;
const CURED_MEDIUM_SODIUM_RE =
  /腊|火腿|培根|香肠|午餐肉|海苔|紫菜|鱼干|肉干|咸鸭蛋|咸蛋|干酪|芝士|奶酪|椒盐|蒜盐|盐焗|橄榄|方便面|泡面|辛拉面|火鸡面|螺蛳粉|酸辣粉/;
const LOW_SODIUM_FOOD_RE =
  /^(?:.*(?:纯牛奶|鲜牛奶|脱脂牛奶|低脂牛奶|全脂牛奶|酸奶|发酵乳|矿泉水|纯净水|饮用水|绿茶|红茶|乌龙茶|普洱茶|花茶|黑咖啡|美式咖啡|鲜榨|苹果|香蕉|橙子|葡萄|草莓|蓝莓|西瓜|芒果|菠萝|猕猴桃|水蜜桃|雪梨))$/;

/**
 * 候选商品物理营养硬门控（与 scripts/audit-food-library.ts 保持同一标尺）：
 * 拦截 P+C+F > 100.5、kcal > 902、全零宏量但高热量、Atwater 能量严重偏差、百倍钠错录与极端份量。
 */
export function validateCandidateNutrition(
  item: CandidateNutritionInput
): NutritionValidationResult {
  const { name, kcal, protein, carbs, fat } = item;
  const sodiumMg = item.sodiumMg ?? 0;
  const defaultServingG = item.defaultServingG ?? 100;
  const fiber = item.fiber ?? 0;

  if (
    !Number.isFinite(kcal) ||
    !Number.isFinite(protein) ||
    !Number.isFinite(carbs) ||
    !Number.isFinite(fat) ||
    !Number.isFinite(sodiumMg) ||
    !Number.isFinite(defaultServingG)
  ) {
    return { ok: false, reason: 'non-finite nutrition values' };
  }

  if (kcal < 0 || kcal > 902) {
    return { ok: false, reason: `kcal out of bounds: ${kcal}` };
  }
  if (protein < 0 || carbs < 0 || fat < 0 || protein > 100 || carbs > 100 || fat > 100) {
    return { ok: false, reason: `macro out of bounds: P=${protein} C=${carbs} F=${fat}` };
  }
  const macroSum = protein + carbs + fat;
  if (macroSum > 100.5) {
    return { ok: false, reason: `P+C+F=${macroSum.toFixed(1)} > 100.5` };
  }

  const isAlcohol = ALCOHOL_RE.test(name);
  if (kcal >= 25 && macroSum < 0.5 && !isAlcohol && !(kcal < 35 && /醋/.test(name))) {
    return { ok: false, reason: `zero macros with kcal=${kcal}` };
  }

  const atwater = protein * 4 + carbs * 4 + fat * 9;
  const isAtwaterExempt = ATWATER_EXEMPT_RE.test(name);
  const maxEnergy = Math.max(kcal, atwater);
  if (maxEnergy >= 35 && !isAtwaterExempt) {
    // 严格校验总宏量 Atwater 一致性（同时覆盖标高与标低异常，避免如奶酪误标 36 kcal 漏过）
    const diff = Math.abs(kcal - atwater) / Math.max(maxEnergy, 1);
    if (diff > 0.25 && Math.abs(kcal - atwater) > 22) {
      return {
        ok: false,
        reason: `Atwater mismatch: kcal=${kcal} vs atwater=${atwater.toFixed(1)} (diff ${(diff * 100).toFixed(0)}%)`,
      };
    }
  }

  if (sodiumMg < 0 || sodiumMg > 40000) {
    return { ok: false, reason: `sodium out of bounds: ${sodiumMg}mg` };
  }
  if (sodiumMg > 8000 && !CONDIMENT_HIGH_SODIUM_RE.test(name)) {
    return { ok: false, reason: `excessive sodium ${sodiumMg}mg for ${name}` };
  }
  if (
    sodiumMg > 2500 &&
    !CONDIMENT_HIGH_SODIUM_RE.test(name) &&
    !(sodiumMg <= 3800 && CURED_MEDIUM_SODIUM_RE.test(name))
  ) {
    return { ok: false, reason: `excessive sodium ${sodiumMg}mg for non-condiment ${name}` };
  }
  if (sodiumMg > 800 && LOW_SODIUM_FOOD_RE.test(name)) {
    return { ok: false, reason: `100x sodium suspect ${sodiumMg}mg for ${name}` };
  }

  if (defaultServingG < 1 || defaultServingG > 1500) {
    return { ok: false, reason: `serving size out of bounds: ${defaultServingG}g` };
  }

  return { ok: true };
}
