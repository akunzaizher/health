import type { ColorThemeId, FontStyleId, LayoutId } from '../types/health';

export interface LayoutMeta {
  id: LayoutId;
  name: string;
}

export interface ColorThemeConfig {
  id: ColorThemeId;
  name: string;
  isDark: boolean;
  swatches: [string, string, string];
  vars: {
    pageBg: string;
    pageMesh: string;
    headerBg: string;
    cardBg: string;
    cardMutedBg: string;
    modalBg: string;
    backdropBg: string;
    glassSheen: string;
    glassRim: string;
    mutedSheen: string;
    mutedRim: string;
    pillSheen: string;
    pillRim: string;
    keyRim: string;
    borderColor: string;
    textPrimary: string;
    textSecondary: string;
    textMuted: string;
    accent: string;
    accentFg: string;
    accentSoft: string;
    accentSoftText: string;
    proteinColor: string;
    proteinSoft: string;
    carbsColor: string;
    fatColor: string;
    fatSoft: string;
    waterColor: string;
    waterFg: string;
    waterSoftBg: string;
    waterSoftText: string;
    sleepColor: string;
    dangerColor: string;
    dangerFg: string;
    dangerSoft: string;
    onSolidFg: string;
    navBg: string;
    cardRadius: string;
    cardShadow: string;
  };
}

export interface FontStyleConfig {
  id: FontStyleId;
  name: string;
  sample: string;
  fontFamily: string;
  letterSpacing?: string;
}

/**
 * 9 套独立整体 UI 架构
 */
export const UI_LAYOUTS: LayoutMeta[] = [
  { id: 'aura_ring', name: '层境浮坞' },
  { id: 'sand_bento', name: '暖砂律动' },
  { id: 'side_rail', name: '纵轴画廊' },
  { id: 'top_deck', name: '简报视窗' },
  { id: 'mocha_ledger', name: '脉动时序' },
  { id: 'carbon_focus', name: '暮灰四环' },
  { id: 'horizon_split', name: '灵动双栏' },
  { id: 'card_stack', name: '表盘矩阵' },
  { id: 'zen_list', name: '素简清单' },
];

/**
 * 6 种高区分度文字风格（系统默认 + 5 种风格差异鲜明的独立字体风格）
 * 文字大小严格遵循手机系统字号（不提供额外字号缩放）
 */
export const FONT_STYLES: FontStyleConfig[] = [
  {
    id: 'system',
    name: '系统默认',
    sample: '跟随手机系统',
    fontFamily:
      'system-ui, -apple-system, BlinkMacSystemFont, "PingFang SC", "HarmonyOS Sans SC", "MiSans", "Noto Sans CJK SC", "Microsoft YaHei", sans-serif',
  },
  {
    id: 'song_serif',
    name: '小薇雅体',
    sample: '精致笔锋艺体',
    fontFamily:
      '"ZCOOL XiaoWei", "Songti SC", "STSong", "Source Han Serif SC", Georgia, serif',
    letterSpacing: '0.03em',
  },
  {
    id: 'kai_book',
    name: '趣墨圆体',
    sample: '活泼圆润手书',
    fontFamily:
      '"ZCOOL KuaiLe", "PingFang SC", "HarmonyOS Sans SC", "Microsoft YaHei", sans-serif',
    letterSpacing: '0.035em',
  },
  {
    id: 'rounded_soft',
    name: '汇文古印',
    sample: '温润复古铅印',
    fontFamily:
      '"Huiwen-mincho", "Songti SC", "STSong", "Source Han Serif SC", Georgia, serif',
    letterSpacing: '0.03em',
  },
  {
    id: 'clean_sans',
    name: '霞鹜漫黑',
    sample: '清朗手绘黑体',
    fontFamily:
      '"LXGW Marker Gothic", "Noto Sans SC", "PingFang SC", "HarmonyOS Sans SC", sans-serif',
    letterSpacing: '0.02em',
  },
  {
    id: 'tech_mono',
    name: '锐数现代',
    sample: '利落数标黑体',
    fontFamily:
      '"ZCOOL QingKe HuangYou", "Noto Sans SC", "PingFang SC", "HarmonyOS Sans SC", "Microsoft YaHei", sans-serif',
    letterSpacing: '0.02em',
  },
];

