import type {
  DailyBodyMetric,
  DailyTargets,
  ExerciseLogEntry,
  FoodItem,
  FoodLogEntry,
  UserProfile,
  WaterLogEntry,
} from '../types/health';
import { estimateStepCalories } from '../services/pedometerService';
import {
  calculateDailyHealthBudgets,
  round1,
  type DailyHealthBudgets,
} from './nutrition';
import { resolveNutritionFacts } from './nutritionLabel';
import {
  getBeverageTwoCharTag,
  type BeverageTwoCharTag,
} from './hydrationDrinks';

/**
 * 饮品健康分级与个性化推荐饮用值引擎：
 * - 静态健康分级对齐上海疾控「营养选择」ABCD (2024–2025) 四项瓶颈法则（非乳源性糖/饱和脂肪/反式脂肪/非糖甜味剂）
 *   及 Open Food Facts 2023 更新版 Nutri-Score 饮品标准（乳品/植物奶纳入评价、代糖封顶 B 级、纯水作为 A 级基线）；
 * - 动态推荐饮用量综合当日体重/BMI/年龄/目标、已摄入餐食（热量/糖/饱和脂肪/反式脂肪/钠）、已饮水量与咖啡因、
 *   当日运动消耗及昼夜睡眠咖啡因窗口（FDA/EFSA + WHO Free Sugars + DRIs 2023 + ACSM）。
 */
export type BeverageHealthGrade = 'A' | 'B' | 'C' | 'D';
export type BeverageHealthTone = 'healthy' | 'good' | 'moderate' | 'caution';

export interface BeverageDayContext {
  budgets: DailyHealthBudgets;
  consumedWaterMl: number;
  consumedKcal: number;
  consumedCarbsG: number;
  consumedSugarG: number;
  consumedSatFatG: number;
  consumedTransFatG: number;
  consumedSodiumMg: number;
  consumedCaffeineMg: number;
  burnedKcal: number;
  remainingKcal: number;
  foodCalorieRatio: number;
  foodCarbRatio: number;
  currentHour: number;
}

export interface BeverageHealthAssessment {
  grade: BeverageHealthGrade;
  tone: BeverageHealthTone;
  healthLabel: '健康' | '较健康' | '适量' | '慎饮';
  isHealthy: boolean;
  recommendedMl: number;
  recommendedText: string;
  caffeineMgPer100ml: number;
  hasSweetener: boolean;
  isAlcohol: boolean;
}

const ALCOHOL_RE =
  /啤酒|葡萄酒|红酒|白葡萄酒|干红|干白|白酒|黄酒|花雕|清酒|米酒|果酒|梅酒|微醺|微醉|强零|高球|高杯|鸡尾酒|威士忌|伏特加|朗姆|白兰地|香槟|起泡酒|锐澳|rio|乌苏|青岛|百威|喜力|科罗娜|%vol/i;

const NON_NUTRITIVE_SWEETENER_RE =
  /代糖|赤藓糖醇|甜菊糖|阿斯巴甜|三氯蔗糖|安赛蜜|罗汉果糖|零度|无糖可乐|无糖雪碧|零卡可乐|纤维\+|0糖.*(气泡|苏打|汽水|可乐|雪碧|芬达|雪菲|果味|白桃|葡萄|青柠|柠檬|能量|红牛|魔爪)|0卡.*(气泡|苏打|汽水|可乐|果味|饮)|元气森林.*气泡水|巴黎水.*(?:青柠|桃|葡萄|西柚|柠檬)/i;

const PURE_UNSWEETENED_EXEMPT_RE =
  /白开水|凉白开|温开水|冰水|矿泉水|纯净水|饮用天然水|天然水|山泉水|熟水|蒸馏水|淡盐水|原味.*(?:苏打|气泡|含气|矿泉)|东方树叶|三得利.*乌龙|现泡绿茶|现泡铁观音|大麦茶|菊花茶|黑咖啡|美式（无糖）|纯牛奶|全脂纯牛奶|低脂纯牛奶|脱脂温牛奶|无糖豆浆|无糖黑豆浆|无糖杏仁奶|无糖燕麦奶|鲜羊奶|鲜水牛奶|鲜牦牛奶|纯骆驼奶/;

