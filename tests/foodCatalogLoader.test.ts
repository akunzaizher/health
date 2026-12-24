import assert from 'node:assert/strict';
import test from 'node:test';
import type { FoodItem } from '../src/types/health';
import type {
  BarcodeBucketMap,
  CompactShardFile,
  FoodCatalogManifest,
  FoodSearchIndex,
} from '../src/types/foodCatalog';
import {
  COMPACT_FOOD_CATEGORIES,
  COMPACT_GI_LEVELS,
  COMPACT_LIBRARY_CATEGORIES,
  COMPACT_SUB_CATEGORIES,
} from '../src/types/foodCatalog';
import {
  FOOD_SHARD_COUNT,
  MAX_SEARCH_SHARDS,
  createLatestRequestGuard,
  ensureBrandFoodsLoaded,
  ensureCatalogManifest,
  getCachedBrandFoodsSync,
  hashBarcodeToBucket,
  hashBrandToShardId,
  lookupCatalogBarcodeAsync,
  mergeCatalogDirectory,
  mergeCoreAndShardBrandFoods,
  resetFoodCatalogLoaderCache,
  searchCatalogAsync,
  setFoodCatalogFetcherForTest,
  unpackCompactRow,
  unpackRegularRows,
  unpackShardRows,
} from '../src/services/foodCatalogLoader';

function subIdx(v: (typeof COMPACT_SUB_CATEGORIES)[number]): number {
  return COMPACT_SUB_CATEGORIES.indexOf(v);
}
function libIdx(v: (typeof COMPACT_LIBRARY_CATEGORIES)[number]): number {
  return COMPACT_LIBRARY_CATEGORIES.indexOf(v);
}
function catIdx(v: (typeof COMPACT_FOOD_CATEGORIES)[number]): number {
  return COMPACT_FOOD_CATEGORIES.indexOf(v);
}
function giIdx(v: (typeof COMPACT_GI_LEVELS)[number]): number {
  return COMPACT_GI_LEVELS.indexOf(v);
}

test('unpackCompactRow / unpackShardRows / unpackRegularRows accurately reconstruct FoodItem without breaking connected names', () => {
  const shard: CompactShardFile = {
    shardId: 3,
    brands: ['维他', '沃尔玛'],
    brandKinds: [0, 1],
    origins: ['中国', '美国'],
    rows: [
      [
        'sh-vt-1',
        '维他奶 原味豆奶',
        0,
        0,
        subIdx('乳品'),
        libIdx('乳品饮品'),
        catIdx('饮品'),
        0,
        54,
        2.5,
        6.5,
        2.0,
        55,
        250,
        250,
        giIdx('low'),
        '4891028162018',
        '1盒250ml',
        ['vitasoy'],
      ],
      [
        'sh-wm-1',
        '有机全脂希腊酸奶',
        1,
        1,
        subIdx('乳品'),
        libIdx('乳品饮品'),
        catIdx('饮品'),
        0,
        96,
        9.0,
        3.8,
        5.0,
        38,
        150,
        150,
        giIdx('low'),
        '0078742012345',
        '1杯150g',
      ],
    ],
  };

  const items = unpackShardRows(shard);
  assert.equal(items.length, 2);

  // 连体名「维他奶」不可被拆成「维他 维他奶」
  assert.equal(items[0].name, '维他奶 原味豆奶');
  assert.equal(items[0].brand, '维他');
  assert.equal(items[0].brandKind, 'brand');
  assert.equal(items[0].per100g.kj, Math.round(54 * 4.184));
  assert.equal(items[0].subCategory, '乳品');
  assert.equal(items[0].libraryCategory, '乳品饮品');
  assert.equal(items[0].category, '饮品');
  assert.equal(items[0].barcode, '4891028162018');
  assert.deepEqual(items[0].aliases, ['vitasoy']);

  // 普通品牌名自动拼接前缀并带回 store 实体类型
  assert.equal(items[1].name, '沃尔玛 有机全脂希腊酸奶');
  assert.equal(items[1].brand, '沃尔玛');
  assert.equal(items[1].brandKind, 'store');
  assert.equal(items[1].isSnack, false);
  assert.ok(items[1].mealScopes.includes('breakfast'));

  // 常规食品 brandIdx = -1
  const singleRegular = unpackCompactRow(
    [
      'reg-1',
      '清炒空心菜',
      -1,
      0,
      subIdx('蔬菜'),
      libIdx('肉蛋蔬果'),
      catIdx('蔬果'),
      0,
      36,
      2.2,
      3.8,
      1.4,
      220,
      150,
      150,
      giIdx('low'),
    ],
    [],
    ['中国']
  );
  assert.equal(singleRegular.name, '清炒空心菜');
  assert.equal(singleRegular.brand, undefined);
  assert.equal(singleRegular.brandKind, undefined);

  const manifest: FoodCatalogManifest = {
    version: 'test-v1',
    stats: { totalItems: 1, storeCount: 0, brandCount: 0, regularCount: 1 },
    origins: ['中国'],
    stores: [],
    brands: [],
    regulars: [
      [
        'reg-2',
        '蒸紫薯',
        -1,
        0,
        subIdx('主食'),
        libIdx('主食菜肴'),
        catIdx('主食'),
        0,
        106,
        1.8,
        24.2,
        0.2,
        18,
        150,
        150,
        giIdx('medium'),
      ],
    ],
  };
  const regulars = unpackRegularRows(manifest);
  assert.equal(regulars.length, 1);
  assert.equal(regulars[0].name, '蒸紫薯');
});

