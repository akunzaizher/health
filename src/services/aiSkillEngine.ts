import type { CountryCode, PhotoScanMode, VisionModelItem } from '../types/health';
import {
  VITALLITE_AI_SKILL_VERSION,
  getSkillPromptBlocks,
} from '../config/vitalliteAiSkill';

export type AiThinkingLevel = 'low' | 'high' | 'max';

export type AiSkillTaskType =
  | 'VISION_PROBE'
  | 'WATER_PHOTO'
  | 'HANDWRITING_OCR'
  | 'FOOD_PHOTO'
  | 'FOOD_SEARCH'
  | 'WEB_SEARCH_PLAN'
  | 'WEB_SEARCH_SYNTH'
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
 * 判断指定时刻是否处于 DeepSeek 官方高峰时段（北京时间工作日 09:00–12:00、14:00–18:00）；
 * 其余早间（含 06:30 晨间复盘）、午休 12:00–14:00、晚间 18:00 后与周末均为闲时半价。
 */
export function isDeepSeekPeakTime(now = new Date()): boolean {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Shanghai',
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(now);

    const weekday = parts.find((p) => p.type === 'weekday')?.value ?? '';
    const hour = Number(parts.find((p) => p.type === 'hour')?.value ?? '0') % 24;
    if (weekday === 'Sat' || weekday === 'Sun') {
      return false;
    }
    return (hour >= 9 && hour < 12) || (hour >= 14 && hour < 18);
  } catch {
    // 无 Intl 环境下按 UTC+8 估算
    const bj = new Date(now.getTime() + 8 * 3600 * 1000);
    const day = bj.getUTCDay();
    if (day === 0 || day === 6) return false;
    const h = bj.getUTCHours();
    return (h >= 9 && h < 12) || (h >= 14 && h < 18);
  }
}

/**
 * 零大模型开销的本地规则路由器（Rule-based Router）：
 * 自动识别任务复杂度与临床红旗需求，分配 low / high / max 三级思考档位。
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

    case 'WEB_SEARCH_PLAN':
      return 'low';

    case 'WEB_SEARCH_SYNTH':
      return 'high';

    case 'FOOD_SEARCH': {
      const q = (ctx.query ?? '').trim();
      if (CLINICAL_MAX_QUERY_RE.test(q)) return 'max';
      if (q.length >= 6 || COMPOSITE_HIGH_QUERY_RE.test(q)) return 'high';
      return 'low';
    }

    case 'FOOD_PHOTO':
      return ctx.photoMode === 'nutrition_label' || ctx.photoMode === 'packaged_snack'
        ? 'low'
        : 'high';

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
 * 严格按 DeepSeek-V4.1-Flash 官方峰谷人民币单价设定的硬封顶输出上限（含思考链 + 可见 JSON）：
 * - 高峰单价（1K）：缓存命中 ¥0.00004 ｜ 未命中 ¥0.002 ｜ 输出 ¥0.008
 * - 闲时单价（1K）：缓存命中 ¥0.00002 ｜ 未命中 ¥0.001 ｜ 输出 ¥0.004
 * - 硬上限配置：
 *   - low：<= 350 tokens（高峰极限 ¥0.00584，闲时 ¥0.00292）
 *   - high：<= 600 tokens（高峰极限 ¥0.00880，闲时 ¥0.00440）
 *   - max（高峰硬保底）：<= 800 tokens（高峰极限 ¥0.00960 < ¥0.01）
 *   - max（闲时放宽，如 06:30 晨间复盘/晚间/周末）：<= 1600 tokens（闲时极限 ¥0.00920 < ¥0.01）
 *   - 两段式联网检索：第 1 轮 low 150 + 第 2 轮 high 450 = 600 tokens（两轮合计严格 < ¥0.01）
 */
export function getTaskMaxTokens(
  task: AiSkillTaskType,
  level: AiThinkingLevel,
  options?: { isPeak?: boolean }
): number {
  if (task === 'VISION_PROBE') return 1;
  if (task === 'WEB_SEARCH_PLAN') return 150;
  if (task === 'WEB_SEARCH_SYNTH') return 450;
  if (task === 'WATER_PHOTO' || task === 'HANDWRITING_OCR') return 200;

  if (level === 'low') {
    return task === 'FOOD_SEARCH' ? 350 : 320;
  }
  if (level === 'high') {
    return 600;
  }

  // max 区分峰谷：高峰硬卡 800（严格 < ¥0.01），闲时放宽至 1600（严格 < ¥0.01 且防思考链截断）
  const isPeak = options?.isPeak ?? false;
  return isPeak ? 800 : 1600;
}

