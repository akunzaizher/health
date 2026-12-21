import React, { useEffect, useLayoutEffect, useRef } from 'react';
import { ElasticScrollView } from './ElasticScrollView';
import { dampElasticPull } from '../utils/elasticScrollMath';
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
  /** 连续浮点页签索引，如从第 0 页滑向第 1 页中途为 0.42 */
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

const SYSTEM_EDGE_GUARD_PX = 18;

/**
 * 原生级 90/120/144Hz GPU 合成横向滑页容器：
 * - 所有主页面保持常驻挂载并隔离滚动位置，切换时零组件重挂卡顿；
 * - 拖拽期间零 React setState，全部触控采样经单次 requestAnimationFrame 对齐屏幕 vsync 垂直同步；
 * - 仅驱动合成器属性 translate3d，支持中途打断跟手拖拽、首尾弹性阻尼回弹、自动让位内部横向滚动条与弹窗。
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
  const trackRef = useRef<HTMLDivElement | null>(null);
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
  const swipeTransitionTimerRef = useRef<number | null>(null);
  const tapTransitionTimerRef = useRef<number | null>(null);
  const tapCleanupRef = useRef<(() => void) | null>(null);
  const isMountedRef = useRef(false);

  const clearTapTransition = () => {
    if (tapTransitionTimerRef.current !== null) {
      window.clearTimeout(tapTransitionTimerRef.current);
      tapTransitionTimerRef.current = null;
    }
    if (tapCleanupRef.current) {
      const fn = tapCleanupRef.current;
      tapCleanupRef.current = null;
      fn();
    }
  };

  // 手动点击底栏/顶栏/侧轨切页：直接由源页面丝滑过渡至目标页面，绝不顺序滑过中间页
  useLayoutEffect(() => {
    const track = trackRef.current;
    if (!track) return;

    if (!isMountedRef.current || prevTabsSigRef.current !== tabsSig) {
      isMountedRef.current = true;
      prevTabsSigRef.current = tabsSig;
      prevIdxRef.current = activeIdx;
      clearTapTransition();
      if (swipeTransitionTimerRef.current !== null) {
        window.clearTimeout(swipeTransitionTimerRef.current);
        swipeTransitionTimerRef.current = null;
      }
      track.style.transition = 'none';
      track.style.transform = `translate3d(${-activeIdx * 100}%, 0, 0)`;
      track.style.willChange = 'auto';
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

    clearTapTransition();
    if (swipeTransitionTimerRef.current !== null) {
      window.clearTimeout(swipeTransitionTimerRef.current);
      swipeTransitionTimerRef.current = null;
    }

    // 立即将轨道定位到目标页（中间页全程停留在视口外，不会出现）
    track.style.transition = 'none';
    track.style.transform = `translate3d(${-activeIdx * 100}%, 0, 0)`;
    track.style.willChange = 'auto';

    const prefersReduced =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    if (prefersReduced) return;

    const fromPane = paneRefs.current[fromIdx];
    const toPane = paneRefs.current[activeIdx];
    if (!fromPane || !toPane || fromPane === toPane) return;

    const dir = activeIdx > fromIdx ? 1 : -1;
    const shiftPct = (activeIdx - fromIdx) * 100;

    const resetPanes = () => {
      fromPane.style.transition = '';
      fromPane.style.transform = '';
      fromPane.style.opacity = '';
      fromPane.style.zIndex = '';
      fromPane.style.willChange = 'auto';
      toPane.style.transition = '';
      toPane.style.transform = '';
      toPane.style.opacity = '';
      toPane.style.zIndex = '';
      toPane.style.willChange = 'auto';
    };

    // 首帧将原页面叠放于视口正中，目标页面带微距偏移透明待入场
    fromPane.style.willChange = 'transform, opacity';
    fromPane.style.zIndex = '1';
    fromPane.style.transition = 'none';
    fromPane.style.opacity = '1';
    fromPane.style.transform = `translate3d(${shiftPct}%, 0, 0)`;

    toPane.style.willChange = 'transform, opacity';
    toPane.style.zIndex = '2';
    toPane.style.transition = 'none';
    toPane.style.opacity = '0';
    toPane.style.transform = `translate3d(${dir * 26}px, 0, 0)`;

    void toPane.offsetWidth;

    // 120Hz GPU 双页直连丝滑交融切换（无任何中间页闪现）
    fromPane.style.transition =
      'transform 190ms cubic-bezier(0.22, 1, 0.36, 1), opacity 155ms ease-out';
    fromPane.style.opacity = '0';
    fromPane.style.transform = `translate3d(calc(${shiftPct}% + ${-dir * 20}px), 0, 0)`;

    toPane.style.transition =
      'transform 205ms cubic-bezier(0.22, 1, 0.36, 1), opacity 175ms ease-out';
    toPane.style.opacity = '1';
    toPane.style.transform = 'translate3d(0, 0, 0)';

    tapCleanupRef.current = resetPanes;
    tapTransitionTimerRef.current = window.setTimeout(() => {
      tapTransitionTimerRef.current = null;
      if (tapCleanupRef.current === resetPanes) {
        tapCleanupRef.current = null;
      }
      resetPanes();
    }, 220);
  }, [activeIdx, tabsSig]);

  useEffect(() => {
    return () => {
      clearTapTransition();
      if (swipeTransitionTimerRef.current !== null) {
        window.clearTimeout(swipeTransitionTimerRef.current);
        swipeTransitionTimerRef.current = null;
      }
    };
  }, []);

  // 主页触摸左右跟手滑动逻辑（100% rAF vsync 同步）
  useEffect(() => {
    const container = containerRef.current;
    const track = trackRef.current;
    if (!container || !track) return;

    let mode: 'idle' | 'pending' | 'horizontal' | 'vertical' = 'idle';
    let activeTouchId: number | null = null;
    let startX = 0;
    let startY = 0;
    let startTs = 0;
    let lastX = 0;
    let lastTs = 0;
    let velocityX = 0;
    let pageW = 390;
    let baseTranslateX = 0;
    let currentDragOffset = 0;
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

    const readCurrentTrackX = (fallbackX: number): number => {
      try {
        const tf = window.getComputedStyle(track).transform;
        if (!tf || tf === 'none') return fallbackX;
        const m = new DOMMatrixReadOnly(tf);
        return Number.isFinite(m.m41) ? m.m41 : fallbackX;
      } catch {
        return fallbackX;
      }
    };

    const onTouchStart = (e: TouchEvent) => {
      // 已在追踪主触点时，忽略中途落屏的副指，绝不打断或抹掉进行中的拖拽态
      if (activeTouchId !== null) return;
      if (e.touches.length !== 1 || hasOpenOverlay()) {
        return;
      }
      const target = e.target as HTMLElement | null;
      if (!target || target.closest('input, textarea, select, [role="slider"]')) {
        return;
      }
      const touch = e.touches[0];
      const winW = window.innerWidth || 390;
      // 预留手机全面屏左右最外侧 18px 边缘给系统返回手势
      if (touch.clientX < SYSTEM_EDGE_GUARD_PX || touch.clientX > winW - SYSTEM_EDGE_GUARD_PX) {
        return;
      }

      innerHScroller = findHorizontalScrollableChild(target, container);
      if (innerHScroller?.dataset?.noPageSwipe === 'true') {
        return;
      }
      nestedSwipeTabs = findNestedSwipeTabs(target, container);

      pageW = container.clientWidth || winW;
      const restingX = -activeIdxRef.current * pageW;

      // 若点击直连过渡尚在收尾，立即归位面板以便手势即时接管
      if (tapTransitionTimerRef.current !== null || tapCleanupRef.current) {
        clearTapTransition();
      }

      // 若正处于上一次手势切页滑行动画中，丝滑打断并从当前真实帧位置无缝续拖
      if (swipeTransitionTimerRef.current !== null) {
        window.clearTimeout(swipeTransitionTimerRef.current);
        swipeTransitionTimerRef.current = null;
        baseTranslateX = readCurrentTrackX(restingX);
        track.style.transition = 'none';
        track.style.transform = `translate3d(${baseTranslateX.toFixed(1)}px, 0, 0)`;
      } else {
        baseTranslateX = restingX;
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
        if (e.touches.length === 0) finishSwipe(true);
        return;
      }
      const curX = touch.clientX;
      const curY = touch.clientY;
      const dx = curX - startX;
      const dy = curY - startY;

      if (mode === 'pending') {
        if (Math.abs(dy) > 8 && Math.abs(dy) >= Math.abs(dx)) {
          mode = 'vertical';
          return;
        }
        if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.25) {
          // 若处于趋势页嵌套子页签内且当前方向仍有相邻子页签，优先让位给子页签切换；首尾边界继续无缝衔接外层翻页
          if (nestedSwipeTabs) {
            const canPrev = nestedSwipeTabs.dataset.canSwipePrev === 'true';
            const canNext = nestedSwipeTabs.dataset.canSwipeNext === 'true';
            if ((dx < 0 && canNext) || (dx > 0 && canPrev)) {
              mode = 'vertical';
              return;
            }
          }
          // 若内部横向滚动条在该方向仍有余量，优先让位给内部横向滚动
          if (innerHScroller) {
            const maxLeft = Math.max(0, innerHScroller.scrollWidth - innerHScroller.clientWidth);
            if ((dx < 0 && innerHScroller.scrollLeft < maxLeft - 2) || (dx > 0 && innerHScroller.scrollLeft > 2)) {
              mode = 'vertical';
              return;
            }
          }
          mode = 'horizontal';
          container.dataset.pagerDragging = 'true';
          track.style.willChange = 'transform';
          track.style.transition = 'none';
        } else {
          return;
        }
      }

      if (e.cancelable) e.preventDefault();

      const now = performance.now();
      const dt = Math.max(4, now - lastTs);
      const instVelX = (curX - lastX) / dt;
      velocityX = velocityX * 0.45 + instVelX * 0.55;
      lastX = curX;
      lastTs = now;

      const count = tabsRef.current.length;
      const minX = -(count - 1) * pageW;
      const rawVisualX = baseTranslateX + dx;
      let clampedVisualX = rawVisualX;
      if (rawVisualX > 0) {
        clampedVisualX = dampElasticPull(rawVisualX);
      } else if (rawVisualX < minX) {
        clampedVisualX = minX + dampElasticPull(rawVisualX - minX);
      }
      currentDragOffset = clampedVisualX - baseTranslateX;

      if (rafId === null) {
        rafId = requestAnimationFrame(() => {
          rafId = null;
          if (mode === 'horizontal') {
            const nextX = baseTranslateX + currentDragOffset;
            track.style.transform = `translate3d(${nextX.toFixed(1)}px, 0, 0)`;
            if (swipeProgressListenerRef?.current && pageW > 0) {
              const pos = -nextX / pageW;
              const frac = Math.abs(pos - Math.round(pos)) * 2; // 0 at rest, 1 at exact midpoint
              const velBoost = Math.min(0.45, Math.abs(velocityX) * 0.35);
              swipeProgressListenerRef.current({
                dragging: true,
                position: pos,
                stretch: Math.min(1, frac * 0.8 + velBoost),
              });
            }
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
      const recentVel = now - lastTs < 95 ? velocityX : 0;
      const avgVel = (lastX - startX) / totalDt;
      const effectiveVel = Math.abs(recentVel) >= Math.abs(avgVel) ? recentVel : avgVel;

      const currentVisualX = baseTranslateX + currentDragOffset;
      const offsetFromIdx = currentVisualX - -idx * pageW;
      const targetIdx = cancelled
        ? idx
        : resolveSwipePageTarget({
            currentIndex: idx,
            pageCount: list.length,
            offsetX: offsetFromIdx,
            velocityX: effectiveVel,
            pageWidth: pageW,
          });

      const targetPxX = -targetIdx * pageW;
      const remainingPx = targetPxX - currentVisualX;
      const durMs = computePagerSnapDurationMs(remainingPx, effectiveVel);

      if (swipeTransitionTimerRef.current !== null) {
        window.clearTimeout(swipeTransitionTimerRef.current);
      }

      track.style.willChange = 'transform';
      track.style.transition = `transform ${durMs}ms cubic-bezier(0.22, 1, 0.36, 1)`;
      track.style.transform = `translate3d(${targetPxX.toFixed(1)}px, 0, 0)`;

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
        onChangeTabRef.current(list[targetIdx], 'swipe');
      }

      swipeTransitionTimerRef.current = window.setTimeout(() => {
        swipeTransitionTimerRef.current = null;
        track.style.transition = 'none';
        track.style.transform = `translate3d(${-targetIdx * 100}%, 0, 0)`;
        track.style.willChange = 'auto';
      }, durMs + 20);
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
    container.addEventListener('touchend', onTouchEnd, { passive: true });
    container.addEventListener('touchcancel', onTouchCancel, { passive: true });

    return () => {
      detachInterrupt();
      cancelRaf();
      delete container.dataset.pagerDragging;
      container.removeEventListener('click', onClickCapture, true);
      container.removeEventListener('touchstart', onTouchStart);
      container.removeEventListener('touchmove', onTouchMove);
      container.removeEventListener('touchend', onTouchEnd);
      container.removeEventListener('touchcancel', onTouchCancel);
    };
  }, []);

  return (
    <div ref={containerRef} data-swipe-pager-root="true" className="w-full h-full overflow-hidden relative">
      <div ref={trackRef} className="flex h-full w-full">
        {tabs.map((tab, idx) => (
          <div
            key={tab}
            ref={(el) => {
              paneRefs.current[idx] = el;
            }}
            data-pane-active={tab === activeTab ? 'true' : 'false'}
            className="w-full h-full shrink-0 overflow-hidden relative"
            style={{ contain: 'layout style paint' }}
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
    </div>
  );
}
