export interface SwipePageDecisionInput {
  currentIndex: number;
  pageCount: number;
  offsetX: number;
  velocityX: number;
  pageWidth: number;
}

/**
 * 计算水平翻页松手后的目标页索引（支持距离过线与短距快甩，首尾页严格钳制不越界）。
 */
export function resolveSwipePageTarget({
  currentIndex,
  pageCount,
  offsetX,
  velocityX,
  pageWidth,
}: SwipePageDecisionInput): number {
  if (pageCount <= 1) return 0;
  const safeW = Math.max(180, pageWidth);
  const distThreshold = safeW * 0.2;
  const flickDist = 28;
  const flickVel = 0.32;

  // 向左滑（offsetX < 0）-> 下一页
  if (
    currentIndex < pageCount - 1 &&
    (offsetX <= -distThreshold || (offsetX <= -flickDist && velocityX <= -flickVel))
  ) {
    return currentIndex + 1;
  }
  // 向右滑（offsetX > 0）-> 上一页
  if (
    currentIndex > 0 &&
    (offsetX >= distThreshold || (offsetX >= flickDist && velocityX >= flickVel))
  ) {
    return currentIndex - 1;
  }
  return currentIndex;
}

/**
 * 根据剩余位移与松手速度计算与屏幕刷新率无缝衔接的翻页时长（180ms–275ms）。
 */
export function computePagerSnapDurationMs(remainingPx: number, velocityX: number): number {
  const safeDist = Math.max(40, Math.abs(remainingPx));
  const safeVel = Math.max(0.2, Math.abs(velocityX));
  const raw = safeDist / (safeVel * 1.9 + 1.35);
  return Math.round(Math.min(275, Math.max(180, raw)));
}
