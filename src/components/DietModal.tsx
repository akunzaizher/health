import React, { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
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
  ScanBarcode,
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
  groupFoodsByBrand,
  isFoodItemSnack,
  resolveFoodBrand,
  resolveFoodGi,
  stripBrandPrefixFromName,
} from '../data/foodDatabase';
import { getCountryClockInfo, resolveMealTypeForTimeStr } from '../data/countries';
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
  lookupFoodByBarcode,
  searchFoodNutritionWithAI,
} from '../services/visionService';
import { TimePickerModal } from './TimePickerModal';
import { MetricInputModal, type MetricFieldConfig } from './MetricInputModal';
import { SegmentedControl } from './SegmentedControl';
import { AppImeKeyboard } from './AppImeKeyboard';
import { AiConfigPromptModal } from './AiConfigPromptModal';
import { AiFoodEditPanel } from './AiFoodEditPanel';
import { BrandEntityBadgeIcon } from './FoodBrandIcons';
import { ElasticScrollView } from './ElasticScrollView';
import { smartScrollExpandedIntoView } from '../utils/smartExpandScroll';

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
];

const MEAL_NAME_MAP: Record<MealType, string> = {
  breakfast: '早餐',
  lunch: '午餐',
  dinner: '晚餐',
  late_night: '宵夜',
  snack: '零食',
};

