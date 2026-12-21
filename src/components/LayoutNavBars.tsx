import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  BarChart3,
  Camera,
  Dumbbell,
  Home,
  Settings,
  Utensils,
  X,
} from 'lucide-react';
import type { PagerSwipeProgress } from './SwipeablePager';

export type NavAppView = 'home' | 'diet' | 'exercise' | 'trends' | 'settings';

export interface NavAnimState {
  mode: 'tap' | 'swipe';
  dir: 1 | -1;
  nonce: number;
}

interface ItemRect {
  left: number;
  top: number;
  width: number;
  height: number;
  cx: number;
  cy: number;
}

function measureButtonRects(
  nav: HTMLElement | null,
  buttons: Array<HTMLButtonElement | null>
): ItemRect[] {
  if (!nav) return [];
  const navRect = nav.getBoundingClientRect();
  const cLeft = nav.clientLeft;
  const cTop = nav.clientTop;
  return buttons.map((btn) => {
    if (!btn) return { left: 0, top: 0, width: 0, height: 0, cx: 0, cy: 0 };
    const r = btn.getBoundingClientRect();
    const left = r.left - navRect.left - cLeft;
    const top = r.top - navRect.top - cTop;
    return {
      left,
      top,
      width: r.width,
      height: r.height,
      cx: left + r.width / 2,
      cy: top + r.height / 2,
    };
  });
}

function interpolateRect(rects: ItemRect[], pos: number): ItemRect | null {
  if (rects.length === 0) return null;
  const clamped = Math.max(0, Math.min(rects.length - 1, pos));
  const i0 = Math.floor(clamped);
  const i1 = Math.min(rects.length - 1, Math.ceil(clamped));
  const t = clamped - i0;
  const a = rects[i0];
  const b = rects[i1];
  if (!a || !b || (a.width <= 0 && b.width <= 0)) return null;
  return {
    left: a.left + (b.left - a.left) * t,
    top: a.top + (b.top - a.top) * t,
    width: a.width + (b.width - a.width) * t,
    height: a.height + (b.height - a.height) * t,
    cx: a.cx + (b.cx - a.cx) * t,
    cy: a.cy + (b.cy - a.cy) * t,
  };
}

interface CommonNavProps {
  activeView: NavAppView;
  navAnim: NavAnimState;
  swipeProgressListenerRef: React.MutableRefObject<((p: PagerSwipeProgress) => void) | null>;
  onSelectView: (view: NavAppView) => void;
  onOpenCamera: () => void;
}

/* =====================================================================
 * 1 · 层境浮坞 (aura_ring)
 * 点击：3D Y轴硬币翻牌 + 胶囊外圈光环波纹扩散；滑动：折纸 3D X轴翻开 + 胶囊斜切跟手
 * ===================================================================== */
export const AuraRingBottomNav: React.FC<CommonNavProps> = ({
  activeView,
  navAnim,
  swipeProgressListenerRef,
  onSelectView,
  onOpenCamera,
}) => {
  const pillRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  // 滑动期间对当前可见高亮胶囊施加方向跟手斜切，落位时衔接 3D 折页翻开
  useEffect(() => {
    const handler = (p: PagerSwipeProgress) => {
      const btn = pillRefs.current[activeView];
      if (!btn) return;
      if (p.dragging) {
        const idxMap: Record<NavAppView, number> = {
          home: 0,
          diet: 1,
          exercise: 2,
          trends: 3,
          settings: 4,
        };
        const delta = p.position - idxMap[activeView];
        const shift = Math.max(-8, Math.min(8, delta * 11));
        const skew = Math.max(-7, Math.min(7, -delta * 9));
        btn.style.transition = 'none';
        btn.style.transform = `translate3d(${shift.toFixed(1)}px, 0, 0) skewX(${skew.toFixed(1)}deg)`;
      } else {
        btn.style.transition = 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)';
        btn.style.transform = 'translate3d(0, 0, 0) skewX(0deg)';
      }
    };
    swipeProgressListenerRef.current = handler;
    return () => {
      if (swipeProgressListenerRef.current === handler) {
        swipeProgressListenerRef.current = null;
      }
    };
  }, [activeView, swipeProgressListenerRef]);

  const renderBtn = (k: NavAppView, Icon: typeof Home, lbl: string) => {
    const active = activeView === k;
    const isTap = active && navAnim.nonce > 0 && navAnim.mode === 'tap';
    const animClass =
      active && navAnim.nonce > 0
        ? navAnim.mode === 'tap'
          ? 'nav-tap-aura-flip'
          : navAnim.dir > 0
            ? 'nav-swipe-aura-fold-r'
            : 'nav-swipe-aura-fold-l'
        : '';
    return (
      <button
        key={k}
        ref={(el) => {
          pillRefs.current[k] = el;
        }}
        type="button"
        onClick={() => onSelectView(k)}
        aria-label={lbl}
        className={`relative w-11 h-9 rounded-full flex items-center justify-center transition-colors ${
          active ? 't-pill-soft' : 'opacity-50 hover:opacity-85'
        }`}
      >
        {isTap && (
          <span
            key={`aura-ring-${k}-${navAnim.nonce}`}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-full nav-tap-aura-ring"
            style={{ border: '1.5px solid var(--t-accent)' }}
          />
        )}
        <span
          key={active ? `aura-${k}-${navAnim.nonce}` : `aura-${k}`}
          className={`inline-flex items-center justify-center ${animClass}`}
        >
          <Icon className="w-4 h-4" />
        </span>
      </button>
    );
  };

  return (
    <div className="absolute bottom-0 inset-x-0 z-40 pointer-events-none px-4 pb-1 safe-bottom flex justify-center">
      <nav
        className="pointer-events-auto t-nav rounded-full px-2.5 py-1.5 flex items-center justify-between w-full max-w-sm"
        style={{ border: '1px solid var(--t-border)' }}
      >
        {renderBtn('home', Home, '今日')}
        {renderBtn('diet', Utensils, '饮食')}
        <button
          type="button"
          onClick={onOpenCamera}
          className="w-11 h-11 -my-1.5 rounded-full t-btn-accent shadow-lg flex items-center justify-center active:scale-95 transition"
          aria-label="拍照"
        >
          <Camera className="w-5 h-5" />
        </button>
        {renderBtn('exercise', Dumbbell, '运动')}
        {renderBtn('trends', BarChart3, '趋势')}
      </nav>
    </div>
  );
};