const SWEETENED_DAIRY_RE =
  /甜|风味|调味|乳酸菌|养乐多|益力多|优酸乳|AD钙|营养快线|旺仔|奶昔|巧克力|草莓|芒果|核桃露|杏仁露|椰汁|红枣|香蕉|麦香|香草|焦糖|奶啤|奶茶|果味|2果3蔬/;

export function detectAlcoholBeverage(item: Pick<FoodItem, 'name'>): boolean {
  return ALCOHOL_RE.test(item.name);
}

export function detectNonNutritiveSweetener(item: Pick<FoodItem, 'name' | 'per100g'>): boolean {
  const n = item.name;
  if (PURE_UNSWEETENED_EXEMPT_RE.test(n) && !/0糖|零度|代糖|赤藓糖醇|无糖可乐|无糖雪碧|纤维\+/.test(n)) {
    return false;
  }
  if (NON_NUTRITIVE_SWEETENER_RE.test(n)) return true;
  if (/(0糖|零糖|无糖|0卡|零卡).*(汽水|可乐|雪碧|芬达|气泡|苏打|果|蜜|茶饮|能量|运动|元气|功能)/.test(n)) {
    if (/东方树叶|三得利|纯茶|乌龙|绿茶|红茶|茉莉|大麦茶|菊花茶|伊藤园|无糖茶/.test(n)) {
      return false;
    }
    return true;
  }
  return false;
}

export function estimateBeverageCaffeineMgPer100ml(
  item: FoodItem,
  tag?: BeverageTwoCharTag
): number {
  const resolvedTag = tag ?? getBeverageTwoCharTag(item);
  const n = item.name;
  if (resolvedTag === '咖啡') {
    if (/无因|低因|decaf/i.test(n)) return 2;
    if (/浓缩|espresso/i.test(n)) return 65;
    if (/拿铁|摩卡|卡布奇诺|玛奇朵|馥芮白|澳瑞白|星冰乐|生椰|生酪|厚乳/.test(n)) return 28;
    return 45;
  }
  if (resolvedTag === '奶茶') {
    if (/牛乳|波波牛乳|烤黑糖|杨枝甘露|甘露|烧仙草/.test(n) && !/茶/.test(n)) return 5;
    return 20;
  }
  if (resolvedTag === '茶饮') {
    if (/大麦茶|菊花茶|枸杞茶|酸梅汤|凉茶|王老吉|加多宝|柠檬水|花草茶|洛神|玉米须/.test(n)) {
      return 0;
    }
    return 18;
  }
  if (resolvedTag === '饮料') {
    if (/无咖啡因|不含咖啡因/.test(n)) return 0;
    if (/红牛|东鹏|魔爪|战马|乐虎|能量饮料|monster|red\s*bull/i.test(n)) return 32;
    if (/可乐|cola|激浪|百事/i.test(n)) return 10;
  }
  return 0;
}

function resolveNonDairySugarPer100ml(
  item: FoodItem,
  tag: BeverageTwoCharTag,
  sugarG: number
): number {
  if (sugarG <= 0) return 0;
  if (tag === '乳饮' && !SWEETENED_DAIRY_RE.test(item.name)) {
    // 上海「营养选择」豁免纯乳/发酵乳中的天然乳糖（约 4.8g/100ml），仅考核非乳源性添加糖
    return Math.max(0, round1(sugarG - 4.8));
  }
  return sugarG;
}

