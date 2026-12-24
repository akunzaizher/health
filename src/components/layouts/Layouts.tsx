import React, { useEffect, useRef, useState } from 'react';
import {
  Calendar,
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Droplets,
  Footprints,
  Leaf,
  Minus,
  Moon,
  Plus,
  Utensils,
} from 'lucide-react';
import {
  getLastNDates,
  getWeekdayLabel,
  shiftDateStr,
  summarizeFoodLogs,
} from '../../utils/nutrition';
import type { LayoutHomeProps } from './types';
import {
  attachGestureInterruptGuards,
  findTouchById,
  shouldEndPrimaryTouch,
} from '../../utils/touchTracking';
import {
  HomeStatusPill,
  UnifiedSleepControl,
  formatSleepCompactValue,
} from './HomePrimitives';
import { FluidSurface } from '../FluidSurface';

type DateSelectorVariant =
  | 'aura_pill'
  | 'rail_card'
  | 'journal_stamp'
  | 'gauge_badge'
  | 'split_capsule'
  | 'cockpit_bar'
  | 'zen_text';

const MiniDateStrip: React.FC<{
  variant: DateSelectorVariant;
  todayStr: string;
  selectedDate: string;
  onChangeDate: (d: string) => void;
  onOpenDateJump: () => void;
}> = ({ variant, todayStr, selectedDate, onChangeDate, onOpenDateJump }) => {
  const isToday = selectedDate === todayStr;
  const [yNum, mNum, dNum] = selectedDate.split('-').map(Number);
  const pad2 = (n: number) => String(n).padStart(2, '0');
  const weekday = getWeekdayLabel(selectedDate);

  if (variant === 'aura_pill') {
    return (
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onOpenDateJump}
          className="flex items-baseline gap-1.5 text-left active:opacity-70 transition tabular-nums"
        >
          <span className="text-xl font-black tracking-tight leading-none">
            {mNum}/{pad2(dNum)}
          </span>
          <span className="text-xs font-bold opacity-65">
            {isToday ? '今天' : `${yNum}`} · {weekday}
          </span>
          <ChevronDown className="w-3.5 h-3.5 opacity-45 self-center" />
        </button>
        <div className="flex items-center gap-1">
          {!isToday && (
            <button
              type="button"
              onClick={() => onChangeDate(todayStr)}
              className="text-[11px] font-bold px-2.5 py-1 rounded-full t-pill-soft active:scale-95 transition"
            >
              今
            </button>
          )}
          <div className="inline-flex items-center t-card-muted rounded-full p-0.5">
            <button
              type="button"
              onClick={() => onChangeDate(shiftDateStr(selectedDate, -1))}
              className="w-7 h-7 rounded-full flex items-center justify-center opacity-70 hover:opacity-100 active:scale-90 transition"
              aria-label="前一天"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onChangeDate(shiftDateStr(selectedDate, 1))}
              disabled={isToday}
              className="w-7 h-7 rounded-full flex items-center justify-center opacity-70 hover:opacity-100 disabled:opacity-25 active:scale-90 transition"
              aria-label="后一天"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (variant === 'rail_card') {
    return (
      <div className="t-card-muted px-3 py-1.5 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onOpenDateJump}
          className="inline-flex items-center gap-1.5 text-xs font-bold tabular-nums min-w-0 active:opacity-70 transition"
        >
          <Calendar className="w-3.5 h-3.5 opacity-65 shrink-0" />
          <span className="truncate">
            {isToday ? `今日 · ${mNum}月${dNum}日` : `${yNum}/${pad2(mNum)}/${pad2(dNum)}`} · {weekday}
          </span>
          <ChevronDown className="w-3 h-3 opacity-50 shrink-0" />
        </button>
        <div className="flex items-center gap-1 shrink-0">
          {!isToday && (
            <button
              type="button"
              onClick={() => onChangeDate(todayStr)}
              className="text-[10px] font-bold px-2 py-0.5 rounded-lg t-pill-soft"
            >
              今
            </button>
          )}
          <button
            type="button"
            onClick={() => onChangeDate(shiftDateStr(selectedDate, -1))}
            className="w-6 h-6 rounded-lg t-card flex items-center justify-center opacity-75 active:scale-90 transition"
            aria-label="前一天"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onChangeDate(shiftDateStr(selectedDate, 1))}
            disabled={isToday}
            className="w-6 h-6 rounded-lg t-card flex items-center justify-center opacity-75 disabled:opacity-25 active:scale-90 transition"
            aria-label="后一天"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  }

  if (variant === 'journal_stamp') {
    return (
      <div
        className="pb-2 flex items-end justify-between gap-2"
        style={{ borderBottom: '1px solid var(--t-border)' }}
      >
        <button
          type="button"
          onClick={onOpenDateJump}
          className="flex items-center gap-2.5 text-left active:opacity-70 transition"
        >
          <span className="text-2xl font-black leading-none tabular-nums">{pad2(dNum)}</span>
          <div className="leading-tight">
            <div className="text-[11px] font-bold tabular-nums flex items-center gap-1">
              <span>
                {yNum}年{mNum}月
              </span>
              <ChevronDown className="w-3 h-3 opacity-55" />
            </div>
            <div className="text-[10px] opacity-60 mt-0.5">
              {weekday} · {isToday ? '今日节律' : '往日节律'}
            </div>
          </div>
        </button>
        <div className="flex items-center gap-2 text-[11px] font-semibold">
          <button
            type="button"
            onClick={() => onChangeDate(shiftDateStr(selectedDate, -1))}
            className="opacity-65 hover:opacity-100"
          >
            前一日
          </button>
          {!isToday && (
            <button
              type="button"
              onClick={() => onChangeDate(todayStr)}
              className="t-pill-soft px-2 py-0.5 rounded-full"
            >
              今天
            </button>
          )}
          <button
            type="button"
            onClick={() => onChangeDate(shiftDateStr(selectedDate, 1))}
            disabled={isToday}
            className="opacity-65 hover:opacity-100 disabled:opacity-25"
          >
            后一日
          </button>
        </div>
      </div>
    );
  }

  if (variant === 'gauge_badge') {
    return (
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onOpenDateJump}
          className="inline-flex items-center gap-1.5 t-card-muted rounded-full px-3 py-1 text-xs font-bold tabular-nums active:scale-95 transition"
        >
          <Calendar className="w-3.5 h-3.5" style={{ color: 'var(--t-accent)' }} />
          <span>
            {yNum}.{pad2(mNum)}.{pad2(dNum)}
          </span>
          <span className="opacity-60 font-semibold">{isToday ? '今日' : weekday}</span>
        </button>
        <div className="flex items-center gap-1.5">
          {!isToday && (
            <button
              type="button"
              onClick={() => onChangeDate(todayStr)}
              className="text-[10px] font-bold px-2 py-1 rounded-full t-pill-soft"
            >
              回今天
            </button>
          )}
          <button
            type="button"
            onClick={() => onChangeDate(shiftDateStr(selectedDate, -1))}
            className="w-7 h-7 rounded-full t-card-muted flex items-center justify-center active:scale-90 transition"
            aria-label="前一天"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onChangeDate(shiftDateStr(selectedDate, 1))}
            disabled={isToday}
            className="w-7 h-7 rounded-full t-card-muted flex items-center justify-center disabled:opacity-25 active:scale-90 transition"
            aria-label="后一天"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    );
  }

  if (variant === 'split_capsule') {
    return (
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => onChangeDate(shiftDateStr(selectedDate, -1))}
            className="p-1 opacity-60 hover:opacity-100 active:scale-90 transition"
            aria-label="前一天"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onOpenDateJump}
            className="inline-flex items-center gap-1 text-xs font-bold tabular-nums px-2 py-1 rounded-xl active:opacity-70 transition"
          >
            <span>
              {isToday ? '今天' : `${yNum}/${pad2(mNum)}/${pad2(dNum)}`} · {weekday}
            </span>
          </button>
          <button
            type="button"
            onClick={() => onChangeDate(shiftDateStr(selectedDate, 1))}
            disabled={isToday}
            className="p-1 opacity-60 hover:opacity-100 disabled:opacity-20 active:scale-90 transition"
            aria-label="后一天"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>
        {!isToday && (
          <button
            type="button"
            onClick={() => onChangeDate(todayStr)}
            className="text-[11px] font-bold px-2.5 py-0.5 rounded-full t-pill-soft active:scale-95 transition"
          >
            回今天
          </button>
        )}
      </div>
    );
  }

  if (variant === 'cockpit_bar') {
    return (
      <div className="grid grid-cols-[auto_1fr_auto] gap-1.5 items-center">
        <button
          type="button"
          onClick={() => onChangeDate(shiftDateStr(selectedDate, -1))}
          className="w-9 h-9 rounded-2xl t-card flex items-center justify-center active:scale-90 transition"
          aria-label="前一天"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onOpenDateJump}
          className="h-9 rounded-2xl t-card px-3 flex items-center justify-center gap-1.5 text-xs font-bold tabular-nums active:scale-[0.99] transition"
        >
          <span>
            {yNum}/{pad2(mNum)}/{pad2(dNum)} · {weekday}
          </span>
          {isToday && <span className="text-[10px] px-1.5 py-0.5 rounded-full t-pill-soft">今</span>}
        </button>
        <button
          type="button"
          onClick={() => onChangeDate(shiftDateStr(selectedDate, 1))}
          disabled={isToday}
          className="w-9 h-9 rounded-2xl t-card flex items-center justify-center disabled:opacity-25 active:scale-90 transition"
          aria-label="后一天"
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="flex items-center justify-between gap-2 text-xs">
      <button
        type="button"
        onClick={onOpenDateJump}
        className="inline-flex items-center gap-1 font-bold tracking-wide tabular-nums active:opacity-65 transition"
      >
        <span>
          {yNum} 年 {mNum} 月 {dNum} 日 · {weekday}
        </span>
        <ChevronDown className="w-3.5 h-3.5 opacity-50" />
      </button>
      <div className="flex items-center gap-2.5 text-xs opacity-65">
        {!isToday && (
          <button
            type="button"
            onClick={() => onChangeDate(todayStr)}
            className="font-bold underline underline-offset-4 opacity-100"
          >
            回今
          </button>
        )}
        <button
          type="button"
          onClick={() => onChangeDate(shiftDateStr(selectedDate, -1))}
          className="hover:opacity-100 px-1"
          aria-label="前一天"
        >
          ←
        </button>
        <button
          type="button"
          onClick={() => onChangeDate(shiftDateStr(selectedDate, 1))}
          disabled={isToday}
          className="hover:opacity-100 disabled:opacity-25 px-1"
          aria-label="后一天"
        >
          →
        </button>
      </div>
    </div>
  );
};

/* =====================================================================
 * 1 · 层境浮坞 (aura_ring)
 * 景深三叠主卡（热量 / 营养 / 体征 120Hz 左右滑切）+ 唯一睡眠控卡 + 饮水/步数/如厕双翼 + 底部双主操作
 * ===================================================================== */
