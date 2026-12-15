import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveCanonicalEntity } from '../scripts/catalog-pipeline/entityTaxonomy';
import { translateFoodProductName } from '../scripts/catalog-pipeline/foodTranslator';
import { validateCandidateNutrition } from '../scripts/catalog-pipeline/nutritionValidator';
import { CN_REGULAR_SEEDS } from '../scripts/catalog-pipeline/cnRegularSeeds';

test('resolveCanonicalEntity merges private labels into parent stores, keeps regional stores, blocks B2B wholesalers, and applies CN/EN naming rules', () => {
  // 1. 商超自有子品牌统一归并母商超 -> store
  for (const [owner, name, expectedBrand, expectedAlias] of [
    ['Wal-Mart Stores, Inc.', 'Great Value', '沃尔玛', 'Great Value'],
    ['Wal-Mart Stores, Inc.', 'Marketside', '沃尔玛', 'Marketside'],
    ['Target Stores', 'Good & Gather', 'Target', 'Good & Gather'],
    ['The Kroger Co.', 'Simple Truth', 'Kroger', 'Simple Truth'],
    ['AEON', 'Topvalu', '永旺', 'Topvalu'],
    ['Mercadona', 'Hacendado', 'Mercadona', 'Hacendado'],
  ] as const) {
    const res = resolveCanonicalEntity(owner, name);
    assert.ok(res, `Expected store entity for ${owner} / ${name}`);
    assert.equal(res?.brand, expectedBrand);
    assert.equal(res?.kind, 'store');
    assert.ok(
      res?.aliases.includes(expectedAlias),
      `Expected aliases for ${expectedBrand} to include ${expectedAlias}, got ${JSON.stringify(res?.aliases)}`
    );
  }

  // 2. 欧美/日韩真实区域超市与连锁药妆/折扣店 -> store
  for (const [owner, name, expectedBrand] of [
    ['Hy-Vee, Inc.', 'Hy-Vee', 'Hy-Vee'],
    ['Wegmans Food Markets, Inc.', 'Wegmans', 'Wegmans'],
    ['CVS Pharmacy, Inc.', 'Gold Emblem', 'CVS'],
    ['Walgreen Co.', 'Nice!', 'Walgreens'],
    ['ALDI-Grocery', 'Simply Nature', '奥乐齐'],
    ['Lidl US, LLC', 'Preferred Selection', 'Lidl'],
    ['dm-drogerie markt', 'dmBio', 'dm'],
  ] as const) {
    const res = resolveCanonicalEntity(owner, name);
    assert.ok(res, `Expected store entity for ${owner} / ${name}`);
    assert.equal(res?.brand, expectedBrand);
    assert.equal(res?.kind, 'store');
  }

  // 3. B2B 批发商与占位无效品牌严格排除
  for (const b2b of [
    ['Sysco Corporation', 'Sysco Classic'],
    ['US Foods, Inc.', 'Chef Line'],
    ['Gordon Food Service', 'Gordon Choice'],
    ['Performance Food Group', 'West Creek'],
    ['Royal Wholesale Grocery', 'Royal'],
    ['Not A Branded Item', 'Not A Branded Item'],
  ] as const) {
    assert.equal(resolveCanonicalEntity(b2b[0], b2b[1]), null, `Must exclude invalid/B2B entity ${b2b[0]}`);
  }

  // 3b. 已知品牌/商超中英文与 slug 归一不分裂
  assert.equal(resolveCanonicalEntity('marks-spencer', 'marks-spencer')?.brand, '玛莎百货');
  assert.equal(resolveCanonicalEntity('marks-spencer', 'marks-spencer')?.kind, 'store');
  assert.equal(resolveCanonicalEntity('H E Butt Grocery Company', 'H-E-B')?.brand, 'H-E-B');
  assert.equal(resolveCanonicalEntity('Price Chopper Supermarkets', 'Price Chopper')?.brand, 'Price Chopper');
  assert.equal(resolveCanonicalEntity('Bimbo Bakeries USA, Inc.', 'Bimbo')?.brand, '宾堡');
  assert.equal(resolveCanonicalEntity('Blue Diamond Growers', 'Blue Diamond Almonds')?.brand, '蓝钻');
  assert.equal(resolveCanonicalEntity('Ahold USA', 'Ahold')?.brand, 'Food Lion');

  // 4. 知名品牌用公认中文名，冷门海外包装品牌保留官方规范英文名 -> brand
  const nestle = resolveCanonicalEntity('Nestle USA Inc.', 'Nestlé');
  assert.equal(nestle?.brand, '雀巢');
  assert.equal(nestle?.kind, 'brand');

  const danone = resolveCanonicalEntity('Danone US, LLC', 'Danone');
  assert.equal(danone?.brand, '达能');
  assert.equal(danone?.kind, 'brand');

  const kraft = resolveCanonicalEntity('Kraft Heinz Foods Company', 'Kraft');
  assert.equal(kraft?.brand, '卡夫');
  assert.equal(kraft?.kind, 'brand');

  const sargento = resolveCanonicalEntity('Sargento Foods Inc.', 'Sargento');
  assert.equal(sargento?.brand, 'Sargento');
  assert.equal(sargento?.kind, 'brand');

  const bobs = resolveCanonicalEntity("Bob's Red Mill Natural Foods", "Bob's Red Mill");
  assert.equal(bobs?.brand, "Bob's Red Mill");
  assert.equal(bobs?.kind, 'brand');
});

