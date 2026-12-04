import type {
  AppState,
  ColorThemeId,
  CountryCode,
  FontStyleId,
  LayoutId,
  UserProfile,
} from '../types/health';
import { DEFAULT_MEAL_TEMPLATES } from '../data/foodDatabase';
import { getTodayStr } from '../utils/nutrition';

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

/**
 * AI 识图多模态模型默认为空，仅由用户自定义添加
 */
export const DEFAULT_PROFILE: UserProfile = {
  name: '健康档案',
  countryCode: 'CN',
  customWaterCupMl: 350,
  gender: 'male',
  age: 26,
  heightCm: 175,
  weightKg: 68,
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
    version: 7,
    profile: DEFAULT_PROFILE,
    foodLogs: [],
    exerciseLogs: [],
    bodyMetrics: {},
    mealTemplates: DEFAULT_MEAL_TEMPLATES,
    customFoods: [],
  };
}

export function loadAppState(): AppState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createInitialState();
    const parsed = JSON.parse(raw) as Partial<AppState>;
    const fallback = createInitialState();

    const foodLogs = Array.isArray(parsed.foodLogs) ? parsed.foodLogs : [];
    const exerciseLogs = Array.isArray(parsed.exerciseLogs) ? parsed.exerciseLogs : [];
    const shouldClearLegacyDemo =
      (parsed.version ?? 1) < 2 && foodLogs.length === 0 && exerciseLogs.length === 0;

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

    // 升级到 v7：移除此前内置但未填 Key 的默认模型，仅保留用户实际配置/自定义过的模型
    let visionSettings = fallback.profile.visionSettings;
    if (parsed.profile?.visionSettings && Array.isArray(parsed.profile.visionSettings.models)) {
      const keptModels =
        (parsed.version ?? 1) < 7
          ? parsed.profile.visionSettings.models.filter((m) => m.apiKey.trim().length > 0)
          : parsed.profile.visionSettings.models;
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

    return {
      version: 7,
      profile: {
        name: parsed.profile?.name ?? fallback.profile.name,
        countryCode,
        customWaterCupMl: Math.max(50, parsed.profile?.customWaterCupMl ?? 350),
        gender: parsed.profile?.gender === 'female' ? 'female' : 'male',
        age:
          typeof parsed.profile?.age === 'number' && Number.isFinite(parsed.profile.age)
            ? Math.max(1, Math.round(parsed.profile.age))
            : parsed.profile
              ? undefined
              : fallback.profile.age,
        birthDate: parsed.profile?.birthDate,
        heightCm: Math.max(1, parsed.profile?.heightCm ?? fallback.profile.heightCm),
        weightKg: Math.max(1, parsed.profile?.weightKg ?? fallback.profile.weightKg),
        bodyFatPct: parsed.profile?.bodyFatPct,
        waistCm: parsed.profile?.waistCm,
        healthGoals: parsed.profile?.healthGoals,
        visionSettings,
        stepMergeMode: parsed.profile?.stepMergeMode === 'replace' ? 'replace' : 'max',
        wechatAuthorized: Boolean(parsed.profile?.wechatAuthorized),
        wechatAuthUrl: parsed.profile?.wechatAuthUrl,
        layoutId,
        colorThemeId,
        fontStyleId,
      },
      foodLogs,
      exerciseLogs,
      bodyMetrics: shouldClearLegacyDemo
        ? {}
        : parsed.bodyMetrics && typeof parsed.bodyMetrics === 'object'
          ? parsed.bodyMetrics
          : {},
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

export function exportStateAsJson(state: AppState): void {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `health-backup-${getTodayStr()}.json`;
  a.click();
  URL.revokeObjectURL(url);
}
