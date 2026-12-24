import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BiomechanicalStepDetector,
  getSavedPedometerEnabled,
  setSavedPedometerEnabled,
  startRealtimePedometer,
  type PedometerTelemetry,
} from '../src/services/pedometerService';
import {
  registerCapacitorPedometerPlugin,
  type BackgroundPedometerCapacitorPlugin,
  type NativeStepUpdateEvent,
} from '../src/services/nativePedometerBridge';

class MemoryStorage {
  private map = new Map<string, string>();
  getItem(key: string): string | null {
    return this.map.has(key) ? this.map.get(key)! : null;
  }
  setItem(key: string, value: string): void {
    this.map.set(key, String(value));
  }
  removeItem(key: string): void {
    this.map.delete(key);
  }
  clear(): void {
    this.map.clear();
  }
}

class FakeEventTarget {
  private listeners = new Map<string, Set<(...args: unknown[]) => void>>();
  addEventListener(type: string, cb: (...args: unknown[]) => void): void {
    if (!this.listeners.has(type)) this.listeners.set(type, new Set());
    this.listeners.get(type)!.add(cb);
  }
  removeEventListener(type: string, cb: (...args: unknown[]) => void): void {
    this.listeners.get(type)?.delete(cb);
  }
  dispatch(type: string, event: unknown = {}): void {
    for (const cb of Array.from(this.listeners.get(type) ?? [])) {
      cb(event);
    }
  }
  listenerCount(type: string): number {
    return this.listeners.get(type)?.size ?? 0;
  }
}

function installFakeBrowserEnv(opts?: {
  withAccelerometer?: boolean;
  withoutMotionSupport?: boolean;
  nativeBridge?: Record<string, unknown>;
}) {
  const storage = new MemoryStorage();
  const winTarget = new FakeEventTarget();
  const docTarget = new FakeEventTarget();

  let visibilityState: 'visible' | 'hidden' = 'visible';
  let wakeLockRequests = 0;

  const createdAccelerometers: Array<{
    started: boolean;
    stopped: boolean;
    x: number | null;
    y: number | null;
    z: number | null;
    emitReading: (x: number, y: number, z: number) => void;
    emitError: () => void;
  }> = [];

  class FakeAccelerometer extends FakeEventTarget {
    x: number | null = null;
    y: number | null = null;
    z: number | null = null;
    started = false;
    stopped = false;
    constructor(_opts: { frequency: number }) {
      super();
      createdAccelerometers.push(this);
    }
    start() {
      this.started = true;
      this.stopped = false;
    }
    stop() {
      this.stopped = true;
    }
    emitReading(x: number, y: number, z: number) {
      this.x = x;
      this.y = y;
      this.z = z;
      this.dispatch('reading');
    }
    emitError() {
      this.dispatch('error');
    }
  }

  const fakeWindow: Record<string, unknown> = {
    localStorage: storage,
    isSecureContext: true,
    location: { hostname: 'health.example.com' },
    addEventListener: winTarget.addEventListener.bind(winTarget),
    removeEventListener: winTarget.removeEventListener.bind(winTarget),
    setTimeout: globalThis.setTimeout.bind(globalThis),
    clearTimeout: globalThis.clearTimeout.bind(globalThis),
    setInterval: globalThis.setInterval.bind(globalThis),
    clearInterval: globalThis.clearInterval.bind(globalThis),
  };

  if (!opts?.withoutMotionSupport) {
    fakeWindow.DeviceMotionEvent = function DeviceMotionEvent() {};
  }

  if (opts?.withAccelerometer) {
    fakeWindow.Accelerometer = FakeAccelerometer;
  }
  if (opts?.nativeBridge) {
    fakeWindow.__VITALLITE_NATIVE_PEDOMETER__ = opts.nativeBridge;
  }

  const fakeDocument: Record<string, unknown> = {
    get visibilityState() {
      return visibilityState;
    },
    addEventListener: docTarget.addEventListener.bind(docTarget),
    removeEventListener: docTarget.removeEventListener.bind(docTarget),
  };

  const fakeNavigator: Record<string, unknown> = {
    onLine: true,
    wakeLock: {
      request: async () => {
        wakeLockRequests += 1;
        return { release: async () => {} };
      },
    },
  };

  const prevWindow = (globalThis as Record<string, unknown>).window;
  const prevDocument = (globalThis as Record<string, unknown>).document;
  const prevNavigator = (globalThis as Record<string, unknown>).navigator;
  const prevLocalStorage = (globalThis as Record<string, unknown>).localStorage;
  const prevDME = (globalThis as Record<string, unknown>).DeviceMotionEvent;

  Object.defineProperty(globalThis, 'window', { value: fakeWindow, configurable: true });
  Object.defineProperty(globalThis, 'document', { value: fakeDocument, configurable: true });
  Object.defineProperty(globalThis, 'navigator', { value: fakeNavigator, configurable: true });
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
  Object.defineProperty(globalThis, 'DeviceMotionEvent', {
    value: fakeWindow.DeviceMotionEvent,
    configurable: true,
  });

  return {
    storage,
    winTarget,
    docTarget,
    createdAccelerometers,
    getWakeLockRequests: () => wakeLockRequests,
    setVisibility(next: 'visible' | 'hidden') {
      visibilityState = next;
      docTarget.dispatch('visibilitychange');
    },
    restore() {
      Object.defineProperty(globalThis, 'window', { value: prevWindow, configurable: true });
      Object.defineProperty(globalThis, 'document', { value: prevDocument, configurable: true });
      Object.defineProperty(globalThis, 'navigator', { value: prevNavigator, configurable: true });
      Object.defineProperty(globalThis, 'localStorage', {
        value: prevLocalStorage,
        configurable: true,
      });
      Object.defineProperty(globalThis, 'DeviceMotionEvent', {
        value: prevDME,
        configurable: true,
      });
    },
  };
}

