import type { PhotoScanMode, VisionModelItem } from '../types/health';
import {
  VITALLITE_AI_SKILL_VERSION,
  VITALLITE_EXPERT_SKILL_PROMPT,
} from '../config/vitalliteAiSkill';

export type AiThinkingLevel = 'low' | 'high' | 'max';

export type AiSkillTaskType =
  | 'VISION_PROBE'
  | 'WATER_PHOTO'
  | 'HANDWRITING_OCR'
  | 'FOOD_PHOTO'
  | 'FOOD_SEARCH'
  | 'QUICK_FOOD_PARSE'
  | 'COUNTRY_STD'
  | 'TOILET_REVIEW'
  | 'EXERCISE_REC';

export interface AiThinkingContext {
  task: AiSkillTaskType;
  query?: string;
  photoMode?: PhotoScanMode;
  hasClinicalAlert?: boolean;
  bowelCount?: number;
  urinationCount?: number;
  foodCount?: number;
}

const CLINICAL_MAX_QUERY_RE =
  /血糖|控糖|糖尿|减脂餐|生酮|痛风|尿酸|肾病|肾炎|低钠|高血压|高血脂|孕妇|妊娠|月子|术后|医嘱|临床|膳食指南|国标|标准|配比|全天|方案|升糖|胰岛素/i;

const COMPOSITE_HIGH_QUERY_RE =
  /盖饭|拌饭|炒饭|拉面|米线|螺蛳粉|麻辣烫|火锅|汉堡|披萨|沙拉|套餐|便当|炒|烧|炖|焖|烤|炸|卤|煲|粥|汤|奶茶|拿铁|摩卡|星冰乐|少糖|半糖|去冰|低脂|零卡|拼盘|全家桶|双层|芝士|照烧|宫保|鱼香|水煮|麻辣/i;

/**
 * 自动识别任务复杂度与临床/国标专家需求，动态分配 low / high / max 三级思考程度：
 * - max：各国最新官方健康标准核验、全量生理+饮食+运动+恢复综合推荐、带体征/饮食关联的消化泌尿临床复核、临床/特种人群营养检索
 * - high：复合菜肴/外卖/包装餐食识图估算、复合餐食营养检索、多食物句子拆解、空白日如厕常规复核
 * - low：拍照识水、手写识别、成分表直读 OCR、单一常规食材营养查询、简单单食物拆解、多模态探针
 */
export function resolveAiThinkingLevel(ctx: AiThinkingContext): AiThinkingLevel {
  switch (ctx.task) {
    case 'COUNTRY_STD':
    case 'EXERCISE_REC':
      return 'max';

    case 'TOILET_REVIEW': {
      const hasClinicalData =
        Boolean(ctx.hasClinicalAlert) ||
        (ctx.bowelCount ?? 0) > 0 ||
        (ctx.urinationCount ?? 0) > 0 ||
        (ctx.foodCount ?? 0) > 0;
      return hasClinicalData ? 'max' : 'high';
    }

    case 'FOOD_SEARCH': {
      const q = (ctx.query ?? '').trim();
      if (CLINICAL_MAX_QUERY_RE.test(q)) return 'max';
      if (q.length >= 6 || COMPOSITE_HIGH_QUERY_RE.test(q)) return 'high';
      return 'low';
    }

    case 'FOOD_PHOTO':
      return ctx.photoMode === 'nutrition_label' ? 'low' : 'high';

    case 'QUICK_FOOD_PARSE': {
      const q = (ctx.query ?? '').trim();
      if (q.length >= 12 || /[，,、+＋和与]/.test(q)) return 'high';
      return 'low';
    }

    case 'WATER_PHOTO':
    case 'HANDWRITING_OCR':
    case 'VISION_PROBE':
    default:
      return 'low';
  }
}

