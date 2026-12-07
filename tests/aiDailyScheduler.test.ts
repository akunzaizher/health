import test from 'node:test';
import assert from 'node:assert/strict';
import {
  hasAnyUserHealthData,
  markDaily3AmRunDone,
  msUntilNext3Am,
  NO_HEALTH_DATA_ERROR,
  shouldRunDaily3AmAutoCall,
} from '../src/services/aiDailyScheduler';
import {
  getAiExerciseRecommendation,
  verifyCountryStandardsWithAI,
  verifyToiletHealthWithAI,
} from '../src/services/standardVerifierService';
import { calculateDailyExerciseRecommendation } from '../src/utils/exerciseRecommendation';
import { getEffectiveTargets } from '../src/utils/nutrition';
import type { UserProfile, VisionApiSettings, VisionModelItem } from '../src/types/health';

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
  name: 'ybl',
  provider: 'openai_compatible',
  endpoint: 'https://api.deepseek.com/chat/completions',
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
  countryCode: 'CN',
  gender: 'male',
  age: 28,
  heightCm: 175,
  weightKg: 70,
  activityLevel: 'moderate',
  layoutId: 'sand_bento',
  colorThemeId: 'rice_ink',
  fontStyleId: 'lxgw_wenkai',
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

test('daily 03:00 scheduler never runs without data, waits until 03:00, and runs at most once per day', () => {
  const storage = new MemoryStorage();
  const prevStorage = (globalThis as Record<string, unknown>).localStorage;
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });

  try {
    // 1. 02:59 Beijing time (UTC+8) -> 18:59 UTC previous day: too early
    const at0259 = new Date('2026-12-06T18:59:30Z');
    const before3Am = shouldRunDaily3AmAutoCall({
      now: at0259,
      countryCode: 'CN',
      model: TEST_MODEL,
      hasUserData: true,
    });
    assert.equal(before3Am.dateStr, '2026-12-07');
    assert.equal(before3Am.shouldRun, false);
    assert.equal(msUntilNext3Am(at0259, 'CN'), 31_000);

    // 2. 03:00 Beijing time with NO user data -> never auto-runs
    const at0300 = new Date('2026-12-06T19:00:05Z');
    const noDataDecision = shouldRunDaily3AmAutoCall({
      now: at0300,
      countryCode: 'CN',
      model: TEST_MODEL,
      hasUserData: false,
    });
    assert.equal(noDataDecision.shouldRun, false);

    // 3. 03:00 Beijing time WITH user data -> runs once
    const firstRun = shouldRunDaily3AmAutoCall({
      now: at0300,
      countryCode: 'CN',
      model: TEST_MODEL,
      hasUserData: true,
    });
    assert.equal(firstRun.shouldRun, true);
    assert.equal(firstRun.dateStr, '2026-12-07');

    // Mark today's 03:00 run done -> repeated checks / tab switches / reloads same day NEVER trigger
    markDaily3AmRunDone(firstRun.dateStr, TEST_MODEL, 'CN');
    const laterSameDay = shouldRunDaily3AmAutoCall({
      now: new Date('2026-12-07T09:30:00Z'), // 17:30 Beijing
      countryCode: 'CN',
      model: TEST_MODEL,
      hasUserData: true,
    });
    assert.equal(laterSameDay.shouldRun, false);

    // Delay after 03:00 points to tomorrow's 03:00 (~24h)
    const delayAfter = msUntilNext3Am(at0300, 'CN');
    assert.ok(delayAfter > 23 * 3600 * 1000 && delayAfter <= 24 * 3600 * 1000 + 2000);

    // Next day at 03:01 Beijing -> eligible again
    const nextDay = shouldRunDaily3AmAutoCall({
      now: new Date('2026-12-07T19:01:00Z'),
      countryCode: 'CN',
      model: TEST_MODEL,
      hasUserData: true,
    });
    assert.equal(nextDay.dateStr, '2026-12-08');
    assert.equal(nextDay.shouldRun, true);
  } finally {
    Object.defineProperty(globalThis, 'localStorage', { value: prevStorage, configurable: true });
  }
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