export function computeBeverageNutriGrade(
  item: FoodItem,
  tag?: BeverageTwoCharTag
): {
  grade: BeverageHealthGrade;
  hasSweetener: boolean;
  isAlcohol: boolean;
  caffeineMgPer100ml: number;
  nonDairySugar: number;
} {
  const resolvedTag = tag ?? getBeverageTwoCharTag(item);
  const vals = resolveNutritionFacts(item).values;
  const isAlcohol = detectAlcoholBeverage(item);
  const hasSweetener = detectNonNutritiveSweetener(item);
  const caffeineMgPer100ml = estimateBeverageCaffeineMgPer100ml(item, resolvedTag);
  const nonDairySugar = resolveNonDairySugarPer100ml(item, resolvedTag, vals.sugar);

  if (isAlcohol) {
    return {
      grade: 'D',
      hasSweetener,
      isAlcohol: true,
      caffeineMgPer100ml,
      nonDairySugar,
    };
  }

  // Worst-of-4 bottleneck: 上海疾控「营养选择」+ 2023 Nutri-Score 饮品规则
  let grade: BeverageHealthGrade = 'A';
  if (
    nonDairySugar >= 11.5 ||
    vals.saturatedFat >= 2.5 ||
    vals.transFat > 0.3 ||
    (vals.sodiumMg >= 250 && resolvedTag !== '蔬汁')
  ) {
    grade = 'D';
  } else if (
    nonDairySugar > 5.0 ||
    vals.saturatedFat > 0.75 ||
    (resolvedTag !== '乳饮' && vals.kcal >= 60 && nonDairySugar > 4.0)
  ) {
    grade = 'C';
  } else if (
    nonDairySugar > 0.5 ||
    hasSweetener ||
    (resolvedTag === '果汁' && vals.sugar > 0.5)
  ) {
    grade = 'B';
  }

  return {
    grade,
    hasSweetener,
    isAlcohol: false,
    caffeineMgPer100ml,
    nonDairySugar,
  };
}

function parseHourFromTimeStr(timeStr?: string): number {
  if (!timeStr) return 12;
  const m = /^(\d{1,2}):\d{2}/.exec(timeStr.trim());
  if (!m) return 12;
  const h = Number(m[1]);
  return Number.isFinite(h) && h >= 0 && h <= 23 ? h : 12;
}

function estimateFoodLogMicros(entry: FoodLogEntry): {
  sugarG: number;
  satFatG: number;
  transFatG: number;
  sodiumMg: number;
} {
  const ratio = Math.max(0, entry.grams || 0) / 100;
  const p = entry.per100g;
  const sugarG =
    p && typeof p.sugar === 'number'
      ? p.sugar * ratio
      : entry.isSnack
        ? Math.max(0, entry.carbs) * 0.45
        : Math.max(0, entry.carbs) * 0.1;
  const satFatG =
    p && typeof p.saturatedFat === 'number'
      ? p.saturatedFat * ratio
      : Math.max(0, entry.fat) * 0.32;
  const transFatG =
    p && typeof p.transFat === 'number' ? p.transFat * ratio : 0;
  const sodiumMg =
    typeof entry.sodiumMg === 'number'
      ? entry.sodiumMg
      : p && typeof p.sodiumMg === 'number'
        ? p.sodiumMg * ratio
        : entry.calories * 0.9;
  return { sugarG, satFatG, transFatG, sodiumMg };
}

function estimateWaterLogCaffeineMg(entry: WaterLogEntry): number {
  const ml = Math.max(0, entry.ml || 0);
  if (ml <= 0) return 0;
  const n = entry.drinkName ?? '';
  if (entry.drinkCategory === 'coffee' || /咖啡|美式|拿铁|摩卡/.test(n)) {
    return (/拿铁|摩卡|星冰乐|生椰/.test(n) ? 28 : 45) * (ml / 100);
  }
  if (entry.drinkCategory === 'tea' || /茶|乌龙|奶茶/.test(n)) {
    if (/大麦茶|菊花茶|酸梅汤|凉茶|王老吉|加多宝/.test(n)) return 0;
    return 18 * (ml / 100);
  }
  if (/红牛|东鹏|魔爪|能量/.test(n)) return 32 * (ml / 100);
  if (/可乐|cola|百事/i.test(n)) return 10 * (ml / 100);
  return 0;
}

