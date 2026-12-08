import type {
  FoodFlavorVariant,
  FoodItem,
  FoodLibraryCategory,
  FoodLogEntry,
  GlycemicLevel,
  MealTemplate,
  MealType,
  NutritionPer100g,
} from '../types/health';
import { BRAND_PRODUCTS_CATALOG } from './brandProductsCatalog';
import { BRAND_PRODUCTS_EXTRA } from './brandProductsExtra';
import { BRAND_PRODUCTS_WAVE2 } from './brandProductsWave2';
import { CATALOG_CN_DEEP_10K } from './catalogCnDeep10k';
import { CATALOG_DRINKS_DAIRY_2000 } from './catalogDrinksDairy2000';
import { CATALOG_EXPANSION_2000B } from './catalogExpansion2000b';
import { CATALOG_NATURAL_FOODS_2000 } from './catalogNaturalFoods2000';
import { CATALOG_ONLINE_10K } from './catalogOnline10k';
import { CATALOG_SNACKS_ICE_2000 } from './catalogSnacksIce2000';
import { CATALOG_STORES_2000 } from './catalogStores2000';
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

  // ================= 第二批实体门店、品牌独立拆单与基础食材扩充库 =================
  ...BRAND_PRODUCTS_WAVE2,

  // ================= 2000+ 实体餐饮/茶饮/烘焙门店、品牌乳饮/零食冰品与中国食物成分表扩充库 =================
  ...CATALOG_STORES_2000,
  ...CATALOG_DRINKS_DAIRY_2000,
  ...CATALOG_SNACKS_ICE_2000,
  ...CATALOG_NATURAL_FOODS_2000,
  ...CATALOG_EXPANSION_2000B,

  // ================= 10000+ 国内连锁/国货深度库 + Open Food Facts & USDA 官方联网扩充库 =================
  ...CATALOG_CN_DEEP_10K,
  ...CATALOG_ONLINE_10K,
];

/**
 * 判断食品库条目是否属于零食/冰品/含糖休闲饮品（用于在四餐记录时自动打上「零食」标记）
 */
export function isFoodItemSnack(
  item: Pick<FoodItem, 'isSnack' | 'category' | 'libraryCategory' | 'mealScopes'>
): boolean {
  return Boolean(
    item.isSnack ||
      item.category === '包装零食' ||
      item.libraryCategory === '零食冰品' ||
      (item.mealScopes.length === 1 && item.mealScopes[0] === 'snack')
  );
}

/**
 * 餐次可检索食品池：
 * 早餐 / 午餐 / 晚餐 / 宵夜均支持全库检索（包含零食与冰品），记录零食时自动携带 isSnack 标记。
 */
export function getFoodPoolForMeal(mealType: MealType, customFoods: FoodItem[]): FoodItem[] {
  const all = [...customFoods, ...BUILTIN_FOOD_DB];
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
 * 每次打开「记录餐食」或切换餐次时动态刷新 3 个默认展示食物：
 * - 随机候选仅从该餐点常规正餐池中抽取（避免空搜索时默认推荐膨化零食），但检索时四餐均可搜全量零食库
 * - 第 1 个优先展示用户在该餐次最常食用的饮食品（若暂无记录则全部随机刷新）
 */
export function getDynamicMealSuggestions(
  mealType: MealType,
  customFoods: FoodItem[],
  allFoodLogs: FoodLogEntry[],
  count = 3
): SuggestedFoodEntry[] {
  const scopedPool = getFoodPoolForMeal(mealType, customFoods);
  const mealRegularPool =
    mealType === 'snack' ? scopedPool : scopedPool.filter((item) => !isFoodItemSnack(item));
  // 该餐点可能常食用的候选池
  const likelyPool = mealRegularPool.filter((item) => item.mealScopes.includes(mealType));
  const candidatePool = likelyPool.length >= count ? likelyPool : mealRegularPool;

  const result: SuggestedFoodEntry[] = [];
  const usedNames = new Set<string>();

  // 1) 寻找用户在该餐次最常食用的食品作为第 1 位
  const mealLogs = allFoodLogs.filter((l) => l.mealType === mealType);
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
      const matched = scopedPool.find(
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
        isSnack: mealType === 'snack',
      };
      result.push({ item: favItem, isFrequent: true });
      usedNames.add(favItem.name.toLowerCase());
    }
  }

  // 2) 其余位置从该餐点可能常食用的食品中随机刷新，凑齐 5 项
  const shuffled = shuffleArray(candidatePool);
  for (const item of shuffled) {
    if (result.length >= count) break;
    if (usedNames.has(item.name.toLowerCase())) continue;
    usedNames.add(item.name.toLowerCase());
    result.push({ item, isFrequent: false });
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
  "m&m's": "M&M's",
  'm&m’s': "M&M's",
  mms: "M&M's",
  cheetos: '奇多',
  haribo: '哈瑞宝',
  monster: '魔爪',
  gatorade: '佳得乐',
  tsingtao: '青岛啤酒',
  budweiser: '百威',
  heineken: '喜力',
  rio: 'RIO',
  tims: 'Tims',
  'tim hortons': 'Tims',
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
  'peets': "Peet's",
  "peet's": "Peet's",
  'shake shack': 'Shake Shack',
  popeyes: 'Popeyes',
  'blue frog': '蓝蛙',
  wagas: 'Wagas',
  gaga: 'gaga',
  costco: 'Costco',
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
  knoppers: 'Knoppers',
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
  kirkland: 'Costco',
  'kirkland signature': 'Costco',
  ikea: '宜家',
  muji: '无印良品',
  'marks & spencer': '玛莎百货',
  'm&s': '玛莎百货',
  waitrose: 'Waitrose',
  "trader joe's": "Trader Joe's",
  'trader joes': "Trader Joe's",
  dunkin: "Dunkin'",
  "dunkin'": "Dunkin'",
  'pret a manger': 'Pret A Manger',
  'whole foods': 'Whole Foods',
  costa: 'Costa',
  'costa coffee': 'Costa',
  'taco bell': 'Taco Bell',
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
  'Tims',
  '全家',
  '罗森',
  '7-11',
  'DQ',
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
  'Shake Shack',
  'Popeyes',
  '蓝蛙',
  'Wagas',
  'gaga',
  'Costco',
  '马记永',
  '陈香贵',
  '老娘舅',
  '超意兴',
  '点都德',
  '凑凑',
  '巴奴',
  '八合里',
  '宜家',
  "Dunkin'",
  'Pret A Manger',
  'Taco Bell',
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
  'Costco',
  'DQ',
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
  'Tims',
  "Peet's",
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
  'Shake Shack',
  'Popeyes',
  '蓝蛙',
  'Wagas',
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
  'Waitrose',
  "Trader Joe's",
  'Whole Foods',
  "Dunkin'",
  'Pret A Manger',
  'Costa',
  'Taco Bell',
]);

