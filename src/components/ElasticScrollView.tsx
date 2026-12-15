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
    let dragRafId: number | null = null;
    let springRafId: number | null = null;
    let momentumRafId: number | null = null;
    // 当本次手势调用过 preventDefault 后，浏览器会停止原生滚动直至松手，因此由本视图持续无缝驱动 scrollTop 与弹性回弹
    let manualScrollActive = false;
    let lockedHorizontal = false;
    let ignoreTouch = false;
    let activeTouchId: number | null = null;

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
    };

    const schedulePullTransform = (nextY: number) => {
      pendingPullY = nextY;
      if (dragRafId !== null) return;
      dragRafId = requestAnimationFrame(() => {
        dragRafId = null;
        if (pendingPullY === null) return;
        const y = pendingPullY;
        pendingPullY = null;
        if (Math.abs(y) < 0.05) {
          inner.style.transform = '';
          inner.style.willChange = 'auto';
        } else {
          inner.style.willChange = 'transform';
          inner.style.transform = `translate3d(0, ${y.toFixed(2)}px, 0)`;
        }
      });
    };

    // 基于真实帧间隔 dt 的临界微欠阻尼弹簧，天然自适应 60/90/120/144Hz 系统刷新率
    const runSpringBack = (fromY: number) => {
      stopAnimations();
      let pos = fromY;
      let vel = 0;
      let lastTs = performance.now();
      const stiffness = 240;
      const damping = 26;

      inner.style.willChange = 'transform';

      const step = (now: number) => {
        const dt = Math.min(0.032, Math.max(0.002, (now - lastTs) / 1000));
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
      // scrollTop 变化方向与手指移动方向相反
      let scrollVel = -initialFingerVelY;
      let lastTs = performance.now();
      const friction = 3.2;

      const step = (now: number) => {
        const dt = Math.min(0.032, Math.max(0.002, (now - lastTs) / 1000));
        lastTs = now;

        const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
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
      const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
      const fitsOneScreen = maxScroll <= ELASTIC_EDGE_EPS;
      const atTop = scroller.scrollTop <= ELASTIC_EDGE_EPS;
      const atBottom = scroller.scrollTop >= maxScroll - ELASTIC_EDGE_EPS;
      return { maxScroll, fitsOneScreen, atTop, atBottom };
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
      activeTouchId = touch.identifier;
      ignoreTouch = false;
      lockedHorizontal = false;
      manualScrollActive = false;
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
      // 外层底部抽屉或主页横向翻页正在跟手拖拽时，内部列表停止弹性接管，保证单一跟手位移
      if (scroller.closest('[data-sheet-dragging="true"], [data-pager-dragging="true"]')) {
        manualScrollActive = false;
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
        if (e.touches.length === 0) finishVerticalTouch(true);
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

      if (!manualScrollActive && !lockedHorizontal && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.15) {
        lockedHorizontal = true;
      }
      if (lockedHorizontal) return;
      if (stepY === 0) return;

      // 指数平滑估算松手前手指速度（供接管态惯性滑动）
      const instVel = stepY / dtSec;
      fingerVelocityY = fingerVelocityY * 0.45 + instVel * 0.55;

      const st = getScrollState();

      if (manualScrollActive) {
        // 已接管本次触摸：无论滑到顶还是底后不松手反向拖拽，持续驱动 scrollTop 与弹性位移
        if (e.cancelable) e.preventDefault();
        const next = stepElasticGesture({
          scrollTop: scroller.scrollTop,
          maxScroll: st.maxScroll,
          rawOverscroll,
          stepY,
        });
        if (next.scrollTop !== scroller.scrollTop) {
          scroller.scrollTop = next.scrollTop;
        }
        rawOverscroll = next.rawOverscroll;
        pullY = next.pullY;
        schedulePullTransform(pullY);
        return;
      }

      // 尚未接管前，按当前帧滑动方向判断是否触碰边界或单屏弹性区
      const wantsOverscroll =
        (st.fitsOneScreen && Math.abs(dy) >= 3) ||
        (st.atTop && stepY > 0) ||
        (st.atBottom && stepY < 0);

      if (wantsOverscroll) {
        if (e.cancelable) {
          e.preventDefault();
          manualScrollActive = true;
          const next = stepElasticGesture({
            scrollTop: scroller.scrollTop,
            maxScroll: st.maxScroll,
            rawOverscroll,
            stepY,
          });
          if (next.scrollTop !== scroller.scrollTop) {
            scroller.scrollTop = next.scrollTop;
          }
          rawOverscroll = next.rawOverscroll;
          pullY = next.pullY;
          schedulePullTransform(pullY);
        } else {
          // 浏览器原生滚动尚在进行且本次 touchmove 不可取消：仅叠加视觉阻尼，不篡改 scrollTop 避免双倍滚动
          rawOverscroll += stepY;
          pullY = dampElasticPull(rawOverscroll);
          schedulePullTransform(pullY);
        }
        return;
      }

      // 若之前处于不可取消的视觉阻尼态且手指反向回拉，先平滑归零弹性位移再交由原生滚动继续
      if (rawOverscroll !== 0) {
        const nextRaw = rawOverscroll + stepY;
        if (Math.sign(nextRaw) !== Math.sign(rawOverscroll) || Math.abs(nextRaw) < 0.5) {
          rawOverscroll = 0;
          pullY = 0;
        } else {
          rawOverscroll = nextRaw;
          pullY = dampElasticPull(rawOverscroll);
        }
        schedulePullTransform(pullY);
      }
    };

    const finishVerticalTouch = (cancelled: boolean) => {
      activeTouchId = null;
      if (ignoreTouch) {
        ignoreTouch = false;
        return;
      }
      const wasManual = manualScrollActive;
      const releaseVelY = !cancelled && performance.now() - lastMoveTs < 95 ? fingerVelocityY : 0;
      manualScrollActive = false;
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

    scroller.addEventListener('touchstart', onTouchStart, { passive: true });
    scroller.addEventListener('touchmove', onTouchMove, { passive: false });
    scroller.addEventListener('touchend', onTouchEnd, { passive: true });
    scroller.addEventListener('touchcancel', onTouchCancel, { passive: true });

    return () => {
      detachInterrupt();
      stopAnimations();
      scroller.removeEventListener('touchstart', onTouchStart);
      scroller.removeEventListener('touchmove', onTouchMove);
      scroller.removeEventListener('touchend', onTouchEnd);
      scroller.removeEventListener('touchcancel', onTouchCancel);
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
