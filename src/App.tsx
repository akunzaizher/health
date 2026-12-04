import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Camera,
  Dumbbell,
  Home,
  Settings,
  Utensils,
} from 'lucide-react';
import type {
  AppState,
  DailyBodyMetric,
  ExerciseLogEntry,
  FoodItem,
  FoodLogEntry,
  MealTemplate,
  MealType,
  UserProfile,
} from './types/health';
import { loadAppState, saveAppState } from './services/storage';
import {
  calculateAgeFromBirthDate,
  calculateBmiAssessment,
  getDailyMealCarbStatuses,
  getEffectiveTargets,
  getMonthlyLateNightAdvice,
  shiftDateStr,
  summarizeFoodLogs,
} from './utils/nutrition';
import { getCountryClockInfo, getCountryStandard } from './data/countries';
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
import { DateJumpModal } from './components/DateJumpModal';
import { HydrationModal } from './components/HydrationModal';
import { SleepModal } from './components/SleepModal';
import { StepsModal } from './components/StepsModal';
import { ToiletModal } from './components/ToiletModal';
import {
  DailyExerciseRecommendationModal,
  DailyExerciseSummaryBar,
} from './components/DailyExerciseRecommendationCard';
import { ElasticScrollView } from './components/ElasticScrollView';
import {
  getRecommendedDailySteps,
  getSavedPedometerEnabled,
  startRealtimePedometer,
  type PedometerController,
  type PedometerTelemetry,
} from './services/pedometerService';
import { calculateDailyExerciseRecommendation } from './utils/exerciseRecommendation';
import { hasConfiguredAiModel } from './services/standardVerifierService';
import { ensurePinyinDictLoaded } from './services/imeAssetLoader';

type AppView = 'home' | 'diet' | 'exercise' | 'trends' | 'settings';

