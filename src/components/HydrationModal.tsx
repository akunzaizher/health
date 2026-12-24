import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Clock,
  Droplets,
  Image as ImageIcon,
  Loader2,
  Search,
  Settings,
  Trash2,
} from 'lucide-react';
import type {
  CountryCode,
  DailyBodyMetric,
  DailyTargets,
  ExerciseLogEntry,
  FoodItem,
  FoodLogEntry,
  UserProfile,
  VisionApiSettings,
  WaterLogEntry,
  WaterLogSource,
  WaterTemperature,
} from '../types/health';
import { getCountryClockInfo } from '../data/countries';
import { isFoodItemSnack, resolveFoodBrand } from '../data/foodDatabase';
import { GestureSheet } from './GestureSheet';
import { findWaterVesselByMl, PRESET_WATER_CUPS } from '../services/storage';
import {
  analyzeWaterPhoto,
  compressImageToDataUrl,
  getActiveVisionModel,
} from '../services/visionService';
import { ensureCatalogManifest } from '../services/foodCatalogLoader';
import {
  getWaterTemperatureLabel,
  WATER_TEMPERATURE_OPTIONS,
  type AddWaterEntryInput,
} from '../utils/hydration';
import {
  classifyBeverageCategory,
  formatShortDrinkName,
  getBeverageTwoCharTag,
  getDefaultPlainWaterItem,
} from '../utils/hydrationDrinks';
import {
  buildBeverageDayContext,
  evaluateBeverageHealthForUser,
  type BeverageHealthTone,
} from '../utils/beverageHealth';
import { resolveNutritionFacts } from '../utils/nutritionLabel';
import { msUntilNextMinute, snapWaterMl } from '../utils/rhythmControlsMath';
import { useModalBackLayer } from '../utils/modalBackStack';
import { useSwipeRightBack } from '../utils/useSwipeRightBack';
import { afterNextVsync } from '../services/vsyncScheduler';
import { triggerKeyHaptic } from '../services/hapticFeedback';
import { DrinkLibraryView } from './DrinkLibraryView';
import { ElasticScrollView } from './ElasticScrollView';
import { FluidSurface } from './FluidSurface';
import { NutritionFactsTable } from './NutritionFactsTable';
import { SegmentedControl } from './SegmentedControl';
import { SwipeBackStack } from './SwipeBackSubpage';
import { TimePickerModal } from './TimePickerModal';
import {
  RhythmUndoBar,
  WaterRulerScrubber,
  type RhythmUndoItem,
} from './RhythmInlineControls';

interface HydrationModalProps {
  isOpen: boolean;
  countryCode: CountryCode;
  currentTimeStr: string;
  waterMl: number;
  waterLogs?: WaterLogEntry[];
  targetMl: number;
  customCupMl: number;
  customFoods: FoodItem[];
  favoriteFoodIds: string[];
  favoriteBrands: string[];
  profile: UserProfile;
  targets: DailyTargets;
  dayFoods: FoodLogEntry[];
  dayExercises: ExerciseLogEntry[];
  dayMetric: DailyBodyMetric;
  visionSettings: VisionApiSettings;
  onClose: () => void;
  onAddWaterEntry: (entry: AddWaterEntryInput) => void;
  onDeleteWaterEntry: (entryId: string) => void;
  onUpdateWaterEntryTime: (entryId: string, time: string) => void;
  onResetWater: () => void;
  onUpdateCustomCupMl: (cupMl: number) => void;
  onSaveCustomFood: (item: FoodItem) => void;
  onToggleFavoriteFood: (foodId: string) => void;
  onToggleFavoriteBrand: (brand: string) => void;
  onOpenSettings: () => void;
}

type HydrationSubpage = 'none' | 'drinks' | 'history';

type TimePickerTarget =
  | { kind: 'new' }
  | { kind: 'entry'; entryId: string; initialTime: string }
  | null;

function formatWaterEntryLabel(entry: WaterLogEntry): string {
  if (entry.drinkName?.trim()) return entry.drinkName.trim();
  const base = entry.cupName?.trim();
  if (entry.source === 'photo') {
    return base ? `拍照识水 · ${base}` : '拍照识水';
  }
  return base || '白开水';
}

function getSelectedHealthBadgeStyle(tone: BeverageHealthTone): React.CSSProperties {
  if (tone === 'healthy') {
    return { backgroundColor: 'var(--t-protein-soft)', color: 'var(--t-protein)' };
  }
  if (tone === 'good') {
    return { backgroundColor: 'var(--t-water-soft)', color: 'var(--t-water-soft-text)' };
  }
  if (tone === 'moderate') {
    return { backgroundColor: 'var(--t-fat-soft)', color: 'var(--t-fat)' };
  }
  return { backgroundColor: 'var(--t-danger-soft)', color: 'var(--t-danger)' };
}

