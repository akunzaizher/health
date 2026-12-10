import type {
  FoodFlavorVariant,
  FoodItem,
  NutritionPer100g,
  ServingRecommendation,
} from '../types/health';
import { getFoodSubCategory } from '../data/foodDatabase';

export type ServingUnit = 'g' | 'ml';

export function resolveServingUnit(
  item: Pick<
    FoodItem,
    'id' | 'name' | 'category' | 'subCategory' | 'servingHint' | 'isSnack' | 'libraryCategory' | 'brand'
  > & { per100g?: Pick<NutritionPer100g, 'kcal'> }
): ServingUnit {
  const hint = item.servingHint ?? '';
  const name = item.name;
  const kcal = item.per100g?.kcal ?? 0;

  // 份量明确以 ml / 毫升计量时按液体计（如「1盒250ml」「1颗冲调250ml」）
  if (/(?:ml|毫升)/i.test(hint)) return 'ml';
  // 份量明确以克 / 颗粒块片计量（如「3颗约12g」「1杯180g」）的一律按固体计
  if (
    /\d\s*(?:g|克)(?![a-z])/i.test(hint) ||
    (/颗|粒|块|片|根|个|条|只|包|袋/.test(hint) && !/杯|瓶|罐|盒|冲调|冲泡/.test(hint))
  ) {
    return 'g';
  }
  // 干粉 / 冲调预混料 / 茶叶 / 胶囊 / 咖啡豆等未冲调干品按克计（排除「粉色」「粉红」颜色词）
  if (
    /(?:粉(?!色|红)|固体饮料|茶叶|茶包|胶囊|咖啡豆|挂耳|预混料|混合物|三合一|奶茶溶|干品|（干）|\(干\))/.test(name) &&
    !/(?:冲调|冲泡)/.test(hint)
  ) {
    return 'g';
  }
  // 固态乳制品与高热量零食/糖巧/烘焙绝对不按 ml 计（排除茶饮中的「芝士奶盖」「芝芝」「去芝士」）
  if (
    /奶酪|(?<!去)芝士(?!奶盖|葡萄|莓莓|桃桃|草莓|拿铁)|干酪|乳酪|黄油|奶粉|蛋白粉|奶片|奶贝|凝固|老酸奶|酸奶杯|希腊酸奶|酸奶块|冻干|酸奶油|布丁|双皮奶|硬糖|软糖|奶糖|(?<!无|0|零|低|少)糖果|棒棒糖|口香糖|薄荷糖|饼干|曲奇|威化|薯片|蛋糕|面包|沙拉|热狗|便当/.test(
      name
    ) &&
    !/(?:奶茶|拿铁|奶盖|果茶|四季春|乌龙|绿茶|红茶|饮|饮品|饮料)$/.test(
      name.replace(/[（(][^）)]*[）)]$/, '').trim()
    )
  ) {
    return 'g';
  }
  // 物理能量密度兜底：除烈酒、浓缩糖浆、液态奶油、炼乳与食用油外，>= 180 kcal/100g 绝非即饮液体
  if (
    kcal >= 180 &&
    !/(?:酒|威士忌|伏特加|朗姆|白兰地|白酒|清酒|烧酒|梅酒|炼乳|稀奶油|淡奶油|鲜奶油|椰浆|浓缩|糖浆|西罗普|油$)/.test(name)
  ) {
    return 'g';
  }

  const sub = getFoodSubCategory(item as FoodItem);
  if (sub === '饮料') return 'ml';
  if (
    sub === '乳品' &&
    /牛奶|鲜奶|牛乳|纯奶|酸奶(?!油)|发酵乳|酪乳|豆浆|豆奶|燕麦奶|椰奶|杏仁奶|核桃乳|核桃露|杏仁露|巴旦木露|椰乳|养乐多|乳酸菌|益力多|奶昔|饮|奶$|乳$|露$/.test(
      name
    ) &&
    !/奶酪|芝士|干酪|乳酪|黄油|奶粉|蛋白粉|奶片|奶贝|凝固|老酸奶|酸奶杯|希腊酸奶|酸奶块|冻干|酸奶油|布丁/.test(name)
  ) {
    return 'ml';
  }
  return 'g';
}

/**
 * 从 servingHint（如 "1小碗150g"、"1个约50g"、"1盒250ml"）提取纯量词前缀（"1小碗"、"1个"、"1盒"），
 * 避免与克重数字重复拼接。
 */
export function extractCompactUnitPrefix(servingHint?: string): string | null {
  const raw = (servingHint ?? '').trim();
  if (!raw) return null;
  const cleaned = raw
    .replace(/约?\s*\d+(?:\.\d+)?\s*(?:g|克|ml|毫升)\s*$/i, '')
    .replace(/[（(][^）)]*\d+(?:\.\d+)?\s*(?:g|克|ml|毫升)[^）)]*[）)]\s*$/i, '')
    .replace(/可食部?|约$/g, '')
    .trim();
  if (!cleaned || cleaned.length > 8) return null;
  if (/^1份$/i.test(cleaned)) return null;
  return cleaned;
}

export interface FoodSingleServingView {
  grams: number;
  unit: ServingUnit;
  kcal: number;
  /** 食品库展开详情主文案，例如：单份约 1小碗（150g）· 174 kcal */
  primaryText: string;
  /** 仅当健康参考量明显低于单份规格时展示，例如：健康参考 30g · 160 kcal */
  healthyRefText?: string;
}

