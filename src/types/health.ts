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

export type BrandEntityKind = 'store' | 'brand';

/** 食品库一级 3 大分组（门店精选 / 品牌好物 / 常规食品） */
export type FoodLibrarySection = '门店精选' | '品牌好物' | '常规食品';

/** 商品与食材 13 项细化品类（不含快餐） */
export type FoodSubCategory =
  | '主食'
  | '菜肴'
  | '汤羹'
  | '蔬菜'
  | '水果'
  | '肉禽'
  | '海鲜'
  | '蛋豆'
  | '乳品'
  | '饮料'
  | '零食'
  | '冰品'
  | '调味';

export type FoodDataSource = '官方成分表' | '食物成分表' | '条码库' | '估算参考';

export type FoodLibraryCategory =
  | '主食菜肴'
  | '肉蛋蔬果'
  | '快餐速食'
  | '乳品饮品'
  | '零食冰品';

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
  saturatedFat?: number;
  transFat?: number;
  sugar?: number;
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
  /** 显式归属的实体类型（门店精选 store / 品牌好物 brand），支持 AI 或用户新增任意门店/品牌 */
  brandKind?: BrandEntityKind;
  origin?: string;
  category: FoodCategory;
  /** 13 项细化品类（主食/菜肴/汤羹/蔬菜/水果/肉禽/海鲜/蛋豆/乳品/饮料/零食/冰品/调味） */
  subCategory?: FoodSubCategory;
  /** 食品库旧版 5 大综合分类（兼容历史数据） */
  libraryCategory?: FoodLibraryCategory;
  /** 营养数据来源标识 */
  dataSource?: FoodDataSource;
  /** 宏量热值交叉校验存在明显偏差时标记待复核 */
  energyWarning?: boolean;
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
  /** 包装食品条形码（用于 0 Token 本地与 Open Food Facts 直查） */
  barcode?: string;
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
  /** 标记该条饮食记录是否属于零食（可在早/午/晚/宵夜中记录并带零食标记） */
  isSnack?: boolean;
  /** 关联的 24 小时拍照识别照片记录 ID（IndexedDB 存储） */
  photoId?: string;
  source:
    | 'manual'
    | 'template'
    | 'label_scan'
    | 'snack_photo'
    | 'food_photo'
    | 'quick_text'
    | 'global_search'
    | 'hydration';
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

export type NapKind = 'noon_nap' | 'sporadic_nap';

export interface NapLogEntry {
  id: string;
  /** 小睡开始时间 HH:mm */
  startTime: string;
  /** 小睡醒来时间 HH:mm */
  endTime: string;
  /** 时长（分钟，单次未超过 3 小时即 1-180 分钟归入零星小睡） */
  durationMin: number;
  /** 午睡（11:00-14:30）或零星小睡 */
  kind?: NapKind;
  quality?: SleepQuality;
}

export interface PendingSleepSession {
  /** 入睡时的当地日期 YYYY-MM-DD */
  bedDate: string;
  /** 入睡时刻 HH:mm */
  bedTime: string;
  /** 发起快捷记录时的类型（主睡眠或午睡/小睡）；结算时未超过 3 小时均自动归入零星小睡 */
  kind?: 'main' | 'nap';
  /** 记录时间戳（毫秒） */
  recordedAtMs?: number;
}

export type BristolType = 1 | 2 | 3 | 4 | 5 | 6 | 7;

export type StoolForm = 'hard_lumps' | 'ideal_smooth' | 'soft_mushy' | 'watery';

export type StoolColor =
  | 'normal_brown'
  | 'dark_brown'
  | 'greenish'
  | 'pale_clay'
  | 'dark_tarry'
  | 'reddish';

export type BowelFeeling = 'comfortable' | 'bloated' | 'cramping' | 'straining' | 'urgent';

export type UrineColorLevel = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;

export type UrineSymptom = 'foamy' | 'dysuria' | 'hematuria';

export interface UrineLogEntry {
  id: string;
  /** 记录时间 HH:mm */
  time: string;
  colorLevel: UrineColorLevel;
  symptoms?: UrineSymptom[];
}

export interface BowelMovementEntry {
  id: string;
  time: string;
  form: StoolForm;
  /** 布里斯托大便分类法 1-7 型（兼容旧 4 档记录自动映射） */
  bristolType?: BristolType;
  color: StoolColor;
  feeling?: BowelFeeling;
}

export interface WaterCupPreset {
  id: string;
  name: string;
  capacityMl: number;
}

export type WaterLogSource = 'cup' | 'half_cup' | 'custom' | 'photo' | 'quick';

export type WaterDrinkCategory =
  | 'plain_water'
  | 'tea'
  | 'coffee'
  | 'dairy_plant'
  | 'juice'
  | 'soda_sports'
  | 'alcohol_other';

export type WaterTemperature = 'iced' | 'cold' | 'room' | 'warm' | 'hot';

