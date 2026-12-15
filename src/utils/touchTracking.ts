/**
 * 移动端单主指触控追踪工具（基于 Touch.identifier）：
 * - 锁定首根有效触点的 identifier，中途新增副指（如掌心/虎口/另一手指误触）不会破坏进行中的手势状态，杜绝定格；
 * - 副指先松开时主指继续跟手，主指先松开或全部触点清空时安全结算归位；
 * - 纵向弹性滚动支持主指松开时无缝交接给仍在屏上的剩余手指（零坐标跳变）。
 */

export interface TouchPointLike {
  readonly identifier: number;
  readonly clientX: number;
  readonly clientY: number;
}

export interface TouchListLike {
  readonly length: number;
  [index: number]: TouchPointLike;
}

export interface TouchEventLike {
  readonly touches: TouchListLike;
  readonly changedTouches: TouchListLike;
}

export function findTouchById(
  list: TouchListLike | null | undefined,
  id: number | null
): TouchPointLike | null {
  if (!list || id === null) return null;
  for (let i = 0; i < list.length; i += 1) {
    const t = list[i];
    if (t && t.identifier === id) return t;
  }
  return null;
}

export function hasTouchId(
  list: TouchListLike | null | undefined,
  id: number | null
): boolean {
  return findTouchById(list, id) !== null;
}

/**
 * 判断本次 touchend 是否应结束当前主指手势（适用于横向翻页 / 叠卡 / 抽屉 / 右滑返回）：
 * - 副指抬起且主指仍在屏上 → 返回 false，继续跟手；
 * - 主指抬起或屏上已无触点 → 返回 true，触发结算或回弹。
 */
export function shouldEndPrimaryTouch(
  e: TouchEventLike,
  activeTouchId: number | null
): boolean {
  if (activeTouchId === null) return false;
  if (e.touches.length === 0) return true;
  if (hasTouchId(e.changedTouches, activeTouchId)) return true;
  return !hasTouchId(e.touches, activeTouchId);
}

export type VerticalTouchEndDecision =
  | { kind: 'ignore' }
  | { kind: 'relay'; nextTouch: TouchPointLike }
  | { kind: 'end' };

/**
 * 纵向滚动专用 touchend 决策（支持双指接力滚长列表）：
 * - 副指松开、主指仍在屏上 → ignore；
 * - 主指松开、屏上仍有其他手指 → relay（切换到剩余首指并重置锚点，零跳变）；
 * - 所有手指离开 → end（执行弹性回弹或惯性滑行）。
 */
export function resolveVerticalTouchEnd(
  e: TouchEventLike,
  activeTouchId: number | null
): VerticalTouchEndDecision {
  if (activeTouchId === null) {
    return e.touches.length === 0 ? { kind: 'end' } : { kind: 'ignore' };
  }
  if (e.touches.length === 0) {
    return { kind: 'end' };
  }
  const primaryLeft =
    hasTouchId(e.changedTouches, activeTouchId) || !hasTouchId(e.touches, activeTouchId);
  if (!primaryLeft) {
    return { kind: 'ignore' };
  }
  const nextTouch = e.touches[0];
  return nextTouch ? { kind: 'relay', nextTouch } : { kind: 'end' };
}

/**
 * 系统中断兜底（如三指截屏、切后台、来电失焦导致浏览器漏发 touchend）：
 * 自动回调安全归位，防止任何 transform / dragging 状态残留定格。
 */
export function attachGestureInterruptGuards(onInterrupt: () => void): () => void {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return () => undefined;
  }
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') {
      onInterrupt();
    }
  };
  const onBlur = () => {
    onInterrupt();
  };
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('blur', onBlur);
  return () => {
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('blur', onBlur);
  };
}
