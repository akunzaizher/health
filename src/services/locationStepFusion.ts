export type FusionMotionMode = 'stationary' | 'walking' | 'running' | 'vehicle_suppressed';

export interface LocationFixSample {
  latitude: number;
  longitude: number;
  accuracyM: number;
  speedMps?: number;
  timestampMs: number;
  provider?: string;
}

export interface FusionStepFeedback {
  motionMode: FusionMotionMode;
  vehicleSuppressed: boolean;
  smoothedSpeedMps: number;
  accuracyM: number;
  compensatedDelta: number;
  strideUpdated: boolean;
  calibratedStrideM: number;
  calibrationSamples: number;
}

export interface FusionTelemetryState {
  motionMode: FusionMotionMode;
  vehicleSuppressed: boolean;
  smoothedSpeedMps: number;
  lastAccuracyM: number | null;
  calibratedStrideM: number;
  calibrationSamples: number;
}

const EARTH_RADIUS_M = 6_371_000;
const MIN_STRIDE_M = 0.42;
const MAX_STRIDE_M = 1.35;
const MAX_ACCEPTED_ACCURACY_M = 45;
const MAX_PLAUSIBLE_SPEED_MPS = 45;

export function haversineDistanceMeters(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(Math.max(0, 1 - a)));
  return EARTH_RADIUS_M * c;
}

export function estimateDefaultStrideM(heightCm?: number): number {
  const h =
    typeof heightCm === 'number' && Number.isFinite(heightCm) && heightCm >= 100
      ? heightCm
      : 170;
  return Math.max(MIN_STRIDE_M, Math.min(1.1, Math.round(h * 0.00415 * 1000) / 1000));
}

export interface KalmanUpdateResult {
  latitude: number;
  longitude: number;
  stepDistM: number;
  speedMps: number;
  accepted: boolean;
}

/**
 * 2D 位置卡尔曼滤波器（借鉴 maddevsio/mad-location-manager）：
 * - 丢弃精度 >45m 的劣质点与瞬时跳变速度 >45 m/s 的 GPS 飞点；
 * - 结合时间步长过程噪声与观测方差动态平滑坐标与速度。
 */
export class KalmanLocationFilter {
  private readonly qMps: number;
  private initialized = false;
  private lat = 0;
  private lon = 0;
  private variance = -1;
  private lastTimestampMs = 0;
  private smoothedSpeedMps = 0;

  constructor(qMps = 3.0) {
    this.qMps = qMps;
  }

  public reset(): void {
    this.initialized = false;
    this.lat = 0;
    this.lon = 0;
    this.variance = -1;
    this.lastTimestampMs = 0;
    this.smoothedSpeedMps = 0;
  }

  public update(fix: LocationFixSample): KalmanUpdateResult {
    const accuracy = Number.isFinite(fix.accuracyM) ? Math.max(1, fix.accuracyM) : 999;
    if (
      !Number.isFinite(fix.latitude) ||
      !Number.isFinite(fix.longitude) ||
      !Number.isFinite(fix.timestampMs) ||
      accuracy > MAX_ACCEPTED_ACCURACY_M
    ) {
      return {
        latitude: this.lat,
        longitude: this.lon,
        stepDistM: 0,
        speedMps: this.smoothedSpeedMps,
        accepted: false,
      };
    }

    if (!this.initialized) {
      this.initialized = true;
      this.lat = fix.latitude;
      this.lon = fix.longitude;
      this.variance = accuracy * accuracy;
      this.lastTimestampMs = fix.timestampMs;
      this.smoothedSpeedMps =
        typeof fix.speedMps === 'number' && Number.isFinite(fix.speedMps) && fix.speedMps >= 0
          ? Math.min(MAX_PLAUSIBLE_SPEED_MPS, fix.speedMps)
          : 0;
      return {
        latitude: this.lat,
        longitude: this.lon,
        stepDistM: 0,
        speedMps: this.smoothedSpeedMps,
        accepted: true,
      };
    }

    const dtMs = fix.timestampMs - this.lastTimestampMs;
    if (dtMs <= 0) {
      return {
        latitude: this.lat,
        longitude: this.lon,
        stepDistM: 0,
        speedMps: this.smoothedSpeedMps,
        accepted: false,
      };
    }
    const dtSec = dtMs / 1000;

    // 原始观测飞点保护
    const rawDist = haversineDistanceMeters(this.lat, this.lon, fix.latitude, fix.longitude);
    if (dtSec < 120 && rawDist / Math.max(0.2, dtSec) > MAX_PLAUSIBLE_SPEED_MPS) {
      return {
        latitude: this.lat,
        longitude: this.lon,
        stepDistM: 0,
        speedMps: this.smoothedSpeedMps,
        accepted: false,
      };
    }

    const prevLat = this.lat;
    const prevLon = this.lon;

    // 预测步
    this.variance += dtSec * this.qMps * this.qMps;

    // 更新步
    const safeAcc = Math.max(3, accuracy);
    const r = safeAcc * safeAcc;
    const k = this.variance / (this.variance + r);
    this.lat += k * (fix.latitude - this.lat);
    this.lon += k * (fix.longitude - this.lon);
    this.variance = (1 - k) * this.variance;
    this.lastTimestampMs = fix.timestampMs;

    const stepDistM = haversineDistanceMeters(prevLat, prevLon, this.lat, this.lon);
    const derivedSpeed = stepDistM / Math.max(0.2, dtSec);
    const rawSpeed =
      typeof fix.speedMps === 'number' &&
      Number.isFinite(fix.speedMps) &&
      fix.speedMps >= 0 &&
      fix.speedMps <= MAX_PLAUSIBLE_SPEED_MPS
        ? fix.speedMps * 0.6 + derivedSpeed * 0.4
        : derivedSpeed;

    this.smoothedSpeedMps = this.smoothedSpeedMps * 0.35 + rawSpeed * 0.65;

    return {
      latitude: this.lat,
      longitude: this.lon,
      stepDistM,
      speedMps: this.smoothedSpeedMps,
      accepted: true,
    };
  }
}

