import React, { useEffect, useState } from 'react';
import {
  ChevronRight,
  Droplets,
  Dumbbell,
  Flame,
  Footprints,
  Loader2,
  RefreshCw,
  Sparkles,
  Utensils,
  X,
} from 'lucide-react';
import type {
  DailyTargets,
  ExerciseLogEntry,
  FoodLogEntry,
  UserProfile,
} from '../types/health';
import type { DailyExerciseRecommendation } from '../utils/exerciseRecommendation';
import {
  getAiExerciseRecommendation,
  getCachedAiExerciseRecommendation,
  hasConfiguredAiModel,
  type AiExerciseRecommendationResult,
} from '../services/standardVerifierService';
import { getActiveVisionModel } from '../services/visionService';
import {
  AI_DAILY_SYNC_EVENT,
  NO_HEALTH_DATA_ERROR,
} from '../services/aiDailyScheduler';

interface DailyExerciseRecommendationCardProps {
  recommendation: DailyExerciseRecommendation;
  profile: UserProfile;
  targets: DailyTargets;
  dayFoods: FoodLogEntry[];
  dayExercises: ExerciseLogEntry[];
  hasUserData?: boolean;
  onOpenDietModal?: () => void;
  onOpenStepsModal?: () => void;
  onOpenExerciseModal?: () => void;
  onOpenWaterModal?: () => void;
  onOpenSettings?: () => void;
}

function formatDateSlash(d: string | null): string {
  return d ? d.replace(/-/g, '/') : '';
}

