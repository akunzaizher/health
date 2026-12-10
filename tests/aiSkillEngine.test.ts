import test from 'node:test';
import assert from 'node:assert/strict';
import {
  APP_BUNDLED_RULES,
  APP_BUNDLED_SKILLS,
  VITALLITE_AI_SKILL_VERSION,
  VITALLITE_EXPERT_SKILL_PROMPT,
} from '../src/config/vitalliteAiSkill';
import {
  buildSkillProviderRequest,
  estimateDeepSeekCostRmb,
  estimateDeepSeekFlashOffPeakCostRmb,
  estimateModelCostRmb,
  estimatePeakCostRmb,
  getAiUsageTelemetry,
  getTaskMaxTokens,
  isDeepSeekPeakTime,
  normalizeModelEndpoint,
  recordProviderUsage,
  resetAiUsageTelemetryForTests,
  resetModelParamCompatForTests,
  resolveAiThinkingLevel,
  resolveEffectiveThinkingBudget,
  sanitizeApiKey,
  truncateWebSearchContext,
  type AiSkillTaskType,
  type AiThinkingLevel,
} from '../src/services/aiSkillEngine';
import {
  analyzeFoodPhoto,
  analyzeWaterPhoto,
  callMultimodalModel,
  extractJson,
  extractJsonObjectsSalvage,
  isRelevantGlobalFoodHit,
  sanitizeAndVerifyAiNutrition,
  searchFoodNutritionWithAI,
} from '../src/services/visionService';
import { verifyCountryStandardsWithAI } from '../src/services/standardVerifierService';
import type { VisionApiSettings, VisionModelItem } from '../src/types/health';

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

const DEEPSEEK_MODEL: VisionModelItem = {
  id: 'm-ds-flash',
  name: 'ybl',
  provider: 'openai_compatible',
  endpoint: 'https://api.deepseek.com/chat/completions',
  model: 'deepseek-flash',
  apiKey: 'sk-test-ds',
  supportsVision: true,
};

const CLAUDE_MODEL: VisionModelItem = {
  id: 'm-claude',
  name: 'Claude',
  provider: 'anthropic',
  endpoint: 'https://api.anthropic.com/v1/messages',
  model: 'claude-sonnet-4-5',
  apiKey: 'sk-ant-test',
  supportsVision: true,
};

const GEMINI_MODEL: VisionModelItem = {
  id: 'm-gemini',
  name: 'Gemini',
  provider: 'gemini',
  endpoint: 'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent',
  model: 'gemini-2.5-flash',
  apiKey: 'AIza-test',
  supportsVision: true,
};

test('resolveAiThinkingLevel automatically classifies tasks into low, high, and max tiers', () => {
  // low
  assert.equal(resolveAiThinkingLevel({ task: 'WATER_PHOTO' }), 'low');
  assert.equal(resolveAiThinkingLevel({ task: 'HANDWRITING_OCR' }), 'low');
  assert.equal(resolveAiThinkingLevel({ task: 'FOOD_PHOTO', photoMode: 'nutrition_label' }), 'low');
  assert.equal(resolveAiThinkingLevel({ task: 'FOOD_SEARCH', query: '鲱鱼' }), 'low');
  assert.equal(resolveAiThinkingLevel({ task: 'QUICK_FOOD_PARSE', query: '一个鸡蛋' }), 'low');

  // high
  assert.equal(resolveAiThinkingLevel({ task: 'FOOD_PHOTO', photoMode: 'fresh_food' }), 'high');
  assert.equal(resolveAiThinkingLevel({ task: 'FOOD_PHOTO', photoMode: 'auto' }), 'high');
  assert.equal(resolveAiThinkingLevel({ task: 'FOOD_SEARCH', query: '宫保鸡丁盖饭' }), 'high');
  assert.equal(resolveAiThinkingLevel({ task: 'FOOD_SEARCH', query: '瑞幸生椰拿铁少糖' }), 'high');
  assert.equal(resolveAiThinkingLevel({ task: 'QUICK_FOOD_PARSE', query: '两片全麦面包和一杯无糖拿铁' }), 'high');
  assert.equal(
    resolveAiThinkingLevel({ task: 'TOILET_REVIEW', bowelCount: 0, urinationCount: 0, foodCount: 0 }),
    'high'
  );

  // max: national official standards, holistic daily synthesis, clinical toilet correlation, clinical queries
  assert.equal(resolveAiThinkingLevel({ task: 'COUNTRY_STD' }), 'max');
  assert.equal(resolveAiThinkingLevel({ task: 'EXERCISE_REC' }), 'max');
  assert.equal(
    resolveAiThinkingLevel({ task: 'TOILET_REVIEW', bowelCount: 1, urinationCount: 4, foodCount: 3 }),
    'max'
  );
  assert.equal(
    resolveAiThinkingLevel({ task: 'TOILET_REVIEW', hasClinicalAlert: true, bowelCount: 0 }),
    'max'
  );
  assert.equal(resolveAiThinkingLevel({ task: 'FOOD_SEARCH', query: '糖尿病低升糖主食配比' }), 'max');
});