test('pedometer is always enabled by default even if legacy disabled flag exists', () => {
  const env = installFakeBrowserEnv();
  try {
    assert.equal(getSavedPedometerEnabled(), true);

    // Even if a legacy '0' flag was persisted previously, always-on mode must stay enabled
    env.storage.setItem('vitallite_pedometer_enabled_v3', '0');
    setSavedPedometerEnabled(false);
    assert.equal(getSavedPedometerEnabled(), true);
  } finally {
    env.restore();
  }
});

test('startRealtimePedometer reports concise unsupported device message when motion sensor is unavailable', async () => {
  const env = installFakeBrowserEnv({ withoutMotionSupport: true });
  try {
    let errMsg: string | null = null;
    const ctrl = await startRealtimePedometer(
      () => {},
      (msg) => {
        errMsg = msg;
      }
    );
    assert.equal(ctrl, null);
    assert.equal(errMsg, '当前设备或浏览器不支持运动加速度传感器');
  } finally {
    env.restore();
  }
});

test('teardown stop() preserves always-on state so reopening app resumes pedometer automatically', async () => {
  const env = installFakeBrowserEnv({ withAccelerometer: true });
  let ctrl: Awaited<ReturnType<typeof startRealtimePedometer>> = null;
  try {
    ctrl = await startRealtimePedometer(() => {});
    assert.ok(ctrl, 'controller should start');
    assert.equal(getSavedPedometerEnabled(), true);

    ctrl.stop();
    ctrl = null;
    assert.equal(getSavedPedometerEnabled(), true);
  } finally {
    ctrl?.stop();
    env.restore();
  }
});

test('web pedometer re-creates suspended Accelerometer and calls onBeforeHide on background/foreground transitions', async () => {
  const env = installFakeBrowserEnv({ withAccelerometer: true });
  let ctrl: Awaited<ReturnType<typeof startRealtimePedometer>> = null;
  try {
    let beforeHideCalls = 0;
    ctrl = await startRealtimePedometer(
      () => {},
      undefined,
      undefined,
      {
        onBeforeHide: () => {
          beforeHideCalls += 1;
        },
      }
    );
    assert.ok(ctrl);
    assert.equal(env.createdAccelerometers.length, 1);
    assert.equal(env.createdAccelerometers[0].started, true);

    // User switches away from app
    env.setVisibility('hidden');
    assert.equal(beforeHideCalls, 1);

    // User returns to app: must rebuild sensor instance to recover from browser suspension
    env.setVisibility('visible');
    assert.equal(env.createdAccelerometers.length, 2);
    assert.equal(env.createdAccelerometers[0].stopped, true);
    assert.equal(env.createdAccelerometers[1].started, true);

    // bfcache pageshow restore must also recover sensor
    env.winTarget.dispatch('pageshow', { persisted: true });
    assert.equal(env.createdAccelerometers.length, 3);
    assert.equal(env.createdAccelerometers[2].started, true);
  } finally {
    ctrl?.stop();
    env.restore();
  }
});