function normalizeActiveMealType(mt: MealType): MealType {
  return mt === 'snack' ? 'lunch' : mt;
}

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
  const [mealType, setMealType] = useState<MealType>(() => normalizeActiveMealType(initialMealType));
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
      setMealType(normalizeActiveMealType(initialMealType));
      setRefreshSeed((s) => s + 1);
      setIsCustomTime(false);
      setLogTime(getCountryClockInfo(countryCode, new Date()).timeStr);
      setVisionUnsupportedHit(false);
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
  const deferredQuery = useDeferredValue(query);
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
  const [expandedSearchBrand, setExpandedSearchBrand] = useState<string | null>(null);
  const [searchBrandUserToggled, setSearchBrandUserToggled] = useState(false);
  const searchScrollRef = useRef<HTMLDivElement | null>(null);
  const searchBrandNodeMapRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const pendingSearchScrollRef = useRef<{ brand: string; prevOffsetTop: number | null } | null>(null);

  useLayoutEffect(() => {
    const pending = pendingSearchScrollRef.current;
    if (!pending) return;
    pendingSearchScrollRef.current = null;

    return smartScrollExpandedIntoView(
      searchScrollRef.current,
      searchBrandNodeMapRef.current.get(pending.brand) ?? null,
      pending.prevOffsetTop,
      10
    );
  }, [expandedSearchBrand, searchBrandUserToggled]);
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
  const [portionMult, setPortionMult] = useState<number>(1);
  const [saveToLib, setSaveToLib] = useState(false);

  // 包装食品条形码 0-Token 扫描状态
  const [barcodePanelOpen, setBarcodePanelOpen] = useState(false);
  const [barcodeInput, setBarcodeInput] = useState('');
  const [barcodeLoading, setBarcodeLoading] = useState(false);
  const [barcodeError, setBarcodeError] = useState<string | null>(null);
  const [cameraScanning, setCameraScanning] = useState(false);
  const barcodeVideoRef = useRef<HTMLVideoElement | null>(null);
  const barcodeStreamRef = useRef<MediaStream | null>(null);
  const barcodeRafRef = useRef<number | null>(null);

  const stopBarcodeCamera = () => {
    if (barcodeRafRef.current !== null) {
      cancelAnimationFrame(barcodeRafRef.current);
      barcodeRafRef.current = null;
    }
    if (barcodeStreamRef.current) {
      barcodeStreamRef.current.getTracks().forEach((t) => t.stop());
      barcodeStreamRef.current = null;
    }
    setCameraScanning(false);
  };

  useEffect(() => {
    if (!isOpen || !barcodePanelOpen) {
      stopBarcodeCamera();
    }
    return () => {
      stopBarcodeCamera();
    };
  }, [isOpen, barcodePanelOpen]);

  const [activeNumField, setActiveNumField] = useState<DietNumField | null>(null);

  const activeModel = getActiveVisionModel(visionSettings);
  const hasApiKey = Boolean(activeModel?.apiKey.trim());
  const [visionUnsupportedHit, setVisionUnsupportedHit] = useState(false);

  useEffect(() => {
    setVisionUnsupportedHit(false);
  }, [activeModel?.id, activeModel?.model, activeModel?.endpoint]);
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
    const q = deferredQuery.trim();
    if (!q) return dynamicSuggestions.map((d) => d.item);
    return fuzzySearchFoods(q, scopedPool);
  }, [dynamicSuggestions, scopedPool, deferredQuery]);

  const frequentTopId =
    !deferredQuery.trim() && dynamicSuggestions[0]?.isFrequent ? dynamicSuggestions[0].item.id : null;

  const combinedList = useMemo(() => {
    if (!deferredQuery.trim()) return localMatches;
    const seen = new Set(localMatches.map((x) => x.name.toLowerCase()));
    const aiExtra = aiSearchResults.filter((x) => {
      const k = x.name.toLowerCase();
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
    return [...localMatches, ...aiExtra];
  }, [localMatches, aiSearchResults, deferredQuery]);

  const searchDisplayEntries = useMemo(() => {
    if (!deferredQuery.trim()) {
      return combinedList.map((item) => ({ kind: 'single' as const, item }));
    }
    return groupFoodsByBrand(combinedList, {
      minGroupSize: 1,
      preserveOrder: true,
    }).slice(0, 80);
  }, [combinedList, deferredQuery]);

  const singleMatchedSearchBrand = useMemo(() => {
    if (!deferredQuery.trim()) return null;
    const groups = searchDisplayEntries.filter((e) => e.kind === 'brand_group');
    return groups.length === 1 && groups[0].kind === 'brand_group' ? groups[0].brand : null;
  }, [searchDisplayEntries, deferredQuery]);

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
      isFoodItemSnack(selectedFood),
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
      scanResult.detectedKind === 'packaged_snack' || scanMode === 'packaged_snack',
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
    setExpandedSearchBrand(null);
    setSearchBrandUserToggled(false);
    setImportSelectedToLib(false);
    setAiSearchResults([]);
    setEditingAiId(null);
    setAiQueryError(null);
  };

  const handleChangeMeal = (nextMeal: MealType) => {
    setMealType(normalizeActiveMealType(nextMeal));
    setRefreshSeed((s) => s + 1);
    setAiSearchResults([]);
    setEditingAiId(null);
    setAiQueryError(null);
    setSelectedFood(null);
    setSelectedFlavor(null);
    setExpandedSearchBrand(null);
    setSearchBrandUserToggled(false);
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

  const persistFoodToLocalL1 = (item: FoodItem, originLabel: string) => {
    const key = item.name.trim().toLowerCase();
    const exists = customFoods.some(
      (cf) =>
        cf.name.trim().toLowerCase() === key ||
        (item.barcode && cf.barcode && cf.barcode === item.barcode)
    );
    if (exists) return;
    const libCat = getFoodLibraryCategory(item);
    onSaveCustomFood({
      ...item,
      id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      origin: originLabel,
      libraryCategory: libCat,
      giLevel: resolveFoodGi(item),
    });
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
      const res = await searchFoodNutritionWithAI(q, 'all', visionSettings);
      if (res.length === 0) {
        setAiQueryError('未查到该食品数据');
      } else {
        // L2/L3 查得结果自动沉淀回写至 L1 本地食品库，后续 0 Token 命中
        const autoImported: Record<string, boolean> = {};
        for (const item of res) {
          const originLabel =
            item.origin === '全球库' || item.origin === 'USDA库' ? item.origin : 'AI导入';
          persistFoodToLocalL1(item, originLabel);
          autoImported[item.id] = true;
        }
        setImportedAiIds((prev) => ({ ...prev, ...autoImported }));
      }
      setAiSearchResults(res);
    } catch (err) {
      setAiQueryError(err instanceof Error ? err.message : 'AI 查询失败');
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
    setPortionMult(1);
    setScanGrams(String(Math.max(1, Math.round(res.estimatedGrams || 100))));
  };

  const applyPortionMultiplier = (mult: number) => {
    if (!scanResult) return;
    const clamped = Math.max(0.25, Math.min(2, Math.round(mult * 20) / 20));
    setPortionMult(clamped);
    const nextG = Math.max(5, Math.round((scanResult.estimatedGrams * clamped) / 5) * 5);
    setScanGrams(String(nextG));
  };

  const handleBarcodeLookup = async (rawCode: string) => {
    const clean = rawCode.replace(/\D/g, '').trim();
    if (clean.length < 6) {
      setBarcodeError('请输入有效条形码');
      return;
    }
    setBarcodeError(null);
    setBarcodeLoading(true);
    try {
      const hit = await lookupFoodByBarcode(clean, customFoods);
      if (!hit) {
        setBarcodeError('未查到该条码商品');
        return;
      }
      persistFoodToLocalL1(hit, '条码库');
      stopBarcodeCamera();
      setBarcodePanelOpen(false);
      setBarcodeInput('');
      applyPhotoResult({
        detectedKind: hit.isSnack ? 'packaged_snack' : 'nutrition_label',
        name: hit.name,
        brand: hit.brand,
        per100g: hit.per100g,
        estimatedGrams: hit.defaultServingG,
        sourceLabel: '条形码直查',
        lookupUsed: true,
        confidence: 'high',
      });
    } catch {
      setBarcodeError('条码查询失败');
    } finally {
      setBarcodeLoading(false);
    }
  };

  const startLiveBarcodeScan = async () => {
    setBarcodeError(null);
    type BarcodeDetectorCtor = new (opts?: { formats?: string[] }) => {
      detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>>;
    };
    const Detector = (window as unknown as { BarcodeDetector?: BarcodeDetectorCtor })
      .BarcodeDetector;
    if (!Detector || !navigator.mediaDevices?.getUserMedia) {
      setBarcodeError('当前浏览器不支持摄像头实时扫码，请手动输入条码');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' } },
        audio: false,
      });
      barcodeStreamRef.current = stream;
      setCameraScanning(true);
      const detector = new Detector({
        formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128'],
      });
      requestAnimationFrame(() => {
        const video = barcodeVideoRef.current;
        if (!video) return;
        video.srcObject = stream;
        void video.play().catch(() => undefined);
        const tick = async () => {
          if (!barcodeStreamRef.current || !barcodeVideoRef.current) return;
          if (barcodeVideoRef.current.readyState >= 2) {
            try {
              const codes = await detector.detect(barcodeVideoRef.current);
              const val = codes[0]?.rawValue?.trim();
              if (val) {
                setBarcodeInput(val);
                stopBarcodeCamera();
                void handleBarcodeLookup(val);
                return;
              }
            } catch {
              // ignore single frame error
            }
          }
          barcodeRafRef.current = requestAnimationFrame(() => void tick());
        };
        barcodeRafRef.current = requestAnimationFrame(() => void tick());
      });
    } catch {
      stopBarcodeCamera();
      setBarcodeError('无法访问摄像头，请手动输入条码');
    }
  };

  const handlePhoto = async (file: File) => {
    setScanError(null);
    setVisionUnsupportedHit(false);
    setIsAnalyzing(true);
    try {
      // 端侧统一缩放至长边 <= 768px、JPEG 75%，并由 Canvas 自动剥离 EXIF 隐私信息
      const dataUrl = await compressImageToDataUrl(file, 768, 0.75);
      setPreviewUrl(dataUrl);
      const res = await analyzeFoodPhoto(dataUrl, scanMode, visionSettings, customFoods);
      applyPhotoResult(res);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '识别失败';
      if (msg === 'NO_VISION_SUPPORT') {
        setVisionUnsupportedHit(true);
      } else {
        setScanError(msg === 'NO_API_KEY' ? '尚未配置多模态 AI 模型' : msg);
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

    const entryIsSnack = isFoodItemSnack(selectedFood);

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
          isSnack: entryIsSnack || undefined,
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
    const scannedIsSnack =
      scanResult.detectedKind === 'packaged_snack' || scanMode === 'packaged_snack';
    const source: FoodLogEntry['source'] =
      scanResult.detectedKind === 'nutrition_label'
        ? 'label_scan'
        : scannedIsSnack
          ? 'snack_photo'
          : 'food_photo';

    if (saveToLib) {
      onSaveCustomFood({
        id: `custom-${Date.now()}`,
        name: scanName.trim() || scanResult.name,
        category: scannedIsSnack ? '包装零食' : '快餐外食',
        mealScopes: scannedIsSnack ? ['snack'] : ['breakfast', 'lunch', 'dinner', 'late_night'],
        per100g: editablePer100g,
        defaultServingG: g,
        intlHealthyServingG: scanRec?.intlStandardGrams ?? g,
        isSnack: scannedIsSnack,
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
          isSnack: scannedIsSnack || undefined,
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
          <SegmentedControl<MealType>
            options={MEAL_OPTIONS}
            value={mealType}
            onChange={handleChangeMeal}
            surface="muted"
            fullWidth
            radiusClass="rounded-xl"
            thumbRadiusClass="rounded-lg"
            className="p-0.5 gap-1"
            itemClassName="py-1.5 text-xs font-bold"
            inactiveClassName="opacity-65 hover:opacity-100"
            ariaLabel="餐次选择"
          />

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
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 font-bold min-w-0 truncate">
                {currentSlotCarb.isOver ? (
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                ) : (
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                )}
                {currentSlotCarb.label}碳水 {currentSlotCarb.usedG} / {currentSlotCarb.maxSafeG}g
                <span className="text-[10px] font-normal opacity-70">{currentSlotCarb.timeRange}</span>
              </span>
              <span className="font-bold shrink-0">
                {currentSlotCarb.isOver
                  ? `超出 ${round1(currentSlotCarb.usedG - currentSlotCarb.maxSafeG)}g`
                  : `余 ${currentSlotCarb.remainingSafeG}g`}
              </span>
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
          <SegmentedControl<'search' | 'scan'>
            options={[
              {
                value: 'search',
                label: (
                  <span className="inline-flex items-center gap-1">
                    <Search className="w-3.5 h-3.5" />
                    <span>搜索寻食</span>
                  </span>
                ),
              },
              {
                value: 'scan',
                label: (
                  <span className="inline-flex items-center gap-1">
                    <Camera className="w-3.5 h-3.5" />
                    <span>拍照识食</span>
                  </span>
                ),
              },
            ]}
            value={mode}
            onChange={(k) => {
              setMode(k);
              setImeTarget(null);
              if (k !== 'search') {
                setSelectedFood(null);
                setSelectedFlavor(null);
              }
            }}
            surface="muted"
            fullWidth
            radiusClass="rounded-2xl"
            thumbRadiusClass="rounded-xl"
            className="p-1 gap-1"
            itemClassName="py-1.5 text-xs font-bold"
            inactiveClassName="opacity-65 hover:opacity-100"
            ariaLabel="记录方式"
          />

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
                    <span>搜{MEAL_NAME_MAP[mealType]}食品或零食</span>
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
          scrollerRef={searchScrollRef}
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
                        {isFoodItemSnack(selectedFood) && (
                          <span
                            className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full shrink-0"
                            style={{
                              backgroundColor: 'color-mix(in srgb, var(--t-carbs) 16%, transparent)',
                              color: 'var(--t-carbs)',
                            }}
                          >
                            零食
                          </span>
                        )}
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
                      <div className="text-[10px] opacity-75 mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5">
                        <span>
                          常见一份 {selectedFlavor?.defaultServingG ?? selectedFood.defaultServingG}g
                        </span>
                        <span>标准参考份 {selectedFoodRec.intlStandardGrams}g</span>
                        <span>当日可用 {selectedFoodRec.dailyBudgetGrams}g</span>
                        {selectedFoodRec.slotCarbCapGrams !== undefined && (
                          <span>控糖上限 {selectedFoodRec.slotCarbCapGrams}g</span>
                        )}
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
                      selectedFoodRec.intlStandardGrams,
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
                              本餐碳水将达 {projectedCarb}g（上限 {currentSlotCarb.maxSafeG}g）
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
                          <div className="flex items-center justify-between text-[10px] tabular-nums">
                            <span className="font-bold truncate">
                              {countryName}今日{MEAL_NAME_MAP[mealType]}参考 · {dailyRefPlan.title}
                            </span>
                            <span className="opacity-60 shrink-0 ml-2">
                              约 {dailyRefPlan.approxKcal} kcal · 碳水 {dailyRefPlan.approxCarbsG}g
                            </span>
                          </div>
                          <div className="text-[11px] opacity-85 leading-relaxed">
                            {dailyRefPlan.items.join(' + ')}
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
                      {searchDisplayEntries.map((entry) => {
                        const renderSearchItem = (item: FoodItem, groupedBrand?: string) => {
                          const giMeta = GI_BADGE_META[resolveFoodGi(item)];
                          const isAiItem = item.origin === 'AI查询';
                          const libCat = getFoodLibraryCategory(item);
                          const brand = resolveFoodBrand(item);
                          const displayName = groupedBrand
                            ? stripBrandPrefixFromName(item.name, groupedBrand)
                            : item.name;
                          const isImported = Boolean(importedAiIds[item.id]);
                          const isEditingAi = editingAiId === item.id;
                          return (
                            <div
                              key={item.id}
                              className={
                                groupedBrand
                                  ? 't-card rounded-xl overflow-hidden'
                                  : 't-card-muted overflow-hidden'
                              }
                            >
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
                                      {displayName}
                                    </span>
                                    <span
                                      className="text-[10px] px-1.5 py-0.5 rounded-full font-semibold shrink-0"
                                      style={{ backgroundColor: giMeta.bg, color: giMeta.color }}
                                    >
                                      {giMeta.label}
                                    </span>
                                    {isFoodItemSnack(item) && (
                                      <span
                                        className="text-[10px] px-1.5 py-0.5 rounded-full font-semibold shrink-0"
                                        style={{
                                          backgroundColor:
                                            'color-mix(in srgb, var(--t-carbs) 16%, transparent)',
                                          color: 'var(--t-carbs)',
                                        }}
                                      >
                                        零食
                                      </span>
                                    )}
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
                                    {!groupedBrand && brand && !item.name.includes(brand) && (
                                      <span
                                        className="text-[10px] shrink-0"
                                        style={{ color: 'var(--t-text-secondary)' }}
                                      >
                                        {brand}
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
                                  <span className="opacity-60 truncate">AI 查询</span>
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
                                        isEditingAi ? 't-pill-soft' : 't-card-muted'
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
                        };

                        if (entry.kind === 'single') {
                          return renderSearchItem(entry.item);
                        }

                        const isOpenBrand = searchBrandUserToggled
                          ? expandedSearchBrand === entry.brand
                          : entry.brand === singleMatchedSearchBrand;
                        const kcalText =
                          entry.minKcal === entry.maxKcal
                            ? `${entry.minKcal} kcal`
                            : `${entry.minKcal}–${entry.maxKcal} kcal`;

                        return (
                          <div
                            key={`search-brand-${entry.brand}`}
                            ref={(node) => {
                              if (node) {
                                searchBrandNodeMapRef.current.set(entry.brand, node);
                              } else {
                                searchBrandNodeMapRef.current.delete(entry.brand);
                              }
                            }}
                            className="t-card-muted overflow-hidden"
                          >
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                if (!isOpenBrand) {
                                  const scroller = searchScrollRef.current;
                                  const node = searchBrandNodeMapRef.current.get(entry.brand);
                                  const prevOffsetTop =
                                    scroller && node
                                      ? node.getBoundingClientRect().top -
                                        scroller.getBoundingClientRect().top
                                      : null;
                                  pendingSearchScrollRef.current = {
                                    brand: entry.brand,
                                    prevOffsetTop,
                                  };
                                }
                                setSearchBrandUserToggled(true);
                                setExpandedSearchBrand(isOpenBrand ? null : entry.brand);
                              }}
                              className="w-full px-3 py-2.5 flex items-center justify-between text-left gap-2 active:scale-[0.99] transition"
                            >
                              <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                                <BrandEntityBadgeIcon kind={entry.brandKind} />
                                <span
                                  className="text-[13px] font-bold leading-snug"
                                  style={{ color: 'var(--t-text-primary)' }}
                                >
                                  {entry.brand}
                                </span>
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full t-pill-soft shrink-0 tabular-nums">
                                  {entry.items.length} 款
                                </span>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0 tabular-nums">
                                <div className="text-right leading-tight">
                                  <div className="text-[12px] font-bold">{kcalText}</div>
                                  <div
                                    className="text-[10px]"
                                    style={{ color: 'var(--t-text-secondary)' }}
                                  >
                                    每 100g
                                  </div>
                                </div>
                                <ChevronDown
                                  className={`w-4 h-4 transition ${isOpenBrand ? 'rotate-180' : ''}`}
                                  style={{ color: 'var(--t-text-secondary)' }}
                                />
                              </div>
                            </button>

                            {isOpenBrand && (
                              <div
                                className="px-2 pb-2 pt-1.5 space-y-1.5"
                                style={{ borderTop: '1px solid var(--t-border)' }}
                              >
                                {entry.items.map((subItem) => renderSearchItem(subItem, entry.brand))}
                              </div>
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

              <SegmentedControl<PhotoScanMode>
                options={[
                  { value: 'auto', label: '自动' },
                  { value: 'nutrition_label', label: '成分表' },
                  { value: 'packaged_snack', label: '零食' },
                  { value: 'fresh_food', label: '餐食' },
                ]}
                value={scanMode}
                onChange={(k) => {
                  setScanMode(k);
                  setScanResult(null);
                }}
                surface="muted"
                fullWidth
                radiusClass="rounded-xl"
                thumbRadiusClass="rounded-lg"
                className="p-0.5 gap-1"
                itemClassName="py-1.5 text-xs font-bold"
                inactiveClassName="opacity-75 hover:opacity-100"
                ariaLabel="识图模式"
              />

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setBarcodePanelOpen(false);
                    camRef.current?.click();
                  }}
                  disabled={isAnalyzing}
                  className="py-3 rounded-2xl t-btn-accent text-xs font-bold flex items-center justify-center gap-1 active:scale-[0.98] transition"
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
                    setBarcodePanelOpen(false);
                    albumRef.current?.click();
                  }}
                  disabled={isAnalyzing}
                  className="py-3 rounded-2xl t-card-muted text-xs font-bold flex items-center justify-center gap-1 active:scale-[0.98] transition"
                >
                  <ImageIcon className="w-4 h-4" /> 相册
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setBarcodeError(null);
                    setBarcodePanelOpen((v) => !v);
                  }}
                  disabled={isAnalyzing}
                  className={`py-3 rounded-2xl text-xs font-bold flex items-center justify-center gap-1 active:scale-[0.98] transition ${
                    barcodePanelOpen ? 't-pill-soft' : 't-card-muted'
                  }`}
                >
                  <ScanBarcode className="w-4 h-4" /> 扫条码
                </button>
              </div>

              {barcodePanelOpen && (
                <div className="t-card-muted rounded-2xl p-3 space-y-2.5">
                  <div className="flex items-center gap-1.5">
                    <input
                      value={barcodeInput}
                      onChange={(e) => {
                        setBarcodeInput(e.target.value.replace(/\D/g, '').slice(0, 14));
                        setBarcodeError(null);
                      }}
                      inputMode="numeric"
                      placeholder="输入或扫描商品条形码"
                      className="flex-1 t-input rounded-xl px-2.5 py-2 text-xs font-mono"
                    />
                    <button
                      type="button"
                      disabled={barcodeLoading}
                      onClick={() => void handleBarcodeLookup(barcodeInput)}
                      className="px-3 py-2 rounded-xl t-btn-accent text-xs font-bold shrink-0 active:scale-95 transition disabled:opacity-50"
                    >
                      {barcodeLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : '查询'}
                    </button>
                  </div>

                  {!cameraScanning ? (
                    <button
                      type="button"
                      onClick={() => void startLiveBarcodeScan()}
                      className="w-full py-2 rounded-xl t-card text-xs font-bold flex items-center justify-center gap-1.5 active:scale-[0.99] transition"
                    >
                      <ScanBarcode className="w-3.5 h-3.5" /> 开启摄像头扫码
                    </button>
                  ) : (
                    <div className="space-y-1.5">
                      <video
                        ref={barcodeVideoRef}
                        playsInline
                        muted
                        className="w-full h-36 rounded-xl object-cover bg-black/20"
                      />
                      <button
                        type="button"
                        onClick={stopBarcodeCamera}
                        className="w-full py-1.5 rounded-xl t-card text-xs font-bold"
                      >
                        停止扫码
                      </button>
                    </div>
                  )}

                  {barcodeError && (
                    <div className="text-[11px]" style={{ color: 'var(--t-danger)' }}>
                      {barcodeError}
                    </div>
                  )}
                </div>
              )}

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

              {hasApiKey && visionUnsupportedHit && !scanResult && (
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
                        onClick={() => {
                          setPortionMult(1);
                          setScanGrams(String(scanResult.estimatedGrams));
                        }}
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
                        <div className="text-[10px] opacity-75 mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5">
                          <span>常见一份 {scanResult.estimatedGrams}g</span>
                          <span>标准参考份 {scanRec.intlStandardGrams}g</span>
                          <span>当日可用 {scanRec.dailyBudgetGrams}g</span>
                          {scanRec.slotCarbCapGrams !== undefined && (
                            <span>控糖上限 {scanRec.slotCarbCapGrams}g</span>
                          )}
                        </div>
                      </div>
                      {scanRec.recommendedGrams > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const ratio = scanRec.recommendedGrams / Math.max(1, scanResult.estimatedGrams);
                            setPortionMult(Math.max(0.25, Math.min(2, Math.round(ratio * 20) / 20)));
                            setScanGrams(String(scanRec.recommendedGrams));
                          }}
                          className="px-2.5 py-1 rounded-xl t-btn-accent text-[11px] font-bold shrink-0"
                        >
                          采用推荐
                        </button>
                      )}
                    </div>
                  </div>

                  {/* 0.5x / 1x / 1.5x 快捷份量调节 + 细调滑块 */}
                  <div className="space-y-1.5">
                    <SegmentedControl<number>
                      options={[
                        { value: 0.5, label: '0.5x 小份' },
                        { value: 1, label: '1x 标准' },
                        { value: 1.5, label: '1.5x 大份' },
                      ]}
                      value={portionMult === 0.5 || portionMult === 1 || portionMult === 1.5 ? portionMult : -1}
                      onChange={applyPortionMultiplier}
                      surface="input"
                      fullWidth
                      radiusClass="rounded-xl"
                      thumbRadiusClass="rounded-lg"
                      className="p-0.5 gap-1"
                      itemClassName="py-1 text-[11px] font-bold"
                      inactiveClassName="opacity-65 hover:opacity-100"
                      ariaLabel="份量倍率"
                    />
                    <div className="flex items-center gap-2 px-0.5 tabular-nums">
                      <span className="text-[10px] opacity-60 shrink-0">0.25x</span>
                      <input
                        type="range"
                        min={0.25}
                        max={2}
                        step={0.05}
                        value={portionMult}
                        onChange={(e) => applyPortionMultiplier(Number(e.target.value))}
                        className="flex-1 h-1.5 rounded-full cursor-pointer"
                        style={{ accentColor: 'var(--t-accent)' }}
                        aria-label="微调份量倍率"
                      />
                      <span className="text-[10px] font-bold w-9 text-right shrink-0">
                        {portionMult.toFixed(2).replace(/\.00$/, '')}x
                      </span>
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
                              本餐碳水将达 {projectedCarb}g（上限 {currentSlotCarb.maxSafeG}g）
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
          setMealType(resolveMealTypeForTimeStr(countryCode, next));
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
