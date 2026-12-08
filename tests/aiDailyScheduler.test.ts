import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCompressedHealthTrends,
  collectDailyReviewCycleSnapshot,
  getDailyReviewWindow,
  hasAnyUserHealthData,
  markDailyReviewRunDone,
  msUntilNextDailyReview,
  NO_HEALTH_DATA_ERROR,
  shouldRunDailyReviewAutoCall,
} from '../src/services/aiDailyScheduler';
import {
  getAiExerciseRecommendation,
  verifyCountryStandardsWithAI,
  verifyToiletHealthWithAI,
} from '../src/services/standardVerifierService';
import { calculateDailyExerciseRecommendation } from '../src/utils/exerciseRecommendation';
import { getEffectiveTargets } from '../src/utils/nutrition';
import type { FoodLogEntry, UserProfile, VisionApiSettings, VisionModelItem } from '../src/types/health';

class MemoryStorage {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  clear(): void {
    this.map.clear();
  }
}

const TEST_MODEL: VisionModelItem = {
  id: 'm-ds',
  name: 'DeepSeek',
  provider: 'openai_compatible',
  endpoint: 'https://api.deepseek.com',
  model: 'deepseek-flash',
  apiKey: 'sk-test-key',
  supportsVision: true,
};

const TEST_SETTINGS: VisionApiSettings = {
  activeModelId: TEST_MODEL.id,
  models: [TEST_MODEL],
  enableOpenFoodFacts: false,
};

const BASE_PROFILE: UserProfile = {
  name: '测试',
  countryCode: 'CN',
  gender: 'male',
  age: 28,
  heightCm: 175,
  weightKg: 70,
  layoutId: 'sand_bento',
  colorThemeId: 'warm_sand',
  fontStyleId: 'kai_book',
  customWaterCupMl: 250,
  visionSettings: TEST_SETTINGS,
};

test('hasAnyUserHealthData distinguishes empty state from any recorded metric', () => {
  assert.equal(
    hasAnyUserHealthData({
      foodLogs: [],
      exerciseLogs: [],
      bodyMetrics: { '2026-12-07': { date: '2026-12-07', waterMl: 0, steps: 0 } },
    }),
    false
  );

  assert.equal(
    hasAnyUserHealthData({
      foodLogs: [],
      exerciseLogs: [],
      bodyMetrics: { '2026-12-07': { date: '2026-12-07', waterMl: 250 } },
    }),
    true
  );

  assert.equal(
    hasAnyUserHealthData({
      foodLogs: [],
      exerciseLogs: [],
      bodyMetrics: { '2026-12-07': { date: '2026-12-07', waterMl: 0, sleepHours: 7.5 } },
    }),
    true
  );
});

