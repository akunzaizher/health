import type {
  CountryCode,
  DailyBodyMetric,
  DailyTargets,
  FoodLogEntry,
  Gender,
  MealType,
} from '../types/health';

export type CountryMealTimingMode = 'clock_official' | 'relative_rhythm';

export interface CountryMealRhythmSpec {
  /** clock_official: 官方膳食指南写明时钟区间（中国）；relative_rhythm: 官方仅给相对作息节律（日/韩/美/英） */
  mode: CountryMealTimingMode;
  /** 起床后首餐推荐窗口（分钟） */
  breakfastAfterWakeMin: number;
  /** 正餐推荐间隔区间（小时） */
  mealIntervalH: [number, number];
  /** 全天建议进食总时长上限（小时，超出后进入夜间代谢低敏期） */
  eatingWindowMaxH: number;
  /** 睡前建议禁食小时数 */
  preSleepFastH: number;
}

export const MEAL_DISPLAY_LABELS: Record<MealType, string> = {
  breakfast: '早餐',
  lunch: '午餐',
  dinner: '晚餐',
  snack: '加餐',
  late_night: '宵夜',
};

export interface MealWindow {
  meal: Exclude<MealType, 'snack'>;
  label: string;
  startMin: number;
  endMin: number;
  rangeText: string;
}

export interface MealCarbRule {
  meal: MealType;
  label: string;
  timeRange: string;
  /** 占全天推荐碳水比例（科学分摊防单餐过载） */
  targetRatio: number;
  /** 单时段稳糖上限比例（避免餐后血糖过山车） */
  maxRatio: number;
  /** 加餐与宵夜硬上限 (g)，防止两餐间骤升与夜间高血糖 */
  hardCapG?: number;
  tip: string;
  minorTip: string;
}

export interface CountryHealthStandard {
  code: CountryCode;
  name: string;
  shortCode: string;
  timeZone: string;
  timeZoneLabel: string;
  /** 各国法定成年年龄（中/美/英/日 18 岁，韩国 19 岁） */
  legalAdultAge: number;
  guidelineTitle: string;
  minorGuidelineTitle: string;
  seniorGuidelineTitle: string;
  glycemicGuideline: string;
  minorGlycemicGuideline: string;
  seniorGlycemicGuideline: string;
  bmiNormalMin: number;
  bmiNormalMax: number;
  bmiOverweightMax: number;
  dailyCalories: { male: number; female: number };
  macroRatio: { protein: number; carbs: number; fat: number };
  dailyWaterMl: { male: number; female: number };
  sodiumLimitMg: number;
  sleepRangeH: [number, number];
  mealRhythm: CountryMealRhythmSpec;
  meals: MealWindow[];
  mealCarbRules: MealCarbRule[];
}

export interface ResolvedAgeStandard {
  isMinor: boolean;
  isSenior: boolean;
  legalAdultAge: number;
  stageLabel: string;
  guidelineTitle: string;
  glycemicGuideline: string;
  bmiNormalMin: number;
  bmiNormalMax: number;
  bmiOverweightMax: number;
  targets: DailyTargets;
}

/**
 * 5 国最新官方膳食、饮水、睡眠、BMI、法定成年年龄与全年龄段稳糖标准（核验至 2025/2026）
 * 展示顺序严格固定为：中国、日本、韩国、美国、英国（默认中国）。
 */