export const DailyExerciseRecommendationCard: React.FC<DailyExerciseRecommendationCardProps> = ({
  recommendation: rec,
  profile,
  targets,
  dayFoods,
  dayExercises,
  hasUserData,
  onOpenDietModal,
  onOpenStepsModal,
  onOpenExerciseModal,
}) => {
  const [aiResult, setAiResult] = useState<AiExerciseRecommendationResult | null>(() =>
    getCachedAiExerciseRecommendation(profile, rec)
  );
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const hasAi = hasConfiguredAiModel(profile.visionSettings);
  const activeModel = getActiveVisionModel(profile.visionSettings);
  const effectiveHasUserData = hasUserData ?? rec.isActive;

  // 仅同步本地缓存与每日凌晨 3 点定时任务结果，切换页面/弹窗绝不自动发起大模型网络请求
  const cacheSyncKey = JSON.stringify({
    active: rec.isActive,
    mid: activeModel?.id ?? '',
    mn: activeModel?.model ?? '',
    c: profile.countryCode,
    a: profile.age,
    g: profile.gender,
    w: profile.weightKg,
    h: profile.heightCm,
    bf: profile.bodyFatPct ?? null,
    wa: profile.waistCm ?? null,
    d: rec.selectedDate,
    fd: rec.firstDataDate,
    ik: rec.dayIntakeKcal,
    ic: Math.round(rec.dayIntakeCarbs),
    cs: Math.round(rec.completedSteps / 200) * 200,
    cm: rec.completedStructuredMin,
    ck: rec.completedStructuredKcal,
    sl: rec.sleepHours ?? null,
    gi: rec.giCautionActive,
    rs: rec.recommendedSteps,
    rm: rec.recommendedActiveMin,
    rk: rec.recommendedTotalKcal,
    rw: rec.recommendedWaterMl,
    na: Math.round(rec.dayIntakeSodiumMg / 200) * 200,
    wt: Math.round(rec.waterMl / 200) * 200,
  });

  useEffect(() => {
    if (!rec.isActive || !hasAi) {
      setAiResult(null);
      setAiLoading(false);
      setAiError(null);
      return;
    }
    const syncFromCache = () => {
      const cached = getCachedAiExerciseRecommendation(profile, rec);
      setAiResult(cached);
      if (cached) setAiError(null);
    };
    setAiError(null);
    syncFromCache();
    window.addEventListener(AI_DAILY_SYNC_EVENT, syncFromCache);
    return () => {
      window.removeEventListener(AI_DAILY_SYNC_EVENT, syncFromCache);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cacheSyncKey, hasAi]);

  const runManualAiRec = async () => {
    if (!hasAi || aiLoading) return;
    if (!effectiveHasUserData || !rec.isActive) {
      setAiError(NO_HEALTH_DATA_ERROR);
      return;
    }
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await getAiExerciseRecommendation({
        profile,
        targets,
        scientificRec: rec,
        dayFoods,
        dayExercises,
        hasUserData: effectiveHasUserData,
        forceRefresh: true,
      });
      setAiResult(res);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'AI 推荐失败');
    } finally {
      setAiLoading(false);
    }
  };

  // 未启用状态：尚无任何数据，或查看早于首次有数据日期
  if (!rec.isActive) {
    return (
      <div className="t-card p-3.5 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-sm font-bold">
            <Flame className="w-4 h-4" style={{ color: 'var(--t-protein)' }} />
            <span>每日推荐运动量</span>
          </div>
          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full t-card-muted opacity-70">
            {rec.inactiveReason === 'before_first_data'
              ? `早于 ${formatDateSlash(rec.firstDataDate)}`
              : '待记录数据'}
          </span>
        </div>

        {rec.inactiveReason === 'no_data_yet' &&
          (onOpenDietModal || onOpenStepsModal || onOpenExerciseModal) && (
            <div className="grid grid-cols-3 gap-1.5">
              {onOpenDietModal && (
                <button
                  onClick={onOpenDietModal}
                  className="py-1.5 rounded-xl t-card-muted text-[11px] font-bold flex items-center justify-center gap-1 active:scale-95 transition"
                >
                  <Utensils className="w-3 h-3" /> 记饮食
                </button>
              )}
              {onOpenStepsModal && (
                <button
                  onClick={onOpenStepsModal}
                  className="py-1.5 rounded-xl t-card-muted text-[11px] font-bold flex items-center justify-center gap-1 active:scale-95 transition"
                >
                  <Footprints className="w-3 h-3" /> 步数
                </button>
              )}
              {onOpenExerciseModal && (
                <button
                  onClick={onOpenExerciseModal}
                  className="py-1.5 rounded-xl t-btn-accent text-[11px] font-bold flex items-center justify-center gap-1 active:scale-95 transition"
                >
                  <Dumbbell className="w-3 h-3" /> 记运动
                </button>
              )}
            </div>
          )}

        {hasAi && (
          <div
            className="pt-2 space-y-1.5"
            style={{ borderTop: '1px solid var(--t-border)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => void runManualAiRec()}
                className="flex items-center gap-1.5 min-w-0 text-xs font-bold text-left"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--t-accent)' }} />
                <span className="truncate">AI 综合推荐</span>
              </button>
              <button
                type="button"
                onClick={() => void runManualAiRec()}
                className="p-1 rounded-full t-card-muted active:scale-95 transition"
                aria-label="手动调用 AI 推荐"
              >
                <RefreshCw className="w-3 h-3" />
              </button>
            </div>
            {aiError && (
              <div className="text-[11px]" style={{ color: 'var(--t-danger)' }}>
                {aiError}
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  const intensityToneStyle: React.CSSProperties =
    rec.intensityLevel === 'recovery'
      ? { backgroundColor: 'rgba(201, 68, 58, 0.13)', color: 'var(--t-danger)' }
      : { backgroundColor: 'var(--t-accent-soft)', color: 'var(--t-accent-soft-text)' };

  const conciseRemain =
    rec.remainingSteps > 0
      ? `还差 ${rec.remainingSteps.toLocaleString()} 步`
      : rec.overallCompletionPct >= 100
        ? '今日运动量已达标'
        : '今日步数已达标';

  return (
    <div className="t-card p-3.5 space-y-2.5">
      {/* 精简单行顶栏（已移除方案展开按钮） */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Flame className="w-4 h-4 shrink-0" style={{ color: 'var(--t-protein)' }} />
          <span className="text-sm font-bold truncate">每日推荐运动量</span>
          {hasAi && aiResult && (
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full t-btn-accent inline-flex items-center gap-0.5 shrink-0">
              <Sparkles className="w-2.5 h-2.5" /> AI
            </span>
          )}
        </div>
        <span
          className="text-[10px] font-bold px-2.5 py-0.5 rounded-full shrink-0"
          style={intensityToneStyle}
        >
          {rec.intensityLabel}
        </span>
      </div>

      {/* 四核心数值（2×2 平衡液态玻璃栅格：推荐步数 / 推荐时长 / 总消耗 / 推荐饮水） */}
      <div className="grid grid-cols-2 gap-2 tabular-nums">
        <div className="t-card-muted px-3 py-2">
          <div className="text-[10px] opacity-60">推荐步数</div>
          <div className="text-[15px] font-extrabold leading-tight mt-0.5">
            {rec.recommendedSteps.toLocaleString()}
            <span className="text-[10px] font-normal opacity-60 ml-0.5">步</span>
          </div>
          <div className="text-[10px] opacity-55 mt-0.5 truncate">
            已走 {rec.completedSteps.toLocaleString()} · 约 {rec.recommendedStepKcal} kcal
          </div>
        </div>

        <div className="t-card-muted px-3 py-2">
          <div className="text-[10px] opacity-60">推荐时长</div>
          <div className="text-[15px] font-extrabold leading-tight mt-0.5">
            {rec.recommendedActiveMin}
            <span className="text-[10px] font-normal opacity-60 ml-0.5">分钟</span>
          </div>
          <div className="text-[10px] opacity-55 mt-0.5 truncate">
            专项已做 {rec.completedStructuredMin} 分钟
          </div>
        </div>

        <div className="t-card-muted px-3 py-2">
          <div className="text-[10px] opacity-60">总活动消耗</div>
          <div className="text-[15px] font-extrabold leading-tight mt-0.5">
            {rec.recommendedTotalKcal}
            <span className="text-[10px] font-normal opacity-60 ml-0.5">kcal</span>
          </div>
          <div className="text-[10px] opacity-55 mt-0.5 truncate">
            已耗 {rec.completedTotalKcal} kcal
          </div>
        </div>

        <div className="t-card-muted px-3 py-2">
          <div className="text-[10px] opacity-65 flex items-center gap-1">
            <Droplets className="w-3 h-3 shrink-0" style={{ color: 'var(--t-water)' }} />
            <span>推荐饮水</span>
          </div>
          <div className="text-[15px] font-extrabold leading-tight mt-0.5">
            {rec.recommendedWaterMl.toLocaleString()}
            <span className="text-[10px] font-normal opacity-60 ml-0.5">ml</span>
          </div>
          <div className="text-[10px] opacity-55 mt-0.5 truncate">
            已饮 {rec.completedWaterMl.toLocaleString()} ml
          </div>
        </div>
      </div>

      {/* 极简进度条 + 单行剩余提示 */}
      <div className="space-y-1">
        <div className="h-1.5 rounded-full t-card-muted overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-300"
            style={{
              width: `${rec.overallCompletionPct}%`,
              backgroundColor: 'var(--t-protein)',
            }}
          />
        </div>
        <div
          className="flex items-center justify-between text-[11px] tabular-nums"
          style={{ color: 'var(--t-text-secondary)' }}
        >
          <span className="truncate pr-2">{conciseRemain}</span>
          <span className="font-bold shrink-0">{rec.overallCompletionPct}%</span>
        </div>
      </div>

      {/* 大模型综合推荐区（仅导入 API 后展示，手动点击或凌晨 3 点定时刷新） */}
      {hasAi && (
        <div
          className="pt-2.5 space-y-2"
          style={{ borderTop: '1px solid var(--t-border)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              disabled={aiLoading}
              onClick={() => void runManualAiRec()}
              className="flex items-center gap-1.5 min-w-0 text-xs font-bold text-left disabled:opacity-60"
            >
              <Sparkles className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--t-accent)' }} />
              <span className="truncate">AI 综合推荐</span>
              {aiResult && (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full t-pill-soft shrink-0">
                  标准{aiResult.standardVerdict}
                </span>
              )}
            </button>
            <button
              type="button"
              disabled={aiLoading}
              onClick={() => void runManualAiRec()}
              className="p-1 rounded-full t-card-muted active:scale-95 transition disabled:opacity-40"
              aria-label="刷新 AI 推荐"
            >
              <RefreshCw className={`w-3 h-3 ${aiLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {aiLoading && !aiResult && (
            <div
              className="flex items-center gap-1.5 text-[11px]"
              style={{ color: 'var(--t-text-secondary)' }}
            >
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
              <span>分析中…</span>
            </div>
          )}

          {aiError && !aiLoading && (
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span style={{ color: 'var(--t-danger)' }} className="truncate">
                {aiError}
              </span>
              <button
                type="button"
                onClick={() => void runManualAiRec()}
                className="text-[10px] font-bold px-2 py-0.5 rounded-lg t-card-muted shrink-0"
              >
                重试
              </button>
            </div>
          )}

          {aiResult && (
            <div className="space-y-1.5 text-[11px]">
              <div className="grid grid-cols-2 gap-1.5 tabular-nums font-bold">
                <div className="t-card-muted px-2.5 py-1.5 rounded-xl flex items-center justify-between">
                  <span className="text-[10px] opacity-60 font-normal">步数</span>
                  <span>{aiResult.recommendedSteps.toLocaleString()} 步</span>
                </div>
                <div className="t-card-muted px-2.5 py-1.5 rounded-xl flex items-center justify-between">
                  <span className="text-[10px] opacity-60 font-normal">时长</span>
                  <span>{aiResult.recommendedActiveMin} 分钟</span>
                </div>
                <div className="t-card-muted px-2.5 py-1.5 rounded-xl flex items-center justify-between">
                  <span className="text-[10px] opacity-60 font-normal">消耗</span>
                  <span>{aiResult.recommendedTotalKcal} kcal</span>
                </div>
                <div className="t-card-muted px-2.5 py-1.5 rounded-xl flex items-center justify-between">
                  <span className="text-[10px] opacity-60 font-normal">饮水</span>
                  <span>{aiResult.recommendedWaterMl.toLocaleString()} ml</span>
                </div>
              </div>
              <div className="font-semibold leading-snug">{aiResult.headline}</div>
              <div className="opacity-75 leading-relaxed">{aiResult.rationale}</div>
              <div className="text-[10px] opacity-50 leading-snug">
                {aiResult.modelName}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

/**
 * 今日页精简单行液态玻璃入口条（兼容全部 9 套架构，点击查看完整科学 + AI 每日运动推荐弹窗）
 */
export const DailyExerciseSummaryBar: React.FC<{
  recommendation: DailyExerciseRecommendation;
  hasAi: boolean;
  onOpenDetail: () => void;
}> = ({ recommendation: rec, hasAi, onOpenDetail }) => {
  return (
    <button
      type="button"
      onClick={onOpenDetail}
      className="w-full t-card px-3.5 py-2.5 flex items-center justify-between gap-2 text-left active:scale-[0.99] transition"
    >
      <div className="flex items-center gap-2 min-w-0">
        <div className="w-7 h-7 rounded-xl t-pill-soft flex items-center justify-center shrink-0">
          <Flame className="w-3.5 h-3.5" />
        </div>
        <div className="min-w-0">
          <div className="text-xs font-bold flex items-center gap-1.5">
            <span>每日推荐运动量</span>
            {rec.isActive && hasAi && (
              <span className="text-[9px] px-1.5 py-0.5 rounded-full t-pill-soft font-bold inline-flex items-center gap-0.5">
                <Sparkles className="w-2.5 h-2.5" /> AI
              </span>
            )}
          </div>
          <div
            className="text-[10px] tabular-nums truncate mt-0.5"
            style={{ color: 'var(--t-text-secondary)' }}
          >
            {rec.isActive
              ? `${rec.recommendedSteps.toLocaleString()} 步 · ${rec.recommendedActiveMin} 分 · ${rec.recommendedTotalKcal} kcal · 饮水 ${rec.recommendedWaterMl}ml`
              : rec.inactiveReason === 'before_first_data'
                ? '无当日数据'
                : '暂无数据'}
          </div>
        </div>
      </div>
      <ChevronRight className="w-4 h-4 opacity-45 shrink-0" />
    </button>
  );
};

/**
 * 每日推荐运动量液态玻璃详情弹窗（便于所有架构从今日页或步数弹窗一键查看完整科学 + AI 推荐）
 */
export const DailyExerciseRecommendationModal: React.FC<
  DailyExerciseRecommendationCardProps & { isOpen: boolean; onClose: () => void }
> = ({ isOpen, onClose, ...cardProps }) => {
  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 t-modal-backdrop flex items-end sm:items-center justify-center">
      <div className="w-full max-w-lg max-h-[88vh] rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden t-modal-glass">
        <div
          className="px-4 py-3 flex items-center justify-between shrink-0"
          style={{ borderBottom: '1px solid var(--t-border)' }}
        >
          <span className="text-sm font-bold flex items-center gap-1.5">
            <Flame className="w-4 h-4" style={{ color: 'var(--t-protein)' }} />
            每日推荐运动量
          </span>
          <button onClick={onClose} className="p-1.5 rounded-full t-card-muted">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-3.5">
          <DailyExerciseRecommendationCard {...cardProps} />
        </div>
      </div>
    </div>
  );
};
