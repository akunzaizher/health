import type {
  BowelFeeling,
  CountryCode,
  DailyBodyMetric,
  FoodLogEntry,
  StoolColor,
  StoolForm,
} from '../types/health';
import { getNationalDailyTargets } from '../data/countries';
import { shiftDateStr } from './nutrition';

export const STOOL_FORM_META: Record<
  StoolForm,
  { label: string; desc: string; severity: 'normal' | 'mild' | 'alert' }
> = {
  hard_lumps: {
    label: '偏干结',
    desc: '颗粒状或质地偏硬，行便稍滞',
    severity: 'mild',
  },
  ideal_smooth: {
    label: '成形润泽',
    desc: '形态匀称光滑，软硬适度',
    severity: 'normal',
  },
  soft_mushy: {
    label: '偏松软',
    desc: '糊状或边缘松散，略有不实',
    severity: 'mild',
  },
  watery: {
    label: '水样稀薄',
    desc: '清稀不成形，水分偏多',
    severity: 'alert',
  },
};

export const STOOL_COLOR_META: Record<
  StoolColor,
  { label: string; swatch: string; isAbnormal: boolean }
> = {
  normal_brown: { label: '黄褐常色', swatch: '#8B6239', isAbnormal: false },
  greenish: { label: '偏青绿', swatch: '#56784B', isAbnormal: true },
  pale_clay: { label: '偏浅灰', swatch: '#B8B0A0', isAbnormal: true },
  dark_tarry: { label: '偏深黑', swatch: '#282524', isAbnormal: true },
  reddish: { label: '带暗红', swatch: '#A63A3A', isAbnormal: true },
};

export const BOWEL_FEELING_META: Record<BowelFeeling, string> = {
  comfortable: '舒畅无碍',
  bloated: '略有腹胀',
  cramping: '轻度腹痛',
  straining: '行便费力',
  urgent: '急迫频繁',
};

export interface ToiletDailyRecommendation {
  urinationMin: number;
  urinationMax: number;
  bowelMinToday: number;
  bowelMaxToday: number;
  baselineBowelText: string;
  dynamicNote: string;
  guidelineSource: string;
  daysSinceLastBowel: number | null;
}

/**
 * 按 5 国最新消化与泌尿学分龄标准（Rome IV / WGO / AAP / NHS / 中华医学会消化病学分会 / 日本慢性便秘症诊疗指南 2023 / KSNM）
 * 自动计算每日推荐排尿与排便频次，并支持跨日动态调整（如每 2 日 1 次节律下，前日已畅排则次日推荐下限可为 0）。
 */