test('web probe timeout reports non-fatal sensorWarning instead of killing tracking', async () => {
  const env = installFakeBrowserEnv({ withAccelerometer: false });
  let ctrl: Awaited<ReturnType<typeof startRealtimePedometer>> = null;
  try {
    let fatalErrorCount = 0;
    let lastTel: PedometerTelemetry | null = null;
    ctrl = await startRealtimePedometer(
      () => {},
      () => {
        fatalErrorCount += 1;
      },
      (tel) => {
        lastTel = tel;
      },
      { probeTimeoutMs: 25 }
    );
    assert.ok(ctrl);
    await new Promise((r) => setTimeout(r, 60));
    assert.equal(fatalErrorCount, 0);
    assert.ok(lastTel?.sensorWarning, 'expected advisory sensorWarning after probe timeout');

    // Receiving a motion event clears the warning while still tracking
    env.winTarget.dispatch('devicemotion', {
      accelerationIncludingGravity: { x: 0, y: 0, z: 9.81 },
    });
    assert.equal(lastTel?.sensorWarning, null);
  } finally {
    ctrl?.stop();
    env.restore();
  }
});

test('native bridge syncs closed-app steps on start & resume and stays running across app teardown', async () => {
  let nativeStartCalls = 0;
  let nativeStopCalls = 0;
  let nativeSyncCalls = 0;
  let stepCallback: ((delta: number) => void) | null = null;
  let currentDaily: Record<string, number> = {
    '2026-12-06': 6120,
    '2026-12-07': 1250,
  };

  const env = installFakeBrowserEnv({
    nativeBridge: {
      start: async (cb: (delta: number) => void) => {
        nativeStartCalls += 1;
        stepCallback = cb;
      },
      stop: async () => {
        nativeStopCalls += 1;
      },
      sync: async () => {
        nativeSyncCalls += 1;
        return {
          todaySteps: currentDaily['2026-12-07'],
          dailySteps: { ...currentDaily },
          isRunning: true,
          hardwareSupported: true,
          permissionState: 'granted',
          sensorMode: 'android_step_counter',
        };
      },
    },
  });

  try {
    const syncedSnapshots: Array<Record<string, number>> = [];
    const liveDeltas: number[] = [];
    const telemetries: PedometerTelemetry[] = [];

    const ctrl = await startRealtimePedometer(
      (delta) => liveDeltas.push(delta),
      undefined,
      (tel) => telemetries.push(tel),
      {
        onDailyStepsSync: (daily) => syncedSnapshots.push(daily),
      }
    );

    assert.ok(ctrl);
    assert.equal(nativeStartCalls, 1);
    assert.equal(nativeSyncCalls, 1);
    assert.deepEqual(syncedSnapshots[0], { '2026-12-06': 6120, '2026-12-07': 1250 });
    assert.equal(telemetries.at(-1)?.backgroundCapable, true);

    // Live foreground steps
    stepCallback?.(4);
    assert.deepEqual(liveDeltas, [4]);

    // App goes to background, user walks 300 more steps in hardware, returns to foreground
    env.setVisibility('hidden');
    currentDaily = { '2026-12-06': 6120, '2026-12-07': 1550 };
    env.setVisibility('visible');
    await new Promise((r) => setTimeout(r, 15));

    assert.equal(nativeSyncCalls, 2);
    assert.equal(syncedSnapshots.at(-1)?.['2026-12-07'], 1550);

    // Teardown (closing WebView) MUST NOT call native stop() so hardware service keeps running
    ctrl.stop();
    assert.equal(nativeStopCalls, 0);
    assert.equal(getSavedPedometerEnabled(), true);
  } finally {
    env.restore();
  }
});