test('mergeCoreAndShardBrandFoods and mergeCatalogDirectory deduplicate overlapping brand items with core priority', () => {
  const coreItems: FoodItem[] = [
    {
      id: 'core-sam-1',
      name: '山姆 瑞士卷',
      brand: '山姆',
      brandKind: 'store',
      origin: '中国',
      category: '包装零食',
      subCategory: '零食',
      libraryCategory: '零食冰品',
      mealScopes: ['snack'],
      per100g: { kcal: 332, kj: 1389, protein: 6.5, carbs: 34.0, fat: 19.0, sodiumMg: 185 },
      defaultServingG: 75,
      isSnack: true,
    },
    {
      id: 'core-sam-2',
      name: '山姆 烤鸡',
      brand: '山姆',
      brandKind: 'store',
      origin: '中国',
      category: '蛋白质',
      subCategory: '肉禽',
      libraryCategory: '快餐速食',
      mealScopes: ['lunch', 'dinner'],
      per100g: { kcal: 198, kj: 828, protein: 24.0, carbs: 2.5, fat: 10.2, sodiumMg: 540 },
      defaultServingG: 150,
    },
  ];
  const shardItems: FoodItem[] = [
    {
      ...coreItems[0],
      id: 'shard-sam-dup-name',
      name: '山姆 瑞士卷',
      per100g: { kcal: 350, kj: 1464, protein: 6.0, carbs: 35.0, fat: 20.0, sodiumMg: 200 },
    },
    {
      id: 'shard-sam-3',
      name: '山姆 麻薯面包',
      brand: '山姆',
      brandKind: 'store',
      origin: '中国',
      category: '主食',
      subCategory: '主食',
      libraryCategory: '主食菜肴',
      mealScopes: ['breakfast', 'snack'],
      per100g: { kcal: 295, kj: 1234, protein: 6.2, carbs: 43.0, fat: 11.0, sodiumMg: 320 },
      defaultServingG: 50,
    },
  ];

  const merged = mergeCoreAndShardBrandFoods(coreItems, shardItems);
  assert.equal(merged.length, 3);
  const swissRoll = merged.find((x) => x.name === '山姆 瑞士卷');
  assert.equal(swissRoll?.id, 'core-sam-1', 'Core curated item must win over duplicate shard item');

  const samShard = hashBrandToShardId('山姆');
  const manifest: FoodCatalogManifest = {
    version: 'test-v1',
    stats: { totalItems: 3, storeCount: 1, brandCount: 0, regularCount: 0 },
    origins: ['中国'],
    stores: [['山姆', 1, 295, 295, samShard, ['sams']]],
    brands: [],
    regulars: [],
  };
  const dir = mergeCatalogDirectory(coreItems, manifest);
  assert.equal(dir.stores.length, 1);
  assert.equal(dir.stores[0].brand, '山姆');
  assert.equal(dir.stores[0].count, 3);
  assert.equal(dir.stores[0].minKcal, 198);
  assert.equal(dir.stores[0].maxKcal, 332);
});

