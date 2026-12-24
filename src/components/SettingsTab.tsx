import React, { useEffect, useRef, useState } from 'react';
import {
  Bluetooth,
  Calendar,
  ChevronDown,
  Download,
  Lock,
  Plus,
  RotateCcw,
  Shield,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AppState,
  ColorThemeId,
  CountryCode,
  FontStyleId,
  Gender,
  HealthGoals,
  LayoutId,
  UserProfile,
  VisionModelItem,
} from '../types/health';
import {
  calculateAgeFromBirthDate,
  calculateBmiAssessment,
  getRecommendedBodyGoals,
  MAX_SELECTABLE_AGE,
  syncBirthDateYearToAge,
} from '../utils/nutrition';
import {
  DEEPSEEK_MODEL_PRESET,
  buildModelDraftPatch,
  buildNewMultimodalModel,
  canSaveModelDraft,
  createModelEditDraft,
  hasModelDraftChanges,
  isSavedApiKeyLocked,
  type ModelEditDraft,
} from '../utils/aiModelConfig';
import { BirthDatePickerModal } from './BirthDatePickerModal';
import { GestureDialog } from './GestureSheet';
import { MetricInputModal, type MetricFieldConfig } from './MetricInputModal';
import { SegmentedControl } from './SegmentedControl';
import {
  BodyBaselineIcon,
  ColorPaletteIcon,
  CountryBadgeIcon,
  DataBackupIcon,
  FontStyleIcon,
  HealthGoalIcon,
  HealthProfileIcon,
  KeyboardSizeIcon,
  LayoutArchIcon,
  MultimodalAiIcon,
} from './SettingsIcons';
import {
  getEffectiveKeyboardScaleFactor,
  resetKeyboardPrefs,
  setKeyboardPrefs,
  useKeyboardPrefs,
} from '../services/keyboardPrefs';
import {
  clearImeCandidateCache,
  getImeCacheCount,
  useImeFreqVersion,
} from '../services/imeFreqStore';
import {
  getCachedCountryStandardCheck,
  hasConfiguredAiModel,
  type AiStandardCheckResult,
} from '../services/standardVerifierService';
import { AI_DAILY_SYNC_EVENT } from '../services/aiDailyScheduler';
import {
  exportStateAsJson,
  normalizeAppState,
  restoreExtraPrefsFromBackup,
} from '../services/storage';
import { COLOR_THEMES, FONT_STYLES, UI_LAYOUTS } from '../config/uiSchemes';
import {
  COUNTRY_STANDARDS,
  getCountryClockInfo,
  getCountryMealCarbBudgets,
  resolveCountryAgeStandard,
} from '../data/countries';

interface SettingsTabProps {
  state: AppState;
  /** 常驻挂载滑页模式下标识设置页当前是否可见（切离设置页时自动暂停 1s 时钟并收起展开抽屉） */
  isActive?: boolean;
  autoFocusAi?: boolean;
  onConsumeAutoFocusAi?: () => void;
  onUpdateProfile: (profile: UserProfile) => void;
  onImportState: (nextState: AppState) => void;
  onResetAllLogs: () => void;
  onOpenBleScaleModal?: () => void;
}

const LayoutMiniGlyph: React.FC<{ id: LayoutId }> = ({ id }) => {
  switch (id) {
    case 'aura_ring': // 层境浮坞：景深层叠卡片 + 底部悬浮胶囊
      return (
        <svg viewBox="0 0 56 34" className="w-11 h-6">
          <rect x="11" y="2" width="34" height="5" rx="2.5" fill="currentColor" opacity="0.14" />
          <rect x="7" y="5" width="42" height="6" rx="3" fill="currentColor" opacity="0.22" />
          <rect x="4" y="8.5" width="48" height="14" rx="4" fill="var(--t-accent)" opacity="0.34" />
          <rect x="4" y="25" width="21" height="7" rx="2.5" fill="currentColor" opacity="0.15" />
          <rect x="28" y="25" width="24" height="7" rx="2.5" fill="currentColor" opacity="0.15" />
        </svg>
      );
    case 'sand_bento':
      return (
        <svg viewBox="0 0 56 34" className="w-11 h-6">
          <rect x="4" y="2" width="48" height="4" rx="2" fill="currentColor" opacity="0.16" />
          <rect x="4" y="9" width="26" height="22" rx="4" fill="var(--t-accent)" opacity="0.34" />
          <rect x="33" y="9" width="19" height="9.5" rx="3" fill="currentColor" opacity="0.16" />
          <rect x="33" y="21.5" width="19" height="9.5" rx="3" fill="currentColor" opacity="0.16" />
        </svg>
      );
    case 'side_rail': // 云卷长廊：通透画廊留白 + 右下角悬浮云卷折叠胶囊
      return (
        <svg viewBox="0 0 56 34" className="w-11 h-6">
          <rect x="5" y="3" width="46" height="9.5" rx="3.5" fill="var(--t-accent)" opacity="0.24" />
          <rect x="5" y="15" width="46" height="4.5" rx="2.25" fill="currentColor" opacity="0.14" />
          <rect x="5" y="21.5" width="21.5" height="6" rx="2.5" fill="currentColor" opacity="0.13" />
          <rect x="29.5" y="21.5" width="21.5" height="6" rx="2.5" fill="currentColor" opacity="0.11" />
          <circle cx="33" cy="30.5" r="2.1" fill="currentColor" opacity="0.18" />
          <rect x="37" y="28.3" width="14" height="4.4" rx="2.2" fill="var(--t-accent)" opacity="0.85" />
        </svg>
      );
    case 'top_deck': // 简报视窗：顶部下划线页签 + 头版大字 + 3×2 细线格
      return (
        <svg viewBox="0 0 56 34" className="w-11 h-6">
          <line x1="4" y1="6.5" x2="52" y2="6.5" stroke="currentColor" strokeOpacity="0.22" strokeWidth="1" />
          <rect x="5" y="4.8" width="10" height="2" rx="1" fill="var(--t-accent)" />
          <rect x="4" y="10" width="22" height="8" rx="2" fill="currentColor" opacity="0.24" />
          <rect x="30" y="10" width="22" height="8" rx="2" fill="currentColor" opacity="0.12" />
          <rect x="4" y="21" width="14.5" height="10" rx="2" fill="currentColor" opacity="0.15" />
          <rect x="20.7" y="21" width="14.5" height="10" rx="2" fill="currentColor" opacity="0.15" />
          <rect x="37.5" y="21" width="14.5" height="10" rx="2" fill="currentColor" opacity="0.15" />
        </svg>
      );
    case 'mocha_ledger': // 脉动时序：左侧纵贯时间轴 + 右侧时序餐卡 + 底部动态展开单岛
      return (
        <svg viewBox="0 0 56 34" className="w-11 h-6">
          <line x1="8" y1="5" x2="8" y2="23" stroke="currentColor" strokeOpacity="0.28" strokeWidth="1.2" />
          <circle cx="8" cy="6.5" r="2.1" fill="var(--t-accent)" />
          <circle cx="8" cy="14" r="1.8" fill="currentColor" opacity="0.35" />
          <circle cx="8" cy="21.5" r="1.8" fill="currentColor" opacity="0.22" />
          <rect x="14" y="3" width="38" height="6.5" rx="2.5" fill="var(--t-accent)" opacity="0.26" />
          <rect x="14" y="11" width="38" height="5.5" rx="2" fill="currentColor" opacity="0.14" />
          <rect x="14" y="18.5" width="38" height="5.5" rx="2" fill="currentColor" opacity="0.12" />
          <rect x="12" y="27" width="32" height="5" rx="2.5" fill="currentColor" opacity="0.16" />
          <rect x="14" y="28" width="11" height="3" rx="1.5" fill="var(--t-accent)" />
        </svg>
      );
    case 'carbon_focus': // 晶格浮舱：分舱能量主览+竖向能量柱 + 三微轨 + 7:5 下舱 + 发光底点
      return (
        <svg viewBox="0 0 56 34" className="w-11 h-6" fill="none">
          <rect
            x="4"
            y="2.5"
            width="48"
            height="12"
            rx="4"
            fill="currentColor"
            opacity="0.11"
          />
          <rect x="8" y="6" width="18" height="2.6" rx="1.3" fill="currentColor" opacity="0.34" />
          <rect x="8" y="10" width="12" height="1.8" rx="0.9" fill="currentColor" opacity="0.18" />
          <rect
            x="38"
            y="4.8"
            width="9.5"
            height="7.4"
            rx="2.2"
            fill="var(--t-accent)"
            fillOpacity="0.18"
          />
          <rect x="44.2" y="6" width="1.9" height="5" rx="0.95" fill="var(--t-accent)" />
          <rect x="4" y="16.5" width="14.6" height="2.6" rx="1.3" fill="var(--t-accent)" opacity="0.45" />
          <rect x="20.7" y="16.5" width="14.6" height="2.6" rx="1.3" fill="currentColor" opacity="0.22" />
          <rect x="37.4" y="16.5" width="14.6" height="2.6" rx="1.3" fill="currentColor" opacity="0.18" />
          <rect x="4" y="21" width="27" height="6.5" rx="3" fill="currentColor" opacity="0.14" />
          <rect x="33" y="21" width="19" height="6.5" rx="3" fill="var(--t-accent)" opacity="0.22" />
          <rect x="22" y="29.8" width="12" height="2" rx="1" fill="var(--t-accent)" opacity="0.88" />
        </svg>
      );
    case 'horizon_split': // 灵动双栏：左竖柱 + 右叠层
      return (
        <svg viewBox="0 0 56 34" className="w-11 h-6">
          <rect x="4" y="3" width="18" height="28" rx="4" fill="var(--t-accent)" opacity="0.36" />
          <rect x="26" y="3" width="26" height="8" rx="2.5" fill="currentColor" opacity="0.16" />
          <rect x="26" y="13" width="26" height="7" rx="2.5" fill="currentColor" opacity="0.14" />
          <rect x="26" y="22" width="12" height="9" rx="2.5" fill="currentColor" opacity="0.14" />
          <rect x="40" y="22" width="12" height="9" rx="2.5" fill="currentColor" opacity="0.14" />
        </svg>
      );
    case 'card_stack': // 折纸画册：对称双折页顶卡 + 悬浮玻璃折页底坞
      return (
        <svg viewBox="0 0 56 34" className="w-11 h-6">
          <rect x="4" y="2" width="22.5" height="14" rx="3.5" fill="var(--t-accent)" opacity="0.28" />
          <rect x="29.5" y="2" width="22.5" height="14" rx="3.5" fill="currentColor" opacity="0.16" />
          <rect x="4" y="18.5" width="48" height="6.5" rx="3" fill="currentColor" opacity="0.13" />
          <rect x="9" y="27.5" width="38" height="5.5" rx="2.75" fill="currentColor" opacity="0.18" />
          <rect x="11" y="28.6" width="8.5" height="3.3" rx="1.65" fill="var(--t-accent)" opacity="0.45" />
        </svg>
      );
    default: // zen_list
      return (
        <svg viewBox="0 0 56 34" className="w-11 h-6">
          {[5, 11, 17, 23, 29].map((y) => (
            <line key={y} x1="5" y1={y} x2="51" y2={y} stroke="currentColor" strokeOpacity="0.32" strokeWidth="1.2" />
          ))}
        </svg>
      );
  }
};

