import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildFullBackupPayload,
  clearAllAppStorage,
  createInitialState,
  DEFAULT_WATER_CUPS,
  loadAppState,
  MAX_WATER_CUPS,
  normalizeAppState,
  PRESET_WATER_CUPS,
  restoreExtraPrefsFromBackup,
} from '../src/services/storage';
import { getKeyboardPrefs, setKeyboardPrefs } from '../src/services/keyboardPrefs';
import { getImeCacheCount, recordImeCandidateUsage } from '../src/services/imeFreqStore';
import {
  appendWaterLogEntry,
  deleteWaterLogEntry,
  resetDayWater,
  subtractWaterMl,
  updateWaterLogTime,
} from '../src/utils/hydration';
import {
  appendNapLogEntry,
  assessNapEntry,
  buildQuickNapByDuration,
  calcSleepHoursAcrossDates,
  completePendingSleepSession,
  deleteNapLogEntry,
  getSleepBedDayPrefix,
  inferNapKind,
  isPendingSleepActiveForDate,
  normalizePendingSleep,
  resolveTopSleepPillState,
  summarizeDayNaps,
} from '../src/utils/sleepTracking';
import { AI_DAILY_SYNC_EVENT, hasAnyAppStateHealthData } from '../src/services/aiDailyScheduler';
import { resolveEffectiveSleepSchedule, resolveSmartMealClassification } from '../src/data/countries';

class MemoryStorage {
  private map = new Map<string, string>();
  get length(): number {
    return this.map.size;
  }
  key(index: number): string | null {
    return [...this.map.keys()][index] ?? null;
  }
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

test('loadAppState strips legacy WeChat step authorization config while preserving historical step totals', () => {
  const storage = new MemoryStorage();
  const prevStorage = (globalThis as Record<string, unknown>).localStorage;
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });

  try {
    storage.setItem(
      'vital_lite_health_v1',
      JSON.stringify({
        version: 7,
        profile: {
          name: '测试用户',
          countryCode: 'CN',
          customWaterCupMl: 350,
          gender: 'male',
          age: 28,
          heightCm: 176,
          weightKg: 70,
          stepMergeMode: 'replace',
          wechatAuthorized: true,
          wechatAuthUrl: 'https://example.com/wechat-auth',
          visionSettings: { activeModelId: '', models: [], enableOpenFoodFacts: true },
          layoutId: 'aura_ring',
          colorThemeId: 'pure_alabaster',
          fontStyleId: 'system',
        },
        foodLogs: [],
        exerciseLogs: [],
        bodyMetrics: {
          '2026-12-07': {
            date: '2026-12-07',
            waterMl: 600,
            steps: 5200,
            sensorSteps: 2100,
            wechatSteps: 5200,
            stepsSource: 'wechat',
            stepsSyncedAt: '10:30',
          },
        },
        mealTemplates: [],
        customFoods: [],
      })
    );

    const state = loadAppState();
    assert.equal('stepMergeMode' in state.profile, false);
    assert.equal('wechatAuthorized' in state.profile, false);
    assert.equal('wechatAuthUrl' in state.profile, false);

    const metric = state.bodyMetrics['2026-12-07'] as Record<string, unknown>;
    assert.equal(metric.steps, 5200);
    assert.equal(metric.sensorSteps, 5200);
    assert.equal('wechatSteps' in metric, false);
    assert.equal(metric.stepsSource, 'sensor');
    assert.equal(metric.waterMl, 600);
  } finally {
    Object.defineProperty(globalThis, 'localStorage', { value: prevStorage, configurable: true });
  }
});

test('loadAppState migrates stale supportsVision=false on DeepSeek Flash models when upgrading to v9', () => {
  const storage = new MemoryStorage();
  const prevStorage = (globalThis as Record<string, unknown>).localStorage;
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });

  try {
    storage.setItem(
      'vital_lite_health_v1',
      JSON.stringify({
        version: 8,
        profile: {
          name: '测试用户',
          countryCode: 'CN',
          customWaterCupMl: 350,
          gender: 'male',
          age: 28,
          heightCm: 176,
          weightKg: 70,
          visionSettings: {
            activeModelId: 'm-ybl',
            enableOpenFoodFacts: true,
            models: [
              {
                id: 'm-ybl',
                name: 'ybl',
                provider: 'openai_compatible',
                endpoint: 'https://api.deepseek.com/chat/completions',
                model: 'deepseek-flash',
                apiKey: 'sk-live-test',
                supportsVision: false,
              },
              {
                id: 'm-chat',
                name: 'ds-chat',
                provider: 'openai_compatible',
                endpoint: 'https://api.deepseek.com/chat/completions',
                model: 'deepseek-chat',
                apiKey: 'sk-live-test',
                supportsVision: false,
              },
            ],
          },
          layoutId: 'aura_ring',
          colorThemeId: 'pure_alabaster',
          fontStyleId: 'system',
        },
        foodLogs: [],
        exerciseLogs: [],
        bodyMetrics: {},
        mealTemplates: [],
        customFoods: [],
      })
    );

    const state = loadAppState();
    assert.equal(state.version, 10);
    const ybl = state.profile.visionSettings.models.find((m) => m.id === 'm-ybl');
    const chat = state.profile.visionSettings.models.find((m) => m.id === 'm-chat');
    assert.equal(ybl?.supportsVision, true);
    assert.equal(chat?.supportsVision, false);
  } finally {
    Object.defineProperty(globalThis, 'localStorage', { value: prevStorage, configurable: true });
  }
});