test('searchCatalogAsync uses bitmask intersection to fetch only matching shards and caps broad queries at MAX_SEARCH_SHARDS', async () => {
  resetFoodCatalogLoaderCache();
  const requestedPaths: string[] = [];

  const targetBrand = '蓝钻杏仁';
  const targetShardId = hashBrandToShardId(targetBrand);
  const targetBit = (1 << targetShardId) >>> 0;

  const manifest: FoodCatalogManifest = {
    version: 'test-v1',
    stats: { totalItems: 32, storeCount: 0, brandCount: 1, regularCount: 0 },
    origins: ['美国'],
    stores: [],
    brands: [[targetBrand, 1, 590, 590, targetShardId, ['blue diamond']]],
    regulars: [],
  };

  const searchIndex: FoodSearchIndex = {
    version: 'test-v1',
    tokenMask: {
      烟熏: targetBit,
      杏仁: targetBit,
      // 极宽泛单字命中全部 32 个分片
      奶: 0xffffffff,
    },
  };

  setFoodCatalogFetcherForTest(async (relPath) => {
    requestedPaths.push(relPath);
    const cleanPath = relPath.split('?')[0];
    if (cleanPath === 'manifest.json') return manifest;
    if (cleanPath === 'search-index.json') return searchIndex;
    const match = /^shards\/s-(\d{2})\.json$/.exec(cleanPath);
    if (match) {
      const sid = Number(match[1]);
      if (sid === targetShardId) {
        const shard: CompactShardFile = {
          shardId: sid,
          brands: [targetBrand],
          brandKinds: [0],
          origins: ['美国'],
          rows: [
            [
              'bd-smoked',
              '烟熏烤杏仁',
              0,
              0,
              subIdx('零食'),
              libIdx('零食冰品'),
              catIdx('包装零食'),
              1,
              590,
              21.0,
              18.0,
              50.0,
              320,
              28,
              28,
              giIdx('low'),
            ],
          ],
        };
        return shard;
      }
      const fillerShard: CompactShardFile = {
        shardId: sid,
        brands: [`乳企${sid}`],
        brandKinds: [0],
        origins: ['中国'],
        rows: [
          [
            `milk-${sid}`,
            `鲜牛奶${sid}`,
            0,
            0,
            subIdx('乳品'),
            libIdx('乳品饮品'),
            catIdx('饮品'),
            0,
            62,
            3.2,
            4.8,
            3.5,
            50,
            250,
            250,
            giIdx('low'),
          ],
        ],
      };
      return fillerShard;
    }
    throw new Error(`Unexpected path: ${relPath}`);
  });

  try {
    // 1. 精确双词查询：仅拉取命中的 1 个分片
    const precise = await searchCatalogAsync('烟熏 杏仁', { coreFoods: [] });
    assert.equal(precise.offlineFallback, false);
    assert.equal(precise.items.length, 1);
    assert.equal(precise.items[0].id, 'bd-smoked');
    const preciseShardFetches = requestedPaths.filter((p) => p.startsWith('shards/'));
    assert.equal(preciseShardFetches.length, 1);

    // 2. 极宽泛单字命中全部 32 个分片：最多只拉取 MAX_SEARCH_SHARDS 个分片
    resetFoodCatalogLoaderCache();
    requestedPaths.length = 0;
    const broad = await searchCatalogAsync('奶', { coreFoods: [] });
    const broadShardFetches = requestedPaths.filter((p) => p.startsWith('shards/'));
    assert.equal(broad.totalCandidateShards, FOOD_SHARD_COUNT);
    assert.ok(
      broadShardFetches.length <= MAX_SEARCH_SHARDS,
      `Expected <= ${MAX_SEARCH_SHARDS} shard fetches, got ${broadShardFetches.length}`
    );
    assert.ok(broadShardFetches.length > 0);
  } finally {
    setFoodCatalogFetcherForTest(null);
    resetFoodCatalogLoaderCache();
  }
});

