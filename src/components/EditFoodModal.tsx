import React, { useMemo, useState } from 'react';
import { AlertTriangle, ChevronDown, Clock, Trash2 } from 'lucide-react';
import type { FoodLogEntry, MealType, NutritionPer100g } from '../types/health';
import {
  calculateRecommendedServing,
  kcalToKj,
  round1,
  scaleNutrition,
  type MealCarbSlotStatus,
} from '../utils/nutrition';
import { formatServingRecommendationView } from '../utils/servingCopy';
import { TimePickerModal } from './TimePickerModal';
import { MetricInputModal, type MetricFieldConfig } from './MetricInputModal';
import { AppImeKeyboard } from './AppImeKeyboard';
import { GestureSheet } from './GestureSheet';
import { ElasticScrollView } from './ElasticScrollView';
import { SegmentedControl } from './SegmentedControl';
import { useModalBackLayer } from '../utils/modalBackStack';

interface EditFoodModalProps {
  entry: FoodLogEntry;
  remainingBudget: { calories: number; protein: number; carbs: number; fat: number };
  mealCarbStatuses: Record<MealType, MealCarbSlotStatus>;
  onClose: () => void;
  onSave: (updated: FoodLogEntry) => void;
  onDelete: (id: string) => void;
}

const MEAL_OPTIONS: Array<{ value: MealType; label: string }> = [
  { value: 'breakfast', label: '早餐' },
  { value: 'lunch', label: '午餐' },
  { value: 'dinner', label: '晚餐' },
  { value: 'snack', label: '加餐' },
  { value: 'late_night', label: '宵夜' },
];

