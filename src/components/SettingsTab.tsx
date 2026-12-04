import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Calendar,
  Check,
  ChevronDown,
  Download,
  Loader2,
  Plus,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  AppState,
  ColorThemeId,
  CountryCode,
  FontStyleId,
  HealthGoals,
  LayoutId,
  UserProfile,
  VisionModelItem,
  VisionProviderType,
} from '../types/health';
import {
  calculateAgeFromBirthDate,
  calculateBmiAssessment,
  getRecommendedBodyGoals,
  MAX_SELECTABLE_AGE,
  syncBirthDateYearToAge,
} from '../utils/nutrition';
import { BirthDatePickerModal } from './BirthDatePickerModal';
import { MetricInputModal, type MetricFieldConfig } from './MetricInputModal';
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
  detectModelVisionSupport,
  probeModelVisionSupport,
} from '../services/visionService';
import {
  hasConfiguredAiModel,
  verifyCountryStandardsWithAI,
  type AiStandardCheckResult,
} from '../services/standardVerifierService';
import { createInitialState, exportStateAsJson } from '../services/storage';
import { COLOR_THEMES, FONT_STYLES, UI_LAYOUTS } from '../config/uiSchemes';
import {
  COUNTRY_STANDARDS,
  getCountryClockInfo,
  getCountryMealCarbBudgets,
  resolveCountryAgeStandard,
} from '../data/countries';

interface SettingsTabProps {
  state: AppState;
  autoFocusAi?: boolean;
  onConsumeAutoFocusAi?: () => void;
  onUpdateProfile: (profile: UserProfile) => void;
  onImportState: (nextState: AppState) => void;
  onResetAllLogs: () => void;
}

