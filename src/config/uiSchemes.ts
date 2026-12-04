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
    glassSheen: string;
    glassRim: string;
    borderColor: string;
    textPrimary: string;
    textSecondary: string;
    textMuted: string;
    accent: string;
    accentFg: string;
    accentSoft: string;
    accentSoftText: string;
    proteinColor: string;
    carbsColor: string;
    fatColor: string;
    waterColor: string;
    waterSoftBg: string;
    waterSoftText: string;
    sleepColor: string;
    dangerColor: string;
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
  { id: 'aura_ring', name: '环镜极简' },
  { id: 'sand_bento', name: '暖砂律动' },
  { id: 'side_rail', name: '左侧竖轨' },
  { id: 'top_deck', name: '林深顶导' },
  { id: 'mocha_ledger', name: '焦糖手账' },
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
    name: '典雅明朝',
    sample: '书刊衬线体',
    fontFamily:
      '"Noto Serif SC", "Songti SC", "STSong", "SimSun", "Source Han Serif SC", Georgia, serif',
    letterSpacing: '0.03em',
  },
  {
    id: 'kai_book',
    name: '墨韵手写',
    sample: '毛笔行楷风',
    fontFamily:
      '"Ma Shan Zheng", "Kaiti SC", "STKaiti", "KaiTi", "BiauKai", cursive',
    letterSpacing: '0.05em',
  },
  {
    id: 'rounded_soft',
    name: '霞鹜文楷',
    sample: '温润清雅文楷',
    fontFamily:
      '"LXGW WenKai TC", "LXGW WenKai", "Kaiti SC", "STKaiti", "KaiTi", serif',
    letterSpacing: '0.02em',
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
    name: '精密等宽',
    sample: '机械代码风',
    fontFamily:
      '"JetBrains Mono", ui-monospace, "SF Mono", "Cascadia Mono", "FangSong", monospace',
    letterSpacing: '0.015em',
  },
];

const LIGHT_SHEEN =
  'linear-gradient(138deg, rgba(255, 255, 255, 0.54) 0%, rgba(255, 255, 255, 0.12) 34%, rgba(255, 255, 255, 0.02) 64%, rgba(255, 255, 255, 0.30) 100%)';
const LIGHT_RIM =
  'inset 0 1.5px 0 rgba(255, 255, 255, 0.95), inset 1px 0 0 rgba(255, 255, 255, 0.62), inset 0 -1px 0 rgba(255, 255, 255, 0.34), inset -1px 0 0 rgba(255, 255, 255, 0.28)';

const DARK_SHEEN =
  'linear-gradient(138deg, rgba(255, 255, 255, 0.18) 0%, rgba(255, 255, 255, 0.04) 36%, rgba(255, 255, 255, 0.01) 66%, rgba(255, 255, 255, 0.09) 100%)';
const DARK_RIM =
  'inset 0 1.5px 0 rgba(255, 255, 255, 0.34), inset 1px 0 0 rgba(255, 255, 255, 0.18), inset 0 -1px 0 rgba(255, 255, 255, 0.08), inset -1px 0 0 rgba(255, 255, 255, 0.08)';

/**
 * 12 套 Apple iOS 26 液态玻璃（Liquid Glass）光学通透配色方案
 * 8 套高折射通透浅色 + 4 套高对比深空液态玻璃
 */