/**
 * 为每个任务与思考级别分配防截断且受控的 max_tokens 上限（以 DeepSeek V4.1 Flash 计费为基准）：
 * - 注意：厂商 Prompt Cache 仅缓存输入 Token，输出 Token（含思考 reasoning_content）全额计费，是费用最主要来源；
 *   因此通过 Skill 压缩思考链长度控实际输出，同时将 max_tokens 留足防截断余量，避免 finish_reason=length 触发重试导致费用翻倍。
 * - DeepSeek V4.1 Flash 高峰单价（USD/1M × 7.25）：
 *   缓存命中输入 $0.006 (¥0.0435) / 未命中输入 $0.30 (¥2.175) / 输出含思考 $1.20 (¥8.70)；凌晨 03:00 谷峰再享 5 折。
 * - 热缓存（7 Skills + 5 Rules ≈ 2,200 cached tokens + ~180 动态输入 ≈ ¥0.00049）下：
 *   - low (180~320 tokens): 典型实耗 ¥0.0009~¥0.0021，最坏满额 ¥0.0021~¥0.0033
 *   - high (640 tokens): 典型实耗 ¥0.0027~¥0.0038，最坏满额 ¥0.0061
 *   - max (900~1024 tokens): 典型实耗 ¥0.0038~¥0.0044（凌晨 3 点谷峰 ¥0.0021），最坏满额 ¥0.0083~¥0.0094（均严格 < ¥0.01）
 * - 注：切换至单价更高的其他模型（如 Claude Sonnet/Opus、GPT-4o/5 等）时，相同 Token 预算换算后的金额会按该模型单价同比上浮。
 */
export function getTaskMaxTokens(task: AiSkillTaskType, level: AiThinkingLevel): number {
  if (task === 'VISION_PROBE') return 1;
  if (task === 'WATER_PHOTO' || task === 'HANDWRITING_OCR') return 180;
  if (level === 'low') {
    return task === 'FOOD_SEARCH' ? 320 : 280;
  }
  if (level === 'high') {
    return 640;
  }
  // max
  if (task === 'COUNTRY_STD') return 1024;
  if (task === 'EXERCISE_REC') return 980;
  if (task === 'TOILET_REVIEW') return 960;
  return 900;
}

export function stepDownThinkingLevel(level: AiThinkingLevel): AiThinkingLevel | null {
  if (level === 'max') return 'high';
  if (level === 'high') return 'low';
  return null;
}

export function sanitizeApiKey(rawKey: string): string {
  return (rawKey || '').replace(/[\u200B-\u200D\uFEFF\r\n\t\s]/g, '').trim();
}

/**
 * 规范化接口地址，自动修正常见误填（缺 https://、仅填域名或 /v1 缺 /chat/completions、尾部空白/不可见字符），
 * 避免浏览器因地址异常或 404 无 CORS 头报 Failed to fetch。
 */
export function normalizeModelEndpoint(
  provider: VisionModelItem['provider'],
  rawEndpoint: string,
  modelId: string
): string {
  let clean = (rawEndpoint || '').replace(/[\u200B-\u200D\uFEFF\r\n\t\s]/g, '');
  if (!clean) {
    if (provider === 'gemini') {
      return `https://generativelanguage.googleapis.com/v1beta/models/${modelId.trim() || 'gemini-2.0-flash'}:generateContent`;
    }
    if (provider === 'anthropic') {
      return 'https://api.anthropic.com/v1/messages';
    }
    return 'https://api.openai.com/v1/chat/completions';
  }

  if (!/^https?:\/\//i.test(clean)) {
    clean = `https://${clean}`;
  }
  clean = clean.replace(/\/+$/, '');

  if (provider === 'openai_compatible') {
    try {
      const parsed = new URL(clean);
      const p = parsed.pathname.replace(/\/+$/, '');
      if (!p || p === '/v1' || p === '/beta') {
        parsed.pathname = `${p}/chat/completions`;
        return parsed.toString();
      }
      // 修复常见尾部截断（如 /chat/completio）
      if (/\/chat\/completio[n]?$/i.test(p)) {
        parsed.pathname = p.replace(/\/chat\/completio[n]?$/i, '/chat/completions');
        return parsed.toString();
      }
    } catch {
      return clean;
    }
  } else if (provider === 'anthropic') {
    try {
      const parsed = new URL(clean);
      const p = parsed.pathname.replace(/\/+$/, '');
      if (!p) {
        parsed.pathname = '/v1/messages';
        return parsed.toString();
      }
      if (p === '/v1') {
        parsed.pathname = '/v1/messages';
        return parsed.toString();
      }
    } catch {
      return clean;
    }
  }

  return clean;
}

