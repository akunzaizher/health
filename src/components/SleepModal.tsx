import React, { useEffect, useState } from 'react';
import { ArrowRight, ChevronDown, Clock, Coffee, Moon, Sun, Trash2, Undo2 } from 'lucide-react';
import type {
  CountryCode,
  DailyBodyMetric,
  NapLogEntry,
  PendingSleepSession,
  SleepQuality,
} from '../types/health';
import { getCountryClockInfo, parseTimeStrToMinutes } from '../data/countries';
import { calcSleepHoursFromTimes, round1 } from '../utils/nutrition';
import {
  SPORADIC_NAP_MAX_MIN,
  appendNapLogEntry,
  assessNapEntry,
  buildQuickNapByDuration,
  calcSleepMinutesAcrossDates,
  deleteNapLogEntry,
  getSleepBedDayPrefix,
  inferNapKind,
  isPendingSleepActiveForDate,
  summarizeDayNaps,
} from '../utils/sleepTracking';
import { TimePickerModal } from './TimePickerModal';
import { MetricInputModal, type MetricFieldConfig } from './MetricInputModal';
import { GestureSheet } from './GestureSheet';
import { SegmentedControl } from './SegmentedControl';
import { ElasticScrollView } from './ElasticScrollView';
import { FluidSurface } from './FluidSurface';

export type SleepPanelTab = 'quick' | 'full';

interface SleepModalProps {
  isOpen: boolean;
  initialTab?: SleepPanelTab;
  metric: DailyBodyMetric;
  countryCode: CountryCode;
  countryName: string;
  todayStr: string;
  currentTimeStr: string;
  sleepRangeH: [number, number];
  pendingSleep?: PendingSleepSession | null;
  onClose: () => void;
  onSave: (updated: DailyBodyMetric) => void;
  onQuickAddNap: (entry: NapLogEntry) => void;
  onRecordBedtime: (session: PendingSleepSession) => void;
  onCancelPendingSleep: () => void;
  onCompletePendingSleep: (params: {
    bedDate: string;
    bedTime: string;
    wakeTime: string;
    kind?: 'main' | 'nap';
    quality: SleepQuality;
    awakenings: number;
  }) => void;
}

const QUALITIES: SleepQuality[] = ['优', '良', '一般', '较差'];
const QUICK_NAP_PRESETS = [15, 20, 30, 40] as const;

function formatMinutesReadable(mins: number): string {
  const m = Math.max(0, Math.round(mins));
  if (m < 60) return `${m} 分钟`;
  const h = Math.floor(m / 60);
  const r = m % 60;
  return r > 0 ? `${h}小时${r}分` : `${h} 小时`;
}

function getNapBadgeStyle(tone: 'good' | 'neutral' | 'warn' | 'danger'): React.CSSProperties {
  if (tone === 'good') {
    return { backgroundColor: 'var(--t-accent-soft)', color: 'var(--t-accent-soft-text)' };
  }
  if (tone === 'danger') {
    return { backgroundColor: 'var(--t-danger-soft)', color: 'var(--t-danger)' };
  }
  if (tone === 'warn') {
    return {
      backgroundColor: 'color-mix(in srgb, var(--t-fat) 18%, transparent)',
      color: 'var(--t-fat)',
    };
  }
  return { backgroundColor: 'var(--t-card-bg)', color: 'var(--t-text-secondary)' };
}

