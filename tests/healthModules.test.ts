import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';
import {
  BARCODE_BUCKET_COUNT,
  FOOD_SHARD_COUNT,
  ensureCatalogManifest,
  isOfficialChineseBrandName,
  loadAllShardedFoods,
  mergeCatalogDirectory,
  mergeCoreAndShardBrandFoods,
} from '../src/services/foodCatalogLoader';
import {
  INITIAL_FLUID_SPRING_STATE,
  computePostureAttenuatedTilt,
  stepFluidSpring,
} from '../src/services/fluidMotionEngine';
import { resolveKeyVibrationMs } from '../src/services/hapticFeedback';
import {
  calculateDynamicMetabolicEstimate,
  calculateRecommendedServing,
  getEffectiveTargets,
} from '../src/utils/nutrition';
import {
  formatFoodSingleServing,
  formatServingRecommendationView,
  resolveServingUnit,
} from '../src/utils/servingCopy';
import { ModalBackStackController } from '../src/utils/modalBackStack';
import { installBackdropGhostClickShield } from '../src/utils/touchTracking';
import { shouldCommitSwipeRightBack } from '../src/utils/useSwipeRightBack';
import {
  BACKDROP_TAP_MAX_MOVE_PX,
  computeSheetDragOffset,
  computeSheetExitDurationMs,
  getSheetDismissLineOffset,
  hasCrossedDismissLine,
  isValidBackdropTap,
  shouldCommitPullDownClose,
} from '../src/utils/sheetGestureMath';
import {
  computePagerSnapDurationMs,
  resolveSwipePageTarget,
} from '../src/utils/swipePagerMath';
import {
  getCanonicalInfiniteScrollTop,
  getInfiniteWheelCopyCount,
  recenterInfiniteScrollTop,
  resolveInfiniteWheelIndex,
} from '../src/utils/infiniteWheelMath';
import {
  getEffectiveKeyboardScaleFactor,
  getEffectiveKeyScaleFactor,
} from '../src/services/keyboardPrefs';
import {
  FAVORITE_INDEX_KEY,
  FOOD_INDEX_KEYS,
  buildFavoriteIndexedList,
  getIndexKeyFromClientY,
  resolveJumpIndexKey,
} from '../src/utils/foodLibraryIndex';
import {
  assessToiletAndDietHealth,
  bristolToStoolForm,
  detectClinicalRedFlags,
  resolveBowelBristol,
  summarizeUrineLogs,
} from '../src/utils/toiletHealth';
import {
  analyzeWaterPhoto,
  lookupFoodByBarcode,
  searchFoodNutritionWithAI,
} from '../src/services/visionService';
import {
  BUILTIN_FOOD_DB,
  FOOD_LIBRARY_CATEGORIES,
  FOOD_LIBRARY_SECTIONS,
  FOOD_SUB_CATEGORIES,
  GI_BADGE_META,
  compareFoodNamesByPinyin,
  fuzzySearchFoods,
  getDynamicMealSuggestions,
  getFoodLibraryCategory,
  getFoodLibrarySection,
  getFoodPoolForMeal,
  getFoodSubCategory,
  groupFoodsByBrand,
  isFoodItemSnack,
  normalizeFoodLibraryCategory,
  normalizeFoodSubCategory,
  resolveBrandEntityKind,
  resolveFoodBrand,
  stripBrandPrefixFromName,
} from '../src/data/foodDatabase';
import { DEFAULT_PROFILE } from '../src/services/storage';
import { COLOR_THEMES, FONT_STYLES, UI_LAYOUTS } from '../src/config/uiSchemes';
import {
  COUNTRY_STANDARDS,
  getCountryMealCarbBudgets,
  getCountryStandard,
  getMealEntryContextTag,
  isBreakfastBrunchCoveringLunch,
  resolveEffectiveSleepSchedule,
  resolveMealTypeForTimeStr,
  resolveSmartMealClassification,
} from '../src/data/countries';
import type { DailyBodyMetric, UserProfile, VisionApiSettings } from '../src/types/health';

test('calculateDynamicMetabolicEstimate uses Katch-McArdle with bodyFatPct and Mifflin-St Jeor without bodyFatPct', () => {
  // Empty baseline -> null (falls back to national table)
  assert.equal(calculateDynamicMetabolicEstimate(DEFAULT_PROFILE), null);

  // Height + weight only -> Mifflin-St Jeor
  const mifflin = calculateDynamicMetabolicEstimate({
    gender: 'male',
    age: 28,
    heightCm: 175,
    weightKg: 70,
  });
  assert.ok(mifflin !== null);
  assert.equal(mifflin.formula, 'mifflin_st_jeor');
  // 10*70 + 6.25*175 - 5*28 + 5 = 1658.75 -> 1659
  assert.equal(mifflin.bmrKcal, 1659);
  assert.equal(mifflin.waterMl, 2250);

  // With bodyFatPct -> Katch-McArdle
  const katch = calculateDynamicMetabolicEstimate({
    gender: 'male',
    age: 28,
    heightCm: 175,
    weightKg: 70,
    bodyFatPct: 15,
  });
  assert.ok(katch !== null);
  assert.equal(katch.formula, 'katch_mcardle');
  // lean = 59.5kg -> 370 + 21.6 * 59.5 = 1655.2 -> 1655
  assert.equal(katch.bmrKcal, 1655);

  const profile: UserProfile = {
    ...DEFAULT_PROFILE,
    age: 28,
    heightCm: 175,
    weightKg: 70,
    bodyFatPct: 15,
  };
  const targets = getEffectiveTargets(profile);
  assert.equal(targets.calories, katch.tdeeKcal);
  assert.equal(targets.waterMl, Math.max(1700, katch.waterMl));
});

test('analyzeWaterPhoto computes exact capacity * fillRatio when a cup preset is selected', async () => {
  const prevFetch = globalThis.fetch;
  let sentPrompt = '';

  const settings: VisionApiSettings = {
    activeModelId: 'm-ds',
    enableOpenFoodFacts: false,
    models: [
      {
        id: 'm-ds',
        name: 'DeepSeek',
        provider: 'openai_compatible',
        endpoint: 'https://api.deepseek.com',
        model: 'deepseek-flash',
        apiKey: 'sk-test',
        supportsVision: true,
      },
    ],
  };

  try {
    globalThis.fetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as {
        messages: Array<{ content: Array<{ text?: string }> }>;
      };
      sentPrompt = body.messages[1].content[0].text ?? '';
      return new Response(
        JSON.stringify({ choices: [{ message: { content: '{"c":"保温杯","p":0.6,"m":280}' } }] }),
        { status: 200 }
      );
    }) as typeof fetch;

    const res = await analyzeWaterPhoto('data:image/jpeg;base64,AA==', settings, {
      name: '保温杯',
      capacityMl: 500,
    });
    assert.ok(sentPrompt.includes('cap=500'));
    assert.equal(res.fillRatio, 0.6);
    assert.equal(res.cupCapacityMl, 500);
    assert.equal(res.estimatedMl, 300); // 500 * 0.6 = 300ml (overrides rough visual guess 280ml)
  } finally {
    globalThis.fetch = prevFetch;
  }
});

test('lookupFoodByBarcode resolves L1 local barcode at 0 network calls and L2 Open Food Facts at 0 tokens', async () => {
  const prevFetch = globalThis.fetch;
  let networkCalls = 0;

  try {
    globalThis.fetch = (async () => {
      networkCalls++;
      return new Response(
        JSON.stringify({
          status: 1,
          product: {
            code: '6901234567890',
            product_name_zh: '无糖乌龙茶',
            brands: '三得利',
            serving_quantity: 500,
            nutriments: {
              'energy-kcal_100g': 2,
              proteins_100g: 0,
              carbohydrates_100g: 0.4,
              fat_100g: 0,
              sodium_100g: 0.015,
            },
          },
        }),
        { status: 200 }
      );
    }) as typeof fetch;

    // L1 hit -> 0 network calls
    const l1 = await lookupFoodByBarcode('6900001111222', [
      {
        id: 'cf-1',
        name: '本地蛋白棒',
        barcode: '6900001111222',
        category: '包装零食',
        mealScopes: ['snack'],
        per100g: { kcal: 380, protein: 30, carbs: 35, fat: 12 },
        defaultServingG: 50,
        isSnack: true,
      },
    ]);
    assert.equal(l1?.name, '本地蛋白棒');
    assert.equal(networkCalls, 0);

    // L2 hit -> 1 free Open Food Facts call
    const l2 = await lookupFoodByBarcode('6901234567890', []);
    assert.equal(l2?.name, '无糖乌龙茶');
    assert.equal(l2?.barcode, '6901234567890');
    assert.equal(l2?.per100g.sodiumMg, 15);
    assert.equal(networkCalls, 1);
  } finally {
    globalThis.fetch = prevFetch;
  }
});

test('Bristol 1-7 scale, 1-8 urine color, and hardcoded clinical red flags catch hematuria, 3-day Bristol 7, and weight plunge', () => {
  assert.equal(bristolToStoolForm(1), 'hard_lumps');
  assert.equal(bristolToStoolForm(4), 'ideal_smooth');
  assert.equal(bristolToStoolForm(7), 'watery');
  assert.equal(resolveBowelBristol({ form: 'watery' }), 7);
  assert.equal(resolveBowelBristol({ form: 'ideal_smooth', bristolType: 3 }), 3);

  // 1. Consecutive 3-day Bristol 7 watery stool + hematuria + 7d weight plunge >= 5%
  const metrics: Record<string, DailyBodyMetric> = {
    '2026-12-03': { date: '2026-12-03', waterMl: 1500, weightKg: 70.0 },
    '2026-12-06': {
      date: '2026-12-06',
      waterMl: 1200,
      bowelLogs: [{ id: 'b1', time: '09:00', form: 'watery', bristolType: 7, color: 'normal_brown' }],
    },
    '2026-12-07': {
      date: '2026-12-07',
      waterMl: 1200,
      bowelLogs: [{ id: 'b2', time: '10:00', form: 'watery', bristolType: 7, color: 'normal_brown' }],
    },
    '2026-12-08': {
      date: '2026-12-08',
      waterMl: 800,
      weightKg: 65.5, // -4.5kg = -6.4% in 5 days
      urineColorLevel: 7,
      urineSymptoms: ['hematuria'],
      bowelLogs: [{ id: 'b3', time: '08:30', form: 'watery', bristolType: 7, color: 'normal_brown' }],
    },
  };

  const report = detectClinicalRedFlags({
    selectedDate: '2026-12-08',
    bodyMetrics: metrics,
  });
  assert.equal(report.hasRedFlag, true);
  assert.ok(report.reasons.some((r) => r.includes('连续 3 天')));
  assert.ok(report.reasons.some((r) => r.includes('血尿')));
  assert.ok(report.reasons.some((r) => r.includes('尿液色卡达 7 级')));
  assert.ok(report.reasons.some((r) => r.includes('体重短期骤变')));

  const assessment = assessToiletAndDietHealth({
    countryCode: 'CN',
    gender: 'male',
    age: 28,
    selectedDate: '2026-12-08',
    bodyMetrics: metrics,
    dayFoods: [],
    prevDayFoods: [],
  });
  assert.equal(assessment.level, 'medical');
  assert.equal(assessment.title, '建议尽快线下就医');

  // 单次排尿明细汇总与非末条高危红旗拦截校验
  const urineSummary = summarizeUrineLogs([
    { id: 'u1', time: '08:00', colorLevel: 7, symptoms: ['dysuria'] },
    { id: 'u2', time: '12:30', colorLevel: 2 },
  ]);
  assert.equal(urineSummary.urinationCount, 2);
  assert.equal(urineSummary.urineColorLevel, 2);
  assert.deepEqual(urineSummary.urineSymptoms, ['dysuria']);
  const urineLogRedFlag = detectClinicalRedFlags({
    selectedDate: '2026-12-09',
    bodyMetrics: {
      '2026-12-09': {
        date: '2026-12-09',
        waterMl: 600,
        urineLogs: [
          { id: 'u1', time: '08:00', colorLevel: 7, symptoms: ['dysuria'] },
          { id: 'u2', time: '12:30', colorLevel: 2 },
        ],
      },
    },
  });
  assert.equal(urineLogRedFlag.hasRedFlag, true);
  assert.ok(urineLogRedFlag.reasons.some((r) => r.includes('排尿疼痛')));
  assert.ok(urineLogRedFlag.reasons.some((r) => r.includes('7 级')));
});

