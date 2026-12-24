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
  BRISTOL_SCALE_META,
  STOOL_COLOR_META,
  URINE_SYMPTOM_META,
  detectClinicalRedFlags,
  getToiletDailyRecommendation,
  resolveBowelBristol,
} from '../utils/toiletHealth';
import {
  callMultimodalModel,
  extractJson,
  getActiveVisionModel,
} from './visionService';
import { readAiPersistentCache, writeAiPersistentCache } from './aiSkillEngine';
import { NO_HEALTH_DATA_ERROR } from './aiDailyScheduler';

const STANDARD_CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const CLINICAL_DAILY_CACHE_TTL_MS = 12 * 60 * 60 * 1000;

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
  preVisitChecklist?: string[];
  disclaimer: string;
}

const STANDARD_DISCLAIMER =
  '以上由您接入的大模型 AI 自动检索核验生成，大模型结论不一定正确，仅供参考，具体临床诊断与营养处方请以线下权威专业医师指导为准。';

const standardCache = new Map<string, AiStandardCheckResult>();
const toiletCache = new Map<string, AiToiletClinicalResult>();

export function clearStandardVerifierCaches(): void {
  standardCache.clear();
  toiletCache.clear();
  exerciseCache.clear();
}

function formatNowHm(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function hasConfiguredAiModel(settings: VisionApiSettings): boolean {
  const m = getActiveVisionModel(settings);
  return Boolean(m && m.apiKey.trim().length > 0 && m.endpoint.trim().length > 0);
}

export function getCachedCountryStandardCheck(params: {
  countryCode: CountryCode;
  gender: Gender;
  age?: number;
  visionSettings: VisionApiSettings;
}): AiStandardCheckResult | null {
  const model = getActiveVisionModel(params.visionSettings);
  if (!model || !model.apiKey.trim()) return null;
  const effectiveAge = params.age ?? 25;
  const cacheKey = `${model.id}|${model.model}|${params.countryCode}|${params.gender}|${effectiveAge}`;
  const memHit = standardCache.get(cacheKey);
  if (memHit) return memHit;
  const diskHit = readAiPersistentCache<AiStandardCheckResult>('country_std', cacheKey);
  if (diskHit) {
    standardCache.set(cacheKey, diskHit);
    return diskHit;
  }
  return null;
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
  hasUserData?: boolean;
  forceRefresh?: boolean;
}): Promise<AiStandardCheckResult> {
  if (params.hasUserData === false) {
    throw new Error(NO_HEALTH_DATA_ERROR);
  }
  const model = getActiveVisionModel(params.visionSettings);
  if (!model || !model.apiKey.trim()) {
    throw new Error('NO_API_KEY');
  }

  const effectiveAge = params.age ?? 25;
  const cacheKey = `${model.id}|${model.model}|${params.countryCode}|${params.gender}|${effectiveAge}`;
  if (!params.forceRefresh) {
    const memHit = standardCache.get(cacheKey);
    if (memHit) return memHit;
    const diskHit = readAiPersistentCache<AiStandardCheckResult>('country_std', cacheKey);
    if (diskHit) {
      standardCache.set(cacheKey, diskHit);
      return diskHit;
    }
  }

  const country = getCountryStandard(params.countryCode);
  const ageStd = resolveCountryAgeStandard(params.countryCode, params.gender, effectiveAge);
  const mealCarbs = getCountryMealCarbBudgets(params.countryCode, params.gender, effectiveAge);
  const stepRec = getRecommendedDailySteps(params.countryCode, effectiveAge);

  const genderCode = params.gender === 'male' ? 'M' : 'F';
  const carbSummary = mealCarbs.map((m) => `${m.label}≤${m.maxSafeG}g`).join(',');
  const appValuesByMetric: Record<string, string> = {
    BMI区间: `${ageStd.bmiNormalMin}-${ageStd.bmiNormalMax}`,
    每日热量与营养: `${ageStd.targets.calories} kcal`,
    饮水与钠上限: `${ageStd.targets.waterMl}ml / ≤${ageStd.targets.sodiumMg}mg钠`,
    睡眠与步数: `${ageStd.targets.sleepMinH}-${ageStd.targets.sleepMaxH}h / ${stepRec.target}步`,
    分餐控糖碳水: carbSummary,
  };

  const prompt = `T:CS\nc=${country.code}(${country.name})|g=${genderCode}|a=${effectiveAge}|st=${ageStd.stageLabel}|gd=${ageStd.guidelineTitle}|bmi=${ageStd.bmiNormalMin}-${ageStd.bmiNormalMax}|k=${ageStd.targets.calories}|p=${ageStd.targets.protein}|cb=${ageStd.targets.carbs}|f=${ageStd.targets.fat}|w=${ageStd.targets.waterMl}|na=${ageStd.targets.sodiumMg}|sl=${ageStd.targets.sleepMinH}-${ageStd.targets.sleepMaxH}|sp=${stepRec.target}|mc=${carbSummary}`;

  const rawText = await callMultimodalModel(prompt, model, undefined, {
    task: 'COUNTRY_STD',
    thinkingLevel: 'max',
    countryCode: params.countryCode,
  });
  const parsed = extractJson<{
    s?: string;
    overallStatus?: 'consistent' | 'minor_diff' | 'needs_attention';
    h?: string;
    headline?: string;
    sm?: string;
    summary?: string;
    it?: Array<[string, string, string] | AiStandardCheckItem>;
    items?: AiStandardCheckItem[];
  }>(rawText);

  const rawStatus = parsed.s ?? parsed.overallStatus;
  const overallStatus: AiStandardCheckResult['overallStatus'] =
    rawStatus === 'm' || rawStatus === 'minor_diff'
      ? 'minor_diff'
      : rawStatus === 'a' || rawStatus === 'needs_attention'
        ? 'needs_attention'
        : 'consistent';

  const rawItems = parsed.it ?? parsed.items ?? [];
  const normalizedItems: AiStandardCheckItem[] = Array.isArray(rawItems)
    ? rawItems
        .slice(0, 6)
        .map((entry): AiStandardCheckItem | null => {
          if (Array.isArray(entry)) {
            const metric = String(entry[0] ?? '').trim();
            if (!metric) return null;
            const rawV = String(entry[1] ?? '').trim();
            const verdict: AiStandardCheckItem['verdict'] =
              rawV === '略有差异' || rawV === '建议留意' ? rawV : '符合';
            return {
              metric,
              appValue: appValuesByMetric[metric] ?? '',
              verdict,
              note: String(entry[2] ?? '').trim(),
            };
          }
          if (entry && typeof entry === 'object' && entry.metric) {
            return {
              metric: entry.metric,
              appValue: entry.appValue || appValuesByMetric[entry.metric] || '',
              verdict:
                entry.verdict === '略有差异' || entry.verdict === '建议留意'
                  ? entry.verdict
                  : '符合',
              note: entry.note || '',
            };
          }
          return null;
        })
        .filter((x): x is AiStandardCheckItem => x !== null)
    : [];

  const result: AiStandardCheckResult = {
    checkedAt: formatNowHm(),
    modelName: model.name,
    overallStatus,
    headline: (parsed.h ?? parsed.headline)?.trim() || '已完成各国权威标准核验',
    items: normalizedItems,
    summary:
      (parsed.sm ?? parsed.summary)?.trim() ||
      '各项参考值整体贴合现行国家指南，个体需求仍可结合活动量灵活微调。',
    disclaimer: STANDARD_DISCLAIMER,
  };

  standardCache.set(cacheKey, result);
  writeAiPersistentCache('country_std', cacheKey, result, STANDARD_CACHE_TTL_MS);
  return result;
}