test('BiomechanicalStepDetector confirms rhythmic walking and recovers cleanly after resetTransientGait', () => {
  const detector = new BiomechanicalStepDetector();
  let totalSteps = 0;
  // Simulate 10 rhythmic walking cycles at 50Hz (step period = 540ms, vertical amp = 2.6 m/s^2)
  const dt = 20;
  for (let i = 0; i < 320; i++) {
    const tMs = i * dt;
    const phase = (2 * Math.PI * tMs) / 540;
    const az = 9.81 + 2.6 * Math.sin(phase);
    const batch = detector.processSample({ tMs, ax: 0.1, ay: 0.1, az, isLinear: false });
    if (batch) totalSteps += batch.deltaSteps;
  }
  assert.ok(totalSteps >= 8 && totalSteps <= 13, `expected ~10-11 steps, got ${totalSteps}`);

  // Simulate returning from background: resetTransientGait resets timing cleanly
  detector.resetTransientGait();
  let resumedSteps = 0;
  for (let i = 0; i < 240; i++) {
    const tMs = 600_000 + i * dt;
    const phase = (2 * Math.PI * (i * dt)) / 520;
    const az = 9.81 + 2.5 * Math.sin(phase);
    const batch = detector.processSample({ tMs, ax: 0.1, ay: 0.1, az, isLinear: false });
    if (batch) resumedSteps += batch.deltaSteps;
  }
  assert.ok(resumedSteps >= 6 && resumedSteps <= 11, `expected ~8-9 resumed steps, got ${resumedSteps}`);

  // Pure horizontal hand-shaking (energy orthogonal to gravity) must NOT count as walking steps
  detector.resetTransientGait();
  let horizSteps = 0;
  for (let i = 0; i < 300; i++) {
    const tMs = 900_000 + i * dt;
    const phase = (2 * Math.PI * (i * dt)) / 520;
    const batch = detector.processSample({
      tMs,
      ax: 4.2 * Math.sin(phase),
      ay: 0.2,
      az: 9.81,
      isLinear: false,
    });
    if (batch) horizSteps += batch.deltaSteps;
  }
  assert.equal(horizSteps, 0, `expected 0 steps from pure horizontal shake, got ${horizSteps}`);
});

test('Capacitor BackgroundPedometer plugin reconciles closed-app steps and streams live updates without stopping on unmount', async () => {
  const env = installFakeBrowserEnv();
  let listenerCb: ((ev: NativeStepUpdateEvent) => void) | null = null;
  let listenerRemoved = false;
  let stopCalls = 0;
  let syncCalls = 0;

  const fakeCapPlugin: BackgroundPedometerCapacitorPlugin = {
    start: async () => ({
      todaySteps: 2150,
      dailySteps: { '2026-12-06': 7300, '2026-12-07': 2150 },
      isRunning: true,
      hardwareSupported: true,
      permissionState: 'granted',
      sensorMode: 'ios_cmpedometer',
    }),
    stop: async () => {
      stopCalls += 1;
      return { stopped: true };
    },
    sync: async () => {
      syncCalls += 1;
      return {
        todaySteps: 2680,
        dailySteps: { '2026-12-06': 7300, '2026-12-07': 2680 },
        isRunning: true,
        hardwareSupported: true,
        permissionState: 'granted',
        sensorMode: 'ios_cmpedometer',
      };
    },
    getStatus: async () => ({
      todaySteps: 2680,
      dailySteps: { '2026-12-06': 7300, '2026-12-07': 2680 },
      isRunning: true,
      hardwareSupported: true,
      permissionState: 'granted',
      sensorMode: 'ios_cmpedometer',
    }),
    addListener: async (_eventName, cb) => {
      listenerCb = cb;
      return {
        remove: async () => {
          listenerRemoved = true;
          listenerCb = null;
        },
      };
    },
  };

  (globalThis.window as unknown as Record<string, unknown>).Capacitor = {
    isNativePlatform: () => true,
    getPlatform: () => 'ios',
  };
  registerCapacitorPedometerPlugin(fakeCapPlugin);

  let ctrl: Awaited<ReturnType<typeof startRealtimePedometer>> = null;
  try {
    const synced: Array<Record<string, number>> = [];
    const telemetries: PedometerTelemetry[] = [];
    ctrl = await startRealtimePedometer(
      () => {},
      undefined,
      (tel) => telemetries.push(tel),
      { onDailyStepsSync: (d) => synced.push(d) }
    );
    assert.ok(ctrl);
    assert.deepEqual(synced[0], { '2026-12-06': 7300, '2026-12-07': 2150 });
    assert.equal(telemetries.at(-1)?.sensorMode, 'ios_cmpedometer');
    assert.equal(telemetries.at(-1)?.backgroundCapable, true);

    // Live hardware update event while app is open
    listenerCb?.({
      delta: 12,
      todaySteps: 2162,
      date: '2026-12-07',
      cadenceSpm: 112,
      activity: 'walk',
    });
    assert.deepEqual(synced.at(-1), { '2026-12-07': 2162 });
    assert.equal(telemetries.at(-1)?.cadenceSpm, 112);

    // Manual syncNow catches up background steps
    await ctrl.syncNow();
    assert.equal(syncCalls, 1);
    assert.equal(synced.at(-1)?.['2026-12-07'], 2680);

    // Unmount teardown detaches JS listener but leaves native service enabled
    ctrl.stop();
    ctrl = null;
    assert.equal(listenerRemoved, true);
    assert.equal(stopCalls, 0);
    assert.equal(getSavedPedometerEnabled(), true);
  } finally {
    ctrl?.stop();
    registerCapacitorPedometerPlugin(null as unknown as BackgroundPedometerCapacitorPlugin);
    env.restore();
  }
});