// 浅色液态玻璃光学折射层（清透洁净、柔和镜面边）
const LIGHT_GLASS = {
  backdropBg: 'rgba(15, 22, 34, 0.28)',
  glassSheen:
    'linear-gradient(142deg, rgba(255, 255, 255, 0.58) 0%, rgba(255, 255, 255, 0.14) 36%, rgba(255, 255, 255, 0.02) 66%, rgba(255, 255, 255, 0.28) 100%)',
  glassRim:
    'inset 0 1.5px 0 rgba(255, 255, 255, 0.92), inset 1px 0 0 rgba(255, 255, 255, 0.56), inset 0 -1px 0 rgba(255, 255, 255, 0.30), inset -1px 0 0 rgba(255, 255, 255, 0.24)',
  mutedSheen:
    'linear-gradient(148deg, rgba(255, 255, 255, 0.34) 0%, rgba(255, 255, 255, 0.05) 56%, rgba(255, 255, 255, 0.16) 100%)',
  mutedRim:
    'inset 0 1px 0 rgba(255, 255, 255, 0.58), inset 0 -1px 0 rgba(255, 255, 255, 0.16)',
  pillSheen:
    'linear-gradient(150deg, rgba(255, 255, 255, 0.38) 0%, rgba(255, 255, 255, 0.04) 60%, rgba(255, 255, 255, 0.16) 100%)',
  pillRim: 'inset 0 1px 0 rgba(255, 255, 255, 0.56), 0 2px 8px rgba(0, 0, 0, 0.04)',
  keyRim: 'inset 0 1px 0 rgba(255, 255, 255, 0.55), 0 1px 2px rgba(0, 0, 0, 0.06)',
};

// 深空熏黑液态玻璃光学折射层（克制微光边，杜绝暗色下发白起雾）
const DARK_GLASS = {
  backdropBg: 'rgba(2, 5, 12, 0.56)',
  glassSheen:
    'linear-gradient(142deg, rgba(255, 255, 255, 0.11) 0%, rgba(255, 255, 255, 0.025) 38%, rgba(255, 255, 255, 0.005) 68%, rgba(255, 255, 255, 0.055) 100%)',
  glassRim:
    'inset 0 1px 0 rgba(255, 255, 255, 0.18), inset 1px 0 0 rgba(255, 255, 255, 0.08), inset 0 -1px 0 rgba(0, 0, 0, 0.24)',
  mutedSheen:
    'linear-gradient(148deg, rgba(255, 255, 255, 0.055) 0%, rgba(255, 255, 255, 0.01) 58%, rgba(255, 255, 255, 0.025) 100%)',
  mutedRim: 'inset 0 1px 0 rgba(255, 255, 255, 0.10), inset 0 -1px 0 rgba(0, 0, 0, 0.18)',
  pillSheen:
    'linear-gradient(150deg, rgba(255, 255, 255, 0.08) 0%, rgba(255, 255, 255, 0.01) 60%, rgba(255, 255, 255, 0.03) 100%)',
  pillRim: 'inset 0 1px 0 rgba(255, 255, 255, 0.12), 0 2px 8px rgba(0, 0, 0, 0.24)',
  keyRim: 'inset 0 1px 0 rgba(255, 255, 255, 0.12), 0 1px 3px rgba(0, 0, 0, 0.28)',
};

/**
 * 12 套精调 Apple iOS 26 液态玻璃（Liquid Glass）配色方案
 * 8 套清透低饱和浅色 + 4 套深空熏黑高对比暗色，全语义色与前景对比度逐套校准
 */
