import type {
  CountryCode,
  DailyBodyMetric,
  DailyTargets,
  FoodLogEntry,
  Gender,
  MealType,
  NutritionPer100g,
  ServingRecommendation,
  UserProfile,
} from '../types/health';
import {
  getCountryMealCarbBudgets,
  resolveCountryAgeStandard,
  type MealCarbBudget,
} from '../data/countries';

export const MAX_SELECTABLE_AGE = 120;

export interface BirthDateBounds {
  /** 允许选择的最小出生日期 YYYY-MM-DD（在所选国家当天恰好满 maxAge 周岁） */
  minDateStr: string;
  /** 允许选择的最大出生日期 YYYY-MM-DD（所选国家当天日期） */
  maxDateStr: string;
  minY: number;
  minM: number;
  minD: number;
  maxY: number;
  maxM: number;
  maxD: number;
}

/**
 * 根据所选国家实时日期 YYYY-MM-DD 动态推算滚轮与数字键盘共同遵循的合法出生日期范围：
 * - 最晚可选：所选国家当天（不可晚于今天）
 * - 最早可选：当天减 (maxAge + 1) 年再加 1 天，确保在当天核算的真实周岁严格 ≤ maxAge
 *   例：2026-12-03（maxAge=120）-> 最早 1905-12-04（当天正好 120 岁；1905-12-03 已满 121 岁）
 *   到 2026-12-04 -> 自动推进为 1905-12-05；到 2026-12-31 -> 自动推进为 1906-01-01
 */
export function getBirthDateBounds(
  referenceDateStr: string,
  maxAge = MAX_SELECTABLE_AGE
): BirthDateBounds {
  const [ry, rm, rd] = referenceDateStr.split('-').map(Number);
  const now = new Date();
  const safeY = Number.isFinite(ry) && ry >= 1970 ? ry : now.getFullYear();
  const safeM = Number.isFinite(rm) && rm >= 1 && rm <= 12 ? rm : now.getMonth() + 1;
  const safeD = Number.isFinite(rd) && rd >= 1 && rd <= 31 ? rd : now.getDate();

  const baseYear = safeY - (maxAge + 1);
  const baseMonthDays = new Date(Date.UTC(baseYear, safeM, 0)).getUTCDate();
  const minUtc = new Date(Date.UTC(baseYear, safeM - 1, Math.min(safeD, baseMonthDays) + 1));
  const minY = minUtc.getUTCFullYear();
  const minM = minUtc.getUTCMonth() + 1;
  const minD = minUtc.getUTCDate();
  const pad = (n: number) => String(n).padStart(2, '0');

  return {
    minDateStr: `${minY}-${pad(minM)}-${pad(minD)}`,
    maxDateStr: `${safeY}-${pad(safeM)}-${pad(safeD)}`,
    minY,
    minM,
    minD,
    maxY: safeY,
    maxM: safeM,
    maxD: safeD,
  };
}

/**
 * 依据出生日期 YYYY-MM-DD 与所选国家参考日期计算真实周岁（每年到达生日自然 +1，最小 1 岁）。
 * 不再对已保存出生日期做 120 岁强行截断，避免跨过 121 岁生日后显示年龄与出生日期矛盾。
 */
export function calculateAgeFromBirthDate(birthDate: string, referenceDateStr: string): number {
  const [by, bm, bd] = birthDate.split('-').map(Number);
  const [ry, rm, rd] = referenceDateStr.split('-').map(Number);
  if (![by, bm, bd, ry, rm, rd].every((n) => Number.isFinite(n))) return 25;
  let age = ry - by;
  if (rm < bm || (rm === bm && rd < bd)) {
    age -= 1;
  }
  return Math.max(1, age);
}

/**
 * 更改年龄时，仅同步调整出生日期的年份（保留原有月、日，不清空出生日期），
 * 并确保同步后的出生日期严格落在所选国家当天的合法可选范围 [minDateStr, maxDateStr] 内且周岁精确等于 targetAge。
 */
