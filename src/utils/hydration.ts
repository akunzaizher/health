import type {
  DailyBodyMetric,
  NutritionPer100g,
  WaterDrinkCategory,
  WaterLogEntry,
  WaterLogSource,
  WaterTemperature,
} from '../types/health';

export const WATER_TEMPERATURE_OPTIONS: ReadonlyArray<{
  id: WaterTemperature;
  label: string;
}> = [
  { id: 'iced', label: '冰水' },
  { id: 'cold', label: '冷水' },
  { id: 'room', label: '室温' },
  { id: 'warm', label: '温水' },
  { id: 'hot', label: '热水' },
];

export const WATER_TEMPERATURE_LABEL_MAP: Record<WaterTemperature, string> = {
  iced: '冰水',
  cold: '冷水',
  room: '室温',
  warm: '温水',
  hot: '热水',
};

export function getWaterTemperatureLabel(temp?: WaterTemperature): string {
  return WATER_TEMPERATURE_LABEL_MAP[temp ?? 'room'] ?? '室温';
}

const VALID_WATER_TEMPERATURES: ReadonlySet<WaterTemperature> = new Set([
  'iced',
  'cold',
  'room',
  'warm',
  'hot',
]);

const VALID_DRINK_CATEGORIES: ReadonlySet<WaterDrinkCategory> = new Set([
  'plain_water',
  'tea',
  'coffee',
  'dairy_plant',
  'juice',
  'soda_sports',
  'alcohol_other',
]);

function finiteNonNegative(raw: unknown, max: number): number | undefined {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) return undefined;
  return Math.min(max, Math.round(raw * 10) / 10);
}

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
    const drinkCategory =
      typeof obj.drinkCategory === 'string' &&
      VALID_DRINK_CATEGORIES.has(obj.drinkCategory as WaterDrinkCategory)
        ? (obj.drinkCategory as WaterDrinkCategory)
        : undefined;
    const drinkName =
      typeof obj.drinkName === 'string' && obj.drinkName.trim().length > 0
        ? obj.drinkName.trim().slice(0, 48)
        : undefined;
    const drinkBrand =
      typeof obj.drinkBrand === 'string' && obj.drinkBrand.trim().length > 0
        ? obj.drinkBrand.trim().slice(0, 24)
        : undefined;
    const drinkFoodId =
      typeof obj.drinkFoodId === 'string' && obj.drinkFoodId.trim().length > 0
        ? obj.drinkFoodId.trim().slice(0, 64)
        : undefined;
    const temperature =
      typeof obj.temperature === 'string' &&
      VALID_WATER_TEMPERATURES.has(obj.temperature as WaterTemperature)
        ? (obj.temperature as WaterTemperature)
        : 'room';
    const calories = finiteNonNegative(obj.calories, 5000);
    const protein = finiteNonNegative(obj.protein, 500);
    const carbs = finiteNonNegative(obj.carbs, 500);
    const fat = finiteNonNegative(obj.fat, 500);
    const sugar = finiteNonNegative(obj.sugar, 500);
    const sodiumMg =
      typeof obj.sodiumMg === 'number' && Number.isFinite(obj.sodiumMg) && obj.sodiumMg >= 0
        ? Math.min(20000, Math.round(obj.sodiumMg))
        : undefined;
    const linkedFoodLogId =
      typeof obj.linkedFoodLogId === 'string' && obj.linkedFoodLogId.trim().length > 0
        ? obj.linkedFoodLogId.trim().slice(0, 80)
        : undefined;

    cleaned.push({
      id,
      time,
      ml,
      cupName,
      source,
      ...(drinkCategory ? { drinkCategory } : {}),
      ...(drinkName ? { drinkName } : {}),
      ...(drinkBrand ? { drinkBrand } : {}),
      ...(drinkFoodId ? { drinkFoodId } : {}),
      temperature,
      ...(calories !== undefined ? { calories } : {}),
      ...(protein !== undefined ? { protein } : {}),
      ...(carbs !== undefined ? { carbs } : {}),
      ...(fat !== undefined ? { fat } : {}),
      ...(sugar !== undefined ? { sugar } : {}),
      ...(sodiumMg !== undefined ? { sodiumMg } : {}),
      ...(linkedFoodLogId ? { linkedFoodLogId } : {}),
    });
  }
  return cleaned.length > 0 ? sortWaterLogsChronological(cleaned) : undefined;
}

export interface AddWaterEntryInput {
  id?: string;
  ml: number;
  time: string;
  cupName?: string;
  source?: WaterLogSource;
  drinkCategory?: WaterDrinkCategory;
  drinkName?: string;
  drinkBrand?: string;
  drinkFoodId?: string;
  temperature?: WaterTemperature;
  calories?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  sugar?: number;
  sodiumMg?: number;
  linkedFoodLogId?: string;
  per100g?: NutritionPer100g;
  isSnackDrink?: boolean;
}

export function appendWaterLogEntry(
  metric: DailyBodyMetric,
  input: AddWaterEntryInput
): { metric: DailyBodyMetric; entry: WaterLogEntry | null } {
  const safeMl = Math.min(5000, Math.max(0, Math.round(input.ml)));
  if (safeMl <= 0) {
    return { metric, entry: null };
  }
  const safeTemp: WaterTemperature =
    input.temperature && VALID_WATER_TEMPERATURES.has(input.temperature)
      ? input.temperature
      : 'room';
  const entry: WaterLogEntry = {
    id:
      input.id && input.id.trim().length > 0
        ? input.id.trim()
        : `water-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    time: normalizeWaterTime(input.time),
    ml: safeMl,
    cupName: input.cupName?.trim().slice(0, 24) || undefined,
    source: input.source,
    ...(input.drinkCategory ? { drinkCategory: input.drinkCategory } : {}),
    ...(input.drinkName?.trim() ? { drinkName: input.drinkName.trim().slice(0, 48) } : {}),
    ...(input.drinkBrand?.trim() ? { drinkBrand: input.drinkBrand.trim().slice(0, 24) } : {}),
    ...(input.drinkFoodId?.trim() ? { drinkFoodId: input.drinkFoodId.trim().slice(0, 64) } : {}),
    temperature: safeTemp,
    ...(finiteNonNegative(input.calories, 5000) !== undefined
      ? { calories: finiteNonNegative(input.calories, 5000) }
      : {}),
    ...(finiteNonNegative(input.protein, 500) !== undefined
      ? { protein: finiteNonNegative(input.protein, 500) }
      : {}),
    ...(finiteNonNegative(input.carbs, 500) !== undefined
      ? { carbs: finiteNonNegative(input.carbs, 500) }
      : {}),
    ...(finiteNonNegative(input.fat, 500) !== undefined
      ? { fat: finiteNonNegative(input.fat, 500) }
      : {}),
    ...(finiteNonNegative(input.sugar, 500) !== undefined
      ? { sugar: finiteNonNegative(input.sugar, 500) }
      : {}),
    ...(typeof input.sodiumMg === 'number' && Number.isFinite(input.sodiumMg) && input.sodiumMg >= 0
      ? { sodiumMg: Math.min(20000, Math.round(input.sodiumMg)) }
      : {}),
    ...(input.linkedFoodLogId?.trim()
      ? { linkedFoodLogId: input.linkedFoodLogId.trim().slice(0, 80) }
      : {}),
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