export const HydrationModal: React.FC<HydrationModalProps> = ({
  isOpen,
  countryCode,
  currentTimeStr,
  waterMl,
  waterLogs,
  targetMl,
  customCupMl,
  customFoods,
  favoriteFoodIds,
  favoriteBrands,
  profile,
  targets,
  dayFoods,
  dayExercises,
  dayMetric,
  visionSettings,
  onClose,
  onAddWaterEntry,
  onDeleteWaterEntry,
  onUpdateWaterEntryTime,
  onResetWater,
  onUpdateCustomCupMl,
  onSaveCustomFood,
  onToggleFavoriteFood,
  onToggleFavoriteBrand,
  onOpenSettings,
}) => {
  const camRef = useRef<HTMLInputElement | null>(null);
  const albumRef = useRef<HTMLInputElement | null>(null);
  const wasOpenRef = useRef(false);
  const undoTimerRef = useRef<number | null>(null);
  const ctaLabelRef = useRef<HTMLSpanElement | null>(null);
  const drinkMetaRef = useRef<HTMLSpanElement | null>(null);

  const defaultWaterItem = useMemo(() => getDefaultPlainWaterItem(), []);

  const [activeSubpage, setActiveSubpage] = useState<HydrationSubpage>('none');
  const [logTime, setLogTime] = useState<string>(
    () => getCountryClockInfo(countryCode, new Date()).timeStr || currentTimeStr
  );
  const [isCustomTime, setIsCustomTime] = useState(false);
  const [timePickerTarget, setTimePickerTarget] = useState<TimePickerTarget>(null);
  const [frozenNewTime, setFrozenNewTime] = useState<string>(logTime);

  const [draftMl, setDraftMl] = useState<number>(() =>
    snapWaterMl(customCupMl, 10, 2000, 10)
  );
  const [draftSource, setDraftSource] = useState<WaterLogSource>('cup');
  const [selectedDrink, setSelectedDrink] = useState<FoodItem>(defaultWaterItem);
  const [selectedTemp, setSelectedTemp] = useState<WaterTemperature>('room');
  const [showSelectedNutrition, setShowSelectedNutrition] = useState(false);

  const [confirmReset, setConfirmReset] = useState(false);
  const [scanMenuOpen, setScanMenuOpen] = useState(false);

  const [drinkImeOpen, setDrinkImeOpen] = useState(false);
  const [drinkOuterSwipeLocked, setDrinkOuterSwipeLocked] = useState(false);

  const [isScanning, setIsScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [visionHintKind, setVisionHintKind] = useState<'none' | 'no_key' | 'no_vision'>('none');
  const [undoItem, setUndoItem] = useState<RhythmUndoItem | null>(null);
  const [bump, setBump] = useState<{ ml: number; nonce: number } | null>(null);

  const activeModel = getActiveVisionModel(visionSettings);
  const hasApiKey = Boolean(activeModel?.apiKey.trim());

  const clearUndo = useCallback(() => {
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current);
      undoTimerRef.current = null;
    }
    setUndoItem(null);
  }, []);

  const pushUndo = useCallback(
    (entryId: string, message: string) => {
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current);
      }
      setUndoItem({
        key: `${entryId}-${Date.now()}`,
        message,
        onUndo: () => {
          triggerKeyHaptic('delete');
          onDeleteWaterEntry(entryId);
          clearUndo();
        },
      });
      undoTimerRef.current = window.setTimeout(() => {
        undoTimerRef.current = null;
        setUndoItem(null);
      }, 3500);
    },
    [onDeleteWaterEntry, clearUndo]
  );

  useEffect(() => {
    return () => {
      if (undoTimerRef.current !== null) {
        window.clearTimeout(undoTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      const initialMl = snapWaterMl(customCupMl, 10, 2000, 10);
      setActiveSubpage('none');
      setVisionHintKind('none');
      setScanError(null);
      setConfirmReset(false);
      setScanMenuOpen(false);
      setDraftMl(initialMl);
      setDraftSource(findWaterVesselByMl(initialMl) ? 'cup' : 'custom');
      setSelectedDrink(defaultWaterItem);
      setSelectedTemp('room');
      setShowSelectedNutrition(false);
      setDrinkImeOpen(false);
      setDrinkOuterSwipeLocked(false);
      setIsCustomTime(false);
      setTimePickerTarget(null);
      setBump(null);
      clearUndo();
      setLogTime(getCountryClockInfo(countryCode, new Date()).timeStr || currentTimeStr);
      void ensureCatalogManifest();
    }
    wasOpenRef.current = isOpen;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, countryCode]);

  useEffect(() => {
    if (!isOpen || isCustomTime || timePickerTarget !== null) return;
    let timerId: number | null = null;
    const syncNow = () => {
      setLogTime(getCountryClockInfo(countryCode, new Date()).timeStr);
    };
    const schedule = () => {
      if (timerId !== null) window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        syncNow();
        schedule();
      }, msUntilNextMinute());
    };
    syncNow();
    schedule();
    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [isOpen, isCustomTime, timePickerTarget, countryCode]);

  const closeSubpage = useCallback(() => {
    setDrinkImeOpen(false);
    setDrinkOuterSwipeLocked(false);
    setConfirmReset(false);
    setActiveSubpage('none');
  }, []);

  useModalBackLayer(isOpen && activeSubpage !== 'none', closeSubpage, 'hydration-subpage');

  const beverageDayCtx = useMemo(
    () =>
      buildBeverageDayContext({
        profile,
        targets,
        dayFoods,
        waterLogs,
        dayExercises,
        dayMetric,
        currentTimeStr: isCustomTime ? logTime : currentTimeStr,
      }),
    [profile, targets, dayFoods, waterLogs, dayExercises, dayMetric, isCustomTime, logTime, currentTimeStr]
  );

  const selectedAssessment = useMemo(
    () => evaluateBeverageHealthForUser(selectedDrink, beverageDayCtx),
    [selectedDrink, beverageDayCtx]
  );
  const selectedTag = useMemo(() => getBeverageTwoCharTag(selectedDrink), [selectedDrink]);

  const orderedLogs = useMemo(() => {
    const list = waterLogs ?? [];
    return [...list].reverse();
  }, [waterLogs]);

  const totalDrinkKcal = useMemo(
    () => Math.round(orderedLogs.reduce((sum, item) => sum + (item.calories ?? 0), 0)),
    [orderedLogs]
  );

  const selectedFacts = useMemo(
    () => resolveNutritionFacts(selectedDrink),
    [selectedDrink]
  );
  const selectedFactsRef = useRef(selectedFacts);
  selectedFactsRef.current = selectedFacts;

  const handleRulerLiveChange = useCallback((ml: number) => {
    const vals = selectedFactsRef.current.values;
    const factor = ml / 100;
    const kcal = Math.round(vals.kcal * factor);
    const sugar = Math.round(vals.sugar * factor * 10) / 10;
    if (ctaLabelRef.current) {
      ctaLabelRef.current.textContent =
        kcal > 0 ? `记入 ${ml} ml · ${kcal} kcal` : `记入 ${ml} ml`;
    }
    if (drinkMetaRef.current && vals.kcal > 0) {
      drinkMetaRef.current.textContent = `${kcal} kcal · 糖 ${sugar}g`;
    }
  }, []);

  if (!isOpen) return null;

  const pct = Math.min(100, Math.round((waterMl / Math.max(1, targetMl)) * 100));
  const isGoalReached = waterMl >= targetMl && targetMl > 0;
  const latestLogTime = orderedLogs[0]?.time;
  const isPlainWater = selectedDrink.id === defaultWaterItem.id;

  const scaleFactor = draftMl / 100;
  const draftKcal = Math.round(selectedFacts.values.kcal * scaleFactor);
  const draftSugar = Math.round(selectedFacts.values.sugar * scaleFactor * 10) / 10;
  const shortSelectedName = formatShortDrinkName(selectedDrink);

  const resolveRecordTime = () =>
    isCustomTime ? logTime : getCountryClockInfo(countryCode, new Date()).timeStr || logTime;

  const handleOpenNewTimePicker = () => {
    const snap = resolveRecordTime();
    setLogTime(snap);
    setFrozenNewTime(snap);
    setTimePickerTarget({ kind: 'new' });
  };

  const handleOpenHistory = () => {
    setConfirmReset(false);
    setScanMenuOpen(false);
    setDrinkImeOpen(false);
    setDrinkOuterSwipeLocked(false);
    setActiveSubpage('history');
  };

  const handleOpenDrinkLibrary = () => {
    setConfirmReset(false);
    setScanMenuOpen(false);
    setDrinkImeOpen(false);
    setDrinkOuterSwipeLocked(false);
    setActiveSubpage('drinks');
  };

  const handleResetToPlainWater = () => {
    triggerKeyHaptic('key');
    setSelectedDrink(defaultWaterItem);
    setShowSelectedNutrition(false);
  };

  const handlePickDrinkFromLibrary = useCallback((drink: FoodItem, recommendedMl: number) => {
    triggerKeyHaptic('key');
    setSelectedDrink(drink);
    setShowSelectedNutrition(false);
    const preferredMl =
      recommendedMl > 0
        ? Math.min(drink.defaultServingG || 250, recommendedMl)
        : drink.defaultServingG || 250;
    const nextMl = snapWaterMl(preferredMl, 10, 2000, 10);
    setDraftMl(nextMl);
    setDraftSource(findWaterVesselByMl(nextMl) ? 'cup' : 'custom');
    setDrinkImeOpen(false);
    setDrinkOuterSwipeLocked(false);
    setActiveSubpage('none');
  }, []);

  const commitWaterEntry = (params: {
    ml: number;
    cupName?: string;
    source: WaterLogSource;
    drink?: FoodItem;
    temperature?: WaterTemperature;
    message?: string;
  }) => {
    const safeMl = Math.max(0, Math.round(params.ml));
    if (safeMl <= 0) return;
    const entryId = `water-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const time = resolveRecordTime();
    const drink = params.drink ?? selectedDrink;
    const facts = resolveNutritionFacts(drink);
    const factor = safeMl / 100;
    const kcal = Math.round(facts.values.kcal * factor);
    const brand = resolveFoodBrand(drink) ?? undefined;
    const temp = params.temperature ?? selectedTemp;

    setConfirmReset(false);
    setScanMenuOpen(false);
    onAddWaterEntry({
      id: entryId,
      ml: safeMl,
      time,
      cupName: params.cupName,
      source: params.source,
      drinkCategory: classifyBeverageCategory(drink),
      drinkName: formatShortDrinkName(drink),
      drinkBrand: brand,
      drinkFoodId: drink.id,
      temperature: temp,
      ...(kcal > 0
        ? {
            calories: kcal,
            protein: Math.round(facts.values.protein * factor * 10) / 10,
            carbs: Math.round(facts.values.carbs * factor * 10) / 10,
            fat: Math.round(facts.values.fat * factor * 10) / 10,
            sugar: Math.round(facts.values.sugar * factor * 10) / 10,
            sodiumMg: Math.round(facts.values.sodiumMg * factor),
            per100g: drink.per100g,
            isSnackDrink: isFoodItemSnack(drink),
          }
        : facts.values.sodiumMg > 0
          ? { sodiumMg: Math.round(facts.values.sodiumMg * factor) }
          : {}),
    });
    triggerKeyHaptic('fn');
    setBump({ ml: safeMl, nonce: Date.now() });
    pushUndo(entryId, params.message ?? `+${safeMl} ml · ${formatShortDrinkName(drink)}`);
  };

  const handleCommitDraft = () => {
    const vessel = findWaterVesselByMl(draftMl);
    onUpdateCustomCupMl(draftMl);
    commitWaterEntry({
      ml: draftMl,
      cupName: vessel?.name,
      source: vessel ? 'cup' : draftSource,
      drink: selectedDrink,
      temperature: selectedTemp,
    });
  };

  const triggerWaterPick = (ref: React.RefObject<HTMLInputElement | null>) => {
    setScanError(null);
    setConfirmReset(false);
    setScanMenuOpen(false);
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
      const vessel = findWaterVesselByMl(draftMl);
      const res = await analyzeWaterPhoto(
        dataUrl,
        visionSettings,
        vessel ? { name: vessel.name, capacityMl: vessel.capacityMl } : undefined,
        countryCode
      );
      const fillText =
        res.fillRatio !== undefined ? ` (${Math.round(res.fillRatio * 100)}%)` : '';
      commitWaterEntry({
        ml: res.estimatedMl,
        cupName: res.containerName || vessel?.name,
        source: 'photo',
        drink: selectedDrink,
        temperature: selectedTemp,
        message: `+${res.estimatedMl}ml · ${res.containerName}${fillText}`,
      });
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

  const baseContent = (
    <div className="flex-1 min-h-0 flex flex-col">
      {/* Main Header */}
      <div
        data-sheet-drag-zone="true"
        className="t-sheet-header pb-2.5 flex items-center justify-between gap-2"
      >
        <span className="text-sm font-extrabold">记录饮水</span>
        <button
          type="button"
          onClick={handleOpenNewTimePicker}
          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold tabular-nums active:scale-95 transition shrink-0 ${
            isCustomTime ? 't-pill-soft' : 't-card-muted'
          }`}
          aria-label="选择饮水时间"
        >
          <Clock className="w-3.5 h-3.5 opacity-65 shrink-0" />
          <span>{logTime}</span>
          <ChevronDown className="w-3 h-3 opacity-50 shrink-0" />
        </button>
      </div>

      {/* Main Content */}
      <ElasticScrollView
        as="div"
        className="flex-1 min-h-0"
        innerClassName="px-4 py-3 space-y-3"
      >
        {/* Liquid Hero Card (opens equal-size 今日记录 subpage) */}
        <button
          type="button"
          onClick={handleOpenHistory}
          className="w-full text-left t-sheet-hero p-3.5 space-y-2 tabular-nums active:scale-[0.99] transition"
        >
          <FluidSurface percent={pct} tone="water" intensity="vivid" />

          <div className="relative z-10 flex items-end justify-between gap-2">
            <div className="flex items-baseline gap-1 min-w-0">
              <span
                className="text-[28px] font-black leading-none"
                style={{ color: 'var(--t-water)' }}
              >
                {waterMl}
              </span>
              <span className="text-xs font-semibold opacity-65">/ {targetMl} ml</span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0 relative">
              {bump && (
                <span
                  key={bump.nonce}
                  className="vl-water-bump pointer-events-none absolute -top-5 right-0 text-[11px] font-black whitespace-nowrap"
                  style={{ color: 'var(--t-water)' }}
                >
                  +{bump.ml} ml
                </span>
              )}
              {isGoalReached && (
                <span
                  className="px-2 py-0.5 rounded-full text-[10px] font-extrabold leading-none"
                  style={{
                    backgroundColor: 'var(--t-water-soft)',
                    color: 'var(--t-water-soft-text)',
                  }}
                >
                  已达标
                </span>
              )}
              <span
                className="px-2 py-0.5 rounded-full text-[11px] font-black leading-none"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--t-card-bg) 84%, transparent)',
                  color: 'var(--t-text-primary)',
                }}
              >
                {pct}%
              </span>
            </div>
          </div>

          <div
            className="relative z-10 h-1.5 rounded-full overflow-hidden"
            style={{ backgroundColor: 'color-mix(in srgb, var(--t-card-muted) 80%, transparent)' }}
          >
            <div
              className="h-full rounded-full transition-[width] duration-300"
              style={{ width: `${pct}%`, backgroundColor: 'var(--t-water)' }}
            />
          </div>

          <div className="relative z-10 flex items-center justify-between gap-2 text-[11px] font-semibold leading-none">
            <span className="opacity-70 truncate">
              已饮 {orderedLogs.length} 次{latestLogTime ? ` · 最近 ${latestLogTime}` : ''}
              {totalDrinkKcal > 0 ? ` · ${totalDrinkKcal} kcal` : ''}
            </span>
            <span
              className="inline-flex items-center gap-0.5 font-bold shrink-0"
              style={{ color: 'var(--t-water)' }}
            >
              <span>今日记录</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </span>
          </div>
        </button>

        {/* Drink Selector (strictly 白开水 + 搜索饮品) & Temperature */}
        <div className="t-sheet-section rounded-2xl p-3 space-y-2.5">
          {isPlainWater ? (
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleResetToPlainWater}
                className="h-10 rounded-xl t-btn-accent text-xs font-bold inline-flex items-center justify-center gap-1.5 active:scale-[0.98] transition"
              >
                <Droplets className="w-3.5 h-3.5 shrink-0" />
                <span>白开水</span>
              </button>
              <button
                type="button"
                onClick={handleOpenDrinkLibrary}
                className="h-10 rounded-xl t-card-muted text-xs font-bold inline-flex items-center justify-center gap-1.5 active:scale-[0.98] transition"
              >
                <Search className="w-3.5 h-3.5 shrink-0 opacity-75" />
                <span>搜索饮品</span>
              </button>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    if (selectedFacts.values.kcal > 0) {
                      setShowSelectedNutrition((v) => !v);
                    }
                  }}
                  className="flex-1 min-w-0 h-10 rounded-xl t-pill-soft px-3 flex items-center justify-between gap-1.5 text-xs font-bold active:scale-[0.99] transition"
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <span className="truncate">{shortSelectedName}</span>
                    <span
                      className="text-[10px] font-bold px-1.5 py-0.5 rounded-full t-card shrink-0"
                      style={{ color: 'var(--t-text-secondary)' }}
                    >
                      {selectedTag}
                    </span>
                    <span
                      className="text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0"
                      style={getSelectedHealthBadgeStyle(selectedAssessment.tone)}
                    >
                      {selectedAssessment.healthLabel}
                    </span>
                  </span>
                  {selectedFacts.values.kcal > 0 && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold opacity-80 tabular-nums shrink-0">
                      <span ref={drinkMetaRef}>
                        {draftKcal} kcal · 糖 {draftSugar}g
                      </span>
                      <ChevronDown
                        className={`w-3 h-3 transition ${
                          showSelectedNutrition ? 'rotate-180' : ''
                        }`}
                      />
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleResetToPlainWater}
                  className="h-10 px-2.5 rounded-xl t-card-muted text-[11px] font-bold shrink-0 active:scale-95 transition"
                >
                  白开水
                </button>
                <button
                  type="button"
                  onClick={handleOpenDrinkLibrary}
                  className="h-10 w-10 rounded-xl t-card-muted inline-flex items-center justify-center shrink-0 active:scale-95 transition"
                  aria-label="搜索饮品"
                >
                  <Search className="w-3.5 h-3.5 opacity-80" />
                </button>
              </div>
              {selectedFacts.values.kcal > 0 && showSelectedNutrition && (
                <NutritionFactsTable item={selectedDrink} compact />
              )}
            </div>
          )}

          <SegmentedControl<WaterTemperature>
            options={WATER_TEMPERATURE_OPTIONS.map((opt) => ({
              value: opt.id,
              label: opt.label,
            }))}
            value={selectedTemp}
            onChange={(next) => {
              triggerKeyHaptic('key');
              setSelectedTemp(next);
            }}
            surface="muted"
            fullWidth
            radiusClass="rounded-xl"
            thumbRadiusClass="rounded-lg"
            className="p-0.5 gap-0.5"
            itemClassName="py-1.5 text-[11px] font-bold whitespace-nowrap"
            inactiveClassName="opacity-70 hover:opacity-100"
            ariaLabel="水温"
          />
        </div>

        {/* Scheme 1: 15 Equidistant Vessel Main Axis + Sub-interval Fine Tuning */}
        <WaterRulerScrubber
          value={draftMl}
          min={10}
          max={2000}
          step={10}
          vessels={PRESET_WATER_CUPS}
          onLiveChange={handleRulerLiveChange}
          onChange={(ml) => {
            setDraftMl(ml);
            setDraftSource(findWaterVesselByMl(ml) ? 'cup' : 'custom');
          }}
        />

        {/* Real errors only */}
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
      </ElasticScrollView>

      {scanMenuOpen && (
        <div className="px-4 pb-2 shrink-0">
          <div className="vl-undo-in grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => triggerWaterPick(camRef)}
              disabled={isScanning}
              className="h-9 rounded-xl t-card-muted text-xs font-bold inline-flex items-center justify-center gap-1.5 active:scale-95 transition disabled:opacity-50"
            >
              <Camera className="w-3.5 h-3.5" style={{ color: 'var(--t-water)' }} />
              <span>拍照识水</span>
            </button>
            <button
              type="button"
              onClick={() => triggerWaterPick(albumRef)}
              disabled={isScanning}
              className="h-9 rounded-xl t-card-muted text-xs font-bold inline-flex items-center justify-center gap-1.5 active:scale-95 transition disabled:opacity-50"
            >
              <ImageIcon className="w-3.5 h-3.5 opacity-80" />
              <span>相册识水</span>
            </button>
          </div>
        </div>
      )}

      <RhythmUndoBar item={undoItem} accentColor="var(--t-water)" />

      <div className="t-sheet-footer flex items-center gap-2 tabular-nums">
        <button
          type="button"
          onClick={() => setScanMenuOpen((v) => !v)}
          disabled={isScanning}
          className={`t-sheet-cta px-3.5 inline-flex items-center justify-center gap-1.5 shrink-0 active:scale-95 transition disabled:opacity-60 ${
            scanMenuOpen ? 't-pill-soft' : 't-card-muted'
          }`}
          aria-label="拍照或相册识水"
        >
          {isScanning ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <Camera className="w-4 h-4" style={{ color: 'var(--t-water)' }} />
          )}
          <span>识水</span>
        </button>

        <button
          type="button"
          onClick={handleCommitDraft}
          className="t-sheet-cta flex-1 inline-flex items-center justify-center gap-1.5 active:scale-[0.98] transition shadow-sm min-w-0"
          style={{
            backgroundColor: 'var(--t-water)',
            backgroundImage:
              'linear-gradient(180deg, rgba(255,255,255,0.22) 0%, rgba(255,255,255,0.03) 50%, rgba(0,0,0,0.08) 100%)',
            color: 'var(--t-water-fg)',
          }}
        >
          <Droplets className="w-4 h-4 shrink-0" />
          <span ref={ctaLabelRef} className="truncate">
            {draftKcal > 0 ? `记入 ${draftMl} ml · ${draftKcal} kcal` : `记入 ${draftMl} ml`}
          </span>
        </button>
      </div>
    </div>
  );

  const historySubpage = (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
      <div
        data-sheet-drag-zone="true"
        className="t-sheet-header pb-2.5 flex items-center justify-between gap-2"
      >
        <button
          type="button"
          onClick={closeSubpage}
          className="inline-flex items-center gap-1 text-sm font-extrabold active:opacity-70 transition"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>今日记录 ({orderedLogs.length})</span>
        </button>

        {(orderedLogs.length > 0 || waterMl > 0) && (
          <div className="flex items-center gap-1.5 shrink-0">
            {confirmReset ? (
              <>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-2 py-1 rounded-full t-card-muted text-[11px] font-bold active:scale-95 transition"
                >
                  取消
                </button>
                <button
                  type="button"
                  onClick={() => {
                    triggerKeyHaptic('delete');
                    onResetWater();
                    clearUndo();
                    setConfirmReset(false);
                  }}
                  className="px-2.5 py-1 rounded-full text-[11px] font-bold active:scale-95 transition"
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
                className="px-2.5 py-1 rounded-full t-card-muted text-[11px] font-bold opacity-80 active:scale-95 transition"
              >
                清空
              </button>
            )}
          </div>
        )}
      </div>

      <div className="px-4 pt-2 pb-2 shrink-0 flex items-center justify-between gap-2 tabular-nums">
        <div className="t-card-muted rounded-xl px-3 py-2 flex-1 flex items-center justify-between gap-2 text-xs">
          <span className="font-bold opacity-75">{orderedLogs.length} 次记录</span>
          <div className="flex items-center gap-2 font-extrabold">
            <span style={{ color: 'var(--t-water)' }}>{waterMl} ml</span>
            {totalDrinkKcal > 0 && (
              <span className="opacity-70 text-[11px]">{totalDrinkKcal} kcal</span>
            )}
          </div>
        </div>
      </div>

      <ElasticScrollView
        as="div"
        className="flex-1 min-h-0"
        innerClassName="px-4 pb-4 space-y-2"
      >
        {orderedLogs.length > 0 ? (
          orderedLogs.map((entry) => {
            const label = formatWaterEntryLabel(entry);
            const tempLabel = getWaterTemperatureLabel(entry.temperature);
            const vesselLabel = entry.cupName || findWaterVesselByMl(entry.ml)?.name;
            const showVessel = Boolean(vesselLabel && vesselLabel !== label);
            const hasKcal = (entry.calories ?? 0) > 0;
            return (
              <div
                key={entry.id}
                className="t-card-muted rounded-xl px-3 py-2.5 flex items-center justify-between gap-2 text-xs"
              >
                <div className="flex items-center gap-2 min-w-0 flex-1">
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

                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span className="truncate font-bold">{label}</span>
                      <span
                        className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full t-card shrink-0"
                        style={{ color: 'var(--t-text-secondary)' }}
                      >
                        {tempLabel}
                      </span>
                    </div>
                    {(showVessel || hasKcal) && (
                      <div
                        className="text-[10px] tabular-nums truncate"
                        style={{ color: 'var(--t-text-secondary)' }}
                      >
                        {showVessel ? vesselLabel : ''}
                        {showVessel && hasKcal ? ' · ' : ''}
                        {hasKcal ? `${entry.calories} kcal` : ''}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <span
                    className="font-extrabold tabular-nums"
                    style={{ color: 'var(--t-water)' }}
                  >
                    +{entry.ml} ml
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      triggerKeyHaptic('delete');
                      onDeleteWaterEntry(entry.id);
                    }}
                    className="p-1 opacity-45 hover:opacity-100 active:scale-90 transition"
                    style={{ color: 'var(--t-danger)' }}
                    aria-label="删除饮水记录"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })
        ) : (
          <div className="py-14 flex flex-col items-center justify-center gap-1.5 opacity-40 select-none">
            <Droplets className="w-6 h-6" style={{ color: 'var(--t-water)' }} />
            <span className="text-xs font-semibold">暂无饮水记录</span>
          </div>
        )}
      </ElasticScrollView>

      <RhythmUndoBar item={undoItem} accentColor="var(--t-water)" />
    </div>
  );

  const drinkSheetRef = useRef<HTMLDivElement | null>(null);
  const drinkAnimCleanupRef = useRef<(() => void) | null>(null);
  const drinkAnimTimerRef = useRef<number | null>(null);
  const drinkCommittedBySwipeRef = useRef(false);
  const prevDrinksOpenRef = useRef(false);
  const [drinkOverlayMounted, setDrinkOverlayMounted] = useState(false);

  const isDrinksOpen = isOpen && activeSubpage === 'drinks';

  const clearDrinkOverlayAnim = useCallback(() => {
    if (drinkAnimTimerRef.current !== null) {
      window.clearTimeout(drinkAnimTimerRef.current);
      drinkAnimTimerRef.current = null;
    }
    if (drinkAnimCleanupRef.current) {
      const fn = drinkAnimCleanupRef.current;
      drinkAnimCleanupRef.current = null;
      fn();
    }
  }, []);

  useSwipeRightBack(
    drinkSheetRef,
    isDrinksOpen && !drinkOuterSwipeLocked,
    closeSubpage,
    {
      onWillCommit: () => {
        drinkCommittedBySwipeRef.current = true;
      },
    }
  );

  useLayoutEffect(() => {
    const wasOpen = prevDrinksOpenRef.current;
    prevDrinksOpenRef.current = isDrinksOpen;

    if (isDrinksOpen) {
      drinkCommittedBySwipeRef.current = false;
      setDrinkOverlayMounted(true);
      clearDrinkOverlayAnim();
      const el = drinkSheetRef.current;
      if (!el) return;
      el.style.transition = 'none';
      el.style.willChange = 'transform';
      el.style.transform = 'translate3d(100%, 0, 0)';
      let done = false;
      const finalize = () => {
        if (done) return;
        done = true;
        cancelVsync();
        el.removeEventListener('transitionend', onEnd);
        if (drinkAnimTimerRef.current !== null) {
          window.clearTimeout(drinkAnimTimerRef.current);
          drinkAnimTimerRef.current = null;
        }
        el.style.transition = '';
        el.style.willChange = 'auto';
        el.style.transform = 'translate3d(0, 0, 0)';
      };
      const onEnd = (ev: TransitionEvent) => {
        if (ev.target === el && ev.propertyName === 'transform') finalize();
      };
      const cancelVsync = afterNextVsync(() => {
        if (done) return;
        el.style.transition = 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)';
        el.style.transform = 'translate3d(0, 0, 0)';
      });
      el.addEventListener('transitionend', onEnd);
      drinkAnimCleanupRef.current = () => {
        done = true;
        cancelVsync();
        el.removeEventListener('transitionend', onEnd);
      };
      drinkAnimTimerRef.current = window.setTimeout(finalize, 260);
      return;
    }

    if (!wasOpen) return;
    clearDrinkOverlayAnim();
    const el = drinkSheetRef.current;
    if (drinkCommittedBySwipeRef.current || !el) {
      drinkCommittedBySwipeRef.current = false;
      setDrinkOverlayMounted(false);
      return;
    }

    el.style.transition = 'none';
    el.style.willChange = 'transform';
    el.style.transform = 'translate3d(0, 0, 0)';
    let done = false;
    const finalize = () => {
      if (done) return;
      done = true;
      cancelVsync();
      el.removeEventListener('transitionend', onEnd);
      if (drinkAnimTimerRef.current !== null) {
        window.clearTimeout(drinkAnimTimerRef.current);
        drinkAnimTimerRef.current = null;
      }
      setDrinkOverlayMounted(false);
    };
    const onEnd = (ev: TransitionEvent) => {
      if (ev.target === el && ev.propertyName === 'transform') finalize();
    };
    const cancelVsync = afterNextVsync(() => {
      if (done) return;
      el.style.transition = 'transform 210ms cubic-bezier(0.22, 1, 0.36, 1)';
      el.style.transform = 'translate3d(100%, 0, 0)';
    });
    el.addEventListener('transitionend', onEnd);
    drinkAnimCleanupRef.current = () => {
      done = true;
      cancelVsync();
      el.removeEventListener('transitionend', onEnd);
    };
    drinkAnimTimerRef.current = window.setTimeout(finalize, 250);
  }, [isDrinksOpen, clearDrinkOverlayAnim]);

  useEffect(() => {
    return () => clearDrinkOverlayAnim();
  }, [clearDrinkOverlayAnim]);

  const drinkPortalTarget =
    typeof document !== 'undefined'
      ? document.getElementById('app-modal-root') ?? document.body
      : null;

  return (
    <>
      <GestureSheet
        isOpen={isOpen}
        onClose={onClose}
        pullToDismiss="drawer"
        closeOnBackdrop
        backLayerKey="hydration-modal"
        sheetClassName="w-full max-w-lg max-h-[84dvh] rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden t-modal-glass"
      >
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

        <SwipeBackStack
          isSubpageOpen={activeSubpage === 'history'}
          subpageKey="history"
          onCloseSubpage={closeSubpage}
          base={baseContent}
          subpage={historySubpage}
        />
      </GestureSheet>

      {drinkPortalTarget &&
        (isDrinksOpen || drinkOverlayMounted) &&
        createPortal(
          <div
            className="fixed inset-0 z-[55] flex flex-col justify-end sm:items-center sm:justify-center sm:p-4 pointer-events-auto"
            onClick={(e) => {
              if (e.target === e.currentTarget) closeSubpage();
            }}
          >
            <div
              ref={drinkSheetRef}
              onClick={(e) => e.stopPropagation()}
              className={`w-full max-w-lg ${
                drinkImeOpen
                  ? 'h-[90dvh] sm:h-[88dvh]'
                  : 'h-[82dvh] sm:h-[82dvh]'
              } max-h-[88dvh] rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden t-modal-glass vl-subpage-surface shadow-2xl ${
                !isDrinksOpen ? 'pointer-events-none select-none' : ''
              }`}
              style={{ transform: 'translate3d(100%, 0, 0)' }}
            >
              <DrinkLibraryView
                isActive={isDrinksOpen}
                countryCode={countryCode}
                customFoods={customFoods}
                favoriteFoodIds={favoriteFoodIds}
                favoriteBrands={favoriteBrands}
                beverageDayCtx={beverageDayCtx}
                visionSettings={visionSettings}
                onCloseLibrary={closeSubpage}
                onPickDrink={handlePickDrinkFromLibrary}
                onSaveCustomFood={onSaveCustomFood}
                onToggleFavoriteFood={onToggleFavoriteFood}
                onToggleFavoriteBrand={onToggleFavoriteBrand}
                onOpenSettings={onOpenSettings}
                onSwipeLockChange={setDrinkOuterSwipeLocked}
                onImeOpenChange={setDrinkImeOpen}
              />
            </div>
          </div>,
          drinkPortalTarget
        )}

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