export const AuraRingLayout: React.FC<LayoutHomeProps> = (p) => {
  const [stackIdx, setStackIdx] = useState<0 | 1 | 2>(0);
  const deckRef = useRef<HTMLDivElement | null>(null);
  const frontCardRef = useRef<HTMLElement | null>(null);
  const backCard1Ref = useRef<HTMLDivElement | null>(null);
  const backCard2Ref = useRef<HTMLDivElement | null>(null);

  const sum = summarizeFoodLogs(p.dayFoods);
  const burned = p.dayExercises.reduce((s, e) => s + e.caloriesBurned, 0);
  const budget = p.targets.calories + burned;
  const rem = budget - sum.calories;
  const calPct = Math.min(100, Math.round((sum.calories / Math.max(1, budget)) * 100));
  const waterPct = Math.min(100, Math.round((p.dayMetric.waterMl / Math.max(1, p.targets.waterMl)) * 100));
  const stepsVal = p.dayMetric.steps ?? 0;

  const stackTabs: Array<{ idx: 0 | 1 | 2; label: string }> = [
    { idx: 0, label: '热量' },
    { idx: 1, label: '营养' },
    { idx: 2, label: '体征' },
  ];

  const cycleStack = () => setStackIdx((prev) => ((prev + 1) % 3) as 0 | 1 | 2);

  useEffect(() => {
    const deck = deckRef.current;
    const front = frontCardRef.current;
    if (!deck || !front) return;

    let mode: 'idle' | 'pending' | 'horizontal' | 'vertical' = 'idle';
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastTs = 0;
    let velocityX = 0;
    let offsetX = 0;
    let rafId: number | null = null;
    let animTimer: number | null = null;
    let suppressClickUntil = 0;

    const cancelTimers = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (animTimer !== null) {
        window.clearTimeout(animTimer);
        animTimer = null;
      }
    };

    const resetDeckVisual = (animate: boolean) => {
      const b1 = backCard1Ref.current;
      const b2 = backCard2Ref.current;
      const tr = animate
        ? 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease-out'
        : 'none';
      front.style.transition = tr;
      front.style.transform = 'translate3d(0, 0, 0) rotate(0deg) scale(1)';
      front.style.opacity = '1';
      if (b1) {
        b1.style.transition = tr;
        b1.style.transform = 'translate3d(0, 0, 0) scale(1)';
        b1.style.opacity = '0.75';
      }
      if (b2) {
        b2.style.transition = tr;
        b2.style.transform = 'translate3d(0, 0, 0) scale(1)';
        b2.style.opacity = '0.45';
      }
      if (animate) {
        animTimer = window.setTimeout(() => {
          animTimer = null;
          front.style.willChange = 'auto';
          front.style.transition = '';
          front.style.transform = '';
          front.style.opacity = '';
          if (b1) {
            b1.style.transition = '';
            b1.style.transform = '';
            b1.style.opacity = '';
          }
          if (b2) {
            b2.style.transition = '';
            b2.style.transform = '';
            b2.style.opacity = '';
          }
        }, 235);
      } else {
        front.style.willChange = 'auto';
      }
    };

    let activeTouchId: number | null = null;

    const onTouchStart = (e: TouchEvent) => {
      if (activeTouchId !== null) return;
      if (e.touches.length !== 1) return;
      cancelTimers();
      const t = e.touches[0];
      activeTouchId = t.identifier;
      startX = t.clientX;
      startY = t.clientY;
      lastX = startX;
      lastTs = performance.now();
      velocityX = 0;
      offsetX = 0;
      mode = 'pending';
    };

    const onTouchMove = (e: TouchEvent) => {
      if (activeTouchId === null || mode === 'idle' || mode === 'vertical') return;
      const t = findTouchById(e.touches, activeTouchId);
      if (!t) {
        if (e.touches.length === 0) finishDrag(true);
        return;
      }
      const curX = t.clientX;
      const curY = t.clientY;
      const dx = curX - startX;
      const dy = curY - startY;

      if (mode === 'pending') {
        if (Math.abs(dy) > 8 && Math.abs(dy) >= Math.abs(dx)) {
          mode = 'vertical';
          return;
        }
        if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy) * 1.15) {
          mode = 'horizontal';
          front.style.willChange = 'transform, opacity';
        } else {
          return;
        }
      }

      if (e.cancelable) e.preventDefault();
      const now = performance.now();
      const dt = Math.max(4, now - lastTs);
      velocityX = velocityX * 0.45 + ((curX - lastX) / dt) * 0.55;
      lastX = curX;
      lastTs = now;
      offsetX = Math.max(-180, Math.min(180, dx));

      if (rafId === null) {
        rafId = requestAnimationFrame(() => {
          rafId = null;
          if (mode !== 'horizontal') return;
          const rot = Math.max(-6.5, Math.min(6.5, offsetX * 0.032));
          const dropY = Math.abs(offsetX) * 0.04;
          const progress = Math.min(1, Math.abs(offsetX) / 140);

          front.style.transition = 'none';
          front.style.transform = `translate3d(${offsetX.toFixed(1)}px, ${dropY.toFixed(1)}px, 0) rotate(${rot.toFixed(2)}deg)`;
          front.style.opacity = (1 - progress * 0.24).toFixed(3);

          const b1 = backCard1Ref.current;
          if (b1) {
            b1.style.transition = 'none';
            b1.style.transform = `translate3d(0, ${(progress * 5).toFixed(1)}px, 0) scale(${(1 + progress * 0.035).toFixed(3)})`;
            b1.style.opacity = (0.75 + progress * 0.22).toFixed(3);
          }
          const b2 = backCard2Ref.current;
          if (b2) {
            b2.style.transition = 'none';
            b2.style.transform = `translate3d(0, ${(progress * 3).toFixed(1)}px, 0) scale(${(1 + progress * 0.025).toFixed(3)})`;
            b2.style.opacity = (0.45 + progress * 0.22).toFixed(3);
          }
        });
      }
    };

    const finishDrag = (cancelled: boolean) => {
      activeTouchId = null;
      if (mode !== 'horizontal') {
        mode = 'idle';
        return;
      }
      mode = 'idle';
      cancelTimers();
      suppressClickUntil = performance.now() + 240;

      const shouldCommit =
        !cancelled &&
        (Math.abs(offsetX) >= 46 || (Math.abs(offsetX) >= 22 && Math.abs(velocityX) >= 0.34));

      if (!shouldCommit) {
        resetDeckVisual(true);
        return;
      }

      const dir = offsetX < 0 ? -1 : 1;
      front.style.transition = 'transform 135ms ease-in, opacity 125ms ease-in';
      front.style.transform = `translate3d(${dir * 136}px, 8px, 0) rotate(${dir * 6}deg)`;
      front.style.opacity = '0';

      animTimer = window.setTimeout(() => {
        setStackIdx((prev) => ((prev + (dir < 0 ? 1 : 2)) % 3) as 0 | 1 | 2);
        front.style.transition = 'none';
        front.style.transform = 'translate3d(0, -6px, 0) scale(0.965)';
        front.style.opacity = '0.72';
        rafId = requestAnimationFrame(() => {
          rafId = null;
          resetDeckVisual(true);
        });
      }, 135);
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (!shouldEndPrimaryTouch(e, activeTouchId)) return;
      finishDrag(false);
    };
    const onTouchCancel = () => finishDrag(true);
    const detachInterrupt = attachGestureInterruptGuards(() => {
      if (activeTouchId !== null || mode === 'horizontal') {
        finishDrag(true);
      }
    });
    const onClickCapture = (e: MouseEvent) => {
      if (performance.now() < suppressClickUntil) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    deck.addEventListener('click', onClickCapture, true);
    deck.addEventListener('touchstart', onTouchStart, { passive: true });
    deck.addEventListener('touchmove', onTouchMove, { passive: false });
    deck.addEventListener('touchend', onTouchEnd, { passive: true });
    deck.addEventListener('touchcancel', onTouchCancel, { passive: true });

    return () => {
      detachInterrupt();
      cancelTimers();
      deck.removeEventListener('click', onClickCapture, true);
      deck.removeEventListener('touchstart', onTouchStart);
      deck.removeEventListener('touchmove', onTouchMove);
      deck.removeEventListener('touchend', onTouchEnd);
      deck.removeEventListener('touchcancel', onTouchCancel);
    };
  }, []);

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <MiniDateStrip
          variant="aura_pill"
          todayStr={p.todayStr}
          selectedDate={p.selectedDate}
          onChangeDate={p.onChangeDate}
          onOpenDateJump={p.onOpenDateJump}
        />
        <HomeStatusPill {...p} />
      </div>

      {/* 景深三叠主卡 */}
      <div ref={deckRef} data-no-page-swipe="true" className="relative pt-3 overflow-visible">
        <div
          ref={backCard2Ref}
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-6 top-0 h-8 rounded-t-[24px] t-card-muted opacity-45"
        />
        <div
          ref={backCard1Ref}
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-3 top-1.5 h-8 rounded-t-[24px] t-card opacity-75"
        />
        <section
          ref={frontCardRef}
          className="relative z-10 overflow-hidden t-card p-4 space-y-3 min-h-[164px] flex flex-col justify-between select-none"
        >
          <FluidSurface
            percent={stackIdx === 0 ? calPct : stackIdx === 1 ? Math.min(100, Math.round(((sum.protein + sum.carbs + sum.fat) / Math.max(1, p.targets.protein + p.targets.carbs + p.targets.fat)) * 100)) : Math.min(100, Math.round((stepsVal / Math.max(1, p.recommendedSteps)) * 100))}
            tone={stackIdx === 0 ? (rem < 0 ? 'danger' : 'accent') : stackIdx === 1 ? 'carbs' : 'protein'}
            intensity="subtle"
          />
          <div className="relative z-10 flex items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1 p-0.5 rounded-full t-card-muted">
              {stackTabs.map((t) => (
                <button
                  key={t.idx}
                  type="button"
                  onClick={() => setStackIdx(t.idx)}
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold transition ${
                    stackIdx === t.idx ? 't-btn-accent' : 'opacity-60 hover:opacity-100'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={cycleStack}
              className="flex items-center gap-1 py-1 px-1.5"
              aria-label="切换卡片"
            >
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className="rounded-full transition-[width,background-color,opacity] duration-200"
                  style={{
                    width: stackIdx === i ? '14px' : '5px',
                    height: '5px',
                    backgroundColor: stackIdx === i ? 'var(--t-accent)' : 'var(--t-text-muted)',
                    opacity: stackIdx === i ? 1 : 0.4,
                  }}
                />
              ))}
            </button>
          </div>

          {stackIdx === 0 && (
            <div className="relative z-10 space-y-2.5 tabular-nums">
              <div className="flex items-end justify-between gap-2">
                <div>
                  <div className="text-[11px] opacity-55">{rem < 0 ? '超出预算' : '今日剩余'}</div>
                  <div className="flex items-baseline gap-1 mt-0.5">
                    <span
                      className="text-[38px] font-black tracking-tight leading-none"
                      style={{ color: rem < 0 ? 'var(--t-danger)' : 'var(--t-text-primary)' }}
                    >
                      {Math.abs(rem)}
                    </span>
                    <span className="text-xs font-bold opacity-55">kcal</span>
                  </div>
                </div>
                <div className="text-right text-[11px] space-y-0.5">
                  <div className="font-bold">摄入 {sum.calories}</div>
                  <div style={{ color: 'var(--t-protein)' }}>消耗 {burned}</div>
                </div>
              </div>
              <div className="h-2 rounded-full t-card-muted overflow-hidden">
                <div
                  className="h-full rounded-full transition-[width] duration-300"
                  style={{
                    width: `${calPct}%`,
                    backgroundColor: rem < 0 ? 'var(--t-danger)' : 'var(--t-accent)',
                  }}
                />
              </div>
              <div className="flex items-center justify-between text-[11px] opacity-65">
                <span>目标 {budget} kcal</span>
                <span>{calPct}%</span>
              </div>
            </div>
          )}

          {stackIdx === 1 && (
            <div className="relative z-10 space-y-2.5 tabular-nums">
              {[
                { k: '蛋白质', v: sum.protein, t: p.targets.protein, c: 'var(--t-protein)' },
                { k: '碳水化合物', v: sum.carbs, t: p.targets.carbs, c: 'var(--t-carbs)' },
                { k: '脂肪', v: sum.fat, t: p.targets.fat, c: 'var(--t-fat)' },
              ].map((m) => {
                const mp = Math.min(100, Math.round((m.v / Math.max(1, m.t)) * 100));
                return (
                  <div key={m.k} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-semibold opacity-75">{m.k}</span>
                      <span>
                        <b style={{ color: m.c }}>{m.v}g</b>
                        <span className="opacity-45 text-[11px]"> / {m.t}g</span>
                      </span>
                    </div>
                    <div className="h-2 rounded-full t-card-muted overflow-hidden">
                      <div
                        className="h-full rounded-full transition-[width] duration-300"
                        style={{ width: `${mp}%`, backgroundColor: m.c }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {stackIdx === 2 && (
            <div className="grid grid-cols-3 gap-2 tabular-nums">
              <button
                type="button"
                onClick={p.onOpenWaterModal}
                className="t-card-muted rounded-2xl p-2.5 text-left space-y-1 active:scale-95 transition"
              >
                <Droplets className="w-4 h-4" style={{ color: 'var(--t-water)' }} />
                <div className="text-sm font-black leading-tight">{p.dayMetric.waterMl}</div>
                <div className="text-[10px] opacity-55">饮水</div>
              </button>
              <button
                type="button"
                onClick={() => p.onOpenSleepModalTab('full')}
                className="t-card-muted rounded-2xl p-2.5 text-left space-y-1 active:scale-95 transition"
              >
                <Moon className="w-4 h-4" style={{ color: 'var(--t-sleep)' }} />
                <div className="text-sm font-black leading-tight">{formatSleepCompactValue(p)}</div>
                <div className="text-[10px] opacity-55">睡眠</div>
              </button>
              <button
                type="button"
                onClick={p.onOpenStepsModal}
                className="t-card-muted rounded-2xl p-2.5 text-left space-y-1 active:scale-95 transition"
              >
                <Footprints className="w-4 h-4" style={{ color: 'var(--t-protein)' }} />
                <div className="text-sm font-black leading-tight truncate">
                  {stepsVal.toLocaleString()}
                </div>
                <div className="text-[10px] opacity-55">步数</div>
              </button>
            </div>
          )}
        </section>
      </div>

      {/* 唯一睡眠控制 */}
      <UnifiedSleepControl {...p} variant="glass" />

      {/* 双翼低对比体征快录 */}
      <div className="grid grid-cols-2 gap-2.5 items-stretch tabular-nums">
        <div className="relative overflow-hidden t-card p-3.5 flex flex-col justify-between gap-2.5">
          <FluidSurface percent={waterPct} tone="water" intensity="medium" />
          <div className="relative z-10 space-y-1.5">
            <div className="flex items-center justify-between gap-1.5">
              <button
                type="button"
                onClick={p.onOpenWaterModal}
                className="inline-flex items-center gap-1 text-[11px] font-bold opacity-75"
              >
                <Droplets className="w-3.5 h-3.5" style={{ color: 'var(--t-water)' }} />
                饮水
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  p.onOpenQuickWaterStep();
                }}
                aria-label="修改快捷饮水量"
                className="px-1.5 py-0.5 rounded-full t-pill-soft text-[10px] font-bold tabular-nums active:scale-95 transition shrink-0"
              >
                ±{p.quickWaterStepMl}ml
              </button>
            </div>
            <button type="button" onClick={p.onOpenWaterModal} className="w-full text-left">
              <div className="text-xl font-black leading-none">
                {p.dayMetric.waterMl}
                <span className="text-[11px] font-semibold opacity-55 ml-1">ml</span>
              </div>
            </button>
          </div>
          <div className="relative z-10 flex gap-1.5">
            <button
              type="button"
              onClick={() => p.onChangeWaterDelta(-p.quickWaterStepMl)}
              disabled={p.dayMetric.waterMl <= 0}
              className="flex-1 h-8 rounded-xl t-card-muted text-xs font-bold disabled:opacity-30 active:scale-95 transition"
            >
              −
            </button>
            <button
              type="button"
              onClick={() => p.onChangeWaterDelta(p.quickWaterStepMl)}
              className="flex-1 h-8 rounded-xl t-btn-accent text-xs font-bold active:scale-95 transition"
            >
              +
            </button>
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={p.onOpenStepsModal}
            className="relative overflow-hidden t-card px-3.5 py-2.5 flex items-center justify-between flex-1 text-left active:scale-[0.98] transition"
          >
            <FluidSurface
              percent={Math.min(100, Math.round((stepsVal / Math.max(1, p.recommendedSteps)) * 100))}
              tone="protein"
              intensity="subtle"
            />
            <div className="relative z-10">
              <div className="text-[10px] opacity-55">步数</div>
              <div className="text-base font-black leading-tight mt-0.5">
                {stepsVal.toLocaleString()}
              </div>
            </div>
            <Footprints className="relative z-10 w-4 h-4 shrink-0" style={{ color: 'var(--t-protein)' }} />
          </button>
          <button
            type="button"
            onClick={p.onOpenToiletModal}
            className="t-card px-3.5 py-2.5 flex items-center justify-between flex-1 text-left active:scale-[0.98] transition"
          >
            <div>
              <div className="text-[10px] opacity-55">如厕</div>
              <div className="text-base font-black leading-tight mt-0.5">
                {p.dayMetric.urinationCount ?? 0}/{p.dayMetric.bowelLogs?.length ?? 0}
              </div>
            </div>
            <Leaf className="w-4 h-4 shrink-0" style={{ color: 'var(--t-carbs)' }} />
          </button>
        </div>
      </div>

      {/* 轻盈单入口（拍照已在底栏中央） */}
      <button
        type="button"
        onClick={() => p.onOpenDietModal('search')}
        className="w-full h-10 rounded-full t-card text-xs font-bold flex items-center justify-center gap-1.5 active:scale-[0.98] transition"
      >
        <Plus className="w-3.5 h-3.5" style={{ color: 'var(--t-accent)' }} />
        记饮食
      </button>
    </div>
  );
};

/* =====================================================================
 * 2 · 暖砂律动 (sand_bento)
 * 紧凑 7 日条 + 均衡流体能量卡 + 6:6 饮水/步数如厕双翼 + 睡眠卡 + 双操作条
 * ===================================================================== */
export const SandBentoLayout: React.FC<LayoutHomeProps> = (p) => {
  const recent7 = getLastNDates(p.todayStr, 7);
  const week = recent7.includes(p.selectedDate) ? recent7 : getLastNDates(p.selectedDate, 7);
  const isToday = p.selectedDate === p.todayStr;
  const sum = summarizeFoodLogs(p.dayFoods);
  const burned = p.dayExercises.reduce((s, e) => s + e.caloriesBurned, 0);
  const budget = p.targets.calories + burned;
  const rem = budget - sum.calories;
  const pct = sum.calories > 0 ? Math.min(100, Math.round((sum.calories / Math.max(1, budget)) * 100)) : 0;
  const waterPct =
    p.dayMetric.waterMl > 0
      ? Math.min(100, Math.round((p.dayMetric.waterMl / Math.max(1, p.targets.waterMl)) * 100))
      : 0;
  const stepsVal = p.dayMetric.steps ?? 0;
  const stepsPct =
    stepsVal > 0 ? Math.min(100, Math.round((stepsVal / Math.max(1, p.recommendedSteps)) * 100)) : 0;

  return (
    <div className="space-y-3 tabular-nums">
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <button
            type="button"
            onClick={p.onOpenDateJump}
            className="text-xs font-extrabold inline-flex items-center gap-1 active:opacity-70 transition"
          >
            <span>
              {Number(p.selectedDate.split('-')[0])}年{Number(p.selectedDate.split('-')[1])}月
            </span>
            <ChevronDown className="w-3.5 h-3.5 opacity-55" />
          </button>
          <div className="flex items-center gap-1.5">
            {!isToday && (
              <button
                type="button"
                onClick={() => p.onChangeDate(p.todayStr)}
                className="text-[10px] font-bold px-2 py-0.5 rounded-full t-pill-soft active:scale-95 transition"
              >
                回今天
              </button>
            )}
            <HomeStatusPill {...p} variant="inline" />
          </div>
        </div>

        <div className="grid grid-cols-7 gap-1">
          {week.map((d) => {
            const active = d === p.selectedDate;
            return (
              <button
                key={d}
                type="button"
                onClick={() => p.onChangeDate(d)}
                className={`py-1 rounded-xl text-center transition active:scale-95 ${
                  active ? 't-btn-accent' : 't-card opacity-75'
                }`}
              >
                <div className="text-[9px] opacity-75 leading-tight">
                  {d === p.todayStr ? '今' : getWeekdayLabel(d).replace('周', '')}
                </div>
                <div className="text-xs font-extrabold leading-tight mt-0.5">
                  {Number(d.split('-')[2])}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 横向均衡流体能量便当 */}
      <button
        type="button"
        onClick={() => p.onNavigateView('diet')}
        className="relative overflow-hidden w-full t-card rounded-[20px] p-3.5 grid grid-cols-12 gap-3 items-center text-left active:scale-[0.985] transition"
      >
        <FluidSurface percent={pct} tone={rem < 0 ? 'danger' : 'accent'} intensity="subtle" />
        <div className="relative z-10 col-span-6 space-y-1.5">
          <div className="text-[10px] font-bold opacity-60">{rem < 0 ? '超出 kcal' : '剩余 kcal'}</div>
          <div
            className="text-[32px] font-black leading-none tracking-tight"
            style={{ color: rem < 0 ? 'var(--t-danger)' : 'var(--t-text-primary)' }}
          >
            {Math.abs(rem)}
          </div>
          <div className="h-1.5 rounded-full t-card-muted overflow-hidden">
            <div
              className="h-full rounded-full transition-[width] duration-300"
              style={{
                width: `${pct}%`,
                backgroundColor: rem < 0 ? 'var(--t-danger)' : 'var(--t-accent)',
              }}
            />
          </div>
          <div className="text-[10px] opacity-65">摄入 {sum.calories} · 消耗 {burned}</div>
        </div>

        <div className="relative z-10 col-span-6 space-y-2 text-[10px]">
          {[
            { k: '蛋白', v: sum.protein, t: p.targets.protein, c: 'var(--t-protein)' },
            { k: '碳水', v: sum.carbs, t: p.targets.carbs, c: 'var(--t-carbs)' },
            { k: '脂肪', v: sum.fat, t: p.targets.fat, c: 'var(--t-fat)' },
          ].map((m) => {
            const mp = m.v > 0 ? Math.min(100, Math.round((m.v / Math.max(1, m.t)) * 100)) : 0;
            return (
              <div key={m.k} className="space-y-0.5">
                <div className="flex justify-between">
                  <span className="opacity-65 font-semibold">{m.k}</span>
                  <b>
                    <span style={{ color: m.c }}>{m.v}</span>
                    <span className="opacity-45 font-normal">/{m.t}g</span>
                  </b>
                </div>
                <div className="h-1 rounded-full t-card-muted overflow-hidden">
                  <div
                    className="h-full rounded-full transition-[width] duration-300"
                    style={{ width: `${mp}%`, backgroundColor: m.c }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </button>

      {/* 6:6 均衡体征便当行 */}
      <div className="grid grid-cols-12 gap-2.5 items-stretch">
        <div className="relative overflow-hidden col-span-6 t-card rounded-[20px] p-3 flex flex-col justify-between gap-2">
          <FluidSurface percent={waterPct} tone="water" intensity="medium" />
          <div className="relative z-10 space-y-1.5">
            <div className="flex items-center justify-between gap-1.5">
              <button
                type="button"
                onClick={p.onOpenWaterModal}
                className="inline-flex items-center gap-1 text-[11px] font-bold opacity-75"
              >
                <Droplets className="w-3.5 h-3.5" style={{ color: 'var(--t-water)' }} />
                饮水
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  p.onOpenQuickWaterStep();
                }}
                aria-label="修改快捷饮水量"
                className="px-1.5 py-0.5 rounded-full t-pill-soft text-[10px] font-bold tabular-nums active:scale-95 transition shrink-0"
              >
                ±{p.quickWaterStepMl}ml
              </button>
            </div>
            <button type="button" onClick={p.onOpenWaterModal} className="w-full text-left">
              <div className="text-xl font-black leading-none">
                {p.dayMetric.waterMl}
                <span className="text-[10px] font-normal opacity-55 ml-1">ml</span>
              </div>
            </button>
          </div>
          <div className="relative z-10 flex gap-1.5">
            <button
              type="button"
              onClick={() => p.onChangeWaterDelta(-p.quickWaterStepMl)}
              disabled={p.dayMetric.waterMl <= 0}
              className="flex-1 h-8 rounded-xl t-card-muted text-xs font-bold disabled:opacity-30 active:scale-95 transition"
              aria-label="减少饮水"
            >
              −
            </button>
            <button
              type="button"
              onClick={() => p.onChangeWaterDelta(p.quickWaterStepMl)}
              className="flex-1 h-8 rounded-xl t-btn-accent text-xs font-bold active:scale-95 transition"
              aria-label="增加饮水"
            >
              +
            </button>
          </div>
        </div>

        <div className="col-span-6 flex flex-col gap-2">
          <button
            type="button"
            onClick={p.onOpenStepsModal}
            className="relative overflow-hidden flex-1 t-card rounded-[18px] px-3 py-2.5 flex items-center justify-between gap-2 text-left active:scale-[0.98] transition"
          >
            <FluidSurface percent={stepsPct} tone="protein" intensity="subtle" />
            <div className="relative z-10 min-w-0">
              <div className="text-[10px] opacity-60">步数 · {stepsPct}%</div>
              <div className="text-base font-black leading-tight mt-0.5 truncate">
                {stepsVal.toLocaleString()}
              </div>
            </div>
            <Footprints className="relative z-10 w-4 h-4 shrink-0" style={{ color: 'var(--t-protein)' }} />
          </button>
          <button
            type="button"
            onClick={p.onOpenToiletModal}
            className="flex-1 t-card rounded-[18px] px-3 py-2.5 flex items-center justify-between gap-2 text-left active:scale-[0.98] transition"
          >
            <div className="min-w-0">
              <div className="text-[10px] opacity-60">如厕</div>
              <div className="text-base font-black leading-tight mt-0.5">
                {p.dayMetric.urinationCount ?? 0}/{p.dayMetric.bowelLogs?.length ?? 0}
              </div>
            </div>
            <Leaf className="w-4 h-4 shrink-0" style={{ color: 'var(--t-carbs)' }} />
          </button>
        </div>
      </div>

      <UnifiedSleepControl {...p} variant="bento" />

      <div className="grid grid-cols-12 gap-2">
        <button
          type="button"
          onClick={() => p.onOpenDietModal('scan')}
          className="col-span-7 h-10 rounded-[18px] t-btn-accent text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition"
        >
          <Camera className="w-3.5 h-3.5" />
          拍照识食
        </button>
        <button
          type="button"
          onClick={() => p.onOpenDietModal('search')}
          className="col-span-5 h-10 rounded-[18px] t-card text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition"
        >
          <Utensils className="w-3.5 h-3.5" style={{ color: 'var(--t-accent)' }} />
          记饮食
        </button>
      </div>
    </div>
  );
};

/* =====================================================================
 * 3 · 云卷长廊 (side_rail)
 * 通透横向流带（顶栏直达全功能，底部完全留白）：宽幅流体热量带 + 三列体征带 + 睡眠带 + 主胶囊操作
 * ===================================================================== */
export const SideRailLayout: React.FC<LayoutHomeProps> = (p) => {
  const sum = summarizeFoodLogs(p.dayFoods);
  const burned = p.dayExercises.reduce((s, e) => s + e.caloriesBurned, 0);
  const budget = p.targets.calories + burned;
  const rem = budget - sum.calories;
  const calPct = Math.min(100, Math.round((sum.calories / Math.max(1, budget)) * 100));
  const waterPct = Math.min(
    100,
    Math.round((p.dayMetric.waterMl / Math.max(1, p.targets.waterMl)) * 100)
  );
  const stepsVal = p.dayMetric.steps ?? 0;
  const stepsPct = Math.min(100, Math.round((stepsVal / Math.max(1, p.recommendedSteps)) * 100));

  return (
    <div className="space-y-5 tabular-nums">
      <div className="space-y-2">
        <MiniDateStrip
          variant="rail_card"
          todayStr={p.todayStr}
          selectedDate={p.selectedDate}
          onChangeDate={p.onChangeDate}
          onOpenDateJump={p.onOpenDateJump}
        />
        <HomeStatusPill {...p} />
      </div>

      {/* 通透全景流体热量画布（无嵌套子盒） */}
      <button
        type="button"
        onClick={() => p.onNavigateView('diet')}
        className="w-full relative overflow-hidden t-card rounded-[22px] p-4 text-left space-y-3 active:scale-[0.99] transition"
      >
        <FluidSurface percent={calPct} tone={rem < 0 ? 'danger' : 'accent'} intensity="subtle" />
        <div className="relative z-10 flex items-start justify-between gap-3">
          <div>
            <div className="text-[11px] font-bold opacity-60">{rem < 0 ? '超出预算' : '今日剩余'} kcal</div>
            <div
              className="text-[38px] font-black tracking-tight leading-none mt-1"
              style={{ color: rem < 0 ? 'var(--t-danger)' : 'var(--t-text-primary)' }}
            >
              {Math.abs(rem)}
            </div>
          </div>
          <div className="text-right text-[11px] opacity-75 space-y-0.5 pt-0.5">
            <div>摄入 <b>{sum.calories}</b></div>
            <div style={{ color: 'var(--t-protein)' }}>消耗 <b>{burned}</b></div>
          </div>
        </div>
        <div className="relative z-10 flex items-center justify-between text-[11px] pt-2.5" style={{ borderTop: '1px solid var(--t-border)' }}>
          <span>蛋白 <b style={{ color: 'var(--t-protein)' }}>{sum.protein}</b>/{p.targets.protein}g</span>
          <span>碳水 <b style={{ color: 'var(--t-carbs)' }}>{sum.carbs}</b>/{p.targets.carbs}g</span>
          <span>脂肪 <b style={{ color: 'var(--t-fat)' }}>{sum.fat}</b>/{p.targets.fat}g</span>
        </div>
      </button>

      {/* 双行轻画廊体征带 */}
      <div className="space-y-3">
        <div className="relative overflow-hidden t-card rounded-[20px] px-4 py-3 flex items-center justify-between gap-2">
          <FluidSurface percent={waterPct} tone="water" intensity="subtle" />
          <button type="button" onClick={p.onOpenWaterModal} className="relative z-10 text-left min-w-0">
            <div className="text-[11px] font-bold opacity-70 inline-flex items-center gap-1.5">
              <Droplets className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--t-water)' }} />
              <span className="truncate">
                {p.dayMetric.waterMl} / {p.targets.waterMl} ml
              </span>
            </div>
          </button>
          <div className="relative z-10 flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                p.onOpenQuickWaterStep();
              }}
              aria-label="修改快捷饮水量"
              className="px-1.5 py-0.5 rounded-full t-pill-soft text-[10px] font-bold tabular-nums active:scale-95 transition shrink-0"
            >
              ±{p.quickWaterStepMl}
            </button>
            <button
              type="button"
              onClick={() => p.onChangeWaterDelta(-p.quickWaterStepMl)}
              disabled={p.dayMetric.waterMl <= 0}
              className="w-8 h-8 rounded-full t-card-muted text-xs font-bold disabled:opacity-30 active:scale-95 transition"
              aria-label="减少饮水"
            >
              −
            </button>
            <button
              type="button"
              onClick={() => p.onChangeWaterDelta(p.quickWaterStepMl)}
              className="h-8 px-3 rounded-full t-btn-accent text-xs font-bold active:scale-95 transition"
            >
              +{p.quickWaterStepMl}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            onClick={p.onOpenStepsModal}
            className="relative overflow-hidden t-card rounded-[20px] p-3.5 flex items-center justify-between text-left active:scale-[0.98] transition"
          >
            <FluidSurface percent={stepsPct} tone="protein" intensity="subtle" />
            <div className="relative z-10 min-w-0">
              <div className="text-[10px] opacity-60">步数 · {stepsPct}%</div>
              <div className="text-lg font-black leading-tight mt-0.5 truncate">{stepsVal.toLocaleString()}</div>
            </div>
            <Footprints className="relative z-10 w-4 h-4 shrink-0" style={{ color: 'var(--t-protein)' }} />
          </button>

          <button
            type="button"
            onClick={p.onOpenToiletModal}
            className="t-card rounded-[20px] p-3.5 flex items-center justify-between text-left active:scale-[0.98] transition"
          >
            <div>
              <div className="text-[10px] opacity-60">如厕节律</div>
              <div className="text-lg font-black leading-tight mt-0.5">
                {p.dayMetric.urinationCount ?? 0} / {p.dayMetric.bowelLogs?.length ?? 0}
              </div>
            </div>
            <Leaf className="w-4 h-4 shrink-0" style={{ color: 'var(--t-carbs)' }} />
          </button>
        </div>
      </div>

      <UnifiedSleepControl {...p} variant="compact" />

      <button
        type="button"
        onClick={() => p.onOpenDietModal('search')}
        className="w-full h-10 rounded-full t-pill-soft text-xs font-bold flex items-center justify-center gap-1.5 active:scale-[0.98] transition"
      >
        <Plus className="w-3.5 h-3.5" />
        记饮食
      </button>
    </div>
  );
};

/* =====================================================================
 * 4 · 简报视窗 (top_deck)
 * 紧凑结构化简报卡（顶墨线点缀）+ 三列等宽体征条 + 睡眠卡 + 双操作条
 * ===================================================================== */
export const TopDeckLayout: React.FC<LayoutHomeProps> = (p) => {
  const sum = summarizeFoodLogs(p.dayFoods);
  const burned = p.dayExercises.reduce((s, e) => s + e.caloriesBurned, 0);
  const budget = p.targets.calories + burned;
  const rem = budget - sum.calories;
  const calPct = sum.calories > 0 ? Math.min(100, Math.round((sum.calories / Math.max(1, budget)) * 100)) : 0;
  const waterPct =
    p.dayMetric.waterMl > 0
      ? Math.min(100, Math.round((p.dayMetric.waterMl / Math.max(1, p.targets.waterMl)) * 100))
      : 0;
  const stepsVal = p.dayMetric.steps ?? 0;
  const stepsPct =
    stepsVal > 0 ? Math.min(100, Math.round((stepsVal / Math.max(1, p.recommendedSteps)) * 100)) : 0;

  return (
    <div className="space-y-3 tabular-nums">
      <div className="flex items-center justify-between gap-2 px-0.5">
        <div className="min-w-0">
          <MiniDateStrip
            variant="zen_text"
            todayStr={p.todayStr}
            selectedDate={p.selectedDate}
            onChangeDate={p.onChangeDate}
            onOpenDateJump={p.onOpenDateJump}
          />
        </div>
        <HomeStatusPill {...p} variant="inline" />
      </div>

      {/* 结构化能量简报卡 */}
      <section
        className="relative overflow-hidden t-card rounded-[18px] p-3.5 space-y-3"
        style={{ borderTop: '2px solid var(--t-text-primary)' }}
      >
        <FluidSurface percent={calPct} tone={rem < 0 ? 'danger' : 'accent'} intensity="subtle" />
        <div className="relative z-10 grid grid-cols-[1fr_auto] gap-3 items-center">
          <button
            type="button"
            onClick={() => p.onOpenDietModal('search')}
            className="text-left space-y-1.5 active:opacity-75 transition"
          >
            <div className="text-[10px] font-bold opacity-55">
              {rem < 0 ? '超出预算' : '今日剩余'}
            </div>
            <div className="flex items-baseline gap-1">
              <span
                className="text-[32px] font-black tracking-tight leading-none"
                style={{ color: rem < 0 ? 'var(--t-danger)' : 'var(--t-text-primary)' }}
              >
                {Math.abs(rem)}
              </span>
              <span className="text-[11px] font-bold opacity-50">kcal</span>
            </div>
            <div className="h-1.5 rounded-full t-card-muted overflow-hidden max-w-[160px]">
              <div
                className="h-full rounded-full transition-[width] duration-300"
                style={{
                  width: `${calPct}%`,
                  backgroundColor: rem < 0 ? 'var(--t-danger)' : 'var(--t-accent)',
                }}
              />
            </div>
          </button>

          <div
            className="pl-3 space-y-1 text-[11px] min-w-[92px]"
            style={{ borderLeft: '1px solid var(--t-border)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="opacity-55">摄入</span>
              <b>{sum.calories}</b>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="opacity-55">消耗</span>
              <b style={{ color: 'var(--t-protein)' }}>{burned}</b>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="opacity-55">预算</span>
              <span className="opacity-80">{budget}</span>
            </div>
          </div>
        </div>

        <div
          className="relative z-10 pt-2.5 grid grid-cols-3 gap-2.5 text-[10px]"
          style={{ borderTop: '1px solid var(--t-border)' }}
        >
          {[
            { k: '蛋白', v: sum.protein, t: p.targets.protein, c: 'var(--t-protein)' },
            { k: '碳水', v: sum.carbs, t: p.targets.carbs, c: 'var(--t-carbs)' },
            { k: '脂肪', v: sum.fat, t: p.targets.fat, c: 'var(--t-fat)' },
          ].map((m) => {
            const mp = m.v > 0 ? Math.min(100, Math.round((m.v / Math.max(1, m.t)) * 100)) : 0;
            return (
              <div key={m.k} className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="opacity-55">{m.k}</span>
                  <b style={{ color: m.c }}>{m.v}g</b>
                </div>
                <div className="h-1 rounded-full t-card-muted overflow-hidden">
                  <div
                    className="h-full rounded-full transition-[width] duration-300"
                    style={{ width: `${mp}%`, backgroundColor: m.c }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 三列等宽体征简报条 */}
      <section className="grid grid-cols-3 gap-2">
        <div className="relative overflow-hidden t-card rounded-[16px] p-2.5 flex flex-col justify-between gap-2">
          <FluidSurface percent={waterPct} tone="water" intensity="subtle" />
          <div className="relative z-10 flex items-start justify-between gap-1">
            <button type="button" onClick={p.onOpenWaterModal} className="text-left min-w-0">
              <div className="text-[10px] opacity-60">饮水</div>
              <div className="text-sm font-black mt-0.5 leading-tight" style={{ color: 'var(--t-water)' }}>
                {p.dayMetric.waterMl}
                <span className="text-[9px] font-normal opacity-60 ml-0.5">ml</span>
              </div>
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                p.onOpenQuickWaterStep();
              }}
              aria-label="修改快捷饮水量"
              className="px-1 py-0.5 rounded-full t-pill-soft text-[9px] font-bold tabular-nums active:scale-95 transition shrink-0"
            >
              ±{p.quickWaterStepMl}
            </button>
          </div>
          <div className="relative z-10 flex gap-1">
            <button
              type="button"
              onClick={() => p.onChangeWaterDelta(-p.quickWaterStepMl)}
              disabled={p.dayMetric.waterMl <= 0}
              className="flex-1 h-6 rounded-lg t-card-muted text-[11px] font-bold disabled:opacity-30 active:scale-95 transition"
              aria-label="减少饮水"
            >
              −
            </button>
            <button
              type="button"
              onClick={() => p.onChangeWaterDelta(p.quickWaterStepMl)}
              className="flex-1 h-6 rounded-lg t-btn-accent text-[11px] font-bold active:scale-95 transition"
              aria-label="增加饮水"
            >
              +
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={p.onOpenStepsModal}
          className="relative overflow-hidden t-card rounded-[16px] p-2.5 text-left flex flex-col justify-between active:scale-[0.98] transition"
        >
          <FluidSurface percent={stepsPct} tone="protein" intensity="subtle" />
          <div className="relative z-10 flex items-center justify-between text-[10px]">
            <span className="opacity-60">步数</span>
            <span className="font-bold" style={{ color: 'var(--t-protein)' }}>{stepsPct}%</span>
          </div>
          <div className="relative z-10">
            <div className="text-sm font-black leading-tight" style={{ color: 'var(--t-protein)' }}>
              {stepsVal.toLocaleString()}
            </div>
            <div className="text-[9px] opacity-50 mt-0.5 truncate">/ {p.recommendedSteps.toLocaleString()}</div>
          </div>
        </button>

        <button
          type="button"
          onClick={p.onOpenToiletModal}
          className="t-card rounded-[16px] p-2.5 text-left flex flex-col justify-between active:scale-[0.98] transition"
        >
          <div className="text-[10px] opacity-60">如厕</div>
          <div>
            <div className="text-sm font-black leading-tight" style={{ color: 'var(--t-carbs)' }}>
              {p.dayMetric.urinationCount ?? 0}/{p.dayMetric.bowelLogs?.length ?? 0}
            </div>
            <div className="text-[9px] opacity-50 mt-0.5">宵夜 {p.lateNightAdvice.usedNights}/{p.lateNightAdvice.recommendedMaxNights}</div>
          </div>
        </button>
      </section>

      <UnifiedSleepControl {...p} variant="editorial" />

      <div className="grid grid-cols-12 gap-2">
        <button
          type="button"
          onClick={() => p.onOpenDietModal('scan')}
          className="col-span-7 h-10 rounded-[16px] t-btn-accent text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition"
        >
          <Camera className="w-3.5 h-3.5" />
          拍照识食
        </button>
        <button
          type="button"
          onClick={() => p.onOpenDietModal('search')}
          className="col-span-5 h-10 rounded-[16px] t-card text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition"
        >
          <Utensils className="w-3.5 h-3.5" style={{ color: 'var(--t-accent)' }} />
          记饮食
        </button>
      </div>
    </div>
  );
};

/* =====================================================================
 * 5 · 脉动时序 (mocha_ledger)
 * 日签眉标 + 三色宏量供能堆叠枢纽 + 纵轴脉络（睡眠控卡 / 三体征胶囊 / 快捷录入）
 * ===================================================================== */
export const MochaLedgerLayout: React.FC<LayoutHomeProps> = (p) => {
  const sum = summarizeFoodLogs(p.dayFoods);
  const burned = p.dayExercises.reduce((s, e) => s + e.caloriesBurned, 0);
  const budget = p.targets.calories + burned;
  const rem = budget - sum.calories;

  const macroKcalP = sum.protein * 4;
  const macroKcalC = sum.carbs * 4;
  const macroKcalF = sum.fat * 9;
  const macroTotalKcal = Math.max(1, macroKcalP + macroKcalC + macroKcalF);
  const hasIntake = sum.calories > 0;
  const pctP = hasIntake ? Math.round((macroKcalP / macroTotalKcal) * 100) : 0;
  const pctC = hasIntake ? Math.round((macroKcalC / macroTotalKcal) * 100) : 0;
  const pctF = hasIntake ? Math.max(0, 100 - pctP - pctC) : 0;

  const waterPct = Math.min(
    100,
    Math.round((p.dayMetric.waterMl / Math.max(1, p.targets.waterMl)) * 100)
  );
  const stepsVal = p.dayMetric.steps ?? 0;
  const stepsPct = Math.min(100, Math.round((stepsVal / Math.max(1, p.recommendedSteps)) * 100));

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <MiniDateStrip
          variant="journal_stamp"
          todayStr={p.todayStr}
          selectedDate={p.selectedDate}
          onChangeDate={p.onChangeDate}
          onOpenDateJump={p.onOpenDateJump}
        />
        <HomeStatusPill {...p} />
      </div>

      {/* 三色宏量供能枢纽 */}
      <section className="relative overflow-hidden t-card rounded-[22px] p-4 space-y-3 tabular-nums">
        <FluidSurface
          percent={Math.min(100, Math.round((sum.calories / Math.max(1, budget)) * 100))}
          tone={rem < 0 ? 'danger' : 'accent'}
          intensity="subtle"
        />
        <div className="relative z-10 flex items-start justify-between gap-2">
          <div>
            <div className="text-[11px] opacity-55">{rem < 0 ? '超出预算' : '今日剩余'}</div>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span
                className="text-[36px] font-black tracking-tight leading-none"
                style={{ color: rem < 0 ? 'var(--t-danger)' : 'var(--t-text-primary)' }}
              >
                {Math.abs(rem)}
              </span>
              <span className="text-xs font-bold opacity-50">kcal</span>
            </div>
          </div>
          <div className="text-right text-[11px] space-y-0.5 opacity-75">
            <div>摄入 <b>{sum.calories}</b></div>
            <div style={{ color: 'var(--t-protein)' }}>消耗 <b>{burned}</b></div>
          </div>
        </div>

        <div className="relative z-10 h-2 rounded-full t-card-muted overflow-hidden flex gap-0.5 p-0.5">
          {hasIntake ? (
            <>
              <div
                className="h-full rounded-l-full transition-[width] duration-300"
                style={{ width: `${pctP}%`, backgroundColor: 'var(--t-protein)' }}
              />
              <div
                className="h-full transition-[width] duration-300"
                style={{ width: `${pctC}%`, backgroundColor: 'var(--t-carbs)' }}
              />
              <div
                className="h-full rounded-r-full transition-[width] duration-300"
                style={{ width: `${pctF}%`, backgroundColor: 'var(--t-fat)' }}
              />
            </>
          ) : (
            <div
              className="h-full w-full rounded-full opacity-20"
              style={{ backgroundColor: 'var(--t-text-muted)' }}
            />
          )}
        </div>

        <div className="relative z-10 grid grid-cols-3 gap-2 text-[11px]">
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: 'var(--t-protein)' }} />
            <span className="opacity-60">蛋白</span>
            <b className="ml-auto">{sum.protein}g</b>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: 'var(--t-carbs)' }} />
            <span className="opacity-60">碳水</span>
            <b className="ml-auto">{sum.carbs}g</b>
          </div>
          <div className="flex items-center gap-1.5">
            <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: 'var(--t-fat)' }} />
            <span className="opacity-60">脂肪</span>
            <b className="ml-auto">{sum.fat}g</b>
          </div>
        </div>
      </section>

      {/* 纵向脉动节点区 */}
      <section className="relative pl-5 space-y-3.5">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-[7px] top-3 bottom-3 w-px"
          style={{ backgroundColor: 'var(--t-border)' }}
        />

        <div className="relative">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -left-[17px] top-4 w-2.5 h-2.5 rounded-full"
            style={{ backgroundColor: 'var(--t-sleep)' }}
          />
          <UnifiedSleepControl {...p} variant="glass" />
        </div>

        <div className="relative space-y-2.5 tabular-nums">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -left-[17px] top-4 w-2.5 h-2.5 rounded-full"
            style={{ backgroundColor: 'var(--t-water)' }}
          />
          <div className="relative overflow-hidden t-card rounded-[20px] px-3.5 py-2.5 flex items-center justify-between gap-2">
            <FluidSurface percent={waterPct} tone="water" intensity="subtle" />
            <button type="button" onClick={p.onOpenWaterModal} className="relative z-10 text-left inline-flex items-center gap-1.5 text-xs font-bold min-w-0">
              <Droplets className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--t-water)' }} />
              <span className="truncate">{p.dayMetric.waterMl} / {p.targets.waterMl} ml</span>
            </button>
            <div className="relative z-10 flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  p.onOpenQuickWaterStep();
                }}
                aria-label="修改快捷饮水量"
                className="px-1.5 py-0.5 rounded-full t-pill-soft text-[10px] font-bold tabular-nums active:scale-95 transition shrink-0"
              >
                ±{p.quickWaterStepMl}
              </button>
              <button
                type="button"
                onClick={() => p.onChangeWaterDelta(-p.quickWaterStepMl)}
                disabled={p.dayMetric.waterMl <= 0}
                className="w-7 h-7 rounded-full t-card-muted text-xs font-bold disabled:opacity-30 active:scale-95 transition"
              >
                −
              </button>
              <button
                type="button"
                onClick={() => p.onChangeWaterDelta(p.quickWaterStepMl)}
                className="h-7 px-2.5 rounded-full t-pill-soft text-[11px] font-bold active:scale-95 transition"
              >
                +{p.quickWaterStepMl}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={p.onOpenStepsModal}
              className="relative overflow-hidden t-card rounded-[18px] px-3.5 py-2.5 flex items-center justify-between text-left active:scale-95 transition"
            >
              <FluidSurface percent={stepsPct} tone="protein" intensity="subtle" />
              <div className="relative z-10">
                <div className="text-[10px] opacity-60">步数</div>
                <div className="text-sm font-black truncate">{stepsVal.toLocaleString()}</div>
              </div>
              <Footprints className="relative z-10 w-3.5 h-3.5 shrink-0" style={{ color: 'var(--t-protein)' }} />
            </button>
            <button
              type="button"
              onClick={p.onOpenToiletModal}
              className="t-card rounded-[18px] px-3.5 py-2.5 flex items-center justify-between text-left active:scale-95 transition"
            >
              <div>
                <div className="text-[10px] opacity-60">如厕</div>
                <div className="text-sm font-black">
                  {p.dayMetric.urinationCount ?? 0}/{p.dayMetric.bowelLogs?.length ?? 0}
                </div>
              </div>
              <Leaf className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--t-carbs)' }} />
            </button>
          </div>
        </div>

        <div className="relative">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -left-[17px] top-3.5 w-2.5 h-2.5 rounded-full"
            style={{ backgroundColor: 'var(--t-accent)' }}
          />
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => p.onOpenDietModal('scan')}
              className="h-10 rounded-2xl t-btn-accent text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition"
            >
              <Camera className="w-3.5 h-3.5" />
              拍照识食
            </button>
            <button
              type="button"
              onClick={() => p.onOpenDietModal('search')}
              className="h-10 rounded-2xl t-card text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition"
            >
              <Plus className="w-3.5 h-3.5" />
              记饮食
            </button>
          </div>
        </div>
      </section>
    </div>
  );
};