test('createInitialState leaves age, heightCm, weightKg empty like bodyFatPct and waistCm', () => {
  const initial = createInitialState();
  assert.equal(initial.version, 10);
  assert.equal(initial.profile.age, undefined);
  assert.equal(initial.profile.heightCm, undefined);
  assert.equal(initial.profile.weightKg, undefined);
  assert.equal(initial.profile.bodyFatPct, undefined);
  assert.equal(initial.profile.waistCm, undefined);
});

test('normalizeAppState clears untouched legacy v9 defaults (26/175/68) while preserving custom or cleared baseline values', () => {
  const migratedLegacy = normalizeAppState({
    version: 9,
    profile: {
      name: '健康档案',
      countryCode: 'CN',
      customWaterCupMl: 350,
      gender: 'male',
      age: 26,
      heightCm: 175,
      weightKg: 68,
      visionSettings: { activeModelId: '', models: [], enableOpenFoodFacts: true },
      layoutId: 'aura_ring',
      colorThemeId: 'pure_alabaster',
      fontStyleId: 'system',
    },
  });
  assert.equal(migratedLegacy.profile.age, undefined);
  assert.equal(migratedLegacy.profile.heightCm, undefined);
  assert.equal(migratedLegacy.profile.weightKg, undefined);

  const preservedCustom = normalizeAppState({
    version: 9,
    profile: {
      name: '健康档案',
      countryCode: 'CN',
      customWaterCupMl: 350,
      gender: 'female',
      age: 30,
      heightCm: 165,
      weightKg: 54,
      visionSettings: { activeModelId: '', models: [], enableOpenFoodFacts: true },
      layoutId: 'aura_ring',
      colorThemeId: 'pure_alabaster',
      fontStyleId: 'system',
    },
  });
  assert.equal(preservedCustom.profile.age, 30);
  assert.equal(preservedCustom.profile.heightCm, 165);
  assert.equal(preservedCustom.profile.weightKg, 54);

  const explicitlyClearedV10 = normalizeAppState({
    version: 10,
    profile: {
      name: '健康档案',
      countryCode: 'CN',
      customWaterCupMl: 350,
      gender: 'male',
      visionSettings: { activeModelId: '', models: [], enableOpenFoodFacts: true },
      layoutId: 'aura_ring',
      colorThemeId: 'pure_alabaster',
      fontStyleId: 'system',
    },
  });
  assert.equal(explicitlyClearedV10.profile.age, undefined);
  assert.equal(explicitlyClearedV10.profile.heightCm, undefined);
  assert.equal(explicitlyClearedV10.profile.weightKg, undefined);
});

test('storage initializes and normalizes preset waterCups while preserving Bristol 1-7 and urine metrics', () => {
  const initial = createInitialState();
  assert.equal(PRESET_WATER_CUPS.length, 15);
  assert.equal(initial.profile.waterCups?.length, 3);
  assert.ok(initial.profile.activeWaterCupId);

  const normalized = normalizeAppState({
    version: 10,
    profile: {
      name: '健康档案',
      countryCode: 'CN',
      customWaterCupMl: 999,
      waterCups: [
        { id: 'cup-sport-750', name: '被篡改名称', capacityMl: 999 },
        { id: 'cup-custom-disallowed', name: '自定义杯', capacityMl: 420 },
      ],
      activeWaterCupId: 'cup-sport-750',
      gender: 'female',
      visionSettings: { activeModelId: '', models: [], enableOpenFoodFacts: true },
      layoutId: 'aura_ring',
      colorThemeId: 'pure_alabaster',
      fontStyleId: 'system',
    },
    bodyMetrics: {
      '2026-12-08': {
        date: '2026-12-08',
        waterMl: 900,
        urineColorLevel: 3,
        urineSymptoms: ['foamy'],
        bowelLogs: [
          {
            id: 'b-1',
            time: '08:10',
            form: 'smooth_soft',
            bristolType: 4,
            color: 'normal_brown',
            feeling: 'comfortable',
          },
        ],
      },
    },
  });

  // 仅保留 15 种预设水杯中的合法项并自动补齐至 3 个，同时锁定官方名称与容量
  assert.equal(normalized.profile.waterCups?.length, 3);
  const sportCup = normalized.profile.waterCups?.find((c) => c.id === 'cup-sport-750');
  assert.equal(sportCup?.name, '运动水壶');
  assert.equal(sportCup?.capacityMl, 750);
  assert.equal(normalized.profile.activeWaterCupId, 'cup-sport-750');
  assert.equal(normalized.profile.customWaterCupMl, 750);
  assert.equal(normalized.profile.quickWaterStepMl, 250);
  assert.equal(normalized.bodyMetrics['2026-12-08'].urineColorLevel, 3);
  assert.deepEqual(normalized.bodyMetrics['2026-12-08'].urineSymptoms, ['foamy']);
  assert.equal(normalized.bodyMetrics['2026-12-08'].bowelLogs?.[0].bristolType, 4);

  const customStep = normalizeAppState({
    version: 10,
    profile: {
      ...createInitialState().profile,
      customWaterCupMl: 500,
      quickWaterStepMl: 300,
    },
  });
  assert.equal(customStep.profile.quickWaterStepMl, 300);

  const clampedHigh = normalizeAppState({
    version: 10,
    profile: {
      ...createInitialState().profile,
      quickWaterStepMl: 9999,
    },
  });
  assert.equal(clampedHigh.profile.quickWaterStepMl, 2000);

  const clampedLow = normalizeAppState({
    version: 10,
    profile: {
      ...createInitialState().profile,
      quickWaterStepMl: -50,
    },
  });
  assert.equal(clampedLow.profile.quickWaterStepMl, 250);
});