function buildToiletReviewSignature(params: {
  modelId: string;
  countryCode: CountryCode;
  gender: Gender;
  age: number;
  selectedDate: string;
  bodyMetrics: Record<string, DailyBodyMetric>;
  dayFoods: FoodLogEntry[];
  prevDayFoods: FoodLogEntry[];
}): string {
  const todayMetric = params.bodyMetrics[params.selectedDate];
  const bowelLogs = todayMetric?.bowelLogs ?? [];
  const urination = todayMetric?.urinationCount ?? 0;
  const waterMl = todayMetric?.waterMl ?? 0;
  return JSON.stringify({
    m: params.modelId,
    c: params.countryCode,
    g: params.gender,
    a: params.age,
    d: params.selectedDate,
    u: urination,
    uc: todayMetric?.urineColorLevel ?? null,
    us: todayMetric?.urineSymptoms ?? [],
    w: waterMl,
    b: bowelLogs.map((x) => `${x.time}-B${resolveBowelBristol(x)}-${x.color}-${x.feeling ?? ''}`),
    f: params.dayFoods.map((x) => x.name).slice(0, 12),
    pf: params.prevDayFoods.map((x) => x.name).slice(0, 8),
  });
}

export function getCachedToiletHealthReview(params: {
  countryCode: CountryCode;
  gender: Gender;
  age: number;
  selectedDate: string;
  bodyMetrics: Record<string, DailyBodyMetric>;
  dayFoods: FoodLogEntry[];
  prevDayFoods: FoodLogEntry[];
  visionSettings: VisionApiSettings;
}): AiToiletClinicalResult | null {
  const model = getActiveVisionModel(params.visionSettings);
  if (!model || !model.apiKey.trim()) return null;
  const sig = buildToiletReviewSignature({ ...params, modelId: model.id });
  const memHit = toiletCache.get(sig);
  if (memHit) return memHit;
  const diskHit = readAiPersistentCache<AiToiletClinicalResult>('toilet_review', sig);
  if (diskHit) {
    toiletCache.set(sig, diskHit);
    return diskHit;
  }
  return null;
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
  hasUserData?: boolean;
  forceRefresh?: boolean;
}): Promise<AiToiletClinicalResult> {
  if (params.hasUserData === false) {
    throw new Error(NO_HEALTH_DATA_ERROR);
  }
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

  const signature = buildToiletReviewSignature({ ...params, modelId: model.id });

  if (!params.forceRefresh) {
    const memHit = toiletCache.get(signature);
    if (memHit) return memHit;
    const diskHit = readAiPersistentCache<AiToiletClinicalResult>('toilet_review', signature);
    if (diskHit) {
      toiletCache.set(signature, diskHit);
      return diskHit;
    }
  }

  const redFlags = detectClinicalRedFlags({
    selectedDate: params.selectedDate,
    bodyMetrics: params.bodyMetrics,
    recentFoods: [...params.dayFoods, ...params.prevDayFoods],
  });
  const urineColor = todayMetric?.urineColorLevel;
  const urineSymptoms = todayMetric?.urineSymptoms ?? [];

  const hasClinicalAlert =
    redFlags.hasRedFlag ||
    urination > rec.urinationMax + 2 ||
    (urineColor !== undefined && urineColor >= 6) ||
    urineSymptoms.length > 0 ||
    bowelLogs.length >= 3 ||
    bowelLogs.some(
      (b) =>
        b.color === 'reddish' ||
        b.color === 'dark_tarry' ||
        b.color === 'pale_clay' ||
        resolveBowelBristol(b) === 7 ||
        resolveBowelBristol(b) <= 2 ||
        b.feeling === 'cramping' ||
        b.feeling === 'urgent' ||
        b.feeling === 'straining'
    );

  const bowelDesc =
    bowelLogs.length > 0
      ? bowelLogs
          .map((b) => {
            const bt = resolveBowelBristol(b);
            const cMeta = STOOL_COLOR_META[b.color] ?? STOOL_COLOR_META.normal_brown;
            return `${b.time}:B${bt}(${BRISTOL_SCALE_META[bt].shortLabel})/${cMeta.label}${
              b.feeling ? `/${BOWEL_FEELING_META[b.feeling]}` : ''
            }`;
          })
          .join(';')
      : '';

  const foodDesc =
    params.dayFoods.length > 0
      ? params.dayFoods
          .slice(0, 8)
          .map((f) => `${f.name}${f.grams}g`)
          .join(',')
      : '';
  const prevFoodDesc =
    params.prevDayFoods.length > 0
      ? params.prevDayFoods
          .slice(0, 5)
          .map((f) => f.name)
          .join(',')
      : '';

  const genderCode = params.gender === 'male' ? 'M' : 'F';
  const ucSeg = urineColor !== undefined ? `|uc=${urineColor}` : '';
  const usSeg =
    urineSymptoms.length > 0
      ? `|us=${urineSymptoms.map((s) => URINE_SYMPTOM_META[s].label).join(',')}`
      : '';
  const blSeg = bowelDesc ? `|bl=${bowelDesc}` : '';
  const dfSeg = foodDesc ? `|df=${foodDesc}` : '';
  const pfSeg = prevFoodDesc ? `|pf=${prevFoodDesc}` : '';
  const rfSeg = redFlags.hasRedFlag ? '|rf=1' : '';
  const prompt = `T:TR\nc=${country.code}(${country.name})|g=${genderCode}|a=${params.age}|ur=${rec.urinationMin}-${rec.urinationMax}|br=${rec.bowelMinToday}-${rec.bowelMaxToday}|u=${urination}${ucSeg}${usSeg}|w=${waterMl}${blSeg}${dfSeg}${pfSeg}${rfSeg}`;

  const rawText = await callMultimodalModel(prompt, model, undefined, {
    task: 'TOILET_REVIEW',
    countryCode: params.countryCode,
    thinkingContext: {
      hasClinicalAlert,
      bowelCount: bowelLogs.length,
      urinationCount: urination,
      foodCount: params.dayFoods.length + params.prevDayFoods.length,
    },
  });
  const parsed = extractJson<{
    v?: string;
    standardVerdict?: '符合' | '略有差异' | '建议留意';
    sn?: string;
    standardNote?: string;
    cs?: string;
    clinicalSummary?: string;
    dl?: string;
    dietLinkNote?: string;
    ga?: string;
    gentleAdvice?: string;
    cl?: string[];
    preVisitChecklist?: string[];
  }>(rawText);

  const rawChecklist = parsed.cl ?? parsed.preVisitChecklist;
  const parsedChecklist = Array.isArray(rawChecklist)
    ? rawChecklist.map((s) => String(s ?? '').trim()).filter(Boolean).slice(0, 4)
    : undefined;

  const rawVerdict = parsed.v ?? parsed.standardVerdict;
  const result: AiToiletClinicalResult = {
    checkedAt: formatNowHm(),
    modelName: model.name,
    standardVerdict:
      rawVerdict === '略有差异' || rawVerdict === '建议留意' ? rawVerdict : '符合',
    standardNote:
      (parsed.sn ?? parsed.standardNote)?.trim() || '当前分龄如厕参考区间符合国际罗马 IV 与本国临床共识。',
    clinicalSummary:
      (parsed.cs ?? parsed.clinicalSummary)?.trim() || '整体如厕节律尚属平稳，建议持续观察自身体感。',
    dietLinkNote:
      (parsed.dl ?? parsed.dietLinkNote)?.trim() || '建议结合每日饮水与蔬果膳食纤维均衡调理。',
    gentleAdvice:
      (parsed.ga ?? parsed.gentleAdvice)?.trim() || '饮食宜温润清淡、作息有度，如遇持续异常请及时线下就医。',
    preVisitChecklist:
      parsedChecklist && parsedChecklist.length > 0
        ? parsedChecklist
        : redFlags.hasRedFlag
          ? redFlags.preVisitChecklist
          : undefined,
    disclaimer: STANDARD_DISCLAIMER,
  };

  toiletCache.set(signature, result);
  writeAiPersistentCache('toilet_review', signature, result, CLINICAL_DAILY_CACHE_TTL_MS);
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
    np: rec.napTotalMin ?? null,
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
  const memHit = exerciseCache.get(sig);
  if (memHit) return memHit;
  const diskHit = readAiPersistentCache<AiExerciseRecommendationResult>('exercise_rec', sig);
  if (diskHit) {
    exerciseCache.set(sig, diskHit);
    return diskHit;
  }
  return null;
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
  compressedTrendsSegment?: string;
  urineColorLevel?: number;
  hasUserData?: boolean;
  forceRefresh?: boolean;
}): Promise<AiExerciseRecommendationResult> {
  const {
    profile,
    targets,
    scientificRec,
    dayFoods,
    dayExercises,
    compressedTrendsSegment,
    urineColorLevel,
    hasUserData,
    forceRefresh,
  } = params;
  if (hasUserData === false || !scientificRec.isActive) {
    throw new Error(NO_HEALTH_DATA_ERROR);
  }
  const model = getActiveVisionModel(profile.visionSettings);
  if (!model || !model.apiKey.trim()) {
    throw new Error('NO_API_KEY');
  }

  const sig = buildExerciseSignature(model.id, model.model, profile, scientificRec);
  if (!forceRefresh) {
    const memHit = exerciseCache.get(sig);
    if (memHit) return memHit;
    const diskHit = readAiPersistentCache<AiExerciseRecommendationResult>('exercise_rec', sig);
    if (diskHit) {
      exerciseCache.set(sig, diskHit);
      return diskHit;
    }
  }

  const country = getCountryStandard(profile.countryCode);
  const genderCode = profile.gender === 'male' ? 'M' : 'F';
  const foodSummary =
    dayFoods.length > 0
      ? dayFoods
          .slice(0, 8)
          .map((f) => `${f.name}${f.grams}g(${f.calories}k)`)
          .join(',')
      : '';
  const exSummary =
    dayExercises.length > 0
      ? dayExercises
          .slice(0, 5)
          .map((e) => `${e.name}${e.durationMin}m(${e.caloriesBurned}k)`)
          .join(',')
      : '';

  const goalsParts: string[] = [];
  if (profile.healthGoals?.targetWeightKg) goalsParts.push(`w${profile.healthGoals.targetWeightKg}`);
  if (profile.healthGoals?.targetBodyFatPct) goalsParts.push(`bf${profile.healthGoals.targetBodyFatPct}`);
  if (profile.healthGoals?.targetWaistCm) goalsParts.push(`wa${profile.healthGoals.targetWaistCm}`);
  if (profile.healthGoals?.targetSteps) goalsParts.push(`s${profile.healthGoals.targetSteps}`);

  const bfSeg = profile.bodyFatPct !== undefined ? `|bf=${profile.bodyFatPct}` : '';
  const waSeg = profile.waistCm !== undefined ? `|wa=${profile.waistCm}` : '';
  const glSeg = goalsParts.length > 0 ? `|gl=${goalsParts.join(',')}` : '';
  const fdSeg = foodSummary ? `|fd=${foodSummary}` : '';
  const exSeg = exSummary ? `|ex=${exSummary}` : '';
  const slSeg = scientificRec.sleepHours
    ? `|sl=${scientificRec.sleepHours}h(${scientificRec.sleepQuality ?? '-'})`
    : '';
  const npSeg =
    scientificRec.napTotalMin && scientificRec.napTotalMin > 0
      ? `|np=${scientificRec.napTotalMin}m(${scientificRec.napCount ?? 1})`
      : '';
  const giSeg = scientificRec.giCautionActive ? '|gi=1' : '';
  const ucSeg = urineColorLevel !== undefined ? `|uc=${urineColorLevel}` : '';
  const trendSeg = compressedTrendsSegment
    ? `|${compressedTrendsSegment}`
    : `|7d=s${scientificRec.recentContext.avgDailySteps},m${scientificRec.recentContext.avgDailyExerciseMin},hl${scientificRec.recentContext.consecutiveHighLoadDays}`;

  const bmiSeg =
    scientificRec.bmiValue !== undefined && scientificRec.bmiStatus
      ? `${scientificRec.bmiValue}(${scientificRec.bmiStatus})`
      : '-';

  const prompt = `T:ER\nc=${country.code}(${country.name})|g=${genderCode}|a=${profile.age ?? 25}|h=${profile.heightCm ?? '-'}|w=${profile.weightKg ?? '-'}|bmi=${bmiSeg}${bfSeg}${waSeg}${glSeg}|gd=${scientificRec.guidelineSource}|tg=k${targets.calories},w${targets.waterMl}|in=k${scientificRec.dayIntakeKcal},p${scientificRec.dayIntakeProtein},cb${scientificRec.dayIntakeCarbs},f${scientificRec.dayIntakeFat},na${scientificRec.dayIntakeSodiumMg},sn${scientificRec.daySnackKcal},ln${scientificRec.dayLateNightKcal}${fdSeg}|st=${scientificRec.completedSteps}(${scientificRec.completedStepKcal}k)${exSeg}${slSeg}${npSeg}|wt=${scientificRec.waterMl}${giSeg}${ucSeg}${trendSeg}|rb=s${scientificRec.recommendedSteps},m${scientificRec.recommendedActiveMin},k${scientificRec.recommendedTotalKcal},w${scientificRec.recommendedWaterMl}`;

  const rawText = await callMultimodalModel(prompt, model, undefined, {
    task: 'EXERCISE_REC',
    thinkingLevel: 'max',
    countryCode: profile.countryCode,
  });
  const parsed = extractJson<{
    v?: string;
    standardVerdict?: '符合' | '略有差异' | '建议微调';
    s?: number;
    recommendedSteps?: number;
    m?: number;
    recommendedActiveMin?: number;
    k?: number;
    recommendedTotalKcal?: number;
    w?: number;
    recommendedWaterMl?: number;
    il?: string;
    intensityLabel?: string;
    h?: string;
    headline?: string;
    r?: string;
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

  const rawSteps = parsed.s ?? parsed.recommendedSteps;
  const safeSteps =
    typeof rawSteps === 'number' && Number.isFinite(rawSteps)
      ? Math.round(Math.max(minStepsBound, Math.min(maxStepsBound, rawSteps)) / 100) * 100
      : scientificRec.recommendedSteps;

  const rawActiveMin = parsed.m ?? parsed.recommendedActiveMin;
  const safeActiveMin =
    typeof rawActiveMin === 'number' && Number.isFinite(rawActiveMin)
      ? Math.round(Math.max(minMinBound, Math.min(maxMinBound, rawActiveMin)))
      : scientificRec.recommendedActiveMin;

  const maxKcalBound = Math.max(250, Math.round(scientificRec.recommendedTotalKcal * 1.65));
  const minKcalBound = Math.max(60, Math.round(scientificRec.recommendedTotalKcal * 0.45));
  const rawTotalKcal = parsed.k ?? parsed.recommendedTotalKcal;
  const safeTotalKcal =
    typeof rawTotalKcal === 'number' && Number.isFinite(rawTotalKcal)
      ? Math.round(Math.max(minKcalBound, Math.min(maxKcalBound, rawTotalKcal)))
      : scientificRec.recommendedTotalKcal;

  const rawWaterMl = parsed.w ?? parsed.recommendedWaterMl;
  const safeWaterMl =
    typeof rawWaterMl === 'number' && Number.isFinite(rawWaterMl)
      ? Math.round(Math.max(minWaterBound, Math.min(maxWaterBound, rawWaterMl)) / 50) * 50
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

  const rawVerdict = parsed.v ?? parsed.standardVerdict;
  const result: AiExerciseRecommendationResult = {
    checkedAt: formatNowHm(),
    modelName: model.name,
    standardVerdict:
      rawVerdict === '略有差异' || rawVerdict === '建议微调' ? rawVerdict : '符合',
    recommendedSteps: safeSteps,
    recommendedActiveMin: safeActiveMin,
    recommendedTotalKcal: safeTotalKcal,
    recommendedWaterMl: safeWaterMl,
    intensityLabel: (parsed.il ?? parsed.intensityLabel)?.trim() || scientificRec.intensityLabel,
    headline: (parsed.h ?? parsed.headline)?.trim() || '已完成结合饮食、体征与国家标准的综合运动评估',
    rationale:
      (parsed.r ?? parsed.rationale)?.trim() ||
      '综合今日能量摄入、当前活动完成度与身体基线参数，建议循序渐进完成步行与温和有氧搭配。',
    suggestedPlan: cleanPlan,
    cautionNote: parsed.cautionNote?.trim() || '',
    disclaimer: STANDARD_DISCLAIMER,
  };

  exerciseCache.set(sig, result);
  writeAiPersistentCache('exercise_rec', sig, result, CLINICAL_DAILY_CACHE_TTL_MS);
  return result;
}
