import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BLE_SCALE_UUIDS,
  BleWeighSessionTracker,
  buildWellandHandshakeFrames,
  calculateBiaBodyComposition,
  isAfuWellandDeviceName,
  isLikelySmartScaleDevice,
  parseBleScalePacket,
} from '../src/services/bleScaleProtocol';
import {
  appendScaleMeasurement,
  deleteScaleMeasurement,
  isAnomalousWeightDelta,
  normalizeBleScaleSettings,
  normalizeScaleLogs,
} from '../src/utils/scaleLogs';

test('device detection identifies AFU-WL-TZ-A1 and target BLE service UUIDs', () => {
  assert.equal(isAfuWellandDeviceName('AFU-WL-TZ-A1'), true);
  assert.equal(isAfuWellandDeviceName('Mi Band 8'), false);
  assert.equal(isLikelySmartScaleDevice('AFU-WL-TZ-A1'), true);
  assert.equal(isLikelySmartScaleDevice('Unknown', [BLE_SCALE_UUIDS.wellandService128]), true);
  assert.equal(isLikelySmartScaleDevice('Unknown', ['0x181d']), false);
  assert.equal(isLikelySmartScaleDevice('Unknown', [BLE_SCALE_UUIDS.weightScaleService128]), true);
  assert.equal(isLikelySmartScaleDevice('Headphones', ['0000180f-0000-1000-8000-00805f9b34fb']), false);

  const frames = buildWellandHandshakeFrames(new Date(2026, 11, 21, 15, 30, 45));
  assert.equal(frames.length, 2);
  assert.equal(frames[0].length, 20);
  assert.equal(frames[0][0], 0xac);
  assert.equal(frames[1][0], 0xac);
  assert.equal(frames[1][2], 26);
});

test('parseBleScalePacket decodes Welland/AFU 0xAC 20-byte D5 weight and D6 impedance frames', () => {
  // 68.45 kg = 68450 g = 0x010B62
  const weightFrame = new Array<number>(20).fill(0);
  weightFrame[0] = 0xac;
  weightFrame[2] = 0x80; // stabilized bit
  weightFrame[3] = 0x01;
  weightFrame[4] = 0x0b;
  weightFrame[5] = 0x62;
  weightFrame[18] = 0xd5;

  const parsedW = parseBleScalePacket(weightFrame, BLE_SCALE_UUIDS.wellandNotify128);
  assert.ok(parsedW);
  assert.equal(parsedW.protocol, 'afu_welland');
  assert.equal(parsedW.weightKg, 68.45);
  assert.equal(parsedW.stabilized, true);

  // impedance 512 ohm (0x0200)
  const impFrame = new Array<number>(20).fill(0);
  impFrame[0] = 0xac;
  impFrame[3] = 0x02;
  impFrame[4] = 0x00;
  impFrame[18] = 0xd6;

  const parsedImp = parseBleScalePacket(impFrame, BLE_SCALE_UUIDS.wellandNotify128);
  assert.ok(parsedImp);
  assert.equal(parsedImp.protocol, 'afu_welland');
  assert.equal(parsedImp.impedanceOhm, 512);
});

test('parseBleScalePacket decodes classic 0xAC, Chipsea 0xCA, and SIG GATT 0x2A9D/0x2A9C packets', () => {
  // Classic 0xAC 0x02: 71.25 kg = 7125 = 0x1BD5, stabilized 0xCA, impedance 480 = 0x01E0
  const classic = [0xac, 0x02, 0xca, 0x1b, 0xd5, 0x00, 0x01, 0xe0, 0x00, 0x00];
  const pClassic = parseBleScalePacket(classic);
  assert.ok(pClassic);
  assert.equal(pClassic.protocol, 'afu_welland');
  assert.equal(pClassic.weightKg, 71.25);
  assert.equal(pClassic.stabilized, true);
  assert.equal(pClassic.impedanceOhm, 480);

  // Chipsea 0xCA: 62.50 kg = 6250 = 0x186A
  const chipsea = [0xca, 0x10, 0x01, 0x01, 0x18, 0x6a, 0x01, 0x00, 0x01, 0xf4];
  const pChip = parseBleScalePacket(chipsea);
  assert.ok(pChip);
  assert.equal(pChip.protocol, 'chipsea_ca');
  assert.equal(pChip.weightKg, 62.5);
  assert.equal(pChip.stabilized, true);
  assert.equal(pChip.impedanceOhm, 500);

  // Standard 0x2A9D metric: 65.00 kg / 0.005 = 13000 = 0x32C8 (LE: C8 32)
  const gattW = parseBleScalePacket([0x00, 0xc8, 0x32], BLE_SCALE_UUIDS.weightMeasurement128);
  assert.ok(gattW);
  assert.equal(gattW.protocol, 'gatt_standard');
  assert.equal(gattW.weightKg, 65);
  assert.equal(gattW.stabilized, true);

  // Standard 0x2A9C: flags bit 9 (0x0200) -> bodyFat 21.4% (214 = 0x00D6 LE), impedance 520.0 ohm (5200 = 0x1450 LE)
  const gattBc = parseBleScalePacket(
    [0x00, 0x02, 0xd6, 0x00, 0x50, 0x14],
    BLE_SCALE_UUIDS.bodyCompositionMeasurement128
  );
  assert.ok(gattBc);
  assert.equal(gattBc.protocol, 'gatt_standard');
  assert.equal(gattBc.bodyFatPct, 21.4);
  assert.equal(gattBc.impedanceOhm, 520);
});