test('waterCups restricts favorites to 3 of 15 presets (including 2000ml 吨吨桶) and clearAllAppStorage preserves UI, keyboard, IME, AI, and BLE settings', () => {
  assert.equal(PRESET_WATER_CUPS.length, 15);
  assert.equal(DEFAULT_WATER_CUPS.length, 3);
  assert.equal(MAX_WATER_CUPS, 3);
  const jug = PRESET_WATER_CUPS.find((c) => c.name === '吨吨桶');
  assert.equal(jug?.id, 'cup-jug-2000');
  assert.equal(jug?.capacityMl, 2000);

  const migratedJug = normalizeAppState({
    version: 10,
    profile: {
      ...createInitialState().profile,
      waterCups: [{ id: 'cup-jug-1000', name: '吨吨桶', capacityMl: 1000 }],
      activeWaterCupId: 'cup-jug-1000',
    },
  });
  assert.ok(migratedJug.profile.waterCups?.some((c) => c.id === 'cup-jug-2000' && c.capacityMl === 2000));
  assert.equal(migratedJug.profile.activeWaterCupId, 'cup-jug-2000');
  assert.equal(migratedJug.profile.customWaterCupMl, 2000);

  const capped = normalizeAppState({
    version: 10,
    profile: {
      ...createInitialState().profile,
      waterCups: PRESET_WATER_CUPS,
    },
  });
  assert.equal(capped.profile.waterCups?.length, 3);
  assert.deepEqual(
    capped.profile.waterCups?.map((c) => c.id),
    ['cup-shot-50', 'cup-tea-100', 'cup-paper-180']
  );

  const storage = new MemoryStorage();
  const prevStorage = (globalThis as Record<string, unknown>).localStorage;
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
  try {
    const prev = createInitialState();
    prev.profile.layoutId = 'card_stack';
    prev.profile.colorThemeId = 'midnight_ink';
    prev.profile.fontStyleId = 'xiaowei';
    prev.profile.visionSettings = {
      activeModelId: 'm1',
      enableOpenFoodFacts: true,
      models: [
        {
          id: 'm1',
          name: 'DeepSeek',
          provider: 'openai_compatible',
          endpoint: 'https://api.deepseek.com/chat/completions',
          model: 'deepseek-chat',
          apiKey: 'sk-test',
        },
      ],
    };
    prev.profile.bleScaleSettings = {
      pairedDeviceId: 'AA:BB:CC:DD',
      pairedDeviceName: 'AFU-BH-TZ-B1',
      pairedDeviceBrand: '阿福体脂秤',
      protocolId: 'afu_boohee_b1',
    };
    storage.setItem('vital_lite_health_v1', JSON.stringify({ ...prev, foodLogs: [{ id: 'f1' }] }));
    storage.setItem('vitallite_ai_persistent_cache_v1', '{"x":1}');
    storage.setItem('vitallite_ai_daily_run_v1', '2026-12-08');
    storage.setItem('vital_lite_ime_freq_v1', '{"鸡蛋":{"count":5,"lastUsed":1}}');
    storage.setItem('vital_lite_keyboard_prefs_v2', '{"keyboardScale":120}');

    const fresh = clearAllAppStorage(prev);
    assert.equal(fresh.profile.countryCode, 'CN');
    assert.equal(fresh.profile.layoutId, 'card_stack');
    assert.equal(fresh.profile.colorThemeId, 'midnight_ink');
    assert.equal(fresh.profile.fontStyleId, 'xiaowei');
    assert.equal(fresh.profile.waterCups?.length, 3);
    assert.equal(fresh.foodLogs.length, 0);
    assert.equal(fresh.exerciseLogs.length, 0);
    assert.equal(Object.keys(fresh.bodyMetrics).length, 0);
    assert.equal(fresh.customFoods.length, 0);
    assert.equal(fresh.profile.visionSettings.models.length, 1);
    assert.equal(fresh.profile.bleScaleSettings?.pairedDeviceId, 'AA:BB:CC:DD');
    assert.ok(storage.getItem('vital_lite_health_v1') !== null);
    assert.equal(storage.getItem('vitallite_ai_persistent_cache_v1'), null);
    assert.equal(storage.getItem('vitallite_ai_daily_run_v1'), null);
    assert.equal(storage.getItem('vital_lite_ime_freq_v1'), '{"鸡蛋":{"count":5,"lastUsed":1}}');
    assert.equal(storage.getItem('vital_lite_keyboard_prefs_v2'), '{"keyboardScale":120}');
  } finally {
    Object.defineProperty(globalThis, 'localStorage', { value: prevStorage, configurable: true });
  }
});