test('all tasks across OpenAI/DeepSeek, Anthropic, and Gemini share a 100% byte-identical immutable Skill system prefix', () => {
  resetModelParamCompatForTests();

  const dsLow = buildSkillProviderRequest({
    model: DEEPSEEK_MODEL,
    userPrompt: 'T:WP',
    task: 'WATER_PHOTO',
    thinkingLevel: 'low',
  });
  const dsMax = buildSkillProviderRequest({
    model: DEEPSEEK_MODEL,
    userPrompt: 'T:CS\nc=CN(中国)|g=M|a=26',
    task: 'COUNTRY_STD',
    thinkingLevel: 'max',
  });

  const dsLowMsgs = dsLow.body.messages as Array<{ role: string; content: string }>;
  const dsMaxMsgs = dsMax.body.messages as Array<{ role: string; content: string }>;
  assert.equal(dsLowMsgs[0].role, 'system');
  assert.equal(dsLowMsgs[0].content, VITALLITE_EXPERT_SKILL_PROMPT);
  assert.equal(dsMaxMsgs[0].content, dsLowMsgs[0].content, 'system prefix must be byte-identical across tasks');
  assert.equal(dsLow.body.reasoning_effort, 'low');
  assert.deepEqual(dsLow.body.thinking, { type: 'enabled' });
  assert.deepEqual(dsLow.body.response_format, { type: 'json_object' });
  assert.equal('temperature' in dsLow.body, false, 'DeepSeek thinking calls should omit ignored temperature');
  assert.equal('prompt_cache_key' in dsLow.body, false, 'DeepSeek native API does not use prompt_cache_key');
  assert.equal(dsLow.body.max_tokens, getTaskMaxTokens('WATER_PHOTO', 'low'));
  assert.equal(dsLow.body.max_tokens, 200);
  assert.equal(dsMax.body.reasoning_effort, 'max');
  assert.equal(dsMax.body.max_tokens, getTaskMaxTokens('COUNTRY_STD', 'max'));

  // Verify all 7 GitHub skills & 5 rules are bundled cleanly without YAML frontmatter
  assert.deepEqual(
    APP_BUNDLED_SKILLS.map((s) => s.id),
    [
      'clinical-nutrition',
      'nutrition-analyzer',
      'sleep-analyzer',
      'fitness-analyzer',
      'weightloss-analyzer',
      'ai-analyzer',
      'prompt-caching-strategy',
    ]
  );
  assert.deepEqual(
    APP_BUNDLED_RULES.map((r) => r.id),
    [
      'clinical-safety-and-standards',
      'vision-nutrition-ocr',
      'gi-urology-triage',
      'token-output-compression',
      'prompt-caching-invariants',
    ]
  );
  assert.ok(VITALLITE_EXPERT_SKILL_PROMPT.includes('alexclowe/awesome-claude-cowork-plugins'));
  assert.ok(VITALLITE_EXPERT_SKILL_PROMPT.includes('sickn33/agentic-awesome-skills'));
  assert.ok(VITALLITE_EXPERT_SKILL_PROMPT.includes('huifer/WellAlly-health'));
  assert.ok(VITALLITE_EXPERT_SKILL_PROMPT.includes('affaan-m/ECC'));
  assert.ok(!VITALLITE_EXPERT_SKILL_PROMPT.includes('\n---\nname:'), 'YAML frontmatter should be stripped');

  // Non-DeepSeek OpenAI-compatible sends prompt_cache_key + response_format
  const openAiReq = buildSkillProviderRequest({
    model: {
      ...DEEPSEEK_MODEL,
      id: 'm-oa',
      endpoint: 'https://api.openai.com/v1/chat/completions',
      model: 'gpt-5-mini',
    },
    userPrompt: 'T:WP',
    task: 'WATER_PHOTO',
    thinkingLevel: 'low',
  });
  assert.equal(openAiReq.body.prompt_cache_key, VITALLITE_AI_SKILL_VERSION);
  assert.deepEqual(openAiReq.body.response_format, { type: 'json_object' });

  // Anthropic explicit cache_control + adaptive effort
  const claudeMax = buildSkillProviderRequest({
    model: CLAUDE_MODEL,
    userPrompt: 'T:ER\nc=CN',
    task: 'EXERCISE_REC',
    thinkingLevel: 'max',
  });
  const claudeSys = claudeMax.body.system as Array<{ type: string; text: string; cache_control?: { type: string } }>;
  assert.equal(claudeSys[0].text, VITALLITE_EXPERT_SKILL_PROMPT);
  assert.deepEqual(claudeSys[0].cache_control, { type: 'ephemeral' });
  assert.deepEqual(claudeMax.body.thinking, { type: 'adaptive' });
  assert.deepEqual(claudeMax.body.output_config, { effort: 'max' });

  // Gemini system_instruction + thinkingConfig + JSON mode
  const gemLow = buildSkillProviderRequest({
    model: GEMINI_MODEL,
    userPrompt: 'T:WP',
    task: 'WATER_PHOTO',
    thinkingLevel: 'low',
  });
  const gemSys = gemLow.body.system_instruction as { parts: Array<{ text: string }> };
  assert.equal(gemSys.parts[0].text, VITALLITE_EXPERT_SKILL_PROMPT);
  const gemCfg = gemLow.body.generationConfig as {
    thinkingConfig?: { thinkingLevel: string };
    responseMimeType?: string;
    maxOutputTokens: number;
  };
  assert.equal(gemCfg.thinkingConfig?.thinkingLevel, 'LOW');
  assert.equal(gemCfg.responseMimeType, 'application/json');
  assert.equal(gemCfg.maxOutputTokens, 200);
});