test('L2 front-loaded food funnel serves Open Food Facts at 0 DeepSeek tokens and falls back to L3 on miss', async () => {
  const prevFetch = globalThis.fetch;
  const prevStorage = (globalThis as Record<string, unknown>).localStorage;
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, String(v)),
      removeItem: (k: string) => store.delete(k),
    },
    configurable: true,
  });

  const settings: VisionApiSettings = {
    activeModelId: 'm-ds',
    enableOpenFoodFacts: true,
    models: [
      {
        id: 'm-ds',
        name: 'DeepSeek',
        provider: 'openai_compatible',
        endpoint: 'https://api.deepseek.com',
        model: 'deepseek-flash',
        apiKey: 'sk-test',
        supportsVision: true,
      },
    ],
  };

  let deepseekCalls = 0;
  let offCalls = 0;

  try {
    globalThis.fetch = (async (url: RequestInfo | URL) => {
      const u = String(url);
      if (u.includes('openfoodfacts.org')) {
        offCalls++;
        if (u.includes('Nutella')) {
          return new Response(
            JSON.stringify({
              products: [
                {
                  code: '3017620422003',
                  product_name: 'Nutella Hazelnut Spread',
                  brands: 'Ferrero',
                  serving_quantity: 15,
                  nutriments: {
                    'energy-kcal_100g': 539,
                    proteins_100g: 6.3,
                    carbohydrates_100g: 57.5,
                    fat_100g: 30.9,
                    sodium_100g: 0.042,
                  },
                },
              ],
            }),
            { status: 200 }
          );
        }
        return new Response(JSON.stringify({ products: [] }), { status: 200 });
      }
      if (u.includes('api.nal.usda.gov')) {
        return new Response(JSON.stringify({ foods: [] }), { status: 200 });
      }
      deepseekCalls++;
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content:
                  '{"r":[{"n":"地方特色手工凉糕","b":"","cat":"零食","gi":"h","k":145,"p":1.8,"c":34,"f":0.2,"na":12,"g":150,"hg":100}]}',
              },
            },
          ],
        }),
        { status: 200 }
      );
    }) as typeof fetch;

    // 1. L2 relevant hit -> 0 DeepSeek calls!
    const l2Hit = await searchFoodNutritionWithAI('Nutella', 'snack', settings);
    assert.equal(l2Hit.length, 1);
    assert.equal(l2Hit[0].origin, '全球库');
    assert.equal(l2Hit[0].per100g.kcal, 539);
    assert.equal(offCalls, 1);
    assert.equal(deepseekCalls, 0);

    // 2. L2 miss -> falls back smoothly to L3 DeepSeek
    const l3Hit = await searchFoodNutritionWithAI('手工凉糕', 'snack', settings);
    assert.equal(l3Hit.length, 1);
    assert.equal(l3Hit[0].name, '地方特色手工凉糕');
    assert.ok(deepseekCalls >= 1);
  } finally {
    globalThis.fetch = prevFetch;
    Object.defineProperty(globalThis, 'localStorage', { value: prevStorage, configurable: true });
  }
});

