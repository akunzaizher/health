import type {
  DailyBodyMetric,
  DailyTargets,
  ExerciseLogEntry,
  FoodItem,
  FoodLogEntry,
  UserProfile,
  WaterLogEntry,
} from '../types/health';
import { isBeverageFoodItem, resolveFoodGi } from '../data/foodDatabase';
import { calculateRecommendedServing } from './nutrition';
import { resolveNutritionFacts } from './nutritionLabel';
import {
  buildBeverageDayContext,
  evaluateBeverageHealthCached,
  type BeverageDayContext,
  type BeverageHealthGrade,
  type BeverageHealthTone,
} from './beverageHealth';

export interface FoodHealthAssessment {
  grade: BeverageHealthGrade;
  tone: BeverageHealthTone;
  healthLabel: '健康' | '较健康' | '适量' | '控量' | '慎饮';
  recommendedAmount: number;
  unit: 'g' | 'ml';
  recommendedText: string;
}

export interface FoodLibraryDayContext {
  beverageCtx: BeverageDayContext;
  remainingBudget: {
    calories: number;
    protein: number;
    carbs: number;
    fat: number;
  };
  remainingSugarG: number;
  remainingSaturatedFatG: number;
  remainingSodiumMg: number;
}

export function buildFoodLibraryDayContext(params: {
  profile: UserProfile;
  targets: DailyTargets;
  dayFoods: readonly FoodLogEntry[];
  waterLogs?: readonly WaterLogEntry[];
  dayExercises?: readonly ExerciseLogEntry[];
  dayMetric?: DailyBodyMetric;
  currentTimeStr?: string;
}): FoodLibraryDayContext {
  const beverageCtx = buildBeverageDayContext(params);
  let consumedProtein = 0;
  let consumedFat = 0;
  for (const f of params.dayFoods) {
    consumedProtein += Math.max(0, f.protein || 0);
    consumedFat += Math.max(0, f.fat || 0);
  }
  for (const w of params.waterLogs ?? []) {
    consumedProtein += Math.max(0, w.protein || 0);
    consumedFat += Math.max(0, w.fat || 0);
  }
  const { budgets } = beverageCtx;
  const sugarLimit = budgets.isWeightLossOrHighBmi
    ? budgets.idealFreeSugarG
    : budgets.maxFreeSugarG;

  return {
    beverageCtx,
    remainingBudget: {
      calories: Math.max(0, params.targets.calories + beverageCtx.burnedKcal - beverageCtx.consumedKcal),
      protein: Math.max(0, params.targets.protein - consumedProtein),
      carbs: Math.max(0, params.targets.carbs - beverageCtx.consumedCarbsG),
      fat: Math.max(0, params.targets.fat - consumedFat),
    },
    remainingSugarG: Math.max(0, sugarLimit - beverageCtx.consumedSugarG),
    remainingSaturatedFatG: Math.max(0, budgets.saturatedFatCapG - beverageCtx.consumedSatFatG),
    remainingSodiumMg: Math.max(0, budgets.sodiumLimitMg - beverageCtx.consumedSodiumMg),
  };
}

function evaluateSolidFoodGrade(item: FoodItem): BeverageHealthGrade {
  const vals = resolveNutritionFacts(item).values;
  const gi = resolveFoodGi(item);

  // Aligns with Open Food Facts Nutri-Score 2023 & China DRIs 2023 heuristic
  let score = 0;
  if (vals.kcal >= 420) score += 3;
  else if (vals.kcal >= 300) score += 2;
  else if (vals.kcal >= 190) score += 1;
  else if (vals.kcal <= 100) score -= 1;

  if (vals.sugar >= 20) score += 3;
  else if (vals.sugar >= 10) score += 2;
  else if (vals.sugar >= 5) score += 1;

  if (vals.saturatedFat >= 7) score += 3;
  else if (vals.saturatedFat >= 4) score += 2;
  else if (vals.saturatedFat >= 2) score += 1;

  if (vals.transFat > 0.3) score += 3;

  if (vals.sodiumMg >= 800) score += 3;
  else if (vals.sodiumMg >= 500) score += 2;
  else if (vals.sodiumMg >= 300) score += 1;

  if (gi === 'high') score += 2;
  else if (gi === 'low') score -= 1;

  if (vals.protein >= 14) score -= 2;
  else if (vals.protein >= 7) score -= 1;

  if (score <= 0) return 'A';
  if (score <= 2) return 'B';
  if (score <= 5) return 'C';
  return 'D';
}

const FOOD_ASSESSMENT_CACHE = new WeakMap<
  FoodLibraryDayContext,
  Map<string, FoodHealthAssessment>
>();

/**
 * 综合食品/饮品健康度与当日个性化推荐量评估（WeakMap O(1) 缓存）。
 */
export function evaluateFoodHealthCached(
  item: FoodItem,
  ctx: FoodLibraryDayContext
): FoodHealthAssessment {
  let map = FOOD_ASSESSMENT_CACHE.get(ctx);
  if (!map) {
    map = new Map<string, FoodHealthAssessment>();
    FOOD_ASSESSMENT_CACHE.set(ctx, map);
  }
  const hit = map.get(item.id);
  if (hit) return hit;

  let result: FoodHealthAssessment;
  if (isBeverageFoodItem(item)) {
    const bev = evaluateBeverageHealthCached(item, ctx.beverageCtx);
    result = {
      grade: bev.grade,
      tone: bev.tone,
      healthLabel: bev.healthLabel,
      recommendedAmount: bev.recommendedMl,
      unit: 'ml',
      recommendedText: bev.recommendedText,
    };
  } else {
    const vals = resolveNutritionFacts(item).values;
    const rec = calculateRecommendedServing(
      {
        ...item.per100g,
        sugar: vals.sugar,
        saturatedFat: vals.saturatedFat,
        transFat: vals.transFat,
        sodiumMg: vals.sodiumMg,
      },
      ctx.remainingBudget,
      Boolean(item.isSnack),
      item.intlHealthyServingG,
      undefined,
      {
        remainingSugarG: ctx.remainingSugarG,
        remainingSaturatedFatG: ctx.remainingSaturatedFatG,
        remainingSodiumMg: ctx.remainingSodiumMg,
      }
    );
    const grade = evaluateSolidFoodGrade(item);
    const amt = rec.recommendedGrams;
    const recommendedText = amt > 0 ? `推荐 ${amt}g` : '今日控量';

    let healthLabel: FoodHealthAssessment['healthLabel'];
    let tone: BeverageHealthTone;
    if (amt === 0 || grade === 'D') {
      healthLabel = '控量';
      tone = 'caution';
    } else if (grade === 'A') {
      healthLabel = '健康';
      tone = 'healthy';
    } else if (grade === 'B') {
      healthLabel = '较健康';
      tone = 'good';
    } else {
      healthLabel = '适量';
      tone = 'moderate';
    }

    result = {
      grade,
      tone,
      healthLabel,
      recommendedAmount: amt,
      unit: 'g',
      recommendedText,
    };
  }

  map.set(item.id, result);
  return result;
}