export const COUNTRY_STANDARDS: CountryHealthStandard[] = [
  {
    code: 'CN',
    name: '中国',
    shortCode: 'CN',
    timeZone: 'Asia/Shanghai',
    timeZoneLabel: '北京时间 CST',
    legalAdultAge: 18,
    guidelineTitle: '中国膳食指南 (2022)',
    minorGuidelineTitle: '中国膳食指南 (2022)',
    seniorGuidelineTitle: '中国膳食指南 (2022)',
    glycemicGuideline: '成年人糖尿病食养指南 · 主食1/3粗粮、先菜肉后主食',
    minorGlycemicGuideline: '未成年人糖尿病食养指南 · 均衡供能护发育、拒含糖饮料',
    seniorGlycemicGuideline: '成年人糖尿病食养指南 · 提足优质蛋白防肌少、平稳控糖',
    bmiNormalMin: 18.5,
    bmiNormalMax: 23.9,
    bmiOverweightMax: 27.9,
    // 依据《中国居民膳食营养素参考摄入量（2023版）》18-49岁轻身体活动 EER：男 2150 kcal / 女 1700 kcal
    dailyCalories: { male: 2150, female: 1700 },
    macroRatio: { protein: 0.16, carbs: 0.56, fat: 0.28 },
    dailyWaterMl: { male: 1700, female: 1500 },
    sodiumLimitMg: 2000,
    sleepRangeH: [7.0, 8.0],
    // 依据《中国居民膳食指南（2022）》准则六：早餐 06:30-08:30、午餐 11:30-13:30、晚餐 18:00-20:00（至少睡前2h，间隔4-6h）
    mealRhythm: {
      mode: 'clock_official',
      breakfastAfterWakeMin: 120,
      mealIntervalH: [4, 6],
      eatingWindowMaxH: 12,
      preSleepFastH: 2,
    },
    meals: [
      { meal: 'breakfast', label: '早餐', startMin: 390, endMin: 510, rangeText: '06:30-08:30' },
      { meal: 'lunch', label: '午餐', startMin: 690, endMin: 810, rangeText: '11:30-13:30' },
      { meal: 'dinner', label: '晚餐', startMin: 1080, endMin: 1200, rangeText: '18:00-20:00' },
      { meal: 'late_night', label: '宵夜', startMin: 1260, endMin: 1410, rangeText: '21:00后/睡前2h' },
    ],
    mealCarbRules: [
      { meal: 'breakfast', label: '早餐', timeRange: '06:30-08:30', targetRatio: 0.27, maxRatio: 0.30, tip: '配鸡蛋/奶缓冲升糖，粗细搭配', minorTip: '早餐必吃，谷物配奶蛋护成长' },
      { meal: 'lunch', label: '午餐', timeRange: '11:30-13:30', targetRatio: 0.36, maxRatio: 0.39, tip: '日间胰岛素敏感，先菜肉后主食', minorTip: '主食粗细搭配，保证学习精力' },
      { meal: 'dinner', label: '晚餐', timeRange: '18:00-20:00', targetRatio: 0.26, maxRatio: 0.29, tip: '晚间控精制碳水，餐后微步稳糖', minorTip: '营养清淡均衡，避免过晚进食' },
      { meal: 'snack', label: '加餐', timeRange: '两餐间', targetRatio: 0.05, maxRatio: 0.06, hardCapG: 15, tip: '两餐间单次碳水≤15g，远离含糖饮料', minorTip: '两餐间选奶/坚果/低糖果，拒甜饮' },
      { meal: 'late_night', label: '宵夜', timeRange: '21:00后/睡前2h', targetRatio: 0.03, maxRatio: 0.04, hardCapG: 10, tip: '夜间胰岛素敏感度低，碳水≤10g', minorTip: '睡前尽量不加高糖宵夜，选纯奶/蛋' },
    ],
  },
  {
    code: 'JP',
    name: '日本',
    shortCode: 'JP',
    timeZone: 'Asia/Tokyo',
    timeZoneLabel: '日本标准时 JST',
    legalAdultAge: 18,
    guidelineTitle: '日本食事基准 (2025)',
    minorGuidelineTitle: '日本食事基准 (2025)',
    seniorGuidelineTitle: '日本食事基准 (2025)',
    glycemicGuideline: '成年人糖尿病食养指南 · 先菜后主食、碳水前移',
    minorGlycemicGuideline: '未成年人糖尿病食养指南 · 先菜后主食、护发育',
    seniorGlycemicGuideline: '成年人糖尿病食养指南 · 足量蛋白防虚弱、防低血糖',
    bmiNormalMin: 18.5,
    bmiNormalMax: 24.9,
    bmiOverweightMax: 29.9,
    dailyCalories: { male: 2300, female: 1750 },
    macroRatio: { protein: 0.17, carbs: 0.55, fat: 0.28 },
    dailyWaterMl: { male: 1500, female: 1200 },
    sodiumLimitMg: 2360,
    sleepRangeH: [6.0, 8.0],
    // 依据厚生劳动省《食生活指针》与 e-ヘルスネット 时间营养学：起床后尽早早餐、午餐距早餐约5h、晚餐在早餐10-12h内
    mealRhythm: {
      mode: 'relative_rhythm',
      breakfastAfterWakeMin: 60,
      mealIntervalH: [4.5, 5.5],
      eatingWindowMaxH: 12,
      preSleepFastH: 2,
    },
    meals: [
      { meal: 'breakfast', label: '早餐', startMin: 390, endMin: 510, rangeText: '起床后1h内' },
      { meal: 'lunch', label: '午餐', startMin: 720, endMin: 780, rangeText: '早餐后约5h' },
      { meal: 'dinner', label: '晚餐', startMin: 1080, endMin: 1200, rangeText: '早餐10-12h内' },
      { meal: 'late_night', label: '宵夜', startMin: 1290, endMin: 1410, rangeText: '12h后/睡前2h' },
    ],
    mealCarbRules: [
      { meal: 'breakfast', label: '早餐', timeRange: '起床后1h内', targetRatio: 0.29, maxRatio: 0.32, tip: '晨间敏感度高，适度前移全天碳水', minorTip: '一汁三菜早膳，保证发育与学习' },
      { meal: 'lunch', label: '午餐', timeRange: '早餐后约5h', targetRatio: 0.37, maxRatio: 0.40, tip: '先蔬菜蛋白后米面（Vege-first）', minorTip: '养成先菜后饭习惯，平缓血糖峰' },
      { meal: 'dinner', label: '晚餐', timeRange: '早餐10-12h内', targetRatio: 0.24, maxRatio: 0.26, tip: 'JDS 建议晚餐适度减碳，稳住夜间血糖', minorTip: '鱼豆蔬果均衡，避免睡前暴食碳水' },
      { meal: 'snack', label: '加餐', timeRange: '两餐间', targetRatio: 0.04, maxRatio: 0.05, hardCapG: 12, tip: '单次加餐碳水≤12g，选无糖茶饮', minorTip: '远离甜饮和果子，选奶制品/坚果' },
      { meal: 'late_night', label: '宵夜', timeRange: '12h后/睡前2h', targetRatio: 0.03, maxRatio: 0.04, hardCapG: 10, tip: '夜间碳水≤10g，忌拉面/饭团过量', minorTip: '温习夜宵以豆乳/煮蛋为主，控碳≤10g' },
    ],
  },
  {
    code: 'KR',
    name: '韩国',
    shortCode: 'KR',
    timeZone: 'Asia/Seoul',
    timeZoneLabel: '韩国标准时 KST',
    legalAdultAge: 19,
    guidelineTitle: '韩国 KDRIs (2025)',
    minorGuidelineTitle: '韩国 KDRIs (2025)',
    seniorGuidelineTitle: '韩国 KDRIs (2025)',
    glycemicGuideline: '成年人糖尿病食养指南 · 三餐定时定量、杂谷控糖',
    minorGlycemicGuideline: '未成年人糖尿病食养指南 · 三餐定时、杂谷护生长',
    seniorGlycemicGuideline: '成年人糖尿病食养指南 · 强化蛋白与膳食纤维、稳糖护肌',
    bmiNormalMin: 18.5,
    bmiNormalMax: 22.9,
    bmiOverweightMax: 24.9,
    dailyCalories: { male: 2400, female: 1900 },
    macroRatio: { protein: 0.18, carbs: 0.55, fat: 0.27 },
    dailyWaterMl: { male: 1600, female: 1300 },
    sodiumLimitMg: 2300,
    sleepRangeH: [7.0, 8.0],
    // 依据《韩国人膳食生活指南》第5条（必吃早餐、三餐规律、控夜宵）及 KDA 2025
    mealRhythm: {
      mode: 'relative_rhythm',
      breakfastAfterWakeMin: 120,
      mealIntervalH: [4, 5],
      eatingWindowMaxH: 12,
      preSleepFastH: 3,
    },
    meals: [
      { meal: 'breakfast', label: '早餐', startMin: 420, endMin: 540, rangeText: '起床后1-2h内' },
      { meal: 'lunch', label: '午餐', startMin: 720, endMin: 810, rangeText: '距早餐4-5h' },
      { meal: 'dinner', label: '晚餐', startMin: 1110, endMin: 1230, rangeText: '睡前≥3h' },
      { meal: 'late_night', label: '宵夜', startMin: 1290, endMin: 1435, rangeText: '睡前2-3h内' },
    ],
    mealCarbRules: [
      { meal: 'breakfast', label: '早餐', timeRange: '起床后1-2h内', targetRatio: 0.28, maxRatio: 0.30, tip: '定时进餐，选杂谷与蛋白稳血糖', minorTip: '不跳过早餐，杂谷搭牛奶鸡蛋' },
      { meal: 'lunch', label: '午餐', timeRange: '距早餐4-5h', targetRatio: 0.36, maxRatio: 0.38, tip: '先小菜蔬菜再吃主食，平缓餐后峰', minorTip: '少高糖辣酱，先吃蔬菜再吃饭' },
      { meal: 'dinner', label: '晚餐', timeRange: '睡前≥3h', targetRatio: 0.26, maxRatio: 0.28, tip: '晚餐控精致米面，避免甜辣高糖酱料', minorTip: '鱼蛋豆菜均衡，减少高钠高糖酱料' },
      { meal: 'snack', label: '加餐', timeRange: '两餐间', targetRatio: 0.05, maxRatio: 0.06, hardCapG: 15, tip: 'KDA 标准：两餐间加餐碳水≤15g', minorTip: '两餐间选无糖酸奶/坚果，控碳≤15g' },
      { meal: 'late_night', label: '宵夜', timeRange: '睡前2-3h内', targetRatio: 0.03, maxRatio: 0.04, hardCapG: 10, tip: '韩式夜宵限碳≤10g，远离年糕/泡面', minorTip: '学习加餐禁泡面年糕，选纯奶/鸡蛋' },
    ],
  },
  {
    code: 'US',
    name: '美国',
    shortCode: 'US',
    timeZone: 'America/New_York',
    timeZoneLabel: '美东时间 ET',
    legalAdultAge: 18,
    guidelineTitle: '美国 DGA (2025-2030)',
    minorGuidelineTitle: '美国 DGA (2025-2030)',
    seniorGuidelineTitle: '美国 DGA (2025-2030)',
    glycemicGuideline: '成年人糖尿病食养指南 · 均衡分餐控碳、单次加餐≤15g',
    minorGlycemicGuideline: '未成年人糖尿病食养指南 · 均衡供能、限添加糖',
    seniorGlycemicGuideline: '成年人糖尿病食养指南 · 强化蛋白与钙、温和控碳',
    bmiNormalMin: 18.5,
    bmiNormalMax: 24.9,
    bmiOverweightMax: 29.9,
    dailyCalories: { male: 2400, female: 2000 },
    macroRatio: { protein: 0.22, carbs: 0.48, fat: 0.3 },
    dailyWaterMl: { male: 2700, female: 2100 },
    sodiumLimitMg: 2300,
    sleepRangeH: [7.0, 9.0],
    // 依据 HHS/USDA DGA 2025-2030（无强制钟表时刻）与美国时间营养学/ADA 共识
    mealRhythm: {
      mode: 'relative_rhythm',
      breakfastAfterWakeMin: 120,
      mealIntervalH: [4, 5],
      eatingWindowMaxH: 12,
      preSleepFastH: 2,
    },
    meals: [
      { meal: 'breakfast', label: '早餐', startMin: 420, endMin: 540, rangeText: '起床后1-2h内' },
      { meal: 'lunch', label: '午餐', startMin: 720, endMin: 810, rangeText: '间隔4-5h' },
      { meal: 'dinner', label: '晚餐', startMin: 1080, endMin: 1200, rangeText: '睡前≥2-3h' },
      { meal: 'late_night', label: '宵夜', startMin: 1290, endMin: 1410, rangeText: '睡前2h内' },
    ],
    mealCarbRules: [
      { meal: 'breakfast', label: '早餐', timeRange: '起床后1-2h内', targetRatio: 0.27, maxRatio: 0.30, tip: '高蛋白搭全谷物，防晨间血糖骤升', minorTip: '全谷物+蛋白开篇，拒高糖麦片' },
      { meal: 'lunch', label: '午餐', timeRange: '间隔4-5h', targetRatio: 0.35, maxRatio: 0.38, tip: '优选全食物与膳食纤维，稳住午后精力', minorTip: '复合碳水配蔬果，稳住校园专注力' },
      { meal: 'dinner', label: '晚餐', timeRange: '睡前≥2-3h', targetRatio: 0.27, maxRatio: 0.30, tip: '减少精制淀粉与添加糖，防夜间峰谷', minorTip: '足量蛋白与蔬菜，控制精制主食' },
      { meal: 'snack', label: '加餐', timeRange: '两餐间', targetRatio: 0.05, maxRatio: 0.06, hardCapG: 15, tip: 'ADA 1份标准：单次碳水≤15g', minorTip: '选坚果/无糖酸奶，远离汽水糖果' },
      { meal: 'late_night', label: '宵夜', timeRange: '睡前2h内', targetRatio: 0.03, maxRatio: 0.04, hardCapG: 10, tip: '睡前碳水≤10g，以蛋白/无糖酸奶为主', minorTip: '夜间低糖轻蛋白，护生长激素分泌' },
    ],
  },
  {
    code: 'GB',
    name: '英国',
    shortCode: 'UK',
    timeZone: 'Europe/London',
    timeZoneLabel: '英国时间 GMT/BST',
    legalAdultAge: 18,
    guidelineTitle: '英国 Eatwell (2016)',
    minorGuidelineTitle: '英国 Eatwell (2016)',
    seniorGuidelineTitle: '英国 Eatwell (2016)',
    glycemicGuideline: '成年人糖尿病食养指南 · 慢碳全谷、游离糖≤30g/日',
    minorGlycemicGuideline: '未成年人糖尿病食养指南 · 复合碳水护成长、控游离糖',
    seniorGlycemicGuideline: '成年人糖尿病食养指南 · 充足蛋白防衰弱、稳糖护骨',
    bmiNormalMin: 18.5,
    bmiNormalMax: 24.9,
    bmiOverweightMax: 29.9,
    dailyCalories: { male: 2500, female: 2000 },
    macroRatio: { protein: 0.18, carbs: 0.52, fat: 0.3 },
    dailyWaterMl: { male: 2000, female: 1600 },
    sodiumLimitMg: 2400,
    sleepRangeH: [7.0, 9.0],
    // 依据 OHID/NHS Eatwell Guide（无钟表限制，规律三餐不跳餐）与 NICE NG28
    mealRhythm: {
      mode: 'relative_rhythm',
      breakfastAfterWakeMin: 120,
      mealIntervalH: [4, 5],
      eatingWindowMaxH: 12,
      preSleepFastH: 2,
    },
    meals: [
      { meal: 'breakfast', label: '早餐', startMin: 420, endMin: 540, rangeText: '起床后1-2h内' },
      { meal: 'lunch', label: '午餐', startMin: 720, endMin: 840, rangeText: '间隔4-5h' },
      { meal: 'dinner', label: '晚餐', startMin: 1080, endMin: 1200, rangeText: '睡前≥2-3h' },
      { meal: 'late_night', label: '宵夜', startMin: 1290, endMin: 1410, rangeText: '睡前2h内' },
    ],
    mealCarbRules: [
      { meal: 'breakfast', label: '早餐', timeRange: '起床后1-2h内', targetRatio: 0.27, maxRatio: 0.30, tip: '燕麦/全麦慢碳为主，控游离糖', minorTip: '燕麦/全麦配乳品，控游离糖≤19-24g' },
      { meal: 'lunch', label: '午餐', timeRange: '间隔4-5h', targetRatio: 0.34, maxRatio: 0.38, tip: '高纤主食配蔬菜蛋白，延缓吸收', minorTip: '三明治/全谷搭蔬果，不喝含糖果汁' },
      { meal: 'dinner', label: '晚餐', timeRange: '睡前≥2-3h', targetRatio: 0.28, maxRatio: 0.31, tip: '控制精制碳水分量，避免睡前飙升', minorTip: '均衡主食鱼肉蔬菜，少油炸薯条' },
      { meal: 'snack', label: '加餐', timeRange: '两餐间', targetRatio: 0.05, maxRatio: 0.06, hardCapG: 15, tip: '单次碳水≤15g，避开高糖零食', minorTip: '遵循 NHS 低糖加餐，单次≤15g碳水' },
      { meal: 'late_night', label: '宵夜', timeRange: '睡前2h内', targetRatio: 0.03, maxRatio: 0.04, hardCapG: 10, tip: '夜间限碳≤10g，防空腹血糖反跳', minorTip: '夜间如饥饿仅配温奶或纯酸奶' },
    ],
  },
];

