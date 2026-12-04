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
    aliases: ['oats', 'oatmeal', '燕麦', '桂格', 'quaker', 'オートミール', '오트밀'],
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
    aliases: ['baked beans', 'heinz', '焗豆'],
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
];

/**
 * 食品库隔离规则：
 * - 早餐 / 午餐 / 晚餐 / 宵夜 共用同一个全球餐食主库（彻底排除可乐/薯片/糖果等零食）
 * - 零食 使用独立零食与饮品库
 */
export function getFoodPoolForMeal(mealType: MealType, customFoods: FoodItem[]): FoodItem[] {
  const all = [...customFoods, ...BUILTIN_FOOD_DB];
  if (mealType === 'snack') {
    return all.filter(
      (item) => item.isSnack || item.category === '包装零食' || item.mealScopes.includes('snack')
    );
  }
  return all.filter((item) => !item.isSnack && item.category !== '包装零食');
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
 * - 仅从该餐点或零食可能会常食用的候选池中抽取
 * - 第 1 个优先展示用户在该餐次/零食最常食用的饮食品（若暂无记录则全部随机刷新）
 */
export function getDynamicMealSuggestions(
  mealType: MealType,
  customFoods: FoodItem[],
  allFoodLogs: FoodLogEntry[],
  count = 3
): SuggestedFoodEntry[] {
  const scopedPool = getFoodPoolForMeal(mealType, customFoods);
  // 该餐点可能常食用的候选池
  const likelyPool = scopedPool.filter((item) => item.mealScopes.includes(mealType));
  const candidatePool = likelyPool.length >= count ? likelyPool : scopedPool;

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
  '主食',
  '海鲜',
  '蔬菜',
  '肉禽',
  '汤羹',
  '乳品',
  '豆蛋',
  '水果',
  '零食',
  '饮料',
];

/**
 * 将食品库全部食材与餐品精细归类至 10 大品类：
 * 主食 / 海鲜 / 蔬菜 / 肉禽 / 汤羹 / 乳品 / 豆蛋 / 水果 / 零食 / 饮料
 */
export function getFoodLibraryCategory(item: FoodItem): FoodLibraryCategory {
  if (item.libraryCategory) return item.libraryCategory;
  const n = item.name;
  const id = item.id.toLowerCase();

  // 1. 零食与包装饮料分流（先于肉禽/主食判断，防止牛肉干、方便面、薯片误入主食/肉禽）
  if (item.isSnack || item.category === '包装零食') {
    if (
      item.category === '饮品' ||
      /可乐|雪碧|芬达|七喜|美年达|汽水|气泡水|苏打水|茶饮|奶茶|果茶|柠檬茶|咖啡|拿铁|饮料|椰子水|养乐多|啤酒|微醺|酒饮|果汁|电解质水/.test(
        n
      )
    ) {
      return '饮料';
    }
    return '零食';
  }

  // 2. 乳品（纯牛奶、酸奶、芝士/奶酪、黄油、乳清蛋白；排除奶茶/芝士披萨/芝士蛋糕/可颂）
  if (
    id.startsWith('dairy-') ||
    (/牛奶|鲜奶|酸奶|发酵乳|芝士|奶酪|黄油|乳清蛋白/.test(n) &&
      !/披萨|蛋糕|奶茶|汉堡|意面|吐司|可颂/.test(n))
  ) {
    return '乳品';
  }

  // 3. 汤羹（排除汤圆、清汤挂面、清汤乌冬面等面点主食；确保排骨汤、鲫鱼豆腐汤、番茄蛋花汤、银耳羹等准确入汤羹）
  if (
    id.startsWith('soup-') ||
    (/汤|羹|浓汤|部队锅|关东煮|冬阴功|罗宋/.test(n) &&
      !/汤圆|挂面|汤面|拉面|乌冬|米线|馄饨|粉/.test(n))
  ) {
    return '汤羹';
  }

  // 4. 非零食类饮品（黑咖啡、无糖豆浆、茶饮等；排除美式松饼）
  if (
    item.category === '饮品' ||
    (/咖啡|美式|拿铁|豆浆|豆乳|茶饮|果汁|可乐|汽水|饮料/.test(n) && !/松饼/.test(n))
  ) {
    return '饮料';
  }

  // 5. 水果（先于肉禽，防止“牛油果”“榴莲（果肉）”因含“牛/肉”误入肉禽；排除波奇饭）
  if (
    id.startsWith('frt-') ||
    id.startsWith('fruit-') ||
    (!/波奇饭/.test(n) &&
      /苹果|香蕉|雪梨|梨|桃|李子|西梅|草莓|蓝莓|车厘子|樱桃|橙子|橘子|砂糖橘|柚子|葡萄|西瓜|哈密瓜|甜瓜|芒果|菠萝|凤梨|木瓜|火龙果|石榴|柿子|荔枝|龙眼|桂圆|榴莲|山竹|冬枣|百香果|无花果|桑葚|杨梅|猕猴桃|奇异果|牛油果|圣女果/.test(
        n
      ))
  ) {
    return '水果';
  }

  // 6. 明确主食 / 饭面饺包饼粥薯类（先于海鲜/肉禽，确保牛肉拉面、肥牛饭、肉酱面、鸡肉卷、金枪鱼饭团、猪肉水饺、三文鱼寿司归主食）
  if (
    /米饭|糙米|黑米|小米饭|藜麦|粥|面条|拉面|拌面|炒面|肉酱面|油泼面|热干面|小面|冷面|云吞面|意面|意大利面|乌冬|荞麦|挂面|粉条|粉丝|河粉|牛河|米粉|米线|螺蛳粉|酸辣粉|花甲粉|凉皮|面包|吐司|贝果|法棍|可颂|松饼|燕麦|薏米|青稞|馒头|花卷|窝头|包子|大包|小笼包|生煎|叉烧包|烧麦|水饺|虾饺|煎饺|锅贴|馄饨|肠粉|煎饼|手抓饼|葱油饼|灌饼|韭菜盒子|肉夹馍|油条|汉堡|披萨|三明治|鸡肉卷|烤肉卷|寿司|饭团|拌饭|盖饭|炒饭|肥牛饭|牛丼|叉烧饭|猪脚饭|卤肉饭|亲子丼|鳗鱼饭|海鲜饭|海南鸡饭|香饭|波奇饭|年糕|汤圆|粽子|红薯|紫薯|土豆|薯条|山药|芋头|玉米|南瓜|魔芋丝|叻沙/.test(
      n
    )
  ) {
    return '主食';
  }

  // 7. 明确蔬菜（先于豆蛋/肉禽，防止“绿豆芽/黄豆芽”“鸡肉凯撒沙拉”误入豆蛋/肉禽；排除青椒肉丝）
  if (
    id.startsWith('veg-') ||
    (!/肉丝|炒肉/.test(n) &&
      /豆芽|沙拉|泡菜|西兰花|花菜|菜花|菠菜|生菜|油麦菜|空心菜|菜心|芥蓝|白菜|娃娃菜|油菜|芹菜|韭菜|豆角|四季豆|荷兰豆|豌豆|芦笋|秋葵|丝瓜|苦瓜|冬瓜|西葫芦|黄瓜|西红柿|番茄(?!炒蛋)|茄子|青椒|彩椒|洋葱|萝卜|竹笋|莴笋|莲藕|包菜|甘蓝|香菇|杏鲍菇|金针菇|口蘑|木耳|海带|时蔬|地三鲜/.test(
        n
      ))
  ) {
    return '蔬菜';
  }

  // 8. 海鲜（排除“鱼香肉丝”）
  if (
    !/鱼香肉丝/.test(n) &&
    /鱼|虾|蟹|蚝|牡蛎|扇贝|花蛤|蛤蜊|蛏子|鲍鱼|海参|鱿鱼|墨鱼|章鱼|三文鱼|金枪鱼|鲈鱼|鳕鱼|巴沙|龙利|青花|鲭鱼|秋刀|带鱼|黄花|草鱼|鲫鱼|多宝|海鲜/.test(
      n
    )
  ) {
    return '海鲜';
  }

  // 9. 豆蛋（鸡蛋、鸭蛋、皮蛋、豆腐、豆干、千张、腐竹、豆腐脑、鹰嘴豆、扁豆、毛豆、纳豆等）
  if (
    /鸡蛋|荷包蛋|茶叶蛋|蛋清|鸭蛋|皮蛋|鹌鹑蛋|蛋羹|班尼迪克蛋|玉子烧|番茄炒蛋|豆腐|千张|腐竹|豆干|香干|素鸡|豆花|毛豆|鹰嘴豆|扁豆|红豆|黑豆|黄豆|纳豆|焗豆/.test(
      n
    )
  ) {
    return '豆蛋';
  }

  // 10. 肉禽（鸡鸭鹅猪牛羊、排骨、肉丝、烤鸭、炸鸡、牛排、烤肠等）
  if (
    /鸡|鸭|鹅|猪|牛|羊|肉|排骨|蹄|肝|肠|培根|火腿|叉烧|锅包肉|大盘鸡|羊排|肉串|烤肉|炸鸡|牛腩|肥牛/.test(
      n
    )
  ) {
    return '肉禽';
  }

  if (item.category === '蔬果') return '蔬菜';

  return '主食';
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

function scoreSingleField(text: string, query: string, allowSubsequence: boolean): number {
  const t = text.toLowerCase().trim();
  const q = query.toLowerCase().trim();
  if (!q || !t) return 0;
  if (t === q) return 100;
  if (t.startsWith(q)) return 94;
  if (t.includes(q)) return 86;

  const tokens = q.split(/\s+/).filter(Boolean);
  if (tokens.length > 1) {
    const matched = tokens.filter((tk) => t.includes(tk)).length;
    if (matched === tokens.length) return 80;
  }

  // 1. 同音字与模糊音拼音检索（如“西蓝花”命中“西兰花”、“蓝梅”命中“蓝莓”、“鸡胸柔”命中“鸡胸肉”）
  if (q.length >= 2) {
    const tPy = getCachedFieldPy(t);
    const qPy = getCachedFieldPy(q);
    if (qPy.full.length >= 4 && tPy.full) {
      if (tPy.full === qPy.full) return 92;
      if (tPy.full.includes(qPy.full)) return 82;
      if (tPy.fuzzy === qPy.fuzzy) return 84;
      if (tPy.fuzzy.includes(qPy.fuzzy)) return 76;
    }
    if (/^[a-z]{2,}$/.test(q) && tPy.initials) {
      if (tPy.initials === q) return 78;
      if (tPy.initials.startsWith(q)) return 68;
    }

    // 2. 容错 1 字偏差模糊匹配（适合 3 字及以上常见食材别字，如西蓝花/西兰花）
    if (allowSubsequence && q.length >= 3) {
      const base = tPy.base.toLowerCase();
      if (base.length >= 3 && Math.abs(base.length - q.length) <= 1) {
        if (smallEditDistance(base, q) === 1) return 75;
      } else if (base.length > q.length) {
        for (let i = 0; i <= base.length - q.length; i++) {
          if (smallEditDistance(base.slice(i, i + q.length), q) === 1) return 68;
        }
      }
    }
  }

  // 3. 严格顺序子序列匹配（仅针对 2 字以上的简写/漏字，彻底避免跨食材误匹配）
  if (allowSubsequence && q.length >= 2) {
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

/** 按食物名称首字拼音首字母（A-Z）稳定升序排列 */
export function sortFoodsByPinyinInitial(foods: FoodItem[]): FoodItem[] {
  return [...foods].sort((a, b) => {
    const ka = getFirstCharPinyinKey(a.name);
    const kb = getFirstCharPinyinKey(b.name);
    if (ka.initial !== kb.initial) {
      return ka.initial.localeCompare(kb.initial);
    }
    if (ka.firstPy !== kb.firstPy) {
      return ka.firstPy.localeCompare(kb.firstPy);
    }
    return PINYIN_COLLATOR.compare(a.name, b.name);
  });
}

export function fuzzySearchFoods(query: string, pool: FoodItem[]): FoodItem[] {
  const q = query.trim();
  if (!q) return pool;

  return pool
    .map((item) => {
      // 名称精准匹配权重最高，其次品牌/口味，再次别名（不再因无关单字重叠拉出错误食材）
      const nameScore = scoreSingleField(item.name, q, true);
      const brandScore = item.brand ? Math.round(scoreSingleField(item.brand, q, false) * 0.92) : 0;
      const flavorScore = (item.flavors ?? []).reduce((mx, f) => {
        const s1 = Math.round(scoreSingleField(f.name, q, false) * 0.9);
        const s2 = Math.round(scoreSingleField(`${item.name}${f.name}`, q, true) * 0.92);
        return Math.max(mx, s1, s2);
      }, 0);
      const aliasScore = (item.aliases ?? []).reduce(
        (mx, a) => Math.max(mx, Math.round(scoreSingleField(a, q, false) * 0.88)),
        0
      );
      const best = Math.max(nameScore, brandScore, flavorScore, aliasScore);
      return { item, score: best };
    })
    .filter((x) => x.score >= 52)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.item);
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

export function estimateExerciseCalories(met: number, weightKg: number, durationMin: number): number {
  return Math.round((met * 3.5 * weightKg * durationMin) / 200);
}
