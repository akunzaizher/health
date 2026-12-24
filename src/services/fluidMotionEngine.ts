import { clampVsyncDtSec } from './vsyncScheduler';

export interface FluidSpringState {
  /** 当前流体倾斜角度（度），向手机横滚倾角阻尼逼近 */
  tiltDeg: number;
  tiltVel: number;
  /** 当前流体水平晃动偏移（px），受摇晃加速度冲量驱动并回归 0 */
  shiftPx: number;
  shiftVel: number;
  /** 当前波峰振幅倍率（1.0 为平静海面，摇晃时瞬时升高） */
  sloshScale: number;
  sloshVel: number;
}

export interface FluidPostureParams {
  gammaDeg?: number;
  betaDeg?: number;
  ax?: number;
  ay?: number;
  az?: number;
  screenAngle?: number;
}

export interface FluidPostureResult {
  targetTiltDeg: number;
  uprightFactor: number;
}

export const INITIAL_FLUID_SPRING_STATE: FluidSpringState = {
  tiltDeg: 0,
  tiltVel: 0,
  shiftPx: 0,
  shiftVel: 0,
  sloshScale: 1,
  sloshVel: 0,
};

function clamp(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min === 0 ? 0 : (min + max) / 2;
  return v < min ? min : v > max ? max : v;
}

function sanitizeFinite(v: number, fallback = 0): number {
  return Number.isFinite(v) ? v : fallback;
}

/**
 * 纯函数姿态感知倾角计算：
 * - 当手机平放（仰卧/俯卧看屏幕、或桌面平置，|beta| 接近 0°/180° 或平面重力分量极小时），
 *   通过 smoothstep 衰减系数平滑收敛倾角至 0°，彻底避免万向节死锁与斜角切屏畸变；
 * - 直立握持时采用 sin(roll) 连续映射，消除 ±90° 边界跳变。
 */
export function computePostureAttenuatedTilt(params: FluidPostureParams): FluidPostureResult {
  const screenAngle =
    typeof params.screenAngle === 'number' && Number.isFinite(params.screenAngle)
      ? params.screenAngle
      : 0;
  const hasOrientation =
    typeof params.gammaDeg === 'number' && Number.isFinite(params.gammaDeg);
  const hasBeta = typeof params.betaDeg === 'number' && Number.isFinite(params.betaDeg);
  const hasAccel =
    typeof params.ax === 'number' &&
    Number.isFinite(params.ax) &&
    typeof params.ay === 'number' &&
    Number.isFinite(params.ay) &&
    typeof params.az === 'number' &&
    Number.isFinite(params.az);

  const isLandscape = screenAngle === 90 || screenAngle === -90 || screenAngle === 270;

  let uprightFromAccel: number | null = null;
  if (hasAccel) {
    const ax = params.ax as number;
    const ay = params.ay as number;
    const az = params.az as number;
    const norm = Math.hypot(ax, ay, az);
    if (norm > 1.5) {
      uprightFromAccel = Math.hypot(ax, ay) / norm;
    }
  }

  let uprightFromBeta: number | null = null;
  if (hasBeta) {
    const betaRad = ((params.betaDeg as number) * Math.PI) / 180;
    const gammaRad = hasOrientation ? ((params.gammaDeg as number) * Math.PI) / 180 : 0;
    if (isLandscape) {
      uprightFromBeta = Math.max(Math.abs(Math.sin(betaRad)), Math.abs(Math.sin(gammaRad)));
    } else {
      // 竖屏下 |sin(beta)| 在平放(0°)/仰卧举对脸(180°)时趋近 0，直立握持时趋近 1
      uprightFromBeta = Math.abs(Math.sin(betaRad));
    }
  }

  let uprightRaw = 1;
  if (uprightFromAccel !== null && uprightFromBeta !== null) {
    uprightRaw = Math.min(uprightFromAccel, uprightFromBeta);
  } else if (uprightFromAccel !== null) {
    uprightRaw = uprightFromAccel;
  } else if (uprightFromBeta !== null) {
    uprightRaw = uprightFromBeta;
  }

  // 平滑衰减窗口 [0.24, 0.76]：躺卧正对脸或平置桌面时归零，正常握持时自然满响应
  const u = clamp((uprightRaw - 0.24) / 0.52, 0, 1);
  const uprightFactor = u * u * (3 - 2 * u);

  if (uprightFactor <= 0.001) {
    return { targetTiltDeg: 0, uprightFactor: 0 };
  }

  let normalizedLateral = 0;
  if (hasOrientation) {
    let rawRollDeg = params.gammaDeg as number;
    if (screenAngle === 90 && hasBeta) {
      rawRollDeg = params.betaDeg as number;
    } else if ((screenAngle === -90 || screenAngle === 270) && hasBeta) {
      rawRollDeg = -(params.betaDeg as number);
    } else if (screenAngle === 180) {
      rawRollDeg = -(params.gammaDeg as number);
    }
    normalizedLateral = -Math.sin((rawRollDeg * Math.PI) / 180);
  } else if (hasAccel) {
    const ax = params.ax as number;
    const ay = params.ay as number;
    const az = params.az as number;
    const norm = Math.hypot(ax, ay, az);
    const inPlane = Math.max(0.35, Math.hypot(ax, ay) / Math.max(0.1, norm));
    if (screenAngle === 90) {
      normalizedLateral = -ay / Math.max(0.1, norm) / inPlane;
    } else if (screenAngle === -90 || screenAngle === 270) {
      normalizedLateral = ay / Math.max(0.1, norm) / inPlane;
    } else if (screenAngle === 180) {
      normalizedLateral = -ax / Math.max(0.1, norm) / inPlane;
    } else {
      normalizedLateral = ax / Math.max(0.1, norm) / inPlane;
    }
  }

  const targetTiltDeg = clamp(normalizedLateral * 11.5 * uprightFactor, -10.5, 10.5);
  return { targetTiltDeg, uprightFactor };
}

