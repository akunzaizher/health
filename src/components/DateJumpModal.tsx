import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Calendar, ChevronDown, ChevronLeft, ChevronRight } from 'lucide-react';
import { GestureSheet } from './GestureSheet';
import { useModalBackLayer } from '../utils/modalBackStack';
import { dampElasticPull } from '../utils/elasticScrollMath';
import {
  attachGestureInterruptGuards,
  findTouchById,
  shouldEndPrimaryTouch,
} from '../utils/touchTracking';

export type DateRecordLevel = 1 | 2 | 3;

interface DateJumpModalProps {
  isOpen: boolean;
  todayStr: string;
  selectedDate: string;
  /** 存在记录的日期及丰富度等级（1=单维记录，2=双维记录，3=多维记录），用于整格柔和液态底色分层 */
  recordedDateLevels?: ReadonlyMap<string, DateRecordLevel>;
  onSelectDate: (dateStr: string) => void;
  onClose: () => void;
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];
const MIN_YEAR = 1970;
const YEARS_PER_PAGE = 12;

type PanelMode = 'days' | 'years' | 'months';

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function getYearPageEnd(targetYear: number, maxYear: number): number {
  const clamped = Math.max(MIN_YEAR, Math.min(maxYear, targetYear));
  const pagesBack = Math.floor((maxYear - clamped) / YEARS_PER_PAGE);
  return Math.max(MIN_YEAR + YEARS_PER_PAGE - 1, maxYear - pagesBack * YEARS_PER_PAGE);
}

/**
 * 方案 1 + 标记方案 B 选择日期弹窗：
 * - 单一顶栏导航条合并年月（零重复标题），无滚轮：点年份展开 3×4 年份分页矩阵，点月份展开 3×4 月份矩阵；
 * - 日历与年份矩阵均支持 120Hz GPU 跟手左右滑动翻页；
 * - 有数据日期采用整格柔和液态强调底色并按记录丰富度微微分层，无数据日期保持清透无底框。
 */
