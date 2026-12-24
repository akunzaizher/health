import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Moon, Scale, Settings } from 'lucide-react';
import type {
  AppState,
  BleScaleSettings,
  DailyBodyMetric,
  ExerciseLogEntry,
  FoodItem,
  FoodLogEntry,
  LocationAccuracyLevel,
  LocationPermissionState,
  MealTemplate,
  MealType,
  NapLogEntry,
  PendingScaleReading,
  PendingSleepSession,
  ScaleMeasurementEntry,
  SleepQuality,
  StepLocationSettings,
  UserProfile,
} from './types/health';
import {
  clearAllAppStorage,
  DEFAULT_STEP_LOCATION_SETTINGS,
  findWaterVesselByMl,
  loadAppState,
  saveAppState,
} from './services/storage';
import { triggerKeyHaptic } from './services/hapticFeedback';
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
  isBreakfastBrunchCoveringLunch,
  parseTimeStrToMinutes,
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
import { DietSectionView } from './components/DietSectionView';
import { ExerciseSectionView } from './components/ExerciseSectionView';
import { TrendsTab } from './components/TrendsTab';
import { SettingsTab } from './components/SettingsTab';
import { DietModal } from './components/DietModal';
import { EditFoodModal } from './components/EditFoodModal';
import { FoodLibraryModal, warmFoodLibraryCache } from './components/FoodLibraryModal';
import { warmDrinkLibraryCache } from './components/DrinkLibraryView';
import { ExerciseModal } from './components/ExerciseModal';
import { DateJumpModal, type DateRecordLevel } from './components/DateJumpModal';
import { HydrationModal } from './components/HydrationModal';
import { QuickWaterStepModal } from './components/QuickWaterStepModal';
import { SleepModal, type SleepPanelTab } from './components/SleepModal';
import { StepsModal } from './components/StepsModal';
import { ToiletModal } from './components/ToiletModal';
import { BleScaleModal } from './components/BleScaleModal';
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
import {
  ensureCatalogManifest,
  prefetchFoodCatalogInBackground,
} from './services/foodCatalogLoader';
import { purgeExpiredFoodPhotos } from './services/foodPhotoStore';
import {
  AfuB1SessionController,
  BLE_SCALE_UUIDS,
  BleWeighSessionTracker,
  buildMiScaleTimeSyncFrame,
  buildWellandHandshakeFrames,
  calculateBiaBodyComposition,
  detectSmartScaleBrand,
  isAfuBooheeB1Device,
  parseBleScaleAdvertisement,
  parseBleScalePacket,
  replayBackgroundBleScaleEvents,
} from './services/bleScaleProtocol';
import {
  resolveBleScaleBridge,
  type BleConnectionState,
  type BleDiscoveredDevice,
} from './services/nativeBleScaleBridge';
import {
  DEFAULT_BLE_SCALE_SETTINGS,
  appendScaleMeasurement,
  deleteScaleMeasurement,
  removePendingScaleReading,
} from './utils/scaleLogs';
import {
  LocationStepFusionEngine,
  type FusionMotionMode,
} from './services/locationStepFusion';
import { resolveLocationBridge } from './services/nativeLocationBridge';
import { fluidMotionEngine } from './services/fluidMotionEngine';

type AppView = 'home' | 'diet' | 'exercise' | 'trends' | 'settings';

