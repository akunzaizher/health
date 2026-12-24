import test from 'node:test';
import assert from 'node:assert/strict';
import type { DailyBodyMetric } from '../src/types/health';
import {
  clampSleepArcEndpoint,
  describeSleepArcPath,
  dialAngleDegToMinutes,
  formatMinutesToTimeStr,
  isAngleWithinClockwiseArc,
  minutesToDialAngleDeg,
  mlToWaterRulerSlot,
  msUntilNextMinute,
  parseTimeStrSafe,
  pointerRatioToDiscreteLevel,
  pointerToDialAngleDeg,
  polarToCartesian,
  resolveWaterRulerMagneticSlot,
  shiftSleepInterval,
  snapWaterMl,
  WATER_RULER_MIN_OFFSET_SLOTS,
  waterRulerSlotToMl,
} from '../src/utils/rhythmControlsMath';
import { normalizeRefreshRateHz } from '../src/services/vsyncScheduler';
import { replayBackgroundBleScaleEvents } from '../src/services/bleScaleProtocol';
import { updateBowelLogTime, updateUrineLogTime } from '../src/utils/toiletHealth';
import {
  BUILTIN_FOOD_DB,
  getDynamicMealSuggestions,
  getFoodLibrarySection,
  getFoodPoolForMeal,
  getFoodSubCategory,
  isBeverageFoodItem,
  resolveFoodBrand,
} from '../src/data/foodDatabase';
import {
  appendWaterLogEntry,
  getWaterTemperatureLabel,
  normalizeWaterLogs,
} from '../src/utils/hydration';
import {
  classifyBeverageCategory,
  getDefaultDrinkForCategory,
  getHydrationBeveragePool,
  WATER_DRINK_CATEGORIES,
} from '../src/utils/hydrationDrinks';
import { findWaterVesselByMl, PRESET_WATER_CUPS } from '../src/services/storage';
import { calcNrvPct, GB28050_NRV, resolveNutritionFacts } from '../src/utils/nutritionLabel';
import { resolveServingUnit } from '../src/utils/servingCopy';
import { shouldCommitSwipeRightBack } from '../src/utils/useSwipeRightBack';

test('rhythmControlsMath maps 24h dial angles and times consistently around the clock', () => {
  assert.equal(minutesToDialAngleDeg(0), 0);
  assert.equal(minutesToDialAngleDeg(6 * 60), 90);
  assert.equal(minutesToDialAngleDeg(12 * 60), 180);
  assert.equal(minutesToDialAngleDeg(18 * 60), 270);
  assert.equal(minutesToDialAngleDeg(23 * 60 + 45), 356.25);

  assert.equal(dialAngleDegToMinutes(0, 5), 0);
  assert.equal(dialAngleDegToMinutes(90, 5), 360);
  assert.equal(dialAngleDegToMinutes(180, 5), 720);
  assert.equal(dialAngleDegToMinutes(270, 5), 1080);
  assert.equal(dialAngleDegToMinutes(356.25, 5), 23 * 60 + 45);
  assert.equal(dialAngleDegToMinutes(359.9, 5), 0);

  // 12 o'clock (0, -r) -> 0 deg, 3 o'clock (r, 0) -> 90 deg, 6 o'clock (0, r) -> 180 deg, 9 o'clock (-r, 0) -> 270 deg
  assert.equal(Math.round(pointerToDialAngleDeg(0, -100)), 0);
  assert.equal(Math.round(pointerToDialAngleDeg(100, 0)), 90);
  assert.equal(Math.round(pointerToDialAngleDeg(0, 100)), 180);
  assert.equal(Math.round(pointerToDialAngleDeg(-100, 0)), 270);

  const top = polarToCartesian(110, 110, 82, 0);
  assert.equal(Math.round(top.x), 110);
  assert.equal(Math.round(top.y), 28);

  assert.equal(parseTimeStrSafe('23:45'), 23 * 60 + 45);
  assert.equal(parseTimeStrSafe('bad', 420), 420);
  assert.equal(formatMinutesToTimeStr(23 * 60 + 45), '23:45');
  assert.equal(formatMinutesToTimeStr(-60), '23:00');
});