export const COLOR_THEMES: ColorThemeConfig[] = [
  // === 8 套浅色液态玻璃 ===
  {
    id: 'pure_alabaster',
    name: '纯净霜白',
    isDark: false,
    swatches: ['#EBF0F6', '#FFFFFF', '#2D7A56'],
    vars: {
      pageBg: '#E6EEF6',
      pageMesh:
        'radial-gradient(circle at 12% 8%, rgba(125, 198, 255, 0.60) 0%, transparent 48%), radial-gradient(circle at 88% 18%, rgba(132, 228, 194, 0.52) 0%, transparent 46%), radial-gradient(circle at 22% 72%, rgba(176, 198, 255, 0.46) 0%, transparent 50%), radial-gradient(circle at 82% 88%, rgba(154, 224, 214, 0.48) 0%, transparent 48%)',
      headerBg: 'rgba(244, 249, 255, 0.42)',
      cardBg: 'rgba(255, 255, 255, 0.44)',
      cardMutedBg: 'rgba(232, 240, 250, 0.44)',
      modalBg: 'rgba(248, 251, 255, 0.72)',
      glassSheen: LIGHT_SHEEN,
      glassRim: LIGHT_RIM,
      borderColor: 'rgba(255, 255, 255, 0.78)',
      textPrimary: '#14171F',
      textSecondary: '#4B5263',
      textMuted: '#7E8699',
      accent: '#2D7A56',
      accentFg: '#FFFFFF',
      accentSoft: 'rgba(45, 122, 86, 0.14)',
      accentSoftText: '#1F6343',
      proteinColor: '#237A54',
      carbsColor: '#2F79A6',
      fatColor: '#BD8438',
      waterColor: '#2580B0',
      waterSoftBg: 'rgba(37, 128, 176, 0.13)',
      waterSoftText: '#1C5F85',
      sleepColor: '#5663B8',
      dangerColor: '#C9443A',
      navBg: 'rgba(255, 255, 255, 0.46)',
      cardRadius: '24px',
      cardShadow: '0 12px 32px rgba(24, 48, 86, 0.09), 0 2px 8px rgba(24, 48, 86, 0.05)',
    },
  },
  {
    id: 'warm_sand',
    name: '暖砂亚麻',
    isDark: false,
    swatches: ['#EFE8DD', '#FCFBF8', '#3B5943'],
    vars: {
      pageBg: '#EAE1D4',
      pageMesh:
        'radial-gradient(circle at 14% 10%, rgba(240, 196, 138, 0.58) 0%, transparent 48%), radial-gradient(circle at 86% 20%, rgba(154, 204, 168, 0.50) 0%, transparent 46%), radial-gradient(circle at 20% 76%, rgba(232, 190, 156, 0.46) 0%, transparent 50%), radial-gradient(circle at 84% 88%, rgba(182, 206, 176, 0.44) 0%, transparent 48%)',
      headerBg: 'rgba(248, 243, 236, 0.42)',
      cardBg: 'rgba(255, 253, 248, 0.46)',
      cardMutedBg: 'rgba(235, 225, 210, 0.44)',
      modalBg: 'rgba(253, 250, 245, 0.74)',
      glassSheen: LIGHT_SHEEN,
      glassRim: LIGHT_RIM,
      borderColor: 'rgba(255, 252, 245, 0.80)',
      textPrimary: '#24201B',
      textSecondary: '#5D554B',
      textMuted: '#91877B',
      accent: '#35543E',
      accentFg: '#FCFBF8',
      accentSoft: 'rgba(53, 84, 62, 0.14)',
      accentSoftText: '#2A4732',
      proteinColor: '#35543E',
      carbsColor: '#9E7347',
      fatColor: '#B8653E',
      waterColor: '#437487',
      waterSoftBg: 'rgba(67, 116, 135, 0.14)',
      waterSoftText: '#2F5766',
      sleepColor: '#665E8A',
      dangerColor: '#B84A39',
      navBg: 'rgba(255, 252, 247, 0.48)',
      cardRadius: '24px',
      cardShadow: '0 12px 32px rgba(64, 48, 28, 0.09), 0 2px 8px rgba(64, 48, 28, 0.05)',
    },
  },
  {
    id: 'morning_mist',
    name: '晨雾青灰',
    isDark: false,
    swatches: ['#E5EEF6', '#FFFFFF', '#2C4E70'],
    vars: {
      pageBg: '#DFECF7',
      pageMesh:
        'radial-gradient(circle at 12% 10%, rgba(114, 184, 252, 0.58) 0%, transparent 48%), radial-gradient(circle at 86% 24%, rgba(128, 214, 224, 0.52) 0%, transparent 46%), radial-gradient(circle at 22% 76%, rgba(164, 182, 246, 0.48) 0%, transparent 50%), radial-gradient(circle at 82% 88%, rgba(140, 206, 238, 0.46) 0%, transparent 48%)',
      headerBg: 'rgba(238, 246, 253, 0.42)',
      cardBg: 'rgba(255, 255, 255, 0.44)',
      cardMutedBg: 'rgba(222, 234, 247, 0.44)',
      modalBg: 'rgba(247, 251, 255, 0.74)',
      glassSheen: LIGHT_SHEEN,
      glassRim: LIGHT_RIM,
      borderColor: 'rgba(255, 255, 255, 0.80)',
      textPrimary: '#142233',
      textSecondary: '#465B73',
      textMuted: '#7E91A8',
      accent: '#274A6E',
      accentFg: '#FFFFFF',
      accentSoft: 'rgba(39, 74, 110, 0.14)',
      accentSoftText: '#1E3C5C',
      proteinColor: '#247A72',
      carbsColor: '#31699E',
      fatColor: '#B57F3D',
      waterColor: '#257DA8',
      waterSoftBg: 'rgba(37, 125, 168, 0.14)',
      waterSoftText: '#1B5D7E',
      sleepColor: '#5261A3',
      dangerColor: '#C24B4B',
      navBg: 'rgba(252, 254, 255, 0.48)',
      cardRadius: '24px',
      cardShadow: '0 12px 32px rgba(23, 47, 78, 0.10), 0 2px 8px rgba(23, 47, 78, 0.05)',
    },
  },
  {
    id: 'oat_latte',
    name: '燕麦拿铁',
    isDark: false,
    swatches: ['#EDE5DC', '#FAF8F5', '#6B4E3D'],
    vars: {
      pageBg: '#E7DDD2',
      pageMesh:
        'radial-gradient(circle at 14% 12%, rgba(226, 178, 138, 0.58) 0%, transparent 48%), radial-gradient(circle at 86% 24%, rgba(208, 190, 166, 0.54) 0%, transparent 46%), radial-gradient(circle at 24% 78%, rgba(202, 168, 146, 0.48) 0%, transparent 50%), radial-gradient(circle at 84% 88%, rgba(222, 196, 172, 0.44) 0%, transparent 48%)',
      headerBg: 'rgba(244, 238, 231, 0.44)',
      cardBg: 'rgba(253, 250, 246, 0.46)',
      cardMutedBg: 'rgba(232, 221, 208, 0.44)',
      modalBg: 'rgba(252, 249, 244, 0.76)',
      glassSheen: LIGHT_SHEEN,
      glassRim: LIGHT_RIM,
      borderColor: 'rgba(255, 252, 248, 0.80)',
      textPrimary: '#2A1F18',
      textSecondary: '#635145',
      textMuted: '#968579',
      accent: '#634535',
      accentFg: '#FAF8F5',
      accentSoft: 'rgba(99, 69, 53, 0.14)',
      accentSoftText: '#523728',
      proteinColor: '#436B50',
      carbsColor: '#8A5E35',
      fatColor: '#A6593F',
      waterColor: '#417185',
      waterSoftBg: 'rgba(65, 113, 133, 0.14)',
      waterSoftText: '#2E5666',
      sleepColor: '#69587D',
      dangerColor: '#B54438',
      navBg: 'rgba(252, 249, 245, 0.50)',
      cardRadius: '24px',
      cardShadow: '0 12px 32px rgba(58, 38, 24, 0.10), 0 2px 8px rgba(58, 38, 24, 0.05)',
    },
  },
  {
    id: 'sakura_paper',
    name: '樱雾和纸',
    isDark: false,
    swatches: ['#F5EBEE', '#FFFFFF', '#8F4F5B'],
    vars: {
      pageBg: '#F1E4E9',
      pageMesh:
        'radial-gradient(circle at 14% 10%, rgba(250, 178, 202, 0.60) 0%, transparent 48%), radial-gradient(circle at 86% 20%, rgba(196, 180, 246, 0.52) 0%, transparent 46%), radial-gradient(circle at 22% 76%, rgba(246, 194, 176, 0.48) 0%, transparent 50%), radial-gradient(circle at 84% 88%, rgba(242, 184, 210, 0.48) 0%, transparent 48%)',
      headerBg: 'rgba(251, 244, 247, 0.42)',
      cardBg: 'rgba(255, 255, 255, 0.45)',
      cardMutedBg: 'rgba(241, 227, 233, 0.44)',
      modalBg: 'rgba(255, 250, 252, 0.74)',
      glassSheen: LIGHT_SHEEN,
      glassRim: LIGHT_RIM,
      borderColor: 'rgba(255, 255, 255, 0.82)',
      textPrimary: '#291D21',
      textSecondary: '#645258',
      textMuted: '#9C888F',
      accent: '#8A4855',
      accentFg: '#FFFFFF',
      accentSoft: 'rgba(138, 72, 85, 0.14)',
      accentSoftText: '#753844',
      proteinColor: '#45785F',
      carbsColor: '#8A4855',
      fatColor: '#B8804F',
      waterColor: '#457A99',
      waterSoftBg: 'rgba(69, 122, 153, 0.14)',
      waterSoftText: '#315A73',
      sleepColor: '#725A8E',
      dangerColor: '#C44545',
      navBg: 'rgba(255, 253, 254, 0.48)',
      cardRadius: '26px',
      cardShadow: '0 12px 32px rgba(84, 38, 52, 0.10), 0 2px 8px rgba(84, 38, 52, 0.05)',
    },
  },
  {
    id: 'celadon_jade',
    name: '青瓷玉白',
    isDark: false,
    swatches: ['#E7F2EE', '#FFFFFF', '#2C6459'],
    vars: {
      pageBg: '#DFEFEA',
      pageMesh:
        'radial-gradient(circle at 12% 10%, rgba(116, 218, 190, 0.58) 0%, transparent 48%), radial-gradient(circle at 86% 22%, rgba(128, 204, 236, 0.52) 0%, transparent 46%), radial-gradient(circle at 22% 76%, rgba(154, 224, 188, 0.48) 0%, transparent 50%), radial-gradient(circle at 82% 88%, rgba(138, 212, 222, 0.46) 0%, transparent 48%)',
      headerBg: 'rgba(238, 248, 245, 0.42)',
      cardBg: 'rgba(255, 255, 255, 0.45)',
      cardMutedBg: 'rgba(222, 238, 233, 0.44)',
      modalBg: 'rgba(248, 253, 251, 0.74)',
      glassSheen: LIGHT_SHEEN,
      glassRim: LIGHT_RIM,
      borderColor: 'rgba(255, 255, 255, 0.82)',
      textPrimary: '#162724',
      textSecondary: '#4A615B',
      textMuted: '#7F9690',
      accent: '#255E53',
      accentFg: '#FFFFFF',
      accentSoft: 'rgba(37, 94, 83, 0.14)',
      accentSoftText: '#1D4D43',
      proteinColor: '#255E53',
      carbsColor: '#427694',
      fatColor: '#B58545',
      waterColor: '#2E7D96',
      waterSoftBg: 'rgba(46, 125, 150, 0.14)',
      waterSoftText: '#205D70',
      sleepColor: '#52678E',
      dangerColor: '#BE4942',
      navBg: 'rgba(252, 255, 254, 0.48)',
      cardRadius: '24px',
      cardShadow: '0 12px 32px rgba(22, 62, 54, 0.10), 0 2px 8px rgba(22, 62, 54, 0.05)',
    },
  },
  {
    id: 'lavender_silk',
    name: '淡岚丁香',
    isDark: false,
    swatches: ['#EEEBF6', '#FFFFFF', '#534A78'],
    vars: {
      pageBg: '#E8E3F4',
      pageMesh:
        'radial-gradient(circle at 12% 10%, rgba(178, 156, 252, 0.58) 0%, transparent 48%), radial-gradient(circle at 88% 20%, rgba(136, 194, 250, 0.52) 0%, transparent 46%), radial-gradient(circle at 24% 76%, rgba(214, 174, 240, 0.48) 0%, transparent 50%), radial-gradient(circle at 84% 88%, rgba(162, 180, 248, 0.46) 0%, transparent 48%)',
      headerBg: 'rgba(244, 240, 252, 0.42)',
      cardBg: 'rgba(255, 255, 255, 0.45)',
      cardMutedBg: 'rgba(232, 225, 246, 0.44)',
      modalBg: 'rgba(251, 249, 255, 0.74)',
      glassSheen: LIGHT_SHEEN,
      glassRim: LIGHT_RIM,
      borderColor: 'rgba(255, 255, 255, 0.82)',
      textPrimary: '#1E1A2E',
      textSecondary: '#554F6B',
      textMuted: '#8B84A3',
      accent: '#4E4478',
      accentFg: '#FFFFFF',
      accentSoft: 'rgba(78, 68, 120, 0.14)',
      accentSoftText: '#3E3566',
      proteinColor: '#367864',
      carbsColor: '#4E4478',
      fatColor: '#B58046',
      waterColor: '#3D78A1',
      waterSoftBg: 'rgba(61, 120, 161, 0.14)',
      waterSoftText: '#2A597A',
      sleepColor: '#4E4478',
      dangerColor: '#C24A52',
      navBg: 'rgba(253, 252, 255, 0.48)',
      cardRadius: '24px',
      cardShadow: '0 12px 32px rgba(45, 36, 84, 0.10), 0 2px 8px rgba(45, 36, 84, 0.05)',
    },
  },
  {
    id: 'washi_ivory',
    name: '宣纸素墨',
    isDark: false,
    swatches: ['#F3F0E8', '#FDFCF9', '#242321'],
    vars: {
      pageBg: '#ECE7DC',
      pageMesh:
        'radial-gradient(circle at 16% 12%, rgba(224, 210, 182, 0.60) 0%, transparent 48%), radial-gradient(circle at 86% 24%, rgba(196, 210, 202, 0.54) 0%, transparent 46%), radial-gradient(circle at 24% 78%, rgba(216, 206, 188, 0.50) 0%, transparent 50%), radial-gradient(circle at 82% 88%, rgba(204, 212, 208, 0.46) 0%, transparent 48%)',
      headerBg: 'rgba(247, 244, 237, 0.46)',
      cardBg: 'rgba(253, 252, 248, 0.48)',
      cardMutedBg: 'rgba(234, 229, 219, 0.44)',
      modalBg: 'rgba(253, 251, 247, 0.78)',
      glassSheen: LIGHT_SHEEN,
      glassRim: LIGHT_RIM,
      borderColor: 'rgba(255, 254, 250, 0.84)',
      textPrimary: '#21201E',
      textSecondary: '#57544E',
      textMuted: '#8B877E',
      accent: '#21201E',
      accentFg: '#FDFCF9',
      accentSoft: 'rgba(33, 32, 30, 0.10)',
      accentSoftText: '#21201E',
      proteinColor: '#3A6346',
      carbsColor: '#4D657A',
      fatColor: '#967046',
      waterColor: '#3E677D',
      waterSoftBg: 'rgba(62, 103, 125, 0.13)',
      waterSoftText: '#2B4E61',
      sleepColor: '#50567A',
      dangerColor: '#AD3D38',
      navBg: 'rgba(253, 252, 248, 0.52)',
      cardRadius: '20px',
      cardShadow: '0 10px 28px rgba(36, 35, 33, 0.08), 0 2px 6px rgba(36, 35, 33, 0.05)',
    },
  },

  // === 4 套深空通透液态玻璃 ===
  {
    id: 'apple_graphite',
    name: '深空石墨',
    isDark: true,
    swatches: ['#090B10', '#181C24', '#34D399'],
    vars: {
      pageBg: '#070A0F',
      pageMesh:
        'radial-gradient(circle at 14% 10%, rgba(52, 211, 153, 0.30) 0%, transparent 46%), radial-gradient(circle at 86% 22%, rgba(56, 189, 248, 0.26) 0%, transparent 46%), radial-gradient(circle at 24% 78%, rgba(129, 140, 248, 0.22) 0%, transparent 48%), radial-gradient(circle at 82% 88%, rgba(45, 212, 191, 0.20) 0%, transparent 46%)',
      headerBg: 'rgba(14, 17, 24, 0.44)',
      cardBg: 'rgba(26, 30, 40, 0.42)',
      cardMutedBg: 'rgba(46, 52, 68, 0.42)',
      modalBg: 'rgba(20, 24, 33, 0.72)',
      glassSheen: DARK_SHEEN,
      glassRim: DARK_RIM,
      borderColor: 'rgba(255, 255, 255, 0.18)',
      textPrimary: '#FAFAFA',
      textSecondary: '#C2C5D0',
      textMuted: '#7E8394',
      accent: '#34D399',
      accentFg: '#062016',
      accentSoft: 'rgba(52, 211, 153, 0.20)',
      accentSoftText: '#6EE7B7',
      proteinColor: '#34D399',
      carbsColor: '#38BDF8',
      fatColor: '#FBBF24',
      waterColor: '#38BDF8',
      waterSoftBg: 'rgba(56, 189, 248, 0.18)',
      waterSoftText: '#7DD3FC',
      sleepColor: '#A78BFA',
      dangerColor: '#FB7185',
      navBg: 'rgba(24, 28, 38, 0.48)',
      cardRadius: '24px',
      cardShadow: '0 16px 40px rgba(0, 0, 0, 0.48), 0 2px 10px rgba(0, 0, 0, 0.30)',
    },
  },
  {
    id: 'midnight_ink',
    name: '午夜星蓝',
    isDark: true,
    swatches: ['#091022', '#15223B', '#60A5FA'],
    vars: {
      pageBg: '#081022',
      pageMesh:
        'radial-gradient(circle at 12% 8%, rgba(96, 165, 250, 0.34) 0%, transparent 46%), radial-gradient(circle at 86% 20%, rgba(168, 85, 247, 0.26) 0%, transparent 46%), radial-gradient(circle at 24% 78%, rgba(56, 189, 248, 0.24) 0%, transparent 48%), radial-gradient(circle at 82% 90%, rgba(99, 102, 241, 0.24) 0%, transparent 46%)',
      headerBg: 'rgba(11, 20, 40, 0.44)',
      cardBg: 'rgba(22, 36, 66, 0.42)',
      cardMutedBg: 'rgba(38, 58, 100, 0.42)',
      modalBg: 'rgba(17, 29, 54, 0.72)',
      glassSheen: DARK_SHEEN,
      glassRim: DARK_RIM,
      borderColor: 'rgba(175, 210, 255, 0.22)',
      textPrimary: '#F8FAFC',
      textSecondary: '#C0D0E6',
      textMuted: '#7890B0',
      accent: '#60A5FA',
      accentFg: '#071124',
      accentSoft: 'rgba(96, 165, 250, 0.20)',
      accentSoftText: '#93C5FD',
      proteinColor: '#4ADE80',
      carbsColor: '#60A5FA',
      fatColor: '#F59E0B',
      waterColor: '#38BDF8',
      waterSoftBg: 'rgba(56, 189, 248, 0.18)',
      waterSoftText: '#7DD3FC',
      sleepColor: '#C084FC',
      dangerColor: '#F87171',
      navBg: 'rgba(20, 34, 62, 0.48)',
      cardRadius: '24px',
      cardShadow: '0 16px 40px rgba(3, 8, 24, 0.56), 0 2px 10px rgba(3, 8, 24, 0.34)',
    },
  },
  {
    id: 'velvet_espresso',
    name: '丝绒黑巧',
    isDark: true,
    swatches: ['#120E0C', '#241D1A', '#E2B887'],
    vars: {
      pageBg: '#120E0C',
      pageMesh:
        'radial-gradient(circle at 14% 10%, rgba(226, 184, 135, 0.30) 0%, transparent 46%), radial-gradient(circle at 86% 24%, rgba(204, 132, 102, 0.25) 0%, transparent 46%), radial-gradient(circle at 24% 78%, rgba(160, 124, 188, 0.20) 0%, transparent 48%), radial-gradient(circle at 82% 90%, rgba(212, 164, 118, 0.22) 0%, transparent 46%)',
      headerBg: 'rgba(22, 17, 15, 0.46)',
      cardBg: 'rgba(38, 31, 27, 0.44)',
      cardMutedBg: 'rgba(58, 48, 42, 0.42)',
      modalBg: 'rgba(28, 23, 21, 0.74)',
      glassSheen: DARK_SHEEN,
      glassRim: DARK_RIM,
      borderColor: 'rgba(240, 206, 168, 0.22)',
      textPrimary: '#FAF5F0',
      textSecondary: '#CFC2B6',
      textMuted: '#918378',
      accent: '#E2B887',
      accentFg: '#14100E',
      accentSoft: 'rgba(226, 184, 135, 0.20)',
      accentSoftText: '#F0CFA8',
      proteinColor: '#6EE7B7',
      carbsColor: '#93C5FD',
      fatColor: '#E2B887',
      waterColor: '#67E8F9',
      waterSoftBg: 'rgba(103, 232, 249, 0.16)',
      waterSoftText: '#A5F3FC',
      sleepColor: '#D8B4FE',
      dangerColor: '#FDA4AF',
      navBg: 'rgba(34, 28, 24, 0.50)',
      cardRadius: '24px',
      cardShadow: '0 16px 40px rgba(0, 0, 0, 0.52), 0 2px 10px rgba(0, 0, 0, 0.34)',
    },
  },
  {
    id: 'slate_aurora',
    name: '岩灰极光',
    isDark: true,
    swatches: ['#0B1118', '#17212B', '#2DD4BF'],
    vars: {
      pageBg: '#0A1118',
      pageMesh:
        'radial-gradient(circle at 12% 10%, rgba(45, 212, 191, 0.32) 0%, transparent 46%), radial-gradient(circle at 86% 22%, rgba(56, 189, 248, 0.28) 0%, transparent 46%), radial-gradient(circle at 24% 78%, rgba(167, 139, 250, 0.24) 0%, transparent 48%), radial-gradient(circle at 82% 90%, rgba(45, 212, 191, 0.22) 0%, transparent 46%)',
      headerBg: 'rgba(13, 20, 28, 0.44)',
      cardBg: 'rgba(24, 34, 46, 0.42)',
      cardMutedBg: 'rgba(38, 52, 68, 0.42)',
      modalBg: 'rgba(18, 26, 36, 0.72)',
      glassSheen: DARK_SHEEN,
      glassRim: DARK_RIM,
      borderColor: 'rgba(186, 236, 242, 0.22)',
      textPrimary: '#F0F6FC',
      textSecondary: '#B8C4D0',
      textMuted: '#7B8B9A',
      accent: '#2DD4BF',
      accentFg: '#06201E',
      accentSoft: 'rgba(45, 212, 191, 0.20)',
      accentSoftText: '#5EEAD4',
      proteinColor: '#2DD4BF',
      carbsColor: '#60A5FA',
      fatColor: '#FBBF24',
      waterColor: '#38BDF8',
      waterSoftBg: 'rgba(56, 189, 248, 0.18)',
      waterSoftText: '#7DD3FC',
      sleepColor: '#A78BFA',
      dangerColor: '#F87171',
      navBg: 'rgba(22, 31, 42, 0.48)',
      cardRadius: '24px',
      cardShadow: '0 16px 40px rgba(0, 0, 0, 0.52), 0 2px 10px rgba(0, 0, 0, 0.32)',
    },
  },
];

export function getColorTheme(id?: string): ColorThemeConfig {
  return COLOR_THEMES.find((t) => t.id === id) ?? COLOR_THEMES[0];
}

export function getFontStyle(id?: string): FontStyleConfig {
  return FONT_STYLES.find((f) => f.id === id) ?? FONT_STYLES[0];
}
