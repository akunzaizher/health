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

test('stepReconciler preserves full-day closed-app steps after pre-midnight anchor, idle midnight rollover, and late-night anchor', () => {
  // 1. Pre-midnight checkpoint at 23:55 -> app closed all next day until 18:00 with +14,800 steps
  const day1PreMidnight = new Date(2026, 11, 9, 23, 55, 0).getTime();
  const day2Evening = new Date(2026, 11, 10, 18, 0, 0).getTime();
  let ledger: HardwareStepLedgerState = advanceHardwareStepLedger(null, {
    rawCounter: 20_000,
    bootElapsedMs: 100_000_000,
    dateKey: '2026-12-09',
    wallTimeMs: day1PreMidnight,
    bootCount: 5,
  });
  ledger = advanceHardwareStepLedger(ledger, {
    rawCounter: 34_800,
    bootElapsedMs: 165_100_000,
    dateKey: '2026-12-10',
    wallTimeMs: day2Evening,
    bootCount: 5,
  });
  assert.equal(ledger.dailyTotals['2026-12-10'], 14_800);

  // 2. Idle midnight snapshot at 00:00:15 (0 steps while sleeping) anchors new day so 18,000 closed-app steps count
  const day3Midnight = new Date(2026, 11, 11, 0, 0, 15).getTime();
  const day3Night = new Date(2026, 11, 11, 20, 30, 0).getTime();
  ledger = advanceHardwareStepLedger(ledger, {
    rawCounter: 34_800, // unchanged while sleeping
    bootElapsedMs: 186_715_000,
    dateKey: '2026-12-11',
    wallTimeMs: day3Midnight,
    bootCount: 5,
  });
  assert.equal(ledger.lastDateKey, '2026-12-11');
  ledger = advanceHardwareStepLedger(ledger, {
    rawCounter: 52_800,
    bootElapsedMs: 260_500_000,
    dateKey: '2026-12-11',
    wallTimeMs: day3Night,
    bootCount: 5,
  });
  assert.equal(ledger.dailyTotals['2026-12-11'], 18_000);

  // 3. Late-night anchor (22:30) -> next afternoon 15:00 with +7,500 steps credits today
  const day4LateNight = new Date(2026, 11, 12, 22, 30, 0).getTime();
  const day5Afternoon = new Date(2026, 11, 13, 15, 0, 0).getTime();
  let lateLedger: HardwareStepLedgerState = advanceHardwareStepLedger(null, {
    rawCounter: 10_000,
    bootElapsedMs: 50_000_000,
    dateKey: '2026-12-12',
    wallTimeMs: day4LateNight,
    bootCount: 7,
  });
  lateLedger = advanceHardwareStepLedger(lateLedger, {
    rawCounter: 17_500,
    bootElapsedMs: 109_400_000,
    dateKey: '2026-12-13',
    wallTimeMs: day5Afternoon,
    bootCount: 7,
  });
  assert.equal(lateLedger.dailyTotals['2026-12-13'], 7_500);

  // 4. Late-night anchor (22:30) -> 00:15 next morning with +5,000 steps does NOT pollute today
  const day6LateNight = new Date(2026, 11, 14, 22, 30, 0).getTime();
  const day7EarlyMorning = new Date(2026, 11, 15, 0, 15, 0).getTime();
  let guardLedger: HardwareStepLedgerState = advanceHardwareStepLedger(null, {
    rawCounter: 10_000,
    bootElapsedMs: 50_000_000,
    dateKey: '2026-12-14',
    wallTimeMs: day6LateNight,
    bootCount: 7,
  });
  guardLedger = advanceHardwareStepLedger(guardLedger, {
    rawCounter: 15_000,
    bootElapsedMs: 56_300_000,
    dateKey: '2026-12-15',
    wallTimeMs: day7EarlyMorning,
    bootCount: 7,
  });
  assert.equal(guardLedger.dailyTotals['2026-12-15'], 0);
  assert.equal(guardLedger.dailyTotals['2026-12-14'], 5_000);

  // 5. Extreme OEM ROM froze overnight alarms after evening exit (19:25 -> next morning 10:40, +2,000 steps):
  //    waking-window split attributes daytime share to today instead of zeroing out today
  const day8EveningExit = new Date(2026, 11, 16, 19, 25, 0).getTime();
  const day9MorningOpen = new Date(2026, 11, 17, 10, 40, 0).getTime();
  let eveningLedger: HardwareStepLedgerState = advanceHardwareStepLedger(null, {
    rawCounter: 10_000,
    bootElapsedMs: 50_000_000,
    dateKey: '2026-12-16',
    wallTimeMs: day8EveningExit,
    bootCount: 9,
  });
  eveningLedger = advanceHardwareStepLedger(eveningLedger, {
    rawCounter: 12_000,
    bootElapsedMs: 104_900_000,
    dateKey: '2026-12-17',
    wallTimeMs: day9MorningOpen,
    bootCount: 9,
  });
  assert.ok(
    eveningLedger.dailyTotals['2026-12-17'] >= 1000 &&
      eveningLedger.dailyTotals['2026-12-17'] <= 1300,
    `expected waking-window split ~1149, got ${eveningLedger.dailyTotals['2026-12-17']}`
  );
  assert.equal(
    eveningLedger.dailyTotals['2026-12-16'] + eveningLedger.dailyTotals['2026-12-17'],
    2_000
  );
});
