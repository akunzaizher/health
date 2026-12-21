import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Camera,
  ChevronDown,
  Moon,
  Pencil,
  Plus,
  Search,
  Trash2,
  Utensils,
  X,
} from 'lucide-react';
import type {
  CountryCode,
  DailyTargets,
  FoodLogEntry,
  LayoutId,
  MealTemplate,
  MealType,
} from '../types/health';
import { getMealEntryContextTag, MEAL_DISPLAY_LABELS } from '../data/countries';
import {
  summarizeFoodLogs,
  type MealCarbSlotStatus,
  type MonthlyLateNightAdvice,
} from '../utils/nutrition';
import {
  FOOD_PHOTOS_CHANGED_EVENT,
  deleteFoodPhotoRecord,
  formatPhotoRemainingLabel,
  getFoodPhotoPreview,
  revokeFoodPhotoPreviewUrls,
  type ActiveFoodPhotoItem,
} from '../services/foodPhotoStore';

interface DietSectionViewProps {
  layoutId: LayoutId;
  countryCode?: CountryCode;
  dayFoods: FoodLogEntry[];
  targets: DailyTargets;
  mealCarbStatuses: Record<MealType, MealCarbSlotStatus>;
  lateNightAdvice: MonthlyLateNightAdvice;
  missedMeals?: Array<{ meal: MealType; label: string }>;
  onEditFood: (entry: FoodLogEntry) => void;
  onDeleteFood: (id: string) => void;
  onOpenDietModal: (tab?: 'scan' | 'search', mealType?: MealType) => void;
  onOpenFoodLibrary: () => void;
  onSaveMealAsTemplate: (tpl: MealTemplate) => void;
}

const MEAL_ORDER: readonly MealType[] = [
  'breakfast',
  'lunch',
  'dinner',
  'snack',
  'late_night',
];

const MEAL_LABELS: Record<MealType, string> = MEAL_DISPLAY_LABELS;

