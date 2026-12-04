export type Gender = 'male' | 'female';

export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'late_night' | 'snack';

export type CountryCode = 'CN' | 'US' | 'GB' | 'JP' | 'KR';

export type FoodCategory =
  | '主食'
  | '蛋白质'
  | '蔬果'
  | '饮品'
  | '包装零食'
  | '国际餐食'
  | '快餐外食';

export type FoodLibraryCategory =
  | '主食'
  | '海鲜'
  | '蔬菜'
  | '肉禽'
  | '汤羹'
  | '乳品'
  | '豆蛋'
  | '水果'
  | '零食'
  | '饮料';

export type LayoutId =
  | 'aura_ring'
  | 'sand_bento'
  | 'side_rail'
  | 'top_deck'
  | 'mocha_ledger'
  | 'carbon_focus'
  | 'horizon_split'
  | 'card_stack'
  | 'zen_list';

export type ColorThemeId =
  | 'pure_alabaster'
  | 'warm_sand'
  | 'morning_mist'
  | 'oat_latte'
  | 'sakura_paper'
  | 'celadon_jade'
  | 'lavender_silk'
  | 'washi_ivory'
  | 'apple_graphite'
  | 'midnight_ink'
  | 'velvet_espresso'
  | 'slate_aurora';

export type FontStyleId =
  | 'system'
  | 'clean_sans'
  | 'song_serif'
  | 'kai_book'
  | 'rounded_soft'
  | 'tech_mono';

export interface NutritionPer100g {
  kcal: number;
  kj?: number;
  protein: number;
  carbs: number;
  fat: number;
  fiber?: number;
  sodiumMg?: number;
}

export type GlycemicLevel = 'low' | 'medium' | 'high';

export interface FoodFlavorVariant {
  id: string;
  name: string;
  per100g: NutritionPer100g;
  defaultServingG?: number;
  intlHealthyServingG?: number;
  giLevel?: GlycemicLevel;
}

export interface FoodItem {
  id: string;
  name: string;
  brand?: string;
  origin?: string;
  category: FoodCategory;
  /** 食品库精细分类（主食/海鲜/蔬菜/肉禽/汤羹/乳品/豆蛋/水果/零食/饮料） */
  libraryCategory?: FoodLibraryCategory;
  /**
   * 严格分库：该食物所属的餐次范围（零食与正餐/宵夜彻底隔离）
   */
  mealScopes: MealType[];
  /**
   * 若为该餐次搜索页默认展示的 8 个常见食物，标记对应餐次
   */
  featuredFor?: MealType[];
  per100g: NutritionPer100g;
  defaultServingG: number;
  /**
   * 国际标准健康单次参考食用量 (g)，依据 WHO / FAO / 各国膳食指南标准份量
   */
  intlHealthyServingG?: number;
  servingHint?: string;
  isSnack?: boolean;
  giLevel?: GlycemicLevel;
  /**
   * 多口味变体（如可口可乐经典/无糖/香草/樱桃，乐事原味/黄瓜/青柠/烧烤等）
   */
  flavors?: FoodFlavorVariant[];
  aliases?: string[];
}

export interface FoodLogEntry {
  id: string;
  date: string;
  time: string;
  mealType: MealType;
  name: string;
  brand?: string;
  grams: number;
  per100g: NutritionPer100g;
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  sodiumMg?: number;
  source:
    | 'manual'
    | 'template'
    | 'label_scan'
    | 'snack_photo'
    | 'food_photo'
    | 'quick_text'
    | 'global_search';
}

export interface MealTemplateItem {
  name: string;
  brand?: string;
  grams: number;
  per100g: NutritionPer100g;
}

export interface MealTemplate {
  id: string;
  name: string;
  defaultMealType: MealType;
  items: MealTemplateItem[];
}

export type ExerciseType = 'strength' | 'cardio';

export interface StrengthSet {
  weightKg: number;
  reps: number;
}

export interface ExerciseLogEntry {
  id: string;
  date: string;
  time: string;
  type: ExerciseType;
  name: string;
  durationMin: number;
  caloriesBurned: number;
  distanceKm?: number;
  sets?: StrengthSet[];
}

export type MoodTag = '极佳' | '平稳' | '疲惫' | '熬夜' | '聚餐' | '高强度';

export type SleepQuality = '优' | '良' | '一般' | '较差';

export type StoolForm = 'hard_lumps' | 'ideal_smooth' | 'soft_mushy' | 'watery';

export type StoolColor = 'normal_brown' | 'greenish' | 'pale_clay' | 'dark_tarry' | 'reddish';

