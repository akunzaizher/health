import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Moon, Settings } from 'lucide-react';
import type {
  AppState,
  DailyBodyMetric,
  ExerciseLogEntry,
  FoodItem,
  FoodLogEntry,
  MealTemplate,
  MealType,
  NapLogEntry,
  PendingSleepSession,
  SleepQuality,
  UserProfile,
} from './types/health';
import { clearAllAppStorage, DEFAULT_WATER_CUPS, loadAppState, saveAppState } from './services/storage';
import {
  appendWaterLogEntry,
  deleteWaterLogEntry,
  resetDayWater,
  subtractWaterMl,
  updateWaterLogTime,
  type AddWaterEntryInput,
} from './utils/hydration';
import {
  appendNapLogEntry,
  calcSleepMinutesAcrossDates,
  completePendingSleepSession,
} from './utils/sleepTracking';
import {
  calculateAgeFromBirthDate,
  calculateBmiAssessment,
  getDailyMealCarbStatuses,
  getEffectiveTargets,
  getMonthlyLateNightAdvice,
  shiftDateStr,
  summarizeFoodLogs,
} from './utils/nutrition';
import {
  getCountryClockInfo,
  getCountryStandard,
  resolveEffectiveSleepSchedule,
  resolveSmartMealClassification,
} from './data/countries';
import { getColorTheme, getFontStyle } from './config/uiSchemes';
import {
  AuraRingLayout,
  CarbonFocusLayout,
  CardStackLayout,
  HorizonSplitLayout,
  MochaLedgerLayout,
  SandBentoLayout,
  SideRailLayout,
  TopDeckLayout,
  ZenListLayout,
} from './components/layouts/Layouts';
import { MealClockBanner } from './components/MealClockBanner';
import { DietSectionView } from './components/DietSectionView';
import { ExerciseSectionView } from './components/ExerciseSectionView';
import { TrendsTab } from './components/TrendsTab';
import { SettingsTab } from './components/SettingsTab';
import { DietModal } from './components/DietModal';
import { EditFoodModal } from './components/EditFoodModal';
import { FoodLibraryModal } from './components/FoodLibraryModal';
import { ExerciseModal } from './components/ExerciseModal';
import { DateJumpModal, type DateRecordLevel } from './components/DateJumpModal';
import { HydrationModal } from './components/HydrationModal';
import { SleepModal, type SleepPanelTab } from './components/SleepModal';
import { StepsModal } from './components/StepsModal';
import { ToiletModal } from './components/ToiletModal';
import {
  DailyExerciseRecommendationModal,
  DailyExerciseSummaryBar,
} from './components/DailyExerciseRecommendationCard';
import { SwipeablePager, type PagerSwipeProgress } from './components/SwipeablePager';
import {
  AuraRingBottomNav,
  CardStackBottomNav,
  CarbonFocusBottomNav,
  HorizonSplitBottomNav,
  MochaPulseBottomNav,
  SandBentoBottomNav,
  SideRailNav,
  TopDeckHeaderNav,
  ZenListBottomNav,
  type NavAnimState,
} from './components/LayoutNavBars';
import {
  checkPedometerSupport,
  getRecommendedDailySteps,
  requiresMotionGesturePermission,
  startRealtimePedometer,
  type PedometerController,
} from './services/pedometerService';
import { resolveNativePedometerBridge } from './services/nativePedometerBridge';
import { mergeNativeDailyStepsIntoMetrics } from './services/stepReconciler';
import { calculateDailyExerciseRecommendation } from './utils/exerciseRecommendation';
import {
  getAiExerciseRecommendation,
  hasConfiguredAiModel,
  verifyCountryStandardsWithAI,
  verifyToiletHealthWithAI,
} from './services/standardVerifierService';
import { getActiveVisionModel } from './services/visionService';
import {
  AI_DAILY_SYNC_EVENT,
  buildCompressedHealthTrends,
  collectDailyReviewCycleSnapshot,
  hasAnyAppStateHealthData,
  markDailyReviewRunDone,
  msUntilNextDailyReview,
  shouldRunDailyReviewAutoCall,
} from './services/aiDailyScheduler';
import { ensurePinyinDictLoaded } from './services/imeAssetLoader';

type AppView = 'home' | 'diet' | 'exercise' | 'trends' | 'settings';