/**
 * 按 DeepSeek V4.1 Flash 单价估算单次调用全量人民币成本（未命中输入 + 缓存命中输入 + 输出含思考）
 */
export function estimatePeakCostRmb(
  promptTokens: number,
  cacheHitTokens: number,
  completionTokens: number
): number {
  const missTokens = Math.max(0, promptTokens - cacheHitTokens);
  // Peak USD/1M * 7.25 RMB/USD: hit=$0.006 (¥0.0435), miss=$0.30 (¥2.175), out=$1.20 (¥8.70)
  return (
    (cacheHitTokens * 0.0435 + missTokens * 2.175 + completionTokens * 8.7) / 1_000_000
  );
}

export function estimateDeepSeekFlashOffPeakCostRmb(
  promptTokens: number,
  cacheHitTokens: number,
  completionTokens: number
): number {
  const missTokens = Math.max(0, promptTokens - cacheHitTokens);
  // Off-Peak USD/1M * 7.25 RMB/USD: hit=$0.003 (¥0.02175), miss=$0.15 (¥1.0875), out=$0.60 (¥4.35)
  return (
    (cacheHitTokens * 0.02175 + missTokens * 1.0875 + completionTokens * 4.35) / 1_000_000
  );
}

export interface ModelPricingRmbPer1M {
  missInput: number;
  hitInput: number;
  output: number;
}

const MODEL_PRICING_TABLE: Array<{ pattern: RegExp; pricing: ModelPricingRmbPer1M }> = [
  // DeepSeek V4.1 Flash (Peak)
  { pattern: /deepseek.*flash/i, pricing: { missInput: 2.175, hitInput: 0.0435, output: 8.7 } },
  // DeepSeek Chat / Reasoner (R1/V3)
  { pattern: /deepseek/i, pricing: { missInput: 2.0, hitInput: 0.2, output: 8.0 } },
  // Gemini 2.5 / 2.0 Flash
  { pattern: /gemini.*flash/i, pricing: { missInput: 2.18, hitInput: 0.22, output: 18.1 } },
  // Gemini Pro
  { pattern: /gemini.*pro/i, pricing: { missInput: 9.06, hitInput: 2.27, output: 72.5 } },
  // OpenAI GPT-4o-mini / GPT-5-mini
  { pattern: /gpt-?(4o|5)-?mini/i, pricing: { missInput: 1.09, hitInput: 0.54, output: 4.35 } },
  // OpenAI GPT-4o / GPT-5
  { pattern: /gpt-?(4o|5)/i, pricing: { missInput: 18.1, hitInput: 9.06, output: 72.5 } },
  // Claude Haiku
  { pattern: /claude.*haiku/i, pricing: { missInput: 5.8, hitInput: 0.58, output: 29.0 } },
  // Claude Opus
  { pattern: /claude.*opus/i, pricing: { missInput: 108.75, hitInput: 10.88, output: 543.75 } },
  // Claude Sonnet
  { pattern: /claude/i, pricing: { missInput: 21.75, hitInput: 2.18, output: 108.75 } },
];

/**
 * 根据模型 ID 将相同的 Token 消耗换算为对应模型的人民币估算费用。
 * 说明：< ¥0.01 的预算上限以 DeepSeek V4.1 Flash 为基准；换算至高价旗舰模型时费用会按单价比例上升。
 */
export function estimateModelCostRmb(
  modelId: string,
  promptTokens: number,
  cacheHitTokens: number,
  completionTokens: number
): number {
  const missTokens = Math.max(0, promptTokens - cacheHitTokens);
  const matched = MODEL_PRICING_TABLE.find((entry) => entry.pattern.test(modelId || ''));
  const p = matched?.pricing ?? { missInput: 2.175, hitInput: 0.0435, output: 8.7 };
  return (
    (cacheHitTokens * p.hitInput + missTokens * p.missInput + completionTokens * p.output) /
    1_000_000
  );
}

