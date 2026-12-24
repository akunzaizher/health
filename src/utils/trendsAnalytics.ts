import type {
  DailyBodyMetric,
  DailyTargets,
  ExerciseLogEntry,
  FoodLogEntry,
  SleepQuality,
} from '../types/health';
import { getLastNDates, round1 } from './nutrition';
import { summarizeDayNaps } from './sleepTracking';

export interface DayAggregate {
  date: string;
  intake: number;
  protein: number;
  carbs: number;
  fat: number;
  burned: number;
  netKcal: number;
  water: number;
  steps: number;
  sleepHours: number;
  sleepBedTime?: string;
  sleepWakeTime?: string;
  sleepQuality?: SleepQuality;
  sleepAwakenings: number;
  napTotalMin: number;
  napCount: number;
  weightKg?: number;
  bodyFatPct?: number;
  waistCm?: number;
  urinationCount: number;
  bowelCount: number;
  workouts: number;
  hasFood: boolean;
  hasExercise: boolean;
  dietHit: boolean;
  waterHit: boolean;
  stepsHit: boolean;
  sleepHit: boolean;
  overallLevel: 0 | 1 | 2 | 3 | 4;
}

export interface TrendsAnalytics {
  last7: DayAggregate[];
  last14: DayAggregate[];
  last28: DayAggregate[];
  last30: DayAggregate[];
  byDate: Record<string, DayAggregate>;
  avgIntake7: number;
  avgBurned7: number;
  avgNet7: number;
  avgProtein7: number;
  avgCarbs7: number;
  avgFat7: number;
  avgSleep7: number;
  avgWater7: number;
  avgSteps7: number;
  sleepGoodDays7: number;
  sleepRegularityScore: number;
  avgBedMin: number | null;
  avgWakeMin: number | null;
  dietHitDays7: number;
  waterHitDays7: number;
  activeDays7: number;
  activeDays28: number;
  streakDays: number;
  rhythmScore: number; // 0~100 综合健康节律分
}

export function timeStrToCircularMin(t?: string, anchorAfterNoon = true): number | null {
  if (!t || !/^\d{1,2}:\d{2}$/.test(t)) return null;
  const [hh, mm] = t.split(':').map(Number);
  if (!Number.isFinite(hh) || !Number.isFinite(mm)) return null;
  const raw = hh * 60 + mm;
  // 入睡时间将 00:00~11:59 视作次日 24:00~35:59，便于在 20:00~次日12:00 轴上连续展示
  if (anchorAfterNoon && raw < 12 * 60) return raw + 24 * 60;
  return raw;
}

