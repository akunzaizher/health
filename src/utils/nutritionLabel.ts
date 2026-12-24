import type { FoodItem, NutritionPer100g } from '../types/health';
import { getFoodSubCategory } from '../data/foodDatabase';
import {
  OFFICIAL_NUTRITION_EXT_BY_ID,
  OFFICIAL_NUTRITION_EXT_BY_NAME_PATTERNS,
} from '../data/nutritionExtOfficial';
import { kcalToKj, round1 } from './nutrition';
import { resolveServingUnit, type ServingUnit } from './servingCopy';

/**
 * China GB 28050-2025 Nutrient Reference Values (NRV).
 * transFat and sugar do not have NRV targets under GB 28050-2025.
 */
export const GB28050_NRV = {
  energyKj: 8400,
  proteinG: 60,
  fatG: 60,
  saturatedFatG: 20,
  carbsG: 300,
  sodiumMg: 2000,
} as const;

export function calcNrvPct(amount: number, nrv: number): number {
  if (!Number.isFinite(amount) || !Number.isFinite(nrv) || nrv <= 0) return 0;
  return Math.round((Math.max(0, amount) / nrv) * 100);
}

export interface NutritionFactRow {
  key: 'energy' | 'protein' | 'fat' | 'saturatedFat' | 'transFat' | 'carbs' | 'sugar' | 'sodium';
  label: string;
  amountText: string;
  nrvPctText: string;
  indent?: boolean;
}

export interface ResolvedNutritionFacts {
  unit: ServingUnit;
  per100Label: '每100g' | '每100ml';
  values: {
    kj: number;
    kcal: number;
    protein: number;
    fat: number;
    saturatedFat: number;
    transFat: number;
    carbs: number;
    sugar: number;
    sodiumMg: number;
  };
  rows: NutritionFactRow[];
}

function estimateSatTransSugar(
  item: FoodItem,
  fat: number,
  carbs: number
): { saturatedFat: number; transFat: number; sugar: number } {
  const sub = getFoodSubCategory(item);
  const name = item.name;
  const isZeroSugar = /无糖|零糖|0糖|0卡|不另加糖|纯水|白开水|凉白开|矿泉水|纯净水|天然水|蒸馏水/.test(name);

  let satRatio = 0.25;
  let transRatio = 0;
  if (fat <= 0) {
    satRatio = 0;
    transRatio = 0;
  } else if (sub === '乳品' || /牛奶|鲜奶|酸奶|奶油|黄油|奶酪|芝士|冰淇淋|雪糕|生椰/.test(name)) {
    satRatio = /黄油|椰|生椰/.test(name) ? 0.65 : 0.6;
    transRatio = /黄油|奶酪|芝士|牛/.test(name) ? 0.03 : 0;
  } else if (sub === '肉禽' || /牛肉|猪肉|羊肉|培根|火腿|香肠|汉堡|牛排|炸鸡/.test(name)) {
    satRatio = /牛肉|羊肉|肥牛/.test(name) ? 0.42 : 0.34;
    transRatio = /牛肉|羊肉/.test(name) ? 0.02 : 0;
  } else if (sub === '海鲜') {
    satRatio = 0.22;
  } else if (sub === '饮料') {
    satRatio = /椰|奶茶|拿铁|乳/.test(name) ? 0.58 : 0.15;
  } else if (sub === '零食' || sub === '冰品') {
    satRatio = /薯片|饼干|曲奇|威化|巧克力|蛋糕|冰淇淋|雪糕/.test(name) ? 0.42 : 0.2;
  } else if (sub === '蔬菜' || sub === '水果' || sub === '蛋豆' || sub === '主食') {
    satRatio = 0.18;
  }

  let sugarRatio = 0.15;
  if (carbs <= 0 || isZeroSugar) {
    sugarRatio = 0;
  } else if (sub === '饮料') {
    sugarRatio = /可乐|雪碧|芬达|汽水|冰红茶|果茶|果汁|橙汁|桃汁|苹果汁|葡萄汁|奶茶|凉茶|脉动|宝矿力|柠檬茶/.test(name)
      ? 0.92
      : 0.75;
  } else if (sub === '乳品') {
    sugarRatio = /无糖|0蔗糖/.test(name) ? 0.55 : 0.85;
  } else if (sub === '水果') {
    sugarRatio = 0.78;
  } else if (sub === '蔬菜') {
    sugarRatio = 0.42;
  } else if (sub === '冰品') {
    sugarRatio = 0.72;
  } else if (sub === '零食') {
    sugarRatio = /薯片|玉米片|爆米花|锅巴|辣条|牛肉干|坚果|瓜子|海苔|花生/.test(name)
      ? 0.08
      : /糖|巧克力|果冻|蜜饯|果干/.test(name)
        ? 0.72
        : 0.42;
  } else if (sub === '主食') {
    sugarRatio = /米饭|面条|拉面|挂面|馒头|粉|米线|燕麦|意面|玉米|饺子/.test(name) ? 0.04 : 0.12;
  } else if (sub === '肉禽' || sub === '海鲜' || sub === '蛋豆') {
    sugarRatio = 0.1;
  }

  const saturatedFat = fat <= 0 ? 0 : Math.min(fat, round1(fat * satRatio));
  const transFat =
    fat <= 0 || transRatio <= 0
      ? 0
      : Math.min(round1(Math.max(0, fat - saturatedFat)), round1(fat * transRatio));
  const sugar = carbs <= 0 ? 0 : Math.min(carbs, round1(carbs * sugarRatio));

  return { saturatedFat, transFat, sugar };
}