/**
 * 纯函数阻尼弹簧积分器，用于驱动全局液态流体倾斜与晃动物理效果。
 */
export function stepFluidSpring(
  state: FluidSpringState,
  targetTiltDeg: number,
  impulse: number,
  dtSec: number
): FluidSpringState {
  const dt = clamp(sanitizeFinite(dtSec, 0.016), 0.001, 0.05);
  const safeTargetTilt = clamp(sanitizeFinite(targetTiltDeg, 0), -14, 14);
  const safeImpulse = clamp(sanitizeFinite(impulse, 0), -25, 25);

  const curTilt = sanitizeFinite(state.tiltDeg, 0);
  const curTiltVel = sanitizeFinite(state.tiltVel, 0);
  const curShift = sanitizeFinite(state.shiftPx, 0);
  const curShiftVel = sanitizeFinite(state.shiftVel, 0);
  const curSlosh = clamp(sanitizeFinite(state.sloshScale, 1), 0.95, 2.2);
  const curSloshVel = sanitizeFinite(state.sloshVel, 0);

  // 更敏捷低延迟的液体主阻尼耦合参数：起振快、回落带有真实海水惯性余波
  const tiltStiffness = 56;
  const tiltDamping = 6.2;
  const tiltAccel = (safeTargetTilt - curTilt) * tiltStiffness - curTiltVel * tiltDamping;
  let nextTiltVel = curTiltVel + tiltAccel * dt + safeImpulse * 2.15;
  let nextTilt = curTilt + nextTiltVel * dt;
  if (nextTilt > 14) {
    nextTilt = 14;
    if (nextTiltVel > 0) nextTiltVel *= -0.32;
  } else if (nextTilt < -14) {
    nextTilt = -14;
    if (nextTiltVel < 0) nextTiltVel *= -0.32;
  }

  const shiftStiffness = 48;
  const shiftDamping = 4.6;
  const shiftAccel = -curShift * shiftStiffness - curShiftVel * shiftDamping;
  let nextShiftVel = curShiftVel + shiftAccel * dt + safeImpulse * 7.6;
  let nextShift = curShift + nextShiftVel * dt;
  if (nextShift > 22) {
    nextShift = 22;
    if (nextShiftVel > 0) nextShiftVel *= -0.35;
  } else if (nextShift < -22) {
    nextShift = -22;
    if (nextShiftVel < 0) nextShiftVel *= -0.35;
  }

  const sloshStiffness = 34;
  const sloshDamping = 4.5;
  const sloshAccel = (1 - curSlosh) * sloshStiffness - curSloshVel * sloshDamping;
  let nextSloshVel = curSloshVel + sloshAccel * dt + Math.abs(safeImpulse) * 0.34;
  let nextSlosh = curSlosh + nextSloshVel * dt;
  if (nextSlosh > 2.2) {
    nextSlosh = 2.2;
    if (nextSloshVel > 0) nextSloshVel *= -0.2;
  } else if (nextSlosh < 0.95) {
    nextSlosh = 0.95;
    if (nextSloshVel < 0) nextSloshVel = 0;
  }

  return {
    tiltDeg: nextTilt,
    tiltVel: nextTiltVel,
    shiftPx: nextShift,
    shiftVel: nextShiftVel,
    sloshScale: nextSlosh,
    sloshVel: nextSloshVel,
  };
}

