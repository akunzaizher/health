/**
 * 全局智能展开滚动工具：
 * - 当展开后的完整卡片在当前滚动视口内已经可以一面完整展示时，页面保持静止不动；
 * - 仅当展开内容超出底部可视区，或上方旧项收起导致当前项顶出视口上方时，
 *   先在绘制前同步锚定防闪跳，再平滑滚动将该项置顶展示。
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

  const currentOffset = targetRect.top - scrollerRect.top;
  const shiftedUpByCollapse =
    prevOffsetTop !== null && currentOffset < prevOffsetTop - 4;

  // 情况 1：上方没有塌陷移位，且整张展开后的卡片已经完整落在当前一面视口内 -> 页面保持静止不动
  if (!shiftedUpByCollapse && targetRect.top >= visibleTop && targetRect.bottom <= visibleBottom) {
    return;
  }

  const contentY = scroller.scrollTop + currentOffset;
  const targetTop = Math.max(0, Math.round(contentY - topPadding));

  // 情况 2：上方旧展开项收起导致当前点击项上移 -> 绘制前先同步锚定到点击前位置防闪跳
  if (shiftedUpByCollapse) {
    const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    const anchorTop = Math.max(
      0,
      Math.min(maxScroll, Math.round(contentY - Math.max(0, prevOffsetTop!)))
    );
    scroller.scrollTop = anchorTop;

    // 锚定后再次检查：若整张展开卡已经可以在当前一面完整展示，则直接原地静止展开，无需再额外滚动
    const anchoredRect = targetEl.getBoundingClientRect();
    if (anchoredRect.top >= visibleTop && anchoredRect.bottom <= visibleBottom) {
      return;
    }
  }

  // 情况 3：展开后的内容一面装不下（或仍超出可视区） -> 平滑滚动至该项最顶端
  const rafId = window.requestAnimationFrame(() => {
    scroller.scrollTo({ top: targetTop, behavior: 'smooth' });
  });
  return () => window.cancelAnimationFrame(rafId);
}
