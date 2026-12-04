import type {
  FoodCategory,
  FoodItem,
  FoodLibraryCategory,
  GlycemicLevel,
  MealType,
  NutritionPer100g,
  PhotoRecognitionResult,
  PhotoScanMode,
  VisionApiSettings,
  VisionModelItem,
  WaterPhotoResult,
} from '../types/health';
import {
  BUILTIN_FOOD_DB,
  FOOD_LIBRARY_CATEGORIES,
  fuzzySearchFoods,
  getFoodLibraryCategory,
  getFoodPoolForMeal,
  inferGiFromNutrition,
} from '../data/foodDatabase';
import { kcalToKj, kjToKcal, round1 } from '../utils/nutrition';

export function getActiveVisionModel(settings: VisionApiSettings): VisionModelItem | null {
  if (!settings.activeModelId) return null;
  return settings.models.find((m) => m.id === settings.activeModelId) ?? null;
}

const VISION_POSITIVE_RE =
  /gpt-4o|gpt-4\.1|gpt-4\.5|gpt-4-turbo|gpt-4-vision|gpt-5|\bo1\b|\bo3\b|\bo4-mini|gemini|claude-3|claude-sonnet-4|claude-opus-4|claude-haiku-4|claude-4|4v\b|glm-4\.5v|glm-4\.6v|qwen-?vl|qwen2\.?5?-?vl|qwen3-?vl|qvq|omni|vision|multimodal|pixtral|llava|internvl|minicpm-v|step-1v|doubao-1\.5-vision|doubao-vision|hunyuan-vision|grok-2-vision|grok-3|grok-4|kimi-k2\.5|kimi-vl|deepseek-vl|janus/i;

const TEXT_ONLY_MODEL_RE =
  /deepseek-chat|deepseek-reasoner|deepseek-r1|deepseek-v2|deepseek-v3|deepseek-v4|deepseek-coder|qwen-turbo|qwen-plus|qwen-max|qwen-long|qwen2\.5|qwen3(?!-vl)|glm-4-air|glm-4-flash|glm-4-plus|glm-4-long|glm-3|gpt-3\.5|o1-mini|o3-mini|moonshot-v1|doubao-lite|doubao-pro|hunyuan-lite|hunyuan-turbo|yi-large|yi-medium|baichuan|abab|llama-3\.1|llama-3\.3|mistral-7b|mixtral/i;

const VISION_UNSUPPORTED_ERR_RE =
  /image_url|image input|does not support image|not support image|images are not supported|multimodal|vision.*not support|unknown variant|invalid.*content.*type|unsupported.*image|cannot.*process.*image/i;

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
  if (/deepseek/i.test(`${idStr} ${model.endpoint || ''}`)) {
    return {
      supportsVision: false,
      reason: `DeepSeek 常规对话接口暂不支持图片识别，仅支持纯文本 AI 功能`,
    };
  }
  return { supportsVision: true };
}

/**
 * 综合保存时校验状态与规则判断当前启用的模型是否支持视觉识图
 */
export function isModelVisionCapable(model: VisionModelItem | null): boolean {
  if (!model || !model.apiKey.trim()) return false;
  if (model.supportsVision === false) return false;
  return detectModelVisionSupport(model).supportsVision;
}

const TINY_PROBE_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=';

/**
 * 保存并启用模型时执行轻量多模态能力校验：
 * 1. 先按模型 ID 精确识别已知纯文本模型；
 * 2. 若未能确定且提供了 API Key，则发起一次极轻量的 1×1 PNG 图片探针请求（超时 5 秒）；
 * 3. 若接口返回不支持图片/多模态，则标记 supportsVision = false（绝不拒绝保存启用）。
 */
