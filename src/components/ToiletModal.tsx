import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Clock,
  Leaf,
  Loader2,
  Minus,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  BowelFeeling,
  BowelMovementEntry,
  CountryCode,
  DailyBodyMetric,
  FoodLogEntry,
  Gender,
  StoolColor,
  StoolForm,
  VisionApiSettings,
} from '../types/health';
import {
  BOWEL_FEELING_META,
  STOOL_COLOR_META,
  STOOL_FORM_META,
  assessToiletAndDietHealth,
  getToiletDailyRecommendation,
} from '../utils/toiletHealth';
import { TimePickerModal } from './TimePickerModal';
import { getCountryClockInfo } from '../data/countries';
import {
  getCachedToiletHealthReview,
  hasConfiguredAiModel,
  verifyToiletHealthWithAI,
  type AiToiletClinicalResult,
} from '../services/standardVerifierService';
import {
  AI_DAILY_SYNC_EVENT,
  NO_HEALTH_DATA_ERROR,
} from '../services/aiDailyScheduler';

interface ToiletModalProps {
  isOpen: boolean;
  selectedDate: string;
  currentTimeStr: string;
  countryCode: CountryCode;
  gender: Gender;
  age: number;
  bodyMetrics: Record<string, DailyBodyMetric>;
  dayFoods: FoodLogEntry[];
  prevDayFoods: FoodLogEntry[];
  visionSettings: VisionApiSettings;
  hasUserData?: boolean;
  onSaveMetric: (updated: DailyBodyMetric) => void;
  onClose: () => void;
}

const FORM_OPTIONS: StoolForm[] = ['ideal_smooth', 'hard_lumps', 'soft_mushy', 'watery'];
const COLOR_OPTIONS: StoolColor[] = [
  'normal_brown',
  'greenish',
  'pale_clay',
  'dark_tarry',
  'reddish',
];
const FEELING_OPTIONS: BowelFeeling[] = [
  'comfortable',
  'bloated',
  'cramping',
  'straining',
  'urgent',
];

