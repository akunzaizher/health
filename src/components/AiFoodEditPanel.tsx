import React, { useState } from 'react';
import { ChevronDown, PenLine } from 'lucide-react';
import type {
  FoodCategory,
  FoodItem,
  FoodLibraryCategory,
  GlycemicLevel,
} from '../types/health';
import {
  FOOD_LIBRARY_CATEGORIES,
  getFoodLibraryCategory,
  resolveFoodGi,
} from '../data/foodDatabase';
import { kcalToKj } from '../utils/nutrition';
import { MetricInputModal, type MetricFieldConfig } from './MetricInputModal';

interface AiFoodEditPanelProps {
  item: FoodItem;
  isEditingName: boolean;
  onStartEditName: () => void;
  onUpdate: (updated: FoodItem) => void;
  onDone: () => void;
}

function mapLibCatToLegacy(cat: FoodLibraryCategory): FoodCategory {
  switch (cat) {
    case '主食':
      return '主食';
    case '海鲜':
    case '肉禽':
    case '豆蛋':
      return '蛋白质';
    case '蔬菜':
    case '水果':
      return '蔬果';
    case '乳品':
    case '饮料':
      return '饮品';
    case '零食':
      return '包装零食';
    case '汤羹':
      return '国际餐食';
  }
}

type EditNumField = 'kcal' | 'protein' | 'carbs' | 'fat' | 'sodiumMg' | 'defaultServingG';

/**
 * AI 查询结果的可调整编辑区（在食品库与搜索寻食中共用，全程采用应用内置键盘）
 */
