import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AI_MODEL_VENDOR_PRESETS,
  DEEPSEEK_MODEL_PRESET,
  buildModelDraftPatch,
  buildNewMultimodalModel,
  canSaveModelDraft,
  createModelEditDraft,
  hasModelDraftChanges,
  isSavedApiKeyLocked,
} from '../src/utils/aiModelConfig';
import { normalizeModelEndpoint } from '../src/services/aiSkillEngine';
import {
  calculateBmiAssessment,
  getEffectiveTargets,
  getMonthlyLateNightAdvice,
  getRecommendedBodyGoals,
} from '../src/utils/nutrition';
import { calculateDailyExerciseRecommendation } from '../src/utils/exerciseRecommendation';
import { DEFAULT_PROFILE } from '../src/services/storage';

test('AI model presets strictly allow DeepSeek only with OpenAI-compatible BaseURL', () => {
  assert.equal(AI_MODEL_VENDOR_PRESETS.length, 1);
  assert.deepEqual(AI_MODEL_VENDOR_PRESETS[0], {
    id: 'deepseek',
    label: 'DeepSeek',
    provider: 'openai_compatible',
    defaultBaseUrl: 'https://api.deepseek.com',
    defaultModelId: 'deepseek-flash',
  });

  assert.equal(
    normalizeModelEndpoint('openai_compatible', DEEPSEEK_MODEL_PRESET.defaultBaseUrl, 'deepseek-flash'),
    'https://api.deepseek.com/chat/completions'
  );
  assert.equal(
    normalizeModelEndpoint('openai_compatible', 'https://proxy.example.com/openai/v1', 'deepseek-flash'),
    'https://proxy.example.com/openai/v1/chat/completions'
  );
});

test('buildNewMultimodalModel requires BaseURL, model ID, and API Key, and defaults name to DeepSeek', () => {
  assert.equal(
    buildNewMultimodalModel({
      name: '',
      endpoint: 'https://api.deepseek.com',
      model: 'deepseek-flash',
      apiKey: '   ',
    }),
    null
  );

  const created = buildNewMultimodalModel({
    id: 'm-1',
    name: '',
    endpoint: ' https://api.deepseek.com ',
    model: ' deepseek-flash ',
    apiKey: ' sk-secret-123 ',
  });
  assert.deepEqual(created, {
    id: 'm-1',
    name: 'DeepSeek',
    provider: 'openai_compatible',
    endpoint: 'https://api.deepseek.com',
    model: 'deepseek-flash',
    apiKey: 'sk-secret-123',
  });
  assert.equal(isSavedApiKeyLocked(created.apiKey), true);
});

test('saved model draft hides Cancel/Save when unchanged or reverted back to original values, and locks saved API key', () => {
  const saved = {
    endpoint: 'https://api.deepseek.com',
    model: 'deepseek-flash',
    apiKey: 'sk-live-secret',
  };

  assert.equal(isSavedApiKeyLocked(saved.apiKey), true);
  assert.equal(isSavedApiKeyLocked('   '), false);

  const initialDraft = createModelEditDraft(saved);
  assert.equal(initialDraft.apiKey, '', 'locked API key must never be exposed into edit draft');
  assert.equal(hasModelDraftChanges(saved, initialDraft), false);
  assert.equal(canSaveModelDraft(saved, initialDraft), false);

  const editedUrl = { ...initialDraft, endpoint: 'https://proxy.deepseek.example/v1' };
  assert.equal(hasModelDraftChanges(saved, editedUrl), true);
  assert.equal(canSaveModelDraft(saved, editedUrl), true);

  const revertedUrl = { ...editedUrl, endpoint: 'https://api.deepseek.com' };
  assert.equal(hasModelDraftChanges(saved, revertedUrl), false);
  assert.equal(canSaveModelDraft(saved, revertedUrl), false);

  const editedModel = { ...initialDraft, model: 'deepseek-v4.1-flash' };
  assert.equal(hasModelDraftChanges(saved, editedModel), true);
  assert.equal(canSaveModelDraft(saved, editedModel), true);

  const blankModel = { ...initialDraft, model: '   ' };
  assert.equal(hasModelDraftChanges(saved, blankModel), true);
  assert.equal(canSaveModelDraft(saved, blankModel), false);

  const revertedModel = { ...editedModel, model: 'deepseek-flash' };
  assert.equal(hasModelDraftChanges(saved, revertedModel), false);

  const patch = buildModelDraftPatch(saved, {
    endpoint: ' https://api.deepseek.com/v1 ',
    model: ' deepseek-v4 ',
    apiKey: 'sk-attacker-override',
  });
  assert.deepEqual(patch, {
    endpoint: 'https://api.deepseek.com/v1',
    model: 'deepseek-v4',
  });
  assert.equal('apiKey' in patch, false);
});

test('empty body baseline (age, heightCm, weightKg undefined) produces safe null BMI and valid nutrition/exercise outputs', () => {
  assert.equal(DEFAULT_PROFILE.age, undefined);
  assert.equal(DEFAULT_PROFILE.heightCm, undefined);
  assert.equal(DEFAULT_PROFILE.weightKg, undefined);

  const bmi = calculateBmiAssessment(
    DEFAULT_PROFILE.weightKg,
    DEFAULT_PROFILE.heightCm,
    DEFAULT_PROFILE.countryCode,
    DEFAULT_PROFILE.age
  );
  assert.equal(bmi, null);

  const goals = getRecommendedBodyGoals(DEFAULT_PROFILE);
  assert.equal(goals.weightKg, undefined);
  assert.ok(Number.isFinite(goals.calories) && goals.calories > 0);
  assert.ok(Number.isFinite(goals.waterMl) && goals.waterMl > 0);

  const lateNight = getMonthlyLateNightAdvice([], '2026-12-08', bmi);
  assert.equal(lateNight.recommendedMaxNights, 4);
  assert.equal(lateNight.maxKcalPerNight, 200);

  const targets = getEffectiveTargets(DEFAULT_PROFILE);
  const rec = calculateDailyExerciseRecommendation({
    profile: DEFAULT_PROFILE,
    targets,
    selectedDate: '2026-12-08',
    foodLogs: [],
    exerciseLogs: [],
    bodyMetrics: {
      '2026-12-08': { date: '2026-12-08', waterMl: 500, steps: 2000 },
    },
  });
  assert.equal(rec.isActive, true);
  assert.equal(rec.bmiValue, undefined);
  assert.equal(rec.bmiStatus, undefined);
  assert.ok(Number.isFinite(rec.recommendedSteps) && rec.recommendedSteps > 0);
  assert.ok(Number.isFinite(rec.recommendedStepKm) && rec.recommendedStepKm > 0);
  assert.ok(Number.isFinite(rec.recommendedTotalKcal) && rec.recommendedTotalKcal > 0);
});
