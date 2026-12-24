import type {
  BrandEntityKind,
  CountryCode,
  FoodCategory,
  FoodDataSource,
  FoodItem,
  FoodLibraryCategory,
  FoodSubCategory,
  GlycemicLevel,
  MealType,
  NutritionPer100g,
  PhotoRecognitionResult,
  PhotoScanMode,
  VisionApiSettings,
  VisionModelItem,
  WaterPhotoResult,
} from '../types/health';
import { normalizeSkillCountryCode } from '../config/vitalliteAiSkill';
import {
  BUILTIN_FOOD_DB,
  fuzzySearchFoods,
  getFoodLibraryCategory,
  getFoodPoolForMeal,
  getFoodSubCategory,
  inferGiFromNutrition,
  normalizeFoodLibraryCategory,
  normalizeFoodSubCategory,
  resolveBrandEntityKind,
  resolveFoodBrand,
} from '../data/foodDatabase';
import {
  lookupCatalogBarcodeAsync,
  searchCatalogAsync,
} from './foodCatalogLoader';
import { kcalToKj, kjToKcal, round1 } from '../utils/nutrition';
import {
  applyCompatFallbackFromError,
  buildSkillProviderRequest,
  isDeepSeekModel,
  normalizeModelEndpoint,
  readAiPersistentCache,
  recordProviderUsage,
  resolveAiThinkingLevel,
  resolveEffectiveThinkingBudget,
  sanitizeApiKey,
  stepDownThinkingLevel,
  truncateWebSearchContext,
  writeAiPersistentCache,
  type AiSkillTaskType,
  type AiThinkingContext,
  type AiThinkingLevel,
} from './aiSkillEngine';

export function getActiveVisionModel(settings: VisionApiSettings): VisionModelItem | null {
  if (!settings.activeModelId) return null;
  return settings.models.find((m) => m.id === settings.activeModelId) ?? null;
}

const VISION_POSITIVE_RE =
  /gpt-4o|gpt-4\.1|gpt-4\.5|gpt-4-turbo|gpt-4-vision|gpt-5|\bo1\b|\bo3\b|\bo4-mini|gemini|claude-3|claude-sonnet-4|claude-opus-4|claude-haiku-4|claude-4|4v\b|glm-4\.5v|glm-4\.6v|qwen-?vl|qwen2\.?5?-?vl|qwen3-?vl|qvq|omni|vision|multimodal|pixtral|llava|internvl|minicpm-v|step-1v|doubao-1\.5-vision|doubao-vision|hunyuan-vision|grok-2-vision|grok-3|grok-4|kimi-k2\.5|kimi-vl|deepseek(?:[\s_-]?v4(?:\.\d+)?)?[\s_-]?flash|deepseek[\s_-]?v4(?:\.\d+)?|deepseek[\s_-]?vl\d*|deepseek[\s_-]?omni|janus/i;

const TEXT_ONLY_MODEL_RE =
  /deepseek-chat|deepseek-reasoner|deepseek-r1|deepseek-v2|deepseek-v3|deepseek-coder|qwen-turbo|qwen-plus|qwen-max|qwen-long|qwen2\.5|qwen3(?!-vl)|glm-4-air|glm-4-flash|glm-4-plus|glm-4-long|glm-3|gpt-3\.5|o1-mini|o3-mini|moonshot-v1|doubao-lite|doubao-pro|hunyuan-lite|hunyuan-turbo|yi-large|yi-medium|baichuan|abab|llama-3\.1|llama-3\.3|mistral-7b|mixtral/i;

const VISION_UNSUPPORTED_ERR_RE =
  /does not support (?:image|vision|multimodal|media)|not support (?:image|vision|multimodal|media)|images? (?:are|is) not supported|image(?:_| )?input (?:is )?not supported|multimodal(?:ity)? (?:is )?not supported|vision(?: input)? (?:is )?not supported|not a (?:vision|multimodal) model|only supports? text|text[- ]only|unknown variant [`'"]?image_url|image_url is only supported|unsupported.*(?:image_url|image|media|content[_ ]?type)|invalid.*content[_ ]?type.*image|cannot.*(?:accept|read|process).*image|content.*(?:must be a string|expected a string|invalid type: sequence)|不支持(?:图片|图像|视觉|多模态)/i;

/**
 * 基于接口协议与模型 ID 判断模型是否具备多模态（视觉识图）能力
 */
export function detectModelVisionSupport(
  model: Pick<VisionModelItem, 'provider' | 'model' | 'endpoint' | 'name'>
): { supportsVision: boolean; reason?: string } {
  const idStr = `${model.model || ''} ${model.name || ''}`.trim();
  if (!idStr) {
    return { supportsVision: true };
  }
  // 优先匹配显式支持视觉识图的标识（例如 deepseek-vl2、qwen-vl-max、glm-4v 等）
  if (VISION_POSITIVE_RE.test(idStr)) {
    return { supportsVision: true };
  }
  // Gemini / Claude 协议自身原生多模态（排除明显文本专用名）
  if (model.provider === 'gemini' || model.provider === 'anthropic') {
    if (/embedding|text-only/i.test(idStr)) {
      return { supportsVision: false, reason: '该模型为纯文本/向量模型，不支持图片识别' };
    }
    return { supportsVision: true };
  }
  if (TEXT_ONLY_MODEL_RE.test(idStr)) {
    return {
      supportsVision: false,
      reason: `模型「${model.model || model.name}」为纯文本推理模型，暂不具备多模态视觉识图能力`,
    };
  }
  return { supportsVision: true };
}

/**
 * 综合保存时校验状态与规则判断当前启用的模型是否支持视觉识图
 */
export function isModelVisionCapable(model: VisionModelItem | null): boolean {
  if (!model || !model.apiKey.trim()) return false;
  if (typeof model.supportsVision === 'boolean') return model.supportsVision;
  return detectModelVisionSupport(model).supportsVision;
}

// 合法 32×32 8-bit RGB 白色 PNG（仅 95 字节），可满足各类视觉模型最小尺寸要求
const PROBE_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAACAAAAAgCAIAAAD8GO2jAAAAJklEQVR42u3NMQ0AAAwDoPo33arYsQQMkB6LQCAQCAQCgUAg+BIMi1X0ptsIcT0AAAAASUVORK5CYII=';
const PROBE_PNG_DATA_URL = `data:image/png;base64,${PROBE_PNG_BASE64}`;

/**
 * 配置模型后执行轻度多模态能力实测：
 * 1. 向配置的接口发送一次极轻量的 32×32 PNG + 1 token 请求（支持 OpenAI 兼容 / Gemini / Anthropic）；
 * 2. 若返回 2xx，直接确认为支持多模态（verified: true）；
 * 3. 若接口明确返回不支持图片/多模态错误，直接确认为仅文本模型（verified: true）；
 * 4. 若遇鉴权、限流、跨域或超时等非能力问题，回退静态名称推断（verified: false），绝不阻塞保存。
 */
export async function probeModelVisionSupport(
  model: VisionModelItem
): Promise<{ supportsVision: boolean; verified: boolean; reason?: string }> {
  const staticCheck = detectModelVisionSupport(model);
  const apiKey = model.apiKey.trim();

  if (!apiKey) {
    return { ...staticCheck, verified: false };
  }

  try {
    let res: Response;

    if (model.provider === 'gemini') {
      const endpoint = normalizeModelEndpoint('gemini', model.endpoint, model.model);
      const url = endpoint.includes('key=')
        ? endpoint
        : `${endpoint}${endpoint.includes('?') ? '&' : '?'}key=${encodeURIComponent(apiKey)}`;
      res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: '1' },
                { inline_data: { mime_type: 'image/png', data: PROBE_PNG_BASE64 } },
              ],
            },
          ],
          generationConfig: { maxOutputTokens: 1 },
        }),
        signal: AbortSignal.timeout(8000),
      });
    } else if (model.provider === 'anthropic') {
      const endpoint = normalizeModelEndpoint('anthropic', model.endpoint, model.model);
      res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': apiKey,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: JSON.stringify({
          model: model.model.trim() || 'claude-3-5-sonnet-latest',
          max_tokens: 1,
          messages: [
            {
              role: 'user',
              content: [
                {
                  type: 'image',
                  source: { type: 'base64', media_type: 'image/png', data: PROBE_PNG_BASE64 },
                },
                { type: 'text', text: '1' },
              ],
            },
          ],
        }),
        signal: AbortSignal.timeout(8000),
      });
    } else {
      const endpoint = normalizeModelEndpoint('openai_compatible', model.endpoint, model.model);
      const probeBody: Record<string, unknown> = {
        model: model.model.trim() || 'gpt-4o-mini',
        max_tokens: 1,
        messages: [
          {
            role: 'user',
            content: [
              { type: 'text', text: '1' },
              { type: 'image_url', image_url: { url: PROBE_PNG_DATA_URL } },
            ],
          },
        ],
      };
      if (isDeepSeekModel(model)) {
        // 轻度多模态探针禁用思考模式，将输出严格控制在 1 token
        probeBody.thinking = { type: 'disabled' };
      }
      res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(probeBody),
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok && probeBody.thinking) {
        const firstErr = await res.text().catch(() => '');
        if (VISION_UNSUPPORTED_ERR_RE.test(firstErr)) {
          return {
            supportsVision: false,
            verified: true,
            reason: '接口检测显示该模型暂不支持图片输入（非多模态模型）',
          };
        }
        if (/\bthinking\b/i.test(firstErr)) {
          delete probeBody.thinking;
          res = await fetch(endpoint, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${apiKey}`,
            },
            body: JSON.stringify(probeBody),
            signal: AbortSignal.timeout(8000),
          });
        } else {
          return { ...staticCheck, verified: false };
        }
      }
    }

    if (res.ok) {
      return { supportsVision: true, verified: true };
    }

    const errText = await res.text().catch(() => '');
    if (VISION_UNSUPPORTED_ERR_RE.test(errText)) {
      return {
        supportsVision: false,
        verified: true,
        reason: '接口检测显示该模型暂不支持图片输入（非多模态模型）',
      };
    }
  } catch {
    // 忽略网络跨域或超时，回退静态判定结果，绝不阻塞保存
  }

  return { ...staticCheck, verified: false };
}

