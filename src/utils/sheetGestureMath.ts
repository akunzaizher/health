export interface PullDownCloseInput {
  offsetY: number;
  velocityY?: number;
  sheetHeight?: number;
}

export const SHEET_DRAG_ACTIVATE_DY = 8;
export const SHEET_CLOSE_DISTANCE_THRESHOLD = 46;
export const SHEET_FLICK_MIN_DISTANCE = 28;
export const SHEET_FLICK_MIN_VELOCITY = 0.48;
export const BACKDROP_TAP_MAX_MOVE_PX = 18;

/**
 * 判断外部蒙层轻点是否有效（允许手指轻微抖动，拦截下拉通知栏等长距离滑动）。
 */
export function isValidBackdropTap(
  startX: number,
  startY: number,
  endX: number,
  endY: number
): boolean {
  if (
    !Number.isFinite(startX) ||
    !Number.isFinite(startY) ||
    !Number.isFinite(endX) ||
    !Number.isFinite(endY)
  ) {
    return false;
  }
  return Math.hypot(endX - startX, endY - startY) <= BACKDROP_TAP_MAX_MOVE_PX;
}

/**
 * 根据手指相对锚点的纵向位移计算抽屉实时位移：
 * - 页面正常展示时不可向上滑动（严格钳制 >= 0）；
 * - 向下滑出后，手指按住可在 [0, ∞) 区间内自由上下 1:1 跟手滑动。
 */
export function computeSheetDragOffset(rawDy: number): number {
  return rawDy > 0 ? rawDy : 0;
}

/**
 * 计算自适应隐形收回线距离（相对于抽屉静止顶边）：
 * - 按抽屉高度约 8% 自适应定位（区间 36px–56px），单手轻快下滑即可轻松过线并松手收回。
 */
export function getSheetDismissLineOffset(sheetHeight?: number): number {
  if (typeof sheetHeight !== 'number' || !Number.isFinite(sheetHeight) || sheetHeight <= 0) {
    return SHEET_CLOSE_DISTANCE_THRESHOLD;
  }
  return Math.round(Math.min(56, Math.max(36, sheetHeight * 0.08)));
}

/**
 * 判断抽屉当前下拉位移是否已越过隐形收回线。
 */
export function hasCrossedDismissLine(offsetY: number, sheetHeight?: number): boolean {
  return offsetY >= getSheetDismissLineOffset(sheetHeight);
}

/**
 * 判断底部抽屉在手指松开时是否应收回：
 * - 越过隐形收回线直接收回；
 * - 或短距离明显向下快甩（位移 >= 28px 且速度 >= 0.48 px/ms）顺势收回；
 * - 按住期间永不提前收回，轻微误触松手则平滑回弹。
 */
export function shouldCommitPullDownClose({
  offsetY,
  velocityY = 0,
  sheetHeight,
}: PullDownCloseInput): boolean {
  if (hasCrossedDismissLine(offsetY, sheetHeight)) return true;
  return offsetY >= SHEET_FLICK_MIN_DISTANCE && velocityY >= SHEET_FLICK_MIN_VELOCITY;
}

/**
 * 按剩余滑出距离与当前速度动态计算收回动画时长（175ms–260ms），兼顾跟手利落与丝滑柔顺。
 */
export function computeSheetExitDurationMs(remainingPx: number, velocity: number): number {
  const safeDist = Math.max(120, remainingPx);
  const safeVel = Math.max(0.25, Math.abs(velocity));
  const raw = safeDist / (safeVel * 2.1 + 1.45);
  return Math.round(Math.min(260, Math.max(175, raw)));
}