export function isDeepSeekModel(model: Pick<VisionModelItem, 'endpoint' | 'model' | 'name'>): boolean {
  return /deepseek/i.test(`${model.endpoint || ''} ${model.model || ''}`);
}

/**
 * 运行时模型参数兼容性自适应缓存：
 * 若某代理或旧模型不支持 reasoning_effort / thinking / max_tokens / temperature / thinkingConfig 等，
 * 自动降级一次并记住该模型签名，避免后续重复触发 HTTP 400。
 */
export interface ModelParamCompat {
  noReasoningEffort?: boolean;
  downgradeMaxToHigh?: boolean;
  noThinkingObject?: boolean;
  noResponseFormat?: boolean;
  noPromptCacheKey?: boolean;
  useMaxCompletionTokens?: boolean;
  noTemperature?: boolean;
  noImageDetail?: boolean;
  noAnthropicThinking?: boolean;
  noAnthropicCacheControl?: boolean;
  noGeminiThinkingConfig?: boolean;
  noGeminiJsonMode?: boolean;
}

const modelCompatMap = new Map<string, ModelParamCompat>();

export function getModelCompatKey(model: Pick<VisionModelItem, 'provider' | 'endpoint' | 'model'>): string {
  return `${model.provider}|${(model.endpoint || '').trim()}|${(model.model || '').trim()}`;
}

export function getModelParamCompat(
  model: Pick<VisionModelItem, 'provider' | 'endpoint' | 'model'>
): ModelParamCompat {
  return modelCompatMap.get(getModelCompatKey(model)) ?? {};
}

export function resetModelParamCompatForTests(): void {
  modelCompatMap.clear();
}

export function applyCompatFallbackFromError(
  model: Pick<VisionModelItem, 'provider' | 'endpoint' | 'model'>,
  errBody: string,
  level: AiThinkingLevel
): boolean {
  const key = getModelCompatKey(model);
  const cur: ModelParamCompat = { ...(modelCompatMap.get(key) ?? {}) };
  let changed = false;

  if (model.provider === 'openai_compatible') {
    if (
      level === 'max' &&
      !cur.downgradeMaxToHigh &&
      /reasoning_effort.*(?:invalid|supported|enum|must be|one of)|invalid.*'max'|invalid.*"max"/i.test(
        errBody
      )
    ) {
      cur.downgradeMaxToHigh = true;
      changed = true;
    } else if (
      !cur.noReasoningEffort &&
      /reasoning_effort/i.test(errBody) &&
      /unknown|unrecognized|unsupported|unexpected|not allowed|extra_forbidden|invalid/i.test(errBody)
    ) {
      cur.noReasoningEffort = true;
      changed = true;
    }
    if (
      !cur.noThinkingObject &&
      /\bthinking\b/i.test(errBody) &&
      /unknown|unrecognized|unsupported|unexpected|not allowed|extra_forbidden|invalid/i.test(errBody)
    ) {
      cur.noThinkingObject = true;
      changed = true;
    }
    if (!cur.noResponseFormat && /response_format|json_object/i.test(errBody)) {
      cur.noResponseFormat = true;
      changed = true;
    }
    if (!cur.noPromptCacheKey && /prompt_cache_key/i.test(errBody)) {
      cur.noPromptCacheKey = true;
      changed = true;
    }
    if (!cur.useMaxCompletionTokens && /max_completion_tokens/i.test(errBody)) {
      cur.useMaxCompletionTokens = true;
      changed = true;
    }
    if (
      !cur.noTemperature &&
      /\btemperature\b/i.test(errBody) &&
      /unsupported|not supported|invalid|only.*default|cannot/i.test(errBody)
    ) {
      cur.noTemperature = true;
      changed = true;
    }
    if (
      !cur.noImageDetail &&
      /\bdetail\b/i.test(errBody) &&
      /image_url|unknown|unrecognized|unsupported|invalid/i.test(errBody)
    ) {
      cur.noImageDetail = true;
      changed = true;
    }
  } else if (model.provider === 'anthropic') {
    if (
      !cur.noAnthropicThinking &&
      /thinking|output_config|\beffort\b/i.test(errBody) &&
      /unknown|unrecognized|unsupported|invalid|not allowed|extra/i.test(errBody)
    ) {
      cur.noAnthropicThinking = true;
      changed = true;
    }
    if (!cur.noAnthropicCacheControl && /cache_control/i.test(errBody)) {
      cur.noAnthropicCacheControl = true;
      changed = true;
    }
  } else if (model.provider === 'gemini') {
    if (
      !cur.noGeminiThinkingConfig &&
      /thinkingConfig|thinkingLevel|thinking_config|thinking_level/i.test(errBody)
    ) {
      cur.noGeminiThinkingConfig = true;
      changed = true;
    }
    if (!cur.noGeminiJsonMode && /responseMimeType|response_mime_type/i.test(errBody)) {
      cur.noGeminiJsonMode = true;
      changed = true;
    }
  }

  if (changed) {
    modelCompatMap.set(key, cur);
  }
  return changed;
}