export const SleepModal: React.FC<SleepModalProps> = ({
  isOpen,
  initialTab,
  metric,
  countryCode,
  countryName,
  todayStr,
  currentTimeStr,
  sleepRangeH,
  pendingSleep,
  onClose,
  onSave,
  onQuickAddNap,
  onRecordBedtime,
  onCancelPendingSleep,
  onCompletePendingSleep,
}) => {
  const isToday = metric.date === todayStr;
  const hasCompletedSleep = (metric.sleepHours ?? 0) > 0;
  const hasActivePending = isToday && isPendingSleepActiveForDate(pendingSleep, metric.date);
  const napLogs = metric.napLogs ?? [];
  const napSummary = summarizeDayNaps(napLogs);

  const resolveDefaultTab = (): SleepPanelTab => {
    if (!isToday) return 'full';
    if (initialTab) return initialTab;
    return 'quick';
  };

  const [tab, setTab] = useState<SleepPanelTab>(resolveDefaultTab);

  // 快捷步 1（立即入睡 / 开始小睡）
  const [quickBedTime, setQuickBedTime] = useState(currentTimeStr);
  const [quickBedCustom, setQuickBedCustom] = useState(false);

  // 快捷步 2（立即起床 / 结束小睡）
  const [pendingBedTimeEdit, setPendingBedTimeEdit] = useState(
    pendingSleep?.bedTime ?? currentTimeStr
  );
  const [quickWakeTime, setQuickWakeTime] = useState(currentTimeStr);
  const [quickWakeCustom, setQuickWakeCustom] = useState(false);

  // 统一补记（主睡眠 >3h / 零星小睡 ≤3h 自动归类）
  const [fullBedTime, setFullBedTime] = useState(metric.sleepBedTime ?? '23:00');
  const [fullWakeTime, setFullWakeTime] = useState(metric.sleepWakeTime ?? '07:00');

  const [quality, setQuality] = useState<SleepQuality>(metric.sleepQuality ?? '优');
  const [awakenings, setAwakenings] = useState<number>(metric.sleepAwakenings ?? 0);

  const [activeTimePicker, setActiveTimePicker] = useState<
    'quick_bed' | 'pending_bed' | 'quick_wake' | 'full_bed' | 'full_wake' | null
  >(null);
  const [editingAwakenings, setEditingAwakenings] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const liveNow = getCountryClockInfo(countryCode, new Date()).timeStr || currentTimeStr;
    setTab(!isToday ? 'full' : initialTab ?? 'quick');
    setQuickBedTime(liveNow);
    setQuickBedCustom(false);
    setPendingBedTimeEdit(pendingSleep?.bedTime ?? liveNow);
    setQuickWakeTime(liveNow);
    setQuickWakeCustom(false);
    setFullBedTime(metric.sleepBedTime ?? '23:00');
    setFullWakeTime(metric.sleepWakeTime ?? '07:00');
    setQuality(metric.sleepQuality ?? '优');
    setAwakenings(metric.sleepAwakenings ?? 0);
    setActiveTimePicker(null);
    setEditingAwakenings(false);
  }, [
    isOpen,
    initialTab,
    countryCode,
    metric.date,
    metric.sleepBedTime,
    metric.sleepWakeTime,
    metric.sleepQuality,
    metric.sleepAwakenings,
    isToday,
    pendingSleep,
    currentTimeStr,
  ]);

  // 快捷页时间自动跟随当地时钟
  useEffect(() => {
    if (!isOpen || tab !== 'quick' || activeTimePicker !== null) return;
    const shouldTickBed = !hasActivePending && !quickBedCustom;
    const shouldTickWake = hasActivePending && !quickWakeCustom;
    if (!shouldTickBed && !shouldTickWake) return;

    const tick = () => {
      const t = getCountryClockInfo(countryCode, new Date()).timeStr;
      if (shouldTickBed) setQuickBedTime(t);
      if (shouldTickWake) setQuickWakeTime(t);
    };
    const timer = window.setInterval(tick, 15_000);
    return () => window.clearInterval(timer);
  }, [
    isOpen,
    tab,
    hasActivePending,
    quickBedCustom,
    quickWakeCustom,
    activeTimePicker,
    countryCode,
  ]);

  if (!isOpen) return null;

  const pendingDurationMin =
    hasActivePending && pendingSleep
      ? Math.max(
          0,
          calcSleepMinutesAcrossDates(
            pendingSleep.bedDate,
            pendingBedTimeEdit,
            metric.date,
            quickWakeTime
          )
        )
      : 0;
  const pendingWillBeNap =
    hasActivePending &&
    (pendingDurationMin > 0
      ? pendingDurationMin <= SPORADIC_NAP_MAX_MIN
      : pendingSleep?.kind === 'nap');
  const pendingNapEval =
    pendingWillBeNap && pendingDurationMin > 0
      ? assessNapEntry({
          startTime: pendingBedTimeEdit,
          endTime: quickWakeTime,
          durationMin: pendingDurationMin,
        })
      : null;

  const fullHours = Math.max(0, calcSleepHoursFromTimes(fullBedTime, fullWakeTime));
  const fullMinutes = Math.round(fullHours * 60);
  const fullWillBeNap = fullMinutes > 0 && fullMinutes <= SPORADIC_NAP_MAX_MIN;
  const fullNapEval = fullWillBeNap
    ? assessNapEntry({
        startTime: fullBedTime,
        endTime: fullWakeTime,
        durationMin: fullMinutes,
      })
    : null;

  const mainSleepStatus = (hours: number) =>
    hours === 0
      ? '待记录'
      : hours < sleepRangeH[0]
        ? '偏短'
        : hours > sleepRangeH[1]
          ? '偏长'
          : '达标';

  const pendingHours = round1(pendingDurationMin / 60);
  const pendingMainStatus = mainSleepStatus(pendingHours);
  const fullMainStatus = mainSleepStatus(fullHours);

  const pendingBedPrefix = pendingSleep
    ? getSleepBedDayPrefix(pendingBedTimeEdit, quickWakeTime, metric.date, pendingSleep.bedDate)
    : '昨晚';
  const fullBedPrefix = getSleepBedDayPrefix(fullBedTime, fullWakeTime, metric.date);

  const metricConfig: MetricFieldConfig | null = editingAwakenings
    ? {
        key: 'sleep-awakenings',
        label: '夜间醒来',
        unit: '次',
        mode: 'keypad',
        value: awakenings,
        min: 0,
        max: 20,
        step: 1,
        allowDecimal: false,
        optional: false,
        defaultFallback: 0,
      }
    : null;

  const handleStartSleep = (kind: 'main' | 'nap') => {
    onRecordBedtime({
      bedDate: metric.date,
      bedTime: quickBedTime,
      kind,
      recordedAtMs: Date.now(),
    });
    onClose();
  };

  const handleConfirmWake = () => {
    if (!pendingSleep || pendingDurationMin <= 0) return;
    onCompletePendingSleep({
      bedDate: pendingSleep.bedDate,
      bedTime: pendingBedTimeEdit,
      wakeTime: quickWakeTime,
      kind: pendingSleep.kind,
      quality,
      awakenings,
    });
    onClose();
  };

  const handleQuickAddNapDuration = (durationMin: number) => {
    const endTime = isToday
      ? getCountryClockInfo(countryCode, new Date()).timeStr || currentTimeStr
      : '13:00';
    const entry = buildQuickNapByDuration({ endTime, durationMin });
    onQuickAddNap(entry);
    onClose();
  };

  const handleDeleteNap = (napId: string) => {
    onSave(deleteNapLogEntry(metric, napId));
  };

  const handleClearMainSleep = () => {
    onSave({
      ...metric,
      sleepBedTime: undefined,
      sleepWakeTime: undefined,
      sleepHours: undefined,
      sleepQuality: undefined,
      sleepAwakenings: undefined,
    });
    onClose();
  };

  const liveClockMinutes = parseTimeStrToMinutes(currentTimeStr);
  const showNightToNowPreset =
    isToday && liveClockMinutes !== null && liveClockMinutes >= 5 * 60 && liveClockMinutes <= 13 * 60;
  const fullPresets: Array<{ label: string; bed: string; wake: string }> = [
    { label: '23:00–07:00', bed: '23:00', wake: '07:00' },
    { label: '23:30–07:30', bed: '23:30', wake: '07:30' },
    { label: '00:00–07:30', bed: '00:00', wake: '07:30' },
    ...(showNightToNowPreset
      ? [
          {
            label: '23:00→此刻',
            bed: '23:00',
            wake: getCountryClockInfo(countryCode, new Date()).timeStr || currentTimeStr,
          },
        ]
      : []),
  ];

  const handleSaveFull = () => {
    if (fullWillBeNap) {
      const entry: NapLogEntry = {
        id: `nap-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        startTime: fullBedTime,
        endTime: fullWakeTime,
        durationMin: fullMinutes,
        kind: inferNapKind(fullBedTime),
        quality,
      };
      onSave(appendNapLogEntry(metric, entry));
      onClose();
      return;
    }
    onSave({
      ...metric,
      sleepBedTime: fullBedTime,
      sleepWakeTime: fullWakeTime,
      sleepHours: fullHours > 0 ? round1(fullHours) : undefined,
      sleepQuality: fullHours > 0 ? quality : undefined,
      sleepAwakenings: Math.max(0, Math.round(awakenings)),
    });
    onClose();
  };

  const hasUnsavedChanges =
    tab === 'full'
      ? fullBedTime !== (metric.sleepBedTime ?? '23:00') ||
        fullWakeTime !== (metric.sleepWakeTime ?? '07:00') ||
        quality !== (metric.sleepQuality ?? '优') ||
        awakenings !== (metric.sleepAwakenings ?? 0)
      : hasActivePending
        ? pendingBedTimeEdit !== (pendingSleep?.bedTime ?? '') ||
          quickWakeCustom ||
          quality !== (metric.sleepQuality ?? '优') ||
          awakenings !== (metric.sleepAwakenings ?? 0)
        : quickBedCustom;

  const pickerInitialTime =
    activeTimePicker === 'quick_bed'
      ? quickBedTime
      : activeTimePicker === 'pending_bed'
        ? pendingBedTimeEdit
        : activeTimePicker === 'quick_wake'
          ? quickWakeTime
          : activeTimePicker === 'full_bed'
            ? fullBedTime
            : fullWakeTime;

  const pickerTitle =
    activeTimePicker === 'quick_wake' || activeTimePicker === 'full_wake'
      ? '选择醒来时间'
      : '选择入睡时间';

  const renderNapLogList = () => {
    if (napLogs.length === 0) return null;
    return (
      <div className="space-y-1.5">
        {napLogs.map((nap) => {
          const evalRes = assessNapEntry(nap);
          return (
            <div
              key={nap.id}
              className="flex items-center justify-between gap-2 t-card-muted px-3 py-2 tabular-nums"
            >
              <div className="min-w-0 flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold">{evalRes.kindLabel}</span>
                <span className="text-[11px] opacity-65">
                  {nap.startTime}–{nap.endTime}
                </span>
                <span className="text-xs font-extrabold" style={{ color: 'var(--t-sleep)' }}>
                  {formatMinutesReadable(nap.durationMin)}
                </span>
                <span
                  className="text-[10px] font-bold px-1.5 py-0.5 rounded-full"
                  style={getNapBadgeStyle(evalRes.tone)}
                >
                  {evalRes.status}
                </span>
              </div>
              <button
                type="button"
                onClick={() => handleDeleteNap(nap.id)}
                className="p-1 opacity-50 hover:opacity-100 shrink-0"
                style={{ color: 'var(--t-danger)' }}
                aria-label="删除小睡记录"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <>
      <GestureSheet
        isOpen={isOpen}
        onClose={onClose}
        pullToDismiss="drawer"
        closeOnBackdrop
        hasUnsavedChanges={hasUnsavedChanges}
        backLayerKey="sleep-modal"
        sheetClassName="w-full max-w-lg max-h-[84dvh] rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden t-modal-glass"
      >
        <div
          data-sheet-drag-zone="true"
          className="t-sheet-header pb-2.5 space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Moon className="w-4 h-4" style={{ color: 'var(--t-sleep)' }} />
              <h3 className="text-sm font-extrabold">睡眠记录</h3>
              <span className="text-[11px] tabular-nums opacity-55">{metric.date}</span>
            </div>
            {hasActivePending && (
              <span
                className="text-[10px] font-bold px-2 py-0.5 rounded-full tabular-nums shrink-0"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--t-sleep) 16%, transparent)',
                  color: 'var(--t-sleep)',
                }}
              >
                {pendingSleep?.kind === 'nap' ? '小睡中' : '已入睡'} · {pendingBedPrefix}{' '}
                {pendingBedTimeEdit}
              </span>
            )}
          </div>

          {isToday && (
            <SegmentedControl<SleepPanelTab>
              options={[
                {
                  value: 'quick',
                  label: hasActivePending
                    ? pendingWillBeNap
                      ? '结束小睡'
                      : '记录起床'
                    : '快捷',
                },
                {
                  value: 'full',
                  label: hasCompletedSleep || napSummary.count > 0 ? '补记 / 调整' : '补记',
                },
              ]}
              value={tab}
              onChange={setTab}
              surface="muted"
              fullWidth
              itemClassName="py-1.5 text-xs font-bold"
            />
          )}
        </div>

        <ElasticScrollView
          as="div"
          className="flex-1 min-h-0"
          innerClassName="px-4 pt-2.5 pb-4 space-y-3"
        >
          {/* 快捷页：未入睡态 — 立即入睡 / 开始小睡 + 刚醒快记 4 键 + 今日已记明细 */}
          {tab === 'quick' && !hasActivePending && (
            <div className="space-y-3">
              <div className="t-sheet-hero px-3.5 py-3 flex items-center justify-between gap-2">
                <FluidSurface
                  percent={Math.min(100, Math.round(((metric.sleepHours ?? 0) / Math.max(1, sleepRangeH[1])) * 100))}
                  tone="sleep"
                  intensity="subtle"
                />
                <div className="relative z-10 tabular-nums">
                  <div className="flex items-baseline gap-2">
                    <span
                      className="text-2xl font-black tracking-tight leading-none"
                      style={{ color: 'var(--t-sleep)' }}
                    >
                      {quickBedTime}
                    </span>
                    <span className="text-[11px] opacity-55">
                      {countryName} {sleepRangeH[0]}-{sleepRangeH[1]}h · 小睡 15-30分
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTimePicker('quick_bed')}
                  className="relative z-10 inline-flex items-center gap-1 t-input px-2.5 py-1.5 rounded-xl text-[11px] font-bold active:scale-95 transition shrink-0"
                >
                  <Clock className="w-3 h-3 opacity-60" />
                  <span>改时间</span>
                </button>
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 tabular-nums" data-no-page-swipe="true">
                {fullPresets.map((preset) => {
                  const active = fullBedTime === preset.bed && fullWakeTime === preset.wake;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setFullBedTime(preset.bed);
                        setFullWakeTime(preset.wake);
                      }}
                      className={`px-2.5 py-1 rounded-full text-[10px] font-bold shrink-0 active:scale-95 transition ${
                        active ? 't-pill-soft' : 't-card-muted opacity-75 hover:opacity-100'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => handleStartSleep('main')}
                  className="py-3 rounded-2xl t-btn-accent font-bold text-sm inline-flex items-center justify-center gap-1.5 active:scale-[0.98] transition tabular-nums"
                >
                  <Moon className="w-4 h-4" />
                  <span>立即入睡</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleStartSleep('nap')}
                  className="py-3 rounded-2xl font-bold text-sm inline-flex items-center justify-center gap-1.5 active:scale-[0.98] transition tabular-nums"
                  style={{
                    backgroundColor: 'color-mix(in srgb, var(--t-sleep) 15%, transparent)',
                    color: 'var(--t-sleep)',
                  }}
                >
                  <Coffee className="w-4 h-4" />
                  <span>开始小睡</span>
                </button>
              </div>

              {/* 刚醒快记小睡：0 切页一步记入 */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between px-0.5">
                  <span className="text-[11px] font-semibold opacity-60">刚醒快记小睡</span>
                  <span className="text-[10px] tabular-nums opacity-50">13:00前 · ≤40分</span>
                </div>
                <div className="grid grid-cols-4 gap-2 tabular-nums">
                  {QUICK_NAP_PRESETS.map((min) => (
                    <button
                      key={min}
                      type="button"
                      onClick={() => handleQuickAddNapDuration(min)}
                      className="t-card-muted py-2.5 rounded-xl text-xs font-extrabold active:scale-95 transition"
                    >
                      +{min}分
                    </button>
                  ))}
                </div>
              </div>

              {/* 今日已记主睡眠与小睡汇总 */}
              {(hasCompletedSleep || napLogs.length > 0) && (
                <div className="space-y-1.5 pt-0.5">
                  <div className="text-[11px] font-semibold opacity-60 px-0.5">今日已记</div>
                  {hasCompletedSleep && (
                    <button
                      type="button"
                      onClick={() => setTab('full')}
                      className="w-full t-card-muted px-3 py-2 flex items-center justify-between text-xs tabular-nums active:scale-[0.99] transition"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-bold">主睡眠</span>
                        <span className="opacity-65">
                          {metric.sleepBedTime ?? '--'}–{metric.sleepWakeTime ?? '--'}
                        </span>
                        <span className="font-extrabold" style={{ color: 'var(--t-sleep)' }}>
                          {metric.sleepHours}h
                        </span>
                        {metric.sleepQuality && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full t-pill-soft">
                            {metric.sleepQuality}
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] opacity-55">调整</span>
                    </button>
                  )}
                  {renderNapLogList()}
                </div>
              )}
            </div>
          )}

          {/* 快捷页：进行态 — 实时耗时 + 单行可点时间胶囊 + 体感 + 大号起床/结束按钮 */}
          {tab === 'quick' && hasActivePending && pendingSleep && (
            <div className="space-y-3">
              <div className="t-card-muted p-3.5 flex items-center justify-between gap-2">
                <div className="tabular-nums">
                  <div className="flex items-baseline gap-1.5">
                    <span
                      className="text-2xl font-black leading-none"
                      style={{ color: 'var(--t-sleep)' }}
                    >
                      {pendingWillBeNap
                        ? formatMinutesReadable(pendingDurationMin)
                        : `${pendingHours}`}
                    </span>
                    {!pendingWillBeNap && (
                      <span className="text-xs font-medium opacity-65">小时</span>
                    )}
                  </div>
                  <div className="text-[11px] opacity-60 mt-1">
                    {pendingWillBeNap
                      ? `${pendingNapEval?.kindLabel ?? '零星小睡'} · 15-30分 · 13:00前`
                      : `${countryName}参考 ${sleepRangeH[0]}-${sleepRangeH[1]} 小时`}
                  </div>
                </div>
                {pendingWillBeNap && pendingNapEval ? (
                  <span
                    className="text-xs font-bold px-3 py-1 rounded-full shrink-0"
                    style={getNapBadgeStyle(pendingNapEval.tone)}
                  >
                    {pendingNapEval.status}
                  </span>
                ) : (
                  <span
                    className="text-xs font-bold px-3 py-1 rounded-full shrink-0"
                    style={{
                      backgroundColor:
                        pendingMainStatus === '达标' ? 'var(--t-accent-soft)' : 'var(--t-card-bg)',
                      color:
                        pendingMainStatus === '达标'
                          ? 'var(--t-accent-soft-text)'
                          : pendingMainStatus === '偏短'
                            ? 'var(--t-danger)'
                            : 'var(--t-text-secondary)',
                    }}
                  >
                    {pendingMainStatus}
                  </span>
                )}
              </div>

              {/* 紧凑单行时间条 + 夜醒胶囊 */}
              <div className="flex items-center gap-1.5 tabular-nums">
                <button
                  type="button"
                  onClick={() => setActiveTimePicker('pending_bed')}
                  className="flex-1 t-input rounded-xl px-2.5 py-2 text-xs font-bold flex items-center justify-between active:scale-[0.98] transition"
                >
                  <span className="opacity-55 text-[10px]">{pendingBedPrefix}</span>
                  <span>{pendingBedTimeEdit}</span>
                </button>
                <ArrowRight className="w-3.5 h-3.5 opacity-40 shrink-0" />
                <button
                  type="button"
                  onClick={() => setActiveTimePicker('quick_wake')}
                  className="flex-1 t-input rounded-xl px-2.5 py-2 text-xs font-bold flex items-center justify-between active:scale-[0.98] transition"
                >
                  <span className="opacity-55 text-[10px]">醒来</span>
                  <span>{quickWakeTime}</span>
                </button>
                {!pendingWillBeNap && (
                  <button
                    type="button"
                    onClick={() => setEditingAwakenings(true)}
                    className="t-input rounded-xl px-2.5 py-2 text-xs font-bold shrink-0 active:scale-[0.98] transition"
                  >
                    夜醒 {awakenings}
                  </button>
                )}
              </div>

              <SegmentedControl<SleepQuality>
                options={QUALITIES.map((q) => ({ value: q, label: q }))}
                value={quality}
                onChange={setQuality}
                surface="muted"
                fullWidth
                radiusClass="rounded-xl"
                thumbRadiusClass="rounded-lg"
                className="p-0.5 gap-1"
                itemClassName="py-2 text-xs font-bold"
                inactiveClassName="opacity-65 hover:opacity-100"
                ariaLabel="醒后体感"
              />

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onCancelPendingSleep();
                    onClose();
                  }}
                  className="px-3.5 py-2.5 rounded-2xl t-card-muted text-xs font-bold inline-flex items-center gap-1 opacity-75 hover:opacity-100 active:scale-95 transition shrink-0"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                  <span>取消</span>
                </button>
                <button
                  type="button"
                  onClick={handleConfirmWake}
                  disabled={pendingDurationMin <= 0}
                  className="t-sheet-cta flex-1 t-btn-accent inline-flex items-center justify-center gap-1.5 active:scale-[0.99] transition tabular-nums disabled:opacity-40"
                >
                  <Sun className="w-4 h-4" />
                  <span>
                    {pendingWillBeNap ? '结束小睡' : '立即起床'} · {quickWakeTime}
                  </span>
                </button>
              </div>
            </div>
          )}

          {/* 补记页：统一按起止时段自动归类（≤3h 零星小睡 / >3h 主睡眠） */}
          {tab === 'full' && (
            <div className="space-y-3">
              <div className="t-card-muted p-3.5 flex items-center justify-between">
                <div className="tabular-nums">
                  <div className="text-2xl font-black leading-none" style={{ color: 'var(--t-sleep)' }}>
                    {fullWillBeNap ? formatMinutesReadable(fullMinutes) : fullHours}{' '}
                    {!fullWillBeNap && <span className="text-xs font-medium opacity-65">小时</span>}
                  </div>
                  <div className="text-[11px] opacity-60 mt-1">
                    {fullWillBeNap
                      ? `${fullNapEval?.kindLabel ?? '零星小睡'} · 15-30分 · 13:00前`
                      : `${countryName}参考 ${sleepRangeH[0]}-${sleepRangeH[1]} 小时`}
                  </div>
                </div>
                {fullWillBeNap && fullNapEval ? (
                  <span
                    className="text-xs font-bold px-3 py-1 rounded-full"
                    style={getNapBadgeStyle(fullNapEval.tone)}
                  >
                    {fullNapEval.status}
                  </span>
                ) : (
                  <span
                    className="text-xs font-bold px-3 py-1 rounded-full"
                    style={{
                      backgroundColor:
                        fullMainStatus === '达标' ? 'var(--t-accent-soft)' : 'var(--t-card-bg)',
                      color:
                        fullMainStatus === '达标'
                          ? 'var(--t-accent-soft-text)'
                          : fullMainStatus === '偏短'
                            ? 'var(--t-danger)'
                            : 'var(--t-text-secondary)',
                    }}
                  >
                    {fullMainStatus}
                  </span>
                )}
              </div>

              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 tabular-nums" data-no-page-swipe="true">
                {fullPresets.map((preset) => {
                  const active = fullBedTime === preset.bed && fullWakeTime === preset.wake;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setFullBedTime(preset.bed);
                        setFullWakeTime(preset.wake);
                      }}
                      className={`px-2.5 py-1 rounded-full text-[10px] font-bold shrink-0 active:scale-95 transition ${
                        active ? 't-pill-soft' : 't-card-muted opacity-75 hover:opacity-100'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setActiveTimePicker('full_bed')}
                  className="block text-left"
                >
                  <span className="text-[11px] opacity-60 block mb-1">
                    入睡时间（{fullBedPrefix}）
                  </span>
                  <div className="w-full t-input rounded-xl px-3 py-2.5 text-sm font-bold tabular-nums flex items-center justify-between active:scale-[0.98] transition">
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 opacity-55" />
                      {fullBedTime}
                    </span>
                    <ChevronDown className="w-3.5 h-3.5 opacity-45" />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTimePicker('full_wake')}
                  className="block text-left"
                >
                  <span className="text-[11px] opacity-60 block mb-1">醒来时间（当日）</span>
                  <div className="w-full t-input rounded-xl px-3 py-2.5 text-sm font-bold tabular-nums flex items-center justify-between active:scale-[0.98] transition">
                    <span className="inline-flex items-center gap-1.5">
                      <Clock className="w-3.5 h-3.5 opacity-55" />
                      {fullWakeTime}
                    </span>
                    <ChevronDown className="w-3.5 h-3.5 opacity-45" />
                  </div>
                </button>
              </div>

              {!fullWillBeNap && (
                <button
                  type="button"
                  onClick={() => setEditingAwakenings(true)}
                  className="w-full t-input rounded-xl px-3 py-2 text-xs font-bold tabular-nums flex items-center justify-between active:scale-[0.98] transition"
                >
                  <span className="opacity-65">夜间醒来</span>
                  <span className="inline-flex items-center gap-1">
                    {awakenings} 次
                    <ChevronDown className="w-3.5 h-3.5 opacity-40" />
                  </span>
                </button>
              )}

              <SegmentedControl<SleepQuality>
                options={QUALITIES.map((q) => ({ value: q, label: q }))}
                value={quality}
                onChange={setQuality}
                surface="muted"
                fullWidth
                radiusClass="rounded-xl"
                thumbRadiusClass="rounded-lg"
                className="p-0.5 gap-1"
                itemClassName="py-2 text-xs font-bold"
                inactiveClassName="opacity-65 hover:opacity-100"
                ariaLabel="睡眠质量"
              />

              <div className="flex items-center gap-2">
                {hasCompletedSleep && (
                  <button
                    type="button"
                    onClick={handleClearMainSleep}
                    className="w-11 h-10 rounded-2xl t-card-muted flex items-center justify-center shrink-0 active:scale-95 transition"
                    style={{ color: 'var(--t-danger)' }}
                    aria-label="删除主睡眠记录"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleSaveFull}
                  disabled={fullMinutes <= 0}
                  className="flex-1 py-2.5 rounded-2xl t-btn-accent font-bold text-sm active:scale-[0.99] transition disabled:opacity-40"
                >
                  {fullWillBeNap ? '记入零星小睡' : '保存主睡眠'}
                </button>
              </div>

              {napLogs.length > 0 && (
                <div className="space-y-1.5 pt-1">
                  <div className="text-[11px] font-semibold opacity-60 px-0.5 tabular-nums">
                    零星小睡（{napSummary.count}次 · {formatMinutesReadable(napSummary.totalMin)}）
                  </div>
                  {renderNapLogList()}
                </div>
              )}
            </div>
          )}
        </ElasticScrollView>
      </GestureSheet>

      <TimePickerModal
        isOpen={activeTimePicker !== null}
        title={pickerTitle}
        initialTime={pickerInitialTime}
        onConfirm={(next) => {
          if (activeTimePicker === 'quick_bed') {
            setQuickBedTime(next);
            setQuickBedCustom(true);
          } else if (activeTimePicker === 'pending_bed') {
            setPendingBedTimeEdit(next);
          } else if (activeTimePicker === 'quick_wake') {
            setQuickWakeTime(next);
            setQuickWakeCustom(true);
          } else if (activeTimePicker === 'full_bed') {
            setFullBedTime(next);
          } else if (activeTimePicker === 'full_wake') {
            setFullWakeTime(next);
          }
          setActiveTimePicker(null);
        }}
        onCancel={() => setActiveTimePicker(null)}
      />

      <MetricInputModal
        config={metricConfig}
        onConfirm={(val) => {
          if (val === undefined) return;
          setAwakenings(val);
        }}
        onClose={() => setEditingAwakenings(false)}
      />
    </>
  );
};
