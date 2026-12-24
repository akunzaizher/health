import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import type { FoodItem, UserProfile } from '../src/types/health';
import type { FoodCatalogManifest } from '../src/types/foodCatalog';
import { BUILTIN_FOOD_DB, isBeverageFoodItem } from '../src/data/foodDatabase';
import { DEFAULT_PROFILE } from '../src/services/storage';
import {
  isFoodLibraryExcludedBeverage,
  mergeCatalogDirectory,
  mergeDrinkCatalogDirectory,
} from '../src/services/foodCatalogLoader';
import {
  buildFavoriteIndexedList,
  sortDrinkLibrarySearchEntries,
  sortFoodLibrarySearchEntries,
} from '../src/utils/foodLibraryIndex';
import {
  BEVERAGE_TWO_CHAR_TAGS,
  getBeverageTwoCharTag,
  groupBeveragesForSearch,
} from '../src/utils/hydrationDrinks';
import {
  buildBeverageDayContext,
  computeBeverageNutriGrade,
  evaluateBeverageHealthCached,
  evaluateBeverageHealthForUser,
} from '../src/utils/beverageHealth';
import {
  buildFoodLibraryDayContext,
  evaluateFoodHealthCached,
} from '../src/utils/foodHealth';
import {
  buildFoodPinyinIndex,
  queryPinyinCandidatesRich,
} from '../src/data/pinyinDict';
import {
  calculateDailyHealthBudgets,
  calculateRecommendedServing,
  calculateScientificWaterTargetMl,
  getEffectiveTargets,
} from '../src/utils/nutrition';

const ADULT_PROFILE: UserProfile = {
  ...DEFAULT_PROFILE,
  countryCode: 'CN',
  gender: 'male',
  age: 28,
  heightCm: 175,
  weightKg: 68,
};

function makeDrink(overrides: Partial<FoodItem> & { id: string; name: string }): FoodItem {
  return {
    origin: '中国',
    category: '饮品',
    subCategory: '饮料',
    libraryCategory: '乳品饮品',
    mealScopes: ['breakfast', 'late_night'],
    isSnack: false,
    defaultServingG: 250,
    intlHealthyServingG: 250,
    per100g: {
      kcal: 0,
      kj: 0,
      protein: 0,
      carbs: 0,
      fat: 0,
      saturatedFat: 0,
      transFat: 0,
      sugar: 0,
      sodiumMg: 0,
    },
    ...overrides,
  };
}

test('getBeverageTwoCharTag assigns exact 2-char tags across tricky cases and all builtin beverages', () => {
  const validTags = new Set<string>(BEVERAGE_TWO_CHAR_TAGS);
  assert.deepEqual(BEVERAGE_TWO_CHAR_TAGS, ['乳饮', '茶饮', '咖啡', '果汁', '蔬汁', '奶茶', '饮料']);

  assert.equal(getBeverageTwoCharTag(makeDrink({ id: 't1', name: '瑞幸 厚乳拿铁（标准糖）', brand: '瑞幸' })), '咖啡');
  assert.equal(getBeverageTwoCharTag(makeDrink({ id: 't2', name: '霸王茶姬 伯牙绝弦（不另加糖）', brand: '霸王茶姬' })), '奶茶');
  assert.equal(getBeverageTwoCharTag(makeDrink({ id: 't3', name: '光明 莫斯利安2果3蔬酸奶', brand: '光明', subCategory: '乳品' })), '乳饮');
  assert.equal(getBeverageTwoCharTag(makeDrink({ id: 't4', name: '汇源 100%番茄汁', brand: '汇源' })), '蔬汁');
  assert.equal(getBeverageTwoCharTag(makeDrink({ id: 't5', name: '鲜榨无糖柠檬水' })), '果汁');
  assert.equal(getBeverageTwoCharTag(makeDrink({ id: 't6', name: '农夫山泉 东方树叶茉莉花茶', brand: '农夫山泉' })), '茶饮');
  assert.equal(getBeverageTwoCharTag(makeDrink({ id: 't7', name: '白开水' })), '饮料');
  assert.equal(getBeverageTwoCharTag(makeDrink({ id: 't8', name: '元气森林 0糖气泡水', brand: '元气森林' })), '饮料');
  assert.equal(getBeverageTwoCharTag(makeDrink({ id: 't9', name: '可口可乐 经典原味', brand: '可口可乐' })), '饮料');
  assert.equal(getBeverageTwoCharTag(makeDrink({ id: 't10', name: '芙丝 柠檬气泡水黄瓜', brand: '芙丝' })), '饮料');

  const builtinDrinks = BUILTIN_FOOD_DB.filter(isBeverageFoodItem);
  assert.ok(builtinDrinks.length > 100);
  for (const drink of builtinDrinks) {
    const tag = getBeverageTwoCharTag(drink);
    assert.ok(validTags.has(tag), `invalid 2-char tag "${tag}" for ${drink.name}`);
  }
});

