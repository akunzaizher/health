import type {
  FoodCategory,
  FoodItem,
  FoodLibraryCategory,
  GlycemicLevel,
  MealType,
} from '../types/health';

function item(
  id: string,
  name: string,
  brand: string,
  origin: string,
  category: FoodCategory,
  libraryCategory: FoodLibraryCategory,
  mealScopes: MealType[],
  isSnack: boolean,
  kcal: number,
  protein: number,
  carbs: number,
  fat: number,
  sodiumMg: number,
  defaultServingG: number,
  intlHealthyServingG: number,
  giLevel: GlycemicLevel,
  servingHint: string,
  aliases: string[] = []
): FoodItem {
  return {
    id,
    name,
    brand,
    origin,
    category,
    libraryCategory,
    mealScopes,
    isSnack,
    giLevel,
    per100g: {
      kcal,
      kj: Math.round(kcal * 4.184),
      protein,
      carbs,
      fat,
      sodiumMg,
    },
    defaultServingG,
    intlHealthyServingG,
    servingHint,
    aliases: [brand, ...aliases],
  };
}

const ice = (
  id: string,
  name: string,
  brand: string,
  origin: string,
  kcal: number,
  p: number,
  c: number,
  f: number,
  na: number,
  defG: number,
  healthyG: number,
  gi: GlycemicLevel,
  hint: string,
  aliases: string[] = []
): FoodItem =>
  item(
    id,
    name,
    brand,
    origin,
    '包装零食',
    '零食冰品',
    ['snack'],
    true,
    kcal,
    p,
    c,
    f,
    na,
    defG,
    healthyG,
    gi,
    hint,
    ['冰淇淋', '雪糕', ...aliases]
  );

const drink = (
  id: string,
  name: string,
  brand: string,
  origin: string,
  kcal: number,
  p: number,
  c: number,
  f: number,
  na: number,
  defG: number,
  healthyG: number,
  gi: GlycemicLevel,
  hint: string,
  aliases: string[] = [],
  mealScopes: MealType[] = ['snack'],
  isSnack = true
): FoodItem =>
  item(
    id,
    name,
    brand,
    origin,
    '饮品',
    '乳品饮品',
    mealScopes,
    isSnack,
    kcal,
    p,
    c,
    f,
    na,
    defG,
    healthyG,
    gi,
    hint,
    aliases
  );

const dairy = (
  id: string,
  name: string,
  brand: string,
  origin: string,
  kcal: number,
  p: number,
  c: number,
  f: number,
  na: number,
  defG: number,
  healthyG: number,
  gi: GlycemicLevel,
  hint: string,
  aliases: string[] = [],
  mealScopes: MealType[] = ['breakfast', 'late_night']
): FoodItem =>
  item(
    id,
    name,
    brand,
    origin,
    '饮品',
    '乳品饮品',
    mealScopes,
    false,
    kcal,
    p,
    c,
    f,
    na,
    defG,
    healthyG,
    gi,
    hint,
    aliases
  );

const snack = (
  id: string,
  name: string,
  brand: string,
  origin: string,
  kcal: number,
  p: number,
  c: number,
  f: number,
  na: number,
  defG: number,
  healthyG: number,
  gi: GlycemicLevel,
  hint: string,
  aliases: string[] = [],
  libCat: FoodLibraryCategory = '零食冰品'
): FoodItem =>
  item(
    id,
    name,
    brand,
    origin,
    '包装零食',
    libCat,
    ['snack'],
    true,
    kcal,
    p,
    c,
    f,
    na,
    defG,
    healthyG,
    gi,
    hint,
    aliases
  );

const meal = (
  id: string,
  name: string,
  brand: string,
  origin: string,
  role: FoodCategory,
  libCat: FoodLibraryCategory,
  scopes: MealType[],
  kcal: number,
  p: number,
  c: number,
  f: number,
  na: number,
  defG: number,
  healthyG: number,
  gi: GlycemicLevel,
  hint: string,
  aliases: string[] = []
): FoodItem =>
  item(
    id,
    name,
    brand,
    origin,
    role,
    libCat,
    scopes,
    false,
    kcal,
    p,
    c,
    f,
    na,
    defG,
    healthyG,
    gi,
    hint,
    aliases
  );

/**
 * 实体餐饮门店与包装食品品牌深度扩充库（基于各品牌及门店官方标示与营养成分表整理）：
 * 1. 新增 7 大实体连锁门店（塔斯汀、老乡鸡、达美乐、和府捞面、西贝莜面村、华莱士、盒马）
 * 2. 全面扩充现有 23 家实体餐饮/茶饮/咖啡/甜品/卤味连锁门店单品数
 * 3. 全面扩充 70+ 包装食品品牌产品线，消除单薄品牌
 */
