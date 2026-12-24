import test from 'node:test';
import assert from 'node:assert/strict';
import type { DailyBodyMetric, DailyTargets, ExerciseLogEntry, FoodLogEntry } from '../src/types/health';
import {
  BODY_METRIC_TABS,
  buildTrendsAnalytics,
  stepBodyMetricTab,
} from '../src/utils/trendsAnalytics';

const BASE_TARGETS: DailyTargets = {
  calories: 2000,
  protein: 100,
  carbs: 240,
  fat: 65,
  waterMl: 2000,
  sodiumMg: 2000,
  sleepMinH: 7,
  sleepMaxH: 9,
};

test('buildTrendsAnalytics aggregates 7/14/28d metrics across body, energy, sleep, and habits', () => {
  const today = '2026-12-21';
  const foodLogs: FoodLogEntry[] = [
    {
      id: 'f1',
      date: '2026-12-21',
      time: '12:00',
      mealType: 'lunch',
      name: '鸡肉饭',
      grams: 350,
      per100g: { kcal: 180, protein: 12, carbs: 22, fat: 5 },
      calories: 1800,
      protein: 90,
      carbs: 210,
      fat: 55,
      source: 'manual',
    },
    {
      id: 'f2',
      date: '2026-12-20',
      time: '12:30',
      mealType: 'lunch',
      name: '牛肉面',
      grams: 400,
      per100g: { kcal: 160, protein: 9, carbs: 21, fat: 4 },
      calories: 1600,
      protein: 80,
      carbs: 190,
      fat: 50,
      source: 'manual',
    },
  ];
  const exerciseLogs: ExerciseLogEntry[] = [
    {
      id: 'e1',
      date: '2026-12-21',
      time: '18:00',
      type: 'cardio',
      name: '慢跑',
      durationMin: 35,
      caloriesBurned: 350,
    },
  ];
  const bodyMetrics: Record<string, DailyBodyMetric> = {
    '2026-12-20': {
      date: '2026-12-20',
      weightKg: 68.5,
      bodyFatPct: 19.2,
      waistCm: 80.5,
      sleepBedTime: '23:30',
      sleepWakeTime: '07:00',
      sleepHours: 7.5,
      sleepQuality: '优',
      waterMl: 1800,
      steps: 6200,
    },
    '2026-12-21': {
      date: '2026-12-21',
      weightKg: 68.0,
      bodyFatPct: 18.8,
      waistCm: 80.0,
      sleepBedTime: '23:00',
      sleepWakeTime: '07:00',
      sleepHours: 8,
      sleepQuality: '良',
      waterMl: 2100,
      steps: 7500,
    },
  };

  const res = buildTrendsAnalytics(today, foodLogs, exerciseLogs, bodyMetrics, BASE_TARGETS);

  assert.equal(res.last7.length, 7);
  assert.equal(res.last14.length, 14);
  assert.equal(res.last28.length, 28);
  assert.equal(res.avgIntake7, 1700);
  assert.equal(res.avgBurned7, 50); // 350 / 7
  assert.equal(res.avgSleep7, 7.8);
  assert.equal(res.sleepGoodDays7, 2);
  assert.ok(res.sleepRegularityScore >= 80);
  assert.equal(res.activeDays28, 2);
  assert.equal(res.streakDays, 2);
  assert.equal(res.byDate['2026-12-21']?.weightKg, 68.0);
  assert.equal(res.byDate['2026-12-21']?.bodyFatPct, 18.8);
  assert.equal(res.byDate['2026-12-21']?.waistCm, 80.0);
});

test('stepBodyMetricTab cycles body metric tabs forward and backward with wrap-around', () => {
  assert.deepEqual(BODY_METRIC_TABS, ['weight', 'bmi', 'fat', 'waist']);
  assert.equal(stepBodyMetricTab('weight', 1), 'bmi');
  assert.equal(stepBodyMetricTab('bmi', 1), 'fat');
  assert.equal(stepBodyMetricTab('fat', 1), 'waist');
  assert.equal(stepBodyMetricTab('waist', 1), 'weight');
  assert.equal(stepBodyMetricTab('weight', -1), 'waist');
  assert.equal(stepBodyMetricTab('waist', -1), 'fat');
  assert.equal(stepBodyMetricTab('fat', -1), 'bmi');
  assert.equal(stepBodyMetricTab('bmi', -1), 'weight');
});
