import type {
  BleScaleProtocolId,
  BleScaleSettings,
  DailyBodyMetric,
  PendingScaleReading,
  ScaleMeasurementEntry,
  ScaleMeasurementSource,
} from '../types/health';

const TIME_RE = /^\d{2}:\d{2}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_PENDING_READINGS = 50;
const PENDING_DEDUPE_WINDOW_MS = 15_000;
const PENDING_DEDUPE_WEIGHT_DELTA_KG = 0.1;

const VALID_PROTOCOLS = new Set<BleScaleProtocolId>([
  'auto',
  'afu_boohee_b1',
  'afu_welland',
  'chipsea_ca',
  'xiaomi_mi',
  'gatt_standard',
]);

export const DEFAULT_BLE_SCALE_SETTINGS: BleScaleSettings = {
  protocolId: 'auto',
};

function isFinitePositiveInRange(v: unknown, min: number, max: number): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
}

export function normalizeScaleLogs(raw: unknown): ScaleMeasurementEntry[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: ScaleMeasurementEntry[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const weightKg = obj.weightKg;
    if (!isFinitePositiveInRange(weightKg, 1, 300)) continue;

    const rawTime = typeof obj.time === 'string' ? obj.time.trim() : '';
    const time = TIME_RE.test(rawTime) ? rawTime : '00:00';
    const recordedAtMs =
      typeof obj.recordedAtMs === 'number' &&
      Number.isFinite(obj.recordedAtMs) &&
      obj.recordedAtMs > 0
        ? Math.round(obj.recordedAtMs)
        : 0;
    const id =
      typeof obj.id === 'string' && obj.id.trim()
        ? obj.id.trim()
        : `scale-${recordedAtMs || i}-${i}`;
    const source: ScaleMeasurementSource = obj.source === 'manual' ? 'manual' : 'ble_scale';

    const entry: ScaleMeasurementEntry = {
      id,
      time,
      recordedAtMs,
      weightKg: Math.round(weightKg * 100) / 100,
      source,
    };

    if (isFinitePositiveInRange(obj.bodyFatPct, 2, 75)) {
      entry.bodyFatPct = Math.round(obj.bodyFatPct * 10) / 10;
    }
    if (isFinitePositiveInRange(obj.bmi, 5, 80)) {
      entry.bmi = Math.round(obj.bmi * 10) / 10;
    }
    if (isFinitePositiveInRange(obj.impedanceOhm, 50, 3000)) {
      entry.impedanceOhm = Math.round(obj.impedanceOhm);
    }
    if (isFinitePositiveInRange(obj.musclePct, 10, 85)) {
      entry.musclePct = Math.round(obj.musclePct * 10) / 10;
    }
    if (isFinitePositiveInRange(obj.waterPct, 20, 85)) {
      entry.waterPct = Math.round(obj.waterPct * 10) / 10;
    }
    if (isFinitePositiveInRange(obj.visceralFat, 1, 50)) {
      entry.visceralFat = Math.round(obj.visceralFat);
    }
    if (typeof obj.deviceName === 'string' && obj.deviceName.trim()) {
      entry.deviceName = obj.deviceName.trim();
    }

    out.push(entry);
  }
  if (out.length === 0) return undefined;
  out.sort((a, b) => a.recordedAtMs - b.recordedAtMs || a.time.localeCompare(b.time));
  return out;
}

export function normalizeBleScaleSettings(raw: unknown): BleScaleSettings {
  if (!raw || typeof raw !== 'object') {
    return {
      protocolId: 'auto',
    };
  }
  const obj = raw as Record<string, unknown>;
  const pairedDeviceId =
    typeof obj.pairedDeviceId === 'string' && obj.pairedDeviceId.trim()
      ? obj.pairedDeviceId.trim()
      : undefined;
  const pairedDeviceName =
    typeof obj.pairedDeviceName === 'string' && obj.pairedDeviceName.trim()
      ? obj.pairedDeviceName.trim()
      : undefined;
  const pairedDeviceBrand =
    typeof obj.pairedDeviceBrand === 'string' && obj.pairedDeviceBrand.trim()
      ? obj.pairedDeviceBrand.trim()
      : undefined;
  const protocolId: BleScaleProtocolId =
    typeof obj.protocolId === 'string' && VALID_PROTOCOLS.has(obj.protocolId as BleScaleProtocolId)
      ? (obj.protocolId as BleScaleProtocolId)
      : 'auto';

  return {
    ...(pairedDeviceId ? { pairedDeviceId } : {}),
    ...(pairedDeviceName ? { pairedDeviceName } : {}),
    ...(pairedDeviceBrand ? { pairedDeviceBrand } : {}),
    protocolId,
  };
}

