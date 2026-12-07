import test from 'node:test';
import assert from 'node:assert/strict';
import { loadAppState } from '../src/services/storage';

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
    assert.equal(state.version, 9);
    const ybl = state.profile.visionSettings.models.find((m) => m.id === 'm-ybl');
    const chat = state.profile.visionSettings.models.find((m) => m.id === 'm-chat');
    assert.equal(ybl?.supportsVision, true);
    assert.equal(chat?.supportsVision, false);
  } finally {
    Object.defineProperty(globalThis, 'localStorage', { value: prevStorage, configurable: true });
  }
});
