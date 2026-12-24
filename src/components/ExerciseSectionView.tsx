import React, { useMemo, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Droplets,
  Dumbbell,
  Flame,
  Footprints,
  Plus,
  Sparkles,
  Trash2,
  Trophy,
  Utensils,
} from 'lucide-react';
import type {
  DailyTargets,
  ExerciseLogEntry,
  FoodLogEntry,
  LayoutId,
  UserProfile,
} from '../types/health';
import {
  estimateStepCalories,
  estimateStepDistanceKm,
} from '../services/pedometerService';
import type { DailyExerciseRecommendation } from '../utils/exerciseRecommendation';
import { useCachedAiExerciseRecommendation } from './DailyExerciseRecommendationCard';
import { FluidSurface } from './FluidSurface';

interface ExerciseSectionViewProps {
  layoutId: LayoutId;
  profile: UserProfile;
  targets: DailyTargets;
  dayFoods: FoodLogEntry[];
  dayExercises: ExerciseLogEntry[];
  allExercises: ExerciseLogEntry[];
  dailyExerciseRec: DailyExerciseRecommendation;
  hasUserData?: boolean;
  steps: number;
  recommendedSteps: number;
  heightCm?: number;
  weightKg?: number;
  onOpenDietModal: () => void;
  onOpenStepsModal: () => void;
  onOpenExerciseModal: () => void;
  onOpenWaterModal: () => void;
  onOpenSettings: () => void;
  onDeleteExercise: (id: string) => void;
}