export const DateJumpModal: React.FC<DateJumpModalProps> = ({
  isOpen,
  todayStr,
  selectedDate,
  recordedDateLevels,
  onSelectDate,
  onClose,
}) => {
  const [todayY, todayM] = todayStr.split('-').map(Number);
  const [selY, selM] = selectedDate.split('-').map(Number);

  const [viewYear, setViewYear] = useState(selY || todayY);
  const [viewMonth, setViewMonth] = useState(selM || todayM);
  const [panelMode, setPanelMode] = useState<PanelMode>('days');
  const [yearPageEnd, setYearPageEnd] = useState(() => getYearPageEnd(selY || todayY, todayY));

  const sheetDismissRef = useRef<(() => void) | null>(null);
  const swipeAreaRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const initY = selY || todayY;
    const initM = selM || todayM;
    setViewYear(initY);
    setViewMonth(initM);
    setYearPageEnd(getYearPageEnd(initY, todayY));
    setPanelMode('days');
  }, [isOpen, selY, selM, todayY, todayM]);

  // 聚合有数据的年份与年月，在矩阵视图中也提供轻量液态提示
  const { recordedYears, recordedYearMonths } = useMemo(() => {
    const years = new Set<number>();
    const ym = new Set<string>();
    if (recordedDateLevels) {
      recordedDateLevels.forEach((level, iso) => {
        if (level > 0 && iso.length >= 7) {
          years.add(Number(iso.slice(0, 4)));
          ym.add(iso.slice(0, 7));
        }
      });
    }
    return { recordedYears: years, recordedYearMonths: ym };
  }, [recordedDateLevels]);

  const calendarCells = useMemo(() => {
    const firstWeekday = new Date(viewYear, viewMonth - 1, 1).getDay();
    const totalDays = new Date(viewYear, viewMonth, 0).getDate();
    const cells: Array<{ day: number; iso: string } | null> = [];
    for (let i = 0; i < firstWeekday; i++) cells.push(null);
    for (let day = 1; day <= totalDays; day++) {
      const iso = `${viewYear}-${pad2(viewMonth)}-${pad2(day)}`;
      cells.push({ day, iso });
    }
    return cells;
  }, [viewYear, viewMonth]);

  const yearGrid = useMemo(() => {
    const end = Math.min(todayY, Math.max(MIN_YEAR, yearPageEnd));
    const start = Math.max(MIN_YEAR, end - YEARS_PER_PAGE + 1);
    const list: number[] = [];
    for (let y = start; y <= end; y++) list.push(y);
    return list;
  }, [yearPageEnd, todayY]);

  const yearPageStart = yearGrid[0] ?? MIN_YEAR;
  const yearPageLast = yearGrid[yearGrid.length - 1] ?? todayY;

  const isPrevDisabled =
    panelMode === 'days'
      ? viewYear <= MIN_YEAR && viewMonth <= 1
      : panelMode === 'months'
        ? viewYear <= MIN_YEAR
        : yearPageStart <= MIN_YEAR;

  const isNextDisabled =
    panelMode === 'days'
      ? viewYear > todayY || (viewYear === todayY && viewMonth >= todayM)
      : panelMode === 'months'
        ? viewYear >= todayY
        : yearPageLast >= todayY;

  const stepPageRef = useRef<(dir: -1 | 1) => void>(() => {});
  stepPageRef.current = (dir: -1 | 1) => {
    if (dir === -1 && isPrevDisabled) return;
    if (dir === 1 && isNextDisabled) return;

    if (panelMode === 'days') {
      if (dir === -1) {
        if (viewMonth === 1) {
          setViewYear((y) => Math.max(MIN_YEAR, y - 1));
          setViewMonth(12);
        } else {
          setViewMonth((m) => m - 1);
        }
      } else {
        if (viewMonth === 12) {
          setViewYear((y) => Math.min(todayY, y + 1));
          setViewMonth(1);
        } else {
          setViewMonth((m) => m + 1);
        }
      }
      return;
    }

    if (panelMode === 'months') {
      const nextY = Math.max(MIN_YEAR, Math.min(todayY, viewYear + dir));
      setViewYear(nextY);
      if (nextY === todayY && viewMonth > todayM) {
        setViewMonth(todayM);
      }
      return;
    }

    // panelMode === 'years'
    if (dir === -1) {
      setYearPageEnd((end) => Math.max(MIN_YEAR + YEARS_PER_PAGE - 1, end - YEARS_PER_PAGE));
    } else {
      setYearPageEnd((end) => Math.min(todayY, end + YEARS_PER_PAGE));
    }
  };

  const boundsRef = useRef({ prevDisabled: isPrevDisabled, nextDisabled: isNextDisabled });
  boundsRef.current = { prevDisabled: isPrevDisabled, nextDisabled: isNextDisabled };

  // 日历与年份/月份矩阵统一支持 120Hz 跟手左右滑动翻页
  useEffect(() => {
    const el = swipeAreaRef.current;
    if (!isOpen || !el) return;

    let startX = 0;
    let startY = 0;
    let startTs = 0;
    let lastX = 0;
    let lastTs = 0;
    let mode: 'idle' | 'pending' | 'horizontal' | 'vertical' = 'idle';
    let activeTouchId: number | null = null;
    let offsetX = 0;
    let rafId: number | null = null;
    let settleTimer: number | null = null;

    const clearPending = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      if (settleTimer !== null) {
        window.clearTimeout(settleTimer);
        settleTimer = null;
      }
    };

    const resetTransform = () => {
      el.style.transition = '';
      el.style.transform = '';
      el.style.opacity = '';
      el.style.willChange = 'auto';
    };

    const onTouchStart = (e: TouchEvent) => {
      if (activeTouchId !== null) return;
      if (e.touches.length !== 1) return;
      clearPending();
      const t = e.touches[0];
      activeTouchId = t.identifier;
      startX = t.clientX;
      startY = t.clientY;
      startTs = performance.now();
      lastX = startX;
      lastTs = startTs;
      offsetX = 0;
      mode = 'pending';
    };

    const onTouchMove = (e: TouchEvent) => {
      if (activeTouchId === null || mode === 'idle' || mode === 'vertical') return;
      const t = findTouchById(e.touches, activeTouchId);
      if (!t) {
        if (e.touches.length === 0) finishSwipe(true);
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
        if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.2) {
          mode = 'horizontal';
        } else {
          return;
        }
      }

      if (e.cancelable) e.preventDefault();
      lastX = curX;
      lastTs = performance.now();

      const hitBoundary =
        (dx > 0 && boundsRef.current.prevDisabled) ||
        (dx < 0 && boundsRef.current.nextDisabled);
      offsetX = hitBoundary ? dampElasticPull(dx) * 0.45 : Math.max(-130, Math.min(130, dx));

      if (rafId === null) {
        rafId = requestAnimationFrame(() => {
          rafId = null;
          if (mode === 'horizontal') {
            el.style.willChange = 'transform';
            el.style.transition = 'none';
            el.style.transform = `translate3d(${offsetX.toFixed(1)}px, 0, 0)`;
          }
        });
      }
    };

    const finishSwipe = (cancelled: boolean) => {
      activeTouchId = null;
      if (mode !== 'horizontal') {
        mode = 'idle';
        return;
      }
      mode = 'idle';
      clearPending();

      const dt = Math.max(16, lastTs - startTs);
      const velX = (lastX - startX) / dt;
      const wantsPrev = !cancelled && (offsetX > 48 || (offsetX > 22 && velX > 0.35));
      const wantsNext = !cancelled && (offsetX < -48 || (offsetX < -22 && velX < -0.35));

      if (wantsPrev && !boundsRef.current.prevDisabled) {
        stepPageRef.current(-1);
        el.style.transition = 'none';
        el.style.transform = 'translate3d(-24px, 0, 0)';
        el.style.opacity = '0.72';
        void el.offsetWidth;
        el.style.transition =
          'transform 200ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease-out';
        el.style.transform = 'translate3d(0, 0, 0)';
        el.style.opacity = '1';
      } else if (wantsNext && !boundsRef.current.nextDisabled) {
        stepPageRef.current(1);
        el.style.transition = 'none';
        el.style.transform = 'translate3d(24px, 0, 0)';
        el.style.opacity = '0.72';
        void el.offsetWidth;
        el.style.transition =
          'transform 200ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease-out';
        el.style.transform = 'translate3d(0, 0, 0)';
        el.style.opacity = '1';
      } else {
        el.style.transition = 'transform 200ms cubic-bezier(0.22, 1, 0.36, 1)';
        el.style.transform = 'translate3d(0, 0, 0)';
      }

      settleTimer = window.setTimeout(() => {
        settleTimer = null;
        resetTransform();
      }, 210);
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

    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('touchend', onTouchEnd, { passive: true });
    el.addEventListener('touchcancel', onTouchCancel, { passive: true });

    return () => {
      detachInterrupt();
      clearPending();
      resetTransform();
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('touchend', onTouchEnd);
      el.removeEventListener('touchcancel', onTouchCancel);
    };
  }, [isOpen]);

  useModalBackLayer(
    isOpen,
    () => (sheetDismissRef.current ? sheetDismissRef.current() : onClose()),
    'date-jump-modal'
  );
  useModalBackLayer(isOpen && panelMode !== 'days', () => setPanelMode('days'), 'date-jump-matrix');

  if (!isOpen) return null;

  const commitDate = (iso: string) => {
    onSelectDate(iso);
    if (sheetDismissRef.current) {
      sheetDismissRef.current();
    } else {
      onClose();
    }
  };

  const openYearsMatrix = () => {
    setYearPageEnd(getYearPageEnd(viewYear, todayY));
    setPanelMode((prev) => (prev === 'years' ? 'days' : 'years'));
  };

  const openMonthsMatrix = () => {
    setPanelMode((prev) => (prev === 'months' ? 'days' : 'months'));
  };

  const handleSelectYear = (y: number) => {
    setViewYear(y);
    if (y === todayY && viewMonth > todayM) {
      setViewMonth(todayM);
    }
    setPanelMode('months');
  };

  const handleSelectMonth = (m: number) => {
    setViewMonth(m);
    setPanelMode('days');
  };

  const showBackToToday =
    selectedDate !== todayStr ||
    viewYear !== todayY ||
    viewMonth !== todayM ||
    panelMode !== 'days';

  const handleBackToToday = () => {
    if (selectedDate !== todayStr) {
      commitDate(todayStr);
      return;
    }
    setViewYear(todayY);
    setViewMonth(todayM);
    setYearPageEnd(getYearPageEnd(todayY, todayY));
    setPanelMode('days');
  };

  // 标记方案 A：有数据日期数字外围精致细描边环（按记录维度丰富度微微加深环色，内部清透无底色）
  const getRecordedRingStyle = (level: number): React.CSSProperties | undefined => {
    if (level === 1) {
      return {
        boxShadow: 'inset 0 0 0 1.4px color-mix(in srgb, var(--t-accent) 46%, transparent)',
        fontWeight: 700,
      };
    }
    if (level === 2) {
      return {
        boxShadow: 'inset 0 0 0 1.5px color-mix(in srgb, var(--t-accent) 70%, transparent)',
        fontWeight: 700,
      };
    }
    if (level >= 3) {
      return {
        boxShadow: 'inset 0 0 0 1.6px var(--t-accent)',
        fontWeight: 800,
      };
    }
    return undefined;
  };

  return (
    <GestureSheet
      isOpen={isOpen}
      onClose={onClose}
      dismissRef={sheetDismissRef}
      pullToDismiss="none"
      closeOnBackdrop
      registerBackLayer={false}
      sheetClassName="w-full max-w-md rounded-t-3xl sm:rounded-3xl p-4 space-y-3 t-modal-glass"
    >
      {/* 顶栏：标题 + 智能「回今日」按钮（仅在切离今日/本月或进入矩阵视图时出现） */}
      <div
        className="flex items-center justify-between gap-2 pb-2.5"
        style={{ borderBottom: '1px solid var(--t-border)' }}
      >
        <span className="text-sm font-bold flex items-center gap-1.5">
          <Calendar className="w-4 h-4" style={{ color: 'var(--t-accent)' }} />
          选择日期
        </span>
        <div className="flex items-center gap-1.5">
          {showBackToToday && (
            <button
              type="button"
              onClick={handleBackToToday}
              className="px-2.5 py-1 rounded-full t-pill-soft text-[11px] font-bold active:scale-95 transition"
            >
              回今日
            </button>
          )}
          {panelMode !== 'days' && (
            <button
              type="button"
              onClick={() => setPanelMode('days')}
              className="px-2.5 py-1 rounded-full t-card-muted text-[11px] font-bold active:scale-95 transition"
            >
              日历
            </button>
          )}
        </div>
      </div>

      {/* 单一居中年月/十年切换栏（合并重复年月显示，点年进年份矩阵、点月进月份矩阵） */}
      <div className="flex items-center justify-between px-0.5 tabular-nums">
        <button
          type="button"
          onClick={() => stepPageRef.current(-1)}
          disabled={isPrevDisabled}
          className="w-8 h-8 rounded-full t-card-muted flex items-center justify-center disabled:opacity-25 active:scale-90 transition"
          aria-label={panelMode === 'years' ? '上一页年份' : panelMode === 'months' ? '上一年' : '上个月'}
        >
          <ChevronLeft className="w-4 h-4" />
        </button>

        {panelMode === 'years' ? (
          <span className="text-xs font-extrabold tracking-wide px-2">
            {yearPageStart} – {yearPageLast} 年
          </span>
        ) : (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={openYearsMatrix}
              className={`px-3 py-1.5 rounded-full text-xs font-bold inline-flex items-center gap-1 active:scale-95 transition ${
                panelMode === 'months' ? 't-pill-soft' : 't-card-muted'
              }`}
            >
              <span>{viewYear}年</span>
              <ChevronDown className="w-3 h-3 opacity-60" />
            </button>
            {panelMode === 'days' && (
              <button
                type="button"
                onClick={openMonthsMatrix}
                className="px-3 py-1.5 rounded-full t-card-muted text-xs font-bold inline-flex items-center gap-1 active:scale-95 transition"
              >
                <span>{viewMonth}月</span>
                <ChevronDown className="w-3 h-3 opacity-60" />
              </button>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => stepPageRef.current(1)}
          disabled={isNextDisabled}
          className="w-8 h-8 rounded-full t-card-muted flex items-center justify-center disabled:opacity-25 active:scale-90 transition"
          aria-label={panelMode === 'years' ? '下一页年份' : panelMode === 'months' ? '下一年' : '下个月'}
        >
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>

      {/* 固定高度内容区：日历网格 ↔ 3×4 年份矩阵 ↔ 3×4 月份矩阵 */}
      <div
        ref={swipeAreaRef}
        data-no-sheet-drag="true"
        className="min-h-[244px] flex flex-col justify-start overflow-hidden"
      >
        {panelMode === 'years' && (
          <div className="grid grid-cols-3 gap-2 pt-1 tabular-nums">
            {yearGrid.map((y) => {
              const isCurrent = y === viewYear;
              const hasData = recordedYears.has(y);
              return (
                <button
                  key={y}
                  type="button"
                  onClick={() => handleSelectYear(y)}
                  className={`h-12 rounded-2xl text-xs font-bold flex items-center justify-center transition active:scale-95 ${
                    isCurrent ? 't-btn-accent shadow-sm' : 't-card-muted'
                  }`}
                  style={
                    !isCurrent && hasData
                      ? {
                          boxShadow:
                            'inset 0 0 0 1.4px color-mix(in srgb, var(--t-accent) 60%, transparent)',
                        }
                      : undefined
                  }
                >
                  {y}年
                </button>
              );
            })}
          </div>
        )}

        {panelMode === 'months' && (
          <div className="grid grid-cols-3 gap-2 pt-1 tabular-nums">
            {Array.from({ length: 12 }, (_, idx) => idx + 1).map((m) => {
              const disabled = viewYear > todayY || (viewYear === todayY && m > todayM);
              const isCurrent = m === viewMonth && !disabled;
              const ymKey = `${viewYear}-${pad2(m)}`;
              const hasData = !disabled && recordedYearMonths.has(ymKey);
              return (
                <button
                  key={m}
                  type="button"
                  disabled={disabled}
                  onClick={() => handleSelectMonth(m)}
                  className={`h-12 rounded-2xl text-xs font-bold flex items-center justify-center transition ${
                    disabled
                      ? 'opacity-25 cursor-not-allowed'
                      : isCurrent
                        ? 't-btn-accent shadow-sm'
                        : 't-card-muted active:scale-95'
                  }`}
                  style={
                    !disabled && !isCurrent && hasData
                      ? {
                          boxShadow:
                            'inset 0 0 0 1.4px color-mix(in srgb, var(--t-accent) 60%, transparent)',
                        }
                      : undefined
                  }
                >
                  {m}月
                </button>
              );
            })}
          </div>
        )}

        {panelMode === 'days' && (
          <div className="space-y-1.5">
            {/* 星期行 */}
            <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold opacity-50">
              {WEEKDAYS.map((w) => (
                <div key={w} className="py-1">
                  {w}
                </div>
              ))}
            </div>

            {/* 日期网格（标记方案 A：有数据日期外围轻量细环，无数据清透纯数字） */}
            <div className="grid grid-cols-7 gap-y-1.5 gap-x-1 text-center tabular-nums">
              {calendarCells.map((cell, idx) => {
                if (!cell) return <div key={`empty-${idx}`} className="h-9" />;
                const isFuture = cell.iso > todayStr;
                const isSelected = cell.iso === selectedDate;
                const isToday = cell.iso === todayStr;
                const level = !isFuture ? (recordedDateLevels?.get(cell.iso) ?? 0) : 0;
                const ringStyle = !isFuture && !isSelected ? getRecordedRingStyle(level) : undefined;
                const todayHintStyle: React.CSSProperties | undefined =
                  isToday && !isSelected
                    ? {
                        backgroundColor: 'var(--t-accent-soft)',
                        color: 'var(--t-accent-soft-text)',
                        fontWeight: 800,
                      }
                    : undefined;

                return (
                  <button
                    key={cell.iso}
                    type="button"
                    disabled={isFuture}
                    onClick={() => commitDate(cell.iso)}
                    className={`w-9 h-9 mx-auto rounded-full text-xs flex items-center justify-center transition ${
                      isFuture
                        ? 'opacity-25 cursor-not-allowed'
                        : isSelected
                          ? 't-btn-accent font-extrabold shadow-sm'
                          : level > 0 || isToday
                            ? 'active:scale-95'
                            : 'font-semibold opacity-80 hover:opacity-100 active:scale-95'
                    }`}
                    style={
                      !isFuture && !isSelected
                        ? { ...todayHintStyle, ...ringStyle }
                        : undefined
                    }
                  >
                    {cell.day}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </GestureSheet>
  );
};
