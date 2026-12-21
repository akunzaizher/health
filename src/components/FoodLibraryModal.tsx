import React, { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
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
  FoodItem,
  FoodLibrarySection,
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
  getCachedCatalogManifest,
  isAllowedFoodItemByChineseBrand,
  mergeCatalogDirectory,
  searchCatalogAsync,
} from '../services/foodCatalogLoader';
import type { FoodCatalogManifest } from '../types/foodCatalog';
import { formatFoodSingleServing } from '../utils/servingCopy';
import { AppImeKeyboard } from './AppImeKeyboard';
import { AiConfigPromptModal } from './AiConfigPromptModal';
import { AiFoodEditPanel } from './AiFoodEditPanel';
import { BrandEntityBadgeIcon } from './FoodBrandIcons';
import { ElasticScrollView } from './ElasticScrollView';
import { GestureSheet } from './GestureSheet';
import { SegmentedControl } from './SegmentedControl';
import { smartScrollExpandedIntoView } from '../utils/smartExpandScroll';
import { useModalBackLayer } from '../utils/modalBackStack';
import { useSwipeRightBack } from '../utils/useSwipeRightBack';
import {
  FAVORITE_INDEX_KEY,
  FOOD_INDEX_KEYS,
  buildFavoriteIndexedList,
  getIndexKeyFromClientY,
  resolveJumpIndexKey,
} from '../utils/foodLibraryIndex';

interface FoodLibraryModalProps {
  isOpen: boolean;
  countryCode?: CountryCode;
  customFoods: FoodItem[];
  favoriteFoodIds: string[];
  favoriteBrands: string[];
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

const INITIAL_VISIBLE_COUNT = 30;
const LOAD_MORE_STEP = 30;

export const FoodLibraryModal: React.FC<FoodLibraryModalProps> = ({
  isOpen,
  countryCode = 'CN',
  customFoods,
  favoriteFoodIds,
  favoriteBrands,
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

  const [mainVisibleCount, setMainVisibleCount] = useState(INITIAL_VISIBLE_COUNT);
  const [brandVisibleCount, setBrandVisibleCount] = useState(INITIAL_VISIBLE_COUNT);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editingCustomId, setEditingCustomId] = useState<string | null>(null);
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

  const listScrollRef = useRef<HTMLDivElement | null>(null);
  const swipeContainerRef = useRef<HTMLDivElement | null>(null);
  const sheetDismissRef = useRef<(() => void) | null>(null);
  const indexRailRef = useRef<HTMLDivElement | null>(null);
  const savedMainScrollTopRef = useRef<number>(0);
  const savedMainIndexKeyRef = useRef<string>('A');
  const pendingRestoreMainScrollRef = useRef<boolean>(false);
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);
  const cardNodeMapRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const sectionNodeMapRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const pendingScrollTargetRef = useRef<{ key: string; prevOffsetTop: number | null } | null>(null);
  const pendingJumpKeyRef = useRef<string | null>(null);
  const bubbleTimerRef = useRef<number | null>(null);

  const bindCardRef = (key: string) => (node: HTMLDivElement | null) => {
    if (node) {
      cardNodeMapRef.current.set(key, node);
    } else {
      cardNodeMapRef.current.delete(key);
    }
  };

  const bindSectionRef = (key: string) => (node: HTMLDivElement | null) => {
    if (node) {
      sectionNodeMapRef.current.set(key, node);
    } else {
      sectionNodeMapRef.current.delete(key);
    }
  };

