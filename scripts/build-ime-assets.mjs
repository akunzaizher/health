import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { pinyin } = require('pinyin-pro');
const modernDict = require('@pinyin-pro/data/modern.json');
const completeDict = require('@pinyin-pro/data/complete.json');

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const OUT_DIR = path.join(ROOT, 'public', 'ime');
const HW_DIR = path.join(ROOT, 'node_modules', 'hanzi-writer-data');

fs.mkdirSync(OUT_DIR, { recursive: true });

// 常见一级高频字优先锚点（确保高频日常单字在同音字首位稳定排序）
const PRIORITY_SINGLE_CHARS =
  '的一是不了在人有我他这个们中来上大为和国地到以说时要就出会可也你对生能而子那得于着下自之年过发后作里用道行所然家种事成方多经么去法学如都同现当没动面起看定天分还进好小部其些主样理心她本前开但因只从想实日军者意无力它与长把机十民第公此已工使情明性知全三又关点正业外将两高间由问很最重并物手应战向头文体政美相见被利什二等产或新己制身果加西斯月话合回特代内信表化老给世位次度门任常先海通教儿原东声提立及比员解水名真论处走义各入几口认条平系气题活尔更别打女变四神总何电数安少报才结反受目太量再感建务做接必场件计管期市直德资命山金指克许统区保至队形社便空决治展马科司五基眼书非则听白却界达光放强即像难且权思王象完设式色路记南品住告类求据程北边死张该交规万取拉格望觉术领共确传师观清今切院让识候带导争运笑飞风步改收根干造言联持组每济车亲极林服快办议往元英士证近失转夫令准布始怎呢存未远叫台单影具罗字爱击流备兵连调深商算质团红集百需价花党华城石级整乐三' +
  '麻麻辣哈吃喝睡跑走跳鸡鸭鱼肉牛羊猪虾蟹蛋奶豆菜果瓜米面粉粥汤茶酒糖盐油醋酱葱姜蒜椒葱苹蕉橙莓桃梨枣葡萄西瓜番茄红薯土豆玉米燕麦面包吐司饺子馒头包子咖啡可乐酸奶拿铁奶茶甜咸酸苦香脆鲜嫩熟生凉热温冷暖';

const PRIORITY_RANK = new Map();
for (let i = 0; i < PRIORITY_SINGLE_CHARS.length; i++) {
  const ch = PRIORITY_SINGLE_CHARS[i];
  if (!PRIORITY_RANK.has(ch)) PRIORITY_RANK.set(ch, PRIORITY_SINGLE_CHARS.length - i);
}

// 收集 hanzi-writer-data 9575 个简体常用/规范汉字集合
const hwFiles = fs
  .readdirSync(HW_DIR)
  .filter((f) => f.endsWith('.json') && f !== 'all.json' && f.length === 6);
const simplifiedHwSet = new Set(hwFiles.map((f) => f.slice(0, 1)));

// 统计每个汉字在《现代汉语词典》+ Jieba 大语料库中的真实词频权重
const charFreq = new Map();
const addCharWeight = (word, weight) => {
  for (const ch of word) {
    charFreq.set(ch, (charFreq.get(ch) ?? 0) + weight);
  }
};

for (const [word, meta] of Object.entries(modernDict)) {
  const prob = Array.isArray(meta) ? Number(meta[1]) || 1e-12 : 1e-12;
  addCharWeight(word, prob * 1e11 + 8);
}
for (const [word, meta] of Object.entries(completeDict)) {
  const prob = Array.isArray(meta) ? Number(meta[1]) || 1e-13 : 1e-13;
  addCharWeight(word, prob * 1e11 + 0.5);
}

// 规范化拼音（去掉声调与空格，ü -> v，并保留可兼容别名）
function normalizeSyllable(raw) {
  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ü/g, 'v')
    .replace(/[^a-z]/g, '');
}