test('callMultimodalModel automatically degrades unsupported reasoning_effort=max and strips thinking blocks cleanly', async () => {
  resetModelParamCompatForTests();
  resetAiUsageTelemetryForTests();
  const prevFetch = globalThis.fetch;
  const legacyOpenAi: VisionModelItem = {
    id: 'm-oa',
    name: 'OA',
    provider: 'openai_compatible',
    endpoint: 'https://api.openai.com/v1/chat/completions',
    model: 'o3-mini-custom',
    apiKey: 'sk-oa-test',
    supportsVision: true,
  };

  const sentEfforts: Array<unknown> = [];
  let callIndex = 0;

  try {
    globalThis.fetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      const parsed = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      sentEfforts.push(parsed.reasoning_effort);
      callIndex++;
      if (callIndex === 1) {
        return new Response(
          JSON.stringify({
            error: { message: "Invalid value: 'max'. Supported values for reasoning_effort are 'low', 'medium', 'high'." },
          }),
          { status: 400 }
        );
      }
      return new Response(
        JSON.stringify({
          choices: [{ message: { content: '{"ok":1}' } }],
          usage: {
            prompt_tokens: 1700,
            prompt_cache_hit_tokens: 1620,
            completion_tokens: 12,
          },
        }),
        { status: 200 }
      );
    }) as typeof fetch;

    const out = await callMultimodalModel('T:CS\nc=CN', legacyOpenAi, undefined, {
      task: 'COUNTRY_STD',
      thinkingLevel: 'max',
    });
    assert.equal(out, '{"ok":1}');
    assert.deepEqual(sentEfforts, ['max', 'high']);

    const tel = getAiUsageTelemetry();
    assert.ok(tel.lastCacheHitRate > 0.9, `expected >90% cache hit rate, got ${tel.lastCacheHitRate}`);

    // Anthropic: skip thinking block and return only text block
    globalThis.fetch = (async () =>
      new Response(
        JSON.stringify({
          content: [
            { type: 'thinking', thinking: 'internal clinical chain of thought...' },
            { type: 'text', text: '{"c":"杯","m":300}' },
          ],
          usage: { input_tokens: 1650, cache_read_input_tokens: 1580, output_tokens: 10 },
        }),
        { status: 200 }
      )) as typeof fetch;

    const claudeOut = await callMultimodalModel('T:WP', CLAUDE_MODEL, undefined, {
      task: 'WATER_PHOTO',
      thinkingLevel: 'low',
    });
    assert.equal(claudeOut, '{"c":"杯","m":300}');
  } finally {
    globalThis.fetch = prevFetch;
  }
});

