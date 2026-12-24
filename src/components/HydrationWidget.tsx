import React from 'react';
import { Camera, Droplets, Minus, Plus } from 'lucide-react';

interface HydrationWidgetProps {
  waterMl: number;
  targetMl: number;
  customCupMl: number;
  variant?: 'compact' | 'bento' | 'full';
  onChangeDelta: (deltaMl: number) => void;
  onOpenWaterModal: () => void;
  onOpenQuickWaterStep?: () => void;
}

export const HydrationWidget: React.FC<HydrationWidgetProps> = ({
  waterMl,
  targetMl,
  customCupMl,
  variant = 'compact',
  onChangeDelta,
  onOpenWaterModal,
  onOpenQuickWaterStep,
}) => {
  const pct = Math.min(100, Math.round((waterMl / Math.max(1, targetMl)) * 100));

  if (variant === 'bento') {
    return (
      <div
        className="t-card p-3 flex flex-col justify-between gap-2"
        style={{ backgroundColor: 'var(--t-water-soft)' }}
      >
        <div className="flex items-center justify-between">
          <button
            onClick={onOpenWaterModal}
            className="text-[11px] font-bold flex items-center gap-1"
            style={{ color: 'var(--t-water-soft-text)' }}
          >
            <Droplets className="w-3.5 h-3.5" style={{ color: 'var(--t-water)' }} />
            饮水
          </button>
          <button
            onClick={onOpenWaterModal}
            className="p-1 rounded-lg"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--t-water) 16%, transparent)',
              color: 'var(--t-water-soft-text)',
            }}
            title="拍照识水 / 自定义容量"
          >
            <Camera className="w-3 h-3" />
          </button>
        </div>

        <button onClick={onOpenWaterModal} className="text-left">
          <div
            className="text-base font-extrabold tabular-nums leading-tight"
            style={{ color: 'var(--t-water-soft-text)' }}
          >
            {waterMl}
            <span className="text-[10px] font-medium opacity-75 ml-0.5">ml</span>
          </div>
          <div
            className="h-1.5 rounded-full overflow-hidden mt-1.5"
            style={{ backgroundColor: 'color-mix(in srgb, var(--t-water) 20%, transparent)' }}
          >
            <div
              className="h-full rounded-full transition-[width] duration-300"
              style={{ width: `${pct}%`, backgroundColor: 'var(--t-water)' }}
            />
          </div>
        </button>

        <div className="grid grid-cols-2 gap-1.5 tabular-nums">
          <button
            onClick={() => onChangeDelta(-customCupMl)}
            disabled={waterMl <= 0}
            className="h-7 rounded-xl flex items-center justify-center text-[11px] font-bold active:scale-95 disabled:opacity-35"
            style={{ backgroundColor: 'var(--t-card-bg)', color: 'var(--t-text-primary)' }}
          >
            −{customCupMl}
          </button>
          <button
            onClick={() => onChangeDelta(customCupMl)}
            className="h-7 rounded-xl flex items-center justify-center text-[11px] font-bold active:scale-95"
            style={{ backgroundColor: 'var(--t-water)', color: 'var(--t-water-fg)' }}
          >
            +{customCupMl}
          </button>
        </div>
      </div>
    );
  }

  if (variant === 'full') {
    return (
      <div className="t-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <button onClick={onOpenWaterModal} className="text-xs font-bold flex items-center gap-1.5">
            <Droplets className="w-4 h-4" style={{ color: 'var(--t-water)' }} />
            饮水 · <span className="tabular-nums">{waterMl} / {targetMl} ml</span>
          </button>
          <button
            onClick={onOpenWaterModal}
            className="text-[11px] font-bold px-2.5 py-1 rounded-full t-pill-soft flex items-center gap-1"
          >
            <Camera className="w-3 h-3" /> 拍水/自定
          </button>
        </div>

        <div className="h-2 rounded-full overflow-hidden t-card-muted">
          <div
            className="h-full rounded-full transition-[width] duration-300"
            style={{ width: `${pct}%`, backgroundColor: 'var(--t-water)' }}
          />
        </div>

        <div className="grid grid-cols-3 gap-2 tabular-nums">
          <button
            onClick={() => onChangeDelta(-customCupMl)}
            disabled={waterMl <= 0}
            className="py-2 rounded-xl text-xs font-bold t-card-muted active:scale-95 disabled:opacity-35"
            style={{ color: 'var(--t-danger)' }}
          >
            −{customCupMl}ml
          </button>
          <button
            onClick={() => onChangeDelta(customCupMl)}
            className="py-2 rounded-xl text-xs font-bold active:scale-95"
            style={{ backgroundColor: 'var(--t-water)', color: 'var(--t-water-fg)' }}
          >
            +{customCupMl}ml
          </button>
          <button
            onClick={onOpenWaterModal}
            className="py-2 rounded-xl text-xs font-bold t-card-muted active:scale-95"
          >
            自定义
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="t-card p-3.5 flex flex-col justify-between gap-2.5">
      <div className="flex items-center justify-between">
        <button
          onClick={onOpenWaterModal}
          className="text-xs font-semibold flex items-center gap-1"
          style={{ color: 'var(--t-text-secondary)' }}
        >
          <Droplets className="w-3.5 h-3.5" style={{ color: 'var(--t-water)' }} />
          饮水
        </button>
        <button
          onClick={onOpenWaterModal}
          className="p-1 rounded-lg t-card-muted"
          title="拍水杯识别 / 自定义容量"
        >
          <Camera className="w-3 h-3" style={{ color: 'var(--t-water)' }} />
        </button>
      </div>

        <div className="flex items-center justify-between gap-1.5">
          <button onClick={onOpenWaterModal} className="text-left min-w-0">
            <div className="text-lg font-extrabold tabular-nums leading-none">
              {waterMl}
              <span className="text-[11px] font-medium ml-1" style={{ color: 'var(--t-text-muted)' }}>
                ml
              </span>
            </div>
          </button>
          {onOpenQuickWaterStep && (
            <button
              type="button"
              onClick={onOpenQuickWaterStep}
              aria-label="修改快捷饮水量"
              className="px-1.5 py-0.5 rounded-full t-pill-soft text-[10px] font-bold tabular-nums shrink-0"
            >
              ±{customCupMl}ml
            </button>
          )}
        </div>
        <div className="h-1.5 rounded-full overflow-hidden t-card-muted mt-2">
          <div
            className="h-full rounded-full transition-[width] duration-300"
            style={{ width: `${pct}%`, backgroundColor: 'var(--t-water)' }}
          />
        </div>

      <div className="flex items-center gap-1.5">
        <button
          onClick={() => onChangeDelta(-customCupMl)}
          disabled={waterMl <= 0}
          className="w-8 h-7 rounded-xl t-card-muted flex items-center justify-center font-bold text-xs active:scale-95 disabled:opacity-35"
          aria-label="减少饮水"
        >
          <Minus className="w-3.5 h-3.5" />
        </button>
        <button
          onClick={() => onChangeDelta(customCupMl)}
          className="flex-1 h-7 rounded-xl text-[11px] font-bold tabular-nums active:scale-95 flex items-center justify-center gap-0.5"
          style={{ backgroundColor: 'var(--t-water-soft)', color: 'var(--t-water-soft-text)' }}
        >
          <Plus className="w-3 h-3" />
          {customCupMl}
        </button>
      </div>
    </div>
  );
};
