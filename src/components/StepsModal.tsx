import React, { useState } from 'react';
import { Footprints, PenLine, X } from 'lucide-react';
import type { CountryCode } from '../types/health';
import type { DailyExerciseRecommendation } from '../utils/exerciseRecommendation';
import {
  estimateStepCalories,
  estimateStepDistanceKm,
  getRecommendedDailySteps,
} from '../services/pedometerService';
import { MetricInputModal, type MetricFieldConfig } from './MetricInputModal';

interface StepsModalProps {
  isOpen: boolean;
  steps: number;
  stepsSyncedAt?: string;
  targetSteps?: number;
  dynamicRec?: DailyExerciseRecommendation;
  countryCode: CountryCode;
  age: number;
  heightCm?: number;
  weightKg?: number;
  trackingError: string | null;
  onCalibrateSteps?: (nextSteps: number) => void;
  onClose: () => void;
}

export const StepsModal: React.FC<StepsModalProps> = ({
  isOpen,
  steps,
  stepsSyncedAt,
  targetSteps,
  dynamicRec,
  countryCode,
  age,
  heightCm,
  weightKg,
  trackingError,
  onCalibrateSteps,
  onClose,
}) => {
  const [calibrateOpen, setCalibrateOpen] = useState(false);

  if (!isOpen) return null;

  const rec = getRecommendedDailySteps(countryCode, age);
  const effectiveTarget = dynamicRec?.isActive
    ? dynamicRec.recommendedSteps
    : targetSteps && targetSteps >= 500
      ? targetSteps
      : rec.target;
  const pct = Math.min(100, Math.round((steps / Math.max(1, effectiveTarget)) * 100));
  const km = estimateStepDistanceKm(steps, heightCm);
  const kcal = estimateStepCalories(steps, weightKg);

  const calibrateConfig: MetricFieldConfig | null = calibrateOpen
    ? {
        key: 'steps-calibrate',
        label: '校准步数',
        unit: '步',
        mode: 'keypad',
        value: steps,
        min: 0,
        max: 200000,
        step: 100,
        allowDecimal: false,
        optional: false,
        defaultFallback: steps,
        hideStepButtons: true,
        hideFooterSummary: true,
      }
    : null;

  return (
    <div className="fixed inset-0 z-50 t-modal-backdrop flex items-end sm:items-center justify-center">
      <div className="w-full max-w-md max-h-[90dvh] rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden t-modal-glass">
        {/* 顶栏 */}
        <div
          className="px-4 py-3 flex items-center justify-between shrink-0"
          style={{ borderBottom: '1px solid var(--t-border)' }}
        >
          <span className="text-sm font-bold flex items-center gap-1.5">
            <Footprints className="w-4 h-4" style={{ color: 'var(--t-protein)' }} />
            步数
          </span>
          <div className="flex items-center gap-1.5">
            {onCalibrateSteps && (
              <button
                type="button"
                onClick={() => setCalibrateOpen(true)}
                className="px-2.5 py-1 rounded-full t-card-muted text-[11px] font-bold inline-flex items-center gap-1 active:scale-95 transition"
              >
                <PenLine className="w-3 h-3" /> 校准
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-full t-card-muted active:scale-95 transition"
              aria-label="关闭"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3">
          {/* 今日步数总览 */}
          <div className="t-card-muted p-3.5 space-y-2.5">
            <div className="flex items-baseline justify-between tabular-nums">
              <div className="flex items-baseline gap-1">
                <span className="text-3xl font-black leading-none">
                  {steps.toLocaleString()}
                </span>
                <span className="text-xs opacity-55">
                  / {effectiveTarget.toLocaleString()} 步
                </span>
              </div>
              <span className="text-xs font-bold t-pill-soft px-2 py-0.5 rounded-full">
                {pct}%
              </span>
            </div>

            <div className="h-1.5 rounded-full t-card overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{ width: `${pct}%`, backgroundColor: 'var(--t-protein)' }}
              />
            </div>

            <div
              className="flex items-center justify-between gap-2 text-[11px] tabular-nums"
              style={{ color: 'var(--t-text-secondary)' }}
            >
              <span className="truncate">
                {km} km · {kcal} kcal
                {stepsSyncedAt ? ` · ${stepsSyncedAt}` : ''}
              </span>
            </div>

            {trackingError && (
              <div
                className="text-[11px] leading-snug pt-0.5"
                style={{ color: 'var(--t-danger)' }}
              >
                {trackingError}
              </div>
            )}
          </div>
        </div>
      </div>

      <MetricInputModal
        config={calibrateConfig}
        onConfirm={(val) => {
          if (val !== undefined && onCalibrateSteps) {
            onCalibrateSteps(Math.max(0, Math.round(val)));
          }
        }}
        onClose={() => setCalibrateOpen(false)}
      />
    </div>
  );
};