test('compact minified JSON outputs parse cleanly and persistent cache eliminates duplicate API calls', async () => {
  resetModelParamCompatForTests();
  resetAiUsageTelemetryForTests();
  const storage = new MemoryStorage();
  const prevStorage = (globalThis as Record<string, unknown>).localStorage;
  const prevFetch = globalThis.fetch;
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });

  const settings: VisionApiSettings = {
    activeModelId: DEEPSEEK_MODEL.id,
    models: [DEEPSEEK_MODEL],
    enableOpenFoodFacts: false,
  };

  let fetchCount = 0;

  try {
    // 1. Compact food search + persistent cache hit on 2nd call
    globalThis.fetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      fetchCount++;
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      assert.equal(body.reasoning_effort, 'low');
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content:
                  '{"r":[{"n":"鲱鱼(生)","b":"","cat":"海鲜","gi":"l","k":158,"p":18,"c":0,"f":9,"na":90,"g":150,"hg":100,"h":"1条150g"}]}',
              },
            },
          ],
        }),
        { status: 200 }
      );
    }) as typeof fetch;

    const first = await searchFoodNutritionWithAI('鲱鱼', 'all', settings);
    assert.equal(first.length, 1);
    assert.equal(first[0].name, '鲱鱼(生)');
    assert.equal(first[0].libraryCategory, '肉蛋蔬果');
    assert.equal(first[0].giLevel, 'low');
    assert.equal(first[0].per100g.kcal, 158);
    assert.equal(fetchCount, 1);

    // 2nd identical query hits persistent localStorage cache -> 0 API calls
    const second = await searchFoodNutritionWithAI('鲱鱼', 'all', settings);
    assert.equal(second[0].name, '鲱鱼(生)');
    assert.equal(fetchCount, 1);

    // 2. Compact water & food photo responses
    globalThis.fetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      const userMsg = (body.messages as Array<{ content: Array<{ text?: string }> }>)[1].content[0].text ?? '';
      if (userMsg.startsWith('T:WP')) {
        assert.equal(body.reasoning_effort, 'low');
        return new Response(
          JSON.stringify({ choices: [{ message: { content: '{"c":"保温杯","m":350}' } }] }),
          { status: 200 }
        );
      }
      assert.equal(body.reasoning_effort, 'low');
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content:
                  '{"k":"l","n":"纯牛奶","b":"伊利","q":"纯牛奶","u":"j","v":274,"p":3.2,"c":4.8,"f":3.6,"na":60,"g":250}',
              },
            },
          ],
        }),
        { status: 200 }
      );
    }) as typeof fetch;

    const water = await analyzeWaterPhoto('data:image/jpeg;base64,AA==', settings);
    assert.equal(water.containerName, '保温杯');
    assert.equal(water.estimatedMl, 350);

    const foodPhoto = await analyzeFoodPhoto('data:image/jpeg;base64,AA==', 'nutrition_label', settings, []);
    assert.equal(foodPhoto.detectedKind, 'nutrition_label');
    assert.equal(foodPhoto.name, '纯牛奶');
    assert.equal(foodPhoto.per100g.kj, 274);
    assert.ok(foodPhoto.per100g.kcal > 60 && foodPhoto.per100g.kcal < 70);

    // 3. Country standards audit uses max thinking + compact tuple parsing
    let stdCalls = 0;
    globalThis.fetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      stdCalls++;
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      assert.equal(body.reasoning_effort, 'max');
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content:
                  '{"s":"c","h":"各项符合中国最新国标","sm":"指标贴合中国膳食指南2022与DRIs2023。","it":[["BMI区间","符合","符合WS/T 428成人正常范围"],["每日热量与营养","符合","宏量供能比合理"]]}',
              },
            },
          ],
        }),
        { status: 200 }
      );
    }) as typeof fetch;

    const std1 = await verifyCountryStandardsWithAI({
      countryCode: 'CN',
      gender: 'male',
      age: 26,
      visionSettings: settings,
      forceRefresh: true,
    });
    assert.equal(std1.overallStatus, 'consistent');
    assert.equal(std1.headline, '各项符合中国最新国标');
    assert.equal(std1.items.length, 2);
    assert.equal(std1.items[0].appValue, '18.5-23.9');
    assert.equal(stdCalls, 1);

    const std2 = await verifyCountryStandardsWithAI({
      countryCode: 'CN',
      gender: 'male',
      age: 26,
      visionSettings: settings,
    });
    assert.equal(std2.headline, '各项符合中国最新国标');
    assert.equal(stdCalls, 1);
  } finally {
    globalThis.fetch = prevFetch;
    Object.defineProperty(globalThis, 'localStorage', { value: prevStorage, configurable: true });
  }
});

