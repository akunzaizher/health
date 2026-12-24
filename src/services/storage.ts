import type {
  AppState,
  ColorThemeId,
  CountryCode,
  FontStyleId,
  LayoutId,
  StepLocationSettings,
  UserProfile,
  WaterCupPreset,
} from '../types/health';
import { DEFAULT_MEAL_TEMPLATES } from '../data/foodDatabase';
import { getTodayStr } from '../utils/nutrition';
import { detectModelVisionSupport } from './visionService';
import {
  exportImeCandidateCache,
  importImeCandidateCache,
} from './imeFreqStore';
import { getKeyboardPrefs, setKeyboardPrefs } from './keyboardPrefs';
import { clearStandardVerifierCaches } from './standardVerifierService';
import { normalizeWaterLogs } from '../utils/hydration';
import { normalizeNapLogs, normalizePendingSleep } from '../utils/sleepTracking';
import { normalizeUrineLogs, summarizeUrineLogs } from '../utils/toiletHealth';
import {
  DEFAULT_BLE_SCALE_SETTINGS,
  normalizeBleScaleSettings,
  normalizePendingScaleReadings,
  normalizeScaleLogs,
} from '../utils/scaleLogs';
import { clearAllFoodPhotos } from './foodPhotoStore';
import { AI_DAILY_SYNC_EVENT } from './aiDailyScheduler';

const STORAGE_KEY = 'vital_lite_health_v1';

const VALID_COUNTRIES = new Set<CountryCode>(['CN', 'US', 'GB', 'JP', 'KR']);
const VALID_LAYOUTS = new Set<LayoutId>([
  'aura_ring',
  'sand_bento',
  'side_rail',
  'top_deck',
  'mocha_ledger',
  'carbon_focus',
  'horizon_split',
  'card_stack',
  'zen_list',
]);
const VALID_THEMES = new Set<ColorThemeId>([
  'pure_alabaster',
  'warm_sand',
  'morning_mist',
  'oat_latte',
  'sakura_paper',
  'celadon_jade',
  'lavender_silk',
  'washi_ivory',
  'apple_graphite',
  'midnight_ink',
  'velvet_espresso',
  'slate_aurora',
]);
const VALID_FONTS = new Set<FontStyleId>([
  'system',
  'clean_sans',
  'song_serif',
  'kai_book',
  'rounded_soft',
  'tech_mono',
]);

export const MAX_WATER_CUPS = 3;

export const PRESET_WATER_CUPS: WaterCupPreset[] = [
  { id: 'cup-shot-50', name: '小饮杯', capacityMl: 50 },
  { id: 'cup-tea-100', name: '茶杯', capacityMl: 100 },
  { id: 'cup-paper-180', name: '纸杯', capacityMl: 180 },
  { id: 'cup-glass-250', name: '玻璃杯', capacityMl: 250 },
  { id: 'cup-meal-300', name: '餐杯', capacityMl: 300 },
  { id: 'cup-mug-350', name: '马克杯', capacityMl: 350 },
  { id: 'cup-coffee-400', name: '咖啡杯', capacityMl: 400 },
  { id: 'cup-tumbler-450', name: '随行杯', capacityMl: 450 },
  { id: 'cup-thermos-500', name: '保温杯', capacityMl: 500 },
  { id: 'cup-bottle-550', name: '矿泉水瓶', capacityMl: 550 },
  { id: 'cup-straw-600', name: '吸管杯', capacityMl: 600 },
  { id: 'cup-sport-750', name: '运动水壶', capacityMl: 750 },
  { id: 'cup-kettle-1000', name: '大水壶', capacityMl: 1000 },
  { id: 'cup-pitcher-1500', name: '凉水壶', capacityMl: 1500 },
  { id: 'cup-jug-2000', name: '吨吨桶', capacityMl: 2000 },
];

export function findWaterVesselByMl(ml: number, toleranceMl = 0): WaterCupPreset | undefined {
  let best: WaterCupPreset | undefined;
  let bestDiff = Infinity;
  for (const cup of PRESET_WATER_CUPS) {
    const diff = Math.abs(cup.capacityMl - ml);
    if (diff <= toleranceMl && diff < bestDiff) {
      best = cup;
      bestDiff = diff;
    }
  }
  return best;
}

