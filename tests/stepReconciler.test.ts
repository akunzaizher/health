import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceHardwareStepLedger,
  mergeNativeDailyStepsIntoMetrics,
  type HardwareStepLedgerState,
} from '../src/services/stepReconciler';
import type { DailyBodyMetric } from '../src/types/health';

test('stepReconciler handles closed-app hardware accumulation, device reboot, midnight rollover, and metric merge', () => {
  // 1. First reading establishes hardware baseline without injecting pre-install boot steps
  let ledger: HardwareStepLedgerState = advanceHardwareStepLedger(null, {
    rawCounter: 10000,
    bootElapsedMs: 3_600_000,
    dateKey: '2026-12-06',
  });
  assert.equal(ledger.dailyTotals['2026-12-06'], 0);

  // 2. App was closed while user walked 850 steps on the same day
  ledger = advanceHardwareStepLedger(ledger, {
    rawCounter: 10850,
    bootElapsedMs: 4_200_000,
    dateKey: '2026-12-06',
  });
  assert.equal(ledger.dailyTotals['2026-12-06'], 850);

  // 3. Phone rebooted (rawCounter reset to 240, bootElapsedMs reset) on the same day
  ledger = advanceHardwareStepLedger(ledger, {
    rawCounter: 240,
    bootElapsedMs: 120_000,
    dateKey: '2026-12-06',
  });
  assert.equal(ledger.dailyTotals['2026-12-06'], 1090);

  // 4. Midnight rollover while app closed: walked 510 steps after midnight
  ledger = advanceHardwareStepLedger(ledger, {
    rawCounter: 750,
    bootElapsedMs: 28_800_000,
    dateKey: '2026-12-07',
  });
  assert.equal(ledger.dailyTotals['2026-12-06'], 1090);
  assert.equal(ledger.dailyTotals['2026-12-07'], 510);

  // 5. Merge into AppState.bodyMetrics without decreasing existing higher count or clobbering water
  const existingMetrics: Record<string, DailyBodyMetric> = {
    '2026-12-06': { date: '2026-12-06', waterMl: 1800, steps: 1200, sensorSteps: 1200 },
    '2026-12-07': { date: '2026-12-07', waterMl: 400, steps: 200, sensorSteps: 200 },
  };
  const merged = mergeNativeDailyStepsIntoMetrics(existingMetrics, ledger.dailyTotals, '16:50');
  assert.equal(merged['2026-12-06'].steps, 1200); // preserved higher existing count
  assert.equal(merged['2026-12-06'].waterMl, 1800);
  assert.equal(merged['2026-12-07'].steps, 510); // caught up closed-app steps
  assert.equal(merged['2026-12-07'].sensorSteps, 510);
  assert.equal(merged['2026-12-07'].waterMl, 400);
  assert.equal(merged['2026-12-07'].stepsSource, 'sensor');
});