const LayoutMiniGlyph: React.FC<{ id: LayoutId }> = ({ id }) => {
  switch (id) {
    case 'aura_ring':
      return (
        <svg viewBox="0 0 56 34" className="w-11 h-6">
          <circle cx="28" cy="13" r="9" fill="none" stroke="currentColor" strokeOpacity="0.22" strokeWidth="2.5" />
          <circle cx="28" cy="13" r="9" fill="none" stroke="var(--t-protein)" strokeWidth="2.5" strokeDasharray="38 25" />
          <rect x="13" y="27" width="30" height="4.5" rx="2.2" fill="currentColor" opacity="0.22" />
        </svg>
      );
    case 'sand_bento':
      return (
        <svg viewBox="0 0 56 34" className="w-11 h-6">
          <rect x="4" y="2" width="48" height="4" rx="2" fill="currentColor" opacity="0.16" />
          <rect x="4" y="9" width="26" height="22" rx="4" fill="var(--t-protein)" opacity="0.3" />
          <rect x="33" y="9" width="19" height="9.5" rx="3" fill="currentColor" opacity="0.16" />
          <rect x="33" y="21.5" width="19" height="9.5" rx="3" fill="currentColor" opacity="0.16" />
        </svg>
      );
    case 'side_rail':
      return (
        <svg viewBox="0 0 56 34" className="w-11 h-6">
          <rect x="3" y="2" width="9" height="30" rx="3" fill="var(--t-protein)" opacity="0.35" />
          <rect x="16" y="2" width="36" height="10" rx="3" fill="currentColor" opacity="0.16" />
          <rect x="16" y="15" width="36" height="7" rx="2.5" fill="currentColor" opacity="0.14" />
          <rect x="16" y="25" width="36" height="7" rx="2.5" fill="currentColor" opacity="0.14" />
        </svg>
      );
    case 'top_deck':
      return (
        <svg viewBox="0 0 56 34" className="w-11 h-6">
          <rect x="4" y="2" width="48" height="6" rx="3" fill="var(--t-protein)" opacity="0.35" />
          <rect x="4" y="11" width="48" height="8" rx="2.5" fill="currentColor" opacity="0.16" />
          <rect x="4" y="22" width="15" height="10" rx="3" fill="currentColor" opacity="0.14" />
          <rect x="22" y="22" width="15" height="10" rx="3" fill="currentColor" opacity="0.14" />
          <rect x="40" y="22" width="12" height="10" rx="3" fill="currentColor" opacity="0.14" />
        </svg>
      );
    case 'mocha_ledger':
      return (
        <svg viewBox="0 0 56 34" className="w-11 h-6">
          <rect x="4" y="2" width="48" height="5" rx="2" fill="var(--t-protein)" opacity="0.3" />
          <rect x="4" y="10" width="48" height="10" rx="2.5" fill="currentColor" opacity="0.16" />
          <rect x="4" y="23" width="48" height="4" rx="2" fill="currentColor" opacity="0.14" />
          <rect x="4" y="29" width="48" height="4" rx="2" fill="currentColor" opacity="0.14" />
        </svg>
      );
    case 'carbon_focus':
      return (
        <svg viewBox="0 0 56 34" className="w-11 h-6">
          {[10, 22, 34, 46].map((cx) => (
            <circle key={cx} cx={cx} cy="11" r="4.5" fill="none" stroke="var(--t-protein)" strokeWidth="2" />
          ))}
          <rect x="4" y="21" width="48" height="10" rx="3" fill="currentColor" opacity="0.16" />
        </svg>
      );
    case 'horizon_split': // 灵动双栏：左竖柱 + 右叠层
      return (
        <svg viewBox="0 0 56 34" className="w-11 h-6">
          <rect x="4" y="3" width="18" height="28" rx="4" fill="var(--t-protein)" opacity="0.34" />
          <rect x="26" y="3" width="26" height="8" rx="2.5" fill="currentColor" opacity="0.16" />
          <rect x="26" y="13" width="26" height="7" rx="2.5" fill="currentColor" opacity="0.14" />
          <rect x="26" y="22" width="12" height="9" rx="2.5" fill="currentColor" opacity="0.14" />
          <rect x="40" y="22" width="12" height="9" rx="2.5" fill="currentColor" opacity="0.14" />
        </svg>
      );
    case 'card_stack': // 表盘矩阵：半圆弧表盘 + 3×2 方格（完整居中无裁切）
      return (
        <svg viewBox="0 0 56 34" className="w-11 h-6">
          <path d="M 17 14.5 A 11 11 0 0 1 39 14.5" fill="none" stroke="var(--t-protein)" strokeWidth="2.6" strokeLinecap="round" />
          {[6, 22, 38].map((x) => (
            <rect key={`r1-${x}`} x={x} y="18" width="12" height="6" rx="2" fill="currentColor" opacity="0.16" />
          ))}
          {[6, 22, 38].map((x) => (
            <rect key={`r2-${x}`} x={x} y="26" width="12" height="6" rx="2" fill="currentColor" opacity="0.14" />
          ))}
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

// 仅在设置页内切换「界面架构」触发外壳重挂的瞬间短暂保留「界面架构」展开态；
// 切换到其他底导页面再切回设置页时，所有折叠板块一律恢复收回状态。
let preserveLayoutOpenOnce = false;

function smoothRevealElement(el: HTMLElement | null) {
  if (!el) return;
  let raf2 = 0;
  const raf1 = requestAnimationFrame(() => {
    raf2 = requestAnimationFrame(() => {
      const scroller = el.closest('.app-scroll') as HTMLElement | null;
      if (scroller) {
        const cardRect = el.getBoundingClientRect();
        const scrollerRect = scroller.getBoundingClientRect();
        const inner = scroller.firstElementChild as HTMLElement | null;
        const bottomInset = inner ? parseFloat(getComputedStyle(inner).paddingBottom) || 24 : 24;
        const visibleBottom = scrollerRect.bottom - Math.max(20, bottomInset - 8);
        const overflowBottom = cardRect.bottom - visibleBottom + 16;
        if (overflowBottom > 0) {
          scroller.scrollTo({
            top: scroller.scrollTop + overflowBottom,
            behavior: 'smooth',
          });
        }
      } else {
        el.scrollIntoView({ behavior: 'smooth', block: 'end' });
      }
    });
  });
  return () => {
    cancelAnimationFrame(raf1);
    if (raf2) cancelAnimationFrame(raf2);
  };
}

export const SettingsTab: React.FC<SettingsTabProps> = ({
  state,
  autoFocusAi,
  onConsumeAutoFocusAi,
  onUpdateProfile,
  onImportState,
  onResetAllLogs,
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

  const { keyboardScale, keyScale } = useKeyboardPrefs();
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

  // 清空数据归零：应用自研液态玻璃确认弹窗
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  // 保存并启用非多模态模型时的友好提示弹窗（不拒绝保存与启用）
  const [nonVisionNotice, setNonVisionNotice] = useState<{
    modelName: string;
    reason?: string;
  } | null>(null);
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

  // 国家日期时间精准对齐整秒边界（切回前台立即同步，误差 < 20ms）
  const [nowSec, setNowSec] = useState<Date>(() => new Date());
  useEffect(() => {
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
    const initialDelay = 1000 - (Date.now() % 1000) + 15;
    timerId = window.setTimeout(tick, initialDelay);
    document.addEventListener('visibilitychange', onResume);
    window.addEventListener('focus', onResume);
    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
      document.removeEventListener('visibilitychange', onResume);
      window.removeEventListener('focus', onResume);
    };
  }, []);

  // 出生日期统一选择弹窗（替代零散三格输入，并避免小屏溢出）
  const [birthPickerOpen, setBirthPickerOpen] = useState(false);

  // 大模型自动核验各国最新权威标准状态
  const hasAiApi = hasConfiguredAiModel(profile.visionSettings);
  const [aiCheck, setAiCheck] = useState<AiStandardCheckResult | null>(null);
  const [aiChecking, setAiChecking] = useState(false);
  const [aiCheckErr, setAiCheckErr] = useState<string | null>(null);
  const [aiCheckExpanded, setAiCheckExpanded] = useState(false);

  const runAiStandardVerify = async (forceRefresh = false) => {
    if (!hasAiApi) return;
    setAiChecking(true);
    setAiCheckErr(null);
    try {
      const res = await verifyCountryStandardsWithAI({
        countryCode: profile.countryCode,
        gender: profile.gender,
        age: profile.age,
        visionSettings: profile.visionSettings,
        forceRefresh,
      });
      setAiCheck(res);
    } catch (err) {
      setAiCheckErr(err instanceof Error ? err.message : 'AI 核验暂时不可用');
    } finally {
      setAiChecking(false);
    }
  };

  useEffect(() => {
    if (!hasAiApi) {
      setAiCheck(null);
      setAiCheckErr(null);
      return;
    }
    let cancelled = false;
    setAiChecking(true);
    setAiCheckErr(null);
    verifyCountryStandardsWithAI({
      countryCode: profile.countryCode,
      gender: profile.gender,
      age: profile.age,
      visionSettings: profile.visionSettings,
    })
      .then((res) => {
        if (!cancelled) setAiCheck(res);
      })
      .catch((err) => {
        if (!cancelled) setAiCheckErr(err instanceof Error ? err.message : 'AI 核验暂时不可用');
      })
      .finally(() => {
        if (!cancelled) setAiChecking(false);
      });
    return () => {
      cancelled = true;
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

  // 新增自定义多模态模型表单
  const [addingModel, setAddingModel] = useState(false);
  const [newName, setNewName] = useState('');
  const [newProvider, setNewProvider] = useState<VisionProviderType>('openai_compatible');
  const [newEndpoint, setNewEndpoint] = useState('https://api.openai.com/v1/chat/completions');
  const [newModelId, setNewModelId] = useState('');
  const [newKey, setNewKey] = useState('');

  const resetAddModelForm = () => {
    setAddingModel(false);
    setNewName('');
    setNewProvider('openai_compatible');
    setNewEndpoint('https://api.openai.com/v1/chat/completions');
    setNewModelId('');
    setNewKey('');
  };

  // 收起「多模态AI配置」后自动还原至默认状态，再展开时不再停留在新增模型表单
  useEffect(() => {
    if (openDrawer !== 'ai') {
      resetAddModelForm();
    }
  }, [openDrawer]);

  // 仅在用户主动展开各折叠面板时，平滑滚动完整展现展开内容
  const prevOpenRef = useRef({
    addingModel: false,
    bodyGoals: bodyGoalsOpen,
    design: openDesign,
    drawer: openDrawer,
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
    } else if (openDrawer === 'ai' && prev.drawer !== 'ai') {
      cleanup = smoothRevealElement(aiBodyRef.current);
    } else if (openDrawer === 'data' && prev.drawer !== 'data') {
      cleanup = smoothRevealElement(dataBodyRef.current);
    }

    prevOpenRef.current = {
      addingModel,
      bodyGoals: bodyGoalsOpen,
      design: openDesign,
      drawer: openDrawer,
    };

    return cleanup;
  }, [addingModel, bodyGoalsOpen, openDesign, openDrawer]);

  const clock = getCountryClockInfo(profile.countryCode, nowSec);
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

  const patchGoals = (partial: Partial<HealthGoals>) => {
    patchProfile({
      healthGoals: { ...(profile.healthGoals ?? {}), ...partial },
    });
  };

  const handleImportJson = async (file: File) => {
    try {
      const parsed = JSON.parse(await file.text()) as AppState;
      if (!parsed || !parsed.profile) return alert('文件格式无效');
      onImportState({ ...createInitialState(), ...parsed, version: 7 });
      alert('导入成功');
    } catch {
      alert('文件解析失败');
    }
  };

  const profileRef = useRef(profile);
  profileRef.current = profile;

  const updateModelField = (id: string, patch: Partial<VisionModelItem>) => {
    const models = profile.visionSettings.models.map((m) => {
      if (m.id !== id) return m;
      const merged = { ...m, ...patch };
      if (patch.model !== undefined || patch.provider !== undefined || patch.endpoint !== undefined) {
        merged.supportsVision = detectModelVisionSupport(merged).supportsVision;
      }
      return merged;
    });
    patchProfile({ visionSettings: { ...profile.visionSettings, models } });
  };

  const handleCreateCustomModel = () => {
    if (!newName.trim() || !newModelId.trim()) return;
    const draft: VisionModelItem = {
      id: `model-${Date.now()}`,
      name: newName.trim(),
      provider: newProvider,
      endpoint: newEndpoint.trim(),
      model: newModelId.trim(),
      apiKey: newKey.trim(),
    };
    const staticCheck = detectModelVisionSupport(draft);
    const item: VisionModelItem = {
      ...draft,
      supportsVision: staticCheck.supportsVision,
    };

    // 无论是否具备多模态视觉能力，均允许保存并启用；若不具备则弹出友好提示
    patchProfile({
      visionSettings: {
        ...profile.visionSettings,
        activeModelId: item.id,
        models: [item, ...profile.visionSettings.models],
      },
    });
    setAddingModel(false);
    setNewName('');
    setNewModelId('');
    setNewKey('');

    if (!staticCheck.supportsVision) {
      setNonVisionNotice({ modelName: item.name, reason: staticCheck.reason });
      return;
    }

    // 对未知/自定义模型 ID 异步做一次轻量视觉探针校验，若接口明确拒绝图片则同步更新标记并提示
    if (item.apiKey.trim()) {
      void probeModelVisionSupport(item).then((probeRes) => {
        if (!probeRes.supportsVision) {
          const latest = profileRef.current;
          const updatedModels = latest.visionSettings.models.map((m) =>
            m.id === item.id ? { ...m, supportsVision: false } : m
          );
          onUpdateProfile({
            ...latest,
            visionSettings: { ...latest.visionSettings, models: updatedModels },
          });
          setNonVisionNotice({ modelName: item.name, reason: probeRes.reason });
        }
      });
    }
  };

  const handleDeleteModel = (id: string) => {
    const remaining = profile.visionSettings.models.filter((m) => m.id !== id);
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
          optional: false,
          defaultFallback: 1,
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
          optional: false,
          defaultFallback: 1,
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
        };
      case 'goalWeight':
        return {
          key: 'goalWeight',
          label: '目标体重',
          unit: 'kg',
          mode: 'keypad',
          value: profile.healthGoals?.targetWeightKg,
          min: 1,
          max: 300,
          step: 0.5,
          allowDecimal: true,
          optional: true,
          recommendedValue: recGoals.weightKg,
        };
      case 'goalFat':
        return {
          key: 'goalFat',
          label: '目标体脂率',
          unit: '%',
          mode: 'slider',
          value: profile.healthGoals?.targetBodyFatPct,
          min: 0,
          max: 100,
          step: 0.1,
          allowDecimal: true,
          optional: true,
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
          min: 30,
          max: 200,
          step: 0.5,
          allowDecimal: true,
          optional: true,
          recommendedValue: recGoals.waistCm,
        };
      case 'goalCal':
        return {
          key: 'goalCal',
          label: '每日热量目标',
          unit: 'kcal',
          mode: 'keypad',
          value: profile.healthGoals?.targetCalories,
          min: 300,
          max: 6000,
          step: 50,
          allowDecimal: false,
          optional: true,
          recommendedValue: recGoals.calories,
        };
      case 'goalWater':
        return {
          key: 'goalWater',
          label: '每日饮水目标',
          unit: 'ml',
          mode: 'keypad',
          value: profile.healthGoals?.targetWaterMl,
          min: 200,
          max: 6000,
          step: 100,
          allowDecimal: false,
          optional: true,
          recommendedValue: recGoals.waterMl,
        };
      case 'goalSleep':
        return {
          key: 'goalSleep',
          label: '每日睡眠目标',
          unit: 'h',
          mode: 'keypad',
          value: profile.healthGoals?.targetSleepHours,
          min: 4,
          max: 16,
          step: 0.5,
          allowDecimal: true,
          optional: true,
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
        patchProfile({ heightCm: val ?? 1 });
        break;
      case 'weight':
        patchProfile({ weightKg: val ?? 1 });
        break;
      case 'bodyFat':
        patchProfile({ bodyFatPct: val });
        break;
      case 'waist':
        patchProfile({ waistCm: val });
        break;
      case 'goalWeight':
        patchGoals({ targetWeightKg: val });
        break;
      case 'goalFat':
        patchGoals({ targetBodyFatPct: val });
        break;
      case 'goalWaist':
        patchGoals({ targetWaistCm: val });
        break;
      case 'goalCal':
        patchGoals({ targetCalories: val });
        break;
      case 'goalWater':
        patchGoals({ targetWaterMl: val });
        break;
      case 'goalSleep':
        patchGoals({ targetSleepHours: val });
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

        <div className="grid grid-cols-5 gap-1.5">
          {COUNTRY_STANDARDS.map((c) => {
            const active = profile.countryCode === c.code;
            return (
              <button
                key={c.code}
                onClick={() => patchProfile({ countryCode: c.code as CountryCode })}
                className={`py-2 rounded-xl text-xs font-bold transition ${
                  active ? 't-btn-accent' : 't-card-muted'
                }`}
              >
                {c.name}
              </button>
            );
          })}
        </div>

        {/* 精简版国家标准信息条（带出版年份，所有 9 种界面架构下完整展示不截断） */}
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 text-[10px]">
          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 min-w-0">
            <span
              className="px-2 py-0.5 rounded-full font-bold shrink-0"
              style={{
                backgroundColor: ageStd.isMinor ? 'rgba(59, 130, 246, 0.14)' : 'var(--t-accent-soft)',
                color: ageStd.isMinor ? 'var(--t-carbs)' : 'var(--t-accent-soft-text)',
              }}
            >
              {ageStd.isMinor ? '未成年' : ageStd.isSenior ? '老年' : '成年'} · {ageStd.stageLabel}
            </span>
            <span className="opacity-65 whitespace-nowrap">{ageStd.guidelineTitle}</span>
          </div>

          <button
            type="button"
            onClick={() => setCountryMealsOpen((v) => !v)}
            className="shrink-0 inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full t-card-muted font-semibold opacity-80 active:scale-95 transition"
          >
            <span>用餐参考</span>
            <ChevronDown className={`w-3 h-3 transition ${countryMealsOpen ? 'rotate-180' : ''}`} />
          </button>
        </div>

        {/* 5 时段用餐时间与稳糖碳水上限（默认折叠精简版面，点击「用餐参考」展开） */}
        {countryMealsOpen && (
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

        {/* AI 大模型自动核验当前国家最新权威医学/营养标准（仅在接入 API 时展示，无冗余静态备注） */}
        {hasAiApi && (
          <div className="t-card-muted p-3 space-y-2 text-[11px]">
            <div className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => setAiCheckExpanded((v) => !v)}
                className="flex items-center gap-1.5 font-bold text-left min-w-0"
              >
                {aiChecking ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" style={{ color: 'var(--t-protein)' }} />
                ) : (
                  <ShieldCheck className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--t-protein)' }} />
                )}
                <span className="truncate">
                  {aiChecking
                    ? 'AI 正在核验该国最新权威标准...'
                    : aiCheck
                      ? `AI 标准核验 · ${aiCheck.headline}`
                      : 'AI 权威标准核验'}
                </span>
              </button>
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => void runAiStandardVerify(true)}
                  disabled={aiChecking}
                  className="p-1 rounded-lg opacity-65 hover:opacity-100 disabled:opacity-30"
                  title="重新核验"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${aiChecking ? 'animate-spin' : ''}`} />
                </button>
                {aiCheck && (
                  <button
                    type="button"
                    onClick={() => setAiCheckExpanded((v) => !v)}
                    className="p-1 rounded-lg opacity-65 hover:opacity-100"
                  >
                    <ChevronDown
                      className={`w-3.5 h-3.5 transition ${aiCheckExpanded ? 'rotate-180' : ''}`}
                    />
                  </button>
                )}
              </div>
            </div>

            {aiCheckErr && (
              <div className="text-[10px]" style={{ color: 'var(--t-danger)' }}>
                {aiCheckErr}
              </div>
            )}

            {aiCheck && (
              <>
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
                                  ? 'rgba(201, 68, 58, 0.14)'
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
                  由 {aiCheck.modelName} 核验（{aiCheck.checkedAt}）· 大模型结论不一定正确，仅供参考
                </div>
              </>
            )}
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
            <span
              className="text-[11px] font-extrabold tabular-nums px-2 py-0.5 rounded-full"
              style={{
                backgroundColor: bmi.isHealthy ? 'var(--t-accent-soft)' : 'rgba(201,68,58,0.14)',
                color: bmi.isHealthy ? 'var(--t-accent-soft-text)' : 'var(--t-danger)',
              }}
            >
              BMI {bmi.value} · {bmi.status}
            </span>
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
                {/* 性别：液态玻璃柔光二选一分段胶囊 */}
                <div className="block">
                  <span className="text-[10px] opacity-55 block mb-1">性别</span>
                  <div className="grid grid-cols-2 gap-1 p-0.5 rounded-xl t-input">
                    {(
                      [
                        ['male', '男'],
                        ['female', '女'],
                      ] as const
                    ).map(([val, lbl]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => patchProfile({ gender: val })}
                        className={`py-1.5 rounded-lg text-xs font-bold transition ${
                          profile.gender === val ? 't-btn-accent' : 'opacity-60 hover:opacity-100'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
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
                  <span className="text-[10px] opacity-55 block mb-1">身高 cm</span>
                  <div className="w-full t-input rounded-xl px-2.5 py-2 text-xs font-bold flex items-center justify-between active:scale-[0.98] transition">
                    <span>{profile.heightCm}</span>
                    <ChevronDown className="w-3 h-3 opacity-35" />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveMetricKey('weight')}
                  className="block text-left group"
                >
                  <span className="text-[10px] opacity-55 block mb-1">体重 kg</span>
                  <div className="w-full t-input rounded-xl px-2.5 py-2 text-xs font-bold flex items-center justify-between active:scale-[0.98] transition">
                    <span>{profile.weightKg}</span>
                    <ChevronDown className="w-3 h-3 opacity-35" />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveMetricKey('bodyFat')}
                  className="block text-left group"
                >
                  <span className="text-[10px] opacity-55 block mb-1">体脂 %</span>
                  <div className="w-full t-input rounded-xl px-2.5 py-2 text-xs font-bold flex items-center justify-between active:scale-[0.98] transition">
                    <span className={profile.bodyFatPct !== undefined ? '' : 'opacity-45 font-normal'}>
                      {profile.bodyFatPct !== undefined ? `${profile.bodyFatPct}%` : '--'}
                    </span>
                    <ChevronDown className="w-3 h-3 opacity-35" />
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveMetricKey('waist')}
                  className="block text-left group"
                >
                  <span className="text-[10px] opacity-55 block mb-1">腰围 cm</span>
                  <div className="w-full t-input rounded-xl px-2.5 py-2 text-xs font-bold flex items-center justify-between active:scale-[0.98] transition">
                    <span className={profile.waistCm !== undefined ? '' : 'opacity-45 font-normal'}>
                      {profile.waistCm !== undefined ? profile.waistCm : '--'}
                    </span>
                    <ChevronDown className="w-3 h-3 opacity-35" />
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
                {profile.healthGoals &&
                  Object.values(profile.healthGoals).some((v) => v !== undefined) && (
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
                      label: '目标体重 kg',
                      val: profile.healthGoals?.targetWeightKg,
                      placeholder: String(recGoals.weightKg),
                      suffix: '',
                    },
                    {
                      key: 'goalFat' as const,
                      label: '目标体脂 %',
                      val: profile.healthGoals?.targetBodyFatPct,
                      placeholder: `${recGoals.bodyFatPct}%`,
                      suffix: '%',
                    },
                    {
                      key: 'goalWaist' as const,
                      label: '目标腰围 cm',
                      val: profile.healthGoals?.targetWaistCm,
                      placeholder: String(recGoals.waistCm),
                      suffix: '',
                    },
                    {
                      key: 'goalCal' as const,
                      label: '每日热量 kcal',
                      val: profile.healthGoals?.targetCalories,
                      placeholder: String(recGoals.calories),
                      suffix: '',
                    },
                    {
                      key: 'goalWater' as const,
                      label: '每日饮水 ml',
                      val: profile.healthGoals?.targetWaterMl,
                      placeholder: String(recGoals.waterMl),
                      suffix: '',
                    },
                    {
                      key: 'goalSleep' as const,
                      label: '每日睡眠 h',
                      val: profile.healthGoals?.targetSleepHours,
                      placeholder: String(recGoals.sleepHours),
                      suffix: '',
                    },
                  ]
                ).map((item) => (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => setActiveMetricKey(item.key)}
                    className="block text-left"
                  >
                    <span className="text-[10px] opacity-55 block mb-1">{item.label}</span>
                    <div className="w-full t-input rounded-xl px-2.5 py-2 text-xs font-bold flex items-center justify-between active:scale-[0.98] transition">
                      <span className={item.val !== undefined ? '' : 'opacity-45 font-normal'}>
                        {item.val !== undefined ? `${item.val}${item.suffix}` : item.placeholder}
                      </span>
                      <ChevronDown className="w-3 h-3 opacity-35 shrink-0" />
                    </div>
                  </button>
                ))}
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
                    className="w-2.5 h-2.5 rounded-full border border-black/15"
                    style={{ backgroundColor: hex }}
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
                      border: active ? `2px solid ${t.vars.accent}` : `1px solid ${t.vars.borderColor}`,
                    }}
                  >
                    <span className="text-xs font-bold">{t.name}</span>
                    <div className="flex items-center gap-1">
                      {t.swatches.map((hex, i) => (
                        <span
                          key={i}
                          className="w-3.5 h-3.5 rounded-full border border-black/15"
                          style={{ backgroundColor: hex }}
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

        {/* 键盘尺寸（自定义键盘整体大小、键位大小与清除候选词频缓存） */}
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
              <span>
                {keyboardScale}% / {keyScale}%
              </span>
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

                <div className="flex items-center gap-2.5">
                  <span className="w-16 shrink-0 font-semibold opacity-75">键位大小</span>
                  <input
                    type="range"
                    min={80}
                    max={125}
                    step={5}
                    value={keyScale}
                    onChange={(e) => setKeyboardPrefs({ keyScale: Number(e.target.value) })}
                    className="flex-1 h-1.5 rounded-full cursor-pointer"
                    style={{ accentColor: 'var(--t-accent)' }}
                  />
                  <span className="w-10 text-right font-bold">{keyScale}%</span>
                </div>

                {/* 实时按键大小预览 */}
                <div className="pt-1.5 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    {['Q', 'W', 'E', '1', '2'].map((sample) => {
                      const kb = keyboardScale / 100;
                      const ky = keyScale / 100;
                      const h = Math.round(
                        Math.max(28, Math.min(50, 34 * kb * (0.45 + 0.55 * ky)))
                      );
                      const w = Math.round(
                        Math.max(26, Math.min(44, 32 * (0.45 + 0.55 * ky)))
                      );
                      const fs = Number(
                        Math.max(12, Math.min(20, 14 * (0.35 + 0.65 * ky))).toFixed(1)
                      );
                      return (
                        <span
                          key={sample}
                          style={{
                            width: `${w}px`,
                            height: `${h}px`,
                            fontSize: `${fs}px`,
                          }}
                          className="ime-key rounded-xl font-semibold inline-flex items-center justify-center"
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
                      setImeCacheTip('已清除词频缓存，恢复默认排序');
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
                  const lacksVision =
                    m.supportsVision === false || !detectModelVisionSupport(m).supportsVision;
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
                          onClick={() => handleToggleModelActive(m.id)}
                          className="flex items-center gap-2 text-xs font-bold text-left min-w-0 flex-1"
                        >
                          <span
                            className="w-3.5 h-3.5 rounded-full flex items-center justify-center shrink-0"
                            style={{
                              backgroundColor: isActive ? 'var(--t-accent)' : 'var(--t-card-bg)',
                              color: 'var(--t-accent-fg)',
                            }}
                          >
                            {isActive && <Check className="w-2.5 h-2.5" />}
                          </span>
                          <span className="truncate">{m.name}</span>
                          {lacksVision && (
                            <span
                              className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full shrink-0"
                              style={{
                                backgroundColor: 'rgba(189, 132, 56, 0.16)',
                                color: 'var(--t-fat)',
                              }}
                            >
                              仅文本
                            </span>
                          )}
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
                            onClick={() => handleDeleteModel(m.id)}
                            className="p-1 opacity-45 hover:opacity-100"
                            style={{ color: 'var(--t-danger)' }}
                            aria-label="删除模型"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {isActive && (
                        <div className="space-y-1.5 pt-1">
                          <div className="grid grid-cols-3 gap-1 p-0.5 rounded-xl t-input">
                            {(
                              [
                                ['openai_compatible', 'OpenAI'],
                                ['gemini', 'Gemini'],
                                ['anthropic', 'Claude'],
                              ] as Array<[VisionProviderType, string]>
                            ).map(([pv, lbl]) => (
                              <button
                                key={pv}
                                type="button"
                                onClick={() => updateModelField(m.id, { provider: pv })}
                                className={`py-1.5 rounded-lg text-[11px] font-bold transition ${
                                  m.provider === pv ? 't-btn-accent' : 'opacity-65'
                                }`}
                              >
                                {lbl}
                              </button>
                            ))}
                          </div>
                          <input
                            value={m.endpoint}
                            onChange={(e) => updateModelField(m.id, { endpoint: e.target.value })}
                            placeholder="接口地址 Endpoint"
                            className="w-full t-input rounded-xl px-2.5 py-1.5 text-[11px] font-mono"
                          />
                          <div className="grid grid-cols-2 gap-1.5">
                            <input
                              value={m.model}
                              onChange={(e) => updateModelField(m.id, { model: e.target.value })}
                              placeholder="模型 ID"
                              className="t-input rounded-xl px-2.5 py-1.5 text-[11px] font-mono"
                            />
                            <input
                              type="password"
                              value={m.apiKey}
                              onChange={(e) => updateModelField(m.id, { apiKey: e.target.value })}
                              placeholder="API Key"
                              className="t-input rounded-xl px-2.5 py-1.5 text-[11px] font-mono"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              )}

              {/* 新增自定义模型 */}
              {!addingModel ? (
                <button
                  type="button"
                  onClick={() => setAddingModel(true)}
                  className="w-full py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1"
                  style={{ border: '1px dashed var(--t-border)' }}
                >
                  <Plus className="w-3.5 h-3.5" /> 添加自定义多模态模型
                </button>
              ) : (
                <div ref={addModelCardRef} className="t-card p-3 space-y-2 scroll-mb-6">
                  <div className="text-xs font-bold">新增模型</div>
                  <input
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="显示名称（如 智谱 GLM-4V / Claude）"
                    className="w-full t-input rounded-xl px-2.5 py-1.5 text-xs"
                  />
                  <div className="grid grid-cols-3 gap-1 p-0.5 rounded-xl t-input">
                    {(
                      [
                        ['openai_compatible', 'OpenAI'],
                        ['gemini', 'Gemini'],
                        ['anthropic', 'Claude'],
                      ] as Array<[VisionProviderType, string]>
                    ).map(([pv, lbl]) => (
                      <button
                        key={pv}
                        type="button"
                        onClick={() => {
                          setNewProvider(pv);
                          if (pv === 'gemini') {
                            setNewEndpoint(
                              'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent'
                            );
                          } else if (pv === 'anthropic') {
                            setNewEndpoint('https://api.anthropic.com/v1/messages');
                          } else {
                            setNewEndpoint('https://api.openai.com/v1/chat/completions');
                          }
                        }}
                        className={`py-1.5 rounded-lg text-[11px] font-bold transition ${
                          newProvider === pv ? 't-btn-accent' : 'opacity-65'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                  <input
                    value={newEndpoint}
                    onChange={(e) => setNewEndpoint(e.target.value)}
                    placeholder="Endpoint URL"
                    className="w-full t-input rounded-xl px-2.5 py-1.5 text-xs font-mono"
                  />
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
                      className="t-input rounded-xl px-2.5 py-1.5 text-xs font-mono"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button type="button" onClick={resetAddModelForm} className="py-1.5 rounded-xl t-card-muted text-xs font-bold">
                      取消
                    </button>
                    <button onClick={handleCreateCustomModel} className="py-1.5 rounded-xl t-btn-accent text-xs font-bold">
                      保存启用
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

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
                <Trash2 className="w-3.5 h-3.5" /> 清空数据归零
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

      {/* 应用风格液态玻璃弹窗：清空数据归零确认 */}
      {resetConfirmOpen &&
        createPortal(
          <div className="fixed inset-0 z-[70] t-modal-backdrop flex items-center justify-center p-5">
            <div className="w-full max-w-[332px] rounded-3xl t-modal-glass p-5 space-y-4 shadow-2xl">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className="w-8 h-8 rounded-2xl flex items-center justify-center shrink-0"
                    style={{
                      backgroundColor: 'rgba(201, 68, 58, 0.14)',
                      color: 'var(--t-danger)',
                    }}
                  >
                    <Trash2 className="w-4 h-4" />
                  </span>
                  <h3 className="text-[15px] font-bold">清空全部记录并归零？</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setResetConfirmOpen(false)}
                  aria-label="关闭"
                  className="p-1.5 rounded-full t-card-muted active:scale-95 transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p
                className="text-xs leading-relaxed"
                style={{ color: 'var(--t-text-secondary)' }}
              >
                将清空全部饮食、专项运动、步数、饮水、睡眠与如厕历史记录且无法恢复（您的身体基线、外观与 AI 配置会保留）。建议先点击「备份 JSON」留存副本。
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
                    onResetAllLogs();
                  }}
                  className="py-2.5 rounded-2xl text-xs font-bold text-white active:scale-95 transition"
                  style={{ backgroundColor: 'var(--t-danger)' }}
                >
                  确认清空
                </button>
              </div>
            </div>
          </div>,
          document.getElementById('app-modal-root') ?? document.body
        )}

      {/* 应用风格液态玻璃提示弹窗：所保存模型暂不具备多模态视觉能力（不拒绝保存与启用） */}
      {nonVisionNotice &&
        createPortal(
          <div className="fixed inset-0 z-[70] t-modal-backdrop flex items-center justify-center p-5">
            <div className="w-full max-w-[336px] rounded-3xl t-modal-glass p-5 space-y-4 shadow-2xl">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className="w-8 h-8 rounded-2xl flex items-center justify-center shrink-0"
                    style={{
                      backgroundColor: 'rgba(189, 132, 56, 0.16)',
                      color: 'var(--t-fat)',
                    }}
                  >
                    <AlertTriangle className="w-4 h-4" />
                  </span>
                  <h3 className="text-[15px] font-bold">已保存启用（仅文本模型提示）</h3>
                </div>
                <button
                  type="button"
                  onClick={() => setNonVisionNotice(null)}
                  aria-label="关闭"
                  className="p-1.5 rounded-full t-card-muted active:scale-95 transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div
                className="text-xs leading-relaxed space-y-1.5"
                style={{ color: 'var(--t-text-secondary)' }}
              >
                <p>
                  已为您保存并启用 <b>「{nonVisionNotice.modelName}」</b>。
                  {nonVisionNotice.reason
                    ? `${nonVisionNotice.reason}。`
                    : '经检测该模型暂不具备多模态视觉识图能力。'}
                </p>
                <p>
                  您仍可正常用于 <b>AI 寻食查营养、权威标准核验与每日运动/饮水综合推荐</b>；若后续需要使用拍照识食、拍照识水等识图功能，可随时在此更换支持视觉识图的模型。
                </p>
              </div>

              <button
                type="button"
                onClick={() => setNonVisionNotice(null)}
                className="w-full py-2.5 rounded-2xl t-btn-accent text-xs font-bold active:scale-95 transition"
              >
                我知道了
              </button>
            </div>
          </div>,
          document.getElementById('app-modal-root') ?? document.body
        )}
    </div>
  );
};