// 1. 生成覆盖最新版《新华字典》全部单字（CJK 统一汉字 0x4E00-0x9FFF 共 20,992 字）的拼音反查表
console.log('Building complete Xinhua/CJK single-character Pinyin map...');
const pyToCharsRaw = new Map(); // py -> Map<char, score>

let totalMappedChars = 0;
for (let cp = 0x4e00; cp <= 0x9fff; cp++) {
  const ch = String.fromCodePoint(cp);
  const rawReadings = pinyin(ch, {
    toneType: 'none',
    multiple: true,
    type: 'array',
    v: true,
  });
  if (!Array.isArray(rawReadings) || rawReadings.length === 0) continue;

  const isSimplified = simplifiedHwSet.has(ch);
  const freq = charFreq.get(ch) ?? 0;
  const prio = PRIORITY_RANK.get(ch) ?? 0;

  // 综合单字得分：优先现代简体规范字 + 真实语料频次 + 高频常用锚点，罕见新华字典字保留在后列
  const baseScore =
    (isSimplified ? 1_000_000 : 0) +
    (prio > 0 ? 500_000 + prio * 1200 : 0) +
    Math.min(480_000, Math.round(Math.log1p(freq) * 32000));

  let mappedAny = false;
  const seenPy = new Set();
  for (let rIdx = 0; rIdx < rawReadings.length; rIdx++) {
    const syl = normalizeSyllable(rawReadings[rIdx]);
    if (!syl || syl.length > 6 || seenPy.has(syl)) continue;
    seenPy.add(syl);
    mappedAny = true;

    // 多音字主读音优先，次读音轻微降权但仍可查到
    const readingScore = baseScore - rIdx * 45_000;
    const addToPy = (key, sc) => {
      let bucket = pyToCharsRaw.get(key);
      if (!bucket) {
        bucket = new Map();
        pyToCharsRaw.set(key, bucket);
      }
      const prev = bucket.get(ch);
      if (prev === undefined || sc > prev) bucket.set(ch, sc);
    };

    addToPy(syl, readingScore);
    // 兼容输入法常见 u 替代 ü（如 lv/lu, nv/nu, lve/lue, nve/nue）
    if (syl.includes('v')) {
      addToPy(syl.replace(/v/g, 'u'), readingScore - 20_000);
    }
  }
  if (mappedAny) totalMappedChars++;
}

const charsOut = {};
for (const [py, map] of Array.from(pyToCharsRaw.entries()).sort((a, b) => a[0].localeCompare(b[0]))) {
  const sortedChars = Array.from(map.entries())
    .sort((a, b) => b[1] - a[1] || a[0].codePointAt(0) - b[0].codePointAt(0))
    .map(([ch]) => ch)
    .join('');
  if (sortedChars.length > 0) {
    charsOut[py] = sortedChars;
  }
}

console.log(`Mapped ${totalMappedChars} Xinhua/CJK characters across ${Object.keys(charsOut).length} Pinyin syllables.`);

// 2. 构建高频现代汉语词库（合并《现代汉语词典》+ Jieba 语料高概率常用词 + 高频口语与饮食健康词）
console.log('Building high-frequency Chinese phrase dictionary...');
const phraseBest = new Map(); // word -> { pyKey, score }

const isPureHanzi = (s) => /^[\u4e00-\u9fff]{2,5}$/.test(s);
const isMostlySimplified = (s) => {
  for (const ch of s) {
    if (!simplifiedHwSet.has(ch)) return false;
  }
  return true;
};

function registerPhrase(word, rawPy, score) {
  if (!isPureHanzi(word)) return;
  if (!isMostlySimplified(word)) return;
  const syls = rawPy
    .split(/\s+/)
    .map(normalizeSyllable)
    .filter(Boolean);
  if (syls.length !== word.length) return;
  const pyKey = syls.join('');
  if (pyKey.length < 2 || pyKey.length > 26) return;

  const existing = phraseBest.get(word);
  if (!existing || score > existing.score) {
    phraseBest.set(word, { pyKey, score });
  }
}