/**
 * GPS + 硬件计步多源融合引擎：
 * 1. 乘车/高速防误计门控（>= 4.8 m/s 持续 8s 屏蔽误计；<= 2.5 m/s 持续 6s 或 25s 超时解除）；
 * 2. 户外高精度步行动态步幅自校准（EMA 平滑，限制 0.42..1.35m）；
 * 3. 户外高精度匀速位移下的传感器漏步补正（上限 2.5 步/秒）。
 */
export class LocationStepFusionEngine {
  private readonly filter = new KalmanLocationFilter(3.0);
  private calibratedStrideM: number;
  private calibrationSamples: number;
  private motionMode: FusionMotionMode = 'stationary';
  private lastAccuracyM: number | null = null;

  // 乘车抑制状态机
  private vehicleSuppressed = false;
  private highSpeedSinceMs: number | null = null;
  private lastHighSpeedMs: number | null = null;
  private lowSpeedSinceMs: number | null = null;

  // 步幅校准与漏步补正滚动窗口
  private windowStartMs: number | null = null;
  private windowDistM = 0;
  private windowHwSteps = 0;

  constructor(options?: { heightCm?: number; initialStrideM?: number; initialSamples?: number }) {
    const validInit =
      typeof options?.initialStrideM === 'number' &&
      Number.isFinite(options.initialStrideM) &&
      options.initialStrideM >= MIN_STRIDE_M &&
      options.initialStrideM <= MAX_STRIDE_M
        ? options.initialStrideM
        : undefined;
    this.calibratedStrideM = validInit ?? estimateDefaultStrideM(options?.heightCm);
    this.calibrationSamples =
      typeof options?.initialSamples === 'number' &&
      Number.isFinite(options.initialSamples) &&
      options.initialSamples >= 0
        ? Math.floor(options.initialSamples)
        : 0;
  }

  public resetWindow(): void {
    this.windowStartMs = null;
    this.windowDistM = 0;
    this.windowHwSteps = 0;
  }

  public onHardwareStepDelta(
    delta: number,
    _timestampMs = Date.now()
  ): { acceptedDelta: number; suppressedDelta: number } {
    const clean = Math.max(0, Math.round(delta));
    if (clean === 0) return { acceptedDelta: 0, suppressedDelta: 0 };
    if (this.vehicleSuppressed) {
      return { acceptedDelta: 0, suppressedDelta: clean };
    }
    this.windowHwSteps += clean;
    return { acceptedDelta: clean, suppressedDelta: 0 };
  }