test('native resume after background forces sync even when focus fired milliseconds earlier and applies multi-day push events', async () => {
  const env = installFakeBrowserEnv();
  let listenerCb: ((ev: NativeStepUpdateEvent) => void) | null = null;
  let syncCalls = 0;
  let todaySteps = 1000;

  const fakeCapPlugin: BackgroundPedometerCapacitorPlugin = {
    start: async () => ({
      todaySteps,
      dailySteps: { '2026-12-10': todaySteps },
      isRunning: true,
      hardwareSupported: true,
      permissionState: 'granted',
      sensorMode: 'android_step_counter',
    }),
    stop: async () => ({ stopped: true }),
    sync: async () => {
      syncCalls += 1;
      return {
        todaySteps,
        dailySteps: { '2026-12-10': todaySteps },
        isRunning: true,
        hardwareSupported: true,
        permissionState: 'granted',
        sensorMode: 'android_step_counter',
      };
    },
    getStatus: async () => ({
      todaySteps,
      dailySteps: { '2026-12-10': todaySteps },
      isRunning: true,
      hardwareSupported: true,
      permissionState: 'granted',
      sensorMode: 'android_step_counter',
    }),
    addListener: async (_eventName, cb) => {
      listenerCb = cb;
      return { remove: async () => {} };
    },
  };

  (globalThis.window as unknown as Record<string, unknown>).Capacitor = {
    isNativePlatform: () => true,
    getPlatform: () => 'android',
  };
  registerCapacitorPedometerPlugin(fakeCapPlugin);

  let ctrl: Awaited<ReturnType<typeof startRealtimePedometer>> = null;
  try {
    const synced: Array<Record<string, number>> = [];
    ctrl = await startRealtimePedometer(() => {}, undefined, undefined, {
      onDailyStepsSync: (d) => synced.push(d),
    });
    assert.ok(ctrl);

    // Non-forced focus triggers sync #1
    env.winTarget.dispatch('focus');
    await new Promise((r) => setTimeout(r, 10));
    assert.equal(syncCalls, 1);

    // Immediately go hidden and return visible within < 800ms: MUST NOT be dropped by 800ms throttle
    env.setVisibility('hidden');
    todaySteps = 1420;
    env.setVisibility('visible');
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(syncCalls, 2);
    assert.equal(synced.at(-1)?.['2026-12-10'], 1420);

    // Native handleOnResume / didBecomeActive multi-day push event updates full dailySteps
    listenerCb?.({
      delta: 0,
      todaySteps: 1890,
      date: '2026-12-10',
      dailySteps: { '2026-12-09': 6200, '2026-12-10': 1890 },
      cadenceSpm: 0,
      activity: 'idle',
    });
    assert.deepEqual(synced.at(-1), { '2026-12-09': 6200, '2026-12-10': 1890 });

    // Native resume event also forces sync
    todaySteps = 2050;
    env.docTarget.dispatch('resume');
    await new Promise((r) => setTimeout(r, 15));
    assert.equal(syncCalls, 3);
    assert.equal(synced.at(-1)?.['2026-12-10'], 2050);
  } finally {
    ctrl?.stop();
    registerCapacitorPedometerPlugin(null as unknown as BackgroundPedometerCapacitorPlugin);
    env.restore();
  }
});