export function buildBeverageDayContext(params: {
  profile: UserProfile;
  targets: DailyTargets;
  dayFoods: readonly FoodLogEntry[];
  waterLogs?: readonly WaterLogEntry[];
  dayExercises?: readonly ExerciseLogEntry[];
  dayMetric?: DailyBodyMetric;
  currentTimeStr?: string;
}): BeverageDayContext {
  const {
    profile,
    targets,
    dayFoods,
    waterLogs = [],
    dayExercises = [],
    dayMetric,
    currentTimeStr,
  } = params;

  const currentHour = parseHourFromTimeStr(currentTimeStr);

  let foodKcal = 0;
  let foodCarbsG = 0;
  let foodProteinG = 0;
  let foodSugarG = 0;
  let foodSatFatG = 0;
  let foodTransFatG = 0;
  let foodSodiumMg = 0;
  for (const entry of dayFoods) {
    foodKcal += Math.max(0, entry.calories || 0);
    foodCarbsG += Math.max(0, entry.carbs || 0);
    foodProteinG += Math.max(0, entry.protein || 0);
    const m = estimateFoodLogMicros(entry);
    foodSugarG += m.sugarG;
    foodSatFatG += m.satFatG;
    foodTransFatG += m.transFatG;
    foodSodiumMg += m.sodiumMg;
  }

  let drinkKcal = 0;
  let drinkCarbsG = 0;
  let drinkProteinG = 0;
  let drinkSugarG = 0;
  let drinkSatFatG = 0;
  let drinkTransFatG = 0;
  let drinkSodiumMg = 0;
  let drinkCaffeineMg = 0;
  let loggedWaterMl = 0;
  for (const w of waterLogs) {
    const ml = Math.max(0, w.ml || 0);
    loggedWaterMl += ml;
    drinkKcal += Math.max(0, w.calories || 0);
    drinkCarbsG += Math.max(0, w.carbs || 0);
    drinkProteinG += Math.max(0, w.protein || 0);
    const sugarVal = typeof w.sugar === 'number' ? Math.max(0, w.sugar) : 0;
    const fatVal = typeof w.fat === 'number' ? Math.max(0, w.fat) : 0;
    drinkSugarG += sugarVal;
    drinkSatFatG += fatVal * 0.45;
    drinkSodiumMg += Math.max(0, w.sodiumMg || 0);
    drinkCaffeineMg += estimateWaterLogCaffeineMg(w);
  }

  const consumedWaterMl = Math.max(dayMetric?.waterMl ?? 0, loggedWaterMl);
  const consumedKcal = foodKcal + drinkKcal;
  const consumedCarbsG = round1(foodCarbsG + drinkCarbsG);
  const consumedProteinG = round1(foodProteinG + drinkProteinG);
  const consumedSugarG = round1(foodSugarG + drinkSugarG);
  const consumedSatFatG = round1(foodSatFatG + drinkSatFatG);
  const consumedTransFatG = round1(foodTransFatG + drinkTransFatG);
  const consumedSodiumMg = Math.round(foodSodiumMg + drinkSodiumMg);
  const consumedCaffeineMg = Math.round(drinkCaffeineMg);

  const exerciseKcal = dayExercises.reduce((s, e) => s + Math.max(0, e.caloriesBurned || 0), 0);
  const steps = Math.max(dayMetric?.steps ?? 0, dayMetric?.sensorSteps ?? 0);
  const stepKcal =
    steps > 0 ? estimateStepCalories(steps, profile.weightKg ?? 65) : 0;
  // 防止专项运动与步数重复高估，仅取两者较大值加上较小值的 35%
  const burnedKcal = Math.round(
    Math.max(exerciseKcal, stepKcal) + Math.min(exerciseKcal, stepKcal) * 0.35
  );

  const budgets = calculateDailyHealthBudgets({
    profile,
    targets,
    burnedKcal,
    daySodiumMg: consumedSodiumMg,
    dayProteinG: consumedProteinG,
    currentHour,
  });

  const remainingKcal = targets.calories + burnedKcal * 0.5 - consumedKcal;
  const targetKcalSafe = Math.max(1, targets.calories);
  const targetCarbSafe = Math.max(1, targets.carbs);

  return {
    budgets,
    consumedWaterMl,
    consumedKcal,
    consumedCarbsG,
    consumedSugarG,
    consumedSatFatG,
    consumedTransFatG,
    consumedSodiumMg,
    consumedCaffeineMg,
    burnedKcal,
    remainingKcal,
    foodCalorieRatio: consumedKcal / targetKcalSafe,
    foodCarbRatio: consumedCarbsG / targetCarbSafe,
    currentHour,
  };
}

