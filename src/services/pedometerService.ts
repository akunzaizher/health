import type { CountryCode } from '../types/health';
import {
  resolveNativePedometerBridge,
  type NativeSensorMode,
  type NativeStepSyncResult,
} from './nativePedometerBridge';

export type GaitActivityType = 'idle' | 'slow_walk' | 'walk' | 'brisk_walk' | 'run';

export type PedometerSensorMode = NativeSensorMode | 'generic_sensor' | 'devicemotion';

export interface PedometerTelemetry {
  activity: GaitActivityType;
  cadenceSpm: number; // 实时步频（步/分钟）
  isOffline: boolean;
  sensorMode: PedometerSensorMode;
  wakeLockActive: boolean;
  /** 是否运行在具备后台/关闭应用持续计步能力的原生硬件协处理器模式 */
  backgroundCapable: boolean;
  /** 非致命传感器提示（例如桌面端无加速度计），不会强制关闭计步状态 */
  sensorWarning?: string | null;
}

export interface PedometerStopOptions {
  /**
   * 仅当用户主动点击“关闭”时设为 true。
   * 应用卸载、关闭页面或 React 严格模式清理时保持 false，不清除持久化开关且不终止原生后台服务。
   */
  persistDisabled?: boolean;
}

export interface PedometerController {
  stop: (options?: PedometerStopOptions) => void;
  syncNow: () => Promise<void>;
  calibrateToday?: (steps: number) => Promise<void>;
  addCompensatedSteps?: (delta: number) => Promise<void>;
}

export interface PedometerLifecycleOptions {
  /** 原生硬件计步器同步回来的按日步数（含退到后台或关闭应用期间走出的全部步数） */
  onDailyStepsSync?: (dailySteps: Record<string, number>) => void;
  /** 页面即将进入后台或关闭（visibilitychange->hidden / pagehide），用于同步持久化当前步数 */
  onBeforeHide?: () => void;
  /** 传感器探针超时时间（默认 2800ms） */
  probeTimeoutMs?: number;
}

export type PedometerSupportState = 'supported' | 'needs_https' | 'unsupported';

const PEDOMETER_PREF_KEY = 'vitallite_pedometer_enabled_v3';

/**
 * 实时计步默认始终开启（无开关关闭入口）。
 */
export function getSavedPedometerEnabled(): boolean {
  return true;
}

export function setSavedPedometerEnabled(_enabled: boolean): void {
  try {
    window.localStorage.setItem(PEDOMETER_PREF_KEY, '1');
  } catch {
    // 忽略隐私模式存储受限
  }
}

export function checkPedometerSupport(): PedometerSupportState {
  if (typeof window === 'undefined') return 'unsupported';
  if (resolveNativePedometerBridge()) return 'supported';
  const hasMotion = 'DeviceMotionEvent' in window || 'Accelerometer' in window;
  if (!hasMotion) return 'unsupported';
  if (!window.isSecureContext && window.location.hostname !== 'localhost') {
    return 'needs_https';
  }
  return 'supported';
}

export function requiresMotionGesturePermission(): boolean {
  if (typeof window === 'undefined') return false;
  if (resolveNativePedometerBridge()) return false;
  const DME =
    typeof DeviceMotionEvent !== 'undefined'
      ? (DeviceMotionEvent as unknown as { requestPermission?: () => Promise<string> })
      : null;
  return Boolean(DME && typeof DME.requestPermission === 'function');
}

/* ============================================================================
 * 人体运动学生物力学步态计步核心算法（独立纯计算类，便于单测验证）
 *
 * 物理原理与防误触设计：
 * 1. 重力轴垂直投影（Vertical CoM Projection）：
 *    - 用一阶低通滤波器持续跟踪手机空间姿态重力向量 g = (gx, gy, gz)；
 *    - 将线性加速度投影到重力单位方向 u_g = g / |g|，提取人体质心垂直起伏分量 a_v = a_lin · u_g；
 *    - 同步结合少量合加速度能量（处理手机放口袋/摆臂倾斜场景），彻底抑制单纯水平晃动。
 * 2. 0.7Hz ~ 4.2Hz 步态带通平滑：
 *    - 滑动低通消除 > 5Hz 高频敲击/桌震/触屏抖动；
 *    - 动态基线高通消除 < 0.5Hz 缓慢倾斜/拿起手机姿态漂移。
 * 3. 双相波峰-波谷步态周期校验（Biphasic Peak-to-Valley）：
 *    - 真实人步必须先经历着地冲量波峰（Peak）与蹬伸/腾空波谷（Valley），形成完整双相正负摆幅 ΔA；
 *    - 结合陀螺仪角速度门控（rotationRate），剔除原地翻腕/甩手机引发的伪加速度脉冲。
 * 4. 5 步节律状态机（IDLE -> PROBATION -> ACTIVE，对标 Android/Apple 硬件计步逻辑）：
 *    - 单次或 1~4 次零散晃动绝不计步（暂存待验队列，超时自动丢弃）；
 *    - 仅当连续检测到 ≥ 5 步且步间间隔落在真实人类步频区间（慢走 55 spm ~ 奔跑 220 spm，即 260ms~1150ms）、
 *      且步频一致性达标（相邻节律偏差/变异系数可控）时，一次性补记这 5 步并进入 ACTIVE 实时计数；
 *    - 自动识别当前步态模式：慢走 / 正常步行 / 快走 / 奔跑，并动态调整不应期防止跑步落地二次谐波重计。
 * ============================================================================ */

