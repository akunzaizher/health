import React, { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  ChevronDown,
  ChevronRight,
  Clock,
  Image as ImageIcon,
  Loader2,
  PenLine,
  Plus,
  ScanBarcode,
  Search,
  Settings,
  Shield,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  BrandEntityKind,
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
  BUILTIN_FOOD_DB,
  GI_BADGE_META,
  fuzzySearchFoods,
  getDynamicMealSuggestions,
  getFoodLibraryCategory,
  getFoodLibrarySection,
  getFoodPoolForMeal,
  getFoodSubCategory,
  groupFoodsByBrand,
  isFoodItemSnack,
  resolveFoodBrand,
  resolveFoodEntityKind,
  resolveFoodGi,
  stripBrandPrefixFromName,
} from '../data/foodDatabase';
import {
  MEAL_DISPLAY_LABELS,
  getCountryClockInfo,
  getCountryStandard,
  getMealEntryContextTag,
  parseTimeStrToMinutes,
  resolveSmartMealClassification,
  type EffectiveSleepSchedule,
} from '../data/countries';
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
import {
  FOOD_PHOTOS_CHANGED_EVENT,
  clearAllFoodPhotos,
  deleteFoodPhotoRecord,
  formatPhotoRemainingLabel,
  getFoodPhotoDataUrl,
  listActiveFoodPhotos,
  revokeFoodPhotoPreviewUrls,
  saveFoodPhotoRecord,
  updateFoodPhotoRecord,
  type ActiveFoodPhotoItem,
} from '../services/foodPhotoStore';
import {
  createLatestRequestGuard,
  ensureCatalogManifest,
  getCachedCatalogManifest,
  isAllowedFoodItemByChineseBrand,
  isFoodLibraryExcludedBeverage,
  searchCatalogAsync,
} from '../services/foodCatalogLoader';
import type { FoodCatalogManifest } from '../types/foodCatalog';
import { TimePickerModal } from './TimePickerModal';
import { MetricInputModal, type MetricFieldConfig } from './MetricInputModal';
import { SegmentedControl } from './SegmentedControl';
import { AppImeKeyboard } from './AppImeKeyboard';
import { AiConfigPromptModal } from './AiConfigPromptModal';
import { AiFoodEditPanel } from './AiFoodEditPanel';
import { BrandEntityBadgeIcon } from './FoodBrandIcons';
import { NutritionFactsTable } from './NutritionFactsTable';
import { ElasticScrollView } from './ElasticScrollView';
import { GestureSheet } from './GestureSheet';
import { formatFoodSingleServing, formatServingRecommendationView } from '../utils/servingCopy';
import { useModalBackLayer } from '../utils/modalBackStack';
import { useSwipeRightBack } from '../utils/useSwipeRightBack';

interface DietModalProps {
  isOpen: boolean;
  initialTab: 'scan' | 'search';
  initialMealType: MealType;
  selectedDate: string;
  currentTimeStr: string;
  countryCode: CountryCode;
  remainingBudget: { calories: number; protein: number; carbs: number; fat: number };
  mealCarbStatuses: Record<MealType, MealCarbSlotStatus>;
  lateNightAdvice: MonthlyLateNightAdvice;
  customFoods: FoodItem[];
  dayFoods?: FoodLogEntry[];
  sleepSchedule?: EffectiveSleepSchedule;
  allFoodLogs: FoodLogEntry[];
  yesterdayFoods: FoodLogEntry[];
  visionSettings: VisionApiSettings;
  onClose: () => void;
  onAddFoodLogs: (entries: FoodLogEntry[]) => void;
  onSaveCustomFood: (item: FoodItem) => void;
  onOpenSettings: () => void;
}

const MEAL_NAME_MAP: Record<MealType, string> = MEAL_DISPLAY_LABELS;

const DIET_MEAL_OPTIONS: Array<{ value: MealType; label: string }> = [
  { value: 'breakfast', label: '早餐' },
  { value: 'lunch', label: '午餐' },
  { value: 'dinner', label: '晚餐' },
  { value: 'snack', label: '加餐' },
  { value: 'late_night', label: '宵夜' },
];

