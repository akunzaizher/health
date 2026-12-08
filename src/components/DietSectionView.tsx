import React from 'react';
import { BookmarkPlus, Camera, Moon, Pencil, Plus, Search, Trash2 } from 'lucide-react';
import type { DailyTargets, FoodLogEntry, MealTemplate, MealType } from '../types/health';
import {
  summarizeFoodLogs,
  type MealCarbSlotStatus,
  type MonthlyLateNightAdvice,
} from '../utils/nutrition';

interface DietSectionViewProps {
  dayFoods: FoodLogEntry[];
  targets: DailyTargets;
  mealCarbStatuses: Record<MealType, MealCarbSlotStatus>;
  lateNightAdvice: MonthlyLateNightAdvice;
  onEditFood: (entry: FoodLogEntry) => void;
  onDeleteFood: (id: string) => void;
  onOpenDietModal: (tab?: 'scan' | 'search', mealType?: MealType) => void;
  onOpenFoodLibrary: () => void;
  onSaveMealAsTemplate: (tpl: MealTemplate) => void;
}

const MEAL_LABELS: Record<MealType, string> = {
  breakfast: '早餐',
  lunch: '午餐',
  dinner: '晚餐',
  late_night: '宵夜',
  snack: '零食',
};

export const DietSectionView: React.FC<DietSectionViewProps> = ({
  dayFoods,
  targets,
  mealCarbStatuses,
  lateNightAdvice,
  onEditFood,
  onDeleteFood,
  onOpenDietModal,
  onOpenFoodLibrary,
  onSaveMealAsTemplate,
}) => {
  const sum = summarizeFoodLogs(dayFoods);

  const handleSaveTemplate = (mt: MealType, items: FoodLogEntry[]) => {
    const title = window.prompt('套餐名称', `我的${MEAL_LABELS[mt]}`);
    if (!title?.trim()) return;
    onSaveMealAsTemplate({
      id: `tpl-${Date.now()}`,
      name: title.trim(),
      defaultMealType: mt,
      items: items.map((x) => ({
        name: x.name,
        brand: x.brand,
        grams: x.grams,
        per100g: x.per100g,
      })),
    });
  };

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2.5">
        <button
          onClick={() => onOpenDietModal('scan')}
          className="t-btn-accent rounded-2xl py-3 flex items-center justify-center gap-1.5 text-xs font-bold active:scale-95 transition"
        >
          <Camera className="w-4 h-4" /> 拍照识食
        </button>
        <button
          onClick={onOpenFoodLibrary}
          className="t-card py-3 flex items-center justify-center gap-1.5 text-xs font-bold active:scale-95 transition"
        >
          <Search className="w-4 h-4" style={{ color: 'var(--t-protein)' }} /> 搜食品库
        </button>
      </div>

      {/* 营养摘要 + 月度宵夜建议 */}
      <div className="t-card px-4 py-3 space-y-2 text-xs tabular-nums">
        <div className="flex items-center justify-between">
          <span className="font-extrabold">{sum.calories} / {targets.calories} kcal</span>
          <div className="flex gap-2.5 text-[11px]">
            <span style={{ color: 'var(--t-protein)' }}>蛋白 {sum.protein}</span>
            <span style={{ color: 'var(--t-carbs)' }}>碳水 {sum.carbs}</span>
            <span style={{ color: 'var(--t-fat)' }}>脂肪 {sum.fat}</span>
          </div>
        </div>
        <div
          className="pt-2 flex items-center justify-between text-[11px]"
          style={{ borderTop: '1px solid var(--t-border)' }}
        >
          <span className="flex items-center gap-1 opacity-70">
            <Moon className="w-3 h-3" style={{ color: 'var(--t-sleep)' }} />
            本月宵夜 {lateNightAdvice.usedNights} / {lateNightAdvice.recommendedMaxNights} 次
          </span>
          <span
            className="font-semibold"
            style={{ color: lateNightAdvice.isOver ? 'var(--t-danger)' : 'var(--t-text-muted)' }}
          >
            建议单次 ≤ {lateNightAdvice.maxKcalPerNight} kcal
          </span>
        </div>
      </div>

      {/* 四餐次列表（早/午/晚/宵夜，零食内联标注） */}
      <div className="t-card p-4 space-y-3">
        {(['breakfast', 'lunch', 'dinner', 'late_night'] as MealType[]).map((mt) => {
          const items = dayFoods.filter((f) => f.mealType === mt);
          const kcal = items.reduce((s, x) => s + x.calories, 0);
          const slotCarb = mealCarbStatuses[mt];
          return (
            <div
              key={mt}
              className="pt-2.5 first:pt-0 first:border-t-0"
              style={{ borderTop: '1px solid var(--t-border)' }}
            >
              <div className="flex items-center justify-between mb-1.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-bold">{MEAL_LABELS[mt]}</span>
                  <span className="text-xs tabular-nums opacity-55">{kcal} kcal</span>
                  <span
                    className="text-[10px] font-bold tabular-nums px-1.5 py-0.5 rounded-full"
                    style={{
                      backgroundColor: slotCarb.isOver
                        ? 'rgba(201,68,58,0.14)'
                        : 'var(--t-card-muted)',
                      color: slotCarb.isOver ? 'var(--t-danger)' : 'var(--t-carbs)',
                    }}
                  >
                    碳水 {slotCarb.usedG}/{slotCarb.maxSafeG}g
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  {items.length > 0 && (
                    <button
                      onClick={() => handleSaveTemplate(mt, items)}
                      className="p-1 rounded-lg t-card-muted opacity-70 hover:opacity-100"
                      title="存为套餐"
                    >
                      <BookmarkPlus className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <button
                    onClick={() => onOpenDietModal('search', mt)}
                    className="p-1 rounded-lg t-card-muted"
                    aria-label={MEAL_LABELS[mt]}
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {items.length > 0 && (
                <div className="space-y-1.5">
                  {items.map((item) => {
                    const markedSnack = Boolean(
                      item.isSnack || item.mealType === 'snack' || item.source === 'snack_photo'
                    );
                    return (
                      <div
                        key={item.id}
                        className="flex items-center justify-between t-card-muted px-3 py-2"
                      >
                        <button
                          onClick={() => onEditFood(item)}
                          className="min-w-0 pr-2 text-left flex-1 active:opacity-75 transition"
                        >
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-xs font-semibold truncate">{item.name}</span>
                            {markedSnack && (
                              <span
                                className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full shrink-0"
                                style={{
                                  backgroundColor:
                                    'color-mix(in srgb, var(--t-carbs) 16%, transparent)',
                                  color: 'var(--t-carbs)',
                                }}
                              >
                                零食
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] tabular-nums opacity-60">
                            {item.time} · {item.grams}g · 蛋白{item.protein} 碳水{item.carbs} 脂肪{item.fat}
                          </div>
                        </button>
                        <div className="flex items-center gap-2 shrink-0 tabular-nums">
                          <span className="text-xs font-bold">{item.calories}</span>
                          <button
                            onClick={() => onEditFood(item)}
                            className="p-0.5 opacity-50 hover:opacity-100"
                            aria-label="修改食物"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => onDeleteFood(item.id)}
                            className="p-0.5 opacity-45 hover:opacity-100"
                            style={{ color: 'var(--t-danger)' }}
                            aria-label="删除食物"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}

        {/* 兼容历史旧版单独记录的零食条目（只读展示可修改迁移，不再提供独立新增入口） */}
        {(() => {
          const legacySnacks = dayFoods.filter((f) => f.mealType === 'snack');
          if (legacySnacks.length === 0) return null;
          const legacyKcal = legacySnacks.reduce((s, x) => s + x.calories, 0);
          return (
            <div className="pt-2.5" style={{ borderTop: '1px solid var(--t-border)' }}>
              <div className="flex items-center gap-2 mb-1.5">
                <span className="text-xs font-bold">零食</span>
                <span className="text-xs tabular-nums opacity-55">{legacyKcal} kcal</span>
              </div>
              <div className="space-y-1.5">
                {legacySnacks.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between t-card-muted px-3 py-2"
                  >
                    <button
                      onClick={() => onEditFood(item)}
                      className="min-w-0 pr-2 text-left flex-1 active:opacity-75 transition"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span className="text-xs font-semibold truncate">{item.name}</span>
                        <span
                          className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full shrink-0"
                          style={{
                            backgroundColor: 'color-mix(in srgb, var(--t-carbs) 16%, transparent)',
                            color: 'var(--t-carbs)',
                          }}
                        >
                          零食
                        </span>
                      </div>
                      <div className="text-[10px] tabular-nums opacity-60">
                        {item.time} · {item.grams}g · 蛋白{item.protein} 碳水{item.carbs} 脂肪{item.fat}
                      </div>
                    </button>
                    <div className="flex items-center gap-2 shrink-0 tabular-nums">
                      <span className="text-xs font-bold">{item.calories}</span>
                      <button
                        onClick={() => onEditFood(item)}
                        className="p-0.5 opacity-50 hover:opacity-100"
                        aria-label="修改食物"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={() => onDeleteFood(item.id)}
                        className="p-0.5 opacity-45 hover:opacity-100"
                        style={{ color: 'var(--t-danger)' }}
                        aria-label="删除食物"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          );
        })()}
      </div>
    </div>
  );
};
