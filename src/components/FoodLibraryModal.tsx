import React, { useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  Check,
  ChevronDown,
  Loader2,
  PenLine,
  Plus,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  FoodItem,
  FoodLibraryCategory,
  VisionApiSettings,
} from '../types/health';
import {
  BUILTIN_FOOD_DB,
  FOOD_LIBRARY_CATEGORIES,
  GI_BADGE_META,
  fuzzySearchFoods,
  getFoodLibraryCategory,
  groupFoodsByBrand,
  resolveFoodBrand,
  resolveFoodGi,
  sortFoodsByPinyinInitial,
  stripBrandPrefixFromName,
} from '../data/foodDatabase';
import {
  getActiveVisionModel,
  searchFoodNutritionWithAI,
} from '../services/visionService';
import { AppImeKeyboard } from './AppImeKeyboard';
import { AiConfigPromptModal } from './AiConfigPromptModal';
import { AiFoodEditPanel } from './AiFoodEditPanel';
import { BrandEntityBadgeIcon } from './FoodBrandIcons';
import { ElasticScrollView } from './ElasticScrollView';
import { smartScrollExpandedIntoView } from '../utils/smartExpandScroll';

interface FoodLibraryModalProps {
  isOpen: boolean;
  customFoods: FoodItem[];
  visionSettings: VisionApiSettings;
  onClose: () => void;
  onSaveCustomFood: (item: FoodItem) => void;
  onDeleteCustomFood: (id: string) => void;
  onOpenSettings: () => void;
}

type LibraryFilter = '全部' | FoodLibraryCategory;
type SourceFilter = 'all' | 'store' | 'brand' | 'generic';
type ImeTarget = { kind: 'search' } | { kind: 'ai_name'; itemId: string } | null;

const INITIAL_VISIBLE_COUNT = 30;
const LOAD_MORE_STEP = 30;

