import type { DailyBodyMetric } from '../types/health';

export interface HardwareStepLedgerState {
  lastRawCounter: number;
  lastBootElapsedMs: number;
  lastDateKey: string;
  /** 最近一次硬件读数的墙钟毫秒时间戳（用于跨日隔离与生理步频上限护栏） */
  lastWallTimeMs?: number;
  /** Android Settings.Global.BOOT_COUNT（系统权威重启计数器，避免传感器抖动误判重启） */
  lastBootCount?: number;
  /** YYYY-MM-DD -> cumulative hardware steps recorded on that date */
  dailyTotals: Record<string, number>;
}

export interface HardwareStepReading {
  rawCounter: number;
  bootElapsedMs: number;
  dateKey: string;
  /** 可选墙钟毫秒时间戳 */
  wallTimeMs?: number;
  /** 可选系统 BOOT_COUNT */
  bootCount?: number;
}

const MAX_RETAINED_DAYS = 14;
const MAX_SINGLE_DELTA = 35_000;
const MAX_DAILY_STEPS = 200_000;
const MAX_STEPS_PER_SECOND = 4.2; // 252 spm 生理上限
const BURST_ALLOWANCE_STEPS = 120;
const NEAR_MIDNIGHT_WINDOW_MS = 30 * 60_000; // 昨日 23:30 后
const LATE_NIGHT_WINDOW_MS = 2 * 3600_000; // 昨日 22:00 后
const EVENING_WINDOW_MS = 6 * 3600_000; // 昨日 18:00 后
const YESTERDAY_SLEEP_BEFORE_MIDNIGHT_MS = 90 * 60_000; // 昨日 22:30
const TODAY_WAKE_AFTER_MIDNIGHT_MS = 6 * 3600_000 + 30 * 60_000; // 今日 06:30
const OVERNIGHT_DIRECT_MAX_STEPS = 4_000;
const OVERNIGHT_EXTENDED_MAX_STEPS = 12_000;
const EVENING_SPLIT_MAX_STEPS = 8_000;
const EXTENDED_DAYTIME_MIN_MS = 4 * 3600_000;

function parseDateKeyUtcMs(dateKey: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!m) return null;
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
}

function daysBetweenDateKeys(olderKey: string, newerKey: string): number {
  if (!olderKey || olderKey === newerKey) return 0;
  const t1 = parseDateKeyUtcMs(olderKey);
  const t2 = parseDateKeyUtcMs(newerKey);
  if (t1 === null || t2 === null) return 0;
  return Math.round((t2 - t1) / 86_400_000);
}