  public onLocationFix(fix: LocationFixSample): FusionStepFeedback {
    const prevMode = this.filter.update(fix);
    const accuracy = Number.isFinite(fix.accuracyM) ? Math.max(1, fix.accuracyM) : 999;
    this.lastAccuracyM = accuracy <= 200 ? Math.round(accuracy * 10) / 10 : this.lastAccuracyM;

    const nowMs = fix.timestampMs;
    const speedMps = prevMode.speedMps;

    // 超过 25s 未出现高速样本自动解除乘车抑制
    if (
      this.vehicleSuppressed &&
      this.lastHighSpeedMs !== null &&
      nowMs - this.lastHighSpeedMs > 25_000
    ) {
      this.vehicleSuppressed = false;
      this.highSpeedSinceMs = null;
      this.lowSpeedSinceMs = null;
      this.resetWindow();
    }

    if (prevMode.accepted) {
      // 1. 乘车/高速防误计门控（>= 4.5 m/s 持续 6s 屏蔽；<= 2.2 m/s 持续 5s 解除）
      if (accuracy <= 35 && speedMps >= 4.5) {
        this.lastHighSpeedMs = nowMs;
        this.lowSpeedSinceMs = null;
        if (this.highSpeedSinceMs === null) {
          this.highSpeedSinceMs = nowMs;
        }
        if (nowMs - this.highSpeedSinceMs >= 6000) {
          this.vehicleSuppressed = true;
          this.resetWindow();
        }
      } else if (speedMps <= 2.2) {
        this.highSpeedSinceMs = null;
        if (this.vehicleSuppressed) {
          if (this.lowSpeedSinceMs === null) {
            this.lowSpeedSinceMs = nowMs;
          } else if (nowMs - this.lowSpeedSinceMs >= 5000) {
            this.vehicleSuppressed = false;
            this.lowSpeedSinceMs = null;
            this.resetWindow();
          }
        }
      } else {
        // 中间速度段清空低速退出计时
        this.lowSpeedSinceMs = null;
      }

      // 分类运动状态
      if (this.vehicleSuppressed) {
        this.motionMode = 'vehicle_suppressed';
      } else if (speedMps >= 2.3) {
        this.motionMode = 'running';
      } else if (speedMps >= 0.6) {
        this.motionMode = 'walking';
      } else {
        this.motionMode = 'stationary';
      }
    }

    let strideUpdated = false;
    let compensatedDelta = 0;

    if (
      prevMode.accepted &&
      !this.vehicleSuppressed &&
      accuracy <= 15 &&
      speedMps >= 0.75 &&
      speedMps <= 4.3
    ) {
      if (this.windowStartMs === null) {
        this.windowStartMs = nowMs;
        this.windowDistM = 0;
        this.windowHwSteps = 0;
      } else {
        // 过滤室内静止 GPS 微漂移
        if (prevMode.stepDistM >= Math.max(1.5, accuracy * 0.35)) {
          this.windowDistM += prevMode.stepDistM;
        }
        const windowMs = nowMs - this.windowStartMs;

        // 2. 动态步幅自校准
        if (this.windowDistM >= 8 && this.windowHwSteps >= 10) {
          const sampleStride = this.windowDistM / this.windowHwSteps;
          if (sampleStride >= MIN_STRIDE_M && sampleStride <= MAX_STRIDE_M) {
            this.calibratedStrideM =
              Math.round((this.calibratedStrideM * 0.82 + sampleStride * 0.18) * 1000) / 1000;
            this.calibrationSamples += 1;
            strideUpdated = true;
            this.resetWindow();
            this.windowStartMs = nowMs;
          }
        } else if (
          // 3. 户外高精度匀速位移下的漏步补正（收紧至 <= 10m 精度）
          accuracy <= 10 &&
          speedMps >= 0.85 &&
          speedMps <= 3.8 &&
          windowMs >= 10_000 &&
          this.windowDistM >= 12
        ) {
          const expectedSteps = this.windowDistM / this.calibratedStrideM;
          if (this.windowHwSteps < expectedSteps * 0.45) {
            const windowSec = windowMs / 1000;
            const rawComp = Math.round((expectedSteps - this.windowHwSteps) * 0.75);
            const cap = Math.floor(windowSec * 2.5);
            compensatedDelta = Math.max(0, Math.min(cap, rawComp));
            this.resetWindow();
            this.windowStartMs = nowMs;
          } else if (windowMs >= 20_000) {
            // 超过 20s 无异常则滑动重置避免旧窗口堆积
            this.resetWindow();
            this.windowStartMs = nowMs;
          }
        }
      }
    } else if (prevMode.accepted && (speedMps < 0.45 || accuracy > 25)) {
      this.resetWindow();
    }

    return {
      motionMode: this.motionMode,
      vehicleSuppressed: this.vehicleSuppressed,
      smoothedSpeedMps: Math.round(speedMps * 100) / 100,
      accuracyM: this.lastAccuracyM ?? accuracy,
      compensatedDelta,
      strideUpdated,
      calibratedStrideM: this.calibratedStrideM,
      calibrationSamples: this.calibrationSamples,
    };
  }

  public getState(): FusionTelemetryState {
    return {
      motionMode: this.motionMode,
      vehicleSuppressed: this.vehicleSuppressed,
      smoothedSpeedMps: Math.round(this.filter.update({ latitude: NaN, longitude: NaN, accuracyM: 999, timestampMs: 0 }).speedMps * 100) / 100,
      lastAccuracyM: this.lastAccuracyM,
      calibratedStrideM: this.calibratedStrideM,
      calibrationSamples: this.calibrationSamples,
    };
  }
}
