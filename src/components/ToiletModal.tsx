import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  Clock,
  Leaf,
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
  UrineLogEntry,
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
  summarizeUrineLogs,
  updateBowelLogTime,
  updateUrineLogTime,
} from '../utils/toiletHealth';
import { msUntilNextMinute } from '../utils/rhythmControlsMath';
import { triggerKeyHaptic } from '../services/hapticFeedback';
import { TimePickerModal } from './TimePickerModal';
import { GestureSheet } from './GestureSheet';
import { SegmentedControl } from './SegmentedControl';
import { ElasticScrollView } from './ElasticScrollView';
import { FluidSurface } from './FluidSurface';
import {
  BristolScaleScrubber,
  RhythmSwipeTabs,
  RhythmUndoBar,
  UrineColorScrubber,
  type RhythmUndoItem,
} from './RhythmInlineControls';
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

type ToiletTab = 'urine' | 'bowel';

type TimePickerTarget =
  | 'new_urine'
  | 'new_bowel'
  | { kind: 'edit_urine'; entryId: string; initialTime: string }
  | { kind: 'edit_bowel'; entryId: string; initialTime: string }
  | null;

const COLOR_OPTIONS: Array<{ key: StoolColor; shortLabel: string }> = [
  { key: 'normal_brown', shortLabel: '黄褐' },
  { key: 'dark_brown', shortLabel: '深褐' },
  { key: 'greenish', shortLabel: '偏绿' },
  { key: 'pale_clay', shortLabel: '灰白' },
  { key: 'dark_tarry', shortLabel: '黑便' },
  { key: 'reddish', shortLabel: '红便' },
];

const FEELING_OPTIONS: Array<{ key: BowelFeeling; shortLabel: string }> = [
  { key: 'comfortable', shortLabel: '舒畅' },
  { key: 'bloated', shortLabel: '腹胀' },
  { key: 'cramping', shortLabel: '腹痛' },
  { key: 'straining', shortLabel: '费力' },
  { key: 'urgent', shortLabel: '急迫' },
];

