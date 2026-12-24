import type {
  BrandEntityKind,
  FoodFlavorVariant,
  FoodItem,
  FoodLibraryCategory,
  FoodLibrarySection,
  FoodLogEntry,
  FoodSubCategory,
  GlycemicLevel,
  MealTemplate,
  MealType,
  NutritionPer100g,
} from '../types/health';

export type { BrandEntityKind, FoodLibrarySection, FoodSubCategory };
import { BRAND_PRODUCTS_CATALOG } from './brandProductsCatalog';
import { BRAND_PRODUCTS_EXTRA } from './brandProductsExtra';
import { CATALOG_CN_DEEP_10K } from './catalogCnDeep10k';
import { CATALOG_DRINKS_DAIRY_2000 } from './catalogDrinksDairy2000';
import { CATALOG_EXPANSION_2000B } from './catalogExpansion2000b';
import { CATALOG_NATURAL_FOODS_2000 } from './catalogNaturalFoods2000';
import { CATALOG_STORES_2000 } from './catalogStores2000';
import { CATALOG_WATERS_BEVERAGES } from './catalogWatersBeverages';
import { GLOBAL_MEALS_EXTRA } from './globalMealsCatalog';
import { SNACK_CATALOG } from './snackCatalog';
import { WORLD_FOODS_EXPANDED } from './worldFoodsExpanded';
import { normalizeFuzzyPinyin, toPinyinInfo } from './pinyinDict';

/**
 * 分餐次隔离的全球食品库：
 * - 早餐 / 午餐 / 晚餐 / 宵夜 / 零食各自独立作用域 (mealScopes)
 * - 零食与含糖饮料严格仅归属 snack，绝不会出现在早餐/午餐/晚餐/宵夜搜索中
 * - 每个餐次均精选 8 个常见推荐食物 (featuredFor)
 * - 每种食物内置国际标准健康参考食用量 (intlHealthyServingG)
 */
export const BUILTIN_FOOD_DB: FoodItem[] = [
  // ================= 早餐核心 8 项 + 扩展 =================
  {
    id: 'egg-boiled',
    name: '水煮鸡蛋',
    origin: '全球',
    category: '蛋白质',
    mealScopes: ['breakfast', 'lunch', 'dinner', 'late_night'],
    featuredFor: ['breakfast', 'late_night'],
    per100g: { kcal: 144, kj: 602, protein: 13.3, carbs: 2.8, fat: 8.8, sodiumMg: 131 },
    defaultServingG: 50,
    intlHealthyServingG: 100, // 1-2个鸡蛋
    servingHint: '1个约50g',
    aliases: ['egg', 'boiled egg', '鸡蛋', '煮蛋', '玉子', '계란'],
  },
  {
    id: 'milk-pure',
    name: '全脂纯牛奶',
    origin: '全球',
    category: '饮品',
    mealScopes: ['breakfast', 'late_night'],
    featuredFor: ['breakfast'],
    per100g: { kcal: 64, kj: 268, protein: 3.2, carbs: 4.8, fat: 3.6, sodiumMg: 55 },
    defaultServingG: 250,
    intlHealthyServingG: 250,
    servingHint: '1盒250ml',
    aliases: ['milk', 'whole milk', '牛奶', '牛乳', '우유'],
  },
  {
    id: 'whole-wheat-toast',
    name: '全麦吐司面包',
    origin: '全球',
    category: '主食',
    mealScopes: ['breakfast', 'lunch'],
    featuredFor: ['breakfast'],
    per100g: { kcal: 246, kj: 1029, protein: 11.2, carbs: 43.5, fat: 2.8, fiber: 6.5, sodiumMg: 360 },
    defaultServingG: 70,
    intlHealthyServingG: 70, // 2片标准全麦份
    servingHint: '2片70g',
    aliases: ['whole wheat bread', 'toast', 'bread', '吐司', '全麦面包', '食パン', '통밀빵'],
  },
  {
    id: 'oats',
    name: '纯燕麦片（干）',
    origin: '全球',
    category: '主食',
    mealScopes: ['breakfast'],
    featuredFor: ['breakfast'],
    per100g: { kcal: 377, kj: 1577, protein: 13.5, carbs: 66.0, fat: 6.7, fiber: 10.1, sodiumMg: 8 },
    defaultServingG: 40,
    intlHealthyServingG: 40,
    servingHint: '1份40g',
    aliases: ['oats', 'oatmeal', '燕麦', 'オートミール', '오트밀'],
  },
  {
    id: 'soy-milk-unsweet',
    name: '无糖豆浆',
    origin: '中国',
    category: '饮品',
    mealScopes: ['breakfast', 'late_night'],
    featuredFor: ['breakfast'],
    per100g: { kcal: 31, kj: 130, protein: 3.0, carbs: 1.2, fat: 1.6, sodiumMg: 15 },
    defaultServingG: 300,
    intlHealthyServingG: 300,
    servingHint: '1杯300ml',
    aliases: ['soy milk', '豆浆', '豆乳', '두유'],
  },
  {
    id: 'cn-baozi',
    name: '鲜肉大包',
    origin: '中国',
    category: '主食',
    mealScopes: ['breakfast'],
    featuredFor: ['breakfast'],
    per100g: { kcal: 227, kj: 950, protein: 7.5, carbs: 32.0, fat: 7.8, sodiumMg: 390 },
    defaultServingG: 100,
    intlHealthyServingG: 100,
    servingHint: '1个约100g',
    aliases: ['baozi', 'steamed bun', '肉包', '包子', '肉まん'],
  },
  {
    id: 'corn',
    name: '煮玉米',
    origin: '全球',
    category: '主食',
    mealScopes: ['breakfast', 'lunch', 'dinner'],
    featuredFor: ['breakfast'],
    per100g: { kcal: 112, kj: 469, protein: 4.0, carbs: 22.8, fat: 1.2, fiber: 2.9, sodiumMg: 5 },
    defaultServingG: 160,
    intlHealthyServingG: 150,
    servingHint: '1根可食160g',
    aliases: ['corn', '玉米', '甜玉米', '옥수수', 'とうもろこし'],
  },
  {
    id: 'banana',
    name: '香蕉',
    origin: '全球',
    category: '蔬果',
    mealScopes: ['breakfast', 'late_night'],
    featuredFor: ['breakfast'],
    per100g: { kcal: 93, kj: 389, protein: 1.4, carbs: 22.0, fat: 0.2, fiber: 1.2, sodiumMg: 1 },
    defaultServingG: 110,
    intlHealthyServingG: 110,
    servingHint: '1根110g',
    aliases: ['banana', 'バナナ', '바나나'],
  },
  {
    id: 'bagel',
    name: '原味贝果',
    origin: '美国',
    category: '主食',
    mealScopes: ['breakfast'],
    per100g: { kcal: 257, kj: 1075, protein: 10.0, carbs: 50.5, fat: 1.6, sodiumMg: 430 },
    defaultServingG: 95,
    intlHealthyServingG: 90,
    aliases: ['bagel', '贝果', 'ベーグル', '베이글'],
  },
  {
    id: 'uk-porridge',
    name: '英式热燕麦粥',
    origin: '英国',
    category: '国际餐食',
    mealScopes: ['breakfast'],
    per100g: { kcal: 71, kj: 297, protein: 2.5, carbs: 12.0, fat: 1.5, sodiumMg: 45 },
    defaultServingG: 250,
    intlHealthyServingG: 250,
    aliases: ['oat porridge', 'porridge', '燕麦粥'],
  },
  {
    id: 'uk-baked-beans',
    name: '茄汁焗豆',
    origin: '英国',
    category: '国际餐食',
    mealScopes: ['breakfast', 'lunch'],
    per100g: { kcal: 81, kj: 339, protein: 4.7, carbs: 13.0, fat: 0.4, fiber: 3.7, sodiumMg: 240 },
    defaultServingG: 150,
    intlHealthyServingG: 150,
    aliases: ['baked beans', '焗豆'],
  },
  {
    id: 'americano-breakfast',
    name: '黑咖啡 / 美式（无糖）',
    origin: '全球',
    category: '饮品',
    mealScopes: ['breakfast', 'lunch'],
    per100g: { kcal: 3, kj: 13, protein: 0.2, carbs: 0.5, fat: 0.0, sodiumMg: 5 },
    defaultServingG: 300,
    intlHealthyServingG: 300,
    aliases: ['americano', 'black coffee', 'coffee', '美式', '黑咖啡', 'アメリカーノ', '아메리카노'],
  },

  // ================= 午餐核心 8 项 + 扩展 =================
  {
    id: 'rice-white',
    name: '白米饭（熟）',
    origin: '中国',
    category: '主食',
    mealScopes: ['lunch', 'dinner'],
    featuredFor: ['lunch'],
    per100g: { kcal: 116, kj: 485, protein: 2.6, carbs: 25.9, fat: 0.3, sodiumMg: 2 },
    defaultServingG: 150,
    intlHealthyServingG: 150,
    servingHint: '1小碗150g',
    aliases: ['rice', 'white rice', '米饭', '大米饭', 'ご飯', '밥'],
  },
  {
    id: 'chicken-breast',
    name: '鸡胸肉（熟）',
    origin: '全球',
    category: '蛋白质',
    mealScopes: ['lunch', 'dinner'],
    featuredFor: ['lunch'],
    per100g: { kcal: 165, kj: 690, protein: 31.0, carbs: 0.0, fat: 3.6, sodiumMg: 74 },
    defaultServingG: 150,
    intlHealthyServingG: 120,
    servingHint: '1块150g',
    aliases: ['chicken breast', '鸡胸', '닭가슴살', '鶏むね肉'],
  },
  {
    id: 'beef-lean',
    name: '瘦牛肉 / 酱牛肉（熟）',
    origin: '全球',
    category: '蛋白质',
    mealScopes: ['lunch', 'dinner'],
    featuredFor: ['lunch'],
    per100g: { kcal: 189, kj: 791, protein: 29.5, carbs: 1.5, fat: 7.2, sodiumMg: 420 },
    defaultServingG: 120,
    intlHealthyServingG: 100,
    servingHint: '1份120g',
    aliases: ['beef', 'steak', '牛排', '牛腱', '牛肉', '소고기'],
  },
  {
    id: 'broccoli',
    name: '西兰花',
    origin: '全球',
    category: '蔬果',
    mealScopes: ['lunch', 'dinner'],
    featuredFor: ['lunch', 'dinner'],
    per100g: { kcal: 36, kj: 151, protein: 3.7, carbs: 4.3, fat: 0.6, fiber: 2.6, sodiumMg: 30 },
    defaultServingG: 150,
    intlHealthyServingG: 180,
    servingHint: '1碗150g',
    aliases: ['broccoli', '花椰菜', 'ブロッコリー', '브로콜리'],
  },
  {
    id: 'cn-tomato-egg',
    name: '番茄炒蛋',
    origin: '中国',
    category: '快餐外食',
    mealScopes: ['lunch', 'dinner'],
    featuredFor: ['lunch'],
    per100g: { kcal: 96, kj: 402, protein: 5.2, carbs: 5.0, fat: 6.2, sodiumMg: 310 },
    defaultServingG: 180,
    intlHealthyServingG: 160,
    servingHint: '1份180g',
    aliases: ['tomato egg', '西红柿炒鸡蛋', '番茄炒蛋'],
  },
  {
    id: 'shrimp',
    name: '白灼虾 / 虾仁',
    origin: '全球',
    category: '蛋白质',
    mealScopes: ['lunch', 'dinner'],
    featuredFor: ['lunch', 'dinner'],
    per100g: { kcal: 99, kj: 414, protein: 20.9, carbs: 0.9, fat: 1.1, sodiumMg: 165 },
    defaultServingG: 120,
    intlHealthyServingG: 120,
    servingHint: '10只120g',
    aliases: ['shrimp', 'prawn', '大虾', '基围虾', 'えび', '새우'],
  },
  {
    id: 'cn-beef-noodle',
    name: '牛肉拉面',
    origin: '中国',
    category: '快餐外食',
    mealScopes: ['lunch', 'dinner', 'late_night'],
    featuredFor: ['lunch'],
    per100g: { kcal: 138, kj: 577, protein: 6.8, carbs: 19.5, fat: 3.6, sodiumMg: 480 },
    defaultServingG: 400,
    intlHealthyServingG: 350,
    servingHint: '1碗400g',
    aliases: ['beef noodle', '牛肉面', '兰州拉面', '汤面'],
  },
  {
    id: 'cn-stir-veg',
    name: '清炒时蔬（生菜/油麦菜）',
    origin: '中国',
    category: '蔬果',
    mealScopes: ['lunch', 'dinner'],
    featuredFor: ['lunch'],
    per100g: { kcal: 42, kj: 176, protein: 1.5, carbs: 3.2, fat: 2.6, fiber: 1.8, sodiumMg: 210 },
    defaultServingG: 180,
    intlHealthyServingG: 200,
    servingHint: '1盘180g',
    aliases: ['greens', '清炒时蔬', '炒青菜'],
  },

  // ================= 晚餐核心 8 项 + 国际正餐 =================
  {
    id: 'rice-brown',
    name: '杂粮糙米饭（熟）',
    origin: '全球',
    category: '主食',
    mealScopes: ['lunch', 'dinner'],
    featuredFor: ['dinner'],
    per100g: { kcal: 111, kj: 464, protein: 2.8, carbs: 23.0, fat: 0.9, fiber: 1.8, sodiumMg: 4 },
    defaultServingG: 150,
    intlHealthyServingG: 140,
    servingHint: '1小碗150g',
    aliases: ['brown rice', '糙米', '杂粮饭', '현미밥', '玄米'],
  },
  {
    id: 'salmon',
    name: '三文鱼',
    origin: '全球',
    category: '蛋白质',
    mealScopes: ['lunch', 'dinner'],
    featuredFor: ['dinner'],
    per100g: { kcal: 208, kj: 870, protein: 20.4, carbs: 0.0, fat: 13.4, sodiumMg: 59 },
    defaultServingG: 120,
    intlHealthyServingG: 100,
    servingHint: '1块120g',
    aliases: ['salmon', '鲑鱼', 'サーモン', '연어'],
  },
  {
    id: 'steamed-bass',
    name: '清蒸鲈鱼',
    origin: '中国',
    category: '蛋白质',
    mealScopes: ['lunch', 'dinner'],
    featuredFor: ['dinner'],
    per100g: { kcal: 105, kj: 439, protein: 18.6, carbs: 0.5, fat: 3.4, sodiumMg: 220 },
    defaultServingG: 150,
    intlHealthyServingG: 130,
    servingHint: '半条约150g',
    aliases: ['sea bass', 'steamed fish', '鲈鱼', '蒸鱼', '清蒸鱼'],
  },
  {
    id: 'tofu',
    name: '豆腐（北豆腐）',
    origin: '中国',
    category: '蛋白质',
    mealScopes: ['breakfast', 'lunch', 'dinner', 'late_night'],
    featuredFor: ['dinner'],
    per100g: { kcal: 98, kj: 410, protein: 12.2, carbs: 1.5, fat: 4.8, sodiumMg: 8 },
    defaultServingG: 150,
    intlHealthyServingG: 150,
    servingHint: '半盒150g',
    aliases: ['tofu', '老豆腐', '豆腐', '두부'],
  },
  {
    id: 'sweet-potato',
    name: '蒸红薯',
    origin: '中国',
    category: '主食',
    mealScopes: ['breakfast', 'lunch', 'dinner', 'late_night'],
    featuredFor: ['dinner'],
    per100g: { kcal: 99, kj: 414, protein: 1.1, carbs: 23.1, fat: 0.2, fiber: 2.4, sodiumMg: 28 },
    defaultServingG: 160,
    intlHealthyServingG: 150,
    servingHint: '1个160g',
    aliases: ['sweet potato', '红薯', '地瓜', '고구마', 'さつまいも'],
  },
  {
    id: 'us-caesar-salad',
    name: '鸡肉凯撒沙拉',
    origin: '美国',
    category: '国际餐食',
    mealScopes: ['lunch', 'dinner'],
    featuredFor: ['dinner'],
    per100g: { kcal: 145, kj: 607, protein: 10.5, carbs: 6.5, fat: 8.6, sodiumMg: 340 },
    defaultServingG: 220,
    intlHealthyServingG: 220,
    servingHint: '1份220g',
    aliases: ['caesar salad', 'salad', '沙拉', '轻食', 'サラダ', '샐러드'],
  },
  {
    id: 'cn-dumplings',
    name: '猪肉白菜水饺',
    origin: '中国',
    category: '快餐外食',
    mealScopes: ['breakfast', 'lunch', 'dinner', 'late_night'],
    per100g: { kcal: 215, kj: 900, protein: 8.6, carbs: 27.0, fat: 8.0, sodiumMg: 420 },
    defaultServingG: 200,
    intlHealthyServingG: 160,
    aliases: ['dumpling', 'jiaozi', '饺子', '水饺', '餃子', '만두'],
  },
  {
    id: 'pasta-cooked',
    name: '意大利面（熟）',
    origin: '欧美',
    category: '主食',
    mealScopes: ['lunch', 'dinner'],
    per100g: { kcal: 131, kj: 548, protein: 5.0, carbs: 25.0, fat: 1.1, sodiumMg: 6 },
    defaultServingG: 180,
    intlHealthyServingG: 160,
    aliases: ['pasta', 'spaghetti', '意面', 'パスタ', '파스타'],
  },
  {
    id: 'us-burger',
    name: '经典牛肉汉堡',
    origin: '美国',
    category: '国际餐食',
    mealScopes: ['lunch', 'dinner'],
    per100g: { kcal: 254, kj: 1063, protein: 13.0, carbs: 24.0, fat: 11.8, sodiumMg: 495 },
    defaultServingG: 215,
    intlHealthyServingG: 180,
    aliases: ['burger', 'hamburger', 'cheeseburger', '汉堡', '麦当劳', 'ハンバーガー', '햄버거'],
  },
  {
    id: 'us-pizza',
    name: '玛格丽特 / 芝士披萨',
    origin: '美国',
    category: '国际餐食',
    mealScopes: ['lunch', 'dinner', 'late_night'],
    per100g: { kcal: 266, kj: 1113, protein: 11.4, carbs: 33.0, fat: 9.8, sodiumMg: 598 },
    defaultServingG: 120,
    intlHealthyServingG: 110,
    aliases: ['pizza', '披萨', '比萨', 'ピザ', '피자'],
  },
  {
    id: 'uk-fish-chips',
    name: '英式炸鱼薯条',
    origin: '英国',
    category: '国际餐食',
    mealScopes: ['lunch', 'dinner'],
    per100g: { kcal: 235, kj: 983, protein: 9.8, carbs: 23.5, fat: 11.5, sodiumMg: 410 },
    defaultServingG: 280,
    intlHealthyServingG: 200,
    aliases: ['fish and chips', '炸鱼薯条'],
  },
  {
    id: 'jp-sushi-salmon',
    name: '三文鱼握寿司',
    origin: '日本',
    category: '国际餐食',
    mealScopes: ['lunch', 'dinner', 'late_night'],
    per100g: { kcal: 158, kj: 661, protein: 9.5, carbs: 21.0, fat: 3.8, sodiumMg: 340 },
    defaultServingG: 160,
    intlHealthyServingG: 160,
    aliases: ['sushi', 'nigiri', '寿司', 'すし', '초밥'],
  },
  {
    id: 'jp-ramen',
    name: '日式豚骨拉面',
    origin: '日本',
    category: '国际餐食',
    mealScopes: ['lunch', 'dinner', 'late_night'],
    per100g: { kcal: 125, kj: 523, protein: 5.8, carbs: 14.2, fat: 4.9, sodiumMg: 540 },
    defaultServingG: 450,
    intlHealthyServingG: 350,
    aliases: ['ramen', 'tonkotsu', '日式拉面', '豚骨拉面', 'ラーメン', '라멘'],
  },
  {
    id: 'kr-bibimbap',
    name: '韩式石锅拌饭',
    origin: '韩国',
    category: '国际餐食',
    mealScopes: ['lunch', 'dinner'],
    per100g: { kcal: 132, kj: 552, protein: 5.4, carbs: 20.5, fat: 3.2, sodiumMg: 360 },
    defaultServingG: 380,
    intlHealthyServingG: 320,
    aliases: ['bibimbap', '拌饭', '石锅拌饭', '비빔밥', 'ビビンバ'],
  },
  {
    id: 'kr-kimchi',
    name: '韩式辣白菜（泡菜）',
    origin: '韩国',
    category: '蔬果',
    mealScopes: ['breakfast', 'lunch', 'dinner'],
    per100g: { kcal: 23, kj: 96, protein: 1.8, carbs: 3.8, fat: 0.4, fiber: 1.6, sodiumMg: 670 },
    defaultServingG: 60,
    intlHealthyServingG: 50,
    aliases: ['kimchi', '泡菜', '辣白菜', '김치', 'キムチ'],
  },
  {
    id: 'kr-fried-chicken',
    name: '韩式炸鸡',
    origin: '韩国',
    category: '国际餐食',
    mealScopes: ['lunch', 'dinner', 'late_night'],
    per100g: { kcal: 278, kj: 1163, protein: 17.5, carbs: 14.0, fat: 16.8, sodiumMg: 540 },
    defaultServingG: 150,
    intlHealthyServingG: 100,
    aliases: ['korean fried chicken', 'fried chicken', '炸鸡', '치킨', 'フライドチキン'],
  },
  {
    id: 'avocado',
    name: '牛油果',
    origin: '全球',
    category: '蔬果',
    mealScopes: ['breakfast', 'lunch', 'dinner'],
    per100g: { kcal: 160, kj: 669, protein: 2.0, carbs: 8.5, fat: 14.7, fiber: 6.7, sodiumMg: 7 },
    defaultServingG: 75,
    intlHealthyServingG: 70,
    aliases: ['avocado', '鳄梨', 'アボカド', '아보카도'],
  },
  {
    id: 'apple',
    name: '苹果',
    origin: '全球',
    category: '蔬果',
    mealScopes: ['breakfast', 'late_night'],
    per100g: { kcal: 53, kj: 222, protein: 0.2, carbs: 13.5, fat: 0.2, fiber: 1.7, sodiumMg: 2 },
    defaultServingG: 200,
    intlHealthyServingG: 180,
    aliases: ['apple', '红富士', 'りんご', '사과'],
  },

  // ================= 宵夜核心 8 项（注：水煮鸡蛋已在上方标记 late_night） =================
  {
    id: 'greek-yogurt',
    name: '无糖希腊酸奶',
    origin: '全球',
    category: '饮品',
    mealScopes: ['breakfast', 'late_night'],
    featuredFor: ['late_night'],
    per100g: { kcal: 76, kj: 318, protein: 8.5, carbs: 4.2, fat: 2.8, sodiumMg: 48 },
    defaultServingG: 150,
    intlHealthyServingG: 150,
    servingHint: '1杯150g',
    aliases: ['greek yogurt', 'yogurt', '酸奶', '简爱', '如实', 'ヨーグルト', '그릭요거트'],
  },
  {
    id: 'cn-congee',
    name: '皮蛋瘦肉粥',
    origin: '中国',
    category: '快餐外食',
    mealScopes: ['breakfast', 'dinner', 'late_night'],
    featuredFor: ['late_night'],
    per100g: { kcal: 56, kj: 234, protein: 2.8, carbs: 8.6, fat: 1.1, sodiumMg: 260 },
    defaultServingG: 300,
    intlHealthyServingG: 280,
    servingHint: '1碗300g',
    aliases: ['congee', 'porridge', '粥', '皮蛋粥', '瘦肉粥'],
  },
  {
    id: 'milk-skim',
    name: '脱脂温牛奶',
    origin: '全球',
    category: '饮品',
    mealScopes: ['breakfast', 'late_night'],
    featuredFor: ['late_night'],
    per100g: { kcal: 35, kj: 146, protein: 3.3, carbs: 5.0, fat: 0.1, sodiumMg: 52 },
    defaultServingG: 250,
    intlHealthyServingG: 250,
    servingHint: '1杯250ml',
    aliases: ['skim milk', '脱脂奶', '0脂牛奶', '热牛奶'],
  },
  {
    id: 'cn-wonton',
    name: '鲜虾小馄饨',
    origin: '中国',
    category: '快餐外食',
    mealScopes: ['breakfast', 'lunch', 'dinner', 'late_night'],
    featuredFor: ['late_night'],
    per100g: { kcal: 128, kj: 536, protein: 6.2, carbs: 16.5, fat: 3.9, sodiumMg: 410 },
    defaultServingG: 200,
    intlHealthyServingG: 160,
    servingHint: '1小碗200g',
    aliases: ['wonton', '馄饨', '云吞', '抄手'],
  },
  {
    id: 'jp-onigiri',
    name: '日式金枪鱼饭团',
    origin: '日本',
    category: '国际餐食',
    mealScopes: ['breakfast', 'lunch', 'late_night'],
    featuredFor: ['late_night'],
    per100g: { kcal: 186, kj: 778, protein: 5.2, carbs: 32.5, fat: 3.6, sodiumMg: 420 },
    defaultServingG: 110,
    intlHealthyServingG: 100,
    servingHint: '1个110g',
    aliases: ['onigiri', 'rice ball', '饭团', '三角饭团', 'おにぎり', '삼각김밥'],
  },
  {
    id: 'jp-miso-soup',
    name: '味噌汤',
    origin: '日本',
    category: '国际餐食',
    mealScopes: ['breakfast', 'lunch', 'dinner', 'late_night'],
    featuredFor: ['late_night'],
    per100g: { kcal: 24, kj: 100, protein: 1.7, carbs: 2.6, fat: 0.7, sodiumMg: 380 },
    defaultServingG: 200,
    intlHealthyServingG: 200,
    servingHint: '1碗200ml',
    aliases: ['miso soup', '味噌汤', '味增汤', '味噌汁', '미소된장국'],
  },
  {
    id: 'cn-bbq-skewer',
    name: '烤羊肉串',
    origin: '中国',
    category: '快餐外食',
    mealScopes: ['dinner', 'late_night'],
    featuredFor: ['late_night'],
    per100g: { kcal: 245, kj: 1025, protein: 19.0, carbs: 2.5, fat: 17.5, sodiumMg: 620 },
    defaultServingG: 80,
    intlHealthyServingG: 75,
    servingHint: '3-4串约80g',
    aliases: ['lamb skewer', 'bbq', '烧烤', '烤串', '羊肉串'],
  },
  {
    id: 'kr-tteokbokki',
    name: '韩式炒年糕',
    origin: '韩国',
    category: '国际餐食',
    mealScopes: ['lunch', 'dinner', 'late_night'],
    per100g: { kcal: 168, kj: 703, protein: 3.5, carbs: 35.0, fat: 1.5, sodiumMg: 480 },
    defaultServingG: 150,
    intlHealthyServingG: 120,
    aliases: ['tteokbokki', '炒年糕', '떡볶이', 'トッポッキ'],
  },

  // ================= 扩展全球餐食与基础食材（严格非零食） =================
  ...GLOBAL_MEALS_EXTRA,

  // ================= 全球全品类大幅扩充食物与零食 =================
  ...WORLD_FOODS_EXPANDED,

  // ================= 零食独立库（严格仅限 snack，多品牌多口味，绝不混入早/午/晚/宵夜） =================
  ...SNACK_CATALOG,

  // ================= 品牌单品级扩充库（冰淇淋/茶饮咖啡/乳品饮料/品牌零食/连锁快餐） =================
  ...BRAND_PRODUCTS_CATALOG,

  // ================= 实体餐饮门店与品牌官方扩充库 =================
  ...BRAND_PRODUCTS_EXTRA,

  // ================= 实体餐饮/茶饮/烘焙门店、品牌乳饮与中国食物成分表核心库 =================
  ...CATALOG_STORES_2000,
  ...CATALOG_DRINKS_DAIRY_2000,
  ...CATALOG_NATURAL_FOODS_2000,
  ...CATALOG_EXPANSION_2000B,

  // ================= 国内连锁/国货深度核心库（全量 32,000+ 联网与全球扩充数据已迁至 public/food-data/ 静态分片按需加载） =================
  ...CATALOG_CN_DEEP_10K,

  // ================= 官方饮用水与瓶装水品牌库 =================
  ...CATALOG_WATERS_BEVERAGES,
];