export function getToiletDailyRecommendation(
  countryCode: CountryCode,
  age: number,
  selectedDate: string,
  bodyMetrics: Record<string, DailyBodyMetric>
): ToiletDailyRecommendation {
  const safeAge = Math.max(1, age || 25);

  const guidelineSourceMap: Record<CountryCode, string> = {
    CN: '中华医学会消化/泌尿学共识 · Rome IV 分龄标准',
    US: '美国 AGA / AAP / AUA 最新消化与排尿指南',
    GB: '英国 NHS / BSG 肠道与泌尿健康参考',
    JP: '日本消化器病学会 2023 指南 · JUA 参考',
    KR: '韩国消化器病学会 (KSNM) · KUA 分龄参考',
  };

  // 1. 排尿每日推荐区间
  let urinationMin = 4;
  let urinationMax = 7;
  if (safeAge <= 3) {
    urinationMin = 6;
    urinationMax = 10;
  } else if (safeAge <= 6) {
    urinationMin = 5;
    urinationMax = 8;
  } else if (safeAge <= 14) {
    urinationMin = 5;
    urinationMax = 7;
  } else if (safeAge >= 65) {
    urinationMin = 5;
    urinationMax = 8;
  } else if (countryCode === 'US' || countryCode === 'GB') {
    urinationMin = 5;
    urinationMax = 8;
  }

  // 2. 检查此前 4 日排便记录（用于跨日动态推荐）
  let daysSinceLastBowel: number | null = null;
  let yesterdayBowelCount = 0;
  for (let offset = 1; offset <= 4; offset++) {
    const dStr = shiftDateStr(selectedDate, -offset);
    const cnt = bodyMetrics[dStr]?.bowelLogs?.length ?? 0;
    if (offset === 1) yesterdayBowelCount = cnt;
    if (cnt > 0 && daysSinceLastBowel === null) {
      daysSinceLastBowel = offset;
    }
  }

  // 3. 分龄基础排便节律 + 跨日动态计算
  if (safeAge <= 3) {
    return {
      urinationMin,
      urinationMax,
      bowelMinToday: yesterdayBowelCount >= 2 ? 1 : 1,
      bowelMaxToday: 2,
      baselineBowelText: '每日 1–2 次',
      dynamicNote:
        yesterdayBowelCount >= 1
          ? '幼儿消化代谢较快，今日保持 1–2 次柔软成形排便为宜。'
          : '昨日未记录排便，今日宜关注温水与蔬果泥摄入，促成 1–2 次舒畅排便。',
      guidelineSource: guidelineSourceMap[countryCode],
      daysSinceLastBowel,
    };
  }

  if (safeAge <= 6) {
    const minToday = yesterdayBowelCount >= 1 ? 0 : 1;
    return {
      urinationMin,
      urinationMax,
      bowelMinToday: minToday,
      bowelMaxToday: 2,
      baselineBowelText: '每日 1 次（每周 5–7 次）',
      dynamicNote:
        yesterdayBowelCount >= 1
          ? '昨日已有排便，今日推荐 0–2 次，保持温和饮水与蔬果即可。'
          : '昨日未见排便记录，今日建议促成 1 次自然排便，避免憋便。',
      guidelineSource: guidelineSourceMap[countryCode],
      daysSinceLastBowel,
    };
  }

  if (safeAge >= 65) {
    // 老年期肠道蠕动自然放缓：每 2 日 1 次至每日 1 次皆属常度
    const minToday = yesterdayBowelCount >= 1 ? 0 : 1;
    return {
      urinationMin,
      urinationMax,
      bowelMinToday: minToday,
      bowelMaxToday: 1,
      baselineBowelText: '每 2 日 1 次 至 每日 1 次',
      dynamicNote:
        yesterdayBowelCount >= 1
          ? '按老年期每两日一次至每日一次的稳健节律，昨日已有畅排，今日推荐 0–1 次，若无便意亦属常度。'
          : daysSinceLastBowel === 2
            ? '距上次排便已隔一日，今日推荐 1 次，可晨起饮温水并适度缓行助运化。'
            : '近两日未见排便记录，今日宜重点关注饮水、润肠蔬果与腹部轻揉，争取舒畅排便 1 次。',
      guidelineSource: guidelineSourceMap[countryCode],
      daysSinceLastBowel,
    };
  }

  // 7–64 岁（学龄/青少年/成年）：罗马 IV 国际标准「每 2 日 1 次（每周≥3次）至 每日 2 次」
  const minToday = yesterdayBowelCount >= 1 ? 0 : 1;
  return {
    urinationMin,
    urinationMax,
    bowelMinToday: minToday,
    bowelMaxToday: 2,
    baselineBowelText: '每 2 日 1 次 至 每日 2 次',
    dynamicNote:
      yesterdayBowelCount >= 1
        ? '昨日已有畅排，依当前国家分龄标准，今日排便推荐 0–2 次，即便今日未排亦属正常节律，无需勉强。'
        : daysSinceLastBowel === 2
          ? '昨日未排便，今日推荐 1 次；保持充足饮水与绿叶蔬食有助于肠道自然节律。'
          : '近期连续未见排便记录，今日建议优先补足温水、膳食纤维并适度步行，促成 1 次舒畅排便。',
    guidelineSource: guidelineSourceMap[countryCode],
    daysSinceLastBowel,
  };
}

export interface ToiletHealthAssessment {
  level: 'calm' | 'mild' | 'attention' | 'medical';
  title: string;
  summary: string;
  dietCorrelation?: string;
  advice: string;
}

const COLD_RAW_PATTERN =
  /冰淇淋|雪糕|刺身|生蚝|冷面|冰|西瓜|梨|沙拉|气泡水|啤酒|微醺|椰子水|生食|海鲜/;
const SPICY_GREASY_PATTERN =
  /辣|火鸡面|辣条|魔芋爽|麻辣|水煮|火锅|烧烤|羊肉串|回锅肉|炸鸡|薯片|薯条|油条|锅包肉|烤鸭|五花肉|泡面|方便面/;
const DAIRY_SUGAR_PATTERN =
  /牛奶|酸奶|芝士|奶酪|奶茶|拿铁|可乐|雪碧|芬达|汽水|甜品|蛋糕|巧克力/;
