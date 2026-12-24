import type {
  CountryCode,
  DailyBodyMetric,
  DailyTargets,
  ExerciseLogEntry,
  FoodLogEntry,
  MealType,
  PendingSleepSession,
} from '../../types/health';
import type { MealCarbSlotStatus, MonthlyLateNightAdvice } from '../../utils/nutrition';
import type { SleepPanelTab } from '../SleepModal';

export interface LayoutHomeProps {
  todayStr: string;
  selectedDate: string;
  onChangeDate: (d: string) => void;
  onOpenDateJump: () => void;
  countryCode: CountryCode;
  countryName: string;
  clockTimeStr: string;
  activeMealWindow?: { meal: MealType; label: string; logged: boolean } | null;
  missedMeals: Array<{ meal: MealType; label: string }>;
  currentSlotCarb: MealCarbSlotStatus;
  targets: DailyTargets;
  lateNightAdvice: MonthlyLateNightAdvice;
  customCupMl: number;
  quickWaterStepMl: number;
  recommendedSteps: number;
  dayFoods: FoodLogEntry[];
  dayExercises: ExerciseLogEntry[];
  dayMetric: DailyBodyMetric;
  pendingSleep?: PendingSleepSession | null;
  onChangeWaterDelta: (delta: number) => void;
  onOpenQuickWaterStep: () => void;
  onOpenWaterModal: () => void;
  onOpenSleepModal: () => void;
  onOpenSleepModalTab: (tab?: SleepPanelTab) => void;
  onQuickStartSleep: (kind: 'main' | 'nap') => void;
  onQuickCompletePendingSleep: () => void;
  onOpenStepsModal: () => void;
  onOpenToiletModal: () => void;
  onEditFood: (entry: FoodLogEntry) => void;
  onDeleteFood: (id: string) => void;
  onDeleteExercise: (id: string) => void;
  onOpenDietModal: (tab?: 'scan' | 'search', mealType?: MealType) => void;
  onOpenExerciseModal: () => void;
  onNavigateView: (v: 'home' | 'diet' | 'exercise' | 'trends' | 'settings') => void;
}
