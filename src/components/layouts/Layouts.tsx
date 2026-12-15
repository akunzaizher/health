import React, { useEffect, useRef, useState } from 'react';
import {
  Calendar,
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Droplets,
  Dumbbell,
  Footprints,
  Leaf,
  Minus,
  Moon,
  Pencil,
  Plus,
  Utensils,
} from 'lucide-react';
import type { FoodLogEntry, MealType } from '../../types/health';
import {
  getLastNDates,
  getWeekdayLabel,
  shiftDateStr,
  summarizeFoodLogs,
} from '../../utils/nutrition';
import type { LayoutHomeProps } from './types';
import { HydrationWidget } from '../HydrationWidget';
import { isPendingSleepActiveForDate, summarizeDayNaps } from '../../utils/sleepTracking';
import {
  attachGestureInterruptGuards,
  findTouchById,
  shouldEndPrimaryTouch,
} from '../../utils/touchTracking';

function formatSleepCardValue(
  p: Pick<LayoutHomeProps, 'dayMetric' | 'pendingSleep' | 'selectedDate' | 'todayStr'>,
  spacedUnit = false
): string {
  const hasActivePending =
    p.selectedDate === p.todayStr &&
    Boolean(p.pendingSleep) &&
    isPendingSleepActiveForDate(p.pendingSleep, p.selectedDate);
  if (hasActivePending && p.pendingSleep?.kind === 'nap') {
    return `小睡 ${p.pendingSleep.bedTime}`;
  }
  if (p.dayMetric.sleepHours) {
    return spacedUnit ? `${p.dayMetric.sleepHours} h` : `${p.dayMetric.sleepHours}h`;
  }
  if (hasActivePending && p.pendingSleep) {
    return `睡 ${p.pendingSleep.bedTime}`;
  }
  const napSum = summarizeDayNaps(p.dayMetric.napLogs);
  if (napSum.count > 0) {
    return `小睡${napSum.totalMin}分`;
  }
  return '--';
}

