import type {
  BleScaleProtocolId,
  BleScaleRecordMode,
  BleScaleSettings,
  DailyBodyMetric,
  ScaleMeasurementEntry,
  ScaleMeasurementSource,
} from '../types/health';

const TIME_RE = /^\d{2}:\d{2}$/;
const VALID_PROTOCOLS = new Set<BleScaleProtocolId>([
  'auto',
  'afu_welland',
  'chipsea_ca',
  'gatt_standard',
]);

export const DEFAULT_BLE_SCALE_SETTINGS: BleScaleSettings = {
  protocolId: 'auto',
  autoListen: true,
  recordMode: 'confirm',
  anomalyGuardKg: 5,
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
    return { ...DEFAULT_BLE_SCALE_SETTINGS };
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
  const protocolId: BleScaleProtocolId =
    typeof obj.protocolId === 'string' && VALID_PROTOCOLS.has(obj.protocolId as BleScaleProtocolId)
      ? (obj.protocolId as BleScaleProtocolId)
      : 'auto';
  const recordMode: BleScaleRecordMode = obj.recordMode === 'auto' ? 'auto' : 'confirm';
  const anomalyGuardKg = isFinitePositiveInRange(obj.anomalyGuardKg, 1, 30)
    ? Math.round(obj.anomalyGuardKg * 10) / 10
    : 5;

  return {
    ...(pairedDeviceId ? { pairedDeviceId } : {}),
    ...(pairedDeviceName ? { pairedDeviceName } : {}),
    protocolId,
    autoListen: typeof obj.autoListen === 'boolean' ? obj.autoListen : true,
    recordMode,
    anomalyGuardKg,
  };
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