export function searchLocalNutritionTable(query: string, customFoods: FoodItem[]): FoodItem | null {
  const hits = fuzzySearchFoods(query, [...customFoods, ...BUILTIN_FOOD_DB]);
  return hits[0] ?? null;
}

/** 异步本地营养表检索（覆盖核心内置库 + public/food-data/ 全量 32 分片） */
export async function searchLocalNutritionTableAsync(
  query: string,
  customFoods: FoodItem[]
): Promise<FoodItem | null> {
  try {
    const res = await searchCatalogAsync(query, {
      customFoods,
      coreFoods: BUILTIN_FOOD_DB,
    });
    return res.items[0] ?? null;
  } catch {
    return searchLocalNutritionTable(query, customFoods);
  }
}

const SNACK_BLOCK_KEYWORDS =
  /cola|coke|pepsi|soda|fanta|sprite|candy|chocolate|chips|crisps|cookie|biscuit|oreo|pocky|gummy|lollipop|可乐|雪碧|芬达|汽水|薯片|辣条|糖果|巧克力|饼干|奶茶|棒棒糖|软糖|泡面|方便面/i;

const SNACK_CATEGORY_TAGS = [
  'en:sodas',
  'en:carbonated-drinks',
  'en:sweetened-beverages',
  'en:sweet-snacks',
  'en:salty-snacks',
  'en:candies',
  'en:chocolates',
  'en:biscuits-and-cakes',
  'en:chips-and-fries',
];

/**
 * 全球在线食品模糊检索（覆盖 Open Food Facts 300万+ 全球食物与零食；
 * 若已配置自定义多模态模型且在线库未命中，则自动补充 AI 全球营养学检索；
 * 严格按餐次隔离：正餐/宵夜过滤掉可乐、薯片、糖果等零食）
 */