test('all tasks stay strictly below 0.01 RMB per call on DeepSeek V4.1 Flash (warm peak & 03:00 cold off-peak) and minimize cache-miss input tokens', () => {
  // Deduplicated 7 GitHub Skills + 5 Rules stays compact (~1,300 tokens): >1,024 cache floor yet 43% leaner on cold-start cache misses
  assert.ok(
    VITALLITE_EXPERT_SKILL_PROMPT.length >= 4000 && VITALLITE_EXPERT_SKILL_PROMPT.length <= 5400,
    `unexpected compiled Skill length: ${VITALLITE_EXPERT_SKILL_PROMPT.length}`
  );

  // Vision detail optimization: WATER_PHOTO uses detail='low' to slash uncacheable image input tokens
  const wpReq = buildSkillProviderRequest({
    model: DEEPSEEK_MODEL,
    userPrompt: 'T:WP',
    dataUrl: 'data:image/jpeg;base64,AA==',
    task: 'WATER_PHOTO',
    thinkingLevel: 'low',
  });
  const wpUser = (wpReq.body.messages as Array<{ content: Array<{ image_url?: { detail?: string } }> }>)[1].content;
  assert.equal(wpUser[1].image_url?.detail, 'low');

  const fpReq = buildSkillProviderRequest({
    model: DEEPSEEK_MODEL,
    userPrompt: 'T:FP\nm=auto',
    dataUrl: 'data:image/jpeg;base64,AA==',
    task: 'FOOD_PHOTO',
    thinkingLevel: 'high',
  });
  const fpUser = (fpReq.body.messages as Array<{ content: Array<{ image_url?: { detail?: string } }> }>)[1].content;
  assert.equal(fpUser[1].image_url?.detail, 'auto');

  const cases: Array<[AiSkillTaskType, AiThinkingLevel]> = [
    ['WATER_PHOTO', 'low'],
    ['HANDWRITING_OCR', 'low'],
    ['FOOD_PHOTO', 'low'],
    ['FOOD_PHOTO', 'high'],
    ['FOOD_SEARCH', 'low'],
    ['FOOD_SEARCH', 'high'],
    ['FOOD_SEARCH', 'max'],
    ['QUICK_FOOD_PARSE', 'low'],
    ['QUICK_FOOD_PARSE', 'high'],
    ['COUNTRY_STD', 'max'],
    ['TOILET_REVIEW', 'high'],
    ['TOILET_REVIEW', 'max'],
    ['EXERCISE_REC', 'max'],
  ];

  for (const [task, level] of cases) {
    const peakCap = getTaskMaxTokens(task, level, { isPeak: true });
    const offPeakCap = getTaskMaxTokens(task, level, { isPeak: false });
    // Warm-cache Peak: ~1,300 cached prefix + 150 dynamic input + peak max_tokens output
    const warmPeakRmb = estimatePeakCostRmb(1450, 1300, peakCap);
    // Cold-start Off-Peak (0% cache hit, e.g. 06:30 review): all 1,450 input tokens miss + off-peak max_tokens output
    const coldOffPeakRmb = estimateDeepSeekFlashOffPeakCostRmb(1450, 0, offPeakCap);
    // Warm-cache Off-Peak
    const warmOffPeakRmb = estimateDeepSeekFlashOffPeakCostRmb(1450, 1300, offPeakCap);

    assert.ok(
      warmPeakRmb < 0.01,
      `warm peak exceeded ¥0.01 for task=${task} level=${level}: ¥${warmPeakRmb.toFixed(5)}`
    );
    assert.ok(
      coldOffPeakRmb < 0.01,
      `off-peak cold exceeded ¥0.01 for task=${task} level=${level}: ¥${coldOffPeakRmb.toFixed(5)}`
    );
    assert.ok(warmOffPeakRmb < 0.01);
  }

  // Exact official hard-cap table verification (all strictly < ¥0.01)
  assert.ok(Math.abs(estimatePeakCostRmb(17200, 16000, 350) - 0.00584) < 1e-6);
  assert.ok(Math.abs(estimatePeakCostRmb(26500, 25000, 600) - 0.00880) < 1e-6);
  assert.ok(Math.abs(estimatePeakCostRmb(31000, 30000, 800) - 0.00960) < 1e-6);
  assert.ok(Math.abs(estimateDeepSeekFlashOffPeakCostRmb(42000, 40000, 1600) - 0.00920) < 1e-6);

  // Cold-start Peak for all low & high tasks ALSO stays strictly < ¥0.01 thanks to deduplicated ~1,300-token prefix
  assert.ok(estimatePeakCostRmb(1450, 0, getTaskMaxTokens('FOOD_PHOTO', 'high', { isPeak: true })) < 0.01);
  assert.ok(estimatePeakCostRmb(1450, 0, getTaskMaxTokens('FOOD_SEARCH', 'low', { isPeak: true })) < 0.006);

  // Same token count converted to higher-priced flagship models (e.g. Claude Sonnet / GPT-4o) naturally exceeds ¥0.01
  const dsFlashRmb = estimateModelCostRmb('deepseek-flash', 1450, 1300, 500);
  const claudeSonnetRmb = estimateModelCostRmb('claude-sonnet-4-5', 1450, 1300, 500);
  const gpt4oRmb = estimateModelCostRmb('gpt-4o', 1450, 1300, 500);
  assert.ok(dsFlashRmb < 0.005, `expected deepseek-flash < ¥0.005, got ¥${dsFlashRmb.toFixed(5)}`);
  assert.ok(claudeSonnetRmb > 0.01, `expected claude-sonnet > ¥0.01, got ¥${claudeSonnetRmb.toFixed(5)}`);
  assert.ok(gpt4oRmb > 0.01, `expected gpt-4o > ¥0.01, got ¥${gpt4oRmb.toFixed(5)}`);
});

