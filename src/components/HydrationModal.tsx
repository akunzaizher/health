import React, { useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  Image as ImageIcon,
  Loader2,
  Minus,
  Plus,
  RotateCcw,
  Settings,
  Undo2,
  X,
} from 'lucide-react';
import type { VisionApiSettings, WaterPhotoResult } from '../types/health';
import {
  analyzeWaterPhoto,
  compressImageToDataUrl,
  getActiveVisionModel,
  isModelVisionCapable,
} from '../services/visionService';
import { MetricInputModal, type MetricFieldConfig } from './MetricInputModal';

interface HydrationModalProps {
  isOpen: boolean;
  waterMl: number;
  targetMl: number;
  customCupMl: number;
  visionSettings: VisionApiSettings;
  onClose: () => void;
  onChangeDelta: (deltaMl: number) => void;
  onSetExact: (ml: number) => void;
  onUpdateCustomCupMl: (cupMl: number) => void;
  onOpenSettings: () => void;
}

export const HydrationModal: React.FC<HydrationModalProps> = ({
  isOpen,
  waterMl,
  targetMl,
  customCupMl,
  visionSettings,
  onClose,
  onChangeDelta,
  onSetExact,
  onUpdateCustomCupMl,
  onOpenSettings,
}) => {
  const camRef = useRef<HTMLInputElement | null>(null);
  const albumRef = useRef<HTMLInputElement | null>(null);

  const [customInput, setCustomInput] = useState<number>(() =>
    [100, 150, 250].includes(customCupMl) ? customCupMl : 350
  );
  const [deltaKeypadOpen, setDeltaKeypadOpen] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [visionHintKind, setVisionHintKind] = useState<'none' | 'no_key' | 'no_vision'>('none');
  const [lastAutoResult, setLastAutoResult] = useState<WaterPhotoResult | null>(null);

  if (!isOpen) return null;

  const activeModel = getActiveVisionModel(visionSettings);
  const hasApiKey = Boolean(activeModel?.apiKey.trim());
  const hasVisionCapability = isModelVisionCapable(activeModel);
  const pct = Math.min(100, Math.round((waterMl / Math.max(1, targetMl)) * 100));

  const triggerWaterPick = (ref: React.RefObject<HTMLInputElement | null>) => {
    setScanError(null);
    if (!hasApiKey) {
      setVisionHintKind('no_key');
      return;
    }
    if (!hasVisionCapability) {
      setVisionHintKind('no_vision');
      return;
    }
    setVisionHintKind('none');
    ref.current?.click();
  };

  const handleWaterPhoto = async (file: File) => {
    setScanError(null);
    setVisionHintKind('none');
    setIsScanning(true);
    try {
      const dataUrl = await compressImageToDataUrl(file, 900);
      const res = await analyzeWaterPhoto(dataUrl, visionSettings);
      onChangeDelta(res.estimatedMl);
      setLastAutoResult(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '识别失败';
      if (msg === 'NO_API_KEY') {
        setVisionHintKind('no_key');
      } else if (msg === 'NO_VISION_SUPPORT') {
        setVisionHintKind('no_vision');
      } else {
        setScanError(msg);
      }
    } finally {
      setIsScanning(false);
    }
  };

  const applyCustomDelta = (sign: 1 | -1) => {
    const ml = Math.max(0, Math.round(customInput));
    if (ml > 0) onChangeDelta(sign * ml);
  };

  const saveDefaultCup = (val: number) => {
    const clean = Math.max(50, Math.min(2000, Math.round(val)));
    setCustomInput(clean);
    onUpdateCustomCupMl(clean);
  };

  const keypadConfig: MetricFieldConfig | null = deltaKeypadOpen
    ? {
        key: 'hydration-delta',
        label: '本次饮水量',
        unit: 'ml',
        mode: 'keypad',
        value: 0,
        min: 0,
        max: 2000,
        step: 50,
        allowDecimal: false,
        optional: false,
        defaultFallback: 0,
        hideStepButtons: true,
        hideFooterSummary: true,
      }
    : null;

  return (
    <div className="fixed inset-0 z-50 t-modal-backdrop flex items-end sm:items-center justify-center">
      <div className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl p-4 space-y-4 t-modal-glass">
        <div
          className="flex items-center justify-between pb-2.5"
          style={{ borderBottom: '1px solid var(--t-border)' }}
        >
          <h3 className="text-sm font-extrabold">饮水</h3>
          <div className="flex items-center gap-2">
            {waterMl > 0 && (
              <button
                type="button"
                onClick={() => onSetExact(0)}
                className="text-[11px] px-2 py-1 rounded-full t-card-muted flex items-center gap-1 opacity-70"
              >
                <RotateCcw className="w-3 h-3" /> 归零
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-full t-card-muted"
              aria-label="关闭"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-baseline justify-between tabular-nums">
            <div>
              <span className="text-3xl font-black" style={{ color: 'var(--t-water)' }}>
                {waterMl}
              </span>
              <span className="text-xs ml-1 opacity-55">/ {targetMl} ml</span>
            </div>
            <span className="text-xs font-bold opacity-65">{pct}%</span>
          </div>
          <div className="h-2 rounded-full t-card-muted overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-300"
              style={{ width: `${pct}%`, backgroundColor: 'var(--t-water)' }}
            />
          </div>
        </div>

        <div className="space-y-2">
          <input
            ref={camRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleWaterPhoto(f);
              e.target.value = '';
            }}
          />
          <input
            ref={albumRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleWaterPhoto(f);
              e.target.value = '';
            }}
          />

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => triggerWaterPick(camRef)}
              disabled={isScanning}
              className="py-2.5 rounded-2xl t-btn-accent text-xs font-bold flex items-center justify-center gap-1.5"
            >
              {isScanning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Camera className="w-4 h-4" />}
              拍照识水
            </button>
            <button
              type="button"
              onClick={() => triggerWaterPick(albumRef)}
              disabled={isScanning}
              className="py-2.5 rounded-2xl t-card-muted text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <ImageIcon className="w-4 h-4" /> 相册
            </button>
          </div>

          {visionHintKind === 'no_key' && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenSettings();
              }}
              className="w-full py-2 px-3 rounded-2xl t-card-muted text-xs font-semibold flex items-center justify-between active:scale-[0.99] transition"
            >
              <span className="flex items-center gap-1.5 opacity-80">
                <Settings className="w-3.5 h-3.5" /> 请先配置多模态 AI 模型以使用拍照识水
              </span>
              <span className="font-bold t-pill-soft px-2.5 py-0.5 rounded-full text-[11px] shrink-0">
                前往添加
              </span>
            </button>
          )}

          {visionHintKind === 'no_vision' && (
            <div className="t-card-muted rounded-2xl p-3 space-y-2">
              <div className="flex items-start gap-2">
                <AlertTriangle
                  className="w-4 h-4 shrink-0 mt-0.5"
                  style={{ color: 'var(--t-danger)' }}
                />
                <div className="min-w-0 space-y-0.5">
                  <div className="text-xs font-bold">
                    当前模型「{activeModel?.name}」暂不支持视觉识图
                  </div>
                  <div
                    className="text-[11px] leading-relaxed"
                    style={{ color: 'var(--t-text-secondary)' }}
                  >
                    拍照识水需要具备多模态视觉能力的模型，请前往「多模态AI配置」更换支持识图的模型。
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSettings();
                }}
                className="w-full py-1.5 rounded-xl t-btn-accent text-xs font-bold active:scale-[0.98] transition"
              >
                前往更换多模态模型
              </button>
            </div>
          )}

          {scanError && (
            <div className="text-[11px]" style={{ color: 'var(--t-danger)' }}>{scanError}</div>
          )}

          {lastAutoResult && (
            <div className="t-pill-soft rounded-xl px-3 py-2 flex items-center justify-between text-[11px]">
              <span className="flex items-center gap-1 truncate">
                <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                已自动记入 +{lastAutoResult.estimatedMl}ml · {lastAutoResult.containerName}
              </span>
              <button
                type="button"
                onClick={() => {
                  onChangeDelta(-lastAutoResult.estimatedMl);
                  setLastAutoResult(null);
                }}
                className="inline-flex items-center gap-0.5 font-bold shrink-0"
              >
                <Undo2 className="w-3 h-3" /> 撤销
              </button>
            </div>
          )}
        </div>

        {/* 本次加减饮水量（点击呼出应用内置液态玻璃键盘） */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => applyCustomDelta(-1)}
            disabled={waterMl <= 0}
            className="px-4 py-2.5 rounded-xl t-card-muted text-xs font-bold disabled:opacity-30 active:scale-95 transition"
          >
            <Minus className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setDeltaKeypadOpen(true)}
            className="flex-1 flex items-center justify-center gap-1 t-input rounded-xl px-3 py-2 active:scale-[0.98] transition"
          >
            <span className="text-sm font-extrabold tabular-nums">{customInput}</span>
            <span className="text-xs opacity-55">ml</span>
          </button>
          <button
            type="button"
            onClick={() => applyCustomDelta(1)}
            className="px-4 py-2.5 rounded-xl t-btn-accent text-xs font-bold active:scale-95 transition"
          >
            <Plus className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2 pt-2" style={{ borderTop: '1px solid var(--t-border)' }}>
          {[100, 150, 250].map((v) => (
            <button
              key={v}
              type="button"
              onClick={() => saveDefaultCup(v)}
              className={`py-1.5 rounded-xl text-xs font-bold tabular-nums active:scale-95 transition ${
                customInput === v ? 't-btn-accent' : 't-card-muted'
              }`}
            >
              {v}
            </button>
          ))}
        </div>
      </div>

      <MetricInputModal
        config={keypadConfig}
        onConfirm={(val) => {
          if (val !== undefined && val > 0) {
            onChangeDelta(val);
          }
        }}
        onClose={() => setDeltaKeypadOpen(false)}
      />
    </div>
  );
};
