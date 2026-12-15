import type {
  DailyBodyMetric,
  NapKind,
  NapLogEntry,
  PendingSleepSession,
  SleepQuality,
} from '../types/health';
import { parseTimeStrToMinutes } from '../data/countries';
import { calcSleepHoursFromTimes, round1, shiftDateStr } from './nutrition';

const PENDING_SLEEP_MAX_AGE_MS = 36 * 3600_000;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}$/;

/**
 * 临床零星小睡与主睡眠分界线（分钟）：
 * 依据体温节律与《睡眠障碍诊疗手册》标准，未超过 3 小时（≤180 分钟）的单次睡眠均统计在零星小睡中。
 */
export const SPORADIC_NAP_MAX_MIN = 180;
/** 理想小睡时长下限（分钟） */
export const NAP_IDEAL_MIN = 15;
/** 理想小睡时长上限（分钟） */
export const NAP_IDEAL_MAX = 30;
/** 小睡推荐硬上限（分钟）：超过 40 分钟易进入深睡产生睡眠惯性并影响夜间入睡 */
export const NAP_RECOMMENDED_LIMIT_MIN = 40;
/** 日间小睡最佳开始截止时刻：13:00（中午 1 点前体温回落窗口） */
export const NAP_BEST_BEFORE_MIN = 13 * 60;

export type NapAssessmentStatus = '理想' | '适宜' | '偏短' | '偏长' | '偏晚';

export interface NapAssessment {
  status: NapAssessmentStatus;
  tone: 'good' | 'neutral' | 'warn' | 'danger';
  isOver40Min: boolean;
  isLate: boolean;
  kindLabel: '午睡' | '零星小睡';
}

function formatMinutesHm(mins: number): string {
  const norm = ((Math.round(mins) % 1440) + 1440) % 1440;
  const hh = Math.floor(norm / 60);
  const mm = norm % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function inferNapKind(startTime: string): NapKind {
  const m = parseTimeStrToMinutes(startTime);
  if (m !== null && m >= 11 * 60 && m <= 14 * 60 + 30) {
    return 'noon_nap';
  }
  return 'sporadic_nap';
}

export function calcDurationMinutesBetweenTimes(startTime: string, endTime: string): number {
  const s = parseTimeStrToMinutes(startTime);
  const e = parseTimeStrToMinutes(endTime);
  if (s === null || e === null) return 0;
  let diff = e - s;
  if (diff <= 0) diff += 1440;
  return diff;
}

/**
 * 依据日间小睡时长标准（15-30 分钟最佳、不宜超过 40 分钟）与体温节律时段（中午 13:00 前最佳）评估单次小睡。
 */
export function assessNapEntry(
  nap: Pick<NapLogEntry, 'startTime' | 'endTime' | 'durationMin' | 'kind'>
): NapAssessment {
  const startMin = parseTimeStrToMinutes(nap.startTime);
  const duration = Math.max(0, Math.round(nap.durationMin));
  const resolvedKind = nap.kind ?? inferNapKind(nap.startTime);
  const kindLabel = resolvedKind === 'noon_nap' ? '午睡' : '零星小睡';
  const isOver40Min = duration > NAP_RECOMMENDED_LIMIT_MIN;
  const isLate = startMin !== null && startMin >= NAP_BEST_BEFORE_MIN;

  if (isOver40Min) {
    return { status: '偏长', tone: 'danger', isOver40Min, isLate, kindLabel };
  }
  if (isLate) {
    return { status: '偏晚', tone: 'warn', isOver40Min, isLate, kindLabel };
  }
  if (duration >= NAP_IDEAL_MIN && duration <= NAP_IDEAL_MAX) {
    return { status: '理想', tone: 'good', isOver40Min, isLate, kindLabel };
  }
  if (duration > NAP_IDEAL_MAX && duration <= NAP_RECOMMENDED_LIMIT_MIN) {
    return { status: '适宜', tone: 'good', isOver40Min, isLate, kindLabel };
  }
  return { status: '偏短', tone: 'neutral', isOver40Min, isLate, kindLabel };
}

export function normalizeNapLogs(raw: unknown): NapLogEntry[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const valid: NapLogEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const startTime = typeof obj.startTime === 'string' ? obj.startTime.trim() : '';
    const endTime = typeof obj.endTime === 'string' ? obj.endTime.trim() : '';
    if (
      !TIME_RE.test(startTime) ||
      !TIME_RE.test(endTime) ||
      parseTimeStrToMinutes(startTime) === null ||
      parseTimeStrToMinutes(endTime) === null
    ) {
      continue;
    }
    const rawDur =
      typeof obj.durationMin === 'number' && Number.isFinite(obj.durationMin)
        ? Math.round(obj.durationMin)
        : calcDurationMinutesBetweenTimes(startTime, endTime);
    if (rawDur < 1 || rawDur > SPORADIC_NAP_MAX_MIN) continue;
    const id =
      typeof obj.id === 'string' && obj.id.trim()
        ? obj.id.trim()
        : `nap-${startTime}-${endTime}-${valid.length}`;
    const kind: NapKind =
      obj.kind === 'noon_nap' || obj.kind === 'sporadic_nap'
        ? obj.kind
        : inferNapKind(startTime);
    const quality: SleepQuality | undefined =
      obj.quality === '优' ||
      obj.quality === '良' ||
      obj.quality === '一般' ||
      obj.quality === '较差'
        ? obj.quality
        : undefined;
    valid.push({
      id,
      startTime,
      endTime,
      durationMin: rawDur,
      kind,
      ...(quality ? { quality } : {}),
    });
  }
  valid.sort((a, b) => a.startTime.localeCompare(b.startTime));
  return valid;
}

