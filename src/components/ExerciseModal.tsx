import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, Play, Plus, RotateCcw, Timer, Trash2, Trophy } from 'lucide-react';
import type { ExerciseLogEntry, ExerciseType, StrengthSet } from '../types/health';
import { EXERCISE_PRESETS, estimateExerciseCalories } from '../data/foodDatabase';
import { getNowTimeStr } from '../utils/nutrition';
import { MetricInputModal, type MetricFieldConfig } from './MetricInputModal';
import { AppImeKeyboard } from './AppImeKeyboard';
import { GestureSheet } from './GestureSheet';
import { ElasticScrollView } from './ElasticScrollView';
import { SegmentedControl } from './SegmentedControl';
import { useModalBackLayer } from '../utils/modalBackStack';

interface ExerciseModalProps {
  isOpen: boolean;
  selectedDate: string;
  userWeightKg?: number;
  recentStrengthLogs: ExerciseLogEntry[];
  onClose: () => void;
  onAddExercise: (entry: ExerciseLogEntry) => void;
}

type ActiveExField =
  | { kind: 'duration' }
  | { kind: 'calories' }
  | { kind: 'distance' }
  | { kind: 'setWeight'; idx: number }
  | { kind: 'setReps'; idx: number };

export const ExerciseModal: React.FC<ExerciseModalProps> = ({
  isOpen,
  selectedDate,
  userWeightKg,
  recentStrengthLogs,
  onClose,
  onAddExercise,
}) => {
  const [exType, setExType] = useState<ExerciseType>('strength');
  const [name, setName] = useState('卧推');
  const [durationMin, setDurationMin] = useState<number>(30);
  const [distanceKm, setDistanceKm] = useState<number | undefined>(undefined);
  const [caloriesManual, setCaloriesManual] = useState<number | undefined>(undefined);
  const [selectedMet, setSelectedMet] = useState(5.5);
  const [sets, setSets] = useState<StrengthSet[]>([
    { weightKg: 40, reps: 10 },
    { weightKg: 40, reps: 10 },
    { weightKg: 40, reps: 8 },
  ]);
  const [activeField, setActiveField] = useState<ActiveExField | null>(null);
  const [nameImeOpen, setNameImeOpen] = useState(false);

  const [restSeconds, setRestSeconds] = useState(0);
  const [timerActive, setTimerActive] = useState(false);

  const openSnapshotRef = useRef<string>('');
  const wasOpenRef = useRef(false);
  const formSignature = JSON.stringify({
    exType,
    name: name.trim(),
    durationMin,
    distanceKm,
    caloriesManual,
    sets,
  });

  if (isOpen && !wasOpenRef.current) {
    openSnapshotRef.current = formSignature;
  }
  wasOpenRef.current = isOpen;

  const hasUnsavedChanges =
    restSeconds > 0 || (openSnapshotRef.current !== '' && formSignature !== openSnapshotRef.current);

  useEffect(() => {
    if (!timerActive || restSeconds <= 0) return;
    const id = window.setInterval(() => {
      setRestSeconds((s) => {
        if (s <= 1) {
          setTimerActive(false);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [timerActive, restSeconds]);

  const historyStats = useMemo(() => {
    const matched = recentStrengthLogs.filter(
      (l) => l.type === 'strength' && l.name === name && l.sets && l.sets.length > 0
    );
    if (matched.length === 0) return null;
    let maxWeight = 0;
    for (const m of matched) {
      for (const s of m.sets ?? []) {
        if (s.weightKg > maxWeight) maxWeight = s.weightKg;
      }
    }
    return { maxWeight, last: matched[0] };
  }, [recentStrengthLogs, name]);

  useModalBackLayer(isOpen && nameImeOpen, () => setNameImeOpen(false), 'exercise-ime');

  if (!isOpen) return null;

  const presets = EXERCISE_PRESETS.filter((p) => p.type === exType);
  const estimatedKcal = estimateExerciseCalories(
    selectedMet,
    userWeightKg,
    Math.max(1, durationMin)
  );
  const finalKcal = caloriesManual !== undefined ? Math.max(0, caloriesManual) : estimatedKcal;
  const totalVolume = sets.reduce((sum, s) => sum + s.weightKg * s.reps, 0);

  const fieldConfig: MetricFieldConfig | null = (() => {
    if (!activeField) return null;
    switch (activeField.kind) {
      case 'duration':
        return {
          key: 'ex-duration',
          label: '运动时长',
          unit: '分钟',
          mode: 'keypad',
          value: durationMin,
          min: 1,
          max: 360,
          step: 5,
          allowDecimal: false,
          optional: false,
          defaultFallback: 30,
        };
      case 'calories':
        return {
          key: 'ex-calories',
          label: '消耗热量',
          unit: 'kcal',
          mode: 'keypad',
          value: caloriesManual,
          displayValue: estimatedKcal,
          min: 0,
          max: 3500,
          step: 20,
          allowDecimal: false,
          optional: true,
          recommendedValue: estimatedKcal,
        };
      case 'distance':
        return {
          key: 'ex-distance',
          label: '运动距离',
          unit: 'km',
          mode: 'keypad',
          value: distanceKm,
          min: 0,
          max: 200,
          step: 0.5,
          allowDecimal: true,
          optional: true,
        };
      case 'setWeight': {
        const cur = sets[activeField.idx]?.weightKg ?? 40;
        return {
          key: `ex-set-w-${activeField.idx}`,
          label: `第 ${activeField.idx + 1} 组重量`,
          unit: 'kg',
          mode: 'keypad',
          value: cur,
          min: 0,
          max: 500,
          step: 2.5,
          allowDecimal: true,
          optional: false,
          defaultFallback: 0,
        };
      }
      case 'setReps': {
        const cur = sets[activeField.idx]?.reps ?? 10;
        return {
          key: `ex-set-r-${activeField.idx}`,
          label: `第 ${activeField.idx + 1} 组次数`,
          unit: '次',
          mode: 'keypad',
          value: cur,
          min: 1,
          max: 300,
          step: 1,
          allowDecimal: false,
          optional: false,
          defaultFallback: 10,
        };
      }
    }
  })();

  const handleConfirmField = (val: number | undefined) => {
    if (!activeField) return;
    switch (activeField.kind) {
      case 'duration':
        setDurationMin(val ?? 30);
        break;
      case 'calories':
        setCaloriesManual(val);
        break;
      case 'distance':
        setDistanceKm(val);
        break;
      case 'setWeight':
        setSets((prev) =>
          prev.map((it, i) => (i === activeField.idx ? { ...it, weightKg: val ?? 0 } : it))
        );
        break;
      case 'setReps':
        setSets((prev) =>
          prev.map((it, i) => (i === activeField.idx ? { ...it, reps: val ?? 1 } : it))
        );
        break;
    }
  };

  const handleSave = () => {
    onAddExercise({
      id: `ex-${Date.now()}`,
      date: selectedDate,
      time: getNowTimeStr(),
      type: exType,
      name: name.trim() || (exType === 'strength' ? '力量' : '有氧'),
      durationMin: Math.max(1, durationMin),
      caloriesBurned: finalKcal,
      distanceKm: exType === 'cardio' && distanceKm !== undefined && distanceKm > 0 ? distanceKm : undefined,
      sets: exType === 'strength' ? sets.filter((s) => s.reps > 0) : undefined,
    });
    onClose();
  };

  return (
    <>
      <GestureSheet
        isOpen={isOpen}
        onClose={onClose}
        pullToDismiss="drawer"
        closeOnBackdrop
        hasUnsavedChanges={hasUnsavedChanges}
        backLayerKey="exercise-modal"
        sheetClassName={`w-full max-w-lg ${
          nameImeOpen ? 'max-h-[92dvh] sm:max-h-[90vh]' : 'max-h-[78dvh] sm:max-h-[80vh]'
        } transition-[max-height] duration-200 rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden t-modal-glass`}
      >
        <div
          data-sheet-drag-zone="true"
          className="px-4 pt-1 pb-3 flex items-center justify-between shrink-0"
          style={{ borderBottom: '1px solid var(--t-border)' }}
        >
          <span className="text-sm font-extrabold">记录运动</span>
          <SegmentedControl<ExerciseType>
            options={[
              { value: 'strength', label: '力量' },
              { value: 'cardio', label: '有氧' },
            ]}
            value={exType}
            onChange={(next) => {
              setExType(next);
              if (next === 'strength') {
                setName('卧推');
                setSelectedMet(5.5);
              } else {
                setName('慢跑');
                setSelectedMet(8.3);
              }
            }}
            surface="muted"
            fullWidth={false}
            radiusClass="rounded-full"
            thumbRadiusClass="rounded-full"
            className="p-0.5 gap-0.5"
            itemClassName="px-3.5 py-1.5 text-xs font-bold"
            inactiveClassName="opacity-65 hover:opacity-100"
            style={{ borderRadius: '9999px' }}
            ariaLabel="运动类型"
          />
        </div>

        <ElasticScrollView as="div" className="flex-1 min-h-0" innerClassName="p-4 space-y-3">
          {/* 实时消耗主览卡 */}
          <div className="t-sheet-hero p-3.5 flex items-end justify-between gap-2 tabular-nums">
            <div>
              <div className="text-[10px] font-bold opacity-55">预计消耗</div>
              <div className="flex items-baseline gap-1 mt-0.5">
                <span className="text-3xl font-black leading-none" style={{ color: 'var(--t-protein)' }}>
                  {finalKcal}
                </span>
                <span className="text-xs font-bold opacity-55">kcal</span>
              </div>
            </div>
            <div className="text-right text-[11px] font-semibold opacity-65 space-y-0.5">
              <div>{durationMin} 分钟</div>
              {exType === 'strength' && <div>总容量 {totalVolume} kg</div>}
              {exType === 'cardio' && distanceKm !== undefined && <div>{distanceKm} km</div>}
            </div>
          </div>

          <div className="flex gap-1.5 overflow-x-auto no-scrollbar">
            {presets.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setName(p.name);
                  setSelectedMet(p.met);
                  setDurationMin(p.defaultDurationMin);
                }}
                className={`shrink-0 px-3 py-1.5 rounded-xl text-[11px] font-bold ${
                  name === p.name ? 't-pill-soft' : 't-card-muted opacity-75'
                }`}
              >
                {p.name}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => setNameImeOpen(true)}
            className="w-full t-input rounded-xl px-3 py-2 text-xs font-bold text-left flex items-center"
            style={
              nameImeOpen
                ? {
                    borderColor: 'var(--t-accent)',
                    boxShadow: '0 0 0 2px color-mix(in srgb, var(--t-accent) 20%, transparent)',
                  }
                : undefined
            }
          >
            <span className={name ? 'truncate' : 'opacity-45 font-normal'}>
              {name || '点击输入项目名称'}
            </span>
            {nameImeOpen && (
              <span
                className="inline-block w-[1.5px] h-3.5 ml-0.5 animate-pulse shrink-0"
                style={{ background: 'var(--t-accent)' }}
              />
            )}
          </button>

          <div className={`t-sheet-section p-3 grid gap-2 tabular-nums ${exType === 'cardio' ? 'grid-cols-3' : 'grid-cols-2'}`}>
            <button
              type="button"
              onClick={() => setActiveField({ kind: 'duration' })}
              className="block text-left"
            >
              <span className="text-[10px] opacity-60 block mb-1">时长（分）</span>
              <div className="w-full t-input rounded-xl px-2.5 py-2 text-xs font-bold flex items-center justify-between active:scale-[0.98] transition">
                <span>{durationMin}</span>
                <ChevronDown className="w-3 h-3 opacity-35" />
              </div>
            </button>

            <button
              type="button"
              onClick={() => setActiveField({ kind: 'calories' })}
              className="block text-left"
            >
              <span className="text-[10px] opacity-60 block mb-1">消耗（kcal）</span>
              <div className="w-full t-input rounded-xl px-2.5 py-2 text-xs font-bold flex items-center justify-between active:scale-[0.98] transition">
                <span className={caloriesManual !== undefined ? '' : 'opacity-50 font-normal'}>
                  {caloriesManual !== undefined ? caloriesManual : estimatedKcal}
                </span>
                <ChevronDown className="w-3 h-3 opacity-35" />
              </div>
            </button>

            {exType === 'cardio' && (
              <button
                type="button"
                onClick={() => setActiveField({ kind: 'distance' })}
                className="block text-left"
              >
                <span className="text-[10px] opacity-60 block mb-1">距离（km）</span>
                <div className="w-full t-input rounded-xl px-2.5 py-2 text-xs font-bold flex items-center justify-between active:scale-[0.98] transition">
                  <span className={distanceKm !== undefined ? '' : 'opacity-50 font-normal'}>
                    {distanceKm !== undefined ? distanceKm : '0'}
                  </span>
                  <ChevronDown className="w-3 h-3 opacity-35" />
                </div>
              </button>
            )}
          </div>

          {exType === 'strength' && (
            <div className="space-y-2.5 t-card-muted p-3">
              <div className="flex items-center justify-between text-xs tabular-nums">
                <div className="flex items-center gap-2">
                  <span className="font-bold">容量 {totalVolume}kg</span>
                  {historyStats && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-bold t-pill-soft px-1.5 py-0.5 rounded">
                      <Trophy className="w-2.5 h-2.5" /> 最佳 {historyStats.maxWeight}kg
                    </span>
                  )}
                </div>
                {historyStats && (
                  <button
                    type="button"
                    onClick={() => setSets(historyStats.last.sets!.map((s) => ({ ...s })))}
                    className="text-[11px] font-bold opacity-75"
                  >
                    复用上次
                  </button>
                )}
              </div>

              <div className="space-y-1.5">
                {sets.map((s, idx) => (
                  <div key={idx} className="flex items-center gap-2 tabular-nums">
                    <span className="text-[11px] font-bold opacity-55 w-7">第{idx + 1}组</span>
                    <button
                      type="button"
                      onClick={() => setActiveField({ kind: 'setWeight', idx })}
                      className="w-20 t-input rounded-lg px-2 py-1.5 text-xs font-bold text-center active:scale-95 transition"
                    >
                      {s.weightKg}
                    </button>
                    <span className="text-[11px] opacity-60">kg ×</span>
                    <button
                      type="button"
                      onClick={() => setActiveField({ kind: 'setReps', idx })}
                      className="w-16 t-input rounded-lg px-2 py-1.5 text-xs font-bold text-center active:scale-95 transition"
                    >
                      {s.reps}
                    </button>
                    <button
                      type="button"
                      onClick={() => setSets((prev) => prev.filter((_, i) => i !== idx))}
                      className="ml-auto p-1 opacity-45 hover:opacity-100"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>

              <button
                type="button"
                onClick={() => {
                  const last = sets[sets.length - 1] ?? { weightKg: 30, reps: 10 };
                  setSets((prev) => [...prev, { ...last }]);
                }}
                className="w-full py-1.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1"
                style={{ border: '1px dashed var(--t-border)' }}
              >
                <Plus className="w-3.5 h-3.5" /> 添加一组
              </button>

              <div className="pt-2 flex items-center justify-between text-[11px]" style={{ borderTop: '1px solid var(--t-border)' }}>
                <span className="flex items-center gap-1 font-bold tabular-nums">
                  <Timer className="w-3.5 h-3.5" />
                  {restSeconds > 0 ? `${restSeconds}s` : '间歇计时'}
                </span>
                <div className="flex items-center gap-1 tabular-nums">
                  {[60, 90, 120].map((sec) => (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => {
                        setRestSeconds(sec);
                        setTimerActive(true);
                      }}
                      className="px-2 py-1 rounded-lg t-card font-bold flex items-center gap-0.5"
                    >
                      <Play className="w-2.5 h-2.5" />
                      {sec}s
                    </button>
                  ))}
                  {restSeconds > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setTimerActive(false);
                        setRestSeconds(0);
                      }}
                      className="p-1 rounded-lg t-card"
                    >
                      <RotateCcw className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

        </ElasticScrollView>
        <div className="t-sheet-footer">
          <button
            type="button"
            onClick={handleSave}
            className="t-sheet-cta w-full t-btn-accent active:scale-[0.99] transition tabular-nums"
          >
            保存记录 · {finalKcal} kcal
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

      <MetricInputModal
        config={fieldConfig}
        onConfirm={handleConfirmField}
        onClose={() => setActiveField(null)}
      />
    </>
  );
};