export async function searchGlobalFoodsOnline(
  query: string,
  mealType: MealType | 'all',
  limit = 20,
  settings?: VisionApiSettings
): Promise<FoodItem[]> {
  const q = query.trim();
  if (!q) return [];

  const allowSnack = mealType === 'snack' || mealType === 'all';
  // 若用户在正餐/宵夜中搜索明显的零食关键词，直接拦截不返回零食
  if (!allowSnack && SNACK_BLOCK_KEYWORDS.test(q)) {
    return [];
  }

  const list: FoodItem[] = [];

  try {
    const url = `https://world.openfoodfacts.org/cgi/search.pl?search_terms=${encodeURIComponent(
      q
    )}&search_simple=1&action=process&json=1&page_size=${limit}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(7000) });
    if (res.ok) {
      const data = (await res.json()) as {
        products?: Array<{
          code?: string;
          product_name?: string;
          product_name_zh?: string;
          product_name_en?: string;
          brands?: string;
          serving_quantity?: number | string;
          categories_tags?: string[];
          nutriments?: Record<string, number | undefined>;
        }>;
      };

      for (const p of data.products ?? []) {
        const n = p.nutriments;
        if (!n) continue;
        const kj =
          typeof n['energy-kj_100g'] === 'number' ? Math.round(n['energy-kj_100g']) : undefined;
        const hasEnergy =
          typeof n['energy-kcal_100g'] === 'number' || typeof kj === 'number';
        const kcal =
          typeof n['energy-kcal_100g'] === 'number'
            ? round1(n['energy-kcal_100g'])
            : kj
              ? kjToKcal(kj)
              : 0;
        const name = (p.product_name_zh || p.product_name || p.product_name_en || '').trim();
        if (!name || !hasEnergy) continue;

        const tags = p.categories_tags ?? [];
        const looksLikeSnack =
          SNACK_BLOCK_KEYWORDS.test(`${name} ${p.brands ?? ''}`) ||
          tags.some((t) => SNACK_CATEGORY_TAGS.includes(t));

        if (!allowSnack && looksLikeSnack) {
          continue;
        }

        const isSnackHit = mealType === 'snack' || (mealType === 'all' && looksLikeSnack);
        const servingRaw = Number(p.serving_quantity);
        const defaultServingG =
          Number.isFinite(servingRaw) && servingRaw >= 10 && servingRaw <= 600
            ? Math.round(servingRaw)
            : isSnackHit
              ? 30
              : 100;

        list.push({
          id: `off-${p.code || Math.random().toString(36).slice(2)}`,
          name,
          brand: p.brands?.split(',')[0]?.trim(),
          origin: '全球库',
          category: isSnackHit ? '包装零食' : '国际餐食',
          mealScopes: isSnackHit
            ? ['snack']
            : mealType === 'all'
              ? ['breakfast', 'lunch', 'dinner', 'late_night']
              : [mealType],
          per100g: {
            kcal,
            kj: kj ?? kcalToKj(kcal),
            protein: round1(Number(n.proteins_100g ?? 0)),
            carbs: round1(Number(n.carbohydrates_100g ?? 0)),
            fat: round1(Number(n.fat_100g ?? 0)),
            saturatedFat:
              typeof n['saturated-fat_100g'] === 'number'
                ? round1(n['saturated-fat_100g'])
                : undefined,
            transFat:
              typeof n['trans-fat_100g'] === 'number'
                ? round1(n['trans-fat_100g'])
                : undefined,
            sugar:
              typeof n.sugars_100g === 'number' ? round1(n.sugars_100g) : undefined,
            sodiumMg:
              typeof n.sodium_100g === 'number' ? Math.round(n.sodium_100g * 1000) : undefined,
          },
          defaultServingG,
          isSnack: isSnackHit,
        });
      }
    }
  } catch {
    // 忽略离线或超时，继续尝试自定义模型补充
  }

  // L2 补充：当 Open Food Facts 命中少于 3 条时，静默补充 USDA FoodData Central（0 Token）
  if (list.length < 3) {
    try {
      const usdaUrl = `https://api.nal.usda.gov/fdc/v1/foods/search?api_key=DEMO_KEY&query=${encodeURIComponent(
        q
      )}&pageSize=${Math.min(6, limit)}`;
      const usdaRes = await fetch(usdaUrl, { signal: AbortSignal.timeout(4500) });
      if (usdaRes.ok) {
        const usdaJson = (await usdaRes.json()) as {
          foods?: Array<{
            fdcId?: number;
            description?: string;
            brandOwner?: string;
            servingSize?: number;
            foodNutrients?: Array<{ nutrientName?: string; unitName?: string; value?: number }>;
          }>;
        };
        for (const item of usdaJson.foods ?? []) {
          const name = (item.description ?? '').trim();
          if (!name) continue;
          const nutrients = item.foodNutrients ?? [];
          const findVal = (re: RegExp) => {
            const hit = nutrients.find((x) => x.nutrientName && re.test(x.nutrientName));
            return typeof hit?.value === 'number' && Number.isFinite(hit.value) ? hit.value : undefined;
          };
          const kcal = round1(findVal(/^energy$/i) ?? 0);
          if (kcal <= 0) continue;
          const brand = item.brandOwner?.trim() || undefined;
          const looksLikeSnack = SNACK_BLOCK_KEYWORDS.test(`${name} ${brand ?? ''}`);
          if (!allowSnack && looksLikeSnack) {
            continue;
          }
          const isSnackHit = mealType === 'snack' || (mealType === 'all' && looksLikeSnack);
          const servingRaw = Number(item.servingSize);
          const defaultServingG =
            Number.isFinite(servingRaw) && servingRaw >= 10 && servingRaw <= 600
              ? Math.round(servingRaw)
              : 100;
          list.push({
            id: `usda-${item.fdcId ?? Math.random().toString(36).slice(2)}`,
            name,
            brand,
            origin: 'USDA库',
            category: isSnackHit ? '包装零食' : '国际餐食',
            mealScopes: isSnackHit
              ? ['snack']
              : mealType === 'all'
                ? ['breakfast', 'lunch', 'dinner', 'late_night']
                : [mealType],
            per100g: {
              kcal,
              kj: kcalToKj(kcal),
              protein: round1(findVal(/^protein$/i) ?? 0),
              carbs: round1(findVal(/^carbohydrate/i) ?? 0),
              fat: round1(findVal(/^total lipid/i) ?? 0),
              saturatedFat:
                findVal(/fatty acids, total saturated/i) !== undefined
                  ? round1(findVal(/fatty acids, total saturated/i)!)
                  : undefined,
              transFat:
                findVal(/fatty acids, total trans/i) !== undefined
                  ? round1(findVal(/fatty acids, total trans/i)!)
                  : undefined,
              sugar:
                findVal(/^sugars, total|^total sugars/i) !== undefined
                  ? round1(findVal(/^sugars, total|^total sugars/i)!)
                  : undefined,
              fiber: findVal(/^fiber/i),
              sodiumMg: findVal(/^sodium/i) !== undefined ? Math.round(findVal(/^sodium/i)!) : undefined,
            },
            defaultServingG,
            isSnack: isSnackHit,
          });
        }
      }
    } catch {
      // USDA 离线或限流时静默忽略
    }
  }

  // 仅当调用方显式要求 AI 兜底时才触发模型，常规检索交由用户主动选择是否使用 AI 查询
  void settings;
  return list.slice(0, 14);
}

/**
 * 包装食品条形码 0-Token 检索：优先查 L1 本地/自建库，再查 L2 Open Food Facts 条形码权威库。
 */
export async function lookupFoodByBarcode(
  rawBarcode: string,
  customFoods: FoodItem[]
): Promise<FoodItem | null> {
  const clean = (rawBarcode || '').replace(/\D/g, '').trim();
  if (clean.length < 6 || clean.length > 14) return null;

  // L1a 内置核心与自建库 0 Token 命中
  const localPool = [...customFoods, ...BUILTIN_FOOD_DB];
  const localHit = localPool.find(
    (item) => item.barcode === clean || item.aliases?.includes(clean)
  );
  if (localHit) return localHit;

  // L1b 本地静态分片条码桶 O(1) 离线直查（0 Token，未命中静默回退 L2）
  try {
    const shardedHit = await lookupCatalogBarcodeAsync(clean);
    if (shardedHit) return shardedHit;
  } catch {
    // 静默回退 L2 Open Food Facts
  }

  // L2 Open Food Facts 条形码 API（0 Token）
  try {
    const url = `https://world.openfoodfacts.org/api/v2/product/${encodeURIComponent(clean)}.json`;
    const res = await fetch(url, { signal: AbortSignal.timeout(7000) });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      status?: number;
      product?: {
        code?: string;
        product_name?: string;
        product_name_zh?: string;
        product_name_en?: string;
        brands?: string;
        serving_quantity?: number | string;
        categories_tags?: string[];
        nutriments?: Record<string, number | undefined>;
      };
    };
    const p = data.product;
    if (!p || data.status === 0 || !p.nutriments) return null;

    const n = p.nutriments;
    const kj =
      typeof n['energy-kj_100g'] === 'number' ? Math.round(n['energy-kj_100g']) : undefined;
    const kcal =
      typeof n['energy-kcal_100g'] === 'number'
        ? round1(n['energy-kcal_100g'])
        : kj
          ? kjToKcal(kj)
          : 0;
    const name = (p.product_name_zh || p.product_name || p.product_name_en || '').trim();
    if (!name || kcal <= 0) return null;

    const brand = p.brands?.split(',')[0]?.trim() || undefined;
    const tags = p.categories_tags ?? [];
    const per100g: NutritionPer100g = {
      kcal,
      kj: kj ?? kcalToKj(kcal),
      protein: round1(Number(n.proteins_100g ?? 0)),
      carbs: round1(Number(n.carbohydrates_100g ?? 0)),
      fat: round1(Number(n.fat_100g ?? 0)),
      saturatedFat:
        typeof n['saturated-fat_100g'] === 'number'
          ? round1(n['saturated-fat_100g'])
          : undefined,
      transFat:
        typeof n['trans-fat_100g'] === 'number' ? round1(n['trans-fat_100g']) : undefined,
      sugar: typeof n.sugars_100g === 'number' ? round1(n.sugars_100g) : undefined,
      fiber: typeof n.fiber_100g === 'number' ? round1(n.fiber_100g) : undefined,
      sodiumMg:
        typeof n.sodium_100g === 'number' ? Math.round(n.sodium_100g * 1000) : undefined,
    };

    const servingRaw = Number(p.serving_quantity);
    const defaultServingG =
      Number.isFinite(servingRaw) && servingRaw >= 10 && servingRaw <= 600
        ? Math.round(servingRaw)
        : 40;

    const looksLikeSnack =
      SNACK_BLOCK_KEYWORDS.test(`${name} ${brand ?? ''}`) ||
      tags.some((t) => SNACK_CATEGORY_TAGS.includes(t));

    const draft: FoodItem = {
      id: `barcode-${clean}`,
      name,
      brand,
      barcode: clean,
      origin: '条码库',
      category: looksLikeSnack ? '包装零食' : '国际餐食',
      mealScopes: looksLikeSnack ? ['snack'] : ['breakfast', 'lunch', 'dinner', 'late_night'],
      per100g,
      defaultServingG,
      isSnack: looksLikeSnack,
    };
    const subCat = getFoodSubCategory(draft);
    const libCat = getFoodLibraryCategory(draft);
    const giLevel = inferGiFromNutrition(per100g, looksLikeSnack, name);

    return {
      ...draft,
      subCategory: subCat,
      libraryCategory: libCat,
      brandKind: draft.brand ? resolveBrandEntityKind(draft.brand) : undefined,
      dataSource: '条码库',
      category: mapSubCategoryToLegacy(subCat),
      giLevel,
      aliases: [name, brand || '', clean].filter(Boolean),
    };
  } catch {
    return null;
  }
}

function mapSubCategoryToLegacy(subCat: FoodSubCategory): FoodCategory {
  switch (subCat) {
    case '主食':
      return '主食';
    case '菜肴':
    case '汤羹':
    case '调味':
      return '国际餐食';
    case '蔬菜':
    case '水果':
      return '蔬果';
    case '肉禽':
    case '海鲜':
    case '蛋豆':
      return '蛋白质';
    case '乳品':
    case '饮料':
      return '饮品';
    case '零食':
    case '冰品':
      return '包装零食';
  }
}

function mapSubCategoryToLegacyLibCat(
  subCat: FoodSubCategory,
  brandKind?: BrandEntityKind
): FoodLibraryCategory {
  switch (subCat) {
    case '主食':
    case '菜肴':
      return brandKind === 'store' ? '快餐速食' : '主食菜肴';
    case '汤羹':
    case '调味':
      return '主食菜肴';
    case '蔬菜':
    case '水果':
    case '肉禽':
    case '海鲜':
    case '蛋豆':
      return '肉蛋蔬果';
    case '乳品':
    case '饮料':
      return '乳品饮品';
    case '零食':
    case '冰品':
      return '零食冰品';
  }
}