export const ExerciseSectionView: React.FC<ExerciseSectionViewProps> = React.memo(({
  layoutId,
  profile,
  dayExercises,
  allExercises,
  dailyExerciseRec: rec,
  steps,
  recommendedSteps,
  heightCm,
  weightKg,
  onOpenDietModal,
  onOpenStepsModal,
  onOpenExerciseModal,
  onOpenWaterModal,
  onDeleteExercise,
}) => {
  const { hasAi, aiResult } = useCachedAiExerciseRecommendation(profile, rec);
  const [aiExpanded, setAiExpanded] = useState(false);

  const totalBurned = dayExercises.reduce((s, e) => s + e.caloriesBurned, 0);
  const totalMin = dayExercises.reduce((s, e) => s + e.durationMin, 0);
  const totalVol = dayExercises.reduce(
    (s, e) => s + (e.sets ? e.sets.reduce((acc, st) => acc + st.weightKg * st.reps, 0) : 0),
    0
  );

  const stepKm = estimateStepDistanceKm(steps, heightCm);
  const stepKcal = estimateStepCalories(steps, weightKg);
  const targetSteps = rec.isActive ? rec.recommendedSteps : recommendedSteps;
  const stepPct = Math.min(100, Math.round((steps / Math.max(1, targetSteps)) * 100));
  const recPct = rec.isActive ? rec.overallCompletionPct : stepPct;
  const activeKcalTarget = rec.isActive ? rec.recommendedTotalKcal : 450;
  const activeKcalDone = rec.isActive ? rec.completedTotalKcal : totalBurned + stepKcal;

  const prMap = useMemo(() => {
    const map: Record<string, number> = {};
    for (const ex of allExercises) {
      if (ex.type !== 'strength' || !ex.sets) continue;
      for (const s of ex.sets) {
        if ((map[ex.name] ?? 0) < s.weightKg) map[ex.name] = s.weightKg;
      }
    }
    return map;
  }, [allExercises]);

  const topPrs = useMemo(() => Object.entries(prMap).slice(0, 4), [prMap]);

  const intensityTone: React.CSSProperties =
    rec.intensityLevel === 'recovery'
      ? { backgroundColor: 'var(--t-danger-soft)', color: 'var(--t-danger)' }
      : { backgroundColor: 'var(--t-accent-soft)', color: 'var(--t-accent-soft-text)' };

  const formatDateSlash = (d: string | null) => (d ? d.replace(/-/g, '/') : '');

  const renderPrStrip = () =>
    topPrs.length > 0 ? (
      <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
        {topPrs.map(([exName, maxKg]) => (
          <div
            key={exName}
            className="shrink-0 t-pill-soft px-2.5 py-1.5 rounded-xl text-[11px] font-bold flex items-center gap-1 tabular-nums"
          >
            <Trophy className="w-3 h-3" />
            {exName.slice(0, 6)} {maxKg}kg
          </div>
        ))}
      </div>
    ) : null;

  const renderWorkoutItems = (styleMode: 'muted' | 'hairline' = 'muted') =>
    dayExercises.length === 0 ? (
      <div className="py-7 flex flex-col items-center justify-center gap-1.5 text-center">
        <div className="w-8 h-8 rounded-full t-card-muted flex items-center justify-center opacity-70">
          <Dumbbell className="w-3.5 h-3.5" />
        </div>
        <div className="text-xs opacity-50">今日暂无专项运动记录</div>
      </div>
    ) : (
      dayExercises.map((ex) => {
        const vol = ex.sets ? ex.sets.reduce((s, x) => s + x.weightKg * x.reps, 0) : 0;
        const maxW = ex.sets ? Math.max(0, ...ex.sets.map((s) => s.weightKg)) : 0;
        const isPr = ex.type === 'strength' && maxW > 0 && maxW >= (prMap[ex.name] ?? 0);
        return (
          <div
            key={ex.id}
            className={
              styleMode === 'hairline'
                ? 'flex items-center justify-between py-2.5'
                : 'flex items-center justify-between t-card-muted px-3 py-2.5'
            }
            style={styleMode === 'hairline' ? { borderColor: 'var(--t-border)' } : undefined}
          >
            <div className="min-w-0 pr-2">
              <div className="text-xs font-bold truncate flex items-center gap-1.5">
                {layoutId === 'mocha_ledger' && (
                  <span className="text-[10px] tabular-nums opacity-45 shrink-0">{ex.time}</span>
                )}
                <span className="truncate">{ex.name}</span>
                {isPr && (
                  <span className="text-[9px] px-1.5 py-0.5 rounded t-pill-soft font-bold shrink-0">
                    最佳
                  </span>
                )}
              </div>
              <div className="text-[11px] tabular-nums opacity-60">
                {ex.durationMin} 分钟{ex.distanceKm ? ` · ${ex.distanceKm} km` : ''}
                {ex.sets && ex.sets.length > 0 ? ` · ${ex.sets.length} 组 ${vol} kg` : ''}
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0 tabular-nums">
              <span className="text-xs font-bold" style={{ color: 'var(--t-protein)' }}>
                −{ex.caloriesBurned}
              </span>
              <button
                type="button"
                onClick={() => onDeleteExercise(ex.id)}
                className="opacity-45 hover:opacity-100"
                style={{ color: 'var(--t-danger)' }}
                aria-label="删除运动"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        );
      })
    );

  const renderInactiveQuickStart = () =>
    rec.inactiveReason === 'no_data_yet' ? (
      <div className="grid grid-cols-3 gap-1.5">
        <button
          type="button"
          onClick={onOpenDietModal}
          className="py-1.5 rounded-xl t-card-muted text-[11px] font-bold flex items-center justify-center gap-1"
        >
          <Utensils className="w-3 h-3" /> 记饮食
        </button>
        <button
          type="button"
          onClick={onOpenStepsModal}
          className="py-1.5 rounded-xl t-card-muted text-[11px] font-bold flex items-center justify-center gap-1"
        >
          <Footprints className="w-3 h-3" /> 步数
        </button>
        <button
          type="button"
          onClick={onOpenExerciseModal}
          className="py-1.5 rounded-xl t-btn-accent text-[11px] font-bold flex items-center justify-center gap-1"
        >
          <Dumbbell className="w-3 h-3" /> 记运动
        </button>
      </div>
    ) : null;

  const renderAiBlock = (compact = false) => {
    if (!rec.isActive || !hasAi || !aiResult) return null;
    if (compact) {
      return (
        <div className="pt-2" style={{ borderTop: '1px solid var(--t-border)' }}>
          <button
            type="button"
            onClick={() => setAiExpanded((v) => !v)}
            className="w-full flex items-center justify-between text-xs font-bold"
          >
            <span className="inline-flex items-center gap-1.5 min-w-0">
              <Sparkles className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--t-accent)' }} />
              <span className="truncate">AI 综合推荐</span>
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full t-pill-soft shrink-0">
                标准{aiResult.standardVerdict}
              </span>
            </span>
            <ChevronDown className={`w-3.5 h-3.5 opacity-55 transition ${aiExpanded ? 'rotate-180' : ''}`} />
          </button>
          {aiExpanded && (
            <div className="mt-2 space-y-1.5 text-[11px]">
              <div className="grid grid-cols-2 gap-1.5 tabular-nums font-bold">
                <div className="t-card-muted px-2.5 py-1.5 rounded-xl flex justify-between">
                  <span className="text-[10px] opacity-60 font-normal">步数</span>
                  <span>{aiResult.recommendedSteps.toLocaleString()}</span>
                </div>
                <div className="t-card-muted px-2.5 py-1.5 rounded-xl flex justify-between">
                  <span className="text-[10px] opacity-60 font-normal">时长</span>
                  <span>{aiResult.recommendedActiveMin} 分</span>
                </div>
                <div className="t-card-muted px-2.5 py-1.5 rounded-xl flex justify-between">
                  <span className="text-[10px] opacity-60 font-normal">消耗</span>
                  <span>{aiResult.recommendedTotalKcal} kcal</span>
                </div>
                <div className="t-card-muted px-2.5 py-1.5 rounded-xl flex justify-between">
                  <span className="text-[10px] opacity-60 font-normal">饮水</span>
                  <span>{aiResult.recommendedWaterMl.toLocaleString()} ml</span>
                </div>
              </div>
              <div className="font-semibold leading-snug">{aiResult.headline}</div>
              <div className="opacity-75 leading-relaxed">{aiResult.rationale}</div>
            </div>
          )}
        </div>
      );
    }
    return (
      <div className="pt-2.5 space-y-1.5 text-[11px]" style={{ borderTop: '1px solid var(--t-border)' }}>
        <div className="flex items-center gap-1.5 text-xs font-bold">
          <Sparkles className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--t-accent)' }} />
          <span>AI 综合推荐</span>
          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full t-pill-soft">
            标准{aiResult.standardVerdict}
          </span>
        </div>
        <div className="font-semibold leading-snug">{aiResult.headline}</div>
        <div className="opacity-75 leading-relaxed">{aiResult.rationale}</div>
      </div>
    );
  };

  const renderRecCells = (cols: '2x2' | '4col' = '2x2') => {
    if (!rec.isActive) {
      return (
        <div className="space-y-2">
          <div className="text-[11px] opacity-60">
            {rec.inactiveReason === 'before_first_data'
              ? `早于 ${formatDateSlash(rec.firstDataDate)}`
              : '待记录数据'}
          </div>
          {renderInactiveQuickStart()}
        </div>
      );
    }
    const items = [
      { l: '步数', v: rec.recommendedSteps.toLocaleString(), s: `已走 ${rec.completedSteps.toLocaleString()}`, onClick: onOpenStepsModal },
      { l: '时长', v: `${rec.recommendedActiveMin}分`, s: `已做 ${rec.completedStructuredMin}分`, onClick: onOpenExerciseModal },
      { l: '消耗', v: `${rec.recommendedTotalKcal}`, s: `已耗 ${rec.completedTotalKcal}`, onClick: onOpenExerciseModal },
      { l: '饮水', v: `${rec.recommendedWaterMl.toLocaleString()}`, s: `已饮 ${rec.completedWaterMl}`, onClick: onOpenWaterModal },
    ];
    return (
      <div className={`grid ${cols === '4col' ? 'grid-cols-4 gap-1.5' : 'grid-cols-2 gap-2'} tabular-nums`}>
        {items.map((it) => (
          <button
            key={it.l}
            type="button"
            onClick={it.onClick}
            className="t-card-muted px-2.5 py-2 text-left active:scale-95 transition"
          >
            <div className="text-[10px] opacity-60">{it.l}</div>
            <div className="text-sm font-black leading-tight mt-0.5 truncate">{it.v}</div>
            <div className="text-[9px] opacity-55 mt-0.5 truncate">{it.s}</div>
          </button>
        ))}
      </div>
    );
  };

  // 1 · 层境浮坞：处方主焦点浮卡 + 步数/专项双翼 + PR + 训练明细
  if (layoutId === 'aura_ring') {
    return (
      <div className="space-y-4">
        <div className="t-card rounded-[22px] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-sm font-bold min-w-0">
              <Flame className="w-4 h-4 shrink-0" style={{ color: 'var(--t-protein)' }} />
              <span className="truncate">每日推荐运动量</span>
              {rec.isActive && hasAi && aiResult && (
                <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full t-btn-accent inline-flex items-center gap-0.5">
                  <Sparkles className="w-2.5 h-2.5" /> AI
                </span>
              )}
            </div>
            {rec.isActive && (
              <span className="text-[10px] font-bold px-2.5 py-0.5 rounded-full shrink-0" style={intensityTone}>
                {rec.intensityLabel}
              </span>
            )}
          </div>
          <div className="relative z-10">{renderRecCells('2x2')}</div>
          {rec.isActive && (
            <div className="relative z-10 space-y-1 tabular-nums">
              <div className="h-1.5 rounded-full t-card-muted overflow-hidden">
                <div className="h-full rounded-full" style={{ width: `${recPct}%`, backgroundColor: 'var(--t-protein)' }} />
              </div>
              <div className="flex justify-between text-[11px] opacity-70">
                <span>{rec.remainingSteps > 0 ? `还差 ${rec.remainingSteps.toLocaleString()} 步` : '步数已达标'}</span>
                <b style={{ color: 'var(--t-protein)' }}>{recPct}%</b>
              </div>
            </div>
          )}
          <div className="relative z-10">{renderAiBlock(true)}</div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 tabular-nums">
          <button type="button" onClick={onOpenStepsModal} className="t-card rounded-[20px] p-3.5 text-left flex flex-col justify-between gap-2 active:scale-[0.98] transition">
            <div className="flex items-center justify-between text-[11px] opacity-65">
              <span className="inline-flex items-center gap-1"><Footprints className="w-3.5 h-3.5" style={{ color: 'var(--t-protein)' }} /> 步数</span>
              <ChevronRight className="w-3.5 h-3.5 opacity-45" />
            </div>
            <div>
              <div className="text-xl font-black leading-none">{steps.toLocaleString()}</div>
              <div className="text-[10px] opacity-55 mt-1">{stepKm} km · {stepKcal} kcal</div>
            </div>
          </button>
          <div className="t-card rounded-[20px] p-3.5 flex flex-col justify-between gap-2">
            <div>
              <div className="text-[11px] opacity-65 inline-flex items-center gap-1">
                <Dumbbell className="w-3.5 h-3.5" style={{ color: 'var(--t-accent)' }} /> 专项消耗
              </div>
              <div className="text-xl font-black leading-none mt-1">{totalBurned}</div>
            </div>
            <button type="button" onClick={onOpenExerciseModal} className="w-full h-8 rounded-xl t-btn-accent text-[11px] font-bold flex items-center justify-center gap-1">
              <Plus className="w-3.5 h-3.5" /> 记运动
            </button>
          </div>
        </div>
        {renderPrStrip()}
        <div className="t-card rounded-[20px] p-3.5 space-y-2">{renderWorkoutItems()}</div>
      </div>
    );
  }

  // 2 · 暖砂律动：紧凑双栏步数与专项（内嵌记运动）+ 处方 + PR + 明细
  if (layoutId === 'sand_bento') {
    return (
      <div className="space-y-3 tabular-nums">
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={onOpenStepsModal}
            className="relative overflow-hidden t-card rounded-[20px] p-3 text-left flex flex-col justify-between gap-2 active:scale-[0.98] transition"
          >
            <FluidSurface percent={stepPct} tone="protein" intensity="medium" />
            <div className="relative z-10 text-[11px] opacity-65 flex items-center justify-between">
              <span className="inline-flex items-center gap-1">
                <Footprints className="w-3.5 h-3.5" style={{ color: 'var(--t-protein)' }} /> 步数
              </span>
              <span className="font-bold" style={{ color: 'var(--t-protein)' }}>{stepPct}%</span>
            </div>
            <div className="relative z-10">
              <div className="text-2xl font-black leading-none">{steps.toLocaleString()}</div>
              <div className="text-[10px] opacity-55 mt-1">{stepKm} km · {stepKcal} kcal</div>
            </div>
          </button>
          <div className="t-card rounded-[20px] p-3 flex flex-col justify-between gap-2">
            <div className="flex items-center justify-between gap-1 text-[11px]">
              <span className="opacity-65 inline-flex items-center gap-1">
                <Dumbbell className="w-3.5 h-3.5" style={{ color: 'var(--t-fat)' }} /> 专项
              </span>
              <button
                type="button"
                onClick={onOpenExerciseModal}
                className="px-2 py-0.5 rounded-full t-btn-accent text-[10px] font-bold active:scale-95 transition"
              >
                + 记
              </button>
            </div>
            <div>
              <div className="text-2xl font-black leading-none">
                {totalBurned}
                <span className="text-[10px] font-normal opacity-55 ml-1">kcal</span>
              </div>
              <div className="text-[10px] opacity-55 mt-1">{totalMin}分 · {totalVol}kg</div>
            </div>
          </div>
        </div>
        <div className="t-card rounded-[20px] p-3 space-y-2">
          <div className="flex items-center justify-between text-xs font-bold">
            <span className="inline-flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5" style={{ color: 'var(--t-protein)' }} /> 每日处方
            </span>
            {rec.isActive && (
              <span className="text-[10px] px-2 py-0.5 rounded-full" style={intensityTone}>
                {rec.intensityLabel}
              </span>
            )}
          </div>
          {renderRecCells('2x2')}
          {renderAiBlock(true)}
        </div>
        {renderPrStrip()}
        <div className="t-card rounded-[20px] p-3 space-y-2">{renderWorkoutItems()}</div>
      </div>
    );
  }

  // 3 · 云卷长廊：流光步数横幅 + 专项/静态处方双栏 + PR + 明细
  if (layoutId === 'side_rail') {
    return (
      <div className="space-y-5 tabular-nums">
        <button
          type="button"
          onClick={onOpenStepsModal}
          className="w-full relative overflow-hidden t-card rounded-[22px] p-4 flex items-center justify-between text-left active:scale-[0.99] transition"
        >
          <FluidSurface percent={stepPct} tone="protein" intensity="medium" />
          <div className="relative z-10">
            <div className="text-[10px] font-bold opacity-60">今日步数</div>
            <div className="text-3xl font-black leading-none mt-1">{steps.toLocaleString()}</div>
            <div className="text-[10px] opacity-60 mt-1">{stepKm} km · {stepKcal} kcal</div>
          </div>
          <div className="relative z-10 text-right">
            <div className="text-xl font-black" style={{ color: 'var(--t-protein)' }}>{stepPct}%</div>
            <div className="text-[10px] opacity-55 mt-0.5">/ {targetSteps.toLocaleString()}</div>
          </div>
        </button>
        <div className="grid grid-cols-2 gap-3">
          <div className="t-card rounded-[20px] p-3.5 flex flex-col justify-between gap-2">
            <div>
              <div className="text-[10px] opacity-55">专项消耗</div>
              <div className="text-xl font-black mt-0.5">{totalBurned}</div>
              <div className="text-[10px] opacity-55">{totalMin}分 · {totalVol}kg</div>
            </div>
            <button type="button" onClick={onOpenExerciseModal} className="w-full h-8 rounded-full t-btn-accent text-[11px] font-bold">
              + 记运动
            </button>
          </div>
          <div className="t-card rounded-[20px] p-3.5 flex flex-col justify-between gap-2">
            <div>
              <div className="text-[10px] opacity-55">每日处方</div>
              <div className="text-xl font-black mt-0.5" style={{ color: 'var(--t-protein)' }}>{recPct}%</div>
            </div>
            {rec.isActive && (
              <span className="self-start text-[10px] px-2 py-0.5 rounded-full font-bold" style={intensityTone}>
                {rec.intensityLabel}
              </span>
            )}
          </div>
        </div>
        <div className="t-card rounded-[20px] p-3.5 space-y-2.5">
          {renderRecCells('2x2')}
          {renderAiBlock(true)}
        </div>
        {renderPrStrip()}
        <div className="t-card rounded-[20px] p-3.5 space-y-2">{renderWorkoutItems()}</div>
      </div>
    );
  }

  // 4 · 简报视窗：统一顶墨线活动简报卡 + 处方简报卡 + PR + 账本明细
  if (layoutId === 'top_deck') {
    return (
      <div className="space-y-3 tabular-nums">
        <section
          className="t-card rounded-[18px] p-3.5 grid grid-cols-2 gap-3"
          style={{ borderTop: '2px solid var(--t-text-primary)' }}
        >
          <button
            type="button"
            onClick={onOpenStepsModal}
            className="relative overflow-hidden rounded-[14px] t-card-muted p-2.5 text-left flex flex-col justify-between active:scale-[0.98] transition"
          >
            <FluidSurface percent={stepPct} tone="protein" intensity="subtle" />
            <div className="relative z-10 flex items-center justify-between text-[10px]">
              <span className="opacity-60">实时步数</span>
              <span className="font-bold" style={{ color: 'var(--t-protein)' }}>{stepPct}%</span>
            </div>
            <div className="relative z-10 mt-1.5">
              <div className="text-2xl font-black leading-none">{steps.toLocaleString()}</div>
              <div className="text-[10px] opacity-55 mt-1">{stepKm} km · {stepKcal} kcal</div>
            </div>
          </button>

          <div className="flex flex-col justify-between gap-2 pl-1">
            <div>
              <div className="text-[10px] opacity-55">专项消耗</div>
              <div className="text-2xl font-black leading-none mt-1" style={{ color: 'var(--t-protein)' }}>
                {totalBurned}
                <span className="text-[10px] font-normal opacity-50 ml-0.5">kcal</span>
              </div>
              <div className="text-[10px] opacity-50 mt-1">{totalMin}分 · {totalVol}kg</div>
            </div>
            <button
              type="button"
              onClick={onOpenExerciseModal}
              className="h-8 rounded-xl t-btn-accent text-[11px] font-bold active:scale-95 transition"
            >
              + 记运动
            </button>
          </div>
        </section>

        <section className="t-card rounded-[18px] p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="text-xs font-extrabold">每日处方</span>
              <span className="text-sm font-black" style={{ color: 'var(--t-protein)' }}>{recPct}%</span>
            </div>
            {rec.isActive && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full" style={intensityTone}>
                {rec.intensityLabel}
              </span>
            )}
          </div>
          {rec.isActive ? (
            <div className="grid grid-cols-4 pt-2 text-[10px]" style={{ borderTop: '1px solid var(--t-border)' }}>
              <div><div className="opacity-50">步数</div><div className="font-black text-xs mt-0.5">{rec.recommendedSteps.toLocaleString()}</div></div>
              <div><div className="opacity-50">时长</div><div className="font-black text-xs mt-0.5">{rec.recommendedActiveMin}m</div></div>
              <div><div className="opacity-50">消耗</div><div className="font-black text-xs mt-0.5">{rec.recommendedTotalKcal}</div></div>
              <div><div className="opacity-50">饮水</div><div className="font-black text-xs mt-0.5">{rec.recommendedWaterMl}</div></div>
            </div>
          ) : renderInactiveQuickStart()}
          {renderAiBlock(true)}
        </section>
        {renderPrStrip()}
        <div className="t-card rounded-[18px] px-3.5 divide-y" style={{ borderColor: 'var(--t-border)' }}>
          {renderWorkoutItems('hairline')}
        </div>
      </div>
    );
  }

  // 5 · 脉动时序：纵贯三节点时间轴（处方 → 步数 → 专项训练与明细）
  if (layoutId === 'mocha_ledger') {
    return (
      <div className="space-y-4 tabular-nums">
        <section className="relative pl-5 space-y-3.5">
          <span aria-hidden="true" className="pointer-events-none absolute left-[7px] top-3 bottom-3 w-px" style={{ backgroundColor: 'var(--t-border)' }} />
          <div className="relative">
            <span aria-hidden="true" className="pointer-events-none absolute -left-[17px] top-4 w-2.5 h-2.5 rounded-full" style={{ backgroundColor: 'var(--t-accent)' }} />
            <div className="t-card rounded-[20px] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between text-xs font-bold">
                <span>① 今日运动处方</span>
                {rec.isActive && <span className="text-[10px] px-2 py-0.5 rounded-full" style={intensityTone}>{recPct}%</span>}
              </div>
              {renderRecCells('2x2')}
              {renderAiBlock(true)}
            </div>
          </div>
          <div className="relative">
            <span aria-hidden="true" className="pointer-events-none absolute -left-[17px] top-4 w-2.5 h-2.5 rounded-full" style={{ backgroundColor: 'var(--t-protein)' }} />
            <button type="button" onClick={onOpenStepsModal} className="w-full t-card rounded-[20px] p-3.5 flex items-center justify-between text-left active:scale-[0.98] transition">
              <div>
                <div className="text-xs font-bold">② 硬件计步</div>
                <div className="text-[11px] opacity-60 mt-0.5">{stepKm} km · 步行消耗 {stepKcal} kcal</div>
              </div>
              <div className="text-xl font-black">{steps.toLocaleString()}</div>
            </button>
          </div>
          <div className="relative">
            <span aria-hidden="true" className="pointer-events-none absolute -left-[17px] top-4 w-2.5 h-2.5 rounded-full" style={{ backgroundColor: 'var(--t-fat)' }} />
            <div className="t-card rounded-[20px] p-3.5 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="text-xs font-bold">③ 专项训练 · {totalBurned} kcal</div>
                  <div className="text-[10px] opacity-55 mt-0.5">{totalMin} 分钟 · 容量 {totalVol} kg</div>
                </div>
                <button type="button" onClick={onOpenExerciseModal} className="h-8 px-3 rounded-full t-btn-accent text-[11px] font-bold shrink-0">
                  + 记运动
                </button>
              </div>
              {renderPrStrip()}
              <div className="space-y-1.5">{renderWorkoutItems()}</div>
            </div>
          </div>
        </section>
      </div>
    );
  }

  // 6 · 晶格浮舱：流体步数主舱 + 活动/专项摘要舱 + 静态 2×2 处方矩阵（无处方流体动画）
  if (layoutId === 'carbon_focus') {
    return (
      <div className="space-y-4 tabular-nums">
        <button
          type="button"
          onClick={onOpenStepsModal}
          className="relative overflow-hidden w-full t-card rounded-[22px] p-4 flex items-center justify-between gap-3 text-left active:scale-[0.99] transition"
        >
          <FluidSurface percent={stepPct} tone="protein" intensity="medium" />
          <div className="relative z-10 min-w-0 space-y-1">
            <div className="text-[10px] font-bold opacity-65 inline-flex items-center gap-1">
              <Footprints className="w-3.5 h-3.5" style={{ color: 'var(--t-protein)' }} /> 今日步数
            </div>
            <div className="text-3xl font-black leading-none tracking-tight">{steps.toLocaleString()}</div>
            <div className="text-[11px] opacity-65">
              / {targetSteps.toLocaleString()} 步 · {stepKm} km · {stepKcal} kcal
            </div>
          </div>
          <div className="relative z-10 shrink-0 t-card-muted rounded-2xl px-3 py-2 text-center">
            <div className="text-lg font-black leading-none" style={{ color: 'var(--t-protein)' }}>
              {stepPct}%
            </div>
            <div className="text-[9px] opacity-55 mt-1">达成</div>
          </div>
        </button>

        <div className="t-card rounded-[20px] p-3.5 flex items-center justify-between gap-2.5">
          <div className="min-w-0 space-y-0.5">
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-xs font-bold">专项消耗 {totalBurned} kcal</span>
              {rec.isActive && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full" style={intensityTone}>
                  {rec.intensityLabel}
                </span>
              )}
            </div>
            <div className="text-[10px] opacity-60 truncate">
              活动 {activeKcalDone}/{activeKcalTarget} kcal · {totalMin} 分钟 · {totalVol} kg
            </div>
          </div>
          <button
            type="button"
            onClick={onOpenExerciseModal}
            className="h-9 px-3.5 rounded-2xl t-btn-accent text-xs font-bold shrink-0 active:scale-95 transition"
          >
            + 记运动
          </button>
        </div>

        <div className="t-card rounded-[20px] p-3.5 space-y-2.5">
          {renderRecCells('2x2')}
          {renderAiBlock(true)}
        </div>

        {renderPrStrip()}
        <div className="t-card rounded-[20px] p-3.5 space-y-2">{renderWorkoutItems()}</div>
      </div>
    );
  }

  // 7 · 灵动双栏：左 5 竖向液态步数柱 + 右 7 处方摘要与专项卡
  if (layoutId === 'horizon_split') {
    return (
      <div className="space-y-4 tabular-nums">
        <div className="grid grid-cols-12 gap-2.5 items-stretch min-h-[188px]">
          <button type="button" onClick={onOpenStepsModal} className="col-span-5 t-card relative overflow-hidden p-3.5 flex flex-col justify-between text-left active:scale-[0.98] transition">
            <div
              className="absolute inset-x-0 bottom-0 pointer-events-none transition-[height] duration-500"
              style={{
                height: `${Math.max(10, stepPct)}%`,
                background: 'linear-gradient(180deg, var(--t-protein-soft) 0%, transparent 100%)',
                borderTop: '1px solid var(--t-border)',
              }}
            />
            <div className="relative z-10 flex justify-between text-[10px] opacity-65">
              <span>步数</span>
              <b>{stepPct}%</b>
            </div>
            <div className="relative z-10 my-auto">
              <div className="text-2xl font-black leading-none">{steps.toLocaleString()}</div>
              <div className="text-[10px] opacity-55 mt-1">/ {targetSteps.toLocaleString()}</div>
            </div>
            <div className="relative z-10 text-[10px] opacity-70">{stepKm} km · {stepKcal} kcal</div>
          </button>
          <div className="col-span-7 flex flex-col gap-2">
            <div className="t-card p-3 space-y-2 flex-1">
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span>每日处方</span>
                {rec.isActive && <span style={{ color: 'var(--t-protein)' }}>{recPct}%</span>}
              </div>
              {rec.isActive ? (
                <div className="space-y-1.5 text-[11px]">
                  <div className="flex justify-between"><span className="opacity-60">时长</span><b>{rec.completedStructuredMin}/{rec.recommendedActiveMin}分</b></div>
                  <div className="flex justify-between"><span className="opacity-60">消耗</span><b>{rec.completedTotalKcal}/{rec.recommendedTotalKcal}kcal</b></div>
                  <button type="button" onClick={onOpenWaterModal} className="w-full flex justify-between">
                    <span className="opacity-60 inline-flex items-center gap-1"><Droplets className="w-3 h-3" style={{ color: 'var(--t-water)' }} />饮水</span>
                    <b>{rec.completedWaterMl}/{rec.recommendedWaterMl}ml</b>
                  </button>
                </div>
              ) : renderInactiveQuickStart()}
            </div>
            <div className="t-card p-3 flex items-center justify-between gap-2">
              <div>
                <div className="text-[10px] opacity-55">专项</div>
                <div className="text-base font-black">{totalBurned} kcal</div>
              </div>
              <button type="button" onClick={onOpenExerciseModal} className="h-8 px-3 rounded-xl t-btn-accent text-[11px] font-bold shrink-0">
                + 记运动
              </button>
            </div>
          </div>
        </div>
        {rec.isActive && hasAi && aiResult && <div className="t-card p-3.5">{renderAiBlock(true)}</div>}
        {renderPrStrip()}
        <div className="t-card rounded-[20px] p-3.5 space-y-2">{renderWorkoutItems()}</div>
      </div>
    );
  }

  // 8 · 折纸画册：舒展双折页顶卡 + 宽敞处方卡片 + 呼吸感明细
  if (layoutId === 'card_stack') {
    return (
      <div className="space-y-5 tabular-nums">
        <div className="grid grid-cols-2 gap-3.5 items-stretch">
          <button
            type="button"
            onClick={onOpenStepsModal}
            className="relative overflow-hidden t-card rounded-[22px] p-4 flex flex-col justify-between gap-3 text-left active:scale-[0.98] transition"
          >
            <FluidSurface percent={stepPct} tone="protein" intensity="subtle" />
            <div className="relative z-10 text-[11px] font-bold opacity-60 flex items-center justify-between">
              <span>步数</span>
              <span style={{ color: 'var(--t-protein)' }}>{stepPct}%</span>
            </div>
            <div className="relative z-10">
              <div className="text-2xl font-black leading-none">{steps.toLocaleString()}</div>
              <div className="text-[10px] opacity-55 mt-1.5">{stepKm} km · {stepKcal} kcal</div>
            </div>
          </button>
          <div className="t-card rounded-[22px] p-4 flex flex-col justify-between gap-3">
            <div className="flex items-center justify-between gap-1 text-[11px]">
              <span className="font-bold opacity-60">专项</span>
              <button
                type="button"
                onClick={onOpenExerciseModal}
                className="px-2.5 py-0.5 rounded-full t-btn-accent text-[10px] font-bold active:scale-95 transition"
              >
                + 记
              </button>
            </div>
            <div>
              <div className="text-2xl font-black leading-none">
                {totalBurned}
                <span className="text-[10px] font-normal opacity-50 ml-1">kcal</span>
              </div>
              <div className="text-[10px] opacity-55 mt-1.5">{totalMin}分 · {totalVol}kg</div>
            </div>
          </div>
        </div>
        <div className="t-card rounded-[22px] p-4 space-y-3">
          <div className="flex items-center justify-between text-xs font-bold">
            <span>每日处方</span>
            <span style={{ color: 'var(--t-protein)' }}>{recPct}%</span>
          </div>
          <div>{renderRecCells('2x2')}</div>
          <div>{renderAiBlock(true)}</div>
        </div>
        {renderPrStrip()}
        <div className="t-card rounded-[22px] p-4 space-y-2.5">{renderWorkoutItems()}</div>
      </div>
    );
  }

  // 9 · 素简清单：留白步数进度 + 细线处方行 + PR + 细线训练明细
  return (
    <div className="space-y-5 tabular-nums">
      <div className="py-1.5 space-y-2">
        <div className="flex items-baseline justify-between text-xs opacity-65">
          <span>今日处方达成</span>
          <b style={{ color: 'var(--t-protein)' }}>{recPct}%</b>
        </div>
        <div className="text-3xl font-black leading-none">
          {steps.toLocaleString()}
          <span className="text-xs font-normal opacity-50 ml-1.5">/ {targetSteps.toLocaleString()} 步</span>
        </div>
        <div className="h-1 rounded-full t-card-muted overflow-hidden">
          <div className="h-full rounded-full" style={{ width: `${stepPct}%`, backgroundColor: 'var(--t-protein)' }} />
        </div>
      </div>

      <div className="divide-y" style={{ borderTop: '1px solid var(--t-border)', borderBottom: '1px solid var(--t-border)', borderColor: 'var(--t-border)' }}>
        <button type="button" onClick={onOpenStepsModal} className="w-full py-3 flex justify-between text-xs" style={{ borderColor: 'var(--t-border)' }}>
          <span className="opacity-65">步距与步行消耗</span>
          <b>{stepKm} km · {stepKcal} kcal</b>
        </button>
        {rec.isActive && (
          <>
            <div className="py-3 flex justify-between text-xs" style={{ borderColor: 'var(--t-border)' }}>
              <span className="opacity-65">推荐时长 / 消耗</span>
              <b>{rec.recommendedActiveMin}分 · {rec.recommendedTotalKcal}kcal</b>
            </div>
            <button type="button" onClick={onOpenWaterModal} className="w-full py-3 flex justify-between text-xs" style={{ borderColor: 'var(--t-border)' }}>
              <span className="opacity-65">推荐饮水</span>
              <b>{rec.completedWaterMl} / {rec.recommendedWaterMl} ml</b>
            </button>
          </>
        )}
        <div className="py-3 flex justify-between text-xs" style={{ borderColor: 'var(--t-border)' }}>
          <span className="opacity-65">专项训练</span>
          <b style={{ color: 'var(--t-protein)' }}>−{totalBurned} kcal · {totalMin}分</b>
        </div>
        {rec.isActive && hasAi && aiResult && (
          <div className="py-2" style={{ borderColor: 'var(--t-border)' }}>
            {renderAiBlock(true)}
          </div>
        )}
      </div>

      {!rec.isActive && renderInactiveQuickStart()}
      {renderPrStrip()}

      <button type="button" onClick={onOpenExerciseModal} className="w-full h-9 rounded-full t-btn-accent text-xs font-bold flex items-center justify-center gap-1.5">
        <Plus className="w-3.5 h-3.5" /> 记运动
      </button>

      {dayExercises.length > 0 && (
        <div className="divide-y" style={{ borderTop: '1px solid var(--t-border)', borderBottom: '1px solid var(--t-border)', borderColor: 'var(--t-border)' }}>
          {renderWorkoutItems('hairline')}
        </div>
      )}
    </div>
  );
});
ExerciseSectionView.displayName = 'ExerciseSectionView';