function fmtNum(val: number): string {
  const r = round1(Math.max(0, val));
  return Number.isInteger(r) ? `${r}` : r.toFixed(1);
}

export function resolveNutritionFacts(
  item: FoodItem,
  per100gOverride?: NutritionPer100g
): ResolvedNutritionFacts {
  const src = per100gOverride ?? item.per100g;
  const unit = resolveServingUnit(item);
  const per100Label = unit === 'ml' ? '每100ml' : '每100g';

  const kcal = Math.max(0, round1(src.kcal));
  const kj =
    typeof src.kj === 'number' && Number.isFinite(src.kj) && src.kj >= 0
      ? Math.round(src.kj)
      : kcalToKj(kcal);
  const protein = Math.max(0, round1(src.protein));
  const fat = Math.max(0, round1(src.fat));
  const carbs = Math.max(0, round1(src.carbs));

  const byId = !per100gOverride ? OFFICIAL_NUTRITION_EXT_BY_ID[item.id] : undefined;
  const byPattern = !byId
    ? OFFICIAL_NUTRITION_EXT_BY_NAME_PATTERNS.find((entry) => entry.re.test(item.name))?.ext
    : undefined;
  const estimated = estimateSatTransSugar(item, fat, carbs);

  const rawSatFat =
    typeof src.saturatedFat === 'number' && Number.isFinite(src.saturatedFat)
      ? src.saturatedFat
      : (byId?.saturatedFat ?? byPattern?.saturatedFat ?? estimated.saturatedFat);
  const rawTransFat =
    typeof src.transFat === 'number' && Number.isFinite(src.transFat)
      ? src.transFat
      : (byId?.transFat ?? byPattern?.transFat ?? estimated.transFat);
  const rawSugar =
    typeof src.sugar === 'number' && Number.isFinite(src.sugar)
      ? src.sugar
      : (byId?.sugar ?? byPattern?.sugar ?? estimated.sugar);

  const saturatedFat = fat <= 0 ? 0 : Math.min(fat, Math.max(0, round1(rawSatFat)));
  const maxTrans = Math.max(0, round1(fat - saturatedFat));
  const transFat = fat <= 0 ? 0 : Math.min(maxTrans, Math.max(0, round1(rawTransFat)));
  const sugar = carbs <= 0 ? 0 : Math.min(carbs, Math.max(0, round1(rawSugar)));

  const sodiumMg =
    typeof src.sodiumMg === 'number' && Number.isFinite(src.sodiumMg) && src.sodiumMg >= 0
      ? Math.round(src.sodiumMg)
      : Math.max(0, Math.round(byId?.sodiumMg ?? byPattern?.sodiumMg ?? 0));

  const rows: NutritionFactRow[] = [
    {
      key: 'energy',
      label: '能量',
      amountText: `${kj} kJ (${fmtNum(kcal)} kcal)`,
      nrvPctText: `${calcNrvPct(kj, GB28050_NRV.energyKj)}%`,
    },
    {
      key: 'protein',
      label: '蛋白质',
      amountText: `${fmtNum(protein)} g`,
      nrvPctText: `${calcNrvPct(protein, GB28050_NRV.proteinG)}%`,
    },
    {
      key: 'fat',
      label: '脂肪',
      amountText: `${fmtNum(fat)} g`,
      nrvPctText: `${calcNrvPct(fat, GB28050_NRV.fatG)}%`,
    },
    {
      key: 'saturatedFat',
      label: '— 饱和脂肪',
      amountText: `${fmtNum(saturatedFat)} g`,
      nrvPctText: `${calcNrvPct(saturatedFat, GB28050_NRV.saturatedFatG)}%`,
      indent: true,
    },
    {
      key: 'transFat',
      label: '— 反式脂肪(酸)',
      amountText: `${fmtNum(transFat)} g`,
      nrvPctText: '—',
      indent: true,
    },
    {
      key: 'carbs',
      label: '碳水化合物',
      amountText: `${fmtNum(carbs)} g`,
      nrvPctText: `${calcNrvPct(carbs, GB28050_NRV.carbsG)}%`,
    },
    {
      key: 'sugar',
      label: '— 糖',
      amountText: `${fmtNum(sugar)} g`,
      nrvPctText: '—',
      indent: true,
    },
    {
      key: 'sodium',
      label: '钠',
      amountText: `${sodiumMg} mg`,
      nrvPctText: `${calcNrvPct(sodiumMg, GB28050_NRV.sodiumMg)}%`,
    },
  ];

  return {
    unit,
    per100Label,
    values: {
      kj,
      kcal,
      protein,
      fat,
      saturatedFat,
      transFat,
      carbs,
      sugar,
      sodiumMg,
    },
    rows,
  };
}
