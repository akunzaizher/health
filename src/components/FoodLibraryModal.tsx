import React, { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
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
  resolveFoodGi,
  sortFoodsByPinyinInitial,
} from '../data/foodDatabase';
import {
  getActiveVisionModel,
  searchFoodNutritionWithAI,
} from '../services/visionService';
import { AppImeKeyboard } from './AppImeKeyboard';
import { AiConfigPromptModal } from './AiConfigPromptModal';
import { AiFoodEditPanel } from './AiFoodEditPanel';
import { ElasticScrollView } from './ElasticScrollView';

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
type ImeTarget = { kind: 'search' } | { kind: 'ai_name'; itemId: string } | null;

const PAGE_SIZE = 25;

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
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [aiResults, setAiResults] = useState<FoodItem[]>([]);
  const [editingAiId, setEditingAiId] = useState<string | null>(null);
  const [isQueryingAi, setIsQueryingAi] = useState(false);
  const [aiQueryError, setAiQueryError] = useState<string | null>(null);
  const [showAiConfigPrompt, setShowAiConfigPrompt] = useState(false);
  const [savedIds, setSavedIds] = useState<Record<string, boolean>>({});
  const [createdTip, setCreatedTip] = useState<string | null>(null);
  const [imeTarget, setImeTarget] = useState<ImeTarget>(null);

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
    const q = query.trim();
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
  }, [basePool, query, aiResults]);

  const totalPages = Math.max(1, Math.ceil(matchedList.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);

  useEffect(() => {
    setPage(1);
    setExpandedId(null);
  }, [activeCategory, query]);

  const pagedList = useMemo(() => {
    const start = (safePage - 1) * PAGE_SIZE;
    return matchedList.slice(start, start + PAGE_SIZE);
  }, [matchedList, safePage]);

  const pageNumbers = useMemo(() => {
    if (totalPages <= 5) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    const start = Math.max(1, Math.min(safePage - 2, totalPages - 4));
    return Array.from({ length: 5 }, (_, i) => start + i);
  }, [safePage, totalPages]);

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
      const scope = activeCategory === '零食' || activeCategory === '饮料' ? 'snack' : 'all';
      const res = await searchFoodNutritionWithAI(q, scope, visionSettings);
      if (res.length === 0) {
        setAiQueryError('AI 暂未查到该食品的标准营养数据，可尝试调整名称重新查询');
      }
      setAiResults(res);
    } catch (err) {
      setAiQueryError(err instanceof Error ? err.message : 'AI 查询失败，请检查大模型配置');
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
    const targetItem = aiResults.find((it) => it.id === imeTarget.itemId);
    if (targetItem) {
      handleUpdateAiItem({ ...targetItem, name: next });
    }
  };

  const filterList: LibraryFilter[] = ['全部', ...FOOD_LIBRARY_CATEGORIES];

  return (
    <div className="fixed inset-0 z-50 t-modal-backdrop flex items-end sm:items-center justify-center">
      <div className="w-full max-w-lg max-h-[92dvh] sm:max-h-[86vh] rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden t-modal-glass">
        {/* 顶栏 */}
        <div
          className="px-4 pt-3.5 pb-3 space-y-2.5 shrink-0"
          style={{ borderBottom: '1px solid var(--t-border)' }}
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-[15px] font-semibold">食品库</span>
              <span
                className="text-xs tabular-nums"
                style={{ color: 'var(--t-text-secondary)' }}
              >
                共 {basePool.length} 项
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

          {/* 10 大精细分类 + 全部 */}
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

          {/* 应用内置搜索框（点击唤起自研液态玻璃键盘）+ AI 检索按钮 */}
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
                  <span>{activeCategory === '全部' ? '搜食品库' : `搜${activeCategory}食品`}</span>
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

        {/* 主体列表区（支持顶/底弹性越界滑动回弹 + 首字拼音 A-Z 排序 + 分页完整展示） */}
        <ElasticScrollView
          as="div"
          resetKey={`${activeCategory}-${safePage}-${query.trim()}`}
          className="flex-1 min-h-0"
          innerClassName="p-4 space-y-2.5"
          onClick={() => {
            if (imeTarget?.kind === 'search') setImeTarget(null);
          }}
        >
          {matchedList.length === 0 ? (
            <div className="py-8 text-center">
              <div className="text-xs" style={{ color: 'var(--t-text-secondary)' }}>
                未在{activeCategory === '全部' ? '食品库' : `「${activeCategory}」`}中找到“{query.trim()}”
              </div>
            </div>
          ) : (
            <>
              <div className="space-y-2">
                {pagedList.map((item) => {
                  const gi = GI_BADGE_META[resolveFoodGi(item)];
                  const libCat = getFoodLibraryCategory(item);
                  const isExpanded = expandedId === item.id;
                  const isCustom = customIdSet.has(item.id);
                  const isAiItem = item.origin === 'AI查询';
                  const isEditingAi = editingAiId === item.id;
                  return (
                    <div key={item.id} className="t-card-muted overflow-hidden">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setExpandedId(isExpanded ? null : item.id);
                        }}
                        className="w-full px-3.5 py-2.5 flex items-center justify-between text-left gap-2"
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
                            className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full shrink-0"
                            style={{ backgroundColor: gi.bg, color: gi.color }}
                          >
                            {gi.label}
                          </span>
                          {(activeCategory === '全部' || isAiItem) && (
                            <span
                              className={`text-[10px] font-medium px-1.5 py-0.5 rounded-full shrink-0 ${
                                isAiItem ? 't-pill-soft font-semibold' : 't-card'
                              }`}
                              style={isAiItem ? undefined : { color: 'var(--t-text-secondary)' }}
                            >
                              {isAiItem ? `AI分类·${libCat}` : libCat}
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
                          蛋白 {item.per100g.protein}g · 碳水 {item.per100g.carbs}g · 脂肪{' '}
                          {item.per100g.fat}g
                          {item.per100g.sodiumMg ? ` · 钠 ${item.per100g.sodiumMg}mg` : ''}
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0 tabular-nums">
                        <div className="text-right leading-tight">
                          <div
                            className="text-[13px] font-bold"
                            style={{ color: 'var(--t-text-primary)' }}
                          >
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
                        <ChevronDown
                          className={`w-4 h-4 transition ${isExpanded ? 'rotate-180' : ''}`}
                          style={{ color: 'var(--t-text-secondary)' }}
                        />
                      </div>
                    </button>

                    {/* AI 查询结果操作条：支持自行调整数据 + 导入到对应分类 */}
                    {isAiItem && (
                      <div
                        className="px-3.5 py-2 flex items-center justify-between gap-2 text-[11px]"
                        style={{ borderTop: '1px solid var(--t-border)' }}
                      >
                        <span className="opacity-65 truncate">AI 查询 · 仅供参考</span>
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
                              isEditingAi ? 't-pill-soft' : 't-card'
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

                    {/* AI 结果在线微调面板 */}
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

                    {isExpanded && !isEditingAi && (
                      <div
                        className="px-3.5 pb-3 pt-2.5 space-y-2 text-xs"
                        style={{ borderTop: '1px solid var(--t-border)' }}
                      >
                        <div
                          className="flex items-center justify-between tabular-nums"
                          style={{ color: 'var(--t-text-secondary)' }}
                        >
                          <span>
                            分类：{libCat}
                            {item.brand ? ` · ${item.brand}` : ''}
                          </span>
                          <span>标准参考份：{item.intlHealthyServingG ?? item.defaultServingG}g</span>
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
                                    {flv.per100g.kcal}kcal · 碳水{flv.per100g.carbs} · 脂肪
                                    {flv.per100g.fat}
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
                            className="w-full py-2 rounded-xl t-card text-xs font-semibold flex items-center justify-center gap-1"
                            style={{ color: 'var(--t-danger)' }}
                          >
                            <Trash2 className="w-3.5 h-3.5" /> 从食品库删除
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
              </div>

              {/* 分页控制栏：精简无底部文字备注，按钮单行不换行 */}
              {totalPages > 1 && (
                <div
                  className="pt-2 pb-1 flex items-center justify-center gap-1.5 tabular-nums"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => {
                      setExpandedId(null);
                      setPage((p) => Math.max(1, p - 1));
                    }}
                    className="px-2.5 py-1.5 rounded-xl t-card-muted text-[11px] font-semibold inline-flex items-center gap-0.5 whitespace-nowrap shrink-0 disabled:opacity-35 active:scale-95 transition"
                  >
                    <ChevronLeft className="w-3.5 h-3.5 shrink-0" />
                    <span>上一页</span>
                  </button>

                  <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                    {pageNumbers[0] > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          setExpandedId(null);
                          setPage(1);
                        }}
                        className="w-7 h-7 rounded-xl t-card-muted text-[11px] font-semibold shrink-0 active:scale-95 transition"
                      >
                        1
                      </button>
                    )}
                    {pageNumbers[0] > 2 && (
                      <span className="text-[11px] opacity-45 px-0.5 shrink-0">…</span>
                    )}
                    {pageNumbers.map((num) => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => {
                          setExpandedId(null);
                          setPage(num);
                        }}
                        className={`w-7 h-7 rounded-xl text-[11px] font-bold shrink-0 active:scale-95 transition ${
                          safePage === num ? 't-btn-accent' : 't-card-muted'
                        }`}
                      >
                        {num}
                      </button>
                    ))}
                    {pageNumbers[pageNumbers.length - 1] < totalPages - 1 && (
                      <span className="text-[11px] opacity-45 px-0.5 shrink-0">…</span>
                    )}
                    {pageNumbers[pageNumbers.length - 1] < totalPages && (
                      <button
                        type="button"
                        onClick={() => {
                          setExpandedId(null);
                          setPage(totalPages);
                        }}
                        className="w-7 h-7 rounded-xl t-card-muted text-[11px] font-semibold shrink-0 active:scale-95 transition"
                      >
                        {totalPages}
                      </button>
                    )}
                  </div>

                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => {
                      setExpandedId(null);
                      setPage((p) => Math.min(totalPages, p + 1));
                    }}
                    className="px-2.5 py-1.5 rounded-xl t-card-muted text-[11px] font-semibold inline-flex items-center gap-0.5 whitespace-nowrap shrink-0 disabled:opacity-35 active:scale-95 transition"
                  >
                    <span>下一页</span>
                    <ChevronRight className="w-3.5 h-3.5 shrink-0" />
                  </button>
                </div>
              )}
            </>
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
    </div>
  );
};