export function syncBirthDateYearToAge(
  birthDate: string,
  targetAge: number,
  referenceDateStr: string
): string {
  const [, bm, bd] = birthDate.split('-').map(Number);
  const [ry, rm, rd] = referenceDateStr.split('-').map(Number);
  if (![bm, bd, ry, rm, rd].every((n) => Number.isFinite(n))) return birthDate;

  const safeAge = Math.max(1, Math.min(MAX_SELECTABLE_AGE, Math.round(targetAge)));
  const bounds = getBirthDateBounds(referenceDateStr, MAX_SELECTABLE_AGE);
  const birthdayPassedThisYear = rm > bm || (rm === bm && rd >= bd);
  let nextYear = ry - safeAge - (birthdayPassedThisYear ? 0 : 1);
  let maxDay = new Date(nextYear, bm, 0).getDate();
  let safeDay = Math.min(bd, maxDay);

  const pad = (n: number) => String(n).padStart(2, '0');
  let candidate = `${nextYear}-${pad(bm)}-${pad(safeDay)}`;

  // 闰日（02-29）落到平年截成 02-28 时，在 02-28 当天可能使周岁多出 1 岁；顺延 1 年确保周岁严格对齐且不越界
  if (
    candidate < bounds.minDateStr ||
    calculateAgeFromBirthDate(candidate, referenceDateStr) > safeAge
  ) {
    nextYear += 1;
    maxDay = new Date(nextYear, bm, 0).getDate();
    safeDay = Math.min(bd, maxDay);
    candidate = `${nextYear}-${pad(bm)}-${pad(safeDay)}`;
    if (calculateAgeFromBirthDate(candidate, referenceDateStr) < safeAge && safeDay > 1) {
      safeDay -= 1;
      candidate = `${nextYear}-${pad(bm)}-${pad(safeDay)}`;
    }
  }

  if (candidate < bounds.minDateStr) return bounds.minDateStr;
  if (candidate > bounds.maxDateStr) return bounds.maxDateStr;
  return candidate;
}

export const KJ_PER_KCAL = 4.184;

export function kjToKcal(kj: number): number {
  return Math.round((kj / KJ_PER_KCAL) * 10) / 10;
}

export function kcalToKj(kcal: number): number {
  return Math.round(kcal * KJ_PER_KCAL);
}

export function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

export function scaleNutrition(per100g: NutritionPer100g, grams: number) {
  const ratio = Math.max(0, grams) / 100;
  return {
    calories: Math.round(per100g.kcal * ratio),
    kj: Math.round((per100g.kj ?? kcalToKj(per100g.kcal)) * ratio),
    protein: round1(per100g.protein * ratio),
    carbs: round1(per100g.carbs * ratio),
    fat: round1(per100g.fat * ratio),
    sodiumMg: per100g.sodiumMg ? Math.round(per100g.sodiumMg * ratio) : undefined,
  };
}

export interface BmiAssessment {
  value: number;
  status: '偏瘦' | '正常' | '超重' | '肥胖';
  normalRangeText: string;
  isHealthy: boolean;
}

export function calculateBmiAssessment(
  weightKg: number | undefined,
  heightCm: number | undefined,
  countryCode: CountryCode,
  age = 25
): BmiAssessment | null {
  if (
    typeof weightKg !== 'number' ||
    !Number.isFinite(weightKg) ||
    weightKg <= 0 ||
    typeof heightCm !== 'number' ||
    !Number.isFinite(heightCm) ||
    heightCm <= 0
  ) {
    return null;
  }
  const ageStd = resolveCountryAgeStandard(countryCode, 'male', age);
  const safeWeight = Math.max(1, weightKg);
  const hM = Math.max(0.01, heightCm / 100);
  const raw = safeWeight / (hM * hM);
  const value = round1(Math.min(999.9, raw));

  let status: BmiAssessment['status'] = '正常';
  if (value < ageStd.bmiNormalMin) status = '偏瘦';
  else if (value <= ageStd.bmiNormalMax) status = '正常';
  else if (value <= ageStd.bmiOverweightMax) status = '超重';
  else status = '肥胖';

  return {
    value,
    status,
    normalRangeText: `${ageStd.bmiNormalMin}-${ageStd.bmiNormalMax}`,
    isHealthy: status === '正常',
  };
}

