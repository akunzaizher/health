import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Image as ImageIcon,
  Loader2,
  PenLine,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  CountryCode,
  FoodFlavorVariant,
  FoodItem,
  FoodLogEntry,
  MealType,
  NutritionPer100g,
  PhotoRecognitionResult,
  PhotoScanMode,
  VisionApiSettings,
} from '../types/health';
import {
  GI_BADGE_META,
  fuzzySearchFoods,
  getDynamicMealSuggestions,
  getFoodLibraryCategory,
  getFoodPoolForMeal,
  resolveFoodGi,
} from '../data/foodDatabase';
import { getCountryClockInfo } from '../data/countries';
import { getDailyCountryMealPlan } from '../data/countryMealPlans';
import {
  calculateRecommendedServing,
  round1,
  scaleNutrition,
  type MealCarbSlotStatus,
  type MonthlyLateNightAdvice,
} from '../utils/nutrition';
import {
  analyzeFoodPhoto,
  compressImageToDataUrl,
  getActiveVisionModel,
  isModelVisionCapable,
  searchFoodNutritionWithAI,
} from '../services/visionService';
import { TimePickerModal } from './TimePickerModal';
import { MetricInputModal, type MetricFieldConfig } from './MetricInputModal';
import { AppImeKeyboard } from './AppImeKeyboard';
import { AiConfigPromptModal } from './AiConfigPromptModal';
import { AiFoodEditPanel } from './AiFoodEditPanel';
import { ElasticScrollView } from './ElasticScrollView';

interface DietModalProps {
  isOpen: boolean;
  initialTab: 'scan' | 'search';
  initialMealType: MealType;
  selectedDate: string;
  currentTimeStr: string;
  countryCode: CountryCode;
  countryName: string;
  remainingBudget: { calories: number; protein: number; carbs: number; fat: number };
  mealCarbStatuses: Record<MealType, MealCarbSlotStatus>;
  lateNightAdvice: MonthlyLateNightAdvice;
  customFoods: FoodItem[];
  allFoodLogs: FoodLogEntry[];
  yesterdayFoods: FoodLogEntry[];
  visionSettings: VisionApiSettings;
  onClose: () => void;
  onAddFoodLogs: (entries: FoodLogEntry[]) => void;
  onSaveCustomFood: (item: FoodItem) => void;
  onOpenSettings: () => void;
}

const MEAL_OPTIONS: Array<{ value: MealType; label: string }> = [
  { value: 'breakfast', label: '早餐' },
  { value: 'lunch', label: '午餐' },
  { value: 'dinner', label: '晚餐' },
  { value: 'late_night', label: '宵夜' },
  { value: 'snack', label: '零食' },
];

const MEAL_NAME_MAP: Record<MealType, string> = {
  breakfast: '早餐',
  lunch: '午餐',
  dinner: '晚餐',
  late_night: '宵夜',
  snack: '零食',
};

type DietImeTarget =
  | { kind: 'search' }
  | { kind: 'ai_name'; itemId: string }
  | { kind: 'scan_name' }
  | null;

type DietNumField =
  | 'foodGrams'
  | 'scan_kcal'
  | 'scan_protein'
  | 'scan_carbs'
  | 'scan_fat'
  | 'scanGrams';