export interface ImuSample {
  tMs: number;
  ax: number; // 含重力加速度 m/s^2（若 linear=true 则为已去重力线性加速度）
  ay: number;
  az: number;
  isLinear?: boolean;
  /** 可选重力向量（若来自外部传感器） */
  gx?: number;
  gy?: number;
  gz?: number;
  /** 可选陀螺仪合角速度（deg/s），用于抑制原地翻腕/甩手机误触 */
  rotDegPerSec?: number;
}

export interface GaitStepBatch {
  deltaSteps: number;
  activity: GaitActivityType;
  cadenceSpm: number;
}

export class BiomechanicalStepDetector {
  // 重力估计状态
  private gx = 0;
  private gy = 0;
  private gz = 9.81;
  private gInit = false;

  // 带通滤波状态
  private lpSignal = 0; // 低通后垂直步态信号
  private dcBaseline = 0; // 超低频基线
  private prevFiltered = 0;
  private prevPrevFiltered = 0;
  private prevTimeMs = 0;

  // 波峰-波谷跟踪
  private minSincePeak = 0;
  private maxSinceValley = 0;
  private lastValleyVal = 0;
  private lastValleyTs = 0;
  private lastCandidateTs = 0;

  // 陀螺仪近期峰值窗口（抑制原地甩手/翻转手机）
  private smoothRot = 0;

  // 节律状态机（IDLE -> PROBATION -> ACTIVE）
  private state: 'idle' | 'probation' | 'active' = 'idle';
  private probationCount = 0;
  private recentIntervals: number[] = [];
  private recentAmps: number[] = [];
  private currentActivity: GaitActivityType = 'idle';
  private currentCadence = 0;

  // 运动学生理参数常量
  private readonly MIN_STEP_MS = 260; // ~230 spm（疾跑生理上限）
  private readonly MAX_STEP_MS = 1150; // ~52 spm（慢走生理下限）
  private readonly STOP_TIMEOUT_MS = 1850; // 超过 1.85s 无有效步态即判定停步归零待机
  private readonly CONFIRM_STEPS = 5; // 需连续 5 步规律步态才确认行走，彻底杜绝拿放/轻晃手机误计数

  public reset(): void {
    this.gInit = false;
    this.lpSignal = 0;
    this.dcBaseline = 0;
    this.prevFiltered = 0;
    this.prevPrevFiltered = 0;
    this.prevTimeMs = 0;
    this.minSincePeak = 0;
    this.maxSinceValley = 0;
    this.lastValleyVal = 0;
    this.lastValleyTs = 0;
    this.lastCandidateTs = 0;
    this.smoothRot = 0;
    this.state = 'idle';
    this.probationCount = 0;
    this.recentIntervals = [];
    this.recentAmps = [];
    this.currentActivity = 'idle';
    this.currentCadence = 0;
  }

  /**
   * 切到后台或重新回到前台时重置瞬态滤波器与时间戳，避免旧时间戳引发误计或卡死
   */
  public resetTransientGait(): void {
    this.reset();
  }

  public getStatus(): { activity: GaitActivityType; cadenceSpm: number } {
    return { activity: this.currentActivity, cadenceSpm: this.currentCadence };
  }

