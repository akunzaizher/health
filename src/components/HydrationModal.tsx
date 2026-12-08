import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  CupSoda,
  Image as ImageIcon,
  Loader2,
  Minus,
  Plus,
  RotateCcw,
  Settings,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import type { VisionApiSettings, WaterCupPreset, WaterPhotoResult } from '../types/health';
import { DEFAULT_WATER_CUPS, MAX_WATER_CUPS } from '../services/storage';
import {
  analyzeWaterPhoto,
  compressImageToDataUrl,
  getActiveVisionModel,
} from '../services/visionService';
import { MetricInputModal, type MetricFieldConfig } from './MetricInputModal';

interface HydrationModalProps {
  isOpen: boolean;
  waterMl: number;
  targetMl: number;
  customCupMl: number;
  waterCups?: WaterCupPreset[];
  activeWaterCupId?: string;
  visionSettings: VisionApiSettings;
  onClose: () => void;
  onChangeDelta: (deltaMl: number) => void;
  onSetExact: (ml: number) => void;
  onUpdateCustomCupMl: (cupMl: number) => void;
  onUpdateWaterCups?: (cups: WaterCupPreset[], nextActiveId?: string) => void;
  onOpenSettings: () => void;
}

export const HydrationModal: React.FC<HydrationModalProps> = ({
  isOpen,
  waterMl,
  targetMl,
  customCupMl,
  waterCups,
  activeWaterCupId,
  visionSettings,
  onClose,
  onChangeDelta,
  onSetExact,
  onUpdateCustomCupMl,
  onUpdateWaterCups,
  onOpenSettings,
}) => {
  const camRef = useRef<HTMLInputElement | null>(null);
  const albumRef = useRef<HTMLInputElement | null>(null);

  const cups = waterCups && waterCups.length > 0 ? waterCups : DEFAULT_WATER_CUPS;
  const activeCup =
    cups.find((c) => c.id === activeWaterCupId) ??
    cups.find((c) => c.capacityMl === customCupMl) ??
    cups[0];

  const [customInput, setCustomInput] = useState<number>(() => activeCup?.capacityMl ?? customCupMl);
  const [deltaKeypadOpen, setDeltaKeypadOpen] = useState(false);
  const [addingCup, setAddingCup] = useState(false);
  const [managingCups, setManagingCups] = useState(false);
  const [newCupName, setNewCupName] = useState('');
  const [newCupMl, setNewCupMl] = useState('500');
  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [visionHintKind, setVisionHintKind] = useState<'none' | 'no_key' | 'no_vision'>('none');
  const [lastAutoResult, setLastAutoResult] = useState<WaterPhotoResult | null>(null);

  const activeModel = getActiveVisionModel(visionSettings);
  const hasApiKey = Boolean(activeModel?.apiKey.trim());
  const canAddMoreCups = cups.length < MAX_WATER_CUPS;

  useEffect(() => {
    if (isOpen) {
      setVisionHintKind('none');
      setScanError(null);
      setAddingCup(false);
      setManagingCups(false);
      setCustomInput(activeCup?.capacityMl ?? customCupMl);
    }
  }, [isOpen, activeCup?.id, activeCup?.capacityMl, customCupMl, activeModel?.id, activeModel?.model, activeModel?.endpoint]);

  if (!isOpen) return null;

  const pct = Math.min(100, Math.round((waterMl / Math.max(1, targetMl)) * 100));

  const handleSelectCup = (cup: WaterCupPreset) => {
    if (managingCups) return;
    setCustomInput(cup.capacityMl);
    onUpdateCustomCupMl(cup.capacityMl);
    onUpdateWaterCups?.(cups, cup.id);
  };

  const handleAddCup = () => {
    if (cups.length >= MAX_WATER_CUPS) return;
    const cap = Math.min(2000, Math.max(50, Math.round(Number(newCupMl) || 0)));
    const name = newCupName.trim().slice(0, 12) || `水杯${cap}ml`;
    if (cap < 50) return;
    const item: WaterCupPreset = {
      id: `cup-${Date.now()}`,
      name,
      capacityMl: cap,
    };
    const nextCups = [...cups, item].slice(0, MAX_WATER_CUPS);
    onUpdateWaterCups?.(nextCups, item.id);
    onUpdateCustomCupMl(cap);
    setCustomInput(cap);
    setNewCupName('');
    setNewCupMl('500');
    setAddingCup(false);
  };

  const handleDeleteCup = (id: string) => {
    if (cups.length <= 1) return;
    const nextCups = cups.filter((c) => c.id !== id);
    const nextActive = activeCup.id === id ? nextCups[0] : activeCup;
    onUpdateWaterCups?.(nextCups, nextActive.id);
    if (activeCup.id === id) {
      setCustomInput(nextActive.capacityMl);
      onUpdateCustomCupMl(nextActive.capacityMl);
    }
    if (nextCups.length <= 1) {
      setManagingCups(false);
    }
  };

  const triggerWaterPick = (ref: React.RefObject<HTMLInputElement | null>) => {
    setScanError(null);
    if (!hasApiKey) {
      setVisionHintKind('no_key');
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
      const dataUrl = await compressImageToDataUrl(file, 512, 0.75);
      const res = await analyzeWaterPhoto(
        dataUrl,
        visionSettings,
        activeCup ? { name: activeCup.name, capacityMl: activeCup.capacityMl } : undefined
      );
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
      <div className="w-full max-w-lg rounded-t-3xl sm:rounded-3xl p-4 space-y-4 t-modal-glass max-h-[90dvh] overflow-y-auto">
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

        {/* 常用水杯库（正常点选无删除键防误触；管理模式下独立删除，默认 3 个、最多 6 个） */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[11px] gap-2">
            <span className="font-bold opacity-70 flex items-center gap-1 tabular-nums">
              <CupSoda className="w-3.5 h-3.5" style={{ color: 'var(--t-water)' }} />
              常用水杯 {cups.length}/{MAX_WATER_CUPS}
            </span>
            <div className="flex items-center gap-1.5">
              {cups.length > 1 && (
                <button
                  type="button"
                  onClick={() => {
                    setAddingCup(false);
                    setManagingCups((v) => !v);
                  }}
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold active:scale-95 transition ${
                    managingCups ? 't-btn-accent' : 't-card-muted'
                  }`}
                >
                  {managingCups ? '完成' : '管理'}
                </button>
              )}
              {canAddMoreCups && !managingCups && (
                <button
                  type="button"
                  onClick={() => setAddingCup((v) => !v)}
                  className="px-2 py-0.5 rounded-full t-card-muted text-[10px] font-bold inline-flex items-center gap-0.5 active:scale-95 transition"
                >
                  <Plus className="w-3 h-3" /> {addingCup ? '取消' : '添加水杯'}
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {cups.map((cup) => {
              const selected = cup.id === activeCup?.id;
              return (
                <div key={cup.id} className="relative">
                  <button
                    type="button"
                    onClick={() => handleSelectCup(cup)}
                    className={`w-full px-2.5 py-2 rounded-xl text-center transition active:scale-[0.98] ${
                      selected && !managingCups ? 't-btn-accent' : 't-card-muted'
                    }`}
                  >
                    <div className="text-[11px] font-bold truncate">{cup.name}</div>
                    <div className="text-[10px] opacity-75 tabular-nums mt-0.5">
                      {cup.capacityMl} ml
                    </div>
                  </button>
                  {managingCups && cups.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDeleteCup(cup.id);
                      }}
                      aria-label={`删除${cup.name}`}
                      className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full flex items-center justify-center text-white shadow active:scale-90 transition"
                      style={{ backgroundColor: 'var(--t-danger)' }}
                    >
                      <Trash2 className="w-2.5 h-2.5" />
                    </button>
                  )}
                </div>
              );
            })}
          </div>

          {addingCup && canAddMoreCups && (
            <div className="t-card-muted rounded-2xl p-2.5 flex items-center gap-1.5">
              <input
                value={newCupName}
                onChange={(e) => setNewCupName(e.target.value)}
                placeholder="水杯名称"
                className="flex-1 min-w-0 t-input rounded-xl px-2.5 py-1.5 text-xs"
              />
              <input
                value={newCupMl}
                onChange={(e) => setNewCupMl(e.target.value.replace(/\D/g, '').slice(0, 4))}
                inputMode="numeric"
                placeholder="ml"
                className="w-20 t-input rounded-xl px-2.5 py-1.5 text-xs font-mono tabular-nums"
              />
              <button
                type="button"
                onClick={handleAddCup}
                className="px-3 py-1.5 rounded-xl t-btn-accent text-xs font-bold shrink-0 active:scale-95 transition"
              >
                保存
              </button>
            </div>
          )}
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
                <Settings className="w-3.5 h-3.5" /> 尚未配置多模态 AI 模型
              </span>
              <span className="font-bold t-pill-soft px-2.5 py-0.5 rounded-full text-[11px] shrink-0">
                前往添加
              </span>
            </button>
          )}

          {visionHintKind === 'no_vision' && (
            <div className="t-card-muted rounded-2xl p-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <AlertTriangle
                  className="w-4 h-4 shrink-0"
                  style={{ color: 'var(--t-danger)' }}
                />
                <div className="text-xs font-bold leading-snug">
                  当前模型「{activeModel?.name}」不支持多模态，请重新配置
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSettings();
                }}
                className="px-2.5 py-1 rounded-xl t-btn-accent text-[11px] font-bold shrink-0 active:scale-[0.98] transition"
              >
                重新配置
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
                {lastAutoResult.fillRatio !== undefined
                  ? ` (${Math.round(lastAutoResult.fillRatio * 100)}%)`
                  : ''}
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