export const AiFoodEditPanel: React.FC<AiFoodEditPanelProps> = ({
  item,
  isEditingName,
  onStartEditName,
  onUpdate,
  onDone,
}) => {
  const [activeField, setActiveField] = useState<EditNumField | null>(null);
  const currentLibCat = getFoodLibraryCategory(item);
  const currentGi = resolveFoodGi(item);

  const updateCategory = (nextCat: FoodLibraryCategory) => {
    const isSnack = nextCat === '零食';
    onUpdate({
      ...item,
      libraryCategory: nextCat,
      category: mapLibCatToLegacy(nextCat),
      isSnack,
      mealScopes: isSnack ? ['snack'] : ['breakfast', 'lunch', 'dinner', 'late_night'],
    });
  };

  const updateGi = (nextGi: GlycemicLevel) => {
    onUpdate({ ...item, giLevel: nextGi });
  };

  const fieldConfig: MetricFieldConfig | null = (() => {
    switch (activeField) {
      case 'kcal':
        return {
          key: `ai-edit-kcal-${item.id}`,
          label: '每100g 热量',
          unit: 'kcal',
          mode: 'keypad',
          value: item.per100g.kcal,
          min: 0,
          max: 999,
          step: 10,
          allowDecimal: true,
          optional: false,
          defaultFallback: 0,
        };
      case 'protein':
        return {
          key: `ai-edit-pro-${item.id}`,
          label: '每100g 蛋白',
          unit: 'g',
          mode: 'keypad',
          value: item.per100g.protein,
          min: 0,
          max: 100,
          step: 1,
          allowDecimal: true,
          optional: false,
          defaultFallback: 0,
        };
      case 'carbs':
        return {
          key: `ai-edit-carb-${item.id}`,
          label: '每100g 碳水',
          unit: 'g',
          mode: 'keypad',
          value: item.per100g.carbs,
          min: 0,
          max: 100,
          step: 1,
          allowDecimal: true,
          optional: false,
          defaultFallback: 0,
        };
      case 'fat':
        return {
          key: `ai-edit-fat-${item.id}`,
          label: '每100g 脂肪',
          unit: 'g',
          mode: 'keypad',
          value: item.per100g.fat,
          min: 0,
          max: 100,
          step: 1,
          allowDecimal: true,
          optional: false,
          defaultFallback: 0,
        };
      case 'sodiumMg':
        return {
          key: `ai-edit-sodium-${item.id}`,
          label: '每100g 钠含量',
          unit: 'mg',
          mode: 'keypad',
          value: item.per100g.sodiumMg,
          min: 0,
          max: 15000,
          step: 50,
          allowDecimal: false,
          optional: true,
        };
      case 'defaultServingG':
        return {
          key: `ai-edit-serving-${item.id}`,
          label: '参考单份克重',
          unit: 'g',
          mode: 'keypad',
          value: item.defaultServingG,
          min: 5,
          max: 2000,
          step: 10,
          allowDecimal: false,
          optional: false,
          defaultFallback: 100,
        };
      default:
        return null;
    }
  })();

  return (
    <div
      className="px-3.5 py-3 space-y-2.5 text-xs"
      style={{ borderTop: '1px solid var(--t-border)' }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold" style={{ color: 'var(--t-text-secondary)' }}>
          调整 AI 检索数据（每 100g）
        </span>
        <button
          type="button"
          onClick={onDone}
          className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full t-pill-soft"
        >
          完成调整
        </button>
      </div>

      {/* 名称编辑（唤起应用内置中英手写键盘） */}
      <button
        type="button"
        onClick={onStartEditName}
        className="w-full t-input rounded-xl px-3 py-2 text-xs font-semibold flex items-center justify-between gap-2 text-left"
        style={
          isEditingName
            ? { borderColor: 'var(--t-accent)', boxShadow: '0 0 0 2px color-mix(in srgb, var(--t-accent) 22%, transparent)' }
            : undefined
        }
      >
        <span className="truncate flex items-center gap-1">
          <span>{item.name || '点击输入食品名称'}</span>
          {isEditingName && (
            <span
              className="inline-block w-[1.5px] h-3.5 animate-pulse"
              style={{ background: 'var(--t-accent)' }}
            />
          )}
        </span>
        <PenLine className="w-3.5 h-3.5 shrink-0 opacity-55" />
      </button>

      {/* 分类选择 */}
      <div className="space-y-1">
        <span className="text-[10px] block" style={{ color: 'var(--t-text-secondary)' }}>
          所属分类
        </span>
        <div className="grid grid-cols-5 gap-1">
          {FOOD_LIBRARY_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => updateCategory(cat)}
              className={`py-1 rounded-lg text-[11px] font-semibold transition ${
                currentLibCat === cat ? 't-btn-accent' : 't-card'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* GI 选择 */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px]" style={{ color: 'var(--t-text-secondary)' }}>
          升糖指数
        </span>
        <div className="flex items-center gap-1">
          {(
            [
              ['low', '低GI'],
              ['medium', '中GI'],
              ['high', '高GI'],
            ] as const
          ).map(([gVal, gLabel]) => (
            <button
              key={gVal}
              type="button"
              onClick={() => updateGi(gVal)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition ${
                currentGi === gVal ? 't-btn-accent' : 't-card'
              }`}
            >
              {gLabel}
            </button>
          ))}
        </div>
      </div>

      {/* 营养成分数值格（点击弹出 MetricInputModal） */}
      <div className="grid grid-cols-5 gap-1.5 text-center tabular-nums">
        {(
          [
            ['kcal', '热量', `${item.per100g.kcal}`],
            ['protein', '蛋白g', `${item.per100g.protein}`],
            ['carbs', '碳水g', `${item.per100g.carbs}`],
            ['fat', '脂肪g', `${item.per100g.fat}`],
            ['sodiumMg', '钠mg', item.per100g.sodiumMg !== undefined ? `${item.per100g.sodiumMg}` : '--'],
          ] as const
        ).map(([field, lbl, val]) => (
          <button
            key={field}
            type="button"
            onClick={() => setActiveField(field)}
            className="block text-center"
          >
            <span className="text-[10px] block mb-0.5" style={{ color: 'var(--t-text-secondary)' }}>
              {lbl}
            </span>
            <div className="w-full t-input rounded-lg px-1 py-1.5 text-xs font-semibold text-center active:scale-95 transition">
              {val}
            </div>
          </button>
        ))}
      </div>

      {/* 参考单份克重 */}
      <div className="flex items-center justify-between gap-2 pt-0.5">
        <span className="text-[11px]" style={{ color: 'var(--t-text-secondary)' }}>
          参考单份克重
        </span>
        <button
          type="button"
          onClick={() => setActiveField('defaultServingG')}
          className="px-3 py-1 rounded-xl t-input text-xs font-semibold tabular-nums flex items-center gap-1.5 active:scale-95 transition"
        >
          <span>{item.defaultServingG} g</span>
          <ChevronDown className="w-3 h-3 opacity-45" />
        </button>
      </div>

      <MetricInputModal
        config={fieldConfig}
        onConfirm={(val) => {
          if (!activeField) return;
          if (activeField === 'defaultServingG') {
            if (val !== undefined) {
              onUpdate({ ...item, defaultServingG: Math.max(5, Math.round(val)) });
            }
            return;
          }
          if (activeField === 'sodiumMg') {
            onUpdate({
              ...item,
              per100g: {
                ...item.per100g,
                sodiumMg: val !== undefined ? Math.max(0, Math.round(val)) : undefined,
              },
            });
            return;
          }
          if (val !== undefined) {
            const nextPer = { ...item.per100g, [activeField]: Math.max(0, val) };
            if (activeField === 'kcal') {
              nextPer.kj = kcalToKj(nextPer.kcal);
            }
            onUpdate({ ...item, per100g: nextPer });
          }
        }}
        onClose={() => setActiveField(null)}
      />
    </div>
  );
};
