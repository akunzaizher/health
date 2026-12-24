export interface SwipePageDecisionInput {
  currentIndex: number;
  pageCount: number;
  offsetX: number;
  velocityX: number;
  pageWidth: number;
  /** 是否允许首尾无限循环切换（默认 true：今日 <-> 设置） */
  circular?: boolean;
}

/**
 * 计算水平翻页松手后的目标页索引（支持高灵敏度短距快甩与首尾循环切换）。
 */
export function resolveSwipePageTarget({
  currentIndex,
  pageCount,
  offsetX,
  velocityX,
  pageWidth,
  circular = true,
}: SwipePageDecisionInput): number {
  if (pageCount <= 1) return 0;
  const safeW = Math.max(180, pageWidth);
  const distThreshold = safeW * 0.14;
  const flickDist = 18;
  const flickVel = 0.22;

  // 向左滑（offsetX < 0）-> 下一页
  if (offsetX <= -distThreshold || (offsetX <= -flickDist && velocityX <= -flickVel)) {
    if (currentIndex < pageCount - 1) return currentIndex + 1;
    return circular ? 0 : currentIndex;
  }
  // 向右滑（offsetX > 0）-> 上一页
  if (offsetX >= distThreshold || (offsetX >= flickDist && velocityX >= flickVel)) {
    if (currentIndex > 0) return currentIndex - 1;
    return circular ? pageCount - 1 : currentIndex;
  }
  return currentIndex;
}

/**
 * 根据剩余位移与松手速度计算与屏幕刷新率无缝衔接的翻页时长（165ms–250ms）。
 */
export function computePagerSnapDurationMs(remainingPx: number, velocityX: number): number {
  const safeDist = Math.max(40, Math.abs(remainingPx));
  const safeVel = Math.max(0.2, Math.abs(velocityX));
  const raw = safeDist / (safeVel * 2.1 + 1.45);
  return Math.round(Math.min(250, Math.max(165, raw)));
}
