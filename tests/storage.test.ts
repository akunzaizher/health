import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearAllAppStorage,
  createInitialState,
  DEFAULT_WATER_CUPS,
  loadAppState,
  MAX_WATER_CUPS,
  normalizeAppState,
  PRESET_WATER_CUPS,
} from '../src/services/storage';
import {
  appendWaterLogEntry,
  deleteWaterLogEntry,
  resetDayWater,
  subtractWaterMl,
  updateWaterLogTime,
} from '../src/utils/hydration';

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
  assert.equal(PRESET_WATER_CUPS.length, 9);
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

  // 仅保留 9 种预设水杯中的合法项并自动补齐至 3 个，同时锁定官方名称与容量
  assert.equal(normalized.profile.waterCups?.length, 3);
  const sportCup = normalized.profile.waterCups?.find((c) => c.id === 'cup-sport-750');
  assert.equal(sportCup?.name, '运动水壶');
  assert.equal(sportCup?.capacityMl, 750);
  assert.equal(normalized.profile.activeWaterCupId, 'cup-sport-750');
  assert.equal(normalized.profile.customWaterCupMl, 750);
  assert.equal(normalized.bodyMetrics['2026-12-08'].urineColorLevel, 3);
  assert.deepEqual(normalized.bodyMetrics['2026-12-08'].urineSymptoms, ['foamy']);
  assert.equal(normalized.bodyMetrics['2026-12-08'].bowelLogs?.[0].bristolType, 4);
});

test('waterCups restricts favorites to 3 of 9 presets (including 2000ml 吨吨桶) and clearAllAppStorage performs full global factory reset', () => {
  assert.equal(PRESET_WATER_CUPS.length, 9);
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
    ['cup-paper-180', 'cup-glass-250', 'cup-mug-350']
  );

  const storage = new MemoryStorage();
  const prevStorage = (globalThis as Record<string, unknown>).localStorage;
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
  try {
    storage.setItem('vital_lite_health_v1', JSON.stringify({ version: 10, foodLogs: [{ id: 'f1' }] }));
    storage.setItem('vitallite_ai_persistent_cache_v1', '{"x":1}');
    storage.setItem('vitallite_ai_daily_run_v1', '2026-12-08');
    storage.setItem('vital_lite_ime_freq_v1', '{"鸡蛋":{"count":5,"lastUsed":1}}');
    storage.setItem('vital_lite_keyboard_prefs_v1', '{"keyboardScale":120,"keyScale":115,"lastMode":"qwerty"}');

    const fresh = clearAllAppStorage();
    assert.equal(fresh.profile.countryCode, 'CN');
    assert.equal(fresh.profile.layoutId, 'aura_ring');
    assert.equal(fresh.profile.colorThemeId, 'pure_alabaster');
    assert.equal(fresh.profile.waterCups?.length, 3);
    assert.equal(fresh.foodLogs.length, 0);
    assert.equal(fresh.exerciseLogs.length, 0);
    assert.equal(Object.keys(fresh.bodyMetrics).length, 0);
    assert.equal(fresh.customFoods.length, 0);
    assert.equal(fresh.profile.visionSettings.models.length, 0);
    assert.equal(storage.getItem('vital_lite_health_v1'), null);
    assert.equal(storage.getItem('vitallite_ai_persistent_cache_v1'), null);
    assert.equal(storage.getItem('vitallite_ai_daily_run_v1'), null);
    assert.equal(storage.getItem('vital_lite_ime_freq_v1'), null);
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
