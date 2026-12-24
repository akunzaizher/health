import type {
  BowelFeeling,
  BowelMovementEntry,
  BristolType,
  CountryCode,
  DailyBodyMetric,
  FoodLogEntry,
  StoolColor,
  StoolForm,
  UrineColorLevel,
  UrineLogEntry,
  UrineSymptom,
} from '../types/health';
import { getNationalDailyTargets } from '../data/countries';
import { getLastNDates, round1, shiftDateStr } from './nutrition';

export const BRISTOL_SCALE_META: Record<
  BristolType,
  {
    type: BristolType;
    shortLabel: string;
    label: string;
    desc: string;
    form: StoolForm;
    severity: 'normal' | 'mild' | 'alert';
  }
> = {
  1: {
    type: 1,
    shortLabel: '1型',
    label: '1型 · 干硬粒状',
    desc: '坚硬颗粒，排便费力',
    form: 'hard_lumps',
    severity: 'mild',
  },
  2: {
    type: 2,
    shortLabel: '2型',
    label: '2型 · 块状干结',
    desc: '腊肠状结块，偏干硬',
    form: 'hard_lumps',
    severity: 'mild',
  },
  3: {
    type: 3,
    shortLabel: '3型',
    label: '3型 · 裂纹成形',
    desc: '成形带细纹，正常偏实',
    form: 'ideal_smooth',
    severity: 'normal',
  },
  4: {
    type: 4,
    shortLabel: '4型',
    label: '4型 · 光滑柔润',
    desc: '理想柔软成形，顺畅',
    form: 'ideal_smooth',
    severity: 'normal',
  },
  5: {
    type: 5,
    shortLabel: '5型',
    label: '5型 · 柔软碎块',
    desc: '边缘清晰软块，易排',
    form: 'soft_mushy',
    severity: 'normal',
  },
  6: {
    type: 6,
    shortLabel: '6型',
    label: '6型 · 糊状松散',
    desc: '边缘蓬松呈糊状，偏稀',
    form: 'soft_mushy',
    severity: 'mild',
  },
  7: {
    type: 7,
    shortLabel: '7型',
    label: '7型 · 完全水样',
    desc: '纯液态无固体，腹泻态',
    form: 'watery',
    severity: 'alert',
  },
};

export function bristolToStoolForm(bristol: BristolType): StoolForm {
  return BRISTOL_SCALE_META[bristol].form;
}

export function resolveBowelBristol(
  entry: Pick<BowelMovementEntry, 'form' | 'bristolType'>
): BristolType {
  if (entry.bristolType && entry.bristolType >= 1 && entry.bristolType <= 7) {
    return entry.bristolType;
  }
  switch (entry.form) {
    case 'hard_lumps':
      return 1;
    case 'ideal_smooth':
      return 4;
    case 'soft_mushy':
      return 6;
    case 'watery':
      return 7;
  }
}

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
  normal_brown: { label: '黄褐', swatch: '#8B6239', isAbnormal: false },
  dark_brown: { label: '深褐', swatch: '#5B3B21', isAbnormal: false },
  greenish: { label: '偏绿', swatch: '#56784B', isAbnormal: true },
  pale_clay: { label: '灰白陶土', swatch: '#B8B0A0', isAbnormal: true },
  dark_tarry: { label: '柏油黑', swatch: '#242120', isAbnormal: true },
  reddish: { label: '鲜红带血', swatch: '#B33636', isAbnormal: true },
};

export const BOWEL_FEELING_META: Record<BowelFeeling, string> = {
  comfortable: '舒畅无碍',
  bloated: '略有腹胀',
  cramping: '轻度腹痛',
  straining: '行便费力',
  urgent: '急迫频繁',
};

export const URINE_COLOR_META: Record<
  UrineColorLevel,
  { level: UrineColorLevel; label: string; swatch: string; status: 'hydrated' | 'mild_dry' | 'dehydrated' | 'alert' }
