import { getImeCandidateBoost } from '../services/imeFreqStore';
import {
  getLoadedHandwritingModel,
  getLoadedPinyinDict,
  type LoadedHandwritingModel,
} from '../services/imeAssetLoader';

export interface StrokePoint {
  x: number;
  y: number;
}

export type HandStroke = StrokePoint[];

/* ============================================================================
 * 1. HW02 8×8×4 功率归一化多尺度方向墨迹特征提取（与 build-ime-assets.mjs 逐字节一致）
 *    - 8×8×4 精细方向场（256 维，v^0.55 Hellinger 功率压缩，彻底解决走之底/长捺淹没内部口/田）
 *    - 4×4×4 粗尺度方向金字塔（64 维，抗连笔/手抖位移）
 *    - 8×8 方向无关空间墨迹场（64 维，抗草书笔画角度偏移）
 *    - 连笔检测 + 回锋牵丝抑制（下权反方向提笔连笔桥）+ 折角等效笔画估算
 *    - 48,000 词库上下文二元关联 & 宽幅双字连写拆分联想
 * ============================================================================ */

const GRID = 8;
const DIRS = 4;
const FEAT_DIM = GRID * GRID * DIRS; // 256
const COARSE_DIM = 4 * 4 * DIRS; // 64
const SPATIAL_DIM = GRID * GRID; // 64
const DIR_ANGLES = [0, Math.PI * 0.25, Math.PI * 0.5, Math.PI * 0.75];

interface ExtractedInkFeatures {
  fineVec: Float32Array;
  coarseVec: Float32Array;
  spatialVec: Float32Array;
  dampedFineVec: Float32Array | null;
  dampedCoarseVec: Float32Array | null;
  dampedSpatialVec: Float32Array | null;
  aspectByte: number;
  strokeCount: number;
  effStrokes: number;
  totalCorners: number;
  isCursive: boolean;
  aspect: number;
}

function countStrokeCorners(stroke: HandStroke, minStep: number): number {
  if (stroke.length < 3) return 0;
  const pts: StrokePoint[] = [stroke[0]];
  for (let i = 1; i < stroke.length; i++) {
    const prev = pts[pts.length - 1];
    if (
      Math.hypot(stroke[i].x - prev.x, stroke[i].y - prev.y) >= minStep ||
      i === stroke.length - 1
    ) {
      pts.push(stroke[i]);
    }
  }
  let corners = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    const ax = pts[i].x - pts[i - 1].x;
    const ay = pts[i].y - pts[i - 1].y;
    const bx = pts[i + 1].x - pts[i].x;
    const by = pts[i + 1].y - pts[i].y;
    const la = Math.hypot(ax, ay);
    const lb = Math.hypot(bx, by);
    if (la < minStep * 0.5 || lb < minStep * 0.5) continue;
    const cosA = Math.max(-1, Math.min(1, (ax * bx + ay * by) / (la * lb)));
    if (cosA < 0.47) {
      corners++;
    }
  }
  return corners;
}