test('describeSleepArcPath handles overnight sleep, daytime nap, and near-360° safety clamp', () => {
  // 23:00 (345 deg) -> 07:00 (105 deg): 8h = 120 deg
  const nightArc = describeSleepArcPath(110, 110, 82, minutesToDialAngleDeg(23 * 60), minutesToDialAngleDeg(7 * 60));
  assert.equal(Math.round(nightArc.sweepDeg), 120);
  assert.match(nightArc.d, /^M .+ A 82 82 0 0 1 .+$/);

  // 13:00 -> 13:30: 30m = 7.5 deg
  const napArc = describeSleepArcPath(110, 110, 82, minutesToDialAngleDeg(13 * 60), minutesToDialAngleDeg(13 * 60 + 30));
  assert.equal(Math.round(napArc.sweepDeg * 10) / 10, 7.5);
  assert.match(napArc.d, /^M .+ A 82 82 0 0 1 .+$/);

  // Near 360 deg must clamp to 359.5 deg to prevent collapsed SVG arc
  const fullArc = describeSleepArcPath(110, 110, 82, 90, 89.9);
  assert.equal(fullArc.sweepDeg, 359.5);
  assert.match(fullArc.d, /A 82 82 0 1 1/);

  // Zero sweep returns empty path
  const emptyArc = describeSleepArcPath(110, 110, 82, 90, 90.1);
  assert.equal(emptyArc.d, '');
  assert.equal(emptyArc.sweepDeg, 0);

  // Hit-testing clockwise arc across midnight
  assert.equal(isAngleWithinClockwiseArc(0, 345, 105), true);
  assert.equal(isAngleWithinClockwiseArc(180, 345, 105), false);
});

test('shiftSleepInterval and clampSleepArcEndpoint preserve duration and prevent invalid arcs', () => {
  // Overnight shift forward by +90 min preserves 8h duration across midnight
  const shifted = shiftSleepInterval(23 * 60, 7 * 60, 90, 5);
  assert.equal(formatMinutesToTimeStr(shifted.bedMin), '00:30');
  assert.equal(formatMinutesToTimeStr(shifted.wakeMin), '08:30');

  // Shift backward preserves duration
  const shiftedBack = shiftSleepInterval(0 * 60 + 30, 8 * 60 + 30, -60, 5);
  assert.equal(formatMinutesToTimeStr(shiftedBack.bedMin), '23:30');
  assert.equal(formatMinutesToTimeStr(shiftedBack.wakeMin), '07:30');

  // Dragging wake handle within 5m of bed clamps to minimum 15m
  assert.equal(clampSleepArcEndpoint('wake', 13 * 60 + 5, 13 * 60, 15, 18 * 60), 13 * 60 + 15);
  // Dragging wake handle past 18h (e.g. 08:00 = 19h after 13:00) clamps cleanly to 18h max (07:00)
  assert.equal(clampSleepArcEndpoint('wake', 8 * 60, 13 * 60, 15, 18 * 60), 7 * 60);
  // Dragging wake handle just before bed (12:30) is closer to minBound (13:15) than maxBound (07:00)
  assert.equal(clampSleepArcEndpoint('wake', 12 * 60 + 30, 13 * 60, 15, 18 * 60), 13 * 60 + 15);
  // Dragging bed handle too close to wake clamps to wake - 15m
  assert.equal(clampSleepArcEndpoint('bed', 6 * 60 + 55, 7 * 60, 15, 18 * 60), 6 * 60 + 45);
  // Dragging bed handle past 18h before wake (12:00 = 19h before 07:00) clamps to wake - 18h (13:00)
  assert.equal(clampSleepArcEndpoint('bed', 12 * 60, 7 * 60, 15, 18 * 60), 13 * 60);
  // Dragging bed handle just after wake (08:00) is closer to minBound (06:45) than maxBound (13:00)
  assert.equal(clampSleepArcEndpoint('bed', 8 * 60, 7 * 60, 15, 18 * 60), 6 * 60 + 45);
  // Valid overnight bedtime stays unchanged
  assert.equal(clampSleepArcEndpoint('bed', 23 * 60 + 30, 7 * 60, 15, 18 * 60), 23 * 60 + 30);
});