function snapRecommendedMl(rawMl: number): number {
  if (!Number.isFinite(rawMl) || rawMl < 30) return 0;
  if (rawMl < 100) return Math.floor(rawMl / 10) * 10;
  return Math.floor(rawMl / 50) * 50;
}

function getBaseSessionCapMl(
  item: FoodItem,
  tag: BeverageTwoCharTag,
  grade: BeverageHealthGrade,
  isPlainZeroWater: boolean,
  isAlcohol: boolean,
  remainingFluidMl: number
): number {
  if (isPlainZeroWater) {
    return Math.min(500, Math.max(200, remainingFluidMl));
  }
  if (isAlcohol) {
    if (/白酒|威士忌|伏特加|朗姆|白兰地/.test(item.name)) return 30;
    if (/啤酒|乌苏|青岛|百威|喜力|科罗娜/.test(item.name)) return 200;
    return 100;
  }
  if (grade === 'A') {
    if (tag === '茶饮') return 400;
    if (tag === '咖啡' || tag === '乳饮') return 300;
    if (tag === '蔬汁') return 250;
    return 350;
  }
  if (grade === 'B') {
    if (tag === '乳饮' || tag === '饮料') return 300;
    if (tag === '咖啡' || tag === '茶饮') return 250;
    return 200;
  }
  if (grade === 'C') {
    return tag === '乳饮' ? 200 : 150;
  }
  return tag === '乳饮' ? 150 : 100;
}

