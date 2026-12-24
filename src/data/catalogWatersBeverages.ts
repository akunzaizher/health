import type { FoodItem, NutritionPer100g } from '../types/health';

function makeWaterNutrition(opts?: {
  kcal?: number;
  kj?: number;
  carbs?: number;
  sugar?: number;
  sodiumMg?: number;
}): NutritionPer100g {
  const kcal = opts?.kcal ?? 0;
  return {
    kcal,
    kj: opts?.kj ?? Math.round(kcal * 4.184),
    protein: 0,
    carbs: opts?.carbs ?? 0,
    fat: 0,
    saturatedFat: 0,
    transFat: 0,
    sugar: opts?.sugar ?? 0,
    sodiumMg: opts?.sodiumMg ?? 0,
  };
}

function makeRegularWater(
  id: string,
  name: string,
  defaultServingG: number,
  servingHint: string,
  aliases: string[],
  opts?: {
    kcal?: number;
    kj?: number;
    carbs?: number;
    sugar?: number;
    sodiumMg?: number;
  }
): FoodItem {
  return {
    id,
    name,
    origin: '全球',
    category: '饮品',
    subCategory: '饮料',
    libraryCategory: '乳品饮品',
    dataSource: '食物成分表',
    mealScopes: ['breakfast', 'lunch', 'dinner', 'late_night'],
    per100g: makeWaterNutrition(opts),
    defaultServingG,
    intlHealthyServingG: defaultServingG,
    servingHint,
    isSnack: false,
    giLevel: 'low',
    aliases,
  };
}

function makeBrandedDrink(params: {
  id: string;
  name: string;
  brand: string;
  origin: string;
  defaultServingG: number;
  servingHint: string;
  per100g: NutritionPer100g;
  aliases: string[];
  isSnack?: boolean;
  giLevel?: 'low' | 'medium' | 'high';
  subCategory?: '饮料' | '乳品';
}): FoodItem {
  return {
    id: params.id,
    name: params.name,
    brand: params.brand,
    brandKind: 'brand',
    origin: params.origin,
    category: '饮品',
    subCategory: params.subCategory ?? '饮料',
    libraryCategory: '乳品饮品',
    dataSource: '官方成分表',
    mealScopes: params.isSnack ? ['snack'] : ['breakfast', 'lunch', 'dinner', 'late_night'],
    per100g: params.per100g,
    defaultServingG: params.defaultServingG,
    intlHealthyServingG: Math.min(params.defaultServingG, 350),
    servingHint: params.servingHint,
    isSnack: Boolean(params.isSnack),
    giLevel: params.giLevel ?? 'low',
    aliases: [params.brand, ...params.aliases],
  };
}

/**
 * Official plain waters (常规食品) and major bottled water & beverage brands (品牌好物).
 * Values are per 100ml from official packaging labels / Chinese Food Composition Table.
 */