test('normalizeModelEndpoint repairs common URL mistakes and callMultimodalModel handles length-stepdown & network errors cleanly', async () => {
  resetModelParamCompatForTests();
  resetAiUsageTelemetryForTests();
  assert.equal(
    normalizeModelEndpoint('openai_compatible', 'api.deepseek.com', 'deepseek-flash'),
    'https://api.deepseek.com/chat/completions'
  );
  assert.equal(
    normalizeModelEndpoint('openai_compatible', ' https://api.deepseek.com/v1/ ', 'deepseek-flash'),
    'https://api.deepseek.com/v1/chat/completions'
  );
  assert.equal(
    normalizeModelEndpoint('openai_compatible', 'https://api.deepseek.com/chat/completio\u200B', 'deepseek-flash'),
    'https://api.deepseek.com/chat/completions'
  );
  assert.equal(sanitizeApiKey(' sk-abc\u200B\r\n '), 'sk-abc');

  const prevFetch = globalThis.fetch;
  try {
    // 1. finish_reason=length with empty content automatically steps down max -> high
    const seenLevels: unknown[] = [];
    let idx = 0;
    globalThis.fetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      seenLevels.push(body.reasoning_effort);
      idx++;
      if (idx === 1) {
        return new Response(
          JSON.stringify({
            choices: [{ finish_reason: 'length', message: { content: '' } }],
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          choices: [{ finish_reason: 'stop', message: { content: '{"s":"c","h":"ok"}' } }],
        }),
        { status: 200 }
      );
    }) as typeof fetch;

    const text = await callMultimodalModel('T:CS\nc=CN', DEEPSEEK_MODEL, undefined, {
      task: 'COUNTRY_STD',
      thinkingLevel: 'max',
    });
    assert.equal(text, '{"s":"c","h":"ok"}');
    assert.deepEqual(seenLevels, ['max', 'high']);

    // 2. Raw browser TypeError('Failed to fetch') turns into friendly Chinese network error
    globalThis.fetch = (async () => {
      throw new TypeError('Failed to fetch');
    }) as typeof fetch;

    await assert.rejects(
      () =>
        callMultimodalModel('T:WP', DEEPSEEK_MODEL, undefined, {
          task: 'WATER_PHOTO',
          thinkingLevel: 'low',
        }),
      (err: unknown) =>
        err instanceof Error &&
        err.message === '网络连接失败，请检查接口地址或代理网络' &&
        !/failed to fetch/i.test(err.message)
    );
  } finally {
    globalThis.fetch = prevFetch;
  }
});

