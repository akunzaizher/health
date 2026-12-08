import type {
  FoodCategory,
  FoodItem,
  FoodLibraryCategory,
  GlycemicLevel,
  MealType,
} from '../types/health';

function makeItem(
  id: string,
  name: string,
  brand: string | undefined,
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
    aliases: brand ? [brand, ...aliases] : aliases,
  };
}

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
  makeItem(id, name, brand, origin, '饮品', '乳品饮品', mealScopes, isSnack, kcal, p, c, f, na, defG, healthyG, gi, hint, aliases);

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
  makeItem(id, name, brand, origin, '饮品', '乳品饮品', mealScopes, false, kcal, p, c, f, na, defG, healthyG, gi, hint, aliases);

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
  makeItem(id, name, brand, origin, '包装零食', libCat, ['snack'], true, kcal, p, c, f, na, defG, healthyG, gi, hint, aliases);

const meal = (
  id: string,
  name: string,
  brand: string | undefined,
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
  makeItem(id, name, brand, origin, role, libCat, scopes, false, kcal, p, c, f, na, defG, healthyG, gi, hint, aliases);

/**
 * 第二批官方扩充库：
 * 1. 全局拆分原跨品牌混合条目为独立品牌单品（伊藤园、太平、麦维他、趣多多、白色恋人、M&M's、奇多、黄飞红、哈瑞宝、喜之郎、魔爪、if、佳得乐、王老吉、青岛啤酒、百威、喜力、RIO）
 * 2. 新增 14 家实体餐饮/烘焙/茶饮/咖啡/便利店门店（鲍师傅、好利来、米村拌饭、杨国福、太二、沪上阿姨、书亦烧仙草、CoCo都可、Tims、Peet's、茉莉奶白、全家、罗森、7-11）
 * 3. 新增 12 大高频乳品/饮品/轻食/零食品牌（认养一头牛、君乐宝、娃哈哈、果子熟了、茶小开、可漾、暴肌独角兽、鲨鱼菲特、田园主义、百草味、来伊份、好想你）
 * 4. 扩充日常家常菜肴、主食与肉蛋蔬果基础库
 */
export const BRAND_PRODUCTS_WAVE2: FoodItem[] = [
  // ================ 一、拆分独立归属品牌单品（官方营养成分表基准） ================
  // 伊藤园 ITO EN
  drink('bp3-drk-itoen-green', '伊藤园 无糖绿茶（原味）', '伊藤园', '日本', 0, 0, 0, 0, 10, 500, 500, 'low', '1瓶500ml', ['ito en', '无糖绿茶']),
  drink('bp3-drk-itoen-strong', '伊藤园 浓味无糖绿茶', '伊藤园', '日本', 0, 0, 0, 0, 10, 500, 500, 'low', '1瓶500ml', ['ito en', '浓味绿茶']),
  drink('bp3-drk-itoen-jasmine', '伊藤园 无糖茉莉花茶', '伊藤园', '日本', 0, 0, 0, 0, 8, 500, 500, 'low', '1瓶500ml', ['ito en', '茉莉花茶']),

  // 太平梳打
  snack('bp3-snk-tp-scallion', '太平 梳打饼干（香葱味）', '太平', '中国', 481, 8.8, 66.8, 19.6, 560, 25, 25, 'medium', '1小包约25g', ['太平梳打', '苏打饼干']),
  snack('bp3-snk-tp-sesame', '太平 梳打饼干（芝麻味）', '太平', '中国', 484, 9.2, 65.4, 20.2, 540, 25, 25, 'medium', '1小包约25g', ['太平梳打', '芝麻苏打']),
  snack('bp3-snk-tp-cheese', '太平 梳打饼干（奶盐味）', '太平', '中国', 486, 8.6, 66.2, 20.4, 580, 25, 25, 'medium', '1小包约25g', ['太平梳打', '奶盐苏打']),

  // 麦维他 McVitie's
  snack('bp3-snk-mcv-orig', '麦维他 原味全麦消化饼干', '麦维他', '英国', 486, 7.2, 62.8, 21.6, 480, 30, 25, 'medium', '2片约30g', ['mcvities', '消化饼']),
  snack('bp3-snk-mcv-dark', '麦维他 黑巧克力全麦消化饼', '麦维他', '英国', 494, 6.8, 60.4, 24.0, 390, 33, 25, 'medium', '2片约33g', ['mcvities', '黑巧消化饼']),
  snack('bp3-snk-mcv-light', '麦维他 轻怡低脂全麦消化饼', '麦维他', '英国', 452, 7.6, 67.5, 16.0, 460, 30, 25, 'medium', '2片约30g', ['mcvities', '低脂消化饼']),

  // 趣多多 Chips Ahoy!
  snack('bp3-snk-ca-classic', '趣多多 香脆巧克力味曲奇', '趣多多', '美国', 509, 5.8, 64.5, 25.2, 360, 28, 20, 'high', '3片约28g', ['chips ahoy', '曲奇饼干']),
  snack('bp3-snk-ca-soft', '趣多多 软式巧克力味曲奇', '趣多多', '美国', 445, 5.2, 66.0, 17.8, 340, 30, 25, 'high', '2片约30g', ['chips ahoy', '软曲奇']),
  snack('bp3-snk-ca-raisin', '趣多多 红提燕麦香脆曲奇', '趣多多', '美国', 498, 6.0, 65.8, 23.4, 350, 28, 20, 'high', '3片约28g', ['chips ahoy', '燕麦曲奇']),

  // 白色恋人 Shiroi Koibito
  snack('bp3-snk-sk-white', '白色恋人 白巧克力夹心饼干', '白色恋人', '日本', 558, 6.0, 55.6, 34.8, 160, 23, 20, 'high', '2片约23g', ['shiroi koibito', '北海道饼干']),
  snack('bp3-snk-sk-black', '白色恋人 黑巧克力夹心饼干', '白色恋人', '日本', 552, 6.4, 54.8, 34.0, 150, 23, 20, 'high', '2片约23g', ['shiroi koibito', '黑巧夹心']),

  // M&M's
  snack('bp3-snk-mms-peanut', "M&M's 花生牛奶巧克力豆", "M&M's", '美国', 512, 9.8, 59.8, 25.6, 55, 30, 25, 'high', '1小袋约30g', ['mm豆', '花生巧克力豆']),
  snack('bp3-snk-mms-milk', "M&M's 牛奶巧克力豆", "M&M's", '美国', 486, 4.8, 70.6, 20.4, 65, 30, 25, 'high', '1小袋约30g', ['mm豆', '牛奶巧克力豆']),
  snack('bp3-snk-mms-crispy', "M&M's 脆心牛奶巧克力豆", "M&M's", '美国', 492, 5.2, 68.4, 21.8, 120, 30, 25, 'high', '1小袋约30g', ['mm豆', '脆心豆']),

  // 奇多 Cheetos
  snack('bp3-snk-cheetos-steak', '奇多 日式牛排味玉米棒', '奇多', '美国', 488, 6.4, 61.5, 24.0, 690, 39, 25, 'high', '1小袋39g', ['cheetos', '日式牛排']),
  snack('bp3-snk-cheetos-turkey', '奇多 美式火鸡味玉米棒', '奇多', '美国', 490, 6.5, 60.8, 24.5, 720, 39, 25, 'high', '1小袋39g', ['cheetos', '美式火鸡']),
  snack('bp3-snk-cheetos-cheese', '奇多 浓香芝士味玉米棒', '奇多', '美国', 506, 6.8, 58.2, 27.2, 740, 39, 25, 'high', '1小袋39g', ['cheetos', '芝士玉米棒']),

  // 黄飞红
  snack('bp3-snk-hfh-spicy', '黄飞红 经典麻辣花生', '黄飞红', '中国', 612, 24.5, 15.6, 50.2, 720, 25, 20, 'low', '约25g花生仁', ['黄飞鸿', '麻辣花生']),
  snack('bp3-snk-hfh-chili', '黄飞红 香脆椒花生', '黄飞红', '中国', 588, 22.0, 19.4, 46.8, 680, 25, 20, 'low', '约25g', ['香脆椒']),
  snack('bp3-snk-hfh-five', '黄飞红 五香花生', '黄飞红', '中国', 596, 25.0, 16.2, 48.0, 640, 25, 20, 'low', '约25g', ['五香花生']),

  // 哈瑞宝 Haribo
  snack('bp3-snk-haribo-gold', '哈瑞宝 经典金熊果汁软糖', '哈瑞宝', '德国', 349, 6.9, 77.4, 0.5, 45, 25, 20, 'high', '约10颗25g', ['haribo', '金熊软糖']),
  snack('bp3-snk-haribo-cola', '哈瑞宝 快乐可乐味软糖', '哈瑞宝', '德国', 343, 6.9, 77.0, 0.5, 40, 25, 20, 'high', '约25g', ['haribo', '可乐软糖']),
  snack('bp3-snk-haribo-peach', '哈瑞宝 蜜桃味软糖', '哈瑞宝', '德国', 348, 4.5, 81.2, 0.2, 35, 25, 20, 'high', '约25g', ['haribo', '蜜桃软糖']),

  // 喜之郎
  snack('bp3-snk-xzl-fruit', '喜之郎 什锦果肉果冻', '喜之郎', '中国', 64, 0.2, 15.6, 0.0, 42, 120, 100, 'high', '1杯120g', ['果肉果冻', '果冻']),
  snack('bp3-snk-xzl-konjac', '喜之郎 蒟蒻果冻（白桃/葡萄）', '喜之郎', '中国', 86, 0.0, 21.0, 0.0, 48, 60, 60, 'medium', '3颗约60g', ['蒟蒻果冻']),
  snack('bp3-snk-xzl-seaweed', '喜之郎 美好时光原味海苔', '喜之郎', '中国', 338, 31.5, 42.0, 4.8, 1340, 9, 9, 'low', '1包9g', ['美好时光海苔', '海苔']),

  // 魔爪 Monster
  drink('bp3-drk-monster-white', '魔爪 无糖白罐能量饮料（超越）', '魔爪', '美国', 3, 0, 0.6, 0, 78, 330, 330, 'low', '1罐330ml', ['monster', '白魔爪']),
  drink('bp3-drk-monster-green', '魔爪 经典绿罐能量饮料', '魔爪', '美国', 46, 0, 11.2, 0, 76, 330, 250, 'high', '1罐330ml', ['monster', '绿魔爪']),
  drink('bp3-drk-monster-mango', '魔爪 芒果狂欢能量饮料', '魔爪', '美国', 48, 0, 11.8, 0, 46, 330, 250, 'high', '1罐330ml', ['monster', '芒果魔爪']),

  // if 椰子水
  drink('bp3-drk-if-coco', 'if 100%泰国纯椰子水', 'if', '泰国', 20, 0.0, 4.8, 0.0, 32, 350, 350, 'low', '1瓶350ml', ['if椰子水', '椰子水']),
  drink('bp3-drk-if-namhom', 'if 溢福香水椰子水', 'if', '泰国', 22, 0.0, 5.2, 0.0, 34, 350, 350, 'low', '1瓶350ml', ['香水椰', '椰子水']),

  // 佳得乐 Gatorade
  drink('bp3-drk-gat-blue', '佳得乐 蓝莓味运动饮料', '佳得乐', '美国', 24, 0, 6.0, 0, 45, 600, 350, 'medium', '1瓶600ml', ['gatorade', '运动饮料']),
  drink('bp3-drk-gat-orange', '佳得乐 橙味运动饮料', '佳得乐', '美国', 24, 0, 6.0, 0, 45, 600, 350, 'medium', '1瓶600ml', ['gatorade', '运动饮料']),
  drink('bp3-drk-gat-zero', '佳得乐 0糖轻爽柠檬味', '佳得乐', '美国', 0, 0, 0.0, 0, 44, 600, 500, 'low', '1瓶600ml', ['gatorade', '0糖佳得乐']),

  // 王老吉
  drink('bp3-drk-wlj-red', '王老吉 经典红罐凉茶', '王老吉', '中国', 36, 0, 8.8, 0, 12, 310, 250, 'high', '1罐310ml', ['红罐凉茶', '凉茶']),
  drink('bp3-drk-wlj-zero', '王老吉 无糖凉茶', '王老吉', '中国', 0, 0, 0.0, 0, 10, 310, 310, 'low', '1罐310ml', ['无糖王老吉']),
  drink('bp3-drk-wlj-ciningji', '王老吉 刺柠吉天然高维C饮料', '王老吉', '中国', 34, 0, 8.4, 0, 14, 230, 230, 'medium', '1罐230ml', ['刺柠吉']),

  // 青岛啤酒 / 百威 / 喜力 / RIO
  drink('bp3-drk-qd-1903', '青岛啤酒 经典1903拉格', '青岛啤酒', '中国', 28, 0.4, 6.5, 0, 8, 330, 330, 'medium', '1听330ml', ['tsingtao', '青岛1903', '啤酒']),
  drink('bp3-drk-qd-white', '青岛啤酒 全麦白啤', '青岛啤酒', '中国', 44, 0.5, 4.2, 0, 8, 330, 330, 'medium', '1听330ml', ['tsingtao', '青岛白啤']),
  drink('bp3-drk-qd-zero', '青岛啤酒 0.0%无醇啤酒', '青岛啤酒', '中国', 18, 0.3, 4.1, 0, 6, 330, 330, 'medium', '1听330ml', ['tsingtao', '无醇啤酒']),
  drink('bp3-drk-bud-orig', '百威 经典拉格啤酒', '百威', '美国', 42, 0.4, 3.4, 0, 6, 330, 330, 'medium', '1听330ml', ['budweiser', '百威啤酒']),
  drink('bp3-drk-bud-zero', '百威 0.0%无醇啤酒', '百威', '美国', 16, 0.2, 3.8, 0, 6, 330, 330, 'medium', '1听330ml', ['budweiser', '无醇百威']),
  drink('bp3-drk-heineken-orig', '喜力 经典拉格啤酒', '喜力', '荷兰', 42, 0.4, 3.2, 0, 6, 330, 330, 'medium', '1听330ml', ['heineken', '喜力啤酒']),
  drink('bp3-drk-heineken-00', '喜力 0.0无醇啤酒', '喜力', '荷兰', 21, 0.2, 4.8, 0, 6, 330, 330, 'medium', '1听330ml', ['heineken', '喜力0.0']),
  drink('bp3-drk-rio-peach', 'RIO 微醺白桃味鸡尾酒（3%）', 'RIO', '中国', 52, 0, 8.8, 0, 12, 330, 220, 'high', '1罐330ml', ['微醺白桃', '锐澳']),
  drink('bp3-drk-rio-grape', 'RIO 微醺葡萄味鸡尾酒（3%）', 'RIO', '中国', 54, 0, 9.2, 0, 12, 330, 220, 'high', '1罐330ml', ['微醺葡萄', '锐澳']),
  drink('bp3-drk-rio-lime', 'RIO 清爽青桔味鸡尾酒（5%）', 'RIO', '中国', 48, 0, 4.6, 0, 14, 330, 250, 'medium', '1罐330ml', ['RIO清爽', '锐澳']),

  // 盒马原切薯片补齐
  snack('bp3-snk-hema-chips', '盒马 原切海盐黑松露薯片', '盒马', '中国', 528, 6.6, 53.0, 32.2, 490, 30, 25, 'high', '约30g', ['freshippo', '盒马薯片']),

  // ================ 二、新增 14 家实体餐饮 / 烘焙 / 茶饮 / 咖啡 / 便利店 ================
  // 鲍师傅
  snack('bp3-snk-bsf-seaweed', '鲍师傅 海苔风味酥松小贝', '鲍师傅', '中国', 416, 10.4, 38.6, 24.4, 520, 80, 60, 'high', '1个约80g', ['baoshifu', '肉松小贝', '海苔小贝']),
  snack('bp3-snk-bsf-crab', '鲍师傅 蟹黄风味酥松小贝', '鲍师傅', '中国', 428, 10.8, 37.2, 26.2, 560, 80, 60, 'high', '1个约80g', ['baoshifu', '蟹黄小贝']),
  snack('bp3-snk-bsf-milk', '鲍师傅 奶贝（乳酪夹心）', '鲍师傅', '中国', 368, 7.6, 39.5, 19.8, 280, 75, 60, 'high', '1个约75g', ['baoshifu', '奶贝']),
  snack('bp3-snk-bsf-raisin', '鲍师傅 提子酥', '鲍师傅', '中国', 452, 6.2, 58.4, 21.4, 210, 45, 35, 'high', '2块约45g', ['baoshifu', '提子酥']),

  // 好利来 Holiland
  snack('bp3-snk-hll-orig', '好利来 原味半熟芝士', '好利来', '中国', 316, 7.2, 23.4, 21.6, 185, 36, 36, 'medium', '1枚36g（约114kcal）', ['holiland', '半熟芝士']),
  snack('bp3-snk-hll-matcha', '好利来 宇治抹茶半熟芝士', '好利来', '中国', 306, 7.4, 22.6, 20.6, 178, 36, 36, 'medium', '1枚36g（约110kcal）', ['holiland', '抹茶半熟芝士']),
  snack('bp3-snk-hll-oreo', '好利来 奥巧半熟芝士', '好利来', '中国', 372, 6.8, 29.8, 24.8, 220, 38, 38, 'high', '1枚38g', ['holiland', '奥巧半熟芝士']),
  snack('bp3-snk-hll-honey', '好利来 蜂蜜蛋糕', '好利来', '中国', 328, 7.4, 54.5, 8.8, 195, 65, 55, 'high', '1块约65g', ['holiland', '蜂蜜蛋糕']),

  // 米村拌饭
  meal('bp3-meal-mc-beef', '米村拌饭 招牌烤牛肉石锅拌饭', '米村拌饭', '中国', '快餐外食', '快餐速食', ['lunch', 'dinner'], 160, 7.4, 22.8, 4.2, 410, 450, 350, 'medium', '1份约450g（约720kcal）', ['micun', '石锅拌饭']),
  meal('bp3-meal-mc-tuna', '米村拌饭 金枪鱼拌饭', '米村拌饭', '中国', '快餐外食', '快餐速食', ['lunch', 'dinner'], 148, 7.8, 21.4, 3.4, 380, 420, 350, 'medium', '1份约420g', ['micun', '金枪鱼拌饭']),
  meal('bp3-meal-mc-angus', '米村拌饭 安格斯肥牛石锅拌饭', '米村拌饭', '中国', '快餐外食', '快餐速食', ['lunch', 'dinner'], 166, 7.2, 22.0, 5.4, 430, 450, 340, 'medium', '1份约450g', ['micun', '肥牛拌饭']),
  meal('bp3-meal-mc-squid', '米村拌饭 香辣鱿鱼铁板拌饭', '米村拌饭', '中国', '快餐外食', '快餐速食', ['lunch', 'dinner'], 152, 8.2, 21.8, 3.6, 460, 430, 340, 'medium', '1份约430g', ['micun', '鱿鱼拌饭']),

  // 杨国福麻辣烫
  meal('bp3-meal-ygf-bone', '杨国福 经典牛骨汤麻辣烫（荤素均衡）', '杨国福', '中国', '快餐外食', '快餐速食', ['lunch', 'dinner', 'late_night'], 102, 6.2, 9.8, 4.2, 560, 550, 450, 'low', '1碗约550g', ['yangguofu', '牛骨麻辣烫']),
  meal('bp3-meal-ygf-tomato', '杨国福 浓香番茄汤麻辣烫（荤素均衡）', '杨国福', '中国', '快餐外食', '快餐速食', ['lunch', 'dinner', 'late_night'], 96, 5.8, 10.4, 3.4, 520, 550, 450, 'low', '1碗约550g', ['yangguofu', '番茄麻辣烫']),
  meal('bp3-meal-ygf-dry', '杨国福 麻酱麻辣拌（荤素均衡）', '杨国福', '中国', '快餐外食', '快餐速食', ['lunch', 'dinner'], 156, 7.4, 14.5, 7.8, 620, 420, 340, 'medium', '1份约420g', ['yangguofu', '麻辣拌']),

  // 太二酸菜鱼
  meal('bp3-meal-te-fish', '太二 老坛子酸菜鱼（鱼肉配菜·不喝汤）', '太二', '中国', '蛋白质', '快餐速食', ['lunch', 'dinner'], 108, 14.2, 3.6, 4.2, 680, 300, 260, 'low', '单人份鱼菜约300g', ['taier', '酸菜鱼']),
  meal('bp3-meal-te-ciba', '太二 蛋酥软糍粑', '太二', '中国', '主食', '快餐速食', ['lunch', 'dinner'], 318, 4.6, 48.2, 11.8, 95, 100, 70, 'high', '2条约100g', ['taier', '软糍粑']),
  snack('bp3-snk-te-bingfen', '太二 红糖冰粉', '太二', '中国', 62, 0.4, 15.0, 0.2, 12, 220, 180, 'medium', '1碗约220g', ['taier', '红糖冰粉']),

  // 沪上阿姨
  drink('bp3-tea-hsa-rice', '沪上阿姨 血糯米奶茶（少糖）', '沪上阿姨', '中国', 78, 1.4, 14.2, 1.8, 34, 500, 250, 'high', '1杯500ml', ['血糯米奶茶']),
  drink('bp3-tea-hsa-taro', '沪上阿姨 厚芋泥波波奶茶（少糖）', '沪上阿姨', '中国', 86, 1.6, 15.4, 2.1, 38, 500, 220, 'high', '1杯500ml', ['芋泥波波']),
  drink('bp3-tea-hsa-kale', '沪上阿姨 羽衣甘蓝纤体瓶（不另加糖）', '沪上阿姨', '中国', 28, 0.6, 6.4, 0.1, 14, 500, 450, 'low', '1瓶500ml', ['羽衣甘蓝', '纤体瓶']),
  drink('bp3-tea-hsa-lemon', '沪上阿姨 手捣鲜柠茶（少糖）', '沪上阿姨', '中国', 30, 0.1, 7.4, 0.0, 10, 550, 350, 'medium', '1杯550ml', ['鲜柠茶']),

  // 书亦烧仙草
  drink('bp3-tea-sy-classic', '书亦烧仙草 招牌烧仙草（少糖）', '书亦烧仙草', '中国', 76, 1.5, 13.8, 1.8, 34, 500, 250, 'high', '1杯500ml', ['烧仙草']),
  drink('bp3-tea-sy-mango', '书亦烧仙草 杨枝甘露烧仙草（少糖）', '书亦烧仙草', '中国', 68, 1.0, 13.2, 1.4, 26, 500, 260, 'high', '1杯500ml', ['杨枝甘露']),
  drink('bp3-tea-sy-white', '书亦烧仙草 白月光轻乳茶（不另加糖）', '书亦烧仙草', '中国', 32, 1.0, 3.8, 1.4, 24, 480, 380, 'low', '1杯480ml', ['白月光', '轻乳茶']),

  // CoCo都可
  drink('bp3-tea-coco-boba', 'CoCo都可 招牌珍珠奶茶（半糖）', 'CoCo都可', '中国', 88, 1.0, 15.6, 2.4, 38, 500, 200, 'high', '中杯500ml', ['coco', '珍珠奶茶']),
  drink('bp3-tea-coco-3bros', 'CoCo都可 奶茶三兄弟（半糖）', 'CoCo都可', '中国', 94, 1.4, 16.2, 2.6, 44, 500, 200, 'high', '中杯500ml', ['coco', '奶茶三兄弟']),
  drink('bp3-tea-coco-passion', 'CoCo都可 百香双响炮（半糖）', 'CoCo都可', '中国', 64, 0.4, 15.2, 0.2, 18, 500, 250, 'high', '中杯500ml', ['coco', '百香双响炮']),
  drink('bp3-tea-coco-grapefruit', 'CoCo都可 鲜葡萄柚果粒茶（微糖）', 'CoCo都可', '中国', 32, 0.3, 7.6, 0.0, 12, 500, 350, 'medium', '中杯500ml', ['coco', '葡萄柚果粒茶']),

  // Tims 天好咖啡
  meal('bp3-meal-tims-bagel', 'Tims 原味经典贝果（纯胚）', 'Tims', '加拿大', '主食', '快餐速食', ['breakfast', 'lunch'], 268, 9.6, 53.5, 1.6, 420, 100, 95, 'high', '1个约100g', ['tim hortons', '原味贝果']),
  meal('bp3-meal-tims-beef', 'Tims 黑松露牛肉贝果堡', 'Tims', '加拿大', '快餐外食', '快餐速食', ['breakfast', 'lunch', 'dinner'], 232, 12.8, 31.0, 6.4, 490, 195, 180, 'medium', '1个约195g', ['tim hortons', '牛肉贝果堡']),
  meal('bp3-meal-tims-egg', 'Tims 微笑厚蛋培根贝果堡', 'Tims', '加拿大', '快餐外食', '快餐速食', ['breakfast', 'lunch'], 246, 11.4, 29.8, 8.8, 520, 185, 175, 'medium', '1个约185g', ['tim hortons', '培根蛋贝果']),
  drink('bp3-tea-tims-latte', 'Tims 鲜萃拿铁（大杯·无糖）', 'Tims', '加拿大', 42, 2.2, 3.6, 2.0, 40, 420, 350, 'low', '大杯420ml', ['tim hortons', '鲜萃拿铁']),

  // Peet's 皮爷咖啡 & 茉莉奶白
  drink('bp3-tea-peets-flatwhite', "Peet's 澳洲小白咖啡（无糖）", "Peet's", '美国', 52, 2.8, 4.2, 2.6, 44, 300, 300, 'low', '1杯300ml', ['皮爷咖啡', '澳白']),
  drink('bp3-tea-peets-latte', "Peet's 经典大杯拿铁（全脂无糖）", "Peet's", '美国', 44, 2.4, 3.8, 2.1, 42, 420, 350, 'low', '大杯420ml', ['皮爷咖啡', '皮爷拿铁']),
  drink('bp3-tea-peets-coldbrew', "Peet's 招牌冷萃黑咖啡（无糖）", "Peet's", '美国', 3, 0.2, 0.4, 0.0, 6, 380, 380, 'low', '1杯380ml', ['皮爷咖啡', '冷萃'], ['breakfast', 'lunch', 'snack'], false),
  drink('bp3-tea-mlnb-orig', '茉莉奶白 招牌茉莉奶白（不另加糖）', '茉莉奶白', '中国', 32, 1.0, 3.8, 1.4, 24, 470, 380, 'low', '1杯470ml', ['茉莉奶白', '轻乳茶']),
  drink('bp3-tea-mlnb-zhizi', '茉莉奶白 栀子奶白（不另加糖）', '茉莉奶白', '中国', 33, 1.0, 4.0, 1.4, 24, 470, 380, 'low', '1杯470ml', ['栀子奶白']),
  drink('bp3-tea-mlnb-bailan', '茉莉奶白 白兰金萱（不另加糖）', '茉莉奶白', '中国', 31, 0.9, 3.7, 1.3, 22, 470, 380, 'low', '1杯470ml', ['白兰金萱']),

  // 全家 FamilyMart / 罗森 Lawson / 7-11
  meal('bp3-meal-fm-tuna', '全家 金枪鱼蛋黄酱金饭团', '全家', '日本', '主食', '快餐速食', ['breakfast', 'lunch', 'late_night'], 176, 5.2, 32.0, 2.8, 410, 115, 110, 'high', '1个约115g', ['familymart', '金饭团']),
  meal('bp3-meal-fm-chicken', '全家 照烧鸡腿金饭团', '全家', '日本', '主食', '快餐速食', ['breakfast', 'lunch', 'late_night'], 182, 6.0, 32.4, 3.0, 440, 115, 110, 'high', '1个约115g', ['familymart', '鸡腿饭团']),
  meal('bp3-meal-fm-club', '全家 招牌总汇三明治', '全家', '日本', '主食', '快餐速食', ['breakfast', 'lunch'], 228, 10.2, 23.6, 10.2, 460, 140, 140, 'medium', '1盒约140g', ['familymart', '总汇三明治']),
  meal('bp3-meal-fm-beef', '全家 招牌黑椒牛柳便当', '全家', '日本', '快餐外食', '快餐速食', ['lunch', 'dinner'], 162, 7.6, 21.8, 4.8, 480, 420, 350, 'medium', '1盒约420g', ['familymart', '便利店便当']),
  snack('bp3-snk-lawson-cake', '罗森 冰皮月亮蛋糕（原味）', '罗森', '日本', 286, 4.6, 36.2, 13.6, 145, 75, 60, 'high', '1个75g', ['lawson', '冰皮月亮蛋糕']),
  meal('bp3-meal-lawson-onigiri', '罗森 奥尔良烤鸡饭团', '罗森', '日本', '主食', '快餐速食', ['breakfast', 'lunch', 'late_night'], 178, 5.8, 31.8, 2.9, 430, 115, 110, 'high', '1个约115g', ['lawson', '罗森饭团']),
  meal('bp3-meal-lawson-sandwich', '罗森 照烧鸡排滑蛋三明治', '罗森', '日本', '主食', '快餐速食', ['breakfast', 'lunch'], 236, 10.8, 24.2, 10.6, 470, 135, 135, 'medium', '1盒约135g', ['lawson', '罗森三明治']),
  meal('bp3-meal-711-sandwich', '7-11 招牌火腿鸡蛋三明治', '7-11', '日本', '主食', '快餐速食', ['breakfast', 'lunch'], 232, 9.8, 24.0, 10.4, 480, 130, 130, 'medium', '1盒约130g', ['7-eleven', '711三明治']),
  meal('bp3-meal-711-oden', '7-11 好炖关东煮（萝卜/蛋/魔芋/丸子）', '7-11', '日本', '快餐外食', '快餐速食', ['breakfast', 'lunch', 'dinner', 'late_night'], 68, 5.2, 6.0, 2.4, 460, 300, 300, 'low', '1杯约300g', ['7-eleven', '好炖']),
  meal('bp3-meal-711-noodle', '7-11 港式咖喱鱼蛋车仔面', '7-11', '日本', '主食', '快餐速食', ['lunch', 'dinner', 'late_night'], 146, 5.8, 20.6, 4.2, 590, 360, 300, 'medium', '1碗约360g', ['7-eleven', '车仔面']),

  // ================ 三、新增 12 大高频乳品 / 饮品 / 轻食 / 零食品牌 ================
  // 认养一头牛
  dairy('bp3-drk-ryytn-pure', '认养一头牛 经典纯牛奶（3.3g蛋白）', '认养一头牛', '中国', 65, 3.3, 4.8, 3.6, 56, 250, 250, 'low', '1盒250ml', ['认养纯牛奶']),
  dairy('bp3-drk-ryytn-a2', '认养一头牛 A2 β-酪蛋白纯牛奶', '认养一头牛', '中国', 69, 3.6, 5.0, 3.8, 54, 250, 250, 'low', '1盒250ml', ['A2牛奶']),
  dairy('bp3-drk-ryytn-jersey', '认养一头牛 4.0娟姗纯牛奶', '认养一头牛', '中国', 82, 4.0, 5.2, 4.8, 58, 200, 200, 'low', '1盒200ml', ['娟姗牛奶']),
  dairy('bp3-drk-ryytn-yogurt', '认养一头牛 法式风味常温酸奶', '认养一头牛', '中国', 90, 3.1, 12.2, 3.2, 58, 230, 200, 'medium', '1盒230g', ['法式酸奶']),

  // 君乐宝 Junlebao
  dairy('bp3-drk-jlb-jianchun', '君乐宝 简醇0蔗糖原味酸奶', '君乐宝', '中国', 69, 3.2, 5.9, 3.4, 52, 180, 180, 'low', '1瓶180g', ['junlebao', '简醇', '0蔗糖酸奶']),
  dairy('bp3-drk-jlb-bag', '君乐宝 简醇0蔗糖袋装酸奶', '君乐宝', '中国', 68, 3.1, 5.8, 3.3, 50, 150, 150, 'low', '1袋150g', ['junlebao', '简醇袋装']),
  dairy('bp3-drk-jlb-fresh', '君乐宝 悦鲜活鲜牛奶', '君乐宝', '中国', 70, 3.6, 4.8, 4.0, 54, 260, 250, 'low', '1瓶260ml', ['junlebao', '悦鲜活']),
  dairy('bp3-drk-jlb-pure', '君乐宝 纯享无添加蔗糖酸奶', '君乐宝', '中国', 72, 3.4, 6.0, 3.6, 50, 100, 100, 'low', '1杯100g', ['junlebao', '纯享']),

  // 娃哈哈 Wahaha
  drink('bp3-drk-whh-ad', '娃哈哈 AD钙奶', '娃哈哈', '中国', 38, 1.0, 7.2, 0.6, 26, 220, 150, 'high', '1瓶220g', ['wahaha', 'AD钙奶']),
  drink('bp3-drk-whh-yykx', '娃哈哈 营养快线（原味）', '娃哈哈', '中国', 48, 1.0, 9.6, 0.7, 34, 500, 250, 'high', '1瓶500ml', ['wahaha', '营养快线']),
  drink('bp3-drk-whh-kvass', '娃哈哈 格瓦斯麦芽汁发酵饮', '娃哈哈', '中国', 28, 0.1, 6.8, 0.0, 12, 330, 250, 'medium', '1瓶330ml', ['wahaha', '格瓦斯']),

  // 果子熟了 / 茶小开 / 可漾
  drink('bp3-drk-gzsl-oolong', '果子熟了 无糖金桂乌龙茶', '果子熟了', '中国', 0, 0, 0, 0, 10, 500, 500, 'low', '1瓶500ml', ['金桂乌龙', '无糖茶']),
  drink('bp3-drk-gzsl-jasmine', '果子熟了 无糖栀子乌龙茶', '果子熟了', '中国', 0, 0, 0, 0, 10, 500, 500, 'low', '1瓶500ml', ['栀子乌龙', '无糖茶']),
  drink('bp3-drk-gzsl-lemon', '果子熟了 多多柠檬茶', '果子熟了', '中国', 34, 0, 8.4, 0, 16, 500, 250, 'high', '1瓶500ml', ['多多柠檬茶']),
  drink('bp3-drk-cxk-puer', '茶小开 无糖金桂普洱', '茶小开', '中国', 0, 0, 0, 0, 8, 500, 500, 'low', '1瓶500ml', ['无糖茶']),
  drink('bp3-drk-cxk-peach', '茶小开 无糖蜜桃乌龙茶', '茶小开', '中国', 0, 0, 0, 0, 8, 500, 500, 'low', '1瓶500ml', ['蜜桃乌龙']),
  drink('bp3-drk-ky-redbean', '可漾 0糖红豆薏米水', '可漾', '中国', 0, 0, 0, 0, 14, 500, 500, 'low', '1瓶500ml', ['红豆薏米水']),
  drink('bp3-drk-ky-mung', '可漾 0糖绿豆水', '可漾', '中国', 0, 0, 0, 0, 12, 500, 500, 'low', '1瓶500ml', ['绿豆水']),

  // 暴肌独角兽 / 鲨鱼菲特 / 田园主义
  meal('bp3-meal-bjdjs-chicken', '暴肌独角兽 即食低脂鸡胸肉（原味/黑椒）', '暴肌独角兽', '中国', '蛋白质', '快餐速食', ['breakfast', 'lunch', 'dinner', 'late_night'], 118, 24.2, 2.0, 1.5, 410, 100, 120, 'low', '1袋100g', ['即食鸡胸肉']),
  meal('bp3-meal-bjdjs-ball', '暴肌独角兽 轻食鸡肉丸', '暴肌独角兽', '中国', '蛋白质', '快餐速食', ['breakfast', 'lunch', 'dinner', 'late_night'], 140, 21.3, 7.6, 2.5, 480, 100, 100, 'low', '约10颗100g', ['鸡肉丸']),
  meal('bp3-meal-bjdjs-soba', '暴肌独角兽 0脂魔芋荞麦面（干面）', '暴肌独角兽', '中国', '主食', '主食菜肴', ['lunch', 'dinner'], 336, 11.8, 69.0, 0.9, 210, 60, 60, 'low', '1饼60g', ['荞麦面']),
  meal('bp3-meal-syft-orig', '鲨鱼菲特 原味即食鸡胸肉', '鲨鱼菲特', '中国', '蛋白质', '快餐速食', ['breakfast', 'lunch', 'dinner', 'late_night'], 121, 25.5, 1.2, 1.4, 390, 100, 120, 'low', '1袋100g', ['即食鸡胸肉']),
  meal('bp3-meal-syft-orleans', '鲨鱼菲特 奥尔良即食鸡胸肉', '鲨鱼菲特', '中国', '蛋白质', '快餐速食', ['breakfast', 'lunch', 'dinner', 'late_night'], 126, 24.4, 3.0, 1.6, 440, 100, 120, 'low', '1袋100g', ['奥尔良鸡胸']),
  meal('bp3-meal-syft-sausage', '鲨鱼菲特 低脂鸡胸肉肠', '鲨鱼菲特', '中国', '蛋白质', '快餐速食', ['breakfast', 'lunch', 'dinner', 'late_night'], 112, 20.8, 3.6, 1.5, 460, 60, 60, 'low', '2根60g', ['鸡胸肉肠']),
  meal('bp3-meal-tyzy-bread', '田园主义 低脂全麦欧包（原味）', '田园主义', '中国', '主食', '主食菜肴', ['breakfast', 'lunch'], 246, 12.2, 44.5, 1.2, 280, 80, 75, 'low', '1个80g', ['全麦欧包']),
  meal('bp3-meal-tyzy-toast', '田园主义 全麦切片吐司', '田园主义', '中国', '主食', '主食菜肴', ['breakfast', 'lunch'], 248, 11.4, 45.2, 1.8, 310, 70, 70, 'low', '2片70g', ['全麦吐司']),

  // 百草味 / 来伊份 / 好想你
  snack('bp3-snk-bcw-daily', '百草味 每日坚果（原味混合）', '百草味', '中国', 554, 14.6, 31.2, 40.8, 35, 25, 25, 'low', '1小袋25g', ['beandcheery', '每日坚果']),
  snack('bp3-snk-bcw-macadamia', '百草味 奶油味夏威夷果仁', '百草味', '中国', 712, 8.2, 14.0, 74.4, 185, 20, 15, 'low', '约20g果仁', ['beandcheery', '夏威夷果']),
  snack('bp3-snk-bcw-datewalnut', '百草味 抱抱果（红枣夹核桃）', '百草味', '中国', 422, 7.6, 54.0, 19.6, 18, 30, 25, 'medium', '2颗约30g', ['beandcheery', '抱抱果']),
  snack('bp3-snk-lyf-pork', '来伊份 香脆猪肉脯', '来伊份', '中国', 372, 30.0, 38.5, 8.2, 1420, 30, 25, 'medium', '约30g', ['laiyifen', '猪肉脯']),
  snack('bp3-snk-lyf-mango', '来伊份 芒太后芒果干', '来伊份', '中国', 336, 1.8, 80.2, 0.5, 95, 30, 25, 'high', '约30g', ['laiyifen', '芒果干']),
  snack('bp3-snk-lyf-walnut', '来伊份 手剥小核桃仁', '来伊份', '中国', 658, 15.8, 12.6, 63.8, 220, 20, 20, 'low', '约20g', ['laiyifen', '小核桃']),
  snack('bp3-snk-hxn-jujube', '好想你 免洗锁鲜红枣', '好想你', '中国', 282, 3.2, 66.8, 0.4, 12, 25, 20, 'medium', '3-4颗约25g', ['红枣']),
  snack('bp3-snk-hxn-walnut', '好想你 枣夹核桃仁', '好想你', '中国', 418, 7.8, 53.2, 19.4, 15, 30, 25, 'medium', '2颗约30g', ['枣夹核桃']),
  meal('bp3-meal-hxn-tremella', '好想你 清菲菲冻干银耳羹（冲泡）', '好想你', '中国', '快餐外食', '主食菜肴', ['breakfast', 'late_night'], 42, 0.6, 9.8, 0.1, 14, 220, 220, 'medium', '1碗冲泡220g', ['清菲菲', '银耳羹']),

  // ================ 四、日常主食菜肴与肉蛋蔬果基础库扩充 ================
  // 主食菜肴（经典家常热菜/汤羹/地方主食）
  makeItem('bp3-dish-sweetribs', '糖醋排骨（可食部）', undefined, '中国', '快餐外食', '主食菜肴', ['lunch', 'dinner'], false, 278, 16.5, 12.8, 17.8, 490, 150, 110, 'medium', '约150g可食肉', ['sweet and sour ribs']),
  makeItem('bp3-dish-eggplant', '红烧茄子', undefined, '中国', '快餐外食', '主食菜肴', ['lunch', 'dinner'], false, 118, 1.8, 8.4, 8.6, 460, 180, 150, 'low', '1份180g', ['braised eggplant']),
  makeItem('bp3-dish-drybeans', '干煸四季豆', undefined, '中国', '快餐外食', '主食菜肴', ['lunch', 'dinner'], false, 114, 3.2, 8.2, 7.6, 420, 180, 160, 'low', '1份180g', ['dry fried green beans']),
  makeItem('bp3-dish-garlicspinach', '蒜蓉空心菜', undefined, '中国', '快餐外食', '主食菜肴', ['lunch', 'dinner'], false, 54, 2.2, 3.8, 3.4, 280, 180, 200, 'low', '1盘180g', ['蒜蓉炒菜']),
  makeItem('bp3-dish-lambscallion', '葱爆羊肉', undefined, '中国', '快餐外食', '主食菜肴', ['lunch', 'dinner'], false, 198, 18.6, 4.2, 11.8, 520, 180, 140, 'low', '1份180g', ['stir fried lamb']),
  makeItem('bp3-dish-tofu-egg', '皮蛋豆腐', undefined, '中国', '快餐外食', '主食菜肴', ['lunch', 'dinner', 'late_night'], false, 88, 7.4, 3.2, 5.0, 390, 200, 200, 'low', '1份200g', ['century egg tofu']),
  makeItem('bp3-dish-smashedcuc', '拍黄瓜（凉拌）', undefined, '中国', '快餐外食', '主食菜肴', ['lunch', 'dinner', 'late_night'], false, 36, 1.0, 3.6, 2.0, 320, 180, 200, 'low', '1盘180g', ['凉拌黄瓜']),
  makeItem('bp3-dish-woodear', '凉拌黑木耳', undefined, '中国', '快餐外食', '主食菜肴', ['lunch', 'dinner', 'late_night'], false, 52, 1.8, 6.2, 2.4, 310, 150, 160, 'low', '1盘150g', ['凉拌木耳']),
  makeItem('bp3-soup-tremella', '银耳莲子羹（微糖）', undefined, '中国', '快餐外食', '主食菜肴', ['breakfast', 'dinner', 'late_night'], false, 48, 0.8, 11.2, 0.1, 10, 250, 220, 'medium', '1碗250g', ['银耳汤']),
  makeItem('bp3-staple-babao', '八宝粥（无糖/低糖杂粮粥）', undefined, '中国', '主食', '主食菜肴', ['breakfast', 'dinner', 'late_night'], false, 68, 2.2, 13.8, 0.5, 12, 280, 250, 'medium', '1碗280g', ['杂粮粥']),
  makeItem('bp3-staple-claypot', '广式腊味煲仔饭', undefined, '中国', '快餐外食', '主食菜肴', ['lunch', 'dinner'], false, 188, 6.8, 24.6, 6.8, 490, 360, 280, 'high', '1煲约360g', ['煲仔饭']),
  makeItem('bp3-staple-duckblood', '南京鸭血粉丝汤', undefined, '中国', '快餐外食', '主食菜肴', ['lunch', 'dinner', 'late_night'], false, 94, 5.4, 12.6, 2.4, 560, 420, 360, 'medium', '1碗约420g', ['鸭血粉丝汤']),
  makeItem('bp3-staple-roujiamo', '陕西腊汁肉夹馍', undefined, '中国', '快餐外食', '快餐速食', ['breakfast', 'lunch', 'dinner'], false, 248, 10.6, 29.5, 9.6, 480, 175, 150, 'high', '1个约175g', ['肉夹馍']),
  makeItem('bp3-staple-guotie', '鲜肉锅贴（煎饺）', undefined, '中国', '主食', '主食菜肴', ['breakfast', 'lunch', 'dinner'], false, 244, 8.2, 28.5, 10.8, 410, 160, 140, 'medium', '6只约160g', ['锅贴', '煎饺']),
  makeItem('bp3-staple-kaolengmian', '东北烤冷面（加蛋肠）', undefined, '中国', '快餐外食', '快餐速食', ['lunch', 'dinner', 'late_night'], false, 196, 6.8, 26.4, 7.0, 580, 260, 200, 'high', '1份约260g', ['烤冷面']),

  // 肉蛋蔬果（更多常见水产/肉禽/水果/轻食蔬菜/菌菇）
  makeItem('bp3-pro-oyster', '清蒸生蚝（可食肉）', undefined, '全球', '蛋白质', '肉蛋蔬果', ['lunch', 'dinner', 'late_night'], false, 72, 9.4, 4.2, 1.8, 240, 120, 120, 'low', '约6只肉120g', ['oyster', '牡蛎']),
  makeItem('bp3-pro-abalone', '清蒸鲍鱼（可食肉）', undefined, '全球', '蛋白质', '肉蛋蔬果', ['lunch', 'dinner'], false, 84, 15.6, 3.8, 0.8, 310, 100, 100, 'low', '约4只肉100g', ['abalone', '鲍鱼']),
  makeItem('bp3-pro-scallop', '蒜蓉扇贝肉（可食部）', undefined, '全球', '蛋白质', '肉蛋蔬果', ['lunch', 'dinner'], false, 88, 16.2, 3.4, 1.2, 280, 120, 120, 'low', '约120g', ['scallop', '扇贝']),
  makeItem('bp3-pro-duckbreast', '香煎鸭胸肉（去皮）', undefined, '全球', '蛋白质', '肉蛋蔬果', ['lunch', 'dinner'], false, 138, 23.4, 0.0, 4.6, 95, 140, 130, 'low', '1块140g', ['duck breast', '鸭胸']),
  makeItem('bp3-pro-tripe', '清汤牛百叶（毛肚）', undefined, '中国', '蛋白质', '肉蛋蔬果', ['lunch', 'dinner'], false, 72, 14.5, 0.2, 1.6, 110, 120, 120, 'low', '1份120g', ['毛肚', '牛百叶']),
  makeItem('bp3-pro-crabstick', '即食模拟蟹柳', undefined, '全球', '蛋白质', '肉蛋蔬果', ['breakfast', 'lunch', 'dinner', 'late_night'], false, 95, 8.6, 13.8, 0.6, 560, 80, 80, 'medium', '4根约80g', ['蟹棒', '蟹柳']),
  makeItem('bp3-frt-mulberry', '桑葚（新鲜）', undefined, '中国', '蔬果', '肉蛋蔬果', ['breakfast', 'lunch', 'dinner', 'late_night'], false, 49, 1.6, 11.0, 0.4, 5, 150, 150, 'low', '1小碗150g', ['mulberry', '桑椹']),
  makeItem('bp3-frt-waxberry', '杨梅', undefined, '中国', '蔬果', '肉蛋蔬果', ['breakfast', 'lunch', 'dinner'], false, 30, 0.8, 6.7, 0.2, 2, 150, 150, 'low', '10颗约150g', ['bayberry', '杨梅']),
  makeItem('bp3-frt-loquat', '枇杷', undefined, '中国', '蔬果', '肉蛋蔬果', ['breakfast', 'lunch', 'dinner'], false, 41, 0.8, 9.3, 0.2, 2, 150, 150, 'low', '4-5颗150g', ['loquat', '枇杷']),
  makeItem('bp3-frt-waxapple', '莲雾', undefined, '中国', '蔬果', '肉蛋蔬果', ['breakfast', 'lunch', 'dinner', 'late_night'], false, 28, 0.6, 6.6, 0.1, 4, 180, 180, 'low', '2个约180g', ['wax apple', '莲雾']),
  makeItem('bp3-frt-fig', '新鲜无花果', undefined, '全球', '蔬果', '肉蛋蔬果', ['breakfast', 'lunch', 'dinner'], false, 65, 1.2, 16.0, 0.3, 3, 120, 120, 'low', '2个约120g', ['fig', '无花果']),
  makeItem('bp3-frt-shine', '阳光玫瑰青提', undefined, '全球', '蔬果', '肉蛋蔬果', ['breakfast', 'lunch', 'dinner'], false, 68, 0.6, 17.2, 0.2, 2, 150, 150, 'medium', '12颗约150g', ['青提', '阳光玫瑰']),
  makeItem('bp3-veg-kale', '羽衣甘蓝', undefined, '全球', '蔬果', '肉蛋蔬果', ['breakfast', 'lunch', 'dinner'], false, 35, 2.9, 4.4, 1.5, 43, 100, 120, 'low', '1份100g', ['kale', '羽衣甘蓝']),
  makeItem('bp3-veg-arugula', '芝麻菜', undefined, '全球', '蔬果', '肉蛋蔬果', ['lunch', 'dinner'], false, 25, 2.6, 3.7, 0.7, 27, 80, 100, 'low', '1份80g', ['arugula', '火箭菜']),
  makeItem('bp3-veg-romaine', '罗马生菜', undefined, '全球', '蔬果', '肉蛋蔬果', ['breakfast', 'lunch', 'dinner'], false, 17, 1.2, 3.3, 0.3, 8, 120, 150, 'low', '1碗120g', ['romaine', '生菜']),
  makeItem('bp3-veg-beetroot', '甜菜根（熟）', undefined, '全球', '蔬果', '肉蛋蔬果', ['lunch', 'dinner'], false, 44, 1.7, 10.0, 0.2, 77, 120, 120, 'medium', '1个约120g', ['beetroot', '红菜头']),
  makeItem('bp3-veg-matsutake', '松茸（新鲜）', undefined, '中国', '蔬果', '肉蛋蔬果', ['lunch', 'dinner'], false, 28, 2.6, 4.6, 0.3, 8, 100, 120, 'low', '约100g', ['matsutake', '松茸']),
  makeItem('bp3-veg-porcini', '鲜牛肝菌', undefined, '中国', '蔬果', '肉蛋蔬果', ['lunch', 'dinner'], false, 32, 3.1, 5.2, 0.4, 10, 120, 120, 'low', '约120g', ['porcini', '牛肝菌']),
];