export interface BuiltProviderPayload {
  url: string;
  headers: Record<string, string>;
  body: Record<string, unknown>;
}

/**
 * 构造统一带不可变 VitalLite Skill 系统前缀 + 三级思考参数 + 紧凑输出上限的各协议请求体。
 */
export function buildSkillProviderRequest(params: {
  model: VisionModelItem;
  userPrompt: string;
  dataUrl?: string;
  task: AiSkillTaskType;
  thinkingLevel: AiThinkingLevel;
  compat?: ModelParamCompat;
}): BuiltProviderPayload {
  const { model, userPrompt, dataUrl, task, thinkingLevel } = params;
  const compat = params.compat ?? getModelParamCompat(model);
  const apiKey = sanitizeApiKey(model.apiKey);
  const maxTokens = getTaskMaxTokens(task, thinkingLevel);

  if (model.provider === 'gemini') {
    const endpoint = normalizeModelEndpoint('gemini', model.endpoint, model.model);
    const url = endpoint.includes('key=')
      ? endpoint
      : `${endpoint}${endpoint.includes('?') ? '&' : '?'}key=${encodeURIComponent(apiKey)}`;

    const parts: Array<Record<string, unknown>> = [{ text: userPrompt }];
    if (dataUrl) {
      const base64Data = dataUrl.split(',')[1] ?? '';
      const mimeType = dataUrl.match(/^data:(.*?);base64,/)?.[1] ?? 'image/jpeg';
      parts.push({ inline_data: { mime_type: mimeType, data: base64Data } });
    }

    const generationConfig: Record<string, unknown> = {
      temperature: 0.1,
      maxOutputTokens: maxTokens,
    };
    if (!compat.noGeminiJsonMode) {
      generationConfig.responseMimeType = 'application/json';
    }
    if (!compat.noGeminiThinkingConfig) {
      generationConfig.thinkingConfig = {
        thinkingLevel:
          thinkingLevel === 'max' ? 'HIGH' : thinkingLevel === 'high' ? 'MEDIUM' : 'LOW',
      };
    }

    return {
      url,
      headers: { 'Content-Type': 'application/json' },
      body: {
        system_instruction: {
          parts: [{ text: VITALLITE_EXPERT_SKILL_PROMPT }],
        },
        contents: [{ role: 'user', parts }],
        generationConfig,
      },
    };
  }

  if (model.provider === 'anthropic') {
    const endpoint = normalizeModelEndpoint('anthropic', model.endpoint, model.model);
    const content: Array<Record<string, unknown>> = [];
    if (dataUrl) {
      const base64Data = dataUrl.split(',')[1] ?? '';
      const mimeType = dataUrl.match(/^data:(.*?);base64,/)?.[1] ?? 'image/jpeg';
      content.push({
        type: 'image',
        source: { type: 'base64', media_type: mimeType, data: base64Data },
      });
    }
    content.push({ type: 'text', text: userPrompt });

    const systemBlock: Record<string, unknown> = {
      type: 'text',
      text: VITALLITE_EXPERT_SKILL_PROMPT,
    };
    if (!compat.noAnthropicCacheControl) {
      systemBlock.cache_control = { type: 'ephemeral' };
    }

    const body: Record<string, unknown> = {
      model: model.model.trim() || 'claude-3-5-sonnet-latest',
      max_tokens: maxTokens,
      system: [systemBlock],
      messages: [{ role: 'user', content }],
    };

    if (!compat.noAnthropicThinking) {
      body.thinking = { type: 'adaptive' };
      body.output_config = { effort: thinkingLevel };
    }

    return {
      url: endpoint,
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body,
    };
  }

  // OpenAI 兼容协议（含 DeepSeek V4 / V4.1 Flash、OpenAI GPT-5/o3、各类兼容中转）
  const endpoint = normalizeModelEndpoint('openai_compatible', model.endpoint, model.model);
  const imageDetail =
    task === 'WATER_PHOTO' || task === 'HANDWRITING_OCR' ? 'low' : 'auto';
  const userContent: string | Array<Record<string, unknown>> = dataUrl
    ? [
        { type: 'text', text: userPrompt },
        {
          type: 'image_url',
          image_url: compat.noImageDetail
            ? { url: dataUrl }
            : { url: dataUrl, detail: imageDetail },
        },
      ]
    : userPrompt;

  const body: Record<string, unknown> = {
    model: model.model.trim() || 'gpt-4o-mini',
    messages: [
      { role: 'system', content: VITALLITE_EXPERT_SKILL_PROMPT },
      { role: 'user', content: userContent },
    ],
  };

  if (compat.useMaxCompletionTokens) {
    body.max_completion_tokens = maxTokens;
  } else {
    body.max_tokens = maxTokens;
  }

  const deepSeek = isDeepSeekModel(model);

  // DeepSeek 思考模式忽略 temperature；仅非 DeepSeek 协议下发送低温度确保输出确定性
  if (!deepSeek && !compat.noTemperature) {
    body.temperature = 0.1;
  }

  if (!compat.noResponseFormat) {
    body.response_format = { type: 'json_object' };
  }

  const effectiveEffort =
    thinkingLevel === 'max' && compat.downgradeMaxToHigh ? 'high' : thinkingLevel;

  if (!compat.noReasoningEffort) {
    body.reasoning_effort = effectiveEffort;
  }
  if (deepSeek && !compat.noThinkingObject) {
    body.thinking = { type: 'enabled' };
  }
  // OpenAI / 兼容网关支持 prompt_cache_key 固定缓存分片路由（DeepSeek 原生接口自动前缀缓存，无需发送）
  if (!deepSeek && !compat.noPromptCacheKey) {
    body.prompt_cache_key = VITALLITE_AI_SKILL_VERSION;
  }

  return {
    url: endpoint,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    },
    body,
  };
}