const LEGACY_CUP_ID_ALIAS: Record<string, string> = {
  'cup-jug-1000': 'cup-jug-2000',
};

const PRESET_WATER_CUP_MAP = new Map<string, WaterCupPreset>(
  PRESET_WATER_CUPS.map((cup) => [cup.id, cup])
);

const DEFAULT_WATER_CUP_IDS = ['cup-glass-250', 'cup-mug-350', 'cup-thermos-500'] as const;

export const DEFAULT_WATER_CUPS: WaterCupPreset[] = DEFAULT_WATER_CUP_IDS.map((id) => ({
  ...PRESET_WATER_CUP_MAP.get(id)!,
}));

export function normalizeFavoriteWaterCups(raw: unknown): WaterCupPreset[] {
  const pickedIds: string[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const rawId =
        item && typeof item === 'object' && typeof (item as { id?: unknown }).id === 'string'
          ? (item as { id: string }).id
          : '';
      const id = LEGACY_CUP_ID_ALIAS[rawId] ?? rawId;
      if (id && PRESET_WATER_CUP_MAP.has(id) && !pickedIds.includes(id)) {
        pickedIds.push(id);
        if (pickedIds.length >= MAX_WATER_CUPS) break;
      }
    }
  }
  for (const fallbackId of DEFAULT_WATER_CUP_IDS) {
    if (pickedIds.length >= MAX_WATER_CUPS) break;
    if (!pickedIds.includes(fallbackId)) {
      pickedIds.push(fallbackId);
    }
  }
  const pickedSet = new Set(pickedIds);
  return PRESET_WATER_CUPS.filter((cup) => pickedSet.has(cup.id)).map((cup) => ({ ...cup }));
}

export const DEFAULT_STEP_LOCATION_SETTINGS: StepLocationSettings = {
  enabled: true,
};

export function normalizeStepLocationSettings(raw: unknown): StepLocationSettings {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_STEP_LOCATION_SETTINGS };
  }
  const obj = raw as Record<string, unknown>;
  const calibratedStrideM =
    typeof obj.calibratedStrideM === 'number' &&
    Number.isFinite(obj.calibratedStrideM) &&
    obj.calibratedStrideM >= 0.42 &&
    obj.calibratedStrideM <= 1.35
      ? Math.round(obj.calibratedStrideM * 1000) / 1000
      : undefined;
  const calibrationSamples =
    typeof obj.calibrationSamples === 'number' &&
    Number.isFinite(obj.calibrationSamples) &&
    obj.calibrationSamples >= 0
      ? Math.floor(obj.calibrationSamples)
      : undefined;
  const lastCalibratedAtMs =
    typeof obj.lastCalibratedAtMs === 'number' &&
    Number.isFinite(obj.lastCalibratedAtMs) &&
    obj.lastCalibratedAtMs > 0
      ? Math.round(obj.lastCalibratedAtMs)
      : undefined;

  return {
    enabled: true,
    ...(calibratedStrideM !== undefined ? { calibratedStrideM } : {}),
    ...(calibrationSamples !== undefined ? { calibrationSamples } : {}),
    ...(lastCalibratedAtMs !== undefined ? { lastCalibratedAtMs } : {}),
  };
}

/**
 * AI 识图多模态模型默认为空，仅由用户添加 DeepSeek
 */
export const DEFAULT_PROFILE: UserProfile = {
  name: '健康档案',
  countryCode: 'CN',
  customWaterCupMl: 350,
  quickWaterStepMl: 250,
  waterCups: DEFAULT_WATER_CUPS,
  activeWaterCupId: 'cup-mug-350',
  gender: 'male',
  bleScaleSettings: {
    ...DEFAULT_BLE_SCALE_SETTINGS,
  },
  stepLocationSettings: { ...DEFAULT_STEP_LOCATION_SETTINGS },
  visionSettings: {
    activeModelId: '',
    models: [],
    enableOpenFoodFacts: true,
  },
  layoutId: 'aura_ring',
  colorThemeId: 'pure_alabaster',
  fontStyleId: 'system',
};