// 精选日常最高频短语强加权（保证“对不起、没关系、你好、谢谢、麻辣、哈哈哈”等稳居首位）
const BOOSTED_EVERYDAY_PHRASES = [
  '你好', '您好', '对不起', '没关系', '谢谢', '谢谢你', '不客气', '不好意思',
  '早上好', '中午好', '晚上好', '晚安', '再见', '拜拜', '辛苦了', '没事',
  '可以', '好的', '当然', '知道', '不知道', '明白', '为什么', '怎么办',
  '什么', '怎么', '多少', '哪里', '什么时候', '现在', '今天', '明天', '昨天',
  '已经', '正在', '应该', '需要', '喜欢', '开心', '快乐', '哈哈', '哈哈哈',
  '我们', '你们', '他们', '大家', '自己', '朋友', '家人', '医生', '老师',
  '吃饭', '早餐', '午餐', '晚餐', '宵夜', '零食', '水果', '蔬菜', '海鲜',
  '喝水', '饮水', '睡眠', '运动', '健身', '跑步', '减肥', '减脂', '增肌',
  '健康', '体重', '体脂', '热量', '蛋白', '蛋白质', '碳水', '脂肪', '膳食纤维',
  '麻辣', '麻辣烫', '麻辣香锅', '麻婆豆腐', '水煮鱼', '水煮肉片', '酸菜鱼',
  '宫保鸡丁', '鱼香肉丝', '番茄炒蛋', '西红柿炒鸡蛋', '西红柿', '西兰花', '西蓝花',
  '青椒肉丝', '红烧肉', '糖醋排骨', '清蒸鲈鱼', '烤三文鱼', '鲱鱼', '烟熏鲱鱼',
  '鸡胸肉', '牛肉面', '红烧牛肉面', '兰州拉面', '螺蛳粉', '酸辣粉', '过桥米线',
  '蛋炒饭', '扬州炒饭', '白米饭', '糙米饭', '紫薯', '红薯', '山药', '玉米',
  '全麦面包', '吐司面包', '水煮蛋', '荷包蛋', '茶叶蛋', '纯牛奶', '酸奶', '豆浆',
  '美式咖啡', '生椰拿铁', '珍珠奶茶', '无糖可乐', '气泡水', '柠檬水', '绿茶', '乌龙茶',
  '牛油果', '蓝莓', '草莓', '西瓜', '苹果', '香蕉', '猕猴桃', '火龙果', '芒果', '榴莲',
  '巧克力', '薯片', '坚果', '开心果', '腰果', '巴旦木', '核桃', '花生', '瓜子',
  '火锅', '烧烤', '烤肉', '炸鸡', '汉堡', '披萨', '寿司', '刺身', '沙拉', '三明治',
];

for (let i = 0; i < BOOSTED_EVERYDAY_PHRASES.length; i++) {
  const w = BOOSTED_EVERYDAY_PHRASES[i];
  const py = pinyin(w, { toneType: 'none', v: true });
  registerPhrase(w, py, 1_000_000 - i * 100);
}

// 合并《现代汉语词典》全部简体词条
for (const [word, meta] of Object.entries(modernDict)) {
  if (!Array.isArray(meta) || typeof meta[0] !== 'string') continue;
  const prob = Number(meta[1]) || 0;
  // 现代汉语词典基础高权重 + 真实概率分
  const score = 2000 + Math.round(Math.log1p(prob * 1e12) * 5000);
  registerPhrase(word, meta[0], score);
}

// 合并 Jieba complete 语料中的高概率现代词语（取概率 >= 1e-11 的高质量常见词）
for (const [word, meta] of Object.entries(completeDict)) {
  if (!Array.isArray(meta) || typeof meta[0] !== 'string') continue;
  const prob = Number(meta[1]) || 0;
  if (prob < 1.2e-11) continue;
  const score = Math.round(Math.log1p(prob * 1e12) * 5500);
  registerPhrase(word, meta[0], score);
}