const RED_PIGMENT_PATTERN = /火龙果|红心|甜菜|西瓜|草莓|番茄|西红柿|红椒|辣/;
const DARK_PIGMENT_PATTERN = /黑米|黑豆|木耳|桑葚|奥利奥|黑巧|猪肝|鸭血|蓝莓|紫菜|海带/;
const GREEN_PIGMENT_PATTERN = /菠菜|西兰花|油菜|空心菜|生菜|油麦菜|菜心|芥蓝|抹茶|青椒|绿豆/;
const FIBER_RICH_PATTERN =
  /西兰花|菠菜|生菜|白菜|油菜|芹菜|韭菜|芦笋|秋葵|木耳|香菇|燕麦|杂粮|糙米|藜麦|红薯|紫薯|玉米|山药|火龙果|猕猴桃|西梅|苹果|梨|豆/;

function findMatchingFoods(foods: FoodLogEntry[], pattern: RegExp): string[] {
  const hits: string[] = [];
  const seen = new Set<string>();
  for (const f of foods) {
    if (pattern.test(f.name) && !seen.has(f.name)) {
      seen.add(f.name);
      hits.push(f.name);
    }
  }
  return hits.slice(0, 3);
}

/**
 * 结合当日与前日饮食/零食记录、饮水量及如厕频次、形态、色泽与体感，
 * 给出儒雅、克制、具有临床参考价值的综合肠道与泌尿评定。
 */