export function createInitialState(): AppState {
  return {
    version: 10,
    profile: {
      ...DEFAULT_PROFILE,
      waterCups: DEFAULT_WATER_CUPS.map((c) => ({ ...c })),
      bleScaleSettings: {
        ...DEFAULT_BLE_SCALE_SETTINGS,
      },
      stepLocationSettings: { ...DEFAULT_STEP_LOCATION_SETTINGS },
      visionSettings: {
        ...DEFAULT_PROFILE.visionSettings,
        models: [],
      },
    },
    foodLogs: [],
    exerciseLogs: [],
    bodyMetrics: {},
    mealTemplates: DEFAULT_MEAL_TEMPLATES.map((tpl) => ({
      ...tpl,
      items: tpl.items.map((it) => ({ ...it, per100g: { ...it.per100g } })),
    })),
    customFoods: [],
    favoriteFoodIds: [],
    favoriteBrands: [],
    pendingSleep: null,
    pendingScaleReadings: [],
  };
}

function normalizeUniqueStringList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

export function normalizeAppState(parsed: Partial<AppState>): AppState {
  const fallback = createInitialState();
  const parsedVersion = parsed.version ?? 1;

  const foodLogs = Array.isArray(parsed.foodLogs) ? parsed.foodLogs : [];
  const exerciseLogs = Array.isArray(parsed.exerciseLogs) ? parsed.exerciseLogs : [];
  const shouldClearLegacyDemo =
    parsedVersion < 2 && foodLogs.length === 0 && exerciseLogs.length === 0;

  const rawCountry = parsed.profile?.countryCode as CountryCode | undefined;
  const countryCode: CountryCode =
    rawCountry && VALID_COUNTRIES.has(rawCountry) ? rawCountry : 'CN';

  const rawLayout = parsed.profile?.layoutId as LayoutId | undefined;
  const layoutId: LayoutId = rawLayout && VALID_LAYOUTS.has(rawLayout) ? rawLayout : 'aura_ring';

  const rawTheme = parsed.profile?.colorThemeId as ColorThemeId | undefined;
  const colorThemeId: ColorThemeId =
    rawTheme && VALID_THEMES.has(rawTheme) ? rawTheme : 'pure_alabaster';

  const rawFont = parsed.profile?.fontStyleId as FontStyleId | undefined;
  const fontStyleId: FontStyleId = rawFont && VALID_FONTS.has(rawFont) ? rawFont : 'system';

  // 升级到 v7：移除此前内置但未填 Key 的默认模型；升级到 v9：按最新多模态规则修正旧版本误判
  let visionSettings = fallback.profile.visionSettings;
  if (parsed.profile?.visionSettings && Array.isArray(parsed.profile.visionSettings.models)) {
    const rawModels =
      parsedVersion < 7
        ? parsed.profile.visionSettings.models.filter((m) => m.apiKey.trim().length > 0)
        : parsed.profile.visionSettings.models;
    const keptModels =
      parsedVersion < 9
        ? rawModels.map((m) => ({
            ...m,
            supportsVision: detectModelVisionSupport(m).supportsVision,
          }))
        : rawModels;
    const rawActiveId = parsed.profile?.visionSettings?.activeModelId;
    const activeStillExists =
      typeof rawActiveId === 'string' &&
      rawActiveId.length > 0 &&
      keptModels.some((m) => m.id === rawActiveId);
    visionSettings = {
      activeModelId: activeStillExists ? rawActiveId : '',
      models: keptModels,
      enableOpenFoodFacts: parsed.profile.visionSettings.enableOpenFoodFacts ?? true,
    };
  }

  const normalizedBodyMetrics: AppState['bodyMetrics'] = {};
  if (!shouldClearLegacyDemo && parsed.bodyMetrics && typeof parsed.bodyMetrics === 'object') {
    for (const [dateKey, rawMetric] of Object.entries(parsed.bodyMetrics)) {
      if (!rawMetric || typeof rawMetric !== 'object') continue;
      const legacy = rawMetric as AppState['bodyMetrics'][string] & {
        wechatSteps?: number;
        stepsSource?: string;
      };
      const { wechatSteps: _legacyWechatSteps, ...rest } = legacy;
      void _legacyWechatSteps;
      const mergedSteps = Math.max(
        typeof rest.steps === 'number' && Number.isFinite(rest.steps) ? Math.round(rest.steps) : 0,
        typeof rest.sensorSteps === 'number' && Number.isFinite(rest.sensorSteps)
          ? Math.round(rest.sensorSteps)
          : 0
      );
      const hasSteps =
        mergedSteps > 0 ||
        typeof rest.steps === 'number' ||
        typeof rest.sensorSteps === 'number';
      const normalizedWaterLogs = normalizeWaterLogs(rest.waterLogs);
      const normalizedNapLogs = normalizeNapLogs(rest.napLogs);
      const normalizedScaleLogs = normalizeScaleLogs(rest.scaleLogs);
      const normalizedUrineLogs = normalizeUrineLogs(rest.urineLogs);
      const urineSummary = normalizedUrineLogs ? summarizeUrineLogs(normalizedUrineLogs) : null;
      normalizedBodyMetrics[dateKey] = {
        ...rest,
        date: rest.date || dateKey,
        waterMl: typeof rest.waterMl === 'number' && Number.isFinite(rest.waterMl) ? rest.waterMl : 0,
        ...(normalizedWaterLogs ? { waterLogs: normalizedWaterLogs } : { waterLogs: undefined }),
        ...(normalizedNapLogs ? { napLogs: normalizedNapLogs } : { napLogs: undefined }),
        ...(normalizedScaleLogs ? { scaleLogs: normalizedScaleLogs } : { scaleLogs: undefined }),
        ...(normalizedUrineLogs && urineSummary
          ? {
              urineLogs: normalizedUrineLogs,
              urinationCount: urineSummary.urinationCount,
              urineColorLevel: urineSummary.urineColorLevel,
              urineSymptoms: urineSummary.urineSymptoms,
            }
          : { urineLogs: undefined }),
        ...(hasSteps
          ? {
              steps: mergedSteps,
              sensorSteps: mergedSteps,
              stepsSource: rest.stepsSource === 'manual' ? 'manual' : 'sensor',
            }
          : {
              stepsSource: undefined,
            }),
      };
    }
  }

  // 升级到 v10：将旧版本未修改过的内置默认基线（26岁/175cm/68kg 且无出生日期/体脂/腰围）迁移为空值状态
  const isUntouchedLegacyBaseline =
    parsedVersion < 10 &&
    parsed.profile?.age === 26 &&
    parsed.profile?.heightCm === 175 &&
    parsed.profile?.weightKg === 68 &&
    !parsed.profile?.birthDate &&
    parsed.profile?.bodyFatPct === undefined &&
    parsed.profile?.waistCm === undefined;

  const normalizedAge =
    !isUntouchedLegacyBaseline &&
    typeof parsed.profile?.age === 'number' &&
    Number.isFinite(parsed.profile.age) &&
    parsed.profile.age >= 1
      ? Math.max(1, Math.round(parsed.profile.age))
      : undefined;

  const normalizedHeightCm =
    !isUntouchedLegacyBaseline &&
    typeof parsed.profile?.heightCm === 'number' &&
    Number.isFinite(parsed.profile.heightCm) &&
    parsed.profile.heightCm > 0
      ? Math.max(1, parsed.profile.heightCm)
      : undefined;

  const normalizedWeightKg =
    !isUntouchedLegacyBaseline &&
    typeof parsed.profile?.weightKg === 'number' &&
    Number.isFinite(parsed.profile.weightKg) &&
    parsed.profile.weightKg > 0
      ? Math.max(1, parsed.profile.weightKg)
      : undefined;

  const normalizedWaterCups = normalizeFavoriteWaterCups(parsed.profile?.waterCups);
  const rawActiveId =
    typeof parsed.profile?.activeWaterCupId === 'string'
      ? (LEGACY_CUP_ID_ALIAS[parsed.profile.activeWaterCupId] ?? parsed.profile.activeWaterCupId)
      : '';
  const normalizedActiveCup =
    (rawActiveId ? normalizedWaterCups.find((c) => c.id === rawActiveId) : undefined) ??
    normalizedWaterCups.find((c) => c.id === 'cup-mug-350') ??
    normalizedWaterCups[0];

  const normalizedBleScaleSettings = normalizeBleScaleSettings(parsed.profile?.bleScaleSettings);
  const normalizedPendingScaleReadings = normalizePendingScaleReadings(
    parsed.pendingScaleReadings
  );

  const rawQuickStep = parsed.profile?.quickWaterStepMl;
  const normalizedQuickWaterStepMl =
    typeof rawQuickStep === 'number' && Number.isFinite(rawQuickStep) && rawQuickStep >= 10
      ? Math.min(2000, Math.max(10, Math.round(rawQuickStep)))
      : 250;

  return {
    version: 10,
    profile: {
      name: parsed.profile?.name ?? fallback.profile.name,
      countryCode,
      customWaterCupMl: normalizedActiveCup.capacityMl,
      quickWaterStepMl: normalizedQuickWaterStepMl,
      waterCups: normalizedWaterCups,
      activeWaterCupId: normalizedActiveCup.id,
      gender: parsed.profile?.gender === 'female' ? 'female' : 'male',
      age: normalizedAge,
      birthDate: parsed.profile?.birthDate,
      heightCm: normalizedHeightCm,
      weightKg: normalizedWeightKg,
      bodyFatPct: parsed.profile?.bodyFatPct,
      waistCm: parsed.profile?.waistCm,
      healthGoals: parsed.profile?.healthGoals,
      bleScaleSettings: normalizedBleScaleSettings,
      stepLocationSettings: normalizeStepLocationSettings(parsed.profile?.stepLocationSettings),
      visionSettings,
      layoutId,
      colorThemeId,
      fontStyleId,
    },
    foodLogs,
    exerciseLogs,
    bodyMetrics: normalizedBodyMetrics,
    mealTemplates:
      Array.isArray(parsed.mealTemplates) && parsed.mealTemplates.length > 0
        ? parsed.mealTemplates
        : fallback.mealTemplates,
    customFoods: Array.isArray(parsed.customFoods)
      ? parsed.customFoods.map((cf) => ({
          ...cf,
          mealScopes:
            Array.isArray(cf.mealScopes) && cf.mealScopes.length > 0
              ? cf.mealScopes
              : cf.isSnack
                ? ['snack']
                : ['breakfast', 'lunch', 'dinner', 'late_night'],
        }))
      : [],
    favoriteFoodIds: normalizeUniqueStringList(parsed.favoriteFoodIds),
    favoriteBrands: normalizeUniqueStringList(parsed.favoriteBrands),
    pendingSleep: normalizePendingSleep(parsed.pendingSleep),
    pendingScaleReadings: normalizedPendingScaleReadings,
  };
}