export interface EffectiveThinkingBudget {
  thinkingLevel: AiThinkingLevel;
  maxTokens: number;
  isPeak: boolean;
  downgradedByGuard: boolean;
  userPromptSuffix: string;
}

/**
 * 综合任务类型、北京时间峰谷与实时熔断状态，产出本次调用的精确思考档位与 max_tokens 硬封顶。
 */
export function resolveEffectiveThinkingBudget(
  ctx: AiThinkingContext,
  options?: { explicitLevel?: AiThinkingLevel; now?: Date }
): EffectiveThinkingBudget {
  const isPeak = isDeepSeekPeakTime(options?.now ?? new Date());
  let level: AiThinkingLevel = options?.explicitLevel ?? resolveAiThinkingLevel(ctx);
  let downgradedByGuard = false;
  let userPromptSuffix = '';

  if (level === 'max' && isPeak) {
    // 若已触发熔断且非临床红旗紧急场景，高峰期主动降档为 high (600) 避免截断与超标
    if (usageTelemetry.circuitBreakerActive && !ctx.hasClinicalAlert) {
      level = 'high';
      downgradedByGuard = true;
    } else {
      // 高峰期 max 模式追加简短思考预算标记至 user 尾部（绝不污染静态 system 前缀）
      userPromptSuffix = '|ct<=300';
    }
  }

  const maxTokens = getTaskMaxTokens(ctx.task, level, { isPeak });
  return {
    thinkingLevel: level,
    maxTokens,
    isPeak,
    downgradedByGuard,
    userPromptSuffix,
  };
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
 * 截断外部网页/营养库检索结果至 <= maxTokens（默认 500 tokens），严格防止未命中输入膨胀。
 */
export function truncateWebSearchContext(rawText: string, maxTokens = 500): string {
  const clean = (rawText || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  let tokens = 0;
  let cutIdx = clean.length;
  for (let i = 0; i < clean.length; i++) {
    const code = clean.charCodeAt(i);
    // 中文/CJK 字符约 0.65 token，ASCII 约 0.28 token
    tokens += code > 0x2e80 ? 0.65 : 0.28;
    if (tokens >= maxTokens) {
      cutIdx = i;
      break;
    }
  }
  return clean.slice(0, cutIdx).trim();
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
    return 'https://api.deepseek.com/chat/completions';
  }

  if (!/^https?:\/\//i.test(clean)) {
    clean = `https://${clean}`;
  }
  clean = clean.replace(/\/+$/, '');

  if (provider === 'openai_compatible') {
    try {
      const parsed = new URL(clean);
      const p = parsed.pathname.replace(/\/+$/, '');
      if (!p || /(?:^|\/)(?:v1|beta)$/i.test(p)) {
        parsed.pathname = `${p}/chat/completions`;
        return parsed.toString();
      }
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
 * 按 DeepSeek-V4.1-Flash 官方高峰人民币单价估算单次费用：
 * 高峰（1K）：缓存命中 ¥0.00004 (¥0.04/M) / 未命中 ¥0.002 (¥2.00/M) / 输出 ¥0.008 (¥8.00/M)
 */
export function estimatePeakCostRmb(
  promptTokens: number,
  cacheHitTokens: number,
  completionTokens: number
): number {
  const missTokens = Math.max(0, promptTokens - cacheHitTokens);
  return (cacheHitTokens * 0.04 + missTokens * 2.0 + completionTokens * 8.0) / 1_000_000;
}

/**
 * 按 DeepSeek-V4.1-Flash 官方闲时（半价）人民币单价估算单次费用：
 * 闲时（1K）：缓存命中 ¥0.00002 (¥0.02/M) / 未命中 ¥0.001 (¥1.00/M) / 输出 ¥0.004 (¥4.00/M)
 */
export function estimateDeepSeekFlashOffPeakCostRmb(
  promptTokens: number,
  cacheHitTokens: number,
  completionTokens: number
): number {
  const missTokens = Math.max(0, promptTokens - cacheHitTokens);
  return (cacheHitTokens * 0.02 + missTokens * 1.0 + completionTokens * 4.0) / 1_000_000;
}

export function estimateDeepSeekCostRmb(params: {
  promptTokens: number;
  cacheHitTokens: number;
  completionTokens: number;
  isPeak: boolean;
}): number {
  return params.isPeak
    ? estimatePeakCostRmb(params.promptTokens, params.cacheHitTokens, params.completionTokens)
    : estimateDeepSeekFlashOffPeakCostRmb(
        params.promptTokens,
        params.cacheHitTokens,
        params.completionTokens
      );
}

export interface ModelPricingRmbPer1M {
  missInput: number;
  hitInput: number;
  output: number;
}

const MODEL_PRICING_TABLE: Array<{ pattern: RegExp; pricing: ModelPricingRmbPer1M }> = [
  // DeepSeek V4.1 Flash (官方高峰人民币直出价)
  { pattern: /deepseek.*flash/i, pricing: { missInput: 2.0, hitInput: 0.04, output: 8.0 } },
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

export function estimateModelCostRmb(
  modelId: string,
  promptTokens: number,
  cacheHitTokens: number,
  completionTokens: number
): number {
  const missTokens = Math.max(0, promptTokens - cacheHitTokens);
  const matched = MODEL_PRICING_TABLE.find((entry) => entry.pattern.test(modelId || ''));
  const p = matched?.pricing ?? { missInput: 2.0, hitInput: 0.04, output: 8.0 };
  return (
    (cacheHitTokens * p.hitInput + missTokens * p.missInput + completionTokens * p.output) /
    1_000_000
  );
}

export function isDeepSeekModel(model: Pick<VisionModelItem, 'endpoint' | 'model' | 'name'>): boolean {
  return /deepseek/i.test(`${model.endpoint || ''} ${model.model || ''}`);
}

export interface ModelParamCompat {
  noReasoningEffort?: boolean;
  downgradeMaxToHigh?: boolean;
  noThinkingObject?: boolean;
  noResponseFormat?: boolean;
  noPromptCacheKey?: boolean;
  useMaxCompletionTokens?: boolean;
  noTemperature?: boolean;
  noImageDetail?: boolean;
  noWebSearch?: boolean;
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
  level: AiThinkingLevel,
  sentBody?: Record<string, unknown>
): boolean {
  const key = getModelCompatKey(model);
  const cur: ModelParamCompat = { ...(modelCompatMap.get(key) ?? {}) };
  let changed = false;

  if (model.provider === 'openai_compatible') {
    if (
      !cur.noWebSearch &&
      /web_search|\btools\b/i.test(errBody) &&
      /unknown|unrecognized|unsupported|unexpected|not allowed|invalid|variant|unprocessable|extra/i.test(errBody)
    ) {
      cur.noWebSearch = true;
      changed = true;
    }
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
      /unknown|unrecognized|unsupported|unexpected|not allowed|extra_forbidden|invalid|unprocessable/i.test(errBody)
    ) {
      cur.noReasoningEffort = true;
      changed = true;
    }
    if (
      !cur.noThinkingObject &&
      /\bthinking\b/i.test(errBody) &&
      /unknown|unrecognized|unsupported|unexpected|not allowed|extra_forbidden|invalid|unprocessable/i.test(errBody)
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

    // 兜底：部分接口对 400 / 422 仅返回笼统错误信息（未指明具体字段），按安全优先级逐项剥离扩展参数
    if (!changed && sentBody) {
      if (!cur.noWebSearch && 'tools' in sentBody) {
        cur.noWebSearch = true;
        changed = true;
      } else if (!cur.noResponseFormat && 'response_format' in sentBody) {
        cur.noResponseFormat = true;
        changed = true;
      } else if (!cur.noReasoningEffort && 'reasoning_effort' in sentBody) {
        cur.noReasoningEffort = true;
        changed = true;
      } else if (!cur.noThinkingObject && 'thinking' in sentBody) {
        cur.noThinkingObject = true;
        changed = true;
      } else if (!cur.noPromptCacheKey && 'prompt_cache_key' in sentBody) {
        cur.noPromptCacheKey = true;
        changed = true;
      } else if (!cur.noTemperature && 'temperature' in sentBody) {
        cur.noTemperature = true;
        changed = true;
      }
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
    if (!changed && sentBody) {
      if (!cur.noAnthropicThinking && ('thinking' in sentBody || 'output_config' in sentBody)) {
        cur.noAnthropicThinking = true;
        changed = true;
      } else if (!cur.noAnthropicCacheControl) {
        cur.noAnthropicCacheControl = true;
        changed = true;
      }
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
    if (!changed && sentBody) {
      if (!cur.noGeminiThinkingConfig) {
        cur.noGeminiThinkingConfig = true;
        changed = true;
      } else if (!cur.noGeminiJsonMode) {
        cur.noGeminiJsonMode = true;
        changed = true;
      }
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
 * 构造统一带双层缓存 VitalLite Skill 系统前缀（共享核心层 + 按用户所选国家实时切换的官方健康指南/医学标准层）
 * + 峰谷硬封顶 max_tokens + 三级思考参数的请求体。
 */
export function buildSkillProviderRequest(params: {
  model: VisionModelItem;
  userPrompt: string;
  dataUrl?: string;
  task: AiSkillTaskType;
  thinkingLevel: AiThinkingLevel;
  countryCode?: CountryCode;
  maxTokensOverride?: number;
  isPeak?: boolean;
  enableWebSearch?: boolean;
  disableThinking?: boolean;
  compat?: ModelParamCompat;
}): BuiltProviderPayload {
  const { model, userPrompt, dataUrl, task, thinkingLevel, disableThinking } = params;
  const compat = params.compat ?? getModelParamCompat(model);
  const apiKey = sanitizeApiKey(model.apiKey);
  const maxTokens =
    params.maxTokensOverride ?? getTaskMaxTokens(task, thinkingLevel, { isPeak: params.isPeak });
  const skillBlocks = getSkillPromptBlocks(params.countryCode);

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
    if (!disableThinking && !compat.noGeminiThinkingConfig) {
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
          parts: [{ text: skillBlocks.fullPrompt }],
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

    // 双断点缓存：Block 0 为跨国共享核心技能，Block 1 为当前国家官方指南与医学标准
    const baseSystemBlock: Record<string, unknown> = {
      type: 'text',
      text: skillBlocks.basePrompt,
    };
    const countrySystemBlock: Record<string, unknown> = {
      type: 'text',
      text: skillBlocks.countryGuidelinePrompt,
    };
    if (!compat.noAnthropicCacheControl) {
      baseSystemBlock.cache_control = { type: 'ephemeral' };
      countrySystemBlock.cache_control = { type: 'ephemeral' };
    }

    const body: Record<string, unknown> = {
      model: model.model.trim() || 'claude-3-5-sonnet-latest',
      max_tokens: maxTokens,
      system: [baseSystemBlock, countrySystemBlock],
      messages: [{ role: 'user', content }],
    };

    if (!disableThinking && !compat.noAnthropicThinking) {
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

  // DeepSeek / OpenAI 兼容协议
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
    model: model.model.trim() || 'deepseek-flash',
    messages: [
      { role: 'system', content: skillBlocks.fullPrompt },
      { role: 'user', content: userContent },
    ],
  };

  if (compat.useMaxCompletionTokens) {
    body.max_completion_tokens = maxTokens;
  } else {
    body.max_tokens = maxTokens;
  }

  const deepSeek = isDeepSeekModel(model);

  // DeepSeek 思考模式下 temperature 无效，仅非 DeepSeek 协议发送低温度
  if ((!deepSeek || disableThinking) && !compat.noTemperature) {
    body.temperature = 0.1;
  }

  if (!compat.noResponseFormat) {
    body.response_format = { type: 'json_object' };
  }

  const effectiveEffort =
    thinkingLevel === 'max' && compat.downgradeMaxToHigh ? 'high' : thinkingLevel;

  if (!disableThinking && !compat.noReasoningEffort) {
    body.reasoning_effort = effectiveEffort;
  }
  if (deepSeek && !compat.noThinkingObject) {
    body.thinking = { type: disableThinking ? 'disabled' : 'enabled' };
  }
  if (deepSeek && params.enableWebSearch && !compat.noWebSearch) {
    body.tools = [{ type: 'web_search' }];
  }
  if (!deepSeek && !compat.noPromptCacheKey) {
    body.prompt_cache_key = `${VITALLITE_AI_SKILL_VERSION}-${skillBlocks.countryCode}`;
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
 * 持久化本地响应缓存（跨页面刷新/应用重启保留），避免相同查询与每日复盘重复消耗 API Token。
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
 * 实时单次成本熔断与静态前缀缓存命中率监控（仅内存与控制台诊断日志，不污染应用 UI）
 */
export const SINGLE_CALL_COST_ALERT_RMB = 0.008;
export const CACHE_HIT_ALERT_THRESHOLD = 0.8;
export const CACHE_HIT_CONSECUTIVE_LIMIT = 3;

const CJK_CHAR_RE = /[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]/g;

/**
 * 估算文本 token 数（中文按 0.72 tok/char，英文与符号按 1/3.6 tok/char）。
 */
export function estimatePromptTokens(text: string): number {
  if (!text) return 0;
  const cjkCount = (text.match(CJK_CHAR_RE) ?? []).length;
  const otherCount = Math.max(0, text.length - cjkCount);
  return Math.round(cjkCount * 0.72 + otherCount / 3.6);
}

/**
 * 估算当前国家完整静态 Skill 前缀 token 数，并向下对齐 64-token KV cache block 粒度。
 */
export function estimateStaticPrefixTokens(countryCode?: CountryCode): number {
  const { fullPrompt } = getSkillPromptBlocks(countryCode);
  const raw = estimatePromptTokens(fullPrompt);
  return Math.max(64, Math.floor(raw / 64) * 64);
}

export interface AiUsageTelemetry {
  calls: number;
  promptTokens: number;
  cacheHitTokens: number;
  cacheMissTokens: number;
  completionTokens: number;
  reasoningTokens: number;
  lastThinkingLevel?: AiThinkingLevel;
  lastCacheHitRate: number;
  lastStaticPrefixHitRate: number;
  lastEstimatedStaticPrefixTokens: number;
  lastCallCostRmb: number;
  totalCostRmb: number;
  lastCallIsPeak: boolean;
  consecutiveLowCacheHits: number;
  costAlerts: number;
  circuitBreakerActive: boolean;
  lastAlertReason?: string;
}

function createEmptyTelemetry(): AiUsageTelemetry {
  return {
    calls: 0,
    promptTokens: 0,
    cacheHitTokens: 0,
    cacheMissTokens: 0,
    completionTokens: 0,
    reasoningTokens: 0,
    lastCacheHitRate: 0,
    lastStaticPrefixHitRate: 0,
    lastEstimatedStaticPrefixTokens: 0,
    lastCallCostRmb: 0,
    totalCostRmb: 0,
    lastCallIsPeak: false,
    consecutiveLowCacheHits: 0,
    costAlerts: 0,
    circuitBreakerActive: false,
  };
}

const usageTelemetry: AiUsageTelemetry = createEmptyTelemetry();

export function resetAiUsageTelemetryForTests(): void {
  Object.assign(usageTelemetry, createEmptyTelemetry(), {
    lastThinkingLevel: undefined,
    lastAlertReason: undefined,
  });
}

export function recordProviderUsage(
  json: Record<string, unknown>,
  thinkingLevel: AiThinkingLevel,
  task?: AiSkillTaskType,
  now = new Date(),
  countryCode?: CountryCode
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
  const explicitMissTokens = Number(usage.prompt_cache_miss_tokens ?? NaN);
  const cacheMissTokens = Number.isFinite(explicitMissTokens)
    ? Math.max(0, explicitMissTokens)
    : Math.max(0, promptTokens - cacheHitTokens);

  const completionTokens = Number(
    usage.completion_tokens ?? usage.output_tokens ?? usage.candidatesTokenCount ?? 0
  );
  const compDetails = usage.completion_tokens_details as Record<string, unknown> | undefined;
  const reasoningTokens = Number(
    compDetails?.reasoning_tokens ?? usage.thoughtsTokenCount ?? 0
  );

  if (promptTokens > 0 || completionTokens > 0) {
    const isPeak = isDeepSeekPeakTime(now);
    const safePrompt = Math.max(0, promptTokens);
    const safeHit = Math.min(safePrompt, Math.max(0, cacheHitTokens));
    const safeOut = Math.max(0, completionTokens);
    const hitRate = safePrompt > 0 ? Math.min(1, safeHit / safePrompt) : 0;
    const estimatedStaticPrefixTokens = estimateStaticPrefixTokens(countryCode);
    const effectiveStaticPrefixBase = Math.min(safePrompt, estimatedStaticPrefixTokens);
    const staticPrefixHitRate =
      effectiveStaticPrefixBase > 0 ? Math.min(1, safeHit / effectiveStaticPrefixBase) : 0;
    const callCost = estimateDeepSeekCostRmb({
      promptTokens: safePrompt,
      cacheHitTokens: safeHit,
      completionTokens: safeOut,
      isPeak,
    });

    usageTelemetry.calls += 1;
    usageTelemetry.promptTokens += safePrompt;
    usageTelemetry.cacheHitTokens += safeHit;
    usageTelemetry.cacheMissTokens += Math.max(0, cacheMissTokens);
    usageTelemetry.completionTokens += safeOut;
    usageTelemetry.reasoningTokens += Math.max(0, reasoningTokens);
    usageTelemetry.lastThinkingLevel = thinkingLevel;
    usageTelemetry.lastCacheHitRate = hitRate;
    usageTelemetry.lastStaticPrefixHitRate = staticPrefixHitRate;
    usageTelemetry.lastEstimatedStaticPrefixTokens = estimatedStaticPrefixTokens;
    usageTelemetry.lastCallCostRmb = callCost;
    usageTelemetry.totalCostRmb += callCost;
    usageTelemetry.lastCallIsPeak = isPeak;

    if (safePrompt >= 1024 && staticPrefixHitRate < CACHE_HIT_ALERT_THRESHOLD) {
      usageTelemetry.consecutiveLowCacheHits += 1;
    } else if (safePrompt >= 1024) {
      usageTelemetry.consecutiveLowCacheHits = 0;
    }

    let alerted = false;
    if (callCost > SINGLE_CALL_COST_ALERT_RMB) {
      usageTelemetry.costAlerts += 1;
      usageTelemetry.circuitBreakerActive = true;
      usageTelemetry.lastAlertReason = `COST_OVER_0_008:${callCost.toFixed(5)}`;
      alerted = true;
    } else if (usageTelemetry.consecutiveLowCacheHits >= CACHE_HIT_CONSECUTIVE_LIMIT) {
      usageTelemetry.costAlerts += 1;
      usageTelemetry.circuitBreakerActive = true;
      usageTelemetry.lastAlertReason = `LOW_CACHE_HIT_3X:${(staticPrefixHitRate * 100).toFixed(1)}%`;
      alerted = true;
    } else if (
      usageTelemetry.circuitBreakerActive &&
      callCost <= SINGLE_CALL_COST_ALERT_RMB &&
      staticPrefixHitRate >= CACHE_HIT_ALERT_THRESHOLD
    ) {
      usageTelemetry.circuitBreakerActive = false;
      usageTelemetry.lastAlertReason = undefined;
    }

    if (typeof console !== 'undefined') {
      const pct = (hitRate * 100).toFixed(1);
      const prefixPct = (staticPrefixHitRate * 100).toFixed(1);
      const line = `[VitalLite AI] country=${countryCode ?? 'CN'} task=${task ?? '-'} tier=${thinkingLevel} period=${
        isPeak ? 'peak' : 'off-peak'
      } prefixHit=${prefixPct}% totalCache=${safeHit}/${safePrompt} (${pct}%) out=${safeOut} reasoning=${reasoningTokens} cost=¥${callCost.toFixed(5)}`;
      if (alerted && console.warn) {
        console.warn(`${line} [ALERT:${usageTelemetry.lastAlertReason}]`);
      } else if (typeof window !== 'undefined' && console.debug) {
        console.debug(line);
      }
    }
  }
}

export function getAiUsageTelemetry(): AiUsageTelemetry {
  return { ...usageTelemetry };
}