/** 内置同步核心食品库别名（与 BUILTIN_FOOD_DB 指向同一 2,296 条高频核心库） */
export const BUILTIN_CORE_FOOD_DB: FoodItem[] = BUILTIN_FOOD_DB;

/**
 * 判断食品库条目是否属于零食/冰品/含糖休闲饮品（用于在四餐记录时自动打上「零食」标记）
 */
export function isFoodItemSnack(
  item: Pick<FoodItem, 'isSnack' | 'category' | 'libraryCategory' | 'subCategory' | 'mealScopes'>
): boolean {
  if (typeof item.isSnack === 'boolean') return item.isSnack;
  return Boolean(
    item.category === '包装零食' ||
      item.libraryCategory === '零食冰品' ||
      item.subCategory === '零食' ||
      item.subCategory === '冰品' ||
      (item.mealScopes.length === 1 && item.mealScopes[0] === 'snack')
  );
}

/**
 * 判断条目是否为饮品（饮料及液态乳/植物奶饮品，不含奶酪/黄油/希腊酸奶/奶油等固态或调味乳制品）。
 * 饮品归入「记录饮水」模块，并在「记录餐食」搜索与默认推荐中排除。
 */
export function isBeverageFoodItem(item: FoodItem): boolean {
  const sub = getFoodSubCategory(item);
  if (sub === '饮料') return true;
  if (sub !== '乳品') return false;
  const name = item.name;
  const hint = item.servingHint ?? '';
  if (/稀奶油|淡奶油|鲜奶油|炼乳|奶精|咖啡伴侣|奶粉|蛋白粉|奶酪|(?<!去)芝士(?!奶盖)|干酪|乳酪|黄油|奶片|奶贝|凝固|老酸奶|酸奶杯|希腊酸奶|酸奶块|冻干|酸奶油|布丁|双皮奶/.test(name)) {
    return false;
  }
  if (/(?:ml|毫升)/i.test(hint)) return true;
  if (/\d\s*(?:g|克)(?![a-z])/i.test(hint)) return false;
  return /牛奶|鲜奶|牛乳|纯奶|发酵乳|酪乳|豆浆|豆奶|燕麦奶|椰奶|杏仁奶|核桃乳|核桃露|杏仁露|巴旦木露|椰乳|养乐多|乳酸菌|益力多|奶昔|乳饮|奶$|乳$|露$/.test(
    name.replace(/[（(][^）)]*[）)]$/, '').trim()
  );
}

/**
 * 餐次可检索食品池：
 * 早餐 / 午餐 / 晚餐 / 宵夜开放全部非饮品食物（含零食与冰品），饮品统一归入记录饮水。
 */
export function getFoodPoolForMeal(mealType: MealType, customFoods: FoodItem[]): FoodItem[] {
  const all = [...customFoods, ...BUILTIN_FOOD_DB].filter((item) => !isBeverageFoodItem(item));
  if (mealType === 'snack') {
    return all.filter((item) => isFoodItemSnack(item));
  }
  return all;
}

export interface SuggestedFoodEntry {
  item: FoodItem;
  isFrequent: boolean;
}