export const App: React.FC = () => {
  const [state, setState] = useState<AppState>(() => loadAppState());
  const [activeView, setActiveView] = useState<AppView>('home');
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
  useEffect(() => {
    if (prevCountryRef.current !== state.profile.countryCode) {
      prevCountryRef.current = state.profile.countryCode;
      setSelectedDate(clock.dateStr);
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

  const stepMergeMode: 'max' | 'replace' = state.profile.stepMergeMode ?? 'max';

  // 实时步行加速度传感器状态（运动学步态引擎 + 离线可用）
  const [isStepTracking, setIsStepTracking] = useState(false);
  const [stepTrackingError, setStepTrackingError] = useState<string | null>(null);
  const [stepTelemetry, setStepTelemetry] = useState<PedometerTelemetry | null>(null);
  const pedometerRef = useRef<PedometerController | null>(null);
  const clockRef = useRef(clock);
  clockRef.current = clock;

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

  useEffect(() => {
    return () => {
      pedometerRef.current?.stop();
      pedometerRef.current = null;
    };
  }, []);

  // 监听微信 OAuth / 小程序 WebView 授权回调参数（?wechat_steps=xxx&wechat_auth=1）
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const rawSteps = params.get('wechat_steps');
    const authFlag = params.get('wechat_auth');
    if (rawSteps !== null || authFlag === '1') {
      const parsed = rawSteps !== null ? Number(rawSteps) : NaN;
      const validSteps =
        Number.isFinite(parsed) && parsed >= 0 && parsed <= 200000
          ? Math.round(parsed)
          : null;
      const todayKey = clockRef.current.dateStr;
      const nowStr = clockRef.current.timeStr;
      setState((prev) => {
        const mode = prev.profile.stepMergeMode ?? 'max';
        const ex = prev.bodyMetrics[todayKey] ?? { date: todayKey, waterMl: 0 };
        const prevSensor =
          ex.sensorSteps ?? (ex.stepsSource === 'sensor' ? (ex.steps ?? 0) : 0);
        const nextWechat =
          validSteps !== null
            ? validSteps
            : (ex.wechatSteps ?? (ex.stepsSource === 'wechat' ? (ex.steps ?? 0) : 0));
        const effectiveSteps =
          mode === 'replace' ? nextWechat : Math.max(prevSensor, nextWechat);
        return {
          ...prev,
          profile: { ...prev.profile, wechatAuthorized: true },
          bodyMetrics:
            validSteps !== null
              ? {
                  ...prev.bodyMetrics,
                  [todayKey]: {
                    ...ex,
                    sensorSteps: prevSensor,
                    wechatSteps: nextWechat,
                    steps: effectiveSteps,
                    stepsSource:
                      mode === 'replace' || nextWechat >= prevSensor ? 'wechat' : 'sensor',
                    stepsSyncedAt: nowStr,
                  },
                }
              : prev.bodyMetrics,
        };
      });
      params.delete('wechat_steps');
      params.delete('wechat_auth');
      const nextSearch = params.toString();
      const nextUrl = `${window.location.pathname}${nextSearch ? `?${nextSearch}` : ''}${window.location.hash}`;
      window.history.replaceState({}, '', nextUrl);
    }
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
        '--t-glass-sheen': colorTheme.vars.glassSheen,
        '--t-glass-rim': colorTheme.vars.glassRim,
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
        '--t-carbs': colorTheme.vars.carbsColor,
        '--t-fat': colorTheme.vars.fatColor,
        '--t-water': colorTheme.vars.waterColor,
        '--t-water-soft': colorTheme.vars.waterSoftBg,
        '--t-water-soft-text': colorTheme.vars.waterSoftText,
        '--t-sleep': colorTheme.vars.sleepColor,
        '--t-danger': colorTheme.vars.dangerColor,
        '--t-nav-bg': colorTheme.vars.navBg,
        '--t-font-family': fontStyle.fontFamily,
        '--t-letter-spacing': fontStyle.letterSpacing ?? 'normal',
      }) as React.CSSProperties,
    [colorTheme, fontStyle]
  );

  const targets = useMemo(() => getEffectiveTargets(state.profile), [state.profile]);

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
    setDietModalMeal(mealType ?? clock.recommendedMealType);
    setDietModalOpen(true);
  };

  const handleChangeWaterDelta = (deltaMl: number) => {
    setState((prev) => {
      const ex = prev.bodyMetrics[selectedDate] ?? { date: selectedDate, waterMl: 0 };
      return {
        ...prev,
        bodyMetrics: {
          ...prev.bodyMetrics,
          [selectedDate]: { ...ex, waterMl: Math.max(0, ex.waterMl + deltaMl) },
        },
      };
    });
  };

  const handleSetWaterExact = (ml: number) => {
    setState((prev) => {
      const ex = prev.bodyMetrics[selectedDate] ?? { date: selectedDate, waterMl: 0 };
      return {
        ...prev,
        bodyMetrics: {
          ...prev.bodyMetrics,
          [selectedDate]: { ...ex, waterMl: Math.max(0, Math.round(ml)) },
        },
      };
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
    m.sensorSteps ?? (m.stepsSource === 'sensor' ? (m.steps ?? 0) : 0);

  const resolveWeChatSteps = (m: DailyBodyMetric): number =>
    m.wechatSteps ?? (m.stepsSource === 'wechat' ? (m.steps ?? 0) : 0);

  const daySensorSteps = resolveSensorSteps(dayMetric);
  const dayWeChatSteps = resolveWeChatSteps(dayMetric);
  const effectiveDaySteps =
    stepMergeMode === 'replace'
      ? dayWeChatSteps
      : Math.max(
          daySensorSteps,
          dayWeChatSteps,
          dayMetric.stepsSource === 'manual' ? (dayMetric.steps ?? 0) : 0
        );

  const handleUpdateWeChatSteps = (nextWeChatSteps: number, authorized = true) => {
    const cleanSteps = Math.max(0, Math.min(200000, Math.round(nextWeChatSteps)));
    setState((prev) => {
      const mode = prev.profile.stepMergeMode ?? 'max';
      const ex = prev.bodyMetrics[selectedDate] ?? { date: selectedDate, waterMl: 0 };
      const sensor = resolveSensorSteps(ex);
      const effective = mode === 'replace' ? cleanSteps : Math.max(sensor, cleanSteps);
      return {
        ...prev,
        profile: authorized
          ? { ...prev.profile, wechatAuthorized: true }
          : prev.profile,
        bodyMetrics: {
          ...prev.bodyMetrics,
          [selectedDate]: {
            ...ex,
            sensorSteps: sensor,
            wechatSteps: cleanSteps,
            steps: effective,
            stepsSource: mode === 'replace' || cleanSteps >= sensor ? 'wechat' : 'sensor',
            stepsSyncedAt: getCountryClockInfo(prev.profile.countryCode, new Date()).timeStr,
          },
        },
      };
    });
  };

  const handleChangeStepMergeMode = (nextMode: 'max' | 'replace') => {
    if (nextMode === 'replace') {
      // 切换为「覆盖」模式时，立即停用实时计步并清除状态
      pedometerRef.current?.stop();
      pedometerRef.current = null;
      setIsStepTracking(false);
      setStepTrackingError(null);
    }
    setState((prev) => {
      const nextMetrics: Record<string, DailyBodyMetric> = {};
      for (const [dateKey, m] of Object.entries(prev.bodyMetrics)) {
        const sensor = resolveSensorSteps(m);
        const wechat = resolveWeChatSteps(m);
        const effective = nextMode === 'replace' ? wechat : Math.max(sensor, wechat);
        nextMetrics[dateKey] = {
          ...m,
          sensorSteps: sensor,
          wechatSteps: wechat,
          steps: effective,
          stepsSource:
            nextMode === 'replace'
              ? wechat > 0
                ? 'wechat'
                : undefined
              : wechat > sensor
                ? 'wechat'
                : sensor > 0
                  ? 'sensor'
                  : m.stepsSource,
        };
      }
      return {
        ...prev,
        profile: { ...prev.profile, stepMergeMode: nextMode },
        bodyMetrics: nextMetrics,
      };
    });
  };

  const handleUpdateWeChatAuthConfig = (url: string, authorized?: boolean) => {
    setState((prev) => ({
      ...prev,
      profile: {
        ...prev.profile,
        wechatAuthUrl: url,
        wechatAuthorized:
          authorized !== undefined ? authorized : prev.profile.wechatAuthorized,
      },
    }));
  };

  const applySensorStepDelta = (deltaSteps: number) => {
    if (deltaSteps <= 0) return;
    setState((prev) => {
      if ((prev.profile.stepMergeMode ?? 'max') === 'replace') return prev;
      const live = getCountryClockInfo(prev.profile.countryCode, new Date());
      const todayKey = live.dateStr;
      const nowStr = live.timeStr;
      const ex = prev.bodyMetrics[todayKey] ?? { date: todayKey, waterMl: 0 };
      const nextSensor = resolveSensorSteps(ex) + deltaSteps;
      const wechat = resolveWeChatSteps(ex);
      const effective = Math.max(nextSensor, wechat);
      return {
        ...prev,
        bodyMetrics: {
          ...prev.bodyMetrics,
          [todayKey]: {
            ...ex,
            sensorSteps: nextSensor,
            wechatSteps: wechat,
            steps: effective,
            stepsSource: nextSensor >= wechat ? 'sensor' : 'wechat',
            stepsSyncedAt: nowStr,
          },
        },
      };
    });
  };

  // 若用户此前已开启实时计步，重新打开应用（含断网离线 PWA 启动）时自动静默恢复监听
  useEffect(() => {
    if (stepMergeMode !== 'max' || !getSavedPedometerEnabled() || pedometerRef.current) return;
    const DME =
      typeof DeviceMotionEvent !== 'undefined'
        ? (DeviceMotionEvent as unknown as { requestPermission?: () => Promise<string> })
        : null;
    if (DME && typeof DME.requestPermission === 'function') return; // iOS 需点击手势授权
    let cancelled = false;
    void startRealtimePedometer(
      (delta, tel) => {
        if (cancelled) return;
        setStepTelemetry(tel);
        applySensorStepDelta(delta);
      },
      () => {
        if (!cancelled) setIsStepTracking(false);
      },
      (tel) => {
        if (!cancelled) setStepTelemetry(tel);
      }
    ).then((ctrl) => {
      if (cancelled) {
        ctrl?.stop();
        return;
      }
      if (ctrl) {
        pedometerRef.current = ctrl;
        setIsStepTracking(true);
      }
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleToggleStepTracking = async () => {
    // 覆盖模式下实时计步功能失效
    if (stepMergeMode === 'replace') {
      pedometerRef.current?.stop();
      pedometerRef.current = null;
      setIsStepTracking(false);
      setStepTelemetry(null);
      setStepTrackingError(null);
      return;
    }
    if (isStepTracking) {
      pedometerRef.current?.stop();
      pedometerRef.current = null;
      setIsStepTracking(false);
      setStepTelemetry(null);
      setStepTrackingError(null);
      return;
    }
    setStepTrackingError(null);
    const ctrl = await startRealtimePedometer(
      (deltaSteps, tel) => {
        setStepTelemetry(tel);
        applySensorStepDelta(deltaSteps);
      },
      (errMsg) => {
        setStepTrackingError(errMsg);
        setIsStepTracking(false);
        setStepTelemetry(null);
      },
      (tel) => {
        setStepTelemetry(tel);
      }
    );
    if (ctrl) {
      pedometerRef.current = ctrl;
      setIsStepTracking(true);
    }
  };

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
    isStepTracking: isStepTracking && stepMergeMode === 'max',
    dayFoods,
    dayExercises,
    dayMetric: { ...dayMetric, steps: effectiveDaySteps },
    onChangeWaterDelta: handleChangeWaterDelta,
    onOpenWaterModal: () => setWaterModalOpen(true),
    onOpenSleepModal: () => setSleepModalOpen(true),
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
          currentSlotCarb={mealCarbStatuses[clock.recommendedMealType]}
          onQuickLogMeal={(meal) => openDietModal('search', meal)}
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

  const renderMainContent = () => {
    if (activeView === 'home') return renderHomeByLayout();
    if (activeView === 'diet') {
      return (
        <DietSectionView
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
    if (activeView === 'exercise') {
      return (
        <ExerciseSectionView
          profile={state.profile}
          targets={targets}
          dayFoods={dayFoods}
          dayExercises={dayExercises}
          allExercises={state.exerciseLogs}
          dailyExerciseRec={dailyExerciseRec}
          steps={effectiveDaySteps}
          stepsSource={dayMetric.stepsSource}
          recommendedSteps={recommendedSteps}
          heightCm={state.profile.heightCm}
          weightKg={state.profile.weightKg}
          isStepTracking={isStepTracking && stepMergeMode === 'max'}
          onOpenDietModal={() => openDietModal('search')}
          onOpenStepsModal={() => setStepsModalOpen(true)}
          onOpenExerciseModal={() => setExerciseModalOpen(true)}
          onOpenWaterModal={() => setWaterModalOpen(true)}
          onOpenSettings={openSettingsForAi}
          onDeleteExercise={layoutProps.onDeleteExercise}
        />
      );
    }
    if (activeView === 'trends') {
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
          onOpenSleepModal={() => setSleepModalOpen(true)}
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
        autoFocusAi={settingsAutoFocusAi}
        onConsumeAutoFocusAi={() => setSettingsAutoFocusAi(false)}
        onUpdateProfile={(profile: UserProfile) => setState((prev) => ({ ...prev, profile }))}
        onImportState={(next) => setState(next)}
        onResetAllLogs={() =>
          setState((prev) => ({ ...prev, foodLogs: [], exerciseLogs: [], bodyMetrics: {} }))
        }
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
          countryName={countryStd.name}
          remainingBudget={remainingBudget}
          mealCarbStatuses={mealCarbStatuses}
          lateNightAdvice={lateNightAdvice}
          customFoods={state.customFoods}
          allFoodLogs={state.foodLogs}
          yesterdayFoods={yesterdayFoods}
          visionSettings={state.profile.visionSettings}
          onClose={() => setDietModalOpen(false)}
          onAddFoodLogs={(entries: FoodLogEntry[]) =>
            setState((prev) => ({ ...prev, foodLogs: [...entries, ...prev.foodLogs] }))
          }
          onSaveCustomFood={(item: FoodItem) =>
            setState((prev) => ({ ...prev, customFoods: [item, ...prev.customFoods] }))
          }
          onOpenSettings={openSettingsForAi}
        />
      )}
      {foodLibraryOpen && (
        <FoodLibraryModal
          isOpen={foodLibraryOpen}
          customFoods={state.customFoods}
          visionSettings={state.profile.visionSettings}
          onClose={() => setFoodLibraryOpen(false)}
          onSaveCustomFood={(item: FoodItem) =>
            setState((prev) => ({ ...prev, customFoods: [item, ...prev.customFoods] }))
          }
          onDeleteCustomFood={(id: string) =>
            setState((prev) => ({
              ...prev,
              customFoods: prev.customFoods.filter((f) => f.id !== id),
            }))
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
          onSelectDate={(d) => setSelectedDate(d)}
          onClose={() => setDateJumpOpen(false)}
        />
      )}
      {waterModalOpen && (
        <HydrationModal
          isOpen={waterModalOpen}
          waterMl={dayMetric.waterMl}
          targetMl={targets.waterMl}
          customCupMl={state.profile.customWaterCupMl}
          visionSettings={state.profile.visionSettings}
          onClose={() => setWaterModalOpen(false)}
          onChangeDelta={handleChangeWaterDelta}
          onSetExact={handleSetWaterExact}
          onUpdateCustomCupMl={(cupMl) =>
            setState((prev) => ({
              ...prev,
              profile: { ...prev.profile, customWaterCupMl: cupMl },
            }))
          }
          onOpenSettings={openSettingsForAi}
        />
      )}
      {sleepModalOpen && (
        <SleepModal
          isOpen={sleepModalOpen}
          metric={dayMetric}
          countryName={countryStd.name}
          sleepRangeH={[targets.sleepMinH, targets.sleepMaxH]}
          onClose={() => setSleepModalOpen(false)}
          onSave={handleSaveBodyMetric}
        />
      )}
      {stepsModalOpen && (
        <StepsModal
          isOpen={stepsModalOpen}
          steps={effectiveDaySteps}
          sensorSteps={daySensorSteps}
          wechatSteps={dayWeChatSteps}
          stepsSource={dayMetric.stepsSource}
          stepsSyncedAt={dayMetric.stepsSyncedAt}
          stepMergeMode={stepMergeMode}
          wechatAuthorized={Boolean(state.profile.wechatAuthorized)}
          wechatAuthUrl={state.profile.wechatAuthUrl ?? ''}
          targetSteps={state.profile.healthGoals?.targetSteps}
          dynamicRec={dailyExerciseRec}
          countryCode={state.profile.countryCode}
          age={state.profile.age ?? 25}
          heightCm={state.profile.heightCm}
          weightKg={state.profile.weightKg}
          isTracking={isStepTracking && stepMergeMode === 'max'}
          trackingError={stepTrackingError}
          telemetry={stepTelemetry}
          visionSettings={state.profile.visionSettings}
          onToggleTracking={() => void handleToggleStepTracking()}
          onChangeMergeMode={handleChangeStepMergeMode}
          onUpdateWeChatSteps={handleUpdateWeChatSteps}
          onUpdateWeChatAuthConfig={handleUpdateWeChatAuthConfig}
          onOpenSettings={openSettingsForAi}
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
          onSaveMetric={handleSaveBodyMetric}
          onClose={() => setToiletModalOpen(false)}
        />
      )}
    </>
  );

  // 架构 3：左侧竖轨（Apple iOS 26 / visionOS 悬浮圆角液态玻璃竖轨，全屏内容满帧回弹）
  if (layoutId === 'side_rail') {
    return (
      <div style={themeStyle} className="t-page h-[100dvh] w-full overflow-hidden flex justify-center">
        <div className="w-full max-w-lg h-full relative overflow-hidden">
          <aside
            className="absolute left-2.5 top-3 bottom-3 w-[52px] rounded-[26px] flex flex-col items-center justify-between py-3 t-nav z-30"
            style={{ border: '1px solid var(--t-border)' }}
          >
            <div className="flex flex-col items-center gap-2.5 sm:gap-3.5">
              {(
                [
                  ['home', Home, '今日'],
                  ['diet', Utensils, '饮食'],
                  ['exercise', Dumbbell, '运动'],
                  ['trends', BarChart3, '趋势'],
                ] as const
              ).map(([k, Icon, lbl]) => (
                <button
                  key={k}
                  onClick={() => setActiveView(k)}
                  className={`w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 transition ${
                    activeView === k ? 't-pill-soft' : 'opacity-50 hover:opacity-100'
                  }`}
                  title={lbl}
                  aria-label={lbl}
                >
                  <Icon className="w-4 h-4" />
                </button>
              ))}
              <button
                onClick={() => openDietModal('scan')}
                className="w-9 h-9 rounded-2xl t-btn-accent flex items-center justify-center shrink-0 active:scale-95 transition"
                title="拍照"
                aria-label="拍照"
              >
                <Camera className="w-4 h-4" />
              </button>
            </div>
            <button
              onClick={() => setActiveView('settings')}
              className={`w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 transition ${
                activeView === 'settings' ? 't-pill-soft' : 'opacity-50 hover:opacity-100'
              }`}
              title="设置"
              aria-label="设置"
            >
              <Settings className="w-4 h-4" />
            </button>
          </aside>
          <ElasticScrollView
            resetKey={activeView}
            scrollKey={activeView}
            savedScrollMap={viewScrollMapRef}
            className="w-full h-full"
            innerClassName="pl-[68px] pr-3.5 scroll-pad-no-header safe-bottom"
          >
            {renderMainContent()}
          </ElasticScrollView>
        </div>
        {modals}
        <div id="app-modal-root" />
      </div>
    );
  }

  // 架构 4：林深顶导（悬浮液态玻璃顶导胶囊，主内容穿行于顶栏后方呈现真实光学折射）
  if (layoutId === 'top_deck') {
    return (
      <div style={themeStyle} className="t-page h-[100dvh] w-full overflow-hidden flex flex-col items-center">
        <div className="w-full max-w-lg h-full relative overflow-hidden">
          <header className="absolute top-0 inset-x-0 z-30 px-3.5 safe-top pb-2 pointer-events-none">
            <div
              className="pointer-events-auto grid grid-cols-5 gap-1 p-1 rounded-full t-nav"
              style={{ border: '1px solid var(--t-border)' }}
            >
              {(
                [
                  ['home', '今日'],
                  ['diet', '饮食'],
                  ['exercise', '运动'],
                  ['trends', '趋势'],
                  ['settings', '设置'],
                ] as const
              ).map(([k, lbl]) => (
                <button
                  key={k}
                  onClick={() => setActiveView(k)}
                  className={`py-1.5 rounded-full text-[11px] font-bold transition ${
                    activeView === k ? 't-btn-accent' : 'opacity-65'
                  }`}
                >
                  {lbl}
                </button>
              ))}
            </div>
          </header>
          <ElasticScrollView
            resetKey={activeView}
            scrollKey={activeView}
            savedScrollMap={viewScrollMapRef}
            className="w-full h-full"
            innerClassName="px-4 scroll-pad-top-deck safe-bottom"
          >
            {renderMainContent()}
          </ElasticScrollView>
          <button
            onClick={() => openDietModal('scan')}
            className="absolute bottom-5 right-4 z-40 w-12 h-12 rounded-full t-btn-accent shadow-xl flex items-center justify-center active:scale-95 transition"
            aria-label="拍照"
          >
            <Camera className="w-5 h-5" />
          </button>
        </div>
        {modals}
        <div id="app-modal-root" />
      </div>
    );
  }

  const hasSettingsInBottomTab =
    layoutId === 'sand_bento' ||
    layoutId === 'mocha_ledger' ||
    layoutId === 'carbon_focus' ||
    layoutId === 'card_stack' ||
    layoutId === 'zen_list';

  // 顶栏中文与底栏中文严格互斥：
  // 暖砂律动 / 焦糖手账 / 素简清单 的底栏含中文标签，因此顶部栏位无中文（隐藏冗余顶栏）；
  // 环镜极简 / 暮灰四环 / 灵动双栏 / 表盘矩阵 的顶栏含中文标题，因此底栏全部为纯图标无中文。
  const bottomTabHasChinese =
    layoutId === 'sand_bento' || layoutId === 'mocha_ledger' || layoutId === 'zen_list';

  const scrollBottomPadClass =
    layoutId === 'zen_list'
      ? 'scroll-pad-bottom-zen'
      : layoutId === 'sand_bento' || layoutId === 'mocha_ledger'
        ? 'scroll-pad-bottom-bar'
        : 'scroll-pad-bottom-float';

  return (
    <div style={themeStyle} className="t-page h-[100dvh] w-full overflow-hidden flex flex-col items-center">
      <div className="w-full max-w-lg h-full relative overflow-hidden">
        {!bottomTabHasChinese && (
          <header
            className="absolute top-0 inset-x-0 z-30 t-header px-4 safe-top pb-2.5 flex items-center justify-between"
            style={{ borderBottom: layoutId === 'aura_ring' ? 'none' : '1px solid var(--t-border)' }}
          >
            <span className="text-sm font-extrabold tracking-tight">{viewTitle}</span>
            {!hasSettingsInBottomTab && (
              <button
                onClick={() => setActiveView('settings')}
                className={`p-1.5 rounded-full transition ${
                  activeView === 'settings' ? 't-btn-accent' : 'opacity-65 hover:opacity-100'
                }`}
                aria-label="设置"
              >
                <Settings className="w-4 h-4" />
              </button>
            )}
          </header>
        )}

        <ElasticScrollView
          resetKey={activeView}
          scrollKey={activeView}
          savedScrollMap={viewScrollMapRef}
          className="w-full h-full"
          innerClassName={`px-4 ${
            bottomTabHasChinese ? 'scroll-pad-no-header' : 'scroll-pad-top-header'
          } ${scrollBottomPadClass}`}
        >
          {renderMainContent()}
        </ElasticScrollView>

        {/* 1 · 环镜极简：悬浮液态玻璃胶囊底栏（无中文） */}
        {layoutId === 'aura_ring' && (
          <div className="absolute bottom-0 inset-x-0 z-40 pointer-events-none px-4 pb-1 safe-bottom flex justify-center">
            <nav
              className="pointer-events-auto t-nav rounded-full px-3 py-2 flex items-center justify-between w-full max-w-sm"
              style={{ border: '1px solid var(--t-border)' }}
            >
              {(
                [
                  ['home', Home, '今日'],
                  ['diet', Utensils, '饮食'],
                ] as const
              ).map(([k, Icon, lbl]) => (
                <button
                  key={k}
                  onClick={() => setActiveView(k)}
                  aria-label={lbl}
                  className={`p-2.5 rounded-full transition ${
                    activeView === k ? 't-pill-soft' : 'opacity-50'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </button>
              ))}
              <button
                onClick={() => openDietModal('scan')}
                className="w-11 h-11 rounded-full t-btn-accent flex items-center justify-center active:scale-95 transition"
                aria-label="拍照"
              >
                <Camera className="w-5 h-5" />
              </button>
              {(
                [
                  ['exercise', Dumbbell, '运动'],
                  ['trends', BarChart3, '趋势'],
                ] as const
              ).map(([k, Icon, lbl]) => (
                <button
                  key={k}
                  onClick={() => setActiveView(k)}
                  aria-label={lbl}
                  className={`p-2.5 rounded-full transition ${
                    activeView === k ? 't-pill-soft' : 'opacity-50'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </button>
              ))}
            </nav>
          </div>
        )}

        {/* 2 · 暖砂律动：液态玻璃 4 键中文底栏（顶栏无中文） */}
        {layoutId === 'sand_bento' && (
          <div className="absolute bottom-0 inset-x-0 z-40 pointer-events-none px-3 pb-1 safe-bottom flex justify-center">
            <nav
              className="pointer-events-auto t-nav rounded-[26px] px-2 py-1.5 w-full"
              style={{ border: '1px solid var(--t-border)' }}
            >
              <div className="grid grid-cols-4 gap-1">
                {(
                  [
                    ['home', Home, '今日'],
                    ['diet', Utensils, '饮食'],
                    ['trends', BarChart3, '趋势'],
                    ['settings', Settings, '设置'],
                  ] as const
                ).map(([k, Icon, lbl]) => (
                  <button
                    key={k}
                    onClick={() => setActiveView(k)}
                    className={`flex flex-col items-center gap-0.5 py-1.5 rounded-2xl transition ${
                      activeView === k ? 't-pill-soft' : 'opacity-60'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span className="text-[10px] font-semibold">{lbl}</span>
                  </button>
                ))}
              </div>
            </nav>
          </div>
        )}

        {/* 7 · 灵动双栏：分离式悬浮液态玻璃胶囊 + 独立右侧拍照球（无中文） */}
        {layoutId === 'horizon_split' && (
          <div className="absolute bottom-0 inset-x-0 z-40 pointer-events-none px-4 pb-1 safe-bottom flex justify-center">
            <div className="pointer-events-auto w-full max-w-sm flex items-center gap-2.5">
              <nav
                className="flex-1 t-nav rounded-full px-3 py-2 flex items-center justify-around"
                style={{ border: '1px solid var(--t-border)' }}
              >
                {(
                  [
                    ['home', Home, '今日'],
                    ['diet', Utensils, '饮食'],
                    ['exercise', Dumbbell, '运动'],
                    ['trends', BarChart3, '趋势'],
                  ] as const
                ).map(([k, Icon, lbl]) => (
                  <button
                    key={k}
                    onClick={() => setActiveView(k)}
                    aria-label={lbl}
                    className={`p-2 rounded-full transition ${
                      activeView === k ? 't-pill-soft' : 'opacity-50'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                  </button>
                ))}
              </nav>
              <button
                onClick={() => openDietModal('scan')}
                className="w-12 h-12 rounded-full t-btn-accent flex items-center justify-center shrink-0 active:scale-95 transition"
                aria-label="拍照"
              >
                <Camera className="w-5 h-5" />
              </button>
            </div>
          </div>
        )}

        {/* 8 · 表盘矩阵：悬浮液态玻璃 5 键图标矩阵底栏（顶栏含中文，底栏无中文） */}
        {layoutId === 'card_stack' && (
          <div className="absolute bottom-0 inset-x-0 z-40 pointer-events-none px-4 pb-1 safe-bottom flex justify-center">
            <nav
              className="pointer-events-auto t-nav rounded-[26px] px-2.5 py-2 grid grid-cols-5 gap-1.5 w-full max-w-md"
              style={{ border: '1px solid var(--t-border)' }}
            >
              {(
                [
                  ['home', Home, '今日'],
                  ['diet', Utensils, '饮食'],
                  ['exercise', Dumbbell, '运动'],
                  ['trends', BarChart3, '趋势'],
                  ['settings', Settings, '设置'],
                ] as const
              ).map(([k, Icon, lbl]) => (
                <button
                  key={k}
                  onClick={() => setActiveView(k)}
                  aria-label={lbl}
                  className={`py-2 rounded-2xl flex items-center justify-center transition ${
                    activeView === k ? 't-pill-soft' : 'opacity-55'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                </button>
              ))}
            </nav>
          </div>
        )}

        {/* 5 · 焦糖手账：悬浮液态玻璃 3 键中文底栏（顶栏无中文） */}
        {layoutId === 'mocha_ledger' && (
          <div className="absolute bottom-0 inset-x-0 z-40 pointer-events-none px-6 pb-1 safe-bottom flex justify-center">
            <nav
              className="pointer-events-auto t-nav rounded-[26px] px-2 py-1.5 w-full max-w-sm"
              style={{ border: '1px solid var(--t-border)' }}
            >
              <div className="grid grid-cols-3 gap-1">
                {(
                  [
                    ['home', Home, '手账'],
                    ['trends', BarChart3, '趋势'],
                    ['settings', Settings, '设置'],
                  ] as const
                ).map(([k, Icon, lbl]) => (
                  <button
                    key={k}
                    onClick={() => setActiveView(k)}
                    className={`flex flex-col items-center gap-0.5 py-1.5 rounded-2xl transition ${
                      activeView === k ? 't-pill-soft' : 'opacity-60'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    <span className="text-[10px] font-bold">{lbl}</span>
                  </button>
                ))}
              </div>
            </nav>
          </div>
        )}

        {/* 6 · 暮灰四环：悬浮液态玻璃圆点底栏（无中文） */}
        {layoutId === 'carbon_focus' && (
          <div className="absolute bottom-0 inset-x-0 z-40 pointer-events-none px-5 pb-1 safe-bottom flex justify-center">
            <nav
              className="pointer-events-auto t-nav rounded-2xl px-4 py-2.5 flex items-center justify-between w-full max-w-sm"
              style={{ border: '1px solid var(--t-border)' }}
            >
              {(
                [
                  ['home', Home, '今日'],
                  ['diet', Utensils, '饮食'],
                  ['exercise', Dumbbell, '运动'],
                  ['trends', BarChart3, '趋势'],
                  ['settings', Settings, '设置'],
                ] as const
              ).map(([k, Icon, lbl]) => (
                <button
                  key={k}
                  onClick={() => setActiveView(k)}
                  aria-label={lbl}
                  className="flex flex-col items-center gap-1 px-2"
                  style={{ color: activeView === k ? 'var(--t-accent)' : 'var(--t-text-muted)' }}
                >
                  <Icon className="w-4 h-4" />
                  <span
                    className="w-1 h-1 rounded-full transition"
                    style={{ backgroundColor: activeView === k ? 'var(--t-accent)' : 'transparent' }}
                  />
                </button>
              ))}
            </nav>
          </div>
        )}

        {/* 9 · 素简清单：悬浮液态玻璃纯文字底栏（顶栏无中文） */}
        {layoutId === 'zen_list' && (
          <div className="absolute bottom-0 inset-x-0 z-40 pointer-events-none px-5 pb-1 safe-bottom flex justify-center">
            <nav
              className="pointer-events-auto t-nav rounded-full px-5 py-2.5 w-full max-w-sm"
              style={{ border: '1px solid var(--t-border)' }}
            >
              <div className="flex items-center justify-around text-xs tracking-widest">
                {(
                  [
                    ['home', '今日'],
                    ['diet', '饮食'],
                    ['trends', '趋势'],
                    ['settings', '设置'],
                  ] as const
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    onClick={() => setActiveView(k)}
                    className={`pb-0.5 transition ${activeView === k ? 'font-bold' : 'opacity-50'}`}
                    style={{
                      borderBottom:
                        activeView === k ? '1.5px solid var(--t-accent)' : '1.5px solid transparent',
                    }}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </nav>
          </div>
        )}
      </div>
      {modals}
      <div id="app-modal-root" />
    </div>
  );
};

export default App;