> = {
  1: { level: 1, label: '透明淡黄', swatch: '#FAFBE4', status: 'hydrated' },
  2: { level: 2, label: '淡麦秆色', swatch: '#F6F0B2', status: 'hydrated' },
  3: { level: 3, label: '浅柠檬黄', swatch: '#EFE082', status: 'hydrated' },
  4: { level: 4, label: '正常淡黄', swatch: '#E4C852', status: 'mild_dry' },
  5: { level: 5, label: '偏深黄', swatch: '#D9AF32', status: 'dehydrated' },
  6: { level: 6, label: '琥珀黄', swatch: '#C68E22', status: 'dehydrated' },
  7: { level: 7, label: '浓茶褐', swatch: '#A4641B', status: 'alert' },
  8: { level: 8, label: '深茶色', swatch: '#743D16', status: 'alert' },
};

export const URINE_SYMPTOM_META: Record<UrineSymptom, { label: string; isRedFlag: boolean }> = {
  foamy: { label: '泡沫久不散', isRedFlag: false },
  dysuria: { label: '尿痛', isRedFlag: true },
  hematuria: { label: '血尿', isRedFlag: true },
};

const VALID_URINE_SYMPTOMS = new Set<UrineSymptom>(['foamy', 'dysuria', 'hematuria']);

export function normalizeUrineLogs(raw: unknown): UrineLogEntry[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out: UrineLogEntry[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const id = typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim() : '';
    const time = typeof obj.time === 'string' && /^\d{2}:\d{2}$/.test(obj.time.trim())
      ? obj.time.trim()
      : '';
    const lvlNum = Number(obj.colorLevel);
    if (!id || !time || !Number.isInteger(lvlNum) || lvlNum < 1 || lvlNum > 8) continue;
    const rawSyms = Array.isArray(obj.symptoms)
      ? Array.from(
          new Set(
            obj.symptoms.filter(
              (s): s is UrineSymptom =>
                typeof s === 'string' && VALID_URINE_SYMPTOMS.has(s as UrineSymptom)
            )
          )
        )
      : [];
    out.push({
      id,
      time,
      colorLevel: lvlNum as UrineColorLevel,
      ...(rawSyms.length > 0 ? { symptoms: rawSyms } : {}),
    });
  }
  out.sort((a, b) => a.time.localeCompare(b.time));
  return out.length > 0 ? out : undefined;
}

/**
 * 根据单次排尿明细生成兼容旧字段的汇总指标：
 * urinationCount = 明细总数；urineColorLevel = 最新一次色级；urineSymptoms = 当日症状并集。
 */
export function summarizeUrineLogs(logs: UrineLogEntry[]): {
  urinationCount: number;
  urineColorLevel?: UrineColorLevel;
  urineSymptoms?: UrineSymptom[];
} {
  if (logs.length === 0) {
    return {
      urinationCount: 0,
      urineColorLevel: undefined,
      urineSymptoms: undefined,
    };
  }
  const sorted = [...logs].sort((a, b) => a.time.localeCompare(b.time));
  const latest = sorted[sorted.length - 1];
  const symSet = new Set<UrineSymptom>();
  for (const entry of sorted) {
    for (const sym of entry.symptoms ?? []) {
      symSet.add(sym);
    }
  }
  const urineSymptoms = Array.from(symSet);
  return {
    urinationCount: sorted.length,
    urineColorLevel: latest.colorLevel,
    urineSymptoms: urineSymptoms.length > 0 ? urineSymptoms : undefined,
  };
}

const HH_MM_TIME_RE = /^(\d{1,2}):(\d{1,2})$/;