export function getCountryStandard(code?: string): CountryHealthStandard {
  return COUNTRY_STANDARDS.find((c) => c.code === code) ?? COUNTRY_STANDARDS[0];
}

/**
 * 获取所选国家的早餐初始时间（以当日分钟数计，如中国/日本 06:30 = 390，美/英/韩 07:00 = 420）。
 */
export function getCountryBreakfastStartMinutes(code?: CountryCode): number {
  const std = getCountryStandard(code);
  const breakfast = std.meals.find((m) => m.meal === 'breakfast');
  return breakfast ? breakfast.startMin : 390;
}

/**
 * 依据所选国家最新官方 DRIs + 性别 + 实际年龄（1 岁及以上）动态解析全套健康标准：
 * - 自动判断是否达到该国法定成年年龄（中/美/英/日 18 岁，韩国 19 岁）
 * - 未成年自动切换为未成年人膳食与糖尿病食养指南及生长发育期能量/饮水/钠/睡眠/BMI标准
 * - 老年（≥65岁）自动切换为老年高蛋白保肌与适度放宽 BMI 标准
 */
export function resolveCountryAgeStandard(
  countryCode: CountryCode,
  gender: Gender,
  ageInput = 25
): ResolvedAgeStandard {
  const std = getCountryStandard(countryCode);
  const age = Math.max(1, Math.round(ageInput));
  const isMinor = age < std.legalAdultAge;
  const isSenior = age >= 65;

  const baseCal = std.dailyCalories[gender];
  const baseWater = std.dailyWaterMl[gender];
  let calFactor = 1.0;
  let waterFactor = 1.0;
  let sodiumMg = std.sodiumLimitMg;
  let sleepRange: [number, number] = [...std.sleepRangeH];
  let macro = { ...std.macroRatio };
  let bmiNormalMin = std.bmiNormalMin;
  let bmiNormalMax = std.bmiNormalMax;
  let bmiOverweightMax = std.bmiOverweightMax;
  let stageLabel = '成年期';

  if (age <= 3) {
    // 1-3 岁幼儿期（高健康脂肪供脑发育，低钠，长睡眠）
    stageLabel = '幼儿期';
    calFactor = gender === 'male' ? 0.48 : 0.56;
    waterFactor = 0.48;
    sodiumMg = Math.min(std.sodiumLimitMg, 700);
    sleepRange = [11.0, 14.0];
    macro = { protein: 0.14, carbs: 0.52, fat: 0.34 };
    bmiNormalMin = 14.5;
    bmiNormalMax = 17.5;
    bmiOverweightMax = 19.0;
  } else if (age <= 6) {
    // 4-6 岁学龄前期
    stageLabel = '学龄前期';
    calFactor = gender === 'male' ? 0.62 : 0.72;
    waterFactor = 0.58;
    sodiumMg = Math.min(std.sodiumLimitMg, 1200);
    sleepRange = [10.0, 13.0];
    macro = { protein: 0.15, carbs: 0.53, fat: 0.32 };
    bmiNormalMin = 14.0;
    bmiNormalMax = 17.2;
    bmiOverweightMax = 18.8;
  } else if (age <= 10) {
    // 7-10 岁学龄儿童期
    stageLabel = '学龄儿童';
    calFactor = gender === 'male' ? 0.78 : 0.88;
    waterFactor = 0.72;
    sodiumMg = Math.min(std.sodiumLimitMg, 1500);
    sleepRange = [9.0, 12.0];
    macro = { protein: 0.16, carbs: 0.54, fat: 0.30 };
    bmiNormalMin = 14.5;
    bmiNormalMax = 19.4;
    bmiOverweightMax = 21.8;
  } else if (age <= 14) {
    // 11-14 岁青春早期（快速生长发育期）
    stageLabel = '青春早期';
    calFactor = gender === 'male' ? 0.96 : 1.02;
    waterFactor = 0.85;
    sodiumMg = Math.min(std.sodiumLimitMg, 1800);
    sleepRange = [8.5, 10.5];
    macro = { protein: 0.17, carbs: 0.54, fat: 0.29 };
    bmiNormalMin = 15.8;
    bmiNormalMax = 22.0;
    bmiOverweightMax = 24.8;
  } else if (isMinor) {
    // 15 岁至法定成年年龄前（如中/美/英/日 15-17 岁，韩国 15-18 岁）
    stageLabel = '青春后期';
    calFactor = gender === 'male' ? 1.08 : 1.05;
    waterFactor = 0.95;
    sodiumMg = Math.min(std.sodiumLimitMg, 2000);
    sleepRange = [8.0, 10.0];
    macro = {
      protein: Math.max(std.macroRatio.protein, 0.17),
      carbs: std.macroRatio.carbs,
      fat: Number((1 - Math.max(std.macroRatio.protein, 0.17) - std.macroRatio.carbs).toFixed(2)),
    };
    bmiNormalMin = 17.5;
    bmiNormalMax = Math.min(std.bmiNormalMax, 23.5);
    bmiOverweightMax = Math.min(std.bmiOverweightMax, 26.5);
  } else if (age <= 49) {
    stageLabel = '成年期';
  } else if (age <= 64) {
    stageLabel = '中壮年期';
    calFactor = countryCode === 'CN' ? 0.92 : 0.93;
    macro = {
      protein: Number((std.macroRatio.protein + 0.01).toFixed(2)),
      carbs: Number((std.macroRatio.carbs - 0.01).toFixed(2)),
      fat: std.macroRatio.fat,
    };
    // 日本 2025 版 DRIs 明确 50-64 岁目标 BMI 下限抬升至 20.0（预防低营养与衰弱）
    if (countryCode === 'JP') {
      bmiNormalMin = 20.0;
      bmiNormalMax = 24.9;
    }
  } else {
    // 65 岁及以上老年期（按各国官方最新老年标准精准分流，绝不跨国混用）
    stageLabel = '老年期';
    calFactor = countryCode === 'CN' ? 0.86 : 0.85;
    waterFactor = 0.92;
    sleepRange = [7.0, 8.0];
    macro = {
      protein: Number((std.macroRatio.protein + 0.03).toFixed(2)),
      carbs: Number((std.macroRatio.carbs - 0.02).toFixed(2)),
      fat: Number((std.macroRatio.fat - 0.01).toFixed(2)),
    };
    if (countryCode === 'CN') {
      // WS/T 801-2022《中国高龄老年人适宜体重与体重管理》：适宜 BMI 20.0-26.9
      bmiNormalMin = 20.0;
      bmiNormalMax = 26.9;
      bmiOverweightMax = 29.9;
    } else if (countryCode === 'JP') {
      // 日本 2025 版 DRIs：65 岁及以上目标 BMI 21.5-24.9
      bmiNormalMin = 21.5;
      bmiNormalMax = 24.9;
      bmiOverweightMax = 29.9;
    } else if (countryCode === 'KR') {
      // 韩国老年学会 / KSSO 临床防衰弱建议：20.0-24.9
      bmiNormalMin = 20.0;
      bmiNormalMax = 24.9;
      bmiOverweightMax = 27.9;
    } else {
      // 美/英 WHO/NHS/CDC 老年期临床防肌少保护区间 22.0-26.9（官方成人底线 18.5-24.9）
      bmiNormalMin = 22.0;
      bmiNormalMax = 26.9;
      bmiOverweightMax = 29.9;
    }
  }

  const calories = Math.round((baseCal * calFactor) / 10) * 10;
  const waterMl = Math.round((baseWater * waterFactor) / 50) * 50;

  return {
    isMinor,
    isSenior,
    legalAdultAge: std.legalAdultAge,
    stageLabel,
    guidelineTitle: isMinor
      ? std.minorGuidelineTitle
      : isSenior
        ? std.seniorGuidelineTitle
        : std.guidelineTitle,
    glycemicGuideline: isMinor
      ? std.minorGlycemicGuideline
      : isSenior
        ? std.seniorGlycemicGuideline
        : std.glycemicGuideline,
    bmiNormalMin,
    bmiNormalMax,
    bmiOverweightMax,
    targets: {
      calories,
      protein: Math.round((calories * macro.protein) / 4),
      carbs: Math.round((calories * macro.carbs) / 4),
      fat: Math.round((calories * macro.fat) / 9),
      waterMl,
      sodiumMg,
      sleepMinH: sleepRange[0],
      sleepMaxH: sleepRange[1],
    },
  };
}

