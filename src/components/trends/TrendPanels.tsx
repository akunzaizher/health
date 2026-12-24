import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ArrowUpRight,
  Calendar,
  Droplets,
  Flame,
  Footprints,
  Moon,
  Plus,
  Scale,
  Sparkles,
  Trash2,
  TrendingDown,
  TrendingUp,
  Utensils,
} from 'lucide-react';
import type {
  DailyBodyMetric,
  DailyTargets,
  PendingScaleReading,
  SleepQuality,
  UserProfile,
} from '../../types/health';
import { PendingScaleStrip } from '../PendingScaleStrip';
import {
  computeWeightMovingAverage,
  formatShortDate,
  getLastNDates,
  round1,
} from '../../utils/nutrition';
import { SegmentedControl } from '../SegmentedControl';
import { afterNextVsync } from '../../services/vsyncScheduler';
import {
  attachGestureInterruptGuards,
  findTouchById,
  shouldEndPrimaryTouch,
} from '../../utils/touchTracking';

import {
  BODY_METRIC_TABS,
  buildTrendsAnalytics,
  formatCircularMin,
  stepBodyMetricTab,
  timeStrToCircularMin,
  type BodyMetricTab,
  type DayAggregate,
  type TrendsAnalytics,
} from '../../utils/trendsAnalytics';
export {
  BODY_METRIC_TABS,
  buildTrendsAnalytics,
  formatCircularMin,
  stepBodyMetricTab,
  timeStrToCircularMin,
  type BodyMetricTab,
  type DayAggregate,
  type TrendsAnalytics,
};

/* ==================== 1. 重构：体重与体态趋势面板 ==================== */

type PeriodSpan = 7 | 14 | 30;

const BODY_TREND_PERIOD_STORAGE_KEY = 'vitallite_body_trend_period_v1';

function loadSavedBodyPeriod(): PeriodSpan {
  try {
    const raw = window.localStorage.getItem(BODY_TREND_PERIOD_STORAGE_KEY);
    if (raw === '7') return 7;
    if (raw === '30') return 30;
    if (raw === '14') return 14;
  } catch {
    // 忽略存储读取异常
  }
  return 14;
}

function saveBodyPeriod(p: PeriodSpan): void {
  try {
    window.localStorage.setItem(BODY_TREND_PERIOD_STORAGE_KEY, String(p));
  } catch {
    // 忽略存储写入异常
  }
}

