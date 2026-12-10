import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  Clock,
  Leaf,
  Minus,
  Plus,
  Shield,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  BowelFeeling,
  BowelMovementEntry,
  BristolType,
  CountryCode,
  DailyBodyMetric,
  FoodLogEntry,
  Gender,
  StoolColor,
  UrineColorLevel,
  UrineSymptom,
  VisionApiSettings,
} from '../types/health';
import {
  BOWEL_FEELING_META,
  BRISTOL_SCALE_META,
  STOOL_COLOR_META,
  URINE_COLOR_META,
  URINE_SYMPTOM_META,
  assessToiletAndDietHealth,
  bristolToStoolForm,
  getToiletDailyRecommendation,
  resolveBowelBristol,
} from '../utils/toiletHealth';
import { TimePickerModal } from './TimePickerModal';
import { GestureSheet } from './GestureSheet';
import { ElasticScrollView } from './ElasticScrollView';
import { getCountryClockInfo } from '../data/countries';
import {
  getCachedToiletHealthReview,
  hasConfiguredAiModel,
  type AiToiletClinicalResult,
} from '../services/standardVerifierService';
import { AI_DAILY_SYNC_EVENT } from '../services/aiDailyScheduler';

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

const BRISTOL_OPTIONS: BristolType[] = [1, 2, 3, 4, 5, 6, 7];
const COLOR_OPTIONS: StoolColor[] = [
  'normal_brown',
  'dark_brown',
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
const URINE_LEVELS: UrineColorLevel[] = [1, 2, 3, 4, 5, 6, 7, 8];
const URINE_SYMPTOM_OPTIONS: UrineSymptom[] = ['foamy', 'dysuria', 'hematuria'];

const BristolMiniGlyph: React.FC<{ type: BristolType }> = ({ type }) => {
  switch (type) {
    case 1:
      return (
        <svg viewBox="0 0 36 14" className="w-8 h-3.5 shrink-0">
          <circle cx="6" cy="7" r="2.6" fill="currentColor" opacity="0.85" />
          <circle cx="14" cy="5.5" r="2.4" fill="currentColor" opacity="0.85" />
          <circle cx="21" cy="8.5" r="2.5" fill="currentColor" opacity="0.85" />
          <circle cx="29" cy="6.5" r="2.4" fill="currentColor" opacity="0.85" />
        </svg>
      );
    case 2:
      return (
        <svg viewBox="0 0 36 14" className="w-8 h-3.5 shrink-0">
          <circle cx="8" cy="7" r="3.4" fill="currentColor" opacity="0.85" />
          <circle cx="14.5" cy="6.5" r="3.6" fill="currentColor" opacity="0.85" />
          <circle cx="21.5" cy="7.5" r="3.6" fill="currentColor" opacity="0.85" />
          <circle cx="28" cy="7" r="3.3" fill="currentColor" opacity="0.85" />
        </svg>
      );
    case 3:
      return (
        <svg viewBox="0 0 36 14" className="w-8 h-3.5 shrink-0">
          <rect x="3" y="3.5" width="30" height="7" rx="3.5" fill="currentColor" opacity="0.85" />
          <path d="M12 4.5 L14 9.5 M22 4.5 L20 9.5" stroke="var(--t-card-bg)" strokeWidth="1.2" />
        </svg>
      );
    case 4:
      return (
        <svg viewBox="0 0 36 14" className="w-8 h-3.5 shrink-0">
          <path
            d="M4 8.5 C10 3.5, 26 3.5, 32 7.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="5.2"
            strokeLinecap="round"
            opacity="0.9"
          />
        </svg>
      );
    case 5:
      return (
        <svg viewBox="0 0 36 14" className="w-8 h-3.5 shrink-0">
          <rect x="3" y="4" width="8.5" height="6" rx="3" fill="currentColor" opacity="0.82" />
          <rect x="13.5" y="4.5" width="9" height="5.5" rx="2.7" fill="currentColor" opacity="0.82" />
          <rect x="24.5" y="4" width="8.5" height="6" rx="3" fill="currentColor" opacity="0.82" />
        </svg>
      );
    case 6:
      return (
        <svg viewBox="0 0 36 14" className="w-8 h-3.5 shrink-0">
          <path
            d="M3 9 Q7 4 11 7 Q15 3 19 8 Q23 4 27 8 Q30 5 33 9"
            fill="none"
            stroke="currentColor"
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity="0.8"
          />
        </svg>
      );
    case 7:
      return (
        <svg viewBox="0 0 36 14" className="w-8 h-3.5 shrink-0">
          <path
            d="M3 7 Q8 3.5 13 7 T23 7 T33 7"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            opacity="0.85"
          />
          <path
            d="M6 10.5 Q12 8.5 18 10.5 T30 10.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
            strokeLinecap="round"
            opacity="0.55"
          />
        </svg>
      );
  }
};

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
  const [bTime, setBTime] = useState(
    () => getCountryClockInfo(countryCode, new Date()).timeStr || currentTimeStr
  );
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

  const [bBristol, setBBristol] = useState<BristolType>(4);
  const [bColor, setBColor] = useState<StoolColor>('normal_brown');
  const [bFeeling, setBFeeling] = useState<BowelFeeling>('comfortable');

  const hasAiApi = hasConfiguredAiModel(visionSettings);
  const [aiReview, setAiReview] = useState<AiToiletClinicalResult | null>(null);

  const metric: DailyBodyMetric = bodyMetrics[selectedDate] ?? {
    date: selectedDate,
    waterMl: 0,
  };
  const urinationCount = metric.urinationCount ?? 0;
  const urineColorLevel = metric.urineColorLevel;
  const urineSymptoms = metric.urineSymptoms ?? [];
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

  const bowelSig = bowelLogs
    .map((b) => `${b.id}-${resolveBowelBristol(b)}-${b.color}-${b.feeling ?? ''}`)
    .join('|');
  const urineSig = `${urinationCount}-${urineColorLevel ?? ''}-${urineSymptoms.join(',')}`;
  const foodSig = dayFoods.map((f) => f.id).join(',');
  void hasUserData;

  useEffect(() => {
    if (!hasAiApi) {
      setAiReview(null);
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
    };
    syncFromCache();
    window.addEventListener(AI_DAILY_SYNC_EVENT, syncFromCache);
    return () => {
      window.removeEventListener(AI_DAILY_SYNC_EVENT, syncFromCache);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, hasAiApi, countryCode, gender, age, selectedDate, urineSig, bowelSig, foodSig]);

  if (!isOpen) return null;

  const updateUrination = (delta: number) => {
    const next = Math.max(0, urinationCount + delta);
    onSaveMetric({ ...metric, urinationCount: next });
  };

  const handleSelectUrineColor = (lvl: UrineColorLevel) => {
    onSaveMetric({
      ...metric,
      urineColorLevel: urineColorLevel === lvl ? undefined : lvl,
    });
  };

  const handleToggleUrineSymptom = (sym: UrineSymptom) => {
    const exists = urineSymptoms.includes(sym);
    const next = exists ? urineSymptoms.filter((s) => s !== sym) : [...urineSymptoms, sym];
    onSaveMetric({
      ...metric,
      urineSymptoms: next.length > 0 ? next : undefined,
    });
  };

  const handleAddBowel = () => {
    const entry: BowelMovementEntry = {
      id: `bowel-${Date.now()}`,
      time: bTime || currentTimeStr,
      form: bristolToStoolForm(bBristol),
      bristolType: bBristol,
      color: bColor,
      feeling: bFeeling,
    };
    const nextLogs = [...bowelLogs, entry].sort((a, b) => a.time.localeCompare(b.time));
    onSaveMetric({ ...metric, bowelLogs: nextLogs });
    setAddingBowel(false);
    setBBristol(4);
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
          bg: 'var(--t-danger-soft)',
          color: 'var(--t-danger)',
          Icon: ShieldAlert,
        };
      case 'attention':
        return {
          bg: 'var(--t-fat-soft)',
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
          Icon: Leaf,
        };
    }
  })();

  const AssessIcon = assessmentStyle.Icon;

  return (
    <>
      <GestureSheet
        isOpen={isOpen}
        onClose={onClose}
        pullToDismiss="drawer"
        closeOnBackdrop
        hasUnsavedChanges={addingBowel}
        backLayerKey="toilet-modal"
        sheetClassName="w-full max-w-lg max-h-[78dvh] sm:max-h-[80vh] rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden t-modal-glass"
      >
        {/* 顶栏 */}
        <div
          data-sheet-drag-zone="true"
          className="px-4 pt-1 pb-3 flex items-center justify-between shrink-0"
          style={{ borderBottom: '1px solid var(--t-border)' }}
        >
          <span className="text-sm font-bold flex items-center gap-1.5">
            <Leaf className="w-4 h-4" style={{ color: 'var(--t-protein)' }} />
            如厕节律
          </span>
        </div>

        <ElasticScrollView as="div" className="flex-1 min-h-0" innerClassName="p-4 space-y-3.5">
          {/* 硬编码高危医学红旗置顶警示卡 */}
          {assessment.redFlagReport.hasRedFlag && (
            <div
              className="rounded-2xl p-3.5 space-y-2"
              style={{
                backgroundColor: 'var(--t-danger-soft)',
                border: '1px solid color-mix(in srgb, var(--t-danger) 36%, transparent)',
              }}
            >
              <div
                className="text-xs font-extrabold flex items-center gap-1.5"
                style={{ color: 'var(--t-danger)' }}
              >
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>建议尽快线下就医</span>
              </div>
              <div className="text-xs leading-relaxed font-semibold">
                {assessment.redFlagReport.reasons.join('；')}
              </div>
              {assessment.redFlagReport.preVisitChecklist.length > 0 && (
                <ul className="space-y-1 text-[11px] opacity-85 list-disc pl-4">
                  {assessment.redFlagReport.preVisitChecklist.map((item, idx) => (
                    <li key={idx}>{item}</li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {/* 当前国家分龄推荐参考 */}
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

          {/* 1-8 级尿液色卡 + 伴随泌尿症状 */}
          <div className="t-card-muted p-3.5 space-y-2.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="font-bold">尿液色卡 (1–8级)</span>
              <span className="opacity-70 tabular-nums">
                {urineColorLevel
                  ? `${urineColorLevel}级 · ${URINE_COLOR_META[urineColorLevel].label}`
                  : '未选择'}
              </span>
            </div>
            <div className="grid grid-cols-8 gap-1.5">
              {URINE_LEVELS.map((lvl) => {
                const meta = URINE_COLOR_META[lvl];
                const active = urineColorLevel === lvl;
                return (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => handleSelectUrineColor(lvl)}
                    aria-label={`${lvl}级 ${meta.label}`}
                    className="h-8 rounded-xl flex items-center justify-center text-[11px] font-extrabold tabular-nums transition active:scale-95"
                    style={{
                      backgroundColor: meta.swatch,
                      color: lvl >= 6 ? '#FFFFFF' : '#2E2614',
                      border: active ? '2px solid var(--t-accent)' : '1px solid rgba(0,0,0,0.12)',
                      transform: active ? 'scale(1.06)' : undefined,
                    }}
                  >
                    {lvl}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
              {URINE_SYMPTOM_OPTIONS.map((sym) => {
                const active = urineSymptoms.includes(sym);
                const meta = URINE_SYMPTOM_META[sym];
                return (
                  <button
                    key={sym}
                    type="button"
                    onClick={() => handleToggleUrineSymptom(sym)}
                    className={`px-2.5 py-1 rounded-xl text-[11px] font-semibold transition active:scale-95 ${
                      active ? 't-btn-accent' : 't-card'
                    }`}
                    style={
                      active && meta.isRedFlag
                        ? { backgroundColor: 'var(--t-danger)', color: 'var(--t-danger-fg)' }
                        : undefined
                    }
                  >
                    {meta.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* 录入单次排便：Bristol 1-7 型 + 6 色 + 体感 */}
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

              {/* Bristol 1-7 型分类选择 */}
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold" style={{ color: 'var(--t-text-secondary)' }}>
                  布里斯托分类 (1–7型)
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {BRISTOL_OPTIONS.map((bt) => {
                    const meta = BRISTOL_SCALE_META[bt];
                    const active = bBristol === bt;
                    return (
                      <button
                        key={bt}
                        type="button"
                        onClick={() => setBBristol(bt)}
                        className={`p-2 rounded-xl text-left transition ${
                          active ? 't-btn-accent' : 't-card'
                        } ${bt === 7 ? 'col-span-2' : ''}`}
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-xs font-bold truncate">{meta.label}</span>
                          <BristolMiniGlyph type={bt} />
                        </div>
                        <div className="text-[10px] opacity-75 mt-0.5 leading-snug">
                          {meta.desc}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 6 色标签 */}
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
                        type="button"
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
                      type="button"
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
                type="button"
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
                const bt = resolveBowelBristol(entry);
                const bMeta = BRISTOL_SCALE_META[bt];
                const cMeta = STOOL_COLOR_META[entry.color] ?? STOOL_COLOR_META.normal_brown;
                return (
                  <div
                    key={entry.id}
                    className="t-card-muted px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0 flex-wrap">
                      <span className="tabular-nums font-bold opacity-65">
                        #{idx + 1} · {entry.time}
                      </span>
                      <span className="font-bold">{bMeta.label}</span>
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

          {/* 综合健康评定（未触发顶部红旗时展示） */}
          {!assessment.redFlagReport.hasRedFlag &&
            (bowelLogs.length > 0 ||
              urinationCount > 0 ||
              urineColorLevel !== undefined ||
              urineSymptoms.length > 0 ||
              assessment.level !== 'calm') && (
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

          {/* AI 临床标准与饮食复核（仅展示每日定时复盘缓存结果） */}
          {hasAiApi && aiReview && (
            <div className="t-card-muted rounded-2xl p-3.5 space-y-2 text-xs">
              <div className="flex items-center gap-1.5 font-bold">
                <Shield className="w-3.5 h-3.5" style={{ color: 'var(--t-protein)' }} />
                <span>AI 临床标准与饮食复核</span>
              </div>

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
                {aiReview.preVisitChecklist && aiReview.preVisitChecklist.length > 0 && (
                  <div
                    className="pt-1.5 space-y-1 text-[11px]"
                    style={{ borderTop: '1px solid var(--t-border)' }}
                  >
                    <div className="font-bold" style={{ color: 'var(--t-danger)' }}>
                      就医前记录要点
                    </div>
                    <ul className="list-disc pl-4 space-y-0.5 opacity-85">
                      {aiReview.preVisitChecklist.map((it, i) => (
                        <li key={i}>{it}</li>
                      ))}
                    </ul>
                  </div>
                )}
                <div
                  className="text-[10px] opacity-60 pt-1.5 leading-snug"
                  style={{ borderTop: '1px solid var(--t-border)' }}
                >
                  {aiReview.modelName} · {aiReview.checkedAt}
                </div>
              </div>
            </div>
          )}
        </ElasticScrollView>
      </GestureSheet>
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
    </>
  );
};
