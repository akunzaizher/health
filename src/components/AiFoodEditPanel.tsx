import React, { useState } from 'react';
import { ChevronDown, PenLine } from 'lucide-react';
import type {
  BrandEntityKind,
  FoodCategory,
  FoodItem,
  FoodLibraryCategory,
  FoodLibrarySection,
  FoodSubCategory,
  GlycemicLevel,
} from '../types/health';
import {
  FOOD_LIBRARY_SECTIONS,
  FOOD_SUB_CATEGORIES,
  getFoodSubCategory,
  resolveFoodEntityKind,
  resolveFoodGi,
} from '../data/foodDatabase';
import { kcalToKj } from '../utils/nutrition';
import { resolveServingUnit } from '../utils/servingCopy';
import { MetricInputModal, type MetricFieldConfig } from './MetricInputModal';
import { SegmentedControl } from './SegmentedControl';

interface AiFoodEditPanelProps {
  item: FoodItem;
  title?: string;
  activeTextTarget?: 'name' | 'brand' | null;
  onStartEditName: () => void;
  onStartEditBrand: () => void;
  onUpdate: (updated: FoodItem) => void;
  onDone: () => void;
}

function mapSubCatToLegacyCategory(subCat: FoodSubCategory): FoodCategory {
  switch (subCat) {
    case '主食':
      return '主食';
    case '菜肴':
    case '汤羹':
    case '调味':
      return '国际餐食';
    case '蔬菜':
    case '水果':
      return '蔬果';
    case '肉禽':
    case '海鲜':
    case '蛋豆':
      return '蛋白质';
    case '乳品':
    case '饮料':
      return '饮品';
    case '零食':
    case '冰品':
      return '包装零食';
  }
}

function mapSubCatToLegacyLibCategory(
  subCat: FoodSubCategory,
  brandKind?: BrandEntityKind
): FoodLibraryCategory {
  switch (subCat) {
    case '主食':
    case '菜肴':
      return brandKind === 'store' ? '快餐速食' : '主食菜肴';
    case '汤羹':
    case '调味':
      return '主食菜肴';
    case '蔬菜':
    case '水果':
    case '肉禽':
    case '海鲜':
    case '蛋豆':
      return '肉蛋蔬果';
    case '乳品':
    case '饮料':
      return '乳品饮品';
    case '零食':
    case '冰品':
      return '零食冰品';
  }
}

type EditNumField =
  | 'kcal'
  | 'protein'
  | 'carbs'
  | 'fat'
  | 'saturatedFat'
  | 'transFat'
  | 'sugar'
  | 'sodiumMg'
  | 'defaultServingG';

/**
 * 食品营养与归属编辑面板（AI 候选编辑与自定义食品二次编辑共用，全程采用应用内置键盘）
 */
