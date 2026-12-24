import React, { useState } from 'react';
import { AlertTriangle, Footprints, Navigation, PenLine } from 'lucide-react';
import type {
  CountryCode,
  LocationAccuracyLevel,
  LocationPermissionState,
} from '../types/health';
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
  locationSupported?: boolean;
  locationPermState?: LocationPermissionState;
  locationAccuracyLevel?: LocationAccuracyLevel;
  locationServiceEnabled?: boolean;
  locationMotionMode?: FusionMotionMode;
  locationAccuracyM?: number | null;
  calibratedStrideM?: number;
  locationError?: string | null;
  onRequestLocationPermission?: () => void;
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
  locationSupported = true,
  locationPermState = 'prompt',
  locationAccuracyLevel = 'unknown',
  locationServiceEnabled = true,
  locationMotionMode = 'stationary',
  locationAccuracyM = null,
  calibratedStrideM,
  locationError = null,
  onRequestLocationPermission,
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
  const pct = steps > 0 ? Math.min(100, Math.round((steps / Math.max(1, effectiveTarget)) * 100)) : 0;
  const km = estimateStepDistanceKm(steps, heightCm, calibratedStrideM);
  const kcal = estimateStepCalories(steps, weightKg);
  const strideCm = calibratedStrideM ? Math.round(calibratedStrideM * 100) : null;

  const isGranted = locationPermState === 'granted';
  const isApproximate = isGranted && locationAccuracyLevel === 'approximate';
  const isPreciseReady = locationSupported && isGranted && locationServiceEnabled && !isApproximate;

  const motionBadge = (() => {
    if (locationMotionMode === 'vehicle_suppressed') {
      return {
        label: '乘车滤除',
        color: 'var(--t-fat)',
        bg: 'color-mix(in srgb, var(--t-fat) 16%, transparent)',
      };
    }
    if (locationMotionMode === 'running') {
      return {
        label: '跑步',
        color: 'var(--t-protein)',
        bg: 'color-mix(in srgb, var(--t-protein) 16%, transparent)',
      };
    }
    if (locationMotionMode === 'walking') {
      return {
        label: '步行',
        color: 'var(--t-protein)',
        bg: 'color-mix(in srgb, var(--t-protein) 16%, transparent)',
      };
    }
    return null;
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

          {/* 精准定位状态 / 权限错误提示（默认开启，无开关） */}
          {!locationSupported ? (
            <div
              className="t-sheet-section px-3.5 py-2.5 text-xs flex items-center gap-2"
              style={{ color: 'var(--t-danger)' }}
            >
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>当前设备不支持精准定位校准</span>
            </div>
          ) : !locationServiceEnabled ? (
            <div
              className="t-sheet-section px-3.5 py-2.5 flex items-center justify-between gap-2.5"
              style={{
                backgroundColor: 'var(--t-danger-soft)',
                borderColor: 'color-mix(in srgb, var(--t-danger) 30%, transparent)',
              }}
            >
              <span className="text-xs font-semibold flex items-center gap-1.5 min-w-0" style={{ color: 'var(--t-danger)' }}>
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span className="truncate">手机定位服务未开启，请开启后重试</span>
              </span>
              {onRequestLocationPermission && (
                <button
                  type="button"
                  onClick={onRequestLocationPermission}
                  className="px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 t-btn-accent active:scale-95 transition"
                >
                  重试
                </button>
              )}
            </div>
          ) : !isGranted ? (
            <div
              className="t-sheet-section px-3.5 py-2.5 flex items-center justify-between gap-2.5"
              style={{
                backgroundColor: 'var(--t-danger-soft)',
                borderColor: 'color-mix(in srgb, var(--t-danger) 30%, transparent)',
              }}
            >
              <span className="text-xs font-semibold flex items-start gap-1.5 min-w-0" style={{ color: 'var(--t-danger)' }}>
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="leading-snug">未开启精准定位权限，请允许精准定位以提高计步精度</span>
              </span>
              {onRequestLocationPermission && (
                <button
                  type="button"
                  onClick={onRequestLocationPermission}
                  className="px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 t-btn-accent active:scale-95 transition"
                >
                  去授权
                </button>
              )}
            </div>
          ) : isApproximate ? (
            <div
              className="t-sheet-section px-3.5 py-2.5 flex items-center justify-between gap-2.5"
              style={{
                backgroundColor: 'var(--t-fat-soft)',
                borderColor: 'color-mix(in srgb, var(--t-fat) 32%, transparent)',
              }}
            >
              <span className="text-xs font-semibold flex items-start gap-1.5 min-w-0" style={{ color: 'var(--t-fat)' }}>
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="leading-snug">当前仅授予模糊定位权限，请在系统设置中切换为精准定位</span>
              </span>
              {onRequestLocationPermission && (
                <button
                  type="button"
                  onClick={onRequestLocationPermission}
                  className="px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 t-btn-accent active:scale-95 transition"
                >
                  重新授权
                </button>
              )}
            </div>
          ) : isPreciseReady ? (
            <div className="t-sheet-section px-3.5 py-2.5 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold">
                  <Navigation className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--t-protein)' }} />
                  <span>精准定位</span>
                  {motionBadge && (
                    <span
                      className="text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0"
                      style={{ color: motionBadge.color, backgroundColor: motionBadge.bg }}
                    >
                      {motionBadge.label}
                    </span>
                  )}
                </div>
                <div
                  className="flex items-center gap-2.5 text-[11px] tabular-nums"
                  style={{ color: 'var(--t-text-secondary)' }}
                >
                  {strideCm !== null && <span>步幅 {strideCm}cm</span>}
                  {locationAccuracyM !== null && <span>±{Math.round(locationAccuracyM)}m</span>}
                </div>
              </div>
              {locationError && (
                <div className="text-[11px] leading-snug" style={{ color: 'var(--t-danger)' }}>
                  {locationError}
                </div>
              )}
            </div>
          ) : null}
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