type DateSelectorVariant =
  | 'aura_pill'
  | 'rail_card'
  | 'ribbon_5'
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

  // 1 · 流光看板：左上大号日期眉标 + 右侧轻切胶囊
  if (variant === 'aura_pill') {
    return (
      <div className="flex items-center justify-between gap-2">
        <button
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
              onClick={() => onChangeDate(todayStr)}
              className="text-[11px] font-bold px-2.5 py-1 rounded-full t-pill-soft active:scale-95 transition"
            >
              今
            </button>
          )}
          <div className="inline-flex items-center t-card-muted rounded-full p-0.5">
            <button
              onClick={() => onChangeDate(shiftDateStr(selectedDate, -1))}
              className="w-7 h-7 rounded-full flex items-center justify-center opacity-70 hover:opacity-100 active:scale-90 transition"
              aria-label="前一天"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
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

  // 3 · 左侧竖轨：贴边玻璃日期栏 + 右侧分段切日键
  if (variant === 'rail_card') {
    return (
      <div className="t-card-muted px-3 py-1.5 flex items-center justify-between gap-2">
        <button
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
              onClick={() => onChangeDate(todayStr)}
              className="text-[10px] font-bold px-2 py-0.5 rounded-lg t-pill-soft"
            >
              今
            </button>
          )}
          <button
            onClick={() => onChangeDate(shiftDateStr(selectedDate, -1))}
            className="w-6 h-6 rounded-lg t-card flex items-center justify-center opacity-75 active:scale-90 transition"
            aria-label="前一天"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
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

  // 4 · 林深顶导：5 日紧凑横向日期胶囊带 + 左侧月份直点日历
  if (variant === 'ribbon_5') {
    const recent5 = getLastNDates(todayStr, 5);
    const days5 = recent5.includes(selectedDate) ? recent5 : getLastNDates(selectedDate, 5);
    return (
      <div className="flex items-center gap-1.5">
        <button
          onClick={onOpenDateJump}
          className="shrink-0 t-pill-soft rounded-2xl px-2.5 py-2 flex flex-col items-center justify-center tabular-nums active:scale-95 transition"
        >
          <span className="text-[10px] font-bold leading-none">{mNum}月</span>
          <ChevronDown className="w-3 h-3 mt-0.5 opacity-70" />
        </button>
        <div className="flex-1 grid grid-cols-5 gap-1">
          {days5.map((d) => {
            const active = d === selectedDate;
            return (
              <button
                key={d}
                onClick={() => (active ? onOpenDateJump() : onChangeDate(d))}
                className={`py-1.5 rounded-2xl text-center transition tabular-nums ${
                  active ? 't-btn-accent' : 't-card-muted opacity-75'
                }`}
              >
                <div className="text-[9px] opacity-75">
                  {d === todayStr ? '今' : getWeekdayLabel(d).replace('周', '')}
                </div>
                <div className="text-xs font-extrabold leading-tight mt-0.5">
                  {Number(d.split('-')[2])}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  // 5 · 焦糖手账：大号手账日签眉标风格
  if (variant === 'journal_stamp') {
    return (
      <div
        className="pb-2 flex items-end justify-between gap-2"
        style={{ borderBottom: '1px solid var(--t-border)' }}
      >
        <button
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
            onClick={() => onChangeDate(shiftDateStr(selectedDate, -1))}
            className="opacity-65 hover:opacity-100"
          >
            前一日
          </button>
          {!isToday && (
            <button onClick={() => onChangeDate(todayStr)} className="t-pill-soft px-2 py-0.5 rounded-full">
              今天
            </button>
          )}
          <button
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

  // 6 · 暮灰四环：仪表盘数字日期读数 + 右侧圆形步进键
  if (variant === 'gauge_badge') {
    return (
      <div className="flex items-center justify-between gap-2">
        <button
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
              onClick={() => onChangeDate(todayStr)}
              className="text-[10px] font-bold px-2 py-1 rounded-full t-pill-soft"
            >
              回今天
            </button>
          )}
          <button
            onClick={() => onChangeDate(shiftDateStr(selectedDate, -1))}
            className="w-7 h-7 rounded-full t-card-muted flex items-center justify-center active:scale-90 transition"
            aria-label="前一天"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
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

  // 7 · 灵动双栏：简洁无多余按钮的 `< 今天 · 周三 >`（直接点击文字即选日期）
  if (variant === 'split_capsule') {
    return (
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          <button
            onClick={() => onChangeDate(shiftDateStr(selectedDate, -1))}
            className="p-1 opacity-60 hover:opacity-100 active:scale-90 transition"
            aria-label="前一天"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <button
            onClick={onOpenDateJump}
            className="inline-flex items-center gap-1 text-xs font-bold tabular-nums px-2 py-1 rounded-xl active:opacity-70 transition"
          >
            <span>
              {isToday ? '今天' : `${yNum}/${pad2(mNum)}/${pad2(dNum)}`} · {weekday}
            </span>
          </button>
          <button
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
            onClick={() => onChangeDate(todayStr)}
            className="text-[11px] font-bold px-2.5 py-0.5 rounded-full t-pill-soft active:scale-95 transition"
          >
            回今天
          </button>
        )}
      </div>
    );
  }

  // 8 · 表盘矩阵：三段式驾驶舱翻页日期卡
  if (variant === 'cockpit_bar') {
    return (
      <div className="grid grid-cols-[auto_1fr_auto] gap-1.5 items-center">
        <button
          onClick={() => onChangeDate(shiftDateStr(selectedDate, -1))}
          className="w-9 h-9 rounded-2xl t-card flex items-center justify-center active:scale-90 transition"
          aria-label="前一天"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <button
          onClick={onOpenDateJump}
          className="h-9 rounded-2xl t-card px-3 flex items-center justify-center gap-1.5 text-xs font-bold tabular-nums active:scale-[0.99] transition"
        >
          <span>
            {yNum}/{pad2(mNum)}/{pad2(dNum)} · {weekday}
          </span>
          {isToday && <span className="text-[10px] px-1.5 py-0.5 rounded-full t-pill-soft">今</span>}
        </button>
        <button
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

  // 9 · 素简清单：纯文字极简日期行（无卡片无按钮装饰）
  return (
    <div className="flex items-center justify-between gap-2 text-xs">
      <button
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
            onClick={() => onChangeDate(todayStr)}
            className="font-bold underline underline-offset-4 opacity-100"
          >
            回今
          </button>
        )}
        <button
          onClick={() => onChangeDate(shiftDateStr(selectedDate, -1))}
          className="hover:opacity-100 px-1"
          aria-label="前一天"
        >
          ←
        </button>
        <button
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
 * 1 · 智能叠卡 (Smart Stack)
 * 仿 iOS 主屏景深叠放主卡（热量 / 营养 / 体征三卡支持左右跟手滑动循环切换与点击切换）+ 快捷记录双翼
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

  // 叠卡 120Hz 跟手左右滑动切换（自动与外层主页滑页及纵向滚动互斥）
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
      // 主指拖拽进行中时忽略副指落屏，避免抹掉 mode 导致卡片悬停定格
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
        // 新卡片从背卡层顺势浮升到位
        front.style.transition = 'none';
        front.style.transform = 'translate3d(0, -6px, 0) scale(0.965)';
        front.style.opacity = '0.72';
        void front.offsetHeight;
        resetDeckVisual(true);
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
    <div className="space-y-3.5">
      <MiniDateStrip
        variant="aura_pill"
        todayStr={p.todayStr}
        selectedDate={p.selectedDate}
        onChangeDate={p.onChangeDate}
        onOpenDateJump={p.onOpenDateJump}
      />

      {/* iOS 智能叠卡区（带景深背卡，支持左右跟手滑动循环切卡与点击切换） */}
      <div ref={deckRef} data-no-page-swipe="true" className="relative pt-3 overflow-visible">
        {/* 景深层叠背卡 2 */}
        <div
          ref={backCard2Ref}
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-6 top-0 h-8 rounded-t-[24px] t-card-muted opacity-45"
        />
        {/* 景深层叠背卡 1 */}
        <div
          ref={backCard1Ref}
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-3 top-1.5 h-8 rounded-t-[24px] t-card opacity-75"
        />

        {/* 前景主焦点卡 */}
        <section
          ref={frontCardRef}
          className="relative z-10 t-card p-4 space-y-3.5 min-h-[178px] flex flex-col justify-between select-none"
        >
          <div className="flex items-center justify-between gap-2">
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
              aria-label="切换下一张卡片"
            >
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className="rounded-full transition-all duration-200"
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
            <div className="space-y-3 tabular-nums">
              <div className="flex items-end justify-between gap-2">
                <div>
                  <div className="text-[11px] opacity-55">{rem < 0 ? '超出预算' : '今日剩余'}</div>
                  <div className="flex items-baseline gap-1 mt-0.5">
                    <span
                      className="text-4xl font-black tracking-tight leading-none"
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
              <div className="h-2.5 rounded-full t-card-muted overflow-hidden">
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
                <span>达成 {calPct}%</span>
              </div>
            </div>
          )}

          {stackIdx === 1 && (
            <div className="space-y-2.5 tabular-nums">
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
                <div className="text-[10px] opacity-55">饮水 {waterPct}%</div>
              </button>
              <button
                type="button"
                onClick={p.onOpenSleepModal}
                className="t-card-muted rounded-2xl p-2.5 text-left space-y-1 active:scale-95 transition"
              >
                <Moon className="w-4 h-4" style={{ color: 'var(--t-sleep)' }} />
                <div className="text-sm font-black leading-tight">
                  {formatSleepCardValue(p)}
                </div>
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

      {/* 下半区双翼：左饮水快捷 + 右四项速录 */}
      <div className="grid grid-cols-12 gap-2.5 items-stretch">
        <div className="col-span-5 t-card p-3.5 flex flex-col justify-between gap-2.5">
          <button onClick={p.onOpenWaterModal} className="text-left tabular-nums">
            <div className="text-[11px] font-bold flex items-center gap-1">
              <Droplets className="w-3.5 h-3.5" style={{ color: 'var(--t-water)' }} /> 饮水
            </div>
            <div className="text-xl font-black mt-1 leading-none" style={{ color: 'var(--t-water)' }}>
              {p.dayMetric.waterMl}
              <span className="text-[10px] font-semibold opacity-60 ml-0.5">ml</span>
            </div>
            <div className="text-[10px] opacity-55 mt-1">{waterPct}% 达标</div>
          </button>
          <div className="flex gap-1.5">
            <button
              onClick={() => p.onChangeWaterDelta(-p.customCupMl)}
              disabled={p.dayMetric.waterMl <= 0}
              className="flex-1 py-1.5 rounded-xl t-card-muted text-xs font-bold disabled:opacity-30 active:scale-95 transition"
            >
              −
            </button>
            <button
              onClick={() => p.onChangeWaterDelta(p.customCupMl)}
              className="flex-1 py-1.5 rounded-xl t-btn-accent text-xs font-bold active:scale-95 transition"
            >
              +
            </button>
          </div>
        </div>

        <div className="col-span-7 grid grid-cols-2 gap-2">
          <button
            onClick={() => p.onOpenDietModal('scan')}
            className="t-btn-accent rounded-2xl p-3 text-left flex flex-col justify-between active:scale-95 transition"
          >
            <Camera className="w-4 h-4" />
            <span className="text-xs font-extrabold mt-2">拍照识食</span>
          </button>
          <button
            onClick={() => p.onOpenDietModal('search')}
            className="t-card p-3 text-left flex flex-col justify-between active:scale-95 transition"
          >
            <Utensils className="w-4 h-4" style={{ color: 'var(--t-accent)' }} />
            <span className="text-xs font-bold mt-2">记饮食</span>
          </button>
          <button
            onClick={p.onOpenExerciseModal}
            className="t-card p-3 text-left flex flex-col justify-between active:scale-95 transition"
          >
            <Dumbbell className="w-4 h-4" style={{ color: 'var(--t-fat)' }} />
            <span className="text-xs font-bold mt-2">运动 {burned > 0 ? `${burned}` : ''}</span>
          </button>
          <button
            onClick={p.onOpenToiletModal}
            className="t-card p-3 text-left flex flex-col justify-between active:scale-95 transition"
          >
            <Leaf className="w-4 h-4" style={{ color: 'var(--t-carbs)' }} />
            <span className="text-xs font-bold mt-2">
              如厕 {p.dayMetric.urinationCount ?? 0}/{p.dayMetric.bowelLogs?.length ?? 0}
            </span>
          </button>
        </div>
      </div>

      {/* 今日餐食快捷条 */}
      {p.dayFoods.length > 0 && (
        <section className="t-card p-3 space-y-1.5">
          <div className="text-[11px] font-bold opacity-60 px-0.5">今日记录</div>
          <div className="space-y-1">
            {p.dayFoods.slice(0, 4).map((f) => (
              <button
                key={f.id}
                onClick={() => p.onEditFood(f)}
                className="w-full px-2.5 py-1.5 rounded-xl t-card-muted flex items-center justify-between text-xs active:scale-[0.99] transition"
              >
                <span className="truncate pr-2 font-semibold">{f.name}</span>
                <span className="tabular-nums font-bold shrink-0">{f.calories} kcal</span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};

/* =====================================================================
 * 2 · 暖砂律动 (Sand Bento)
 * ===================================================================== */
export const SandBentoLayout: React.FC<LayoutHomeProps> = (p) => {
  const recent7 = getLastNDates(p.todayStr, 7);
  const week = recent7.includes(p.selectedDate)
    ? recent7
    : getLastNDates(p.selectedDate, 7);
  const isToday = p.selectedDate === p.todayStr;
  const sum = summarizeFoodLogs(p.dayFoods);
  const burned = p.dayExercises.reduce((s, e) => s + e.caloriesBurned, 0);
  const rem = p.targets.calories + burned - sum.calories;
  const pct = Math.min(100, Math.round((sum.calories / Math.max(1, p.targets.calories + burned)) * 100));

  const timeline: Array<{
    id: string;
    kind: 'food' | 'ex';
    time: string;
    title: string;
    val: string;
    food?: FoodLogEntry;
  }> = [
    ...p.dayFoods.map((f) => ({ id: f.id, kind: 'food' as const, time: f.time, title: f.name, val: `+${f.calories}`, food: f })),
    ...p.dayExercises.map((e) => ({ id: e.id, kind: 'ex' as const, time: e.time, title: e.name, val: `-${e.caloriesBurned}` })),
  ].sort((a, b) => a.time.localeCompare(b.time));

  return (
    <div className="space-y-3.5">
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <button
            onClick={p.onOpenDateJump}
            className="text-xs font-bold tabular-nums inline-flex items-center gap-1 active:opacity-70 transition"
          >
            <span>
              {Number(p.selectedDate.split('-')[0])}年{Number(p.selectedDate.split('-')[1])}月
            </span>
            <ChevronDown className="w-3.5 h-3.5 opacity-55" />
          </button>
          {!isToday && (
            <button
              onClick={() => p.onChangeDate(p.todayStr)}
              className="text-[11px] font-bold px-2.5 py-0.5 rounded-full t-pill-soft active:scale-95 transition"
            >
              回今天
            </button>
          )}
        </div>

        <div className="grid grid-cols-7 gap-1.5">
          {week.map((d) => {
            const active = d === p.selectedDate;
            return (
              <button
                key={d}
                onClick={() => p.onChangeDate(d)}
                className={`py-2 rounded-2xl text-center transition ${
                  active ? 't-btn-accent' : 't-card opacity-75'
                }`}
              >
                <div className="text-[10px] opacity-75">
                  {d === p.todayStr ? '今' : getWeekdayLabel(d).replace('周', '')}
                </div>
                <div className="text-xs font-extrabold tabular-nums mt-0.5">
                  {Number(d.split('-')[2])}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-12 gap-2.5">
        <div className="col-span-7 t-card p-4 flex flex-col justify-between gap-3">
          <div className="tabular-nums">
            <div className="text-[10px] opacity-55">{rem < 0 ? '超出' : '剩余'} kcal</div>
            <div className="text-3xl font-extrabold leading-none mt-1">{Math.abs(rem)}</div>
          </div>
          <div className="h-1.5 rounded-full t-card-muted overflow-hidden">
            <div className="h-full rounded-full" style={{ width: `${pct}%`, backgroundColor: 'var(--t-accent)' }} />
          </div>
          <div className="space-y-1 text-[11px] tabular-nums">
            <div className="flex justify-between"><span className="opacity-55">蛋白</span><b>{sum.protein}/{p.targets.protein}</b></div>
            <div className="flex justify-between"><span className="opacity-55">碳水</span><b>{sum.carbs}/{p.targets.carbs}</b></div>
            <div className="flex justify-between"><span className="opacity-55">脂肪</span><b>{sum.fat}/{p.targets.fat}</b></div>
          </div>
        </div>

        <div className="col-span-5 flex flex-col gap-2.5">
          <HydrationWidget
            waterMl={p.dayMetric.waterMl}
            targetMl={p.targets.waterMl}
            customCupMl={p.customCupMl}
            variant="bento"
            onChangeDelta={p.onChangeWaterDelta}
            onOpenWaterModal={p.onOpenWaterModal}
          />

          <button onClick={p.onOpenSleepModal} className="t-card p-3 text-left flex-1 flex flex-col justify-between">
            <span className="text-[10px] opacity-55">睡眠 · 运动</span>
            <div className="tabular-nums">
              <div className="text-sm font-extrabold">
                {formatSleepCardValue(p)}
              </div>
              <div className="text-[10px] mt-0.5" style={{ color: 'var(--t-protein)' }}>
                消耗 {burned} kcal
              </div>
            </div>
          </button>
        </div>
      </div>

      <section className="t-card p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold shrink-0">今日时间轴</span>
          <div className="flex gap-1.5 flex-wrap justify-end">
            <button onClick={() => p.onOpenDietModal('scan')} className="text-[11px] font-bold px-2.5 py-1 rounded-full t-btn-accent flex items-center gap-1">
              <Camera className="w-3 h-3" /> 拍照
            </button>
            <button onClick={p.onOpenStepsModal} className="text-[11px] font-bold px-2 py-1 rounded-full t-card-muted tabular-nums">
              {p.dayMetric.steps ? `${p.dayMetric.steps}步` : '步数'}
            </button>
            <button onClick={p.onOpenToiletModal} className="text-[11px] font-bold px-2 py-1 rounded-full t-card-muted">
              如厕
            </button>
            <button onClick={p.onOpenExerciseModal} className="text-[11px] font-bold px-2 py-1 rounded-full t-card-muted">
              运动
            </button>
          </div>
        </div>

        {timeline.length === 0 ? (
          <div className="py-5 text-center text-xs opacity-45">暂无记录</div>
        ) : (
          <div className="space-y-2.5 pl-3 ml-1" style={{ borderLeft: '1.5px solid var(--t-border)' }}>
            {timeline.map((ev) => (
              <div key={ev.id} className="relative flex items-center justify-between text-xs">
                <span
                  className="w-2 h-2 rounded-full absolute -left-[16.5px]"
                  style={{ backgroundColor: ev.kind === 'food' ? 'var(--t-accent)' : 'var(--t-fat)' }}
                />
                {ev.food ? (
                  <button
                    onClick={() => p.onEditFood(ev.food!)}
                    className="min-w-0 pr-2 text-left flex-1 flex items-center gap-1.5 active:opacity-75 transition"
                  >
                    <span className="tabular-nums text-[11px] opacity-50 shrink-0">{ev.time}</span>
                    <span className="font-semibold truncate">{ev.title}</span>
                    {(ev.food.isSnack || ev.food.mealType === 'snack' || ev.food.source === 'snack_photo') && (
                      <span
                        className="text-[9px] font-semibold px-1.5 py-0.5 rounded-full shrink-0"
                        style={{
                          backgroundColor: 'color-mix(in srgb, var(--t-carbs) 16%, transparent)',
                          color: 'var(--t-carbs)',
                        }}
                      >
                        零食
                      </span>
                    )}
                  </button>
                ) : (
                  <div className="truncate pr-2">
                    <span className="tabular-nums text-[11px] mr-2 opacity-50">{ev.time}</span>
                    <span className="font-semibold">{ev.title}</span>
                  </div>
                )}
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="tabular-nums font-bold">{ev.val}</span>
                  {ev.food && (
                    <button
                      onClick={() => p.onEditFood(ev.food!)}
                      className="opacity-45 hover:opacity-100"
                      aria-label="修改食物"
                    >
                      <Pencil className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

/* =====================================================================
 * 3 · 左侧竖轨 (Side Rail)
 * ===================================================================== */
export const SideRailLayout: React.FC<LayoutHomeProps> = (p) => {
  const sum = summarizeFoodLogs(p.dayFoods);
  const burned = p.dayExercises.reduce((s, e) => s + e.caloriesBurned, 0);
  const budget = p.targets.calories + burned;
  const rem = budget - sum.calories;
  const pct = Math.min(100, Math.round((sum.calories / Math.max(1, budget)) * 100));

  return (
    <div className="space-y-3.5">
      <MiniDateStrip
        variant="rail_card"
        todayStr={p.todayStr}
        selectedDate={p.selectedDate}
        onChangeDate={p.onChangeDate}
        onOpenDateJump={p.onOpenDateJump}
      />

      <section className="t-card p-4 space-y-3">
        <div className="flex items-baseline justify-between tabular-nums">
          <div>
            <span className="text-3xl font-extrabold">{Math.abs(rem)}</span>
            <span className="text-[11px] ml-1.5 opacity-55">{rem < 0 ? '超出' : '剩余'} kcal</span>
          </div>
          <span className="text-xs opacity-65">{sum.calories} / {budget}</span>
        </div>
        <div className="h-2 rounded-full t-card-muted overflow-hidden">
          <div
            className="h-full rounded-full transition-all"
            style={{ width: `${pct}%`, backgroundColor: rem < 0 ? 'var(--t-danger)' : 'var(--t-accent)' }}
          />
        </div>
        <div className="grid grid-cols-3 gap-2 text-[11px] tabular-nums">
          <div><span className="opacity-55">蛋白 </span><b style={{ color: 'var(--t-protein)' }}>{sum.protein}/{p.targets.protein}</b></div>
          <div><span className="opacity-55">碳水 </span><b style={{ color: 'var(--t-carbs)' }}>{sum.carbs}/{p.targets.carbs}</b></div>
          <div><span className="opacity-55">脂肪 </span><b style={{ color: 'var(--t-fat)' }}>{sum.fat}/{p.targets.fat}</b></div>
        </div>
      </section>

      <div className="grid grid-cols-5 gap-1.5">
        {(
          [
            ['breakfast', '早餐'],
            ['lunch', '午餐'],
            ['dinner', '晚餐'],
            ['snack', '加餐'],
            ['late_night', '宵夜'],
          ] as Array<[MealType, string]>
        ).map(([mt, label]) => {
          const kcal = p.dayFoods.filter((f) => f.mealType === mt).reduce((s, f) => s + f.calories, 0);
          return (
            <button key={mt} onClick={() => p.onOpenDietModal('search', mt)} className="t-card py-2.5 px-0.5 text-center active:scale-95 transition">
              <div className="text-[11px] font-bold whitespace-nowrap">{label}</div>
              <div className="text-[10px] tabular-nums mt-1 opacity-55">{kcal}</div>
            </button>
          );
        })}
      </div>

      <div className="t-card p-3.5 flex items-center justify-between">
        <button onClick={p.onOpenWaterModal} className="flex items-center gap-2 tabular-nums">
          <Droplets className="w-4 h-4" style={{ color: 'var(--t-water)' }} />
          <span className="text-xs font-bold">{p.dayMetric.waterMl} ml</span>
          <Camera className="w-3.5 h-3.5 opacity-55" />
        </button>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => p.onChangeWaterDelta(-p.customCupMl)}
            disabled={p.dayMetric.waterMl <= 0}
            className="w-7 h-7 rounded-lg t-card-muted flex items-center justify-center disabled:opacity-30"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button
            onClick={() => p.onChangeWaterDelta(p.customCupMl)}
            className="w-7 h-7 rounded-lg t-btn-accent flex items-center justify-center"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button onClick={p.onOpenSleepModal} className="t-card p-3 text-left tabular-nums">
          <div className="text-[11px] opacity-55">睡眠</div>
          <div className="text-sm font-extrabold mt-0.5">
            {formatSleepCardValue(p, true)}
          </div>
        </button>
        <button onClick={p.onOpenStepsModal} className="t-card p-3 text-left tabular-nums">
          <div className="text-[11px] opacity-55">步数</div>
          <div className="text-sm font-extrabold mt-0.5">
            {(p.dayMetric.steps ?? 0).toLocaleString()}
          </div>
        </button>
        <button onClick={p.onOpenExerciseModal} className="t-card p-3 text-left tabular-nums">
          <div className="text-[11px] opacity-55">运动</div>
          <div className="text-sm font-extrabold mt-0.5">{burned} kcal</div>
        </button>
        <button onClick={p.onOpenToiletModal} className="t-card p-3 text-left tabular-nums">
          <div className="text-[11px] opacity-55">如厕节律</div>
          <div className="text-sm font-extrabold mt-0.5">
            排尿{p.dayMetric.urinationCount ?? 0} · 排便{p.dayMetric.bowelLogs?.length ?? 0}
          </div>
        </button>
      </div>
    </div>
  );
};

/* =====================================================================
 * 4 · 简报视窗 (Editorial Digest)
 * 顶部全宽下划线页签无底栏 + 瑞士头版大字号热量排版 + 极细网格 3×2 指标矩阵
 * ===================================================================== */
export const TopDeckLayout: React.FC<LayoutHomeProps> = (p) => {
  const sum = summarizeFoodLogs(p.dayFoods);
  const burned = p.dayExercises.reduce((s, e) => s + e.caloriesBurned, 0);
  const budget = p.targets.calories + burned;
  const rem = budget - sum.calories;

  return (
    <div className="space-y-4">
      <MiniDateStrip
        variant="zen_text"
        todayStr={p.todayStr}
        selectedDate={p.selectedDate}
        onChangeDate={p.onChangeDate}
        onOpenDateJump={p.onOpenDateJump}
      />

      {/* 瑞士头版超大号热量读数 + 右侧竖线明细列 */}
      <section
        className="py-3 grid grid-cols-[1fr_auto] gap-4 items-center tabular-nums"
        style={{
          borderTop: '1.5px solid var(--t-text-primary)',
          borderBottom: '1px solid var(--t-border)',
        }}
      >
        <button onClick={() => p.onOpenDietModal('search')} className="text-left active:opacity-75 transition">
          <div className="text-[11px] font-bold tracking-widest opacity-55">
            {rem < 0 ? 'EXCEEDED · 超出' : 'REMAINING · 剩余'}
          </div>
          <div className="flex items-baseline gap-1.5 mt-1">
            <span
              className="text-5xl font-black tracking-tight leading-none"
              style={{ color: rem < 0 ? 'var(--t-danger)' : 'var(--t-text-primary)' }}
            >
              {Math.abs(rem)}
            </span>
            <span className="text-xs font-bold opacity-50">kcal</span>
          </div>
        </button>

        <div
          className="pl-4 space-y-1.5 text-xs"
          style={{ borderLeft: '1px solid var(--t-border)' }}
        >
          <div className="flex items-center justify-between gap-4">
            <span className="opacity-55">摄入</span>
            <b>{sum.calories}</b>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="opacity-55">消耗</span>
            <b style={{ color: 'var(--t-protein)' }}>{burned}</b>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="opacity-55">预算</span>
            <span className="opacity-75">{budget}</span>
          </div>
        </div>
      </section>

      {/* 极细网格 3×2 简报数据矩阵 */}
      <section
        className="grid grid-cols-3 rounded-2xl overflow-hidden t-card tabular-nums"
      >
        {[
          { label: '蛋白', val: `${sum.protein}g`, sub: `/${p.targets.protein}g`, color: 'var(--t-protein)', onClick: () => p.onOpenDietModal('search') },
          { label: '碳水', val: `${sum.carbs}g`, sub: `/${p.targets.carbs}g`, color: 'var(--t-carbs)', onClick: () => p.onOpenDietModal('search') },
          { label: '脂肪', val: `${sum.fat}g`, sub: `/${p.targets.fat}g`, color: 'var(--t-fat)', onClick: () => p.onOpenDietModal('search') },
          {
            label: '睡眠',
            val: formatSleepCardValue(p),
            sub: (() => {
              const hasActivePending =
                p.selectedDate === p.todayStr &&
                Boolean(p.pendingSleep) &&
                isPendingSleepActiveForDate(p.pendingSleep, p.selectedDate);
              const napSum = summarizeDayNaps(p.dayMetric.napLogs);
              if (hasActivePending && p.pendingSleep?.kind === 'nap') return '小睡中';
              if (p.dayMetric.sleepHours) {
                if (napSum.count > 0) return `小睡${napSum.totalMin}分`;
                return p.dayMetric.sleepQuality ?? '已记';
              }
              if (hasActivePending) return '待起床';
              if (napSum.count > 0) return `${napSum.count}次小睡`;
              return '待记';
            })(),
            color: 'var(--t-sleep)',
            onClick: p.onOpenSleepModal,
          },
          { label: '步数', val: (p.dayMetric.steps ?? 0).toLocaleString(), sub: `/${p.recommendedSteps}`, color: 'var(--t-protein)', onClick: p.onOpenStepsModal },
          { label: '如厕', val: `${p.dayMetric.urinationCount ?? 0}/${p.dayMetric.bowelLogs?.length ?? 0}`, sub: '尿/便', color: 'var(--t-carbs)', onClick: p.onOpenToiletModal },
        ].map((cell, idx) => (
          <button
            key={cell.label}
            type="button"
            onClick={cell.onClick}
            className="p-3 text-left active:opacity-70 transition"
            style={{
              borderRight: idx % 3 !== 2 ? '1px solid var(--t-border)' : undefined,
              borderBottom: idx < 3 ? '1px solid var(--t-border)' : undefined,
            }}
          >
            <div className="text-[10px] font-semibold opacity-55">{cell.label}</div>
            <div className="text-sm font-black mt-1 truncate" style={{ color: cell.color }}>
              {cell.val}
            </div>
            <div className="text-[10px] opacity-45 truncate mt-0.5">{cell.sub}</div>
          </button>
        ))}
      </section>

      {/* 饮水快捷横栏 */}
      <div className="t-card px-3.5 py-2.5 flex items-center justify-between gap-2 tabular-nums">
        <button onClick={p.onOpenWaterModal} className="flex items-center gap-2 text-xs font-bold">
          <Droplets className="w-4 h-4" style={{ color: 'var(--t-water)' }} />
          <span>饮水</span>
          <span style={{ color: 'var(--t-water)' }}>{p.dayMetric.waterMl} ml</span>
          <span className="text-[10px] opacity-50">/ {p.targets.waterMl}</span>
        </button>
        <div className="flex items-center gap-1.5">
          <button
            onClick={() => p.onChangeWaterDelta(-p.customCupMl)}
            disabled={p.dayMetric.waterMl <= 0}
            className="px-2.5 py-1 rounded-xl t-card-muted text-xs font-bold disabled:opacity-30 active:scale-95 transition"
          >
            −{p.customCupMl}
          </button>
          <button
            onClick={() => p.onChangeWaterDelta(p.customCupMl)}
            className="px-2.5 py-1 rounded-xl t-btn-accent text-xs font-bold active:scale-95 transition"
          >
            +{p.customCupMl}
          </button>
        </div>
      </div>

      {/* 今日简报流水 */}
      <section className="space-y-2">
        <div className="flex items-center justify-between px-0.5">
          <span className="text-xs font-extrabold tracking-wide">今日简报</span>
          <div className="flex items-center gap-1.5">
            <button
              onClick={() => p.onOpenDietModal('search')}
              className="text-[11px] font-bold px-2.5 py-1 rounded-full t-card-muted active:scale-95 transition"
            >
              + 餐食
            </button>
            <button
              onClick={p.onOpenExerciseModal}
              className="text-[11px] font-bold px-2.5 py-1 rounded-full t-card-muted active:scale-95 transition"
            >
              + 运动
            </button>
          </div>
        </div>

        {p.dayFoods.length === 0 && p.dayExercises.length === 0 ? (
          <div
            className="py-5 text-center text-xs opacity-45"
            style={{ borderTop: '1px solid var(--t-border)', borderBottom: '1px solid var(--t-border)' }}
          >
            今日暂无餐食或运动记录
          </div>
        ) : (
          <div className="divide-y" style={{ borderTop: '1px solid var(--t-border)', borderBottom: '1px solid var(--t-border)', borderColor: 'var(--t-border)' }}>
            {p.dayFoods.map((f) => (
              <button
                key={f.id}
                onClick={() => p.onEditFood(f)}
                className="w-full py-2.5 flex items-center justify-between text-xs text-left active:opacity-65 transition"
                style={{ borderColor: 'var(--t-border)' }}
              >
                <span className="min-w-0 pr-2 flex items-center gap-2">
                  <span className="tabular-nums opacity-45 shrink-0">{f.time}</span>
                  <span className="font-semibold truncate">{f.name}</span>
                </span>
                <span className="tabular-nums font-bold shrink-0">+{f.calories} kcal</span>
              </button>
            ))}
            {p.dayExercises.map((e) => (
              <div
                key={e.id}
                className="py-2.5 flex items-center justify-between text-xs"
                style={{ borderColor: 'var(--t-border)' }}
              >
                <span className="truncate pr-2">
                  <span className="tabular-nums opacity-45 mr-2">{e.time}</span>
                  <span className="font-semibold">{e.name} · {e.durationMin}分</span>
                </span>
                <span className="tabular-nums font-bold shrink-0" style={{ color: 'var(--t-protein)' }}>
                  -{e.caloriesBurned} kcal
                </span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
};

/* =====================================================================
 * 5 · 脉动时序 (Pulse Timeline)
 * 三色宏量堆叠能量枢纽 + 横排体征胶囊带 + 左侧纵贯时间轴四餐脉络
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

  const timelineSlots: Array<{ mt: MealType; label: string; tag: string }> = [
    { mt: 'breakfast', label: '早餐', tag: '晨间启动' },
    { mt: 'lunch', label: '午餐', tag: '日间续航' },
    { mt: 'dinner', label: '晚餐', tag: '轻盈收束' },
    { mt: 'snack', label: '加餐', tag: '两餐之间' },
    { mt: 'late_night', label: '宵夜', tag: '夜间加餐' },
  ];

  return (
    <div className="space-y-3.5">
      <MiniDateStrip
        variant="journal_stamp"
        todayStr={p.todayStr}
        selectedDate={p.selectedDate}
        onChangeDate={p.onChangeDate}
        onOpenDateJump={p.onOpenDateJump}
      />

      {/* 能量三色宏量堆叠枢纽 */}
      <section className="t-card p-4 space-y-3 tabular-nums">
        <div className="flex items-start justify-between gap-2">
          <div>
            <div className="text-[11px] opacity-55">{rem < 0 ? '超出预算' : '今日剩余'}</div>
            <div className="flex items-baseline gap-1 mt-0.5">
              <span
                className="text-4xl font-black tracking-tight leading-none"
                style={{ color: rem < 0 ? 'var(--t-danger)' : 'var(--t-text-primary)' }}
              >
                {Math.abs(rem)}
              </span>
              <span className="text-xs font-bold opacity-50">kcal</span>
            </div>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => p.onOpenDietModal('scan')}
              className="h-8 px-3 rounded-full t-btn-accent inline-flex items-center gap-1 text-[11px] font-bold active:scale-95 transition"
            >
              <Camera className="w-3.5 h-3.5" /> 拍照
            </button>
            <button
              type="button"
              onClick={p.onOpenExerciseModal}
              className="h-8 px-2.5 rounded-full t-card-muted inline-flex items-center gap-1 text-[11px] font-bold active:scale-95 transition"
            >
              <Dumbbell className="w-3.5 h-3.5" style={{ color: 'var(--t-fat)' }} />
              {burned > 0 ? burned : '运动'}
            </button>
          </div>
        </div>

        {/* 三色宏量供能比例条 */}
        <div className="h-2.5 rounded-full t-card-muted overflow-hidden flex gap-0.5 p-0.5">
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
            <div className="h-full w-full rounded-full opacity-20" style={{ backgroundColor: 'var(--t-text-muted)' }} />
          )}
        </div>

        <div className="grid grid-cols-3 gap-2 text-[11px]">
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

      {/* 体征脉冲胶囊带（4 项横向紧凑直显 + 饮水一键加杯） */}
      <div className="grid grid-cols-4 gap-1.5 tabular-nums">
        <div className="t-card p-2.5 flex flex-col justify-between gap-1.5">
          <button type="button" onClick={p.onOpenWaterModal} className="text-left">
            <div className="flex items-center justify-between">
              <Droplets className="w-3.5 h-3.5" style={{ color: 'var(--t-water)' }} />
              <span className="text-[9px] opacity-50">饮水</span>
            </div>
            <div className="text-xs font-black mt-1 truncate">{p.dayMetric.waterMl}ml</div>
          </button>
          <button
            type="button"
            onClick={() => p.onChangeWaterDelta(p.customCupMl)}
            className="w-full py-0.5 rounded-lg t-pill-soft text-[10px] font-bold active:scale-95 transition"
          >
            +{p.customCupMl}
          </button>
        </div>
        <button
          type="button"
          onClick={p.onOpenSleepModal}
          className="t-card p-2.5 text-left flex flex-col justify-between active:scale-95 transition"
        >
          <div className="flex items-center justify-between">
            <Moon className="w-3.5 h-3.5" style={{ color: 'var(--t-sleep)' }} />
            <span className="text-[9px] opacity-50">睡眠</span>
          </div>
          <div className="text-xs font-black mt-2">
            {formatSleepCardValue(p)}
          </div>
        </button>
        <button
          type="button"
          onClick={p.onOpenStepsModal}
          className="t-card p-2.5 text-left flex flex-col justify-between active:scale-95 transition"
        >
          <div className="flex items-center justify-between">
            <Footprints className="w-3.5 h-3.5" style={{ color: 'var(--t-protein)' }} />
            <span className="text-[9px] opacity-50">步数</span>
          </div>
          <div className="text-xs font-black mt-2 truncate">
            {(p.dayMetric.steps ?? 0).toLocaleString()}
          </div>
        </button>
        <button
          type="button"
          onClick={p.onOpenToiletModal}
          className="t-card p-2.5 text-left flex flex-col justify-between active:scale-95 transition"
        >
          <div className="flex items-center justify-between">
            <Leaf className="w-3.5 h-3.5" style={{ color: 'var(--t-carbs)' }} />
            <span className="text-[9px] opacity-50">如厕</span>
          </div>
          <div className="text-xs font-black mt-2">
            {p.dayMetric.urinationCount ?? 0}/{p.dayMetric.bowelLogs?.length ?? 0}
          </div>
        </button>
      </div>

      {/* 纵向四餐时序脉络 */}
      <section className="relative pl-5 space-y-2.5">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-[7px] top-3 bottom-3 w-px"
          style={{ backgroundColor: 'var(--t-border)' }}
        />
        {timelineSlots.map(({ mt, label, tag }) => {
          const items = p.dayFoods.filter((f) => f.mealType === mt);
          const kcal = items.reduce((s, x) => s + x.calories, 0);
          const logged = items.length > 0;
          return (
            <div key={mt} className="relative">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -left-[17px] top-3.5 w-2.5 h-2.5 rounded-full transition"
                style={
                  logged
                    ? { backgroundColor: 'var(--t-accent)' }
                    : {
                        backgroundColor: 'var(--t-page-bg)',
                        border: '1.5px solid var(--t-text-muted)',
                      }
                }
              />
              <div className="t-card px-3.5 py-2.5 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => p.onOpenDietModal('search', mt)}
                    className="flex items-center gap-2 min-w-0 text-left"
                  >
                    <span className="text-xs font-extrabold">{label}</span>
                    <span className="text-[10px] opacity-45">{tag}</span>
                  </button>
                  <div className="flex items-center gap-2 shrink-0 tabular-nums">
                    {logged && <span className="text-xs font-bold">{kcal} kcal</span>}
                    <button
                      type="button"
                      onClick={() => p.onOpenDietModal('search', mt)}
                      className="w-6 h-6 rounded-full t-card-muted flex items-center justify-center active:scale-90 transition"
                      aria-label={`记录${label}`}
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                {logged && (
                  <div className="space-y-1 pt-1" style={{ borderTop: '1px solid var(--t-border)' }}>
                    {items.map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => p.onEditFood(f)}
                        className="w-full flex items-center justify-between text-[11px] py-0.5 text-left active:opacity-65 transition"
                      >
                        <span className="truncate pr-2 opacity-80">{f.name}</span>
                        <span className="tabular-nums font-semibold opacity-65 shrink-0">
                          {f.calories} kcal
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}
      </section>
    </div>
  );
};

/* =====================================================================
 * 6 · 暮灰四环 (Carbon Focus)
 * ===================================================================== */
export const CarbonFocusLayout: React.FC<LayoutHomeProps> = (p) => {
  const sum = summarizeFoodLogs(p.dayFoods);
  const burned = p.dayExercises.reduce((s, e) => s + e.caloriesBurned, 0);
  const budget = p.targets.calories + burned;

  const gauges = [
    { label: '热量', val: sum.calories, pct: sum.calories / Math.max(1, budget), color: 'var(--t-accent)' },
    { label: '蛋白', val: `${sum.protein}g`, pct: sum.protein / Math.max(1, p.targets.protein), color: 'var(--t-protein)' },
    { label: '饮水', val: `${p.dayMetric.waterMl}`, pct: p.dayMetric.waterMl / Math.max(1, p.targets.waterMl), color: 'var(--t-water)' },
    {
      label: '睡眠',
      val: p.dayMetric.sleepHours
        ? `${p.dayMetric.sleepHours}h`
        : summarizeDayNaps(p.dayMetric.napLogs).totalMin > 0
          ? `${summarizeDayNaps(p.dayMetric.napLogs).totalMin}分`
          : '0h',
      pct: (p.dayMetric.sleepHours ?? 0) / p.targets.sleepMaxH,
      color: 'var(--t-sleep)',
    },
  ];

  const r = 24;
  const circ = 2 * Math.PI * r;

  return (
    <div className="space-y-3.5">
      <MiniDateStrip
        variant="gauge_badge"
        todayStr={p.todayStr}
        selectedDate={p.selectedDate}
        onChangeDate={p.onChangeDate}
        onOpenDateJump={p.onOpenDateJump}
      />

      <section className="t-card p-4">
        <div className="grid grid-cols-4 gap-2 text-center">
          {gauges.map((g) => (
            <div key={g.label} className="flex flex-col items-center">
              <div className="relative w-14 h-14 flex items-center justify-center">
                <svg className="w-14 h-14 -rotate-90" viewBox="0 0 60 60">
                  <circle cx="30" cy="30" r={r} fill="none" stroke="var(--t-card-muted)" strokeWidth="5" />
                  <circle
                    cx="30"
                    cy="30"
                    r={r}
                    fill="none"
                    stroke={g.color}
                    strokeWidth="5"
                    strokeLinecap="round"
                    strokeDasharray={circ}
                    strokeDashoffset={circ * (1 - Math.min(1, g.pct))}
                  />
                </svg>
                <span className="absolute text-[11px] font-extrabold tabular-nums">{g.val}</span>
              </div>
              <span className="text-[10px] mt-1 opacity-55">{g.label}</span>
            </div>
          ))}
        </div>

        <div
          className="flex justify-between text-[11px] tabular-nums pt-3 mt-3 opacity-70"
          style={{ borderTop: '1px solid var(--t-border)' }}
        >
          <span>剩余 {budget - sum.calories} kcal</span>
          <span>碳水 {sum.carbs} · 脂肪 {sum.fat}</span>
        </div>
      </section>

      <div className="grid grid-cols-5 gap-1.5">
        {[
          { label: '拍照', Icon: Camera, onClick: () => p.onOpenDietModal('scan'), primary: true },
          { label: '运动', Icon: Dumbbell, onClick: p.onOpenExerciseModal },
          { label: '睡眠', Icon: Moon, onClick: p.onOpenSleepModal },
          { label: '步数', Icon: Footprints, onClick: p.onOpenStepsModal },
          { label: '如厕', Icon: Leaf, onClick: p.onOpenToiletModal },
        ].map((btn) => (
          <button
            key={btn.label}
            onClick={btn.onClick}
            className={`py-3 rounded-2xl flex flex-col items-center gap-1.5 text-[11px] font-bold active:scale-95 transition ${
              btn.primary ? 't-btn-accent' : 't-card'
            }`}
          >
            <btn.Icon className="w-4 h-4" />
            {btn.label}
          </button>
        ))}
      </div>

      <div className="t-card px-4 py-2.5 flex items-center justify-between text-xs tabular-nums">
        <button
          onClick={p.onOpenWaterModal}
          className="inline-flex items-center gap-1.5 font-semibold opacity-85 active:opacity-60 transition"
        >
          <Droplets className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--t-water)' }} />
          <span>饮水 {p.dayMetric.waterMl} / {p.targets.waterMl} ml</span>
        </button>
        <div className="flex gap-1.5">
          <button
            onClick={() => p.onChangeWaterDelta(-p.customCupMl)}
            disabled={p.dayMetric.waterMl <= 0}
            className="px-2.5 py-1 rounded-lg t-card-muted font-bold disabled:opacity-30"
          >
            −{p.customCupMl}
          </button>
          <button
            onClick={() => p.onChangeWaterDelta(p.customCupMl)}
            className="px-2.5 py-1 rounded-lg t-pill-soft font-bold"
          >
            +{p.customCupMl}
          </button>
        </div>
      </div>

      <div className="space-y-1.5">
        {p.dayFoods.map((f) => (
          <button
            key={f.id}
            onClick={() => p.onEditFood(f)}
            className="w-full t-card px-3.5 py-2.5 flex justify-between items-center text-xs active:scale-[0.99] transition"
          >
            <span className="min-w-0 pr-2 flex items-center gap-1.5">
              <span className="truncate">
                {f.name} · {f.grams}g
              </span>
              {(f.isSnack || f.mealType === 'snack' || f.source === 'snack_photo') && (
                <span
                  className="text-[9px] font-semibold px-1.5 py-0.5 rounded-full shrink-0"
                  style={{
                    backgroundColor: 'color-mix(in srgb, var(--t-carbs) 16%, transparent)',
                    color: 'var(--t-carbs)',
                  }}
                >
                  零食
                </span>
              )}
            </span>
            <span className="flex items-center gap-1.5 tabular-nums font-bold shrink-0">
              {f.calories}
              <Pencil className="w-3 h-3 opacity-45" />
            </span>
          </button>
        ))}
        {p.dayExercises.map((e) => (
          <div key={e.id} className="t-card px-3.5 py-2.5 flex justify-between items-center text-xs">
            <span className="truncate pr-2">{e.name} · {e.durationMin}分</span>
            <span className="tabular-nums font-bold" style={{ color: 'var(--t-protein)' }}>
              -{e.caloriesBurned}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

/* =====================================================================
 * 7 · 灵动双栏 (Twin Column Liquid Tube)
 * 左侧竖向 iOS 控制中心液态能量柱 + 右侧紧凑状态叠层 + 底部 5 餐快入口
 * ===================================================================== */
export const HorizonSplitLayout: React.FC<LayoutHomeProps> = (p) => {
  const sum = summarizeFoodLogs(p.dayFoods);
  const burned = p.dayExercises.reduce((s, e) => s + e.caloriesBurned, 0);
  const budget = p.targets.calories + burned;
  const rem = budget - sum.calories;
  const fillPct = Math.min(100, Math.round((sum.calories / Math.max(1, budget)) * 100));

  return (
    <div className="space-y-3">
      <MiniDateStrip
        variant="split_capsule"
        todayStr={p.todayStr}
        selectedDate={p.selectedDate}
        onChangeDate={p.onChangeDate}
        onOpenDateJump={p.onOpenDateJump}
      />

      {/* 左竖向液态能量柱 + 右 3 叠层 */}
      <div className="grid grid-cols-12 gap-2.5 items-stretch">
        {/* 左侧竖向液态玻璃能量柱 */}
        <button
          onClick={() => p.onOpenDietModal('search')}
          className="col-span-5 t-card relative overflow-hidden p-3.5 flex flex-col justify-between min-h-[238px] text-left active:scale-[0.98] transition"
        >
          <div
            className="absolute inset-x-0 bottom-0 transition-all duration-500 pointer-events-none"
            style={{
              height: `${Math.max(8, fillPct)}%`,
              background:
                rem < 0
                  ? 'linear-gradient(180deg, var(--t-danger-soft) 0%, transparent 100%)'
                  : 'linear-gradient(180deg, var(--t-accent-soft) 0%, transparent 100%)',
              borderTop: '1px solid var(--t-border)',
            }}
          />
          <div className="relative z-10 flex items-center justify-between text-[10px] opacity-65">
            <span>{rem < 0 ? '超出' : '剩余'}</span>
            <span className="tabular-nums font-bold">{fillPct}%</span>
          </div>

          <div className="relative z-10 tabular-nums my-auto">
            <div
              className="text-3xl font-black tracking-tight leading-none"
              style={{ color: rem < 0 ? 'var(--t-danger)' : 'var(--t-text-primary)' }}
            >
              {Math.abs(rem)}
            </div>
            <div className="text-[10px] opacity-55 mt-1">kcal</div>
          </div>

          <div className="relative z-10 space-y-0.5 text-[10px] tabular-nums opacity-70">
            <div>摄入 {sum.calories}</div>
            <div>消耗 {burned}</div>
          </div>
        </button>

        {/* 右侧 3 叠层模块 */}
        <div className="col-span-7 flex flex-col gap-2.5">
          {/* 营养素三色条 */}
          <div className="t-card p-3 space-y-2 tabular-nums">
            {[
              { k: '蛋白', v: sum.protein, t: p.targets.protein, c: 'var(--t-protein)' },
              { k: '碳水', v: sum.carbs, t: p.targets.carbs, c: 'var(--t-carbs)' },
              { k: '脂肪', v: sum.fat, t: p.targets.fat, c: 'var(--t-fat)' },
            ].map((m) => {
              const pct = Math.min(100, Math.round((m.v / Math.max(1, m.t)) * 100));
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
                      className="h-full rounded-full transition-all duration-300"
                      style={{ width: `${pct}%`, backgroundColor: m.c }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          {/* 饮水快速胶囊 */}
          <div className="t-card px-3 py-2.5 flex items-center justify-between gap-1.5">
            <button onClick={p.onOpenWaterModal} className="text-left tabular-nums min-w-0">
              <div className="text-[10px] opacity-55 flex items-center gap-1">
                <Droplets className="w-3 h-3" style={{ color: 'var(--t-water)' }} /> 饮水
              </div>
              <div className="text-sm font-extrabold truncate">{p.dayMetric.waterMl}ml</div>
            </button>
            <div className="flex items-center gap-1 shrink-0">
              <button
                onClick={() => p.onChangeWaterDelta(-p.customCupMl)}
                disabled={p.dayMetric.waterMl <= 0}
                className="w-7 h-7 rounded-xl t-card-muted flex items-center justify-center disabled:opacity-30"
              >
                <Minus className="w-3 h-3" />
              </button>
              <button
                onClick={() => p.onChangeWaterDelta(p.customCupMl)}
                className="w-7 h-7 rounded-xl t-btn-accent flex items-center justify-center"
              >
                <Plus className="w-3 h-3" />
              </button>
            </div>
          </div>

          {/* 睡眠、步数与如厕三格 */}
          <div className="grid grid-cols-3 gap-1.5 flex-1">
            <button onClick={p.onOpenSleepModal} className="t-card p-2 text-left flex flex-col justify-between">
              <span className="text-[10px] opacity-55 flex items-center gap-0.5">
                <Moon className="w-3 h-3" style={{ color: 'var(--t-sleep)' }} /> 睡眠
              </span>
              <span className="text-xs font-extrabold tabular-nums">
                {formatSleepCardValue(p)}
              </span>
            </button>
            <button onClick={p.onOpenStepsModal} className="t-card p-2 text-left flex flex-col justify-between">
              <span className="text-[10px] opacity-55 flex items-center gap-0.5">
                <Footprints className="w-3 h-3" style={{ color: 'var(--t-protein)' }} /> 步数
              </span>
              <span className="text-xs font-extrabold tabular-nums truncate">
                {p.dayMetric.steps ?? 0}
              </span>
            </button>
            <button onClick={p.onOpenToiletModal} className="t-card p-2 text-left flex flex-col justify-between">
              <span className="text-[10px] opacity-55 flex items-center gap-0.5">
                <Leaf className="w-3 h-3" style={{ color: 'var(--t-carbs)' }} /> 如厕
              </span>
              <span className="text-xs font-extrabold tabular-nums">
                {p.dayMetric.urinationCount ?? 0}/{p.dayMetric.bowelLogs?.length ?? 0}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* 底部 5 餐横向胶囊条 */}
      <div className="t-card p-2.5 grid grid-cols-5 gap-1 text-center">
        {(
          [
            ['breakfast', '早餐'],
            ['lunch', '午餐'],
            ['dinner', '晚餐'],
            ['snack', '加餐'],
            ['late_night', '宵夜'],
          ] as Array<[MealType, string]>
        ).map(([mt, label]) => {
          const c = p.dayFoods.filter((f) => f.mealType === mt).reduce((s, f) => s + f.calories, 0);
          return (
            <button
              key={mt}
              onClick={() => p.onOpenDietModal('search', mt)}
              className="py-2 rounded-xl t-card-muted active:scale-95 transition"
            >
              <div className="text-[11px] font-bold">{label}</div>
              <div className="text-[10px] tabular-nums opacity-55 mt-0.5">{c}</div>
            </button>
          );
        })}
      </div>
    </div>
  );
};

/* =====================================================================
 * 8 · 表盘矩阵 (Cockpit Arc Dial + 3×2 Widget Matrix)
 * 顶部 180° 半圆弧表盘 + 中部 3×2 液态方格矩阵 + 底部快捷餐食编辑胶囊
 * ===================================================================== */
export const CardStackLayout: React.FC<LayoutHomeProps> = (p) => {
  const sum = summarizeFoodLogs(p.dayFoods);
  const burned = p.dayExercises.reduce((s, e) => s + e.caloriesBurned, 0);
  const budget = p.targets.calories + burned;
  const rem = budget - sum.calories;
  const pct = Math.min(1, sum.calories / Math.max(1, budget));

  // 半圆弧参数 (r=74, 半圆周长 = π * 74 ≈ 232.48)
  const arcLen = Math.PI * 74;

  return (
    <div className="space-y-3.5">
      <MiniDateStrip
        variant="cockpit_bar"
        todayStr={p.todayStr}
        selectedDate={p.selectedDate}
        onChangeDate={p.onChangeDate}
        onOpenDateJump={p.onOpenDateJump}
      />

      {/* 180° 半圆弧驾驶舱表盘 */}
      <section className="t-card px-4 pt-4 pb-3.5 flex flex-col items-center">
        <div className="relative w-52 h-28 flex items-end justify-center">
          <svg viewBox="0 0 180 100" className="w-52 h-28 overflow-visible">
            <path
              d="M 16 90 A 74 74 0 0 1 164 90"
              fill="none"
              stroke="var(--t-card-muted)"
              strokeWidth="12"
              strokeLinecap="round"
            />
            <path
              d="M 16 90 A 74 74 0 0 1 164 90"
              fill="none"
              stroke={rem < 0 ? 'var(--t-danger)' : 'var(--t-accent)'}
              strokeWidth="12"
              strokeLinecap="round"
              strokeDasharray={arcLen}
              strokeDashoffset={arcLen * (1 - pct)}
              className="transition-all duration-500"
            />
          </svg>
          <div className="absolute bottom-1 flex flex-col items-center tabular-nums">
            <span className="text-[10px] opacity-55">{rem < 0 ? '超出 kcal' : '剩余 kcal'}</span>
            <span
              className="text-3xl font-black leading-none mt-0.5"
              style={{ color: rem < 0 ? 'var(--t-danger)' : 'var(--t-text-primary)' }}
            >
              {Math.abs(rem)}
            </span>
          </div>
        </div>

        <div
          className="w-full grid grid-cols-3 gap-2 pt-3 mt-2 text-center tabular-nums text-[11px]"
          style={{ borderTop: '1px solid var(--t-border)' }}
        >
          {[
            { k: '蛋白', v: sum.protein, t: p.targets.protein, c: 'var(--t-protein)' },
            { k: '碳水', v: sum.carbs, t: p.targets.carbs, c: 'var(--t-carbs)' },
            { k: '脂肪', v: sum.fat, t: p.targets.fat, c: 'var(--t-fat)' },
          ].map((m) => (
            <div key={m.k}>
              <span className="opacity-55 mr-1">{m.k}</span>
              <b style={{ color: m.c }}>{m.v}</b>
              <span className="opacity-45 text-[10px]">/{m.t}</span>
            </div>
          ))}
        </div>
      </section>

      {/* 3×2 液态方格矩阵 */}
      <div className="grid grid-cols-3 gap-2">
        <button
          onClick={() => p.onOpenDietModal('scan')}
          className="t-btn-accent rounded-3xl p-3 aspect-square flex flex-col justify-between text-left active:scale-95 transition"
        >
          <Camera className="w-4 h-4" />
          <div>
            <div className="text-xs font-extrabold">拍照识食</div>
            <div className="text-[10px] opacity-75 mt-0.5">{p.dayFoods.length} 项记录</div>
          </div>
        </button>

        <div className="t-card p-3 aspect-square flex flex-col justify-between">
          <button onClick={p.onOpenWaterModal} className="flex items-center justify-between">
            <Droplets className="w-4 h-4" style={{ color: 'var(--t-water)' }} />
            <span className="text-[10px] opacity-55">饮水</span>
          </button>
          <button onClick={p.onOpenWaterModal} className="text-left text-base font-black tabular-nums leading-tight">
            {p.dayMetric.waterMl}
            <span className="text-[10px] font-normal opacity-55 ml-0.5">ml</span>
          </button>
          <div className="flex gap-1">
            <button
              onClick={() => p.onChangeWaterDelta(-p.customCupMl)}
              disabled={p.dayMetric.waterMl <= 0}
              className="flex-1 py-0.5 rounded-lg t-card-muted text-[10px] font-bold disabled:opacity-30"
            >
              −
            </button>
            <button
              onClick={() => p.onChangeWaterDelta(p.customCupMl)}
              className="flex-1 py-0.5 rounded-lg t-pill-soft text-[10px] font-bold"
            >
              +
            </button>
          </div>
        </div>

        <button
          onClick={p.onOpenSleepModal}
          className="t-card p-3 aspect-square flex flex-col justify-between text-left active:scale-95 transition"
        >
          <Moon className="w-4 h-4" style={{ color: 'var(--t-sleep)' }} />
          <div className="tabular-nums">
            <div className="text-base font-black leading-tight">
              {formatSleepCardValue(p)}
            </div>
            <div className="text-[10px] opacity-55 mt-0.5">睡眠</div>
          </div>
        </button>

        <button
          onClick={p.onOpenStepsModal}
          className="t-card p-3 aspect-square flex flex-col justify-between text-left active:scale-95 transition"
        >
          <Footprints className="w-4 h-4" style={{ color: 'var(--t-protein)' }} />
          <div className="tabular-nums">
            <div className="text-base font-black leading-tight truncate">
              {(p.dayMetric.steps ?? 0).toLocaleString()}
            </div>
            <div className="text-[10px] opacity-55 mt-0.5">今日步数</div>
          </div>
        </button>

        <button
          onClick={() => p.onOpenDietModal('search', 'late_night')}
          className="t-card p-3 aspect-square flex flex-col justify-between text-left active:scale-95 transition"
        >
          <Clock className="w-4 h-4 opacity-70" />
          <div className="tabular-nums">
            <div className="text-base font-black leading-tight">
              {p.lateNightAdvice.usedNights}/{p.lateNightAdvice.recommendedMaxNights}
            </div>
            <div className="text-[10px] opacity-55 mt-0.5">本月宵夜</div>
          </div>
        </button>

        <button
          onClick={p.onOpenToiletModal}
          className="t-card p-3 aspect-square flex flex-col justify-between text-left active:scale-95 transition"
        >
          <Leaf className="w-4 h-4" style={{ color: 'var(--t-carbs)' }} />
          <div className="tabular-nums">
            <div className="text-base font-black leading-tight">
              {p.dayMetric.urinationCount ?? 0}/{p.dayMetric.bowelLogs?.length ?? 0}
            </div>
            <div className="text-[10px] opacity-55 mt-0.5">如厕节律</div>
          </div>
        </button>
      </div>

      {/* 今日餐食快捷胶囊（点击直接修改时间与克重） */}
      {p.dayFoods.length > 0 && (
        <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
          {p.dayFoods.map((f) => (
            <button
              key={f.id}
              onClick={() => p.onEditFood(f)}
              className="shrink-0 t-card px-3 py-1.5 text-[11px] flex items-center gap-1.5 tabular-nums active:scale-95 transition"
            >
              <span className="opacity-50">{f.time}</span>
              <span className="font-bold">{f.name}</span>
              {(f.isSnack || f.mealType === 'snack' || f.source === 'snack_photo') && (
                <span
                  className="text-[9px] font-semibold px-1.5 py-0.5 rounded-full shrink-0"
                  style={{
                    backgroundColor: 'color-mix(in srgb, var(--t-carbs) 16%, transparent)',
                    color: 'var(--t-carbs)',
                  }}
                >
                  零食
                </span>
              )}
              <span className="opacity-65">{f.calories}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

/* =====================================================================
 * 9 · 素简清单 (Zen List) — 新增架构
 * 零多余卡片与装饰，纯细线行清单，点击任意行直接录入
 * ===================================================================== */
export const ZenListLayout: React.FC<LayoutHomeProps> = (p) => {
  const sum = summarizeFoodLogs(p.dayFoods);
  const burned = p.dayExercises.reduce((s, e) => s + e.caloriesBurned, 0);
  const budget = p.targets.calories + burned;

  const rows: Array<{
    label: string;
    value: string;
    onClick?: () => void;
    water?: boolean;
  }> = [
    { label: '热量', value: `${sum.calories} / ${budget} kcal`, onClick: () => p.onOpenDietModal('search') },
    { label: '蛋白质', value: `${sum.protein} / ${p.targets.protein} g`, onClick: () => p.onOpenDietModal('search') },
    { label: '碳水', value: `${sum.carbs} / ${p.targets.carbs} g`, onClick: () => p.onOpenDietModal('search') },
    { label: '脂肪', value: `${sum.fat} / ${p.targets.fat} g`, onClick: () => p.onOpenDietModal('search') },
    { label: '饮水', value: `${p.dayMetric.waterMl} / ${p.targets.waterMl} ml`, water: true },
    {
      label: '睡眠',
      value: (() => {
        const hasActivePending =
          p.selectedDate === p.todayStr &&
          Boolean(p.pendingSleep) &&
          isPendingSleepActiveForDate(p.pendingSleep, p.selectedDate);
        const napSum = summarizeDayNaps(p.dayMetric.napLogs);
        if (hasActivePending && p.pendingSleep?.kind === 'nap') {
          return `小睡中 ${p.pendingSleep.bedTime} · 待醒来`;
        }
        if (p.dayMetric.sleepHours) {
          const parts = [`${p.dayMetric.sleepHours} h`];
          if (p.dayMetric.sleepQuality) parts.push(p.dayMetric.sleepQuality);
          if (napSum.count > 0) parts.push(`小睡 ${napSum.totalMin}分`);
          return parts.join(' · ');
        }
        if (hasActivePending && p.pendingSleep) {
          return `已入睡 ${p.pendingSleep.bedTime} · 待起床`;
        }
        if (napSum.count > 0) {
          return `小睡 ${napSum.totalMin}分（${napSum.count}次）`;
        }
        return `未记录（${p.targets.sleepMinH}-${p.targets.sleepMaxH}h）`;
      })(),
      onClick: p.onOpenSleepModal,
    },
    { label: '运动', value: `${burned} kcal（${p.dayExercises.length}项）`, onClick: p.onOpenExerciseModal },
    {
      label: '步数',
      value: `${(p.dayMetric.steps ?? 0).toLocaleString()} / ${p.recommendedSteps.toLocaleString()} 步`,
      onClick: p.onOpenStepsModal,
    },
    {
      label: '如厕节律',
      value: `排尿 ${p.dayMetric.urinationCount ?? 0} 次 · 排便 ${p.dayMetric.bowelLogs?.length ?? 0} 次`,
      onClick: p.onOpenToiletModal,
    },
    {
      label: '本月宵夜',
      value: `${p.lateNightAdvice.usedNights} / ${p.lateNightAdvice.recommendedMaxNights} 次`,
      onClick: () => p.onOpenDietModal('search', 'late_night'),
    },
  ];

  return (
    <div className="space-y-4">
      <MiniDateStrip
        variant="zen_text"
        todayStr={p.todayStr}
        selectedDate={p.selectedDate}
        onChangeDate={p.onChangeDate}
        onOpenDateJump={p.onOpenDateJump}
      />

      <div
        className="divide-y tabular-nums"
        style={{
          borderTop: '1.5px solid var(--t-text-primary)',
          borderBottom: '1.5px solid var(--t-text-primary)',
          borderColor: 'var(--t-border)',
        }}
      >
        {rows.map((r) => (
          <div key={r.label} className="py-3 flex items-center justify-between text-xs" style={{ borderColor: 'var(--t-border)' }}>
            <button
              onClick={r.water ? p.onOpenWaterModal : r.onClick}
              className="font-semibold opacity-70 text-left"
            >
              {r.label}
            </button>

            {r.water ? (
              <div className="flex items-center gap-1.5">
                <button onClick={p.onOpenWaterModal} className="font-bold underline decoration-dotted">
                  {r.value}
                </button>
                <button
                  onClick={() => p.onChangeWaterDelta(-p.customCupMl)}
                  disabled={p.dayMetric.waterMl <= 0}
                  className="px-2 py-0.5 rounded t-card-muted font-bold disabled:opacity-25"
                >
                  −
                </button>
                <button onClick={() => p.onChangeWaterDelta(p.customCupMl)} className="px-2 py-0.5 rounded t-btn-accent font-bold">
                  +
                </button>
              </div>
            ) : (
              <button onClick={r.onClick} className="font-bold">
                {r.value}
              </button>
            )}
          </div>
        ))}
      </div>

      <div className="grid grid-cols-3 gap-2">
        <button onClick={() => p.onOpenDietModal('scan')} className="py-2.5 rounded-xl t-btn-accent text-xs font-bold flex items-center justify-center gap-1">
          <Camera className="w-3.5 h-3.5" /> 拍照识食
        </button>
        <button onClick={p.onOpenWaterModal} className="py-2.5 rounded-xl t-card text-xs font-bold">
          拍水记录
        </button>
        <button onClick={p.onOpenSleepModal} className="py-2.5 rounded-xl t-card text-xs font-bold">
          睡眠监控
        </button>
      </div>
    </div>
  );
};