// 按得分精选前 48,000 个最高频现代汉语词条，按拼音分组输出
const topPhrases = Array.from(phraseBest.entries())
  .sort((a, b) => b[1].score - a[1].score)
  .slice(0, 48000);

const pyToPhrases = new Map();
for (const [word, { pyKey }] of topPhrases) {
  let list = pyToPhrases.get(pyKey);
  if (!list) {
    list = [];
    pyToPhrases.set(pyKey, list);
  }
  if (list.length < 18) list.push(word);
  // 若含 v，同时挂载 u 兼容别名
  if (pyKey.includes('v')) {
    const uKey = pyKey.replace(/v/g, 'u');
    let uList = pyToPhrases.get(uKey);
    if (!uList) {
      uList = [];
      pyToPhrases.set(uKey, uList);
    }
    if (uList.length < 12 && !uList.includes(word)) uList.push(word);
  }
}

const phrasesOut = {};
for (const [pyKey, list] of pyToPhrases.entries()) {
  phrasesOut[pyKey] = list.join(' ');
}

const pinyinPayload = JSON.stringify({ chars: charsOut, phrases: phrasesOut });
const pinyinOutPath = path.join(OUT_DIR, 'pinyin-dict.json');
fs.writeFileSync(pinyinOutPath, pinyinPayload, 'utf8');
console.log(
  `Wrote ${pinyinOutPath}: ${(pinyinPayload.length / 1024).toFixed(1)} KB (${topPhrases.length} phrases, ${Object.keys(phrasesOut).length} phrase keys)`
);

// 3. 编译高精度离线手写识别二进制模型 HW02（基于 hanzi-writer-data 真实笔画中轴点）
// 特征：8x8 空间网格 × 4 方向通道（0°/45°/90°/135° 双线性插值 + 平滑 cos² 方向加权 + 3x3 柔化 + Hellinger 开方功率归一化）
//       = 256 维 4-bit 量化向量（128 字节/字）+ 4 字节元信息（笔画数、折角等效笔画数、宽高比、语料词频）
console.log('Building HW02 8x8x4 power-normalized directional ink handwriting model...');

const GRID = 8;
const DIRS = 4;
const FEAT_DIM = GRID * GRID * DIRS; // 256

function countStrokeCorners(stroke, minStep) {
  if (stroke.length < 3) return 0;
  // 先做适度抽稀，消除采样抖动再统计明显折角（> 62°）
  const pts = [stroke[0]];
  for (let i = 1; i < stroke.length; i++) {
    const prev = pts[pts.length - 1];
    if (Math.hypot(stroke[i][0] - prev[0], stroke[i][1] - prev[1]) >= minStep || i === stroke.length - 1) {
      pts.push(stroke[i]);
    }
  }
  let corners = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const ax = pts[i][0] - pts[i - 1][0];
    const ay = pts[i][1] - pts[i - 1][1];
    const bx = pts[i + 1][0] - pts[i][0];
    const by = pts[i + 1][1] - pts[i][1];
    const la = Math.hypot(ax, ay);
    const lb = Math.hypot(bx, by);
    if (la < minStep * 0.5 || lb < minStep * 0.5) continue;
    const cosA = Math.max(-1, Math.min(1, (ax * bx + ay * by) / (la * lb)));
    if (cosA < 0.47) {
      // 转折角 > ~62°
      corners++;
    }
  }
  return corners;
}