test('Shanghai Nutri-Grade ABCD and 2023 Nutri-Score beverage grading handle water, dairy, sweeteners, sugar, and alcohol', () => {
  const plainWater = makeDrink({ id: 'w', name: '白开水' });
  const unsweetTea = makeDrink({
    id: 'tea',
    name: '农夫山泉 东方树叶乌龙茶',
    brand: '农夫山泉',
    per100g: { kcal: 0, kj: 0, protein: 0, carbs: 0, fat: 0, saturatedFat: 0, transFat: 0, sugar: 0, sodiumMg: 10 },
  });
  const skimMilk = makeDrink({
    id: 'milk',
    name: '脱脂纯牛奶',
    subCategory: '乳品',
    per100g: { kcal: 36, kj: 151, protein: 3.4, carbs: 4.9, fat: 0.2, saturatedFat: 0.1, transFat: 0, sugar: 4.8, sodiumMg: 45 },
  });
  const zeroSparkling = makeDrink({
    id: 'genki',
    name: '元气森林 0糖白桃味气泡水',
    brand: '元气森林',
    per100g: { kcal: 0, kj: 0, protein: 0, carbs: 3.8, fat: 0, saturatedFat: 0, transFat: 0, sugar: 0, sodiumMg: 10 },
  });
  const fullSugarCola = makeDrink({
    id: 'cola',
    name: '可口可乐 经典原味',
    brand: '可口可乐',
    per100g: { kcal: 43, kj: 180, protein: 0, carbs: 10.6, fat: 0, saturatedFat: 0, transFat: 0, sugar: 10.6, sodiumMg: 12 },
  });
  const ultraSweetTea = makeDrink({
    id: 'boba',
    name: '珍珠奶茶（全糖）',
    per100g: { kcal: 88, kj: 368, protein: 1.2, carbs: 14.5, fat: 2.8, saturatedFat: 2.6, transFat: 0.1, sugar: 12.2, sodiumMg: 48 },
  });
  const redWine = makeDrink({
    id: 'wine',
    name: '干红葡萄酒（13%vol）',
    per100g: { kcal: 85, kj: 356, protein: 0.1, carbs: 2.6, fat: 0, saturatedFat: 0, transFat: 0, sugar: 0.6, sodiumMg: 4 },
  });

  assert.equal(computeBeverageNutriGrade(plainWater).grade, 'A');
  assert.equal(computeBeverageNutriGrade(unsweetTea).grade, 'A');
  assert.equal(computeBeverageNutriGrade(skimMilk).grade, 'A');
  assert.equal(computeBeverageNutriGrade(zeroSparkling).hasSweetener, true);
  assert.equal(computeBeverageNutriGrade(zeroSparkling).grade, 'B');
  assert.equal(computeBeverageNutriGrade(fullSugarCola).grade, 'C');
  assert.equal(computeBeverageNutriGrade(ultraSweetTea).grade, 'D');
  assert.equal(computeBeverageNutriGrade(redWine).grade, 'D');
  assert.equal(computeBeverageNutriGrade(redWine).isAlcohol, true);
});

