import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Calendar,
  ChevronDown,
  Flame,
  Moon,
  Scale,
} from 'lucide-react';
import type {
  DailyBodyMetric,
  DailyTargets,
  ExerciseLogEntry,
  FoodLogEntry,
  LayoutId,
  PendingScaleReading,
  UserProfile,
} from '../types/health';
import { round1, type MonthlyLateNightAdvice } from '../utils/nutrition';
import { MetricInputModal, type MetricFieldConfig } from './MetricInputModal';
import { SegmentedControl } from './SegmentedControl';
import {
  BodyTrendPanel,
  buildTrendsAnalytics,
  EnergyBalancePanel,
  formatCircularMin,
  HabitMatrixPanel,
  MiniSparkline,
  SleepVisualPanel,
  WeeklyJournalDigest,
  type TrendsAnalytics,
} from './trends/TrendPanels';
import { smartScrollExpandedIntoView } from '../utils/smartExpandScroll';
import {
  attachGestureInterruptGuards,
  findTouchById,
  shouldEndPrimaryTouch,
} from '../utils/touchTracking';

interface TrendsTabProps {
  isActive?: boolean;
  layoutId: LayoutId;
  profile: UserProfile;
  todayStr: string;
  countryName: string;
  foodLogs: FoodLogEntry[];
  exerciseLogs: ExerciseLogEntry[];
  bodyMetrics: Record<string, DailyBodyMetric>;
  pendingScaleReadings?: PendingScaleReading[];
  targets: DailyTargets;
  lateNightAdvice: MonthlyLateNightAdvice;
  onOpenSleepModal: () => void;
  onOpenStepsModal?: () => void;
  onOpenToiletModal?: () => void;
  onOpenDietModal?: (tab?: 'scan' | 'search') => void;
  onDeleteScaleEntry?: (dateStr: string, entryId: string) => void;
  onDeletePendingScale?: (readingId: string) => void;
  onAssignPendingScale?: (reading: PendingScaleReading) => void;
  onSaveBodyMetric: (updated: DailyBodyMetric) => void;
  onJumpToDate: (dateStr: string) => void;
}

type FocusSection = 'body' | 'energy' | 'sleep' | 'habit';
type QuickBodyMetricKind = 'weight' | 'fat' | 'waist';

const FOCUS_ORDER: readonly FocusSection[] = ['body', 'energy', 'sleep', 'habit'];

function buildMetricsAnalyticsSignature(
  bodyMetrics: Record<string, DailyBodyMetric>,
  todayStr: string
): string {
  const keys = Object.keys(bodyMetrics).sort();
  const parts: string[] = [];
  for (const k of keys) {
    const m = bodyMetrics[k];
    if (!m) continue;
    const stepBucket = k === todayStr ? Math.floor((m.steps ?? 0) / 50) : m.steps ?? 0;
    const napCount = m.napLogs?.length ?? 0;
    const napMin = napCount > 0 ? m.napLogs!.reduce((s, n) => s + n.durationMin, 0) : 0;
    parts.push(
      `${k}|${m.weightKg ?? ''}|${m.bodyFatPct ?? ''}|${m.waistCm ?? ''}|${m.sleepHours ?? ''}|${m.sleepBedTime ?? ''}|${m.sleepWakeTime ?? ''}|${m.sleepQuality ?? ''}|${m.sleepAwakenings ?? ''}|${napCount}:${napMin}|${m.waterMl ?? 0}|${stepBucket}|${m.urinationCount ?? 0}|${m.bowelLogs?.length ?? 0}`
    );
  }
  return parts.join(';');
}