export async function probeModelVisionSupport(
  model: VisionModelItem
): Promise<{ supportsVision: boolean; reason?: string }> {
  const staticCheck = detectModelVisionSupport(model);
  if (!staticCheck.supportsVision) {
    return staticCheck;
  }

  if (!model.apiKey.trim() || !model.endpoint.trim()) {
    return { supportsVision: true };
  }

  try {
    if (model.provider === 'openai_compatible') {
      const res = await fetch(model.endpoint.trim(), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${model.apiKey.trim()}`,
        },
        body: JSON.stringify({
          model: model.model.trim() || 'gpt-4o-mini',
          max_tokens: 1,
          messages: [
            {
              role: 'user',
              content: [
                { type: 'text', text: 'ok' },
                { type: 'image_url', image_url: { url: TINY_PROBE_PNG_DATA_URL } },
              ],
            },
          ],
        }),
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        if (VISION_UNSUPPORTED_ERR_RE.test(errText)) {
          return {
            supportsVision: false,
            reason: '接口检测显示该模型暂不支持图片输入（非多模态模型）',
          };
        }
      }
    }
  } catch {
    // 忽略网络跨域或超时，回退静态判定结果，绝不阻塞保存
  }

  return { supportsVision: true };
}

export function searchLocalNutritionTable(query: string, customFoods: FoodItem[]): FoodItem | null {
  const hits = fuzzySearchFoods(query, [...customFoods, ...BUILTIN_FOOD_DB]);
  return hits[0] ?? null;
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
  mealType: MealType,
  limit = 20,
  settings?: VisionApiSettings
): Promise<FoodItem[]> {
  const q = query.trim();
  if (!q) return [];

  // 若用户在正餐/宵夜中搜索明显的零食关键词，直接拦截不返回零食
  if (mealType !== 'snack' && SNACK_BLOCK_KEYWORDS.test(q)) {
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

        if (mealType !== 'snack' && looksLikeSnack) {
          continue;
        }

        const servingRaw = Number(p.serving_quantity);
        const defaultServingG =
          Number.isFinite(servingRaw) && servingRaw >= 10 && servingRaw <= 600
            ? Math.round(servingRaw)
            : mealType === 'snack'
              ? 30
              : 100;

        list.push({
          id: `off-${p.code || Math.random().toString(36).slice(2)}`,
          name,
          brand: p.brands?.split(',')[0]?.trim(),
          origin: '全球库',
          category: mealType === 'snack' ? '包装零食' : '国际餐食',
          mealScopes: [mealType],
          per100g: {
            kcal,
            kj: kj ?? kcalToKj(kcal),
            protein: round1(Number(n.proteins_100g ?? 0)),
            carbs: round1(Number(n.carbohydrates_100g ?? 0)),
            fat: round1(Number(n.fat_100g ?? 0)),
            sodiumMg:
              typeof n.sodium_100g === 'number' ? Math.round(n.sodium_100g * 1000) : undefined,
          },
          defaultServingG,
          isSnack: mealType === 'snack',
        });
      }
    }
  } catch {
    // 忽略离线或超时，继续尝试自定义模型补充
  }

  // 仅当调用方显式要求 AI 兜底时才触发模型，常规检索交由用户主动选择是否使用 AI 查询
  void settings;
  return list.slice(0, 14);
}

function mapLibraryCategoryToLegacy(libCat: FoodLibraryCategory): FoodCategory {
  switch (libCat) {
    case '主食':
      return '主食';
    case '海鲜':
    case '肉禽':
    case '豆蛋':
      return '蛋白质';
    case '蔬菜':
    case '水果':
      return '蔬果';
    case '乳品':
    case '饮料':
      return '饮品';
    case '零食':
      return '包装零食';
    case '汤羹':
      return '国际餐食';
  }
}

/**
 * 由用户主动选择调用已导入的大模型 API，查询搜索词的标准营养成分并自动归类至 10 大食品库分类：
 * 主食 / 海鲜 / 蔬菜 / 肉禽 / 汤羹 / 乳品 / 豆蛋 / 水果 / 零食 / 饮料
 */
export async function searchFoodNutritionWithAI(
  query: string,
  scope: MealType | 'all',
  settings: VisionApiSettings
): Promise<FoodItem[]> {
  const q = query.trim();
  if (!q) return [];

  const model = getActiveVisionModel(settings);
  if (!model || !model.apiKey.trim()) {
    throw new Error('NO_API_KEY');
  }

  const scopeHint =
    scope === 'snack'
      ? '零食或饮品'
      : scope === 'all'
        ? '食材、餐食、零食或饮品'
        : '日常食材或餐食';

  const prompt = `请你作为权威临床营养学专家，依据《中国食物成分表》、USDA FoodData Central 或日本食品标准成分表，查询“${q}”（${scopeHint}）最常见的 1-3 种形态的每 100g 标准营养数据，并必须将其精准自动归类到以下 10 个食品库分类之一：
["主食", "海鲜", "蔬菜", "肉禽", "汤羹", "乳品", "豆蛋", "水果", "零食", "饮料"]

严禁编造极端离谱数据，严格输出纯 JSON 数组（不要输出多余解释）：
[
  {
    "name": "中文标准名称（如 鲱鱼（生） 或 烟熏鲱鱼）",
    "brand": "品牌名（无则省略或空字符串）",
    "libraryCategory": "必须严格为上述10个分类之一",
    "giLevel": "low" | "medium" | "high",
    "kcal": 数值(每100g千卡),
    "protein": 数值(每100g蛋白质克),
    "carbs": 数值(每100g碳水克),
    "fat": 数值(每100g脂肪克),
    "sodiumMg": 数值(每100g钠毫克),
    "defaultServingG": 整数(常见单份克重),
    "intlHealthyServingG": 整数(国际健康建议单次克重),
    "servingHint": "简短份量参考（如 1条约150g，10字内）"
  }
]`;

  const text = await callMultimodalModel(prompt, model);
  const rawArr = extractJson<
    Array<{
      name?: string;
      brand?: string;
      libraryCategory?: string;
      giLevel?: string;
      kcal?: number;
      protein?: number;
      carbs?: number;
      fat?: number;
      sodiumMg?: number;
      defaultServingG?: number;
      intlHealthyServingG?: number;
      servingHint?: string;
    }>
  >(text);

  if (!Array.isArray(rawArr)) return [];

  const results: FoodItem[] = [];
  for (const a of rawArr.slice(0, 3)) {
    const name = a?.name?.trim();
    if (!name) continue;

    const kcal = Math.max(0, Math.min(950, round1(Number(a.kcal) || 0)));
    const protein = Math.max(0, Math.min(100, round1(Number(a.protein) || 0)));
    const carbs = Math.max(0, Math.min(100, round1(Number(a.carbs) || 0)));
    const fat = Math.max(0, Math.min(100, round1(Number(a.fat) || 0)));
    const sodiumMg =
      typeof a.sodiumMg === 'number' && Number.isFinite(a.sodiumMg) && a.sodiumMg >= 0
        ? Math.min(15000, Math.round(a.sodiumMg))
        : undefined;

    const per100g: NutritionPer100g = {
      kcal,
      kj: kcalToKj(kcal),
      protein,
      carbs,
      fat,
      sodiumMg,
    };

    const validLibCat = FOOD_LIBRARY_CATEGORIES.find((c) => c === a.libraryCategory?.trim());
    const draftItem: FoodItem = {
      id: `ai-query-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name,
      brand: a.brand?.trim() || undefined,
      origin: 'AI查询',
      category: '国际餐食',
      mealScopes: ['breakfast', 'lunch', 'dinner', 'late_night'],
      per100g,
      defaultServingG: Math.max(10, Math.min(1000, Math.round(Number(a.defaultServingG) || 100))),
      intlHealthyServingG: a.intlHealthyServingG
        ? Math.max(10, Math.min(1000, Math.round(Number(a.intlHealthyServingG))))
        : undefined,
      servingHint: a.servingHint?.trim() || undefined,
    };

    const resolvedLibCat: FoodLibraryCategory = validLibCat ?? getFoodLibraryCategory(draftItem);
    const isSnackItem =
      resolvedLibCat === '零食' ||
      (resolvedLibCat === '饮料' &&
        (scope === 'snack' || SNACK_BLOCK_KEYWORDS.test(`${name} ${a.brand ?? ''}`)));

    const resolvedGi: GlycemicLevel =
      a.giLevel === 'low' || a.giLevel === 'medium' || a.giLevel === 'high'
        ? a.giLevel
        : inferGiFromNutrition(per100g, isSnackItem, name);

    results.push({
      ...draftItem,
      libraryCategory: resolvedLibCat,
      category: mapLibraryCategoryToLegacy(resolvedLibCat),
      isSnack: isSnackItem,
      mealScopes: isSnackItem ? ['snack'] : ['breakfast', 'lunch', 'dinner', 'late_night'],
      giLevel: resolvedGi,
      aliases: [name, q, a.brand?.trim() || ''].filter(Boolean),
    });
  }

  return results;
}

export function compressImageToDataUrl(file: File, maxDim = 1024): Promise<string> {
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
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

export async function callMultimodalModel(
  prompt: string,
  model: VisionModelItem,
  dataUrl?: string
): Promise<string> {
  if (!model.apiKey.trim()) throw new Error('NO_API_KEY');

  if (model.provider === 'gemini') {
    const endpoint =
      model.endpoint.trim() ||
      `https://generativelanguage.googleapis.com/v1beta/models/${model.model || 'gemini-2.0-flash'}:generateContent`;
    const url = endpoint.includes('key=')
      ? endpoint
      : `${endpoint}${endpoint.includes('?') ? '&' : '?'}key=${encodeURIComponent(model.apiKey.trim())}`;

    const parts: Array<Record<string, unknown>> = [{ text: prompt }];
    if (dataUrl) {
      const base64Data = dataUrl.split(',')[1] ?? '';
      const mimeType = dataUrl.match(/^data:(.*?);base64,/)?.[1] ?? 'image/jpeg';
      parts.push({ inline_data: { mime_type: mimeType, data: base64Data } });
    }

    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contents: [{ parts }] }),
    });
    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      if (dataUrl && VISION_UNSUPPORTED_ERR_RE.test(errBody)) {
        throw new Error('NO_VISION_SUPPORT');
      }
      throw new Error(`模型请求失败 (${res.status})`);
    }
    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    return json.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
  }

  if (model.provider === 'anthropic') {
    const endpoint = model.endpoint.trim() || 'https://api.anthropic.com/v1/messages';
    const content: Array<Record<string, unknown>> = [];
    if (dataUrl) {
      const base64Data = dataUrl.split(',')[1] ?? '';
      const mimeType = dataUrl.match(/^data:(.*?);base64,/)?.[1] ?? 'image/jpeg';
      content.push({
        type: 'image',
        source: { type: 'base64', media_type: mimeType, data: base64Data },
      });
    }
    content.push({ type: 'text', text: prompt });

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': model.apiKey.trim(),
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({
        model: model.model.trim() || 'claude-3-5-sonnet-latest',
        max_tokens: 1024,
        messages: [{ role: 'user', content }],
      }),
    });
    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      if (dataUrl && VISION_UNSUPPORTED_ERR_RE.test(errBody)) {
        throw new Error('NO_VISION_SUPPORT');
      }
      throw new Error(`模型请求失败 (${res.status})`);
    }
    const json = (await res.json()) as { content?: Array<{ text?: string }> };
    return json.content?.[0]?.text ?? '';
  }

  const endpoint = model.endpoint.trim() || 'https://api.openai.com/v1/chat/completions';
  // 纯文本请求直接发送字符串 content，完美兼容 DeepSeek 等不支持数组格式 content 的 OpenAI 兼容模型
  const userContent: string | Array<Record<string, unknown>> = dataUrl
    ? [
        { type: 'text', text: prompt },
        { type: 'image_url', image_url: { url: dataUrl } },
      ]
    : prompt;

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${model.apiKey.trim()}`,
    },
    body: JSON.stringify({
      model: model.model.trim() || 'gpt-4o-mini',
      temperature: 0.1,
      messages: [{ role: 'user', content: userContent }],
    }),
  });
  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    if (dataUrl && VISION_UNSUPPORTED_ERR_RE.test(errBody)) {
      throw new Error('NO_VISION_SUPPORT');
    }
    throw new Error(`模型请求失败 (${res.status})`);
  }
  const json = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return json.choices?.[0]?.message?.content ?? '';
}

export function extractJson<T>(text: string): T {
  const cleaned = text.replace(/```json\s*/gi, '').replace(/```/g, '').trim();
  const objStart = cleaned.indexOf('{');
  const arrStart = cleaned.indexOf('[');
  const useArr = arrStart !== -1 && (objStart === -1 || arrStart < objStart);
  const start = useArr ? arrStart : objStart;
  const end = useArr ? cleaned.lastIndexOf(']') : cleaned.lastIndexOf('}');
  if (start === -1 || end === -1) throw new Error('返回格式解析失败');
  return JSON.parse(cleaned.slice(start, end + 1)) as T;
}

interface RawAiFoodPayload {
  detectedKind: 'nutrition_label' | 'packaged_snack' | 'fresh_food';
  name: string;
  brand?: string;
  searchQuery?: string;
  energyUnit?: 'kj' | 'kcal';
  energyValuePer100g?: number;
  kcalPer100g?: number;
  proteinPer100g: number;
  carbsPer100g: number;
  fatPer100g: number;
  sodiumMgPer100g?: number;
  estimatedGrams?: number;
}

function buildFoodVisionPrompt(mode: PhotoScanMode): string {
  const hint =
    mode === 'nutrition_label'
      ? '这是营养成分表，直接读取每100g能量(区分kJ与kcal)、蛋白、脂肪、碳水、钠，并估算常见单次食用克重 estimatedGrams。detectedKind="nutrition_label"。'
      : mode === 'packaged_snack'
        ? '这是包装零食，识别品牌与商品全名(name/brand/searchQuery)、估算包装/食用克重 estimatedGrams 并给每100g参考值。detectedKind="packaged_snack"。'
        : mode === 'fresh_food'
          ? '这是普通餐食/水果，识别内容并估算图中实际食用克重 estimatedGrams 与每100g营养素。detectedKind="fresh_food"。'
          : '自动判断：营养成分表->nutrition_label直读；包装零食->packaged_snack并给品名检索成分表；普通餐食->fresh_food估算图中实际克重。';

  return `营养学视觉识别引擎。${hint}
只输出 JSON：
{"detectedKind":"nutrition_label"|"packaged_snack"|"fresh_food","name":"名称","brand":"品牌","searchQuery":"检索词","energyUnit":"kj"|"kcal","energyValuePer100g":0,"kcalPer100g":0,"proteinPer100g":0,"carbsPer100g":0,"fatPer100g":0,"sodiumMgPer100g":0,"estimatedGrams":100}`;
}

export async function analyzeFoodPhoto(
  dataUrl: string,
  mode: PhotoScanMode,
  settings: VisionApiSettings,
  customFoods: FoodItem[]
): Promise<PhotoRecognitionResult> {
  const model = getActiveVisionModel(settings);
  if (!model || !model.apiKey.trim()) throw new Error('NO_API_KEY');
  if (!isModelVisionCapable(model)) throw new Error('NO_VISION_SUPPORT');

  const text = await callMultimodalModel(buildFoodVisionPrompt(mode), model, dataUrl);
  const raw = extractJson<RawAiFoodPayload>(text);
  const resolvedKind = mode === 'auto' ? raw.detectedKind : mode;

  const rawKcal =
    typeof raw.kcalPer100g === 'number' && raw.kcalPer100g > 0
      ? round1(raw.kcalPer100g)
      : raw.energyUnit === 'kj' && raw.energyValuePer100g
        ? kjToKcal(raw.energyValuePer100g)
        : round1(Number(raw.energyValuePer100g ?? 0));

  const aiPer100g: NutritionPer100g = {
    kcal: rawKcal,
    kj:
      raw.energyUnit === 'kj' && raw.energyValuePer100g
        ? Math.round(raw.energyValuePer100g)
        : kcalToKj(rawKcal),
    protein: round1(Number(raw.proteinPer100g ?? 0)),
    carbs: round1(Number(raw.carbsPer100g ?? 0)),
    fat: round1(Number(raw.fatPer100g ?? 0)),
    sodiumMg:
      typeof raw.sodiumMgPer100g === 'number' ? Math.round(raw.sodiumMgPer100g) : undefined,
  };

  if (resolvedKind === 'nutrition_label') {
    return {
      detectedKind: 'nutrition_label',
      name: raw.name || '成分表食品',
      brand: raw.brand,
      per100g: aiPer100g,
      estimatedGrams: Math.max(10, Math.round(raw.estimatedGrams || 50)),
      sourceLabel: '成分表直读',
      lookupUsed: false,
      confidence: 'high',
    };
  }

  if (resolvedKind === 'packaged_snack') {
    const query = raw.searchQuery || `${raw.brand ?? ''} ${raw.name ?? ''}`.trim();
    const localHit = searchLocalNutritionTable(query, customFoods);
    if (localHit) {
      return {
        detectedKind: 'packaged_snack',
        name: localHit.name,
        brand: localHit.brand ?? raw.brand,
        per100g: localHit.per100g,
        estimatedGrams: Math.max(10, Math.round(raw.estimatedGrams || localHit.defaultServingG)),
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
          brand: online[0].brand ?? raw.brand,
          per100g: online[0].per100g,
          estimatedGrams: Math.max(10, Math.round(raw.estimatedGrams || 40)),
          sourceLabel: '全球配料表匹配',
          lookupUsed: true,
          confidence: 'high',
        };
      }
    }

    return {
      detectedKind: 'packaged_snack',
      name: raw.name || '包装零食',
      brand: raw.brand,
      per100g: aiPer100g,
      estimatedGrams: Math.max(10, Math.round(raw.estimatedGrams || 40)),
      sourceLabel: '视觉估算',
      lookupUsed: true,
      confidence: 'medium',
    };
  }

  return {
    detectedKind: 'fresh_food',
    name: raw.name || '识别餐食',
    brand: raw.brand,
    per100g: aiPer100g,
    estimatedGrams: Math.max(20, Math.round(raw.estimatedGrams || 200)),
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

export async function analyzeWaterPhoto(
  dataUrl: string,
  settings: VisionApiSettings
): Promise<WaterPhotoResult> {
  const model = getActiveVisionModel(settings);
  if (!model || !model.apiKey.trim()) {
    throw new Error('NO_API_KEY');
  }
  if (!isModelVisionCapable(model)) {
    throw new Error('NO_VISION_SUPPORT');
  }

  const prompt = `观察图片中的水杯、水瓶或饮水容器，估算盛水或饮用量（ml，取10的整数倍，范围50-1500）。只输出JSON：{"containerName":"容器简述","estimatedMl":300}`;
  const text = await callMultimodalModel(prompt, model, dataUrl);
  const parsed = extractJson<{ containerName?: string; estimatedMl?: number }>(text);
  const ml = Math.max(30, Math.min(2000, Math.round((Number(parsed.estimatedMl) || 250) / 10) * 10));

  return {
    containerName: parsed.containerName || '水杯',
    estimatedMl: ml,
  };
}

export async function analyzeWeChatStepsScreenshot(
  dataUrl: string,
  settings: VisionApiSettings
): Promise<{ steps: number; note?: string }> {
  const model = getActiveVisionModel(settings);
  if (!model || !model.apiKey.trim()) {
    throw new Error('NO_API_KEY');
  }
  if (!isModelVisionCapable(model)) {
    throw new Error('NO_VISION_SUPPORT');
  }
  const prompt = `请识别这张微信运动（或手机健康步数）截图中用户本人的今日步数数字（整数，范围0-200000）。只输出JSON：{"steps":8520,"note":"简短说明"}`;
  const text = await callMultimodalModel(prompt, model, dataUrl);
  const parsed = extractJson<{ steps?: number; note?: string }>(text);
  const steps = Math.max(0, Math.min(200000, Math.round(Number(parsed.steps) || 0)));
  if (steps <= 0) {
    throw new Error('未能在截图中识别到有效步数，请确保截图包含清晰的今日步数数字');
  }
  return { steps, note: parsed.note };
}

export async function recognizeHandwritingImageWithAI(
  dataUrl: string,
  settings: VisionApiSettings
): Promise<string[]> {
  const model = getActiveVisionModel(settings);
  if (!model || !model.apiKey.trim()) {
    throw new Error('NO_API_KEY');
  }
  const prompt = `识别这张手写画板图片中的汉字或字母，按可能性从高到低返回 1-6 个候选字符。只输出纯 JSON 字符串数组，如 ["鲱","鱼","非"]`;
  const text = await callMultimodalModel(prompt, model, dataUrl);
  const parsed = extractJson<string[]>(text);
  if (!Array.isArray(parsed)) return [];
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
  customFoods: FoodItem[]
): Promise<ParsedQuickFood[]> {
  const clean = sentence.trim();
  if (!clean) return [];

  const model = getActiveVisionModel(settings);
  if (model && model.apiKey.trim()) {
    try {
      const prompt = `将进食描述拆解为食物数组并估算克重与每100g营养素："${clean}"。只输出JSON数组：[{"name":"名称","grams":100,"kcal":100,"protein":10,"carbs":10,"fat":5}]`;
      const text = await callMultimodalModel(prompt, model);
      const arr = extractJson<
        Array<{ name: string; grams: number; kcal: number; protein: number; carbs: number; fat: number }>
      >(text);
      if (Array.isArray(arr) && arr.length > 0) {
        return arr.map((x) => ({
          name: x.name,
          grams: Math.max(5, Math.round(Number(x.grams) || 100)),
          per100g: {
            kcal: round1(Number(x.kcal) || 0),
            kj: kcalToKj(Number(x.kcal) || 0),
            protein: round1(Number(x.protein) || 0),
            carbs: round1(Number(x.carbs) || 0),
            fat: round1(Number(x.fat) || 0),
          },
        }));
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