export function formatFoodSingleServing(
  item: FoodItem,
  flavor?: FoodFlavorVariant | null
): FoodSingleServingView {
  const grams = Math.max(1, Math.round(flavor?.defaultServingG ?? item.defaultServingG));
  const per100g = flavor?.per100g ?? item.per100g;
  const unit = resolveServingUnit(item);
  const kcal = Math.round((per100g.kcal * grams) / 100);
  const unitPrefix = !flavor ? extractCompactUnitPrefix(item.servingHint) : null;
  const spec = unitPrefix ? `${unitPrefix}（${grams}${unit}）` : `${grams}${unit}`;
  const primaryText = `单份约 ${spec} · ${kcal} kcal`;

  const rawHealthy = flavor?.intlHealthyServingG ?? item.intlHealthyServingG;
  let healthyRefText: string | undefined;
  if (
    typeof rawHealthy === 'number' &&
    Number.isFinite(rawHealthy) &&
    rawHealthy > 0 &&
    grams - rawHealthy >= 10
  ) {
    const healthyG = Math.round(rawHealthy);
    const healthyKcal = Math.round((per100g.kcal * healthyG) / 100);
    healthyRefText = `健康参考 ${healthyG}${unit} · ${healthyKcal} kcal`;
  }

  return {
    grams,
    unit,
    kcal,
    primaryText,
    healthyRefText,
  };
}

export interface ServingRecommendationDetailItem {
  text: string;
  emphasize?: boolean;
}

export interface ServingRecommendationView {
  headline: string;
  details: ServingRecommendationDetailItem[];
  limitingFactor: 'carb_slot' | 'daily_budget' | 'dietary' | 'none';
}

export function formatServingRecommendationView(params: {
  rec: ServingRecommendation;
  per100g: NutritionPer100g;
  baseGrams: number;
  baseRole: 'search' | 'scan' | 'edit';
  servingHint?: string;
}): ServingRecommendationView {
  const { rec, per100g, baseGrams, baseRole, servingHint } = params;
  const safeBaseG = Math.max(1, Math.round(baseGrams));

  if (rec.recommendedGrams <= 0) {
    const isCarbLimit = rec.slotCarbCapGrams === 0;
    return {
      headline: '本餐暂不建议食用',
      limitingFactor: isCarbLimit ? 'carb_slot' : 'daily_budget',
      details: [
        {
          text: isCarbLimit ? '本餐碳水额度已满，建议改选蛋白或蔬菜' : '今日热量余量不足',
          emphasize: true,
        },
      ],
    };
  }

  const recKcal = Math.round((per100g.kcal * rec.recommendedGrams) / 100);
  const headline = `本餐建议 ${rec.recommendedGrams}g · 约 ${recKcal} kcal`;

  const basePrefix = baseRole === 'search' ? extractCompactUnitPrefix(servingHint) : null;
  const baseLabel =
    baseRole === 'scan'
      ? `识别份量 ${safeBaseG}g`
      : baseRole === 'edit'
        ? `本次记录 ${safeBaseG}g`
        : basePrefix
          ? `常规1份 ${safeBaseG}g（${basePrefix}）`
          : `常规1份 ${safeBaseG}g`;

  const hasCarbCap = typeof rec.slotCarbCapGrams === 'number';
  const carbIsBottleneck =
    hasCarbCap &&
    rec.slotCarbCapGrams! <= rec.recommendedGrams &&
    rec.slotCarbCapGrams! < Math.min(rec.dailyBudgetGrams, rec.intlStandardGrams);

  const dailyIsBottleneck =
    !carbIsBottleneck &&
    rec.dailyBudgetGrams <= rec.recommendedGrams &&
    rec.dailyBudgetGrams < rec.intlStandardGrams;

  const limitingFactor: ServingRecommendationView['limitingFactor'] = carbIsBottleneck
    ? 'carb_slot'
    : dailyIsBottleneck
      ? 'daily_budget'
      : 'dietary';

  const details: ServingRecommendationDetailItem[] = [{ text: baseLabel }];

  if (carbIsBottleneck) {
    details.push({
      text: `本餐控糖上限 ${rec.slotCarbCapGrams}g`,
      emphasize: true,
    });
    if (rec.intlStandardGrams !== safeBaseG) {
      details.push({ text: `膳食建议 ${rec.intlStandardGrams}g` });
    }
  } else if (dailyIsBottleneck) {
    details.push({
      text: `今日余量上限 ${rec.dailyBudgetGrams}g`,
      emphasize: true,
    });
    if (rec.intlStandardGrams !== safeBaseG) {
      details.push({ text: `膳食建议 ${rec.intlStandardGrams}g` });
    }
  } else {
    if (rec.intlStandardGrams !== safeBaseG) {
      details.push({ text: `膳食建议 ${rec.intlStandardGrams}g` });
    }
    if (hasCarbCap && rec.slotCarbCapGrams! <= rec.dailyBudgetGrams) {
      details.push({ text: `本餐控糖上限 ${rec.slotCarbCapGrams}g` });
    } else {
      details.push({ text: `今日余量 ${rec.dailyBudgetGrams}g` });
    }
  }

  return {
    headline,
    details: details.slice(0, 3),
    limitingFactor,
  };
}