/* =====================================================================
 * 6 · 晶格浮舱 (carbon_focus)
 * 建筑感分舱主览（左大余量 + 右竖向能量柱）+ 三列进度舱 + 非对称 7:5 流体双翼 + 双行动按钮
 * ===================================================================== */
export const CarbonFocusLayout: React.FC<LayoutHomeProps> = (p) => {
  const sum = summarizeFoodLogs(p.dayFoods);
  const burned = p.dayExercises.reduce((s, e) => s + e.caloriesBurned, 0);
  const budget = p.targets.calories + burned;
  const rem = budget - sum.calories;
  const calPct = Math.min(100, Math.round((sum.calories / Math.max(1, budget)) * 100));
  const waterPct = Math.min(
    100,
    Math.round((p.dayMetric.waterMl / Math.max(1, p.targets.waterMl)) * 100)
  );
  const stepsVal = p.dayMetric.steps ?? 0;
  const stepsPct = Math.min(100, Math.round((stepsVal / Math.max(1, p.recommendedSteps)) * 100));
  const accentColor = rem < 0 ? 'var(--t-danger)' : 'var(--t-accent)';

  return (
    <div className="space-y-4 tabular-nums">
      <div className="space-y-2">
        <MiniDateStrip
          variant="gauge_badge"
          todayStr={p.todayStr}
          selectedDate={p.selectedDate}
          onChangeDate={p.onChangeDate}
          onOpenDateJump={p.onOpenDateJump}
        />
        <HomeStatusPill {...p} />
      </div>

      {/* 分舱能量主览 */}
      <button
        type="button"
        onClick={() => p.onNavigateView('diet')}
        className="relative overflow-hidden w-full t-card rounded-[22px] p-4 grid grid-cols-12 gap-3 items-center text-left active:scale-[0.99] transition"
      >
        <FluidSurface percent={calPct} tone={rem < 0 ? 'danger' : 'accent'} intensity="subtle" />
        <div className="relative z-10 col-span-7 min-w-0 space-y-1.5">
          <div className="text-[11px] font-bold opacity-65">
            {rem < 0 ? '超出 kcal' : '剩余 kcal'}
          </div>
          <div
            className="text-[36px] font-black tracking-tight leading-none"
            style={{ color: rem < 0 ? 'var(--t-danger)' : 'var(--t-text-primary)' }}
          >
            {Math.abs(rem)}
          </div>
          <div className="flex items-center gap-2 text-[11px] opacity-75">
            <span>摄入 <b>{sum.calories}</b></span>
            <span>·</span>
            <span style={{ color: 'var(--t-protein)' }}>消耗 <b>{burned}</b></span>
          </div>
        </div>
        <div className="relative z-10 col-span-5 t-card-muted rounded-[16px] p-2.5 flex items-center justify-between gap-2">
          <div
            className="w-2.5 h-[68px] rounded-full overflow-hidden flex items-end shrink-0"
            style={{ backgroundColor: 'color-mix(in srgb, var(--t-border) 70%, transparent)' }}
          >
            <div
              className="w-full rounded-full transition-[height] duration-300"
              style={{ height: `${Math.max(6, calPct)}%`, backgroundColor: accentColor }}
            />
          </div>
          <div className="flex-1 min-w-0 space-y-1 text-right">
            <div className="text-xl font-black leading-none" style={{ color: accentColor }}>
              {calPct}%
            </div>
            <div className="text-[10px] opacity-55">预算</div>
            <div className="text-xs font-bold leading-none">{budget}</div>
          </div>
        </div>
      </button>

      {/* 轻盈三列宏量微轨 */}
      <div className="grid grid-cols-3 gap-2">
        {[
          { k: '蛋白', v: sum.protein, t: p.targets.protein, c: 'var(--t-protein)' },
          { k: '碳水', v: sum.carbs, t: p.targets.carbs, c: 'var(--t-carbs)' },
          { k: '脂肪', v: sum.fat, t: p.targets.fat, c: 'var(--t-fat)' },
        ].map((m) => {
          const mp = Math.min(100, Math.round((m.v / Math.max(1, m.t)) * 100));
          return (
            <button
              key={m.k}
              type="button"
              onClick={() => p.onNavigateView('diet')}
              className="t-card-muted rounded-2xl px-2.5 py-2 text-left space-y-1.5 active:scale-95 transition"
            >
              <div className="text-[10px] opacity-60 font-bold">{m.k}</div>
              <div className="text-xs font-black leading-none" style={{ color: m.c }}>
                {m.v}
                <span className="text-[9px] font-normal opacity-55">/{m.t}g</span>
              </div>
              <div className="h-1 rounded-full overflow-hidden" style={{ backgroundColor: 'color-mix(in srgb, var(--t-border) 60%, transparent)' }}>
                <div
                  className="h-full rounded-full transition-[width] duration-300"
                  style={{ width: `${mp}%`, backgroundColor: m.c }}
                />
              </div>
            </button>
          );
        })}
      </div>

      <UnifiedSleepControl {...p} variant="glass" />

      {/* 非对称 7:5 流体双翼 */}
      <div className="grid grid-cols-12 gap-2.5 items-stretch">
        <div className="col-span-7 relative overflow-hidden t-card rounded-[20px] p-3.5 flex flex-col justify-between gap-2.5">
          <FluidSurface percent={waterPct} tone="water" intensity="medium" />
          <div className="relative z-10 space-y-1.5">
            <div className="flex items-center justify-between gap-1.5">
              <button
                type="button"
                onClick={p.onOpenWaterModal}
                className="inline-flex items-center gap-1 text-[10px] font-bold opacity-75"
              >
                <Droplets className="w-3.5 h-3.5" style={{ color: 'var(--t-water)' }} /> 饮水
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  p.onOpenQuickWaterStep();
                }}
                aria-label="修改快捷饮水量"
                className="px-1.5 py-0.5 rounded-full t-pill-soft text-[10px] font-bold tabular-nums active:scale-95 transition shrink-0"
              >
                ±{p.quickWaterStepMl}ml
              </button>
            </div>
            <button type="button" onClick={p.onOpenWaterModal} className="w-full text-left">
              <div className="text-xl font-black leading-none">
                {p.dayMetric.waterMl}
                <span className="text-[11px] font-normal opacity-55 ml-0.5">ml</span>
              </div>
            </button>
          </div>
          <div className="relative z-10 flex gap-1.5">
            <button
              type="button"
              onClick={() => p.onChangeWaterDelta(-p.quickWaterStepMl)}
              disabled={p.dayMetric.waterMl <= 0}
              className="w-9 h-8 rounded-xl t-card-muted text-xs font-bold disabled:opacity-30 active:scale-95 transition"
            >
              −
            </button>
            <button
              type="button"
              onClick={() => p.onChangeWaterDelta(p.quickWaterStepMl)}
              className="flex-1 h-8 rounded-xl t-btn-accent text-xs font-bold active:scale-95 transition"
            >
              +{p.quickWaterStepMl}
            </button>
          </div>
        </div>

        <div className="col-span-5 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={p.onOpenStepsModal}
            className="relative overflow-hidden t-card rounded-[18px] p-3 flex-1 flex flex-col justify-between text-left active:scale-[0.98] transition"
          >
            <FluidSurface percent={stepsPct} tone="protein" intensity="subtle" />
            <div className="relative z-10 text-[10px] font-bold opacity-70 flex items-center justify-between gap-1">
              <span className="inline-flex items-center gap-1">
                <Footprints className="w-3.5 h-3.5" style={{ color: 'var(--t-protein)' }} /> 步数
              </span>
              <span style={{ color: 'var(--t-protein)' }}>{stepsPct}%</span>
            </div>
            <div className="relative z-10 text-base font-black leading-none">{stepsVal.toLocaleString()}</div>
          </button>

          <button
            type="button"
            onClick={p.onOpenToiletModal}
            className="t-card rounded-[16px] px-3 py-2.5 flex items-center justify-between text-xs font-bold active:scale-95 transition"
          >
            <span className="inline-flex items-center gap-1 opacity-75">
              <Leaf className="w-3.5 h-3.5" style={{ color: 'var(--t-carbs)' }} /> 如厕
            </span>
            <span>
              {p.dayMetric.urinationCount ?? 0}/{p.dayMetric.bowelLogs?.length ?? 0}
            </span>
          </button>
        </div>
      </div>

      {/* 双行动按钮行 */}
      <div className="grid grid-cols-12 gap-2.5">
        <button
          type="button"
          onClick={() => p.onOpenDietModal('scan')}
          className="col-span-7 h-10 rounded-2xl t-btn-accent text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition"
        >
          <Camera className="w-3.5 h-3.5" />
          拍照识食
        </button>
        <button
          type="button"
          onClick={() => p.onOpenDietModal('search')}
          className="col-span-5 h-10 rounded-2xl t-card text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition"
        >
          <Plus className="w-3.5 h-3.5" />
          记饮食
        </button>
      </div>
    </div>
  );
};