test('timestamped waterLogs stay sorted, support time edits, single deletes, subtracts, resets, and storage normalization', () => {
  let day = { date: '2026-12-09', waterMl: 0 };
  const r1 = appendWaterLogEntry(day, {
    id: 'w-1',
    ml: 350,
    time: '14:20',
    cupName: '玻璃杯',
    source: 'cup',
  });
  day = r1.metric;
  const r2 = appendWaterLogEntry(day, {
    id: 'w-2',
    ml: 175,
    time: '09:05',
    cupName: '玻璃杯',
    source: 'half_cup',
  });
  day = r2.metric;
  const r3 = appendWaterLogEntry(day, {
    id: 'w-3',
    ml: 250,
    time: '11:30',
    cupName: '随行杯',
    source: 'cup',
  });
  day = r3.metric;

  assert.equal(day.waterMl, 775);
  assert.deepEqual(
    day.waterLogs?.map((w) => `${w.id}@${w.time}`),
    ['w-2@09:05', 'w-3@11:30', 'w-1@14:20']
  );

  // 修改记录时间后自动重新按时间排序
  day = updateWaterLogTime(day, 'w-1', '08:15');
  assert.deepEqual(
    day.waterLogs?.map((w) => `${w.id}@${w.time}`),
    ['w-1@08:15', 'w-2@09:05', 'w-3@11:30']
  );

  // 单条删除同步扣减总量
  day = deleteWaterLogEntry(day, 'w-2');
  assert.equal(day.waterMl, 600);
  assert.deepEqual(
    day.waterLogs?.map((w) => w.id),
    ['w-1', 'w-3']
  );

  // 扣减指定 ml 时从最近一条向前回扣
  day = subtractWaterMl(day, 300);
  assert.equal(day.waterMl, 300);
  assert.equal(day.waterLogs?.length, 1);
  assert.equal(day.waterLogs?.[0].id, 'w-1');
  assert.equal(day.waterLogs?.[0].ml, 300);

  // storage 规范化保留合法带时间戳明细并过滤非法项
  const normalized = normalizeAppState({
    version: 10,
    bodyMetrics: {
      '2026-12-09': {
        ...day,
        waterLogs: [
          ...(day.waterLogs ?? []),
          { id: 'w-bad', time: '99:99', ml: 0 },
          { id: 'w-photo', time: '16:40', ml: 220, cupName: '保温杯', source: 'photo' },
        ],
      },
    },
  });
  assert.equal(normalized.bodyMetrics['2026-12-09'].waterLogs?.length, 2);
  assert.equal(normalized.bodyMetrics['2026-12-09'].waterLogs?.[1].time, '16:40');
  assert.equal(normalized.bodyMetrics['2026-12-09'].waterLogs?.[1].source, 'photo');

  // 归零同时清空 waterMl 与 waterLogs
  const cleared = resetDayWater(day);
  assert.equal(cleared.waterMl, 0);
  assert.deepEqual(cleared.waterLogs, []);

  // 食品库收藏字段规范化去重并保持持久化
  const withFavs = normalizeAppState({
    version: 10,
    favoriteFoodIds: ['f-1', ' ', 'f-2', 'f-1'],
    favoriteBrands: ['山姆', '', '星巴克', '山姆'],
  });
  assert.deepEqual(withFavs.favoriteFoodIds, ['f-1', 'f-2']);
  assert.deepEqual(withFavs.favoriteBrands, ['山姆', '星巴克']);
  assert.deepEqual(createInitialState().favoriteFoodIds, []);
  assert.deepEqual(createInitialState().favoriteBrands, []);
});


test('two-step quick sleep (bedtime -> wake) handles cross-midnight & late-night onset, persists in storage, and feeds smart meal classification', () => {
  // 1. Cross-midnight: record bedtime 2026-12-10 23:30 -> wake 2026-12-11 07:30 -> saved to wake day 2026-12-11 (8.0h)
  const crossPending = normalizePendingSleep({
    bedDate: '2026-12-10',
    bedTime: '23:30',
    recordedAtMs: 1_700_000_000_000,
  });
  assert.ok(crossPending);
  assert.equal(isPendingSleepActiveForDate(crossPending, '2026-12-10', 1_700_000_600_000), true);
  assert.equal(isPendingSleepActiveForDate(crossPending, '2026-12-11', 1_700_028_800_000), true);
  assert.equal(isPendingSleepActiveForDate(crossPending, '2026-12-12', 1_700_028_800_000), false);
  assert.equal(
    isPendingSleepActiveForDate(crossPending, '2026-12-11', 1_700_000_000_000 + 40 * 3600_000),
    false,
    'pending session older than 36h should expire'
  );
  assert.equal(getSleepBedDayPrefix('23:30', '07:30', '2026-12-11', '2026-12-10'), '昨晚');
  assert.equal(calcSleepHoursAcrossDates('2026-12-10', '23:30', '2026-12-11', '07:30'), 8);
  assert.equal(calcSleepHoursAcrossDates('2026-12-10', '23:30', '2026-12-10', '23:36'), 0.1);

  const completedCross = completePendingSleepSession({
    pending: crossPending,
    wakeDate: '2026-12-11',
    wakeTime: '07:30',
    quality: '优',
    awakenings: 0,
  });
  assert.equal(completedCross.targetDate, '2026-12-11');
  assert.equal(completedCross.updatedMetric.sleepBedTime, '23:30');
  assert.equal(completedCross.updatedMetric.sleepWakeTime, '07:30');
  assert.equal(completedCross.updatedMetric.sleepHours, 8);
  assert.equal(completedCross.updatedMetric.sleepQuality, '优');

  // 2. Late-night same-day onset: 2026-12-11 02:00 bedtime -> 2026-12-11 11:00 wake -> 9.0h
  //    Immediately drives 11:30 first meal to be classified as 早餐 (早午餐)!
  const latePending = { bedDate: '2026-12-11', bedTime: '02:00' };
  assert.equal(getSleepBedDayPrefix('02:00', '11:00', '2026-12-11', '2026-12-11'), '今日');
  const completedLate = completePendingSleepSession({
    pending: latePending,
    wakeDate: '2026-12-11',
    wakeTime: '11:00',
    quality: '良',
    awakenings: 1,
  });
  assert.equal(completedLate.updatedMetric.sleepHours, 9);
  assert.equal(completedLate.updatedMetric.sleepWakeTime, '11:00');

  const bodyMetrics = { '2026-12-11': completedLate.updatedMetric };
  const sched = resolveEffectiveSleepSchedule('2026-12-11', bodyMetrics);
  assert.equal(sched.source, 'today');
  assert.equal(sched.wakeTimeStr, '11:00');
  assert.equal(sched.bedTimeStr, '02:00');

  const mealAt1130 = resolveSmartMealClassification({
    countryCode: 'CN',
    timeStr: '11:30',
    dayFoods: [],
    wakeTimeStr: sched.wakeTimeStr,
    bedTimeStr: sched.bedTimeStr,
  });
  assert.equal(mealAt1130.mealType, 'breakfast');
  assert.equal(mealAt1130.subLabel, '早午餐');

  // 3. Storage normalization preserves valid pendingSleep and strips malformed entries
  const normalizedValid = normalizeAppState({
    version: 10,
    pendingSleep: { bedDate: '2026-12-11', bedTime: '23:15', recordedAtMs: 1_700_000_000_000 },
  });
  assert.equal(normalizedValid.pendingSleep?.bedDate, '2026-12-11');
  assert.equal(normalizedValid.pendingSleep?.bedTime, '23:15');

  const normalizedInvalid = normalizeAppState({
    version: 10,
    pendingSleep: { bedDate: 'bad', bedTime: '99:99' },
  });
  assert.equal(normalizedInvalid.pendingSleep, null);
});