export const ToiletModal: React.FC<ToiletModalProps> = ({
  isOpen,
  selectedDate,
  currentTimeStr,
  countryCode,
  gender,
  age,
  bodyMetrics,
  dayFoods,
  prevDayFoods,
  visionSettings,
  hasUserData,
  onSaveMetric,
  onClose,
}) => {
  const [addingBowel, setAddingBowel] = useState(false);
  const [bTime, setBTime] = useState(() => getCountryClockInfo(countryCode, new Date()).timeStr || currentTimeStr);
  const [isCustomBTime, setIsCustomBTime] = useState(false);
  const [timePickerOpen, setTimePickerOpen] = useState(false);

  useEffect(() => {
    if (!isOpen || !addingBowel || isCustomBTime || timePickerOpen) return;
    let timerId: number | null = null;
    const syncNow = () => {
      setBTime(getCountryClockInfo(countryCode, new Date()).timeStr);
    };
    const schedule = () => {
      if (timerId !== null) window.clearTimeout(timerId);
      const delay = 1000 - (Date.now() % 1000) + 15;
      timerId = window.setTimeout(() => {
        syncNow();
        schedule();
      }, delay);
    };
    syncNow();
    schedule();
    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [isOpen, addingBowel, isCustomBTime, timePickerOpen, countryCode]);
  const [bForm, setBForm] = useState<StoolForm>('ideal_smooth');
  const [bColor, setBColor] = useState<StoolColor>('normal_brown');
  const [bFeeling, setBFeeling] = useState<BowelFeeling>('comfortable');

  const hasAiApi = hasConfiguredAiModel(visionSettings);
  const [aiReview, setAiReview] = useState<AiToiletClinicalResult | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiErr, setAiErr] = useState<string | null>(null);

  const metric: DailyBodyMetric = bodyMetrics[selectedDate] ?? {
    date: selectedDate,
    waterMl: 0,
  };
  const urinationCount = metric.urinationCount ?? 0;
  const bowelLogs = metric.bowelLogs ?? [];

  const rec = useMemo(
    () => getToiletDailyRecommendation(countryCode, age, selectedDate, bodyMetrics),
    [countryCode, age, selectedDate, bodyMetrics]
  );

  const assessment = useMemo(
    () =>
      assessToiletAndDietHealth({
        countryCode,
        gender,
        age,
        selectedDate,
        bodyMetrics,
        dayFoods,
        prevDayFoods,
      }),
    [countryCode, gender, age, selectedDate, bodyMetrics, dayFoods, prevDayFoods]
  );

  const bowelSig = bowelLogs.map((b) => `${b.id}-${b.form}-${b.color}-${b.feeling ?? ''}`).join('|');
  const foodSig = dayFoods.map((f) => f.id).join(',');
  const effectiveHasUserData =
    hasUserData ??
    (bowelLogs.length > 0 ||
      urinationCount > 0 ||
      dayFoods.length > 0 ||
      prevDayFoods.length > 0 ||
      (metric.waterMl ?? 0) > 0);

  const runAiToiletReview = async (forceRefresh = true) => {
    if (!hasAiApi) return;
    if (!effectiveHasUserData) {
      setAiLoading(false);
      setAiErr(NO_HEALTH_DATA_ERROR);
      return;
    }
    setAiLoading(true);
    setAiErr(null);
    try {
      const res = await verifyToiletHealthWithAI({
        countryCode,
        gender,
        age,
        selectedDate,
        bodyMetrics,
        dayFoods,
        prevDayFoods,
        visionSettings,
        hasUserData: effectiveHasUserData,
        forceRefresh,
      });
      setAiReview(res);
    } catch (err) {
      setAiErr(err instanceof Error ? err.message : 'AI 复核暂时不可用');
    } finally {
      setAiLoading(false);
    }
  };

  // 打开如厕弹窗或记录排尿/排便时仅读取本地缓存，绝不自动消耗大模型 API
  useEffect(() => {
    if (!hasAiApi) {
      setAiReview(null);
      setAiErr(null);
      setAiLoading(false);
      return;
    }
    if (!isOpen) return;
    const syncFromCache = () => {
      const cached = getCachedToiletHealthReview({
        countryCode,
        gender,
        age,
        selectedDate,
        bodyMetrics,
        dayFoods,
        prevDayFoods,
        visionSettings,
      });
      setAiReview(cached);
      if (cached) setAiErr(null);
    };
    setAiErr(null);
    syncFromCache();
    window.addEventListener(AI_DAILY_SYNC_EVENT, syncFromCache);
    return () => {
      window.removeEventListener(AI_DAILY_SYNC_EVENT, syncFromCache);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, hasAiApi, countryCode, gender, age, selectedDate, urinationCount, bowelSig, foodSig]);

  if (!isOpen) return null;

  const updateUrination = (delta: number) => {
    const next = Math.max(0, urinationCount + delta);
    onSaveMetric({ ...metric, urinationCount: next });
  };

  const handleAddBowel = () => {
    const entry: BowelMovementEntry = {
      id: `bowel-${Date.now()}`,
      time: bTime || currentTimeStr,
      form: bForm,
      color: bColor,
      feeling: bFeeling,
    };
    const nextLogs = [...bowelLogs, entry].sort((a, b) => a.time.localeCompare(b.time));
    onSaveMetric({ ...metric, bowelLogs: nextLogs });
    setAddingBowel(false);
    setBForm('ideal_smooth');
    setBColor('normal_brown');
    setBFeeling('comfortable');
  };

  const handleDeleteBowel = (id: string) => {
    onSaveMetric({ ...metric, bowelLogs: bowelLogs.filter((b) => b.id !== id) });
  };

  const assessmentStyle = (() => {
    switch (assessment.level) {
      case 'medical':
        return {
          bg: 'rgba(201, 68, 58, 0.14)',
          color: 'var(--t-danger)',
          Icon: ShieldAlert,
        };
      case 'attention':
        return {
          bg: 'rgba(189, 132, 56, 0.16)',
          color: 'var(--t-fat)',
          Icon: AlertTriangle,
        };
      case 'mild':
        return {
          bg: 'var(--t-accent-soft)',
          color: 'var(--t-accent-soft-text)',
          Icon: Sparkles,
        };
      default:
        return {
          bg: 'var(--t-accent-soft)',
          color: 'var(--t-protein)',
          Icon: CheckCircle2,
        };
    }
  })();

  const AssessIcon = assessmentStyle.Icon;

  return (
    <div className="fixed inset-0 z-50 t-modal-backdrop flex items-end sm:items-center justify-center">
      <div className="w-full max-w-lg max-h-[92vh] rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden t-modal-glass">
        {/* 顶栏 */}
        <div
          className="px-4 py-3.5 flex items-center justify-between shrink-0"
          style={{ borderBottom: '1px solid var(--t-border)' }}
        >
          <span className="text-sm font-bold flex items-center gap-1.5">
            <Leaf className="w-4 h-4" style={{ color: 'var(--t-protein)' }} />
            如厕节律
          </span>
          <button onClick={onClose} className="p-1.5 rounded-full t-card-muted">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
          {/* 当前国家分龄推荐参考（含跨日动态排便推荐） */}
          <div className="t-card-muted p-3.5 space-y-2">
            <div className="grid grid-cols-2 gap-2 text-center tabular-nums">
              <div className="t-card py-2.5 px-2">
                <div className="text-[11px]" style={{ color: 'var(--t-text-secondary)' }}>
                  今日排尿参考
                </div>
                <div className="text-base font-extrabold mt-0.5">
                  {rec.urinationMin}–{rec.urinationMax} 次
                </div>
              </div>
              <div className="t-card py-2.5 px-2">
                <div className="text-[11px]" style={{ color: 'var(--t-text-secondary)' }}>
                  今日排便参考
                </div>
                <div className="text-base font-extrabold mt-0.5">
                  {rec.bowelMinToday === rec.bowelMaxToday
                    ? `${rec.bowelMinToday} 次`
                    : `${rec.bowelMinToday}–${rec.bowelMaxToday} 次`}
                </div>
              </div>
            </div>
          </div>

          {/* 当日快速计数：排尿 + 排便 */}
          <div className="grid grid-cols-2 gap-2.5">
            {/* 排尿计数 */}
            <div className="t-card-muted p-3.5 flex flex-col justify-between gap-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold">排尿</span>
                <span className="tabular-nums font-extrabold text-base">{urinationCount} 次</span>
              </div>
              <div className="flex gap-1.5">
                <button
                  onClick={() => updateUrination(-1)}
                  disabled={urinationCount <= 0}
                  className="flex-1 py-1.5 rounded-xl t-card flex items-center justify-center disabled:opacity-30 active:scale-95 transition"
                  aria-label="减少排尿次数"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => updateUrination(1)}
                  className="flex-1 py-1.5 rounded-xl t-btn-accent flex items-center justify-center active:scale-95 transition"
                  aria-label="增加排尿次数"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* 排便计数与详录入口 */}
            <div className="t-card-muted p-3.5 flex flex-col justify-between gap-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold">排便</span>
                <span className="tabular-nums font-extrabold text-base">{bowelLogs.length} 次</span>
              </div>
              <button
                onClick={() => {
                  setIsCustomBTime(false);
                  setBTime(getCountryClockInfo(countryCode, new Date()).timeStr);
                  setAddingBowel((v) => !v);
                }}
                className="w-full py-1.5 rounded-xl t-btn-accent text-xs font-bold flex items-center justify-center gap-1 active:scale-95 transition"
              >
                <Plus className="w-3.5 h-3.5" /> {addingBowel ? '收起录入' : '记一次排便'}
              </button>
            </div>
          </div>

          {/* 录入单次排便形态、色泽与体感 */}
          {addingBowel && (
            <div className="t-card-muted p-3.5 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold">本次排便状态</span>
                <button
                  type="button"
                  onClick={() => setTimePickerOpen(true)}
                  className="inline-flex items-center gap-1 t-card px-2.5 py-1 rounded-full text-[11px] font-bold tabular-nums active:scale-95 transition"
                >
                  <Clock className="w-3 h-3 opacity-60" />
                  <span>{bTime}</span>
                  <ChevronDown className="w-3 h-3 opacity-45" />
                </button>
              </div>

              {/* 形态 */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold" style={{ color: 'var(--t-text-secondary)' }}>
                  性状参考
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {FORM_OPTIONS.map((fk) => {
                    const meta = STOOL_FORM_META[fk];
                    const active = bForm === fk;
                    return (
                      <button
                        key={fk}
                        onClick={() => setBForm(fk)}
                        className={`p-2 rounded-xl text-left transition ${
                          active ? 't-btn-accent' : 't-card'
                        }`}
                      >
                        <div className="text-xs font-bold">{meta.label}</div>
                        <div className="text-[10px] opacity-75 mt-0.5 leading-snug">
                          {meta.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 色泽 */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold" style={{ color: 'var(--t-text-secondary)' }}>
                  色泽参考
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {COLOR_OPTIONS.map((ck) => {
                    const meta = STOOL_COLOR_META[ck];
                    const active = bColor === ck;
                    return (
                      <button
                        key={ck}
                        onClick={() => setBColor(ck)}
                        className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 transition ${
                          active ? 't-btn-accent' : 't-card'
                        }`}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full border border-white/40 shrink-0"
                          style={{ backgroundColor: meta.swatch }}
                        />
                        {meta.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 体感 */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold" style={{ color: 'var(--t-text-secondary)' }}>
                  伴随体感
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {FEELING_OPTIONS.map((flk) => (
                    <button
                      key={flk}
                      onClick={() => setBFeeling(flk)}
                      className={`px-2.5 py-1 rounded-xl text-xs font-semibold transition ${
                        bFeeling === flk ? 't-btn-accent' : 't-card'
                      }`}
                    >
                      {BOWEL_FEELING_META[flk]}
                    </button>
                  ))}
                </div>
              </div>

              <button
                onClick={handleAddBowel}
                className="w-full py-2.5 rounded-2xl t-btn-accent text-xs font-bold"
              >
                保存本次记录
              </button>
            </div>
          )}

          {/* 今日排便明细 */}
          {bowelLogs.length > 0 && (
            <div className="space-y-1.5">
              <div className="text-[11px] font-semibold px-0.5" style={{ color: 'var(--t-text-secondary)' }}>
                今日排便明细
              </div>
              {bowelLogs.map((entry, idx) => {
                const fMeta = STOOL_FORM_META[entry.form];
                const cMeta = STOOL_COLOR_META[entry.color];
                return (
                  <div
                    key={entry.id}
                    className="t-card-muted px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-wrap">
                      <span className="tabular-nums font-bold opacity-65">
                        #{idx + 1} · {entry.time}
                      </span>
                      <span className="font-bold">{fMeta.label}</span>
                      <span className="inline-flex items-center gap-1 text-[11px] opacity-80">
                        <span
                          className="w-2 h-2 rounded-full"
                          style={{ backgroundColor: cMeta.swatch }}
                        />
                        {cMeta.label}
                      </span>
                      {entry.feeling && entry.feeling !== 'comfortable' && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded-full t-card">
                          {BOWEL_FEELING_META[entry.feeling]}
                        </span>
                      )}
                    </div>
                    <button
                      onClick={() => handleDeleteBowel(entry.id)}
                      className="p-1 opacity-45 hover:opacity-100 shrink-0"
                      style={{ color: 'var(--t-danger)' }}
                      aria-label="删除记录"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          {/* 结合当日饮食/零食的综合健康评定（有记录或异常警示时展示） */}
          {(bowelLogs.length > 0 || urinationCount > 0 || assessment.level !== 'calm') && (
            <div
              className="rounded-2xl p-3.5 space-y-2"
              style={{ backgroundColor: assessmentStyle.bg }}
            >
              <div
                className="text-xs font-bold flex items-center gap-1.5"
                style={{ color: assessmentStyle.color }}
              >
                <AssessIcon className="w-4 h-4 shrink-0" />
                <span>{assessment.title}</span>
              </div>
              <p className="text-xs leading-relaxed" style={{ color: 'var(--t-text-primary)' }}>
                {assessment.summary}
              </p>
              {assessment.dietCorrelation && (
                <p
                  className="text-[11px] leading-relaxed font-medium"
                  style={{ color: 'var(--t-text-secondary)' }}
                >
                  {assessment.dietCorrelation}
                </p>
              )}
              <p
                className="text-[11px] leading-relaxed pt-1.5"
                style={{
                  borderTop: '1px solid var(--t-border)',
                  color: 'var(--t-text-primary)',
                }}
              >
                调养建议：{assessment.advice}
              </p>
            </div>
          )}

          {/* 若用户已接入自定义大模型 API，自动灵活调用 AI 核验标准与饮食关联（明确标注仅供参考） */}
          {hasAiApi && (
            <div className="t-card-muted rounded-2xl p-3.5 space-y-2 text-xs">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold flex items-center gap-1.5">
                  {aiLoading ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" style={{ color: 'var(--t-protein)' }} />
                  ) : (
                    <ShieldCheck className="w-3.5 h-3.5" style={{ color: 'var(--t-protein)' }} />
                  )}
                  AI 临床标准与饮食复核
                </span>
                <button
                  type="button"
                  onClick={() => void runAiToiletReview(true)}
                  disabled={aiLoading}
                  className="text-[11px] font-semibold opacity-70 hover:opacity-100 inline-flex items-center gap-1 disabled:opacity-35"
                >
                  <RefreshCw className={`w-3 h-3 ${aiLoading ? 'animate-spin' : ''}`} />
                  {aiReview ? '重新复核' : '立即复核'}
                </button>
              </div>

              {aiLoading && !aiReview && (
                <div className="text-[11px] opacity-65">复核中...</div>
              )}

              {aiErr && (
                <div className="text-[11px]" style={{ color: 'var(--t-danger)' }}>
                  {aiErr}
                </div>
              )}

              {aiReview && (
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 text-[11px]">
                    <span className="px-2 py-0.5 rounded-full t-pill-soft font-bold shrink-0">
                      标准核验：{aiReview.standardVerdict}
                    </span>
                    <span style={{ color: 'var(--t-text-secondary)' }}>{aiReview.standardNote}</span>
                  </div>
                  <p className="text-xs leading-relaxed">{aiReview.clinicalSummary}</p>
                  <p className="text-[11px] leading-relaxed" style={{ color: 'var(--t-text-secondary)' }}>
                    {aiReview.dietLinkNote}
                  </p>
                  <p className="text-[11px] leading-relaxed font-medium">
                    参考建议：{aiReview.gentleAdvice}
                  </p>
                  <div
                    className="text-[10px] opacity-60 pt-1.5 leading-snug"
                    style={{ borderTop: '1px solid var(--t-border)' }}
                  >
                    {aiReview.modelName} · {aiReview.checkedAt}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
      <TimePickerModal
        isOpen={timePickerOpen}
        title="选择如厕时间"
        initialTime={bTime}
        onConfirm={(next) => {
          setBTime(next);
          setIsCustomBTime(true);
          setTimePickerOpen(false);
        }}
        onCancel={() => setTimePickerOpen(false)}
      />
    </div>
  );
};
