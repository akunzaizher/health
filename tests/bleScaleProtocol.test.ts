import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AFU_B1_WIRE_IMPEDANCE,
  AFU_B1_WIRE_LIVE_WEIGHT,
  AFU_B1_WIRE_STORED,
  AfuB1SessionController,
  BLE_SCALE_UUIDS,
  BleWeighSessionTracker,
  buildAfuB1TimeSync,
  buildMiScaleTimeSyncFrame,
  buildWellandHandshakeFrames,
  calculateBiaBodyComposition,
  detectSmartScaleBrand,
  groupSmartScaleDevices,
  isAfuBooheeB1Device,
  isAfuWellandDeviceName,
  isLikelySmartScaleDevice,
  isValidAfuB1Frame,
  parseAfuB1Frame,
  parseBleScaleAdvertisement,
  parseBleScalePacket,
  parseMiScalePayload,
} from '../src/services/bleScaleProtocol';
import {
  appendScaleMeasurement,
  deleteScaleMeasurement,
  isAnomalousWeightDelta,
  normalizeBleScaleSettings,
  normalizePendingScaleReadings,
  normalizeScaleLogs,
  removePendingScaleReading,
  upsertPendingScaleReading,
} from '../src/utils/scaleLogs';

function makeAfuB1Frame(wireType: number, fill: (buf: number[]) => void): number[] {
  const f = new Array<number>(20).fill(0);
  f[0] = 0xaf;
  f[1] = 0x45;
  f[18] = wireType;
  fill(f);
  let sum = 0;
  for (let i = 2; i <= 18; i++) sum += f[i] & 0xff;
  f[19] = sum & 0x1f;
  return f;
}

function writeLe32(buf: number[], off: number, val: number): void {
  const u = val >>> 0;
  buf[off] = u & 0xff;
  buf[off + 1] = (u >>> 8) & 0xff;
  buf[off + 2] = (u >>> 16) & 0xff;
  buf[off + 3] = (u >>> 24) & 0xff;
}

function writeLe16(buf: number[], off: number, val: number): void {
  buf[off] = val & 0xff;
  buf[off + 1] = (val >>> 8) & 0xff;
}

test('device detection identifies AFU-BH-TZ-B1, filters unrelated devices, and groups by brand', () => {
  // 无关设备（来自用户图 1 / 图 2）必须全部被过滤
  const unrelated = [
    { deviceId: '00:60:37:34:C5:2D', name: 'GACAB37L5007417', rssi: -79 },
    { deviceId: '45:3E:91:00:87:C0', name: 'NGOV0bZVlu9PUfVixcZ64GtMs', rssi: -66 },
    { deviceId: 'ED:B1:47:C9:A4:AA', name: 'BYD BLE3', rssi: -80 },
    { deviceId: 'D8:D2:61:3F:E1:1D', name: 'midea', rssi: -80, serviceUuids: ['0000fff0-0000-1000-8000-00805f9b34fb'] },
    { deviceId: 'F1:22:03:DD:A8:2D', name: 'AIMA-DDA82D', rssi: -88 },
    { deviceId: '40:2A:8F:D6:29:D1', name: 'TG', rssi: -88 },
    { deviceId: 'C1:3B:65:04:22:03', name: 'YD65042203', rssi: -77 },
    { deviceId: 'FE:53:6C:D3:C8:C3', name: 'HB9130719307', rssi: -82 },
  ];
  for (const dev of unrelated) {
    assert.equal(detectSmartScaleBrand(dev), null, `should filter ${dev.name}`);
    assert.equal(isLikelySmartScaleDevice(dev.name, dev.serviceUuids), false);
  }

  // 阿福与多品牌识别
  const afuB1 = {
    deviceId: '64:FB:01:63:A4:F7',
    name: 'AFU-BH-TZ-B1',
    rssi: -40,
    serviceUuids: [BLE_SCALE_UUIDS.afuBooheeService128],
  };
  const afuBrand = detectSmartScaleBrand(afuB1);
  assert.ok(afuBrand);
  assert.equal(afuBrand.badgeLabel, '阿福体脂秤');
  assert.equal(isAfuBooheeB1Device(afuB1.name, afuB1.serviceUuids), true);
  assert.equal(isAfuWellandDeviceName('AFU-WL-TZ-A1'), true);
  assert.equal(isAfuWellandDeviceName('Mi Band 8'), false);

  const mi = { deviceId: '11:22:33:44:55:66', name: 'MIBFS', rssi: -55 };
  const huawei = { deviceId: '22:33:44:55:66:77', name: 'HUAWEI Scale 3', rssi: -60 };
  const boohee = { deviceId: '33:44:55:66:77:88', name: 'Boohee-B2', rssi: -70 };
  const yunmai = { deviceId: '44:55:66:77:88:99', name: 'YUNMAI-ISM-M1806', rssi: -65 };
  const keep = { deviceId: '55:66:77:88:99:AA', name: 'Keep Scale S1', rssi: -68 };

  assert.equal(detectSmartScaleBrand(mi)?.badgeLabel, '小米体脂秤');
  assert.equal(detectSmartScaleBrand(huawei)?.badgeLabel, '华为体脂秤');
  assert.equal(detectSmartScaleBrand(boohee)?.badgeLabel, '薄荷体脂秤');
  assert.equal(detectSmartScaleBrand(yunmai)?.badgeLabel, '云麦体脂秤');
  assert.equal(detectSmartScaleBrand(keep)?.badgeLabel, 'Keep体脂秤');
  assert.equal(isLikelySmartScaleDevice('Unknown', [BLE_SCALE_UUIDS.weightScaleService128]), true);
  assert.equal(isLikelySmartScaleDevice('Unknown', ['0x181d']), false);
  assert.equal(isLikelySmartScaleDevice('Headphones', ['0000180f-0000-1000-8000-00805f9b34fb']), false);

  // 分组过滤与置顶排序：阿福置顶，无关设备剔除
  const groups = groupSmartScaleDevices([...unrelated, keep, mi, afuB1, yunmai, huawei]);
  assert.equal(groups[0].brand.brandKey, 'afu');
  assert.equal(groups[0].devices[0].deviceId, afuB1.deviceId);
  const totalCount = groups.reduce((s, g) => s + g.devices.length, 0);
  assert.equal(totalCount, 5);

  const frames = buildWellandHandshakeFrames(new Date(2026, 11, 21, 15, 30, 45));
  assert.equal(frames.length, 2);
  assert.equal(frames[0].length, 20);
  assert.equal(frames[1][2], 26);
});

