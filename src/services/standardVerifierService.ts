import type {
  CountryCode,
  DailyBodyMetric,
  DailyTargets,
  ExerciseLogEntry,
  FoodLogEntry,
  Gender,
  UserProfile,
  VisionApiSettings,
} from '../types/health';
import type { DailyExerciseRecommendation } from '../utils/exerciseRecommendation';
import {
  getCountryMealCarbBudgets,
  getCountryStandard,
  resolveCountryAgeStandard,
} from '../data/countries';
import { getRecommendedDailySteps } from './pedometerService';
import {
  BOWEL_FEELING_META,
  STOOL_COLOR_META,
  STOOL_FORM_META,
  getToiletDailyRecommendation,
} from '../utils/toiletHealth';
import {
  callMultimodalModel,
  extractJson,
  getActiveVisionModel,
} from './visionService';

export interface AiStandardCheckItem {
  metric: string;
  appValue: string;
  verdict: '符合' | '略有差异' | '建议留意';
  note: string;
}

export interface AiStandardCheckResult {
  checkedAt: string;
  modelName: string;
  overallStatus: 'consistent' | 'minor_diff' | 'needs_attention';
  headline: string;
  items: AiStandardCheckItem[];
  summary: string;
  disclaimer: string;
}

export interface AiToiletClinicalResult {
  checkedAt: string;
  modelName: string;
  standardVerdict: '符合' | '略有差异' | '建议留意';
  standardNote: string;
  clinicalSummary: string;
  dietLinkNote: string;
  gentleAdvice: string;
  disclaimer: string;
}

const STANDARD_DISCLAIMER =
  '以上由您接入的大模型 AI 自动检索核验生成，大模型结论不一定正确，仅供参考，具体临床诊断与营养处方请以线下权威专业医师指导为准。';

const standardCache = new Map<string, AiStandardCheckResult>();
const toiletCache = new Map<string, AiToiletClinicalResult>();

