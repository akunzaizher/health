/**
 * 无限循环滚轮数学工具（确保上下无限滑动时零视觉跳变、亚像素相位完整保留）
 */

export function getInfiniteWheelCopyCount(itemCount: number): number {
  if (itemCount <= 1) return 1;
  if (itemCount <= 15) return 7;
  if (itemCount <= 40) return 5;
  return 3;
}

export function getCanonicalInfiniteScrollTop(
  itemIndex: number,
  itemCount: number,
  itemHeight: number
): number {
  if (itemCount <= 0) return 0;
  const safeIdx = ((itemIndex % itemCount) + itemCount) % itemCount;
  const copies = getInfiniteWheelCopyCount(itemCount);
  const midCycle = Math.floor(copies / 2);
  return (midCycle * itemCount + safeIdx) * itemHeight;
}

/**
 * 当滚动位置接近首尾拷贝区时，按整数倍周期无感重置回中间拷贝区。
 * 返回 null 表示仍在安全区无需调整。
 */
export function recenterInfiniteScrollTop(
  scrollTop: number,
  itemCount: number,
  itemHeight: number
): number | null {
  if (itemCount <= 1 || itemHeight <= 0) return null;
  const copies = getInfiniteWheelCopyCount(itemCount);
  if (copies < 3) return null;
  const cyclePx = itemCount * itemHeight;
  const midCycle = Math.floor(copies / 2);
  const lowBound = cyclePx * 0.75;
  const highBound = cyclePx * (copies - 1.25);

  if (scrollTop < lowBound || scrollTop > highBound) {
    const logicalPos = ((scrollTop % cyclePx) + cyclePx) % cyclePx;
    return midCycle * cyclePx + logicalPos;
  }
  return null;
}

export function resolveInfiniteWheelIndex(
  scrollTop: number,
  itemCount: number,
  itemHeight: number
): { flatIndex: number; logicalIndex: number } {
  if (itemCount <= 0 || itemHeight <= 0) {
    return { flatIndex: 0, logicalIndex: 0 };
  }
  const flatIndex = Math.max(0, Math.round(scrollTop / itemHeight));
  const logicalIndex = ((flatIndex % itemCount) + itemCount) % itemCount;
  return { flatIndex, logicalIndex };
}