test('AFU-BH-TZ-B1 0xAF 0x45 frame codec and session controller handle live, stored, and timeout', () => {
  const epoch = 1_798_011_000;
  const syncFrame = buildAfuB1TimeSync(epoch);
  assert.equal(isValidAfuB1Frame(syncFrame), true);
  assert.equal(isValidAfuB1Frame([...syncFrame.slice(0, 19), (syncFrame[19] + 1) & 0x1f]), false);

  // Live weight 70.30 kg = 70300 g (unlocked then locked)
  const liveUnlock = makeAfuB1Frame(AFU_B1_WIRE_LIVE_WEIGHT, (b) => {
    writeLe32(b, 2, 70100);
  });
  const liveLock = makeAfuB1Frame(AFU_B1_WIRE_LIVE_WEIGHT, (b) => {
    writeLe32(b, 2, (0x80000000 | 70300) >>> 0);
  });
  const impFrame = makeAfuB1Frame(AFU_B1_WIRE_IMPEDANCE, (b) => {
    b[2] = 0x01;
    writeLe16(b, 4, 515);
  });
  const storedFrame = makeAfuB1Frame(AFU_B1_WIRE_STORED, (b) => {
    b[2] = (3 << 2) | 1; // seq=3
    writeLe32(b, 3, epoch + 5);
    writeLe32(b, 7, (0x80000000 | 70300) >>> 0);
    writeLe16(b, 13, 518);
  });

  const parsedLive = parseAfuB1Frame(liveLock);
  assert.deepEqual(parsedLive, { type: 'live_weight', weightGrams: 70300, locked: true, mode: 0 });
  assert.equal(parseBleScalePacket(liveLock)?.protocol, 'afu_boohee_b1');
  assert.equal(parseBleScalePacket(liveLock)?.weightKg, 70.3);
  assert.equal(parseBleScalePacket(impFrame)?.impedanceOhm, 515);
  assert.equal(parseBleScalePacket(storedFrame)?.impedanceOhm, 518);

  const ctrl = new AfuB1SessionController(
    { gender: 'male', age: 29, targetKg: 68 },
    { idleWaitMs: 2000, commitTimeoutMs: 10000 }
  );
  const readyTx = ctrl.onReady(1000, epoch);
  assert.equal(readyTx.length, 4); // timeSync, syncFirst, syncSecond, historyDump

  const s1 = ctrl.onPacket(liveUnlock, 1500, epoch + 1);
  assert.equal(s1?.liveWeightKg, 70.1);
  assert.equal(s1?.txFrames.length, 1); // INITIAL profile

  const s2 = ctrl.onPacket(liveLock, 2000, epoch + 2);
  assert.equal(s2?.liveWeightKg, 70.3);
  assert.equal(s2?.txFrames.length, 1); // ACK 0x51

  // 静默满 2000ms 进入 COMMIT
  const pollCommit = ctrl.onPoll(4100, epoch + 4);
  assert.ok(pollCommit && pollCommit.txFrames.length === 6);

  const sImp = ctrl.onPacket(impFrame, 4500, epoch + 4);
  assert.ok(sImp && sImp.txFrames.length === 5); // ack + FINAL + 3 sync

  const sStored = ctrl.onPacket(storedFrame, 5000, epoch + 5);
  assert.deepEqual(sStored?.finalized, {
    weightKg: 70.3,
    impedanceOhm: 518,
    protocol: 'afu_boohee_b1',
    recordedAtEpochSec: epoch + 5,
  });

  // 验证 COMMIT 超时兜底（穿袜子上秤无 0x54）
  const liveLock2 = makeAfuB1Frame(AFU_B1_WIRE_LIVE_WEIGHT, (b) => {
    writeLe32(b, 2, (0x80000000 | 68500) >>> 0);
  });
  ctrl.onPacket(liveLock2, 30_000, epoch + 30);
  ctrl.onPoll(32_100, epoch + 32);
  const fallback = ctrl.onPoll(42_200, epoch + 42);
  assert.equal(fallback?.finalized?.weightKg, 68.5);
  assert.equal(fallback?.finalized?.protocol, 'afu_boohee_b1');
});