test('consolidated 5-category food library has 30000+ sharded items, slimmed core, zero cross-brand bundles, distinct store vs brand icons, and unified 4-meal snack search with snack tagging', async () => {
  assert.ok(
    BUILTIN_FOOD_DB.length >= 1800 && BUILTIN_FOOD_DB.length <= 2500,
    `expected slimmed core BUILTIN_FOOD_DB (1800..2500), got ${BUILTIN_FOOD_DB.length}`
  );
  const shardedFoods = await loadAllShardedFoods();
  const fullCatalog = mergeCoreAndShardBrandFoods(BUILTIN_FOOD_DB, shardedFoods);
  assert.ok(
    fullCatalog.length >= 30000,
    `expected >= 30000 total sharded foods, got ${fullCatalog.length}`
  );

  const ids = new Set<string>();
  const names = new Set<string>();
  for (const item of fullCatalog) {
    assert.equal(ids.has(item.id), false, `duplicate food id detected: ${item.id}`);
    ids.add(item.id);
    const normName = item.name.trim().toLowerCase();
    assert.equal(names.has(normName), false, `duplicate food name detected: ${item.name} (${item.id})`);
    names.add(normName);
    assert.ok(
      /[\u4e00-\u9fff]/.test(item.name),
      `food name must be translated to Chinese: ${item.name} (${item.id})`
    );
    assert.equal(
      /[\u3040-\u30ff\uac00-\ud7af]/.test(item.name),
      false,
      `food name must not leave untranslated Japanese/Korean script: ${item.name} (${item.id})`
    );
    assert.ok(item.per100g.kcal >= 0 && item.defaultServingG > 0);
  }

  // Zero legacy cross-brand mega-bundles remain (e.g. ungrouped 冰淇淋/雪糕 mixing 梦龙/哈根达斯/八喜/伊利)
  for (const legacyId of [
    'snack-icecream',
    'snack-instant-noodles',
    'snack-unsweet-tea',
    'snack-milk-tea',
    'snack-latte',
    'snack-biscuits',
    'snack-seeds-peanuts',
    'snack-energy-sports',
    'snack-beer-rio',
  ]) {
    assert.equal(
      ids.has(legacyId),
      false,
      `cross-brand legacy bundle ${legacyId} must be split into individual brands`
    );
  }

  // Ice cream brand-level searchability
  const magnumHits = fuzzySearchFoods('梦龙', BUILTIN_FOOD_DB);
  assert.ok(magnumHits.length >= 6, `expected >= 6 Magnum SKUs, got ${magnumHits.length}`);
  const hdHits = fuzzySearchFoods('哈根达斯', BUILTIN_FOOD_DB);
  assert.ok(hdHits.length >= 7, `expected >= 7 Haagen-Dazs SKUs, got ${hdHits.length}`);
  const cornettoHits = fuzzySearchFoods('可爱多', BUILTIN_FOOD_DB);
  assert.ok(cornettoHits.length >= 4, `expected >= 4 Cornetto SKUs, got ${cornettoHits.length}`);

  // All 4 active meals (早餐/午餐/晚餐/宵夜) can search snacks & ice creams, while snacks are clearly tagged via isFoodItemSnack
  for (const meal of ['breakfast', 'lunch', 'dinner', 'late_night'] as const) {
    const mealPool = getFoodPoolForMeal(meal, []);
    assert.ok(
      mealPool.some((f) => f.id === 'bp-ic-magnum-classic'),
      `${meal} search pool must include snack/ice-cream library`
    );
    const defaultSuggestions = getDynamicMealSuggestions(meal, [], [], 5);
    assert.equal(defaultSuggestions.length, 5, `${meal} should return 5 default recommendations`);
    assert.equal(
      defaultSuggestions.some((s) => isFoodItemSnack(s.item)),
      false,
      `${meal} default unsearched recommendations should remain regular foods`
    );
  }
  const snackDefaultSuggestions = getDynamicMealSuggestions('snack', [], [], 5);
  assert.equal(snackDefaultSuggestions.length, 5);
  assert.equal(
    snackDefaultSuggestions.every((s) => isFoodItemSnack(s.item)),
    true,
    'snack default recommendations must strictly be snacks'
  );

  // Per-meal #1 frequent food pinning: 1st recommendation is always the user's most-eaten food in that exact meal slot
  const sampleLogs = [
    {
      id: 'l1',
      date: '2026-12-07',
      time: '08:00',
      mealType: 'breakfast' as const,
      name: '水煮鸡蛋',
      grams: 100,
      per100g: { kcal: 144, kj: 602, protein: 13.3, carbs: 1.5, fat: 8.8 },
      calories: 144,
      protein: 13.3,
      carbs: 1.5,
      fat: 8.8,
      source: 'manual' as const,
    },
    {
      id: 'l2',
      date: '2026-12-08',
      time: '08:10',
      mealType: 'breakfast' as const,
      name: '水煮鸡蛋',
      grams: 100,
      per100g: { kcal: 144, kj: 602, protein: 13.3, carbs: 1.5, fat: 8.8 },
      calories: 144,
      protein: 13.3,
      carbs: 1.5,
      fat: 8.8,
      source: 'manual' as const,
    },
    {
      id: 'l3',
      date: '2026-12-08',
      time: '12:30',
      mealType: 'lunch' as const,
      name: '番茄炒蛋',
      grams: 200,
      per100g: { kcal: 112, kj: 469, protein: 6.5, carbs: 5.2, fat: 7.4 },
      calories: 224,
      protein: 13,
      carbs: 10.4,
      fat: 14.8,
      source: 'manual' as const,
    },
  ];
  const bfSuggestions = getDynamicMealSuggestions('breakfast', [], sampleLogs);
  assert.equal(bfSuggestions.length, 5);
  assert.equal(bfSuggestions[0].isFrequent, true);
  assert.equal(bfSuggestions[0].item.name, '水煮鸡蛋');
  assert.equal(bfSuggestions.slice(1).every((s) => !s.isFrequent), true);
  assert.equal(new Set(bfSuggestions.map((s) => s.item.name)).size, 5);

  const lunchSuggestions = getDynamicMealSuggestions('lunch', [], sampleLogs);
  assert.equal(lunchSuggestions.length, 5);
  assert.equal(lunchSuggestions[0].isFrequent, true);
  assert.equal(lunchSuggestions[0].item.name, '番茄炒蛋');
  const magnumItem = BUILTIN_FOOD_DB.find((f) => f.id === 'bp-ic-magnum-classic')!;
  const riceItem = BUILTIN_FOOD_DB.find((f) => f.id === 'rice-white')!;
  assert.equal(isFoodItemSnack(magnumItem), true);
  assert.equal(isFoodItemSnack(riceItem), false);
  const snackPool = getFoodPoolForMeal('snack', []);
  assert.ok(snackPool.some((f) => f.id === 'bp-ic-magnum-classic'));

  // Consolidated 5-category taxonomy covers 100% of BUILTIN_FOOD_DB
  assert.deepEqual(FOOD_LIBRARY_CATEGORIES, [
    '主食菜肴',
    '肉蛋蔬果',
    '快餐速食',
    '乳品饮品',
    '零食冰品',
  ]);
  for (const item of BUILTIN_FOOD_DB) {
    const cat = getFoodLibraryCategory(item);
    assert.ok(FOOD_LIBRARY_CATEGORIES.includes(cat), `invalid category ${cat} for ${item.id}`);
  }

  // Legacy 8-category / 10-category / 6-category strings map cleanly to consolidated 5 categories
  assert.equal(normalizeFoodLibraryCategory('米面主食'), '主食菜肴');
  assert.equal(normalizeFoodLibraryCategory('家常汤菜'), '主食菜肴');
  assert.equal(normalizeFoodLibraryCategory('汤羹'), '主食菜肴');
  assert.equal(normalizeFoodLibraryCategory('海鲜'), '肉蛋蔬果');
  assert.equal(normalizeFoodLibraryCategory('蔬菜水果'), '肉蛋蔬果');
  assert.equal(normalizeFoodLibraryCategory('饮料'), '乳品饮品');
  assert.equal(normalizeFoodLibraryCategory('连锁餐饮'), '快餐速食');
  assert.equal(normalizeFoodLibraryCategory('冰淇淋'), '零食冰品');
  assert.equal(normalizeFoodLibraryCategory('零食糕点'), '零食冰品');
  assert.equal(
    normalizeFoodLibraryCategory('零食', { id: 'x', name: '梦龙雪糕', category: '包装零食' }),
    '零食冰品'
  );

  // Brand alias normalization & smart prefix stripping
  assert.equal(resolveFoodBrand({ name: 'x', brand: "Member's Mark" }), '山姆');
  assert.equal(resolveFoodBrand({ name: 'x', brand: 'Orion' }), '好丽友');
  assert.equal(resolveFoodBrand({ name: 'x', brand: 'Coca-Cola' }), '可口可乐');
  assert.equal(resolveFoodBrand({ name: 'x', brand: 'Tastien' }), '塔斯汀');
  assert.equal(resolveFoodBrand({ name: 'x', brand: 'FamilyMart' }), '全家');
  assert.equal(stripBrandPrefixFromName('梦龙 经典香草脆皮冰淇淋', '梦龙'), '经典香草脆皮冰淇淋');
  assert.equal(stripBrandPrefixFromName('椰树牌 鲜榨椰汁', '椰树'), '鲜榨椰汁');
  assert.equal(stripBrandPrefixFromName('维他奶 原味豆奶', '维他'), '维他奶 原味豆奶');

  // Store vs packaged brand classification
  for (const storeName of [
    '麦当劳',
    '肯德基',
    '瑞幸',
    '霸王茶姬',
    '塔斯汀',
    '老乡鸡',
    '达美乐',
    '和府捞面',
    '西贝莜面村',
    '华莱士',
    '盒马',
    '山姆',
    'DQ',
    '周黑鸭',
    '鲍师傅',
    '好利来',
    '米村拌饭',
    '杨国福',
    '太二',
    'CoCo都可',
    'Tims',
    '全家',
    '罗森',
    '7-11',
    '真功夫',
    '永和大王',
    '茶颜悦色',
    '巴黎贝甜',
    'Costco',
    'Wagas',
    'Shake Shack',
    '点都德',
    '马记永',
    '满记甜品',
    '鲜芋仙',
    '柠季',
    '宜家',
    '无印良品',
    '玛莎百货',
    'Waitrose',
    "Trader Joe's",
    'Whole Foods',
    'Taco Bell',
  ]) {
    assert.equal(resolveBrandEntityKind(storeName), 'store', `${storeName} should be store`);
  }
  for (const brandName of [
    '好丽友',
    '卫龙',
    '梦龙',
    '哈根达斯',
    '伊利',
    '蒙牛',
    '旺旺',
    '德芙',
    '费列罗',
    '三只松鼠',
    '农夫山泉',
    '康师傅',
    '湾仔码头',
    'Keep',
    '认养一头牛',
    '君乐宝',
    '伊藤园',
    '麦维他',
    '趣多多',
    '魔爪',
    '哈瑞宝',
    '双汇',
    '五芳斋',
    '妙可蓝多',
    '北海牧场',
    '大窑',
    '乌苏啤酒',
    '暴肌独角兽',
    '鲨鱼菲特',
    '洽洽',
    '王小卤',
    '盐津铺子',
    '甘源',
    '有友',
    '黄飞红',
    '大白兔',
  ]) {
    assert.equal(resolveBrandEntityKind(brandName), 'brand', `${brandName} should be brand`);
  }

  // Single-item store/brand aggregation (minGroupSize defaults to 1): never flattened, only unbranded stays single
  const singleTestPool = [
    BUILTIN_FOOD_DB.find((x) => x.id === 'bp-ic-kfc-cone')!, // 1 item for store 肯德基
    BUILTIN_FOOD_DB.find((x) => x.id === 'bp-drk-meiji-milk')!, // 1 item for brand 明治
    BUILTIN_FOOD_DB.find((x) => x.id === 'egg-boiled')!, // unbranded generic food
  ];
  const singleGrouped = groupFoodsByBrand(singleTestPool);
  const kfcSingleCard = singleGrouped.find((g) => g.kind === 'brand_group' && g.brand === '肯德基');
  const meijiSingleCard = singleGrouped.find((g) => g.kind === 'brand_group' && g.brand === '明治');
  const eggSingleRow = singleGrouped.find((g) => g.kind === 'single' && g.item.id === 'egg-boiled');
  assert.ok(
    kfcSingleCard &&
      kfcSingleCard.kind === 'brand_group' &&
      kfcSingleCard.brandKind === 'store' &&
      kfcSingleCard.items.length === 1
  );
  assert.ok(
    meijiSingleCard &&
      meijiSingleCard.kind === 'brand_group' &&
      meijiSingleCard.brandKind === 'brand' &&
      meijiSingleCard.items.length === 1
  );
  assert.ok(eggSingleRow);

  // Rich depth across expanded stores & brands (full merged core + 32 shards)
  const allGrouped = groupFoodsByBrand(fullCatalog, { minGroupSize: 1 });
  const getCount = (b: string) => {
    const g = allGrouped.find((e) => e.kind === 'brand_group' && e.brand === b);
    return g && g.kind === 'brand_group' ? g.items.length : 0;
  };
  assert.ok(getCount('伊利') >= 14);
  assert.ok(getCount('麦当劳') >= 50);
  assert.ok(getCount('肯德基') >= 25);
  assert.ok(getCount('瑞幸') >= 20);
  assert.ok(getCount('星巴克') >= 80);
  assert.ok(getCount('山姆') >= 100);
  assert.ok(getCount('开市客') >= 100);
  assert.ok(getCount('维特罗斯') >= 100);
  assert.ok(getCount('乔氏超市') >= 100);
  assert.ok(getCount('全食超市') >= 100);
  assert.ok(getCount('天好咖啡') >= 50);
  assert.ok(getCount('塔可钟') >= 50);
  assert.equal(resolveFoodBrand({ name: 'x', brand: 'Costco' }), '开市客');
  assert.equal(resolveFoodBrand({ name: 'x', brand: 'Waitrose' }), '维特罗斯');
  assert.equal(resolveFoodBrand({ name: 'x', brand: 'Tims' }), '天好咖啡');
  assert.equal(resolveFoodBrand({ name: 'x', brand: 'DQ' }), '冰雪皇后');
  assert.equal(resolveFoodBrand({ name: 'x', brand: 'Oatly' }), '噢麦力');
  assert.ok(getCount('全家') >= 50);
  assert.ok(getCount('罗森') >= 50);
  assert.ok(getCount('7-11') >= 50);
  assert.ok(getCount('瑞士莲') >= 100);
  assert.ok(getCount('乐事') >= 100);
  assert.ok(getCount('明治') >= 100);
  assert.ok(getCount('日清') >= 100);
  assert.ok(getCount('奥利奥') >= 100);
  assert.ok(getCount('可口可乐') >= 100);
  assert.ok(getCount('雀巢') >= 100);

  // Expanded section scale assertions (real-data expansion targets)
  const storeGroups = allGrouped.filter((e) => e.kind === 'brand_group' && e.brandKind === 'store');
  const brandGroups = allGrouped.filter((e) => e.kind === 'brand_group' && e.brandKind === 'brand');
  const regularEntries = allGrouped.filter((e) => e.kind === 'single');
  assert.equal(regularEntries.length, 1000, `expected 1000 regular items, got ${regularEntries.length}`);
  assert.equal(brandGroups.length, 1000, `expected 1000 brands, got ${brandGroups.length}`);
  assert.ok(storeGroups.length >= 400, `expected >= 400 real stores, got ${storeGroups.length}`);
  assert.ok(
    brandGroups.filter((e) => e.kind === 'brand_group' && e.items.length >= 20).length >= 800,
    'expected >= 800 brands with >= 20 SKUs'
  );
  assert.ok(
    storeGroups.filter((e) => e.kind === 'brand_group' && e.items.length >= 20).length >= 120,
    'expected >= 120 stores with >= 20 SKUs'
  );

  // Every ice cream item in core DB is grouped inside its own store/brand card
  const iceItems = BUILTIN_FOOD_DB.filter((x) =>
    /冰淇淋|雪糕|冰棍|棒冰|冰棒|冰砖|甜筒|圣代|花筒|暴风雪|麦旋风|三色杯|碎冰冰/.test(x.name)
  );
  assert.ok(iceItems.length >= 50, `expected >= 50 core ice cream items, got ${iceItems.length}`);
  const iceGrouped = groupFoodsByBrand(iceItems, { minGroupSize: 1 });
  assert.equal(
    iceGrouped.some((e) => e.kind === 'single'),
    false,
    'every core ice cream SKU must belong to its own store/brand group'
  );
  const magnumCard = iceGrouped.find((g) => g.kind === 'brand_group' && g.brand === '梦龙');
  const kfcIceCard = iceGrouped.find((g) => g.kind === 'brand_group' && g.brand === '肯德基');
  assert.ok(
    magnumCard &&
      magnumCard.kind === 'brand_group' &&
      magnumCard.brandKind === 'brand' &&
      magnumCard.items.length >= 6
  );
  assert.ok(
    kfcIceCard &&
      kfcIceCard.kind === 'brand_group' &&
      kfcIceCard.brandKind === 'store' &&
      kfcIceCard.items.length >= 1
  );

  // Every curated store/brand present in core BUILTIN_FOOD_DB has >= 2 products in the full merged catalog
  const coreBrandNames = new Set(
    groupFoodsByBrand(BUILTIN_FOOD_DB, { minGroupSize: 1 })
      .filter((e): e is Extract<typeof e, { kind: 'brand_group' }> => e.kind === 'brand_group')
      .map((e) => e.brand)
  );
  const singleCoreBrandsInFull = allGrouped.filter(
    (e) => e.kind === 'brand_group' && coreBrandNames.has(e.brand) && e.items.length < 2
  );
  assert.deepEqual(
    singleCoreBrandsInFull.map((e) => (e.kind === 'brand_group' ? e.brand : '')),
    [],
    'every curated core store/brand should have >= 2 products across the full catalog'
  );

  // Ordering invariant: stores first (A-Z), then packaged brands (A-Z), then standalone products (A-Z),
  // and products inside each store/brand group also sorted A-Z by display name
  let phase: 'store' | 'brand' | 'single' = 'store';
  let prevStore = '';
  let prevBrand = '';
  let prevSingle = '';
  for (const entry of allGrouped) {
    if (entry.kind === 'brand_group') {
      if (entry.brandKind === 'store') {
        assert.equal(phase, 'store', `store ${entry.brand} appeared after ${phase} section`);
        if (prevStore) {
          assert.ok(
            compareFoodNamesByPinyin(prevStore, entry.brand) <= 0,
            `stores not sorted A-Z: ${prevStore} vs ${entry.brand}`
          );
        }
        prevStore = entry.brand;
      } else {
        assert.notEqual(phase, 'single', `brand ${entry.brand} appeared after single section`);
        phase = 'brand';
        if (prevBrand) {
          assert.ok(
            compareFoodNamesByPinyin(prevBrand, entry.brand) <= 0,
            `brands not sorted A-Z: ${prevBrand} vs ${entry.brand}`
          );
        }
        prevBrand = entry.brand;
      }
      // Sub-items inside store/brand strictly A-Z
      for (let i = 1; i < entry.items.length; i++) {
        const prevDisp = stripBrandPrefixFromName(entry.items[i - 1].name, entry.brand);
        const curDisp = stripBrandPrefixFromName(entry.items[i].name, entry.brand);
        assert.ok(
          compareFoodNamesByPinyin(prevDisp, curDisp) <= 0,
          `items inside ${entry.brand} not sorted A-Z: ${prevDisp} vs ${curDisp}`
        );
      }
    } else {
      phase = 'single';
      if (prevSingle) {
        assert.ok(
          compareFoodNamesByPinyin(prevSingle, entry.item.name) <= 0,
          `standalone foods not sorted A-Z: ${prevSingle} vs ${entry.item.name}`
        );
      }
      prevSingle = entry.item.name;
    }
  }
});