export function summarizeDayNaps(napLogs?: NapLogEntry[]): {
  count: number;
  totalMin: number;
  hasOver40Min: boolean;
  hasLateNap: boolean;
} {
  const list = napLogs ?? [];
  let totalMin = 0;
  let hasOver40Min = false;
  let hasLateNap = false;
  for (const n of list) {
    totalMin += Math.max(0, Math.round(n.durationMin));
    const a = assessNapEntry(n);
    if (a.isOver40Min) hasOver40Min = true;
    if (a.isLate) hasLateNap = true;
  }
  return { count: list.length, totalMin, hasOver40Min, hasLateNap };
}

/**
 * 快捷构造一条午睡/零星小睡记录（例如刚醒来一键点击 15/20/30/40 分钟）。
 */
export function buildQuickNapByDuration(params: {
  endTime: string;
  durationMin: number;
  quality?: SleepQuality;
  id?: string;
}): NapLogEntry {
  const clamped = Math.max(1, Math.min(SPORADIC_NAP_MAX_MIN, Math.round(params.durationMin)));
  const endMin = parseTimeStrToMinutes(params.endTime) ?? 13 * 60;
  const startMin = (endMin - clamped + 1440) % 1440;
  const startTime = formatMinutesHm(startMin);
  const endTime = formatMinutesHm(endMin);
  return {
    id: params.id ?? `nap-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    startTime,
    endTime,
    durationMin: clamped,
    kind: inferNapKind(startTime),
    ...(params.quality ? { quality: params.quality } : {}),
  };
}

export function appendNapLogEntry(
  metric: DailyBodyMetric,
  entry: NapLogEntry
): DailyBodyMetric {
  const next = [...(metric.napLogs ?? []), entry].sort((a, b) =>
    a.startTime.localeCompare(b.startTime)
  );
  return { ...metric, napLogs: next };
}

export function deleteNapLogEntry(
  metric: DailyBodyMetric,
  napId: string
): DailyBodyMetric {
  const next = (metric.napLogs ?? []).filter((n) => n.id !== napId);
  return { ...metric, napLogs: next };
}

export function normalizePendingSleep(raw: unknown): PendingSleepSession | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const bedDate = typeof obj.bedDate === 'string' ? obj.bedDate.trim() : '';
  const bedTime = typeof obj.bedTime === 'string' ? obj.bedTime.trim() : '';
  if (!DATE_RE.test(bedDate) || !TIME_RE.test(bedTime) || parseTimeStrToMinutes(bedTime) === null) {
    return null;
  }
  const kind: 'main' | 'nap' | undefined =
    obj.kind === 'nap' ? 'nap' : obj.kind === 'main' ? 'main' : undefined;
  const recordedAtMs =
    typeof obj.recordedAtMs === 'number' && Number.isFinite(obj.recordedAtMs) && obj.recordedAtMs > 0
      ? obj.recordedAtMs
      : undefined;
  return { bedDate, bedTime, ...(kind ? { kind } : {}), recordedAtMs };
}

/**
 * 判断进行中的入睡/小睡会话在指定日期（起床日）是否有效：
 * - 允许同日入睡同日醒（凌晨夜睡或日间午睡/小睡）及昨晚入睡今晨醒；
 * - 超过 36 小时未点起床自动失效。
 */
export function isPendingSleepActiveForDate(
  pending: PendingSleepSession | null | undefined,
  targetDate: string,
  nowMs?: number
): boolean {
  if (!pending) return false;
  if (!DATE_RE.test(pending.bedDate) || parseTimeStrToMinutes(pending.bedTime) === null) {
    return false;
  }
  if (
    typeof nowMs === 'number' &&
    typeof pending.recordedAtMs === 'number' &&
    nowMs - pending.recordedAtMs > PENDING_SLEEP_MAX_AGE_MS
  ) {
    return false;
  }
  return targetDate === pending.bedDate || targetDate === shiftDateStr(pending.bedDate, 1);
}

/**
 * 计算从入睡会话（含跨日日期）到当前/起床时刻的真实睡眠时长（分钟）。
 */
export function calcSleepMinutesAcrossDates(
  bedDate: string,
  bedTime: string,
  wakeDate: string,
  wakeTime: string
): number {
  const bedMin = parseTimeStrToMinutes(bedTime);
  const wakeMin = parseTimeStrToMinutes(wakeTime);
  if (bedMin === null || wakeMin === null) return 0;

  if (wakeDate === bedDate) {
    const diff = wakeMin - bedMin;
    if (diff >= 0) return diff;
    return Math.round(calcSleepHoursFromTimes(bedTime, wakeTime) * 60);
  }
  if (wakeDate === shiftDateStr(bedDate, 1)) {
    const diff = 1440 - bedMin + wakeMin;
    if (diff > 0 && diff <= 24 * 60) {
      return diff;
    }
  }
  return Math.round(calcSleepHoursFromTimes(bedTime, wakeTime) * 60);
}

export function calcSleepHoursAcrossDates(
  bedDate: string,
  bedTime: string,
  wakeDate: string,
  wakeTime: string
): number {
  return round1(calcSleepMinutesAcrossDates(bedDate, bedTime, wakeDate, wakeTime) / 60);
}

/**
 * 为入睡时间生成简短日期前缀（「昨晚」或「今日」），清晰表达睡眠归属起床日。
 */
export function getSleepBedDayPrefix(
  bedTime: string,
  wakeTime: string,
  wakeDate: string,
  pendingBedDate?: string
): '昨晚' | '今日' {
  if (pendingBedDate) {
    return pendingBedDate < wakeDate ? '昨晚' : '今日';
  }
  const bedMin = parseTimeStrToMinutes(bedTime);
  const wakeMin = parseTimeStrToMinutes(wakeTime);
  if (bedMin !== null && wakeMin !== null && bedMin > wakeMin) {
    return '昨晚';
  }
  return '今日';
}

export interface CompleteSleepSessionParams {
  pending: PendingSleepSession;
  wakeDate: string;
  wakeTime: string;
  quality: SleepQuality;
  awakenings: number;
  existingMetric?: DailyBodyMetric;
}

export interface CompletedSleepSessionResult {
  targetDate: string;
  /** 'nap': 未超过 3 小时（≤180 分钟）归入当日零星小睡；'main': 超过 3 小时归入当日主睡眠 */
  classifiedAs: 'main' | 'nap';
  durationMin: number;
  napEntry?: NapLogEntry;
  updatedMetric: DailyBodyMetric;
}

/**
 * 完成「先记入睡/小睡 -> 再记起床」会话：
 * - 单次未超过 3 小时（1-180 分钟）自动归入当日 napLogs（零星小睡），不覆盖当日夜间主睡眠与起床锚点；
 * - 单次超过 3 小时（>180 分钟）归入当日主睡眠（sleepBedTime/sleepWakeTime/sleepHours）。
 */
export function completePendingSleepSession(
  params: CompleteSleepSessionParams
): CompletedSleepSessionResult {
  const { pending, wakeDate, wakeTime, quality, awakenings, existingMetric } = params;
  const durationMin = Math.max(
    0,
    calcSleepMinutesAcrossDates(pending.bedDate, pending.bedTime, wakeDate, wakeTime)
  );
  const base: DailyBodyMetric = existingMetric ?? { date: wakeDate, waterMl: 0 };

  if (durationMin > 0 && durationMin <= SPORADIC_NAP_MAX_MIN) {
    const napEntry: NapLogEntry = {
      id: `nap-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      startTime: pending.bedTime,
      endTime: wakeTime,
      durationMin,
      kind: inferNapKind(pending.bedTime),
      quality,
    };
    return {
      targetDate: wakeDate,
      classifiedAs: 'nap',
      durationMin,
      napEntry,
      updatedMetric: appendNapLogEntry(base, napEntry),
    };
  }

  const hours = round1(durationMin / 60);
  return {
    targetDate: wakeDate,
    classifiedAs: 'main',
    durationMin,
    updatedMetric: {
      ...base,
      date: wakeDate,
      sleepBedTime: pending.bedTime,
      sleepWakeTime: wakeTime,
      sleepHours: hours > 0 ? hours : undefined,
      sleepQuality: hours > 0 ? quality : undefined,
      sleepAwakenings: Math.max(0, Math.round(awakenings)),
    },
  };
}