test('Xiaomi Mi Scale v1/v2 payloads, advertisement parsing, and time sync work accurately', () => {
  // v2 (13 bytes): 65.00kg = 13000 (0x32C8 LE), flags=0x22 (stabilized + has impedance), imp=512 (0x0200 LE)
  const v2 = [0x02, 0x22, 0xea, 0x07, 0x0c, 0x17, 0x08, 0x1e, 0x00, 0x00, 0x02, 0xc8, 0x32];
  const parsedV2 = parseMiScalePayload(v2, true);
  assert.ok(parsedV2);
  assert.equal(parsedV2.protocol, 'xiaomi_mi');
  assert.equal(parsedV2.weightKg, 65);
  assert.equal(parsedV2.impedanceOhm, 512);
  assert.equal(parsedV2.stabilized, true);

  const adv = parseBleScaleAdvertisement({
    deviceId: 'AA:BB:CC:11:22:33',
    name: 'MIBFS',
    serviceData: { [BLE_SCALE_UUIDS.bodyCompositionService128]: v2 },
  });
  assert.equal(adv?.weightKg, 65);
  assert.equal(adv?.impedanceOhm, 512);

  // v1 (10 bytes): 60.00kg = 12000 (0x2EE0 LE), flags=0x20 (stabilized)
  const v1 = [0x20, 0xe0, 0x2e, 0xea, 0x07, 0x0c, 0x17, 0x08, 0x1e, 0x00];
  const parsedV1 = parseBleScalePacket(v1, BLE_SCALE_UUIDS.weightMeasurement128);
  assert.equal(parsedV1?.protocol, 'xiaomi_mi');
  assert.equal(parsedV1?.weightKg, 60);

  const timeFrame = buildMiScaleTimeSyncFrame(new Date(2026, 11, 23, 15, 30, 0));
  assert.equal(timeFrame.length, 10);
  assert.equal(timeFrame[0] | (timeFrame[1] << 8), 2026);
});

test('parseBleScalePacket decodes Welland/AFU 0xAC 20-byte D5 weight and D6 impedance frames', () => {
  const weightFrame = new Array<number>(20).fill(0);
  weightFrame[0] = 0xac;
  weightFrame[2] = 0x80;
  weightFrame[3] = 0x01;
  weightFrame[4] = 0x0b;
  weightFrame[5] = 0x62;
  weightFrame[18] = 0xd5;

  const parsedW = parseBleScalePacket(weightFrame, BLE_SCALE_UUIDS.wellandNotify128);
  assert.ok(parsedW);
  assert.equal(parsedW.protocol, 'afu_welland');
  assert.equal(parsedW.weightKg, 68.45);
  assert.equal(parsedW.stabilized, true);

  const impFrame = new Array<number>(20).fill(0);
  impFrame[0] = 0xac;
  impFrame[3] = 0x02;
  impFrame[4] = 0x00;
  impFrame[18] = 0xd6;

  const parsedImp = parseBleScalePacket(impFrame, BLE_SCALE_UUIDS.wellandNotify128);
  assert.ok(parsedImp);
  assert.equal(parsedImp.impedanceOhm, 512);
});

