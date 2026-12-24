import type { BleScaleProtocolId, Gender } from '../types/health';

export const BLE_SCALE_UUIDS = {
  // 蚂蚁阿福 × 薄荷健康 B1 (AFU-BH-TZ-B1)
  afuBooheeService16: 'fc50',
  afuBooheeService128: '0000fc50-0000-1000-8000-00805f9b34fb',
  afuBooheeWrite128: 'af000002-9f2d-4c8a-8d6f-6a7b45f90000',
  // 蚂蚁阿福沃莱款 / Icomon / Welland (AFU-WL-TZ-A1)
  wellandService16: 'ffb0',
  wellandService128: '0000ffb0-0000-1000-8000-00805f9b34fb',
  wellandWrite16: 'ffb1',
  wellandWrite128: '0000ffb1-0000-1000-8000-00805f9b34fb',
  wellandNotify16: 'ffb2',
  wellandNotify128: '0000ffb2-0000-1000-8000-00805f9b34fb',
  // Chipsea / OKOK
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
  // 小米时间同步特征
  currentTime16: '2a2b',
  currentTime128: '00002a2b-0000-1000-8000-00805f9b34fb',
} as const;

export const BLE_SCALE_TARGET_SERVICES: string[] = [
  BLE_SCALE_UUIDS.afuBooheeService128,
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

const STRICT_SCALE_SERVICE_UUIDS_16 = new Set<string>([
  BLE_SCALE_UUIDS.afuBooheeService16,
  BLE_SCALE_UUIDS.wellandService16,
  BLE_SCALE_UUIDS.weightScaleService16,
  BLE_SCALE_UUIDS.bodyCompositionService16,
]);

export interface SmartScaleBrandInfo {
  brandKey: string;
  brandName: string;
  badgeLabel: string;
  badgeBg: string;
  badgeText: string;
  priority: number;
}

export interface SmartScaleDeviceLike {
  deviceId: string;
  name?: string;
  rssi?: number;
  serviceUuids?: string[];
  serviceData?: Record<string, number[]>;
  manufacturerData?: Record<string, number[]>;
}

export interface GroupedSmartScaleDevices<T extends SmartScaleDeviceLike = SmartScaleDeviceLike> {
  brand: SmartScaleBrandInfo;
  devices: T[];
}

function makeBrand(
  brandKey: string,
  brandName: string,
  badgeBg: string,
  priority: number,
  badgeText = '#FFFFFF'
): SmartScaleBrandInfo {
  return {
    brandKey,
    brandName,
    badgeLabel: brandName === '智能体脂秤' ? '智能体脂秤' : `${brandName}体脂秤`,
    badgeBg,
    badgeText,
    priority,
  };
}

const GENERIC_SCALE_BRAND: SmartScaleBrandInfo = makeBrand('generic', '智能体脂秤', '#0D9488', 30);

const BRAND_RULES: Array<{ re: RegExp; info: SmartScaleBrandInfo }> = [
  {
    re: /^afu[-_\s]?|afu-bh-tz|afu-wl-tz|蚂蚁阿福|阿福体脂秤/i,
    info: makeBrand('afu', '阿福', '#1677FF', 100),
  },
  {
    re: /boohee|薄荷/i,
    info: makeBrand('boohee', '薄荷', '#00B578', 80),
  },
  {
    re: /mi[\s_-]?scale|mibfs|mibcs|xmtzc|xiaomi.*scale|小米体脂秤|小米体重秤/i,
    info: makeBrand('xiaomi', '小米', '#FF6900', 80),
  },
  {
    re: /huawei.*scale|ch18|ah100|hem-b19|华为体脂秤/i,
    info: makeBrand('huawei', '华为', '#CF0A2C', 80),
  },
  {
    re: /honor.*scale|lnd-b19|荣耀体脂秤/i,
    info: makeBrand('honor', '荣耀', '#00A6E0', 80),
  },
  {
    re: /yunmai|云麦/i,
    info: makeBrand('yunmai', '云麦', '#6366F1', 75),
  },
  {
    re: /welland|icomon|fitdays|沃莱/i,
    info: makeBrand('welland', '沃莱', '#0EA5E9', 75),
  },
  {
    re: /qn-scale|yolanda|轻牛|云康宝/i,
    info: makeBrand('qn', '轻牛', '#10B981', 75),
  },
  {
    re: /picooc|有品/i,
    info: makeBrand('picooc', '有品', '#EC4899', 75),
  },
  {
    re: /keep.*scale|keep.*s[123]|keep体脂秤/i,
    info: makeBrand('keep', 'Keep', '#7C3AED', 75),
  },
  {
    re: /lifesense|transtek|乐心/i,
    info: makeBrand('lifesense', '乐心', '#F59E0B', 75),
  },
  {
    re: /senssun|if_b[27]|香山/i,
    info: makeBrand('senssun', '香山', '#059669', 75),
  },
  {
    re: /omron|hbf-|hn-290|欧姆龙/i,
    info: makeBrand('omron', '欧姆龙', '#0284C7', 75),
  },
  {
    re: /renpho|es-26|es-cs20|es-br/i,
    info: makeBrand('renpho', 'Renpho', '#2563EB', 75),
  },
  {
    re: /chipsea|okok|cs-?scale|bf-?\d{3}|芯海/i,
    info: makeBrand('chipsea', '芯海', '#EA580C', 70),
  },
];

const GENERIC_SCALE_NAME_RE =
  /体脂秤|体重秤|smart[\s_-]?scale|body[\s_-]?fat|weight[\s_-]?scale|electronic[\s_-]?scale|bluetooth[\s_-]?scale|health[\s_-]?scale/i;

function normalizeUuid16(uuid?: string): string {
  if (!uuid) return '';
  const low = uuid.trim().toLowerCase();
  const m = /^0000([0-9a-f]{4})-0000-1000-8000-00805f9b34fb$/.exec(low);
  if (m) return m[1];
  return low;
}

function collectNormalizedServiceShorts(
  serviceUuids?: string[],
  serviceData?: Record<string, number[]>
): Set<string> {
  const shorts = new Set<string>();
  if (serviceUuids) {
    for (const raw of serviceUuids) {
      const s = normalizeUuid16(raw);
      if (s) shorts.add(s);
    }
  }
  if (serviceData) {
    for (const key of Object.keys(serviceData)) {
      const s = normalizeUuid16(key);
      if (s) shorts.add(s);
    }
  }
  return shorts;
}

/**
 * 识别蓝牙设备的体脂秤品牌与醒目徽标配色；非疑似体脂秤设备返回 null。
 * 注意：绝不因通用串口 UUID（0xFFF0 / 0xFFE0）单独放行无关设备（如 midea/BYD/AIMA 等）。
 */
export function detectSmartScaleBrand(input: {
  name?: string;
  serviceUuids?: string[];
  serviceData?: Record<string, number[]>;
  manufacturerData?: Record<string, number[]>;
}): SmartScaleBrandInfo | null {
  const trimmedName = input.name?.trim() ?? '';
  const shorts = collectNormalizedServiceShorts(input.serviceUuids, input.serviceData);

  // 1. 优先按设备名称匹配明确品牌（阿福优先）
  if (trimmedName) {
    for (const rule of BRAND_RULES) {
      if (rule.re.test(trimmedName)) {
        return rule.info;
      }
    }
  }

  // 2. 按明确体脂秤私有/标准服务 UUID 与厂商数据识别
  if (shorts.has(BLE_SCALE_UUIDS.afuBooheeService16)) {
    if (!trimmedName || /afu/i.test(trimmedName)) {
      return makeBrand('afu', '阿福', '#1677FF', 100);
    }
    return makeBrand('boohee', '薄荷', '#00B578', 80);
  }

  if (shorts.has(BLE_SCALE_UUIDS.wellandService16)) {
    return makeBrand('welland', '沃莱', '#0EA5E9', 75);
  }

  // 小米 0x181B (13B) / 0x181D (10B) 广播服务数据特征
  if (input.serviceData) {
    const hasMiVendor =
      /xiaomi|mi[\s_]?|redmi|hm/i.test(trimmedName) ||
      Boolean(input.manufacturerData && ('0157' in input.manufacturerData || '343' in input.manufacturerData));
    for (const [rawKey, payload] of Object.entries(input.serviceData)) {
      const s = normalizeUuid16(rawKey);
      if (
        (s === BLE_SCALE_UUIDS.bodyCompositionService16 && payload.length === 13) ||
        (s === BLE_SCALE_UUIDS.weightScaleService16 && payload.length === 10)
      ) {
        if (hasMiVendor || !trimmedName) {
          return makeBrand('xiaomi', '小米', '#FF6900', 80);
        }
      }
    }
  }

  // 3. 通用体脂秤名称或标准 SIG 体脂秤 UUID（0x181D / 0x181B）
  if (trimmedName && GENERIC_SCALE_NAME_RE.test(trimmedName)) {
    return GENERIC_SCALE_BRAND;
  }

  for (const s of shorts) {
    if (STRICT_SCALE_SERVICE_UUIDS_16.has(s)) {
      return GENERIC_SCALE_BRAND;
    }
  }

  return null;
}

export function isLikelySmartScaleDevice(
  name?: string,
  serviceUuids?: string[],
  serviceData?: Record<string, number[]>
): boolean {
  return detectSmartScaleBrand({ name, serviceUuids, serviceData }) !== null;
}

export function isAfuWellandDeviceName(name?: string): boolean {
  if (!name) return false;
  return /afu-wl-tz-a1|afu-wl|welland|afu/i.test(name.trim());
}

export function isAfuBooheeB1Device(name?: string, serviceUuids?: string[]): boolean {
  if (name && /afu-bh-tz/i.test(name.trim())) return true;
  if (serviceUuids?.some((u) => normalizeUuid16(u) === BLE_SCALE_UUIDS.afuBooheeService16)) {
    return true;
  }
  return false;
}

/**
 * 过滤并按品牌归类附近体脂秤设备；已绑定设备无论名称是否匹配均保留置顶。
 */
export function groupSmartScaleDevices<T extends SmartScaleDeviceLike>(
  devices: T[],
  pairedDeviceId?: string
): GroupedSmartScaleDevices<T>[] {
  const groups = new Map<string, GroupedSmartScaleDevices<T>>();
  const pairedLow = pairedDeviceId?.trim().toLowerCase() ?? '';

  for (const dev of devices) {
    const isPaired = Boolean(pairedLow && dev.deviceId.trim().toLowerCase() === pairedLow);
    const brand =
      detectSmartScaleBrand({
        name: dev.name,
        serviceUuids: dev.serviceUuids,
        serviceData: dev.serviceData,
        manufacturerData: dev.manufacturerData,
      }) ?? (isPaired ? GENERIC_SCALE_BRAND : null);
    if (!brand) continue;

    let group = groups.get(brand.brandKey);
    if (!group) {
      group = { brand, devices: [] };
      groups.set(brand.brandKey, group);
    }
    group.devices.push(dev);
  }

  const list = Array.from(groups.values());
  for (const group of list) {
    group.devices.sort((a, b) => {
      const aPaired = pairedLow && a.deviceId.trim().toLowerCase() === pairedLow ? 1 : 0;
      const bPaired = pairedLow && b.deviceId.trim().toLowerCase() === pairedLow ? 1 : 0;
      if (aPaired !== bPaired) return bPaired - aPaired;
      return (b.rssi ?? -120) - (a.rssi ?? -120);
    });
  }

  list.sort((a, b) => {
    const aHasPaired =
      pairedLow && a.devices.some((d) => d.deviceId.trim().toLowerCase() === pairedLow) ? 1 : 0;
    const bHasPaired =
      pairedLow && b.devices.some((d) => d.deviceId.trim().toLowerCase() === pairedLow) ? 1 : 0;
    if (aHasPaired !== bHasPaired) return bHasPaired - aHasPaired;
    return b.brand.priority - a.brand.priority;
  });

  return list;
}

/* ==================== AFU-BH-TZ-B1 (0xAF 0x45) 私有协议 ==================== */

export const AFU_B1_FRAME_SIZE = 20;
export const AFU_B1_WIRE_LIVE_WEIGHT = 0x51;
export const AFU_B1_WIRE_IMPEDANCE = 0x52;
export const AFU_B1_WIRE_STORED = 0x54;
export const AFU_B1_WIRE_CONTROL = 0x5f;
export const AFU_B1_WIRE_PROFILE = 0x61;
export const AFU_B1_WIRE_SYNC = 0x62;

export type AfuB1ProfileVariant =
  | 'INITIAL'
  | 'GET_WEIGH_AGAIN_1'
  | 'GET_WEIGH_AGAIN_2'
  | 'FINAL'
  | 'HISTORY_DUMP';

const AFU_B1_PROFILE_VARIANTS: Record<AfuB1ProfileVariant, { code: number; openByte: number }> = {
  INITIAL: { code: 0x3f, openByte: 0xb6 },
  GET_WEIGH_AGAIN_1: { code: 0x4b, openByte: 0xb6 },
  GET_WEIGH_AGAIN_2: { code: 0x5b, openByte: 0xd9 },
  FINAL: { code: 0x68, openByte: 0xd9 },
  HISTORY_DUMP: { code: 0x8e, openByte: 0xde },
};

function withAfuB1Checksum(frame: number[]): number[] {
  let sum = 0;
  for (let i = 2; i <= 18; i++) sum += frame[i] & 0xff;
  frame[19] = sum & 0x1f;
  return frame;
}

function putLe16(buf: number[], offset: number, val: number): void {
  const v = Math.max(0, Math.min(0xffff, Math.round(val)));
  buf[offset] = v & 0xff;
  buf[offset + 1] = (v >>> 8) & 0xff;
}

function putLe32(buf: number[], offset: number, val: number): void {
  const v = Math.floor(val) >>> 0;
  buf[offset] = v & 0xff;
  buf[offset + 1] = (v >>> 8) & 0xff;
  buf[offset + 2] = (v >>> 16) & 0xff;
  buf[offset + 3] = (v >>> 24) & 0xff;
}

function le16(b: number[], offset: number): number {
  return ((b[offset] ?? 0) & 0xff) | (((b[offset + 1] ?? 0) & 0xff) << 8);
}

function le32u(b: number[], offset: number): number {
  return (
    (((b[offset] ?? 0) & 0xff) |
      (((b[offset + 1] ?? 0) & 0xff) << 8) |
      (((b[offset + 2] ?? 0) & 0xff) << 16) |
      (((b[offset + 3] ?? 0) & 0xff) << 24)) >>>
    0
  );
}

export function isValidAfuB1Frame(input: number[] | Uint8Array): boolean {
  if (input.length !== AFU_B1_FRAME_SIZE) return false;
  if ((input[0] & 0xff) !== 0xaf || (input[1] & 0xff) !== 0x45) return false;
  let sum = 0;
  for (let i = 2; i <= 18; i++) sum += input[i] & 0xff;
  return (sum & 0x1f) === (input[19] & 0x1f);
}

export function buildAfuB1TimeSync(epochSec: number): number[] {
  const f = new Array<number>(AFU_B1_FRAME_SIZE).fill(0);
  f[0] = 0xaf;
  f[1] = 0x45;
  f[2] = 0x16;
  putLe32(f, 3, epochSec);
  f[7] = 0x20;
  f[18] = AFU_B1_WIRE_CONTROL;
  return withAfuB1Checksum(f);
}

export function buildAfuB1SyncFirst(): number[] {
  return withAfuB1Checksum([
    0xaf, 0x45, 0x04, 0x00, 0x01, 0xaf, 0xb6, 0x17, 0x1d, 0x01, 0x00, 0x02, 0xb4, 0xc6, 0x1b,
    0x56, 0x01, 0x00, 0x62, 0x00,
  ]);
}

export function buildAfuB1SyncSecond(): number[] {
  return withAfuB1Checksum([
    0xaf, 0x45, 0x04, 0x01, 0x03, 0xa5, 0xf8, 0x11, 0x1d, 0x02, 0x00, 0x04, 0xb4, 0xc6, 0x1b,
    0x1d, 0x01, 0x00, 0x62, 0x00,
  ]);
}

export function buildAfuB1Profile(
  variant: AfuB1ProfileVariant,
  epochSec: number,
  userSlot = 1,
  age = 28,
  isMale = true,
  targetKg = 65
): number[] {
  const meta = AFU_B1_PROFILE_VARIANTS[variant];
  const f = new Array<number>(AFU_B1_FRAME_SIZE).fill(0);
  f[0] = 0xaf;
  f[1] = 0x45;
  f[2] = meta.code;
  putLe32(f, 3, epochSec);
  f[7] = 0;
  f[8] = Math.max(0, Math.min(255, Math.round(userSlot)));
  f[9] = 0xaf;
  f[10] = meta.openByte;
  f[11] = 0x17;
  f[12] = Math.max(0, Math.min(255, Math.round(age)));
  f[13] = isMale ? 1 : 0;
  putLe16(f, 14, targetKg * 100);
  f[16] = 0x03;
  f[17] = 0;
  f[18] = AFU_B1_WIRE_PROFILE;
  return withAfuB1Checksum(f);
}

export function buildAfuB1Ack(replyType: number, correlation = 0): number[] {
  const f = new Array<number>(AFU_B1_FRAME_SIZE).fill(0);
  f[0] = 0xaf;
  f[1] = 0x45;
  f[2] = 0x12;
  f[3] = replyType & 0xff;
  f[4] = 0;
  f[5] = correlation & 0xff;
  f[18] = AFU_B1_WIRE_CONTROL;
  return withAfuB1Checksum(f);
}

export function buildAfuB1ChunkRequest(): number[] {
  const f = new Array<number>(AFU_B1_FRAME_SIZE).fill(0);
  f[0] = 0xaf;
  f[1] = 0x45;
  f[2] = 0x14;
  f[18] = AFU_B1_WIRE_CONTROL;
  return withAfuB1Checksum(f);
}

export type AfuB1ParsedFrame =
  | { type: 'live_weight'; weightGrams: number; locked: boolean; mode: number }
  | { type: 'impedance'; valid: boolean; resistanceOhm: number }
  | {
      type: 'stored_record';
      historyType: number;
      sequence: number;
      timestampEpochSec: number;
      weightGrams: number;
      resistanceOhm: number;
      locked: boolean;
    }
  | { type: 'report_chunk'; index: number }
  | { type: 'control_ack'; replyCommand: number; replyOperation: number }
  | { type: 'unknown'; wireType: number };

export function parseAfuB1Frame(input: number[] | Uint8Array): AfuB1ParsedFrame | null {
  if (!isValidAfuB1Frame(input)) return null;
  const raw = Array.from(input, (v) => v & 0xff);
  const wireType = raw[18];

  if (wireType === AFU_B1_WIRE_LIVE_WEIGHT) {
    const flags = le32u(raw, 2);
    return {
      type: 'live_weight',
      weightGrams: flags & 0x3ffff,
      locked: (flags & 0x80000000) !== 0,
      mode: raw[6],
    };
  }
  if (wireType === AFU_B1_WIRE_IMPEDANCE) {
    return {
      type: 'impedance',
      valid: raw[2] === 0x01,
      resistanceOhm: le16(raw, 4),
    };
  }
  if (wireType === AFU_B1_WIRE_STORED) {
    const meta = raw[2];
    const flags = le32u(raw, 7);
    return {
      type: 'stored_record',
      historyType: meta & 0x03,
      sequence: (meta >>> 2) & 0x3f,
      timestampEpochSec: le32u(raw, 3),
      weightGrams: flags & 0x3ffff,
      resistanceOhm: le16(raw, 13),
      locked: (flags & 0x80000000) !== 0,
    };
  }
  if (wireType === AFU_B1_WIRE_CONTROL) {
    if (raw[2] === 0x14) {
      return { type: 'report_chunk', index: raw[3] };
    }
    if (raw[2] === 0x12) {
      return { type: 'control_ack', replyCommand: raw[3], replyOperation: raw[4] };
    }
  }
  return { type: 'unknown', wireType };
}

export interface AfuB1UserProfile {
  userSlot?: number;
  age?: number;
  gender: Gender;
  targetKg?: number;
}

export interface AfuB1StepOutput {
  txFrames: number[][];
  liveWeightKg?: number;
  finalized?: {
    weightKg: number;
    impedanceOhm?: number;
    protocol: 'afu_boohee_b1';
    recordedAtEpochSec?: number;
  };
}

type AfuB1SessionState = 'HANDSHAKE' | 'IDLE_HISTORY' | 'LIVE' | 'WAIT_IDLE' | 'COMMIT';

/**
 * AFU-BH-TZ-B1 会话控制器（纯 TS）：
 * - 连接并订阅完成（onReady）后发送 timeSync + syncFirst + syncSecond + historyDump；
 * - 实时称重 0x51 锁秤后发送 ACK，静默 2000ms 进入 COMMIT 发送 profile + chunkRequest；
 * - 收到 0x54 完整记录立即 ACK 并结算体重+阻抗，同时清理会话以支持同连接连续多次上秤；
 * - 穿袜子无 0x54 时 COMMIT 10000ms 超时或断连时按已收到体重+阻抗兜底结算。
 */
export class AfuB1SessionController {
  private readonly idleWaitMs: number;
  private readonly commitTimeoutMs: number;
  private readonly userSlot: number;
  private readonly age: number;
  private readonly isMale: boolean;
  private readonly targetKg: number;

  private state: AfuB1SessionState = 'HANDSHAKE';
  private weighStartedEpoch = 0;
  private lastFrameAtMs = 0;
  private commitAtMs = 0;
  private lastWeightGrams = 0;
  private lastImpedanceOhm: number | undefined = undefined;
  private locked = false;
  private retryHistory = false;
  private seenStoredKeys = new Set<string>();
  private lastFinalized: { tMs: number; weightKg: number } | null = null;

  constructor(
    profile: AfuB1UserProfile,
    options?: { idleWaitMs?: number; commitTimeoutMs?: number }
  ) {
    this.userSlot = profile.userSlot ?? 1;
    this.age =
      typeof profile.age === 'number' && Number.isFinite(profile.age) ? Math.round(profile.age) : 28;
    this.isMale = profile.gender === 'male';
    this.targetKg =
      typeof profile.targetKg === 'number' && Number.isFinite(profile.targetKg)
        ? profile.targetKg
        : 65;
    this.idleWaitMs = options?.idleWaitMs ?? 2000;
    this.commitTimeoutMs = options?.commitTimeoutMs ?? 10000;
  }

  public reset(): void {
    this.state = 'HANDSHAKE';
    this.weighStartedEpoch = 0;
    this.lastFrameAtMs = 0;
    this.commitAtMs = 0;
    this.lastWeightGrams = 0;
    this.lastImpedanceOhm = undefined;
    this.locked = false;
    this.retryHistory = false;
  }

  private buildSyncFrames(epochSec: number): number[][] {
    return [buildAfuB1TimeSync(epochSec), buildAfuB1SyncFirst(), buildAfuB1SyncSecond()];
  }

  private buildProfile(variant: AfuB1ProfileVariant, epochSec: number): number[] {
    return buildAfuB1Profile(
      variant,
      epochSec,
      this.userSlot,
      this.age,
      this.isMale,
      this.targetKg
    );
  }

  private resetWeighCycle(): void {
    this.state = 'IDLE_HISTORY';
    this.weighStartedEpoch = 0;
    this.commitAtMs = 0;
    this.lastWeightGrams = 0;
    this.lastImpedanceOhm = undefined;
    this.locked = false;
  }

  private canFinalize(weightKg: number, nowMs: number): boolean {
    if (!this.lastFinalized) return true;
    if (nowMs - this.lastFinalized.tMs > 15_000) return true;
    return Math.abs(weightKg - this.lastFinalized.weightKg) > 0.3;
  }

  public onReady(nowMs = Date.now(), epochSec = Math.floor(nowMs / 1000)): number[][] {
    this.state = 'IDLE_HISTORY';
    this.lastFrameAtMs = nowMs;
    return [...this.buildSyncFrames(epochSec), this.buildProfile('HISTORY_DUMP', epochSec)];
  }

  public onPacket(
    bytes: number[] | Uint8Array,
    nowMs = Date.now(),
    epochSec = Math.floor(nowMs / 1000)
  ): AfuB1StepOutput | null {
    const frame = parseAfuB1Frame(bytes);
    if (!frame) return null;

    if (this.state === 'HANDSHAKE') {
      this.state = 'IDLE_HISTORY';
    }
    this.lastFrameAtMs = nowMs;
    const out: AfuB1StepOutput = { txFrames: [] };

    if (frame.type === 'live_weight') {
      if (this.weighStartedEpoch === 0 && frame.weightGrams > 0) {
        this.weighStartedEpoch = epochSec;
        this.state = 'LIVE';
        out.txFrames.push(this.buildProfile('INITIAL', epochSec));
      }
      if (frame.weightGrams > 0) {
        this.lastWeightGrams = frame.weightGrams;
        out.liveWeightKg = round2(frame.weightGrams / 1000);
        if (frame.locked && !this.locked) {
          this.locked = true;
          this.state = 'WAIT_IDLE';
          out.txFrames.push(buildAfuB1Ack(AFU_B1_WIRE_LIVE_WEIGHT));
        }
      }
      return out;
    }

    if (frame.type === 'impedance') {
      out.txFrames.push(buildAfuB1Ack(AFU_B1_WIRE_IMPEDANCE));
      if (frame.valid) {
        const imp = normalizeImpedanceOhm(frame.resistanceOhm);
        if (imp !== undefined) {
          this.lastImpedanceOhm = imp;
        }
      }
      if (this.state === 'COMMIT') {
        out.txFrames.push(this.buildProfile('FINAL', epochSec), ...this.buildSyncFrames(epochSec));
      }
      return out;
    }

    if (frame.type === 'report_chunk') {
      out.txFrames.push(buildAfuB1Ack(0x14));
      return out;
    }

    if (frame.type === 'stored_record') {
      out.txFrames.push(buildAfuB1Ack(AFU_B1_WIRE_STORED, frame.sequence));
      if (this.state === 'IDLE_HISTORY' && !this.retryHistory) {
        this.retryHistory = true;
        out.txFrames.push(this.buildProfile('HISTORY_DUMP', epochSec));
      }
      if (frame.weightGrams <= 0) return out;

      const weightKg = round2(frame.weightGrams / 1000);
      if (weightKg < 5 || weightKg > 250) return out;
      const key = `${frame.timestampEpochSec}:${frame.weightGrams}`;
      if (this.seenStoredKeys.has(key)) return out;

      const imp = normalizeImpedanceOhm(frame.resistanceOhm) ?? this.lastImpedanceOhm;
      const inActiveWeigh =
        this.state === 'COMMIT' || this.state === 'WAIT_IDLE' || this.state === 'LIVE';
      const matchesActive =
        this.weighStartedEpoch > 0 &&
        frame.timestampEpochSec >= this.weighStartedEpoch - 60 &&
        Math.abs(epochSec - frame.timestampEpochSec) <= 600 &&
        Math.abs(frame.weightGrams - this.lastWeightGrams) <= 1000;
      const isRecentIdleRecord =
        this.state === 'IDLE_HISTORY' &&
        frame.timestampEpochSec > 0 &&
        Math.abs(epochSec - frame.timestampEpochSec) <= 600;

      if ((inActiveWeigh && matchesActive) || isRecentIdleRecord) {
        this.seenStoredKeys.add(key);
        if (this.seenStoredKeys.size > 256) {
          const oldest = this.seenStoredKeys.values().next().value;
          if (oldest !== undefined) this.seenStoredKeys.delete(oldest);
        }
        if (this.canFinalize(weightKg, nowMs)) {
          this.lastFinalized = { tMs: nowMs, weightKg };
          out.finalized = {
            weightKg,
            ...(imp !== undefined ? { impedanceOhm: imp } : {}),
            protocol: 'afu_boohee_b1',
            recordedAtEpochSec: frame.timestampEpochSec,
          };
        }
        out.txFrames.push(...this.buildSyncFrames(epochSec), this.buildProfile('HISTORY_DUMP', epochSec));
        this.resetWeighCycle();
      }
      return out;
    }

    return out;
  }

  public onPoll(
    nowMs = Date.now(),
    epochSec = Math.floor(nowMs / 1000)
  ): AfuB1StepOutput | null {
    if (this.state === 'WAIT_IDLE' && nowMs - this.lastFrameAtMs >= this.idleWaitMs) {
      this.state = 'COMMIT';
      this.commitAtMs = nowMs;
      return {
        txFrames: [
          ...this.buildSyncFrames(epochSec),
          this.buildProfile('GET_WEIGH_AGAIN_1', epochSec),
          this.buildProfile('GET_WEIGH_AGAIN_2', epochSec),
          buildAfuB1ChunkRequest(),
        ],
      };
    }

    if (this.state === 'COMMIT' && nowMs - this.commitAtMs >= this.commitTimeoutMs) {
      const weightKg = round2(this.lastWeightGrams / 1000);
      const imp = this.lastImpedanceOhm;
      this.resetWeighCycle();
      if (weightKg >= 10 && weightKg <= 250 && this.canFinalize(weightKg, nowMs)) {
        this.lastFinalized = { tMs: nowMs, weightKg };
        return {
          txFrames: [],
          finalized: {
            weightKg,
            ...(imp !== undefined ? { impedanceOhm: imp } : {}),
            protocol: 'afu_boohee_b1',
            recordedAtEpochSec: epochSec,
          },
        };
      }
    }

    return null;
  }

  public flushOnDisconnect(nowMs = Date.now()): AfuB1StepOutput['finalized'] | null {
    if (!this.locked || this.lastWeightGrams < 10000) {
      this.reset();
      return null;
    }
    const weightKg = round2(this.lastWeightGrams / 1000);
    const imp = this.lastImpedanceOhm;
    this.reset();
    if (weightKg >= 10 && weightKg <= 250 && this.canFinalize(weightKg, nowMs)) {
      this.lastFinalized = { tMs: nowMs, weightKg };
      return {
        weightKg,
        ...(imp !== undefined ? { impedanceOhm: imp } : {}),
        protocol: 'afu_boohee_b1',
      };
    }
    return null;
  }
}

/* ==================== 小米体脂秤 v1/v2 协议 ==================== */

export function parseMiScalePayload(
  input: number[] | Uint8Array,
  isV2: boolean
): ParsedBleScalePacket | null {
  const bytes = Array.from(input, (v) => v & 0xff);
  const expectedLen = isV2 ? 13 : 10;
  if (bytes.length !== expectedLen) return null;

  const flags = isV2 ? bytes[1] : bytes[0];
  const isImperial = (bytes[0] & 0x01) !== 0;
  const isCatty = (flags & (isV2 ? 0x40 : 0x10)) !== 0;
  const stabilized = (flags & 0x20) !== 0;
  const rawW = u16le(bytes, isV2 ? 11 : 1);
  const weightKg = round2(
    isImperial ? rawW * 0.01 * 0.45359237 : isCatty ? rawW / 200 : rawW / 200
  );
  if (weightKg < 5 || weightKg > 250) return null;

  const impedanceOhm =
    isV2 && (flags & 0x02) !== 0 ? normalizeImpedanceOhm(u16le(bytes, 9)) : undefined;

  return {
    protocol: 'xiaomi_mi',
    weightKg,
    ...(impedanceOhm !== undefined ? { impedanceOhm } : {}),
    stabilized,
    rawHex: toHex(bytes),
  };
}

export function buildMiScaleTimeSyncFrame(now = new Date()): number[] {
  const year = now.getFullYear();
  return [
    year & 0xff,
    (year >>> 8) & 0xff,
    now.getMonth() + 1,
    now.getDate(),
    now.getHours(),
    now.getMinutes(),
    now.getSeconds(),
    0,
    0,
    1,
  ];
}

export function parseBleScaleAdvertisement(device: SmartScaleDeviceLike): ParsedBleScalePacket | null {
  if (!device.serviceData) return null;
  for (const [rawKey, payload] of Object.entries(device.serviceData)) {
    const short = normalizeUuid16(rawKey);
    if (short === BLE_SCALE_UUIDS.bodyCompositionService16 && payload.length === 13) {
      return parseMiScalePayload(payload, true);
    }
    if (short === BLE_SCALE_UUIDS.weightScaleService16 && payload.length === 10) {
      return parseMiScalePayload(payload, false);
    }
  }
  return null;
}

/* ==================== Welland / Icomon 0xFFB1 握手帧 ==================== */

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
 * 解析体脂秤蓝牙通知报文（支持 AFU-BH-TZ-B1 0xAF 0x45、AFU-WL-TZ-A1 0xAC、
 * Chipsea 0xCA、小米 Mi Scale v1/v2 与蓝牙标准 GATT 0x2A9D / 0x2A9C）。
 */
export function parseBleScalePacket(
  input: number[] | Uint8Array,
  characteristicUuid?: string
): ParsedBleScalePacket | null {
  const bytes = Array.from(input, (v) => v & 0xff);
  if (bytes.length < 3) return null;
  const rawHex = toHex(bytes);
  const char16 = normalizeUuid16(characteristicUuid);

  // 优先 0：AFU-BH-TZ-B1 (0xAF 0x45 固定 20 字节)
  if (bytes.length === AFU_B1_FRAME_SIZE && bytes[0] === 0xaf && bytes[1] === 0x45) {
    const frame = parseAfuB1Frame(bytes);
    if (!frame) return null;
    if (frame.type === 'live_weight') {
      const weightKg = round2(frame.weightGrams / 1000);
      if (weightKg < 5 || weightKg > 250) return null;
      return {
        protocol: 'afu_boohee_b1',
        weightKg,
        stabilized: frame.locked,
        rawHex,
      };
    }
    if (frame.type === 'impedance' && frame.valid) {
      const imp = normalizeImpedanceOhm(frame.resistanceOhm);
      if (imp === undefined) return null;
      return {
        protocol: 'afu_boohee_b1',
        impedanceOhm: imp,
        stabilized: true,
        rawHex,
      };
    }
    if (frame.type === 'stored_record') {
      const weightKg = round2(frame.weightGrams / 1000);
      const imp = normalizeImpedanceOhm(frame.resistanceOhm);
      if (weightKg >= 5 && weightKg <= 250) {
        return {
          protocol: 'afu_boohee_b1',
          weightKg,
          ...(imp !== undefined ? { impedanceOhm: imp } : {}),
          stabilized: true,
          rawHex,
        };
      }
    }
    return null;
  }

  // 优先 3a：蓝牙 SIG 标准 Weight Measurement (0x2A9D) / 小米 v1 (10 字节)
  if (char16 === BLE_SCALE_UUIDS.weightMeasurement16) {
    if (bytes.length === 10) {
      const mi = parseMiScalePayload(bytes, false);
      if (mi) return mi;
    }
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

  // 优先 3b：蓝牙 SIG 标准 Body Composition Measurement (0x2A9C) / 小米 v2 (13 字节)
  if (char16 === BLE_SCALE_UUIDS.bodyCompositionMeasurement16 && bytes.length >= 4) {
    if (bytes.length === 13) {
      const mi = parseMiScalePayload(bytes, true);
      if (mi) return mi;
    }
    const flags = u16le(bytes, 0);
    const bodyFatRaw = u16le(bytes, 2);
    const bodyFatPct = round1(bodyFatRaw * 0.1);
    let offset = 4;
    if (flags & 0x02) offset += 7;
    if (flags & 0x04) offset += 1;
    if (flags & 0x08) offset += 2;
    if (flags & 0x10) offset += 2;
    if (flags & 0x20) offset += 2;
    if (flags & 0x40) offset += 2;
    if (flags & 0x80) offset += 2;
    if (flags & 0x100) offset += 2;
    let impedanceOhm: number | undefined;
    if (flags & 0x200 && bytes.length >= offset + 2) {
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

  // 优先 2：Chipsea 0xCA 协议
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

  let lbm =
    ((heightCm * 9.058) / 100) * (heightCm / 100) +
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

  const rawWater = (100 - bodyFatPct) * (sex === 1 ? 0.72 : 0.7);
  const waterPct = round1(Math.max(35, Math.min(75, rawWater)));

  const rawMuscle = ((lbm - 0.045 * weightKg) / weightKg) * 100;
  const musclePct = round1(Math.max(20, Math.min(65, rawMuscle)));

  let visceralRaw = 0;
  if (sex === 1) {
    visceralRaw =
      weightKg * 0.145 + age * 0.08 + (bmi ?? 22) * 0.25 - heightCm * 0.05 - 1.5;
  } else {
    visceralRaw =
      weightKg * 0.12 + age * 0.07 + (bmi ?? 22) * 0.22 - heightCm * 0.04 - 2.2;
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
 * 通用称重会话防抖与锁秤状态机（用于 Welland / Chipsea / Xiaomi / SIG 标准秤）。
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

export interface BackgroundBleScaleEventInput {
  kind: 'adv' | 'gatt' | 'disconnect';
  timestampMs: number;
  deviceId?: string;
  deviceName?: string;
  serviceUuids?: string[];
  serviceData?: Record<string, number[]>;
  manufacturerData?: Record<string, number[]>;
  characteristicUuid?: string;
  bytes?: number[];
}

export interface ReplayedScaleReading {
  weightKg: number;
  impedanceOhm?: number;
  bodyFatPct?: number;
  recordedAtEpochSec: number;
  deviceName?: string;
}

/**
 * 按真实时间戳回放原生后台体脂秤服务捕获的广播/GATT 报文队列，
 * 复原称重时刻并去重（15 秒且差值 <= 0.1kg 视为同次测量）。
 */
export function replayBackgroundBleScaleEvents(
  events: ReadonlyArray<BackgroundBleScaleEventInput>,
  profile: AfuB1UserProfile
): ReplayedScaleReading[] {
  if (events.length === 0) return [];
  const sorted = [...events].sort((a, b) => a.timestampMs - b.timestampMs);
  const tracker = new BleWeighSessionTracker();
  const afuCtrl = new AfuB1SessionController(profile);
  const results: ReplayedScaleReading[] = [];
  let prevTs = 0;

  const pushUnique = (item: ReplayedScaleReading) => {
    const isDup = results.some(
      (r) =>
        Math.abs(r.recordedAtEpochSec - item.recordedAtEpochSec) <= 15 &&
        Math.abs(r.weightKg - item.weightKg) <= 0.1
    );
    if (!isDup) results.push(item);
  };

  for (const ev of sorted) {
    if (prevTs > 0 && ev.timestampMs - prevTs > 5000) {
      const afuPoll = afuCtrl.onPoll(ev.timestampMs, Math.floor(ev.timestampMs / 1000));
      if (afuPoll?.finalized) {
        pushUnique({
          weightKg: afuPoll.finalized.weightKg,
          ...(afuPoll.finalized.impedanceOhm !== undefined
            ? { impedanceOhm: afuPoll.finalized.impedanceOhm }
            : {}),
          recordedAtEpochSec:
            afuPoll.finalized.recordedAtEpochSec ?? Math.floor(prevTs / 1000),
          ...(ev.deviceName ? { deviceName: ev.deviceName } : {}),
        });
      }
      const flushed = tracker.flushTimeout(ev.timestampMs);
      if (flushed?.finalized) {
        pushUnique({
          weightKg: flushed.finalized.weightKg,
          ...(flushed.finalized.impedanceOhm !== undefined
            ? { impedanceOhm: flushed.finalized.impedanceOhm }
            : {}),
          ...(flushed.finalized.bodyFatPct !== undefined
            ? { bodyFatPct: flushed.finalized.bodyFatPct }
            : {}),
          recordedAtEpochSec: Math.floor(prevTs / 1000),
          ...(ev.deviceName ? { deviceName: ev.deviceName } : {}),
        });
      }
    }
    prevTs = ev.timestampMs;

    if (ev.kind === 'adv') {
      const adv = parseBleScaleAdvertisement({
        deviceId: ev.deviceId ?? '',
        name: ev.deviceName,
        serviceUuids: ev.serviceUuids,
        serviceData: ev.serviceData,
        manufacturerData: ev.manufacturerData,
      });
      if (adv) {
        const up = tracker.processPacket(adv, ev.timestampMs);
        if (up.finalized) {
          pushUnique({
            weightKg: up.finalized.weightKg,
            ...(up.finalized.impedanceOhm !== undefined
              ? { impedanceOhm: up.finalized.impedanceOhm }
              : {}),
            ...(up.finalized.bodyFatPct !== undefined
              ? { bodyFatPct: up.finalized.bodyFatPct }
              : {}),
            recordedAtEpochSec: Math.floor(ev.timestampMs / 1000),
            ...(ev.deviceName ? { deviceName: ev.deviceName } : {}),
          });
        }
      }
      continue;
    }

    if (ev.kind === 'disconnect') {
      const afuFinal = afuCtrl.flushOnDisconnect(ev.timestampMs);
      if (afuFinal) {
        pushUnique({
          weightKg: afuFinal.weightKg,
          ...(afuFinal.impedanceOhm !== undefined ? { impedanceOhm: afuFinal.impedanceOhm } : {}),
          recordedAtEpochSec:
            afuFinal.recordedAtEpochSec ?? Math.floor(ev.timestampMs / 1000),
          ...(ev.deviceName ? { deviceName: ev.deviceName } : {}),
        });
      }
      const flushed = tracker.flushTimeout(ev.timestampMs + 3000);
      if (flushed?.finalized) {
        pushUnique({
          weightKg: flushed.finalized.weightKg,
          ...(flushed.finalized.impedanceOhm !== undefined
            ? { impedanceOhm: flushed.finalized.impedanceOhm }
            : {}),
          ...(flushed.finalized.bodyFatPct !== undefined
            ? { bodyFatPct: flushed.finalized.bodyFatPct }
            : {}),
          recordedAtEpochSec: Math.floor(ev.timestampMs / 1000),
          ...(ev.deviceName ? { deviceName: ev.deviceName } : {}),
        });
      }
      tracker.reset();
      continue;
    }

    if (ev.kind === 'gatt' && ev.bytes && ev.bytes.length > 0) {
      const isAfuB1Frame =
        ev.bytes.length === 20 && ev.bytes[0] === 0xaf && ev.bytes[1] === 0x45;
      if (isAfuB1Frame) {
        const step = afuCtrl.onPacket(ev.bytes, ev.timestampMs, Math.floor(ev.timestampMs / 1000));
        if (step?.finalized) {
          pushUnique({
            weightKg: step.finalized.weightKg,
            ...(step.finalized.impedanceOhm !== undefined
              ? { impedanceOhm: step.finalized.impedanceOhm }
              : {}),
            recordedAtEpochSec:
              step.finalized.recordedAtEpochSec ?? Math.floor(ev.timestampMs / 1000),
            ...(ev.deviceName ? { deviceName: ev.deviceName } : {}),
          });
        }
        continue;
      }
      const parsed = parseBleScalePacket(ev.bytes, ev.characteristicUuid);
      if (parsed) {
        const up = tracker.processPacket(parsed, ev.timestampMs);
        if (up.finalized) {
          pushUnique({
            weightKg: up.finalized.weightKg,
            ...(up.finalized.impedanceOhm !== undefined
              ? { impedanceOhm: up.finalized.impedanceOhm }
              : {}),
            ...(up.finalized.bodyFatPct !== undefined
              ? { bodyFatPct: up.finalized.bodyFatPct }
              : {}),
            recordedAtEpochSec: Math.floor(ev.timestampMs / 1000),
            ...(ev.deviceName ? { deviceName: ev.deviceName } : {}),
          });
        }
      }
    }
  }

  // Final flush for trailing sessions without a disconnect event
  const endTs = prevTs + 15000;
  const endAfu = afuCtrl.onPoll(endTs, Math.floor(endTs / 1000));
  if (endAfu?.finalized) {
    pushUnique({
      weightKg: endAfu.finalized.weightKg,
      ...(endAfu.finalized.impedanceOhm !== undefined
        ? { impedanceOhm: endAfu.finalized.impedanceOhm }
        : {}),
      recordedAtEpochSec:
        endAfu.finalized.recordedAtEpochSec ?? Math.floor(prevTs / 1000),
    });
  }
  const endFlushed = tracker.flushTimeout(endTs);
  if (endFlushed?.finalized) {
    pushUnique({
      weightKg: endFlushed.finalized.weightKg,
      ...(endFlushed.finalized.impedanceOhm !== undefined
        ? { impedanceOhm: endFlushed.finalized.impedanceOhm }
        : {}),
      ...(endFlushed.finalized.bodyFatPct !== undefined
        ? { bodyFatPct: endFlushed.finalized.bodyFatPct }
        : {}),
      recordedAtEpochSec: Math.floor(prevTs / 1000),
    });
  }

  return results;
}