/**
 * 持久化本地响应缓存（跨页面刷新/应用重启保留），避免相同查询与每日分析重复消耗 API Token。
 */
const AI_PERSISTENT_CACHE_KEY = 'vital_lite_ai_cache_v1';
const AI_PERSISTENT_CACHE_MAX_ENTRIES = 80;

interface PersistentCacheEntry<T = unknown> {
  v: T;
  exp: number;
  ts: number;
}

type PersistentCacheStore = Record<string, PersistentCacheEntry>;

function loadCacheStore(): PersistentCacheStore {
  try {
    if (typeof localStorage === 'undefined') return {};
    const raw = localStorage.getItem(AI_PERSISTENT_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as PersistentCacheStore;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveCacheStore(store: PersistentCacheStore): void {
  try {
    if (typeof localStorage === 'undefined') return;
    const now = Date.now();
    const validEntries = Object.entries(store).filter(([, entry]) => entry && entry.exp > now);
    validEntries.sort((a, b) => b[1].ts - a[1].ts);
    const trimmed = Object.fromEntries(validEntries.slice(0, AI_PERSISTENT_CACHE_MAX_ENTRIES));
    localStorage.setItem(AI_PERSISTENT_CACHE_KEY, JSON.stringify(trimmed));
  } catch {
    // 忽略存储空间满或无痕模式限制
  }
}

export function readAiPersistentCache<T>(namespace: string, key: string): T | null {
  const fullKey = `${VITALLITE_AI_SKILL_VERSION}|${namespace}|${key}`;
  const store = loadCacheStore();
  const entry = store[fullKey];
  if (!entry || entry.exp <= Date.now()) return null;
  return entry.v as T;
}

export function writeAiPersistentCache<T>(
  namespace: string,
  key: string,
  value: T,
  ttlMs: number
): void {
  const fullKey = `${VITALLITE_AI_SKILL_VERSION}|${namespace}|${key}`;
  const store = loadCacheStore();
  const now = Date.now();
  store[fullKey] = { v: value, exp: now + ttlMs, ts: now };
  saveCacheStore(store);
}

/**
 * 记录接口返回的缓存命中率与输入/输出 Token 统计（仅内存保留，供测试与诊断，不展示于 UI）
 */
export interface AiUsageTelemetry {
  calls: number;
  promptTokens: number;
  cacheHitTokens: number;
  completionTokens: number;
  reasoningTokens: number;
  lastThinkingLevel?: AiThinkingLevel;
  lastCacheHitRate: number;
}

const usageTelemetry: AiUsageTelemetry = {
  calls: 0,
  promptTokens: 0,
  cacheHitTokens: 0,
  completionTokens: 0,
  reasoningTokens: 0,
  lastCacheHitRate: 0,
};

export function recordProviderUsage(
  json: Record<string, unknown>,
  thinkingLevel: AiThinkingLevel,
  task?: AiSkillTaskType
): void {
  const usage = (json.usage ?? json.usageMetadata) as Record<string, unknown> | undefined;
  if (!usage || typeof usage !== 'object') return;

  const promptTokens = Number(
    usage.prompt_tokens ?? usage.input_tokens ?? usage.promptTokenCount ?? 0
  );
  const details = usage.prompt_tokens_details as Record<string, unknown> | undefined;
  const cacheHitTokens = Number(
    usage.prompt_cache_hit_tokens ??
      details?.cached_tokens ??
      usage.cache_read_input_tokens ??
      usage.cachedContentTokenCount ??
      0
  );
  const completionTokens = Number(
    usage.completion_tokens ?? usage.output_tokens ?? usage.candidatesTokenCount ?? 0
  );
  const compDetails = usage.completion_tokens_details as Record<string, unknown> | undefined;
  const reasoningTokens = Number(
    compDetails?.reasoning_tokens ?? usage.thoughtsTokenCount ?? 0
  );

  if (promptTokens > 0 || completionTokens > 0) {
    usageTelemetry.calls += 1;
    usageTelemetry.promptTokens += Math.max(0, promptTokens);
    usageTelemetry.cacheHitTokens += Math.max(0, cacheHitTokens);
    usageTelemetry.completionTokens += Math.max(0, completionTokens);
    usageTelemetry.reasoningTokens += Math.max(0, reasoningTokens);
    usageTelemetry.lastThinkingLevel = thinkingLevel;
    usageTelemetry.lastCacheHitRate =
      promptTokens > 0 ? Math.min(1, Math.max(0, cacheHitTokens / promptTokens)) : 0;

    if (typeof window !== 'undefined' && typeof console !== 'undefined' && console.debug) {
      const pct = (usageTelemetry.lastCacheHitRate * 100).toFixed(1);
      console.debug(
        `[VitalLite AI] task=${task ?? '-'} level=${thinkingLevel} cache=${cacheHitTokens}/${promptTokens} (${pct}%) out=${completionTokens} reasoning=${reasoningTokens}`
      );
    }
  }
}

export function getAiUsageTelemetry(): AiUsageTelemetry {
  return { ...usageTelemetry };
}
