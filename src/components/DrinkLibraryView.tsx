import React, {
  memo,
  startTransition,
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Loader2,
  PenLine,
  Plus,
  Search,
  Sparkles,
  Star,
  X,
} from 'lucide-react';
import type {
  BrandEntityKind,
  CountryCode,
  FoodItem,
  VisionApiSettings,
} from '../types/health';
import type { FoodCatalogManifest } from '../types/foodCatalog';
import {
  BUILTIN_FOOD_DB,
  GI_BADGE_META,
  compareFoodNamesByPinyin,
  fuzzySearchFoods,
  getFoodSubCategory,
  isBeverageFoodItem,
  resolveFoodBrand,
  resolveFoodEntityKind,
  resolveFoodGi,
  stripBrandPrefixFromName,
} from '../data/foodDatabase';
import { buildFoodPinyinIndex } from '../data/pinyinDict';
import {
  createLatestRequestGuard,
  ensureBrandBeveragesLoaded,
  ensureCatalogManifest,
  getCachedBrandBeveragesSync,
  getCachedCatalogManifest,
  mergeDrinkCatalogDirectory,
} from '../services/foodCatalogLoader';
import {
  getActiveVisionModel,
  searchFoodNutritionWithAI,
} from '../services/visionService';
import { afterNextVsync } from '../services/vsyncScheduler';
import { triggerKeyHaptic } from '../services/hapticFeedback';
import {
  attachGestureInterruptGuards,
  findTouchById,
  shouldEndPrimaryTouch,
} from '../utils/touchTracking';
import {
  FAVORITE_INDEX_KEY,
  FOOD_INDEX_KEYS,
  buildFavoriteIndexedList,
  getIndexKeyFromClientY,
  resolveJumpIndexKey,
  type IndexedListModel,
} from '../utils/foodLibraryIndex';
import {
  DRINK_LIBRARY_SECTIONS,
  getBeverageTwoCharTag,
  groupBeveragesForSearch,
  searchHydrationBeveragesAsync,
  type DrinkLibrarySection,
  type DrinkSearchEntry,
} from '../utils/hydrationDrinks';
import {
  evaluateBeverageHealthCached,
  type BeverageDayContext,
  type BeverageHealthAssessment,
  type BeverageHealthTone,
} from '../utils/beverageHealth';
import { useModalBackLayer } from '../utils/modalBackStack';
import { AiConfigPromptModal } from './AiConfigPromptModal';
import { AiFoodEditPanel } from './AiFoodEditPanel';
import { AppImeKeyboard } from './AppImeKeyboard';
import { ElasticScrollView } from './ElasticScrollView';
import { BrandEntityBadgeIcon } from './FoodBrandIcons';
import { NutritionFactsTable } from './NutritionFactsTable';
import { SegmentedControl } from './SegmentedControl';
import { SwipeBackStack } from './SwipeBackSubpage';

export interface DrinkLibraryViewProps {
  isActive: boolean;
  countryCode: CountryCode;
  customFoods: FoodItem[];
  favoriteFoodIds: string[];
  favoriteBrands: string[];
  beverageDayCtx: BeverageDayContext;
  visionSettings: VisionApiSettings;
  onCloseLibrary: () => void;
  onPickDrink: (drink: FoodItem, recommendedMl: number) => void;
  onSaveCustomFood: (item: FoodItem) => void;
  onToggleFavoriteFood: (foodId: string) => void;
  onToggleFavoriteBrand: (brand: string) => void;
  onOpenSettings: () => void;
  onSwipeLockChange?: (locked: boolean) => void;
  onImeOpenChange?: (open: boolean) => void;
}

type ActiveDrinkBrandView = {
  brand: string;
  brandKind: BrandEntityKind;
  matchedItems?: FoodItem[];
} | null;

type DrinkImeTarget =
  | { kind: 'main' }
  | { kind: 'brand' }
  | { kind: 'ai_name'; itemId: string }
  | { kind: 'ai_brand'; itemId: string }
  | null;

type DrinkMainEntry =
  | {
      kind: 'brand_group';
      brand: string;
      brandKind: BrandEntityKind;
      count: number;
      minKcal: number;
      maxKcal: number;
      items?: FoodItem[];
    }
  | {
      kind: 'single';
      item: FoodItem;
    };

const PANE_TRANSITION_MS = 210;
const PANE_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';
const INITIAL_VISIBLE_COUNT = 24;
const BACKGROUND_INITIAL_VISIBLE_COUNT = 12;
const LOAD_MORE_STEP = 36;

function toneColor(tone: BeverageHealthTone): string {
  if (tone === 'healthy') return 'var(--t-protein)';
  if (tone === 'good') return 'var(--t-water)';
  if (tone === 'moderate') return 'var(--t-fat)';
  return 'var(--t-danger)';
}

let cachedCoreBeverages: FoodItem[] | null = null;
function getCoreBeverages(): FoodItem[] {
  if (!cachedCoreBeverages) {
    cachedCoreBeverages = BUILTIN_FOOD_DB.filter((f) => isBeverageFoodItem(f));
  }
  return cachedCoreBeverages;
}

let cachedDrinkDirEntry: {
  core: FoodItem[];
  manifest: FoodCatalogManifest | null;
  directory: ReturnType<typeof mergeDrinkCatalogDirectory>;
} | null = null;

/**
 * 后台空闲预热饮品库核心清单、目录索引与饮品拼音词库，确保打开饮品库与弹出键盘零延迟。
 */
export function warmDrinkLibraryCache(): void {
  const core = getCoreBeverages();
  const manifest = getCachedCatalogManifest();
  if (
    !cachedDrinkDirEntry ||
    cachedDrinkDirEntry.core !== core ||
    cachedDrinkDirEntry.manifest !== manifest
  ) {
    cachedDrinkDirEntry = {
      core,
      manifest,
      directory: mergeDrinkCatalogDirectory(core, manifest, {
        chineseBrandsOnly: true,
        preserveBrands: new Set<string>(),
      }),
    };
  }
  buildFoodPinyinIndex(core);
}

interface DrinkBrandRowProps {
  brand: string;
  brandKind: BrandEntityKind;
  count: number;
  isFavorite: boolean;
  onEnter: (brand: string, brandKind: BrandEntityKind) => void;
  onToggleFavorite: (brand: string) => void;
}

const DrinkBrandRow = memo<DrinkBrandRowProps>(
  ({ brand, brandKind, count, isFavorite, onEnter, onToggleFavorite }) => {
    return (
      <div className="vl-list-row w-full t-sheet-item flex items-center gap-1 pr-2">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onEnter(brand, brandKind);
          }}
          className="min-w-0 flex-1 pl-3.5 pr-1 py-2.5 flex items-center justify-between text-left gap-2 active:scale-[0.99] transition"
        >
          <div className="min-w-0 flex-1 flex items-center gap-1.5">
            <BrandEntityBadgeIcon kind={brandKind} />
            <span
              className="text-[13.5px] font-bold leading-snug truncate"
              style={{ color: 'var(--t-text-primary)' }}
            >
              {brand}
            </span>
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md t-pill-soft shrink-0 tabular-nums">
              {count} 款
            </span>
          </div>
          <ChevronRight
            className="w-4 h-4 shrink-0 opacity-60"
            style={{ color: 'var(--t-text-secondary)' }}
          />
        </button>
        <button
          type="button"
          aria-label={isFavorite ? '取消收藏' : '收藏'}
          onClick={(e) => {
            e.stopPropagation();
            triggerKeyHaptic('key');
            onToggleFavorite(brand);
          }}
          className="p-1.5 rounded-full shrink-0 active:scale-90 transition"
        >
          <Star
            className="w-3.5 h-3.5"
            fill={isFavorite ? 'currentColor' : 'none'}
            style={{
              color: isFavorite ? 'var(--t-fat)' : 'var(--t-text-secondary)',
              opacity: isFavorite ? 1 : 0.42,
            }}
          />
        </button>
      </div>
    );
  }
);
DrinkBrandRow.displayName = 'DrinkBrandRow';

interface DrinkItemCardProps {
  drink: FoodItem;
  displayName: string;
  assessment: BeverageHealthAssessment;
  isFavorite: boolean;
  isExpanded: boolean;
  onPick: (drink: FoodItem, recommendedMl: number) => void;
  onToggleExpand: (drinkId: string) => void;
  onToggleFavorite: (drinkId: string) => void;
}

