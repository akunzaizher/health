import type { BleScaleProtocolId, Gender } from '../types/health';

export const BLE_SCALE_UUIDS = {
  // 蚂蚁阿福沃莱款 / Icomon / Welland (AFU-WL-TZ-A1)
  wellandService16: 'ffb0',
  wellandService128: '0000ffb0-0000-1000-8000-00805f9b34fb',
  wellandWrite16: 'ffb1',
  wellandWrite128: '0000ffb1-0000-1000-8000-00805f9b34fb',
  wellandNotify16: 'ffb2',
  wellandNotify128: '0000ffb2-0000-1000-8000-00805f9b34fb',
  // Chipsea / OKOK / Afu B1
  chipseaService16: 'fff0',
  chipseaService128: '0000fff0-0000-1000-8000-00805f9b34fb',
  chipseaNotify16a: 'fff1',
  chipseaNotify128a: '0000fff1-0000-1000-8000-00805f9b34fb',
  chipseaNotify16b: 'fff4',
  chipseaNotify128b: '0000fff4-0000-1000-8000-00805f9b34fb',
  // Bluetooth SIG 标准体脂秤服务
  weightScaleService16: '181d',
  weightScaleService128: '0000181d-0000-1000-8000-00805f9b34fb',
  weightMeasurement16: '2a9d',
  weightMeasurement128: '00002a9d-0000-1000-8000-00805f9b34fb',
  bodyCompositionService16: '181b',
  bodyCompositionService128: '0000181b-0000-1000-8000-00805f9b34fb',
  bodyCompositionMeasurement16: '2a9c',
  bodyCompositionMeasurement128: '00002a9c-0000-1000-8000-00805f9b34fb',
} as const;

export const BLE_SCALE_TARGET_SERVICES: string[] = [
  BLE_SCALE_UUIDS.wellandService128,
  BLE_SCALE_UUIDS.chipseaService128,
  BLE_SCALE_UUIDS.weightScaleService128,
  BLE_SCALE_UUIDS.bodyCompositionService128,
];

export const BLE_SCALE_NOTIFY_CHARACTERISTICS: string[] = [
  BLE_SCALE_UUIDS.wellandNotify128,
  BLE_SCALE_UUIDS.chipseaNotify128a,
  BLE_SCALE_UUIDS.chipseaNotify128b,
  BLE_SCALE_UUIDS.weightMeasurement128,
  BLE_SCALE_UUIDS.bodyCompositionMeasurement128,
];

const SCALE_NAME_RE =
  /afu-wl-tz-a1|afu-bh-tz|afu|welland|wl-|icomon|scale|mi_scale|mibfs|yunmai|qn-scale|bf-|ok-|体脂秤|体重秤/i;

function normalizeUuid16(uuid?: string): string {
  if (!uuid) return '';
  const low = uuid.trim().toLowerCase();
  const m = /^0000([0-9a-f]{4})-0000-1000-8000-00805f9b34fb$/.exec(low);
  if (m) return m[1];
  return low;
}

export function isLikelySmartScaleDevice(name?: string, serviceUuids?: string[]): boolean {
  if (name && SCALE_NAME_RE.test(name.trim())) {
    return true;
  }
  if (serviceUuids && serviceUuids.length > 0) {
    for (const raw of serviceUuids) {
      const short = normalizeUuid16(raw);
      if (
        short === BLE_SCALE_UUIDS.wellandService16 ||
        short === BLE_SCALE_UUIDS.chipseaService16 ||
        short === BLE_SCALE_UUIDS.weightScaleService16 ||
        short === BLE_SCALE_UUIDS.bodyCompositionService16
      ) {
        return true;
      }
    }
  }
  return false;
}

export function isAfuWellandDeviceName(name?: string): boolean {
  if (!name) return false;
  return /afu-wl-tz-a1|afu-wl|welland|afu/i.test(name.trim());
}

/**
 * 构造 Welland / Icomon 0xFFB1 基础握手帧（单位 kg 与当前时间同步）。
 */