export const BRAND_PRODUCTS_EXTRA: FoodItem[] = [
  // ================ 一、新增实体餐饮 / 零售连锁门店 ================
  // 塔斯汀 Tastien
  meal('bp2-meal-tastien-spicy', '塔斯汀 招牌香辣鸡腿中国汉堡', '塔斯汀', '中国', '快餐外食', '快餐速食', ['lunch', 'dinner', 'late_night'], 197, 12.2, 22.8, 6.4, 480, 195, 175, 'high', '1个约195g', ['tastien', '中国汉堡', '香辣鸡腿堡']),
  meal('bp2-meal-tastien-rattan', '塔斯汀 藤椒鸡腿中国汉堡', '塔斯汀', '中国', '快餐外食', '快餐速食', ['lunch', 'dinner', 'late_night'], 204, 12.0, 23.0, 7.1, 510, 195, 175, 'high', '1个约195g', ['tastien', '藤椒汉堡']),
  meal('bp2-meal-tastien-duck', '塔斯汀 北京烤鸭中国汉堡', '塔斯汀', '中国', '快餐外食', '快餐速食', ['lunch', 'dinner'], 218, 11.4, 24.5, 8.2, 520, 190, 165, 'high', '1个约190g', ['tastien', '烤鸭汉堡']),
  meal('bp2-meal-tastien-fries', '塔斯汀 粗薯条（中份）', '塔斯汀', '中国', '主食', '快餐速食', ['lunch', 'dinner', 'late_night'], 292, 3.6, 39.0, 13.5, 290, 115, 75, 'high', '中份约115g', ['tastien', '粗薯']),
  meal('bp2-meal-tastien-wings', '塔斯汀 招牌香辣鸡翅', '塔斯汀', '中国', '蛋白质', '快餐速食', ['lunch', 'dinner', 'late_night'], 284, 17.8, 12.6, 18.0, 610, 80, 70, 'medium', '2块约80g可食部', ['tastien', '香辣鸡翅']),

  // 老乡鸡 Laoxiangji
  meal('bp2-meal-lxj-soup', '老乡鸡 肥西老母鸡汤（小份）', '老乡鸡', '中国', '快餐外食', '快餐速食', ['breakfast', 'lunch', 'dinner'], 63, 4.8, 1.2, 4.2, 290, 280, 280, 'low', '小份约280g', ['老母鸡汤', '肥西老母鸡汤']),
  meal('bp2-meal-lxj-scallion', '老乡鸡 葱油鸡', '老乡鸡', '中国', '蛋白质', '快餐速食', ['lunch', 'dinner'], 196, 20.8, 2.4, 11.6, 460, 160, 140, 'low', '1份约160g', ['葱油鸡']),
  meal('bp2-meal-lxj-pork', '老乡鸡 农家小炒肉', '老乡鸡', '中国', '快餐外食', '快餐速食', ['lunch', 'dinner'], 212, 13.5, 5.4, 15.2, 560, 170, 140, 'low', '1份约170g', ['农家小炒肉', '辣椒炒肉']),
  meal('bp2-meal-lxj-meicai', '老乡鸡 梅菜扣肉', '老乡鸡', '中国', '快餐外食', '快餐速食', ['lunch', 'dinner'], 318, 11.2, 7.6, 27.2, 620, 150, 95, 'low', '1份约150g', ['梅菜扣肉']),
  meal('bp2-meal-lxj-potato', '老乡鸡 清炒土豆丝', '老乡鸡', '中国', '快餐外食', '快餐速食', ['lunch', 'dinner'], 83, 1.8, 12.6, 2.9, 320, 180, 160, 'medium', '1份约180g', ['土豆丝']),
  meal('bp2-meal-lxj-giblets', '老乡鸡 香辣鸡杂', '老乡鸡', '中国', '蛋白质', '快餐速食', ['lunch', 'dinner'], 154, 16.4, 4.5, 7.8, 590, 160, 140, 'low', '1份约160g', ['香辣鸡杂']),

  // 达美乐 Domino's
  meal('bp2-meal-domino-potato', '达美乐 美国风情土豆培根披萨', '达美乐', '美国', '主食', '快餐速食', ['lunch', 'dinner'], 268, 10.6, 29.5, 12.0, 520, 150, 120, 'high', '2角约150g', ['dominos', '土豆培根披萨']),
  meal('bp2-meal-domino-egg', '达美乐 金沙咸蛋黄嫩鸡披萨', '达美乐', '美国', '主食', '快餐速食', ['lunch', 'dinner'], 276, 11.8, 28.0, 13.0, 560, 150, 120, 'high', '2角约150g', ['dominos', '咸蛋黄披萨']),
  meal('bp2-meal-domino-durian', '达美乐 苏丹王榴莲多多披萨', '达美乐', '美国', '主食', '快餐速食', ['lunch', 'dinner'], 282, 8.6, 34.8, 12.0, 340, 150, 115, 'high', '2角约150g', ['dominos', '榴莲披萨']),
  meal('bp2-meal-domino-margherita', '达美乐 经典玛格丽特披萨', '达美乐', '美国', '主食', '快餐速食', ['lunch', 'dinner'], 245, 9.6, 31.2, 8.8, 460, 130, 120, 'high', '2角约130g', ['dominos', '玛格丽特披萨']),
  meal('bp2-meal-domino-bolognese', '达美乐 经典意式肉酱披萨', '达美乐', '美国', '主食', '快餐速食', ['lunch', 'dinner'], 260, 11.2, 29.0, 10.8, 540, 150, 120, 'high', '2角约150g', ['dominos', '肉酱披萨']),

  // 和府捞面
  meal('bp2-meal-hefu-pork', '和府捞面 草本猪软骨面', '和府捞面', '中国', '主食', '快餐速食', ['lunch', 'dinner'], 135, 6.2, 17.8, 4.2, 540, 520, 420, 'medium', '1碗约520g', ['猪软骨面', '草本汤面']),
  meal('bp2-meal-hefu-tomato', '和府捞面 草本番茄肥牛面', '和府捞面', '中国', '主食', '快餐速食', ['lunch', 'dinner'], 128, 5.8, 16.5, 4.1, 490, 520, 420, 'medium', '1碗约520g', ['番茄肥牛面']),
  meal('bp2-meal-hefu-sourbeef', '和府捞面 酸辣雪花肥牛面', '和府捞面', '中国', '主食', '快餐速食', ['lunch', 'dinner'], 142, 6.4, 17.4, 5.0, 580, 520, 400, 'medium', '1碗约520g', ['酸辣肥牛面']),
  meal('bp2-meal-hefu-chicken', '和府捞面 松茸菌菇鸡汤面', '和府捞面', '中国', '主食', '快餐速食', ['lunch', 'dinner'], 116, 5.6, 16.2, 3.0, 460, 500, 450, 'medium', '1碗约500g', ['菌菇鸡汤面']),

  // 西贝莜面村
  meal('bp2-meal-xibei-youmian', '西贝莜面村 西红柿浇汁莜面鱼鱼', '西贝莜面村', '中国', '主食', '快餐速食', ['lunch', 'dinner'], 118, 4.2, 19.6, 2.4, 310, 350, 300, 'low', '1份约350g', ['西贝', '莜面鱼鱼', '莜面']),
  meal('bp2-meal-xibei-cake', '西贝莜面村 黄米凉糕', '西贝莜面村', '中国', '主食', '快餐速食', ['lunch', 'dinner'], 212, 3.8, 46.5, 1.2, 24, 140, 100, 'high', '1份约140g', ['西贝', '黄米凉糕']),
  meal('bp2-meal-xibei-beef', '西贝莜面村 蒙古牛大骨（可食肉）', '西贝莜面村', '中国', '蛋白质', '快餐速食', ['lunch', 'dinner'], 198, 25.4, 2.0, 9.8, 520, 180, 150, 'low', '约180g可食肉', ['西贝', '牛大骨']),
  meal('bp2-meal-xibei-noodle', '西贝莜面村 张爷爷空心挂面（西红柿汤）', '西贝莜面村', '中国', '主食', '快餐速食', ['lunch', 'dinner'], 106, 3.6, 17.8, 2.2, 390, 360, 320, 'medium', '1碗约360g', ['西贝', '空心挂面']),

  // 华莱士 Wallace
  meal('bp2-meal-wallace-chicken', '华莱士 招牌蜜汁手扒鸡（去骨肉）', '华莱士', '中国', '蛋白质', '快餐速食', ['lunch', 'dinner', 'late_night'], 226, 22.4, 4.6, 13.2, 580, 180, 140, 'low', '约180g鸡肉', ['wallace', '全鸡', '手扒鸡']),
  meal('bp2-meal-wallace-burger', '华莱士 香辣鸡腿堡', '华莱士', '中国', '快餐外食', '快餐速食', ['lunch', 'dinner', 'late_night'], 238, 8.5, 25.0, 11.2, 450, 200, 165, 'high', '1个约200g', ['wallace', '香辣鸡腿堡']),
  meal('bp2-meal-wallace-roll', '华莱士 老北京鸡肉卷', '华莱士', '中国', '快餐外食', '快餐速食', ['lunch', 'dinner'], 228, 10.2, 26.8, 8.8, 470, 180, 160, 'high', '1卷约180g', ['wallace', '鸡肉卷']),
  meal('bp2-meal-wallace-wings', '华莱士 香辣鸡翅', '华莱士', '中国', '蛋白质', '快餐速食', ['lunch', 'dinner', 'late_night'], 288, 17.4, 13.8, 18.2, 620, 75, 70, 'medium', '2块约75g可食部', ['wallace', '香辣鸡翅']),

  // 盒马 Freshippo
  snack('bp2-snk-hema-swissroll', '盒马 原味瑞士卷', '盒马', '中国', 320, 7.5, 26.5, 20.5, 210, 90, 65, 'high', '1块约90g', ['freshippo', '盒马瑞士卷', '瑞士卷']),
  snack('bp2-snk-hema-earlgrey', '盒马 伯爵红茶瑞士卷', '盒马', '中国', 326, 7.2, 27.8, 20.8, 205, 90, 65, 'high', '1块约90g', ['freshippo', '伯爵瑞士卷']),
  snack('bp2-snk-hema-mochi', '盒马 经典Q心麻薯', '盒马', '中国', 365, 5.0, 54.0, 14.0, 250, 40, 40, 'high', '1个约40g', ['freshippo', '盒马麻薯', '麻薯']),
  snack('bp2-snk-hema-crepe', '盒马 榴莲千层蛋糕', '盒马', '中国', 288, 4.8, 28.4, 17.2, 165, 95, 70, 'high', '1份约95g', ['freshippo', '榴莲千层']),
  snack('bp2-snk-hema-mooncake', '盒马 现烤鲜肉月饼', '盒马', '中国', 392, 9.6, 36.2, 23.4, 420, 60, 50, 'high', '1个约60g', ['freshippo', '鲜肉月饼']),
  meal('bp2-meal-hema-soba', '盒马 低脂荞麦方便面（干面）', '盒马', '中国', '主食', '主食菜肴', ['breakfast', 'lunch', 'dinner'], 342, 12.6, 68.5, 1.8, 240, 65, 65, 'low', '1饼65g', ['freshippo', '荞麦面']),

  // ================ 二、现有实体餐饮 / 茶饮 / 咖啡 / 卤味门店扩充 ================
  // 麦当劳 McDonald's (+5 -> 15)
  meal('bp2-meal-mcd-fish', '麦当劳 麦香鱼汉堡', '麦当劳', '美国', '快餐外食', '快餐速食', ['lunch', 'dinner'], 256, 11.4, 26.2, 11.8, 460, 142, 142, 'high', '1个约142g', ['mcdonalds', '麦香鱼']),
  meal('bp2-meal-mcd-angus', '麦当劳 安格斯厚牛培根堡', '麦当劳', '美国', '快餐外食', '快餐速食', ['lunch', 'dinner'], 264, 15.2, 16.5, 15.4, 520, 250, 170, 'medium', '1个约250g', ['mcdonalds', '安格斯厚牛']),
  meal('bp2-meal-mcd-crispy', '麦当劳 麦麦脆汁鸡（琵琶腿/鸡胸）', '麦当劳', '美国', '蛋白质', '快餐速食', ['lunch', 'dinner', 'late_night'], 248, 21.8, 9.6, 13.8, 590, 140, 120, 'low', '1块约140g可食部', ['mcdonalds', '脆汁鸡']),
  meal('bp2-meal-mcd-mcchicken', '麦当劳 麦香鸡汉堡', '麦当劳', '美国', '快餐外食', '快餐速食', ['lunch', 'dinner'], 262, 11.6, 26.8, 12.2, 480, 160, 150, 'high', '1个约160g', ['mcdonalds', '麦香鸡']),
  meal('bp2-meal-mcd-cheese', '麦当劳 吉士汉堡', '麦当劳', '美国', '快餐外食', '快餐速食', ['lunch', 'dinner', 'late_night'], 264, 13.4, 26.5, 11.4, 590, 118, 118, 'high', '1个约118g', ['mcdonalds', '吉士汉堡']),

  // 肯德基 KFC (+5 -> 13)
  meal('bp2-meal-kfc-nuggets', '肯德基 黄金鸡块', '肯德基', '美国', '蛋白质', '快餐速食', ['lunch', 'dinner', 'late_night'], 272, 15.6, 17.0, 15.8, 560, 90, 75, 'medium', '5块约90g', ['kfc', '黄金鸡块']),
  meal('bp2-meal-kfc-popcorn', '肯德基 劲爆鸡米花（中份）', '肯德基', '美国', '蛋白质', '快餐速食', ['lunch', 'dinner', 'late_night'], 318, 15.2, 22.4, 18.8, 660, 85, 65, 'medium', '中份约85g', ['kfc', '鸡米花']),
  meal('bp2-meal-kfc-spicywings', '肯德基 香辣鸡翅', '肯德基', '美国', '蛋白质', '快餐速食', ['lunch', 'dinner', 'late_night'], 298, 18.0, 13.2, 19.2, 640, 78, 70, 'medium', '2块约78g可食部', ['kfc', '香辣鸡翅']),
  meal('bp2-meal-kfc-fries', '肯德基 薯霸王（中份）', '肯德基', '美国', '主食', '快餐速食', ['lunch', 'dinner', 'late_night'], 304, 3.8, 40.2, 14.2, 285, 115, 75, 'high', '中份约115g', ['kfc', '薯条', '薯霸王']),
  meal('bp2-meal-kfc-youtiao', '肯德基 安心油条', '肯德基', '中国', '主食', '快餐速食', ['breakfast'], 386, 7.2, 49.5, 17.8, 540, 52, 45, 'high', '1根约52g', ['kfc', '安心油条', '油条']),

  // 汉堡王 Burger King (+4 -> 6)
  meal('bp2-meal-bk-dblwhopper', '汉堡王 双层皇堡', '汉堡王', '美国', '快餐外食', '快餐速食', ['lunch', 'dinner'], 259, 15.2, 14.6, 15.6, 430, 370, 200, 'medium', '1个约370g', ['burger king', '双层华堡', '双层皇堡']),
  meal('bp2-meal-bk-angus', '汉堡王 安格斯厚牛芝士堡', '汉堡王', '美国', '快餐外食', '快餐速食', ['lunch', 'dinner'], 268, 14.8, 17.6, 15.4, 490, 240, 170, 'medium', '1个约240g', ['burger king', '安格斯厚牛']),
  meal('bp2-meal-bk-tenders', '汉堡王 狠霸王鸡条', '汉堡王', '美国', '蛋白质', '快餐速食', ['lunch', 'dinner', 'late_night'], 278, 16.4, 18.5, 15.4, 610, 85, 75, 'medium', '4条约85g', ['burger king', '王道鸡条']),
  meal('bp2-meal-bk-fries', '汉堡王 霸王薯条（中份）', '汉堡王', '美国', '主食', '快餐速食', ['lunch', 'dinner', 'late_night'], 298, 3.6, 41.0, 13.4, 310, 115, 75, 'high', '中份约115g', ['burger king', '薯条']),

  // 必胜客 Pizza Hut (+4 -> 6)
  meal('bp2-meal-ph-bolognese', '必胜客 经典意式肉酱面', '必胜客', '美国', '主食', '快餐速食', ['lunch', 'dinner'], 154, 6.4, 21.8, 4.4, 410, 320, 260, 'medium', '1盘约320g', ['pizza hut', '意式肉酱面']),
  meal('bp2-meal-ph-wings', '必胜客 浓情烤翅', '必胜客', '美国', '蛋白质', '快餐速食', ['lunch', 'dinner'], 226, 22.0, 6.2, 12.6, 560, 80, 75, 'low', '2块约80g可食部', ['pizza hut', '浓情烤翅']),
  meal('bp2-meal-ph-seafood', '必胜客 海鲜至尊披萨（铁盘）', '必胜客', '美国', '主食', '快餐速食', ['lunch', 'dinner'], 248, 11.8, 28.4, 9.6, 520, 160, 130, 'high', '2角约160g', ['pizza hut', '海鲜至尊']),
  meal('bp2-meal-ph-bacon', '必胜客 培根蔬萃披萨', '必胜客', '美国', '主食', '快餐速食', ['lunch', 'dinner'], 244, 10.4, 29.2, 9.4, 490, 160, 130, 'high', '2角约160g', ['pizza hut', '培根蔬萃']),

  // 赛百味 Subway (+4 -> 6)
  meal('bp2-meal-subway-bmt', '赛百味 意式经典 BMT 6寸三明治', '赛百味', '美国', '主食', '快餐速食', ['breakfast', 'lunch', 'dinner'], 187, 9.1, 18.3, 7.0, 550, 230, 210, 'medium', '6寸约230g', ['subway', '意式经典', 'bmt']),
  meal('bp2-meal-subway-teriyaki', '赛百味 香烤照烧鸡6寸三明治', '赛百味', '美国', '主食', '快餐速食', ['breakfast', 'lunch', 'dinner'], 162, 11.2, 22.4, 2.8, 420, 235, 220, 'medium', '6寸约235g', ['subway', '照烧鸡']),
  meal('bp2-meal-subway-beef', '赛百味 香烤牛肉6寸三明治', '赛百味', '美国', '主食', '快餐速食', ['lunch', 'dinner'], 156, 11.4, 19.2, 3.4, 380, 225, 220, 'low', '6寸约225g', ['subway', '香烤牛肉']),
  meal('bp2-meal-subway-club', '赛百味 百味俱乐部6寸三明治', '赛百味', '美国', '主食', '快餐速食', ['lunch', 'dinner'], 160, 11.6, 19.0, 3.8, 430, 230, 220, 'low', '6寸约230g', ['subway', '百味俱乐部']),

  // 萨莉亚 Saizeriya (+4 -> 5)
  meal('bp2-meal-saiz-doria', '萨莉亚 米兰风味肉酱焗饭', '萨莉亚', '日本', '主食', '快餐速食', ['lunch', 'dinner'], 168, 6.2, 21.6, 6.2, 390, 310, 250, 'high', '1份约310g', ['saizeriya', '肉酱焗饭']),
  meal('bp2-meal-saiz-escargot', '萨莉亚 蒜香黄油蜗牛', '萨莉亚', '日本', '蛋白质', '快餐速食', ['lunch', 'dinner'], 186, 10.4, 4.2, 14.2, 460, 120, 100, 'low', '1份6只约120g', ['saizeriya', '蒜香蜗牛']),
  meal('bp2-meal-saiz-wings', '萨莉亚 香烤鸡翅', '萨莉亚', '日本', '蛋白质', '快餐速食', ['lunch', 'dinner'], 224, 21.8, 3.2, 13.8, 490, 100, 90, 'low', '3只约100g可食部', ['saizeriya', '烤鸡翅']),
  meal('bp2-meal-saiz-salad', '萨莉亚 金枪鱼沙拉', '萨莉亚', '日本', '快餐外食', '快餐速食', ['lunch', 'dinner'], 92, 6.8, 5.4, 4.8, 280, 180, 180, 'low', '1盘约180g', ['saizeriya', '金枪鱼沙拉']),

  // 吉野家 Yoshinoya (+4 -> 5)
  meal('bp2-meal-yosh-teriyaki', '吉野家 招牌照烧煎鸡饭（中碗）', '吉野家', '日本', '主食', '快餐速食', ['lunch', 'dinner'], 178, 9.2, 23.8, 5.0, 410, 380, 310, 'high', '中碗约380g', ['yoshinoya', '煎鸡饭', '照烧鸡排饭']),
  meal('bp2-meal-yosh-combo', '吉野家 双拼饭（肥牛+照烧鸡）', '吉野家', '日本', '主食', '快餐速食', ['lunch', 'dinner'], 184, 9.4, 22.8, 6.0, 430, 400, 320, 'high', '1碗约400g', ['yoshinoya', '双拼饭']),
  meal('bp2-meal-yosh-kimchi', '吉野家 泡菜肥牛饭（中碗）', '吉野家', '日本', '主食', '快餐速食', ['lunch', 'dinner'], 168, 7.2, 22.4, 5.4, 460, 380, 310, 'high', '中碗约380g', ['yoshinoya', '泡菜牛肉饭']),
  meal('bp2-meal-yosh-onsen', '吉野家 温泉蛋肥牛饭（中碗）', '吉野家', '日本', '主食', '快餐速食', ['lunch', 'dinner'], 174, 8.2, 21.4, 6.1, 380, 400, 320, 'medium', '中碗约400g', ['yoshinoya', '温泉蛋牛丼']),

  // 海底捞 (+3 -> 4)
  meal('bp2-meal-hdl-spicybeef', '海底捞 麻辣嫩牛自热小火锅（整份）', '海底捞', '中国', '快餐外食', '快餐速食', ['lunch', 'dinner', 'late_night'], 146, 4.6, 17.8, 6.2, 740, 380, 290, 'medium', '1盒约380g', ['haidilao', '自热火锅', '麻辣嫩牛']),
  meal('bp2-meal-hdl-tripe', '海底捞 脆爽牛肚自热小火锅（整份）', '海底捞', '中国', '快餐外食', '快餐速食', ['lunch', 'dinner'], 138, 4.9, 17.2, 5.4, 710, 380, 300, 'medium', '1盒约380g', ['haidilao', '脆爽牛肚']),
  meal('bp2-meal-hdl-shrimp', '海底捞 招牌虾滑（火锅煮熟）', '海底捞', '中国', '蛋白质', '快餐速食', ['lunch', 'dinner'], 108, 17.5, 4.8, 1.8, 480, 150, 150, 'low', '1份150g', ['haidilao', '虾滑']),

  // 山姆 Member's Mark (+4 -> 10)
  snack('bp2-snk-sams-tiramisu', '山姆 Member’s Mark 经典提拉米苏', '山姆', '全球', 298, 4.8, 28.5, 18.2, 140, 90, 65, 'high', '1块约90g', ['提拉米苏', '山姆提拉米苏']),
  snack('bp2-snk-sams-earlgrey', '山姆 Member’s Mark 伯爵红茶瑞士卷', '山姆', '全球', 352, 5.6, 32.0, 22.4, 180, 75, 60, 'high', '1块约75g', ['伯爵瑞士卷']),
  snack('bp2-snk-sams-durian', '山姆 Member’s Mark 榴莲千层蛋糕', '山姆', '全球', 292, 4.6, 29.0, 17.4, 155, 100, 70, 'high', '1块约100g', ['山姆榴莲千层']),
  meal('bp2-meal-sams-drumstick', '山姆 Member’s Mark 烤鸡腿（去骨肉）', '山姆', '美国', '蛋白质', '快餐速食', ['lunch', 'dinner'], 204, 22.8, 2.8, 11.2, 510, 150, 140, 'low', '1只约150g可食肉', ['山姆烤鸡腿']),

  // 瑞幸 Luckin (+4 -> 11)
  drink('bp2-tea-luckin-latte', '瑞幸 经典拿铁（不另加糖）', '瑞幸', '中国', 36, 2.1, 3.1, 1.7, 38, 380, 350, 'low', '大杯380ml', ['luckin', '经典拿铁']),
  drink('bp2-tea-luckin-yeyun', '瑞幸 椰云拿铁（不另加糖）', '瑞幸', '中国', 52, 1.2, 6.0, 2.6, 46, 380, 300, 'medium', '大杯380ml', ['luckin', '椰云拿铁']),
  drink('bp2-tea-luckin-butter', '瑞幸 小黄油拿铁（少糖）', '瑞幸', '中国', 68, 2.0, 8.2, 3.0, 56, 380, 260, 'medium', '大杯380ml', ['luckin', '小黄油拿铁']),
  drink('bp2-tea-luckin-meteor', '瑞幸 陨石拿铁（标准糖）', '瑞幸', '中国', 74, 1.9, 10.4, 2.7, 50, 380, 240, 'high', '大杯380ml', ['luckin', '陨石拿铁']),

  // 星巴克 Starbucks (+3 -> 10)
  drink('bp2-tea-sbux-vanilla', '星巴克 香草风味拿铁（大杯）', '星巴克', '美国', 56, 2.3, 7.4, 1.9, 44, 473, 280, 'high', '大杯473ml', ['starbucks', '香草拿铁']),
  drink('bp2-tea-sbux-tea', '星巴克 红茶拿铁（大杯）', '星巴克', '美国', 52, 2.1, 6.8, 1.8, 42, 473, 300, 'medium', '大杯473ml', ['starbucks', '红茶拿铁']),
  drink('bp2-tea-sbux-hibiscus', '星巴克 冰摇红莓黑加仑茶（大杯）', '星巴克', '美国', 28, 0.1, 6.8, 0.0, 8, 473, 355, 'medium', '大杯473ml', ['starbucks', '红莓黑加仑']),

  // 霸王茶姬 CHAGEE (+3 -> 8)
  drink('bp2-tea-chagee-chunshan', '霸王茶姬 醒时春山（不另加糖）', '霸王茶姬', '中国', 30, 0.9, 3.2, 1.4, 24, 470, 380, 'low', '中杯470ml', ['chagee', '醒时春山']),
  drink('bp2-tea-chagee-baiwu', '霸王茶姬 白雾红尘（不另加糖）', '霸王茶姬', '中国', 32, 1.0, 3.5, 1.4, 25, 470, 380, 'low', '中杯470ml', ['chagee', '白雾红尘']),
  drink('bp2-tea-chagee-camellia', '霸王茶姬 寻香山茶（不另加糖）', '霸王茶姬', '中国', 31, 0.9, 3.4, 1.4, 24, 470, 380, 'low', '中杯470ml', ['chagee', '寻香山茶']),

  // 喜茶 HEYTEA (+3 -> 7)
  drink('bp2-tea-heytea-lightberry', '喜茶 多肉葡萄去芝士（不另加糖）', '喜茶', '中国', 34, 0.3, 8.2, 0.1, 14, 500, 350, 'medium', '1杯500ml', ['heytea', '轻多肉葡萄']),
  drink('bp2-tea-heytea-greengrape', '喜茶 多肉青提（少甜）', '喜茶', '中国', 42, 0.4, 9.8, 0.2, 16, 500, 300, 'medium', '1杯500ml', ['heytea', '多肉青提']),
  drink('bp2-tea-heytea-lemon', '喜茶 纯绿妍轻柠茶（少甜）', '喜茶', '中国', 26, 0.1, 6.4, 0.0, 12, 500, 350, 'medium', '1杯500ml', ['heytea', '绿妍轻柠茶']),

  // 奈雪的茶 Nayuki (+4 -> 6)
  drink('bp2-tea-nayuki-jasmine', '奈雪的茶 茉莉初雪纯茶（无糖）', '奈雪的茶', '中国', 2, 0.0, 0.4, 0.0, 6, 500, 500, 'low', '1杯500ml', ['nayuki', '茉莉初雪']),
  drink('bp2-tea-nayuki-duck', '奈雪的茶 鸭屎香宝藏茶（少糖）', '奈雪的茶', '中国', 68, 1.4, 10.8, 2.2, 34, 500, 250, 'medium', '1杯500ml', ['nayuki', '鸭屎香']),
  drink('bp2-tea-nayuki-oilplum', '奈雪的茶 霸气玉油柑（少糖）', '奈雪的茶', '中国', 32, 0.3, 7.6, 0.1, 12, 500, 350, 'medium', '1杯500ml', ['nayuki', '霸气玉油柑']),
  drink('bp2-tea-nayuki-gold', '奈雪的茶 金色山脉珍珠奶茶（少糖）', '奈雪的茶', '中国', 78, 1.3, 13.2, 2.2, 36, 500, 220, 'high', '1杯500ml', ['nayuki', '金色山脉']),

  // 蜜雪冰城 Mixue (+3 -> 8)
  drink('bp2-tea-mxbc-orange', '蜜雪冰城 棒打鲜橙（正常糖）', '蜜雪冰城', '中国', 36, 0.3, 8.8, 0.0, 14, 550, 300, 'medium', '1杯550ml', ['mixue', '棒打鲜橙']),
  drink('bp2-tea-mxbc-shake', '蜜雪冰城 草莓摇摇奶昔', '蜜雪冰城', '中国', 86, 1.6, 14.5, 2.4, 42, 480, 200, 'high', '1杯480ml', ['mixue', '摇摇奶昔']),
  drink('bp2-tea-mxbc-amer', '蜜雪冰城 美式咖啡（无糖）', '蜜雪冰城', '中国', 3, 0.2, 0.4, 0.0, 8, 450, 450, 'low', '1杯450ml', ['mixue', '幸运咖', '蜜雪美式'], ['breakfast', 'lunch', 'snack'], false),

  // 茶百道 ChaPanda (+4 -> 6)
  drink('bp2-tea-cbd-watermelon', '茶百道 西瓜波波（不另加糖）', '茶百道', '中国', 19, 0.3, 4.4, 0.1, 10, 500, 450, 'low', '1杯500ml', ['chapanda', '西瓜波波']),
  drink('bp2-tea-cbd-jasmine', '茶百道 茉莉奶绿（少糖）', '茶百道', '中国', 62, 1.1, 10.2, 1.8, 30, 500, 260, 'medium', '1杯500ml', ['chapanda', '茉莉奶绿']),
  drink('bp2-tea-cbd-taro', '茶百道 芋泥波波奶茶（少糖）', '茶百道', '中国', 86, 1.5, 14.8, 2.3, 38, 500, 200, 'high', '1杯500ml', ['chapanda', '芋泥波波']),
  drink('bp2-tea-cbd-taroball', '茶百道 招牌芋圆奶茶（少糖）', '茶百道', '中国', 82, 1.4, 14.2, 2.1, 36, 500, 220, 'high', '1杯500ml', ['chapanda', '招牌芋圆']),

  // 古茗 GoodMe (+4 -> 5)
  drink('bp2-tea-gm-citrus', '古茗 青橘芦荟（不另加糖）', '古茗', '中国', 21, 0.2, 5.0, 0.0, 12, 500, 450, 'low', '1杯500ml', ['goodme', '青橘芦荟']),
  drink('bp2-tea-gm-berry', '古茗 芝士莓莓（少糖）', '古茗', '中国', 58, 1.0, 9.8, 1.6, 34, 500, 250, 'medium', '1杯500ml', ['goodme', '芝士莓莓']),
  drink('bp2-tea-gm-milk', '古茗 龙井香青团/厚乳炖奶（少糖）', '古茗', '中国', 88, 1.8, 13.6, 2.9, 44, 500, 200, 'high', '1杯500ml', ['goodme', '炖奶', '厚乳']),
  drink('bp2-tea-gm-lemon', '古茗 鲜活柠檬水（少糖）', '古茗', '中国', 24, 0.1, 5.8, 0.0, 10, 600, 400, 'medium', '1杯600ml', ['goodme', '柠檬水']),

  // 一点点 Alittle (+3 -> 4)
  drink('bp2-tea-al-siji', '一点点 四季奶青（半糖）', '一点点', '中国', 68, 0.9, 11.4, 2.1, 32, 500, 240, 'high', '1杯500ml', ['1点点', '四季奶青']),
  drink('bp2-tea-al-icecream', '一点点 冰淇淋红茶（半糖）', '一点点', '中国', 64, 0.8, 11.2, 1.8, 28, 500, 240, 'high', '1杯500ml', ['1点点', '冰淇淋红茶']),
  drink('bp2-tea-al-macchiato', '一点点 红茶玛奇朵（半糖）', '一点点', '中国', 58, 0.9, 9.6, 1.8, 34, 500, 260, 'medium', '1杯500ml', ['1点点', '红茶玛奇朵']),

  // Manner (+3 -> 5)
  drink('bp2-tea-manner-oat', 'Manner 燕麦拿铁（无糖）', 'Manner', '中国', 46, 0.9, 6.4, 1.8, 40, 355, 320, 'medium', '1杯355ml', ['manner咖啡', '燕麦拿铁']),
  drink('bp2-tea-manner-ginger', 'Manner 干姜美式', 'Manner', '中国', 26, 0.2, 6.2, 0.0, 12, 355, 355, 'medium', '1杯355ml', ['manner咖啡', '干姜美式']),
  drink('bp2-tea-manner-cheese', 'Manner 海盐芝士拿铁', 'Manner', '中国', 64, 2.3, 6.8, 3.0, 72, 355, 260, 'medium', '1杯355ml', ['manner咖啡', '海盐芝士拿铁']),

  // 库迪 Cotti (+3 -> 4)
  drink('bp2-tea-cotti-latte', '库迪 经典拿铁（不另加糖）', '库迪', '中国', 42, 2.1, 3.6, 2.0, 38, 380, 350, 'low', '1杯380ml', ['cotti', '库迪拿铁']),
  drink('bp2-tea-cotti-amer', '库迪 标准美式咖啡（无糖）', '库迪', '中国', 3, 0.2, 0.4, 0.0, 8, 380, 380, 'low', '1杯380ml', ['cotti', '库迪美式'], ['breakfast', 'lunch', 'snack'], false),
  drink('bp2-tea-cotti-blue', '库迪 潘帕斯蓝生酪拿铁（少糖）', '库迪', '中国', 64, 1.9, 7.6, 2.9, 58, 380, 260, 'medium', '1杯380ml', ['cotti', '生酪拿铁']),

  // DQ (+3 -> 5)
  ice('bp2-ic-dq-berry', 'DQ 暴风雪草莓芝士蛋糕（标准杯）', 'DQ', '美国', 212, 3.9, 30.2, 8.2, 128, 240, 120, 'high', '标准杯约240g', ['冰雪皇后', '草莓芝士暴风雪']),
  ice('bp2-ic-dq-waffle', 'DQ 暴风雪华夫脆抹茶（标准杯）', 'DQ', '美国', 228, 4.4, 31.4, 9.2, 124, 240, 120, 'high', '标准杯约240g', ['冰雪皇后', '华夫脆抹茶']),
  ice('bp2-ic-dq-cone', 'DQ 经典香草甜筒', 'DQ', '美国', 176, 3.5, 27.6, 5.6, 86, 110, 85, 'high', '1支约110g', ['冰雪皇后', 'DQ甜筒']),

  // 周黑鸭 (+3 -> 5) & 绝味 (+3 -> 5)
  snack('bp2-snk-zhy-wing', '周黑鸭 卤鸭翅（甜辣）', '周黑鸭', '中国', 224, 21.2, 6.4, 12.6, 1240, 80, 60, 'low', '约80g可食部', ['鸭翅', '卤味']),
  snack('bp2-snk-zhy-foot', '周黑鸭 卤鸭掌（甜辣）', '周黑鸭', '中国', 186, 20.4, 5.8, 9.0, 1160, 65, 60, 'low', '2个约65g', ['鸭掌', '卤味']),
  snack('bp2-snk-zhy-lotus', '周黑鸭 卤莲藕片（甜辣）', '周黑鸭', '中国', 112, 2.2, 16.5, 4.2, 920, 100, 100, 'low', '1小盒约100g', ['卤莲藕', '素菜卤味']),
  snack('bp2-snk-jw-collar', '绝味 招牌麻辣鸭锁骨', '绝味', '中国', 208, 21.4, 4.6, 11.4, 1320, 80, 60, 'low', '约80g可食部', ['鸭锁骨']),
  snack('bp2-snk-jw-wing', '绝味 招牌卤鸭翅', '绝味', '中国', 216, 21.8, 3.8, 12.4, 1290, 80, 60, 'low', '约80g可食部', ['鸭翅']),
  snack('bp2-snk-jw-edamame', '绝味 五香毛豆（可食仁）', '绝味', '中国', 132, 12.6, 8.8, 5.2, 680, 100, 100, 'low', '约100g豆仁', ['卤毛豆']),

  // ================ 三、冰淇淋 / 雪糕品牌单品扩充 ================
  ice('bp2-ic-zxg-coconut', '钟薛高 海盐椰椰雪糕', '钟薛高', '中国', 218, 3.2, 20.6, 13.6, 148, 78, 60, 'medium', '1片78g', ['海盐椰椰']),
  ice('bp2-ic-zxg-richmilk', '钟薛高 特牛乳雪糕', '钟薛高', '中国', 242, 4.2, 18.8, 16.8, 62, 78, 60, 'medium', '1片78g', ['特牛乳']),
  ice('bp2-ic-zj-rose', '中街1946 轻享重瓣玫瑰雪糕', '中街1946', '中国', 186, 3.8, 21.2, 9.6, 52, 80, 65, 'medium', '1支80g', ['重瓣玫瑰']),
  ice('bp2-ic-zj-dark', '中街1946 比利时大黑雪糕', '中街1946', '中国', 256, 4.8, 22.0, 16.4, 58, 80, 55, 'medium', '1支80g', ['比利时大黑']),
  ice('bp2-ic-zj-lava', '中街1946 半巧流心雪糕', '中街1946', '中国', 246, 4.4, 24.0, 14.8, 60, 80, 60, 'high', '1支80g', ['流心雪糕']),
  ice('bp2-ic-db-redbean', '东北大板 草原红豆雪糕', '东北大板', '中国', 172, 2.8, 26.5, 6.0, 52, 70, 65, 'medium', '1支70g', ['大板红豆']),
  ice('bp2-ic-db-berry', '东北大板 经典草莓雪糕', '东北大板', '中国', 164, 1.8, 24.8, 6.4, 48, 70, 65, 'high', '1支70g', ['大板草莓']),
  ice('bp2-ic-modern-choc', '马迭尔 巧克力味冰棍', '马迭尔', '中国', 208, 3.5, 24.0, 10.8, 54, 80, 65, 'medium', '1支80g', ['马迭尔巧克力']),
  ice('bp2-ic-modern-rum', '马迭尔 香草朗姆味冰棍', '马迭尔', '中国', 198, 3.2, 24.2, 9.8, 50, 80, 65, 'medium', '1支80g', ['马迭尔朗姆']),
  ice('bp2-ic-nestle-banana', '雀巢 笨NANA苹果味果冻雪糕', '雀巢', '全球', 132, 1.4, 24.6, 3.0, 42, 68, 68, 'high', '1支68g', ['笨nana', 'nestle']),
  ice('bp2-ic-nestle-mojue', '雀巢 摩爵香草脆皮冰淇淋', '雀巢', '全球', 318, 3.8, 28.6, 21.0, 66, 65, 50, 'high', '1支65g', ['摩爵', 'nestle']),
  drink('bp2-drk-nestle-gold', '雀巢 金牌速溶纯黑咖啡（冲调）', '雀巢', '全球', 2, 0.1, 0.3, 0.0, 4, 250, 250, 'low', '1杯250ml', ['nestle', '速溶黑咖啡'], ['breakfast', 'lunch', 'snack'], false),
  dairy('bp2-drk-meiji-yogurt', '明治 保加利亚式清甜原味酸奶', '明治', '日本', 78, 3.0, 10.4, 2.7, 48, 100, 100, 'medium', '1杯100g', ['meiji', '保加利亚酸奶']),
  snack('bp2-snk-meiji-almond', '明治 巴旦木夹心巧克力', '明治', '日本', 576, 10.4, 45.2, 39.2, 46, 25, 20, 'medium', '约5颗25g', ['meiji', '明治巧克力']),
  dairy('bp2-drk-gm-changyou', '光明 畅优原味益生菌发酵乳', '光明', '中国', 84, 2.8, 11.8, 2.8, 52, 180, 180, 'medium', '1杯180g', ['畅优']),
  dairy('bp2-drk-gm-puremilk', '光明 纯牛奶', '光明', '中国', 62, 3.2, 4.7, 3.4, 54, 250, 250, 'low', '1盒250ml', ['光明纯奶']),

  // ================ 四、零食 / 糕点 / 巧克力 / 坚果 / 卤味品牌扩充 ================
  // 好丽友 Orion (+3 -> 8)
  snack('bp2-snk-orion-tiramisu', '好丽友 提拉米苏软派', '好丽友', '韩国', 436, 5.2, 56.8, 20.6, 210, 23, 23, 'high', '1枚23g', ['orion', '提拉米苏派']),
  snack('bp2-snk-orion-qti', '好丽友 Q蒂红丝绒摩卡蛋糕', '好丽友', '韩国', 442, 5.0, 58.2, 21.0, 230, 28, 28, 'high', '1枚28g', ['orion', 'Q蒂']),
  snack('bp2-snk-orion-mushroom', '好丽友 蘑古力巧克力味饼干', '好丽友', '韩国', 514, 6.2, 62.0, 26.8, 260, 24, 24, 'high', '1小袋24g', ['orion', '蘑古力']),

  // 卫龙 Weilong (+3 -> 6)
  snack('bp2-snk-wl-qinzui', '卫龙 亲嘴烧（麦辣鸡汁味）', '卫龙', '中国', 435, 7.8, 47.2, 23.8, 2480, 20, 15, 'medium', '2小片约20g', ['亲嘴烧', '辣条']),
  snack('bp2-snk-wl-sesame', '卫龙 小魔女魔芋素毛肚（麻酱味）', '卫龙', '中国', 148, 2.4, 9.6, 11.0, 1280, 18, 18, 'low', '1小包18g', ['小魔女', '魔芋素毛肚']),
  snack('bp2-snk-wl-panda', '卫龙 霸道熊猫麻辣辣条', '卫龙', '中国', 432, 7.2, 46.5, 24.0, 2520, 25, 20, 'medium', '1小包25g', ['霸道熊猫', '辣条']),

  // 旺旺 Want Want (+3 -> 6)
  snack('bp2-snk-ww-mantou', '旺旺 小馒头（原味）', '旺旺', '中国', 398, 2.8, 86.2, 4.5, 110, 25, 20, 'high', '1小袋25g', ['旺仔小馒头']),
  snack('bp2-snk-ww-roll', '旺旺 黑白配香草巧克力卷', '旺旺', '中国', 494, 6.2, 67.5, 22.0, 210, 25, 20, 'high', '约25g', ['黑白配']),
  ice('bp2-ic-ww-suibing', '旺旺 碎冰冰（混合水果味）', '旺旺', '中国', 48, 0.0, 11.8, 0.0, 26, 78, 78, 'high', '1支78ml', ['碎冰冰', '冰棒']),

  // 德芙 Dove (+3 -> 4)
  snack('bp2-snk-dove-milk', '德芙 丝滑牛奶巧克力', '德芙', '全球', 543, 6.3, 57.0, 31.6, 67, 20, 20, 'high', '约4块20g', ['dove', '丝滑牛奶']),
  snack('bp2-snk-dove-raisin', '德芙 榛仁葡萄干巧克力', '德芙', '全球', 528, 6.6, 56.2, 30.2, 65, 20, 20, 'high', '约4块20g', ['dove', '榛仁葡萄干']),
  snack('bp2-snk-dove-crispy', '德芙 脆香米牛奶巧克力', '德芙', '全球', 518, 6.4, 60.5, 27.6, 128, 24, 20, 'high', '2条24g', ['dove', '脆香米']),

  // 费列罗 Ferrero (+3 -> 3)
  snack('bp2-snk-ferrero-rocher', '费列罗 Rocher 榛果威化巧克力', '费列罗', '意大利', 599, 8.2, 44.4, 42.7, 120, 25, 20, 'medium', '2粒25g', ['ferrero', '金莎']),
  snack('bp2-snk-ferrero-rondnoir', '费列罗 朗莎黑巧威化', '费列罗', '意大利', 562, 6.4, 46.8, 38.6, 95, 20, 20, 'medium', '2粒20g', ['ferrero', '朗莎']),
  snack('bp2-snk-ferrero-raffaello', '费列罗 拉斐尔椰蓉扁桃仁糖果', '费列罗', '意大利', 628, 7.2, 38.3, 48.6, 105, 20, 20, 'medium', '2粒20g', ['ferrero', '拉斐尔']),

  // 健达 Kinder (+3 -> 4)
  snack('bp2-snk-kinder-bar', '健达 牛奶夹心巧克力条', '健达', '意大利', 564, 8.7, 53.5, 34.8, 122, 25, 20, 'high', '2条25g', ['kinder', '健达巧克力']),
  snack('bp2-snk-kinder-joy', '健达 奇趣蛋（巧克力酱+威化球）', '健达', '意大利', 550, 8.2, 56.5, 32.0, 130, 20, 20, 'high', '1颗20g', ['kinder joy', '奇趣蛋']),
  snack('bp2-snk-kinder-hippo', '健达 河马可可威化', '健达', '意大利', 588, 7.2, 50.4, 38.9, 140, 21, 21, 'high', '1条20.7g', ['kinder', '健达河马']),

  // 士力架 / 瑞士莲 / 大白兔 / 阿尔卑斯
  snack('bp2-snk-snickers-spicy', '士力架 辣花生夹心巧克力', '士力架', '美国', 488, 8.6, 58.2, 24.4, 290, 35, 25, 'high', '1条35g', ['snickers', '辣花生']),
  snack('bp2-snk-snickers-oat', '士力架 燕麦花生巧克力', '士力架', '美国', 476, 8.8, 60.0, 22.0, 230, 40, 25, 'medium', '1条40g', ['snickers', '燕麦士力架']),
  snack('bp2-snk-lindt-milk', '瑞士莲 软心牛奶巧克力（红球）', '瑞士莲', '瑞士', 622, 5.0, 44.0, 47.0, 72, 25, 18, 'medium', '2颗25g', ['lindt', '软心球']),
  snack('bp2-snk-lindt-dark', '瑞士莲 软心黑巧克力（蓝球）', '瑞士莲', '瑞士', 612, 5.2, 41.5, 47.0, 40, 25, 18, 'medium', '2颗25g', ['lindt', '黑巧软心']),
  snack('bp2-snk-rabbit-redbean', '大白兔 红豆味奶糖', '大白兔', '中国', 402, 4.0, 81.2, 6.6, 84, 16, 12, 'high', '3颗约16g', ['红豆奶糖']),
  snack('bp2-snk-rabbit-matcha', '大白兔 抹茶味奶糖', '大白兔', '中国', 404, 4.1, 81.0, 6.8, 86, 16, 12, 'high', '3颗约16g', ['抹茶奶糖']),
  snack('bp2-snk-alpen-berry', '阿尔卑斯 草莓牛奶味硬糖', '阿尔卑斯', '意大利', 406, 1.0, 85.4, 6.8, 132, 12, 10, 'high', '3颗约12g', ['草莓牛奶糖']),
  snack('bp2-snk-alpen-caramel', '阿尔卑斯 焦糖味硬糖', '阿尔卑斯', '意大利', 416, 1.1, 84.8, 7.8, 148, 12, 10, 'high', '3颗约12g', ['焦糖硬糖']),

  // 乐事 / 奥利奥 / 品客 / 可比克 / 卡乐比 / 上好佳 / 多力多滋 / 格力高
  snack('bp2-snk-lays-stax', '乐事 无限忠于原味薯片（罐装）', '乐事', '美国', 547, 5.8, 52.7, 35.1, 564, 30, 25, 'high', '约30g', ['lays', '乐事罐装']),
  snack('bp2-snk-lays-squid', '乐事 大波浪铁板鱿鱼味薯片', '乐事', '美国', 542, 6.2, 53.4, 33.8, 690, 30, 25, 'high', '约30g', ['lays', '大波浪']),
  snack('bp2-snk-lays-air', '乐事 空气感原味薯片', '乐事', '美国', 526, 5.4, 57.6, 30.2, 520, 28, 25, 'high', '约28g', ['lays', '空气感薯片']),
  snack('bp2-snk-oreo-waferroll', '奥利奥 巧脆卷（香草味）', '奥利奥', '美国', 488, 5.4, 68.0, 21.5, 320, 25, 20, 'high', '约25g', ['oreo', '巧脆卷']),
  snack('bp2-snk-oreo-mini', '奥利奥 巧心结迷你夹心饼干', '奥利奥', '美国', 482, 4.8, 66.2, 21.1, 410, 28, 20, 'high', '1小袋28g', ['oreo', '迷你奥利奥']),
  snack('bp2-snk-oreo-zero', '奥利奥 0糖原味夹心饼干', '奥利奥', '美国', 452, 5.2, 64.0, 20.4, 420, 29, 25, 'medium', '3片约29g', ['oreo', '无糖奥利奥']),
  snack('bp2-snk-pringles-onion', '品客 酸乳酪洋葱味薯片', '品客', '美国', 526, 6.0, 56.2, 31.0, 580, 28, 25, 'high', '约15片28g', ['pringles', '绿筒品客']),
  snack('bp2-snk-pringles-mustard', '品客 蜂蜜芥末味薯片', '品客', '美国', 524, 5.8, 56.8, 30.6, 610, 28, 25, 'high', '约15片28g', ['pringles', '蜂蜜芥末']),
  snack('bp2-snk-copico-seasalt', '可比克 纯切海盐原味薯片', '可比克', '中国', 532, 6.2, 54.0, 32.0, 480, 30, 25, 'high', '约30g', ['copico', '纯切薯片']),
  snack('bp2-snk-copico-tomato', '可比克 浓香番茄味薯片（罐装）', '可比克', '中国', 530, 5.4, 57.2, 31.4, 610, 30, 25, 'high', '约30g', ['copico', '番茄薯片']),
  meal('bp2-meal-calbee-frugra', '卡乐比 富果乐水果麦片（原味）', '卡乐比', '日本', '主食', '主食菜肴', ['breakfast', 'late_night'], 438, 8.0, 65.4, 15.6, 180, 50, 40, 'medium', '1份50g', ['calbee', '富果乐', '水果麦片']),
  meal('bp2-meal-calbee-lowsugar', '卡乐比 富果乐减少糖水果麦片', '卡乐比', '日本', '主食', '主食菜肴', ['breakfast', 'late_night'], 446, 16.6, 46.8, 20.6, 190, 50, 40, 'low', '1份50g', ['calbee', '减少糖麦片']),
  snack('bp2-snk-oishi-cheese', '上好佳 芝士条', '上好佳', '中国', 536, 7.0, 56.4, 31.4, 710, 30, 25, 'high', '约30g', ['oishi', '芝士条']),
  snack('bp2-snk-oishi-shrimp', '上好佳 鲜虾条', '上好佳', '中国', 514, 6.6, 59.0, 28.0, 740, 30, 25, 'high', '约30g', ['oishi', '鲜虾条']),
  snack('bp2-snk-doritos-cheese', '多力多滋 劲浓芝士味玉米片', '多力多滋', '美国', 502, 7.2, 61.5, 25.4, 620, 28, 25, 'high', '约28g', ['doritos', '劲浓芝士']),
  snack('bp2-snk-doritos-bbq', '多力多滋 烟熏烧烤味玉米片', '多力多滋', '美国', 498, 7.0, 62.0, 24.8, 660, 28, 25, 'high', '约28g', ['doritos', '烧烤玉米片']),
  snack('bp2-snk-glico-pretz', '格力高 百力滋（微辣比萨味）', '格力高', '日本', 488, 9.2, 67.4, 20.2, 760, 32, 25, 'high', '半盒32g', ['glico', '百力滋', 'pretz']),
  snack('bp2-snk-glico-veggie', '格力高 菜园小饼（海苔味）', '格力高', '日本', 492, 7.8, 66.0, 21.8, 640, 25, 20, 'high', '半盒25g', ['glico', '菜园小饼']),
  snack('bp2-snk-glico-bisco', '格力高 必思可益生菌夹心饼干', '格力高', '日本', 490, 6.2, 71.0, 20.2, 290, 22, 20, 'high', '1小袋22g', ['glico', '必思可']),

  // 三只松鼠 / 良品铺子 / 洽洽 / 沃隆
  snack('bp2-snk-3s-beef', '三只松鼠 蜀香牛肉干', '三只松鼠', '中国', 466, 22.2, 18.1, 34.2, 1380, 30, 25, 'low', '约30g', ['蜀香牛肉']),
  snack('bp2-snk-3s-bread', '三只松鼠 手撕面包', '三只松鼠', '中国', 377, 9.2, 52.9, 14.1, 308, 50, 45, 'high', '1个约50g', ['手撕面包']),
  snack('bp2-snk-3s-pecan', '三只松鼠 奶油味碧根果仁', '三只松鼠', '中国', 692, 9.2, 14.5, 70.6, 220, 20, 15, 'low', '约20g果仁', ['碧根果']),
  snack('bp2-snk-bestore-nuts7', '良品铺子 每日7坚果（纯坚果）', '良品铺子', '中国', 700, 14.9, 17.2, 64.4, 20, 25, 20, 'low', '1小袋25g', ['每日坚果']),
  snack('bp2-snk-bestore-bread', '良品铺子 手撕面包', '良品铺子', '中国', 374, 9.0, 53.2, 13.8, 310, 50, 45, 'high', '1个约50g', ['手撕面包']),
  snack('bp2-snk-bestore-fries', '良品铺子 脆升升香脆薯条', '良品铺子', '中国', 536, 5.4, 57.0, 32.0, 520, 25, 20, 'high', '1小袋25g', ['脆升升', '薯条零食']),
  snack('bp2-snk-chacha-daily', '洽洽 小黄袋每日坚果', '洽洽', '中国', 552, 14.4, 30.6, 41.2, 32, 26, 25, 'low', '1小袋26g', ['小黄袋', '每日坚果']),
  snack('bp2-snk-chacha-bean', '洽洽 喀吱脆怪味豆', '洽洽', '中国', 456, 16.5, 58.0, 17.6, 780, 30, 25, 'medium', '约30g', ['怪味豆', '蚕豆']),
  snack('bp2-snk-wolong-pure', '沃隆 每日纯坚果（无果干）', '沃隆', '中国', 636, 18.6, 16.4, 56.2, 15, 25, 20, 'low', '1小袋25g', ['纯坚果']),
  snack('bp2-snk-wolong-almond', '沃隆 烘烤原味巴旦木', '沃隆', '中国', 584, 21.0, 21.4, 50.2, 12, 25, 25, 'low', '1小把25g', ['巴旦木']),

  // 桃李 / 达利园 / 盼盼 / 嘉顿 / 徐福记
  meal('bp2-meal-toly-milkstick', '桃李 奶棒面包', '桃李', '中国', '主食', '主食菜肴', ['breakfast'], 342, 8.8, 53.6, 10.2, 310, 80, 65, 'high', '1袋80g', ['奶棒面包']),
  snack('bp2-snk-toly-chocoroll', '桃李 巧乐角起酥面包', '桃李', '中国', 388, 7.6, 50.4, 17.2, 290, 85, 65, 'high', '1个85g', ['巧乐角']),
  snack('bp2-snk-dali-custard', '达利园 蛋黄派', '达利园', '中国', 432, 5.4, 52.0, 22.0, 225, 23, 23, 'high', '1枚23g', ['蛋黄派']),
  snack('bp2-snk-dali-soft', '达利园 软面包（香奶味）', '达利园', '中国', 368, 8.4, 55.2, 12.6, 265, 45, 40, 'high', '1个45g', ['达利园软面包']),
  snack('bp2-snk-pp-waffle', '盼盼 软华夫饼', '盼盼', '中国', 428, 7.4, 52.8, 21.0, 290, 42, 35, 'high', '1块42g', ['华夫饼']),
  snack('bp2-snk-pp-meiniye', '盼盼 梅尼耶干蛋糕', '盼盼', '中国', 462, 8.6, 58.4, 21.6, 310, 30, 25, 'high', '2片约30g', ['梅尼耶']),
  snack('bp2-snk-garden-wafer', '嘉顿 忌廉威化饼干（柠檬/巧克力）', '嘉顿', '中国', 540, 4.5, 61.5, 31.0, 175, 25, 20, 'high', '3块约25g', ['嘉顿威化', '威化饼干']),
  meal('bp2-meal-garden-life', '嘉顿 生命面包切片', '嘉顿', '中国', '主食', '主食菜肴', ['breakfast', 'lunch'], 268, 9.2, 48.6, 3.8, 360, 70, 70, 'high', '2片约70g', ['生命面包']),
  snack('bp2-snk-hsu-pineapple', '徐福记 凤梨酥', '徐福记', '中国', 438, 4.6, 62.5, 19.0, 180, 28, 28, 'high', '1块28g', ['凤梨酥']),
  snack('bp2-snk-hsu-peanut', '徐福记 酥心糖（花生味）', '徐福记', '中国', 486, 6.4, 69.0, 20.5, 110, 20, 15, 'high', '2颗约20g', ['酥心糖']),
  snack('bp2-snk-hsu-roll', '徐福记 卷心酥（巧克力味）', '徐福记', '中国', 496, 5.6, 66.2, 23.0, 195, 25, 20, 'high', '约25g', ['卷心酥']),

  // 王小卤 / 劲仔 / 盐津铺子 / 有友
  snack('bp2-snk-wxl-spicy', '王小卤 虎皮凤爪（香辣味）', '王小卤', '中国', 224, 16.1, 5.0, 15.6, 1548, 50, 45, 'low', '2只约50g', ['虎皮凤爪', '香辣鸡爪']),
  snack('bp2-snk-wxl-mala', '王小卤 虎皮凤爪（麻辣味）', '王小卤', '中国', 169, 15.4, 3.2, 10.6, 1180, 50, 45, 'low', '2只约50g', ['虎皮凤爪', '麻辣鸡爪']),
  snack('bp2-snk-wxl-boneless', '王小卤 去骨凤爪（蒜香味）', '王小卤', '中国', 156, 18.2, 4.4, 7.2, 1220, 50, 50, 'low', '约50g', ['去骨凤爪', '脱骨鸡爪']),
  snack('bp2-snk-jz-braised', '劲仔 深海小鱼（卤香味）', '劲仔', '中国', 381, 26.0, 2.0, 29.9, 1480, 24, 20, 'low', '2小包24g', ['卤香小鱼']),
  snack('bp2-snk-jz-tofu', '劲仔 爆汁素肉豆干（香辣味）', '劲仔', '中国', 214, 14.8, 12.6, 11.4, 1340, 25, 25, 'low', '2小包25g', ['劲仔豆干']),
  snack('bp2-snk-yjpz-konjac', '盐津铺子 大魔王麻酱素毛肚', '盐津铺子', '中国', 142, 2.6, 9.2, 10.6, 1240, 18, 18, 'low', '1小包18g', ['大魔王', '麻酱素毛肚']),
  snack('bp2-snk-yjpz-fish', '盐津铺子 深海鱼豆腐（烧烤味）', '盐津铺子', '中国', 168, 10.6, 16.4, 6.6, 1180, 30, 30, 'low', '2小包30g', ['鱼豆腐']),
  snack('bp2-snk-yjpz-toast', '盐津铺子 烘焙吐司面包', '盐津铺子', '中国', 362, 8.6, 54.0, 12.4, 290, 45, 40, 'high', '1包约45g', ['烘焙吐司']),
  snack('bp2-snk-yy-bamboo', '有友 泡椒竹笋', '有友', '中国', 32, 2.0, 5.2, 0.4, 1480, 40, 40, 'low', '1小包40g', ['泡椒竹笋']),
  snack('bp2-snk-yy-pigskin', '有友 泡椒猪皮晶', '有友', '中国', 142, 24.5, 2.8, 3.6, 1520, 40, 40, 'low', '1小包40g', ['猪皮晶']),

  // ================ 五、速食 / 冷链水饺 / 麦片 / 轻食代餐品牌扩充 ================
  snack('bp2-meal-ksf-beef', '康师傅 红烧牛肉面（干面+料）', '康师傅', '中国', 462, 8.6, 60.5, 20.6, 1850, 103, 55, 'high', '1袋103g', ['红烧牛肉面', '泡面'], '快餐速食'),
  snack('bp2-meal-ksf-shrimp', '康师傅 鲜虾鱼板面（干面+料）', '康师傅', '中国', 448, 8.8, 61.2, 18.8, 1790, 99, 55, 'high', '1袋99g', ['鲜虾鱼板面', '泡面'], '快餐速食'),
  snack('bp2-meal-uni-tomato', '统一 茄皇番茄鸡蛋面（干面+料）', '统一', '中国', 447, 6.3, 51.1, 24.2, 2203, 120, 60, 'high', '1袋120g', ['茄皇', '番茄鸡蛋面'], '快餐速食'),
  snack('bp2-meal-uni-sauerkraut', '统一 老坛酸菜牛肉面（干面+料）', '统一', '中国', 436, 8.0, 56.2, 19.6, 2180, 121, 60, 'high', '1袋121g', ['统一老坛酸菜', '泡面'], '快餐速食'),
  drink('bp2-drk-uni-icetea', '统一 冰红茶（柠檬味）', '统一', '中国', 39, 0.0, 9.6, 0.0, 22, 500, 250, 'high', '1瓶500ml', ['统一冰红茶']),
  snack('bp2-meal-bx-pork', '白象 汤好喝招牌猪骨面（干）', '白象', '中国', 438, 8.8, 59.0, 18.6, 1690, 111, 60, 'high', '1袋111g', ['招牌猪骨面'], '快餐速食'),
  snack('bp2-meal-bx-spicy', '白象 大辣娇火鸡拌面（干）', '白象', '中国', 418, 9.2, 62.0, 14.8, 1340, 115, 60, 'high', '1袋115g', ['大辣娇', '火鸡面'], '快餐速食'),
  snack('bp2-meal-bx-coriander', '白象 香菜方便面（干面+料）', '白象', '中国', 432, 8.4, 59.8, 17.8, 1720, 108, 60, 'high', '1袋108g', ['香菜面'], '快餐速食'),
  snack('bp2-meal-nongshim-shin', '农心 辛拉面（干面+料）', '农心', '韩国', 425, 8.5, 66.0, 14.0, 1490, 120, 60, 'high', '1袋120g', ['shin ramyun', '辛拉面'], '快餐速食'),
  snack('bp2-meal-nongshim-black', '农心 黑辛拉面牛骨汤味（干）', '农心', '韩国', 434, 9.2, 64.5, 15.6, 1420, 130, 65, 'high', '1袋130g', ['黑辛拉面'], '快餐速食'),
  snack('bp2-meal-samyang-orig', '三养 经典爆辣火鸡面（干面+酱）', '三养', '韩国', 393, 9.3, 60.7, 11.4, 914, 140, 65, 'high', '1袋140g', ['buldak', '火鸡面'], '快餐速食'),
  snack('bp2-meal-samyang-carbo', '三养 奶油火鸡面（粉袋干料）', '三养', '韩国', 423, 7.7, 64.6, 15.4, 1020, 130, 65, 'high', '1袋130g', ['奶油火鸡面'], '快餐速食'),
  snack('bp2-meal-nissin-seafood', '日清 合味道海鲜风味杯面（干）', '日清', '日本', 446, 10.5, 60.0, 18.2, 1720, 75, 60, 'high', '1杯75g', ['cup noodles', '合味道'], '快餐速食'),
  snack('bp2-meal-nissin-five', '日清 合味道五香牛肉味杯面（干）', '日清', '日本', 452, 9.8, 59.4, 19.2, 1780, 75, 60, 'high', '1杯75g', ['合味道牛肉'], '快餐速食'),

  // 螺蛳粉 / 拉面说 / 水饺 / 丸子
  meal('bp2-meal-hhl-extra', '好欢螺 加辣加臭螺蛳粉（煮熟含汤料）', '好欢螺', '中国', '主食', '快餐速食', ['lunch', 'dinner', 'late_night'], 162, 3.8, 23.0, 6.0, 660, 520, 350, 'high', '煮熟1碗约520g', ['加辣加臭螺蛳粉']),
  meal('bp2-meal-hhl-crayfish', '好欢螺 小龙虾味螺蛳粉（煮熟含汤料）', '好欢螺', '中国', '主食', '快餐速食', ['lunch', 'dinner', 'late_night'], 158, 3.9, 22.8, 5.6, 640, 500, 350, 'high', '煮熟1碗约500g', ['小龙虾螺蛳粉']),
  meal('bp2-meal-lzq-noodle', '李子柒 椒麻红油面皮（干料）', '李子柒', '中国', '主食', '快餐速食', ['lunch', 'dinner', 'late_night'], 386, 9.8, 54.6, 14.4, 1480, 115, 90, 'high', '1袋115g', ['红油面皮']),
  meal('bp2-meal-lzq-lotus', '李子柒 桂花坚果藕粉（干粉）', '李子柒', '中国', '主食', '主食菜肴', ['breakfast', 'late_night'], 384, 3.8, 84.5, 3.2, 36, 35, 30, 'high', '1碗干粉35g', ['桂花坚果藕粉', '藕粉']),
  meal('bp2-meal-rmt-tomato', '拉面说 番茄豚骨拉面（干料）', '拉面说', '中国', '主食', '快餐速食', ['lunch', 'dinner'], 336, 11.4, 48.0, 10.8, 1380, 146, 110, 'medium', '1盒146g', ['番茄豚骨拉面']),
  meal('bp2-meal-rmt-dry', '拉面说 椒麻脆脆肉酥拌面（干料）', '拉面说', '中国', '主食', '快餐速食', ['lunch', 'dinner'], 382, 12.6, 49.2, 15.0, 1420, 135, 100, 'medium', '1盒135g', ['椒麻拌面']),
  meal('bp2-meal-wc-shepherd', '湾仔码头 荠菜猪肉水饺（煮熟）', '湾仔码头', '中国', '主食', '快餐速食', ['breakfast', 'lunch', 'dinner'], 202, 8.2, 25.8, 7.2, 410, 200, 170, 'medium', '10只约200g', ['荠菜猪肉饺']),
  meal('bp2-meal-wc-shrimp', '湾仔码头 鲜美虾皇水饺（煮熟）', '湾仔码头', '中国', '主食', '快餐速食', ['breakfast', 'lunch', 'dinner'], 196, 9.4, 25.2, 6.2, 430, 200, 180, 'medium', '10只约200g', ['虾皇水饺']),
  meal('bp2-meal-wc-tangyuan', '湾仔码头 黑芝麻汤圆（煮熟）', '湾仔码头', '中国', '主食', '主食菜肴', ['breakfast', 'late_night'], 268, 4.8, 42.5, 8.8, 42, 120, 80, 'high', '6颗约120g', ['黑芝麻汤圆']),
  meal('bp2-meal-sn-shepherd', '思念 手打天下猪肉荠菜水饺（煮熟）', '思念', '中国', '主食', '快餐速食', ['breakfast', 'lunch', 'dinner'], 185, 6.1, 15.3, 11.1, 541, 200, 170, 'medium', '10只约200g', ['手打天下水饺']),
  meal('bp2-meal-sn-tangyuan', '思念 大黄米黑芝麻汤圆（煮熟）', '思念', '中国', '主食', '主食菜肴', ['breakfast', 'late_night'], 272, 4.6, 43.2, 9.0, 38, 120, 80, 'high', '6颗约120g', ['大黄米汤圆']),
  meal('bp2-meal-sn-cabbage', '思念 灌汤猪肉白菜水饺（煮熟）', '思念', '中国', '主食', '快餐速食', ['breakfast', 'lunch', 'dinner'], 198, 7.6, 25.4, 7.2, 420, 200, 170, 'medium', '10只约200g', ['猪肉白菜水饺']),
  meal('bp2-meal-aj-eggdumpling', '安井 黄金蛋饺（煮熟）', '安井', '中国', '蛋白质', '快餐速食', ['lunch', 'dinner'], 159, 10.0, 10.0, 11.1, 500, 100, 100, 'low', '5只约100g', ['黄金蛋饺', '蛋饺']),
  meal('bp2-meal-aj-fishball', '安井 锁鲜装鱼籽包（煮熟）', '安井', '中国', '蛋白质', '快餐速食', ['lunch', 'dinner'], 162, 10.4, 15.2, 6.6, 640, 100, 90, 'low', '4颗约100g', ['鱼籽包', '火锅丸子']),
  meal('bp2-meal-aj-mantou', '安井 红糖馒头（蒸熟）', '安井', '中国', '主食', '主食菜肴', ['breakfast'], 238, 6.6, 49.8, 1.4, 180, 90, 80, 'high', '2个约90g', ['红糖馒头']),

  // 桂格 / 王饱饱 / Keep / 薄荷健康
  meal('bp2-meal-qk-chia', '桂格 高纤奇亚籽燕麦片（干）', '桂格', '美国', '主食', '主食菜肴', ['breakfast', 'late_night'], 378, 12.6, 58.0, 9.6, 15, 40, 40, 'low', '1份40g', ['quaker', '奇亚籽燕麦']),
  meal('bp2-meal-qk-5black', '桂格 5黑混合即食麦片（干）', '桂格', '美国', '主食', '主食菜肴', ['breakfast', 'late_night'], 386, 13.8, 57.5, 10.2, 24, 40, 40, 'low', '1份40g', ['quaker', '五黑麦片']),
  drink('bp2-drk-qk-sesame', '桂格 醇香黑芝麻燕麦乳', '桂格', '美国', 56, 1.5, 8.2, 1.9, 42, 250, 250, 'medium', '1盒250ml', ['quaker', '黑芝麻燕麦乳'], ['breakfast', 'snack'], false),
  meal('bp2-meal-wbb-yogurt', '王饱饱 酸奶果然多烤燕麦', '王饱饱', '中国', '主食', '主食菜肴', ['breakfast', 'late_night'], 412, 9.8, 65.2, 11.8, 135, 40, 35, 'medium', '1份40g', ['酸奶麦片']),
  meal('bp2-meal-wbb-coffee', '王饱饱 咖啡坚果烤燕麦', '王饱饱', '中国', '主食', '主食菜肴', ['breakfast', 'late_night'], 424, 11.4, 60.4, 14.2, 110, 40, 35, 'medium', '1份40g', ['咖啡燕麦']),
  snack('bp2-snk-keep-bar', 'Keep 蛋白棒（浓醇黑巧/海盐椰椰）', 'Keep', '中国', 392, 32.0, 36.0, 13.0, 220, 40, 40, 'low', '1根40g', ['蛋白棒', '代餐棒']),
  meal('bp2-meal-keep-crunch', 'Keep 每日黑巧燕麦脆', 'Keep', '中国', '主食', '主食菜肴', ['breakfast', 'late_night'], 418, 12.4, 58.6, 13.8, 115, 35, 35, 'medium', '1小袋35g', ['黑巧燕麦脆']),
  meal('bp2-meal-keep-soba', 'Keep 0脂魔芋荞麦拌面（干面）', 'Keep', '中国', '主食', '主食菜肴', ['lunch', 'dinner'], 332, 11.2, 69.5, 0.8, 220, 60, 60, 'low', '1饼60g', ['荞麦面']),
  meal('bp2-meal-bh-chicken', '薄荷健康 即食低脂鸡胸肉（奥尔良/黑椒）', '薄荷健康', '中国', '蛋白质', '快餐速食', ['breakfast', 'lunch', 'dinner', 'late_night'], 108, 22.5, 1.8, 1.4, 420, 100, 120, 'low', '1袋100g', ['即食鸡胸肉', '薄荷鸡胸肉']),
  meal('bp2-meal-bh-bread', '薄荷健康 低脂全麦欧包', '薄荷健康', '中国', '主食', '主食菜肴', ['breakfast', 'lunch'], 242, 10.6, 44.8, 2.2, 290, 80, 75, 'low', '1个约80g', ['全麦欧包']),
  snack('bp2-snk-bh-bar', '薄荷健康 每日黑巧脆蛋白棒', '薄荷健康', '中国', 386, 30.5, 37.2, 12.4, 210, 35, 35, 'low', '1根35g', ['薄荷蛋白棒']),

  // ================ 六、乳品 / 饮料品牌单品扩充 ================
  drink('bp2-drk-nf-greentea', '农夫山泉 东方树叶绿茶（0糖）', '农夫山泉', '中国', 0, 0, 0, 0, 8, 500, 500, 'low', '1瓶500ml', ['东方树叶', '无糖绿茶']),
  drink('bp2-drk-nf-nfc', '农夫山泉 NFC 100%橙汁', '农夫山泉', '中国', 44, 0.7, 10.2, 0.0, 6, 300, 200, 'medium', '1瓶300ml', ['NFC橙汁']),
  drink('bp2-drk-nf-vit', '农夫山泉 力量帝维他命水（柠檬风味）', '农夫山泉', '中国', 26, 0.0, 6.4, 0.0, 18, 500, 300, 'medium', '1瓶500ml', ['维他命水']),
  drink('bp2-drk-yq-ran', '元气森林 燃茶（无糖醇香乌龙）', '元气森林', '中国', 0, 0, 0, 0, 14, 500, 500, 'low', '1瓶500ml', ['燃茶', '无糖乌龙']),
  drink('bp2-drk-yq-icetea', '元气森林 冰茶（减糖柠檬味）', '元气森林', '中国', 18, 0.0, 4.4, 0.0, 18, 450, 350, 'low', '1瓶450ml', ['元气冰茶']),
  drink('bp2-drk-yq-milktea', '元气森林 乳茶（低糖浓香原味）', '元气森林', '中国', 34, 1.3, 4.6, 1.2, 36, 450, 300, 'low', '1瓶450ml', ['元气乳茶']),
  drink('bp2-drk-stl-lemon', '三得利 沁柠水（淡柠檬味）', '三得利', '日本', 18, 0.0, 4.5, 0.0, 16, 550, 350, 'medium', '1瓶550ml', ['suntory', '沁柠水']),
  drink('bp2-drk-stl-orange', '三得利 橘皮乌龙茶（0糖）', '三得利', '日本', 0, 0, 0, 0, 12, 500, 500, 'low', '1瓶500ml', ['suntory', '橘皮乌龙']),
  drink('bp2-drk-yk-gold', '养乐多 小金瓶500亿活菌低糖型', '养乐多', '日本', 42, 1.3, 8.6, 0.0, 16, 100, 100, 'medium', '1瓶100ml', ['yakult', '养乐多小金瓶']),
  dairy('bp2-drk-sy-tepin', '三元 特品纯牛奶', '三元', '中国', 64, 3.2, 4.8, 3.6, 52, 250, 250, 'low', '1盒250ml', ['三元纯奶']),
  dairy('bp2-drk-sy-72c', '三元 72℃鲜牛乳', '三元', '中国', 66, 3.3, 4.8, 3.7, 50, 250, 250, 'low', '1杯250ml', ['72度鲜奶']),
  dairy('bp2-drk-sy-bj', '三元 梅园老北京风味酸奶', '三元', '中国', 88, 2.8, 12.2, 3.1, 56, 140, 140, 'medium', '1瓷瓶140g', ['老北京酸奶']),
  dairy('bp2-drk-ja-light', '简爱 轻食原味低脂酸奶', '简爱', '中国', 68, 4.2, 7.6, 2.2, 48, 135, 135, 'low', '1杯135g', ['简爱轻食']),
  dairy('bp2-drk-ja-body', '简爱 身体知道原味益生菌酸奶', '简爱', '中国', 84, 3.4, 9.6, 3.4, 46, 100, 100, 'low', '1瓶100g', ['身体知道']),
  dairy('bp2-drk-ck-007', '卡士 007无蔗糖益生菌酸奶', '卡士', '中国', 78, 3.4, 6.2, 4.2, 48, 100, 100, 'low', '1杯100g', ['卡士007']),
  dairy('bp2-drk-ck-duantang', '卡士 断糖日记原味酸奶', '卡士', '中国', 76, 3.6, 5.4, 4.2, 46, 120, 120, 'low', '1杯120g', ['断糖日记']),
  dairy('bp2-drk-oatly-orig', 'Oatly 原味醇香燕麦露', 'Oatly', '瑞典', 65, 1.0, 6.8, 3.5, 44, 250, 250, 'medium', '1杯250ml', ['噢麦力', '醇香燕麦奶']),
  dairy('bp2-drk-oatly-lowfat', 'Oatly 低脂燕麦露', 'Oatly', '瑞典', 46, 1.0, 6.6, 1.5, 42, 250, 250, 'medium', '1杯250ml', ['噢麦力', '低脂燕麦奶']),
  drink('bp2-drk-wc-grape', '味全 每日C 100%葡萄汁', '味全', '中国', 52, 0.3, 12.5, 0.0, 8, 300, 200, 'high', '1瓶300ml', ['每日C葡萄汁']),
  drink('bp2-drk-wc-carrot', '味全 每日C胡萝卜复合果汁', '味全', '中国', 40, 0.5, 9.4, 0.0, 16, 300, 220, 'medium', '1瓶300ml', ['每日C胡萝卜']),
  drink('bp2-drk-wc-lacto', '味全 活性乳酸菌饮品（原味）', '味全', '中国', 62, 1.0, 14.5, 0.0, 22, 100, 100, 'high', '1小瓶100ml', ['味全乳酸菌']),
  drink('bp2-drk-mz-lime', '脉动 青柠口味维生素饮料', '脉动', '中国', 20, 0, 4.9, 0, 0, 600, 350, 'medium', '1瓶600ml', ['mizone', '脉动青柠']),
  drink('bp2-drk-mz-orange', '脉动 橘子口味维生素饮料', '脉动', '中国', 20, 0, 4.9, 0, 0, 600, 350, 'medium', '1瓶600ml', ['mizone', '脉动橘子']),
  drink('bp2-drk-mz-zero', '脉动 0糖白桃味维生素饮料', '脉动', '中国', 0, 0, 0, 0, 12, 600, 500, 'low', '1瓶600ml', ['mizone', '0糖脉动']),
  drink('bp2-drk-rb-zero', '红牛 0糖果味功能饮料', '红牛', '全球', 4, 0, 0.8, 0, 45, 250, 250, 'low', '1罐250ml', ['red bull', '0糖红牛']),
  drink('bp2-drk-rb-taurine', '红牛 维生素牛磺酸饮料（强化型）', '红牛', '全球', 36, 0, 8.8, 0, 58, 250, 250, 'medium', '1罐250ml', ['red bull', '牛磺酸红牛']),
  drink('bp2-drk-dp-water', '东鹏 补水啦电解质饮料（西柚/白桃）', '东鹏', '中国', 18, 0, 4.4, 0, 46, 555, 400, 'medium', '1瓶555ml', ['补水啦', '电解质水']),
  drink('bp2-drk-dp-zero', '东鹏 0糖特饮功能饮料', '东鹏', '中国', 7, 0, 1.8, 0, 36, 335, 335, 'low', '1瓶335ml', ['0糖东鹏']),
  drink('bp2-drk-pocari-ion', '宝矿力水特 Ion Water 低糖电解质水', '宝矿力水特', '日本', 11, 0, 2.7, 0, 49, 500, 450, 'low', '1瓶500ml', ['pocari', '低糖宝矿力']),
  drink('bp2-drk-ys-zero', '椰树牌 0糖鲜榨椰汁', '椰树', '中国', 26, 0.6, 1.2, 2.0, 28, 245, 245, 'low', '1罐245ml', ['无糖椰汁']),
  drink('bp2-drk-ys-chrys', '椰树牌 菊花茶饮料', '椰树', '中国', 30, 0, 7.4, 0, 12, 250, 250, 'medium', '1盒250ml', ['椰树菊花茶']),
  drink('bp2-drk-6w-2430', '养元 六个核桃2430（0糖核桃乳）', '六个核桃', '中国', 42, 1.2, 1.6, 3.4, 30, 240, 240, 'low', '1罐240ml', ['六个核桃2430', '无糖核桃乳']),
  drink('bp2-drk-6w-select', '养元 六个核桃精品型核桃乳', '六个核桃', '中国', 54, 0.9, 6.8, 2.6, 34, 240, 200, 'medium', '1罐240ml', ['精品六个核桃']),
  drink('bp2-drk-ll-zero', '承德露露 无糖杏仁露', '露露', '中国', 28, 0.9, 1.2, 2.2, 26, 240, 240, 'low', '1罐240ml', ['无糖杏仁露']),
  drink('bp2-drk-ll-almond', '承德露露 巴旦木露', '露露', '中国', 46, 0.9, 5.8, 2.1, 28, 240, 200, 'medium', '1罐240ml', ['巴旦木露']),
  drink('bp2-drk-vt-lowlemon', '维他 低糖柠檬茶', '维他', '中国', 20, 0, 4.9, 0, 16, 250, 250, 'low', '1盒250ml', ['vlt', '低糖柠檬茶']),
  drink('bp2-drk-vt-chrys', '维他 菊花茶饮料', '维他', '中国', 34, 0, 8.4, 0, 12, 250, 250, 'medium', '1盒250ml', ['维他菊花茶']),
  drink('bp2-drk-pepsi-mirinda', '百事 美年达橙味汽水', '百事', '美国', 47, 0, 11.6, 0, 14, 330, 200, 'high', '1听330ml', ['mirinda', '美年达']),
  drink('bp2-drk-pepsi-7up', '百事 七喜柠檬味汽水', '百事', '美国', 42, 0, 10.4, 0, 18, 330, 200, 'high', '1听330ml', ['7up', '七喜']),
  drink('bp2-drk-coke-mm', '可口可乐 美汁源果粒橙', '可口可乐', '美国', 42, 0.2, 10.2, 0, 14, 420, 250, 'high', '1瓶420ml', ['果粒橙', '美汁源']),
  drink('bp2-drk-coke-tea', '可口可乐 淳茶舍冷萃玉露（0糖）', '可口可乐', '美国', 0, 0, 0, 0, 10, 480, 480, 'low', '1瓶480ml', ['淳茶舍', '无糖绿茶']),
];
