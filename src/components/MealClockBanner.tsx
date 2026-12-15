import React from 'react';
import { Clock, Coffee, Moon, Plus, Shield, Sun } from 'lucide-react';
import type {
  CountryCode,
  DailyBodyMetric,
  FoodLogEntry,
  MealType,
  PendingSleepSession,
} from '../types/health';
import {
  getCountryStandard,
  isBreakfastBrunchCoveringLunch,
  parseTimeStrToMinutes,
  resolveSmartMealClassification,
  type CountryClockInfo,
  type EffectiveSleepSchedule,
} from '../data/countries';
import type { MealCarbSlotStatus } from '../utils/nutrition';
import { resolveTopSleepPillState } from '../utils/sleepTracking';

interface MealClockBannerProps {
  countryCode: CountryCode;
  clock: CountryClockInfo;
  selectedDate: string;
  dayFoods: FoodLogEntry[];
  dayMetric: DailyBodyMetric;
  pendingSleep?: PendingSleepSession | null;
  sleepSchedule?: EffectiveSleepSchedule;
  currentSlotCarb: MealCarbSlotStatus;
  onQuickLogMeal: (mealType: MealType) => void;
  onQuickStartSleep: (kind: 'main' | 'nap') => void;
  onQuickCompletePendingSleep: () => void;
  onOpenSleepModal: () => void;
}

export const MealClockBanner: React.FC<MealClockBannerProps> = ({
  countryCode,
  clock,
  selectedDate,
  dayFoods,
  dayMetric,
  pendingSleep,
  sleepSchedule,
  currentSlotCarb,
  onQuickLogMeal,
  onQuickStartSleep,
  onQuickCompletePendingSleep,
  onOpenSleepModal,
}) => {
  const std = getCountryStandard(countryCode);
  const isToday = selectedDate === clock.dateStr;
  const logged = new Set(dayFoods.map((f) => f.mealType));

  const coreMeals = std.meals.filter((w) => w.meal !== 'late_night');
  const wakeMin = parseTimeStrToMinutes(sleepSchedule?.wakeTimeStr);
  const brunchCoveredLunch = isBreakfastBrunchCoveringLunch(countryCode, dayFoods);

  const missed = (isToday ? clock.passedCoreMeals : coreMeals).filter((w) => {
    if (logged.has(w.meal)) return false;
    // 晚起用户起床前或醒后 3 小时首餐窗内，不提前误报「补记早餐」
    if (
      isToday &&
      w.meal === 'breakfast' &&
      wakeMin !== null &&
      clock.minutesOfDay <= wakeMin + 180
    ) {
      return false;
    }
    // 已记录早午餐（如 11:30 早餐）覆盖午间窗口，不重复提醒「补记午餐」
    if (w.meal === 'lunch' && brunchCoveredLunch) {
      return false;
    }
    return true;
  });

  const smartNow = isToday
    ? resolveSmartMealClassification({
        countryCode,
        minutesOfDay: clock.minutesOfDay,
        dayFoods,
        wakeTimeStr: sleepSchedule?.wakeTimeStr,
        bedTimeStr: sleepSchedule?.bedTimeStr,
      })
    : null;

  const activeMeal: MealType | null = isToday
    ? smartNow?.mealType ?? clock.activeMealWindow?.meal ?? null
    : null;
  const activeLabel = smartNow
    ? smartNow.subLabel && smartNow.mealType === 'breakfast'
      ? smartNow.subLabel
      : smartNow.subLabel && smartNow.mealType === 'snack'
        ? smartNow.subLabel
        : smartNow.label
    : clock.activeMealWindow?.label ?? '';
  const activeLogged =
    activeMeal !== null && activeMeal !== 'snack' ? logged.has(activeMeal) : false;

  const sleepPill = resolveTopSleepPillState({
    isToday,
    selectedDate,
    clockDateStr: clock.dateStr,
    clockTimeStr: clock.timeStr,
    minutesOfDay: clock.minutesOfDay,
    dayMetric,
    pendingSleep,
  });

  const handleSleepPillClick = () => {
    if (sleepPill.action === 'complete_pending') {
      onQuickCompletePendingSleep();
      return;
    }
    if (sleepPill.action === 'start_main') {
      onQuickStartSleep('main');
      return;
    }
    onOpenSleepModal();
  };

  const SleepPillIcon =
    sleepPill.tone === 'active'
      ? sleepPill.isNapActive
        ? Coffee
        : Sun
      : Moon;

  return (
    <div className="flex items-center justify-between gap-1.5 flex-wrap">
      <div className="flex items-center gap-1.5 flex-wrap">
        <span
          className="inline-flex items-center gap-1 text-[11px] font-bold tabular-nums px-2.5 py-0.5 rounded-full t-card-muted"
          style={{ color: 'var(--t-text-secondary)' }}
        >
          <span>{std.name}</span>
          <Clock className="w-3 h-3 opacity-60" />
          <span>{clock.timeStr}</span>
        </span>

        {activeMeal && !activeLogged && (
          <button
            type="button"
            onClick={() => onQuickLogMeal(activeMeal)}
            className="inline-flex items-center gap-0.5 text-[11px] font-bold px-2.5 py-0.5 rounded-full t-btn-accent active:scale-95 transition"
          >
            {activeLabel} <Plus className="w-3 h-3" />
          </button>
        )}

        {activeMeal && activeLogged && (
          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full t-pill-soft">
            {activeLabel}已记录
          </span>
        )}

        <button
          type="button"
          onClick={handleSleepPillClick}
          className="inline-flex items-center gap-1 text-[11px] font-bold tabular-nums px-2.5 py-0.5 rounded-full active:scale-95 transition"
          style={
            sleepPill.tone === 'active'
              ? {
                  backgroundColor: 'var(--t-sleep)',
                  color: '#ffffff',
                }
              : sleepPill.tone === 'bedtime'
                ? {
                    backgroundColor: 'color-mix(in srgb, var(--t-sleep) 22%, transparent)',
                    color: 'var(--t-sleep)',
                    boxShadow: 'inset 0 0 0 1px color-mix(in srgb, var(--t-sleep) 42%, transparent)',
                  }
                : {
                    backgroundColor: 'color-mix(in srgb, var(--t-sleep) 13%, transparent)',
                    color: 'var(--t-sleep)',
                  }
          }
        >
          <SleepPillIcon className="w-3 h-3 shrink-0" />
          <span>{sleepPill.label}</span>
        </button>

        <span
          className="inline-flex items-center gap-1 text-[10px] font-bold tabular-nums px-2 py-0.5 rounded-full"
          style={{
            backgroundColor: currentSlotCarb.isOver
              ? 'var(--t-danger-soft)'
              : 'var(--t-accent-soft)',
            color: currentSlotCarb.isOver ? 'var(--t-danger)' : 'var(--t-accent-soft-text)',
          }}
        >
          <Shield className="w-3 h-3" />
          {currentSlotCarb.isOver
            ? `${currentSlotCarb.label}碳水已超上限`
            : `${currentSlotCarb.label}剩余碳水 ${currentSlotCarb.remainingSafeG}g`}
        </span>
      </div>

      {missed.length > 0 && (
        <div className="flex items-center gap-1">
          {missed.map((w) => (
            <button
              key={w.meal}
              onClick={() => onQuickLogMeal(w.meal)}
              className="text-[10px] font-bold px-2 py-0.5 rounded-full t-pill-soft active:scale-95 transition"
            >
              补记{w.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
