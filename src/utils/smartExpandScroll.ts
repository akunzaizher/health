/**
 * 全局智能展开滚动工具：
 * - 只要展开后的完整卡片在不改变滚动位置时已经完整落在当前视口内，页面绝对静止不动；
 * - 仅当上方大段旧展开内容收起把目标项顶出视口顶部，或展开后的内容超出视口底部时，
 *   才先锚定防闪跳再平滑滚动到目标项顶端。
 */
export function smartScrollExpandedIntoView(
  scroller: HTMLElement | null,
  targetEl: HTMLElement | null,
  prevOffsetTop: number | null = null,
  topPadding = 10
): (() => void) | undefined {
  if (!scroller || !targetEl) return;

  const scrollerRect = scroller.getBoundingClientRect();
  const targetRect = targetEl.getBoundingClientRect();
  const inner = scroller.firstElementChild as HTMLElement | null;
  const bottomPad = inner ? parseFloat(getComputedStyle(inner).paddingBottom) || 12 : 12;
  const visibleTop = scrollerRect.top + 4;
  const visibleBottom = scrollerRect.bottom - Math.min(12, Math.max(6, bottomPad * 0.4));

  // 情况 1：不调整 scrollTop 时，整张展开后的卡片已经完整落在当前一面视口内 -> 页面保持完全静止
  if (targetRect.top >= visibleTop && targetRect.bottom <= visibleBottom) {
    return;
  }

  const currentOffset = targetRect.top - scrollerRect.top;
  const contentY = scroller.scrollTop + currentOffset;
  const targetTop = Math.max(0, Math.round(contentY - topPadding));
  const shiftedUpByCollapse =
    prevOffsetTop !== null && currentOffset < prevOffsetTop - 4;

  // 情况 2：上方大段旧展开项收起导致当前点击项被挤出视口顶部 -> 绘制前先同步锚定到点击前位置防闪跳
  if (shiftedUpByCollapse && targetRect.top < visibleTop) {
    const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    const anchorTop = Math.max(
      0,
      Math.min(maxScroll, Math.round(contentY - Math.max(0, prevOffsetTop!)))
    );
    scroller.scrollTop = anchorTop;

    const anchoredRect = targetEl.getBoundingClientRect();
    if (anchoredRect.top >= visibleTop && anchoredRect.bottom <= visibleBottom) {
      return;
    }
  }

  // 情况 3：展开后的内容一面装不下（或被挤出可视区） -> 平滑滚动至该项最顶端
  const rafId = window.requestAnimationFrame(() => {
    scroller.scrollTo({ top: targetTop, behavior: 'smooth' });
  });
  return () => window.cancelAnimationFrame(rafId);
}
