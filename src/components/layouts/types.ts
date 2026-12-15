import type {
  DailyBodyMetric,
  DailyTargets,
  ExerciseLogEntry,
  FoodLogEntry,
  MealType,
  PendingSleepSession,
} from '../../types/health';
import type { MonthlyLateNightAdvice } from '../../utils/nutrition';

export interface LayoutHomeProps {
  todayStr: string;
  selectedDate: string;
  onChangeDate: (d: string) => void;
  onOpenDateJump: () => void;
  countryName: string;
  targets: DailyTargets;
  lateNightAdvice: MonthlyLateNightAdvice;
  customCupMl: number;
  recommendedSteps: number;
  dayFoods: FoodLogEntry[];
  dayExercises: ExerciseLogEntry[];
  dayMetric: DailyBodyMetric;
  pendingSleep?: PendingSleepSession | null;
  onChangeWaterDelta: (delta: number) => void;
  onOpenWaterModal: () => void;
  onOpenSleepModal: () => void;
  onOpenStepsModal: () => void;
  onOpenToiletModal: () => void;
  onEditFood: (entry: FoodLogEntry) => void;
  onDeleteFood: (id: string) => void;
  onDeleteExercise: (id: string) => void;
  onOpenDietModal: (tab?: 'scan' | 'search', mealType?: MealType) => void;
  onOpenExerciseModal: () => void;
  onNavigateView: (v: 'home' | 'diet' | 'exercise' | 'trends' | 'settings') => void;
}
