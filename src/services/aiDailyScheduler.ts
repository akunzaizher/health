import type {
  AppState,
  BowelMovementEntry,
  CountryCode,
  DailyBodyMetric,
  DailyTargets,
  ExerciseLogEntry,
  FoodLogEntry,
  VisionModelItem,
} from '../types/health';
import {
  getCountryBreakfastStartMinutes,
  getCountryClockInfo,
} from '../data/countries';
import { getLastNDates, round1, shiftDateStr } from '../utils/nutrition';

export const NO_HEALTH_DATA_ERROR = '暂无健康数据，请先记录后再调用 AI';
/** 中国默认每日复盘初始分钟（06:30），其他国家自动对齐该国早餐初始时间 */
export const DEFAULT_DAILY_REVIEW_START_MIN = 390;
export const AI_DAILY_SYNC_EVENT = 'vitallite:ai-daily-sync';

const DAILY_RUN_STORAGE_KEY = 'vital_lite_ai_daily_run_v2';

export interface DailyReviewWindow {
  /** 触发复盘的当日早晨日期 YYYY-MM-DD（如 2026-12-08） */
  reviewDateStr: string;
  /** 复盘周期起始日期（前一日 YYYY-MM-DD，如 2026-12-07） */
  startDate: string;
  /** 复盘周期结束日期（当日 YYYY-MM-DD，如 2026-12-08） */
  endDate: string;
  /** 早餐初始时间分钟数（中国/日本 390=06:30，美/英/韩 420=07:00） */
  startMin: number;
  /** 起始时刻 HH:MM:SS（如 06:30:00） */
  startTimeStr: string;
  /** 结束时刻 HH:MM:SS（如 06:29:59） */
  endTimeStr: string;
}

export interface DailyReviewCycleSnapshot {
  window: DailyReviewWindow;
  /** 本轮复盘归属的生理自然日（即 startDate） */
  reviewTargetDate: string;
  windowFoods: FoodLogEntry[];
  windowExercises: ExerciseLogEntry[];
  windowBowels: BowelMovementEntry[];
  /** 合并跨午夜窗口后的复盘 bodyMetrics 映射（startDate 键写入完整周期指标） */
  windowBodyMetrics: Record<string, DailyBodyMetric>;
  hasWindowData: boolean;
}

export interface CompressedHealthTrends {
  avg7CalDelta: number;
  avg7SleepH: number;
  avg7Steps: number;
  abnormalBowelDays7: number;
  weightDelta7Kg?: number;
  fatDelta7Pct?: number;
  activeDays30: number;
  weightDelta30Kg?: number;
  /** 极简压缩串（约 40-80 tokens，附于 user 尾部，绝不混入静态系统前缀） */
  compactSegment: string;
}

function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, '0');
}

export function formatMinutesToHms(minutesOfDay: number, second = 0): string {
  const safeMin = ((Math.floor(minutesOfDay) % 1440) + 1440) % 1440;
  const h = Math.floor(safeMin / 60);
  const m = safeMin % 60;
  return `${pad2(h)}:${pad2(m)}:${pad2(second)}`;
}

function parseTimeToMinutes(timeStr?: string): number | null {
  if (!timeStr) return null;
  const parts = timeStr.trim().split(':').map(Number);
  if (parts.length < 2 || !Number.isFinite(parts[0]) || !Number.isFinite(parts[1])) {
    return null;
  }
  return Math.max(0, Math.min(1439, parts[0] * 60 + parts[1]));
}

export function getDailyReviewStartMinutes(countryCode: CountryCode): number {
  return getCountryBreakfastStartMinutes(countryCode);
}

/**
 * 计算当日早晨触发复盘时覆盖的 24 小时生理周期：
 * `[前一日早餐初始时间, 当日早餐初始时间 - 1 秒]`
 * 例（中国）：2026-12-07 06:30:00 至 2026-12-08 06:29:59。
 */
export function getDailyReviewWindow(
  reviewDateStr: string,
  countryCode: CountryCode
): DailyReviewWindow {
  const startMin = getDailyReviewStartMinutes(countryCode);
  const startDate = shiftDateStr(reviewDateStr, -1);
  const endMin = (startMin + 1439) % 1440;
  return {
    reviewDateStr,
    startDate,
    endDate: reviewDateStr,
    startMin,
    startTimeStr: formatMinutesToHms(startMin, 0),
    endTimeStr: formatMinutesToHms(endMin, 59),
  };
}