class FluidMotionEngine {
  private refCount = 0;
  private rafId: number | null = null;
  private lastTs: number | null = null;
  private state: FluidSpringState = { ...INITIAL_FLUID_SPRING_STATE };
  private heavePx = 0;
  private heaveVel = 0;
  private waveEnergy = 0;
  // 连续相位（0..50 对应 SVG 双周期 seamless 滚动百分比）
  private phaseFront = 0;
  private phaseMid = 16;
  private phaseBack = 33;
  private waveFlowBias = 0;

  private targetTiltDeg = 0;
  private lastGammaDeg: number | undefined = undefined;
  private lastBetaDeg: number | undefined = undefined;
  private gravX = 0;
  private gravY = 9.81;
  private gravZ = 0;
  private hasGravityInit = false;
  private lastMotionTs = 0;

  private orientationAttached = false;
  private motionAttached = false;
  private visibilityAttached = false;
  private permissionRequested = false;
  private surfaces = new Set<HTMLElement>();

  /**
   * 仅向隔离渲染且当前有数据的 FluidSurface 局部容器写入 GPU CSS 变量，
   * 彻底避免全文档样式重算；无可见水体时自动停止 rAF 循环。
   */
  registerSurface(el: HTMLElement): () => void {
    this.surfaces.add(el);
    this.applyVarsToElement(el);
    this.ensureLoop();
    return () => {
      this.surfaces.delete(el);
      if (this.surfaces.size === 0) {
        this.stopLoop();
      }
    };
  }

  start(): void {
    this.refCount += 1;
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (this.refCount > 1) return;

    if (!this.orientationAttached && 'DeviceOrientationEvent' in window) {
      window.addEventListener('deviceorientation', this.handleOrientation, { passive: true });
      this.orientationAttached = true;
    }

    if (!this.motionAttached && 'DeviceMotionEvent' in window) {
      window.addEventListener('devicemotion', this.handleMotion, { passive: true });
      this.motionAttached = true;
    }

    if (!this.visibilityAttached) {
      document.addEventListener('visibilitychange', this.handleVisibility);
      this.visibilityAttached = true;
    }

    if (this.needsIosPermission() && !this.permissionRequested) {
      window.addEventListener('pointerdown', this.handleFirstGesturePermission, {
        passive: true,
        once: true,
      });
    }

    if (this.surfaces.size > 0) {
      this.ensureLoop();
    }
  }

  stop(): void {
    this.refCount = Math.max(0, this.refCount - 1);
    if (this.refCount > 0) return;

    this.stopLoop();
    if (typeof window !== 'undefined') {
      if (this.orientationAttached) {
        window.removeEventListener('deviceorientation', this.handleOrientation);
        this.orientationAttached = false;
      }
      if (this.motionAttached) {
        window.removeEventListener('devicemotion', this.handleMotion);
        this.motionAttached = false;
      }
      window.removeEventListener('pointerdown', this.handleFirstGesturePermission);
    }
    if (typeof document !== 'undefined' && this.visibilityAttached) {
      document.removeEventListener('visibilitychange', this.handleVisibility);
      this.visibilityAttached = false;
    }
    this.hasGravityInit = false;
    this.lastGammaDeg = undefined;
    this.lastBetaDeg = undefined;
  }

  private needsIosPermission(): boolean {
    if (typeof window === 'undefined') return false;
    const dm = window.DeviceMotionEvent as unknown as
      | { requestPermission?: () => Promise<string> }
      | undefined;
    const doEvt = window.DeviceOrientationEvent as unknown as
      | { requestPermission?: () => Promise<string> }
      | undefined;
    return typeof dm?.requestPermission === 'function' || typeof doEvt?.requestPermission === 'function';
  }

  private handleFirstGesturePermission = (): void => {
    this.permissionRequested = true;
    try {
      const doEvt = window.DeviceOrientationEvent as unknown as
        | { requestPermission?: () => Promise<string> }
        | undefined;
      if (typeof doEvt?.requestPermission === 'function') {
        void doEvt.requestPermission().catch(() => {});
      }
      const dm = window.DeviceMotionEvent as unknown as
        | { requestPermission?: () => Promise<string> }
        | undefined;
      if (typeof dm?.requestPermission === 'function') {
        void dm.requestPermission().catch(() => {});
      }
    } catch {
      // ignore
    }
  };