export const App: React.FC = () => {
  const [state, setState] = useState<AppState>(() => loadAppState());
  const [activeView, setActiveView] = useState<AppView>('home');
  const [navAnim, setNavAnim] = useState<NavAnimState>({ mode: 'tap', dir: 1, nonce: 0 });
  const navSwipeProgressRef = useRef<((p: PagerSwipeProgress) => void) | null>(null);
  const [nowTick, setNowTick] = useState<Date>(() => new Date());

  useEffect(() => {
    fluidMotionEngine.start();
    return () => fluidMotionEngine.stop();
  }, []);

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
  const [quickWaterStepOpen, setQuickWaterStepOpen] = useState(false);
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
  const [bleScaleModalOpen, setBleScaleModalOpen] = useState(false);
  const [bleScaleConnState, setBleScaleConnState] = useState<BleConnectionState>('idle');
  const [bleScaleScanning, setBleScaleScanning] = useState(false);
  const [bleDiscoveredDevices, setBleDiscoveredDevices] = useState<BleDiscoveredDevice[]>([]);
  const [bleLiveWeightKg, setBleLiveWeightKg] = useState<number | null>(null);
  const [bleError, setBleError] = useState<string | null>(null);
  const [scaleToast, setScaleToast] = useState<{
    id: number;
    message: string;
    entryId: string;
    date: string;
  } | null>(null);
  const scaleToastTimerRef = useRef<number | null>(null);
  const weighTrackerRef = useRef<BleWeighSessionTracker>(new BleWeighSessionTracker());
  const afuB1ControllerRef = useRef<AfuB1SessionController | null>(null);
  const activeScaleProtocolRef = useRef<'afu_boohee_b1' | 'welland_or_other' | null>(null);
  const connectedDeviceNameRef = useRef<string | undefined>(undefined);
  const bleBridge = useMemo(() => resolveBleScaleBridge(), []);
  const locationBridge = useMemo(() => resolveLocationBridge(), []);
  const fusionEngineRef = useRef<LocationStepFusionEngine | null>(null);
  if (!fusionEngineRef.current) {
    fusionEngineRef.current = new LocationStepFusionEngine({
      heightCm: state.profile.heightCm,
      initialStrideM: state.profile.stepLocationSettings?.calibratedStrideM,
      initialSamples: state.profile.stepLocationSettings?.calibrationSamples,
    });
  }
  const [locationPermState, setLocationPermState] = useState<LocationPermissionState>('prompt');
  const [locationAccuracyLevel, setLocationAccuracyLevel] =
    useState<LocationAccuracyLevel>('unknown');
  const [locationServiceEnabled, setLocationServiceEnabled] = useState(true);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [locationMotionMode, setLocationMotionMode] = useState<FusionMotionMode>('stationary');
  const [locationAccuracyM, setLocationAccuracyM] = useState<number | null>(null);
  const autoPromptedLocationRef = useRef(false);
  const locationDetachRef = useRef<(() => void) | null>(null);
  const [settingsAutoFocusAi, setSettingsAutoFocusAi] = useState(false);
  // 按页面维度持久化滚动位置，切换任意界面架构时保持当前页（尤其设置页）原地不动
  const viewScrollMapRef = useRef<Record<string, number>>({});

  const openSettingsForAi = useCallback(() => {
    setDietModalOpen(false);
    setFoodLibraryOpen(false);
    setStepsModalOpen(false);
    setSettingsAutoFocusAi(true);
    setActiveView('settings');
  }, []);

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

  const dismissSleepToast = useCallback(() => {
    if (sleepToastTimerRef.current !== null) {
      window.clearTimeout(sleepToastTimerRef.current);
      sleepToastTimerRef.current = null;
    }
    setSleepToast(null);
  }, []);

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

  const openSleepModal = useCallback(
    (initialTab?: SleepPanelTab) => {
      dismissSleepToast();
      setSleepModalInitialTab(initialTab);
      setSleepModalOpen(true);
    },
    [dismissSleepToast]
  );

  // 启动与回到前台时自动清理超过 24 小时的拍照识食照片
  useEffect(() => {
    void purgeExpiredFoodPhotos();
    const onVisiblePurge = () => {
      if (document.visibilityState === 'visible') {
        void purgeExpiredFoodPhotos();
      }
    };
    document.addEventListener('visibilitychange', onVisiblePurge);
    return () => document.removeEventListener('visibilitychange', onVisiblePurge);
  }, []);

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

  // 全部 9 套界面架构统一拥有完整 5 页签（今日 / 饮食 / 运动 / 趋势 / 设置）
  const pagerTabs = useMemo<readonly AppView[]>(
    () => ['home', 'diet', 'exercise', 'trends', 'settings'] as const,
    []
  );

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

  const smartCurrentMealTypeRef = useRef<MealType>(smartCurrentMeal.mealType);
  smartCurrentMealTypeRef.current = smartCurrentMeal.mealType;

  const openDietModal = useCallback((tab: 'scan' | 'search' = 'search', mealType?: MealType) => {
    setDietModalTab(tab);
    setDietModalMeal(mealType ?? smartCurrentMealTypeRef.current);
    setDietModalOpen(true);
  }, []);

  const handleOpenSleepModalDefault = useCallback(() => openSleepModal(), [openSleepModal]);
  const handleOpenStepsModal = useCallback(() => setStepsModalOpen(true), []);
  const handleOpenToiletModal = useCallback(() => setToiletModalOpen(true), []);
  const handleOpenBleScaleModal = useCallback(() => {
    setBleError(null);
    setBleScaleModalOpen(true);
  }, []);
  const handleJumpToDateFromTrends = useCallback((dateStr: string) => {
    setSelectedDate(dateStr);
    setActiveView('home');
  }, []);

  const bleScaleSettings: BleScaleSettings =
    state.profile.bleScaleSettings ?? DEFAULT_BLE_SCALE_SETTINGS;
  const pendingScaleReadings = state.pendingScaleReadings ?? [];

  const dismissScaleToast = useCallback(() => {
    if (scaleToastTimerRef.current !== null) {
      window.clearTimeout(scaleToastTimerRef.current);
      scaleToastTimerRef.current = null;
    }
    setScaleToast(null);
  }, []);

  const showScaleUndoToast = useCallback(
    (payload: { message: string; entryId: string; date: string }) => {
      dismissScaleToast();
      const id = Date.now();
      setScaleToast({ id, ...payload });
      scaleToastTimerRef.current = window.setTimeout(() => {
        scaleToastTimerRef.current = null;
        setScaleToast((cur) => (cur?.id === id ? null : cur));
      }, 4200);
    },
    [dismissScaleToast]
  );

  const commitScaleEntry = useCallback(
    (entry: ScaleMeasurementEntry, targetDate?: string, showToast = false) => {
      const dateStr = targetDate ?? clockRef.current.dateStr;
      const preExistingLogs = latestStateRef.current.bodyMetrics[dateStr]?.scaleLogs ?? [];
      const isAlreadyLogged =
        entry.source === 'ble_scale' &&
        preExistingLogs.some(
          (item) =>
            item.source === 'ble_scale' &&
            Math.abs(item.recordedAtMs - entry.recordedAtMs) <= 15_000 &&
            Math.abs(item.weightKg - entry.weightKg) <= 0.1
        );
      if (isAlreadyLogged) return;

      setState((prev) => {
        const ex = prev.bodyMetrics[dateStr] ?? { date: dateStr, waterMl: 0 };
        const existingLogs = ex.scaleLogs ?? [];
        if (
          entry.source === 'ble_scale' &&
          existingLogs.some(
            (item) =>
              item.source === 'ble_scale' &&
              Math.abs(item.recordedAtMs - entry.recordedAtMs) <= 15_000 &&
              Math.abs(item.weightKg - entry.weightKg) <= 0.1
          )
        ) {
          return prev;
        }
        const updated = appendScaleMeasurement(ex, entry);
        return {
          ...prev,
          profile:
            dateStr === clockRef.current.dateStr
              ? {
                  ...prev.profile,
                  weightKg: updated.weightKg ?? prev.profile.weightKg,
                  bodyFatPct: updated.bodyFatPct ?? prev.profile.bodyFatPct,
                }
              : prev.profile,
          bodyMetrics: {
            ...prev.bodyMetrics,
            [dateStr]: updated,
          },
        };
      });
      if (showToast) {
        const fatText = entry.bodyFatPct !== undefined ? ` · 体脂 ${entry.bodyFatPct}%` : '';
        showScaleUndoToast({
          message: `已记录至本人 ${entry.weightKg} kg${fatText}`,
          entryId: entry.id,
          date: dateStr,
        });
      }
    },
    [showScaleUndoToast]
  );

  const handleDeleteScaleEntry = useCallback((dateStr: string, entryId: string) => {
    const todayKey = clockRef.current.dateStr;
    setState((prev) => {
      const ex = prev.bodyMetrics[dateStr];
      if (!ex) return prev;
      const updated = deleteScaleMeasurement(ex, entryId);
      return {
        ...prev,
        profile:
          dateStr === todayKey
            ? {
                ...prev.profile,
                weightKg: updated.weightKg,
                bodyFatPct: updated.bodyFatPct,
              }
            : prev.profile,
        bodyMetrics: {
          ...prev.bodyMetrics,
          [dateStr]: updated,
        },
      };
    });
  }, []);

  const handleDeletePendingScale = useCallback((readingId: string) => {
    setState((prev) => ({
      ...prev,
      pendingScaleReadings: removePendingScaleReading(prev.pendingScaleReadings ?? [], readingId),
    }));
  }, []);

  const handleUpdateBleSettings = useCallback((patch: Partial<BleScaleSettings>) => {
    setState((prev) => ({
      ...prev,
      profile: {
        ...prev.profile,
        bleScaleSettings: {
          ...(prev.profile.bleScaleSettings ?? DEFAULT_BLE_SCALE_SETTINGS),
          ...patch,
        },
      },
    }));
  }, []);

  const buildSelfScaleEntry = useCallback(
    (
      reading: {
        date: string;
        time: string;
        recordedAtMs: number;
        weightKg: number;
        impedanceOhm?: number;
        bodyFatPct?: number;
        deviceName?: string;
      },
      curState: AppState
    ): ScaleMeasurementEntry => {
      const bia = calculateBiaBodyComposition({
        weightKg: reading.weightKg,
        heightCm: curState.profile.heightCm,
        age: curState.profile.age,
        gender: curState.profile.gender,
        impedanceOhm: reading.impedanceOhm,
      });
      return {
        id: `scale-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        time: reading.time,
        recordedAtMs: reading.recordedAtMs,
        weightKg: bia.weightKg,
        bodyFatPct: reading.bodyFatPct ?? bia.bodyFatPct,
        bmi: bia.bmi,
        impedanceOhm: reading.impedanceOhm,
        musclePct: bia.musclePct,
        waterPct: bia.waterPct,
        visceralFat: bia.visceralFat,
        deviceName: reading.deviceName ?? curState.profile.bleScaleSettings?.pairedDeviceName,
        source: 'ble_scale',
      };
    },
    []
  );

  const handleAssignScaleToSelf = useCallback(
    (reading: PendingScaleReading) => {
      const curState = latestStateRef.current;
      const entry = buildSelfScaleEntry(reading, curState);
      const targetDate = reading.date || clockRef.current.dateStr;
      commitScaleEntry(entry, targetDate, true);
      handleDeletePendingScale(reading.id);
    },
    [buildSelfScaleEntry, commitScaleEntry, handleDeletePendingScale]
  );

  const handleFinalizedScaleReading = useCallback(
    (finalized: {
      weightKg: number;
      impedanceOhm?: number;
      bodyFatPct?: number;
      recordedAtEpochSec?: number;
      deviceName?: string;
    }) => {
      const curState = latestStateRef.current;
      const nowDate =
        typeof finalized.recordedAtEpochSec === 'number' && finalized.recordedAtEpochSec > 0
          ? new Date(finalized.recordedAtEpochSec * 1000)
          : new Date();
      const live = getCountryClockInfo(curState.profile.countryCode, nowDate);
      const recordedAtMs = nowDate.getTime();
      const scaleCfg = curState.profile.bleScaleSettings ?? DEFAULT_BLE_SCALE_SETTINGS;
      const devName = finalized.deviceName ?? scaleCfg.pairedDeviceName;
      const reading: PendingScaleReading = {
        id: `pending-${recordedAtMs}-${Math.random().toString(36).slice(2, 6)}`,
        date: live.dateStr,
        time: live.timeStr,
        recordedAtMs,
        weightKg: Math.round(finalized.weightKg * 100) / 100,
        ...(finalized.impedanceOhm !== undefined ? { impedanceOhm: finalized.impedanceOhm } : {}),
        ...(finalized.bodyFatPct !== undefined ? { bodyFatPct: finalized.bodyFatPct } : {}),
        ...(devName ? { deviceName: devName } : {}),
      };
      setBleLiveWeightKg(reading.weightKg);

      const entry = buildSelfScaleEntry(reading, curState);
      commitScaleEntry(entry, reading.date, true);
    },
    [buildSelfScaleEntry, commitScaleEntry]
  );

  // 清理称重 Toast 定时器
  useEffect(() => {
    return () => {
      if (scaleToastTimerRef.current !== null) {
        window.clearTimeout(scaleToastTimerRef.current);
        scaleToastTimerRef.current = null;
      }
    };
  }, []);

  // 监听蓝牙体脂秤事件（支持 AFU-BH-TZ-B1 状态机、Welland、Chipsea、小米广播及 SIG 标准秤）
  useEffect(() => {
    if (!bleBridge) return;
    let disposed = false;
    let detach: (() => void) | undefined;

    const sendAfuFrames = (frames: number[][]) => {
      for (const frame of frames) {
        void bleBridge
          .writeCharacteristic(undefined, BLE_SCALE_UUIDS.afuBooheeWrite128, frame)
          .catch(() => {});
      }
    };

    const ensureAfuController = () => {
      if (!afuB1ControllerRef.current) {
        const curProfile = latestStateRef.current.profile;
        afuB1ControllerRef.current = new AfuB1SessionController({
          userSlot: 1,
          age: curProfile.age,
          gender: curProfile.gender,
          targetKg: curProfile.healthGoals?.targetWeightKg ?? curProfile.weightKg ?? 65,
        });
      }
      return afuB1ControllerRef.current;
    };

    const flushTimer = window.setInterval(() => {
      if (disposed) return;
      const nowMs = Date.now();
      const afuOut = afuB1ControllerRef.current?.onPoll(nowMs);
      if (afuOut) {
        if (afuOut.txFrames.length > 0) sendAfuFrames(afuOut.txFrames);
        if (afuOut.finalized) handleFinalizedScaleReading(afuOut.finalized);
      }
      const flushed = weighTrackerRef.current.flushTimeout(nowMs);
      if (flushed?.finalized) {
        handleFinalizedScaleReading(flushed.finalized);
      }
    }, 250);

    void bleBridge
      .attachListeners({
        onDeviceDiscovered: (dev) => {
          if (disposed) return;
          setBleDiscoveredDevices((prev) => {
            const idx = prev.findIndex((x) => x.deviceId === dev.deviceId);
            if (idx >= 0) {
              const next = [...prev];
              next[idx] = { ...next[idx], ...dev };
              return next;
            }
            return [...prev, dev];
          });
          // 兼容小米等广播型体脂秤：若为已绑定设备且含广播称重数据则直接送入状态机
          const pairedId = latestStateRef.current.profile.bleScaleSettings?.pairedDeviceId;
          if (pairedId && dev.deviceId.toLowerCase() === pairedId.toLowerCase()) {
            const advPacket = parseBleScaleAdvertisement(dev);
            if (advPacket) {
              const update = weighTrackerRef.current.processPacket(advPacket, Date.now());
              if (update.liveWeightKg !== undefined) {
                setBleLiveWeightKg(update.liveWeightKg);
              }
              if (update.finalized) {
                handleFinalizedScaleReading(update.finalized);
              }
            }
          }
        },
        onServicesReady: (ev) => {
          if (disposed) return;
          const devName = ev.deviceName ?? connectedDeviceNameRef.current;
          const hasAfuWrite = ev.writableCharacteristicUuids.some(
            (u) => u.toLowerCase() === BLE_SCALE_UUIDS.afuBooheeWrite128
          );
          if (hasAfuWrite || isAfuBooheeB1Device(devName, ev.serviceUuids)) {
            activeScaleProtocolRef.current = 'afu_boohee_b1';
            const ctrl = ensureAfuController();
            sendAfuFrames(ctrl.onReady(Date.now()));
            return;
          }
          activeScaleProtocolRef.current = 'welland_or_other';
          // Welland / Icomon 0xFFB1 握手帧
          const hasWelland = ev.writableCharacteristicUuids.some((u) =>
            u.toLowerCase().includes(BLE_SCALE_UUIDS.wellandWrite16)
          );
          if (hasWelland) {
            for (const f of buildWellandHandshakeFrames(new Date())) {
              void bleBridge
                .writeCharacteristic(
                  BLE_SCALE_UUIDS.wellandService128,
                  BLE_SCALE_UUIDS.wellandWrite128,
                  f
                )
                .catch(() => {});
            }
          }
          // 小米时间同步特征 0x2A2B
          const hasCurrentTime = ev.writableCharacteristicUuids.some((u) =>
            u.toLowerCase().includes(BLE_SCALE_UUIDS.currentTime16)
          );
          if (hasCurrentTime) {
            void bleBridge
              .writeCharacteristic(
                undefined,
                BLE_SCALE_UUIDS.currentTime128,
                buildMiScaleTimeSyncFrame(new Date())
              )
              .catch(() => {});
          }
        },
        onCharacteristicValue: (ev) => {
          if (disposed) return;
          const isAfuB1Frame =
            ev.bytes.length === 20 && ev.bytes[0] === 0xaf && ev.bytes[1] === 0x45;
          if (isAfuB1Frame || activeScaleProtocolRef.current === 'afu_boohee_b1') {
            const ctrl = ensureAfuController();
            const step = ctrl.onPacket(ev.bytes, Date.now());
            if (step) {
              if (step.txFrames.length > 0) sendAfuFrames(step.txFrames);
              if (step.liveWeightKg !== undefined) setBleLiveWeightKg(step.liveWeightKg);
              if (step.finalized) handleFinalizedScaleReading(step.finalized);
              return;
            }
          }
          const parsed = parseBleScalePacket(ev.bytes, ev.characteristicUuid);
          if (!parsed) return;
          const update = weighTrackerRef.current.processPacket(parsed, Date.now());
          if (update.liveWeightKg !== undefined) {
            setBleLiveWeightKg(update.liveWeightKg);
          }
          if (update.finalized) {
            handleFinalizedScaleReading(update.finalized);
          }
        },
        onConnectionState: (ev) => {
          if (disposed) return;
          setBleScaleConnState(ev.state);
          setBleScaleScanning(ev.state === 'scanning');
          if (ev.deviceName) {
            connectedDeviceNameRef.current = ev.deviceName;
          }
          if (ev.state === 'connected') {
            setBleError(null);
            weighTrackerRef.current.reset();
            afuB1ControllerRef.current?.reset();
            activeScaleProtocolRef.current = null;
          } else if (ev.state === 'disconnected') {
            const afuFinal = afuB1ControllerRef.current?.flushOnDisconnect(Date.now());
            if (afuFinal) {
              handleFinalizedScaleReading(afuFinal);
            }
            const flushed = weighTrackerRef.current.flushTimeout(Date.now());
            if (flushed?.finalized) {
              handleFinalizedScaleReading(flushed.finalized);
            }
            weighTrackerRef.current.reset();
            activeScaleProtocolRef.current = null;
            setBleLiveWeightKg(null);
          }
        },
        onError: (msg) => {
          if (!disposed) {
            setBleError(msg);
            setBleScaleScanning(false);
          }
        },
      })
      .then((cleanup) => {
        if (disposed) cleanup();
        else detach = cleanup;
      });

    return () => {
      disposed = true;
      window.clearInterval(flushTimer);
      detach?.();
    };
  }, [bleBridge, handleFinalizedScaleReading]);

  // 已绑定设备默认始终开启自动上秤监听与后台守护服务
  useEffect(() => {
    if (!bleBridge) return;
    if (bleScaleSettings.pairedDeviceId && bleBridge.mode !== 'web_bluetooth') {
      void bleBridge
        .startAutoWatch({
          deviceId: bleScaleSettings.pairedDeviceId,
          name: bleScaleSettings.pairedDeviceName,
          age: state.profile.age,
          gender: state.profile.gender,
          targetKg: state.profile.healthGoals?.targetWeightKg ?? state.profile.weightKg,
        })
        .catch(() => {});
    } else {
      void bleBridge.stopAutoWatch().catch(() => {});
    }
  }, [
    bleBridge,
    bleScaleSettings.pairedDeviceId,
    bleScaleSettings.pairedDeviceName,
    state.profile.age,
    state.profile.gender,
    state.profile.healthGoals?.targetWeightKg,
    state.profile.weightKg,
  ]);

  const drainAndReplayBleBackgroundEvents = useCallback(async () => {
    if (!bleBridge?.drainBackgroundEvents) return;
    try {
      const events = await bleBridge.drainBackgroundEvents();
      if (!events.length) return;
      const curProfile = latestStateRef.current.profile;
      const replayed = replayBackgroundBleScaleEvents(events, {
        userSlot: 1,
        age: curProfile.age,
        gender: curProfile.gender,
        targetKg: curProfile.healthGoals?.targetWeightKg ?? curProfile.weightKg ?? 65,
      });
      for (const reading of replayed) {
        handleFinalizedScaleReading(reading);
      }
    } catch {
      // ignore
    }
  }, [bleBridge, handleFinalizedScaleReading]);

  useEffect(() => {
    if (!bleBridge?.drainBackgroundEvents) return;
    void drainAndReplayBleBackgroundEvents();
    const onVisible = () => {
      if (document.visibilityState === 'visible') {
        void drainAndReplayBleBackgroundEvents();
      }
    };
    const onFocus = () => {
      void drainAndReplayBleBackgroundEvents();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onFocus);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onFocus);
    };
  }, [bleBridge, drainAndReplayBleBackgroundEvents]);

  const handleBleStartScan = async () => {
    if (!bleBridge) {
      setBleError('当前设备或浏览器不支持蓝牙连接');
      return;
    }
    setBleError(null);
    try {
      const perm = await bleBridge.requestPermissions();
      if (perm === 'denied') {
        setBleError('请先在系统设置中授予蓝牙权限');
        return;
      }
      const avail = await bleBridge.checkAvailability();
      if (!avail.supported || !avail.bluetoothEnabled) {
        setBleError(avail.errorMessage || '请先开启手机蓝牙');
        return;
      }
      setBleDiscoveredDevices([]);
      setBleScaleScanning(true);
      await bleBridge.startScan(12000);
    } catch (err) {
      setBleScaleScanning(false);
      setBleError(err instanceof Error && err.message ? err.message : '蓝牙扫描失败');
    }
  };

  const handleBleStopScan = async () => {
    setBleScaleScanning(false);
    await bleBridge?.stopScan().catch(() => {});
  };

  const handleBleSelectDevice = async (dev: BleDiscoveredDevice) => {
    if (!bleBridge) return;
    setBleError(null);
    const brand = detectSmartScaleBrand({
      name: dev.name,
      serviceUuids: dev.serviceUuids,
      serviceData: dev.serviceData,
      manufacturerData: dev.manufacturerData,
    });
    connectedDeviceNameRef.current = dev.name;
    handleUpdateBleSettings({
      pairedDeviceId: dev.deviceId,
      pairedDeviceName: dev.name || brand?.badgeLabel || '智能体脂秤',
      pairedDeviceBrand: brand?.badgeLabel,
    });
    setBleScaleScanning(false);
    try {
      await bleBridge.stopScan().catch(() => {});
      await bleBridge.connect(dev.deviceId);
    } catch (err) {
      setBleError(err instanceof Error && err.message ? err.message : '连接体脂秤失败');
    }
  };

  const handleBleConnectPaired = async () => {
    if (!bleBridge || !bleScaleSettings.pairedDeviceId) return;
    setBleError(null);
    try {
      const perm = await bleBridge.requestPermissions();
      if (perm === 'denied') {
        setBleError('请先在系统设置中授予蓝牙权限');
        return;
      }
      await bleBridge.connect(bleScaleSettings.pairedDeviceId);
    } catch (err) {
      setBleError(err instanceof Error && err.message ? err.message : '连接体脂秤失败');
    }
  };

  const handleBleDisconnect = async () => {
    await bleBridge?.disconnect().catch(() => {});
    setBleScaleConnState('disconnected');
  };

  const handleBleUnpair = async () => {
    await bleBridge?.stopAutoWatch().catch(() => {});
    await bleBridge?.disconnect().catch(() => {});
    setBleScaleConnState('idle');
    setBleLiveWeightKg(null);
    connectedDeviceNameRef.current = undefined;
    afuB1ControllerRef.current = null;
    handleUpdateBleSettings({
      pairedDeviceId: undefined,
      pairedDeviceName: undefined,
      pairedDeviceBrand: undefined,
    });
  };

  const handleAddWaterEntry = (entry: AddWaterEntryInput) => {
    const shouldLinkFood =
      Boolean(entry.calories && entry.calories > 0 && entry.per100g);
    const linkedFoodLogId = shouldLinkFood
      ? `food-water-${entry.id ?? `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`}`
      : undefined;

    setState((prev) => {
      const ex = prev.bodyMetrics[selectedDate] ?? { date: selectedDate, waterMl: 0 };
      const { metric: nextMetric } = appendWaterLogEntry(ex, {
        ...entry,
        ...(linkedFoodLogId ? { linkedFoodLogId } : {}),
      });
      let nextFoodLogs = prev.foodLogs;
      if (linkedFoodLogId && entry.per100g && entry.calories && entry.calories > 0) {
        const mealType = resolveSmartMealClassification({
          countryCode: prev.profile.countryCode,
          timeStr: entry.time,
          dayFoods: prev.foodLogs.filter((f) => f.date === selectedDate),
          wakeTimeStr: sleepSchedule.wakeTimeStr,
          bedTimeStr: sleepSchedule.bedTimeStr,
        }).mealType;
        nextFoodLogs = [
          {
            id: linkedFoodLogId,
            date: selectedDate,
            time: entry.time,
            mealType,
            name: entry.drinkName || entry.cupName || '饮品',
            brand: entry.drinkBrand,
            grams: Math.max(1, Math.round(entry.ml)),
            per100g: entry.per100g,
            calories: entry.calories,
            protein: entry.protein ?? 0,
            carbs: entry.carbs ?? 0,
            fat: entry.fat ?? 0,
            sodiumMg: entry.sodiumMg,
            isSnack: entry.isSnackDrink,
            source: 'hydration',
          },
          ...prev.foodLogs,
        ];
      }
      return {
        ...prev,
        foodLogs: nextFoodLogs,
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
      const target = ex.waterLogs?.find((item) => item.id === entryId);
      const linkedId = target?.linkedFoodLogId;
      return {
        ...prev,
        foodLogs: linkedId
          ? prev.foodLogs.filter((f) => f.id !== linkedId)
          : prev.foodLogs,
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
      const linkedIds = new Set(
        (ex.waterLogs ?? [])
          .map((item) => item.linkedFoodLogId)
          .filter((id): id is string => Boolean(id))
      );
      return {
        ...prev,
        foodLogs:
          linkedIds.size > 0
            ? prev.foodLogs.filter((f) => !linkedIds.has(f.id))
            : prev.foodLogs,
        bodyMetrics: {
          ...prev.bodyMetrics,
          [selectedDate]: resetDayWater(ex),
        },
      };
    });
  };

  const handleChangeWaterDelta = (deltaMl: number) => {
    if (deltaMl > 0) triggerKeyHaptic('fn');
    else if (deltaMl < 0) triggerKeyHaptic('delete');
    setState((prev) => {
      const ex = prev.bodyMetrics[selectedDate] ?? { date: selectedDate, waterMl: 0 };
      if (deltaMl > 0) {
        const live = getCountryClockInfo(prev.profile.countryCode, new Date());
        const { metric: nextMetric } = appendWaterLogEntry(ex, {
          ml: deltaMl,
          time: live.timeStr,
          cupName: findWaterVesselByMl(deltaMl)?.name,
          source: 'quick',
          drinkCategory: 'plain_water',
          drinkName: '白开水',
          temperature: 'room',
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

  const handleSaveBodyMetric = useCallback((updated: DailyBodyMetric) => {
    const todayKey = clockRef.current.dateStr;
    setState((prev) => ({
      ...prev,
      profile:
        updated.date === todayKey
          ? {
              ...prev.profile,
              weightKg: updated.weightKg ?? prev.profile.weightKg,
              bodyFatPct: updated.bodyFatPct ?? prev.profile.bodyFatPct,
              waistCm: updated.waistCm ?? prev.profile.waistCm,
            }
          : prev.profile,
      bodyMetrics: { ...prev.bodyMetrics, [updated.date]: updated },
    }));
  }, []);

  const resolveSensorSteps = (m: DailyBodyMetric): number =>
    Math.max(m.sensorSteps ?? 0, m.steps ?? 0);

  const effectiveDaySteps = resolveSensorSteps(dayMetric);

  const applySensorStepDelta = (deltaSteps: number, fromCompensation = false) => {
    if (deltaSteps <= 0) return;
    let effectiveDelta = deltaSteps;
    if (!fromCompensation && fusionEngineRef.current) {
      const filtered = fusionEngineRef.current.onHardwareStepDelta(deltaSteps, Date.now());
      effectiveDelta = filtered.acceptedDelta;
      if (effectiveDelta <= 0) return;
    }
    setState((prev) => {
      const live = getCountryClockInfo(prev.profile.countryCode, new Date());
      const todayKey = live.dateStr;
      const nowStr = live.timeStr;
      const ex = prev.bodyMetrics[todayKey] ?? { date: todayKey, waterMl: 0 };
      const nextSteps = Math.min(200000, resolveSensorSteps(ex) + effectiveDelta);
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

  const stepLocationSettings: StepLocationSettings =
    state.profile.stepLocationSettings ?? DEFAULT_STEP_LOCATION_SETTINGS;

  const startLocationTrackingWithBridge = useCallback(async () => {
    if (!locationBridge) return;
    locationDetachRef.current?.();
    locationDetachRef.current = null;
    try {
      const cleanup = await locationBridge.startTracking(
        (ev) => {
          if (!fusionEngineRef.current) return;
          if (ev.accuracyLevel) setLocationAccuracyLevel(ev.accuracyLevel);
          const fb = fusionEngineRef.current.onLocationFix({
            latitude: ev.latitude,
            longitude: ev.longitude,
            accuracyM: ev.accuracyM,
            speedMps: ev.speedMps,
            timestampMs: ev.timestampMs,
            provider: ev.provider,
          });
          setLocationMotionMode(ev.vehicleSuppressed ? 'vehicle_suppressed' : fb.motionMode);
          setLocationAccuracyM(Number.isFinite(fb.accuracyM) ? fb.accuracyM : null);

          if (fb.compensatedDelta > 0) {
            applySensorStepDelta(fb.compensatedDelta, true);
            void pedometerRef.current?.addCompensatedSteps?.(fb.compensatedDelta);
          }

          if (fb.strideUpdated) {
            const savedStride =
              latestStateRef.current.profile.stepLocationSettings?.calibratedStrideM;
            if (
              savedStride === undefined ||
              Math.abs(fb.calibratedStrideM - savedStride) >= 0.015
            ) {
              setState((prev) => ({
                ...prev,
                profile: {
                  ...prev.profile,
                  stepLocationSettings: {
                    ...(prev.profile.stepLocationSettings ?? DEFAULT_STEP_LOCATION_SETTINGS),
                    enabled: true,
                    calibratedStrideM: fb.calibratedStrideM,
                    calibrationSamples: fb.calibrationSamples,
                    lastCalibratedAtMs: Date.now(),
                  },
                },
              }));
            }
          }
        },
        (errMsg) => {
          setLocationError(errMsg);
        }
      );
      locationDetachRef.current = cleanup;
    } catch (err) {
      setLocationError(
        err instanceof Error && err.message ? err.message : '当前设备无法开启精准定位'
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locationBridge]);

  const syncPreciseLocationState = useCallback(
    async (allowAutoPrompt: boolean) => {
      if (!locationBridge) {
        setLocationMotionMode('stationary');
        setLocationAccuracyM(null);
        setLocationError('当前设备不支持精准定位校准');
        return;
      }
      try {
        let perm = await locationBridge.checkPermission();
        if (allowAutoPrompt && perm.permissionState === 'prompt' && !autoPromptedLocationRef.current) {
          autoPromptedLocationRef.current = true;
          perm = await locationBridge.requestPrecisePermission();
        }
        setLocationPermState(perm.permissionState);
        setLocationAccuracyLevel(perm.accuracyLevel);
        setLocationServiceEnabled(perm.locationEnabled);
        if (perm.permissionState !== 'granted') {
          locationDetachRef.current?.();
          locationDetachRef.current = null;
          setLocationError('未开启精准定位权限，请允许精准定位以提高计步精度');
          return;
        }
        if (!perm.locationEnabled) {
          locationDetachRef.current?.();
          locationDetachRef.current = null;
          setLocationError('手机定位服务未开启，请开启后重试');
          return;
        }
        if (perm.accuracyLevel === 'approximate') {
          setLocationError('当前仅授予模糊定位权限，请在系统设置中切换为精准定位');
        } else {
          setLocationError(null);
        }
        await startLocationTrackingWithBridge();
      } catch (err) {
        setLocationError(
          err instanceof Error && err.message ? err.message : '当前设备无法开启精准定位'
        );
      }
    },
    [locationBridge, startLocationTrackingWithBridge]
  );

  // 精准定位与计步融合追踪（默认始终开启，自动申请精准定位并在切回前台时重新校验权限）
  useEffect(() => {
    void syncPreciseLocationState(true);
    const onResumeCheck = () => {
      if (document.visibilityState === 'visible') {
        void syncPreciseLocationState(false);
      }
    };
    const onFocusCheck = () => {
      void syncPreciseLocationState(false);
    };
    document.addEventListener('visibilitychange', onResumeCheck);
    window.addEventListener('focus', onFocusCheck);
    return () => {
      document.removeEventListener('visibilitychange', onResumeCheck);
      window.removeEventListener('focus', onFocusCheck);
      locationDetachRef.current?.();
      locationDetachRef.current = null;
    };
  }, [syncPreciseLocationState]);

  // 打开步数页时实时复核权限（从系统设置返回后立即可见最新授权级别）
  useEffect(() => {
    if (!stepsModalOpen) return;
    void syncPreciseLocationState(false);
  }, [stepsModalOpen, syncPreciseLocationState]);

  const handleRequestPreciseLocationPermission = async () => {
    if (!locationBridge) {
      setLocationError('当前设备不支持精准定位校准');
      return;
    }
    setLocationError(null);
    const perm = await locationBridge.requestPrecisePermission();
    setLocationPermState(perm.permissionState);
    setLocationAccuracyLevel(perm.accuracyLevel);
    setLocationServiceEnabled(perm.locationEnabled);
    if (perm.permissionState !== 'granted') {
      setLocationError('未开启精准定位权限，请允许精准定位以提高计步精度');
      return;
    }
    if (!perm.locationEnabled) {
      setLocationError('手机定位服务未开启，请开启后重试');
      return;
    }
    if (perm.accuracyLevel === 'approximate') {
      setLocationError('当前仅授予模糊定位权限，请在系统设置中切换为精准定位');
    } else {
      setLocationError(null);
    }
    await startLocationTrackingWithBridge();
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
      const todayPrev = prev.bodyMetrics[live.dateStr];
      const todayNext = nextMetrics[live.dateStr];
      const todayNativeDelta =
        (todayNext?.steps ?? 0) - (todayPrev?.steps ?? 0);
      if (todayNativeDelta > 0 && fusionEngineRef.current) {
        fusionEngineRef.current.onHardwareStepDelta(todayNativeDelta, Date.now());
      }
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

  const mealStatusContext = useMemo(() => {
    const isToday = selectedDate === clock.dateStr;
    const logged = new Set(dayFoods.map((f) => f.mealType));
    const coreMeals = countryStd.meals.filter((w) => w.meal !== 'late_night');
    const wakeMin = parseTimeStrToMinutes(sleepSchedule.wakeTimeStr);
    const brunchCoveredLunch = isBreakfastBrunchCoveringLunch(state.profile.countryCode, dayFoods);

    const missedMeals = (isToday ? clock.passedCoreMeals : coreMeals)
      .filter((w) => {
        if (logged.has(w.meal)) return false;
        if (
          isToday &&
          w.meal === 'breakfast' &&
          wakeMin !== null &&
          clock.minutesOfDay <= wakeMin + 180
        ) {
          return false;
        }
        if (w.meal === 'lunch' && brunchCoveredLunch) {
          return false;
        }
        return true;
      })
      .map((w) => ({ meal: w.meal, label: w.label }));

    const activeMeal: MealType | null = isToday
      ? smartCurrentMeal.mealType ?? clock.activeMealWindow?.meal ?? null
      : null;
    const activeLabel =
      smartCurrentMeal.subLabel &&
      (smartCurrentMeal.mealType === 'breakfast' || smartCurrentMeal.mealType === 'snack')
        ? smartCurrentMeal.subLabel
        : smartCurrentMeal.label;
    const activeMealWindow =
      activeMeal !== null
        ? {
            meal: activeMeal,
            label: activeLabel,
            logged: activeMeal !== 'snack' ? logged.has(activeMeal) : false,
          }
        : null;

    return { missedMeals, activeMealWindow };
  }, [
    selectedDate,
    clock.dateStr,
    clock.passedCoreMeals,
    clock.minutesOfDay,
    clock.activeMealWindow,
    dayFoods,
    countryStd.meals,
    sleepSchedule.wakeTimeStr,
    state.profile.countryCode,
    smartCurrentMeal,
  ]);

  const handleOpenWaterModal = useCallback(() => setWaterModalOpen(true), []);
  const handleOpenQuickWaterStep = useCallback(() => setQuickWaterStepOpen(true), []);
  const handleSaveQuickWaterStep = useCallback((stepMl: number) => {
    const clean = Math.min(2000, Math.max(10, Math.round(stepMl)));
    setState((prev) => ({
      ...prev,
      profile: { ...prev.profile, quickWaterStepMl: clean },
    }));
  }, []);
  // 首屏稳定后后台空闲预热食品库清单与 32 个本地分片，打开食品库与切门店零加载
  useEffect(() => {
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    let cancelled = false;
    let idleId: number | null = null;
    const warmUp = () => {
      if (cancelled) return;
      void ensureCatalogManifest().then(() => {
        if (!cancelled) {
          warmFoodLibraryCache();
          warmDrinkLibraryCache();
        }
      });
      prefetchFoodCatalogInBackground();
    };
    const timer = window.setTimeout(() => {
      if (typeof w.requestIdleCallback === 'function') {
        idleId = w.requestIdleCallback(warmUp, { timeout: 1200 });
      } else {
        warmUp();
      }
    }, 900);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (idleId !== null && typeof w.cancelIdleCallback === 'function') {
        w.cancelIdleCallback(idleId);
      }
    };
  }, []);

  const handleCloseFoodLibrary = useCallback(() => setFoodLibraryOpen(false), []);
  const handleSaveCustomFood = useCallback((item: FoodItem) => {
    setState((prev) => {
      const exists = prev.customFoods.some((f) => f.id === item.id);
      return {
        ...prev,
        customFoods: exists
          ? prev.customFoods.map((f) => (f.id === item.id ? item : f))
          : [item, ...prev.customFoods],
      };
    });
  }, []);
  const handleDeleteCustomFood = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      customFoods: prev.customFoods.filter((f) => f.id !== id),
      favoriteFoodIds: (prev.favoriteFoodIds ?? []).filter((fid) => fid !== id),
    }));
  }, []);
  const handleToggleFavoriteFood = useCallback((foodId: string) => {
    setState((prev) => {
      const cur = prev.favoriteFoodIds ?? [];
      const exists = cur.includes(foodId);
      return {
        ...prev,
        favoriteFoodIds: exists ? cur.filter((id) => id !== foodId) : [...cur, foodId],
      };
    });
  }, []);
  const handleToggleFavoriteBrand = useCallback((brand: string) => {
    setState((prev) => {
      const cur = prev.favoriteBrands ?? [];
      const exists = cur.includes(brand);
      return {
        ...prev,
        favoriteBrands: exists ? cur.filter((b) => b !== brand) : [...cur, brand],
      };
    });
  }, []);

  const handleOpenExerciseModal = useCallback(() => setExerciseModalOpen(true), []);
  const handleOpenDateJump = useCallback(() => setDateJumpOpen(true), []);
  const handleOpenFoodLibrary = useCallback(() => setFoodLibraryOpen(true), []);
  const handleOpenDietSearch = useCallback(() => openDietModal('search'), [openDietModal]);
  const handleOpenSleepModalTab = useCallback(
    (tab?: SleepPanelTab) => openSleepModal(tab),
    [openSleepModal]
  );
  const handleUpdateProfile = useCallback(
    (profile: UserProfile) => setState((prev) => ({ ...prev, profile })),
    []
  );
  const handleImportState = useCallback((next: AppState) => setState(next), []);
  const handleConsumeAutoFocusAi = useCallback(() => setSettingsAutoFocusAi(false), []);
  const handleSaveMealAsTemplate = useCallback((tpl: MealTemplate) => {
    setState((prev) => ({ ...prev, mealTemplates: [tpl, ...prev.mealTemplates] }));
  }, []);
  const handleDeleteFood = useCallback(
    (id: string) =>
      setState((prev) => ({ ...prev, foodLogs: prev.foodLogs.filter((f) => f.id !== id) })),
    []
  );
  const handleDeleteExercise = useCallback(
    (id: string) =>
      setState((prev) => ({ ...prev, exerciseLogs: prev.exerciseLogs.filter((e) => e.id !== id) })),
    []
  );
  const handleResetAllLogs = useCallback(() => {
    setBleLiveWeightKg(null);
    setBleError(null);
    weighTrackerRef.current.reset();
    const fresh = clearAllAppStorage(latestStateRef.current);
    viewScrollMapRef.current = {};
    setState(fresh);
    setSelectedDate(getCountryClockInfo(fresh.profile.countryCode).dateStr);
    void pedometerRef.current?.calibrateToday?.(0);
  }, []);

  const dayMetricWithSteps = useMemo(
    () => ({ ...dayMetric, steps: effectiveDaySteps }),
    [dayMetric, effectiveDaySteps]
  );
  const currentSlotCarb = mealCarbStatuses[smartCurrentMeal.mealType];

  const layoutProps = useMemo(
    () => ({
      todayStr: clock.dateStr,
      selectedDate,
      onChangeDate: setSelectedDate,
      onOpenDateJump: handleOpenDateJump,
      countryCode: state.profile.countryCode,
      countryName: countryStd.name,
      clockTimeStr: clock.timeStr,
      activeMealWindow: mealStatusContext.activeMealWindow,
      missedMeals: mealStatusContext.missedMeals,
      currentSlotCarb,
      targets,
      lateNightAdvice,
      customCupMl: state.profile.customWaterCupMl,
      quickWaterStepMl: state.profile.quickWaterStepMl ?? 250,
      recommendedSteps,
      dayFoods,
      dayExercises,
      dayMetric: dayMetricWithSteps,
      pendingSleep: state.pendingSleep,
      onChangeWaterDelta: handleChangeWaterDelta,
      onOpenQuickWaterStep: handleOpenQuickWaterStep,
      onOpenWaterModal: handleOpenWaterModal,
      onOpenSleepModal: handleOpenSleepModalDefault,
      onOpenSleepModalTab: handleOpenSleepModalTab,
      onQuickStartSleep: handleQuickStartSleep,
      onQuickCompletePendingSleep: handleQuickCompletePendingSleep,
      onOpenStepsModal: handleOpenStepsModal,
      onOpenToiletModal: handleOpenToiletModal,
      onEditFood: setEditingFood,
      onDeleteFood: handleDeleteFood,
      onDeleteExercise: handleDeleteExercise,
      onOpenDietModal: openDietModal,
      onOpenExerciseModal: handleOpenExerciseModal,
      onNavigateView: setActiveView,
    }),
    [
      clock.dateStr,
      clock.timeStr,
      selectedDate,
      handleOpenDateJump,
      state.profile.countryCode,
      countryStd.name,
      mealStatusContext.activeMealWindow,
      mealStatusContext.missedMeals,
      currentSlotCarb,
      targets,
      lateNightAdvice,
      state.profile.customWaterCupMl,
      state.profile.quickWaterStepMl,
      recommendedSteps,
      dayFoods,
      dayExercises,
      dayMetricWithSteps,
      state.pendingSleep,
      handleChangeWaterDelta,
      handleOpenQuickWaterStep,
      handleOpenWaterModal,
      handleOpenSleepModalDefault,
      handleOpenSleepModalTab,
      handleQuickStartSleep,
      handleQuickCompletePendingSleep,
      handleOpenStepsModal,
      handleOpenToiletModal,
      handleDeleteFood,
      handleDeleteExercise,
      openDietModal,
      handleOpenExerciseModal,
    ]
  );

  const renderHomeByLayout = () => {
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
  };

  const renderPane = (tab: AppView, isActive: boolean) => {
    if (tab === 'home') return renderHomeByLayout();
    if (tab === 'diet') {
      return (
        <DietSectionView
          layoutId={layoutId}
          countryCode={state.profile.countryCode}
          dayFoods={dayFoods}
          targets={targets}
          mealCarbStatuses={mealCarbStatuses}
          lateNightAdvice={lateNightAdvice}
          missedMeals={mealStatusContext.missedMeals}
          onEditFood={setEditingFood}
          onDeleteFood={handleDeleteFood}
          onOpenDietModal={openDietModal}
          onOpenFoodLibrary={handleOpenFoodLibrary}
          onSaveMealAsTemplate={handleSaveMealAsTemplate}
        />
      );
    }
    if (tab === 'exercise') {
      return (
        <ExerciseSectionView
          layoutId={layoutId}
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
          onOpenDietModal={handleOpenDietSearch}
          onOpenStepsModal={handleOpenStepsModal}
          onOpenExerciseModal={handleOpenExerciseModal}
          onOpenWaterModal={handleOpenWaterModal}
          onOpenSettings={openSettingsForAi}
          onDeleteExercise={handleDeleteExercise}
        />
      );
    }
    if (tab === 'trends') {
      return (
        <TrendsTab
          isActive={isActive}
          layoutId={layoutId}
          profile={state.profile}
          todayStr={clock.dateStr}
          countryName={countryStd.name}
          foodLogs={state.foodLogs}
          exerciseLogs={state.exerciseLogs}
          bodyMetrics={state.bodyMetrics}
          pendingScaleReadings={pendingScaleReadings}
          targets={targets}
          lateNightAdvice={lateNightAdvice}
          onOpenSleepModal={handleOpenSleepModalDefault}
          onOpenStepsModal={handleOpenStepsModal}
          onOpenToiletModal={handleOpenToiletModal}
          onOpenDietModal={openDietModal}
          onDeleteScaleEntry={handleDeleteScaleEntry}
          onDeletePendingScale={handleDeletePendingScale}
          onAssignPendingScale={handleAssignScaleToSelf}
          onSaveBodyMetric={handleSaveBodyMetric}
          onJumpToDate={handleJumpToDateFromTrends}
        />
      );
    }
    return (
      <SettingsTab
        state={state}
        isActive={isActive}
        autoFocusAi={settingsAutoFocusAi}
        onConsumeAutoFocusAi={handleConsumeAutoFocusAi}
        onUpdateProfile={handleUpdateProfile}
        onImportState={handleImportState}
        onOpenBleScaleModal={handleOpenBleScaleModal}
        onResetAllLogs={handleResetAllLogs}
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
          profile={state.profile}
          targets={targets}
          dayFoods={dayFoods}
          dayExercises={dayExercises}
          dayMetric={dayMetric}
          currentTimeStr={clock.timeStr}
          visionSettings={state.profile.visionSettings}
          onClose={handleCloseFoodLibrary}
          onSaveCustomFood={handleSaveCustomFood}
          onDeleteCustomFood={handleDeleteCustomFood}
          onToggleFavoriteFood={handleToggleFavoriteFood}
          onToggleFavoriteBrand={handleToggleFavoriteBrand}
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
          onDelete={handleDeleteFood}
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
          customFoods={state.customFoods}
          favoriteFoodIds={state.favoriteFoodIds ?? []}
          favoriteBrands={state.favoriteBrands ?? []}
          profile={state.profile}
          targets={targets}
          dayFoods={dayFoods}
          dayExercises={dayExercises}
          dayMetric={dayMetric}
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
          onSaveCustomFood={handleSaveCustomFood}
          onToggleFavoriteFood={handleToggleFavoriteFood}
          onToggleFavoriteBrand={handleToggleFavoriteBrand}
          onOpenSettings={openSettingsForAi}
        />
      )}
      {quickWaterStepOpen && (
        <QuickWaterStepModal
          isOpen={quickWaterStepOpen}
          currentStepMl={state.profile.quickWaterStepMl ?? 250}
          onClose={() => setQuickWaterStepOpen(false)}
          onSave={handleSaveQuickWaterStep}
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
          locationSupported={Boolean(locationBridge)}
          locationPermState={locationPermState}
          locationAccuracyLevel={locationAccuracyLevel}
          locationServiceEnabled={locationServiceEnabled}
          locationMotionMode={locationMotionMode}
          locationAccuracyM={locationAccuracyM}
          calibratedStrideM={stepLocationSettings.calibratedStrideM}
          locationError={locationError}
          onRequestLocationPermission={() => void handleRequestPreciseLocationPermission()}
          onCalibrateSteps={handleCalibrateDaySteps}
          onClose={() => setStepsModalOpen(false)}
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
      {bleScaleModalOpen && (
        <BleScaleModal
          isOpen={bleScaleModalOpen}
          supported={Boolean(bleBridge)}
          settings={bleScaleSettings}
          connectionState={bleScaleConnState}
          isScanning={bleScaleScanning}
          discoveredDevices={bleDiscoveredDevices}
          liveWeightKg={bleLiveWeightKg}
          todayScaleLogs={state.bodyMetrics[clock.dateStr]?.scaleLogs ?? []}
          pendingReadings={pendingScaleReadings}
          errorMessage={bleError}
          onStartScan={() => void handleBleStartScan()}
          onStopScan={() => void handleBleStopScan()}
          onSelectDevice={(dev) => void handleBleSelectDevice(dev)}
          onConnectPaired={() => void handleBleConnectPaired()}
          onDisconnect={() => void handleBleDisconnect()}
          onUnpair={() => void handleBleUnpair()}
          onDeleteScaleLog={(entryId) => handleDeleteScaleEntry(clock.dateStr, entryId)}
          onDeletePendingReading={handleDeletePendingScale}
          onAssignPendingReading={handleAssignScaleToSelf}
          onClose={() => {
            setBleScaleModalOpen(false);
            if (bleScaleScanning) void handleBleStopScan();
          }}
        />
      )}
      {scaleToast && (
        <div
          className="fixed inset-x-0 z-40 flex justify-center px-4 pointer-events-none"
          style={{ bottom: 'calc(env(safe-area-inset-bottom, 0px) + 5.25rem)' }}
        >
          <div className="pointer-events-auto t-modal-glass rounded-full px-3.5 py-2 shadow-lg flex items-center gap-2.5 text-xs font-bold tabular-nums max-w-full">
            <Scale className="w-3.5 h-3.5 shrink-0" style={{ color: 'var(--t-protein)' }} />
            <span className="truncate">{scaleToast.message}</span>
            <button
              type="button"
              onClick={() => {
                const { date, entryId } = scaleToast;
                dismissScaleToast();
                handleDeleteScaleEntry(date, entryId);
              }}
              className="px-2 py-0.5 rounded-full t-card-muted text-[11px] font-bold shrink-0 active:scale-95 transition"
              style={{ color: 'var(--t-danger)' }}
            >
              删除
            </button>
          </div>
        </div>
      )}
    </>
  );

  // 架构 3：云卷长廊（右下角悬浮云卷折叠胶囊，底部 80% 完全通透）
  if (layoutId === 'side_rail') {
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
            paneInnerClassName="px-5 scroll-pad-no-header scroll-pad-bottom-float"
            renderPane={renderPane}
          />
          <SideRailNav
            activeView={activeView}
            navAnim={navAnim}
            swipeProgressListenerRef={navSwipeProgressRef}
            onSelectView={(v) => navigateView(v, 'tap')}
            onOpenCamera={() => openDietModal('scan')}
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
            paneInnerClassName="px-5 scroll-pad-no-header scroll-pad-bottom-float"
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
            paneInnerClassName="px-5 scroll-pad-top-header-slim scroll-pad-bottom-open"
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
  // 层境浮坞 / 晶格浮舱 / 灵动双栏 / 折纸画册 的顶栏含中文标题（高度统一为 h-10），底栏全部为纯图标无中文。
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
          paneInnerClassName={`px-5 ${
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

        {/* 8 · 折纸画册 */}
        {layoutId === 'card_stack' && (
          <CardStackBottomNav
            activeView={activeView}
            navAnim={navAnim}
            swipeProgressListenerRef={navSwipeProgressRef}
            onSelectView={(v) => navigateView(v, 'tap')}
          />
        )}

        {/* 6 · 晶格浮舱 */}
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
