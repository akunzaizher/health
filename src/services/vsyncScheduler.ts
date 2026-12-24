export interface VsyncMetrics {
  hz: number;
  frameMs: number;
  frameSec: number;
}

const STANDARD_REFRESH_RATES = [60, 90, 120, 144, 165, 240, 360] as const;

let currentMetrics: VsyncMetrics = {
  hz: 60,
  frameMs: 1000 / 60,
  frameSec: 1 / 60,
};
let initialized = false;
let sampleRafId: number | null = null;
let visibilityHandler: (() => void) | null = null;

/**
 * 将实测或原生上报的屏幕刷新率对齐到常见物理档位，不设人为上限以完整跟随原生 VSync。
 */
export function normalizeRefreshRateHz(rawHz: number): number {
  if (!Number.isFinite(rawHz) || rawHz <= 0) return 60;
  const clamped = Math.max(30, rawHz);
  let nearest: number = STANDARD_REFRESH_RATES[0];
  let bestDiff = Math.abs(clamped - nearest);
  for (let i = 1; i < STANDARD_REFRESH_RATES.length; i += 1) {
    const candidate = STANDARD_REFRESH_RATES[i];
    const diff = Math.abs(clamped - candidate);
    if (diff < bestDiff) {
      bestDiff = diff;
      nearest = candidate;
    }
  }
  return bestDiff <= 3 ? nearest : Math.round(clamped);
}

/**
 * 统一限制基于 VSync 的物理积分步长，防止掉帧或首帧时间戳偏差引发动画抽搐。
 */
export function clampVsyncDtSec(deltaMs: number): number {
  if (!Number.isFinite(deltaMs) || deltaMs <= 0) {
    return Math.min(0.032, Math.max(0.002, currentMetrics.frameSec));
  }
  return Math.min(0.032, Math.max(0.002, deltaMs / 1000));
}

export function getVsyncMetrics(): VsyncMetrics {
  return currentMetrics;
}

function applyVsyncHz(rawHz: number): void {
  const hz = normalizeRefreshRateHz(rawHz);
  currentMetrics = {
    hz,
    frameMs: 1000 / hz,
    frameSec: 1 / hz,
  };
  if (typeof document !== 'undefined') {
    document.documentElement.style.setProperty('--vl-vsync-hz', String(hz));
  }
}

function readNativeDisplayHz(): number | null {
  if (typeof window === 'undefined') return null;
  const val = (window as unknown as { __VL_DISPLAY_HZ__?: unknown }).__VL_DISPLAY_HZ__;
  return typeof val === 'number' && Number.isFinite(val) && val >= 30 ? val : null;
}

function sampleRafRefreshRate(): void {
  if (typeof window === 'undefined' || typeof requestAnimationFrame !== 'function') return;
  if (sampleRafId !== null) {
    window.cancelAnimationFrame(sampleRafId);
    sampleRafId = null;
  }

  const nativeHz = readNativeDisplayHz();
  if (nativeHz !== null) {
    applyVsyncHz(nativeHz);
  }

  const deltas: number[] = [];
  let lastTs: number | null = null;
  let count = 0;

  const step = (ts: number) => {
    sampleRafId = null;
    if (lastTs !== null) {
      const dt = ts - lastTs;
      if (dt >= 1 && dt <= 40) {
        deltas.push(dt);
      }
    }
    lastTs = ts;
    count += 1;
    if (count < 11 && deltas.length < 10) {
      sampleRafId = window.requestAnimationFrame(step);
      return;
    }
    if (deltas.length >= 4) {
      deltas.sort((a, b) => a - b);
      // 取低四分位偏中位，避免单帧偶发波动拉低目标高刷率
      const pickIdx = Math.max(0, Math.floor((deltas.length - 1) * 0.35));
      const measuredHz = 1000 / deltas[pickIdx];
      const finalNative = readNativeDisplayHz();
      applyVsyncHz(finalNative !== null ? Math.max(finalNative, measuredHz) : measuredHz);
    }
  };

  sampleRafId = window.requestAnimationFrame(step);
}

/**
 * 初始化全局 VSync 垂直同步指标（启动与回到前台时按需短采样 10 帧，空闲 0% CPU）。
 */
export function initGlobalVsync(): void {
  if (typeof window === 'undefined' || initialized) return;
  initialized = true;
  sampleRafRefreshRate();
  visibilityHandler = () => {
    if (document.visibilityState === 'visible') {
      sampleRafRefreshRate();
    }
  };
  document.addEventListener('visibilitychange', visibilityHandler);
}

/**
 * 对齐两次连续 VSync 垂直同步帧后执行回调，用于替代同步读取 offsetWidth/offsetHeight 强制回流。
 */
export function afterNextVsync(cb: () => void): () => void {
  if (typeof window === 'undefined' || typeof requestAnimationFrame !== 'function') {
    cb();
    return () => {};
  }
  let raf2: number | null = null;
  const raf1 = window.requestAnimationFrame(() => {
    raf2 = window.requestAnimationFrame(() => {
      raf2 = null;
      cb();
    });
  });
  return () => {
    window.cancelAnimationFrame(raf1);
    if (raf2 !== null) {
      window.cancelAnimationFrame(raf2);
      raf2 = null;
    }
  };
}