test('snapWaterMl supports 2000ml jug and pointerRatioToDiscreteLevel uses equal-width buckets', () => {
  assert.equal(snapWaterMl(362, 25, 1000, 25), 350);
  assert.equal(snapWaterMl(363, 25, 1000, 25), 375);
  assert.equal(snapWaterMl(0, 25, 1000, 25), 25);
  assert.equal(snapWaterMl(1890, 25, 2000, 25), 1900);
  assert.equal(snapWaterMl(2400, 25, 2000, 25), 2000);

  // Urine 1..8 equal buckets
  assert.equal(pointerRatioToDiscreteLevel(-0.2, 1, 8), 1);
  assert.equal(pointerRatioToDiscreteLevel(0, 1, 8), 1);
  assert.equal(pointerRatioToDiscreteLevel(0.124, 1, 8), 1);
  assert.equal(pointerRatioToDiscreteLevel(0.125, 1, 8), 2);
  assert.equal(pointerRatioToDiscreteLevel(0.99, 1, 8), 8);
  assert.equal(pointerRatioToDiscreteLevel(1.2, 1, 8), 8);

  // Bristol 1..7 equal buckets
  assert.equal(pointerRatioToDiscreteLevel(0, 1, 7), 1);
  assert.equal(pointerRatioToDiscreteLevel(0.5, 1, 7), 4);
  assert.equal(pointerRatioToDiscreteLevel(1, 1, 7), 7);
});

test('updateUrineLogTime and updateBowelLogTime sort chronologically and resync urine summary fields', () => {
  const base: DailyBodyMetric = {
    date: '2026-12-24',
    waterMl: 1000,
    urineLogs: [
      { id: 'u1', time: '08:00', colorLevel: 2 },
      { id: 'u2', time: '12:00', colorLevel: 5, symptoms: ['foamy'] },
    ],
    urinationCount: 2,
    urineColorLevel: 5,
    urineSymptoms: ['foamy'],
    bowelLogs: [
      { id: 'b1', time: '07:30', form: 'ideal_smooth', bristolType: 4, color: 'normal_brown', feeling: 'comfortable' },
      { id: 'b2', time: '16:00', form: 'soft_mushy', bristolType: 6, color: 'dark_brown', feeling: 'urgent' },
    ],
  };

  // Move u1 after u2 -> u1 becomes latest urineColorLevel (2), symptoms union still contains foamy
  const urineUpdated = updateUrineLogTime(base, 'u1', '14:30');
  assert.deepEqual(
    urineUpdated.urineLogs?.map((u) => [u.id, u.time]),
    [
      ['u2', '12:00'],
      ['u1', '14:30'],
    ]
  );
  assert.equal(urineUpdated.urinationCount, 2);
  assert.equal(urineUpdated.urineColorLevel, 2);
  assert.deepEqual(urineUpdated.urineSymptoms, ['foamy']);

  // Move b2 before b1 -> re-sorts chronologically
  const bowelUpdated = updateBowelLogTime(base, 'b2', '06:15');
  assert.deepEqual(
    bowelUpdated.bowelLogs?.map((b) => [b.id, b.time]),
    [
      ['b2', '06:15'],
      ['b1', '07:30'],
    ]
  );

  // Unknown id returns metric unchanged
  assert.equal(updateUrineLogTime(base, 'missing', '10:00'), base);
  assert.equal(updateBowelLogTime(base, 'missing', '10:00'), base);
});

test('msUntilNextMinute stays within [50, 60050]', () => {
  assert.equal(msUntilNextMinute(0), 60_050);
  assert.equal(msUntilNextMinute(59_999), 51);
  assert.equal(msUntilNextMinute(30_000), 30_050);
  const nowWait = msUntilNextMinute();
  assert.ok(nowWait >= 50 && nowWait <= 60_050);
});