export function loadAppState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw) as Partial<AppState>;
    return normalizeAppState(parsed);
  } catch {
    return createInitialState();
  }
}

export function saveAppState(state: AppState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    console.error('Failed to persist state:', err);
  }
}

export interface BackupExtraPrefs {
  keyboardScale?: number;
  imeFreq?: Record<string, { count: number; lastUsed: number }>;
  trendPrefs?: {
    bodyPeriod?: 7 | 14 | 30;
    energySpan?: 7 | 14;
    sleepView?: 'rhythm' | 'duration';
  };
}

const TREND_BODY_PERIOD_KEY = 'vitallite_body_trend_period_v1';
const TREND_ENERGY_SPAN_KEY = 'vitallite_energy_trend_span_v1';
const TREND_SLEEP_VIEW_KEY = 'vitallite_sleep_trend_view_v1';

const PRESERVED_LOCAL_KEYS = new Set<string>([
  'vital_lite_ime_freq_v1',
  'vital_lite_keyboard_prefs_v2',
  'vital_lite_keyboard_prefs_v1',
]);

/**
 * 清空健康记录与个人档案及 AI 核验/运动/如厕缓存，
 * 保留本地输入法词频缓存、键盘尺寸、界面架构、配色方案、文字风格、多模型 AI 配置与蓝牙体脂秤绑定。
 */