export const DietSectionView: React.FC<DietSectionViewProps> = ({
  layoutId,
  countryCode = 'CN',
  dayFoods,
  targets,
  mealCarbStatuses,
  lateNightAdvice,
  missedMeals = [],
  onEditFood,
  onDeleteFood,
  onOpenDietModal,
  onOpenFoodLibrary,
  onSaveMealAsTemplate,
}) => {
  const sum = summarizeFoodLogs(dayFoods);
  const [photoMap, setPhotoMap] = useState<Record<string, ActiveFoodPhotoItem>>({});
  const [previewPhoto, setPreviewPhoto] = useState<{
    photo: ActiveFoodPhotoItem;
    foodName: string;
  } | null>(null);
  const [activeMeal, setActiveMeal] = useState<MealType>('breakfast');
  const [expandedMeals, setExpandedMeals] = useState<Partial<Record<MealType, boolean>>>({});
  const photoUrlsRef = useRef<string[]>([]);

  const calPct = Math.min(100, Math.round((sum.calories / Math.max(1, targets.calories)) * 100));
  const remKcal = targets.calories - sum.calories;

  const macroKcalP = sum.protein * 4;
  const macroKcalC = sum.carbs * 4;
  const macroKcalF = sum.fat * 9;
  const macroTotalKcal = Math.max(1, macroKcalP + macroKcalC + macroKcalF);
  const hasIntake = sum.calories > 0;
  const pctP = hasIntake ? Math.round((macroKcalP / macroTotalKcal) * 100) : 0;
  const pctC = hasIntake ? Math.round((macroKcalC / macroTotalKcal) * 100) : 0;
  const pctF = hasIntake ? Math.max(0, 100 - pctP - pctC) : 0;

  const mealBuckets = useMemo(() => {
    const map: Record<MealType, FoodLogEntry[]> = {
      breakfast: [],
      lunch: [],
      dinner: [],
      snack: [],
      late_night: [],
    };
    for (const f of dayFoods) {
      map[f.mealType].push(f);
    }
    return map;
  }, [dayFoods]);

  const isMealExpanded = (mt: MealType) => {
    if (expandedMeals[mt] !== undefined) return Boolean(expandedMeals[mt]);
    return mealBuckets[mt].length > 0;
  };

  const toggleMeal = (mt: MealType) => {
    setExpandedMeals((prev) => ({
      ...prev,
      [mt]: !isMealExpanded(mt),
    }));
  };

  const photoIdsKey = useMemo(
    () =>
      Array.from(new Set(dayFoods.map((f) => f.photoId).filter((id): id is string => Boolean(id))))
        .sort()
        .join('|'),
    [dayFoods]
  );

  const loadDayPhotos = useCallback(async () => {
    const ids = photoIdsKey ? photoIdsKey.split('|') : [];
    if (ids.length === 0) {
      const prevUrls = photoUrlsRef.current;
      photoUrlsRef.current = [];
      setPhotoMap({});
      setPreviewPhoto(null);
      if (prevUrls.length > 0) revokeFoodPhotoPreviewUrls(prevUrls);
      return;
    }
    const nextMap: Record<string, ActiveFoodPhotoItem> = {};
    const nextUrls: string[] = [];
    await Promise.all(
      ids.map(async (id) => {
        const hit = await getFoodPhotoPreview(id);
        if (hit && hit.previewUrl) {
          nextMap[id] = { ...hit.meta, previewUrl: hit.previewUrl };
          nextUrls.push(hit.previewUrl);
        }
      })
    );
    const prevUrls = photoUrlsRef.current;
    photoUrlsRef.current = nextUrls;
    setPhotoMap(nextMap);
    setPreviewPhoto((cur) => {
      if (!cur) return null;
      const updated = nextMap[cur.photo.id];
      return updated ? { ...cur, photo: updated } : null;
    });
    if (prevUrls.length > 0) {
      window.setTimeout(() => revokeFoodPhotoPreviewUrls(prevUrls), 80);
    }
  }, [photoIdsKey]);

  useEffect(() => {
    void loadDayPhotos();
    const onChanged = () => {
      void loadDayPhotos();
    };
    window.addEventListener(FOOD_PHOTOS_CHANGED_EVENT, onChanged);
    return () => {
      window.removeEventListener(FOOD_PHOTOS_CHANGED_EVENT, onChanged);
    };
  }, [loadDayPhotos]);

  useEffect(() => {
    return () => {
      if (photoUrlsRef.current.length > 0) {
        revokeFoodPhotoPreviewUrls(photoUrlsRef.current);
        photoUrlsRef.current = [];
      }
    };
  }, []);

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

  const renderFoodEntryRow = (
    item: FoodLogEntry,
    mt: MealType,
    styleMode: 'muted' | 'hairline' = 'muted'
  ) => {
    const markedSnack = Boolean(mt !== 'snack' && (item.isSnack || item.source === 'snack_photo'));
    const contextTag = getMealEntryContextTag(countryCode, mt, item.time);
    return (
      <div
        key={item.id}
        className={
          styleMode === 'hairline'
            ? 'flex items-center justify-between gap-2 py-2'
            : 'flex items-center justify-between gap-2 t-card-muted px-3 py-2'
        }
        style={styleMode === 'hairline' ? { borderColor: 'var(--t-border)' } : undefined}
      >
        {item.photoId && photoMap[item.photoId] && (
          <button
            type="button"
            onClick={() =>
              setPreviewPhoto({
                photo: photoMap[item.photoId!],
                foodName: item.name,
              })
            }
            className="w-9 h-9 rounded-lg overflow-hidden shrink-0 active:scale-95 transition"
            aria-label="查看照片"
          >
            <img
              src={photoMap[item.photoId].previewUrl}
              alt={item.name}
              className="w-full h-full object-cover"
            />
          </button>
        )}
        <button
          type="button"
          onClick={() => onEditFood(item)}
          className="min-w-0 pr-2 text-left flex-1 active:opacity-75 transition"
        >
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="text-xs font-semibold truncate">{item.name}</span>
            {contextTag && (
              <span
                className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full shrink-0"
                style={{
                  backgroundColor: 'var(--t-accent-soft)',
                  color: 'var(--t-accent-soft-text)',
                }}
              >
                {contextTag}
              </span>
            )}
            {markedSnack && (
              <span
                className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full shrink-0"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--t-carbs) 16%, transparent)',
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
            type="button"
            onClick={() => onEditFood(item)}
            className="p-0.5 opacity-50 hover:opacity-100"
            aria-label="修改食物"
          >
            <Pencil className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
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
  };

  const renderMissedRow = () =>
    missedMeals.length > 0 ? (
      <div className="flex items-center gap-1.5 flex-wrap">
        {missedMeals.map((m) => (
          <button
            key={m.meal}
            type="button"
            onClick={() => onOpenDietModal('search', m.meal)}
            className="text-[10px] font-bold px-2.5 py-1 rounded-full t-pill-soft active:scale-95 transition"
          >
            补记{m.label}
          </button>
        ))}
      </div>
    ) : null;

  const renderLateNightBadge = () => (
    <span
      className="inline-flex items-center gap-1 text-[10px] font-semibold tabular-nums"
      style={{ color: lateNightAdvice.isOver ? 'var(--t-danger)' : 'var(--t-text-secondary)' }}
    >
      <Moon className="w-3 h-3 shrink-0" style={{ color: 'var(--t-sleep)' }} />
      本月宵夜 {lateNightAdvice.usedNights}/{lateNightAdvice.recommendedMaxNights} · ≤
      {lateNightAdvice.maxKcalPerNight}kcal
    </span>
  );

  const renderMacroBars = () => (
    <div className="grid grid-cols-3 gap-2 text-[10px] tabular-nums">
      {[
        { l: '蛋白', v: sum.protein, t: targets.protein, c: 'var(--t-protein)' },
        { l: '碳水', v: sum.carbs, t: targets.carbs, c: 'var(--t-carbs)' },
        { l: '脂肪', v: sum.fat, t: targets.fat, c: 'var(--t-fat)' },
      ].map((m) => (
        <div key={m.l} className="space-y-1">
          <div className="flex justify-between">
            <span className="opacity-60">{m.l}</span>
            <b>
              {m.v}/{m.t}g
            </b>
          </div>
          <div className="h-1.5 rounded-full t-card-muted overflow-hidden">
            <div
              className="h-full rounded-full transition-[width] duration-300"
              style={{
                width: `${Math.min(100, Math.round((m.v / Math.max(1, m.t)) * 100))}%`,
                backgroundColor: m.c,
              }}
            />
          </div>
        </div>
      ))}
    </div>
  );

  const renderMealDetailCard = (mt: MealType) => {
    const items = mealBuckets[mt];
    const kcal = items.reduce((s, x) => s + x.calories, 0);
    const slotCarb = mealCarbStatuses[mt];
    return (
      <div className="t-card rounded-[20px] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 flex-wrap tabular-nums">
            <span className="text-sm font-extrabold">{MEAL_LABELS[mt]}</span>
            <span className="text-xs opacity-60">{kcal} kcal</span>
            <span
              className="text-[10px] font-bold px-2 py-0.5 rounded-full"
              style={{
                backgroundColor: slotCarb.isOver ? 'var(--t-danger-soft)' : 'var(--t-card-muted)',
                color: slotCarb.isOver ? 'var(--t-danger)' : 'var(--t-carbs)',
              }}
            >
              碳水 {slotCarb.usedG}/{slotCarb.maxSafeG}g
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {items.length > 0 && (
              <button
                type="button"
                onClick={() => handleSaveTemplate(mt, items)}
                className="p-1.5 rounded-xl t-card-muted opacity-75 hover:opacity-100"
                title="存为套餐"
              >
                <BookmarkPlus className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => onOpenDietModal('search', mt)}
              className="px-3 py-1.5 rounded-xl t-btn-accent text-[11px] font-bold inline-flex items-center gap-0.5 active:scale-95 transition"
            >
              <Plus className="w-3.5 h-3.5" /> 添加
            </button>
          </div>
        </div>
        {items.length === 0 ? (
          <div className="py-8 flex flex-col items-center justify-center gap-2 text-center">
            <div className="w-9 h-9 rounded-full t-card-muted flex items-center justify-center opacity-70">
              <Utensils className="w-4 h-4" />
            </div>
            <div className="text-xs opacity-50">暂无{MEAL_LABELS[mt]}记录</div>
            <button
              type="button"
              onClick={() => onOpenDietModal('search', mt)}
              className="t-pill-soft px-3 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1 active:scale-95 transition"
            >
              <Plus className="w-3 h-3" /> 添加
            </button>
          </div>
        ) : (
          <div className="space-y-2">{items.map((item) => renderFoodEntryRow(item, mt))}</div>
        )}
      </div>
    );
  };

  const renderByLayout = () => {
    // 1 · 层境浮坞：双玻璃按钮 + 统一浮卡摘要 + 空餐次自动折叠五餐卡
    if (layoutId === 'aura_ring') {
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onOpenDietModal('scan')}
              className="t-btn-accent rounded-2xl h-10 flex items-center justify-center gap-1.5 text-xs font-bold active:scale-95 transition"
            >
              <Camera className="w-3.5 h-3.5" /> 拍照识食
            </button>
            <button
              type="button"
              onClick={onOpenFoodLibrary}
              className="t-card h-10 flex items-center justify-center gap-1.5 text-xs font-bold active:scale-95 transition"
            >
              <Search className="w-3.5 h-3.5" style={{ color: 'var(--t-protein)' }} /> 食品库
            </button>
          </div>
          {renderMissedRow()}
          <div className="t-card rounded-[22px] p-4 space-y-3 tabular-nums">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xl font-black leading-none">
                {sum.calories}
                <span className="text-xs font-normal opacity-50 ml-1">/ {targets.calories} kcal</span>
              </span>
              <span className="text-xs font-bold opacity-60">{calPct}%</span>
            </div>
            <div>{renderMacroBars()}</div>
            <div className="pt-2 flex items-center justify-between" style={{ borderTop: '1px solid var(--t-border)' }}>
              {renderLateNightBadge()}
            </div>
          </div>
          <div className="t-card rounded-[22px] p-4 space-y-2.5">
            {MEAL_ORDER.map((mt, idx) => {
              const items = mealBuckets[mt];
              const kcal = items.reduce((s, x) => s + x.calories, 0);
              const slotCarb = mealCarbStatuses[mt];
              const open = isMealExpanded(mt);
              const has = items.length > 0;
              return (
                <div
                  key={mt}
                  className={idx > 0 ? 'pt-2.5' : ''}
                  style={idx > 0 ? { borderTop: '1px solid var(--t-border)' } : undefined}
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => (has ? toggleMeal(mt) : onOpenDietModal('search', mt))}
                      className="flex items-center gap-2 flex-wrap min-w-0 flex-1 text-left"
                    >
                      <span className="text-xs font-bold">{MEAL_LABELS[mt]}</span>
                      {has && (
                        <>
                          <span className="text-[11px] tabular-nums opacity-55">{kcal} kcal</span>
                          <span
                            className="text-[10px] font-bold tabular-nums px-1.5 py-0.5 rounded-full"
                            style={{
                              backgroundColor: slotCarb.isOver ? 'var(--t-danger-soft)' : 'var(--t-card-muted)',
                              color: slotCarb.isOver ? 'var(--t-danger)' : 'var(--t-carbs)',
                            }}
                          >
                            {slotCarb.usedG}/{slotCarb.maxSafeG}g
                          </span>
                        </>
                      )}
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {has && (
                        <button
                          type="button"
                          onClick={() => handleSaveTemplate(mt, items)}
                          className="p-1 rounded-lg t-card-muted opacity-70 hover:opacity-100"
                          title="存为套餐"
                        >
                          <BookmarkPlus className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onOpenDietModal('search', mt)}
                        className="p-1 rounded-lg t-card-muted"
                        aria-label={MEAL_LABELS[mt]}
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  {has && open && (
                    <div className="space-y-1.5 mt-2">
                      {items.map((item) => renderFoodEntryRow(item, mt))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    // 2 · 暖砂律动：7:5 非对称顶便当 + 2×2 餐次磁贴 + 宵夜横条 + 当前餐详情
    if (layoutId === 'sand_bento') {
      const slotCarbLN = mealCarbStatuses.late_night;
      const lnItems = mealBuckets.late_night;
      const lnKcal = lnItems.reduce((s, x) => s + x.calories, 0);
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-12 gap-2.5 items-stretch">
            <div className="col-span-7 t-card p-4 flex flex-col justify-between gap-2.5 tabular-nums">
              <div>
                <div className="text-[10px] font-bold opacity-55">今日摄入</div>
                <div className="text-2xl font-black leading-none mt-1">
                  {sum.calories}
                  <span className="text-[11px] font-normal opacity-50 ml-1">/ {targets.calories}</span>
                </div>
              </div>
              <div className="space-y-1 text-[11px]">
                <div className="flex justify-between">
                  <span className="opacity-55">蛋白</span>
                  <b style={{ color: 'var(--t-protein)' }}>{sum.protein}/{targets.protein}g</b>
                </div>
                <div className="flex justify-between">
                  <span className="opacity-55">碳水</span>
                  <b style={{ color: 'var(--t-carbs)' }}>{sum.carbs}/{targets.carbs}g</b>
                </div>
                <div className="flex justify-between">
                  <span className="opacity-55">脂肪</span>
                  <b style={{ color: 'var(--t-fat)' }}>{sum.fat}/{targets.fat}g</b>
                </div>
              </div>
            </div>
            <div className="col-span-5 flex flex-col gap-2">
              <button
                type="button"
                onClick={() => onOpenDietModal('scan')}
                className="flex-1 t-btn-accent rounded-2xl p-3 flex flex-col justify-between text-left active:scale-95 transition"
              >
                <Camera className="w-4 h-4" />
                <span className="text-xs font-extrabold">拍照识食</span>
              </button>
              <button
                type="button"
                onClick={onOpenFoodLibrary}
                className="flex-1 t-card p-3 flex flex-col justify-between text-left active:scale-95 transition"
              >
                <Search className="w-4 h-4" style={{ color: 'var(--t-protein)' }} />
                <span className="text-xs font-bold">食品库</span>
              </button>
            </div>
          </div>
          {renderMissedRow()}
          <div className="grid grid-cols-2 gap-2.5 tabular-nums">
            {(['breakfast', 'lunch', 'dinner', 'snack'] as MealType[]).map((mt) => {
              const items = mealBuckets[mt];
              const kcal = items.reduce((s, x) => s + x.calories, 0);
              const sc = mealCarbStatuses[mt];
              const act = activeMeal === mt;
              return (
                <button
                  key={mt}
                  type="button"
                  onClick={() => setActiveMeal(mt)}
                  className={`p-3 text-left flex flex-col justify-between min-h-[78px] transition active:scale-[0.98] ${
                    act ? 't-glass-active rounded-[20px]' : 't-card'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-extrabold">{MEAL_LABELS[mt]}</span>
                    <span className="text-[10px] opacity-55">{items.length}项</span>
                  </div>
                  <div>
                    <div className="text-base font-black leading-none">
                      {kcal} <span className="text-[10px] font-normal opacity-50">kcal</span>
                    </div>
                    <div
                      className="text-[10px] font-bold mt-1"
                      style={{ color: sc.isOver ? 'var(--t-danger)' : 'var(--t-carbs)' }}
                    >
                      碳水 {sc.usedG}/{sc.maxSafeG}g
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => setActiveMeal('late_night')}
            className={`w-full px-3.5 py-2.5 flex items-center justify-between tabular-nums transition ${
              activeMeal === 'late_night' ? 't-glass-active rounded-[20px]' : 't-card'
            }`}
          >
            <span className="text-xs font-bold inline-flex items-center gap-1.5">
              <Moon className="w-3.5 h-3.5" style={{ color: 'var(--t-sleep)' }} />
              宵夜 · {lnKcal} kcal
            </span>
            <span
              className="text-[10px] font-bold"
              style={{ color: slotCarbLN.isOver || lateNightAdvice.isOver ? 'var(--t-danger)' : 'var(--t-text-secondary)' }}
            >
              本月 {lateNightAdvice.usedNights}/{lateNightAdvice.recommendedMaxNights} · ≤{lateNightAdvice.maxKcalPerNight}
            </span>
          </button>
          {renderMealDetailCard(activeMeal)}
        </div>
      );
    }

    // 3 · 云卷长廊：通透横幅摄入摘要（无流体动画）+ 胶囊五餐滑动条 + 详情卡
    if (layoutId === 'side_rail') {
      return (
        <div className="space-y-5 tabular-nums">
          <div className="t-card rounded-[22px] p-4 space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <div>
                <div className="text-[10px] font-bold opacity-55">今日摄入 · {calPct}%</div>
                <div className="text-3xl font-black tracking-tight leading-none mt-1">
                  {sum.calories}
                  <span className="text-xs font-semibold opacity-50 ml-1">/ {targets.calories}</span>
                </div>
              </div>
              {renderLateNightBadge()}
            </div>
            {renderMacroBars()}
          </div>
          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={() => onOpenDietModal('scan')}
              className="flex-1 t-btn-accent rounded-full h-10 flex items-center justify-center gap-1.5 text-xs font-bold active:scale-95 transition"
            >
              <Camera className="w-3.5 h-3.5" /> 拍照识食
            </button>
            <button
              type="button"
              onClick={onOpenFoodLibrary}
              className="flex-1 t-card rounded-full h-10 flex items-center justify-center gap-1.5 text-xs font-bold active:scale-95 transition"
            >
              <Search className="w-3.5 h-3.5" style={{ color: 'var(--t-protein)' }} /> 食品库
            </button>
          </div>
          {renderMissedRow()}
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
            {MEAL_ORDER.map((mt) => {
              const items = mealBuckets[mt];
              const kcal = items.reduce((s, x) => s + x.calories, 0);
              const act = activeMeal === mt;
              return (
                <button
                  key={mt}
                  type="button"
                  onClick={() => setActiveMeal(mt)}
                  className={`shrink-0 px-3.5 py-2 rounded-full text-xs font-bold transition ${
                    act ? 't-btn-accent' : 't-card opacity-75'
                  }`}
                >
                  {MEAL_LABELS[mt]} {kcal > 0 ? `· ${kcal}` : ''}
                </button>
              );
            })}
          </div>
          {renderMealDetailCard(activeMeal)}
        </div>
      );
    }

    // 4 · 简报视窗：瑞士编辑部顶粗墨线排版 + 细线五餐目录
    if (layoutId === 'top_deck') {
      return (
        <div className="space-y-5">
          <section
            className="py-3.5 space-y-2.5 tabular-nums"
            style={{
              borderTop: '1.5px solid var(--t-text-primary)',
              borderBottom: '1px solid var(--t-border)',
            }}
          >
            <div className="flex items-end justify-between gap-2">
              <div>
                <div className="text-[10px] font-bold tracking-widest opacity-55">INTAKE · 摄入</div>
                <div className="text-[36px] font-black tracking-tight leading-none mt-1">
                  {sum.calories}
                  <span className="text-xs font-semibold opacity-45 ml-1">kcal</span>
                </div>
              </div>
              <div className="text-right text-xs space-y-0.5">
                <div className="opacity-60">目标 {targets.calories}</div>
                <div className="font-bold" style={{ color: remKcal < 0 ? 'var(--t-danger)' : 'var(--t-protein)' }}>
                  {remKcal < 0 ? `超 ${Math.abs(remKcal)}` : `余 ${remKcal}`}
                </div>
              </div>
            </div>
            {renderMacroBars()}
            <div className="pt-1">{renderLateNightBadge()}</div>
          </section>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onOpenDietModal('scan')}
              className="h-10 rounded-xl t-btn-accent text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition"
            >
              <Camera className="w-3.5 h-3.5" /> 拍照识食
            </button>
            <button
              type="button"
              onClick={onOpenFoodLibrary}
              className="h-10 rounded-xl t-card-muted text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition"
            >
              <Search className="w-3.5 h-3.5" /> 食品库
            </button>
          </div>
          {renderMissedRow()}

          <div className="divide-y" style={{ borderTop: '1px solid var(--t-border)', borderBottom: '1px solid var(--t-border)', borderColor: 'var(--t-border)' }}>
            {MEAL_ORDER.map((mt) => {
              const items = mealBuckets[mt];
              const kcal = items.reduce((s, x) => s + x.calories, 0);
              const sc = mealCarbStatuses[mt];
              const has = items.length > 0;
              const open = isMealExpanded(mt);
              return (
                <div key={mt} className="py-3" style={{ borderColor: 'var(--t-border)' }}>
                  <div className="flex items-center justify-between gap-2 tabular-nums">
                    <button
                      type="button"
                      onClick={() => (has ? toggleMeal(mt) : onOpenDietModal('search', mt))}
                      className="flex items-center gap-2 min-w-0 flex-1 text-left"
                    >
                      <span className="text-xs font-extrabold">{MEAL_LABELS[mt]}</span>
                      <span className="text-[10px] opacity-55">
                        {has ? `碳水 ${sc.usedG}/${sc.maxSafeG}g` : '未记录'}
                      </span>
                    </button>
                    <div className="flex items-center gap-2 shrink-0">
                      {has && <span className="text-xs font-black">{kcal} kcal</span>}
                      {has && (
                        <button
                          type="button"
                          onClick={() => handleSaveTemplate(mt, items)}
                          className="opacity-55 hover:opacity-100"
                          title="存为套餐"
                        >
                          <BookmarkPlus className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onOpenDietModal('search', mt)}
                        className="opacity-70 hover:opacity-100"
                        aria-label={MEAL_LABELS[mt]}
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  {has && open && (
                    <div className="mt-1.5 pl-2.5 divide-y" style={{ borderLeft: '1.5px solid var(--t-border)', borderColor: 'var(--t-border)' }}>
                      {items.map((it) => renderFoodEntryRow(it, mt, 'hairline'))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      );
    }

    // 5 · 脉动时序：三色宏量比例枢纽 + 纵贯五餐节点时间轴
    if (layoutId === 'mocha_ledger') {
      return (
        <div className="space-y-4">
          <div className="t-card rounded-[22px] p-4 space-y-2.5 tabular-nums">
            <div className="flex items-center justify-between gap-2">
              <span className="text-2xl font-black">{sum.calories} <span className="text-xs font-normal opacity-50">/ {targets.calories}</span></span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => onOpenDietModal('scan')}
                  className="h-8 px-3 rounded-full t-btn-accent text-[11px] font-bold inline-flex items-center gap-1"
                >
                  <Camera className="w-3.5 h-3.5" /> 拍照
                </button>
                <button
                  type="button"
                  onClick={onOpenFoodLibrary}
                  className="h-8 px-3 rounded-full t-card-muted text-[11px] font-bold inline-flex items-center gap-1"
                >
                  <Search className="w-3.5 h-3.5" /> 库
                </button>
              </div>
            </div>
            <div className="h-2.5 rounded-full t-card-muted overflow-hidden flex gap-0.5 p-0.5">
              {hasIntake ? (
                <>
                  <div className="h-full rounded-l-full" style={{ width: `${pctP}%`, backgroundColor: 'var(--t-protein)' }} />
                  <div className="h-full" style={{ width: `${pctC}%`, backgroundColor: 'var(--t-carbs)' }} />
                  <div className="h-full rounded-r-full" style={{ width: `${pctF}%`, backgroundColor: 'var(--t-fat)' }} />
                </>
              ) : (
                <div className="h-full w-full rounded-full opacity-20" style={{ backgroundColor: 'var(--t-text-muted)' }} />
              )}
            </div>
            <div className="flex items-center justify-between text-[11px]">
              <span>蛋白 {sum.protein} · 碳水 {sum.carbs} · 脂肪 {sum.fat}g</span>
              <span style={{ color: lateNightAdvice.isOver ? 'var(--t-danger)' : 'var(--t-sleep)' }}>
                宵夜 {lateNightAdvice.usedNights}/{lateNightAdvice.recommendedMaxNights}
              </span>
            </div>
          </div>
          {renderMissedRow()}
          <section className="relative pl-5 space-y-2.5">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute left-[7px] top-3 bottom-3 w-px"
              style={{ backgroundColor: 'var(--t-border)' }}
            />
            {MEAL_ORDER.map((mt) => {
              const items = mealBuckets[mt];
              const kcal = items.reduce((s, x) => s + x.calories, 0);
              const sc = mealCarbStatuses[mt];
              const has = items.length > 0;
              const open = isMealExpanded(mt);
              const dotColor = sc.isOver ? 'var(--t-danger)' : has ? 'var(--t-accent)' : 'var(--t-text-muted)';
              return (
                <div key={mt} className="relative">
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute -left-[17px] top-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full"
                    style={
                      has
                        ? { backgroundColor: dotColor }
                        : { backgroundColor: 'var(--t-page-bg)', border: `1.5px solid ${dotColor}` }
                    }
                  />
                  <div className="t-card px-3.5 py-2.5 space-y-2">
                    <div className="flex items-center justify-between gap-2 tabular-nums">
                      <button
                        type="button"
                        onClick={() => (has ? toggleMeal(mt) : onOpenDietModal('search', mt))}
                        className="flex items-center gap-2 min-w-0 flex-1 text-left"
                      >
                        <span className="text-xs font-extrabold">{MEAL_LABELS[mt]}</span>
                        {has && (
                          <span
                            className="text-[10px] font-bold px-1.5 py-0.5 rounded-full"
                            style={{
                              backgroundColor: sc.isOver ? 'var(--t-danger-soft)' : 'var(--t-accent-soft)',
                              color: sc.isOver ? 'var(--t-danger)' : 'var(--t-accent-soft-text)',
                            }}
                          >
                            碳 {sc.usedG}/{sc.maxSafeG}g
                          </span>
                        )}
                      </button>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {has && <span className="text-xs font-bold">{kcal}</span>}
                        {has && (
                          <button
                            type="button"
                            onClick={() => handleSaveTemplate(mt, items)}
                            className="p-1 rounded-full t-card-muted opacity-70"
                            title="存为套餐"
                          >
                            <BookmarkPlus className="w-3 h-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onOpenDietModal('search', mt)}
                          className="w-6 h-6 rounded-full t-card-muted flex items-center justify-center"
                          aria-label={MEAL_LABELS[mt]}
                        >
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    {has && open && (
                      <div className="space-y-1.5">{items.map((it) => renderFoodEntryRow(it, mt))}</div>
                    )}
                  </div>
                </div>
              );
            })}
          </section>
        </div>
      );
    }

    // 6 · 晶格浮舱：建筑感分栏摘要舱（左大数值与余量徽章，右三宏量竖列进度轨，无流体动画）+ 五餐分段栏
    if (layoutId === 'carbon_focus') {
      const remTone: React.CSSProperties =
        remKcal < 0
          ? { backgroundColor: 'var(--t-danger-soft)', color: 'var(--t-danger)' }
          : { backgroundColor: 'var(--t-accent-soft)', color: 'var(--t-accent-soft-text)' };
      return (
        <div className="space-y-4 tabular-nums">
          <div className="t-card rounded-[22px] p-4 grid grid-cols-12 gap-3.5 items-center">
            <div className="col-span-6 min-w-0 space-y-2">
              <div className="text-[10px] font-bold opacity-60">今日摄入 · {calPct}%</div>
              <div className="text-3xl font-black leading-none tracking-tight">
                {sum.calories}
                <span className="text-[11px] font-normal opacity-50 ml-1">/ {targets.calories}</span>
              </div>
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full" style={remTone}>
                  {remKcal < 0 ? `超 ${Math.abs(remKcal)}` : `余 ${remKcal}`} kcal
                </span>
                {renderLateNightBadge()}
              </div>
            </div>
            <div className="col-span-6 space-y-2.5 pl-3" style={{ borderLeft: '1px solid var(--t-border)' }}>
              {[
                { l: '蛋白', v: sum.protein, t: targets.protein, c: 'var(--t-protein)' },
                { l: '碳水', v: sum.carbs, t: targets.carbs, c: 'var(--t-carbs)' },
                { l: '脂肪', v: sum.fat, t: targets.fat, c: 'var(--t-fat)' },
              ].map((m) => {
                const mp = Math.min(100, Math.round((m.v / Math.max(1, m.t)) * 100));
                return (
                  <div key={m.l} className="space-y-1">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="opacity-65 font-bold">{m.l}</span>
                      <span className="font-black" style={{ color: m.c }}>
                        {m.v}
                        <span className="font-normal opacity-55">/{m.t}g</span>
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full t-card-muted overflow-hidden">
                      <div className="h-full rounded-full transition-all duration-300" style={{ width: `${mp}%`, backgroundColor: m.c }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onOpenDietModal('scan')}
              className="py-2.5 rounded-2xl t-btn-accent text-xs font-bold inline-flex items-center justify-center gap-1.5 active:scale-95 transition"
            >
              <Camera className="w-3.5 h-3.5" /> 拍照识食
            </button>
            <button
              type="button"
              onClick={onOpenFoodLibrary}
              className="py-2.5 rounded-2xl t-card text-xs font-bold inline-flex items-center justify-center gap-1.5 active:scale-95 transition"
            >
              <Search className="w-3.5 h-3.5" /> 食品库
            </button>
          </div>

          {renderMissedRow()}

          <div className="t-card rounded-[18px] p-1 grid grid-cols-5 gap-1">
            {MEAL_ORDER.map((mt) => {
              const act = activeMeal === mt;
              const kcal = mealBuckets[mt].reduce((s, x) => s + x.calories, 0);
              return (
                <button
                  key={mt}
                  type="button"
                  onClick={() => setActiveMeal(mt)}
                  className={`py-2 px-1 rounded-[14px] flex flex-col items-center justify-center gap-0.5 transition active:scale-95 ${
                    act ? 't-btn-accent' : 'opacity-70'
                  }`}
                >
                  <span className="text-[11px] font-bold leading-none">{MEAL_LABELS[mt]}</span>
                  <span className="text-[9px] leading-none opacity-80">{kcal > 0 ? kcal : '—'}</span>
                </button>
              );
            })}
          </div>

          {renderMealDetailCard(activeMeal)}
        </div>
      );
    }

    // 7 · 灵动双栏：左 5 竖向液态摄入柱 + 右 7 宏量与双入口 + 五餐横向切换
    if (layoutId === 'horizon_split') {
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-12 gap-2.5 items-stretch">
            <div className="col-span-5 t-card relative overflow-hidden p-3.5 flex flex-col justify-between min-h-[168px] tabular-nums">
              <div
                className="absolute inset-x-0 bottom-0 pointer-events-none transition-all duration-500"
                style={{
                  height: `${Math.max(10, calPct)}%`,
                  background:
                    remKcal < 0
                      ? 'linear-gradient(180deg, var(--t-danger-soft) 0%, transparent 100%)'
                      : 'linear-gradient(180deg, var(--t-accent-soft) 0%, transparent 100%)',
                  borderTop: '1px solid var(--t-border)',
                }}
              />
              <div className="relative z-10 flex justify-between text-[10px] opacity-65">
                <span>摄入</span>
                <b>{calPct}%</b>
              </div>
              <div className="relative z-10 my-auto">
                <div className="text-2xl font-black leading-none">{sum.calories}</div>
                <div className="text-[10px] opacity-55 mt-1">/ {targets.calories}</div>
              </div>
              <div className="relative z-10 text-[9px] opacity-70">
                宵夜 {lateNightAdvice.usedNights}/{lateNightAdvice.recommendedMaxNights}
              </div>
            </div>
            <div className="col-span-7 flex flex-col gap-2">
              <div className="t-card p-3 space-y-1.5 flex-1 tabular-nums">
                {[
                  { k: '蛋白', v: sum.protein, t: targets.protein, c: 'var(--t-protein)' },
                  { k: '碳水', v: sum.carbs, t: targets.carbs, c: 'var(--t-carbs)' },
                  { k: '脂肪', v: sum.fat, t: targets.fat, c: 'var(--t-fat)' },
                ].map((m) => (
                  <div key={m.k} className="space-y-0.5">
                    <div className="flex justify-between text-[10px]">
                      <span className="opacity-65">{m.k}</span>
                      <b>{m.v}/{m.t}g</b>
                    </div>
                    <div className="h-1.5 rounded-full t-card-muted overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.min(100, Math.round((m.v / Math.max(1, m.t)) * 100))}%`,
                          backgroundColor: m.c,
                        }}
                      />
                    </div>
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => onOpenDietModal('scan')}
                  className="py-2 rounded-2xl t-btn-accent text-[11px] font-bold flex items-center justify-center gap-1"
                >
                  <Camera className="w-3.5 h-3.5" /> 拍照
                </button>
                <button
                  type="button"
                  onClick={onOpenFoodLibrary}
                  className="py-2 rounded-2xl t-card text-[11px] font-bold flex items-center justify-center gap-1"
                >
                  <Search className="w-3.5 h-3.5" /> 食品库
                </button>
              </div>
            </div>
          </div>
          {renderMissedRow()}
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
            {MEAL_ORDER.map((mt) => {
              const act = activeMeal === mt;
              const kcal = mealBuckets[mt].reduce((s, x) => s + x.calories, 0);
              return (
                <button
                  key={mt}
                  type="button"
                  onClick={() => setActiveMeal(mt)}
                  className={`shrink-0 px-3 py-1.5 rounded-full text-[11px] font-bold tabular-nums transition ${
                    act ? 't-btn-accent' : 't-card'
                  }`}
                >
                  {MEAL_LABELS[mt]} {kcal > 0 ? `· ${kcal}` : ''}
                </button>
              );
            })}
          </div>
          {renderMealDetailCard(activeMeal)}
        </div>
      );
    }

    // 8 · 折纸画册：编号摄入折页 + 编号餐次记录折页（去除重复摘要）
    if (layoutId === 'card_stack') {
      const activeItems = mealBuckets[activeMeal];
      const activeKcal = activeItems.reduce((s, x) => s + x.calories, 0);
      const activeCarb = mealCarbStatuses[activeMeal];
      return (
        <div className="space-y-4 tabular-nums">
          <section className="relative">
            <div className="flex items-end px-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-t-xl text-[10px] font-extrabold t-pill-soft border border-b-0" style={{ borderColor: 'var(--t-border)' }}>
                <span className="opacity-65">01</span> 摄入概览
              </span>
            </div>
            <div className="t-card rounded-tl-none p-4 space-y-3">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-2xl font-black leading-none">
                  {sum.calories}
                  <span className="text-xs font-normal opacity-50 ml-1">/ {targets.calories} kcal</span>
                </span>
                <span className="text-xs font-bold" style={{ color: remKcal < 0 ? 'var(--t-danger)' : 'var(--t-protein)' }}>
                  {remKcal < 0 ? `超 ${Math.abs(remKcal)}` : `余 ${remKcal}`}
                </span>
              </div>
              {renderMacroBars()}
              <div className="pt-1">{renderLateNightBadge()}</div>
            </div>
          </section>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={() => onOpenDietModal('scan')}
              className="h-10 rounded-2xl t-btn-accent text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition"
            >
              <Camera className="w-3.5 h-3.5" /> 拍照识食
            </button>
            <button
              type="button"
              onClick={onOpenFoodLibrary}
              className="h-10 rounded-2xl t-card text-xs font-bold flex items-center justify-center gap-1.5 active:scale-95 transition"
            >
              <Search className="w-3.5 h-3.5" /> 食品库
            </button>
          </div>
          {renderMissedRow()}

          <section>
            <div className="flex items-end px-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-t-xl text-[10px] font-extrabold t-pill-soft border border-b-0" style={{ borderColor: 'var(--t-border)' }}>
                <span className="opacity-65">02</span> 餐次记录
              </span>
            </div>
            <div className="t-card rounded-tl-none p-4 space-y-3">
              <div className="grid grid-cols-5 gap-1">
                {MEAL_ORDER.map((mt) => {
                  const act = activeMeal === mt;
                  return (
                    <button
                      key={mt}
                      type="button"
                      onClick={() => setActiveMeal(mt)}
                      className={`py-2 rounded-xl text-[11px] font-bold transition ${
                        act ? 't-btn-accent' : 't-card-muted opacity-65 hover:opacity-100'
                      }`}
                    >
                      {MEAL_LABELS[mt].slice(0, 2)}
                    </button>
                  );
                })}
              </div>
              <div className="space-y-2.5 pt-2.5" style={{ borderTop: '1px solid var(--t-border)' }}>
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-extrabold">{MEAL_LABELS[activeMeal]}</span>
                    <span className="text-xs opacity-60">{activeKcal} kcal</span>
                    <span
                      className="text-[10px] font-bold px-2 py-0.5 rounded-full"
                      style={{
                        backgroundColor: activeCarb.isOver ? 'var(--t-danger-soft)' : 'var(--t-card-muted)',
                        color: activeCarb.isOver ? 'var(--t-danger)' : 'var(--t-carbs)',
                      }}
                    >
                      碳水 {activeCarb.usedG}/{activeCarb.maxSafeG}g
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {activeItems.length > 0 && (
                      <button
                        type="button"
                        onClick={() => handleSaveTemplate(activeMeal, activeItems)}
                        className="p-1.5 rounded-xl t-card-muted opacity-75"
                        title="存为套餐"
                      >
                        <BookmarkPlus className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenDietModal('search', activeMeal)}
                      className="px-3 py-1.5 rounded-xl t-btn-accent text-[11px] font-bold inline-flex items-center gap-0.5"
                    >
                      <Plus className="w-3.5 h-3.5" /> 添加
                    </button>
                  </div>
                </div>
                {activeItems.length === 0 ? (
                  <div className="py-8 flex flex-col items-center justify-center gap-2 text-center">
                    <div className="w-9 h-9 rounded-full t-card-muted flex items-center justify-center opacity-70">
                      <Utensils className="w-4 h-4" />
                    </div>
                    <div className="text-xs opacity-50">暂无{MEAL_LABELS[activeMeal]}记录</div>
                    <button
                      type="button"
                      onClick={() => onOpenDietModal('search', activeMeal)}
                      className="t-pill-soft px-3 py-1 rounded-full text-[11px] font-bold inline-flex items-center gap-1 active:scale-95 transition"
                    >
                      <Plus className="w-3 h-3" /> 添加
                    </button>
                  </div>
                ) : (
                  <div className="space-y-2">{activeItems.map((it) => renderFoodEntryRow(it, activeMeal))}</div>
                )}
              </div>
            </div>
          </section>
        </div>
      );
    }

    // 9 · 素简清单：无多余框线，纯细线可折叠五餐清单
    return (
      <div className="space-y-5">
        <div className="py-1.5 space-y-2 tabular-nums">
          <div className="flex items-baseline justify-between">
            <span className="text-2xl font-black leading-none">
              {sum.calories}
              <span className="text-xs font-normal opacity-50 ml-1">/ {targets.calories} kcal</span>
            </span>
            <span className="text-xs font-bold opacity-60">{calPct}%</span>
          </div>
          <div className="flex justify-between text-xs opacity-75">
            <span>蛋白 {sum.protein}g</span>
            <span>碳水 {sum.carbs}g</span>
            <span>脂肪 {sum.fat}g</span>
          </div>
          <div>{renderLateNightBadge()}</div>
        </div>

        <div className="flex gap-2.5">
          <button
            type="button"
            onClick={() => onOpenDietModal('scan')}
            className="flex-1 h-9 rounded-full t-btn-accent text-xs font-bold flex items-center justify-center gap-1.5"
          >
            <Camera className="w-3.5 h-3.5" /> 拍照识食
          </button>
          <button
            type="button"
            onClick={onOpenFoodLibrary}
            className="flex-1 h-9 rounded-full t-card-muted text-xs font-bold flex items-center justify-center gap-1.5"
          >
            <Search className="w-3.5 h-3.5" /> 食品库
          </button>
        </div>
        {renderMissedRow()}

        <div
          className="divide-y tabular-nums"
          style={{
            borderTop: '1px solid var(--t-border)',
            borderBottom: '1px solid var(--t-border)',
            borderColor: 'var(--t-border)',
          }}
        >
          {MEAL_ORDER.map((mt) => {
            const items = mealBuckets[mt];
            const kcal = items.reduce((s, x) => s + x.calories, 0);
            const sc = mealCarbStatuses[mt];
            const has = items.length > 0;
            const open = isMealExpanded(mt);
            return (
              <div key={mt} className="py-3" style={{ borderColor: 'var(--t-border)' }}>
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => (has ? toggleMeal(mt) : onOpenDietModal('search', mt))}
                    className="flex items-center gap-2 min-w-0 flex-1 text-left"
                  >
                    <span
                      className="w-1.5 h-1.5 rounded-full shrink-0"
                      style={{
                        backgroundColor: sc.isOver
                          ? 'var(--t-danger)'
                          : has
                            ? 'var(--t-accent)'
                            : 'var(--t-border)',
                      }}
                    />
                    <span className="text-xs font-bold">{MEAL_LABELS[mt]}</span>
                    {has && <span className="text-[10px] opacity-55">碳 {sc.usedG}/{sc.maxSafeG}g</span>}
                  </button>
                  <div className="flex items-center gap-2 shrink-0">
                    {has && <span className="text-xs font-bold">{kcal}</span>}
                    {has && (
                      <ChevronDown
                        className={`w-3.5 h-3.5 opacity-45 transition ${open ? 'rotate-180' : ''}`}
                      />
                    )}
                    <button
                      type="button"
                      onClick={() => onOpenDietModal('search', mt)}
                      className="opacity-70 hover:opacity-100"
                      aria-label={MEAL_LABELS[mt]}
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
                {has && open && (
                  <div className="mt-1.5 pl-3.5 space-y-1">
                    {items.map((it) => renderFoodEntryRow(it, mt, 'hairline'))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <>
      {renderByLayout()}

      {previewPhoto && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setPreviewPhoto(null)}
        >
          <div
            className="w-full max-w-sm t-modal-glass rounded-3xl overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative bg-black/40">
              <img
                src={previewPhoto.photo.previewUrl}
                alt={previewPhoto.foodName}
                className="w-full max-h-[56dvh] object-contain"
              />
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                className="absolute right-3 top-3 w-8 h-8 rounded-full bg-black/55 text-white flex items-center justify-center"
                aria-label="关闭照片"
              >
                <X className="w-4 h-4" />
              </button>
              <span className="absolute left-3 top-3 px-2 py-0.5 rounded-full bg-black/55 text-white text-[10px] font-bold tabular-nums">
                {formatPhotoRemainingLabel(previewPhoto.photo.expiresAtMs)}
              </span>
            </div>
            <div className="p-3.5 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="text-sm font-extrabold truncate">{previewPhoto.foodName}</div>
                <div className="text-[11px] opacity-60 tabular-nums">
                  {previewPhoto.photo.date} {previewPhoto.photo.time}
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  const pid = previewPhoto.photo.id;
                  setPreviewPhoto(null);
                  void deleteFoodPhotoRecord(pid);
                }}
                className="px-3 py-2 rounded-xl t-card-muted text-xs font-bold inline-flex items-center gap-1 shrink-0 active:scale-95 transition"
                style={{ color: 'var(--t-danger)' }}
              >
                <Trash2 className="w-3.5 h-3.5" /> 删除照片
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