export const TrendsTab: React.FC<TrendsTabProps> = React.memo(
  ({
    isActive = true,
    layoutId,
    profile,
    todayStr,
    countryName,
    foodLogs,
    exerciseLogs,
    bodyMetrics,
    pendingScaleReadings = [],
    targets,
    lateNightAdvice,
    onOpenSleepModal,
    onOpenDietModal,
    onDeleteScaleEntry,
    onDeletePendingScale,
    onAssignPendingScale,
    onSaveBodyMetric,
    onJumpToDate,
  }) => {
    const metricsSig = useMemo(
      () => buildMetricsAnalyticsSignature(bodyMetrics, todayStr),
      [bodyMetrics, todayStr]
    );

    const analyticsCacheRef = useRef<{
      key: string;
      value: TrendsAnalytics;
      foodLogs: FoodLogEntry[];
      exerciseLogs: ExerciseLogEntry[];
      targets: DailyTargets;
    } | null>(null);

    const analytics = useMemo(() => {
      const cached = analyticsCacheRef.current;
      if (!isActive && cached) {
        return cached.value;
      }
      const key = `${todayStr}::${metricsSig}`;
      if (
        cached &&
        cached.key === key &&
        cached.foodLogs === foodLogs &&
        cached.exerciseLogs === exerciseLogs &&
        cached.targets === targets
      ) {
        return cached.value;
      }
      const computed = buildTrendsAnalytics(
        todayStr,
        foodLogs,
        exerciseLogs,
        bodyMetrics,
        targets
      );
      analyticsCacheRef.current = {
        key,
        value: computed,
        foodLogs,
        exerciseLogs,
        targets,
      };
      return computed;
    }, [isActive, todayStr, foodLogs, exerciseLogs, bodyMetrics, metricsSig, targets]);

    const [focusSection, setFocusSection] = useState<FocusSection>('body');
    const [swipeDir, setSwipeDir] = useState<1 | -1 | 0>(0);
    const [zenOpen, setZenOpen] = useState<FocusSection | null>(null);
    const [quickMetricModal, setQuickMetricModal] = useState<QuickBodyMetricKind | null>(null);
    const zenCardRefs = useRef<Partial<Record<FocusSection, HTMLDivElement | null>>>({});
    const pendingZenScrollRef = useRef<{ sec: FocusSection; prevOffsetTop: number | null } | null>(
      null
    );
    const swipeAreaRef = useRef<HTMLDivElement | null>(null);
    const focusIdxRef = useRef(0);
    const focusIdx = FOCUS_ORDER.indexOf(focusSection);
    focusIdxRef.current = focusIdx;

    const selectFocus = useCallback((next: FocusSection) => {
      const curIdx = focusIdxRef.current;
      const nextIdx = FOCUS_ORDER.indexOf(next);
      if (nextIdx === curIdx) return;
      setSwipeDir(nextIdx > curIdx ? 1 : -1);
      setFocusSection(next);
    }, []);

    // 趋势子页签 120Hz 左右跟手滑动切换（首尾边界自动让位给外层主页翻页）
    useEffect(() => {
      const area = swipeAreaRef.current;
      if (!area || layoutId === 'zen_list') return;

      let mode: 'idle' | 'pending' | 'horizontal' | 'vertical' = 'idle';
      let activeTouchId: number | null = null;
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

      const resetVisual = (animate: boolean) => {
        area.style.transition = animate
          ? 'transform 210ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease-out'
          : 'none';
        area.style.transform = 'translate3d(0, 0, 0)';
        area.style.opacity = '1';
        if (animate) {
          animTimer = window.setTimeout(() => {
            animTimer = null;
            area.style.transition = '';
            area.style.transform = '';
            area.style.opacity = '';
            area.style.willChange = 'auto';
          }, 220);
        } else {
          area.style.willChange = 'auto';
        }
      };

      const onTouchStart = (e: TouchEvent) => {
        if (activeTouchId !== null || e.touches.length !== 1) return;
        const target = e.target as HTMLElement | null;
        if (target?.closest('input, textarea, select, [role="slider"], [data-no-page-swipe="true"], [data-no-trends-swipe="true"]')) return;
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
          if (Math.abs(dx) > 10 && Math.abs(dx) > Math.abs(dy) * 1.25) {
            mode = 'horizontal';
            area.style.willChange = 'transform, opacity';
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
        offsetX = Math.max(-140, Math.min(140, dx));

        if (rafId === null) {
          rafId = requestAnimationFrame(() => {
            rafId = null;
            if (mode !== 'horizontal') return;
            const progress = Math.min(1, Math.abs(offsetX) / 140);
            area.style.transition = 'none';
            area.style.transform = `translate3d(${(offsetX * 0.48).toFixed(1)}px, 0, 0)`;
            area.style.opacity = (1 - progress * 0.25).toFixed(3);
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
          (Math.abs(offsetX) >= 44 || (Math.abs(offsetX) >= 20 && Math.abs(velocityX) >= 0.32));

        if (!shouldCommit) {
          resetVisual(true);
          return;
        }

        const idx = focusIdxRef.current;
        const dir: 1 | -1 = offsetX < 0 ? 1 : -1;
        const nextIdx = (idx + dir + FOCUS_ORDER.length) % FOCUS_ORDER.length;

        area.style.transition = 'transform 110ms ease-in, opacity 100ms ease-in';
        area.style.transform = `translate3d(${-dir * 34}px, 0, 0)`;
        area.style.opacity = '0.2';

        animTimer = window.setTimeout(() => {
          setSwipeDir(dir);
          setFocusSection(FOCUS_ORDER[nextIdx]);
          area.style.transition = 'none';
          area.style.transform = `translate3d(${dir * 30}px, 0, 0)`;
          area.style.opacity = '0.25';
          rafId = requestAnimationFrame(() => {
            rafId = null;
            resetVisual(true);
          });
        }, 110);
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
        cancelTimers();
        area.removeEventListener('click', onClickCapture, true);
        area.removeEventListener('touchstart', onTouchStart);
        area.removeEventListener('touchmove', onTouchMove);
        window.removeEventListener('touchend', onTouchEnd);
        window.removeEventListener('touchcancel', onTouchCancel);
      };
    }, [layoutId]);

    useLayoutEffect(() => {
      const pending = pendingZenScrollRef.current;
      if (!pending) return;
      pendingZenScrollRef.current = null;
      const node = zenCardRefs.current[pending.sec] ?? null;
      const scroller = (node?.closest('.app-scroll') as HTMLElement | null) ?? null;
      return smartScrollExpandedIntoView(scroller, node, pending.prevOffsetTop, 10);
    }, [zenOpen]);

    const todayMetric = bodyMetrics[todayStr] ?? { date: todayStr, waterMl: 0 };

    const weightValues14 = useMemo(
      () =>
        analytics.last14
          .map((d) => d.weightKg)
          .filter((v): v is number => typeof v === 'number'),
      [analytics.last14]
    );
    const fatValues14 = useMemo(
      () =>
        analytics.last14
          .map((d) => d.bodyFatPct)
          .filter((v): v is number => typeof v === 'number'),
      [analytics.last14]
    );
    const intakeValues7 = useMemo(() => analytics.last7.map((d) => d.intake), [analytics.last7]);
    const sleepValues7 = useMemo(() => analytics.last7.map((d) => d.sleepHours), [analytics.last7]);

    const latestWeight = weightValues14[weightValues14.length - 1] ?? profile.weightKg;
    const latestFat = fatValues14[fatValues14.length - 1] ?? profile.bodyFatPct;
    const weightDelta14 =
      weightValues14.length >= 2
        ? round1(weightValues14[weightValues14.length - 1] - weightValues14[0])
        : undefined;
    const heightM =
      typeof profile.heightCm === 'number' &&
      Number.isFinite(profile.heightCm) &&
      profile.heightCm > 0
        ? Math.max(0.5, profile.heightCm / 100)
        : null;
    const latestBmi =
      latestWeight !== undefined && heightM !== null
        ? round1(latestWeight / (heightM * heightM))
        : undefined;

    const sleepRangeSubText =
      analytics.avgBedMin !== null && analytics.avgWakeMin !== null
        ? `${formatCircularMin(analytics.avgBedMin)}→${formatCircularMin(analytics.avgWakeMin)}`
        : `${targets.sleepMinH}-${targets.sleepMaxH}h`;

    const handleQuickRecordWeight = useCallback(() => setQuickMetricModal('weight'), []);
    const handleQuickRecordMetric = useCallback(
      (kind: QuickBodyMetricKind) => setQuickMetricModal(kind),
      []
    );
    const handleOpenDietSearch = useCallback(() => {
      onOpenDietModal?.('search');
    }, [onOpenDietModal]);

    const bodyMetricConfig: MetricFieldConfig | null = (() => {
      if (!quickMetricModal) return null;
      if (quickMetricModal === 'fat') {
        return {
          key: 'trend-today-fat',
          label: '今日体脂',
          unit: '%',
          mode: 'keypad',
          value: todayMetric.bodyFatPct ?? profile.bodyFatPct,
          min: 3,
          max: 65,
          step: 0.1,
          allowDecimal: true,
          optional: true,
          defaultFallback: profile.bodyFatPct ?? 20,
        };
      }
      if (quickMetricModal === 'waist') {
        return {
          key: 'trend-today-waist',
          label: '今日腰围',
          unit: 'cm',
          mode: 'keypad',
          value: todayMetric.waistCm ?? profile.waistCm,
          min: 40,
          max: 200,
          step: 0.5,
          allowDecimal: true,
          optional: true,
          defaultFallback: profile.waistCm ?? 78,
        };
      }
      return {
        key: 'trend-today-weight',
        label: '今日体重',
        unit: 'kg',
        mode: 'keypad',
        value: todayMetric.weightKg ?? profile.weightKg,
        min: 1,
        max: 300,
        step: 0.5,
        allowDecimal: true,
        optional: true,
        defaultFallback: profile.weightKg ?? 60,
      };
    })();

    const sectionMeta: Array<{
      id: FocusSection;
      short: string;
      title: string;
      primary: string;
      sub: string;
      spark: number[];
      color: string;
      Icon: typeof Scale;
    }> = [
      {
        id: 'body',
        short: '体态',
        title: '体重与体脂',
        primary: latestWeight !== undefined ? `${latestWeight}kg` : '--',
        sub: `体脂 ${latestFat !== undefined ? `${latestFat}%` : '--'} · BMI ${latestBmi ?? '--'}`,
        spark: weightValues14,
        color: 'var(--t-protein)',
        Icon: Scale,
      },
      {
        id: 'energy',
        short: '能量',
        title: '饮食与消耗',
        primary: `${analytics.avgIntake7}`,
        sub: `耗 ${analytics.avgBurned7} · 达标 ${analytics.dietHitDays7}/7`,
        spark: intakeValues7,
        color: 'var(--t-carbs)',
        Icon: Flame,
      },
      {
        id: 'sleep',
        short: '睡眠',
        title: '睡眠与作息',
        primary: analytics.avgSleep7 > 0 ? `${analytics.avgSleep7}h` : '--',
        sub: sleepRangeSubText,
        spark: sleepValues7,
        color: 'var(--t-sleep)',
        Icon: Moon,
      },
      {
        id: 'habit',
        short: '习惯',
        title: '28日习惯日历',
        primary: `${analytics.activeDays28}/28`,
        sub: `连续 ${analytics.streakDays} 天`,
        spark: analytics.last14.map((d) => d.overallLevel),
        color: 'var(--t-accent)',
        Icon: Calendar,
      },
    ];

    const activeMeta = sectionMeta.find((s) => s.id === focusSection) ?? sectionMeta[0];

    const renderSection = (sec: FocusSection) => {
      switch (sec) {
        case 'sleep':
          return (
            <SleepVisualPanel
              analytics={analytics}
              countryName={countryName}
              targets={targets}
              onOpenSleepModal={onOpenSleepModal}
            />
          );
        case 'energy':
          return (
            <EnergyBalancePanel
              analytics={analytics}
              targets={targets}
              onJumpDate={onJumpToDate}
              onOpenDietModal={onOpenDietModal ? handleOpenDietSearch : undefined}
            />
          );
        case 'body':
          return (
            <BodyTrendPanel
              todayStr={todayStr}
              profile={profile}
              bodyMetrics={bodyMetrics}
              pendingScaleReadings={pendingScaleReadings}
              onQuickRecordWeight={handleQuickRecordWeight}
              onQuickRecordMetric={handleQuickRecordMetric}
              onDeleteScaleEntry={onDeleteScaleEntry}
              onDeletePendingScale={onDeletePendingScale}
              onAssignPendingScale={onAssignPendingScale}
            />
          );
        case 'habit':
          return <HabitMatrixPanel analytics={analytics} onJumpDate={onJumpToDate} />;
      }
    };

    const renderUnifiedSectionGrid = (
      activeSec: FocusSection,
      swipeProps?: {
        ref?: React.Ref<HTMLDivElement>;
        nestedSwipe?: boolean;
      }
    ) => (
      <div
        ref={swipeProps?.ref}
        {...(swipeProps?.nestedSwipe
          ? {
              'data-nested-swipe-tabs': 'true',
              'data-can-swipe-prev': 'true',
              'data-can-swipe-next': 'true',
              'data-swipe-dir': swipeDir,
            }
          : {})}
        className="w-full grid items-stretch"
      >
        {FOCUS_ORDER.map((sec) => {
          const isSecActive = activeSec === sec;
          return (
            <div
              key={sec}
              aria-hidden={!isSecActive}
              className={`col-start-1 row-start-1 min-w-0 h-full flex flex-col ${
                isSecActive ? 'relative z-10' : 'invisible pointer-events-none select-none'
              }`}
            >
              {renderSection(sec)}
            </div>
          );
        })}
      </div>
    );

    const renderSwipeableSection = () =>
      renderUnifiedSectionGrid(focusSection, { ref: swipeAreaRef, nestedSwipe: true });

    const renderTrendsByLayout = () => {
      // 1 · 层境浮坞：顶部精简浮标分段器 + 可横滑图表面板 + 轻细线三格摘要
      if (layoutId === 'aura_ring') {
        return (
          <div className="space-y-4 tabular-nums">
            <SegmentedControl<FocusSection>
              options={sectionMeta.map((s) => ({ value: s.id, label: s.short }))}
              value={focusSection}
              onChange={selectFocus}
              surface="muted"
              fullWidth
              radiusClass="rounded-full"
              thumbRadiusClass="rounded-full"
              className="p-1 gap-1"
              itemClassName="py-1.5 text-xs font-bold"
              ariaLabel="趋势视图切换"
            />
            {renderSwipeableSection()}
            <div
              className="grid grid-cols-3 text-center py-2.5 text-[11px]"
              style={{ borderTop: '1px solid var(--t-border)', borderBottom: '1px solid var(--t-border)' }}
            >
              <button type="button" onClick={() => selectFocus('body')} className="active:opacity-65 transition">
                <span className="opacity-55">BMI </span>
                <b>{latestBmi ?? '--'}</b>
              </button>
              <button
                type="button"
                onClick={() => selectFocus('sleep')}
                className="active:opacity-65 transition"
                style={{ borderLeft: '1px solid var(--t-border)', borderRight: '1px solid var(--t-border)' }}
              >
                <span className="opacity-55">规律 </span>
                <b style={{ color: 'var(--t-sleep)' }}>
                  {analytics.sleepRegularityScore > 0 ? `${analytics.sleepRegularityScore}分` : '--'}
                </b>
              </button>
              <button type="button" onClick={() => selectFocus('habit')} className="active:opacity-65 transition">
                <span className="opacity-55">连续 </span>
                <b style={{ color: 'var(--t-protein)' }}>{analytics.streakDays}天</b>
              </button>
            </div>
          </div>
        );
      }

      // 2 · 暖砂律动：紧凑雕塑圆角 2×2 四维便当选卡 + 可横滑图表面板
      if (layoutId === 'sand_bento') {
        return (
          <div className="space-y-3 tabular-nums">
            <section className="grid grid-cols-2 gap-2">
              {sectionMeta.map((s) => {
                const act = focusSection === s.id;
                const Icon = s.Icon;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => selectFocus(s.id)}
                    className={`relative overflow-hidden trend-card-perf px-3 py-2.5 rounded-[18px] text-left flex flex-col justify-between gap-1.5 transition active:scale-[0.98] ${
                      act ? 't-glass-active' : 't-card'
                    }`}
                    style={
                      act
                        ? { borderColor: `color-mix(in srgb, ${s.color} 42%, transparent)` }
                        : undefined
                    }
                    aria-pressed={act}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="w-5 h-5 rounded-md flex items-center justify-center shrink-0"
                          style={{
                            backgroundColor: `color-mix(in srgb, ${s.color} 15%, transparent)`,
                            color: s.color,
                          }}
                        >
                          <Icon className="w-3 h-3" />
                        </span>
                        <span className="text-[11px] font-bold truncate">{s.title}</span>
                      </div>
                      <span
                        aria-hidden="true"
                        className="w-1.5 h-1.5 rounded-full shrink-0 transition-opacity"
                        style={{ backgroundColor: s.color, opacity: act ? 1 : 0 }}
                      />
                    </div>
                    <div className="flex items-baseline justify-between gap-1.5 pl-0.5">
                      <span className="text-sm font-black leading-none truncate">{s.primary}</span>
                      <span className="text-[10px] opacity-60 truncate shrink-0">
                        {s.id === 'body' && weightDelta14 !== undefined
                          ? `${weightDelta14 > 0 ? `+${weightDelta14}` : weightDelta14}kg`
                          : s.short}
                      </span>
                    </div>
                  </button>
                );
              })}
            </section>
            {renderSwipeableSection()}
          </div>
        );
      }

      // 3 · 云卷长廊：轻盈四维切换条 + 无限横滑焦点图表面板 + 单行细线摘要
      if (layoutId === 'side_rail') {
        return (
          <div className="space-y-5 tabular-nums">
            <div className="flex gap-1 t-card rounded-full p-1">
              {sectionMeta.map((s) => {
                const act = focusSection === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => selectFocus(s.id)}
                    className={`flex-1 rounded-full py-1.5 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition ${
                      act ? 't-pill-soft font-black' : 'opacity-55 hover:opacity-90'
                    }`}
                    aria-pressed={act}
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{ backgroundColor: s.color, opacity: act ? 1 : 0.4 }}
                    />
                    {s.short}
                  </button>
                );
              })}
            </div>
            {renderSwipeableSection()}
            <div
              className="py-2.5 px-1 flex items-center justify-between text-[11px]"
              style={{ borderTop: '1px solid var(--t-border)' }}
            >
              <span className="opacity-65">BMI <b className="opacity-100">{latestBmi ?? '--'}</b></span>
              <span className="opacity-65">
                7日均睡 <b style={{ color: 'var(--t-sleep)' }}>{analytics.avgSleep7 > 0 ? `${analytics.avgSleep7}h` : '--'}</b>
              </span>
              <span className="opacity-65">
                连续打卡 <b style={{ color: 'var(--t-protein)' }}>{analytics.streakDays}天</b>
              </span>
            </div>
          </div>
        );
      }

      // 4 · 简报视窗：结构化 4 列简报页签卡 + 可横滑面板 + 紧凑三列摘要卡
      if (layoutId === 'top_deck') {
        return (
          <div className="space-y-3 tabular-nums">
            <div
              className="t-card rounded-[16px] p-1 grid grid-cols-4 gap-0.5"
              style={{ borderTop: '2px solid var(--t-text-primary)' }}
            >
              {sectionMeta.map((s) => {
                const act = focusSection === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => selectFocus(s.id)}
                    className={`relative py-1.5 px-1 rounded-[12px] text-center transition ${
                      act ? 't-card-muted font-black opacity-100' : 'opacity-55 hover:opacity-85'
                    }`}
                  >
                    <div className="text-[11px] leading-tight">{s.short}</div>
                    <div
                      className="text-[10px] font-bold leading-tight mt-0.5 truncate"
                      style={act ? { color: s.color } : undefined}
                    >
                      {s.primary}
                    </div>
                    {act && (
                      <span
                        aria-hidden="true"
                        className="absolute bottom-0 inset-x-3 h-[2px] rounded-full"
                        style={{ backgroundColor: s.color }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
            {renderSwipeableSection()}
            <div className="t-card rounded-[16px] grid grid-cols-3 text-center py-2.5">
              <div>
                <div className="text-[10px] opacity-50">14日变化</div>
                <div className="text-sm font-black mt-0.5" style={{ color: 'var(--t-protein)' }}>
                  {weightDelta14 !== undefined ? `${weightDelta14 > 0 ? '+' : ''}${weightDelta14}kg` : '--'}
                </div>
              </div>
              <div style={{ borderLeft: '1px solid var(--t-border)', borderRight: '1px solid var(--t-border)' }}>
                <div className="text-[10px] opacity-50">7日均睡</div>
                <div className="text-sm font-black mt-0.5" style={{ color: 'var(--t-sleep)' }}>
                  {analytics.avgSleep7 > 0 ? `${analytics.avgSleep7}h` : '--'}
                </div>
              </div>
              <div>
                <div className="text-[10px] opacity-50">习惯连续</div>
                <div className="text-sm font-black mt-0.5">{analytics.streakDays}天</div>
              </div>
            </div>
          </div>
        );
      }

      // 5 · 脉动时序：周摘要卡片 + 纵贯脉络四维节点选择器 + 可横滑图表面板
      if (layoutId === 'mocha_ledger') {
        return (
          <div className="space-y-4 tabular-nums">
            <WeeklyJournalDigest
              analytics={analytics}
              targets={targets}
              lateNightUsed={lateNightAdvice.usedNights}
              lateNightMax={lateNightAdvice.recommendedMaxNights}
            />
            <div className="relative pl-5 space-y-1.5">
              <span
                aria-hidden="true"
                className="pointer-events-none absolute left-[7px] top-3 bottom-3 w-px"
                style={{ backgroundColor: 'var(--t-border)' }}
              />
              {sectionMeta.map((s) => {
                const act = focusSection === s.id;
                return (
                  <div key={s.id} className="relative">
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute -left-[17px] top-3 w-2.5 h-2.5 rounded-full transition"
                      style={
                        act
                          ? { backgroundColor: s.color }
                          : { backgroundColor: 'var(--t-page-bg)', border: `1.5px solid ${s.color}` }
                      }
                    />
                    <button
                      type="button"
                      onClick={() => selectFocus(s.id)}
                      className={`w-full px-3 py-2 rounded-2xl flex items-center justify-between text-xs transition ${
                        act ? 't-glass-active font-bold' : 't-card opacity-75'
                      }`}
                    >
                      <span>{s.title}</span>
                      <span className="font-black">{s.primary}</span>
                    </button>
                  </div>
                );
              })}
            </div>
            {renderSwipeableSection()}
          </div>
        );
      }

      // 6 · 晶格浮舱：四列棱镜分段舱条（状态色点 + 主值速览）+ 无限横滑图表面板 + 单行轻摘要
      if (layoutId === 'carbon_focus') {
        return (
          <div className="space-y-4 tabular-nums">
            <div className="grid grid-cols-4 gap-1.5">
              {sectionMeta.map((s) => {
                const act = focusSection === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => selectFocus(s.id)}
                    className={`relative overflow-hidden py-2.5 px-2 rounded-2xl flex flex-col items-start gap-1 text-left transition active:scale-95 ${
                      act ? 't-glass-active' : 't-card opacity-85'
                    }`}
                    aria-pressed={act}
                  >
                    <div className="w-full flex items-center justify-between gap-1">
                      <span className="text-[10px] font-bold opacity-70 truncate">{s.short}</span>
                      <span
                        className="w-1.5 h-1.5 rounded-full shrink-0"
                        style={{ backgroundColor: s.color, opacity: act ? 1 : 0.45 }}
                      />
                    </div>
                    <div
                      className="text-xs font-black leading-none truncate w-full"
                      style={{ color: act ? s.color : 'var(--t-text-primary)' }}
                    >
                      {s.primary}
                    </div>
                    {act && (
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-3 bottom-1 h-[2.5px] rounded-full"
                        style={{ backgroundColor: s.color }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
            {renderSwipeableSection()}
            <div className="flex items-center justify-between px-1 py-2 text-[11px]" style={{ borderTop: '1px solid var(--t-border)' }}>
              <span className="opacity-65">
                节律评分 <b style={{ color: 'var(--t-accent)' }}>{analytics.rhythmScore} 分</b>
              </span>
              <span className="opacity-65">
                连续记录 <b style={{ color: 'var(--t-protein)' }}>{analytics.streakDays} 天</b>
              </span>
            </div>
          </div>
        );
      }

      // 7 · 灵动双栏：左 5 竖向四维切换栈 + 右 7 焦点 KPI 微曲线大卡 + 可横滑图表面板
      if (layoutId === 'horizon_split') {
        return (
          <div className="space-y-4 tabular-nums">
            <div className="grid grid-cols-12 gap-2.5 items-stretch">
              <div className="col-span-5 flex flex-col gap-1.5">
                {sectionMeta.map((s) => {
                  const act = focusSection === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => selectFocus(s.id)}
                      className={`px-3 py-2 rounded-xl text-left text-xs font-bold flex items-center justify-between transition ${
                        act ? 't-btn-accent' : 't-card opacity-75'
                      }`}
                    >
                      <span>{s.short}</span>
                      <span
                        className="w-1.5 h-1.5 rounded-full"
                        style={{ backgroundColor: act ? 'var(--t-accent-fg)' : s.color }}
                      />
                    </button>
                  );
                })}
              </div>
              <div className="col-span-7 t-card rounded-[20px] p-3.5 flex flex-col justify-between gap-2">
                <div className="text-[11px] font-bold opacity-65">{activeMeta.title}</div>
                <div className="text-3xl font-black leading-none" style={{ color: activeMeta.color }}>
                  {activeMeta.primary}
                </div>
                <div className="text-[10px] opacity-60 truncate">{activeMeta.sub}</div>
                <MiniSparkline values={activeMeta.spark} color={activeMeta.color} width={150} height={26} />
              </div>
            </div>
            {renderSwipeableSection()}
          </div>
        );
      }

      // 8 · 折纸画册：轻盈四列横排折页条 + 舒展可横滑图表 + 通透底栏摘要
      if (layoutId === 'card_stack') {
        return (
          <div className="space-y-5 tabular-nums">
            <div className="grid grid-cols-4 gap-2">
              {sectionMeta.map((s) => {
                const act = focusSection === s.id;
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => selectFocus(s.id)}
                    className={`relative py-2 px-1.5 rounded-[16px] text-center transition active:scale-95 ${
                      act ? 't-glass-active font-extrabold' : 't-card opacity-70 hover:opacity-100'
                    }`}
                    aria-pressed={act}
                  >
                    <div className="text-[11px] leading-tight">{s.short}</div>
                    <div
                      className="text-[10px] font-bold mt-0.5 truncate leading-tight"
                      style={{ color: act ? s.color : 'var(--t-text-secondary)' }}
                    >
                      {s.primary}
                    </div>
                    {act && (
                      <span
                        aria-hidden="true"
                        className="absolute bottom-1 inset-x-3.5 h-[2px] rounded-full"
                        style={{ backgroundColor: s.color }}
                      />
                    )}
                  </button>
                );
              })}
            </div>
            {renderSwipeableSection()}
            <div className="flex items-center justify-between px-1.5 py-3 text-[11px]" style={{ borderTop: '1px solid var(--t-border)' }}>
              <span className="opacity-65">节律总分 <b>{analytics.rhythmScore} 分</b></span>
              <span className="opacity-65">活跃天数 <b style={{ color: 'var(--t-protein)' }}>{analytics.activeDays28}/28</b></span>
            </div>
          </div>
        );
      }

      // 9 · 素简清单：纯细线手风琴（无今日快捷行）+ 轻细线三列摘要
      return (
        <div className="space-y-5">
          <section
            className="t-card trend-card-perf rounded-[20px] overflow-hidden divide-y"
            style={{ borderColor: 'var(--t-border)' }}
          >
            {sectionMeta.map((row) => {
              const expanded = zenOpen === row.id;
              return (
                <div
                  key={row.id}
                  ref={(el) => {
                    zenCardRefs.current[row.id] = el;
                  }}
                  style={{ borderColor: 'var(--t-border)' }}
                >
                  <button
                    type="button"
                    onClick={() => {
                      if (!expanded) {
                        const node = zenCardRefs.current[row.id];
                        const scroller = (node?.closest('.app-scroll') as HTMLElement | null) ?? null;
                        pendingZenScrollRef.current = {
                          sec: row.id,
                          prevOffsetTop:
                            node && scroller
                              ? node.getBoundingClientRect().top - scroller.getBoundingClientRect().top
                              : null,
                        };
                      }
                      setZenOpen(expanded ? null : row.id);
                    }}
                    className="w-full px-4 py-3.5 flex items-center justify-between gap-2 text-left"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold">{row.title}</div>
                      <div className="text-[10px] opacity-60 tabular-nums mt-0.5 truncate">
                        {row.primary} · {row.sub}
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <MiniSparkline values={row.spark} color={row.color} width={54} height={20} />
                      <ChevronDown
                        className={`w-4 h-4 opacity-50 transition ${expanded ? 'rotate-180' : ''}`}
                      />
                    </div>
                  </button>
                  {expanded && <div className="px-2 pb-3">{renderUnifiedSectionGrid(row.id)}</div>}
                </div>
              );
            })}
          </section>
          <div
            className="grid grid-cols-3 text-center py-2.5 tabular-nums text-[11px]"
            style={{ borderTop: '1px solid var(--t-border)', borderBottom: '1px solid var(--t-border)' }}
          >
            <div>
              <span className="opacity-50">BMI </span>
              <b>{latestBmi ?? '--'}</b>
            </div>
            <div style={{ borderLeft: '1px solid var(--t-border)', borderRight: '1px solid var(--t-border)' }}>
              <span className="opacity-50">均睡 </span>
              <b style={{ color: 'var(--t-sleep)' }}>
                {analytics.avgSleep7 > 0 ? `${analytics.avgSleep7}h` : '--'}
              </b>
            </div>
            <div>
              <span className="opacity-50">连续 </span>
              <b style={{ color: 'var(--t-protein)' }}>{analytics.streakDays}天</b>
            </div>
          </div>
        </div>
      );
    };

    return (
      <>
        {renderTrendsByLayout()}

        <MetricInputModal
          config={bodyMetricConfig}
          onConfirm={(val) => {
            if (val === undefined || !quickMetricModal) return;
            if (quickMetricModal === 'fat') {
              onSaveBodyMetric({ ...todayMetric, bodyFatPct: val });
            } else if (quickMetricModal === 'waist') {
              onSaveBodyMetric({ ...todayMetric, waistCm: val });
            } else {
              onSaveBodyMetric({ ...todayMetric, weightKg: val });
            }
          }}
          onClose={() => setQuickMetricModal(null)}
        />
      </>
    );
  }
);

TrendsTab.displayName = 'TrendsTab';