function shuffleArray<T>(arr: T[]): T[] {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/**
 * 各餐点精选高频日常食物推荐池（严格贴合早餐/午餐/晚餐/宵夜/零食真实食用场景，避免混入不合时宜的生鲜/调味/酒类/海外冷门条目）
 */
const CURATED_MEAL_RECOMMENDATION_IDS: Record<MealType, readonly string[]> = {
  breakfast: [
    'egg-boiled',
    'whole-wheat-toast',
    'oats',
    'cn-baozi',
    'cn-xiaolongbao',
    'cn-mantou',
    'ing-whole-mantou',
    'ing-huajuan',
    'cn-youtiao',
    'cn-jianbing',
    'ing-egg-pancake',
    'ing-shouzhuabing',
    'ing-scallion-pancake',
    'cn-changfen',
    'cn-millet-porridge',
    'cn-congee',
    'ing-white-congee',
    'ing-babao-congee',
    'cn-tofu-pudding',
    'cn-wonton',
    'corn',
    'sweet-potato',
    'ing-purple-potato',
    'bagel',
    'us-club-sandwich',
    'greek-yogurt',
    'banana',
    'jp-onigiri',
    'uk-porridge',
  ],
  lunch: [
    'rice-white',
    'rice-brown',
    'cn-tomato-egg',
    'cn-kungpao-chicken',
    'cn-mapo-tofu',
    'cn-braised-chicken-rice',
    'cn-fried-rice',
    'cn-beef-noodle',
    'cn-zhajiangmian',
    'cn-mixian',
    'cn-dumplings',
    'cn-malatang',
    'cn-stir-veg',
    'cn-white-cut-chicken',
    'cn-boiled-beef',
    'cn-braised-pork',
    'chicken-breast',
    'beef-lean',
    'shrimp',
    'steamed-bass',
    'broccoli',
    'jp-gyudon',
    'jp-curry-rice',
    'jp-ramen',
    'jp-udon',
    'jp-sushi-salmon',
    'kr-bibimbap',
    'kr-kimbap',
    'pasta-cooked',
    'it-bolognese',
    'us-caesar-salad',
    'us-club-sandwich',
    'us-burger',
    'vn-pho',
  ],
  dinner: [
    'rice-brown',
    'rice-white',
    'staple-quinoa',
    'sweet-potato',
    'staple-pumpkin',
    'ing-yam',
    'chicken-breast',
    'protein-chicken-thigh',
    'beef-lean',
    'protein-pork-tenderloin',
    'shrimp',
    'steamed-bass',
    'salmon',
    'protein-cod',
    'cn-white-cut-chicken',
    'cn-tomato-egg',
    'cn-stir-veg',
    'broccoli',
    'veg-spinach',
    'tofu',
    'cn-cucumber-salad',
    'us-caesar-salad',
    'med-hummus-bowl',
    'cn-dumplings',
    'cn-wonton',
    'cn-congee',
    'cn-millet-porridge',
    'jp-miso-soup',
    'jp-soba',
    'kr-sundubu',
    'kr-samgyetang',
    'us-steak',
  ],
  late_night: [
    'cn-wonton',
    'cn-congee',
    'cn-millet-porridge',
    'cn-changfen',
    'cn-mixian',
    'cn-malatang',
    'cn-bbq-skewer',
    'cn-crayfish',
    'jp-edamame',
    'cn-cucumber-salad',
    'cn-dumplings',
    'cn-fried-rice',
    'jp-ramen',
    'jp-udon',
    'jp-onigiri',
    'kr-sundubu',
    'kr-tteokbokki',
    'greek-yogurt',
    'egg-boiled',
    'ing-tremella-soup',
    'ing-mung-bean-soup',
    'veg-tomato-cherry',
  ],
  snack: [
    'snack-nuts',
    'snack-lays',
    'snack-oreo',
    'snack-weilong-konjac',
    'snack-weilong-latiao',
    'snack-dark-choc',
    'snack-pocky',
    'snack-wangwang',
    'snack-sams-chips',
    'snack-orion-chips',
    'snack-calbee',
    'snack-doritos',
    'snack-pringles',
    'snack-jerky-braised',
    'snack-boiled-peanuts',
    'snack-dried-fruit',
    'snack-pastries-cakes',
    'snack-gummy-popcorn',
    'e2-nut-pistachio',
    'e2-nut-pecan',
    'e2-nut-chestnut',
    'e2-dry-sweetpot',
    'e2-dry-raisin',
    'e2-dry-persim',
  ],
};

/**
 * 每次打开「记录餐食」或切换餐次时动态刷新 5 个贴合该餐点真实饮食场景的推荐食物：
 * - 第 1 个严格优先展示用户在该餐点最常食用的食品（标注 isFrequent: true）
 * - 其余位置从该餐点精选真实食谱池中去重随机抽取（早餐/午餐/晚餐/宵夜不含零食，零食池仅含常见零食）
 */
export function getDynamicMealSuggestions(
  mealType: MealType,
  customFoods: FoodItem[],
  allFoodLogs: FoodLogEntry[],
  count = 5
): SuggestedFoodEntry[] {
  const scopedPool = getFoodPoolForMeal(mealType, customFoods);
  const mealRegularPool =
    mealType === 'snack' ? scopedPool : scopedPool.filter((item) => !isFoodItemSnack(item));

  const curatedIdSet = new Set(CURATED_MEAL_RECOMMENDATION_IDS[mealType]);
  const curatedPool = mealRegularPool.filter((item) => curatedIdSet.has(item.id));
  const likelyPool = mealRegularPool.filter((item) => item.mealScopes.includes(mealType));
  const candidatePool =
    curatedPool.length >= count
      ? curatedPool
      : likelyPool.length >= count
        ? likelyPool
        : mealRegularPool;

  const result: SuggestedFoodEntry[] = [];
  const usedNames = new Set<string>();

  // 1) 寻找用户在该餐点最常食用的食品作为第 1 位
  const mealLogs =
    mealType === 'snack'
      ? allFoodLogs.filter((l) => l.mealType === 'snack' || Boolean(l.isSnack))
      : allFoodLogs.filter((l) => l.mealType === mealType);

  if (mealLogs.length > 0) {
    const freqMap = new Map<string, { count: number; latest: FoodLogEntry }>();
    for (const log of mealLogs) {
      const key = log.name.trim().toLowerCase();
      const prev = freqMap.get(key);
      if (prev) {
        prev.count += 1;
        if (log.date >= prev.latest.date) prev.latest = log;
      } else {
        freqMap.set(key, { count: 1, latest: log });
      }
    }
    const top = Array.from(freqMap.values()).sort(
      (a, b) => b.count - a.count || b.latest.date.localeCompare(a.latest.date)
    )[0];

    if (top) {
      const baseName = top.latest.name.split('（')[0].trim().toLowerCase();
      const fullPool = [...customFoods, ...BUILTIN_FOOD_DB];
      const matched = fullPool.find(
        (f) =>
          f.name.toLowerCase() === top.latest.name.toLowerCase() ||
          f.name.toLowerCase() === baseName
      );
      const favItem: FoodItem = matched ?? {
        id: `freq-${top.latest.id}`,
        name: top.latest.name,
        brand: top.latest.brand,
        origin: '常吃',
        category: mealType === 'snack' ? '包装零食' : '国际餐食',
        mealScopes: [mealType],
        per100g: top.latest.per100g,
        defaultServingG: top.latest.grams,
        isSnack: mealType === 'snack' || Boolean(top.latest.isSnack),
      };
      if (!isBeverageFoodItem(favItem)) {
        result.push({ item: favItem, isFrequent: true });
        usedNames.add(favItem.name.toLowerCase());
      }
    }
  }

  // 2) 其余位置从该餐点精选候选池中随机刷新并兼顾品类均衡，凑齐 count 项（默认 5 项）
  const shuffled = shuffleArray(candidatePool);
  const subCatCounts = new Map<string, number>();
  for (const r of result) {
    const sc = getFoodSubCategory(r.item);
    subCatCounts.set(sc, (subCatCounts.get(sc) ?? 0) + 1);
  }

  // 第一轮：优先挑选尚未使用过的新细分类别，避免同餐连续推荐 5 样纯主食
  for (const item of shuffled) {
    if (result.length >= count) break;
    const lowerName = item.name.toLowerCase();
    if (usedNames.has(lowerName)) continue;
    const sc = getFoodSubCategory(item);
    if ((subCatCounts.get(sc) ?? 0) >= 1) continue;
    usedNames.add(lowerName);
    subCatCounts.set(sc, 1);
    result.push({ item, isFrequent: false });
  }

  // 第二轮：按每类最多 2 项补齐，最后不足时再放开补满
  for (const cap of [2, Infinity]) {
    for (const item of shuffled) {
      if (result.length >= count) break;
      const lowerName = item.name.toLowerCase();
      if (usedNames.has(lowerName)) continue;
      const sc = getFoodSubCategory(item);
      if ((subCatCounts.get(sc) ?? 0) >= cap) continue;
      usedNames.add(lowerName);
      subCatCounts.set(sc, (subCatCounts.get(sc) ?? 0) + 1);
      result.push({ item, isFrequent: false });
    }
  }

  return result;
}

/**
 * 根据食物 ID、营养密度与碳水/纤维/蛋白结构推导标准升糖等级，确保全库 100% 食物均有低/中/高 GI 标记
 */
const EXPLICIT_CORE_GI: Record<string, GlycemicLevel> = {
  'egg-boiled': 'low',
  'milk-pure': 'low',
  'whole-wheat-toast': 'medium',
  oats: 'low',
  'soy-milk-unsweet': 'low',
  'cn-baozi': 'high',
  corn: 'medium',
  banana: 'medium',
  bagel: 'high',
  'uk-porridge': 'low',
  'uk-baked-beans': 'low',
  'americano-breakfast': 'low',
  'rice-white': 'high',
  'chicken-breast': 'low',
  'beef-lean': 'low',
  broccoli: 'low',
  'cn-tomato-egg': 'low',
  shrimp: 'low',
  'cn-beef-noodle': 'high',
  'cn-stir-veg': 'low',
  'rice-brown': 'medium',
  salmon: 'low',
  'steamed-bass': 'low',
  tofu: 'low',
  'sweet-potato': 'medium',
  'us-caesar-salad': 'low',
  'cn-dumplings': 'medium',
  'pasta-cooked': 'medium',
  'us-burger': 'high',
  'us-pizza': 'high',
  'uk-fish-chips': 'high',
  'jp-sushi-salmon': 'high',
  'jp-ramen': 'high',
  'kr-bibimbap': 'medium',
  'kr-kimchi': 'low',
  'kr-fried-chicken': 'medium',
  avocado: 'low',
  apple: 'low',
  'greek-yogurt': 'low',
  'cn-congee': 'high',
  'milk-skim': 'low',
  'cn-wonton': 'medium',
  'jp-onigiri': 'high',
  'jp-miso-soup': 'low',
  'cn-bbq-skewer': 'low',
  'kr-tteokbokki': 'high',
};

export function inferGiFromNutrition(
  per100g: NutritionPer100g,
  isSnack = false,
  nameHint = ''
): GlycemicLevel {
  if (per100g.carbs <= 8) return 'low';
  if (/无糖|零糖|0糖|0卡|全麦|燕麦|杂粮|藜麦|荞麦|酸奶|坚果|豆腐|黑巧|沙拉/i.test(nameHint)) {
    return per100g.carbs > 45 ? 'medium' : 'low';
  }
  if (/可乐|汽水|薯片|白米饭|粥|糯米|糖|饼干|蛋糕|奶茶|泡面|面包|油条|吐司|披萨|拉面|年糕/i.test(nameHint)) {
    return 'high';
  }
  const fiber = per100g.fiber ?? 0;
  const carbRatio = (per100g.carbs * 4) / Math.max(1, per100g.kcal);
  if (isSnack && per100g.carbs >= 35 && fiber < 4) return 'high';
  if (per100g.carbs >= 45 && fiber < 3 && carbRatio > 0.55) return 'high';
  if (per100g.carbs >= 20 && fiber < 2 && per100g.protein < 6) return 'medium';
  if (per100g.carbs <= 16 || fiber >= 4 || per100g.protein >= 12) return 'low';
  return 'medium';
}

export function resolveFoodGi(item: FoodItem, flavor?: FoodFlavorVariant | null): GlycemicLevel {
  if (flavor?.giLevel) return flavor.giLevel;
  if (item.giLevel) return item.giLevel;
  if (EXPLICIT_CORE_GI[item.id]) return EXPLICIT_CORE_GI[item.id];
  return inferGiFromNutrition(
    flavor?.per100g ?? item.per100g,
    Boolean(item.isSnack),
    flavor ? `${item.name} ${flavor.name}` : item.name
  );
}

/** 食品库顶部 3 项一级分组（精致展馆风） */
export const FOOD_LIBRARY_SECTIONS: FoodLibrarySection[] = [
  '门店精选',
  '品牌好物',
  '常规食品',
];

/** 全库商品与食材 13 项细化品类（不含快餐） */
export const FOOD_SUB_CATEGORIES: FoodSubCategory[] = [
  '主食',
  '菜肴',
  '汤羹',
  '蔬菜',
  '水果',
  '肉禽',
  '海鲜',
  '蛋豆',
  '乳品',
  '饮料',
  '零食',
  '冰品',
  '调味',
];

const VALID_SUB_CATEGORY_SET = new Set<string>(FOOD_SUB_CATEGORIES);

export const FOOD_LIBRARY_CATEGORIES: FoodLibraryCategory[] = [
  '主食菜肴',
  '肉蛋蔬果',
  '快餐速食',
  '乳品饮品',
  '零食冰品',
];

const VALID_LIBRARY_CATEGORY_SET = new Set<string>(FOOD_LIBRARY_CATEGORIES);

const BRAND_ALIAS_MAP: Record<string, string> = {
  'coca-cola': '可口可乐',
  'coca cola': '可口可乐',
  coke: '可口可乐',
  pepsi: '百事',
  "lay's": '乐事',
  'lay’s': '乐事',
  lays: '乐事',
  pringles: '品客',
  orion: '好丽友',
  calbee: '卡乐比',
  oishi: '上好佳',
  doritos: '多力多滋',
  "member's mark": '山姆',
  'member’s mark': '山姆',
  sams: '山姆',
  oreo: '奥利奥',
  glico: '格力高',
  lindt: '瑞士莲',
  'snickers / dove': '士力架',
  snickers: '士力架',
  dove: '德芙',
  ferrero: '费列罗',
  magnum: '梦龙',
  'haagen-dazs': '哈根达斯',
  'haagen dazs': '哈根达斯',
  'häagen-dazs': '哈根达斯',
  "wall's": '和路雪',
  cornetto: '和路雪',
  baxy: '八喜',
  nestle: '雀巢',
  nestlé: '雀巢',
  meiji: '明治',
  starbucks: '星巴克',
  luckin: '瑞幸',
  chagee: '霸王茶姬',
  heytea: '喜茶',
  nayuki: '奈雪的茶',
  cotti: '库迪',
  mcdonalds: '麦当劳',
  "mcdonald's": '麦当劳',
  kfc: '肯德基',
  'burger king': '汉堡王',
  'pizza hut': '必胜客',
  subway: '赛百味',
  suntory: '三得利',
  yakult: '养乐多',
  vitasoy: '维他',
  维他奶: '维他',
  quaker: '桂格',
  yili: '伊利',
  mengniu: '蒙牛',
  kinder: '健达',
  tastien: '塔斯汀',
  dominos: '达美乐',
  "domino's": '达美乐',
  wallace: '华莱士',
  hema: '盒马',
  freshippo: '盒马',
  xibei: '西贝莜面村',
  laoxiangji: '老乡鸡',
  haidilao: '海底捞',
  goodme: '古茗',
  chapanda: '茶百道',
  alittle: '一点点',
  '1点点': '一点点',
  mixue: '蜜雪冰城',
  chicecream: '钟薛高',
  zhongjie1946: '中街1946',
  modern: '马迭尔',
  'wanchai ferry': '湾仔码头',
  sinian: '思念',
  anjoy: '安井',
  eastroc: '东鹏',
  'red bull': '红牛',
  pocari: '宝矿力水特',
  'pocari sweat': '宝矿力水特',
  mizone: '脉动',
  'genki forest': '元气森林',
  'master kong': '康师傅',
  'uni-president': '统一',
  'want want': '旺旺',
  weilong: '卫龙',
  toly: '桃李',
  bestore: '良品铺子',
  'three squirrels': '三只松鼠',
  'ito en': '伊藤园',
  itoen: '伊藤园',
  mcvities: '麦维他',
  "mcvitie's": '麦维他',
  'chips ahoy': '趣多多',
  "m&m's": 'M豆',
  'm&m’s': 'M豆',
  mms: 'M豆',
  cheetos: '奇多',
  haribo: '哈瑞宝',
  monster: '魔爪',
  gatorade: '佳得乐',
  tsingtao: '青岛啤酒',
  budweiser: '百威',
  heineken: '喜力',
  rio: '锐澳',
  tims: '天好咖啡',
  'tim hortons': '天好咖啡',
  dq: '冰雪皇后',
  'dairy queen': '冰雪皇后',
  oatly: '噢麦力',
  if: '溢福',
  chobani: '乔巴尼',
  陽光: '阳光',
  coco: 'CoCo都可',
  'coco都可': 'CoCo都可',
  familymart: '全家',
  lawson: '罗森',
  '7-eleven': '7-11',
  '711': '7-11',
  holiland: '好利来',
  baoshifu: '鲍师傅',
  taier: '太二',
  micun: '米村拌饭',
  yangguofu: '杨国福',
  junlebao: '君乐宝',
  wahaha: '娃哈哈',
  beandcheery: '百草味',
  laiyifen: '来伊份',
  peets: '皮爷咖啡',
  "peet's": '皮爷咖啡',
  'shake shack': '昔客堡',
  popeyes: '博派炸鸡',
  'blue frog': '蓝蛙',
  wagas: '沃歌斯',
  gaga: 'gaga',
  costco: '开市客',
  'm stand': 'M Stand',
  'paris baguette': '巴黎贝甜',
  'tous les jours': '多乐之日',
  breadtalk: '面包新语',
  '85c': '85度C',
  '85度c': '85度C',
  dicos: '德克士',
  'papa johns': '棒约翰',
  "papa john's": '棒约翰',
  sukiya: '食其家',
  matsuya: '松屋',
  ippudo: '一风堂',
  marugame: '丸龟制面',
  ajisen: '味千拉面',
  seesaw: 'Seesaw',
  linlee: '林里',
  'honeymoon dessert': '满记甜品',
  'meet fresh': '鲜芋仙',
  anchor: '安佳',
  president: '总统',
  oldenburger: '欧德堡',
  weidendorf: '德亚',
  milkana: '百吉福',
  spam: '世棒',
  kewpie: '丘比',
  hershey: '好时',
  "hershey's": '好时',
  toblerone: '瑞士三角',
  knoppers: '克诺珀斯',
  kjeldsens: '丹麦蓝罐',
  richeese: '丽芝士',
  nabati: '丽芝士',
  corona: '科罗娜',
  hoegaarden: '福佳白',
  perrier: '巴黎水',
  chang: '象牌',
  watsons: '屈臣氏',
  lipton: '立顿',
  twinings: '川宁',
  saturnbird: '三顿半',
  tasogare: '隅田川',
  keep: 'Keep',
  alpenliebe: '阿尔卑斯',
  bugles: '妙脆角',
  kirkland: '开市客',
  'kirkland signature': '开市客',
  ikea: '宜家',
  muji: '无印良品',
  'marks & spencer': '玛莎百货',
  'm&s': '玛莎百货',
  waitrose: '维特罗斯',
  "trader joe's": '乔氏超市',
  'trader joes': '乔氏超市',
  dunkin: '唐恩都乐',
  "dunkin'": '唐恩都乐',
  'pret a manger': '普雷特',
  'whole foods': '全食超市',
  costa: '咖世家',
  'costa coffee': '咖世家',
  'taco bell': '塔可钟',
  nissin: '日清',
  morinaga: '森永',
  lotte: '乐天',
  nongshim: '农心',
  samyang: '三养',
  bibigo: '必品阁',
  ottogi: '不倒翁',
  kirin: '麒麟',
  asahi: '朝日',
  kikkoman: '龟甲万',
  ajinomoto: '味之素',
  'lee kum kee': '李锦记',
  milka: '妙卡',
  cadbury: '吉百利',
  'ritter sport': '瑞特斯波德',
  godiva: '歌帝梵',
  loacker: '莱家',
  milo: '美禄',
  ovaltine: '阿华田',
  yeos: '杨协成',
  "yeo's": '杨协成',
  dl: '胖东来',
  固力果: '格力高',
  '卡乐b': '卡乐比',
  '卡樂b': '卡乐比',
  danone: '达能',
  ginbis: '金必氏',
  walmart: '沃尔玛',
  'wal-mart': '沃尔玛',
  'great value': '沃尔玛',
  marketside: '沃尔玛',
  aeon: '永旺',
  topvalu: '永旺',
  aldi: '奥乐齐',
  'simply nature': '奥乐齐',
  carrefour: '家乐福',
  auchan: '欧尚',
  'good & gather': 'Target',
  'simple truth': 'Kroger',
  hacendado: 'Mercadona',
  dmbio: 'dm',
  ganten: '百岁山',
  cestbon: '怡宝',
  "c'estbon": '怡宝',
  evian: '依云',
  voss: '芙丝',
  sanpellegrino: '圣培露',
  'san pellegrino': '圣培露',
  'acqua panna': '普娜',
  nongfu: '农夫山泉',
  'nongfu spring': '农夫山泉',
};

const CHAIN_RESTAURANT_BRANDS = new Set([
  '麦当劳',
  '肯德基',
  '汉堡王',
  '必胜客',
  '赛百味',
  '萨莉亚',
  '吉野家',
  '塔斯汀',
  '老乡鸡',
  '达美乐',
  '和府捞面',
  '西贝莜面村',
  '华莱士',
  '海底捞',
  '杨国福',
  '米村拌饭',
  '太二',
  '天好咖啡',
  '全家',
  '罗森',
  '7-11',
  '冰雪皇后',
  '真功夫',
  '永和大王',
  '乡村基',
  '大米先生',
  '遇见小面',
  '南城香',
  '小杨生煎',
  '吉祥馄饨',
  '紫光园',
  '庆丰包子铺',
  '味千拉面',
  '食其家',
  '松屋',
  '一风堂',
  '丸龟制面',
  '阿香米线',
  '费大厨',
  '外婆家',
  '绿茶餐厅',
  '西塔老太太',
  '半天妖',
  '探鱼',
  '蛙来哒',
  '木屋烧烤',
  '德克士',
  '棒约翰',
  '尊宝比萨',
  '昔客堡',
  '博派炸鸡',
  '蓝蛙',
  '沃歌斯',
  'gaga',
  '开市客',
  '马记永',
  '陈香贵',
  '老娘舅',
  '超意兴',
  '点都德',
  '凑凑',
  '巴奴',
  '八合里',
  '宜家',
  '唐恩都乐',
  '普雷特',
  '塔可钟',
]);

/**
 * 餐饮实体店 / 线下连锁门店集合（与商超包装食品品牌区分图标）：
 * 涵盖连锁快餐、中式正餐、茶饮/咖啡门店、烘焙/甜品/卤味/便利店/会员店等实体门店。
 */
const PHYSICAL_STORE_BRANDS = new Set([
  '麦当劳',
  '肯德基',
  '汉堡王',
  '必胜客',
  '赛百味',
  '萨莉亚',
  '吉野家',
  '塔斯汀',
  '老乡鸡',
  '达美乐',
  '和府捞面',
  '西贝莜面村',
  '华莱士',
  '海底捞',
  '山姆',
  '盒马',
  '开市客',
  '冰雪皇后',
  '瑞幸',
  '星巴克',
  '霸王茶姬',
  '喜茶',
  '奈雪的茶',
  '蜜雪冰城',
  '茶百道',
  '古茗',
  '一点点',
  'Manner',
  '库迪',
  '沪上阿姨',
  '书亦烧仙草',
  'CoCo都可',
  '茉莉奶白',
  '天好咖啡',
  '皮爷咖啡',
  '茶颜悦色',
  '乐乐茶',
  '爷爷不泡茶',
  'M Stand',
  '益禾堂',
  '甜啦啦',
  '柠季',
  '林里',
  'Seesaw',
  '周黑鸭',
  '绝味',
  '杨国福',
  '张亮麻辣烫',
  '米村拌饭',
  '太二',
  '真功夫',
  '永和大王',
  '乡村基',
  '大米先生',
  '遇见小面',
  '南城香',
  '小杨生煎',
  '吉祥馄饨',
  '紫光园',
  '庆丰包子铺',
  '味千拉面',
  '食其家',
  '松屋',
  '一风堂',
  '丸龟制面',
  '阿香米线',
  '费大厨',
  '外婆家',
  '绿茶餐厅',
  '西塔老太太',
  '半天妖',
  '探鱼',
  '蛙来哒',
  '木屋烧烤',
  '德克士',
  '棒约翰',
  '尊宝比萨',
  '昔客堡',
  '博派炸鸡',
  '蓝蛙',
  '沃歌斯',
  'gaga',
  '马记永',
  '陈香贵',
  '老娘舅',
  '超意兴',
  '点都德',
  '凑凑',
  '巴奴',
  '八合里',
  '鲍师傅',
  '好利来',
  '巴黎贝甜',
  '多乐之日',
  '面包新语',
  '85度C',
  '元祖',
  '泸溪河',
  '詹记',
  '稻香村',
  '味多美',
  '原麦山丘',
  '满记甜品',
  '鲜芋仙',
  '全家',
  '罗森',
  '7-11',
  '宜家',
  '无印良品',
  '玛莎百货',
  '维特罗斯',
  '乔氏超市',
  '全食超市',
  '唐恩都乐',
  '普雷特',
  '咖世家',
  '塔可钟',
  '胖东来',
  '吾饮良品',
  '沃尔玛',
  '永旺',
  '奥乐齐',
  '家乐福',
  '欧尚',
  '大润发',
  '永辉',
  '麦德龙',
  '大华超市',
  '唐吉诃德',
  '百佳超市',
  '惠康超市',
  'Target',
  'Kroger',
  'Albertsons',
  'Publix',
  'H-E-B',
  'Meijer',
  'Wegmans',
  'Hy-Vee',
  'Sprouts',
  'Food Lion',
  'Giant Food',
  'Giant Eagle',
  'ShopRite',
  'Weis Markets',
  'Schnucks',
  'Winn-Dixie',
  'CVS',
  'Walgreens',
  'Dollar General',
  'Lidl',
  'Tesco',
  "Sainsbury's",
  'Asda',
  'Morrisons',
  'Co-op UK',
  'Iceland',
  'Boots',
  'E.Leclerc',
  'Intermarché',
  'Système U',
  'Casino',
  'Picard',
  'REWE',
  'Edeka',
  'Kaufland',
  'Penny',
  'Netto',
  'dm',
  'Rossmann',
  'Alnatura',
  'Migros',
  'Coop',
  'Mercadona',
  'Dia',
  'Eroski',
  'Esselunga',
  'Conad',
  'Albert Heijn',
  'Jumbo',
  'Delhaize',
  'Colruyt',
  'ICA',
  'Woolworths',
  'Coles',
  'Loblaws',
  'Sobeys',
  'Metro Canada',
  'FairPrice',
  'Emart',
  "Wendy's",
  'Chipotle',
  'Panera Bread',
  'Chick-fil-A',
  'Five Guys',
  'In-N-Out',
  'Panda Express',
  'Wawa',
  'Sheetz',
  'Circle K',
]);

/**
 * 区分实体餐饮/商超门店（store -> 门店精选）与包装食饮品牌（brand -> 品牌好物）。
 * 若条目自带显式 brandKind（如 AI 查询或用户自定义新增的门店/品牌），优先采信显式值。
 */
export function resolveBrandEntityKind(
  brand: string,
  explicitKind?: BrandEntityKind
): BrandEntityKind {
  if (explicitKind === 'store' || explicitKind === 'brand') return explicitKind;
  const raw = brand.trim();
  if (!raw) return 'brand';
  const normalized = BRAND_ALIAS_MAP[raw.toLowerCase()] ?? BRAND_ALIAS_MAP[raw] ?? raw;
  if (PHYSICAL_STORE_BRANDS.has(normalized)) return 'store';
  if (
    /(餐厅|餐馆|饭店|饭馆|面馆|茶饮|茶饮店|奶茶店|饮品店|咖啡|咖啡馆|汉堡|披萨|炸鸡|火锅|烧烤|食堂|烘焙|面包房|甜品店|冰城|茶姬|捞面|拌饭|麻辣烫|烤肉|烤鱼|寿司|拉面馆|会员店|鲜生|菜馆|小厨|商超|超市|便利店|百货|良品|卤味|饼屋|糕点店)$/i.test(
      normalized
    )
  ) {
    return 'store';
  }
  return 'brand';
}

export function resolveFoodEntityKind(
  item: Pick<FoodItem, 'brand' | 'brandKind' | 'name'>
): BrandEntityKind | null {
  const brand = resolveFoodBrand(item);
  if (!brand) return null;
  return resolveBrandEntityKind(brand, item.brandKind);
}

/**
 * 返回食品在食品库中的一级分组：门店精选 / 品牌好物 / 常规食品
 */
export function getFoodLibrarySection(
  item: Pick<FoodItem, 'brand' | 'brandKind' | 'name'>
): FoodLibrarySection {
  const kind = resolveFoodEntityKind(item);
  if (kind === 'store') return '门店精选';
  if (kind === 'brand') return '品牌好物';
  return '常规食品';
}

/**
 * 规范化品牌名称（统一中英文别名，确保同一品牌的产品无论来源如何都聚合在一起）
 */
export function resolveFoodBrand(item: Pick<FoodItem, 'brand' | 'name'>): string | null {
  const raw = (item.brand ?? '').trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();
  return BRAND_ALIAS_MAP[lower] ?? BRAND_ALIAS_MAP[raw] ?? raw;
}

/**
 * 在实体店/品牌分组卡片内展示单品时，去掉重复的前缀（如「梦龙 经典香草脆皮冰淇淋」->「经典香草脆皮冰淇淋」），
 * 同时避免拆断「维他奶」「百事可乐」等连体产品名。
 */
export function stripBrandPrefixFromName(name: string, brand: string): string {
  const cleanName = name.trim();
  const cleanBrand = brand.trim();
  if (!cleanBrand || !cleanName.startsWith(cleanBrand)) return cleanName;
  const rawRest = cleanName.slice(cleanBrand.length);
  if (/^[\s·・\-/:：]+/.test(rawRest)) {
    const rest = rawRest.replace(/^[\s·・\-/:：]+/, '').trim();
    return rest.length >= 2 ? rest : cleanName;
  }
  if (/^牌[\s·・\-/:：]+/.test(rawRest)) {
    const rest = rawRest.replace(/^牌[\s·・\-/:：]+/, '').trim();
    return rest.length >= 2 ? rest : cleanName;
  }
  if (/^(奶|牌|可乐|咖啡|茶饮|餐饮|门店)/.test(rawRest)) {
    return cleanName;
  }
  const rest = rawRest.trim();
  return rest.length >= 2 ? rest : cleanName;
}

/**
 * 将 AI 或历史本地数据中的旧分类（8 分类 / 10 分类 / 6 分类）安全映射至现行 5 大综合分类：
 * 主食菜肴 / 肉蛋蔬果 / 快餐速食 / 乳品饮品 / 零食冰品
 */
export function normalizeFoodLibraryCategory(
  raw?: string,
  itemHint?: Pick<FoodItem, 'id' | 'name' | 'brand' | 'category' | 'isSnack'>
): FoodLibraryCategory | null {
  const v = (raw ?? '').trim();
  if (!v) return null;
  if (VALID_LIBRARY_CATEGORY_SET.has(v)) return v as FoodLibraryCategory;

  const n = itemHint?.name ?? '';
  switch (v) {
    case '主食':
    case '米面主食':
      return itemHint && resolveFoodBrand(itemHint) && CHAIN_RESTAURANT_BRANDS.has(resolveFoodBrand(itemHint)!)
        ? '快餐速食'
        : '主食菜肴';
    case '汤羹':
    case '家常菜肴':
    case '家常汤菜':
      return '主食菜肴';
    case '海鲜':
    case '肉禽':
    case '豆蛋':
    case '肉蛋海鲜':
    case '蔬菜':
    case '水果':
    case '蔬菜水果':
      return '肉蛋蔬果';
    case '乳品':
    case '饮料':
    case '咖啡茶饮':
      return '乳品饮品';
    case '连锁餐饮':
      return '快餐速食';
    case '冰淇淋':
    case '零食糕点':
    case '冰品甜点':
    case '零食':
    case '休闲速食':
      if (/方便面|泡面|辛拉面|火鸡面|合味道|汤达人|螺蛳粉|自热|拉面说|水饺|即食鸡胸|鸡胸肉肠/.test(n)) {
        return '快餐速食';
      }
      return '零食冰品';
    case '日常食材':
      if (/牛奶|鲜奶|牛乳|燕麦奶|酸奶|发酵乳|酪乳|芝士|奶酪|黄油|乳清蛋白|豆浆/.test(n)) return '乳品饮品';
      if (/米|面|薯|土豆|山药|芋头|玉米|南瓜|燕麦|藜麦|魔芋|粉/.test(n)) return '主食菜肴';
      return '肉蛋蔬果';
    default:
      return null;
  }
}

/**
 * 将食品库全部食材与餐品精细归类至 5 大综合分类：
 * 主食菜肴 / 肉蛋蔬果 / 快餐速食 / 乳品饮品 / 零食冰品
 * 与 13 项细分品类做一致性校正，避免「坚果归入乳品饮品」「牛奶硬糖归入乳品」等互相矛盾。
 */
export function getFoodLibraryCategory(item: FoodItem): FoodLibraryCategory {
  const raw = getRawFoodLibraryCategory(item);
  const sub = getFoodSubCategory(item);
  const isDrinkSub = sub === '乳品' || sub === '饮料';
  if (isDrinkSub) return '乳品饮品';
  if (raw === '乳品饮品') {
    if (sub === '零食' || sub === '冰品') return '零食冰品';
    if (sub === '蔬菜' || sub === '水果' || sub === '肉禽' || sub === '海鲜' || sub === '蛋豆') {
      return '肉蛋蔬果';
    }
    return '主食菜肴';
  }
  if ((sub === '零食' || sub === '冰品') && (raw === '主食菜肴' || raw === '肉蛋蔬果')) return '零食冰品';
  return raw;
}

function getRawFoodLibraryCategory(item: FoodItem): FoodLibraryCategory {
  if (item.libraryCategory) {
    const normalized = normalizeFoodLibraryCategory(item.libraryCategory, item);
    if (normalized) return normalized;
  }

  const n = item.name;
  const id = item.id.toLowerCase();
  const brand = resolveFoodBrand(item);

  // 1. 冰淇淋/雪糕归入「零食冰品」（优先判断，避免被连锁快餐/乳品误分）
  if (
    id.startsWith('bp-ic-') ||
    id.startsWith('bp2-ic-') ||
    id.startsWith('bp3-ic-') ||
    /冰淇淋|雪糕|冰棍|棒冰|冰棒|冰砖|甜筒|圣代|花筒|暴风雪|麦旋风|三色杯|碎冰冰/.test(n)
  ) {
    return '零食冰品';
  }

  // 2. 快餐速食（连锁快餐/正餐/便利店鲜食 + 方便面/螺蛳粉/自热锅/品牌水饺/即食鸡胸）
  if (
    (brand && (CHAIN_RESTAURANT_BRANDS.has(brand) || ((brand === '山姆' || brand === '盒马') && !item.isSnack))) ||
    /方便面|泡面|辛拉面|火鸡面|合味道|汤达人|老母鸡汤面|老坛酸菜|红烧牛肉面|螺蛳粉|自热|拉面说|即食鸡胸|鸡胸肉肠|炸鱼薯条|汉堡|披萨|三明治|鸡肉卷|烤肉卷|煎饼果子|鸡蛋灌饼|手抓饼|肉夹馍/.test(
      n
    )
  ) {
    return '快餐速食';
  }

  // 3. 乳品饮品（纯奶/酸奶/奶酪/豆浆 + 现制咖啡茶饮 + 瓶装饮料/微醺酒饮）
  if (
    id.startsWith('dairy-') ||
    id.startsWith('bp-tea-') ||
    id.startsWith('bp2-tea-') ||
    id.startsWith('bp3-tea-') ||
    id.startsWith('bp-drk-') ||
    id.startsWith('bp2-drk-') ||
    id.startsWith('bp3-drk-') ||
    item.category === '饮品' ||
    (/牛奶|鲜奶|牛乳|燕麦奶|酸奶|发酵乳|酪乳|芝士|奶酪|黄油|乳清蛋白|豆浆|豆奶|可乐|雪碧|芬达|七喜|美年达|汽水|气泡水|苏打水|茶饮|奶茶|果茶|柠檬茶|柠檬水|咖啡|美式|拿铁|玛奇朵|馥芮白|澳瑞白|星冰乐|伯牙绝弦|桂馥兰香|花田乌龙|万里木兰|青青糯山|多肉葡萄|杨枝甘露|东方树叶|乌龙茶|绿茶|红茶|普洱|冰红茶|茉莉蜜茶|电解质水|脉动|红牛|东鹏|魔爪|佳得乐|王老吉|凉茶|椰汁|核桃乳|杏仁露|橙汁|果汁|宝矿力|养乐多|旺仔牛奶|AD钙奶|椰子水|啤酒|微醺|酒饮/.test(
      n
    ) &&
      !/披萨|蛋糕|松饼|汉堡|意面|吐司|可颂|饼干|面包|芝士条/.test(n))
  ) {
    return '乳品饮品';
  }

  // 4. 零食冰品（膨化薯片、饼干曲奇、坚果果干、巧克力糖果、卤味肉干、品牌甜品蛋糕）
  if (
    item.isSnack ||
    item.category === '包装零食' ||
    /薯片|玉米片|爆米花|饼干|曲奇|威化|辣条|魔芋爽|海苔|牛肉干|鸡胸肉干|猪肉脯|鸭脖|鸭锁骨|鸭掌|凤爪|小鱼|坚果|瓜子|巧克力|奶糖|软糖|硬糖|仙贝|雪饼|浪味仙|瑞士卷|蛋糕|蛋黄派|巧克力派|法式小面包|铜锣烧|麻薯|沙琪玛|蛋挞|提拉米苏|甜甜圈|泡芙|肉松小贝|半熟芝士|果冻/.test(
      n
    )
  ) {
    return '零食冰品';
  }

  // 5. 主食菜肴（米面谷薯、面点面包 + 家常热菜与汤羹）
  if (
    id.startsWith('soup-') ||
    (/汤|羹|浓汤|部队锅|关东煮|冬阴功|罗宋/.test(n) &&
      !/汤圆|挂面|汤面|拉面|乌冬|米线|馄饨|粉/.test(n)) ||
    /沙拉|宫保|麻婆|鱼香|回锅|梅菜|口水鸡|白切鸡|烤鸭|锅包肉|大盘鸡|地三鲜|番茄炒蛋|青椒肉丝|毛血旺|酸菜鱼|水煮肉|水煮鱼|糖醋|红烧|清蒸|小炒|干煸|辣子鸡|黄焖鸡|咖喱|照烧|寿喜烧|刺身|烤串|羊肉串|烤肉|炸鸡|牛排|炖|焖|煲|白灼/.test(
      n
    ) ||
    /米饭|糙米|黑米|小米|藜麦|粥|面条|拉面|拌面|炒面|肉酱面|油泼面|热干面|小面|冷面|云吞面|牛肉面|意面|意大利面|乌冬|荞麦|挂面|粉条|粉丝|河粉|牛河|米粉|米线|酸辣粉|花甲粉|凉皮|面包|吐司|贝果|法棍|可颂|松饼|燕麦|薏米|青稞|馒头|花卷|窝头|包子|大包|小笼包|生煎|叉烧包|烧麦|水饺|虾饺|煎饺|锅贴|馄饨|肠粉|葱油饼|韭菜盒子|油条|寿司|饭团|拌饭|盖饭|炒饭|肥牛饭|牛丼|叉烧饭|猪脚饭|卤肉饭|亲子丼|鳗鱼饭|海鲜饭|海南鸡饭|波奇饭|年糕|汤圆|粽子|红薯|紫薯|土豆|薯条|山药|芋头|玉米|南瓜|魔芋丝|叻沙/.test(
      n
    )
  ) {
    return '主食菜肴';
  }

  // 6. 肉蛋蔬果（蔬菜菌菇、水果、肉禽、海鲜水产、蛋类与豆制品）
  if (
    id.startsWith('veg-') ||
    id.startsWith('frt-') ||
    id.startsWith('fruit-') ||
    item.category === '蔬果' ||
    item.category === '蛋白质' ||
    /苹果|香蕉|雪梨|梨|桃|李子|西梅|草莓|蓝莓|车厘子|樱桃|橙子|橘子|砂糖橘|柚子|葡萄|西瓜|哈密瓜|甜瓜|芒果|菠萝|凤梨|木瓜|火龙果|石榴|柿子|荔枝|龙眼|桂圆|榴莲|山竹|冬枣|百香果|无花果|桑葚|杨梅|猕猴桃|奇异果|牛油果|圣女果|豆芽|泡菜|西兰花|花菜|菜花|菠菜|生菜|油麦菜|空心菜|菜心|芥蓝|白菜|娃娃菜|油菜|芹菜|韭菜|豆角|四季豆|荷兰豆|豌豆|芦笋|秋葵|丝瓜|苦瓜|冬瓜|西葫芦|黄瓜|西红柿|番茄|茄子|青椒|彩椒|洋葱|萝卜|竹笋|莴笋|莲藕|包菜|甘蓝|香菇|杏鲍菇|金针菇|口蘑|木耳|海带|时蔬|鱼|虾|蟹|蚝|牡蛎|扇贝|花蛤|蛤蜊|蛏子|鲍鱼|海参|鱿鱼|墨鱼|章鱼|三文鱼|金枪鱼|鲈鱼|鳕鱼|巴沙|龙利|青花|鲭鱼|秋刀|带鱼|黄花|草鱼|鲫鱼|多宝|海鲜|鸡蛋|荷包蛋|茶叶蛋|蛋清|鸭蛋|皮蛋|鹌鹑蛋|蛋羹|班尼迪克蛋|玉子烧|豆腐|千张|腐竹|豆干|香干|素鸡|豆花|毛豆|鹰嘴豆|扁豆|红豆|黑豆|黄豆|纳豆|焗豆|鸡|鸭|鹅|猪|牛|羊|肉|排骨|蹄|肝|肠|培根|火腿|叉烧|羊排|牛腩|肥牛/.test(
      n
    )
  ) {
    return '肉蛋蔬果';
  }

  return '主食菜肴';
}

/**
 * 将 AI 或外部来源的品类字符串规范化至 13 项细化品类（不含快餐）：
 * 主食 / 菜肴 / 汤羹 / 蔬菜 / 水果 / 肉禽 / 海鲜 / 蛋豆 / 乳品 / 饮料 / 零食 / 冰品 / 调味
 */
export function normalizeFoodSubCategory(
  raw?: string,
  itemHint?: Pick<FoodItem, 'id' | 'name' | 'brand' | 'category' | 'isSnack'>
): FoodSubCategory | null {
  const v = (raw ?? '').trim();
  if (!v) return null;
  if (VALID_SUB_CATEGORY_SET.has(v)) return v as FoodSubCategory;

  const n = itemHint?.name ?? '';
  switch (v) {
    case '豆蛋':
    case '蛋类':
    case '豆制品':
    case '蛋豆制品':
      return '蛋豆';
    case '水产':
    case '海鲜水产':
    case '鱼虾':
      return '海鲜';
    case '肉蛋':
    case '肉类':
    case '肉蛋海鲜':
    case '肉蛋蔬果':
      if (/鱼|虾|蟹|贝|蚝|鱿鱼|海参|海鲜/.test(n)) return '海鲜';
      if (/蛋|豆腐|豆干|腐竹|豆/.test(n)) return '蛋豆';
      if (/菜|菇|笋|藕|瓜|椒|茄|萝卜|西兰花/.test(n)) return '蔬菜';
      if (/果|莓|蕉|桃|梨|橙|橘|柚|枣|榴莲|苹果/.test(n)) return '水果';
      return '肉禽';
    case '蔬菜菌菇':
      return '蔬菜';
    case '鲜果':
    case '蔬菜水果':
      return /菜|菇|笋|藕|萝卜|芹|菠菜|生菜|西兰花|黄瓜|番茄/.test(n) ? '蔬菜' : '水果';
    case '米面':
    case '米面主食':
    case '主食谷薯':
    case '面包':
    case '面点':
    case '主食菜肴':
      if (/汤|羹/.test(n) && !/汤圆|汤面|拉面|米线/.test(n)) return '汤羹';
      if (/炒|炖|焖|烤|红烧|清蒸|沙拉|宫保|麻婆|鱼香|酸菜鱼|水煮/.test(n)) return '菜肴';
      return '主食';
    case '家常菜':
    case '家常菜肴':
    case '家常汤菜':
    case '热菜':
    case '熟食':
      return /汤|羹/.test(n) && !/汤圆|汤面/.test(n) ? '汤羹' : '菜肴';
    case '快餐':
    case '快餐速食':
    case '快餐外食':
    case '连锁餐饮':
    case '速食':
      if (/冰淇淋|雪糕|圣代|甜筒|麦旋风|暴风雪/.test(n)) return '冰品';
      if (/薯条|薯角|蛋挞|派|鸡米花|甜品|蛋糕|曲奇/.test(n)) return '零食';
      if (/咖啡|拿铁|美式|可乐|雪碧|奶茶|果茶|柠檬茶|饮/.test(n)) return '饮料';
      if (/汤|羹|关东煮|锅底/.test(n) && !/汤面|拉面|汤达人/.test(n)) return '汤羹';
      if (/汉堡|鸡腿堡|牛肉堡|鱼堡|皇堡|巨无霸|披萨|比萨|三明治|卷|帕尼尼|饭|面|粉|饺|包|饼|寿司|饭团|便当|塔可|热狗|吐司|可颂|贝果/.test(n)) {
        return '主食';
      }
      return '菜肴';
    case '乳品饮品':
    case '奶制品':
      return /牛奶|鲜奶|牛乳|酸奶|奶酪|芝士|干酪|黄油|豆浆|豆奶|燕麦奶|奶粉|蛋白粉|养乐多|乳酸菌/.test(n)
        ? '乳品'
        : '饮料';
    case '饮品':
    case '茶饮':
    case '咖啡茶饮':
    case '饮料茶咖':
    case '酒饮':
      return '饮料';
    case '冰淇淋':
    case '雪糕':
    case '冰品甜点':
      return /冰淇淋|雪糕|冰棍|棒冰|甜筒|圣代|冰沙|刨冰/.test(n) ? '冰品' : '零食';
    case '零食冰品':
    case '零食糕点':
    case '包装零食':
    case '休闲速食':
    case '烘焙':
    case '甜品':
    case '坚果':
      return /冰淇淋|雪糕|冰棍|棒冰|甜筒|圣代|暴风雪|麦旋风/.test(n) ? '冰品' : '零食';
    case '调料':
    case '调味料':
    case '调味配料':
    case '酱料':
    case '油脂':
      return '调味';
    default:
      return null;
  }
}

/** 去掉末尾括号备注与容量规格（如「（35g装）」「180ml包」），用于判断名称的实际品类词尾 */
function stripTrailingSpec(name: string): string {
  let s = name.trim();
  for (let i = 0; i < 4; i++) {
    const next = s
      .replace(/[（(][^（()）]*[）)]\s*$/, '')
      .replace(
        /[\s\-–]*(?:\d+\s*[x×]\s*)?[\d.]+\s*(?:ml|毫升|l|升|g|克|kg|千克|oz)\s*[装包瓶盒罐袋杯]?\s*$/i,
        ''
      )
      .trim();
    if (next === s) break;
    s = next;
  }
  return s;
}

/** 名称以饮品/液态乳品词结尾（如「巧克力牛奶」「燕麦曲奇拿铁」）——中文品名以词尾为本体 */
const DRINK_TAIL_RE =
  /(?:奶|牛乳|羊乳|豆浆|米浆|核桃乳|核桃露|杏仁露|巴旦木露|椰汁|发酵乳|乳酸菌|乳饮料|乳饮品|奶昔|乳茶|烤奶|拿铁|摩卡|美式|咖啡|卡布奇诺|玛奇朵|热巧克力|热可可|可可饮|饮料|饮品|果汁|汁|茶|汽水|可乐|苏打水|气泡水|矿泉水|纯净水|天然水|白开水|凉白开|温开水|冰水|熟水|山泉水|蒸馏水|泉水|喝开水|神纤水|饮用水|电解质水|汤力水|酸梅汤|啤酒|酒|养乐多|开菲尔|甘露|纤体瓶)$/;
/** 饮品词 + 口味后缀（如「牛奶奶昔荷兰巧克力味」） */
const DRINK_FLAVOR_TAIL_RE =
  /(?:奶昔|牛奶|酸奶(?!油)|豆奶|豆浆|饮料|饮品|奶茶|咖啡|拿铁|茶|汽水|发酵乳)[\u4e00-\u9fa5]{0,6}味$/;
/** 明确的固态包装零食（糖果/饼干/威化/坚果/膨化等），优先于「牛奶」「茶」等口味词 */
const STRONG_SOLID_SNACK_RE =
  /硬糖|软糖|奶糖|(?<!无|0|零|低|少)糖果|棒棒糖|口香糖|薄荷糖|汽水糖|果仁糖|牛轧糖|太妃糖|水果糖|润喉糖|夹心糖|酥糖|奶片|威化|饼干|曲奇|薯片|玉米片|玉米棒|爆米花|仙贝|雪饼|蛋卷|沙琪玛|半熟芝士|奶贝|小贝|瑞士卷|蛋黄酥|蛋黄派|巧克力派|巧克力豆|巧克力棒|巧克力块|巧克力球|松露巧克力|巧克力松露|坚果|核桃仁|腰果|巴旦木(?!露)|开心果|夏威夷果|碧根果|榛子仁|花生米|瓜子|锅巴|辣条|果冻|布丁|蜜饯|果干/;
/** 明确的固态正餐/烘焙/菜品词：含「绿茶」「咖啡」等饮品关键词但不以饮品词结尾时，不应判为饮料 */
const SOLID_FOOD_WORD_RE =
  /烤鸡|烤肉|裹虾|鸡|鸭|虾|(?<!多)肉|鱼|饭|面|粥|饺|汤包|贝果|堡|卷|饼|酥|曲奇|燕麦|麦片|蛋糕|面包|吐司|可颂|帕尼尼|三明治|豆腐|沙拉|热狗|便当|牛排|香米|长粒米|白米|米$|红薯|紫薯|土豆|苹果$|鹰嘴豆泥|芥末|橄榄|洋蓟|蔬菜|核桃(?!乳|露)|杏仁(?!露|奶)|花生|奇亚籽|黑豆|干酪|奶酪|芝士片|酱$|蛋$|干$|粉(?!色|红)$/;
/** 烘焙主食/谷物：即便含巧克力或坚果也不走「零食」快速归类 */
const BAKERY_CEREAL_RE = /面包|吐司|贝果|可颂|牛角|欧包|餐包|麦片|燕麦片|烤燕麦|谷物圈/;
/** 主食/正餐/速食面点：不得被包装零食或调味规则误吞 */
const INSTANT_MEAL_RE =
  /方便面|泡面|拉面|辛拉面|火鸡面|汤达人|拉面范|螺蛳粉|酸辣粉|通心粉|千层面|意面|意大利面|汉堡|鸡腿堡|牛肉堡|芝士堡|牛堡|鸡堡|鱼堡|虾堡|皇堡|三明治|披萨|比萨|全餐|套餐|便当|八宝粥|蒸饺|水饺|饺子|煎饺|锅贴|馄饨|抄手|汤包|小笼包|包子|馒头|花卷|烧麦/;
/** 现制茶饮/咖啡连锁品牌（其饮品即使含「芝士」「多肉」「桃桃」也归饮料，不含冰品/烘焙） */
const TEA_COFFEE_STORE_BRANDS = new Set([
  '喜茶',
  '奈雪的茶',
  '古茗',
  '霸王茶姬',
  '茶百道',
  '蜜雪冰城',
  '一点点',
  'CoCo都可',
  '书亦烧仙草',
  '沪上阿姨',
  '茶颜悦色',
  '益禾堂',
  '柠季',
  '茉莉奶白',
  '乐乐茶',
  '瑞幸',
  '星巴克',
  '库迪',
  'Manner',
  '天好咖啡',
  '咖世家',
]);
/** 瓶装/罐装饮品专用品牌（低热量饮品默认归饮料，排除明确固体跨界品类） */
const PURE_DRINK_BRANDS = new Set([
  '可口可乐',
  '百事',
  '魔爪',
  '红牛',
  '三得利',
  '麒麟',
  '脉动',
  '佳得乐',
  '宝矿力水特',
  '王老吉',
  '加多宝',
  '北冰洋',
  '汇源',
  '百佳饮品',
  '科罗娜',
  '道地',
  '农夫山泉',
  '元气森林',
  '东鹏',
  '屈臣氏',
  '天地壹号',
  '大窑',
  '乌苏啤酒',
  '锐澳',
  '怡宝',
  '东方树叶',
  '三顿半',
  '隅田川',
  '永璞',
  '阳光',
  '百岁山',
  '景田',
  '昆仑山',
  '依云',
  '纯悦',
  '冰露',
  '恒大冰泉',
  '名仁',
  '圣培露',
  '普娜',
  '芙丝',
  '泉阳泉',
  '润田',
  '天地精华',
  '巴黎水',
  '娃哈哈',
  '椰树',
]);
/** 糖果/巧克力/膨化/饼干/坚果等零食核心品牌（高热量条目即便含「牛奶」「酸奶」「可乐」「拿铁」「绿茶」「芝士」等口味词，本体仍是零食） */
const CONFECTIONERY_SNACK_BRANDS = new Set([
  '阿尔卑斯',
  '大白兔',
  '乐事',
  '奥利奥',
  '多力多滋',
  '品客',
  '奇多',
  '哈瑞宝',
  '莱家',
  '瑞士莲',
  '妙卡',
  '吉百利',
  '费列罗',
  '歌帝梵',
  '健达',
  '瑞特斯波德',
  '好时',
  '德芙',
  '士力架',
  'M豆',
  '麦维他',
  '趣多多',
  '百草味',
  '三只松鼠',
  '好丽友',
  '卫龙',
  '洽洽',
  '徐福记',
  '盐津铺子',
  '甘源',
  '有友',
  '黄飞红',
  '王小卤',
  '良品铺子',
  '来伊份',
  '可比克',
  '妙脆角',
  '上好佳',
  '卡乐比',
  '格力高',
]);

function getSubCategoryMatchName(item: FoodItem): string {
  const brand = resolveFoodBrand(item);
  let n = item.name;
  if (brand) n = stripBrandPrefixFromName(n, brand);
  if (item.brand && item.brand !== brand) n = stripBrandPrefixFromName(n, item.brand);
  return n;
}

/**
 * 将任意食品条目精确归类至 13 项细化品类（主食/菜肴/汤羹/蔬菜/水果/肉禽/海鲜/蛋豆/乳品/饮料/零食/冰品/调味）
 */
export function getFoodSubCategory(item: FoodItem): FoodSubCategory {
  if (item.subCategory && VALID_SUB_CATEGORY_SET.has(item.subCategory)) {
    return item.subCategory;
  }

  const brand = resolveFoodBrand(item);
  const n = getSubCategoryMatchName(item);
  const id = item.id.toLowerCase();
  const core = stripTrailingSpec(n);
  const kcal = item.per100g?.kcal ?? 0;
  const drinkTail = DRINK_TAIL_RE.test(core);
  // 真实液态饮品/乳品能量密度上限：除浓缩/糖浆/酒/奶油/炼乳外，>=200 kcal/100g 绝非即饮液体
  const isLikelyLiquidDrink =
    (drinkTail || DRINK_FLAVOR_TAIL_RE.test(core)) &&
    (kcal < 200 || /炼乳|奶油|椰浆|酒|糖浆|浓缩/.test(core));

  // 1. 冰品（「冰淇淋红茶」「冰淇淋化了风味酸奶」等以饮品词结尾及「圣代糖浆」等酱汁除外）
  if (
    id.startsWith('bp-ic-') ||
    id.startsWith('bp2-ic-') ||
    id.startsWith('bp3-ic-') ||
    (/冰淇淋|冰激凌|雪糕|冰棍|棒冰|冰棒|冰砖|甜筒|圣代|新地|花筒|暴风雪|麦旋风|三色杯|碎冰冰|刨冰|绵绵冰|冰沙|冻酸奶/.test(
      n
    ) &&
      !/糖浆$|酱$|淋酱$/.test(core) &&
      (!isLikelyLiquidDrink ||
        (/冰淇淋|雪糕|冻酸奶/.test(core) && !/(?:红茶|绿茶|乌龙|奶茶|拿铁|咖啡|酸奶)$/.test(core))))
  ) {
    return '冰品';
  }

  // 1.2 现制茶饮/咖啡门店饮品优先：含「芝士/去芝士/多肉/桃桃/芒芒/甘露」的门店杯装饮品归「饮料」
  if (
    (id.startsWith('bp-tea-') ||
      id.startsWith('bp2-tea-') ||
      id.startsWith('bp3-tea-') ||
      (brand &&
        TEA_COFFEE_STORE_BRANDS.has(brand) &&
        item.category === '饮品' &&
        kcal < 160 &&
        !/蛋糕|面包|吐司|可颂|贝果|三明治|帕尼尼|饼干|曲奇|沙拉|卷$|派$|瑞士卷|蛋挞|松饼|坚果|碧根果|酸奶|奶昔|燕麦|麦片|鹰嘴豆泥|蔬菜/.test(
          core
        ))) &&
    !/冰淇淋|雪糕|圣代|新地|甜筒|暴风雪|麦旋风/.test(core)
  ) {
    return '饮料';
  }

  // 1.3 明确调味品/酱料/油脂/香辛料/食盐/食糖优先于零食/肉禽/蔬果/主食兜底
  //     优先按中文词尾本体精确匹配（如「凯撒沙拉酱」「牛排调味料」「植物油」「蒜香抹酱」「海天 招牌黄豆酱」），
  //     避免把含海盐/蜂蜜/辣酱修饰语的实体食物（如「海盐焦糖酸奶」「海盐红薯炸薯条」「北非辣酱白米」）错归调味。
  const CONDIMENT_TAIL_RE =
    /(?:酱油|老抽|生抽|头抽|味极鲜|蚝油|耗油|陈醋|米醋|香醋|果醋|白醋|红酒醋|白酒醋|黑醋|红醋|料酒|沙拉酱|沙拉汁|黑椒汁|照烧汁|烧烤汁|蛋黄酱|美乃滋|千岛酱|凯撒酱|油醋汁|芝麻酱|花生酱|巴旦木酱|杏仁酱|腰果酱|葵花籽酱|坚果酱|番茄酱|番茄沙司|意面酱|意式番茄酱|披萨酱|辣椒酱|甜辣酱|水牛城辣酱|北非辣酱|塔可酱|塔塔酱|牛排酱|鸡翅酱|肉汁酱|豆瓣酱|黄豆酱|大豆酱|甜面酱|海鲜酱|沙爹酱|叉烧酱|排骨酱|照烧酱|黑椒酱|烧烤酱|烤肉酱|莎莎酱|萨尔萨酱|牛油果酱|鳄梨酱|鹰嘴豆泥|青酱|罗勒酱|奶油白酱|味噌酱|蘸酱|抹酱|涂抹酱|风味淋酱|调味酱|调味料|调味汁|调味粉|调味盐|腌料|腌料粉|腌肉酱汁|调料|香料|香辛料|鸡精|味精|蚝汁|咖喱块|火锅底料|汤底|汤料|高汤块|浓汤宝|本达志|香油|麻油|橄榄油|菜籽油|花生油|玉米油|葵花籽油|牛油果油|椰子油|大豆油|植物油|食用油|调和油|色拉油|起酥油|喷雾油|猪油|糖浆|枫糖浆|蜂蜜|果酱|蓝莓酱|草莓酱|果冻酱|果粒酱|酸甜果酱|柑橘果酱|酸黄瓜酱|芥末酱|黄芥末|蜂蜜芥末|辣根芥末|芥末|蒜蓉酱|沙茶酱|黑豆酱|腐乳|辣椒面|辣椒粉|洋葱粉|蒜粉|大蒜粉|番茄粉|姜粉|肉桂粉|胡椒粉|孜然粉|咖喱粉|五香粉|蒜末|海盐|食盐|海盐片|芹菜盐|牛排盐|蒜盐|洋葱盐|岩盐|粉盐|白盐|盐|红糖|白糖|白砂糖|绵白糖|冰糖|蔗糖|红糖粉|蜂蜜粉|糖霜|代糖甜味剂|风味香精|酱膏|巧克力酱|榛子酱|焦糖酱|棕酱|辣酱|酸奶油酱|酱汁)$/;
  if (
    ((CONDIMENT_TAIL_RE.test(core) &&
      !/^(?:.*(?:芝士|奶酪).*抹酱|.*虾蛋黄酱|.*天地壹号.*)$/.test(core)) ||
      (/苹果醋$/.test(core) && kcal <= 35 && !/天地壹号|果醋饮|饮品|饮料/.test(n)) ||
      (/酱油|老抽|生抽|头抽|味极鲜|蚝油|耗油|陈醋|米醋|香醋|果醋|料酒|沙拉酱|蛋黄酱|千岛酱|凯撒酱|油醋汁|芝麻酱|花生酱|番茄酱|番茄沙司|意面酱|辣椒酱|辣油|豆瓣酱|黄豆酱|大豆酱|甜面酱|海鲜酱|叉烧酱|排骨酱|照烧酱|黑椒酱|烧烤酱|烤肉酱|莎莎酱|萨尔萨酱|牛油果酱|鳄梨酱|鹰嘴豆泥|蘸料|蘸酱|抹酱|涂抹酱|调味料|调味酱|调味汁|调料|香辛料|鸡精|味精|蚝汁|咖喱块|火锅底料|汤底|汤料|本达志|香油|橄榄油|菜籽油|花生油|玉米油|葵花籽油|牛油果油|猪油|椰子油|大豆油|植物油|食用油|糖浆|西罗普|纯蜂蜜|天然蜂蜜|果酱|塔可酱|芥末酱|蒜蓉酱|沙茶酱|黑豆酱|腐乳|腌料|辣椒面|辣椒粉|洋葱粉|胡椒粉|五香粉|蒜末|巧克力酱|榛子酱|斯基皮|棕酱|辣酱|火酱|塔玛丽|酸奶油酱/.test(
        core
      ) &&
        !/吐司|面包|蛋糕|饼干|曲奇|脆饼|威化|披萨|意面|直面|宽面|细面|意大利面|通心粉|千层面|拌面|拉面|汤面|炒面|炒饭|盖饭|米饭|白米|糙米|汉堡|三明治|卷|肉丸|鸡(?!尾酒|精)|牛(?!油果)|猪|鱼|虾|排骨|火腿|培根|香肠|酸奶|冻酸奶|牛奶|奶酪|芝士|冰淇淋|雪糕|沙拉(?!酱)|柠檬|柚子|奶茶|拿铁|汽水|饮料|饮品|螺蛳粉|米线|酸辣粉|苹果醋|薯片|薯条|薯卷|爆米花|坚果|花生(?!酱|油)|巴旦木|杏仁|腰果|核桃|味$/.test(
          core
        )))
  ) {
    return '调味';
  }

  // 1.5 固态包装零食优先：「牛奶硬糖」「牛奶巧克力」「瑞士莲林多牛奶」「哈瑞宝快乐可乐」不得因口味词误入乳品/饮料
  if (!isLikelyLiquidDrink && !BAKERY_CEREAL_RE.test(core) && !INSTANT_MEAL_RE.test(core)) {
    if (STRONG_SOLID_SNACK_RE.test(n)) return '零食';
    if (
      !DRINK_FLAVOR_TAIL_RE.test(core) &&
      /巧克力/.test(n) &&
      !/巧克力酱|西罗普|糖浆|热巧克力|热可可|可可饮|蛋白粉|(?:牛奶|酸奶|豆奶|燕麦奶|椰奶|奶昔)$/.test(core) &&
      !(item.category === '饮品' && kcal < 160)
    ) {
      return '零食';
    }
    // 高热量热可可棉花糖/糖巧类（>=250kcal且不含冲调粉词）归零食
    if (/热可可|热巧克力/.test(core) && kcal >= 250 && !/粉|速溶|预拌|冲调|冲泡|胶囊/.test(core)) {
      return '零食';
    }
    // 零食/糖巧品牌的高热量产品（如「吉百利 牛奶」「莱家 抹茶绿茶」「乐事 酸奶油洋葱味」「品客 芝士奶酪」「奇多 白切达干酪」）
    if (
      brand &&
      CONFECTIONERY_SNACK_BRANDS.has(brand) &&
      kcal >= 180 &&
      !/可可粉|热可可|通心粉|酱|油$|糖浆|西罗普|面包|吐司|可颂|麦片|燕麦/.test(core)
    ) {
      return '零食';
    }
  }

  // 1.6 条目自带「零食」元数据且名称并非液态饮品/主食/烘焙时，采信元数据（如「芝士海盐卷」「芝士蛋黄酥」）
  if (
    (item.libraryCategory === '零食冰品' || item.category === '包装零食') &&
    !isLikelyLiquidDrink &&
    !BAKERY_CEREAL_RE.test(core) &&
    !INSTANT_MEAL_RE.test(core) &&
    !/汤|羹/.test(core)
  ) {
    return '零食';
  }

  // 2. 汤羹（先于饮料判断，避免“绿豆汤/银耳羹/蛤蜊浓汤”被饮品或美式误收；排除「酸梅汤」「汤力水」）
  if (
    id.startsWith('soup-') ||
    (/汤|羹|浓汤|煲汤|罗宋|冬阴功|味噌汤|味增汤|部队锅|关东煮|锅底|羊汤|鸡汤|鱼汤|排骨汤|菌菇汤|酸辣汤|蛋花汤|紫菜汤|玉米羹|银耳.*羹|酒酿圆子/.test(
      core
    ) &&
      !/酸梅汤|汤力水|汤圆|挂面|汤面|拉面|乌冬|米线|馄饨|粉|方便面|泡面|牛肉面|鸡汤面|汤包|灌汤|汤达人|粉条|汤料|汤底/.test(
        core
      ))
  ) {
    return '汤羹';
  }

  // 3. 乳品（牛奶、酸奶、奶酪、植物奶、蛋白粉、咖啡伴侣等，排除烘焙/餐食/茶咖/糖果/薯片酸奶油味）
  const endsWithYogurtOrMilk =
    /(?:酸奶|发酵乳|牛乳|牛奶|纯奶|鲜奶|豆浆|豆奶|燕麦奶|椰奶|核桃乳|核桃露|杏仁露|巴旦木露|养乐多|奶昔|开菲尔|蛋白粉|乳清蛋白|蛋白奶油粉|咖啡伴侣|奶精)$/.test(
      core
    );
  if (
    id.startsWith('dairy-') ||
    /咖啡伴侣|奶精|乳清蛋白|蛋白粉|蛋白奶油粉|蛋白饮品预拌粉|蛋白奶昔/.test(core) ||
    (/牛奶|鲜奶|牛乳|纯奶|纯鲜乳|酸奶(?!油)|酸奶油$|发酵乳|酪乳|优格|优酪乳|奶酪|芝士|干酪|乳酪|黄油|稀奶油|淡奶油|鲜奶油|炼乳|奶粉|豆浆|豆奶|燕麦奶|椰奶|杏仁奶|核桃乳|核桃露|杏仁露|巴旦木露|椰乳|巴氏奶|旺仔牛奶|AD钙奶|养乐多|乳酸菌|益力多|奶昔|简醇|安慕希|纯甄|特仑苏|金典|悦鲜活|每日鲜语|开菲尔/.test(
      core
    ) &&
      !(brand && CONFECTIONERY_SNACK_BRANDS.has(brand) && kcal >= 200) &&
      !/披萨|比萨|蛋糕|松饼|汉堡|堡|意面|直面|宽面|细面|通心粉|千层面|意式小饺|小饺|饺子|米饭|粉丝|吐司|可颂|饼干|脆饼|曲奇|面包|薯片|泡芙|蛋挞|甜甜圈|芝士条|奶糖|硬糖|软糖|(?<!无|0|零|低|少)糖果|棒棒糖|巧克力(?!.*(?:奶|奶昔|饮|豆浆)$)|威化|奶茶|拿铁|咖啡|三明治|帕尼尼|贝果|鸡肉卷|热狗|鸡片|鸡块|鸡排|火鸡肉|意式辣肠|花椰菜|汤$|燕麦脆|燕麦片|烤燕麦|麦片|面包圈|拉面|牛角|丼|蜗牛|沙拉|玉米片|玉米棒|奶贝|小贝|馒头|粥|欧包|奶酪包|芝士包|沙琪玛|蛋卷|蛋黄酥|酥|鸡蛋卷|海盐卷|布丁|双皮奶|去芝士|芝芝/.test(
        core
      ) &&
      (endsWithYogurtOrMilk || !/雪糕|冰淇淋|冻酸奶/.test(core)))
  ) {
    return '乳品';
  }

  // 4. 饮料（现制咖啡茶饮、瓶装饮料、果汁、酒饮、冲泡茶饮）
  //    「绿茶烤鸡」「咖啡坚果烤燕麦」「开市客牛排条」「山姆核桃」等固态食物绝不计入饮料
  const isDilutedInstantDrink =
    /(?:冲调|冲泡)/.test(n) && kcal < 120 && /咖啡|拿铁|抹茶|茶|饮/.test(n);
  const solidFoodBody = !isLikelyLiquidDrink && !isDilutedInstantDrink && SOLID_FOOD_WORD_RE.test(core);
  if (
    isDilutedInstantDrink ||
    id.startsWith('bp-drk-') ||
    id.startsWith('bp2-drk-') ||
    id.startsWith('bp3-drk-') ||
    (brand &&
      PURE_DRINK_BRANDS.has(brand) &&
      kcal < 140 &&
      !solidFoodBody &&
      !/豆腐|咖喱|糖|饼|薯|面|饭|饺|肉|鸡|牛|猪|鱼|虾|酱|盐/.test(core)) ||
    (item.category === '饮品' &&
      !solidFoodBody &&
      (kcal < 180 || /酒|威士忌|伏特加|朗姆|白兰地|浓缩|糖浆|速溶|三合一|预混|奶茶溶|咖啡粉|抹茶粉/.test(core))) ||
    (!solidFoodBody &&
      (kcal < 180 ||
        /酒|威士忌|伏特加|朗姆|白兰地|浓缩|速溶|三合一|预混|奶茶溶|(?:热可可|热巧克力).*(?:粉|预拌|速溶|冲调|冲泡)/.test(
          core
        )) &&
      (/可乐|雪碧|芬达|七喜|美年达|激浪|汽水|气泡水|苏打水|汤力水|酸梅汤|矿泉水|纯净水|冰露|白开水|凉白开|温开水|冰水|开水|天然水|山泉水|熟水|饮用水|蒸馏水|泉水|长白雪|涵养泉|喝开水|神纤水|大麦茶|菊花茶|蜂蜜水|淡盐水|茶饮|冰茶|奶茶|果茶|轻乳茶|烤奶|柠檬茶|柠檬水|C\.C柠檬|咖啡|冰美式|热美式|美式咖啡|黑咖啡|拿铁|摩卡|卡布奇诺|玛奇朵|馥芮白|澳瑞白|星冰乐|伯牙绝弦|桂馥兰香|花田乌龙|万里木兰|青青糯山|多肉葡萄|多肉芒芒|多肉桃桃|杨枝甘露|甘露|纤体瓶|鲜萃轻轻|东方树叶|纯喫茶|乌龙茶|绿茶|红茶|白茶|花茶|花草茶|茉莉花茶|茉莉蜜茶|普洱|冰红茶|凉茶|王老吉|加多宝|电解质水|脉动|红牛|东鹏|魔爪|佳得乐|宝矿力|椰子水|椰汁|橙汁|桃汁|苹果汁|葡萄汁|芒果汁|西柚汁|蔓越莓汁|蓝莓汁|石榴汁|樱桃汁|柠檬汁|青柠汁|番茄汁|胡萝卜汁|菠萝汁|梨汁|西瓜汁|百香果汁|果蔬汁|蔬果汁|果汁|果饮|果昔|气泡饮|苹果醋|啤酒|微醺|微醉|强零|高球|高杯|葡萄酒|白酒|清酒|米酒|果酒|梅酒|酒饮|饮品|饮料|解茶|胶原蛋白肽饮|抹茶粉冲泡|热巧克力|热可可|可可饮/.test(
        core
      ) ||
        /(?:汁|冰茶|饮品|饮料|果昔)$/.test(core)) &&
      !/酱汁|沙拉汁|黑椒汁|照烧汁|烧烤汁|油醋汁|调味汁|腌肉酱汁|肉汁|汤汁|卤汁|鲍汁|茶叶蛋|茶树菇|茶干|蛋糕|饼干|硬糖|软糖|奶糖|(?<!无|0|零|低|少)糖果|棒棒糖|口香糖|薄荷糖|棉花糖|面包|松饼|冰淇淋|雪糕|茶泡饭|茶香鸡|柠檬鸡|橙汁排骨|披萨|汉堡/.test(
        core
      ))
  ) {
    return '饮料';
  }

  // 5. 主食（优先拦截明确主食/全餐/千层面/通心粉/汉堡/方便面，避免被零食的「千层」「松饼」误收）
  if (INSTANT_MEAL_RE.test(core)) {
    return '主食';
  }

  // 6. 零食（膨化、饼干、巧克力糖果、坚果果干、肉干卤味零食、蛋糕烘焙甜品、炸薯条/鸡米花等）
  if (
    (/薯片|薯条|薯角|薯卷|玉米片|爆米花|锅巴|干脆面|点心面|饼干|脆饼|曲奇|威化|苏打饼|消化饼|蛋卷|蛋酥|薄脆|米饼|米果|仙贝|雪饼|浪味仙|小馒头|百力滋|百奇|辣条|魔芋爽|海苔|紫菜脆|牛肉干|猪肉脯|鸡胸肉干|火鸡肉干|鸭脖|鸭锁骨|鸭掌|鸭翅|鸭舌|卤鸡爪|凤爪|小鱼干|鱿鱼丝|鳕鱼丝|脆骨肠|炸猪皮|猪皮脆|坚果|核桃仁|核桃$|巴旦木|杏仁|腰果|开心果|碧根果|夏威夷果|榛子|松子|板栗|瓜子|葵花籽|南瓜籽|西瓜籽|水煮花生|花生米|花生|奇亚籽|果干|芒果干|葡萄干|蔓越莓干|红薯干|柿饼|桂圆干|阿胶枣|蜜饯|话梅|山楂|巧克力|黑巧|白巧|麦丽素|M豆|士力架|脆香米|奶糖|软糖|硬糖|棒棒糖|口香糖|薄荷糖|(?<!无|0|零|低|少)糖果|果冻|布丁|双皮奶|龟苓膏|烧仙草|芋圆|冰粉|凉糕|蛋糕|瑞士卷|千层(?!面)|慕斯|提拉米苏|芝士蛋糕|蛋黄派|巧克力派|苹果派|香芋派|樱桃派|南瓜派|碧根果派|铜锣烧|麻薯|雪媚娘|大福|蛋挞|泡芙|马卡龙|甜甜圈|华夫饼|松饼|玛芬|麦芬|司康|沙琪玛|蛋黄酥|酥饼|月饼|绿豆糕|凤梨酥|老婆饼|肉松小贝|虎皮卷|可露丽|拿破仑|布朗尼|牛轧糖|双趣蛋|鸡米花|洋葱圈|芝士棒|燕麦脆|谷物棒|能量棒|蛋白棒|零食棒|坚果棒|肉干棒|牛肉棒|动物饼|脆片|脆条|膨化|休闲零食|棉花糖/.test(
      core
    ) &&
      !/炸鱼薯条|烤燕麦|燕麦片|麦片|花生油|花生酱|山核桃木|鲜肉酥饼|面$|饭$|汤$|粥$/.test(core)) ||
    item.category === '包装零食'
  ) {
    return '零食';
  }

  // 7. 主食（米面谷薯、面点、面包吐司、汉堡披萨三明治、方便面螺蛳粉、盖饭寿司便当等）
  if (
    /米饭|糙米|黑米|小米|香米|长粒米|白米|藜麦|麦片|燕麦|薏米|青稞|高粱|杂粮|粥|稀饭|面条|挂面|阳春面|拉面|拌面|炒面|肉酱面|油泼面|热干面|小面|冷面|云吞面|牛肉面|担担面|炸酱面|刀削面|烩面|焖面|汤面|杯面|碗面|干面|鸡蛋面|肥牛面|排骨面|海鲜面|海鲜味面|软骨面|鸡汤面|炖鸡面|香菜面|车仔面|意面|意粉|意大利面|直面|宽面|细面|蝴蝶面|斜管面|贝壳面|螺旋面|通心粉|千层面|乌冬|荞麦面|方便面|泡面|辛拉面|火鸡面|合味道|汤达人|拉面范|拉面说|螺蛳粉|酸辣粉|花甲粉|米粉|米线|河粉|牛河|肠粉|凉皮|粉条|粉丝|魔芋丝|馒头|花卷|窝头|发糕|包子|大包|小笼包|生煎|叉烧包|奶黄包|红豆沙包|豆沙包|刈包|烧麦|水饺|饺子|意式小饺|小饺|虾饺|煎饺|锅贴|春卷|馄饨|抄手|云吞|葱油饼|手抓饼|煎饼果子|鸡蛋灌饼|肉夹馍|韭菜盒子|馅饼|鲜肉酥饼|烧饼|烤冷面|油条|麻球|汉堡|鸡腿堡|牛肉堡|芝士堡|培根堡|蘑菇堡|牛堡|鸡堡|鱼堡|虾堡|猪柳堡|皇堡|巨无霸|三明治|帕尼尼|鸡肉卷|牛肉卷|烤肉卷|牛油果卷|卷饼|塔可|披萨|比萨|面包|吐司|贝果|法棍|可颂|牛角包|餐包|碱水|恰巴塔|列巴|佛卡夏|热狗|寿司|包饭|饭团|手卷|拌饭|盖饭|炒饭|焗饭|烩饭|煲仔饭|肥牛饭|牛肉饭|嫩牛饭|鸡腿饭|鸡腿肉饭|鸡肉饭|排骨饭|猪肉饭|扣肉饭|滑蛋饭|烧肉饭|牛丼|叉烧饭|猪脚饭|卤肉饭|亲子丼|鳗鱼饭|海鲜饭|海南鸡饭|波奇饭|咖喱饭|便当|套餐|全餐|年糕|汤圆|元宵|粽子|红薯|紫薯|地瓜|番薯|土豆|马铃薯|山药|芋头|玉米|南瓜|藕粉|面粉|小麦粉|全麦粉|荞麦粉|玉米粉|糯米粉|黑豆粉|谷物粉|叻沙/.test(
      core
    ) ||
    (/(?:饭|面|堡)$/.test(core) && !/辣椒面|五香面|胡椒面|城堡/.test(core))
  ) {
    return '主食';
  }

  // 8. 复合菜肴（明确烹饪复合菜品、沙拉、炸鸡/烤肉菜品、麻辣烫、热菜、地方菜系等，单食材清蒸/白灼水产肉蛋蔬果留给下面）
  if (
    id.startsWith('dish-') ||
    /^(?:粤菜|川菜|湘菜|鲁菜|东北菜|淮扬菜|闽菜|浙菜|苏菜|徽菜)\s/.test(n) ||
    /沙拉|色拉|自热小火锅|小火锅|辣椒炒肉|滑鸡蒸蛋|蒸蛋|小鸡炖蘑菇|蜜汁叉烧|京酱肉丝|狮子头|佛跳墙|炖菜|主菜餐|简餐|宫保|麻婆|鱼香|回锅|梅菜|口水鸡|白切鸡|白斩鸡|葱油鸡|椒麻鸡|手撕鸡|烤鸭|锅包肉|大盘鸡|地三鲜|番茄炒蛋|西红柿炒|青椒肉丝|毛血旺|酸菜鱼|水煮肉|水煮牛|水煮鱼|沸腾鱼|烤鱼|糖醋|红烧|小炒|干煸|辣子鸡|黄焖鸡|咖喱鸡|咖喱牛|照烧|寿喜烧|炸鸡|脆皮鸡|香辣鸡|麦乐鸡|原味鸡|鸡块|鸡排|鸡片|烤串|羊肉串|牛肉串|烤肉|烤牛|麻辣烫|冒菜|麻辣香锅|炸鱼薯条|天妇罗|章鱼小丸子|玉子烧|茶碗蒸|班尼迪克|皮蛋豆腐|凉拌|拍黄瓜|炒蛋|葱爆|爆炒|酱爆|蒜蓉粉丝|肉末|茄汁焗豆/.test(
      core
    )
  ) {
    return '菜肴';
  }

  // 9. 海鲜
  if (
    /鱼|虾|蟹|蚝|牡蛎|扇贝|花蛤|蛤蜊|蛏子|鲍鱼|海参|鱿鱼|墨鱼|章鱼|八爪鱼|海螺|三文鱼|金枪鱼|鲈鱼|鳕鱼|巴沙|龙利|青花|鲭鱼|秋刀|带鱼|黄花|草鱼|鲫鱼|多宝|鳗鱼|刺身|海鲜|蟹柳/.test(
      core
    )
  ) {
    return '海鲜';
  }

  // 10. 蛋豆
  if (
    /鸡蛋|荷包蛋|茶叶蛋|蛋清|(?<!乳清|高|大豆|植物)蛋白(?!粉|棒|奶|饮|奶油)|鸭蛋|皮蛋|咸鸭蛋|鹌鹑蛋|蛋羹|水煮蛋|豆腐|千张|腐竹|豆干|香干|素鸡|豆花|天贝|毛豆|鹰嘴豆|扁豆|红豆|黑豆|黄豆|绿豆|芸豆|白芸豆|腰豆|红腰豆|白腰豆|斑豆|花豆|利马豆|青豆|蚕豆|豆类|纳豆|焗豆/.test(
      core
    )
  ) {
    return '蛋豆';
  }

  // 11. 水果
  if (
    (id.startsWith('frt-') ||
      id.startsWith('fruit-') ||
      /苹果|香蕉|雪梨|梨|(?<!山核|核|扁|碧根|樱)桃(?!木|仁|乳|露|酥|粉|酱)|李子|西梅|草莓|蓝莓|树莓|覆盆子|黑莓|蔓越莓|黑加仑|车厘子|樱桃(?!甜椒)|橙子|橘子|砂糖橘|柚子|西柚|葡萄|青提|红提|西瓜|哈密瓜|甜瓜|香瓜|芒果|菠萝|凤梨|木瓜|火龙果|石榴|柿子|荔枝|龙眼|桂圆|榴莲|山竹|红毛丹|人参果|番石榴|芭乐|冬枣|红枣|百香果|无花果|桑葚|杨梅|猕猴桃|奇异果|牛油果|圣女果|莲雾|枇杷|金桔|椰肉|甘蔗|菠萝蜜/.test(
        core
      )) &&
    !/培根|火腿|香肠|鸡肉|牛肉|猪肉|鸭肉|鱼|虾|肉$|甜椒/.test(core)
  ) {
    return '水果';
  }

  // 12. 蔬菜
  if (
    (id.startsWith('veg-') ||
      /西兰花|西蓝花|花椰菜|孢子甘蓝|花菜|菜花|菠菜|生菜|罗马生菜|油麦菜|空心菜|菜心|芥蓝|白菜|娃娃菜|油菜|上海青|鸡毛菜|芹菜|韭菜|豆角|四季豆|荷兰豆|豌豆|芦笋|秋葵|丝瓜|苦瓜|冬瓜|西葫芦|黄瓜|西红柿|番茄|茄子|青椒|彩椒|甜椒|辣椒|洋葱|萝卜|芜菁|竹笋|春笋|冬笋|莴笋|莲藕|包菜|卷心菜|甘蓝|紫甘蓝|羽衣甘蓝|芝麻菜|洋蓟|蘑菇|香菇|杏鲍菇|金针菇|口蘑|平菇|松茸|牛肝菌|茶树菇|木耳|银耳|海带|裙带菜|紫菜|时蔬|绿叶菜|蔬菜|豆芽|泡菜|酸菜|甜菜根|大黄|蒜薹|蒜苗|茼蒿|苋菜|茭白|荸荠|青菜/.test(
        core
      )) &&
    !/(?:香肠|培根|火腿|肉饼|肉丸|牛肉|猪肉|鸡肉|火鸡肉|鸭肉|羊肉|排骨|牛排|猪排|鸡翅|鸡腿|鸡胸)$/.test(core)
  ) {
    return '蔬菜';
  }

  // 13. 肉禽
  if (
    /鸡|鸭|鹅|猪|牛|羊|(?<!多)肉|排骨|猪蹄|牛腩|牛腱|牛排|猪排|羊排|肥牛|肥羊|培根|火腿|香肠|腊肠|午餐肉|叉烧|猪肚|牛百叶|毛肚|鸭血|鸡胗|鹅肝|猪肝/.test(
      core
    )
  ) {
    return '肉禽';
  }

  // 兜底：按原 category / isSnack 映射
  if (item.isSnack) return '零食';
  if (item.category === '蔬果') return '蔬菜';
  if (item.category === '蛋白质') return '肉禽';
  if (item.category === '主食') return '主食';
  return '菜肴';
}

export type FoodDisplayEntry =
  | {
      kind: 'brand_group';
      brand: string;
      brandKind: BrandEntityKind;
      items: FoodItem[];
      categories: FoodLibraryCategory[];
      subCategories: FoodSubCategory[];
      minKcal: number;
      maxKcal: number;
    }
  | {
      kind: 'single';
      item: FoodItem;
    };

export interface GroupFoodsByBrandOptions {
  /** 同一实体店/品牌至少有多少个商品才折叠成分组卡片（默认 1，即使仅 1 类/1 款也聚合） */
  minGroupSize?: number;
  /** 是否保持输入列表的首次出现顺序（用于搜索结果相关性排序）；false 时按商品数降序 + 拼音排序 */
  preserveOrder?: boolean;
  /** 仅返回带品牌的项目 */
  brandOnly?: boolean;
}

/**
 * 同实体店/同品牌产品聚合引擎（食品库与记录餐食搜索列表共用）：
 * - 自动将同一实体餐饮店或包装食品品牌（经中英文别名归一）的产品折叠为分组卡片（默认 minGroupSize=1，即使仅 1 款也聚合展示）；
 * - 标记每个分组的实体类型（store 实体餐饮店 / brand 食品品牌）、覆盖分类与热量区间。
 */
export function groupFoodsByBrand(
  items: FoodItem[],
  options?: GroupFoodsByBrandOptions
): FoodDisplayEntry[] {
  const minGroupSize = options?.minGroupSize ?? 1;
  const preserveOrder = options?.preserveOrder ?? false;
  const brandOnly = options?.brandOnly ?? false;

  const brandBuckets = new Map<string, FoodItem[]>();
  const singleOrder: Array<{ type: 'brand'; brand: string } | { type: 'single'; item: FoodItem }> =
    [];
  const seenBrands = new Set<string>();

  for (const item of items) {
    const brand = resolveFoodBrand(item);
    if (!brand) {
      if (!brandOnly) {
        singleOrder.push({ type: 'single', item });
      }
      continue;
    }
    const list = brandBuckets.get(brand);
    if (list) {
      list.push(item);
    } else {
      brandBuckets.set(brand, [item]);
      if (!seenBrands.has(brand)) {
        seenBrands.add(brand);
        singleOrder.push({ type: 'brand', brand });
      }
    }
  }

  const makeBrandEntry = (brand: string, list: FoodItem[]): FoodDisplayEntry => {
    const orderedItems = preserveOrder
      ? list
      : [...list].sort((a, b) =>
          compareFoodNamesByPinyin(
            stripBrandPrefixFromName(a.name, brand),
            stripBrandPrefixFromName(b.name, brand)
          )
        );
    const kcals = orderedItems.map((x) => x.per100g.kcal);
    const cats: FoodLibraryCategory[] = [];
    const subCats: FoodSubCategory[] = [];
    let explicitKind: BrandEntityKind | undefined;
    for (const x of orderedItems) {
      if (!explicitKind && (x.brandKind === 'store' || x.brandKind === 'brand')) {
        explicitKind = x.brandKind;
      }
      const c = getFoodLibraryCategory(x);
      if (!cats.includes(c)) cats.push(c);
      const sc = getFoodSubCategory(x);
      if (!subCats.includes(sc)) subCats.push(sc);
    }
    return {
      kind: 'brand_group',
      brand,
      brandKind: resolveBrandEntityKind(brand, explicitKind),
      items: orderedItems,
      categories: cats,
      subCategories: subCats,
      minKcal: Math.min(...kcals),
      maxKcal: Math.max(...kcals),
    };
  };

  const compareBrandGroups = (a: FoodDisplayEntry, b: FoodDisplayEntry): number => {
    if (a.kind === 'brand_group' && b.kind === 'brand_group') {
      // 实体店铺排在包装品牌前面，各自严格按拼音首字母 A–Z 升序排列
      if (a.brandKind !== b.brandKind) {
        return a.brandKind === 'store' ? -1 : 1;
      }
      return compareFoodNamesByPinyin(a.brand, b.brand);
    }
    return 0;
  };

  if (brandOnly) {
    const entries: FoodDisplayEntry[] = [];
    for (const [brand, list] of brandBuckets.entries()) {
      if (list.length >= minGroupSize) {
        entries.push(makeBrandEntry(brand, list));
      }
    }
    if (!preserveOrder) {
      entries.sort(compareBrandGroups);
    }
    return entries;
  }

  if (preserveOrder) {
    const entries: FoodDisplayEntry[] = [];
    for (const slot of singleOrder) {
      if (slot.type === 'single') {
        entries.push({ kind: 'single', item: slot.item });
      } else {
        const list = brandBuckets.get(slot.brand) ?? [];
        if (list.length >= minGroupSize) {
          entries.push(makeBrandEntry(slot.brand, list));
        } else {
          for (const it of list) {
            entries.push({ kind: 'single', item: it });
          }
        }
      }
    }
    return entries;
  }

  // 非搜索浏览场景（食品库）：
  // 1) 实体店铺全部排在最前，按店名拼音首字母 A–Z 排列（店内单品亦按 A–Z 排列）
  // 2) 包装品牌紧随其后，按品牌名拼音首字母 A–Z 排列（品牌内单品亦按 A–Z 排列）
  // 3) 无品牌基础食材排在最后，按产品名拼音首字母 A–Z 排列
  const brandEntries: FoodDisplayEntry[] = [];
  const singleItems: FoodItem[] = [];

  for (const [brand, list] of brandBuckets.entries()) {
    if (list.length >= minGroupSize) {
      brandEntries.push(makeBrandEntry(brand, list));
    } else {
      singleItems.push(...list);
    }
  }
  for (const slot of singleOrder) {
    if (slot.type === 'single') singleItems.push(slot.item);
  }

  brandEntries.sort(compareBrandGroups);

  const sortedSingles = sortFoodsByPinyinInitial(singleItems).map(
    (item): FoodDisplayEntry => ({ kind: 'single', item })
  );

  return [...brandEntries, ...sortedSingles];
}

export const GI_BADGE_META: Record<
  GlycemicLevel,
  { label: string; color: string; bg: string }
> = {
  low: { label: '低GI', color: 'var(--t-protein)', bg: 'var(--t-protein-soft)' },
  medium: { label: '中GI', color: 'var(--t-fat)', bg: 'var(--t-fat-soft)' },
  high: { label: '高GI', color: 'var(--t-danger)', bg: 'var(--t-danger-soft)' },
};

const FIELD_PY_CACHE = new Map<
  string,
  { full: string; fuzzy: string; initials: string; base: string; syllables: string[]; fuzzySyllables: string[] }
>();

function getCachedFieldPy(text: string) {
  let cached = FIELD_PY_CACHE.get(text);
  if (cached) return cached;
  const base = text.split(/[（(]/)[0].trim();
  const src = base || text;
  const info = toPinyinInfo(src);
  // 保留未知汉字占位边界，避免如「迷迭香」跳过“迭”后误拼成“mixiang”
  const boundedSyllables: string[] = [];
  for (const ch of src) {
    if (/[\u4e00-\u9fff]/.test(ch)) {
      const chInfo = toPinyinInfo(ch);
      boundedSyllables.push(chInfo.syllables[0] || `#${ch}`);
    } else if (/[a-zA-Z0-9]/.test(ch)) {
      boundedSyllables.push(ch.toLowerCase());
    }
  }
  const fuzzySyllables = boundedSyllables.map((s) =>
    s.startsWith('#') ? s : normalizeFuzzyPinyin(s)
  );
  cached = {
    full: info.fullPy,
    fuzzy: normalizeFuzzyPinyin(info.fullPy),
    initials: info.initials,
    base,
    syllables: boundedSyllables,
    fuzzySyllables,
  };
  FIELD_PY_CACHE.set(text, cached);
  return cached;
}

function hasContiguousSyllables(haystack: string[], needle: string[]): boolean {
  if (needle.length === 0 || needle.length > haystack.length) return false;
  for (let i = 0; i <= haystack.length - needle.length; i++) {
    let ok = true;
    for (let j = 0; j < needle.length; j++) {
      if (haystack[i + j] !== needle[j]) {
        ok = false;
        break;
      }
    }
    if (ok) return true;
  }
  return false;
}

function smallEditDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (Math.abs(m - n) > 2) return 3;
  const dp: number[] = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    let prev = dp[0];
    dp[0] = i;
    for (let j = 1; j <= n; j++) {
      const temp = dp[j];
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[j] = Math.min(dp[j] + 1, dp[j - 1] + 1, prev + cost);
      prev = temp;
    }
  }
  return dp[n];
}