export function evaluateBeverageHealthForUser(
  item: FoodItem,
  ctx: BeverageDayContext,
  tag?: BeverageTwoCharTag
): BeverageHealthAssessment {
  const resolvedTag = tag ?? getBeverageTwoCharTag(item);
  const vals = resolveNutritionFacts(item).values;
  const { grade, hasSweetener, isAlcohol, caffeineMgPer100ml, nonDairySugar } =
    computeBeverageNutriGrade(item, resolvedTag);

  const isPlainZeroWater =
    !isAlcohol &&
    !hasSweetener &&
    caffeineMgPer100ml === 0 &&
    vals.kcal === 0 &&
    vals.sodiumMg <= 30;

  const remainingFluidMl = Math.max(0, ctx.budgets.effectiveWaterTargetMl - ctx.consumedWaterMl);
  let capMl = getBaseSessionCapMl(
    item,
    resolvedTag,
    grade,
    isPlainZeroWater,
    isAlcohol,
    remainingFluidMl
  );

  // 纯水在极度超量 (>170% 目标) 时提示暂缓，避免水中毒风险
  if (isPlainZeroWater && ctx.consumedWaterMl >= ctx.budgets.effectiveWaterTargetMl * 1.7) {
    capMl = 0;
  } else if (!isPlainZeroWater) {
    // 1. 当日非纯水液体余量约束
    const nonWaterFluidRoom = Math.max(
      0,
      ctx.budgets.effectiveWaterTargetMl * 1.25 - ctx.consumedWaterMl
    );
    capMl = Math.min(capMl, nonWaterFluidRoom);

    // 2. 剩余热量约束
    if (vals.kcal > 0) {
      const kcalRoom = Math.max(0, ctx.remainingKcal);
      capMl = Math.min(capMl, (kcalRoom / vals.kcal) * 100);
    }

    // 3. WHO 游离糖限额（减重或超重/肥胖用户按理想 5%E 收紧）
    if (nonDairySugar > 0) {
      const sugarLimit = ctx.budgets.isWeightLossOrHighBmi
        ? ctx.budgets.idealFreeSugarG
        : ctx.budgets.maxFreeSugarG;
      const sugarRoom = Math.max(0, sugarLimit - ctx.consumedSugarG);
      capMl = Math.min(capMl, (sugarRoom / nonDairySugar) * 100);
    }

    // 4. 饱和脂肪 / 反式脂肪限额
    if (vals.saturatedFat > 0) {
      const satRoom = Math.max(0, ctx.budgets.saturatedFatCapG - ctx.consumedSatFatG);
      capMl = Math.min(capMl, (satRoom / vals.saturatedFat) * 100);
    }
    if (vals.transFat > 0) {
      const transRoom = Math.max(0, ctx.budgets.transFatCapG - ctx.consumedTransFatG);
      capMl = Math.min(capMl, (transRoom / vals.transFat) * 100);
    }

    // 5. 钠限额
    if (vals.sodiumMg > 0) {
      const sodiumRoom = Math.max(0, ctx.budgets.sodiumLimitMg - ctx.consumedSodiumMg);
      capMl = Math.min(capMl, (sodiumRoom / vals.sodiumMg) * 100);
    }

    // 6. FDA/EFSA 咖啡因限额 + 未成年人禁止 + 晚间睡眠保护窗口
    if (caffeineMgPer100ml > 0) {
      if (ctx.budgets.isMinor || ctx.currentHour >= 18) {
        capMl = 0;
      } else {
        const dailyRem = Math.max(0, ctx.budgets.caffeineLimitMg - ctx.consumedCaffeineMg);
        const effRem = Math.min(dailyRem, ctx.budgets.eveningCaffeineCapMg);
        capMl = Math.min(capMl, (effRem / caffeineMgPer100ml) * 100);
      }
    }

    // 7. 酒精未成年人禁饮
    if (isAlcohol && ctx.budgets.isMinor) {
      capMl = 0;
    }

    // 8. 当日总热量或碳水接近/超标时对 C/D 级含糖饮品进一步收紧
    if (grade === 'C' || grade === 'D') {
      if (ctx.foodCalorieRatio >= 1.05 || ctx.foodCarbRatio >= 1.05) {
        capMl = 0;
      } else if (ctx.foodCalorieRatio >= 0.95 || ctx.foodCarbRatio >= 0.95) {
        capMl = Math.min(capMl, 100);
      }
    }
  }

  const recommendedMl = snapRecommendedMl(capMl);
  const recommendedText = recommendedMl > 0 ? `推荐 ${recommendedMl}ml` : '今日不推荐';

  let healthLabel: BeverageHealthAssessment['healthLabel'];
  let tone: BeverageHealthTone;
  let isHealthy: boolean;

  if (recommendedMl === 0 || grade === 'D') {
    healthLabel = '慎饮';
    tone = 'caution';
    isHealthy = false;
  } else if (grade === 'A') {
    healthLabel = '健康';
    tone = 'healthy';
    isHealthy = true;
  } else if (grade === 'B') {
    if (recommendedMl >= 150) {
      healthLabel = '较健康';
      tone = 'good';
      isHealthy = true;
    } else {
      healthLabel = '适量';
      tone = 'moderate';
      isHealthy = false;
    }
  } else {
    healthLabel = '适量';
    tone = 'moderate';
    isHealthy = false;
  }

  return {
    grade,
    tone,
    healthLabel,
    isHealthy,
    recommendedMl,
    recommendedText,
    caffeineMgPer100ml,
    hasSweetener,
    isAlcohol,
  };
}

const BEVERAGE_ASSESSMENT_CACHE = new WeakMap<
  BeverageDayContext,
  Map<string, BeverageHealthAssessment>
>();

/**
 * 基于当日上下文对象引用的 O(1) 饮品健康评估缓存，避免列表滚动与打字时重复运算。
 */
export function evaluateBeverageHealthCached(
  item: FoodItem,
  ctx: BeverageDayContext,
  tag?: BeverageTwoCharTag
): BeverageHealthAssessment {
  let map = BEVERAGE_ASSESSMENT_CACHE.get(ctx);
  if (!map) {
    map = new Map<string, BeverageHealthAssessment>();
    BEVERAGE_ASSESSMENT_CACHE.set(ctx, map);
  }
  const cacheKey = tag ? `${item.id}\u0001${tag}` : item.id;
  const hit = map.get(cacheKey);
  if (hit) return hit;
  const computed = evaluateBeverageHealthForUser(item, ctx, tag);
  map.set(cacheKey, computed);
  return computed;
}
