import React from 'react';
import { Clock, Plus, ShieldCheck } from 'lucide-react';
import type { CountryCode, FoodLogEntry, MealType } from '../types/health';
import { getCountryStandard, type CountryClockInfo } from '../data/countries';
import type { MealCarbSlotStatus } from '../utils/nutrition';

interface MealClockBannerProps {
  countryCode: CountryCode;
  clock: CountryClockInfo;
  selectedDate: string;
  dayFoods: FoodLogEntry[];
  currentSlotCarb: MealCarbSlotStatus;
  onQuickLogMeal: (mealType: MealType) => void;
}

export const MealClockBanner: React.FC<MealClockBannerProps> = ({
  countryCode,
  clock,
  selectedDate,
  dayFoods,
  currentSlotCarb,
  onQuickLogMeal,
}) => {
  const std = getCountryStandard(countryCode);
  const isToday = selectedDate === clock.dateStr;
  const logged = new Set(dayFoods.map((f) => f.mealType));

  const coreMeals = std.meals.filter((w) => w.meal !== 'late_night');
  const missed = isToday
    ? clock.passedCoreMeals.filter((w) => !logged.has(w.meal))
    : coreMeals.filter((w) => !logged.has(w.meal));

  const active = isToday ? clock.activeMealWindow : null;
  const activeLogged = active ? logged.has(active.meal) : false;

  return (
    <div className="flex items-center justify-between gap-2 flex-wrap">
      <div className="flex items-center gap-1.5">
        <span
          className="inline-flex items-center gap-1 text-[11px] font-bold tabular-nums px-2.5 py-0.5 rounded-full t-card-muted"
          style={{ color: 'var(--t-text-secondary)' }}
        >
          <span>{std.name}</span>
          <Clock className="w-3 h-3 opacity-60" />
          <span>{clock.timeStr}</span>
        </span>

        {active && !activeLogged && (
          <button
            onClick={() => onQuickLogMeal(active.meal)}
            className="inline-flex items-center gap-0.5 text-[11px] font-bold px-2.5 py-0.5 rounded-full t-btn-accent active:scale-95 transition"
          >
            {active.label} <Plus className="w-3 h-3" />
          </button>
        )}

        {active && activeLogged && (
          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full t-pill-soft">
            {active.label}已记录
          </span>
        )}

        <span
          className="inline-flex items-center gap-1 text-[10px] font-bold tabular-nums px-2 py-0.5 rounded-full"
          style={{
            backgroundColor: currentSlotCarb.isOver
              ? 'rgba(201, 68, 58, 0.14)'
              : 'var(--t-accent-soft)',
            color: currentSlotCarb.isOver ? 'var(--t-danger)' : 'var(--t-accent-soft-text)',
          }}
        >
          <ShieldCheck className="w-3 h-3" />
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