interface PreparedQuery {
  q: string;
  tokens: string[];
  qPy: {
    full: string;
    fuzzy: string;
    initials: string;
    base: string;
    syllables: string[];
    fuzzySyllables: string[];
  } | null;
  isAsciiInitials: boolean;
  hasCjk: boolean;
}

function prepareSearchQuery(raw: string): PreparedQuery {
  const q = raw.toLowerCase().trim();
  const tokens = q.includes(' ') ? q.split(/\s+/).filter(Boolean) : [q];
  const isAsciiInitials = /^[a-z]{2,}$/.test(q);
  const hasCjk = /[\u4e00-\u9fff]/.test(q);
  const qPy = q.length >= 2 && (hasCjk || isAsciiInitials) ? getCachedFieldPy(q) : null;
  return { q, tokens, qPy, isAsciiInitials, hasCjk };
}

function scoreSingleFieldPrepared(
  text: string,
  pq: PreparedQuery,
  allowSubsequence: boolean
): number {
  const t = text.toLowerCase().trim();
  const { q, tokens, qPy, isAsciiInitials, hasCjk } = pq;
  if (!q || !t) return 0;
  if (t === q) return 100;
  if (t.startsWith(q)) return 94;
  if (t.includes(q)) return 86;

  if (tokens.length > 1) {
    let allHit = true;
    for (let i = 0; i < tokens.length; i++) {
      if (!t.includes(tokens[i])) {
        allHit = false;
        break;
      }
    }
    if (allHit) return 80;
  }

  // 1. 同音字与模糊音拼音检索（如“西蓝花”命中“西兰花”、“蓝梅”命中“蓝莓”、“鸡胸柔”命中“鸡胸肉”）
  if (q.length >= 2 && qPy) {
    const tHasCjk = /[\u4e00-\u9fff]/.test(t);
    if (tHasCjk) {
      const tPy = getCachedFieldPy(t);
      if (qPy.full.length >= 4 && tPy.full) {
        if (hasCjk) {
          // 中文词按音节边界匹配：2 字词仅匹配整词同音（如“蓝梅”=“蓝莓”），避免“米线”误命“大米先生/玉米鲜肉/迷迭香”
          if (tPy.syllables.length === qPy.syllables.length && hasContiguousSyllables(tPy.syllables, qPy.syllables)) {
            return 92;
          }
          if (tPy.fuzzySyllables.length === qPy.fuzzySyllables.length && hasContiguousSyllables(tPy.fuzzySyllables, qPy.fuzzySyllables)) {
            return 84;
          }
          if (qPy.syllables.length >= 3) {
            if (hasContiguousSyllables(tPy.syllables, qPy.syllables)) return 82;
            if (hasContiguousSyllables(tPy.fuzzySyllables, qPy.fuzzySyllables)) return 76;
          }
        } else {
          // 英文全拼检索（如 "mixian"、"xilanhua"）
          if (tPy.full === qPy.full) return 92;
          if (tPy.full.includes(qPy.full)) return 82;
          if (tPy.fuzzy === qPy.fuzzy) return 84;
          if (tPy.fuzzy.includes(qPy.fuzzy)) return 76;
        }
      }
      if (isAsciiInitials && tPy.initials) {
        if (tPy.initials === q) return 78;
        if (tPy.initials.startsWith(q)) return 68;
      }

      // 2. 容错 1 字偏差模糊匹配（适合 3 字及以上中文食材别字，如西蓝花/西兰花）
      if (allowSubsequence && hasCjk && q.length >= 3) {
        const base = tPy.base.toLowerCase();
        if (base.length >= 3 && Math.abs(base.length - q.length) <= 1) {
          if (smallEditDistance(base, q) === 1) return 75;
        } else if (base.length > q.length && base.length <= 24) {
          for (let i = 0; i <= base.length - q.length; i++) {
            if (smallEditDistance(base.slice(i, i + q.length), q) === 1) return 68;
          }
        }
      }
    } else if (allowSubsequence && !hasCjk && q.length >= 4 && Math.abs(t.length - q.length) <= 1) {
      if (smallEditDistance(t, q) === 1) return 75;
    }
  }

  // 3. 严格顺序子序列匹配（仅针对 2 字以上的简写/漏字，彻底避免跨食材误匹配）
  if (allowSubsequence && q.length >= 2 && (hasCjk || q.length >= 4)) {
    let qi = 0;
    let consecutive = 0;
    let maxConsecutive = 0;
    for (let ti = 0; ti < t.length && qi < q.length; ti++) {
      if (t[ti] === q[qi]) {
        qi++;
        consecutive++;
        if (consecutive > maxConsecutive) maxConsecutive = consecutive;
      } else {
        consecutive = 0;
      }
    }
    if (qi === q.length && maxConsecutive >= Math.min(2, q.length)) {
      return Math.min(70, 50 + maxConsecutive * 6);
    }
  }
  return 0;
}