export function formatCircularMin(min: number | null): string {
  if (min === null || !Number.isFinite(min)) return '--:--';
  const norm = ((Math.round(min) % 1440) + 1440) % 1440;
  const h = Math.floor(norm / 60);
  const m = norm % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function buildTrendsAnalytics(
  todayStr: string,
  foodLogs: FoodLogEntry[],
  exerciseLogs: ExerciseLogEntry[],
  bodyMetrics: Record<string, DailyBodyMetric>,
  targets: DailyTargets
): TrendsAnalytics {
  const dates30 = getLastNDates(todayStr, 30);
  const foodByDate = new Map<string, FoodLogEntry[]>();
  for (const f of foodLogs) {
    const arr = foodByDate.get(f.date);
    if (arr) arr.push(f);
    else foodByDate.set(f.date, [f]);
  }
  const exByDate = new Map<string, ExerciseLogEntry[]>();
  for (const e of exerciseLogs) {
    const arr = exByDate.get(e.date);
    if (arr) arr.push(e);
    else exByDate.set(e.date, [e]);
  }

  const byDate: Record<string, DayAggregate> = {};
  const last30: DayAggregate[] = dates30.map((date) => {
    const df = foodByDate.get(date) ?? [];
    const de = exByDate.get(date) ?? [];
    const m = bodyMetrics[date];
    const intake = Math.round(df.reduce((s, x) => s + x.calories, 0));
    const protein = round1(df.reduce((s, x) => s + x.protein, 0));
    const carbs = round1(df.reduce((s, x) => s + x.carbs, 0));
    const fat = round1(df.reduce((s, x) => s + x.fat, 0));
    const burned = Math.round(de.reduce((s, x) => s + x.caloriesBurned, 0));
    const water = m?.waterMl ?? 0;
    const steps = m?.steps ?? 0;
    const sleepHours = m?.sleepHours ?? 0;
    const napSum = summarizeDayNaps(m?.napLogs);

    const hasFood = df.length > 0;
    const hasExercise = de.length > 0 || steps >= 1500;
    const dietHit =
      hasFood &&
      intake >= targets.calories * 0.65 &&
      intake <= targets.calories + burned + 160;
    const waterHit = water >= targets.waterMl * 0.75;
    const stepsHit = steps >= 5000 || de.length > 0;
    const sleepHit = sleepHours >= targets.sleepMinH && sleepHours <= targets.sleepMaxH + 0.5;

    const hitCount =
      (dietHit ? 1 : 0) + (waterHit ? 1 : 0) + (stepsHit ? 1 : 0) + (sleepHit ? 1 : 0);
    const anyRecord =
      hasFood ||
      de.length > 0 ||
      water > 0 ||
      steps > 0 ||
      sleepHours > 0 ||
      napSum.count > 0 ||
      m?.weightKg !== undefined;
    const overallLevel = (!anyRecord ? 0 : Math.max(1, hitCount)) as 0 | 1 | 2 | 3 | 4;

    const agg: DayAggregate = {
      date,
      intake,
      protein,
      carbs,
      fat,
      burned,
      netKcal: Math.max(0, intake - burned),
      water,
      steps,
      sleepHours,
      sleepBedTime: m?.sleepBedTime,
      sleepWakeTime: m?.sleepWakeTime,
      sleepQuality: m?.sleepQuality,
      sleepAwakenings: m?.sleepAwakenings ?? 0,
      napTotalMin: napSum.totalMin,
      napCount: napSum.count,
      weightKg: m?.weightKg,
      bodyFatPct: m?.bodyFatPct,
      waistCm: m?.waistCm,
      urinationCount: m?.urinationCount ?? 0,
      bowelCount: m?.bowelLogs?.length ?? 0,
      workouts: de.length,
      hasFood,
      hasExercise,
      dietHit,
      waterHit,
      stepsHit,
      sleepHit,
      overallLevel,
    };
    byDate[date] = agg;
    return agg;
  });

  const last28 = last30.slice(-28);
  const last14 = last30.slice(-14);
  const last7 = last30.slice(-7);

  const foodDays7 = last7.filter((d) => d.intake > 0);
  const avgIntake7 =
    foodDays7.length > 0
      ? Math.round(foodDays7.reduce((s, d) => s + d.intake, 0) / foodDays7.length)
      : 0;
  const avgProtein7 =
    foodDays7.length > 0
      ? round1(foodDays7.reduce((s, d) => s + d.protein, 0) / foodDays7.length)
      : 0;
  const avgCarbs7 =
    foodDays7.length > 0
      ? round1(foodDays7.reduce((s, d) => s + d.carbs, 0) / foodDays7.length)
      : 0;
  const avgFat7 =
    foodDays7.length > 0
      ? round1(foodDays7.reduce((s, d) => s + d.fat, 0) / foodDays7.length)
      : 0;

  const avgBurned7 = Math.round(last7.reduce((s, d) => s + d.burned, 0) / 7);
  const avgNet7 =
    foodDays7.length > 0
      ? Math.round(foodDays7.reduce((s, d) => s + d.netKcal, 0) / foodDays7.length)
      : 0;

  const sleepDays7 = last7.filter((d) => d.sleepHours > 0);
  const avgSleep7 =
    sleepDays7.length > 0
      ? round1(sleepDays7.reduce((s, d) => s + d.sleepHours, 0) / sleepDays7.length)
      : 0;
  const sleepGoodDays7 = sleepDays7.filter((d) => d.sleepHit).length;

  const bedMins = sleepDays7
    .map((d) => timeStrToCircularMin(d.sleepBedTime, true))
    .filter((v): v is number => v !== null);
  const wakeMins = sleepDays7
    .map((d) => {
      const m = timeStrToCircularMin(d.sleepWakeTime, false);
      return m !== null ? (m < 4 * 60 ? m + 1440 : m) : null;
    })
    .filter((v): v is number => v !== null);

  const avgBedMin =
    bedMins.length > 0 ? bedMins.reduce((a, b) => a + b, 0) / bedMins.length : null;
  const avgWakeMin =
    wakeMins.length > 0 ? wakeMins.reduce((a, b) => a + b, 0) / wakeMins.length : null;

  // 计算入睡作息规律度评分（方差越小越规律，0~100）
  let sleepRegularityScore = 0;
  if (bedMins.length >= 2 && avgBedMin !== null) {
    const variance =
      bedMins.reduce((acc, v) => acc + Math.pow(v - avgBedMin, 2), 0) / bedMins.length;
    const stdMin = Math.sqrt(variance);
    sleepRegularityScore = Math.max(35, Math.min(100, Math.round(100 - stdMin * 0.55)));
  } else if (bedMins.length === 1) {
    sleepRegularityScore = sleepGoodDays7 > 0 ? 85 : 70;
  }

  const waterDays7 = last7.filter((d) => d.water > 0);
  const avgWater7 =
    waterDays7.length > 0
      ? Math.round(waterDays7.reduce((s, d) => s + d.water, 0) / waterDays7.length)
      : 0;

  const stepDays7 = last7.filter((d) => d.steps > 0);
  const avgSteps7 =
    stepDays7.length > 0
      ? Math.round(stepDays7.reduce((s, d) => s + d.steps, 0) / stepDays7.length)
      : 0;

  const dietHitDays7 = last7.filter((d) => d.dietHit).length;
  const waterHitDays7 = last7.filter((d) => d.waterHit).length;
  const activeDays7 = last7.filter((d) => d.stepsHit).length;
  const activeDays28 = last28.filter((d) => d.overallLevel > 0).length;

  // 从今天起向前统计连续记录天数（若今天尚未记录，允许从昨天起算连续 Streak）
  let streakDays = 0;
  const startIdx = last28[last28.length - 1]?.overallLevel > 0 ? last28.length - 1 : last28.length - 2;
  for (let i = startIdx; i >= 0; i--) {
    if (last28[i].overallLevel > 0) streakDays++;
    else break;
  }

  // 综合健康节律分（0~100）
  const hasAny7 = last7.some((d) => d.overallLevel > 0);
  const rhythmScore = hasAny7
    ? Math.min(
        100,
        Math.round(
          (dietHitDays7 / 7) * 30 +
            (sleepGoodDays7 / 7) * 28 +
            (activeDays7 / 7) * 24 +
            (waterHitDays7 / 7) * 18
        )
      )
    : 0;

  return {
    last7,
    last14,
    last28,
    last30,
    byDate,
    avgIntake7,
    avgBurned7,
    avgNet7,
    avgProtein7,
    avgCarbs7,
    avgFat7,
    avgSleep7,
    avgWater7,
    avgSteps7,
    sleepGoodDays7,
    sleepRegularityScore,
    avgBedMin,
    avgWakeMin,
    dietHitDays7,
    waterHitDays7,
    activeDays7,
    activeDays28,
    streakDays,
    rhythmScore,
  };
}

export type BodyMetricTab = 'weight' | 'bmi' | 'fat' | 'waist';

export const BODY_METRIC_TABS: readonly BodyMetricTab[] = ['weight', 'bmi', 'fat', 'waist'];

export function stepBodyMetricTab(current: BodyMetricTab, delta: -1 | 1): BodyMetricTab {
  const idx = BODY_METRIC_TABS.indexOf(current);
  const safeIdx = idx >= 0 ? idx : 0;
  return BODY_METRIC_TABS[(safeIdx + delta + BODY_METRIC_TABS.length) % BODY_METRIC_TABS.length];
}