test('country order is CN -> JP -> KR -> US -> GB (default CN), CN aligns to DG2022 clock windows, and other 4 use official relative rhythm', () => {
  assert.deepEqual(
    COUNTRY_STANDARDS.map((c) => c.code),
    ['CN', 'JP', 'KR', 'US', 'GB']
  );
  assert.equal(getCountryStandard().code, 'CN');
  assert.equal(getCountryStandard('CN').mealRhythm.mode, 'clock_official');
  for (const code of ['JP', 'KR', 'US', 'GB'] as const) {
    assert.equal(getCountryStandard(code).mealRhythm.mode, 'relative_rhythm');
  }

  // China DG2022 official windows: breakfast 06:30-08:30, lunch 11:30-13:30, dinner 18:00-20:00, late_night 21:00+
  const cnBudgets = getCountryMealCarbBudgets('CN', 'male', 28);
  assert.deepEqual(
    cnBudgets.map((b) => [b.meal, b.label, b.timeRange]),
    [
      ['breakfast', '早餐', '06:30-08:30'],
      ['lunch', '午餐', '11:30-13:30'],
      ['dinner', '晚餐', '18:00-20:00'],
      ['snack', '加餐', '两餐间'],
      ['late_night', '宵夜', '21:00后/睡前2h'],
    ]
  );
  const jpBudgets = getCountryMealCarbBudgets('JP', 'male', 28);
  assert.equal(jpBudgets[0].timeRange, '起床后1h内');
  assert.equal(jpBudgets[1].timeRange, '早餐后约5h');
  assert.equal(jpBudgets[2].timeRange, '早餐10-12h内');
  assert.equal(jpBudgets[3].label, '加餐');

  assert.equal(resolveMealTypeForTimeStr('CN', '06:30'), 'breakfast');
  assert.equal(resolveMealTypeForTimeStr('CN', '10:00'), 'breakfast');
  assert.equal(resolveMealTypeForTimeStr('CN', '11:29'), 'breakfast');
  assert.equal(resolveMealTypeForTimeStr('CN', '11:30'), 'lunch');
  assert.equal(resolveMealTypeForTimeStr('CN', '15:00'), 'lunch');
  assert.equal(resolveMealTypeForTimeStr('CN', '17:59'), 'lunch');
  assert.equal(resolveMealTypeForTimeStr('CN', '18:00'), 'dinner');
  assert.equal(resolveMealTypeForTimeStr('CN', '20:15'), 'dinner');
  assert.equal(resolveMealTypeForTimeStr('CN', '21:00'), 'late_night');
  assert.equal(resolveMealTypeForTimeStr('CN', '00:30'), 'late_night');
  assert.equal(resolveMealTypeForTimeStr('CN', '04:00'), 'late_night');
  assert.equal(resolveMealTypeForTimeStr('CN', '06:29'), 'late_night');

  // Japan / Korea / US / UK boundary sanity checks
  assert.equal(resolveMealTypeForTimeStr('JP', '11:00'), 'breakfast');
  assert.equal(resolveMealTypeForTimeStr('JP', '12:00'), 'lunch');
  assert.equal(resolveMealTypeForTimeStr('JP', '05:00'), 'late_night');
  assert.equal(resolveMealTypeForTimeStr('KR', '18:29'), 'lunch');
  assert.equal(resolveMealTypeForTimeStr('KR', '18:30'), 'dinner');
  assert.equal(resolveMealTypeForTimeStr('US', '06:59'), 'late_night');
  assert.equal(resolveMealTypeForTimeStr('US', '07:00'), 'breakfast');
  assert.equal(resolveMealTypeForTimeStr('GB', '17:59'), 'lunch');
  assert.equal(resolveMealTypeForTimeStr('GB', '18:00'), 'dinner');

  // Option A (physiological first meal + natural rhythm hybrid):
  // Wake 11:00 -> 11:30 meal = breakfast (早午餐) -> 18:00 meal = dinner -> 00:00 meal = late_night (bed 02:00)
  const lateFirst = resolveSmartMealClassification({
    countryCode: 'CN',
    timeStr: '11:30',
    dayFoods: [],
    wakeTimeStr: '11:00',
    bedTimeStr: '02:00',
  });
  assert.equal(lateFirst.mealType, 'breakfast');
  assert.equal(lateFirst.label, '早餐');
  assert.equal(lateFirst.subLabel, '早午餐');

  const afterLateFirst = [{ mealType: 'breakfast' as const, time: '11:30' }];
  assert.equal(isBreakfastBrunchCoveringLunch('CN', afterLateFirst), true);

  const lateSecond = resolveSmartMealClassification({
    countryCode: 'CN',
    timeStr: '18:00',
    dayFoods: afterLateFirst,
    wakeTimeStr: '11:00',
    bedTimeStr: '02:00',
  });
  assert.equal(lateSecond.mealType, 'dinner');
  assert.equal(lateSecond.label, '晚餐');

  const lateThird = resolveSmartMealClassification({
    countryCode: 'CN',
    timeStr: '00:00',
    dayFoods: [...afterLateFirst, { mealType: 'dinner' as const, time: '18:00' }],
    wakeTimeStr: '11:00',
    bedTimeStr: '02:00',
  });
  assert.equal(lateThird.mealType, 'late_night');
  assert.equal(lateThird.label, '宵夜');

  // Between-meal classification: distinguishes delayed main meals vs morning/afternoon/evening snacks
  const morningSnack = resolveSmartMealClassification({
    countryCode: 'CN',
    timeStr: '10:15',
    dayFoods: [{ mealType: 'breakfast', time: '07:30' }],
  });
  assert.equal(morningSnack.mealType, 'snack');
  assert.equal(morningSnack.subLabel, '上午加餐');

  const lateBreakfast = resolveSmartMealClassification({
    countryCode: 'CN',
    timeStr: '09:30',
    dayFoods: [],
  });
  assert.equal(lateBreakfast.mealType, 'breakfast');
  assert.equal(lateBreakfast.subLabel, '晚早餐');

  const afternoonSnack = resolveSmartMealClassification({
    countryCode: 'CN',
    timeStr: '15:30',
    dayFoods: [
      { mealType: 'breakfast', time: '07:30' },
      { mealType: 'lunch', time: '12:15' },
    ],
  });
  assert.equal(afternoonSnack.mealType, 'snack');
  assert.equal(afternoonSnack.subLabel, '下午加餐');

  const lateLunch = resolveSmartMealClassification({
    countryCode: 'CN',
    timeStr: '14:30',
    dayFoods: [{ mealType: 'breakfast', time: '07:30' }],
  });
  assert.equal(lateLunch.mealType, 'lunch');
  assert.equal(lateLunch.subLabel, '晚午餐');

  const overtimeDinner = resolveSmartMealClassification({
    countryCode: 'CN',
    timeStr: '20:30',
    dayFoods: [
      { mealType: 'breakfast', time: '07:30' },
      { mealType: 'lunch', time: '12:30' },
    ],
  });
  assert.equal(overtimeDinner.mealType, 'dinner');
  assert.equal(overtimeDinner.subLabel, '晚晚餐');

  const postDinnerSnack = resolveSmartMealClassification({
    countryCode: 'CN',
    timeStr: '20:30',
    dayFoods: [
      { mealType: 'breakfast', time: '07:30' },
      { mealType: 'lunch', time: '12:30' },
      { mealType: 'dinner', time: '18:15' },
    ],
    bedTimeStr: '23:30',
  });
  assert.equal(postDinnerSnack.mealType, 'snack');
  assert.equal(postDinnerSnack.subLabel, '晚间加餐');

  // Context tags & midnight-safe recent sleep schedule averaging
  assert.equal(getMealEntryContextTag('CN', 'snack', '10:00'), '上午加餐');
  assert.equal(getMealEntryContextTag('CN', 'snack', '15:30'), '下午加餐');
  assert.equal(getMealEntryContextTag('CN', 'snack', '20:30'), '晚间加餐');
  assert.equal(getMealEntryContextTag('CN', 'breakfast', '11:30'), '早午餐');

  const avgSleep = resolveEffectiveSleepSchedule('2026-12-11', {
    '2026-12-09': { date: '2026-12-09', waterMl: 0, sleepBedTime: '23:30', sleepWakeTime: '07:30' },
    '2026-12-10': { date: '2026-12-10', waterMl: 0, sleepBedTime: '00:30', sleepWakeTime: '08:30' },
  });
  assert.equal(avgSleep.source, 'recent');
  assert.equal(avgSleep.bedTimeStr, '00:00');
  assert.equal(avgSleep.wakeTimeStr, '08:00');
});

function hexToRelativeLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const toLinear = (c: number) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4));
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(hexA: string, hexB: string): number {
  const l1 = hexToRelativeLuminance(hexA);
  const l2 = hexToRelativeLuminance(hexB);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

test('all 12 color themes satisfy WCAG AA contrast across surfaces/buttons/heatmaps and keep semantic hues distinct', () => {
  assert.equal(COLOR_THEMES.length, 12);
  assert.equal(GI_BADGE_META.low.color, 'var(--t-protein)');
  assert.equal(GI_BADGE_META.medium.color, 'var(--t-fat)');
  assert.equal(GI_BADGE_META.high.color, 'var(--t-danger)');

  for (const theme of COLOR_THEMES) {
    const v = theme.vars;
    assert.ok(
      contrastRatio(v.textPrimary, v.pageBg) >= 10,
      `${theme.id}: textPrimary vs pageBg contrast too low`
    );
    assert.ok(
      contrastRatio(v.textSecondary, v.pageBg) >= 4.5,
      `${theme.id}: textSecondary vs pageBg contrast too low`
    );
    assert.ok(
      contrastRatio(v.accentFg, v.accent) >= 4.5,
      `${theme.id}: accentFg vs accent contrast too low (${contrastRatio(v.accentFg, v.accent).toFixed(2)})`
    );
    assert.ok(
      contrastRatio(v.waterFg, v.waterColor) >= 4.5,
      `${theme.id}: waterFg vs waterColor contrast too low (${contrastRatio(v.waterFg, v.waterColor).toFixed(2)})`
    );
    assert.ok(
      contrastRatio(v.dangerFg, v.dangerColor) >= 4.5,
      `${theme.id}: dangerFg vs dangerColor contrast too low (${contrastRatio(v.dangerFg, v.dangerColor).toFixed(2)})`
    );
    for (const [label, bgHex] of [
      ['accent', v.accent],
      ['protein', v.proteinColor],
      ['carbs', v.carbsColor],
      ['water', v.waterColor],
      ['sleep', v.sleepColor],
    ] as const) {
      assert.ok(
        contrastRatio(v.onSolidFg, bgHex) >= 4.2,
        `${theme.id}: onSolidFg vs ${label} (${bgHex}) contrast too low (${contrastRatio(v.onSolidFg, bgHex).toFixed(2)})`
      );
    }
    // 三大宏量与睡眠/警示语义色不可撞色
    const macroSet = new Set([v.proteinColor, v.carbsColor, v.fatColor, v.sleepColor, v.dangerColor]);
    assert.equal(macroSet.size, 5, `${theme.id}: semantic hues collapsed into duplicates`);
  }
});

test('3-section library taxonomy, 13 subcategories (no 快餐), brand cleanup, custom stores/brands, and serving copy helpers work cleanly', async () => {
  const fullCatalog = mergeCoreAndShardBrandFoods(BUILTIN_FOOD_DB, await loadAllShardedFoods());
  assert.deepEqual(FOOD_LIBRARY_SECTIONS, ['门店精选', '品牌好物', '常规食品']);
  assert.deepEqual(FOOD_SUB_CATEGORIES, [
    '主食',
    '菜肴',
    '汤羹',
    '蔬菜',
    '水果',
    '肉禽',
    '海鲜',
    '蛋豆',
    '乳品',
    '饮料',
    '零食',
    '冰品',
    '调味',
  ]);
  assert.equal((FOOD_SUB_CATEGORIES as string[]).includes('快餐'), false);

  // Every item in full catalog resolves cleanly to one of 3 sections and 13 subcategories
  for (const item of fullCatalog) {
    const sec = getFoodLibrarySection(item);
    const sub = getFoodSubCategory(item);
    assert.ok(FOOD_LIBRARY_SECTIONS.includes(sec), `invalid section ${sec} for ${item.id}`);
    assert.ok(FOOD_SUB_CATEGORIES.includes(sub), `invalid subCategory ${sub} for ${item.id}`);
  }

  // Supermarkets, convenience stores, and newly added physical stores stay under 门店精选
  for (const store of ['山姆', '盒马', '开市客', '全家', '罗森', '7-11', '玛莎百货', '无印良品', '胖东来', '吾饮良品', '沃尔玛', '奥乐齐', 'Target', 'Kroger']) {
    assert.equal(resolveBrandEntityKind(store), 'store', `${store} must be store`);
  }

  // Former leaky branded items from legacyOnlineSeeds now group cleanly under their store/brand in sharded full catalog
  const grouped = groupFoodsByBrand(fullCatalog, { minGroupSize: 1 });
  const findGroup = (name: string) =>
    grouped.find((e) => e.kind === 'brand_group' && e.brand === name);
  const pdl = findGroup('胖东来');
  assert.ok(pdl && pdl.kind === 'brand_group' && pdl.brandKind === 'store' && pdl.items.length >= 4);
  for (const cleanedBrand of ['伊利', '红牛', '旺旺', '三养', '维他', '道地', '格力高', '卡乐比', '光泉', '达能', '大阿苏', '金必氏', '伴天下']) {
    const grp = findGroup(cleanedBrand);
    assert.ok(
      grp && grp.kind === 'brand_group' && grp.brandKind === 'brand' && grp.items.length >= 2,
      `${cleanedBrand} should be a multi-item brand group`
    );
  }

  // Subcategory normalization maps legacy/external labels (including 快餐) into the 13 subcategories
  assert.equal(normalizeFoodSubCategory('快餐', { id: 'x', name: '香辣鸡腿堡', category: '快餐外食' }), '主食');
  assert.equal(normalizeFoodSubCategory('快餐', { id: 'x', name: '香辣炸鸡块', category: '快餐外食' }), '菜肴');
  assert.equal(normalizeFoodSubCategory('豆蛋'), '蛋豆');
  assert.equal(normalizeFoodSubCategory('冰淇淋', { id: 'x', name: '香草圣代', category: '包装零食' }), '冰品');

  // Arbitrary new store & brand with explicit brandKind route properly to 门店精选 / 品牌好物
  const customStoreFood = {
    ...BUILTIN_FOOD_DB[0],
    id: 'custom-store-new',
    name: '山野手作 茉莉轻乳茶',
    brand: '山野手作',
    brandKind: 'store' as const,
  };
  const customBrandFood = {
    ...BUILTIN_FOOD_DB[0],
    id: 'custom-brand-new',
    name: '小当家 香葱干脆面',
    brand: '小当家',
    brandKind: 'brand' as const,
  };
  assert.equal(getFoodLibrarySection(customStoreFood), '门店精选');
  assert.equal(getFoodLibrarySection(customBrandFood), '品牌好物');
  const customGrouped = groupFoodsByBrand([customStoreFood, customBrandFood]);
  assert.equal(
    customGrouped.find((e) => e.kind === 'brand_group' && e.brand === '山野手作')?.kind === 'brand_group' &&
      (customGrouped.find((e) => e.kind === 'brand_group' && e.brand === '山野手作') as { brandKind: string }).brandKind,
    'store'
  );
  assert.equal(
    customGrouped.find((e) => e.kind === 'brand_group' && e.brand === '小当家')?.kind === 'brand_group' &&
      (customGrouped.find((e) => e.kind === 'brand_group' && e.brand === '小当家') as { brandKind: string }).brandKind,
    'brand'
  );

  // Refactored single-serving copy (food library)
  const rice = BUILTIN_FOOD_DB.find((f) => f.id === 'rice-white')!;
  const milk = BUILTIN_FOOD_DB.find((f) => f.id === 'milk-pure')!;
  const riceServing = formatFoodSingleServing(rice);
  const milkServing = formatFoodSingleServing(milk);
  assert.equal(riceServing.primaryText, '单份约 1小碗（150g） · 174 kcal');
  assert.equal(milkServing.primaryText, '单份约 1盒（250ml） · 160 kcal');

  // Refactored recommendation copy across search / scan / edit + carb bottleneck + 0g state
  const carbLimitedRec = calculateRecommendedServing(
    rice.per100g,
    { calories: 800, protein: 60, carbs: 100, fat: 30 },
    false,
    150,
    25
  );
  const searchCopy = formatServingRecommendationView({
    rec: carbLimitedRec,
    per100g: rice.per100g,
    baseGrams: 150,
    baseRole: 'search',
    servingHint: rice.servingHint,
  });
  assert.ok(searchCopy.headline.startsWith('本餐建议 95g · 约 '));
  assert.equal(searchCopy.limitingFactor, 'carb_slot');
  assert.ok(searchCopy.details.some((d) => d.text === '常规1份 150g（1小碗）'));
  assert.ok(searchCopy.details.some((d) => d.text.includes('本餐控糖上限') && d.emphasize));

  const scanCopy = formatServingRecommendationView({
    rec: carbLimitedRec,
    per100g: rice.per100g,
    baseGrams: 220,
    baseRole: 'scan',
  });
  assert.ok(scanCopy.details.some((d) => d.text === '识别份量 220g'));

  const editCopy = formatServingRecommendationView({
    rec: carbLimitedRec,
    per100g: rice.per100g,
    baseGrams: 180,
    baseRole: 'edit',
  });
  assert.ok(editCopy.details.some((d) => d.text === '本次记录 180g'));

  const zeroRec = calculateRecommendedServing(
    rice.per100g,
    { calories: 800, protein: 60, carbs: 100, fat: 30 },
    false,
    150,
    0
  );
  const zeroCopy = formatServingRecommendationView({
    rec: zeroRec,
    per100g: rice.per100g,
    baseGrams: 150,
    baseRole: 'search',
  });
  assert.equal(zeroCopy.headline, '本餐暂不建议食用');
  assert.ok(zeroCopy.details[0].text.includes('本餐碳水额度已满'));

  // Search precision: searching "米线" returns actual 米线 items without false pinyin hits like 大米先生/迷迭香,
  // while preserving genuine homophone search like 西蓝花 -> 西兰花 and 蓝梅 -> 蓝莓
  const mixianHits = fuzzySearchFoods('米线', fullCatalog);
  assert.ok(mixianHits.length > 0);
  assert.equal(
    mixianHits.some((f) => f.brand === '大米先生' || f.name.includes('迷迭香')),
    false,
    '米线 must not falsely match 大米先生 or 迷迭香'
  );
  const mixianGroups = groupFoodsByBrand(mixianHits, { minGroupSize: 1, preserveOrder: true });
  const nissinMixian = mixianGroups.find((g) => g.kind === 'brand_group' && g.brand === '日清');
  assert.ok(
    nissinMixian && nissinMixian.kind === 'brand_group' && nissinMixian.items.length === 1,
    '日清 group under 米线 search must only include 米线-related SKUs'
  );
  assert.ok(fuzzySearchFoods('西蓝花', fullCatalog).some((f) => f.name.includes('西兰花')));
  assert.ok(fuzzySearchFoods('蓝梅', fullCatalog).some((f) => f.name.includes('蓝莓')));
});

test('ModalBackStackController pops layers LIFO via system back, batches multi-layer UI closes, and swipe-right thresholds trigger accurately', () => {
  const pushed: unknown[] = [];
  const goCalls: number[] = [];
  const microtasks: Array<() => void> = [];
  let ctrl!: ModalBackStackController;

  const mockHistory = {
    pushState: (data: unknown) => {
      pushed.push(data);
    },
    go: (delta?: number) => {
      goCalls.push(delta ?? 0);
      // 模拟浏览器 history.go(-N) 触发一次 popstate
      ctrl.handlePopState();
    },
  };

  ctrl = new ModalBackStackController(mockHistory, (fn) => microtasks.push(fn));
  const events: string[] = [];

  // 1. 逐级压栈：弹窗 -> 门店页 -> 选中商品，系统返回按后进先出逐级回调
  ctrl.push('modal', () => events.push('close_modal'));
  ctrl.push('brand', () => events.push('exit_brand'));
  ctrl.push('food', () => events.push('exit_food'));
  assert.equal(pushed.length, 3);
  assert.equal(ctrl.depth, 3);

  assert.equal(ctrl.handlePopState(), true);
  assert.deepEqual(events, ['exit_food']);
  // React 卸载 food 层时 remove('food') 应不触发多余 history.go
  ctrl.remove('food');
  while (microtasks.length > 0) microtasks.shift()!();
  assert.deepEqual(goCalls, []);
  assert.equal(ctrl.depth, 2);

  // 2. 用户在门店页点击「完成」直接关闭整个弹窗：brand 与 modal 同步卸载，合并为单次 history.go(-2) 且不误触发 onBack
  ctrl.remove('brand');
  ctrl.remove('modal');
  while (microtasks.length > 0) microtasks.shift()!();
  assert.deepEqual(goCalls, [-2]);
  assert.deepEqual(events, ['exit_food']);
  assert.equal(ctrl.depth, 0);

  // 3. 右滑返回判定阈值：长距离慢滑触发、短距离快甩触发、轻微误触不触发
  assert.equal(shouldCommitSwipeRightBack({ offsetX: 80, velocityX: 0.1 }), true);
  assert.equal(shouldCommitSwipeRightBack({ offsetX: 40, velocityX: 0.55 }), true);
  assert.equal(shouldCommitSwipeRightBack({ offsetX: 28, velocityX: 0.2 }), false);
  assert.equal(shouldCommitSwipeRightBack({ offsetX: 50, velocityX: 0.2 }), false);

  // 4. Esc 主动触发最顶层返回（triggerTopBack）：LIFO 弹出、同步 history.go(-1)、重复卸载幂等、空栈返回 false
  assert.equal(ctrl.triggerTopBack(), false);
  const escEvents: string[] = [];
  const prevGoLen = goCalls.length;
  ctrl.push('sheet', () => escEvents.push('close_sheet'));
  ctrl.push('subpanel', () => escEvents.push('exit_subpanel'));
  assert.equal(ctrl.triggerTopBack(), true);
  assert.deepEqual(escEvents, ['exit_subpanel']);
  // 模拟 React 卸载 subpanel 再次调用 remove，不应触发重复 go(-1)
  ctrl.remove('subpanel');
  while (microtasks.length > 0) microtasks.shift()!();
  assert.deepEqual(goCalls.slice(prevGoLen), [-1]);
  assert.equal(ctrl.depth, 1);

  assert.equal(ctrl.triggerTopBack(), true);
  assert.deepEqual(escEvents, ['exit_subpanel', 'close_sheet']);
  ctrl.remove('sheet');
  while (microtasks.length > 0) microtasks.shift()!();
  assert.deepEqual(goCalls.slice(prevGoLen), [-1, -1]);
  assert.equal(ctrl.depth, 0);
  assert.equal(ctrl.triggerTopBack(), false);

  // 5. 抽屉静止不可向上滑动（严格 >= 0）、自适应隐形收回线与收回动画时长判定
  assert.equal(computeSheetDragOffset(42), 42);
  assert.equal(computeSheetDragOffset(0), 0);
  assert.equal(computeSheetDragOffset(-24), 0);
  assert.equal(computeSheetDragOffset(-400), 0);

  // 自适应隐形收回线：约 8% 高度（区间 36px–56px），且严格仅在松手并过线时收回
  assert.equal(getSheetDismissLineOffset(560), 45);
  assert.equal(getSheetDismissLineOffset(750), 56);
  assert.equal(getSheetDismissLineOffset(320), 36);
  assert.equal(hasCrossedDismissLine(44, 560), false);
  assert.equal(hasCrossedDismissLine(45, 560), true);
  assert.equal(hasCrossedDismissLine(36, 320), true);

  assert.equal(shouldCommitPullDownClose({ offsetY: 46 }), true);
  assert.equal(shouldCommitPullDownClose({ offsetY: 45, sheetHeight: 560 }), true);
  assert.equal(shouldCommitPullDownClose({ offsetY: 36, sheetHeight: 320 }), true);
  // 明显向下快甩（位移 >= 28px 且速度 >= 0.48px/ms）可顺势收回；微距抖动或慢滑未过线回弹
  assert.equal(shouldCommitPullDownClose({ offsetY: 30, velocityY: 0.72, sheetHeight: 560 }), true);
  assert.equal(shouldCommitPullDownClose({ offsetY: 30, velocityY: 0.12, sheetHeight: 560 }), false);
  assert.equal(shouldCommitPullDownClose({ offsetY: 16, velocityY: 1.5, sheetHeight: 560 }), false);
  assert.equal(shouldCommitPullDownClose({ offsetY: 0, velocityY: 0 }), false);

  // 外部蒙层轻点容错：允许 <= 18px 拇指微移，拦截长距离滑动
  assert.equal(BACKDROP_TAP_MAX_MOVE_PX, 18);
  assert.equal(isValidBackdropTap(100, 40, 100, 40), true);
  assert.equal(isValidBackdropTap(100, 40, 109.6, 47.2), true);
  assert.equal(isValidBackdropTap(100, 40, 100, 58), true);
  assert.equal(isValidBackdropTap(100, 40, 100, 65), false);
  assert.equal(isValidBackdropTap(Number.NaN, 40, 100, 40), false);

  // 幽灵点击隔离护盾：拦截近坐标延迟 click 并自动卸载，不拦截远坐标，新 touchstart 立即解除
  const fakeTarget = new EventTarget();
  const makeMouse = (type: string, clientX: number, clientY: number) => {
    const ev = new Event(type, { bubbles: true, cancelable: true }) as Event & {
      clientX: number;
      clientY: number;
      stoppedImmediate: boolean;
    };
    ev.clientX = clientX;
    ev.clientY = clientY;
    ev.stoppedImmediate = false;
    const orig = ev.stopImmediatePropagation.bind(ev);
    ev.stopImmediatePropagation = () => {
      ev.stoppedImmediate = true;
      orig();
    };
    return ev;
  };

  let reachedUnderlying = 0;
  const underlyingClick = () => {
    reachedUnderlying += 1;
  };

  // 先挂载窗口级捕获护盾，再挂载底层入口监听（模拟 DOM capture 阶段早于目标元素触发）
  const cleanup1 = installBackdropGhostClickShield(360, 24, 500, fakeTarget);
  fakeTarget.addEventListener('click', underlyingClick);
  const farClick = makeMouse('click', 120, 240);
  fakeTarget.dispatchEvent(farClick);
  assert.equal(farClick.defaultPrevented, false);
  assert.equal(reachedUnderlying, 1);

  const ghostDown = makeMouse('mousedown', 362, 26);
  fakeTarget.dispatchEvent(ghostDown);
  assert.equal(ghostDown.defaultPrevented, true);
  assert.equal(ghostDown.stoppedImmediate, true);

  const ghostClick = makeMouse('click', 362, 26);
  fakeTarget.dispatchEvent(ghostClick);
  assert.equal(ghostClick.defaultPrevented, true);
  assert.equal(ghostClick.stoppedImmediate, true);
  assert.equal(reachedUnderlying, 1);

  // 吞掉 ghost click 后自动卸载，后续同一坐标真实点击正常放行
  const realLaterClick = makeMouse('click', 362, 26);
  fakeTarget.dispatchEvent(realLaterClick);
  assert.equal(realLaterClick.defaultPrevented, false);
  assert.equal(reachedUnderlying, 2);
  cleanup1();
  fakeTarget.removeEventListener('click', underlyingClick);

  // 新 touchstart 到达后立即解除护盾
  const cleanup2 = installBackdropGhostClickShield(360, 24, 500, fakeTarget);
  fakeTarget.addEventListener('click', underlyingClick);
  fakeTarget.dispatchEvent(new Event('touchstart'));
  const secondTapClick = makeMouse('click', 360, 24);
  fakeTarget.dispatchEvent(secondTapClick);
  assert.equal(secondTapClick.defaultPrevented, false);
  assert.equal(reachedUnderlying, 3);
  cleanup2();
  fakeTarget.removeEventListener('click', underlyingClick);

  const fastDur = computeSheetExitDurationMs(300, 1.5);
  const calmDur = computeSheetExitDurationMs(500, 0.3);
  assert.ok(fastDur >= 175 && fastDur <= 260);
  assert.ok(calmDur >= fastDur && calmDur <= 260);

  // 6. 全部 12 套配色弹窗面板使用高遮蔽不透明底色，杜绝底层主页内容透出重叠
  for (const theme of COLOR_THEMES) {
    assert.match(
      theme.vars.modalBg,
      /^#[0-9a-fA-F]{6}$/,
      `${theme.id} modalBg should be opaque hex`
    );
  }
});

test('foodLibraryIndex places favorites before A, buckets A~#, and resolves index rail jumps accurately', () => {
  const sample = [
    { id: '1', name: '7-11' },
    { id: '2', name: '山姆' },
    { id: '3', name: '阿香米线' },
    { id: '4', name: '星巴克' },
    { id: '5', name: '盒马' },
    { id: '6', name: '必胜客' },
  ];

  // 收藏的「星巴克」「山姆」严格排在 A（阿香米线）前面，其余按 A–Z 与 #（7-11）稳定排序
  const favSet = new Set(['2', '4']);
  const model = buildFavoriteIndexedList(sample, {
    getSortName: (x) => x.name,
    isFavorite: (x) => favSet.has(x.id),
  });

  assert.equal(model.favoriteCount, 2);
  assert.deepEqual(
    model.rows.map((r) => `${r.sectionKey}:${r.item.name}:${r.isSectionStart ? '1' : '0'}`),
    [
      '★:山姆:1',
      '★:星巴克:0',
      'A:阿香米线:1',
      'B:必胜客:1',
      'H:盒马:1',
      '#:7-11:1',
    ]
  );
  assert.equal(model.keyToStartIndex.get(FAVORITE_INDEX_KEY), 0);
  assert.equal(model.keyToStartIndex.get('A'), 2);
  assert.equal(model.keyToStartIndex.get('#'), 5);

  // A~# 跳选解析：命中自身、空字母向后就近回退、末尾无后续时向前就近回退
  assert.equal(resolveJumpIndexKey('★', model.availableKeys), '★');
  assert.equal(resolveJumpIndexKey('C', model.availableKeys), 'H');
  assert.equal(resolveJumpIndexKey('Z', model.availableKeys), '#');

  const noFavModel = buildFavoriteIndexedList(sample, {
    getSortName: (x) => x.name,
    isFavorite: () => false,
  });
  assert.equal(noFavModel.favoriteCount, 0);
  assert.equal(resolveJumpIndexKey('★', noFavModel.availableKeys), 'A');

  // 坐标映射：顶部为 ★，底部为 #
  assert.equal(FOOD_INDEX_KEYS[0], '★');
  assert.equal(FOOD_INDEX_KEYS[FOOD_INDEX_KEYS.length - 1], '#');
  assert.equal(getIndexKeyFromClientY(100, 100, 280), '★');
  assert.equal(getIndexKeyFromClientY(379, 100, 280), '#');
  assert.equal(getIndexKeyFromClientY(50, 100, 280), '★');
  assert.equal(getIndexKeyFromClientY(500, 100, 280), '#');
});

test('global sharded food catalog maintains accurate categories, g/ml units, official nutrition invariants, gzip budgets, offline barcode lookup, and clean empty-search UI', async () => {
  const shardedFoods = await loadAllShardedFoods();
  const fullCatalog = mergeCoreAndShardBrandFoods(BUILTIN_FOOD_DB, shardedFoods);

  // 1. 阿尔卑斯硬糖：去重后仅保留 3 款官方标签硬糖，全部归为零食 / 零食冰品 / g
  const alpenItems = fullCatalog.filter((f) => resolveFoodBrand(f) === '阿尔卑斯');
  assert.equal(alpenItems.length, 3, `expected 3 Alpenliebe SKUs, got ${alpenItems.length}`);
  for (const item of alpenItems) {
    assert.equal(getFoodSubCategory(item), '零食', `${item.name} must be 零食`);
    assert.equal(getFoodLibraryCategory(item), '零食冰品', `${item.name} must be 零食冰品`);
    assert.equal(resolveServingUnit(item), 'g', `${item.name} unit must be g`);
    const sv = formatFoodSingleServing(item);
    assert.equal(sv.unit, 'g');
    assert.ok(sv.primaryText.includes('3颗（12g）'), `${item.name}: unexpected serving ${sv.primaryText}`);
    assert.equal(item.per100g.sodiumMg, 244);
  }

  // 2. 重点回归品类与单位校验
  const expectSubUnit = (idOrName: string, expectedSub: string, expectedUnit: 'g' | 'ml') => {
    const item =
      fullCatalog.find((f) => f.id === idOrName) ??
      fullCatalog.find((f) => f.name === idOrName);
    assert.ok(item, `missing food item: ${idOrName}`);
    assert.equal(getFoodSubCategory(item), expectedSub, `${item.name} subCategory mismatch`);
    assert.equal(resolveServingUnit(item), expectedUnit, `${item.name} unit mismatch`);
  };
  expectSubUnit('cn10-ht-mango', '饮料', 'ml'); // 喜茶 多肉芒芒甘露
  expectSubUnit('cn10-ht-peach', '饮料', 'ml'); // 喜茶 芝芝多肉桃桃
  expectSubUnit('bp2-tea-heytea-lightberry', '饮料', 'ml'); // 喜茶 多肉葡萄去芝士
  expectSubUnit('bp-tea-nayuki-berry', '饮料', 'ml'); // 奈雪的茶 霸气芝士草莓
  expectSubUnit('bp-tea-guming-grape', '饮料', 'ml'); // 古茗 超A芝士葡萄
  expectSubUnit('cn10-mx-kiwi', '饮料', 'ml'); // 蜜雪冰城 芝士奶盖四季春
  expectSubUnit('d2-bby-plum', '饮料', 'ml'); // 北冰洋 酸梅汤
  expectSubUnit('d2-ksf-plum', '饮料', 'ml'); // 康师傅 酸梅汤
  expectSubUnit('可口可乐 汤力水', '饮料', 'ml');
  expectSubUnit('星巴克 粉色饮品-草莓巴西莓', '饮料', 'ml');
  expectSubUnit('玛莎百货 减肥粉红柠檬水', '饮料', 'ml');
  expectSubUnit('bp2-drk-ll-almond', '乳品', 'ml'); // 承德露露 巴旦木露
  expectSubUnit('d2-tr-ice', '乳品', 'g'); // 天润 冰淇淋化了风味酸奶
  expectSubUnit('d2-pres-cheese', '乳品', 'g'); // 总统 芝士片
  expectSubUnit('d2-whh-babao', '主食', 'g'); // 娃哈哈 桂圆莲子八宝粥
  expectSubUnit('s2-ph-lasagna', '主食', 'g'); // 必胜客 经典千层面
  expectSubUnit('bp2-meal-bk-angus', '主食', 'g'); // 汉堡王 安格斯厚牛芝士堡
  expectSubUnit('s2-mcd-bigbreak', '主食', 'g'); // 麦当劳 悠享全餐
  expectSubUnit('bp-meal-uni-tangdaren', '主食', 'g'); // 统一 汤达人日式豚骨拉面
  expectSubUnit('s2-mcd-sundae', '冰品', 'g'); // 麦当劳 朱古力新地
  expectSubUnit('med-hummus-bowl', '菜肴', 'g'); // 地中海鹰嘴豆泥沙拉碗
  expectSubUnit('必品阁 蒸饺', '主食', 'g');
  expectSubUnit('维特罗斯 粉红佳人苹果', '水果', 'g');

  // 3. 官方营养表核对项回归
  const wzBarcode = fullCatalog.find((f) => f.barcode === '6920584471017')!;
  assert.ok(wzBarcode, 'missing 旺仔牛奶 barcode 6920584471017');
  assert.equal(wzBarcode.per100g.kcal, 78);
  assert.equal(wzBarcode.per100g.protein, 2.4);
  assert.equal(wzBarcode.per100g.carbs, 10.0);
  assert.equal(wzBarcode.per100g.fat, 2.6);
  assert.equal(wzBarcode.per100g.sodiumMg, 50);

  const gqBarcode = fullCatalog.find((f) => f.barcode === '4710105044026')!;
  assert.ok(gqBarcode, 'missing 光泉 barcode 4710105044026');
  assert.equal(gqBarcode.per100g.kcal, 58);
  assert.equal(gqBarcode.per100g.sodiumMg, 42);

  const dbt = fullCatalog.find((f) => f.id === 'bp-snk-rabbit-candy')!;
  assert.equal(dbt.per100g.kcal, 430);
  assert.equal(dbt.per100g.sodiumMg, 59);
  assert.equal(fullCatalog.some((f) => f.id === 'e2-dbt-orig'), false);

  // 4. 全库 32,000+ 条目分类/单位/物理营养自洽性全局不变量
  const normNameSet = new Set<string>();
  const barcodeSet = new Set<string>();
  for (const item of fullCatalog) {
    const norm = item.name.replace(/[\s·・\-_/()（）\[\]【】'",，。.:：]/g, '').toLowerCase();
    assert.equal(normNameSet.has(norm), false, `duplicate normalized name: ${item.name} (${item.id})`);
    normNameSet.add(norm);
    if (item.barcode) {
      assert.equal(barcodeSet.has(item.barcode), false, `duplicate barcode: ${item.barcode} (${item.id})`);
      barcodeSet.add(item.barcode);
    }

    const sub = getFoodSubCategory(item);
    const lib = getFoodLibraryCategory(item);
    const unit = resolveServingUnit(item);
    const p = item.per100g;

    if (sub === '乳品' || sub === '饮料') {
      assert.equal(lib, '乳品饮品', `${item.id} ${item.name}: sub=${sub} must map to 乳品饮品`);
    }
    if (sub === '零食' || sub === '冰品') {
      assert.notEqual(lib, '乳品饮品', `${item.id} ${item.name}: sub=${sub} must not map to 乳品饮品`);
      if (sub === '零食' || !/(?:ml|毫升)/i.test(item.servingHint ?? '')) {
        assert.equal(unit, 'g', `${item.id} ${item.name}: solid snack/ice must use g`);
      }
    }

    assert.ok(p.protein + p.carbs + p.fat <= 100.5, `${item.id} ${item.name}: macros > 100g`);
    assert.ok(p.kcal <= 902, `${item.id} ${item.name}: kcal > 902`);
    const atwater = 4 * p.protein + 4 * p.carbs + 9 * p.fat;
    const isAlcohol = /酒|啤|鸡尾酒|RIO|锐澳|烧酒|清酒|梅酒|高球|高杯|金麦|微醉|强零/.test(item.name);
    if (!isAlcohol && p.kcal >= 40) {
      assert.ok(atwater > 0, `${item.id} ${item.name}: kcal=${p.kcal} but all macros are 0`);
    }
  }

  // 5. public/food-data/ 静态包体体积硬预算校验
  const dataDir = path.resolve(process.cwd(), 'public', 'food-data');
  const gzBytes = (rel: string) => gzipSync(readFileSync(path.join(dataDir, rel)), { level: 9 }).byteLength;
  const manifestGz = gzBytes('manifest.json');
  const indexGz = gzBytes('search-index.json');
  let totalGz = manifestGz + indexGz;
  let maxShardGz = 0;
  for (let i = 0; i < FOOD_SHARD_COUNT; i++) {
    const gz = gzBytes(`shards/s-${String(i).padStart(2, '0')}.json`);
    totalGz += gz;
    if (gz > maxShardGz) maxShardGz = gz;
  }
  for (let b = 0; b < BARCODE_BUCKET_COUNT; b++) {
    totalGz += gzBytes(`barcodes/b-${String(b).padStart(2, '0')}.json`);
  }
  assert.ok(manifestGz <= 120 * 1024, `manifest.json gzip ${(manifestGz / 1024).toFixed(1)}KB > 120KB`);
  assert.ok(maxShardGz <= 90 * 1024, `max shard gzip ${(maxShardGz / 1024).toFixed(1)}KB > 90KB`);
  assert.ok(totalGz <= 3.5 * 1024 * 1024, `total food-data gzip ${(totalGz / (1024 * 1024)).toFixed(2)}MB > 3.5MB`);
  const manifest = await ensureCatalogManifest();
  assert.ok(manifest && manifest.stats.regularCount === 1000 && manifest.stats.brandCount === 1000);

  // 6. 端到端离线条码查库（0 外部网络请求命中旺仔牛奶与新增 USDA 条码，未命中静默回退不抛错）
  const origFetch = globalThis.fetch;
  let externalFetchCalls = 0;
  globalThis.fetch = (async () => {
    externalFetchCalls += 1;
    throw new Error('offline in test');
  }) as typeof fetch;
  try {
    const hitWz = await lookupFoodByBarcode('6920584471017', []);
    assert.ok(hitWz && hitWz.barcode === '6920584471017' && hitWz.per100g.kcal === 78);
    assert.equal(externalFetchCalls, 0, 'Known local/sharded barcode must not trigger network fetch');

    const sampleFdc = shardedFoods.find((x) => x.id.startsWith('fdc-') && x.barcode);
    assert.ok(sampleFdc?.barcode, 'Expected expanded USDA item with barcode');
    const hitFdc = await lookupFoodByBarcode(sampleFdc!.barcode!, []);
    assert.ok(hitFdc && hitFdc.id === sampleFdc!.id);
    assert.equal(externalFetchCalls, 0, 'Expanded USDA shard barcode must resolve offline');

    const miss = await lookupFoodByBarcode('6901234567890', []);
    assert.equal(miss, null);
  } finally {
    globalThis.fetch = origFetch;
  }

  // 7. 空搜索结果下不再渲染重复的底部「AI 查询“xxx”」按钮（顶部搜索栏右侧已有 AI 按钮）
  const foodLibSrc = readFileSync(new URL('../src/components/FoodLibraryModal.tsx', import.meta.url), 'utf8');
  const dietModalSrc = readFileSync(new URL('../src/components/DietModal.tsx', import.meta.url), 'utf8');
  const swSrc = readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8');
  assert.equal(foodLibSrc.includes('AI 查询“'), false, 'FoodLibraryModal should not render bottom AI 查询“xxx” button');
  assert.equal(dietModalSrc.includes('AI 查询“'), false, 'DietModal should not render bottom AI 查询“xxx” button');

  // 8. 终审 Important 回归防线：
  // 8a. 非首字单字召回（如「汁」不再漏掉 94% 分片商品）
  const { searchCatalogAsync } = await import('../src/services/foodCatalogLoader');
  const zhiRes = await searchCatalogAsync('汁', { coreFoods: BUILTIN_FOOD_DB });
  assert.ok(zhiRes.items.length >= 150, `Expected >= 150 hits for single suffix char "汁", got ${zhiRes.items.length}`);

  // 8b. 核心库与分片零碰撞 & manifest.stats.totalItems 精确等于全量去重条目数
  assert.equal(
    BUILTIN_FOOD_DB.length + shardedFoods.length,
    fullCatalog.length,
    `Expected zero overlap between core (${BUILTIN_FOOD_DB.length}) and shards (${shardedFoods.length}), merged=${fullCatalog.length}`
  );
  assert.equal(manifest!.stats.totalItems, fullCatalog.length, 'manifest.stats.totalItems must match exact deduplicated total');

  // 8c. SW 绝不把无版本号的 manifest.json 当永久不可变缓存，且捕获离线 fetch 异常
  assert.equal(
    swSrc.includes("url.pathname !== '/food-data/manifest.json'") || swSrc.includes("manifest.json'"),
    true
  );
  assert.ok(
    swSrc.includes("url.pathname !== '/food-data/manifest.json'"),
    'sw.js must exclude /food-data/manifest.json from immutable cache-first'
  );
  assert.ok(
    swSrc.includes('.catch('),
    'sw.js must handle offline fetch errors cleanly'
  );

  // 8d. DietModal 条码命中已入本地/分片库时不得重复克隆写入 customFoods；两弹窗搜索均透传 offlineFallback 与 online 重试
  assert.ok(
    dietModalSrc.includes("hit.id.startsWith('barcode-')") || dietModalSrc.includes("hit.origin === '条码库'"),
    'DietModal must only persist new L2 online barcode hits to customFoods'
  );
  assert.ok(foodLibSrc.includes('offlineFallback'), 'FoodLibraryModal must propagate search offlineFallback');
  assert.ok(dietModalSrc.includes('offlineFallback'), 'DietModal must propagate search offlineFallback');
  assert.ok(foodLibSrc.includes("'online'"), 'FoodLibraryModal must retry manifest on network online recovery');
  assert.ok(dietModalSrc.includes("'online'"), 'DietModal must retry manifest on network online recovery');

  // 8e. 实体清洗与调味分类回归
  assert.equal(manifest!.brands.some((b) => b[0] === 'Not A Branded Item' || b[0] === 'marks-spencer'), false);
  const sampleSubCheck = (name: string, expectedSub: string) => {
    const fake = {
      id: 'chk',
      name,
      origin: '美国',
      category: '主食' as const,
      mealScopes: ['lunch' as const],
      per100g: { kcal: 120, protein: 2, carbs: 20, fat: 2 },
      defaultServingG: 100,
    };
    assert.equal(getFoodSubCategory(fake), expectedSub, `${name} should classify as ${expectedSub}`);
  };
  sampleSubCheck('奥乐齐 鸡尾酒海鲜酱', '调味');
  sampleSubCheck('奥乐齐 番茄沙司', '调味');
  sampleSubCheck('奥乐齐 意式番茄酱肉丸意大利直面', '主食');
});

test('SwipeablePager page target math, snap durations, and refreshed fonts/themes/layouts invariants hold', () => {
  // 距离过线翻页（>= 14% 屏宽）
  assert.equal(
    resolveSwipePageTarget({ currentIndex: 0, pageCount: 5, offsetX: -60, velocityX: -0.1, pageWidth: 390 }),
    1
  );
  assert.equal(
    resolveSwipePageTarget({ currentIndex: 2, pageCount: 5, offsetX: 60, velocityX: 0.1, pageWidth: 390 }),
    1
  );
  // 短距快甩翻页（>= 18px 且速度 >= 0.22 px/ms）
  assert.equal(
    resolveSwipePageTarget({ currentIndex: 1, pageCount: 5, offsetX: -22, velocityX: -0.28, pageWidth: 390 }),
    2
  );
  assert.equal(
    resolveSwipePageTarget({ currentIndex: 3, pageCount: 5, offsetX: 22, velocityX: 0.26, pageWidth: 390 }),
    2
  );
  // 未达阈值回弹当前页
  assert.equal(
    resolveSwipePageTarget({ currentIndex: 2, pageCount: 5, offsetX: -14, velocityX: -0.1, pageWidth: 390 }),
    2
  );
  assert.equal(
    resolveSwipePageTarget({ currentIndex: 2, pageCount: 5, offsetX: 30, velocityX: 0.1, pageWidth: 390 }),
    2
  );
  // 默认循环切换：今日(0) 右滑 -> 设置(4)，设置(4) 左滑 -> 今日(0)
  assert.equal(
    resolveSwipePageTarget({ currentIndex: 0, pageCount: 5, offsetX: 100, velocityX: 0.5, pageWidth: 390 }),
    4
  );
  assert.equal(
    resolveSwipePageTarget({ currentIndex: 4, pageCount: 5, offsetX: -100, velocityX: -0.5, pageWidth: 390 }),
    0
  );
  // 显式禁用循环时首尾钳制不越界
  assert.equal(
    resolveSwipePageTarget({ currentIndex: 0, pageCount: 5, offsetX: 160, velocityX: 1.2, pageWidth: 390, circular: false }),
    0
  );
  assert.equal(
    resolveSwipePageTarget({ currentIndex: 4, pageCount: 5, offsetX: -160, velocityX: -1.2, pageWidth: 390, circular: false }),
    4
  );
  // 过渡时长收敛在 165–250ms
  const fastSnap = computePagerSnapDurationMs(220, 1.4);
  const gentleSnap = computePagerSnapDurationMs(360, 0.25);
  assert.ok(fastSnap >= 165 && fastSnap <= 250);
  assert.ok(gentleSnap >= fastSnap && gentleSnap <= 250);

  // 新文字风格、新配色与界面架构完整就位
  assert.equal(FONT_STYLES.length, 6);
  assert.deepEqual(
    FONT_STYLES.map((f) => f.name),
    ['系统默认', '小薇雅体', '趣墨圆体', '汇文古印', '霞鹜漫黑', '锐数现代']
  );

  // 键盘大小 100% 对应基准倍率 1.0，单一键盘尺寸维度（键位大小已移除并锁定 1.0）
  assert.equal(getEffectiveKeyboardScaleFactor(100), 1);
  assert.equal(getEffectiveKeyScaleFactor(100), 1);
  assert.ok(Math.abs(getEffectiveKeyboardScaleFactor(80) - 0.8) < 1e-9);
  assert.ok(Math.abs(getEffectiveKeyboardScaleFactor(125) - 1.25) < 1e-9);
  assert.equal(UI_LAYOUTS.length, 9);
  assert.ok(UI_LAYOUTS.some((l) => l.id === 'aura_ring' && l.name === '层境浮坞'));
  assert.ok(UI_LAYOUTS.some((l) => l.id === 'side_rail' && l.name === '云卷长廊'));
  assert.ok(UI_LAYOUTS.some((l) => l.id === 'top_deck' && l.name === '简报视窗'));
  assert.ok(UI_LAYOUTS.some((l) => l.id === 'mocha_ledger' && l.name === '脉动时序'));
  assert.ok(UI_LAYOUTS.some((l) => l.id === 'carbon_focus' && l.name === '晶格浮舱'));
  assert.ok(UI_LAYOUTS.some((l) => l.id === 'card_stack' && l.name === '折纸画册'));

  // 键盘轻缓触觉反馈时长校验
  assert.equal(resolveKeyVibrationMs('key'), 8);
  assert.equal(resolveKeyVibrationMs('delete'), 10);
  assert.equal(resolveKeyVibrationMs('fn'), 12);

  // 餐点记录页不包含流体动画
  const dietSectionSrc = readFileSync(new URL('../src/components/DietSectionView.tsx', import.meta.url), 'utf8');
  assert.equal(dietSectionSrc.includes('FluidSurface'), false, 'DietSectionView must not use FluidSurface');

  // 28日习惯日历隔离外层横滑切换、移除步进按钮，饮食与消耗/睡眠与作息持久化子标签
  const trendPanelsSrc = readFileSync(new URL('../src/components/trends/TrendPanels.tsx', import.meta.url), 'utf8');
  const trendsTabSrc = readFileSync(new URL('../src/components/TrendsTab.tsx', import.meta.url), 'utf8');
  assert.ok(trendPanelsSrc.includes('vitallite_energy_trend_span_v1'));
  assert.ok(trendPanelsSrc.includes('vitallite_sleep_trend_view_v1'));
  assert.ok(trendPanelsSrc.includes('data-no-trends-swipe="true"'));
  assert.ok(trendsTabSrc.includes('[data-no-trends-swipe="true"]'));
  assert.equal(trendPanelsSrc.includes('ChevronLeft'), false, 'HabitMatrixPanel must not keep ChevronLeft steppers');
  assert.equal(trendPanelsSrc.includes('ChevronRight'), false, 'HabitMatrixPanel must not keep ChevronRight steppers');
  assert.equal(trendPanelsSrc.includes('上一维度'), false);
  assert.equal(trendPanelsSrc.includes('前一天'), false);
  assert.equal(trendPanelsSrc.includes('snapSwipeRef'), false);

  // 食品库仅保留官方中文名门店与品牌
  assert.equal(isOfficialChineseBrandName('阿香米线'), true);
  assert.equal(isOfficialChineseBrandName('奥乐齐'), true);
  assert.equal(isOfficialChineseBrandName('CoCo都可'), true);
  assert.equal(isOfficialChineseBrandName('Addis Pharmacy'), false);
  assert.equal(isOfficialChineseBrandName('Albert Heijn'), false);
  assert.equal(isOfficialChineseBrandName('Albertsons'), false);
  assert.equal(isOfficialChineseBrandName('Alcampo'), false);
  const filteredDir = mergeCatalogDirectory([], {
    version: 'test-cn',
    stats: { totalItems: 4, storeCount: 2, brandCount: 2, regularCount: 0 },
    origins: ['中国'],
    stores: [
      ['阿香米线', 3, 100, 130, 0],
      ['Addis Pharmacy', 1, 140, 140, 1],
    ],
    brands: [
      ['CoCo都可', 5, 40, 110, 2],
      ['Albert Heijn', 5, 7, 431, 3],
    ],
    regulars: [],
  });
  assert.deepEqual(filteredDir.stores.map((s) => s.brand), ['阿香米线']);
  assert.deepEqual(filteredDir.brands.map((b) => b.brand), ['CoCo都可']);

  // 全局流体阻尼弹簧稳定性与收敛校验
  let fluid = { ...INITIAL_FLUID_SPRING_STATE };
  fluid = stepFluidSpring(fluid, 50, 99, 0.016);
  assert.ok(Number.isFinite(fluid.tiltDeg) && Math.abs(fluid.tiltDeg) <= 14);
  assert.ok(Number.isFinite(fluid.shiftPx) && Math.abs(fluid.shiftPx) <= 22);
  assert.ok(fluid.sloshScale >= 0.95 && fluid.sloshScale <= 2.2);
  for (let i = 0; i < 300; i++) {
    fluid = stepFluidSpring(fluid, 0, 0, 0.016);
  }
  assert.ok(Math.abs(fluid.tiltDeg) < 0.05);
  assert.ok(Math.abs(fluid.shiftPx) < 0.1);
  assert.ok(Math.abs(fluid.sloshScale - 1) < 0.05);

  // 躺卧/平放/正对脸姿态衰减校验（防止斜角切屏畸变）
  const flatFaceUp = computePostureAttenuatedTilt({ gammaDeg: 55, betaDeg: 5, ax: 0.4, ay: 0.3, az: 9.7 });
  assert.equal(flatFaceUp.uprightFactor, 0);
  assert.equal(flatFaceUp.targetTiltDeg, 0);
  const lyingAboveFace = computePostureAttenuatedTilt({ gammaDeg: -65, betaDeg: 174, ax: -0.5, ay: 0.4, az: -9.6 });
  assert.equal(lyingAboveFace.uprightFactor, 0);
  assert.equal(lyingAboveFace.targetTiltDeg, 0);
  const uprightTilted = computePostureAttenuatedTilt({ gammaDeg: 28, betaDeg: 86, ax: 4.5, ay: 8.6, az: 0.7 });
  assert.ok(uprightTilted.uprightFactor > 0.9);
  assert.ok(uprightTilted.targetTiltDeg < -3 && uprightTilted.targetTiltDeg >= -10.5);
  assert.ok(COLOR_THEMES.some((t) => t.id === 'pure_alabaster' && t.name === '杏仁奶霜'));
  assert.ok(COLOR_THEMES.some((t) => t.id === 'warm_sand' && t.name === '蜜桃奶昔'));
  assert.ok(COLOR_THEMES.some((t) => t.id === 'washi_ivory' && t.name === '云母灰影'));
  assert.ok(COLOR_THEMES.some((t) => t.id === 'apple_graphite' && t.name === '烟橄暗幕'));
  assert.ok(COLOR_THEMES.some((t) => t.id === 'midnight_ink' && t.name === '瑰金暮影'));
  assert.ok(COLOR_THEMES.some((t) => t.id === 'slate_aurora' && t.name === '霜银夜幕'));

  // 出生日期无限循环滚轮数学校验：上下越界时精确按整周期无感回中且保留亚像素相位
  assert.equal(getInfiniteWheelCopyCount(1), 1);
  assert.equal(getInfiniteWheelCopyCount(12), 7);
  assert.equal(getInfiniteWheelCopyCount(31), 5);
  assert.equal(getInfiniteWheelCopyCount(121), 3);

  const monthCyclePx = 12 * 36;
  const monthMid = getCanonicalInfiniteScrollTop(5, 12, 36);
  assert.equal(monthMid, (3 * 12 + 5) * 36);
  assert.equal(recenterInfiniteScrollTop(monthMid, 12, 36), null);

  const lowTop = 180.5;
  const wrappedLow = recenterInfiniteScrollTop(lowTop, 12, 36)!;
  assert.ok(wrappedLow !== null);
  assert.ok(Math.abs((wrappedLow - lowTop) % monthCyclePx) < 1e-6);
  assert.equal(
    resolveInfiniteWheelIndex(wrappedLow, 12, 36).logicalIndex,
    resolveInfiniteWheelIndex(lowTop, 12, 36).logicalIndex
  );

  const highTop = monthCyclePx * 6.1 + 14.25;
  const wrappedHigh = recenterInfiniteScrollTop(highTop, 12, 36)!;
  assert.ok(wrappedHigh !== null);
  assert.ok(Math.abs((highTop - wrappedHigh) % monthCyclePx) < 1e-6);
  assert.equal(
    resolveInfiniteWheelIndex(wrappedHigh, 12, 36).logicalIndex,
    resolveInfiniteWheelIndex(highTop, 12, 36).logicalIndex
  );
});