  /**
   * 喂入一帧 IMU 采样，返回新确认的步数增量（未确认/非行走误触时返回 null）
   */
  public processSample(s: ImuSample): GaitStepBatch | null {
    const dtMs = this.prevTimeMs > 0 ? Math.max(5, Math.min(200, s.tMs - this.prevTimeMs)) : 20;
    const dtSec = dtMs / 1000;
    this.prevTimeMs = s.tMs;

    // 停步超时自动回归 IDLE（丢弃任何零散未确认的晃动）
    if (
      this.state !== 'idle' &&
      this.lastCandidateTs > 0 &&
      s.tMs - this.lastCandidateTs > this.STOP_TIMEOUT_MS
    ) {
      this.state = 'idle';
      this.probationCount = 0;
      this.recentIntervals = [];
      this.recentAmps = [];
      this.currentActivity = 'idle';
      this.currentCadence = 0;
    }

    // 1. 分离重力向量并计算线性加速度在重力垂轴上的投影（人体质心垂直加速度）
    let lx: number;
    let ly: number;
    let lz: number;

    if (s.isLinear) {
      lx = s.ax;
      ly = s.ay;
      lz = s.az;
      if (typeof s.gx === 'number' && typeof s.gy === 'number' && typeof s.gz === 'number') {
        this.gx = s.gx;
        this.gy = s.gy;
        this.gz = s.gz;
        this.gInit = true;
      }
    } else {
      if (!this.gInit) {
        this.gx = s.ax;
        this.gy = s.ay;
        this.gz = s.az;
        this.gInit = true;
        return null;
      }
      // 时间自适应低通（τ ≈ 0.35s）精确估计重力方向，兼容 20Hz~100Hz 不同手机采样率
      const gAlpha = Math.exp(-dtSec / 0.35);
      this.gx = gAlpha * this.gx + (1 - gAlpha) * s.ax;
      this.gy = gAlpha * this.gy + (1 - gAlpha) * s.ay;
      this.gz = gAlpha * this.gz + (1 - gAlpha) * s.az;
      lx = s.ax - this.gx;
      ly = s.ay - this.gy;
      lz = s.az - this.gz;
    }

    const gNorm = Math.hypot(this.gx, this.gy, this.gz);
    let verticalAcc: number;
    if (gNorm > 2.0) {
      verticalAcc = (lx * this.gx + ly * this.gy + lz * this.gz) / gNorm;
    } else {
      // 线性传感器未给重力参考时，退化为带符号主轴能量
      verticalAcc = lz;
    }
    const linMag = Math.hypot(lx, ly, lz);
    // 主垂直分量 82% + 同号合加速度微辅 18%（兼容放裤袋大幅摆动）
    const sign = verticalAcc >= 0 ? 1 : -1;
    const rawSignal = verticalAcc * 0.82 + sign * linMag * 0.18;

    // 2. 步态带通滤波（低通截止 ~4.2Hz 滤高频敲击；高通截止 ~0.45Hz 滤慢倾斜）
    const lpAlpha = Math.exp(-dtSec / 0.042);
    this.lpSignal = lpAlpha * this.lpSignal + (1 - lpAlpha) * rawSignal;

    const hpAlpha = Math.exp(-dtSec / 0.42);
    this.dcBaseline = hpAlpha * this.dcBaseline + (1 - hpAlpha) * this.lpSignal;

    const filtered = this.lpSignal - this.dcBaseline;

    // 陀螺仪平滑（deg/s）
    if (typeof s.rotDegPerSec === 'number' && Number.isFinite(s.rotDegPerSec)) {
      const rAlpha = Math.exp(-dtSec / 0.15);
      this.smoothRot = rAlpha * this.smoothRot + (1 - rAlpha) * Math.abs(s.rotDegPerSec);
    } else {
      this.smoothRot *= 0.92;
    }

    // 持续跟踪当前周期极值
    if (filtered < this.minSincePeak) this.minSincePeak = filtered;
    if (filtered > this.maxSinceValley) this.maxSinceValley = filtered;

    // 3. 局部极值检测（三点法：prevPrev -> prev -> curr）
    let emittedBatch: GaitStepBatch | null = null;

    // 检测到局部波谷（Valley）
    const isValley =
      this.prevFiltered <= this.prevPrevFiltered &&
      this.prevFiltered < filtered &&
      this.prevFiltered < -0.45;
    if (isValley) {
      this.lastValleyVal = this.prevFiltered;
      this.lastValleyTs = s.tMs - dtMs;
      this.maxSinceValley = filtered;
    }

    // 检测到局部波峰（Peak）：验证是否构成完整人体双相步态波（Peak + 邻近 Valley）
    const isPeak =
      this.prevFiltered >= this.prevPrevFiltered &&
      this.prevFiltered > filtered &&
      this.prevFiltered > 0.72;

    if (isPeak) {
      const peakVal = this.prevFiltered;
      const peakTs = s.tMs - dtMs;
      const valleyDepth = Math.min(this.minSincePeak, this.lastValleyVal);
      const peakToValley = peakVal - valleyDepth;
      const valleyRecent =
        this.lastValleyTs > 0 && peakTs - this.lastValleyTs <= 650 && valleyDepth <= -0.45;

      // 垂直分量占比门控：非活跃态下抑制纯水平晃手/桌面敲击产生的横向脉冲
      const verticalRatio = Math.abs(verticalAcc) / (linMag + 0.2);
      const isHorizontalNoise = this.state !== 'active' && verticalRatio < 0.38;

      // 旋转伪脉冲抑制：若手机在原地明显翻转（> 210°/s）且垂直质心摆幅不够强劲，直接忽略
      const isPureWristTwist = this.smoothRot > 210 && peakToValley < 4.4;

      // 动态不应期：防止奔跑高冲击落地产生的二次谐波被误计为两步
      const avgGap =
        this.recentIntervals.length >= 2
          ? this.recentIntervals.reduce((a, b) => a + b, 0) / this.recentIntervals.length
          : 0;
      const dynamicMinGap =
        avgGap > 0 ? Math.max(this.MIN_STEP_MS, Math.min(420, avgGap * 0.56)) : this.MIN_STEP_MS;

      const gap = this.lastCandidateTs > 0 ? peakTs - this.lastCandidateTs : 0;

      // 双相波峰-波谷摆幅门限（活跃态依据近期真实步幅 EMA 动态自适应，避免漏步与噪点）
      const avgAmp =
        this.recentAmps.length > 0
          ? this.recentAmps.reduce((a, b) => a + b, 0) / this.recentAmps.length
          : 0;
      const minP2V =
        this.state === 'active'
          ? Math.max(1.35, Math.min(2.2, avgAmp > 0 ? avgAmp * 0.42 : 1.55))
          : 1.75;
      const validPeakShape =
        !isHorizontalNoise &&
        !isPureWristTwist &&
        peakVal >= 0.78 &&
        peakToValley >= minP2V &&
        valleyRecent &&
        peakToValley <= 48; // 过滤跌落/剧烈拍打手机的极端冲击

      if (validPeakShape && (this.lastCandidateTs === 0 || gap >= dynamicMinGap)) {
        emittedBatch = this.advanceGaitStateMachine(peakTs, gap, peakToValley);
        this.minSincePeak = filtered;
      }
    }

    this.prevPrevFiltered = this.prevFiltered;
    this.prevFiltered = filtered;
    return emittedBatch;
  }