  private hasActiveOverlay(): boolean {
    if (typeof document === 'undefined') return false;
    return Boolean(
      document.querySelector('[data-gesture-sheet-root="true"], [data-gesture-dialog-root="true"]')
    );
  }

  private getScreenAngle(): number {
    return typeof screen !== 'undefined' && typeof screen.orientation?.angle === 'number'
      ? screen.orientation.angle
      : 0;
  }

  private updateTargetTilt(): void {
    const posture = computePostureAttenuatedTilt({
      gammaDeg: this.lastGammaDeg,
      betaDeg: this.lastBetaDeg,
      ax: this.hasGravityInit ? this.gravX : undefined,
      ay: this.hasGravityInit ? this.gravY : undefined,
      az: this.hasGravityInit ? this.gravZ : undefined,
      screenAngle: this.getScreenAngle(),
    });
    this.targetTiltDeg = posture.targetTiltDeg;
  }

  private handleVisibility = (): void => {
    if (document.hidden) {
      this.stopLoop();
    } else if (this.surfaces.size > 0) {
      this.ensureLoop();
    }
  };

  private handleOrientation = (evt: DeviceOrientationEvent): void => {
    if (typeof evt.gamma === 'number' && Number.isFinite(evt.gamma)) {
      this.lastGammaDeg = evt.gamma;
    }
    if (typeof evt.beta === 'number' && Number.isFinite(evt.beta)) {
      this.lastBetaDeg = evt.beta;
    }
    if (this.surfaces.size === 0 || this.hasActiveOverlay()) return;
    this.updateTargetTilt();
    this.ensureLoop();
  };

  private handleMotion = (evt: DeviceMotionEvent): void => {
    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const dtImpulse =
      this.lastMotionTs > 0 ? clamp((nowMs - this.lastMotionTs) / 1000, 0.008, 0.05) : 0.016;
    this.lastMotionTs = nowMs;

    const ag = evt.accelerationIncludingGravity;
    if (
      ag &&
      typeof ag.x === 'number' &&
      Number.isFinite(ag.x) &&
      typeof ag.y === 'number' &&
      Number.isFinite(ag.y) &&
      typeof ag.z === 'number' &&
      Number.isFinite(ag.z)
    ) {
      if (!this.hasGravityInit) {
        this.gravX = ag.x;
        this.gravY = ag.y;
        this.gravZ = ag.z;
        this.hasGravityInit = true;
      } else {
        const gAlpha = Math.exp(-dtImpulse / 0.28);
        this.gravX = gAlpha * this.gravX + (1 - gAlpha) * ag.x;
        this.gravY = gAlpha * this.gravY + (1 - gAlpha) * ag.y;
        this.gravZ = gAlpha * this.gravZ + (1 - gAlpha) * ag.z;
      }
      this.updateTargetTilt();
    }

    if (this.surfaces.size === 0 || this.hasActiveOverlay()) return;

    // 优先使用硬件去重力线性加速度；若缺失则由含重力加速度减去低通重力估计实时提取
    let linX = 0;
    let linY = 0;
    let linZ = 0;
    const acc = evt.acceleration;
    if (
      acc &&
      (typeof acc.x === 'number' || typeof acc.y === 'number' || typeof acc.z === 'number')
    ) {
      linX = typeof acc.x === 'number' && Number.isFinite(acc.x) ? acc.x : 0;
      linY = typeof acc.y === 'number' && Number.isFinite(acc.y) ? acc.y : 0;
      linZ = typeof acc.z === 'number' && Number.isFinite(acc.z) ? acc.z : 0;
    } else if (ag && this.hasGravityInit) {
      linX = (typeof ag.x === 'number' && Number.isFinite(ag.x) ? ag.x : this.gravX) - this.gravX;
      linY = (typeof ag.y === 'number' && Number.isFinite(ag.y) ? ag.y : this.gravY) - this.gravY;
      linZ = (typeof ag.z === 'number' && Number.isFinite(ag.z) ? ag.z : this.gravZ) - this.gravZ;
    } else {
      return;
    }

    const screenAngle = this.getScreenAngle();
    let sx = linX;
    let sy = linY;
    if (screenAngle === 90) {
      sx = -linY;
      sy = linX;
    } else if (screenAngle === -90 || screenAngle === 270) {
      sx = linY;
      sy = -linX;
    } else if (screenAngle === 180) {
      sx = -linX;
      sy = -linY;
    }

    const mag = Math.hypot(sx, sy, linZ * 0.35);
    if (mag > 0.22) {
      // 零延迟直接速度注入：摇晃瞬间即刻产生反向液面惯性涌动与波高抬升
      const impX = clamp(-sx, -18, 18);
      const impY = clamp(sy, -14, 14);
      this.state.shiftVel = clamp(this.state.shiftVel + impX * 14.5 * dtImpulse * 6, -220, 220);
      this.state.tiltVel = clamp(this.state.tiltVel + impX * 4.4 * dtImpulse * 6, -120, 120);
      this.state.sloshVel = clamp(
        this.state.sloshVel + Math.min(mag, 16) * 0.55 * dtImpulse * 6,
        -6,
        10
      );
      this.heaveVel = clamp(this.heaveVel + impY * 5.2 * dtImpulse * 6, -85, 85);
      this.waveEnergy = clamp(this.waveEnergy + Math.min(mag / 11, 0.55), 0, 1);
      this.waveFlowBias = clamp(this.waveFlowBias + impX * 0.55, -24, 24);
      this.ensureLoop();
    }
  };