const DrinkItemCard = memo<DrinkItemCardProps>(
  ({
    drink,
    displayName,
    assessment,
    isFavorite,
    isExpanded,
    onPick,
    onToggleExpand,
    onToggleFavorite,
  }) => {
    const tag = getBeverageTwoCharTag(drink);
    const giKey = resolveFoodGi(drink);
    const gi = GI_BADGE_META[giKey];
    const fg = toneColor(assessment.tone);
    const isCaution = assessment.tone === 'caution' || assessment.recommendedMl <= 0;

    return (
      <div className={`${!isExpanded ? 'vl-list-row ' : ''}t-sheet-item overflow-hidden`}>
        <div className="flex items-center gap-0.5 pr-2">
          <button
            type="button"
            onClick={() => onPick(drink, assessment.recommendedMl)}
            className="min-w-0 flex-1 pl-3 pr-1 py-2.5 flex flex-col gap-1.5 text-left active:scale-[0.99] transition"
          >
            {/* 第 1 行：名称 + 右侧单行主结论（去胶囊化，仅高风险保留浅红底） */}
            <div className="w-full flex items-center justify-between gap-2 min-w-0">
              <span
                className="text-[13.5px] font-bold leading-snug truncate"
                style={{ color: 'var(--t-text-primary)' }}
              >
                {displayName}
              </span>
              {isCaution ? (
                <span
                  className="text-[11px] font-bold px-1.5 py-0.5 rounded-md whitespace-nowrap leading-none shrink-0 tabular-nums"
                  style={{ backgroundColor: 'var(--t-danger-soft)', color: 'var(--t-danger)' }}
                >
                  {assessment.recommendedText}
                </span>
              ) : (
                <span
                  className="text-[11.5px] font-bold whitespace-nowrap leading-none shrink-0 tabular-nums"
                  style={{ color: fg }}
                >
                  {assessment.recommendedText}
                </span>
              )}
            </div>

            {/* 第 2 行：极简圆点元信息条（二字标签 · ● 健康度 · 低/中GI 或 高GI 微标） */}
            <div
              className="flex items-center gap-1.5 flex-wrap text-[11px] leading-none"
              style={{ color: 'var(--t-text-secondary)' }}
            >
              <span className="font-medium">{tag}</span>
              <span aria-hidden="true" className="opacity-35">·</span>
              <span className="inline-flex items-center gap-1 font-semibold" style={{ color: fg }}>
                <span
                  aria-hidden="true"
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ backgroundColor: fg }}
                />
                {assessment.healthLabel}
              </span>
              <span aria-hidden="true" className="opacity-35">·</span>
              {giKey === 'high' ? (
                <span
                  className="text-[10px] font-bold px-1.5 py-0.5 rounded leading-none shrink-0"
                  style={{ backgroundColor: 'var(--t-danger-soft)', color: 'var(--t-danger)' }}
                >
                  {gi.label}
                </span>
              ) : (
                <span className="font-medium">{gi.label}</span>
              )}
            </div>
          </button>

          <button
            type="button"
            onClick={() => onToggleExpand(drink.id)}
            aria-label="营养成分"
            className="p-1.5 rounded-full shrink-0 active:scale-90 transition"
          >
            <ChevronDown
              className={`w-3.5 h-3.5 transition ${isExpanded ? 'rotate-180' : ''}`}
              style={{ color: 'var(--t-text-secondary)', opacity: 0.7 }}
            />
          </button>
          <button
            type="button"
            aria-label={isFavorite ? '取消收藏' : '收藏'}
            onClick={(e) => {
              e.stopPropagation();
              triggerKeyHaptic('key');
              onToggleFavorite(drink.id);
            }}
            className="p-1.5 rounded-full shrink-0 active:scale-90 transition"
          >
            <Star
              className="w-3.5 h-3.5"
              fill={isFavorite ? 'currentColor' : 'none'}
              style={{
                color: isFavorite ? 'var(--t-fat)' : 'var(--t-text-secondary)',
                opacity: isFavorite ? 1 : 0.42,
              }}
            />
          </button>
        </div>

        {isExpanded && (
          <div className="px-3 pb-3 pt-2" style={{ borderTop: '1px solid var(--t-border)' }}>
            <NutritionFactsTable item={drink} compact />
          </div>
        )}
      </div>
    );
  }
);
DrinkItemCard.displayName = 'DrinkItemCard';

