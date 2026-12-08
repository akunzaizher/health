import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clearAllAppStorage,
  createInitialState,
  DEFAULT_WATER_CUPS,
  loadAppState,
  MAX_WATER_CUPS,
  normalizeAppState,
} from '../src/services/storage';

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

test('storage initializes and normalizes waterCups while preserving Bristol 1-7 and urine metrics', () => {
  const initial = createInitialState();
  assert.ok(Array.isArray(initial.profile.waterCups) && initial.profile.waterCups.length >= 3);
  assert.ok(initial.profile.activeWaterCupId);

  const normalized = normalizeAppState({
    version: 10,
    profile: {
      name: '健康档案',
      countryCode: 'CN',
      customWaterCupMl: 450,
      waterCups: [
        { id: 'cup-custom', name: '运动壶', capacityMl: 600 },
        { id: 'cup-bad', name: '', capacityMl: 0 },
      ],
      activeWaterCupId: 'cup-custom',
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

  assert.equal(normalized.profile.waterCups?.length, 1);
  assert.equal(normalized.profile.waterCups?.[0].name, '运动壶');
  assert.equal(normalized.profile.waterCups?.[0].capacityMl, 600);
  assert.equal(normalized.profile.activeWaterCupId, 'cup-custom');
  assert.equal(normalized.bodyMetrics['2026-12-08'].urineColorLevel, 3);
  assert.deepEqual(normalized.bodyMetrics['2026-12-08'].urineSymptoms, ['foamy']);
  assert.equal(normalized.bodyMetrics['2026-12-08'].bowelLogs?.[0].bristolType, 4);
});

test('waterCups defaults to 3 cups, caps at 6, and clearAllAppStorage performs full global factory reset', () => {
  assert.equal(DEFAULT_WATER_CUPS.length, 3);
  assert.equal(MAX_WATER_CUPS, 6);

  const manyCups = Array.from({ length: 10 }, (_, i) => ({
    id: `cup-${i}`,
    name: `杯${i}`,
    capacityMl: 200 + i * 50,
  }));
  const capped = normalizeAppState({
    version: 10,
    profile: {
      ...createInitialState().profile,
      waterCups: manyCups,
    },
  });
  assert.equal(capped.profile.waterCups?.length, 6);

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