function getLocalStartOfDayMs(wallTimeMs: number): number {
  const d = new Date(wallTimeMs);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

function maxPlausibleDelta(elapsedMs: number): number {
  const safeSec = Math.max(0, elapsedMs / 1000);
  const computed = Math.ceil(safeSec * MAX_STEPS_PER_SECOND) + BURST_ALLOWANCE_STEPS;
  return Math.min(MAX_SINGLE_DELTA, Math.max(BURST_ALLOWANCE_STEPS, computed));
}

/**
 * 硬件计步协处理器（如 Android Sensor.TYPE_STEP_COUNTER）差值对账纯函数：
 * - 首次读数仅建立基线，不把安装应用前开机累计的历史步数错误灌入今日；
 * - 仅依据系统 bootCount 变化或 bootElapsedMs 真实回退判定手机重启，
 *   彻底杜绝双监听乱序/传感器抖动导致 safeRaw < lastRaw 误判重启把开机总步数整包灌进今日；
 * - 严格校对 lastDateKey 与墙钟时间，跨多日离线或昨日白天停服后绝不把历史步数灌进今日；
 * - 内置人类生理步频上限护栏（<= 4.2 步/秒 + 批处理缓冲），防范任何瞬间跳变；
 * - 滚动保留最近 14 天账本。
 */
export function advanceHardwareStepLedger(
  prev: HardwareStepLedgerState | null,
  reading: HardwareStepReading
): HardwareStepLedgerState {
  const safeRaw = Math.max(0, Math.round(reading.rawCounter));
  const safeBootMs = Math.max(0, Math.round(reading.bootElapsedMs));
  const dateKey = reading.dateKey;
  const nowWallMs =
    typeof reading.wallTimeMs === 'number' && Number.isFinite(reading.wallTimeMs)
      ? reading.wallTimeMs
      : undefined;
  const bootCount =
    typeof reading.bootCount === 'number' && Number.isFinite(reading.bootCount)
      ? reading.bootCount
      : undefined;

  if (!prev) {
    return {
      lastRawCounter: safeRaw,
      lastBootElapsedMs: safeBootMs,
      lastDateKey: dateKey,
      lastWallTimeMs: nowWallMs,
      lastBootCount: bootCount,
      dailyTotals: { [dateKey]: 0 },
    };
  }

  const nextTotals: Record<string, number> = { ...prev.dailyTotals };
  const bootCountChanged =
    bootCount !== undefined && prev.lastBootCount !== undefined && bootCount !== prev.lastBootCount;
  const uptimeReset = safeBootMs < prev.lastBootElapsedMs - 5000;
  const deviceRebooted = bootCountChanged || uptimeReset;
  const dayDiff = daysBetweenDateKeys(prev.lastDateKey, dateKey);

  let nextLastRaw = safeRaw;
  let nextLastBoot = safeBootMs;
  let nextLastWall = nowWallMs ?? prev.lastWallTimeMs;

  if (deviceRebooted) {
    const bootedBeforeToday =
      nowWallMs !== undefined && nowWallMs - safeBootMs < getLocalStartOfDayMs(nowWallMs) - 60_000;
    if (bootedBeforeToday) {
      // 手机在前一日或更早重启且期间未同步：重锚基线，不将多日开机步数灌进今日
      if (!(dateKey in nextTotals)) nextTotals[dateKey] = 0;
    } else {
      const cap = maxPlausibleDelta(safeBootMs);
      const add = Math.min(safeRaw, cap);
      const existing = nextTotals[dateKey] ?? 0;
      nextTotals[dateKey] = Math.min(MAX_DAILY_STEPS, existing + add);
    }
  } else if (safeRaw < prev.lastRawCounter) {
    // 未发生真实重启但读数回退：
    const halResetToZero =
      safeRaw <= 300 && prev.lastRawCounter >= 1000 && safeRaw * 4 < prev.lastRawCounter;
    if (halResetToZero) {
      // 传感器 HAL 崩溃归零：重锚基线，不叠加虚假暴涨
      nextLastRaw = safeRaw;
    } else {
      // 并发监听乱序或传感器抖动：保持高水位单调不降，忽略本帧
      nextLastRaw = prev.lastRawCounter;
      nextLastBoot = Math.max(prev.lastBootElapsedMs, safeBootMs);
      if (nowWallMs !== undefined && prev.lastWallTimeMs !== undefined) {
        nextLastWall = Math.max(prev.lastWallTimeMs, nowWallMs);
      }
    }
  } else if (safeRaw > prev.lastRawCounter) {
    const rawDelta = safeRaw - prev.lastRawCounter;
    if (dayDiff === 0) {
      const elapsedMs =
        nowWallMs !== undefined && prev.lastWallTimeMs !== undefined
          ? Math.max(0, nowWallMs - prev.lastWallTimeMs)
          : Math.max(0, safeBootMs - prev.lastBootElapsedMs);
      const add = Math.min(rawDelta, maxPlausibleDelta(elapsedMs));
      const existing = nextTotals[dateKey] ?? 0;
      nextTotals[dateKey] = Math.min(MAX_DAILY_STEPS, existing + add);
    } else if (dayDiff === 1) {
      // 跨单个午夜（与 Android StepLedger.java 保持严格一致）：
      // - 昨夜 23:30 后已锚定（如 23:55 预锚定闹钟）：今日离线走出的全部合理步数均归入今日（不受 4,000 截断）；
      // - 昨夜 22:00~23:30 锚定：白天累计 4h+ 允许高达 12,000 步归入今日，凌晨短时段仍严守 4,000 步防污染；
      // - 若未提供墙钟时间（兼容旧调用/纯 uptime 测试）：沿用 <= 4,000 归入今日规则。
      const hasWallClock = nowWallMs !== undefined && prev.lastWallTimeMs !== undefined;
      const todayStartMs = nowWallMs !== undefined ? getLocalStartOfDayMs(nowWallMs) : 0;
      const msSinceMidnight = hasWallClock
        ? Math.max(0, nowWallMs - todayStartMs)
        : Math.max(0, safeBootMs - prev.lastBootElapsedMs);
      const msBeforeMidnight =
        hasWallClock && prev.lastWallTimeMs! < todayStartMs
          ? todayStartMs - prev.lastWallTimeMs!
          : Number.POSITIVE_INFINITY;

      const anchoredNearMidnight = hasWallClock && msBeforeMidnight <= NEAR_MIDNIGHT_WINDOW_MS;
      const anchoredLateNight = hasWallClock ? msBeforeMidnight <= LATE_NIGHT_WINDOW_MS : true;
      const directCapSteps = anchoredNearMidnight
        ? MAX_SINGLE_DELTA
        : hasWallClock && msSinceMidnight >= EXTENDED_DAYTIME_MIN_MS
          ? OVERNIGHT_EXTENDED_MAX_STEPS
          : OVERNIGHT_DIRECT_MAX_STEPS;

      if (anchoredLateNight && rawDelta <= directCapSteps) {
        const add = Math.min(rawDelta, maxPlausibleDelta(msSinceMidnight));
        const existing = nextTotals[dateKey] ?? 0;
        nextTotals[dateKey] = Math.min(MAX_DAILY_STEPS, existing + add);

        const remainder = rawDelta - add;
        if (remainder > 0 && prev.lastDateKey && Number.isFinite(msBeforeMidnight)) {
          const histAdd = Math.min(remainder, maxPlausibleDelta(msBeforeMidnight));
          if (histAdd > 0) {
            nextTotals[prev.lastDateKey] = Math.min(
              MAX_DAILY_STEPS,
              (nextTotals[prev.lastDateKey] ?? 0) + histAdd
            );
          }
        }
      } else {
        const anchoredEvening = hasWallClock && msBeforeMidnight <= EVENING_WINDOW_MS;
        const activeYesterdayMs =
          hasWallClock && prev.lastWallTimeMs! < todayStartMs
            ? Math.max(0, todayStartMs - YESTERDAY_SLEEP_BEFORE_MIDNIGHT_MS - prev.lastWallTimeMs!)
            : 0;
        const activeTodayMs = hasWallClock
          ? Math.max(0, nowWallMs! - (todayStartMs + TODAY_WAKE_AFTER_MIDNIGHT_MS))
          : 0;

        if (anchoredEvening && rawDelta <= EVENING_SPLIT_MAX_STEPS && activeTodayMs > 0) {
          const totalActiveMs = activeYesterdayMs + activeTodayMs;
          const estimatedToday =
            totalActiveMs > 0
              ? Math.round(rawDelta * (activeTodayMs / totalActiveMs))
              : rawDelta;
          const add = Math.min(Math.max(0, estimatedToday), maxPlausibleDelta(msSinceMidnight));
          const existing = nextTotals[dateKey] ?? 0;
          nextTotals[dateKey] = Math.min(MAX_DAILY_STEPS, existing + add);

          const histAdd = Math.min(Math.max(0, rawDelta - add), MAX_SINGLE_DELTA);
          if (prev.lastDateKey && histAdd > 0) {
            nextTotals[prev.lastDateKey] = Math.min(
              MAX_DAILY_STEPS,
              (nextTotals[prev.lastDateKey] ?? 0) + histAdd
            );
          }
        } else {
          const histAdd = Math.min(rawDelta, MAX_SINGLE_DELTA);
          if (prev.lastDateKey && histAdd > 0) {
            nextTotals[prev.lastDateKey] = Math.min(
              MAX_DAILY_STEPS,
              (nextTotals[prev.lastDateKey] ?? 0) + histAdd
            );
          }
          if (!(dateKey in nextTotals)) nextTotals[dateKey] = 0;
        }
      }
    } else {
      // 多日离线或系统时间倒拨：重锚基线，绝不把多日历史灌入今日
      if (!(dateKey in nextTotals)) nextTotals[dateKey] = 0;
    }
  }

  // 仅保留最近 MAX_RETAINED_DAYS 天，避免持久化账本无限膨胀
  const sortedDates = Object.keys(nextTotals).sort();
  while (sortedDates.length > MAX_RETAINED_DAYS) {
    const oldest = sortedDates.shift();
    if (oldest) delete nextTotals[oldest];
  }

  return {
    lastRawCounter: nextLastRaw,
    lastBootElapsedMs: nextLastBoot,
    lastDateKey: dateKey,
    lastWallTimeMs: nextLastWall,
    lastBootCount: bootCount ?? prev.lastBootCount,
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
    const cleanNative = Math.max(0, Math.min(MAX_DAILY_STEPS, Math.round(Number(rawSteps) || 0)));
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
