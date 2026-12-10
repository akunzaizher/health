import React, { useEffect, useLayoutEffect, useRef } from 'react';
import {
  BarChart3,
  Camera,
  Dumbbell,
  Home,
  Settings,
  Utensils,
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
        <div ref={navRef} className="relative grid grid-cols-4 gap-1">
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
 * 3 · 纵轴画廊 (side_rail)
 * 点击：左侧磁吸右冲 + 竖向锚针由中绽放；滑动：120Hz 垂直电梯井升降 + 井道滑入
 * ===================================================================== */
const RAIL_TOP_ITEMS: ReadonlyArray<[NavAppView, typeof Home, string]> = [
  ['home', Home, '今日'],
  ['diet', Utensils, '饮食'],
  ['exercise', Dumbbell, '运动'],
  ['trends', BarChart3, '趋势'],
];
const RAIL_ORDER: readonly NavAppView[] = ['home', 'diet', 'exercise', 'trends', 'settings'];

export const SideRailNav: React.FC<CommonNavProps> = ({
  activeView,
  navAnim,
  swipeProgressListenerRef,
  onSelectView,
  onOpenCamera,
}) => {
  const asideRef = useRef<HTMLElement | null>(null);
  const btnRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const elevatorRef = useRef<HTMLSpanElement | null>(null);
  const rectsRef = useRef<ItemRect[]>([]);
  const activeIdx = Math.max(0, RAIL_ORDER.indexOf(activeView));

  const placeElevator = (pos: number, stretch: number, durMs: number | null) => {
    const el = elevatorRef.current;
    const r = interpolateRect(rectsRef.current, pos);
    if (!el || !r) return;
    const scaleY = 1 + stretch * 0.28;
    const scaleX = 1 - stretch * 0.10;
    el.style.opacity = '1';
    el.style.transition =
      durMs !== null
        ? `transform ${durMs}ms cubic-bezier(0.22, 1, 0.36, 1)`
        : 'none';
    el.style.width = `${r.width.toFixed(1)}px`;
    el.style.height = `${r.height.toFixed(1)}px`;
    el.style.transform = `translate3d(${r.left.toFixed(1)}px, ${r.top.toFixed(1)}px, 0) scale(${scaleX.toFixed(3)}, ${scaleY.toFixed(3)})`;
  };

  useLayoutEffect(() => {
    rectsRef.current = measureButtonRects(asideRef.current, btnRefs.current);
    placeElevator(activeIdx, 0, navAnim.mode === 'swipe' ? 220 : null);
  }, [activeIdx, navAnim.mode, navAnim.nonce]);

  useEffect(() => {
    const aside = asideRef.current;
    if (!aside) return;
    const remeasure = () => {
      rectsRef.current = measureButtonRects(aside, btnRefs.current);
      placeElevator(activeIdx, 0, null);
    };
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(remeasure) : null;
    ro?.observe(aside);
    window.addEventListener('resize', remeasure);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', remeasure);
    };
  }, [activeIdx]);

  useEffect(() => {
    const handler = (p: PagerSwipeProgress) => {
      placeElevator(
        p.position,
        p.dragging ? p.stretch : 0,
        p.dragging ? null : (p.snapDurationMs ?? 220)
      );
    };
    swipeProgressListenerRef.current = handler;
    return () => {
      if (swipeProgressListenerRef.current === handler) swipeProgressListenerRef.current = null;
    };
  }, [swipeProgressListenerRef]);

  const getIconAnim = (active: boolean) => {
    if (!active || navAnim.nonce === 0) return '';
    if (navAnim.mode === 'tap') return 'nav-tap-rail-dash';
    return navAnim.dir > 0 ? 'nav-swipe-rail-drop-d' : 'nav-swipe-rail-drop-u';
  };

  return (
    <aside
      ref={asideRef}
      className="absolute left-2.5 top-3 bottom-3 w-[52px] rounded-[26px] flex flex-col items-center justify-between py-3 t-nav z-30"
      style={{ border: '1px solid var(--t-border)' }}
    >
      <span
        ref={elevatorRef}
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 z-0 rounded-2xl t-pill-soft opacity-0"
        style={{ willChange: 'transform' }}
      />
      <div className="relative z-10 flex flex-col items-center gap-2.5 sm:gap-3.5">
        {RAIL_TOP_ITEMS.map(([k, Icon, lbl], idx) => {
          const active = activeView === k;
          return (
            <button
              key={k}
              ref={(el) => {
                btnRefs.current[idx] = el;
              }}
              type="button"
              onClick={() => onSelectView(k)}
              className={`relative w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 transition-opacity ${
                active ? 'opacity-100' : 'opacity-50 hover:opacity-100'
              }`}
              style={active ? { color: 'var(--t-accent-soft-text)' } : undefined}
              title={lbl}
              aria-label={lbl}
            >
              {active && (
                <span
                  key={navAnim.mode === 'tap' ? `rail-needle-${k}-${navAnim.nonce}` : `rail-needle-${k}`}
                  aria-hidden="true"
                  className={`pointer-events-none absolute -left-1.5 top-2 bottom-2 w-[2.5px] rounded-full ${
                    navAnim.nonce > 0 && navAnim.mode === 'tap' ? 'nav-tap-rail-needle' : ''
                  }`}
                  style={{ backgroundColor: 'var(--t-accent)' }}
                />
              )}
              <span
                key={active ? `rail-${k}-${navAnim.nonce}` : `rail-${k}`}
                className={`inline-flex items-center justify-center ${getIconAnim(active)}`}
              >
                <Icon className="w-4 h-4" />
              </span>
            </button>
          );
        })}
        <button
          type="button"
          onClick={onOpenCamera}
          className="w-9 h-9 rounded-2xl t-btn-accent flex items-center justify-center shrink-0 active:scale-95 transition"
          title="拍照"
          aria-label="拍照"
        >
          <Camera className="w-4 h-4" />
        </button>
      </div>
      <button
        ref={(el) => {
          btnRefs.current[4] = el;
        }}
        type="button"
        onClick={() => onSelectView('settings')}
        className={`relative z-10 w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 transition-opacity ${
          activeView === 'settings' ? 'opacity-100' : 'opacity-50 hover:opacity-100'
        }`}
        style={activeView === 'settings' ? { color: 'var(--t-accent-soft-text)' } : undefined}
        title="设置"
        aria-label="设置"
      >
        {activeView === 'settings' && (
          <span
            key={navAnim.mode === 'tap' ? `rail-needle-settings-${navAnim.nonce}` : 'rail-needle-settings'}
            aria-hidden="true"
            className={`pointer-events-none absolute -left-1.5 top-2 bottom-2 w-[2.5px] rounded-full ${
              navAnim.nonce > 0 && navAnim.mode === 'tap' ? 'nav-tap-rail-needle' : ''
            }`}
            style={{ backgroundColor: 'var(--t-accent)' }}
          />
        )}
        <span
          key={activeView === 'settings' ? `rail-settings-${navAnim.nonce}` : 'rail-settings'}
          className={`inline-flex items-center justify-center ${getIconAnim(activeView === 'settings')}`}
        >
          <Settings className="w-4 h-4" />
        </span>
      </button>
    </aside>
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
 * 6 · 暮灰四环 (carbon_focus)
 * 未选中图标绝对垂直居中，选中图标轻盈上浮 3px + 底部圆点呈现；
 * 点击：图标升起 + 卫星圆点弹射；滑动：120Hz 流星彗尾圆点横向跟滑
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
  const iconWrapRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const cometRef = useRef<HTMLSpanElement | null>(null);
  const rectsRef = useRef<ItemRect[]>([]);
  const activeIdx = Math.max(0, CARBON_ITEMS.findIndex(([k]) => k === activeView));

  const placeComet = (pos: number, stretch: number, durMs: number | null, playTapPop: boolean) => {
    const comet = cometRef.current;
    const r = interpolateRect(rectsRef.current, pos);
    if (!comet || !r) return;
    const w = 4 + stretch * 20;
    const x = r.cx - w / 2;
    comet.style.opacity = '1';
    comet.style.transition =
      durMs !== null
        ? `transform ${durMs}ms cubic-bezier(0.22, 1, 0.36, 1), width ${durMs}ms cubic-bezier(0.22, 1, 0.36, 1)`
        : 'none';
    comet.style.width = `${w.toFixed(1)}px`;
    comet.style.transform = `translate3d(${x.toFixed(1)}px, 0, 0)`;

    const dot = comet.firstElementChild as HTMLElement | null;
    if (dot && playTapPop) {
      dot.classList.remove('nav-tap-carbon-orbit');
      void dot.offsetWidth;
      dot.classList.add('nav-tap-carbon-orbit');
    }
  };

  const syncIconElevations = (pos: number, dragging: boolean, durMs: number | null) => {
    iconWrapRefs.current.forEach((node, idx) => {
      if (!node) return;
      const proximity = Math.max(0, 1 - Math.abs(pos - idx));
      const liftY = -3 * proximity;
      const scale = 1 + 0.1 * proximity;
      node.style.transition = dragging
        ? 'none'
        : `transform ${durMs ?? 240}ms cubic-bezier(0.22, 1, 0.36, 1)`;
      node.style.transform = `translate3d(0, ${liftY.toFixed(2)}px, 0) scale(${scale.toFixed(3)})`;
    });
  };

  useLayoutEffect(() => {
    rectsRef.current = measureButtonRects(navRef.current, btnRefs.current);
    const isTap = navAnim.nonce > 0 && navAnim.mode === 'tap';
    placeComet(activeIdx, 0, navAnim.mode === 'swipe' ? 210 : null, isTap);
    syncIconElevations(activeIdx, false, 240);
  }, [activeIdx, navAnim.mode, navAnim.nonce]);

  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const remeasure = () => {
      rectsRef.current = measureButtonRects(nav, btnRefs.current);
      placeComet(activeIdx, 0, null, false);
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
      placeComet(
        p.position,
        p.dragging ? p.stretch : 0,
        p.dragging ? null : (p.snapDurationMs ?? 210),
        false
      );
      syncIconElevations(p.position, p.dragging, p.snapDurationMs ?? 210);
    };
    swipeProgressListenerRef.current = handler;
    return () => {
      if (swipeProgressListenerRef.current === handler) swipeProgressListenerRef.current = null;
    };
  }, [swipeProgressListenerRef]);

  return (
    <div className="absolute bottom-0 inset-x-0 z-40 pointer-events-none px-5 pb-1 safe-bottom flex justify-center">
      <nav
        ref={navRef}
        className="pointer-events-auto relative t-nav rounded-2xl px-4 py-1.5 flex items-center justify-between w-full max-w-sm"
        style={{ border: '1px solid var(--t-border)' }}
      >
        {CARBON_ITEMS.map(([k, Icon, lbl], idx) => {
          const active = activeView === k;
          const tapBounce = active && navAnim.nonce > 0 && navAnim.mode === 'tap';
          return (
            <button
              key={k}
              ref={(el) => {
                btnRefs.current[idx] = el;
              }}
              type="button"
              onClick={() => onSelectView(k)}
              aria-label={lbl}
              className="relative h-9 w-10 flex items-center justify-center transition-colors"
              style={{ color: active ? 'var(--t-accent)' : 'var(--t-text-muted)' }}
            >
              <span
                ref={(el) => {
                  iconWrapRefs.current[idx] = el;
                }}
                key={tapBounce ? `cb-${k}-${navAnim.nonce}` : `cb-${k}`}
                className={`inline-flex items-center justify-center ${
                  tapBounce ? 'nav-tap-carbon-lift' : ''
                }`}
                style={{
                  transform: active
                    ? 'translate3d(0, -3px, 0) scale(1.1)'
                    : 'translate3d(0, 0, 0) scale(1)',
                }}
              >
                <Icon className="w-4 h-4" />
              </span>
            </button>
          );
        })}

        {/* 底部独立流星圆点（点击卫星弹射，滑动 120Hz 拉尾滚滑） */}
        <span
          ref={cometRef}
          aria-hidden="true"
          className="pointer-events-none absolute bottom-1.5 left-0 h-1 opacity-0"
          style={{ willChange: 'transform, width' }}
        >
          <span
            className="block w-full h-full rounded-full"
            style={{ backgroundColor: 'var(--t-accent)' }}
          />
        </span>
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
 * 8 · 表盘矩阵 (card_stack)
 * 点击：机械表冠棘轮卡位微旋；滑动：120Hz 表盘方框滑块精准扫掠 + 机械阻尼落定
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
  const frameRef = useRef<HTMLSpanElement | null>(null);
  const rectsRef = useRef<ItemRect[]>([]);
  const activeIdx = Math.max(0, STACK_ITEMS.findIndex(([k]) => k === activeView));

  const placeFrame = (pos: number, stretch: number, durMs: number | null) => {
    const frame = frameRef.current;
    const r = interpolateRect(rectsRef.current, pos);
    if (!frame || !r) return;
    const scale = 1 - stretch * 0.10;
    frame.style.opacity = '1';
    frame.style.transition =
      durMs !== null
        ? `transform ${durMs}ms cubic-bezier(0.22, 1, 0.36, 1)`
        : 'none';
    frame.style.width = `${r.width.toFixed(1)}px`;
    frame.style.height = `${r.height.toFixed(1)}px`;
    frame.style.transform = `translate3d(${r.left.toFixed(1)}px, ${r.top.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
  };

  useLayoutEffect(() => {
    rectsRef.current = measureButtonRects(navRef.current, btnRefs.current);
    placeFrame(activeIdx, 0, navAnim.mode === 'swipe' ? 200 : null);
  }, [activeIdx, navAnim.mode, navAnim.nonce]);

  useEffect(() => {
    const nav = navRef.current;
    if (!nav) return;
    const remeasure = () => {
      rectsRef.current = measureButtonRects(nav, btnRefs.current);
      placeFrame(activeIdx, 0, null);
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
      placeFrame(p.position, p.dragging ? p.stretch : 0, p.dragging ? null : (p.snapDurationMs ?? 200));
    };
    swipeProgressListenerRef.current = handler;
    return () => {
      if (swipeProgressListenerRef.current === handler) swipeProgressListenerRef.current = null;
    };
  }, [swipeProgressListenerRef]);

  return (
    <div className="absolute bottom-0 inset-x-0 z-40 pointer-events-none px-4 pb-1 safe-bottom flex justify-center">
      <nav
        ref={navRef}
        className="pointer-events-auto relative t-nav rounded-[26px] px-2.5 py-2 grid grid-cols-5 gap-1.5 w-full max-w-md"
        style={{ border: '1px solid var(--t-border)' }}
      >
        <span
          ref={frameRef}
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 z-0 rounded-2xl t-pill-soft opacity-0"
          style={{ willChange: 'transform' }}
        />
        {STACK_ITEMS.map(([k, Icon, lbl], idx) => {
          const active = activeView === k;
          const animClass =
            active && navAnim.nonce > 0
              ? navAnim.mode === 'tap'
                ? 'nav-tap-stack-ratchet'
                : 'nav-swipe-stack-reticle'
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
              className={`relative z-10 py-2 rounded-2xl flex items-center justify-center transition-opacity ${
                active ? 'opacity-100' : 'opacity-55 hover:opacity-90'
              }`}
              style={active ? { color: 'var(--t-accent-soft-text)' } : undefined}
            >
              <span
                key={active ? `cs-${k}-${navAnim.nonce}` : `cs-${k}`}
                className={`inline-flex items-center justify-center ${animClass}`}
              >
                <Icon className="w-4 h-4" />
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