export const App: React.FC = () => {
  const [state, setState] = useState<AppState>(() => loadAppState());
  const [activeView, setActiveView] = useState<AppView>('home');
  const [navAnim, setNavAnim] = useState<NavAnimState>({ mode: 'tap', dir: 1, nonce: 0 });
  const navSwipeProgressRef = useRef<((p: PagerSwipeProgress) => void) | null>(null);
  const [nowTick, setNowTick] = useState<Date>(() => new Date());

  useEffect(() => {
    // 精准对齐系统整分钟边界（误差 < 20ms），且切回前台/解锁屏幕立即校准，确保今日页时间与手机真实时间零延迟同步
    let timerId: number | null = null;
    let lastMinuteKey = Math.floor(Date.now() / 60000);

    const scheduleNextMinute = () => {
      if (timerId !== null) window.clearTimeout(timerId);
      const now = Date.now();
      const delay = 60000 - (now % 60000) + 20;
      timerId = window.setTimeout(() => {
        const curKey = Math.floor(Date.now() / 60000);
        lastMinuteKey = curKey;
        setNowTick(new Date());
        scheduleNextMinute();
      }, delay);
    };

    const syncImmediately = () => {
      const curKey = Math.floor(Date.now() / 60000);
      if (curKey !== lastMinuteKey) {
        lastMinuteKey = curKey;
        setNowTick(new Date());
      }
      scheduleNextMinute();
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') syncImmediately();
    };

    scheduleNextMinute();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', syncImmediately);
    window.addEventListener('pageshow', syncImmediately);

    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', syncImmediately);
      window.removeEventListener('pageshow', syncImmediately);
    };
  }, []);

  const countryStd = useMemo(
    () => getCountryStandard(state.profile.countryCode),
    [state.profile.countryCode]
  );

  const clock = useMemo(
    () => getCountryClockInfo(state.profile.countryCode, nowTick),
    [state.profile.countryCode, nowTick]
  );

  const [selectedDate, setSelectedDate] = useState<string>(() => clock.dateStr);

  const prevCountryRef = useRef(state.profile.countryCode);
  const prevTodayDateRef = useRef(clock.dateStr);
  useEffect(() => {
    const countryChanged = prevCountryRef.current !== state.profile.countryCode;
    const dayRolledOver = prevTodayDateRef.current !== clock.dateStr;
    const prevToday = prevTodayDateRef.current;
    prevCountryRef.current = state.profile.countryCode;
    prevTodayDateRef.current = clock.dateStr;

    if (countryChanged) {
      setSelectedDate(clock.dateStr);
    } else if (dayRolledOver) {
      // 应用在后台跨过午夜返回前台时，若原本停留在“昨日(当时的今日)”，自动切到新的一天避免步数看似冻结
      setSelectedDate((cur) => (cur === prevToday ? clock.dateStr : cur));
    }
  }, [state.profile.countryCode, clock.dateStr]);

  const [dietModalOpen, setDietModalOpen] = useState(false);
  const [dietModalTab, setDietModalTab] = useState<'scan' | 'search'>('search');
  const [dietModalMeal, setDietModalMeal] = useState<MealType>('lunch');
  const [foodLibraryOpen, setFoodLibraryOpen] = useState(false);
  const [editingFood, setEditingFood] = useState<FoodLogEntry | null>(null);
  const [exerciseModalOpen, setExerciseModalOpen] = useState(false);
  const [dateJumpOpen, setDateJumpOpen] = useState(false);
  const [waterModalOpen, setWaterModalOpen] = useState(false);
  const [sleepModalOpen, setSleepModalOpen] = useState(false);
  const [sleepModalInitialTab, setSleepModalInitialTab] = useState<SleepPanelTab | undefined>(
    undefined
  );
  const [sleepToast, setSleepToast] = useState<{
    id: number;
    message: string;
    editTab: SleepPanelTab;
    undo: () => void;
  } | null>(null);
  const sleepToastTimerRef = useRef<number | null>(null);
  const [stepsModalOpen, setStepsModalOpen] = useState(false);
  const [toiletModalOpen, setToiletModalOpen] = useState(false);
  const [exerciseRecModalOpen, setExerciseRecModalOpen] = useState(false);
  const [settingsAutoFocusAi, setSettingsAutoFocusAi] = useState(false);
  // 按页面维度持久化滚动位置，切换任意界面架构时保持当前页（尤其设置页）原地不动
  const viewScrollMapRef = useRef<Record<string, number>>({});

  const openSettingsForAi = () => {
    setDietModalOpen(false);
    setFoodLibraryOpen(false);
    setExerciseRecModalOpen(false);
    setStepsModalOpen(false);
    setSettingsAutoFocusAi(true);
    setActiveView('settings');
  };

  // 默认始终开启实时计步（无手动开关）
  const [stepTrackingError, setStepTrackingError] = useState<string | null>(null);
  const pedometerRef = useRef<PedometerController | null>(null);
  const pedometerStartingRef = useRef(false);
  const latestStateRef = useRef(state);
  latestStateRef.current = state;
  const clockRef = useRef(clock);
  clockRef.current = clock;

  const flushStateImmediately = () => {
    saveAppState(latestStateRef.current);
  };

  const dismissSleepToast = () => {
    if (sleepToastTimerRef.current !== null) {
      window.clearTimeout(sleepToastTimerRef.current);
      sleepToastTimerRef.current = null;
    }
    setSleepToast(null);
  };

  const showSleepToast = (message: string, editTab: SleepPanelTab, undo: () => void) => {
    if (sleepToastTimerRef.current !== null) {
      window.clearTimeout(sleepToastTimerRef.current);
    }
    const id = Date.now();
    setSleepToast({ id, message, editTab, undo });
    sleepToastTimerRef.current = window.setTimeout(() => {
      sleepToastTimerRef.current = null;
      setSleepToast((cur) => (cur?.id === id ? null : cur));
    }, 3600);
  };

  useEffect(() => {
    return () => {
      if (sleepToastTimerRef.current !== null) {
        window.clearTimeout(sleepToastTimerRef.current);
        sleepToastTimerRef.current = null;
      }
    };
  }, []);

  const openSleepModal = (initialTab?: SleepPanelTab) => {
    dismissSleepToast();
    setSleepModalInitialTab(initialTab);
    setSleepModalOpen(true);
  };

  const handleRecordBedtime = (session: PendingSleepSession) => {
    const prevPending = latestStateRef.current.pendingSleep ?? null;
    setState((prev) => ({ ...prev, pendingSleep: session }));
    const msg =
      session.kind === 'nap'
        ? `已开始小睡 ${session.bedTime}`
        : `已记入睡 ${session.bedTime}`;
    showSleepToast(msg, 'quick', () => {
      setState((prev) => ({ ...prev, pendingSleep: prevPending }));
    });
  };

  const handleQuickStartSleep = (kind: 'main' | 'nap') => {
    const live = getCountryClockInfo(latestStateRef.current.profile.countryCode, new Date());
    handleRecordBedtime({
      bedDate: live.dateStr,
      bedTime: live.timeStr,
      kind,
      recordedAtMs: Date.now(),
    });
  };

  const handleCompletePendingSleep = (params: {
    bedDate: string;
    bedTime: string;
    wakeTime: string;
    kind?: 'main' | 'nap';
    quality: SleepQuality;
    awakenings: number;
    wakeDateOverride?: string;
  }) => {
    const targetWakeDate = params.wakeDateOverride ?? selectedDate;
    const prevPending = latestStateRef.current.pendingSleep ?? null;
    const prevMetric = latestStateRef.current.bodyMetrics[targetWakeDate];
    const completed = completePendingSleepSession({
      pending: { bedDate: params.bedDate, bedTime: params.bedTime, kind: params.kind },
      wakeDate: targetWakeDate,
      wakeTime: params.wakeTime,
      quality: params.quality,
      awakenings: params.awakenings,
      existingMetric: prevMetric,
    });
    setState((prev) => ({
      ...prev,
      pendingSleep: null,
      bodyMetrics: {
        ...prev.bodyMetrics,
        [completed.targetDate]: completed.updatedMetric,
      },
    }));
    const msg =
      completed.classifiedAs === 'nap'
        ? `已记${completed.napEntry?.kind === 'noon_nap' ? '午睡' : '小睡'} ${completed.durationMin}分钟`
        : `已记睡眠 ${completed.updatedMetric.sleepHours ?? 0}h`;
    showSleepToast(msg, 'full', () => {
      setState((prev) => {
        const nextMetrics = { ...prev.bodyMetrics };
        if (prevMetric) {
          nextMetrics[completed.targetDate] = prevMetric;
        } else {
          delete nextMetrics[completed.targetDate];
        }
        return {
          ...prev,
          pendingSleep: prevPending,
          bodyMetrics: nextMetrics,
        };
      });
    });
  };

  const handleQuickCompletePendingSleep = () => {
    const pending = latestStateRef.current.pendingSleep;
    if (!pending) {
      openSleepModal();
      return;
    }
    const live = getCountryClockInfo(latestStateRef.current.profile.countryCode, new Date());
    const elapsedMin = calcSleepMinutesAcrossDates(
      pending.bedDate,
      pending.bedTime,
      live.dateStr,
      live.timeStr
    );
    if (elapsedMin <= 0) {
      openSleepModal('quick');
      return;
    }
    handleCompletePendingSleep({
      bedDate: pending.bedDate,
      bedTime: pending.bedTime,
      wakeTime: live.timeStr,
      kind: pending.kind,
      quality: '优',
      awakenings: 0,
      wakeDateOverride: live.dateStr,
    });
  };

  const handleQuickAddNap = (entry: NapLogEntry) => {
    const targetDate = selectedDate;
    const prevMetric = latestStateRef.current.bodyMetrics[targetDate];
    const updated = appendNapLogEntry(prevMetric ?? { date: targetDate, waterMl: 0 }, entry);
    setState((prev) => ({
      ...prev,
      bodyMetrics: {
        ...prev.bodyMetrics,
        [targetDate]: updated,
      },
    }));
    const kindLabel = entry.kind === 'noon_nap' ? '午睡' : '小睡';
    showSleepToast(`已记${kindLabel} ${entry.durationMin}分钟`, 'full', () => {
      setState((prev) => {
        const nextMetrics = { ...prev.bodyMetrics };
        if (prevMetric) {
          nextMetrics[targetDate] = prevMetric;
        } else {
          delete nextMetrics[targetDate];
        }
        return { ...prev, bodyMetrics: nextMetrics };
      });
    });
  };

  useEffect(() => {
    // 浏览器空闲时静默预热新华字典与现代汉语全键词库，唤起全键键盘即刻零延迟就绪
    const preload = () => {
      void ensurePinyinDictLoaded();
    };
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === 'function') {
      const id = w.requestIdleCallback(preload, { timeout: 1800 });
      return () => w.cancelIdleCallback?.(id);
    }
    const tid = window.setTimeout(preload, 900);
    return () => window.clearTimeout(tid);
  }, []);

  // 仅做页面卸载清理：不清除用户持久化开启状态，也不停止原生后台硬件计步服务
  useEffect(() => {
    const onBeforeUnload = () => {
      saveAppState(latestStateRef.current);
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    window.addEventListener('pagehide', onBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      window.removeEventListener('pagehide', onBeforeUnload);
      saveAppState(latestStateRef.current);
      pedometerRef.current?.stop({ persistDisabled: false });
      pedometerRef.current = null;
    };
  }, []);

  const layoutId = state.profile.layoutId;
  const colorTheme = useMemo(
    () => getColorTheme(state.profile.colorThemeId),
    [state.profile.colorThemeId]
  );
  const fontStyle = useMemo(
    () => getFontStyle(state.profile.fontStyleId),
    [state.profile.fontStyleId]
  );

  useEffect(() => {
    saveAppState(state);
  }, [state]);

  // 若已设置出生日期，每年到达生日时自动更新年龄与对应分龄标准
  useEffect(() => {
    const bd = state.profile.birthDate;
    if (!bd) return;
    const autoAge = calculateAgeFromBirthDate(bd, clock.dateStr);
    if (autoAge !== state.profile.age) {
      setState((prev) => ({
        ...prev,
        profile: { ...prev.profile, age: autoAge },
      }));
    }
  }, [state.profile.birthDate, state.profile.age, clock.dateStr]);

  useEffect(() => {
    document.documentElement.style.colorScheme = colorTheme.isDark ? 'dark' : 'light';
    document.body.style.backgroundColor = colorTheme.vars.pageBg;
    document.body.style.color = colorTheme.vars.textPrimary;
    document.body.style.fontFamily = fontStyle.fontFamily;
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', colorTheme.vars.pageBg);
  }, [colorTheme, fontStyle]);

  const themeStyle = useMemo(
    () =>
      ({
        '--t-page-bg': colorTheme.vars.pageBg,
        '--t-page-mesh': colorTheme.vars.pageMesh,
        '--t-header-bg': colorTheme.vars.headerBg,
        '--t-card-bg': colorTheme.vars.cardBg,
        '--t-card-muted': colorTheme.vars.cardMutedBg,
        '--t-modal-bg': colorTheme.vars.modalBg,
        '--t-backdrop-bg': colorTheme.vars.backdropBg,
        '--t-glass-sheen': colorTheme.vars.glassSheen,
        '--t-glass-rim': colorTheme.vars.glassRim,
        '--t-muted-sheen': colorTheme.vars.mutedSheen,
        '--t-muted-rim': colorTheme.vars.mutedRim,
        '--t-pill-sheen': colorTheme.vars.pillSheen,
        '--t-pill-rim': colorTheme.vars.pillRim,
        '--t-key-rim': colorTheme.vars.keyRim,
        '--t-border': colorTheme.vars.borderColor,
        '--t-radius': colorTheme.vars.cardRadius,
        '--t-shadow': colorTheme.vars.cardShadow,
        '--t-text-primary': colorTheme.vars.textPrimary,
        '--t-text-secondary': colorTheme.vars.textSecondary,
        '--t-text-muted': colorTheme.vars.textMuted,
        '--t-accent': colorTheme.vars.accent,
        '--t-accent-fg': colorTheme.vars.accentFg,
        '--t-accent-soft': colorTheme.vars.accentSoft,
        '--t-accent-soft-text': colorTheme.vars.accentSoftText,
        '--t-protein': colorTheme.vars.proteinColor,
        '--t-protein-soft': colorTheme.vars.proteinSoft,
        '--t-carbs': colorTheme.vars.carbsColor,
        '--t-fat': colorTheme.vars.fatColor,
        '--t-fat-soft': colorTheme.vars.fatSoft,
        '--t-water': colorTheme.vars.waterColor,
        '--t-water-fg': colorTheme.vars.waterFg,
        '--t-water-soft': colorTheme.vars.waterSoftBg,
        '--t-water-soft-text': colorTheme.vars.waterSoftText,
        '--t-sleep': colorTheme.vars.sleepColor,
        '--t-danger': colorTheme.vars.dangerColor,
        '--t-danger-fg': colorTheme.vars.dangerFg,
        '--t-danger-soft': colorTheme.vars.dangerSoft,
        '--t-on-solid': colorTheme.vars.onSolidFg,
        '--t-nav-bg': colorTheme.vars.navBg,
        '--t-font-family': fontStyle.fontFamily,
        '--t-letter-spacing': fontStyle.letterSpacing ?? 'normal',
      }) as React.CSSProperties,
    [colorTheme, fontStyle]
  );

  const targets = useMemo(() => getEffectiveTargets(state.profile), [state.profile]);

  const hasAnyUserData = useMemo(
    () => hasAnyAppStateHealthData(state),
    [state.foodLogs, state.exerciseLogs, state.bodyMetrics]
  );

  // 汇总每日记录丰富度（1=单维，2=双维，3=多维），供日期选择弹窗整格柔和液态分层底色标注
  const recordedDateLevels = useMemo(() => {
    const foodDates = new Set<string>();
    for (const f of state.foodLogs) foodDates.add(f.date);

    const exerciseDates = new Set<string>();
    for (const e of state.exerciseLogs) exerciseDates.add(e.date);

    const metricDates = new Set<string>();
    for (const [dateStr, m] of Object.entries(state.bodyMetrics)) {
      if (
        (m.waterMl ?? 0) > 0 ||
        (m.sleepHours ?? 0) > 0 ||
        (m.napLogs?.length ?? 0) > 0 ||
        (m.steps ?? 0) > 0 ||
        (m.sensorSteps ?? 0) > 0 ||
        (m.urinationCount ?? 0) > 0 ||
        (m.bowelLogs?.length ?? 0) > 0 ||
        m.weightKg !== undefined
      ) {
        metricDates.add(dateStr);
      }
    }

    const allDates = new Set<string>([...foodDates, ...exerciseDates, ...metricDates]);
    const map = new Map<string, DateRecordLevel>();
    allDates.forEach((d) => {
      const score =
        (foodDates.has(d) ? 1 : 0) +
        (exerciseDates.has(d) ? 1 : 0) +
        (metricDates.has(d) ? 1 : 0);
      if (score >= 3) map.set(d, 3);
      else if (score === 2) map.set(d, 2);
      else if (score === 1) map.set(d, 1);
    });
    return map;
  }, [state.foodLogs, state.exerciseLogs, state.bodyMetrics]);

  // 按当前界面架构的导航页签顺序驱动横向滑页容器（暖砂律动与素简清单为 4 页签，其余 7 套为 5 页签）
  const pagerTabs = useMemo<readonly AppView[]>(() => {
    if (layoutId === 'sand_bento' || layoutId === 'zen_list') {
      return ['home', 'diet', 'trends', 'settings'] as const;
    }
    return ['home', 'diet', 'exercise', 'trends', 'settings'] as const;
  }, [layoutId]);

  const navigateView = (next: AppView, source: 'tap' | 'swipe' = 'tap') => {
    if (next === activeView) return;
    const fromIdx = pagerTabs.indexOf(activeView);
    const toIdx = pagerTabs.indexOf(next);
    const dir: 1 | -1 = toIdx >= fromIdx ? 1 : -1;
    setNavAnim((prev) => ({ mode: source, dir, nonce: prev.nonce + 1 }));
    setActiveView(next);
  };

  useEffect(() => {
    if (!pagerTabs.includes(activeView)) {
      setActiveView('home');
    }
  }, [pagerTabs, activeView]);

  const targetsRef = useRef(targets);
  targetsRef.current = targets;
  const hasAnyUserDataRef = useRef(hasAnyUserData);
  hasAnyUserDataRef.current = hasAnyUserData;
  const dailyAutoRunningRef = useRef(false);

  // 每日定时自动复盘（各国早餐初始时间，如中国 06:30，复盘 [前日早餐初始时间, 当日早餐初始时间 - 1 秒] 完整生理周期；零数据绝不自动调用）
  useEffect(() => {
    let timerId: number | null = null;
    let disposed = false;

    const runDailyScheduledIfDue = async () => {
      if (disposed || dailyAutoRunningRef.current) return;
      const curState = latestStateRef.current;
      const activeModel = getActiveVisionModel(curState.profile.visionSettings);
      const hasData = hasAnyUserDataRef.current;
      const decision = shouldRunDailyReviewAutoCall({
        now: new Date(),
        countryCode: curState.profile.countryCode,
        model: activeModel,
        hasUserData: hasData,
      });
      if (!decision.shouldRun || !activeModel) return;

      dailyAutoRunningRef.current = true;
      markDailyReviewRunDone(decision.dateStr, activeModel, curState.profile.countryCode);
      try {
        await verifyCountryStandardsWithAI({
          countryCode: curState.profile.countryCode,
          gender: curState.profile.gender,
          age: curState.profile.age,
          visionSettings: curState.profile.visionSettings,
          hasUserData: hasData,
        }).catch(() => null);

        const cycle = collectDailyReviewCycleSnapshot({
          reviewDateStr: decision.dateStr,
          countryCode: curState.profile.countryCode,
          foodLogs: curState.foodLogs,
          exerciseLogs: curState.exerciseLogs,
          bodyMetrics: curState.bodyMetrics,
        });
        const trends = buildCompressedHealthTrends({
          referenceDate: cycle.reviewTargetDate,
          foodLogs: curState.foodLogs,
          exerciseLogs: curState.exerciseLogs,
          bodyMetrics: cycle.windowBodyMetrics,
          targets: targetsRef.current,
        });
        const cycleRec = calculateDailyExerciseRecommendation({
          profile: curState.profile,
          targets: targetsRef.current,
          selectedDate: cycle.reviewTargetDate,
          foodLogs: curState.foodLogs,
          exerciseLogs: curState.exerciseLogs,
          bodyMetrics: cycle.windowBodyMetrics,
        });
        if (cycleRec.isActive && cycle.hasWindowData) {
          await getAiExerciseRecommendation({
            profile: curState.profile,
            targets: targetsRef.current,
            scientificRec: cycleRec,
            dayFoods: cycle.windowFoods,
            dayExercises: cycle.windowExercises,
            compressedTrendsSegment: trends.compactSegment,
            urineColorLevel: cycle.windowBodyMetrics[cycle.reviewTargetDate]?.urineColorLevel,
            hasUserData: hasData,
          }).catch(() => null);
        }

        const cycleMetric = cycle.windowBodyMetrics[cycle.reviewTargetDate];
        const hasToiletInCycle =
          cycle.windowBowels.length > 0 ||
          (cycleMetric?.urinationCount ?? 0) > 0 ||
          cycleMetric?.urineColorLevel !== undefined ||
          (cycleMetric?.urineSymptoms?.length ?? 0) > 0;
        if (hasToiletInCycle) {
          const prevBeforeCycle = shiftDateStr(cycle.reviewTargetDate, -1);
          await verifyToiletHealthWithAI({
            countryCode: curState.profile.countryCode,
            gender: curState.profile.gender,
            age: curState.profile.age ?? 25,
            selectedDate: cycle.reviewTargetDate,
            bodyMetrics: cycle.windowBodyMetrics,
            dayFoods: cycle.windowFoods,
            prevDayFoods: curState.foodLogs.filter((f) => f.date === prevBeforeCycle),
            visionSettings: curState.profile.visionSettings,
            hasUserData: hasData,
          }).catch(() => null);
        }
      } finally {
        dailyAutoRunningRef.current = false;
        if (!disposed) {
          window.dispatchEvent(new Event(AI_DAILY_SYNC_EVENT));
        }
      }
    };

    const armNextReviewTimer = () => {
      if (timerId !== null) window.clearTimeout(timerId);
      const delay = msUntilNextDailyReview(new Date(), latestStateRef.current.profile.countryCode);
      timerId = window.setTimeout(() => {
        void runDailyScheduledIfDue().finally(() => {
          if (!disposed) armNextReviewTimer();
        });
      }, delay);
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void runDailyScheduledIfDue();
        armNextReviewTimer();
      }
    };

    void runDailyScheduledIfDue();
    armNextReviewTimer();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      disposed = true;
      if (timerId !== null) window.clearTimeout(timerId);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [state.profile.countryCode]);

  const dailyExerciseRec = useMemo(
    () =>
      calculateDailyExerciseRecommendation({
        profile: state.profile,
        targets,
        selectedDate,
        foodLogs: state.foodLogs,
        exerciseLogs: state.exerciseLogs,
        bodyMetrics: state.bodyMetrics,
      }),
    [state.profile, targets, selectedDate, state.foodLogs, state.exerciseLogs, state.bodyMetrics]
  );

  const recommendedSteps = useMemo(() => {
    if (dailyExerciseRec.isActive) return dailyExerciseRec.recommendedSteps;
    const custom = state.profile.healthGoals?.targetSteps;
    if (custom && custom >= 500) return custom;
    return getRecommendedDailySteps(state.profile.countryCode, state.profile.age).target;
  }, [
    dailyExerciseRec.isActive,
    dailyExerciseRec.recommendedSteps,
    state.profile.countryCode,
    state.profile.age,
    state.profile.healthGoals?.targetSteps,
  ]);

  const bmi = useMemo(
    () =>
      calculateBmiAssessment(
        state.profile.weightKg,
        state.profile.heightCm,
        state.profile.countryCode,
        state.profile.age
      ),
    [state.profile.weightKg, state.profile.heightCm, state.profile.countryCode, state.profile.age]
  );

  const lateNightAdvice = useMemo(
    () => getMonthlyLateNightAdvice(state.foodLogs, selectedDate, bmi),
    [state.foodLogs, selectedDate, bmi]
  );

  const dayFoods = useMemo(
    () => state.foodLogs.filter((f) => f.date === selectedDate),
    [state.foodLogs, selectedDate]
  );

  const yesterdayFoods = useMemo(() => {
    const yStr = shiftDateStr(selectedDate, -1);
    return state.foodLogs.filter((f) => f.date === yStr);
  }, [state.foodLogs, selectedDate]);

  const dayExercises = useMemo(
    () => state.exerciseLogs.filter((e) => e.date === selectedDate),
    [state.exerciseLogs, selectedDate]
  );

  const dayMetric: DailyBodyMetric = useMemo(
    () => state.bodyMetrics[selectedDate] ?? { date: selectedDate, waterMl: 0 },
    [state.bodyMetrics, selectedDate]
  );

  const sleepSchedule = useMemo(
    () => resolveEffectiveSleepSchedule(selectedDate, state.bodyMetrics),
    [selectedDate, state.bodyMetrics]
  );

  const smartCurrentMeal = useMemo(
    () =>
      resolveSmartMealClassification({
        countryCode: state.profile.countryCode,
        minutesOfDay: clock.minutesOfDay,
        dayFoods,
        wakeTimeStr: sleepSchedule.wakeTimeStr,
        bedTimeStr: sleepSchedule.bedTimeStr,
      }),
    [state.profile.countryCode, clock.minutesOfDay, dayFoods, sleepSchedule]
  );

  const remainingBudget = useMemo(() => {
    const sum = summarizeFoodLogs(dayFoods);
    const burned = dayExercises.reduce((s, e) => s + e.caloriesBurned, 0);
    return {
      calories: targets.calories + burned - sum.calories,
      protein: targets.protein - sum.protein,
      carbs: targets.carbs - sum.carbs,
      fat: targets.fat - sum.fat,
    };
  }, [dayFoods, dayExercises, targets]);

  const mealCarbStatuses = useMemo(
    () =>
      getDailyMealCarbStatuses(
        state.profile.countryCode,
        state.profile.gender,
        dayFoods,
        state.profile.age
      ),
    [state.profile.countryCode, state.profile.gender, dayFoods, state.profile.age]
  );

  const openDietModal = (tab: 'scan' | 'search' = 'search', mealType?: MealType) => {
    setDietModalTab(tab);
    setDietModalMeal(mealType ?? smartCurrentMeal.mealType);
    setDietModalOpen(true);
  };

  const handleAddWaterEntry = (entry: AddWaterEntryInput) => {
    setState((prev) => {
      const ex = prev.bodyMetrics[selectedDate] ?? { date: selectedDate, waterMl: 0 };
      const { metric: nextMetric } = appendWaterLogEntry(ex, entry);
      return {
        ...prev,
        bodyMetrics: {
          ...prev.bodyMetrics,
          [selectedDate]: nextMetric,
        },
      };
    });
  };

  const handleDeleteWaterEntry = (entryId: string) => {
    setState((prev) => {
      const ex = prev.bodyMetrics[selectedDate] ?? { date: selectedDate, waterMl: 0 };
      return {
        ...prev,
        bodyMetrics: {
          ...prev.bodyMetrics,
          [selectedDate]: deleteWaterLogEntry(ex, entryId),
        },
      };
    });
  };

  const handleUpdateWaterEntryTime = (entryId: string, time: string) => {
    setState((prev) => {
      const ex = prev.bodyMetrics[selectedDate] ?? { date: selectedDate, waterMl: 0 };
      return {
        ...prev,
        bodyMetrics: {
          ...prev.bodyMetrics,
          [selectedDate]: updateWaterLogTime(ex, entryId, time),
        },
      };
    });
  };

  const handleResetWater = () => {
    setState((prev) => {
      const ex = prev.bodyMetrics[selectedDate] ?? { date: selectedDate, waterMl: 0 };
      return {
        ...prev,
        bodyMetrics: {
          ...prev.bodyMetrics,
          [selectedDate]: resetDayWater(ex),
        },
      };
    });
  };

  const handleChangeWaterDelta = (deltaMl: number) => {
    setState((prev) => {
      const ex = prev.bodyMetrics[selectedDate] ?? { date: selectedDate, waterMl: 0 };
      if (deltaMl > 0) {
        const live = getCountryClockInfo(prev.profile.countryCode, new Date());
        const cups =
          prev.profile.waterCups && prev.profile.waterCups.length > 0
            ? prev.profile.waterCups
            : DEFAULT_WATER_CUPS;
        const activeCup =
          cups.find((c) => c.id === prev.profile.activeWaterCupId) ??
          cups.find((c) => c.capacityMl === prev.profile.customWaterCupMl) ??
          cups[0];
        const { metric: nextMetric } = appendWaterLogEntry(ex, {
          ml: deltaMl,
          time: live.timeStr,
          cupName: activeCup?.name,
          source: 'quick',
        });
        return {
          ...prev,
          bodyMetrics: {
            ...prev.bodyMetrics,
            [selectedDate]: nextMetric,
          },
        };
      }
      if (deltaMl < 0) {
        return {
          ...prev,
          bodyMetrics: {
            ...prev.bodyMetrics,
            [selectedDate]: subtractWaterMl(ex, -deltaMl),
          },
        };
      }
      return prev;
    });
  };

  const handleSaveBodyMetric = (updated: DailyBodyMetric) => {
    setState((prev) => ({
      ...prev,
      profile:
        updated.date === clock.dateStr
          ? {
              ...prev.profile,
              weightKg: updated.weightKg ?? prev.profile.weightKg,
              bodyFatPct: updated.bodyFatPct ?? prev.profile.bodyFatPct,
              waistCm: updated.waistCm ?? prev.profile.waistCm,
            }
          : prev.profile,
      bodyMetrics: { ...prev.bodyMetrics, [updated.date]: updated },
    }));
  };

  const resolveSensorSteps = (m: DailyBodyMetric): number =>
    Math.max(m.sensorSteps ?? 0, m.steps ?? 0);

  const effectiveDaySteps = resolveSensorSteps(dayMetric);

  const applySensorStepDelta = (deltaSteps: number) => {
    if (deltaSteps <= 0) return;
    setState((prev) => {
      const live = getCountryClockInfo(prev.profile.countryCode, new Date());
      const todayKey = live.dateStr;
      const nowStr = live.timeStr;
      const ex = prev.bodyMetrics[todayKey] ?? { date: todayKey, waterMl: 0 };
      const nextSteps = Math.min(200000, resolveSensorSteps(ex) + deltaSteps);
      const nextState: AppState = {
        ...prev,
        bodyMetrics: {
          ...prev.bodyMetrics,
          [todayKey]: {
            ...ex,
            sensorSteps: nextSteps,
            steps: nextSteps,
            stepsSource: 'sensor',
            stepsSyncedAt: nowStr,
          },
        },
      };
      latestStateRef.current = nextState;
      saveAppState(nextState);
      return nextState;
    });
  };

  const handleCalibrateDaySteps = (nextSteps: number) => {
    const clean = Math.max(0, Math.min(200000, Math.round(nextSteps)));
    setState((prev) => {
      const live = getCountryClockInfo(prev.profile.countryCode, new Date());
      const ex = prev.bodyMetrics[selectedDate] ?? { date: selectedDate, waterMl: 0 };
      const nextState: AppState = {
        ...prev,
        bodyMetrics: {
          ...prev.bodyMetrics,
          [selectedDate]: {
            ...ex,
            steps: clean,
            sensorSteps: clean,
            stepsSource: 'sensor',
            stepsSyncedAt: live.timeStr,
          },
        },
      };
      latestStateRef.current = nextState;
      saveAppState(nextState);
      return nextState;
    });
    if (selectedDate === clock.dateStr) {
      void pedometerRef.current?.calibrateToday?.(clean);
    }
  };

  const applyNativeDailySteps = (dailySteps: Record<string, number>) => {
    if (!dailySteps || Object.keys(dailySteps).length === 0) return;
    setState((prev) => {
      const live = getCountryClockInfo(prev.profile.countryCode, new Date());
      const nextMetrics = mergeNativeDailyStepsIntoMetrics(
        prev.bodyMetrics,
        dailySteps,
        live.timeStr
      );
      if (nextMetrics === prev.bodyMetrics) return prev;
      const nextState: AppState = {
        ...prev,
        bodyMetrics: nextMetrics,
      };
      latestStateRef.current = nextState;
      saveAppState(nextState);
      return nextState;
    });
  };

  const startPedometerSession = async (isCancelled?: () => boolean): Promise<boolean> => {
    if (pedometerRef.current) return true;
    if (pedometerStartingRef.current) return false;
    pedometerStartingRef.current = true;
    try {
      setStepTrackingError(null);
      const ctrl = await startRealtimePedometer(
        (deltaSteps) => {
          if (isCancelled?.()) return;
          applySensorStepDelta(deltaSteps);
        },
        (errMsg) => {
          if (isCancelled?.()) return;
          setStepTrackingError(errMsg);
          pedometerRef.current?.stop({ persistDisabled: false });
          pedometerRef.current = null;
        },
        undefined,
        {
          onDailyStepsSync: (daily) => {
            if (!isCancelled?.()) applyNativeDailySteps(daily);
          },
          onBeforeHide: flushStateImmediately,
        }
      );
      if (isCancelled?.()) {
        ctrl?.stop({ persistDisabled: false });
        return false;
      }
      if (ctrl) {
        pedometerRef.current = ctrl;
        return true;
      }
      return false;
    } finally {
      pedometerStartingRef.current = false;
    }
  };

  // 默认始终开启实时计步（含断网离线 PWA 与原生外壳），并在返回前台时自动恢复权限/重建失活会话
  useEffect(() => {
    let cancelled = false;

    const recoverOnForegroundIfStopped = async () => {
      if (cancelled || pedometerRef.current || pedometerStartingRef.current) return;
      if (requiresMotionGesturePermission()) return;

      const nativeBridge = resolveNativePedometerBridge();
      if (nativeBridge) {
        if (typeof nativeBridge.getStatus === 'function') {
          try {
            const st = await nativeBridge.getStatus();
            if (cancelled || st?.permissionState === 'denied') return;
          } catch {
            // 状态探测异常时直接尝试重启会话
          }
        }
        if (!cancelled && !pedometerRef.current) {
          void startPedometerSession(() => cancelled);
        }
        return;
      }

      if (checkPedometerSupport() === 'supported') {
        void startPedometerSession(() => cancelled);
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flushStateImmediately();
      } else if (document.visibilityState === 'visible') {
        void recoverOnForegroundIfStopped();
      }
    };
    const onPageHide = () => {
      flushStateImmediately();
    };
    const onForegroundResume = () => {
      void recoverOnForegroundIfStopped();
    };

    document.addEventListener('visibilitychange', onVisibility);
    document.addEventListener('resume', onForegroundResume);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onForegroundResume);
    window.addEventListener('focus', onForegroundResume);

    if (!pedometerRef.current) {
      if (requiresMotionGesturePermission()) {
        const activateOnFirstGesture = () => {
          window.removeEventListener('touchend', activateOnFirstGesture, true);
          window.removeEventListener('click', activateOnFirstGesture, true);
          if (cancelled || pedometerRef.current) return;
          void startPedometerSession(() => cancelled);
        };
        window.addEventListener('touchend', activateOnFirstGesture, { capture: true, once: true });
        window.addEventListener('click', activateOnFirstGesture, { capture: true, once: true });
        return () => {
          cancelled = true;
          window.removeEventListener('touchend', activateOnFirstGesture, true);
          window.removeEventListener('click', activateOnFirstGesture, true);
          document.removeEventListener('visibilitychange', onVisibility);
          document.removeEventListener('resume', onForegroundResume);
          window.removeEventListener('pagehide', onPageHide);
          window.removeEventListener('pageshow', onForegroundResume);
          window.removeEventListener('focus', onForegroundResume);
        };
      }

      void startPedometerSession(() => cancelled);
    }

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVisibility);
      document.removeEventListener('resume', onForegroundResume);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onForegroundResume);
      window.removeEventListener('focus', onForegroundResume);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleUpdateFood = (updated: FoodLogEntry) => {
    setState((prev) => ({
      ...prev,
      foodLogs: prev.foodLogs.map((f) => (f.id === updated.id ? updated : f)),
    }));
  };

  const layoutProps = {
    todayStr: clock.dateStr,
    selectedDate,
    onChangeDate: setSelectedDate,
    onOpenDateJump: () => setDateJumpOpen(true),
    countryName: countryStd.name,
    targets,
    lateNightAdvice,
    customCupMl: state.profile.customWaterCupMl,
    recommendedSteps,
    dayFoods,
    dayExercises,
    dayMetric: { ...dayMetric, steps: effectiveDaySteps },
    pendingSleep: state.pendingSleep,
    onChangeWaterDelta: handleChangeWaterDelta,
    onOpenWaterModal: () => setWaterModalOpen(true),
    onOpenSleepModal: () => openSleepModal(),
    onOpenStepsModal: () => setStepsModalOpen(true),
    onOpenToiletModal: () => setToiletModalOpen(true),
    onEditFood: (entry: FoodLogEntry) => setEditingFood(entry),
    onDeleteFood: (id: string) =>
      setState((prev) => ({ ...prev, foodLogs: prev.foodLogs.filter((f) => f.id !== id) })),
    onDeleteExercise: (id: string) =>
      setState((prev) => ({ ...prev, exerciseLogs: prev.exerciseLogs.filter((e) => e.id !== id) })),
    onOpenDietModal: openDietModal,
    onOpenExerciseModal: () => setExerciseModalOpen(true),
    onNavigateView: setActiveView,
  };

  const renderHomeByLayout = () => {
    const view = (() => {
      switch (layoutId) {
        case 'aura_ring':
          return <AuraRingLayout {...layoutProps} />;
        case 'sand_bento':
          return <SandBentoLayout {...layoutProps} />;
        case 'side_rail':
          return <SideRailLayout {...layoutProps} />;
        case 'top_deck':
          return <TopDeckLayout {...layoutProps} />;
        case 'mocha_ledger':
          return <MochaLedgerLayout {...layoutProps} />;
        case 'carbon_focus':
          return <CarbonFocusLayout {...layoutProps} />;
        case 'horizon_split':
          return <HorizonSplitLayout {...layoutProps} />;
        case 'card_stack':
          return <CardStackLayout {...layoutProps} />;
        case 'zen_list':
          return <ZenListLayout {...layoutProps} />;
      }
    })();

    return (
      <div className="space-y-3">
        <MealClockBanner
          countryCode={state.profile.countryCode}
          clock={clock}
          selectedDate={selectedDate}
          dayFoods={dayFoods}
          dayMetric={dayMetric}
          pendingSleep={state.pendingSleep}
          sleepSchedule={sleepSchedule}
          currentSlotCarb={mealCarbStatuses[smartCurrentMeal.mealType]}
          onQuickLogMeal={(meal) => openDietModal('search', meal)}
          onQuickStartSleep={handleQuickStartSleep}
          onQuickCompletePendingSleep={handleQuickCompletePendingSleep}
          onOpenSleepModal={() => openSleepModal()}
        />
        {view}
        <DailyExerciseSummaryBar
          recommendation={dailyExerciseRec}
          hasAi={hasConfiguredAiModel(state.profile.visionSettings)}
          onOpenDetail={() => setExerciseRecModalOpen(true)}
        />
      </div>
    );
  };

  const renderPane = (tab: AppView, isActive: boolean) => {
    if (tab === 'home') return renderHomeByLayout();
    if (tab === 'diet') {
      return (
        <DietSectionView
          countryCode={state.profile.countryCode}
          dayFoods={dayFoods}
          targets={targets}
          mealCarbStatuses={mealCarbStatuses}
          lateNightAdvice={lateNightAdvice}
          onEditFood={setEditingFood}
          onDeleteFood={layoutProps.onDeleteFood}
          onOpenDietModal={openDietModal}
          onOpenFoodLibrary={() => setFoodLibraryOpen(true)}
          onSaveMealAsTemplate={(tpl: MealTemplate) =>
            setState((prev) => ({ ...prev, mealTemplates: [tpl, ...prev.mealTemplates] }))
          }
        />
      );
    }
    if (tab === 'exercise') {
      return (
        <ExerciseSectionView
          profile={state.profile}
          targets={targets}
          dayFoods={dayFoods}
          dayExercises={dayExercises}
          allExercises={state.exerciseLogs}
          dailyExerciseRec={dailyExerciseRec}
          hasUserData={hasAnyUserData}
          steps={effectiveDaySteps}
          recommendedSteps={recommendedSteps}
          heightCm={state.profile.heightCm}
          weightKg={state.profile.weightKg}
          onOpenDietModal={() => openDietModal('search')}
          onOpenStepsModal={() => setStepsModalOpen(true)}
          onOpenExerciseModal={() => setExerciseModalOpen(true)}
          onOpenWaterModal={() => setWaterModalOpen(true)}
          onOpenSettings={openSettingsForAi}
          onDeleteExercise={layoutProps.onDeleteExercise}
        />
      );
    }
    if (tab === 'trends') {
      return (
        <TrendsTab
          layoutId={layoutId}
          profile={state.profile}
          todayStr={clock.dateStr}
          countryName={countryStd.name}
          foodLogs={state.foodLogs}
          exerciseLogs={state.exerciseLogs}
          bodyMetrics={state.bodyMetrics}
          targets={targets}
          lateNightAdvice={lateNightAdvice}
          onOpenSleepModal={() => openSleepModal()}
          onOpenStepsModal={() => setStepsModalOpen(true)}
          onOpenToiletModal={() => setToiletModalOpen(true)}
          onSaveBodyMetric={handleSaveBodyMetric}
          onJumpToDate={(dateStr) => {
            setSelectedDate(dateStr);
            setActiveView('home');
          }}
        />
      );
    }
    return (
      <SettingsTab
        state={state}
        isActive={isActive}
        autoFocusAi={settingsAutoFocusAi}
        onConsumeAutoFocusAi={() => setSettingsAutoFocusAi(false)}
        onUpdateProfile={(profile: UserProfile) => setState((prev) => ({ ...prev, profile }))}
        onImportState={(next) => setState(next)}
        onResetAllLogs={() => {
          const fresh = clearAllAppStorage();
          viewScrollMapRef.current = {};
          setState(fresh);
          setSelectedDate(getCountryClockInfo(fresh.profile.countryCode).dateStr);
          void pedometerRef.current?.calibrateToday?.(0);
        }}
      />
    );
  };

  const viewTitle =
    activeView === 'home'
      ? '今日'
      : activeView === 'diet'
        ? '饮食'
        : activeView === 'exercise'
          ? '运动'
          : activeView === 'trends'
            ? '趋势'
            : '设置';

  const modals = (
    <>
      {dietModalOpen && (
        <DietModal
          isOpen={dietModalOpen}
          initialTab={dietModalTab}
          initialMealType={dietModalMeal}
          selectedDate={selectedDate}
          currentTimeStr={clock.timeStr}
          countryCode={state.profile.countryCode}
          remainingBudget={remainingBudget}
          mealCarbStatuses={mealCarbStatuses}
          lateNightAdvice={lateNightAdvice}
          customFoods={state.customFoods}
          dayFoods={dayFoods}
          sleepSchedule={sleepSchedule}
          allFoodLogs={state.foodLogs}
          yesterdayFoods={yesterdayFoods}
          visionSettings={state.profile.visionSettings}
          onClose={() => setDietModalOpen(false)}
          onAddFoodLogs={(entries: FoodLogEntry[]) =>
            setState((prev) => ({ ...prev, foodLogs: [...entries, ...prev.foodLogs] }))
          }
          onSaveCustomFood={(item: FoodItem) =>
            setState((prev) => {
              const exists = prev.customFoods.some((f) => f.id === item.id);
              return {
                ...prev,
                customFoods: exists
                  ? prev.customFoods.map((f) => (f.id === item.id ? item : f))
                  : [item, ...prev.customFoods],
              };
            })
          }
          onOpenSettings={openSettingsForAi}
        />
      )}
      {foodLibraryOpen && (
        <FoodLibraryModal
          isOpen={foodLibraryOpen}
          countryCode={state.profile.countryCode}
          customFoods={state.customFoods}
          favoriteFoodIds={state.favoriteFoodIds ?? []}
          favoriteBrands={state.favoriteBrands ?? []}
          visionSettings={state.profile.visionSettings}
          onClose={() => setFoodLibraryOpen(false)}
          onSaveCustomFood={(item: FoodItem) =>
            setState((prev) => {
              const exists = prev.customFoods.some((f) => f.id === item.id);
              return {
                ...prev,
                customFoods: exists
                  ? prev.customFoods.map((f) => (f.id === item.id ? item : f))
                  : [item, ...prev.customFoods],
              };
            })
          }
          onDeleteCustomFood={(id: string) =>
            setState((prev) => ({
              ...prev,
              customFoods: prev.customFoods.filter((f) => f.id !== id),
              favoriteFoodIds: (prev.favoriteFoodIds ?? []).filter((fid) => fid !== id),
            }))
          }
          onToggleFavoriteFood={(foodId: string) =>
            setState((prev) => {
              const cur = prev.favoriteFoodIds ?? [];
              const exists = cur.includes(foodId);
              return {
                ...prev,
                favoriteFoodIds: exists ? cur.filter((id) => id !== foodId) : [...cur, foodId],
              };
            })
          }
          onToggleFavoriteBrand={(brand: string) =>
            setState((prev) => {
              const cur = prev.favoriteBrands ?? [];
              const exists = cur.includes(brand);
              return {
                ...prev,
                favoriteBrands: exists ? cur.filter((b) => b !== brand) : [...cur, brand],
              };
            })
          }
          onOpenSettings={openSettingsForAi}
        />
      )}
      {editingFood && (
        <EditFoodModal
          key={editingFood.id}
          entry={editingFood}
          remainingBudget={{
            calories: remainingBudget.calories + editingFood.calories,
            protein: remainingBudget.protein + editingFood.protein,
            carbs: remainingBudget.carbs + editingFood.carbs,
            fat: remainingBudget.fat + editingFood.fat,
          }}
          mealCarbStatuses={mealCarbStatuses}
          onClose={() => setEditingFood(null)}
          onSave={handleUpdateFood}
          onDelete={layoutProps.onDeleteFood}
        />
      )}
      {exerciseModalOpen && (
        <ExerciseModal
          isOpen={exerciseModalOpen}
          selectedDate={selectedDate}
          userWeightKg={state.profile.weightKg}
          recentStrengthLogs={state.exerciseLogs}
          onClose={() => setExerciseModalOpen(false)}
          onAddExercise={(entry: ExerciseLogEntry) =>
            setState((prev) => ({
              ...prev,
              exerciseLogs: [
                {
                  ...entry,
                  time: getCountryClockInfo(prev.profile.countryCode, new Date()).timeStr,
                },
                ...prev.exerciseLogs,
              ],
            }))
          }
        />
      )}
      {dateJumpOpen && (
        <DateJumpModal
          isOpen={dateJumpOpen}
          todayStr={clock.dateStr}
          selectedDate={selectedDate}
          recordedDateLevels={recordedDateLevels}
          onSelectDate={(d) => setSelectedDate(d)}
          onClose={() => setDateJumpOpen(false)}
        />
      )}
      {waterModalOpen && (
        <HydrationModal
          isOpen={waterModalOpen}
          countryCode={state.profile.countryCode}
          currentTimeStr={clock.timeStr}
          waterMl={dayMetric.waterMl}
          waterLogs={dayMetric.waterLogs}
          targetMl={targets.waterMl}
          customCupMl={state.profile.customWaterCupMl}
          waterCups={state.profile.waterCups}
          activeWaterCupId={state.profile.activeWaterCupId}
          visionSettings={state.profile.visionSettings}
          onClose={() => setWaterModalOpen(false)}
          onAddWaterEntry={handleAddWaterEntry}
          onDeleteWaterEntry={handleDeleteWaterEntry}
          onUpdateWaterEntryTime={handleUpdateWaterEntryTime}
          onResetWater={handleResetWater}
          onUpdateCustomCupMl={(cupMl) =>
            setState((prev) => ({
              ...prev,
              profile: { ...prev.profile, customWaterCupMl: cupMl },
            }))
          }
          onUpdateWaterCups={(waterCups, nextActiveId) =>
            setState((prev) => ({
              ...prev,
              profile: {
                ...prev.profile,
                waterCups,
                activeWaterCupId: nextActiveId ?? prev.profile.activeWaterCupId,
              },
            }))
          }
          onOpenSettings={openSettingsForAi}
        />
      )}
      {sleepModalOpen && (
        <SleepModal
          isOpen={sleepModalOpen}
          initialTab={sleepModalInitialTab}
          metric={dayMetric}
          countryCode={state.profile.countryCode}
          countryName={countryStd.name}
          todayStr={clock.dateStr}
          currentTimeStr={clock.timeStr}
          sleepRangeH={[targets.sleepMinH, targets.sleepMaxH]}
          pendingSleep={state.pendingSleep}
          onClose={() => {
            setSleepModalOpen(false);
            setSleepModalInitialTab(undefined);
          }}
          onSave={handleSaveBodyMetric}
          onQuickAddNap={handleQuickAddNap}
          onRecordBedtime={handleRecordBedtime}
          onCancelPendingSleep={() =>
            setState((prev) => ({ ...prev, pendingSleep: null }))
          }
          onCompletePendingSleep={handleCompletePendingSleep}
        />
      )}
      {sleepToast && (
        <div
          className="fixed inset-x-0 z-40 flex justify-center px-4 pointer-events-none"
          style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 5.25rem)' }}
        >
          <div className="pointer-events-auto t-modal-glass rounded-full px-3.5 py-2 shadow-lg flex items-center gap-2.5 text-xs font-bold tabular-nums max-w-full">
            <Moon className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--t-sleep)' }} />
            <span className="truncate">{sleepToast.message}</span>
            <button
              type="button"
              onClick={() => openSleepModal(sleepToast.editTab)}
              className="px-2 py-0.5 rounded-full t-pill-soft text-[11px] font-bold shrink-0 active:scale-95 transition"
            >
              调整
            </button>
            <button
              type="button"
              onClick={() => {
                const fn = sleepToast.undo;
                dismissSleepToast();
                fn();
              }}
              className="px-2 py-0.5 rounded-full t-card-muted text-[11px] font-bold shrink-0 active:scale-95 transition"
            >
              撤销
            </button>
          </div>
        </div>
      )}
      {stepsModalOpen && (
        <StepsModal
          isOpen={stepsModalOpen}
          steps={effectiveDaySteps}
          stepsSyncedAt={dayMetric.stepsSyncedAt}
          targetSteps={state.profile.healthGoals?.targetSteps}
          dynamicRec={dailyExerciseRec}
          countryCode={state.profile.countryCode}
          age={state.profile.age ?? 25}
          heightCm={state.profile.heightCm}
          weightKg={state.profile.weightKg}
          trackingError={stepTrackingError}
          onCalibrateSteps={handleCalibrateDaySteps}
          onClose={() => setStepsModalOpen(false)}
        />
      )}
      {exerciseRecModalOpen && (
        <DailyExerciseRecommendationModal
          isOpen={exerciseRecModalOpen}
          recommendation={dailyExerciseRec}
          profile={state.profile}
          targets={targets}
          dayFoods={dayFoods}
          dayExercises={dayExercises}
          hasUserData={hasAnyUserData}
          onOpenDietModal={() => {
            setExerciseRecModalOpen(false);
            openDietModal('search');
          }}
          onOpenStepsModal={() => {
            setExerciseRecModalOpen(false);
            setStepsModalOpen(true);
          }}
          onOpenExerciseModal={() => {
            setExerciseRecModalOpen(false);
            setExerciseModalOpen(true);
          }}
          onOpenWaterModal={() => {
            setExerciseRecModalOpen(false);
            setWaterModalOpen(true);
          }}
          onOpenSettings={openSettingsForAi}
          onClose={() => setExerciseRecModalOpen(false)}
        />
      )}
      {toiletModalOpen && (
        <ToiletModal
          isOpen={toiletModalOpen}
          selectedDate={selectedDate}
          currentTimeStr={clock.timeStr}
          countryCode={state.profile.countryCode}
          gender={state.profile.gender}
          age={state.profile.age ?? 25}
          bodyMetrics={state.bodyMetrics}
          dayFoods={dayFoods}
          prevDayFoods={yesterdayFoods}
          visionSettings={state.profile.visionSettings}
          hasUserData={hasAnyUserData}
          onSaveMetric={handleSaveBodyMetric}
          onClose={() => setToiletModalOpen(false)}
        />
      )}
    </>
  );

  // 架构 3：纵轴画廊（点击=左侧磁吸冲刺+竖锚绽放，滑动=120Hz 垂直电梯井升降）
  if (layoutId === 'side_rail') {
    return (
      <div
        style={themeStyle}
        data-theme-mode={colorTheme.isDark ? 'dark' : 'light'}
        className="t-page h-[100dvh] w-full overflow-hidden flex justify-center"
      >
        <div className="w-full max-w-lg h-full relative overflow-hidden">
          <SideRailNav
            activeView={activeView}
            navAnim={navAnim}
            swipeProgressListenerRef={navSwipeProgressRef}
            onSelectView={(v) => navigateView(v, 'tap')}
            onOpenCamera={() => openDietModal('scan')}
          />
          <SwipeablePager
            tabs={pagerTabs}
            activeTab={activeView}
            onChangeTab={navigateView}
            swipeProgressListenerRef={navSwipeProgressRef}
            savedScrollMap={viewScrollMapRef}
            paneInnerClassName="pl-[68px] pr-3.5 scroll-pad-no-header safe-bottom"
            renderPane={renderPane}
          />
        </div>
        {modals}
        <div id="app-modal-root" />
      </div>
    );
  }

  // 架构 5：脉动时序（点击=灵动岛绽放点头，滑动=波纹顺势推展）
  if (layoutId === 'mocha_ledger') {
    return (
      <div
        style={themeStyle}
        data-theme-mode={colorTheme.isDark ? 'dark' : 'light'}
        className="t-page h-[100dvh] w-full overflow-hidden flex flex-col items-center"
      >
        <div className="w-full max-w-lg h-full relative overflow-hidden">
          <SwipeablePager
            tabs={pagerTabs}
            activeTab={activeView}
            onChangeTab={navigateView}
            swipeProgressListenerRef={navSwipeProgressRef}
            savedScrollMap={viewScrollMapRef}
            paneInnerClassName="px-4 scroll-pad-no-header scroll-pad-bottom-float"
            renderPane={renderPane}
          />
          <MochaPulseBottomNav
            activeView={activeView}
            navAnim={navAnim}
            swipeProgressListenerRef={navSwipeProgressRef}
            onSelectView={(v) => navigateView(v, 'tap')}
          />
        </div>
        {modals}
        <div id="app-modal-root" />
      </div>
    );
  }

  // 架构 4：简报视窗（顶栏高度与层境浮坞统一为 h-10；点击=活字印章落墨+墨线中展，滑动=120Hz 游标卡尺横穿）
  if (layoutId === 'top_deck') {
    return (
      <div
        style={themeStyle}
        data-theme-mode={colorTheme.isDark ? 'dark' : 'light'}
        className="t-page h-[100dvh] w-full overflow-hidden flex flex-col items-center"
      >
        <div className="w-full max-w-lg h-full relative overflow-hidden">
          <TopDeckHeaderNav
            activeView={activeView}
            navAnim={navAnim}
            swipeProgressListenerRef={navSwipeProgressRef}
            onSelectView={(v) => navigateView(v, 'tap')}
            onOpenCamera={() => openDietModal('scan')}
          />
          <SwipeablePager
            tabs={pagerTabs}
            activeTab={activeView}
            onChangeTab={navigateView}
            swipeProgressListenerRef={navSwipeProgressRef}
            savedScrollMap={viewScrollMapRef}
            paneInnerClassName="px-4 scroll-pad-top-header-slim safe-bottom"
            renderPane={renderPane}
          />
        </div>
        {modals}
        <div id="app-modal-root" />
      </div>
    );
  }

  const hasSettingsInBottomTab =
    layoutId === 'sand_bento' ||
    layoutId === 'carbon_focus' ||
    layoutId === 'card_stack' ||
    layoutId === 'zen_list';

  // 顶栏中文与底栏中文严格互斥：
  // 暖砂律动 / 素简清单 的底栏含中文标签，因此顶部栏位无中文（隐藏冗余顶栏）；
  // 层境浮坞 / 暮灰四环 / 灵动双栏 / 表盘矩阵 的顶栏含中文标题（高度统一为 h-10），底栏全部为纯图标无中文。
  const bottomTabHasChinese = layoutId === 'sand_bento' || layoutId === 'zen_list';

  const scrollBottomPadClass =
    layoutId === 'zen_list'
      ? 'scroll-pad-bottom-zen'
      : layoutId === 'sand_bento'
        ? 'scroll-pad-bottom-bar'
        : 'scroll-pad-bottom-float';

  // 层境浮坞（3D 翻牌/折页）与灵动双栏（180° 齿轮咬合/逆旋入位）顶栏设置图标动画完全区分
  const gearAnimClass =
    activeView === 'settings' && navAnim.nonce > 0
      ? layoutId === 'aura_ring'
        ? navAnim.mode === 'tap'
          ? 'nav-gear-aura-tap'
          : 'nav-gear-aura-swipe'
        : navAnim.mode === 'tap'
          ? 'nav-gear-horizon-tap'
          : 'nav-gear-horizon-swipe'
      : '';

  return (
    <div
      style={themeStyle}
      data-theme-mode={colorTheme.isDark ? 'dark' : 'light'}
      className="t-page h-[100dvh] w-full overflow-hidden flex flex-col items-center"
    >
      <div className="w-full max-w-lg h-full relative overflow-hidden">
        {!bottomTabHasChinese && (
          <header
            className="absolute top-0 inset-x-0 z-30 t-header px-4"
            style={{
              paddingTop: 'env(safe-area-inset-top, 0px)',
              borderBottom: 'none',
            }}
          >
            <div className="h-10 flex items-center justify-between">
              <span className="text-sm font-extrabold tracking-tight leading-none">{viewTitle}</span>
              {!hasSettingsInBottomTab && (
                <button
                  type="button"
                  onClick={() => navigateView('settings', 'tap')}
                  className={`relative w-8 h-8 rounded-full flex items-center justify-center transition-all ${
                    activeView === 'settings'
                      ? 't-pill-soft'
                      : 'opacity-55 hover:opacity-100'
                  }`}
                  style={
                    activeView === 'settings'
                      ? {
                          color: 'var(--t-accent)',
                          boxShadow:
                            'inset 0 0 0 1.25px color-mix(in srgb, var(--t-accent) 44%, transparent)',
                        }
                      : undefined
                  }
                  aria-label="设置"
                >
                  {layoutId === 'aura_ring' &&
                    activeView === 'settings' &&
                    navAnim.nonce > 0 &&
                    navAnim.mode === 'tap' && (
                      <span
                        key={`gear-ring-${navAnim.nonce}`}
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 rounded-full nav-tap-aura-ring"
                        style={{ border: '1.5px solid var(--t-accent)' }}
                      />
                    )}
                  <span
                    key={activeView === 'settings' ? `gear-${layoutId}-${navAnim.nonce}` : `gear-${layoutId}`}
                    className={`inline-flex items-center justify-center ${gearAnimClass}`}
                  >
                    <Settings
                      className="w-4 h-4"
                      strokeWidth={activeView === 'settings' ? 2.25 : 1.9}
                    />
                  </span>
                </button>
              )}
            </div>
          </header>
        )}

        <SwipeablePager
          tabs={pagerTabs}
          activeTab={activeView}
          onChangeTab={navigateView}
          swipeProgressListenerRef={navSwipeProgressRef}
          savedScrollMap={viewScrollMapRef}
          paneInnerClassName={`px-4 ${
            bottomTabHasChinese ? 'scroll-pad-no-header' : 'scroll-pad-top-header-slim'
          } ${scrollBottomPadClass}`}
          renderPane={renderPane}
        />

        {/* 1 · 层境浮坞 */}
        {layoutId === 'aura_ring' && (
          <AuraRingBottomNav
            activeView={activeView}
            navAnim={navAnim}
            swipeProgressListenerRef={navSwipeProgressRef}
            onSelectView={(v) => navigateView(v, 'tap')}
            onOpenCamera={() => openDietModal('scan')}
          />
        )}

        {/* 2 · 暖砂律动 */}
        {layoutId === 'sand_bento' && (
          <SandBentoBottomNav
            activeView={activeView}
            navAnim={navAnim}
            swipeProgressListenerRef={navSwipeProgressRef}
            onSelectView={(v) => navigateView(v, 'tap')}
          />
        )}

        {/* 7 · 灵动双栏 */}
        {layoutId === 'horizon_split' && (
          <HorizonSplitBottomNav
            activeView={activeView}
            navAnim={navAnim}
            swipeProgressListenerRef={navSwipeProgressRef}
            onSelectView={(v) => navigateView(v, 'tap')}
            onOpenCamera={() => openDietModal('scan')}
          />
        )}

        {/* 8 · 表盘矩阵 */}
        {layoutId === 'card_stack' && (
          <CardStackBottomNav
            activeView={activeView}
            navAnim={navAnim}
            swipeProgressListenerRef={navSwipeProgressRef}
            onSelectView={(v) => navigateView(v, 'tap')}
          />
        )}

        {/* 6 · 暮灰四环 */}
        {layoutId === 'carbon_focus' && (
          <CarbonFocusBottomNav
            activeView={activeView}
            navAnim={navAnim}
            swipeProgressListenerRef={navSwipeProgressRef}
            onSelectView={(v) => navigateView(v, 'tap')}
          />
        )}

        {/* 9 · 素简清单 */}
        {layoutId === 'zen_list' && (
          <ZenListBottomNav
            activeView={activeView}
            navAnim={navAnim}
            swipeProgressListenerRef={navSwipeProgressRef}
            onSelectView={(v) => navigateView(v, 'tap')}
          />
        )}
      </div>
      {modals}
      <div id="app-modal-root" />
    </div>
  );
};

export default App;