export const EditFoodModal: React.FC<EditFoodModalProps> = ({
  entry,
  remainingBudget,
  mealCarbStatuses,
  onClose,
  onSave,
  onDelete,
}) => {
  const [mealType, setMealType] = useState<MealType>(entry.mealType);
  const [isSnack, setIsSnack] = useState<boolean>(
    Boolean(entry.isSnack || entry.mealType === 'snack' || entry.source === 'snack_photo')
  );
  const [name, setName] = useState(entry.name);
  const [time, setTime] = useState(entry.time);
  const [grams, setGrams] = useState(String(entry.grams));
  const [per100g, setPer100g] = useState<NutritionPer100g>({ ...entry.per100g });
  const [showNutrients, setShowNutrients] = useState(false);
  const [timePickerOpen, setTimePickerOpen] = useState(false);
  const [nameImeOpen, setNameImeOpen] = useState(false);
  const [activeMetric, setActiveMetric] = useState<'grams' | 'kcal' | 'protein' | 'carbs' | 'fat' | null>(null);

  const slotStatus = mealCarbStatuses[mealType];
  // 若仍在原餐次编辑，把当前条目自身占用的碳水先加回本时段余额
  const slotUsedWithoutSelf = round1(
    Math.max(0, slotStatus.usedG - (mealType === entry.mealType ? entry.carbs : 0))
  );
  const slotRemainingSafeG = round1(Math.max(0, slotStatus.maxSafeG - slotUsedWithoutSelf));

  const rec = useMemo(
    () =>
      calculateRecommendedServing(
        per100g,
        remainingBudget,
        isSnack,
        undefined,
        slotRemainingSafeG
      ),
    [per100g, remainingBudget, isSnack, slotRemainingSafeG]
  );

  const gramsNum = Math.max(0, Number(grams) || 0);
  const scaled = useMemo(() => scaleNutrition(per100g, gramsNum), [per100g, gramsNum]);
  const projectedSlotCarb = round1(slotUsedWithoutSelf + scaled.carbs);

  const quickGrams = useMemo(
    () =>
      [entry.grams, rec.recommendedGrams, 50, 100, 150, 200]
        .filter((v) => v > 0)
        .filter((v, i, arr) => arr.indexOf(v) === i)
        .slice(0, 6),
    [entry.grams, rec.recommendedGrams]
  );

  const handleSave = () => {
    const cleanG = Math.max(1, Math.round(gramsNum));
    const finalScaled = scaleNutrition(per100g, cleanG);
    onSave({
      ...entry,
      mealType,
      isSnack: isSnack || undefined,
      time: time || entry.time,
      name: name.trim() || entry.name,
      grams: cleanG,
      per100g: {
        ...per100g,
        kj: kcalToKj(per100g.kcal),
      },
      calories: finalScaled.calories,
      protein: finalScaled.protein,
      carbs: finalScaled.carbs,
      fat: finalScaled.fat,
      sodiumMg: finalScaled.sodiumMg,
    });
    onClose();
  };

  const initialMealType: MealType = entry.mealType;
  const initialIsSnack = Boolean(
    entry.isSnack || entry.mealType === 'snack' || entry.source === 'snack_photo'
  );
  const hasUnsavedChanges =
    mealType !== initialMealType ||
    isSnack !== initialIsSnack ||
    name.trim() !== entry.name.trim() ||
    time !== entry.time ||
    Math.round(gramsNum) !== Math.round(entry.grams) ||
    per100g.kcal !== entry.per100g.kcal ||
    per100g.protein !== entry.per100g.protein ||
    per100g.carbs !== entry.per100g.carbs ||
    per100g.fat !== entry.per100g.fat;

  useModalBackLayer(nameImeOpen, () => setNameImeOpen(false), 'edit-food-ime');

  return (
    <>
      <GestureSheet
        isOpen={true}
        onClose={onClose}
        pullToDismiss="drawer"
        closeOnBackdrop
        hasUnsavedChanges={hasUnsavedChanges}
        backLayerKey="edit-food-modal"
        sheetClassName={`w-full max-w-lg ${
          nameImeOpen ? 'max-h-[92dvh] sm:max-h-[90vh]' : 'max-h-[78dvh] sm:max-h-[80vh]'
        } transition-[max-height] duration-200 rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden t-modal-glass`}
      >
        <div
          data-sheet-drag-zone="true"
          className="t-sheet-header flex items-center justify-between"
        >
          <div className="flex items-center gap-2">
            <span className="text-sm font-extrabold">修改食物记录</span>
            <button
              type="button"
              onClick={() => setIsSnack((v) => !v)}
              className="text-[10px] font-bold px-2 py-0.5 rounded-full transition active:scale-95"
              style={
                isSnack
                  ? {
                      backgroundColor: 'color-mix(in srgb, var(--t-carbs) 18%, transparent)',
                      color: 'var(--t-carbs)',
                      border: '1px solid color-mix(in srgb, var(--t-carbs) 34%, transparent)',
                    }
                  : {
                      backgroundColor: 'var(--t-card-muted)',
                      color: 'var(--t-text-secondary)',
                    }
              }
            >
              {isSnack ? '已标零食' : '标为零食'}
            </button>
          </div>
        </div>

        <ElasticScrollView as="div" className="flex-1 min-h-0" innerClassName="p-4 space-y-3">
          {/* 实时热量与三大营养素主览卡 */}
          <div className="t-sheet-hero p-3.5 space-y-2 tabular-nums">
            <div className="flex items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-1">
                <span className="text-3xl font-black leading-none">{scaled.calories}</span>
                <span className="text-xs font-bold opacity-55">kcal</span>
              </div>
              <span className="text-xs font-bold opacity-65">{gramsNum} g</span>
            </div>
            <div className="grid grid-cols-3 gap-2 pt-2 text-[11px]" style={{ borderTop: '1px solid var(--t-border)' }}>
              <div><span className="opacity-55">蛋白 </span><b style={{ color: 'var(--t-protein)' }}>{scaled.protein}g</b></div>
              <div className="text-center"><span className="opacity-55">碳水 </span><b style={{ color: 'var(--t-carbs)' }}>{scaled.carbs}g</b></div>
              <div className="text-right"><span className="opacity-55">脂肪 </span><b style={{ color: 'var(--t-fat)' }}>{scaled.fat}g</b></div>
            </div>
          </div>

          <SegmentedControl<MealType>
            options={MEAL_OPTIONS}
            value={mealType}
            onChange={setMealType}
            surface="muted"
            fullWidth
            radiusClass="rounded-xl"
            thumbRadiusClass="rounded-lg"
            className="p-0.5 gap-1"
            itemClassName="py-1.5 text-xs font-bold"
            inactiveClassName="opacity-65 hover:opacity-100"
            ariaLabel="餐次选择"
          />

          <div className="grid grid-cols-12 gap-2">
            <div className="col-span-7">
              <span className="text-[11px] opacity-60 block mb-1">食物名称</span>
              <button
                type="button"
                onClick={() => setNameImeOpen(true)}
                className="w-full t-input rounded-xl px-3 py-2 text-xs font-bold text-left truncate flex items-center"
                style={
                  nameImeOpen
                    ? {
                        borderColor: 'var(--t-accent)',
                        boxShadow:
                          '0 0 0 2px color-mix(in srgb, var(--t-accent) 20%, transparent)',
                      }
                    : undefined
                }
              >
                <span className="truncate">{name || '点击输入名称'}</span>
                {nameImeOpen && (
                  <span
                    className="inline-block w-[1.5px] h-3.5 ml-0.5 animate-pulse shrink-0"
                    style={{ background: 'var(--t-accent)' }}
                  />
                )}
              </button>
            </div>
            <div className="col-span-5">
              <span className="text-[11px] opacity-60 flex items-center gap-1 mb-1">
                <Clock className="w-3 h-3" /> 食用时间
              </span>
              <button
                type="button"
                onClick={() => setTimePickerOpen(true)}
                className="w-full t-input rounded-xl px-2.5 py-2 text-xs font-bold tabular-nums flex items-center justify-between"
              >
                <span>{time}</span>
                <ChevronDown className="w-3.5 h-3.5 opacity-55" />
              </button>
            </div>
          </div>

          {/* 本餐建议食用量（结合本时段稳糖碳水） */}
          {(() => {
            const recView = formatServingRecommendationView({
              rec,
              per100g: entry.per100g,
              baseGrams: entry.grams,
              baseRole: 'edit',
            });
            return (
              <div className="t-pill-soft rounded-2xl px-3.5 py-2.5 flex items-center justify-between gap-2">
                <div className="min-w-0 tabular-nums">
                  <div className="text-xs font-bold">{recView.headline}</div>
                  <div className="text-[10px] opacity-80 mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5">
                    {recView.details.map((d, idx) => (
                      <span
                        key={idx}
                        className={d.emphasize ? 'font-bold' : undefined}
                        style={
                          d.emphasize && recView.limitingFactor !== 'dietary'
                            ? { color: 'var(--t-danger)' }
                            : undefined
                        }
                      >
                        {d.text}
                      </span>
                    ))}
                  </div>
                </div>
                {rec.recommendedGrams > 0 && (
                  <button
                    onClick={() => setGrams(String(rec.recommendedGrams))}
                    className="px-2.5 py-1 rounded-xl t-btn-accent text-[11px] font-bold shrink-0"
                  >
                    采用
                  </button>
                )}
              </div>
            );
          })()}

          <div className="t-sheet-section p-3 space-y-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold">食用量</span>
              <button
                type="button"
                onClick={() => setActiveMetric('grams')}
                className="flex-1 t-input rounded-xl px-3 py-2 text-base font-extrabold tabular-nums flex items-center justify-between active:scale-[0.98] transition"
              >
                <span>{gramsNum}</span>
                <ChevronDown className="w-4 h-4 opacity-40" />
              </button>
              <span className="text-xs font-bold">g</span>
            </div>

            <div className="flex gap-1.5 flex-wrap tabular-nums">
              {quickGrams.map((g) => (
                <button
                  key={g}
                  onClick={() => setGrams(String(g))}
                  className={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition ${
                    gramsNum === g ? 't-btn-accent' : 't-card'
                  }`}
                >
                  {g}g
                </button>
              ))}
            </div>
          </div>

          {projectedSlotCarb > slotStatus.maxSafeG && scaled.carbs > 1 && (
            <div
              className="px-3 py-2 rounded-xl text-[11px] font-semibold flex items-center gap-1.5 tabular-nums"
              style={{
                backgroundColor: 'var(--t-danger-soft)',
                color: 'var(--t-danger)',
              }}
            >
              <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
              <span>
                {slotStatus.label}碳水将达 {projectedSlotCarb}g（上限 {slotStatus.maxSafeG}g）
              </span>
            </div>
          )}

          <div className="space-y-2">
            <button
              onClick={() => setShowNutrients((v) => !v)}
              className="text-[11px] font-semibold opacity-65"
            >
              {showNutrients ? '收起每100g营养素' : '调整每100g营养素'}
            </button>
            {showNutrients && (
              <div className="grid grid-cols-4 gap-1.5 text-center tabular-nums">
                {(
                  [
                    ['kcal', '千卡'],
                    ['protein', '蛋白g'],
                    ['carbs', '碳水g'],
                    ['fat', '脂肪g'],
                  ] as const
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setActiveMetric(k)}
                    className="block text-center"
                  >
                    <span className="text-[10px] block mb-0.5 opacity-60">{lbl}</span>
                    <div className="w-full t-input rounded-xl px-1.5 py-1.5 text-xs font-bold text-center active:scale-95 transition">
                      {per100g[k]}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>

        </ElasticScrollView>
        <div className="t-sheet-footer flex gap-2.5">
          <button
            type="button"
            onClick={() => {
              onDelete(entry.id);
              onClose();
            }}
            className="t-sheet-cta px-4 t-card-muted flex items-center justify-center gap-1.5 active:scale-95 transition shrink-0"
            style={{ color: 'var(--t-danger)' }}
          >
            <Trash2 className="w-4 h-4" /> 删除
          </button>
          <button
            type="button"
            onClick={handleSave}
            className="t-sheet-cta flex-1 t-btn-accent active:scale-[0.99] transition"
          >
            保存修改
          </button>
        </div>
        <AppImeKeyboard
          isOpen={nameImeOpen}
          value={name}
          onChange={setName}
          onClose={() => setNameImeOpen(false)}
          onSubmit={() => setNameImeOpen(false)}
          submitLabel="完成"
        />
      </GestureSheet>
      <TimePickerModal
        isOpen={timePickerOpen}
        initialTime={time}
        onConfirm={(next) => {
          setTime(next);
          setTimePickerOpen(false);
        }}
        onCancel={() => setTimePickerOpen(false)}
      />
      <MetricInputModal
        config={(() => {
          if (activeMetric === 'grams') {
            return {
              key: 'edit-food-grams',
              label: '食用量',
              unit: 'g',
              mode: 'keypad',
              value: gramsNum,
              min: 1,
              max: 3000,
              step: 10,
              allowDecimal: false,
              optional: false,
              defaultFallback: 100,
              recommendedValue: rec.recommendedGrams > 0 ? rec.recommendedGrams : undefined,
            } satisfies MetricFieldConfig;
          }
          if (activeMetric === 'kcal') {
            return {
              key: 'edit-food-kcal',
              label: '每100g 热量',
              unit: 'kcal',
              mode: 'keypad',
              value: per100g.kcal,
              min: 0,
              max: 999,
              step: 10,
              allowDecimal: true,
              optional: false,
              defaultFallback: 0,
            } satisfies MetricFieldConfig;
          }
          if (activeMetric === 'protein' || activeMetric === 'carbs' || activeMetric === 'fat') {
            const labelMap = { protein: '每100g 蛋白', carbs: '每100g 碳水', fat: '每100g 脂肪' };
            return {
              key: `edit-food-${activeMetric}`,
              label: labelMap[activeMetric],
              unit: 'g',
              mode: 'keypad',
              value: per100g[activeMetric],
              min: 0,
              max: 100,
              step: 1,
              allowDecimal: true,
              optional: false,
              defaultFallback: 0,
            } satisfies MetricFieldConfig;
          }
          return null;
        })()}
        onConfirm={(val) => {
          if (val === undefined) return;
          if (activeMetric === 'grams') {
            setGrams(String(val));
          } else if (
            activeMetric === 'kcal' ||
            activeMetric === 'protein' ||
            activeMetric === 'carbs' ||
            activeMetric === 'fat'
          ) {
            setPer100g((prev) => ({ ...prev, [activeMetric]: val }));
          }
        }}
        onClose={() => setActiveMetric(null)}
      />
    </>
  );
};