test('parseBleScalePacket decodes classic 0xAC, Chipsea 0xCA, and SIG GATT 0x2A9D/0x2A9C packets', () => {
  const classic = [0xac, 0x02, 0xca, 0x1b, 0xd5, 0x00, 0x01, 0xe0, 0x00, 0x00];
  const pClassic = parseBleScalePacket(classic);
  assert.equal(pClassic?.weightKg, 71.25);
  assert.equal(pClassic?.impedanceOhm, 480);

  const chipsea = [0xca, 0x10, 0x01, 0x01, 0x18, 0x6a, 0x01, 0x00, 0x01, 0xf4];
  const pChip = parseBleScalePacket(chipsea);
  assert.equal(pChip?.weightKg, 62.5);
  assert.equal(pChip?.impedanceOhm, 500);

  const gattW = parseBleScalePacket([0x00, 0xc8, 0x32], BLE_SCALE_UUIDS.weightMeasurement128);
  assert.equal(gattW?.protocol, 'gatt_standard');
  assert.equal(gattW?.weightKg, 65);

  const gattBc = parseBleScalePacket(
    [0x00, 0x02, 0xd6, 0x00, 0x50, 0x14],
    BLE_SCALE_UUIDS.bodyCompositionMeasurement128
  );
  assert.equal(gattBc?.bodyFatPct, 21.4);
  assert.equal(gattBc?.impedanceOhm, 520);
});

test('BleWeighSessionTracker waits for impedance, handles timeout, and dedupes within 15s', () => {
  const tracker = new BleWeighSessionTracker({ impedanceWaitMs: 2000, dedupeWindowMs: 15000 });
  const t0 = 100_000;

  const r1 = tracker.processPacket(
    { protocol: 'afu_welland', weightKg: 68.1, stabilized: false, rawHex: '' },
    t0
  );
  assert.equal(r1.liveWeightKg, 68.1);
  assert.equal(r1.finalized, undefined);

  tracker.processPacket(
    { protocol: 'afu_welland', weightKg: 68.4, stabilized: true, rawHex: '' },
    t0 + 500
  );
  const r3 = tracker.processPacket(
    { protocol: 'afu_welland', impedanceOhm: 505, stabilized: true, rawHex: '' },
    t0 + 1100
  );
  assert.deepEqual(r3.finalized, {
    weightKg: 68.4,
    impedanceOhm: 505,
    protocol: 'afu_welland',
  });

  const rDup = tracker.processPacket(
    { protocol: 'afu_welland', weightKg: 68.45, stabilized: true, rawHex: '' },
    t0 + 5000
  );
  assert.equal(rDup.finalized, undefined);

  tracker.processPacket(
    { protocol: 'afu_welland', weightKg: 68.6, stabilized: true, rawHex: '' },
    t0 + 17000
  );
  const flushed = tracker.flushTimeout(t0 + 19500);
  assert.equal(flushed?.finalized?.weightKg, 68.6);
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
  assert.ok(male.bodyFatPct !== undefined && male.bodyFatPct >= 4 && male.bodyFatPct <= 60);
});

test('scaleLogs, pending readings, defaultAssignee, and relatives management behave accurately', () => {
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
  m = deleteScaleMeasurement(m, 's2');
  assert.equal(m.weightKg, 68.5);
  m = deleteScaleMeasurement(m, 's1');
  assert.equal(m.weightKg, undefined);
  assert.equal(isAnomalousWeightDelta(74.2, 68.5, 5), true);

  assert.deepEqual(normalizeBleScaleSettings(undefined), {
    protocolId: 'auto',
  });
  assert.equal(normalizeScaleLogs([{ weightKg: -3 }, e1])?.length, 1);

  // 忽略历史 defaultAssignee / relatives 字段，仅保留设备与协议配置
  const normalizedLegacy = normalizeBleScaleSettings({
    pairedDeviceId: '64:FB:01:63:A4:F7',
    pairedDeviceName: 'AFU-BH-TZ-B1',
    pairedDeviceBrand: '阿福体脂秤',
    protocolId: 'afu_boohee_b1',
    defaultAssignee: 'relative:mom',
    relatives: [{ id: 'mom', name: '妈妈', gender: 'female', heightCm: 160, age: 54 }],
  });
  assert.deepEqual(normalizedLegacy, {
    pairedDeviceId: '64:FB:01:63:A4:F7',
    pairedDeviceName: 'AFU-BH-TZ-B1',
    pairedDeviceBrand: '阿福体脂秤',
    protocolId: 'afu_boohee_b1',
  });

  // 待分配列表去重、补全阻抗与删除
  let pending = upsertPendingScaleReading([], {
    id: 'p1',
    date: '2026-12-23',
    time: '15:30',
    recordedAtMs: 50_000,
    weightKg: 70.3,
  });
  pending = upsertPendingScaleReading(pending, {
    id: 'p2',
    date: '2026-12-23',
    time: '15:30',
    recordedAtMs: 55_000,
    weightKg: 70.3,
    impedanceOhm: 510,
  });
  assert.equal(pending.length, 1);
  assert.equal(pending[0].impedanceOhm, 510);
  assert.equal(normalizePendingScaleReadings([{ weightKg: 0 }, pending[0]]).length, 1);
  pending = removePendingScaleReading(pending, 'p1');
  assert.equal(pending.length, 0);
});