/* =====================================================================
 * 2 · 暖砂律动 (sand_bento)
 * 点击：果冻回弹（Squash & Stretch Jelly）；滑动：120Hz 液态追踪滑块（Liquid Morph Pill）
 * ===================================================================== */
const SAND_ITEMS: ReadonlyArray<[NavAppView, typeof Home, string]> = [
  ['home', Home, '今日'],
  ['diet', Utensils, '饮食'],
  ['exercise', Dumbbell, '运动'],
  ['trends', BarChart3, '趋势'],
  ['settings', Settings, '设置'],
];

export const SandBentoBottomNav: React.FC<Omit<CommonNavProps, 'onOpenCamera'>> = ({
  activeView,
  navAnim,
  swipeProgressListenerRef,
  onSelectView,
}) => {
  const navRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const pillRef = useRef<HTMLSpanElement | null>(null);
  const rectsRef = useRef<ItemRect[]>([]);
  const activeIdx = Math.max(0, SAND_ITEMS.findIndex(([k]) => k === activeView));

  const placePill = (pos: number, stretch: number, durMs: number | null) => {
    const pill = pillRef.current;
    const r = interpolateRect(rectsRef.current, pos);
    if (!pill || !r) return;
    const extraW = r.width * stretch * 0.30;
    const w = r.width + extraW;
    const x = r.cx - w / 2;
    const scaleY = 1 - stretch * 0.14;
    pill.style.opacity = '1';
    pill.style.transition =
      durMs !== null
        ? `transform ${durMs}ms cubic-bezier(0.22, 1, 0.36, 1), width ${durMs}ms cubic-bezier(0.22, 1, 0.36, 1)`
        : 'none';
    pill.style.width = `${w.toFixed(1)}px`;
    pill.style.height = `${r.height.toFixed(1)}px`;
    pill.style.transform = `translate3d(${x.toFixed(1)}px, ${r.top.toFixed(1)}px, 0) scaleY(${scaleY.toFixed(3)})`;
  };

  useLayoutEffect(() => {
    rectsRef.current = measureButtonRects(navRef.current, btnRefs.current);
    // 手动点击直接归位配合果冻弹动；滑动切页由 swipeProgressListener 同步落位
    placePill(activeIdx, 0, navAnim.mode === 'swipe' ? 210 : null);
  }, [activeIdx, navAnim.mode, navAnim.nonce]);

  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const remeasure = () => {
      rectsRef.current = measureButtonRects(nav, btnRefs.current);
      placePill(activeIdx, 0, null);
    };
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(remeasure) : null;
    ro?.observe(nav);
    window.addEventListener('resize', remeasure);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', remeasure);
    };
  }, [activeIdx]);

  useEffect(() => {
    const handler = (p: PagerSwipeProgress) => {
      placePill(p.position, p.dragging ? p.stretch : 0, p.dragging ? null : (p.snapDurationMs ?? 210));
    };
    swipeProgressListenerRef.current = handler;
    return () => {
      if (swipeProgressListenerRef.current === handler) swipeProgressListenerRef.current = null;
    };
  }, [swipeProgressListenerRef]);

  return (
    <div className="absolute bottom-0 inset-x-0 z-40 pointer-events-none px-3 pb-1 safe-bottom flex justify-center">
      <nav
        className="pointer-events-auto t-nav rounded-[26px] px-2 py-1.5 w-full"
        style={{ border: '1px solid var(--t-border)' }}
      >
        <div ref={navRef} className="relative grid grid-cols-5 gap-1">
          <span
            ref={pillRef}
            aria-hidden="true"
            className="pointer-events-none absolute top-0 left-0 z-0 rounded-2xl t-pill-soft opacity-0"
            style={{ willChange: 'transform, width' }}
          />
          {SAND_ITEMS.map(([k, Icon, lbl], idx) => {
            const active = activeView === k;
            const animClass =
              active && navAnim.nonce > 0
                ? navAnim.mode === 'tap'
                  ? 'nav-tap-bento-jelly'
                  : 'nav-swipe-bento-settle'
                : '';
            return (
              <button
                key={k}
                ref={(el) => {
                  btnRefs.current[idx] = el;
                }}
                type="button"
                onClick={() => onSelectView(k)}
                className={`relative z-10 flex flex-col items-center gap-0.5 py-1.5 rounded-2xl transition-opacity ${
                  active ? 'opacity-100' : 'opacity-60 hover:opacity-90'
                }`}
                style={active ? { color: 'var(--t-accent-soft-text)' } : undefined}
              >
                <span
                  key={active ? `sand-${k}-${navAnim.nonce}` : `sand-${k}`}
                  className={`flex flex-col items-center gap-0.5 ${animClass}`}
                >
                  <Icon className="w-4 h-4" />
                  <span className="text-[10px] font-semibold">{lbl}</span>
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
};

/* =====================================================================
 * 3 · 云卷长廊 (side_rail)
 * 右下角悬浮「云卷折叠胶囊」（可卷可展）：底部 80% 完全通透，与其余 8 套彻底区分
 * 点击：弹性跃起 + 柔光环晕；滑动：120Hz 胶囊轻漂呼吸 + 空气动力倾角掠入
 * ===================================================================== */
const RAIL_ORDER: ReadonlyArray<[NavAppView, typeof Home, string]> = [
  ['home', Home, '今日'],
  ['diet', Utensils, '饮食'],
  ['exercise', Dumbbell, '运动'],
  ['trends', BarChart3, '趋势'],
  ['settings', Settings, '设置'],
];

export const SideRailNav: React.FC<CommonNavProps> = ({
  activeView,
  navAnim,
  swipeProgressListenerRef,
  onSelectView,
  onOpenCamera,
}) => {
  const [expanded, setExpanded] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const pillRef = useRef<HTMLButtonElement | null>(null);
  const activeIdx = Math.max(0, RAIL_ORDER.findIndex(([k]) => k === activeView));
  const [activeKey, ActiveIcon, activeLabel] = RAIL_ORDER[activeIdx];

  useEffect(() => {
    setExpanded(false);
  }, [activeView]);

  useEffect(() => {
    if (!expanded) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setExpanded(false);
      }
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [expanded]);

  useEffect(() => {
    const handler = (p: PagerSwipeProgress) => {
      if (p.dragging) {
        setExpanded(false);
      }
      const el = pillRef.current;
      if (!el) return;
      if (p.dragging) {
        const delta = p.position - activeIdx;
        const shift = Math.max(-8, Math.min(8, delta * 9));
        el.style.transition = 'none';
        el.style.transform = `translate3d(${shift.toFixed(1)}px, 0, 0) scaleX(${(1 + p.stretch * 0.04).toFixed(3)})`;
      } else {
        el.style.transition = 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)';
        el.style.transform = 'translate3d(0, 0, 0) scaleX(1)';
      }
    };
    swipeProgressListenerRef.current = handler;
    return () => {
      if (swipeProgressListenerRef.current === handler) swipeProgressListenerRef.current = null;
    };
  }, [activeIdx, swipeProgressListenerRef]);

  const isTap = navAnim.nonce > 0 && navAnim.mode === 'tap';
  const animClass =
    navAnim.nonce > 0
      ? navAnim.mode === 'tap'
        ? 'nav-tap-ribbon-spring'
        : navAnim.dir > 0
          ? 'nav-swipe-ribbon-tilt-r'
          : 'nav-swipe-ribbon-tilt-l'
      : '';

  return (
    <div
      ref={rootRef}
      className="absolute bottom-0 inset-x-0 z-40 pointer-events-none px-4 pb-2 safe-bottom flex justify-end items-center"
    >
      {expanded ? (
        <nav
          aria-label="主导航"
          className="pointer-events-auto vl-subpage-enter h-11 rounded-full t-nav shadow-xl px-1.5 inline-flex items-center gap-0.5 max-w-full"
          style={{ border: '1px solid var(--t-border)' }}
        >
          {RAIL_ORDER.map(([k, Icon, lbl]) => {
            const active = activeView === k;
            const itemTap = active && isTap;
            return (
              <button
                key={k}
                type="button"
                onClick={() => {
                  onSelectView(k);
                  setExpanded(false);
                }}
                className={`relative w-10 h-9 rounded-full flex items-center justify-center transition-all active:scale-95 ${
                  active ? 't-pill-soft opacity-100' : 'opacity-55 hover:opacity-95'
                }`}
                style={active ? { color: 'var(--t-accent-soft-text)' } : undefined}
                title={lbl}
                aria-label={lbl}
              >
                {itemTap && (
                  <span
                    key={`rb-halo-${k}-${navAnim.nonce}`}
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0.5 rounded-full nav-tap-ribbon-halo"
                    style={{ border: '1.5px solid var(--t-accent)' }}
                  />
                )}
                <span
                  key={active ? `rb-${k}-${navAnim.nonce}` : `rb-${k}`}
                  className={`inline-flex items-center justify-center ${active ? animClass : ''}`}
                >
                  <Icon className="w-[17px] h-[17px]" strokeWidth={active ? 2.25 : 1.8} />
                </span>
              </button>
            );
          })}
          <span
            aria-hidden="true"
            className="w-px h-4 mx-0.5 shrink-0"
            style={{ backgroundColor: 'var(--t-border)' }}
          />
          <button
            type="button"
            onClick={() => {
              setExpanded(false);
              onOpenCamera();
            }}
            className="w-9 h-9 rounded-full t-btn-accent flex items-center justify-center shrink-0 active:scale-95 transition"
            title="拍照"
            aria-label="拍照"
          >
            <Camera className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setExpanded(false)}
            className="w-8 h-8 rounded-full flex items-center justify-center opacity-55 hover:opacity-95 shrink-0 active:scale-90 transition"
            aria-label="收起导航"
          >
            <X className="w-4 h-4" />
          </button>
        </nav>
      ) : (
        <div className="pointer-events-auto inline-flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenCamera}
            className="w-10 h-10 rounded-full t-nav shadow-md flex items-center justify-center shrink-0 active:scale-95 transition"
            style={{ border: '1px solid var(--t-border)', color: 'var(--t-text-primary)' }}
            title="拍照"
            aria-label="拍照"
          >
            <Camera className="w-[17px] h-[17px]" />
          </button>
          <button
            ref={pillRef}
            type="button"
            onClick={() => setExpanded(true)}
            aria-expanded="false"
            aria-label={`展开导航，当前${activeLabel}`}
            className="relative h-11 pl-3.5 pr-3 rounded-full t-nav shadow-lg inline-flex items-center gap-2 active:scale-95 transition"
            style={{ border: '1px solid var(--t-border)', willChange: 'transform' }}
          >
            {isTap && (
              <span
                key={`rb-halo-${activeKey}-${navAnim.nonce}`}
                aria-hidden="true"
                className="pointer-events-none absolute inset-0.5 rounded-full nav-tap-ribbon-halo"
                style={{ border: '1.5px solid var(--t-accent)' }}
              />
            )}
            <span
              key={`rb-${activeKey}-${navAnim.nonce}`}
              className={`inline-flex items-center justify-center ${animClass}`}
              style={{ color: 'var(--t-accent)' }}
            >
              <ActiveIcon className="w-[17px] h-[17px]" strokeWidth={2.2} />
            </span>
            <span className="text-xs font-bold leading-none">{activeLabel}</span>
            <span className="inline-flex items-center gap-0.5 pl-0.5" aria-hidden="true">
              {RAIL_ORDER.map(([k], i) => (
                <span
                  key={k}
                  className="h-1 rounded-full transition-all duration-200"
                  style={{
                    width: i === activeIdx ? '10px' : '4px',
                    backgroundColor: i === activeIdx ? 'var(--t-accent)' : 'var(--t-text-muted)',
                    opacity: i === activeIdx ? 1 : 0.35,
                  }}
                />
              ))}
            </span>
          </button>
        </div>
      )}
    </div>
  );
};

/* =====================================================================
 * 4 · 简报视窗 (top_deck)
 * 点击：墨线正中向两侧舒展 + 文字微抬；滑动：120Hz 游标卡尺细线横穿拉锋
 * ===================================================================== */
const EDITORIAL_TABS: ReadonlyArray<[NavAppView, string]> = [
  ['home', '今日'],
  ['diet', '饮食'],
  ['exercise', '运动'],
  ['trends', '趋势'],
  ['settings', '设置'],
];

export const TopDeckHeaderNav: React.FC<CommonNavProps> = ({
  activeView,
  navAnim,
  swipeProgressListenerRef,
  onSelectView,
  onOpenCamera,
}) => {
  const navRef = useRef<HTMLElement | null>(null);
  const btnRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const cursorRef = useRef<HTMLSpanElement | null>(null);
  const rectsRef = useRef<ItemRect[]>([]);
  const activeIdx = Math.max(0, EDITORIAL_TABS.findIndex(([k]) => k === activeView));

  const placeCursor = (pos: number, stretch: number, durMs: number | null, playTapBloom: boolean) => {
    const el = cursorRef.current;
    const r = interpolateRect(rectsRef.current, pos);
    if (!el || !r) return;
    const baseW = Math.max(22, r.width - 20);
    const w = baseW + stretch * 22;
    const x = r.cx - w / 2;
    el.classList.remove('nav-tap-deck-ink');
    el.style.opacity = '1';
    el.style.transition =
      durMs !== null
        ? `transform ${durMs}ms cubic-bezier(0.22, 1, 0.36, 1), width ${durMs}ms cubic-bezier(0.22, 1, 0.36, 1)`
        : 'none';
    el.style.width = `${w.toFixed(1)}px`;
    el.style.transform = `translate3d(${x.toFixed(1)}px, 0, 0)`;
    if (playTapBloom) {
      el.style.transformOrigin = `${(x + w / 2).toFixed(1)}px center`;
      // 通过内层子条做中心向两侧舒展，不与外层 translate3d 冲突
      const inner = el.firstElementChild as HTMLElement | null;
      if (inner) {
        inner.classList.remove('nav-tap-deck-ink');
        void inner.offsetWidth;
        inner.classList.add('nav-tap-deck-ink');
      }
    }
  };

  useLayoutEffect(() => {
    rectsRef.current = measureButtonRects(navRef.current, btnRefs.current);
    const isTap = navAnim.nonce > 0 && navAnim.mode === 'tap';
    placeCursor(activeIdx, 0, navAnim.mode === 'swipe' ? 210 : null, isTap);
  }, [activeIdx, navAnim.mode, navAnim.nonce]);

  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const remeasure = () => {
      rectsRef.current = measureButtonRects(nav, btnRefs.current);
      placeCursor(activeIdx, 0, null, false);
    };
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(remeasure) : null;
    ro?.observe(nav);
    window.addEventListener('resize', remeasure);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', remeasure);
    };
  }, [activeIdx]);

  useEffect(() => {
    const handler = (p: PagerSwipeProgress) => {
      placeCursor(
        p.position,
        p.dragging ? p.stretch : 0,
        p.dragging ? null : (p.snapDurationMs ?? 210),
        false
      );
    };
    swipeProgressListenerRef.current = handler;
    return () => {
      if (swipeProgressListenerRef.current === handler) swipeProgressListenerRef.current = null;
    };
  }, [swipeProgressListenerRef]);

  return (
    <header
      className="absolute top-0 inset-x-0 z-30 t-header px-4"
      style={{
        paddingTop: 'env(safe-area-inset-top, 0px)',
        borderBottom: 'none',
      }}
    >
      <div className="h-10 flex items-center gap-1.5">
        <nav ref={navRef} aria-label="主导航" className="relative flex-1 h-full grid grid-cols-5">
          {EDITORIAL_TABS.map(([k, lbl], idx) => {
            const active = activeView === k;
            const textAnim =
              active && navAnim.nonce > 0
                ? navAnim.mode === 'tap'
                  ? 'nav-tap-deck-stamp'
                  : navAnim.dir > 0
                    ? 'nav-swipe-deck-glide-r'
                    : 'nav-swipe-deck-glide-l'
                : '';
            return (
              <button
                key={k}
                ref={(el) => {
                  btnRefs.current[idx] = el;
                }}
                type="button"
                onClick={() => onSelectView(k)}
                className={`relative h-full flex items-center justify-center text-xs leading-none transition-opacity ${
                  active ? 'font-extrabold opacity-100' : 'font-medium opacity-50 hover:opacity-85'
                }`}
                style={active ? { color: 'var(--t-accent)' } : undefined}
              >
                <span
                  key={active ? `deck-${k}-${navAnim.nonce}` : `deck-${k}`}
                  className={`inline-block ${textAnim}`}
                >
                  {lbl}
                </span>
              </button>
            );
          })}
          {/* 底部游标墨线（点击从中央弹展，滑动 120Hz 游标卡尺拉锋穿行） */}
          <span
            ref={cursorRef}
            aria-hidden="true"
            className="pointer-events-none absolute bottom-0 left-0 h-[2px] opacity-0"
            style={{ willChange: 'transform, width' }}
          >
            <span
              className="block w-full h-full rounded-full"
              style={{ backgroundColor: 'var(--t-accent)' }}
            />
          </span>
        </nav>
        <button
          type="button"
          onClick={onOpenCamera}
          className="w-7 h-7 rounded-full t-btn-accent flex items-center justify-center shrink-0 active:scale-95 transition"
          aria-label="拍照"
        >
          <Camera className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
};

