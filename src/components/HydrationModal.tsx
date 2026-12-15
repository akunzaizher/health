import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  ChevronDown,
  Clock,
  CupSoda,
  Droplets,
  Image as ImageIcon,
  Loader2,
  Plus,
  Settings,
  Trash2,
  Undo2,
} from 'lucide-react';
import type {
  CountryCode,
  VisionApiSettings,
  WaterCupPreset,
  WaterLogEntry,
  WaterPhotoResult,
} from '../types/health';
import { getCountryClockInfo } from '../data/countries';
import { GestureSheet } from './GestureSheet';
import {
  MAX_WATER_CUPS,
  normalizeFavoriteWaterCups,
  PRESET_WATER_CUPS,
} from '../services/storage';
import {
  analyzeWaterPhoto,
  compressImageToDataUrl,
  getActiveVisionModel,
} from '../services/visionService';
import type { AddWaterEntryInput } from '../utils/hydration';
import { ElasticScrollView } from './ElasticScrollView';
import { MetricInputModal, type MetricFieldConfig } from './MetricInputModal';
import { TimePickerModal } from './TimePickerModal';

interface HydrationModalProps {
  isOpen: boolean;
  countryCode: CountryCode;
  currentTimeStr: string;
  waterMl: number;
  waterLogs?: WaterLogEntry[];
  targetMl: number;
  customCupMl: number;
  waterCups?: WaterCupPreset[];
  activeWaterCupId?: string;
  visionSettings: VisionApiSettings;
  onClose: () => void;
  onAddWaterEntry: (entry: AddWaterEntryInput) => void;
  onDeleteWaterEntry: (entryId: string) => void;
  onUpdateWaterEntryTime: (entryId: string, time: string) => void;
  onResetWater: () => void;
  onUpdateCustomCupMl: (cupMl: number) => void;
  onUpdateWaterCups?: (cups: WaterCupPreset[], nextActiveId?: string) => void;
  onOpenSettings: () => void;
}