export function getNationalDailyTargets(
  countryCode: CountryCode,
  gender: Gender,
  age = 25
): DailyTargets {
  return resolveCountryAgeStandard(countryCode, gender, age).targets;
}

export interface MealCarbBudget {
  meal: MealType;
  label: string;
  timeRange: string;
  recommendedG: number;
  maxSafeG: number;
  tip: string;
}

/**
 * 按所选国家标准、性别与年龄，计算一天中每个时间点/餐次的科学稳糖碳水配额（预防血糖过山车）
 */
export function getCountryMealCarbBudgets(
  countryCode: CountryCode,
  gender: Gender,
  age = 25
): MealCarbBudget[] {
  const std = getCountryStandard(countryCode);
  const ageStd = resolveCountryAgeStandard(countryCode, gender, age);
  const totalCarbs = ageStd.targets.carbs;

  return std.mealCarbRules.map((rule) => {
    const rawRec = Math.round(totalCarbs * rule.targetRatio);
    const rawMax = Math.round(totalCarbs * rule.maxRatio);
    // 幼儿/低龄儿童的零食与宵夜碳水上限随总碳水比例缩放，避免超出低龄段总配额
    const scaledHardCap = rule.hardCapG
      ? Math.max(6, Math.min(rule.hardCapG, Math.round(totalCarbs * 0.08)))
      : undefined;
    const maxSafeG = scaledHardCap ? Math.min(rawMax, scaledHardCap) : rawMax;
    const recommendedG = Math.min(rawRec, maxSafeG);
    return {
      meal: rule.meal,
      label: rule.label,
      timeRange: rule.timeRange,
      recommendedG,
      maxSafeG,
      tip: ageStd.isMinor ? rule.minorTip : rule.tip,
    };
  });
}