export const AiFoodEditPanel: React.FC<AiFoodEditPanelProps> = ({
  item,
  title = '编辑信息（每 100g）',
  activeTextTarget = null,
  onStartEditName,
  onStartEditBrand,
  onUpdate,
  onDone,
}) => {
  const [activeField, setActiveField] = useState<EditNumField | null>(null);
  const currentSubCat = getFoodSubCategory(item);
  const currentGi = resolveFoodGi(item);
  const resolvedKind = resolveFoodEntityKind(item);
  const currentSection: FoodLibrarySection =
    item.brandKind === 'store'
      ? '门店精选'
      : item.brandKind === 'brand'
        ? '品牌好物'
        : resolvedKind === 'store'
          ? '门店精选'
          : resolvedKind === 'brand'
            ? '品牌好物'
            : '常规食品';
  const unit = resolveServingUnit(item);

  const handleChangeSection = (nextSection: FoodLibrarySection) => {
    if (nextSection === '常规食品') {
      onUpdate({
        ...item,
        brand: undefined,
        brandKind: undefined,
        libraryCategory: mapSubCatToLegacyLibCategory(currentSubCat, undefined),
      });
      return;
    }
    const nextKind: BrandEntityKind = nextSection === '门店精选' ? 'store' : 'brand';
    onUpdate({
      ...item,
      brandKind: nextKind,
      libraryCategory: mapSubCatToLegacyLibCategory(currentSubCat, nextKind),
    });
  };

  const handleChangeSubCategory = (nextSubCat: FoodSubCategory) => {
    const isSnack = nextSubCat === '零食' || nextSubCat === '冰品';
    onUpdate({
      ...item,
      subCategory: nextSubCat,
      libraryCategory: mapSubCatToLegacyLibCategory(nextSubCat, item.brandKind),
      category: mapSubCatToLegacyCategory(nextSubCat),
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
      case 'saturatedFat':
        return {
          key: `ai-edit-satfat-${item.id}`,
          label: '每100g 饱和脂肪',
          unit: 'g',
          mode: 'keypad',
          value: item.per100g.saturatedFat,
          min: 0,
          max: 100,
          step: 0.5,
          allowDecimal: true,
          optional: true,
        };
      case 'transFat':
        return {
          key: `ai-edit-transfat-${item.id}`,
          label: '每100g 反式脂肪(酸)',
          unit: 'g',
          mode: 'keypad',
          value: item.per100g.transFat,
          min: 0,
          max: 50,
          step: 0.1,
          allowDecimal: true,
          optional: true,
        };
      case 'sugar':
        return {
          key: `ai-edit-sugar-${item.id}`,
          label: '每100g 糖',
          unit: 'g',
          mode: 'keypad',
          value: item.per100g.sugar,
          min: 0,
          max: 100,
          step: 1,
          allowDecimal: true,
          optional: true,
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
          label: '单份规格',
          unit,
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

  const isEditingName = activeTextTarget === 'name';
  const isEditingBrand = activeTextTarget === 'brand';

  return (
    <div
      className="px-3.5 py-3 space-y-2.5 text-xs"
      style={{ borderTop: '1px solid var(--t-border)' }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold" style={{ color: 'var(--t-text-secondary)' }}>
          {title}
        </span>
        <button
          type="button"
          onClick={onDone}
          className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full t-pill-soft"
        >
          完成
        </button>
      </div>

      {/* 名称编辑 */}
      <button
        type="button"
        onClick={onStartEditName}
        className="w-full t-input rounded-xl px-3 py-2 text-xs font-semibold flex items-center justify-between gap-2 text-left"
        style={
          isEditingName
            ? {
                borderColor: 'var(--t-accent)',
                boxShadow: '0 0 0 2px color-mix(in srgb, var(--t-accent) 22%, transparent)',
              }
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

      {/* 一级归属：门店精选 / 品牌好物 / 常规食品 */}
      <div className="space-y-1.5">
        <span className="text-[10px] block" style={{ color: 'var(--t-text-secondary)' }}>
          归属分组
        </span>
        <SegmentedControl<FoodLibrarySection>
          options={FOOD_LIBRARY_SECTIONS.map((s) => ({ value: s, label: s }))}
          value={currentSection}
          onChange={handleChangeSection}
          surface="muted"
          fullWidth
          radiusClass="rounded-xl"
          thumbRadiusClass="rounded-lg"
          className="p-0.5 gap-1"
          itemClassName="py-1 text-[11px] font-semibold"
          inactiveClassName="opacity-70 hover:opacity-100"
          ariaLabel="归属分组"
        />

        {currentSection !== '常规食品' && (
          <button
            type="button"
            onClick={onStartEditBrand}
            className="w-full t-input rounded-xl px-3 py-2 text-xs font-semibold flex items-center justify-between gap-2 text-left"
            style={
              isEditingBrand
                ? {
                    borderColor: 'var(--t-accent)',
                    boxShadow: '0 0 0 2px color-mix(in srgb, var(--t-accent) 22%, transparent)',
                  }
                : undefined
            }
          >
            <span className="truncate flex items-center gap-1">
              <span style={item.brand ? undefined : { color: 'var(--t-text-secondary)', opacity: 0.72 }}>
                {item.brand ||
                  (currentSection === '门店精选' ? '点击输入门店名（可新建）' : '点击输入品牌名（可新建）')}
              </span>
              {isEditingBrand && (
                <span
                  className="inline-block w-[1.5px] h-3.5 animate-pulse"
                  style={{ background: 'var(--t-accent)' }}
                />
              )}
            </span>
            <PenLine className="w-3.5 h-3.5 shrink-0 opacity-55" />
          </button>
        )}
      </div>

      {/* 13 项细化品类 */}
      <div className="space-y-1">
        <span className="text-[10px] block" style={{ color: 'var(--t-text-secondary)' }}>
          细化品类
        </span>
        <div className="flex flex-wrap gap-1">
          {FOOD_SUB_CATEGORIES.map((sc) => (
            <button
              key={sc}
              type="button"
              onClick={() => handleChangeSubCategory(sc)}
              className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition ${
                currentSubCat === sc ? 't-btn-accent' : 't-card'
              }`}
            >
              {sc}
            </button>
          ))}
        </div>
      </div>

      {/* GI 选择 */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px]" style={{ color: 'var(--t-text-secondary)' }}>
          升糖指数
        </span>
        <SegmentedControl<GlycemicLevel>
          options={[
            { value: 'low', label: '低GI' },
            { value: 'medium', label: '中GI' },
            { value: 'high', label: '高GI' },
          ]}
          value={currentGi}
          onChange={updateGi}
          surface="muted"
          fullWidth={false}
          radiusClass="rounded-xl"
          thumbRadiusClass="rounded-lg"
          className="p-0.5 gap-1"
          itemClassName="px-2.5 py-1 text-[11px] font-semibold"
          inactiveClassName="opacity-70 hover:opacity-100"
          ariaLabel="升糖指数"
        />
      </div>

      {/* 营养成分数值格（点击弹出 MetricInputModal） */}
      <div className="grid grid-cols-4 gap-1.5 text-center tabular-nums">
        {(
          [
            ['kcal', '热量', `${item.per100g.kcal}`],
            ['protein', '蛋白g', `${item.per100g.protein}`],
            ['carbs', '碳水g', `${item.per100g.carbs}`],
            ['fat', '脂肪g', `${item.per100g.fat}`],
            [
              'saturatedFat',
              '饱和脂肪g',
              item.per100g.saturatedFat !== undefined ? `${item.per100g.saturatedFat}` : '--',
            ],
            [
              'transFat',
              '反式脂肪g',
              item.per100g.transFat !== undefined ? `${item.per100g.transFat}` : '--',
            ],
            ['sugar', '糖g', item.per100g.sugar !== undefined ? `${item.per100g.sugar}` : '--'],
            ['sodiumMg', '钠mg', item.per100g.sodiumMg !== undefined ? `${item.per100g.sodiumMg}` : '--'],
          ] as const
        ).map(([field, lbl, val]) => (
          <button
            key={field}
            type="button"
            onClick={() => setActiveField(field)}
            className="block text-center"
          >
            <span className="text-[10px] block mb-0.5 truncate" style={{ color: 'var(--t-text-secondary)' }}>
              {lbl}
            </span>
            <div className="w-full t-input rounded-lg px-1 py-1.5 text-xs font-semibold text-center active:scale-95 transition">
              {val}
            </div>
          </button>
        ))}
      </div>

      {/* 单份规格 */}
      <div className="flex items-center justify-between gap-2 pt-0.5">
        <span className="text-[11px]" style={{ color: 'var(--t-text-secondary)' }}>
          单份规格
        </span>
        <button
          type="button"
          onClick={() => setActiveField('defaultServingG')}
          className="px-3 py-1 rounded-xl t-input text-xs font-semibold tabular-nums flex items-center gap-1.5 active:scale-95 transition"
        >
          <span>
            {item.defaultServingG} {unit}
          </span>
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
          if (
            activeField === 'saturatedFat' ||
            activeField === 'transFat' ||
            activeField === 'sugar'
          ) {
            onUpdate({
              ...item,
              per100g: {
                ...item.per100g,
                [activeField]: val !== undefined ? Math.max(0, val) : undefined,
              },
            });
            return;
          }
          if (val !== undefined) {
            const nextPer = { ...item.per100g, [activeField]: Math.max(0, val) };
            if (activeField === 'kcal') {
              nextPer.kj = kcalToKj(nextPer.kcal);
            }
            onUpdate({ ...item, per100g: nextPer, energyWarning: false });
          }
        }}
        onClose={() => setActiveField(null)}
      />
    </div>
  );
};