export const FoodLibraryModal: React.FC<FoodLibraryModalProps> = ({
  isOpen,
  customFoods,
  visionSettings,
  onClose,
  onSaveCustomFood,
  onDeleteCustomFood,
  onOpenSettings,
}) => {
  const [activeCategory, setActiveCategory] = useState<LibraryFilter>('全部');
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all');
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [visibleCount, setVisibleCount] = useState(INITIAL_VISIBLE_COUNT);
  const [showBackToTop, setShowBackToTop] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [expandedBrand, setExpandedBrand] = useState<string | null>(null);
  const [brandUserToggled, setBrandUserToggled] = useState(false);
  const [aiResults, setAiResults] = useState<FoodItem[]>([]);
  const [editingAiId, setEditingAiId] = useState<string | null>(null);
  const [isQueryingAi, setIsQueryingAi] = useState(false);
  const [aiQueryError, setAiQueryError] = useState<string | null>(null);
  const [showAiConfigPrompt, setShowAiConfigPrompt] = useState(false);
  const [savedIds, setSavedIds] = useState<Record<string, boolean>>({});
  const [createdTip, setCreatedTip] = useState<string | null>(null);
  const [imeTarget, setImeTarget] = useState<ImeTarget>(null);
  const listScrollRef = useRef<HTMLDivElement | null>(null);
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);
  const cardNodeMapRef = useRef<Map<string, HTMLDivElement>>(new Map());
  const pendingScrollTargetRef = useRef<{ key: string; prevOffsetTop: number | null } | null>(null);

  const bindCardRef = (key: string) => (node: HTMLDivElement | null) => {
    if (node) {
      cardNodeMapRef.current.set(key, node);
    } else {
      cardNodeMapRef.current.delete(key);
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
  }, [expandedBrand, expandedId, brandUserToggled]);

  const hasAiApi = Boolean(getActiveVisionModel(visionSettings)?.apiKey.trim());

  useEffect(() => {
    if (!isOpen) {
      setImeTarget(null);
      setShowAiConfigPrompt(false);
    }
  }, [isOpen]);

  const customIdSet = useMemo(() => new Set(customFoods.map((f) => f.id)), [customFoods]);
  const allFoods = useMemo(
    () => sortFoodsByPinyinInitial([...customFoods, ...BUILTIN_FOOD_DB]),
    [customFoods]
  );

  const basePool = useMemo(() => {
    if (activeCategory === '全部') return allFoods;
    return allFoods.filter((f) => getFoodLibraryCategory(f) === activeCategory);
  }, [allFoods, activeCategory]);

  const matchedList = useMemo(() => {
    const q = deferredQuery.trim();
    if (!q) return basePool;
    const local = fuzzySearchFoods(q, basePool);
    const seen = new Set(local.map((x) => x.name.toLowerCase()));
    const aiExtra = aiResults.filter((x) => {
      const key = x.name.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    return [...local, ...aiExtra];
  }, [basePool, deferredQuery, aiResults]);

  const allGroupedEntries = useMemo(() => {
    return groupFoodsByBrand(matchedList, {
      minGroupSize: 1,
      preserveOrder: Boolean(deferredQuery.trim()),
    });
  }, [matchedList, deferredQuery]);

  const sourceCounts = useMemo(() => {
    let store = 0;
    let brand = 0;
    let generic = 0;
    for (const entry of allGroupedEntries) {
      if (entry.kind === 'single') {
        generic++;
      } else if (entry.brandKind === 'store') {
        store++;
      } else {
        brand++;
      }
    }
    return { all: allGroupedEntries.length, store, brand, generic };
  }, [allGroupedEntries]);

  const displayEntries = useMemo(() => {
    if (sourceFilter === 'all') return allGroupedEntries;
    if (sourceFilter === 'store') {
      return allGroupedEntries.filter((e) => e.kind === 'brand_group' && e.brandKind === 'store');
    }
    if (sourceFilter === 'brand') {
      return allGroupedEntries.filter((e) => e.kind === 'brand_group' && e.brandKind === 'brand');
    }
    return allGroupedEntries.filter((e) => e.kind === 'single');
  }, [allGroupedEntries, sourceFilter]);

  const filteredFoodCount = useMemo(() => {
    let total = 0;
    for (const entry of displayEntries) {
      total += entry.kind === 'brand_group' ? entry.items.length : 1;
    }
    return total;
  }, [displayEntries]);

  const singleMatchingBrand = useMemo(() => {
    if (!deferredQuery.trim()) return null;
    const groups = displayEntries.filter((e) => e.kind === 'brand_group');
    return groups.length === 1 && groups[0].kind === 'brand_group' ? groups[0].brand : null;
  }, [displayEntries, deferredQuery]);

  useEffect(() => {
    setVisibleCount(INITIAL_VISIBLE_COUNT);
    setShowBackToTop(false);
    setExpandedId(null);
    setExpandedBrand(null);
    setBrandUserToggled(false);
  }, [activeCategory, sourceFilter, deferredQuery]);

  const visibleEntries = useMemo(
    () => displayEntries.slice(0, visibleCount),
    [displayEntries, visibleCount]
  );
  const hasMoreEntries = visibleCount < displayEntries.length;

  // 无缝触底加载（IntersectionObserver + 滚动位置监听回顶按钮）
  useEffect(() => {
    if (!isOpen) return;
    const scroller = listScrollRef.current;
    if (!scroller) return;

    const handleScroll = () => {
      setShowBackToTop(scroller.scrollTop > 360);
      if (scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 260) {
        setVisibleCount((prev) =>
          prev < displayEntries.length ? Math.min(displayEntries.length, prev + LOAD_MORE_STEP) : prev
        );
      }
    };
    scroller.addEventListener('scroll', handleScroll, { passive: true });

    let observer: IntersectionObserver | null = null;
    const sentinel = loadMoreSentinelRef.current;
    if (sentinel && typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            setVisibleCount((prev) =>
              prev < displayEntries.length
                ? Math.min(displayEntries.length, prev + LOAD_MORE_STEP)
                : prev
            );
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
  }, [isOpen, displayEntries.length, activeCategory, sourceFilter, deferredQuery]);

  if (!isOpen) return null;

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
      const scope =
        activeCategory === '零食冰品' || activeCategory === '乳品饮品'
          ? 'snack'
          : 'all';
      const res = await searchFoodNutritionWithAI(q, scope, visionSettings);
      if (res.length === 0) {
        setAiQueryError('未查到该食品数据');
      } else {
        const nextSaved: Record<string, boolean> = {};
        for (const item of res) {
          const exists = customFoods.some(
            (cf) => cf.name.trim().toLowerCase() === item.name.trim().toLowerCase()
          );
          if (!exists) {
            const libCat = getFoodLibraryCategory(item);
            const originLabel =
              item.origin === '全球库' || item.origin === 'USDA库' ? item.origin : 'AI导入';
            onSaveCustomFood({
              ...item,
              id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              origin: originLabel,
              libraryCategory: libCat,
              giLevel: resolveFoodGi(item),
            });
          }
          nextSaved[item.id] = true;
        }
        setSavedIds((prev) => ({ ...prev, ...nextSaved }));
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
    const libCat = getFoodLibraryCategory(item);
    onSaveCustomFood({
      ...item,
      id: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      origin: 'AI导入',
      libraryCategory: libCat,
      giLevel: resolveFoodGi(item),
    });
    setSavedIds((prev) => ({ ...prev, [item.id]: true }));
    setEditingAiId(null);
    setCreatedTip(`已导入至「${libCat}」：${item.name}`);
    window.setTimeout(() => setCreatedTip(null), 2400);
  };

  const toggleBrandExpand = (brand: string) => {
    const currentlyOpen = brandUserToggled
      ? expandedBrand === brand
      : brand === singleMatchingBrand;
    if (!currentlyOpen) {
      captureExpandScrollTarget(`brand:${brand}`);
    }
    setBrandUserToggled(true);
    setExpandedBrand(currentlyOpen ? null : brand);
    setExpandedId(null);
  };

  const imeValue = (() => {
    if (!imeTarget) return '';
    if (imeTarget.kind === 'search') return query;
    return aiResults.find((it) => it.id === imeTarget.itemId)?.name ?? '';
  })();

  const handleImeChange = (next: string) => {
    if (!imeTarget) return;
    if (imeTarget.kind === 'search') {
      updateQuery(next);
      return;
    }
    const target = aiResults.find((it) => it.id === imeTarget.itemId);
    if (target) handleUpdateAiItem({ ...target, name: next });
  };

  const filterList: LibraryFilter[] = ['全部', ...FOOD_LIBRARY_CATEGORIES];

  const renderFoodCard = (item: FoodItem, groupedBrand?: string) => {
    const gi = GI_BADGE_META[resolveFoodGi(item)];
    const libCat = getFoodLibraryCategory(item);
    const brand = resolveFoodBrand(item);
    const displayName = groupedBrand ? stripBrandPrefixFromName(item.name, groupedBrand) : item.name;
    const isExpanded = expandedId === item.id;
    const isCustom = customIdSet.has(item.id);
    const isAiItem = item.origin === 'AI查询';
    const isEditingAi = editingAiId === item.id;

    const itemCardKey = `item:${item.id}`;
    return (
      <div
        key={item.id}
        ref={bindCardRef(itemCardKey)}
        className={groupedBrand ? 't-card rounded-xl overflow-hidden' : 't-card-muted overflow-hidden'}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            const nextExpanded = isExpanded ? null : item.id;
            if (nextExpanded) {
              captureExpandScrollTarget(itemCardKey);
            }
            setExpandedId(nextExpanded);
            if (!groupedBrand && nextExpanded) {
              setBrandUserToggled(true);
              setExpandedBrand(null);
            }
          }}
          className="w-full px-3 py-2.5 flex items-center justify-between text-left gap-2"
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
              {(activeCategory === '全部' || isAiItem) && (
                <span
                  className={`text-[10px] font-medium px-1.5 py-0.5 rounded-full shrink-0 ${
                    isAiItem ? 't-pill-soft font-semibold' : groupedBrand ? 't-card-muted' : 't-card'
                  }`}
                  style={isAiItem ? undefined : { color: 'var(--t-text-secondary)' }}
                >
                  {isAiItem ? `AI分类·${libCat}` : libCat}
                </span>
              )}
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
                每 100g
              </div>
            </div>
            <ChevronDown
              className={`w-4 h-4 transition ${isExpanded ? 'rotate-180' : ''}`}
              style={{ color: 'var(--t-text-secondary)' }}
            />
          </div>
        </button>

        {isAiItem && (
          <div
            className="px-3 py-2 flex items-center justify-between gap-2 text-[11px]"
            style={{ borderTop: '1px solid var(--t-border)' }}
          >
            <span className="opacity-65 truncate">AI 查询</span>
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
                className={`px-2.5 py-1 rounded-xl text-[11px] font-semibold inline-flex items-center gap-1 ${
                  isEditingAi ? 't-pill-soft' : 't-card-muted'
                }`}
              >
                <PenLine className="w-3 h-3" />
                {isEditingAi ? '收起调整' : '调整数据'}
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleImportAiItem(item);
                }}
                disabled={savedIds[item.id]}
                className={`px-2.5 py-1 rounded-xl text-[11px] font-semibold inline-flex items-center gap-1 ${
                  savedIds[item.id] ? 't-pill-soft' : 't-btn-accent'
                }`}
              >
                {savedIds[item.id] ? (
                  <>
                    <Check className="w-3 h-3" /> 已导入
                  </>
                ) : (
                  <>
                    <Plus className="w-3 h-3" /> 导入至「{libCat}」
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        {isAiItem && isEditingAi && (
          <AiFoodEditPanel
            item={item}
            isEditingName={imeTarget?.kind === 'ai_name' && imeTarget.itemId === item.id}
            onStartEditName={() => setImeTarget({ kind: 'ai_name', itemId: item.id })}
            onUpdate={handleUpdateAiItem}
            onDone={() => {
              setEditingAiId(null);
              if (imeTarget?.kind === 'ai_name') setImeTarget(null);
            }}
          />
        )}

        {isExpanded && !isEditingAi && (
          <div
            className="px-3 pb-3 pt-2.5 space-y-2 text-xs"
            style={{ borderTop: '1px solid var(--t-border)' }}
          >
            <div
              className="flex items-center justify-between tabular-nums gap-2"
              style={{ color: 'var(--t-text-secondary)' }}
            >
              <span className="truncate">
                分类：{libCat}
                {brand ? ` · ${brand}` : ''}
              </span>
              <span className="shrink-0">
                常见一份：{item.defaultServingG}g
              </span>
            </div>

            {item.flavors && item.flavors.length > 0 && (
              <div className="space-y-1.5">
                {item.flavors.map((flv) => {
                  const fgi = GI_BADGE_META[resolveFoodGi(item, flv)];
                  return (
                    <div
                      key={flv.id}
                      className="flex items-center justify-between px-2.5 py-2 rounded-xl t-card-muted tabular-nums text-[11px] gap-2"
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
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteCustomFood(item.id);
                }}
                className="w-full py-2 rounded-xl t-card-muted text-xs font-semibold flex items-center justify-center gap-1"
                style={{ color: 'var(--t-danger)' }}
              >
                <Trash2 className="w-3.5 h-3.5" /> 从食品库删除
              </button>
            )}
          </div>
        )}
      </div>
    );
  };

  return (
    <div
      className="fixed inset-0 z-50 t-modal-backdrop flex items-end sm:items-center justify-center"
      onClick={() => setImeTarget(null)}
    >
      <div
        className="w-full max-w-lg h-[90dvh] rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden t-modal-glass"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 顶区：标题 + 5 大综合分类 + 来源轻筛选 + 搜索框 */}
        <div
          className="px-4 pt-3.5 pb-3 space-y-2.5 shrink-0"
          style={{ borderBottom: '1px solid var(--t-border)' }}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="text-sm font-extrabold shrink-0">食品库</span>
              <span
                className="text-[11px] font-semibold tabular-nums shrink-0"
                style={{ color: 'var(--t-text-secondary)' }}
              >
                {filteredFoodCount} 项
              </span>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="关闭"
              className="p-1.5 rounded-full t-card-muted active:scale-95 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {/* 5 大综合分类 + 全部 */}
          <div className="flex flex-wrap gap-1.5">
            {filterList.map((cat) => {
              const active = activeCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    setActiveCategory(cat);
                    setAiResults([]);
                    setEditingAiId(null);
                    setAiQueryError(null);
                  }}
                  className={`px-2.5 py-1 rounded-xl text-xs font-semibold transition ${
                    active ? 't-btn-accent' : 't-card-muted'
                  }`}
                  style={active ? undefined : { color: 'var(--t-text-primary)' }}
                >
                  {cat}
                </button>
              );
            })}
          </div>

          {/* 来源轻筛选（全部 / 实体门店 / 食品品牌 / 基础食材） */}
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
            {(
              [
                ['all', '全部来源', sourceCounts.all],
                ['store', '实体门店', sourceCounts.store],
                ['brand', '食品品牌', sourceCounts.brand],
                ['generic', '基础食材', sourceCounts.generic],
              ] as Array<[SourceFilter, string, number]>
            ).map(([key, label, count]) => {
              const active = sourceFilter === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSourceFilter(key)}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap shrink-0 tabular-nums transition active:scale-95 ${
                    active ? 't-pill-soft' : 't-card-muted opacity-75 hover:opacity-100'
                  }`}
                  style={
                    active
                      ? {
                          border: '1px solid color-mix(in srgb, var(--t-accent) 32%, transparent)',
                        }
                      : undefined
                  }
                >
                  {label}
                  {key !== 'all' ? ` ${count}` : ''}
                </button>
              );
            })}
          </div>

          {/* 搜索框 + AI 检索按钮 */}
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
                  <span>
                    {activeCategory === '全部' ? '搜食品库或品牌' : `搜${activeCategory}`}
                  </span>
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
            <div className="t-pill-soft rounded-xl px-3 py-1.5 text-xs font-semibold flex items-center gap-1">
              <Check className="w-3.5 h-3.5" /> {createdTip}
            </div>
          )}
        </div>

        {/* 主体列表区（无缝触底加载 + 紧凑单行门店/品牌卡片 + 单展开置顶手风琴） */}
        <div className="relative flex-1 min-h-0 flex flex-col">
          <ElasticScrollView
            as="div"
            scrollerRef={listScrollRef}
            resetKey={`${activeCategory}-${sourceFilter}-${deferredQuery.trim()}`}
            className="flex-1 min-h-0"
            innerClassName="p-4 space-y-2.5"
            onClick={() => {
              if (imeTarget?.kind === 'search') setImeTarget(null);
            }}
          >
            {displayEntries.length === 0 ? (
              <div className="py-8 text-center">
                <div className="text-xs" style={{ color: 'var(--t-text-secondary)' }}>
                  {query.trim() ? `未找到“${query.trim()}”` : '当前筛选下暂无条目'}
                </div>
              </div>
            ) : (
              <>
                <div className="space-y-2">
                  {visibleEntries.map((entry) => {
                    if (entry.kind === 'single') {
                      return renderFoodCard(entry.item);
                    }
                    const isOpenBrand = brandUserToggled
                      ? expandedBrand === entry.brand
                      : entry.brand === singleMatchingBrand;
                    const kcalText =
                      entry.minKcal === entry.maxKcal
                        ? `${entry.minKcal} kcal`
                        : `${entry.minKcal}–${entry.maxKcal} kcal`;
                    return (
                      <div
                        key={`brand-${entry.brand}`}
                        ref={bindCardRef(`brand:${entry.brand}`)}
                        className="t-card-muted overflow-hidden"
                      >
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleBrandExpand(entry.brand);
                          }}
                          className="w-full px-3.5 py-2.5 flex items-center justify-between text-left gap-2 active:scale-[0.99] transition"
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
                              {entry.items.length} 款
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
                            <ChevronDown
                              className={`w-4 h-4 transition ${isOpenBrand ? 'rotate-180' : ''}`}
                              style={{ color: 'var(--t-text-secondary)' }}
                            />
                          </div>
                        </button>

                        {isOpenBrand && (
                          <div
                            className="px-2.5 pb-2.5 pt-2 space-y-1.5"
                            style={{ borderTop: '1px solid var(--t-border)' }}
                          >
                            {entry.items.map((subItem) => renderFoodCard(subItem, entry.brand))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* 无缝触底加载哨兵 */}
                {hasMoreEntries ? (
                  <div
                    ref={loadMoreSentinelRef}
                    className="py-3 flex items-center justify-center gap-1.5 text-[11px] tabular-nums"
                    style={{ color: 'var(--t-text-secondary)' }}
                  >
                    <Loader2 className="w-3.5 h-3.5 animate-spin opacity-65" />
                    <span>
                      已展示 {visibleEntries.length} / {displayEntries.length}
                    </span>
                  </div>
                ) : (
                  displayEntries.length > INITIAL_VISIBLE_COUNT && (
                    <div
                      className="py-2 text-center text-[11px] tabular-nums opacity-55"
                      style={{ color: 'var(--t-text-secondary)' }}
                    >
                      共 {displayEntries.length} 组 · 已加载全部
                    </div>
                  )
                )}
              </>
            )}
          </ElasticScrollView>

          {showBackToTop && (
            <button
              type="button"
              aria-label="回到顶部"
              onClick={(e) => {
                e.stopPropagation();
                listScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className="absolute right-4 bottom-4 w-9 h-9 rounded-full t-btn-accent shadow-lg flex items-center justify-center active:scale-95 transition z-10"
            >
              <ArrowUp className="w-4 h-4" />
            </button>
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
                  if (query.trim() && matchedList.length === 0) {
                    void handleAiTrigger();
                  }
                }
              : () => setImeTarget(null)
          }
          submitLabel={imeTarget?.kind === 'search' ? '搜索' : '完成'}
          foods={allFoods}
          visionSettings={visionSettings}
        />
      </div>

      <AiConfigPromptModal
        isOpen={showAiConfigPrompt}
        onCancel={() => setShowAiConfigPrompt(false)}
        onGoConfigure={() => {
          setShowAiConfigPrompt(false);
          onClose();
          onOpenSettings();
        }}
      />
    </div>
  );
};