test('BleWeighSessionTracker waits for impedance, handles timeout, and dedupes within 15s', () => {
  const tracker = new BleWeighSessionTracker({ impedanceWaitMs: 2000, dedupeWindowMs: 15000 });
  const t0 = 100_000;

  // Live unstable reading
  const r1 = tracker.processPacket(
    { protocol: 'afu_welland', weightKg: 68.1, stabilized: false, rawHex: '' },
    t0
  );
  assert.equal(r1.liveWeightKg, 68.1);
  assert.equal(r1.finalized, undefined);

  // Stabilized weight locks without finalizing yet (waits for impedance)
  const r2 = tracker.processPacket(
    { protocol: 'afu_welland', weightKg: 68.4, stabilized: true, rawHex: '' },
    t0 + 500
  );
  assert.equal(r2.stabilizedWeightKg, 68.4);
  assert.equal(r2.finalized, undefined);

  // Impedance arrives inside wait window -> immediate finalize
  const r3 = tracker.processPacket(
    { protocol: 'afu_welland', impedanceOhm: 505, stabilized: true, rawHex: '' },
    t0 + 1100
  );
  assert.deepEqual(r3.finalized, {
    weightKg: 68.4,
    impedanceOhm: 505,
    protocol: 'afu_welland',
  });

  // Duplicate same weight within 15s is suppressed
  const rDup = tracker.processPacket(
    { protocol: 'afu_welland', weightKg: 68.45, stabilized: true, rawHex: '' },
    t0 + 5000
  );
  assert.equal(rDup.finalized, undefined);
  assert.equal(tracker.flushTimeout(t0 + 8000), null);

  // Different reading after 16s without impedance finalizes via timeout
  const r4 = tracker.processPacket(
    { protocol: 'afu_welland', weightKg: 68.6, stabilized: true, rawHex: '' },
    t0 + 17000
  );
  assert.equal(r4.finalized, undefined);
  const flushed = tracker.flushTimeout(t0 + 19500);
  assert.ok(flushed?.finalized);
  assert.equal(flushed.finalized.weightKg, 68.6);
  assert.equal(flushed.finalized.impedanceOhm, undefined);
});

test('calculateBiaBodyComposition omits body fat without impedance and computes metrics with impedance', () => {
  const noImp = calculateBiaBodyComposition({
    weightKg: 70,
    heightCm: 175,
    age: 28,
    gender: 'male',
  });
  assert.equal(noImp.bmi, 22.9);
  assert.equal(noImp.bodyFatPct, undefined);

  const male = calculateBiaBodyComposition({
    weightKg: 70,
    heightCm: 175,
    age: 28,
    gender: 'male',
    impedanceOhm: 500,
  });
  assert.equal(male.bmi, 22.9);
  assert.ok(male.bodyFatPct !== undefined && male.bodyFatPct >= 4 && male.bodyFatPct <= 60);
  assert.ok(male.waterPct !== undefined && male.waterPct >= 35 && male.waterPct <= 75);
  assert.ok(male.musclePct !== undefined && male.musclePct >= 20 && male.musclePct <= 65);
  assert.ok(male.visceralFat !== undefined && male.visceralFat >= 1 && male.visceralFat <= 30);

  const female = calculateBiaBodyComposition({
    weightKg: 54,
    heightCm: 162,
    age: 26,
    gender: 'female',
    impedanceOhm: 580,
  });
  assert.ok(female.bodyFatPct !== undefined && female.bodyFatPct >= 4 && female.bodyFatPct <= 60);
});

test('scaleLogs append, delete fallback, empty clear, and anomaly guard behave accurately', () => {
  const base = { date: '2026-12-21', waterMl: 500 };
  const e1 = {
    id: 's1',
    time: '07:30',
    recordedAtMs: 1000,
    weightKg: 68.5,
    bodyFatPct: 19.2,
    source: 'ble_scale' as const,
  };
  const e2 = {
    id: 's2',
    time: '21:10',
    recordedAtMs: 2000,
    weightKg: 69.1,
    bodyFatPct: 19.5,
    source: 'ble_scale' as const,
  };

  let m = appendScaleMeasurement(base, e1);
  m = appendScaleMeasurement(m, e2);
  assert.equal(m.weightKg, 69.1);
  assert.equal(m.bodyFatPct, 19.5);
  assert.equal(m.scaleLogs?.length, 2);

  // Delete latest -> falls back to e1
  m = deleteScaleMeasurement(m, 's2');
  assert.equal(m.weightKg, 68.5);
  assert.equal(m.bodyFatPct, 19.2);
  assert.equal(m.scaleLogs?.length, 1);

  // Delete remaining -> clears weight and fat
  m = deleteScaleMeasurement(m, 's1');
  assert.equal(m.weightKg, undefined);
  assert.equal(m.bodyFatPct, undefined);
  assert.equal(m.scaleLogs, undefined);

  // Anomaly guard (±5 kg)
  assert.equal(isAnomalousWeightDelta(74.2, 68.5, 5), true);
  assert.equal(isAnomalousWeightDelta(70.0, 68.5, 5), false);
  assert.equal(isAnomalousWeightDelta(52.0, undefined, 5), false);

  // Normalizers
  assert.deepEqual(normalizeBleScaleSettings(undefined), {
    protocolId: 'auto',
    autoListen: true,
    recordMode: 'confirm',
    anomalyGuardKg: 5,
  });
  assert.equal(normalizeScaleLogs([{ weightKg: -3 }, e1])?.length, 1);
});
