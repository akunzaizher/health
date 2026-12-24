import React, { useEffect, useLayoutEffect, useRef } from 'react';
import {
  dampElasticPull,
  ELASTIC_EDGE_EPS,
  stepElasticGesture,
} from '../utils/elasticScrollMath';
import {
  attachGestureInterruptGuards,
  findTouchById,
  resolveVerticalTouchEnd,
} from '../utils/touchTracking';
import { clampVsyncDtSec } from '../services/vsyncScheduler';

interface ElasticScrollViewProps {
  as?: 'main' | 'div';
  className?: string;
  innerClassName?: string;
  resetKey?: string;
  /** 可选：用于在不同界面架构间切换时持久化保存与恢复当前视图的滚动位置 */
  scrollKey?: string;
  savedScrollMap?: React.MutableRefObject<Record<string, number>>;
  /** 可选：向外部暴露滚动容器 DOM 引用（用于展开卡片时精准滚动至视口顶端） */
  scrollerRef?: React.MutableRefObject<HTMLDivElement | null>;
  onClick?: React.MouseEventHandler<HTMLElement>;
  children: React.ReactNode;
}

/**
 * 仿 iOS 液态物理弹性回弹滚动视图（全链路同步手机系统原生刷新率 60/90/120/144Hz）：
 * - 拉动位移通过 requestAnimationFrame 合并对齐每一帧 vsync，避免高频触控撕裂；
 * - 松手回弹与接管态惯性滑动采用基于真实帧时间 dt 的阻尼物理积分，保持原生丝滑手感；
 * - 手指按住屏幕滑到底部或顶部后不松开，继续反向或反复上下滑动时无缝接管真实 scrollTop，永不锁死；
 * - 支持跨界面架构切换无缝保持当前页面滚动位置（如设置页切换界面架构时原地不动）。
 */