  private classifyGait(avgIntervalMs: number, avgP2V: number): {
    activity: GaitActivityType;
    cadenceSpm: number;
  } {
    const cadence = avgIntervalMs > 0 ? Math.round(60000 / avgIntervalMs) : 0;
    if (cadence >= 150 || (cadence >= 138 && avgP2V >= 5.2)) {
      return { activity: 'run', cadenceSpm: cadence };
    }
    if (cadence >= 122 || (cadence >= 114 && avgP2V >= 3.2)) {
      return { activity: 'brisk_walk', cadenceSpm: cadence };
    }
    if (cadence >= 88) {
      return { activity: 'walk', cadenceSpm: cadence };
    }
    return { activity: 'slow_walk', cadenceSpm: cadence };
  }

  private advanceGaitStateMachine(
    peakTs: number,
    gapMs: number,
    peakToValley: number
  ): GaitStepBatch | null {
    // 首次候选或距上次间隔超出慢走下限（> 1150ms）：重启待验队列（单次晃动不会计步）
    if (this.state === 'idle' || gapMs === 0 || gapMs > this.MAX_STEP_MS) {
      this.state = 'probation';
      this.probationCount = 1;
      this.recentIntervals = [];
      this.recentAmps = [peakToValley];
      this.lastCandidateTs = peakTs;
      return null;
    }

    // 间隔落在合法步频窗口 [260ms, 1150ms]
    if (this.state === 'probation') {
      // 校验步态节律稳定性（真实步行/慢走/快走/奔跑的相邻步间隔均匀，随机晃动手机间隔杂乱）
      if (this.recentIntervals.length >= 1) {
        const lastGap = this.recentIntervals[this.recentIntervals.length - 1];
        const ratio = Math.max(gapMs, lastGap) / Math.max(1, Math.min(gapMs, lastGap));
        if (ratio > 1.58) {
          // 节奏突变说明只是无规律晃动，重置待验计数为当前一步
          this.probationCount = 1;
          this.recentIntervals = [];
          this.recentAmps = [peakToValley];
          this.lastCandidateTs = peakTs;
          return null;
        }
      }

      this.recentIntervals.push(gapMs);
      this.recentAmps.push(peakToValley);
      this.probationCount += 1;
      this.lastCandidateTs = peakTs;

      if (this.probationCount >= this.CONFIRM_STEPS) {
        // 核验全部待验间隔的变异系数（CV <= 0.30）、振幅稳定性（max/min <= 2.5）与平均振幅合理性
        const meanGap =
          this.recentIntervals.reduce((a, b) => a + b, 0) / this.recentIntervals.length;
        const variance =
          this.recentIntervals.reduce((acc, g) => acc + (g - meanGap) * (g - meanGap), 0) /
          this.recentIntervals.length;
        const cv = Math.sqrt(variance) / Math.max(1, meanGap);
        const meanAmp = this.recentAmps.reduce((a, b) => a + b, 0) / this.recentAmps.length;
        const minAmp = Math.min(...this.recentAmps);
        const maxAmp = Math.max(...this.recentAmps);
        const ampRatioOk = minAmp > 0 && maxAmp / minAmp <= 2.5;

        if (cv <= 0.30 && ampRatioOk && meanAmp >= 1.75) {
          this.state = 'active';
          const classified = this.classifyGait(meanGap, meanAmp);
          this.currentActivity = classified.activity;
          this.currentCadence = classified.cadenceSpm;
          const confirmed = this.probationCount;
          this.probationCount = 0;
          return {
            deltaSteps: confirmed,
            activity: classified.activity,
            cadenceSpm: classified.cadenceSpm,
          };
        } else {
          // 节奏不稳，滚动窗口继续观察
          this.recentIntervals.shift();
          this.recentAmps.shift();
          this.probationCount = this.recentIntervals.length + 1;
          return null;
        }
      }
      return null;
    }

    // ACTIVE 状态：已处于真实行走/跑步中，实时逐步行进计步
    this.recentIntervals.push(gapMs);
    if (this.recentIntervals.length > 6) this.recentIntervals.shift();
    this.recentAmps.push(peakToValley);
    if (this.recentAmps.length > 6) this.recentAmps.shift();
    this.lastCandidateTs = peakTs;

    const meanGap = this.recentIntervals.reduce((a, b) => a + b, 0) / this.recentIntervals.length;
    const meanAmp = this.recentAmps.reduce((a, b) => a + b, 0) / this.recentAmps.length;
    const classified = this.classifyGait(meanGap, meanAmp);
    this.currentActivity = classified.activity;
    this.currentCadence = classified.cadenceSpm;

    return {
      deltaSteps: 1,
      activity: classified.activity,
      cadenceSpm: classified.cadenceSpm,
    };
  }
}

interface GenericSensorLike {
  x: number | null;
  y: number | null;
  z: number | null;
  start: () => void;
  stop: () => void;
  addEventListener: (ev: string, cb: () => void) => void;
  removeEventListener: (ev: string, cb: () => void) => void;
}

/**
 * 启动实时计步引擎：
 * 1. 若运行在 Capacitor Android/iOS 原生 App 内，直连硬件计步协处理器（Android TYPE_STEP_COUNTER + 前台服务 / iOS CMPedometer）：
 *    - 退出到后台、锁屏、甚至彻底关闭应用后硬件协处理器持续计步；
 *    - 切回前台或重新打开应用时自动同步并补齐期间所有步数；
 *    - 页面卸载/关闭 WebView 不会停止后台硬件服务，仅用户主动点击“关闭”时停用。
 * 2. 若运行在纯浏览器 / PWA：
 *    - 优先使用 Generic Sensor API (Accelerometer 50Hz)，异常或无数据时自动降级 DeviceMotionEvent；
 *    - 切回前台（visibilitychange / pageshow / focus）自动重建被浏览器挂起的传感器并恢复 Wake Lock；
 *    - 退后台/关闭前触发 onBeforeHide 同步持久化步数，卸载不清除“默认开启”偏好，下次打开自动续接。
 */
