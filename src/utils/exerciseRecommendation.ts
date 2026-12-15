import type {
  CountryCode,
  DailyBodyMetric,
  DailyTargets,
  ExerciseLogEntry,
  FoodLogEntry,
  UserProfile,
} from '../types/health';
import { getCountryStandard, resolveCountryAgeStandard } from '../data/countries';
import {
  estimateStepCalories,
  estimateStepDistanceKm,
  getRecommendedDailySteps,
} from '../services/pedometerService';
import {
  calculateBmiAssessment,
  getLastNDates,
  summarizeFoodLogs,
} from './nutrition';

export type ExerciseIntensityLevel = 'recovery' | 'light' | 'moderate' | 'vigorous';

export interface ExerciseAdjustmentFactor {
  label: string;
  detail: string;
  tone: 'neutral' | 'positive' | 'caution';
}

export interface ExerciseActionPlanItem {
  title: string;
  targetText: string;
  estKcal: number;
  tip: string;
}

export interface RecentExerciseContext {
  trackedDaysCount: number;
  recentRecordedDays: number;
  avgDailySteps: number;
  avgDailyExerciseMin: number;
  avgDailyIntakeKcal: number;
  consecutiveHighLoadDays: number;
}

export interface DailyExerciseRecommendation {
  /** 是否已达到启用条件（用户从某一天有数据起，且所选日期不早于首次有数据日期） */
  isActive: boolean;
  inactiveReason?: 'no_data_yet' | 'before_first_data';
  firstDataDate: string | null;
  selectedDate: string;
  hasDataOnSelectedDate: boolean;

  /** 各国权威最新身体活动指南依据 */
  countryCode: CountryCode;
  countryName: string;
  stageLabel: string;
  guidelineSource: string;
  weeklyGuidelineSummary: string;

  /** 科学推荐目标（含步数运动量 + 专项运动量 + 每日推荐饮水量） */
  nationalBaselineSteps: number;
  recommendedSteps: number;
  recommendedStepKm: number;
  recommendedStepKcal: number;
  recommendedActiveMin: number;
  recommendedStructuredMin: number;
  recommendedStructuredKcal: number;
  recommendedTotalKcal: number;
  recommendedWaterMl: number;
  intensityLevel: ExerciseIntensityLevel;
  intensityLabel: string;

  /** 当日已完成与剩余待补 */
  completedSteps: number;
  completedStepKcal: number;
  completedStructuredMin: number;
  completedStructuredKcal: number;
  completedTotalKcal: number;
  completedWaterMl: number;
  remainingSteps: number;
  remainingStructuredMin: number;
  remainingTotalKcal: number;
  remainingWaterMl: number;
  stepCompletionPct: number;
  overallCompletionPct: number;
  waterCompletionPct: number;
  remainingGuidance: string;

  /** 当日输入参数摘要（供 UI 展示与 AI 大模型综合推理） */
  dayIntakeKcal: number;
  dayIntakeCarbs: number;
  dayIntakeProtein: number;
  dayIntakeFat: number;
  dayIntakeSodiumMg: number;
  dayLateNightKcal: number;
  daySnackKcal: number;
  calorieBalanceDelta: number;
  bmiValue?: number;
  bmiStatus?: '偏瘦' | '正常' | '超重' | '肥胖';
  sleepHours?: number;
  sleepQuality?: string;
  napTotalMin?: number;
  napCount?: number;
  waterMl: number;
  giCautionActive: boolean;
  recentContext: RecentExerciseContext;

  /** 透明化动态依据、分步方案与临床提示 */
  adjustmentFactors: ExerciseAdjustmentFactor[];
  actionPlans: ExerciseActionPlanItem[];
  clinicalNote: string;
}

interface NationalActivityBaseline {
  guidelineSource: string;
  weeklySummary: string;
  steps: number;
  activeMin: number;
  structuredMin: number;
  minSafeSteps: number;
  maxSafeSteps: number;
  minSafeActiveMin: number;
  maxSafeActiveMin: number;
}

/**
 * 判断某一日的体征记录是否存在真实用户数据
 */
export function hasRecordedBodyMetric(metric?: DailyBodyMetric): boolean {
  if (!metric) return false;
  return Boolean(
    (metric.steps ?? 0) > 0 ||
      metric.waterMl > 0 ||
      (metric.sleepHours ?? 0) > 0 ||
      (metric.napLogs && metric.napLogs.length > 0) ||
      metric.weightKg !== undefined ||
      metric.bodyFatPct !== undefined ||
      metric.waistCm !== undefined ||
      (metric.urinationCount ?? 0) > 0 ||
      (metric.bowelLogs && metric.bowelLogs.length > 0) ||
      metric.moodTag !== undefined
  );
}

/**
 * 收集用户全部有真实记录的日期（按升序排列）
 */
export function collectRecordedDates(
  foodLogs: FoodLogEntry[],
  exerciseLogs: ExerciseLogEntry[],
  bodyMetrics: Record<string, DailyBodyMetric>
): string[] {
  const set = new Set<string>();
  for (const f of foodLogs) {
    if (f.date) set.add(f.date);
  }
  for (const e of exerciseLogs) {
    if (e.date) set.add(e.date);
  }
  for (const [date, metric] of Object.entries(bodyMetrics)) {
    if (date && hasRecordedBodyMetric(metric)) {
      set.add(date);
    }
  }
  return Array.from(set).sort();
}

/**
 * 5 国最新官方身体活动指南分龄基线（严格遵循各国卫健/疾控/厚生/NHS/保健福祉部现行标准）
 */