/* =====================================================================
 * 5 · 脉动时序 (mocha_ledger)
 * 点击：灵动岛花苞绽放（图标微旋点头 + 中文缩放浮现）；滑动：波纹顺势推展
 * ===================================================================== */
const PULSE_ITEMS: ReadonlyArray<[NavAppView, typeof Home, string]> = [
  ['home', Home, '今日'],
  ['diet', Utensils, '饮食'],
  ['exercise', Dumbbell, '运动'],
  ['trends', BarChart3, '趋势'],
  ['settings', Settings, '设置'],
];

export const MochaPulseBottomNav: React.FC<Omit<CommonNavProps, 'onOpenCamera'>> = ({
  activeView,
  navAnim,
  swipeProgressListenerRef,
  onSelectView,
}) => {
  const islandRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const handler = (p: PagerSwipeProgress) => {
      const el = islandRef.current;
      if (!el) return;
      if (p.dragging) {
        const activeIdx = Math.max(0, PULSE_ITEMS.findIndex(([k]) => k === activeView));
        const delta = p.position - activeIdx;
        const shift = Math.max(-7, Math.min(7, delta * 9));
        el.style.transition = 'none';
        el.style.transform = `translate3d(${shift.toFixed(1)}px, 0, 0) scaleX(${(1 + p.stretch * 0.03).toFixed(3)})`;
      } else {
        el.style.transition = 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)';
        el.style.transform = 'translate3d(0, 0, 0) scaleX(1)';
      }
    };
    swipeProgressListenerRef.current = handler;
    return () => {
      if (swipeProgressListenerRef.current === handler) swipeProgressListenerRef.current = null;
    };
  }, [activeView, swipeProgressListenerRef]);

  return (
    <div className="absolute bottom-0 inset-x-0 z-40 pointer-events-none px-4 pb-1 safe-bottom flex justify-center">
      <nav
        ref={islandRef}
        aria-label="主导航"
        className="pointer-events-auto t-nav rounded-full p-1.5 inline-flex items-center gap-1 shadow-lg"
        style={{ border: '1px solid var(--t-border)', willChange: 'transform' }}
      >
        {PULSE_ITEMS.map(([k, Icon, lbl]) => {
          const active = activeView === k;
          const iconAnim =
            active && navAnim.nonce > 0
              ? navAnim.mode === 'tap'
                ? 'nav-tap-pulse-rise'
                : navAnim.dir > 0
                  ? 'nav-swipe-pulse-wave-r'
                  : 'nav-swipe-pulse-wave-l'
              : '';
          const labelAnim =
            active && navAnim.nonce > 0
              ? navAnim.mode === 'tap'
                ? 'nav-tap-pulse-curtain'
                : navAnim.dir > 0
                  ? 'nav-swipe-pulse-wave-r'
                  : 'nav-swipe-pulse-wave-l'
              : '';
          return (
            <button
              key={k}
              type="button"
              onClick={() => onSelectView(k)}
              aria-label={lbl}
              className={`h-9 rounded-full inline-flex items-center justify-center gap-1.5 transition-all duration-200 active:scale-95 ${
                active ? 't-btn-accent px-4' : 'w-10 opacity-55 hover:opacity-95'
              }`}
            >
              <span
                key={active ? `pi-${k}-${navAnim.nonce}` : `pi-${k}`}
                className={`inline-flex items-center justify-center shrink-0 ${iconAnim}`}
              >
                <Icon className="w-4 h-4" />
              </span>
              {active && (
                <span
                  key={`pl-${k}-${navAnim.nonce}`}
                  className={`text-[11px] font-bold whitespace-nowrap ${labelAnim}`}
                >
                  {lbl}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );
};

/* =====================================================================
 * 6 · 晶格浮舱 (carbon_focus)
 * 悬浮玻璃晶格舱坞：点击=棱镜微弹+方框波纹，滑动=120Hz 浮舱底光条跟手横滑+微倾漂移
 * ===================================================================== */
const CARBON_ITEMS: ReadonlyArray<[NavAppView, typeof Home, string]> = [
  ['home', Home, '今日'],
  ['diet', Utensils, '饮食'],
  ['exercise', Dumbbell, '运动'],
  ['trends', BarChart3, '趋势'],
  ['settings', Settings, '设置'],
];

export const CarbonFocusBottomNav: React.FC<Omit<CommonNavProps, 'onOpenCamera'>> = ({
  activeView,
  navAnim,
  swipeProgressListenerRef,
  onSelectView,
}) => {
  const navRef = useRef<HTMLElement | null>(null);
  const btnRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const podRef = useRef<HTMLSpanElement | null>(null);
  const rectsRef = useRef<ItemRect[]>([]);
  const activeIdx = Math.max(0, CARBON_ITEMS.findIndex(([k]) => k === activeView));

  const placePod = (pos: number, stretch: number, durMs: number | null) => {
    const pod = podRef.current;
    const r = interpolateRect(rectsRef.current, pos);
    if (!pod || !r) return;
    const w = Math.max(44, r.width - 6) + stretch * 10;
    const x = r.cx - w / 2;
    const y = r.cy - 20;
    pod.style.opacity = '1';
    pod.style.transition =
      durMs !== null
        ? `transform ${durMs}ms cubic-bezier(0.22, 1, 0.36, 1), width ${durMs}ms cubic-bezier(0.22, 1, 0.36, 1)`
        : 'none';
    pod.style.width = `${w.toFixed(1)}px`;
    pod.style.height = '40px';
    pod.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
  };

  useLayoutEffect(() => {
    rectsRef.current = measureButtonRects(navRef.current, btnRefs.current);
    placePod(activeIdx, 0, navAnim.mode === 'swipe' ? 230 : null);
  }, [activeIdx, navAnim.mode, navAnim.nonce]);

  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const remeasure = () => {
      rectsRef.current = measureButtonRects(nav, btnRefs.current);
      placePod(activeIdx, 0, null);
    };
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(remeasure) : null;
    ro?.observe(nav);
    window.addEventListener('resize', remeasure);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', remeasure);
    };
  }, [activeIdx]);

  useEffect(() => {
    const handler = (p: PagerSwipeProgress) => {
      placePod(
        p.position,
        p.dragging ? p.stretch : 0,
        p.dragging ? null : (p.snapDurationMs ?? 230)
      );
    };
    swipeProgressListenerRef.current = handler;
    return () => {
      if (swipeProgressListenerRef.current === handler) swipeProgressListenerRef.current = null;
    };
  }, [swipeProgressListenerRef]);

  return (
    <div className="absolute bottom-0 inset-x-0 z-40 pointer-events-none px-4 pb-1.5 safe-bottom flex justify-center">
      <nav
        ref={navRef}
        className="pointer-events-auto relative t-nav rounded-[22px] px-2 py-1.5 grid grid-cols-5 items-center w-full max-w-sm shadow-lg"
        style={{ border: '1px solid var(--t-border)' }}
      >
        <span
          ref={podRef}
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 z-0 rounded-[15px] opacity-0 flex items-end justify-center pb-[3px]"
          style={{
            background:
              'color-mix(in srgb, var(--t-accent) 13%, var(--t-surface))',
            boxShadow:
              'inset 0 0 0 1px color-mix(in srgb, var(--t-accent) 30%, transparent)',
            willChange: 'transform, width',
          }}
        >
          <span
            className="w-5 h-[3px] rounded-full"
            style={{ backgroundColor: 'var(--t-accent)' }}
          />
        </span>
        {CARBON_ITEMS.map(([k, Icon, lbl], idx) => {
          const active = activeView === k;
          const isTap = active && navAnim.nonce > 0 && navAnim.mode === 'tap';
          const iconAnim =
            active && navAnim.nonce > 0
              ? navAnim.mode === 'tap'
                ? 'nav-tap-prism-pop'
                : navAnim.dir > 0
                  ? 'nav-swipe-prism-drift-r'
                  : 'nav-swipe-prism-drift-l'
              : '';
          return (
            <button
              key={k}
              ref={(el) => {
                btnRefs.current[idx] = el;
              }}
              type="button"
              onClick={() => onSelectView(k)}
              aria-label={lbl}
              className="relative z-10 h-10 flex items-center justify-center rounded-[15px] transition-colors"
              style={{ color: active ? 'var(--t-accent)' : 'var(--t-text-muted)' }}
            >
              {isTap && (
                <span
                  key={`pr-ring-${k}-${navAnim.nonce}`}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-1.5 inset-y-0.5 rounded-[15px] nav-tap-prism-ring"
                  style={{ border: '1.5px solid var(--t-accent)' }}
                />
              )}
              <span
                key={active ? `pr-${k}-${navAnim.nonce}` : `pr-${k}`}
                className={`inline-flex items-center justify-center pb-0.5 ${iconAnim}`}
              >
                <Icon className="w-[18px] h-[18px]" strokeWidth={active ? 2.25 : 1.8} />
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};

/* =====================================================================
 * 7 · 灵动双栏 (horizon_split)
 * 点击：图标优雅钟摆轻摇；滑动：120Hz 圆形柔光滑块跟手横滑 + 离心倾角回正
 * ===================================================================== */
const HORIZON_ITEMS: ReadonlyArray<[NavAppView, typeof Home, string]> = [
  ['home', Home, '今日'],
  ['diet', Utensils, '饮食'],
  ['exercise', Dumbbell, '运动'],
  ['trends', BarChart3, '趋势'],
];

export const HorizonSplitBottomNav: React.FC<CommonNavProps> = ({
  activeView,
  navAnim,
  swipeProgressListenerRef,
  onSelectView,
  onOpenCamera,
}) => {
  const navRef = useRef<HTMLElement | null>(null);
  const btnRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const pillRef = useRef<HTMLSpanElement | null>(null);
  const rectsRef = useRef<ItemRect[]>([]);
  const activeIdx = HORIZON_ITEMS.findIndex(([k]) => k === activeView);

  const placePill = (pos: number, stretch: number, durMs: number | null) => {
    const pill = pillRef.current;
    if (!pill) return;
    // 滑向顶栏「设置」(pos > 3) 时柔滑淡出
    if (pos > 3.55 || activeIdx < 0 && durMs === null && pos >= 3.55) {
      pill.style.transition = `opacity ${durMs ?? 160}ms ease-out`;
      pill.style.opacity = '0';
      return;
    }
    const r = interpolateRect(rectsRef.current, Math.min(3, Math.max(0, pos)));
    if (!r) return;
    const fade = pos > 3 ? Math.max(0, 1 - (pos - 3) * 1.8) : 1;
    const extraW = r.width * stretch * 0.24;
    const w = r.width + extraW;
    const x = r.cx - w / 2;
    pill.style.transition =
      durMs !== null
        ? `transform ${durMs}ms cubic-bezier(0.22, 1, 0.36, 1), width ${durMs}ms cubic-bezier(0.22, 1, 0.36, 1), opacity 160ms ease-out`
        : 'none';
    pill.style.opacity = fade.toFixed(3);
    pill.style.width = `${w.toFixed(1)}px`;
    pill.style.height = `${r.height.toFixed(1)}px`;
    pill.style.transform = `translate3d(${x.toFixed(1)}px, ${r.top.toFixed(1)}px, 0)`;
  };

  useLayoutEffect(() => {
    rectsRef.current = measureButtonRects(navRef.current, btnRefs.current);
    if (activeIdx < 0) {
      if (pillRef.current) {
        pillRef.current.style.transition = 'opacity 160ms ease-out';
        pillRef.current.style.opacity = '0';
      }
      return;
    }
    placePill(activeIdx, 0, navAnim.mode === 'swipe' ? 210 : null);
  }, [activeIdx, navAnim.mode, navAnim.nonce]);

  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const remeasure = () => {
      rectsRef.current = measureButtonRects(nav, btnRefs.current);
      if (activeIdx >= 0) placePill(activeIdx, 0, null);
    };
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(remeasure) : null;
    ro?.observe(nav);
    window.addEventListener('resize', remeasure);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', remeasure);
    };
  }, [activeIdx]);

  useEffect(() => {
    const handler = (p: PagerSwipeProgress) => {
      placePill(p.position, p.dragging ? p.stretch : 0, p.dragging ? null : (p.snapDurationMs ?? 210));
    };
    swipeProgressListenerRef.current = handler;
    return () => {
      if (swipeProgressListenerRef.current === handler) swipeProgressListenerRef.current = null;
    };
  }, [swipeProgressListenerRef, activeIdx]);

  return (
    <div className="absolute bottom-0 inset-x-0 z-40 pointer-events-none px-4 pb-1 safe-bottom flex justify-center">
      <div className="pointer-events-auto w-full max-w-sm flex items-center gap-2.5">
        <nav
          ref={navRef}
          className="relative flex-1 h-12 t-nav rounded-full px-2 flex items-center justify-around"
          style={{ border: '1px solid var(--t-border)' }}
        >
          <span
            ref={pillRef}
            aria-hidden="true"
            className="pointer-events-none absolute top-0 left-0 z-0 rounded-full t-pill-soft opacity-0"
            style={{ willChange: 'transform, width, opacity' }}
          />
          {HORIZON_ITEMS.map(([k, Icon, lbl], idx) => {
            const active = activeView === k;
            const animClass =
              active && navAnim.nonce > 0
                ? navAnim.mode === 'tap'
                  ? 'nav-tap-horizon-chime'
                  : navAnim.dir > 0
                    ? 'nav-swipe-horizon-roll-r'
                    : 'nav-swipe-horizon-roll-l'
                : '';
            return (
              <button
                key={k}
                ref={(el) => {
                  btnRefs.current[idx] = el;
                }}
                type="button"
                onClick={() => onSelectView(k)}
                aria-label={lbl}
                className={`relative z-10 w-9 h-9 rounded-full flex items-center justify-center transition-opacity ${
                  active ? 'opacity-100' : 'opacity-50 hover:opacity-85'
                }`}
                style={active ? { color: 'var(--t-accent-soft-text)' } : undefined}
              >
                <span
                  key={active ? `hz-${k}-${navAnim.nonce}` : `hz-${k}`}
                  className={`inline-flex items-center justify-center ${animClass}`}
                  style={{ transformOrigin: '50% 12%' }}
                >
                  <Icon className="w-4 h-4" />
                </span>
              </button>
            );
          })}
        </nav>
        <button
          type="button"
          onClick={onOpenCamera}
          className="w-12 h-12 rounded-full t-btn-accent flex items-center justify-center shrink-0 active:scale-95 transition"
          aria-label="拍照"
        >
          <Camera className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
};

/* =====================================================================
 * 8 · 折纸画册 (card_stack)
 * 悬浮玻璃折页底坞：点击=顶轴 3D X 轴折页翻转，滑动=120Hz 柔光方圆浮块跟滑+画页横切
 * ===================================================================== */
const STACK_ITEMS: ReadonlyArray<[NavAppView, typeof Home, string]> = [
  ['home', Home, '今日'],
  ['diet', Utensils, '饮食'],
  ['exercise', Dumbbell, '运动'],
  ['trends', BarChart3, '趋势'],
  ['settings', Settings, '设置'],
];

export const CardStackBottomNav: React.FC<Omit<CommonNavProps, 'onOpenCamera'>> = ({
  activeView,
  navAnim,
  swipeProgressListenerRef,
  onSelectView,
}) => {
  const navRef = useRef<HTMLElement | null>(null);
  const btnRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const thumbRef = useRef<HTMLSpanElement | null>(null);
  const rectsRef = useRef<ItemRect[]>([]);
  const activeIdx = Math.max(0, STACK_ITEMS.findIndex(([k]) => k === activeView));

  const placeThumb = (pos: number, stretch: number, durMs: number | null) => {
    const thumb = thumbRef.current;
    const r = interpolateRect(rectsRef.current, pos);
    if (!thumb || !r) return;
    const w = Math.max(46, r.width - 2) + stretch * 10;
    const x = r.cx - w / 2;
    const y = r.cy - 21;
    thumb.style.opacity = '1';
    thumb.style.transition =
      durMs !== null
        ? `transform ${durMs}ms cubic-bezier(0.22, 1, 0.36, 1), width ${durMs}ms cubic-bezier(0.22, 1, 0.36, 1)`
        : 'none';
    thumb.style.width = `${w.toFixed(1)}px`;
    thumb.style.height = '42px';
    thumb.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0)`;
  };

  useLayoutEffect(() => {
    rectsRef.current = measureButtonRects(navRef.current, btnRefs.current);
    placeThumb(activeIdx, 0, navAnim.mode === 'swipe' ? 210 : null);
  }, [activeIdx, navAnim.mode, navAnim.nonce]);

  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const remeasure = () => {
      rectsRef.current = measureButtonRects(nav, btnRefs.current);
      placeThumb(activeIdx, 0, null);
    };
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(remeasure) : null;
    ro?.observe(nav);
    window.addEventListener('resize', remeasure);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', remeasure);
    };
  }, [activeIdx]);

  useEffect(() => {
    const handler = (p: PagerSwipeProgress) => {
      placeThumb(
        p.position,
        p.dragging ? p.stretch : 0,
        p.dragging ? null : (p.snapDurationMs ?? 210)
      );
    };
    swipeProgressListenerRef.current = handler;
    return () => {
      if (swipeProgressListenerRef.current === handler) swipeProgressListenerRef.current = null;
    };
  }, [swipeProgressListenerRef]);

  return (
    <div className="absolute bottom-0 inset-x-0 z-40 pointer-events-none px-4 pb-1.5 safe-bottom flex justify-center">
      <nav
        ref={navRef}
        className="pointer-events-auto relative t-nav rounded-[24px] p-1.5 grid grid-cols-5 items-center w-full max-w-sm shadow-lg"
        style={{ border: '1px solid var(--t-border)' }}
      >
        <span
          ref={thumbRef}
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 z-0 t-pill-soft rounded-[18px] opacity-0"
          style={{
            boxShadow:
              '0 2px 10px color-mix(in srgb, var(--t-accent) 12%, transparent), inset 0 1px 0 color-mix(in srgb, #ffffff 35%, transparent)',
            willChange: 'transform, width',
          }}
        />
        {STACK_ITEMS.map(([k, Icon, lbl], idx) => {
          const active = activeView === k;
          const animClass =
            active && navAnim.nonce > 0
              ? navAnim.mode === 'tap'
                ? 'nav-tap-folio-hinge'
                : navAnim.dir > 0
                  ? 'nav-swipe-folio-slide-r'
                  : 'nav-swipe-folio-slide-l'
              : '';
          return (
            <button
              key={k}
              ref={(el) => {
                btnRefs.current[idx] = el;
              }}
              type="button"
              onClick={() => onSelectView(k)}
              aria-label={lbl}
              className="relative z-10 h-[42px] flex items-center justify-center rounded-[18px] transition-colors"
              style={{
                color: active ? 'var(--t-accent)' : 'var(--t-text-muted)',
              }}
            >
              <span
                key={active ? `fl-${k}-${navAnim.nonce}` : `fl-${k}`}
                className={`inline-flex items-center justify-center ${animClass}`}
                style={{ transformOrigin: '50% 0%' }}
              >
                <Icon className="w-[19px] h-[19px]" strokeWidth={active ? 2.25 : 1.75} />
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
};

/* =====================================================================
 * 9 · 素简清单 (zen_list)
 * 点击：墨韵呼吸浮现；滑动：120Hz 水墨毛笔细线跟手牵丝
 * ===================================================================== */
const ZEN_ITEMS: ReadonlyArray<[NavAppView, string]> = [
  ['home', '今日'],
  ['diet', '饮食'],
  ['exercise', '运动'],
  ['trends', '趋势'],
  ['settings', '设置'],
];

export const ZenListBottomNav: React.FC<Omit<CommonNavProps, 'onOpenCamera'>> = ({
  activeView,
  navAnim,
  swipeProgressListenerRef,
  onSelectView,
}) => {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const btnRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const brushRef = useRef<HTMLSpanElement | null>(null);
  const rectsRef = useRef<ItemRect[]>([]);
  const activeIdx = Math.max(0, ZEN_ITEMS.findIndex(([k]) => k === activeView));

  const placeBrush = (pos: number, stretch: number, durMs: number | null, playTapLine: boolean) => {
    const brush = brushRef.current;
    const r = interpolateRect(rectsRef.current, pos);
    if (!brush || !r) return;
    const w = r.width + stretch * 24;
    const x = r.cx - w / 2;
    brush.style.opacity = '1';
    brush.style.transition =
      durMs !== null
        ? `transform ${durMs}ms cubic-bezier(0.22, 1, 0.36, 1), width ${durMs}ms cubic-bezier(0.22, 1, 0.36, 1)`
        : 'none';
    brush.style.width = `${w.toFixed(1)}px`;
    brush.style.transform = `translate3d(${x.toFixed(1)}px, 0, 0)`;

    const stroke = brush.firstElementChild as HTMLElement | null;
    if (stroke && playTapLine) {
      stroke.classList.remove('nav-tap-zen-stroke');
      void stroke.offsetWidth;
      stroke.classList.add('nav-tap-zen-stroke');
    }
  };

  useLayoutEffect(() => {
    rectsRef.current = measureButtonRects(trackRef.current, btnRefs.current);
    const isTap = navAnim.nonce > 0 && navAnim.mode === 'tap';
    placeBrush(activeIdx, 0, navAnim.mode === 'swipe' ? 210 : null, isTap);
  }, [activeIdx, navAnim.mode, navAnim.nonce]);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;
    const remeasure = () => {
      rectsRef.current = measureButtonRects(track, btnRefs.current);
      placeBrush(activeIdx, 0, null, false);
    };
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(remeasure) : null;
    ro?.observe(track);
    window.addEventListener('resize', remeasure);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', remeasure);
    };
  }, [activeIdx]);

  useEffect(() => {
    const handler = (p: PagerSwipeProgress) => {
      placeBrush(
        p.position,
        p.dragging ? p.stretch : 0,
        p.dragging ? null : (p.snapDurationMs ?? 210),
        false
      );
    };
    swipeProgressListenerRef.current = handler;
    return () => {
      if (swipeProgressListenerRef.current === handler) swipeProgressListenerRef.current = null;
    };
  }, [swipeProgressListenerRef]);

  return (
    <div className="absolute bottom-0 inset-x-0 z-40 pointer-events-none px-5 pb-1 safe-bottom flex justify-center">
      <nav
        className="pointer-events-auto t-nav rounded-full px-5 py-2.5 w-full max-w-sm"
        style={{ border: '1px solid var(--t-border)' }}
      >
        <div ref={trackRef} className="relative flex items-center justify-around text-xs tracking-widest">
          {ZEN_ITEMS.map(([k, lbl], idx) => {
            const active = activeView === k;
            const zenTextAnim =
              active && navAnim.nonce > 0
                ? navAnim.mode === 'tap'
                  ? 'nav-tap-zen-inkwash'
                  : navAnim.dir > 0
                    ? 'nav-swipe-zen-mist-r'
                    : 'nav-swipe-zen-mist-l'
                : '';
            return (
              <button
                key={k}
                ref={(el) => {
                  btnRefs.current[idx] = el;
                }}
                type="button"
                onClick={() => onSelectView(k)}
                className={`pb-1 transition-opacity ${active ? 'font-bold opacity-100' : 'opacity-50 hover:opacity-80'}`}
              >
                <span
                  key={active ? `zen-${k}-${navAnim.nonce}` : `zen-${k}`}
                  className={`inline-block ${zenTextAnim}`}
                >
                  {lbl}
                </span>
              </button>
            );
          })}
          {/* 底部水墨细线（点击柔润渐显，滑动 120Hz 毛笔牵丝） */}
          <span
            ref={brushRef}
            aria-hidden="true"
            className="pointer-events-none absolute bottom-0 left-0 h-[1.5px] opacity-0"
            style={{ willChange: 'transform, width' }}
          >
            <span
              className="block w-full h-full rounded-full"
              style={{ backgroundColor: 'var(--t-accent)' }}
            />
          </span>
        </div>
      </nav>
    </div>
  );
};