export async function startRealtimePedometer(
  onStep: (deltaSteps: number, telemetry: PedometerTelemetry) => void,
  onError?: (msg: string) => void,
  onTelemetry?: (telemetry: PedometerTelemetry) => void,
  options?: PedometerLifecycleOptions
): Promise<PedometerController | null> {
  const support = checkPedometerSupport();
  if (support === 'unsupported') {
    onError?.('当前设备或浏览器不支持运动加速度传感器');
    return null;
  }
  if (support === 'needs_https') {
    onError?.('当前设备需在 HTTPS 安全网址下才能使用计步传感器');
    return null;
  }

  // 0. 优先走原生硬件协处理器桥接（Capacitor Android/iOS 或自定义原生壳）
  const nativeBridge = resolveNativePedometerBridge();
  if (nativeBridge) {
    setSavedPedometerEnabled(true);
    let stopped = false;
    let wasHidden = false;
    let activeMode: PedometerSensorMode = nativeBridge.sensorMode;
    let lastActivity: GaitActivityType = 'idle';
    let lastCadenceSpm = 0;
    let lastSyncAt = 0;
    let inFlightSync: Promise<void> | null = null;
    let pendingForcedSync = false;

    const buildNativeTelemetry = (warning?: string | null): PedometerTelemetry => ({
      activity: lastActivity,
      cadenceSpm: lastCadenceSpm,
      isOffline: typeof navigator !== 'undefined' ? !navigator.onLine : false,
      sensorMode: activeMode,
      wakeLockActive: false,
      backgroundCapable: true,
      sensorWarning: warning ?? null,
    });

    const applySyncResult = (res: NativeStepSyncResult | null | undefined) => {
      if (!res || stopped) return;
      if (res.sensorMode) activeMode = res.sensorMode;
      if (res.permissionState === 'denied') {
        onError?.('当前设备未获得运动传感器授权，请在系统设置中允许访问身体活动数据');
        return;
      }
      if (res.dailySteps && Object.keys(res.dailySteps).length > 0) {
        options?.onDailyStepsSync?.(res.dailySteps);
      }
      onTelemetry?.(buildNativeTelemetry());
    };

    const runSync = async (force = false): Promise<void> => {
      if (stopped || typeof nativeBridge.sync !== 'function') return;
      if (inFlightSync) {
        if (force) pendingForcedSync = true;
        return inFlightSync;
      }
      const now = Date.now();
      if (!force && now - lastSyncAt < 800) return;
      lastSyncAt = now;
      inFlightSync = (async () => {
        try {
          const res = await nativeBridge.sync?.();
          applySyncResult(res);
        } catch {
          // 静默忽略单次同步异常，下次恢复重试
        } finally {
          inFlightSync = null;
          if (pendingForcedSync && !stopped) {
            pendingForcedSync = false;
            void runSync(true);
          }
        }
      })();
      return inFlightSync;
    };

    let detachNativeListener: (() => void) | undefined;
    try {
      const started = await nativeBridge.start((ev) => {
        if (stopped) return;
        if (ev.activity) lastActivity = ev.activity;
        if (typeof ev.cadenceSpm === 'number') lastCadenceSpm = ev.cadenceSpm;

        const tel = buildNativeTelemetry();
        if (ev.dailySteps && Object.keys(ev.dailySteps).length > 0) {
          options?.onDailyStepsSync?.(ev.dailySteps);
          onTelemetry?.(tel);
        } else if (ev.date && typeof ev.todaySteps === 'number' && ev.todaySteps > 0) {
          options?.onDailyStepsSync?.({ [ev.date]: ev.todaySteps });
          onTelemetry?.(tel);
        } else if (typeof ev.delta === 'number' && ev.delta > 0) {
          onStep(ev.delta, tel);
          onTelemetry?.(tel);
        } else {
          onTelemetry?.(tel);
        }
      });
      detachNativeListener = started.detach;
      if (started.syncResult) {
        applySyncResult(started.syncResult);
      } else {
        await runSync(true);
      }
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : '启动原生硬件计步失败，请检查系统运动与健身权限';
      onError?.(msg);
      return null;
    }

    onTelemetry?.(buildNativeTelemetry());

    const onVisibility = () => {
      if (stopped) return;
      if (document.visibilityState === 'hidden') {
        wasHidden = true;
        options?.onBeforeHide?.();
      } else if (document.visibilityState === 'visible') {
        // 从后台返回前台时必须强制同步一次，绝不被紧邻的 focus 节流吞掉
        const shouldForce = wasHidden;
        wasHidden = false;
        void runSync(shouldForce);
      }
    };
    const onPageHide = () => {
      if (stopped) return;
      wasHidden = true;
      options?.onBeforeHide?.();
    };
    const onPageShow = (ev?: PageTransitionEvent) => {
      if (stopped) return;
      const shouldForce = Boolean(ev?.persisted) || wasHidden;
      wasHidden = false;
      void runSync(shouldForce);
    };
    const onFocus = () => {
      if (stopped) return;
      const shouldForce = wasHidden;
      wasHidden = false;
      void runSync(shouldForce);
    };
    const onNativeResume = () => {
      if (stopped) return;
      wasHidden = false;
      void runSync(true);
    };
    const onNet = () => {
      if (!stopped) onTelemetry?.(buildNativeTelemetry());
    };

    document.addEventListener('visibilitychange', onVisibility);
    document.addEventListener('resume', onNativeResume);
    window.addEventListener('pagehide', onPageHide);
    window.addEventListener('pageshow', onPageShow);
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onNet);
    window.addEventListener('offline', onNet);

    // 前台低频对账心跳（每 30 秒），兜底某些机型亮屏后未派发 visibilitychange 的硬件增量同步
    const nativeHeartbeatTimer = window.setInterval(() => {
      if (!stopped && document.visibilityState === 'visible') {
        void runSync(false);
      }
    }, 30_000);

    return {
      syncNow: async () => {
        await runSync(true);
      },
      calibrateToday: async (steps: number) => {
        if (stopped || typeof nativeBridge.calibrateTodaySteps !== 'function') return;
        try {
          await nativeBridge.calibrateTodaySteps(Math.max(0, Math.round(steps)));
        } catch {
          // ignore
        }
      },
      addCompensatedSteps: async (delta: number) => {
        if (stopped || typeof nativeBridge.addCompensatedSteps !== 'function') return;
        const clean = Math.max(0, Math.round(delta));
        if (clean <= 0) return;
        try {
          await nativeBridge.addCompensatedSteps(clean);
        } catch {
          // ignore
        }
      },
      stop: (_stopOpts?: PedometerStopOptions) => {
        stopped = true;
        window.clearInterval(nativeHeartbeatTimer);
        document.removeEventListener('visibilitychange', onVisibility);
        document.removeEventListener('resume', onNativeResume);
        window.removeEventListener('pagehide', onPageHide);
        window.removeEventListener('pageshow', onPageShow);
        window.removeEventListener('focus', onFocus);
        window.removeEventListener('online', onNet);
        window.removeEventListener('offline', onNet);
        detachNativeListener?.();
      },
    };
  }

  // 1. iOS Safari/PWA 13+ 显式请求运动传感器权限
  const DME = DeviceMotionEvent as unknown as {
    requestPermission?: () => Promise<'granted' | 'denied'>;
  };
  if (typeof DME.requestPermission === 'function') {
    try {
      const perm = await DME.requestPermission();
      if (perm !== 'granted') {
        onError?.('当前设备未获得运动传感器授权，请在浏览器设置中允许访问');
        return null;
      }
    } catch {
      onError?.('当前设备请求运动传感器权限失败');
      return null;
    }
  }

  const detector = new BiomechanicalStepDetector();
  const probeTimeoutMs = options?.probeTimeoutMs ?? 2800;
  let stopped = false;
  let receivedAnyEvent = false;
  let lastEventAtMs = 0;
  let wasHidden = false;
  let sensorMode: PedometerSensorMode = 'devicemotion';
  let sensorWarning: string | null = null;
  let wakeLockSentinel: {
    release: () => Promise<void>;
    addEventListener?: (ev: string, cb: () => void) => void;
  } | null = null;
  let lastTelPush = 0;
  let lastStallRecoveryAtMs = 0;

  let accelSensor: GenericSensorLike | null = null;
  let accelReadingHandler: (() => void) | null = null;
  let accelErrorHandler: (() => void) | null = null;
  let usingGenericSensor = false;
  let motionAttached = false;
  let probeTimer: number | null = null;
  let fallbackProbeTimer: number | null = null;

  const pushTelemetry = (force = false) => {
    if (stopped) return;
    const now = performance.now();
    if (!force && now - lastTelPush < 800) return;
    lastTelPush = now;
    const st = detector.getStatus();
    onTelemetry?.({
      activity: st.activity,
      cadenceSpm: st.cadenceSpm,
      isOffline: typeof navigator !== 'undefined' ? !navigator.onLine : false,
      sensorMode,
      wakeLockActive: Boolean(wakeLockSentinel),
      backgroundCapable: false,
      sensorWarning,
    });
  };

  const clearProbeTimers = () => {
    if (probeTimer !== null) {
      window.clearTimeout(probeTimer);
      probeTimer = null;
    }
    if (fallbackProbeTimer !== null) {
      window.clearTimeout(fallbackProbeTimer);
      fallbackProbeTimer = null;
    }
  };

  // 前台保活：在支持的手机浏览器上请求 Screen Wake Lock，避免亮屏期间过快息屏中断传感器
  const requestWakeLock = async () => {
    try {
      const nav = navigator as unknown as {
        wakeLock?: {
          request: (type: 'screen') => Promise<{
            release: () => Promise<void>;
            addEventListener?: (ev: string, cb: () => void) => void;
          }>;
        };
      };
      if (nav.wakeLock && document.visibilityState === 'visible' && !stopped) {
        if (wakeLockSentinel) {
          void wakeLockSentinel.release().catch(() => {});
          wakeLockSentinel = null;
        }
        const sentinel = await nav.wakeLock.request('screen');
        if (stopped) {
          void sentinel.release().catch(() => {});
          return;
        }
        wakeLockSentinel = sentinel;
        sentinel.addEventListener?.('release', () => {
          if (wakeLockSentinel === sentinel) {
            wakeLockSentinel = null;
            pushTelemetry(true);
          }
        });
        pushTelemetry(true);
      }
    } catch {
      wakeLockSentinel = null;
    }
  };

  const emitIfStepped = (batch: GaitStepBatch | null) => {
    if (sensorWarning) {
      sensorWarning = null;
      pushTelemetry(true);
    }
    if (batch && batch.deltaSteps > 0) {
      const tel: PedometerTelemetry = {
        activity: batch.activity,
        cadenceSpm: batch.cadenceSpm,
        isOffline: typeof navigator !== 'undefined' ? !navigator.onLine : false,
        sensorMode,
        wakeLockActive: Boolean(wakeLockSentinel),
        backgroundCapable: false,
        sensorWarning: null,
      };
      onStep(batch.deltaSteps, tel);
      onTelemetry?.(tel);
    } else {
      pushTelemetry(false);
    }
  };

  // DeviceMotionEvent 通用运动学监听器（支持带陀螺仪角速度防误触过滤）
  const motionHandler = (ev: DeviceMotionEvent) => {
    if (stopped) return;
    const withG = ev.accelerationIncludingGravity;
    const linear = ev.acceleration;
    const rot = ev.rotationRate;
    const rotDegPerSec =
      rot &&
      typeof rot.alpha === 'number' &&
      typeof rot.beta === 'number' &&
      typeof rot.gamma === 'number'
        ? Math.hypot(rot.alpha, rot.beta, rot.gamma)
        : undefined;

    if (
      withG &&
      typeof withG.x === 'number' &&
      typeof withG.y === 'number' &&
      typeof withG.z === 'number'
    ) {
      receivedAnyEvent = true;
      lastEventAtMs = performance.now();
      const batch = detector.processSample({
        tMs: lastEventAtMs,
        ax: withG.x,
        ay: withG.y,
        az: withG.z,
        isLinear: false,
        rotDegPerSec,
      });
      emitIfStepped(batch);
    } else if (
      linear &&
      typeof linear.x === 'number' &&
      typeof linear.y === 'number' &&
      typeof linear.z === 'number'
    ) {
      receivedAnyEvent = true;
      lastEventAtMs = performance.now();
      const batch = detector.processSample({
        tMs: lastEventAtMs,
        ax: linear.x,
        ay: linear.y,
        az: linear.z,
        isLinear: true,
        rotDegPerSec,
      });
      emitIfStepped(batch);
    }
  };

  const detachWebSensors = () => {
    clearProbeTimers();
    if (motionAttached) {
      window.removeEventListener('devicemotion', motionHandler);
      motionAttached = false;
    }
    if (accelSensor) {
      try {
        if (accelReadingHandler) accelSensor.removeEventListener('reading', accelReadingHandler);
        if (accelErrorHandler) accelSensor.removeEventListener('error', accelErrorHandler);
        accelSensor.stop();
      } catch {
        // ignore
      }
      accelSensor = null;
      accelReadingHandler = null;
      accelErrorHandler = null;
    }
    usingGenericSensor = false;
  };

  const attachDeviceMotionFallback = () => {
    if (stopped) return;
    if (accelSensor) {
      try {
        if (accelReadingHandler) accelSensor.removeEventListener('reading', accelReadingHandler);
        if (accelErrorHandler) accelSensor.removeEventListener('error', accelErrorHandler);
        accelSensor.stop();
      } catch {
        // ignore
      }
      accelSensor = null;
      accelReadingHandler = null;
      accelErrorHandler = null;
    }
    usingGenericSensor = false;
    sensorMode = 'devicemotion';
    if (!motionAttached) {
      window.addEventListener('devicemotion', motionHandler);
      motionAttached = true;
    }
    pushTelemetry(true);
  };

  const attachWebSensor = () => {
    if (stopped) return;
    detachWebSensors();
    receivedAnyEvent = false;
    sensorWarning = null;

    const AccelCtor = (
      window as unknown as {
        Accelerometer?: new (opts: { frequency: number }) => GenericSensorLike;
      }
    ).Accelerometer;

    if (typeof AccelCtor === 'function') {
      try {
        const sensor = new AccelCtor({ frequency: 50 });
        const onReading = () => {
          if (stopped) return;
          if (
            typeof sensor.x !== 'number' ||
            typeof sensor.y !== 'number' ||
            typeof sensor.z !== 'number'
          ) {
            return;
          }
          receivedAnyEvent = true;
          lastEventAtMs = performance.now();
          const batch = detector.processSample({
            tMs: lastEventAtMs,
            ax: sensor.x,
            ay: sensor.y,
            az: sensor.z,
            isLinear: false,
          });
          emitIfStepped(batch);
        };
        const onSensorError = () => {
          if (usingGenericSensor && !receivedAnyEvent) {
            attachDeviceMotionFallback();
          }
        };
        sensor.addEventListener('reading', onReading);
        sensor.addEventListener('error', onSensorError);
        sensor.start();
        accelSensor = sensor;
        accelReadingHandler = onReading;
        accelErrorHandler = onSensorError;
        usingGenericSensor = true;
        sensorMode = 'generic_sensor';
      } catch {
        attachDeviceMotionFallback();
      }
    } else {
      attachDeviceMotionFallback();
    }

    pushTelemetry(true);

    // 探针检测：若 Generic Sensor 无事件则无感降级 DeviceMotion；若仍无数据仅报非致命提示，绝不关掉监听
    probeTimer = window.setTimeout(() => {
      if (!receivedAnyEvent && !stopped) {
        if (usingGenericSensor) {
          attachDeviceMotionFallback();
          fallbackProbeTimer = window.setTimeout(() => {
            if (!receivedAnyEvent && !stopped) {
              sensorWarning = '当前设备暂未检测到运动传感器数据';
              pushTelemetry(true);
            }
          }, probeTimeoutMs);
        } else {
          sensorWarning = '当前设备暂未检测到运动传感器数据';
          pushTelemetry(true);
        }
      }
    }, probeTimeoutMs);
  };

  const recoverWebSensor = () => {
    if (stopped) return;
    detector.resetTransientGait();
    void requestWakeLock();
    attachWebSensor();
  };

  const onVisibilityChange = () => {
    if (stopped) return;
    if (document.visibilityState === 'hidden') {
      wasHidden = true;
      detector.resetTransientGait();
      options?.onBeforeHide?.();
    } else if (document.visibilityState === 'visible') {
      if (wasHidden) {
        wasHidden = false;
        recoverWebSensor();
      } else {
        void requestWakeLock();
      }
    }
  };

  const onPageHide = () => {
    if (stopped) return;
    wasHidden = true;
    detector.resetTransientGait();
    options?.onBeforeHide?.();
  };

  const onPageShow = (ev: PageTransitionEvent) => {
    if (stopped) return;
    if (ev?.persisted || wasHidden) {
      wasHidden = false;
      recoverWebSensor();
    }
  };

  const onFocus = () => {
    if (stopped) return;
    void requestWakeLock();
    if (wasHidden) {
      wasHidden = false;
      recoverWebSensor();
      return;
    }
    // 若此前有传感器事件但切回后停滞 > 3.5 秒，主动重建传感器监听
    if (lastEventAtMs > 0 && performance.now() - lastEventAtMs > 3500) {
      recoverWebSensor();
    }
  };

  const onNetChange = () => pushTelemetry(true);

  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('pagehide', onPageHide);
  window.addEventListener('pageshow', onPageShow);
  window.addEventListener('focus', onFocus);
  window.addEventListener('online', onNetChange);
  window.addEventListener('offline', onNetChange);

  setSavedPedometerEnabled(true);
  void requestWakeLock();
  attachWebSensor();

  // 空闲归零状态心跳 + 前台传感器静默停滞看门狗（避免锁屏/遮罩后未触发 visibilitychange 导致传感器永久僵死）
  const idleCheckTimer = window.setInterval(() => {
    if (stopped) return;
    if (
      document.visibilityState === 'visible' &&
      receivedAnyEvent &&
      lastEventAtMs > 0
    ) {
      const nowPerf = performance.now();
      if (nowPerf - lastEventAtMs > 5000 && nowPerf - lastStallRecoveryAtMs > 12_000) {
        lastStallRecoveryAtMs = nowPerf;
        recoverWebSensor();
        return;
      }
    }
    pushTelemetry(true);
  }, 1500);

  return {
    syncNow: async () => {
      if (stopped) return;
      if (document.visibilityState === 'visible') {
        recoverWebSensor();
      }
    },
    stop: (_stopOpts?: PedometerStopOptions) => {
      stopped = true;
      window.clearInterval(idleCheckTimer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
      window.removeEventListener('pageshow', onPageShow);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onNetChange);
      window.removeEventListener('offline', onNetChange);
      detachWebSensors();
      if (wakeLockSentinel) {
        void wakeLockSentinel.release().catch(() => {});
        wakeLockSentinel = null;
      }
    },
  };
}