/* =====================================================================
 * 7 · 灵动双栏 (horizon_split)
 * 左 5 竖向液态能量柱 + 右 7 三层叠控 + 唯一睡眠控卡
 * ===================================================================== */
export const HorizonSplitLayout: React.FC<LayoutHomeProps> = (p) => {
  const sum = summarizeFoodLogs(p.dayFoods);
  const burned = p.dayExercises.reduce((s, e) => s + e.caloriesBurned, 0);
  const budget = p.targets.calories + burned;
  const rem = budget - sum.calories;
  const fillPct = Math.min(100, Math.round((sum.calories / Math.max(1, budget)) * 100));
  const waterPct = Math.min(
    100,
    Math.round((p.dayMetric.waterMl / Math.max(1, p.targets.waterMl)) * 100)
  );

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <MiniDateStrip
          variant="split_capsule"
          todayStr={p.todayStr}
          selectedDate={p.selectedDate}
          onChangeDate={p.onChangeDate}
          onOpenDateJump={p.onOpenDateJump}
        />
        <HomeStatusPill {...p} />
      </div>

      <div className="grid grid-cols-12 gap-2.5 items-stretch min-h-[248px]">
        <button
          type="button"
          onClick={() => p.onOpenDietModal('search')}
          className="col-span-5 t-card relative overflow-hidden p-3.5 flex flex-col justify-between text-left active:scale-[0.98] transition"
        >
          <FluidSurface percent={fillPct} tone={rem < 0 ? 'danger' : 'accent'} intensity="vivid" />
          <div className="relative z-10 flex items-center justify-between text-[10px] font-bold opacity-65">
            <span>{rem < 0 ? '超出' : '剩余'}</span>
            <span className="tabular-nums">{fillPct}%</span>
          </div>
          <div className="relative z-10 tabular-nums my-auto">
            <div
              className="text-[34px] font-black tracking-tight leading-none"
              style={{ color: rem < 0 ? 'var(--t-danger)' : 'var(--t-text-primary)' }}
            >
              {Math.abs(rem)}
            </div>
            <div className="text-[10px] opacity-55 mt-1">kcal</div>
          </div>
          <div className="relative z-10 space-y-0.5 text-[10px] tabular-nums opacity-75">
            <div>摄入 <b>{sum.calories}</b></div>
            <div style={{ color: 'var(--t-protein)' }}>消耗 <b>{burned}</b></div>
          </div>
        </button>

        <div className="col-span-7 flex flex-col gap-2.5">
          <div className="t-card p-3 space-y-2 tabular-nums">
            {[
              { k: '蛋白', v: sum.protein, t: p.targets.protein, c: 'var(--t-protein)' },
              { k: '碳水', v: sum.carbs, t: p.targets.carbs, c: 'var(--t-carbs)' },
              { k: '脂肪', v: sum.fat, t: p.targets.fat, c: 'var(--t-fat)' },
            ].map((m) => {
              const mp = Math.min(100, Math.round((m.v / Math.max(1, m.t)) * 100));
              return (
                <div key={m.k} className="space-y-1">
                  <div className="flex justify-between text-[10px]">
                    <span className="opacity-65">{m.k}</span>
                    <span className="font-bold">
                      {m.v}
                      <span className="opacity-45 font-normal">/{m.t}g</span>
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full t-card-muted overflow-hidden">
                    <div
                      className="h-full rounded-full transition-[width] duration-300"
                      style={{ width: `${mp}%`, backgroundColor: m.c }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="relative overflow-hidden t-card px-3 py-2.5 flex items-center justify-between gap-1.5">
            <FluidSurface percent={waterPct} tone="water" intensity="subtle" />
            <button type="button" onClick={p.onOpenWaterModal} className="relative z-10 text-left tabular-nums min-w-0">
              <div className="text-[10px] opacity-60 flex items-center gap-1 font-bold">
                <Droplets className="w-3 h-3" style={{ color: 'var(--t-water)' }} />
                饮水
              </div>
              <div className="text-sm font-black truncate">{p.dayMetric.waterMl}ml</div>
            </button>
            <div className="relative z-10 flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  p.onOpenQuickWaterStep();
                }}
                aria-label="修改快捷饮水量"
                className="px-1.5 py-0.5 rounded-full t-pill-soft text-[9px] font-bold tabular-nums active:scale-95 transition shrink-0"
              >
                ±{p.quickWaterStepMl}
              </button>
              <button
                type="button"
                onClick={() => p.onChangeWaterDelta(-p.quickWaterStepMl)}
                disabled={p.dayMetric.waterMl <= 0}
                className="w-7 h-7 rounded-xl t-card-muted flex items-center justify-center disabled:opacity-30 active:scale-90 transition"
              >
                <Minus className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={() => p.onChangeWaterDelta(p.quickWaterStepMl)}
                className="w-7 h-7 rounded-xl t-btn-accent flex items-center justify-center active:scale-90 transition"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 flex-1 tabular-nums">
            <button
              type="button"
              onClick={p.onOpenStepsModal}
              className="t-card p-2.5 text-left flex flex-col justify-between active:scale-95 transition"
            >
              <span className="text-[10px] opacity-60 flex items-center gap-1 font-bold">
                <Footprints className="w-3 h-3" style={{ color: 'var(--t-protein)' }} />
                步数
              </span>
              <span className="text-sm font-black truncate">
                {(p.dayMetric.steps ?? 0).toLocaleString()}
              </span>
            </button>
            <button
              type="button"
              onClick={p.onOpenToiletModal}
              className="t-card p-2.5 text-left flex flex-col justify-between active:scale-95 transition"
            >
              <span className="text-[10px] opacity-60 flex items-center gap-1 font-bold">
                <Leaf className="w-3 h-3" style={{ color: 'var(--t-carbs)' }} />
                如厕
              </span>
              <span className="text-sm font-black">
                {p.dayMetric.urinationCount ?? 0}/{p.dayMetric.bowelLogs?.length ?? 0}
              </span>
            </button>
          </div>
        </div>
      </div>

      <UnifiedSleepControl {...p} variant="glass" />
    </div>
  );
};

/* =====================================================================
 * 8 · 折纸画册 (card_stack)
 * 舒展留白双折页画册：精简顶栏 + 对称呼吸感双主卡 + 通透无框三宏量条 + 睡眠与双底翼
 * ===================================================================== */
export const CardStackLayout: React.FC<LayoutHomeProps> = (p) => {
  const sum = summarizeFoodLogs(p.dayFoods);
  const burned = p.dayExercises.reduce((s, e) => s + e.caloriesBurned, 0);
  const budget = p.targets.calories + burned;
  const rem = budget - sum.calories;
  const pct = sum.calories > 0 ? Math.min(100, Math.round((sum.calories / Math.max(1, budget)) * 100)) : 0;
  const waterPct =
    p.dayMetric.waterMl > 0
      ? Math.min(100, Math.round((p.dayMetric.waterMl / Math.max(1, p.targets.waterMl)) * 100))
      : 0;
  const stepsVal = p.dayMetric.steps ?? 0;
  const stepsPct =
    stepsVal > 0 ? Math.min(100, Math.round((stepsVal / Math.max(1, p.recommendedSteps)) * 100)) : 0;

  return (
    <div className="space-y-5 tabular-nums">
      <div className="flex items-center justify-between gap-2 px-1">
        <div className="min-w-0">
          <MiniDateStrip
            variant="zen_text"
            todayStr={p.todayStr}
            selectedDate={p.selectedDate}
            onChangeDate={p.onChangeDate}
            onOpenDateJump={p.onOpenDateJump}
          />
        </div>
        <HomeStatusPill {...p} variant="inline" />
      </div>

      {/* 对称呼吸感双折页主区 */}
      <div className="grid grid-cols-2 gap-3.5 items-stretch">
        <button
          type="button"
          onClick={() => p.onNavigateView('diet')}
          className="relative overflow-hidden t-card rounded-[22px] p-4 min-h-[144px] flex flex-col justify-between text-left active:scale-[0.98] transition"
        >
          <FluidSurface percent={pct} tone={rem < 0 ? 'danger' : 'accent'} intensity="subtle" />
          <div className="relative z-10 flex items-center justify-between text-[11px] font-bold opacity-60">
            <span>{rem < 0 ? '超出' : '剩余'} kcal</span>
            <span>{pct}%</span>
          </div>
          <div className="relative z-10 space-y-1.5">
            <div
              className="text-[32px] font-black leading-none tracking-tight"
              style={{ color: rem < 0 ? 'var(--t-danger)' : 'var(--t-text-primary)' }}
            >
              {Math.abs(rem)}
            </div>
            <div className="text-[10px] opacity-55">
              {sum.calories} / {budget}
            </div>
          </div>
        </button>

        <div className="relative overflow-hidden t-card rounded-[22px] p-4 min-h-[144px] flex flex-col justify-between">
          <FluidSurface percent={waterPct} tone="water" intensity="subtle" />
          <div className="relative z-10 space-y-1">
            <div className="flex items-center justify-between gap-1">
              <button
                type="button"
                onClick={p.onOpenWaterModal}
                className="inline-flex items-center gap-1 text-[11px] font-bold opacity-70"
              >
                <Droplets className="w-3.5 h-3.5" style={{ color: 'var(--t-water)' }} /> 饮水
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  p.onOpenQuickWaterStep();
                }}
                aria-label="修改快捷饮水量"
                className="px-1.5 py-0.5 rounded-full t-pill-soft text-[10px] font-bold tabular-nums active:scale-95 transition shrink-0"
              >
                ±{p.quickWaterStepMl}ml
              </button>
            </div>
            <button type="button" onClick={p.onOpenWaterModal} className="w-full text-left space-y-0.5 pt-1">
              <div className="text-2xl font-black leading-none">{p.dayMetric.waterMl}</div>
              <div className="text-[10px] opacity-55">/ {p.targets.waterMl} ml</div>
            </button>
          </div>
          <div className="relative z-10 flex gap-2">
            <button
              type="button"
              onClick={() => p.onChangeWaterDelta(-p.quickWaterStepMl)}
              disabled={p.dayMetric.waterMl <= 0}
              className="flex-1 h-7 rounded-xl t-card-muted flex items-center justify-center disabled:opacity-30 active:scale-90 transition"
              aria-label="减少饮水"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() => p.onChangeWaterDelta(p.quickWaterStepMl)}
              className="flex-1 h-7 rounded-xl t-btn-accent flex items-center justify-center active:scale-90 transition"
              aria-label="增加饮水"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* 通透无框三列宏量条 */}
      <div className="grid grid-cols-3 gap-4 px-1.5">
        {[
          { k: '蛋白', v: sum.protein, t: p.targets.protein, c: 'var(--t-protein)' },
          { k: '碳水', v: sum.carbs, t: p.targets.carbs, c: 'var(--t-carbs)' },
          { k: '脂肪', v: sum.fat, t: p.targets.fat, c: 'var(--t-fat)' },
        ].map((m) => {
          const mp = m.v > 0 ? Math.min(100, Math.round((m.v / Math.max(1, m.t)) * 100)) : 0;
          return (
            <div key={m.k} className="space-y-1.5">
              <div className="flex items-baseline justify-between gap-1 text-[11px]">
                <span className="font-bold opacity-60">{m.k}</span>
                <span className="font-black" style={{ color: m.c }}>
                  {m.v}
                  <span className="opacity-40 font-normal text-[10px]">/{m.t}g</span>
                </span>
              </div>
              <div className="h-1.5 rounded-full t-card-muted overflow-hidden">
                <div
                  className="h-full rounded-full transition-[width] duration-300"
                  style={{ width: `${mp}%`, backgroundColor: m.c }}
                />
              </div>
            </div>
          );
        })}
      </div>

      <UnifiedSleepControl {...p} variant="glass" />

      <div className="grid grid-cols-2 gap-3.5">
        <button
          type="button"
          onClick={p.onOpenStepsModal}
          className="relative overflow-hidden t-card rounded-[20px] px-4 py-3 flex items-center justify-between text-left active:scale-[0.98] transition"
        >
          <FluidSurface percent={stepsPct} tone="protein" intensity="subtle" />
          <div className="relative z-10 min-w-0">
            <div className="text-[10px] opacity-60">步数 · {stepsPct}%</div>
            <div className="text-base font-black leading-tight mt-0.5 truncate">{stepsVal.toLocaleString()}</div>
          </div>
          <Footprints className="relative z-10 w-4 h-4 shrink-0" style={{ color: 'var(--t-protein)' }} />
        </button>
        <button
          type="button"
          onClick={p.onOpenToiletModal}
          className="t-card rounded-[20px] px-4 py-3 flex items-center justify-between text-left active:scale-[0.98] transition"
        >
          <div>
            <div className="text-[10px] opacity-60">如厕</div>
            <div className="text-base font-black leading-tight mt-0.5">
              {p.dayMetric.urinationCount ?? 0}/{p.dayMetric.bowelLogs?.length ?? 0}
            </div>
          </div>
          <Clock className="w-4 h-4 shrink-0 opacity-75" style={{ color: 'var(--t-carbs)' }} />
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3.5">
        <button
          type="button"
          onClick={() => p.onOpenDietModal('scan')}
          className="h-10 rounded-[18px] t-btn-accent text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition"
        >
          <Camera className="w-3.5 h-3.5" />
          拍照识食
        </button>
        <button
          type="button"
          onClick={() => p.onOpenDietModal('search')}
          className="h-10 rounded-[18px] t-card text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition"
        >
          <Plus className="w-3.5 h-3.5" />
          记饮食
        </button>
      </div>
    </div>
  );
};