export type BrandEntityKind = 'store' | 'brand';

/**
 * 区分实体餐饮门店（store）与包装食品品牌（brand），用于界面图标差异化展示。
 */
export function resolveBrandEntityKind(brand: string): BrandEntityKind {
  const raw = brand.trim();
  if (!raw) return 'brand';
  const normalized = BRAND_ALIAS_MAP[raw.toLowerCase()] ?? BRAND_ALIAS_MAP[raw] ?? raw;
  if (PHYSICAL_STORE_BRANDS.has(normalized)) return 'store';
  if (
    /(餐厅|饭店|面馆|茶饮|咖啡|汉堡|披萨|炸鸡|火锅|烧烤|食堂|烘焙|面包房|甜品店|冰城|茶姬|捞面|拌饭|麻辣烫|烤肉|寿司|拉面馆|会员店|鲜生|菜馆|小厨)$/i.test(
      normalized
    )
  ) {
    return 'store';
  }
  return 'brand';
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
 */
export function getFoodLibraryCategory(item: FoodItem): FoodLibraryCategory {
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

export type FoodDisplayEntry =
  | {
      kind: 'brand_group';
      brand: string;
      brandKind: BrandEntityKind;
      items: FoodItem[];
      categories: FoodLibraryCategory[];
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
    for (const x of orderedItems) {
      const c = getFoodLibraryCategory(x);
      if (!cats.includes(c)) cats.push(c);
    }
    return {
      kind: 'brand_group',
      brand,
      brandKind: resolveBrandEntityKind(brand),
      items: orderedItems,
      categories: cats,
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
  low: { label: '低GI', color: '#1F7A52', bg: 'rgba(35, 122, 84, 0.14)' },
  medium: { label: '中GI', color: '#B57724', bg: 'rgba(189, 132, 56, 0.16)' },
  high: { label: '高GI', color: '#C9443A', bg: 'rgba(201, 68, 58, 0.14)' },
};

const FIELD_PY_CACHE = new Map<
  string,
  { full: string; fuzzy: string; initials: string; base: string }
>();

function getCachedFieldPy(text: string) {
  let cached = FIELD_PY_CACHE.get(text);
  if (cached) return cached;
  const base = text.split(/[（(]/)[0].trim();
  const info = toPinyinInfo(base || text);
  cached = {
    full: info.fullPy,
    fuzzy: normalizeFuzzyPinyin(info.fullPy),
    initials: info.initials,
    base,
  };
  FIELD_PY_CACHE.set(text, cached);
  return cached;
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
  qPy: { full: string; fuzzy: string; initials: string; base: string } | null;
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
        if (tPy.full === qPy.full) return 92;
        if (tPy.full.includes(qPy.full)) return 82;
        if (tPy.fuzzy === qPy.fuzzy) return 84;
        if (tPy.fuzzy.includes(qPy.fuzzy)) return 76;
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