test('GB 28050-2025 nutrition facts table resolves 8 exact rows, official NRV%, and constraints', () => {
  assert.equal(calcNrvPct(8400, GB28050_NRV.energyKj), 100);
  assert.equal(calcNrvPct(30, GB28050_NRV.proteinG), 50);
  assert.equal(calcNrvPct(10, GB28050_NRV.saturatedFatG), 50);
  assert.equal(calcNrvPct(200, GB28050_NRV.sodiumMg), 10);

  const water = BUILTIN_FOOD_DB.find((f) => f.id === 'water-boiled')!;
  const waterFacts = resolveNutritionFacts(water);
  assert.equal(waterFacts.per100Label, '每100ml');
  assert.deepEqual(
    waterFacts.rows.map((r) => r.label),
    ['能量', '蛋白质', '脂肪', '— 饱和脂肪', '— 反式脂肪(酸)', '碳水化合物', '— 糖', '钠']
  );
  assert.equal(waterFacts.rows[4].nrvPctText, '—');
  assert.equal(waterFacts.rows[6].nrvPctText, '—');
  assert.equal(waterFacts.values.kj, 0);
  assert.equal(waterFacts.values.saturatedFat, 0);
  assert.equal(waterFacts.values.transFat, 0);
  assert.equal(waterFacts.values.sugar, 0);

  const coke = BUILTIN_FOOD_DB.find((f) => f.id === 'snack-cola')!;
  const cokeFacts = resolveNutritionFacts(coke);
  assert.equal(cokeFacts.values.sugar, 10.6);
  assert.equal(cokeFacts.values.saturatedFat, 0);
  assert.equal(cokeFacts.values.transFat, 0);

  const lays = BUILTIN_FOOD_DB.find((f) => f.id === 'snack-lays')!;
  const laysFacts = resolveNutritionFacts(lays);
  assert.equal(laysFacts.values.saturatedFat, 17.5);
  assert.equal(laysFacts.values.sugar, 1.1);

  const oreo = BUILTIN_FOOD_DB.find((f) => f.id === 'snack-oreo')!;
  const oreoFacts = resolveNutritionFacts(oreo);
  assert.equal(oreoFacts.values.saturatedFat, 10.3);
  assert.equal(oreoFacts.values.sugar, 37);

  for (const item of BUILTIN_FOOD_DB) {
    const facts = resolveNutritionFacts(item);
    assert.equal(facts.rows.length, 8);
    assert.ok(facts.values.saturatedFat <= facts.values.fat + 0.01, `${item.id}: satFat > fat`);
    assert.ok(facts.values.sugar <= facts.values.carbs + 0.01, `${item.id}: sugar > carbs`);
  }
});

test('regular waters and branded water lines exist in correct sections with ml units', () => {
  for (const name of ['白开水', '凉白开', '矿泉水', '纯净水', '饮用天然水', '无糖苏打水', '无糖气泡水']) {
    const hit = BUILTIN_FOOD_DB.find((f) => !resolveFoodBrand(f) && f.name === name);
    assert.ok(hit, `missing regular water: ${name}`);
    assert.equal(getFoodLibrarySection(hit), '常规食品');
    assert.equal(getFoodSubCategory(hit), '饮料');
    assert.equal(resolveServingUnit(hit), 'ml');
    assert.equal(hit.per100g.kcal, 0);
  }

  for (const brand of ['农夫山泉', '百岁山', '怡宝', '景田', '娃哈哈', '今麦郎', '康师傅', '昆仑山', '依云', '纯悦', '冰露', '恒大冰泉']) {
    const items = BUILTIN_FOOD_DB.filter(
      (f) => resolveFoodBrand(f) === brand && getFoodSubCategory(f) === '饮料'
    );
    assert.ok(items.length >= 1, `missing water brand items: ${brand}`);
    assert.equal(getFoodLibrarySection(items[0]), '品牌好物');
    assert.equal(resolveServingUnit(items[0]), 'ml');
  }
});

test('beverages are isolated into hydration and excluded from all DietModal meal pools', () => {
  const rice = BUILTIN_FOOD_DB.find((f) => f.id === 'rice-white')!;
  const egg = BUILTIN_FOOD_DB.find((f) => f.id === 'egg-boiled')!;
  const cheese = BUILTIN_FOOD_DB.find((f) => f.id === 'd2-pres-cheese')!;
  const greek = BUILTIN_FOOD_DB.find((f) => f.id === 'greek-yogurt')!;
  const magnum = BUILTIN_FOOD_DB.find((f) => f.id === 'bp-ic-magnum-classic')!;
  const water = BUILTIN_FOOD_DB.find((f) => f.id === 'water-boiled')!;
  const milk = BUILTIN_FOOD_DB.find((f) => f.id === 'milk-pure')!;
  const coke = BUILTIN_FOOD_DB.find((f) => f.id === 'snack-cola')!;

  assert.equal(isBeverageFoodItem(rice), false);
  assert.equal(isBeverageFoodItem(egg), false);
  assert.equal(isBeverageFoodItem(cheese), false);
  assert.equal(isBeverageFoodItem(greek), false);
  assert.equal(isBeverageFoodItem(magnum), false);
  assert.equal(isBeverageFoodItem(water), true);
  assert.equal(isBeverageFoodItem(milk), true);
  assert.equal(isBeverageFoodItem(coke), true);

  for (const meal of ['breakfast', 'lunch', 'dinner', 'late_night', 'snack'] as const) {
    const pool = getFoodPoolForMeal(meal, []);
    assert.equal(
      pool.some((item) => isBeverageFoodItem(item)),
      false,
      `${meal} pool must exclude all beverages`
    );
    const suggestions = getDynamicMealSuggestions(meal, [], [], 5);
    assert.equal(
      suggestions.some((s) => isBeverageFoodItem(s.item)),
      false,
      `${meal} suggestions must exclude all beverages`
    );
  }

  const bevPool = getHydrationBeveragePool([]);
  const seenCats = new Set(bevPool.map((item) => classifyBeverageCategory(item)));
  for (const cat of WATER_DRINK_CATEGORIES) {
    assert.ok(seenCats.has(cat.id), `hydration pool missing category: ${cat.id}`);
  }
});