test('noon naps and sporadic naps enforce <=3h classification, 15-30m/<=40m/<13:00 standards, quick-add, and main-sleep isolation', () => {
  // 1. Clinical assessment thresholds
  const idealNoon = assessNapEntry({ startTime: '12:15', endTime: '12:40', durationMin: 25 });
  assert.equal(inferNapKind('12:15'), 'noon_nap');
  assert.equal(idealNoon.kindLabel, '午睡');
  assert.equal(idealNoon.status, '理想');
  assert.equal(idealNoon.tone, 'good');
  assert.equal(idealNoon.isOver40Min, false);
  assert.equal(idealNoon.isLate, false);

  const ok35 = assessNapEntry({ startTime: '12:00', endTime: '12:35', durationMin: 35 });
  assert.equal(ok35.status, '适宜');
  assert.equal(ok35.isOver40Min, false);

  const short10 = assessNapEntry({ startTime: '12:10', endTime: '12:20', durationMin: 10 });
  assert.equal(short10.status, '偏短');

  const over40 = assessNapEntry({ startTime: '12:00', endTime: '12:45', durationMin: 45 });
  assert.equal(over40.status, '偏长');
  assert.equal(over40.isOver40Min, true);
  assert.equal(over40.tone, 'danger');

  const lateAfternoon = assessNapEntry({ startTime: '14:10', endTime: '14:30', durationMin: 20 });
  assert.equal(lateAfternoon.status, '偏晚');
  assert.equal(lateAfternoon.isLate, true);
  assert.equal(lateAfternoon.tone, 'warn');

  const morningSporadic = assessNapEntry({ startTime: '09:30', endTime: '09:50', durationMin: 20 });
  assert.equal(inferNapKind('09:30'), 'sporadic_nap');
  assert.equal(morningSporadic.kindLabel, '零星小睡');
  assert.equal(morningSporadic.status, '理想');

  // 2. Single sleep <= 180 min (3h) auto-classifies into napLogs and preserves morning main sleep & wakeTime
  const morningMainMetric = {
    date: '2026-12-11',
    waterMl: 500,
    sleepHours: 8,
    sleepBedTime: '23:30',
    sleepWakeTime: '07:30',
    sleepQuality: '优' as const,
  };
  const napComplete = completePendingSleepSession({
    pending: { bedDate: '2026-12-11', bedTime: '12:15', kind: 'nap' },
    wakeDate: '2026-12-11',
    wakeTime: '12:40',
    quality: '优',
    awakenings: 0,
    existingMetric: morningMainMetric,
  });
  assert.equal(napComplete.classifiedAs, 'nap');
  assert.equal(napComplete.durationMin, 25);
  assert.equal(napComplete.updatedMetric.sleepHours, 8);
  assert.equal(napComplete.updatedMetric.sleepWakeTime, '07:30');
  assert.equal(napComplete.updatedMetric.napLogs?.length, 1);
  assert.equal(napComplete.updatedMetric.napLogs?.[0].durationMin, 25);

  // Exact 3-hour (180 min) boundary stays in sporadic naps
  const exact3h = completePendingSleepSession({
    pending: { bedDate: '2026-12-11', bedTime: '14:00', kind: 'main' },
    wakeDate: '2026-12-11',
    wakeTime: '17:00',
    quality: '一般',
    awakenings: 0,
    existingMetric: napComplete.updatedMetric,
  });
  assert.equal(exact3h.classifiedAs, 'nap');
  assert.equal(exact3h.durationMin, 180);
  assert.equal(exact3h.updatedMetric.napLogs?.length, 2);
  assert.equal(exact3h.updatedMetric.sleepHours, 8);

  // 181 min (> 3h) classifies as main sleep
  const over3h = completePendingSleepSession({
    pending: { bedDate: '2026-12-10', bedTime: '23:30', kind: 'main' },
    wakeDate: '2026-12-11',
    wakeTime: '02:31',
    quality: '较差',
    awakenings: 1,
  });
  assert.equal(over3h.classifiedAs, 'main');
  assert.equal(over3h.durationMin, 181);
  assert.equal(over3h.updatedMetric.sleepHours, 3);
  assert.equal(over3h.updatedMetric.napLogs, undefined);

  // 3. Quick nap shortcuts, sorting, summary, delete, and storage normalization
  const q1 = buildQuickNapByDuration({ endTime: '12:50', durationMin: 20, id: 'nap-noon' });
  assert.equal(q1.startTime, '12:30');
  assert.equal(q1.endTime, '12:50');
  assert.equal(q1.durationMin, 20);
  assert.equal(q1.kind, 'noon_nap');

  let day = { date: '2026-12-12', waterMl: 0 } as ReturnType<typeof appendNapLogEntry>;
  day = appendNapLogEntry(day, q1);
  day = appendNapLogEntry(day, {
    id: 'nap-morning',
    startTime: '09:40',
    endTime: '10:00',
    durationMin: 20,
    kind: 'sporadic_nap',
  });
  assert.deepEqual(
    day.napLogs?.map((n) => n.id),
    ['nap-morning', 'nap-noon']
  );

  const summary = summarizeDayNaps(day.napLogs);
  assert.equal(summary.count, 2);
  assert.equal(summary.totalMin, 40);
  assert.equal(summary.hasOver40Min, false);
  assert.equal(summary.hasLateNap, false);

  day = deleteNapLogEntry(day, 'nap-morning');
  assert.equal(day.napLogs?.length, 1);
  assert.equal(day.napLogs?.[0].id, 'nap-noon');

  const normalized = normalizeAppState({
    version: 10,
    pendingSleep: { bedDate: '2026-12-12', bedTime: '12:20', kind: 'nap' },
    bodyMetrics: {
      '2026-12-12': {
        ...day,
        napLogs: [
          ...(day.napLogs ?? []),
          { id: 'bad-over3h', startTime: '13:00', endTime: '16:30', durationMin: 210 },
          { id: 'bad-zero', startTime: '13:00', endTime: '13:00', durationMin: 0 },
        ],
      },
    },
  });
  assert.equal(normalized.pendingSleep?.kind, 'nap');
  assert.equal(normalized.bodyMetrics['2026-12-12'].napLogs?.length, 1);
  assert.equal(normalized.bodyMetrics['2026-12-12'].napLogs?.[0].id, 'nap-noon');
  assert.equal(hasAnyAppStateHealthData(normalized), true);
});