export interface DynamicMetabolicEstimate {
  formula: 'katch_mcardle' | 'mifflin_st_jeor';
  bmrKcal: number;
  tdeeKcal: number;
  waterMl: number;
}

/**
 * 动态代谢与基础饮水引擎：
 * - 具备有效体脂率（3%–65%）时优先采用 Katch-McArdle 去脂体重公式；
 * - 否则在具备身高与体重时采用 Mifflin-St Jeor 公式；
 * - 身高/体重未填写时返回 null，自动回落至各国官方分龄膳食参考标准。
 */
export function calculateDynamicMetabolicEstimate(
  profile: Pick<UserProfile, 'gender' | 'age' | 'heightCm' | 'weightKg' | 'bodyFatPct'>
): DynamicMetabolicEstimate | null {
  const w = profile.weightKg;
  if (typeof w !== 'number' || !Number.isFinite(w) || w <= 0) return null;

  const bf = profile.bodyFatPct;
  let formula: DynamicMetabolicEstimate['formula'];
  let bmr: number;

  if (typeof bf === 'number' && Number.isFinite(bf) && bf >= 3 && bf <= 65) {
    formula = 'katch_mcardle';
    const leanMassKg = w * (1 - bf / 100);
    bmr = 370 + 21.6 * leanMassKg;
  } else {
    const h = profile.heightCm;
    if (typeof h !== 'number' || !Number.isFinite(h) || h <= 0) return null;
    formula = 'mifflin_st_jeor';
    const age = profile.age ?? 25;
    bmr = 10 * w + 6.25 * h - 5 * age + (profile.gender === 'male' ? 5 : -161);
  }

  const safeBmr = Math.max(800, Math.round(bmr));
  const tdeeKcal = Math.min(4200, Math.max(1100, Math.round((safeBmr * 1.375) / 10) * 10));
  const waterMl = Math.min(3200, Math.max(1200, Math.round((w * 32) / 50) * 50));

  return {
    formula,
    bmrKcal: safeBmr,
    tdeeKcal,
    waterMl,
  };
}

export function getEffectiveTargets(profile: UserProfile): DailyTargets {
  const ageStd = resolveCountryAgeStandard(profile.countryCode, profile.gender, profile.age);
  const nationalBase = ageStd.targets;
  const dynamic = !ageStd.isMinor ? calculateDynamicMetabolicEstimate(profile) : null;

  const dynamicCalories = dynamic ? dynamic.tdeeKcal : nationalBase.calories;
  const dynamicRatio = dynamicCalories / Math.max(1, nationalBase.calories);
  const base: DailyTargets = dynamic
    ? {
        ...nationalBase,
        calories: dynamicCalories,
        protein: Math.round(nationalBase.protein * dynamicRatio),
        carbs: Math.round(nationalBase.carbs * dynamicRatio),
        fat: Math.round(nationalBase.fat * dynamicRatio),
        waterMl: Math.max(nationalBase.waterMl, dynamic.waterMl),
      }
    : nationalBase;

  const g = profile.healthGoals;
  if (!g) return base;

  const calories =
    g.targetCalories && g.targetCalories >= 300 ? Math.round(g.targetCalories) : base.calories;
  const ratio = calories / Math.max(1, base.calories);

  const sleepMinH =
    g.targetSleepHours && g.targetSleepHours >= 4
      ? round1(Math.max(4, g.targetSleepHours - 0.5))
      : base.sleepMinH;
  const sleepMaxH =
    g.targetSleepHours && g.targetSleepHours >= 4
      ? round1(Math.min(16, g.targetSleepHours + 0.5))
      : base.sleepMaxH;

  return {
    ...base,
    calories,
    protein: Math.round(base.protein * ratio),
    carbs: Math.round(base.carbs * ratio),
    fat: Math.round(base.fat * ratio),
    waterMl: g.targetWaterMl && g.targetWaterMl >= 200 ? Math.round(g.targetWaterMl) : base.waterMl,
    sleepMinH,
    sleepMaxH,
  };
}