function normalizeToiletTime(raw: string, fallback: string): string {
  const m = typeof raw === 'string' ? raw.trim().match(HH_MM_TIME_RE) : null;
  if (!m) return fallback;
  const hh = Math.min(23, Math.max(0, Number(m[1])));
  const mm = Math.min(59, Math.max(0, Number(m[2])));
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

export function updateUrineLogTime(
  metric: DailyBodyMetric,
  entryId: string,
  nextTime: string
): DailyBodyMetric {
  const existing = metric.urineLogs ?? [];
  const target = existing.find((entry) => entry.id === entryId);
  if (!target) return metric;
  const safeTime = normalizeToiletTime(nextTime, target.time);
  const nextLogs = existing
    .map((entry) => (entry.id === entryId ? { ...entry, time: safeTime } : entry))
    .sort((a, b) => a.time.localeCompare(b.time));
  const summary = summarizeUrineLogs(nextLogs);
  return {
    ...metric,
    urineLogs: nextLogs,
    urinationCount: summary.urinationCount,
    urineColorLevel: summary.urineColorLevel,
    urineSymptoms: summary.urineSymptoms,
  };
}

export function updateBowelLogTime(
  metric: DailyBodyMetric,
  entryId: string,
  nextTime: string
): DailyBodyMetric {
  const existing = metric.bowelLogs ?? [];
  const target = existing.find((entry) => entry.id === entryId);
  if (!target) return metric;
  const safeTime = normalizeToiletTime(nextTime, target.time);
  const nextLogs = existing
    .map((entry) => (entry.id === entryId ? { ...entry, time: safeTime } : entry))
    .sort((a, b) => a.time.localeCompare(b.time));
  return {
    ...metric,
    bowelLogs: nextLogs,
  };
}

function getEffectiveUrineSnapshot(metric?: DailyBodyMetric): {
  count: number;
  latestColor?: UrineColorLevel;
  maxColor?: UrineColorLevel;
  symptoms: UrineSymptom[];
} {
  const logs = metric?.urineLogs;
  if (logs && logs.length > 0) {
    const sorted = [...logs].sort((a, b) => a.time.localeCompare(b.time));
    let maxColor: UrineColorLevel | undefined;
    const symSet = new Set<UrineSymptom>();
    for (const e of sorted) {
      if (maxColor === undefined || e.colorLevel > maxColor) maxColor = e.colorLevel;
      for (const s of e.symptoms ?? []) symSet.add(s);
    }
    return {
      count: sorted.length,
      latestColor: sorted[sorted.length - 1].colorLevel,
      maxColor,
      symptoms: Array.from(symSet),
    };
  }
  return {
    count: metric?.urinationCount ?? 0,
    latestColor: metric?.urineColorLevel,
    maxColor: metric?.urineColorLevel,
    symptoms: metric?.urineSymptoms ?? [],
  };
}

export interface ClinicalRedFlagReport {
  hasRedFlag: boolean;
  reasons: string[];
  preVisitChecklist: string[];
}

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
 * 按 5 国最新消化与泌尿学分龄标准自动计算每日推荐排尿与排便频次。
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

  if (safeAge <= 3) {
    return {
      urinationMin,
      urinationMax,
      bowelMinToday: 1,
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
  redFlagReport: ClinicalRedFlagReport;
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
 * 硬编码临床红旗熔断引擎（零大模型依赖，100% 确定性触发）：
 * 覆盖：柏油黑便、鲜红血便、灰白陶土便、血尿、尿痛、持续 >= 3 天 Bristol 7 型水样便、7 日内体重/体脂异常骤变。
 */
export function detectClinicalRedFlags(params: {
  selectedDate: string;
  bodyMetrics: Record<string, DailyBodyMetric>;
  recentFoods?: FoodLogEntry[];
}): ClinicalRedFlagReport {
  const { selectedDate, bodyMetrics, recentFoods = [] } = params;
  const today = bodyMetrics[selectedDate];
  const bowelLogs = today?.bowelLogs ?? [];
  const urineSnap = getEffectiveUrineSnapshot(today);
  const urineSymptoms = urineSnap.symptoms;
  const urineColor = urineSnap.maxColor;

  const reasons: string[] = [];
  const checklist = new Set<string>();

  const darkPigments = findMatchingFoods(recentFoods, DARK_PIGMENT_PATTERN);
  const redPigments = findMatchingFoods(recentFoods, RED_PIGMENT_PATTERN);

  if (bowelLogs.some((b) => b.color === 'pale_clay')) {
    reasons.push('出现灰白陶土色大便');
    checklist.add('记录灰白便持续天数及是否伴随眼白发黄/上腹闷胀');
  }
  if (bowelLogs.some((b) => b.color === 'dark_tarry') && darkPigments.length === 0) {
    reasons.push('出现柏油黑便（无深色食物染色）');
    checklist.add('核对近 3 日用药（铁剂/铋剂/止痛药）及是否头晕乏力');
  }
  if (bowelLogs.some((b) => b.color === 'reddish') && redPigments.length === 0) {
    reasons.push('出现鲜红带血大便（无红色果蔬染色）');
    checklist.add('记录血色附着位置（便表面/混入便中/滴血）及排便疼痛感');
  }

  // 持续 >= 3 天 Bristol 7 型水样便
  let consecutiveWateryDays = 0;
  for (let offset = 0; offset < 3; offset++) {
    const dStr = shiftDateStr(selectedDate, -offset);
    const logs = bodyMetrics[dStr]?.bowelLogs ?? [];
    if (logs.some((b) => resolveBowelBristol(b) === 7)) {
      consecutiveWateryDays += 1;
    } else {
      break;
    }
  }
  if (consecutiveWateryDays >= 3) {
    reasons.push(`连续 ${consecutiveWateryDays} 天出现 Bristol 7 型水样便`);
    checklist.add('记录每日水样便次数、体温、口渴/少尿等脱水表现');
  }

  // 泌尿红旗：血尿 / 尿痛 / 持续深茶色尿
  if (urineSymptoms.includes('hematuria')) {
    reasons.push('出现血尿症状');
    checklist.add('记录血尿出现时间（全程/初段/末段）及是否伴腰腹痛');
  }
  if (urineSymptoms.includes('dysuria')) {
    reasons.push('出现排尿疼痛或灼热');
    checklist.add('记录尿频尿急程度、发热情况及近期饮水量');
  }
  if (urineColor !== undefined && urineColor >= 7) {
    reasons.push(`尿液色卡达 ${urineColor} 级（${URINE_COLOR_META[urineColor].label}）`);
    checklist.add('观察充分补水后尿色是否变浅及是否伴乏力黄疸');
  }

  // 7 日内体重或体脂短期异常骤变（体重 >= 5% 或体脂 >= 3%）
  const last7 = getLastNDates(selectedDate, 7);
  const weights7 = last7
    .map((d) => bodyMetrics[d]?.weightKg)
    .filter((v): v is number => typeof v === 'number' && v > 0);
  if (weights7.length >= 2) {
    const firstW = weights7[0];
    const lastW = weights7[weights7.length - 1];
    const pctDelta = Math.abs(lastW - firstW) / firstW;
    if (pctDelta >= 0.05) {
      const sign = lastW > firstW ? '+' : '-';
      reasons.push(`近 7 日体重短期骤变 ${sign}${round1(Math.abs(lastW - firstW))} kg`);
      checklist.add('核对同时间空腹称重条件，记录水肿/食欲/睡眠变化');
    }
  }
  const fats7 = last7
    .map((d) => bodyMetrics[d]?.bodyFatPct)
    .filter((v): v is number => typeof v === 'number' && v > 0);
  if (fats7.length >= 2) {
    const deltaFat = Math.abs(fats7[fats7.length - 1] - fats7[0]);
    if (deltaFat >= 3) {
      reasons.push(`近 7 日体脂率异常波动 ${round1(deltaFat)}%`);
      checklist.add('确认测量设备一致性并记录近期饮食与作息变动');
    }
  }

  return {
    hasRedFlag: reasons.length > 0,
    reasons,
    preVisitChecklist: Array.from(checklist).slice(0, 4),
  };
}

/**
 * 结合当日与前日饮食/零食记录、饮水量、1-8 级尿液色卡、泌尿症状及 Bristol 1-7 型排便，
 * 给出临床级本地硬规则评定与红旗拦截。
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
  const urineSnap = getEffectiveUrineSnapshot(todayMetric);
  const urinationCount = urineSnap.count;
  const urineColor = urineSnap.maxColor;
  const urineSymptoms = urineSnap.symptoms;
  const waterMl = todayMetric?.waterMl ?? 0;
  const rec = getToiletDailyRecommendation(countryCode, age, selectedDate, bodyMetrics);
  const nationalTargets = getNationalDailyTargets(countryCode, gender, age);

  const recentFoods = [...dayFoods, ...prevDayFoods];
  const redFlagReport = detectClinicalRedFlags({
    selectedDate,
    bodyMetrics,
    recentFoods,
  });

  const hasLateNight = recentFoods.some((f) => f.mealType === 'late_night');
  const hasHeavySnacks =
    recentFoods.filter((f) =>
      Boolean(f.isSnack || f.mealType === 'snack' || f.source === 'snack_photo')
    ).length >= 2;

  const coldFoods = findMatchingFoods(recentFoods, COLD_RAW_PATTERN);
  const spicyFoods = findMatchingFoods(recentFoods, SPICY_GREASY_PATTERN);
  const dairyFoods = findMatchingFoods(recentFoods, DAIRY_SUGAR_PATTERN);
  const redPigments = findMatchingFoods(recentFoods, RED_PIGMENT_PATTERN);
  const darkPigments = findMatchingFoods(recentFoods, DARK_PIGMENT_PATTERN);
  const greenPigments = findMatchingFoods(recentFoods, GREEN_PIGMENT_PATTERN);
  const fiberFoods = findMatchingFoods(dayFoods, FIBER_RICH_PATTERN);

  const looseCount = bowelLogs.filter((b) => {
    const bt = resolveBowelBristol(b);
    return bt === 6 || bt === 7;
  }).length;
  const wateryCount = bowelLogs.filter((b) => resolveBowelBristol(b) === 7).length;
  const hardCount = bowelLogs.filter((b) => {
    const bt = resolveBowelBristol(b);
    return bt === 1 || bt === 2;
  }).length;
  const hasCrampingOrUrgent = bowelLogs.some(
    (b) => b.feeling === 'cramping' || b.feeling === 'urgent'
  );
  const hasStraining = bowelLogs.some((b) => b.feeling === 'straining');

  const hasRed = bowelLogs.some((b) => b.color === 'reddish');
  const hasDark = bowelLogs.some((b) => b.color === 'dark_tarry');
  const hasPale = bowelLogs.some((b) => b.color === 'pale_clay');
  const hasGreen = bowelLogs.some((b) => b.color === 'greenish');

  // 1. 最高优先级：硬编码医学红旗熔断
  if (redFlagReport.hasRedFlag) {
    return {
      level: 'medical',
      title: '建议尽快线下就医',
      summary: `检测到高危警示信号：${redFlagReport.reasons.join('；')}。`,
      advice:
        redFlagReport.preVisitChecklist[0] ??
        '请勿拖延，尽快前往正规医院消化科或泌尿外科完成常规检查。',
      redFlagReport,
    };
  }

  // 色素鉴别（食用深色/红色食物后的轻度观察）
  if (hasDark && darkPigments.length > 0) {
    return {
      level: 'attention',
      title: '色泽偏深 · 先鉴别食材染色',
      summary: '今日排便偏深黑，需区分是深色食材/铁质所致还是消化道隐患。',
      dietCorrelation: `近期饮食含「${darkPigments.join('、')}」，可能引起色泽加深。`,
      advice: '停食深色食材观察 1–2 日；若仍黑亮发黏或伴头晕心悸，请立即就医。',
      redFlagReport,
    };
  }

  if (hasRed && redPigments.length > 0) {
    return {
      level: 'attention',
      title: '色泽带红 · 先辨果蔬染色',
      summary: '排便略带红意，建议先结合近期果蔬摄入鉴别是否为天然色素。',
      dietCorrelation: `近期食用了「${redPigments.join('、')}」，天然色素偶可致便色偏红。`,
      advice: '若下次排便恢复正常则无需担忧；若持续见红或伴不适，请尽早就诊。',
      redFlagReport,
    };
  }

  if (hasPale) {
    return {
      level: 'medical',
      title: '色泽偏浅 · 建议留意消化道检查',
      summary: '排便呈灰白陶土色调，通常与胆汁排泄或脂肪吸收改变有关。',
      advice: '建议及早前往消化内科进行肝胆与粪便常规检查。',
      redFlagReport,
    };
  }

  // 2. 急性肠胃不适
  if (
    (bowelLogs.length >= 3 && looseCount >= 1) ||
    wateryCount >= 2 ||
    (wateryCount >= 1 && hasCrampingOrUrgent)
  ) {
    const triggers: string[] = [];
    if (coldFoods.length > 0) triggers.push(`偏生冷（${coldFoods.join('、')}）`);
    if (spicyFoods.length > 0) triggers.push(`辛辣油腻（${spicyFoods.join('、')}）`);
    if (dairyFoods.length > 0) triggers.push(`乳品/甜饮（${dairyFoods.join('、')}）`);
    if (hasLateNight) triggers.push('夜间宵夜');
    if (hasHeavySnacks) triggers.push('多项零食叠加');

    const severe = wateryCount >= 3 || (bowelLogs.length >= 4 && wateryCount >= 2);
    return {
      level: severe ? 'medical' : 'attention',
      title: severe ? '频次偏多且水样稀薄 · 谨防急性肠胃炎' : '脾胃失和 · 疑似饮食欠妥或受凉',
      summary: `今日排便 ${bowelLogs.length} 次${wateryCount > 0 ? '且呈 7 型水样稀薄' : '且呈 6 型糊状偏稀'}，提示肠道蠕动亢进。`,
      dietCorrelation:
        triggers.length > 0
          ? `近两日饮食关联：${triggers.join('、')}。`
          : '近期暂未见明显刺激性食物，留意食材鲜度与腹部保暖。',
      advice: severe
        ? '少量多次饮用温淡盐水或口服补液盐，暂以清粥养胃；若伴发热或明日未缓解请及时就医。'
        : '暂避生冷辛辣与乳制品，以温热清淡饮食为主并注意补水。',
      redFlagReport,
    };
  }

  // 3. 尿液偏深 / 泡沫尿 + 饮水不足交叉关联
  if ((urineColor !== undefined && urineColor >= 5) || urineSymptoms.includes('foamy')) {
    const waterLow = waterMl < nationalTargets.waterMl * 0.7;
    const notes: string[] = [];
    if (urineColor !== undefined && urineColor >= 5) {
      notes.push(`尿色 ${urineColor} 级（${URINE_COLOR_META[urineColor].label}）`);
    }
    if (urineSymptoms.includes('foamy')) {
      notes.push('泡沫久不散');
    }
    return {
      level: urineSymptoms.includes('foamy') ? 'attention' : 'mild',
      title: urineSymptoms.includes('foamy') ? '留意泡沫尿与蛋白指标' : '尿色偏深 · 提示补水不足',
      summary: `今日记录：${notes.join('、')}。`,
      dietCorrelation: waterLow
        ? `当前饮水 ${waterMl}/${nationalTargets.waterMl} ml，明显低于目标量。`
        : undefined,
      advice: urineSymptoms.includes('foamy')
        ? '建议分次补足温水观察；若晨尿泡沫持续数日不散，建议做尿常规检查。'
        : '建议每小时少量补水 150–200 ml，观察尿色回归 1–3 级淡黄。',
      redFlagReport,
    };
  }

  // 4. 便秘倾向（Bristol 1–2 型 / 费力 / 多日未排）
  const consecutiveEmpty =
    bowelLogs.length === 0 && rec.daysSinceLastBowel === null && Object.keys(bodyMetrics).length >= 3;
  if (hardCount > 0 || hasStraining || consecutiveEmpty) {
    const waterLow = waterMl < nationalTargets.waterMl * 0.6;
    const fiberLow = dayFoods.length > 0 && fiberFoods.length === 0;
    const reasons: string[] = [];
    if (waterLow) reasons.push(`今日饮水偏少（${waterMl}/${nationalTargets.waterMl} ml）`);
    if (fiberLow) reasons.push('当日绿叶蔬食与全谷纤维偏少');
    if (spicyFoods.length > 0) reasons.push(`摄入燥热食品（${spicyFoods.join('、')}）`);

    return {
      level: 'mild',
      title: '肠道滞涩 · Bristol 1–2 型偏便秘倾向',
      summary:
        hardCount > 0 || hasStraining
          ? '今日排便质地偏干结或费力，肠道传输节律偏缓。'
          : '近期连续多日未记录排便，需留意轻度滞涩。',
      dietCorrelation:
        reasons.length > 0
          ? `饮食关联：${reasons.join('，')}。`
          : '建议核查近期久坐时长与膳食纤维摄入。',
      advice: '分次补足温开水，添入菠菜、西兰花、火龙果、西梅或燕麦杂粮，并保持日常健走。',
      redFlagReport,
    };
  }

  // 5. 轻度波动
  if (looseCount > 0 || hasGreen) {
    const corrParts: string[] = [];
    if (hasGreen && greenPigments.length > 0) {
      corrParts.push(`近期食用「${greenPigments.join('、')}」，叶绿素可致便色偏绿`);
    }
    if (coldFoods.length > 0 || spicyFoods.length > 0) {
      const list = [...coldFoods, ...spicyFoods].slice(0, 3);
      corrParts.push(`餐食含「${list.join('、')}」，可能加快肠蠕动`);
    }
    return {
      level: 'mild',
      title: '节律轻微波动 · 温和调养即可',
      summary: hasGreen
        ? '今日便色略偏青绿或质地偏软，多与绿叶蔬食或一过性蠕动偏快有关。'
        : '今日偶见 6 型松软排便，尚在可控范围。',
      dietCorrelation: corrParts.length > 0 ? corrParts.join('；') + '。' : undefined,
      advice: '晚间饮食宜温热清淡，减少冰饮与油腻零食。',
      redFlagReport,
    };
  }

  // 6. 排尿频次观察
  if (urinationCount > rec.urinationMax + 2) {
    return {
      level: 'mild',
      title: '排尿频次偏密 · 留意饮水与作息',
      summary: `今日已记录排尿 ${urinationCount} 次，略高于参考区间（${rec.urinationMin}–${rec.urinationMax} 次）。`,
      dietCorrelation:
        waterMl > nationalTargets.waterMl * 1.1 || dairyFoods.some((n) => /咖啡|茶/.test(n))
          ? '与饮水量较丰或咖啡/茶饮利尿作用相符。'
          : '若饮水不多却频繁如厕，建议留意泌尿健康。',
      advice: '睡前两小时适当节制饮水与浓茶咖啡。',
      redFlagReport,
    };
  }

  if (bowelLogs.length === 0 && urinationCount === 0 && urineColor === undefined && urineSymptoms.length === 0) {
    return {
      level: 'calm',
      title: '今日尚未记录如厕节律',
      summary: rec.dynamicNote,
      advice: `按${rec.guidelineSource}，今日推荐排尿 ${rec.urinationMin}–${rec.urinationMax} 次、排便 ${rec.bowelMinToday}–${rec.bowelMaxToday} 次。`,
      redFlagReport,
    };
  }

  return {
    level: 'calm',
    title: '节律清和 · 肠道状态稳健',
    summary:
      bowelLogs.length > 0
        ? `今日已排便 ${bowelLogs.length} 次、排尿 ${urinationCount} 次，频次与性状均正常。`
        : `今日已排尿 ${urinationCount} 次，频次处于正常范围。`,
    advice: '继续保持规律进餐、均衡蔬果与温和饮水。',
    redFlagReport,
  };
}