import { smartScrollExpandedIntoView } from '../utils/smartExpandScroll';

// 仅在设置页内切换「界面架构」触发外壳重挂的瞬间短暂保留「界面架构」展开态；
// 切换到其他底导页面再切回设置页时，所有折叠板块一律恢复收回状态。
let preserveLayoutOpenOnce = false;

function smoothRevealElement(el: HTMLElement | null) {
  if (!el) return;
  let raf2 = 0;
  let cancelSmart: (() => void) | undefined;
  const raf1 = requestAnimationFrame(() => {
    raf2 = requestAnimationFrame(() => {
      const scroller = el.closest('.app-scroll') as HTMLElement | null;
      const card = (el.closest('section, .t-card > div') as HTMLElement | null) ?? el;
      if (scroller) {
        cancelSmart = smartScrollExpandedIntoView(scroller, card, null, 10);
      }
    });
  });
  return () => {
    cancelAnimationFrame(raf1);
    if (raf2) cancelAnimationFrame(raf2);
    cancelSmart?.();
  };
}

export const SettingsTab: React.FC<SettingsTabProps> = React.memo(({
  state,
  isActive = true,
  autoFocusAi,
  onConsumeAutoFocusAi,
  onUpdateProfile,
  onImportState,
  onResetAllLogs,
  onOpenBleScaleModal,
}) => {
  const { profile } = state;
  const importJsonRef = useRef<HTMLInputElement | null>(null);
  const aiSectionRef = useRef<HTMLDivElement | null>(null);
  const addModelCardRef = useRef<HTMLDivElement | null>(null);
  const bodyGoalsBodyRef = useRef<HTMLDivElement | null>(null);
  const layoutBodyRef = useRef<HTMLDivElement | null>(null);
  const themeBodyRef = useRef<HTMLDivElement | null>(null);
  const fontBodyRef = useRef<HTMLDivElement | null>(null);
  const keyboardBodyRef = useRef<HTMLDivElement | null>(null);
  const aiBodyRef = useRef<HTMLDivElement | null>(null);
  const dataBodyRef = useRef<HTMLDivElement | null>(null);

  const { keyboardScale } = useKeyboardPrefs();
  const imeFreqVer = useImeFreqVersion();
  void imeFreqVer;

  // 所有 7 个折叠板块（基线目标 + 界面架构/配色方案/文字风格/键盘尺寸 + 多模态AI配置/数据备份）统一单展开互斥手风琴，
  // 且切页返回设置页时自动恢复全部收回状态。
  type SettingsAccordionId =
    | 'bodyGoals'
    | 'layout'
    | 'theme'
    | 'font'
    | 'keyboard'
    | 'ai'
    | 'data';

  const [countryMealsOpen, setCountryMealsOpen] = useState(false);
  const [activePanel, setActivePanel] = useState<SettingsAccordionId | null>(() => {
    if (autoFocusAi) return 'ai';
    if (preserveLayoutOpenOnce) {
      preserveLayoutOpenOnce = false;
      return 'layout';
    }
    return null;
  });

  const bodyGoalsOpen = activePanel === 'bodyGoals';
  const openDesign =
    activePanel === 'layout' ||
    activePanel === 'theme' ||
    activePanel === 'font' ||
    activePanel === 'keyboard'
      ? activePanel
      : null;
  const openDrawer = activePanel === 'ai' || activePanel === 'data' ? activePanel : null;

  const togglePanel = (key: SettingsAccordionId) => {
    setActivePanel((prev) => {
      const next = prev === key ? null : key;
      if (next !== 'ai') resetAddModelForm();
      return next;
    });
  };

  const toggleDesign = (key: 'layout' | 'theme' | 'font' | 'keyboard') => togglePanel(key);
  const toggleDrawer = (key: 'ai' | 'data') => togglePanel(key);

  // 清空数据归零与删除模型：应用自研液态玻璃二次确认弹窗
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const [pendingDeleteModel, setPendingDeleteModel] = useState<VisionModelItem | null>(null);
  const [imeCacheTip, setImeCacheTip] = useState<string | null>(null);

  // 从运动页「去配置」或拍照识食「前往添加」跳转过来时，自动展开并平滑滚动至 AI 模型配置卡
  useEffect(() => {
    if (!autoFocusAi) return;
    setActivePanel('ai');
    const timer = window.setTimeout(() => {
      aiSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
      onConsumeAutoFocusAi?.();
    }, 90);
    return () => window.clearTimeout(timer);
  }, [autoFocusAi, onConsumeAutoFocusAi]);

  // 切离设置页时自动收起已展开的手风琴板块（切换界面架构时由 preserveLayoutOpenOnce 短暂保持）
  useEffect(() => {
    if (isActive) return;
    setCountryMealsOpen(false);
    setActivePanel((prev) => (prev === 'layout' && preserveLayoutOpenOnce ? prev : null));
  }, [isActive]);

  // 国家日期时间精准对齐整秒边界（仅设置页激活时运行，零后台重绘开销）
  const [nowSec, setNowSec] = useState<Date>(() => new Date());
  useEffect(() => {
    if (!isActive) return;
    let timerId: number | null = null;
    const tick = () => {
      setNowSec(new Date());
      const delay = 1000 - (Date.now() % 1000) + 15;
      timerId = window.setTimeout(tick, delay);
    };
    const onResume = () => {
      if (document.visibilityState === 'visible') {
        if (timerId !== null) window.clearTimeout(timerId);
        tick();
      }
    };
    setNowSec(new Date());
    const initialDelay = 1000 - (Date.now() % 1000) + 15;
    timerId = window.setTimeout(tick, initialDelay);
    document.addEventListener('visibilitychange', onResume);
    window.addEventListener('focus', onResume);
    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
      document.removeEventListener('visibilitychange', onResume);
      window.removeEventListener('focus', onResume);
    };
  }, [isActive]);

  // 出生日期统一选择弹窗（替代零散三格输入，并避免小屏溢出）
  const [birthPickerOpen, setBirthPickerOpen] = useState(false);

  // 大模型权威标准核验状态（仅展示每日定时复盘缓存结果，无手动刷新入口）
  const hasAiApi = hasConfiguredAiModel(profile.visionSettings);
  const [aiCheck, setAiCheck] = useState<AiStandardCheckResult | null>(() =>
    getCachedCountryStandardCheck({
      countryCode: profile.countryCode,
      gender: profile.gender,
      age: profile.age,
      visionSettings: profile.visionSettings,
    })
  );
  const [aiCheckExpanded, setAiCheckExpanded] = useState(false);

  useEffect(() => {
    if (!hasAiApi) {
      setAiCheck(null);
      return;
    }
    const syncFromCache = () => {
      const cached = getCachedCountryStandardCheck({
        countryCode: profile.countryCode,
        gender: profile.gender,
        age: profile.age,
        visionSettings: profile.visionSettings,
      });
      setAiCheck(cached);
    };
    syncFromCache();
    window.addEventListener(AI_DAILY_SYNC_EVENT, syncFromCache);
    return () => {
      window.removeEventListener(AI_DAILY_SYNC_EVENT, syncFromCache);
    };
  }, [
    hasAiApi,
    profile.countryCode,
    profile.gender,
    profile.age,
    profile.visionSettings.activeModelId,
  ]);

  // 身体基线与健康目标：统一使用应用内置液态玻璃键盘与 0%-100% 体脂滑动弹窗（不弹出系统输入法）
  type MetricFieldKey =
    | 'age'
    | 'height'
    | 'weight'
    | 'bodyFat'
    | 'waist'
    | 'goalWeight'
    | 'goalFat'
    | 'goalWaist'
    | 'goalCal'
    | 'goalWater'
    | 'goalSleep';
  const [activeMetricKey, setActiveMetricKey] = useState<MetricFieldKey | null>(null);

  // 已配置模型展开态（与启用/停用解耦）、本地编辑草稿（仅变更时展示取消/保存）与添加多模态模型表单（仅支持 DeepSeek）
  const [expandedModelId, setExpandedModelId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState<ModelEditDraft | null>(null);
  const [addingModel, setAddingModel] = useState(false);
  const [newName, setNewName] = useState('');
  const [newEndpoint, setNewEndpoint] = useState(DEEPSEEK_MODEL_PRESET.defaultBaseUrl);
  const [newModelId, setNewModelId] = useState(DEEPSEEK_MODEL_PRESET.defaultModelId);
  const [newKey, setNewKey] = useState('');

  const resetAddModelForm = () => {
    setAddingModel(false);
    setNewName('');
    setNewEndpoint(DEEPSEEK_MODEL_PRESET.defaultBaseUrl);
    setNewModelId(DEEPSEEK_MODEL_PRESET.defaultModelId);
    setNewKey('');
  };

  // 收起「多模态AI配置」后自动还原至默认状态，再展开时不再停留在新增模型表单或展开项
  useEffect(() => {
    if (openDrawer !== 'ai') {
      resetAddModelForm();
      setExpandedModelId(null);
      setEditingDraft(null);
    }
  }, [openDrawer]);

  const activeModelId = profile.visionSettings.activeModelId;
  const aiCheckReady = Boolean(aiCheck);

  // 仅在用户主动展开各折叠面板、展开模型或启用模型触发上方标准卡变化时，平滑滚动完整展现展开内容
  const prevOpenRef = useRef({
    addingModel: false,
    bodyGoals: bodyGoalsOpen,
    design: openDesign,
    drawer: openDrawer,
    expandedModelId: null as string | null,
    activeModelId,
    aiCheckReady,
  });

  useEffect(() => {
    const prev = prevOpenRef.current;
    let cleanup: (() => void) | undefined;

    if (addingModel && !prev.addingModel) {
      cleanup = smoothRevealElement(addModelCardRef.current);
    } else if (bodyGoalsOpen && !prev.bodyGoals) {
      cleanup = smoothRevealElement(bodyGoalsBodyRef.current);
    } else if (openDesign === 'layout' && prev.design !== 'layout') {
      cleanup = smoothRevealElement(layoutBodyRef.current);
    } else if (openDesign === 'theme' && prev.design !== 'theme') {
      cleanup = smoothRevealElement(themeBodyRef.current);
    } else if (openDesign === 'font' && prev.design !== 'font') {
      cleanup = smoothRevealElement(fontBodyRef.current);
    } else if (openDesign === 'keyboard' && prev.design !== 'keyboard') {
      cleanup = smoothRevealElement(keyboardBodyRef.current);
    } else if (
      openDrawer === 'ai' &&
      (prev.drawer !== 'ai' ||
        (expandedModelId !== null && expandedModelId !== prev.expandedModelId) ||
        (Boolean(activeModelId) && activeModelId !== prev.activeModelId) ||
        (aiCheckReady && !prev.aiCheckReady))
    ) {
      cleanup = smoothRevealElement(aiBodyRef.current);
    } else if (openDrawer === 'data' && prev.drawer !== 'data') {
      cleanup = smoothRevealElement(dataBodyRef.current);
    }

    prevOpenRef.current = {
      addingModel,
      bodyGoals: bodyGoalsOpen,
      design: openDesign,
      drawer: openDrawer,
      expandedModelId,
      activeModelId,
      aiCheckReady,
    };

    return cleanup;
  }, [addingModel, bodyGoalsOpen, openDesign, openDrawer, expandedModelId, activeModelId, aiCheckReady]);

  const clock = getCountryClockInfo(profile.countryCode, nowSec);
  const hasAge =
    typeof profile.age === 'number' && Number.isFinite(profile.age) && profile.age > 0;
  useEffect(() => {
    if (!hasAge) setCountryMealsOpen(false);
  }, [hasAge]);
  const ageStd = resolveCountryAgeStandard(profile.countryCode, profile.gender, profile.age);
  const bmi = calculateBmiAssessment(
    profile.weightKg,
    profile.heightCm,
    profile.countryCode,
    profile.age
  );
  const recGoals = getRecommendedBodyGoals(profile);
  const mealCarbBudgets = getCountryMealCarbBudgets(
    profile.countryCode,
    profile.gender,
    profile.age
  );

  const patchProfile = (partial: Partial<UserProfile>) => {
    onUpdateProfile({ ...profile, ...partial });
  };

  const isSameAsGoalStandard = (val: number | undefined, std: number | undefined): boolean =>
    val !== undefined && std !== undefined && Math.abs(val - std) < 1e-6;

  const hasCustomHealthGoals = Boolean(
    profile.healthGoals &&
      ((profile.healthGoals.targetWeightKg !== undefined &&
        !isSameAsGoalStandard(profile.healthGoals.targetWeightKg, recGoals.weightKg)) ||
        (profile.healthGoals.targetBodyFatPct !== undefined &&
          !isSameAsGoalStandard(profile.healthGoals.targetBodyFatPct, recGoals.bodyFatPct)) ||
        (profile.healthGoals.targetWaistCm !== undefined &&
          !isSameAsGoalStandard(profile.healthGoals.targetWaistCm, recGoals.waistCm)) ||
        (profile.healthGoals.targetCalories !== undefined &&
          !isSameAsGoalStandard(profile.healthGoals.targetCalories, recGoals.calories)) ||
        (profile.healthGoals.targetWaterMl !== undefined &&
          !isSameAsGoalStandard(profile.healthGoals.targetWaterMl, recGoals.waterMl)) ||
        (profile.healthGoals.targetSleepHours !== undefined &&
          !isSameAsGoalStandard(profile.healthGoals.targetSleepHours, recGoals.sleepHours)) ||
        profile.healthGoals.targetSteps !== undefined)
  );

  const patchGoals = (partial: Partial<HealthGoals>) => {
    const merged: HealthGoals = { ...(profile.healthGoals ?? {}), ...partial };
    const cleaned: HealthGoals = {};
    for (const [k, v] of Object.entries(merged) as Array<[keyof HealthGoals, number | undefined]>) {
      if (v !== undefined) {
        cleaned[k] = v;
      }
    }
    patchProfile({
      healthGoals: Object.keys(cleaned).length > 0 ? cleaned : undefined,
    });
  };

  const handleImportJson = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as AppState;
      if (!parsed || !parsed.profile) return alert('文件格式无效');
      restoreExtraPrefsFromBackup(parsed);
      onImportState(normalizeAppState(parsed));
      alert('导入成功');
    } catch {
      alert('文件解析失败');
    }
  };

  const updateModelField = (id: string, patch: Partial<VisionModelItem>) => {
    const models = profile.visionSettings.models.map((m) => {
      if (m.id !== id) return m;
      const merged = { ...m, ...patch };
      if (patch.model !== undefined || patch.provider !== undefined || patch.endpoint !== undefined) {
        merged.supportsVision = undefined;
      }
      return merged;
    });
    patchProfile({ visionSettings: { ...profile.visionSettings, models } });
  };

  const canCreateModel = Boolean(newEndpoint.trim() && newModelId.trim() && newKey.trim());

  const handleCreateCustomModel = () => {
    const item = buildNewMultimodalModel({
      name: newName,
      endpoint: newEndpoint,
      model: newModelId,
      apiKey: newKey,
    });
    if (!item) return;

    patchProfile({
      visionSettings: {
        ...profile.visionSettings,
        activeModelId: item.id,
        models: [item, ...profile.visionSettings.models],
      },
    });
    resetAddModelForm();
  };

  const handleDeleteModel = (id: string) => {
    const remaining = profile.visionSettings.models.filter((m) => m.id !== id);
    if (expandedModelId === id) {
      setExpandedModelId(null);
      setEditingDraft(null);
    }
    patchProfile({
      visionSettings: {
        ...profile.visionSettings,
        models: remaining,
        activeModelId:
          profile.visionSettings.activeModelId === id
            ? ''
            : profile.visionSettings.activeModelId,
      },
    });
  };

  const handleToggleModelExpand = (model: VisionModelItem) => {
    if (expandedModelId === model.id) {
      setExpandedModelId(null);
      setEditingDraft(null);
      return;
    }
    resetAddModelForm();
    setExpandedModelId(model.id);
    setEditingDraft(createModelEditDraft(model));
  };

  const handleSaveModelDraft = (model: VisionModelItem) => {
    if (!editingDraft || !canSaveModelDraft(model, editingDraft)) return;
    const patch = buildModelDraftPatch(model, editingDraft);
    updateModelField(model.id, patch);
    setEditingDraft(createModelEditDraft({ ...model, ...patch }));
  };

  const handleToggleModelActive = (id: string) => {
    const nextActiveId = profile.visionSettings.activeModelId === id ? '' : id;
    patchProfile({
      visionSettings: { ...profile.visionSettings, activeModelId: nextActiveId },
    });
  };

  const activeModel = profile.visionSettings.activeModelId
    ? (profile.visionSettings.models.find((m) => m.id === profile.visionSettings.activeModelId) ?? null)
    : null;

  const currentLayoutMeta = UI_LAYOUTS.find((l) => l.id === profile.layoutId) ?? UI_LAYOUTS[0];
  const currentThemeMeta =
    COLOR_THEMES.find((t) => t.id === profile.colorThemeId) ?? COLOR_THEMES[0];
  const currentFontMeta = FONT_STYLES.find((f) => f.id === profile.fontStyleId) ?? FONT_STYLES[0];

  const formattedDateTime = `${clock.dateStr.replace(/-/g, '/')} ${clock.timeWithSecondsStr}`;

  const formattedBirthDisplay = (() => {
    if (!profile.birthDate) return '未设置';
    const [y, m, d] = profile.birthDate.split('-').map(Number);
    if (![y, m, d].every(Number.isFinite)) return profile.birthDate;
    return `${y}年${m}月${d}日`;
  })();

  const applyAgeWithBirthLink = (nextAge: number | undefined) => {
    if (nextAge === undefined) {
      patchProfile(profile.birthDate ? { age: undefined, birthDate: undefined } : { age: undefined });
      return;
    }
    const safeAge = Math.min(MAX_SELECTABLE_AGE, Math.max(1, Math.round(nextAge)));
    if (profile.birthDate) {
      const syncedBirth = syncBirthDateYearToAge(profile.birthDate, safeAge, clock.dateStr);
      patchProfile({ age: safeAge, birthDate: syncedBirth });
    } else {
      // 出生日期处于未设置状态时，填写或修改年龄不改动出生日期
      patchProfile({ age: safeAge });
    }
  };

  const healthyFatRange: [number, number] = profile.gender === 'male' ? [10, 20] : [18, 28];

  const activeMetricConfig: MetricFieldConfig | null = (() => {
    switch (activeMetricKey) {
      case 'age':
        return {
          key: 'age',
          label: '年龄',
          unit: '岁',
          mode: 'keypad',
          value: profile.age,
          min: 1,
          max: MAX_SELECTABLE_AGE,
          step: 1,
          allowDecimal: false,
          optional: true,
          hideClearButton: true,
          defaultFallback: 25,
        };
      case 'height':
        return {
          key: 'height',
          label: '身高',
          unit: 'cm',
          mode: 'keypad',
          value: profile.heightCm,
          min: 1,
          max: 250,
          step: 1,
          allowDecimal: true,
          optional: true,
          hideClearButton: true,
          defaultFallback: 170,
        };
      case 'weight':
        return {
          key: 'weight',
          label: '体重',
          unit: 'kg',
          mode: 'keypad',
          value: profile.weightKg,
          min: 1,
          max: 300,
          step: 0.5,
          allowDecimal: true,
          optional: true,
          hideClearButton: true,
          defaultFallback: 60,
        };
      case 'bodyFat':
        return {
          key: 'bodyFat',
          label: '体脂率',
          unit: '%',
          mode: 'slider',
          value: profile.bodyFatPct,
          min: 0,
          max: 100,
          step: 0.1,
          allowDecimal: true,
          optional: true,
          hideClearButton: true,
        };
      case 'waist':
        return {
          key: 'waist',
          label: '腰围',
          unit: 'cm',
          mode: 'keypad',
          value: profile.waistCm,
          min: 30,
          max: 200,
          step: 0.5,
          allowDecimal: true,
          optional: true,
          hideClearButton: true,
        };
      case 'goalWeight':
        return {
          key: 'goalWeight',
          label: '目标体重',
          unit: 'kg',
          mode: 'keypad',
          value: profile.healthGoals?.targetWeightKg,
          displayValue: recGoals.weightKg,
          min: 1,
          max: 300,
          step: 0.5,
          allowDecimal: true,
          optional: true,
          hideClearButton: true,
          recommendedValue: recGoals.weightKg,
        };
      case 'goalFat':
        return {
          key: 'goalFat',
          label: '目标体脂率',
          unit: '%',
          mode: 'slider',
          value: profile.healthGoals?.targetBodyFatPct,
          displayValue: recGoals.bodyFatPct,
          min: 0,
          max: 100,
          step: 0.1,
          allowDecimal: true,
          optional: true,
          hideClearButton: true,
          recommendedValue: recGoals.bodyFatPct,
          recommendedRange: healthyFatRange,
        };
      case 'goalWaist':
        return {
          key: 'goalWaist',
          label: '目标腰围',
          unit: 'cm',
          mode: 'keypad',
          value: profile.healthGoals?.targetWaistCm,
          displayValue: recGoals.waistCm,
          min: 30,
          max: 200,
          step: 0.5,
          allowDecimal: true,
          optional: true,
          hideClearButton: true,
          recommendedValue: recGoals.waistCm,
        };
      case 'goalCal':
        return {
          key: 'goalCal',
          label: '每日热量目标',
          unit: 'kcal',
          mode: 'keypad',
          value: profile.healthGoals?.targetCalories,
          displayValue: recGoals.calories,
          min: 300,
          max: 6000,
          step: 50,
          allowDecimal: false,
          optional: true,
          hideClearButton: true,
          recommendedValue: recGoals.calories,
        };
      case 'goalWater':
        return {
          key: 'goalWater',
          label: '每日饮水目标',
          unit: 'ml',
          mode: 'keypad',
          value: profile.healthGoals?.targetWaterMl,
          displayValue: recGoals.waterMl,
          min: 200,
          max: 6000,
          step: 100,
          allowDecimal: false,
          optional: true,
          hideClearButton: true,
          recommendedValue: recGoals.waterMl,
        };
      case 'goalSleep':
        return {
          key: 'goalSleep',
          label: '每日睡眠目标',
          unit: 'h',
          mode: 'keypad',
          value: profile.healthGoals?.targetSleepHours,
          displayValue: recGoals.sleepHours,
          min: 4,
          max: 16,
          step: 0.5,
          allowDecimal: true,
          optional: true,
          hideClearButton: true,
          recommendedValue: recGoals.sleepHours,
        };
      default:
        return null;
    }
  })();

  const handleConfirmMetric = (val: number | undefined) => {
    switch (activeMetricKey) {
      case 'age':
        applyAgeWithBirthLink(val);
        break;
      case 'height':
        patchProfile({ heightCm: val });
        break;
      case 'weight':
        patchProfile({ weightKg: val });
        break;
      case 'bodyFat':
        patchProfile({ bodyFatPct: val });
        break;
      case 'waist':
        patchProfile({ waistCm: val });
        break;
      case 'goalWeight':
        patchGoals({
          targetWeightKg: isSameAsGoalStandard(val, recGoals.weightKg) ? undefined : val,
        });
        break;
      case 'goalFat':
        patchGoals({
          targetBodyFatPct: isSameAsGoalStandard(val, recGoals.bodyFatPct) ? undefined : val,
        });
        break;
      case 'goalWaist':
        patchGoals({
          targetWaistCm: isSameAsGoalStandard(val, recGoals.waistCm) ? undefined : val,
        });
        break;
      case 'goalCal':
        patchGoals({
          targetCalories: isSameAsGoalStandard(val, recGoals.calories) ? undefined : val,
        });
        break;
      case 'goalWater':
        patchGoals({
          targetWaterMl: isSameAsGoalStandard(val, recGoals.waterMl) ? undefined : val,
        });
        break;
      case 'goalSleep':
        patchGoals({
          targetSleepHours: isSameAsGoalStandard(val, recGoals.sleepHours) ? undefined : val,
        });
        break;
    }
  };

  return (
    <div className="space-y-3.5 relative">
      {/* 1. 国家（仅中国、美国、英国、日本、韩国） */}
      <section className="t-card p-4 space-y-3">
        <div className="flex items-center justify-between text-xs gap-2">
          <span className="font-bold flex items-center gap-1.5 shrink-0">
            <CountryBadgeIcon className="w-4 h-4 shrink-0" style={{ color: 'var(--t-protein)' }} /> 国家
          </span>
          <span
            className="inline-flex items-center tabular-nums font-bold t-pill-soft px-2.5 py-0.5 rounded-full text-[11px] whitespace-nowrap shrink-0"
            aria-label={formattedDateTime}
          >
            {Array.from(formattedDateTime).map((ch, idx) =>
              ch >= '0' && ch <= '9' ? (
                <span key={idx} className="inline-grid place-items-center">
                  <span aria-hidden="true" className="col-start-1 row-start-1 invisible select-none">
                    8
                  </span>
                  <span aria-hidden="true" className="col-start-1 row-start-1 invisible select-none">
                    0
                  </span>
                  <span aria-hidden="true" className="col-start-1 row-start-1 invisible select-none">
                    4
                  </span>
                  <span className="col-start-1 row-start-1">{ch}</span>
                </span>
              ) : (
                <span key={idx} className="inline-block">
                  {ch === ' ' ? '\u00A0' : ch}
                </span>
              )
            )}
          </span>
        </div>

        <SegmentedControl
          options={COUNTRY_STANDARDS.map((c) => ({
            value: c.code as CountryCode,
            label: c.name,
          }))}
          value={profile.countryCode}
          onChange={(code) => patchProfile({ countryCode: code })}
          surface="muted"
          fullWidth
          radiusClass="rounded-full"
          thumbRadiusClass="rounded-full"
          className="p-0 overflow-hidden"
          itemClassName="py-2 text-xs font-bold"
          inactiveClassName="opacity-65 hover:opacity-100"
          ariaLabel="国家选择"
        />

        {/* 精简版国家标准信息条（带出版年份，所有 9 种界面架构下完整展示不截断） */}
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 text-[10px]">
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 min-w-0">
            <span
              className="px-2 py-0.5 rounded-full font-bold shrink-0"
              style={{
                backgroundColor: ageStd.isMinor ? 'var(--t-water-soft)' : 'var(--t-accent-soft)',
                color: ageStd.isMinor ? 'var(--t-water-soft-text)' : 'var(--t-accent-soft-text)',
              }}
            >
              {ageStd.stageLabel}
            </span>
            <span className="opacity-65 whitespace-nowrap">{ageStd.guidelineTitle}</span>
          </div>

          {hasAge && (
            <button
              type="button"
              onClick={() => setCountryMealsOpen((v) => !v)}
              className="shrink-0 inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full t-card-muted font-semibold opacity-80 active:scale-95 transition"
            >
              <span>用餐参考</span>
              <ChevronDown className={`w-3 h-3 transition ${countryMealsOpen ? 'rotate-180' : ''}`} />
            </button>
          )}
        </div>

        {/* 5 时段用餐时间与稳糖碳水上限（默认折叠精简版面，点击「用餐参考」展开） */}
        {hasAge && countryMealsOpen && (
          <div className="grid grid-cols-6 gap-1.5 text-center tabular-nums text-[10px]">
            {mealCarbBudgets.map((m, idx) => (
              <div
                key={m.meal}
                className={`t-card-muted py-1.5 px-1.5 ${idx < 3 ? 'col-span-2' : 'col-span-3'}`}
              >
                <div className="font-bold">{m.label}</div>
                <div className="opacity-60 text-[10px] mt-0.5 whitespace-nowrap">{m.timeRange}</div>
                <div
                  className="font-bold mt-0.5 text-[10px] whitespace-nowrap"
                  style={{ color: 'var(--t-carbs)' }}
                >
                  碳水 ≤{m.maxSafeG}g
                </div>
              </div>
            ))}
          </div>
        )}

        {/* AI 大模型自动核验当前国家最新权威医学/营养标准（仅展示每日定时复盘缓存结果） */}
        {hasAiApi && aiCheck && (
          <div className="t-card-muted p-3 space-y-2 text-[11px]">
            <button
              type="button"
              onClick={() => setAiCheckExpanded((v) => !v)}
              className="w-full flex items-center justify-between gap-2 font-bold text-left"
            >
              <span className="flex items-center gap-1.5 min-w-0">
                <Shield className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--t-protein)' }} />
                <span className="truncate">AI 标准核验 · {aiCheck.headline}</span>
              </span>
              <ChevronDown
                className={`w-3.5 h-3.5 shrink-0 opacity-65 transition ${aiCheckExpanded ? 'rotate-180' : ''}`}
              />
            </button>

            <div className="text-[11px] leading-relaxed" style={{ color: 'var(--t-text-secondary)' }}>
              {aiCheck.summary}
            </div>
            {aiCheckExpanded && aiCheck.items.length > 0 && (
              <div className="space-y-1.5 pt-1">
                {aiCheck.items.map((it, i) => (
                  <div key={i} className="t-card px-2.5 py-1.5 space-y-0.5 text-[10px]">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold">{it.metric}</span>
                      <span
                        className="px-1.5 py-0.5 rounded-full font-bold shrink-0"
                        style={{
                          backgroundColor:
                            it.verdict === '建议留意'
                              ? 'var(--t-danger-soft)'
                              : 'var(--t-accent-soft)',
                          color:
                            it.verdict === '建议留意'
                              ? 'var(--t-danger)'
                              : 'var(--t-accent-soft-text)',
                        }}
                      >
                        {it.verdict}
                      </span>
                    </div>
                    <div style={{ color: 'var(--t-text-secondary)' }}>{it.note}</div>
                  </div>
                ))}
              </div>
            )}
            <div className="text-[10px] opacity-60 leading-snug">
              {aiCheck.modelName} · {aiCheck.checkedAt}
            </div>
          </div>
        )}
      </section>

      {/* 2. 健康档案（合并身体基线与健康目标，使用专属证卡图标，与所有折叠项互斥单展开） */}
      <section className="t-card overflow-hidden">
        <button
          type="button"
          onClick={() => togglePanel('bodyGoals')}
          className="w-full px-4 py-3 flex items-center justify-between gap-2 text-xs font-bold"
        >
          <span className="flex items-center gap-1.5 min-w-0">
            <HealthProfileIcon className="w-4 h-4 shrink-0" style={{ color: 'var(--t-accent)' }} />
            <span className="truncate">健康档案</span>
          </span>
          <span className="flex items-center gap-1.5 shrink-0">
            {bmi ? (
              <span
                className="text-[11px] font-extrabold tabular-nums px-2 py-0.5 rounded-full"
                style={{
                  backgroundColor: bmi.isHealthy ? 'var(--t-accent-soft)' : 'var(--t-danger-soft)',
                  color: bmi.isHealthy ? 'var(--t-accent-soft-text)' : 'var(--t-danger)',
                }}
              >
                BMI {bmi.value} · {bmi.status}
              </span>
            ) : (
              <span className="text-[11px] font-semibold tabular-nums px-2 py-0.5 rounded-full t-card-muted opacity-60">
                BMI --
              </span>
            )}
            <ChevronDown
              className={`w-4 h-4 opacity-60 transition ${bodyGoalsOpen ? 'rotate-180' : ''}`}
            />
          </span>
        </button>

        {bodyGoalsOpen && (
          <div ref={bodyGoalsBodyRef} className="px-4 pb-4 space-y-4">
            {/* 身体基线 */}
            <div className="space-y-3">
              <div className="text-[11px] font-bold opacity-65 flex items-center gap-1.5">
                <BodyBaselineIcon className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--t-water)' }} />
                身体基线
              </div>

              <div className="grid grid-cols-3 gap-2 tabular-nums">
                {/* 性别：液态玻璃左右流畅滑动分段胶囊 */}
                <div className="block">
                  <span className="text-[10px] opacity-55 block mb-1">性别</span>
                  <SegmentedControl<Gender>
                    options={[
                      { value: 'male', label: '男' },
                      { value: 'female', label: '女' },
                    ]}
                    value={profile.gender}
                    onChange={(gender) => patchProfile({ gender })}
                    surface="input"
                    fullWidth
                    radiusClass="rounded-xl"
                    thumbRadiusClass="rounded-lg"
                    className="p-0.5 gap-1"
                    itemClassName="py-1.5 text-xs font-bold"
                    inactiveClassName="opacity-60 hover:opacity-100"
                    ariaLabel="性别"
                  />
                </div>

                <button
                  type="button"
                  onClick={() => setActiveMetricKey('age')}
                  className="block text-left group"
                >
                  <span className="text-[10px] opacity-55 block mb-1">年龄</span>
                  <div className="w-full t-input rounded-xl px-2.5 py-2 text-xs font-bold flex items-center justify-between active:scale-[0.98] transition">
                    <span className={profile.age !== undefined ? '' : 'opacity-45 font-normal'}>
                      {profile.age !== undefined ? profile.age : '--'}
                    </span>
                    <span className="text-[10px] opacity-45 font-normal">岁</span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveMetricKey('height')}
                  className="block text-left group"
                >
                  <span className="text-[10px] opacity-55 block mb-1">身高</span>
                  <div className="w-full t-input rounded-xl px-2.5 py-2 text-xs font-bold flex items-center justify-between active:scale-[0.98] transition">
                    <span className={profile.heightCm !== undefined ? '' : 'opacity-45 font-normal'}>
                      {profile.heightCm !== undefined ? profile.heightCm : '--'}
                    </span>
                    <span className="text-[10px] opacity-45 font-normal shrink-0">cm</span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveMetricKey('weight')}
                  className="block text-left group"
                >
                  <span className="text-[10px] opacity-55 block mb-1">体重</span>
                  <div className="w-full t-input rounded-xl px-2.5 py-2 text-xs font-bold flex items-center justify-between active:scale-[0.98] transition">
                    <span className={profile.weightKg !== undefined ? '' : 'opacity-45 font-normal'}>
                      {profile.weightKg !== undefined ? profile.weightKg : '--'}
                    </span>
                    <span className="text-[10px] opacity-45 font-normal shrink-0">kg</span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveMetricKey('bodyFat')}
                  className="block text-left group"
                >
                  <span className="text-[10px] opacity-55 block mb-1">体脂</span>
                  <div className="w-full t-input rounded-xl px-2.5 py-2 text-xs font-bold flex items-center justify-between active:scale-[0.98] transition">
                    <span className={profile.bodyFatPct !== undefined ? '' : 'opacity-45 font-normal'}>
                      {profile.bodyFatPct !== undefined ? profile.bodyFatPct : '--'}
                    </span>
                    <span className="text-[10px] opacity-45 font-normal shrink-0">%</span>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveMetricKey('waist')}
                  className="block text-left group"
                >
                  <span className="text-[10px] opacity-55 block mb-1">腰围</span>
                  <div className="w-full t-input rounded-xl px-2.5 py-2 text-xs font-bold flex items-center justify-between active:scale-[0.98] transition">
                    <span className={profile.waistCm !== undefined ? '' : 'opacity-45 font-normal'}>
                      {profile.waistCm !== undefined ? profile.waistCm : '--'}
                    </span>
                    <span className="text-[10px] opacity-45 font-normal shrink-0">cm</span>
                  </div>
                </button>
              </div>

              {/* 出生日期 */}
              <button
                type="button"
                onClick={() => setBirthPickerOpen(true)}
                className="w-full flex items-center justify-between gap-2 t-card-muted px-3 py-2.5 text-xs active:scale-[0.99] transition"
              >
                <span className="flex items-center gap-1.5 font-semibold shrink-0">
                  <Calendar className="w-3.5 h-3.5 opacity-60 shrink-0" />
                  出生日期
                </span>
                <span className="inline-flex items-center gap-1 font-bold tabular-nums min-w-0 truncate">
                  <span className={profile.birthDate ? '' : 'opacity-50 font-normal'}>
                    {formattedBirthDisplay}
                  </span>
                  <ChevronDown className="w-3.5 h-3.5 opacity-55 shrink-0" />
                </span>
              </button>
            </div>

            {/* 健康目标 */}
            <div className="pt-3 space-y-3" style={{ borderTop: '1px solid var(--t-border)' }}>
              <div className="flex items-center justify-between text-[11px]">
                <span className="font-bold opacity-65 flex items-center gap-1.5">
                  <HealthGoalIcon className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--t-protein)' }} />
                  健康目标
                </span>
                {hasCustomHealthGoals && (
                  <button
                    type="button"
                    onClick={() => patchProfile({ healthGoals: undefined })}
                    className="text-[10px] opacity-65 hover:opacity-100 inline-flex items-center gap-0.5"
                  >
                    <RotateCcw className="w-3 h-3" /> 恢复国标
                  </button>
                )}
              </div>

              <div className="grid grid-cols-3 gap-2 tabular-nums">
                {(
                  [
                    {
                      key: 'goalWeight' as const,
                      label: '目标体重',
                      unit: 'kg',
                      val: profile.healthGoals?.targetWeightKg,
                      placeholder:
                        recGoals.weightKg !== undefined ? String(recGoals.weightKg) : '--',
                    },
                    {
                      key: 'goalFat' as const,
                      label: '目标体脂',
                      unit: '%',
                      val: profile.healthGoals?.targetBodyFatPct,
                      placeholder: String(recGoals.bodyFatPct),
                    },
                    {
                      key: 'goalWaist' as const,
                      label: '目标腰围',
                      unit: 'cm',
                      val: profile.healthGoals?.targetWaistCm,
                      placeholder: String(recGoals.waistCm),
                    },
                    {
                      key: 'goalCal' as const,
                      label: '每日热量',
                      unit: 'kcal',
                      val: profile.healthGoals?.targetCalories,
                      placeholder: String(recGoals.calories),
                    },
                    {
                      key: 'goalWater' as const,
                      label: '每日饮水',
                      unit: 'ml',
                      val: profile.healthGoals?.targetWaterMl,
                      placeholder: String(recGoals.waterMl),
                    },
                    {
                      key: 'goalSleep' as const,
                      label: '每日睡眠',
                      unit: 'h',
                      val: profile.healthGoals?.targetSleepHours,
                      placeholder: String(recGoals.sleepHours),
                    },
                  ]
                ).map((item) => {
                  const displayText =
                    item.val !== undefined ? String(item.val) : item.placeholder;
                  return (
                    <button
                      key={item.key}
                      type="button"
                      onClick={() => setActiveMetricKey(item.key)}
                      className="block text-left"
                    >
                      <span className="text-[10px] opacity-55 block mb-1">{item.label}</span>
                      <div className="w-full t-input rounded-xl px-2.5 py-2 text-xs font-bold flex items-center justify-between active:scale-[0.98] transition">
                        <span className={displayText === '--' ? 'opacity-45 font-normal' : ''}>
                          {displayText}
                        </span>
                        <span className="text-[10px] opacity-45 font-normal shrink-0">{item.unit}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* 3. 界面架构 / 配色方案 / 文字风格 / 键盘尺寸（单展开手风琴，展开其一自动收回其他） */}
      <div className="t-card py-1 overflow-hidden">
        {/* 界面架构 */}
        <div>
          <button
            type="button"
            onClick={() => toggleDesign('layout')}
            className="w-full px-4 py-3 flex items-center justify-between text-xs font-bold"
          >
            <span className="flex items-center gap-1.5">
              <LayoutArchIcon className="w-4 h-4 shrink-0" style={{ color: 'var(--t-accent)' }} /> 界面架构
            </span>
            <span className="flex items-center gap-1.5 font-normal opacity-70">
              <span>{currentLayoutMeta.name}</span>
              <ChevronDown
                className={`w-4 h-4 transition ${openDesign === 'layout' ? 'rotate-180' : ''}`}
              />
            </span>
          </button>
          {openDesign === 'layout' && (
            <div ref={layoutBodyRef} className="px-4 pb-3.5 grid grid-cols-3 gap-2">
              {UI_LAYOUTS.map((l) => {
                const active = profile.layoutId === l.id;
                return (
                  <button
                    key={l.id}
                    type="button"
                    onClick={() => {
                      preserveLayoutOpenOnce = true;
                      window.setTimeout(() => {
                        preserveLayoutOpenOnce = false;
                      }, 400);
                      patchProfile({ layoutId: l.id });
                    }}
                    className="p-2.5 rounded-2xl flex flex-col items-center text-center gap-1 transition active:scale-95"
                    style={{
                      backgroundColor: active ? 'var(--t-accent-soft)' : 'var(--t-card-muted)',
                      border: active ? '1.5px solid var(--t-accent)' : '1px solid transparent',
                    }}
                  >
                    <LayoutMiniGlyph id={l.id} />
                    <div className="text-[11px] font-bold">{l.name}</div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* 配色方案 */}
        <div>
          <button
            type="button"
            onClick={() => toggleDesign('theme')}
            className="w-full px-4 py-3 flex items-center justify-between text-xs font-bold"
          >
            <span className="flex items-center gap-1.5">
              <ColorPaletteIcon className="w-4 h-4 shrink-0" style={{ color: 'var(--t-fat)' }} /> 配色方案
            </span>
            <span className="flex items-center gap-1.5 font-normal opacity-70">
              <span className="inline-flex items-center gap-0.5">
                {currentThemeMeta.swatches.map((hex, i) => (
                  <span
                    key={i}
                    className="w-2.5 h-2.5 rounded-full"
                    style={{
                      backgroundColor: hex,
                      border: currentThemeMeta.isDark
                        ? '1px solid rgba(255,255,255,0.26)'
                        : '1px solid rgba(0,0,0,0.12)',
                    }}
                  />
                ))}
              </span>
              <span>{currentThemeMeta.name}</span>
              <ChevronDown
                className={`w-4 h-4 transition ${openDesign === 'theme' ? 'rotate-180' : ''}`}
              />
            </span>
          </button>
          {openDesign === 'theme' && (
            <div ref={themeBodyRef} className="px-4 pb-3.5 grid grid-cols-2 gap-2">
              {COLOR_THEMES.map((t) => {
                const active = profile.colorThemeId === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => patchProfile({ colorThemeId: t.id as ColorThemeId })}
                    className="px-3 py-2.5 rounded-2xl flex items-center justify-between transition active:scale-[0.98]"
                    style={{
                      backgroundColor: t.vars.pageBg,
                      backgroundImage: t.vars.pageMesh,
                      color: t.vars.textPrimary,
                      border: active
                        ? `2px solid ${t.vars.accent}`
                        : `1px solid ${t.isDark ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.08)'}`,
                      boxShadow: active
                        ? `0 0 0 2px color-mix(in srgb, ${t.vars.accent} 24%, transparent)`
                        : undefined,
                    }}
                  >
                    <span className="text-xs font-bold">{t.name}</span>
                    <div className="flex items-center gap-1">
                      {t.swatches.map((hex, i) => (
                        <span
                          key={i}
                          className="w-3.5 h-3.5 rounded-full"
                          style={{
                            backgroundColor: hex,
                            border: t.isDark
                              ? '1px solid rgba(255,255,255,0.26)'
                              : '1px solid rgba(0,0,0,0.12)',
                          }}
                        />
                      ))}
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* 文字风格 */}
        <div>
          <button
            type="button"
            onClick={() => toggleDesign('font')}
            className="w-full px-4 py-3 flex items-center justify-between text-xs font-bold"
          >
            <span className="flex items-center gap-1.5">
              <FontStyleIcon className="w-4 h-4 shrink-0" style={{ color: 'var(--t-carbs)' }} /> 文字风格
            </span>
            <span className="flex items-center gap-1.5 font-normal opacity-70">
              <span style={{ fontFamily: currentFontMeta.fontFamily }}>{currentFontMeta.name}</span>
              <ChevronDown
                className={`w-4 h-4 transition ${openDesign === 'font' ? 'rotate-180' : ''}`}
              />
            </span>
          </button>
          {openDesign === 'font' && (
            <div ref={fontBodyRef} className="px-4 pb-3.5 grid grid-cols-3 gap-2">
              {FONT_STYLES.map((f) => {
                const active = profile.fontStyleId === f.id;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => patchProfile({ fontStyleId: f.id as FontStyleId })}
                    className="py-2.5 px-2 rounded-2xl text-center transition active:scale-95"
                    style={{
                      fontFamily: f.fontFamily,
                      backgroundColor: active ? 'var(--t-accent)' : 'var(--t-card-muted)',
                      color: active ? 'var(--t-accent-fg)' : 'var(--t-text-primary)',
                    }}
                  >
                    <div className="text-xs font-bold">{f.name}</div>
                    <div className="text-[10px] opacity-75 mt-0.5">{f.sample}</div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* 键盘尺寸（仅自定义键盘整体大小与清除候选词频缓存） */}
        <div>
          <button
            type="button"
            onClick={() => toggleDesign('keyboard')}
            className="w-full px-4 py-3 flex items-center justify-between text-xs font-bold"
          >
            <span className="flex items-center gap-1.5">
              <KeyboardSizeIcon className="w-4 h-4 shrink-0" style={{ color: 'var(--t-protein)' }} /> 键盘尺寸
            </span>
            <span className="flex items-center gap-1.5 font-normal opacity-70 tabular-nums">
              <span>{keyboardScale}%</span>
              <ChevronDown
                className={`w-4 h-4 transition ${openDesign === 'keyboard' ? 'rotate-180' : ''}`}
              />
            </span>
          </button>
          {openDesign === 'keyboard' && (
            <div ref={keyboardBodyRef} className="px-4 pb-3.5 space-y-3">
              <div className="t-card-muted p-3 space-y-2.5 text-xs tabular-nums">
                <div className="flex items-center gap-2.5">
                  <span className="w-16 shrink-0 font-semibold opacity-75">键盘大小</span>
                  <input
                    type="range"
                    min={80}
                    max={125}
                    step={5}
                    value={keyboardScale}
                    onChange={(e) =>
                      setKeyboardPrefs({ keyboardScale: Number(e.target.value) })
                    }
                    className="flex-1 h-1.5 rounded-full cursor-pointer"
                    style={{ accentColor: 'var(--t-accent)' }}
                  />
                  <span className="w-10 text-right font-bold">{keyboardScale}%</span>
                </div>

                {/* 实时按键大小预览 */}
                <div className="pt-1.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1">
                    {['Q', 'W', 'E', '1', '2'].map((sample) => {
                      const kb = getEffectiveKeyboardScaleFactor(keyboardScale);
                      const h = Math.round(Math.max(30, Math.min(54, 40 * kb)));
                      const w = Math.round(Math.max(26, Math.min(44, 32 * kb)));
                      const fs = Number(Math.max(13, Math.min(22, 18 * kb)).toFixed(1));
                      return (
                        <span
                          key={sample}
                          style={{
                            width: `${w}px`,
                            height: `${h}px`,
                            fontSize: `${fs}px`,
                            borderRadius: `${Math.round(Math.max(6, Math.min(10, 7 * kb)))}px`,
                          }}
                          className="ime-key font-semibold inline-flex items-center justify-center"
                        >
                          {sample}
                        </span>
                      );
                    })}
                  </div>
                  <button
                    type="button"
                    onClick={resetKeyboardPrefs}
                    className="text-[11px] font-semibold px-2.5 py-1 rounded-xl t-card shrink-0"
                    style={{ color: 'var(--t-accent)' }}
                  >
                    恢复默认
                  </button>
                </div>

                {/* 清除输入法词频缓存（恢复默认候选排序） */}
                <div
                  className="pt-2 flex items-center justify-between gap-2 text-[11px]"
                  style={{ borderTop: '1px solid var(--t-border)' }}
                >
                  <span className="opacity-70 truncate">
                    {imeCacheTip ?? `候选词频记忆：${getImeCacheCount()} 项`}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      clearImeCandidateCache();
                      setImeCacheTip('已清除词频缓存');
                      window.setTimeout(() => setImeCacheTip(null), 2200);
                    }}
                    className="px-2.5 py-1 rounded-xl t-card font-semibold inline-flex items-center gap-1 shrink-0"
                  >
                    <Trash2 className="w-3 h-3" /> 清缓存
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 6. 折叠高级配置（多模态AI配置 + 数据备份，无黑线分隔） */}
      <div ref={aiSectionRef} className="t-card py-1 overflow-hidden">
        {/* 多模态AI配置 */}
        <div>
          <button
            type="button"
            onClick={() => toggleDrawer('ai')}
            className="w-full px-4 py-3 flex items-center justify-between text-xs font-bold"
          >
            <span className="flex items-center gap-1.5">
              <MultimodalAiIcon className="w-4 h-4 shrink-0" style={{ color: 'var(--t-accent)' }} /> 多模态AI配置
            </span>
            <span className="flex items-center gap-1 font-normal opacity-60">
              {activeModel ? activeModel.name : null}
              <ChevronDown className={`w-4 h-4 transition ${openDrawer === 'ai' ? 'rotate-180' : ''}`} />
            </span>
          </button>

          {openDrawer === 'ai' && (
            <div ref={aiBodyRef} className="px-4 pb-4 space-y-3">
              {profile.visionSettings.models.length > 0 && (
              <div className="space-y-2">
                {profile.visionSettings.models.map((m) => {
                  const isActive = m.id === profile.visionSettings.activeModelId;
                  const isExpanded = m.id === expandedModelId;
                  return (
                    <div
                      key={m.id}
                      className="t-card-muted p-3 space-y-2"
                      style={{
                        border: isActive ? '1.5px solid var(--t-accent)' : '1px solid transparent',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => handleToggleModelExpand(m)}
                          className="flex items-center gap-1.5 text-xs font-bold text-left min-w-0 flex-1"
                        >
                          <span className="truncate">{m.name}</span>
                          <ChevronDown
                            className={`w-3.5 h-3.5 opacity-45 shrink-0 transition ${
                              isExpanded ? 'rotate-180' : ''
                            }`}
                          />
                        </button>

                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => handleToggleModelActive(m.id)}
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold transition active:scale-95 ${
                              isActive ? 't-card' : 't-btn-accent'
                            }`}
                            style={isActive ? { color: 'var(--t-danger)' } : undefined}
                          >
                            {isActive ? '停用' : '启用'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDeleteModel(m)}
                            className="p-1 opacity-45 hover:opacity-100"
                            style={{ color: 'var(--t-danger)' }}
                            aria-label="删除模型"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {isExpanded && (() => {
                        const draft = editingDraft ?? createModelEditDraft(m);
                        const keyLocked = isSavedApiKeyLocked(m.apiKey);
                        const isDirty = hasModelDraftChanges(m, draft);
                        const canSave = canSaveModelDraft(m, draft);
                        return (
                          <div className="space-y-2 pt-1">
                            <div className="space-y-1">
                              <div className="flex items-center justify-between text-[10px]">
                                <span className="opacity-55">BaseURL</span>
                                <span className="px-1.5 py-0.5 rounded-md t-pill-soft font-bold text-[10px]">
                                  OpenAI
                                </span>
                              </div>
                              <input
                                value={draft.endpoint}
                                onChange={(e) =>
                                  setEditingDraft({ ...draft, endpoint: e.target.value })
                                }
                                placeholder="BaseURL"
                                className="w-full t-input rounded-xl px-2.5 py-1.5 text-[11px] font-mono"
                              />
                            </div>
                            <div className="grid grid-cols-2 gap-1.5">
                              <input
                                value={draft.model}
                                onChange={(e) =>
                                  setEditingDraft({ ...draft, model: e.target.value })
                                }
                                placeholder="模型 ID"
                                className="t-input rounded-xl px-2.5 py-1.5 text-[11px] font-mono"
                              />
                              {keyLocked ? (
                                <div
                                  className="t-input rounded-xl px-2.5 py-1.5 text-[11px] font-mono flex items-center justify-between gap-1.5 select-none opacity-70 cursor-not-allowed"
                                  style={{ WebkitUserSelect: 'none', userSelect: 'none' }}
                                  draggable={false}
                                  onCopy={(e) => e.preventDefault()}
                                  onCut={(e) => e.preventDefault()}
                                  onContextMenu={(e) => e.preventDefault()}
                                  aria-label="API Key"
                                >
                                  <span className="tracking-widest truncate">••••••••</span>
                                  <Lock className="w-3 h-3 shrink-0 opacity-60" />
                                </div>
                              ) : (
                                <input
                                  type="password"
                                  value={draft.apiKey}
                                  onChange={(e) =>
                                    setEditingDraft({ ...draft, apiKey: e.target.value })
                                  }
                                  placeholder="API Key"
                                  autoComplete="new-password"
                                  className="t-input rounded-xl px-2.5 py-1.5 text-[11px] font-mono"
                                />
                              )}
                            </div>
                            {isDirty && (
                              <div className="grid grid-cols-2 gap-2 pt-0.5">
                                <button
                                  type="button"
                                  onClick={() => setEditingDraft(createModelEditDraft(m))}
                                  className="py-1.5 rounded-xl t-card text-xs font-bold active:scale-95 transition"
                                >
                                  取消
                                </button>
                                <button
                                  type="button"
                                  disabled={!canSave}
                                  onClick={() => handleSaveModelDraft(m)}
                                  className="py-1.5 rounded-xl t-btn-accent text-xs font-bold active:scale-95 transition disabled:opacity-40"
                                >
                                  保存
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })()}
                    </div>
                  );
                })}
              </div>
              )}

              {/* 添加多模态模型 */}
              {!addingModel ? (
                <button
                  type="button"
                  onClick={() => {
                    setExpandedModelId(null);
                    setEditingDraft(null);
                    setAddingModel(true);
                  }}
                  className="w-full py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1"
                  style={{ border: '1px dashed var(--t-border)' }}
                >
                  <Plus className="w-3.5 h-3.5" /> 添加多模态模型
                </button>
              ) : (
                <div ref={addModelCardRef} className="t-card p-3 space-y-2 scroll-mb-6">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold">添加多模态模型</span>
                    <span className="px-2 py-0.5 rounded-full t-pill-soft text-[10px] font-bold">
                      DeepSeek
                    </span>
                  </div>
                  <input
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="显示名称"
                    className="w-full t-input rounded-xl px-2.5 py-1.5 text-xs"
                  />
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="opacity-55">BaseURL</span>
                      <span className="px-1.5 py-0.5 rounded-md t-pill-soft font-bold text-[10px]">
                        OpenAI
                      </span>
                    </div>
                    <input
                      value={newEndpoint}
                      onChange={(e) => setNewEndpoint(e.target.value)}
                      placeholder="BaseURL"
                      className="w-full t-input rounded-xl px-2.5 py-1.5 text-xs font-mono"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      value={newModelId}
                      onChange={(e) => setNewModelId(e.target.value)}
                      placeholder="模型 ID"
                      className="t-input rounded-xl px-2.5 py-1.5 text-xs font-mono"
                    />
                    <input
                      type="password"
                      value={newKey}
                      onChange={(e) => setNewKey(e.target.value)}
                      placeholder="API Key"
                      autoComplete="new-password"
                      className="t-input rounded-xl px-2.5 py-1.5 text-xs font-mono"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={resetAddModelForm}
                      className="py-1.5 rounded-xl t-card-muted text-xs font-bold active:scale-95 transition"
                    >
                      取消
                    </button>
                    <button
                      type="button"
                      disabled={!canCreateModel}
                      onClick={handleCreateCustomModel}
                      className="py-1.5 rounded-xl t-btn-accent text-xs font-bold active:scale-95 transition disabled:opacity-40"
                    >
                      保存启用
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {/* 蓝牙体脂秤 */}
        {onOpenBleScaleModal && (
          <div>
            <button
              type="button"
              onClick={onOpenBleScaleModal}
              className="w-full px-4 py-3 flex items-center justify-between text-xs font-bold"
            >
              <span className="flex items-center gap-1.5">
                <Bluetooth className="w-4 h-4 shrink-0" style={{ color: 'var(--t-protein)' }} /> 蓝牙体脂秤
              </span>
              <span className="text-[11px] font-semibold opacity-60 truncate max-w-[140px]">
                {profile.bleScaleSettings?.pairedDeviceBrand ||
                  profile.bleScaleSettings?.pairedDeviceName ||
                  (profile.bleScaleSettings?.pairedDeviceId ? '已绑定' : '未绑定')}
              </span>
            </button>
          </div>
        )}

        {/* 数据备份（仅保留 JSON 备份与导入） */}
        <div>
          <button
            type="button"
            onClick={() => toggleDrawer('data')}
            className="w-full px-4 py-3 flex items-center justify-between text-xs font-bold"
          >
            <span className="flex items-center gap-1.5">
              <DataBackupIcon className="w-4 h-4 shrink-0" style={{ color: 'var(--t-water)' }} /> 数据备份
            </span>
            <ChevronDown className={`w-4 h-4 opacity-60 transition ${openDrawer === 'data' ? 'rotate-180' : ''}`} />
          </button>
          {openDrawer === 'data' && (
            <div ref={dataBodyRef} className="px-4 pb-4 space-y-2">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => exportStateAsJson(state)}
                  className="py-2.5 rounded-xl t-card-muted text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" /> 备份 JSON
                </button>
                <button
                  type="button"
                  onClick={() => importJsonRef.current?.click()}
                  className="py-2.5 rounded-xl t-card-muted text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <Upload className="w-3.5 h-3.5" /> 导入 JSON
                </button>
              </div>

              <input
                ref={importJsonRef}
                type="file"
                accept="application/json"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleImportJson(f);
                  e.target.value = '';
                }}
              />

              <button
                type="button"
                onClick={() => setResetConfirmOpen(true)}
                className="w-full py-2 rounded-xl t-card-muted text-xs font-bold flex items-center justify-center gap-1 active:scale-[0.98] transition"
                style={{ color: 'var(--t-danger)' }}
              >
                <Trash2 className="w-3.5 h-3.5" /> 清空数据
              </button>
            </div>
          )}
        </div>
      </div>
      <BirthDatePickerModal
        isOpen={birthPickerOpen}
        value={profile.birthDate}
        todayStr={clock.dateStr}
        fallbackAge={profile.age}
        onConfirm={(val) => {
          if (!val) {
            // 清空出生日期时同步清空年龄
            patchProfile({ birthDate: undefined, age: undefined });
            return;
          }
          const autoAge = calculateAgeFromBirthDate(val, clock.dateStr);
          patchProfile({ birthDate: val, age: autoAge });
        }}
        onClose={() => setBirthPickerOpen(false)}
      />
      <MetricInputModal
        config={activeMetricConfig}
        onConfirm={handleConfirmMetric}
        onClose={() => setActiveMetricKey(null)}
      />

      {/* 应用风格液态玻璃弹窗：删除已配置大模型二次确认（蒙层点击无响应） */}
      <GestureDialog
        isOpen={Boolean(pendingDeleteModel)}
        onCancel={() => setPendingDeleteModel(null)}
        backLayerKey="settings-delete-model-dialog"
      >
        {pendingDeleteModel && (
          <>
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="w-8 h-8 rounded-2xl flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: 'var(--t-danger-soft)',
                  color: 'var(--t-danger)',
                }}
              >
                <Trash2 className="w-4 h-4" />
              </span>
              <h3 className="text-[15px] font-bold truncate">
                删除「{pendingDeleteModel.name}」？
              </h3>
            </div>

            <p
              className="text-xs leading-relaxed"
              style={{ color: 'var(--t-text-secondary)' }}
            >
              删除后将移除该模型的接口与密钥配置。
            </p>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPendingDeleteModel(null)}
                className="py-2.5 rounded-2xl t-card-muted text-xs font-semibold active:scale-95 transition"
              >
                取消
              </button>
              <button
                type="button"
                onClick={() => {
                  const targetId = pendingDeleteModel.id;
                  setPendingDeleteModel(null);
                  handleDeleteModel(targetId);
                }}
                className="py-2.5 rounded-2xl text-xs font-bold active:scale-95 transition"
                style={{ backgroundColor: 'var(--t-danger)', color: 'var(--t-danger-fg)' }}
              >
                确认删除
              </button>
            </div>
          </>
        )}
      </GestureDialog>

      {/* 应用风格液态玻璃弹窗：清空数据确认（蒙层点击无响应） */}
      <GestureDialog
        isOpen={resetConfirmOpen}
        onCancel={() => setResetConfirmOpen(false)}
        backLayerKey="settings-reset-data-dialog"
      >
        <div className="flex items-center gap-2">
          <span
            className="w-8 h-8 rounded-2xl flex items-center justify-center shrink-0"
            style={{
              backgroundColor: 'var(--t-danger-soft)',
              color: 'var(--t-danger)',
            }}
          >
            <Trash2 className="w-4 h-4" />
          </span>
          <h3 className="text-[15px] font-bold">清空所有数据？</h3>
        </div>

        <p
          className="text-xs leading-relaxed"
          style={{ color: 'var(--t-text-secondary)' }}
        >
          将清空全部健康记录与身体档案，保留外观、键盘、AI模型与蓝牙体脂秤配置，操作不可恢复。
        </p>

        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            onClick={() => setResetConfirmOpen(false)}
            className="py-2.5 rounded-2xl t-card-muted text-xs font-semibold active:scale-95 transition"
          >
            取消
          </button>
          <button
            type="button"
            onClick={() => {
              setResetConfirmOpen(false);
              setActivePanel(null);
              onResetAllLogs();
            }}
            className="py-2.5 rounded-2xl text-xs font-bold active:scale-95 transition"
            style={{ backgroundColor: 'var(--t-danger)', color: 'var(--t-danger-fg)' }}
          >
            确认清空
          </button>
        </div>
      </GestureDialog>
    </div>
  );
});
SettingsTab.displayName = 'SettingsTab';
