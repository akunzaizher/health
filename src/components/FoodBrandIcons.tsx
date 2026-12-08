import React from 'react';
import type { BrandEntityKind } from '../data/foodDatabase';

interface BrandKindIconProps {
  kind: BrandEntityKind;
  className?: string;
}

/**
 * 餐饮实体店（门店/茶饮/咖啡/连锁餐馆）小图标：
 * 暖琥珀色柔光圆角底托 + 精致餐具刀叉图形，与包装食品品牌图标在形态与色调上明确区分。
 */
export const DiningStoreIcon: React.FC<{ className?: string }> = ({ className = '' }) => (
  <span
    aria-label="实体餐饮店"
    className={`inline-flex items-center justify-center w-[20px] h-[20px] rounded-[7px] shrink-0 ${className}`}
    style={{
      backgroundColor: 'color-mix(in srgb, var(--t-carbs) 16%, transparent)',
      color: 'var(--t-carbs)',
      border: '1px solid color-mix(in srgb, var(--t-carbs) 28%, transparent)',
    }}
  >
    <svg
      viewBox="0 0 24 24"
      width="12"
      height="12"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {/* 左侧餐叉 */}
      <path d="M5 3v5.5a3 3 0 0 0 3 3v9.5" />
      <path d="M8 3v5.5" />
      <path d="M11 3v5.5a3 3 0 0 1-3 3" />
      {/* 右侧餐刀（轻微双色调填充增强识别度） */}
      <path
        d="M19 3c-2.2 0-3.8 2-3.8 5.2V13h3.8V3Z"
        fill="currentColor"
        fillOpacity="0.22"
      />
      <path d="M19 13v8" />
    </svg>
  </span>
);

/**
 * 包装食品品牌（如好丽友、卫龙、梦龙、伊利等）小图标：
 * 主题强调色柔光圆角底托 + 极简手提购物袋（Shopping Bag）图形，
 * 轮廓清晰、小尺寸下辨识度高，与实体餐饮店的暖琥珀色刀叉图标明确区分。
 */
export const PackagedBrandIcon: React.FC<{ className?: string }> = ({ className = '' }) => (
  <span
    aria-label="食品品牌"
    className={`inline-flex items-center justify-center w-[20px] h-[20px] rounded-[7px] shrink-0 ${className}`}
    style={{
      backgroundColor: 'var(--t-accent-soft)',
      color: 'var(--t-accent)',
      border: '1px solid color-mix(in srgb, var(--t-accent) 26%, transparent)',
    }}
  >
    <svg
      viewBox="0 0 24 24"
      width="13"
      height="13"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {/* 顶部圆弧提手 */}
      <path d="M8.5 8V6.2a3.5 3.5 0 0 1 7 0V8" />
      {/* 购物袋袋身（双色调柔和填充，轮廓利落醒目） */}
      <path
        d="M4.8 9.2A1.4 1.4 0 0 1 6.2 8h11.6a1.4 1.4 0 0 1 1.4 1.2l.8 9.6A2.2 2.2 0 0 1 17.8 21H6.2A2.2 2.2 0 0 1 4 18.8l.8-9.6Z"
        fill="currentColor"
        fillOpacity="0.2"
      />
      {/* 袋口双扣点，强化手提商品袋视觉辨识度 */}
      <circle cx="9.2" cy="11.6" r="1" fill="currentColor" stroke="none" />
      <circle cx="14.8" cy="11.6" r="1" fill="currentColor" stroke="none" />
    </svg>
  </span>
);

export const BrandEntityBadgeIcon: React.FC<BrandKindIconProps> = ({ kind, className }) =>
  kind === 'store' ? (
    <DiningStoreIcon className={className} />
  ) : (
    <PackagedBrandIcon className={className} />
  );