export const BodyTrendPanel: React.FC<{
  todayStr: string;
  profile: UserProfile;
  bodyMetrics: Record<string, DailyBodyMetric>;
  pendingScaleReadings?: PendingScaleReading[];
  onQuickRecordWeight: () => void;
  onQuickRecordMetric?: (kind: 'weight' | 'fat' | 'waist') => void;
  onDeleteScaleEntry?: (dateStr: string, entryId: string) => void;
  onDeletePendingScale?: (readingId: string) => void;
  onAssignPendingScale?: (reading: PendingScaleReading) => void;
  compact?: boolean;
}> = React.memo(
  ({
    todayStr,
    profile,
    bodyMetrics,
    pendingScaleReadings = [],
    onQuickRecordWeight,
    onQuickRecordMetric,
    onDeleteScaleEntry,
    onDeletePendingScale,
    onAssignPendingScale,
    compact = false,
  }) => {
    const todayScaleLogs = bodyMetrics[todayStr]?.scaleLogs ?? [];
    const [period, setPeriod] = useState<PeriodSpan>(() => loadSavedBodyPeriod());
    const [metricTab, setMetricTab] = useState<BodyMetricTab>('weight');
    const [selectedIdx, setSelectedIdx] = useState<number | null>(null);

    const metricSwipeAreaRef = useRef<HTMLDivElement | null>(null);
    const metricStageRef = useRef<HTMLDivElement | null>(null);
    const metricPaneRefs = useRef<Array<HTMLDivElement | null>>([null, null, null, null]);
    const metricIdxRef = useRef(0);
    const metricAnimTimerRef = useRef<number | null>(null);
    const metricCleanupEndRef = useRef<(() => void) | null>(null);
    const metricTabRef = useRef<BodyMetricTab>(metricTab);
    metricTabRef.current = metricTab;
    metricIdxRef.current = BODY_METRIC_TABS.indexOf(metricTab);

    const clearMetricAnimTimers = useCallback(() => {
      if (metricAnimTimerRef.current !== null) {
        window.clearTimeout(metricAnimTimerRef.current);
        metricAnimTimerRef.current = null;
      }
      if (metricCleanupEndRef.current) {
        metricCleanupEndRef.current();
        metricCleanupEndRef.current = null;
      }
    }, []);

    const settleMetricPanes = useCallback((activeIdx: number) => {
      clearMetricAnimTimers();
      for (let i = 0; i < BODY_METRIC_TABS.length; i++) {
        const pane = metricPaneRefs.current[i];
        if (!pane) continue;
        pane.style.transition = '';
        pane.style.willChange = 'auto';
        if (i === activeIdx) {
          pane.style.visibility = '';
          pane.style.opacity = '';
          pane.style.pointerEvents = 'auto';
          pane.style.transform = 'translate3d(0, 0, 0)';
        } else {
          pane.style.visibility = 'hidden';
          pane.style.opacity = '0';
          pane.style.pointerEvents = 'none';
          pane.style.transform = 'translate3d(-200%, 0, 0)';
        }
      }
    }, [clearMetricAnimTimers]);

    const animateMetricTransition = useCallback(
      (fromIdx: number, toIdx: number, dir: 1 | -1, startOffsetPx = 0) => {
        const stage = metricStageRef.current;
        const fromPane = metricPaneRefs.current[fromIdx];
        const toPane = metricPaneRefs.current[toIdx];
        const width = stage?.clientWidth || 300;
        if (!fromPane || !toPane || width <= 0) {
          settleMetricPanes(toIdx);
          return;
        }
        clearMetricAnimTimers();

        for (let i = 0; i < BODY_METRIC_TABS.length; i++) {
          const pane = metricPaneRefs.current[i];
          if (!pane) continue;
          if (i !== fromIdx && i !== toIdx) {
            pane.style.transition = '';
            pane.style.visibility = 'hidden';
            pane.style.opacity = '0';
            pane.style.pointerEvents = 'none';
            pane.style.transform = 'translate3d(-200%, 0, 0)';
            pane.style.willChange = 'auto';
          }
        }

        fromPane.style.visibility = '';
        fromPane.style.opacity = '';
        fromPane.style.pointerEvents = 'none';
        fromPane.style.willChange = 'transform';
        fromPane.style.transition = 'none';
        fromPane.style.transform = `translate3d(${startOffsetPx.toFixed(1)}px, 0, 0)`;

        toPane.style.visibility = '';
        toPane.style.opacity = '';
        toPane.style.pointerEvents = 'auto';
        toPane.style.willChange = 'transform';
        toPane.style.transition = 'none';
        toPane.style.transform = `translate3d(${(dir * width + startOffsetPx).toFixed(1)}px, 0, 0)`;

        const finalize = () => {
          settleMetricPanes(toIdx);
        };

        const runGlide = () => {
          const easing = 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)';
          fromPane.style.transition = easing;
          toPane.style.transition = easing;
          fromPane.style.transform = `translate3d(${(-dir * width).toFixed(1)}px, 0, 0)`;
          toPane.style.transform = 'translate3d(0, 0, 0)';

          const onEnd = (ev: TransitionEvent) => {
            if (ev.target === toPane && ev.propertyName === 'transform') finalize();
          };
          toPane.addEventListener('transitionend', onEnd);
          metricCleanupEndRef.current = () => {
            toPane.removeEventListener('transitionend', onEnd);
          };
          metricAnimTimerRef.current = window.setTimeout(finalize, 220);
        };

        if (Math.abs(startOffsetPx) > 0.5) {
          runGlide();
        } else {
          afterNextVsync(runGlide);
        }
      },
      [clearMetricAnimTimers, settleMetricPanes]
    );

    const selectMetricTab = useCallback(
      (next: BodyMetricTab) => {
        const curIdx = metricIdxRef.current;
        const nextIdx = BODY_METRIC_TABS.indexOf(next);
        if (nextIdx < 0 || nextIdx === curIdx) return;
        const dir: 1 | -1 = nextIdx > curIdx ? 1 : -1;
        metricIdxRef.current = nextIdx;
        setMetricTab(next);
        setSelectedIdx(null);
        animateMetricTransition(curIdx, nextIdx, dir, 0);
      },
      [animateMetricTransition]
    );

    useLayoutEffect(() => {
      settleMetricPanes(metricIdxRef.current);
      return clearMetricAnimTimers;
    }, [settleMetricPanes, clearMetricAnimTimers]);

    useEffect(() => {
      const area = metricSwipeAreaRef.current;
      if (!area) return;

      let mode: 'idle' | 'pending' | 'horizontal' | 'vertical' = 'idle';
      let activeTouchId: number | null = null;
      let startX = 0;
      let startY = 0;
      let lastX = 0;
      let lastTs = 0;
      let velocityX = 0;
      let offsetX = 0;
      let dragDir: 1 | -1 | 0 = 0;
      let neighborIdx = -1;
      let rafId: number | null = null;
      let suppressClickUntil = 0;

      const cancelRaf = () => {
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
      };

      const applyLiveDrag = (dx: number) => {
          const stage = metricStageRef.current;
          const stride = (stage?.clientWidth || 300) + 16;
          const curIdx = metricIdxRef.current;
          const dir: 1 | -1 = dx < 0 ? 1 : -1;
          const targetIdx = (curIdx + dir + BODY_METRIC_TABS.length) % BODY_METRIC_TABS.length;
          dragDir = dir;
          neighborIdx = targetIdx;

          for (let i = 0; i < BODY_METRIC_TABS.length; i++) {
            const pane = metricPaneRefs.current[i];
            if (!pane) continue;
            if (i === curIdx) {
              pane.style.visibility = '';
              pane.style.opacity = '';
              pane.style.pointerEvents = 'auto';
              pane.style.willChange = 'transform';
              pane.style.transition = 'none';
              pane.style.transform = `translate3d(${dx.toFixed(1)}px, 0, 0)`;
            } else if (i === targetIdx) {
              pane.style.visibility = '';
              pane.style.opacity = '';
              pane.style.pointerEvents = 'none';
              pane.style.willChange = 'transform';
              pane.style.transition = 'none';
              pane.style.transform = `translate3d(${(dir * stride + dx).toFixed(1)}px, 0, 0)`;
          } else {
            pane.style.visibility = 'hidden';
            pane.style.opacity = '0';
            pane.style.pointerEvents = 'none';
            pane.style.transition = '';
            pane.style.transform = 'translate3d(-200%, 0, 0)';
            pane.style.willChange = 'auto';
          }
        }
      };

      const snapBackDrag = (fromIdx: number, nIdx: number, dir: 1 | -1) => {
        const stage = metricStageRef.current;
        const width = stage?.clientWidth || 300;
        const fromPane = metricPaneRefs.current[fromIdx];
        const nPane = nIdx >= 0 ? metricPaneRefs.current[nIdx] : null;
        clearMetricAnimTimers();
        const easing = 'transform 170ms cubic-bezier(0.22, 1, 0.36, 1)';
        if (fromPane) {
          fromPane.style.transition = easing;
          fromPane.style.transform = 'translate3d(0, 0, 0)';
        }
        if (nPane) {
          nPane.style.transition = easing;
          nPane.style.transform = `translate3d(${(dir * width).toFixed(1)}px, 0, 0)`;
        }
        const finalize = () => settleMetricPanes(fromIdx);
        if (fromPane) {
          const onEnd = (ev: TransitionEvent) => {
            if (ev.target === fromPane && ev.propertyName === 'transform') finalize();
          };
          fromPane.addEventListener('transitionend', onEnd);
          metricCleanupEndRef.current = () => {
            fromPane.removeEventListener('transitionend', onEnd);
          };
        }
        metricAnimTimerRef.current = window.setTimeout(finalize, 210);
      };

      const onTouchStart = (e: TouchEvent) => {
        if (activeTouchId !== null || e.touches.length !== 1) return;
        e.stopPropagation();
        clearMetricAnimTimers();
        cancelRaf();
        const t = e.touches[0];
        activeTouchId = t.identifier;
        startX = t.clientX;
        startY = t.clientY;
        lastX = startX;
        lastTs = performance.now();
        velocityX = 0;
        offsetX = 0;
        dragDir = 0;
        neighborIdx = -1;
        mode = 'pending';
      };

      const onTouchMove = (e: TouchEvent) => {
        if (activeTouchId === null || mode === 'idle' || mode === 'vertical') return;
        const t = findTouchById(e.touches, activeTouchId);
        if (!t) {
          finishDrag(true);
          return;
        }
        const curX = t.clientX;
        const curY = t.clientY;
        const dx = curX - startX;
        const dy = curY - startY;

        if (mode === 'pending') {
          if (!e.cancelable) {
            mode = 'vertical';
            return;
          }
          if (Math.abs(dy) > 9 && Math.abs(dy) >= Math.abs(dx) * 1.15) {
            mode = 'vertical';
            return;
          }
          if (Math.abs(dx) > 7 && Math.abs(dx) > Math.abs(dy) * 1.15) {
            mode = 'horizontal';
            e.stopPropagation();
          } else {
            return;
          }
        }

        if (!e.cancelable) {
          finishDrag(true);
          return;
        }
        e.stopPropagation();
        e.preventDefault();

        const now = performance.now();
        const dt = Math.max(4, now - lastTs);
        velocityX = velocityX * 0.4 + ((curX - lastX) / dt) * 0.6;
        lastX = curX;
        lastTs = now;
        const width = metricStageRef.current?.clientWidth || 300;
        offsetX = Math.max(-width, Math.min(width, dx));

        if (rafId === null) {
          rafId = requestAnimationFrame(() => {
            rafId = null;
            if (mode !== 'horizontal') return;
            applyLiveDrag(offsetX);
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
        cancelRaf();
        suppressClickUntil = performance.now() + 220;

        const width = metricStageRef.current?.clientWidth || 300;
        const curIdx = metricIdxRef.current;
        const dir: 1 | -1 = dragDir !== 0 ? dragDir : offsetX < 0 ? 1 : -1;
        const targetIdx =
          neighborIdx >= 0
            ? neighborIdx
            : (curIdx + dir + BODY_METRIC_TABS.length) % BODY_METRIC_TABS.length;
        const commitDist = Math.min(34, width * 0.14);
        const shouldCommit =
          !cancelled &&
          (Math.abs(offsetX) >= commitDist ||
            (Math.abs(offsetX) >= 12 && Math.abs(velocityX) >= 0.22));

        if (!shouldCommit) {
          snapBackDrag(curIdx, targetIdx, dir);
          return;
        }

        const nextTab = BODY_METRIC_TABS[targetIdx];
        metricIdxRef.current = targetIdx;
        setMetricTab(nextTab);
        setSelectedIdx(null);
        animateMetricTransition(curIdx, targetIdx, dir, offsetX);
      };

      const onTouchEnd = (e: TouchEvent) => {
        if (!shouldEndPrimaryTouch(e, activeTouchId)) return;
        finishDrag(false);
      };
      const onTouchCancel = () => finishDrag(true);
      const detachInterrupt = attachGestureInterruptGuards(() => {
        if (activeTouchId !== null || mode === 'horizontal') finishDrag(true);
      });
      const onClickCapture = (e: MouseEvent) => {
        if (performance.now() < suppressClickUntil) {
          e.preventDefault();
          e.stopPropagation();
        }
      };

      area.addEventListener('click', onClickCapture, true);
      area.addEventListener('touchstart', onTouchStart, { passive: true });
      area.addEventListener('touchmove', onTouchMove, { passive: false });
      window.addEventListener('touchend', onTouchEnd, { passive: true });
      window.addEventListener('touchcancel', onTouchCancel, { passive: true });

      return () => {
        detachInterrupt();
        cancelRaf();
        area.removeEventListener('click', onClickCapture, true);
        area.removeEventListener('touchstart', onTouchStart);
        area.removeEventListener('touchmove', onTouchMove);
        window.removeEventListener('touchend', onTouchEnd);
        window.removeEventListener('touchcancel', onTouchCancel);
      };
    }, [animateMetricTransition, clearMetricAnimTimers, settleMetricPanes]);

    const handleQuickMetric = (tabOverride?: BodyMetricTab) => {
      const targetTab = tabOverride ?? metricTabRef.current;
      if (onQuickRecordMetric) {
        if (targetTab === 'fat') onQuickRecordMetric('fat');
        else if (targetTab === 'waist') onQuickRecordMetric('waist');
        else onQuickRecordMetric('weight');
        return;
      }
      onQuickRecordWeight();
    };
    const quickMetricLabel =
      metricTab === 'fat' ? '记体脂' : metricTab === 'waist' ? '记腰围' : '记体重';

  const dates = useMemo(() => getLastNDates(todayStr, period), [todayStr, period]);
  const heightM =
    typeof profile.heightCm === 'number' && Number.isFinite(profile.heightCm) && profile.heightCm > 0
      ? Math.max(0.5, profile.heightCm / 100)
      : null;

  const chartW = 320;
  const chartH = compact ? 108 : 140;
  const padX = 16;
  const padY = 18;

  const metricModels = useMemo(() => {
    const weightMa = computeWeightMovingAverage(dates, bodyMetrics, 7);

    const buildModel = (tab: BodyMetricTab) => {
      const series = dates.map((date, idx) => {
        const m = bodyMetrics[date];
        let val: number | undefined;
        if (tab === 'weight') val = m?.weightKg;
        else if (tab === 'bmi') {
          val =
            m?.weightKg !== undefined && heightM !== null
              ? round1(m.weightKg / (heightM * heightM))
              : undefined;
        } else if (tab === 'fat') val = m?.bodyFatPct;
        else val = m?.waistCm;

        return {
          date,
          val,
          avg7: tab === 'weight' ? weightMa?.[idx]?.avg7 : undefined,
        };
      });

      const validPoints = series
        .map((p, i) => (typeof p.val === 'number' ? { idx: i, date: p.date, val: p.val } : null))
        .filter((x): x is { idx: number; date: string; val: number } => x !== null);

      const meta =
        tab === 'weight'
          ? {
              label: '体重',
              unit: 'kg',
              color: 'var(--t-protein)',
              baseline: profile.weightKg,
              target: profile.healthGoals?.targetWeightKg,
            }
          : tab === 'bmi'
            ? {
                label: 'BMI',
                unit: '',
                color: 'var(--t-accent)',
                baseline:
                  profile.weightKg !== undefined && heightM !== null
                    ? round1(profile.weightKg / (heightM * heightM))
                    : undefined,
                target: 21.5,
              }
            : tab === 'fat'
              ? {
                  label: '体脂',
                  unit: '%',
                  color: 'var(--t-fat)',
                  baseline: profile.bodyFatPct,
                  target: profile.healthGoals?.targetBodyFatPct,
                }
              : {
                  label: '腰围',
                  unit: 'cm',
                  color: 'var(--t-carbs)',
                  baseline: profile.waistCm,
                  target: profile.healthGoals?.targetWaistCm,
                };

      const latestVal =
        validPoints.length > 0 ? validPoints[validPoints.length - 1].val : meta.baseline;
      const firstVal = validPoints.length > 0 ? validPoints[0].val : undefined;
      const delta =
        validPoints.length >= 2 && latestVal !== undefined && firstVal !== undefined
          ? round1(latestVal - firstVal)
          : undefined;
      const avgVal =
        validPoints.length > 0
          ? round1(validPoints.reduce((s, p) => s + p.val, 0) / validPoints.length)
          : latestVal;
      const minVal = validPoints.length > 0 ? Math.min(...validPoints.map((p) => p.val)) : latestVal;
      const maxVal = validPoints.length > 0 ? Math.max(...validPoints.map((p) => p.val)) : latestVal;
      const weeklyRate =
        validPoints.length >= 2
          ? round1(
              ((validPoints[validPoints.length - 1].val - validPoints[0].val) /
                Math.max(1, validPoints[validPoints.length - 1].idx - validPoints[0].idx)) *
                7
            )
          : null;

      const valuesForBounds = [
        ...validPoints.map((p) => p.val),
        ...(meta.target !== undefined ? [meta.target] : []),
        ...(validPoints.length === 0 && meta.baseline !== undefined ? [meta.baseline] : []),
      ];
      const rawMin = valuesForBounds.length > 0 ? Math.min(...valuesForBounds) : 50;
      const rawMax = valuesForBounds.length > 0 ? Math.max(...valuesForBounds) : 70;
      const margin = Math.max(0.8, (rawMax - rawMin) * 0.2);
      const yMin = rawMin - margin;
      const yMax = rawMax + margin;
      const ySpan = Math.max(1, yMax - yMin);

      const toX = (idx: number) => padX + (idx / Math.max(1, series.length - 1)) * (chartW - padX * 2);
      const toY = (v: number) => chartH - padY - ((v - yMin) / ySpan) * (chartH - padY * 2);

      const linePts = validPoints.map((p) => ({ ...p, x: toX(p.idx), y: toY(p.val) }));
      const linePath = linePts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
      const areaPath =
        linePts.length >= 2
          ? `${linePath} L ${linePts[linePts.length - 1].x} ${chartH - padY} L ${linePts[0].x} ${chartH - padY} Z`
          : '';
      const maPts = series
        .map((p, i) => (p.avg7 !== undefined ? { x: toX(i), y: toY(p.avg7) } : null))
        .filter((x): x is { x: number; y: number } => x !== null);
      const maPath = maPts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');
      const targetY = meta.target !== undefined ? toY(meta.target) : null;
      const distToTarget =
        latestVal !== undefined && meta.target !== undefined ? round1(latestVal - meta.target) : null;

      return {
        tab,
        meta,
        validPoints,
        latestVal,
        delta,
        avgVal,
        minVal,
        maxVal,
        weeklyRate,
        linePts,
        linePath,
        areaPath,
        maPts,
        maPath,
        targetY,
        distToTarget,
      };
    };

    return {
      weight: buildModel('weight'),
      bmi: buildModel('bmi'),
      fat: buildModel('fat'),
      waist: buildModel('waist'),
    };
  }, [
    dates,
    bodyMetrics,
    heightM,
    chartH,
    profile.weightKg,
    profile.bodyFatPct,
    profile.waistCm,
    profile.healthGoals?.targetWeightKg,
    profile.healthGoals?.targetBodyFatPct,
    profile.healthGoals?.targetWaistCm,
  ]);

  const activeModel = metricModels[metricTab];
  const { meta, avgVal, minVal, maxVal, weeklyRate } = activeModel;

  return (
    <section className="t-card trend-card-perf rounded-[22px] p-4 h-full flex-1 flex flex-col gap-3">
      {/* 标题 + 周期切换 + 快捷记体态 */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold">
          <Scale className="w-4 h-4 shrink-0" style={{ color: meta.color }} />
          <span>体重与体脂</span>
        </div>
        <div className="flex items-center gap-1.5">
          <SegmentedControl<PeriodSpan>
            options={([7, 14, 30] as PeriodSpan[]).map((p) => ({
              value: p,
              label: `${p}日`,
            }))}
            value={period}
            onChange={(p) => {
              setPeriod(p);
              saveBodyPeriod(p);
              setSelectedIdx(null);
            }}
            surface="muted"
            fullWidth={false}
            radiusClass="rounded-full"
            thumbRadiusClass="rounded-full"
            className="p-0.5 gap-0.5 text-[10px] font-bold"
            itemClassName="px-2 py-0.5 text-[10px] font-bold"
            inactiveClassName="opacity-60 hover:opacity-100"
            ariaLabel="周期切换"
          />
          <button
            type="button"
            onClick={() => handleQuickMetric()}
            className="text-[10px] font-bold px-2 py-1 rounded-full t-pill-soft inline-flex items-center gap-0.5 active:scale-95 transition"
          >
            <Plus className="w-3 h-3" /> {quickMetricLabel}
          </button>
        </div>
      </div>

      {/* 维度按钮仅支持点击切换；下方 4 维度体态图舞台支持跟手循环滑页 */}
      <div
        data-no-page-swipe="true"
        data-no-trends-swipe="true"
        onTouchStart={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
      >
        <SegmentedControl<BodyMetricTab>
          options={BODY_METRIC_TABS.map((k) => ({
            value: k,
            label: k === 'weight' ? '体重' : k === 'bmi' ? 'BMI' : k === 'fat' ? '体脂' : '腰围',
          }))}
          value={metricTab}
          onChange={selectMetricTab}
          surface="muted"
          fullWidth
          radiusClass="rounded-xl"
          thumbRadiusClass="rounded-lg"
          className="p-0.5 gap-1"
          itemClassName="py-1.5 text-[11px] font-bold"
          inactiveClassName="opacity-70 hover:opacity-100"
          ariaLabel="体态维度"
        />
      </div>

      <div
        ref={metricSwipeAreaRef}
        data-no-page-swipe="true"
        data-no-trends-swipe="true"
        className="flex-1 flex flex-col"
      >
        <div ref={metricStageRef} className="relative flex-1 grid overflow-hidden">
          {BODY_METRIC_TABS.map((tab, tabIdx) => {
            const m = metricModels[tab];
            const isTabActive = metricTab === tab;
            const activePoint =
              isTabActive && selectedIdx !== null
                ? m.validPoints.find((p) => p.idx === selectedIdx) ??
                  m.validPoints[m.validPoints.length - 1]
                : m.validPoints[m.validPoints.length - 1];
            return (
              <div
                key={tab}
                ref={(node) => {
                  metricPaneRefs.current[tabIdx] = node;
                }}
                aria-hidden={!isTabActive}
                className="col-start-1 row-start-1 min-w-0 flex flex-col gap-3"
                style={
                  !isTabActive
                    ? {
                        visibility: 'hidden',
                        opacity: 0,
                        transform: 'translate3d(-200%, 0, 0)',
                        pointerEvents: 'none',
                      }
                    : undefined
                }
              >
                {/* 当前焦点数值条 + 目标差值 */}
                <div className="flex items-baseline justify-between gap-2 tabular-nums">
                  <div className="flex items-baseline gap-1.5">
                    <span className="text-2xl font-black leading-none" style={{ color: m.meta.color }}>
                      {activePoint ? activePoint.val : m.latestVal !== undefined ? m.latestVal : '--'}
                    </span>
                    {m.meta.unit && (
                      <span className="text-xs opacity-60 font-semibold">{m.meta.unit}</span>
                    )}
                    <span className="text-[10px] opacity-55">
                      {activePoint
                        ? `${formatShortDate(activePoint.date)} 实测`
                        : m.latestVal !== undefined
                          ? '档案基线'
                          : '暂未记录'}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 text-[10px] font-bold">
                    {m.delta !== undefined && (
                      <span className="px-2 py-0.5 rounded-full t-pill-soft inline-flex items-center gap-0.5">
                        {m.delta > 0 ? (
                          <TrendingUp className="w-3 h-3" />
                        ) : (
                          <TrendingDown className="w-3 h-3" />
                        )}
                        {m.delta > 0 ? `+${m.delta}` : m.delta}
                        {m.meta.unit}
                      </span>
                    )}
                    {m.distToTarget !== null && (
                      <span className="opacity-60">
                        距目标 {m.distToTarget > 0 ? `+${m.distToTarget}` : m.distToTarget}
                        {m.meta.unit}
                      </span>
                    )}
                  </div>
                </div>

                {/* 交互曲线画布（常驻 DOM，切换零重绘零闪烁） */}
                <div className="t-card-muted rounded-2xl p-2.5 flex-1 flex flex-col justify-center">
                  {m.linePts.length >= 2 ? (
                    <svg viewBox={`0 0 ${chartW} ${chartH}`} className="w-full h-36 overflow-visible">
                      <defs>
                        <linearGradient id={`bodyGrad-${tab}`} x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={m.meta.color} stopOpacity="0.26" />
                          <stop offset="100%" stopColor={m.meta.color} stopOpacity="0.01" />
                        </linearGradient>
                      </defs>
                      {m.targetY !== null && (
                        <>
                          <line
                            x1={padX}
                            x2={chartW - padX}
                            y1={m.targetY}
                            y2={m.targetY}
                            stroke={m.meta.color}
                            strokeOpacity="0.45"
                            strokeDasharray="4 4"
                            strokeWidth="1.2"
                          />
                          <text
                            x={chartW - padX}
                            y={Math.max(11, m.targetY - 4)}
                            textAnchor="end"
                            fontSize="9"
                            fill="currentColor"
                            opacity="0.55"
                          >
                            目标 {m.meta.target}
                            {m.meta.unit}
                          </text>
                        </>
                      )}
                      {m.areaPath && <path d={m.areaPath} fill={`url(#bodyGrad-${tab})`} />}
                      <path
                        d={m.linePath}
                        fill="none"
                        stroke={m.meta.color}
                        strokeOpacity={tab === 'weight' && m.maPts.length >= 2 ? '0.45' : '0.95'}
                        strokeWidth="2"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      {tab === 'weight' && m.maPts.length >= 2 && (
                        <path
                          d={m.maPath}
                          fill="none"
                          stroke={m.meta.color}
                          strokeWidth="2.6"
                          strokeLinecap="round"
                        />
                      )}
                      {m.linePts.map((pt) => {
                        const isSelected = activePoint?.idx === pt.idx;
                        return (
                          <g
                            key={pt.date}
                            onClick={() => setSelectedIdx(pt.idx)}
                            style={{ cursor: 'pointer' }}
                          >
                            <circle cx={pt.x} cy={pt.y} r="10" fill="transparent" />
                            <circle
                              cx={pt.x}
                              cy={pt.y}
                              r={isSelected ? '4.8' : '3'}
                              fill={isSelected ? m.meta.color : 'var(--t-card-bg)'}
                              stroke={m.meta.color}
                              strokeWidth="2"
                            />
                          </g>
                        );
                      })}
                      <text x={padX} y={chartH - 3} fontSize="9" fill="currentColor" opacity="0.5">
                        {formatShortDate(dates[0])}
                      </text>
                      <text
                        x={chartW - padX}
                        y={chartH - 3}
                        textAnchor="end"
                        fontSize="9"
                        fill="currentColor"
                        opacity="0.5"
                      >
                        {formatShortDate(dates[dates.length - 1])}
                      </text>
                    </svg>
                  ) : (
                    <div className="relative overflow-hidden h-36 py-2 px-3 flex flex-col justify-between">
                      <div
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-x-3 inset-y-4 flex flex-col justify-between opacity-20"
                      >
                        <div
                          className="w-full border-t border-dashed"
                          style={{ borderColor: 'var(--t-text-primary)' }}
                        />
                        <div
                          className="w-full border-t border-dashed"
                          style={{ borderColor: 'var(--t-text-primary)' }}
                        />
                        <div
                          className="w-full border-t border-dashed"
                          style={{ borderColor: 'var(--t-text-primary)' }}
                        />
                      </div>
                      <div className="relative z-10 flex items-center justify-between text-[10px] opacity-55 tabular-nums">
                        <span>{m.meta.label}趋势</span>
                        {m.meta.target !== undefined && (
                          <span>
                            目标 {m.meta.target}
                            {m.meta.unit}
                          </span>
                        )}
                      </div>
                      <div className="relative z-10 my-auto flex flex-col items-center justify-center gap-2 text-center py-2">
                        <span className="text-xs font-bold opacity-75">
                          {m.linePts.length === 1
                            ? `${formatShortDate(m.linePts[0].date)} · ${m.linePts[0].val}${m.meta.unit}`
                            : m.latestVal !== undefined
                              ? `基线 ${m.latestVal}${m.meta.unit}`
                              : `暂无${m.meta.label}记录`}
                        </span>
                        {m.validPoints.length === 0 && (
                          <button
                            type="button"
                            onClick={() => handleQuickMetric(tab)}
                            className="text-[11px] font-bold px-3.5 py-1.5 rounded-full t-btn-accent inline-flex items-center gap-1 active:scale-95 transition shrink-0"
                          >
                            <Plus className="w-3 h-3" /> 记录今日
                            {m.meta.label === 'BMI' ? '体重' : m.meta.label}
                          </button>
                        )}
                      </div>
                      {m.latestVal !== undefined && m.meta.target !== undefined ? (
                        <div className="relative z-10 space-y-1">
                          <div className="flex justify-between text-[10px] opacity-60 tabular-nums">
                            <span>
                              当前 {m.latestVal}
                              {m.meta.unit}
                            </span>
                            <span>
                              目标 {m.meta.target}
                              {m.meta.unit}
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full t-card overflow-hidden">
                            <div
                              className="h-full rounded-full transition-[width]"
                              style={{
                                width: `${Math.max(
                                  12,
                                  Math.min(
                                    100,
                                    100 -
                                      (Math.abs(m.latestVal - m.meta.target) /
                                        Math.max(1, m.meta.target * 0.25)) *
                                        100
                                  )
                                )}%`,
                                backgroundColor: m.meta.color,
                              }}
                            />
                          </div>
                        </div>
                      ) : (
                        <div className="relative z-10 h-0.5" />
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 底部 4 项周期统计 */}
      <div className="grid grid-cols-4 gap-1.5 text-center tabular-nums">
        {[
          { k: '周期均值', v: avgVal !== undefined ? `${avgVal}${meta.unit}` : '--' },
          { k: '最低值', v: minVal !== undefined ? `${minVal}${meta.unit}` : '--' },
          { k: '最高值', v: maxVal !== undefined ? `${maxVal}${meta.unit}` : '--' },
          {
            k: '周均速率',
            v:
              weeklyRate !== null
                ? `${weeklyRate > 0 ? `+${weeklyRate}` : weeklyRate}${meta.unit}`
                : '--',
          },
        ].map((s) => (
          <div key={s.k} className="t-card-muted rounded-xl py-2 px-1">
            <div className="text-[9px] opacity-55">{s.k}</div>
            <div className="text-[11px] font-black mt-0.5 truncate">{s.v}</div>
          </div>
        ))}
      </div>

      {/* 待分配体脂秤测量数据 */}
      {pendingScaleReadings.length > 0 && onDeletePendingScale && onAssignPendingScale && (
        <PendingScaleStrip
          readings={pendingScaleReadings}
          onDelete={onDeletePendingScale}
          onAssign={onAssignPendingScale}
          compact={compact}
        />
      )}

      {/* 今日称重明细（支持单条删除） */}
      {todayScaleLogs.length > 0 && onDeleteScaleEntry && (
        <div className="space-y-1.5 pt-1 tabular-nums">
          <div className="flex items-center justify-between text-[10px] font-bold opacity-65 px-0.5">
            <span>今日称重 ({todayScaleLogs.length})</span>
          </div>
          <div className="space-y-1">
            {[...todayScaleLogs].reverse().map((entry) => (
              <div
                key={entry.id}
                className="t-card-muted rounded-xl px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]"
              >
                <div className="min-w-0 flex items-center gap-2 flex-wrap">
                  <span className="opacity-60">{entry.time}</span>
                  <span className="font-extrabold" style={{ color: 'var(--t-protein)' }}>
                    {entry.weightKg} kg
                  </span>
                  {entry.bodyFatPct !== undefined && (
                    <span className="opacity-75">体脂 {entry.bodyFatPct}%</span>
                  )}
                  <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full t-card">
                    {entry.source === 'ble_scale' ? '蓝牙' : '手动'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onDeleteScaleEntry(todayStr, entry.id)}
                  className="p-1 opacity-50 hover:opacity-100 shrink-0"
                  style={{ color: 'var(--t-danger)' }}
                  aria-label="删除称重记录"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
});

BodyTrendPanel.displayName = 'BodyTrendPanel';

/* ==================== 2. 重构：饮食与消耗（热量收支与宏量营养面板） ==================== */

const ENERGY_TREND_SPAN_STORAGE_KEY = 'vitallite_energy_trend_span_v1';
const SLEEP_TREND_VIEW_STORAGE_KEY = 'vitallite_sleep_trend_view_v1';

export function loadSavedEnergySpan(): 7 | 14 {
  try {
    const raw = window.localStorage.getItem(ENERGY_TREND_SPAN_STORAGE_KEY);
    if (raw === '14') return 14;
    if (raw === '7') return 7;
  } catch {
    // 忽略存储读取异常
  }
  return 7;
}

export function saveEnergySpan(span: 7 | 14): void {
  try {
    window.localStorage.setItem(ENERGY_TREND_SPAN_STORAGE_KEY, String(span));
  } catch {
    // 忽略存储写入异常
  }
}

export function loadSavedSleepView(): 'rhythm' | 'duration' {
  try {
    const raw = window.localStorage.getItem(SLEEP_TREND_VIEW_STORAGE_KEY);
    if (raw === 'duration') return 'duration';
    if (raw === 'rhythm') return 'rhythm';
  } catch {
    // 忽略存储读取异常
  }
  return 'rhythm';
}

export function saveSleepView(mode: 'rhythm' | 'duration'): void {
  try {
    window.localStorage.setItem(SLEEP_TREND_VIEW_STORAGE_KEY, mode);
  } catch {
    // 忽略存储写入异常
  }
}

export const EnergyBalancePanel: React.FC<{
  analytics: TrendsAnalytics;
  targets: DailyTargets;
  onJumpDate?: (date: string) => void;
  onOpenDietModal?: () => void;
}> = React.memo(({ analytics, targets, onJumpDate, onOpenDietModal }) => {
  const [span, setSpan] = useState<7 | 14>(() => loadSavedEnergySpan());
  const days = span === 7 ? analytics.last7 : analytics.last14;
  const [pickedDate, setPickedDate] = useState<string>(analytics.last7[analytics.last7.length - 1]?.date ?? '');

  const activeDay =
    days.find((d) => d.date === pickedDate) ?? days[days.length - 1];

  const maxVal = Math.max(
    targets.calories * 1.15,
    ...days.map((d) => Math.max(d.intake, d.burned)),
    1000
  );

  // 周期宏量供能比例（蛋白 4 / 碳水 4 / 脂肪 9 kcal/g）
  const recorded = days.filter((d) => d.intake > 0);
  const pKcal = recorded.reduce((s, d) => s + d.protein * 4, 0);
  const cKcal = recorded.reduce((s, d) => s + d.carbs * 4, 0);
  const fKcal = recorded.reduce((s, d) => s + d.fat * 9, 0);
  const macroTotal = pKcal + cKcal + fKcal;
  const pPct = macroTotal > 0 ? Math.round((pKcal / macroTotal) * 100) : 0;
  const cPct = macroTotal > 0 ? Math.round((cKcal / macroTotal) * 100) : 0;
  const fPct = macroTotal > 0 ? Math.max(0, 100 - pPct - cPct) : 0;

  const targetLineBottomPct = Math.min(92, (targets.calories / maxVal) * 100);
  const activeSurplus = activeDay
    ? activeDay.intake - (targets.calories + activeDay.burned)
    : 0;

  return (
    <section className="t-card trend-card-perf rounded-[22px] p-4 h-full flex-1 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold">
          <Flame className="w-4 h-4 shrink-0" style={{ color: 'var(--t-carbs)' }} />
          <span>饮食与消耗</span>
        </div>
        <div className="flex items-center gap-1.5">
          <SegmentedControl<7 | 14>
            options={[
              { value: 7, label: '7日' },
              { value: 14, label: '14日' },
            ]}
            value={span}
            onChange={(next) => {
              setSpan(next);
              saveEnergySpan(next);
            }}
            surface="muted"
            fullWidth={false}
            radiusClass="rounded-full"
            thumbRadiusClass="rounded-full"
            className="p-0.5 gap-0.5 text-[10px] font-bold"
            itemClassName="px-2 py-0.5 text-[10px] font-bold"
            inactiveClassName="opacity-60 hover:opacity-100"
            ariaLabel="热量周期"
          />
          {onOpenDietModal ? (
            <button
              type="button"
              onClick={onOpenDietModal}
              className="text-[10px] font-bold px-2 py-1 rounded-full t-pill-soft inline-flex items-center gap-0.5 active:scale-95 transition"
            >
              <Plus className="w-3 h-3" /> 记餐食
            </button>
          ) : (
            <span className="text-[10px] tabular-nums opacity-55">目标 {targets.calories}</span>
          )}
        </div>
      </div>

      {/* 交互柱图：同屏展示 饮食摄入 vs 运动消耗 + 目标虚线 */}
      <div className="relative h-36 my-auto flex items-end justify-between gap-1 pt-3">
        <div
          className="absolute left-0 right-0 border-t border-dashed opacity-50 pointer-events-none"
          style={{ bottom: `${targetLineBottomPct}%`, borderColor: 'var(--t-protein)' }}
        />
        {days.map((d) => {
          const intakeH = Math.min(100, Math.round((d.intake / maxVal) * 100));
          const burnH = Math.min(100, Math.round((d.burned / maxVal) * 100));
          const over = d.intake > targets.calories + d.burned + 120;
          const isSelected = activeDay?.date === d.date;
          return (
            <button
              key={d.date}
              type="button"
              onClick={() => setPickedDate(d.date)}
              className={`flex-1 flex flex-col items-center gap-1 h-full justify-end rounded-lg py-0.5 transition ${
                isSelected ? 't-card-muted' : ''
              }`}
            >
              <div className="w-full flex items-end justify-center gap-[2px] h-24 px-0.5">
                <div
                  className="flex-1 max-w-[14px] h-full rounded-t-md flex items-end overflow-hidden"
                  style={{ backgroundColor: 'color-mix(in srgb, var(--t-border) 45%, transparent)' }}
                >
                  <div
                    className="w-full rounded-t-md transition-[height]"
                    style={{
                      height: `${intakeH}%`,
                      backgroundColor:
                        d.intake === 0
                          ? 'transparent'
                          : over
                            ? 'var(--t-danger)'
                            : 'var(--t-protein)',
                    }}
                  />
                </div>
                <div
                  className="flex-1 max-w-[8px] h-full rounded-t-md flex items-end overflow-hidden"
                  style={{ backgroundColor: 'color-mix(in srgb, var(--t-border) 30%, transparent)' }}
                >
                  <div
                    className="w-full rounded-t-md transition-[height]"
                    style={{
                      height: `${burnH}%`,
                      backgroundColor: d.burned > 0 ? 'var(--t-carbs)' : 'transparent',
                    }}
                  />
                </div>
              </div>
              <span
                className={`text-[9px] tabular-nums ${
                  isSelected ? 'font-extrabold opacity-100' : 'opacity-55'
                }`}
              >
                {span === 7 ? formatShortDate(d.date) : d.date.slice(8)}
              </span>
            </button>
          );
        })}
      </div>

      {/* 图例 */}
      <div className="flex items-center justify-between text-[10px] opacity-65">
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: 'var(--t-protein)' }} />
            饮食摄入
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: 'var(--t-carbs)' }} />
            运动消耗
          </span>
          <span className="inline-flex items-center gap-1">
            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: 'var(--t-danger)' }} />
            超预算
          </span>
        </div>
        <span className="tabular-nums">达标 {analytics.dietHitDays7}/7 天</span>
      </div>

      {/* 选中日收支详情卡 */}
      {activeDay && (
        <div className="t-card-muted rounded-2xl p-3 space-y-2 tabular-nums">
          <div className="flex items-center justify-between text-[11px]">
            <span className="font-bold">
              {formatShortDate(activeDay.date)} 热量明细
            </span>
            <div className="flex items-center gap-2">
              <span
                className="font-bold px-2 py-0.5 rounded-full text-[10px]"
                style={{
                  backgroundColor:
                    activeDay.intake === 0
                      ? 'var(--t-card-bg)'
                      : activeSurplus > 120
                        ? 'var(--t-danger-soft)'
                        : 'var(--t-accent-soft)',
                  color:
                    activeDay.intake === 0
                      ? 'var(--t-text-secondary)'
                      : activeSurplus > 120
                        ? 'var(--t-danger)'
                        : 'var(--t-accent-soft-text)',
                }}
              >
                {activeDay.intake === 0
                  ? '暂无饮食记录'
                  : activeSurplus > 120
                    ? `盈余 +${activeSurplus} kcal`
                    : `缺口 ${Math.abs(activeSurplus)} kcal`}
              </span>
              {onJumpDate && (
                <button
                  type="button"
                  onClick={() => onJumpDate(activeDay.date)}
                  className="text-[10px] font-bold inline-flex items-center gap-0.5"
                  style={{ color: 'var(--t-accent)' }}
                >
                  查看 <ArrowUpRight className="w-3 h-3" />
                </button>
              )}
            </div>
          </div>
          <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
            <div className="t-card rounded-xl py-2">
              <div className="text-[9px] opacity-55">摄入</div>
              <div className="font-extrabold">{activeDay.intake} kcal</div>
            </div>
            <div className="t-card rounded-xl py-2">
              <div className="text-[9px] opacity-55">运动耗能</div>
              <div className="font-extrabold">{activeDay.burned} kcal</div>
            </div>
            <div className="t-card rounded-xl py-2">
              <div className="text-[9px] opacity-55">净摄入</div>
              <div className="font-extrabold">{activeDay.netKcal} kcal</div>
            </div>
          </div>
        </div>
      )}

      {/* 周期宏量三大营养素供能占比条 */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[10px]">
          <span className="font-semibold opacity-70">周期三大营养素供能占比</span>
          <span className="tabular-nums opacity-60">
            {macroTotal > 0 ? `蛋白 ${pPct}% · 碳水 ${cPct}% · 脂肪 ${fPct}%` : '暂无数据'}
          </span>
        </div>
        <div className="h-2 rounded-full t-card-muted overflow-hidden flex">
          {macroTotal > 0 && (
            <>
              <div style={{ width: `${pPct}%`, backgroundColor: 'var(--t-protein)' }} />
              <div style={{ width: `${cPct}%`, backgroundColor: 'var(--t-carbs)' }} />
              <div style={{ width: `${fPct}%`, backgroundColor: 'var(--t-fat)' }} />
            </>
          )}
        </div>
      </div>
    </section>
  );
});

EnergyBalancePanel.displayName = 'EnergyBalancePanel';

/* ==================== 3. 重构：睡眠与作息双视图（昼夜节律带 + 时长区间） ==================== */

const SLEEP_QUALITY_COLOR: Record<SleepQuality, string> = {
  优: 'var(--t-protein)',
  良: 'var(--t-sleep)',
  一般: 'var(--t-fat)',
  较差: 'var(--t-danger)',
};

export const SleepVisualPanel: React.FC<{
  analytics: TrendsAnalytics;
  countryName: string;
  targets: DailyTargets;
  onOpenSleepModal: () => void;
}> = React.memo(({ analytics, countryName, targets, onOpenSleepModal }) => {
  const [viewMode, setViewMode] = useState<'rhythm' | 'duration'>(() => loadSavedSleepView());
  const [pickedDate, setPickedDate] = useState<string>(
    analytics.last7[analytics.last7.length - 1]?.date ?? ''
  );

  const days = analytics.last7;
  const activeDay = days.find((d) => d.date === pickedDate) ?? days[days.length - 1];

  // 昼夜节律时间轴范围：21:00 (1260 min) -> 次日 10:00 (2040 min)，共 13 小时 = 780 min
  const AXIS_START = 21 * 60;
  const AXIS_END = 34 * 60; // 次日 10:00
  const AXIS_SPAN = AXIS_END - AXIS_START;

  const qualityCounts = useMemo(() => {
    const map: Record<SleepQuality, number> = { 优: 0, 良: 0, 一般: 0, 较差: 0 };
    for (const d of days) {
      if (d.sleepHours > 0 && d.sleepQuality) map[d.sleepQuality]++;
    }
    return map;
  }, [days]);

  return (
    <section className="t-card trend-card-perf rounded-[22px] p-4 h-full flex-1 flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-bold">
          <Moon className="w-4 h-4 shrink-0" style={{ color: 'var(--t-sleep)' }} />
          <span>睡眠与作息</span>
        </div>
        <div className="flex items-center gap-1.5">
          <SegmentedControl<'rhythm' | 'duration'>
            options={[
              { value: 'rhythm', label: '作息带' },
              { value: 'duration', label: '时长柱' },
            ]}
            value={viewMode}
            onChange={(next) => {
              setViewMode(next);
              saveSleepView(next);
            }}
            surface="muted"
            fullWidth={false}
            radiusClass="rounded-full"
            thumbRadiusClass="rounded-full"
            className="p-0.5 gap-0.5 text-[10px] font-bold"
            itemClassName="px-2 py-0.5 text-[10px] font-bold"
            inactiveClassName="opacity-60 hover:opacity-100"
            ariaLabel="睡眠视图"
          />
          <button
            type="button"
            onClick={onOpenSleepModal}
            className="text-[10px] font-bold px-2.5 py-1 rounded-full t-btn-accent inline-flex items-center gap-0.5 active:scale-95 transition"
          >
            <Plus className="w-3 h-3" /> 记睡眠
          </button>
        </div>
      </div>

      {/* 顶部 4 项睡眠核心指标 */}
      <div className="grid grid-cols-4 gap-1.5 text-center tabular-nums">
        {[
          { k: '均时长', v: analytics.avgSleep7 > 0 ? `${analytics.avgSleep7}h` : '--' },
          { k: '均入睡', v: formatCircularMin(analytics.avgBedMin) },
          { k: '均起床', v: formatCircularMin(analytics.avgWakeMin) },
          {
            k: '规律度',
            v: analytics.sleepRegularityScore > 0 ? `${analytics.sleepRegularityScore}分` : '--',
          },
        ].map((x) => (
          <div key={x.k} className="t-card-muted rounded-xl py-2 px-1">
            <div className="text-[9px] opacity-55">{x.k}</div>
            <div className="text-[11px] font-black mt-0.5">{x.v}</div>
          </div>
        ))}
      </div>

      {viewMode === 'rhythm' ? (
        /* 昼夜作息节律带（Gantt 睡眠窗口，直观看熬夜与规律性） */
        <div className="t-card-muted rounded-2xl p-3 space-y-1.5 tabular-nums my-auto">
          <div className="flex items-center justify-between text-[9px] opacity-55 pl-10">
            <span>21:00</span>
            <span>00:00</span>
            <span>03:00</span>
            <span>06:00</span>
            <span>10:00</span>
          </div>
          <div className="space-y-1.5">
            {days.map((d) => {
              const bedM = timeStrToCircularMin(d.sleepBedTime, true);
              let wakeM = d.sleepWakeTime ? timeStrToCircularMin(d.sleepWakeTime, false) : null;
              if (wakeM !== null && wakeM < 18 * 60) wakeM += 24 * 60;
              const hasWindow = d.sleepHours > 0 && bedM !== null && wakeM !== null && wakeM > bedM;
              const leftPct = hasWindow
                ? Math.max(0, Math.min(96, ((bedM! - AXIS_START) / AXIS_SPAN) * 100))
                : 0;
              const widthPct = hasWindow
                ? Math.max(8, Math.min(100 - leftPct, ((wakeM! - bedM!) / AXIS_SPAN) * 100))
                : 0;
              const barColor =
                d.sleepQuality && SLEEP_QUALITY_COLOR[d.sleepQuality]
                  ? SLEEP_QUALITY_COLOR[d.sleepQuality]
                  : 'var(--t-sleep)';
              const selected = activeDay?.date === d.date;

              return (
                <button
                  key={d.date}
                  type="button"
                  onClick={() => setPickedDate(d.date)}
                  className={`w-full flex items-center gap-2 rounded-lg px-1 py-0.5 transition ${
                    selected ? 't-card' : ''
                  }`}
                >
                  <span className="w-8 text-left text-[10px] opacity-65 shrink-0">
                    {formatShortDate(d.date)}
                  </span>
                  <div className="relative flex-1 h-4 rounded-full overflow-hidden" style={{ backgroundColor: 'color-mix(in srgb, var(--t-border) 38%, transparent)' }}>
                    {/* 00:00 午夜参考竖线 */}
                    <div
                      className="absolute top-0 bottom-0 w-[1px] opacity-35"
                      style={{
                        left: `${((24 * 60 - AXIS_START) / AXIS_SPAN) * 100}%`,
                        backgroundColor: 'var(--t-text-primary)',
                      }}
                    />
                    {hasWindow ? (
                      <div
                        className="absolute top-0.5 bottom-0.5 rounded-full transition-[left,width]"
                        style={{
                          left: `${leftPct}%`,
                          width: `${widthPct}%`,
                          backgroundColor: barColor,
                        }}
                      />
                    ) : d.sleepHours > 0 ? (
                      <div
                        className="absolute top-0.5 bottom-0.5 left-[20%] rounded-full"
                        style={{
                          width: `${Math.min(72, (d.sleepHours / 13) * 100)}%`,
                          backgroundColor: barColor,
                        }}
                      />
                    ) : null}
                  </div>
                  <span className="w-8 text-right text-[10px] font-bold opacity-75 shrink-0">
                    {d.sleepHours > 0 ? `${d.sleepHours}h` : d.napTotalMin > 0 ? `${d.napTotalMin}m` : '--'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      ) : (
        /* 时长柱状图 + 国家推荐睡眠区间高亮带 */
        <div className="relative min-h-[212px] my-auto flex items-end justify-between gap-2 pt-3 px-1">
          {/* 国家推荐区间带 */}
          <div
            className="absolute left-0 right-0 rounded-md pointer-events-none"
            style={{
              bottom: `${Math.min(88, (targets.sleepMinH / 12) * 100)}%`,
              height: `${Math.max(8, ((targets.sleepMaxH - targets.sleepMinH) / 12) * 100)}%`,
              backgroundColor: 'color-mix(in srgb, var(--t-sleep) 16%, transparent)',
              borderTop: '1px dashed color-mix(in srgb, var(--t-sleep) 55%, transparent)',
              borderBottom: '1px dashed color-mix(in srgb, var(--t-sleep) 55%, transparent)',
            }}
          />
          {days.map((d) => {
            const hPct = Math.min(100, Math.round((d.sleepHours / 12) * 100));
            const low = d.sleepHours > 0 && d.sleepHours < targets.sleepMinH;
            const selected = activeDay?.date === d.date;
            return (
              <button
                key={d.date}
                type="button"
                onClick={() => setPickedDate(d.date)}
                className={`flex-1 flex flex-col items-center gap-1 h-full justify-end rounded-lg py-0.5 ${
                  selected ? 't-card-muted' : ''
                }`}
              >
                <span className="text-[9px] tabular-nums opacity-70">
                  {d.sleepHours > 0 ? `${d.sleepHours}h` : d.napTotalMin > 0 ? `${d.napTotalMin}m` : ''}
                </span>
                <div className="w-full max-w-[24px] t-card-muted rounded-t-md h-24 flex items-end overflow-hidden">
                  <div
                    className="w-full rounded-t-md transition-[height]"
                    style={{
                      height: `${hPct}%`,
                      backgroundColor:
                        d.sleepHours === 0
                          ? 'transparent'
                          : low
                            ? 'var(--t-danger)'
                            : 'var(--t-sleep)',
                    }}
                  />
                </div>
                <span className="text-[9px] tabular-nums opacity-60">
                  {formatShortDate(d.date)}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {/* 底部选中日睡眠详情 + 质量分布徽章 */}
      <div className="flex items-center justify-between gap-2 text-[10px] tabular-nums">
        <span className="opacity-70 truncate">
          {activeDay && activeDay.sleepHours > 0
            ? `${formatShortDate(activeDay.date)}：${activeDay.sleepBedTime ?? '--'}→${activeDay.sleepWakeTime ?? '--'} · ${activeDay.sleepHours}h · 质量${activeDay.sleepQuality ?? '优'}${activeDay.sleepAwakenings > 0 ? ` · 夜醒${activeDay.sleepAwakenings}次` : ''}${activeDay.napTotalMin > 0 ? ` · 小睡${activeDay.napTotalMin}分` : ''}`
            : activeDay && activeDay.napTotalMin > 0
              ? `${formatShortDate(activeDay.date)}：零星小睡 ${activeDay.napTotalMin}分（${activeDay.napCount}次）`
              : `${countryName}推荐 ${targets.sleepMinH}-${targets.sleepMaxH}h · 本周达标 ${analytics.sleepGoodDays7} 天`}
        </span>
        <div className="flex items-center gap-1 shrink-0">
          {(['优', '良', '一般', '较差'] as SleepQuality[])
            .filter((q) => qualityCounts[q] > 0)
            .map((q) => (
              <span
                key={q}
                className="px-1.5 py-0.5 rounded-full font-bold text-[9px]"
                style={{
                  backgroundColor: `color-mix(in srgb, ${SLEEP_QUALITY_COLOR[q]} 18%, transparent)`,
                  color: SLEEP_QUALITY_COLOR[q],
                }}
              >
                {q}{qualityCounts[q]}
              </span>
            ))}
        </div>
      </div>
    </section>
  );
});

SleepVisualPanel.displayName = 'SleepVisualPanel';

/* ==================== 4. 重构：28日习惯日历（健康习惯热力打卡矩阵） ==================== */

type HabitDim = 'all' | 'diet' | 'water' | 'exercise' | 'sleep';

const HABIT_DIMS: readonly HabitDim[] = ['all', 'diet', 'water', 'exercise', 'sleep'];
const HABIT_DIM_META: Record<HabitDim, { label: string; color: string }> = {
  all: { label: '综合', color: 'var(--t-protein)' },
  diet: { label: '饮食', color: 'var(--t-protein)' },
  water: { label: '饮水', color: 'var(--t-water)' },
  exercise: { label: '运动', color: 'var(--t-carbs)' },
  sleep: { label: '睡眠', color: 'var(--t-sleep)' },
};
const WEEKDAY_SHORT = ['日', '一', '二', '三', '四', '五', '六'];

function parseDateWeekday(dateStr: string): string {
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return '';
  return WEEKDAY_SHORT[new Date(parts[0], parts[1] - 1, parts[2]).getDay()] ?? '';
}

function formatMonthDay(dateStr: string): string {
  const parts = dateStr.split('-');
  if (parts.length !== 3) return dateStr;
  return `${Number(parts[1])}/${Number(parts[2])}`;
}

function getHabitCellStyle(
  d: DayAggregate,
  targetDim: HabitDim
): { bg: string; opacity: number; active: boolean } {
  const color = HABIT_DIM_META[targetDim].color;
  if (targetDim === 'all') {
    return {
      bg: d.overallLevel === 0 ? 'var(--t-card-muted)' : color,
      opacity:
        d.overallLevel === 0
          ? 1
          : d.overallLevel === 1
            ? 0.28
            : d.overallLevel === 2
              ? 0.52
              : d.overallLevel === 3
                ? 0.78
                : 1,
      active: d.overallLevel >= 3,
    };
  }
  const lv =
    targetDim === 'diet'
      ? d.dietHit
        ? 2
        : d.hasFood
          ? 1
          : 0
      : targetDim === 'water'
        ? d.waterHit
          ? 2
          : d.water > 0
            ? 1
            : 0
        : targetDim === 'exercise'
          ? d.stepsHit
            ? 2
            : d.steps > 0
              ? 1
              : 0
          : d.sleepHit
            ? 2
            : d.sleepHours > 0
              ? 1
              : 0;
  return {
    bg: lv === 0 ? 'var(--t-card-muted)' : color,
    opacity: lv === 0 ? 1 : lv === 1 ? 0.4 : 1,
    active: lv === 2,
  };
}

export const HabitMatrixPanel: React.FC<{
  analytics: TrendsAnalytics;
  onJumpDate: (date: string) => void;
}> = React.memo(({ analytics, onJumpDate }) => {
  const [dim, setDim] = useState<HabitDim>('all');
  const [selectedDate, setSelectedDate] = useState<string>(
    analytics.last28[analytics.last28.length - 1]?.date ?? ''
  );

  const habitIdxRef = useRef(0);
  const habitSwipeAreaRef = useRef<HTMLDivElement | null>(null);
  const habitStageRef = useRef<HTMLDivElement | null>(null);
  const habitPaneRefs = useRef<Array<HTMLDivElement | null>>([]);
  const habitAnimTimerRef = useRef<number | null>(null);
  const habitCleanupEndRef = useRef<(() => void) | null>(null);

  const todayDate = analytics.last28[analytics.last28.length - 1]?.date ?? '';
  const firstDate = analytics.last28[0]?.date ?? '';
  const rangeLabel = firstDate && todayDate ? `${formatMonthDay(firstDate)}–${formatMonthDay(todayDate)}` : '';

  const selectedDay = analytics.byDate[selectedDate] ?? analytics.last28[analytics.last28.length - 1];
  const weekdayRow = useMemo(
    () => analytics.last28.slice(0, 7).map((d) => parseDateWeekday(d.date)),
    [analytics.last28]
  );

  const clearHabitAnimTimers = useCallback(() => {
    if (habitAnimTimerRef.current !== null) {
      window.clearTimeout(habitAnimTimerRef.current);
      habitAnimTimerRef.current = null;
    }
    if (habitCleanupEndRef.current) {
      habitCleanupEndRef.current();
      habitCleanupEndRef.current = null;
    }
  }, []);

  const settleHabitPanes = useCallback(
    (activeIdx: number) => {
      clearHabitAnimTimers();
      for (let i = 0; i < HABIT_DIMS.length; i++) {
        const pane = habitPaneRefs.current[i];
        if (!pane) continue;
        pane.style.transition = '';
        pane.style.willChange = 'auto';
        if (i === activeIdx) {
          pane.style.visibility = '';
          pane.style.opacity = '';
          pane.style.pointerEvents = 'auto';
          pane.style.transform = 'translate3d(0, 0, 0)';
        } else {
          pane.style.visibility = 'hidden';
          pane.style.opacity = '0';
          pane.style.pointerEvents = 'none';
          pane.style.transform = 'translate3d(-200%, 0, 0)';
        }
      }
    },
    [clearHabitAnimTimers]
  );

  const animateHabitTransition = useCallback(
    (fromIdx: number, toIdx: number, dir: 1 | -1, startOffsetPx = 0) => {
      const stage = habitStageRef.current;
      const fromPane = habitPaneRefs.current[fromIdx];
      const toPane = habitPaneRefs.current[toIdx];
      const stride = (stage?.clientWidth || 300) + 16;
      if (!fromPane || !toPane || stride <= 16) {
        settleHabitPanes(toIdx);
        return;
      }
      clearHabitAnimTimers();

      for (let i = 0; i < HABIT_DIMS.length; i++) {
        const pane = habitPaneRefs.current[i];
        if (!pane) continue;
        if (i !== fromIdx && i !== toIdx) {
          pane.style.transition = '';
          pane.style.visibility = 'hidden';
          pane.style.opacity = '0';
          pane.style.pointerEvents = 'none';
          pane.style.transform = 'translate3d(-200%, 0, 0)';
          pane.style.willChange = 'auto';
        }
      }

      fromPane.style.visibility = '';
      fromPane.style.opacity = '';
      fromPane.style.pointerEvents = 'none';
      fromPane.style.willChange = 'transform';
      fromPane.style.transition = 'none';
      fromPane.style.transform = `translate3d(${startOffsetPx.toFixed(1)}px, 0, 0)`;

      toPane.style.visibility = '';
      toPane.style.opacity = '';
      toPane.style.pointerEvents = 'auto';
      toPane.style.willChange = 'transform';
      toPane.style.transition = 'none';
      toPane.style.transform = `translate3d(${(dir * stride + startOffsetPx).toFixed(1)}px, 0, 0)`;

      const finalize = () => {
        settleHabitPanes(toIdx);
      };

      const runGlide = () => {
        const easing = 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)';
        fromPane.style.transition = easing;
        toPane.style.transition = easing;
        fromPane.style.transform = `translate3d(${(-dir * stride).toFixed(1)}px, 0, 0)`;
        toPane.style.transform = 'translate3d(0, 0, 0)';

        const onEnd = (ev: TransitionEvent) => {
          if (ev.target === toPane && ev.propertyName === 'transform') finalize();
        };
        toPane.addEventListener('transitionend', onEnd);
        habitCleanupEndRef.current = () => {
          toPane.removeEventListener('transitionend', onEnd);
        };
        habitAnimTimerRef.current = window.setTimeout(finalize, 220);
      };

      if (Math.abs(startOffsetPx) > 0.5) {
        runGlide();
      } else {
        afterNextVsync(runGlide);
      }
    },
    [clearHabitAnimTimers, settleHabitPanes]
  );

  const selectDim = useCallback(
    (next: HabitDim) => {
      const curIdx = habitIdxRef.current;
      const nextIdx = HABIT_DIMS.indexOf(next);
      if (nextIdx < 0 || nextIdx === curIdx) return;
      const dir: 1 | -1 = nextIdx > curIdx ? 1 : -1;
      habitIdxRef.current = nextIdx;
      setDim(next);
      animateHabitTransition(curIdx, nextIdx, dir, 0);
    },
    [animateHabitTransition]
  );

  useLayoutEffect(() => {
    settleHabitPanes(habitIdxRef.current);
    return clearHabitAnimTimers;
  }, [settleHabitPanes, clearHabitAnimTimers]);

  useEffect(() => {
    const area = habitSwipeAreaRef.current;
    if (!area) return;

    let mode: 'idle' | 'pending' | 'horizontal' | 'vertical' = 'idle';
    let activeTouchId: number | null = null;
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastTs = 0;
    let velocityX = 0;
    let offsetX = 0;
    let dragDir: 1 | -1 | 0 = 0;
    let neighborIdx = -1;
    let rafId: number | null = null;
    let suppressClickUntil = 0;

    const cancelRaf = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const applyLiveDrag = (dx: number) => {
      const stage = habitStageRef.current;
      const stride = (stage?.clientWidth || 300) + 16;
      const curIdx = habitIdxRef.current;
      const dir: 1 | -1 = dx < 0 ? 1 : -1;
      const targetIdx = (curIdx + dir + HABIT_DIMS.length) % HABIT_DIMS.length;
      dragDir = dir;
      neighborIdx = targetIdx;

      for (let i = 0; i < HABIT_DIMS.length; i++) {
        const pane = habitPaneRefs.current[i];
        if (!pane) continue;
        if (i === curIdx) {
          pane.style.visibility = '';
          pane.style.opacity = '';
          pane.style.pointerEvents = 'auto';
          pane.style.willChange = 'transform';
          pane.style.transition = 'none';
          pane.style.transform = `translate3d(${dx.toFixed(1)}px, 0, 0)`;
        } else if (i === targetIdx) {
          pane.style.visibility = '';
          pane.style.opacity = '';
          pane.style.pointerEvents = 'none';
          pane.style.willChange = 'transform';
          pane.style.transition = 'none';
          pane.style.transform = `translate3d(${(dir * stride + dx).toFixed(1)}px, 0, 0)`;
        } else {
          pane.style.visibility = 'hidden';
          pane.style.opacity = '0';
          pane.style.pointerEvents = 'none';
          pane.style.transition = '';
          pane.style.transform = 'translate3d(-200%, 0, 0)';
          pane.style.willChange = 'auto';
        }
      }
    };

    const snapBackDrag = (fromIdx: number, nIdx: number, dir: 1 | -1) => {
      const stage = habitStageRef.current;
      const stride = (stage?.clientWidth || 300) + 16;
      const fromPane = habitPaneRefs.current[fromIdx];
      const nPane = nIdx >= 0 ? habitPaneRefs.current[nIdx] : null;
      clearHabitAnimTimers();
      const easing = 'transform 170ms cubic-bezier(0.22, 1, 0.36, 1)';
      if (fromPane) {
        fromPane.style.transition = easing;
        fromPane.style.transform = 'translate3d(0, 0, 0)';
      }
      if (nPane) {
        nPane.style.transition = easing;
        nPane.style.transform = `translate3d(${(dir * stride).toFixed(1)}px, 0, 0)`;
      }
      const finalize = () => settleHabitPanes(fromIdx);
      if (fromPane) {
        const onEnd = (ev: TransitionEvent) => {
          if (ev.target === fromPane && ev.propertyName === 'transform') finalize();
        };
        fromPane.addEventListener('transitionend', onEnd);
        habitCleanupEndRef.current = () => {
          fromPane.removeEventListener('transitionend', onEnd);
        };
      }
      habitAnimTimerRef.current = window.setTimeout(finalize, 210);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (activeTouchId !== null || e.touches.length !== 1) return;
      e.stopPropagation();
      clearHabitAnimTimers();
      cancelRaf();
      const t = e.touches[0];
      activeTouchId = t.identifier;
      startX = t.clientX;
      startY = t.clientY;
      lastX = startX;
      lastTs = performance.now();
      velocityX = 0;
      offsetX = 0;
      dragDir = 0;
      neighborIdx = -1;
      mode = 'pending';
    };

    const onTouchMove = (e: TouchEvent) => {
      if (activeTouchId === null || mode === 'idle' || mode === 'vertical') return;
      const t = findTouchById(e.touches, activeTouchId);
      if (!t) {
        finishDrag(true);
        return;
      }
      const curX = t.clientX;
      const curY = t.clientY;
      const dx = curX - startX;
      const dy = curY - startY;

      if (mode === 'pending') {
        if (!e.cancelable) {
          mode = 'vertical';
          return;
        }
        if (Math.abs(dy) > 9 && Math.abs(dy) >= Math.abs(dx) * 1.15) {
          mode = 'vertical';
          return;
        }
        if (Math.abs(dx) > 7 && Math.abs(dx) > Math.abs(dy) * 1.15) {
          mode = 'horizontal';
          e.stopPropagation();
        } else {
          return;
        }
      }

      if (!e.cancelable) {
        finishDrag(true);
        return;
      }
      e.stopPropagation();
      e.preventDefault();

      const now = performance.now();
      const dt = Math.max(4, now - lastTs);
      velocityX = velocityX * 0.4 + ((curX - lastX) / dt) * 0.6;
      lastX = curX;
      lastTs = now;
      const width = habitStageRef.current?.clientWidth || 300;
      offsetX = Math.max(-width, Math.min(width, dx));

      if (rafId === null) {
        rafId = requestAnimationFrame(() => {
          rafId = null;
          if (mode !== 'horizontal') return;
          applyLiveDrag(offsetX);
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
      cancelRaf();
      suppressClickUntil = performance.now() + 220;

      const width = habitStageRef.current?.clientWidth || 300;
      const curIdx = habitIdxRef.current;
      const dir: 1 | -1 = dragDir !== 0 ? dragDir : offsetX < 0 ? 1 : -1;
      const targetIdx =
        neighborIdx >= 0
          ? neighborIdx
          : (curIdx + dir + HABIT_DIMS.length) % HABIT_DIMS.length;
      const commitDist = Math.min(34, width * 0.14);
      const shouldCommit =
        !cancelled &&
        (Math.abs(offsetX) >= commitDist ||
          (Math.abs(offsetX) >= 12 && Math.abs(velocityX) >= 0.22));

      if (!shouldCommit) {
        snapBackDrag(curIdx, targetIdx, dir);
        return;
      }

      habitIdxRef.current = targetIdx;
      setDim(HABIT_DIMS[targetIdx]);
      animateHabitTransition(curIdx, targetIdx, dir, offsetX);
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (!shouldEndPrimaryTouch(e, activeTouchId)) return;
      finishDrag(false);
    };
    const onTouchCancel = () => finishDrag(true);
    const detachInterrupt = attachGestureInterruptGuards(() => {
      if (activeTouchId !== null || mode === 'horizontal') finishDrag(true);
    });
    const onClickCapture = (e: MouseEvent) => {
      if (performance.now() < suppressClickUntil) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    area.addEventListener('click', onClickCapture, true);
    area.addEventListener('touchstart', onTouchStart, { passive: true });
    area.addEventListener('touchmove', onTouchMove, { passive: false });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchCancel, { passive: true });

    return () => {
      detachInterrupt();
      cancelRaf();
      area.removeEventListener('click', onClickCapture, true);
      area.removeEventListener('touchstart', onTouchStart);
      area.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchCancel);
    };
  }, [animateHabitTransition, clearHabitAnimTimers, settleHabitPanes]);

  return (
    <section className="t-card trend-card-perf rounded-[22px] p-3.5 h-full flex-1 flex flex-col gap-2.5">
      {/* 顶栏：标题 + 日期区间 + 连续天数 */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Calendar className="w-4 h-4 shrink-0" style={{ color: 'var(--t-accent)' }} />
          <span className="text-xs font-extrabold shrink-0">28日习惯日历</span>
          {rangeLabel && (
            <span className="text-[10px] tabular-nums opacity-50 truncate">{rangeLabel}</span>
          )}
        </div>
        <span className="t-pill-soft px-2 py-0.5 rounded-full text-[10px] font-bold tabular-nums shrink-0">
          连续 {analytics.streakDays} 天
        </span>
      </div>

      {/* 维度按钮仅支持点击切换；隔离外层与内层滑动手势 */}
      <div
        data-no-page-swipe="true"
        data-no-trends-swipe="true"
        onTouchStart={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
      >
        <SegmentedControl<HabitDim>
          options={HABIT_DIMS.map((k) => ({ value: k, label: HABIT_DIM_META[k].label }))}
          value={dim}
          onChange={selectDim}
          surface="muted"
          fullWidth
          radiusClass="rounded-xl"
          thumbRadiusClass="rounded-lg"
          className="p-0.5 gap-1"
          itemClassName="py-1 text-[11px] font-bold"
          inactiveClassName="opacity-70 hover:opacity-100"
          ariaLabel="习惯维度"
        />
      </div>

      {/* 5 维度预挂载 GPU 循环滑动舞台（与体态面板一致） */}
      <div
        ref={habitSwipeAreaRef}
        data-no-page-swipe="true"
        data-no-trends-swipe="true"
        className="relative flex flex-col"
      >
        <div ref={habitStageRef} className="relative grid overflow-hidden">
          {HABIT_DIMS.map((paneDim, paneIdx) => {
            const paneMeta = HABIT_DIM_META[paneDim];
            const isPaneActive = dim === paneDim;
            const hitDays28 = analytics.last28.filter((d) => {
              if (paneDim === 'all') return d.overallLevel >= 2;
              if (paneDim === 'diet') return d.dietHit;
              if (paneDim === 'water') return d.waterHit;
              if (paneDim === 'exercise') return d.stepsHit;
              return d.sleepHit;
            }).length;
            const hitRatePct = Math.round((hitDays28 / 28) * 100);
            return (
              <div
                key={paneDim}
                ref={(node) => {
                  habitPaneRefs.current[paneIdx] = node;
                }}
                aria-hidden={!isPaneActive}
                className="col-start-1 row-start-1 min-w-0 flex flex-col gap-2"
                style={
                  !isPaneActive
                    ? {
                        visibility: 'hidden',
                        opacity: 0,
                        transform: 'translate3d(-200%, 0, 0)',
                        pointerEvents: 'none',
                      }
                    : undefined
                }
              >
                {/* 紧凑进度 + 内联图例 */}
                <div className="space-y-1.5 tabular-nums">
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: paneMeta.color }}
                      />
                      <b className="text-[11px] shrink-0">{paneMeta.label}</b>
                      <span className="opacity-65 shrink-0">{hitDays28}/28</span>
                      <b className="shrink-0" style={{ color: paneMeta.color }}>{hitRatePct}%</b>
                    </div>
                    <div className="flex items-center gap-1.5 text-[9px] font-semibold opacity-65 shrink-0">
                      {paneDim === 'all' ? (
                        <>
                          <span>少</span>
                          <span className="flex items-center gap-0.5">
                            {[0, 0.28, 0.52, 0.78, 1].map((op, i) => (
                              <span
                                key={i}
                                className="w-2 h-2 rounded-[2px]"
                                style={{
                                  backgroundColor: i === 0 ? 'var(--t-card-muted)' : paneMeta.color,
                                  opacity: i === 0 ? 1 : op,
                                }}
                              />
                            ))}
                          </span>
                          <span>多</span>
                        </>
                      ) : (
                        <>
                          <span className="inline-flex items-center gap-0.5">
                            <span className="w-2 h-2 rounded-[2px]" style={{ backgroundColor: 'var(--t-card-muted)' }} />
                            未记
                          </span>
                          <span className="inline-flex items-center gap-0.5">
                            <span className="w-2 h-2 rounded-[2px]" style={{ backgroundColor: paneMeta.color, opacity: 0.4 }} />
                            已记
                          </span>
                          <span className="inline-flex items-center gap-0.5">
                            <span className="w-2 h-2 rounded-[2px]" style={{ backgroundColor: paneMeta.color }} />
                            达标
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                  <div className="h-1 rounded-full t-card-muted overflow-hidden">
                    <div
                      className="h-full rounded-full transition-[width] duration-300"
                      style={{ width: `${hitRatePct}%`, backgroundColor: paneMeta.color }}
                    />
                  </div>
                </div>

                {/* 星期头 + 紧凑 4×7 日历格 */}
                <div className="space-y-1">
                  <div className="grid grid-cols-7 gap-1 text-center text-[9px] font-semibold opacity-45">
                    {weekdayRow.map((w, idx) => (
                      <span key={idx}>{w}</span>
                    ))}
                  </div>

                  <div className="grid grid-cols-7 gap-1 tabular-nums">
                    {analytics.last28.map((d) => {
                      const st = getHabitCellStyle(d, paneDim);
                      const isPicked = selectedDay?.date === d.date;
                      const isTodayCell = d.date === todayDate;
                      const [, mm, dd] = d.date.split('-').map(Number);
                      const isFirstOfMonth = dd === 1;
                      return (
                        <button
                          key={d.date}
                          type="button"
                          onClick={() => setSelectedDate(d.date)}
                          className="relative h-7 rounded-lg flex items-center justify-center transition active:scale-95"
                          style={{
                            backgroundColor: st.bg,
                            opacity: st.opacity,
                            color: st.active ? 'var(--t-on-solid)' : 'var(--t-text-primary)',
                            boxShadow: isPicked
                              ? 'inset 0 0 0 2px var(--t-accent)'
                              : isTodayCell
                                ? 'inset 0 0 0 1px color-mix(in srgb, var(--t-text-primary) 28%, transparent)'
                                : undefined,
                          }}
                        >
                          <span className={`${isFirstOfMonth ? 'text-[9px]' : 'text-[11px]'} font-extrabold leading-none`}>
                            {isFirstOfMonth ? `${mm}/${dd}` : dd}
                          </span>
                          {isTodayCell && (
                            <span
                              aria-hidden="true"
                              className="absolute bottom-[3px] w-1 h-1 rounded-full"
                              style={{
                                backgroundColor: st.active ? 'var(--t-on-solid)' : 'var(--t-accent)',
                              }}
                            />
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* 选中日快照卡（位于滑页隔离区外，便于滑动切页） */}
      {selectedDay && (
        <div className="t-card-muted rounded-xl px-2.5 py-2 space-y-1.5 tabular-nums mt-auto">
          <div className="flex items-center justify-between gap-1.5 text-[11px]">
            <span className="font-extrabold truncate">
              {formatMonthDay(selectedDay.date)} 周{parseDateWeekday(selectedDay.date)}
              {selectedDay.date === todayDate ? ' · 今日' : ''}
            </span>
            <button
              type="button"
              onClick={() => onJumpDate(selectedDay.date)}
              className="text-[10px] font-bold px-2 py-0.5 rounded-full t-btn-accent inline-flex items-center gap-0.5 active:scale-95 transition shrink-0"
            >
              查看该日 <ArrowUpRight className="w-3 h-3" />
            </button>
          </div>
          <div className="grid grid-cols-4 gap-1 text-center text-[10px]">
            {[
              {
                key: 'diet',
                Icon: Utensils,
                color: 'var(--t-protein)',
                val: `${selectedDay.intake}`,
                sub: 'kcal',
                hit: selectedDay.dietHit,
              },
              {
                key: 'water',
                Icon: Droplets,
                color: 'var(--t-water)',
                val: `${selectedDay.water}`,
                sub: 'ml',
                hit: selectedDay.waterHit,
              },
              {
                key: 'exercise',
                Icon: Footprints,
                color: 'var(--t-carbs)',
                val: `${selectedDay.steps}`,
                sub: '步',
                hit: selectedDay.stepsHit,
              },
              {
                key: 'sleep',
                Icon: Moon,
                color: 'var(--t-sleep)',
                val: selectedDay.sleepHours > 0 ? `${selectedDay.sleepHours}h` : '--',
                sub: selectedDay.sleepQuality ?? '睡眠',
                hit: selectedDay.sleepHit,
              },
            ].map((m) => (
              <div key={m.key} className="relative t-card rounded-lg py-1.5 px-1">
                <span
                  aria-hidden="true"
                  className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full"
                  style={{
                    backgroundColor: m.hit ? m.color : 'var(--t-border)',
                  }}
                />
                <m.Icon className="w-3 h-3 mx-auto opacity-75" style={{ color: m.color }} />
                <div className="font-extrabold mt-0.5 truncate">{m.val}</div>
                <div className="text-[8px] opacity-50">{m.sub}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
});

HabitMatrixPanel.displayName = 'HabitMatrixPanel';

/* ==================== 5. 紧凑小型组件（火花线 / 圆环 / 半圆表盘） ==================== */

export const MiniSparkline: React.FC<{
  values: number[];
  color: string;
  width?: number;
  height?: number;
}> = React.memo(({ values, color, width = 64, height = 22 }) => {
  if (values.length < 2) {
    return (
      <div
        className="rounded-full opacity-35"
        style={{ width, height: 3, backgroundColor: color }}
      />
    );
  }
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(1e-3, max - min);
  const pts = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * (width - 4) + 2;
      const y = height - 3 - ((v - min) / span) * (height - 6);
      return `${i === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width={width} height={height} className="shrink-0">
      <path d={pts} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
});

MiniSparkline.displayName = 'MiniSparkline';

export const MiniProgressRing: React.FC<{
  pct: number;
  color: string;
  label: string;
  valueText: string;
  size?: number;
}> = ({ pct, color, label, valueText, size = 56 }) => {
  const clamped = Math.max(0, Math.min(100, pct));
  const r = (size - 8) / 2;
  const c = 2 * Math.PI * r;
  const offset = c * (1 - clamped / 100);
  return (
    <div className="flex flex-col items-center gap-1 tabular-nums">
      <div className="relative" style={{ width: size, height: size }}>
        <svg viewBox={`0 0 ${size} ${size}`} className="w-full h-full -rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke="currentColor"
            strokeOpacity="0.12"
            strokeWidth="5"
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={r}
            fill="none"
            stroke={color}
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={c}
            strokeDashoffset={offset}
          />
        </svg>
        <div className="absolute inset-0 flex items-center justify-center text-[11px] font-black">
          {valueText}
        </div>
      </div>
      <span className="text-[10px] opacity-65 font-semibold">{label}</span>
    </div>
  );
};

export const SemiGaugeHero: React.FC<{ score: number; subtitle: string }> = ({
  score,
  subtitle,
}) => {
  const clamped = Math.max(0, Math.min(100, score));
  const arcLen = Math.PI * 66;
  const dashOffset = arcLen * (1 - clamped / 100);
  return (
    <div className="flex flex-col items-center">
      <div className="relative w-44 h-24">
        <svg viewBox="0 0 160 92" className="w-full h-full">
          <path
            d="M 14 82 A 66 66 0 0 1 146 82"
            fill="none"
            stroke="currentColor"
            strokeOpacity="0.12"
            strokeWidth="10"
            strokeLinecap="round"
          />
          <path
            d="M 14 82 A 66 66 0 0 1 146 82"
            fill="none"
            stroke="var(--t-protein)"
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={arcLen}
            strokeDashoffset={dashOffset}
          />
        </svg>
        <div className="absolute inset-x-0 bottom-0 text-center tabular-nums">
          <div className="text-3xl font-black leading-none">{clamped}</div>
          <div className="text-[10px] opacity-60 mt-1">{subtitle}</div>
        </div>
      </div>
    </div>
  );
};

export const WeeklyJournalDigest: React.FC<{
  analytics: TrendsAnalytics;
  targets: DailyTargets;
  lateNightUsed: number;
  lateNightMax: number;
}> = ({ analytics, targets, lateNightUsed, lateNightMax }) => {
  const summary = (() => {
    const parts: string[] = [];
    if (analytics.avgSleep7 > 0) {
      parts.push(
        `近 7 日平均睡眠 ${analytics.avgSleep7} 小时（规律度 ${analytics.sleepRegularityScore} 分）`
      );
    }
    if (analytics.avgIntake7 > 0) {
      const diff = analytics.avgIntake7 - targets.calories;
      parts.push(
        diff > 120
          ? `日均摄入略高于目标 ${diff} kcal`
          : `日均摄入 ${analytics.avgIntake7} kcal 控卡稳健`
      );
    }
    if (analytics.streakDays > 0) {
      parts.push(`已连续记录 ${analytics.streakDays} 天`);
    }
    if (lateNightUsed > lateNightMax) {
      parts.push(`本月宵夜偏多（${lateNightUsed}/${lateNightMax}次），建议减少夜间进食`);
    }
    return parts.length > 0
      ? `${parts.join('，')}。`
      : '暂无数据';
  })();

  return (
    <div className="t-card p-4 space-y-1.5">
      <div className="flex items-center justify-between text-xs font-bold">
        <span className="inline-flex items-center gap-1.5">
          <Sparkles className="w-3.5 h-3.5" style={{ color: 'var(--t-accent)' }} />
          本周手账摘录
        </span>
        <span className="text-[10px] t-pill-soft px-2 py-0.5 rounded-full tabular-nums">
          节律 {analytics.rhythmScore} 分
        </span>
      </div>
      <p className="text-xs leading-relaxed opacity-80">{summary}</p>
    </div>
  );
};

export const QuickVitalShortcuts: React.FC<{
  todaySleepText: string;
  todaySteps: number;
  urinationCount: number;
  bowelCount: number;
  lateNightUsed: number;
  lateNightMax: number;
  lateNightOver: boolean;
  onOpenSleepModal: () => void;
  onOpenStepsModal: () => void;
  onOpenToiletModal: () => void;
}> = React.memo(
  ({
    todaySleepText,
    todaySteps,
    urinationCount,
    bowelCount,
    lateNightUsed,
    lateNightMax,
    lateNightOver,
    onOpenSleepModal,
    onOpenStepsModal,
    onOpenToiletModal,
  }) => (
    <div className="grid grid-cols-2 gap-2 tabular-nums">
      <button
        type="button"
        onClick={onOpenSleepModal}
        className="t-card trend-card-perf p-3 text-left flex items-center justify-between gap-2 active:scale-[0.98] transition"
      >
        <div className="min-w-0 space-y-0.5">
          <div className="text-[10px] font-bold flex items-center gap-1 opacity-75">
            <Moon className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--t-sleep)' }} />
            <span>睡眠</span>
          </div>
          <div className="text-[9px] opacity-55">今日睡眠</div>
        </div>
        <div
          className="text-sm font-black truncate shrink-0"
          style={{ color: todaySleepText === '未记录' ? 'var(--t-sleep)' : 'var(--t-text-primary)' }}
        >
          {todaySleepText}
        </div>
      </button>
      <button
        type="button"
        onClick={onOpenStepsModal}
        className="t-card trend-card-perf p-3 text-left flex items-center justify-between gap-2 active:scale-[0.98] transition"
      >
        <div className="min-w-0 space-y-0.5">
          <div className="text-[10px] font-bold flex items-center gap-1 opacity-75">
            <Footprints className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--t-protein)' }} />
            <span>步数</span>
          </div>
          <div className="text-[9px] opacity-55">今日步数</div>
        </div>
        <div className="text-sm font-black truncate shrink-0">
          {todaySteps.toLocaleString()}
        </div>
      </button>
      <button
        type="button"
        onClick={onOpenToiletModal}
        className="t-card trend-card-perf p-3 text-left flex items-center justify-between gap-2 active:scale-[0.98] transition"
      >
        <div className="min-w-0 space-y-0.5">
          <div className="text-[10px] font-bold flex items-center gap-1 opacity-75">
            <Activity className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--t-carbs)' }} />
            <span>如厕</span>
          </div>
          <div className="text-[9px] opacity-55">排尿 / 排便</div>
        </div>
        <div className="text-sm font-black shrink-0">
          {urinationCount} / {bowelCount}
        </div>
      </button>
      <div className="t-card trend-card-perf p-3 flex items-center justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <div className="text-[10px] font-bold opacity-75">月宵夜</div>
          <div className="text-[9px] opacity-55">{lateNightOver ? '建议节制' : '节律良好'}</div>
        </div>
        <div
          className="text-sm font-black shrink-0"
          style={{ color: lateNightOver ? 'var(--t-danger)' : 'var(--t-text-primary)' }}
        >
          {lateNightUsed}/{lateNightMax}
        </div>
      </div>
    </div>
  )
);

QuickVitalShortcuts.displayName = 'QuickVitalShortcuts';