export function buildWellandHandshakeFrames(now = new Date()): number[][] {
  const year = Math.max(0, Math.min(99, now.getFullYear() - 2000));
  const month = now.getMonth() + 1;
  const day = now.getDate();
  const hour = now.getHours();
  const minute = now.getMinutes();
  const second = now.getSeconds();

  // 单位切换至 kg 帧（0xAC 20-byte 风格）
  const unitKgFrame = new Array<number>(20).fill(0);
  unitKgFrame[0] = 0xac;
  unitKgFrame[1] = 0x02;
  unitKgFrame[2] = 0x00; // 0x00 = kg
  unitKgFrame[18] = 0xfe;
  let uSum = 0;
  for (let i = 0; i < 19; i++) uSum = (uSum + unitKgFrame[i]) & 0xff;
  unitKgFrame[19] = uSum;

  // 时间同步帧
  const timeFrame = new Array<number>(20).fill(0);
  timeFrame[0] = 0xac;
  timeFrame[1] = 0x02;
  timeFrame[2] = year;
  timeFrame[3] = month;
  timeFrame[4] = day;
  timeFrame[5] = hour;
  timeFrame[6] = minute;
  timeFrame[7] = second;
  timeFrame[18] = 0xfd;
  let tSum = 0;
  for (let i = 0; i < 19; i++) tSum = (tSum + timeFrame[i]) & 0xff;
  timeFrame[19] = tSum;

  return [unitKgFrame, timeFrame];
}