export function clearAllAppStorage(currentState?: AppState): AppState {
  const prev = currentState ?? loadAppState();
  try {
    if (typeof localStorage !== 'undefined') {
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (
          k &&
          !PRESERVED_LOCAL_KEYS.has(k) &&
          (k.startsWith('vital_lite_') || k.startsWith('vitallite_'))
        ) {
          keysToRemove.push(k);
        }
      }
      for (const k of keysToRemove) {
        localStorage.removeItem(k);
      }
      localStorage.removeItem(STORAGE_KEY);
    }
  } catch {
    // 忽略受限存储环境错误
  }
  clearStandardVerifierCaches();
  void clearAllFoodPhotos();

  const fresh = createInitialState();
  fresh.profile.layoutId = prev.profile.layoutId;
  fresh.profile.colorThemeId = prev.profile.colorThemeId;
  fresh.profile.fontStyleId = prev.profile.fontStyleId;
  fresh.profile.visionSettings = {
    ...prev.profile.visionSettings,
    models: (prev.profile.visionSettings?.models ?? []).map((m) => ({ ...m })),
  };
  fresh.profile.bleScaleSettings = {
    ...(prev.profile.bleScaleSettings ?? DEFAULT_BLE_SCALE_SETTINGS),
  };
  saveAppState(fresh);
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new Event(AI_DAILY_SYNC_EVENT));
  }
  return fresh;
}

