import React from 'react';

interface IconProps {
  className?: string;
  style?: React.CSSProperties;
}

const baseProps = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.75,
  strokeLinecap: 'round' as const,
  strokeLinejoin: 'round' as const,
};

/** 国家（全新设计：经纬星轨罗盘，替代常规地球图标） */
export const CountryBadgeIcon: React.FC<IconProps> = ({ className = 'w-4 h-4', style }) => (
  <svg {...baseProps} className={className} style={style} aria-hidden="true">
    <circle cx="12" cy="12" r="8.5" fill="currentColor" fillOpacity="0.12" />
    <path d="M5.4 15.6c2.6-1.2 10.6-4.8 13.2-7.2" />
    <ellipse cx="12" cy="12" rx="3.8" ry="8.4" transform="rotate(-24 12 12)" />
    <circle cx="15.8" cy="8.2" r="1.4" fill="currentColor" stroke="none" />
  </svg>
);

/** 健康档案（全新设计：个人健康证卡，含人像轮廓与体征档案条，区别于身体基线心电波形） */
export const HealthProfileIcon: React.FC<IconProps> = ({ className = 'w-4 h-4', style }) => (
  <svg {...baseProps} className={className} style={style} aria-hidden="true">
    <rect x="3" y="4.5" width="18" height="15" rx="4" fill="currentColor" fillOpacity="0.12" />
    <circle cx="9" cy="10.2" r="2" />
    <path d="M6.2 15.8c.6-1.5 1.7-2.2 2.8-2.2s2.2.7 2.8 2.2" />
    <path d="M14.2 9.8h3.8" />
    <path d="M14.2 13.4h3.2" />
  </svg>
);

/** 身体基线（全新设计：体征律动盾徽） */
export const BodyBaselineIcon: React.FC<IconProps> = ({ className = 'w-4 h-4', style }) => (
  <svg {...baseProps} className={className} style={style} aria-hidden="true">
    <rect x="3.5" y="4.5" width="17" height="15" rx="5" fill="currentColor" fillOpacity="0.12" />
    <path d="M6.5 12.5h2.6l1.6-3.6 2.3 6.2 1.7-3.4h2.8" />
  </svg>
);

/** 健康目标（全新设计：登顶双峰与里程旗帜，替代常规靶心） */
export const HealthGoalIcon: React.FC<IconProps> = ({ className = 'w-4 h-4', style }) => (
  <svg {...baseProps} className={className} style={style} aria-hidden="true">
    <path
      d="M3.5 18.5L9.2 9.4l3.5 5 2.5-3.4 5.3 7.5H3.5z"
      fill="currentColor"
      fillOpacity="0.14"
    />
    <path d="M9.2 9.4V4.5l4.4 1.8-4.4 1.8" />
  </svg>
);

/** 界面架构（全新设计：液态玻璃模块化多窗格） */
export const LayoutArchIcon: React.FC<IconProps> = ({ className = 'w-4 h-4', style }) => (
  <svg {...baseProps} className={className} style={style} aria-hidden="true">
    <rect x="3.5" y="4" width="7.2" height="16" rx="2.2" fill="currentColor" fillOpacity="0.16" />
    <rect x="13.3" y="4" width="7.2" height="7" rx="2.2" />
    <rect x="13.3" y="13.2" width="7.2" height="6.8" rx="2.2" fill="currentColor" fillOpacity="0.1" />
  </svg>
);

/** 配色方案（全新设计：叠层液态玻璃色滴） */
export const ColorPaletteIcon: React.FC<IconProps> = ({ className = 'w-4 h-4', style }) => (
  <svg {...baseProps} className={className} style={style} aria-hidden="true">
    <path
      d="M12 3.8c-2.6 3.5-5.6 6.7-5.6 10.1a5.6 5.6 0 1 0 11.2 0c0-3.4-3-6.6-5.6-10.1z"
      fill="currentColor"
      fillOpacity="0.14"
    />
    <path d="M9.6 14.5a2.6 2.6 0 0 0 2.6 2.4" />
    <circle cx="16.8" cy="6.2" r="1.4" fill="currentColor" stroke="none" />
  </svg>
);

/** 文字风格（原创呼应设计：笔锋书韵「文」字标） */
export const FontStyleIcon: React.FC<IconProps> = ({ className = 'w-4 h-4', style }) => (
  <svg {...baseProps} className={className} style={style} aria-hidden="true">
    <rect x="3.5" y="4" width="17" height="16" rx="4.5" fill="currentColor" fillOpacity="0.1" />
    <path d="M8 8.2h8" />
    <path d="M12 8.2v7.8" />
    <path d="M9.5 16h5" />
  </svg>
);

/** 键盘尺寸（原创呼应设计：圆润键帽矩阵 + 缩放角标） */
export const KeyboardSizeIcon: React.FC<IconProps> = ({ className = 'w-4 h-4', style }) => (
  <svg {...baseProps} className={className} style={style} aria-hidden="true">
    <rect x="3.5" y="5.5" width="17" height="13" rx="3.8" fill="currentColor" fillOpacity="0.12" />
    <path d="M7.2 10h1.6M11.2 10h1.6M15.2 10h1.6" />
    <path d="M8.5 14.2h7" />
  </svg>
);

/** 多模态AI配置（全新设计：视觉光圈 + 神经星芒） */
export const MultimodalAiIcon: React.FC<IconProps> = ({ className = 'w-4 h-4', style }) => (
  <svg {...baseProps} className={className} style={style} aria-hidden="true">
    <path
      d="M2.8 12s3.5-6 9.2-6 9.2 6 9.2 6-3.5 6-9.2 6-9.2-6-9.2-6z"
      fill="currentColor"
      fillOpacity="0.12"
    />
    <path d="M12 8.8l.9 2.3 2.3.9-2.3.9-.9 2.3-.9-2.3-2.3-.9 2.3-.9z" fill="currentColor" stroke="none" />
  </svg>
);

/** 数据备份（全新设计：双层数据胶囊与同步拱盾） */
export const DataBackupIcon: React.FC<IconProps> = ({ className = 'w-4 h-4', style }) => (
  <svg {...baseProps} className={className} style={style} aria-hidden="true">
    <ellipse cx="12" cy="6.8" rx="7" ry="2.8" fill="currentColor" fillOpacity="0.16" />
    <path d="M5 6.8v10.4c0 1.55 3.13 2.8 7 2.8s7-1.25 7-2.8V6.8" />
    <path d="M5 12c0 1.55 3.13 2.8 7 2.8s7-1.25 7-2.8" />
  </svg>
);