export interface TopSleepPillState {
  action: 'complete_pending' | 'start_main' | 'open_modal';
  label: string;
  tone: 'active' | 'bedtime' | 'recorded' | 'idle';
  isNapActive?: boolean;
}

/**
 * 顶部情境睡眠胶囊状态机（全 9 套布局共用）：
 * - 进行态最高优先：直接展示「起床 / 结束小睡」1 步完成入口；
 * - 睡前窗口（≥21:30 或 00:00–03:59 且今日尚未记主睡眠）：展示 1 步「入睡」入口；
 * - 其余时段：展示当日已记汇总（如 7.5h / 小睡20分）或午间「午睡/小睡」/「记睡眠」入口。
 */
export function resolveTopSleepPillState(params: {
  isToday: boolean;
  selectedDate: string;
  clockDateStr: string;
  clockTimeStr: string;
  minutesOfDay: number;
  dayMetric: Pick<DailyBodyMetric, 'sleepHours' | 'napLogs'>;
  pendingSleep?: PendingSleepSession | null;
  nowMs?: number;
}): TopSleepPillState {
  const {
    isToday,
    selectedDate,
    clockDateStr,
    clockTimeStr,
    minutesOfDay,
    dayMetric,
    pendingSleep,
    nowMs,
  } = params;
  const napSum = summarizeDayNaps(dayMetric.napLogs);

  if (!isToday) {
    if (dayMetric.sleepHours) {
      return {
        action: 'open_modal',
        label:
          napSum.count > 0
            ? `${dayMetric.sleepHours}h·小睡${napSum.totalMin}分`
            : `${dayMetric.sleepHours}h`,
        tone: 'recorded',
      };
    }
    if (napSum.count > 0) {
      return {
        action: 'open_modal',
        label: `小睡${napSum.totalMin}分`,
        tone: 'recorded',
      };
    }
    return { action: 'open_modal', label: '补记睡眠', tone: 'idle' };
  }

  if (pendingSleep && isPendingSleepActiveForDate(pendingSleep, selectedDate, nowMs)) {
    const elapsedMin = Math.max(
      0,
      calcSleepMinutesAcrossDates(pendingSleep.bedDate, pendingSleep.bedTime, clockDateStr, clockTimeStr)
    );
    if (pendingSleep.kind === 'nap') {
      const durText =
        elapsedMin > 0 && elapsedMin <= SPORADIC_NAP_MAX_MIN
          ? `${elapsedMin}分`
          : pendingSleep.bedTime;
      return {
        action: 'complete_pending',
        label: `小睡 ${durText} · 结束`,
        tone: 'active',
        isNapActive: true,
      };
    }
    const durText = elapsedMin >= 60 ? `${round1(elapsedMin / 60)}h` : pendingSleep.bedTime;
    return {
      action: 'complete_pending',
      label: `已睡 ${durText} · 起床`,
      tone: 'active',
      isNapActive: false,
    };
  }

  const isBedtimeWindow =
    minutesOfDay >= 21 * 60 + 30 || (minutesOfDay < 4 * 60 && !dayMetric.sleepHours);
  if (isBedtimeWindow) {
    return { action: 'start_main', label: '入睡', tone: 'bedtime' };
  }

  if (dayMetric.sleepHours) {
    return {
      action: 'open_modal',
      label:
        napSum.count > 0
          ? `${dayMetric.sleepHours}h·小睡${napSum.totalMin}分`
          : `${dayMetric.sleepHours}h`,
      tone: 'recorded',
    };
  }

  if (napSum.count > 0) {
    return {
      action: 'open_modal',
      label: `小睡${napSum.totalMin}分`,
      tone: 'recorded',
    };
  }

  if (minutesOfDay >= 11 * 60 && minutesOfDay <= 14 * 60 + 30) {
    return { action: 'open_modal', label: '午睡/小睡', tone: 'idle' };
  }

  return { action: 'open_modal', label: '记睡眠', tone: 'idle' };
}