export interface ParsedBleScalePacket {
  protocol: Exclude<BleScaleProtocolId, 'auto'>;
  weightKg?: number;
  impedanceOhm?: number;
  bodyFatPct?: number;
  stabilized: boolean;
  rawHex: string;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function toHex(bytes: number[]): string {
  return bytes.map((b) => (b & 0xff).toString(16).padStart(2, '0')).join(' ');
}

function u16be(b: number[], i: number): number {
  return (((b[i] ?? 0) & 0xff) << 8) | ((b[i + 1] ?? 0) & 0xff);
}

function u16le(b: number[], i: number): number {
  return ((b[i] ?? 0) & 0xff) | (((b[i + 1] ?? 0) & 0xff) << 8);
}

function u24be(b: number[], i: number): number {
  return (
    (((b[i] ?? 0) & 0xff) << 16) |
    (((b[i + 1] ?? 0) & 0xff) << 8) |
    ((b[i + 2] ?? 0) & 0xff)
  );
}

function normalizeImpedanceOhm(raw: number): number | undefined {
  if (!Number.isFinite(raw) || raw < 150) return undefined;
  if (raw <= 1500) return Math.round(raw);
  if (raw <= 15000) {
    const scaled = raw / 10;
    if (scaled >= 150 && scaled <= 1500) return Math.round(scaled);
  }
  return undefined;
}

/**
 * 解析体脂秤蓝牙通知报文（优先支持蚂蚁阿福沃莱 AFU-WL-TZ-A1 的 0xAC 协议，
 * 同时兼容 Chipsea 0xCA 与蓝牙标准 GATT 0x2A9D / 0x2A9C）。
 */
export function parseBleScalePacket(
  input: number[] | Uint8Array,
  characteristicUuid?: string
): ParsedBleScalePacket | null {
  const bytes = Array.from(input, (v) => v & 0xff);
  if (bytes.length < 3) return null;
  const rawHex = toHex(bytes);
  const char16 = normalizeUuid16(characteristicUuid);

  // 优先 3a：蓝牙 SIG 标准 Weight Measurement (0x2A9D)
  if (char16 === BLE_SCALE_UUIDS.weightMeasurement16) {
    const flags = bytes[0];
    const isImperial = (flags & 0x01) !== 0;
    const rawW = u16le(bytes, 1);
    const weightKg = round2(isImperial ? rawW * 0.01 * 0.45359237 : rawW * 0.005);
    if (weightKg < 5 || weightKg > 250) return null;
    return {
      protocol: 'gatt_standard',
      weightKg,
      stabilized: true,
      rawHex,
    };
  }

  // 优先 3b：蓝牙 SIG 标准 Body Composition Measurement (0x2A9C)
  if (char16 === BLE_SCALE_UUIDS.bodyCompositionMeasurement16 && bytes.length >= 4) {
    const flags = u16le(bytes, 0);
    const bodyFatRaw = u16le(bytes, 2);
    const bodyFatPct = round1(bodyFatRaw * 0.1);
    let offset = 4;
    // bit 0: imperial, bit 1: timestamp (7B), bit 2: user ID (1B), bit 3: BMR (2B), bit 4: muscle% (2B),
    // bit 5: muscle mass (2B), bit 6: fat free mass (2B), bit 7: soft lean mass (2B),
    // bit 8: body water mass (2B), bit 9: impedance (2B)
    if (flags & 0x02) offset += 7;
    if (flags & 0x04) offset += 1;
    if (flags & 0x08) offset += 2;
    if (flags & 0x10) offset += 2;
    if (flags & 0x20) offset += 2;
    if (flags & 0x40) offset += 2;
    if (flags & 0x80) offset += 2;
    if (flags & 0x100) offset += 2;
    let impedanceOhm: number | undefined;
    if ((flags & 0x200) && bytes.length >= offset + 2) {
      impedanceOhm = normalizeImpedanceOhm(u16le(bytes, offset) * 0.1);
    }
    return {
      protocol: 'gatt_standard',
      bodyFatPct: bodyFatPct >= 3 && bodyFatPct <= 70 ? bodyFatPct : undefined,
      impedanceOhm,
      stabilized: true,
      rawHex,
    };
  }

  // 优先 1：Welland / Icomon 0xAC 协议（AFU-WL-TZ-A1）
  if (bytes[0] === 0xac) {
    // 1A: 20 字节新框架（参考 openScale ActiveEraBF06Handler）
    if (bytes.length >= 19) {
      const subType = bytes[18];
      if (subType === 0xd5) {
        const flags = bytes[2];
        const stabilized = (flags & 0x80) !== 0 || (flags & 0x01) !== 0;
        const grams18 = u24be(bytes, 3) & 0x3ffff;
        const weightKg = round2(grams18 / 1000);
        if (weightKg >= 5 && weightKg <= 250) {
          return {
            protocol: 'afu_welland',
            weightKg,
            stabilized,
            rawHex,
          };
        }
        return null;
      }
      if (subType === 0xd6) {
        const impA = normalizeImpedanceOhm(u16be(bytes, 3));
        const impB = normalizeImpedanceOhm(u16be(bytes, 5));
        const imp = impA ?? impB;
        if (imp !== undefined) {
          return {
            protocol: 'afu_welland',
            impedanceOhm: imp,
            stabilized: true,
            rawHex,
          };
        }
        return null;
      }
    }

    // 1B: 经典 0xAC 0x02 / 0x03 / 0x27 帧
    if (bytes.length >= 10) {
      const candidates = [
        round2(u16be(bytes, 3) / 100),
        round2(u16be(bytes, 4) / 100),
        round2(u16be(bytes, 3) / 10),
      ];
      const weightKg = candidates.find((w) => w >= 10 && w <= 250);
      const stabilized =
        bytes[2] === 0xca ||
        bytes[2] === 0xce ||
        bytes[2] === 0x01 ||
        (bytes.length > 16 && bytes[16] === 0x01);
      const imp =
        normalizeImpedanceOhm(u16be(bytes, 6)) ??
        (bytes.length >= 12 ? normalizeImpedanceOhm(u16be(bytes, 10)) : undefined);
      if (weightKg !== undefined || imp !== undefined) {
        return {
          protocol: 'afu_welland',
          ...(weightKg !== undefined ? { weightKg } : {}),
          ...(imp !== undefined ? { impedanceOhm: imp } : {}),
          stabilized,
          rawHex,
        };
      }
    }
    return null;
  }

  // 优先 2：Chipsea / Afu B1 0xCA 协议
  if (bytes[0] === 0xca && bytes.length >= 8) {
    const rawW = u16be(bytes, 4);
    const w100 = round2(rawW / 100);
    const w10 = round2(rawW / 10);
    const weightKg =
      w100 >= 10 && w100 <= 250 ? w100 : w10 >= 10 && w10 <= 250 ? w10 : undefined;
    const stabilized = bytes[3] === 0x01 || (bytes[2] & 0x01) !== 0 || bytes[6] === 0x01;
    const imp = bytes.length >= 10 ? normalizeImpedanceOhm(u16be(bytes, 8)) : undefined;
    if (weightKg !== undefined || imp !== undefined) {
      return {
        protocol: 'chipsea_ca',
        ...(weightKg !== undefined ? { weightKg } : {}),
        ...(imp !== undefined ? { impedanceOhm: imp } : {}),
        stabilized,
        rawHex,
      };
    }
  }

  return null;
}

export interface BiaInput {
  weightKg: number;
  heightCm?: number;
  age?: number;
  gender: Gender;
  impedanceOhm?: number;
}

export interface BiaOutput {
  weightKg: number;
  bmi?: number;
  bodyFatPct?: number;
  musclePct?: number;
  waterPct?: number;
  visceralFat?: number;
}

/**
 * 离线生物电阻抗（BIA）体成分估算（参考 openScale / MiScaleLib 开源算法）：
 * - 缺少阻抗时仅返回体重与 BMI，绝不捏造体脂率。
 */
export function calculateBiaBodyComposition(input: BiaInput): BiaOutput {
  const weightKg = round2(input.weightKg);
  const hasHeight =
    typeof input.heightCm === 'number' && Number.isFinite(input.heightCm) && input.heightCm >= 90;
  const heightCm = hasHeight ? input.heightCm! : null;
  const bmi = heightCm !== null ? round1(weightKg / Math.pow(heightCm / 100, 2)) : undefined;

  const hasValidImpedance =
    typeof input.impedanceOhm === 'number' &&
    Number.isFinite(input.impedanceOhm) &&
    input.impedanceOhm >= 150 &&
    input.impedanceOhm <= 1500;
  const hasAge =
    typeof input.age === 'number' && Number.isFinite(input.age) && input.age >= 10 && input.age <= 100;

  if (!hasValidImpedance || heightCm === null || !hasAge) {
    return { weightKg, ...(bmi !== undefined ? { bmi } : {}) };
  }

  const sex = input.gender === 'male' ? 1 : 0;
  const age = input.age!;
  const impedance = input.impedanceOhm!;

  // MiScale / openScale 通用 LBM 阻抗回归方程
  let lbm =
    (heightCm * 9.058) / 100 * (heightCm / 100) +
    weightKg * 0.32 +
    12.226 -
    impedance * 0.0068 -
    age * 0.0542;

  if (sex === 0 && weightKg < 50) {
    lbm *= 1.02;
  } else if (sex === 1 && weightKg < 61) {
    lbm *= 0.98;
  }

  let coeff = 1.0;
  if (sex === 0 && age <= 49) coeff = 9.25;
  else if (sex === 0 && age > 49) coeff = 7.25;
  else coeff = 0.8;

  const rawFat = (1.0 - (lbm - coeff) / weightKg) * 100;
  const bodyFatPct = round1(Math.max(4, Math.min(60, rawFat)));

  const rawWater = (100 - bodyFatPct) * (sex === 1 ? 0.72 : 0.70);
  const waterPct = round1(Math.max(35, Math.min(75, rawWater)));

  const rawMuscle = ((lbm - 0.045 * weightKg) / weightKg) * 100;
  const musclePct = round1(Math.max(20, Math.min(65, rawMuscle)));

  // 内脏脂肪指数近似（1~30）
  let visceralRaw = 0;
  if (sex === 1) {
    visceralRaw =
      (weightKg * 0.145) +
      (age * 0.08) +
      ((bmi ?? 22) * 0.25) -
      (heightCm * 0.05) -
      1.5;
  } else {
    visceralRaw =
      (weightKg * 0.12) +
      (age * 0.07) +
      ((bmi ?? 22) * 0.22) -
      (heightCm * 0.04) -
      2.2;
  }
  const visceralFat = Math.max(1, Math.min(30, Math.round(visceralRaw)));

  return {
    weightKg,
    bmi,
    bodyFatPct,
    musclePct,
    waterPct,
    visceralFat,
  };
}

export interface WeighSessionUpdate {
  liveWeightKg?: number;
  stabilizedWeightKg?: number;
  finalized?: {
    weightKg: number;
    impedanceOhm?: number;
    bodyFatPct?: number;
    protocol: Exclude<BleScaleProtocolId, 'auto'>;
  };
}

/**
 * 称重会话防抖与锁秤状态机：
 * - 实时推送跳动体重；
 * - 锁秤条件：报文显式 stabilized=true，或连续 >=3 帧且跨度 >=1200ms 波动 <=0.05kg；
 * - 锁秤后最多等待 2200ms 接收阻抗帧，收到阻抗立刻结算，超时按纯体重结算；
 * - 15000ms 内同体重（差 <=0.3kg）去重，避免单次上秤重复弹窗。
 */
export class BleWeighSessionTracker {
  private readonly impedanceWaitMs: number;
  private readonly dedupeWindowMs: number;
  private recentWeights: Array<{ tMs: number; weightKg: number }> = [];
  private locked: {
    tMs: number;
    weightKg: number;
    protocol: Exclude<BleScaleProtocolId, 'auto'>;
    bodyFatPct?: number;
  } | null = null;
  private lastFinalized: { tMs: number; weightKg: number } | null = null;