export const DietModal: React.FC<DietModalProps> = ({
  isOpen,
  initialTab,
  initialMealType,
  selectedDate,
  currentTimeStr,
  countryCode,
  countryName,
  remainingBudget,
  mealCarbStatuses,
  lateNightAdvice,
  customFoods,
  allFoodLogs,
  yesterdayFoods,
  visionSettings,
  onClose,
  onAddFoodLogs,
  onSaveCustomFood,
  onOpenSettings,
}) => {
  const [mode, setMode] = useState<'search' | 'scan'>(initialTab);
  const [mealType, setMealType] = useState<MealType>(initialMealType);
  const [refreshSeed, setRefreshSeed] = useState(0);
  const [addedCount, setAddedCount] = useState(0);

  // 实时同步各国真实时间；点开时间选择弹窗时定格在点开瞬间，不随外部跳变
  const [logTime, setLogTime] = useState<string>(
    () => getCountryClockInfo(countryCode, new Date()).timeStr || currentTimeStr
  );
  const [isCustomTime, setIsCustomTime] = useState(false);
  const [timePickerOpen, setTimePickerOpen] = useState(false);
  const [frozenPickerTime, setFrozenPickerTime] = useState<string>(logTime);

  // 打开/关闭时同步初始状态与实时国家时间
  useEffect(() => {
    if (isOpen) {
      setMode(initialTab);
      setMealType(initialMealType);
      setRefreshSeed((s) => s + 1);
      setIsCustomTime(false);
      setLogTime(getCountryClockInfo(countryCode, new Date()).timeStr);
    } else {
      setImeTarget(null);
      setShowAiConfigPrompt(false);
    }
  }, [isOpen, initialTab, initialMealType, countryCode]);

  useEffect(() => {
    if (!isOpen || isCustomTime || timePickerOpen) return;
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
    const onResume = () => {
      if (document.visibilityState === 'visible') {
        syncNow();
        schedule();
      }
    };
    syncNow();
    schedule();
    document.addEventListener('visibilitychange', onResume);
    window.addEventListener('focus', onResume);
    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
      document.removeEventListener('visibilitychange', onResume);
      window.removeEventListener('focus', onResume);
    };
  }, [isOpen, countryCode, isCustomTime, timePickerOpen]);

  // 搜索寻食、AI 查询与多口味选择状态
  const [query, setQuery] = useState('');
  const [aiSearchResults, setAiSearchResults] = useState<FoodItem[]>([]);
  const [editingAiId, setEditingAiId] = useState<string | null>(null);
  const [isQueryingAi, setIsQueryingAi] = useState(false);
  const [aiQueryError, setAiQueryError] = useState<string | null>(null);
  const [showAiConfigPrompt, setShowAiConfigPrompt] = useState(false);
  const [importedAiIds, setImportedAiIds] = useState<Record<string, boolean>>({});
  const [importSelectedToLib, setImportSelectedToLib] = useState(false);
  const [importTip, setImportTip] = useState<string | null>(null);
  const [selectedFood, setSelectedFood] = useState<FoodItem | null>(null);
  const [selectedFlavor, setSelectedFlavor] = useState<FoodFlavorVariant | null>(null);
  const [foodGrams, setFoodGrams] = useState('100');

  // 应用内置键盘焦点
  const [imeTarget, setImeTarget] = useState<DietImeTarget>(null);

  // 拍照 / 营养成分表状态
  const camRef = useRef<HTMLInputElement | null>(null);
  const albumRef = useRef<HTMLInputElement | null>(null);
  const [scanMode, setScanMode] = useState<PhotoScanMode>('auto');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [scanResult, setScanResult] = useState<PhotoRecognitionResult | null>(null);
  const [editablePer100g, setEditablePer100g] = useState<NutritionPer100g>({
    kcal: 0,
    kj: 0,
    protein: 0,
    carbs: 0,
    fat: 0,
  });
  const [scanName, setScanName] = useState('');
  const [scanGrams, setScanGrams] = useState('100');
  const [saveToLib, setSaveToLib] = useState(false);

  const [activeNumField, setActiveNumField] = useState<DietNumField | null>(null);

  const activeModel = getActiveVisionModel(visionSettings);
  const hasApiKey = Boolean(activeModel?.apiKey.trim());
  const hasVisionCapability = isModelVisionCapable(activeModel);
  const [visionUnsupportedHit, setVisionUnsupportedHit] = useState(false);
  const currentSlotCarb = mealCarbStatuses[mealType];

  // 早/午/晚/宵夜共用全球餐食库，零食独立隔离
  const scopedPool = useMemo(
    () => getFoodPoolForMeal(mealType, customFoods),
    [mealType, customFoods]
  );

  // 每次打开弹窗或切换餐次动态刷新 3 项（第 1 项为用户该餐次或零食最常食用的饮食品，其余随机刷新）
  const dynamicSuggestions = useMemo(
    () => getDynamicMealSuggestions(mealType, customFoods, allFoodLogs, 3),
    [mealType, customFoods, allFoodLogs, refreshSeed]
  );

  // 当前国家的每日自动刷新参考套餐（仅供参考，不可选择）
  const dailyRefPlan = useMemo(
    () => getDailyCountryMealPlan(countryCode, mealType, selectedDate),
    [countryCode, mealType, selectedDate]
  );

  const localMatches = useMemo(() => {
    if (!query.trim()) return dynamicSuggestions.map((d) => d.item);
    return fuzzySearchFoods(query, scopedPool);
  }, [dynamicSuggestions, scopedPool, query]);

  const frequentTopId =
    !query.trim() && dynamicSuggestions[0]?.isFrequent ? dynamicSuggestions[0].item.id : null;

  const combinedList = useMemo(() => {
    if (!query.trim()) return localMatches;
    const seen = new Set(localMatches.map((x) => x.name.toLowerCase()));
    const aiExtra = aiSearchResults.filter((x) => {
      const k = x.name.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    return [...localMatches, ...aiExtra];
  }, [localMatches, aiSearchResults, query]);

  const effectiveSelectedPer100g = selectedFlavor?.per100g ?? selectedFood?.per100g ?? null;
  const effectiveSelectedIntlG =
    selectedFlavor?.intlHealthyServingG ?? selectedFood?.intlHealthyServingG;
  const effectiveSelectedGi = selectedFood
    ? resolveFoodGi(selectedFood, selectedFlavor)
    : null;

  const selectedFoodRec = useMemo(() => {
    if (!selectedFood || !effectiveSelectedPer100g) return null;
    return calculateRecommendedServing(
      effectiveSelectedPer100g,
      remainingBudget,
      Boolean(selectedFood.isSnack || mealType === 'snack'),
      effectiveSelectedIntlG,
      currentSlotCarb.remainingSafeG
    );
  }, [
    selectedFood,
    effectiveSelectedPer100g,
    effectiveSelectedIntlG,
    remainingBudget,
    mealType,
    currentSlotCarb.remainingSafeG,
  ]);

  const scanRec = useMemo(() => {
    if (!scanResult) return null;
    return calculateRecommendedServing(
      editablePer100g,
      remainingBudget,
      mealType === 'snack' || scanResult.detectedKind === 'packaged_snack',
      undefined,
      currentSlotCarb.remainingSafeG
    );
  }, [scanResult, editablePer100g, remainingBudget, mealType, currentSlotCarb.remainingSafeG]);

  if (!isOpen) return null;

  const handleOpenTimePicker = () => {
    setImeTarget(null);
    const snap = isCustomTime ? logTime : getCountryClockInfo(countryCode, new Date()).timeStr;
    setLogTime(snap);
    setFrozenPickerTime(snap);
    setTimePickerOpen(true);
  };

  const updateQuery = (next: string) => {
    setQuery(next);
    setSelectedFood(null);
    setSelectedFlavor(null);
    setImportSelectedToLib(false);
    setAiSearchResults([]);
    setEditingAiId(null);
    setAiQueryError(null);
  };

  const handleChangeMeal = (nextMeal: MealType) => {
    setMealType(nextMeal);
    setRefreshSeed((s) => s + 1);
    setAiSearchResults([]);
    setEditingAiId(null);
    setAiQueryError(null);
    setSelectedFood(null);
    setSelectedFlavor(null);
    setImportSelectedToLib(false);
  };

  const handleSelectFoodItem = (item: FoodItem) => {
    setImeTarget(null);
    setEditingAiId(null);
    setSelectedFood(item);
    setImportSelectedToLib(false);
    if (item.flavors && item.flavors.length > 0) {
      const qLower = query.trim().toLowerCase();
      const matchedFlavor = qLower
        ? item.flavors.find((f) => f.name.toLowerCase().includes(qLower))
        : undefined;
      const chosen = matchedFlavor ?? item.flavors[0];
      setSelectedFlavor(chosen);
      setFoodGrams(String(chosen.defaultServingG ?? item.defaultServingG));
    } else {
      setSelectedFlavor(null);
      setFoodGrams(String(item.defaultServingG));
    }
  };

  const commitEntries = (entries: FoodLogEntry[], closeAfter: boolean) => {
    onAddFoodLogs(entries);
    setAddedCount((c) => c + entries.length);
    setSelectedFood(null);
    setSelectedFlavor(null);
    setImportSelectedToLib(false);
    setScanResult(null);
    setAiSearchResults([]);
    setEditingAiId(null);
    setAiQueryError(null);
    setQuery('');
    setImeTarget(null);
    if (closeAfter) onClose();
  };

  const handleAiFoodTrigger = async () => {
    const q = query.trim();
    if (!q) return;
    setImeTarget(null);
    if (!hasApiKey) {
      setShowAiConfigPrompt(true);
      return;
    }
    setIsQueryingAi(true);
    setAiQueryError(null);
    setEditingAiId(null);
    try {
      const res = await searchFoodNutritionWithAI(q, mealType, visionSettings);
      if (res.length === 0) {
        setAiQueryError('AI 暂未检索到该食品数据，可尝试调整名称重新查询');
      }
      setAiSearchResults(res);
    } catch (err) {
      setAiQueryError(err instanceof Error ? err.message : 'AI 查询失败，请检查大模型配置');
    } finally {
      setIsQueryingAi(false);
    }
  };

  const handleUpdateAiItem = (updated: FoodItem) => {
    setAiSearchResults((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
    if (selectedFood?.id === updated.id) {
      setSelectedFood(updated);
      setFoodGrams(String(updated.defaultServingG));
    }
    setImportedAiIds((prev) => {
      if (!prev[updated.id]) return prev;
      const next = { ...prev };
      delete next[updated.id];
      return next;
    });
  };

  const handleImportAiFood = (item: FoodItem) => {
    if (importedAiIds[item.id]) return;
    const libCat = getFoodLibraryCategory(item);
    onSaveCustomFood({
      ...item,
      id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      origin: 'AI导入',
      libraryCategory: libCat,
      giLevel: resolveFoodGi(item),
    });
    setImportedAiIds((prev) => ({ ...prev, [item.id]: true }));
    setEditingAiId(null);
    setImportTip(`已导入食品库「${libCat}」：${item.name}`);
    window.setTimeout(() => setImportTip(null), 2400);
  };

  const applyPhotoResult = (res: PhotoRecognitionResult) => {
    setScanResult(res);
    setScanName(res.name);
    setEditablePer100g(res.per100g);
    setScanGrams(String(Math.max(1, Math.round(res.estimatedGrams || 100))));
  };

  const handlePhoto = async (file: File) => {
    setScanError(null);
    setVisionUnsupportedHit(false);
    if (hasApiKey && !hasVisionCapability) {
      setVisionUnsupportedHit(true);
      return;
    }
    setIsAnalyzing(true);
    try {
      const dataUrl = await compressImageToDataUrl(file);
      setPreviewUrl(dataUrl);
      const res = await analyzeFoodPhoto(dataUrl, scanMode, visionSettings, customFoods);
      applyPhotoResult(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '识别失败';
      if (msg === 'NO_VISION_SUPPORT') {
        setVisionUnsupportedHit(true);
      } else {
        setScanError(msg === 'NO_API_KEY' ? '请先在「多模态AI配置」中添加支持视觉识图的模型' : msg);
      }
    } finally {
      setIsAnalyzing(false);
    }
  };

  const addSelectedFood = (closeAfter: boolean) => {
    if (!selectedFood || !effectiveSelectedPer100g) return;
    const g = Math.max(1, Number(foodGrams) || 0);
    const s = scaleNutrition(effectiveSelectedPer100g, g);
    const displayName = selectedFlavor
      ? `${selectedFood.name}（${selectedFlavor.name}）`
      : selectedFood.name;

    if (
      importSelectedToLib &&
      selectedFood.origin === 'AI查询' &&
      !importedAiIds[selectedFood.id]
    ) {
      handleImportAiFood(selectedFood);
    }

    commitEntries(
      [
        {
          id: `food-${Date.now()}`,
          date: selectedDate,
          time: logTime || currentTimeStr,
          mealType,
          name: displayName,
          brand: selectedFood.brand,
          grams: g,
          per100g: effectiveSelectedPer100g,
          calories: s.calories,
          protein: s.protein,
          carbs: s.carbs,
          fat: s.fat,
          sodiumMg: s.sodiumMg,
          source: selectedFood.origin === 'AI查询' ? 'global_search' : 'manual',
        },
      ],
      closeAfter
    );
  };

  const addScannedFood = (closeAfter: boolean) => {
    if (!scanResult) return;
    const g = Math.max(1, Number(scanGrams) || 0);
    const s = scaleNutrition(editablePer100g, g);
    const source: FoodLogEntry['source'] =
      scanResult.detectedKind === 'nutrition_label'
        ? 'label_scan'
        : scanResult.detectedKind === 'packaged_snack'
          ? 'snack_photo'
          : 'food_photo';

    if (saveToLib) {
      onSaveCustomFood({
        id: `custom-${Date.now()}`,
        name: scanName.trim() || scanResult.name,
        category: mealType === 'snack' ? '包装零食' : '快餐外食',
        mealScopes:
          mealType === 'snack' ? ['snack'] : ['breakfast', 'lunch', 'dinner', 'late_night'],
        per100g: editablePer100g,
        defaultServingG: g,
        intlHealthyServingG: scanRec?.intlStandardGrams ?? g,
        isSnack: mealType === 'snack',
      });
    }

    commitEntries(
      [
        {
          id: `food-${Date.now()}`,
          date: selectedDate,
          time: logTime || currentTimeStr,
          mealType,
          name: scanName.trim() || scanResult.name,
          grams: g,
          per100g: editablePer100g,
          calories: s.calories,
          protein: s.protein,
          carbs: s.carbs,
          fat: s.fat,
          sodiumMg: s.sodiumMg,
          source,
        },
      ],
      closeAfter
    );
  };

  const imeValue = (() => {
    if (!imeTarget) return '';
    if (imeTarget.kind === 'search') return query;
    if (imeTarget.kind === 'scan_name') return scanName;
    return aiSearchResults.find((it) => it.id === imeTarget.itemId)?.name ?? '';
  })();

  const handleImeChange = (next: string) => {
    if (!imeTarget) return;
    if (imeTarget.kind === 'search') {
      updateQuery(next);
      return;
    }
    if (imeTarget.kind === 'scan_name') {
      setScanName(next);
      return;
    }
    const targetItem = aiSearchResults.find((it) => it.id === imeTarget.itemId);
    if (targetItem) {
      handleUpdateAiItem({ ...targetItem, name: next });
    }
  };

  const yesterdaySame = yesterdayFoods.filter((f) => f.mealType === mealType);

  return (
    <div className="fixed inset-0 z-50 t-modal-backdrop flex items-end sm:items-center justify-center">
      <div className="w-full max-w-lg max-h-[92dvh] sm:max-h-[86vh] rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden t-modal-glass">
        {/* 顶区：标题 + 实时国家时间 + 5餐次 + 碳水配额 + 2模式（搜索寻食 / 拍照识食） */}
        <div
          className="px-4 pt-3.5 pb-3 space-y-2.5 shrink-0"
          style={{ borderBottom: '1px solid var(--t-border)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-extrabold shrink-0">记录餐食</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleOpenTimePicker}
                className="inline-flex items-center gap-1 t-card-muted px-2.5 py-1 rounded-full text-xs font-bold tabular-nums active:scale-95 transition"
                aria-label="选择食用时间"
              >
                <Clock className="w-3.5 h-3.5 opacity-65 shrink-0" />
                <span>{logTime}</span>
                <ChevronDown className="w-3 h-3 opacity-50 shrink-0" />
              </button>
              {addedCount > 0 && (
                <button
                  type="button"
                  onClick={onClose}
                  className="text-xs font-bold px-2.5 py-1 rounded-full t-btn-accent flex items-center gap-1"
                >
                  <Check className="w-3.5 h-3.5" /> 完成 ({addedCount})
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                aria-label="关闭"
                className="p-1.5 rounded-full t-card-muted active:scale-95 transition"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* 5 餐次选择 */}
          <div className="grid grid-cols-5 gap-1">
            {MEAL_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => handleChangeMeal(opt.value)}
                className={`py-1.5 rounded-xl text-xs font-bold transition ${
                  mealType === opt.value ? 't-btn-accent' : 't-card-muted'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {/* 本餐碳水额度 */}
          <div
            className="px-3 py-2 rounded-2xl text-[11px] space-y-1 tabular-nums"
            style={{
              backgroundColor: currentSlotCarb.isOver
                ? 'rgba(201, 68, 58, 0.14)'
                : 'var(--t-accent-soft)',
              color: currentSlotCarb.isOver ? 'var(--t-danger)' : 'var(--t-accent-soft-text)',
            }}
          >
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1 font-bold">
                {currentSlotCarb.isOver ? (
                  <AlertTriangle className="w-3.5 h-3.5" />
                ) : (
                  <ShieldCheck className="w-3.5 h-3.5" />
                )}
                {currentSlotCarb.label}碳水额度 {currentSlotCarb.usedG} / {currentSlotCarb.maxSafeG}g
              </span>
              <span className="font-bold">
                {currentSlotCarb.isOver
                  ? `超出 ${round1(currentSlotCarb.usedG - currentSlotCarb.maxSafeG)}g`
                  : `还可摄入 ${currentSlotCarb.remainingSafeG}g`}
              </span>
            </div>
            <div className="flex items-center justify-between text-[10px] opacity-80">
              <span>{currentSlotCarb.tip}</span>
              <span>{currentSlotCarb.timeRange}</span>
            </div>
          </div>

          {/* 选中宵夜时展示月度宵夜参考 */}
          {mealType === 'late_night' && (
            <div
              className="px-3 py-1.5 rounded-xl text-[10px] flex items-center justify-between tabular-nums t-card-muted"
              style={{
                color:
                  lateNightAdvice.usedNights >= lateNightAdvice.recommendedMaxNights
                    ? 'var(--t-danger)'
                    : 'var(--t-text-secondary)',
              }}
            >
              <span>
                本月宵夜 <b>{lateNightAdvice.usedNights} / {lateNightAdvice.recommendedMaxNights}</b> 次
              </span>
              <span>
                {lateNightAdvice.usedNights >= lateNightAdvice.recommendedMaxNights
                  ? '本月推荐次数已用完'
                  : `建议单次 ≤ ${lateNightAdvice.maxKcalPerNight} kcal`}
              </span>
            </div>
          )}

          {/* 2 模式分段切换：搜索寻食 / 拍照识食 */}
          <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl t-card-muted">
            {(
              [
                ['search', Search, '搜索寻食'],
                ['scan', Camera, '拍照识食'],
              ] as const
            ).map(([k, Icon, lbl]) => (
              <button
                key={k}
                type="button"
                onClick={() => {
                  setMode(k);
                  setImeTarget(null);
                  if (k !== 'search') {
                    setSelectedFood(null);
                    setSelectedFlavor(null);
                  }
                }}
                className={`py-1.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1 transition ${
                  mode === k ? 't-btn-accent' : 'opacity-65 hover:opacity-100'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{lbl}</span>
              </button>
            ))}
          </div>

          {/* 搜索寻食应用内置搜索框 + AI 按钮 */}
          {mode === 'search' && (
            <div className="flex items-center gap-1.5">
              <div
                role="textbox"
                tabIndex={0}
                onClick={() => setImeTarget({ kind: 'search' })}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') setImeTarget({ kind: 'search' });
                }}
                className="relative flex-1 t-input rounded-2xl pl-8 pr-8 py-2 text-xs min-h-[36px] flex items-center cursor-text select-none transition"
                style={
                  imeTarget?.kind === 'search'
                    ? {
                        borderColor: 'var(--t-accent)',
                        boxShadow: '0 0 0 2px color-mix(in srgb, var(--t-accent) 20%, transparent)',
                      }
                    : undefined
                }
              >
                <Search
                  className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  style={{ color: 'var(--t-text-secondary)' }}
                />
                {query ? (
                  <span className="truncate font-medium flex items-center">
                    <span>{query}</span>
                    {imeTarget?.kind === 'search' && (
                      <span
                        className="inline-block w-[1.5px] h-3.5 ml-0.5 animate-pulse"
                        style={{ background: 'var(--t-accent)' }}
                      />
                    )}
                  </span>
                ) : (
                  <span
                    className="flex items-center"
                    style={{ color: 'var(--t-text-secondary)', opacity: 0.72 }}
                  >
                    {imeTarget?.kind === 'search' && (
                      <span
                        className="inline-block w-[1.5px] h-3.5 mr-0.5 animate-pulse"
                        style={{ background: 'var(--t-accent)' }}
                      />
                    )}
                    <span>搜{MEAL_NAME_MAP[mealType]}食品</span>
                  </span>
                )}
                {query && (
                  <button
                    type="button"
                    aria-label="清空搜索"
                    onClick={(e) => {
                      e.stopPropagation();
                      updateQuery('');
                    }}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-full opacity-60 hover:opacity-100"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {query.trim() && (
                <button
                  type="button"
                  onClick={() => void handleAiFoodTrigger()}
                  disabled={isQueryingAi}
                  className="px-3.5 py-2 rounded-2xl t-btn-accent text-xs font-bold shrink-0 flex items-center gap-1 active:scale-95 transition disabled:opacity-60"
                >
                  {isQueryingAi ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>AI</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* 主体滚动区（支持顶/底弹性越界滑动回弹） */}
        <ElasticScrollView
          as="div"
          resetKey={`${mode}-${mealType}-${selectedFood?.id ?? 'list'}`}
          className="flex-1 min-h-0"
          innerClassName="p-4 space-y-3"
          onClick={() => {
            if (imeTarget?.kind === 'search') setImeTarget(null);
          }}
        >
          {mode === 'search' ? (
            <>
              {selectedFood && effectiveSelectedPer100g && selectedFoodRec ? (
                /* 选中食物克重与多口味面板 */
                <div
                  className="t-card-muted p-3.5 space-y-3"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-extrabold">{selectedFood.name}</span>
                        {selectedFood.brand && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded-md t-card opacity-75">
                            {selectedFood.brand}
                          </span>
                        )}
                        {effectiveSelectedGi && (
                          <span
                            className="text-[10px] font-bold px-1.5 py-0.5 rounded-full"
                            style={{
                              backgroundColor: GI_BADGE_META[effectiveSelectedGi].bg,
                              color: GI_BADGE_META[effectiveSelectedGi].color,
                            }}
                          >
                            {GI_BADGE_META[effectiveSelectedGi].label}
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] opacity-65 tabular-nums mt-0.5">
                        每100g：{effectiveSelectedPer100g.kcal} kcal · 蛋白{' '}
                        {effectiveSelectedPer100g.protein}g · 碳水 {effectiveSelectedPer100g.carbs}g ·
                        脂肪 {effectiveSelectedPer100g.fat}g
                      </div>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {selectedFood.origin === 'AI查询' && (
                        <button
                          type="button"
                          onClick={() =>
                            setEditingAiId(
                              editingAiId === selectedFood.id ? null : selectedFood.id
                            )
                          }
                          className="text-[11px] font-semibold px-2 py-0.5 rounded-lg t-card inline-flex items-center gap-1"
                        >
                          <PenLine className="w-3 h-3" />
                          {editingAiId === selectedFood.id ? '收起' : '调整'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedFood(null);
                          setSelectedFlavor(null);
                          setEditingAiId(null);
                        }}
                        className="text-xs opacity-60 shrink-0"
                      >
                        重选
                      </button>
                    </div>
                  </div>

                  {/* 若为 AI 查询的食品，选中后也可随时调整每100g数据 */}
                  {selectedFood.origin === 'AI查询' && editingAiId === selectedFood.id && (
                    <div className="-mx-3.5">
                      <AiFoodEditPanel
                        item={selectedFood}
                        isEditingName={
                          imeTarget?.kind === 'ai_name' && imeTarget.itemId === selectedFood.id
                        }
                        onStartEditName={() =>
                          setImeTarget({ kind: 'ai_name', itemId: selectedFood.id })
                        }
                        onUpdate={handleUpdateAiItem}
                        onDone={() => {
                          setEditingAiId(null);
                          if (imeTarget?.kind === 'ai_name') setImeTarget(null);
                        }}
                      />
                    </div>
                  )}

                  {selectedFood.flavors && selectedFood.flavors.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[11px] font-bold opacity-70">
                        选择口味（{selectedFood.flavors.length} 种）
                      </div>
                      <div className="flex gap-1.5 flex-wrap">
                        {selectedFood.flavors.map((flv) => {
                          const active = selectedFlavor?.id === flv.id;
                          const flvGi = GI_BADGE_META[resolveFoodGi(selectedFood, flv)];
                          return (
                            <button
                              key={flv.id}
                              type="button"
                              onClick={() => {
                                setSelectedFlavor(flv);
                                if (flv.defaultServingG) {
                                  setFoodGrams(String(flv.defaultServingG));
                                }
                              }}
                              className={`px-2.5 py-1.5 rounded-xl text-[11px] font-bold transition ${
                                active ? 't-btn-accent' : 't-card'
                              }`}
                            >
                              {flv.name}
                              <span className="ml-1 opacity-75 tabular-nums">
                                {flv.per100g.kcal === 0 ? '0卡' : `${flv.per100g.kcal}`}
                              </span>
                              <span
                                className="ml-1 text-[9px] opacity-85"
                                style={active ? undefined : { color: flvGi.color }}
                              >
                                {flvGi.label}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="t-pill-soft rounded-2xl px-3 py-2 flex items-center justify-between gap-2">
                    <div className="tabular-nums min-w-0">
                      <div className="text-xs font-bold">
                        综合推荐 {selectedFoodRec.recommendedGrams}g
                      </div>
                      <div className="text-[10px] opacity-75 mt-0.5">
                        当日可用 {selectedFoodRec.dailyBudgetGrams}g · 国际健康份{' '}
                        {selectedFoodRec.intlStandardGrams}g
                        {selectedFoodRec.slotCarbCapGrams !== undefined &&
                          ` · 控糖上限 ${selectedFoodRec.slotCarbCapGrams}g`}
                      </div>
                    </div>
                    {selectedFoodRec.recommendedGrams > 0 && (
                      <button
                        type="button"
                        onClick={() => setFoodGrams(String(selectedFoodRec.recommendedGrams))}
                        className="px-2.5 py-1 rounded-xl t-btn-accent text-[11px] font-bold shrink-0"
                      >
                        采用
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold">食用量</span>
                    <button
                      type="button"
                      onClick={() => setActiveNumField('foodGrams')}
                      className="flex-1 t-input rounded-xl px-3 py-2 text-base font-extrabold tabular-nums flex items-center justify-between active:scale-[0.98] transition"
                    >
                      <span>{foodGrams || '0'}</span>
                      <ChevronDown className="w-4 h-4 opacity-40" />
                    </button>
                    <span className="text-xs font-bold">g</span>
                  </div>

                  <div className="flex gap-1.5 flex-wrap tabular-nums">
                    {[
                      selectedFlavor?.defaultServingG ?? selectedFood.defaultServingG,
                      selectedFoodRec.recommendedGrams,
                      50,
                      100,
                      150,
                      200,
                    ]
                      .filter((v) => v > 0)
                      .filter((v, i, arr) => arr.indexOf(v) === i)
                      .map((g) => (
                        <button
                          key={g}
                          type="button"
                          onClick={() => setFoodGrams(String(g))}
                          className={`px-2.5 py-1 rounded-xl text-[11px] font-bold transition ${
                            Number(foodGrams) === g ? 't-btn-accent' : 't-card'
                          }`}
                        >
                          {g}g
                        </button>
                      ))}
                  </div>

                  {(() => {
                    const s = scaleNutrition(effectiveSelectedPer100g, Number(foodGrams) || 0);
                    const projectedCarb = round1(currentSlotCarb.usedG + s.carbs);
                    const willSpike = projectedCarb > currentSlotCarb.maxSafeG && s.carbs > 1;
                    return (
                      <div className="space-y-2">
                        <div className="flex justify-between text-xs font-bold tabular-nums px-1">
                          <span>{s.calories} kcal</span>
                          <span style={{ color: 'var(--t-protein)' }}>蛋白 {s.protein}g</span>
                          <span style={{ color: 'var(--t-carbs)' }}>碳水 {s.carbs}g</span>
                          <span style={{ color: 'var(--t-fat)' }}>脂肪 {s.fat}g</span>
                        </div>
                        {willSpike && (
                          <div
                            className="px-3 py-2 rounded-xl text-[11px] font-semibold flex items-start gap-1.5 tabular-nums"
                            style={{
                              backgroundColor: 'rgba(201,68,58,0.14)',
                              color: 'var(--t-danger)',
                            }}
                          >
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <span>
                              食用后本餐碳水将达到 {projectedCarb}g（建议上限 {currentSlotCarb.maxSafeG}
                              g），容易引起餐后血糖波动，建议适当减量或选择低升糖食品
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  {selectedFood.origin === 'AI查询' && !importedAiIds[selectedFood.id] && (
                    <label className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl t-card text-[11px] font-semibold cursor-pointer">
                      <span className="flex items-center gap-1.5 min-w-0">
                        <Sparkles
                          className="w-3.5 h-3.5 shrink-0"
                          style={{ color: 'var(--t-accent)' }}
                        />
                        <span className="truncate">
                          同时导入食品库 · 归类至「{getFoodLibraryCategory(selectedFood)}」
                        </span>
                      </span>
                      <input
                        type="checkbox"
                        checked={importSelectedToLib}
                        onChange={(e) => setImportSelectedToLib(e.target.checked)}
                        className="w-4 h-4 accent-current shrink-0"
                      />
                    </label>
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => addSelectedFood(false)}
                      className="py-2.5 rounded-xl t-card text-xs font-bold flex items-center justify-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" /> 加入并继续
                    </button>
                    <button
                      type="button"
                      onClick={() => addSelectedFood(true)}
                      className="py-2.5 rounded-xl t-btn-accent text-xs font-bold"
                    >
                      确认完成
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {!query.trim() && (
                    <div className="space-y-2.5">
                      {yesterdaySame.length > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            commitEntries(
                              yesterdaySame.map((item, idx) => ({
                                ...item,
                                id: `food-${Date.now()}-${idx}`,
                                date: selectedDate,
                                time: logTime || currentTimeStr,
                                source: 'template',
                              })),
                              true
                            )
                          }
                          className="w-full t-pill-soft rounded-xl px-3 py-2 flex items-center justify-between text-xs font-bold"
                        >
                          <span>复用昨日同餐（{yesterdaySame.length}项）</span>
                          <Plus className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {!(
                        mealType === 'late_night' &&
                        lateNightAdvice.usedNights >= lateNightAdvice.recommendedMaxNights
                      ) && (
                        <div
                          className="t-card-muted px-3 py-2.5 space-y-1 select-none pointer-events-none"
                          aria-label="各国每日参考套餐"
                        >
                          <div className="flex items-center justify-between text-[10px]">
                            <span className="font-bold">
                              {countryName}今日{MEAL_NAME_MAP[mealType]}参考 · {dailyRefPlan.title}
                            </span>
                            <span className="opacity-55 shrink-0">仅供参考</span>
                          </div>
                          <div className="text-[11px] opacity-85 leading-relaxed">
                            {dailyRefPlan.items.join(' + ')}
                          </div>
                          <div className="flex items-center justify-between text-[10px] opacity-60 tabular-nums">
                            <span>{dailyRefPlan.note}</span>
                            <span className="shrink-0 ml-2">
                              约 {dailyRefPlan.approxKcal} kcal · 碳水 {dailyRefPlan.approxCarbsG}g
                            </span>
                          </div>
                        </div>
                      )}

                      <div className="text-[11px] font-semibold opacity-65 pt-0.5 px-0.5">
                        {MEAL_NAME_MAP[mealType]}推荐
                      </div>
                    </div>
                  )}

                  {importTip && (
                    <div className="t-pill-soft rounded-xl px-3 py-1.5 text-[11px] font-semibold flex items-center gap-1">
                      <Check className="w-3.5 h-3.5 shrink-0" /> {importTip}
                    </div>
                  )}

                  {aiQueryError && (
                    <div
                      className="text-[11px] px-2.5 py-1.5 rounded-xl t-card-muted"
                      style={{ color: 'var(--t-danger)' }}
                    >
                      {aiQueryError}
                    </div>
                  )}

                  {combinedList.length === 0 ? (
                    <div className="py-6 text-center space-y-2.5">
                      <div className="text-xs font-semibold opacity-65">
                        当前{MEAL_NAME_MAP[mealType]}库未找到“{query.trim()}”
                      </div>
                      {mealType !== 'snack' && (
                        <div className="text-[11px] opacity-45">
                          零食与碳酸饮料独立存放于「零食」餐次
                        </div>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleAiFoodTrigger();
                        }}
                        disabled={isQueryingAi}
                        className="px-4 py-2 rounded-2xl t-btn-accent text-xs font-bold inline-flex items-center gap-1.5 active:scale-95 transition disabled:opacity-60"
                      >
                        {isQueryingAi ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )}
                        {isQueryingAi ? 'AI 查询中…' : `使用 AI 查询“${query.trim().slice(0, 10)}”`}
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      {combinedList.map((item) => {
                        const giMeta = GI_BADGE_META[resolveFoodGi(item)];
                        const isAiItem = item.origin === 'AI查询';
                        const libCat = getFoodLibraryCategory(item);
                        const isImported = Boolean(importedAiIds[item.id]);
                        const isEditingAi = editingAiId === item.id;
                        return (
                          <div key={item.id} className="t-card-muted overflow-hidden">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleSelectFoodItem(item);
                              }}
                              className="w-full flex items-center justify-between px-3 py-2.5 text-left active:scale-[0.99] transition gap-2"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span
                                    className="text-[13px] font-semibold leading-snug"
                                    style={{ color: 'var(--t-text-primary)' }}
                                  >
                                    {item.name}
                                  </span>
                                  <span
                                    className="text-[10px] px-1.5 py-0.5 rounded-full font-semibold shrink-0"
                                    style={{ backgroundColor: giMeta.bg, color: giMeta.color }}
                                  >
                                    {giMeta.label}
                                  </span>
                                  {isAiItem && (
                                    <span className="text-[10px] px-1.5 py-0.5 rounded-full t-pill-soft font-semibold shrink-0">
                                      AI分类·{libCat}
                                    </span>
                                  )}
                                  {frequentTopId === item.id && (
                                    <span className="text-[10px] px-1.5 py-0.5 rounded-full t-btn-accent font-semibold shrink-0">
                                      常吃
                                    </span>
                                  )}
                                  {item.flavors && item.flavors.length > 0 && (
                                    <span className="text-[10px] px-1.5 py-0.5 rounded-full t-pill-soft font-semibold shrink-0">
                                      {item.flavors.length}种口味
                                    </span>
                                  )}
                                  {item.brand && !item.name.includes(item.brand) && (
                                    <span
                                      className="text-[10px] shrink-0"
                                      style={{ color: 'var(--t-text-secondary)' }}
                                    >
                                      {item.brand}
                                    </span>
                                  )}
                                </div>
                                <div
                                  className="text-[11px] font-medium tabular-nums mt-0.5"
                                  style={{ color: 'var(--t-text-secondary)' }}
                                >
                                  蛋白 {item.per100g.protein}g · 碳水 {item.per100g.carbs}g · 脂肪{' '}
                                  {item.per100g.fat}g
                                  {item.servingHint ? ` · ${item.servingHint}` : ''}
                                </div>
                              </div>
                              <div className="text-right leading-tight tabular-nums shrink-0">
                                <div className="text-[13px] font-bold">
                                  {item.per100g.kcal}{' '}
                                  <span className="text-[10px] font-semibold">kcal</span>
                                </div>
                                <div
                                  className="text-[10px]"
                                  style={{ color: 'var(--t-text-secondary)' }}
                                >
                                  每 100g
                                </div>
                              </div>
                            </button>

                            {isAiItem && (
                              <div
                                className="px-3 py-1.5 flex items-center justify-between gap-2 text-[10px]"
                                style={{ borderTop: '1px solid var(--t-border)' }}
                              >
                                <span className="opacity-60 truncate">AI 查询 · 仅供参考</span>
                                <div className="flex items-center gap-1.5 shrink-0">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setEditingAiId(isEditingAi ? null : item.id);
                                      if (isEditingAi && imeTarget?.kind === 'ai_name') {
                                        setImeTarget(null);
                                      }
                                    }}
                                    className={`px-2 py-1 rounded-lg font-bold inline-flex items-center gap-1 ${
                                      isEditingAi ? 't-pill-soft' : 't-card'
                                    }`}
                                  >
                                    <PenLine className="w-3 h-3" />
                                    {isEditingAi ? '收起' : '调整数据'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isImported}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleImportAiFood(item);
                                    }}
                                    className={`px-2 py-1 rounded-lg font-bold inline-flex items-center gap-1 ${
                                      isImported ? 't-pill-soft' : 't-btn-accent'
                                    }`}
                                  >
                                    {isImported ? (
                                      <>
                                        <Check className="w-3 h-3" /> 已导入
                                      </>
                                    ) : (
                                      <>
                                        <Plus className="w-3 h-3" /> 导入「{libCat}」
                                      </>
                                    )}
                                  </button>
                                </div>
                              </div>
                            )}

                            {isAiItem && isEditingAi && (
                              <AiFoodEditPanel
                                item={item}
                                isEditingName={
                                  imeTarget?.kind === 'ai_name' && imeTarget.itemId === item.id
                                }
                                onStartEditName={() =>
                                  setImeTarget({ kind: 'ai_name', itemId: item.id })
                                }
                                onUpdate={handleUpdateAiItem}
                                onDone={() => {
                                  setEditingAiId(null);
                                  if (imeTarget?.kind === 'ai_name') setImeTarget(null);
                                }}
                              />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </>
              )}
            </>
          ) : (
            /* ============ 拍照识食模式 ============ */
            <div className="space-y-3" onClick={(e) => e.stopPropagation()}>
              <input
                ref={camRef}
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handlePhoto(f);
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
                  if (f) void handlePhoto(f);
                  e.target.value = '';
                }}
              />

              <div className="grid grid-cols-4 gap-1.5 text-xs font-bold">
                {(
                  [
                    ['auto', '自动'],
                    ['nutrition_label', '成分表'],
                    ['packaged_snack', '零食'],
                    ['fresh_food', '餐食'],
                  ] as Array<[PhotoScanMode, string]>
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => {
                      setScanMode(k);
                      setScanResult(null);
                    }}
                    className={`py-2 rounded-xl transition ${
                      scanMode === k ? 't-btn-accent' : 't-card-muted opacity-75'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    if (hasApiKey && !hasVisionCapability) {
                      setVisionUnsupportedHit(true);
                      return;
                    }
                    camRef.current?.click();
                  }}
                  disabled={isAnalyzing}
                  className="py-3.5 rounded-2xl t-btn-accent text-xs font-bold flex items-center justify-center gap-1.5 active:scale-[0.98] transition"
                >
                  {isAnalyzing ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Camera className="w-4 h-4" />
                  )}
                  拍照识别
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (hasApiKey && !hasVisionCapability) {
                      setVisionUnsupportedHit(true);
                      return;
                    }
                    albumRef.current?.click();
                  }}
                  disabled={isAnalyzing}
                  className="py-3.5 rounded-2xl t-card-muted text-xs font-bold flex items-center justify-center gap-1.5 active:scale-[0.98] transition"
                >
                  <ImageIcon className="w-4 h-4" /> 相册选图
                </button>
              </div>

              {!hasApiKey && !scanResult && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenSettings();
                  }}
                  className="w-full py-2.5 px-3.5 rounded-2xl t-card-muted text-xs font-semibold flex items-center justify-between active:scale-[0.99] transition"
                >
                  <span className="flex items-center gap-1.5 opacity-80">
                    <Settings className="w-3.5 h-3.5" /> 尚未配置多模态 AI 模型
                  </span>
                  <span className="font-bold t-pill-soft px-2.5 py-0.5 rounded-full text-[11px]">
                    前往添加
                  </span>
                </button>
              )}

              {hasApiKey && (!hasVisionCapability || visionUnsupportedHit) && !scanResult && (
                <div className="t-card-muted rounded-2xl p-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0">
                      <AlertTriangle
                        className="w-4 h-4 shrink-0 mt-0.5"
                        style={{ color: 'var(--t-danger)' }}
                      />
                      <div className="min-w-0 space-y-0.5">
                        <div className="text-xs font-bold">
                          当前模型「{activeModel?.name}」不具备视觉识图能力
                        </div>
                        <div
                          className="text-[11px] leading-relaxed"
                          style={{ color: 'var(--t-text-secondary)' }}
                        >
                          该模型仅支持文本推理，无法识别食物或配料表图片。请前往「多模态AI配置」更换支持视觉识图的模型（如 GPT-4o、Gemini、Claude、Qwen-VL 或 GLM-4V）。
                        </div>
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenSettings();
                    }}
                    className="w-full py-2 rounded-xl t-btn-accent text-xs font-bold active:scale-[0.98] transition"
                  >
                    前往更换多模态模型
                  </button>
                </div>
              )}

              {scanError && (
                <div
                  className="text-xs px-3 py-2 rounded-xl t-card-muted"
                  style={{ color: 'var(--t-danger)' }}
                >
                  {scanError}
                </div>
              )}

              {previewUrl && isAnalyzing && (
                <div className="relative rounded-2xl overflow-hidden h-32">
                  <img src={previewUrl} alt="识别" className="w-full h-32 object-cover" />
                  <div className="absolute inset-0 bg-black/55 flex items-center justify-center text-white text-xs gap-2">
                    <Loader2 className="w-5 h-5 animate-spin" /> 识别中
                  </div>
                </div>
              )}

              {scanResult && scanRec && (
                <div className="t-card-muted p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="inline-flex items-center gap-1 font-bold t-pill-soft px-2 py-0.5 rounded-full">
                      <CheckCircle2 className="w-3 h-3" /> {scanResult.sourceLabel}
                    </span>
                    <button
                      type="button"
                      onClick={() => setScanResult(null)}
                      className="opacity-60"
                    >
                      重拍
                    </button>
                  </div>

                  {/* 拍照识别名称使用应用内置键盘编辑 */}
                  <button
                    type="button"
                    onClick={() => setImeTarget({ kind: 'scan_name' })}
                    className="w-full t-input rounded-xl px-3 py-2 text-xs font-bold flex items-center justify-between text-left"
                    style={
                      imeTarget?.kind === 'scan_name'
                        ? {
                            borderColor: 'var(--t-accent)',
                            boxShadow:
                              '0 0 0 2px color-mix(in srgb, var(--t-accent) 20%, transparent)',
                          }
                        : undefined
                    }
                  >
                    <span className="truncate flex items-center">
                      <span>{scanName || '点击修改食品名称'}</span>
                      {imeTarget?.kind === 'scan_name' && (
                        <span
                          className="inline-block w-[1.5px] h-3.5 ml-0.5 animate-pulse"
                          style={{ background: 'var(--t-accent)' }}
                        />
                      )}
                    </span>
                    <PenLine className="w-3.5 h-3.5 opacity-55 shrink-0" />
                  </button>

                  <div className="grid grid-cols-4 gap-1.5 text-center tabular-nums">
                    {(
                      [
                        ['kcal', '千卡', 'scan_kcal'],
                        ['protein', '蛋白', 'scan_protein'],
                        ['carbs', '碳水', 'scan_carbs'],
                        ['fat', '脂肪', 'scan_fat'],
                      ] as const
                    ).map(([k, lbl, fieldKey]) => (
                      <button
                        key={k}
                        type="button"
                        onClick={() => setActiveNumField(fieldKey)}
                        className="block text-center"
                      >
                        <span className="text-[10px] block mb-0.5 opacity-60">{lbl}</span>
                        <div className="w-full t-input rounded-lg px-1 py-1.5 text-xs font-bold text-center active:scale-95 transition">
                          {editablePer100g[k]}
                        </div>
                      </button>
                    ))}
                  </div>

                  <div className="t-pill-soft rounded-2xl p-3 space-y-2 tabular-nums">
                    <div className="flex items-center justify-between text-xs">
                      <span>
                        拍照估算 <b>{scanResult.estimatedGrams}g</b>
                      </span>
                      <button
                        type="button"
                        onClick={() => setScanGrams(String(scanResult.estimatedGrams))}
                        className="text-[11px] font-bold opacity-80"
                      >
                        使用估算量
                      </button>
                    </div>
                    <div
                      className="pt-2 flex items-center justify-between gap-2"
                      style={{ borderTop: '1px solid var(--t-border)' }}
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold">
                          综合推荐 {scanRec.recommendedGrams}g
                        </div>
                        <div className="text-[10px] opacity-75 mt-0.5">
                          当日可用 {scanRec.dailyBudgetGrams}g · 国际健康份{' '}
                          {scanRec.intlStandardGrams}g
                          {scanRec.slotCarbCapGrams !== undefined &&
                            ` · 控糖上限 ${scanRec.slotCarbCapGrams}g`}
                        </div>
                      </div>
                      {scanRec.recommendedGrams > 0 && (
                        <button
                          type="button"
                          onClick={() => setScanGrams(String(scanRec.recommendedGrams))}
                          className="px-2.5 py-1 rounded-xl t-btn-accent text-[11px] font-bold shrink-0"
                        >
                          采用推荐
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold">实际食用</span>
                    <button
                      type="button"
                      onClick={() => setActiveNumField('scanGrams')}
                      className="flex-1 t-input rounded-xl px-3 py-2 text-sm font-extrabold tabular-nums flex items-center justify-between active:scale-[0.98] transition"
                    >
                      <span>{scanGrams || '0'}</span>
                      <ChevronDown className="w-4 h-4 opacity-40" />
                    </button>
                    <span className="text-xs font-bold">g</span>
                  </div>

                  {(() => {
                    const s = scaleNutrition(editablePer100g, Number(scanGrams) || 0);
                    const projectedCarb = round1(currentSlotCarb.usedG + s.carbs);
                    return (
                      <div className="space-y-1.5">
                        <div className="flex justify-between text-xs font-bold tabular-nums px-1">
                          <span>{s.calories} kcal</span>
                          <span style={{ color: 'var(--t-protein)' }}>蛋白 {s.protein}g</span>
                          <span style={{ color: 'var(--t-carbs)' }}>碳水 {s.carbs}g</span>
                          <span style={{ color: 'var(--t-fat)' }}>脂肪 {s.fat}g</span>
                        </div>
                        {projectedCarb > currentSlotCarb.maxSafeG && s.carbs > 1 && (
                          <div
                            className="px-2.5 py-1.5 rounded-xl text-[11px] font-semibold flex items-center gap-1.5 tabular-nums"
                            style={{
                              backgroundColor: 'rgba(201,68,58,0.14)',
                              color: 'var(--t-danger)',
                            }}
                          >
                            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                            <span>
                              将超出本餐碳水建议上限（{projectedCarb} / {currentSlotCarb.maxSafeG}
                              g），建议采用推荐食用量以平稳餐后血糖
                            </span>
                          </div>
                        )}
                      </div>
                    );
                  })()}

                  <label className="flex items-center gap-1.5 text-[11px]">
                    <input
                      type="checkbox"
                      checked={saveToLib}
                      onChange={(e) => setSaveToLib(e.target.checked)}
                    />
                    同步保存到食品库
                  </label>

                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => addScannedFood(false)}
                      className="py-2 rounded-xl t-card text-xs font-bold"
                    >
                      加入并继续
                    </button>
                    <button
                      type="button"
                      onClick={() => addScannedFood(true)}
                      className="py-2 rounded-xl t-btn-accent text-xs font-bold"
                    >
                      确认完成
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </ElasticScrollView>

        {/* 应用内置自研液态玻璃键盘（全键/9键/手写/中英/123） */}
        <AppImeKeyboard
          isOpen={imeTarget !== null}
          value={imeValue}
          onChange={handleImeChange}
          onClose={() => setImeTarget(null)}
          onSubmit={
            imeTarget?.kind === 'search'
              ? () => {
                  setImeTarget(null);
                  if (query.trim() && combinedList.length === 0) {
                    void handleAiFoodTrigger();
                  }
                }
              : () => setImeTarget(null)
          }
          submitLabel={imeTarget?.kind === 'search' ? '搜索' : '完成'}
          foods={scopedPool}
          visionSettings={visionSettings}
        />
      </div>

      {/* 未配置大模型 API 弹窗 */}
      <AiConfigPromptModal
        isOpen={showAiConfigPrompt}
        onCancel={() => setShowAiConfigPrompt(false)}
        onGoConfigure={() => {
          setShowAiConfigPrompt(false);
          onClose();
          onOpenSettings();
        }}
      />

      {/* 自定义液态玻璃时间选择器 */}
      <TimePickerModal
        isOpen={timePickerOpen}
        initialTime={frozenPickerTime}
        onConfirm={(next) => {
          setLogTime(next);
          setIsCustomTime(true);
          setTimePickerOpen(false);
        }}
        onCancel={() => setTimePickerOpen(false)}
      />

      {/* 应用内置液态玻璃数值键盘 */}
      <MetricInputModal
        config={(() => {
          switch (activeNumField) {
            case 'foodGrams':
              return {
                key: 'diet-food-grams',
                label: '食用量',
                unit: 'g',
                mode: 'keypad',
                value: Number(foodGrams) || 0,
                min: 1,
                max: 3000,
                step: 10,
                allowDecimal: false,
                optional: false,
                defaultFallback: 100,
                recommendedValue:
                  selectedFoodRec && selectedFoodRec.recommendedGrams > 0
                    ? selectedFoodRec.recommendedGrams
                    : undefined,
              } satisfies MetricFieldConfig;
            case 'scanGrams':
              return {
                key: 'diet-scan-grams',
                label: '实际食用量',
                unit: 'g',
                mode: 'keypad',
                value: Number(scanGrams) || 0,
                min: 1,
                max: 3000,
                step: 10,
                allowDecimal: false,
                optional: false,
                defaultFallback: 100,
                recommendedValue:
                  scanRec && scanRec.recommendedGrams > 0 ? scanRec.recommendedGrams : undefined,
              } satisfies MetricFieldConfig;
            case 'scan_kcal':
              return {
                key: 'diet-scan-kcal',
                label: '每100g 热量',
                unit: 'kcal',
                mode: 'keypad',
                value: editablePer100g.kcal,
                min: 0,
                max: 999,
                step: 10,
                allowDecimal: true,
                optional: false,
                defaultFallback: 0,
              } satisfies MetricFieldConfig;
            case 'scan_protein':
            case 'scan_carbs':
            case 'scan_fat': {
              const prop = activeNumField.replace('scan_', '') as 'protein' | 'carbs' | 'fat';
              const labelMap = {
                protein: '每100g 蛋白',
                carbs: '每100g 碳水',
                fat: '每100g 脂肪',
              };
              return {
                key: `diet-${activeNumField}`,
                label: labelMap[prop],
                unit: 'g',
                mode: 'keypad',
                value: editablePer100g[prop],
                min: 0,
                max: 100,
                step: 1,
                allowDecimal: true,
                optional: false,
                defaultFallback: 0,
              } satisfies MetricFieldConfig;
            }
            default:
              return null;
          }
        })()}
        onConfirm={(val) => {
          switch (activeNumField) {
            case 'foodGrams':
              if (val !== undefined) setFoodGrams(String(val));
              break;
            case 'scanGrams':
              if (val !== undefined) setScanGrams(String(val));
              break;
            case 'scan_kcal':
              if (val !== undefined) setEditablePer100g((p) => ({ ...p, kcal: val }));
              break;
            case 'scan_protein':
              if (val !== undefined) setEditablePer100g((p) => ({ ...p, protein: val }));
              break;
            case 'scan_carbs':
              if (val !== undefined) setEditablePer100g((p) => ({ ...p, carbs: val }));
              break;
            case 'scan_fat':
              if (val !== undefined) setEditablePer100g((p) => ({ ...p, fat: val }));
              break;
          }
        }}
        onClose={() => setActiveNumField(null)}
      />
    </div>
  );
};
