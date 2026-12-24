import React, { useEffect, useState } from 'react';
import { Droplets, Minus, Plus } from 'lucide-react';
import { findWaterVesselByMl } from '../services/storage';
import { triggerKeyHaptic } from '../services/hapticFeedback';
import { GestureSheet } from './GestureSheet';

interface QuickWaterStepModalProps {
  isOpen: boolean;
  currentStepMl: number;
  onClose: () => void;
  onSave: (stepMl: number) => void;
}

const QUICK_STEP_PRESETS: readonly number[] = [
  100, 150, 180, 200, 250, 300, 350, 400, 500, 550, 750, 1000,
];

function clampStepMl(val: number): number {
  if (!Number.isFinite(val)) return 250;
  return Math.min(2000, Math.max(10, Math.round(val)));
}

export const QuickWaterStepModal: React.FC<QuickWaterStepModalProps> = ({
  isOpen,
  currentStepMl,
  onClose,
  onSave,
}) => {
  const [draftMl, setDraftMl] = useState<number>(() => clampStepMl(currentStepMl));
  const [rawInput, setRawInput] = useState<string>(() => String(clampStepMl(currentStepMl)));

  useEffect(() => {
    if (!isOpen) return;
    const clean = clampStepMl(currentStepMl);
    setDraftMl(clean);
    setRawInput(String(clean));
  }, [isOpen, currentStepMl]);

  const applyDraft = (next: number) => {
    const clean = clampStepMl(next);
    setDraftMl(clean);
    setRawInput(String(clean));
  };

  const handleConfirm = () => {
    triggerKeyHaptic('fn');
    onSave(clampStepMl(draftMl));
    onClose();
  };

  return (
    <GestureSheet
      isOpen={isOpen}
      onClose={onClose}
      pullToDismiss="drawer"
      closeOnBackdrop
      backLayerKey="quick-water-step"
      sheetClassName="w-full max-w-md max-h-[82dvh] rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden t-modal-glass"
    >
      <div
        data-sheet-drag-zone="true"
        className="t-sheet-header pb-2.5 flex items-center justify-between gap-2"
      >
        <span className="inline-flex items-center gap-1.5 text-sm font-extrabold">
          <Droplets className="w-4 h-4" style={{ color: 'var(--t-water)' }} />
          <span>快捷饮水量</span>
        </span>
        <span
          className="text-sm font-black tabular-nums"
          style={{ color: 'var(--t-water)' }}
        >
          {draftMl} ml
        </span>
      </div>

      <div className="px-4 py-3 space-y-3">
        <div className="grid grid-cols-3 gap-2 tabular-nums">
          {QUICK_STEP_PRESETS.map((ml) => {
            const vessel = findWaterVesselByMl(ml);
            const active = draftMl === ml;
            return (
              <button
                key={ml}
                type="button"
                onClick={() => {
                  triggerKeyHaptic('key');
                  applyDraft(ml);
                }}
                className={`py-2 px-2 rounded-2xl flex flex-col items-center justify-center gap-0.5 active:scale-95 transition ${
                  active ? 't-btn-accent' : 't-card-muted'
                }`}
              >
                <span className="text-xs font-extrabold leading-tight">{ml} ml</span>
                {vessel && (
                  <span className="text-[10px] font-medium opacity-75 leading-tight truncate max-w-full">
                    {vessel.name}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="t-card-muted rounded-2xl p-2 flex items-center gap-1.5 tabular-nums">
          <button
            type="button"
            onClick={() => {
              triggerKeyHaptic('key');
              applyDraft(draftMl - 50);
            }}
            className="h-9 px-2.5 rounded-xl t-card text-[11px] font-bold active:scale-95 transition shrink-0"
          >
            −50
          </button>
          <button
            type="button"
            onClick={() => {
              triggerKeyHaptic('key');
              applyDraft(draftMl - 10);
            }}
            className="h-9 w-9 rounded-xl t-card inline-flex items-center justify-center active:scale-95 transition shrink-0"
            aria-label="减少 10ml"
          >
            <Minus className="w-3.5 h-3.5" />
          </button>
          <div className="flex-1 min-w-0 h-9 rounded-xl t-input px-2.5 flex items-center justify-center gap-1">
            <input
              type="number"
              inputMode="numeric"
              min={10}
              max={2000}
              value={rawInput}
              onChange={(e) => {
                const v = e.target.value;
                setRawInput(v);
                const parsed = Number(v);
                if (Number.isFinite(parsed) && parsed >= 10 && parsed <= 2000) {
                  setDraftMl(Math.round(parsed));
                }
              }}
              onBlur={() => {
                const parsed = Number(rawInput);
                applyDraft(Number.isFinite(parsed) ? parsed : draftMl);
              }}
              className="w-16 bg-transparent text-center text-sm font-black outline-none tabular-nums"
              aria-label="自定义快捷饮水量"
            />
            <span className="text-xs font-bold opacity-60 shrink-0">ml</span>
          </div>
          <button
            type="button"
            onClick={() => {
              triggerKeyHaptic('key');
              applyDraft(draftMl + 10);
            }}
            className="h-9 w-9 rounded-xl t-card inline-flex items-center justify-center active:scale-95 transition shrink-0"
            aria-label="增加 10ml"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              triggerKeyHaptic('key');
              applyDraft(draftMl + 50);
            }}
            className="h-9 px-2.5 rounded-xl t-card text-[11px] font-bold active:scale-95 transition shrink-0"
          >
            +50
          </button>
        </div>
      </div>

      <div className="t-sheet-footer grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={onClose}
          className="t-sheet-cta t-card-muted font-bold active:scale-95 transition"
        >
          取消
        </button>
        <button
          type="button"
          onClick={handleConfirm}
          className="t-sheet-cta t-btn-accent font-bold active:scale-95 transition"
          style={{
            backgroundColor: 'var(--t-water)',
            color: 'var(--t-water-fg)',
          }}
        >
          确定
        </button>
      </div>
    </GestureSheet>
  );
};
