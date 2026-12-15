import React, { useMemo, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  Calendar,
  Droplets,
  Flame,
  Footprints,
  Moon,
  Plus,
  Scale,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Utensils,
} from 'lucide-react';
import type {
  DailyBodyMetric,
  DailyTargets,
  ExerciseLogEntry,
  FoodLogEntry,
  SleepQuality,
  UserProfile,
} from '../../types/health';
import {
  computeWeightMovingAverage,
  formatShortDate,
  getLastNDates,
  round1,
} from '../../utils/nutrition';
import { SegmentedControl } from '../SegmentedControl';
import { summarizeDayNaps } from '../../utils/sleepTracking';

/* ==================== 共享聚合数据结构 ==================== */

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

/* ==================== 1. 重构：体重与体态趋势面板 ==================== */

type BodyMetricTab = 'weight' | 'bmi' | 'fat' | 'waist';
type PeriodSpan = 7 | 14 | 30;

export const BodyTrendPanel: React.FC<{
  todayStr: string;
  profile: UserProfile;
  bodyMetrics: Record<string, DailyBodyMetric>;
  onQuickRecordWeight: () => void;
  compact?: boolean;
}> = ({ todayStr, profile, bodyMetrics, onQuickRecordWeight, compact = false }) => {
  const [period, setPeriod] = useState<PeriodSpan>(14);
  const [metricTab, setMetricTab] = useState<BodyMetricTab>('weight');
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

  const dates = useMemo(() => getLastNDates(todayStr, period), [todayStr, period]);
  const heightM =
    typeof profile.heightCm === 'number' && Number.isFinite(profile.heightCm) && profile.heightCm > 0
      ? Math.max(0.5, profile.heightCm / 100)
      : null;

  const series = useMemo(() => {
    const weightMa =
      metricTab === 'weight' ? computeWeightMovingAverage(dates, bodyMetrics, 7) : null;
    return dates.map((date, idx) => {
      const m = bodyMetrics[date];
      let val: number | undefined;
      if (metricTab === 'weight') val = m?.weightKg;
      else if (metricTab === 'bmi') {
        val =
          m?.weightKg !== undefined && heightM !== null
            ? round1(m.weightKg / (heightM * heightM))
            : undefined;
      } else if (metricTab === 'fat') val = m?.bodyFatPct;
      else val = m?.waistCm;

      return {
        date,
        val,
        avg7: weightMa?.[idx]?.avg7,
      };
    });
  }, [dates, bodyMetrics, metricTab, heightM]);

  const validPoints = useMemo(
    () =>
      series
        .map((p, i) => (typeof p.val === 'number' ? { idx: i, date: p.date, val: p.val } : null))
        .filter((x): x is { idx: number; date: string; val: number } => x !== null),
    [series]
  );

  const meta = (() => {
    switch (metricTab) {
      case 'weight':
        return {
          label: '体重',
          unit: 'kg',
          color: 'var(--t-protein)',
          baseline: profile.weightKg,
          target: profile.healthGoals?.targetWeightKg,
        };
      case 'bmi':
        return {
          label: 'BMI',
          unit: '',
          color: 'var(--t-accent)',
          baseline:
            profile.weightKg !== undefined && heightM !== null
              ? round1(profile.weightKg / (heightM * heightM))
              : undefined,
          target: 21.5,
        };
      case 'fat':
        return {
          label: '体脂',
          unit: '%',
          color: 'var(--t-fat)',
          baseline: profile.bodyFatPct,
          target: profile.healthGoals?.targetBodyFatPct,
        };
      case 'waist':
        return {
          label: '腰围',
          unit: 'cm',
          color: 'var(--t-carbs)',
          baseline: profile.waistCm,
          target: profile.healthGoals?.targetWaistCm,
        };
    }
  })();

  const latestVal =
    validPoints.length > 0 ? validPoints[validPoints.length - 1].val : meta.baseline;
  const firstVal = validPoints.length > 0 ? validPoints[0].val : undefined;
  const delta =
    validPoints.length >= 2 && latestVal !== undefined && firstVal !== undefined
      ? round1(latestVal - firstVal)
      : undefined;
  const avgVal =
    validPoints.length > 0
      ? round1(validPoints.reduce((s, p) => s + p.val, 0) / validPoints.length)
      : latestVal;
  const minVal = validPoints.length > 0 ? Math.min(...validPoints.map((p) => p.val)) : latestVal;
  const maxVal = validPoints.length > 0 ? Math.max(...validPoints.map((p) => p.val)) : latestVal;

  // 估算周变化速率（kg/周 等）
  const weeklyRate = (() => {
    if (validPoints.length < 2) return null;
    const spanDays = Math.max(1, validPoints[validPoints.length - 1].idx - validPoints[0].idx);
    return round1(((validPoints[validPoints.length - 1].val - validPoints[0].val) / spanDays) * 7);
  })();

  const activePoint =
    selectedIdx !== null
      ? validPoints.find((p) => p.idx === selectedIdx) ?? validPoints[validPoints.length - 1]
      : validPoints[validPoints.length - 1];

  const chartW = 320;
  const chartH = compact ? 108 : 132;
  const padX = 16;
  const padY = 18;
  const valuesForBounds = [
    ...validPoints.map((p) => p.val),
    ...(meta.target !== undefined ? [meta.target] : []),
    ...(validPoints.length === 0 && meta.baseline !== undefined ? [meta.baseline] : []),
  ];
  const rawMin = valuesForBounds.length > 0 ? Math.min(...valuesForBounds) : 50;
  const rawMax = valuesForBounds.length > 0 ? Math.max(...valuesForBounds) : 70;
  const margin = Math.max(0.8, (rawMax - rawMin) * 0.2);
  const yMin = rawMin - margin;
  const yMax = rawMax + margin;
  const ySpan = Math.max(1, yMax - yMin);

  const toX = (idx: number) => padX + (idx / Math.max(1, series.length - 1)) * (chartW - padX * 2);
  const toY = (v: number) => chartH - padY - ((v - yMin) / ySpan) * (chartH - padY * 2);

  const linePts = validPoints.map((p) => ({ ...p, x: toX(p.idx), y: toY(p.val) }));
  const linePath = linePts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
  const areaPath =
    linePts.length >= 2
      ? `${linePath} L ${linePts[linePts.length - 1].x} ${chartH - padY} L ${linePts[0].x} ${chartH - padY} Z`
      : '';
  const maPts = series
    .map((p, i) => (p.avg7 !== undefined ? { x: toX(i), y: toY(p.avg7) } : null))
    .filter((x): x is { x: number; y: number } => x !== null);
  const maPath = maPts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
  const targetY = meta.target !== undefined ? toY(meta.target) : null;

  const distToTarget =
    latestVal !== undefined && meta.target !== undefined ? round1(latestVal - meta.target) : null;

  return (
    <section className="t-card p-4 space-y-3">
      {/* 标题 + 周期切换 + 快捷记体重 */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold">
          <Scale className="w-4 h-4 shrink-0" style={{ color: meta.color }} />
          <span>体态走势记录</span>
        </div>
        <div className="flex items-center gap-1.5">
          <SegmentedControl<PeriodSpan>
            options={([7, 14, 30] as PeriodSpan[]).map((p) => ({
              value: p,
              label: `${p}日`,
            }))}
            value={period}
            onChange={(p) => {
              setPeriod(p);
              setSelectedIdx(null);
            }}
            surface="muted"
            fullWidth={false}
            radiusClass="rounded-full"
            thumbRadiusClass="rounded-full"
            className="p-0.5 gap-0.5 text-[10px] font-bold"
            itemClassName="px-2 py-0.5 text-[10px] font-bold"
            inactiveClassName="opacity-60 hover:opacity-100"
            ariaLabel="周期切换"
          />
          <button
            type="button"
            onClick={onQuickRecordWeight}
            className="text-[10px] font-bold px-2 py-1 rounded-full t-pill-soft inline-flex items-center gap-0.5 active:scale-95 transition"
          >
            <Plus className="w-3 h-3" /> 记体重
          </button>
        </div>
      </div>

      {/* 4 维度体态指标切换胶囊 */}
      <SegmentedControl<BodyMetricTab>
        options={[
          { value: 'weight', label: '体重' },
          { value: 'bmi', label: 'BMI' },
          { value: 'fat', label: '体脂' },
          { value: 'waist', label: '腰围' },
        ]}
        value={metricTab}
        onChange={(k) => {
          setMetricTab(k);
          setSelectedIdx(null);
        }}
        surface="muted"
        fullWidth
        radiusClass="rounded-xl"
        thumbRadiusClass="rounded-lg"
        className="p-0.5 gap-1"
        itemClassName="py-1.5 text-[11px] font-bold"
        inactiveClassName="opacity-70 hover:opacity-100"
        ariaLabel="体态维度"
      />

      {/* 当前焦点数值条 + 目标差值 */}
      <div className="flex items-baseline justify-between gap-2 tabular-nums">
        <div className="flex items-baseline gap-1.5">
          <span className="text-2xl font-black leading-none" style={{ color: meta.color }}>
            {activePoint ? activePoint.val : latestVal !== undefined ? latestVal : '--'}
          </span>
          {meta.unit && <span className="text-xs opacity-60 font-semibold">{meta.unit}</span>}
          <span className="text-[10px] opacity-55">
            {activePoint
              ? `${formatShortDate(activePoint.date)} 实测`
              : latestVal !== undefined
                ? '档案基线'
                : '暂未记录'}
          </span>
        </div>
        <div className="flex items-center gap-1.5 text-[10px] font-bold">
          {delta !== undefined && (
            <span className="px-2 py-0.5 rounded-full t-pill-soft inline-flex items-center gap-0.5">
              {delta > 0 ? (
                <TrendingUp className="w-3 h-3" />
              ) : (
                <TrendingDown className="w-3 h-3" />
              )}
              {delta > 0 ? `+${delta}` : delta}
              {meta.unit}
            </span>
          )}
          {distToTarget !== null && (
            <span className="opacity-60">
              距目标 {distToTarget > 0 ? `+${distToTarget}` : distToTarget}
              {meta.unit}
            </span>
          )}
        </div>
      </div>

      {/* 交互曲线画布（即使仅 0~1 条记录也给出目标锚点可视化，绝不空白占位） */}
      <div className="t-card-muted rounded-2xl p-2">
        {linePts.length >= 2 ? (
          <svg viewBox={`0 0 ${chartW} ${chartH}`} className="w-full h-32 overflow-visible">
            <defs>
              <linearGradient id={`bodyGrad-${metricTab}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={meta.color} stopOpacity="0.26" />
                <stop offset="100%" stopColor={meta.color} stopOpacity="0.01" />
              </linearGradient>
            </defs>
            {targetY !== null && (
              <>
                <line
                  x1={padX}
                  x2={chartW - padX}
                  y1={targetY}
                  y2={targetY}
                  stroke={meta.color}
                  strokeOpacity="0.45"
                  strokeDasharray="4 4"
                  strokeWidth="1.2"
                />
                <text
                  x={chartW - padX}
                  y={Math.max(11, targetY - 4)}
                  textAnchor="end"
                  fontSize="9"
                  fill="currentColor"
                  opacity="0.55"
                >
                  目标 {meta.target}
                  {meta.unit}
                </text>
              </>
            )}
            {areaPath && <path d={areaPath} fill={`url(#bodyGrad-${metricTab})`} />}
            <path
              d={linePath}
              fill="none"
              stroke={meta.color}
              strokeOpacity={metricTab === 'weight' && maPts.length >= 2 ? '0.45' : '0.95'}
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {metricTab === 'weight' && maPts.length >= 2 && (
              <path
                d={maPath}
                fill="none"
                stroke={meta.color}
                strokeWidth="2.6"
                strokeLinecap="round"
              />
            )}
            {linePts.map((pt) => {
              const isSelected = activePoint?.idx === pt.idx;
              return (
                <g
                  key={pt.date}
                  onClick={() => setSelectedIdx(pt.idx)}
                  style={{ cursor: 'pointer' }}
                >
                  <circle cx={pt.x} cy={pt.y} r="10" fill="transparent" />
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r={isSelected ? '4.8' : '3'}
                    fill={isSelected ? meta.color : 'var(--t-card-bg)'}
                    stroke={meta.color}
                    strokeWidth="2"
                  />
                </g>
              );
            })}
            <text x={padX} y={chartH - 3} fontSize="9" fill="currentColor" opacity="0.5">
              {formatShortDate(dates[0])}
            </text>
            <text
              x={chartW - padX}
              y={chartH - 3}
              textAnchor="end"
              fontSize="9"
              fill="currentColor"
              opacity="0.5"
            >
              {formatShortDate(dates[dates.length - 1])}
            </text>
          </svg>
        ) : (
          <div className="px-2.5 py-3 space-y-2">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-semibold opacity-75">
                {linePts.length === 1
                  ? `${formatShortDate(linePts[0].date)} · ${linePts[0].val}${meta.unit}`
                  : `基线 ${latestVal !== undefined ? `${latestVal}${meta.unit}` : '--'}`}
              </span>
            </div>
            {latestVal !== undefined && meta.target !== undefined && (
              <div className="space-y-1">
                <div className="flex justify-between text-[10px] opacity-60 tabular-nums">
                  <span>当前 {latestVal}{meta.unit}</span>
                  <span>目标 {meta.target}{meta.unit}</span>
                </div>
                <div className="h-2 rounded-full t-card overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all"
                    style={{
                      width: `${Math.max(
                        12,
                        Math.min(
                          100,
                          100 - (Math.abs(latestVal - meta.target) / Math.max(1, meta.target * 0.25)) * 100
                        )
                      )}%`,
                      backgroundColor: meta.color,
                    }}
                  />
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 底部 4 项周期统计 */}
      <div className="grid grid-cols-4 gap-1.5 text-center tabular-nums">
        {[
          { k: '周期均值', v: avgVal !== undefined ? `${avgVal}${meta.unit}` : '--' },
          { k: '最低值', v: minVal !== undefined ? `${minVal}${meta.unit}` : '--' },
          { k: '最高值', v: maxVal !== undefined ? `${maxVal}${meta.unit}` : '--' },
          {
            k: '周均速率',
            v:
              weeklyRate !== null
                ? `${weeklyRate > 0 ? `+${weeklyRate}` : weeklyRate}${meta.unit}`
                : '--',
          },
        ].map((s) => (
          <div key={s.k} className="t-card-muted rounded-xl py-1.5 px-1">
            <div className="text-[9px] opacity-55">{s.k}</div>
            <div className="text-[11px] font-extrabold mt-0.5 truncate">{s.v}</div>
          </div>
        ))}
      </div>
    </section>
  );
};

/* ==================== 2. 重构：热量收支与宏量营养面板 ==================== */

export const EnergyBalancePanel: React.FC<{
  analytics: TrendsAnalytics;
  targets: DailyTargets;
  onJumpDate?: (date: string) => void;
}> = ({ analytics, targets, onJumpDate }) => {
  const [span, setSpan] = useState<7 | 14>(7);
  const days = span === 7 ? analytics.last7 : analytics.last14;
  const [pickedDate, setPickedDate] = useState<string>(analytics.last7[analytics.last7.length - 1]?.date ?? '');

  const activeDay =
    days.find((d) => d.date === pickedDate) ?? days[days.length - 1];

  const maxVal = Math.max(
    targets.calories * 1.15,
    ...days.map((d) => Math.max(d.intake, d.burned)),
    1000
  );

  // 周期宏量供能比例（蛋白 4 / 碳水 4 / 脂肪 9 kcal/g）
  const recorded = days.filter((d) => d.intake > 0);
  const pKcal = recorded.reduce((s, d) => s + d.protein * 4, 0);
  const cKcal = recorded.reduce((s, d) => s + d.carbs * 4, 0);
  const fKcal = recorded.reduce((s, d) => s + d.fat * 9, 0);
  const macroTotal = pKcal + cKcal + fKcal;
  const pPct = macroTotal > 0 ? Math.round((pKcal / macroTotal) * 100) : 0;
  const cPct = macroTotal > 0 ? Math.round((cKcal / macroTotal) * 100) : 0;
  const fPct = macroTotal > 0 ? Math.max(0, 100 - pPct - cPct) : 0;

  const targetLineBottomPct = Math.min(92, (targets.calories / maxVal) * 100);
  const activeSurplus = activeDay
    ? activeDay.intake - (targets.calories + activeDay.burned)
    : 0;

  return (
    <section className="t-card p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold">
          <Flame className="w-4 h-4 shrink-0" style={{ color: 'var(--t-carbs)' }} />
          <span>热量收支记录</span>
        </div>
        <div className="flex items-center gap-1.5">
          <SegmentedControl<7 | 14>
            options={[
              { value: 7, label: '7日' },
              { value: 14, label: '14日' },
            ]}
            value={span}
            onChange={setSpan}
            surface="muted"
            fullWidth={false}
            radiusClass="rounded-full"
            thumbRadiusClass="rounded-full"
            className="p-0.5 gap-0.5 text-[10px] font-bold"
            itemClassName="px-2 py-0.5 text-[10px] font-bold"
            inactiveClassName="opacity-60 hover:opacity-100"
            ariaLabel="热量周期"
          />
          <span className="text-[10px] tabular-nums opacity-55">目标 {targets.calories}</span>
        </div>
      </div>

      {/* 交互柱图：同屏展示 饮食摄入 vs 运动消耗 + 目标虚线 */}
      <div className="relative h-32 flex items-end justify-between gap-1 pt-4">
        <div
          className="absolute left-0 right-0 border-t border-dashed opacity-50 pointer-events-none"
          style={{ bottom: `${targetLineBottomPct}%`, borderColor: 'var(--t-protein)' }}
        />
        {days.map((d) => {
          const intakeH = Math.min(100, Math.round((d.intake / maxVal) * 100));
          const burnH = Math.min(100, Math.round((d.burned / maxVal) * 100));
          const over = d.intake > targets.calories + d.burned + 120;
          const isSelected = activeDay?.date === d.date;
          return (
            <button
              key={d.date}
              type="button"
              onClick={() => setPickedDate(d.date)}
              className={`flex-1 flex flex-col items-center gap-1 h-full justify-end rounded-lg py-0.5 transition ${
                isSelected ? 't-card-muted' : ''
              }`}
            >
              <div className="w-full flex items-end justify-center gap-[2px] h-22 px-0.5">
                <div
                  className="flex-1 max-w-[14px] h-full rounded-t-md flex items-end overflow-hidden"
                  style={{ backgroundColor: 'color-mix(in srgb, var(--t-border) 45%, transparent)' }}
                >
                  <div
                    className="w-full rounded-t-md transition-all"
                    style={{
                      height: `${intakeH}%`,
                      backgroundColor:
                        d.intake === 0
                          ? 'transparent'
                          : over
                            ? 'var(--t-danger)'
                            : 'var(--t-protein)',
                    }}
                  />
                </div>
                <div
                  className="flex-1 max-w-[8px] h-full rounded-t-md flex items-end overflow-hidden"
                  style={{ backgroundColor: 'color-mix(in srgb, var(--t-border) 30%, transparent)' }}
                >
                  <div
                    className="w-full rounded-t-md transition-all"
                    style={{
                      height: `${burnH}%`,
                      backgroundColor: d.burned > 0 ? 'var(--t-carbs)' : 'transparent',
                    }}
                  />
                </div>
              </div>
              <span
                className={`text-[9px] tabular-nums ${
                  isSelected ? 'font-extrabold opacity-100' : 'opacity-55'
                }`}
              >
                {span === 7 ? formatShortDate(d.date) : d.date.slice(8)}
              </span>
            </button>
          );
        })}
      </div>

      {/* 图例 */}
      <div className="flex items-center justify-between text-[10px] opacity-65">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: 'var(--t-protein)' }} />
            饮食摄入
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: 'var(--t-carbs)' }} />
            运动消耗
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: 'var(--t-danger)' }} />
            超预算
          </span>
        </div>
        <span className="tabular-nums">达标 {analytics.dietHitDays7}/7 天</span>
      </div>

      {/* 选中日收支详情卡 */}
      {activeDay && (
        <div className="t-card-muted rounded-2xl p-2.5 space-y-2 tabular-nums">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-bold">
              {formatShortDate(activeDay.date)} 热量明细
            </span>
            <div className="flex items-center gap-2">
              <span
                className="font-bold px-2 py-0.5 rounded-full text-[10px]"
                style={{
                  backgroundColor:
                    activeDay.intake === 0
                      ? 'var(--t-card-bg)'
                      : activeSurplus > 120
                        ? 'var(--t-danger-soft)'
                        : 'var(--t-accent-soft)',
                  color:
                    activeDay.intake === 0
                      ? 'var(--t-text-secondary)'
                      : activeSurplus > 120
                        ? 'var(--t-danger)'
                        : 'var(--t-accent-soft-text)',
                }}
              >
                {activeDay.intake === 0
                  ? '暂无饮食记录'
                  : activeSurplus > 120
                    ? `盈余 +${activeSurplus} kcal`
                    : `缺口 ${Math.abs(activeSurplus)} kcal`}
              </span>
              {onJumpDate && (
                <button
                  type="button"
                  onClick={() => onJumpDate(activeDay.date)}
                  className="text-[10px] font-bold inline-flex items-center gap-0.5"
                  style={{ color: 'var(--t-accent)' }}
                >
                  查看 <ArrowUpRight className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>
          <div className="grid grid-cols-3 gap-1.5 text-center text-[11px]">
            <div className="t-card rounded-xl py-1.5">
              <div className="text-[9px] opacity-55">摄入</div>
              <div className="font-extrabold">{activeDay.intake} kcal</div>
            </div>
            <div className="t-card rounded-xl py-1.5">
              <div className="text-[9px] opacity-55">运动耗能</div>
              <div className="font-extrabold">{activeDay.burned} kcal</div>
            </div>
            <div className="t-card rounded-xl py-1.5">
              <div className="text-[9px] opacity-55">净摄入</div>
              <div className="font-extrabold">{activeDay.netKcal} kcal</div>
            </div>
          </div>
        </div>
      )}

      {/* 周期宏量三大营养素供能占比条 */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[10px]">
          <span className="font-semibold opacity-70">周期三大营养素供能占比</span>
          <span className="tabular-nums opacity-60">
            {macroTotal > 0 ? `蛋白 ${pPct}% · 碳水 ${cPct}% · 脂肪 ${fPct}%` : '暂无数据'}
          </span>
        </div>
        <div className="h-2 rounded-full t-card-muted overflow-hidden flex">
          {macroTotal > 0 && (
            <>
              <div style={{ width: `${pPct}%`, backgroundColor: 'var(--t-protein)' }} />
              <div style={{ width: `${cPct}%`, backgroundColor: 'var(--t-carbs)' }} />
              <div style={{ width: `${fPct}%`, backgroundColor: 'var(--t-fat)' }} />
            </>
          )}
        </div>
      </div>
    </section>
  );
};

/* ==================== 3. 重构：睡眠监控双视图（昼夜节律带 + 时长区间） ==================== */

const SLEEP_QUALITY_COLOR: Record<SleepQuality, string> = {
  优: 'var(--t-protein)',
  良: 'var(--t-sleep)',
  一般: 'var(--t-fat)',
  较差: 'var(--t-danger)',
};

export const SleepVisualPanel: React.FC<{
  analytics: TrendsAnalytics;
  countryName: string;
  targets: DailyTargets;
  onOpenSleepModal: () => void;
}> = ({ analytics, countryName, targets, onOpenSleepModal }) => {
  const [viewMode, setViewMode] = useState<'rhythm' | 'duration'>('rhythm');
  const [pickedDate, setPickedDate] = useState<string>(
    analytics.last7[analytics.last7.length - 1]?.date ?? ''
  );

  const days = analytics.last7;
  const activeDay = days.find((d) => d.date === pickedDate) ?? days[days.length - 1];

  // 昼夜节律时间轴范围：21:00 (1260 min) -> 次日 10:00 (2040 min)，共 13 小时 = 780 min
  const AXIS_START = 21 * 60;
  const AXIS_END = 34 * 60; // 次日 10:00
  const AXIS_SPAN = AXIS_END - AXIS_START;

  const qualityCounts = useMemo(() => {
    const map: Record<SleepQuality, number> = { 优: 0, 良: 0, 一般: 0, 较差: 0 };
    for (const d of days) {
      if (d.sleepHours > 0 && d.sleepQuality) map[d.sleepQuality]++;
    }
    return map;
  }, [days]);

  return (
    <section className="t-card p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold">
          <Moon className="w-4 h-4 shrink-0" style={{ color: 'var(--t-sleep)' }} />
          <span>睡眠节律记录</span>
        </div>
        <div className="flex items-center gap-1.5">
          <SegmentedControl<'rhythm' | 'duration'>
            options={[
              { value: 'rhythm', label: '作息带' },
              { value: 'duration', label: '时长柱' },
            ]}
            value={viewMode}
            onChange={setViewMode}
            surface="muted"
            fullWidth={false}
            radiusClass="rounded-full"
            thumbRadiusClass="rounded-full"
            className="p-0.5 gap-0.5 text-[10px] font-bold"
            itemClassName="px-2 py-0.5 text-[10px] font-bold"
            inactiveClassName="opacity-60 hover:opacity-100"
            ariaLabel="睡眠视图"
          />
          <button
            type="button"
            onClick={onOpenSleepModal}
            className="text-[10px] font-bold px-2.5 py-1 rounded-full t-pill-soft active:scale-95 transition"
          >
            记睡眠
          </button>
        </div>
      </div>

      {/* 顶部 4 项睡眠核心指标 */}
      <div className="grid grid-cols-4 gap-1.5 text-center tabular-nums">
        {[
          { k: '均时长', v: analytics.avgSleep7 > 0 ? `${analytics.avgSleep7}h` : '--' },
          { k: '均入睡', v: formatCircularMin(analytics.avgBedMin) },
          { k: '均起床', v: formatCircularMin(analytics.avgWakeMin) },
          {
            k: '规律度',
            v: analytics.sleepRegularityScore > 0 ? `${analytics.sleepRegularityScore}分` : '--',
          },
        ].map((x) => (
          <div key={x.k} className="t-card-muted rounded-xl py-1.5 px-1">
            <div className="text-[9px] opacity-55">{x.k}</div>
            <div className="text-[11px] font-extrabold mt-0.5">{x.v}</div>
          </div>
        ))}
      </div>

      {viewMode === 'rhythm' ? (
        /* 昼夜作息节律带（Gantt 睡眠窗口，直观看熬夜与规律性） */
        <div className="t-card-muted rounded-2xl p-3 space-y-2 tabular-nums">
          <div className="flex items-center justify-between text-[9px] opacity-55 pl-10">
            <span>21:00</span>
            <span>00:00</span>
            <span>03:00</span>
            <span>06:00</span>
            <span>10:00</span>
          </div>
          <div className="space-y-1.5">
            {days.map((d) => {
              const bedM = timeStrToCircularMin(d.sleepBedTime, true);
              let wakeM = d.sleepWakeTime ? timeStrToCircularMin(d.sleepWakeTime, false) : null;
              if (wakeM !== null && wakeM < 18 * 60) wakeM += 24 * 60;
              const hasWindow = d.sleepHours > 0 && bedM !== null && wakeM !== null && wakeM > bedM;
              const leftPct = hasWindow
                ? Math.max(0, Math.min(96, ((bedM! - AXIS_START) / AXIS_SPAN) * 100))
                : 0;
              const widthPct = hasWindow
                ? Math.max(8, Math.min(100 - leftPct, ((wakeM! - bedM!) / AXIS_SPAN) * 100))
                : 0;
              const barColor =
                d.sleepQuality && SLEEP_QUALITY_COLOR[d.sleepQuality]
                  ? SLEEP_QUALITY_COLOR[d.sleepQuality]
                  : 'var(--t-sleep)';
              const selected = activeDay?.date === d.date;

              return (
                <button
                  key={d.date}
                  type="button"
                  onClick={() => setPickedDate(d.date)}
                  className={`w-full flex items-center gap-2 rounded-lg px-1 py-0.5 transition ${
                    selected ? 't-card' : ''
                  }`}
                >
                  <span className="w-8 text-left text-[10px] opacity-65 shrink-0">
                    {formatShortDate(d.date)}
                  </span>
                  <div className="relative flex-1 h-4 rounded-full overflow-hidden" style={{ backgroundColor: 'color-mix(in srgb, var(--t-border) 38%, transparent)' }}>
                    {/* 00:00 午夜参考竖线 */}
                    <div
                      className="absolute top-0 bottom-0 w-[1px] opacity-35"
                      style={{
                        left: `${((24 * 60 - AXIS_START) / AXIS_SPAN) * 100}%`,
                        backgroundColor: 'var(--t-text-primary)',
                      }}
                    />
                    {hasWindow ? (
                      <div
                        className="absolute top-0.5 bottom-0.5 rounded-full transition-all"
                        style={{
                          left: `${leftPct}%`,
                          width: `${widthPct}%`,
                          backgroundColor: barColor,
                        }}
                      />
                    ) : d.sleepHours > 0 ? (
                      <div
                        className="absolute top-0.5 bottom-0.5 left-[20%] rounded-full"
                        style={{
                          width: `${Math.min(72, (d.sleepHours / 13) * 100)}%`,
                          backgroundColor: barColor,
                        }}
                      />
                    ) : null}
                  </div>
                  <span className="w-8 text-right text-[10px] font-bold opacity-75 shrink-0">
                    {d.sleepHours > 0 ? `${d.sleepHours}h` : d.napTotalMin > 0 ? `${d.napTotalMin}m` : '--'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        /* 时长柱状图 + 国家推荐睡眠区间高亮带 */
        <div className="relative h-32 flex items-end justify-between gap-2 pt-3 px-1">
          {/* 国家推荐区间带 */}
          <div
            className="absolute left-0 right-0 rounded-md pointer-events-none"
            style={{
              bottom: `${Math.min(88, (targets.sleepMinH / 12) * 100)}%`,
              height: `${Math.max(8, ((targets.sleepMaxH - targets.sleepMinH) / 12) * 100)}%`,
              backgroundColor: 'color-mix(in srgb, var(--t-sleep) 16%, transparent)',
              borderTop: '1px dashed color-mix(in srgb, var(--t-sleep) 55%, transparent)',
              borderBottom: '1px dashed color-mix(in srgb, var(--t-sleep) 55%, transparent)',
            }}
          />
          {days.map((d) => {
            const hPct = Math.min(100, Math.round((d.sleepHours / 12) * 100));
            const low = d.sleepHours > 0 && d.sleepHours < targets.sleepMinH;
            const selected = activeDay?.date === d.date;
            return (
              <button
                key={d.date}
                type="button"
                onClick={() => setPickedDate(d.date)}
                className={`flex-1 flex flex-col items-center gap-1 h-full justify-end rounded-lg py-0.5 ${
                  selected ? 't-card-muted' : ''
                }`}
              >
                <span className="text-[9px] tabular-nums opacity-70">
                  {d.sleepHours > 0 ? `${d.sleepHours}h` : d.napTotalMin > 0 ? `${d.napTotalMin}m` : ''}
                </span>
                <div className="w-full max-w-[24px] t-card-muted rounded-t-md h-20 flex items-end overflow-hidden">
                  <div
                    className="w-full rounded-t-md transition-all"
                    style={{
                      height: `${hPct}%`,
                      backgroundColor:
                        d.sleepHours === 0
                          ? 'transparent'
                          : low
                            ? 'var(--t-danger)'
                            : 'var(--t-sleep)',
                    }}
                  />
                </div>
                <span className="text-[9px] tabular-nums opacity-60">
                  {formatShortDate(d.date)}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* 底部选中日睡眠详情 + 质量分布徽章 */}
      <div className="flex items-center justify-between gap-2 text-[10px] tabular-nums">
        <span className="opacity-70 truncate">
          {activeDay && activeDay.sleepHours > 0
            ? `${formatShortDate(activeDay.date)}：${activeDay.sleepBedTime ?? '--'}→${activeDay.sleepWakeTime ?? '--'} · ${activeDay.sleepHours}h · 质量${activeDay.sleepQuality ?? '优'}${activeDay.sleepAwakenings > 0 ? ` · 夜醒${activeDay.sleepAwakenings}次` : ''}${activeDay.napTotalMin > 0 ? ` · 小睡${activeDay.napTotalMin}分` : ''}`
            : activeDay && activeDay.napTotalMin > 0
              ? `${formatShortDate(activeDay.date)}：零星小睡 ${activeDay.napTotalMin}分（${activeDay.napCount}次）`
              : `${countryName}推荐 ${targets.sleepMinH}-${targets.sleepMaxH}h · 本周达标 ${analytics.sleepGoodDays7} 天`}
        </span>
        <div className="flex items-center gap-1 shrink-0">
          {(['优', '良', '一般', '较差'] as SleepQuality[])
            .filter((q) => qualityCounts[q] > 0)
            .map((q) => (
              <span
                key={q}
                className="px-1.5 py-0.5 rounded-full font-bold text-[9px]"
                style={{
                  backgroundColor: `color-mix(in srgb, ${SLEEP_QUALITY_COLOR[q]} 18%, transparent)`,
                  color: SLEEP_QUALITY_COLOR[q],
                }}
              >
                {q}{qualityCounts[q]}
              </span>
            ))}
        </div>
      </div>
    </section>
  );
};

/* ==================== 4. 重构：28 日健康习惯热力打卡矩阵 ==================== */

type HabitDim = 'all' | 'diet' | 'water' | 'exercise' | 'sleep';

export const HabitMatrixPanel: React.FC<{
  analytics: TrendsAnalytics;
  onJumpDate: (date: string) => void;
}> = ({ analytics, onJumpDate }) => {
  const [dim, setDim] = useState<HabitDim>('all');
  const [selectedDate, setSelectedDate] = useState<string>(
    analytics.last28[analytics.last28.length - 1]?.date ?? ''
  );

  const selectedDay = analytics.byDate[selectedDate] ?? analytics.last28[analytics.last28.length - 1];

  const getCellStyle = (d: DayAggregate): { bg: string; opacity: number; active: boolean } => {
    if (dim === 'all') {
      return {
        bg: d.overallLevel === 0 ? 'var(--t-card-muted)' : 'var(--t-protein)',
        opacity:
          d.overallLevel === 0
            ? 1
            : d.overallLevel === 1
              ? 0.28
              : d.overallLevel === 2
                ? 0.52
                : d.overallLevel === 3
                  ? 0.78
                  : 1,
        active: d.overallLevel >= 3,
      };
    }
    if (dim === 'diet') {
      const lv = d.dietHit ? 2 : d.hasFood ? 1 : 0;
      return {
        bg: lv === 0 ? 'var(--t-card-muted)' : 'var(--t-protein)',
        opacity: lv === 0 ? 1 : lv === 1 ? 0.42 : 1,
        active: lv === 2,
      };
    }
    if (dim === 'water') {
      const lv = d.waterHit ? 2 : d.water > 0 ? 1 : 0;
      return {
        bg: lv === 0 ? 'var(--t-card-muted)' : 'var(--t-water)',
        opacity: lv === 0 ? 1 : lv === 1 ? 0.42 : 1,
        active: lv === 2,
      };
    }
    if (dim === 'exercise') {
      const lv = d.stepsHit ? 2 : d.steps > 0 ? 1 : 0;
      return {
        bg: lv === 0 ? 'var(--t-card-muted)' : 'var(--t-carbs)',
        opacity: lv === 0 ? 1 : lv === 1 ? 0.42 : 1,
        active: lv === 2,
      };
    }
    const lv = d.sleepHit ? 2 : d.sleepHours > 0 ? 1 : 0;
    return {
      bg: lv === 0 ? 'var(--t-card-muted)' : 'var(--t-sleep)',
      opacity: lv === 0 ? 1 : lv === 1 ? 0.42 : 1,
      active: lv === 2,
    };
  };

  const hitDays28 = analytics.last28.filter((d) => {
    if (dim === 'all') return d.overallLevel >= 2;
    if (dim === 'diet') return d.dietHit;
    if (dim === 'water') return d.waterHit;
    if (dim === 'exercise') return d.stepsHit;
    return d.sleepHit;
  }).length;
  const hitRatePct = Math.round((hitDays28 / 28) * 100);

  return (
    <section className="t-card p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold">
          <Calendar className="w-4 h-4 shrink-0" style={{ color: 'var(--t-accent)' }} />
          <span>28日打卡记录</span>
        </div>
        <div className="flex items-center gap-2 text-[10px] font-bold tabular-nums">
          <span className="t-pill-soft px-2 py-0.5 rounded-full">
            连续 {analytics.streakDays} 天
          </span>
          <span className="opacity-65">达标 {hitRatePct}%</span>
        </div>
      </div>

      {/* 5 维度筛选 */}
      <SegmentedControl<HabitDim>
        options={[
          { value: 'all', label: '综合' },
          { value: 'diet', label: '饮食' },
          { value: 'water', label: '饮水' },
          { value: 'exercise', label: '运动' },
          { value: 'sleep', label: '睡眠' },
        ]}
        value={dim}
        onChange={setDim}
        surface="muted"
        fullWidth
        radiusClass="rounded-xl"
        thumbRadiusClass="rounded-lg"
        className="p-0.5 gap-1"
        itemClassName="py-1 text-[10px] font-bold"
        inactiveClassName="opacity-70 hover:opacity-100"
        ariaLabel="习惯维度"
      />

      {/* 4×7 互动热力格 */}
      <div className="grid grid-cols-7 gap-1.5 tabular-nums">
        {analytics.last28.map((d) => {
          const st = getCellStyle(d);
          const isPicked = selectedDay?.date === d.date;
          return (
            <button
              key={d.date}
              type="button"
              onClick={() => setSelectedDate(d.date)}
              className="aspect-square rounded-xl flex items-center justify-center text-[10px] font-bold transition active:scale-95"
              style={{
                backgroundColor: st.bg,
                opacity: st.opacity,
                color: st.active ? 'var(--t-on-solid)' : 'var(--t-text-primary)',
                outline: isPicked ? '2px solid var(--t-accent)' : 'none',
                outlineOffset: '1px',
              }}
            >
              {Number(d.date.split('-')[2])}
            </button>
          );
        })}
      </div>

      {/* 选中日全息快照 + 一键直达该日 */}
      {selectedDay && (
        <div className="t-card-muted rounded-2xl p-2.5 space-y-2 tabular-nums">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-bold">
              {selectedDay.date.replace(/-/g, '/')} 健康快照
            </span>
            <button
              type="button"
              onClick={() => onJumpDate(selectedDay.date)}
              className="text-[10px] font-bold px-2 py-0.5 rounded-full t-btn-accent inline-flex items-center gap-0.5 active:scale-95 transition"
            >
              切至该日 <ArrowUpRight className="w-3 h-3" />
            </button>
          </div>
          <div className="grid grid-cols-4 gap-1.5 text-center text-[10px]">
            <div className="t-card rounded-xl py-1.5 px-1">
              <Utensils className="w-3 h-3 mx-auto opacity-55" />
              <div className="font-extrabold mt-0.5">{selectedDay.intake}</div>
              <div className="text-[8px] opacity-50">kcal</div>
            </div>
            <div className="t-card rounded-xl py-1.5 px-1">
              <Droplets className="w-3 h-3 mx-auto opacity-55" style={{ color: 'var(--t-water)' }} />
              <div className="font-extrabold mt-0.5">{selectedDay.water}</div>
              <div className="text-[8px] opacity-50">ml</div>
            </div>
            <div className="t-card rounded-xl py-1.5 px-1">
              <Footprints className="w-3 h-3 mx-auto opacity-55" style={{ color: 'var(--t-protein)' }} />
              <div className="font-extrabold mt-0.5">{selectedDay.steps}</div>
              <div className="text-[8px] opacity-50">步</div>
            </div>
            <div className="t-card rounded-xl py-1.5 px-1">
              <Moon className="w-3 h-3 mx-auto opacity-55" style={{ color: 'var(--t-sleep)' }} />
              <div className="font-extrabold mt-0.5">
                {selectedDay.sleepHours > 0 ? `${selectedDay.sleepHours}h` : '--'}
              </div>
              <div className="text-[8px] opacity-50">{selectedDay.sleepQuality ?? '睡眠'}</div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

/* ==================== 5. 紧凑小型组件（火花线 / 圆环 / 半圆表盘） ==================== */

export const MiniSparkline: React.FC<{
  values: number[];
  color: string;
  width?: number;
  height?: number;
}> = ({ values, color, width = 64, height = 22 }) => {
  if (values.length < 2) {
    return (
      <div
        className="rounded-full opacity-35"
        style={{ width, height: 3, backgroundColor: color }}
      />
    );
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(1e-3, max - min);
  const pts = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * (width - 4) + 2;
      const y = height - 3 - ((v - min) / span) * (height - 6);
      return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} className="shrink-0">
      <path d={pts} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
};

export const MiniProgressRing: React.FC<{
  pct: number;
  color: string;
  label: string;
  valueText: string;
  size?: number;
}> = ({ pct, color, label, valueText, size = 56 }) => {
  const clamped = Math.max(0, Math.min(100, pct));
  const r = (size - 8) / 2;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - clamped / 100);
  return (
    <div className="flex flex-col items-center gap-1 tabular-nums">
      <div className="relative" style={{ width: size, height: size }}>
        <svg viewBox={`0 0 ${size} ${size}`} className="w-full h-full -rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="currentColor"
            strokeOpacity="0.12"
            strokeWidth="5"
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={color}
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={offset}
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center text-[11px] font-black">
          {valueText}
        </div>
      </div>
      <span className="text-[10px] opacity-65 font-semibold">{label}</span>
    </div>
  );
};

export const SemiGaugeHero: React.FC<{ score: number; subtitle: string }> = ({
  score,
  subtitle,
}) => {
  const clamped = Math.max(0, Math.min(100, score));
  const arcLen = Math.PI * 66;
  const dashOffset = arcLen * (1 - clamped / 100);
  return (
    <div className="flex flex-col items-center">
      <div className="relative w-44 h-24">
        <svg viewBox="0 0 160 92" className="w-full h-full">
          <path
            d="M 14 82 A 66 66 0 0 1 146 82"
            fill="none"
            stroke="currentColor"
            strokeOpacity="0.12"
            strokeWidth="10"
            strokeLinecap="round"
          />
          <path
            d="M 14 82 A 66 66 0 0 1 146 82"
            fill="none"
            stroke="var(--t-protein)"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={arcLen}
            strokeDashoffset={dashOffset}
          />
        </svg>
        <div className="absolute inset-x-0 bottom-0 text-center tabular-nums">
          <div className="text-3xl font-black leading-none">{clamped}</div>
          <div className="text-[10px] opacity-60 mt-1">{subtitle}</div>
        </div>
      </div>
    </div>
  );
};

export const WeeklyJournalDigest: React.FC<{
  analytics: TrendsAnalytics;
  targets: DailyTargets;
  lateNightUsed: number;
  lateNightMax: number;
}> = ({ analytics, targets, lateNightUsed, lateNightMax }) => {
  const summary = (() => {
    const parts: string[] = [];
    if (analytics.avgSleep7 > 0) {
      parts.push(
        `近 7 日平均睡眠 ${analytics.avgSleep7} 小时（规律度 ${analytics.sleepRegularityScore} 分）`
      );
    }
    if (analytics.avgIntake7 > 0) {
      const diff = analytics.avgIntake7 - targets.calories;
      parts.push(
        diff > 120
          ? `日均摄入略高于目标 ${diff} kcal`
          : `日均摄入 ${analytics.avgIntake7} kcal 控卡稳健`
      );
    }
    if (analytics.streakDays > 0) {
      parts.push(`已连续记录 ${analytics.streakDays} 天`);
    }
    if (lateNightUsed > lateNightMax) {
      parts.push(`本月宵夜偏多（${lateNightUsed}/${lateNightMax}次），建议减少夜间进食`);
    }
    return parts.length > 0
      ? `${parts.join('，')}。`
      : '暂无数据';
  })();

  return (
    <div className="t-card p-4 space-y-1.5">
      <div className="flex items-center justify-between text-xs font-bold">
        <span className="inline-flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--t-accent)' }} />
          本周手账摘录
        </span>
        <span className="text-[10px] t-pill-soft px-2 py-0.5 rounded-full tabular-nums">
          节律 {analytics.rhythmScore} 分
        </span>
      </div>
      <p className="text-xs leading-relaxed opacity-80">{summary}</p>
    </div>
  );
};

export const QuickVitalShortcuts: React.FC<{
  todaySteps: number;
  urinationCount: number;
  bowelCount: number;
  lateNightUsed: number;
  lateNightMax: number;
  lateNightOver: boolean;
  onOpenStepsModal: () => void;
  onOpenToiletModal: () => void;
}> = ({
  todaySteps,
  urinationCount,
  bowelCount,
  lateNightUsed,
  lateNightMax,
  lateNightOver,
  onOpenStepsModal,
  onOpenToiletModal,
}) => (
  <div className="grid grid-cols-3 gap-2 tabular-nums">
    <button
      type="button"
      onClick={onOpenStepsModal}
      className="t-card p-3 text-left space-y-1 active:scale-[0.98] transition"
    >
      <div className="text-[10px] font-bold flex items-center gap-1 opacity-75">
        <Footprints className="w-3 h-3" style={{ color: 'var(--t-protein)' }} />
        步数
      </div>
      <div className="text-sm font-black truncate">{todaySteps.toLocaleString()}</div>
      <div className="text-[9px] opacity-55">今日步数</div>
    </button>
    <button
      type="button"
      onClick={onOpenToiletModal}
      className="t-card p-3 text-left space-y-1 active:scale-[0.98] transition"
    >
      <div className="text-[10px] font-bold flex items-center gap-1 opacity-75">
        <Activity className="w-3 h-3" style={{ color: 'var(--t-carbs)' }} />
        如厕
      </div>
      <div className="text-sm font-black">
        {urinationCount} / {bowelCount}
      </div>
      <div className="text-[9px] opacity-55">排尿 / 排便</div>
    </button>
    <div className="t-card p-3 space-y-1">
      <div className="text-[10px] font-bold opacity-75">月宵夜</div>
      <div
        className="text-sm font-black"
        style={{ color: lateNightOver ? 'var(--t-danger)' : 'var(--t-text-primary)' }}
      >
        {lateNightUsed}/{lateNightMax}
      </div>
      <div className="text-[9px] opacity-55">{lateNightOver ? '建议节制' : '节律良好'}</div>
    </div>
  </div>
);