export type BowelFeeling = 'comfortable' | 'bloated' | 'cramping' | 'straining' | 'urgent';

export interface BowelMovementEntry {
  id: string;
  time: string;
  form: StoolForm;
  color: StoolColor;
  feeling?: BowelFeeling;
}

export interface DailyBodyMetric {
  date: string;
  weightKg?: number;
  bodyFatPct?: number;
  waistCm?: number;
  sleepBedTime?: string;
  sleepWakeTime?: string;
  sleepHours?: number;
  sleepQuality?: SleepQuality;
  sleepAwakenings?: number;
  waterMl: number;
  /** 当日有效展示步数（按最大值/覆盖策略由实时计步与微信步数汇总得出） */
  steps?: number;
  /** 传感器实时计步当日累计 */
  sensorSteps?: number;
  /** 微信授权获取的当日步数 */
  wechatSteps?: number;
  stepsSource?: 'sensor' | 'wechat' | 'manual';
  stepsSyncedAt?: string;
  /** 如厕节律：当日排尿次数与排便详情 */
  urinationCount?: number;
  bowelLogs?: BowelMovementEntry[];
  moodTag?: MoodTag;
}

export type VisionProviderType = 'openai_compatible' | 'gemini' | 'anthropic';

export interface VisionModelItem {
  id: string;
  name: string;
  provider: VisionProviderType;
  endpoint: string;
  model: string;
  apiKey: string;
  /** 是否具备多模态视觉识图能力（保存/校验时自动判定；false 时允许正常用于文本 AI 功能，但在识图时引导更换） */
  supportsVision?: boolean;
}

export interface VisionApiSettings {
  activeModelId: string;
  models: VisionModelItem[];
  enableOpenFoodFacts: boolean;
}

export interface DailyTargets {
  calories: number;
  protein: number;
  carbs: number;
  fat: number;
  waterMl: number;
  sodiumMg: number;
  sleepMinH: number;
  sleepMaxH: number;
}

export interface HealthGoals {
  targetWeightKg?: number;
  targetBodyFatPct?: number;
  targetWaistCm?: number;
  targetCalories?: number;
  targetWaterMl?: number;
  targetSleepHours?: number;
  targetSteps?: number;
}

export interface UserProfile {
  name: string;
  countryCode: CountryCode;
  customWaterCupMl: number;
  gender: Gender;
  /** 可选年龄；清空出生日期时同步清空，未设置出生日期时可独立填写或修改 */
  age?: number;
  /** 可选出生日期 YYYY-MM-DD；设置后每年到达生日自动更新年龄 */
  birthDate?: string;
  heightCm: number;
  weightKg: number;
  bodyFatPct?: number;
  waistCm?: number;
  healthGoals?: HealthGoals;
  visionSettings: VisionApiSettings;
  /** 步数来源融合策略：max=实时计步与微信步数取最大值，replace=仅使用微信步数（隐藏并停用实时计步） */
  stepMergeMode?: 'max' | 'replace';
  /** 是否已完成微信运动步数授权 */
  wechatAuthorized?: boolean;
  /** 可选：自托管或小程序 WebView 微信运动 OAuth 授权回调接口 URL */
  wechatAuthUrl?: string;
  layoutId: LayoutId;
  colorThemeId: ColorThemeId;
  fontStyleId: FontStyleId;
}

export type PhotoScanMode = 'auto' | 'nutrition_label' | 'packaged_snack' | 'fresh_food';

export interface ServingRecommendation {
  recommendedGrams: number; // 综合推荐食用量 (g)
  dailyBudgetGrams: number; // 当日余量可食用量 (g)
  intlStandardGrams: number; // 国际标准健康食用量 (g)
  slotCarbCapGrams?: number; // 本时段稳糖碳水限制下的最大克重 (g)
  reason: string;
}

export interface PhotoRecognitionResult {
  detectedKind: 'nutrition_label' | 'packaged_snack' | 'fresh_food';
  name: string;
  brand?: string;
  per100g: NutritionPer100g;
  estimatedGrams: number;
  sourceLabel: string;
  lookupUsed: boolean;
  confidence: 'high' | 'medium';
}

export interface WaterPhotoResult {
  containerName: string;
  estimatedMl: number;
  note?: string;
  isDemo?: boolean;
}

export interface AppState {
  version: number;
  profile: UserProfile;
  foodLogs: FoodLogEntry[];
  exerciseLogs: ExerciseLogEntry[];
  bodyMetrics: Record<string, DailyBodyMetric>;
  mealTemplates: MealTemplate[];
  customFoods: FoodItem[];
}