test('hydration logs default temperature to room and preserve beverage metadata + 2000ml snap', () => {
  const base: DailyBodyMetric = { date: '2026-12-24', waterMl: 0 };
  const addedDefault = appendWaterLogEntry(base, {
    id: 'w1',
    ml: 550,
    time: '09:30',
    drinkCategory: 'plain_water',
    drinkName: '白开水',
  });
  assert.equal(addedDefault.entry?.temperature, 'room');
  assert.equal(getWaterTemperatureLabel(addedDefault.entry?.temperature), '室温');

  const addedIced = appendWaterLogEntry(addedDefault.metric, {
    id: 'w2',
    ml: 330,
    time: '14:15',
    drinkCategory: 'soda_sports',
    drinkName: '可口可乐',
    drinkBrand: '可口可乐',
    temperature: 'iced',
    calories: 142,
    sugar: 35,
    linkedFoodLogId: 'food-water-w2',
  });
  assert.equal(addedIced.entry?.temperature, 'iced');
  assert.equal(getWaterTemperatureLabel(addedIced.entry?.temperature), '冰水');
  assert.equal(addedIced.entry?.calories, 142);

  const normalized = normalizeWaterLogs([
    { id: 'old-1', time: '08:00', ml: 250 },
    addedIced.entry,
  ]);
  assert.equal(normalized?.[0].temperature, 'room');
  assert.equal(normalized?.[1].temperature, 'iced');
  assert.equal(normalized?.[1].linkedFoodLogId, 'food-water-w2');

  assert.equal(snapWaterMl(330, 10, 2000, 10), 330);
  assert.equal(snapWaterMl(550, 10, 2000, 10), 550);
  assert.equal(snapWaterMl(570, 10, 2000, 10), 570);
  assert.equal(snapWaterMl(2000, 10, 2000, 10), 2000);
  assert.equal(shouldCommitSwipeRightBack({ offsetX: 80, velocityX: 0.1 }), true);
  assert.equal(shouldCommitSwipeRightBack({ offsetX: 40, velocityX: 0.55 }), true);
  assert.equal(shouldCommitSwipeRightBack({ offsetX: 28, velocityX: 0.2 }), false);
  assert.equal(shouldCommitSwipeRightBack({ offsetX: 50, velocityX: 0.2 }), false);
  assert.equal(shouldCommitSwipeRightBack({ offsetX: 26, velocityX: 0.4 }), true);
});