/* =====================================================================
 * 9 · 素简清单 (zen_list)
 * 极致留白单列：无多余卡片装饰，极细线行清单 + 微小语义色点 + 唯一单行睡眠控制
 * ===================================================================== */
export const ZenListLayout: React.FC<LayoutHomeProps> = (p) => {
  const sum = summarizeFoodLogs(p.dayFoods);
  const burned = p.dayExercises.reduce((s, e) => s + e.caloriesBurned, 0);
  const budget = p.targets.calories + burned;
  const rem = budget - sum.calories;
  const calPct = Math.min(100, Math.round((sum.calories / Math.max(1, budget)) * 100));

  return (
    <div className="space-y-5">
      <div className="space-y-1.5">
        <MiniDateStrip
          variant="zen_text"
          todayStr={p.todayStr}
          selectedDate={p.selectedDate}
          onChangeDate={p.onChangeDate}
          onOpenDateJump={p.onOpenDateJump}
        />
        <HomeStatusPill {...p} variant="minimal" />
      </div>

      <section className="relative overflow-hidden px-1 py-3 space-y-2.5 tabular-nums">
        <FluidSurface percent={calPct} tone={rem < 0 ? 'danger' : 'accent'} intensity="subtle" />
        <button
          type="button"
          onClick={() => p.onOpenDietModal('search')}
          className="relative z-10 w-full text-left flex items-baseline justify-between gap-2"
        >
          <div>
            <span
              className="text-[38px] font-black tracking-tight leading-none"
              style={{ color: rem < 0 ? 'var(--t-danger)' : 'var(--t-text-primary)' }}
            >
              {Math.abs(rem)}
            </span>
            <span className="text-xs opacity-50 ml-1.5">{rem < 0 ? '超出' : '剩余'} kcal</span>
          </div>
          <span className="text-[11px] opacity-55">
            {sum.calories} / {budget}
          </span>
        </button>
        <div className="relative z-10 h-1 rounded-full t-card-muted overflow-hidden">
          <div
            className="h-full rounded-full transition-[width] duration-300"
            style={{
              width: `${calPct}%`,
              backgroundColor: rem < 0 ? 'var(--t-danger)' : 'var(--t-accent)',
            }}
          />
        </div>
        <div className="relative z-10 flex justify-between text-[11px] opacity-75">
          <span>蛋白 {sum.protein}/{p.targets.protein}g</span>
          <span>碳水 {sum.carbs}/{p.targets.carbs}g</span>
          <span>脂肪 {sum.fat}/{p.targets.fat}g</span>
        </div>
      </section>

      <div
        className="divide-y tabular-nums"
        style={{
          borderTop: '1px solid var(--t-border)',
          borderBottom: '1px solid var(--t-border)',
          borderColor: 'var(--t-border)',
        }}
      >
        <div
          className="py-3.5 flex items-center justify-between text-xs"
          style={{ borderColor: 'var(--t-border)' }}
        >
          <button
            type="button"
            onClick={p.onOpenWaterModal}
            className="inline-flex items-center gap-2 font-semibold text-left"
          >
            <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: 'var(--t-water)' }} />
            饮水
          </button>
          <div className="flex items-center gap-1.5">
            <button type="button" onClick={p.onOpenWaterModal} className="font-bold">
              {p.dayMetric.waterMl} / {p.targets.waterMl} ml
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                p.onOpenQuickWaterStep();
              }}
              aria-label="修改快捷饮水量"
              className="px-1.5 py-0.5 rounded-full t-pill-soft text-[10px] font-bold tabular-nums active:scale-95 transition shrink-0"
            >
              ±{p.quickWaterStepMl}
            </button>
            <button
              type="button"
              onClick={() => p.onChangeWaterDelta(-p.quickWaterStepMl)}
              disabled={p.dayMetric.waterMl <= 0}
              className="w-6 h-6 rounded-full t-card-muted flex items-center justify-center font-bold disabled:opacity-25 active:scale-90 transition"
              aria-label="减少饮水"
            >
              −
            </button>
            <button
              type="button"
              onClick={() => p.onChangeWaterDelta(p.quickWaterStepMl)}
              className="w-6 h-6 rounded-full t-btn-accent flex items-center justify-center font-bold active:scale-90 transition"
              aria-label="增加饮水"
            >
              +
            </button>
          </div>
        </div>

        <div style={{ borderColor: 'var(--t-border)' }}>
          <UnifiedSleepControl {...p} variant="zen_row" />
        </div>

        <button
          type="button"
          onClick={p.onOpenStepsModal}
          className="w-full py-3.5 flex items-center justify-between text-xs active:opacity-65 transition"
          style={{ borderColor: 'var(--t-border)' }}
        >
          <span className="inline-flex items-center gap-2 font-semibold">
            <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: 'var(--t-protein)' }} />
            步数
          </span>
          <span className="font-bold">
            {(p.dayMetric.steps ?? 0).toLocaleString()} / {p.recommendedSteps.toLocaleString()} 步
          </span>
        </button>

        <button
          type="button"
          onClick={p.onOpenToiletModal}
          className="w-full py-3.5 flex items-center justify-between text-xs active:opacity-65 transition"
          style={{ borderColor: 'var(--t-border)' }}
        >
          <span className="inline-flex items-center gap-2 font-semibold">
            <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: 'var(--t-carbs)' }} />
            如厕节律
          </span>
          <span className="font-bold">
            排尿 {p.dayMetric.urinationCount ?? 0} · 排便 {p.dayMetric.bowelLogs?.length ?? 0}
          </span>
        </button>
      </div>

      <div className="flex gap-2.5">
        <button
          type="button"
          onClick={() => p.onOpenDietModal('scan')}
          className="flex-1 h-9 rounded-full t-btn-accent text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition"
        >
          <Camera className="w-3.5 h-3.5" />
          拍照识食
        </button>
        <button
          type="button"
          onClick={() => p.onOpenDietModal('search')}
          className="flex-1 h-9 rounded-full t-card-muted text-xs font-bold active:scale-95 transition"
        >
          记饮食
        </button>
      </div>
    </div>
  );
};