test('evaluateBeverageHealthForUser dynamically reacts to diet, exercise, BMI, age, and circadian hour', () => {
  const targets = getEffectiveTargets(ADULT_PROFILE);
  const sugaryDrink = makeDrink({
    id: 'cola-dyn',
    name: '可口可乐 经典原味',
    brand: '可口可乐',
    per100g: { kcal: 43, kj: 180, protein: 0, carbs: 10.6, fat: 0, saturatedFat: 0, transFat: 0, sugar: 10.6, sodiumMg: 12 },
  });
  const coffee = makeDrink({
    id: 'amer-dyn',
    name: '黑咖啡 / 美式（无糖）',
    per100g: { kcal: 2, kj: 8, protein: 0.1, carbs: 0.3, fat: 0, saturatedFat: 0, transFat: 0, sugar: 0, sodiumMg: 2 },
  });
  const plainWater = makeDrink({ id: 'w-dyn', name: '白开水' });

  const morningEmptyCtx = buildBeverageDayContext({
    profile: ADULT_PROFILE,
    targets,
    dayFoods: [],
    waterLogs: [],
    dayExercises: [],
    currentTimeStr: '09:30',
  });
  const heavyDietCtx = buildBeverageDayContext({
    profile: ADULT_PROFILE,
    targets,
    dayFoods: [
      {
        id: 'f1',
        date: '2026-12-24',
        time: '12:30',
        mealType: 'lunch',
        name: '高糖蛋糕餐',
        grams: 300,
        calories: Math.round(targets.calories * 0.98),
        protein: 45,
        carbs: 220,
        fat: 60,
        isSnack: true,
        per100g: { kcal: 300, kj: 1255, protein: 15, carbs: 70, fat: 20, sugar: 18, saturatedFat: 8, sodiumMg: 300 },
      },
    ],
    waterLogs: [],
    dayExercises: [],
    currentTimeStr: '13:00',
  });

  const morningCola = evaluateBeverageHealthForUser(sugaryDrink, morningEmptyCtx);
  const heavyDietCola = evaluateBeverageHealthForUser(sugaryDrink, heavyDietCtx);
  assert.ok(morningCola.recommendedMl >= heavyDietCola.recommendedMl);
  assert.equal(heavyDietCola.recommendedMl, 0);
  assert.equal(heavyDietCola.recommendedText, '今日不推荐');

  const morningCoffee = evaluateBeverageHealthForUser(coffee, morningEmptyCtx);
  assert.equal(morningCoffee.grade, 'A');
  assert.equal(morningCoffee.healthLabel, '健康');
  assert.ok(morningCoffee.recommendedMl >= 200);

  const eveningCtx = buildBeverageDayContext({
    profile: ADULT_PROFILE,
    targets,
    dayFoods: [],
    waterLogs: [],
    dayExercises: [],
    currentTimeStr: '19:30',
  });
  assert.equal(evaluateBeverageHealthForUser(coffee, eveningCtx).recommendedMl, 0);
  assert.equal(evaluateBeverageHealthForUser(coffee, eveningCtx).healthLabel, '慎饮');

  const minorProfile: UserProfile = { ...ADULT_PROFILE, age: 15 };
  const minorTargets = getEffectiveTargets(minorProfile);
  const minorCtx = buildBeverageDayContext({
    profile: minorProfile,
    targets: minorTargets,
    dayFoods: [],
    waterLogs: [],
    dayExercises: [],
    currentTimeStr: '10:00',
  });
  assert.equal(evaluateBeverageHealthForUser(coffee, minorCtx).recommendedMl, 0);

  // Exercise increases fluid target via global scientific hydration formula
  const restWater = calculateScientificWaterTargetMl({
    baseWaterMl: 2000,
    weightKg: 68,
    age: 28,
    burnedKcal: 0,
  });
  const activeWater = calculateScientificWaterTargetMl({
    baseWaterMl: 2000,
    weightKg: 68,
    age: 28,
    burnedKcal: 600,
    daySodiumMg: 1900,
    sodiumLimitMg: 2000,
  });
  assert.ok(activeWater > restWater);
  assert.equal(evaluateBeverageHealthForUser(plainWater, morningEmptyCtx).grade, 'A');

  // High BMI tightens WHO sugar budget
  const normalBudgets = calculateDailyHealthBudgets({
    profile: ADULT_PROFILE,
    targets,
    currentHour: 10,
  });
  const obeseProfile: UserProfile = { ...ADULT_PROFILE, weightKg: 98, heightCm: 175 };
  const obeseBudgets = calculateDailyHealthBudgets({
    profile: obeseProfile,
    targets: getEffectiveTargets(obeseProfile),
    currentHour: 10,
  });
  assert.equal(obeseBudgets.isWeightLossOrHighBmi, true);
  assert.ok(obeseBudgets.idealFreeSugarG <= normalBudgets.idealFreeSugarG);
});

