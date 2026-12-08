import type {
  AppState,
  ColorThemeId,
  CountryCode,
  FontStyleId,
  LayoutId,
  UserProfile,
  WaterCupPreset,
} from '../types/health';
import { DEFAULT_MEAL_TEMPLATES } from '../data/foodDatabase';
import { getTodayStr } from '../utils/nutrition';
import { detectModelVisionSupport } from './visionService';
import { clearImeCandidateCache } from './imeFreqStore';
import { resetKeyboardPrefs } from './keyboardPrefs';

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

export const MAX_WATER_CUPS = 6;

export const DEFAULT_WATER_CUPS: WaterCupPreset[] = [
  { id: 'cup-mug-250', name: '随行杯', capacityMl: 250 },
  { id: 'cup-glass-350', name: '玻璃杯', capacityMl: 350 },
  { id: 'cup-thermos-500', name: '保温杯', capacityMl: 500 },
];

/**
 * AI 识图多模态模型默认为空，仅由用户添加 DeepSeek
 */
export const DEFAULT_PROFILE: UserProfile = {
  name: '健康档案',
  countryCode: 'CN',
  customWaterCupMl: 350,
  waterCups: DEFAULT_WATER_CUPS,
  activeWaterCupId: 'cup-glass-350',
  gender: 'male',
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
  };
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
      normalizedBodyMetrics[dateKey] = {
        ...rest,
        date: rest.date || dateKey,
        waterMl: typeof rest.waterMl === 'number' && Number.isFinite(rest.waterMl) ? rest.waterMl : 0,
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

  const rawWaterCups = Array.isArray(parsed.profile?.waterCups)
    ? parsed.profile.waterCups
        .filter(
          (c): c is WaterCupPreset =>
            Boolean(c && typeof c.id === 'string' && typeof c.name === 'string') &&
            typeof c.capacityMl === 'number' &&
            Number.isFinite(c.capacityMl) &&
            c.capacityMl >= 50
        )
        .map((c) => ({
          id: c.id,
          name: c.name.trim().slice(0, 16) || '水杯',
          capacityMl: Math.min(3000, Math.max(50, Math.round(c.capacityMl))),
        }))
        .slice(0, MAX_WATER_CUPS)
    : [];
  const normalizedWaterCups =
    rawWaterCups.length > 0 ? rawWaterCups : DEFAULT_WATER_CUPS.map((c) => ({ ...c }));
  const normalizedActiveCupId =
    typeof parsed.profile?.activeWaterCupId === 'string' &&
    normalizedWaterCups.some((c) => c.id === parsed.profile?.activeWaterCupId)
      ? parsed.profile.activeWaterCupId
      : normalizedWaterCups[0].id;

  return {
    version: 10,
    profile: {
      name: parsed.profile?.name ?? fallback.profile.name,
      countryCode,
      customWaterCupMl: Math.max(50, parsed.profile?.customWaterCupMl ?? 350),
      waterCups: normalizedWaterCups,
      activeWaterCupId: normalizedActiveCupId,
      gender: parsed.profile?.gender === 'female' ? 'female' : 'male',
      age: normalizedAge,
      birthDate: parsed.profile?.birthDate,
      heightCm: normalizedHeightCm,
      weightKg: normalizedWeightKg,
      bodyFatPct: parsed.profile?.bodyFatPct,
      waistCm: parsed.profile?.waistCm,
      healthGoals: parsed.profile?.healthGoals,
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

/**
 * 清空全部本地数据与缓存（含饮食/运动/体征/睡眠/如厕/自定义食品/水杯/AI缓存/模型配置/主题与外观），
 * 全局恢复至出厂默认状态。
 */
export function clearAllAppStorage(): AppState {
  try {
    if (typeof localStorage !== 'undefined') {
      const keysToRemove: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && (k.startsWith('vital_lite_') || k.startsWith('vitallite_'))) {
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
  clearImeCandidateCache();
  resetKeyboardPrefs();
  return createInitialState();
}

export function exportStateAsJson(state: AppState): void {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `health-backup-${getTodayStr()}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
