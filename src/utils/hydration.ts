import type { DailyBodyMetric, WaterLogEntry, WaterLogSource } from '../types/health';

const TIME_RE = /^(\d{1,2}):(\d{1,2})$/;

export function normalizeWaterTime(raw?: string, fallback = '08:00'): string {
  const m = typeof raw === 'string' ? raw.trim().match(TIME_RE) : null;
  if (!m) return fallback;
  const hh = Math.min(23, Math.max(0, Number(m[1])));
  const mm = Math.min(59, Math.max(0, Number(m[2])));
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function timeToMinutes(timeStr: string): number {
  const [h, m] = normalizeWaterTime(timeStr).split(':').map(Number);
  return h * 60 + m;
}

export function sortWaterLogsChronological(logs: WaterLogEntry[]): WaterLogEntry[] {
  return logs
    .map((entry, idx) => ({ entry, idx }))
    .sort((a, b) => {
      const diff = timeToMinutes(a.entry.time) - timeToMinutes(b.entry.time);
      return diff !== 0 ? diff : a.idx - b.idx;
    })
    .map((x) => x.entry);
}

export function normalizeWaterLogs(raw: unknown): WaterLogEntry[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const validSources: WaterLogSource[] = ['cup', 'half_cup', 'custom', 'photo', 'quick'];
  const cleaned: WaterLogEntry[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Partial<WaterLogEntry>;
    const ml =
      typeof obj.ml === 'number' && Number.isFinite(obj.ml)
        ? Math.min(5000, Math.max(0, Math.round(obj.ml)))
        : 0;
    if (ml <= 0) continue;
    const id =
      typeof obj.id === 'string' && obj.id.trim().length > 0
        ? obj.id.trim()
        : `water-migrated-${i}`;
    const time = normalizeWaterTime(obj.time);
    const cupName =
      typeof obj.cupName === 'string' && obj.cupName.trim().length > 0
        ? obj.cupName.trim().slice(0, 24)
        : undefined;
    const source =
      typeof obj.source === 'string' && validSources.includes(obj.source as WaterLogSource)
        ? (obj.source as WaterLogSource)
        : undefined;
    cleaned.push({ id, time, ml, cupName, source });
  }
  return cleaned.length > 0 ? sortWaterLogsChronological(cleaned) : undefined;
}

export interface AddWaterEntryInput {
  id?: string;
  ml: number;
  time: string;
  cupName?: string;
  source?: WaterLogSource;
}

export function appendWaterLogEntry(
  metric: DailyBodyMetric,
  input: AddWaterEntryInput
): { metric: DailyBodyMetric; entry: WaterLogEntry | null } {
  const safeMl = Math.min(5000, Math.max(0, Math.round(input.ml)));
  if (safeMl <= 0) {
    return { metric, entry: null };
  }
  const entry: WaterLogEntry = {
    id:
      input.id && input.id.trim().length > 0
        ? input.id.trim()
        : `water-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    time: normalizeWaterTime(input.time),
    ml: safeMl,
    cupName: input.cupName?.trim().slice(0, 24) || undefined,
    source: input.source,
  };
  const nextLogs = sortWaterLogsChronological([...(metric.waterLogs ?? []), entry]);
  const nextWaterMl = Math.max(0, (metric.waterMl || 0) + safeMl);
  return {
    metric: {
      ...metric,
      waterMl: nextWaterMl,
      waterLogs: nextLogs,
    },
    entry,
  };
}

export function subtractWaterMl(metric: DailyBodyMetric, deltaMl: number): DailyBodyMetric {
  const removeMl = Math.max(0, Math.round(deltaMl));
  if (removeMl <= 0) return metric;
  const nextWaterMl = Math.max(0, (metric.waterMl || 0) - removeMl);
  const existingLogs = metric.waterLogs ?? [];
  if (existingLogs.length === 0) {
    return { ...metric, waterMl: nextWaterMl };
  }
  if (nextWaterMl === 0) {
    return { ...metric, waterMl: 0, waterLogs: [] };
  }

  let remaining = removeMl;
  const nextLogs = [...existingLogs];
  for (let i = nextLogs.length - 1; i >= 0 && remaining > 0; i--) {
    const cur = nextLogs[i];
    if (cur.ml <= remaining) {
      remaining -= cur.ml;
      nextLogs.splice(i, 1);
    } else {
      nextLogs[i] = { ...cur, ml: cur.ml - remaining };
      remaining = 0;
    }
  }

  return {
    ...metric,
    waterMl: nextWaterMl,
    waterLogs: nextLogs,
  };
}

export function deleteWaterLogEntry(metric: DailyBodyMetric, entryId: string): DailyBodyMetric {
  const existingLogs = metric.waterLogs ?? [];
  const target = existingLogs.find((item) => item.id === entryId);
  if (!target) return metric;
  const nextLogs = existingLogs.filter((item) => item.id !== entryId);
  const nextWaterMl = Math.max(0, (metric.waterMl || 0) - target.ml);
  return {
    ...metric,
    waterMl: nextWaterMl,
    waterLogs: nextLogs,
  };
}

export function updateWaterLogTime(
  metric: DailyBodyMetric,
  entryId: string,
  nextTime: string
): DailyBodyMetric {
  const existingLogs = metric.waterLogs ?? [];
  if (!existingLogs.some((item) => item.id === entryId)) return metric;
  const safeTime = normalizeWaterTime(nextTime);
  const nextLogs = sortWaterLogsChronological(
    existingLogs.map((item) => (item.id === entryId ? { ...item, time: safeTime } : item))
  );
  return {
    ...metric,
    waterLogs: nextLogs,
  };
}

export function resetDayWater(metric: DailyBodyMetric): DailyBodyMetric {
  return {
    ...metric,
    waterMl: 0,
    waterLogs: [],
  };
}
