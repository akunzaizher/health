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
  ChevronRight,
  Loader2,
  PenLine,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import type {
  BrandEntityKind,
  CountryCode,
  DailyBodyMetric,
  DailyTargets,
  ExerciseLogEntry,
  FoodItem,
  FoodLibrarySection,
  FoodLogEntry,
  UserProfile,
  VisionApiSettings,
} from '../types/health';
import {
  BUILTIN_FOOD_DB,
  FOOD_LIBRARY_SECTIONS,
  GI_BADGE_META,
  compareFoodNamesByPinyin,
  fuzzySearchFoods,
  getFoodLibraryCategory,
  getFoodLibrarySection,
  getFoodSubCategory,
  groupFoodsByBrand,
  resolveFoodBrand,
  resolveFoodEntityKind,
  resolveFoodGi,
  sortFoodsByPinyinInitial,
  stripBrandPrefixFromName,
} from '../data/foodDatabase';
import {
  getActiveVisionModel,
  searchFoodNutritionWithAI,
} from '../services/visionService';
import {
  createLatestRequestGuard,
  ensureBrandFoodsLoaded,
  ensureCatalogManifest,
  getCachedBrandFoodsSync,
  getCachedCatalogManifest,
  isAllowedFoodItemByChineseBrand,
  isFoodLibraryExcludedBeverage,
  mergeCatalogDirectory,
  prefetchFoodCatalogInBackground,
  PURE_BEVERAGE_BRANDS,
  searchCatalogAsync,
} from '../services/foodCatalogLoader';
import { afterNextVsync } from '../services/vsyncScheduler';
import {
  attachGestureInterruptGuards,
  findTouchById,
  shouldEndPrimaryTouch,
} from '../utils/touchTracking';
import type { FoodCatalogManifest } from '../types/foodCatalog';
import { formatFoodSingleServing } from '../utils/servingCopy';
import { buildFoodPinyinIndex } from '../data/pinyinDict';
import { DEFAULT_PROFILE } from '../services/storage';
import { getEffectiveTargets } from '../utils/nutrition';
import {
  buildFoodLibraryDayContext,
  evaluateFoodHealthCached,
  type FoodHealthAssessment,
} from '../utils/foodHealth';
import type { BeverageHealthTone } from '../utils/beverageHealth';
import { AppImeKeyboard } from './AppImeKeyboard';
import { AiConfigPromptModal } from './AiConfigPromptModal';
import { AiFoodEditPanel } from './AiFoodEditPanel';
import { BrandEntityBadgeIcon } from './FoodBrandIcons';
import { ElasticScrollView } from './ElasticScrollView';
import { GestureSheet } from './GestureSheet';
import { NutritionFactsTable } from './NutritionFactsTable';
import { SegmentedControl } from './SegmentedControl';
import { SwipeBackStack } from './SwipeBackSubpage';
import { smartScrollExpandedIntoView } from '../utils/smartExpandScroll';
import { useModalBackLayer } from '../utils/modalBackStack';
import {
  FAVORITE_INDEX_KEY,
  FOOD_INDEX_KEYS,
  buildFavoriteIndexedList,
  getIndexKeyFromClientY,
  resolveJumpIndexKey,
  sortFoodLibrarySearchEntries,
  stepFoodLibrarySection,
  type IndexedListModel,
} from '../utils/foodLibraryIndex';

interface FoodLibraryModalProps {
  isOpen: boolean;
  countryCode?: CountryCode;
  customFoods: FoodItem[];
  favoriteFoodIds: string[];
  favoriteBrands: string[];
  profile?: UserProfile;
  targets?: DailyTargets;
  dayFoods?: FoodLogEntry[];
  dayExercises?: ExerciseLogEntry[];
  dayMetric?: DailyBodyMetric;
  currentTimeStr?: string;
  visionSettings: VisionApiSettings;
  onClose: () => void;
  onSaveCustomFood: (item: FoodItem) => void;
  onDeleteCustomFood: (id: string) => void;
  onToggleFavoriteFood: (foodId: string) => void;
  onToggleFavoriteBrand: (brand: string) => void;
  onOpenSettings: () => void;
}

type ActiveBrandView = {
  brand: string;
  brandKind: BrandEntityKind;
  /** 从搜索结果进入时仅保存命中的相关商品，避免展开整家店全部无关商品 */
  matchedItems?: FoodItem[];
  searchQuery?: string;
} | null;

type ImeTarget =
  | { kind: 'search' }
  | { kind: 'brand_search' }
  | { kind: 'ai_name'; itemId: string }
  | { kind: 'ai_brand'; itemId: string }
  | { kind: 'custom_name'; itemId: string }
  | { kind: 'custom_brand'; itemId: string }
  | null;

type LibraryMainEntry =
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

const INITIAL_VISIBLE_COUNT = 24;
const BACKGROUND_INITIAL_VISIBLE_COUNT = 16;
const LOAD_MORE_STEP = 40;

let cachedSortedBuiltinFoods: FoodItem[] | null = null;
function getSortedBuiltinFoods(): FoodItem[] {
  if (!cachedSortedBuiltinFoods) {
    cachedSortedBuiltinFoods = sortFoodsByPinyinInitial(BUILTIN_FOOD_DB);
  }
  return cachedSortedBuiltinFoods;
}

let cachedDirectoryEntry: {
  allFoods: FoodItem[];
  manifest: FoodCatalogManifest | null;
  preserveKey: string;
  directory: ReturnType<typeof mergeCatalogDirectory>;
  sortedRegulars: FoodItem[];
} | null = null;

export function warmFoodLibraryCache(): void {
  const allFoods = getSortedBuiltinFoods();
  const manifest = getCachedCatalogManifest();
  if (
    cachedDirectoryEntry &&
    cachedDirectoryEntry.allFoods === allFoods &&
    cachedDirectoryEntry.manifest === manifest &&
    cachedDirectoryEntry.preserveKey === ''
  ) {
    return;
  }
  const directory = mergeCatalogDirectory(allFoods, manifest, {
    chineseBrandsOnly: true,
    preserveBrands: new Set<string>(),
    excludeBeverages: true,
  });
  const sortedRegulars = sortFoodsByPinyinInitial(directory.regulars);
  cachedDirectoryEntry = {
    allFoods,
    manifest,
    preserveKey: '',
    directory,
    sortedRegulars,
  };
  buildFoodPinyinIndex(allFoods);
}

function getFoodHealthToneColor(tone: BeverageHealthTone): string {
  if (tone === 'healthy') return 'var(--t-protein)';
  if (tone === 'good') return 'var(--t-water)';
  if (tone === 'moderate') return 'var(--t-fat)';
  return 'var(--t-danger)';
}

interface FoodLibraryBrandRowProps {
  brand: string;
  brandKind: BrandEntityKind;
  count: number;
  minKcal: number;
  maxKcal: number;
  isFavorite: boolean;
  onEnter: (brand: string, brandKind: BrandEntityKind) => void;
  onToggleFavorite: (brand: string) => void;
  surfaceClass?: string;
}

