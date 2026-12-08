import React, { useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Calendar,
  ChevronDown,
  Flame,
  Footprints,
  Moon,
  Scale,
} from 'lucide-react';
import type {
  DailyBodyMetric,
  DailyTargets,
  ExerciseLogEntry,
  FoodLogEntry,
  LayoutId,
  UserProfile,
} from '../types/health';
import type { MonthlyLateNightAdvice } from '../utils/nutrition';
import { MetricInputModal, type MetricFieldConfig } from './MetricInputModal';
import {
  BodyTrendPanel,
  buildTrendsAnalytics,
  EnergyBalancePanel,
  HabitMatrixPanel,
  MiniSparkline,
  QuickVitalShortcuts,
  SleepVisualPanel,
} from './trends/TrendPanels';
import { smartScrollExpandedIntoView } from '../utils/smartExpandScroll';

interface TrendsTabProps {
  layoutId: LayoutId;
  profile: UserProfile;
  todayStr: string;
  countryName: string;
  foodLogs: FoodLogEntry[];
  exerciseLogs: ExerciseLogEntry[];
  bodyMetrics: Record<string, DailyBodyMetric>;
  targets: DailyTargets;
  lateNightAdvice: MonthlyLateNightAdvice;
  onOpenSleepModal: () => void;
  onOpenStepsModal: () => void;
  onOpenToiletModal: () => void;
  onSaveBodyMetric: (updated: DailyBodyMetric) => void;
  onJumpToDate: (dateStr: string) => void;
}

type FocusSection = 'sleep' | 'energy' | 'body' | 'habit';