test('daily review scheduler aligns to each country breakfast start (CN 06:30, US 07:00) and runs at most once per day', () => {
  const storage = new MemoryStorage();
  const prevStorage = (globalThis as Record<string, unknown>).localStorage;
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });

  try {
    // 1. 06:29:30 Beijing time (UTC+8) -> 22:29:30 UTC previous day: waits 31s for 06:30:00
    const at0629 = new Date('2026-12-06T22:29:30Z');
    const beforeBreakfast = shouldRunDailyReviewAutoCall({
      now: at0629,
      countryCode: 'CN',
      model: TEST_MODEL,
      hasUserData: true,
    });
    assert.equal(beforeBreakfast.dateStr, '2026-12-07');
    assert.equal(beforeBreakfast.shouldRun, false);
    assert.equal(beforeBreakfast.window.startDate, '2026-12-06');
    assert.equal(beforeBreakfast.window.startTimeStr, '06:30:00');
    assert.equal(beforeBreakfast.window.endDate, '2026-12-07');
    assert.equal(beforeBreakfast.window.endTimeStr, '06:29:59');
    assert.equal(msUntilNextDailyReview(at0629, 'CN'), 31_000);

    // 2. 06:30:05 Beijing time with NO user data -> never auto-runs
    const at0630 = new Date('2026-12-06T22:30:05Z');
    const noDataDecision = shouldRunDailyReviewAutoCall({
      now: at0630,
      countryCode: 'CN',
      model: TEST_MODEL,
      hasUserData: false,
    });
    assert.equal(noDataDecision.shouldRun, false);

    // 3. 06:30:05 Beijing time WITH user data -> triggers once
    const firstRun = shouldRunDailyReviewAutoCall({
      now: at0630,
      countryCode: 'CN',
      model: TEST_MODEL,
      hasUserData: true,
    });
    assert.equal(firstRun.shouldRun, true);
    assert.equal(firstRun.dateStr, '2026-12-07');

    // Mark today's review done -> later checks same day NEVER trigger again
    markDailyReviewRunDone(firstRun.dateStr, TEST_MODEL, 'CN');
    const laterSameDay = shouldRunDailyReviewAutoCall({
      now: new Date('2026-12-07T09:30:00Z'), // 17:30 Beijing
      countryCode: 'CN',
      model: TEST_MODEL,
      hasUserData: true,
    });
    assert.equal(laterSameDay.shouldRun, false);

    const delayAfter = msUntilNextDailyReview(at0630, 'CN');
    assert.ok(delayAfter > 23 * 3600 * 1000 && delayAfter <= 24 * 3600 * 1000 + 2000);

    // Next day at 06:31 Beijing -> eligible again
    const nextDay = shouldRunDailyReviewAutoCall({
      now: new Date('2026-12-07T22:31:00Z'),
      countryCode: 'CN',
      model: TEST_MODEL,
      hasUserData: true,
    });
    assert.equal(nextDay.dateStr, '2026-12-08');
    assert.equal(nextDay.shouldRun, true);

    // US breakfast start is 07:00 (ET UTC-5 in Dec -> 11:59Z = 06:59 ET, 12:00Z = 07:00 ET)
    const us0659 = shouldRunDailyReviewAutoCall({
      now: new Date('2026-12-08T11:59:00Z'),
      countryCode: 'US',
      model: TEST_MODEL,
      hasUserData: true,
    });
    assert.equal(us0659.shouldRun, false);
    assert.equal(us0659.window.startTimeStr, '07:00:00');
    assert.equal(us0659.window.endTimeStr, '06:59:59');

    const us0700 = shouldRunDailyReviewAutoCall({
      now: new Date('2026-12-08T12:00:05Z'),
      countryCode: 'US',
      model: TEST_MODEL,
      hasUserData: true,
    });
    assert.equal(us0700.shouldRun, true);
  } finally {
    Object.defineProperty(globalThis, 'localStorage', { value: prevStorage, configurable: true });
  }
});