test('createLatestRequestGuard discards stale out-of-order async search completions', async () => {
  const guard = createLatestRequestGuard();
  let committedQuery = '';
  let committedResults: string[] = [];

  const runSearch = async (q: string, delayMs: number, results: string[]) => {
    const token = guard.next();
    await new Promise((resolve) => setTimeout(resolve, delayMs));
    if (!guard.isCurrent(token)) return;
    committedQuery = q;
    committedResults = results;
  };

  // 先发出宽泛慢请求 "牛" (60ms)，后发出精准快请求 "牛奶糖" (10ms)
  const p1 = runSearch('牛', 60, ['全脂纯牛奶', '肥牛卷']);
  const p2 = runSearch('牛奶糖', 10, ['大白兔 原味奶糖']);
  await Promise.all([p1, p2]);

  assert.equal(committedQuery, '牛奶糖');
  assert.deepEqual(committedResults, ['大白兔 原味奶糖']);
});

test('lookupCatalogBarcodeAsync fetches only 1 bucket + 1 target shard and returns null silently on miss', async () => {
  resetFoodCatalogLoaderCache();
  const requestedPaths: string[] = [];

  const barcode = '6920584471017';
  const bucketId = hashBarcodeToBucket(barcode);
  const shardId = hashBrandToShardId('旺旺');

  setFoodCatalogFetcherForTest(async (relPath) => {
    requestedPaths.push(relPath);
    if (relPath === `barcodes/b-${String(bucketId).padStart(2, '0')}.json`) {
      const map: BarcodeBucketMap = { [barcode]: shardId };
      return map;
    }
    if (relPath === `shards/s-${String(shardId).padStart(2, '0')}.json`) {
      const shard: CompactShardFile = {
        shardId,
        brands: ['旺旺'],
        brandKinds: [0],
        origins: ['中国'],
        rows: [
          [
            'ww-milk-bc',
            '旺仔牛奶 原味',
            0,
            0,
            subIdx('乳品'),
            libIdx('乳品饮品'),
            catIdx('饮品'),
            0,
            78,
            2.4,
            10.7,
            2.8,
            52,
            245,
            245,
            giIdx('medium'),
            barcode,
            '1罐245ml',
          ],
        ],
      };
      return shard;
    }
    if (relPath.startsWith('barcodes/b-')) {
      return {};
    }
    throw new Error(`Unexpected path: ${relPath}`);
  });

  try {
    const found = await lookupCatalogBarcodeAsync(barcode);
    assert.ok(found, 'Should find barcode in shard');
    assert.equal(found?.id, 'ww-milk-bc');
    assert.equal(found?.barcode, barcode);
    assert.equal(requestedPaths.filter((p) => p.startsWith('barcodes/')).length, 1);
    assert.equal(requestedPaths.filter((p) => p.startsWith('shards/')).length, 1);

    // 未命中条码应静默返回 null，绝不抛错（供 L2 Open Food Facts 兜底）
    const missed = await lookupCatalogBarcodeAsync('6901234567890');
    assert.equal(missed, null);
  } finally {
    setFoodCatalogFetcherForTest(null);
    resetFoodCatalogLoaderCache();
  }
});

