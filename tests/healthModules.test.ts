import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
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
import { shouldCommitSwipeRightBack } from '../src/utils/useSwipeRightBack';
import {
  computeSheetDragOffset,
  computeSheetExitDurationMs,
  getSheetDismissLineOffset,
  hasCrossedDismissLine,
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
  getCountryStandard,
  resolveMealTypeForTimeStr,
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

test('consolidated 5-category food library has 10000+ unique items, zero cross-brand bundles, distinct store vs brand icons, and unified 4-meal snack search with snack tagging', () => {
  assert.ok(
    BUILTIN_FOOD_DB.length >= 10000,
    `expected >= 10000 builtin foods, got ${BUILTIN_FOOD_DB.length}`
  );

  const ids = new Set<string>();
  const names = new Set<string>();
  for (const item of BUILTIN_FOOD_DB) {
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

  // Rich depth across expanded stores & brands
  const allGrouped = groupFoodsByBrand(BUILTIN_FOOD_DB, { minGroupSize: 1 });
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

  // Every ice cream item is grouped inside its own store/brand card (zero stray ungrouped ice cream bundles)
  const iceItems = BUILTIN_FOOD_DB.filter((x) =>
    /冰淇淋|雪糕|冰棍|棒冰|冰棒|冰砖|甜筒|圣代|花筒|暴风雪|麦旋风|三色杯|碎冰冰/.test(x.name)
  );
  assert.ok(iceItems.length >= 80, `expected >= 80 ice cream items, got ${iceItems.length}`);
  const iceGrouped = groupFoodsByBrand(iceItems, { minGroupSize: 1 });
  assert.equal(
    iceGrouped.some((e) => e.kind === 'single'),
    false,
    'every ice cream SKU must belong to its own store/brand group'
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

  // Every store/brand in the full 2000+ catalog has >= 2 products
  const singleBrandsInFullDb = allGrouped.filter(
    (e) => e.kind === 'brand_group' && e.items.length < 2
  );
  assert.deepEqual(
    singleBrandsInFullDb.map((e) => (e.kind === 'brand_group' ? e.brand : '')),
    [],
    'every store/brand in BUILTIN_FOOD_DB should have >= 2 products'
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

test('country order is CN -> JP -> KR -> US -> GB (default CN) and between-meal times roll back to the previous meal', () => {
  assert.deepEqual(
    COUNTRY_STANDARDS.map((c) => c.code),
    ['CN', 'JP', 'KR', 'US', 'GB']
  );
  assert.equal(getCountryStandard().code, 'CN');

  // China: breakfast 06:30-09:00, lunch 11:30-13:30, dinner 17:30-19:30, late_night 21:00-23:30
  assert.equal(resolveMealTypeForTimeStr('CN', '06:30'), 'breakfast');
  assert.equal(resolveMealTypeForTimeStr('CN', '10:00'), 'breakfast'); // 两餐之间算上一餐（早餐）
  assert.equal(resolveMealTypeForTimeStr('CN', '11:29'), 'breakfast');
  assert.equal(resolveMealTypeForTimeStr('CN', '11:30'), 'lunch');
  assert.equal(resolveMealTypeForTimeStr('CN', '15:00'), 'lunch'); // 两餐之间算上一餐（午餐）
  assert.equal(resolveMealTypeForTimeStr('CN', '17:29'), 'lunch');
  assert.equal(resolveMealTypeForTimeStr('CN', '17:30'), 'dinner');
  assert.equal(resolveMealTypeForTimeStr('CN', '20:15'), 'dinner'); // 两餐之间算上一餐（晚餐）
  assert.equal(resolveMealTypeForTimeStr('CN', '21:00'), 'late_night');
  assert.equal(resolveMealTypeForTimeStr('CN', '00:30'), 'late_night');
  assert.equal(resolveMealTypeForTimeStr('CN', '04:00'), 'late_night'); // 凌晨 4 点算宵夜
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

test('3-section library taxonomy, 13 subcategories (no 快餐), brand cleanup, custom stores/brands, and serving copy helpers work cleanly', () => {
  assert.deepEqual(FOOD_LIBRARY_SECTIONS, ['门店精选', '品牌好物', '常规食饮']);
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

  // Every item in BUILTIN_FOOD_DB resolves cleanly to one of 3 sections and 13 subcategories
  for (const item of BUILTIN_FOOD_DB) {
    const sec = getFoodLibrarySection(item);
    const sub = getFoodSubCategory(item);
    assert.ok(FOOD_LIBRARY_SECTIONS.includes(sec), `invalid section ${sec} for ${item.id}`);
    assert.ok(FOOD_SUB_CATEGORIES.includes(sub), `invalid subCategory ${sub} for ${item.id}`);
  }

  // Supermarkets, convenience stores, and newly added physical stores stay under 门店精选
  for (const store of ['山姆', '盒马', '开市客', '全家', '罗森', '7-11', '玛莎百货', '无印良品', '胖东来', '吾饮良品']) {
    assert.equal(resolveBrandEntityKind(store), 'store', `${store} must be store`);
  }

  // Former leaky branded items from catalogOnline10k now group cleanly under their store/brand
  const grouped = groupFoodsByBrand(BUILTIN_FOOD_DB, { minGroupSize: 1 });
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
  const mixianHits = fuzzySearchFoods('米线', BUILTIN_FOOD_DB);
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
  assert.ok(fuzzySearchFoods('西蓝花', BUILTIN_FOOD_DB).some((f) => f.name.includes('西兰花')));
  assert.ok(fuzzySearchFoods('蓝梅', BUILTIN_FOOD_DB).some((f) => f.name.includes('蓝莓')));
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

test('global food catalog maintains accurate categories, g/ml units, official nutrition invariants, and clean empty-search UI', () => {
  // 1. 阿尔卑斯硬糖：去重后仅保留 3 款官方标签硬糖，全部归为零食 / 零食冰品 / g
  const alpenItems = BUILTIN_FOOD_DB.filter((f) => resolveFoodBrand(f) === '阿尔卑斯');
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
      BUILTIN_FOOD_DB.find((f) => f.id === idOrName) ??
      BUILTIN_FOOD_DB.find((f) => f.name === idOrName);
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
  const wzBarcode = BUILTIN_FOOD_DB.find((f) => f.barcode === '6920584471017')!;
  assert.equal(wzBarcode.per100g.kcal, 78);
  assert.equal(wzBarcode.per100g.protein, 2.4);
  assert.equal(wzBarcode.per100g.carbs, 10.0);
  assert.equal(wzBarcode.per100g.fat, 2.6);
  assert.equal(wzBarcode.per100g.sodiumMg, 50);

  const gqBarcode = BUILTIN_FOOD_DB.find((f) => f.barcode === '4710105044026')!;
  assert.equal(gqBarcode.per100g.kcal, 58);
  assert.equal(gqBarcode.per100g.sodiumMg, 42);

  const dbt = BUILTIN_FOOD_DB.find((f) => f.id === 'bp-snk-rabbit-candy')!;
  assert.equal(dbt.per100g.kcal, 430);
  assert.equal(dbt.per100g.sodiumMg, 59);
  assert.equal(BUILTIN_FOOD_DB.some((f) => f.id === 'e2-dbt-orig'), false);

  // 4. 全库 10,000+ 条目分类/单位/物理营养自洽性全局不变量
  const normNameSet = new Set<string>();
  for (const item of BUILTIN_FOOD_DB) {
    const norm = item.name.replace(/[\s·・\-（）()]/g, '').toLowerCase();
    assert.equal(normNameSet.has(norm), false, `duplicate normalized name: ${item.name} (${item.id})`);
    normNameSet.add(norm);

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

  // 5. 空搜索结果下不再渲染重复的底部「AI 查询“xxx”」按钮（顶部搜索栏右侧已有 AI 按钮）
  const foodLibSrc = readFileSync(new URL('../src/components/FoodLibraryModal.tsx', import.meta.url), 'utf8');
  const dietModalSrc = readFileSync(new URL('../src/components/DietModal.tsx', import.meta.url), 'utf8');
  assert.equal(foodLibSrc.includes('AI 查询“'), false, 'FoodLibraryModal should not render bottom AI 查询“xxx” button');
  assert.equal(dietModalSrc.includes('AI 查询“'), false, 'DietModal should not render bottom AI 查询“xxx” button');
});

test('SwipeablePager page target math, snap durations, and refreshed fonts/themes/layouts invariants hold', () => {
  // 距离过线翻页（>= 20% 屏宽）
  assert.equal(
    resolveSwipePageTarget({ currentIndex: 0, pageCount: 5, offsetX: -90, velocityX: -0.1, pageWidth: 390 }),
    1
  );
  assert.equal(
    resolveSwipePageTarget({ currentIndex: 2, pageCount: 5, offsetX: 85, velocityX: 0.1, pageWidth: 390 }),
    1
  );
  // 短距快甩翻页（>= 28px 且速度 >= 0.32 px/ms）
  assert.equal(
    resolveSwipePageTarget({ currentIndex: 1, pageCount: 5, offsetX: -36, velocityX: -0.65, pageWidth: 390 }),
    2
  );
  assert.equal(
    resolveSwipePageTarget({ currentIndex: 3, pageCount: 5, offsetX: 34, velocityX: 0.52, pageWidth: 390 }),
    2
  );
  // 未达阈值回弹当前页
  assert.equal(
    resolveSwipePageTarget({ currentIndex: 2, pageCount: 5, offsetX: -24, velocityX: -0.15, pageWidth: 390 }),
    2
  );
  assert.equal(
    resolveSwipePageTarget({ currentIndex: 2, pageCount: 5, offsetX: 40, velocityX: 0.15, pageWidth: 390 }),
    2
  );
  // 首尾页严格钳制不越界
  assert.equal(
    resolveSwipePageTarget({ currentIndex: 0, pageCount: 5, offsetX: 160, velocityX: 1.2, pageWidth: 390 }),
    0
  );
  assert.equal(
    resolveSwipePageTarget({ currentIndex: 4, pageCount: 5, offsetX: -160, velocityX: -1.2, pageWidth: 390 }),
    4
  );
  // 过渡时长收敛在 180–275ms
  const fastSnap = computePagerSnapDurationMs(220, 1.4);
  const gentleSnap = computePagerSnapDurationMs(360, 0.25);
  assert.ok(fastSnap >= 180 && fastSnap <= 275);
  assert.ok(gentleSnap >= fastSnap && gentleSnap <= 275);

  // 新文字风格、新配色与界面架构完整就位
  assert.equal(FONT_STYLES.length, 6);
  assert.deepEqual(
    FONT_STYLES.map((f) => f.name),
    ['系统默认', '小薇雅体', '趣墨圆体', '龙藏手书', '霞鹜漫黑', '锐数现代']
  );

  // 键盘大小 100% 对应旧版 125%，键位大小 100% 对应旧版 105%
  assert.equal(getEffectiveKeyboardScaleFactor(100), 1.25);
  assert.equal(getEffectiveKeyScaleFactor(100), 1.05);
  assert.ok(Math.abs(getEffectiveKeyboardScaleFactor(80) - 1.0) < 1e-9);
  assert.equal(UI_LAYOUTS.length, 9);
  assert.ok(UI_LAYOUTS.some((l) => l.id === 'aura_ring' && l.name === '层境浮坞'));
  assert.ok(UI_LAYOUTS.some((l) => l.id === 'side_rail' && l.name === '纵轴画廊'));
  assert.ok(UI_LAYOUTS.some((l) => l.id === 'top_deck' && l.name === '简报视窗'));
  assert.ok(UI_LAYOUTS.some((l) => l.id === 'mocha_ledger' && l.name === '脉动时序'));
  assert.ok(COLOR_THEMES.some((t) => t.id === 'pure_alabaster' && t.name === '杏仁奶霜'));
  assert.ok(COLOR_THEMES.some((t) => t.id === 'warm_sand' && t.name === '蜜桃奶昔'));
  assert.ok(COLOR_THEMES.some((t) => t.id === 'washi_ivory' && t.name === '云母灰影'));
  assert.ok(COLOR_THEMES.some((t) => t.id === 'apple_graphite' && t.name === '星海蓝曜'));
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
