import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDynamicMetabolicEstimate,
  getEffectiveTargets,
} from '../src/utils/nutrition';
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
  compareFoodNamesByPinyin,
  fuzzySearchFoods,
  getDynamicMealSuggestions,
  getFoodLibraryCategory,
  getFoodPoolForMeal,
  groupFoodsByBrand,
  isFoodItemSnack,
  normalizeFoodLibraryCategory,
  resolveBrandEntityKind,
  resolveFoodBrand,
  stripBrandPrefixFromName,
} from '../src/data/foodDatabase';
import { DEFAULT_PROFILE } from '../src/services/storage';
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
    const defaultSuggestions = getDynamicMealSuggestions(meal, [], [], 3, 1);
    assert.equal(
      defaultSuggestions.some((s) => isFoodItemSnack(s.item)),
      false,
      `${meal} default unsearched recommendations should remain regular foods`
    );
  }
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
  assert.ok(getCount('Costco') >= 100);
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