const PINYIN_COLLATOR = new Intl.Collator('zh-Hans-CN-u-co-pinyin', {
  sensitivity: 'base',
});

// GB2312 / Unicode 拼音首字母分界字（用于词典未收录生僻汉字时的精确首字母兜底）
const PINYIN_INITIAL_BOUNDS: Array<[string, string]> = [
  ['A', '阿'],
  ['B', '芭'],
  ['C', '擦'],
  ['D', '搭'],
  ['E', '蛾'],
  ['F', '发'],
  ['G', '噶'],
  ['H', '哈'],
  ['J', '讥'],
  ['K', '喀'],
  ['L', '垃'],
  ['M', '妈'],
  ['N', '拿'],
  ['O', '哦'],
  ['P', '啪'],
  ['Q', '期'],
  ['R', '然'],
  ['S', '撒'],
  ['T', '塌'],
  ['W', '挖'],
  ['X', '昔'],
  ['Y', '压'],
  ['Z', '匝'],
];

const FIRST_INITIAL_CACHE = new Map<string, { initial: string; firstPy: string }>();

function getFirstCharPinyinKey(name: string): { initial: string; firstPy: string } {
  const cleaned = name.replace(/^[\s（(【\["'·—\-]+/, '').trim();
  const first = cleaned.charAt(0);
  if (!first) return { initial: '{', firstPy: '{' };

  const cached = FIRST_INITIAL_CACHE.get(first);
  if (cached) return cached;

  let res: { initial: string; firstPy: string };
  if (/[a-zA-Z]/.test(first)) {
    const up = first.toUpperCase();
    res = { initial: up, firstPy: up.toLowerCase() };
  } else if (/[\u4e00-\u9fff]/.test(first)) {
    const info = toPinyinInfo(first);
    if (info.initials && /^[a-z]$/.test(info.initials)) {
      res = { initial: info.initials.toUpperCase(), firstPy: info.fullPy || info.initials };
    } else {
      let letter = 'Z';
      for (let i = PINYIN_INITIAL_BOUNDS.length - 1; i >= 0; i--) {
        if (PINYIN_COLLATOR.compare(first, PINYIN_INITIAL_BOUNDS[i][1]) >= 0) {
          letter = PINYIN_INITIAL_BOUNDS[i][0];
          break;
        }
      }
      res = { initial: letter, firstPy: letter.toLowerCase() };
    }
  } else {
    res = { initial: '{', firstPy: first };
  }

  FIRST_INITIAL_CACHE.set(first, res);
  return res;
}

export function getFoodPinyinInitial(name: string): string {
  const k = getFirstCharPinyinKey(name).initial;
  return k === '{' ? '#' : k;
}

/** 按中文拼音首字母 / 英文字母 A–Z 稳定比较两个名称（数字与符号排在 Z 后） */
export function compareFoodNamesByPinyin(a: string, b: string): number {
  const ka = getFirstCharPinyinKey(a);
  const kb = getFirstCharPinyinKey(b);
  if (ka.initial !== kb.initial) {
    // 严格按 ASCII 码位比较：A–Z (65–90) 升序在前，数字/符号 '{' (123) 统一排在 Z 之后
    return ka.initial < kb.initial ? -1 : 1;
  }
  return PINYIN_COLLATOR.compare(a, b);
}

/** 按食物名称首字拼音首字母（A-Z）稳定升序排列 */
export function sortFoodsByPinyinInitial(foods: FoodItem[]): FoodItem[] {
  return [...foods].sort((a, b) => compareFoodNamesByPinyin(a.name, b.name));
}

export function fuzzySearchFoods(query: string, pool: FoodItem[]): FoodItem[] {
  const q = query.trim();
  if (!q) return pool;
  const pq = prepareSearchQuery(q);
  const scored: Array<{ item: FoodItem; score: number }> = [];

  for (let i = 0; i < pool.length; i++) {
    const item = pool[i];
    // 名称精准匹配权重最高，已命中高分时跳过低权重字段，确保 10,000+ 项毫秒级响应
    let best = scoreSingleFieldPrepared(item.name, pq, true);
    if (best < 94 && item.brand) {
      const brandScore = Math.round(scoreSingleFieldPrepared(item.brand, pq, false) * 0.92);
      if (brandScore > best) best = brandScore;
    }
    if (best < 94 && item.flavors && item.flavors.length > 0) {
      for (let j = 0; j < item.flavors.length; j++) {
        const f = item.flavors[j];
        const s1 = Math.round(scoreSingleFieldPrepared(f.name, pq, false) * 0.9);
        if (s1 > best) best = s1;
        if (best < 92) {
          const s2 = Math.round(scoreSingleFieldPrepared(`${item.name}${f.name}`, pq, true) * 0.92);
          if (s2 > best) best = s2;
        }
      }
    }
    if (best < 88 && item.aliases && item.aliases.length > 0) {
      for (let j = 0; j < item.aliases.length; j++) {
        const s = Math.round(scoreSingleFieldPrepared(item.aliases[j], pq, false) * 0.88);
        if (s > best) best = s;
        if (best >= 88) break;
      }
    }
    if (best >= 52) {
      scored.push({ item, score: best });
    }
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return compareFoodNamesByPinyin(a.item.name, b.item.name);
  });
  return scored.map((x) => x.item);
}

function per100gById(id: string) {
  return (BUILTIN_FOOD_DB.find((f) => f.id === id) ?? BUILTIN_FOOD_DB[0]).per100g;
}

export const DEFAULT_MEAL_TEMPLATES: MealTemplate[] = [
  {
    id: 'tpl-breakfast',
    name: '经典早餐',
    defaultMealType: 'breakfast',
    items: [
      { name: '水煮鸡蛋', grams: 100, per100g: per100gById('egg-boiled') },
      { name: '全脂纯牛奶', grams: 250, per100g: per100gById('milk-pure') },
      { name: '全麦吐司面包', grams: 70, per100g: per100gById('whole-wheat-toast') },
    ],
  },
  {
    id: 'tpl-lunch',
    name: '均衡午餐',
    defaultMealType: 'lunch',
    items: [
      { name: '鸡胸肉（熟）', grams: 120, per100g: per100gById('chicken-breast') },
      { name: '白米饭（熟）', grams: 150, per100g: per100gById('rice-white') },
      { name: '西兰花', grams: 180, per100g: per100gById('broccoli') },
    ],
  },
  {
    id: 'tpl-light-late',
    name: '轻负担宵夜',
    defaultMealType: 'late_night',
    items: [
      { name: '无糖希腊酸奶', grams: 150, per100g: per100gById('greek-yogurt') },
      { name: '香蕉', grams: 110, per100g: per100gById('banana') },
    ],
  },
];

export interface ExercisePreset {
  id: string;
  name: string;
  type: 'strength' | 'cardio';
  met: number;
  defaultDurationMin: number;
}

export const EXERCISE_PRESETS: ExercisePreset[] = [
  { id: 'str-bench', name: '卧推', type: 'strength', met: 5.5, defaultDurationMin: 25 },
  { id: 'str-squat', name: '深蹲', type: 'strength', met: 6.0, defaultDurationMin: 30 },
  { id: 'str-deadlift', name: '硬拉', type: 'strength', met: 6.0, defaultDurationMin: 25 },
  { id: 'str-pullup', name: '引体 / 下拉', type: 'strength', met: 5.5, defaultDurationMin: 20 },
  { id: 'str-core', name: '核心训练', type: 'strength', met: 4.5, defaultDurationMin: 15 },
  { id: 'str-fullbody', name: '综合力量', type: 'strength', met: 5.5, defaultDurationMin: 40 },
  { id: 'car-run', name: '慢跑', type: 'cardio', met: 8.3, defaultDurationMin: 30 },
  { id: 'car-walk', name: '快走', type: 'cardio', met: 4.5, defaultDurationMin: 40 },
  { id: 'car-cycle', name: '骑行', type: 'cardio', met: 7.0, defaultDurationMin: 35 },
  { id: 'car-swim', name: '游泳', type: 'cardio', met: 7.5, defaultDurationMin: 30 },
  { id: 'car-hiit', name: '跳绳 / HIIT', type: 'cardio', met: 9.8, defaultDurationMin: 20 },
  { id: 'car-ball', name: '球类运动', type: 'cardio', met: 6.5, defaultDurationMin: 45 },
];

export function estimateExerciseCalories(
  met: number,
  weightKg: number | undefined,
  durationMin: number
): number {
  const safeWeight = Math.max(10, weightKg || 65);
  return Math.round((met * 3.5 * safeWeight * durationMin) / 200);
}