test('resolveTopSleepPillState selects 1-tap wake/end-nap/bedtime actions and daytime summaries across scenarios', () => {
  // 1. Active main sleep -> 1-tap wake up
  const activeMain = resolveTopSleepPillState({
    isToday: true,
    selectedDate: '2026-12-11',
    clockDateStr: '2026-12-11',
    clockTimeStr: '07:30',
    minutesOfDay: 7 * 60 + 30,
    dayMetric: {},
    pendingSleep: { bedDate: '2026-12-10', bedTime: '23:30', kind: 'main' },
  });
  assert.equal(activeMain.action, 'complete_pending');
  assert.equal(activeMain.tone, 'active');
  assert.equal(activeMain.label, '已睡 8h · 起床');

  // 2. Active nap -> 1-tap end nap
  const activeNap = resolveTopSleepPillState({
    isToday: true,
    selectedDate: '2026-12-11',
    clockDateStr: '2026-12-11',
    clockTimeStr: '12:44',
    minutesOfDay: 12 * 60 + 44,
    dayMetric: { sleepHours: 8 },
    pendingSleep: { bedDate: '2026-12-11', bedTime: '12:20', kind: 'nap' },
  });
  assert.equal(activeNap.action, 'complete_pending');
  assert.equal(activeNap.isNapActive, true);
  assert.equal(activeNap.label, '小睡 24分 · 结束');

  // 3. Bedtime window (>=21:30) -> 1-tap bedtime
  const bedtime = resolveTopSleepPillState({
    isToday: true,
    selectedDate: '2026-12-11',
    clockDateStr: '2026-12-11',
    clockTimeStr: '22:15',
    minutesOfDay: 22 * 60 + 15,
    dayMetric: { sleepHours: 7.5 },
    pendingSleep: null,
  });
  assert.equal(bedtime.action, 'start_main');
  assert.equal(bedtime.tone, 'bedtime');
  assert.equal(bedtime.label, '入睡');

  // 4. Midday idle without sleep -> opens modal with 午睡/小睡
  const noonIdle = resolveTopSleepPillState({
    isToday: true,
    selectedDate: '2026-12-11',
    clockDateStr: '2026-12-11',
    clockTimeStr: '12:30',
    minutesOfDay: 12 * 60 + 30,
    dayMetric: {},
    pendingSleep: null,
  });
  assert.equal(noonIdle.action, 'open_modal');
  assert.equal(noonIdle.label, '午睡/小睡');

  // 5. Recorded main sleep + nap during daytime -> compact summary opening modal
  const recordedBoth = resolveTopSleepPillState({
    isToday: true,
    selectedDate: '2026-12-11',
    clockDateStr: '2026-12-11',
    clockTimeStr: '17:30',
    minutesOfDay: 17 * 60 + 30,
    dayMetric: {
      sleepHours: 7.5,
      napLogs: [{ id: 'n1', startTime: '12:15', endTime: '12:35', durationMin: 20, kind: 'noon_nap' }],
    },
    pendingSleep: null,
  });
  assert.equal(recordedBoth.action, 'open_modal');
  assert.equal(recordedBoth.tone, 'recorded');
  assert.equal(recordedBoth.label, '7.5h·小睡20分');
});

