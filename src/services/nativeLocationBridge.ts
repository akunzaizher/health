import type {
  LocationAccuracyLevel,
  LocationPermissionState,
} from '../types/health';

export interface NativeLocationPermissionResult {
  permissionState: LocationPermissionState;
  accuracyLevel: LocationAccuracyLevel;
  locationEnabled: boolean;
}

export interface NativeLocationUpdateEvent {
  latitude: number;
  longitude: number;
  accuracyM: number;
  speedMps?: number;
  timestampMs: number;
  provider?: string;
  accuracyLevel?: LocationAccuracyLevel;
  vehicleSuppressed?: boolean;
}

interface CapacitorPluginListenerHandle {
  remove: () => Promise<void> | void;
}

export interface PreciseLocationCapacitorPlugin {
  checkPermission: () => Promise<NativeLocationPermissionResult>;
  requestPrecisePermission: () => Promise<NativeLocationPermissionResult>;
  startTracking: () => Promise<{ started: boolean }>;
  stopTracking: () => Promise<{ stopped: boolean }>;
  getStatus: () => Promise<
    NativeLocationPermissionResult & { tracking: boolean; vehicleSuppressed?: boolean }
  >;
  addListener: (
    eventName: 'locationUpdate' | 'locationError',
    listenerFunc: (event: Record<string, unknown>) => void
  ) => Promise<CapacitorPluginListenerHandle>;
}

interface CapacitorGlobalLike {
  isNativePlatform?: () => boolean;
  Plugins?: {
    PreciseLocation?: PreciseLocationCapacitorPlugin;
  };
}

let registeredLocationPlugin: PreciseLocationCapacitorPlugin | null = null;

export function registerCapacitorLocationPlugin(plugin: PreciseLocationCapacitorPlugin): void {
  registeredLocationPlugin = plugin;
}

function getCapacitorGlobal(): CapacitorGlobalLike | null {
  if (typeof window === 'undefined') return null;
  return (window as unknown as { Capacitor?: CapacitorGlobalLike }).Capacitor ?? null;
}

export function getNativeLocationPlugin(): PreciseLocationCapacitorPlugin | null {
  const cap = getCapacitorGlobal();
  if (!cap?.isNativePlatform?.()) return null;
  return registeredLocationPlugin ?? cap.Plugins?.PreciseLocation ?? null;
}

export interface ResolvedLocationBridge {
  mode: 'native' | 'web_geolocation';
  checkPermission: () => Promise<NativeLocationPermissionResult>;
  requestPrecisePermission: () => Promise<NativeLocationPermissionResult>;
  startTracking: (
    onUpdate: (ev: NativeLocationUpdateEvent) => void,
    onError: (message: string) => void
  ) => Promise<() => void>;
  stopTracking: () => Promise<void>;
}

let webWatchId: number | null = null;

export function resolveLocationBridge(): ResolvedLocationBridge | null {
  if (typeof window === 'undefined') return null;

  const native = getNativeLocationPlugin();
  if (native) {
    return {
      mode: 'native',
      checkPermission: async () => await native.checkPermission(),
      requestPrecisePermission: async () => await native.requestPrecisePermission(),
      startTracking: async (onUpdate, onError) => {
        const handles: CapacitorPluginListenerHandle[] = [];
        if (typeof native.addListener === 'function') {
          handles.push(
            await native.addListener('locationUpdate', (ev) => {
              const lat = Number(ev.latitude);
              const lon = Number(ev.longitude);
              const acc = Number(ev.accuracyM);
              const ts = Number(ev.timestampMs);
              if (
                Number.isFinite(lat) &&
                Number.isFinite(lon) &&
                Number.isFinite(acc) &&
                Number.isFinite(ts)
              ) {
                onUpdate({
                  latitude: lat,
                  longitude: lon,
                  accuracyM: acc,
                  speedMps:
                    typeof ev.speedMps === 'number' && Number.isFinite(ev.speedMps)
                      ? ev.speedMps
                      : undefined,
                  timestampMs: ts,
                  provider: typeof ev.provider === 'string' ? ev.provider : undefined,
                  accuracyLevel:
                    ev.accuracyLevel === 'precise' || ev.accuracyLevel === 'approximate'
                      ? ev.accuracyLevel
                      : 'unknown',
                  vehicleSuppressed: Boolean(ev.vehicleSuppressed),
                });
              }
            })
          );
          handles.push(
            await native.addListener('locationError', (ev) => {
              if (typeof ev.message === 'string' && ev.message) {
                onError(ev.message);
              }
            })
          );
        }
        await native.startTracking();
        return () => {
          for (const h of handles) {
            void Promise.resolve(h.remove()).catch(() => {});
          }
          void native.stopTracking().catch(() => {});
        };
      },
      stopTracking: async () => {
        await native.stopTracking();
      },
    };
  }

  if (typeof navigator !== 'undefined' && 'geolocation' in navigator) {
    return {
      mode: 'web_geolocation',
      checkPermission: async () => {
        let permState: LocationPermissionState = 'prompt';
        try {
          if ('permissions' in navigator && navigator.permissions?.query) {
            const st = await navigator.permissions.query({
              name: 'geolocation' as PermissionName,
            });
            permState = st.state === 'granted' ? 'granted' : st.state === 'denied' ? 'denied' : 'prompt';
          }
        } catch {
          permState = 'prompt';
        }
        return {
          permissionState: permState,
          accuracyLevel: permState === 'granted' ? 'precise' : 'unknown',
          locationEnabled: true,
        };
      },
      requestPrecisePermission: async () => {
        return await new Promise<NativeLocationPermissionResult>((resolve) => {
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              const acc = pos.coords.accuracy;
              resolve({
                permissionState: 'granted',
                accuracyLevel: Number.isFinite(acc) && acc <= 100 ? 'precise' : 'approximate',
                locationEnabled: true,
              });
            },
            (err) => {
              resolve({
                permissionState: err.code === 1 ? 'denied' : 'prompt',
                accuracyLevel: 'unknown',
                locationEnabled: err.code !== 2,
              });
            },
            { enableHighAccuracy: true, timeout: 10000, maximumAge: 3000 }
          );
        });
      },
      startTracking: async (onUpdate, onError) => {
        if (webWatchId !== null) {
          navigator.geolocation.clearWatch(webWatchId);
          webWatchId = null;
        }
        webWatchId = navigator.geolocation.watchPosition(
          (pos) => {
            const acc = pos.coords.accuracy;
            onUpdate({
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
              accuracyM: Number.isFinite(acc) ? acc : 999,
              speedMps:
                typeof pos.coords.speed === 'number' &&
                Number.isFinite(pos.coords.speed) &&
                pos.coords.speed >= 0
                  ? pos.coords.speed
                  : undefined,
              timestampMs: pos.timestamp || Date.now(),
              provider: 'web_gps',
              accuracyLevel: Number.isFinite(acc) && acc <= 100 ? 'precise' : 'approximate',
            });
          },
          (err) => {
            if (err.code === 1) onError('未获得定位权限，请在系统设置中允许精准定位');
            else onError('当前无法获取定位信息');
          },
          { enableHighAccuracy: true, maximumAge: 3000, timeout: 10000 }
        );
        return () => {
          if (webWatchId !== null) {
            navigator.geolocation.clearWatch(webWatchId);
            webWatchId = null;
          }
        };
      },
      stopTracking: async () => {
        if (webWatchId !== null) {
          navigator.geolocation.clearWatch(webWatchId);
          webWatchId = null;
        }
      },
    };
  }

  return null;
}
