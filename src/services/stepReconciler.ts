import type { DailyBodyMetric } from '../types/health';

export interface HardwareStepLedgerState {
  lastRawCounter: number;
  lastBootElapsedMs: number;
  lastDateKey: string;
  /** YYYY-MM-DD -> cumulative hardware steps recorded on that date */
  dailyTotals: Record<string, number>;
}

export interface HardwareStepReading {
  rawCounter: number;
  bootElapsedMs: number;
  dateKey: string;
}

const MAX_RETAINED_DAYS = 14;
const MAX_SINGLE_DELTA = 150_000;

/**
 * 硬件计步协处理器（如 Android Sensor.TYPE_STEP_COUNTER）差值对账纯函数：
 * - 首次读数仅建立基线，不把安装应用前开机累计的历史步数错误灌入今日；
 * - 应用退到后台或彻底关闭期间，硬件协处理器仍持续累计 rawCounter，重开时一次性补齐期间全部步数；
 * - 自动识别设备重启（rawCounter 回落或 bootElapsedMs 倒退），以重启后新计数作为正向增量，绝不出现负步数；
 * - 跨自然日时按当日日期记账，并滚动保留最近 14 天账本。
 */
export function advanceHardwareStepLedger(
  prev: HardwareStepLedgerState | null,
  reading: HardwareStepReading
): HardwareStepLedgerState {
  const safeRaw = Math.max(0, Math.round(reading.rawCounter));
  const safeBootMs = Math.max(0, Math.round(reading.bootElapsedMs));
  const dateKey = reading.dateKey;

  if (!prev) {
    return {
      lastRawCounter: safeRaw,
      lastBootElapsedMs: safeBootMs,
      lastDateKey: dateKey,
      dailyTotals: { [dateKey]: 0 },
    };
  }

  const nextTotals: Record<string, number> = { ...prev.dailyTotals };
  const deviceRebooted =
    safeRaw < prev.lastRawCounter || safeBootMs < prev.lastBootElapsedMs - 5000;

  let delta = deviceRebooted ? safeRaw : safeRaw - prev.lastRawCounter;
  if (!Number.isFinite(delta) || delta < 0) delta = 0;
  if (delta > MAX_SINGLE_DELTA) delta = 0;

  const existingForDate = nextTotals[dateKey] ?? 0;
  nextTotals[dateKey] = Math.min(200_000, existingForDate + delta);

  // 仅保留最近 MAX_RETAINED_DAYS 天，避免持久化账本无限膨胀
  const sortedDates = Object.keys(nextTotals).sort();
  while (sortedDates.length > MAX_RETAINED_DAYS) {
    const oldest = sortedDates.shift();
    if (oldest) delete nextTotals[oldest];
  }

  return {
    lastRawCounter: safeRaw,
    lastBootElapsedMs: safeBootMs,
    lastDateKey: dateKey,
    dailyTotals: nextTotals,
  };
}

/**
 * 将原生硬件计步器同步回来的按日步数安全合并到 AppState.bodyMetrics：
 * - 永不回退当日已记录的更高步数（避免重装/重启导致显示倒退）；
 * - 完整保留饮水、体重、睡眠、如厕等其他当日指标；
 * - 支持多日离线/未打开应用后的历史补录。
 */
export function mergeNativeDailyStepsIntoMetrics(
  existingMetrics: Record<string, DailyBodyMetric>,
  dailySteps: Record<string, number>,
  syncedAtTimeStr: string
): Record<string, DailyBodyMetric> {
  let changed = false;
  const nextMetrics: Record<string, DailyBodyMetric> = { ...existingMetrics };

  for (const [dateKey, rawSteps] of Object.entries(dailySteps)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) continue;
    const cleanNative = Math.max(0, Math.min(200_000, Math.round(Number(rawSteps) || 0)));
    if (cleanNative <= 0) continue;

    const ex = nextMetrics[dateKey] ?? { date: dateKey, waterMl: 0 };
    const prevSteps = Math.max(ex.steps ?? 0, ex.sensorSteps ?? 0);
    if (cleanNative > prevSteps || ex.steps !== Math.max(prevSteps, cleanNative)) {
      const merged = Math.max(prevSteps, cleanNative);
      nextMetrics[dateKey] = {
        ...ex,
        steps: merged,
        sensorSteps: merged,
        stepsSource: 'sensor',
        stepsSyncedAt: syncedAtTimeStr,
      };
      changed = true;
    }
  }

  return changed ? nextMetrics : existingMetrics;
}