test('calculateRecommendedServing respects optional microLimits for sugar, satFat, and sodium', () => {
  const base = calculateRecommendedServing(
    { kcal: 100, kj: 418, protein: 2, carbs: 20, fat: 2, sugar: 15, saturatedFat: 1.5, sodiumMg: 100 },
    { calories: 800, protein: 60, carbs: 120, fat: 40 },
    true,
    200
  );
  const limited = calculateRecommendedServing(
    { kcal: 100, kj: 418, protein: 2, carbs: 20, fat: 2, sugar: 15, saturatedFat: 1.5, sodiumMg: 100 },
    { calories: 800, protein: 60, carbs: 120, fat: 40 },
    true,
    200,
    undefined,
    { remainingSugarG: 9 }
  );
  assert.ok(limited.recommendedGrams < base.recommendedGrams);
  assert.ok(limited.recommendedGrams <= 60);
});

test('search tier ordering strictly enforces 门店精选>品牌好物>常规食品 and 品牌好物>常规饮品', () => {
  const foodEntries = [
    { kind: 'single' as const, id: 'reg-1' },
    { kind: 'brand_group' as const, brandKind: 'brand' as const, id: 'brand-1' },
    { kind: 'brand_group' as const, brandKind: 'store' as const, id: 'store-1' },
    { kind: 'single' as const, id: 'reg-2' },
    { kind: 'brand_group' as const, brandKind: 'store' as const, id: 'store-2' },
    { kind: 'brand_group' as const, brandKind: 'brand' as const, id: 'brand-2' },
  ];
  assert.deepEqual(
    sortFoodLibrarySearchEntries(foodEntries).map((e) => e.id),
    ['store-1', 'store-2', 'brand-1', 'brand-2', 'reg-1', 'reg-2']
  );

  const drinkEntries = [
    { kind: 'single' as const, id: 'd-reg-1' },
    { kind: 'brand_group' as const, id: 'd-brand-1' },
    { kind: 'single' as const, id: 'd-reg-2' },
    { kind: 'brand_group' as const, id: 'd-brand-2' },
  ];
  assert.deepEqual(
    sortDrinkLibrarySearchEntries(drinkEntries).map((e) => e.id),
    ['d-brand-1', 'd-brand-2', 'd-reg-1', 'd-reg-2']
  );

  // groupBeveragesForSearch merges store + brand items of same brand (e.g. 星巴克) into 1 brand_group before regulars
  const grouped = groupBeveragesForSearch([
    makeDrink({ id: 'g-reg', name: '白开水' }),
    makeDrink({ id: 'g-sb1', name: '星巴克 冰美式', brand: '星巴克', brandKind: 'store' }),
    makeDrink({ id: 'g-sb2', name: '星巴克 瓶装拿铁', brand: '星巴克', brandKind: 'brand' }),
  ]);
  assert.equal(grouped.length, 2);
  assert.equal(grouped[0].kind, 'brand_group');
  assert.equal((grouped[0] as Extract<typeof grouped[number], { kind: 'brand_group' }>).brand, '星巴克');
  assert.equal((grouped[0] as Extract<typeof grouped[number], { kind: 'brand_group' }>).count, 2);
  assert.equal(grouped[1].kind, 'single');
});