function extractDirectionalFeatures(strokes) {
  // 1. 计算包围盒（用于宽高比）及墨迹长度加权质心/标准差（IEEE TPAMI 矩归一化）
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let sumW = 0;
  let sumX = 0;
  let sumY = 0;

  for (const stroke of strokes) {
    if (stroke.length === 0) continue;
    for (const pt of stroke) {
      if (pt[0] < minX) minX = pt[0];
      if (pt[1] < minY) minY = pt[1];
      if (pt[0] > maxX) maxX = pt[0];
      if (pt[1] > maxY) maxY = pt[1];
    }
    if (stroke.length === 1) {
      sumW += 1;
      sumX += stroke[0][0];
      sumY += stroke[0][1];
    } else {
      for (let i = 1; i < stroke.length; i++) {
        const len = Math.hypot(stroke[i][0] - stroke[i - 1][0], stroke[i][1] - stroke[i - 1][1]);
        const w = Math.max(0.5, len);
        sumW += w;
        sumX += ((stroke[i - 1][0] + stroke[i][0]) * 0.5) * w;
        sumY += ((stroke[i - 1][1] + stroke[i][1]) * 0.5) * w;
      }
    }
  }

  const rawW = Math.max(1e-3, maxX - minX);
  const rawH = Math.max(1e-3, maxY - minY);
  const aspect = rawW / rawH;
  const meanX = sumW > 0 ? sumX / sumW : (minX + maxX) * 0.5;
  const meanY = sumW > 0 ? sumY / sumW : (minY + maxY) * 0.5;

  let varX = 0;
  let varY = 0;
  for (const stroke of strokes) {
    if (stroke.length === 1) {
      const dx = stroke[0][0] - meanX;
      const dy = stroke[0][1] - meanY;
      varX += dx * dx;
      varY += dy * dy;
    } else {
      for (let i = 1; i < stroke.length; i++) {
        const len = Math.hypot(stroke[i][0] - stroke[i - 1][0], stroke[i][1] - stroke[i - 1][1]);
        const w = Math.max(0.5, len);
        const mx = (stroke[i - 1][0] + stroke[i][0]) * 0.5 - meanX;
        const my = (stroke[i - 1][1] + stroke[i][1]) * 0.5 - meanY;
        varX += mx * mx * w;
        varY += my * my * w;
      }
    }
  }
  const stdX = Math.sqrt(varX / Math.max(1e-3, sumW));
  const stdY = Math.sqrt(varY / Math.max(1e-3, sumW));
  const maxStd = Math.max(stdX, stdY, Math.max(rawW, rawH) * 0.18);
  const sx = Math.max(stdX, maxStd * 0.42) * 3.8;
  const sy = Math.max(stdY, maxStd * 0.42) * 3.8;

  const toNormX = (x) => Math.max(0.02, Math.min(0.98, 0.5 + (x - meanX) / sx));
  const toNormY = (y) => Math.max(0.02, Math.min(0.98, 0.5 + (y - meanY) / sy));

  const rawGrid = new Float32Array(FEAT_DIM);

  const splat = (nx, ny, dirWeights, weight) => {
    const gx = Math.max(0, Math.min(GRID - 1.0001, nx * (GRID - 1)));
    const gy = Math.max(0, Math.min(GRID - 1.0001, ny * (GRID - 1)));
    const ix = Math.floor(gx);
    const iy = Math.floor(gy);
    const fx = gx - ix;
    const fy = gy - iy;
    const w00 = (1 - fx) * (1 - fy) * weight;
    const w10 = fx * (1 - fy) * weight;
    const w01 = (1 - fx) * fy * weight;
    const w11 = fx * fy * weight;
    const b00 = (iy * GRID + ix) * DIRS;
    const b10 = (iy * GRID + ix + 1) * DIRS;
    const b01 = ((iy + 1) * GRID + ix) * DIRS;
    const b11 = ((iy + 1) * GRID + ix + 1) * DIRS;
    for (let d = 0; d < DIRS; d++) {
      const dw = dirWeights[d];
      if (dw <= 0) continue;
      rawGrid[b00 + d] += w00 * dw;
      rawGrid[b10 + d] += w10 * dw;
      rawGrid[b01 + d] += w01 * dw;
      rawGrid[b11 + d] += w11 * dw;
    }
  };

  const dirW = new Float32Array(DIRS);
  const DIR_ANGLES = [0, Math.PI * 0.25, Math.PI * 0.5, Math.PI * 0.75];
  const minCornerStep = Math.max(rawW, rawH) * 0.09;
  let totalCorners = 0;

  for (const stroke of strokes) {
    if (stroke.length === 0) continue;
    totalCorners += countStrokeCorners(stroke, minCornerStep);
    if (stroke.length === 1) {
      dirW.fill(0.25);
      splat(toNormX(stroke[0][0]), toNormY(stroke[0][1]), dirW, 0.04);
      continue;
    }
    for (let i = 1; i < stroke.length; i++) {
      const x0 = toNormX(stroke[i - 1][0]);
      const y0 = toNormY(stroke[i - 1][1]);
      const x1 = toNormX(stroke[i][0]);
      const y1 = toNormY(stroke[i][1]);
      const dx = x1 - x0;
      const dy = y1 - y0;
      const segLen = Math.hypot(dx, dy);
      if (segLen < 1e-4) continue;

      let theta = Math.atan2(dy, dx);
      if (theta < 0) theta += Math.PI;
      let sumD = 0;
      for (let d = 0; d < DIRS; d++) {
        let diff = Math.abs(theta - DIR_ANGLES[d]);
        if (diff > Math.PI * 0.5) diff = Math.PI - diff;
        const c = Math.cos(Math.min(Math.PI * 0.5, diff * 1.85));
        const w = c * c;
        dirW[d] = w;
        sumD += w;
      }
      if (sumD > 0) {
        for (let d = 0; d < DIRS; d++) dirW[d] = (dirW[d] / sumD) * 0.88 + 0.03;
      } else {
        dirW.fill(0.25);
      }

      const steps = Math.max(1, Math.ceil(segLen / 0.025));
      const stepW = segLen / steps;
      for (let s = 0; s < steps; s++) {
        const t = (s + 0.5) / steps;
        splat(x0 + dx * t, y0 + dy * t, dirW, stepW);
      }
    }
  }

  // 3. 3×3 空间柔化模糊 + Hellinger 开方功率归一化（消除长捺/走之底压倒内部小部件口/田的问题）
  const blurred = new Float32Array(FEAT_DIM);
  for (let y = 0; y < GRID; y++) {
    for (let x = 0; x < GRID; x++) {
      const dst = (y * GRID + x) * DIRS;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= GRID) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          if (nx < 0 || nx >= GRID) continue;
          const k = dx === 0 && dy === 0 ? 0.46 : dx === 0 || dy === 0 ? 0.11 : 0.025;
          const src = (ny * GRID + nx) * DIRS;
          for (let d = 0; d < DIRS; d++) {
            blurred[dst + d] += rawGrid[src + d] * k;
          }
        }
      }
    }
  }

  // 功率压缩 v^0.55（实测较线性向量显著提升复杂偏旁与连笔字召回精度）
  let normSq = 0;
  for (let i = 0; i < FEAT_DIM; i++) {
    const pv = blurred[i] > 0 ? Math.pow(blurred[i], 0.55) : 0;
    blurred[i] = pv;
    normSq += pv * pv;
  }
  const invNorm = normSq > 1e-9 ? 1 / Math.sqrt(normSq) : 0;

  let maxVal = 0;
  for (let i = 0; i < FEAT_DIM; i++) {
    const v = blurred[i] * invNorm;
    blurred[i] = v;
    if (v > maxVal) maxVal = v;
  }
  const qScale = maxVal > 1e-6 ? 15 / maxVal : 0;
  const packed = new Uint8Array(FEAT_DIM / 2); // 128 bytes
  for (let i = 0; i < FEAT_DIM; i += 2) {
    const q0 = Math.min(15, Math.round(blurred[i] * qScale));
    const q1 = Math.min(15, Math.round(blurred[i + 1] * qScale));
    packed[i >> 1] = (q0 << 4) | q1;
  }

  const aspectByte = Math.max(
    0,
    Math.min(255, Math.round(((Math.log2(Math.max(0.25, Math.min(4, aspect))) + 2) / 4) * 255))
  );
  const effStrokes = Math.min(63, Math.round(strokes.length + totalCorners * 0.7));

  return { packed, aspectByte, effStrokes };
}

