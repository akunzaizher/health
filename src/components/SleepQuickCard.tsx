import React from 'react';
import { Coffee, Moon, Plus, Sun } from 'lucide-react';
import type { DailyBodyMetric, PendingSleepSession } from '../types/health';
import type { SleepPanelTab } from './SleepModal';
import { round1 } from '../utils/nutrition';
import {
  SPORADIC_NAP_MAX_MIN,
  calcSleepMinutesAcrossDates,
  isPendingSleepActiveForDate,
  summarizeDayNaps,
} from '../utils/sleepTracking';

interface SleepQuickCardProps {
  isToday: boolean;
  selectedDate: string;
  clockDateStr: string;
  clockTimeStr: string;
  dayMetric: DailyBodyMetric;
  pendingSleep?: PendingSleepSession | null;
  sleepRangeH: [number, number];
  onQuickStartSleep: (kind: 'main' | 'nap') => void;
  onQuickCompletePendingSleep: () => void;
  onOpenSleepModal: (initialTab?: SleepPanelTab) => void;
}

function formatDurationMinutes(mins: number): string {
  const m = Math.max(0, Math.round(mins));
  if (m < 60) return `${m}分`;
  return `${round1(m / 60)}h`;
}

export const SleepQuickCard: React.FC<SleepQuickCardProps> = React.memo(
  ({
    isToday,
    selectedDate,
    clockDateStr,
    clockTimeStr,
    dayMetric,
    pendingSleep,
    sleepRangeH,
    onQuickStartSleep,
    onQuickCompletePendingSleep,
    onOpenSleepModal,
  }) => {
    const hasActivePending =
      isToday && Boolean(pendingSleep) && isPendingSleepActiveForDate(pendingSleep, selectedDate);
    const hasCompletedSleep = (dayMetric.sleepHours ?? 0) > 0;
    const napSummary = summarizeDayNaps(dayMetric.napLogs);

    if (hasActivePending && pendingSleep) {
      const elapsedMin = Math.max(
        0,
        calcSleepMinutesAcrossDates(
          pendingSleep.bedDate,
          pendingSleep.bedTime,
          clockDateStr,
          clockTimeStr
        )
      );
      const isNapActive =
        pendingSleep.kind === 'nap' && elapsedMin <= SPORADIC_NAP_MAX_MIN;
      const Icon = isNapActive ? Coffee : Moon;
      const EndIcon = isNapActive ? Coffee : Sun;

      return (
        <section
          className="t-card px-3.5 py-2.5 flex items-center justify-between gap-2.5"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--t-sleep) 14%, var(--t-card-bg))',
            border: '1.5px solid color-mix(in srgb, var(--t-sleep) 45%, transparent)',
          }}
        >
          <button
            type="button"
            onClick={() => onOpenSleepModal('quick')}
            className="flex items-center gap-2.5 min-w-0 flex-1 text-left active:opacity-80 transition"
          >
            <span
              className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
              style={{
                backgroundColor: 'var(--t-sleep)',
                color: '#ffffff',
              }}
            >
              <Icon className="w-4 h-4" />
            </span>
            <div className="min-w-0 tabular-nums">
              <div className="text-xs font-extrabold leading-tight flex items-center gap-1.5">
                <span style={{ color: 'var(--t-sleep)' }}>
                  {isNapActive ? '小睡中' : '睡眠中'}
                </span>
                <span className="text-[11px] font-bold opacity-80">
                  {pendingSleep.bedTime} 入睡
                </span>
              </div>
              <div className="text-[11px] opacity-75 mt-0.5 truncate">
                已睡 {elapsedMin > 0 ? formatDurationMinutes(elapsedMin) : '0分'}
              </div>
            </div>
          </button>

          <button
            type="button"
            onClick={onQuickCompletePendingSleep}
            className="px-3 py-1.5 rounded-full text-xs font-bold inline-flex items-center gap-1 shrink-0 active:scale-95 transition"
            style={{
              backgroundColor: 'var(--t-sleep)',
              color: '#ffffff',
            }}
          >
            <EndIcon className="w-3.5 h-3.5" />
            <span>{isNapActive ? '结束小睡' : '立即起床'}</span>
          </button>
        </section>
      );
    }

    if (hasCompletedSleep) {
      return (
        <section className="t-card px-3.5 py-2.5 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => onOpenSleepModal('full')}
            className="flex items-center gap-2.5 min-w-0 flex-1 text-left active:opacity-80 transition"
          >
            <span
              className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--t-sleep) 16%, transparent)',
                color: 'var(--t-sleep)',
              }}
            >
              <Moon className="w-4 h-4" />
            </span>
            <div className="min-w-0 tabular-nums">
              <div className="flex items-baseline gap-1.5 flex-wrap">
                <span className="text-xs font-bold">睡眠</span>
                <span
                  className="text-sm font-black leading-none"
                  style={{ color: 'var(--t-sleep)' }}
                >
                  {dayMetric.sleepHours}h
                </span>
                {dayMetric.sleepQuality && (
                  <span
                    className="text-[10px] font-bold px-1.5 py-0.5 rounded-full leading-none"
                    style={{
                      backgroundColor: 'color-mix(in srgb, var(--t-sleep) 15%, transparent)',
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
                onClick={() => onOpenSleepModal('quick')}
                className="px-2.5 py-1.5 rounded-full text-[11px] font-bold inline-flex items-center gap-0.5 active:scale-95 transition"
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
              onClick={() => onOpenSleepModal('full')}
              className="px-2.5 py-1.5 rounded-full t-card-muted text-[11px] font-bold active:scale-95 transition"
            >
              调整
            </button>
          </div>
        </section>
      );
    }

    return (
      <section className="t-card px-3.5 py-2.5 flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => onOpenSleepModal('full')}
          className="flex items-center gap-2.5 min-w-0 flex-1 text-left active:opacity-80 transition"
        >
          <span
            className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0"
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
                : `${sleepRangeH[0]}-${sleepRangeH[1]}h`}
            </div>
          </div>
        </button>

        <div className="flex items-center gap-1.5 shrink-0">
          {isToday ? (
            <>
              <button
                type="button"
                onClick={() => onOpenSleepModal('quick')}
                className="px-2.5 py-1.5 rounded-full text-[11px] font-bold inline-flex items-center gap-1 active:scale-95 transition"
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
                className="px-3 py-1.5 rounded-full text-xs font-bold inline-flex items-center gap-1 active:scale-95 transition"
                style={{
                  backgroundColor: 'var(--t-sleep)',
                  color: '#ffffff',
                }}
              >
                <Moon className="w-3.5 h-3.5" />
                <span>立即入睡</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => onOpenSleepModal('full')}
              className="px-3 py-1.5 rounded-full text-[11px] font-bold active:scale-95 transition"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--t-sleep) 16%, transparent)',
                color: 'var(--t-sleep)',
              }}
            >
              补记
            </button>
          )}
        </div>
      </section>
    );
  }
);

SleepQuickCard.displayName = 'SleepQuickCard';