test('mergeDrinkCatalogDirectory builds instant 品牌好物 + 常规饮品 directory with A-Z and favorite sorting', () => {
  const manifest = JSON.parse(
    fs.readFileSync('public/food-data/manifest.json', 'utf8')
  ) as FoodCatalogManifest;
  assert.ok(Array.isArray(manifest.drinkBrands) && manifest.drinkBrands.length > 50);

  const coreBevs = BUILTIN_FOOD_DB.filter(isBeverageFoodItem);
  const dir = mergeDrinkCatalogDirectory(coreBevs, manifest, { chineseBrandsOnly: true });
  assert.ok(dir.brands.length >= 100);
  assert.ok(dir.regulars.length >= 20);
  for (const reg of dir.regulars) {
    assert.equal(isBeverageFoodItem(reg), true);
  }

  const indexed = buildFavoriteIndexedList(dir.brands, {
    getSortName: (b) => b.brand,
    isFavorite: (b) => b.brand === '农夫山泉',
    alreadySorted: true,
  });
  assert.equal(indexed.rows[0].sectionKey, '★');
  assert.equal(indexed.rows[0].item.brand, '农夫山泉');
  assert.equal(indexed.favoriteCount, 1);
});

test('evaluateFoodHealthCached and evaluateBeverageHealthCached return consistent cached results', () => {
  const targets = getEffectiveTargets(ADULT_PROFILE);
  const ctx = buildFoodLibraryDayContext({
    profile: ADULT_PROFILE,
    targets,
    dayFoods: [],
    dayExercises: [],
    currentTimeStr: '10:00',
  });
  const chickenBreast = BUILTIN_FOOD_DB.find((f) => f.id === 'chicken-breast') ?? makeDrink({
    id: 'solid-chk',
    name: '水煮鸡胸肉',
    category: '蛋白质',
    subCategory: '肉禽',
    libraryCategory: '肉蛋蔬果',
    per100g: { kcal: 133, kj: 556, protein: 24.6, carbs: 1.5, fat: 3.1, saturatedFat: 0.9, transFat: 0, sugar: 0, sodiumMg: 65 },
    defaultServingG: 150,
    intlHealthyServingG: 150,
    giLevel: 'low',
  });
  const res1 = evaluateFoodHealthCached(chickenBreast, ctx);
  const res2 = evaluateFoodHealthCached(chickenBreast, ctx);
  assert.equal(res1, res2);
  assert.equal(res1.unit, 'g');
  assert.equal(res1.grade, 'A');
  assert.equal(res1.healthLabel, '健康');
  assert.ok(res1.recommendedAmount > 0);
  assert.ok(res1.recommendedText.startsWith('推荐 '));

  const cola = makeDrink({
    id: 'bev-cache-cola',
    name: '可口可乐 经典原味',
    brand: '可口可乐',
    per100g: { kcal: 43, kj: 180, protein: 0, carbs: 10.6, fat: 0, saturatedFat: 0, transFat: 0, sugar: 10.6, sodiumMg: 12 },
  });
  const bev1 = evaluateBeverageHealthCached(cola, ctx.beverageCtx);
  const bev2 = evaluateBeverageHealthCached(cola, ctx.beverageCtx);
  assert.equal(bev1, bev2);
  const deleg = evaluateFoodHealthCached(cola, ctx);
  assert.equal(deleg.unit, 'ml');
  assert.equal(deleg.recommendedAmount, bev1.recommendedMl);
  assert.equal(deleg.recommendedText, bev1.recommendedText);
});