export interface WaterLogEntry {
  id: string;
  /** 记录时间 HH:mm */
  time: string;
  /** 本次饮水量 (ml) */
  ml: number;
  /** 水杯或容器名称 */
  cupName?: string;
  /** 记录方式 */
  source?: WaterLogSource;
  /** 饮水类别 */
  drinkCategory?: WaterDrinkCategory;
  /** 饮品名称 */
  drinkName?: string;
  /** 饮品品牌 */
  drinkBrand?: string;
  /** 关联食品库饮品 ID */
  drinkFoodId?: string;
  /** 水温（缺省默认 room 室温） */
  temperature?: WaterTemperature;
  /** 本次饮品热量 (kcal) */
  calories?: number;
  protein?: number;
  carbs?: number;
  fat?: number;
  sugar?: number;
  sodiumMg?: number;
  /** 同步写入的饮食记录 ID（用于撤销/删除联动清理） */
  linkedFoodLogId?: string;
}

export type ScaleMeasurementSource = 'ble_scale' | 'manual';
export type BleScaleProtocolId =
  | 'auto'
  | 'afu_boohee_b1'
  | 'afu_welland'
  | 'chipsea_ca'
  | 'xiaomi_mi'
  | 'gatt_standard';

export interface PendingScaleReading {
  id: string;
  date: string;
  time: string;
  recordedAtMs: number;
  weightKg: number;
  impedanceOhm?: number;
  bodyFatPct?: number;
  deviceName?: string;
}

export interface ScaleMeasurementEntry {
  id: string;
  time: string;
  recordedAtMs: number;
  weightKg: number;
  bodyFatPct?: number;
  bmi?: number;
  impedanceOhm?: number;
  musclePct?: number;
  waterPct?: number;
  visceralFat?: number;
  deviceName?: string;
  source: ScaleMeasurementSource;
}

export interface BleScaleSettings {
  pairedDeviceId?: string;
  pairedDeviceName?: string;
  pairedDeviceBrand?: string;
  protocolId?: BleScaleProtocolId;
}

export type LocationAccuracyLevel = 'precise' | 'approximate' | 'unknown';
export type LocationPermissionState = 'granted' | 'denied' | 'prompt';

export interface StepLocationSettings {
  enabled: boolean;
  calibratedStrideM?: number;
  calibrationSamples?: number;
  lastCalibratedAtMs?: number;
}

export interface DailyBodyMetric {
  date: string;
  weightKg?: number;
  bodyFatPct?: number;
  waistCm?: number;
  /** 当日上秤/手动体重测量明细（支持单条删除与回退） */
  scaleLogs?: ScaleMeasurementEntry[];
  sleepBedTime?: string;
  sleepWakeTime?: string;
  sleepHours?: number;
  sleepQuality?: SleepQuality;
  sleepAwakenings?: number;
  /** 当日午睡与零星小睡记录（单次未超过 3 小时均统计于此） */
  napLogs?: NapLogEntry[];
  waterMl: number;
  /** 当日带时间戳的饮水明细 */
  waterLogs?: WaterLogEntry[];
  /** 当日有效展示步数（实时计步 / 原生硬件计步累计） */
  steps?: number;
  /** 传感器实时计步当日累计 */
  sensorSteps?: number;
  stepsSource?: 'sensor' | 'manual';
  stepsSyncedAt?: string;
  /** 如厕节律：当日排尿明细与兼容汇总字段、排便详情 */
  urineLogs?: UrineLogEntry[];
  urinationCount?: number;
  urineColorLevel?: UrineColorLevel;
  urineSymptoms?: UrineSymptom[];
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
  /** 今日页饮水卡片 +/- 独立快捷步进值（默认 250ml，范围 10-2000ml，不受单次记录滚轮覆盖） */
  quickWaterStepMl?: number;
  /** 常用水杯库（供饮水快捷记录与拍水杯液面比例估量） */
  waterCups?: WaterCupPreset[];
  activeWaterCupId?: string;
  gender: Gender;
  /** 可选年龄；清空出生日期时同步清空，未设置出生日期时可独立填写或修改 */
  age?: number;
  /** 可选出生日期 YYYY-MM-DD；设置后每年到达生日自动更新年龄 */
  birthDate?: string;
  heightCm?: number;
  weightKg?: number;
  bodyFatPct?: number;
  waistCm?: number;
  healthGoals?: HealthGoals;
  bleScaleSettings?: BleScaleSettings;
  stepLocationSettings?: StepLocationSettings;
  visionSettings: VisionApiSettings;
  layoutId: LayoutId;
  colorThemeId: ColorThemeId;
  fontStyleId: FontStyleId;
}

export type PhotoScanMode = 'auto' | 'nutrition_label' | 'packaged_snack' | 'fresh_food';

export interface FoodPhotoRecordMeta {
  id: string;
  createdAtMs: number;
  expiresAtMs: number;
  date: string;
  time: string;
  mealType: MealType;
  scanMode: PhotoScanMode;
  foodLogId?: string;
  recognizedName?: string;
  calories?: number;
  grams?: number;
  recognitionResult?: PhotoRecognitionResult;
}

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
  fillRatio?: number;
  cupCapacityMl?: number;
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
  /** 食品库收藏的单品 ID（内置与自定义食品通用） */
  favoriteFoodIds?: string[];
  /** 食品库收藏的门店/品牌名称（门店精选与品牌好物通用） */
  favoriteBrands?: string[];
  /** 已记录入睡、待记录起床的进行中睡眠会话 */
  pendingSleep?: PendingSleepSession | null;
  /** 蓝牙体脂秤待分配的测量记录 */
  pendingScaleReadings?: PendingScaleReading[];
}