export function isEntryInDailyReviewWindow(
  entryDate: string,
  entryTime: string | undefined,
  window: DailyReviewWindow
): boolean {
  const mins = parseTimeToMinutes(entryTime);
  if (entryDate === window.startDate) {
    // 若缺少时间戳则归入该起始日（默认视作日间记录）
    return mins === null ? true : mins >= window.startMin;
  }
  if (entryDate === window.endDate) {
    return mins !== null && mins < window.startMin;
  }
  return false;
}

/**
 * 按 `[前日早餐初始时间, 当日早餐初始时间 - 1秒]` 精确聚合一整个生理周期的饮食、运动、排便、睡眠、饮水与步数。
 */
export function collectDailyReviewCycleSnapshot(params: {
  reviewDateStr: string;
  countryCode: CountryCode;
  foodLogs: FoodLogEntry[];
  exerciseLogs: ExerciseLogEntry[];
  bodyMetrics: Record<string, DailyBodyMetric>;
}): DailyReviewCycleSnapshot {
  const window = getDailyReviewWindow(params.reviewDateStr, params.countryCode);
  const windowFoods = params.foodLogs.filter((f) =>
    isEntryInDailyReviewWindow(f.date, f.time, window)
  );
  const windowExercises = params.exerciseLogs.filter((e) =>
    isEntryInDailyReviewWindow(e.date, e.time, window)
  );

  const startMetric = params.bodyMetrics[window.startDate];
  const endMetric = params.bodyMetrics[window.endDate];

  const startBowels = (startMetric?.bowelLogs ?? []).filter((b) =>
    isEntryInDailyReviewWindow(window.startDate, b.time, window)
  );
  const endEarlyBowels = (endMetric?.bowelLogs ?? []).filter((b) =>
    isEntryInDailyReviewWindow(window.endDate, b.time, window)
  );
  const windowBowels = [...startBowels, ...endEarlyBowels];

  const mergedStartMetric: DailyBodyMetric = {
    ...(startMetric ?? {}),
    date: window.startDate,
    waterMl: startMetric?.waterMl ?? 0,
    // 若用户习惯在早起（次日 06:30 前）记录昨夜睡眠，自动合并到本复盘周期
    sleepHours: startMetric?.sleepHours ?? endMetric?.sleepHours,
    sleepQuality: startMetric?.sleepQuality ?? endMetric?.sleepQuality,
    sleepBedTime: startMetric?.sleepBedTime ?? endMetric?.sleepBedTime,
    sleepWakeTime: startMetric?.sleepWakeTime ?? endMetric?.sleepWakeTime,
    sleepAwakenings: startMetric?.sleepAwakenings ?? endMetric?.sleepAwakenings,
    bowelLogs: windowBowels,
  };

  const windowBodyMetrics: Record<string, DailyBodyMetric> = {
    ...params.bodyMetrics,
    [window.startDate]: mergedStartMetric,
  };

  const hasWindowData =
    windowFoods.length > 0 ||
    windowExercises.length > 0 ||
    windowBowels.length > 0 ||
    (mergedStartMetric.waterMl ?? 0) > 0 ||
    (mergedStartMetric.steps ?? 0) > 0 ||
    (mergedStartMetric.sensorSteps ?? 0) > 0 ||
    (mergedStartMetric.sleepHours ?? 0) > 0 ||
    (mergedStartMetric.napLogs?.length ?? 0) > 0 ||
    (mergedStartMetric.urinationCount ?? 0) > 0 ||
    mergedStartMetric.weightKg !== undefined ||
    mergedStartMetric.bodyFatPct !== undefined ||
    mergedStartMetric.waistCm !== undefined;

  return {
    window,
    reviewTargetDate: window.startDate,
    windowFoods,
    windowExercises,
    windowBowels,
    windowBodyMetrics,
    hasWindowData,
  };
}

/**
 * 纯代码计算近 7 日 / 30 日极简健康趋势记忆摘要（绝不向大模型传输历史流水日志），
 * 将动态未命中 Token 死锁在低预算区间。
 */