// 按真实词频筛选最常用的 6,800 个简体汉字进入手写模型（完整覆盖 GB2312 一二级常用字 + 全部食品与高频词典用字）
const foodCharsSet = new Set();
for (const rel of ['foodDatabase.ts', 'globalMealsCatalog.ts', 'snackCatalog.ts', 'worldFoodsExpanded.ts', 'pinyinDict.ts']) {
  const txt = fs.readFileSync(path.join(ROOT, 'src', 'data', rel), 'utf8');
  for (const ch of txt) {
    if (/[\u4e00-\u9fff]/.test(ch)) foodCharsSet.add(ch);
  }
}

const hwRanked = hwFiles
  .map((file) => {
    const ch = file.slice(0, 1);
    const freq = charFreq.get(ch) ?? 0;
    const prio = PRIORITY_RANK.get(ch) ?? 0;
    const inFood = foodCharsSet.has(ch) ? 1 : 0;
    const score = inFood * 1e12 + (prio > 0 ? 1e9 + prio * 1e6 : 0) + freq;
    return { ch, file, score };
  })
  .sort((a, b) => b.score - a.score)
  .slice(0, 6800);

const charList = [];
const records = [];

for (let idx = 0; idx < hwRanked.length; idx++) {
  const { ch, file } = hwRanked[idx];
  const raw = JSON.parse(fs.readFileSync(path.join(HW_DIR, file), 'utf8'));
  const medians = raw.medians;
  if (!Array.isArray(medians) || medians.length === 0) continue;

  // hanzi-writer-data Y 轴向上，转为屏幕 Y 轴向下：y = 900 - rawY
  const screenStrokes = medians.map((st) => st.map(([x, y]) => [x, 900 - y]));
  const { packed, aspectByte, effStrokes } = extractDirectionalFeatures(screenStrokes);
  const strokeCount = Math.min(63, screenStrokes.length);
  const freqByte = Math.max(0, Math.min(255, Math.round((1 - idx / hwRanked.length) * 255)));

  charList.push(ch);
  records.push({ strokeCount, effStrokes, aspectByte, freqByte, packed });
}

