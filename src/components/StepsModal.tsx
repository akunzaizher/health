import React, { useState } from 'react';
import { Footprints, Navigation, PenLine } from 'lucide-react';
import type { CountryCode, LocationAccuracyLevel } from '../types/health';
import type { FusionMotionMode } from '../services/locationStepFusion';
import type { DailyExerciseRecommendation } from '../utils/exerciseRecommendation';
import {
  estimateStepCalories,
  estimateStepDistanceKm,
  getRecommendedDailySteps,
} from '../services/pedometerService';
import { GestureSheet } from './GestureSheet';
import { ElasticScrollView } from './ElasticScrollView';
import { MetricInputModal, type MetricFieldConfig } from './MetricInputModal';
import { FluidSurface } from './FluidSurface';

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
  locationEnabled?: boolean;
  locationAccuracyLevel?: LocationAccuracyLevel;
  locationMotionMode?: FusionMotionMode;
  locationAccuracyM?: number | null;
  calibratedStrideM?: number;
  locationError?: string | null;
  onToggleLocation?: (enabled: boolean) => void;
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
  locationEnabled = false,
  locationAccuracyLevel = 'unknown',
  locationMotionMode = 'stationary',
  locationAccuracyM = null,
  calibratedStrideM,
  locationError = null,
  onToggleLocation,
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
  const km = estimateStepDistanceKm(steps, heightCm, calibratedStrideM);
  const kcal = estimateStepCalories(steps, weightKg);
  const strideCm = calibratedStrideM ? Math.round(calibratedStrideM * 100) : null;

  const locBadge = (() => {
    if (!locationEnabled) return { label: '未开启', color: 'var(--t-text-secondary)', bg: 'var(--t-card-bg)' };
    if (locationMotionMode === 'vehicle_suppressed') {
      return {
        label: '乘车滤除',
        color: 'var(--t-fat)',
        bg: 'color-mix(in srgb, var(--t-fat) 16%, transparent)',
      };
    }
    if (locationAccuracyLevel === 'approximate') {
      return {
        label: '大致定位',
        color: 'var(--t-fat)',
        bg: 'color-mix(in srgb, var(--t-fat) 16%, transparent)',
      };
    }
    return {
      label: '精准定位',
      color: 'var(--t-protein)',
      bg: 'color-mix(in srgb, var(--t-protein) 16%, transparent)',
    };
  })();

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
    <>
      <GestureSheet
        isOpen={isOpen}
        onClose={onClose}
        pullToDismiss="none"
        closeOnBackdrop
        backLayerKey="steps-modal"
        sheetClassName="w-full max-w-md max-h-[76dvh] rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden t-modal-glass"
      >
        {/* 顶栏 */}
        <div
          data-sheet-drag-zone="true"
          className="t-sheet-header pt-3 flex items-center justify-between"
        >
          <span className="text-sm font-bold flex items-center gap-1.5">
            <Footprints className="w-4 h-4" style={{ color: 'var(--t-protein)' }} />
            步数
          </span>
          {onCalibrateSteps && (
            <button
              type="button"
              onClick={() => setCalibrateOpen(true)}
              className="px-2.5 py-1 rounded-full t-card-muted text-[11px] font-bold inline-flex items-center gap-1 active:scale-95 transition"
            >
              <PenLine className="w-3 h-3" /> 校准
            </button>
          )}
        </div>

        <ElasticScrollView as="div" className="flex-1 min-h-0" innerClassName="p-4 space-y-3">
          {/* 今日步数流体主览卡 */}
          <div className="t-sheet-hero p-4 space-y-3">
            <FluidSurface percent={pct} tone="protein" intensity="medium" />
            <div className="relative z-10 flex items-baseline justify-between tabular-nums">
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

            <div className="relative z-10 h-1.5 rounded-full t-card-muted overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{ width: `${pct}%`, backgroundColor: 'var(--t-protein)' }}
              />
            </div>

            <div
              className="relative z-10 flex items-center justify-between gap-2 text-[11px] tabular-nums"
              style={{ color: 'var(--t-text-secondary)' }}
            >
              <span className="truncate">
                {km} km · {kcal} kcal
                {stepsSyncedAt ? ` · ${stepsSyncedAt}` : ''}
              </span>
            </div>

            {trackingError && (
              <div
                className="relative z-10 text-[11px] leading-snug pt-0.5"
                style={{ color: 'var(--t-danger)' }}
              >
                {trackingError}
              </div>
            )}
          </div>

          {onToggleLocation && (
            <div className="t-sheet-section p-4 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Navigation
                    className="w-4 h-4 shrink-0"
                    style={{
                      color: locationEnabled ? 'var(--t-protein)' : 'var(--t-text-secondary)',
                    }}
                  />
                  <span className="text-xs font-bold truncate">精准定位校准</span>
                  <span
                    className="text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0"
                    style={{ color: locBadge.color, backgroundColor: locBadge.bg }}
                  >
                    {locBadge.label}
                  </span>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={locationEnabled}
                  aria-label="精准定位校准"
                  onClick={() => onToggleLocation(!locationEnabled)}
                  className={`w-11 h-6 rounded-full p-0.5 transition flex items-center shrink-0 ${
                    locationEnabled ? 'justify-end' : 'justify-start t-card'
                  }`}
                  style={
                    locationEnabled ? { backgroundColor: 'var(--t-accent)' } : undefined
                  }
                >
                  <span className="w-5 h-5 rounded-full bg-white shadow-sm block" />
                </button>
              </div>

              {(locationEnabled || strideCm !== null) && (
                <div
                  className="flex items-center gap-3 text-[11px] tabular-nums"
                  style={{ color: 'var(--t-text-secondary)' }}
                >
                  {strideCm !== null && <span>步幅 {strideCm} cm</span>}
                  {locationEnabled && locationAccuracyM !== null && (
                    <span>精度 ±{Math.round(locationAccuracyM)}m</span>
                  )}
                </div>
              )}

              {locationError && (
                <div className="text-[11px] leading-snug" style={{ color: 'var(--t-danger)' }}>
                  {locationError}
                </div>
              )}
            </div>
          )}
        </ElasticScrollView>
      </GestureSheet>

      <MetricInputModal
        config={calibrateConfig}
        onConfirm={(val) => {
          if (val !== undefined && onCalibrateSteps) {
            onCalibrateSteps(Math.max(0, Math.round(val)));
          }
        }}
        onClose={() => setCalibrateOpen(false)}
      />
    </>
  );
};