export const DrinkLibraryView: React.FC<DrinkLibraryViewProps> = memo(
  ({
    isActive,
    countryCode,
    customFoods,
    favoriteFoodIds,
    favoriteBrands,
    beverageDayCtx,
    visionSettings,
    onCloseLibrary,
    onPickDrink,
    onSaveCustomFood,
    onToggleFavoriteFood,
    onToggleFavoriteBrand,
    onOpenSettings,
    onSwipeLockChange,
    onImeOpenChange,
  }) => {
    const [query, setQuery] = useState('');
    const deferredQuery = useDeferredValue(query);
    const [brandQuery, setBrandQuery] = useState('');
    const deferredBrandQuery = useDeferredValue(brandQuery);
    const [imeTarget, setImeTarget] = useState<DrinkImeTarget>(null);
    const isGlobalSearching = deferredQuery.trim().length > 0;

    const [activeSection, setActiveSection] = useState<DrinkLibrarySection>('品牌好物');
    const [mountedSections, setMountedSections] = useState<Record<DrinkLibrarySection, boolean>>({
      品牌好物: true,
      常规饮品: false,
    });
    const [sectionVisibleCounts, setSectionVisibleCounts] = useState<
      Record<DrinkLibrarySection, number>
    >({
      品牌好物: INITIAL_VISIBLE_COUNT,
      常规饮品: BACKGROUND_INITIAL_VISIBLE_COUNT,
    });
    const [searchVisibleCount, setSearchVisibleCount] = useState(INITIAL_VISIBLE_COUNT);
    const [brandVisibleCount, setBrandVisibleCount] = useState(INITIAL_VISIBLE_COUNT);

    const [activeBrandView, setActiveBrandView] = useState<ActiveDrinkBrandView>(null);
    const [mainExpandedId, setMainExpandedId] = useState<string | null>(null);
    const [brandExpandedId, setBrandExpandedId] = useState<string | null>(null);
    const [expandedAiId, setExpandedAiId] = useState<string | null>(null);

    const [catalogManifest, setCatalogManifest] = useState<FoodCatalogManifest | null>(() =>
      getCachedCatalogManifest()
    );
    const [searchResults, setSearchResults] = useState<FoodItem[]>([]);
    const [searchLoading, setSearchLoading] = useState(false);
    const [searchOffline, setSearchOffline] = useState(false);
    const [loadedBrandState, setLoadedBrandState] = useState<{
      brand: string;
      items: FoodItem[];
      loading: boolean;
      error: string | null;
    }>({ brand: '', items: [], loading: false, error: null });

    // AI 搜索状态
    const [aiResults, setAiResults] = useState<FoodItem[]>([]);
    const [editingAiId, setEditingAiId] = useState<string | null>(null);
    const [isQueryingAi, setIsQueryingAi] = useState(false);
    const [aiQueryError, setAiQueryError] = useState<string | null>(null);
    const [showAiConfigPrompt, setShowAiConfigPrompt] = useState(false);
    const [savedAiIds, setSavedAiIds] = useState<Record<string, boolean>>({});
    const [createdTip, setCreatedTip] = useState<string | null>(null);

    const [activeIndexKey, setActiveIndexKey] = useState<string>('A');
    const [scrubberBubbleKey, setScrubberBubbleKey] = useState<string | null>(null);
    const [railSpaceSufficient, setRailSpaceSufficient] = useState(true);

    const activeAiModel = getActiveVisionModel(visionSettings);
    const hasAiApi = Boolean(activeAiModel?.apiKey.trim());

    const searchGuardRef = useRef(createLatestRequestGuard());
    const brandLoadGuardRef = useRef(createLatestRequestGuard());
    const swipeContainerRef = useRef<HTMLDivElement | null>(null);
    const paneRefs = useRef<Array<HTMLDivElement | null>>([null, null]);
    const brandScrollerRef = useRef<HTMLDivElement | null>(null);
    const regularScrollerRef = useRef<HTMLDivElement | null>(null);
    const searchScrollerRef = useRef<HTMLDivElement | null>(null);
    const brandDetailScrollerRef = useRef<HTMLDivElement | null>(null);
    const activeBrandViewRef = useRef<ActiveDrinkBrandView>(activeBrandView);
    activeBrandViewRef.current = activeBrandView;
    const sectionNodeMapsRef = useRef<Record<DrinkLibrarySection, Map<string, HTMLDivElement>>>({
      品牌好物: new Map(),
      常规饮品: new Map(),
    });
    const sectionIndexKeyRef = useRef<Record<DrinkLibrarySection, string>>({
      品牌好物: 'A',
      常规饮品: 'A',
    });
    const activeSectionRef = useRef<DrinkLibrarySection>(activeSection);
    activeSectionRef.current = activeSection;
    const activeSectionIdxRef = useRef<number>(DRINK_LIBRARY_SECTIONS.indexOf(activeSection));
    activeSectionIdxRef.current = DRINK_LIBRARY_SECTIONS.indexOf(activeSection);
    const paneAnimTimerRef = useRef<number | null>(null);
    const paneCleanupRef = useRef<(() => void) | null>(null);
    const bubbleTimerRef = useRef<number | null>(null);
    const pendingJumpKeyRef = useRef<string | null>(null);

    const favoriteFoodIdSet = useMemo(() => new Set(favoriteFoodIds), [favoriteFoodIds]);
    const favoriteBrandSet = useMemo(() => new Set(favoriteBrands), [favoriteBrands]);

    const coreBeverages = useMemo(() => {
      const customDrinks = customFoods.filter((f) => isBeverageFoodItem(f));
      const base = getCoreBeverages();
      return customDrinks.length > 0 ? [...customDrinks, ...base] : base;
    }, [customFoods]);

    const customPreserveBrands = useMemo(() => {
      const s = new Set<string>();
      for (const f of customFoods) {
        if (!isBeverageFoodItem(f)) continue;
        const b = resolveFoodBrand(f);
        if (b) s.add(b);
      }
      return s;
    }, [customFoods]);

    useEffect(() => {
      onImeOpenChange?.(imeTarget !== null);
    }, [imeTarget, onImeOpenChange]);

    useEffect(() => {
      if (!isActive) return;
      let alive = true;
      const cached = getCachedCatalogManifest();
      if (cached) {
        setCatalogManifest(cached);
      } else {
        void ensureCatalogManifest().then((m) => {
          if (alive && m) setCatalogManifest(m);
        });
      }
      // 空闲后挂载另一分页，首帧仅渲染约 24 条品牌行，零打开延迟
      const mountTimer = window.setTimeout(() => {
        if (!alive) return;
        startTransition(() => {
          setMountedSections((prev) =>
            prev.品牌好物 && prev.常规饮品 ? prev : { 品牌好物: true, 常规饮品: true }
          );
        });
      }, 220);
      return () => {
        alive = false;
        window.clearTimeout(mountTimer);
      };
    }, [isActive]);

    // 处于二级「品牌详情」或「常规饮品」时锁定外层右滑关闭饮品库
    useEffect(() => {
      if (!onSwipeLockChange) return;
      const shouldLockOuter =
        isActive &&
        (Boolean(activeBrandView) || (!isGlobalSearching && activeSection === '常规饮品'));
      onSwipeLockChange(shouldLockOuter);
      return () => {
        onSwipeLockChange(false);
      };
    }, [isActive, activeBrandView, isGlobalSearching, activeSection, onSwipeLockChange]);

    const exitBrandView = useCallback(() => {
      setImeTarget(null);
      setBrandExpandedId(null);
      setBrandQuery('');
      setActiveBrandView(null);
    }, []);

    useModalBackLayer(
      isActive && activeBrandView !== null,
      exitBrandView,
      'hydration-drink-brand'
    );
    useModalBackLayer(
      isActive && imeTarget !== null,
      () => setImeTarget(null),
      'hydration-drink-ime'
    );

    const drinkDirectory = useMemo(() => {
      if (
        customPreserveBrands.size === 0 &&
        cachedDrinkDirEntry &&
        cachedDrinkDirEntry.core === coreBeverages &&
        cachedDrinkDirEntry.manifest === catalogManifest
      ) {
        return cachedDrinkDirEntry.directory;
      }
      const dir = mergeDrinkCatalogDirectory(coreBeverages, catalogManifest, {
        chineseBrandsOnly: true,
        preserveBrands: customPreserveBrands,
      });
      if (customPreserveBrands.size === 0) {
        cachedDrinkDirEntry = { core: coreBeverages, manifest: catalogManifest, directory: dir };
      }
      return dir;
    }, [coreBeverages, catalogManifest, customPreserveBrands]);

    const existingBrandMap = useMemo(() => {
      const m = new Map<string, BrandEntityKind>();
      for (const b of drinkDirectory.brands) m.set(b.brand, b.brandKind);
      return m;
    }, [drinkDirectory]);

    const { sectionModels, sectionHeaderCounts } = useMemo(() => {
      const brandEntries: DrinkMainEntry[] = drinkDirectory.brands.map((b) => ({
        kind: 'brand_group',
        brand: b.brand,
        brandKind: b.brandKind,
        count: b.count,
        minKcal: b.minKcal,
        maxKcal: b.maxKcal,
      }));
      const regularEntries: DrinkMainEntry[] = drinkDirectory.regulars.map((item) => ({
        kind: 'single',
        item,
      }));

      const buildOpts = {
        getSortName: (entry: DrinkMainEntry) =>
          entry.kind === 'brand_group' ? entry.brand : entry.item.name,
        isFavorite: (entry: DrinkMainEntry) =>
          entry.kind === 'brand_group'
            ? favoriteBrandSet.has(entry.brand)
            : favoriteFoodIdSet.has(entry.item.id),
        alreadySorted: true,
      };

      const models: Record<DrinkLibrarySection, IndexedListModel<DrinkMainEntry>> = {
        品牌好物: buildFavoriteIndexedList(brandEntries, buildOpts),
        常规饮品: buildFavoriteIndexedList(regularEntries, buildOpts),
      };

      const brandTotalItems = drinkDirectory.brands.reduce((s, e) => s + e.count, 0);
      const counts: Record<DrinkLibrarySection, string> = {
        品牌好物: `${brandEntries.length} 个 · ${brandTotalItems} 款`,
        常规饮品: `${regularEntries.length} 项`,
      };
      return { sectionModels: models, sectionHeaderCounts: counts };
    }, [drinkDirectory, favoriteBrandSet, favoriteFoodIdSet]);

    // 搜索
    useEffect(() => {
      if (!isActive || !isGlobalSearching) {
        setSearchLoading(false);
        setSearchOffline(false);
        return;
      }
      const token = searchGuardRef.current.next();
      setSearchLoading(true);
      setSearchOffline(false);
      void searchHydrationBeveragesAsync(deferredQuery, customFoods, 'all').then((res) => {
        if (!searchGuardRef.current.isCurrent(token)) return;
        setSearchResults(res.items);
        setSearchOffline(res.offlineFallback);
        setSearchLoading(false);
      });
    }, [isActive, isGlobalSearching, deferredQuery, customFoods]);

    useEffect(() => {
      if (!isGlobalSearching) return;
      setSearchVisibleCount(INITIAL_VISIBLE_COUNT);
      setMainExpandedId(null);
    }, [deferredQuery, isGlobalSearching]);

    const searchEntries: DrinkSearchEntry[] = useMemo(() => {
      if (!isGlobalSearching) return [];
      const base =
        searchResults.length > 0
          ? searchResults
          : fuzzySearchFoods(deferredQuery.trim(), coreBeverages);
      return groupBeveragesForSearch(base);
    }, [isGlobalSearching, searchResults, deferredQuery, coreBeverages]);

    const updateQuery = useCallback((next: string) => {
      setQuery(next);
      setAiResults([]);
      setEditingAiId(null);
      setExpandedAiId(null);
      setAiQueryError(null);
    }, []);

    const handleAiTrigger = useCallback(async () => {
      const q = query.trim();
      if (!q) return;
      setImeTarget(null);
      if (!hasAiApi) {
        setShowAiConfigPrompt(true);
        return;
      }
      setIsQueryingAi(true);
      setAiQueryError(null);
      setEditingAiId(null);
      setExpandedAiId(null);
      try {
        const res = await searchFoodNutritionWithAI(q, 'all', visionSettings, countryCode);
        if (res.length === 0) {
          setAiQueryError('未查到该饮品数据');
        }
        setAiResults(res);
      } catch (err) {
        setAiQueryError(err instanceof Error ? err.message : 'AI 查询失败');
      } finally {
        setIsQueryingAi(false);
      }
    }, [query, hasAiApi, visionSettings, countryCode]);

    const handleUpdateAiItem = useCallback((updated: FoodItem) => {
      setAiResults((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
      setSavedAiIds((prev) => {
        if (!prev[updated.id]) return prev;
        const next = { ...prev };
        delete next[updated.id];
        return next;
      });
    }, []);

    const normalizeAiDrinkItem = useCallback((item: FoodItem): FoodItem => {
      const trimmedBrand = (item.brand ?? '').trim();
      const rawSub = getFoodSubCategory(item);
      return {
        ...item,
        id: `custom-drink-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        name: item.name.trim(),
        brand: trimmedBrand || undefined,
        brandKind: trimmedBrand
          ? item.brandKind ?? resolveFoodEntityKind(item) ?? 'brand'
          : undefined,
        category: '饮品',
        libraryCategory: '乳品饮品',
        subCategory: rawSub === '乳品' ? '乳品' : '饮料',
        origin: item.origin === '全球库' || item.origin === 'USDA库' ? item.origin : 'AI导入',
        giLevel: resolveFoodGi(item),
        energyWarning: false,
      };
    }, []);

    const handleImportAiItem = useCallback(
      (item: FoodItem) => {
        const trimmedBrand = (item.brand ?? '').trim();
        if ((item.brandKind === 'store' || item.brandKind === 'brand') && !trimmedBrand) {
          setAiQueryError(
            item.brandKind === 'store'
              ? '请先在编辑信息中填写门店名称'
              : '请先在编辑信息中填写品牌名称'
          );
          setEditingAiId(item.id);
          return;
        }
        setAiQueryError(null);
        const normalized = normalizeAiDrinkItem(item);
        onSaveCustomFood(normalized);
        setSavedAiIds((prev) => ({ ...prev, [item.id]: true }));
        setEditingAiId(null);
        setCreatedTip(`已加入「${normalized.brand ? `品牌好物 · ${normalized.brand}` : '常规饮品'}」：${normalized.name}`);
        window.setTimeout(() => setCreatedTip(null), 2600);
      },
      [normalizeAiDrinkItem, onSaveCustomFood]
    );

    const enterBrandView = useCallback(
      (brand: string, brandKind: BrandEntityKind, matchedItems?: FoodItem[]) => {
        triggerKeyHaptic('key');
        setImeTarget(null);
        setBrandQuery('');
        setBrandExpandedId(null);
        setBrandVisibleCount(INITIAL_VISIBLE_COUNT);
        setActiveBrandView({ brand, brandKind, matchedItems });

        if (matchedItems && matchedItems.length > 0) {
          setLoadedBrandState({ brand, items: matchedItems, loading: false, error: null });
          return;
        }

        const cached = getCachedBrandBeveragesSync(brand, coreBeverages);
        if (cached && cached.length > 0) {
          setLoadedBrandState({ brand, items: cached, loading: false, error: null });
          return;
        }

        const token = brandLoadGuardRef.current.next();
        const localMatches = coreBeverages.filter((f) => resolveFoodBrand(f) === brand);
        setLoadedBrandState({ brand, items: localMatches, loading: true, error: null });
        void ensureBrandBeveragesLoaded(brand, coreBeverages).then((res) => {
          if (!brandLoadGuardRef.current.isCurrent(token)) return;
          setLoadedBrandState({
            brand,
            items: res.items,
            loading: false,
            error:
              res.offlineFallback && res.items.length === 0 ? '离线状态下暂无法加载该品牌' : null,
          });
        });
      },
      [coreBeverages]
    );

    const activeBrandAllItems = useMemo(() => {
      if (!activeBrandView) return [];
      if (activeBrandView.matchedItems && activeBrandView.matchedItems.length > 0) {
        return activeBrandView.matchedItems;
      }
      if (loadedBrandState.brand === activeBrandView.brand) {
        return loadedBrandState.items;
      }
      return coreBeverages
        .filter((f) => resolveFoodBrand(f) === activeBrandView.brand)
        .sort((a, b) =>
          compareFoodNamesByPinyin(
            stripBrandPrefixFromName(a.name, activeBrandView.brand),
            stripBrandPrefixFromName(b.name, activeBrandView.brand)
          )
        );
    }, [activeBrandView, loadedBrandState, coreBeverages]);

    const activeBrandOrderedItems = useMemo(() => {
      if (!activeBrandView) return [];
      const q = deferredBrandQuery.trim();
      const list = q ? fuzzySearchFoods(q, activeBrandAllItems) : activeBrandAllItems;
      if (q) return list;
      const favs: FoodItem[] = [];
      const rest: FoodItem[] = [];
      for (const it of list) {
        if (favoriteFoodIdSet.has(it.id)) favs.push(it);
        else rest.push(it);
      }
      return [...favs, ...rest];
    }, [activeBrandView, activeBrandAllItems, deferredBrandQuery, favoriteFoodIdSet]);

    useEffect(() => {
      if (!activeBrandView) return;
      setBrandVisibleCount(INITIAL_VISIBLE_COUNT);
      setBrandExpandedId(null);
    }, [activeBrandView?.brand, deferredBrandQuery]);

    const evaluateDrink = useCallback(
      (drink: FoodItem) => evaluateBeverageHealthCached(drink, beverageDayCtx),
      [beverageDayCtx]
    );

    const handleToggleMainExpand = useCallback((id: string) => {
      setMainExpandedId((prev) => (prev === id ? null : id));
    }, []);
    const handleToggleBrandExpand = useCallback((id: string) => {
      setBrandExpandedId((prev) => (prev === id ? null : id));
    }, []);

    // 2 面板 GPU 切换
    const clearPaneAnim = useCallback(() => {
      if (paneAnimTimerRef.current !== null) {
        window.clearTimeout(paneAnimTimerRef.current);
        paneAnimTimerRef.current = null;
      }
      if (paneCleanupRef.current) {
        const fn = paneCleanupRef.current;
        paneCleanupRef.current = null;
        fn();
      }
    }, []);

    const settlePanes = useCallback((activeIdx: number) => {
      paneRefs.current.forEach((pane, i) => {
        if (!pane) return;
        pane.style.transition = '';
        pane.style.willChange = 'auto';
        pane.style.visibility = i === activeIdx ? '' : 'hidden';
        pane.style.opacity = i === activeIdx ? '' : '0';
        pane.style.transform = `translate3d(${(i - activeIdx) * 100}%, 0, 0)`;
      });
    }, []);

    const selectSection = useCallback(
      (nextSection: DrinkLibrarySection) => {
        const curIdx = activeSectionIdxRef.current;
        const nextIdx = DRINK_LIBRARY_SECTIONS.indexOf(nextSection);
        if (nextIdx < 0 || nextIdx === curIdx) return;
        setMountedSections((prev) =>
          prev[nextSection] ? prev : { ...prev, [nextSection]: true }
        );
        clearPaneAnim();
        const fromPane = paneRefs.current[curIdx];
        const toPane = paneRefs.current[nextIdx];
        const dir = nextIdx > curIdx ? 1 : -1;

        if (fromPane && toPane) {
          fromPane.style.visibility = '';
          fromPane.style.opacity = '';
          fromPane.style.willChange = 'transform';
          fromPane.style.transition = 'none';
          fromPane.style.transform = 'translate3d(0, 0, 0)';

          toPane.style.visibility = '';
          toPane.style.opacity = '';
          toPane.style.willChange = 'transform';
          toPane.style.transition = 'none';
          toPane.style.transform = `translate3d(${dir * 100}%, 0, 0)`;

          let done = false;
          const finish = () => {
            if (done) return;
            done = true;
            cancelVsync();
            settlePanes(nextIdx);
          };
          const cancelVsync = afterNextVsync(() => {
            if (done) return;
            fromPane.style.transition = `transform ${PANE_TRANSITION_MS}ms ${PANE_EASING}`;
            fromPane.style.transform = `translate3d(${-dir * 100}%, 0, 0)`;
            toPane.style.transition = `transform ${PANE_TRANSITION_MS}ms ${PANE_EASING}`;
            toPane.style.transform = 'translate3d(0, 0, 0)';
          });
          paneCleanupRef.current = () => {
            done = true;
            cancelVsync();
          };
          paneAnimTimerRef.current = window.setTimeout(finish, PANE_TRANSITION_MS + 35);
        }

        activeSectionIdxRef.current = nextIdx;
        activeSectionRef.current = nextSection;
        setActiveSection(nextSection);
        setActiveIndexKey(sectionIndexKeyRef.current[nextSection]);
      },
      [clearPaneAnim, settlePanes]
    );

    useLayoutEffect(() => {
      settlePanes(activeSectionIdxRef.current);
      return clearPaneAnim;
    }, [isActive, isGlobalSearching, mountedSections.常规饮品, settlePanes, clearPaneAnim]);

    // 滚动自动加载更多
    useEffect(() => {
      if (!isActive) return;
      const scroller = activeBrandView
        ? brandDetailScrollerRef.current
        : isGlobalSearching
          ? searchScrollerRef.current
          : activeSection === '品牌好物'
            ? brandScrollerRef.current
            : regularScrollerRef.current;
      if (!scroller) return;

      let rafId: number | null = null;
      const onScroll = () => {
        if (rafId !== null) return;
        rafId = window.requestAnimationFrame(() => {
          rafId = null;
          if (scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight > 420) return;
          if (activeBrandView) {
            setBrandVisibleCount((prev) =>
              prev < activeBrandOrderedItems.length
                ? Math.min(activeBrandOrderedItems.length, prev + LOAD_MORE_STEP)
                : prev
            );
          } else if (isGlobalSearching) {
            setSearchVisibleCount((prev) =>
              prev < searchEntries.length
                ? Math.min(searchEntries.length, prev + LOAD_MORE_STEP)
                : prev
            );
          } else {
            const sec = activeSection;
            const total = sectionModels[sec].rows.length;
            setSectionVisibleCounts((prev) =>
              prev[sec] < total ? { ...prev, [sec]: Math.min(total, prev[sec] + LOAD_MORE_STEP) } : prev
            );
          }
        });
      };
      scroller.addEventListener('scroll', onScroll, { passive: true });
      return () => {
        if (rafId !== null) window.cancelAnimationFrame(rafId);
        scroller.removeEventListener('scroll', onScroll);
      };
    }, [
      isActive,
      activeBrandView,
      isGlobalSearching,
      activeSection,
      activeBrandOrderedItems.length,
      searchEntries.length,
      sectionModels,
    ]);

    // 水平跟手拖动
    useEffect(() => {
      const el = swipeContainerRef.current;
      if (!el || !isActive || isGlobalSearching || activeBrandView) return;

      let activeTouchId: number | null = null;
      let startX = 0;
      let startY = 0;
      let lastX = 0;
      let lastTs = 0;
      let velocityX = 0;
      let mode: 'idle' | 'pending' | 'dragging' | 'blocked' = 'idle';
      let targetIdx: number | null = null;

      const reset = () => {
        activeTouchId = null;
        mode = 'idle';
        targetIdx = null;
      };

      const onTouchStart = (e: TouchEvent) => {
        if (e.touches.length !== 1 || activeTouchId !== null) return;
        const target = e.target as HTMLElement | null;
        if (target?.closest('[data-no-swipe-back="true"]')) return;
        setMountedSections((prev) =>
          prev.品牌好物 && prev.常规饮品 ? prev : { 品牌好物: true, 常规饮品: true }
        );
        const t = e.touches[0];
        activeTouchId = t.identifier;
        startX = t.clientX;
        startY = t.clientY;
        lastX = startX;
        lastTs = performance.now();
        velocityX = 0;
        mode = 'pending';
        targetIdx = null;
      };

      const onTouchMove = (e: TouchEvent) => {
        if (activeTouchId === null || mode === 'idle' || mode === 'blocked') return;
        const t = findTouchById(e.touches, activeTouchId);
        if (!t) return;
        const dx = t.clientX - startX;
        const dy = t.clientY - startY;
        const now = performance.now();
        const dt = Math.max(1, now - lastTs);
        velocityX = (t.clientX - lastX) / dt;
        lastX = t.clientX;
        lastTs = now;

        if (mode === 'pending') {
          if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
            mode = 'blocked';
            return;
          }
          if (Math.abs(dx) < 8) return;
          const curIdx = activeSectionIdxRef.current;
          if (curIdx === 0 && dx > 0) {
            mode = 'blocked';
            return;
          }
          if (curIdx === 1 && dx < 0) {
            mode = 'blocked';
            return;
          }
          clearPaneAnim();
          targetIdx = dx < 0 ? 1 : 0;
          mode = 'dragging';
          const curPane = paneRefs.current[curIdx];
          const nextPane = paneRefs.current[targetIdx];
          if (curPane && nextPane) {
            curPane.style.visibility = '';
            curPane.style.opacity = '';
            curPane.style.transition = 'none';
            curPane.style.willChange = 'transform';
            nextPane.style.visibility = '';
            nextPane.style.opacity = '';
            nextPane.style.transition = 'none';
            nextPane.style.willChange = 'transform';
          }
        }

        if (mode === 'dragging' && targetIdx !== null) {
          if (e.cancelable) e.preventDefault();
          e.stopPropagation();
          const width = Math.max(1, el.clientWidth);
          const curIdx = activeSectionIdxRef.current;
          const dir = targetIdx > curIdx ? 1 : -1;
          const clampedDx =
            dir > 0 ? Math.max(-width, Math.min(0, dx)) : Math.min(width, Math.max(0, dx));
          const curPane = paneRefs.current[curIdx];
          const nextPane = paneRefs.current[targetIdx];
          if (curPane) curPane.style.transform = `translate3d(${clampedDx}px, 0, 0)`;
          if (nextPane) {
            nextPane.style.transform = `translate3d(${clampedDx + dir * width}px, 0, 0)`;
          }
        }
      };

      const onTouchEnd = (e: TouchEvent) => {
        if (activeTouchId === null) return;
        if (!shouldEndPrimaryTouch(e, activeTouchId)) return;
        if (mode === 'dragging' && targetIdx !== null) {
          const width = Math.max(1, el.clientWidth);
          const curIdx = activeSectionIdxRef.current;
          const dir = targetIdx > curIdx ? 1 : -1;
          const dx = lastX - startX;
          const commit =
            dir > 0
              ? dx <= -width * 0.28 || velocityX < -0.32
              : dx >= width * 0.28 || velocityX > 0.32;
          const curPane = paneRefs.current[curIdx];
          const nextPane = paneRefs.current[targetIdx];
          const destIdx = commit ? targetIdx : curIdx;

          if (curPane && nextPane) {
            curPane.style.transition = `transform ${PANE_TRANSITION_MS}ms ${PANE_EASING}`;
            nextPane.style.transition = `transform ${PANE_TRANSITION_MS}ms ${PANE_EASING}`;
            if (commit) {
              curPane.style.transform = `translate3d(${-dir * 100}%, 0, 0)`;
              nextPane.style.transform = 'translate3d(0, 0, 0)';
            } else {
              curPane.style.transform = 'translate3d(0, 0, 0)';
              nextPane.style.transform = `translate3d(${dir * 100}%, 0, 0)`;
            }
            paneAnimTimerRef.current = window.setTimeout(() => {
              settlePanes(destIdx);
            }, PANE_TRANSITION_MS + 35);
          }

          if (commit) {
            const nextSec = DRINK_LIBRARY_SECTIONS[targetIdx];
            activeSectionIdxRef.current = targetIdx;
            activeSectionRef.current = nextSec;
            setActiveSection(nextSec);
            setActiveIndexKey(sectionIndexKeyRef.current[nextSec]);
          }
        }
        reset();
      };

      const detachGuards = attachGestureInterruptGuards(() => {
        if (mode === 'dragging') settlePanes(activeSectionIdxRef.current);
        reset();
      });
      el.addEventListener('touchstart', onTouchStart, { passive: true });
      el.addEventListener('touchmove', onTouchMove, { passive: false });
      el.addEventListener('touchend', onTouchEnd, { passive: true });
      el.addEventListener('touchcancel', onTouchEnd, { passive: true });

      return () => {
        detachGuards();
        el.removeEventListener('touchstart', onTouchStart);
        el.removeEventListener('touchmove', onTouchMove);
        el.removeEventListener('touchend', onTouchEnd);
        el.removeEventListener('touchcancel', onTouchEnd);
      };
    }, [isActive, isGlobalSearching, activeBrandView, clearPaneAnim, settlePanes]);

    // 冻结二级页期间的可用高度检查，确保一级字母跳转条全程稳定挂载不闪烁
    useEffect(() => {
      if (imeTarget !== null && imeTarget.kind !== 'brand') {
        setScrubberBubbleKey(null);
      }
      if (!isActive) return;
      const node = swipeContainerRef.current;
      if (!node) return;
      const updateHeight = () => {
        if (activeBrandViewRef.current !== null) return;
        setRailSpaceSufficient(node.clientHeight >= 220);
      };
      updateHeight();
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver(updateHeight);
      observer.observe(node);
      return () => observer.disconnect();
    }, [isActive, imeTarget, isGlobalSearching]);

    const mainIndexedModel = sectionModels[activeSection];
    const showIndexRail = Boolean(
      !isGlobalSearching &&
        (imeTarget === null || imeTarget.kind === 'brand') &&
        railSpaceSufficient &&
        mainIndexedModel.rows.length > 0
    );

    const scheduleHideBubble = useCallback(() => {
      if (bubbleTimerRef.current !== null) window.clearTimeout(bubbleTimerRef.current);
      bubbleTimerRef.current = window.setTimeout(() => setScrubberBubbleKey(null), 420);
    }, []);

    useEffect(() => {
      return () => {
        if (bubbleTimerRef.current !== null) window.clearTimeout(bubbleTimerRef.current);
      };
    }, []);

    const scrollToSectionKey = useCallback((key: string): boolean => {
      const sec = activeSectionRef.current;
      const scroller = sec === '品牌好物' ? brandScrollerRef.current : regularScrollerRef.current;
      const targetNode = sectionNodeMapsRef.current[sec].get(key);
      if (!scroller || !targetNode) return false;
      scroller.scrollTop = Math.max(0, targetNode.offsetTop - 4);
      return true;
    }, []);

    useLayoutEffect(() => {
      const pending = pendingJumpKeyRef.current;
      if (!pending) return;
      if (scrollToSectionKey(pending)) {
        pendingJumpKeyRef.current = null;
      }
    }, [sectionVisibleCounts, activeSection, scrollToSectionKey]);

    const jumpToIndexKey = useCallback(
      (rawKey: string) => {
        const sec = activeSectionRef.current;
        const model = sectionModels[sec];
        const resolved = resolveJumpIndexKey(rawKey, model.availableKeys);
        if (!resolved) return;
        if (resolved !== activeIndexKey) {
          triggerKeyHaptic('key');
        }
        setActiveIndexKey(resolved);
        sectionIndexKeyRef.current[sec] = resolved;
        setScrubberBubbleKey(resolved);

        const startIdx = model.keyToStartIndex.get(resolved) ?? 0;
        if (startIdx >= sectionVisibleCounts[sec]) {
          pendingJumpKeyRef.current = resolved;
          setSectionVisibleCounts((prev) => ({
            ...prev,
            [sec]: Math.min(model.rows.length, Math.max(prev[sec], startIdx + LOAD_MORE_STEP)),
          }));
          return;
        }
        if (!scrollToSectionKey(resolved)) {
          pendingJumpKeyRef.current = resolved;
        }
      },
      [sectionModels, activeIndexKey, sectionVisibleCounts, scrollToSectionKey]
    );

    const imeValue = (() => {
      if (!imeTarget) return '';
      if (imeTarget.kind === 'main') return query;
      if (imeTarget.kind === 'brand') return brandQuery;
      if (imeTarget.kind === 'ai_name') {
        return aiResults.find((it) => it.id === imeTarget.itemId)?.name ?? '';
      }
      return aiResults.find((it) => it.id === imeTarget.itemId)?.brand ?? '';
    })();

    const handleImeChange = useCallback(
      (next: string) => {
        if (!imeTarget) return;
        if (imeTarget.kind === 'main') {
          updateQuery(next);
          return;
        }
        if (imeTarget.kind === 'brand') {
          setBrandQuery(next);
          return;
        }
        const target = aiResults.find((it) => it.id === imeTarget.itemId);
        if (!target) return;
        handleUpdateAiItem(
          imeTarget.kind === 'ai_name' ? { ...target, name: next } : { ...target, brand: next }
        );
      },
      [imeTarget, aiResults, updateQuery, handleUpdateAiItem]
    );

    const renderAiCandidateCard = (item: FoodItem) => {
      const normalizedPreview = normalizeAiDrinkItem(item);
      const assessment = evaluateDrink(normalizedPreview);
      const tag = getBeverageTwoCharTag(normalizedPreview);
      const giKey = resolveFoodGi(normalizedPreview);
      const gi = GI_BADGE_META[giKey];
      const fg = toneColor(assessment.tone);
      const isCaution = assessment.tone === 'caution' || assessment.recommendedMl <= 0;
      const brand = resolveFoodBrand(item);
      const entityKind = resolveFoodEntityKind(item);
      const isNewEntity = Boolean(brand && !existingBrandMap.has(brand));
      const isEditing = editingAiId === item.id;
      const isSaved = Boolean(savedAiIds[item.id]);
      const isExpanded = expandedAiId === item.id;

      return (
        <div
          key={item.id}
          className="t-card rounded-2xl overflow-hidden"
          style={{ border: '1px solid color-mix(in srgb, var(--t-accent) 28%, var(--t-border))' }}
        >
          <button
            type="button"
            onClick={() => setExpandedAiId((prev) => (prev === item.id ? null : item.id))}
            className="w-full px-3 py-2.5 flex flex-col gap-1.5 text-left"
          >
            <div className="flex items-center justify-between gap-2 min-w-0">
              <span
                className="text-[13.5px] font-bold leading-snug truncate"
                style={{ color: 'var(--t-text-primary)' }}
              >
                {item.name}
              </span>
              <div className="flex items-center gap-1.5 shrink-0 tabular-nums">
                {isCaution ? (
                  <span
                    className="text-[11px] font-bold px-1.5 py-0.5 rounded-md whitespace-nowrap leading-none"
                    style={{ backgroundColor: 'var(--t-danger-soft)', color: 'var(--t-danger)' }}
                  >
                    {assessment.recommendedText}
                  </span>
                ) : (
                  <span
                    className="text-[11.5px] font-bold whitespace-nowrap leading-none"
                    style={{ color: fg }}
                  >
                    {assessment.recommendedText}
                  </span>
                )}
                <ChevronDown
                  className={`w-3.5 h-3.5 transition ${isExpanded ? 'rotate-180' : ''}`}
                  style={{ color: 'var(--t-text-secondary)', opacity: 0.7 }}
                />
              </div>
            </div>

            <div
              className="flex items-center gap-1.5 flex-wrap text-[11px] leading-none"
              style={{ color: 'var(--t-text-secondary)' }}
            >
              <span className="font-medium">{tag}</span>
              <span aria-hidden="true" className="opacity-35">·</span>
              <span className="inline-flex items-center gap-1 font-semibold" style={{ color: fg }}>
                <span
                  aria-hidden="true"
                  className="w-1.5 h-1.5 rounded-full shrink-0"
                  style={{ backgroundColor: fg }}
                />
                {assessment.healthLabel}
              </span>
              <span aria-hidden="true" className="opacity-35">·</span>
              {giKey === 'high' ? (
                <span
                  className="text-[10px] font-bold px-1.5 py-0.5 rounded leading-none shrink-0"
                  style={{ backgroundColor: 'var(--t-danger-soft)', color: 'var(--t-danger)' }}
                >
                  {gi.label}
                </span>
              ) : (
                <span className="font-medium">{gi.label}</span>
              )}
              {brand && entityKind && (
                <>
                  <span aria-hidden="true" className="opacity-35">·</span>
                  <span className="inline-flex items-center gap-1 font-medium">
                    <span style={{ color: 'var(--t-text-primary)' }}>{brand}</span>
                    {isNewEntity && (
                      <span className="px-1.5 py-0.5 rounded text-[10px] t-pill-soft font-bold leading-none">
                        新增
                      </span>
                    )}
                  </span>
                </>
              )}
              {item.energyWarning && (
                <>
                  <span aria-hidden="true" className="opacity-35">·</span>
                  <span
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[10px] font-semibold leading-none"
                    style={{ backgroundColor: 'var(--t-fat-soft)', color: 'var(--t-fat)' }}
                  >
                    <AlertTriangle className="w-2.5 h-2.5" /> 热值待复核
                  </span>
                </>
              )}
            </div>
          </button>

          {isExpanded && (
            <div className="px-3 pb-2.5 pt-2" style={{ borderTop: '1px solid var(--t-border)' }}>
              <NutritionFactsTable item={normalizedPreview} compact />
            </div>
          )}

          <div
            className="px-3 py-2 flex items-center justify-end gap-1.5 text-[11px]"
            style={{ borderTop: '1px solid var(--t-border)' }}
          >
            <button
              type="button"
              onClick={() => {
                setEditingAiId(isEditing ? null : item.id);
                if (isEditing && (imeTarget?.kind === 'ai_name' || imeTarget?.kind === 'ai_brand')) {
                  setImeTarget(null);
                }
              }}
              className={`px-2.5 py-1 rounded-xl font-semibold inline-flex items-center gap-1 ${
                isEditing ? 't-pill-soft' : 't-card-muted'
              }`}
            >
              <PenLine className="w-3 h-3" />
              {isEditing ? '收起' : '编辑'}
            </button>
            <button
              type="button"
              onClick={() => handleImportAiItem(item)}
              disabled={isSaved}
              className={`px-2.5 py-1 rounded-xl font-semibold inline-flex items-center gap-1 ${
                isSaved ? 't-pill-soft' : 't-card-muted'
              }`}
            >
              {isSaved ? (
                '已加入'
              ) : (
                <>
                  <Plus className="w-3 h-3" /> 入库
                </>
              )}
            </button>
            <button
              type="button"
              onClick={() => onPickDrink(normalizedPreview, assessment.recommendedMl)}
              className="px-3 py-1 rounded-xl t-btn-accent font-semibold"
            >
              选用
            </button>
          </div>

          {isEditing && (
            <AiFoodEditPanel
              item={item}
              title="编辑信息（每 100ml）"
              activeTextTarget={
                imeTarget?.kind === 'ai_name' && imeTarget.itemId === item.id
                  ? 'name'
                  : imeTarget?.kind === 'ai_brand' && imeTarget.itemId === item.id
                    ? 'brand'
                    : null
              }
              onStartEditName={() => setImeTarget({ kind: 'ai_name', itemId: item.id })}
              onStartEditBrand={() => setImeTarget({ kind: 'ai_brand', itemId: item.id })}
              onUpdate={handleUpdateAiItem}
              onDone={() => {
                setEditingAiId(null);
                if (imeTarget?.kind === 'ai_name' || imeTarget?.kind === 'ai_brand') {
                  setImeTarget(null);
                }
              }}
            />
          )}
        </div>
      );
    };

    const renderSectionPane = (section: DrinkLibrarySection) => {
      const isMounted = mountedSections[section] || section === activeSection;
      if (!isMounted) return <div className="flex-1 min-h-0" />;
      const model = sectionModels[section];
      const visibleRows = model.rows.slice(0, sectionVisibleCounts[section]);
      const nodeMap = sectionNodeMapsRef.current[section];
      nodeMap.clear();
      const scrollerRef = section === '品牌好物' ? brandScrollerRef : regularScrollerRef;

      return (
        <ElasticScrollView
          as="div"
          scrollerRef={scrollerRef}
          className="flex-1 min-h-0"
          innerClassName={`px-4 py-2 space-y-1.5 ${showIndexRail ? 'pr-8' : ''}`}
          onClick={() => {
            if (imeTarget?.kind === 'main' || imeTarget?.kind === 'brand') setImeTarget(null);
          }}
        >
          {model.rows.length === 0 ? (
            <div className="py-12 text-center text-xs" style={{ color: 'var(--t-text-secondary)' }}>
              暂无饮品
            </div>
          ) : (
            visibleRows.map((row) => {
              const entry = row.item;
              const key =
                entry.kind === 'brand_group'
                  ? `brand-${entry.brand}`
                  : `drink-${entry.item.id}`;
              return (
                <div
                  key={key}
                  ref={(node) => {
                    if (row.isSectionStart && node) nodeMap.set(row.sectionKey, node);
                  }}
                  className="space-y-1.5"
                >
                  {row.isSectionStart && (
                    <div
                      className="px-1 pt-1.5 pb-0.5 text-[10px] font-black tracking-wide"
                      style={{
                        color:
                          row.sectionKey === FAVORITE_INDEX_KEY
                            ? 'var(--t-fat)'
                            : 'var(--t-text-secondary)',
                      }}
                    >
                      {row.sectionKey === FAVORITE_INDEX_KEY ? '★ 收藏' : row.sectionKey}
                    </div>
                  )}
                  {entry.kind === 'brand_group' ? (
                    <DrinkBrandRow
                      brand={entry.brand}
                      brandKind={entry.brandKind}
                      count={entry.count}
                      isFavorite={favoriteBrandSet.has(entry.brand)}
                      onEnter={(b, k) => enterBrandView(b, k)}
                      onToggleFavorite={onToggleFavoriteBrand}
                    />
                  ) : (
                    <DrinkItemCard
                      drink={entry.item}
                      displayName={entry.item.name}
                      assessment={evaluateDrink(entry.item)}
                      isFavorite={favoriteFoodIdSet.has(entry.item.id)}
                      isExpanded={mainExpandedId === entry.item.id}
                      onPick={onPickDrink}
                      onToggleExpand={handleToggleMainExpand}
                      onToggleFavorite={onToggleFavoriteFood}
                    />
                  )}
                </div>
              );
            })
          )}
        </ElasticScrollView>
      );
    };

    const mainHeaderCountText = isGlobalSearching
      ? `${searchEntries.reduce((s, e) => s + (e.kind === 'brand_group' ? e.count : 1), 0)} 项`
      : sectionHeaderCounts[activeSection];

    const mainLibraryView = (
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        <div data-sheet-drag-zone="true" className="t-sheet-header pb-2 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={onCloseLibrary}
              className="inline-flex items-center gap-1 text-sm font-extrabold active:opacity-70 transition"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>饮品库</span>
            </button>
            <span
              className="text-[11px] font-semibold tabular-nums shrink-0"
              style={{ color: 'var(--t-text-secondary)' }}
            >
              {mainHeaderCountText}
            </span>
          </div>

          <SegmentedControl<DrinkLibrarySection>
            options={DRINK_LIBRARY_SECTIONS.map((s) => ({ value: s, label: s }))}
            value={activeSection}
            onChange={(next) => {
              if (isGlobalSearching) updateQuery('');
              selectSection(next);
            }}
            surface="muted"
            fullWidth
            radiusClass="rounded-2xl"
            thumbRadiusClass="rounded-xl"
            className="p-1 gap-1"
            itemClassName="py-1.5 text-xs font-bold"
            inactiveClassName="opacity-70 hover:opacity-100"
            ariaLabel="饮品库分组"
          />

          <div className="flex items-center gap-1.5">
            <div
              role="textbox"
              tabIndex={0}
              onClick={() => setImeTarget({ kind: 'main' })}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') setImeTarget({ kind: 'main' });
              }}
              className="relative flex-1 t-input rounded-2xl pl-8 pr-8 py-2 text-xs min-h-[36px] flex items-center cursor-text select-none"
              style={
                imeTarget?.kind === 'main'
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
                  {imeTarget?.kind === 'main' && (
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
                  {imeTarget?.kind === 'main' && (
                    <span
                      className="inline-block w-[1.5px] h-3.5 mr-0.5 animate-pulse"
                      style={{ background: 'var(--t-accent)' }}
                    />
                  )}
                  <span>搜品牌或饮品</span>
                </span>
              )}
              {query && (
                <button
                  type="button"
                  aria-label="清空饮品搜索"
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
                onClick={() => void handleAiTrigger()}
                disabled={isQueryingAi}
                className="px-3.5 py-2 rounded-2xl t-btn-accent text-xs font-semibold shrink-0 flex items-center gap-1 active:scale-95 transition disabled:opacity-60"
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

          {aiQueryError && (
            <div
              className="text-[11px] px-2.5 py-1.5 rounded-xl t-card-muted"
              style={{ color: 'var(--t-danger)' }}
            >
              {aiQueryError}
            </div>
          )}

          {createdTip && (
            <div className="t-pill-soft rounded-xl px-3 py-1.5 text-xs font-semibold truncate">
              {createdTip}
            </div>
          )}
        </div>

        <div ref={swipeContainerRef} className="relative flex-1 min-h-0 flex flex-col overflow-hidden">
          <div
            className={
              isGlobalSearching
                ? 'absolute inset-0 invisible opacity-0 pointer-events-none select-none overflow-hidden'
                : 'relative z-10 flex-1 min-h-0 overflow-hidden'
            }
            aria-hidden={isGlobalSearching}
          >
            {DRINK_LIBRARY_SECTIONS.map((sec, idx) => (
              <div
                key={sec}
                ref={(el) => {
                  paneRefs.current[idx] = el;
                }}
                className="absolute inset-0 flex flex-col"
                style={{
                  transform: `translate3d(${(idx - activeSectionIdxRef.current) * 100}%, 0, 0)`,
                  visibility: idx === activeSectionIdxRef.current ? undefined : 'hidden',
                  opacity: idx === activeSectionIdxRef.current ? undefined : 0,
                }}
              >
                {renderSectionPane(sec)}
              </div>
            ))}
          </div>

          {isGlobalSearching && (
            <ElasticScrollView
              as="div"
              scrollerRef={searchScrollerRef}
              resetKey={deferredQuery.trim()}
              className="relative z-10 flex-1 min-h-0"
              innerClassName="px-4 py-2 space-y-1.5"
              onClick={() => {
                if (imeTarget?.kind === 'main' || imeTarget?.kind === 'brand') setImeTarget(null);
              }}
            >
              {aiResults.length > 0 && (
                <div className="space-y-2 pb-1">
                  <div className="flex items-center justify-between px-0.5">
                    <span
                      className="text-[11px] font-bold inline-flex items-center gap-1"
                      style={{ color: 'var(--t-accent)' }}
                    >
                      <Sparkles className="w-3 h-3" /> AI 查询结果（{aiResults.length}）
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setAiResults([]);
                        setEditingAiId(null);
                        setExpandedAiId(null);
                      }}
                      className="text-[11px] opacity-60 hover:opacity-100"
                    >
                      收起
                    </button>
                  </div>
                  <div className="space-y-2">
                    {aiResults.map((aiItem) => renderAiCandidateCard(aiItem))}
                  </div>
                </div>
              )}

              {searchLoading && searchEntries.length === 0 ? (
                <div
                  className="py-10 flex items-center justify-center gap-1.5 text-xs"
                  style={{ color: 'var(--t-text-secondary)' }}
                >
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  <span>加载中...</span>
                </div>
              ) : searchEntries.length === 0 ? (
                aiResults.length === 0 && (
                  <div
                    className="py-10 text-center text-xs"
                    style={{ color: searchOffline ? 'var(--t-danger)' : 'var(--t-text-secondary)' }}
                  >
                    {searchOffline
                      ? '离线状态下暂无法检索未缓存分片，请联网后重试'
                      : '未找到相关饮品'}
                  </div>
                )
              ) : (
                searchEntries.slice(0, searchVisibleCount).map((entry) => {
                  if (entry.kind === 'brand_group') {
                    return (
                      <DrinkBrandRow
                        key={`search-brand-${entry.brand}`}
                        brand={entry.brand}
                        brandKind={entry.brandKind}
                        count={entry.count}
                        isFavorite={favoriteBrandSet.has(entry.brand)}
                        onEnter={(b, k) => enterBrandView(b, k, entry.items)}
                        onToggleFavorite={onToggleFavoriteBrand}
                      />
                    );
                  }
                  return (
                    <DrinkItemCard
                      key={`search-drink-${entry.item.id}`}
                      drink={entry.item}
                      displayName={entry.item.name}
                      assessment={evaluateDrink(entry.item)}
                      isFavorite={favoriteFoodIdSet.has(entry.item.id)}
                      isExpanded={mainExpandedId === entry.item.id}
                      onPick={onPickDrink}
                      onToggleExpand={handleToggleMainExpand}
                      onToggleFavorite={onToggleFavoriteFood}
                    />
                  );
                })
              )}
            </ElasticScrollView>
          )}

          {showIndexRail && (
            <>
              <div
                data-no-sheet-drag="true"
                data-no-swipe-back="true"
                role="listbox"
                aria-label="字母跳选索引"
                onTouchStart={(e) => e.stopPropagation()}
                onTouchMove={(e) => e.stopPropagation()}
                onTouchEnd={(e) => e.stopPropagation()}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  e.currentTarget.setPointerCapture(e.pointerId);
                  const rect = e.currentTarget.getBoundingClientRect();
                  jumpToIndexKey(getIndexKeyFromClientY(e.clientY, rect.top, rect.height));
                }}
                onPointerMove={(e) => {
                  if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                  e.stopPropagation();
                  const rect = e.currentTarget.getBoundingClientRect();
                  jumpToIndexKey(getIndexKeyFromClientY(e.clientY, rect.top, rect.height));
                }}
                onPointerUp={(e) => {
                  if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  }
                  scheduleHideBubble();
                }}
                onPointerCancel={scheduleHideBubble}
                className="absolute right-1 top-1/2 -translate-y-1/2 z-20 h-[calc(100%-12px)] max-h-[380px] w-[22px] py-1 rounded-full flex flex-col items-center justify-between touch-none select-none cursor-pointer"
                style={{
                  backgroundColor: 'color-mix(in srgb, var(--t-card-muted) 92%, transparent)',
                  border: '1px solid var(--t-border)',
                }}
              >
                {FOOD_INDEX_KEYS.map((key) => {
                  const hasItems = mainIndexedModel.availableKeys.has(key);
                  const isActiveKey = activeIndexKey === key;
                  const isFavKey = key === FAVORITE_INDEX_KEY;
                  return (
                    <span
                      key={key}
                      className={`w-4 flex-1 min-h-0 flex items-center justify-center rounded-full text-[8.5px] sm:text-[9.5px] leading-none font-bold transition-transform ${
                        isActiveKey ? 'scale-110' : ''
                      }`}
                      style={{
                        backgroundColor: isActiveKey ? 'var(--t-accent)' : 'transparent',
                        color: isActiveKey
                          ? 'var(--t-accent-fg)'
                          : isFavKey && hasItems
                            ? 'var(--t-fat)'
                            : 'var(--t-text-primary)',
                        opacity: isActiveKey ? 1 : hasItems ? 0.78 : 0.24,
                      }}
                    >
                      {key}
                    </span>
                  );
                })}
              </div>

              {scrubberBubbleKey && (
                <div className="pointer-events-none absolute right-9 top-1/2 -translate-y-1/2 z-30 w-11 h-11 rounded-2xl t-modal-glass shadow-xl flex items-center justify-center text-base font-black">
                  <span
                    style={{
                      color:
                        scrubberBubbleKey === FAVORITE_INDEX_KEY
                          ? 'var(--t-fat)'
                          : 'var(--t-accent)',
                    }}
                  >
                    {scrubberBubbleKey}
                  </span>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    );

    const brandDetailView = activeBrandView ? (
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        <div data-sheet-drag-zone="true" className="t-sheet-header pb-2 space-y-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={exitBrandView}
              className="text-xs font-semibold shrink-0 py-0.5 active:opacity-60 transition"
              style={{ color: 'var(--t-text-secondary)' }}
            >
              饮品库
            </button>
            <span className="text-xs opacity-35 shrink-0">/</span>
            <BrandEntityBadgeIcon kind={activeBrandView.brandKind} />
            <span className="text-sm font-extrabold truncate">{activeBrandView.brand}</span>
            <div className="ml-auto flex items-center gap-1.5 shrink-0">
              <span
                className="text-[11px] font-semibold tabular-nums"
                style={{ color: 'var(--t-text-secondary)' }}
              >
                {activeBrandOrderedItems.length} 款
              </span>
              <button
                type="button"
                aria-label={favoriteBrandSet.has(activeBrandView.brand) ? '取消收藏' : '收藏'}
                onClick={(e) => {
                  e.stopPropagation();
                  triggerKeyHaptic('key');
                  onToggleFavoriteBrand(activeBrandView.brand);
                }}
                className="p-1 rounded-full active:scale-90 transition"
              >
                <Star
                  className="w-3.5 h-3.5"
                  fill={favoriteBrandSet.has(activeBrandView.brand) ? 'currentColor' : 'none'}
                  style={{
                    color: favoriteBrandSet.has(activeBrandView.brand)
                      ? 'var(--t-fat)'
                      : 'var(--t-text-secondary)',
                    opacity: favoriteBrandSet.has(activeBrandView.brand) ? 1 : 0.45,
                  }}
                />
              </button>
            </div>
          </div>

          {activeBrandAllItems.length > 6 && (
            <div
              role="textbox"
              tabIndex={0}
              onClick={() => setImeTarget({ kind: 'brand' })}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') setImeTarget({ kind: 'brand' });
              }}
              className="relative t-input rounded-2xl pl-8 pr-8 py-2 text-xs min-h-[36px] flex items-center cursor-text select-none"
              style={
                imeTarget?.kind === 'brand'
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
              {brandQuery ? (
                <span className="truncate font-medium">{brandQuery}</span>
              ) : (
                <span style={{ color: 'var(--t-text-secondary)', opacity: 0.72 }}>
                  搜该品牌饮品
                </span>
              )}
              {brandQuery && (
                <button
                  type="button"
                  aria-label="清空品牌饮品搜索"
                  onClick={(e) => {
                    e.stopPropagation();
                    setBrandQuery('');
                  }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-full opacity-60 hover:opacity-100"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          )}
        </div>

        <ElasticScrollView
          as="div"
          scrollerRef={brandDetailScrollerRef}
          resetKey={`${activeBrandView.brand}-${deferredBrandQuery.trim()}`}
          className="flex-1 min-h-0"
          innerClassName="px-4 py-2 space-y-1.5"
          onClick={() => {
            if (imeTarget?.kind === 'main' || imeTarget?.kind === 'brand') setImeTarget(null);
          }}
        >
          {loadedBrandState.brand === activeBrandView.brand && loadedBrandState.loading ? (
            <div
              className="py-10 flex items-center justify-center gap-1.5 text-xs"
              style={{ color: 'var(--t-text-secondary)' }}
            >
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>加载中...</span>
            </div>
          ) : loadedBrandState.brand === activeBrandView.brand && loadedBrandState.error ? (
            <div className="py-10 text-center text-xs" style={{ color: 'var(--t-danger)' }}>
              {loadedBrandState.error}
            </div>
          ) : activeBrandOrderedItems.length === 0 ? (
            <div
              className="py-10 text-center text-xs"
              style={{ color: 'var(--t-text-secondary)' }}
            >
              未找到相关饮品
            </div>
          ) : (
            activeBrandOrderedItems.slice(0, brandVisibleCount).map((drink) => (
              <DrinkItemCard
                key={drink.id}
                drink={drink}
                displayName={stripBrandPrefixFromName(drink.name, activeBrandView.brand)}
                assessment={evaluateDrink(drink)}
                isFavorite={favoriteFoodIdSet.has(drink.id)}
                isExpanded={brandExpandedId === drink.id}
                onPick={onPickDrink}
                onToggleExpand={handleToggleBrandExpand}
                onToggleFavorite={onToggleFavoriteFood}
              />
            ))
          )}
        </ElasticScrollView>
      </div>
    ) : null;

    return (
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        <SwipeBackStack
          isSubpageOpen={activeBrandView !== null}
          subpageKey={activeBrandView?.brand ?? 'none'}
          onCloseSubpage={exitBrandView}
          base={mainLibraryView}
          subpage={brandDetailView}
        />

        <AppImeKeyboard
          isOpen={imeTarget !== null}
          value={imeValue}
          onChange={handleImeChange}
          onClose={() => setImeTarget(null)}
          onSubmit={
            imeTarget?.kind === 'main'
              ? () => {
                  setImeTarget(null);
                  if (query.trim() && searchEntries.length === 0) {
                    void handleAiTrigger();
                  }
                }
              : () => setImeTarget(null)
          }
          submitLabel={imeTarget?.kind === 'main' ? '搜索' : '完成'}
          foods={coreBeverages}
          visionSettings={visionSettings}
        />

        <AiConfigPromptModal
          isOpen={showAiConfigPrompt}
          onCancel={() => setShowAiConfigPrompt(false)}
          onGoConfigure={() => {
            setShowAiConfigPrompt(false);
            onCloseLibrary();
            onOpenSettings();
          }}
        />
      </div>
    );
  }
);
DrinkLibraryView.displayName = 'DrinkLibraryView';