  private ensureLoop(): void {
    if (
      this.rafId !== null ||
      typeof window === 'undefined' ||
      document.hidden ||
      this.surfaces.size === 0
    ) {
      return;
    }
    this.lastTs = null;
    this.rafId = window.requestAnimationFrame(this.tick);
  }

  private stopLoop(): void {
    if (this.rafId !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.lastTs = null;
  }

  private applyVarsToElement(el: HTMLElement): void {
    el.style.setProperty('--vl-fluid-tilt', `${this.state.tiltDeg.toFixed(2)}deg`);
    el.style.setProperty('--vl-fluid-shift', `${this.state.shiftPx.toFixed(2)}px`);
    el.style.setProperty('--vl-fluid-heave', `${this.heavePx.toFixed(2)}px`);
    el.style.setProperty('--vl-fluid-slosh', this.state.sloshScale.toFixed(3));
    el.style.setProperty('--vl-fluid-phase-f', `${(-this.phaseFront).toFixed(3)}%`);
    el.style.setProperty('--vl-fluid-phase-m', `${(-this.phaseMid).toFixed(3)}%`);
    el.style.setProperty('--vl-fluid-phase-b', `${(-(50 - this.phaseBack)).toFixed(3)}%`);
  }

  private tick = (now: number): void => {
    this.rafId = null;
    if (this.surfaces.size === 0 || (typeof document !== 'undefined' && document.hidden)) {
      this.lastTs = null;
      return;
    }

    const dtSec = this.lastTs === null ? clampVsyncDtSec(0) : clampVsyncDtSec(now - this.lastTs);
    this.lastTs = now;

    // 弹层开启时暂停物理激励但维持极轻缓海面呼吸
    const overlayOpen = this.hasActiveOverlay();
    if (!overlayOpen) {
      this.state = stepFluidSpring(this.state, this.targetTiltDeg, 0, dtSec);
      const heaveAccel = -this.heavePx * 46 - this.heaveVel * 5.2;
      this.heaveVel += heaveAccel * dtSec;
      this.heavePx = clamp(this.heavePx + this.heaveVel * dtSec, -7, 7);
    }

    // 能量指数衰减（τ ≈ 1.35s）与方向流偏衰减
    this.waveEnergy *= Math.exp(-dtSec / 1.35);
    if (this.waveEnergy < 0.002) this.waveEnergy = 0;
    this.waveFlowBias *= Math.exp(-dtSec / 0.9);
    if (Math.abs(this.waveFlowBias) < 0.05) this.waveFlowBias = 0;

    // 连续 120Hz/144Hz 相位积分：三层不同波速与反向涌动叠加，呈现真实海洋层次
    const speedBoost = 1 + this.waveEnergy * 1.45;
    const bias = this.waveFlowBias * 0.45;
    this.phaseFront = (this.phaseFront + (7.6 * speedBoost + bias) * dtSec + 50) % 50;
    this.phaseMid = (this.phaseMid + (5.1 * speedBoost - bias * 0.35) * dtSec + 50) % 50;
    this.phaseBack = (this.phaseBack + (3.4 * speedBoost + bias * 0.2) * dtSec + 50) % 50;

    for (const el of this.surfaces) {
      this.applyVarsToElement(el);
    }

    this.rafId = window.requestAnimationFrame(this.tick);
  };
}

export const fluidMotionEngine = new FluidMotionEngine();