/**
 * 按 5 国最新身体活动指南与年龄段给出每日推荐步数
 */
export function getRecommendedDailySteps(countryCode: CountryCode, age = 25): {
  target: number;
  guideLabel: string;
} {
  const safeAge = Math.max(1, age || 25);
  if (safeAge <= 3) return { target: 3000, guideLabel: '幼儿期轻度自由活动参考' };
  if (safeAge <= 6) return { target: 6000, guideLabel: '学龄前每日活跃步数参考' };
  if (safeAge <= 17) return { target: 10000, guideLabel: '青少年每日中高强度活动参考' };
  if (safeAge >= 65) {
    return {
      target: countryCode === 'CN' ? 5000 : 6000,
      guideLabel:
        countryCode === 'JP'
          ? '健康日本21（第三次）老年推荐'
          : countryCode === 'CN'
            ? '中国老年人身体活动参考'
            : '老年期温和健走参考',
    };
  }
  switch (countryCode) {
    case 'CN':
      return { target: 6000, guideLabel: '中国居民膳食指南 (2022) 每日主动 6000 步' };
    case 'JP':
      return { target: 8000, guideLabel: '健康日本21（第三次·2024）成人 8000 步' };
    case 'US':
      return { target: 8000, guideLabel: '美国 CDC / PAG 成人活力健走参考' };
    case 'GB':
      return { target: 7500, guideLabel: '英国 NHS 成人日常健走参考' };
    case 'KR':
      return { target: 7500, guideLabel: '韩国身体活动指南成人日常步数参考' };
  }
}

export function estimateStepDistanceKm(
  steps: number,
  heightCm?: number,
  calibratedStrideM?: number
): number {
  const validCalibrated =
    typeof calibratedStrideM === 'number' &&
    Number.isFinite(calibratedStrideM) &&
    calibratedStrideM >= 0.42 &&
    calibratedStrideM <= 1.35
      ? calibratedStrideM
      : undefined;
  const strideM = validCalibrated ?? Math.max(0.35, Math.min(0.9, (heightCm || 170) * 0.00415));
  return Math.round(((Math.max(0, steps) * strideM) / 1000) * 100) / 100;
}

export function estimateStepCalories(steps: number, weightKg?: number): number {
  const safeW = Math.max(10, weightKg || 65);
  return Math.round(Math.max(0, steps) * safeW * 0.00055);
}