function normalizeDataSource(raw?: string): FoodDataSource {
  const v = (raw ?? '').trim();
  if (/官方|包装|gb|品牌官网|成分表/i.test(v) && !/中国食物|食物成分表|估算|参考/i.test(v)) {
    return '官方成分表';
  }
  if (/食物成分表|usda|标准成分表|国标库/i.test(v)) {
    return '食物成分表';
  }
  if (/条码/i.test(v)) {
    return '条码库';
  }
  return '估算参考';
}

const ALCOHOL_DRINK_RE = /啤酒|红酒|白酒|葡萄酒|清酒|米酒|果酒|梅酒|威士忌|伏特加|微醺|鸡尾酒|酒饮|伏特加/i;

/**
 * 宏量营养素与热量交叉校验：
 * 1) 自动纠正偶发的 kJ 误标为 kcal（k ≈ macroKcal × 4.184）；
 * 2) 若 kcal 与 4P+4C+9F 偏离过大（且非酒类），标记 energyWarning 提醒用户复核。
 */
export function sanitizeAndVerifyAiNutrition(input: {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  saturatedFat?: number;
  transFat?: number;
  sugar?: number;
  sodiumMg?: number;
  name: string;
}): { per100g: NutritionPer100g; energyWarning: boolean } {
  const protein = Math.max(0, Math.min(100, round1(Number(input.protein) || 0)));
  const carbs = Math.max(0, Math.min(100, round1(Number(input.carbs) || 0)));
  const fat = Math.max(0, Math.min(100, round1(Number(input.fat) || 0)));
  const saturatedFat =
    typeof input.saturatedFat === 'number' &&
    Number.isFinite(input.saturatedFat) &&
    input.saturatedFat >= 0
      ? Math.min(fat, round1(input.saturatedFat))
      : undefined;
  const transFat =
    typeof input.transFat === 'number' && Number.isFinite(input.transFat) && input.transFat >= 0
      ? Math.min(Math.max(0, round1(fat - (saturatedFat ?? 0))), round1(input.transFat))
      : undefined;
  const sugar =
    typeof input.sugar === 'number' && Number.isFinite(input.sugar) && input.sugar >= 0
      ? Math.min(carbs, round1(input.sugar))
      : undefined;
  const rawKcalNum = Number(input.kcal) || 0;
  const macroKcal = round1(protein * 4 + carbs * 4 + fat * 9);

  let kcal = rawKcalNum;
  if (
    macroKcal >= 15 &&
    rawKcalNum > macroKcal * 3.3 &&
    Math.abs(rawKcalNum / 4.184 - macroKcal) / macroKcal <= 0.28
  ) {
    kcal = round1(rawKcalNum / 4.184);
  }
  kcal = Math.max(0, Math.min(950, round1(kcal)));

  const sodiumMg =
    typeof input.sodiumMg === 'number' && Number.isFinite(input.sodiumMg) && input.sodiumMg >= 0
      ? Math.min(15000, Math.round(input.sodiumMg))
      : undefined;

  const isAlcohol = ALCOHOL_DRINK_RE.test(input.name);
  const diff = Math.abs(kcal - macroKcal);
  const energyWarning =
    !isAlcohol &&
    (kcal > 0 || macroKcal > 0) &&
    diff > 55 &&
    diff / Math.max(kcal, macroKcal, 1) > 0.38;

  return {
    per100g: {
      kcal,
      kj: kcalToKj(kcal),
      protein,
      carbs,
      fat,
      ...(saturatedFat !== undefined ? { saturatedFat } : {}),
      ...(transFat !== undefined ? { transFat } : {}),
      ...(sugar !== undefined ? { sugar } : {}),
      sodiumMg,
    },
    energyWarning,
  };
}

const FOOD_SEARCH_CACHE_TTL_MS = 14 * 24 * 60 * 60 * 1000;

function normalizeGiCode(raw?: string): GlycemicLevel | null {
  const v = (raw ?? '').trim().toLowerCase();
  if (v === 'l' || v === 'low') return 'low';
  if (v === 'm' || v === 'medium' || v === 'med') return 'medium';
  if (v === 'h' || v === 'high') return 'high';
  return null;
}

const ZERO_CAL_DRINK_RE = /无糖|零糖|0糖|0卡|乌龙|绿茶|红茶|普洱|气泡水|苏打|美式|清茶|water|tea|zero|diet/i;

/**
 * 校验 L2（Open Food Facts / USDA）返回项是否与查询词高度相关，
 * 防止无关外文条目误拦截真正需要 L3 DeepSeek 检索的中式菜品或新品。
 */
export function isRelevantGlobalFoodHit(item: FoodItem, query: string): boolean {
  const rawQ = query.trim().toLowerCase();
  if (!rawQ) return false;
  if (item.per100g.kcal <= 0 && !ZERO_CAL_DRINK_RE.test(`${item.name} ${rawQ}`)) {
    return false;
  }

  const hay = `${item.name} ${item.brand ?? ''}`.toLowerCase().replace(/[\s\-_/·・()（）]+/g, '');
  const compactQ = rawQ.replace(/[\s\-_/·・()（）]+/g, '');
  if (!compactQ || !hay) return false;
  if (hay.includes(compactQ)) return true;

  // CJK 关键词：要求命中条目标题本身包含中文，且至少 2 个汉字命中、命中率 >= 65%
  const cjkChars = compactQ.match(/[\u4e00-\u9fff]/g) ?? [];
  if (cjkChars.length >= 2) {
    if (!/[\u4e00-\u9fff]/.test(item.name)) return false;
    let hits = 0;
    for (const ch of cjkChars) {
      if (hay.includes(ch)) hits++;
    }
    return hits >= 2 && hits / cjkChars.length >= 0.65;
  }

  // 英文/拉丁关键词：长度 >= 3 的词元至少命中 70%
  const latinTokens = rawQ
    .split(/[\s\-_/]+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3);
  if (latinTokens.length > 0) {
    const matched = latinTokens.filter((t) => hay.includes(t)).length;
    return matched / latinTokens.length >= 0.7;
  }

  return false;
}

/**
 * L2 → L3 全球食品检索漏斗：
 * 1. 先查 14 天持久化本地缓存（0 Token）；
 * 2. 若开启全球免费库且非临床慢病问询，前置执行 L2（Open Food Facts → USDA FoodData Central，0 Token），
 *    精准命中则直接返回结构化营养表并沉淀至 L1，零大模型开销；
 * 3. L2 未命中再进入 L3 DeepSeek-V4.1-Flash + 原生免费 web_search 兜底：
 *    - 简单单品词（low 档）：单轮 low(<=350) + web_search；
 *    - 复合菜品/品牌新品（high/max 档）：第 1 轮 low(150) 规划检索词 → L2 摘录截断 <=500 tokens →
 *      第 2 轮 high(450) + web_search 汇总输出（全天候严格 < ¥0.01）。
 */
