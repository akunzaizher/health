import type { GaitActivityType } from '../services/pedometerService';

export type NativeSensorMode = 'android_step_counter' | 'ios_cmpedometer' | 'native_bridge';

export interface NativeStepSyncResult {
  todaySteps: number;
  /** YYYY-MM-DD -> cumulative hardware steps for each retained day */
  dailySteps: Record<string, number>;
  isRunning: boolean;
  hardwareSupported: boolean;
  permissionState: 'granted' | 'denied' | 'prompt';
  sensorMode: NativeSensorMode;
}

export interface NativeStepUpdateEvent {
  delta?: number;
  todaySteps?: number;
  date?: string;
  dailySteps?: Record<string, number>;
  cadenceSpm?: number;
  activity?: GaitActivityType;
}

export interface ResolvedNativePedometerBridge {
  sensorMode: NativeSensorMode;
  start: (
    onUpdate: (ev: NativeStepUpdateEvent) => void
  ) => Promise<{ detach?: () => void; syncResult?: NativeStepSyncResult }>;
  stop: () => Promise<void>;
  sync?: () => Promise<NativeStepSyncResult | null>;
  getStatus?: () => Promise<NativeStepSyncResult | null>;
  calibrateTodaySteps?: (steps: number) => Promise<NativeStepSyncResult | null>;
  addCompensatedSteps?: (delta: number) => Promise<NativeStepSyncResult | null>;
}

interface CustomWindowBridge {
  start: (onStepsDelta: (delta: number) => void) => void | Promise<void>;
  stop: () => void | Promise<void>;
  sync?: () => Promise<NativeStepSyncResult | null>;
  getStatus?: () => Promise<NativeStepSyncResult | null>;
}

interface CapacitorPluginListenerHandle {
  remove: () => Promise<void> | void;
}

export interface BackgroundPedometerCapacitorPlugin {
  start: () => Promise<NativeStepSyncResult>;
  stop: () => Promise<{ stopped: boolean }>;
  sync: () => Promise<NativeStepSyncResult>;
  getStatus: () => Promise<NativeStepSyncResult>;
  calibrateTodaySteps?: (opts: { steps: number }) => Promise<NativeStepSyncResult>;
  addCompensatedSteps?: (opts: { delta: number }) => Promise<NativeStepSyncResult>;
  addListener: (
    eventName: 'stepsUpdated',
    listenerFunc: (event: NativeStepUpdateEvent) => void
  ) => Promise<CapacitorPluginListenerHandle>;
}

interface CapacitorGlobalLike {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
  Plugins?: {
    BackgroundPedometer?: BackgroundPedometerCapacitorPlugin;
  };
}

let registeredCapacitorPlugin: BackgroundPedometerCapacitorPlugin | null = null;

/**
 * 由应用启动阶段（Capacitor 原生环境）注入 registerPlugin 返回的插件实例；
 * 即使未注入，也会自动回退检测 window.Capacitor.Plugins.BackgroundPedometer 与 window.__VITALLITE_NATIVE_PEDOMETER__。
 */
export function registerCapacitorPedometerPlugin(
  plugin: BackgroundPedometerCapacitorPlugin
): void {
  registeredCapacitorPlugin = plugin;
}

function getCapacitorGlobal(): CapacitorGlobalLike | null {
  if (typeof window === 'undefined') return null;
  return (window as unknown as { Capacitor?: CapacitorGlobalLike }).Capacitor ?? null;
}

export function isRunningInNativeApp(): boolean {
  const cap = getCapacitorGlobal();
  if (cap?.isNativePlatform?.()) return true;
  if (typeof window !== 'undefined') {
    return Boolean(
      (window as unknown as { __VITALLITE_NATIVE_PEDOMETER__?: unknown })
        .__VITALLITE_NATIVE_PEDOMETER__
    );
  }
  return false;
}

export function resolveNativePedometerBridge(): ResolvedNativePedometerBridge | null {
  if (typeof window === 'undefined') return null;

  // 1. 优先使用 Capacitor 原生插件（Android Sensor.TYPE_STEP_COUNTER + 前台服务 / iOS CMPedometer）
  const cap = getCapacitorGlobal();
  const isCapNative = Boolean(cap?.isNativePlatform?.());
  const capPlugin =
    isCapNative ? (registeredCapacitorPlugin ?? cap?.Plugins?.BackgroundPedometer ?? null) : null;

  if (capPlugin && typeof capPlugin.start === 'function') {
    const platform = cap?.getPlatform?.();
    const defaultMode: NativeSensorMode =
      platform === 'ios'
        ? 'ios_cmpedometer'
        : platform === 'android'
          ? 'android_step_counter'
          : 'native_bridge';

    return {
      sensorMode: defaultMode,
      start: async (onUpdate) => {
        const listenerHandle =
          typeof capPlugin.addListener === 'function'
            ? await capPlugin.addListener('stepsUpdated', (ev) => onUpdate(ev))
            : null;
        const syncResult = await capPlugin.start();
        return {
          syncResult,
          detach: () => {
            void Promise.resolve(listenerHandle?.remove()).catch(() => {});
          },
        };
      },
      stop: async () => {
        await capPlugin.stop();
      },
      sync: async () => {
        if (typeof capPlugin.sync !== 'function') return null;
        return await capPlugin.sync();
      },
      getStatus: async () => {
        if (typeof capPlugin.getStatus !== 'function') return null;
        return await capPlugin.getStatus();
      },
      calibrateTodaySteps: async (steps: number) => {
        if (typeof capPlugin.calibrateTodaySteps !== 'function') return null;
        return await capPlugin.calibrateTodaySteps({ steps: Math.max(0, Math.round(steps)) });
      },
      addCompensatedSteps: async (delta: number) => {
        if (typeof capPlugin.addCompensatedSteps !== 'function') return null;
        return await capPlugin.addCompensatedSteps({ delta: Math.max(0, Math.round(delta)) });
      },
    };
  }

  // 2. 兼容自定义原生容器注入的 window.__VITALLITE_NATIVE_PEDOMETER__
  const customBridge = (
    window as unknown as { __VITALLITE_NATIVE_PEDOMETER__?: CustomWindowBridge }
  ).__VITALLITE_NATIVE_PEDOMETER__;

  if (customBridge && typeof customBridge.start === 'function') {
    return {
      sensorMode: 'native_bridge',
      start: async (onUpdate) => {
        await customBridge.start((delta) => {
          if (delta > 0) onUpdate({ delta });
        });
        const syncResult =
          typeof customBridge.sync === 'function' ? await customBridge.sync() : undefined;
        return {
          syncResult: syncResult ?? undefined,
        };
      },
      stop: async () => {
        await customBridge.stop();
      },
      sync:
        typeof customBridge.sync === 'function'
          ? async () => (await customBridge.sync?.()) ?? null
          : undefined,
      getStatus:
        typeof customBridge.getStatus === 'function'
          ? async () => (await customBridge.getStatus?.()) ?? null
          : undefined,
    };
  }

  return null;
}