export const TrendsTab: React.FC<TrendsTabProps> = ({
  layoutId,
  profile,
  todayStr,
  countryName,
  foodLogs,
  exerciseLogs,
  bodyMetrics,
  targets,
  lateNightAdvice,
  onOpenSleepModal,
  onOpenStepsModal,
  onOpenToiletModal,
  onSaveBodyMetric,
  onJumpToDate,
}) => {
  const analytics = useMemo(
    () => buildTrendsAnalytics(todayStr, foodLogs, exerciseLogs, bodyMetrics, targets),
    [todayStr, foodLogs, exerciseLogs, bodyMetrics, targets]
  );

  // 每次进入趋势页默认定位到「体态走势」；素简清单默认全部收回
  const [focusSection, setFocusSection] = useState<FocusSection>('body');
  const [zenOpen, setZenOpen] = useState<FocusSection | null>(null);
  const [weightModalOpen, setWeightModalOpen] = useState(false);
  const zenCardRefs = useRef<Partial<Record<FocusSection, HTMLDivElement | null>>>({});
  const pendingZenScrollRef = useRef<{ sec: FocusSection; prevOffsetTop: number | null } | null>(null);

  useLayoutEffect(() => {
    const pending = pendingZenScrollRef.current;
    if (!pending) return;
    pendingZenScrollRef.current = null;
    const node = zenCardRefs.current[pending.sec] ?? null;
    const scroller = (node?.closest('.app-scroll') as HTMLElement | null) ?? null;
    return smartScrollExpandedIntoView(scroller, node, pending.prevOffsetTop, 10);
  }, [zenOpen]);

  const todayMetric = bodyMetrics[todayStr] ?? { date: todayStr, waterMl: 0 };
  const todaySteps = todayMetric.steps ?? 0;
  const urinationCount = todayMetric.urinationCount ?? 0;
  const bowelCount = todayMetric.bowelLogs?.length ?? 0;

  const weightValues14 = useMemo(
    () =>
      analytics.last14
        .map((d) => d.weightKg)
        .filter((v): v is number => typeof v === 'number'),
    [analytics.last14]
  );
  const intakeValues7 = useMemo(() => analytics.last7.map((d) => d.intake), [analytics.last7]);
  const sleepValues7 = useMemo(() => analytics.last7.map((d) => d.sleepHours), [analytics.last7]);

  const latestWeight = weightValues14[weightValues14.length - 1] ?? profile.weightKg;

  const weightMetricConfig: MetricFieldConfig | null = weightModalOpen
    ? {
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
      }
    : null;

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
          />
        );
      case 'body':
        return (
          <BodyTrendPanel
            todayStr={todayStr}
            profile={profile}
            bodyMetrics={bodyMetrics}
            onQuickRecordWeight={() => setWeightModalOpen(true)}
          />
        );
      case 'habit':
        return <HabitMatrixPanel analytics={analytics} onJumpDate={onJumpToDate} />;
    }
  };

  const renderZenListTrends = () => {
    const zenRows: Array<{
      id: FocusSection;
      title: string;
      summary: string;
      spark: number[];
      color: string;
    }> = [
      {
        id: 'body',
        title: '体态走势',
        summary: latestWeight !== undefined ? `当前 ${latestWeight} kg` : '暂未记录',
        spark: weightValues14,
        color: 'var(--t-protein)',
      },
      {
        id: 'energy',
        title: '热量收支',
        summary: `均摄入 ${analytics.avgIntake7} · 消耗 ${analytics.avgBurned7} kcal`,
        spark: intakeValues7,
        color: 'var(--t-carbs)',
      },
      {
        id: 'sleep',
        title: '睡眠节律',
        summary:
          analytics.avgSleep7 > 0
            ? `均 ${analytics.avgSleep7}h · 规律 ${analytics.sleepRegularityScore}分`
            : '暂未记录',
        spark: sleepValues7,
        color: 'var(--t-sleep)',
      },
      {
        id: 'habit',
        title: '28日打卡',
        summary: `活跃 ${analytics.activeDays28}/28 天 · 连续 ${analytics.streakDays} 天`,
        spark: analytics.last14.map((d) => d.overallLevel),
        color: 'var(--t-accent)',
      },
    ];

    return (
      <div className="space-y-3">
        <section className="t-card overflow-hidden divide-y" style={{ borderColor: 'var(--t-border)' }}>
          {zenRows.map((row) => {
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
                      {row.summary}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <MiniSparkline values={row.spark} color={row.color} width={54} height={20} />
                    <ChevronDown
                      className={`w-4 h-4 opacity-50 transition ${expanded ? 'rotate-180' : ''}`}
                    />
                  </div>
                </button>
                {expanded && <div className="px-2 pb-3">{renderSection(row.id)}</div>}
              </div>
            );
          })}

          <button
            type="button"
            onClick={onOpenStepsModal}
            className="w-full px-4 py-3 flex items-center justify-between text-xs tabular-nums"
            style={{ borderColor: 'var(--t-border)' }}
          >
            <span className="font-bold inline-flex items-center gap-1.5">
              <Footprints className="w-3.5 h-3.5" style={{ color: 'var(--t-protein)' }} />
              今日步数
            </span>
            <span className="font-extrabold">{todaySteps.toLocaleString()} 步</span>
          </button>
          <button
            type="button"
            onClick={onOpenToiletModal}
            className="w-full px-4 py-3 flex items-center justify-between text-xs tabular-nums"
            style={{ borderColor: 'var(--t-border)' }}
          >
            <span className="font-bold inline-flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5" style={{ color: 'var(--t-carbs)' }} />
              如厕节律与月宵夜
            </span>
            <span className="font-extrabold opacity-80">
              {urinationCount}尿·{bowelCount}便 · 宵夜 {lateNightAdvice.usedNights}/{lateNightAdvice.recommendedMaxNights}
            </span>
          </button>
        </section>
      </div>
    );
  };

  const renderDualColumnTrends = () => (
    <div className="space-y-3">
      {/* 灵动双栏：2×2 四维火花线对照看板 + 点选直达深度交互视图 */}
      <section className="grid grid-cols-2 gap-2.5 tabular-nums">
        <button
          type="button"
          onClick={() => setFocusSection('body')}
          className="t-card p-3.5 text-left space-y-2 transition active:scale-[0.98]"
          style={{
            border: focusSection === 'body' ? '1.5px solid var(--t-accent)' : undefined,
          }}
        >
          <div className="flex items-center justify-between text-[11px] font-bold">
            <span>体态走势</span>
            <Scale className="w-3.5 h-3.5" style={{ color: 'var(--t-protein)' }} />
          </div>
          <div className="text-lg font-black leading-none">
            {latestWeight !== undefined ? `${latestWeight} kg` : '--'}
          </div>
          <MiniSparkline values={weightValues14} color="var(--t-protein)" width={110} height={24} />
        </button>

        <button
          type="button"
          onClick={() => setFocusSection('energy')}
          className="t-card p-3.5 text-left space-y-2 transition active:scale-[0.98]"
          style={{
            border: focusSection === 'energy' ? '1.5px solid var(--t-accent)' : undefined,
          }}
        >
          <div className="flex items-center justify-between text-[11px] font-bold">
            <span>热量收支</span>
            <Flame className="w-3.5 h-3.5" style={{ color: 'var(--t-carbs)' }} />
          </div>
          <div className="text-lg font-black leading-none">{analytics.avgIntake7} kcal</div>
          <MiniSparkline values={intakeValues7} color="var(--t-carbs)" width={110} height={24} />
        </button>

        <button
          type="button"
          onClick={() => setFocusSection('sleep')}
          className="t-card p-3.5 text-left space-y-2 transition active:scale-[0.98]"
          style={{
            border: focusSection === 'sleep' ? '1.5px solid var(--t-accent)' : undefined,
          }}
        >
          <div className="flex items-center justify-between text-[11px] font-bold">
            <span>睡眠节律</span>
            <Moon className="w-3.5 h-3.5" style={{ color: 'var(--t-sleep)' }} />
          </div>
          <div className="text-lg font-black leading-none">
            {analytics.avgSleep7 > 0 ? `${analytics.avgSleep7} h` : '--'}
          </div>
          <MiniSparkline values={sleepValues7} color="var(--t-sleep)" width={110} height={24} />
        </button>

        <button
          type="button"
          onClick={() => setFocusSection('habit')}
          className="t-card p-3.5 text-left space-y-2 transition active:scale-[0.98]"
          style={{
            border: focusSection === 'habit' ? '1.5px solid var(--t-accent)' : undefined,
          }}
        >
          <div className="flex items-center justify-between text-[11px] font-bold">
            <span>28日打卡</span>
            <Calendar className="w-3.5 h-3.5" style={{ color: 'var(--t-accent)' }} />
          </div>
          <div className="text-lg font-black leading-none">{analytics.activeDays28}/28 天</div>
          <div className="text-[10px] opacity-60">连续 {analytics.streakDays} 天</div>
        </button>
      </section>

      {renderSection(focusSection)}

      <QuickVitalShortcuts
        todaySteps={todaySteps}
        urinationCount={urinationCount}
        bowelCount={bowelCount}
        lateNightUsed={lateNightAdvice.usedNights}
        lateNightMax={lateNightAdvice.recommendedMaxNights}
        lateNightOver={lateNightAdvice.isOver}
        onOpenStepsModal={onOpenStepsModal}
        onOpenToiletModal={onOpenToiletModal}
      />
    </div>
  );

  return (
    <>
      {layoutId === 'zen_list' ? renderZenListTrends() : renderDualColumnTrends()}

      <MetricInputModal
        config={weightMetricConfig}
        onConfirm={(val) => {
          if (val === undefined) return;
          onSaveBodyMetric({
            ...todayMetric,
            weightKg: val,
          });
        }}
        onClose={() => setWeightModalOpen(false)}
      />
    </>
  );
};
