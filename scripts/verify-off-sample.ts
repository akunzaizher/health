/**
 * 抽样联网核对 catalogOnline10k 中带条码条目与 Open Food Facts 官方记录的一致性。
 * 运行：node --import ./scripts/register-ts-loader.mjs scripts/verify-off-sample.ts [样本数] [输出json]
 */
import { CATALOG_ONLINE_10K } from './catalog-pipeline/legacyOnlineSeeds.ts';
import { writeFileSync } from 'node:fs';

const N = Number(process.argv[2] ?? 300);
const OUT = process.argv[3] ?? 'off-sample.json';
const withCode = CATALOG_ONLINE_10K.filter((x) => x.barcode);
// 确定性抽样（等距），便于复现
const step = Math.max(1, Math.floor(withCode.length / N));
const sample = withCode.filter((_, i) => i % step === 0).slice(0, N);

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const results: any[] = [];
let ok = 0;
let mismatch = 0;
let missing = 0;

for (const item of sample) {
  const url = `https://world.openfoodfacts.org/api/v2/product/${item.barcode}?fields=product_name,product_name_zh,brands,nutriments,categories_tags`;
  let rec: any = null;
  for (let attempt = 0; attempt < 3 && !rec; attempt++) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'VitalLiteHealth-audit/0.1 (local audit)' } });
      if (res.status === 429) { await sleep(5000); continue; }
      rec = await res.json();
    } catch {
      await sleep(1500);
    }
  }
  const n = rec?.product?.nutriments;
  if (!n || n['energy-kcal_100g'] == null) {
    missing++;
    results.push({ id: item.id, name: item.name, barcode: item.barcode, status: 'missing' });
  } else {
    const off = {
      kcal: Number(n['energy-kcal_100g']),
      protein: Number(n.proteins_100g ?? 0),
      carbs: Number(n.carbohydrates_100g ?? 0),
      fat: Number(n.fat_100g ?? 0),
      sodiumMg: Math.round(Number(n.sodium_100g ?? 0) * 1000),
    };
    const p = item.per100g;
    const diffs: string[] = [];
    const tol = (a: number, b: number, abs: number, rel: number) => Math.abs(a - b) <= Math.max(abs, Math.abs(b) * rel);
    if (!tol(p.kcal, off.kcal, 5, 0.05)) diffs.push(`kcal ${p.kcal}→${off.kcal}`);
    if (!tol(p.protein, off.protein, 0.6, 0.08)) diffs.push(`P ${p.protein}→${off.protein}`);
    if (!tol(p.carbs, off.carbs, 0.6, 0.08)) diffs.push(`C ${p.carbs}→${off.carbs}`);
    if (!tol(p.fat, off.fat, 0.6, 0.08)) diffs.push(`F ${p.fat}→${off.fat}`);
    if (!tol(p.sodiumMg ?? 0, off.sodiumMg, 15, 0.1)) diffs.push(`Na ${p.sodiumMg}→${off.sodiumMg}`);
    if (diffs.length) mismatch++; else ok++;
    results.push({
      id: item.id,
      name: item.name,
      barcode: item.barcode,
      offName: rec.product.product_name_zh || rec.product.product_name,
      offCats: (rec.product.categories_tags ?? []).slice(-3),
      status: diffs.length ? 'mismatch' : 'ok',
      diffs,
      off,
    });
  }
  await sleep(650);
}

writeFileSync(OUT, JSON.stringify({ total: sample.length, ok, mismatch, missing, results }, null, 1), 'utf8');
console.log(`样本 ${sample.length}：一致 ${ok}，不一致 ${mismatch}，OFF 无营养记录 ${missing}`);