export function buildCompressedHealthTrends(params: {
  referenceDate: string;
  foodLogs: FoodLogEntry[];
  exerciseLogs: ExerciseLogEntry[];
  bodyMetrics: Record<string, DailyBodyMetric>;
  targets: DailyTargets;
}): CompressedHealthTrends {
  const dates7 = getLastNDates(params.referenceDate, 7);
  const dates30 = getLastNDates(params.referenceDate, 30);

  let calDeltaSum = 0;
  let calDays = 0;
  let sleepSum = 0;
  let sleepDays = 0;
  let stepsSum = 0;
  let stepsDays = 0;
  let abnormalBowelDays7 = 0;
  const weights7: number[] = [];
  const fats7: number[] = [];

  for (const d of dates7) {
    const intake = params.foodLogs
      .filter((f) => f.date === d)
      .reduce((s, f) => s + f.calories, 0);
    if (intake > 0) {
      calDeltaSum += intake - params.targets.calories;
      calDays += 1;
    }
    const m = params.bodyMetrics[d];
    if (m) {
      if ((m.sleepHours ?? 0) > 0) {
        sleepSum += m.sleepHours!;
        sleepDays += 1;
      }
      if ((m.steps ?? 0) > 0) {
        stepsSum += m.steps!;
        stepsDays += 1;
      }
      if (typeof m.weightKg === 'number' && m.weightKg > 0) weights7.push(m.weightKg);
      if (typeof m.bodyFatPct === 'number' && m.bodyFatPct > 0) fats7.push(m.bodyFatPct);
      const hasAbnormalBowel = (m.bowelLogs ?? []).some(
        (b) =>
          b.form === 'watery' ||
          b.form === 'hard_lumps' ||
          b.bristolType === 1 ||
          b.bristolType === 2 ||
          b.bristolType === 6 ||
          b.bristolType === 7 ||
          b.color === 'dark_tarry' ||
          b.color === 'reddish' ||
          b.color === 'pale_clay'
      );
      if (hasAbnormalBowel) abnormalBowelDays7 += 1;
    }
  }

  let activeDays30 = 0;
  const weights30: number[] = [];
  for (const d of dates30) {
    const hasFood = params.foodLogs.some((f) => f.date === d);
    const hasEx = params.exerciseLogs.some((e) => e.date === d);
    const m = params.bodyMetrics[d];
    const hasMetric = Boolean(
      m &&
        ((m.waterMl ?? 0) > 0 ||
          (m.steps ?? 0) > 0 ||
          (m.sleepHours ?? 0) > 0 ||
          (m.napLogs?.length ?? 0) > 0 ||
          (m.urinationCount ?? 0) > 0 ||
          (m.bowelLogs?.length ?? 0) > 0 ||
          m.weightKg !== undefined)
    );
    if (hasFood || hasEx || hasMetric) activeDays30 += 1;
    if (m && typeof m.weightKg === 'number' && m.weightKg > 0) {
      weights30.push(m.weightKg);
    }
  }

  const avg7CalDelta = calDays > 0 ? Math.round(calDeltaSum / calDays) : 0;
  const avg7SleepH = sleepDays > 0 ? round1(sleepSum / sleepDays) : 0;
  const avg7Steps = stepsDays > 0 ? Math.round(stepsSum / stepsDays) : 0;
  const weightDelta7Kg =
    weights7.length >= 2 ? round1(weights7[weights7.length - 1] - weights7[0]) : undefined;
  const fatDelta7Pct =
    fats7.length >= 2 ? round1(fats7[fats7.length - 1] - fats7[0]) : undefined;
  const weightDelta30Kg =
    weights30.length >= 2 ? round1(weights30[weights30.length - 1] - weights30[0]) : undefined;

  const seg7Parts: string[] = [`kd${avg7CalDelta}`, `sl${avg7SleepH}`, `st${avg7Steps}`];
  if (weightDelta7Kg !== undefined) seg7Parts.push(`wd${weightDelta7Kg}`);
  if (fatDelta7Pct !== undefined) seg7Parts.push(`fd${fatDelta7Pct}`);
  if (abnormalBowelDays7 > 0) seg7Parts.push(`ab${abnormalBowelDays7}`);

  const seg30Parts: string[] = [`act${activeDays30}`];
  if (weightDelta30Kg !== undefined) seg30Parts.push(`wd${weightDelta30Kg}`);

  return {
    avg7CalDelta,
    avg7SleepH,
    avg7Steps,
    abnormalBowelDays7,
    weightDelta7Kg,
    fatDelta7Pct,
    activeDays30,
    weightDelta30Kg,
    compactSegment: `7d=${seg7Parts.join(',')}|30d=${seg30Parts.join(',')}`,
  };
}