test('normalizeAppState preserves valid scaleLogs, bleScaleSettings, and pendingScaleReadings while ignoring legacy relatives', () => {
  const initial = createInitialState();
  assert.deepEqual(initial.profile.bleScaleSettings, {
    protocolId: 'auto',
  });
  assert.deepEqual(initial.pendingScaleReadings, []);

  const normalized = normalizeAppState({
    version: 10,
    profile: {
      ...initial.profile,
      bleScaleSettings: {
        pairedDeviceId: 'AA:BB:CC:DD:EE:FF',
        pairedDeviceName: 'AFU-BH-TZ-B1',
        pairedDeviceBrand: '阿福体脂秤',
        protocolId: 'afu_boohee_b1',
        defaultAssignee: 'self',
        relatives: [{ id: 'mom', name: '妈妈', gender: 'female', heightCm: 162, age: 52 }],
      } as unknown as typeof initial.profile.bleScaleSettings,
    },
    pendingScaleReadings: [
      {
        id: 'p1',
        date: '2026-12-23',
        time: '15:30',
        recordedAtMs: 1798011000000,
        weightKg: 70.3,
      },
      {
        id: 'bad',
        date: '2026-12-23',
        time: '15:31',
        recordedAtMs: 1798011001000,
        weightKg: -5,
      },
    ],
    bodyMetrics: {
      '2026-12-21': {
        date: '2026-12-21',
        waterMl: 0,
        weightKg: 68.4,
        scaleLogs: [
          {
            id: 'sc-bad',
            time: '07:00',
            recordedAtMs: 500,
            weightKg: 999,
            source: 'ble_scale',
          },
          {
            id: 'sc-1',
            time: '07:30',
            recordedAtMs: 1000,
            weightKg: 68.4,
            bodyFatPct: 19.1,
            bmi: 22.3,
            impedanceOhm: 510,
            deviceName: 'AFU-BH-TZ-B1',
            source: 'ble_scale',
          },
        ],
      },
    },
  });

  assert.deepEqual(normalized.profile.bleScaleSettings, {
    pairedDeviceId: 'AA:BB:CC:DD:EE:FF',
    pairedDeviceName: 'AFU-BH-TZ-B1',
    pairedDeviceBrand: '阿福体脂秤',
    protocolId: 'afu_boohee_b1',
  });
  assert.equal(normalized.pendingScaleReadings?.length, 1);
  assert.equal('relativeScaleLogs' in normalized, false);
  const logs = normalized.bodyMetrics['2026-12-21'].scaleLogs;
  assert.equal(logs?.length, 1);
  assert.equal(logs?.[0].id, 'sc-1');
  assert.equal(logs?.[0].weightKg, 68.4);
  assert.equal(logs?.[0].impedanceOhm, 510);
});

test('normalizeAppState forces enabled:true on stepLocationSettings and strips out-of-range stride', () => {
  const initial = createInitialState();
  assert.deepEqual(initial.profile.stepLocationSettings, { enabled: true });

  const valid = normalizeAppState({
    version: 10,
    profile: {
      ...initial.profile,
      stepLocationSettings: {
        enabled: false,
        calibratedStrideM: 0.742,
        calibrationSamples: 12,
        lastCalibratedAtMs: 1_760_000_000_000,
      },
    },
  });
  assert.deepEqual(valid.profile.stepLocationSettings, {
    enabled: true,
    calibratedStrideM: 0.742,
    calibrationSamples: 12,
    lastCalibratedAtMs: 1_760_000_000_000,
  });

  const sanitized = normalizeAppState({
    version: 10,
    profile: {
      ...initial.profile,
      stepLocationSettings: {
        enabled: true,
        calibratedStrideM: 2.9,
        calibrationSamples: -5,
      },
    },
  });
  assert.deepEqual(sanitized.profile.stepLocationSettings, {
    enabled: true,
  });
});

test('normalizeAppState normalizes urineLogs and keeps summary fields synced', () => {
  const initial = createInitialState();
  const normalized = normalizeAppState({
    version: 10,
    profile: initial.profile,
    bodyMetrics: {
      '2026-12-23': {
        date: '2026-12-23',
        waterMl: 500,
        urineLogs: [
          { id: 'u2', time: '14:10', colorLevel: 5, symptoms: ['foamy'] },
          { id: 'u1', time: '09:05', colorLevel: 2 },
          { id: 'bad', time: 'bad', colorLevel: 9 as never },
        ],
      },
    },
  });
  const m = normalized.bodyMetrics['2026-12-23'];
  assert.equal(m.urineLogs?.length, 2);
  assert.equal(m.urineLogs?.[0].id, 'u1');
  assert.equal(m.urineLogs?.[1].id, 'u2');
  assert.equal(m.urinationCount, 2);
  assert.equal(m.urineColorLevel, 5);
  assert.deepEqual(m.urineSymptoms, ['foamy']);
});