test('offline fetch failure degrades gracefully to core inline catalog with offlineFallback=true', async () => {
  resetFoodCatalogLoaderCache();
  setFoodCatalogFetcherForTest(async () => {
    throw new Error('Failed to fetch: offline');
  });

  const coreFoods: FoodItem[] = [
    {
      id: 'core-starbucks-1',
      name: '星巴克 冰美式',
      brand: '星巴克',
      brandKind: 'store',
      origin: '美国',
      category: '饮品',
      subCategory: '饮料',
      libraryCategory: '乳品饮品',
      mealScopes: ['breakfast', 'lunch', 'snack'],
      per100g: { kcal: 3, kj: 13, protein: 0.1, carbs: 0.5, fat: 0, sodiumMg: 5 },
      defaultServingG: 355,
    },
  ];

  try {
    const manifest = await ensureCatalogManifest();
    assert.equal(manifest, null);

    const brandRes = await ensureBrandFoodsLoaded('星巴克', coreFoods);
    assert.equal(brandRes.offlineFallback, true);
    assert.equal(brandRes.items.length, 1);
    assert.equal(brandRes.items[0].id, 'core-starbucks-1');

    const searchRes = await searchCatalogAsync('美式', { coreFoods });
    assert.equal(searchRes.offlineFallback, true);
    assert.equal(searchRes.items.length, 1);
    assert.equal(searchRes.items[0].id, 'core-starbucks-1');

    const bcRes = await lookupCatalogBarcodeAsync('6920584471017');
    assert.equal(bcRes, null);
  } finally {
    setFoodCatalogFetcherForTest(null);
    resetFoodCatalogLoaderCache();
  }
});

test('searchCatalogAsync does not let full-word py.initials pollute intersectMask and appends manifest version query to shard/index/barcode fetches', async () => {
  resetFoodCatalogLoaderCache();
  const requestedPaths: string[] = [];

  const brandA = '乳品A';
  const brandB = '乳品B';
  const sidA = hashBrandToShardId(brandA);
  // 找一个与 sidA 不同的分片
  let sidB = hashBrandToShardId(brandB);
  let extraIdx = 0;
  let actualBrandB = brandB;
  while (sidB === sidA) {
    extraIdx += 1;
    actualBrandB = `乳品B${extraIdx}`;
    sidB = hashBrandToShardId(actualBrandB);
  }
  const bitA = (1 << sidA) >>> 0;
  const bitB = (1 << sidB) >>> 0;
  const bothBits = (bitA | bitB) >>> 0;

  const manifest: FoodCatalogManifest = {
    version: 'v20261215-test',
    stats: { totalItems: 2, storeCount: 0, brandCount: 2, regularCount: 0 },
    origins: ['美国'],
    stores: [],
    brands: [
      [brandA, 1, 80, 80, sidA],
      [actualBrandB, 1, 70, 70, sidB],
    ],
    regulars: [],
  };

  // brandA 有 "希腊酸奶"(含完整简拼 xlsn)，brandB 有 "脱脂希腊酸奶"(只有 tzxlsn，不含 xlsn，但含全部 2-gram)
  const searchIndex: FoodSearchIndex = {
    version: 'v20261215-test',
    tokenMask: {
      希腊: bothBits,
      腊酸: bothBits,
      酸奶: bothBits,
      xlsn: bitA,
      tzxlsn: bitB,
    },
  };

  setFoodCatalogFetcherForTest(async (relPath) => {
    requestedPaths.push(relPath);
    const clean = relPath.split('?')[0];
    if (clean === 'manifest.json') return manifest;
    if (clean === 'search-index.json') return searchIndex;
    const m = /^shards\/s-(\d{2})\.json$/.exec(clean);
    if (m) {
      const sid = Number(m[1]);
      if (sid === sidA) {
        return {
          shardId: sid,
          brands: [brandA],
          brandKinds: [0],
          origins: ['美国'],
          rows: [
            ['a1', '希腊酸奶', 0, 0, subIdx('乳品'), libIdx('乳品饮品'), catIdx('饮品'), 0, 80, 9, 4, 2, 35, 150, 150, giIdx('low')],
          ],
        } satisfies CompactShardFile;
      }
      if (sid === sidB) {
        return {
          shardId: sid,
          brands: [actualBrandB],
          brandKinds: [0],
          origins: ['美国'],
          rows: [
            ['b1', '脱脂希腊酸奶', 0, 0, subIdx('乳品'), libIdx('乳品饮品'), catIdx('饮品'), 0, 70, 10, 4, 0, 35, 150, 150, giIdx('low')],
          ],
        } satisfies CompactShardFile;
      }
    }
    if (clean.startsWith('barcodes/b-')) return { '0012345678905': sidB };
    throw new Error(`Unexpected path: ${relPath}`);
  });

  try {
    // 1. maxShards=2 时两个分片必须全部入选，且即便 maxShards=1 也不会被 xlsn 拉偏 40 分
    const res = await searchCatalogAsync('希腊酸奶', { coreFoods: [], maxShards: 2 });
    assert.equal(res.items.length, 2);
    assert.ok(res.items.some((x) => x.id === 'b1'), '脱脂希腊酸奶 must be recalled without xlsn penalty');

    // 2. manifest 已加载时，search-index / shards / barcodes 请求携带 ?v=<manifest.version> 防止 SW 旧缓存混配
    const bcHit = await lookupCatalogBarcodeAsync('0012345678905');
    assert.equal(bcHit, null);
    assert.ok(
      requestedPaths.some((p) => p === 'search-index.json?v=v20261215-test'),
      `Expected versioned search-index request, got ${JSON.stringify(requestedPaths)}`
    );
    assert.ok(
      requestedPaths.some((p) => p.startsWith('shards/s-') && p.endsWith('?v=v20261215-test')),
      `Expected versioned shard request, got ${JSON.stringify(requestedPaths)}`
    );
    assert.ok(
      requestedPaths.some((p) => p.startsWith('barcodes/b-') && p.endsWith('?v=v20261215-test')),
      `Expected versioned barcode bucket request, got ${JSON.stringify(requestedPaths)}`
    );
  } finally {
    setFoodCatalogFetcherForTest(null);
    resetFoodCatalogLoaderCache();
  }
});

