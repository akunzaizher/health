import type {
  FoodCategory,
  FoodItem,
  FoodLibraryCategory,
  GlycemicLevel,
  MealType,
} from '../types/health';

function brandFood(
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
    aliases,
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
  brandFood(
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
    [brand, '冰淇淋', '雪糕', ...aliases]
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
  brandFood(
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
    [brand, ...aliases]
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
  brandFood(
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
    [brand, ...aliases]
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
  aliases: string[] = []
): FoodItem => {
  const isInstant = /方便面|泡面|牛肉面|汤达人|老母鸡汤面|拉面|螺蛳粉|火锅/.test(name);
  return brandFood(
    id,
    name,
    brand,
    origin,
    '包装零食',
    isInstant ? '快餐速食' : '零食冰品',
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
    [brand, ...aliases]
  );
};

const meal = (
  id: string,
  name: string,
  brand: string,
  origin: string,
  legacyRole: '主食' | '肉禽' | '汤羹',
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
): FoodItem => {
  const isStaple = /切片面包|切片吐司|酵母面包|纯燕麦片/.test(name);
  const libCat: FoodLibraryCategory = isStaple ? '主食菜肴' : '快餐速食';
  return brandFood(
    id,
    name,
    brand,
    origin,
    legacyRole === '主食' ? '主食' : legacyRole === '肉禽' ? '蛋白质' : '快餐外食',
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
    [brand, ...aliases]
  );
};

/**
 * 品牌单品级扩充食品库（每款细分至品牌 + 具体单品 + 包装营养成分表参考值）：
 * 1. 冰淇淋 / 雪糕（梦龙、哈根达斯、和路雪可爱多/千层雪、伊利巧乐兹/甄稀/冰工厂、蒙牛随变/绿色心情、八喜、钟薛高、雀巢、明治、中街1946、东北大板、光明、马迭尔、蜜雪冰城、DQ、麦当劳/肯德基等）
 * 2. 现制咖啡与新茶饮（瑞幸、星巴克、霸王茶姬、喜茶、奈雪的茶、蜜雪冰城、茶百道、古茗、一点点、Manner、库迪）
 * 3. 品牌乳品、酸奶与瓶装饮料（伊利、蒙牛、光明、简爱、卡士、养乐多、Oatly、农夫山泉、三得利、康师傅、统一、元气森林外星人、维他、椰树等）
 * 4. 品牌坚果、糕点、巧克力与卤味（三只松鼠、洽洽、良品铺子、好丽友、达利园、盼盼、桃李、山姆、德芙、费列罗、健达、周黑鸭、绝味、王小卤等）
 * 5. 连锁快餐、速食与轻食代餐（麦当劳、肯德基、汉堡王、必胜客、赛百味、萨莉亚、吉野家、山姆熟食、康师傅、汤达人、白象、好欢螺、海底捞、湾仔码头、桂格、Keep、薄荷健康等）
 */
export const BRAND_PRODUCTS_CATALOG: FoodItem[] = [
  // ================ 一、冰淇淋 / 雪糕系列（细分至品牌与各单品） ================
  // 梦龙 Magnum
  ice('bp-ic-magnum-classic', '梦龙 经典香草脆皮冰淇淋', '梦龙', '全球', 328, 4.0, 29.5, 21.5, 62, 64, 50, 'high', '1支64g', ['magnum', '香草脆皮', '梦龙香草']),
  ice('bp-ic-magnum-cappuccino', '梦龙 卡布奇诺口味冰淇淋', '梦龙', '全球', 321, 4.2, 28.8, 21.0, 68, 64, 50, 'high', '1支64g', ['magnum', '梦龙咖啡']),
  ice('bp-ic-magnum-matcha', '梦龙 抹茶白巧脆皮冰淇淋', '梦龙', '全球', 332, 4.4, 30.2, 21.6, 65, 64, 50, 'high', '1支64g', ['magnum', '梦龙抹茶']),
  ice('bp-ic-magnum-truffle', '梦龙 松露巧克力冰淇淋', '梦龙', '全球', 342, 4.5, 29.8, 22.8, 70, 64, 50, 'high', '1支64g', ['magnum', '梦龙黑巧', '梦龙巧克力']),
  ice('bp-ic-magnum-raspberry', '梦龙 覆盆子石榴脆皮冰淇淋', '梦龙', '全球', 298, 3.4, 31.0, 17.8, 55, 64, 50, 'high', '1支64g', ['magnum', '梦龙覆盆子']),
  ice('bp-ic-magnum-hazelnut', '梦龙 太妃榛子脆皮冰淇淋', '梦龙', '全球', 348, 4.8, 30.5, 23.2, 74, 64, 50, 'high', '1支64g', ['magnum', '梦龙榛子']),

  // 哈根达斯 Häagen-Dazs
  ice('bp-ic-hd-vanilla', '哈根达斯 香草冰淇淋', '哈根达斯', '美国', 250, 4.4, 20.8, 16.5, 68, 81, 60, 'medium', '1迷你杯81g', ['haagen dazs', '香草迷你杯']),
  ice('bp-ic-hd-strawberry', '哈根达斯 草莓冰淇淋', '哈根达斯', '美国', 240, 4.0, 22.4, 14.8, 56, 81, 60, 'medium', '1迷你杯81g', ['haagen dazs', '草莓迷你杯']),
  ice('bp-ic-hd-matcha', '哈根达斯 抹茶冰淇淋', '哈根达斯', '美国', 248, 4.8, 20.5, 16.2, 62, 81, 60, 'medium', '1迷你杯81g', ['haagen dazs', '哈根达斯绿茶']),
  ice('bp-ic-hd-belgian-choc', '哈根达斯 比利时巧克力冰淇淋', '哈根达斯', '美国', 278, 4.8, 24.5, 17.8, 65, 81, 60, 'medium', '1迷你杯81g', ['haagen dazs', '巧克力冰淇淋']),
  ice('bp-ic-hd-macadamia', '哈根达斯 夏威夷果仁冰淇淋', '哈根达斯', '美国', 292, 4.5, 23.0, 20.2, 115, 81, 55, 'medium', '1迷你杯81g', ['haagen dazs', '果仁脆冰淇淋']),
  ice('bp-ic-hd-cookies', '哈根达斯 曲奇香奶冰淇淋', '哈根达斯', '美国', 268, 4.6, 24.2, 17.0, 110, 81, 60, 'high', '1迷你杯81g', ['haagen dazs', '奥利奥曲奇冰淇淋']),
  ice('bp-ic-hd-bar-almond', '哈根达斯 香草巴旦木脆皮雪糕', '哈根达斯', '美国', 345, 5.2, 26.8, 24.0, 78, 70, 50, 'high', '1支70g', ['haagen dazs', '哈根达斯脆皮']),

  // 和路雪 Wall's（可爱多 / 千层雪 / 绿舌头）
  ice('bp-ic-cornetto-vanilla', '和路雪 可爱多经典香草甜筒', '和路雪', '全球', 276, 3.8, 34.2, 13.8, 86, 67, 55, 'high', '1支67g', ['可爱多', 'cornetto', '甜筒']),
  ice('bp-ic-cornetto-choc', '和路雪 可爱多非常巧克力甜筒', '和路雪', '全球', 295, 4.2, 35.0, 15.2, 92, 67, 55, 'high', '1支67g', ['可爱多', 'cornetto', '巧克力甜筒']),
  ice('bp-ic-cornetto-strawberry', '和路雪 可爱多草莓口味甜筒', '和路雪', '全球', 262, 3.2, 35.8, 11.8, 78, 67, 55, 'high', '1支67g', ['可爱多', 'cornetto', '草莓甜筒']),
  ice('bp-ic-cornetto-matcha', '和路雪 可爱多非常抹茶甜筒', '和路雪', '全球', 284, 3.9, 34.5, 14.4, 82, 67, 55, 'high', '1支67g', ['可爱多', 'cornetto', '抹茶甜筒']),
  ice('bp-ic-viennetta-vanilla', '和路雪 千层雪香草口味雪糕', '和路雪', '全球', 268, 3.5, 25.6, 16.8, 65, 62, 55, 'high', '1支62g', ['千层雪', 'viennetta']),
  ice('bp-ic-viennetta-peach', '和路雪 千层雪白桃口味雪糕', '和路雪', '全球', 246, 3.1, 26.8, 14.0, 58, 62, 55, 'high', '1支62g', ['千层雪', '白桃雪糕']),
  ice('bp-ic-green-tongue', '和路雪 绿舌头苹果味果冻冰棍', '和路雪', '中国', 82, 0.2, 20.2, 0.0, 35, 55, 55, 'high', '1支55g', ['绿舌头', '冰棍', '棒冰']),

  // 伊利（巧乐兹 / 苦咖啡 / 冰工厂 / 甄稀 / 须尽欢 / 小布丁）
  ice('bp-ic-yili-qlz-classic', '伊利 巧乐兹经典巧恋果雪糕', '伊利', '中国', 298, 3.2, 29.8, 18.4, 72, 75, 50, 'high', '1支75g', ['巧乐兹', '巧恋果']),
  ice('bp-ic-yili-qlz-rings', '伊利 巧乐兹四个圈雪糕', '伊利', '中国', 306, 3.4, 31.2, 18.6, 76, 75, 50, 'high', '1支75g', ['巧乐兹', '四个圈']),
  ice('bp-ic-yili-qlz-qixuan', '伊利 巧乐兹绮炫比利时黑巧雪糕', '伊利', '中国', 332, 4.0, 29.2, 22.0, 68, 68, 50, 'high', '1支68g', ['巧乐兹', '绮炫']),
  ice('bp-ic-yili-coffee', '伊利 苦咖啡雪糕', '伊利', '中国', 238, 2.8, 26.2, 13.5, 68, 70, 55, 'high', '1支70g', ['苦咖啡', '咖啡雪糕']),
  ice('bp-ic-yili-ice-hawthorn', '伊利 冰工厂山楂爽冰棍', '伊利', '中国', 94, 0.3, 22.8, 0.2, 28, 72, 72, 'high', '1支72g', ['冰工厂', '山楂爽', '冰棍']),
  ice('bp-ic-yili-ice-pineapple', '伊利 冰工厂炫菠萝冰棍', '伊利', '中国', 88, 0.2, 21.5, 0.1, 24, 72, 72, 'high', '1支72g', ['冰工厂', '炫菠萝', '冰棍']),
  ice('bp-ic-yili-zhenxi', '伊利 甄稀生牛乳冰淇淋', '伊利', '中国', 218, 3.8, 22.5, 12.6, 65, 90, 65, 'medium', '1杯90g', ['甄稀', '生牛乳冰淇淋']),
  ice('bp-ic-yili-xujinhuan', '伊利 须尽欢鲜牛奶雪糕', '伊利', '中国', 206, 4.2, 22.0, 11.2, 62, 65, 60, 'medium', '1支65g', ['须尽欢', '团扇雪糕']),
  ice('bp-ic-yili-pudding', '伊利 小布丁奶油雪糕', '伊利', '中国', 186, 2.6, 23.4, 9.2, 65, 45, 45, 'high', '1支45g', ['小布丁', '奶油雪糕']),
  ice('bp-ic-yili-mood', '伊利 牧场经典玉米香雪糕', '伊利', '中国', 194, 2.8, 25.6, 8.8, 72, 65, 60, 'high', '1支65g', ['玉米雪糕', '牧场雪糕']),

  // 蒙牛（随变 / 绿色心情 / 蒂兰圣雪 / 冰+ / 老冰棍）
  ice('bp-ic-mn-suibian', '蒙牛 随变经典香草巧克力雪糕', '蒙牛', '中国', 252, 3.2, 27.6, 14.4, 70, 75, 55, 'high', '1支75g', ['随变', '随变雪糕']),
  ice('bp-ic-mn-greenmood', '蒙牛 绿色心情绿豆雪糕', '蒙牛', '中国', 128, 2.2, 26.8, 1.4, 38, 70, 70, 'medium', '1支70g', ['绿色心情', '绿豆雪糕', '绿豆沙']),
  ice('bp-ic-mn-deluxe', '蒙牛 蒂兰圣雪生牛乳冰淇淋', '蒙牛', '中国', 226, 3.6, 22.8, 13.4, 62, 85, 65, 'medium', '1杯85g', ['蒂兰圣雪']),
  ice('bp-ic-mn-iceplus', '蒙牛 冰+蓝莓口味冰棒', '蒙牛', '中国', 86, 0.2, 21.0, 0.1, 22, 75, 75, 'high', '1支75g', ['冰+', '冰加', '冰棒']),
  ice('bp-ic-mn-oldpopsicle', '蒙牛 老冰棍', '蒙牛', '中国', 62, 0.0, 15.5, 0.0, 18, 75, 75, 'high', '1支75g', ['老冰棍', '棒冰']),

  // 八喜 Baxy
  ice('bp-ic-baxy-vanilla', '八喜 香草冰淇淋', '八喜', '中国', 205, 3.2, 20.0, 11.3, 60, 90, 65, 'medium', '1小杯90g', ['baxy', '八喜香草']),
  ice('bp-ic-baxy-rum', '八喜 朗姆酒味冰淇淋', '八喜', '中国', 220, 3.5, 22.8, 12.4, 58, 90, 65, 'medium', '1小杯90g', ['baxy', '八喜朗姆']),
  ice('bp-ic-baxy-matcha', '八喜 绿茶（抹茶）冰淇淋', '八喜', '中国', 212, 3.8, 21.8, 12.2, 58, 90, 65, 'medium', '1小杯90g', ['baxy', '八喜抹茶', '八喜绿茶']),
  ice('bp-ic-baxy-strawberry', '八喜 草莓冰淇淋', '八喜', '中国', 204, 3.2, 22.6, 11.2, 54, 90, 65, 'medium', '1小杯90g', ['baxy', '八喜草莓']),
  ice('bp-ic-baxy-choc', '八喜 巧克力冰淇淋', '八喜', '中国', 236, 4.0, 23.2, 14.0, 64, 90, 65, 'medium', '1小杯90g', ['baxy', '八喜巧克力']),
  ice('bp-ic-baxy-zero', '八喜 轻卡0蔗糖香草冰淇淋', '八喜', '中国', 148, 4.5, 17.2, 7.6, 62, 65, 65, 'low', '1杯65g', ['baxy', '八喜无糖', '轻卡冰淇淋']),

  // 钟薛高
  ice('bp-ic-zxg-cocoa', '钟薛高 丝绒可可雪糕', '钟薛高', '中国', 248, 4.6, 21.8, 15.8, 56, 78, 60, 'medium', '1片78g', ['瓦片雪糕', '钟薛高可可']),
  ice('bp-ic-zxg-milk', '钟薛高 轻牛乳雪糕', '钟薛高', '中国', 224, 3.5, 15.9, 16.9, 58, 78, 65, 'medium', '1片78g', ['瓦片雪糕', '钟薛高牛乳']),
  ice('bp-ic-zxg-jasmine', '钟薛高 手煮茉莉雪糕', '钟薛高', '中国', 188, 3.9, 21.2, 9.8, 48, 78, 65, 'medium', '1片78g', ['钟薛高茉莉']),

  // 雀巢 Nestlé
  ice('bp-ic-nestle-8', '雀巢 八次方香草巧克力雪糕', '雀巢', '全球', 282, 3.8, 28.5, 17.0, 68, 64, 50, 'high', '1盒64g', ['八次方', 'nestle']),
  ice('bp-ic-nestle-chengzhen', '雀巢 呈真巧克力脆皮雪糕', '雀巢', '全球', 294, 3.6, 29.0, 18.2, 70, 68, 50, 'high', '1支68g', ['呈真', 'nestle']),
  ice('bp-ic-nestle-mochi', '雀巢 糯兹香草糯米糍雪糕', '雀巢', '全球', 228, 2.8, 35.5, 8.2, 46, 54, 54, 'high', '2颗54g', ['糯米糍', '糯兹', 'nestle']),

  // 明治 Meiji
  ice('bp-ic-meiji-redbean', '明治 炼乳红豆雪糕', '明治', '日本', 166, 3.4, 28.2, 4.4, 48, 68, 68, 'medium', '1支68g', ['meiji', '红豆雪糕']),
  ice('bp-ic-meiji-matcha', '明治 宇治抹茶雪糕', '明治', '日本', 182, 3.6, 25.0, 7.6, 46, 68, 65, 'medium', '1支68g', ['meiji', '抹茶雪糕']),
  ice('bp-ic-meiji-peach', '明治 白桃乌龙雪糕', '明治', '日本', 152, 2.4, 24.8, 4.8, 42, 68, 68, 'medium', '1支68g', ['meiji', '白桃乌龙']),
  ice('bp-ic-meiji-lychee', '明治 海盐荔枝雪糕', '明治', '日本', 138, 1.8, 24.2, 3.8, 128, 68, 68, 'medium', '1支68g', ['meiji', '海盐荔枝']),

  // 中街1946 / 东北大板 / 光明 / 马迭尔
  ice('bp-ic-zj-milk', '中街1946 原味牛乳雪糕', '中街1946', '中国', 208, 4.5, 22.0, 11.4, 58, 80, 65, 'medium', '1支80g', ['中街', '原味牛乳']),
  ice('bp-ic-zj-halfchoc', '中街1946 黑白半巧雪糕', '中街1946', '中国', 238, 4.6, 23.4, 14.0, 56, 80, 60, 'medium', '1支80g', ['中街', '黑白半巧']),
  ice('bp-ic-db-milk', '东北大板 原味奶雪糕', '东北大板', '中国', 160, 1.3, 23.7, 6.6, 54, 70, 65, 'high', '1支70g', ['大板雪糕', '原味大板']),
  ice('bp-ic-db-yogurt', '东北大板 草原酸奶雪糕', '东北大板', '中国', 176, 3.0, 25.0, 7.2, 58, 70, 65, 'medium', '1支70g', ['大板酸奶']),
  ice('bp-ic-db-choc', '东北大板 巧克力味雪糕', '东北大板', '中国', 216, 3.4, 24.8, 11.6, 62, 70, 55, 'high', '1支70g', ['大板巧克力']),
  ice('bp-ic-gm-salt', '光明 盐水棒冰', '光明', '中国', 54, 0.0, 13.5, 0.0, 195, 76, 76, 'high', '1支76g', ['盐水棒冰', '棒冰']),
  ice('bp-ic-gm-brick', '光明 白雪冰砖', '光明', '中国', 188, 3.2, 21.8, 9.8, 68, 115, 75, 'high', '1块115g', ['冰砖', '光明冰砖']),
  ice('bp-ic-gm-rabbit', '光明 大白兔雪糕', '光明', '中国', 214, 3.6, 26.8, 10.2, 72, 65, 55, 'high', '1支65g', ['大白兔', '大白兔奶糖雪糕']),
  ice('bp-ic-gm-tricolor', '光明 三色杯冰淇淋', '光明', '中国', 162, 2.8, 21.0, 7.4, 58, 100, 80, 'high', '1盒100g', ['三色杯']),
  ice('bp-ic-modern-orig', '马迭尔 原味冰棍', '马迭尔', '中国', 196, 3.4, 23.6, 9.8, 52, 80, 65, 'medium', '1支80g', ['哈尔滨冰棍', '马迭尔冰棍']),

  // 蜜雪冰城 / DQ / 麦当劳 / 肯德基冰淇淋
  ice('bp-ic-mxbc-cone', '蜜雪冰城 摩天脆脆冰淇淋甜筒', '蜜雪冰城', '中国', 178, 3.2, 25.8, 6.8, 76, 110, 80, 'high', '1支约110g', ['蜜雪甜筒', '摩天脆脆']),
  ice('bp-ic-mxbc-sundae', '蜜雪冰城 黑糖珍珠圣代', '蜜雪冰城', '中国', 192, 2.8, 31.2, 6.2, 68, 180, 100, 'high', '1杯约180g', ['蜜雪圣代']),
  ice('bp-ic-dq-oreo', '冰雪皇后 暴风雪奥利奥（标准杯）', 'DQ', '美国', 215, 4.2, 29.9, 7.5, 138, 240, 120, 'high', '标准杯约240g', ['冰雪皇后', '暴风雪', '奥利奥暴风雪']),
  ice('bp-ic-dq-matcha', '冰雪皇后 暴风雪抹茶巴旦木（标准杯）', 'DQ', '美国', 226, 4.8, 28.5, 10.2, 115, 240, 120, 'medium', '标准杯约240g', ['冰雪皇后', '暴风雪抹茶']),
  ice('bp-ic-mcd-cone', '麦当劳 圆筒冰淇淋', '麦当劳', '美国', 168, 3.4, 27.2, 5.0, 82, 95, 80, 'high', '1支约95g', ['mcdonalds', '圆筒', '甜筒']),
  ice('bp-ic-mcd-mcflurry', '麦当劳 奥利奥麦旋风', '麦当劳', '美国', 214, 4.0, 32.8, 7.4, 128, 180, 100, 'high', '1杯约180g', ['mcdonalds', '麦旋风']),
  ice('bp-ic-kfc-cone', '肯德基 原味花筒冰淇淋', '肯德基', '美国', 174, 3.5, 26.8, 5.8, 84, 105, 80, 'high', '1支约105g', ['kfc', '花筒', '圣代']),

  // ================ 二、现制咖啡 / 新茶饮品牌单品 ================
  // 瑞幸 Luckin
  drink('bp-tea-luckin-coconut', '瑞幸 生椰拿铁（不另加糖）', '瑞幸', '中国', 45, 0.8, 5.0, 2.4, 42, 380, 300, 'medium', '1杯380ml', ['luckin', '生椰拿铁', '咖啡']),
  drink('bp-tea-luckin-maotai', '瑞幸 酱香拿铁（少糖）', '瑞幸', '中国', 62, 1.8, 7.6, 2.6, 48, 380, 280, 'medium', '1杯380ml', ['luckin', '酱香拿铁']),
  drink('bp-tea-luckin-orangec', '瑞幸 橙C美式（不另加糖）', '瑞幸', '中国', 28, 0.3, 6.5, 0.0, 12, 380, 380, 'medium', '1杯380ml', ['luckin', '橙C美式', '橙c']),
  drink('bp-tea-luckin-velvet', '瑞幸 丝绒拿铁（不另加糖）', '瑞幸', '中国', 56, 2.0, 5.4, 2.8, 46, 380, 300, 'low', '1杯380ml', ['luckin', '丝绒拿铁']),
  drink('bp-tea-luckin-thickmilk', '瑞幸 厚乳拿铁（标准糖）', '瑞幸', '中国', 72, 2.3, 8.8, 3.0, 52, 380, 250, 'high', '1杯380ml', ['luckin', '厚乳拿铁']),
  drink('bp-tea-luckin-americano', '瑞幸 标准冰美式（无糖）', '瑞幸', '中国', 3, 0.2, 0.4, 0.0, 8, 380, 380, 'low', '1杯380ml', ['luckin', '冰美式', '美式咖啡'], ['breakfast', 'lunch', 'snack'], false),
  drink('bp-tea-luckin-flatwhite', '瑞幸 小黑杯澳瑞白（无糖）', '瑞幸', '中国', 46, 2.5, 3.8, 2.4, 42, 300, 300, 'low', '1杯300ml', ['luckin', '澳瑞白', 'flat white']),

  // 星巴克 Starbucks
  drink('bp-tea-sbux-americano', '星巴克 美式咖啡（大杯·无糖）', '星巴克', '美国', 3, 0.2, 0.5, 0.0, 10, 473, 473, 'low', '大杯473ml', ['starbucks', '美式'], ['breakfast', 'lunch', 'snack'], false),
  drink('bp-tea-sbux-latte', '星巴克 经典拿铁（大杯·全脂）', '星巴克', '美国', 44, 2.4, 3.8, 2.1, 42, 473, 355, 'low', '大杯473ml', ['starbucks', '星巴克拿铁']),
  drink('bp-tea-sbux-oatlatte', '星巴克 燕麦拿铁（大杯·无糖）', '星巴克', '美国', 42, 0.9, 6.2, 1.5, 40, 473, 355, 'medium', '大杯473ml', ['starbucks', '燕麦拿铁']),
  drink('bp-tea-sbux-macchiato', '星巴克 焦糖玛奇朵（大杯）', '星巴克', '美国', 56, 2.1, 7.6, 1.8, 46, 473, 250, 'high', '大杯473ml', ['starbucks', '焦糖玛奇朵']),
  drink('bp-tea-sbux-flatwhite', '星巴克 馥芮白（大杯）', '星巴克', '美国', 50, 2.6, 4.2, 2.5, 44, 473, 355, 'low', '大杯473ml', ['starbucks', '馥芮白']),
  drink('bp-tea-sbux-mocha-frap', '星巴克 摩卡星冰乐（大杯）', '星巴克', '美国', 82, 1.4, 13.8, 2.4, 52, 473, 200, 'high', '大杯473ml', ['starbucks', '星冰乐', '摩卡星冰乐']),
  drink('bp-tea-sbux-matcha-frap', '星巴克 抹茶星冰乐（大杯）', '星巴克', '美国', 88, 1.5, 14.5, 2.8, 48, 473, 200, 'high', '大杯473ml', ['starbucks', '抹茶星冰乐']),

  // 霸王茶姬 CHAGEE
  drink('bp-tea-chagee-boya', '霸王茶姬 伯牙绝弦（不另加糖）', '霸王茶姬', '中国', 28, 0.6, 1.4, 2.2, 22, 470, 380, 'low', '中杯470ml', ['chagee', '伯牙绝弦', '轻乳茶']),
  drink('bp-tea-chagee-osmanthus', '霸王茶姬 桂馥兰香（不另加糖）', '霸王茶姬', '中国', 36, 1.3, 4.5, 1.4, 26, 470, 380, 'low', '中杯470ml', ['chagee', '桂馥兰香']),
  drink('bp-tea-chagee-huatian', '霸王茶姬 花田乌龙（不另加糖）', '霸王茶姬', '中国', 35, 1.2, 4.6, 1.3, 25, 470, 380, 'low', '中杯470ml', ['chagee', '花田乌龙']),
  drink('bp-tea-chagee-mulan', '霸王茶姬 万里木兰（不另加糖）', '霸王茶姬', '中国', 38, 1.4, 4.8, 1.5, 28, 470, 380, 'low', '中杯470ml', ['chagee', '万里木兰']),
  drink('bp-tea-chagee-nuoshan', '霸王茶姬 青青糯山（不另加糖）', '霸王茶姬', '中国', 36, 1.3, 4.5, 1.4, 26, 470, 380, 'low', '中杯470ml', ['chagee', '青青糯山']),

  // 喜茶 HEYTEA / 奈雪 / 蜜雪 / 茶百道 / 古茗 / Manner / 库迪
  drink('bp-tea-heytea-grape', '喜茶 多肉葡萄（少甜）', '喜茶', '中国', 46, 0.4, 10.8, 0.2, 18, 500, 300, 'medium', '1杯500ml', ['heytea', '多肉葡萄']),
  drink('bp-tea-heytea-boba', '喜茶 烤黑糖波波牛乳（少甜）', '喜茶', '中国', 94, 1.8, 15.8, 2.6, 42, 450, 200, 'high', '1杯450ml', ['heytea', '黑糖波波']),
  drink('bp-tea-heytea-berry', '喜茶 芝芝莓莓（少甜）', '喜茶', '中国', 58, 1.0, 9.6, 1.8, 38, 500, 250, 'medium', '1杯500ml', ['heytea', '芝芝莓莓']),
  drink('bp-tea-heytea-mango', '喜茶 轻芒芒甘露（少甜）', '喜茶', '中国', 54, 0.7, 11.2, 0.8, 22, 500, 250, 'medium', '1杯500ml', ['heytea', '芒芒甘露']),
  drink('bp-tea-nayuki-berry', '奈雪的茶 霸气芝士草莓（少糖）', '奈雪的茶', '中国', 56, 1.0, 9.4, 1.7, 36, 500, 250, 'medium', '1杯500ml', ['nayuki', '霸气草莓']),
  drink('bp-tea-nayuki-orange', '奈雪的茶 霸气橙子（少糖）', '奈雪的茶', '中国', 38, 0.4, 9.0, 0.1, 14, 500, 300, 'medium', '1杯500ml', ['nayuki', '霸气橙子']),
  drink('bp-tea-mxbc-lemon', '蜜雪冰城 冰鲜柠檬水（正常糖）', '蜜雪冰城', '中国', 28, 0.1, 6.9, 0.0, 12, 650, 350, 'medium', '1杯650ml', ['柠檬水', '冰鲜柠檬水']),
  drink('bp-tea-mxbc-boba', '蜜雪冰城 珍珠奶茶（正常糖）', '蜜雪冰城', '中国', 78, 0.8, 14.2, 2.0, 38, 500, 200, 'high', '1杯500ml', ['蜜雪珍珠奶茶']),
  drink('bp-tea-mxbc-passion', '蜜雪冰城 满杯百香果（少糖）', '蜜雪冰城', '中国', 42, 0.3, 10.2, 0.1, 16, 550, 280, 'medium', '1杯550ml', ['满杯百香果']),
  drink('bp-tea-chabaidao-mango', '茶百道 杨枝甘露（少糖）', '茶百道', '中国', 74, 0.9, 13.6, 1.8, 26, 500, 220, 'high', '1杯500ml', ['杨枝甘露']),
  drink('bp-tea-chabaidao-soy', '茶百道 豆乳玉麒麟（少糖）', '茶百道', '中国', 82, 2.2, 11.8, 2.9, 44, 500, 220, 'medium', '1杯500ml', ['豆乳玉麒麟']),
  drink('bp-tea-guming-grape', '古茗 超A芝士葡萄（少糖）', '古茗', '中国', 54, 0.9, 9.8, 1.4, 34, 500, 250, 'medium', '1杯500ml', ['芝士葡萄']),
  drink('bp-tea-alittle-boba', '一点点 波霸奶茶（半糖）', '一点点', '中国', 84, 0.9, 14.8, 2.4, 36, 500, 200, 'high', '1杯500ml', ['1点点', '波霸奶茶']),
  drink('bp-tea-manner-amer', 'Manner 冰美式咖啡（无糖）', 'Manner', '中国', 3, 0.2, 0.4, 0.0, 8, 355, 355, 'low', '1杯355ml', ['manner咖啡', '冰美式'], ['breakfast', 'lunch', 'snack'], false),
  drink('bp-tea-manner-osman', 'Manner 桂花拿铁（标准）', 'Manner', '中国', 58, 2.2, 7.0, 2.3, 40, 355, 280, 'medium', '1杯355ml', ['manner拿铁', '桂花拿铁']),
  drink('bp-tea-cotti-coconut', '库迪 生椰拿铁（不另加糖）', '库迪', '中国', 52, 0.8, 6.0, 2.8, 44, 380, 300, 'medium', '1杯380ml', ['cotti', '库迪咖啡']),

  // ================ 三、品牌乳品 / 酸奶 / 瓶装饮料单品 ================
  // 品牌牛奶 / 植物奶
  dairy('bp-drk-yili-satine', '伊利 金典纯牛奶', '伊利', '中国', 69, 3.6, 5.0, 3.8, 58, 250, 250, 'low', '1盒250ml', ['金典', '纯牛奶']),
  dairy('bp-drk-yili-shuhua', '伊利 舒化无乳糖全脂牛奶', '伊利', '中国', 62, 3.0, 4.8, 3.4, 58, 220, 220, 'low', '1盒220ml', ['舒化奶', '无乳糖牛奶']),
  dairy('bp-drk-mn-telunsu', '蒙牛 特仑苏纯牛奶', '蒙牛', '中国', 72, 3.6, 5.0, 4.0, 60, 250, 250, 'low', '1盒250ml', ['特仑苏', '纯牛奶']),
  dairy('bp-drk-mn-shiny', '蒙牛 每日鲜语鲜牛奶', '蒙牛', '中国', 71, 3.6, 4.8, 4.0, 56, 250, 250, 'low', '1瓶250ml', ['每日鲜语', '鲜奶']),
  dairy('bp-drk-gm-ubest', '光明 优倍鲜牛奶', '光明', '中国', 66, 3.4, 4.8, 3.6, 55, 250, 250, 'low', '1盒250ml', ['优倍', '鲜牛奶']),
  dairy('bp-drk-sanyuan-jizhi', '三元 极致纯牛奶', '三元', '中国', 69, 3.4, 5.1, 3.9, 35, 250, 250, 'low', '1盒250ml', ['三元牛奶', '极致']),
  dairy('bp-drk-meiji-milk', '明治 醇壹牛乳', '明治', '日本', 68, 3.4, 4.8, 3.8, 52, 250, 250, 'low', '1杯250ml', ['meiji', '明治牛奶']),
  dairy('bp-drk-oatly', '噢麦力 咖啡大师燕麦奶', 'Oatly', '瑞典', 59, 1.0, 6.7, 3.0, 46, 250, 250, 'medium', '1杯250ml', ['噢麦力', '燕麦奶', '植物奶']),
  drink('bp-drk-wantwant-milk', '旺仔牛奶（原味复原乳）', '旺旺', '中国', 78, 2.4, 10.0, 2.6, 50, 245, 145, 'high', '1罐245ml', ['旺仔牛奶', '复原乳']),

  // 品牌酸奶 / 乳酸菌
  dairy('bp-drk-yili-ambrosial', '伊利 安慕希原味希腊风味酸奶', '伊利', '中国', 94, 3.1, 13.0, 3.3, 62, 205, 205, 'medium', '1盒205g', ['安慕希', '酸奶']),
  dairy('bp-drk-yili-changqing', '伊利 畅轻原味益生菌酸奶', '伊利', '中国', 86, 2.8, 12.2, 2.9, 55, 180, 180, 'medium', '1杯180g', ['畅轻', '酸奶']),
  dairy('bp-drk-mn-chunzhen', '蒙牛 纯甄原味风味酸奶', '蒙牛', '中国', 92, 2.9, 12.8, 3.2, 58, 200, 200, 'medium', '1盒200g', ['纯甄', '酸奶']),
  dairy('bp-drk-gm-momo', '光明 莫斯利安原味酸奶', '光明', '中国', 90, 2.9, 12.4, 3.2, 60, 200, 200, 'medium', '1盒200g', ['莫斯利安', '酸奶']),
  dairy('bp-drk-gm-rushi', '光明 如实纯净无糖酸奶', '光明', '中国', 78, 4.1, 5.2, 4.4, 58, 135, 135, 'low', '1杯135g', ['如实', '无糖酸奶']),
  dairy('bp-drk-jianai-0', '简爱 0%蔗糖原味裸酸奶', '简爱', '中国', 82, 4.0, 5.6, 4.6, 56, 135, 135, 'low', '1杯135g', ['简爱酸奶', '无糖酸奶', '0蔗糖']),
  dairy('bp-drk-jianai-father', '简爱 父爱配方0%糖原味酸奶', '简爱', '中国', 79, 4.0, 5.4, 4.4, 54, 100, 100, 'low', '1袋100g', ['父爱配方', '儿童酸奶']),
  dairy('bp-drk-classykiss-orig', '卡士 原态酪乳风味发酵乳', '卡士', '中国', 102, 3.2, 13.8, 3.8, 60, 125, 125, 'medium', '1杯125g', ['卡士', '原态酪乳']),
  dairy('bp-drk-classykiss-after', '卡士 餐后一小时益生菌酸奶', '卡士', '中国', 75, 3.0, 6.5, 3.7, 45, 250, 200, 'low', '1瓶250g', ['卡士', '餐后一小时']),
  drink('bp-drk-yakult-orig', '养乐多 原味活菌型乳酸菌乳饮品', '养乐多', '日本', 70, 1.2, 16.0, 0.0, 16, 100, 100, 'high', '1瓶100ml', ['yakult', '益力多', '养乐多红瓶']),
  drink('bp-drk-yakult-low', '养乐多 低糖活菌型乳酸菌（蓝瓶）', '养乐多', '日本', 41, 1.3, 8.3, 0.0, 16, 100, 100, 'medium', '1瓶100ml', ['yakult', '低糖养乐多', '养乐多蓝瓶']),

  // 品牌瓶装茶 / 功能饮料 / 植物蛋白饮
  drink('bp-drk-dfsy-jasmine', '农夫山泉 东方树叶茉莉花茶（0糖）', '农夫山泉', '中国', 0, 0, 0, 0, 8, 500, 500, 'low', '1瓶500ml', ['东方树叶', '茉莉花茶', '无糖茶']),
  drink('bp-drk-dfsy-oolong', '农夫山泉 东方树叶乌龙茶（0糖）', '农夫山泉', '中国', 0, 0, 0, 0, 8, 500, 500, 'low', '1瓶500ml', ['东方树叶', '乌龙茶', '无糖茶']),
  drink('bp-drk-dfsy-puer', '农夫山泉 东方树叶青柑普洱（0糖）', '农夫山泉', '中国', 0, 0, 0, 0, 8, 500, 500, 'low', '1瓶500ml', ['东方树叶', '青柑普洱', '无糖茶']),
  drink('bp-drk-dfsy-blackoolong', '农夫山泉 东方树叶黑乌龙（0糖）', '农夫山泉', '中国', 0, 0, 0, 0, 10, 500, 500, 'low', '1瓶500ml', ['东方树叶', '黑乌龙']),
  drink('bp-drk-chapi-pomelo', '农夫山泉 茶π柚子绿茶', '农夫山泉', '中国', 34, 0, 8.4, 0, 14, 500, 250, 'high', '1瓶500ml', ['茶π', '茶派', '柚子绿茶']),
  drink('bp-drk-suntory-oolong', '三得利 无糖乌龙茶', '三得利', '日本', 0, 0, 0, 0, 12, 500, 500, 'low', '1瓶500ml', ['suntory', '三得利乌龙茶']),
  drink('bp-drk-suntory-lowsugar', '三得利 低糖乌龙茶', '三得利', '日本', 16, 0, 4.0, 0, 12, 500, 350, 'low', '1瓶500ml', ['suntory', '低糖乌龙茶']),
  drink('bp-drk-ksf-icetea', '康师傅 冰红茶（柠檬味）', '康师傅', '中国', 40, 0, 9.8, 0, 24, 500, 250, 'high', '1瓶500ml', ['冰红茶']),
  drink('bp-drk-ksf-icetea-zero', '康师傅 无糖冰红茶', '康师傅', '中国', 0, 0, 0, 0, 22, 500, 500, 'low', '1瓶500ml', ['无糖冰红茶']),
  drink('bp-drk-ksf-jasmine', '康师傅 茉莉蜜茶', '康师傅', '中国', 34, 0, 8.4, 0, 18, 500, 250, 'high', '1瓶500ml', ['茉莉蜜茶']),
  drink('bp-drk-uni-assam', '统一 阿萨姆原味奶茶', '统一', '中国', 46, 0.7, 7.6, 1.4, 42, 500, 250, 'high', '1瓶500ml', ['阿萨姆奶茶', '瓶装奶茶']),
  drink('bp-drk-alien-lime', '元气森林 外星人0糖电解质水（青柠）', '元气森林', '中国', 0, 0, 0, 0, 52, 500, 500, 'low', '1瓶500ml', ['外星人电解质水', '电解质水']),
  drink('bp-drk-alien-lychee', '元气森林 外星人电解质水（海盐荔枝）', '元气森林', '中国', 0, 0, 0, 0, 56, 500, 500, 'low', '1瓶500ml', ['外星人', '海盐荔枝']),
  drink('bp-drk-mizone-peach', '脉动 水蜜桃口味维生素饮料', '脉动', '中国', 20, 0, 4.9, 0, 0, 600, 350, 'medium', '1瓶600ml', ['mizone', '脉动']),
  drink('bp-drk-redbull', '红牛 维生素风味功能饮料', '红牛', '全球', 56, 0, 13.8, 0, 65, 250, 250, 'high', '1罐250ml', ['red bull', '功能饮料']),
  drink('bp-drk-eastroc', '东鹏特饮 维生素功能饮料', '东鹏', '中国', 43, 0, 10.8, 0, 44, 250, 250, 'high', '1瓶250ml', ['东鹏特饮', '功能饮料']),
  drink('bp-drk-vita-lemon', '维他 柠檬茶饮料', '维他', '中国', 43, 0, 10.5, 0, 18, 250, 200, 'high', '1盒250ml', ['vlt', '维他柠檬茶']),
  drink('bp-drk-vitasoy-orig', '维他奶 原味豆奶', '维他', '中国', 47, 2.0, 6.2, 1.4, 46, 250, 250, 'medium', '1盒250ml', ['vitasoy', '维他奶', '豆奶']),
  drink('bp-drk-vitasoy-zero', '维他奶 无添加糖原味豆奶', '维他', '中国', 34, 2.5, 2.0, 1.8, 42, 250, 250, 'low', '1盒250ml', ['vitasoy', '维他奶', '无糖豆奶'], ['breakfast', 'late_night', 'snack'], false),
  drink('bp-drk-coconut-palm', '椰树牌 鲜榨椰汁', '椰树', '中国', 50, 0.6, 7.0, 2.0, 32, 245, 200, 'medium', '1罐245ml', ['椰树椰汁', '椰奶']),
  drink('bp-drk-sixwalnuts', '养元 六个核桃核桃乳', '六个核桃', '中国', 52, 0.8, 6.8, 2.4, 34, 240, 200, 'medium', '1罐240ml', ['核桃露', '植物蛋白']),
  drink('bp-drk-lolo-almond', '承德露露 原味杏仁露', '露露', '中国', 48, 0.9, 6.2, 2.2, 28, 240, 200, 'medium', '1罐240ml', ['杏仁露']),
  drink('bp-drk-weichuan-oj', '味全 每日C 100%纯橙汁', '味全', '中国', 45, 0.6, 10.5, 0.0, 10, 300, 200, 'medium', '1瓶300ml', ['每日C', '橙汁']),
  drink('bp-drk-pocari', '宝矿力水特 电解质饮料', '宝矿力水特', '日本', 26, 0, 6.6, 0, 49, 500, 350, 'medium', '1瓶500ml', ['pocari sweat', '电解质饮料']),

  // ================ 四、品牌坚果 / 糕点 / 巧克力 / 卤味单品 ================
  // 品牌坚果与果干
  snack('bp-snk-3s-daily', '三只松鼠 每日坚果（原味）', '三只松鼠', '中国', 547, 12.9, 21.2, 44.8, 40, 25, 25, 'low', '1小袋25g', ['每日坚果', '坚果']),
  snack('bp-snk-3s-macadamia', '三只松鼠 奶油味夏威夷果（去壳）', '三只松鼠', '中国', 715, 8.0, 14.2, 74.8, 190, 20, 15, 'low', '约5颗果仁20g', ['夏威夷果']),
  snack('bp-snk-3s-almond', '三只松鼠 炭烤手剥巴旦木', '三只松鼠', '中国', 588, 20.5, 22.0, 50.8, 260, 25, 25, 'low', '1小把25g', ['巴旦木', '扁桃仁']),
  snack('bp-snk-wolong-daily', '沃隆 每日坚果（成人款）', '沃隆', '中国', 556, 15.0, 30.5, 41.2, 25, 25, 25, 'low', '1小袋25g', ['每日坚果']),
  snack('bp-snk-chacha-orig', '洽洽 香瓜子（去壳可食部）', '洽洽', '中国', 610, 23.0, 16.5, 51.0, 480, 20, 15, 'low', '可食仁20g', ['瓜子', '葵花籽']),
  snack('bp-snk-chacha-caramel', '洽洽 焦糖瓜子（去壳可食部）', '洽洽', '中国', 618, 22.0, 19.5, 50.2, 540, 20, 15, 'low', '可食仁20g', ['焦糖瓜子', '瓜子']),
  snack('bp-snk-bestore-mango', '良品铺子 芒果干', '良品铺子', '中国', 338, 1.8, 80.5, 0.6, 120, 30, 25, 'high', '3-4片30g', ['芒果干', '果干']),
  snack('bp-snk-bestore-jujube', '良品铺子 脆冬枣', '良品铺子', '中国', 416, 4.2, 78.5, 9.2, 35, 30, 25, 'high', '1小袋30g', ['脆冬枣', '冻干枣']),

  // 品牌糕点 / 饼干 / 膨化 / 山姆烘焙
  snack('bp-snk-orion-chocopie', '好丽友 巧克力派', '好丽友', '韩国', 439, 4.1, 61.5, 18.2, 155, 34, 34, 'high', '1枚34g', ['orion', '巧克力派']),
  snack('bp-snk-orion-custard', '好丽友 蛋黄派', '好丽友', '韩国', 446, 6.2, 54.0, 22.8, 240, 23, 23, 'high', '1枚23g', ['orion', '蛋黄派']),
  snack('bp-snk-orion-shuyuan', '好丽友 薯愿（原味焙烤薯片）', '好丽友', '韩国', 506, 5.2, 62.5, 25.8, 520, 30, 25, 'high', '约30g', ['orion', '薯愿', '非油炸薯片']),
  snack('bp-snk-orion-turtle', '好丽友 浪里个浪（玉米浓汤味）', '好丽友', '韩国', 558, 4.8, 55.2, 35.4, 590, 30, 25, 'high', '约30g', ['orion', '浪里个浪', '乌龟脆']),
  snack('bp-snk-dali-bread', '达利园 法式小面包（香奶味）', '达利园', '中国', 392, 8.2, 56.5, 14.8, 280, 40, 35, 'high', '2个40g', ['法式小面包']),
  snack('bp-snk-dali-roll', '达利园 瑞士卷（香橙/草莓）', '达利园', '中国', 418, 6.0, 56.0, 18.8, 260, 40, 35, 'high', '2枚40g', ['瑞士卷']),
  snack('bp-snk-panpan-bread', '盼盼 法式小面包', '盼盼', '中国', 374, 9.8, 57.6, 11.3, 283, 40, 35, 'high', '2个40g', ['法式小面包']),
  snack('bp-snk-panpan-dorayaki', '盼盼 红豆铜锣烧', '盼盼', '中国', 348, 6.4, 62.0, 8.2, 230, 55, 50, 'high', '1个55g', ['铜锣烧']),
  meal('bp-snk-toly-soft', '桃李 醇熟切片面包', '桃李', '中国', '主食', ['breakfast', 'lunch'], 272, 9.6, 47.4, 4.5, 354, 75, 65, 'high', '2片约75g', ['醇熟面包', '吐司']),
  meal('bp-snk-toly-whole', '桃李 醇熟全麦切片吐司', '桃李', '中国', '主食', ['breakfast', 'lunch'], 278, 10.2, 46.8, 4.8, 330, 75, 70, 'medium', '2片约75g', ['桃李全麦', '全麦面包']),
  meal('bp-snk-toly-yeast', '桃李 天然酵母面包（牛乳味）', '桃李', '中国', '主食', ['breakfast', 'lunch'], 348, 8.4, 52.5, 11.4, 290, 85, 70, 'high', '1袋85g', ['天然酵母面包']),
  snack('bp-snk-garden-scallion', '嘉顿 香葱薄饼', '嘉顿', '中国', 478, 9.2, 65.0, 19.8, 620, 28, 25, 'medium', '1小包28g', ['香葱薄饼', '薄脆饼干']),
  snack('bp-snk-ksf-3plus2', '康师傅 3+2苏打夹心饼干（香草）', '康师傅', '中国', 506, 7.6, 61.5, 25.4, 480, 31, 25, 'high', '1小包31g', ['3+2', '苏打夹心']),
  snack('bp-snk-hsu-sachima', '徐福记 鸡蛋沙琪玛', '徐福记', '中国', 505, 7.8, 53.8, 28.8, 280, 36, 30, 'high', '1块36g', ['沙琪玛']),
  snack('bp-snk-sams-swissroll', '山姆 会员优品原味瑞士卷', '山姆', '全球', 356, 5.8, 31.5, 22.8, 185, 75, 60, 'high', '1块约75g', ['山姆瑞士卷', '瑞士卷']),
  snack('bp-snk-sams-mochi', '山姆 麻薯面包', '山姆', '全球', 332, 5.6, 48.5, 12.8, 320, 45, 40, 'high', '1个约45g', ['山姆麻薯', '麻薯']),
  snack('bp-snk-sams-walnutcake', '山姆 枣泥核桃蛋糕', '山姆', '全球', 412, 6.8, 46.2, 22.4, 240, 60, 50, 'high', '1块60g', ['山姆枣泥核桃']),

  // 品牌巧克力与糖果
  snack('bp-snk-dove-dark66', '德芙 香浓黑巧克力（66%可可）', '德芙', '全球', 556, 7.8, 45.2, 36.8, 32, 20, 20, 'low', '约4块20g', ['dove', '德芙黑巧']),
  snack('bp-snk-kinder-bueno', '健达 缤纷乐牛奶榛果威化', '健达', '意大利', 572, 8.6, 49.5, 37.3, 108, 21, 21, 'high', '1条21.5g', ['kinder bueno', '健达缤纷乐']),
  snack('bp-snk-rabbit-candy', '大白兔 原味奶糖', '大白兔', '中国', 430, 4.4, 81.7, 9.0, 59, 16, 12, 'high', '3颗约16g', ['奶糖', '冠生园', '大白兔奶糖']),
  snack('bp-snk-alpenliebe', '阿尔卑斯 原味牛奶硬糖', '阿尔卑斯', '意大利', 422, 0.6, 88.2, 7.4, 244, 12, 10, 'high', '3颗约12g', ['alpenliebe', '牛奶糖', '硬糖', '经典牛奶硬糖']),
  snack('bp-snk-ww-qq', '旺旺 QQ糖（果汁软糖）', '旺旺', '中国', 332, 6.4, 76.0, 0.0, 35, 25, 20, 'high', '1小袋25g', ['软糖', 'qq糖']),

  // 品牌卤味 / 肉脯 / 豆干
  snack('bp-snk-zhy-collarbone', '周黑鸭 卤鸭锁骨（甜辣）', '周黑鸭', '中国', 214, 20.8, 7.2, 11.4, 1260, 80, 60, 'low', '约80g可食部', ['鸭锁骨', '卤味']),
  snack('bp-snk-zhy-neck', '周黑鸭 卤鸭脖（甜辣）', '周黑鸭', '中国', 218, 21.6, 6.8, 11.6, 1280, 80, 60, 'low', '约80g可食部', ['鸭脖', '卤味']),
  snack('bp-snk-juewei-neck', '绝味 招牌麻辣鸭脖', '绝味', '中国', 206, 22.0, 4.2, 11.2, 1340, 80, 60, 'low', '约80g可食部', ['绝味鸭脖', '鸭脖']),
  snack('bp-snk-juewei-foot', '绝味 卤鸭掌', '绝味', '中国', 176, 21.5, 3.8, 8.4, 1180, 60, 60, 'low', '2个约60g', ['鸭掌', '绝味']),
  snack('bp-snk-wxl-claw', '王小卤 虎皮凤爪（卤香味）', '王小卤', '中国', 233, 23.5, 0.0, 15.5, 733, 50, 45, 'low', '2只约50g', ['虎皮凤爪', '鸡爪']),
  snack('bp-snk-bestore-pork', '良品铺子 原味猪肉脯', '良品铺子', '中国', 380, 30.0, 41.2, 9.2, 1420, 30, 25, 'medium', '2片约30g', ['猪肉脯']),
  snack('bp-snk-jinzai-fish', '劲仔 深海小鱼（香辣味）', '劲仔', '中国', 388, 25.8, 3.5, 31.2, 1560, 24, 20, 'low', '2小包24g', ['小鱼仔', '劲仔小鱼']),
  snack('bp-snk-weilong-kelp', '卫龙 风吃海带（香辣味）', '卫龙', '中国', 98, 2.2, 6.8, 6.8, 1320, 20, 20, 'low', '1小包20g', ['风吃海带', '海带结']),
  snack('bp-snk-yjpz-egg', '盐津铺子 卤鹌鹑蛋', '盐津铺子', '中国', 178, 13.8, 3.2, 12.2, 890, 32, 32, 'low', '4颗约32g', ['鹌鹑蛋', '卤蛋']),
  snack('bp-snk-youyou-claw', '有友 泡椒凤爪', '有友', '中国', 172, 19.6, 3.5, 8.8, 1680, 50, 45, 'low', '约50g', ['泡椒凤爪', '鸡爪']),

  // ================ 五、品牌连锁快餐 / 速食 / 轻食代餐 ================
  // 麦当劳 McDonald's
  meal('bp-meal-mcd-bigmac', '麦当劳 巨无霸汉堡', '麦当劳', '美国', '主食', ['lunch', 'dinner', 'late_night'], 239, 12.6, 19.5, 12.1, 447, 215, 160, 'high', '1个约215g', ['mcdonalds', 'big mac', '巨无霸']),
  meal('bp-meal-mcd-spicy', '麦当劳 麦辣鸡腿堡', '麦当劳', '美国', '主食', ['lunch', 'dinner', 'late_night'], 249, 12.3, 21.5, 12.3, 540, 195, 160, 'high', '1个约195g', ['mcdonalds', '麦辣鸡腿堡']),
  meal('bp-meal-mcd-grilled', '麦当劳 板烧鸡腿堡', '麦当劳', '美国', '主食', ['lunch', 'dinner'], 212, 14.5, 21.0, 7.6, 460, 190, 190, 'medium', '1个约190g', ['mcdonalds', '板烧鸡腿堡', '减脂汉堡']),
  meal('bp-meal-mcd-dblcheese', '麦当劳 双层吉士汉堡', '麦当劳', '美国', '主食', ['lunch', 'dinner', 'late_night'], 272, 15.8, 20.4, 14.2, 640, 165, 150, 'high', '1个约165g', ['mcdonalds', '双吉', '双层吉士']),
  meal('bp-meal-mcd-nuggets', '麦当劳 麦乐鸡', '麦当劳', '美国', '肉禽', ['lunch', 'dinner', 'late_night'], 278, 15.4, 16.8, 16.5, 580, 88, 70, 'medium', '5块约88g', ['mcdonalds', 'mcnuggets', '鸡块']),
  meal('bp-meal-mcd-fries', '麦当劳 炸薯条（中份）', '麦当劳', '美国', '主食', ['lunch', 'dinner', 'late_night'], 312, 3.8, 41.2, 14.8, 265, 110, 75, 'high', '中份约110g', ['mcdonalds', '薯条']),
  meal('bp-meal-mcd-wings', '麦当劳 麦辣鸡翅', '麦当劳', '美国', '肉禽', ['lunch', 'dinner', 'late_night'], 296, 18.2, 13.5, 18.8, 620, 80, 70, 'medium', '2块约80g可食部', ['mcdonalds', '麦辣鸡翅']),
  meal('bp-meal-mcd-mcmuffin', '麦当劳 猪柳蛋麦满分', '麦当劳', '美国', '主食', ['breakfast'], 248, 13.8, 18.5, 13.2, 540, 160, 160, 'medium', '1个约160g', ['mcdonalds', '麦满分']),

  // 肯德基 KFC
  meal('bp-meal-kfc-zinger', '肯德基 香辣鸡腿堡', '肯德基', '美国', '主食', ['lunch', 'dinner', 'late_night'], 266, 13.2, 24.8, 12.8, 560, 200, 160, 'high', '1个约200g', ['kfc', '香辣鸡腿堡']),
  meal('bp-meal-kfc-orleans', '肯德基 新奥尔良烤鸡腿堡', '肯德基', '美国', '主食', ['lunch', 'dinner'], 224, 14.0, 23.2, 8.2, 510, 195, 195, 'medium', '1个约195g', ['kfc', '奥尔良烤鸡腿堡']),
  meal('bp-meal-kfc-twister', '肯德基 老北京鸡肉卷', '肯德基', '美国', '主食', ['lunch', 'dinner'], 238, 11.4, 27.6, 9.0, 490, 185, 165, 'high', '1卷约185g', ['kfc', '老北京鸡肉卷']),
  meal('bp-meal-kfc-original', '肯德基 吮指原味鸡', '肯德基', '美国', '肉禽', ['lunch', 'dinner', 'late_night'], 272, 21.5, 8.8, 16.8, 640, 115, 100, 'low', '1块约115g可食部', ['kfc', '原味鸡']),
  meal('bp-meal-kfc-eggtart', '肯德基 葡式蛋挞（经典）', '肯德基', '美国', '主食', ['breakfast', 'late_night'], 318, 5.4, 30.2, 19.6, 180, 65, 50, 'high', '1只约65g', ['kfc', '葡式蛋挞', '蛋挞']),
  meal('bp-meal-kfc-wings', '肯德基 新奥尔良烤翅', '肯德基', '美国', '肉禽', ['lunch', 'dinner', 'late_night'], 218, 22.8, 5.2, 11.6, 560, 75, 75, 'low', '2块约75g可食部', ['kfc', '奥尔良烤翅']),
  meal('bp-meal-kfc-porridge', '肯德基 皮蛋瘦肉粥', '肯德基', '中国', '主食', ['breakfast', 'late_night'], 56, 2.4, 9.2, 1.0, 290, 320, 300, 'high', '1碗约320g', ['kfc', '皮蛋瘦肉粥']),

  // 汉堡王 / 必胜客 / 赛百味 / 萨莉亚 / 吉野家 / 山姆熟食
  meal('bp-meal-bk-whopper', '汉堡王 招牌皇堡', '汉堡王', '美国', '主食', ['lunch', 'dinner'], 236, 11.4, 18.6, 13.1, 415, 290, 190, 'high', '1个约290g', ['burger king', '皇堡', '华堡']),
  meal('bp-meal-bk-grilled', '汉堡王 果木风味嫩烤鸡腿堡', '汉堡王', '美国', '主食', ['lunch', 'dinner'], 218, 13.8, 20.5, 8.8, 445, 200, 190, 'medium', '1个约200g', ['burger king', '烤鸡堡']),
  meal('bp-meal-ph-supreme', '必胜客 超级至尊披萨（铁盘）', '必胜客', '美国', '主食', ['lunch', 'dinner'], 262, 11.4, 28.6, 11.2, 560, 160, 130, 'high', '2角约160g', ['pizza hut', '超级至尊']),
  meal('bp-meal-ph-durian', '必胜客 金枕榴莲多多披萨', '必胜客', '美国', '主食', ['lunch', 'dinner'], 278, 8.8, 34.5, 11.6, 360, 160, 120, 'high', '2角约160g', ['pizza hut', '榴莲披萨']),
  meal('bp-meal-subway-chicken', '赛百味 香烤鸡胸肉6寸三明治', '赛百味', '美国', '主食', ['breakfast', 'lunch', 'dinner'], 152, 11.8, 19.6, 2.8, 340, 220, 220, 'low', '6寸全麦约220g', ['subway', '香烤鸡胸']),
  meal('bp-meal-subway-tuna', '赛百味 金枪鱼6寸三明治', '赛百味', '美国', '主食', ['lunch', 'dinner'], 196, 9.6, 18.8, 9.2, 360, 230, 200, 'medium', '6寸约230g', ['subway', '金枪鱼三明治']),
  meal('bp-meal-saizeriya-pasta', '萨莉亚 肉酱意大利面', '萨莉亚', '日本', '主食', ['lunch', 'dinner'], 146, 5.8, 21.4, 4.0, 380, 310, 260, 'medium', '1盘约310g', ['肉酱意面']),
  meal('bp-meal-yoshinoya-beef', '吉野家 招牌肥牛饭（中碗）', '吉野家', '日本', '主食', ['lunch', 'dinner'], 176, 7.6, 23.2, 5.8, 390, 360, 300, 'high', '中碗约360g', ['招牌牛肉饭', '牛丼']),
  meal('bp-meal-sams-chicken', '山姆 美式烤鸡（去骨肉）', '山姆', '美国', '肉禽', ['lunch', 'dinner'], 186, 24.5, 2.2, 8.8, 490, 150, 150, 'low', '约150g鸡肉', ['山姆烤鸡', '美式烤鸡']),
  meal('bp-meal-sams-beefbake', '山姆 牛肉卷', '山姆', '美国', '主食', ['lunch', 'dinner'], 254, 13.8, 25.5, 10.6, 540, 240, 180, 'high', '1根约240g', ['山姆牛肉卷']),

  // 品牌方便速食 / 冷链水饺 / 轻食代餐
  snack('bp-meal-ksf-sauerkraut', '康师傅 老坛酸菜牛肉面（干面+料）', '康师傅', '中国', 432, 8.2, 56.8, 18.8, 2120, 121, 60, 'high', '1袋121g', ['老坛酸菜', '泡面']),
  snack('bp-meal-uni-tangdaren', '统一 汤达人日式豚骨拉面（干）', '统一', '中国', 428, 9.6, 55.2, 18.6, 1780, 125, 65, 'high', '1袋125g', ['汤达人', '豚骨拉面']),
  snack('bp-meal-baixiang-chicken', '白象 汤好喝老母鸡汤面（干）', '白象', '中国', 445, 8.5, 60.5, 20.2, 1650, 111, 65, 'high', '1袋111g', ['白象', '老母鸡汤面']),
  meal('bp-meal-hhl-luosifen', '好欢螺 经典原味螺蛳粉（煮熟含汤料）', '好欢螺', '中国', '主食', ['lunch', 'dinner', 'late_night'], 154, 3.8, 23.2, 5.0, 620, 500, 350, 'high', '煮熟1碗约500g', ['螺蛳粉']),
  meal('bp-meal-lzq-luosifen', '李子柒 柳州螺蛳粉（煮熟含汤料）', '李子柒', '中国', '主食', ['lunch', 'dinner', 'late_night'], 148, 3.6, 22.8, 4.6, 590, 480, 350, 'high', '煮熟1碗约480g', ['螺蛳粉']),
  meal('bp-meal-hdl-hotpot', '海底捞 番茄牛腩自热小火锅（整份）', '海底捞', '中国', '汤羹', ['lunch', 'dinner'], 128, 4.8, 18.5, 3.8, 690, 400, 320, 'medium', '1盒约400g内容物', ['自热火锅', '番茄牛腩']),
  meal('bp-meal-ramen-talk', '拉面说 招牌豚骨叉烧拉面（干料）', '拉面说', '中国', '主食', ['lunch', 'dinner'], 348, 12.2, 46.5, 12.4, 1460, 141, 110, 'medium', '1盒141g', ['豚骨叉烧面']),
  meal('bp-meal-wanchai-corn', '湾仔码头 玉米蔬菜猪肉水饺（煮熟）', '湾仔码头', '中国', '主食', ['breakfast', 'lunch', 'dinner'], 206, 7.6, 26.8, 7.6, 380, 200, 170, 'medium', '10只约200g', ['水饺', '玉米猪肉饺']),
  meal('bp-meal-sinian-sanxian', '思念 金牌虾三鲜水饺（煮熟）', '思念', '中国', '主食', ['breakfast', 'lunch', 'dinner'], 198, 8.2, 26.2, 6.8, 390, 200, 170, 'medium', '10只约200g', ['思念水饺', '三鲜水饺']),
  meal('bp-meal-anjoy-meatball', '安井 撒尿肉丸（煮熟）', '安井', '中国', '肉禽', ['lunch', 'dinner'], 196, 11.4, 14.5, 10.2, 680, 100, 80, 'low', '5颗约100g', ['撒尿牛丸', '火锅丸子']),
  meal('bp-meal-quaker-oats', '桂格 即食纯燕麦片（干）', '桂格', '美国', '主食', ['breakfast', 'late_night'], 376, 11.0, 61.5, 9.0, 12, 40, 40, 'low', '1份40g', ['quaker', '桂格燕麦']),
  meal('bp-meal-wbb-granola', '王饱饱 水果坚果烤燕麦', '王饱饱', '中国', '主食', ['breakfast', 'late_night'], 416, 10.6, 62.8, 12.4, 118, 40, 35, 'medium', '1份40g', ['烤燕麦', '麦片']),
  meal('bp-meal-keep-chicken', 'Keep 即食低脂鸡胸肉（原味/黑椒）', 'Keep', '中国', '肉禽', ['breakfast', 'lunch', 'dinner', 'late_night'], 116, 24.8, 1.2, 1.4, 380, 100, 120, 'low', '1袋100g', ['即食鸡胸肉', '代餐鸡胸']),
  meal('bp-meal-boohee-sausage', '薄荷健康 低脂鸡胸肉肠', '薄荷健康', '中国', '肉禽', ['breakfast', 'lunch', 'dinner', 'late_night'], 128, 21.5, 4.5, 2.6, 460, 60, 60, 'low', '2根60g', ['鸡胸肉肠', '薄荷']),
];
