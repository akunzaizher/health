import React, { useEffect, useState } from 'react';
import { ChevronDown, Clock, Moon } from 'lucide-react';
import type { DailyBodyMetric, SleepQuality } from '../types/health';
import { calcSleepHoursFromTimes, round1 } from '../utils/nutrition';
import { TimePickerModal } from './TimePickerModal';
import { MetricInputModal, type MetricFieldConfig } from './MetricInputModal';
import { GestureSheet } from './GestureSheet';
import { SegmentedControl } from './SegmentedControl';

interface SleepModalProps {
  isOpen: boolean;
  metric: DailyBodyMetric;
  countryName: string;
  sleepRangeH: [number, number];
  onClose: () => void;
  onSave: (updated: DailyBodyMetric) => void;
}

const QUALITIES: SleepQuality[] = ['优', '良', '一般', '较差'];

export const SleepModal: React.FC<SleepModalProps> = ({
  isOpen,
  metric,
  countryName,
  sleepRangeH,
  onClose,
  onSave,
}) => {
  const [bedTime, setBedTime] = useState(metric.sleepBedTime ?? '23:00');
  const [wakeTime, setWakeTime] = useState(metric.sleepWakeTime ?? '07:00');
  const [quality, setQuality] = useState<SleepQuality>(metric.sleepQuality ?? '优');
  const [awakenings, setAwakenings] = useState<number>(metric.sleepAwakenings ?? 0);

  const [activeTimePicker, setActiveTimePicker] = useState<'bed' | 'wake' | null>(null);
  const [editingAwakenings, setEditingAwakenings] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setBedTime(metric.sleepBedTime ?? '23:00');
    setWakeTime(metric.sleepWakeTime ?? '07:00');
    setQuality(metric.sleepQuality ?? '优');
    setAwakenings(metric.sleepAwakenings ?? 0);
  }, [isOpen, metric.date, metric.sleepBedTime, metric.sleepWakeTime, metric.sleepQuality, metric.sleepAwakenings]);

  if (!isOpen) return null;

  const updateTimes = (nextBed: string, nextWake: string) => {
    setBedTime(nextBed);
    setWakeTime(nextWake);
  };

  const hoursNum = Math.max(0, calcSleepHoursFromTimes(bedTime, wakeTime));
  const status =
    hoursNum === 0
      ? '待记录'
      : hoursNum < sleepRangeH[0]
        ? '偏短'
        : hoursNum > sleepRangeH[1]
          ? '偏长'
          : '达标';

  const metricConfig: MetricFieldConfig | null = editingAwakenings
    ? {
        key: 'sleep-awakenings',
        label: '夜间醒来',
        unit: '次',
        mode: 'keypad',
        value: awakenings,
        min: 0,
        max: 20,
        step: 1,
        allowDecimal: false,
        optional: false,
        defaultFallback: 0,
      }
    : null;

  const handleSave = () => {
    onSave({
      ...metric,
      sleepBedTime: bedTime,
      sleepWakeTime: wakeTime,
      sleepHours: hoursNum > 0 ? round1(hoursNum) : undefined,
      sleepQuality: hoursNum > 0 ? quality : undefined,
      sleepAwakenings: Math.max(0, Math.round(awakenings)),
    });
    onClose();
  };

  const hasUnsavedChanges =
    bedTime !== (metric.sleepBedTime ?? '23:00') ||
    wakeTime !== (metric.sleepWakeTime ?? '07:00') ||
    quality !== (metric.sleepQuality ?? '优') ||
    awakenings !== (metric.sleepAwakenings ?? 0);

  return (
    <>
      <GestureSheet
        isOpen={isOpen}
        onClose={onClose}
        pullToDismiss="drawer"
        closeOnBackdrop
        hasUnsavedChanges={hasUnsavedChanges}
        backLayerKey="sleep-modal"
        sheetClassName="w-full max-w-lg rounded-t-3xl sm:rounded-3xl px-4 pb-4 space-y-4 t-modal-glass"
      >
        <div
          data-sheet-drag-zone="true"
          className="flex items-center justify-between pt-1 pb-2.5"
          style={{ borderBottom: '1px solid var(--t-border)' }}
        >
          <div className="flex items-center gap-2">
            <Moon className="w-4 h-4" style={{ color: 'var(--t-sleep)' }} />
            <h3 className="text-sm font-extrabold">睡眠监控</h3>
            <span className="text-[11px] tabular-nums opacity-55">{metric.date}</span>
          </div>
        </div>

        {/* 时长与国家标准状态 */}
        <div className="t-card-muted p-3.5 flex items-center justify-between">
          <div className="tabular-nums">
            <div className="text-2xl font-black leading-none" style={{ color: 'var(--t-sleep)' }}>
              {hoursNum} <span className="text-xs font-medium opacity-65">小时</span>
            </div>
            <div className="text-[11px] opacity-60 mt-1">
              {countryName}参考 {sleepRangeH[0]}-{sleepRangeH[1]} 小时
            </div>
          </div>
          <span
            className="text-xs font-bold px-3 py-1 rounded-full"
            style={{
              backgroundColor: status === '达标' ? 'var(--t-accent-soft)' : 'var(--t-card-bg)',
              color:
                status === '达标'
                  ? 'var(--t-accent-soft-text)'
                  : status === '偏短'
                    ? 'var(--t-danger)'
                    : 'var(--t-text-secondary)',
            }}
          >
            {status}
          </span>
        </div>

        {/* 入睡 / 起床时间（液态玻璃滚轮时间选择器，替代系统时钟弹窗） */}
        <div className="grid grid-cols-2 gap-2.5">
          <button
            type="button"
            onClick={() => setActiveTimePicker('bed')}
            className="block text-left"
          >
            <span className="text-[11px] opacity-60 block mb-1">入睡时间</span>
            <div className="w-full t-input rounded-xl px-3 py-2.5 text-sm font-bold tabular-nums flex items-center justify-between active:scale-[0.98] transition">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 opacity-55" />
                {bedTime}
              </span>
              <ChevronDown className="w-3.5 h-3.5 opacity-45" />
            </div>
          </button>

          <button
            type="button"
            onClick={() => setActiveTimePicker('wake')}
            className="block text-left"
          >
            <span className="text-[11px] opacity-60 block mb-1">起床时间</span>
            <div className="w-full t-input rounded-xl px-3 py-2.5 text-sm font-bold tabular-nums flex items-center justify-between active:scale-[0.98] transition">
              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 opacity-55" />
                {wakeTime}
              </span>
              <ChevronDown className="w-3.5 h-3.5 opacity-45" />
            </div>
          </button>
        </div>

        {/* 夜间醒来（应用内置液态玻璃键盘；睡眠时长由入睡/起床时间自动计算） */}
        <div className="tabular-nums">
          <button
            type="button"
            onClick={() => setEditingAwakenings(true)}
            className="w-full block text-left"
          >
            <span className="text-[11px] opacity-60 block mb-1">夜间醒来（次）</span>
            <div className="w-full t-input rounded-xl px-3 py-2 text-xs font-bold flex items-center justify-between active:scale-[0.98] transition">
              <span>{awakenings}</span>
              <ChevronDown className="w-3.5 h-3.5 opacity-40" />
            </div>
          </button>
        </div>

        {/* 睡眠质量 */}
        <div className="space-y-1.5">
          <span className="text-[11px] opacity-60 block">睡眠质量</span>
          <SegmentedControl<SleepQuality>
            options={QUALITIES.map((q) => ({ value: q, label: q }))}
            value={quality}
            onChange={setQuality}
            surface="muted"
            fullWidth
            radiusClass="rounded-xl"
            thumbRadiusClass="rounded-lg"
            className="p-0.5 gap-1"
            itemClassName="py-2 text-xs font-bold"
            inactiveClassName="opacity-65 hover:opacity-100"
            ariaLabel="睡眠质量"
          />
        </div>

        <button
          type="button"
          onClick={handleSave}
          className="w-full py-2.5 rounded-2xl t-btn-accent font-bold text-sm active:scale-[0.99] transition"
        >
          保存睡眠记录
        </button>
      </GestureSheet>

      <TimePickerModal
        isOpen={activeTimePicker !== null}
        title={activeTimePicker === 'bed' ? '选择入睡时间' : '选择起床时间'}
        initialTime={activeTimePicker === 'bed' ? bedTime : wakeTime}
        onConfirm={(next) => {
          if (activeTimePicker === 'bed') updateTimes(next, wakeTime);
          else if (activeTimePicker === 'wake') updateTimes(bedTime, next);
          setActiveTimePicker(null);
        }}
        onCancel={() => setActiveTimePicker(null)}
      />

      <MetricInputModal
        config={metricConfig}
        onConfirm={(val) => {
          if (val === undefined) return;
          setAwakenings(val);
        }}
        onClose={() => setEditingAwakenings(false)}
      />
    </>
  );
};
