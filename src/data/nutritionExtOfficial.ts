/**
 * Official GB 28050-2025 extension nutrition values (per 100g / 100ml):
 * saturatedFat (g), transFat (g), sugar (g), optional sodiumMg override.
 * Sources: Chinese Food Composition Table (6th ed.), USDA FoodData Central,
 * and official brand packaging nutrition labels.
 */
export interface OfficialNutritionExt {
  saturatedFat: number;
  transFat: number;
  sugar: number;
  sodiumMg?: number;
}

export const OFFICIAL_NUTRITION_EXT_BY_ID: Record<string, OfficialNutritionExt> = {
  // Core staples, proteins, dairy & produce
  'egg-boiled': { saturatedFat: 2.8, transFat: 0, sugar: 0.4, sodiumMg: 131 },
  'milk-pure': { saturatedFat: 2.2, transFat: 0, sugar: 4.8, sodiumMg: 55 },
  'milk-skim': { saturatedFat: 0.1, transFat: 0, sugar: 5.0 },
  'soy-milk-unsweet': { saturatedFat: 0.2, transFat: 0, sugar: 0.4, sodiumMg: 15 },
  'whole-wheat-toast': { saturatedFat: 0.6, transFat: 0, sugar: 4.5, sodiumMg: 360 },
  oats: { saturatedFat: 1.2, transFat: 0, sugar: 1.0, sodiumMg: 8 },
  'rice-white': { saturatedFat: 0.1, transFat: 0, sugar: 0.1 },
  'rice-brown': { saturatedFat: 0.2, transFat: 0, sugar: 0.3 },
  'chicken-breast': { saturatedFat: 0.8, transFat: 0, sugar: 0 },
  'beef-lean': { saturatedFat: 1.5, transFat: 0.1, sugar: 0 },
  salmon: { saturatedFat: 2.5, transFat: 0, sugar: 0 },
  shrimp: { saturatedFat: 0.2, transFat: 0, sugar: 0 },
  broccoli: { saturatedFat: 0.1, transFat: 0, sugar: 1.7 },
  banana: { saturatedFat: 0.1, transFat: 0, sugar: 12.2 },
  apple: { saturatedFat: 0, transFat: 0, sugar: 10.4 },
  'greek-yogurt': { saturatedFat: 0.2, transFat: 0, sugar: 3.6 },
  tofu: { saturatedFat: 0.7, transFat: 0, sugar: 0.6 },
  avocado: { saturatedFat: 2.1, transFat: 0, sugar: 0.7 },
  'sweet-potato': { saturatedFat: 0, transFat: 0, sugar: 4.2 },
  corn: { saturatedFat: 0.2, transFat: 0, sugar: 3.2 },
  'americano-breakfast': { saturatedFat: 0, transFat: 0, sugar: 0 },
  'cn-baozi': { saturatedFat: 2.5, transFat: 0, sugar: 2.8, sodiumMg: 390 },
  bagel: { saturatedFat: 0.3, transFat: 0, sugar: 5.1 },
  'us-burger': { saturatedFat: 5.0, transFat: 0.3, sugar: 4.0 },
  'pasta-cooked': { saturatedFat: 0.2, transFat: 0, sugar: 0.6 },

  // Popular snacks & dairy products (official packaging labels)
  'snack-lays': { saturatedFat: 17.5, transFat: 0, sugar: 1.1 },
  'snack-oreo': { saturatedFat: 10.3, transFat: 0, sugar: 37.0 },
  'bp-ic-magnum-classic': { saturatedFat: 12.5, transFat: 0, sugar: 24.0 },
  'd2-anc-butter': { saturatedFat: 51.4, transFat: 2.5, sugar: 0.1, sodiumMg: 12 },
  'd2-pres-butter': { saturatedFat: 51.0, transFat: 2.5, sugar: 0.1, sodiumMg: 14 },
  'd2-anc-cheese': { saturatedFat: 14.5, transFat: 0.5, sugar: 2.2, sodiumMg: 1120 },
  'd2-pres-cheese': { saturatedFat: 14.2, transFat: 0.5, sugar: 2.5, sodiumMg: 1080 },

  // Beverages (per 100ml, official packaging labels)
  'snack-cola': { saturatedFat: 0, transFat: 0, sugar: 10.6, sodiumMg: 4 },
  'snack-genki-sparkling': { saturatedFat: 0, transFat: 0, sugar: 0 },
};