test('bucketed queryPinyinCandidatesRich returns accurate hits across single, full, initial, and hybrid pinyin', () => {
  const index = buildFoodPinyinIndex(BUILTIN_FOOD_DB.slice(0, 120));
  const checkHas = (py: string, expected: string) => {
    const hits = queryPinyinCandidatesRich(py, index, 40).map((c) => c.text);
    assert.ok(hits.length > 0, `expected hits for "${py}"`);
    assert.ok(hits.includes(expected), `expected "${expected}" in hits for "${py}", got ${hits.slice(0, 8).join(',')}`);
  };
  checkHas('n', '牛');
  checkHas('mala', '麻辣烫');
  checkHas('xlh', '西兰花');
  checkHas('naicha', '奶茶');
  checkHas('kafei', '咖啡');
  checkHas('biangbiangmian', '\u{30EDD}\u{30EDD}面');
  const fyuHits = queryPinyinCandidatesRich('fyu', index, 40).map((c) => c.text);
  assert.ok(fyuHits.length > 0);
});

test('mergeCatalogDirectory with excludeBeverages hides pure beverage brands and regular drinks from 食品库', () => {
  const manifest = JSON.parse(
    fs.readFileSync('public/food-data/manifest.json', 'utf8')
  ) as FoodCatalogManifest;

  const foodDir = mergeCatalogDirectory(BUILTIN_FOOD_DB, manifest, {
    chineseBrandsOnly: true,
    excludeBeverages: true,
  });

  const allBrandNames = new Set([
    ...foodDir.stores.map((s) => s.brand),
    ...foodDir.brands.map((b) => b.brand),
  ]);

  for (const pureDrinkBrand of ['百岁山', '农夫山泉', '可口可乐', '喜茶', '霸王茶姬']) {
    assert.equal(
      allBrandNames.has(pureDrinkBrand),
      false,
      `expected pure beverage brand "${pureDrinkBrand}" to be excluded from 食品库`
    );
  }

  for (const reg of foodDir.regulars) {
    assert.equal(
      isFoodLibraryExcludedBeverage(reg),
      false,
      `expected regular item "${reg.name}" in 食品库 to be non-beverage`
    );
  }

  const rawDir = mergeCatalogDirectory(BUILTIN_FOOD_DB, manifest, {
    chineseBrandsOnly: true,
  });
  const starbucksFood = foodDir.stores.find((s) => s.brand === '星巴克');
  const starbucksAll = rawDir.stores.find((s) => s.brand === '星巴克');
  assert.ok(starbucksFood && starbucksAll);
  assert.ok(starbucksFood.count > 0 && starbucksFood.count < starbucksAll.count);

  const samsFood = foodDir.stores.find((s) => s.brand === '山姆');
  const samsAll = rawDir.stores.find((s) => s.brand === '山姆');
  assert.ok(samsFood && samsAll);
  assert.ok(samsFood.count > 0 && samsFood.count < samsAll.count);

  assert.equal(
    isFoodLibraryExcludedBeverage(
      makeDrink({ id: 'coke-en', name: '可口可乐 能量', brand: '可口可乐', category: '主食', subCategory: '主食', libraryCategory: '主食菜肴' })
    ),
    true
  );
  assert.equal(
    isFoodLibraryExcludedBeverage(
      makeDrink({ id: 'baisui', name: '百岁山 饮用天然矿泉水', brand: '百岁山' })
    ),
    true
  );
  assert.equal(
    isFoodLibraryExcludedBeverage(
      makeDrink({ id: 'nf', name: '农夫山泉 饮用天然水', brand: '农夫山泉' })
    ),
    true
  );
  assert.equal(
    isFoodLibraryExcludedBeverage(
      makeDrink({ id: 'bks', name: '白开水', brand: undefined })
    ),
    true
  );
  assert.equal(
    isFoodLibraryExcludedBeverage(
      makeDrink({
        id: 'sbx-croissant',
        name: '星巴克 牛肉可颂',
        brand: '星巴克',
        category: '主食',
        subCategory: '烘焙',
        libraryCategory: '主食菜肴',
      })
    ),
    false
  );
  assert.equal(
    isFoodLibraryExcludedBeverage(
      makeDrink({
        id: 'solid-chicken',
        name: '鸡胸肉',
        brand: undefined,
        category: '蛋白质',
        subCategory: '肉禽',
        libraryCategory: '肉蛋蔬果',
      })
    ),
    false
  );
});
