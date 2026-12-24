import React, { startTransition, useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { ElasticScrollView } from './ElasticScrollView';
import { afterNextVsync } from '../services/vsyncScheduler';
import {
  computePagerSnapDurationMs,
  resolveSwipePageTarget,
  type SwipePageDecisionInput,
} from '../utils/swipePagerMath';
import {
  attachGestureInterruptGuards,
  findTouchById,
  shouldEndPrimaryTouch,
} from '../utils/touchTracking';

export { computePagerSnapDurationMs, resolveSwipePageTarget, type SwipePageDecisionInput };

export interface PagerSwipeProgress {
  dragging: boolean;
  /** 连续浮点页签索引（严格处于 [0, tabs.length - 1] 范围内） */
  position: number;
  /** 0..1 的动态拉伸系数（中段最大，用于液态滑块/彗星圆点/毛笔游标形变） */
  stretch: number;
  /** 松手回弹或切页收敛时长（ms），确保导航游标与页面完全同相落位 */
  snapDurationMs?: number;
}

function hasOpenOverlay(): boolean {
  if (typeof document === 'undefined') return false;
  return Boolean(
    document.querySelector(
      '[data-gesture-sheet-root="true"], [data-gesture-dialog-root="true"], [data-app-ime-open="true"]'
    )
  );
}

function findHorizontalScrollableChild(
  target: HTMLElement | null,
  boundary: HTMLElement
): HTMLElement | null {
  let node = target;
  while (node && node !== boundary) {
    if (node.dataset?.noPageSwipe === 'true') return node;
    const style = window.getComputedStyle(node);
    const ox = style.overflowX;
    if ((ox === 'auto' || ox === 'scroll') && node.scrollWidth > node.clientWidth + 4) {
      return node;
    }
    node = node.parentElement;
  }
  return null;
}

function findNestedSwipeTabs(
  target: HTMLElement | null,
  boundary: HTMLElement
): HTMLElement | null {
  let node = target;
  while (node && node !== boundary) {
    if (node.dataset?.nestedSwipeTabs === 'true') return node;
    node = node.parentElement;
  }
  return null;
}

interface SwipeablePagerProps<T extends string> {
  tabs: readonly T[];
  activeTab: T;
  onChangeTab: (next: T, source?: 'tap' | 'swipe') => void;
  /** 可选：120Hz 零重渲染实时滑动进度通道，驱动 9 套架构专属导航跟手微动效 */
  swipeProgressListenerRef?: React.MutableRefObject<((p: PagerSwipeProgress) => void) | null>;
  paneInnerClassName: string;
  savedScrollMap: React.MutableRefObject<Record<string, number>>;
  renderPane: (tab: T, isActive: boolean) => React.ReactNode;
}

const SYSTEM_EDGE_GUARD_PX = 12;

/**
 * 原生级 90/120/144Hz GPU 合成循环横向滑页容器：
 * - 所有主页面保持常驻挂载并隔离滚动位置，采用 absolute inset-0 叠层舞台实现「今日 ↔ 设置」首尾无缝循环；
 * - 拖拽期间零 React setState，全部触控采样经单次 requestAnimationFrame 对齐屏幕 vsync 垂直同步；
 * - 提高触控灵敏度并改善松手速度采样，消除轻滑回弹与边缘挡墙现象。
 */
export function SwipeablePager<T extends string>({
  tabs,
  activeTab,
  onChangeTab,
  swipeProgressListenerRef,
  paneInnerClassName,
  savedScrollMap,
  renderPane,
}: SwipeablePagerProps<T>) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const paneRefs = useRef<Array<HTMLDivElement | null>>([]);

  const activeIdx = Math.max(0, tabs.indexOf(activeTab));
  const activeIdxRef = useRef(activeIdx);
  activeIdxRef.current = activeIdx;

  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;

  const onChangeTabRef = useRef(onChangeTab);
  onChangeTabRef.current = onChangeTab;

  const tabsSig = tabs.join('|');
  const prevIdxRef = useRef(activeIdx);
  const prevTabsSigRef = useRef(tabsSig);
  const skipNextTabTransitionRef = useRef(false);
  const swipeTimerRef = useRef<number | null>(null);
  const swipeCleanupRef = useRef<(() => void) | null>(null);
  const tapTimerRef = useRef<number | null>(null);
  const tapCleanupRef = useRef<(() => void) | null>(null);
  const isMountedRef = useRef(false);

  const clearSwipeAnim = useCallback(() => {
    if (swipeTimerRef.current !== null) {
      window.clearTimeout(swipeTimerRef.current);
      swipeTimerRef.current = null;
    }
    if (swipeCleanupRef.current) {
      const fn = swipeCleanupRef.current;
      swipeCleanupRef.current = null;
      fn();
    }
  }, []);

  const clearTapAnim = useCallback(() => {
    if (tapTimerRef.current !== null) {
      window.clearTimeout(tapTimerRef.current);
      tapTimerRef.current = null;
    }
    if (tapCleanupRef.current) {
      const fn = tapCleanupRef.current;
      tapCleanupRef.current = null;
      fn();
    }
  }, []);

  const settlePanes = useCallback((idx: number) => {
    const count = tabsRef.current.length;
    for (let i = 0; i < count; i++) {
      const pane = paneRefs.current[i];
      if (!pane) continue;
      pane.style.transition = '';
      pane.style.opacity = '';
      pane.style.willChange = 'auto';
      if (i === idx) {
        pane.style.visibility = '';
        pane.style.pointerEvents = 'auto';
        pane.style.zIndex = '2';
        pane.style.transform = 'translate3d(0, 0, 0)';
      } else {
        pane.style.visibility = 'hidden';
        pane.style.opacity = '0';
        pane.style.pointerEvents = 'none';
        pane.style.zIndex = '';
        pane.style.transform = 'translate3d(-200%, 0, 0)';
      }
    }
  }, []);

  // 手动点击底栏/顶栏/侧轨切页：直接由源页面丝滑交融过渡至目标页面
  useLayoutEffect(() => {
    if (!isMountedRef.current || prevTabsSigRef.current !== tabsSig) {
      isMountedRef.current = true;
      prevTabsSigRef.current = tabsSig;
      prevIdxRef.current = activeIdx;
      clearTapAnim();
      clearSwipeAnim();
      settlePanes(activeIdx);
      return;
    }

    if (skipNextTabTransitionRef.current) {
      skipNextTabTransitionRef.current = false;
      prevIdxRef.current = activeIdx;
      return;
    }

    if (prevIdxRef.current === activeIdx) {
      return;
    }

    const fromIdx = prevIdxRef.current;
    prevIdxRef.current = activeIdx;

    clearTapAnim();
    clearSwipeAnim();

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const fromPane = paneRefs.current[fromIdx];
    const toPane = paneRefs.current[activeIdx];
    if (prefersReduced || !fromPane || !toPane || fromPane === toPane) {
      settlePanes(activeIdx);
      return;
    }

    const count = tabsRef.current.length;
    for (let i = 0; i < count; i++) {
      const pane = paneRefs.current[i];
      if (!pane || i === fromIdx || i === activeIdx) continue;
      pane.style.transition = '';
      pane.style.visibility = 'hidden';
      pane.style.pointerEvents = 'none';
      pane.style.opacity = '0';
      pane.style.zIndex = '';
      pane.style.transform = 'translate3d(-200%, 0, 0)';
      pane.style.willChange = 'auto';
    }

    const dir: 1 | -1 = activeIdx > fromIdx ? 1 : -1;

    fromPane.style.visibility = '';
    fromPane.style.pointerEvents = 'none';
    fromPane.style.zIndex = '1';
    fromPane.style.willChange = 'transform, opacity';
    fromPane.style.transition = 'none';
    fromPane.style.opacity = '1';
    fromPane.style.transform = 'translate3d(0, 0, 0)';

    toPane.style.visibility = '';
    toPane.style.pointerEvents = 'auto';
    toPane.style.zIndex = '2';
    toPane.style.willChange = 'transform, opacity';
    toPane.style.transition = 'none';
    toPane.style.opacity = '0';
    toPane.style.transform = `translate3d(${dir * 24}px, 0, 0)`;

    const cancelTrigger = afterNextVsync(() => {
      fromPane.style.transition =
        'transform 185ms cubic-bezier(0.22, 1, 0.36, 1), opacity 120ms ease-out';
      fromPane.style.opacity = '0';
      fromPane.style.transform = `translate3d(${-dir * 20}px, 0, 0)`;

      toPane.style.transition =
        'transform 200ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms ease-out';
      toPane.style.opacity = '1';
      toPane.style.transform = 'translate3d(0, 0, 0)';
    });

    let settled = false;
    const onEnd = (ev: TransitionEvent) => {
      if (ev.target === toPane && ev.propertyName === 'transform') {
        finalize();
      }
    };
    const finalize = () => {
      if (settled) return;
      settled = true;
      cancelTrigger();
      toPane.removeEventListener('transitionend', onEnd);
      if (tapTimerRef.current !== null) {
        window.clearTimeout(tapTimerRef.current);
        tapTimerRef.current = null;
      }
      if (tapCleanupRef.current === cleanup) {
        tapCleanupRef.current = null;
      }
      settlePanes(activeIdx);
    };
    const cleanup = () => {
      settled = true;
      cancelTrigger();
      toPane.removeEventListener('transitionend', onEnd);
    };

    toPane.addEventListener('transitionend', onEnd);
    tapCleanupRef.current = cleanup;
    tapTimerRef.current = window.setTimeout(finalize, 215);
  }, [activeIdx, tabsSig, clearTapAnim, clearSwipeAnim, settlePanes]);

  useEffect(() => {
    return () => {
      clearTapAnim();
      clearSwipeAnim();
    };
  }, [clearTapAnim, clearSwipeAnim]);

  // 主页触摸左右循环跟手滑动逻辑（100% rAF vsync 同步）
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let mode: 'idle' | 'pending' | 'horizontal' | 'vertical' = 'idle';
    let activeTouchId: number | null = null;
    let startX = 0;
    let startY = 0;
    let startTs = 0;
    let lastX = 0;
    let lastTs = 0;
    let velocityX = 0;
    let pageW = 390;
    let currentDragOffset = 0;
    let dragDir: 1 | -1 | 0 = 0;
    let neighborIdx = -1;
    let innerHScroller: HTMLElement | null = null;
    let nestedSwipeTabs: HTMLElement | null = null;
    let rafId: number | null = null;
    let suppressClickUntil = 0;

    const cancelRaf = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const emitDragProgress = (curIdx: number, targetIdx: number, dx: number, vel: number) => {
      if (!swipeProgressListenerRef?.current || pageW <= 0) return;
      const ratio = Math.min(1, Math.abs(dx) / pageW);
      const isDirectNeighbor = Math.abs(targetIdx - curIdx) === 1;
      const position = isDirectNeighbor
        ? curIdx + (targetIdx > curIdx ? ratio : -ratio)
        : curIdx;
      const frac = isDirectNeighbor ? Math.abs(position - Math.round(position)) * 2 : ratio;
      const velBoost = Math.min(0.45, Math.abs(vel) * 0.35);
      swipeProgressListenerRef.current({
        dragging: true,
        position: Math.max(0, Math.min(tabsRef.current.length - 1, position)),
        stretch: Math.min(1, frac * 0.8 + velBoost),
      });
    };

    const applyLiveDrag = (dx: number) => {
      const count = tabsRef.current.length;
      if (count <= 1) return;
      const curIdx = activeIdxRef.current;
      const dir: 1 | -1 = dx < 0 ? 1 : -1;
      const targetIdx = (curIdx + dir + count) % count;
      dragDir = dir;
      neighborIdx = targetIdx;

      for (let i = 0; i < count; i++) {
        const pane = paneRefs.current[i];
        if (!pane) continue;
        if (i === curIdx) {
          pane.style.visibility = '';
          pane.style.pointerEvents = 'auto';
          pane.style.zIndex = '2';
          pane.style.willChange = 'transform';
          pane.style.transition = 'none';
          pane.style.opacity = '1';
          pane.style.transform = `translate3d(${dx.toFixed(1)}px, 0, 0)`;
        } else if (i === targetIdx) {
          pane.style.visibility = '';
          pane.style.pointerEvents = 'none';
          pane.style.zIndex = '2';
          pane.style.willChange = 'transform';
          pane.style.transition = 'none';
          pane.style.opacity = '1';
          pane.style.transform = `translate3d(${(dir * pageW + dx).toFixed(1)}px, 0, 0)`;
        } else {
          pane.style.visibility = 'hidden';
          pane.style.opacity = '0';
          pane.style.pointerEvents = 'none';
          pane.style.zIndex = '';
          pane.style.transition = '';
          pane.style.transform = 'translate3d(-200%, 0, 0)';
          pane.style.willChange = 'auto';
        }
      }
      emitDragProgress(curIdx, targetIdx, dx, velocityX);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (activeTouchId !== null) return;
      if (e.touches.length !== 1 || hasOpenOverlay()) return;
      const target = e.target as HTMLElement | null;
      if (!target || target.closest('input, textarea, select, [role="slider"]')) return;

      const touch = e.touches[0];
      const winW = window.innerWidth || 390;
      if (touch.clientX < SYSTEM_EDGE_GUARD_PX || touch.clientX > winW - SYSTEM_EDGE_GUARD_PX) {
        return;
      }

      innerHScroller = findHorizontalScrollableChild(target, container);
      if (innerHScroller?.dataset?.noPageSwipe === 'true') return;
      nestedSwipeTabs = findNestedSwipeTabs(target, container);

      pageW = container.clientWidth || winW;

      if (tapTimerRef.current !== null || tapCleanupRef.current) {
        clearTapAnim();
      }
      if (swipeTimerRef.current !== null || swipeCleanupRef.current) {
        clearSwipeAnim();
        settlePanes(activeIdxRef.current);
      }

      cancelRaf();
      activeTouchId = touch.identifier;
      startX = touch.clientX;
      startY = touch.clientY;
      startTs = performance.now();
      lastX = startX;
      lastTs = startTs;
      velocityX = 0;
      currentDragOffset = 0;
      dragDir = 0;
      neighborIdx = -1;
      mode = 'pending';
    };

    const onTouchMove = (e: TouchEvent) => {
      if (activeTouchId === null || mode === 'idle' || mode === 'vertical') return;
      if (hasOpenOverlay()) {
        finishSwipe(true);
        return;
      }

      const touch = findTouchById(e.touches, activeTouchId);
      if (!touch) {
        finishSwipe(true);
        return;
      }
      const curX = touch.clientX;
      const curY = touch.clientY;
      const dx = curX - startX;
      const dy = curY - startY;

      if (mode === 'pending') {
        if (!e.cancelable) {
          mode = 'vertical';
          return;
        }
        if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx) * 1.15) {
          mode = 'vertical';
          return;
        }
        if (Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(dy) * 1.05) {
          if (nestedSwipeTabs) {
            const canPrev = nestedSwipeTabs.dataset.canSwipePrev === 'true';
            const canNext = nestedSwipeTabs.dataset.canSwipeNext === 'true';
            if ((dx < 0 && canNext) || (dx > 0 && canPrev)) {
              mode = 'vertical';
              return;
            }
          }
          if (innerHScroller) {
            const maxLeft = Math.max(0, innerHScroller.scrollWidth - innerHScroller.clientWidth);
            if ((dx < 0 && innerHScroller.scrollLeft < maxLeft - 2) || (dx > 0 && innerHScroller.scrollLeft > 2)) {
              mode = 'vertical';
              return;
            }
          }
          mode = 'horizontal';
          container.dataset.pagerDragging = 'true';
        } else {
          return;
        }
      }

      if (e.cancelable) e.preventDefault();

      const now = performance.now();
      const dt = Math.max(4, now - lastTs);
      const instVelX = (curX - lastX) / dt;
      velocityX = velocityX * 0.4 + instVelX * 0.6;
      lastX = curX;
      lastTs = now;
      currentDragOffset = dx;

      if (rafId === null) {
        rafId = requestAnimationFrame(() => {
          rafId = null;
          if (mode === 'horizontal') {
            applyLiveDrag(currentDragOffset);
          }
        });
      }
    };

    const finishSwipe = (cancelled: boolean) => {
      activeTouchId = null;
      if (mode !== 'horizontal') {
        mode = 'idle';
        delete container.dataset.pagerDragging;
        return;
      }
      mode = 'idle';
      delete container.dataset.pagerDragging;
      cancelRaf();

      const now = performance.now();
      suppressClickUntil = now + 260;

      const idx = activeIdxRef.current;
      const list = tabsRef.current;
      const totalDt = Math.max(16, (lastTs > startTs ? lastTs : now) - startTs);
      const recentVel = now - lastTs < 130 ? velocityX : 0;
      const avgVel = (lastX - startX) / totalDt;
      const effectiveVel = Math.abs(recentVel) >= Math.abs(avgVel) ? recentVel * 0.7 + avgVel * 0.3 : avgVel;

      const dx = currentDragOffset;
      const targetIdx = cancelled
        ? idx
        : resolveSwipePageTarget({
            currentIndex: idx,
            pageCount: list.length,
            offsetX: dx,
            velocityX: effectiveVel,
            pageWidth: pageW,
            circular: true,
          });

      const curPane = paneRefs.current[idx];
      const nIdx =
        targetIdx !== idx
          ? targetIdx
          : neighborIdx >= 0
            ? neighborIdx
            : (idx + (dx < 0 ? 1 : -1) + list.length) % list.length;
      const nPane = paneRefs.current[nIdx];
      const dir: 1 | -1 = targetIdx !== idx ? (dx < 0 ? 1 : -1) : dragDir || (dx < 0 ? 1 : -1);

      const remainingPx = targetIdx !== idx ? pageW - Math.abs(dx) : Math.abs(dx);
      const durMs = computePagerSnapDurationMs(remainingPx, effectiveVel);

      clearSwipeAnim();

      const finalize = () => {
        if (swipeTimerRef.current !== null) {
          window.clearTimeout(swipeTimerRef.current);
          swipeTimerRef.current = null;
        }
        if (swipeCleanupRef.current === finalize) {
          swipeCleanupRef.current = null;
        }
        settlePanes(targetIdx);
      };

      if (curPane && nPane && curPane !== nPane) {
        curPane.style.visibility = '';
        nPane.style.visibility = '';
        const easing = `transform ${durMs}ms cubic-bezier(0.22, 1, 0.36, 1)`;
        curPane.style.willChange = 'transform';
        nPane.style.willChange = 'transform';
        curPane.style.transition = easing;
        nPane.style.transition = easing;
        if (targetIdx !== idx) {
          curPane.style.transform = `translate3d(${(-dir * pageW).toFixed(1)}px, 0, 0)`;
          nPane.style.transform = 'translate3d(0, 0, 0)';
        } else {
          curPane.style.transform = 'translate3d(0, 0, 0)';
          nPane.style.transform = `translate3d(${(dir * pageW).toFixed(1)}px, 0, 0)`;
        }
        const onEnd = (ev: TransitionEvent) => {
          if (ev.target === (targetIdx !== idx ? nPane : curPane) && ev.propertyName === 'transform') {
            finalize();
          }
        };
        const targetNode = targetIdx !== idx ? nPane : curPane;
        targetNode.addEventListener('transitionend', onEnd);
        swipeCleanupRef.current = () => {
          targetNode.removeEventListener('transitionend', onEnd);
        };
        swipeTimerRef.current = window.setTimeout(finalize, durMs + 40);
      } else {
        settlePanes(targetIdx);
      }

      if (swipeProgressListenerRef?.current) {
        swipeProgressListenerRef.current({
          dragging: false,
          position: targetIdx,
          stretch: 0,
          snapDurationMs: durMs,
        });
      }

      if (targetIdx !== idx) {
        skipNextTabTransitionRef.current = true;
        startTransition(() => {
          onChangeTabRef.current(list[targetIdx], 'swipe');
        });
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (!shouldEndPrimaryTouch(e, activeTouchId)) return;
      finishSwipe(false);
    };
    const onTouchCancel = () => finishSwipe(true);
    const detachInterrupt = attachGestureInterruptGuards(() => {
      if (activeTouchId !== null || mode === 'horizontal') {
        finishSwipe(true);
      }
    });

    const onClickCapture = (e: MouseEvent) => {
      if (performance.now() < suppressClickUntil) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    container.addEventListener('click', onClickCapture, true);
    container.addEventListener('touchstart', onTouchStart, { passive: true });
    container.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchCancel, { passive: true });

    return () => {
      detachInterrupt();
      cancelRaf();
      delete container.dataset.pagerDragging;
      container.removeEventListener('click', onClickCapture, true);
      container.removeEventListener('touchstart', onTouchStart);
      container.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchCancel);
    };
  }, [clearSwipeAnim, clearTapAnim, settlePanes, swipeProgressListenerRef]);

  return (
    <div ref={containerRef} data-swipe-pager-root="true" className="w-full h-full overflow-hidden relative">
      {tabs.map((tab, idx) => (
        <div
          key={tab}
          ref={(el) => {
            paneRefs.current[idx] = el;
          }}
          data-pane-active={tab === activeTab ? 'true' : 'false'}
          className="absolute inset-0 w-full h-full overflow-hidden"
          style={{
            contain: 'layout style paint',
            visibility: tab === activeTab ? undefined : 'hidden',
            opacity: tab === activeTab ? undefined : 0,
            transform: tab === activeTab ? 'translate3d(0, 0, 0)' : 'translate3d(-200%, 0, 0)',
            pointerEvents: tab === activeTab ? 'auto' : 'none',
          }}
        >
          <ElasticScrollView
            scrollKey={tab}
            savedScrollMap={savedScrollMap}
            className="w-full h-full"
            innerClassName={paneInnerClassName}
          >
            {renderPane(tab, tab === activeTab)}
          </ElasticScrollView>
        </div>
      ))}
    </div>
  );
}