function finalizeGridVectors(rawGrid: Float32Array): {
  fineVec: Float32Array;
  coarseVec: Float32Array;
  spatialVec: Float32Array;
} {
  // 3×3 空间柔化模糊 + v^0.55 功率归一化
  const fineVec = new Float32Array(FEAT_DIM);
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
            fineVec[dst + d] += rawGrid[src + d] * k;
          }
        }
      }
    }
  }

  let normSq = 0;
  for (let i = 0; i < FEAT_DIM; i++) {
    const pv = fineVec[i] > 0 ? Math.pow(fineVec[i], 0.55) : 0;
    fineVec[i] = pv;
    normSq += pv * pv;
  }
  const invNorm = normSq > 1e-9 ? 1 / Math.sqrt(normSq) : 0;
  for (let i = 0; i < FEAT_DIM; i++) fineVec[i] *= invNorm;

  // 4×4×4 粗尺度金字塔（2×2 空间池化）
  const coarseVec = new Float32Array(COARSE_DIM);
  let cNormSq = 0;
  for (let cy = 0; cy < 4; cy++) {
    for (let cx = 0; cx < 4; cx++) {
      const cd = (cy * 4 + cx) * DIRS;
      const f00 = ((cy * 2) * GRID + cx * 2) * DIRS;
      const f10 = ((cy * 2) * GRID + cx * 2 + 1) * DIRS;
      const f01 = ((cy * 2 + 1) * GRID + cx * 2) * DIRS;
      const f11 = ((cy * 2 + 1) * GRID + cx * 2 + 1) * DIRS;
      for (let d = 0; d < DIRS; d++) {
        const v = fineVec[f00 + d] + fineVec[f10 + d] + fineVec[f01 + d] + fineVec[f11 + d];
        coarseVec[cd + d] = v;
        cNormSq += v * v;
      }
    }
  }
  const cInv = cNormSq > 1e-9 ? 1 / Math.sqrt(cNormSq) : 0;
  for (let i = 0; i < COARSE_DIM; i++) coarseVec[i] *= cInv;

  // 8×8 方向无关空间墨迹分布
  const spatialVec = new Float32Array(SPATIAL_DIM);
  let sNormSq = 0;
  for (let cell = 0; cell < SPATIAL_DIM; cell++) {
    const fb = cell * DIRS;
    const v = fineVec[fb] + fineVec[fb + 1] + fineVec[fb + 2] + fineVec[fb + 3];
    spatialVec[cell] = v;
    sNormSq += v * v;
  }
  const sInv = sNormSq > 1e-9 ? 1 / Math.sqrt(sNormSq) : 0;
  for (let i = 0; i < SPATIAL_DIM; i++) spatialVec[i] *= sInv;

  return { fineVec, coarseVec, spatialVec };
}