  constructor(options?: { impedanceWaitMs?: number; dedupeWindowMs?: number }) {
    this.impedanceWaitMs = options?.impedanceWaitMs ?? 2200;
    this.dedupeWindowMs = options?.dedupeWindowMs ?? 15000;
  }

  public reset(): void {
    this.recentWeights = [];
    this.locked = null;
  }

  private canFinalize(weightKg: number, nowMs: number): boolean {
    if (!this.lastFinalized) return true;
    if (nowMs - this.lastFinalized.tMs > this.dedupeWindowMs) return true;
    return Math.abs(weightKg - this.lastFinalized.weightKg) > 0.3;
  }

  private finalize(
    weightKg: number,
    protocol: Exclude<BleScaleProtocolId, 'auto'>,
    nowMs: number,
    impedanceOhm?: number,
    bodyFatPct?: number
  ): WeighSessionUpdate | null {
    this.locked = null;
    this.recentWeights = [];
    if (!this.canFinalize(weightKg, nowMs)) {
      return null;
    }
    this.lastFinalized = { tMs: nowMs, weightKg };
    return {
      liveWeightKg: weightKg,
      stabilizedWeightKg: weightKg,
      finalized: {
        weightKg,
        protocol,
        ...(impedanceOhm !== undefined ? { impedanceOhm } : {}),
        ...(bodyFatPct !== undefined ? { bodyFatPct } : {}),
      },
    };
  }