/**
 * 依据当前国家与分龄标准推算默认健康身体目标参考值（供设置页占位提示）
 */
export function getRecommendedBodyGoals(profile: UserProfile) {
  const ageStd = resolveCountryAgeStandard(profile.countryCode, profile.gender, profile.age);
  const midBmi = (ageStd.bmiNormalMin + ageStd.bmiNormalMax) / 2;
  const weightKg =
    typeof profile.heightCm === 'number' && Number.isFinite(profile.heightCm) && profile.heightCm > 0
      ? round1(midBmi * Math.pow(Math.max(0.45, Math.min(2.5, profile.heightCm / 100)), 2))
      : undefined;
  return {
    weightKg,
    bodyFatPct: profile.gender === 'male' ? 15.0 : 22.0,
    waistCm: profile.gender === 'male' ? 85.0 : 78.0,
    calories: ageStd.targets.calories,
    waterMl: ageStd.targets.waterMl,
    sleepHours: round1((ageStd.targets.sleepMinH + ageStd.targets.sleepMaxH) / 2),
  };
}

export function summarizeFoodLogs(logs: FoodLogEntry[]) {
  return logs.reduce(
    (acc, item) => ({
      calories: acc.calories + item.calories,
      protein: round1(acc.protein + item.protein),
      carbs: round1(acc.carbs + item.carbs),
      fat: round1(acc.fat + item.fat),
      sodiumMg: acc.sodiumMg + (item.sodiumMg ?? 0),
    }),
    { calories: 0, protein: 0, carbs: 0, fat: 0, sodiumMg: 0 }
  );
}

export interface MonthlyLateNightAdvice {
  monthKey: string;
  usedNights: number;
  recommendedMaxNights: number;
  maxKcalPerNight: number;
  totalMonthKcal: number;
  statusText: string;
  isOver: boolean;
}

export function getMonthlyLateNightAdvice(
  foodLogs: FoodLogEntry[],
  referenceDate: string,
  bmi: BmiAssessment | null
): MonthlyLateNightAdvice {
  const monthKey = referenceDate.slice(0, 7);
  const monthLateLogs = foodLogs.filter(
    (f) => f.mealType === 'late_night' && f.date.startsWith(monthKey)
  );
  const distinctDays = new Set(monthLateLogs.map((f) => f.date)).size;
  const totalMonthKcal = monthLateLogs.reduce((s, f) => s + f.calories, 0);

  const bmiStatus = bmi?.status ?? '正常';
  const recommendedMaxNights = bmiStatus === '偏瘦' ? 6 : bmiStatus === '正常' ? 4 : 2;
  const maxKcalPerNight = bmiStatus === '偏瘦' ? 280 : bmiStatus === '正常' ? 200 : 150;
  const isOver = distinctDays > recommendedMaxNights;

  const statusText = isOver
    ? '本月已超建议次数，建议减少夜间进食'
    : `每月建议不超过 ${recommendedMaxNights} 次，单次 ${maxKcalPerNight} kcal 内`;

  return {
    monthKey,
    usedNights: distinctDays,
    recommendedMaxNights,
    maxKcalPerNight,
    totalMonthKcal,
    statusText,
    isOver,
  };
}

export function calcSleepHoursFromTimes(bedTime: string, wakeTime: string): number {
  const [bh, bm] = bedTime.split(':').map(Number);
  const [wh, wm] = wakeTime.split(':').map(Number);
  if ([bh, bm, wh, wm].some((n) => !Number.isFinite(n))) return 0;
  let diffMin = wh * 60 + wm - (bh * 60 + bm);
  if (diffMin <= 0) diffMin += 24 * 60;
  return round1(diffMin / 60);
}

/**
 * 根据能量密度与食物属性推算国际标准健康单次参考份量 (WHO / FAO / USDA / 膳食指南)
 */