  const captureExpandScrollTarget = (key: string) => {
    const scroller = listScrollRef.current;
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
      listScrollRef.current,
      cardNodeMapRef.current.get(pending.key) ?? null,
      pending.prevOffsetTop,
      10
    );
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
    const handleOnline = () => {
      if (!getCachedCatalogManifest()) loadManifest();
    };
    window.addEventListener('online', handleOnline);
    return () => {
      active = false;
      window.removeEventListener('online', handleOnline);
    };
  }, [isOpen]);

  const customIdSet = useMemo(() => new Set(customFoods.map((f) => f.id)), [customFoods]);
  const favoriteFoodIdSet = useMemo(() => new Set(favoriteFoodIds), [favoriteFoodIds]);
  const favoriteBrandSet = useMemo(() => new Set(favoriteBrands), [favoriteBrands]);
  const allFoods = useMemo(
    () => sortFoodsByPinyinInitial([...customFoods, ...BUILTIN_FOOD_DB]),
    [customFoods]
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

  const catalogDirectory = useMemo(
    () =>
      mergeCatalogDirectory(allFoods, catalogManifest, {
        chineseBrandsOnly: true,
        preserveBrands: preserveCustomBrands,
      }),
    [allFoods, catalogManifest, preserveCustomBrands]
  );

  // 库内已有门店/品牌集合（用于 AI 候选标记「新增门店 / 新增品牌」）
  const existingBrandMap = useMemo(() => {
    const map = new Map<string, BrandEntityKind>();
    for (const s of catalogDirectory.stores) map.set(s.brand, 'store');
    for (const b of catalogDirectory.brands) {
      if (!map.has(b.brand)) map.set(b.brand, 'brand');
    }
    return map;
  }, [catalogDirectory]);

  const standaloneAllItems = useMemo(
    () => sortFoodsByPinyinInitial(catalogDirectory.regulars),
    [catalogDirectory.regulars]
  );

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

  // 进入二级门店/品牌页时按需拉取单个对应分片
  useEffect(() => {
    if (!isOpen || !activeBrandView || activeBrandView.matchedItems) {
      setLoadedBrandState({ brand: '', items: [], loading: false, error: null });
      return;
    }
    const target = activeBrandView.brand;
    const token = brandLoadGuardRef.current.next();
    const coreSeed = allFoods.filter((f) => resolveFoodBrand(f) === target);
    setLoadedBrandState({ brand: target, items: coreSeed, loading: true, error: null });

    void ensureBrandFoodsLoaded(target, allFoods).then((res) => {
      if (!brandLoadGuardRef.current.isCurrent(token)) return;
      setLoadedBrandState({
        brand: target,
        items: res.items,
        loading: false,
        error:
          res.offlineFallback && res.items.length === 0
            ? '离线状态下暂无法加载该分片，请联网后重试'
            : null,
      });
    });
  }, [isOpen, activeBrandView, allFoods]);

  // 主列表条目：搜索时跨全库分片检索；未搜索时按 3 项一级分组展示轻量目录摘要
  const mainDisplayEntries: LibraryMainEntry[] = useMemo(() => {
    if (isGlobalSearching) {
      const q = deferredQuery.trim();
      const rawBaseItems =
        shardSearchState.query === q && shardSearchState.items.length > 0
          ? shardSearchState.items
          : fuzzySearchFoods(q, [...allFoods, ...standaloneAllItems]);
      const baseItems = rawBaseItems.filter((item) =>
        isAllowedFoodItemByChineseBrand(item, customIdSet)
      );
      return groupFoodsByBrand(baseItems, {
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
      });
    }

    if (activeSection === '门店精选') {
      return catalogDirectory.stores.map((s) => ({
        kind: 'brand_group',
        brand: s.brand,
        brandKind: 'store',
        count: s.count,
        minKcal: s.minKcal,
        maxKcal: s.maxKcal,
      }));
    }

    if (activeSection === '品牌好物') {
      return catalogDirectory.brands.map((b) => ({
        kind: 'brand_group',
        brand: b.brand,
        brandKind: 'brand',
        count: b.count,
        minKcal: b.minKcal,
        maxKcal: b.maxKcal,
      }));
    }

    return standaloneAllItems.map((item) => ({ kind: 'single' as const, item }));
  }, [
    allFoods,
    activeSection,
    catalogDirectory,
    standaloneAllItems,
    deferredQuery,
    isGlobalSearching,
    shardSearchState,
  ]);

  // 二级门店/品牌页数据：若从搜索进入则严格展示搜索命中的相关商品；否则展示合并后的单分片全量商品
  const activeBrandAllItems = useMemo(() => {
    if (!activeBrandView) return [];
    const target = activeBrandView.brand;
    if (activeBrandView.matchedItems) {
      return activeBrandView.matchedItems;
    }
    if (loadedBrandState.brand === target && loadedBrandState.items.length > 0) {
      return loadedBrandState.items;
    }
    const list = allFoods.filter((f) => resolveFoodBrand(f) === target);
    return [...list].sort((a, b) =>
      compareFoodNamesByPinyin(
        stripBrandPrefixFromName(a.name, target),
        stripBrandPrefixFromName(b.name, target)
      )
    );
  }, [allFoods, activeBrandView, loadedBrandState]);

  const activeBrandFilteredItems = useMemo(() => {
    if (!activeBrandView) return [];
    const q = deferredBrandQuery.trim();
    if (!q) return activeBrandAllItems;
    return fuzzySearchFoods(q, activeBrandAllItems);
  }, [activeBrandView, activeBrandAllItems, deferredBrandQuery]);

  // 主列表按「★ 收藏优先（A 之前） + A~# 首字母」构建索引模型（全局搜索时保持相关性顺序）
  const mainIndexedModel = useMemo(() => {
    if (isGlobalSearching) return null;
    return buildFavoriteIndexedList(mainDisplayEntries, {
      getSortName: (entry) => (entry.kind === 'brand_group' ? entry.brand : entry.item.name),
      isFavorite: (entry) =>
        entry.kind === 'brand_group'
          ? favoriteBrandSet.has(entry.brand)
          : favoriteFoodIdSet.has(entry.item.id),
    });
  }, [isGlobalSearching, mainDisplayEntries, favoriteBrandSet, favoriteFoodIdSet]);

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

  const activeIndexedModel = activeBrandView ? null : mainIndexedModel;
  // 仅主列表展示右侧字母索引列；键盘弹出或可视区高度被压缩时自动隐藏，彻底杜绝字母重叠
  const showIndexRail = Boolean(
    !activeBrandView &&
      imeTarget === null &&
      railSpaceSufficient &&
      activeIndexedModel &&
      activeIndexedModel.rows.length > 0
  );

  useEffect(() => {
    if (imeTarget !== null) {
      setScrubberBubbleKey(null);
    }
    if (!isOpen) return;
    const node = swipeContainerRef.current;
    if (!node) return;
    const updateHeight = () => {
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
      for (const e of mainDisplayEntries) {
        total += e.kind === 'brand_group' ? e.count : 1;
      }
      return `${total} 项`;
    }
    if (activeSection === '门店精选') {
      const totalItems = mainDisplayEntries.reduce(
        (s, e) => s + (e.kind === 'brand_group' ? e.count : 1),
        0
      );
      return `${mainDisplayEntries.length} 家 · ${totalItems} 款`;
    }
    if (activeSection === '品牌好物') {
      const totalItems = mainDisplayEntries.reduce(
        (s, e) => s + (e.kind === 'brand_group' ? e.count : 1),
        0
      );
      return `${mainDisplayEntries.length} 个 · ${totalItems} 款`;
    }
    return `${mainDisplayEntries.length} 项`;
  }, [
    activeBrandView,
    activeBrandFilteredItems.length,
    isGlobalSearching,
    activeSection,
    mainDisplayEntries,
  ]);

  const mainTotalListLength = mainIndexedModel
    ? mainIndexedModel.rows.length
    : mainDisplayEntries.length;

  const currentTotalListLength = activeBrandView
    ? activeBrandOrderedItems.length
    : mainTotalListLength;

  // 仅在切换一级分组或主搜索词变更时重置主列表分页与保存的滚动位置；进出二级门店/品牌页时完整保留主列表分页与滚动状态
  useEffect(() => {
    setMainVisibleCount(INITIAL_VISIBLE_COUNT);
    setExpandedId(null);
    setEditingCustomId(null);
    pendingJumpKeyRef.current = null;
    savedMainScrollTopRef.current = 0;
    pendingRestoreMainScrollRef.current = false;
    const firstKey = mainIndexedModel?.rows[0]?.sectionKey ?? 'A';
    savedMainIndexKeyRef.current = firstKey;
    setActiveIndexKey(firstKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSection, deferredQuery]);

  // 仅在切换二级门店/品牌页或店内筛选词时重置二级页分页与展开项
  useEffect(() => {
    if (!activeBrandView) return;
    setBrandVisibleCount(INITIAL_VISIBLE_COUNT);
    setExpandedId(null);
    setEditingCustomId(null);
  }, [activeBrandView?.brand, activeBrandView?.searchQuery, deferredBrandQuery]);

  useEffect(() => {
    return () => {
      if (bubbleTimerRef.current !== null) {
        window.clearTimeout(bubbleTimerRef.current);
      }
    };
  }, []);

  const visibleMainRows = useMemo(
    () => (mainIndexedModel ? mainIndexedModel.rows.slice(0, mainVisibleCount) : []),
    [mainIndexedModel, mainVisibleCount]
  );

  const visibleMainSearchEntries = useMemo(
    () => (isGlobalSearching ? mainDisplayEntries.slice(0, mainVisibleCount) : []),
    [isGlobalSearching, mainDisplayEntries, mainVisibleCount]
  );

  const visibleBrandItems = useMemo(
    () => (activeBrandView ? activeBrandOrderedItems.slice(0, brandVisibleCount) : []),
    [activeBrandView, activeBrandOrderedItems, brandVisibleCount]
  );

  const hasMoreEntries = activeBrandView
    ? brandVisibleCount < activeBrandOrderedItems.length
    : mainVisibleCount < mainTotalListLength;

  const scrollToSectionKey = (key: string): boolean => {
    const scroller = listScrollRef.current;
    const node = sectionNodeMapRef.current.get(key);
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
  }, [mainVisibleCount, activeSection, activeBrandView?.brand, activeIndexedModel]);

  // 从二级门店/品牌页返回主列表时，在绘制前同步恢复滚动位置与右侧字母高亮（零闪动、零截断上移）
  useLayoutEffect(() => {
    if (!isOpen || activeBrandView || !pendingRestoreMainScrollRef.current) return;
    pendingRestoreMainScrollRef.current = false;
    const scroller = listScrollRef.current;
    if (!scroller) return;
    const maxScroll = Math.max(0, scroller.scrollHeight - scroller.clientHeight);
    scroller.scrollTop = Math.min(savedMainScrollTopRef.current, maxScroll);

    if (showIndexRail && sectionNodeMapRef.current.size > 0) {
      const scrollerTop = scroller.getBoundingClientRect().top;
      let currentKey: string | null = null;
      for (const key of FOOD_INDEX_KEYS) {
        const node = sectionNodeMapRef.current.get(key);
        if (!node) continue;
        const relTop = node.getBoundingClientRect().top - scrollerTop;
        if (relTop <= 28) {
          currentKey = key;
        } else {
          break;
        }
      }
      setActiveIndexKey(currentKey ?? savedMainIndexKeyRef.current);
    } else {
      setActiveIndexKey(savedMainIndexKeyRef.current);
    }
  }, [isOpen, activeBrandView, showIndexRail]);

  const jumpToIndexKey = (rawKey: string) => {
    if (!activeIndexedModel) return;
    setScrubberBubbleKey(rawKey);
    if (bubbleTimerRef.current !== null) {
      window.clearTimeout(bubbleTimerRef.current);
      bubbleTimerRef.current = null;
    }

    const resolved = resolveJumpIndexKey(rawKey, activeIndexedModel.availableKeys);
    if (!resolved) return;
    setActiveIndexKey(resolved);

    const startIdx = activeIndexedModel.keyToStartIndex.get(resolved) ?? 0;
    if (startIdx >= mainVisibleCount) {
      pendingJumpKeyRef.current = resolved;
      setMainVisibleCount((prev) =>
        Math.max(prev, Math.min(mainTotalListLength, startIdx + LOAD_MORE_STEP))
      );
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

  // 无缝触底加载 + 当前可见字母索引同步
  useEffect(() => {
    if (!isOpen) return;
    const scroller = listScrollRef.current;
    if (!scroller) return;

    const isBrandMode = Boolean(activeBrandView);
    const loadNextPage = () => {
      if (isBrandMode) {
        setBrandVisibleCount((prev) =>
          prev < currentTotalListLength
            ? Math.min(currentTotalListLength, prev + LOAD_MORE_STEP)
            : prev
        );
      } else {
        setMainVisibleCount((prev) =>
          prev < currentTotalListLength
            ? Math.min(currentTotalListLength, prev + LOAD_MORE_STEP)
            : prev
        );
      }
    };

    const handleScroll = () => {
      if (scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 260) {
        loadNextPage();
      }

      if (showIndexRail && sectionNodeMapRef.current.size > 0) {
        const scrollerTop = scroller.getBoundingClientRect().top;
        let currentKey: string | null = null;
        for (const key of FOOD_INDEX_KEYS) {
          const node = sectionNodeMapRef.current.get(key);
          if (!node) continue;
          const relTop = node.getBoundingClientRect().top - scrollerTop;
          if (relTop <= 28) {
            currentKey = key;
          } else {
            break;
          }
        }
        if (currentKey) {
          setActiveIndexKey(currentKey);
        }
      }
    };
    scroller.addEventListener('scroll', handleScroll, { passive: true });

    let observer: IntersectionObserver | null = null;
    const sentinel = loadMoreSentinelRef.current;
    if (sentinel && typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            loadNextPage();
          }
        },
        { root: scroller, rootMargin: '260px 0px' }
      );
      observer.observe(sentinel);
    }

    return () => {
      scroller.removeEventListener('scroll', handleScroll);
      observer?.disconnect();
    };
  }, [
    isOpen,
    currentTotalListLength,
    showIndexRail,
    activeSection,
    deferredQuery,
    activeBrandView?.brand,
    activeBrandView?.searchQuery,
    deferredBrandQuery,
  ]);

  const exitBrandView = () => {
    pendingRestoreMainScrollRef.current = true;
    setImeTarget(null);
    setActiveBrandView(null);
    setBrandQuery('');
    setExpandedId(null);
    setEditingCustomId(null);
  };

  // 方案 1：系统返回栈逐级接管（键盘 -> 门店/品牌页 -> 展开卡片 -> 统一动画关闭弹窗） + 内容区右滑跟手返回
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
  useSwipeRightBack(swipeContainerRef, isOpen && Boolean(activeBrandView), exitBrandView);

  if (!isOpen) return null;

  const enterBrandView = (
    brand: string,
    brandKind: BrandEntityKind,
    matchedItems?: FoodItem[],
    searchQuery?: string
  ) => {
    savedMainScrollTopRef.current = listScrollRef.current?.scrollTop ?? 0;
    savedMainIndexKeyRef.current = activeIndexKey;
    pendingRestoreMainScrollRef.current = false;
    setImeTarget(null);
    setBrandQuery('');
    setExpandedId(null);
    setEditingCustomId(null);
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

  const renderSectionDivider = (sectionKey: string, isFirst = false) => (
    <div
      ref={bindSectionRef(sectionKey)}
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

  const renderFoodCard = (item: FoodItem, groupedBrand?: string) => {
    const gi = GI_BADGE_META[resolveFoodGi(item)];
    const subCat = getFoodSubCategory(item);
    const brand = resolveFoodBrand(item);
    const displayName = groupedBrand ? stripBrandPrefixFromName(item.name, groupedBrand) : item.name;
    const isExpanded = expandedId === item.id;
    const isCustom = customIdSet.has(item.id);
    const isEditingCustom = isCustom && editingCustomId === item.id;
    const isFavorite = favoriteFoodIdSet.has(item.id);
    const singleServing = formatFoodSingleServing(item);

    const itemCardKey = `item:${item.id}`;
    return (
      <div
        key={item.id}
        ref={bindCardRef(itemCardKey)}
        className="t-sheet-item overflow-hidden"
      >
        <div className="w-full flex items-center gap-1 pr-2">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              const nextExpanded = isExpanded ? null : item.id;
              if (nextExpanded) {
                captureExpandScrollTarget(itemCardKey);
              } else if (editingCustomId === item.id) {
                setEditingCustomId(null);
              }
              setExpandedId(nextExpanded);
            }}
            className="min-w-0 flex-1 pl-3 pr-1 py-2.5 flex items-center justify-between text-left gap-2"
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
                  className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full shrink-0"
                  style={{ backgroundColor: gi.bg, color: gi.color }}
                >
                  {gi.label}
                </span>
                <span
                  className="text-[10px] font-medium px-1.5 py-0.5 rounded-full t-card shrink-0"
                  style={{ color: 'var(--t-text-secondary)' }}
                >
                  {subCat}
                </span>
                {!groupedBrand && brand && !item.name.includes(brand) && (
                  <span
                    className="text-[10px] font-medium px-1.5 py-0.5 rounded-full t-card shrink-0"
                    style={{ color: 'var(--t-text-secondary)' }}
                  >
                    {brand}
                  </span>
                )}
                {item.flavors && item.flavors.length > 0 && (
                  <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full t-pill-soft shrink-0">
                    {item.flavors.length}种口味
                  </span>
                )}
              </div>
              <div
                className="text-[11px] font-medium tabular-nums mt-1 leading-normal"
                style={{ color: 'var(--t-text-secondary)' }}
              >
                蛋白 {item.per100g.protein}g · 碳水 {item.per100g.carbs}g · 脂肪 {item.per100g.fat}g
                {item.per100g.sodiumMg ? ` · 钠 ${item.per100g.sodiumMg}mg` : ''}
              </div>
            </div>
            <div className="flex items-center gap-1.5 shrink-0 tabular-nums">
              <div className="text-right leading-tight">
                <div className="text-[13px] font-bold" style={{ color: 'var(--t-text-primary)' }}>
                  {item.per100g.kcal} <span className="text-[10px] font-semibold">kcal</span>
                </div>
                <div className="text-[10px]" style={{ color: 'var(--t-text-secondary)' }}>
                  每 100{singleServing.unit}
                </div>
              </div>
              <ChevronDown
                className={`w-4 h-4 transition ${isExpanded ? 'rotate-180' : ''}`}
                style={{ color: 'var(--t-text-secondary)' }}
              />
            </div>
          </button>
          <button
            type="button"
            aria-label={isFavorite ? '取消收藏' : '收藏'}
            onClick={(e) => {
              e.stopPropagation();
              onToggleFavoriteFood(item.id);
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
                    className="text-[10px] px-1.5 py-0.5 rounded-full t-card shrink-0"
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
                  return (
                    <div
                      key={flv.id}
                      className="flex items-center justify-between px-2.5 py-2 rounded-xl t-card tabular-nums text-[11px] gap-2"
                    >
                      <div className="flex items-center gap-1.5 min-w-0">
                        <span
                          className="font-semibold truncate"
                          style={{ color: 'var(--t-text-primary)' }}
                        >
                          {flv.name}
                        </span>
                        <span
                          className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full shrink-0"
                          style={{ backgroundColor: fgi.bg, color: fgi.color }}
                        >
                          {fgi.label}
                        </span>
                      </div>
                      <span
                        className="shrink-0 font-medium"
                        style={{ color: 'var(--t-text-secondary)' }}
                      >
                        {flv.per100g.kcal}kcal · 碳水{flv.per100g.carbs} · 脂肪{flv.per100g.fat}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            {isCustom && (
              <div className="grid grid-cols-2 gap-1.5 pt-0.5">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setEditingCustomId(item.id);
                  }}
                  className="py-2 rounded-xl t-card text-xs font-semibold flex items-center justify-center gap-1"
                >
                  <PenLine className="w-3.5 h-3.5" /> 编辑信息
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onDeleteCustomFood(item.id);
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
            activeTextTarget={
              imeTarget?.kind === 'custom_name' && imeTarget.itemId === item.id
                ? 'name'
                : imeTarget?.kind === 'custom_brand' && imeTarget.itemId === item.id
                  ? 'brand'
                  : null
            }
            onStartEditName={() => setImeTarget({ kind: 'custom_name', itemId: item.id })}
            onStartEditBrand={() => setImeTarget({ kind: 'custom_brand', itemId: item.id })}
            onUpdate={handleUpdateCustomItem}
            onDone={() => {
              setEditingCustomId(null);
              if (imeTarget?.kind === 'custom_name' || imeTarget?.kind === 'custom_brand') {
                setImeTarget(null);
              }
            }}
          />
        )}
      </div>
    );
  };

  const renderAiCandidateCard = (item: FoodItem) => {
    const gi = GI_BADGE_META[resolveFoodGi(item)];
    const subCat = getFoodSubCategory(item);
    const section = getFoodLibrarySection(item);
    const brand = resolveFoodBrand(item);
    const entityKind = resolveFoodEntityKind(item);
    const isNewEntity = Boolean(brand && !existingBrandMap.has(brand));
    const isEditing = editingAiId === item.id;
    const isSaved = Boolean(savedIds[item.id]);
    const singleServing = formatFoodSingleServing(item);

    return (
      <div
        key={item.id}
        className="t-card rounded-2xl overflow-hidden"
        style={{ border: '1px solid color-mix(in srgb, var(--t-accent) 28%, var(--t-border))' }}
      >
        <div className="px-3 py-2.5 space-y-1.5">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span
                  className="text-[13px] font-bold leading-snug"
                  style={{ color: 'var(--t-text-primary)' }}
                >
                  {item.name}
                </span>
                <span
                  className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full shrink-0"
                  style={{ backgroundColor: gi.bg, color: gi.color }}
                >
                  {gi.label}
                </span>
                <span
                  className="text-[10px] font-medium px-1.5 py-0.5 rounded-full t-card-muted shrink-0"
                  style={{ color: 'var(--t-text-secondary)' }}
                >
                  {subCat}
                </span>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap text-[10px]">
                {brand && entityKind ? (
                  <span className="inline-flex items-center gap-1 font-semibold">
                    <BrandEntityBadgeIcon kind={entityKind} className="w-[16px] h-[16px] rounded-[5px]" />
                    <span style={{ color: 'var(--t-text-primary)' }}>
                      {entityKind === 'store' ? '门店' : '品牌'}·{brand}
                    </span>
                    {isNewEntity && (
                      <span className="px-1.5 py-0.2 rounded-full t-pill-soft font-bold">新增</span>
                    )}
                  </span>
                ) : (
                  <span
                    className="px-1.5 py-0.5 rounded-full t-card-muted font-medium"
                    style={{ color: 'var(--t-text-secondary)' }}
                  >
                    {section}
                  </span>
                )}
                {item.dataSource && (
                  <span
                    className="px-1.5 py-0.5 rounded-full t-card-muted font-medium"
                    style={{ color: 'var(--t-text-secondary)' }}
                  >
                    {item.dataSource}
                  </span>
                )}
                {item.energyWarning && (
                  <span
                    className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full font-semibold"
                    style={{ backgroundColor: 'var(--t-fat-soft)', color: 'var(--t-fat)' }}
                  >
                    <AlertTriangle className="w-2.5 h-2.5" /> 热值待复核
                  </span>
                )}
              </div>
            </div>

            <div className="text-right leading-tight shrink-0 tabular-nums">
              <div className="text-[13px] font-bold" style={{ color: 'var(--t-text-primary)' }}>
                {item.per100g.kcal} <span className="text-[10px] font-semibold">kcal</span>
              </div>
              <div className="text-[10px]" style={{ color: 'var(--t-text-secondary)' }}>
                每 100{singleServing.unit}
              </div>
            </div>
          </div>

          <div
            className="text-[11px] font-medium tabular-nums leading-normal"
            style={{ color: 'var(--t-text-secondary)' }}
          >
            蛋白 {item.per100g.protein}g · 碳水 {item.per100g.carbs}g · 脂肪 {item.per100g.fat}g
            {item.per100g.sodiumMg ? ` · 钠 ${item.per100g.sodiumMg}mg` : ''}
          </div>
          <div className="text-[11px] font-medium tabular-nums" style={{ color: 'var(--t-text-secondary)' }}>
            {singleServing.primaryText}
            {singleServing.healthyRefText ? ` · ${singleServing.healthyRefText}` : ''}
          </div>
        </div>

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
          imeTarget !== null ? 'h-[90dvh] sm:h-[88dvh]' : 'h-[70dvh] sm:h-[74dvh]'
        } transition-[height] duration-200 rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden t-modal-glass`}
      >
        {/* 顶区：主视图（3 项一级分组 + 搜索框）或 方案 A 二级门店/品牌专属顶栏 */}
        <div
          data-sheet-drag-zone="true"
          className="t-sheet-header pb-2 space-y-2"
        >
          {activeBrandView ? (
            <>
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

              {/* 店内/品牌内快速筛选（仅多于 6 款商品时展示） */}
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
            </>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-extrabold shrink-0">食品库</span>
                <span
                  className="text-[11px] font-semibold tabular-nums shrink-0"
                  style={{ color: 'var(--t-text-secondary)' }}
                >
                  {headerCountText}
                </span>
              </div>

              {/* 单行 3 项一级分组（精致展馆风：门店精选 / 品牌好物 / 常规食饮） */}
              <SegmentedControl<FoodLibrarySection>
                options={FOOD_LIBRARY_SECTIONS.map((s) => ({ value: s, label: s }))}
                value={activeSection}
                onChange={(nextSec) => {
                  setActiveSection(nextSec);
                  if (query.trim()) {
                    updateQuery('');
                  }
                }}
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
                      <span>搜全库门店、品牌或食饮</span>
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
            </>
          )}
        </div>

        {/* 主体滚动区（支持右滑跟手返回 + 右侧 ★/A~# 跳选条） */}
        <div ref={swipeContainerRef} className="relative flex-1 min-h-0 flex flex-col overflow-hidden">
          <ElasticScrollView
            as="div"
            scrollerRef={listScrollRef}
            resetKey={
              activeBrandView
                ? `brand-${activeBrandView.brand}-${activeBrandView.searchQuery ?? 'all'}-${deferredBrandQuery.trim()}`
                : `${activeSection}-${deferredQuery.trim()}`
            }
            className="flex-1 min-h-0"
            innerClassName={showIndexRail ? 'pt-1.5 pb-4 pl-4 pr-8 space-y-1.5' : 'px-4 pt-1.5 pb-4 space-y-1.5'}
            onClick={() => {
              if (imeTarget?.kind === 'search' || imeTarget?.kind === 'brand_search') {
                setImeTarget(null);
              }
            }}
          >
            {activeBrandView ? (
              <div key={`sub-${activeBrandView.brand}`} className="vl-subpage-enter space-y-2">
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
                      {brandQuery.trim() ? `未在「${activeBrandView.brand}」找到“${brandQuery.trim()}”` : '暂无商品'}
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
              </div>
            ) : (
              <>
                {/* AI 候选结果预览区（待确认后加入食品库） */}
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

                {mainDisplayEntries.length === 0 ? (
                  aiResults.length === 0 && (
                    <div className="py-10 text-center">
                      {isGlobalSearching && shardSearchState.loading ? (
                        <div
                          className="inline-flex items-center gap-1.5 text-xs"
                          style={{ color: 'var(--t-text-secondary)' }}
                        >
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>检索中...</span>
                        </div>
                      ) : isGlobalSearching && shardSearchState.offlineFallback ? (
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
                      {mainIndexedModel
                        ? visibleMainRows.map((row, rowIdx) => {
                            const entry = row.item;
                            if (entry.kind === 'single') {
                              return (
                                <React.Fragment key={entry.item.id}>
                                  {row.isSectionStart && renderSectionDivider(row.sectionKey, rowIdx === 0)}
                                  {renderFoodCard(entry.item)}
                                </React.Fragment>
                              );
                            }
                            const kcalText =
                              entry.minKcal === entry.maxKcal
                                ? `${entry.minKcal} kcal`
                                : `${entry.minKcal}–${entry.maxKcal} kcal`;
                            const isBrandFav = favoriteBrandSet.has(entry.brand);
                            return (
                              <React.Fragment key={`brand-${entry.brandKind}-${entry.brand}`}>
                                {row.isSectionStart && renderSectionDivider(row.sectionKey, rowIdx === 0)}
                                <div className="w-full t-sheet-item flex items-center gap-1 pr-2">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      enterBrandView(entry.brand, entry.brandKind);
                                    }}
                                    className="min-w-0 flex-1 pl-3.5 pr-1 py-2.5 flex items-center justify-between text-left gap-2 active:scale-[0.99] transition"
                                  >
                                    <div className="min-w-0 flex-1 flex items-center gap-1.5">
                                      <BrandEntityBadgeIcon kind={entry.brandKind} />
                                      <span
                                        className="text-[13px] font-bold leading-snug truncate"
                                        style={{ color: 'var(--t-text-primary)' }}
                                      >
                                        {entry.brand}
                                      </span>
                                      <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full t-pill-soft shrink-0 tabular-nums">
                                        {entry.count} 款
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-1.5 shrink-0 tabular-nums">
                                      <div className="text-right leading-tight">
                                        <div
                                          className="text-[12px] font-bold"
                                          style={{ color: 'var(--t-text-primary)' }}
                                        >
                                          {kcalText}
                                        </div>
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
                                  <button
                                    type="button"
                                    aria-label={isBrandFav ? '取消收藏' : '收藏'}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onToggleFavoriteBrand(entry.brand);
                                    }}
                                    className="p-1.5 rounded-full shrink-0 active:scale-90 transition"
                                  >
                                    <Star
                                      className="w-3.5 h-3.5"
                                      fill={isBrandFav ? 'currentColor' : 'none'}
                                      style={{
                                        color: isBrandFav
                                          ? 'var(--t-fat)'
                                          : 'var(--t-text-secondary)',
                                        opacity: isBrandFav ? 1 : 0.42,
                                      }}
                                    />
                                  </button>
                                </div>
                              </React.Fragment>
                            );
                          })
                        : visibleMainSearchEntries.map((entry) => {
                            if (entry.kind === 'single') {
                              return renderFoodCard(entry.item);
                            }
                            const kcalText =
                              entry.minKcal === entry.maxKcal
                                ? `${entry.minKcal} kcal`
                                : `${entry.minKcal}–${entry.maxKcal} kcal`;
                            const isBrandFav = favoriteBrandSet.has(entry.brand);
                            return (
                              <div
                                key={`brand-${entry.brandKind}-${entry.brand}`}
                                className="w-full t-card-muted flex items-center gap-1 pr-2"
                              >
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    enterBrandView(
                                      entry.brand,
                                      entry.brandKind,
                                      entry.items,
                                      deferredQuery.trim()
                                    );
                                  }}
                                  className="min-w-0 flex-1 pl-3.5 pr-1 py-2.5 flex items-center justify-between text-left gap-2 active:scale-[0.99] transition"
                                >
                                  <div className="min-w-0 flex-1 flex items-center gap-1.5">
                                    <BrandEntityBadgeIcon kind={entry.brandKind} />
                                    <span
                                      className="text-[13px] font-bold leading-snug truncate"
                                      style={{ color: 'var(--t-text-primary)' }}
                                    >
                                      {entry.brand}
                                    </span>
                                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full t-pill-soft shrink-0 tabular-nums">
                                      {entry.count} 款
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-1.5 shrink-0 tabular-nums">
                                    <div className="text-right leading-tight">
                                      <div
                                        className="text-[12px] font-bold"
                                        style={{ color: 'var(--t-text-primary)' }}
                                      >
                                        {kcalText}
                                      </div>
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
                                <button
                                  type="button"
                                  aria-label={isBrandFav ? '取消收藏' : '收藏'}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onToggleFavoriteBrand(entry.brand);
                                  }}
                                  className="p-1.5 rounded-full shrink-0 active:scale-90 transition"
                                >
                                  <Star
                                    className="w-3.5 h-3.5"
                                    fill={isBrandFav ? 'currentColor' : 'none'}
                                    style={{
                                      color: isBrandFav
                                        ? 'var(--t-fat)'
                                        : 'var(--t-text-secondary)',
                                      opacity: isBrandFav ? 1 : 0.42,
                                    }}
                                  />
                                </button>
                              </div>
                            );
                          })}
                    </div>

                    {hasMoreEntries && <div ref={loadMoreSentinelRef} className="h-4" />}
                  </>
                )}
              </>
            )}
          </ElasticScrollView>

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
                  backgroundColor: 'color-mix(in srgb, var(--t-card-muted) 72%, transparent)',
                  backdropFilter: 'blur(8px)',
                  WebkitBackdropFilter: 'blur(8px)',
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

        <AppImeKeyboard
          isOpen={imeTarget !== null}
          value={imeValue}
          onChange={handleImeChange}
          onClose={() => setImeTarget(null)}
          onSubmit={
            imeTarget?.kind === 'search'
              ? () => {
                  setImeTarget(null);
                  if (query.trim() && mainDisplayEntries.length === 0) {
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
};