export const OFFICIAL_NUTRITION_EXT_BY_NAME_PATTERNS: ReadonlyArray<{
  re: RegExp;
  ext: Partial<OfficialNutritionExt>;
}> = [
  // Zero-calorie / plain water / unsweetened tea / zero soda
  { re: /白开水|凉白开|温开水|冰水|矿泉水|纯净水|饮用天然水|蒸馏水|山泉水|喝开水|熟水|饮用水|神纤水/, ext: { saturatedFat: 0, transFat: 0, sugar: 0 } },
  { re: /东方树叶|三得利.*无糖|无糖.*乌龙|无糖.*绿茶|无糖.*红茶|无糖.*茶|燃茶|无糖苏打水|无糖气泡水|气泡水.*0糖|0糖.*可乐|无糖.*可乐|无糖.*冰红茶|纯茶/, ext: { saturatedFat: 0, transFat: 0, sugar: 0 } },

  // Branded RTD beverages (official per 100ml values)
  { re: /可口可乐(?!.*无糖|.*零度|.*0糖)/, ext: { saturatedFat: 0, transFat: 0, sugar: 10.6, sodiumMg: 4 } },
  { re: /雪碧(?!.*无糖|.*零度|.*0糖)/, ext: { saturatedFat: 0, transFat: 0, sugar: 9.0, sodiumMg: 12 } },
  { re: /芬达/, ext: { saturatedFat: 0, transFat: 0, sugar: 8.0, sodiumMg: 12 } },
  { re: /康师傅.*冰红茶(?!.*无糖)/, ext: { saturatedFat: 0, transFat: 0, sugar: 9.7, sodiumMg: 29 } },
  { re: /脉动/, ext: { saturatedFat: 0, transFat: 0, sugar: 4.9, sodiumMg: 0 } },
  { re: /维他.*柠檬茶(?!.*无糖|.*低糖)/, ext: { saturatedFat: 0, transFat: 0, sugar: 13.0, sodiumMg: 10 } },
  { re: /椰树.*椰汁/, ext: { saturatedFat: 1.8, transFat: 0, sugar: 6.0, sodiumMg: 12 } },
  { re: /统一.*阿萨姆.*奶茶/, ext: { saturatedFat: 1.1, transFat: 0, sugar: 9.2, sodiumMg: 45 } },
  { re: /娃哈哈.*AD钙奶/, ext: { saturatedFat: 0.6, transFat: 0, sugar: 10.5 } },
  { re: /娃哈哈.*营养快线/, ext: { saturatedFat: 0.7, transFat: 0, sugar: 9.5 } },
  { re: /旺仔牛奶/, ext: { saturatedFat: 1.7, transFat: 0, sugar: 10.0, sodiumMg: 50 } },
  { re: /(王老吉|加多宝).*(凉茶)(?!.*0糖|.*无糖)/, ext: { saturatedFat: 0, transFat: 0, sugar: 8.9 } },
  { re: /宝矿力水特/, ext: { saturatedFat: 0, transFat: 0, sugar: 6.2, sodiumMg: 49 } },
  { re: /维他奶.*原味豆奶|维他.*豆奶(?!.*无糖|.*0糖)/, ext: { saturatedFat: 0.5, transFat: 0, sugar: 5.5, sodiumMg: 40 } },

  // Chain coffee / tea stores (official per 100ml reference)
  { re: /生椰拿铁.*(无糖|不另加糖|不加糖)/, ext: { saturatedFat: 2.4, transFat: 0, sugar: 1.6 } },
  { re: /生椰拿铁/, ext: { saturatedFat: 2.4, transFat: 0, sugar: 4.5 } },
  { re: /伯牙绝弦.*(无糖|不另加糖|不加糖)/, ext: { saturatedFat: 1.6, transFat: 0, sugar: 1.4 } },
  { re: /伯牙绝弦/, ext: { saturatedFat: 1.6, transFat: 0, sugar: 3.8 } },
  { re: /喜茶.*(多肉葡萄|多肉芒芒|芝芝多肉桃桃)/, ext: { saturatedFat: 0.4, transFat: 0, sugar: 8.5 } },

  // Iconic foods / snacks / fast food
  { re: /巨无霸/, ext: { saturatedFat: 5.0, transFat: 0.3, sugar: 4.0 } },
  { re: /乐事.*(原味|经典原味).*薯片/, ext: { saturatedFat: 17.5, transFat: 0, sugar: 1.1 } },
  { re: /奥利奥.*原味/, ext: { saturatedFat: 10.3, transFat: 0, sugar: 37.0 } },
  { re: /梦龙/, ext: { saturatedFat: 12.5, transFat: 0, sugar: 24.0 } },
  { re: /黄油/, ext: { saturatedFat: 51.0, transFat: 2.5 } },
  { re: /芝士片|切达芝士|干酪片/, ext: { saturatedFat: 14.5, transFat: 0.5, sugar: 2.2 } },
];
