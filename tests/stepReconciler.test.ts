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

test('stepReconciler blocks false-reboot boot-counter dumps, cross-day historical dumps, and superhuman spikes', () => {
  const day1Noon = new Date(2026, 11, 7, 14, 0, 0).getTime();
  const day1Evening = new Date(2026, 11, 7, 14, 30, 0).getTime();
  const day2Morning = new Date(2026, 11, 8, 10, 25, 0).getTime();

  // 1. Out-of-order / 1-step rollback without OS reboot MUST NOT dump 15,850 cumulative boot steps into today
  let ledger: HardwareStepLedgerState = advanceHardwareStepLedger(null, {
    rawCounter: 14651,
    bootElapsedMs: 300_000_000,
    dateKey: '2026-12-07',
    wallTimeMs: day1Noon,
    bootCount: 12,
  });
  ledger = advanceHardwareStepLedger(ledger, {
    rawCounter: 15851, // +1200 legitimate steps over 30 min
    bootElapsedMs: 301_800_000,
    dateKey: '2026-12-07',
    wallTimeMs: day1Evening,
    bootCount: 12,
  });
  assert.equal(ledger.dailyTotals['2026-12-07'], 1200);

  // Concurrent listener delivers a 1-step stale counter (15850 < 15851), same bootCount & non-decreasing uptime
  ledger = advanceHardwareStepLedger(ledger, {
    rawCounter: 15850,
    bootElapsedMs: 301_801_000,
    dateKey: '2026-12-07',
    wallTimeMs: day1Evening + 1_000,
    bootCount: 12,
  });
  assert.equal(ledger.dailyTotals['2026-12-07'], 1200);
  assert.equal(ledger.lastRawCounter, 15851); // monotonic high-water mark preserved

  // 2. Same-day superhuman spike (+12,000 steps in 10 seconds) is capped by physiological ceiling (<= 162)
  ledger = advanceHardwareStepLedger(ledger, {
    rawCounter: 27851,
    bootElapsedMs: 301_811_000,
    dateKey: '2026-12-07',
    wallTimeMs: day1Evening + 11_000,
    bootCount: 12,
  });
  assert.ok(ledger.dailyTotals['2026-12-07'] <= 1200 + 165);

  // 3. Cross-day service kill (yesterday 14:30 -> today 10:25 with +15,651 steps) MUST NOT pollute today
  ledger = advanceHardwareStepLedger(ledger, {
    rawCounter: 43502,
    bootElapsedMs: 373_500_000,
    dateKey: '2026-12-08',
    wallTimeMs: day2Morning,
    bootCount: 12,
  });
  assert.equal(ledger.dailyTotals['2026-12-08'], 0); // today stays clean instead of jumping to 16,851
  assert.equal(ledger.lastRawCounter, 43502);

  // Walking 1,100 legitimate steps over 15 minutes after anchor counts accurately
  ledger = advanceHardwareStepLedger(ledger, {
    rawCounter: 44602,
    bootElapsedMs: 374_400_000,
    dateKey: '2026-12-08',
    wallTimeMs: day2Morning + 900_000,
    bootCount: 12,
  });
  assert.equal(ledger.dailyTotals['2026-12-08'], 1100);

  // 4. Real OS reboot on an earlier day (booted 30 hours ago) does not dump multi-day boot steps into today
  const day4Morning = new Date(2026, 11, 10, 9, 0, 0).getTime();
  ledger = advanceHardwareStepLedger(ledger, {
    rawCounter: 14200,
    bootElapsedMs: 30 * 3600_000,
    dateKey: '2026-12-10',
    wallTimeMs: day4Morning,
    bootCount: 13,
  });
  assert.equal(ledger.dailyTotals['2026-12-10'], 0);
});