function getNationalActivityBaseline(
  countryCode: CountryCode,
  age: number
): NationalActivityBaseline {
  const safeAge = Math.max(1, Math.min(120, Math.round(age || 25)));
  const country = getCountryStandard(countryCode);
  const stepRef = getRecommendedDailySteps(countryCode, safeAge);
  const isMinor = safeAge < country.legalAdultAge;
  const isSenior = safeAge >= 65;

  // 幼儿期（1-5岁）：以自由玩耍与感统发展为主，严禁成人式燃脂训练
  if (safeAge <= 3) {
    return {
      guidelineSource: getGuidelineName(countryCode, 'minor'),
      weeklySummary: '每日累计 ≥180 分钟多样化轻度自由活动，以安全探索与大动作发育为主',
      steps: stepRef.target,
      activeMin: 30,
      structuredMin: 0,
      minSafeSteps: 1500,
      maxSafeSteps: 4500,
      minSafeActiveMin: 20,
      maxSafeActiveMin: 60,
    };
  }
  if (safeAge <= 5) {
    return {
      guidelineSource: getGuidelineName(countryCode, 'minor'),
      weeklySummary: '每日累计 ≥180 分钟活动（含 ≥60 分钟活泼户外游戏），保护关节与视力',
      steps: stepRef.target,
      activeMin: 60,
      structuredMin: 30,
      minSafeSteps: 3500,
      maxSafeSteps: 8000,
      minSafeActiveMin: 30,
      maxSafeActiveMin: 90,
    };
  }

  // 学龄儿童与青少年（6 岁至本国法定成年年龄前）
  if (isMinor) {
    return {
      guidelineSource: getGuidelineName(countryCode, 'minor'),
      weeklySummary: '每日 ≥60 分钟中高强度身体活动，每周 ≥3 天强健骨骼与肌肉运动',
      steps: stepRef.target,
      activeMin: 60,
      structuredMin: 40,
      minSafeSteps: 6000,
      maxSafeSteps: 13000,
      minSafeActiveMin: 30,
      maxSafeActiveMin: 90,
    };
  }

  // 老年期（≥65岁）
  if (isSenior) {
    if (countryCode === 'JP') {
      return {
        guidelineSource: '厚生労働省「身体活動・運動ガイド 2023」· 健康日本21（第三次）',
        weeklySummary: '每日 ≥40 分钟日常活动（约 6000 步）+ 每周 3 次以上防跌倒平衡与温和抗阻',
        steps: 6000,
        activeMin: 40,
        structuredMin: 20,
        minSafeSteps: 3000,
        maxSafeSteps: 8500,
        minSafeActiveMin: 15,
        maxSafeActiveMin: 60,
      };
    }
    if (countryCode === 'CN') {
      return {
        guidelineSource: '《中国人群身体活动指南 (2021)》老年标准 · 膳食指南 (2022)',
        weeklySummary: '每周 150-300 分钟中等强度有氧（日均约 25-30 分钟）+ 每周 ≥3 天平衡与温和抗阻',
        steps: 5500,
        activeMin: 30,
        structuredMin: 20,
        minSafeSteps: 3000,
        maxSafeSteps: 8000,
        minSafeActiveMin: 15,
        maxSafeActiveMin: 55,
      };
    }
    return {
      guidelineSource: getGuidelineName(countryCode, 'senior'),
      weeklySummary: '每周 ≥150 分钟温和有氧 + 每周 2-3 天肌力与防跌倒平衡训练，每日约 6000 步',
      steps: 6000,
      activeMin: 30,
      structuredMin: 20,
      minSafeSteps: 3000,
      maxSafeSteps: 8500,
      minSafeActiveMin: 15,
      maxSafeActiveMin: 55,
    };
  }

  // 成年期（本国法定成年年龄 ~ 64岁）
  switch (countryCode) {
    case 'CN':
      return {
        guidelineSource: '《中国人群身体活动指南 (2021)》·《中国居民膳食指南 (2022)》',
        weeklySummary: '每周 150-300 分钟中等强度有氧 + ≥2 天抗阻力量，每日主动 ≥6000 步',
        steps: 6500,
        activeMin: 35,
        structuredMin: 25,
        minSafeSteps: 4000,
        maxSafeSteps: 13500,
        minSafeActiveMin: 15,
        maxSafeActiveMin: 85,
      };
    case 'US':
      return {
        guidelineSource: 'Physical Activity Guidelines for Americans (2nd Ed.) · CDC / ACSM',
        weeklySummary: '每周 150-300 分钟中等强度有氧 + ≥2 天主要肌群抗阻，日常 7500-8000 步',
        steps: 8000,
        activeMin: 35,
        structuredMin: 25,
        minSafeSteps: 4500,
        maxSafeSteps: 14000,
        minSafeActiveMin: 15,
        maxSafeActiveMin: 90,
      };
    case 'GB':
      return {
        guidelineSource: 'UK Chief Medical Officers’ Physical Activity Guidelines · NHS',
        weeklySummary: '每周 ≥150 分钟中等强度有氧（或 75 分钟高强度）+ ≥2 天抗阻，日常约 7500 步',
        steps: 7500,
        activeMin: 30,
        structuredMin: 25,
        minSafeSteps: 4500,
        maxSafeSteps: 13500,
        minSafeActiveMin: 15,
        maxSafeActiveMin: 85,
      };
    case 'JP':
      return {
        guidelineSource: '厚生労働省「身体活動・運動ガイド 2023」· 健康日本21（第三次·2024）',
        weeklySummary: '每日 ≥60 分钟日常身体活动（约 8000 步）+ 每周 ≥60 分钟专项有氧与 2-3 次抗阻',
        steps: 8000,
        activeMin: 45,
        structuredMin: 25,
        minSafeSteps: 4500,
        maxSafeSteps: 14000,
        minSafeActiveMin: 20,
        maxSafeActiveMin: 90,
      };
    case 'KR':
      return {
        guidelineSource: '보건복지부「한국인을 위한 신체활동 지침서 (2023)」',
        weeklySummary: '每周 150-300 分钟中等强度有氧 + ≥2 天肌力训练，日常约 7500 步',
        steps: 7500,
        activeMin: 35,
        structuredMin: 25,
        minSafeSteps: 4500,
        maxSafeSteps: 13500,
        minSafeActiveMin: 15,
        maxSafeActiveMin: 85,
      };
  }
}