test('peak/off-peak router, cost circuit breaker, and two-stage web_search with 400 fallback keep every call strictly < 0.01 RMB', async () => {
  resetModelParamCompatForTests();
  resetAiUsageTelemetryForTests();

  // Tuesday 10:30 Beijing (02:30 UTC) = Peak; Tuesday 06:30 Beijing (Mon 22:30 UTC) = Off-Peak; Saturday 10:30 = Off-Peak
  const tuePeak = new Date('2026-12-08T02:30:00Z');
  const tue0630OffPeak = new Date('2026-12-07T22:30:00Z');
  const tueLunchOffPeak = new Date('2026-12-08T04:30:00Z'); // 12:30 CST
  const satMorningOffPeak = new Date('2026-12-12T02:30:00Z'); // Sat 10:30 CST

  assert.equal(isDeepSeekPeakTime(tuePeak), true);
  assert.equal(isDeepSeekPeakTime(tue0630OffPeak), false);
  assert.equal(isDeepSeekPeakTime(tueLunchOffPeak), false);
  assert.equal(isDeepSeekPeakTime(satMorningOffPeak), false);

  // Off-peak 06:30 review gets max + 1600; Peak gets max + 800 + |ct<=300 suffix
  const offPeakBudget = resolveEffectiveThinkingBudget(
    { task: 'EXERCISE_REC' },
    { now: tue0630OffPeak }
  );
  assert.equal(offPeakBudget.thinkingLevel, 'max');
  assert.equal(offPeakBudget.maxTokens, 1600);
  assert.equal(offPeakBudget.userPromptSuffix, '');

  const peakBudget = resolveEffectiveThinkingBudget(
    { task: 'EXERCISE_REC' },
    { now: tuePeak }
  );
  assert.equal(peakBudget.thinkingLevel, 'max');
  assert.equal(peakBudget.maxTokens, 800);
  assert.equal(peakBudget.userPromptSuffix, '|ct<=300');

  // Circuit breaker activates after 3 consecutive cache hit rates < 80% -> downgrades non-urgent peak max to high 600
  for (let i = 0; i < 3; i++) {
    recordProviderUsage(
      { usage: { prompt_tokens: 1500, prompt_cache_hit_tokens: 500, completion_tokens: 200 } },
      'high',
      'FOOD_SEARCH',
      tuePeak
    );
  }
  const tel = getAiUsageTelemetry();
  assert.equal(tel.consecutiveLowCacheHits, 3);
  assert.equal(tel.circuitBreakerActive, true);
  assert.ok(estimateDeepSeekCostRmb({ promptTokens: 1500, cacheHitTokens: 500, completionTokens: 200, isPeak: true }) < 0.01);

  const guardedPeak = resolveEffectiveThinkingBudget(
    { task: 'EXERCISE_REC', hasClinicalAlert: false },
    { now: tuePeak }
  );
  assert.equal(guardedPeak.thinkingLevel, 'high');
  assert.equal(guardedPeak.maxTokens, 600);
  assert.equal(guardedPeak.downgradedByGuard, true);

  // Urgent clinical red-flag still keeps max 800 even when circuit breaker is active
  const urgentPeak = resolveEffectiveThinkingBudget(
    { task: 'TOILET_REVIEW', hasClinicalAlert: true },
    { now: tuePeak }
  );
  assert.equal(urgentPeak.thinkingLevel, 'max');
  assert.equal(urgentPeak.maxTokens, 800);

  // Web search snippet truncation strictly caps output length
  const longText = '营养成分热量蛋白质碳水脂肪钠'.repeat(200);
  const truncated = truncateWebSearchContext(longText, 500);
  assert.ok(truncated.length < longText.length && truncated.length <= 800);

  // Two-stage web_search flow (Round 1 low 150 + Round 2 high 450) with graceful 400 tools fallback
  const prevFetch = globalThis.fetch;
  const capturedCalls: Array<{ maxTokens?: unknown; effort?: unknown; hasTools?: boolean }> = [];
  const storage = new MemoryStorage();
  const prevStorage = (globalThis as Record<string, unknown>).localStorage;
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });

  try {
    let callNo = 0;
    globalThis.fetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      capturedCalls.push({
        maxTokens: body.max_tokens,
        effort: body.reasoning_effort,
        hasTools: Array.isArray(body.tools),
      });
      callNo++;
      if (callNo === 1) {
        // Simulate gateway rejecting tools: [{type: 'web_search'}] -> auto-fallback retry without tools
        return new Response(JSON.stringify({ error: { message: 'unsupported tools web_search' } }), {
          status: 400,
        });
      }
      if (callNo === 2) {
        return new Response(
          JSON.stringify({ choices: [{ message: { content: '{"sq":"luckin coconut latte","n":"瑞幸生椰拿铁"}' } }] }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content:
                  '{"r":[{"n":"瑞幸生椰拿铁(少糖)","b":"瑞幸","cat":"饮料","gi":"m","k":62,"p":1.8,"c":6.5,"f":3.1,"na":45,"g":380,"hg":300,"h":"1杯380ml"}]}',
              },
            },
          ],
        }),
        { status: 200 }
      );
    }) as typeof fetch;

    const items = await searchFoodNutritionWithAI('瑞幸生椰拿铁少糖', 'snack', {
      activeModelId: DEEPSEEK_MODEL.id,
      models: [DEEPSEEK_MODEL],
      enableOpenFoodFacts: false,
    });
    assert.equal(items.length, 1);
    assert.equal(items[0].name, '瑞幸生椰拿铁(少糖)');
    assert.equal(capturedCalls[0].maxTokens, 150);
    assert.equal(capturedCalls[0].effort, 'low');
    assert.equal(capturedCalls[0].hasTools, true);
    assert.equal(capturedCalls[1].hasTools, false);
    assert.equal(capturedCalls[2].maxTokens, 450);
    assert.equal(capturedCalls[2].effort, 'high');
  } finally {
    globalThis.fetch = prevFetch;
    Object.defineProperty(globalThis, 'localStorage', { value: prevStorage, configurable: true });
    resetAiUsageTelemetryForTests();
  }
});