export const CATALOG_WATERS_BEVERAGES: FoodItem[] = [
  // ================= 常规食品：常见饮用水 =================
  makeRegularWater(
    'water-boiled',
    '白开水',
    250,
    '1杯250ml',
    ['开水', '温开水', '温水', '热水', 'boiled water', 'water']
  ),
  makeRegularWater(
    'water-cool-boiled',
    '凉白开',
    250,
    '1杯250ml',
    ['冷开水', '熟水', '晾开水']
  ),
  makeRegularWater(
    'water-mineral',
    '矿泉水',
    500,
    '1瓶500ml',
    ['天然矿泉水', '饮用天然矿泉水', 'mineral water'],
    { sodiumMg: 1 }
  ),
  makeRegularWater(
    'water-purified',
    '纯净水',
    500,
    '1瓶500ml',
    ['饮用纯净水', '直饮水', '过滤水', 'purified water']
  ),
  makeRegularWater(
    'water-natural',
    '饮用天然水',
    550,
    '1瓶550ml',
    ['天然水', '山泉水', '饮用山泉水', 'spring water']
  ),
  makeRegularWater(
    'water-soda-unsweet',
    '无糖苏打水',
    350,
    '1瓶350ml',
    ['苏打水', '原味苏打水', '弱碱性苏打水', 'soda water'],
    { sodiumMg: 18 }
  ),
  makeRegularWater(
    'water-sparkling',
    '无糖气泡水',
    330,
    '1罐330ml',
    ['气泡水', '含气矿泉水', '充气矿泉水', 'sparkling water'],
    { sodiumMg: 2 }
  ),
  makeRegularWater(
    'water-warm-honey',
    '淡蜂蜜水',
    300,
    '1杯300ml',
    ['蜂蜜水', '温蜂蜜水'],
    { kcal: 13, kj: 54, carbs: 3.3, sugar: 3.2, sodiumMg: 0 }
  ),
  makeRegularWater(
    'water-light-salt',
    '淡盐水',
    250,
    '1杯250ml',
    ['盐水', '补液盐水'],
    { sodiumMg: 120 }
  ),
  makeRegularWater(
    'water-electrolyte-plain',
    '无糖电解质水',
    500,
    '1瓶500ml',
    ['电解质水', '补水液'],
    { sodiumMg: 45 }
  ),
  makeRegularWater(
    'water-barley-tea',
    '大麦茶（无糖冲泡）',
    300,
    '1杯300ml',
    ['大麦茶', '玄米茶', '麦茶']
  ),
  makeRegularWater(
    'water-chrysanthemum-tea',
    '菊花茶 / 枸杞茶（无糖冲泡）',
    300,
    '1杯300ml',
    ['菊花茶', '枸杞茶', '养生茶'],
    { kcal: 1, kj: 4, carbs: 0.2, sugar: 0, sodiumMg: 0 }
  ),
  makeRegularWater(
    'water-ice-water',
    '冰水',
    250,
    '1杯250ml',
    ['冰开水', '冷水', 'ice water']
  ),

  // ================= 品牌好物：饮用水与核心国民饮料 =================
  // 农夫山泉
  makeBrandedDrink({
    id: 'wtr-nf-red',
    name: '农夫山泉 饮用天然水（红瓶）',
    brand: '农夫山泉',
    origin: '中国',
    defaultServingG: 550,
    servingHint: '1瓶550ml',
    per100g: makeWaterNutrition({ sodiumMg: 0 }),
    aliases: ['nongfu', '农夫山泉红瓶', '饮用天然水'],
  }),
  makeBrandedDrink({
    id: 'wtr-nf-green',
    name: '农夫山泉 饮用纯净水（绿瓶）',
    brand: '农夫山泉',
    origin: '中国',
    defaultServingG: 550,
    servingHint: '1瓶550ml',
    per100g: makeWaterNutrition({ sodiumMg: 0 }),
    aliases: ['nongfu', '农夫山泉绿瓶', '农夫纯净水'],
  }),
  makeBrandedDrink({
    id: 'wtr-nf-snow',
    name: '农夫山泉 长白雪天然雪山矿泉水',
    brand: '农夫山泉',
    origin: '中国',
    defaultServingG: 535,
    servingHint: '1瓶535ml',
    per100g: makeWaterNutrition({ sodiumMg: 1 }),
    aliases: ['长白雪', '农夫矿泉水'],
  }),
  makeBrandedDrink({
    id: 'wtr-nf-baby',
    name: '农夫山泉 饮用天然水（适合婴幼儿）',
    brand: '农夫山泉',
    origin: '中国',
    defaultServingG: 350,
    servingHint: '1瓶350ml',
    per100g: makeWaterNutrition({ sodiumMg: 0 }),
    aliases: ['农夫婴儿水', '婴幼儿水'],
  }),
  makeBrandedDrink({
    id: 'wtr-nf-sport',
    name: '农夫山泉 饮用天然矿泉水（运动盖）',
    brand: '农夫山泉',
    origin: '中国',
    defaultServingG: 535,
    servingHint: '1瓶535ml',
    per100g: makeWaterNutrition({ sodiumMg: 1 }),
    aliases: ['农夫运动盖', '农夫天然矿泉水'],
  }),

  // 百岁山
  makeBrandedDrink({
    id: 'wtr-bss-570',
    name: '百岁山 饮用天然矿泉水',
    brand: '百岁山',
    origin: '中国',
    defaultServingG: 570,
    servingHint: '1瓶570ml',
    per100g: makeWaterNutrition({ sodiumMg: 1 }),
    aliases: ['ganten', '水中贵族', '百岁山矿泉水'],
  }),
  makeBrandedDrink({
    id: 'wtr-bss-348',
    name: '百岁山 饮用天然矿泉水（348ml小瓶）',
    brand: '百岁山',
    origin: '中国',
    defaultServingG: 348,
    servingHint: '1瓶348ml',
    per100g: makeWaterNutrition({ sodiumMg: 1 }),
    aliases: ['ganten', '百岁山小瓶'],
  }),
  makeBrandedDrink({
    id: 'wtr-bss-glass',
    name: '百岁山 偏硅酸天然矿泉水（玻璃瓶）',
    brand: '百岁山',
    origin: '中国',
    defaultServingG: 348,
    servingHint: '1瓶348ml',
    per100g: makeWaterNutrition({ sodiumMg: 1 }),
    aliases: ['ganten', '百岁山玻璃瓶'],
  }),

  // 怡宝
  makeBrandedDrink({
    id: 'wtr-yb-pure',
    name: '怡宝 饮用纯净水',
    brand: '怡宝',
    origin: '中国',
    defaultServingG: 555,
    servingHint: '1瓶555ml',
    per100g: makeWaterNutrition({ sodiumMg: 0 }),
    aliases: ['cestbon', '怡宝纯净水'],
  }),
  makeBrandedDrink({
    id: 'wtr-yb-benyou',
    name: '怡宝 本优天然矿泉水',
    brand: '怡宝',
    origin: '中国',
    defaultServingG: 555,
    servingHint: '1瓶555ml',
    per100g: makeWaterNutrition({ sodiumMg: 1 }),
    aliases: ['本优'],
  }),
  makeBrandedDrink({
    id: 'wtr-yb-lu',
    name: '怡宝 怡宝露天然矿泉水',
    brand: '怡宝',
    origin: '中国',
    defaultServingG: 555,
    servingHint: '1瓶555ml',
    per100g: makeWaterNutrition({ sodiumMg: 1 }),
    aliases: ['怡宝露'],
  }),
  makeBrandedDrink({
    id: 'wtr-yb-oolong',
    name: '怡宝 佐味茶事无糖乌龙茶',
    brand: '怡宝',
    origin: '中国',
    defaultServingG: 430,
    servingHint: '1瓶430ml',
    per100g: makeWaterNutrition({ sodiumMg: 10 }),
    aliases: ['佐味茶事'],
  }),
  makeBrandedDrink({
    id: 'wtr-yb-zhiben',
    name: '怡宝 至本清润菊花茶',
    brand: '怡宝',
    origin: '中国',
    defaultServingG: 450,
    servingHint: '1瓶450ml',
    per100g: makeWaterNutrition({ kcal: 16, kj: 68, carbs: 4.0, sugar: 4.0, sodiumMg: 6 }),
    aliases: ['至本清润'],
    isSnack: true,
    giLevel: 'medium',
  }),
  makeBrandedDrink({
    id: 'wtr-yb-moli',
    name: '怡宝 魔力氨基酸运动饮料（柠檬味）',
    brand: '怡宝',
    origin: '中国',
    defaultServingG: 500,
    servingHint: '1瓶500ml',
    per100g: makeWaterNutrition({ kcal: 19, kj: 81, carbs: 4.8, sugar: 4.8, sodiumMg: 40 }),
    aliases: ['怡宝魔力'],
    isSnack: true,
    giLevel: 'medium',
  }),

  // 景田
  makeBrandedDrink({
    id: 'wtr-jt-pure',
    name: '景田 饮用纯净水',
    brand: '景田',
    origin: '中国',
    defaultServingG: 560,
    servingHint: '1瓶560ml',
    per100g: makeWaterNutrition({ sodiumMg: 0 }),
    aliases: ['景田纯净水'],
  }),
  makeBrandedDrink({
    id: 'wtr-jt-mineral',
    name: '景田 饮用天然矿泉水',
    brand: '景田',
    origin: '中国',
    defaultServingG: 560,
    servingHint: '1瓶560ml',
    per100g: makeWaterNutrition({ sodiumMg: 1 }),
    aliases: ['景田矿泉水'],
  }),

  // 娃哈哈
  makeBrandedDrink({
    id: 'wtr-whh-pure',
    name: '娃哈哈 饮用纯净水',
    brand: '娃哈哈',
    origin: '中国',
    defaultServingG: 596,
    servingHint: '1瓶596ml',
    per100g: makeWaterNutrition({ sodiumMg: 0 }),
    aliases: ['wahaha', '娃哈哈纯净水'],
  }),
  makeBrandedDrink({
    id: 'wtr-whh-soda',
    name: '娃哈哈 无糖苏打水',
    brand: '娃哈哈',
    origin: '中国',
    defaultServingG: 350,
    servingHint: '1瓶350ml',
    per100g: makeWaterNutrition({ sodiumMg: 18 }),
    aliases: ['wahaha', '娃哈哈苏打水'],
  }),

  // 今麦郎
  makeBrandedDrink({
    id: 'wtr-jml-cool',
    name: '今麦郎 凉白开熟水饮用水',
    brand: '今麦郎',
    origin: '中国',
    defaultServingG: 550,
    servingHint: '1瓶550ml',
    per100g: makeWaterNutrition({ sodiumMg: 0 }),
    aliases: ['今麦郎凉白开', '凉白开'],
  }),
  makeBrandedDrink({
    id: 'wtr-jml-pure',
    name: '今麦郎 蓝标饮用纯净水',
    brand: '今麦郎',
    origin: '中国',
    defaultServingG: 550,
    servingHint: '1瓶550ml',
    per100g: makeWaterNutrition({ sodiumMg: 0 }),
    aliases: ['蓝标水', '今麦郎纯净水'],
  }),
  makeBrandedDrink({
    id: 'wtr-jml-lemon',
    name: '今麦郎 芒顿小镇柠檬味水',
    brand: '今麦郎',
    origin: '中国',
    defaultServingG: 500,
    servingHint: '1瓶500ml',
    per100g: makeWaterNutrition({ kcal: 16, kj: 68, carbs: 4.0, sugar: 4.0, sodiumMg: 15 }),
    aliases: ['芒顿小镇'],
    isSnack: true,
    giLevel: 'medium',
  }),

  // 康师傅（喝开水提升至核心库，build-food-shards 自动从分片去重）
  makeBrandedDrink({
    id: 'wtr-ksf-boiled',
    name: '康师傅 喝开水',
    brand: '康师傅',
    origin: '中国',
    defaultServingG: 550,
    servingHint: '1瓶550ml',
    per100g: makeWaterNutrition({ sodiumMg: 0 }),
    aliases: ['喝开水', '康师傅熟水'],
  }),
  makeBrandedDrink({
    id: 'wtr-ksf-hyq',
    name: '康师傅 涵养泉天然矿泉水',
    brand: '康师傅',
    origin: '中国',
    defaultServingG: 550,
    servingHint: '1瓶550ml',
    per100g: makeWaterNutrition({ sodiumMg: 1 }),
    aliases: ['涵养泉'],
  }),
  makeBrandedDrink({
    id: 'wtr-ksf-youyue',
    name: '康师傅 优悦包装饮用水',
    brand: '康师傅',
    origin: '中国',
    defaultServingG: 550,
    servingHint: '1瓶550ml',
    per100g: makeWaterNutrition({ sodiumMg: 0 }),
    aliases: ['优悦'],
  }),

  // 昆仑山 / 依云 / 纯悦 / 冰露 / 恒大冰泉 / 名仁 / 屈臣氏 / 圣培露 / 普娜 / 芙丝 / 泉阳泉 / 润田 / 天地精华
  makeBrandedDrink({
    id: 'wtr-kls-snow',
    name: '昆仑山 雪山天然矿泉水',
    brand: '昆仑山',
    origin: '中国',
    defaultServingG: 510,
    servingHint: '1瓶510ml',
    per100g: makeWaterNutrition({ sodiumMg: 3 }),
    aliases: ['昆仑山矿泉水', '雪山矿泉水'],
  }),
  makeBrandedDrink({
    id: 'wtr-kls-350',
    name: '昆仑山 雪山天然矿泉水（350ml小瓶）',
    brand: '昆仑山',
    origin: '中国',
    defaultServingG: 350,
    servingHint: '1瓶350ml',
    per100g: makeWaterNutrition({ sodiumMg: 3 }),
    aliases: ['昆仑山小瓶'],
  }),
  makeBrandedDrink({
    id: 'wtr-evian-500',
    name: '依云 天然矿泉水',
    brand: '依云',
    origin: '法国',
    defaultServingG: 500,
    servingHint: '1瓶500ml',
    per100g: makeWaterNutrition({ sodiumMg: 1 }),
    aliases: ['evian', '依云矿泉水'],
  }),
  makeBrandedDrink({
    id: 'wtr-cy-water',
    name: '纯悦 包装饮用水',
    brand: '纯悦',
    origin: '中国',
    defaultServingG: 550,
    servingHint: '1瓶550ml',
    per100g: makeWaterNutrition({ sodiumMg: 0 }),
    aliases: ['纯悦纯净水'],
  }),
  makeBrandedDrink({
    id: 'wtr-cy-fiber',
    name: '纯悦 神纤水（无糖柠檬味）',
    brand: '纯悦',
    origin: '中国',
    defaultServingG: 480,
    servingHint: '1瓶480ml',
    per100g: makeWaterNutrition({ sodiumMg: 12 }),
    aliases: ['神纤水'],
  }),
  makeBrandedDrink({
    id: 'wtr-bl-water',
    name: '冰露 包装饮用水',
    brand: '冰露',
    origin: '中国',
    defaultServingG: 550,
    servingHint: '1瓶550ml',
    per100g: makeWaterNutrition({ sodiumMg: 0 }),
    aliases: ['冰露纯净水'],
  }),
  makeBrandedDrink({
    id: 'wtr-bl-350',
    name: '冰露 包装饮用水（350ml小瓶）',
    brand: '冰露',
    origin: '中国',
    defaultServingG: 350,
    servingHint: '1瓶350ml',
    per100g: makeWaterNutrition({ sodiumMg: 0 }),
    aliases: ['冰露小瓶'],
  }),
  makeBrandedDrink({
    id: 'wtr-hdbq-water',
    name: '恒大冰泉 长白山天然矿泉水',
    brand: '恒大冰泉',
    origin: '中国',
    defaultServingG: 500,
    servingHint: '1瓶500ml',
    per100g: makeWaterNutrition({ sodiumMg: 1 }),
    aliases: ['恒大矿泉水', '长白山矿泉水'],
  }),
  makeBrandedDrink({
    id: 'wtr-hdbq-lowna',
    name: '恒大冰泉 长白山低钠天然矿泉水',
    brand: '恒大冰泉',
    origin: '中国',
    defaultServingG: 500,
    servingHint: '1瓶500ml',
    per100g: makeWaterNutrition({ sodiumMg: 0 }),
    aliases: ['恒大低钠水'],
  }),
  makeBrandedDrink({
    id: 'wtr-mr-orig',
    name: '名仁 原味苏打水（0糖0卡）',
    brand: '名仁',
    origin: '中国',
    defaultServingG: 375,
    servingHint: '1瓶375ml',
    per100g: makeWaterNutrition({ sodiumMg: 18 }),
    aliases: ['名仁苏打水'],
  }),
  makeBrandedDrink({
    id: 'wtr-mr-lemon',
    name: '名仁 柠檬味苏打水（0糖0卡）',
    brand: '名仁',
    origin: '中国',
    defaultServingG: 375,
    servingHint: '1瓶375ml',
    per100g: makeWaterNutrition({ sodiumMg: 18 }),
    aliases: ['名仁柠檬苏打水'],
  }),
  makeBrandedDrink({
    id: 'wtr-watsons-dist',
    name: '屈臣氏 饮用蒸馏水',
    brand: '屈臣氏',
    origin: '中国',
    defaultServingG: 600,
    servingHint: '1瓶600ml',
    per100g: makeWaterNutrition({ sodiumMg: 0 }),
    aliases: ['watsons', '蒸馏水'],
  }),
  makeBrandedDrink({
    id: 'wtr-sp-spark',
    name: '圣培露 含气天然矿泉水',
    brand: '圣培露',
    origin: '意大利',
    defaultServingG: 500,
    servingHint: '1瓶500ml',
    per100g: makeWaterNutrition({ sodiumMg: 3 }),
    aliases: ['sanpellegrino', '圣培露气泡水'],
  }),
  makeBrandedDrink({
    id: 'wtr-ap-still',
    name: '普娜 天然矿泉水',
    brand: '普娜',
    origin: '意大利',
    defaultServingG: 500,
    servingHint: '1瓶500ml',
    per100g: makeWaterNutrition({ sodiumMg: 1 }),
    aliases: ['acqua panna', '普娜矿泉水'],
  }),
  makeBrandedDrink({
    id: 'wtr-ap-glass',
    name: '普娜 天然矿泉水（玻璃瓶）',
    brand: '普娜',
    origin: '意大利',
    defaultServingG: 750,
    servingHint: '1瓶750ml',
    per100g: makeWaterNutrition({ sodiumMg: 1 }),
    aliases: ['acqua panna', '普娜玻璃瓶'],
  }),
  makeBrandedDrink({
    id: 'wtr-voss-500',
    name: '芙丝 天然泉水',
    brand: '芙丝',
    origin: '中国',
    defaultServingG: 500,
    servingHint: '1瓶500ml',
    per100g: makeWaterNutrition({ sodiumMg: 1 }),
    aliases: ['voss', '芙丝矿泉水'],
  }),
  makeBrandedDrink({
    id: 'wtr-qyq-600',
    name: '泉阳泉 长白山天然矿泉水',
    brand: '泉阳泉',
    origin: '中国',
    defaultServingG: 600,
    servingHint: '1瓶600ml',
    per100g: makeWaterNutrition({ sodiumMg: 1 }),
    aliases: ['泉阳泉矿泉水'],
  }),
  makeBrandedDrink({
    id: 'wtr-qyq-sport',
    name: '泉阳泉 低钠天然矿泉水（运动盖）',
    brand: '泉阳泉',
    origin: '中国',
    defaultServingG: 600,
    servingHint: '1瓶600ml',
    per100g: makeWaterNutrition({ sodiumMg: 0 }),
    aliases: ['泉阳泉低钠'],
  }),
  makeBrandedDrink({
    id: 'wtr-rt-550',
    name: '润田 饮用纯净水',
    brand: '润田',
    origin: '中国',
    defaultServingG: 550,
    servingHint: '1瓶550ml',
    per100g: makeWaterNutrition({ sodiumMg: 0 }),
    aliases: ['润田纯净水'],
  }),
  makeBrandedDrink({
    id: 'wtr-rt-cui',
    name: '润田 翠天然矿泉水',
    brand: '润田',
    origin: '中国',
    defaultServingG: 500,
    servingHint: '1瓶500ml',
    per100g: makeWaterNutrition({ sodiumMg: 1 }),
    aliases: ['润田翠'],
  }),
  makeBrandedDrink({
    id: 'wtr-tdjh-550',
    name: '天地精华 天然矿泉水',
    brand: '天地精华',
    origin: '中国',
    defaultServingG: 550,
    servingHint: '1瓶550ml',
    per100g: makeWaterNutrition({ sodiumMg: 1 }),
    aliases: ['天地精华矿泉水'],
  }),
  makeBrandedDrink({
    id: 'wtr-tdjh-350',
    name: '天地精华 偏硅酸天然矿泉水（350ml）',
    brand: '天地精华',
    origin: '中国',
    defaultServingG: 350,
    servingHint: '1瓶350ml',
    per100g: makeWaterNutrition({ sodiumMg: 1 }),
    aliases: ['天地精华小瓶'],
  }),
];
