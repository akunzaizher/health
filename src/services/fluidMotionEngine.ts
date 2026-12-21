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
 * 纯函数阻尼弹簧积分器，用于驱动全局液态流体倾斜与晃动物理效果：
 * - 零 NaN / Infinity 传播；
 * - 静止输入下平滑收敛到 (targetTiltDeg, 0, 1)；
 * - 摇晃冲量注入后产生自然大海晃荡回摆。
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

  // 倾斜角弹簧（柔和海面重力追随）
  const tiltStiffness = 38;
  const tiltDamping = 7.2;
  const tiltAccel = (safeTargetTilt - curTilt) * tiltStiffness - curTiltVel * tiltDamping;
  let nextTiltVel = curTiltVel + tiltAccel * dt + safeImpulse * 1.45;
  let nextTilt = curTilt + nextTiltVel * dt;
  if (nextTilt > 14) {
    nextTilt = 14;
    if (nextTiltVel > 0) nextTiltVel *= -0.25;
  } else if (nextTilt < -14) {
    nextTilt = -14;
    if (nextTiltVel < 0) nextTiltVel *= -0.25;
  }

  // 水平晃动位移弹簧（受摇晃冲量激发并快速归中）
  const shiftStiffness = 44;
  const shiftDamping = 6.8;
  const shiftAccel = -curShift * shiftStiffness - curShiftVel * shiftDamping;
  let nextShiftVel = curShiftVel + shiftAccel * dt + safeImpulse * 5.2;
  let nextShift = curShift + nextShiftVel * dt;
  if (nextShift > 22) {
    nextShift = 22;
    if (nextShiftVel > 0) nextShiftVel *= -0.28;
  } else if (nextShift < -22) {
    nextShift = -22;
    if (nextShiftVel < 0) nextShiftVel *= -0.28;
  }

  // 波峰振幅倍率弹簧（静止为 1.0，摇晃冲量抬高波浪起伏）
  const sloshStiffness = 28;
  const sloshDamping = 5.4;
  const sloshAccel = (1 - curSlosh) * sloshStiffness - curSloshVel * sloshDamping;
  let nextSloshVel = curSloshVel + sloshAccel * dt + Math.abs(safeImpulse) * 0.24;
  let nextSlosh = curSlosh + nextSloshVel * dt;
  if (nextSlosh > 2.2) {
    nextSlosh = 2.2;
    if (nextSloshVel > 0) nextSloshVel *= -0.15;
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
  private lastTs = 0;
  private state: FluidSpringState = { ...INITIAL_FLUID_SPRING_STATE };
  private targetTiltDeg = 0;
  private pendingImpulse = 0;
  private lastAccelX: number | null = null;
  private lastAccelY: number | null = null;
  private orientationAttached = false;
  private motionAttached = false;
  private visibilityAttached = false;
  private permissionRequested = false;

  start(): void {
    this.refCount += 1;
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (this.refCount > 1) return;

    this.applyVars();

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

    // iOS 13+ 仅在首次用户交互时静默请求运动权限，避免启动弹窗或无权限报错
    if (this.needsIosPermission() && !this.permissionRequested) {
      window.addEventListener('pointerdown', this.handleFirstGesturePermission, {
        passive: true,
        once: true,
      });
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
    this.lastAccelX = null;
    this.lastAccelY = null;
  }

  private needsIosPermission(): boolean {
    if (typeof window === 'undefined') return false;
    const dm = window.DeviceMotionEvent as unknown as { requestPermission?: () => Promise<string> } | undefined;
    const doEvt = window.DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> } | undefined;
    return typeof dm?.requestPermission === 'function' || typeof doEvt?.requestPermission === 'function';
  }

  private handleFirstGesturePermission = (): void => {
    this.permissionRequested = true;
    try {
      const doEvt = window.DeviceOrientationEvent as unknown as {
        requestPermission?: () => Promise<string>;
      } | undefined;
      if (typeof doEvt?.requestPermission === 'function') {
        void doEvt.requestPermission().catch(() => {});
      }
      const dm = window.DeviceMotionEvent as unknown as {
        requestPermission?: () => Promise<string>;
      } | undefined;
      if (typeof dm?.requestPermission === 'function') {
        void dm.requestPermission().catch(() => {});
      }
    } catch {
      // 传感器权限被拒绝或环境不支持时静默降级为纯 CSS 连续海浪
    }
  };

  private handleVisibility = (): void => {
    if (document.hidden) {
      this.stopLoop();
    } else if (this.needsAnimation()) {
      this.ensureLoop();
    }
  };

  private handleOrientation = (evt: DeviceOrientationEvent): void => {
    if (typeof evt.gamma !== 'number' || !Number.isFinite(evt.gamma)) return;
    const screenAngle =
      typeof screen !== 'undefined' && typeof screen.orientation?.angle === 'number'
        ? screen.orientation.angle
        : 0;
    let rawRoll = evt.gamma;
    if (screenAngle === 90 && typeof evt.beta === 'number') {
      rawRoll = evt.beta;
    } else if (screenAngle === -90 || screenAngle === 270) {
      rawRoll = typeof evt.beta === 'number' ? -evt.beta : -evt.gamma;
    } else if (screenAngle === 180) {
      rawRoll = -evt.gamma;
    }
    // 反向倾角模拟液体始终趋向水平面
    const nextTarget = clamp(-rawRoll * 0.34, -14, 14);
    if (Math.abs(nextTarget - this.targetTiltDeg) > 0.15) {
      this.targetTiltDeg = nextTarget;
      this.ensureLoop();
    }
  };

  private handleMotion = (evt: DeviceMotionEvent): void => {
    const accel = evt.acceleration ?? evt.accelerationIncludingGravity;
    if (!accel) return;
    const ax = typeof accel.x === 'number' && Number.isFinite(accel.x) ? accel.x : null;
    const ay = typeof accel.y === 'number' && Number.isFinite(accel.y) ? accel.y : null;
    if (ax === null && ay === null) return;

    if (evt.acceleration) {
      // 纯线性加速度：直接映射晃动冲量
      const linearX = ax ?? 0;
      const linearY = ay ?? 0;
      const mag = Math.hypot(linearX, linearY);
      if (mag > 0.85) {
        const signed = linearX !== 0 ? -Math.sign(linearX) * Math.min(mag, 12) : Math.min(mag, 8);
        this.pendingImpulse = clamp(this.pendingImpulse + signed * 0.42, -16, 16);
        this.ensureLoop();
      }
      return;
    }

    // 仅含重力加速度时做一阶差分提取甩动突变
    const prevX = this.lastAccelX;
    const prevY = this.lastAccelY;
    this.lastAccelX = ax;
    this.lastAccelY = ay;
    if (prevX === null || prevY === null || ax === null || ay === null) return;
    const dx = ax - prevX;
    const dy = ay - prevY;
    const delta = Math.hypot(dx, dy);
    if (delta > 1.1) {
      const signed = Math.abs(dx) >= 0.4 ? -Math.sign(dx) * Math.min(delta, 14) : Math.min(delta, 10);
      this.pendingImpulse = clamp(this.pendingImpulse + signed * 0.36, -16, 16);
      this.ensureLoop();
    }
  };

  private needsAnimation(): boolean {
    const s = this.state;
    return (
      Math.abs(this.pendingImpulse) > 0.01 ||
      Math.abs(this.targetTiltDeg - s.tiltDeg) > 0.06 ||
      Math.abs(s.tiltVel) > 0.008 ||
      Math.abs(s.shiftPx) > 0.08 ||
      Math.abs(s.shiftVel) > 0.015 ||
      Math.abs(s.sloshScale - 1) > 0.008 ||
      Math.abs(s.sloshVel) > 0.008
    );
  }

  private ensureLoop(): void {
    if (this.rafId !== null || typeof window === 'undefined' || document.hidden) return;
    this.lastTs = performance.now();
    this.rafId = window.requestAnimationFrame(this.tick);
  }

  private stopLoop(): void {
    if (this.rafId !== null && typeof window !== 'undefined') {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private applyVars(): void {
    if (typeof document === 'undefined') return;
    const root = document.documentElement.style;
    root.setProperty('--vl-fluid-tilt', `${this.state.tiltDeg.toFixed(2)}deg`);
    root.setProperty('--vl-fluid-shift', `${this.state.shiftPx.toFixed(2)}px`);
    root.setProperty('--vl-fluid-slosh', this.state.sloshScale.toFixed(3));
  }

  private tick = (now: number): void => {
    this.rafId = null;
    const dtSec = (now - this.lastTs) / 1000;
    this.lastTs = now;

    const impulse = this.pendingImpulse;
    this.pendingImpulse = 0;

    this.state = stepFluidSpring(this.state, this.targetTiltDeg, impulse, dtSec);
    this.applyVars();

    if (this.needsAnimation()) {
      this.rafId = window.requestAnimationFrame(this.tick);
    } else {
      // 完全静止时归零速度，空闲 CPU 占用为 0%
      this.state = {
        tiltDeg: this.targetTiltDeg,
        tiltVel: 0,
        shiftPx: 0,
        shiftVel: 0,
        sloshScale: 1,
        sloshVel: 0,
      };
      this.applyVars();
    }
  };
}

export const fluidMotionEngine = new FluidMotionEngine();