test('translateFoodProductName translates clean English USDA/OFF descriptions to natural Chinese and rejects garbled or untranslatable items', () => {
  const yogurt = translateFoodProductName('ORGANIC GREEK YOGURT, STRAWBERRY', 'Yogurt', 'Chobani');
  assert.ok(yogurt, 'Should translate organic strawberry greek yogurt');
  assert.match(yogurt!, /有机.*草莓.*希腊酸奶|有机.*希腊酸奶.*草莓/);

  const almonds = translateFoodProductName('ROASTED SALTED ALMONDS', 'Popcorn, Peanuts, Seeds & Related Snacks', 'Blue Diamond');
  assert.ok(almonds, 'Should translate roasted salted almonds');
  assert.match(almonds!, /巴旦木|杏仁/);

  const bread = translateFoodProductName('WHOLE WHEAT BREAD', 'Breads & Buns', 'Nature Own');
  assert.ok(bread, 'Should translate whole wheat bread');
  assert.match(bread!, /全麦.*面包/);

  // 残留日文假名 / 韩文谚文必须淘汰
  assert.equal(translateFoodProductName('抹茶ラテ のむヨーグルト', 'Yogurt', 'Meiji'), null);
  assert.equal(translateFoodProductName('바나나맛 우유', 'Milk', 'Binggrae'), null);

  // 含大量无法识别生僻词/无意义代码必须淘汰
  assert.equal(translateFoodProductName('ZXYQBLORP SUPERFLUX ULTRAZING BAR', 'Snacks', 'Unknown'), null);
});

test('validateCandidateNutrition rejects physically impossible macros, kcal, Atwater mismatches, and 100x sodium errors', () => {
  // 正常合规项通过
  assert.equal(
    validateCandidateNutrition({
      name: '有机草莓希腊酸奶',
      kcal: 82,
      protein: 8.5,
      carbs: 8.2,
      fat: 1.5,
      sodiumMg: 36,
      defaultServingG: 150,
    }).ok,
    true
  );

  // P + C + F > 100.5 拦截
  assert.equal(
    validateCandidateNutrition({
      name: '异常蛋白棒',
      kcal: 450,
      protein: 45,
      carbs: 45,
      fat: 20,
      sodiumMg: 200,
      defaultServingG: 50,
    }).ok,
    false
  );

  // kcal > 902 拦截
  assert.equal(
    validateCandidateNutrition({
      name: '异常油脂',
      kcal: 980,
      protein: 0,
      carbs: 0,
      fat: 100,
      sodiumMg: 0,
      defaultServingG: 15,
    }).ok,
    false
  );

  // 非酒类/多元醇项 Atwater 严重偏差（标称 300 实算 ~40）拦截
  assert.equal(
    validateCandidateNutrition({
      name: '普通饼干',
      kcal: 300,
      protein: 2,
      carbs: 5,
      fat: 1,
      sodiumMg: 200,
      defaultServingG: 30,
    }).ok,
    false
  );

  // 全零宏量但热量 >= 40（非酒类）拦截
  assert.equal(
    validateCandidateNutrition({
      name: '普通果汁',
      kcal: 55,
      protein: 0,
      carbs: 0,
      fat: 0,
      sodiumMg: 10,
      defaultServingG: 250,
    }).ok,
    false
  );

  // 明显百倍钠错录（如牛奶钠 5500mg）拦截
  assert.equal(
    validateCandidateNutrition({
      name: '全脂纯牛奶',
      kcal: 64,
      protein: 3.2,
      carbs: 4.8,
      fat: 3.6,
      sodiumMg: 5500,
      defaultServingG: 250,
    }).ok,
    false
  );
});

test('CN_REGULAR_SEEDS provides >= 380 verified Chinese regular foods passing nutrition validation with unique names', () => {
  assert.ok(
    CN_REGULAR_SEEDS.length >= 380,
    `Expected >= 380 CN regular seeds, got ${CN_REGULAR_SEEDS.length}`
  );
  const seen = new Set<string>();
  for (const seed of CN_REGULAR_SEEDS) {
    assert.ok(seed.name.trim().length >= 2, `Invalid seed name: ${seed.name}`);
    assert.ok(!seen.has(seed.name), `Duplicate CN seed name: ${seed.name}`);
    seen.add(seed.name);
    const check = validateCandidateNutrition({
      name: seed.name,
      kcal: seed.kcal,
      protein: seed.protein,
      carbs: seed.carbs,
      fat: seed.fat,
      sodiumMg: seed.sodiumMg,
      defaultServingG: seed.defaultServingG,
    });
    assert.equal(check.ok, true, `CN seed failed nutrition validation: ${seed.name} (${check.reason})`);
  }
});