test('collectDailyReviewCycleSnapshot captures [prev breakfast, next breakfast - 1s] cross-midnight records and builds 7d/30d trends', () => {
  const win = getDailyReviewWindow('2026-12-08', 'CN');
  assert.equal(win.startDate, '2026-12-07');
  assert.equal(win.startTimeStr, '06:30:00');
  assert.equal(win.endDate, '2026-12-08');
  assert.equal(win.endTimeStr, '06:29:59');

  const mkFood = (id: string, date: string, time: string, kcal: number): FoodLogEntry => ({
    id,
    date,
    time,
    mealType: 'lunch',
    name: id,
    grams: 100,
    per100g: { kcal, protein: 10, carbs: 20, fat: 5 },
    calories: kcal,
    protein: 10,
    carbs: 20,
    fat: 5,
    source: 'manual',
  });

  const foodLogs = [
    mkFood('too-early-prev', '2026-12-07', '06:29', 300), // excluded (< 06:30 on startDate)
    mkFood('breakfast-prev', '2026-12-07', '06:30', 400), // included
    mkFood('midnight-snack', '2026-12-08', '01:15', 220), // included (< 06:30 on endDate)
    mkFood('early-morning', '2026-12-08', '06:29', 150), // included
    mkFood('next-breakfast', '2026-12-08', '06:30', 380), // excluded (starts next cycle!)
  ];

  const snap = collectDailyReviewCycleSnapshot({
    reviewDateStr: '2026-12-08',
    countryCode: 'CN',
    foodLogs,
    exerciseLogs: [],
    bodyMetrics: {
      '2026-12-05': { date: '2026-12-05', waterMl: 1800, steps: 6500, weightKg: 70.5 },
      '2026-12-07': { date: '2026-12-07', waterMl: 2000, steps: 7800, weightKg: 70.0 },
      '2026-12-08': { date: '2026-12-08', waterMl: 0, sleepHours: 7.5 },
    },
  });

  assert.deepEqual(
    snap.windowFoods.map((f) => f.id),
    ['breakfast-prev', 'midnight-snack', 'early-morning']
  );
  assert.equal(snap.reviewTargetDate, '2026-12-07');
  assert.equal(snap.windowBodyMetrics['2026-12-07'].sleepHours, 7.5);
  assert.equal(snap.hasWindowData, true);

  const trends = buildCompressedHealthTrends({
    referenceDate: '2026-12-07',
    foodLogs,
    exerciseLogs: [],
    bodyMetrics: snap.windowBodyMetrics,
    targets: getEffectiveTargets(BASE_PROFILE),
  });
  assert.equal(trends.weightDelta7Kg, -0.5);
  assert.ok(trends.compactSegment.includes('7d=') && trends.compactSegment.includes('|30d='));
});

test('manual AI analytical calls fail locally with NO_HEALTH_DATA_ERROR (0 network calls, never Failed to fetch) when user has no data', async () => {
  const prevFetch = globalThis.fetch;
  let fetchCalled = 0;
  globalThis.fetch = (async () => {
    fetchCalled++;
    throw new TypeError('Failed to fetch');
  }) as typeof fetch;

  try {
    await assert.rejects(
      () =>
        verifyCountryStandardsWithAI({
          countryCode: 'CN',
          gender: 'male',
          age: 28,
          visionSettings: TEST_SETTINGS,
          hasUserData: false,
          forceRefresh: true,
        }),
      (err: unknown) =>
        err instanceof Error &&
        err.message === NO_HEALTH_DATA_ERROR &&
        !/failed to fetch/i.test(err.message)
    );

    await assert.rejects(
      () =>
        verifyToiletHealthWithAI({
          countryCode: 'CN',
          gender: 'male',
          age: 28,
          selectedDate: '2026-12-07',
          bodyMetrics: {},
          dayFoods: [],
          prevDayFoods: [],
          visionSettings: TEST_SETTINGS,
          hasUserData: false,
          forceRefresh: true,
        }),
      (err: unknown) =>
        err instanceof Error &&
        err.message === NO_HEALTH_DATA_ERROR &&
        !/failed to fetch/i.test(err.message)
    );

    const targets = getEffectiveTargets(BASE_PROFILE);
    const emptyRec = calculateDailyExerciseRecommendation({
      profile: BASE_PROFILE,
      targets,
      selectedDate: '2026-12-07',
      foodLogs: [],
      exerciseLogs: [],
      bodyMetrics: {},
    });
    assert.equal(emptyRec.isActive, false);

    await assert.rejects(
      () =>
        getAiExerciseRecommendation({
          profile: BASE_PROFILE,
          targets,
          scientificRec: emptyRec,
          dayFoods: [],
          dayExercises: [],
          hasUserData: false,
          forceRefresh: true,
        }),
      (err: unknown) =>
        err instanceof Error &&
        err.message === NO_HEALTH_DATA_ERROR &&
        !/failed to fetch/i.test(err.message)
    );

    assert.equal(fetchCalled, 0, 'zero-data manual calls must never hit network');
  } finally {
    globalThis.fetch = prevFetch;
  }
});