export function assessToiletAndDietHealth(params: {
  countryCode: CountryCode;
  gender: 'male' | 'female';
  age: number;
  selectedDate: string;
  bodyMetrics: Record<string, DailyBodyMetric>;
  dayFoods: FoodLogEntry[];
  prevDayFoods: FoodLogEntry[];
}): ToiletHealthAssessment {
  const { countryCode, gender, age, selectedDate, bodyMetrics, dayFoods, prevDayFoods } = params;
  const todayMetric = bodyMetrics[selectedDate];
  const bowelLogs = todayMetric?.bowelLogs ?? [];
  const urinationCount = todayMetric?.urinationCount ?? 0;
  const waterMl = todayMetric?.waterMl ?? 0;
  const rec = getToiletDailyRecommendation(countryCode, age, selectedDate, bodyMetrics);
  const nationalTargets = getNationalDailyTargets(countryCode, gender, age);

  const recentFoods = [...dayFoods, ...prevDayFoods];
  const hasLateNight = recentFoods.some((f) => f.mealType === 'late_night');
  const hasHeavySnacks =
    recentFoods.filter((f) => f.mealType === 'snack').length >= 2;

  const coldFoods = findMatchingFoods(recentFoods, COLD_RAW_PATTERN);
  const spicyFoods = findMatchingFoods(recentFoods, SPICY_GREASY_PATTERN);
  const dairyFoods = findMatchingFoods(recentFoods, DAIRY_SUGAR_PATTERN);
  const redPigments = findMatchingFoods(recentFoods, RED_PIGMENT_PATTERN);
  const darkPigments = findMatchingFoods(recentFoods, DARK_PIGMENT_PATTERN);
  const greenPigments = findMatchingFoods(recentFoods, GREEN_PIGMENT_PATTERN);
  const fiberFoods = findMatchingFoods(dayFoods, FIBER_RICH_PATTERN);

  const looseCount = bowelLogs.filter(
    (b) => b.form === 'watery' || b.form === 'soft_mushy'
  ).length;
  const wateryCount = bowelLogs.filter((b) => b.form === 'watery').length;
  const hardCount = bowelLogs.filter((b) => b.form === 'hard_lumps').length;
  const hasCrampingOrUrgent = bowelLogs.some(
    (b) => b.feeling === 'cramping' || b.feeling === 'urgent'
  );
  const hasStraining = bowelLogs.some((b) => b.feeling === 'straining');

  const hasRed = bowelLogs.some((b) => b.color === 'reddish');
  const hasDark = bowelLogs.some((b) => b.color === 'dark_tarry');
  const hasPale = bowelLogs.some((b) => b.color === 'pale_clay');
  const hasGreen = bowelLogs.some((b) => b.color === 'greenish');

  // 1. 最高优先级：色泽警示（排除常见食物染色后提示就医）
  if (hasPale) {
    return {
      level: 'medical',
      title: '色泽偏浅 · 建议留意消化道检查',
      summary:
        '今日排便色泽呈现偏浅灰或陶土色调，通常与胆汁排泄或脂肪吸收节律改变有关。',
      advice:
        '若连续两日仍见色泽偏浅，或伴随乏力、上腹闷胀，建议及早前往消化内科做肝胆与粪便常规检查，以策万全。',
    };
  }

  if (hasDark) {
    const pigmentNote =
      darkPigments.length > 0
        ? `近期饮食中包含「${darkPigments.join('、')}」等深色食材，可能造成色泽加深。`
        : '近期饮食中未见明显的深色食材（如动物血、黑米、木耳、桑葚等）。';
    return {
      level: darkPigments.length > 0 ? 'attention' : 'medical',
      title: darkPigments.length > 0 ? '色泽偏深 · 请先鉴别食材影响' : '色泽异常警示 · 建议及时就医',
      summary:
        darkPigments.length > 0
          ? '今日排便偏深黑，需区分是食物天然色素或铁质所致，抑或消化道隐患。'
          : '今日排便呈深黑或柏油样色泽，在未进食深色食材或铁剂的前提下，需高度警惕上消化道隐性出血可能。',
      dietCorrelation: pigmentNote,
      advice:
        darkPigments.length > 0
          ? '建议停食上述深色食物观察 1–2 日；若色泽仍黑亮发黏或伴头晕心悸，请立即就医检查。'
          : '请勿轻视，建议尽快前往医院消化内科完成粪便隐血检测，切忌自行拖延。',
    };
  }

  if (hasRed) {
    const pigmentNote =
      redPigments.length > 0
        ? `注意到您近期食用了「${redPigments.join('、')}」，其中天然色素偶尔会导致排便色泽偏红。`
        : '近期餐食中未见红心火龙果、甜菜等易染色果蔬。';
    return {
      level: redPigments.length > 0 ? 'attention' : 'medical',
      title: redPigments.length > 0 ? '色泽带红 · 先辨果蔬染色' : '色泽带红警示 · 建议尽快排查',
      summary:
        redPigments.length > 0
          ? '排便色泽略带红意，建议先结合近期果蔬摄入辨别是否为天然色素残留。'
          : '排便出现暗红或鲜红色泽，需警惕下消化道黏膜损伤、痔疮或炎症等因素。',
      dietCorrelation: pigmentNote,
      advice:
        redPigments.length > 0
          ? '若下次排便恢复黄褐常色则无需挂怀；若持续见红或伴有不适，请尽早就诊。'
          : '建议饮食保持清淡温润，并尽早至医院消化科或肛肠科进行规范检查。',
    };
  }

  // 2. 急性肠胃不适 / 饮食欠妥（一日多次排便 + 稀薄/松软）
  if (
    (bowelLogs.length >= 3 && looseCount >= 1) ||
    wateryCount >= 2 ||
    (wateryCount >= 1 && hasCrampingOrUrgent)
  ) {
    const triggers: string[] = [];
    if (coldFoods.length > 0) triggers.push(`偏生冷之物（${coldFoods.join('、')}）`);
    if (spicyFoods.length > 0) triggers.push(`辛辣油腻食品（${spicyFoods.join('、')}）`);
    if (dairyFoods.length > 0) triggers.push(`乳品或含糖饮品（${dairyFoods.join('、')}）`);
    if (hasLateNight) triggers.push('夜间进食宵夜');
    if (hasHeavySnacks) triggers.push('多项零食叠加');

    const severe = wateryCount >= 3 || (bowelLogs.length >= 4 && wateryCount >= 2);
    return {
      level: severe ? 'medical' : 'attention',
      title: severe ? '频次偏多且水样稀薄 · 谨防急性肠胃炎' : '脾胃失和 · 疑似饮食欠妥或受凉',
      summary: `今日排便已达 ${bowelLogs.length} 次${wateryCount > 0 ? '且呈水样稀薄' : '且质地偏松软'}，提示肠道蠕动亢进、吸收受扰，多见于饮食欠洁、受凉或轻度胃肠不适。`,
      dietCorrelation:
        triggers.length > 0
          ? `结合近两日餐食记录，检测到您摄入了${triggers.join('、')}，很可能是此次脾胃不适的诱因。`
          : '近期记录中暂未见明显刺激性食物，亦需留意食材鲜度、腹部受寒或季节性胃肠病毒影响。',
      advice: severe
        ? '当前失水风险较高，建议少量多次饮用温淡盐水或口服补液盐，暂以清粥养胃；若伴发热或明日未见缓解，请及时就医。'
        : '今日宜停食生冷、辛辣及乳制品，改以温热白粥、蒸苹果或清淡面汤调养，并注意补足温水与腹部保暖。',
    };
  }

  // 3. 肠道滞涩 / 偏便秘倾向（连续多日未排，或干结费力）
  const consecutiveEmpty =
    bowelLogs.length === 0 && rec.daysSinceLastBowel === null && Object.keys(bodyMetrics).length >= 3;
  if (hardCount > 0 || hasStraining || consecutiveEmpty) {
    const waterLow = waterMl < nationalTargets.waterMl * 0.6;
    const fiberLow = dayFoods.length > 0 && fiberFoods.length === 0;
    const reasons: string[] = [];
    if (waterLow) reasons.push(`今日饮水偏少（${waterMl}/${nationalTargets.waterMl} ml）`);
    if (fiberLow) reasons.push('当日餐食中绿叶时蔬与全谷杂粮略显不足');
    if (spicyFoods.length > 0) reasons.push(`摄入了偏燥热食品（${spicyFoods.join('、')}）`);

    return {
      level: 'mild',
      title: '肠道略显滞涩 · 偏便秘倾向',
      summary:
        hardCount > 0 || hasStraining
          ? '今日排便质地偏干结或略感费力，提示肠道津液不足、传输节律偏缓。'
          : '近期连续多日未记录排便，肠道推进节奏偏慢，需防范轻度滞涩。',
      dietCorrelation:
        reasons.length > 0
          ? `饮食关联：${reasons.join('，')}。`
          : '建议核查近期久坐时长、作息节律及膳食纤维摄入是否充足。',
      advice:
        '建议分次补足温开水，餐食中添入菠菜、西兰花、火龙果、西梅或燕麦杂粮，并保持每日适度健走以助肠道运化。',
    };
  }

  // 4. 轻度波动（单次偏软 / 偏青绿 / 排尿偏少或偏频）
  if (looseCount > 0 || hasGreen) {
    const corrParts: string[] = [];
    if (hasGreen && greenPigments.length > 0) {
      corrParts.push(`近期食用了「${greenPigments.join('、')}」，绿叶叶绿素可使色泽略偏青绿`);
    }
    if (coldFoods.length > 0 || spicyFoods.length > 0) {
      const list = [...coldFoods, ...spicyFoods].slice(0, 3);
      corrParts.push(`餐食含「${list.join('、')}」，可能令肠蠕动稍快`);
    }
    return {
      level: 'mild',
      title: '节律轻微波动 · 温和调养即可',
      summary: hasGreen
        ? '今日排便色泽略偏青绿或质地稍软，多与绿叶蔬食摄入或肠蠕动偏快有关。'
        : '今日偶见一次质地偏松软，尚在可控范围，多属一过性消化波动。',
      dietCorrelation: corrParts.length > 0 ? corrParts.join('；') + '。' : undefined,
      advice: '晚间饮食宜温热清淡，减少冰饮与油腻零食，观察次日即可恢复匀称。',
    };
  }

  // 5. 排尿节律观察
  if (urinationCount > rec.urinationMax + 2) {
    return {
      level: 'mild',
      title: '排尿频次偏密 · 留意饮水与作息',
      summary: `今日已记录排尿 ${urinationCount} 次，略高于当前分龄参考区间（${rec.urinationMin}–${rec.urinationMax} 次）。`,
      dietCorrelation:
        waterMl > nationalTargets.waterMl * 1.1 || dairyFoods.some((n) => /咖啡|茶/.test(n))
          ? '与饮水量较丰或咖啡/茶饮的温和利尿作用相符。'
          : '若饮水并不算多却频繁如厕，或伴有灼热不适，建议留意泌尿健康。',
      advice: '睡前两小时宜适当节制饮水与浓茶咖啡，以护夜间安眠。',
    };
  }

  if (bowelLogs.length === 0 && urinationCount === 0) {
    return {
      level: 'calm',
      title: '今日尚未记录如厕节律',
      summary: rec.dynamicNote,
      advice: `按${rec.guidelineSource}，今日推荐排尿 ${rec.urinationMin}–${rec.urinationMax} 次、排便 ${rec.bowelMinToday}–${rec.bowelMaxToday} 次。`,
    };
  }

  return {
    level: 'calm',
    title: '节律清和 · 肠道状态稳健',
    summary:
      bowelLogs.length > 0
        ? `今日已舒畅排便 ${bowelLogs.length} 次、排尿 ${urinationCount} 次，频次与性状均合乎当前国家分龄标准。`
        : `今日已记录排尿 ${urinationCount} 次；${rec.dynamicNote}`,
    advice: '继续保持规律进餐、均衡蔬果与温和饮水，悉心呵护肠道节律。',
  };
}