test('buildFullBackupPayload, restoreExtraPrefsFromBackup, and clearAllAppStorage handle extraPrefs and legacy backups', () => {
  const storage = new MemoryStorage();
  const prevStorage = (globalThis as Record<string, unknown>).localStorage;
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });

  try {
    setKeyboardPrefs({ keyboardScale: 115 });
    recordImeCandidateUsage('鸡胸肉');
    storage.setItem('vitallite_body_trend_period_v1', '30');
    storage.setItem('vitallite_energy_trend_span_v1', '14');
    storage.setItem('vitallite_sleep_trend_view_v1', 'duration');

    const base = createInitialState();
    const payload = buildFullBackupPayload(base);
    assert.equal(payload.extraPrefs.keyboardScale, 115);
    assert.equal(payload.extraPrefs.imeFreq?.['鸡胸肉']?.count, 1);
    assert.deepEqual(payload.extraPrefs.trendPrefs, {
      bodyPeriod: 30,
      energySpan: 14,
      sleepView: 'duration',
    });

    // 清空后健康缓存与趋势偏好归零，但保留键盘尺寸与输入法词频缓存
    clearAllAppStorage(base);
    assert.equal(getKeyboardPrefs().keyboardScale, 115);
    assert.equal(getImeCacheCount(), 1);
    assert.equal(storage.getItem('vitallite_body_trend_period_v1'), null);
    assert.equal(storage.getItem('vitallite_energy_trend_span_v1'), null);
    assert.equal(storage.getItem('vitallite_sleep_trend_view_v1'), null);

    // 恢复完整备份
    restoreExtraPrefsFromBackup(payload);
    assert.equal(getKeyboardPrefs().keyboardScale, 115);
    assert.equal(getImeCacheCount(), 1);
    assert.equal(storage.getItem('vitallite_body_trend_period_v1'), '30');
    assert.equal(storage.getItem('vitallite_energy_trend_span_v1'), '14');
    assert.equal(storage.getItem('vitallite_sleep_trend_view_v1'), 'duration');

    // 旧版无 extraPrefs 备份向后兼容不报错
    restoreExtraPrefsFromBackup(base);
    assert.equal(getKeyboardPrefs().keyboardScale, 115);
  } finally {
    clearAllAppStorage();
    Object.defineProperty(globalThis, 'localStorage', { value: prevStorage, configurable: true });
  }
});

test('clearAllAppStorage clears AI persistent/daily caches and dispatches AI_DAILY_SYNC_EVENT while preserving user prefs', () => {
  const storage = new MemoryStorage();
  const prevStorage = (globalThis as Record<string, unknown>).localStorage;
  const prevWindow = (globalThis as Record<string, unknown>).window;
  const dispatchedEvents: string[] = [];

  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
  Object.defineProperty(globalThis, 'window', {
    value: {
      dispatchEvent: (evt: Event) => {
        dispatchedEvents.push(evt.type);
        return true;
      },
    },
    configurable: true,
  });

  try {
    setKeyboardPrefs({ keyboardScale: 108 });
    recordImeCandidateUsage('燕麦片');
    const imeCountBeforeClear = getImeCacheCount();
    storage.setItem('vital_lite_ai_cache_v1', JSON.stringify({ k: { v: { ok: 1 }, exp: Date.now() + 60000, ts: Date.now() } }));
    storage.setItem('vital_lite_ai_daily_run_v2', '2026-12-24');

    const base = createInitialState();
    base.profile.layoutId = 'card_stack';
    base.profile.colorThemeId = 'sage_calm';
    base.profile.fontStyleId = 'serif';
    base.profile.bleScaleSettings = {
      enabled: true,
      autoWatch: true,
      boundDeviceId: 'scale-1',
      boundDeviceName: 'AFU-BH-TZ-B1',
    };
    base.profile.visionSettings = {
      activeModelId: 'm1',
      enableOpenFoodFacts: true,
      models: [
        {
          id: 'm1',
          name: 'DeepSeek',
          provider: 'openai_compatible',
          endpoint: 'https://api.deepseek.com/chat/completions',
          model: 'deepseek-flash',
          apiKey: 'sk-keep',
          supportsVision: true,
        },
      ],
    };

    const fresh = clearAllAppStorage(base);

    assert.equal(storage.getItem('vital_lite_ai_cache_v1'), null);
    assert.equal(storage.getItem('vital_lite_ai_daily_run_v2'), null);
    assert.ok(dispatchedEvents.includes(AI_DAILY_SYNC_EVENT));
    assert.equal(getKeyboardPrefs().keyboardScale, 108);
    assert.equal(getImeCacheCount(), imeCountBeforeClear);
    assert.ok(JSON.parse(storage.getItem('vital_lite_ime_freq_v1') || '{}')['燕麦片']?.count >= 1);
    assert.equal(fresh.profile.layoutId, 'card_stack');
    assert.equal(fresh.profile.colorThemeId, 'sage_calm');
    assert.equal(fresh.profile.fontStyleId, 'serif');
    assert.equal(fresh.profile.bleScaleSettings?.boundDeviceId, 'scale-1');
    assert.equal(fresh.profile.visionSettings.models[0].apiKey, 'sk-keep');
  } finally {
    Object.defineProperty(globalThis, 'window', { value: prevWindow, configurable: true });
    Object.defineProperty(globalThis, 'localStorage', { value: prevStorage, configurable: true });
  }
});