export const COLOR_THEMES: ColorThemeConfig[] = [
  // === 8 套浅色液态玻璃 ===
  {
    id: 'pure_alabaster',
    name: '杏仁奶霜',
    isDark: false,
    swatches: ['#F5F4F0', '#385470', '#2E765A'],
    vars: {
      pageBg: '#F5F4F0',
      pageMesh:
        'radial-gradient(circle at 14% 10%, rgba(226, 218, 202, 0.44) 0%, transparent 48%), radial-gradient(circle at 86% 20%, rgba(188, 212, 224, 0.36) 0%, transparent 46%), radial-gradient(circle at 22% 78%, rgba(214, 210, 198, 0.34) 0%, transparent 50%), radial-gradient(circle at 82% 88%, rgba(196, 220, 208, 0.32) 0%, transparent 48%)',
      headerBg: 'rgba(249, 248, 245, 0.62)',
      cardBg: 'rgba(255, 255, 253, 0.72)',
      cardMutedBg: 'rgba(232, 229, 222, 0.58)',
      modalBg: '#FAF9F6',
      ...LIGHT_GLASS,
      borderColor: 'rgba(255, 255, 252, 0.88)',
      textPrimary: '#1A1D21',
      textSecondary: '#4E5660',
      textMuted: '#828A94',
      accent: '#385470',
      accentFg: '#FFFFFF',
      accentSoft: 'rgba(56, 84, 112, 0.12)',
      accentSoftText: '#2A4056',
      proteinColor: '#2E765A',
      proteinSoft: 'rgba(46, 118, 90, 0.13)',
      carbsColor: '#366596',
      fatColor: '#B5742A',
      fatSoft: 'rgba(181, 116, 42, 0.14)',
      waterColor: '#22758F',
      waterFg: '#FFFFFF',
      waterSoftBg: 'rgba(34, 117, 143, 0.13)',
      waterSoftText: '#19596E',
      sleepColor: '#605698',
      dangerColor: '#BE4240',
      dangerFg: '#FFFFFF',
      dangerSoft: 'rgba(190, 66, 64, 0.13)',
      onSolidFg: '#FFFFFF',
      navBg: 'rgba(254, 253, 250, 0.72)',
      cardRadius: '24px',
      cardShadow: '0 10px 26px rgba(34, 42, 54, 0.07), 0 2px 6px rgba(34, 42, 54, 0.03)',
    },
  },
  {
    id: 'warm_sand',
    name: '蜜桃奶昔',
    isDark: false,
    swatches: ['#FAF0EA', '#9E4A3E', '#2F7558'],
    vars: {
      pageBg: '#FAF0EA',
      pageMesh:
        'radial-gradient(circle at 14% 10%, rgba(252, 200, 178, 0.44) 0%, transparent 48%), radial-gradient(circle at 86% 20%, rgba(246, 214, 186, 0.40) 0%, transparent 46%), radial-gradient(circle at 22% 78%, rgba(242, 188, 190, 0.34) 0%, transparent 50%), radial-gradient(circle at 84% 88%, rgba(248, 206, 182, 0.34) 0%, transparent 48%)',
      headerBg: 'rgba(253, 246, 241, 0.62)',
      cardBg: 'rgba(255, 252, 250, 0.70)',
      cardMutedBg: 'rgba(241, 224, 214, 0.56)',
      modalBg: '#FDF7F3',
      ...LIGHT_GLASS,
      borderColor: 'rgba(255, 251, 248, 0.88)',
      textPrimary: '#261816',
      textSecondary: '#614944',
      textMuted: '#967D78',
      accent: '#9E4A3E',
      accentFg: '#FFFFFF',
      accentSoft: 'rgba(158, 74, 62, 0.13)',
      accentSoftText: '#7D382E',
      proteinColor: '#2F7558',
      proteinSoft: 'rgba(47, 117, 88, 0.13)',
      carbsColor: '#366898',
      fatColor: '#B87628',
      fatSoft: 'rgba(184, 118, 40, 0.14)',
      waterColor: '#237694',
      waterFg: '#FFFFFF',
      waterSoftBg: 'rgba(35, 118, 148, 0.13)',
      waterSoftText: '#1A5B73',
      sleepColor: '#6D5496',
      dangerColor: '#C23D46',
      dangerFg: '#FFFFFF',
      dangerSoft: 'rgba(194, 61, 70, 0.13)',
      onSolidFg: '#FFFFFF',
      navBg: 'rgba(255, 251, 248, 0.72)',
      cardRadius: '24px',
      cardShadow: '0 10px 26px rgba(96, 44, 34, 0.08), 0 2px 6px rgba(96, 44, 34, 0.04)',
    },
  },
  {
    id: 'morning_mist',
    name: '抹茶苔原',
    isDark: false,
    swatches: ['#EEF4E6', '#3B6622', '#AD701E'],
    vars: {
      pageBg: '#EEF4E6',
      pageMesh:
        'radial-gradient(circle at 12% 10%, rgba(178, 224, 140, 0.44) 0%, transparent 48%), radial-gradient(circle at 88% 20%, rgba(146, 214, 174, 0.36) 0%, transparent 46%), radial-gradient(circle at 22% 78%, rgba(212, 226, 152, 0.36) 0%, transparent 50%), radial-gradient(circle at 82% 88%, rgba(168, 216, 162, 0.34) 0%, transparent 48%)',
      headerBg: 'rgba(244, 249, 238, 0.60)',
      cardBg: 'rgba(255, 255, 252, 0.66)',
      cardMutedBg: 'rgba(226, 238, 212, 0.58)',
      modalBg: '#F6FAF0',
      ...LIGHT_GLASS,
      borderColor: 'rgba(255, 255, 250, 0.86)',
      textPrimary: '#1A2614',
      textSecondary: '#4A5D3E',
      textMuted: '#7E9172',
      accent: '#3B6622',
      accentFg: '#FFFFFF',
      accentSoft: 'rgba(59, 102, 34, 0.13)',
      accentSoftText: '#2C4F18',
      proteinColor: '#1F7555',
      proteinSoft: 'rgba(31, 117, 85, 0.13)',
      carbsColor: '#2D6396',
      fatColor: '#AD701E',
      fatSoft: 'rgba(173, 112, 30, 0.14)',
      waterColor: '#1B768C',
      waterFg: '#FFFFFF',
      waterSoftBg: 'rgba(27, 118, 140, 0.13)',
      waterSoftText: '#13596B',
      sleepColor: '#5E5299',
      dangerColor: '#BD3C35',
      dangerFg: '#FFFFFF',
      dangerSoft: 'rgba(189, 60, 53, 0.13)',
      onSolidFg: '#FFFFFF',
      navBg: 'rgba(252, 255, 249, 0.68)',
      cardRadius: '24px',
      cardShadow: '0 10px 28px rgba(42, 68, 26, 0.08), 0 2px 6px rgba(42, 68, 26, 0.04)',
    },
  },
  {
    id: 'oat_latte',
    name: '燕麦拿铁',
    isDark: false,
    swatches: ['#EDE4D9', '#6B4735', '#BA7532'],
    vars: {
      pageBg: '#EDE4D9',
      pageMesh:
        'radial-gradient(circle at 14% 12%, rgba(226, 186, 148, 0.42) 0%, transparent 48%), radial-gradient(circle at 86% 24%, rgba(212, 194, 170, 0.38) 0%, transparent 46%), radial-gradient(circle at 24% 78%, rgba(208, 178, 156, 0.34) 0%, transparent 50%), radial-gradient(circle at 84% 88%, rgba(224, 200, 178, 0.32) 0%, transparent 48%)',
      headerBg: 'rgba(246, 240, 233, 0.58)',
      cardBg: 'rgba(254, 251, 247, 0.64)',
      cardMutedBg: 'rgba(232, 222, 210, 0.56)',
      modalBg: '#F8F2EB',
      ...LIGHT_GLASS,
      borderColor: 'rgba(255, 252, 248, 0.84)',
      textPrimary: '#281E17',
      textSecondary: '#614F43',
      textMuted: '#928175',
      accent: '#6B4735',
      accentFg: '#FAF8F5',
      accentSoft: 'rgba(107, 71, 53, 0.13)',
      accentSoftText: '#533527',
      proteinColor: '#3D7354',
      proteinSoft: 'rgba(61, 115, 84, 0.13)',
      carbsColor: '#3F6F94',
      fatColor: '#BA7532',
      fatSoft: 'rgba(186, 117, 50, 0.14)',
      waterColor: '#2E778E',
      waterFg: '#FFFFFF',
      waterSoftBg: 'rgba(46, 119, 142, 0.13)',
      waterSoftText: '#215A6C',
      sleepColor: '#6D578A',
      dangerColor: '#BA4439',
      dangerFg: '#FFFFFF',
      dangerSoft: 'rgba(186, 68, 57, 0.13)',
      onSolidFg: '#FFFFFF',
      navBg: 'rgba(253, 250, 246, 0.66)',
      cardRadius: '24px',
      cardShadow: '0 10px 28px rgba(58, 38, 24, 0.08), 0 2px 6px rgba(58, 38, 24, 0.04)',
    },
  },
  {
    id: 'sakura_paper',
    name: '樱雾和纸',
    isDark: false,
    swatches: ['#F4E9EE', '#924456', '#735899'],
    vars: {
      pageBg: '#F4E9EE',
      pageMesh:
        'radial-gradient(circle at 14% 10%, rgba(246, 188, 208, 0.42) 0%, transparent 48%), radial-gradient(circle at 86% 20%, rgba(204, 188, 244, 0.36) 0%, transparent 46%), radial-gradient(circle at 22% 76%, rgba(244, 202, 186, 0.34) 0%, transparent 50%), radial-gradient(circle at 84% 88%, rgba(240, 192, 214, 0.34) 0%, transparent 48%)',
      headerBg: 'rgba(252, 245, 248, 0.56)',
      cardBg: 'rgba(255, 255, 255, 0.64)',
      cardMutedBg: 'rgba(241, 228, 234, 0.56)',
      modalBg: '#FCF4F7',
      ...LIGHT_GLASS,
      borderColor: 'rgba(255, 255, 255, 0.86)',
      textPrimary: '#281C20',
      textSecondary: '#625056',
      textMuted: '#968289',
      accent: '#924456',
      accentFg: '#FFFFFF',
      accentSoft: 'rgba(146, 68, 86, 0.13)',
      accentSoftText: '#763443',
      proteinColor: '#38785E',
      proteinSoft: 'rgba(56, 120, 94, 0.13)',
      carbsColor: '#446B9C',
      fatColor: '#BD7C3B',
      fatSoft: 'rgba(189, 124, 59, 0.14)',
      waterColor: '#2E7BA3',
      waterFg: '#FFFFFF',
      waterSoftBg: 'rgba(46, 123, 163, 0.13)',
      waterSoftText: '#215B7A',
      sleepColor: '#735899',
      dangerColor: '#C4414B',
      dangerFg: '#FFFFFF',
      dangerSoft: 'rgba(196, 65, 75, 0.13)',
      onSolidFg: '#FFFFFF',
      navBg: 'rgba(255, 253, 254, 0.66)',
      cardRadius: '26px',
      cardShadow: '0 10px 28px rgba(84, 38, 52, 0.08), 0 2px 6px rgba(84, 38, 52, 0.04)',
    },
  },
  {
    id: 'celadon_jade',
    name: '青瓷玉白',
    isDark: false,
    swatches: ['#E6F1ED', '#1E6054', '#207E9E'],
    vars: {
      pageBg: '#E6F1ED',
      pageMesh:
        'radial-gradient(circle at 12% 10%, rgba(140, 218, 196, 0.40) 0%, transparent 48%), radial-gradient(circle at 86% 22%, rgba(146, 208, 234, 0.36) 0%, transparent 46%), radial-gradient(circle at 22% 76%, rgba(166, 224, 196, 0.34) 0%, transparent 50%), radial-gradient(circle at 82% 88%, rgba(154, 214, 224, 0.32) 0%, transparent 48%)',
      headerBg: 'rgba(241, 249, 246, 0.56)',
      cardBg: 'rgba(255, 255, 255, 0.64)',
      cardMutedBg: 'rgba(224, 239, 234, 0.56)',
      modalBg: '#F2FAF7',
      ...LIGHT_GLASS,
      borderColor: 'rgba(255, 255, 255, 0.85)',
      textPrimary: '#152623',
      textSecondary: '#48605A',
      textMuted: '#7C938D',
      accent: '#1E6054',
      accentFg: '#FFFFFF',
      accentSoft: 'rgba(30, 96, 84, 0.13)',
      accentSoftText: '#164B41',
      proteinColor: '#287A5C',
      proteinSoft: 'rgba(40, 122, 92, 0.13)',
      carbsColor: '#316D98',
      fatColor: '#BA7E34',
      fatSoft: 'rgba(186, 126, 52, 0.14)',
      waterColor: '#207E9E',
      waterFg: '#FFFFFF',
      waterSoftBg: 'rgba(32, 126, 158, 0.13)',
      waterSoftText: '#175E77',
      sleepColor: '#556299',
      dangerColor: '#C04742',
      dangerFg: '#FFFFFF',
      dangerSoft: 'rgba(192, 71, 66, 0.13)',
      onSolidFg: '#FFFFFF',
      navBg: 'rgba(252, 255, 254, 0.66)',
      cardRadius: '24px',
      cardShadow: '0 10px 28px rgba(22, 62, 54, 0.08), 0 2px 6px rgba(22, 62, 54, 0.04)',
    },
  },
  {
    id: 'lavender_silk',
    name: '淡岚丁香',
    isDark: false,
    swatches: ['#ECE7F5', '#544685', '#287CA8'],
    vars: {
      pageBg: '#ECE7F5',
      pageMesh:
        'radial-gradient(circle at 12% 10%, rgba(188, 170, 248, 0.40) 0%, transparent 48%), radial-gradient(circle at 88% 20%, rgba(154, 202, 248, 0.36) 0%, transparent 46%), radial-gradient(circle at 24% 76%, rgba(214, 182, 240, 0.34) 0%, transparent 50%), radial-gradient(circle at 84% 88%, rgba(174, 190, 246, 0.32) 0%, transparent 48%)',
      headerBg: 'rgba(246, 242, 253, 0.56)',
      cardBg: 'rgba(255, 255, 255, 0.64)',
      cardMutedBg: 'rgba(232, 226, 246, 0.56)',
      modalBg: '#F7F3FC',
      ...LIGHT_GLASS,
      borderColor: 'rgba(255, 255, 255, 0.85)',
      textPrimary: '#1D192C',
      textSecondary: '#544E6A',
      textMuted: '#8881A0',
      accent: '#544685',
      accentFg: '#FFFFFF',
      accentSoft: 'rgba(84, 70, 133, 0.13)',
      accentSoftText: '#40346B',
      proteinColor: '#2C7A62',
      proteinSoft: 'rgba(44, 122, 98, 0.13)',
      carbsColor: '#356CA6',
      fatColor: '#BC7C3B',
      fatSoft: 'rgba(188, 124, 59, 0.14)',
      waterColor: '#287CA8',
      waterFg: '#FFFFFF',
      waterSoftBg: 'rgba(40, 124, 168, 0.13)',
      waterSoftText: '#1D5D80',
      sleepColor: '#704EA0',
      dangerColor: '#C44558',
      dangerFg: '#FFFFFF',
      dangerSoft: 'rgba(196, 69, 88, 0.13)',
      onSolidFg: '#FFFFFF',
      navBg: 'rgba(253, 252, 255, 0.66)',
      cardRadius: '24px',
      cardShadow: '0 10px 28px rgba(45, 36, 84, 0.08), 0 2px 6px rgba(45, 36, 84, 0.04)',
    },
  },
  {
    id: 'washi_ivory',
    name: '云母灰影',
    isDark: false,
    swatches: ['#ECEEF2', '#364156', '#217565'],
    vars: {
      pageBg: '#ECEEF2',
      pageMesh:
        'radial-gradient(circle at 14% 12%, rgba(194, 204, 222, 0.44) 0%, transparent 48%), radial-gradient(circle at 86% 22%, rgba(196, 214, 218, 0.38) 0%, transparent 46%), radial-gradient(circle at 22% 78%, rgba(206, 206, 224, 0.34) 0%, transparent 50%), radial-gradient(circle at 84% 88%, rgba(188, 206, 216, 0.34) 0%, transparent 48%)',
      headerBg: 'rgba(244, 245, 248, 0.64)',
      cardBg: 'rgba(252, 253, 255, 0.72)',
      cardMutedBg: 'rgba(222, 226, 236, 0.58)',
      modalBg: '#F5F6F9',
      ...LIGHT_GLASS,
      borderColor: 'rgba(255, 255, 255, 0.88)',
      textPrimary: '#151922',
      textSecondary: '#4B5363',
      textMuted: '#7E8696',
      accent: '#364156',
      accentFg: '#FFFFFF',
      accentSoft: 'rgba(54, 65, 86, 0.12)',
      accentSoftText: '#263042',
      proteinColor: '#217565',
      proteinSoft: 'rgba(33, 117, 101, 0.13)',
      carbsColor: '#32669E',
      fatColor: '#B5762A',
      fatSoft: 'rgba(181, 118, 42, 0.14)',
      waterColor: '#1E7699',
      waterFg: '#FFFFFF',
      waterSoftBg: 'rgba(30, 118, 153, 0.13)',
      waterSoftText: '#165A75',
      sleepColor: '#5C549E',
      dangerColor: '#C04248',
      dangerFg: '#FFFFFF',
      dangerSoft: 'rgba(192, 66, 72, 0.13)',
      onSolidFg: '#FFFFFF',
      navBg: 'rgba(251, 252, 254, 0.72)',
      cardRadius: '22px',
      cardShadow: '0 8px 24px rgba(24, 32, 48, 0.08), 0 2px 5px rgba(24, 32, 48, 0.04)',
    },
  },

  // === 4 套深空熏黑液态玻璃 ===
  {
    id: 'apple_graphite',
    name: '烟橄暗幕',
    isDark: true,
    swatches: ['#10130E', '#C4DA7C', '#5ACCE8'],
    vars: {
      pageBg: '#10130E',
      pageMesh:
        'radial-gradient(circle at 14% 10%, rgba(196, 218, 124, 0.20) 0%, transparent 48%), radial-gradient(circle at 86% 22%, rgba(138, 168, 102, 0.17) 0%, transparent 46%), radial-gradient(circle at 24% 78%, rgba(164, 186, 120, 0.14) 0%, transparent 50%), radial-gradient(circle at 82% 88%, rgba(90, 204, 232, 0.12) 0%, transparent 46%)',
      headerBg: 'rgba(20, 24, 18, 0.74)',
      cardBg: 'rgba(30, 35, 27, 0.70)',
      cardMutedBg: 'rgba(210, 224, 174, 0.082)',
      modalBg: '#171B14',
      ...DARK_GLASS,
      borderColor: 'rgba(210, 224, 176, 0.16)',
      textPrimary: '#F4F6F0',
      textSecondary: '#C2C9B8',
      textMuted: '#868F7C',
      accent: '#C4DA7C',
      accentFg: '#141B08',
      accentSoft: 'rgba(196, 218, 124, 0.18)',
      accentSoftText: '#D9E8A4',
      proteinColor: '#68DB98',
      proteinSoft: 'rgba(104, 219, 152, 0.16)',
      carbsColor: '#7DBCF7',
      fatColor: '#F0BC58',
      fatSoft: 'rgba(240, 188, 88, 0.17)',
      waterColor: '#5ACCE8',
      waterFg: '#061F28',
      waterSoftBg: 'rgba(90, 204, 232, 0.17)',
      waterSoftText: '#96E1F4',
      sleepColor: '#C3A2F5',
      dangerColor: '#F57E84',
      dangerFg: '#2A070A',
      dangerSoft: 'rgba(245, 126, 132, 0.18)',
      onSolidFg: '#10140A',
      navBg: 'rgba(25, 30, 22, 0.78)',
      cardRadius: '24px',
      cardShadow: '0 14px 36px rgba(4, 8, 2, 0.52), 0 2px 8px rgba(4, 8, 2, 0.32)',
    },
  },
  {
    id: 'midnight_ink',
    name: '瑰金暮影',
    isDark: true,
    swatches: ['#160E11', '#F58FA3', '#5ACDF2'],
    vars: {
      pageBg: '#160E11',
      pageMesh:
        'radial-gradient(circle at 14% 10%, rgba(245, 143, 163, 0.24) 0%, transparent 48%), radial-gradient(circle at 86% 22%, rgba(214, 108, 134, 0.19) 0%, transparent 46%), radial-gradient(circle at 24% 78%, rgba(236, 158, 126, 0.16) 0%, transparent 50%), radial-gradient(circle at 82% 88%, rgba(196, 124, 172, 0.15) 0%, transparent 46%)',
      headerBg: 'rgba(27, 17, 21, 0.74)',
      cardBg: 'rgba(40, 25, 31, 0.70)',
      cardMutedBg: 'rgba(252, 192, 206, 0.082)',
      modalBg: '#201519',
      ...DARK_GLASS,
      borderColor: 'rgba(250, 196, 210, 0.16)',
      textPrimary: '#FAF2F4',
      textSecondary: '#D2BCC3',
      textMuted: '#967C85',
      accent: '#F58FA3',
      accentFg: '#290A12',
      accentSoft: 'rgba(245, 143, 163, 0.18)',
      accentSoftText: '#FFB8C6',
      proteinColor: '#5EDBA0',
      proteinSoft: 'rgba(94, 219, 160, 0.16)',
      carbsColor: '#7AB8FA',
      fatColor: '#F5BE62',
      fatSoft: 'rgba(245, 190, 98, 0.17)',
      waterColor: '#5ACDF2',
      waterFg: '#051F2A',
      waterSoftBg: 'rgba(90, 205, 242, 0.17)',
      waterSoftText: '#94E0FA',
      sleepColor: '#C89EF5',
      dangerColor: '#FF7A7A',
      dangerFg: '#2B0707',
      dangerSoft: 'rgba(255, 122, 122, 0.18)',
      onSolidFg: '#180A0E',
      navBg: 'rgba(34, 21, 26, 0.78)',
      cardRadius: '24px',
      cardShadow: '0 14px 36px rgba(12, 2, 6, 0.54), 0 2px 8px rgba(12, 2, 6, 0.34)',
    },
  },
  {
    id: 'velvet_espresso',
    name: '丝绒黑巧',
    isDark: true,
    swatches: ['#130F0D', '#E2B682', '#5BC0D9'],
    vars: {
      pageBg: '#130F0D',
      pageMesh:
        'radial-gradient(circle at 14% 10%, rgba(226, 182, 130, 0.22) 0%, transparent 46%), radial-gradient(circle at 86% 24%, rgba(204, 136, 102, 0.18) 0%, transparent 46%), radial-gradient(circle at 24% 78%, rgba(164, 130, 190, 0.14) 0%, transparent 48%), radial-gradient(circle at 82% 90%, rgba(212, 166, 120, 0.16) 0%, transparent 46%)',
      headerBg: 'rgba(22, 17, 15, 0.70)',
      cardBg: 'rgba(34, 27, 23, 0.68)',
      cardMutedBg: 'rgba(242, 208, 172, 0.075)',
      modalBg: '#1C1613',
      ...DARK_GLASS,
      borderColor: 'rgba(240, 206, 168, 0.16)',
      textPrimary: '#FAF5F0',
      textSecondary: '#CEC0B4',
      textMuted: '#928378',
      accent: '#E2B682',
      accentFg: '#1B130D',
      accentSoft: 'rgba(226, 182, 130, 0.18)',
      accentSoftText: '#F0CFA6',
      proteinColor: '#64C99A',
      proteinSoft: 'rgba(100, 201, 154, 0.16)',
      carbsColor: '#83B3E6',
      fatColor: '#E69B5C',
      fatSoft: 'rgba(230, 155, 92, 0.17)',
      waterColor: '#5BC0D9',
      waterFg: '#0A2128',
      waterSoftBg: 'rgba(91, 192, 217, 0.16)',
      waterSoftText: '#92DAEB',
      sleepColor: '#C69EEB',
      dangerColor: '#F2808D',
      dangerFg: '#290B10',
      dangerSoft: 'rgba(242, 128, 141, 0.18)',
      onSolidFg: '#17110D',
      navBg: 'rgba(32, 26, 22, 0.74)',
      cardRadius: '24px',
      cardShadow: '0 14px 36px rgba(0, 0, 0, 0.48), 0 2px 8px rgba(0, 0, 0, 0.30)',
    },
  },
  {
    id: 'slate_aurora',
    name: '霜银夜幕',
    isDark: true,
    swatches: ['#111317', '#DFE5EE', '#56CBF2'],
    vars: {
      pageBg: '#111317',
      pageMesh:
        'radial-gradient(circle at 14% 10%, rgba(210, 220, 236, 0.14) 0%, transparent 46%), radial-gradient(circle at 86% 22%, rgba(164, 178, 198, 0.12) 0%, transparent 46%), radial-gradient(circle at 24% 78%, rgba(136, 152, 174, 0.11) 0%, transparent 48%), radial-gradient(circle at 82% 90%, rgba(186, 198, 216, 0.10) 0%, transparent 46%)',
      headerBg: 'rgba(20, 23, 28, 0.74)',
      cardBg: 'rgba(30, 34, 41, 0.70)',
      cardMutedBg: 'rgba(224, 232, 244, 0.075)',
      modalBg: '#1A1D23',
      ...DARK_GLASS,
      borderColor: 'rgba(224, 232, 244, 0.15)',
      textPrimary: '#F5F7FA',
      textSecondary: '#B8C0CC',
      textMuted: '#808998',
      accent: '#DFE5EE',
      accentFg: '#101318',
      accentSoft: 'rgba(223, 229, 238, 0.16)',
      accentSoftText: '#EDF1F7',
      proteinColor: '#5ADBA0',
      proteinSoft: 'rgba(90, 219, 160, 0.16)',
      carbsColor: '#78B6FA',
      fatColor: '#F2BE58',
      fatSoft: 'rgba(242, 190, 88, 0.17)',
      waterColor: '#56CBF2',
      waterFg: '#05202B',
      waterSoftBg: 'rgba(86, 203, 242, 0.17)',
      waterSoftText: '#90DFF8',
      sleepColor: '#BA9CF7',
      dangerColor: '#FA7B84',
      dangerFg: '#29070B',
      dangerSoft: 'rgba(250, 123, 132, 0.18)',
      onSolidFg: '#0E1116',
      navBg: 'rgba(26, 30, 36, 0.76)',
      cardRadius: '24px',
      cardShadow: '0 14px 36px rgba(0, 2, 8, 0.54), 0 2px 8px rgba(0, 2, 8, 0.34)',
    },
  },
];

export function getColorTheme(id?: string): ColorThemeConfig {
  return COLOR_THEMES.find((t) => t.id === id) ?? COLOR_THEMES[0];
}

export function getFontStyle(id?: string): FontStyleConfig {
  return FONT_STYLES.find((f) => f.id === id) ?? FONT_STYLES[0];
}
