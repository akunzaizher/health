import React from 'react';
import { Clock, Coffee, Moon, Plus, Sun } from 'lucide-react';
import type { LayoutHomeProps } from './types';
import { round1 } from '../../utils/nutrition';
import {
  SPORADIC_NAP_MAX_MIN,
  calcSleepMinutesAcrossDates,
  isPendingSleepActiveForDate,
  summarizeDayNaps,
} from '../../utils/sleepTracking';

export function formatSleepCompactValue(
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

function formatDurationMinutes(mins: number): string {
  const m = Math.max(0, Math.round(mins));
  if (m < 60) return `${m}分`;
  return `${round1(m / 60)}h`;
}

/**
 * 方案 A · 单枚上下文状态胶囊（替换原多胶囊横幅）
 */
export const HomeStatusPill: React.FC<
  Pick<
    LayoutHomeProps,
    | 'countryName'
    | 'clockTimeStr'
    | 'activeMealWindow'
    | 'missedMeals'
    | 'onOpenDietModal'
  > & { variant?: 'pill' | 'inline' | 'minimal' }
> = ({
  countryName,
  clockTimeStr,
  activeMealWindow,
  missedMeals,
  onOpenDietModal,
  variant = 'pill',
}) => {
  const primaryMissed = !activeMealWindow && missedMeals.length > 0 ? missedMeals[0] : null;

  const actionNode = (() => {
    if (activeMealWindow && !activeMealWindow.logged) {
      return (
        <button
          type="button"
          onClick={() => onOpenDietModal('search', activeMealWindow.meal)}
          className="inline-flex items-center gap-0.5 text-[10px] font-bold px-2.5 py-0.5 rounded-full t-btn-accent active:scale-95 transition shrink-0"
        >
          <span>{activeMealWindow.label}</span>
          <Plus className="w-3 h-3" />
        </button>
      );
    }
    if (activeMealWindow && activeMealWindow.logged) {
      return (
        <span className="inline-flex items-center text-[10px] font-bold px-2.5 py-0.5 rounded-full t-pill-soft shrink-0">
          {activeMealWindow.label}已记
        </span>
      );
    }
    if (primaryMissed) {
      return (
        <button
          type="button"
          onClick={() => onOpenDietModal('search', primaryMissed.meal)}
          className="inline-flex items-center gap-0.5 text-[10px] font-bold px-2.5 py-0.5 rounded-full t-pill-soft active:scale-95 transition shrink-0"
        >
          <span>补记{primaryMissed.label}</span>
        </button>
      );
    }
    return null;
  })();

  if (variant === 'minimal') {
    return (
      <div className="flex items-center justify-between gap-2 text-[11px] tabular-nums">
        <span className="opacity-50 truncate">
          {countryName} · {clockTimeStr}
        </span>
        {actionNode}
      </div>
    );
  }

  if (variant === 'inline') {
    return (
      <div className="flex items-center gap-1.5 tabular-nums">
        <span
          className="inline-flex items-center gap-1 text-[10px] font-semibold opacity-60 shrink-0"
        >
          <Clock className="w-3 h-3" />
          {clockTimeStr}
        </span>
        {actionNode}
      </div>
    );
  }

  return (
    <div className="flex items-center justify-between gap-2 tabular-nums">
      <span
        className="inline-flex items-center gap-1 text-[10px] font-semibold px-2.5 py-0.5 rounded-full t-card-muted shrink-0"
        style={{ color: 'var(--t-text-secondary)' }}
      >
        <span>{countryName}</span>
        <span className="opacity-45">·</span>
        <span>{clockTimeStr}</span>
      </span>
      {actionNode}
    </div>
  );
};

export type SleepControlVariant = 'glass' | 'bento' | 'editorial' | 'compact' | 'zen_row';

/**
 * 方案 A · 今日页唯一睡眠快捷控制（整合入睡 / 睡眠中起床 / 小睡 / 已完成态）
 */
export const UnifiedSleepControl: React.FC<
  Pick<
    LayoutHomeProps,
    | 'todayStr'
    | 'selectedDate'
    | 'clockTimeStr'
    | 'dayMetric'
    | 'pendingSleep'
    | 'targets'
    | 'onQuickStartSleep'
    | 'onQuickCompletePendingSleep'
    | 'onOpenSleepModalTab'
  > & { variant?: SleepControlVariant }
> = ({
  todayStr,
  selectedDate,
  clockTimeStr,
  dayMetric,
  pendingSleep,
  targets,
  onQuickStartSleep,
  onQuickCompletePendingSleep,
  onOpenSleepModalTab,
  variant = 'glass',
}) => {
  const isToday = selectedDate === todayStr;
  const hasActivePending =
    isToday && Boolean(pendingSleep) && isPendingSleepActiveForDate(pendingSleep, selectedDate);
  const hasCompletedSleep = (dayMetric.sleepHours ?? 0) > 0;
  const napSummary = summarizeDayNaps(dayMetric.napLogs);

  const elapsedMin =
    hasActivePending && pendingSleep
      ? Math.max(
          0,
          calcSleepMinutesAcrossDates(
            pendingSleep.bedDate,
            pendingSleep.bedTime,
            todayStr,
            clockTimeStr
          )
        )
      : 0;
  const isNapActive =
    hasActivePending && pendingSleep?.kind === 'nap' && elapsedMin <= SPORADIC_NAP_MAX_MIN;

  // 1) 素简清单单行形态
  if (variant === 'zen_row') {
    const labelText = hasActivePending
      ? isNapActive
        ? '小睡中'
        : '睡眠中'
      : '睡眠';
    const valText = hasActivePending
      ? elapsedMin > 0
        ? formatDurationMinutes(elapsedMin)
        : pendingSleep?.bedTime ?? '0分'
      : hasCompletedSleep
        ? `${dayMetric.sleepHours}h${dayMetric.sleepQuality ? ` · ${dayMetric.sleepQuality}` : ''}`
        : napSummary.count > 0
          ? `小睡${napSummary.totalMin}分`
          : `${targets.sleepMinH}–${targets.sleepMaxH}h`;

    return (
      <div className="py-3 flex items-center justify-between gap-2 text-xs tabular-nums">
        <button
          type="button"
          onClick={() =>
            onOpenSleepModalTab(hasActivePending ? 'quick' : hasCompletedSleep ? 'full' : 'full')
          }
          className="inline-flex items-center gap-2 font-semibold text-left min-w-0"
        >
          <span
            className="w-1.5 h-1.5 rounded-full shrink-0"
            style={{ backgroundColor: 'var(--t-sleep)' }}
          />
          <span>{labelText}</span>
        </button>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() =>
              onOpenSleepModalTab(hasActivePending ? 'quick' : hasCompletedSleep ? 'full' : 'full')
            }
            className="font-bold opacity-85"
          >
            {valText}
          </button>
          {hasActivePending ? (
            <button
              type="button"
              onClick={onQuickCompletePendingSleep}
              className="text-[10px] font-bold px-2.5 py-0.5 rounded-full active:scale-95 transition"
              style={{ backgroundColor: 'var(--t-sleep)', color: '#ffffff' }}
            >
              {isNapActive ? '结束' : '起床'}
            </button>
          ) : isToday ? (
            <button
              type="button"
              onClick={() =>
                hasCompletedSleep
                  ? onOpenSleepModalTab('quick')
                  : onQuickStartSleep('main')
              }
              className="text-[10px] font-bold px-2.5 py-0.5 rounded-full active:scale-95 transition"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--t-sleep) 14%, transparent)',
                color: 'var(--t-sleep)',
              }}
            >
              {hasCompletedSleep ? '+小睡' : '入睡'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onOpenSleepModalTab('full')}
              className="text-[10px] font-bold px-2.5 py-0.5 rounded-full active:scale-95 transition"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--t-sleep) 14%, transparent)',
                color: 'var(--t-sleep)',
              }}
            >
              补记
            </button>
          )}
        </div>
      </div>
    );
  }

  // 2) 编辑部细线形态（简报视窗）
  const isEditorial = variant === 'editorial';
  const isCompact = variant === 'compact';
  const isBento = variant === 'bento';

  const containerCls = isEditorial
    ? 'py-2.5 flex items-center justify-between gap-2.5'
    : isBento
      ? 't-card px-3.5 py-2.5 flex items-center justify-between gap-2.5'
      : isCompact
        ? 't-card px-3 py-2 flex items-center justify-between gap-2'
        : 't-card px-3.5 py-2.5 flex items-center justify-between gap-2.5';

  const activeStyle: React.CSSProperties | undefined = hasActivePending
    ? isEditorial
      ? {
          borderTop: '1px solid color-mix(in srgb, var(--t-sleep) 45%, transparent)',
          borderBottom: '1px solid color-mix(in srgb, var(--t-sleep) 45%, transparent)',
        }
      : {
          backgroundColor: 'color-mix(in srgb, var(--t-sleep) 14%, var(--t-card-bg))',
          border: '1.5px solid color-mix(in srgb, var(--t-sleep) 45%, transparent)',
        }
    : isEditorial
      ? {
          borderTop: '1px solid var(--t-border)',
          borderBottom: '1px solid var(--t-border)',
        }
      : undefined;

  if (hasActivePending && pendingSleep) {
    const LeadIcon = isNapActive ? Coffee : Moon;
    const EndIcon = isNapActive ? Coffee : Sun;
    return (
      <section className={containerCls} style={activeStyle}>
        <button
          type="button"
          onClick={() => onOpenSleepModalTab('quick')}
          className="flex items-center gap-2.5 min-w-0 flex-1 text-left active:opacity-80 transition"
        >
          <span
            className={`${isCompact ? 'w-7 h-7 rounded-lg' : 'w-8 h-8 rounded-xl'} flex items-center justify-center shrink-0`}
            style={{ backgroundColor: 'var(--t-sleep)', color: '#ffffff' }}
          >
            <LeadIcon className="w-4 h-4" />
          </span>
          <div className="min-w-0 tabular-nums">
            <div className="text-xs font-extrabold leading-tight flex items-center gap-1.5">
              <span style={{ color: 'var(--t-sleep)' }}>
                {isNapActive ? '小睡中' : '睡眠中'}
              </span>
              <span className="text-[11px] font-bold opacity-80">
                {elapsedMin > 0 ? formatDurationMinutes(elapsedMin) : '0分'}
              </span>
            </div>
            <div className="text-[10px] opacity-65 mt-0.5 truncate">
              {pendingSleep.bedTime} 入睡
            </div>
          </div>
        </button>
        <button
          type="button"
          onClick={onQuickCompletePendingSleep}
          className="px-3 py-1.5 rounded-full text-[11px] font-bold inline-flex items-center gap-1 shrink-0 active:scale-95 transition"
          style={{ backgroundColor: 'var(--t-sleep)', color: '#ffffff' }}
        >
          <EndIcon className="w-3.5 h-3.5" />
          <span>{isNapActive ? '结束小睡' : '立即起床'}</span>
        </button>
      </section>
    );
  }

  if (hasCompletedSleep) {
    return (
      <section className={containerCls} style={activeStyle}>
        <button
          type="button"
          onClick={() => onOpenSleepModalTab('full')}
          className="flex items-center gap-2.5 min-w-0 flex-1 text-left active:opacity-80 transition"
        >
          <span
            className={`${isCompact ? 'w-7 h-7 rounded-lg' : 'w-8 h-8 rounded-xl'} flex items-center justify-center shrink-0`}
            style={{
              backgroundColor: 'color-mix(in srgb, var(--t-sleep) 15%, transparent)',
              color: 'var(--t-sleep)',
            }}
          >
            <Moon className="w-4 h-4" />
          </span>
          <div className="min-w-0 tabular-nums">
            <div className="flex items-baseline gap-1.5">
              <span className="text-xs font-bold">睡眠</span>
              <span className="text-sm font-black leading-none" style={{ color: 'var(--t-sleep)' }}>
                {dayMetric.sleepHours}h
              </span>
              {dayMetric.sleepQuality && (
                <span
                  className="text-[10px] font-bold px-1.5 py-0.5 rounded-full leading-none"
                  style={{
                    backgroundColor: 'color-mix(in srgb, var(--t-sleep) 14%, transparent)',
                    color: 'var(--t-sleep)',
                  }}
                >
                  {dayMetric.sleepQuality}
                </span>
              )}
            </div>
            <div className="text-[10px] opacity-60 mt-0.5 truncate">
              {dayMetric.sleepBedTime ?? '--'}→{dayMetric.sleepWakeTime ?? '--'}
              {napSummary.count > 0 ? ` · 小睡${napSummary.totalMin}分` : ''}
            </div>
          </div>
        </button>
        <div className="flex items-center gap-1.5 shrink-0">
          {isToday && (
            <button
              type="button"
              onClick={() => onOpenSleepModalTab('quick')}
              className="px-2.5 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-0.5 active:scale-95 transition"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--t-sleep) 14%, transparent)',
                color: 'var(--t-sleep)',
              }}
            >
              <Plus className="w-3 h-3" />
              <span>小睡</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => onOpenSleepModalTab('full')}
            className="px-2.5 py-1 rounded-full t-card-muted text-[11px] font-bold active:scale-95 transition"
          >
            调整
          </button>
        </div>
      </section>
    );
  }

  return (
    <section className={containerCls} style={activeStyle}>
      <button
        type="button"
        onClick={() => onOpenSleepModalTab('full')}
        className="flex items-center gap-2.5 min-w-0 flex-1 text-left active:opacity-80 transition"
      >
        <span
          className={`${isCompact ? 'w-7 h-7 rounded-lg' : 'w-8 h-8 rounded-xl'} flex items-center justify-center shrink-0`}
          style={{
            backgroundColor: 'color-mix(in srgb, var(--t-sleep) 14%, transparent)',
            color: 'var(--t-sleep)',
          }}
        >
          <Moon className="w-4 h-4" />
        </span>
        <div className="min-w-0 tabular-nums">
          <div className="text-xs font-bold leading-tight">睡眠</div>
          <div className="text-[10px] opacity-60 mt-0.5 truncate">
            {napSummary.count > 0
              ? `小睡${napSummary.totalMin}分`
              : `${targets.sleepMinH}–${targets.sleepMaxH}h`}
          </div>
        </div>
      </button>
      <div className="flex items-center gap-1.5 shrink-0">
        {isToday ? (
          <>
            <button
              type="button"
              onClick={() => onOpenSleepModalTab('quick')}
              className="px-2.5 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1 active:scale-95 transition"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--t-sleep) 14%, transparent)',
                color: 'var(--t-sleep)',
              }}
            >
              <Coffee className="w-3 h-3" />
              <span>小睡</span>
            </button>
            <button
              type="button"
              onClick={() => onQuickStartSleep('main')}
              className="px-3 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1 active:scale-95 transition"
              style={{ backgroundColor: 'var(--t-sleep)', color: '#ffffff' }}
            >
              <Moon className="w-3 h-3" />
              <span>立即入睡</span>
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => onOpenSleepModalTab('full')}
            className="px-3 py-1 rounded-full text-[11px] font-bold active:scale-95 transition"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--t-sleep) 15%, transparent)',
              color: 'var(--t-sleep)',
            }}
          >
            补记
          </button>
        )}
      </div>
    </section>
  );
};
