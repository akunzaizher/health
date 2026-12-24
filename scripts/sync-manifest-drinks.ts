/**
 * 仅读取本地 public/food-data/manifest.json 与 shards/s-00..31.json，
 * 重算并写入 manifest.drinkBrands（与内置 BUILTIN_FOOD_DB 核心饮品严格互斥去重），不触发网络抓取。
 * 运行：node --import ./scripts/register-ts-loader.mjs scripts/sync-manifest-drinks.ts
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import type { CompactBrandSummary, CompactShardFile, FoodCatalogManifest } from '../src/types/foodCatalog';
import {
  BUILTIN_FOOD_DB,
  compareFoodNamesByPinyin,
  isBeverageFoodItem,
  resolveFoodBrand,
} from '../src/data/foodDatabase';
import {
  FOOD_SHARD_COUNT,
  normalizeCatalogFoodNameKey,
  unpackShardRows,
} from '../src/services/foodCatalogLoader';

const OUT_DIR = path.resolve(process.cwd(), 'public/food-data');
const MANIFEST_PATH = path.join(OUT_DIR, 'manifest.json');
const BUDGET_MANIFEST_GZIP = 120 * 1024;

function main() {
  const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8')) as FoodCatalogManifest;

  const coreIds = new Set<string>();
  const coreNames = new Set<string>();
  for (const it of BUILTIN_FOOD_DB) {
    coreIds.add(it.id);
    const nk = normalizeCatalogFoodNameKey(it.name);
    if (nk) coreNames.add(nk);
  }

  const aliasByBrand = new Map<string, string[]>();
  for (const tuple of [...manifest.stores, ...manifest.brands]) {
    if (tuple[5] && tuple[5].length > 0) aliasByBrand.set(tuple[0], tuple[5]);
  }

  const drinkMeta = new Map<
    string,
    { brand: string; count: number; minKcal: number; maxKcal: number; shardId: number }
  >();

  let totalShardDrinks = 0;
  for (let sid = 0; sid < FOOD_SHARD_COUNT; sid++) {
    const filePath = path.join(OUT_DIR, 'shards', `s-${String(sid).padStart(2, '0')}.json`);
    if (!fs.existsSync(filePath)) continue;
    const shard = JSON.parse(fs.readFileSync(filePath, 'utf8')) as CompactShardFile;
    const items = unpackShardRows(shard);
    for (const it of items) {
      if (!isBeverageFoodItem(it)) continue;
      if (coreIds.has(it.id)) continue;
      const nk = normalizeCatalogFoodNameKey(it.name);
      if (nk && coreNames.has(nk)) continue;
      const brand = resolveFoodBrand(it);
      if (!brand) continue;
      totalShardDrinks += 1;
      const kcal = it.per100g.kcal;
      const prev = drinkMeta.get(brand);
      if (prev) {
        prev.count += 1;
        if (kcal < prev.minKcal) prev.minKcal = kcal;
        if (kcal > prev.maxKcal) prev.maxKcal = kcal;
      } else {
        drinkMeta.set(brand, {
          brand,
          count: 1,
          minKcal: kcal,
          maxKcal: kcal,
          shardId: sid,
        });
      }
    }
  }

  const drinkBrands: CompactBrandSummary[] = Array.from(drinkMeta.values())
    .map((m): CompactBrandSummary => {
      const aliases = aliasByBrand.get(m.brand);
      return aliases && aliases.length > 0
        ? [m.brand, m.count, m.minKcal, m.maxKcal, m.shardId, aliases]
        : [m.brand, m.count, m.minKcal, m.maxKcal, m.shardId];
    })
    .sort((a, b) => compareFoodNamesByPinyin(a[0], b[0]));

  const nextManifest: FoodCatalogManifest = {
    ...manifest,
    drinkBrands,
  };
  const json = JSON.stringify(nextManifest);
  const rawBuf = Buffer.from(json, 'utf8');
  const gzBuf = zlib.gzipSync(rawBuf, { level: 9 });
  fs.writeFileSync(MANIFEST_PATH, rawBuf);

  console.log(
    `Updated manifest.drinkBrands: ${drinkBrands.length} brands, ${totalShardDrinks} shard beverages`
  );
  console.log(
    `manifest.json raw=${(rawBuf.byteLength / 1024).toFixed(1)} KB, gzip=${(gzBuf.byteLength / 1024).toFixed(1)} KB (budget <= 120 KB)`
  );
  if (gzBuf.byteLength > BUDGET_MANIFEST_GZIP) {
    process.exitCode = 1;
    throw new Error(`manifest.json gzip ${(gzBuf.byteLength / 1024).toFixed(1)} KB exceeded 120 KB`);
  }
}

main();