const FoodLibraryBrandRow = memo<FoodLibraryBrandRowProps>(({
  brand,
  brandKind,
  count,
  isFavorite,
  onEnter,
  onToggleFavorite,
  surfaceClass = 't-sheet-item',
}) => {
  return (
    <div className={`vl-list-row w-full ${surfaceClass} flex items-center gap-1 pr-2`}>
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
        <ChevronRight className="w-4 h-4 shrink-0 opacity-60" style={{ color: 'var(--t-text-secondary)' }} />
      </button>
      <button
        type="button"
        aria-label={isFavorite ? '取消收藏' : '收藏'}
        onClick={(e) => {
          e.stopPropagation();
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
});
FoodLibraryBrandRow.displayName = 'FoodLibraryBrandRow';

function createInitialSectionCounts(): Record<FoodLibrarySection, number> {
  return {
    门店精选: INITIAL_VISIBLE_COUNT,
    品牌好物: BACKGROUND_INITIAL_VISIBLE_COUNT,
    常规食品: BACKGROUND_INITIAL_VISIBLE_COUNT,
  };
}

interface FoodLibraryItemCardProps {
  item: FoodItem;
  groupedBrand?: string;
  assessment: FoodHealthAssessment;
  isExpanded: boolean;
  isCustom: boolean;
  isEditingCustom: boolean;
  isFavorite: boolean;
  selectedFlavorId?: string;
  activeTextTarget: 'name' | 'brand' | null;
  bindRef?: (node: HTMLDivElement | null) => void;
  onToggleExpand: (itemId: string, cardKey: string, nextOpen: boolean) => void;
  onToggleFavorite: (itemId: string) => void;
  onSelectFlavor: (itemId: string, flavorId: string) => void;
  onStartEditCustom: (itemId: string) => void;
  onDeleteCustom: (itemId: string) => void;
  onUpdateCustom: (updated: FoodItem) => void;
  onDoneEditCustom: () => void;
  onStartEditCustomName: (itemId: string) => void;
  onStartEditCustomBrand: (itemId: string) => void;
}

const FoodLibraryItemCard = memo<FoodLibraryItemCardProps>(({
  item,
  groupedBrand,
  assessment,
  isExpanded,
  isCustom,
  isEditingCustom,
  isFavorite,
  selectedFlavorId,
  activeTextTarget,
  bindRef,
  onToggleExpand,
  onToggleFavorite,
  onSelectFlavor,
  onStartEditCustom,
  onDeleteCustom,
  onUpdateCustom,
  onDoneEditCustom,
  onStartEditCustomName,
  onStartEditCustomBrand,
}) => {
  const giKey = resolveFoodGi(item);
  const gi = GI_BADGE_META[giKey];
  const subCat = getFoodSubCategory(item);
  const brand = resolveFoodBrand(item);
  const displayName = groupedBrand ? stripBrandPrefixFromName(item.name, groupedBrand) : item.name;
  const activeFlavor =
    item.flavors && item.flavors.length > 0
      ? item.flavors.find((f) => f.id === selectedFlavorId) ?? item.flavors[0]
      : null;
  const singleServing = formatFoodSingleServing(item, activeFlavor);
  const itemCardKey = `item:${item.id}`;
  const toneFg = getFoodHealthToneColor(assessment.tone);
  const isCaution = assessment.tone === 'caution';

  return (
    <div
      ref={bindRef}
      className={`${!isExpanded && !isEditingCustom ? 'vl-list-row ' : ''}t-sheet-item overflow-hidden`}
    >
      <div className="w-full flex items-center gap-0.5 pr-2">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onToggleExpand(item.id, itemCardKey, !isExpanded);
          }}
          className="min-w-0 flex-1 pl-3 pr-1 py-2.5 flex flex-col gap-1.5 text-left"
        >
          {/* 第 1 行：名称 + 可选口味数 + 右侧单行主结论 + 展开箭头 */}
          <div className="w-full flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0 flex-1 flex items-center gap-1.5">
              <span
                className="text-[13.5px] font-bold leading-snug truncate"
                style={{ color: 'var(--t-text-primary)' }}
              >
                {displayName}
              </span>
              {item.flavors && item.flavors.length > 0 && (
                <span
                  className="text-[11px] font-medium shrink-0"
                  style={{ color: 'var(--t-text-secondary)' }}
                >
                  · {item.flavors.length}口味
                </span>
              )}
            </div>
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
                  style={{ color: toneFg }}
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

          {/* 第 2 行：极简圆点元信息条（去胶囊化，仅高GI保留警告微标），零营养数值 */}
          <div
            className="flex items-center gap-1.5 flex-wrap text-[11px] leading-none"
            style={{ color: 'var(--t-text-secondary)' }}
          >
            <span className="font-medium">{subCat}</span>
            <span aria-hidden="true" className="opacity-35">·</span>
            <span className="inline-flex items-center gap-1 font-semibold" style={{ color: toneFg }}>
              <span
                aria-hidden="true"
                className="w-1.5 h-1.5 rounded-full shrink-0"
                style={{ backgroundColor: toneFg }}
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
            {!groupedBrand && brand && !item.name.includes(brand) && (
              <>
                <span aria-hidden="true" className="opacity-35">·</span>
                <span className="font-medium truncate max-w-[110px]">{brand}</span>
              </>
            )}
          </div>
        </button>

        <button
          type="button"
          aria-label={isFavorite ? '取消收藏' : '收藏'}
          onClick={(e) => {
            e.stopPropagation();
            onToggleFavorite(item.id);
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

      {isExpanded && !isEditingCustom && (
        <div
          className="px-3 pb-3 pt-2.5 space-y-2 text-xs"
          style={{ borderTop: '1px solid var(--t-border)' }}
        >
          <div className="space-y-1 tabular-nums">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold" style={{ color: 'var(--t-text-primary)' }}>
                {singleServing.primaryText}
              </span>
              {item.dataSource && (
                <span
                  className="text-[10px] px-1.5 py-0.5 rounded-md t-card shrink-0"
                  style={{ color: 'var(--t-text-secondary)' }}
                >
                  {item.dataSource}
                </span>
              )}
            </div>
            {singleServing.healthyRefText && (
              <div className="text-[11px]" style={{ color: 'var(--t-text-secondary)' }}>
                {singleServing.healthyRefText}
              </div>
            )}
          </div>

          {item.flavors && item.flavors.length > 0 && (
            <div className="space-y-1.5">
              {item.flavors.map((flv) => {
                const fgi = GI_BADGE_META[resolveFoodGi(item, flv)];
                const isFlvActive = activeFlavor?.id === flv.id;
                return (
                  <button
                    key={flv.id}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectFlavor(item.id, flv.id);
                    }}
                    className={`w-full flex items-center justify-between px-2.5 py-2 rounded-xl tabular-nums text-[11px] gap-2 text-left transition ${
                      isFlvActive ? 't-pill-soft' : 't-card'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 min-w-0">
                      <span
                        className="font-semibold truncate"
                        style={{ color: isFlvActive ? undefined : 'var(--t-text-primary)' }}
                      >
                        {flv.name}
                      </span>
                      <span
                        className="text-[10px] font-semibold px-1.5 py-0.5 rounded-md shrink-0"
                        style={{ backgroundColor: fgi.bg, color: fgi.color }}
                      >
                        {fgi.label}
                      </span>
                    </div>
                    <span
                      className="shrink-0 font-medium"
                      style={{ color: isFlvActive ? undefined : 'var(--t-text-secondary)' }}
                    >
                      {flv.per100g.kcal}kcal · 碳水{flv.per100g.carbs} · 脂肪{flv.per100g.fat}
                    </span>
                  </button>
                );
              })}
            </div>
          )}

          <NutritionFactsTable item={item} per100g={activeFlavor?.per100g} />

          {isCustom && (
            <div className="grid grid-cols-2 gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onStartEditCustom(item.id);
                }}
                className="py-2 rounded-xl t-card text-xs font-semibold flex items-center justify-center gap-1"
              >
                <PenLine className="w-3.5 h-3.5" /> 编辑信息
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteCustom(item.id);
                }}
                className="py-2 rounded-xl t-card text-xs font-semibold flex items-center justify-center gap-1"
                style={{ color: 'var(--t-danger)' }}
              >
                <Trash2 className="w-3.5 h-3.5" /> 删除
              </button>
            </div>
          )}
        </div>
      )}

      {isEditingCustom && (
        <AiFoodEditPanel
          item={item}
          title="编辑自定义食品（每 100g）"
          activeTextTarget={activeTextTarget}
          onStartEditName={() => onStartEditCustomName(item.id)}
          onStartEditBrand={() => onStartEditCustomBrand(item.id)}
          onUpdate={onUpdateCustom}
          onDone={onDoneEditCustom}
        />
      )}
    </div>
  );
});
FoodLibraryItemCard.displayName = 'FoodLibraryItemCard';

export const FoodLibraryModal: React.FC<FoodLibraryModalProps> = React.memo(({
  isOpen,
  countryCode = 'CN',
  customFoods,
  favoriteFoodIds,
  favoriteBrands,
  profile,
  targets,
  dayFoods,
  dayExercises,
  dayMetric,
  currentTimeStr,
  visionSettings,
  onClose,
  onSaveCustomFood,
  onDeleteCustomFood,
  onToggleFavoriteFood,
  onToggleFavoriteBrand,
  onOpenSettings,
}) => {
  const [activeSection, setActiveSection] = useState<FoodLibrarySection>('门店精选');
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);

  // 方案 A：门店/品牌二级专属页状态
  const [activeBrandView, setActiveBrandView] = useState<ActiveBrandView>(null);
  const [brandQuery, setBrandQuery] = useState('');
  const deferredBrandQuery = useDeferredValue(brandQuery);

  const [sectionVisibleCounts, setSectionVisibleCounts] = useState<
    Record<FoodLibrarySection, number>
  >(createInitialSectionCounts);
  const [searchVisibleCount, setSearchVisibleCount] = useState(INITIAL_VISIBLE_COUNT);
  const [brandVisibleCount, setBrandVisibleCount] = useState(INITIAL_VISIBLE_COUNT);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [brandExpandedId, setBrandExpandedId] = useState<string | null>(null);
  const [expandedAiId, setExpandedAiId] = useState<string | null>(null);
  const [selectedFlavorMap, setSelectedFlavorMap] = useState<Record<string, string>>({});
  const [editingCustomId, setEditingCustomId] = useState<string | null>(null);
  const [mountedSections, setMountedSections] = useState<Record<FoodLibrarySection, boolean>>({
    门店精选: true,
    品牌好物: false,
    常规食品: false,
  });
  const [activeIndexKey, setActiveIndexKey] = useState<string>('A');
  const [scrubberBubbleKey, setScrubberBubbleKey] = useState<string | null>(null);
  const [railSpaceSufficient, setRailSpaceSufficient] = useState(true);

  // 方案 A：分片清单、单店懒加载与异步全库搜索状态
  const [catalogManifest, setCatalogManifest] = useState<FoodCatalogManifest | null>(() =>
    getCachedCatalogManifest()
  );
  const [shardSearchState, setShardSearchState] = useState<{
    query: string;
    items: FoodItem[];
    loading: boolean;
    offlineFallback: boolean;
  }>({ query: '', items: [], loading: false, offlineFallback: false });
  const [loadedBrandState, setLoadedBrandState] = useState<{
    brand: string;
    items: FoodItem[];
    loading: boolean;
    error: string | null;
  }>({ brand: '', items: [], loading: false, error: null });
  const searchGuardRef = useRef(createLatestRequestGuard());
  const brandLoadGuardRef = useRef(createLatestRequestGuard());

  // AI 查询候选状态（预览确认后入库，绝不静默写入）
  const [aiResults, setAiResults] = useState<FoodItem[]>([]);
  const [editingAiId, setEditingAiId] = useState<string | null>(null);
  const [isQueryingAi, setIsQueryingAi] = useState(false);
  const [aiQueryError, setAiQueryError] = useState<string | null>(null);
  const [showAiConfigPrompt, setShowAiConfigPrompt] = useState(false);
  const [savedIds, setSavedIds] = useState<Record<string, boolean>>({});
  const [createdTip, setCreatedTip] = useState<string | null>(null);
  const [imeTarget, setImeTarget] = useState<ImeTarget>(null);

  const searchScrollRef = useRef<HTMLDivElement | null>(null);
  const brandScrollRef = useRef<HTMLDivElement | null>(null);
  const activeBrandViewRef = useRef<ActiveBrandView>(activeBrandView);
  activeBrandViewRef.current = activeBrandView;
  const storeScrollerRef = useRef<HTMLDivElement | null>(null);
  const brandSecScrollerRef = useRef<HTMLDivElement | null>(null);
  const regularScrollerRef = useRef<HTMLDivElement | null>(null);
  const sectionScrollerRefMap = useMemo<
    Record<FoodLibrarySection, React.MutableRefObject<HTMLDivElement | null>>
  >(
    () => ({
      门店精选: storeScrollerRef,
      品牌好物: brandSecScrollerRef,
      常规食品: regularScrollerRef,
    }),
    []
  );
  const swipeContainerRef = useRef<HTMLDivElement | null>(null);
  const sectionPaneRefs = useRef<Array<HTMLDivElement | null>>([null, null, null]);
  const sectionAnimTimerRef = useRef<number | null>(null);
  const sectionCleanupEndRef = useRef<(() => void) | null>(null);
  const sheetDismissRef = useRef<(() => void) | null>(null);
  const indexRailRef = useRef<HTMLDivElement | null>(null);
  const savedMainIndexKeyRef = useRef<string>('A');
  const sectionIndexKeyRef = useRef<Record<FoodLibrarySection, string>>({
    门店精选: 'A',
    品牌好物: 'A',
    常规食品: 'A',
  });
  const activeSectionRef = useRef<FoodLibrarySection>(activeSection);
  activeSectionRef.current = activeSection;
  const activeSectionIdxRef = useRef<number>(FOOD_LIBRARY_SECTIONS.indexOf(activeSection));
  activeSectionIdxRef.current = FOOD_LIBRARY_SECTIONS.indexOf(activeSection);
  const commitSectionStateRef = useRef<(nextSec: FoodLibrarySection) => void>(() => {});
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);
  const sectionLoadMoreRefs = useRef<Record<FoodLibrarySection, HTMLDivElement | null>>({
    门店精选: null,
    品牌好物: null,
    常规食品: null,
  });
  const cardNodeMapRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const sectionNodeMapsRef = useRef<Record<FoodLibrarySection, Map<string, HTMLDivElement>>>({
    门店精选: new Map(),
    品牌好物: new Map(),
    常规食品: new Map(),
  });
  const pendingScrollTargetRef = useRef<{ key: string; prevOffsetTop: number | null } | null>(null);
  const pendingJumpKeyRef = useRef<string | null>(null);
  const bubbleTimerRef = useRef<number | null>(null);
  const activeIndexKeyRef = useRef<string>(activeIndexKey);
  activeIndexKeyRef.current = activeIndexKey;

  const getActiveScroller = (): HTMLDivElement | null =>
    activeBrandViewRef.current
      ? brandScrollRef.current
      : isGlobalSearching
        ? searchScrollRef.current
        : sectionScrollerRefMap[activeSectionRef.current].current;

  const bindCardRef = (key: string) => (node: HTMLDivElement | null) => {
    if (node) {
      cardNodeMapRef.current.set(key, node);
    } else {
      cardNodeMapRef.current.delete(key);
    }
  };

  const bindSectionRef = (sec: FoodLibrarySection, key: string) => (node: HTMLDivElement | null) => {
    const map = sectionNodeMapsRef.current[sec];
    if (node) {
      map.set(key, node);
    } else {
      map.delete(key);
    }
  };

  const captureExpandScrollTarget = (key: string) => {
    const scroller = getActiveScroller();
    const node = cardNodeMapRef.current.get(key);
    const prevOffsetTop =
      scroller && node
        ? node.getBoundingClientRect().top - scroller.getBoundingClientRect().top
        : null;
    pendingScrollTargetRef.current = { key, prevOffsetTop };
  };

  useLayoutEffect(() => {
    const pending = pendingScrollTargetRef.current;
    if (!pending) return;
    pendingScrollTargetRef.current = null;

    return smartScrollExpandedIntoView(
      getActiveScroller(),
      cardNodeMapRef.current.get(pending.key) ?? null,
      pending.prevOffsetTop,
      10
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [expandedId]);

  const hasAiApi = Boolean(getActiveVisionModel(visionSettings)?.apiKey.trim());

  useEffect(() => {
    if (!isOpen) {
      setImeTarget(null);
      setShowAiConfigPrompt(false);
      return;
    }
    let active = true;
    const loadManifest = () => {
      void ensureCatalogManifest().then((m) => {
        if (active && m) setCatalogManifest(m);
      });
    };
    loadManifest();
    const prefetchTimer = window.setTimeout(() => {
      if (active) prefetchFoodCatalogInBackground();
    }, 1000);
    const mountTimer = window.setTimeout(() => {
      if (!active) return;
      startTransition(() => {
        setMountedSections((prev) =>
          prev.门店精选 && prev.品牌好物 && prev.常规食品
            ? prev
            : { 门店精选: true, 品牌好物: true, 常规食品: true }
        );
      });
    }, 280);
    const handleOnline = () => {
      if (!getCachedCatalogManifest()) loadManifest();
    };
    window.addEventListener('online', handleOnline);
    return () => {
      active = false;
      window.clearTimeout(prefetchTimer);
      window.clearTimeout(mountTimer);
      window.removeEventListener('online', handleOnline);
    };
  }, [isOpen]);

  const fallbackProfile = useMemo<UserProfile>(
    () => profile ?? { ...DEFAULT_PROFILE, countryCode },
    [profile, countryCode]
  );
  const fallbackTargets = useMemo<DailyTargets>(
    () => targets ?? getEffectiveTargets(fallbackProfile),
    [targets, fallbackProfile]
  );
  const foodDayCtx = useMemo(
    () =>
      buildFoodLibraryDayContext({
        profile: fallbackProfile,
        targets: fallbackTargets,
        dayFoods: dayFoods ?? [],
        waterLogs: dayMetric?.waterLogs,
        dayExercises: dayExercises ?? [],
        dayMetric,
        currentTimeStr,
      }),
    [fallbackProfile, fallbackTargets, dayFoods, dayExercises, dayMetric, currentTimeStr]
  );

  const customIdSet = useMemo(() => new Set(customFoods.map((f) => f.id)), [customFoods]);
  const favoriteFoodIdSet = useMemo(() => new Set(favoriteFoodIds), [favoriteFoodIds]);
  const favoriteBrandSet = useMemo(() => new Set(favoriteBrands), [favoriteBrands]);
  const allFoods = useMemo(
    () =>
      customFoods.length === 0
        ? getSortedBuiltinFoods()
        : sortFoodsByPinyinInitial([...customFoods, ...BUILTIN_FOOD_DB]),
    [customFoods]
  );
  const foodOnlyAllFoods = useMemo(
    () => allFoods.filter((f) => !isFoodLibraryExcludedBeverage(f)),
    [allFoods]
  );

  // 合并内置核心库与 manifest.json（默认仅保留官方中文名门店与品牌，同时保留用户自定义品牌）
  const preserveCustomBrands = useMemo(() => {
    const s = new Set<string>();
    for (const cf of customFoods) {
      const b = resolveFoodBrand(cf);
      if (b) s.add(b);
    }
    return s;
  }, [customFoods]);

  const { directory: catalogDirectory, sortedRegulars: standaloneAllItems } = useMemo(() => {
    const preserveKey = Array.from(preserveCustomBrands).sort().join('\u0001');
    if (
      cachedDirectoryEntry &&
      cachedDirectoryEntry.allFoods === allFoods &&
      cachedDirectoryEntry.manifest === catalogManifest &&
      cachedDirectoryEntry.preserveKey === preserveKey
    ) {
      return cachedDirectoryEntry;
    }
    const directory = mergeCatalogDirectory(allFoods, catalogManifest, {
      chineseBrandsOnly: true,
      preserveBrands: preserveCustomBrands,
      excludeBeverages: true,
    });
    const sortedRegulars = sortFoodsByPinyinInitial(directory.regulars);
    const entry = {
      allFoods,
      manifest: catalogManifest,
      preserveKey,
      directory,
      sortedRegulars,
    };
    cachedDirectoryEntry = entry;
    return entry;
  }, [allFoods, catalogManifest, preserveCustomBrands]);

  // 库内已有门店/品牌集合（用于 AI 候选标记「新增门店 / 新增品牌」）
  const existingBrandMap = useMemo(() => {
    const map = new Map<string, BrandEntityKind>();
    for (const s of catalogDirectory.stores) map.set(s.brand, 'store');
    for (const b of catalogDirectory.brands) {
      if (!map.has(b.brand)) map.set(b.brand, 'brand');
    }
    return map;
  }, [catalogDirectory]);

  const isGlobalSearching = Boolean(deferredQuery.trim());

  // 异步位掩码全库分片搜索（使用请求序号守卫彻底防乱序覆盖）
  useEffect(() => {
    if (!isOpen) return;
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
      coreFoods: BUILTIN_FOOD_DB,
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
  }, [isOpen, deferredQuery, customFoods, catalogManifest]);

  // 进入二级门店/品牌页时优先命中同步分片缓存（零 loading 闪烁），未命中时按需拉取单个对应分片
  useEffect(() => {
    if (!isOpen || !activeBrandView || activeBrandView.matchedItems) {
      setLoadedBrandState({ brand: '', items: [], loading: false, error: null });
      return;
    }
    const target = activeBrandView.brand;
    const syncCached = getCachedBrandFoodsSync(target, allFoods);
    if (syncCached !== null) {
      const filteredCached = syncCached.filter((f) => !isFoodLibraryExcludedBeverage(f));
      setLoadedBrandState((prev) =>
        prev.brand === target &&
        prev.items.length === filteredCached.length &&
        prev.items.every((it, idx) => it === filteredCached[idx]) &&
        !prev.loading &&
        !prev.error
          ? prev
          : { brand: target, items: filteredCached, loading: false, error: null }
      );
      return;
    }
    const token = brandLoadGuardRef.current.next();
    const coreSeed = foodOnlyAllFoods.filter((f) => resolveFoodBrand(f) === target);
    setLoadedBrandState({ brand: target, items: coreSeed, loading: true, error: null });

    void ensureBrandFoodsLoaded(target, allFoods).then((res) => {
      if (!brandLoadGuardRef.current.isCurrent(token)) return;
      const filteredItems = res.items.filter((f) => !isFoodLibraryExcludedBeverage(f));
      setLoadedBrandState({
        brand: target,
        items: filteredItems,
        loading: false,
        error:
          res.offlineFallback && filteredItems.length === 0
            ? '离线状态下暂无法加载该分片，请联网后重试'
            : null,
      });
    });
  }, [isOpen, activeBrandView, allFoods, foodOnlyAllFoods]);

  // 预计算 3 个一级分组的索引模型与头部计数（切 tab 时纯 O(1) 读取，零排序零闪烁）
  const { sectionIndexedModels, sectionHeaderCounts } = useMemo(() => {
    const storeEntries: LibraryMainEntry[] = catalogDirectory.stores.map((s) => ({
      kind: 'brand_group',
      brand: s.brand,
      brandKind: 'store',
      count: s.count,
      minKcal: s.minKcal,
      maxKcal: s.maxKcal,
    }));
    const brandEntries: LibraryMainEntry[] = catalogDirectory.brands.map((b) => ({
      kind: 'brand_group',
      brand: b.brand,
      brandKind: 'brand',
      count: b.count,
      minKcal: b.minKcal,
      maxKcal: b.maxKcal,
    }));
    const regularEntries: LibraryMainEntry[] = standaloneAllItems.map((item) => ({
      kind: 'single' as const,
      item,
    }));

    const buildOpts = {
      getSortName: (entry: LibraryMainEntry) =>
        entry.kind === 'brand_group' ? entry.brand : entry.item.name,
      isFavorite: (entry: LibraryMainEntry) =>
        entry.kind === 'brand_group'
          ? favoriteBrandSet.has(entry.brand)
          : favoriteFoodIdSet.has(entry.item.id),
      alreadySorted: true,
    };

    const models: Record<FoodLibrarySection, IndexedListModel<LibraryMainEntry>> = {
      门店精选: buildFavoriteIndexedList(storeEntries, buildOpts),
      品牌好物: buildFavoriteIndexedList(brandEntries, buildOpts),
      常规食品: buildFavoriteIndexedList(regularEntries, buildOpts),
    };

    const storeTotalItems = catalogDirectory.stores.reduce((s, e) => s + e.count, 0);
    const brandTotalItems = catalogDirectory.brands.reduce((s, e) => s + e.count, 0);
    const counts: Record<FoodLibrarySection, string> = {
      门店精选: `${storeEntries.length} 家 · ${storeTotalItems} 款`,
      品牌好物: `${brandEntries.length} 个 · ${brandTotalItems} 款`,
      常规食品: `${regularEntries.length} 项`,
    };

    return { sectionIndexedModels: models, sectionHeaderCounts: counts };
  }, [catalogDirectory, standaloneAllItems, favoriteBrandSet, favoriteFoodIdSet]);

  // 搜索列表条目（仅在搜索时计算）
  const searchDisplayEntries: LibraryMainEntry[] = useMemo(() => {
    if (!isGlobalSearching) return [];
    const q = deferredQuery.trim();
    const rawBaseItems =
      shardSearchState.query === q && shardSearchState.items.length > 0
        ? shardSearchState.items
        : fuzzySearchFoods(q, [...allFoods, ...standaloneAllItems]);
    const baseItems = rawBaseItems.filter(
      (item) =>
        !isFoodLibraryExcludedBeverage(item) && isAllowedFoodItemByChineseBrand(item, customIdSet)
    );
    return sortFoodLibrarySearchEntries(
      groupFoodsByBrand(baseItems, {
        minGroupSize: 1,
        preserveOrder: true,
      }).map((entry): LibraryMainEntry => {
        if (entry.kind === 'single') return entry;
        return {
          kind: 'brand_group',
          brand: entry.brand,
          brandKind: entry.brandKind,
          count: entry.items.length,
          minKcal: entry.minKcal,
          maxKcal: entry.maxKcal,
          items: entry.items,
        };
      })
    );
  }, [
    allFoods,
    customIdSet,
    standaloneAllItems,
    deferredQuery,
    isGlobalSearching,
    shardSearchState,
  ]);

  const hasBeverageOnlySearchHit = useMemo(() => {
    if (!isGlobalSearching || searchDisplayEntries.length > 0) return false;
    const q = deferredQuery.trim();
    if (!q) return false;
    if (
      shardSearchState.query === q &&
      shardSearchState.items.some(
        (item) =>
          isFoodLibraryExcludedBeverage(item) && isAllowedFoodItemByChineseBrand(item, customIdSet)
      )
    ) {
      return true;
    }
    if (
      fuzzySearchFoods(q, allFoods).some(
        (item) =>
          isFoodLibraryExcludedBeverage(item) && isAllowedFoodItemByChineseBrand(item, customIdSet)
      )
    ) {
      return true;
    }
    const qLower = q.toLowerCase();
    for (const b of PURE_BEVERAGE_BRANDS) {
      const bLower = b.toLowerCase();
      if (bLower.includes(qLower) || qLower.includes(bLower)) return true;
    }
    if (catalogManifest?.drinkBrands) {
      for (const [b] of catalogManifest.drinkBrands) {
        if (!/[\u4e00-\u9fff]/.test(b)) continue;
        const bLower = b.toLowerCase();
        if (bLower.includes(qLower) || qLower.includes(bLower)) return true;
      }
    }
    return false;
  }, [
    isGlobalSearching,
    searchDisplayEntries.length,
    deferredQuery,
    shardSearchState,
    allFoods,
    customIdSet,
    catalogManifest,
  ]);

  const mainDisplayCount = isGlobalSearching
    ? searchDisplayEntries.length
    : sectionIndexedModels[activeSection].rows.length;
  const mainVisibleCount = isGlobalSearching
    ? searchVisibleCount
    : sectionVisibleCounts[activeSection];

  // 二级门店/品牌页数据：若从搜索进入则严格展示搜索命中的相关商品；否则展示合并后的单分片非饮品商品
  const activeBrandAllItems = useMemo(() => {
    if (!activeBrandView) return [];
    const target = activeBrandView.brand;
    if (activeBrandView.matchedItems) {
      return activeBrandView.matchedItems.filter((f) => !isFoodLibraryExcludedBeverage(f));
    }
    if (loadedBrandState.brand === target && loadedBrandState.items.length > 0) {
      return loadedBrandState.items.filter((f) => !isFoodLibraryExcludedBeverage(f));
    }
    const list = foodOnlyAllFoods.filter((f) => resolveFoodBrand(f) === target);
    return [...list].sort((a, b) =>
      compareFoodNamesByPinyin(
        stripBrandPrefixFromName(a.name, target),
        stripBrandPrefixFromName(b.name, target)
      )
    );
  }, [foodOnlyAllFoods, activeBrandView, loadedBrandState]);

  const activeBrandFilteredItems = useMemo(() => {
    if (!activeBrandView) return [];
    const q = deferredBrandQuery.trim();
    if (!q) return activeBrandAllItems;
    return fuzzySearchFoods(q, activeBrandAllItems);
  }, [activeBrandView, activeBrandAllItems, deferredBrandQuery]);

  // 主列表索引模型直接读取预计算结果（全局搜索时保持相关性顺序）
  const mainIndexedModel = isGlobalSearching ? null : sectionIndexedModels[activeSection];

  // 门店/品牌二级页：收藏商品置顶，不展示字母排序标识与右侧字母索引列
  const activeBrandOrderedItems = useMemo(() => {
    if (!activeBrandView) return [];
    const list = activeBrandFilteredItems;
    if (deferredBrandQuery.trim()) return list;
    const favs: FoodItem[] = [];
    const rest: FoodItem[] = [];
    for (const item of list) {
      if (favoriteFoodIdSet.has(item.id)) favs.push(item);
      else rest.push(item);
    }
    return [...favs, ...rest];
  }, [activeBrandView, activeBrandFilteredItems, deferredBrandQuery, favoriteFoodIdSet]);

  const activeIndexedModel = mainIndexedModel;
  // 一级页面字母索引条在进入二级门店/品牌页时保持原样挂载不销毁，返回一级时零闪烁零位移
  const showMainIndexRail = Boolean(
    !isGlobalSearching &&
      (imeTarget === null || imeTarget.kind === 'brand_search') &&
      railSpaceSufficient &&
      mainIndexedModel &&
      mainIndexedModel.rows.length > 0
  );
  const showIndexRail = showMainIndexRail;

  useEffect(() => {
    if (imeTarget !== null && imeTarget.kind !== 'brand_search') {
      setScrubberBubbleKey(null);
    }
    if (!isOpen) return;
    const node = swipeContainerRef.current;
    if (!node) return;
    const updateHeight = () => {
      // 处于二级页面期间冻结一级索引条可用高度状态，避免返回时闪烁
      if (activeBrandViewRef.current !== null) return;
      setRailSpaceSufficient(node.clientHeight >= 220);
    };
    updateHeight();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(updateHeight);
    observer.observe(node);
    return () => observer.disconnect();
  }, [isOpen, imeTarget]);

  // 统计头文案
  const headerCountText = useMemo(() => {
    if (activeBrandView) {
      return `${activeBrandFilteredItems.length} 款`;
    }
    if (isGlobalSearching) {
      let total = 0;
      for (const e of searchDisplayEntries) {
        total += e.kind === 'brand_group' ? e.count : 1;
      }
      return `${total} 项`;
    }
    return sectionHeaderCounts[activeSection];
  }, [
    activeBrandView,
    activeBrandFilteredItems.length,
    isGlobalSearching,
    searchDisplayEntries,
    sectionHeaderCounts,
    activeSection,
  ]);

  const mainTotalListLength = mainDisplayCount;

  const currentTotalListLength = activeBrandView
    ? activeBrandOrderedItems.length
    : mainTotalListLength;

  // 仅主搜索词变更时重置搜索分页
  useEffect(() => {
    if (!deferredQuery.trim()) return;
    setSearchVisibleCount(INITIAL_VISIBLE_COUNT);
    setExpandedId(null);
    setEditingCustomId(null);
  }, [deferredQuery]);

  // 仅在切换二级门店/品牌页或店内筛选词时重置二级页分页与展开项
  useEffect(() => {
    if (!activeBrandView) return;
    setBrandVisibleCount(INITIAL_VISIBLE_COUNT);
    setBrandExpandedId(null);
    setEditingCustomId(null);
  }, [activeBrandView?.brand, activeBrandView?.searchQuery, deferredBrandQuery]);

  useEffect(() => {
    return () => {
      if (bubbleTimerRef.current !== null) {
        window.clearTimeout(bubbleTimerRef.current);
      }
    };
  }, []);

  const visibleMainSearchEntries = useMemo(
    () => (isGlobalSearching ? searchDisplayEntries.slice(0, mainVisibleCount) : []),
    [isGlobalSearching, searchDisplayEntries, mainVisibleCount]
  );

  const visibleBrandItems = useMemo(
    () => (activeBrandView ? activeBrandOrderedItems.slice(0, brandVisibleCount) : []),
    [activeBrandView, activeBrandOrderedItems, brandVisibleCount]
  );

  const hasMoreEntries = activeBrandView
    ? brandVisibleCount < activeBrandOrderedItems.length
    : mainVisibleCount < mainTotalListLength;

  const scrollToSectionKey = (key: string): boolean => {
    const sec = activeSectionRef.current;
    const scroller = sectionScrollerRefMap[sec].current;
    const node = sectionNodeMapsRef.current[sec].get(key);
    if (!scroller || !node) return false;
    const targetTop =
      node.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - 8;
    scroller.scrollTop = Math.max(0, targetTop);
    return true;
  };

  useLayoutEffect(() => {
    const targetKey = pendingJumpKeyRef.current;
    if (!targetKey) return;
    if (scrollToSectionKey(targetKey)) {
      pendingJumpKeyRef.current = null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mainVisibleCount, activeSection, activeBrandView?.brand, activeIndexedModel]);

  const jumpToIndexKey = (rawKey: string) => {
    if (!activeIndexedModel) return;
    setScrubberBubbleKey(rawKey);
    if (bubbleTimerRef.current !== null) {
      window.clearTimeout(bubbleTimerRef.current);
      bubbleTimerRef.current = null;
    }

    const resolved = resolveJumpIndexKey(rawKey, activeIndexedModel.availableKeys);
    if (!resolved) return;
    activeIndexKeyRef.current = resolved;
    sectionIndexKeyRef.current[activeSectionRef.current] = resolved;
    setActiveIndexKey(resolved);

    const startIdx = activeIndexedModel.keyToStartIndex.get(resolved) ?? 0;
    if (startIdx >= mainVisibleCount) {
      pendingJumpKeyRef.current = resolved;
      const targetSec = activeSectionRef.current;
      setSectionVisibleCounts((prev) => {
        const nextCount = Math.max(
          prev[targetSec],
          Math.min(mainTotalListLength, startIdx + LOAD_MORE_STEP)
        );
        return nextCount === prev[targetSec] ? prev : { ...prev, [targetSec]: nextCount };
      });
      return;
    }
    if (!scrollToSectionKey(resolved)) {
      pendingJumpKeyRef.current = resolved;
    }
  };

  const scheduleHideBubble = () => {
    if (bubbleTimerRef.current !== null) {
      window.clearTimeout(bubbleTimerRef.current);
    }
    bubbleTimerRef.current = window.setTimeout(() => {
      bubbleTimerRef.current = null;
      setScrubberBubbleKey(null);
    }, 180);
  };

  const clearSectionAnimTimers = () => {
    if (sectionAnimTimerRef.current !== null) {
      window.clearTimeout(sectionAnimTimerRef.current);
      sectionAnimTimerRef.current = null;
    }
    if (sectionCleanupEndRef.current) {
      sectionCleanupEndRef.current();
      sectionCleanupEndRef.current = null;
    }
  };

  const settleSectionPanes = (activeIdx: number) => {
    clearSectionAnimTimers();
    const container = swipeContainerRef.current;
    if (container) {
      delete container.dataset.swipeBackDragging;
    }
    for (let i = 0; i < FOOD_LIBRARY_SECTIONS.length; i++) {
      const pane = sectionPaneRefs.current[i];
      if (!pane) continue;
      pane.style.transition = '';
      pane.style.willChange = 'auto';
      if (i === activeIdx) {
        pane.style.visibility = '';
        pane.style.opacity = '';
        pane.style.pointerEvents = 'auto';
        pane.style.transform = 'translate3d(0, 0, 0)';
      } else {
        pane.style.visibility = 'hidden';
        pane.style.opacity = '0';
        pane.style.pointerEvents = 'none';
        pane.style.transform = 'translate3d(-200%, 0, 0)';
      }
    }
  };

  const animateSectionTransition = (
    fromIdx: number,
    toIdx: number,
    dir: 1 | -1,
    startOffsetPx = 0
  ) => {
    const stage = swipeContainerRef.current;
    const fromPane = sectionPaneRefs.current[fromIdx];
    const toPane = sectionPaneRefs.current[toIdx];
    const width = stage?.clientWidth || 360;
    if (!fromPane || !toPane || width <= 0) {
      settleSectionPanes(toIdx);
      return;
    }
    clearSectionAnimTimers();

    for (let i = 0; i < FOOD_LIBRARY_SECTIONS.length; i++) {
      const pane = sectionPaneRefs.current[i];
      if (!pane) continue;
      if (i !== fromIdx && i !== toIdx) {
        pane.style.transition = '';
        pane.style.visibility = 'hidden';
        pane.style.opacity = '0';
        pane.style.pointerEvents = 'none';
        pane.style.transform = 'translate3d(-200%, 0, 0)';
        pane.style.willChange = 'auto';
      }
    }

    fromPane.style.visibility = '';
    fromPane.style.opacity = '';
    fromPane.style.pointerEvents = 'none';
    fromPane.style.willChange = 'transform';
    fromPane.style.transition = 'none';
    fromPane.style.transform = `translate3d(${startOffsetPx.toFixed(1)}px, 0, 0)`;

    toPane.style.visibility = '';
    toPane.style.opacity = '';
    toPane.style.pointerEvents = 'auto';
    toPane.style.willChange = 'transform';
    toPane.style.transition = 'none';
    toPane.style.transform = `translate3d(${(dir * width + startOffsetPx).toFixed(1)}px, 0, 0)`;

    const finalize = () => {
      settleSectionPanes(toIdx);
    };

    const runGlide = () => {
      const easing = 'transform 175ms cubic-bezier(0.22, 1, 0.36, 1)';
      fromPane.style.transition = easing;
      toPane.style.transition = easing;
      fromPane.style.transform = `translate3d(${(-dir * width).toFixed(1)}px, 0, 0)`;
      toPane.style.transform = 'translate3d(0, 0, 0)';

      const onEnd = (ev: TransitionEvent) => {
        if (ev.target === toPane && ev.propertyName === 'transform') finalize();
      };
      toPane.addEventListener('transitionend', onEnd);
      sectionCleanupEndRef.current = () => {
        toPane.removeEventListener('transitionend', onEnd);
      };
      sectionAnimTimerRef.current = window.setTimeout(finalize, 210);
    };

    if (Math.abs(startOffsetPx) > 0.5) {
      runGlide();
    } else {
      afterNextVsync(runGlide);
    }
  };

  // 切换主列表/全局搜索或开关弹窗时确保 3 面板处于干净定位
  useLayoutEffect(() => {
    settleSectionPanes(activeSectionIdxRef.current);
    return clearSectionAnimTimers;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, isGlobalSearching, mountedSections.品牌好物, mountedSections.常规食品]);

  // 无缝触底加载 + 当前可见字母索引同步（rAF VSync 合并 + offsetTop 计算，消除逐帧强制回流）
  useEffect(() => {
    if (!isOpen) return;
    const isOverlayMode = Boolean(activeBrandView) || isGlobalSearching;
    const scroller = activeBrandView
      ? brandScrollRef.current
      : isGlobalSearching
        ? searchScrollRef.current
        : sectionScrollerRefMap[activeSection].current;
    if (!scroller) return;

    const isBrandMode = Boolean(activeBrandView);
    const loadNextPage = () => {
      if (isBrandMode) {
        setBrandVisibleCount((prev) =>
          prev < currentTotalListLength
            ? Math.min(currentTotalListLength, prev + LOAD_MORE_STEP)
            : prev
        );
      } else if (isGlobalSearching) {
        setSearchVisibleCount((prev) =>
          prev < currentTotalListLength
            ? Math.min(currentTotalListLength, prev + LOAD_MORE_STEP)
            : prev
        );
      } else {
        const targetSec = activeSection;
        setSectionVisibleCounts((prev) =>
          prev[targetSec] < currentTotalListLength
            ? {
                ...prev,
                [targetSec]: Math.min(currentTotalListLength, prev[targetSec] + LOAD_MORE_STEP),
              }
            : prev
        );
      }
    };

    const nodeMap = sectionNodeMapsRef.current[activeSection];
    let scrollRafId: number | null = null;
    const flushScrollMetrics = () => {
      scrollRafId = null;
      const top = scroller.scrollTop;
      if (scroller.scrollHeight - top - scroller.clientHeight < 480) {
        loadNextPage();
      }

      if (showIndexRail && nodeMap.size > 0) {
        let currentKey: string | null = null;
        for (const key of FOOD_INDEX_KEYS) {
          const node = nodeMap.get(key);
          if (!node) continue;
          if (node.offsetTop - top <= 28) {
            currentKey = key;
          } else {
            break;
          }
        }
        if (currentKey && currentKey !== activeIndexKeyRef.current) {
          activeIndexKeyRef.current = currentKey;
          sectionIndexKeyRef.current[activeSection] = currentKey;
          setActiveIndexKey(currentKey);
        }
      }
    };

    const handleScroll = () => {
      if (scrollRafId !== null) return;
      scrollRafId = window.requestAnimationFrame(flushScrollMetrics);
    };
    scroller.addEventListener('scroll', handleScroll, { passive: true });

    let observer: IntersectionObserver | null = null;
    const sentinel = isOverlayMode
      ? loadMoreSentinelRef.current
      : sectionLoadMoreRefs.current[activeSection];
    if (sentinel && typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            loadNextPage();
          }
        },
        { root: scroller, rootMargin: '480px 0px' }
      );
      observer.observe(sentinel);
    }

    return () => {
      if (scrollRafId !== null) {
        window.cancelAnimationFrame(scrollRafId);
        scrollRafId = null;
      }
      scroller.removeEventListener('scroll', handleScroll);
      observer?.disconnect();
    };
  }, [
    isOpen,
    currentTotalListLength,
    showIndexRail,
    isGlobalSearching,
    activeSection,
    deferredQuery,
    activeBrandView?.brand,
    activeBrandView?.searchQuery,
    deferredBrandQuery,
    sectionScrollerRefMap,
  ]);

  const commitSectionState = (nextSec: FoodLibrarySection) => {
    const curSec = activeSectionRef.current;
    if (!isGlobalSearching) {
      sectionIndexKeyRef.current[curSec] = activeIndexKeyRef.current;
    }
    if (query.trim()) {
      setQuery('');
      setAiResults([]);
      setEditingAiId(null);
      setAiQueryError(null);
      setSearchVisibleCount(INITIAL_VISIBLE_COUNT);
    }
    pendingJumpKeyRef.current = null;
    setExpandedId(null);
    setEditingCustomId(null);
    activeSectionRef.current = nextSec;
    activeSectionIdxRef.current = FOOD_LIBRARY_SECTIONS.indexOf(nextSec);
    setActiveSection(nextSec);
    const nextModel = sectionIndexedModels[nextSec];
    const savedKey = sectionIndexKeyRef.current[nextSec];
    const fallbackKey = nextModel.rows[0]?.sectionKey ?? 'A';
    const resolvedKey = nextModel.availableKeys.has(savedKey) ? savedKey : fallbackKey;
    activeIndexKeyRef.current = resolvedKey;
    setActiveIndexKey(resolvedKey);
  };
  commitSectionStateRef.current = commitSectionState;

  const selectSection = (nextSec: FoodLibrarySection) => {
    const curIdx = activeSectionIdxRef.current;
    const nextIdx = FOOD_LIBRARY_SECTIONS.indexOf(nextSec);
    if (nextIdx < 0) return;
    if (!mountedSections[nextSec]) {
      setMountedSections((prev) => ({ ...prev, [nextSec]: true }));
    }
    if (nextIdx === curIdx && !query.trim()) return;
    const dir: 1 | -1 = nextIdx > curIdx ? 1 : -1;
    const wasSearching = Boolean(query.trim());
    commitSectionState(nextSec);
    if (!wasSearching && nextIdx !== curIdx) {
      animateSectionTransition(curIdx, nextIdx, dir, 0);
    }
  };

  // 一级页面 3 面板预挂载高灵敏度循环滑动（门店精选 ↔ 品牌好物 ↔ 常规食品，1:1 跟手零延迟）
  useEffect(() => {
    const el = swipeContainerRef.current;
    if (!isOpen || activeBrandView || isGlobalSearching || imeTarget !== null || !el) return;

    let mode: 'idle' | 'pending' | 'horizontal' | 'vertical' = 'idle';
    let activeTouchId: number | null = null;
    let startX = 0;
    let startY = 0;
    let lastX = 0;
    let lastTs = 0;
    let velocityX = 0;
    let offsetX = 0;
    let dragDir: 1 | -1 | 0 = 0;
    let neighborIdx = -1;
    let rafId: number | null = null;
    let suppressClickUntil = 0;

    const cancelRaf = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    };

    const applyLiveDrag = (dx: number) => {
      const width = el.clientWidth || 360;
      const curIdx = activeSectionIdxRef.current;
      const dir: 1 | -1 = dx < 0 ? 1 : -1;
      const targetIdx = (curIdx + dir + FOOD_LIBRARY_SECTIONS.length) % FOOD_LIBRARY_SECTIONS.length;
      dragDir = dir;
      neighborIdx = targetIdx;

      for (let i = 0; i < FOOD_LIBRARY_SECTIONS.length; i++) {
        const pane = sectionPaneRefs.current[i];
        if (!pane) continue;
        if (i === curIdx) {
          pane.style.visibility = '';
          pane.style.opacity = '';
          pane.style.pointerEvents = 'auto';
          pane.style.willChange = 'transform';
          pane.style.transition = 'none';
          pane.style.transform = `translate3d(${dx.toFixed(1)}px, 0, 0)`;
        } else if (i === targetIdx) {
          pane.style.visibility = '';
          pane.style.opacity = '';
          pane.style.pointerEvents = 'none';
          pane.style.willChange = 'transform';
          pane.style.transition = 'none';
          pane.style.transform = `translate3d(${(dir * width + dx).toFixed(1)}px, 0, 0)`;
        } else {
          pane.style.visibility = 'hidden';
          pane.style.opacity = '0';
          pane.style.pointerEvents = 'none';
          pane.style.transition = '';
          pane.style.transform = 'translate3d(-200%, 0, 0)';
          pane.style.willChange = 'auto';
        }
      }
    };

    const snapBackDrag = (fromIdx: number, nIdx: number, dir: 1 | -1) => {
      const width = el.clientWidth || 360;
      const fromPane = sectionPaneRefs.current[fromIdx];
      const nPane = nIdx >= 0 ? sectionPaneRefs.current[nIdx] : null;
      clearSectionAnimTimers();
      const easing = 'transform 170ms cubic-bezier(0.22, 1, 0.36, 1)';
      if (fromPane) {
        fromPane.style.transition = easing;
        fromPane.style.transform = 'translate3d(0, 0, 0)';
      }
      if (nPane) {
        nPane.style.transition = easing;
        nPane.style.transform = `translate3d(${(dir * width).toFixed(1)}px, 0, 0)`;
      }
      const finalize = () => settleSectionPanes(fromIdx);
      if (fromPane) {
        const onEnd = (ev: TransitionEvent) => {
          if (ev.target === fromPane && ev.propertyName === 'transform') finalize();
        };
        fromPane.addEventListener('transitionend', onEnd);
        sectionCleanupEndRef.current = () => {
          fromPane.removeEventListener('transitionend', onEnd);
        };
      }
      sectionAnimTimerRef.current = window.setTimeout(finalize, 210);
    };

    const onTouchStart = (e: TouchEvent) => {
      if (activeTouchId !== null || e.touches.length !== 1) return;
      const target = e.target as HTMLElement | null;
      if (
        target?.closest(
          'input, textarea, select, [role="slider"], [data-no-swipe-back="true"], [data-no-sheet-drag="true"]'
        )
      ) {
        return;
      }
      clearSectionAnimTimers();
      cancelRaf();
      setMountedSections((prev) =>
        prev.门店精选 && prev.品牌好物 && prev.常规食品
          ? prev
          : { 门店精选: true, 品牌好物: true, 常规食品: true }
      );
      const t = e.touches[0];
      activeTouchId = t.identifier;
      startX = t.clientX;
      startY = t.clientY;
      lastX = startX;
      lastTs = performance.now();
      velocityX = 0;
      offsetX = 0;
      dragDir = 0;
      neighborIdx = -1;
      mode = 'pending';
    };

    const onTouchMove = (e: TouchEvent) => {
      if (activeTouchId === null || mode === 'idle' || mode === 'vertical') return;
      if (
        el.closest('[data-sheet-dragging="true"]') ||
        (mode === 'pending' && Boolean(el.querySelector('[data-elastic-dragging="true"]')))
      ) {
        finishDrag(true);
        return;
      }
      const t = findTouchById(e.touches, activeTouchId);
      if (!t) {
        finishDrag(true);
        return;
      }
      const curX = t.clientX;
      const curY = t.clientY;
      const dx = curX - startX;
      const dy = curY - startY;

      if (mode === 'pending') {
        if (!e.cancelable) {
          mode = 'vertical';
          return;
        }
        if (Math.abs(dy) > 9 && Math.abs(dy) >= Math.abs(dx) * 1.15) {
          mode = 'vertical';
          return;
        }
        if (Math.abs(dx) > 7 && Math.abs(dx) > Math.abs(dy) * 1.1) {
          mode = 'horizontal';
          el.dataset.swipeBackDragging = 'true';
        } else {
          return;
        }
      }

      if (!e.cancelable) {
        finishDrag(true);
        return;
      }
      e.preventDefault();
      const now = performance.now();
      const dt = Math.max(4, now - lastTs);
      velocityX = velocityX * 0.4 + ((curX - lastX) / dt) * 0.6;
      lastX = curX;
      lastTs = now;
      const width = el.clientWidth || 360;
      offsetX = Math.max(-width, Math.min(width, dx));

      if (rafId === null) {
        rafId = requestAnimationFrame(() => {
          rafId = null;
          if (mode !== 'horizontal') return;
          applyLiveDrag(offsetX);
        });
      }
    };

    const finishDrag = (cancelled: boolean) => {
      activeTouchId = null;
      if (mode !== 'horizontal') {
        mode = 'idle';
        delete el.dataset.swipeBackDragging;
        return;
      }
      mode = 'idle';
      delete el.dataset.swipeBackDragging;
      cancelRaf();
      suppressClickUntil = performance.now() + 220;

      const width = el.clientWidth || 360;
      const curIdx = activeSectionIdxRef.current;
      const dir: 1 | -1 = dragDir !== 0 ? dragDir : offsetX < 0 ? 1 : -1;
      const nextSec = stepFoodLibrarySection(FOOD_LIBRARY_SECTIONS[curIdx], dir);
      const targetIdx =
        neighborIdx >= 0 ? neighborIdx : FOOD_LIBRARY_SECTIONS.indexOf(nextSec);
      const commitDist = Math.min(34, width * 0.12);
      const shouldCommit =
        !cancelled &&
        (Math.abs(offsetX) >= commitDist ||
          (Math.abs(offsetX) >= 12 && Math.abs(velocityX) >= 0.22));

      if (!shouldCommit) {
        snapBackDrag(curIdx, targetIdx, dir);
        return;
      }

      commitSectionStateRef.current(nextSec);
      animateSectionTransition(curIdx, targetIdx, dir, offsetX);
    };

    const onScrollCapture = () => {
      if (mode === 'horizontal') {
        finishDrag(true);
      } else if (mode === 'pending') {
        mode = 'vertical';
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      if (!shouldEndPrimaryTouch(e, activeTouchId)) return;
      finishDrag(false);
    };
    const onTouchCancel = () => finishDrag(true);
    const detachInterrupt = attachGestureInterruptGuards(() => {
      if (activeTouchId !== null || mode === 'horizontal') finishDrag(true);
    });
    const onClickCapture = (e: MouseEvent) => {
      if (performance.now() < suppressClickUntil) {
        e.preventDefault();
        e.stopPropagation();
      }
    };

    el.addEventListener('click', onClickCapture, true);
    el.addEventListener('touchstart', onTouchStart, { passive: true });
    el.addEventListener('touchmove', onTouchMove, { passive: false });
    el.addEventListener('scroll', onScrollCapture, { passive: true, capture: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    window.addEventListener('touchcancel', onTouchCancel, { passive: true });

    return () => {
      detachInterrupt();
      cancelRaf();
      delete el.dataset.swipeBackDragging;
      el.removeEventListener('click', onClickCapture, true);
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('touchmove', onTouchMove);
      el.removeEventListener('scroll', onScrollCapture, true);
      window.removeEventListener('touchend', onTouchEnd);
      window.removeEventListener('touchcancel', onTouchCancel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, activeBrandView, isGlobalSearching, imeTarget]);

  const exitBrandView = useCallback(() => {
    setImeTarget(null);
    setActiveBrandView(null);
    setBrandQuery('');
    setBrandExpandedId(null);
    setEditingCustomId(null);
    setActiveIndexKey(savedMainIndexKeyRef.current);
  }, []);

  // 方案 1：系统返回栈逐级接管（键盘 -> 门店/品牌页 -> 展开卡片 -> 统一动画关闭弹窗）
  useModalBackLayer(
    isOpen,
    () => (sheetDismissRef.current ? sheetDismissRef.current() : onClose()),
    'food-lib-modal'
  );
  useModalBackLayer(isOpen && Boolean(activeBrandView), exitBrandView, 'food-lib-brand');
  useModalBackLayer(
    isOpen && !activeBrandView && expandedId !== null,
    () => {
      setExpandedId(null);
      setEditingCustomId(null);
    },
    'food-lib-expanded'
  );
  useModalBackLayer(isOpen && imeTarget !== null, () => setImeTarget(null), 'food-lib-ime');

  if (!isOpen) return null;

  const enterBrandView = (
    brand: string,
    brandKind: BrandEntityKind,
    matchedItems?: FoodItem[],
    searchQuery?: string
  ) => {
    savedMainIndexKeyRef.current = activeIndexKey;
    setImeTarget(null);
    setBrandQuery('');
    setBrandExpandedId(null);
    setEditingCustomId(null);
    if (!matchedItems) {
      const syncCached = getCachedBrandFoodsSync(brand, allFoods);
      if (syncCached !== null) {
        setLoadedBrandState({ brand, items: syncCached, loading: false, error: null });
      } else {
        setLoadedBrandState({
          brand,
          items: allFoods.filter((f) => resolveFoodBrand(f) === brand),
          loading: true,
          error: null,
        });
      }
    }
    setActiveBrandView({ brand, brandKind, matchedItems, searchQuery });
  };

  const updateQuery = (next: string) => {
    setQuery(next);
    setAiResults([]);
    setEditingAiId(null);
    setAiQueryError(null);
  };

  const handleAiTrigger = async () => {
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
    try {
      const res = await searchFoodNutritionWithAI(q, 'all', visionSettings, countryCode);
      if (res.length === 0) {
        setAiQueryError('未查到该食品数据');
      }
      setAiResults(res);
    } catch (err) {
      setAiQueryError(err instanceof Error ? err.message : 'AI 查询失败');
    } finally {
      setIsQueryingAi(false);
    }
  };

  const handleUpdateAiItem = (updated: FoodItem) => {
    setAiResults((prev) => prev.map((it) => (it.id === updated.id ? updated : it)));
    setSavedIds((prev) => {
      if (!prev[updated.id]) return prev;
      const next = { ...prev };
      delete next[updated.id];
      return next;
    });
  };

  const handleImportAiItem = (item: FoodItem) => {
    const trimmedBrand = (item.brand ?? '').trim();
    if ((item.brandKind === 'store' || item.brandKind === 'brand') && !trimmedBrand) {
      setAiQueryError(
        item.brandKind === 'store' ? '请先在编辑信息中填写门店名称' : '请先在编辑信息中填写品牌名称'
      );
      setEditingAiId(item.id);
      return;
    }
    setAiQueryError(null);

    const normalizedItem: FoodItem = {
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
    onSaveCustomFood(normalizedItem);
    setSavedIds((prev) => ({ ...prev, [item.id]: true }));
    setEditingAiId(null);
    const sec = getFoodLibrarySection(normalizedItem);
    const destLabel = normalizedItem.brand ? `${sec} · ${normalizedItem.brand}` : sec;
    setCreatedTip(`已加入「${destLabel}」：${normalizedItem.name}`);
    window.setTimeout(() => setCreatedTip(null), 2600);
  };

  const handleUpdateCustomItem = (updated: FoodItem) => {
    const trimmedBrand = (updated.brand ?? '').trim();
    const cleaned: FoodItem = {
      ...updated,
      brand: trimmedBrand || undefined,
      brandKind:
        updated.brandKind === 'store' || updated.brandKind === 'brand'
          ? updated.brandKind
          : trimmedBrand
            ? resolveFoodEntityKind(updated) ?? 'brand'
            : undefined,
      subCategory: getFoodSubCategory(updated),
      libraryCategory: getFoodLibraryCategory(updated),
    };
    onSaveCustomFood(cleaned);
  };

  const imeValue = (() => {
    if (!imeTarget) return '';
    if (imeTarget.kind === 'search') return query;
    if (imeTarget.kind === 'brand_search') return brandQuery;
    if (imeTarget.kind === 'ai_name') {
      return aiResults.find((it) => it.id === imeTarget.itemId)?.name ?? '';
    }
    if (imeTarget.kind === 'ai_brand') {
      return aiResults.find((it) => it.id === imeTarget.itemId)?.brand ?? '';
    }
    if (imeTarget.kind === 'custom_name') {
      return customFoods.find((it) => it.id === imeTarget.itemId)?.name ?? '';
    }
    return customFoods.find((it) => it.id === imeTarget.itemId)?.brand ?? '';
  })();

  const handleImeChange = (next: string) => {
    if (!imeTarget) return;
    if (imeTarget.kind === 'search') {
      updateQuery(next);
      return;
    }
    if (imeTarget.kind === 'brand_search') {
      setBrandQuery(next);
      return;
    }
    if (imeTarget.kind === 'ai_name' || imeTarget.kind === 'ai_brand') {
      const target = aiResults.find((it) => it.id === imeTarget.itemId);
      if (!target) return;
      handleUpdateAiItem(
        imeTarget.kind === 'ai_name' ? { ...target, name: next } : { ...target, brand: next }
      );
      return;
    }
    const target = customFoods.find((it) => it.id === imeTarget.itemId);
    if (!target) return;
    handleUpdateCustomItem(
      imeTarget.kind === 'custom_name' ? { ...target, name: next } : { ...target, brand: next }
    );
  };

  const renderSectionDivider = (
    sectionKey: string,
    isFirst = false,
    ownerSec?: FoodLibrarySection
  ) => (
    <div
      ref={ownerSec ? bindSectionRef(ownerSec, sectionKey) : undefined}
      data-index-section={sectionKey}
      className={`flex items-center gap-1 px-1 ${isFirst ? 'pt-0' : 'pt-2'} pb-0.5 text-[11px] font-extrabold tracking-wide select-none`}
      style={{
        color: sectionKey === FAVORITE_INDEX_KEY ? 'var(--t-fat)' : 'var(--t-text-secondary)',
      }}
    >
      {sectionKey === FAVORITE_INDEX_KEY ? (
        <>
          <Star className="w-3 h-3 shrink-0" fill="currentColor" />
          <span>收藏</span>
        </>
      ) : (
        <span>{sectionKey}</span>
      )}
    </div>
  );

  const handleToggleMainCard = useCallback(
    (itemId: string, cardKey: string, nextOpen: boolean) => {
      if (nextOpen) {
        captureExpandScrollTarget(cardKey);
      } else if (editingCustomId === itemId) {
        setEditingCustomId(null);
      }
      setExpandedId(nextOpen ? itemId : null);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editingCustomId]
  );

  const handleToggleBrandCard = useCallback(
    (itemId: string, cardKey: string, nextOpen: boolean) => {
      if (nextOpen) {
        captureExpandScrollTarget(cardKey);
      } else if (editingCustomId === itemId) {
        setEditingCustomId(null);
      }
      setBrandExpandedId(nextOpen ? itemId : null);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editingCustomId]
  );

  const handleSelectFlavor = useCallback((itemId: string, flavorId: string) => {
    setSelectedFlavorMap((prev) => ({ ...prev, [itemId]: flavorId }));
  }, []);

  const handleStartEditCustom = useCallback((itemId: string) => {
    setEditingCustomId(itemId);
  }, []);

  const handleStartEditCustomName = useCallback((itemId: string) => {
    setImeTarget({ kind: 'custom_name', itemId });
  }, []);

  const handleStartEditCustomBrand = useCallback((itemId: string) => {
    setImeTarget({ kind: 'custom_brand', itemId });
  }, []);

  const handleDoneEditCustom = useCallback(() => {
    setEditingCustomId(null);
    setImeTarget((prev) =>
      prev && (prev.kind === 'custom_name' || prev.kind === 'custom_brand') ? null : prev
    );
  }, []);

  const renderFoodCard = (item: FoodItem, groupedBrand?: string) => {
    const isBrandCard = Boolean(groupedBrand);
    const isExpanded = isBrandCard ? brandExpandedId === item.id : expandedId === item.id;
    const isCustom = customIdSet.has(item.id);
    const isEditingCustom = isCustom && editingCustomId === item.id;
    const activeTextTarget =
      imeTarget?.kind === 'custom_name' && imeTarget.itemId === item.id
        ? 'name'
        : imeTarget?.kind === 'custom_brand' && imeTarget.itemId === item.id
          ? 'brand'
          : null;
    return (
      <FoodLibraryItemCard
        key={item.id}
        item={item}
        groupedBrand={groupedBrand}
        assessment={evaluateFoodHealthCached(item, foodDayCtx)}
        isExpanded={isExpanded}
        isCustom={isCustom}
        isEditingCustom={isEditingCustom}
        isFavorite={favoriteFoodIdSet.has(item.id)}
        selectedFlavorId={selectedFlavorMap[item.id]}
        activeTextTarget={activeTextTarget}
        bindRef={bindCardRef(`item:${item.id}`)}
        onToggleExpand={isBrandCard ? handleToggleBrandCard : handleToggleMainCard}
        onToggleFavorite={onToggleFavoriteFood}
        onSelectFlavor={handleSelectFlavor}
        onStartEditCustom={handleStartEditCustom}
        onDeleteCustom={onDeleteCustomFood}
        onUpdateCustom={handleUpdateCustomItem}
        onDoneEditCustom={handleDoneEditCustom}
        onStartEditCustomName={handleStartEditCustomName}
        onStartEditCustomBrand={handleStartEditCustomBrand}
      />
    );
  };

  const renderAiCandidateCard = (item: FoodItem) => {
    const giKey = resolveFoodGi(item);
    const gi = GI_BADGE_META[giKey];
    const subCat = getFoodSubCategory(item);
    const section = getFoodLibrarySection(item);
    const brand = resolveFoodBrand(item);
    const entityKind = resolveFoodEntityKind(item);
    const isNewEntity = Boolean(brand && !existingBrandMap.has(brand));
    const isEditing = editingAiId === item.id;
    const isSaved = Boolean(savedIds[item.id]);
    const isDetailsExpanded = expandedAiId === item.id;
    const assessment = evaluateFoodHealthCached(item, foodDayCtx);
    const toneFg = getFoodHealthToneColor(assessment.tone);
    const isCaution = assessment.tone === 'caution';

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
                  style={{ color: toneFg }}
                >
                  {assessment.recommendedText}
                </span>
              )}
              <ChevronDown
                className={`w-3.5 h-3.5 transition ${isDetailsExpanded ? 'rotate-180' : ''}`}
                style={{ color: 'var(--t-text-secondary)', opacity: 0.7 }}
              />
            </div>
          </div>

          <div
            className="flex items-center gap-1.5 flex-wrap text-[11px] leading-none"
            style={{ color: 'var(--t-text-secondary)' }}
          >
            <span className="font-medium">{subCat}</span>
            <span aria-hidden="true" className="opacity-35">·</span>
            <span className="inline-flex items-center gap-1 font-semibold" style={{ color: toneFg }}>
              <span
                aria-hidden="true"
                className="w-1.5 h-1.5 rounded-full shrink-0"
                style={{ backgroundColor: toneFg }}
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
            <span aria-hidden="true" className="opacity-35">·</span>
            {brand && entityKind ? (
              <span className="inline-flex items-center gap-1 font-medium">
                <span style={{ color: 'var(--t-text-primary)' }}>
                  {entityKind === 'store' ? '门店' : '品牌'}·{brand}
                </span>
                {isNewEntity && (
                  <span className="px-1.5 py-0.5 rounded text-[10px] t-pill-soft font-bold leading-none">
                    新增
                  </span>
                )}
              </span>
            ) : (
              <span className="font-medium">{section}</span>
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

        {isDetailsExpanded && (
          <div className="px-3 pb-2.5 pt-2" style={{ borderTop: '1px solid var(--t-border)' }}>
            <NutritionFactsTable item={item} compact />
          </div>
        )}

        <div
          className="px-3 py-2 flex items-center justify-end gap-1.5 text-[11px]"
          style={{ borderTop: '1px solid var(--t-border)' }}
        >
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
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
            {isEditing ? '收起' : '编辑信息'}
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleImportAiItem(item);
            }}
            disabled={isSaved}
            className={`px-3 py-1 rounded-xl font-semibold inline-flex items-center gap-1 ${
              isSaved ? 't-pill-soft' : 't-btn-accent'
            }`}
          >
            {isSaved ? (
              '已加入'
            ) : (
              <>
                <Plus className="w-3 h-3" /> 加入食品库
              </>
            )}
          </button>
        </div>

        {isEditing && (
          <AiFoodEditPanel
            item={item}
            title="编辑信息（每 100g）"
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

  const mainViewContent = (
    <div className="flex-1 min-h-0 flex flex-col">
      {/* 顶区：主视图（3 项一级分组 + 搜索框） */}
      <div
        data-sheet-drag-zone="true"
        className="t-sheet-header pb-2 space-y-2"
      >
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm font-extrabold shrink-0">食品库</span>
          <span
            className="text-[11px] font-semibold tabular-nums shrink-0"
            style={{ color: 'var(--t-text-secondary)' }}
          >
            {isGlobalSearching ? `${searchDisplayEntries.reduce((s, e) => s + (e.kind === 'brand_group' ? e.count : 1), 0)} 项` : sectionHeaderCounts[activeSection]}
          </span>
        </div>

        {/* 单行 3 项一级分组（精致展馆风：门店精选 / 品牌好物 / 常规食品） */}
        <SegmentedControl<FoodLibrarySection>
          options={FOOD_LIBRARY_SECTIONS.map((s) => ({ value: s, label: s }))}
          value={activeSection}
          onChange={selectSection}
          surface="muted"
          fullWidth
          radiusClass="rounded-2xl"
          thumbRadiusClass="rounded-xl"
          className="p-1 gap-1"
          itemClassName="py-1.5 text-xs font-bold"
          inactiveClassName="opacity-70 hover:opacity-100"
          ariaLabel="食品库分组"
        />

        {/* 全库搜索框 + AI 检索按钮 */}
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
                <span>搜门店、品牌或常规食品</span>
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

      {/* 主体滚动区（一级 3 面板 GPU 循环滑动 + 右侧 ★/A~# 跳选条） */}
      <div ref={swipeContainerRef} className="relative flex-1 min-h-0 flex flex-col overflow-hidden">
        <div
          className={
            isGlobalSearching
              ? 'absolute inset-0 invisible pointer-events-none select-none overflow-hidden'
              : 'relative z-10 flex-1 min-h-0 overflow-hidden'
          }
          aria-hidden={isGlobalSearching}
        >
          {FOOD_LIBRARY_SECTIONS.map((sec, secIdx) => {
            const isSecActive = sec === activeSection;
            const isMounted = mountedSections[sec] || isSecActive;
            const secModel = sectionIndexedModels[sec];
            const secVisible = sectionVisibleCounts[sec];
            const secRows = isMounted ? secModel.rows.slice(0, secVisible) : [];
            const secHasMore = isMounted && secVisible < secModel.rows.length;
            return (
              <div
                key={sec}
                ref={(node) => {
                  sectionPaneRefs.current[secIdx] = node;
                }}
                aria-hidden={!isSecActive}
                className="absolute inset-0 flex flex-col"
                style={
                  !isSecActive
                    ? {
                        visibility: 'hidden',
                        opacity: 0,
                        transform: 'translate3d(-200%, 0, 0)',
                        pointerEvents: 'none',
                      }
                    : undefined
                }
              >
                {isMounted ? (
                  <ElasticScrollView
                    as="div"
                    scrollerRef={sectionScrollerRefMap[sec]}
                    className="flex-1 min-h-0"
                    innerClassName={
                      showIndexRail
                        ? 'pt-1.5 pb-4 pl-4 pr-8 space-y-1.5'
                        : 'px-4 pt-1.5 pb-4 space-y-1.5'
                    }
                    onClick={() => {
                      if (imeTarget?.kind === 'search' || imeTarget?.kind === 'brand_search') {
                        setImeTarget(null);
                      }
                    }}
                  >
                    {secModel.rows.length === 0 ? (
                      <div className="py-10 text-center text-xs" style={{ color: 'var(--t-text-secondary)' }}>
                        当前分组下暂无条目
                      </div>
                    ) : (
                      <>
                        <div className="space-y-1.5">
                          {secRows.map((row, rowIdx) => {
                            const entry = row.item;
                            if (entry.kind === 'single') {
                              return (
                                <React.Fragment key={entry.item.id}>
                                  {row.isSectionStart &&
                                    renderSectionDivider(row.sectionKey, rowIdx === 0, sec)}
                                  {renderFoodCard(entry.item)}
                                </React.Fragment>
                              );
                            }
                            return (
                              <React.Fragment key={`brand-${entry.brandKind}-${entry.brand}`}>
                                {row.isSectionStart &&
                                  renderSectionDivider(row.sectionKey, rowIdx === 0, sec)}
                                <FoodLibraryBrandRow
                                  brand={entry.brand}
                                  brandKind={entry.brandKind}
                                  count={entry.count}
                                  minKcal={entry.minKcal}
                                  maxKcal={entry.maxKcal}
                                  isFavorite={favoriteBrandSet.has(entry.brand)}
                                  onEnter={(b, k) => enterBrandView(b, k)}
                                  onToggleFavorite={onToggleFavoriteBrand}
                                />
                              </React.Fragment>
                            );
                          })}
                        </div>
                        {secHasMore && (
                          <div
                            ref={(node) => {
                              sectionLoadMoreRefs.current[sec] = node;
                            }}
                            className="h-4"
                          />
                        )}
                      </>
                    )}
                  </ElasticScrollView>
                ) : (
                  <div className="flex-1 min-h-0" />
                )}
              </div>
            );
          })}
        </div>

        {/* 全局搜索结果覆盖层 */}
        {isGlobalSearching && (
          <ElasticScrollView
            as="div"
            scrollerRef={searchScrollRef}
            resetKey={`search-${deferredQuery.trim()}`}
            className="relative z-10 flex-1 min-h-0"
            innerClassName="px-4 pt-1.5 pb-4 space-y-1.5"
            onClick={() => {
              if (imeTarget?.kind === 'search' || imeTarget?.kind === 'brand_search') {
                setImeTarget(null);
              }
            }}
          >
            {aiResults.length > 0 && (
              <div className="space-y-2">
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

            {mainDisplayCount === 0 ? (
              aiResults.length === 0 && (
                <div className="py-10 text-center">
                  {shardSearchState.loading ? (
                    <div
                      className="inline-flex items-center gap-1.5 text-xs"
                      style={{ color: 'var(--t-text-secondary)' }}
                    >
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>检索中...</span>
                    </div>
                  ) : hasBeverageOnlySearchHit ? (
                    <div className="text-xs" style={{ color: 'var(--t-text-secondary)' }}>
                      饮品请在记录饮水中记录
                    </div>
                  ) : shardSearchState.offlineFallback ? (
                    <div className="text-xs" style={{ color: 'var(--t-danger)' }}>
                      离线状态下暂无法检索未缓存分片，请联网后重试
                    </div>
                  ) : (
                    <div className="text-xs" style={{ color: 'var(--t-text-secondary)' }}>
                      {query.trim() ? `未找到“${query.trim()}”` : '当前分组下暂无条目'}
                    </div>
                  )}
                </div>
              )
            ) : (
              <>
                <div className="space-y-1.5">
                  {visibleMainSearchEntries.map((entry) => {
                    if (entry.kind === 'single') {
                      return renderFoodCard(entry.item);
                    }
                    return (
                      <FoodLibraryBrandRow
                        key={`brand-${entry.brandKind}-${entry.brand}`}
                        brand={entry.brand}
                        brandKind={entry.brandKind}
                        count={entry.count}
                        minKcal={entry.minKcal}
                        maxKcal={entry.maxKcal}
                        isFavorite={favoriteBrandSet.has(entry.brand)}
                        surfaceClass="t-card-muted"
                        onEnter={(b, k) =>
                          enterBrandView(b, k, entry.items, deferredQuery.trim())
                        }
                        onToggleFavorite={onToggleFavoriteBrand}
                      />
                    );
                  })}
                </div>
                {hasMoreEntries && !activeBrandView && (
                  <div ref={loadMoreSentinelRef} className="h-4" />
                )}
              </>
            )}
          </ElasticScrollView>
        )}

        {/* 右侧 ★ + A~# 快速字母跳选条（支持点击与按住上下滑动连续跳选） */}
        {showIndexRail && activeIndexedModel && (
          <>
            <div
              ref={indexRailRef}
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
                const key = getIndexKeyFromClientY(e.clientY, rect.top, rect.height);
                jumpToIndexKey(key);
              }}
              onPointerMove={(e) => {
                if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                e.stopPropagation();
                const rect = e.currentTarget.getBoundingClientRect();
                const key = getIndexKeyFromClientY(e.clientY, rect.top, rect.height);
                jumpToIndexKey(key);
              }}
              onPointerUp={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId);
                }
                scheduleHideBubble();
              }}
              onPointerCancel={() => scheduleHideBubble()}
              className="absolute right-1 top-1/2 -translate-y-1/2 z-20 h-[calc(100%-12px)] max-h-[380px] w-[22px] py-1 rounded-full flex flex-col items-center justify-between touch-none select-none cursor-pointer"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--t-card-muted) 92%, transparent)',
                border: '1px solid var(--t-border)',
              }}
            >
              {FOOD_INDEX_KEYS.map((key) => {
                const hasItems = activeIndexedModel.availableKeys.has(key);
                const isActive = activeIndexKey === key;
                const isFavKey = key === FAVORITE_INDEX_KEY;
                return (
                  <span
                    key={key}
                    className={`w-4 flex-1 min-h-0 flex items-center justify-center rounded-full text-[8.5px] sm:text-[9.5px] leading-none font-bold transition-transform ${
                      isActive ? 'scale-110' : ''
                    }`}
                    style={{
                      backgroundColor: isActive ? 'var(--t-accent)' : 'transparent',
                      color: isActive
                        ? 'var(--t-accent-fg)'
                        : isFavKey && hasItems
                          ? 'var(--t-fat)'
                          : 'var(--t-text-primary)',
                      opacity: isActive ? 1 : hasItems ? 0.78 : 0.24,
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

  const brandSubpageContent = activeBrandView ? (
    <div className="flex-1 min-h-0 flex flex-col">
      <div
        data-sheet-drag-zone="true"
        className="t-sheet-header pb-2 space-y-2"
      >
        <div className="flex items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={exitBrandView}
            className="text-xs font-semibold shrink-0 py-0.5 active:opacity-60 transition"
            style={{ color: 'var(--t-text-secondary)' }}
          >
            食品库
          </button>
          <span className="text-xs opacity-35 shrink-0">/</span>
          <BrandEntityBadgeIcon kind={activeBrandView.brandKind} />
          <span className="text-sm font-extrabold truncate">{activeBrandView.brand}</span>
          <div className="ml-auto flex items-center gap-1.5 shrink-0">
            <span
              className="text-[11px] font-semibold tabular-nums"
              style={{ color: 'var(--t-text-secondary)' }}
            >
              {headerCountText}
            </span>
            <button
              type="button"
              aria-label={favoriteBrandSet.has(activeBrandView.brand) ? '取消收藏' : '收藏'}
              onClick={(e) => {
                e.stopPropagation();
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
            {brandQuery ? (
              <span className="truncate font-medium flex items-center">
                <span>{brandQuery}</span>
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
                <span>在「{activeBrandView.brand}」内筛选</span>
              </span>
            )}
            {brandQuery && (
              <button
                type="button"
                aria-label="清空店内筛选"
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
        scrollerRef={brandScrollRef}
        resetKey={`brand-${activeBrandView.brand}-${activeBrandView.searchQuery ?? 'all'}-${deferredBrandQuery.trim()}`}
        className="flex-1 min-h-0"
        innerClassName="px-4 pt-1.5 pb-4 space-y-2"
        onClick={() => {
          if (imeTarget?.kind === 'search' || imeTarget?.kind === 'brand_search') {
            setImeTarget(null);
          }
        }}
      >
        {activeBrandFilteredItems.length === 0 ? (
          loadedBrandState.loading && loadedBrandState.brand === activeBrandView.brand ? (
            <div
              className="py-10 flex items-center justify-center gap-1.5 text-xs"
              style={{ color: 'var(--t-text-secondary)' }}
            >
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>加载中...</span>
            </div>
          ) : loadedBrandState.error && loadedBrandState.brand === activeBrandView.brand ? (
            <div className="py-10 text-center text-xs" style={{ color: 'var(--t-danger)' }}>
              {loadedBrandState.error}
            </div>
          ) : (
            <div className="py-10 text-center text-xs" style={{ color: 'var(--t-text-secondary)' }}>
              {brandQuery.trim()
                ? `未在「${activeBrandView.brand}」找到“${brandQuery.trim()}”`
                : '暂无商品'}
            </div>
          )
        ) : (
          <>
            <div className="space-y-2">
              {visibleBrandItems.map((subItem) =>
                renderFoodCard(subItem, activeBrandView.brand)
              )}
            </div>
            {hasMoreEntries && <div ref={loadMoreSentinelRef} className="h-4" />}
          </>
        )}
      </ElasticScrollView>
    </div>
  ) : null;

  return (
    <>
      <GestureSheet
        isOpen={isOpen}
        onClose={onClose}
        dismissRef={sheetDismissRef}
        registerBackLayer={false}
        pullToDismiss="drawer"
        closeOnBackdrop
        hasUnsavedChanges={editingCustomId !== null || editingAiId !== null}
        sheetClassName={`w-full max-w-lg ${
          imeTarget !== null ? 'h-[90dvh] sm:h-[88dvh]' : 'h-[76dvh] sm:h-[78dvh]'
        } rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden t-modal-glass`}
      >
        <SwipeBackStack
          isSubpageOpen={Boolean(activeBrandView)}
          subpageKey={`brand-${activeBrandView?.brand ?? 'none'}`}
          onCloseSubpage={exitBrandView}
          base={mainViewContent}
          subpage={brandSubpageContent}
        />

        <AppImeKeyboard
          isOpen={imeTarget !== null}
          value={imeValue}
          onChange={handleImeChange}
          onClose={() => setImeTarget(null)}
          onSubmit={
            imeTarget?.kind === 'search'
              ? () => {
                  setImeTarget(null);
                  if (query.trim() && mainDisplayCount === 0) {
                    void handleAiTrigger();
                  }
                }
              : () => setImeTarget(null)
          }
          submitLabel={imeTarget?.kind === 'search' ? '搜索' : '完成'}
          foods={allFoods}
          visionSettings={visionSettings}
        />
      </GestureSheet>

      <AiConfigPromptModal
        isOpen={showAiConfigPrompt}
        onCancel={() => setShowAiConfigPrompt(false)}
        onGoConfigure={() => {
          setShowAiConfigPrompt(false);
          onClose();
          onOpenSettings();
        }}
      />
    </>
  );
});

FoodLibraryModal.displayName = 'FoodLibraryModal';
