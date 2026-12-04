import React, { useMemo } from 'react';
import {
  Activity,
  Dumbbell,
  Footprints,
  MessageCircle,
  Plus,
  Trash2,
  Trophy,
} from 'lucide-react';
import type {
  DailyTargets,
  ExerciseLogEntry,
  FoodLogEntry,
  UserProfile,
} from '../types/health';
import {
  estimateStepCalories,
  estimateStepDistanceKm,
} from '../services/pedometerService';
import type { DailyExerciseRecommendation } from '../utils/exerciseRecommendation';
import { DailyExerciseRecommendationCard } from './DailyExerciseRecommendationCard';

interface ExerciseSectionViewProps {
  profile: UserProfile;
  targets: DailyTargets;
  dayFoods: FoodLogEntry[];
  dayExercises: ExerciseLogEntry[];
  allExercises: ExerciseLogEntry[];
  dailyExerciseRec: DailyExerciseRecommendation;
  steps: number;
  stepsSource?: 'sensor' | 'wechat' | 'manual';
  recommendedSteps: number;
  heightCm: number;
  weightKg: number;
  isStepTracking: boolean;
  onOpenDietModal: () => void;
  onOpenStepsModal: () => void;
  onOpenExerciseModal: () => void;
  onOpenWaterModal: () => void;
  onOpenSettings: () => void;
  onDeleteExercise: (id: string) => void;
}

export const ExerciseSectionView: React.FC<ExerciseSectionViewProps> = ({
  profile,
  targets,
  dayFoods,
  dayExercises,
  allExercises,
  dailyExerciseRec,
  steps,
  stepsSource,
  recommendedSteps,
  heightCm,
  weightKg,
  isStepTracking,
  onOpenDietModal,
  onOpenStepsModal,
  onOpenExerciseModal,
  onOpenWaterModal,
  onOpenSettings,
  onDeleteExercise,
}) => {
  const stepMergeMode = profile.stepMergeMode ?? 'max';
  const showRealtimeBadge = isStepTracking && stepMergeMode === 'max';
  const totalBurned = dayExercises.reduce((s, e) => s + e.caloriesBurned, 0);
  const totalMin = dayExercises.reduce((s, e) => s + e.durationMin, 0);
  const totalVol = dayExercises.reduce(
    (s, e) => s + (e.sets ? e.sets.reduce((acc, st) => acc + st.weightKg * st.reps, 0) : 0),
    0
  );

  const stepKm = estimateStepDistanceKm(steps, heightCm);
  const stepKcal = estimateStepCalories(steps, weightKg);
  void recommendedSteps;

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

  return (
    <div className="space-y-3">
      {/* 每日推荐运动量（含步数运动量：科学推荐 + 系统自动大模型综合推荐） */}
      <DailyExerciseRecommendationCard
        recommendation={dailyExerciseRec}
        profile={profile}
        targets={targets}
        dayFoods={dayFoods}
        dayExercises={dayExercises}
        onOpenDietModal={onOpenDietModal}
        onOpenStepsModal={onOpenStepsModal}
        onOpenExerciseModal={onOpenExerciseModal}
        onOpenWaterModal={onOpenWaterModal}
        onOpenSettings={onOpenSettings}
      />

      {/* 今日步数与微信步数卡 */}
      <div className="t-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <button type="button" onClick={onOpenStepsModal} className="text-left tabular-nums min-w-0">
            <div className="text-[11px] flex items-center gap-1.5 flex-wrap">
              <span className="inline-flex items-center gap-1 opacity-65">
                <Footprints className="w-3.5 h-3.5" style={{ color: 'var(--t-protein)' }} />
                <span>今日步数</span>
              </span>
              {showRealtimeBadge && (
                <span className="text-[10px] px-1.5 py-0.5 rounded-full t-pill-soft font-bold inline-flex items-center gap-0.5">
                  <Activity className="w-2.5 h-2.5 animate-pulse" /> 实时计步
                </span>
              )}
              {stepsSource === 'wechat' && (
                <span className="text-[10px] px-1.5 py-0.5 rounded-full t-pill-soft font-bold">
                  微信步数
                </span>
              )}
            </div>
            <div className="text-2xl font-extrabold leading-none mt-1">
              {steps.toLocaleString()}
              <span className="text-xs font-normal opacity-55 ml-1">步</span>
            </div>
          </button>

          <button
            type="button"
            onClick={onOpenStepsModal}
            className="px-3 py-1.5 rounded-xl t-btn-accent text-[11px] font-bold inline-flex items-center gap-1 shrink-0 active:scale-95 transition"
          >
            <MessageCircle className="w-3.5 h-3.5" /> 微信步数
          </button>
        </div>

        <div className="text-[11px] tabular-nums opacity-65">
          估算 {stepKm} km · 步行消耗 {stepKcal} kcal
        </div>
      </div>

      {/* 今日专项运动总消耗与记录入口 */}
      <div className="t-card p-4 flex items-center justify-between gap-2">
        <div className="tabular-nums min-w-0">
          <div className="text-[11px] flex items-center gap-1 opacity-65">
            <Dumbbell className="w-3.5 h-3.5" style={{ color: 'var(--t-protein)' }} />
            <span>今日专项</span>
          </div>
          <div className="text-2xl font-extrabold leading-none mt-1">
            {totalBurned}{' '}
            <span className="text-xs font-normal opacity-55">kcal</span>
          </div>
          <div className="text-[11px] mt-1.5 opacity-60">
            {totalMin} 分钟 · 容量 {totalVol} kg
          </div>
        </div>
        <button
          type="button"
          onClick={onOpenExerciseModal}
          className="t-btn-accent px-4 py-2.5 rounded-2xl text-xs font-bold flex items-center gap-1 shrink-0 active:scale-95 transition"
        >
          <Plus className="w-4 h-4" /> 记运动
        </button>
      </div>

      {topPrs.length > 0 && (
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
      )}

      <div className="t-card p-4 space-y-2">
        {dayExercises.length === 0 ? (
          <div className="py-7 text-center text-xs opacity-50">今日暂无专项运动记录</div>
        ) : (
          dayExercises.map((ex) => {
            const vol = ex.sets ? ex.sets.reduce((s, x) => s + x.weightKg * x.reps, 0) : 0;
            const maxW = ex.sets ? Math.max(0, ...ex.sets.map((s) => s.weightKg)) : 0;
            const isPr = ex.type === 'strength' && maxW > 0 && maxW >= (prMap[ex.name] ?? 0);
            return (
              <div
                key={ex.id}
                className="flex items-center justify-between t-card-muted px-3 py-2.5"
              >
                <div className="min-w-0 pr-2">
                  <div className="text-xs font-bold truncate flex items-center gap-1.5">
                    <span>{ex.name}</span>
                    {isPr && (
                      <span className="text-[9px] px-1.5 py-0.5 rounded t-pill-soft font-bold">最佳</span>
                    )}
                  </div>
                  <div className="text-[11px] tabular-nums opacity-60">
                    {ex.durationMin} 分钟{ex.distanceKm ? ` · ${ex.distanceKm} km` : ''}
                    {ex.sets && ex.sets.length > 0 ? ` · ${ex.sets.length} 组 ${vol} kg` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0 tabular-nums">
                  <span className="text-xs font-bold" style={{ color: 'var(--t-protein)' }}>
                    -{ex.caloriesBurned}
                  </span>
                  <button
                    onClick={() => onDeleteExercise(ex.id)}
                    className="opacity-45 hover:opacity-100"
                    style={{ color: 'var(--t-danger)' }}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