export function buildFullBackupPayload(state: AppState): AppState & { extraPrefs: BackupExtraPrefs } {
  const trendPrefs: NonNullable<BackupExtraPrefs['trendPrefs']> = {};
  try {
    if (typeof localStorage !== 'undefined') {
      const bp = localStorage.getItem(TREND_BODY_PERIOD_KEY);
      if (bp === '7' || bp === '14' || bp === '30') {
        trendPrefs.bodyPeriod = Number(bp) as 7 | 14 | 30;
      }
      const es = localStorage.getItem(TREND_ENERGY_SPAN_KEY);
      if (es === '7' || es === '14') {
        trendPrefs.energySpan = Number(es) as 7 | 14;
      }
      const sv = localStorage.getItem(TREND_SLEEP_VIEW_KEY);
      if (sv === 'rhythm' || sv === 'duration') {
        trendPrefs.sleepView = sv;
      }
    }
  } catch {
    // 忽略受限存储环境错误
  }

  return {
    ...state,
    extraPrefs: {
      keyboardScale: getKeyboardPrefs().keyboardScale,
      imeFreq: exportImeCandidateCache(),
      ...(Object.keys(trendPrefs).length > 0 ? { trendPrefs } : {}),
    },
  };
}

export function restoreExtraPrefsFromBackup(parsed: unknown): void {
  if (!parsed || typeof parsed !== 'object') return;
  const extra = (parsed as { extraPrefs?: unknown }).extraPrefs;
  if (!extra || typeof extra !== 'object') return;
  const obj = extra as BackupExtraPrefs;
  if (typeof obj.keyboardScale === 'number' && Number.isFinite(obj.keyboardScale)) {
    setKeyboardPrefs({ keyboardScale: obj.keyboardScale });
  }
  if (obj.imeFreq !== undefined) {
    importImeCandidateCache(obj.imeFreq);
  }
  if (obj.trendPrefs && typeof obj.trendPrefs === 'object') {
    try {
      if (typeof localStorage !== 'undefined') {
        const { bodyPeriod, energySpan, sleepView } = obj.trendPrefs;
        if (bodyPeriod === 7 || bodyPeriod === 14 || bodyPeriod === 30) {
          localStorage.setItem(TREND_BODY_PERIOD_KEY, String(bodyPeriod));
        }
        if (energySpan === 7 || energySpan === 14) {
          localStorage.setItem(TREND_ENERGY_SPAN_KEY, String(energySpan));
        }
        if (sleepView === 'rhythm' || sleepView === 'duration') {
          localStorage.setItem(TREND_SLEEP_VIEW_KEY, sleepView);
        }
      }
    } catch {
      // 忽略受限存储环境错误
    }
  }
}

export function exportStateAsJson(state: AppState): void {
  const payload = buildFullBackupPayload(state);
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `health-backup-${getTodayStr()}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