export function parseTimeStrToMinutes(timeStr?: string): number | null {
  if (!timeStr) return null;
  const m = /^(\d{1,2}):(\d{2})$/.exec(timeStr.trim());
  if (!m) return null;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  if (!Number.isFinite(hh) || !Number.isFinite(mm) || hh > 24 || mm >= 60) return null;
  return (hh % 24) * 60 + mm;
}

function formatMinutesAsHm(minutesOfDay: number): string {
  const norm = ((Math.round(minutesOfDay) % 1440) + 1440) % 1440;
  const hh = Math.floor(norm / 60);
  const mm = norm % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function shiftDateLocal(dateStr: string, deltaDays: number): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(dt.getUTCDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

export interface EffectiveSleepSchedule {
  wakeTimeStr?: string;
  bedTimeStr?: string;
  source: 'today' | 'recent' | 'none';
}

/**
 * 优先读取当日睡眠记录中的起床/入睡时间；若当日尚未记录，自动回退近 7 日平均作息时间（跨午夜安全平均）。
 */
export function resolveEffectiveSleepSchedule(
  selectedDate: string,
  bodyMetrics?: Record<string, DailyBodyMetric>
): EffectiveSleepSchedule {
  if (!bodyMetrics) return { source: 'none' };
  const today = bodyMetrics[selectedDate];
  const todayWake = parseTimeStrToMinutes(today?.sleepWakeTime);
  const todayBed = parseTimeStrToMinutes(today?.sleepBedTime);
  if (todayWake !== null && todayBed !== null) {
    return {
      wakeTimeStr: formatMinutesAsHm(todayWake),
      bedTimeStr: formatMinutesAsHm(todayBed),
      source: 'today',
    };
  }

  const recentWakes: number[] = [];
  const recentBeds: number[] = [];
  for (let offset = 1; offset <= 7; offset++) {
    const m = bodyMetrics[shiftDateLocal(selectedDate, -offset)];
    if (!m) continue;
    const w = parseTimeStrToMinutes(m.sleepWakeTime);
    if (w !== null) recentWakes.push(w < 180 ? w + 1440 : w);
    const b = parseTimeStrToMinutes(m.sleepBedTime);
    if (b !== null) recentBeds.push(b < 720 ? b + 1440 : b);
  }

  const wakeMin =
    todayWake !== null
      ? todayWake
      : recentWakes.length > 0
        ? Math.round(recentWakes.reduce((a, b) => a + b, 0) / recentWakes.length) % 1440
        : null;
  const bedMin =
    todayBed !== null
      ? todayBed
      : recentBeds.length > 0
        ? Math.round(recentBeds.reduce((a, b) => a + b, 0) / recentBeds.length) % 1440
        : null;

  if (wakeMin === null && bedMin === null) {
    return { source: 'none' };
  }
  return {
    wakeTimeStr: wakeMin !== null ? formatMinutesAsHm(wakeMin) : undefined,
    bedTimeStr: bedMin !== null ? formatMinutesAsHm(bedMin) : undefined,
    source: todayWake !== null || todayBed !== null ? 'today' : 'recent',
  };
}

export interface SmartMealResolveContext {
  countryCode?: CountryCode;
  timeStr?: string;
  minutesOfDay?: number;
  dayFoods?: Array<Pick<FoodLogEntry, 'mealType' | 'time' | 'isSnack'>>;
  isSnackFood?: boolean;
  wakeTimeStr?: string;
  bedTimeStr?: string;
}

export interface SmartMealClassification {
  mealType: MealType;
  label: string;
  subLabel?: string;
}

function forwardMinutesDiff(fromMin: number, toMin: number): number {
  return (((toMin - fromMin) % 1440) + 1440) % 1440;
}

/**
 * 口径 A（生理首餐 + 自然节律混合制）智能餐次判定：
 * 1. 若已知起床时间且当日尚无早餐记录，醒后 3 小时内（且早于晚餐起点）的首餐锚定为「早餐」（10:30/11:00 后标注「早午餐」）；
 * 2. 深夜/凌晨或进入宵夜时段且已吃晚餐/超出进食窗/临睡前，归属「宵夜」；
 * 3. 两餐之间空档：对应正餐未吃且非纯零食则顺延归入该正餐（晚早餐/早午餐/晚午餐/晚晚餐），已吃正餐或吃零食则归入「加餐」（上午加餐/下午加餐/晚间加餐）。
 */
export function resolveSmartMealClassification(
  ctx: SmartMealResolveContext
): SmartMealClassification {
  const std = getCountryStandard(ctx.countryCode);
  const breakfast = std.meals.find((m) => m.meal === 'breakfast') ?? std.meals[0];
  const lunch = std.meals.find((m) => m.meal === 'lunch') ?? std.meals[1];
  const dinner = std.meals.find((m) => m.meal === 'dinner') ?? std.meals[2];
  const lateNight = std.meals.find((m) => m.meal === 'late_night') ?? std.meals[3];

  const parsedMin =
    typeof ctx.minutesOfDay === 'number' && Number.isFinite(ctx.minutesOfDay)
      ? Math.floor(ctx.minutesOfDay)
      : parseTimeStrToMinutes(ctx.timeStr);
  const norm = (((parsedMin ?? 720) % 1440) + 1440) % 1440;

  const foods = ctx.dayFoods ?? [];
  const hasBreakfast = foods.some((f) => f.mealType === 'breakfast');
  const hasLunch = foods.some((f) => f.mealType === 'lunch');
  const hasDinner = foods.some((f) => f.mealType === 'dinner');
  const isSnackFood = Boolean(ctx.isSnackFood);

  const breakfastMins = foods
    .filter((f) => f.mealType === 'breakfast')
    .map((f) => parseTimeStrToMinutes(f.time))
    .filter((v): v is number => v !== null);
  const firstBreakfastMin = breakfastMins.length > 0 ? Math.min(...breakfastMins) : null;

  const wakeMin = parseTimeStrToMinutes(ctx.wakeTimeStr);
  const bedMin = parseTimeStrToMinutes(ctx.bedTimeStr);
  const brunchCutoffMin = lunch.startMin - 60; // CN 10:30, JP/KR/US/GB 11:00
  const preSleepFastMin = std.mealRhythm.preSleepFastH * 60;
  const maxWindowMin = std.mealRhythm.eatingWindowMaxH * 60;

  // 1. 生理首餐锚定：起床后 3 小时内且在晚餐起点前、尚无早餐记录 -> 早餐（晚于早午餐线标“早午餐”）
  if (!hasBreakfast && wakeMin !== null && norm >= 240 && norm < dinner.startMin) {
    const sinceWake = forwardMinutesDiff(wakeMin, norm);
    if (sinceWake <= 180) {
      return {
        mealType: 'breakfast',
        label: MEAL_DISPLAY_LABELS.breakfast,
        subLabel: norm >= brunchCutoffMin ? '早午餐' : undefined,
      };
    }
  }

  // 2. 自然深夜 / 凌晨宵夜闸门（00:00..早餐起点前 或 22:30+）
  if (norm < breakfast.startMin || norm >= 1350) {
    return { mealType: 'late_night', label: MEAL_DISPLAY_LABELS.late_night };
  }

  // 2b. 常规晚间宵夜时段（如中国 21:00-22:29）
  if (norm >= lateNight.startMin) {
    const exceededEatingWindow =
      firstBreakfastMin !== null && forwardMinutesDiff(firstBreakfastMin, norm) > maxWindowMin;
    const hasEnoughPreSleep =
      bedMin !== null && forwardMinutesDiff(norm, bedMin) >= preSleepFastMin;
    if (!hasDinner && !isSnackFood && hasEnoughPreSleep && !exceededEatingWindow) {
      return {
        mealType: 'dinner',
        label: MEAL_DISPLAY_LABELS.dinner,
        subLabel: '晚晚餐',
      };
    }
    return { mealType: 'late_night', label: MEAL_DISPLAY_LABELS.late_night };
  }

  // 3. 三个核心正餐窗口内
  if (norm >= breakfast.startMin && norm <= breakfast.endMin) {
    return { mealType: 'breakfast', label: MEAL_DISPLAY_LABELS.breakfast };
  }
  if (norm >= lunch.startMin && norm <= lunch.endMin) {
    return { mealType: 'lunch', label: MEAL_DISPLAY_LABELS.lunch };
  }
  if (norm >= dinner.startMin && norm <= dinner.endMin) {
    return { mealType: 'dinner', label: MEAL_DISPLAY_LABELS.dinner };
  }

  // 4. 两餐之间空档智能分流
  // 4a. 早午之间
  if (norm > breakfast.endMin && norm < lunch.startMin) {
    if (!hasBreakfast && !isSnackFood) {
      return {
        mealType: 'breakfast',
        label: MEAL_DISPLAY_LABELS.breakfast,
        subLabel: norm >= brunchCutoffMin ? '早午餐' : '晚早餐',
      };
    }
    return {
      mealType: 'snack',
      label: MEAL_DISPLAY_LABELS.snack,
      subLabel: '上午加餐',
    };
  }

  // 4b. 午晚之间
  if (norm > lunch.endMin && norm < dinner.startMin) {
    const brunchJustFinished =
      firstBreakfastMin !== null &&
      firstBreakfastMin >= brunchCutoffMin &&
      forwardMinutesDiff(firstBreakfastMin, norm) < 240;
    if (!hasLunch && !isSnackFood && !brunchJustFinished) {
      return {
        mealType: 'lunch',
        label: MEAL_DISPLAY_LABELS.lunch,
        subLabel: '晚午餐',
      };
    }
    return {
      mealType: 'snack',
      label: MEAL_DISPLAY_LABELS.snack,
      subLabel: '下午加餐',
    };
  }

  // 4c. 晚宵之间（dinner.endMin < norm < lateNight.startMin）
  if (!hasDinner && !isSnackFood) {
    return {
      mealType: 'dinner',
      label: MEAL_DISPLAY_LABELS.dinner,
      subLabel: '晚晚餐',
    };
  }
  if (bedMin !== null && forwardMinutesDiff(norm, bedMin) < preSleepFastMin) {
    return { mealType: 'late_night', label: MEAL_DISPLAY_LABELS.late_night };
  }
  return {
    mealType: 'snack',
    label: MEAL_DISPLAY_LABELS.snack,
    subLabel: '晚间加餐',
  };
}

/**
 * 为已记录的单条饮食计算简洁情境细分标签（如：上午加餐 / 下午加餐 / 晚间加餐 / 早午餐 / 晚晚餐）。
 */
export function getMealEntryContextTag(
  countryCode: CountryCode | undefined,
  mealType: MealType,
  timeStr?: string
): string | undefined {
  const norm = parseTimeStrToMinutes(timeStr);
  if (norm === null) return undefined;
  const std = getCountryStandard(countryCode);
  const lunch = std.meals.find((m) => m.meal === 'lunch') ?? std.meals[1];
  const dinner = std.meals.find((m) => m.meal === 'dinner') ?? std.meals[2];

  if (mealType === 'snack') {
    if (norm < lunch.startMin) return '上午加餐';
    if (norm < dinner.startMin) return '下午加餐';
    return '晚间加餐';
  }
  if (mealType === 'breakfast' && norm >= lunch.startMin - 60) {
    return '早午餐';
  }
  if (mealType === 'dinner' && norm > dinner.endMin) {
    return '晚晚餐';
  }
  return undefined;
}

/**
 * 判断当日早餐是否属于晚起「早午餐」（已覆盖午间进食窗口，避免重复提示补记午餐）。
 */
export function isBreakfastBrunchCoveringLunch(
  countryCode: CountryCode | undefined,
  dayFoods: Array<Pick<FoodLogEntry, 'mealType' | 'time'>>
): boolean {
  const std = getCountryStandard(countryCode);
  const lunch = std.meals.find((m) => m.meal === 'lunch') ?? std.meals[1];
  const brunchCutoff = lunch.startMin - 60;
  return dayFoods.some((f) => {
    if (f.mealType !== 'breakfast') return false;
    const m = parseTimeStrToMinutes(f.time);
    return m !== null && m >= brunchCutoff;
  });
}

/**
 * 按所在国家标准用餐起点判定任意时刻所属餐点（无当日上下文的纯时间回退函数）：
 * - 两餐之间回退上一餐点；宵夜起点至次日早餐起点前归属「宵夜」。
 */
export function resolveMealTypeForMinutes(
  countryCode: CountryCode | undefined,
  minutesOfDay: number
): Exclude<MealType, 'snack'> {
  const std = getCountryStandard(countryCode);
  const norm = ((Math.floor(minutesOfDay) % 1440) + 1440) % 1440;
  const breakfast = std.meals.find((m) => m.meal === 'breakfast') ?? std.meals[0];
  const lunch = std.meals.find((m) => m.meal === 'lunch') ?? std.meals[1];
  const dinner = std.meals.find((m) => m.meal === 'dinner') ?? std.meals[2];
  const lateNight = std.meals.find((m) => m.meal === 'late_night') ?? std.meals[3];

  if (norm < breakfast.startMin || norm >= lateNight.startMin) {
    return 'late_night';
  }
  if (norm < lunch.startMin) {
    return 'breakfast';
  }
  if (norm < dinner.startMin) {
    return 'lunch';
  }
  return 'dinner';
}

export function resolveMealTypeForTimeStr(
  countryCode: CountryCode | undefined,
  timeStr: string
): Exclude<MealType, 'snack'> {
  const mins = parseTimeStrToMinutes(timeStr);
  if (mins === null) return 'lunch';
  return resolveMealTypeForMinutes(countryCode, mins);
}

export interface CountryClockInfo {
  dateStr: string;
  timeStr: string;
  timeWithSecondsStr: string;
  minutesOfDay: number;
  activeMealWindow: MealWindow | null;
  passedCoreMeals: MealWindow[];
  recommendedMealType: MealType;
}

export function getCountryClockInfo(countryCode?: CountryCode, now = new Date()): CountryClockInfo {
  const std = getCountryStandard(countryCode);
  let y = now.getFullYear();
  let m = now.getMonth() + 1;
  let d = now.getDate();
  let hh = now.getHours();
  let mm = now.getMinutes();
  let ss = now.getSeconds();

  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: std.timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(now);

    const getNum = (type: string, fallback: number) => {
      const found = parts.find((p) => p.type === type)?.value;
      const num = Number(found);
      return Number.isFinite(num) ? num : fallback;
    };

    y = getNum('year', y);
    m = getNum('month', m);
    d = getNum('day', d);
    hh = getNum('hour', hh) % 24;
    mm = getNum('minute', mm);
    ss = getNum('second', ss);
  } catch {
    // fallback
  }

  const dateStr = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const timeStr = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  const timeWithSecondsStr = `${timeStr}:${String(ss).padStart(2, '0')}`;
  const minutesOfDay = hh * 60 + mm;

  const activeMealWindow =
    std.meals.find((w) => minutesOfDay >= w.startMin && minutesOfDay <= w.endMin) ?? null;

  const coreMeals = std.meals.filter((w) => w.meal !== 'late_night');
  const passedCoreMeals = coreMeals.filter((w) => minutesOfDay > w.endMin);

  const recommendedMealType: MealType = resolveMealTypeForMinutes(countryCode, minutesOfDay);

  return {
    dateStr,
    timeStr,
    timeWithSecondsStr,
    minutesOfDay,
    activeMealWindow,
    passedCoreMeals,
    recommendedMealType,
  };
}