const LiquidWaveRing: React.FC<{ pct: number }> = ({ pct }) => {
  const clipId = useId();
  const safePct = Math.max(0, Math.min(100, pct));
  const radius = 40;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - safePct / 100);
  const waveY = safePct <= 0 ? 84 : Math.round(78 - (safePct / 100) * 66);

  return (
    <div className="relative w-[76px] h-[76px] shrink-0 select-none">
      <svg viewBox="0 0 92 92" className="w-full h-full">
        <defs>
          <clipPath id={clipId}>
            <circle cx="46" cy="46" r="35" />
          </clipPath>
        </defs>

        <circle
          cx="46"
          cy="46"
          r={radius}
          fill="none"
          stroke="var(--t-border)"
          strokeWidth="4.5"
        />
        <circle
          cx="46"
          cy="46"
          r={radius}
          fill="none"
          stroke="var(--t-water)"
          strokeWidth="4.5"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          transform="rotate(-90 46 46)"
          style={{ transition: 'stroke-dashoffset 0.35s cubic-bezier(0.22, 1, 0.36, 1)' }}
        />

        <circle cx="46" cy="46" r="35" fill="var(--t-water-soft)" opacity="0.65" />

        <g clipPath={`url(#${clipId})`}>
          <g
            style={{
              transform: `translate3d(0, ${waveY}px, 0)`,
              transition: 'transform 0.45s cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            <path
              className="water-wave-back"
              d="M0 4 Q20 -2 40 4 T80 4 T120 4 T160 4 T200 4 L200 90 L0 90 Z"
              fill="var(--t-water)"
              opacity="0.28"
            />
            <path
              className="water-wave-front"
              d="M0 3 Q20 9 40 3 T80 3 T120 3 T160 3 T200 3 L200 90 L0 90 Z"
              fill="var(--t-water)"
              opacity="0.58"
            />
          </g>
        </g>
      </svg>

      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <span
          className="px-1.5 py-0.5 rounded-full text-[11px] font-black tabular-nums"
          style={{
            backgroundColor: 'color-mix(in srgb, var(--t-card-bg) 82%, transparent)',
            color: 'var(--t-text-primary)',
            boxShadow: '0 1px 4px rgba(0, 0, 0, 0.08)',
          }}
        >
          {safePct}%
        </span>
      </div>
    </div>
  );
};

function getVesselUnit(cupName?: string): string {
  if (!cupName) return '杯';
  if (cupName.includes('瓶')) return '瓶';
  if (cupName.includes('壶')) return '壶';
  if (cupName.includes('桶')) return '桶';
  return '杯';
}

function formatWaterEntryLabel(entry: WaterLogEntry): string {
  const base = entry.cupName?.trim();
  const unit = getVesselUnit(base);
  if (entry.source === 'half_cup') {
    return base ? `${base} · 半${unit}` : `半${unit}`;
  }
  if (entry.source === 'photo') {
    return base ? `拍照识水 · ${base}` : '拍照识水';
  }
  if (entry.source === 'custom') {
    return base && base !== '自定义' && base !== '手动录入' ? base : '手动录入';
  }
  return base || '饮水';
}

type TimePickerTarget =
  | { kind: 'new' }
  | { kind: 'entry'; entryId: string; initialTime: string }
  | null;

export const HydrationModal: React.FC<HydrationModalProps> = ({
  isOpen,
  countryCode,
  currentTimeStr,
  waterMl,
  waterLogs,
  targetMl,
  customCupMl,
  waterCups,
  activeWaterCupId,
  visionSettings,
  onClose,
  onAddWaterEntry,
  onDeleteWaterEntry,
  onUpdateWaterEntryTime,
  onResetWater,
  onUpdateCustomCupMl,
  onUpdateWaterCups,
  onOpenSettings,
}) => {
  const camRef = useRef<HTMLInputElement | null>(null);
  const albumRef = useRef<HTMLInputElement | null>(null);

  const cups = useMemo(() => normalizeFavoriteWaterCups(waterCups), [waterCups]);
  const activeCup =
    cups.find((c) => c.id === activeWaterCupId) ??
    cups.find((c) => c.capacityMl === customCupMl) ??
    cups[0];

  const [logTime, setLogTime] = useState<string>(
    () => getCountryClockInfo(countryCode, new Date()).timeStr || currentTimeStr
  );
  const [isCustomTime, setIsCustomTime] = useState(false);
  const [timePickerTarget, setTimePickerTarget] = useState<TimePickerTarget>(null);
  const [frozenNewTime, setFrozenNewTime] = useState<string>(logTime);

  const [manualKeypadOpen, setManualKeypadOpen] = useState(false);
  const [pickingCups, setPickingCups] = useState(false);
  const [draftCupIds, setDraftCupIds] = useState<string[]>(() => cups.map((c) => c.id));
  const [confirmReset, setConfirmReset] = useState(false);

  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [visionHintKind, setVisionHintKind] = useState<'none' | 'no_key' | 'no_vision'>('none');
  const [lastAutoResult, setLastAutoResult] = useState<{
    result: WaterPhotoResult;
    entryId: string;
    time: string;
  } | null>(null);

  const activeModel = getActiveVisionModel(visionSettings);
  const hasApiKey = Boolean(activeModel?.apiKey.trim());

  // 打开时重置临时态并同步当前国家实时时间
  useEffect(() => {
    if (isOpen) {
      setVisionHintKind('none');
      setScanError(null);
      setPickingCups(false);
      setConfirmReset(false);
      setDraftCupIds(cups.map((c) => c.id));
      setIsCustomTime(false);
      setTimePickerTarget(null);
      setLastAutoResult(null);
      setLogTime(getCountryClockInfo(countryCode, new Date()).timeStr || currentTimeStr);
    }
  }, [isOpen, countryCode, currentTimeStr]);

  // 未手动改动时间且时间滚轮未打开时，随所选国家时钟自动更新
  useEffect(() => {
    if (!isOpen || isCustomTime || timePickerTarget !== null) return;
    let timerId: number | null = null;
    const syncNow = () => {
      setLogTime(getCountryClockInfo(countryCode, new Date()).timeStr);
    };
    const schedule = () => {
      if (timerId !== null) window.clearTimeout(timerId);
      const delay = 1000 - (Date.now() % 1000) + 15;
      timerId = window.setTimeout(() => {
        syncNow();
        schedule();
      }, delay);
    };
    syncNow();
    schedule();
    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [isOpen, isCustomTime, timePickerTarget, countryCode]);

  const orderedLogs = useMemo(() => {
    const list = waterLogs ?? [];
    return [...list].reverse();
  }, [waterLogs]);

  if (!isOpen) return null;

  const pct = Math.min(100, Math.round((waterMl / Math.max(1, targetMl)) * 100));
  const isGoalReached = waterMl >= targetMl && targetMl > 0;
  const fullCupMl = activeCup?.capacityMl ?? customCupMl;
  const halfCupMl = Math.max(10, Math.round(fullCupMl / 2));
  const vesselUnit = getVesselUnit(activeCup?.name);
  const latestLogTime = orderedLogs[0]?.time;

  const resolveRecordTime = () =>
    isCustomTime ? logTime : getCountryClockInfo(countryCode, new Date()).timeStr || logTime;

  const handleOpenNewTimePicker = () => {
    const snap = resolveRecordTime();
    setLogTime(snap);
    setFrozenNewTime(snap);
    setTimePickerTarget({ kind: 'new' });
  };

  const handleSelectCup = (cup: WaterCupPreset) => {
    if (pickingCups) return;
    onUpdateCustomCupMl(cup.capacityMl);
    onUpdateWaterCups?.(cups, cup.id);
  };

  const handleOpenCupPicker = () => {
    setConfirmReset(false);
    setDraftCupIds(cups.map((c) => c.id));
    setPickingCups(true);
  };

  const handleToggleDraftCup = (id: string) => {
    setDraftCupIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((item) => item !== id);
      }
      if (prev.length >= MAX_WATER_CUPS) return prev;
      return [...prev, id];
    });
  };

  const handleConfirmCupPicker = () => {
    if (draftCupIds.length !== MAX_WATER_CUPS) return;
    const pickedSet = new Set(draftCupIds);
    const nextCups = PRESET_WATER_CUPS.filter((c) => pickedSet.has(c.id)).map((c) => ({ ...c }));
    const nextActive = nextCups.find((c) => c.id === activeCup.id) ?? nextCups[0];
    onUpdateWaterCups?.(nextCups, nextActive.id);
    onUpdateCustomCupMl(nextActive.capacityMl);
    setPickingCups(false);
  };

  const handleRecordPortion = (kind: 'cup' | 'half_cup') => {
    const ml = kind === 'cup' ? fullCupMl : halfCupMl;
    const time = resolveRecordTime();
    setConfirmReset(false);
    onAddWaterEntry({
      ml,
      time,
      cupName: activeCup?.name,
      source: kind,
    });
  };

  const triggerWaterPick = (ref: React.RefObject<HTMLInputElement | null>) => {
    setScanError(null);
    setConfirmReset(false);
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
        activeCup ? { name: activeCup.name, capacityMl: activeCup.capacityMl } : undefined,
        countryCode
      );
      const entryId = `water-photo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const time = resolveRecordTime();
      onAddWaterEntry({
        id: entryId,
        ml: res.estimatedMl,
        time,
        cupName: res.containerName || activeCup?.name,
        source: 'photo',
      });
      setLastAutoResult({ result: res, entryId, time });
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

  const keypadConfig: MetricFieldConfig | null = manualKeypadOpen
    ? {
        key: 'hydration-manual',
        label: '手动录入饮水量',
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
    <>
      {/* 固定高度容器：记录增减时弹窗外框与上方操作区绝对静止，不发生任何位移 */}
      <GestureSheet
        isOpen={isOpen}
        onClose={onClose}
        pullToDismiss="drawer"
        closeOnBackdrop
        backLayerKey="hydration-modal"
        sheetClassName="w-full max-w-lg h-[74dvh] sm:h-[600px] max-h-[78dvh] rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden t-modal-glass"
      >
        {/* 顶部栏（固定高度） */}
        <div
          data-sheet-drag-zone="true"
          className="px-4 pt-1 pb-2.5 flex items-center justify-between gap-2 shrink-0"
          style={{ borderBottom: '1px solid var(--t-border)' }}
        >
          <h3 className="text-sm font-extrabold flex items-center gap-1.5 shrink-0">
            <Droplets className="w-4 h-4" style={{ color: 'var(--t-water)' }} />
            记录饮水
          </h3>

          <button
            type="button"
            onClick={handleOpenNewTimePicker}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold tabular-nums active:scale-95 transition ${
              isCustomTime ? 't-pill-soft' : 't-card-muted'
            }`}
            aria-label="选择饮水时间"
          >
            <Clock className="w-3.5 h-3.5 opacity-65 shrink-0" />
            <span>{logTime}</span>
            <ChevronDown className="w-3 h-3 opacity-50 shrink-0" />
          </button>
        </div>

        {/* 上半区锁定操作台：水波进度环 + 常用水杯 + 快捷记水按钮 */}
        <div className="px-4 pt-3 pb-3 space-y-3 shrink-0">
          {/* 动态水波进度环卡片（固定单行状态槽，不因次数或达标状态变化增高） */}
          <div
            className="rounded-2xl p-3 flex items-center gap-3.5"
            style={{
              backgroundColor: 'color-mix(in srgb, var(--t-water-soft) 55%, var(--t-card-muted))',
              border: '1px solid var(--t-border)',
            }}
          >
            <LiquidWaveRing pct={pct} />

            <div className="flex-1 min-w-0 space-y-1.5 tabular-nums">
              <div className="flex items-baseline gap-1">
                <span
                  className="text-3xl font-black leading-none"
                  style={{ color: 'var(--t-water)' }}
                >
                  {waterMl}
                </span>
                <span className="text-xs font-semibold opacity-60">/ {targetMl} ml</span>
              </div>

              <div className="h-5 flex items-center gap-1.5 text-[11px] overflow-hidden">
                {isGoalReached && (
                  <span
                    className="px-2 py-0.5 rounded-full font-bold shrink-0 leading-none"
                    style={{
                      backgroundColor: 'var(--t-water-soft)',
                      color: 'var(--t-water-soft-text)',
                    }}
                  >
                    已达标
                  </span>
                )}
                <span className="px-2 py-0.5 rounded-full t-card-muted font-semibold opacity-80 truncate leading-none">
                  已饮 {orderedLogs.length} 次{latestLogTime ? ` · 最近 ${latestLogTime}` : ''}
                </span>
              </div>
            </div>
          </div>

          {/* 常用水杯（9 款标准预设任选 3 款，不可自定义名称与容量） */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-[11px] gap-2 h-5">
              <span className="font-bold opacity-75 flex items-center gap-1 tabular-nums">
                <CupSoda className="w-3.5 h-3.5" style={{ color: 'var(--t-water)' }} />
                {pickingCups
                  ? `选择常用水杯 ${draftCupIds.length}/${MAX_WATER_CUPS}`
                  : '常用水杯'}
              </span>
              <div className="flex items-center gap-1.5">
                {pickingCups ? (
                  <>
                    <button
                      type="button"
                      onClick={() => setPickingCups(false)}
                      className="px-2.5 py-0.5 rounded-full t-card-muted text-[10px] font-bold active:scale-95 transition"
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmCupPicker}
                      disabled={draftCupIds.length !== MAX_WATER_CUPS}
                      className="px-2.5 py-0.5 rounded-full t-btn-accent text-[10px] font-bold active:scale-95 transition disabled:opacity-40"
                    >
                      确定
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={handleOpenCupPicker}
                    className="px-2.5 py-0.5 rounded-full t-card-muted text-[10px] font-bold active:scale-95 transition"
                  >
                    更换
                  </button>
                )}
              </div>
            </div>

            {pickingCups ? (
              <div className="grid grid-cols-3 gap-1.5">
                {PRESET_WATER_CUPS.map((cup) => {
                  const checked = draftCupIds.includes(cup.id);
                  const disabled = !checked && draftCupIds.length >= MAX_WATER_CUPS;
                  return (
                    <button
                      key={cup.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => handleToggleDraftCup(cup.id)}
                      className={`w-full px-2.5 py-2.5 rounded-xl text-center transition active:scale-[0.98] ${
                        checked
                          ? 't-btn-accent'
                          : disabled
                            ? 't-card-muted opacity-40'
                            : 't-card-muted'
                      }`}
                    >
                      <div className="text-[11px] font-bold truncate">{cup.name}</div>
                      <div className="text-[10px] opacity-80 tabular-nums mt-0.5">
                        {cup.capacityMl} ml
                      </div>
                    </button>
                  );
                })}
              </div>
            ) : (
              <div className="grid grid-cols-3 gap-1.5">
                {cups.map((cup) => {
                  const selected = cup.id === activeCup?.id;
                  return (
                    <button
                      key={cup.id}
                      type="button"
                      onClick={() => handleSelectCup(cup)}
                      className={`w-full px-2.5 py-2 rounded-xl text-center transition active:scale-[0.98] ${
                        selected ? 't-btn-accent' : 't-card-muted'
                      }`}
                    >
                      <div className="text-[11px] font-bold truncate">{cup.name}</div>
                      <div className="text-[10px] opacity-80 tabular-nums mt-0.5">
                        {cup.capacityMl} ml
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* 锁定主操作按钮区（更换水杯时收起防误触） */}
          {!pickingCups && (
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

              <div className="grid grid-cols-2 gap-2 tabular-nums">
                <button
                  type="button"
                  onClick={() => handleRecordPortion('cup')}
                  className="py-2.5 px-3 rounded-2xl font-bold flex flex-col items-center justify-center gap-0.5 active:scale-[0.97] transition shadow-sm"
                  style={{
                    backgroundColor: 'var(--t-water)',
                    backgroundImage:
                      'linear-gradient(180deg, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0.03) 50%, rgba(0,0,0,0.08) 100%)',
                    color: 'var(--t-water-fg)',
                  }}
                >
                  <span className="text-sm font-extrabold">整{vesselUnit}</span>
                  <span className="text-[11px] opacity-90 font-semibold">
                    {fullCupMl} ml · {activeCup?.name}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => handleRecordPortion('half_cup')}
                  className="py-2.5 px-3 rounded-2xl font-bold flex flex-col items-center justify-center gap-0.5 active:scale-[0.97] transition"
                  style={{
                    backgroundColor: 'var(--t-water-soft)',
                    color: 'var(--t-water-soft-text)',
                    border: '1px solid var(--t-border)',
                  }}
                >
                  <span className="text-sm font-extrabold">半{vesselUnit}</span>
                  <span className="text-[11px] opacity-80 font-semibold">{halfCupMl} ml</span>
                </button>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                <button
                  type="button"
                  onClick={() => triggerWaterPick(camRef)}
                  disabled={isScanning}
                  className="py-2 rounded-xl t-card-muted text-xs font-bold flex items-center justify-center gap-1 active:scale-95 transition disabled:opacity-60"
                >
                  {isScanning ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Camera className="w-3.5 h-3.5" style={{ color: 'var(--t-water)' }} />
                  )}
                  <span>拍照识水</span>
                </button>

                <button
                  type="button"
                  onClick={() => triggerWaterPick(albumRef)}
                  disabled={isScanning}
                  className="py-2 rounded-xl t-card-muted text-xs font-bold flex items-center justify-center gap-1 active:scale-95 transition disabled:opacity-60"
                >
                  <ImageIcon className="w-3.5 h-3.5 opacity-75" />
                  <span>相册识水</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setConfirmReset(false);
                    setManualKeypadOpen(true);
                  }}
                  className="py-2 rounded-xl t-card-muted text-xs font-bold flex items-center justify-center gap-1 active:scale-95 transition"
                >
                  <Plus className="w-3.5 h-3.5 opacity-75" />
                  <span>手动录入</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* 下半区独立滚动明细区：占满剩余固定高度，0~N 条记录完全不撑高弹窗 */}
        {!pickingCups && (
          <div
            className="flex-1 min-h-0 flex flex-col"
            style={{ borderTop: '1px solid var(--t-border)' }}
          >
            <div className="px-4 pt-2.5 pb-2 flex items-center justify-between gap-2 shrink-0 h-9">
              <span className="text-[11px] font-bold opacity-75 tabular-nums">
                今日饮水记录{orderedLogs.length > 0 ? ` (${orderedLogs.length}次)` : ''}
              </span>

              {(orderedLogs.length > 0 || waterMl > 0) && (
                <div className="flex items-center gap-1.5">
                  {confirmReset ? (
                    <>
                      <button
                        type="button"
                        onClick={() => setConfirmReset(false)}
                        className="px-2 py-0.5 rounded-full t-card-muted text-[10px] font-bold active:scale-95 transition"
                      >
                        取消
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onResetWater();
                          setLastAutoResult(null);
                          setConfirmReset(false);
                        }}
                        className="px-2.5 py-0.5 rounded-full text-[10px] font-bold active:scale-95 transition"
                        style={{
                          backgroundColor: 'var(--t-danger)',
                          color: 'var(--t-danger-fg)',
                        }}
                      >
                        确认清空
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmReset(true)}
                      className="px-2 py-0.5 rounded-full t-card-muted text-[10px] font-bold opacity-75 active:scale-95 transition"
                    >
                      清空
                    </button>
                  )}
                </div>
              )}
            </div>

            <ElasticScrollView
              as="div"
              className="flex-1 min-h-0"
              innerClassName="px-4 pb-4 space-y-1.5"
            >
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
                <div className="text-[11px] px-1" style={{ color: 'var(--t-danger)' }}>
                  {scanError}
                </div>
              )}

              {lastAutoResult && (
                <div className="t-pill-soft rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-[11px]">
                  <span className="flex items-center gap-1 min-w-0 truncate tabular-nums">
                    <Droplets className="w-3.5 h-3.5 shrink-0" />
                    {lastAutoResult.time} · +{lastAutoResult.result.estimatedMl}ml ·{' '}
                    {lastAutoResult.result.containerName}
                    {lastAutoResult.result.fillRatio !== undefined
                      ? ` (${Math.round(lastAutoResult.result.fillRatio * 100)}%)`
                      : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteWaterEntry(lastAutoResult.entryId);
                      setLastAutoResult(null);
                    }}
                    className="inline-flex items-center gap-0.5 font-bold shrink-0"
                  >
                    <Undo2 className="w-3 h-3" /> 撤销
                  </button>
                </div>
              )}

              {orderedLogs.length > 0 ? (
                orderedLogs.map((entry) => (
                  <div
                    key={entry.id}
                    className="t-card-muted rounded-xl px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <button
                        type="button"
                        onClick={() =>
                          setTimePickerTarget({
                            kind: 'entry',
                            entryId: entry.id,
                            initialTime: entry.time,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg t-card text-[11px] font-bold tabular-nums shrink-0 active:scale-95 transition"
                        aria-label="修改饮水时间"
                      >
                        <Clock className="w-3 h-3 opacity-60" />
                        {entry.time}
                      </button>
                      <span className="truncate font-semibold opacity-85">
                        {formatWaterEntryLabel(entry)}
                      </span>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className="font-extrabold tabular-nums"
                        style={{ color: 'var(--t-water)' }}
                      >
                        +{entry.ml} ml
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          onDeleteWaterEntry(entry.id);
                          if (lastAutoResult?.entryId === entry.id) {
                            setLastAutoResult(null);
                          }
                        }}
                        className="p-1 opacity-45 hover:opacity-100 active:scale-90 transition"
                        style={{ color: 'var(--t-danger)' }}
                        aria-label="删除饮水记录"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))
              ) : (
                <div className="py-10 flex flex-col items-center justify-center gap-1.5 opacity-40 select-none">
                  <Droplets className="w-5 h-5" style={{ color: 'var(--t-water)' }} />
                  <span className="text-xs font-semibold">暂无饮水记录</span>
                </div>
              )}
            </ElasticScrollView>
          </div>
        )}
      </GestureSheet>

      <MetricInputModal
        config={keypadConfig}
        onConfirm={(val) => {
          if (val !== undefined && val > 0) {
            setConfirmReset(false);
            onAddWaterEntry({
              ml: val,
              time: resolveRecordTime(),
              cupName: '手动录入',
              source: 'custom',
            });
          }
        }}
        onClose={() => setManualKeypadOpen(false)}
      />

      <TimePickerModal
        isOpen={timePickerTarget !== null}
        initialTime={
          timePickerTarget?.kind === 'entry' ? timePickerTarget.initialTime : frozenNewTime
        }
        title={timePickerTarget?.kind === 'entry' ? '修改饮水时间' : '选择饮水时间'}
        onConfirm={(nextTime) => {
          if (timePickerTarget?.kind === 'entry') {
            onUpdateWaterEntryTime(timePickerTarget.entryId, nextTime);
          } else {
            setLogTime(nextTime);
            setIsCustomTime(true);
          }
          setTimePickerTarget(null);
        }}
        onCancel={() => setTimePickerTarget(null)}
      />
    </>
  );
};