test('AI query handles HTTP 422 fallback, truncated JSON salvage, low-tier disableThinking retry, new store/brand recognition, and kJ/macro verification', async () => {
  resetModelParamCompatForTests();
  resetAiUsageTelemetryForTests();
  const storage = new MemoryStorage();
  const prevStorage = (globalThis as Record<string, unknown>).localStorage;
  const prevFetch = globalThis.fetch;
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });

  const settings: VisionApiSettings = {
    activeModelId: DEEPSEEK_MODEL.id,
    models: [DEEPSEEK_MODEL],
    enableOpenFoodFacts: false,
  };

  try {
    // 1. Progressive HTTP 422 compat fallback (tools -> response_format -> succeeds cleanly)
    let calls422 = 0;
    const seenBodies: Array<Record<string, unknown>> = [];
    globalThis.fetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      seenBodies.push(body);
      calls422++;
      if (calls422 === 1) {
        return new Response(JSON.stringify({ detail: 'Unprocessable Entity' }), { status: 422 });
      }
      if (calls422 === 2) {
        return new Response(JSON.stringify({ detail: 'Unprocessable Entity' }), { status: 422 });
      }
      return new Response(
        JSON.stringify({
          choices: [
            {
              finish_reason: 'stop',
              message: {
                content:
                  '{"r":[{"n":"东阿阿胶 阿胶枣","b":"东阿阿胶","ek":"b","sc":"零食","src":"官方成分表","gi":"h","k":318,"p":2.4,"c":74.5,"f":0.8,"na":45,"g":30,"hg":25,"h":"3颗约30g"}]}',
              },
            },
          ],
        }),
        { status: 200 }
      );
    }) as typeof fetch;

    const jujube = await searchFoodNutritionWithAI('阿胶枣', 'all', settings);
    assert.equal(jujube.length, 1);
    assert.equal(jujube[0].brand, '东阿阿胶');
    assert.equal(jujube[0].brandKind, 'brand');
    assert.equal(jujube[0].subCategory, '零食');
    assert.equal(jujube[0].dataSource, '官方成分表');
    assert.equal(calls422, 3);
    assert.equal('tools' in seenBodies[0], true);
    assert.equal('tools' in seenBodies[1], false);
    assert.equal('response_format' in seenBodies[1], true);
    assert.equal('response_format' in seenBodies[2], false);

    // 2. Low-tier length truncation retries with thinking disabled, and new brand returns multiple representative SKUs
    resetModelParamCompatForTests();
    let xdjCalls = 0;
    const xdjBodies: Array<Record<string, unknown>> = [];
    globalThis.fetch = (async (_url: RequestInfo | URL, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
      xdjBodies.push(body);
      xdjCalls++;
      if (xdjCalls === 1) {
        return new Response(
          JSON.stringify({
            choices: [{ finish_reason: 'length', message: { content: '{"r":[{"n":"小当家 干脆面' } }],
          }),
          { status: 200 }
        );
      }
      return new Response(
        JSON.stringify({
          choices: [
            {
              finish_reason: 'stop',
              message: {
                content:
                  '{"r":[{"n":"小当家 干脆面（香葱味）","b":"小当家","ek":"b","sc":"零食","src":"官方成分表","gi":"h","k":476,"p":9.2,"c":60.5,"f":21.6,"na":980,"g":28,"hg":28,"h":"1袋28g"},{"n":"小当家 干脆面（烧烤味）","b":"小当家","ek":"b","sc":"零食","src":"官方成分表","gi":"h","k":482,"p":9.0,"c":59.8,"f":22.4,"na":1020,"g":28,"hg":28,"h":"1袋28g"}]}',
              },
            },
          ],
        }),
        { status: 200 }
      );
    }) as typeof fetch;

    const xdj = await searchFoodNutritionWithAI('小当家', 'all', settings);
    assert.equal(xdj.length, 2);
    assert.equal(xdj[0].brand, '小当家');
    assert.equal(xdj[0].brandKind, 'brand');
    assert.equal(xdj[0].subCategory, '零食');
    assert.equal(xdjCalls, 2);
    assert.deepEqual(xdjBodies[1].thinking, { type: 'disabled' });

    // 3. Truncated array salvage + trailing comma JSON repair
    const salvaged = extractJsonObjectsSalvage<{ n?: string; k?: number }>(
      '{"r":[{"n":"山野茶室 桂花乌龙","k":42},{"n":"山野茶室 茉莉轻乳","k":58},{"n":"半截未闭合'
    );
    assert.equal(salvaged.length, 2);
    assert.equal(salvaged[1].n, '山野茶室 茉莉轻乳');
    assert.deepEqual(extractJson<{ a: number }>('```json\n{"a":1,}\n```'), { a: 1 });

    // 4. kJ mistaken as kcal auto-correction + macro energy inconsistency warning
    const kjFix = sanitizeAndVerifyAiNutrition({
      kcal: 1992,
      protein: 9.2,
      carbs: 60.5,
      fat: 21.6,
      name: '干脆面',
    });
    assert.ok(kjFix.per100g.kcal > 470 && kjFix.per100g.kcal < 482);
    assert.equal(kjFix.energyWarning, false);

    const mismatched = sanitizeAndVerifyAiNutrition({
      kcal: 50,
      protein: 10,
      carbs: 50,
      fat: 20,
      name: '某糕点',
    });
    assert.equal(mismatched.energyWarning, true);

    // 5. CJK query must not be hijacked by unrelated English Open Food Facts items
    assert.equal(
      isRelevantGlobalFoodHit(
        {
          id: 'off-1',
          name: 'Red Dates Candy',
          category: '包装零食',
          mealScopes: ['snack'],
          per100g: { kcal: 320, protein: 2, carbs: 75, fat: 1 },
          defaultServingG: 30,
        },
        '阿胶枣'
      ),
      false
    );
  } finally {
    globalThis.fetch = prevFetch;
    Object.defineProperty(globalThis, 'localStorage', { value: prevStorage, configurable: true });
    resetAiUsageTelemetryForTests();
  }
});