test('15 preset water vessels stay strictly ascending (>=50ml gap) with legacy IDs, lookup, and category defaults', () => {
  assert.equal(PRESET_WATER_CUPS.length, 15);
  assert.equal(PRESET_WATER_CUPS[0].capacityMl, 50);
  assert.equal(PRESET_WATER_CUPS[PRESET_WATER_CUPS.length - 1].capacityMl, 2000);

  for (let i = 1; i < PRESET_WATER_CUPS.length; i++) {
    const gap = PRESET_WATER_CUPS[i].capacityMl - PRESET_WATER_CUPS[i - 1].capacityMl;
    assert.ok(
      gap >= 50,
      `vessel gap too small between ${PRESET_WATER_CUPS[i - 1].id} and ${PRESET_WATER_CUPS[i].id}: ${gap}`
    );
  }

  const legacyIds = [
    'cup-paper-180',
    'cup-glass-250',
    'cup-mug-350',
    'cup-coffee-400',
    'cup-thermos-500',
    'cup-bottle-550',
    'cup-straw-600',
    'cup-sport-750',
    'cup-jug-2000',
  ];
  const ids = new Set(PRESET_WATER_CUPS.map((v) => v.id));
  for (const id of legacyIds) {
    assert.ok(ids.has(id), `missing legacy vessel id: ${id}`);
  }

  assert.equal(findWaterVesselByMl(500)?.name, '保温杯');
  assert.equal(findWaterVesselByMl(550)?.name, '矿泉水瓶');
  assert.equal(findWaterVesselByMl(504), undefined);
  assert.equal(findWaterVesselByMl(504, 6)?.name, '保温杯');
  assert.equal(findWaterVesselByMl(506, 6)?.name, '保温杯');
  assert.equal(findWaterVesselByMl(520, 6), undefined);

  assert.equal(WATER_DRINK_CATEGORIES.length, 7);
  for (const cat of WATER_DRINK_CATEGORIES) {
    const labelLen = cat.label.length;
    assert.ok(labelLen <= 3, `category label should be compact: ${cat.label}`);
    const defDrink = getDefaultDrinkForCategory(cat.id, []);
    assert.ok(defDrink?.id, `missing default drink for ${cat.id}`);
    assert.equal(classifyBeverageCategory(defDrink), cat.id, `default drink mismatch for ${cat.id}`);
  }
});

test('equidistant vessel ruler mapping is monotonic, round-trips 15 vessels, interpolates sub-intervals, and snaps magnetically', () => {
  const caps = PRESET_WATER_CUPS.map((v) => v.capacityMl);

  assert.equal(mlToWaterRulerSlot(10, caps, 10), -WATER_RULER_MIN_OFFSET_SLOTS);
  assert.equal(waterRulerSlotToMl(-WATER_RULER_MIN_OFFSET_SLOTS, caps, 10, 10), 10);

  let prevSlot = -Infinity;
  for (let ml = 10; ml <= 2000; ml += 10) {
    const slot = mlToWaterRulerSlot(ml, caps, 10);
    assert.ok(slot > prevSlot, `slot not strictly monotonic at ${ml}ml: ${slot} <= ${prevSlot}`);
    prevSlot = slot;
  }

  for (let i = 0; i < caps.length; i++) {
    assert.equal(mlToWaterRulerSlot(caps[i], caps, 10), i);
    assert.equal(waterRulerSlotToMl(i, caps, 10, 10), caps[i]);
    const snapNear = resolveWaterRulerMagneticSlot(i + 0.14, caps, 10, 10, 0.18);
    assert.equal(snapNear.slot, i);
    assert.equal(snapNear.ml, caps[i]);
    assert.equal(snapNear.vesselIndex, i);
  }

  // Sub-interval values interpolate smoothly between adjacent vessels
  assert.equal(waterRulerSlotToMl(mlToWaterRulerSlot(520, caps, 10), caps, 10, 10), 520);
  assert.equal(waterRulerSlotToMl(mlToWaterRulerSlot(850, caps, 10), caps, 10, 10), 850);
  assert.equal(waterRulerSlotToMl(mlToWaterRulerSlot(1200, caps, 10), caps, 10, 10), 1200);
  assert.equal(waterRulerSlotToMl(mlToWaterRulerSlot(1700, caps, 10), caps, 10, 10), 1700);

  // Outside ±0.18 slot does not force-snap to a vessel
  const midInterval = resolveWaterRulerMagneticSlot(12.4, caps, 10, 10, 0.18);
  assert.equal(midInterval.vesselIndex, null);
  assert.equal(midInterval.ml, 1200);
});

test('normalizeRefreshRateHz allows uncapped native VSync refresh rates above 165Hz', () => {
  assert.equal(normalizeRefreshRateHz(240), 240);
  assert.equal(normalizeRefreshRateHz(239.4), 240);
  assert.equal(normalizeRefreshRateHz(300), 300);
  assert.equal(normalizeRefreshRateHz(360), 360);
  assert.equal(normalizeRefreshRateHz(480), 480);
});

