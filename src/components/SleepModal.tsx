import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, Clock, Coffee, Minus, Moon, Plus, Sun, Trash2 } from 'lucide-react';
import type {
  CountryCode,
  DailyBodyMetric,
  NapLogEntry,
  PendingSleepSession,
  SleepQuality,
} from '../types/health';
import { getCountryClockInfo, parseTimeStrToMinutes } from '../data/countries';
import { calcSleepHoursFromTimes, round1 } from '../utils/nutrition';
import { msUntilNextMinute } from '../utils/rhythmControlsMath';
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
import { triggerKeyHaptic } from '../services/hapticFeedback';
import { TimePickerModal } from './TimePickerModal';
import { GestureSheet } from './GestureSheet';
import { SegmentedControl } from './SegmentedControl';
import { ElasticScrollView } from './ElasticScrollView';
import { FluidSurface } from './FluidSurface';
import {
  RhythmSwipeTabs,
  RhythmUndoBar,
  SleepArcDial,
  type RhythmUndoItem,
} from './RhythmInlineControls';

export type SleepPanelTab = 'main' | 'nap' | 'quick' | 'full';
type InternalSleepTab = 'main' | 'nap';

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
const QUICK_NAP_PRESETS = [15, 20, 30, 45] as const;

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

function getMainStatusStyle(status: string): React.CSSProperties {
  if (status === '达标') {
    return { backgroundColor: 'var(--t-accent-soft)', color: 'var(--t-accent-soft-text)' };
  }
  if (status === '偏短') {
    return { backgroundColor: 'var(--t-danger-soft)', color: 'var(--t-danger)' };
  }
  return { backgroundColor: 'var(--t-card-muted)', color: 'var(--t-text-secondary)' };
}

function resolveInitialTab(params: {
  initialTab?: SleepPanelTab;
  isToday: boolean;
  hasActivePending: boolean;
  pendingKind?: 'main' | 'nap';
  hasCompletedSleep: boolean;
}): InternalSleepTab {
  const { initialTab, isToday, hasActivePending, pendingKind, hasCompletedSleep } = params;
  if (!isToday) {
    return initialTab === 'nap' ? 'nap' : 'main';
  }
  if (initialTab === 'nap') return 'nap';
  if (initialTab === 'main' || initialTab === 'full') return 'main';
  if (initialTab === 'quick') {
    if (hasActivePending) return pendingKind === 'nap' ? 'nap' : 'main';
    return hasCompletedSleep ? 'nap' : 'main';
  }
  if (hasActivePending) return pendingKind === 'nap' ? 'nap' : 'main';
  return 'main';
}