function inferIntlStandardServingG(per100g: NutritionPer100g, isSnack: boolean): number {
  if (isSnack) {
    if (per100g.kcal <= 55) return 200; // 低热量/含糖饮料单次建议 ≤200ml
    if (per100g.kcal >= 450) return 25; // 高密度坚果/薯片/黑巧：20-30g
    if (per100g.kcal >= 300) return 35; // 饼干/能量零食：30-40g
    return 50;
  }
  // 正餐/主食/蛋白/蔬果
  if (per100g.kcal <= 50) return 200; // 蔬菜/低卡汤类：150-200g
  if (per100g.kcal <= 130) return 160; // 米饭/酸奶/鲜果/虾：150-180g
  if (per100g.kcal <= 220) return 130; // 肉蛋鱼/主食面点：100-150g
  if (per100g.kcal <= 350) return 90;  // 高能量主食/肉类：80-100g
  return 45; // 干燕麦/坚果酱等高密度食材：30-50g
}

export interface MealCarbSlotStatus extends MealCarbBudget {
  usedG: number;
  remainingSafeG: number;
  status: '稳糖' | '接近上限' | '防飙升预警';
  isOver: boolean;
}

/**
 * 结合各国分时段稳糖标准与当日已摄入记录，核算每个时间点的碳水余量（避免血糖过山车）
 */
export function getDailyMealCarbStatuses(
  countryCode: CountryCode,
  gender: Gender,
  dayFoods: FoodLogEntry[],
  age = 25
): Record<MealType, MealCarbSlotStatus> {
  const budgets = getCountryMealCarbBudgets(countryCode, gender, age);
  const result = {} as Record<MealType, MealCarbSlotStatus>;

  for (const b of budgets) {
    const usedG = round1(
      dayFoods.filter((f) => f.mealType === b.meal).reduce((s, f) => s + f.carbs, 0)
    );
    const remainingSafeG = round1(Math.max(0, b.maxSafeG - usedG));
    const ratio = usedG / Math.max(1, b.maxSafeG);
    const isOver = usedG > b.maxSafeG;
    const status: MealCarbSlotStatus['status'] = isOver
      ? '防飙升预警'
      : ratio >= 0.8
        ? '接近上限'
        : '稳糖';

    result[b.meal] = {
      ...b,
      usedG,
      remainingSafeG,
      status,
      isOver,
    };
  }

  return result;
}

export interface DailyHealthBudgets {
  effectiveWaterTargetMl: number;
  idealFreeSugarG: number;
  maxFreeSugarG: number;
  saturatedFatCapG: number;
  transFatCapG: number;
  sodiumLimitMg: number;
  caffeineLimitMg: number;
  eveningCaffeineCapMg: number;
  isWeightLossOrHighBmi: boolean;
  isMinor: boolean;
  isSenior: boolean;
}

export interface ScientificWaterTargetInput {
  baseWaterMl: number;
  weightKg?: number;
  age?: number;
  isMinor?: boolean;
  isSenior?: boolean;
  burnedKcal?: number;
  daySodiumMg?: number;
  sodiumLimitMg?: number;
  dayProteinG?: number;
  proteinTargetG?: number;
  giCautionActive?: boolean;
  minBoundMl?: number;
  maxBoundMl?: number;
  minSweatAddonMl?: number;
}

/**
 * 统一科学饮水目标公式（对齐 IOM/EFSA 30-35 ml/kg 基线 + ACSM 运动汗液补偿 + 高钠/高蛋白渗透压补偿）：
 * - 基线取「本国分龄饮水目标」与体重基准（adult >= 75kg 适当上浮）的较大值；
 * - 运动汗液补偿约 0.45–0.55 ml/kcal（按年龄段安全封顶）；
 * - 膳食高钠（> 85% 限额）+150ml，高蛋白（> 115% 目标）+100ml，肠胃不适 +300ml。
 */