function extractInkFeatures(strokes: HandStroke[], computeDamped = true): ExtractedInkFeatures {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let sumW = 0;
  let sumX = 0;
  let sumY = 0;

  for (let s = 0; s < strokes.length; s++) {
    const st = strokes[s];
    if (st.length === 0) continue;
    for (let i = 0; i < st.length; i++) {
      const p = st[i];
      if (p.x < minX) minX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.x > maxX) maxX = p.x;
      if (p.y > maxY) maxY = p.y;
    }
    if (st.length === 1) {
      sumW += 1;
      sumX += st[0].x;
      sumY += st[0].y;
    } else {
      for (let i = 1; i < st.length; i++) {
        const len = Math.hypot(st[i].x - st[i - 1].x, st[i].y - st[i - 1].y);
        const w = Math.max(0.5, len);
        sumW += w;
        sumX += ((st[i - 1].x + st[i].x) * 0.5) * w;
        sumY += ((st[i - 1].y + st[i].y) * 0.5) * w;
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
  for (let s = 0; s < strokes.length; s++) {
    const st = strokes[s];
    if (st.length === 1) {
      const dx = st[0].x - meanX;
      const dy = st[0].y - meanY;
      varX += dx * dx;
      varY += dy * dy;
    } else {
      for (let i = 1; i < st.length; i++) {
        const len = Math.hypot(st[i].x - st[i - 1].x, st[i].y - st[i - 1].y);
        const w = Math.max(0.5, len);
        const mx = (st[i - 1].x + st[i].x) * 0.5 - meanX;
        const my = (st[i - 1].y + st[i].y) * 0.5 - meanY;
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

  const toNormX = (x: number) => Math.max(0.02, Math.min(0.98, 0.5 + (x - meanX) / sx));
  const toNormY = (y: number) => Math.max(0.02, Math.min(0.98, 0.5 + (y - meanY) / sy));

  const minCornerStep = Math.max(rawW, rawH) * 0.085;
  let totalCorners = 0;
  let maxCornersInOneStroke = 0;
  let upwardBacktrackLen = 0;
  let totalNormLen = 0;

  for (let s = 0; s < strokes.length; s++) {
    const c = countStrokeCorners(strokes[s], minCornerStep);
    totalCorners += c;
    if (c > maxCornersInOneStroke) maxCornersInOneStroke = c;
  }

  const rawGrid = new Float32Array(FEAT_DIM);
  const dampedGrid = computeDamped ? new Float32Array(FEAT_DIM) : null;
  const dirW = new Float32Array(DIRS);

  const splatInto = (target: Float32Array, nx: number, ny: number, weight: number) => {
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
      const dw = dirW[d];
      if (dw <= 0) continue;
      target[b00 + d] += w00 * dw;
      target[b10 + d] += w10 * dw;
      target[b01 + d] += w01 * dw;
      target[b11 + d] += w11 * dw;
    }
  };

  for (let s = 0; s < strokes.length; s++) {
    const st = strokes[s];
    if (st.length === 0) continue;
    if (st.length === 1) {
      dirW.fill(0.25);
      const nx = toNormX(st[0].x);
      const ny = toNormY(st[0].y);
      splatInto(rawGrid, nx, ny, 0.04);
      if (dampedGrid) splatInto(dampedGrid, nx, ny, 0.04);
      continue;
    }
    for (let i = 1; i < st.length; i++) {
      const x0 = toNormX(st[i - 1].x);
      const y0 = toNormY(st[i - 1].y);
      const x1 = toNormX(st[i].x);
      const y1 = toNormY(st[i].y);
      const dx = x1 - x0;
      const dy = y1 - y0;
      const segLen = Math.hypot(dx, dy);
      if (segLen < 1e-4) continue;
      totalNormLen += segLen;

      // 汉字规范笔画绝大多数自左向右、自上而下；明显“由下向上回挑”或“向左上反折回锋”多为连笔牵丝桥
      const isFlybackLigature =
        (dy < -0.008 && -dy > Math.abs(dx) * 0.55) || (dx < -0.01 && dy < -0.005);
      if (isFlybackLigature) upwardBacktrackLen += segLen;
      const ligatureFactor = isFlybackLigature ? 0.28 : 1.0;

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
      for (let k = 0; k < steps; k++) {
        const t = (k + 0.5) / steps;
        const px = x0 + dx * t;
        const py = y0 + dy * t;
        splatInto(rawGrid, px, py, stepW);
        if (dampedGrid) splatInto(dampedGrid, px, py, stepW * ligatureFactor);
      }
    }
  }

  const base = finalizeGridVectors(rawGrid);
  const flybackRatio = totalNormLen > 1e-4 ? upwardBacktrackLen / totalNormLen : 0;
  const effStrokes = Math.round(strokes.length + totalCorners * 0.72);
  // 连笔判定：单笔内多次大转折、高折角/笔画比、或存在明显回锋牵丝
  const isCursive =
    maxCornersInOneStroke >= 3 ||
    totalCorners >= Math.max(3, Math.ceil(strokes.length * 0.85)) ||
    flybackRatio >= 0.12 ||
    (strokes.length <= 5 && totalNormLen >= 3.2);

  const damped = computeDamped && dampedGrid && isCursive ? finalizeGridVectors(dampedGrid) : null;

  const aspectByte = Math.max(
    0,
    Math.min(255, Math.round(((Math.log2(Math.max(0.25, Math.min(4, aspect))) + 2) / 4) * 255))
  );

  return {
    fineVec: base.fineVec,
    coarseVec: base.coarseVec,
    spatialVec: base.spatialVec,
    dampedFineVec: damped?.fineVec ?? null,
    dampedCoarseVec: damped?.coarseVec ?? null,
    dampedSpatialVec: damped?.spatialVec ?? null,
    aspectByte,
    strokeCount: strokes.length,
    effStrokes,
    totalCorners,
    isCursive,
    aspect,
  };
}

/* ============================================================================
 * 2. 英文字母 A–Z / a–z 与数字 0–9 方向墨迹模板（统一 8×8×4 功率归一化空间）
 * ============================================================================ */

interface LatinTemplate {
  ch: string;
  strokes: number;
  aspectByte: number;
  fineVec: Float32Array;
  coarseVec: Float32Array;
}

const RAW_LATIN_SHAPES: Array<{ ch: string; pts: Array<Array<[number, number]>> }> = [
  { ch: 'A', pts: [[[50, 5], [12, 95]], [[50, 5], [88, 95]], [[26, 62], [74, 62]]] },
  { ch: 'a', pts: [[[22, 38], [52, 26], [76, 40], [76, 90]], [[76, 56], [42, 54], [20, 72], [38, 92], [74, 84]]] },
  { ch: 'B', pts: [[[20, 8], [20, 92]], [[20, 8], [68, 12], [74, 30], [54, 48], [20, 48], [72, 54], [80, 74], [62, 92], [20, 92]]] },
  { ch: 'b', pts: [[[22, 6], [22, 92]], [[22, 50], [56, 42], [78, 60], [72, 86], [44, 94], [22, 82]]] },
  { ch: 'C', pts: [[[82, 22], [54, 8], [24, 24], [14, 52], [24, 80], [54, 94], [82, 80]]] },
  { ch: 'c', pts: [[[78, 36], [52, 26], [26, 40], [22, 66], [34, 88], [62, 92], [80, 80]]] },
  { ch: 'D', pts: [[[20, 8], [20, 92]], [[20, 8], [62, 14], [84, 38], [84, 66], [60, 88], [20, 92]]] },
  { ch: 'd', pts: [[[76, 6], [76, 92]], [[76, 50], [44, 42], [22, 60], [28, 86], [54, 94], [76, 82]]] },
  { ch: 'E', pts: [[[22, 10], [22, 90]], [[22, 10], [80, 10]], [[22, 50], [70, 50]], [[22, 90], [82, 90]]] },
  { ch: 'e', pts: [[[24, 60], [80, 58], [76, 36], [52, 28], [26, 42], [22, 68], [38, 90], [76, 88]]] },
  { ch: 'F', pts: [[[24, 10], [24, 92]], [[24, 10], [80, 10]], [[24, 50], [68, 50]]] },
  { ch: 'f', pts: [[[74, 14], [54, 8], [40, 22], [40, 92]], [[20, 44], [68, 44]]] },
  { ch: 'G', pts: [[[80, 22], [52, 8], [22, 24], [14, 54], [24, 82], [54, 94], [82, 78], [82, 54], [54, 54]]] },
  { ch: 'g', pts: [[[74, 32], [46, 26], [22, 42], [26, 66], [52, 72], [74, 56]], [[74, 32], [74, 84], [54, 98], [26, 94]]] },
  { ch: 'H', pts: [[[20, 10], [20, 92]], [[80, 10], [80, 92]], [[20, 50], [80, 50]]] },
  { ch: 'h', pts: [[[22, 8], [22, 92]], [[22, 54], [48, 38], [72, 46], [76, 92]]] },
  { ch: 'I', pts: [[[50, 10], [50, 92]], [[28, 10], [72, 10]], [[28, 92], [72, 92]]] },
  { ch: 'i', pts: [[[50, 34], [50, 92]], [[50, 12], [50, 18]]] },
  { ch: 'J', pts: [[[66, 10], [66, 74], [48, 92], [26, 86], [18, 70]]] },
  { ch: 'K', pts: [[[22, 10], [22, 92]], [[78, 12], [24, 54]], [[36, 46], [82, 92]]] },
  { ch: 'L', pts: [[[24, 10], [24, 90], [82, 90]]] },
  { ch: 'M', pts: [[[14, 92], [18, 12], [50, 62], [82, 12], [86, 92]]] },
  { ch: 'm', pts: [[[14, 36], [14, 90]], [[14, 48], [32, 34], [48, 48], [48, 90]], [[48, 48], [66, 34], [84, 48], [84, 90]]] },
  { ch: 'N', pts: [[[18, 92], [18, 12], [82, 90], [82, 12]]] },
  { ch: 'n', pts: [[[22, 36], [22, 92]], [[22, 50], [52, 34], [76, 48], [78, 92]]] },
  { ch: 'O', pts: [[[50, 8], [22, 22], [14, 52], [24, 82], [50, 94], [78, 80], [86, 50], [76, 20], [50, 8]]] },
  { ch: 'P', pts: [[[22, 10], [22, 92]], [[22, 10], [68, 14], [78, 32], [64, 52], [22, 54]]] },
  { ch: 'Q', pts: [[[50, 8], [20, 24], [14, 54], [26, 82], [54, 90], [82, 74], [84, 42], [72, 16], [50, 8]], [[58, 66], [88, 94]]] },
  { ch: 'R', pts: [[[22, 10], [22, 92]], [[22, 10], [68, 14], [76, 34], [58, 52], [22, 52], [78, 92]]] },
  { ch: 'r', pts: [[[28, 36], [28, 92]], [[28, 52], [48, 34], [74, 36]]] },
  { ch: 'S', pts: [[[76, 20], [50, 8], [22, 22], [26, 44], [56, 54], [80, 70], [70, 90], [42, 94], [18, 82]]] },
  { ch: 'T', pts: [[[14, 12], [86, 12]], [[50, 12], [50, 92]]] },
  { ch: 't', pts: [[[46, 12], [46, 82], [62, 92], [76, 86]], [[22, 38], [72, 38]]] },
  { ch: 'U', pts: [[[18, 12], [20, 72], [38, 92], [64, 92], [80, 72], [82, 12]]] },
  { ch: 'V', pts: [[[16, 12], [50, 92], [84, 12]]] },
  { ch: 'W', pts: [[[10, 14], [28, 90], [50, 38], [72, 90], [90, 14]]] },
  { ch: 'X', pts: [[[18, 12], [82, 90]], [[82, 12], [18, 90]]] },
  { ch: 'Y', pts: [[[16, 12], [50, 52], [84, 12]], [[50, 52], [50, 92]]] },
  { ch: 'Z', pts: [[[16, 14], [84, 14], [16, 90], [84, 90]]] },
  { ch: '0', pts: [[[50, 8], [26, 24], [22, 54], [30, 84], [50, 94], [72, 82], [78, 52], [70, 22], [50, 8]]] },
  { ch: '2', pts: [[[22, 26], [48, 10], [76, 22], [74, 46], [20, 90], [84, 90]]] },
  { ch: '3', pts: [[[24, 16], [56, 10], [78, 24], [66, 46], [42, 48], [74, 58], [80, 80], [52, 94], [22, 84]]] },
  { ch: '4', pts: [[[66, 10], [18, 64], [86, 64]], [[66, 10], [66, 94]]] },
  { ch: '5', pts: [[[76, 12], [26, 12], [24, 46], [62, 44], [80, 66], [66, 90], [34, 94], [18, 82]]] },
  { ch: '6', pts: [[[68, 12], [36, 24], [20, 56], [26, 84], [54, 94], [78, 78], [72, 54], [46, 48], [22, 60]]] },
  { ch: '7', pts: [[[18, 14], [82, 14], [42, 92]]] },
  { ch: '8', pts: [[[50, 10], [26, 24], [34, 46], [70, 58], [78, 80], [50, 94], [22, 78], [30, 56], [68, 44], [74, 24], [50, 10]]] },
  { ch: '9', pts: [[[74, 34], [54, 12], [26, 22], [24, 46], [52, 54], [76, 38], [68, 92]]] },
];

let cachedLatinTemplates: LatinTemplate[] | null = null;
function getLatinTemplates(): LatinTemplate[] {
  if (cachedLatinTemplates) return cachedLatinTemplates;
  cachedLatinTemplates = RAW_LATIN_SHAPES.map((item) => {
    const strokes: HandStroke[] = item.pts.map((st) => st.map(([x, y]) => ({ x, y })));
    const feat = extractInkFeatures(strokes, false);
    return {
      ch: item.ch,
      strokes: strokes.length,
      aspectByte: feat.aspectByte,
      fineVec: feat.fineVec,
      coarseVec: feat.coarseVec,
    };
  });
  return cachedLatinTemplates;
}

/* ============================================================================
 * 3. 双阶段全库深度匹配 + 连笔自适应评分 + 宽幅双字连写词组联想
 * ============================================================================ */

function dot64(a: Float32Array, b: Float32Array, bOff: number): number {
  let s = 0;
  for (let k = 0; k < 64; k++) {
    s += a[k] * b[bOff + k];
  }
  return s;
}

function dot256U8(a: Float32Array, b: Uint8Array, bOff: number, norm: number): number {
  let s = 0;
  for (let k = 0; k < FEAT_DIM; k++) {
    s += a[k] * b[bOff + k];
  }
  return s / norm;
}

/**
 * 尝试检测宽幅画板上的左右双字连写（仅当宽高比 >= 1.8 且存在清晰横向谷底分隔时拆分，避免误拆单字如“川/林/明”）
 */
function trySplitTwoHorizontalChars(strokes: HandStroke[]): [HandStroke[], HandStroke[]] | null {
  if (strokes.length < 2) return null;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  const boxes = strokes.map((st) => {
    let sx0 = Infinity;
    let sx1 = -Infinity;
    for (const p of st) {
      if (p.x < sx0) sx0 = p.x;
      if (p.x > sx1) sx1 = p.x;
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    return { cx: (sx0 + sx1) * 0.5, x0: sx0, x1: sx1 };
  });
  const w = maxX - minX;
  const h = Math.max(1, maxY - minY);
  if (w / h < 1.82) return null;

  // 在中间 [30%, 70%] 区域寻找最宽的无笔画水平缝隙
  const ordered = boxes.map((b, idx) => ({ ...b, idx })).sort((a, b) => a.cx - b.cx);
  let bestSplit = -1;
  let bestGap = -Infinity;
  let leftMaxX = ordered[0].x1;
  for (let i = 0; i < ordered.length - 1; i++) {
    if (ordered[i].x1 > leftMaxX) leftMaxX = ordered[i].x1;
    const rightMinX = ordered[i + 1].x0;
    const splitX = (leftMaxX + rightMinX) * 0.5;
    const rel = (splitX - minX) / w;
    if (rel >= 0.28 && rel <= 0.72) {
      const gap = rightMinX - leftMaxX;
      if (gap > bestGap) {
        bestGap = gap;
        bestSplit = i;
      }
    }
  }
  if (bestSplit < 0 || bestGap < w * 0.03) return null;

  const leftStrokes = ordered.slice(0, bestSplit + 1).map((o) => strokes[o.idx]);
  const rightStrokes = ordered.slice(bestSplit + 1).map((o) => strokes[o.idx]);
  if (leftStrokes.length === 0 || rightStrokes.length === 0) return null;
  return [leftStrokes, rightStrokes];
}

function scoreSingleCharCandidates(
  validStrokes: HandStroke[],
  model: LoadedHandwritingModel | null,
  limit: number,
  contextPrevChar?: string
): { items: Array<{ ch: string; score: number }>; isCursive: boolean } {
  const q = extractInkFeatures(validStrokes, true);
  const userStrokes = q.strokeCount;
  const isCursive = q.isCursive;

  const quickBoost = new Map<string, number>();
  if (userStrokes === 1 && !isCursive) {
    if (q.aspect >= 2.8) quickBoost.set('一', 0.22);
    else if (q.aspect <= 0.34) {
      quickBoost.set('1', 0.14);
      quickBoost.set('I', 0.12);
      quickBoost.set('l', 0.1);
    }
  }

  // 上下文前字续词集合（若当前输入框末尾已有汉字，从 48,000 现代词典提取常见续字做轻度语境加权）
  const loadedDict = getLoadedPinyinDict();
  const contextNextSet =
    contextPrevChar && loadedDict?.bigramNextMap.get(contextPrevChar)
      ? new Set(loadedDict.bigramNextMap.get(contextPrevChar))
      : null;

  const scored: Array<{ ch: string; score: number }> = [];

  if (model) {
    const {
      chars,
      strokeCounts,
      effStrokeCounts,
      aspectBytes,
      freqBytes,
      features,
      norms,
      coarseFeatures,
      spatialFeatures,
    } = model;
    const count = chars.length;

    // 阶段 1：使用 4×4×4 粗金字塔 + 8×8 空间墨迹全库 6,800 字零漏筛初选（连笔模式下深度扩大至 Top 1,350）
    const stage1Cap = isCursive ? 1350 : 850;
    const stage1: Array<{ idx: number; coarse: number; spatial: number }> = [];

    for (let i = 0; i < count; i++) {
      const refStrokes = strokeCounts[i];

      // 仅排除明显不可能的极端笔画差距，绝不误杀连笔合并字（如 12 笔“逼”写成 5~7 笔！）
      if (userStrokes >= 5 && refStrokes < userStrokes - 4) continue;
      if (!isCursive && userStrokes === 1 && refStrokes > 7) continue;
      if (!isCursive && refStrokes > Math.max(userStrokes + 6, Math.ceil(userStrokes * 1.9))) {
        continue;
      }

      const cBase = i * COARSE_DIM;
      let coarse = dot64(q.coarseVec, coarseFeatures, cBase);
      if (q.dampedCoarseVec) {
        const dc = dot64(q.dampedCoarseVec, coarseFeatures, cBase);
        if (dc > coarse) coarse = dc;
      }
      if (coarse < (isCursive ? 0.24 : 0.30)) continue;

      const sBase = i * SPATIAL_DIM;
      let spatial = dot64(q.spatialVec, spatialFeatures, sBase);
      if (q.dampedSpatialVec) {
        const ds = dot64(q.dampedSpatialVec, spatialFeatures, sBase);
        if (ds > spatial) spatial = ds;
      }

      stage1.push({ idx: i, coarse, spatial });
    }

    stage1.sort((a, b) => b.coarse * 0.72 + b.spatial * 0.28 - (a.coarse * 0.72 + a.spatial * 0.28));
    const refineCount = Math.min(stage1.length, stage1Cap);

    // 阶段 2：8×8×4 精细方向场 + 粗金字塔 + 空间密度 + 非对称连笔等效笔画 + 上下文语境融合打分
    for (let r = 0; r < refineCount; r++) {
      const { idx: i, coarse, spatial } = stage1[r];
      const fBase = i * FEAT_DIM;
      let fine = dot256U8(q.fineVec, features, fBase, norms[i]);
      if (q.dampedFineVec) {
        const df = dot256U8(q.dampedFineVec, features, fBase, norms[i]);
        if (df > fine) fine = df;
      }
      if (fine < (isCursive ? 0.22 : 0.26)) continue;

      const refStrokes = strokeCounts[i];
      const refEff = effStrokeCounts[i];

      // 非对称笔画兼容性：连笔时用户笔画往往少于标准笔画（多笔合为一笔），以折角等效笔画为核心不惩罚连笔合并
      let strokeCompat: number;
      if (isCursive) {
        const effDiff = Math.abs(q.effStrokes - refEff);
        const effSigma = Math.max(4.5, refEff * 0.42);
        const effSim = Math.exp(-((effDiff * effDiff) / (2 * effSigma * effSigma)));
        const insideCursiveWindow =
          refStrokes >= Math.max(1, userStrokes - 1) &&
          refStrokes <= Math.max(q.effStrokes + 4, Math.ceil(userStrokes * 2.4));
        const rawPenalty =
          refStrokes < userStrokes - 1
            ? Math.exp(-Math.pow((userStrokes - refStrokes) / 3.2, 2))
            : insideCursiveWindow
              ? 1.0
              : Math.exp(-Math.pow((refStrokes - q.effStrokes - 3) / 6.0, 2));
        strokeCompat = effSim * 0.55 + rawPenalty * 0.45;
      } else {
        const rawDiff = Math.abs(userStrokes - refStrokes);
        const effDiff = Math.abs(q.effStrokes - refEff);
        const minDiff = Math.min(rawDiff, effDiff * 0.9);
        const sigma = Math.max(2.6, refStrokes * 0.36);
        strokeCompat = Math.exp(-((minDiff * minDiff) / (2 * sigma * sigma)));
      }

      const aspDiff = Math.abs(q.aspectByte - aspectBytes[i]) / 255;
      const aspSim = Math.max(0, 1 - aspDiff * (isCursive ? 1.85 : 2.15));

      const freqPrior = freqBytes[i] / 255;
      const ch = chars[i];
      const userBoost = Math.min(0.04, getImeCandidateBoost(ch) * 0.008);
      const contextBoost = contextNextSet?.has(ch) ? (isCursive ? 0.062 : 0.042) : 0;
      const qb = quickBoost.get(ch) ?? 0;

      // 连笔模式下提高空间分布与粗金字塔权重，降低盲目词频压制，确保复杂连笔字（如“逼”）冲入最前列
      const total = isCursive
        ? fine * 0.48 +
          coarse * 0.25 +
          spatial * 0.14 +
          aspSim * 0.045 +
          strokeCompat * 0.05 +
          freqPrior * 0.035 +
          contextBoost +
          userBoost +
          qb
        : fine * 0.54 +
          coarse * 0.22 +
          spatial * 0.09 +
          aspSim * 0.055 +
          strokeCompat * 0.055 +
          freqPrior * 0.04 +
          contextBoost +
          userBoost +
          qb;

      scored.push({ ch, score: total });
    }
  }

  // 英文与数字识别（仅笔画 <= 4 且非复杂汉字连笔时参与竞争）
  if (userStrokes <= 4 && q.effStrokes <= 6) {
    const latin = getLatinTemplates();
    for (let i = 0; i < latin.length; i++) {
      const tpl = latin[i];
      const strokeDiff = Math.abs(userStrokes - tpl.strokes);
      if (strokeDiff > 2) continue;

      let fine = 0;
      for (let k = 0; k < FEAT_DIM; k++) fine += q.fineVec[k] * tpl.fineVec[k];
      if (fine < 0.44) continue;
      let coarse = 0;
      for (let k = 0; k < COARSE_DIM; k++) coarse += q.coarseVec[k] * tpl.coarseVec[k];

      const aspDiff = Math.abs(q.aspectByte - tpl.aspectByte) / 255;
      const aspSim = Math.max(0, 1 - aspDiff * 2.1);
      const strokeSim = Math.exp(-((strokeDiff * strokeDiff) / 3.5));
      const userBoost = Math.min(0.04, getImeCandidateBoost(tpl.ch) * 0.008);
      const qb = quickBoost.get(tpl.ch) ?? 0;

      const total =
        fine * 0.54 + coarse * 0.22 + aspSim * 0.08 + strokeSim * 0.08 + 0.025 + userBoost + qb;
      scored.push({ ch: tpl.ch, score: total });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return { items: scored.slice(0, Math.max(limit, 30)), isCursive };
}

export function recognizeHandwritingWithModel(
  strokes: HandStroke[],
  model: LoadedHandwritingModel | null,
  limit = 100,
  contextPrevChar?: string
): string[] {
  if (!strokes || strokes.length === 0) return [];
  const validStrokes = strokes.filter((s) => s.length > 0);
  if (validStrokes.length === 0) return [];

  const single = scoreSingleCharCandidates(validStrokes, model, limit, contextPrevChar);
  const out: string[] = [];
  const seen = new Set<string>();
  const push = (s: string) => {
    if (s && !seen.has(s) && out.length < limit) {
      seen.add(s);
      out.push(s);
    }
  };

  // 若用户在宽幅画板上左右并排连写两个字，补充校验合法现代双字词置于候选前排
  const loadedDict = getLoadedPinyinDict();
  const split = loadedDict ? trySplitTwoHorizontalChars(validStrokes) : null;
  if (split && loadedDict) {
    const [leftSt, rightSt] = split;
    const leftRes = scoreSingleCharCandidates(leftSt, model, 10, contextPrevChar);
    const rightRes = scoreSingleCharCandidates(rightSt, model, 12);
    const wordPairs: Array<{ word: string; score: number }> = [];
    for (let li = 0; li < Math.min(8, leftRes.items.length); li++) {
      for (let ri = 0; ri < Math.min(10, rightRes.items.length); ri++) {
        const w = leftRes.items[li].ch + rightRes.items[ri].ch;
        if (loadedDict.wordSet.has(w)) {
          wordPairs.push({
            word: w,
            score: (leftRes.items[li].score + rightRes.items[ri].score) * 0.5,
          });
        }
      }
    }
    wordPairs.sort((a, b) => b.score - a.score);
    for (let i = 0; i < Math.min(5, wordPairs.length); i++) {
      push(wordPairs[i].word);
    }
  }

  // 单字深度候选（最多补满 limit 条）
  for (let i = 0; i < single.items.length && out.length < limit; i++) {
    push(single.items[i].ch);
  }

  // 若开启连笔深度猜测且输入框已有前字，也把“高置信首字+高频连词”中的优质词联想补充在合适位次，不抢占单字首排
  if (single.isCursive && loadedDict && single.items.length > 0 && out.length < limit) {
    const topChar = single.items[0].ch;
    const nextChars = loadedDict.bigramNextMap.get(topChar);
    if (nextChars && single.items[0].score >= 0.58) {
      // 在前 8 个单字之后插入最多 4 个高频联想词（方便连笔写完首字直接选整词）
      const insertAt = Math.min(8, out.length);
      const phrasesToAdd: string[] = [];
      for (let i = 0; i < nextChars.length && phrasesToAdd.length < 4; i++) {
        const w = topChar + nextChars[i];
        if (!seen.has(w) && loadedDict.wordSet.has(w)) {
          seen.add(w);
          phrasesToAdd.push(w);
        }
      }
      if (phrasesToAdd.length > 0) {
        out.splice(insertAt, 0, ...phrasesToAdd);
        if (out.length > limit) out.length = limit;
      }
    }
  }

  return out;
}

export function recognizeHandwriting(
  strokes: HandStroke[],
  limit = 100,
  contextPrevChar?: string
): string[] {
  return recognizeHandwritingWithModel(strokes, getLoadedHandwritingModel(), limit, contextPrevChar);
}