/**
 * 判断用户是否已上传或记录过任何健康数据（饮食、运动、饮水、步数、睡眠、如厕或体征记录）。
 */
export function hasAnyUserHealthData(params: {
  foodLogs: FoodLogEntry[];
  exerciseLogs: ExerciseLogEntry[];
  bodyMetrics: Record<string, DailyBodyMetric>;
}): boolean {
  if (params.foodLogs.length > 0 || params.exerciseLogs.length > 0) {
    return true;
  }
  for (const m of Object.values(params.bodyMetrics)) {
    if (!m) continue;
    if (
      (m.waterMl ?? 0) > 0 ||
      (m.steps ?? 0) > 0 ||
      (m.sensorSteps ?? 0) > 0 ||
      (m.sleepHours ?? 0) > 0 ||
      (m.napLogs?.length ?? 0) > 0 ||
      (m.urineLogs?.length ?? 0) > 0 ||
      (m.urinationCount ?? 0) > 0 ||
      (m.bowelLogs?.length ?? 0) > 0 ||
      m.weightKg !== undefined ||
      m.bodyFatPct !== undefined ||
      m.waistCm !== undefined
    ) {
      return true;
    }
  }
  return false;
}

export function hasAnyAppStateHealthData(
  state: Pick<AppState, 'foodLogs' | 'exerciseLogs' | 'bodyMetrics'>
): boolean {
  return hasAnyUserHealthData(state);
}

function getDailyRunSignature(
  dateStr: string,
  model: Pick<VisionModelItem, 'id' | 'model'>,
  countryCode: CountryCode
): string {
  return `${dateStr}|${countryCode}|${model.id}|${model.model}`;
}

export function readLastDailyReviewRun(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(DAILY_RUN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function markDailyReviewRunDone(
  dateStr: string,
  model: Pick<VisionModelItem, 'id' | 'model'>,
  countryCode: CountryCode
): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.setItem(DAILY_RUN_STORAGE_KEY, getDailyRunSignature(dateStr, model, countryCode));
  } catch {
    // 忽略存储不可用
  }
}

/**
 * 判断当前是否满足「每日早餐初始时间（中国 06:30，各国对齐其早餐初始时间）定时自动复盘一次」条件：
 * 1. 用户已配置有效模型且存在健康数据；
 * 2. 所选国家当地时间已到或已过今日早餐初始时间（如中国 06:30；00:00–06:29 静候 06:30）；
 * 3. 今日（对应模型+国家）尚未执行过自动复盘（每天严格最多自动触发一次，切页绝不重复触发）。
 */
export function shouldRunDailyReviewAutoCall(params: {
  now: Date;
  countryCode: CountryCode;
  model: Pick<VisionModelItem, 'id' | 'model' | 'apiKey' | 'endpoint'> | null;
  hasUserData: boolean;
}): { shouldRun: boolean; dateStr: string; window: DailyReviewWindow } {
  const clock = getCountryClockInfo(params.countryCode, params.now);
  const window = getDailyReviewWindow(clock.dateStr, params.countryCode);

  if (!params.hasUserData) {
    return { shouldRun: false, dateStr: clock.dateStr, window };
  }
  if (!params.model || !params.model.apiKey.trim()) {
    return { shouldRun: false, dateStr: clock.dateStr, window };
  }

  if (clock.minutesOfDay < window.startMin) {
    return { shouldRun: false, dateStr: clock.dateStr, window };
  }

  const expectedSig = getDailyRunSignature(clock.dateStr, params.model, params.countryCode);
  const lastSig = readLastDailyReviewRun();
  return {
    shouldRun: lastSig !== expectedSig,
    dateStr: clock.dateStr,
    window,
  };
}

/**
 * 计算距离所选国家下一个早餐初始时刻（中国 06:30:00，美/英/韩 07:00:00）的毫秒数。
 */
export function msUntilNextDailyReview(now: Date, countryCode: CountryCode): number {
  const clock = getCountryClockInfo(countryCode, now);
  const targetMinutes = getDailyReviewStartMinutes(countryCode);
  const secondsPart = Number(clock.timeWithSecondsStr.split(':')[2] ?? 0) || 0;
  const nowSecondsOfDay = clock.minutesOfDay * 60 + secondsPart;
  const targetSeconds = targetMinutes * 60;

  let diffSec = targetSeconds - nowSecondsOfDay;
  if (diffSec <= 0) {
    diffSec += 24 * 3600;
  }
  return (diffSec + 1) * 1000;
}