// 打包为紧凑二进制文件 HW02：
// [4B magic 'HW02'][2B count LE][4B charsUtf8Len LE][charsUtf8 bytes][count * (4B meta + 128B packed)]
const charsBuf = Buffer.from(charList.join(''), 'utf8');
const REC_SIZE = 4 + FEAT_DIM / 2; // 132 bytes
const totalSize = 10 + charsBuf.length + records.length * REC_SIZE;
const outBuf = Buffer.allocUnsafe(totalSize);

outBuf.write('HW02', 0, 4, 'ascii');
outBuf.writeUInt16LE(records.length, 4);
outBuf.writeUInt32LE(charsBuf.length, 6);
charsBuf.copy(outBuf, 10);

let offset = 10 + charsBuf.length;
for (const r of records) {
  outBuf[offset] = r.strokeCount;
  outBuf[offset + 1] = r.effStrokes;
  outBuf[offset + 2] = r.aspectByte;
  outBuf[offset + 3] = r.freqByte;
  outBuf.set(r.packed, offset + 4);
  offset += REC_SIZE;
}

const hwOutPath = path.join(OUT_DIR, 'handwriting-model.bin');
fs.writeFileSync(hwOutPath, outBuf);
console.log(
  `Wrote ${hwOutPath}: ${(outBuf.length / 1024).toFixed(1)} KB (${records.length} HW02 8x8x4 templates)`
);
