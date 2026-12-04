import React, { useEffect, useLayoutEffect, useRef } from 'react';

interface ElasticScrollViewProps {
  as?: 'main' | 'div';
  className?: string;
  innerClassName?: string;
  resetKey?: string;
  /** 可选：用于在不同界面架构间切换时持久化保存与恢复当前视图的滚动位置 */
  scrollKey?: string;
  savedScrollMap?: React.MutableRefObject<Record<string, number>>;
  onClick?: React.MouseEventHandler<HTMLElement>;
  children: React.ReactNode;
}

/**
 * 仿 iOS 液态物理弹性回弹滚动视图（全链路同步手机系统原生刷新率 60/90/120/144Hz）：
 * - 拉动位移通过 requestAnimationFrame 合并对齐每一帧 vsync，避免高频触控撕裂；
 * - 松手回弹采用基于真实帧时间 dt 的阻尼弹簧物理积分，在任意系统刷新率下保持丝滑一致的物理手感；
 * - 支持跨界面架构切换无缝保持当前页面滚动位置（如设置页切换界面架构时原地不动）；
 * - 一屏可完整展示时双向回弹；超出一屏时正常满帧滚动，顶/底边均触发回弹。
 */
export const ElasticScrollView: React.FC<ElasticScrollViewProps> = ({
  as = 'main',
  className = '',
  innerClassName,
  resetKey,
  scrollKey,
  savedScrollMap,
  onClick,
  children,
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const innerRef = useRef<HTMLDivElement | null>(null);
  const prevResetKeyRef = useRef<string | undefined>(resetKey);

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
    let startAtTop = false;
    let startAtBottom = false;
    let startFitsOneScreen = false;
    let edgeAnchorY: number | null = null;
    let bounceDir: 'top' | 'bottom' | 'both' | null = null;
    let pullY = 0;
    let pendingPullY: number | null = null;
    let dragRafId: number | null = null;
    let springRafId: number | null = null;
    let lockedHorizontal = false;
    let ignoreTouch = false;

    const MAX_PULL = 90;
    const DAMP_FACTOR = 175;
    const EDGE_EPS = 4;

    const damp = (delta: number) =>
      Math.sign(delta) * (MAX_PULL * (1 - Math.exp(-Math.abs(delta) / DAMP_FACTOR)));

    const stopAnimations = () => {
      if (dragRafId !== null) {
        cancelAnimationFrame(dragRafId);
        dragRafId = null;
      }
      if (springRafId !== null) {
        cancelAnimationFrame(springRafId);
        springRafId = null;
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

    const getScrollState = () => {
      const fitsOneScreen = scroller.scrollHeight <= scroller.clientHeight + EDGE_EPS;
      const atTop = scroller.scrollTop <= EDGE_EPS;
      const atBottom =
        scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - EDGE_EPS;
      return { fitsOneScreen, atTop, atBottom };
    };

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 1) return;
      const target = e.target as HTMLElement | null;
      if (target && target.closest('input, textarea, select')) {
        ignoreTouch = true;
        return;
      }
      stopAnimations();
      ignoreTouch = false;
      lockedHorizontal = false;
      edgeAnchorY = null;
      bounceDir = null;
      pullY = 0;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;

      const st = getScrollState();
      startFitsOneScreen = st.fitsOneScreen;
      startAtTop = st.atTop;
      startAtBottom = st.atBottom;

      if (inner.style.transform) {
        inner.style.transform = '';
        inner.style.willChange = 'auto';
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      if (ignoreTouch || e.touches.length !== 1) return;
      const curX = e.touches[0].clientX;
      const curY = e.touches[0].clientY;
      const dx = curX - startX;
      const dy = curY - startY;

      if (!lockedHorizontal && Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.15) {
        lockedHorizontal = true;
      }
      if (lockedHorizontal) return;

      const st = getScrollState();

      if (!bounceDir) {
        if (!st.atTop && startAtTop && scroller.scrollTop > EDGE_EPS) {
          startAtTop = false;
        }
        if (
          !st.atBottom &&
          startAtBottom &&
          scroller.scrollTop + scroller.clientHeight < scroller.scrollHeight - EDGE_EPS
        ) {
          startAtBottom = false;
        }

        if (startFitsOneScreen || st.fitsOneScreen) {
          if (Math.abs(dy) >= 3) {
            bounceDir = 'both';
            edgeAnchorY = startY;
          }
        } else if ((startAtTop || st.atTop) && dy > 3) {
          bounceDir = 'top';
          edgeAnchorY = startAtTop ? startY : curY;
        } else if ((startAtBottom || st.atBottom) && dy < -3) {
          bounceDir = 'bottom';
          edgeAnchorY = startAtBottom ? startY : curY;
        }
      }

      if (!bounceDir || edgeAnchorY === null) return;

      const excess = curY - edgeAnchorY;

      if (bounceDir === 'top' && excess <= 0) {
        bounceDir = null;
        edgeAnchorY = null;
        if (pullY !== 0) {
          pullY = 0;
          schedulePullTransform(0);
        }
        return;
      }
      if (bounceDir === 'bottom' && excess >= 0) {
        bounceDir = null;
        edgeAnchorY = null;
        if (pullY !== 0) {
          pullY = 0;
          schedulePullTransform(0);
        }
        return;
      }

      if (e.cancelable) e.preventDefault();
      pullY = damp(excess);
      schedulePullTransform(pullY);
    };

    const onTouchEnd = () => {
      if (ignoreTouch) {
        ignoreTouch = false;
        return;
      }
      bounceDir = null;
      edgeAnchorY = null;
      if (Math.abs(pullY) >= 0.5) {
        runSpringBack(pullY);
      } else {
        stopAnimations();
        pullY = 0;
        inner.style.transform = '';
        inner.style.willChange = 'auto';
      }
    };

    scroller.addEventListener('touchstart', onTouchStart, { passive: true });
    scroller.addEventListener('touchmove', onTouchMove, { passive: false });
    scroller.addEventListener('touchend', onTouchEnd, { passive: true });
    scroller.addEventListener('touchcancel', onTouchEnd, { passive: true });

    return () => {
      stopAnimations();
      scroller.removeEventListener('touchstart', onTouchStart);
      scroller.removeEventListener('touchmove', onTouchMove);
      scroller.removeEventListener('touchend', onTouchEnd);
      scroller.removeEventListener('touchcancel', onTouchEnd);
    };
  }, []);

  if (as === 'div') {
    return (
      <div
        ref={scrollRef}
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
      ref={scrollRef}
      className={`app-scroll ${className}`}
      onClick={onClick}
    >
      <div ref={innerRef} className={innerClassName}>
        {children}
      </div>
    </main>
  );
};