export const SleepModal: React.FC<SleepModalProps> = ({
  isOpen,
  initialTab,
  metric,
  countryCode,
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
  void onQuickAddNap;
  const isToday = metric.date === todayStr;
  const hasCompletedSleep = (metric.sleepHours ?? 0) > 0;
  const hasActivePending = isToday && isPendingSleepActiveForDate(pendingSleep, metric.date);
  const isNapPending = hasActivePending && pendingSleep?.kind === 'nap';
  const napLogs = metric.napLogs ?? [];
  const napSummary = summarizeDayNaps(napLogs);

  const wasOpenRef = useRef(false);
  const prevDateRef = useRef(metric.date);
  const latestMetricRef = useRef(metric);
  latestMetricRef.current = metric;
  const undoTimerRef = useRef<number | null>(null);

  const [tab, setTab] = useState<InternalSleepTab>(() =>
    resolveInitialTab({
      initialTab,
      isToday,
      hasActivePending,
      pendingKind: pendingSleep?.kind,
      hasCompletedSleep,
    })
  );

  const [liveNow, setLiveNow] = useState<string>(
    () => getCountryClockInfo(countryCode, new Date()).timeStr || currentTimeStr
  );
  const [pendingBedTimeEdit, setPendingBedTimeEdit] = useState(
    pendingSleep?.bedTime ?? currentTimeStr
  );
  const [quickWakeTime, setQuickWakeTime] = useState(currentTimeStr);
  const [quickWakeCustom, setQuickWakeCustom] = useState(false);

  const [napEndTime, setNapEndTime] = useState(isToday ? currentTimeStr : '13:00');
  const [napEndCustom, setNapEndCustom] = useState(false);

  const [fullBedTime, setFullBedTime] = useState(metric.sleepBedTime ?? '23:00');
  const [fullWakeTime, setFullWakeTime] = useState(metric.sleepWakeTime ?? '07:00');
  const [quality, setQuality] = useState<SleepQuality>(metric.sleepQuality ?? '优');
  const [awakenings, setAwakenings] = useState<number>(metric.sleepAwakenings ?? 0);
  const [undoItem, setUndoItem] = useState<RhythmUndoItem | null>(null);

  const [activeTimePicker, setActiveTimePicker] = useState<
    'pending_bed' | 'quick_wake' | 'full_bed' | 'full_wake' | 'nap_end' | null
  >(null);

  const clearUndo = useCallback(() => {
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    setUndoItem(null);
  }, []);

  const pushNapUndo = useCallback(
    (napId: string, message: string) => {
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current);
      }
      setUndoItem({
        key: `${napId}-${Date.now()}`,
        message,
        onUndo: () => {
          triggerKeyHaptic('delete');
          onSave(deleteNapLogEntry(latestMetricRef.current, napId));
          clearUndo();
        },
      });
      undoTimerRef.current = window.setTimeout(() => {
        undoTimerRef.current = null;
        setUndoItem(null);
      }, 3500);
    },
    [onSave, clearUndo]
  );

  useEffect(() => {
    return () => {
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current);
      }
    };
  }, []);

  // Initialize strictly on closed -> open transition or date switch (never on clock ticks)
  useEffect(() => {
    const justOpened = isOpen && !wasOpenRef.current;
    const dateChanged = isOpen && prevDateRef.current !== metric.date;
    if (justOpened || dateChanged) {
      const nowStr = getCountryClockInfo(countryCode, new Date()).timeStr || currentTimeStr;
      setTab(
        resolveInitialTab({
          initialTab,
          isToday,
          hasActivePending,
          pendingKind: pendingSleep?.kind,
          hasCompletedSleep,
        })
      );
      setLiveNow(nowStr);
      setPendingBedTimeEdit(pendingSleep?.bedTime ?? nowStr);
      setQuickWakeTime(nowStr);
      setQuickWakeCustom(false);
      setNapEndTime(isToday ? nowStr : '13:00');
      setNapEndCustom(false);
      setFullBedTime(metric.sleepBedTime ?? '23:00');
      setFullWakeTime(metric.sleepWakeTime ?? '07:00');
      setQuality(metric.sleepQuality ?? '优');
      setAwakenings(metric.sleepAwakenings ?? 0);
      setActiveTimePicker(null);
      clearUndo();
    }
    wasOpenRef.current = isOpen;
    prevDateRef.current = metric.date;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, metric.date, countryCode]);

  // Minute-boundary clock update while open and not editing inside TimePickerModal
  useEffect(() => {
    if (!isOpen || activeTimePicker !== null) return;
    let timerId: number | null = null;
    const tick = () => {
      const nowStr = getCountryClockInfo(countryCode, new Date()).timeStr;
      setLiveNow(nowStr);
      if (hasActivePending && !quickWakeCustom) setQuickWakeTime(nowStr);
      if (isToday && !napEndCustom) setNapEndTime(nowStr);
    };
    const schedule = () => {
      if (timerId !== null) window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        tick();
        schedule();
      }, msUntilNextMinute());
    };
    schedule();
    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [isOpen, activeTimePicker, countryCode, hasActivePending, quickWakeCustom, isToday, napEndCustom]);

  if (!isOpen) return null;

  const mainSleepStatus = (hours: number) =>
    hours === 0
      ? '待记录'
      : hours < sleepRangeH[0]
        ? '偏短'
        : hours > sleepRangeH[1]
          ? '偏长'
          : '达标';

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
  const pendingHours = round1(pendingDurationMin / 60);
  const pendingMainStatus = mainSleepStatus(pendingHours);
  const pendingBedPrefix = pendingSleep
    ? getSleepBedDayPrefix(pendingBedTimeEdit, quickWakeTime, metric.date, pendingSleep.bedDate)
    : '昨晚';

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
  const fullMainStatus = mainSleepStatus(fullHours);
  const fullBedPrefix = getSleepBedDayPrefix(fullBedTime, fullWakeTime, metric.date);

  const liveClockMinutes = parseTimeStrToMinutes(liveNow);
  const isBedtimeWindow =
    isToday &&
    liveClockMinutes !== null &&
    (liveClockMinutes >= 21 * 60 + 30 || liveClockMinutes < 4 * 60);

  const handleStartSleep = (kind: 'main' | 'nap') => {
    const startStr = getCountryClockInfo(countryCode, new Date()).timeStr || liveNow;
    triggerKeyHaptic('fn');
    onRecordBedtime({
      bedDate: metric.date,
      bedTime: startStr,
      kind,
      recordedAtMs: Date.now(),
    });
    onClose();
  };

  const handleConfirmWake = () => {
    if (!pendingSleep || pendingDurationMin <= 0) return;
    triggerKeyHaptic('fn');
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
    const endTime = napEndCustom
      ? napEndTime
      : isToday
        ? getCountryClockInfo(countryCode, new Date()).timeStr || liveNow
        : napEndTime;
    const entry = buildQuickNapByDuration({ endTime, durationMin });
    onSave(appendNapLogEntry(metric, entry));
    triggerKeyHaptic('fn');
    const kindLabel = entry.kind === 'noon_nap' ? '午睡' : '小睡';
    pushNapUndo(entry.id, `已记${kindLabel} ${entry.durationMin}分钟`);
  };

  const handleDeleteNap = (napId: string) => {
    triggerKeyHaptic('delete');
    onSave(deleteNapLogEntry(metric, napId));
  };

  const handleClearMainSleep = () => {
    triggerKeyHaptic('delete');
    onSave({
      ...metric,
      sleepBedTime: undefined,
      sleepWakeTime: undefined,
      sleepHours: undefined,
      sleepQuality: undefined,
      sleepAwakenings: undefined,
    });
  };

  const handleSaveFull = () => {
    if (fullMinutes <= 0) return;
    triggerKeyHaptic('fn');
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

  const isMainPendingActive = hasActivePending && !isNapPending;
  const hasUnsavedChanges =
    tab === 'main'
      ? isMainPendingActive
        ? pendingBedTimeEdit !== (pendingSleep?.bedTime ?? '') ||
          quickWakeCustom ||
          quality !== (metric.sleepQuality ?? '优') ||
          awakenings !== (metric.sleepAwakenings ?? 0)
        : fullBedTime !== (metric.sleepBedTime ?? '23:00') ||
          fullWakeTime !== (metric.sleepWakeTime ?? '07:00') ||
          quality !== (metric.sleepQuality ?? '优') ||
          awakenings !== (metric.sleepAwakenings ?? 0)
      : isNapPending
        ? pendingBedTimeEdit !== (pendingSleep?.bedTime ?? '') ||
          quickWakeCustom ||
          quality !== (metric.sleepQuality ?? '优')
        : false;

  const pickerInitialTime =
    activeTimePicker === 'pending_bed'
      ? pendingBedTimeEdit
      : activeTimePicker === 'quick_wake'
        ? quickWakeTime
        : activeTimePicker === 'full_bed'
          ? fullBedTime
          : activeTimePicker === 'nap_end'
            ? napEndTime
            : fullWakeTime;

  const pickerTitle =
    activeTimePicker === 'quick_wake' || activeTimePicker === 'full_wake'
      ? '选择醒来时间'
      : activeTimePicker === 'nap_end'
        ? '选择小睡结束时间'
        : '选择入睡时间';

  const renderAwakeningsChips = () => (
    <div className="space-y-1.5 tabular-nums">
      <div className="grid grid-cols-4 gap-1.5">
        {([0, 1, 2, 3] as const).map((cnt) => {
          const active = cnt === 3 ? awakenings >= 3 : awakenings === cnt;
          return (
            <button
              key={cnt}
              type="button"
              onClick={() => {
                triggerKeyHaptic('key');
                setAwakenings(cnt === 3 ? Math.max(3, awakenings) : cnt);
              }}
              className={`h-9 rounded-xl text-xs font-bold transition active:scale-95 ${
                active ? 't-btn-accent' : 't-card-muted opacity-80'
              }`}
            >
              {cnt === 3 ? (awakenings >= 3 ? `${awakenings}次` : '3次+') : `${cnt}次`}
            </button>
          );
        })}
      </div>
      {awakenings >= 3 && (
        <div className="t-card-muted px-3 py-1.5 rounded-xl flex items-center justify-between text-xs">
          <span className="font-semibold opacity-70">夜醒</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                triggerKeyHaptic('key');
                setAwakenings((v) => Math.max(0, v - 1));
              }}
              className="w-7 h-7 rounded-lg t-card flex items-center justify-center active:scale-90 transition"
              aria-label="减少夜醒次数"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="min-w-[36px] text-center font-extrabold">{awakenings} 次</span>
            <button
              type="button"
              onClick={() => {
                triggerKeyHaptic('key');
                setAwakenings((v) => Math.min(20, v + 1));
              }}
              className="w-7 h-7 rounded-lg t-card flex items-center justify-center active:scale-90 transition"
              aria-label="增加夜醒次数"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );

  const renderNapLogList = () => {
    if (napLogs.length === 0) {
      return (
        <div className="py-8 flex flex-col items-center justify-center gap-1 opacity-40 select-none">
          <Coffee className="w-5 h-5" style={{ color: 'var(--t-sleep)' }} />
          <span className="text-xs font-semibold">暂无小睡记录</span>
        </div>
      );
    }
    return (
      <div className="space-y-1.5">
        {napLogs.map((nap) => {
          const evalRes = assessNapEntry(nap);
          return (
            <div
              key={nap.id}
              className="flex items-center justify-between gap-2 t-card-muted rounded-xl px-3 py-2 tabular-nums"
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
                className="p-1 opacity-50 hover:opacity-100 shrink-0 active:scale-90 transition"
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

  const mainDialProps = isMainPendingActive
    ? {
        bedTime: pendingBedTimeEdit,
        wakeTime: quickWakeTime,
        bedPrefix: pendingBedPrefix,
        durationMainText: pendingWillBeNap
          ? `${pendingDurationMin}`
          : `${pendingHours}`,
        durationUnitText: pendingWillBeNap ? '分' : 'h',
        statusLabel:
          pendingWillBeNap && pendingNapEval ? pendingNapEval.status : pendingMainStatus,
        statusStyle:
          pendingWillBeNap && pendingNapEval
            ? getNapBadgeStyle(pendingNapEval.tone)
            : getMainStatusStyle(pendingMainStatus),
        targetText: pendingWillBeNap ? undefined : `${sleepRangeH[0]}–${sleepRangeH[1]}h`,
        onChangeTimes: (nextBed: string, nextWake: string) => {
          setPendingBedTimeEdit(nextBed);
          if (nextWake !== quickWakeTime) {
            setQuickWakeTime(nextWake);
            setQuickWakeCustom(true);
          }
        },
        onTapBedTime: () => setActiveTimePicker('pending_bed'),
        onTapWakeTime: () => setActiveTimePicker('quick_wake'),
      }
    : {
        bedTime: fullBedTime,
        wakeTime: fullWakeTime,
        bedPrefix: fullBedPrefix,
        durationMainText: fullWillBeNap ? `${fullMinutes}` : `${fullHours}`,
        durationUnitText: fullWillBeNap ? '分' : 'h',
        statusLabel: fullWillBeNap && fullNapEval ? fullNapEval.status : fullMainStatus,
        statusStyle:
          fullWillBeNap && fullNapEval
            ? getNapBadgeStyle(fullNapEval.tone)
            : getMainStatusStyle(fullMainStatus),
        targetText: fullWillBeNap ? undefined : `${sleepRangeH[0]}–${sleepRangeH[1]}h`,
        onChangeTimes: (nextBed: string, nextWake: string) => {
          setFullBedTime(nextBed);
          setFullWakeTime(nextWake);
        },
        onTapBedTime: () => setActiveTimePicker('full_bed'),
        onTapWakeTime: () => setActiveTimePicker('full_wake'),
      };

  const napFillPct =
    napSummary.totalMin > 0 ? Math.min(100, Math.round((napSummary.totalMin / 45) * 100)) : 0;

  return (
    <>
      <GestureSheet
        isOpen={isOpen}
        onClose={onClose}
        pullToDismiss="drawer"
        closeOnBackdrop
        hasUnsavedChanges={hasUnsavedChanges}
        backLayerKey="sleep-modal"
        sheetClassName="w-full max-w-lg h-[78dvh] sm:h-[640px] max-h-[84dvh] rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden t-modal-glass"
      >
        <div data-sheet-drag-zone="true" className="t-sheet-header pb-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Moon className="w-4 h-4 shrink-0" style={{ color: 'var(--t-sleep)' }} />
              <h3 className="text-sm font-extrabold">睡眠</h3>
              <span className="text-[11px] tabular-nums opacity-55 truncate">{metric.date}</span>
            </div>

            {hasActivePending ? (
              <span
                className="text-[10px] font-bold px-2.5 py-1 rounded-full tabular-nums shrink-0"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--t-sleep) 16%, transparent)',
                  color: 'var(--t-sleep)',
                }}
              >
                {isNapPending ? '小睡中' : '睡眠中'} · {pendingBedTimeEdit}
              </span>
            ) : isToday ? (
              <button
                type="button"
                onClick={() => handleStartSleep('main')}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold active:scale-95 transition shrink-0"
                style={{
                  backgroundColor: 'var(--t-sleep)',
                  color: '#ffffff',
                }}
              >
                <Moon className="w-3 h-3" />
                <span>立即入睡</span>
              </button>
            ) : null}
          </div>

          <SegmentedControl<InternalSleepTab>
            options={[
              { value: 'main', label: '主睡眠' },
              {
                value: 'nap',
                label: napLogs.length > 0 ? `小睡 (${napLogs.length})` : '小睡',
              },
            ]}
            value={tab}
            onChange={(next) => {
              triggerKeyHaptic('key');
              setTab(next);
            }}
            surface="muted"
            fullWidth
            itemClassName="py-1.5 text-xs font-bold"
            ariaLabel="切换主睡眠与小睡"
          />
        </div>

        <RhythmSwipeTabs
          activeIndex={tab === 'main' ? 0 : 1}
          count={2}
          onChangeIndex={(idx) => setTab(idx === 0 ? 'main' : 'nap')}
        >
          {/* Pane 0: Main sleep */}
          <ElasticScrollView
            as="div"
            className="flex-1 min-h-0"
            innerClassName="px-4 pt-2.5 pb-3 space-y-2.5"
          >
            {isToday && !hasActivePending && !hasCompletedSleep && isBedtimeWindow && (
              <button
                type="button"
                onClick={() => handleStartSleep('main')}
                className="w-full h-11 rounded-2xl px-4 flex items-center justify-between text-sm font-extrabold active:scale-[0.98] transition tabular-nums"
                style={{
                  backgroundColor: 'var(--t-sleep)',
                  color: '#ffffff',
                }}
              >
                <span className="inline-flex items-center gap-2">
                  <Moon className="w-4 h-4" />
                  <span>立即入睡</span>
                </span>
                <span className="text-xs font-bold opacity-90">{liveNow}</span>
              </button>
            )}

            <div className="t-sheet-hero p-3">
              <FluidSurface
                percent={
                  isMainPendingActive
                    ? Math.min(100, Math.round((pendingHours / Math.max(1, sleepRangeH[1])) * 100))
                    : Math.min(100, Math.round((fullHours / Math.max(1, sleepRangeH[1])) * 100))
                }
                tone="sleep"
                intensity="subtle"
              />
              <div className="relative z-10">
                <SleepArcDial {...mainDialProps} />
              </div>
            </div>

            <SegmentedControl<SleepQuality>
              options={QUALITIES.map((q) => ({ value: q, label: q }))}
              value={quality}
              onChange={(q) => {
                triggerKeyHaptic('key');
                setQuality(q);
              }}
              surface="muted"
              fullWidth
              radiusClass="rounded-xl"
              thumbRadiusClass="rounded-lg"
              className="p-0.5 gap-1"
              itemClassName="py-1.5 text-xs font-bold"
              inactiveClassName="opacity-65 hover:opacity-100"
              ariaLabel="睡眠质量"
            />

            {!(isMainPendingActive ? pendingWillBeNap : fullWillBeNap) && renderAwakeningsChips()}
          </ElasticScrollView>

          {/* Pane 1: Nap */}
          <ElasticScrollView
            as="div"
            className="flex-1 min-h-0"
            innerClassName="px-4 pt-2.5 pb-3 space-y-3"
          >
            {isNapPending && pendingSleep ? (
              <div className="space-y-3">
                <div className="t-sheet-hero p-4 flex items-center justify-between gap-2 tabular-nums">
                  <FluidSurface
                    percent={Math.min(100, Math.round((pendingDurationMin / 45) * 100))}
                    tone="sleep"
                    intensity="medium"
                  />
                  <div className="relative z-10 flex items-baseline gap-1">
                    <span
                      className="text-3xl font-black leading-none"
                      style={{ color: 'var(--t-sleep)' }}
                    >
                      {pendingWillBeNap ? formatMinutesReadable(pendingDurationMin) : pendingHours}
                    </span>
                    {!pendingWillBeNap && <span className="text-xs opacity-65">h</span>}
                  </div>
                  {pendingWillBeNap && pendingNapEval ? (
                    <span
                      className="relative z-10 text-xs font-bold px-2.5 py-1 rounded-full shrink-0"
                      style={getNapBadgeStyle(pendingNapEval.tone)}
                    >
                      {pendingNapEval.status}
                    </span>
                  ) : (
                    <span
                      className="relative z-10 text-xs font-bold px-2.5 py-1 rounded-full shrink-0"
                      style={getMainStatusStyle(pendingMainStatus)}
                    >
                      {pendingMainStatus}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5 tabular-nums">
                  <button
                    type="button"
                    onClick={() => setActiveTimePicker('pending_bed')}
                    className="flex-1 t-input rounded-xl px-3 py-2.5 text-xs font-bold flex items-center justify-between active:scale-[0.98] transition"
                  >
                    <span className="opacity-55 text-[10px]">开始</span>
                    <span>{pendingBedTimeEdit}</span>
                  </button>
                  <ArrowRight className="w-3.5 h-3.5 opacity-40 shrink-0" />
                  <button
                    type="button"
                    onClick={() => setActiveTimePicker('quick_wake')}
                    className="flex-1 t-input rounded-xl px-3 py-2.5 text-xs font-bold flex items-center justify-between active:scale-[0.98] transition"
                  >
                    <span className="opacity-55 text-[10px]">结束</span>
                    <span>{quickWakeTime}</span>
                  </button>
                </div>

                <SegmentedControl<SleepQuality>
                  options={QUALITIES.map((q) => ({ value: q, label: q }))}
                  value={quality}
                  onChange={(q) => {
                    triggerKeyHaptic('key');
                    setQuality(q);
                  }}
                  surface="muted"
                  fullWidth
                  radiusClass="rounded-xl"
                  thumbRadiusClass="rounded-lg"
                  className="p-0.5 gap-1"
                  itemClassName="py-2 text-xs font-bold"
                  inactiveClassName="opacity-65 hover:opacity-100"
                  ariaLabel="小睡质量"
                />
              </div>
            ) : (
              <div className="t-sheet-hero p-3.5 space-y-3 tabular-nums">
                <FluidSurface percent={napFillPct} tone="sleep" intensity="subtle" />

                <div className="relative z-10 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-bold opacity-60">今日小睡</div>
                    <div className="flex items-baseline gap-1.5 mt-0.5">
                      <span
                        className="text-2xl font-black leading-none"
                        style={{ color: 'var(--t-sleep)' }}
                      >
                        {napSummary.count > 0 ? formatMinutesReadable(napSummary.totalMin) : '0 分钟'}
                      </span>
                      {napSummary.count > 0 && (
                        <span className="text-[11px] opacity-60">{napSummary.count}次</span>
                      )}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setActiveTimePicker('nap_end')}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl t-input text-[11px] font-bold active:scale-95 transition shrink-0"
                  >
                    <Clock className="w-3 h-3 opacity-60" />
                    <span>结束于 {napEndTime}</span>
                  </button>
                </div>

                <div className="relative z-10 grid grid-cols-4 gap-1.5">
                  {QUICK_NAP_PRESETS.map((min) => (
                    <button
                      key={min}
                      type="button"
                      onClick={() => handleQuickAddNapDuration(min)}
                      className="t-card h-10 rounded-xl text-xs font-extrabold active:scale-95 transition"
                      style={{ color: 'var(--t-sleep)' }}
                    >
                      +{min}分
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <div className="text-[11px] font-bold opacity-65 px-0.5 tabular-nums">
                小睡记录 ({napLogs.length})
              </div>
              {renderNapLogList()}
            </div>
          </ElasticScrollView>
        </RhythmSwipeTabs>

        <RhythmUndoBar item={undoItem} accentColor="var(--t-sleep)" />

        <div className="t-sheet-footer flex items-center gap-2 tabular-nums">
          {tab === 'main' ? (
            isMainPendingActive ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    onCancelPendingSleep();
                    onClose();
                  }}
                  className="t-sheet-cta px-4 t-card-muted text-xs font-bold shrink-0 active:scale-95 transition"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={handleConfirmWake}
                  disabled={pendingDurationMin <= 0}
                  className="t-sheet-cta flex-1 t-btn-accent inline-flex items-center justify-center gap-1.5 active:scale-[0.98] transition disabled:opacity-40"
                >
                  <Sun className="w-4 h-4" />
                  <span>
                    {pendingWillBeNap ? '结束小睡' : '立即起床'} · {quickWakeTime}
                  </span>
                </button>
              </>
            ) : (
              <>
                {hasCompletedSleep && (
                  <button
                    type="button"
                    onClick={() => {
                      handleClearMainSleep();
                      onClose();
                    }}
                    className="w-11 h-11 rounded-2xl t-card-muted flex items-center justify-center shrink-0 active:scale-95 transition"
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
                  className="t-sheet-cta flex-1 t-btn-accent active:scale-[0.98] transition disabled:opacity-40"
                >
                  {fullWillBeNap
                    ? `记入小睡 · ${formatMinutesReadable(fullMinutes)}`
                    : `保存主睡眠 · ${fullHours}h`}
                </button>
              </>
            )
          ) : isNapPending ? (
            <>
              <button
                type="button"
                onClick={() => {
                  onCancelPendingSleep();
                  onClose();
                }}
                className="t-sheet-cta px-4 t-card-muted text-xs font-bold shrink-0 active:scale-95 transition"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleConfirmWake}
                disabled={pendingDurationMin <= 0}
                className="t-sheet-cta flex-1 t-btn-accent inline-flex items-center justify-center gap-1.5 active:scale-[0.98] transition disabled:opacity-40"
              >
                <Coffee className="w-4 h-4" />
                <span>
                  {pendingWillBeNap ? '结束小睡' : '立即起床'} · {quickWakeTime}
                </span>
              </button>
            </>
          ) : isToday && !hasActivePending ? (
            <button
              type="button"
              onClick={() => handleStartSleep('nap')}
              className="t-sheet-cta flex-1 inline-flex items-center justify-center gap-1.5 active:scale-[0.98] transition"
              style={{
                backgroundColor: 'var(--t-sleep)',
                color: '#ffffff',
              }}
            >
              <Coffee className="w-4 h-4" />
              <span>开始小睡 · {liveNow}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="t-sheet-cta flex-1 t-card-muted text-xs font-bold active:scale-[0.98] transition"
            >
              完成
            </button>
          )}
        </div>
      </GestureSheet>

      <TimePickerModal
        isOpen={activeTimePicker !== null}
        title={pickerTitle}
        initialTime={pickerInitialTime}
        onConfirm={(next) => {
          if (activeTimePicker === 'pending_bed') {
            setPendingBedTimeEdit(next);
          } else if (activeTimePicker === 'quick_wake') {
            setQuickWakeTime(next);
            setQuickWakeCustom(true);
          } else if (activeTimePicker === 'full_bed') {
            setFullBedTime(next);
          } else if (activeTimePicker === 'full_wake') {
            setFullWakeTime(next);
          } else if (activeTimePicker === 'nap_end') {
            setNapEndTime(next);
            setNapEndCustom(true);
          }
          setActiveTimePicker(null);
        }}
        onCancel={() => setActiveTimePicker(null)}
      />
    </>
  );
};