test('getCachedBrandFoodsSync returns null before shard load, returns merged sorted items after load, and clears on reset', async () => {
  resetFoodCatalogLoaderCache();
  const brandName = '缓存测试茶饮';
  const sid = hashBrandToShardId(brandName);
  const manifest: FoodCatalogManifest = {
    version: 'v-sync-test',
    stats: { totalItems: 2, storeCount: 1, brandCount: 0, regularCount: 0 },
    origins: ['中国'],
    stores: [[brandName, 2, 10, 50, sid]],
    brands: [],
    regulars: [],
  };
  setFoodCatalogFetcherForTest(async (relPath) => {
    const clean = relPath.split('?')[0];
    if (clean === 'manifest.json') return manifest;
    if (clean === `shards/s-${String(sid).padStart(2, '0')}.json`) {
      return {
        shardId: sid,
        brands: [brandName],
        brandKinds: [1],
        origins: ['中国'],
        rows: [
          ['st-2', '招牌乌龙', 0, 0, subIdx('饮料'), libIdx('乳品饮品'), catIdx('饮品'), 0, 50, 0, 12, 0, 10, 500, 350, giIdx('medium')],
          ['st-1', '冰美式', 0, 0, subIdx('饮料'), libIdx('乳品饮品'), catIdx('饮品'), 0, 10, 0, 2, 0, 5, 450, 450, giIdx('low')],
        ],
      } satisfies CompactShardFile;
    }
    throw new Error(`Unexpected path: ${relPath}`);
  });

  try {
    const coreFoods: FoodItem[] = [];
    assert.equal(getCachedBrandFoodsSync(brandName, coreFoods), null);

    const loaded = await ensureBrandFoodsLoaded(brandName, coreFoods);
    assert.equal(loaded.offlineFallback, false);
    assert.equal(loaded.items.length, 2);

    const syncHit = getCachedBrandFoodsSync(brandName, coreFoods);
    assert.ok(syncHit !== null);
    assert.equal(syncHit.length, 2);
    assert.deepEqual(
      syncHit.map((it) => it.id),
      loaded.items.map((it) => it.id)
    );

    resetFoodCatalogLoaderCache();
    assert.equal(getCachedBrandFoodsSync(brandName, coreFoods), null);
  } finally {
    setFoodCatalogFetcherForTest(null);
    resetFoodCatalogLoaderCache();
  }
});
