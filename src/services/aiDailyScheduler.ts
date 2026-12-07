import type {
  AppState,
  CountryCode,
  DailyBodyMetric,
  ExerciseLogEntry,
  FoodLogEntry,
  VisionModelItem,
} from '../types/health';
import { getCountryClockInfo } from '../data/countries';

export const NO_HEALTH_DATA_ERROR = '暂无健康数据，请先记录后再调用 AI';
export const AI_DAILY_AUTO_HOUR = 3;
export const AI_DAILY_SYNC_EVENT = 'vitallite:ai-daily-sync';

const DAILY_RUN_STORAGE_KEY = 'vital_lite_ai_daily_run_v1';

/**
 * 判断用户是否已上传或记录过任何健康数据（饮食、运动、饮水、步数、睡眠、如厕或体征记录）。
 * 若完全为空，不触发每日自动调用，且手动分析调用也直接以明确业务原因失败（绝不走网络报 Failed to fetch）。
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

export function hasAnyAppStateHealthData(state: Pick<AppState, 'foodLogs' | 'exerciseLogs' | 'bodyMetrics'>): boolean {
  return hasAnyUserHealthData(state);
}

function getDailyRunSignature(
  dateStr: string,
  model: Pick<VisionModelItem, 'id' | 'model'>,
  countryCode: CountryCode
): string {
  return `${dateStr}|${countryCode}|${model.id}|${model.model}`;
}

export function readLastDaily3AmRun(): string | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    return localStorage.getItem(DAILY_RUN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function markDaily3AmRunDone(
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
 * 判断当前是否满足「每日凌晨 3 点定时自动调用一次」条件：
 * 1. 用户已配置有效模型且存在至少一条健康数据；
 * 2. 当前所选国家当地时间已到或已过今日 03:00（00:00–02:59 不提前触发，静候 03:00）；
 * 3. 今日（对应模型+国家）尚未执行过自动调用（每天严格最多自动触发一次，切换 Tab 永不重复触发）。
 */
export function shouldRunDaily3AmAutoCall(params: {
  now: Date;
  countryCode: CountryCode;
  model: Pick<VisionModelItem, 'id' | 'model' | 'apiKey' | 'endpoint'> | null;
  hasUserData: boolean;
}): { shouldRun: boolean; dateStr: string } {
  const clock = getCountryClockInfo(params.countryCode, params.now);
  if (!params.hasUserData) {
    return { shouldRun: false, dateStr: clock.dateStr };
  }
  if (!params.model || !params.model.apiKey.trim()) {
    return { shouldRun: false, dateStr: clock.dateStr };
  }

  const targetMinutes = AI_DAILY_AUTO_HOUR * 60;
  if (clock.minutesOfDay < targetMinutes) {
    return { shouldRun: false, dateStr: clock.dateStr };
  }

  const expectedSig = getDailyRunSignature(clock.dateStr, params.model, params.countryCode);
  const lastSig = readLastDaily3AmRun();
  return {
    shouldRun: lastSig !== expectedSig,
    dateStr: clock.dateStr,
  };
}

/**
 * 计算距离所选国家下一个凌晨 03:00:00 的毫秒数（用于长驻页面定时唤醒）
 */
export function msUntilNext3Am(now: Date, countryCode: CountryCode): number {
  const clock = getCountryClockInfo(countryCode, now);
  const secondsPart = Number(clock.timeWithSecondsStr.split(':')[2] ?? 0) || 0;
  const nowSecondsOfDay = clock.minutesOfDay * 60 + secondsPart;
  const targetSeconds = AI_DAILY_AUTO_HOUR * 3600;

  let diffSec = targetSeconds - nowSecondsOfDay;
  if (diffSec <= 0) {
    diffSec += 24 * 3600;
  }
  // 额外 +1s 确保越过整点边界
  return (diffSec + 1) * 1000;
}