export function normalizePendingScaleReadings(raw: unknown): PendingScaleReading[] {
  if (!Array.isArray(raw)) return [];
  const seenIds = new Set<string>();
  const out: PendingScaleReading[] = [];
  for (let i = 0; i < raw.length; i++) {
    const item = raw[i];
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    if (!isFinitePositiveInRange(obj.weightKg, 1, 300)) continue;
    const recordedAtMs =
      typeof obj.recordedAtMs === 'number' &&
      Number.isFinite(obj.recordedAtMs) &&
      obj.recordedAtMs > 0
        ? Math.round(obj.recordedAtMs)
        : 0;
    const id =
      typeof obj.id === 'string' && obj.id.trim()
        ? obj.id.trim()
        : `pending-${recordedAtMs || i}-${i}`;
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    const rawDate = typeof obj.date === 'string' ? obj.date.trim() : '';
    const rawTime = typeof obj.time === 'string' ? obj.time.trim() : '';
    const entry: PendingScaleReading = {
      id,
      date: DATE_RE.test(rawDate) ? rawDate : '',
      time: TIME_RE.test(rawTime) ? rawTime : '00:00',
      recordedAtMs,
      weightKg: Math.round(obj.weightKg * 100) / 100,
    };
    if (isFinitePositiveInRange(obj.impedanceOhm, 50, 3000)) {
      entry.impedanceOhm = Math.round(obj.impedanceOhm);
    }
    if (isFinitePositiveInRange(obj.bodyFatPct, 2, 75)) {
      entry.bodyFatPct = Math.round(obj.bodyFatPct * 10) / 10;
    }
    if (typeof obj.deviceName === 'string' && obj.deviceName.trim()) {
      entry.deviceName = obj.deviceName.trim();
    }
    out.push(entry);
  }
  out.sort((a, b) => b.recordedAtMs - a.recordedAtMs || b.time.localeCompare(a.time));
  return out.slice(0, MAX_PENDING_READINGS);
}

export function upsertPendingScaleReading(
  list: PendingScaleReading[],
  item: PendingScaleReading
): PendingScaleReading[] {
  const isDuplicate = list.some(
    (existing) =>
      Math.abs(existing.recordedAtMs - item.recordedAtMs) <= PENDING_DEDUPE_WINDOW_MS &&
      Math.abs(existing.weightKg - item.weightKg) <= PENDING_DEDUPE_WEIGHT_DELTA_KG
  );
  if (isDuplicate) {
    // 若新帧带有阻抗而旧帧没有，则原地补全阻抗与体脂信息
    let updated = false;
    const next = list.map((existing) => {
      if (
        !updated &&
        Math.abs(existing.recordedAtMs - item.recordedAtMs) <= PENDING_DEDUPE_WINDOW_MS &&
        Math.abs(existing.weightKg - item.weightKg) <= PENDING_DEDUPE_WEIGHT_DELTA_KG
      ) {
        if (
          (item.impedanceOhm !== undefined && existing.impedanceOhm === undefined) ||
          (item.bodyFatPct !== undefined && existing.bodyFatPct === undefined)
        ) {
          updated = true;
          return {
            ...existing,
            impedanceOhm: item.impedanceOhm ?? existing.impedanceOhm,
            bodyFatPct: item.bodyFatPct ?? existing.bodyFatPct,
          };
        }
      }
      return existing;
    });
    return updated ? next : list;
  }
  return [item, ...list]
    .sort((a, b) => b.recordedAtMs - a.recordedAtMs || b.time.localeCompare(a.time))
    .slice(0, MAX_PENDING_READINGS);
}

export function removePendingScaleReading(
  list: PendingScaleReading[],
  id: string
): PendingScaleReading[] {
  return list.filter((it) => it.id !== id);
}

export function appendScaleMeasurement(
  metric: DailyBodyMetric,
  entry: ScaleMeasurementEntry
): DailyBodyMetric {
  const nextLogs = [...(metric.scaleLogs ?? []), entry].sort(
    (a, b) => a.recordedAtMs - b.recordedAtMs || a.time.localeCompare(b.time)
  );
  return {
    ...metric,
    scaleLogs: nextLogs,
    weightKg: entry.weightKg,
    ...(entry.bodyFatPct !== undefined ? { bodyFatPct: entry.bodyFatPct } : {}),
  };
}

export function deleteScaleMeasurement(
  metric: DailyBodyMetric,
  entryId: string
): DailyBodyMetric {
  const prevLogs = metric.scaleLogs ?? [];
  const nextLogs = prevLogs.filter((it) => it.id !== entryId);
  if (nextLogs.length === 0) {
    return {
      ...metric,
      scaleLogs: undefined,
      weightKg: undefined,
      bodyFatPct: undefined,
    };
  }
  const sorted = [...nextLogs].sort(
    (a, b) => a.recordedAtMs - b.recordedAtMs || a.time.localeCompare(b.time)
  );
  const latest = sorted[sorted.length - 1];
  const latestWithFat = [...sorted].reverse().find((it) => it.bodyFatPct !== undefined);
  return {
    ...metric,
    scaleLogs: sorted,
    weightKg: latest.weightKg,
    bodyFatPct: latestWithFat?.bodyFatPct,
  };
}

export function isAnomalousWeightDelta(
  newWeightKg: number,
  referenceWeightKg?: number,
  guardKg = 5
): boolean {
  if (
    typeof referenceWeightKg !== 'number' ||
    !Number.isFinite(referenceWeightKg) ||
    referenceWeightKg <= 0
  ) {
    return false;
  }
  const safeGuard = typeof guardKg === 'number' && Number.isFinite(guardKg) && guardKg > 0 ? guardKg : 5;
  return Math.abs(newWeightKg - referenceWeightKg) > safeGuard;
}