export async function searchFoodNutritionWithAI(
  query: string,
  scope: MealType | 'all',
  settings: VisionApiSettings,
  countryCode?: CountryCode
): Promise<FoodItem[]> {
  const q = query.trim();
  if (!q) return [];

  const model = getActiveVisionModel(settings);
  if (!model || !model.apiKey.trim()) {
    throw new Error('NO_API_KEY');
  }

  const activeCountry = normalizeSkillCountryCode(countryCode);
  const cacheKey = `${model.id}|${model.model}|${activeCountry}|${scope}|${q.toLowerCase()}`;
  const cached = readAiPersistentCache<FoodItem[]>('food_search', cacheKey);
  if (cached && cached.length > 0) {
    return cached;
  }

  const routeTier = resolveAiThinkingLevel({ task: 'FOOD_SEARCH', query: q });

  // 前置 L2 免费结构化营养库（Open Food Facts + USDA，0 Token）：精准命中直接短路免调大模型
  if (settings.enableOpenFoodFacts && routeTier !== 'max') {
    try {
      const l2Candidates = await searchGlobalFoodsOnline(q, scope, 6);
      const relevant = l2Candidates
        .filter((item) => isRelevantGlobalFoodHit(item, q))
        .slice(0, 3)
        .map((item): FoodItem => {
          const subCat = getFoodSubCategory(item);
          const libCat = getFoodLibraryCategory(item);
          const isSnackItem =
            scope === 'snack' ||
            item.isSnack ||
            subCat === '零食' ||
            subCat === '冰品';
          const normalizedBrand = resolveFoodBrand(item) ?? undefined;
          return {
            ...item,
            brand: normalizedBrand,
            brandKind: normalizedBrand ? resolveBrandEntityKind(normalizedBrand) : undefined,
            subCategory: subCat,
            libraryCategory: libCat,
            dataSource: item.origin === 'USDA库' ? '食物成分表' : '官方成分表',
            category: mapSubCategoryToLegacy(subCat),
            giLevel: inferGiFromNutrition(item.per100g, isSnackItem, item.name),
            isSnack: isSnackItem,
            mealScopes: isSnackItem
              ? ['snack']
              : ['breakfast', 'lunch', 'dinner', 'late_night'],
          };
        });
      if (relevant.length > 0) {
        writeAiPersistentCache('food_search', cacheKey, relevant, FOOD_SEARCH_CACHE_TTL_MS);
        return relevant;
      }
    } catch {
      // L2 网络异常或超时静默穿透至 L3 DeepSeek
    }
  }

  const useTwoStage = isDeepSeekModel(model) && routeTier !== 'low';

  let text = '';
  if (useTwoStage) {
    // 第 1 轮：low (max_tokens=150) 决定检索关键词
    let searchQuery = q;
    try {
      const planText = await callMultimodalModel(`T:WS\nc=${activeCountry}|q=${q}`, model, undefined, {
        task: 'WEB_SEARCH_PLAN',
        thinkingLevel: 'low',
        countryCode: activeCountry,
        maxTokensOverride: 150,
        enableWebSearch: true,
      });
      const planJson = extractJson<{ sq?: string; n?: string; r?: unknown[] }>(planText);
      // 若模型直接返回了完整营养数组，直接短路免第 2 轮
      if (Array.isArray(planJson?.r) && planJson.r.length > 0) {
        text = planText;
      } else if (planJson?.sq?.trim()) {
        searchQuery = planJson.sq.trim();
      }
    } catch {
      // 规划轮失败直接回退到第 2 轮直查
    }

    if (!text) {
      // 拉取免费结构化库摘要并硬截断至 <= 500 tokens，严防未命中输入膨胀
      let snippet = '';
      if (settings.enableOpenFoodFacts) {
        try {
          const l2Items = await searchGlobalFoodsOnline(
            searchQuery,
            scope === 'all' ? 'lunch' : scope,
            3
          );
          if (l2Items.length > 0) {
            const rawSummary = l2Items
              .map(
                (it) =>
                  `${it.name}(${it.brand ?? ''}):${it.per100g.kcal}kcal,P${it.per100g.protein},C${it.per100g.carbs},F${it.per100g.fat},Na${it.per100g.sodiumMg ?? 0}`
              )
              .join(';');
            snippet = truncateWebSearchContext(rawSummary, 500);
          }
        } catch {
          // 忽略 L2 网络异常
        }
      }

      const ctxSeg = snippet ? `\nctx=${snippet}` : '';
      text = await callMultimodalModel(`T:FS\nc=${activeCountry}|q=${q}|s=${scope}${ctxSeg}`, model, undefined, {
        task: 'WEB_SEARCH_SYNTH',
        thinkingLevel: 'high',
        countryCode: activeCountry,
        maxTokensOverride: 450,
        enableWebSearch: true,
      });
    }
  } else {
    const prompt = `T:FS\nc=${activeCountry}|q=${q}|s=${scope}`;
    text = await callMultimodalModel(prompt, model, undefined, {
      task: 'FOOD_SEARCH',
      countryCode: activeCountry,
      thinkingContext: { query: q },
      enableWebSearch: true,
    });
  }
  type RawFoodSearchItem = {
    n?: string;
    name?: string;
    b?: string;
    brand?: string;
    ek?: string;
    entityKind?: string;
    brandKind?: string;
    sc?: string;
    subCategory?: string;
    cat?: string;
    libraryCategory?: string;
    src?: string;
    dataSource?: string;
    gi?: string;
    giLevel?: string;
    k?: number;
    kcal?: number;
    p?: number;
    protein?: number;
    c?: number;
    carbs?: number;
    f?: number;
    fat?: number;
    sf?: number;
    saturatedFat?: number;
    tf?: number;
    transFat?: number;
    sg?: number;
    sugar?: number;
    na?: number;
    sodiumMg?: number;
    g?: number;
    defaultServingG?: number;
    hg?: number;
    intlHealthyServingG?: number;
    h?: string;
    servingHint?: string;
  };

  const parseRawItems = (rawText: string): RawFoodSearchItem[] => {
    try {
      const extracted = extractJson<{ r?: RawFoodSearchItem[] } | RawFoodSearchItem[]>(rawText);
      const arr = Array.isArray(extracted)
        ? extracted
        : Array.isArray(extracted?.r)
          ? extracted.r
          : [];
      if (arr.length > 0) return arr;
    } catch {
      // 尝试从被截断的 JSON 数组中抢救已完整的商品条目
    }
    return extractJsonObjectsSalvage<RawFoodSearchItem>(rawText).filter(
      (item) => Boolean((item?.n ?? item?.name)?.trim())
    );
  };

  let rawArr = parseRawItems(text);

  // 若因思考链占满预算或输出非标准 JSON 导致解析失败，自动关闭思考模式补发一次精简结构化请求
  if (rawArr.length === 0) {
    try {
      const fallbackText = await callMultimodalModel(`T:FS\nc=${activeCountry}|q=${q}|s=${scope}`, model, undefined, {
        task: 'FOOD_SEARCH',
        thinkingLevel: 'low',
        countryCode: activeCountry,
        disableThinking: true,
        maxTokensOverride: 600,
        enableWebSearch: false,
      });
      rawArr = parseRawItems(fallbackText);
    } catch {
      // 兜底重试也失败则保留空结果
    }
  }

  if (rawArr.length === 0) {
    // 若原始响应非空却彻底无法提取结构，给出明确解析失败提示
    if (text.trim() && !/\{\s*"r"\s*:\s*\[\s*\]\s*\}/.test(text)) {
      throw new Error('AI 返回数据异常，请重试');
    }
    return [];
  }

  const results: FoodItem[] = [];
  for (const a of rawArr.slice(0, 4)) {
    const name = (a?.n ?? a?.name)?.trim();
    if (!name) continue;

    const rawNa = a.na ?? a.sodiumMg;
    const rawSf = a.sf ?? a.saturatedFat;
    const rawTf = a.tf ?? a.transFat;
    const rawSg = a.sg ?? a.sugar;
    const { per100g, energyWarning } = sanitizeAndVerifyAiNutrition({
      kcal: Number(a.k ?? a.kcal) || 0,
      protein: Number(a.p ?? a.protein) || 0,
      carbs: Number(a.c ?? a.carbs) || 0,
      fat: Number(a.f ?? a.fat) || 0,
      saturatedFat: typeof rawSf === 'number' ? rawSf : undefined,
      transFat: typeof rawTf === 'number' ? rawTf : undefined,
      sugar: typeof rawSg === 'number' ? rawSg : undefined,
      sodiumMg: typeof rawNa === 'number' ? rawNa : undefined,
      name,
    });

    const rawEk = (a.ek ?? a.entityKind ?? a.brandKind ?? '').trim().toLowerCase();
    const rawBrandInput = (a.b ?? a.brand)?.trim() || undefined;
    let resolvedBrand: string | undefined;
    let resolvedBrandKind: BrandEntityKind | undefined;

    if (rawEk === 'n' || rawEk === 'none' || rawEk === 'standalone') {
      resolvedBrand = undefined;
      resolvedBrandKind = undefined;
    } else if (rawBrandInput && !/^(无|通用|自制|家常|散装|none|null|n\/a|-)$/i.test(rawBrandInput)) {
      resolvedBrand = resolveFoodBrand({ name, brand: rawBrandInput }) ?? rawBrandInput;
      if (rawEk === 's' || rawEk === 'store' || rawEk === '门店' || rawEk === '实体店') {
        resolvedBrandKind = 'store';
      } else if (rawEk === 'b' || rawEk === 'brand' || rawEk === '品牌') {
        resolvedBrandKind = 'brand';
      } else {
        resolvedBrandKind = resolveBrandEntityKind(resolvedBrand);
      }
    }

    const rawSc = (a.sc ?? a.subCategory)?.trim();
    const rawCat = (a.cat ?? a.libraryCategory)?.trim();
    const rawServing = Number(a.g ?? a.defaultServingG) || 100;
    const rawHealthy = a.hg ?? a.intlHealthyServingG;
    const rawHint = (a.h ?? a.servingHint)?.trim() || undefined;

    const draftItem: FoodItem = {
      id: `ai-query-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name,
      brand: resolvedBrand,
      brandKind: resolvedBrandKind,
      origin: 'AI查询',
      category: '国际餐食',
      mealScopes: ['breakfast', 'lunch', 'dinner', 'late_night'],
      per100g,
      defaultServingG: Math.max(10, Math.min(1000, Math.round(rawServing))),
      intlHealthyServingG:
        typeof rawHealthy === 'number' && Number.isFinite(rawHealthy) && rawHealthy > 0
          ? Math.max(10, Math.min(1000, Math.round(rawHealthy)))
          : undefined,
      servingHint: rawHint,
    };

    const resolvedSubCat: FoodSubCategory =
      normalizeFoodSubCategory(rawSc, draftItem) ??
      normalizeFoodSubCategory(rawCat, draftItem) ??
      getFoodSubCategory(draftItem);
    const resolvedLibCat: FoodLibraryCategory =
      normalizeFoodLibraryCategory(rawCat, draftItem) ??
      mapSubCategoryToLegacyLibCat(resolvedSubCat, resolvedBrandKind);
    const isSnackItem =
      resolvedSubCat === '零食' ||
      resolvedSubCat === '冰品' ||
      (resolvedSubCat === '饮料' &&
        (scope === 'snack' || SNACK_BLOCK_KEYWORDS.test(`${name} ${resolvedBrand ?? ''}`)));

    const resolvedGi: GlycemicLevel =
      normalizeGiCode(a.gi ?? a.giLevel) ?? inferGiFromNutrition(per100g, isSnackItem, name);
    const dataSource: FoodDataSource = normalizeDataSource(a.src ?? a.dataSource);

    results.push({
      ...draftItem,
      subCategory: resolvedSubCat,
      libraryCategory: resolvedLibCat,
      dataSource,
      ...(energyWarning ? { energyWarning: true } : {}),
      category: mapSubCategoryToLegacy(resolvedSubCat),
      isSnack: isSnackItem,
      mealScopes: isSnackItem ? ['snack'] : ['breakfast', 'lunch', 'dinner', 'late_night'],
      giLevel: resolvedGi,
      aliases: [name, q, resolvedBrand || ''].filter(Boolean),
    });
  }

  if (results.length > 0) {
    writeAiPersistentCache('food_search', cacheKey, results, FOOD_SEARCH_CACHE_TTL_MS);
  }

  return results;
}

/**
 * 端侧图片统一压缩（长边 <= 768px、JPEG 质量 75%），
 * Canvas 重绘导出天然剥离所有 EXIF GPS 定位与设备隐私元数据，同时压低视觉输入 Token。
 */
export function compressImageToDataUrl(
  file: File,
  maxDim = 768,
  quality = 0.75
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('读取图片失败'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('解析图片失败'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(reader.result as string);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

export interface MultimodalCallOptions {
  task?: AiSkillTaskType;
  thinkingLevel?: AiThinkingLevel;
  countryCode?: CountryCode;
  thinkingContext?: Omit<AiThinkingContext, 'task'>;
  maxTokensOverride?: number;
  enableWebSearch?: boolean;
  disableThinking?: boolean;
  now?: Date;
}

function isNetworkFetchError(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return (
    err.name === 'TypeError' ||
    /failed to fetch|load failed|networkerror|network request failed|fetch failed/i.test(
      err.message
    )
  );
}

function isViteDevMode(): boolean {
  try {
    const meta = import.meta as ImportMeta & { env?: { DEV?: boolean } };
    return Boolean(meta.env?.DEV) && typeof window !== 'undefined' && /^https?:$/.test(window.location.protocol);
  } catch {
    return false;
  }
}

async function fetchWithDevProxyFallback(
  url: string,
  headers: Record<string, string>,
  serializedBody: string
): Promise<Response> {
  const makeSignal = () =>
    typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function'
      ? AbortSignal.timeout(45000)
      : undefined;

  try {
    const signal = makeSignal();
    return await fetch(url, {
      method: 'POST',
      headers,
      body: serializedBody,
      ...(signal ? { signal } : {}),
    });
  } catch (err) {
    if (isNetworkFetchError(err) && isViteDevMode() && /^https:\/\//i.test(url)) {
      try {
        const proxySignal = makeSignal();
        return await fetch('/api/ai-proxy', {
          method: 'POST',
          headers: {
            ...headers,
            'x-target-url': url,
          },
          body: serializedBody,
          ...(proxySignal ? { signal: proxySignal } : {}),
        });
      } catch {
        throw new Error('网络连接失败，请检查接口地址或代理网络');
      }
    }
    if (err instanceof Error && err.name === 'TimeoutError') {
      throw new Error('模型响应超时，请稍后重试');
    }
    if (isNetworkFetchError(err)) {
      throw new Error('网络连接失败，请检查接口地址或代理网络');
    }
    throw err;
  }
}

export async function callMultimodalModel(
  prompt: string,
  model: VisionModelItem,
  dataUrl?: string,
  options?: MultimodalCallOptions
): Promise<string> {
  const cleanKey = sanitizeApiKey(model.apiKey);
  if (!cleanKey) throw new Error('NO_API_KEY');
  if (/[^\x21-\x7E]/.test(cleanKey)) {
    throw new Error('API Key 包含无效字符，请重新粘贴');
  }

  const task: AiSkillTaskType = options?.task ?? 'FOOD_SEARCH';
  const budget = resolveEffectiveThinkingBudget(
    { task, ...options?.thinkingContext },
    { explicitLevel: options?.thinkingLevel, now: options?.now }
  );
  let thinkingLevel: AiThinkingLevel = budget.thinkingLevel;
  let disableThinking = Boolean(options?.disableThinking);
  let dynamicMaxTokensOverride = options?.maxTokensOverride;
  const effectivePrompt = budget.userPromptSuffix
    ? `${prompt}${budget.userPromptSuffix}`
    : prompt;

  const activeCountry = normalizeSkillCountryCode(options?.countryCode);
  for (let attempt = 0; attempt < 6; attempt++) {
    const req = buildSkillProviderRequest({
      model,
      userPrompt: effectivePrompt,
      dataUrl,
      task,
      thinkingLevel,
      countryCode: activeCountry,
      maxTokensOverride: dynamicMaxTokensOverride,
      isPeak: budget.isPeak,
      enableWebSearch: options?.enableWebSearch,
      disableThinking,
    });

    const res = await fetchWithDevProxyFallback(req.url, req.headers, JSON.stringify(req.body));

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      if (dataUrl && VISION_UNSUPPORTED_ERR_RE.test(errBody)) {
        throw new Error('NO_VISION_SUPPORT');
      }
      if (
        (res.status === 400 || res.status === 422) &&
        attempt < 5 &&
        applyCompatFallbackFromError(model, errBody, thinkingLevel, req.body)
      ) {
        continue;
      }
      throw new Error(`模型请求失败 (${res.status})`);
    }

    const json = (await res.json()) as Record<string, unknown>;
    recordProviderUsage(json, thinkingLevel, task, options?.now, activeCountry);

    let resultText = '';
    let truncatedByLength = false;
    if (model.provider === 'gemini') {
      const candidates = json.candidates as
        | Array<{
            finishReason?: string;
            content?: { parts?: Array<{ text?: string; thought?: boolean }> };
          }>
        | undefined;
      truncatedByLength = candidates?.[0]?.finishReason === 'MAX_TOKENS';
      const parts = candidates?.[0]?.content?.parts ?? [];
      const answerText = parts
        .filter((p) => typeof p.text === 'string' && !p.thought)
        .map((p) => p.text ?? '')
        .join('');
      resultText = answerText || parts[0]?.text || '';
    } else if (model.provider === 'anthropic') {
      truncatedByLength = json.stop_reason === 'max_tokens';
      const blocks = json.content as Array<{ type?: string; text?: string }> | undefined;
      const answerText = (blocks ?? [])
        .filter((b) => b.type === 'text' && typeof b.text === 'string')
        .map((b) => b.text ?? '')
        .join('');
      resultText = answerText || blocks?.[0]?.text || '';
    } else {
      const choices = json.choices as
        | Array<{ finish_reason?: string; message?: { content?: string } }>
        | undefined;
      truncatedByLength = choices?.[0]?.finish_reason === 'length';
      resultText = choices?.[0]?.message?.content ?? '';
    }

    // 若因思考内容占满预算导致正文为空或被截断，先降档思考强度，低档仍被截断则关闭思考重试，确保稳定出完整 JSON
    if ((!resultText.trim() || truncatedByLength) && attempt < 5) {
      const nextLevel = stepDownThinkingLevel(thinkingLevel);
      if (nextLevel && (!resultText.trim() || !resultText.trim().endsWith('}'))) {
        thinkingLevel = nextLevel;
        dynamicMaxTokensOverride = undefined;
        continue;
      }
      if (!disableThinking && (!resultText.trim() || !resultText.trim().endsWith('}'))) {
        disableThinking = true;
        dynamicMaxTokensOverride = Math.max(dynamicMaxTokensOverride ?? 0, 560);
        continue;
      }
      if (!resultText.trim() && req.body.response_format) {
        applyCompatFallbackFromError(model, 'response_format empty content', thinkingLevel, req.body);
        continue;
      }
    }

    return resultText;
  }

  throw new Error('模型请求失败');
}

export function extractJson<T>(text: string): T {
  const cleaned = text
    .replace(/^\uFEFF/, '')
    .replace(/```json\s*/gi, '')
    .replace(/```/g, '')
    .trim();
  const objStart = cleaned.indexOf('{');
  const arrStart = cleaned.indexOf('[');
  const useArr = arrStart !== -1 && (objStart === -1 || arrStart < objStart);
  const start = useArr ? arrStart : objStart;
  const end = useArr ? cleaned.lastIndexOf(']') : cleaned.lastIndexOf('}');
  if (start === -1 || end === -1 || end < start) throw new Error('返回格式解析失败');
  const slice = cleaned.slice(start, end + 1);
  try {
    return JSON.parse(slice) as T;
  } catch {
    const repaired = slice
      .replace(/,\s*([}\]])/g, '$1')
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
    try {
      return JSON.parse(repaired) as T;
    } catch {
      throw new Error('返回格式解析失败');
    }
  }
}

/**
 * 当模型返回 JSON 数组在尾部被截断时，从前段抢救所有已经闭合的完整对象（例如 {"r":[{...},{...},{"n":"半截）。
 */
export function extractJsonObjectsSalvage<T>(text: string): T[] {
  const cleaned = text
    .replace(/^\uFEFF/, '')
    .replace(/```json\s*/gi, '')
    .replace(/```/g, '')
    .trim();
  const arrayAnchor = cleaned.indexOf('[');
  const scanStart = arrayAnchor >= 0 ? arrayAnchor + 1 : 0;
  const salvaged: T[] = [];

  let depth = 0;
  let inString = false;
  let escaped = false;
  let objStart = -1;

  for (let i = scanStart; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
      continue;
    }
    if (ch === '{') {
      if (depth === 0) objStart = i;
      depth++;
    } else if (ch === '}') {
      if (depth > 0) {
        depth--;
        if (depth === 0 && objStart >= 0) {
          const candidate = cleaned
            .slice(objStart, i + 1)
            .replace(/,\s*([}\]])/g, '$1');
          try {
            const parsed = JSON.parse(candidate) as T;
            if (parsed && typeof parsed === 'object') {
              salvaged.push(parsed);
            }
          } catch {
            // 忽略单个异常片段
          }
          objStart = -1;
        }
      }
    }
  }

  return salvaged;
}

interface RawAiFoodPayload {
  k?: 'l' | 's' | 'f';
  detectedKind?: 'nutrition_label' | 'packaged_snack' | 'fresh_food';
  n?: string;
  name?: string;
  b?: string;
  brand?: string;
  q?: string;
  searchQuery?: string;
  u?: 'j' | 'k';
  energyUnit?: 'kj' | 'kcal';
  v?: number;
  energyValuePer100g?: number;
  kcalPer100g?: number;
  p?: number;
  proteinPer100g?: number;
  c?: number;
  carbsPer100g?: number;
  f?: number;
  fatPer100g?: number;
  na?: number;
  sodiumMgPer100g?: number;
  g?: number;
  estimatedGrams?: number;
}

function resolveDetectedKind(raw: RawAiFoodPayload): 'nutrition_label' | 'packaged_snack' | 'fresh_food' {
  if (raw.k === 'l' || raw.detectedKind === 'nutrition_label') return 'nutrition_label';
  if (raw.k === 's' || raw.detectedKind === 'packaged_snack') return 'packaged_snack';
  return 'fresh_food';
}

export async function analyzeFoodPhoto(
  dataUrl: string,
  mode: PhotoScanMode,
  settings: VisionApiSettings,
  customFoods: FoodItem[],
  countryCode?: CountryCode
): Promise<PhotoRecognitionResult> {
  const model = getActiveVisionModel(settings);
  if (!model || !model.apiKey.trim()) throw new Error('NO_API_KEY');

  const activeCountry = normalizeSkillCountryCode(countryCode);
  const text = await callMultimodalModel(`T:FP\nc=${activeCountry}|m=${mode}`, model, dataUrl, {
    task: 'FOOD_PHOTO',
    countryCode: activeCountry,
    thinkingContext: { photoMode: mode },
  });
  const raw = extractJson<RawAiFoodPayload>(text);
  const resolvedKind = mode === 'auto' ? resolveDetectedKind(raw) : mode;

  const energyUnit: 'kj' | 'kcal' =
    raw.u === 'j' || raw.energyUnit === 'kj' ? 'kj' : 'kcal';
  const energyVal = Number(raw.v ?? raw.energyValuePer100g ?? 0);
  const rawKcal =
    typeof raw.kcalPer100g === 'number' && raw.kcalPer100g > 0
      ? round1(raw.kcalPer100g)
      : energyUnit === 'kj' && energyVal > 0
        ? kjToKcal(energyVal)
        : round1(energyVal);

  const rawNa = raw.na ?? raw.sodiumMgPer100g;
  const aiPer100g: NutritionPer100g = {
    kcal: rawKcal,
    kj: energyUnit === 'kj' && energyVal > 0 ? Math.round(energyVal) : kcalToKj(rawKcal),
    protein: round1(Number(raw.p ?? raw.proteinPer100g ?? 0)),
    carbs: round1(Number(raw.c ?? raw.carbsPer100g ?? 0)),
    fat: round1(Number(raw.f ?? raw.fatPer100g ?? 0)),
    sodiumMg: typeof rawNa === 'number' && Number.isFinite(rawNa) ? Math.round(rawNa) : undefined,
  };

  const parsedName = (raw.n ?? raw.name)?.trim();
  const parsedBrand = (raw.b ?? raw.brand)?.trim() || undefined;
  const parsedSearchQuery = (raw.q ?? raw.searchQuery)?.trim();
  const parsedGrams = Number(raw.g ?? raw.estimatedGrams ?? 0);

  if (resolvedKind === 'nutrition_label') {
    return {
      detectedKind: 'nutrition_label',
      name: parsedName || '成分表食品',
      brand: parsedBrand,
      per100g: aiPer100g,
      estimatedGrams: Math.max(10, Math.round(parsedGrams || 50)),
      sourceLabel: '成分表直读',
      lookupUsed: false,
      confidence: 'high',
    };
  }

  if (resolvedKind === 'packaged_snack') {
    const query = parsedSearchQuery || `${parsedBrand ?? ''} ${parsedName ?? ''}`.trim();
    const localHit = searchLocalNutritionTable(query, customFoods);
    if (localHit) {
      return {
        detectedKind: 'packaged_snack',
        name: localHit.name,
        brand: localHit.brand ?? parsedBrand,
        per100g: localHit.per100g,
        estimatedGrams: Math.max(10, Math.round(parsedGrams || localHit.defaultServingG)),
        sourceLabel: '配料表匹配',
        lookupUsed: true,
        confidence: 'high',
      };
    }

    if (settings.enableOpenFoodFacts && query) {
      const online = await searchGlobalFoodsOnline(query, 'snack', 3);
      if (online[0]) {
        return {
          detectedKind: 'packaged_snack',
          name: online[0].name,
          brand: online[0].brand ?? parsedBrand,
          per100g: online[0].per100g,
          estimatedGrams: Math.max(10, Math.round(parsedGrams || 40)),
          sourceLabel: '全球配料表匹配',
          lookupUsed: true,
          confidence: 'high',
        };
      }
    }

    return {
      detectedKind: 'packaged_snack',
      name: parsedName || '包装零食',
      brand: parsedBrand,
      per100g: aiPer100g,
      estimatedGrams: Math.max(10, Math.round(parsedGrams || 40)),
      sourceLabel: '视觉估算',
      lookupUsed: true,
      confidence: 'medium',
    };
  }

  return {
    detectedKind: 'fresh_food',
    name: parsedName || '识别餐食',
    brand: parsedBrand,
    per100g: aiPer100g,
    estimatedGrams: Math.max(20, Math.round(parsedGrams || 200)),
    sourceLabel: '餐食估算',
    lookupUsed: false,
    confidence: 'medium',
  };
}

export function buildDemoRecognitionResult(
  mode: PhotoScanMode,
  customFoods: FoodItem[]
): PhotoRecognitionResult {
  if (mode === 'nutrition_label' || mode === 'auto') {
    return {
      detectedKind: 'nutrition_label',
      name: '燕麦黑巧脆片',
      per100g: { kcal: 468, kj: 1958, protein: 9.2, carbs: 61.5, fat: 19.8, sodiumMg: 265 },
      estimatedGrams: 45,
      sourceLabel: '成分表直读（演示）',
      lookupUsed: false,
      confidence: 'high',
    };
  }
  if (mode === 'packaged_snack') {
    const snack = searchLocalNutritionTable('乐事', customFoods) ?? BUILTIN_FOOD_DB[46];
    return {
      detectedKind: 'packaged_snack',
      name: snack.name,
      brand: snack.brand,
      per100g: snack.per100g,
      estimatedGrams: 50,
      sourceLabel: '配料表匹配（演示）',
      lookupUsed: true,
      confidence: 'high',
    };
  }
  return {
    detectedKind: 'fresh_food',
    name: '照烧鸡腿饭',
    per100g: { kcal: 158, kj: 661, protein: 9.8, carbs: 19.5, fat: 4.4, sodiumMg: 390 },
    estimatedGrams: 360,
    sourceLabel: '餐食估算（演示）',
    lookupUsed: false,
    confidence: 'medium',
  };
}

/**
 * 拍水杯估量（low 档）：
 * 若用户选中了常用水杯（已知满容量），传杯子名称与满容量给 deepseek-flash 仅判断液面比例 p (0.05-1.0)，
 * 由前端代码精确算出 `满容量 × 比例`，大幅降低纯视觉估量误差。
 */
export async function analyzeWaterPhoto(
  dataUrl: string,
  settings: VisionApiSettings,
  selectedCup?: { name: string; capacityMl: number },
  countryCode?: CountryCode
): Promise<WaterPhotoResult> {
  const model = getActiveVisionModel(settings);
  if (!model || !model.apiKey.trim()) {
    throw new Error('NO_API_KEY');
  }

  const activeCountry = normalizeSkillCountryCode(countryCode);
  const hasCup = Boolean(selectedCup && selectedCup.capacityMl >= 50);
  const prompt = hasCup
    ? `T:WP\ncup=${selectedCup!.name}|cap=${selectedCup!.capacityMl}`
    : 'T:WP';

  const text = await callMultimodalModel(prompt, model, dataUrl, {
    task: 'WATER_PHOTO',
    thinkingLevel: 'low',
    countryCode: activeCountry,
  });
  const parsed = extractJson<{
    c?: string;
    m?: number;
    p?: number;
    ratio?: number;
    containerName?: string;
    estimatedMl?: number;
  }>(text);

  const rawRatio = Number(parsed.p ?? parsed.ratio);
  const validRatio =
    hasCup && Number.isFinite(rawRatio) && rawRatio >= 0.05 && rawRatio <= 1.0
      ? Math.round(rawRatio * 100) / 100
      : undefined;

  const rawMl =
    validRatio !== undefined
      ? selectedCup!.capacityMl * validRatio
      : Number(parsed.m ?? parsed.estimatedMl) || (hasCup ? selectedCup!.capacityMl : 250);
  const ml = Math.max(30, Math.min(2000, Math.round(rawMl / 10) * 10));

  return {
    containerName:
      (parsed.c ?? parsed.containerName)?.trim() ||
      (hasCup ? selectedCup!.name : '水杯'),
    estimatedMl: ml,
    fillRatio: validRatio,
    cupCapacityMl: hasCup ? selectedCup!.capacityMl : undefined,
  };
}

export async function recognizeHandwritingImageWithAI(
  dataUrl: string,
  settings: VisionApiSettings,
  countryCode?: CountryCode
): Promise<string[]> {
  const model = getActiveVisionModel(settings);
  if (!model || !model.apiKey.trim()) {
    throw new Error('NO_API_KEY');
  }
  const activeCountry = normalizeSkillCountryCode(countryCode);
  const text = await callMultimodalModel('T:HW', model, dataUrl, {
    task: 'HANDWRITING_OCR',
    thinkingLevel: 'low',
    countryCode: activeCountry,
  });
  const extracted = extractJson<{ r?: string[] } | string[]>(text);
  const parsed = Array.isArray(extracted)
    ? extracted
    : Array.isArray(extracted?.r)
      ? extracted.r
      : [];
  if (parsed.length === 0) return [];
  return parsed
    .map((s) => String(s ?? '').trim())
    .filter((s) => s.length > 0 && s.length <= 4)
    .slice(0, 6);
}

export interface ParsedQuickFood {
  name: string;
  brand?: string;
  grams: number;
  per100g: NutritionPer100g;
}

export async function parseQuickFoodSentence(
  sentence: string,
  mealType: MealType,
  settings: VisionApiSettings,
  customFoods: FoodItem[],
  countryCode?: CountryCode
): Promise<ParsedQuickFood[]> {
  const clean = sentence.trim();
  if (!clean) return [];

  const activeCountry = normalizeSkillCountryCode(countryCode);
  const model = getActiveVisionModel(settings);
  if (model && model.apiKey.trim()) {
    try {
      const text = await callMultimodalModel(`T:QF\nc=${activeCountry}|t=${clean}`, model, undefined, {
        task: 'QUICK_FOOD_PARSE',
        countryCode: activeCountry,
        thinkingContext: { query: clean },
      });
      type RawQuickItem = {
        n?: string;
        name?: string;
        g?: number;
        grams?: number;
        k?: number;
        kcal?: number;
        p?: number;
        protein?: number;
        c?: number;
        carbs?: number;
        f?: number;
        fat?: number;
      };
      const extracted = extractJson<{ r?: RawQuickItem[] } | RawQuickItem[]>(text);
      const arr = Array.isArray(extracted)
        ? extracted
        : Array.isArray(extracted?.r)
          ? extracted.r
          : [];
      if (arr.length > 0) {
        return arr
          .filter((x) => (x.n ?? x.name)?.trim())
          .map((x) => {
            const kcal = round1(Number(x.k ?? x.kcal) || 0);
            return {
              name: (x.n ?? x.name)!.trim(),
              grams: Math.max(5, Math.round(Number(x.g ?? x.grams) || 100)),
              per100g: {
                kcal,
                kj: kcalToKj(kcal),
                protein: round1(Number(x.p ?? x.protein) || 0),
                carbs: round1(Number(x.c ?? x.carbs) || 0),
                fat: round1(Number(x.f ?? x.fat) || 0),
              },
            };
          });
      }
    } catch {
      // fallback
    }
  }

  // 严格按当前餐次隔离的本地模糊解析
  const scopedPool = getFoodPoolForMeal(mealType, customFoods);
  const segments = clean
    .split(/[，,、+＋\s和与]+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const results: ParsedQuickFood[] = [];
  for (const seg of segments) {
    const gramMatch = seg.match(/(\d+(?:\.\d+)?)\s*(?:g|克|ml|毫升)/i);
    const countMatch = seg.match(/(\d+(?:\.\d+)?)\s*(?:个|碗|片|杯|根|盒|勺|袋|包|条|块|串|贯)/);
    const foodQuery = seg
      .replace(/(\d+(?:\.\d+)?)\s*(?:g|克|ml|毫升|个|碗|片|杯|根|盒|勺|袋|包|条|块|串|贯)/gi, '')
      .trim();

    const hit = fuzzySearchFoods(foodQuery || seg, scopedPool)[0];
    if (hit) {
      let grams = hit.defaultServingG;
      if (gramMatch) grams = Math.max(5, Math.round(Number(gramMatch[1])));
      else if (countMatch) grams = Math.max(5, Math.round(Number(countMatch[1]) * hit.defaultServingG));
      results.push({ name: hit.name, brand: hit.brand, grams, per100g: hit.per100g });
    }
  }
  return results;
}