const URINE_SYMPTOM_OPTIONS: UrineSymptom[] = ['foamy', 'dysuria', 'hematuria'];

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
  void hasUserData;
  const wasOpenRef = useRef(false);
  const prevDateRef = useRef(selectedDate);
  const undoTimerRef = useRef<number | null>(null);

  const metric: DailyBodyMetric = bodyMetrics[selectedDate] ?? {
    date: selectedDate,
    waterMl: 0,
  };
  const latestMetricRef = useRef(metric);
  latestMetricRef.current = metric;

  const [tab, setTab] = useState<ToiletTab>('urine');

  // Urine draft
  const [uTime, setUTime] = useState(
    () => getCountryClockInfo(countryCode, new Date()).timeStr || currentTimeStr
  );
  const [isCustomUTime, setIsCustomUTime] = useState(false);
  const [uColor, setUColor] = useState<UrineColorLevel>(2);
  const [uSymptoms, setUSymptoms] = useState<UrineSymptom[]>([]);

  // Bowel draft
  const [bTime, setBTime] = useState(
    () => getCountryClockInfo(countryCode, new Date()).timeStr || currentTimeStr
  );
  const [isCustomBTime, setIsCustomBTime] = useState(false);
  const [bBristol, setBBristol] = useState<BristolType>(4);
  const [bColor, setBColor] = useState<StoolColor>('normal_brown');
  const [bFeeling, setBFeeling] = useState<BowelFeeling>('comfortable');

  const [timePickerTarget, setTimePickerTarget] = useState<TimePickerTarget>(null);
  const [frozenNewTime, setFrozenNewTime] = useState<string>(uTime);
  const [undoItem, setUndoItem] = useState<RhythmUndoItem | null>(null);

  const hasAiApi = hasConfiguredAiModel(visionSettings);
  const [aiReview, setAiReview] = useState<AiToiletClinicalResult | null>(null);

  const clearUndo = useCallback(() => {
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    setUndoItem(null);
  }, []);

  const pushUndo = useCallback(
    (key: string, message: string, onUndoAction: () => void) => {
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current);
      }
      setUndoItem({
        key: `${key}-${Date.now()}`,
        message,
        onUndo: () => {
          triggerKeyHaptic('delete');
          onUndoAction();
          clearUndo();
        },
      });
      undoTimerRef.current = window.setTimeout(() => {
        undoTimerRef.current = null;
        setUndoItem(null);
      }, 3500);
    },
    [clearUndo]
  );

  useEffect(() => {
    return () => {
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current);
      }
    };
  }, []);

  // Initialize strictly on closed -> open transition or selectedDate change (never on clock ticks)
  useEffect(() => {
    const justOpened = isOpen && !wasOpenRef.current;
    const dateChanged = isOpen && prevDateRef.current !== selectedDate;
    if (justOpened || dateChanged) {
      const live = getCountryClockInfo(countryCode, new Date()).timeStr || currentTimeStr;
      setUTime(live);
      setBTime(live);
      setIsCustomUTime(false);
      setIsCustomBTime(false);
      setUColor(2);
      setUSymptoms([]);
      setBBristol(4);
      setBColor('normal_brown');
      setBFeeling('comfortable');
      setTimePickerTarget(null);
      clearUndo();
    }
    wasOpenRef.current = isOpen;
    prevDateRef.current = selectedDate;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, selectedDate, countryCode]);

  // Minute-boundary clock update while open and not manually overridden
  useEffect(() => {
    if (!isOpen || timePickerTarget !== null) return;
    if (isCustomUTime && isCustomBTime) return;
    let timerId: number | null = null;
    const tick = () => {
      const t = getCountryClockInfo(countryCode, new Date()).timeStr;
      if (!isCustomUTime) setUTime(t);
      if (!isCustomBTime) setBTime(t);
    };
    const schedule = () => {
      if (timerId !== null) window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        tick();
        schedule();
      }, msUntilNextMinute());
    };
    schedule();
    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [isOpen, isCustomUTime, isCustomBTime, timePickerTarget, countryCode]);

  const urineLogs = metric.urineLogs ?? [];
  const legacyOnlyUrineCount = urineLogs.length === 0 ? (metric.urinationCount ?? 0) : 0;
  const urinationCount = urineLogs.length > 0 ? urineLogs.length : legacyOnlyUrineCount;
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
    .map((b) => `${b.id}-${b.time}-${resolveBowelBristol(b)}-${b.color}-${b.feeling ?? ''}`)
    .join('|');
  const urineSig =
    urineLogs.length > 0
      ? urineLogs
          .map((u) => `${u.id}-${u.time}-${u.colorLevel}-${(u.symptoms ?? []).join(',')}`)
          .join('|')
      : `${urinationCount}-${metric.urineColorLevel ?? ''}-${(metric.urineSymptoms ?? []).join(',')}`;
  const foodSig = dayFoods.map((f) => f.id).join(',');

  useEffect(() => {
    if (!hasAiApi) {
      setAiReview(null);
      return;
    }
    if (!isOpen) return;
    const syncFromCache = () => {
      setAiReview(
        getCachedToiletHealthReview({
          countryCode,
          gender,
          age,
          selectedDate,
          bodyMetrics,
          dayFoods,
          prevDayFoods,
          visionSettings,
        })
      );
    };
    syncFromCache();
    window.addEventListener(AI_DAILY_SYNC_EVENT, syncFromCache);
    return () => {
      window.removeEventListener(AI_DAILY_SYNC_EVENT, syncFromCache);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, hasAiApi, countryCode, gender, age, selectedDate, urineSig, bowelSig, foodSig]);

  if (!isOpen) return null;

  const urinePct = Math.min(100, Math.round((urinationCount / Math.max(1, rec.urinationMax)) * 100));

  const toggleDraftUrineSymptom = (sym: UrineSymptom) => {
    triggerKeyHaptic('key');
    setUSymptoms((prev) =>
      prev.includes(sym) ? prev.filter((s) => s !== sym) : [...prev, sym]
    );
  };

  const handleOpenNewTimePicker = () => {
    const live = getCountryClockInfo(countryCode, new Date()).timeStr || currentTimeStr;
    if (tab === 'urine') {
      const snap = isCustomUTime ? uTime : live;
      setUTime(snap);
      setFrozenNewTime(snap);
      setTimePickerTarget('new_urine');
    } else {
      const snap = isCustomBTime ? bTime : live;
      setBTime(snap);
      setFrozenNewTime(snap);
      setTimePickerTarget('new_bowel');
    }
  };

  const handleDeleteUrineById = (id: string) => {
    const cur = latestMetricRef.current;
    const nextLogs = (cur.urineLogs ?? []).filter((u) => u.id !== id);
    const summary = summarizeUrineLogs(nextLogs);
    onSaveMetric({
      ...cur,
      urineLogs: nextLogs.length > 0 ? nextLogs : undefined,
      urinationCount: summary.urinationCount,
      urineColorLevel: summary.urineColorLevel,
      urineSymptoms: summary.urineSymptoms,
    });
  };

  const handleDeleteBowelById = (id: string) => {
    const cur = latestMetricRef.current;
    onSaveMetric({ ...cur, bowelLogs: (cur.bowelLogs ?? []).filter((b) => b.id !== id) });
  };

  const handleAddUrine = () => {
    const recordTime = isCustomUTime
      ? uTime
      : getCountryClockInfo(countryCode, new Date()).timeStr || uTime || currentTimeStr;
    const entryId = `urine-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const entry: UrineLogEntry = {
      id: entryId,
      time: recordTime,
      colorLevel: uColor,
      ...(uSymptoms.length > 0 ? { symptoms: [...uSymptoms] } : {}),
    };
    const seedLogs: UrineLogEntry[] =
      urineLogs.length > 0
        ? urineLogs
        : legacyOnlyUrineCount > 0
          ? Array.from({ length: legacyOnlyUrineCount }, (_, i) => ({
              id: `urine-legacy-${selectedDate}-${i}`,
              time: entry.time,
              colorLevel: metric.urineColorLevel ?? 3,
              ...(i === legacyOnlyUrineCount - 1 &&
              metric.urineSymptoms &&
              metric.urineSymptoms.length > 0
                ? { symptoms: [...metric.urineSymptoms] }
                : {}),
            }))
          : [];
    const nextLogs = [...seedLogs, entry].sort((a, b) => a.time.localeCompare(b.time));
    const summary = summarizeUrineLogs(nextLogs);
    onSaveMetric({
      ...metric,
      urineLogs: nextLogs,
      urinationCount: summary.urinationCount,
      urineColorLevel: summary.urineColorLevel,
      urineSymptoms: summary.urineSymptoms,
    });
    triggerKeyHaptic('fn');
    pushUndo(entryId, `已记排尿 · ${entry.colorLevel}级`, () => handleDeleteUrineById(entryId));
    setUColor(2);
    setUSymptoms([]);
    setIsCustomUTime(false);
    setUTime(getCountryClockInfo(countryCode, new Date()).timeStr || currentTimeStr);
  };

  const handleAddBowel = () => {
    const recordTime = isCustomBTime
      ? bTime
      : getCountryClockInfo(countryCode, new Date()).timeStr || bTime || currentTimeStr;
    const entryId = `bowel-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const entry: BowelMovementEntry = {
      id: entryId,
      time: recordTime,
      form: bristolToStoolForm(bBristol),
      bristolType: bBristol,
      color: bColor,
      feeling: bFeeling,
    };
    const nextLogs = [...bowelLogs, entry].sort((a, b) => a.time.localeCompare(b.time));
    onSaveMetric({ ...metric, bowelLogs: nextLogs });
    triggerKeyHaptic('fn');
    pushUndo(entryId, `已记排便 · ${bBristol}型`, () => handleDeleteBowelById(entryId));
    setBBristol(4);
    setBColor('normal_brown');
    setBFeeling('comfortable');
    setIsCustomBTime(false);
    setBTime(getCountryClockInfo(countryCode, new Date()).timeStr || currentTimeStr);
  };

  const assessmentStyle = (() => {
    switch (assessment.level) {
      case 'medical':
        return { bg: 'var(--t-danger-soft)', color: 'var(--t-danger)', Icon: ShieldAlert };
      case 'attention':
        return { bg: 'var(--t-fat-soft)', color: 'var(--t-fat)', Icon: AlertTriangle };
      default:
        return {
          bg: 'var(--t-accent-soft)',
          color: 'var(--t-accent-soft-text)',
          Icon: Sparkles,
        };
    }
  })();
  const AssessIcon = assessmentStyle.Icon;

  const renderClinicalAlerts = () => (
    <>
      {assessment.redFlagReport.hasRedFlag && (
        <div
          className="rounded-2xl p-3 space-y-1.5"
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
            <ul className="space-y-0.5 text-[11px] opacity-85 list-disc pl-4">
              {assessment.redFlagReport.preVisitChecklist.map((item, idx) => (
                <li key={idx}>{item}</li>
              ))}
            </ul>
          )}
        </div>
      )}
    </>
  );

  const renderPostLogAssessments = () => (
    <>
      {!assessment.redFlagReport.hasRedFlag && assessment.level !== 'calm' && (
        <div
          className="rounded-2xl p-3 space-y-1.5"
          style={{ backgroundColor: assessmentStyle.bg }}
        >
          <div
            className="text-xs font-bold flex items-center gap-1.5"
            style={{ color: assessmentStyle.color }}
          >
            <AssessIcon className="w-3.5 h-3.5 shrink-0" />
            <span>{assessment.title}</span>
          </div>
          <p className="text-[11px] leading-relaxed">{assessment.summary}</p>
          <p className="text-[11px] leading-relaxed opacity-80">{assessment.advice}</p>
        </div>
      )}

      {hasAiApi && aiReview && (
        <div className="t-card-muted rounded-2xl p-3 space-y-1.5 text-xs">
          <div className="flex items-center gap-1.5 font-bold">
            <Shield className="w-3.5 h-3.5" style={{ color: 'var(--t-protein)' }} />
            <span>{aiReview.standardVerdict}</span>
          </div>
          <p className="text-[11px] leading-relaxed">{aiReview.clinicalSummary}</p>
          <p className="text-[11px] leading-relaxed opacity-75">{aiReview.gentleAdvice}</p>
        </div>
      )}
    </>
  );

  const activeTimeDisplay = tab === 'urine' ? uTime : bTime;
  const activeTimeIsCustom = tab === 'urine' ? isCustomUTime : isCustomBTime;
  const urineModified = uColor !== 2 || uSymptoms.length > 0;
  const bowelModified = bBristol !== 4 || bColor !== 'normal_brown' || bFeeling !== 'comfortable';

  const pickerInitialTime =
    timePickerTarget === 'new_urine' || timePickerTarget === 'new_bowel'
      ? frozenNewTime
      : timePickerTarget
        ? timePickerTarget.initialTime
        : activeTimeDisplay;

  const pickerTitle =
    timePickerTarget === 'new_urine'
      ? '选择排尿时间'
      : timePickerTarget === 'new_bowel'
        ? '选择排便时间'
        : timePickerTarget?.kind === 'edit_urine'
          ? '修改排尿时间'
          : '修改排便时间';

  return (
    <>
      <GestureSheet
        isOpen={isOpen}
        onClose={onClose}
        pullToDismiss="drawer"
        closeOnBackdrop
        backLayerKey="toilet-modal"
        sheetClassName="w-full max-w-lg h-[78dvh] sm:h-[630px] max-h-[84dvh] rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden t-modal-glass"
      >
        <div data-sheet-drag-zone="true" className="t-sheet-header pb-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Leaf className="w-4 h-4 shrink-0" style={{ color: 'var(--t-protein)' }} />
              <h3 className="text-sm font-extrabold">如厕节律</h3>
              <span className="text-[11px] tabular-nums opacity-55 truncate">{selectedDate}</span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0 tabular-nums">
              <button
                type="button"
                onClick={handleOpenNewTimePicker}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold active:scale-95 transition ${
                  activeTimeIsCustom ? 't-pill-soft' : 't-card-muted'
                }`}
                aria-label={tab === 'urine' ? '选择排尿时间' : '选择排便时间'}
              >
                <Clock className="w-3.5 h-3.5 opacity-65 shrink-0" />
                <span>{activeTimeDisplay}</span>
                <ChevronDown className="w-3 h-3 opacity-50 shrink-0" />
              </button>
              <span className="text-[10px] font-bold px-2 py-1 rounded-full t-card-muted opacity-85">
                {urinationCount}尿·{bowelLogs.length}便
              </span>
            </div>
          </div>

          <SegmentedControl<ToiletTab>
            options={[
              { value: 'urine', label: `排尿 (${urinationCount})` },
              { value: 'bowel', label: `排便 (${bowelLogs.length})` },
            ]}
            value={tab}
            onChange={(next) => {
              triggerKeyHaptic('key');
              setTab(next);
            }}
            surface="muted"
            fullWidth
            itemClassName="py-1.5 text-xs font-bold"
            ariaLabel="切换排尿与排便"
          />
        </div>

        <RhythmSwipeTabs
          activeIndex={tab === 'urine' ? 0 : 1}
          count={2}
          onChangeIndex={(idx) => setTab(idx === 0 ? 'urine' : 'bowel')}
        >
          {/* Pane 0: Urine */}
          <div className="flex-1 min-h-0 flex flex-col">
            <div className="px-4 pt-2.5 pb-2.5 shrink-0">
              <div className="t-sheet-hero p-3.5 space-y-3">
                <FluidSurface percent={urinePct} tone="water" intensity="subtle" />
                <div className="relative z-10">
                  <UrineColorScrubber value={uColor} onChange={setUColor} />
                </div>

                <div className="relative z-10 grid grid-cols-3 gap-1.5">
                  {URINE_SYMPTOM_OPTIONS.map((sym) => {
                    const active = uSymptoms.includes(sym);
                    const meta = URINE_SYMPTOM_META[sym];
                    return (
                      <button
                        key={sym}
                        type="button"
                        onClick={() => toggleDraftUrineSymptom(sym)}
                        className={`h-8 px-2 rounded-xl text-[11px] font-bold inline-flex items-center justify-center gap-1.5 transition active:scale-95 ${
                          active ? 't-btn-accent' : 't-card-muted'
                        }`}
                        style={
                          active && meta.isRedFlag
                            ? { backgroundColor: 'var(--t-danger)', color: 'var(--t-danger-fg)' }
                            : undefined
                        }
                      >
                        {meta.isRedFlag && !active && (
                          <span
                            className="w-1.5 h-1.5 rounded-full shrink-0"
                            style={{ backgroundColor: 'var(--t-danger)' }}
                          />
                        )}
                        <span className="truncate">{meta.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div
              className="flex-1 min-h-0 flex flex-col"
              style={{ borderTop: '1px solid var(--t-border)' }}
            >
              <div className="px-4 pt-2 pb-1.5 flex items-center justify-between text-[11px] tabular-nums shrink-0 h-8">
                <span className="font-bold opacity-75">今日排尿 ({urinationCount})</span>
                <span className="opacity-55">
                  参考 {rec.urinationMin}–{rec.urinationMax} 次
                </span>
              </div>

              <ElasticScrollView
                as="div"
                className="flex-1 min-h-0"
                innerClassName="px-4 pb-3 space-y-1.5"
              >
                {renderClinicalAlerts()}

                {urineLogs.length > 0 ? (
                  urineLogs.map((entry, idx) => {
                    const meta = URINE_COLOR_META[entry.colorLevel];
                    return (
                      <div
                        key={entry.id}
                        className="t-card-muted rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs tabular-nums"
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-wrap">
                          <span className="font-bold opacity-55">#{idx + 1}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setTimePickerTarget({
                                kind: 'edit_urine',
                                entryId: entry.id,
                                initialTime: entry.time,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg t-card text-[11px] font-bold shrink-0 active:scale-95 transition"
                            aria-label="修改排尿时间"
                          >
                            <Clock className="w-3 h-3 opacity-60" />
                            {entry.time}
                          </button>
                          <span className="inline-flex items-center gap-1 font-bold">
                            <span
                              className="w-2.5 h-2.5 rounded-full border border-black/15 shrink-0"
                              style={{ backgroundColor: meta.swatch }}
                            />
                            {entry.colorLevel}级 {meta.label}
                          </span>
                          {(entry.symptoms ?? []).map((sym) => {
                            const sm = URINE_SYMPTOM_META[sym];
                            return (
                              <span
                                key={sym}
                                className="text-[10px] font-bold px-1.5 py-0.5 rounded-full"
                                style={
                                  sm.isRedFlag
                                    ? { backgroundColor: 'var(--t-danger-soft)', color: 'var(--t-danger)' }
                                    : { backgroundColor: 'var(--t-card-bg)', color: 'var(--t-text-secondary)' }
                                }
                              >
                                {sm.label}
                              </span>
                            );
                          })}
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            triggerKeyHaptic('delete');
                            handleDeleteUrineById(entry.id);
                          }}
                          className="p-1 opacity-45 hover:opacity-100 shrink-0 active:scale-90 transition"
                          style={{ color: 'var(--t-danger)' }}
                          aria-label="删除排尿记录"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })
                ) : legacyOnlyUrineCount > 0 ? (
                  <div className="t-card-muted rounded-xl px-3 py-2 text-xs tabular-nums opacity-75">
                    已记 {legacyOnlyUrineCount} 次
                  </div>
                ) : (
                  <div className="py-6 text-center text-xs font-semibold opacity-40 select-none">
                    暂无排尿记录
                  </div>
                )}

                {renderPostLogAssessments()}
              </ElasticScrollView>
            </div>
          </div>

          {/* Pane 1: Bowel */}
          <div className="flex-1 min-h-0 flex flex-col">
            <div className="px-4 pt-2.5 pb-2.5 shrink-0">
              <div className="t-sheet-hero p-3.5 space-y-2.5">
                <BristolScaleScrubber value={bBristol} onChange={setBBristol} />

                <div className="grid grid-cols-6 gap-1">
                  {COLOR_OPTIONS.map((item) => {
                    const meta = STOOL_COLOR_META[item.key];
                    const active = bColor === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => {
                          triggerKeyHaptic('key');
                          setBColor(item.key);
                        }}
                        className={`py-1.5 rounded-xl flex flex-col items-center gap-1 transition active:scale-95 ${
                          active ? 't-pill-soft' : 't-card-muted opacity-80'
                        }`}
                        style={
                          active
                            ? { boxShadow: 'inset 0 0 0 1.5px var(--t-accent)' }
                            : undefined
                        }
                      >
                        <span
                          className="w-4 h-4 rounded-full border border-black/15 shrink-0"
                          style={{ backgroundColor: meta.swatch }}
                        />
                        <span className="text-[10px] font-bold leading-none">{item.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="grid grid-cols-5 gap-1">
                  {FEELING_OPTIONS.map((item) => {
                    const active = bFeeling === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => {
                          triggerKeyHaptic('key');
                          setBFeeling(item.key);
                        }}
                        className={`h-8 rounded-xl text-[11px] font-bold transition active:scale-95 ${
                          active ? 't-btn-accent' : 't-card-muted opacity-80'
                        }`}
                      >
                        {item.shortLabel}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div
              className="flex-1 min-h-0 flex flex-col"
              style={{ borderTop: '1px solid var(--t-border)' }}
            >
              <div className="px-4 pt-2 pb-1.5 flex items-center justify-between text-[11px] tabular-nums shrink-0 h-8">
                <span className="font-bold opacity-75">今日排便 ({bowelLogs.length})</span>
                <span className="opacity-55">
                  参考{' '}
                  {rec.bowelMinToday === rec.bowelMaxToday
                    ? `${rec.bowelMinToday} 次`
                    : `${rec.bowelMinToday}–${rec.bowelMaxToday} 次`}
                </span>
              </div>

              <ElasticScrollView
                as="div"
                className="flex-1 min-h-0"
                innerClassName="px-4 pb-3 space-y-1.5"
              >
                {renderClinicalAlerts()}

                {bowelLogs.length > 0 ? (
                  bowelLogs.map((entry, idx) => {
                    const bt = resolveBowelBristol(entry);
                    const bMeta = BRISTOL_SCALE_META[bt];
                    const cMeta = STOOL_COLOR_META[entry.color] ?? STOOL_COLOR_META.normal_brown;
                    return (
                      <div
                        key={entry.id}
                        className="t-card-muted rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs tabular-nums"
                      >
                        <div className="flex items-center gap-2 min-w-0 flex-wrap">
                          <span className="font-bold opacity-55">#{idx + 1}</span>
                          <button
                            type="button"
                            onClick={() =>
                              setTimePickerTarget({
                                kind: 'edit_bowel',
                                entryId: entry.id,
                                initialTime: entry.time,
                              })
                            }
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg t-card text-[11px] font-bold shrink-0 active:scale-95 transition"
                            aria-label="修改排便时间"
                          >
                            <Clock className="w-3 h-3 opacity-60" />
                            {entry.time}
                          </button>
                          <span className="font-bold">{bMeta.shortLabel}</span>
                          <span className="inline-flex items-center gap-1 text-[11px] opacity-85">
                            <span
                              className="w-2 h-2 rounded-full border border-black/10"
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
                          type="button"
                          onClick={() => {
                            triggerKeyHaptic('delete');
                            handleDeleteBowelById(entry.id);
                          }}
                          className="p-1 opacity-45 hover:opacity-100 shrink-0 active:scale-90 transition"
                          style={{ color: 'var(--t-danger)' }}
                          aria-label="删除排便记录"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    );
                  })
                ) : (
                  <div className="py-6 text-center text-xs font-semibold opacity-40 select-none">
                    暂无排便记录
                  </div>
                )}

                {renderPostLogAssessments()}
              </ElasticScrollView>
            </div>
          </div>
        </RhythmSwipeTabs>

        <RhythmUndoBar
          item={undoItem}
          accentColor={tab === 'urine' ? 'var(--t-water)' : 'var(--t-protein)'}
        />

        <div className="t-sheet-footer flex items-center gap-2 tabular-nums">
          {tab === 'urine' ? (
            <>
              {urineModified && (
                <button
                  type="button"
                  onClick={() => {
                    triggerKeyHaptic('key');
                    setUColor(2);
                    setUSymptoms([]);
                  }}
                  className="t-sheet-cta px-3.5 t-card-muted text-xs font-bold shrink-0 active:scale-95 transition"
                >
                  正常2级
                </button>
              )}
              <button
                type="button"
                onClick={handleAddUrine}
                className="t-sheet-cta flex-1 t-btn-accent active:scale-[0.98] transition"
              >
                记录本次排尿 · {uColor}级
              </button>
            </>
          ) : (
            <>
              {bowelModified && (
                <button
                  type="button"
                  onClick={() => {
                    triggerKeyHaptic('key');
                    setBBristol(4);
                    setBColor('normal_brown');
                    setBFeeling('comfortable');
                  }}
                  className="t-sheet-cta px-3.5 t-card-muted text-xs font-bold shrink-0 active:scale-95 transition"
                >
                  正常4型
                </button>
              )}
              <button
                type="button"
                onClick={handleAddBowel}
                className="t-sheet-cta flex-1 t-btn-accent active:scale-[0.98] transition"
              >
                记录本次排便 · {bBristol}型
              </button>
            </>
          )}
        </div>
      </GestureSheet>

      <TimePickerModal
        isOpen={timePickerTarget !== null}
        title={pickerTitle}
        initialTime={pickerInitialTime}
        onConfirm={(next) => {
          if (timePickerTarget === 'new_urine') {
            setUTime(next);
            setIsCustomUTime(true);
          } else if (timePickerTarget === 'new_bowel') {
            setBTime(next);
            setIsCustomBTime(true);
          } else if (timePickerTarget?.kind === 'edit_urine') {
            onSaveMetric(updateUrineLogTime(latestMetricRef.current, timePickerTarget.entryId, next));
          } else if (timePickerTarget?.kind === 'edit_bowel') {
            onSaveMetric(updateBowelLogTime(latestMetricRef.current, timePickerTarget.entryId, next));
          }
          setTimePickerTarget(null);
        }}
        onCancel={() => setTimePickerTarget(null)}
      />
    </>
  );
};