export function calculateScientificWaterTargetMl(input: ScientificWaterTargetInput): number {
  const effectiveAge = Math.max(1, Math.min(120, Math.round(input.age ?? 25)));
  const isMinor = input.isMinor ?? effectiveAge < 18;
  const isSenior = input.isSenior ?? effectiveAge >= 65;

  const weightAddonMl =
    !isMinor && !isSenior && typeof input.weightKg === 'number' && input.weightKg >= 75
      ? Math.min(250, Math.round(((input.weightKg - 70) * 10) / 50) * 50)
      : 0;

  const maxSweatAddon = effectiveAge <= 5 ? 200 : isSenior ? 350 : 600;
  const minSweatAddon = input.minSweatAddonMl ?? 0;
  const rawSweatMl = Math.round(((Math.max(0, input.burnedKcal ?? 0) * 0.45) / 50)) * 50;
  const sweatFluidMl = Math.min(maxSweatAddon, Math.max(minSweatAddon, rawSweatMl));

  const sodiumLimit = Math.max(1, input.sodiumLimitMg ?? 2000);
  const proteinTarget = Math.max(1, input.proteinTargetG ?? 60);
  const dietFluidMl =
    ((input.daySodiumMg ?? 0) > sodiumLimit * 0.85 ? 150 : 0) +
    ((input.dayProteinG ?? 0) > proteinTarget * 1.15 ? 100 : 0);
  const giFluidMl = input.giCautionActive ? 300 : 0;

  const minBound =
    input.minBoundMl ?? (effectiveAge <= 3 ? 600 : effectiveAge <= 10 ? 800 : 1200);
  const maxBound =
    input.maxBoundMl ??
    (effectiveAge <= 3 ? 1300 : effectiveAge <= 10 ? 2000 : isMinor || isSenior ? 2800 : 4000);

  const raw = Math.max(0, input.baseWaterMl) + sweatFluidMl + weightAddonMl + dietFluidMl + giFluidMl;
  const clamped = Math.min(maxBound, Math.max(minBound, raw));
  return Math.round(clamped / 50) * 50;
}

/**
 * 每日综合生理营养限额（遵循 WHO Free Sugars 5%/10%、中国居民膳食指南 2022 / DRIs 2023、FDA/EFSA 咖啡因限额）。
 */
export function calculateDailyHealthBudgets(params: {
  profile: UserProfile;
  targets: DailyTargets;
  burnedKcal?: number;
  daySodiumMg?: number;
  dayProteinG?: number;
  currentHour?: number;
  giCautionActive?: boolean;
}): DailyHealthBudgets {
  const {
    profile,
    targets,
    burnedKcal = 0,
    daySodiumMg = 0,
    dayProteinG = 0,
    currentHour = 12,
    giCautionActive = false,
  } = params;
  const ageStd = resolveCountryAgeStandard(profile.countryCode, profile.gender, profile.age);
  const bmi = calculateBmiAssessment(
    profile.weightKg,
    profile.heightCm,
    profile.countryCode,
    profile.age
  );
  const targetWeight = profile.healthGoals?.targetWeightKg;
  const isWeightLossOrHighBmi = Boolean(
    (bmi && (bmi.status === '超重' || bmi.status === '肥胖')) ||
      (typeof targetWeight === 'number' &&
        typeof profile.weightKg === 'number' &&
        targetWeight > 0 &&
        profile.weightKg > 0 &&
        targetWeight < profile.weightKg - 0.5)
  );
  const isMinor = ageStd.isMinor;
  const isSenior = (profile.age ?? 25) >= 65;

  const kcalBase = Math.max(1000, targets.calories);
  const rawMaxSugarG = (kcalBase * 0.1) / 4;
  const maxFreeSugarG = round1(
    Math.min(50, Math.max(20, rawMaxSugarG * (isWeightLossOrHighBmi ? 0.8 : 1)))
  );
  const idealFreeSugarG = round1(Math.min(25, maxFreeSugarG * 0.5));
  const saturatedFatCapG = round1(Math.max(10, (kcalBase * 0.1) / 9));
  const transFatCapG = round1(Math.min(2, Math.max(1, (kcalBase * 0.01) / 9)));
  const sodiumLimitMg = Math.max(800, targets.sodiumMg);

  const weightCaffeine =
    typeof profile.weightKg === 'number' && profile.weightKg > 0
      ? Math.round(profile.weightKg * 5.7)
      : 400;
  const caffeineLimitMg = isMinor
    ? 0
    : isSenior
      ? 200
      : Math.min(400, Math.max(150, weightCaffeine));
  const eveningCaffeineCapMg =
    isMinor || currentHour >= 18
      ? 0
      : currentHour >= 15
        ? Math.min(100, caffeineLimitMg)
        : caffeineLimitMg;

  const effectiveWaterTargetMl = calculateScientificWaterTargetMl({
    baseWaterMl: targets.waterMl,
    weightKg: profile.weightKg,
    age: profile.age,
    isMinor,
    isSenior,
    burnedKcal,
    daySodiumMg,
    sodiumLimitMg,
    dayProteinG,
    proteinTargetG: targets.protein,
    giCautionActive,
  });

  return {
    effectiveWaterTargetMl,
    idealFreeSugarG,
    maxFreeSugarG,
    saturatedFatCapG,
    transFatCapG,
    sodiumLimitMg,
    caffeineLimitMg,
    eveningCaffeineCapMg,
    isWeightLossOrHighBmi,
    isMinor,
    isSenior,
  };
}

