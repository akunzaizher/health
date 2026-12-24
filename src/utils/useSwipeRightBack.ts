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

export const SWIPE_BACK_ACTIVATE_DX = 7;
export const SWIPE_BACK_DIRECTION_RATIO = 1.05;
export const SWIPE_BACK_DISTANCE_THRESHOLD = 64;
export const SWIPE_BACK_FLICK_DISTANCE = 24;
export const SWIPE_BACK_FLICK_VELOCITY = 0.35;

export function shouldCommitSwipeRightBack({
  offsetX,
  velocityX,
}: SwipeBackDecisionInput): boolean {
  return (
    offsetX >= SWIPE_BACK_DISTANCE_THRESHOLD ||
    (offsetX >= SWIPE_BACK_FLICK_DISTANCE && velocityX >= SWIPE_BACK_FLICK_VELOCITY)
  );
}

export interface UseSwipeRightBackOptions {
  underlayRef?: RefObject<HTMLElement | null>;
  onWillCommit?: () => void;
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

function clearForegroundStyles(el: HTMLElement): void {
  delete el.dataset.swipeBackDragging;
  el.style.transition = '';
  el.style.transform = '';
  el.style.boxShadow = '';
  el.style.willChange = 'auto';
}

function clearUnderlayStyles(underlay: HTMLElement | null | undefined, restAtParallax: boolean): void {
  if (!underlay) return;
  underlay.style.transition = '';
  underlay.style.willChange = 'auto';
  underlay.style.transform = restAtParallax ? 'translate3d(-24%, 0, 0)' : 'translate3d(0, 0, 0)';
  underlay.style.visibility = restAtParallax ? 'hidden' : '';
}

/**
 * Unified iOS-style GPU right-swipe back gesture:
 * - Capture-phase touchstart/touchmove intercepts rightward swipes before `.app-scroll` / `ElasticScrollView` steals them.
 * - Tracks full container width 1:1 with zero opacity animation and drives optional `underlayRef` parallax (-24% -> 0%).
 * - Invokes `onBack` only after the exit glide completes (transitionend + fallback timeout).
 */
export function useSwipeRightBack(
  containerRef: RefObject<HTMLElement | null>,
  enabled: boolean,
  onBack: () => void,
  options?: UseSwipeRightBackOptions
): void {
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;
  const onWillCommitRef = useRef(options?.onWillCommit);
  onWillCommitRef.current = options?.onWillCommit;
  const underlayRef = options?.underlayRef;

  useEffect(() => {
    const el = containerRef.current;
    if (!enabled || !el) return;

    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastTs = 0;
    let velocityX = 0;
    let mode: 'idle' | 'pending' | 'horizontal' | 'vertical' = 'idle';
    let committing = false;
    let activeTouchId: number | null = null;
    let currentOffset = 0;
    let suppressClickUntil = 0;
    let rafId: number | null = null;
    let settleTimer: number | null = null;
    let transitionEndHandler: ((ev: TransitionEvent) => void) | null = null;

    const getWidth = () => Math.max(240, el.clientWidth || window.innerWidth);

    const detachTransitionEnd = () => {
      if (transitionEndHandler) {
        el.removeEventListener('transitionend', transitionEndHandler);
        transitionEndHandler = null;
      }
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
      detachTransitionEnd();
    };

    const clearStyles = (underlayRestParallax: boolean) => {
      detachTransitionEnd();
      clearForegroundStyles(el);
      clearUnderlayStyles(underlayRef?.current, underlayRestParallax);
    };

    const applyProgress = (offset: number) => {
      const width = getWidth();
      const clamped = Math.max(0, Math.min(width, offset));
      const progress = clamped / width;
      const underlay = underlayRef?.current;

      el.style.animation = 'none';
      el.style.willChange = 'transform';
      el.style.transition = 'none';
      el.style.transform = `translate3d(${clamped.toFixed(1)}px, 0, 0)`;
      el.style.boxShadow = `-10px 0 26px rgba(0, 0, 0, ${(0.14 * (1 - progress)).toFixed(3)})`;

      if (underlay) {
        underlay.style.visibility = '';
        underlay.style.willChange = 'transform';
        underlay.style.transition = 'none';
        underlay.style.transform = `translate3d(${(-width * 0.24 * (1 - progress)).toFixed(1)}px, 0, 0)`;
      }
    };

    const hasActiveElasticDrag = () =>
      Boolean(el.querySelector('[data-elastic-dragging="true"]'));

    const onTouchStart = (e: TouchEvent) => {
      if (activeTouchId !== null || committing) return;
      if (e.touches.length !== 1) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        target.closest(
          'input, textarea, select, [role="slider"], [data-no-swipe-back="true"], [data-no-sheet-drag="true"]'
        )
      ) {
        return;
      }
      if (hasHorizontalScrollableAncestor(target, el)) {
        return;
      }
      cancelPendingVisuals();
      const t = e.touches[0];
      activeTouchId = t.identifier;
      startX = t.clientX;
      startY = t.clientY;
      lastX = startX;
      lastTs = performance.now();
      velocityX = 0;
      currentOffset = 0;
      mode = 'pending';
    };

    const onTouchMove = (e: TouchEvent) => {
      if (activeTouchId === null || mode === 'idle' || mode === 'vertical' || committing) return;
      if (el.closest('[data-sheet-dragging="true"]') || (mode === 'pending' && hasActiveElasticDrag())) {
        finishSwipeBack(true);
        return;
      }
      const t = findTouchById(e.touches, activeTouchId);
      if (!t) {
        finishSwipeBack(true);
        return;
      }
      const dx = t.clientX - startX;
      const dy = t.clientY - startY;

      if (mode === 'pending') {
        if (Math.abs(dy) > 9 && Math.abs(dy) >= Math.abs(dx) * 1.15) {
          mode = 'vertical';
          return;
        }
        if (dx < -10) {
          mode = 'vertical';
          return;
        }
        if (dx >= SWIPE_BACK_ACTIVATE_DX && dx > Math.abs(dy) * SWIPE_BACK_DIRECTION_RATIO) {
          if (!e.cancelable) {
            mode = 'vertical';
            return;
          }
          mode = 'horizontal';
          el.dataset.swipeBackDragging = 'true';
          const underlay = underlayRef?.current;
          if (underlay) underlay.style.visibility = '';
          e.preventDefault();
          e.stopPropagation();
        } else {
          if (!e.cancelable && Math.abs(dy) > 6) {
            mode = 'vertical';
          }
          return;
        }
      } else {
        if (e.cancelable) {
          e.preventDefault();
          e.stopPropagation();
        } else {
          finishSwipeBack(true);
          return;
        }
      }

      const now = performance.now();
      const dt = Math.max(4, now - lastTs);
      const instVx = (t.clientX - lastX) / dt;
      velocityX = velocityX * 0.45 + instVx * 0.55;
      lastX = t.clientX;
      lastTs = now;

      const width = getWidth();
      currentOffset = Math.max(0, Math.min(width, dx));

      if (rafId === null) {
        rafId = requestAnimationFrame(() => {
          rafId = null;
          if (mode === 'horizontal' && !committing) {
            applyProgress(currentOffset);
          }
        });
      }
    };

    const finishSwipeBack = (cancelled: boolean) => {
      activeTouchId = null;
      if (mode !== 'horizontal') {
        mode = 'idle';
        if (el.dataset.swipeBackDragging) {
          clearStyles(true);
        }
        return;
      }
      mode = 'idle';
      delete el.dataset.swipeBackDragging;
      cancelPendingVisuals();
      suppressClickUntil = performance.now() + 240;

      const width = getWidth();
      const underlay = underlayRef?.current;

      if (!cancelled && shouldCommitSwipeRightBack({ offsetX: currentOffset, velocityX })) {
        committing = true;
        el.style.willChange = 'transform';
        el.style.transition = 'transform 185ms cubic-bezier(0.22, 1, 0.36, 1)';
        el.style.transform = `translate3d(${width.toFixed(1)}px, 0, 0)`;
        el.style.boxShadow = '-10px 0 26px rgba(0, 0, 0, 0)';
        if (underlay) {
          underlay.style.visibility = '';
          underlay.style.willChange = 'transform';
          underlay.style.transition = 'transform 185ms cubic-bezier(0.22, 1, 0.36, 1)';
          underlay.style.transform = 'translate3d(0, 0, 0)';
        }
        const finalizeCommit = () => {
          if (!committing) return;
          committing = false;
          cancelPendingVisuals();
          delete el.dataset.swipeBackDragging;
          el.dataset.swipeBackCommitted = 'true';
          el.style.transition = '';
          el.style.boxShadow = '';
          el.style.willChange = 'auto';
          el.style.transform = 'translate3d(100%, 0, 0)';
          clearUnderlayStyles(underlayRef?.current, false);
          onWillCommitRef.current?.();
          onBackRef.current();
        };
        transitionEndHandler = (ev: TransitionEvent) => {
          if (ev.target === el && ev.propertyName === 'transform') finalizeCommit();
        };
        el.addEventListener('transitionend', transitionEndHandler);
        settleTimer = window.setTimeout(finalizeCommit, 225);
      } else {
        if (currentOffset < 0.5) {
          clearStyles(true);
          return;
        }
        el.style.willChange = 'transform';
        el.style.transition = 'transform 190ms cubic-bezier(0.22, 1, 0.36, 1)';
        el.style.transform = 'translate3d(0, 0, 0)';
        el.style.boxShadow = '-10px 0 26px rgba(0, 0, 0, 0.14)';
        if (underlay) {
          underlay.style.visibility = '';
          underlay.style.willChange = 'transform';
          underlay.style.transition = 'transform 190ms cubic-bezier(0.22, 1, 0.36, 1)';
          underlay.style.transform = `translate3d(${(-width * 0.24).toFixed(1)}px, 0, 0)`;
        }
        const finalizeReset = () => {
          cancelPendingVisuals();
          clearStyles(true);
        };
        transitionEndHandler = (ev: TransitionEvent) => {
          if (ev.target === el && ev.propertyName === 'transform') finalizeReset();
        };
        el.addEventListener('transitionend', transitionEndHandler);
        settleTimer = window.setTimeout(finalizeReset, 230);
      }
    };

    const onScrollCapture = () => {
      if (committing) return;
      if (mode === 'pending') {
        mode = 'vertical';
      }
    };

    const onClickCapture = (e: MouseEvent) => {
      if (performance.now() < suppressClickUntil) {
        e.preventDefault();
        e.stopPropagation();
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

    el.addEventListener('click', onClickCapture, true);
    el.addEventListener('touchstart', onTouchStart, { passive: true, capture: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false, capture: true });
    el.addEventListener('scroll', onScrollCapture, { passive: true, capture: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchCancel, { passive: true });

    return () => {
      detachInterrupt();
      cancelPendingVisuals();
      if (el.dataset.swipeBackCommitted === 'true') {
        delete el.dataset.swipeBackCommitted;
        el.style.transition = '';
        el.style.boxShadow = '';
        el.style.willChange = 'auto';
        el.style.transform = 'translate3d(100%, 0, 0)';
      } else {
        clearForegroundStyles(el);
      }
      clearUnderlayStyles(underlayRef?.current, false);
      el.removeEventListener('click', onClickCapture, true);
      el.removeEventListener('touchstart', onTouchStart, true);
      el.removeEventListener('touchmove', onTouchMove, true);
      el.removeEventListener('scroll', onScrollCapture, true);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchCancel);
    };
  }, [containerRef, enabled, underlayRef]);
}
