import { useEffect, useRef, type RefObject } from 'react';
import {
  attachGestureInterruptGuards,
  findTouchById,
  shouldEndPrimaryTouch,
} from './touchTracking';

export interface SwipeBackDecisionInput {
  offsetX: number;
  velocityX: number;
}

export const SWIPE_BACK_ACTIVATE_DX = 12;
export const SWIPE_BACK_DISTANCE_THRESHOLD = 72;
export const SWIPE_BACK_FLICK_DISTANCE = 36;
export const SWIPE_BACK_FLICK_VELOCITY = 0.42;

/**
 * 判断松手时是否满足「右滑返回」条件（足够拖拽距离，或短距离快速甩动）。
 */
export function shouldCommitSwipeRightBack({
  offsetX,
  velocityX,
}: SwipeBackDecisionInput): boolean {
  return (
    offsetX >= SWIPE_BACK_DISTANCE_THRESHOLD ||
    (offsetX >= SWIPE_BACK_FLICK_DISTANCE && velocityX >= SWIPE_BACK_FLICK_VELOCITY)
  );
}

function hasHorizontalScrollableAncestor(target: HTMLElement | null, boundary: HTMLElement): boolean {
  let node = target;
  while (node && node !== boundary) {
    if (node.dataset?.noSwipeBack === 'true') return true;
    if (node.scrollWidth > node.clientWidth + 4 && node.scrollLeft > 2) {
      return true;
    }
    node = node.parentElement;
  }
  return false;
}

/**
 * 内容区任意位置单手向右轻滑返回手势：
 * - 与 ElasticScrollView 纵向弹性滚动自然解耦（仅在明确水平向右滑时接管）；
 * - 拖拽时实时驱动容器跟手右移与柔和透明度过渡，松手达阈值即平滑滑出并触发 onBack，未达阈值则弹性归位。
 */
export function useSwipeRightBack(
  containerRef: RefObject<HTMLElement | null>,
  enabled: boolean,
  onBack: () => void
): void {
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  useEffect(() => {
    const el = containerRef.current;
    if (!enabled || !el) return;

    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let startTs = 0;
    let lastTs = 0;
    let mode: 'idle' | 'pending' | 'horizontal' | 'vertical' = 'idle';
    let activeTouchId: number | null = null;
    let currentOffset = 0;
    let rafId: number | null = null;
    let settleTimer: number | null = null;

    const clearStyles = () => {
      el.style.transition = '';
      el.style.transform = '';
      el.style.opacity = '';
      el.style.willChange = 'auto';
    };

    const cancelPendingVisuals = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (settleTimer !== null) {
        window.clearTimeout(settleTimer);
        settleTimer = null;
      }
    };

    const applyOffset = (offset: number) => {
      el.style.willChange = 'transform, opacity';
      el.style.transition = 'none';
      el.style.transform = `translate3d(${offset}px, 0, 0)`;
      const opacity = Math.max(0.72, 1 - offset / 460);
      el.style.opacity = opacity.toFixed(3);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (activeTouchId !== null) return;
      if (e.touches.length !== 1) return;
      const target = e.target as HTMLElement | null;
      if (target && target.closest('input, textarea, select, [role="slider"]')) {
        return;
      }
      if (hasHorizontalScrollableAncestor(target, el)) {
        return;
      }
      cancelPendingVisuals();
      clearStyles();
      const t = e.touches[0];
      activeTouchId = t.identifier;
      startX = t.clientX;
      startY = t.clientY;
      lastX = startX;
      startTs = performance.now();
      lastTs = startTs;
      currentOffset = 0;
      mode = 'pending';
    };

    const onTouchMove = (e: TouchEvent) => {
      if (activeTouchId === null || mode === 'idle' || mode === 'vertical') return;
      if (el.closest('[data-sheet-dragging="true"]')) {
        finishSwipeBack(true);
        return;
      }
      const t = findTouchById(e.touches, activeTouchId);
      if (!t) {
        if (e.touches.length === 0) finishSwipeBack(true);
        return;
      }
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;

      if (mode === 'pending') {
        if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) {
          mode = 'vertical';
          return;
        }
        if (dx < -10) {
          mode = 'vertical';
          return;
        }
        if (dx > SWIPE_BACK_ACTIVATE_DX && dx > Math.abs(dy) * 1.3) {
          mode = 'horizontal';
        } else {
          return;
        }
      }

      if (e.cancelable) e.preventDefault();
      lastX = t.clientX;
      lastTs = performance.now();
      currentOffset = Math.max(0, Math.min(260, dx - SWIPE_BACK_ACTIVATE_DX));
      if (rafId === null) {
        rafId = requestAnimationFrame(() => {
          rafId = null;
          if (mode === 'horizontal') {
            applyOffset(currentOffset);
          }
        });
      }
    };

    const finishSwipeBack = (cancelled: boolean) => {
      activeTouchId = null;
      if (mode !== 'horizontal') {
        mode = 'idle';
        return;
      }
      mode = 'idle';
      cancelPendingVisuals();

      const now = performance.now();
      const totalDt = Math.max(16, (lastTs > startTs ? lastTs : now) - startTs);
      const velocityX = (lastX - startX) / totalDt;

      if (!cancelled && shouldCommitSwipeRightBack({ offsetX: currentOffset, velocityX })) {
        el.style.transition = 'transform 130ms ease-out, opacity 130ms ease-out';
        el.style.transform = `translate3d(${Math.max(120, currentOffset + 56)}px, 0, 0)`;
        el.style.opacity = '0.35';
        settleTimer = window.setTimeout(() => {
          settleTimer = null;
          clearStyles();
          onBackRef.current();
        }, 125);
      } else {
        el.style.transition =
          'transform 180ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease-out';
        el.style.transform = 'translate3d(0, 0, 0)';
        el.style.opacity = '1';
        settleTimer = window.setTimeout(() => {
          settleTimer = null;
          clearStyles();
        }, 190);
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (!shouldEndPrimaryTouch(e, activeTouchId)) return;
      finishSwipeBack(false);
    };
    const onTouchCancel = () => finishSwipeBack(true);
    const detachInterrupt = attachGestureInterruptGuards(() => {
      if (activeTouchId !== null || mode === 'horizontal') {
        finishSwipeBack(true);
      }
    });

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchCancel, { passive: true });

    return () => {
      detachInterrupt();
      cancelPendingVisuals();
      clearStyles();
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchCancel);
    };
  }, [containerRef, enabled]);
}