  public processPacket(packet: ParsedBleScalePacket, nowMs = Date.now()): WeighSessionUpdate {
    const out: WeighSessionUpdate = {};

    if (packet.impedanceOhm !== undefined && this.locked) {
      const done = this.finalize(
        this.locked.weightKg,
        this.locked.protocol,
        nowMs,
        packet.impedanceOhm,
        packet.bodyFatPct ?? this.locked.bodyFatPct
      );
      if (done) return done;
      return out;
    }

    if (packet.weightKg !== undefined && packet.weightKg >= 10) {
      out.liveWeightKg = packet.weightKg;
      this.recentWeights.push({ tMs: nowMs, weightKg: packet.weightKg });
      if (this.recentWeights.length > 10) {
        this.recentWeights = this.recentWeights.slice(-10);
      }
      // 保留近 2.5s 内的稳定读数窗口
      this.recentWeights = this.recentWeights.filter((p) => nowMs - p.tMs <= 2500);

      let stableByWindow = false;
      if (this.recentWeights.length >= 3) {
        const span = nowMs - this.recentWeights[0].tMs;
        if (span >= 1200) {
          const vals = this.recentWeights.map((p) => p.weightKg);
          const spread = Math.max(...vals) - Math.min(...vals);
          if (spread <= 0.05) {
            stableByWindow = true;
          }
        }
      }

      if (packet.stabilized || stableByWindow) {
        out.stabilizedWeightKg = packet.weightKg;
        if (packet.impedanceOhm !== undefined || packet.bodyFatPct !== undefined) {
          const done = this.finalize(
            packet.weightKg,
            packet.protocol,
            nowMs,
            packet.impedanceOhm,
            packet.bodyFatPct
          );
          if (done) return done;
        } else if (!this.locked) {
          if (this.canFinalize(packet.weightKg, nowMs)) {
            this.locked = {
              tMs: nowMs,
              weightKg: packet.weightKg,
              protocol: packet.protocol,
            };
          }
        } else {
          this.locked.weightKg = packet.weightKg;
          this.locked.protocol = packet.protocol;
        }
      }
    }

    const flushed = this.flushTimeout(nowMs);
    if (flushed?.finalized) return flushed;
    return out;
  }

  public flushTimeout(nowMs = Date.now()): WeighSessionUpdate | null {
    if (!this.locked) return null;
    if (nowMs - this.locked.tMs < this.impedanceWaitMs) return null;
    return this.finalize(
      this.locked.weightKg,
      this.locked.protocol,
      nowMs,
      undefined,
      this.locked.bodyFatPct
    );
  }
}