function getGuidelineName(
  countryCode: CountryCode,
  stage: 'minor' | 'senior'
): string {
  switch (countryCode) {
    case 'CN':
      return stage === 'minor'
        ? '《中国人群身体活动指南 (2021)》儿童青少年标准'
        : '《中国人群身体活动指南 (2021)》老年标准';
    case 'US':
      return stage === 'minor'
        ? 'Physical Activity Guidelines for Americans · AAP / CDC 儿童青少年标准'
        : 'Physical Activity Guidelines for Americans · CDC 老年标准';
    case 'GB':
      return stage === 'minor'
        ? 'UK CMO Physical Activity Guidelines · NHS 儿童青少年标准'
        : 'UK CMO Physical Activity Guidelines · NHS 老年标准';
    case 'JP':
      return stage === 'minor'
        ? '厚生労働省「身体活動・運動ガイド 2023」儿童青少年参考'
        : '厚生労働省「身体活動・運動ガイド 2023」· 健康日本21（第三次）';
    case 'KR':
      return stage === 'minor'
        ? '보건복지부「한국인을 위한 신체활동 지침서 (2023)」青少年标准'
        : '보건복지부「한국인을 위한 신체활동 지침서 (2023)」老年标准';
  }
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function roundTo100(n: number): number {
  return Math.round(n / 100) * 100;
}

function roundTo5(n: number): number {
  return Math.round(n / 5) * 5;
}

/**
 * 综合每日运动量科学推荐引擎：
 * - 严格从用户有数据的第一天（firstDataDate）起开始计算和推荐；
 * - 综合 5 国最新官方身体活动指南、年龄/性别/身高/体重/BMI/体脂/腰围/健康目标、
 *   当日摄入热量与碳水负荷、当日已走步数与专项运动、睡眠恢复、消化道状态及近 7 日活动负荷。
 */
export function calculateDailyExerciseRecommendation(params: {
  profile: UserProfile;
  targets: DailyTargets;
  selectedDate: string;
  foodLogs: FoodLogEntry[];
  exerciseLogs: ExerciseLogEntry[];
  bodyMetrics: Record<string, DailyBodyMetric>;
}): DailyExerciseRecommendation {
  const { profile, targets, selectedDate, foodLogs, exerciseLogs, bodyMetrics } = params;
  const effectiveAge = profile.age ?? 25;
  const effectiveWeightKg = profile.weightKg ?? (profile.gender === 'male' ? 65 : 55);
  const country = getCountryStandard(profile.countryCode);
  const ageStd = resolveCountryAgeStandard(profile.countryCode, profile.gender, effectiveAge);
  const baseline = getNationalActivityBaseline(profile.countryCode, effectiveAge);
  const bmi = calculateBmiAssessment(
    profile.weightKg,
    profile.heightCm,
    profile.countryCode,
    effectiveAge
  );

  const recordedDates = collectRecordedDates(foodLogs, exerciseLogs, bodyMetrics);
  const firstDataDate = recordedDates[0] ?? null;
  const hasDataOnSelectedDate = recordedDates.includes(selectedDate);

  const dayFoods = foodLogs.filter((f) => f.date === selectedDate);
  const dayExercises = exerciseLogs.filter((e) => e.date === selectedDate);
  const dayMetric = bodyMetrics[selectedDate];

  const foodSum = summarizeFoodLogs(dayFoods);
  const dayLateNightKcal = dayFoods
    .filter((f) => f.mealType === 'late_night')
    .reduce((s, x) => s + x.calories, 0);
  const daySnackKcal = dayFoods
    .filter((f) => Boolean(f.isSnack || f.mealType === 'snack' || f.source === 'snack_photo'))
    .reduce((s, x) => s + x.calories, 0);

  const completedSteps = Math.max(0, dayMetric?.steps ?? 0);
  const completedStepKcal = estimateStepCalories(completedSteps, effectiveWeightKg);
  const completedStructuredMin = dayExercises.reduce((s, e) => s + e.durationMin, 0);
  const completedStructuredKcal = dayExercises.reduce((s, e) => s + e.caloriesBurned, 0);
  const completedTotalKcal = completedStepKcal + completedStructuredKcal;

  const isActive = firstDataDate !== null && selectedDate >= firstDataDate;
  const inactiveReason: DailyExerciseRecommendation['inactiveReason'] =
    firstDataDate === null
      ? 'no_data_yet'
      : selectedDate < firstDataDate
        ? 'before_first_data'
        : undefined;

  const genderLabel = profile.gender === 'male' ? '男' : '女';
  const stageLabel =
    profile.age !== undefined
      ? `${ageStd.stageLabel} · ${profile.age}岁${genderLabel}`
      : `${ageStd.stageLabel} · ${genderLabel}`;

  // 计算近 7 天有效记录上下文（仅统计 >= firstDataDate 且 <= selectedDate 的区间）
  const windowDates = getLastNDates(selectedDate, 7).filter(
    (d) => firstDataDate !== null && d >= firstDataDate
  );
  const trackedDaysUpToSelected = recordedDates.filter((d) => d <= selectedDate).length;

  let recentStepsSum = 0;
  let recentStepsDays = 0;
  let recentExMinSum = 0;
  let recentIntakeSum = 0;
  let recentIntakeDays = 0;
  for (const d of windowDates) {
    const m = bodyMetrics[d];
    if (m && (m.steps ?? 0) > 0) {
      recentStepsSum += m.steps ?? 0;
      recentStepsDays += 1;
    }
    const exMin = exerciseLogs
      .filter((e) => e.date === d)
      .reduce((s, x) => s + x.durationMin, 0);
    recentExMinSum += exMin;

    const intake = foodLogs
      .filter((f) => f.date === d)
      .reduce((s, x) => s + x.calories, 0);
    if (intake > 0) {
      recentIntakeSum += intake;
      recentIntakeDays += 1;
    }
  }

  // 检查连续高强度训练天数（selectedDate 前连续 3 天）
  let consecutiveHighLoadDays = 0;
  const prev3 = getLastNDates(selectedDate, 4).slice(0, 3).reverse();
  for (const d of prev3) {
    if (!firstDataDate || d < firstDataDate) break;
    const dEx = exerciseLogs.filter((e) => e.date === d);
    const dMin = dEx.reduce((s, x) => s + x.durationMin, 0);
    const dKcal = dEx.reduce((s, x) => s + x.caloriesBurned, 0);
    if (dMin >= 60 || dKcal >= 450) {
      consecutiveHighLoadDays += 1;
    } else {
      break;
    }
  }

  const recentContext: RecentExerciseContext = {
    trackedDaysCount: trackedDaysUpToSelected,
    recentRecordedDays: windowDates.filter((d) => recordedDates.includes(d)).length,
    avgDailySteps: recentStepsDays > 0 ? Math.round(recentStepsSum / recentStepsDays) : 0,
    avgDailyExerciseMin:
      windowDates.length > 0 ? Math.round(recentExMinSum / windowDates.length) : 0,
    avgDailyIntakeKcal:
      recentIntakeDays > 0 ? Math.round(recentIntakeSum / recentIntakeDays) : 0,
    consecutiveHighLoadDays,
  };

  // 若尚未开始记录或所选日期早于首次记录日期，返回未激活占位结构（不编造动态处方）
  if (!isActive) {
    const baseStepKcal = estimateStepCalories(baseline.steps, effectiveWeightKg);
    const baseStructKcal = Math.round(
      baseline.structuredMin * Math.max(3.5, Math.min(8.5, effectiveWeightKg * 0.088))
    );
    return {
      isActive: false,
      inactiveReason,
      firstDataDate,
      selectedDate,
      hasDataOnSelectedDate,
      countryCode: profile.countryCode,
      countryName: country.name,
      stageLabel,
      guidelineSource: baseline.guidelineSource,
      weeklyGuidelineSummary: baseline.weeklySummary,
      nationalBaselineSteps: baseline.steps,
      recommendedSteps: baseline.steps,
      recommendedStepKm: estimateStepDistanceKm(baseline.steps, profile.heightCm),
      recommendedStepKcal: baseStepKcal,
      recommendedActiveMin: baseline.activeMin,
      recommendedStructuredMin: baseline.structuredMin,
      recommendedStructuredKcal: baseStructKcal,
      recommendedTotalKcal: baseStepKcal + baseStructKcal,
      recommendedWaterMl: targets.waterMl,
      intensityLevel: 'moderate',
      intensityLabel: '待激活',
      completedSteps,
      completedStepKcal,
      completedStructuredMin,
      completedStructuredKcal,
      completedTotalKcal,
      completedWaterMl: dayMetric?.waterMl ?? 0,
      remainingSteps: Math.max(0, baseline.steps - completedSteps),
      remainingStructuredMin: Math.max(0, baseline.structuredMin - completedStructuredMin),
      remainingTotalKcal: Math.max(0, baseStepKcal + baseStructKcal - completedTotalKcal),
      remainingWaterMl: Math.max(0, targets.waterMl - (dayMetric?.waterMl ?? 0)),
      stepCompletionPct: 0,
      overallCompletionPct: 0,
      waterCompletionPct: Math.min(
        100,
        Math.round(((dayMetric?.waterMl ?? 0) / Math.max(1, targets.waterMl)) * 100)
      ),
      remainingGuidance:
        inactiveReason === 'no_data_yet'
          ? '记录首笔饮食、步数、运动或作息数据后，系统将从当日自动开启每日科学运动量推荐。'
          : `所选日期早于首次有数据日期（${firstDataDate?.replace(/-/g, '/')}），仅从首次有数据之日起动态计算推荐。`,
      dayIntakeKcal: foodSum.calories,
      dayIntakeCarbs: foodSum.carbs,
      dayIntakeProtein: foodSum.protein,
      dayIntakeFat: foodSum.fat,
      dayIntakeSodiumMg: foodSum.sodiumMg,
      dayLateNightKcal,
      daySnackKcal,
      calorieBalanceDelta: foodSum.calories - targets.calories,
      bmiValue: bmi?.value,
      bmiStatus: bmi?.status,
      sleepHours: dayMetric?.sleepHours,
      sleepQuality: dayMetric?.sleepQuality,
      napTotalMin: (dayMetric?.napLogs ?? []).reduce((s, n) => s + n.durationMin, 0) || undefined,
      napCount: dayMetric?.napLogs?.length || undefined,
      waterMl: dayMetric?.waterMl ?? 0,
      giCautionActive: false,
      recentContext,
      adjustmentFactors: [],
      actionPlans: [],
      clinicalNote: baseline.weeklySummary,
    };
  }

  // ============ 开始多参数临床科学动态推荐计算 ============
  const factors: ExerciseAdjustmentFactor[] = [];
  let recSteps =
    profile.healthGoals?.targetSteps && profile.healthGoals.targetSteps >= 500
      ? clamp(profile.healthGoals.targetSteps, baseline.minSafeSteps, baseline.maxSafeSteps)
      : baseline.steps;
  let recActiveMin = baseline.activeMin;
  let recStructuredMin = baseline.structuredMin;
  let intensityLevel: ExerciseIntensityLevel =
    effectiveAge <= 5 || effectiveAge >= 65 ? 'light' : 'moderate';
  let needJointProtection = effectiveAge >= 65;

  // 1. 消化道不适医学保护（最高优先级安全闸门）
  const bowelLogs = dayMetric?.bowelLogs ?? [];
  const wateryCount = bowelLogs.filter((b) => b.form === 'watery').length;
  const hasGiAlarm = bowelLogs.some(
    (b) =>
      b.color === 'dark_tarry' ||
      b.color === 'reddish' ||
      b.feeling === 'cramping'
  );
  const giCautionActive = wateryCount >= 2 || hasGiAlarm;

  // 2. 睡眠恢复医学保护
  const sleepHours = dayMetric?.sleepHours;
  const sleepQuality = dayMetric?.sleepQuality;
  const isSleepDeprived =
    (sleepHours !== undefined && sleepHours > 0 && sleepHours < targets.sleepMinH - 1) ||
    sleepQuality === '较差';

  // 3. 身体形态、BMI、腰围与目标体重调节（未成年人禁止减重导向）
  const isAsianCriteria =
    profile.countryCode === 'CN' ||
    profile.countryCode === 'JP' ||
    profile.countryCode === 'KR';
  // 日本 JASSO 腹囲标准独特为男 ≥85cm / 女 ≥90cm；中/韩为男 ≥90cm / 女 ≥85cm；美/英为男 ≥102cm / 女 ≥88cm
  const highWaistThreshold =
    profile.countryCode === 'JP'
      ? profile.gender === 'male'
        ? 85
        : 90
      : isAsianCriteria
        ? profile.gender === 'male'
          ? 90
          : 85
        : profile.gender === 'male'
          ? 102
          : 88;
  const hasCentralObesity =
    profile.waistCm !== undefined && profile.waistCm >= highWaistThreshold;
  const hasHighBodyFat =
    profile.bodyFatPct !== undefined &&
    profile.bodyFatPct >= (profile.gender === 'male' ? 25 : 32);

  const targetWeight = profile.healthGoals?.targetWeightKg;
  const wantsFatLoss =
    !ageStd.isMinor &&
    ((targetWeight !== undefined &&
      profile.weightKg !== undefined &&
      targetWeight < profile.weightKg - 1) ||
      bmi?.status === '超重' ||
      bmi?.status === '肥胖' ||
      hasCentralObesity ||
      hasHighBodyFat);
  const wantsLeanGain =
    !ageStd.isMinor &&
    !wantsFatLoss &&
    ((targetWeight !== undefined &&
      profile.weightKg !== undefined &&
      targetWeight > profile.weightKg + 1) ||
      bmi?.status === '偏瘦');

  if (bmi !== null && bmi.value >= (isAsianCriteria ? 28 : 30)) {
    needJointProtection = true;
  }

  if (giCautionActive) {
    recSteps = Math.min(recSteps, Math.max(2500, Math.round(baseline.steps * 0.55)));
    recActiveMin = Math.min(recActiveMin, 20);
    recStructuredMin = 0;
    intensityLevel = 'recovery';
    factors.push({
      label: '肠胃休养保护',
      detail: '今日如厕记录提示消化道欠安，自动切换温和休养模式，避免剧烈运动与脱水',
      tone: 'caution',
    });
  } else {
    if (ageStd.isMinor) {
      factors.push({
        label: '成长期护发育标准',
        detail: `遵循${country.name}儿童青少年指南，注重户外活跃、弹跳/球类护骨与趣味运动`,
        tone: 'positive',
      });
    } else if (wantsFatLoss) {
      recSteps += needJointProtection ? 800 : 1200;
      recActiveMin += 10;
      recStructuredMin += 10;
      factors.push({
        label: needJointProtection ? '护膝减脂处方' : '代谢与体脂优化',
        detail: needJointProtection
          ? `结合当前体型/年龄，适度提高步行与低冲击有氧（快走/骑行/游泳），保护膝踝关节`
          : `结合${bmi ? ` BMI(${bmi.value})` : ''}${hasCentralObesity ? `${bmi ? '、' : ' '}腰围` : ''}${
              targetWeight ? `${bmi || hasCentralObesity ? '及' : ' '}目标体重 ${targetWeight}kg` : ''
            }，适度提升有氧与抗阻消耗`,
        tone: 'positive',
      });
    } else if (wantsLeanGain) {
      recSteps = Math.max(baseline.minSafeSteps, recSteps - 600);
      recStructuredMin = Math.max(recStructuredMin, 25);
      factors.push({
        label: '护肌稳重策略',
        detail: '当前偏瘦或处于增重目标，适度控制过量有氧步行，侧重温和抗阻力量训练',
        tone: 'neutral',
      });
    }

    // 4. 当日饮食摄入量 & 控糖碳水动态联动
    const surplusKcal = foodSum.calories - targets.calories;
    if (!ageStd.isMinor && surplusKcal > 150) {
      // 科学原则：仅通过运动安全中和约 45% 的超额热量，避免报复性过度运动
      const offsetKcal = Math.min(280, Math.round(surplusKcal * 0.45));
      const kcalPerStep = Math.max(0.025, effectiveWeightKg * 0.00055);
      const extraSteps = clamp(roundTo100((offsetKcal * 0.55) / kcalPerStep), 500, 2600);
      const extraMin = clamp(roundTo5(offsetKcal / 8.5), 10, 25);
      recSteps += extraSteps;
      recActiveMin += extraMin;
      recStructuredMin += Math.round(extraMin * 0.7);
      factors.push({
        label: `今日摄入盈余 +${surplusKcal} kcal`,
        detail: `建议通过额外 ${extraSteps.toLocaleString()} 步步行与 ${extraMin} 分钟有氧温和平衡热量`,
        tone: 'caution',
      });
    } else if (
      foodSum.carbs >= targets.carbs * 0.85 ||
      dayLateNightKcal > 150 ||
      daySnackKcal > 220
    ) {
      recSteps += 800;
      recActiveMin += 5;
      factors.push({
        label: '餐后控糖微步建议',
        detail: `今日碳水 ${foodSum.carbs}g${
          dayLateNightKcal > 0 ? '（含宵夜）' : daySnackKcal > 220 ? '（含较高零食）' : ''
        }，餐后 30 分钟轻快走 15-20 分钟可显著平缓血糖峰`,
        tone: 'caution',
      });
    } else if (foodSum.calories > 0 && foodSum.calories < targets.calories * 0.55) {
      factors.push({
        label: `当前已摄入 ${foodSum.calories} kcal`,
        detail: '目前进食能量尚少，如继续加练请优先安排在正餐后或补充适量复合碳水，预防低血糖',
        tone: 'neutral',
      });
    } else if (foodSum.calories > 0) {
      factors.push({
        label: `今日摄入均衡 (${foodSum.calories} kcal)`,
        detail: '能量摄入贴合国家参考标准，按常规科学步数与有氧抗阻节奏执行即可',
        tone: 'positive',
      });
    }

    // 5. 睡眠不足保护
    if (isSleepDeprived) {
      recSteps = Math.round(recSteps * 0.85);
      recActiveMin = Math.round(recActiveMin * 0.75);
      recStructuredMin = Math.min(recStructuredMin, 15);
      intensityLevel = 'recovery';
      factors.push({
        label: sleepHours ? `睡眠偏少 (${sleepHours}h)` : '睡眠质量欠佳',
        detail: '运动医学建议睡眠不足时下调运动强度，以舒缓散步、呼吸拉伸替代高强度冲刺',
        tone: 'caution',
      });
    }

    // 6. 连续多日高负荷恢复保护
    if (consecutiveHighLoadDays >= 3 && intensityLevel !== 'recovery') {
      recSteps = Math.round(recSteps * 0.85);
      recActiveMin = Math.min(recActiveMin, 25);
      recStructuredMin = 15;
      intensityLevel = 'recovery';
      factors.push({
        label: `已连续 ${consecutiveHighLoadDays} 日高负荷运动`,
        detail: '建议今日安排为主动恢复日（轻松步行 + 柔韧拉伸），预防过度训练与肌肉劳损',
        tone: 'caution',
      });
    }

    // 7. 渐进负荷原则（已有 ≥3 天记录且近期日均步数偏低时，避免一步跳到过高目标）
    if (
      recentContext.recentRecordedDays >= 3 &&
      recentContext.avgDailySteps > 0 &&
      recentContext.avgDailySteps < baseline.steps * 0.65 &&
      !profile.healthGoals?.targetSteps
    ) {
      const progressiveCap = roundTo100(recentContext.avgDailySteps + 2000);
      if (progressiveCap < recSteps) {
        recSteps = Math.max(baseline.minSafeSteps, progressiveCap);
        factors.push({
          label: '渐进负荷自适应',
          detail: `近 7 日均步数约 ${recentContext.avgDailySteps.toLocaleString()} 步，按 ACSM 渐进原则先行设定阶梯目标，稳步向本国指南靠拢`,
          tone: 'neutral',
        });
      }
    }

    // 8. 饮水提醒关联
    if ((dayMetric?.waterMl ?? 0) > 0 && (dayMetric?.waterMl ?? 0) < targets.waterMl * 0.5) {
      factors.push({
        label: `当前饮水 ${dayMetric?.waterMl ?? 0} ml`,
        detail: '运动前后请分次少量补充白开水（每次 150-200ml），保持良好循环代谢',
        tone: 'neutral',
      });
    }

    // 根据净活动量微调强度标签
    if (intensityLevel !== 'recovery' && !ageStd.isMinor && !ageStd.isSenior) {
      if (recActiveMin >= 50 && !needJointProtection) {
        intensityLevel = 'vigorous';
      } else if (recActiveMin <= 25) {
        intensityLevel = 'light';
      } else {
        intensityLevel = 'moderate';
      }
    }
  }

  // 安全边界裁剪（绝不输出不科学或危险极端值）
  recSteps = roundTo100(clamp(recSteps, baseline.minSafeSteps, baseline.maxSafeSteps));
  recActiveMin = roundTo5(clamp(recActiveMin, baseline.minSafeActiveMin, baseline.maxSafeActiveMin));
  recStructuredMin =
    effectiveAge <= 3 || giCautionActive
      ? 0
      : roundTo5(clamp(recStructuredMin, 10, Math.min(60, recActiveMin)));

  const recommendedStepKm = estimateStepDistanceKm(recSteps, profile.heightCm);
  const recommendedStepKcal = estimateStepCalories(recSteps, effectiveWeightKg);

  // 专项运动每分钟估算消耗（按体重与强度 MET 系数：recovery ~3.2 / light ~4.2 / moderate ~5.8 / vigorous ~7.2）
  const metByIntensity: Record<ExerciseIntensityLevel, number> = {
    recovery: 3.0,
    light: 4.2,
    moderate: 5.8,
    vigorous: 7.2,
  };
  const safeWeight = Math.max(12, Math.min(200, effectiveWeightKg));
  const kcalPerStructuredMin = (metByIntensity[intensityLevel] * 3.5 * safeWeight) / 200;
  const recommendedStructuredKcal = Math.round(recStructuredMin * kcalPerStructuredMin);
  const recommendedTotalKcal = recommendedStepKcal + recommendedStructuredKcal;

  // 科学动态每日推荐饮水量（结合本国分龄饮水标准 + 运动出汗补液 ACSM + 体重 + 膳食钠/蛋白负荷 + 肠胃补液保护）
  const activeFluidKcal = Math.max(recommendedTotalKcal, completedTotalKcal);
  const maxSweatAddon = effectiveAge <= 5 ? 200 : effectiveAge >= 65 ? 350 : 600;
  const sweatFluidMl = clamp(Math.round((activeFluidKcal * 0.45) / 50) * 50, 50, maxSweatAddon);
  const weightFluidMl =
    !ageStd.isMinor && !ageStd.isSenior && profile.weightKg !== undefined && profile.weightKg >= 75
      ? Math.min(250, Math.round(((profile.weightKg - 70) * 10) / 50) * 50)
      : 0;
  const dietFluidMl =
    (foodSum.sodiumMg > targets.sodiumMg * 0.85 ? 150 : 0) +
    (foodSum.protein > targets.protein * 1.15 ? 100 : 0);
  const giFluidMl = giCautionActive ? 300 : 0;

  const minWaterBound =
    effectiveAge <= 3 ? 600 : effectiveAge <= 10 ? 800 : effectiveAge <= 17 ? 1200 : 1200;
  const maxWaterBound =
    effectiveAge <= 3
      ? 1300
      : effectiveAge <= 10
        ? 2000
        : effectiveAge <= 17 || effectiveAge >= 65
          ? 2800
          : 4000;

  const rawRecWaterMl =
    targets.waterMl + sweatFluidMl + weightFluidMl + dietFluidMl + giFluidMl;
  const recommendedWaterMl =
    Math.round(clamp(rawRecWaterMl, minWaterBound, maxWaterBound) / 50) * 50;
  const completedWaterMl = Math.max(0, dayMetric?.waterMl ?? 0);
  const remainingWaterMl = Math.max(0, recommendedWaterMl - completedWaterMl);
  const waterCompletionPct = Math.min(
    100,
    Math.round((completedWaterMl / Math.max(1, recommendedWaterMl)) * 100)
  );

  const remainingSteps = Math.max(0, recSteps - completedSteps);
  const remainingStructuredMin = Math.max(0, recStructuredMin - completedStructuredMin);
  const remainingTotalKcal = Math.max(0, recommendedTotalKcal - completedTotalKcal);

  const stepCompletionPct = Math.min(100, Math.round((completedSteps / Math.max(1, recSteps)) * 100));
  const overallCompletionPct = Math.min(
    100,
    Math.round((completedTotalKcal / Math.max(1, recommendedTotalKcal)) * 100)
  );

  const intensityLabelMap: Record<ExerciseIntensityLevel, string> = {
    recovery: '舒缓恢复',
    light: '轻度有氧',
    moderate: '中度有氧',
    vigorous: '重度有氧',
  };

  // 生成可立即执行的 2-3 条具体分步方案
  const actionPlans: ExerciseActionPlanItem[] = [];
  if (giCautionActive) {
    actionPlans.push({
      title: '室内温和缓步',
      targetText: `${recSteps.toLocaleString()} 步（分次完成）`,
      estKcal: recommendedStepKcal,
      tip: '以微微活动筋骨为度，切勿出大汗或空腹快跑，优先补充温水与电解质',
    });
    actionPlans.push({
      title: '卧姿/坐姿舒缓呼吸拉伸',
      targetText: '10-15 分钟',
      estKcal: 25,
      tip: '轻柔放松肩颈与腹部，促进副交感神经修复',
    });
  } else if (effectiveAge <= 5) {
    actionPlans.push({
      title: '户外自由探索与走跑游戏',
      targetText: `${recSteps.toLocaleString()} 步 · 约 ${recActiveMin} 分钟`,
      estKcal: recommendedStepKcal,
      tip: '多接触自然光照，促进骨骼发育与视觉健康，避免久坐屏幕',
    });
  } else {
    const walkTarget = remainingSteps > 0 ? remainingSteps : recSteps;
    const walkMin = Math.max(10, Math.round(walkTarget / 105));
    actionPlans.push({
      title: foodSum.carbs >= targets.carbs * 0.8 ? '餐后稳糖步行计划' : '日常健走步数达标',
      targetText:
        remainingSteps > 0
          ? `还差 ${remainingSteps.toLocaleString()} 步（约 ${walkMin} 分钟）`
          : `已达标（今日已走 ${completedSteps.toLocaleString()} 步）`,
      estKcal: estimateStepCalories(walkTarget, effectiveWeightKg),
      tip:
        remainingSteps > 0
          ? '可拆分为午餐/晚餐后各散步 15-20 分钟，步频轻松微喘即可'
          : '今日步数已达成推荐量，晚间适当拉伸放松下肢即可',
    });

    if (recStructuredMin > 0) {
      const remMin = remainingStructuredMin > 0 ? remainingStructuredMin : recStructuredMin;
      const aerobicTitle =
        intensityLevel === 'recovery'
          ? '低强度拉伸与八段锦 / 瑜伽'
          : needJointProtection
            ? '护膝低冲击有氧（快走 / 骑行 / 游泳）'
            : ageStd.isMinor
              ? '户外体能与护骨运动（跳绳 / 球类 / 慢跑）'
              : '中等强度有氧训练（快走 / 慢跑 / 骑行）';
      actionPlans.push({
        title: aerobicTitle,
        targetText:
          remainingStructuredMin > 0
            ? `建议 ${remMin} 分钟`
            : `已完成 ${completedStructuredMin} 分钟`,
        estKcal: Math.round(remMin * kcalPerStructuredMin),
        tip:
          intensityLevel === 'recovery'
            ? '心率保持在轻松交谈区间，专注关节活动度与呼吸节律'
            : '保持微微出汗、能完整说短句的中等强度心率区间',
      });
    }

    if (!ageStd.isMinor && intensityLevel !== 'recovery') {
      actionPlans.push({
        title: ageStd.isSenior ? '防跌倒平衡与温和抗阻' : '全身大肌群抗阻强化（每周 ≥2 次）',
        targetText: ageStd.isSenior ? '10-15 分钟' : '15-20 分钟',
        estKcal: Math.round((ageStd.isSenior ? 12 : 18) * (safeWeight * 0.072)),
        tip: ageStd.isSenior
          ? '扶椅提踵、坐站练习与弹力带训练，预防肌少症并增强步态稳定'
          : wantsLeanGain
            ? '深蹲、俯卧撑、弹力带划船等复合动作，搭配足量蛋白质促进瘦体重增长'
            : '结合深蹲、平板支撑或器械训练，提升基础代谢与胰岛素敏感性',
      });
    }
  }

  let remainingGuidance = '';
  if (overallCompletionPct >= 100 && remainingSteps === 0) {
    remainingGuidance = `今日步数与总活动消耗（${completedTotalKcal} kcal）均已达标，注意运动后拉伸与补水。`;
  } else if (remainingSteps > 0 && remainingStructuredMin > 0) {
    remainingGuidance = `今日还建议补充 ${remainingSteps.toLocaleString()} 步步行，并安排约 ${remainingStructuredMin} 分钟${intensityLabelMap[intensityLevel]}活动。`;
  } else if (remainingSteps > 0) {
    remainingGuidance = `专项运动已达标，今日再轻松走约 ${remainingSteps.toLocaleString()} 步（约 ${Math.max(5, Math.round(remainingSteps / 105))} 分钟）即可圆满完成。`;
  } else if (remainingStructuredMin > 0) {
    remainingGuidance = `步行步数已达标，还可补充约 ${remainingStructuredMin} 分钟温和抗阻或有氧拉伸。`;
  } else {
    remainingGuidance = `今日整体活动量已接近推荐目标（${overallCompletionPct}%），保持规律节奏即可。`;
  }

  if (factors.length === 0) {
    factors.push({
      label: `${country.name}分龄权威基线`,
      detail: baseline.weeklySummary,
      tone: 'neutral',
    });
  }

  const clinicalNote = giCautionActive
    ? '当前处于肠胃休养保护状态，请以舒缓休息与补液为主；若持续不适请及时线下就医。'
    : `基于${baseline.guidelineSource}，结合您自 ${firstDataDate.replace(
        /-/g,
        '/'
      )} 起的真实记录动态推算；运动中若出现胸闷、头晕或关节刺痛请立即停止并休息。`;

  return {
    isActive: true,
    firstDataDate,
    selectedDate,
    hasDataOnSelectedDate,
    countryCode: profile.countryCode,
    countryName: country.name,
    stageLabel,
    guidelineSource: baseline.guidelineSource,
    weeklyGuidelineSummary: baseline.weeklySummary,
    nationalBaselineSteps: baseline.steps,
    recommendedSteps: recSteps,
    recommendedStepKm,
    recommendedStepKcal,
    recommendedActiveMin: recActiveMin,
    recommendedStructuredMin: recStructuredMin,
    recommendedStructuredKcal,
    recommendedTotalKcal,
    recommendedWaterMl,
    intensityLevel,
    intensityLabel: intensityLabelMap[intensityLevel],
    completedSteps,
    completedStepKcal,
    completedStructuredMin,
    completedStructuredKcal,
    completedTotalKcal,
    completedWaterMl,
    remainingSteps,
    remainingStructuredMin,
    remainingTotalKcal,
    remainingWaterMl,
    stepCompletionPct,
    overallCompletionPct,
    waterCompletionPct,
    remainingGuidance,
    dayIntakeKcal: foodSum.calories,
    dayIntakeCarbs: foodSum.carbs,
    dayIntakeProtein: foodSum.protein,
    dayIntakeFat: foodSum.fat,
    dayIntakeSodiumMg: foodSum.sodiumMg,
    dayLateNightKcal,
    daySnackKcal,
    calorieBalanceDelta: foodSum.calories - targets.calories,
    bmiValue: bmi?.value,
    bmiStatus: bmi?.status,
    sleepHours,
    sleepQuality,
    napTotalMin: (dayMetric?.napLogs ?? []).reduce((s, n) => s + n.durationMin, 0) || undefined,
    napCount: dayMetric?.napLogs?.length || undefined,
    waterMl: dayMetric?.waterMl ?? 0,
    giCautionActive,
    recentContext,
    adjustmentFactors: factors,
    actionPlans,
    clinicalNote,
  };
}