function getRepresentativeTimeForMeal(
  countryCode: CountryCode,
  mt: MealType,
  sleepSchedule?: EffectiveSleepSchedule
): string {
  const std = getCountryStandard(countryCode);
  if (mt === 'snack') {
    const nowMin = getCountryClockInfo(countryCode, new Date()).minutesOfDay;
    const lunch = std.meals.find((w) => w.meal === 'lunch');
    if (lunch && nowMin < lunch.startMin) return '10:00';
    return '15:30';
  }
  if (mt === 'breakfast') {
    const wakeMin = parseTimeStrToMinutes(sleepSchedule?.wakeTimeStr);
    if (wakeMin !== null && wakeMin >= 570 && wakeMin <= 960) {
      const m = (wakeMin + 30) % 1440;
      return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    }
  }
  const win = std.meals.find((w) => w.meal === mt);
  const mins = win ? Math.round((win.startMin + win.endMin) / 2) : 12 * 60;
  const hh = Math.floor(mins / 60) % 24;
  const mm = mins % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function resolveInitialDietTime(
  countryCode: CountryCode,
  initialMealType: MealType,
  fallbackTime: string,
  dayFoods?: FoodLogEntry[],
  sleepSchedule?: EffectiveSleepSchedule
): { time: string; custom: boolean; manualMeal: MealType | null } {
  const liveTime = getCountryClockInfo(countryCode, new Date()).timeStr || fallbackTime;
  const liveSmart = resolveSmartMealClassification({
    countryCode,
    timeStr: liveTime,
    dayFoods,
    wakeTimeStr: sleepSchedule?.wakeTimeStr,
    bedTimeStr: sleepSchedule?.bedTimeStr,
  });
  if (initialMealType !== liveSmart.mealType) {
    return {
      time: getRepresentativeTimeForMeal(countryCode, initialMealType, sleepSchedule),
      custom: true,
      manualMeal: initialMealType,
    };
  }
  return { time: liveTime, custom: false, manualMeal: null };
}

type DietImeTarget =
  | { kind: 'search' }
  | { kind: 'brand_search' }
  | { kind: 'ai_name'; itemId: string }
  | { kind: 'ai_brand'; itemId: string }
  | { kind: 'scan_name' }
  | null;

type ActiveSearchBrandView = {
  brand: string;
  brandKind: BrandEntityKind;
  items: FoodItem[];
} | null;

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
  remainingBudget,
  mealCarbStatuses,
  lateNightAdvice,
  customFoods,
  dayFoods = [],
  sleepSchedule,
  allFoodLogs,
  yesterdayFoods,
  visionSettings,
  onClose,
  onAddFoodLogs,
  onSaveCustomFood,
  onOpenSettings,
}) => {
  const [mode, setMode] = useState<'search' | 'scan'>(initialTab);
  const [refreshSeed, setRefreshSeed] = useState(0);
  const [addedCount, setAddedCount] = useState(0);

  // 实时同步各国真实时间；若由指定餐次入口打开则定位至对应餐次，支持自动推断与手动切换
  const initialClock = resolveInitialDietTime(
    countryCode,
    initialMealType,
    currentTimeStr,
    dayFoods,
    sleepSchedule
  );
  const [logTime, setLogTime] = useState<string>(initialClock.time);
  const [isCustomTime, setIsCustomTime] = useState(initialClock.custom);
  const [manualMealType, setManualMealType] = useState<MealType | null>(initialClock.manualMeal);
  const [timePickerOpen, setTimePickerOpen] = useState(false);
  const [frozenPickerTime, setFrozenPickerTime] = useState<string>(logTime);

  const smartMeal = useMemo(
    () =>
      resolveSmartMealClassification({
        countryCode,
        timeStr: logTime || currentTimeStr,
        dayFoods,
        wakeTimeStr: sleepSchedule?.wakeTimeStr,
        bedTimeStr: sleepSchedule?.bedTimeStr,
      }),
    [countryCode, logTime, currentTimeStr, dayFoods, sleepSchedule]
  );
  const mealType: MealType = manualMealType ?? smartMeal.mealType;
  const activeMealSubLabel =
    manualMealType === null
      ? smartMeal.subLabel
      : getMealEntryContextTag(countryCode, mealType, logTime || currentTimeStr);

  // 打开/关闭时同步初始状态与录入时间（自动推断餐点，避免每分钟 currentTimeStr 跳变覆盖用户手动选定时间）
  useEffect(() => {
    if (isOpen) {
      const nextClock = resolveInitialDietTime(
        countryCode,
        initialMealType,
        currentTimeStr,
        dayFoods,
        sleepSchedule
      );
      setMode(initialTab);
      setRefreshSeed((s) => s + 1);
      setIsCustomTime(nextClock.custom);
      setLogTime(nextClock.time);
      setManualMealType(nextClock.manualMeal);
      setVisionUnsupportedHit(false);
    } else {
      setImeTarget(null);
      setShowAiConfigPrompt(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
  // 方案 A：搜索结果中的门店/品牌二级专属页
  const [activeSearchBrandView, setActiveSearchBrandView] = useState<ActiveSearchBrandView>(null);
  const [searchBrandQuery, setSearchBrandQuery] = useState('');
  const deferredSearchBrandQuery = useDeferredValue(searchBrandQuery);
  const searchScrollRef = useRef<HTMLDivElement | null>(null);
  const swipeContainerRef = useRef<HTMLDivElement | null>(null);
  const sheetDismissRef = useRef<(() => void) | null>(null);
  const savedSearchScrollTopRef = useRef<number>(0);
  const savedBrandScrollTopRef = useRef<number>(0);
  const pendingRestoreScrollTopRef = useRef<number | null>(null);
  const [foodGrams, setFoodGrams] = useState('100');

  // 应用内置键盘焦点
  const [imeTarget, setImeTarget] = useState<DietImeTarget>(null);

  // 拍照 / 营养成分表状态
  const camRef = useRef<HTMLInputElement | null>(null);
  const albumRef = useRef<HTMLInputElement | null>(null);
  const [scanMode, setScanMode] = useState<PhotoScanMode>('auto');
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [activePhotoId, setActivePhotoId] = useState<string | null>(null);
  const [recentPhotos, setRecentPhotos] = useState<ActiveFoodPhotoItem[]>([]);
  const [viewingPhoto, setViewingPhoto] = useState<ActiveFoodPhotoItem | null>(null);
  const recentPhotoUrlsRef = useRef<string[]>([]);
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

  const refreshRecentPhotos = React.useCallback(async () => {
    try {
      const list = await listActiveFoodPhotos();
      const prevUrls = recentPhotoUrlsRef.current;
      recentPhotoUrlsRef.current = list.map((it) => it.previewUrl);
      setRecentPhotos(list);
      setViewingPhoto((cur) => (cur ? list.find((it) => it.id === cur.id) ?? null : null));
      if (prevUrls.length > 0) {
        window.setTimeout(() => revokeFoodPhotoPreviewUrls(prevUrls), 80);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (!isOpen || mode !== 'scan') return;
    void refreshRecentPhotos();
    const onPhotosChanged = () => {
      void refreshRecentPhotos();
    };
    window.addEventListener(FOOD_PHOTOS_CHANGED_EVENT, onPhotosChanged);
    return () => {
      window.removeEventListener(FOOD_PHOTOS_CHANGED_EVENT, onPhotosChanged);
    };
  }, [isOpen, mode, refreshRecentPhotos]);

  useEffect(() => {
    return () => {
      if (recentPhotoUrlsRef.current.length > 0) {
        revokeFoodPhotoPreviewUrls(recentPhotoUrlsRef.current);
        recentPhotoUrlsRef.current = [];
      }
    };
  }, []);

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

  // 方案 A：异步分片全库检索状态与防乱序守卫
  const [catalogManifest, setCatalogManifest] = useState<FoodCatalogManifest | null>(() =>
    getCachedCatalogManifest()
  );
  const [shardSearchState, setShardSearchState] = useState<{
    query: string;
    items: FoodItem[];
    loading: boolean;
    offlineFallback: boolean;
  }>({ query: '', items: [], loading: false, offlineFallback: false });
  const searchGuardRef = useRef(createLatestRequestGuard());

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    const loadManifest = () => {
      void ensureCatalogManifest().then((m) => {
        if (active && m) setCatalogManifest(m);
      });
    };
    loadManifest();
    const handleOnline = () => {
      if (!getCachedCatalogManifest()) loadManifest();
    };
    window.addEventListener('online', handleOnline);
    return () => {
      active = false;
      window.removeEventListener('online', handleOnline);
    };
  }, [isOpen]);

  // 五餐次搜索均开放全量全球食品库（含蔬果、奶蛋、坚果、零食等），默认推荐仍按餐次精选
  const scopedPool = useMemo(
    () => getFoodPoolForMeal('lunch', customFoods),
    [customFoods]
  );

  // 每次打开弹窗或切换餐次动态刷新 5 项（第 1 项为用户该餐点最常食用的食品，其余从餐点精选池刷新）
  const dynamicSuggestions = useMemo(
    () => getDynamicMealSuggestions(mealType, customFoods, allFoodLogs, 5),
    [mealType, customFoods, allFoodLogs, refreshSeed]
  );

  const existingBrandSet = useMemo(() => {
    const set = new Set<string>();
    for (const f of scopedPool) {
      const b = resolveFoodBrand(f);
      if (b) set.add(b);
    }
    if (catalogManifest) {
      for (const s of catalogManifest.stores) set.add(s[0]);
      for (const b of catalogManifest.brands) set.add(b[0]);
    }
    return set;
  }, [scopedPool, catalogManifest]);

  useEffect(() => {
    if (!isOpen || mode !== 'search') return;
    const q = deferredQuery.trim();
    const token = searchGuardRef.current.next();
    if (!q) {
      setShardSearchState({ query: '', items: [], loading: false, offlineFallback: false });
      return;
    }
    setShardSearchState((prev) => ({
      query: q,
      items: prev.query === q ? prev.items : [],
      loading: true,
      offlineFallback: false,
    }));
    void searchCatalogAsync(q, {
      customFoods,
      coreFoods: scopedPool,
    }).then((res) => {
      if (!searchGuardRef.current.isCurrent(token)) return;
      const latestManifest = getCachedCatalogManifest();
      if (latestManifest && !catalogManifest) setCatalogManifest(latestManifest);
      setShardSearchState({
        query: q,
        items: res.items,
        loading: false,
        offlineFallback: res.offlineFallback,
      });
    });
  }, [isOpen, mode, deferredQuery, customFoods, scopedPool, catalogManifest]);

  const localMatches = useMemo(() => {
    const q = deferredQuery.trim();
    if (!q) return dynamicSuggestions.map((d) => d.item);
    const customIdSet = new Set(customFoods.map((f) => f.id));
    const raw =
      shardSearchState.query === q && shardSearchState.items.length > 0
        ? shardSearchState.items
        : fuzzySearchFoods(q, scopedPool);
    return raw.filter(
      (item) => !isFoodLibraryExcludedBeverage(item) && isAllowedFoodItemByChineseBrand(item, customIdSet)
    );
  }, [dynamicSuggestions, scopedPool, deferredQuery, shardSearchState, customFoods]);

  const hasBeverageOnlyHit = useMemo(() => {
    const q = deferredQuery.trim();
    if (!q || localMatches.length > 0) return false;
    const customIdSet = new Set(customFoods.map((f) => f.id));
    if (
      shardSearchState.query === q &&
      shardSearchState.items.some(
        (item) => isFoodLibraryExcludedBeverage(item) && isAllowedFoodItemByChineseBrand(item, customIdSet)
      )
    ) {
      return true;
    }
    return fuzzySearchFoods(q, BUILTIN_FOOD_DB).some(
      (item) => isFoodLibraryExcludedBeverage(item) && isAllowedFoodItemByChineseBrand(item, customIdSet)
    );
  }, [deferredQuery, localMatches.length, shardSearchState, customFoods]);

  const frequentTopId =
    !deferredQuery.trim() && dynamicSuggestions[0]?.isFrequent ? dynamicSuggestions[0].item.id : null;

  const searchDisplayEntries = useMemo(() => {
    if (!deferredQuery.trim()) {
      return localMatches.map((item) => ({ kind: 'single' as const, item }));
    }
    return groupFoodsByBrand(localMatches, {
      minGroupSize: 1,
      preserveOrder: true,
    }).slice(0, 80);
  }, [localMatches, deferredQuery]);

  const activeSearchBrandFilteredItems = useMemo(() => {
    if (!activeSearchBrandView) return [];
    const q = deferredSearchBrandQuery.trim();
    if (!q) return activeSearchBrandView.items;
    return fuzzySearchFoods(q, activeSearchBrandView.items);
  }, [activeSearchBrandView, deferredSearchBrandQuery]);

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

  const exitSearchBrandView = () => {
    pendingRestoreScrollTopRef.current = savedSearchScrollTopRef.current;
    setImeTarget(null);
    setActiveSearchBrandView(null);
    setSearchBrandQuery('');
  };

  const exitSelectedFood = () => {
    pendingRestoreScrollTopRef.current = activeSearchBrandView
      ? savedBrandScrollTopRef.current
      : savedSearchScrollTopRef.current;
    setImeTarget(null);
    setSelectedFood(null);
    setSelectedFlavor(null);
    setEditingAiId(null);
  };

  useLayoutEffect(() => {
    if (!isOpen || mode !== 'search' || pendingRestoreScrollTopRef.current === null) return;
    const targetTop = pendingRestoreScrollTopRef.current;
    pendingRestoreScrollTopRef.current = null;
    const scroller = searchScrollRef.current;
    if (!scroller) return;
    const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    scroller.scrollTop = Math.min(targetTop, maxScroll);
  }, [isOpen, mode, activeSearchBrandView, selectedFood]);

  // 方案 1：系统返回栈逐级接管（键盘 -> 选中商品 -> 门店/品牌页 -> 统一动画关闭弹窗） + 内容区右滑跟手返回
  useModalBackLayer(
    isOpen,
    () => (sheetDismissRef.current ? sheetDismissRef.current() : onClose()),
    'diet-modal'
  );
  useModalBackLayer(
    isOpen && mode === 'search' && Boolean(activeSearchBrandView),
    exitSearchBrandView,
    'diet-brand'
  );
  useModalBackLayer(
    isOpen && mode === 'search' && Boolean(selectedFood),
    exitSelectedFood,
    'diet-food'
  );
  useModalBackLayer(isOpen && imeTarget !== null, () => setImeTarget(null), 'diet-ime');
  useSwipeRightBack(
    swipeContainerRef,
    isOpen && mode === 'search' && (Boolean(selectedFood) || Boolean(activeSearchBrandView)),
    () => {
      if (selectedFood) {
        exitSelectedFood();
      } else if (activeSearchBrandView) {
        exitSearchBrandView();
      }
    }
  );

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
    setActiveSearchBrandView(null);
    setSearchBrandQuery('');
    setImportSelectedToLib(false);
    setAiSearchResults([]);
    setEditingAiId(null);
    setAiQueryError(null);
  };

  const enterSearchBrandView = (brand: string, brandKind: BrandEntityKind, items: FoodItem[]) => {
    savedSearchScrollTopRef.current = searchScrollRef.current?.scrollTop ?? 0;
    savedBrandScrollTopRef.current = 0;
    pendingRestoreScrollTopRef.current = null;
    setImeTarget(null);
    setSearchBrandQuery('');
    setActiveSearchBrandView({ brand, brandKind, items });
  };

  const handleSelectFoodItem = (item: FoodItem) => {
    if (activeSearchBrandView) {
      savedBrandScrollTopRef.current = searchScrollRef.current?.scrollTop ?? 0;
    } else {
      savedSearchScrollTopRef.current = searchScrollRef.current?.scrollTop ?? 0;
    }
    pendingRestoreScrollTopRef.current = null;
    setImeTarget(null);
    setEditingAiId(null);
    setSelectedFood(item);
    setImportSelectedToLib(item.origin === 'AI查询' && !importedAiIds[item.id]);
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
    setActiveSearchBrandView(null);
    setSearchBrandQuery('');
    setImportSelectedToLib(false);
    setActiveNumField(null);
    setScanResult(null);
    setPreviewUrl(null);
    setActivePhotoId(null);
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
    const trimmedBrand = (item.brand ?? '').trim();
    const libCat = getFoodLibraryCategory(item);
    onSaveCustomFood({
      ...item,
      id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      brand: trimmedBrand || undefined,
      brandKind: trimmedBrand ? item.brandKind ?? resolveFoodEntityKind(item) ?? 'brand' : undefined,
      origin: originLabel,
      subCategory: getFoodSubCategory(item),
      libraryCategory: libCat,
      giLevel: resolveFoodGi(item),
      energyWarning: false,
    });
  };

  const handleAiFoodTrigger = async () => {
    const q = query.trim();
    if (!q) return;
    setImeTarget(null);
    setActiveSearchBrandView(null);
    if (!hasApiKey) {
      setShowAiConfigPrompt(true);
      return;
    }
    setIsQueryingAi(true);
    setAiQueryError(null);
    setEditingAiId(null);
    try {
      const res = await searchFoodNutritionWithAI(q, 'all', visionSettings, countryCode);
      const nonBeverages = res.filter((item) => !isFoodLibraryExcludedBeverage(item));
      if (nonBeverages.length === 0) {
        setAiQueryError(res.length > 0 ? '饮品请在记录饮水中记录' : '未查到该食品数据');
      }
      setAiSearchResults(nonBeverages);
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
    const trimmedBrand = (item.brand ?? '').trim();
    if ((item.brandKind === 'store' || item.brandKind === 'brand') && !trimmedBrand) {
      setAiQueryError(
        item.brandKind === 'store' ? '请先在调整数据中填写门店名称' : '请先在调整数据中填写品牌名称'
      );
      setEditingAiId(item.id);
      return;
    }
    setAiQueryError(null);
    const normalized: FoodItem = {
      ...item,
      id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: item.name.trim(),
      brand: trimmedBrand || undefined,
      brandKind: trimmedBrand ? item.brandKind ?? resolveFoodEntityKind(item) ?? 'brand' : undefined,
      origin: item.origin === '全球库' || item.origin === 'USDA库' ? item.origin : 'AI导入',
      subCategory: getFoodSubCategory(item),
      libraryCategory: getFoodLibraryCategory(item),
      giLevel: resolveFoodGi(item),
      energyWarning: false,
    };
    onSaveCustomFood(normalized);
    setImportedAiIds((prev) => ({ ...prev, [item.id]: true }));
    setEditingAiId(null);
    const sec = getFoodLibrarySection(normalized);
    const dest = normalized.brand ? `${sec} · ${normalized.brand}` : sec;
    setImportTip(`已存入「${dest}」：${normalized.name}`);
    window.setTimeout(() => setImportTip(null), 2600);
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
      if (isFoodLibraryExcludedBeverage(hit)) {
        setBarcodeError('该条码为饮品，请在记录饮水中记录');
        return;
      }
      if (hit.id.startsWith('barcode-') || hit.origin === '条码库') {
        persistFoodToLocalL1(hit, '条码库');
      }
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
    let savedPhotoId: string | null = null;
    try {
      // 端侧统一缩放至长边 <= 768px、JPEG 75%，并由 Canvas 自动剥离 EXIF 隐私信息
      const dataUrl = await compressImageToDataUrl(file, 768, 0.75);
      setPreviewUrl(dataUrl);
      try {
        const saved = await saveFoodPhotoRecord({
          dataUrl,
          meta: {
            date: selectedDate,
            time: logTime || currentTimeStr,
            mealType,
            scanMode,
          },
        });
        savedPhotoId = saved.id;
        setActivePhotoId(saved.id);
      } catch {
        setActivePhotoId(null);
      }
      const res = await analyzeFoodPhoto(dataUrl, scanMode, visionSettings, customFoods, countryCode);
      applyPhotoResult(res);
      if (savedPhotoId) {
        const estScaled = scaleNutrition(res.per100g, Math.max(1, Math.round(res.estimatedGrams || 100)));
        void updateFoodPhotoRecord(savedPhotoId, {
          recognizedName: res.name,
          grams: Math.max(1, Math.round(res.estimatedGrams || 100)),
          calories: estScaled.calories,
          recognitionResult: res,
        });
      }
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

  const handleReusePhotoRecord = (photo: ActiveFoodPhotoItem) => {
    if (!photo.recognitionResult) return;
    setViewingPhoto(null);
    setScanError(null);
    setVisionUnsupportedHit(false);
    setActivePhotoId(photo.id);
    setPreviewUrl(photo.previewUrl);
    setScanMode(photo.scanMode);
    applyPhotoResult(photo.recognitionResult);
  };

  const handleReanalyzePhotoRecord = async (photo: ActiveFoodPhotoItem) => {
    setViewingPhoto(null);
    setScanError(null);
    setVisionUnsupportedHit(false);
    setIsAnalyzing(true);
    try {
      const dataUrl = await getFoodPhotoDataUrl(photo.id);
      if (!dataUrl) {
        setScanError('照片已过期或被删除');
        return;
      }
      setActivePhotoId(photo.id);
      setPreviewUrl(dataUrl);
      const res = await analyzeFoodPhoto(dataUrl, scanMode, visionSettings, customFoods, countryCode);
      applyPhotoResult(res);
      const estScaled = scaleNutrition(res.per100g, Math.max(1, Math.round(res.estimatedGrams || 100)));
      void updateFoodPhotoRecord(photo.id, {
        recognizedName: res.name,
        grams: Math.max(1, Math.round(res.estimatedGrams || 100)),
        calories: estScaled.calories,
        recognitionResult: res,
        scanMode,
      });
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

  const handleDeletePhotoRecord = async (photoId: string) => {
    await deleteFoodPhotoRecord(photoId);
    if (activePhotoId === photoId) {
      setActivePhotoId(null);
      setPreviewUrl(null);
    }
    if (viewingPhoto?.id === photoId) {
      setViewingPhoto(null);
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
      const scanBrand = scanResult.brand?.trim() || undefined;
      const draftScan: FoodItem = {
        id: `custom-${Date.now()}`,
        name: scanName.trim() || scanResult.name,
        brand: scanBrand,
        category: scannedIsSnack ? '包装零食' : '国际餐食',
        mealScopes: scannedIsSnack ? ['snack'] : ['breakfast', 'lunch', 'dinner', 'late_night'],
        per100g: editablePer100g,
        defaultServingG: g,
        intlHealthyServingG: scanRec?.intlStandardGrams ?? g,
        isSnack: scannedIsSnack,
        dataSource: scanResult.detectedKind === 'nutrition_label' ? '官方成分表' : '估算参考',
      };
      onSaveCustomFood({
        ...draftScan,
        brandKind: scanBrand ? resolveFoodEntityKind(draftScan) ?? 'brand' : undefined,
        subCategory: getFoodSubCategory(draftScan),
        libraryCategory: getFoodLibraryCategory(draftScan),
        giLevel: resolveFoodGi(draftScan),
      });
    }

    const entryId = `food-${Date.now()}`;
    const entryName = scanName.trim() || scanResult.name;
    const linkedPhotoId = activePhotoId ?? undefined;
    if (linkedPhotoId) {
      void updateFoodPhotoRecord(linkedPhotoId, {
        foodLogId: entryId,
        recognizedName: entryName,
        grams: g,
        calories: s.calories,
        recognitionResult: {
          ...scanResult,
          name: entryName,
          per100g: editablePer100g,
          estimatedGrams: g,
        },
      });
    }

    commitEntries(
      [
        {
          id: entryId,
          date: selectedDate,
          time: logTime || currentTimeStr,
          mealType,
          name: entryName,
          grams: g,
          per100g: editablePer100g,
          calories: s.calories,
          protein: s.protein,
          carbs: s.carbs,
          fat: s.fat,
          sodiumMg: s.sodiumMg,
          isSnack: scannedIsSnack || undefined,
          photoId: linkedPhotoId,
          source,
        },
      ],
      closeAfter
    );
  };

  const imeValue = (() => {
    if (!imeTarget) return '';
    if (imeTarget.kind === 'search') return query;
    if (imeTarget.kind === 'brand_search') return searchBrandQuery;
    if (imeTarget.kind === 'scan_name') return scanName;
    if (imeTarget.kind === 'ai_brand') {
      return aiSearchResults.find((it) => it.id === imeTarget.itemId)?.brand ?? '';
    }
    return aiSearchResults.find((it) => it.id === imeTarget.itemId)?.name ?? '';
  })();

  const handleImeChange = (next: string) => {
    if (!imeTarget) return;
    if (imeTarget.kind === 'search') {
      updateQuery(next);
      return;
    }
    if (imeTarget.kind === 'brand_search') {
      setSearchBrandQuery(next);
      return;
    }
    if (imeTarget.kind === 'scan_name') {
      setScanName(next);
      return;
    }
    const targetItem = aiSearchResults.find((it) => it.id === imeTarget.itemId);
    if (targetItem) {
      handleUpdateAiItem(
        imeTarget.kind === 'ai_brand' ? { ...targetItem, brand: next } : { ...targetItem, name: next }
      );
    }
  };

  const yesterdaySame = yesterdayFoods.filter((f) => f.mealType === mealType);

  return (
    <>
      <GestureSheet
        isOpen={isOpen}
        onClose={onClose}
        dismissRef={sheetDismissRef}
        registerBackLayer={false}
        pullToDismiss="drawer"
        closeOnBackdrop
        hasUnsavedChanges={Boolean(scanResult) || Boolean(selectedFood) || Boolean(editingAiId)}
        sheetClassName={`w-full max-w-lg ${
          imeTarget !== null ? 'h-[90dvh] sm:h-[88dvh]' : 'h-[72dvh] sm:h-[76dvh]'
        } transition-[height] duration-200 rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden t-modal-glass`}
      >
        {/* 精简 3 行顶区：标题+时间+模式切换 / 5 餐分段 / 搜索框+单行碳水余额 */}
        <div
          data-sheet-drag-zone="true"
          className="t-sheet-header pb-2 space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-sm font-extrabold shrink-0">记录餐食</span>
              <button
                type="button"
                onClick={handleOpenTimePicker}
                className="inline-flex items-center gap-1 t-card-muted px-2 py-0.5 rounded-full text-[11px] font-bold tabular-nums active:scale-95 transition shrink-0"
                aria-label="选择食用时间"
              >
                <Clock className="w-3 h-3 opacity-65 shrink-0" />
                <span>{logTime}</span>
                <span className="opacity-35">·</span>
                <span style={{ color: 'var(--t-accent)' }}>
                  {activeMealSubLabel && mealType !== 'late_night'
                    ? activeMealSubLabel
                    : MEAL_NAME_MAP[mealType]}
                </span>
                <ChevronDown className="w-3 h-3 opacity-50 shrink-0" />
              </button>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const next = mode === 'scan' ? 'search' : 'scan';
                  setMode(next);
                  setImeTarget(null);
                  if (next !== 'search') {
                    setSelectedFood(null);
                    setSelectedFlavor(null);
                  }
                }}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold active:scale-95 transition ${
                  mode === 'scan' ? 't-btn-accent' : 't-pill-soft'
                }`}
                aria-label={mode === 'scan' ? '切换为搜索寻食' : '切换为拍照识食'}
              >
                {mode === 'scan' ? (
                  <>
                    <Search className="w-3 h-3" /> 搜索
                  </>
                ) : (
                  <>
                    <Camera className="w-3 h-3" /> 拍照
                  </>
                )}
              </button>
              {addedCount > 0 && (
                <button
                  type="button"
                  onClick={onClose}
                  className="text-[11px] font-bold px-2.5 py-1 rounded-full t-btn-accent flex items-center"
                >
                  完成({addedCount})
                </button>
              )}
            </div>
          </div>

          <SegmentedControl<MealType>
            itemClassName="py-1 text-[11px] font-bold"
            options={DIET_MEAL_OPTIONS}
            value={mealType}
            onChange={(nextMeal) => {
              setManualMealType(nextMeal);
              setRefreshSeed((s) => s + 1);
            }}
          />

          {/* 选中宵夜时展示月度宵夜参考 */}
          {mealType === 'late_night' && (
            <div
              className="px-2.5 py-1 rounded-xl text-[10px] flex items-center justify-between tabular-nums t-card-muted"
              style={{
                color:
                  lateNightAdvice.usedNights >= lateNightAdvice.recommendedMaxNights
                    ? 'var(--t-danger)'
                    : 'var(--t-text-secondary)',
              }}
            >
              <span>
                本月宵夜 <b>{lateNightAdvice.usedNights}/{lateNightAdvice.recommendedMaxNights}</b> 次
              </span>
              <span>
                {lateNightAdvice.usedNights >= lateNightAdvice.recommendedMaxNights
                  ? '本月推荐次数已用完'
                  : `单次 ≤ ${lateNightAdvice.maxKcalPerNight} kcal`}
              </span>
            </div>
          )}

          {/* 搜索寻食：在主列表时显示全库搜索框，进入门店/品牌二级页时显示二级返回与店内筛选栏 */}
          {mode === 'search' && (
            activeSearchBrandView && !selectedFood ? (
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <button
                    type="button"
                    onClick={exitSearchBrandView}
                    className="text-xs font-semibold shrink-0 py-0.5 active:opacity-60 transition"
                    style={{ color: 'var(--t-text-secondary)' }}
                  >
                    搜索
                  </button>
                  <span className="text-xs opacity-35 shrink-0">/</span>
                  <BrandEntityBadgeIcon kind={activeSearchBrandView.brandKind} />
                  <span className="text-xs font-extrabold truncate">
                    {activeSearchBrandView.brand}
                  </span>
                  <span
                    className="text-[11px] font-semibold tabular-nums shrink-0 ml-auto"
                    style={{ color: 'var(--t-text-secondary)' }}
                  >
                    {activeSearchBrandFilteredItems.length} 款
                  </span>
                </div>

                {activeSearchBrandView.items.length > 6 && (
                  <div
                    role="textbox"
                    tabIndex={0}
                    onClick={() => setImeTarget({ kind: 'brand_search' })}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') setImeTarget({ kind: 'brand_search' });
                    }}
                    className="relative t-input rounded-2xl pl-8 pr-8 py-2 text-xs min-h-[36px] flex items-center cursor-text select-none transition"
                    style={
                      imeTarget?.kind === 'brand_search'
                        ? {
                            borderColor: 'var(--t-accent)',
                            boxShadow:
                              '0 0 0 2px color-mix(in srgb, var(--t-accent) 20%, transparent)',
                          }
                        : undefined
                    }
                  >
                    <Search
                      className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                      style={{ color: 'var(--t-text-secondary)' }}
                    />
                    {searchBrandQuery ? (
                      <span className="truncate font-medium flex items-center">
                        <span>{searchBrandQuery}</span>
                        {imeTarget?.kind === 'brand_search' && (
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
                        {imeTarget?.kind === 'brand_search' && (
                          <span
                            className="inline-block w-[1.5px] h-3.5 mr-0.5 animate-pulse"
                            style={{ background: 'var(--t-accent)' }}
                          />
                        )}
                        <span>在「{activeSearchBrandView.brand}」内筛选</span>
                      </span>
                    )}
                    {searchBrandQuery && (
                      <button
                        type="button"
                        aria-label="清空店内筛选"
                        onClick={(e) => {
                          e.stopPropagation();
                          setSearchBrandQuery('');
                        }}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-full opacity-60 hover:opacity-100"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            ) : (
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
                          boxShadow:
                            '0 0 0 2px color-mix(in srgb, var(--t-accent) 20%, transparent)',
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
                      <span>搜{MEAL_NAME_MAP[mealType]}食品、门店或品牌</span>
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
            )
          )}

          {/* 单行紧凑碳水余量条 */}
          <div
            className="flex items-center justify-between gap-2 px-2.5 h-6 rounded-full text-[10px] font-bold tabular-nums"
            style={{
              backgroundColor: currentSlotCarb.isOver
                ? 'var(--t-danger-soft)'
                : 'var(--t-accent-soft)',
              color: currentSlotCarb.isOver ? 'var(--t-danger)' : 'var(--t-accent-soft-text)',
            }}
          >
            <span className="inline-flex items-center gap-1 truncate">
              {currentSlotCarb.isOver ? (
                <AlertTriangle className="w-3 h-3 shrink-0" />
              ) : (
                <Shield className="w-3 h-3 shrink-0" />
              )}
              {currentSlotCarb.label}碳水 {currentSlotCarb.usedG}/{currentSlotCarb.maxSafeG}g
            </span>
            <span className="shrink-0">
              {currentSlotCarb.isOver
                ? `超 ${round1(currentSlotCarb.usedG - currentSlotCarb.maxSafeG)}g`
                : `余 ${currentSlotCarb.remainingSafeG}g`}
            </span>
          </div>
        </div>

        {/* 主体滚动区（支持顶/底弹性越界滑动回弹 + 右滑跟手返回） */}
        <div ref={swipeContainerRef} className="flex-1 min-h-0 flex flex-col overflow-hidden">
        <ElasticScrollView
          as="div"
          scrollerRef={searchScrollRef}
          resetKey={`${mode}-${mealType}-${selectedFood?.id ?? (activeSearchBrandView ? `brand-${activeSearchBrandView.brand}` : 'list')}`}
          className="flex-1 min-h-0"
          innerClassName="px-4 pt-1.5 pb-4 space-y-2"
          onClick={() => {
            if (imeTarget?.kind === 'search' || imeTarget?.kind === 'brand_search') {
              setImeTarget(null);
            }
          }}
        >
          {mode === 'search' ? (
            <>
              {selectedFood && effectiveSelectedPer100g && selectedFoodRec ? (
                /* 选中食物克重与多口味面板 */
                <div
                  key={`sel-${selectedFood.id}`}
                  className="t-sheet-hero p-3.5 space-y-3 vl-subpage-enter"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          type="button"
                          onClick={exitSelectedFood}
                          className="text-[11px] font-semibold shrink-0 active:opacity-60 transition"
                          style={{ color: 'var(--t-text-secondary)' }}
                        >
                          {activeSearchBrandView ? activeSearchBrandView.brand : '列表'}
                        </button>
                        <span className="text-[11px] opacity-35 shrink-0">/</span>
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
                        {selectedFood.brand && !activeSearchBrandView && (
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
                      <div className="text-[10px] opacity-65 tabular-nums">
                        每100g：{effectiveSelectedPer100g.kcal} kcal · 蛋白{' '}
                        {effectiveSelectedPer100g.protein}g · 碳水 {effectiveSelectedPer100g.carbs}g ·
                        脂肪 {effectiveSelectedPer100g.fat}g
                      </div>
                    </div>
                    {selectedFood.origin === 'AI查询' && (
                      <button
                        type="button"
                        onClick={() =>
                          setEditingAiId(
                            editingAiId === selectedFood.id ? null : selectedFood.id
                          )
                        }
                        className="text-[11px] font-semibold px-2 py-1 rounded-lg t-card inline-flex items-center gap-1 shrink-0"
                      >
                        <PenLine className="w-3 h-3" />
                        {editingAiId === selectedFood.id ? '收起' : '调整'}
                      </button>
                    )}
                  </div>

                  {/* 若为 AI 查询的食品，选中后也可随时调整每100g数据与门店/品牌归属 */}
                  {selectedFood.origin === 'AI查询' && editingAiId === selectedFood.id && (
                    <div className="-mx-3.5">
                      <AiFoodEditPanel
                        item={selectedFood}
                        title="编辑信息（每 100g）"
                        activeTextTarget={
                          imeTarget?.kind === 'ai_name' && imeTarget.itemId === selectedFood.id
                            ? 'name'
                            : imeTarget?.kind === 'ai_brand' && imeTarget.itemId === selectedFood.id
                              ? 'brand'
                              : null
                        }
                        onStartEditName={() =>
                          setImeTarget({ kind: 'ai_name', itemId: selectedFood.id })
                        }
                        onStartEditBrand={() =>
                          setImeTarget({ kind: 'ai_brand', itemId: selectedFood.id })
                        }
                        onUpdate={handleUpdateAiItem}
                        onDone={() => {
                          setEditingAiId(null);
                          if (imeTarget?.kind === 'ai_name' || imeTarget?.kind === 'ai_brand') {
                            setImeTarget(null);
                          }
                        }}
                      />
                    </div>
                  )}

                  {selectedFood && effectiveSelectedPer100g && selectedFoodRec && (
                    <NutritionFactsTable
                      item={selectedFood}
                      per100g={effectiveSelectedPer100g}
                      compact
                    />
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

                  {(() => {
                    const recView = formatServingRecommendationView({
                      rec: selectedFoodRec,
                      per100g: effectiveSelectedPer100g,
                      baseGrams: selectedFlavor?.defaultServingG ?? selectedFood.defaultServingG,
                      baseRole: 'search',
                      servingHint: selectedFlavor ? undefined : selectedFood.servingHint,
                    });
                    return (
                      <div className="t-pill-soft rounded-2xl px-3 py-2 flex items-center justify-between gap-2">
                        <div className="tabular-nums min-w-0">
                          <div className="text-xs font-bold">{recView.headline}</div>
                          <div className="text-[10px] opacity-80 mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5">
                            {recView.details.map((d, idx) => (
                              <span
                                key={idx}
                                className={d.emphasize ? 'font-bold' : undefined}
                                style={
                                  d.emphasize && recView.limitingFactor !== 'dietary'
                                    ? { color: 'var(--t-danger)' }
                                    : undefined
                                }
                              >
                                {d.text}
                              </span>
                            ))}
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
                    );
                  })()}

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
                              backgroundColor: 'var(--t-danger-soft)',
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
                          同时存入食品库 ·{' '}
                          {(() => {
                            const sec = getFoodLibrarySection(selectedFood);
                            const b = resolveFoodBrand(selectedFood);
                            return b ? `${sec}·${b}` : sec;
                          })()}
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
                    <div className="space-y-1.5">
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

                      <div className="text-[11px] font-semibold opacity-65 leading-tight px-0.5">
                        {MEAL_NAME_MAP[mealType]}推荐
                      </div>
                    </div>
                  )}

                  {importTip && (
                    <div className="t-pill-soft rounded-xl px-3 py-1.5 text-[11px] font-semibold">
                      {importTip}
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

                  {activeSearchBrandView ? (
                    <div key={`diet-sub-${activeSearchBrandView.brand}`} className="vl-subpage-enter">
                    {activeSearchBrandFilteredItems.length === 0 ? (
                      <div className="py-8 text-center text-xs opacity-65">
                        未在「{activeSearchBrandView.brand}」找到匹配项
                      </div>
                    ) : (
                      <div className="space-y-1.5">
                        {activeSearchBrandFilteredItems.map((item) => {
                          const giMeta = GI_BADGE_META[resolveFoodGi(item)];
                          const subCat = getFoodSubCategory(item);
                          const displayName = stripBrandPrefixFromName(
                            item.name,
                            activeSearchBrandView.brand
                          );
                          const singleServing = formatFoodSingleServing(item);
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleSelectFoodItem(item);
                              }}
                              className="w-full t-sheet-item flex items-center justify-between px-3 py-2.5 text-left active:scale-[0.99] transition gap-2"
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
                                  <span
                                    className="text-[10px] px-1.5 py-0.5 rounded-full t-card font-medium shrink-0"
                                    style={{ color: 'var(--t-text-secondary)' }}
                                  >
                                    {subCat}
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
                                  {item.flavors && item.flavors.length > 0 && (
                                    <span className="text-[10px] px-1.5 py-0.5 rounded-full t-pill-soft font-semibold shrink-0">
                                      {item.flavors.length}种口味
                                    </span>
                                  )}
                                </div>
                                <div
                                  className="text-[11px] font-medium tabular-nums mt-0.5"
                                  style={{ color: 'var(--t-text-secondary)' }}
                                >
                                  蛋白 {item.per100g.protein}g · 碳水 {item.per100g.carbs}g · 脂肪{' '}
                                  {item.per100g.fat}g · {singleServing.primaryText}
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
                                  每 100{singleServing.unit}
                                </div>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    )}
                    </div>
                  ) : (
                    <>
                      {/* AI 候选结果区（预览与可选入库，不自动污染食品库） */}
                      {aiSearchResults.length > 0 && (
                        <div className="space-y-2">
                          <div className="flex items-center justify-between px-0.5">
                            <span
                              className="text-[11px] font-bold inline-flex items-center gap-1"
                              style={{ color: 'var(--t-accent)' }}
                            >
                              <Sparkles className="w-3 h-3" /> AI 查询结果（{aiSearchResults.length}）
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setAiSearchResults([]);
                                setEditingAiId(null);
                              }}
                              className="text-[11px] opacity-60 hover:opacity-100"
                            >
                              收起
                            </button>
                          </div>
                          {aiSearchResults.map((item) => {
                            const giMeta = GI_BADGE_META[resolveFoodGi(item)];
                            const subCat = getFoodSubCategory(item);
                            const brand = resolveFoodBrand(item);
                            const entityKind = resolveFoodEntityKind(item);
                            const isNewEntity = Boolean(brand && !existingBrandSet.has(brand));
                            const isImported = Boolean(importedAiIds[item.id]);
                            const isEditingAi = editingAiId === item.id;
                            const singleServing = formatFoodSingleServing(item);
                            return (
                              <div
                                key={item.id}
                                className="t-card rounded-2xl overflow-hidden"
                                style={{
                                  border:
                                    '1px solid color-mix(in srgb, var(--t-accent) 28%, var(--t-border))',
                                }}
                              >
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleSelectFoodItem(item);
                                  }}
                                  className="w-full flex items-start justify-between px-3 py-2.5 text-left active:scale-[0.99] transition gap-2"
                                >
                                  <div className="min-w-0 flex-1 space-y-1">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span
                                        className="text-[13px] font-bold leading-snug"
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
                                      <span
                                        className="text-[10px] px-1.5 py-0.5 rounded-full t-card-muted font-medium shrink-0"
                                        style={{ color: 'var(--t-text-secondary)' }}
                                      >
                                        {subCat}
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-1.5 flex-wrap text-[10px]">
                                      {brand && entityKind ? (
                                        <span className="inline-flex items-center gap-1 font-semibold">
                                          <BrandEntityBadgeIcon
                                            kind={entityKind}
                                            className="w-[15px] h-[15px] rounded-[5px]"
                                          />
                                          <span>
                                            {entityKind === 'store' ? '门店' : '品牌'}·{brand}
                                          </span>
                                          {isNewEntity && (
                                            <span className="px-1.5 rounded-full t-pill-soft font-bold">
                                              新增
                                            </span>
                                          )}
                                        </span>
                                      ) : (
                                        <span
                                          className="px-1.5 py-0.5 rounded-full t-card-muted"
                                          style={{ color: 'var(--t-text-secondary)' }}
                                        >
                                          常规食品
                                        </span>
                                      )}
                                      {item.dataSource && (
                                        <span
                                          className="px-1.5 py-0.5 rounded-full t-card-muted"
                                          style={{ color: 'var(--t-text-secondary)' }}
                                        >
                                          {item.dataSource}
                                        </span>
                                      )}
                                      {item.energyWarning && (
                                        <span
                                          className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full font-semibold"
                                          style={{
                                            backgroundColor: 'var(--t-fat-soft)',
                                            color: 'var(--t-fat)',
                                          }}
                                        >
                                          <AlertTriangle className="w-2.5 h-2.5" /> 热值待复核
                                        </span>
                                      )}
                                    </div>
                                    <div
                                      className="text-[11px] font-medium tabular-nums"
                                      style={{ color: 'var(--t-text-secondary)' }}
                                    >
                                      蛋白 {item.per100g.protein}g · 碳水 {item.per100g.carbs}g · 脂肪{' '}
                                      {item.per100g.fat}g · {singleServing.primaryText}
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
                                      每 100{singleServing.unit}
                                    </div>
                                  </div>
                                </button>

                                <div
                                  className="px-3 py-1.5 flex items-center justify-end gap-1.5 text-[10px]"
                                  style={{ borderTop: '1px solid var(--t-border)' }}
                                >
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setEditingAiId(isEditingAi ? null : item.id);
                                      if (
                                        isEditingAi &&
                                        (imeTarget?.kind === 'ai_name' ||
                                          imeTarget?.kind === 'ai_brand')
                                      ) {
                                        setImeTarget(null);
                                      }
                                    }}
                                    className={`px-2 py-1 rounded-lg font-bold inline-flex items-center gap-1 ${
                                      isEditingAi ? 't-pill-soft' : 't-card-muted'
                                    }`}
                                  >
                                    <PenLine className="w-3 h-3" />
                                    {isEditingAi ? '收起' : '编辑信息'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isImported}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      handleImportAiFood(item);
                                    }}
                                    className={`px-2.5 py-1 rounded-lg font-bold inline-flex items-center gap-1 ${
                                      isImported ? 't-pill-soft' : 't-btn-accent'
                                    }`}
                                  >
                                    {isImported ? (
                                      '已存库'
                                    ) : (
                                      <>
                                        <Plus className="w-3 h-3" /> 加入食品库
                                      </>
                                    )}
                                  </button>
                                </div>

                                {isEditingAi && (
                                  <AiFoodEditPanel
                                    item={item}
                                    title="编辑信息（每 100g）"
                                    activeTextTarget={
                                      imeTarget?.kind === 'ai_name' && imeTarget.itemId === item.id
                                        ? 'name'
                                        : imeTarget?.kind === 'ai_brand' &&
                                            imeTarget.itemId === item.id
                                          ? 'brand'
                                          : null
                                    }
                                    onStartEditName={() =>
                                      setImeTarget({ kind: 'ai_name', itemId: item.id })
                                    }
                                    onStartEditBrand={() =>
                                      setImeTarget({ kind: 'ai_brand', itemId: item.id })
                                    }
                                    onUpdate={handleUpdateAiItem}
                                    onDone={() => {
                                      setEditingAiId(null);
                                      if (
                                        imeTarget?.kind === 'ai_name' ||
                                        imeTarget?.kind === 'ai_brand'
                                      ) {
                                        setImeTarget(null);
                                      }
                                    }}
                                  />
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {searchDisplayEntries.length === 0 ? (
                        aiSearchResults.length === 0 && (
                          <div className="py-6 text-center">
                            {deferredQuery.trim() && shardSearchState.loading ? (
                              <div className="inline-flex items-center gap-1.5 text-xs font-semibold opacity-65">
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                <span>检索中...</span>
                              </div>
                            ) : deferredQuery.trim() && hasBeverageOnlyHit ? (
                              <div className="text-xs font-semibold opacity-70">
                                饮品请在记录饮水中记录
                              </div>
                            ) : deferredQuery.trim() && shardSearchState.offlineFallback ? (
                              <div className="text-xs font-semibold" style={{ color: 'var(--t-danger)' }}>
                                离线状态下暂无法检索未缓存分片，请联网后重试
                              </div>
                            ) : (
                              <div className="text-xs font-semibold opacity-65">
                                未在食品库找到“{query.trim()}”
                              </div>
                            )}
                          </div>
                        )
                      ) : (
                        <div className="space-y-1.5">
                          {searchDisplayEntries.map((entry) => {
                            if (entry.kind === 'single') {
                              const item = entry.item;
                              const giMeta = GI_BADGE_META[resolveFoodGi(item)];
                              const subCat = getFoodSubCategory(item);
                              const brand = resolveFoodBrand(item);
                              const singleServing = formatFoodSingleServing(item);
                              return (
                                <button
                                  key={item.id}
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleSelectFoodItem(item);
                                  }}
                                  className="w-full t-sheet-item flex items-center justify-between px-3 py-2.5 text-left active:scale-[0.99] transition gap-2"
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
                                      <span
                                        className="text-[10px] px-1.5 py-0.5 rounded-full t-card font-medium shrink-0"
                                        style={{ color: 'var(--t-text-secondary)' }}
                                      >
                                        {subCat}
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
                                      {brand && !item.name.includes(brand) && (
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
                                      {item.per100g.fat}g · {singleServing.primaryText}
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
                                      每 100{singleServing.unit}
                                    </div>
                                  </div>
                                </button>
                              );
                            }

                            const kcalText =
                              entry.minKcal === entry.maxKcal
                                ? `${entry.minKcal} kcal`
                                : `${entry.minKcal}–${entry.maxKcal} kcal`;

                            return (
                              <button
                                key={`search-brand-${entry.brandKind}-${entry.brand}`}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  enterSearchBrandView(entry.brand, entry.brandKind, entry.items);
                                }}
                                className="w-full t-card-muted px-3 py-2.5 flex items-center justify-between text-left gap-2 active:scale-[0.99] transition"
                              >
                                <div className="flex items-center gap-1.5 min-w-0">
                                  <BrandEntityBadgeIcon kind={entry.brandKind} />
                                  <span
                                    className="text-[13px] font-bold leading-snug truncate"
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
                                  <ChevronRight
                                    className="w-4 h-4 shrink-0"
                                    style={{ color: 'var(--t-text-secondary)' }}
                                  />
                                </div>
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </>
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
                      <Sparkles className="w-3 h-3" /> {scanResult.sourceLabel}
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
                    {(() => {
                      const scanRecView = formatServingRecommendationView({
                        rec: scanRec,
                        per100g: editablePer100g,
                        baseGrams: scanResult.estimatedGrams,
                        baseRole: 'scan',
                      });
                      return (
                        <div
                          className="pt-2 flex items-center justify-between gap-2"
                          style={{ borderTop: '1px solid var(--t-border)' }}
                        >
                          <div className="min-w-0 tabular-nums">
                            <div className="text-xs font-bold">{scanRecView.headline}</div>
                            <div className="text-[10px] opacity-80 mt-0.5 flex flex-wrap gap-x-2 gap-y-0.5">
                              {scanRecView.details.map((d, idx) => (
                                <span
                                  key={idx}
                                  className={d.emphasize ? 'font-bold' : undefined}
                                  style={
                                    d.emphasize && scanRecView.limitingFactor !== 'dietary'
                                      ? { color: 'var(--t-danger)' }
                                      : undefined
                                  }
                                >
                                  {d.text}
                                </span>
                              ))}
                            </div>
                          </div>
                          {scanRec.recommendedGrams > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                const ratio =
                                  scanRec.recommendedGrams / Math.max(1, scanResult.estimatedGrams);
                                setPortionMult(
                                  Math.max(0.25, Math.min(2, Math.round(ratio * 20) / 20))
                                );
                                setScanGrams(String(scanRec.recommendedGrams));
                              }}
                              className="px-2.5 py-1 rounded-xl t-btn-accent text-[11px] font-bold shrink-0"
                            >
                              采用
                            </button>
                          )}
                        </div>
                      );
                    })()}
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
                              backgroundColor: 'var(--t-danger-soft)',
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

              {recentPhotos.length > 0 && (
                <div className="space-y-2 pt-1">
                  <div className="flex items-center justify-between text-[11px] px-0.5 tabular-nums">
                    <div className="flex items-center gap-1.5 font-bold">
                      <span>拍照记录 ({recentPhotos.length})</span>
                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full t-pill-soft">
                        24h
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setActivePhotoId(null);
                        setViewingPhoto(null);
                        void clearAllFoodPhotos();
                      }}
                      className="text-[10px] font-semibold opacity-60 hover:opacity-100 inline-flex items-center gap-0.5"
                      style={{ color: 'var(--t-danger)' }}
                    >
                      <Trash2 className="w-3 h-3" /> 清空
                    </button>
                  </div>
                  <div
                    data-no-page-swipe="true"
                    className="flex gap-2 overflow-x-auto no-scrollbar pb-1"
                  >
                    {recentPhotos.map((photo) => (
                      <div
                        key={photo.id}
                        className="shrink-0 w-[76px] space-y-1 tabular-nums"
                      >
                        <div className="relative w-[76px] h-[76px] rounded-xl overflow-hidden t-card-muted">
                          <button
                            type="button"
                            onClick={() => setViewingPhoto(photo)}
                            className="w-full h-full block active:scale-95 transition"
                            aria-label="查看拍照记录"
                          >
                            {photo.previewUrl ? (
                              <img
                                src={photo.previewUrl}
                                alt={photo.recognizedName ?? '拍照记录'}
                                className="w-full h-full object-cover"
                              />
                            ) : null}
                          </button>
                          <span className="pointer-events-none absolute left-1 top-1 px-1.5 py-0.5 rounded-full bg-black/55 text-white text-[9px] font-bold leading-none">
                            {formatPhotoRemainingLabel(photo.expiresAtMs)}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              void handleDeletePhotoRecord(photo.id);
                            }}
                            className="absolute right-1 top-1 w-5 h-5 rounded-full bg-black/55 text-white flex items-center justify-center active:scale-90 transition"
                            aria-label="删除照片"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>
                        <div className="text-[10px] font-semibold truncate leading-tight">
                          {photo.recognizedName ?? photo.time}
                        </div>
                        <div className="text-[9px] opacity-55 truncate leading-tight">
                          {photo.calories !== undefined ? `${photo.calories} kcal` : photo.time}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </ElasticScrollView>
        </div>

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
                  if (query.trim() && localMatches.length === 0) {
                    void handleAiFoodTrigger();
                  }
                }
              : () => setImeTarget(null)
          }
          submitLabel={imeTarget?.kind === 'search' ? '搜索' : '完成'}
          foods={scopedPool}
          visionSettings={visionSettings}
        />
      </GestureSheet>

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

      {/* 自定义液态玻璃时间选择器（改时间后自动重新推断餐点与本餐推荐） */}
      <TimePickerModal
        isOpen={timePickerOpen}
        initialTime={frozenPickerTime}
        onConfirm={(next) => {
          const prevMeal = mealType;
          const nextSmart = resolveSmartMealClassification({
            countryCode,
            timeStr: next,
            dayFoods,
            wakeTimeStr: sleepSchedule?.wakeTimeStr,
            bedTimeStr: sleepSchedule?.bedTimeStr,
          });
          setLogTime(next);
          setIsCustomTime(true);
          setManualMealType(null);
          if (nextSmart.mealType !== prevMeal) {
            setRefreshSeed((s) => s + 1);
          }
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

      {viewingPhoto && (
        <div
          className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
          onClick={() => setViewingPhoto(null)}
        >
          <div
            className="w-full max-w-sm t-modal-glass rounded-3xl overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative bg-black/40">
              {viewingPhoto.previewUrl && (
                <img
                  src={viewingPhoto.previewUrl}
                  alt={viewingPhoto.recognizedName ?? '拍照记录'}
                  className="w-full max-h-[52dvh] object-contain"
                />
              )}
              <button
                type="button"
                onClick={() => setViewingPhoto(null)}
                className="absolute right-3 top-3 w-8 h-8 rounded-full bg-black/55 text-white flex items-center justify-center"
                aria-label="关闭预览"
              >
                <X className="w-4 h-4" />
              </button>
              <span className="absolute left-3 top-3 px-2 py-0.5 rounded-full bg-black/55 text-white text-[10px] font-bold tabular-nums">
                {formatPhotoRemainingLabel(viewingPhoto.expiresAtMs)}
              </span>
            </div>
            <div className="p-3.5 space-y-2.5 tabular-nums">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-sm font-extrabold truncate">
                    {viewingPhoto.recognizedName ?? '未命名照片'}
                  </div>
                  <div className="text-[11px] opacity-60">
                    {viewingPhoto.date} {viewingPhoto.time}
                    {viewingPhoto.grams ? ` · ${viewingPhoto.grams}g` : ''}
                    {viewingPhoto.calories !== undefined ? ` · ${viewingPhoto.calories} kcal` : ''}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {viewingPhoto.recognitionResult && (
                  <button
                    type="button"
                    onClick={() => handleReusePhotoRecord(viewingPhoto)}
                    className="flex-1 py-2 rounded-xl t-btn-accent text-xs font-bold active:scale-95 transition"
                  >
                    载入结果
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleReanalyzePhotoRecord(viewingPhoto)}
                  className="flex-1 py-2 rounded-xl t-card-muted text-xs font-bold active:scale-95 transition"
                >
                  重新识别
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeletePhotoRecord(viewingPhoto.id)}
                  className="px-3 py-2 rounded-xl t-card-muted text-xs font-bold inline-flex items-center gap-1 shrink-0 active:scale-95 transition"
                  style={{ color: 'var(--t-danger)' }}
                >
                  <Trash2 className="w-3.5 h-3.5" /> 删除
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