/**
 * 综合推荐食用量：
 * 1) 当日可食用量 (dailyBudgetGrams)：按今日剩余热量、剩余脂肪、剩余碳水、单次钠上限核算
 * 2) 本时段稳糖碳水限制 (slotCarbCapGrams)：按所选国家当前时间点防血糖过山车上限核算
 * 3) 国际标准健康食用量 (intlStandardGrams)：按 WHO/FAO 与国家膳食指南健康单份标准
 * 4) 可选微量约束 (microLimits)：WHO 游离糖、饱和脂肪与钠余量限制
 * 5) 综合推荐 (recommendedGrams)：取安全交集
 */
export function calculateRecommendedServing(
  per100g: NutritionPer100g,
  remaining: { calories: number; protein: number; carbs: number; fat: number },
  isSnack = true,
  intlHealthyServingG?: number,
  slotRemainingCarbG?: number,
  microLimits?: {
    remainingSugarG?: number;
    remainingSaturatedFatG?: number;
    remainingSodiumMg?: number;
  }
): ServingRecommendation {
  const safeCalBudget = Math.max(0, remaining.calories);
  const safeFatBudget = Math.max(0, remaining.fat);
  const safeCarbBudget = Math.max(0, remaining.carbs);

  const kcalPerG = Math.max(0.05, per100g.kcal / 100);
  const fatPerG = per100g.fat / 100;
  const carbPerG = per100g.carbs / 100;

  // 1) 当日余量可食用量（按单次不超当日剩余热量/脂肪/碳水与单次钠限制）
  const singleCalCap = isSnack ? Math.min(safeCalBudget, 220) : Math.min(safeCalBudget, 650);
  const byCal = Math.floor(singleCalCap / kcalPerG);
  const byFat =
    fatPerG > 0.02 ? Math.floor(Math.min(safeFatBudget, isSnack ? 14 : 24) / fatPerG) : 9999;
  const byCarb =
    carbPerG > 0.05 ? Math.floor(Math.min(safeCarbBudget, isSnack ? 38 : 95) / carbPerG) : 9999;
  const bySodium =
    per100g.sodiumMg && per100g.sodiumMg > 650
      ? Math.floor((550 / per100g.sodiumMg) * 100)
      : 9999;
  const bySugar =
    microLimits?.remainingSugarG !== undefined &&
    typeof per100g.sugar === 'number' &&
    per100g.sugar > 1
      ? Math.floor((Math.max(0, microLimits.remainingSugarG) / per100g.sugar) * 100)
      : 9999;
  const bySatFat =
    microLimits?.remainingSaturatedFatG !== undefined &&
    typeof per100g.saturatedFat === 'number' &&
    per100g.saturatedFat > 0.5
      ? Math.floor((Math.max(0, microLimits.remainingSaturatedFatG) / per100g.saturatedFat) * 100)
      : 9999;
  const byRemSodium =
    microLimits?.remainingSodiumMg !== undefined &&
    typeof per100g.sodiumMg === 'number' &&
    per100g.sodiumMg > 50
      ? Math.floor((Math.max(0, microLimits.remainingSodiumMg) / per100g.sodiumMg) * 100)
      : 9999;

  const rawDaily = Math.min(byCal, byFat, byCarb, bySodium, bySugar, bySatFat, byRemSodium);
  const dailyBudgetGrams =
    safeCalBudget < 25 || rawDaily <= 0
      ? 0
      : Math.max(10, Math.round(Math.min(rawDaily, 450) / 5) * 5);

  // 2) 本时段稳糖碳水上限约束（含碳水 > 3g/100g 的食物受本时段稳糖碳水剩余配额约束）
  let slotCarbCapGrams: number | undefined;
  if (typeof slotRemainingCarbG === 'number' && carbPerG > 0.03) {
    if (slotRemainingCarbG <= 0.5) {
      slotCarbCapGrams = 0;
    } else {
      const rawSlot = Math.floor(slotRemainingCarbG / carbPerG);
      slotCarbCapGrams = Math.max(5, Math.round(Math.min(rawSlot, 450) / 5) * 5);
    }
  }

  // 3) 国际标准健康食用量
  const intlStandardGrams =
    Math.round(
      (intlHealthyServingG && intlHealthyServingG > 0
        ? intlHealthyServingG
        : inferIntlStandardServingG(per100g, isSnack)) / 5
    ) * 5;

  // 4) 综合推荐：兼顾当日余量、本时段稳糖碳水与国际健康份量
  const effectiveCap =
    slotCarbCapGrams !== undefined
      ? Math.min(dailyBudgetGrams, intlStandardGrams, slotCarbCapGrams)
      : Math.min(dailyBudgetGrams, intlStandardGrams);

  const recommendedGrams =
    effectiveCap <= 0 ? 0 : Math.max(5, Math.round(effectiveCap / 5) * 5);

  const scaled = scaleNutrition(per100g, recommendedGrams);
  const reason =
    recommendedGrams === 0
      ? slotCarbCapGrams === 0
        ? '本餐碳水额度已满，建议选择高蛋白或蔬菜'
        : '今日剩余热量不足，建议暂不食用'
      : slotCarbCapGrams !== undefined && slotCarbCapGrams < Math.min(dailyBudgetGrams, intlStandardGrams)
        ? `为平稳餐后血糖已控量 · 约 ${scaled.calories} kcal · 碳水 ${scaled.carbs}g`
        : `当日可用 ${dailyBudgetGrams}g · 国际标准份 ${intlStandardGrams}g · 约 ${scaled.calories} kcal`;

  return {
    recommendedGrams,
    dailyBudgetGrams,
    intlStandardGrams,
    slotCarbCapGrams,
    reason,
  };
}

export function getTodayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function getNowTimeStr(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function shiftDateStr(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(y, m - 1, d + deltaDays);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export function getLastNDates(endDateStr: string, days: number): string[] {
  const res: string[] = [];
  for (let i = days - 1; i >= 0; i--) {
    res.push(shiftDateStr(endDateStr, -i));
  }
  return res;
}

export function formatShortDate(dateStr: string): string {
  const parts = dateStr.split('-');
  return `${Number(parts[1])}/${Number(parts[2])}`;
}

export function getWeekdayLabel(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  const names = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  return names[new Date(y, m - 1, d).getDay()];
}

export function computeWeightMovingAverage(
  dates: string[],
  metrics: Record<string, DailyBodyMetric>,
  windowSize = 7
): Array<{ date: string; weight?: number; avg7?: number }> {
  const recorded: number[] = [];
  return dates.map((date) => {
    const w = metrics[date]?.weightKg;
    if (typeof w === 'number' && w > 0) recorded.push(w);
    const slice = recorded.slice(-windowSize);
    const avg7 =
      slice.length > 0 ? round1(slice.reduce((a, b) => a + b, 0) / slice.length) : undefined;
    return { date, weight: w, avg7 };
  });
}
