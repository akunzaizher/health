import type { CountryCode } from '../types/health';

export type GaitActivityType = 'idle' | 'slow_walk' | 'walk' | 'brisk_walk' | 'run';

export interface PedometerTelemetry {
  activity: GaitActivityType;
  cadenceSpm: number; // 实时步频（步/分钟）
  isOffline: boolean;
  sensorMode: 'generic_sensor' | 'devicemotion' | 'native_bridge';
  wakeLockActive: boolean;
}

export interface PedometerController {
  stop: () => void;
}

export type PedometerSupportState = 'supported' | 'needs_https' | 'unsupported';

const PEDOMETER_PREF_KEY = 'vitallite_pedometer_enabled_v2';

export function getSavedPedometerEnabled(): boolean {
  try {
    return window.localStorage.getItem(PEDOMETER_PREF_KEY) === '1';
  } catch {
    return false;
  }
}

export function setSavedPedometerEnabled(enabled: boolean): void {
  try {
    if (enabled) window.localStorage.setItem(PEDOMETER_PREF_KEY, '1');
    else window.localStorage.removeItem(PEDOMETER_PREF_KEY);
  } catch {
    // 忽略隐私模式存储受限
  }
}

export function checkPedometerSupport(): PedometerSupportState {
  if (typeof window === 'undefined') return 'unsupported';
  const hasNativeBridge = Boolean(
    (window as unknown as { __VITALLITE_NATIVE_PEDOMETER__?: unknown }).__VITALLITE_NATIVE_PEDOMETER__
  );
  if (hasNativeBridge) return 'supported';
  const hasMotion = 'DeviceMotionEvent' in window || 'Accelerometer' in window;
  if (!hasMotion) return 'unsupported';
  if (!window.isSecureContext && window.location.hostname !== 'localhost') {
    return 'needs_https';
  }
  return 'supported';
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
        this.lastValleyTs > 0 && peakTs - this.lastValleyTs <= 650 && valleyDepth <= -0.42;

      // 旋转伪脉冲抑制：若手机在原地剧烈翻转（> 260°/s）且垂直质心摆幅不够强劲，直接忽略
      const isPureWristTwist = this.smoothRot > 260 && peakToValley < 4.5;

      // 动态不应期：防止奔跑高冲击落地产生的二次谐波被误计为两步
      const avgGap =
        this.recentIntervals.length >= 2
          ? this.recentIntervals.reduce((a, b) => a + b, 0) / this.recentIntervals.length
          : 0;
      const dynamicMinGap =
        avgGap > 0 ? Math.max(this.MIN_STEP_MS, Math.min(420, avgGap * 0.56)) : this.MIN_STEP_MS;

      const gap = this.lastCandidateTs > 0 ? peakTs - this.lastCandidateTs : 0;

      // 双相波峰-波谷摆幅门限（慢走 >= 1.65 m/s^2，正常步态 >= 2.0，活跃态略微放宽避免慢步漏计）
      const minP2V = this.state === 'active' ? 1.55 : 1.75;
      const validPeakShape =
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
        if (ratio > 1.72) {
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
        // 核验全部待验间隔的变异系数（CV <= 0.36）与平均振幅合理性
        const meanGap =
          this.recentIntervals.reduce((a, b) => a + b, 0) / this.recentIntervals.length;
        const variance =
          this.recentIntervals.reduce((acc, g) => acc + (g - meanGap) * (g - meanGap), 0) /
          this.recentIntervals.length;
        const cv = Math.sqrt(variance) / Math.max(1, meanGap);
        const meanAmp = this.recentAmps.reduce((a, b) => a + b, 0) / this.recentAmps.length;

        if (cv <= 0.36 && meanAmp >= 1.75) {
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

interface NativePedometerBridge {
  start: (onStepsDelta: (delta: number) => void) => void;
  stop: () => void;
}

/**
 * 启动基于人体运动学的实时步态计步器：
 * - 优先使用原生桥接（若未来封装为 Capacitor/原生壳可直连硬件协处理器后台计步）；
 * - 其次使用 Generic Sensor API (Accelerometer 50Hz) 或 DeviceMotionEvent；
 * - 全程本地计算，断网/离线 100% 可用；前台开启期间可选申请 Wake Lock 防自动休眠；
 * - 连续 5 步规律步行/快走/慢走/奔跑确认后才输出步数，彻底消除轻微晃动手机误计步。
 */
export async function startRealtimePedometer(
  onStep: (deltaSteps: number, telemetry: PedometerTelemetry) => void,
  onError?: (msg: string) => void,
  onTelemetry?: (telemetry: PedometerTelemetry) => void
): Promise<PedometerController | null> {
  const support = checkPedometerSupport();
  if (support === 'unsupported') {
    onError?.('当前设备或浏览器不支持运动加速度传感器');
    return null;
  }
  if (support === 'needs_https') {
    onError?.(
      '手机浏览器仅在 HTTPS 安全网址下允许调用计步传感器，请通过 HTTPS 访问（或离线打开已安装的 PWA）'
    );
    return null;
  }

  // 0. 若运行在支持原生硬件计步桥接的容器（如 Capacitor Android/iOS 原生壳），直连系统硬件步数协处理器
  const nativeBridge = (
    window as unknown as { __VITALLITE_NATIVE_PEDOMETER__?: NativePedometerBridge }
  ).__VITALLITE_NATIVE_PEDOMETER__;
  if (nativeBridge && typeof nativeBridge.start === 'function') {
    setSavedPedometerEnabled(true);
    const baseTel: PedometerTelemetry = {
      activity: 'walk',
      cadenceSpm: 0,
      isOffline: !navigator.onLine,
      sensorMode: 'native_bridge',
      wakeLockActive: false,
    };
    onTelemetry?.(baseTel);
    nativeBridge.start((delta) => {
      if (delta > 0) {
        onStep(delta, { ...baseTel, isOffline: !navigator.onLine });
      }
    });
    return {
      stop: () => {
        setSavedPedometerEnabled(false);
        nativeBridge.stop();
      },
    };
  }

  // iOS 13+ 显式请求运动传感器权限
  const DME = DeviceMotionEvent as unknown as {
    requestPermission?: () => Promise<'granted' | 'denied'>;
  };
  if (typeof DME.requestPermission === 'function') {
    try {
      const perm = await DME.requestPermission();
      if (perm !== 'granted') {
        onError?.('未获得手机运动传感器授权，请在浏览器设置中允许动作与方向访问');
        return null;
      }
    } catch {
      onError?.('请求运动传感器权限失败，请重试');
      return null;
    }
  }

  const detector = new BiomechanicalStepDetector();
  let stopped = false;
  let receivedAnyEvent = false;
  let sensorMode: PedometerTelemetry['sensorMode'] = 'devicemotion';
  let wakeLockSentinel: { release: () => Promise<void> } | null = null;
  let lastTelPush = 0;

  const pushTelemetry = (force = false) => {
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
    });
  };

  // 前台保活：在支持的手机浏览器上请求 Screen Wake Lock，避免锁屏立刻中断传感器
  const requestWakeLock = async () => {
    try {
      const nav = navigator as unknown as {
        wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
      };
      if (nav.wakeLock && document.visibilityState === 'visible' && !stopped) {
        wakeLockSentinel = await nav.wakeLock.request('screen');
        pushTelemetry(true);
      }
    } catch {
      wakeLockSentinel = null;
    }
  };
  void requestWakeLock();

  const onVisibilityChange = () => {
    if (document.visibilityState === 'visible' && !stopped) {
      void requestWakeLock();
    }
  };
  const onNetChange = () => pushTelemetry(true);
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('online', onNetChange);
  window.addEventListener('offline', onNetChange);

  let accelSensor: GenericSensorLike | null = null;
  let usingGenericSensor = false;

  const emitIfStepped = (batch: GaitStepBatch | null) => {
    if (batch && batch.deltaSteps > 0) {
      const tel: PedometerTelemetry = {
        activity: batch.activity,
        cadenceSpm: batch.cadenceSpm,
        isOffline: typeof navigator !== 'undefined' ? !navigator.onLine : false,
        sensorMode,
        wakeLockActive: Boolean(wakeLockSentinel),
      };
      onStep(batch.deltaSteps, tel);
      onTelemetry?.(tel);
    } else {
      pushTelemetry(false);
    }
  };

  // 优先尝试 Generic Sensor API（Android Chrome HTTPS 下 50Hz 稳定采样，抗掉帧）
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
        const batch = detector.processSample({
          tMs: performance.now(),
          ax: sensor.x,
          ay: sensor.y,
          az: sensor.z,
          isLinear: false,
        });
        emitIfStepped(batch);
      };
      sensor.addEventListener('reading', onReading);
      sensor.addEventListener('error', () => {
        // 自动无感降级到 DeviceMotionEvent
        if (usingGenericSensor && !receivedAnyEvent) {
          usingGenericSensor = false;
          sensorMode = 'devicemotion';
          window.addEventListener('devicemotion', motionHandler);
        }
      });
      sensor.start();
      accelSensor = sensor;
      usingGenericSensor = true;
      sensorMode = 'generic_sensor';
    } catch {
      usingGenericSensor = false;
      sensorMode = 'devicemotion';
    }
  }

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
      const batch = detector.processSample({
        tMs: performance.now(),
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
      const batch = detector.processSample({
        tMs: performance.now(),
        ax: linear.x,
        ay: linear.y,
        az: linear.z,
        isLinear: true,
        rotDegPerSec,
      });
      emitIfStepped(batch);
    }
  };

  if (!usingGenericSensor) {
    window.addEventListener('devicemotion', motionHandler);
  }

  setSavedPedometerEnabled(true);
  pushTelemetry(true);

  const probeTimer = window.setTimeout(() => {
    if (!receivedAnyEvent && !stopped) {
      if (usingGenericSensor) {
        try {
          accelSensor?.stop();
        } catch {
          // ignore
        }
        usingGenericSensor = false;
        sensorMode = 'devicemotion';
        window.addEventListener('devicemotion', motionHandler);
        window.setTimeout(() => {
          if (!receivedAnyEvent && !stopped) {
            onError?.('暂未检测到传感器数据（桌面端无加速度计，或浏览器限制了传感器权限）');
          }
        }, 2500);
      } else {
        onError?.('暂未检测到传感器数据（桌面端无加速度计，或浏览器限制了传感器权限）');
      }
    }
  }, 2800);

  // 空闲归零状态心跳（停步 2 秒后更新 UI 步态显示回“待机”）
  const idleCheckTimer = window.setInterval(() => {
    if (!stopped) pushTelemetry(true);
  }, 1500);

  return {
    stop: () => {
      stopped = true;
      setSavedPedometerEnabled(false);
      window.clearTimeout(probeTimer);
      window.clearInterval(idleCheckTimer);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('online', onNetChange);
      window.removeEventListener('offline', onNetChange);
      window.removeEventListener('devicemotion', motionHandler);
      if (accelSensor) {
        try {
          accelSensor.stop();
        } catch {
          // ignore
        }
        accelSensor = null;
      }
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

export function estimateStepDistanceKm(steps: number, heightCm: number): number {
  const strideM = Math.max(0.35, Math.min(0.9, (heightCm || 170) * 0.00415));
  return Math.round(((Math.max(0, steps) * strideM) / 1000) * 100) / 100;
}

export function estimateStepCalories(steps: number, weightKg: number): number {
  const safeW = Math.max(10, weightKg || 65);
  return Math.round(Math.max(0, steps) * safeW * 0.00055);
}

export function parseWeChatStepText(raw: string): number | null {
  const cleaned = raw.replace(/[,，\s]/g, '');
  const match = cleaned.match(/(\d{1,6})/);
  if (!match) return null;
  const n = parseInt(match[1], 10);
  if (!Number.isFinite(n) || n < 0 || n > 200000) return null;
  return n;
}