function formatNowHm(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function hasConfiguredAiModel(settings: VisionApiSettings): boolean {
  const m = getActiveVisionModel(settings);
  return Boolean(m && m.apiKey.trim().length > 0 && m.endpoint.trim().length > 0);
}

/**
 * 运用用户接入的大模型 API，以目标国家权威临床医师与营养专家视角，
 * 自动核验当前应用给出的分龄 BMI、热量、饮水、钠、睡眠、步数及控糖碳水标准是否符合该国最新官方规范。
 */
export async function verifyCountryStandardsWithAI(params: {
  countryCode: CountryCode;
  gender: Gender;
  age?: number;
  visionSettings: VisionApiSettings;
  forceRefresh?: boolean;
}): Promise<AiStandardCheckResult> {
  const model = getActiveVisionModel(params.visionSettings);
  if (!model || !model.apiKey.trim()) {
    throw new Error('NO_API_KEY');
  }

  const effectiveAge = params.age ?? 25;
  const cacheKey = `${model.id}|${model.model}|${params.countryCode}|${params.gender}|${effectiveAge}`;
  if (!params.forceRefresh && standardCache.has(cacheKey)) {
    return standardCache.get(cacheKey)!;
  }

  const country = getCountryStandard(params.countryCode);
  const ageStd = resolveCountryAgeStandard(params.countryCode, params.gender, effectiveAge);
  const mealCarbs = getCountryMealCarbBudgets(params.countryCode, params.gender, effectiveAge);
  const stepRec = getRecommendedDailySteps(params.countryCode, effectiveAge);

  const genderLabel = params.gender === 'male' ? '男性' : '女性';
  const carbSummary = mealCarbs.map((m) => `${m.label}≤${m.maxSafeG}g`).join('，');

  const prompt = `请你作为${country.name}国家级三甲临床营养与内分泌专家，严格对照${country.name}现行最新官方膳食营养素参考摄入量（DRIs）、临床肥胖/BMI标准、糖尿病食养指南、睡眠与身体活动指南，核验以下面向「${effectiveAge}岁${genderLabel}（${ageStd.stageLabel}）」的参考值是否科学准确、是否符合${country.name}最新权威标准（严禁编造数据，如有版本差异或个体化区间请如实指出）：
- 所依据指南：${ageStd.guidelineTitle}；${ageStd.glycemicGuideline}
- 正常 BMI 区间：${ageStd.bmiNormalMin}-${ageStd.bmiNormalMax}
- 每日参考热量：${ageStd.targets.calories} kcal（蛋白 ${ageStd.targets.protein}g / 碳水 ${ageStd.targets.carbs}g / 脂肪 ${ageStd.targets.fat}g）
- 每日推荐饮水：${ageStd.targets.waterMl} ml
- 每日钠上限：${ageStd.targets.sodiumMg} mg
- 每日睡眠参考：${ageStd.targets.sleepMinH}-${ageStd.targets.sleepMaxH} 小时
- 每日推荐步数：${stepRec.target} 步
- 分餐控糖碳水上限：${carbSummary}

请用简洁、严谨、儒雅的简体中文，严格输出纯 JSON（不要包含 markdown 代码块以外的解释）：
{
  "overallStatus": "consistent" | "minor_diff" | "needs_attention",
  "headline": "一句话核验结论（20字内）",
  "items": [
    {"metric":"BMI区间","appValue":"${ageStd.bmiNormalMin}-${ageStd.bmiNormalMax}","verdict":"符合"|"略有差异"|"建议留意","note":"简短专业说明"},
    {"metric":"每日热量与营养","appValue":"${ageStd.targets.calories} kcal","verdict":"符合"|"略有差异"|"建议留意","note":"简短专业说明"},
    {"metric":"饮水与钠上限","appValue":"${ageStd.targets.waterMl}ml / ≤${ageStd.targets.sodiumMg}mg钠","verdict":"符合"|"略有差异"|"建议留意","note":"简短专业说明"},
    {"metric":"睡眠与步数","appValue":"${ageStd.targets.sleepMinH}-${ageStd.targets.sleepMaxH}h / ${stepRec.target}步","verdict":"符合"|"略有差异"|"建议留意","note":"简短专业说明"},
    {"metric":"分餐控糖碳水","appValue":"${carbSummary}","verdict":"符合"|"略有差异"|"建议留意","note":"简短专业说明"}
  ],
  "summary": "综合专业评述（60字内，温和严谨）"
}`;

  const rawText = await callMultimodalModel(prompt, model);
  const parsed = extractJson<{
    overallStatus?: 'consistent' | 'minor_diff' | 'needs_attention';
    headline?: string;
    items?: AiStandardCheckItem[];
    summary?: string;
  }>(rawText);

  const result: AiStandardCheckResult = {
    checkedAt: formatNowHm(),
    modelName: model.name,
    overallStatus:
      parsed.overallStatus === 'minor_diff' || parsed.overallStatus === 'needs_attention'
        ? parsed.overallStatus
        : 'consistent',
    headline: parsed.headline || '已完成各国权威标准核验',
    items: Array.isArray(parsed.items) ? parsed.items.slice(0, 6) : [],
    summary: parsed.summary || '各项参考值整体贴合现行国家指南，个体需求仍可结合活动量灵活微调。',
    disclaimer: STANDARD_DISCLAIMER,
  };

  standardCache.set(cacheKey, result);
  return result;
}

/**
 * 运用用户接入的大模型 API，以目标国家消化内科与泌尿专科权威医师视角，
 * 复核当日如厕推荐标准是否准确，并结合近两日饮食、零食及如厕性状给出儒雅的专业评析。
 */
export async function verifyToiletHealthWithAI(params: {
  countryCode: CountryCode;
  gender: Gender;
  age: number;
  selectedDate: string;
  bodyMetrics: Record<string, DailyBodyMetric>;
  dayFoods: FoodLogEntry[];
  prevDayFoods: FoodLogEntry[];
  visionSettings: VisionApiSettings;
  forceRefresh?: boolean;
}): Promise<AiToiletClinicalResult> {
  const model = getActiveVisionModel(params.visionSettings);
  if (!model || !model.apiKey.trim()) {
    throw new Error('NO_API_KEY');
  }

  const todayMetric = params.bodyMetrics[params.selectedDate];
  const bowelLogs = todayMetric?.bowelLogs ?? [];
  const urination = todayMetric?.urinationCount ?? 0;
  const waterMl = todayMetric?.waterMl ?? 0;
  const rec = getToiletDailyRecommendation(
    params.countryCode,
    params.age,
    params.selectedDate,
    params.bodyMetrics
  );
  const country = getCountryStandard(params.countryCode);

  const signature = JSON.stringify({
    m: model.id,
    c: params.countryCode,
    g: params.gender,
    a: params.age,
    d: params.selectedDate,
    u: urination,
    w: waterMl,
    b: bowelLogs.map((x) => `${x.time}-${x.form}-${x.color}-${x.feeling ?? ''}`),
    f: params.dayFoods.map((x) => x.name).slice(0, 12),
    pf: params.prevDayFoods.map((x) => x.name).slice(0, 8),
  });

  if (!params.forceRefresh && toiletCache.has(signature)) {
    return toiletCache.get(signature)!;
  }

  const bowelDesc =
    bowelLogs.length === 0
      ? '今日尚未记录排便'
      : bowelLogs
          .map(
            (b, i) =>
              `第${i + 1}次(${b.time})：${STOOL_FORM_META[b.form].label}、${STOOL_COLOR_META[b.color].label}${
                b.feeling ? `、${BOWEL_FEELING_META[b.feeling]}` : ''
              }`
          )
          .join('；');

  const foodDesc =
    params.dayFoods.length > 0
      ? params.dayFoods.map((f) => `${f.name}(${f.grams}g)`).join('、')
      : '今日暂无餐食记录';
  const prevFoodDesc =
    params.prevDayFoods.length > 0
      ? params.prevDayFoods.map((f) => f.name).join('、')
      : '前日暂无餐食记录';

  const prompt = `请你作为${country.name}资深三甲消化内科与泌尿专科主任医师，用**儒雅、温和、克制、绝不粗俗**的简体中文完成两项医学复核：
1. 核验系统面向「${params.age}岁${params.gender === 'male' ? '男性' : '女性'}」给出的如厕参考标准是否符合${country.name}及罗马 IV 最新医学标准：
   - 排尿参考：${rec.urinationMin}-${rec.urinationMax} 次/日
   - 今日动态排便参考：${rec.bowelMinToday}-${rec.bowelMaxToday} 次（常规节律：${rec.baselineBowelText}；系统说明：${rec.dynamicNote}）
2. 结合今日记录（排尿 ${urination} 次、饮水 ${waterMl} ml、排便情况：${bowelDesc}）与近两日餐食零食（今日：${foodDesc}；前日：${prevFoodDesc}），综合评析是否存在饮食欠妥、脾胃受凉、肠道滞涩（偏便秘）或需及时就医排查的消化道警示信号（注意先鉴别火龙果/黑米/绿叶菜等食物天然色素影响）。

严格输出纯 JSON：
{
  "standardVerdict": "符合" | "略有差异" | "建议留意",
  "standardNote": "对上述分龄推荐值是否符合最新标准的简短核验（35字内）",
  "clinicalSummary": "儒雅温和的综合医学评定（60字内）",
  "dietLinkNote": "与近两日餐食、零食或饮水的关联分析（50字内）",
  "gentleAdvice": "具体可行的温和调养或就医建议（60字内）"
}`;

  const rawText = await callMultimodalModel(prompt, model);
  const parsed = extractJson<{
    standardVerdict?: '符合' | '略有差异' | '建议留意';
    standardNote?: string;
    clinicalSummary?: string;
    dietLinkNote?: string;
    gentleAdvice?: string;
  }>(rawText);

  const result: AiToiletClinicalResult = {
    checkedAt: formatNowHm(),
    modelName: model.name,
    standardVerdict:
      parsed.standardVerdict === '略有差异' || parsed.standardVerdict === '建议留意'
        ? parsed.standardVerdict
        : '符合',
    standardNote: parsed.standardNote || '当前分龄如厕参考区间符合国际罗马 IV 与本国临床共识。',
    clinicalSummary: parsed.clinicalSummary || '整体如厕节律尚属平稳，建议持续观察自身体感。',
    dietLinkNote: parsed.dietLinkNote || '建议结合每日饮水与蔬果膳食纤维均衡调理。',
    gentleAdvice: parsed.gentleAdvice || '饮食宜温润清淡、作息有度，如遇持续异常请及时线下就医。',
    disclaimer: STANDARD_DISCLAIMER,
  };

  toiletCache.set(signature, result);
  return result;
}

export interface AiExercisePlanItem {
  name: string;
  target: string;
  benefit: string;
}

export interface AiExerciseRecommendationResult {
  checkedAt: string;
  modelName: string;
  standardVerdict: '符合' | '略有差异' | '建议微调';
  recommendedSteps: number;
  recommendedActiveMin: number;
  recommendedTotalKcal: number;
  recommendedWaterMl: number;
  intensityLabel: string;
  headline: string;
  rationale: string;
  suggestedPlan: AiExercisePlanItem[];
  cautionNote: string;
  disclaimer: string;
}

const exerciseCache = new Map<string, AiExerciseRecommendationResult>();

function buildExerciseSignature(
  modelId: string,
  modelName: string,
  profile: UserProfile,
  rec: DailyExerciseRecommendation
): string {
  return JSON.stringify({
    mid: modelId,
    mn: modelName,
    c: profile.countryCode,
    g: profile.gender,
    a: profile.age,
    h: profile.heightCm,
    w: profile.weightKg,
    bf: profile.bodyFatPct ?? null,
    wa: profile.waistCm ?? null,
    tw: profile.healthGoals?.targetWeightKg ?? null,
    ts: profile.healthGoals?.targetSteps ?? null,
    d: rec.selectedDate,
    fd: rec.firstDataDate,
    ik: rec.dayIntakeKcal,
    ic: Math.round(rec.dayIntakeCarbs),
    cs: Math.round(rec.completedSteps / 200) * 200,
    cm: rec.completedStructuredMin,
    ck: rec.completedStructuredKcal,
    sl: rec.sleepHours ?? null,
    sq: rec.sleepQuality ?? null,
    wt: Math.round(rec.waterMl / 200) * 200,
    gi: rec.giCautionActive,
    rs: rec.recommendedSteps,
    rm: rec.recommendedActiveMin,
    rk: rec.recommendedTotalKcal,
    rw: rec.recommendedWaterMl,
    na: Math.round(rec.dayIntakeSodiumMg / 200) * 200,
  });
}

export function getCachedAiExerciseRecommendation(
  profile: UserProfile,
  rec: DailyExerciseRecommendation
): AiExerciseRecommendationResult | null {
  const model = getActiveVisionModel(profile.visionSettings);
  if (!model || !model.apiKey.trim() || !rec.isActive) return null;
  const sig = buildExerciseSignature(model.id, model.model, profile, rec);
  return exerciseCache.get(sig) ?? null;
}

/**
 * 当用户已导入自定义大模型 API 且已有数据记录时，自动调用大模型结合：
 * 1. 各国最新权威身体活动与运动医学指南；
 * 2. 用户的年龄、性别、身高、体重、BMI、体脂、腰围、健康目标；
 * 3. 当日饮食摄入、碳水负荷、已走步数、已做专项运动、睡眠、饮水、肠胃状态及近 7 日活动趋势；
 * 输出综合个体化每日推荐运动量（含步数）与医学核验建议。
 */
export async function getAiExerciseRecommendation(params: {
  profile: UserProfile;
  targets: DailyTargets;
  scientificRec: DailyExerciseRecommendation;
  dayFoods: FoodLogEntry[];
  dayExercises: ExerciseLogEntry[];
  forceRefresh?: boolean;
}): Promise<AiExerciseRecommendationResult> {
  const { profile, targets, scientificRec, dayFoods, dayExercises, forceRefresh } = params;
  const model = getActiveVisionModel(profile.visionSettings);
  if (!model || !model.apiKey.trim()) {
    throw new Error('NO_API_KEY');
  }

  const sig = buildExerciseSignature(model.id, model.model, profile, scientificRec);
  if (!forceRefresh && exerciseCache.has(sig)) {
    return exerciseCache.get(sig)!;
  }

  const country = getCountryStandard(profile.countryCode);
  const genderLabel = profile.gender === 'male' ? '男性' : '女性';
  const foodSummary =
    dayFoods.length > 0
      ? dayFoods
          .slice(0, 12)
          .map((f) => `${f.name}(${f.grams}g,${f.calories}kcal)`)
          .join('、')
      : '当日暂未记录餐食';
  const exSummary =
    dayExercises.length > 0
      ? dayExercises
          .slice(0, 8)
          .map((e) => `${e.name}(${e.durationMin}分钟,-${e.caloriesBurned}kcal)`)
          .join('、')
      : '当日暂无专项运动';

  const goalsParts: string[] = [];
  if (profile.healthGoals?.targetWeightKg) {
    goalsParts.push(`目标体重 ${profile.healthGoals.targetWeightKg}kg`);
  }
  if (profile.healthGoals?.targetBodyFatPct) {
    goalsParts.push(`目标体脂 ${profile.healthGoals.targetBodyFatPct}%`);
  }
  if (profile.healthGoals?.targetWaistCm) {
    goalsParts.push(`目标腰围 ${profile.healthGoals.targetWaistCm}cm`);
  }
  if (profile.healthGoals?.targetSteps) {
    goalsParts.push(`自设步数目标 ${profile.healthGoals.targetSteps}步`);
  }

  const prompt = `请你作为${country.name}国家级权威运动医学与临床内分泌主任医师，严格遵循${country.name}现行最新官方身体活动指南（${scientificRec.guidelineSource}），结合以下用户真实健康参数与当日记录，综合推荐「今日科学运动量（含步行步数与专项运动）」：

【用户身体参数】
- 国家标准：${country.name}（${scientificRec.stageLabel}）
- 身高 ${profile.heightCm}cm，体重 ${profile.weightKg}kg，BMI ${scientificRec.bmiValue}（${scientificRec.bmiStatus}）${
    profile.bodyFatPct !== undefined ? `，体脂 ${profile.bodyFatPct}%` : ''
  }${profile.waistCm !== undefined ? `，腰围 ${profile.waistCm}cm` : ''}
- 性别与年龄：${profile.age !== undefined ? `${profile.age}岁` : '成年(未填)'}${genderLabel}
- 个人目标：${goalsParts.length > 0 ? goalsParts.join('、') : '未单独设定（按本国健康标准）'}

【当日实际数据（记录起始日：${scientificRec.firstDataDate ?? scientificRec.selectedDate}，累计已记录 ${scientificRec.recentContext.trackedDaysCount} 天）】
- 当日饮食摄入：${scientificRec.dayIntakeKcal} kcal（目标 ${targets.calories} kcal；蛋白 ${scientificRec.dayIntakeProtein}g / 碳水 ${scientificRec.dayIntakeCarbs}g / 脂肪 ${scientificRec.dayIntakeFat}g / 钠 ${scientificRec.dayIntakeSodiumMg}mg；零食 ${scientificRec.daySnackKcal} kcal，宵夜 ${scientificRec.dayLateNightKcal} kcal）
- 当日食物明细：${foodSummary}
- 当日已完成步数：${scientificRec.completedSteps} 步（约消耗 ${scientificRec.completedStepKcal} kcal）
- 当日已完成专项运动：${scientificRec.completedStructuredMin} 分钟，消耗 ${scientificRec.completedStructuredKcal} kcal（${exSummary}）
- 当日恢复体征：睡眠 ${scientificRec.sleepHours ? `${scientificRec.sleepHours}h(${scientificRec.sleepQuality ?? '未评'})` : '未记录'}，饮水 ${scientificRec.waterMl} ml（国家基准目标 ${targets.waterMl} ml），肠胃不适休养保护：${scientificRec.giCautionActive ? '已触发（严禁推荐高强度，注意补液）' : '无'}
- 近 7 日趋势：日均步数 ${scientificRec.recentContext.avgDailySteps} 步，日均专项运动 ${scientificRec.recentContext.avgDailyExerciseMin} 分钟，连续高负荷 ${scientificRec.recentContext.consecutiveHighLoadDays} 天

【系统规则引擎给出的科学基准】
- 推荐总步数：${scientificRec.recommendedSteps} 步（含步数消耗约 ${scientificRec.recommendedStepKcal} kcal）
- 推荐主动/专项运动时长：${scientificRec.recommendedActiveMin} 分钟
- 推荐总活动消耗（步数+运动）：${scientificRec.recommendedTotalKcal} kcal（强度：${scientificRec.intensityLabel}）
- 推荐每日饮水量：${scientificRec.recommendedWaterMl} ml（已结合国家饮水指南、运动出汗补液、体重及膳食钠/蛋白负荷）

请严禁编造极端不安全数值，确保符合年龄与医学安全底线（未成年人不以减重为导向；老年/高BMI护膝低冲击；睡眠不足或肠胃不适降为舒缓恢复；饮水量防过量低钠），用简洁儒雅的简体中文严格输出纯 JSON：
{
  "standardVerdict": "符合" | "略有差异" | "建议微调",
  "recommendedSteps": 整数(今日综合推荐总步数),
  "recommendedActiveMin": 整数(今日综合推荐主动运动总分钟数),
  "recommendedTotalKcal": 整数(今日综合推荐总活动消耗kcal，含步行与运动),
  "recommendedWaterMl": 整数(今日综合推荐饮水量ml，含运动补水),
  "intensityLabel": "简短强度标签（如舒缓恢复/轻度有氧/中度有氧/重度有氧）",
  "headline": "一句话综合推荐核心结论（26字内）",
  "rationale": "结合今日摄入、运动量、饮水补液与恢复状态的医学推理（75字内）",
  "suggestedPlan": [
    {"name": "方案名称（如餐后控糖快走）", "target": "具体步数或时长", "benefit": "简短医学益处（18字内）"}
  ],
  "cautionNote": "温和安全的运动与补水提示（40字内）"
}`;

  const rawText = await callMultimodalModel(prompt, model);
  const parsed = extractJson<{
    standardVerdict?: '符合' | '略有差异' | '建议微调';
    recommendedSteps?: number;
    recommendedActiveMin?: number;
    recommendedTotalKcal?: number;
    recommendedWaterMl?: number;
    intensityLabel?: string;
    headline?: string;
    rationale?: string;
    suggestedPlan?: AiExercisePlanItem[];
    cautionNote?: string;
  }>(rawText);

  // 对 AI 返回的数值施加临床安全上下界校验，防止模型幻觉输出不安全极端值
  const effectiveAge = profile.age ?? 25;
  const maxStepsBound = effectiveAge <= 5 ? 8500 : effectiveAge >= 65 ? 9500 : 15000;
  const minStepsBound = effectiveAge <= 3 ? 1500 : 2500;
  const maxMinBound = effectiveAge <= 5 ? 90 : effectiveAge >= 65 ? 65 : 100;
  const minMinBound = 15;
  const minWaterBound = effectiveAge <= 3 ? 600 : effectiveAge <= 10 ? 800 : 1200;
  const maxWaterBound =
    effectiveAge <= 3 ? 1300 : effectiveAge <= 10 ? 2000 : effectiveAge <= 17 || effectiveAge >= 65 ? 2800 : 4000;

  const safeSteps =
    typeof parsed.recommendedSteps === 'number' && Number.isFinite(parsed.recommendedSteps)
      ? Math.round(Math.max(minStepsBound, Math.min(maxStepsBound, parsed.recommendedSteps)) / 100) * 100
      : scientificRec.recommendedSteps;

  const safeActiveMin =
    typeof parsed.recommendedActiveMin === 'number' && Number.isFinite(parsed.recommendedActiveMin)
      ? Math.round(Math.max(minMinBound, Math.min(maxMinBound, parsed.recommendedActiveMin)))
      : scientificRec.recommendedActiveMin;

  const maxKcalBound = Math.max(250, Math.round(scientificRec.recommendedTotalKcal * 1.65));
  const minKcalBound = Math.max(60, Math.round(scientificRec.recommendedTotalKcal * 0.45));
  const safeTotalKcal =
    typeof parsed.recommendedTotalKcal === 'number' && Number.isFinite(parsed.recommendedTotalKcal)
      ? Math.round(Math.max(minKcalBound, Math.min(maxKcalBound, parsed.recommendedTotalKcal)))
      : scientificRec.recommendedTotalKcal;

  const safeWaterMl =
    typeof parsed.recommendedWaterMl === 'number' && Number.isFinite(parsed.recommendedWaterMl)
      ? Math.round(Math.max(minWaterBound, Math.min(maxWaterBound, parsed.recommendedWaterMl)) / 50) * 50
      : scientificRec.recommendedWaterMl;

  const cleanPlan: AiExercisePlanItem[] = Array.isArray(parsed.suggestedPlan)
    ? parsed.suggestedPlan
        .filter((x) => x && typeof x.name === 'string' && typeof x.target === 'string')
        .slice(0, 3)
        .map((x) => ({
          name: x.name.trim(),
          target: x.target.trim(),
          benefit: typeof x.benefit === 'string' ? x.benefit.trim() : '',
        }))
    : [];

  const result: AiExerciseRecommendationResult = {
    checkedAt: formatNowHm(),
    modelName: model.name,
    standardVerdict:
      parsed.standardVerdict === '略有差异' || parsed.standardVerdict === '建议微调'
        ? parsed.standardVerdict
        : '符合',
    recommendedSteps: safeSteps,
    recommendedActiveMin: safeActiveMin,
    recommendedTotalKcal: safeTotalKcal,
    recommendedWaterMl: safeWaterMl,
    intensityLabel: parsed.intensityLabel?.trim() || scientificRec.intensityLabel,
    headline: parsed.headline?.trim() || '已完成结合饮食、体征与国家标准的综合运动评估',
    rationale:
      parsed.rationale?.trim() ||
      '综合今日能量摄入、当前活动完成度与身体基线参数，建议循序渐进完成步行与温和有氧搭配。',
    suggestedPlan: cleanPlan,
    cautionNote:
      parsed.cautionNote?.trim() || '运动前后注意热身、拉伸与分次补水，若感不适请立即暂停休息。',
    disclaimer: STANDARD_DISCLAIMER,
  };

  exerciseCache.set(sig, result);
  return result;
}