export const ElasticScrollView: React.FC<ElasticScrollViewProps> = ({
  as = 'main',
  className = '',
  innerClassName,
  resetKey,
  scrollKey,
  savedScrollMap,
  scrollerRef,
  onClick,
  children,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const prevResetKeyRef = useRef<string | undefined>(resetKey);

  const assignScrollRef = (node: HTMLDivElement | null) => {
    scrollRef.current = node;
    if (scrollerRef) scrollerRef.current = node;
  };

  // 挂载或切换页面视图前，同步恢复该视图已保存的滚动偏移（切换界面架构时原地不动零跳动）
  useLayoutEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    if (scrollKey && savedScrollMap) {
      const saved = savedScrollMap.current[scrollKey];
      if (typeof saved === 'number' && saved > 0) {
        scroller.scrollTop = saved;
      } else if (prevResetKeyRef.current !== resetKey) {
        scroller.scrollTop = 0;
      }
    } else if (prevResetKeyRef.current !== resetKey) {
      scroller.scrollTop = 0;
    }
    prevResetKeyRef.current = resetKey;
    if (innerRef.current) {
      innerRef.current.style.willChange = 'auto';
      innerRef.current.style.transform = '';
    }
  }, [resetKey, scrollKey, savedScrollMap]);

  // 实时记录当前视图的 scrollTop，供切换界面架构后无缝恢复
  useEffect(() => {
    const scroller = scrollRef.current;
    if (!scroller || !scrollKey || !savedScrollMap) return;
    const onScroll = () => {
      savedScrollMap.current[scrollKey] = scroller.scrollTop;
    };
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      savedScrollMap.current[scrollKey] = scroller.scrollTop;
      scroller.removeEventListener('scroll', onScroll);
    };
  }, [scrollKey, savedScrollMap]);

  useEffect(() => {
    const scroller = scrollRef.current;
    const inner = innerRef.current;
    if (!scroller || !inner) return;

    let startX = 0;
    let startY = 0;
    let lastY = 0;
    let lastMoveTs = 0;
    // 手指纵向瞬时速度（px/s，向下为正，向上为负）
    let fingerVelocityY = 0;
    let rawOverscroll = 0;
    let pullY = 0;
    let pendingPullY: number | null = null;
    let pendingStepY = 0;
    let dragRafId: number | null = null;
    let springRafId: number | null = null;
    let momentumRafId: number | null = null;
    // 当本次手势调用过 preventDefault 后，浏览器会停止原生滚动直至松手，因此由本视图持续无缝驱动 scrollTop 与弹性回弹
    let manualScrollActive = false;
    let lockedHorizontal = false;
    let lockedVertical = false;
    let ignoreTouch = false;
    let activeTouchId: number | null = null;
    // 通过 ResizeObserver 缓存可滚动高度与外层手势宿主引用，并在接近边界时刷新防止高度动态变化引起假顶底
    let cachedMaxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    let sheetHost: HTMLElement | null = null;
    let pagerHost: HTMLElement | null = null;
    let swipeBackHost: HTMLElement | null = null;

    const refreshMaxScroll = () => {
      cachedMaxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    };

    let sizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      sizeObserver = new ResizeObserver(refreshMaxScroll);
      sizeObserver.observe(scroller);
      sizeObserver.observe(inner);
    }

    const stopAnimations = () => {
      if (dragRafId !== null) {
        cancelAnimationFrame(dragRafId);
        dragRafId = null;
      }
      if (springRafId !== null) {
        cancelAnimationFrame(springRafId);
        springRafId = null;
      }
      if (momentumRafId !== null) {
        cancelAnimationFrame(momentumRafId);
        momentumRafId = null;
      }
      pendingPullY = null;
      pendingStepY = 0;
    };

    const flushPullTransform = (y: number) => {
      if (Math.abs(y) < 0.05) {
        inner.style.transform = '';
        inner.style.willChange = 'auto';
      } else {
        inner.style.willChange = 'transform';
        inner.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0)`;
      }
    };

    const scheduleManualStep = (stepDelta: number) => {
      pendingStepY += stepDelta;
      if (dragRafId !== null) return;
      dragRafId = requestAnimationFrame(() => {
        dragRafId = null;
        if (pendingStepY === 0 && pendingPullY === null) return;
        const delta = pendingStepY;
        pendingStepY = 0;
        pendingPullY = null;
        if (delta !== 0) {
          const curTop = scroller.scrollTop;
          const next = stepElasticGesture({
            scrollTop: curTop,
            maxScroll: cachedMaxScroll,
            rawOverscroll,
            stepY: delta,
          });
          if (Math.abs(next.scrollTop - curTop) > 0.01) {
            scroller.scrollTop = next.scrollTop;
          }
          rawOverscroll = next.rawOverscroll;
          pullY = next.pullY;
        }
        flushPullTransform(pullY);
      });
    };

    // 基于 VSync 帧间隔 dt 的临界微欠阻尼弹簧，首帧无跳变，天然对齐 60/90/120/144Hz
    const runSpringBack = (fromY: number) => {
      stopAnimations();
      let pos = fromY;
      let vel = 0;
      let lastTs: number | null = null;
      const stiffness = 240;
      const damping = 26;

      inner.style.willChange = 'transform';

      const step = (now: number) => {
        const dt = lastTs === null ? clampVsyncDtSec(0) : clampVsyncDtSec(now - lastTs);
        lastTs = now;

        const force = -stiffness * pos - damping * vel;
        vel += force * dt;
        pos += vel * dt;

        if (Math.abs(pos) < 0.35 && Math.abs(vel) < 4) {
          springRafId = null;
          pullY = 0;
          rawOverscroll = 0;
          inner.style.transform = '';
          inner.style.willChange = 'auto';
          return;
        }

        pullY = pos;
        inner.style.transform = `translate3d(0, ${pos.toFixed(2)}px, 0)`;
        springRafId = requestAnimationFrame(step);
      };

      springRafId = requestAnimationFrame(step);
    };

    // 手势接管模式下松手后的丝滑惯性滑行（遇顶/底边柔和触发微回弹）
    const runMomentumScroll = (initialFingerVelY: number) => {
      stopAnimations();
      refreshMaxScroll();
      // scrollTop 变化方向与手指移动方向相反
      let scrollVel = -initialFingerVelY;
      let lastTs: number | null = null;
      const friction = 3.2;

      const step = (now: number) => {
        const dt = lastTs === null ? clampVsyncDtSec(0) : clampVsyncDtSec(now - lastTs);
        lastTs = now;

        const maxScroll = cachedMaxScroll;
        if (maxScroll <= ELASTIC_EDGE_EPS) {
          momentumRafId = null;
          return;
        }

        const nextTop = scroller.scrollTop + scrollVel * dt;
        if (nextTop < 0) {
          scroller.scrollTop = 0;
          momentumRafId = null;
          const bump = dampElasticPull(Math.min(48, Math.abs(scrollVel) * 0.045));
          if (bump >= 1.5) runSpringBack(bump);
          return;
        }
        if (nextTop > maxScroll) {
          scroller.scrollTop = maxScroll;
          momentumRafId = null;
          const bump = dampElasticPull(-Math.min(48, Math.abs(scrollVel) * 0.045));
          if (Math.abs(bump) >= 1.5) runSpringBack(bump);
          return;
        }

        scroller.scrollTop = nextTop;
        scrollVel *= Math.exp(-friction * dt);

        if (Math.abs(scrollVel) < 28) {
          momentumRafId = null;
          return;
        }

        momentumRafId = requestAnimationFrame(step);
      };

      momentumRafId = requestAnimationFrame(step);
    };

    const getScrollState = () => {
      const maxScroll = cachedMaxScroll;
      const top = scroller.scrollTop;
      const fitsOneScreen = maxScroll <= ELASTIC_EDGE_EPS;
      const atTop = top <= ELASTIC_EDGE_EPS;
      const atBottom = top >= maxScroll - ELASTIC_EDGE_EPS;
      return { maxScroll, top, fitsOneScreen, atTop, atBottom };
    };

    const onTouchStart = (e: TouchEvent) => {
      // 主触点仍在滑动时忽略后续副指落屏，保持单指连续跟手
      if (activeTouchId !== null) return;
      if (e.touches.length !== 1) return;
      const touch = e.touches[0];
      const target = e.target as HTMLElement | null;
      if (target && target.closest('input, textarea, select, [data-no-sheet-drag="true"]')) {
        activeTouchId = touch.identifier;
        ignoreTouch = true;
        return;
      }
      stopAnimations();
      refreshMaxScroll();
      sheetHost = scroller.closest('[data-gesture-sheet-root="true"]');
      pagerHost = scroller.closest('[data-swipe-pager-root="true"]');
      swipeBackHost = scroller.closest('[data-swipe-back-dragging="true"]') ?? scroller.parentElement;
      activeTouchId = touch.identifier;
      ignoreTouch = false;
      lockedHorizontal = false;
      lockedVertical = false;
      manualScrollActive = false;
      delete scroller.dataset.elasticDragging;
      rawOverscroll = 0;
      pullY = 0;
      fingerVelocityY = 0;
      startX = touch.clientX;
      startY = touch.clientY;
      lastY = startY;
      lastMoveTs = performance.now();

      if (inner.style.transform) {
        inner.style.transform = '';
        inner.style.willChange = 'auto';
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (ignoreTouch || activeTouchId === null) return;
      // 外层抽屉 / 主页横滑 / 二级右滑返回正在跟手拖拽时，内部列表停止弹性接管
      if (
        sheetHost?.dataset.sheetDragging === 'true' ||
        pagerHost?.dataset.pagerDragging === 'true' ||
        swipeBackHost?.dataset.swipeBackDragging === 'true' ||
        scroller.parentElement?.dataset.swipeBackDragging === 'true'
      ) {
        manualScrollActive = false;
        delete scroller.dataset.elasticDragging;
        rawOverscroll = 0;
        if (pullY !== 0) {
          pullY = 0;
          inner.style.transform = '';
          inner.style.willChange = 'auto';
        }
        return;
      }
      const touch = findTouchById(e.touches, activeTouchId);
      if (!touch) {
        finishVerticalTouch(true);
        return;
      }
      const curX = touch.clientX;
      const curY = touch.clientY;
      const dx = curX - startX;
      const dy = curY - startY;
      const stepY = curY - lastY;
      const now = performance.now();
      const dtSec = Math.max(0.004, (now - lastMoveTs) / 1000);
      lastY = curY;
      lastMoveTs = now;

      if (!manualScrollActive && !lockedVertical && !lockedHorizontal && Math.abs(dx) > 6 && Math.abs(dx) > Math.abs(dy) * 1.15) {
        lockedHorizontal = true;
      }
      if (lockedHorizontal) return;
      if (!lockedVertical && Math.abs(dy) >= 6 && Math.abs(dy) > Math.abs(dx) * 1.15) {
        lockedVertical = true;
      }
      if (stepY === 0) return;

      const st = getScrollState();

      // 中段常规滚动快速路径：无接管且未处于弹性位移时立即交还原生 GPU 合成滚动
      if (
        !manualScrollActive &&
        rawOverscroll === 0 &&
        !st.fitsOneScreen &&
        !(st.atTop && stepY > 0) &&
        !(st.atBottom && stepY < 0)
      ) {
        return;
      }

      // 指数平滑估算松手前手指速度（供接管态惯性滑动）
      const instVel = stepY / dtSec;
      fingerVelocityY = fingerVelocityY * 0.45 + instVel * 0.55;

      if (manualScrollActive) {
        // 已接管本次触摸：scrollTop 与弹性 transform 在同一 rAF 帧内原子更新，消除撕裂与抽搐
        if (e.cancelable) e.preventDefault();
        scheduleManualStep(stepY);
        return;
      }

      // 尚未接管前，按当前帧滑动方向判断是否触碰边界或单屏弹性区（须先锁定纵向手势，避免水平右滑在顶部被误劫持）
      const wantsOverscroll =
        lockedVertical &&
        (st.fitsOneScreen ||
          (st.atTop && stepY > 0) ||
          (st.atBottom && stepY < 0));

      if (wantsOverscroll) {
        // 原生滚动进行中不可取消时，严禁叠加 transform，杜绝原生 scrollTop 与 JS 位移双向对抗抽搐
        if (!e.cancelable) return;
        e.preventDefault();
        manualScrollActive = true;
        scroller.dataset.elasticDragging = 'true';
        scheduleManualStep(stepY);
      }
    };

    const finishVerticalTouch = (cancelled: boolean) => {
      activeTouchId = null;
      delete scroller.dataset.elasticDragging;
      if (ignoreTouch) {
        ignoreTouch = false;
        return;
      }
      const wasManual = manualScrollActive;
      const releaseVelY = !cancelled && performance.now() - lastMoveTs < 95 ? fingerVelocityY : 0;
      manualScrollActive = false;
      lockedHorizontal = false;
      lockedVertical = false;
      rawOverscroll = 0;
      fingerVelocityY = 0;

      if (Math.abs(pullY) >= 0.5) {
        runSpringBack(pullY);
      } else if (wasManual && Math.abs(releaseVelY) > 140) {
        stopAnimations();
        pullY = 0;
        inner.style.transform = '';
        inner.style.willChange = 'auto';
        runMomentumScroll(releaseVelY);
      } else {
        stopAnimations();
        pullY = 0;
        inner.style.transform = '';
        inner.style.willChange = 'auto';
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      const decision = resolveVerticalTouchEnd(e, activeTouchId);
      if (decision.kind === 'ignore') return;
      if (decision.kind === 'relay') {
        activeTouchId = decision.nextTouch.identifier;
        if (!ignoreTouch) {
          startX = decision.nextTouch.clientX;
          startY = decision.nextTouch.clientY;
          lastY = decision.nextTouch.clientY;
          lastMoveTs = performance.now();
          fingerVelocityY = 0;
          lockedHorizontal = false;
          lockedVertical = false;
        }
        return;
      }
      finishVerticalTouch(false);
    };

    const onTouchCancel = () => {
      finishVerticalTouch(true);
    };

    const detachInterrupt = attachGestureInterruptGuards(() => {
      if (activeTouchId !== null || Math.abs(pullY) >= 0.5) {
        finishVerticalTouch(true);
      }
    });

    const onWheel = () => {
      stopAnimations();
      if (pullY !== 0) {
        pullY = 0;
        rawOverscroll = 0;
        flushPullTransform(0);
      }
    };

    scroller.addEventListener('wheel', onWheel, { passive: true });
    scroller.addEventListener('touchstart', onTouchStart, { passive: true });
    scroller.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchCancel, { passive: true });

    return () => {
      sizeObserver?.disconnect();
      detachInterrupt();
      stopAnimations();
      delete scroller.dataset.elasticDragging;
      scroller.removeEventListener('wheel', onWheel);
      scroller.removeEventListener('touchstart', onTouchStart);
      scroller.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchCancel);
    };
  }, []);

  if (as === 'div') {
    return (
      <div
        ref={assignScrollRef}
        data-sheet-scroll-body="true"
        className={`app-scroll ${className}`}
        onClick={onClick}
      >
        <div ref={innerRef} className={innerClassName}>
          {children}
        </div>
      </div>
    );
  }

  return (
    <main
      ref={assignScrollRef}
      data-sheet-scroll-body="true"
      className={`app-scroll ${className}`}
      onClick={onClick}
    >
      <div ref={innerRef} className={innerClassName}>
        {children}
      </div>
    </main>
  );
};