test('replayBackgroundBleScaleEvents recovers real timestamps across Xiaomi adv, Welland GATT, and AFU-B1 stored frames with dedupe', () => {
  const t1 = 1_766_550_000_000;
  const miWeightRaw = Math.round(65.0 * 200); // 13000 = 0x32c8
  const miImpRaw = 500; // 0x01f4
  const miPayload = [
    0x00, 0x22,
    0, 0, 0, 0, 0, 0, 0,
    miImpRaw & 0xff, (miImpRaw >>> 8) & 0xff,
    miWeightRaw & 0xff, (miWeightRaw >>> 8) & 0xff,
  ];

  // Welland 20-byte 0xAC D5 stabilized frame (70.2kg = 70200g)
  const wellandGrams = 70200;
  const wellandFrame = new Array<number>(20).fill(0);
  wellandFrame[0] = 0xac;
  wellandFrame[1] = 0x02;
  wellandFrame[2] = 0x80;
  wellandFrame[3] = (wellandGrams >>> 16) & 0xff;
  wellandFrame[4] = (wellandGrams >>> 8) & 0xff;
  wellandFrame[5] = wellandGrams & 0xff;
  wellandFrame[18] = 0xd5;

  // AFU-B1 0x54 stored record frame (68.5kg = 68500g, 480 ohm)
  const t3Sec = Math.floor((t1 + 120_000) / 1000);
  const afuStored = new Array<number>(20).fill(0);
  afuStored[0] = 0xaf;
  afuStored[1] = 0x45;
  afuStored[2] = 0x01;
  afuStored[3] = t3Sec & 0xff;
  afuStored[4] = (t3Sec >>> 8) & 0xff;
  afuStored[5] = (t3Sec >>> 16) & 0xff;
  afuStored[6] = (t3Sec >>> 24) & 0xff;
  const afuFlags = (0x80000000 | 68500) >>> 0;
  afuStored[7] = afuFlags & 0xff;
  afuStored[8] = (afuFlags >>> 8) & 0xff;
  afuStored[9] = (afuFlags >>> 16) & 0xff;
  afuStored[10] = (afuFlags >>> 24) & 0xff;
  afuStored[13] = 480 & 0xff;
  afuStored[14] = (480 >>> 8) & 0xff;
  afuStored[18] = 0x54;
  let sum = 0;
  for (let i = 2; i <= 18; i++) sum += afuStored[i];
  afuStored[19] = sum & 0x1f;

  const readings = replayBackgroundBleScaleEvents(
    [
      {
        kind: 'adv',
        timestampMs: t1,
        deviceId: 'AA:BB:CC:DD:EE:01',
        deviceName: 'MI_SCALE',
        serviceData: { '0000181b-0000-1000-8000-00805f9b34fb': miPayload },
      },
      // Duplicate Xiaomi adv 2s later should dedupe
      {
        kind: 'adv',
        timestampMs: t1 + 2000,
        deviceId: 'AA:BB:CC:DD:EE:01',
        deviceName: 'MI_SCALE',
        serviceData: { '0000181b-0000-1000-8000-00805f9b34fb': miPayload },
      },
      {
        kind: 'gatt',
        timestampMs: t1 + 60_000,
        deviceId: 'AA:BB:CC:DD:EE:02',
        deviceName: 'AFU-WL-TZ-A1',
        bytes: wellandFrame,
      },
      {
        kind: 'disconnect',
        timestampMs: t1 + 61_000,
        deviceId: 'AA:BB:CC:DD:EE:02',
        deviceName: 'AFU-WL-TZ-A1',
      },
      {
        kind: 'gatt',
        timestampMs: t1 + 120_500,
        deviceId: 'AA:BB:CC:DD:EE:03',
        deviceName: 'AFU-BH-TZ-B1',
        bytes: afuStored,
      },
    ],
    { userSlot: 1, age: 28, gender: 'male', targetKg: 65 }
  );

  assert.equal(readings.length, 3);
  assert.equal(readings[0].weightKg, 65);
  assert.equal(readings[0].impedanceOhm, 500);
  assert.equal(readings[0].recordedAtEpochSec, Math.floor(t1 / 1000));
  assert.equal(readings[1].weightKg, 70.2);
  assert.equal(readings[1].recordedAtEpochSec, Math.floor((t1 + 61_000) / 1000));
  assert.equal(readings[2].weightKg, 68.5);
  assert.equal(readings[2].impedanceOhm, 480);
  assert.equal(readings[2].recordedAtEpochSec, t3Sec);
});
