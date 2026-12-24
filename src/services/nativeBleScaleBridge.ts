import { BLE_SCALE_TARGET_SERVICES } from './bleScaleProtocol';

export interface BleAvailabilityResult {
  supported: boolean;
  bluetoothEnabled: boolean;
  permissionState: 'granted' | 'denied' | 'prompt';
  mode: 'native_android' | 'native_ios' | 'web_bluetooth' | 'unsupported';
  errorMessage?: string;
}

export interface BleDiscoveredDevice {
  deviceId: string;
  name?: string;
  rssi?: number;
  serviceUuids?: string[];
  serviceData?: Record<string, number[]>;
  manufacturerData?: Record<string, number[]>;
}

export interface BleCharacteristicValueEvent {
  deviceId: string;
  serviceUuid: string;
  characteristicUuid: string;
  bytes: number[];
  rawHex: string;
}

export interface BleServicesReadyEvent {
  deviceId?: string;
  deviceName?: string;
  serviceUuids: string[];
  characteristicUuids: string[];
  writableCharacteristicUuids: string[];
}

export type BleConnectionState =
  | 'idle'
  | 'scanning'
  | 'watching'
  | 'connecting'
  | 'connected'
  | 'disconnected';

export interface BleConnectionStateEvent {
  deviceId?: string;
  deviceName?: string;
  state: BleConnectionState;
}

interface CapacitorPluginListenerHandle {
  remove: () => Promise<void> | void;
}

export interface BleBackgroundEvent {
  kind: 'adv' | 'gatt' | 'disconnect';
  timestampMs: number;
  deviceId?: string;
  deviceName?: string;
  rssi?: number;
  serviceUuid?: string;
  characteristicUuid?: string;
  serviceUuids?: string[];
  serviceData?: Record<string, number[]>;
  manufacturerData?: Record<string, number[]>;
  bytes?: number[];
  rawHex?: string;
}

export interface BleAutoWatchTarget {
  deviceId?: string;
  name?: string;
  age?: number;
  gender?: 'male' | 'female';
  targetKg?: number;
}

export interface BleScaleCapacitorPlugin {
  checkAvailability: () => Promise<Omit<BleAvailabilityResult, 'mode'>>;
  requestPermissions: () => Promise<{ permissionState: 'granted' | 'denied' | 'prompt' }>;
  startScan: (opts?: { timeoutMs?: number }) => Promise<{ started: boolean }>;
  stopScan: () => Promise<{ stopped: boolean }>;
  connect: (opts: { deviceId: string }) => Promise<{ connected: boolean; name?: string }>;
  disconnect: () => Promise<{ disconnected: boolean }>;
  writeCharacteristic: (opts: {
    serviceUuid?: string;
    characteristicUuid: string;
    bytes: number[];
  }) => Promise<{ ok: boolean }>;
  startAutoWatch: (opts: BleAutoWatchTarget) => Promise<{ watching: boolean }>;
  stopAutoWatch: () => Promise<{ watching: boolean }>;
  drainBackgroundEvents?: () => Promise<{ events: Record<string, unknown>[] }>;
  addListener: (
    eventName:
      | 'deviceDiscovered'
      | 'characteristicValue'
      | 'servicesReady'
      | 'connectionState'
      | 'bleError',
    listenerFunc: (event: Record<string, unknown>) => void
  ) => Promise<CapacitorPluginListenerHandle>;
}

interface CapacitorGlobalLike {
  isNativePlatform?: () => boolean;
  getPlatform?: () => string;
  Plugins?: {
    BleScale?: BleScaleCapacitorPlugin;
  };
}

let registeredNativePlugin: BleScaleCapacitorPlugin | null = null;

export function registerCapacitorBleScalePlugin(plugin: BleScaleCapacitorPlugin): void {
  registeredNativePlugin = plugin;
}

function getCapacitorGlobal(): CapacitorGlobalLike | null {
  if (typeof window === 'undefined') return null;
  return (window as unknown as { Capacitor?: CapacitorGlobalLike }).Capacitor ?? null;
}

export function getNativeBleScalePlugin(): BleScaleCapacitorPlugin | null {
  const cap = getCapacitorGlobal();
  if (!cap?.isNativePlatform?.()) return null;
  return registeredNativePlugin ?? cap.Plugins?.BleScale ?? null;
}

export function getBleScaleMode(): BleAvailabilityResult['mode'] {
  const cap = getCapacitorGlobal();
  if (cap?.isNativePlatform?.()) {
    const plat = cap.getPlatform?.();
    if (plat === 'ios') return 'native_ios';
    if (plat === 'android') return 'native_android';
  }
  if (typeof navigator !== 'undefined' && 'bluetooth' in navigator) {
    return 'web_bluetooth';
  }
  return 'unsupported';
}

export interface BleScaleBridgeListeners {
  onDeviceDiscovered?: (device: BleDiscoveredDevice) => void;
  onCharacteristicValue?: (event: BleCharacteristicValueEvent) => void;
  onServicesReady?: (event: BleServicesReadyEvent) => void;
  onConnectionState?: (event: BleConnectionStateEvent) => void;
  onError?: (message: string) => void;
}

export interface ResolvedBleScaleBridge {
  mode: BleAvailabilityResult['mode'];
  checkAvailability: () => Promise<BleAvailabilityResult>;
  requestPermissions: () => Promise<'granted' | 'denied' | 'prompt'>;
  startScan: (timeoutMs?: number) => Promise<void>;
  stopScan: () => Promise<void>;
  connect: (deviceId: string) => Promise<{ connected: boolean; name?: string }>;
  disconnect: () => Promise<void>;
  writeCharacteristic: (
    serviceUuid: string | undefined,
    characteristicUuid: string,
    bytes: number[]
  ) => Promise<void>;
  startAutoWatch: (target: BleAutoWatchTarget) => Promise<void>;
  stopAutoWatch: () => Promise<void>;
  drainBackgroundEvents?: () => Promise<BleBackgroundEvent[]>;
  attachListeners: (listeners: BleScaleBridgeListeners) => Promise<() => void>;
}

interface WebBluetoothRemoteGattCharacteristic {
  uuid: string;
  properties?: {
    notify?: boolean;
    indicate?: boolean;
    write?: boolean;
    writeWithoutResponse?: boolean;
  };
  value?: DataView;
  startNotifications: () => Promise<WebBluetoothRemoteGattCharacteristic>;
  writeValueWithResponse?: (data: BufferSource) => Promise<void>;
  writeValueWithoutResponse?: (data: BufferSource) => Promise<void>;
  writeValue?: (data: BufferSource) => Promise<void>;
  addEventListener: (ev: string, cb: () => void) => void;
  removeEventListener: (ev: string, cb: () => void) => void;
}

interface WebBluetoothRemoteGattService {
  uuid: string;
  getCharacteristics: () => Promise<WebBluetoothRemoteGattCharacteristic[]>;
  getCharacteristic: (uuid: string) => Promise<WebBluetoothRemoteGattCharacteristic>;
}

interface WebBluetoothDevice {
  id: string;
  name?: string;
  gatt?: {
    connected: boolean;
    connect: () => Promise<{
      getPrimaryServices: () => Promise<WebBluetoothRemoteGattService[]>;
      getPrimaryService: (uuid: string) => Promise<WebBluetoothRemoteGattService>;
    }>;
    disconnect: () => void;
  };
  addEventListener: (ev: string, cb: () => void) => void;
}

const IGNORED_GENERIC_SERVICES_16 = new Set(['1800', '1801', '180a', '180f']);

function shortUuid16(uuid: string): string {
  const low = uuid.trim().toLowerCase();
  const m = /^0000([0-9a-f]{4})-0000-1000-8000-00805f9b34fb$/.exec(low);
  return m ? m[1] : low;
}

function normalizeByteMap(raw: unknown): Record<string, number[]> | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const out: Record<string, number[]> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (Array.isArray(v)) {
      out[k.toLowerCase()] = v.map((b) => Number(b) & 0xff);
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

// Web Bluetooth 降级会话状态
let webBtDevice: WebBluetoothDevice | null = null;
let webBtListeners: BleScaleBridgeListeners = {};

export function resolveBleScaleBridge(): ResolvedBleScaleBridge | null {
  if (typeof window === 'undefined') return null;

  const native = getNativeBleScalePlugin();
  const mode = getBleScaleMode();

  if (native) {
    return {
      mode,
      checkAvailability: async () => {
        const res = await native.checkAvailability();
        return { ...res, mode };
      },
      requestPermissions: async () => {
        const res = await native.requestPermissions();
        return res.permissionState;
      },
      startScan: async (timeoutMs = 12000) => {
        await native.startScan({ timeoutMs });
      },
      stopScan: async () => {
        await native.stopScan();
      },
      connect: async (deviceId: string) => {
        return await native.connect({ deviceId });
      },
      disconnect: async () => {
        await native.disconnect();
      },
      writeCharacteristic: async (serviceUuid, characteristicUuid, bytes) => {
        await native.writeCharacteristic({
          ...(serviceUuid ? { serviceUuid } : {}),
          characteristicUuid,
          bytes,
        });
      },
      startAutoWatch: async (target) => {
        await native.startAutoWatch(target);
      },
      stopAutoWatch: async () => {
        await native.stopAutoWatch();
      },
      drainBackgroundEvents: async () => {
        if (typeof native.drainBackgroundEvents !== 'function') return [];
        const res = await native.drainBackgroundEvents();
        const rawList = Array.isArray(res?.events) ? res.events : [];
        const out: BleBackgroundEvent[] = [];
        for (const ev of rawList) {
          const kind = ev.kind;
          if (kind !== 'adv' && kind !== 'gatt' && kind !== 'disconnect') continue;
          const timestampMs =
            typeof ev.timestampMs === 'number' && Number.isFinite(ev.timestampMs) && ev.timestampMs > 0
              ? ev.timestampMs
              : Date.now();
          out.push({
            kind,
            timestampMs,
            deviceId: typeof ev.deviceId === 'string' ? ev.deviceId : undefined,
            deviceName: typeof ev.deviceName === 'string' ? ev.deviceName : undefined,
            rssi: typeof ev.rssi === 'number' ? ev.rssi : undefined,
            serviceUuid: typeof ev.serviceUuid === 'string' ? ev.serviceUuid : undefined,
            characteristicUuid:
              typeof ev.characteristicUuid === 'string' ? ev.characteristicUuid : undefined,
            serviceUuids: Array.isArray(ev.serviceUuids)
              ? ev.serviceUuids.filter((u): u is string => typeof u === 'string')
              : undefined,
            serviceData: normalizeByteMap(ev.serviceData),
            manufacturerData: normalizeByteMap(ev.manufacturerData),
            bytes: Array.isArray(ev.bytes) ? ev.bytes.map((b) => Number(b) & 0xff) : undefined,
            rawHex: typeof ev.rawHex === 'string' ? ev.rawHex : undefined,
          });
        }
        return out;
      },
      attachListeners: async (listeners) => {
        const handles: CapacitorPluginListenerHandle[] = [];
        if (typeof native.addListener === 'function') {
          handles.push(
            await native.addListener('deviceDiscovered', (ev) => {
              if (typeof ev.deviceId === 'string') {
                listeners.onDeviceDiscovered?.({
                  deviceId: ev.deviceId,
                  name: typeof ev.name === 'string' ? ev.name : undefined,
                  rssi: typeof ev.rssi === 'number' ? ev.rssi : undefined,
                  serviceUuids: Array.isArray(ev.serviceUuids)
                    ? ev.serviceUuids.filter((u): u is string => typeof u === 'string')
                    : undefined,
                  serviceData: normalizeByteMap(ev.serviceData),
                  manufacturerData: normalizeByteMap(ev.manufacturerData),
                });
              }
            })
          );
          handles.push(
            await native.addListener('characteristicValue', (ev) => {
              if (typeof ev.deviceId === 'string' && Array.isArray(ev.bytes)) {
                listeners.onCharacteristicValue?.({
                  deviceId: ev.deviceId,
                  serviceUuid: String(ev.serviceUuid ?? ''),
                  characteristicUuid: String(ev.characteristicUuid ?? ''),
                  bytes: ev.bytes.map((b) => Number(b) & 0xff),
                  rawHex: String(ev.rawHex ?? ''),
                });
              }
            })
          );
          handles.push(
            await native.addListener('servicesReady', (ev) => {
              listeners.onServicesReady?.({
                deviceId: typeof ev.deviceId === 'string' ? ev.deviceId : undefined,
                deviceName: typeof ev.deviceName === 'string' ? ev.deviceName : undefined,
                serviceUuids: Array.isArray(ev.serviceUuids)
                  ? ev.serviceUuids.filter((u): u is string => typeof u === 'string')
                  : [],
                characteristicUuids: Array.isArray(ev.characteristicUuids)
                  ? ev.characteristicUuids.filter((u): u is string => typeof u === 'string')
                  : [],
                writableCharacteristicUuids: Array.isArray(ev.writableCharacteristicUuids)
                  ? ev.writableCharacteristicUuids.filter((u): u is string => typeof u === 'string')
                  : [],
              });
            })
          );
          handles.push(
            await native.addListener('connectionState', (ev) => {
              listeners.onConnectionState?.({
                deviceId: typeof ev.deviceId === 'string' ? ev.deviceId : undefined,
                deviceName: typeof ev.deviceName === 'string' ? ev.deviceName : undefined,
                state: (ev.state as BleConnectionState) ?? 'idle',
              });
            })
          );
          handles.push(
            await native.addListener('bleError', (ev) => {
              const msg = typeof ev.message === 'string' ? ev.message : '';
              if (msg) listeners.onError?.(msg);
            })
          );
        }
        return () => {
          for (const h of handles) {
            void Promise.resolve(h.remove()).catch(() => {});
          }
        };
      },
    };
  }

  // Web Bluetooth 降级实现（Chrome/Edge/Android 浏览器）
  if (mode === 'web_bluetooth') {
    const bt = (
      navigator as unknown as {
        bluetooth: {
          requestDevice: (opts: Record<string, unknown>) => Promise<WebBluetoothDevice>;
        };
      }
    ).bluetooth;

    return {
      mode,
      checkAvailability: async () => ({
        supported: true,
        bluetoothEnabled: true,
        permissionState: 'granted',
        mode: 'web_bluetooth',
      }),
      requestPermissions: async () => 'granted',
      startScan: async () => {
        const device = await bt.requestDevice({
          acceptAllDevices: true,
          optionalServices: BLE_SCALE_TARGET_SERVICES,
        });
        webBtDevice = device;
        webBtListeners.onDeviceDiscovered?.({
          deviceId: device.id,
          name: device.name,
        });
      },
      stopScan: async () => {},
      connect: async (deviceId: string) => {
        if (!webBtDevice || webBtDevice.id !== deviceId || !webBtDevice.gatt) {
          return { connected: false };
        }
        webBtListeners.onConnectionState?.({
          deviceId: webBtDevice.id,
          deviceName: webBtDevice.name,
          state: 'connecting',
        });
        webBtDevice.addEventListener('gattserverdisconnected', () => {
          webBtListeners.onConnectionState?.({
            deviceId: webBtDevice?.id,
            deviceName: webBtDevice?.name,
            state: 'disconnected',
          });
        });
        const server = await webBtDevice.gatt.connect();
        const services = await server.getPrimaryServices();
        const serviceUuids: string[] = [];
        const characteristicUuids: string[] = [];
        const writableCharacteristicUuids: string[] = [];

        for (const svc of services) {
          const svcLow = svc.uuid.toLowerCase();
          serviceUuids.push(svcLow);
          const skipGeneric = IGNORED_GENERIC_SERVICES_16.has(shortUuid16(svcLow));
          const chars = await svc.getCharacteristics();
          for (const ch of chars) {
            const chLow = ch.uuid.toLowerCase();
            characteristicUuids.push(chLow);
            if (!skipGeneric && (ch.properties?.write || ch.properties?.writeWithoutResponse)) {
              writableCharacteristicUuids.push(chLow);
            }
            if (skipGeneric) continue;
            if (!ch.properties?.notify && !ch.properties?.indicate) continue;
            try {
              await ch.startNotifications();
              ch.addEventListener('characteristicvaluechanged', () => {
                const dv = ch.value;
                if (!dv) return;
                const bytes = Array.from(new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength));
                webBtListeners.onCharacteristicValue?.({
                  deviceId: webBtDevice!.id,
                  serviceUuid: svc.uuid,
                  characteristicUuid: ch.uuid,
                  bytes,
                  rawHex: bytes.map((b) => b.toString(16).padStart(2, '0')).join(' '),
                });
              });
            } catch {
              // ignore non-subscribable characteristic
            }
          }
        }
        webBtListeners.onConnectionState?.({
          deviceId: webBtDevice.id,
          deviceName: webBtDevice.name,
          state: 'connected',
        });
        webBtListeners.onServicesReady?.({
          deviceId: webBtDevice.id,
          deviceName: webBtDevice.name,
          serviceUuids,
          characteristicUuids,
          writableCharacteristicUuids,
        });
        return { connected: true, name: webBtDevice.name };
      },
      disconnect: async () => {
        if (webBtDevice?.gatt?.connected) {
          webBtDevice.gatt.disconnect();
        }
      },
      writeCharacteristic: async (serviceUuid, characteristicUuid, bytes) => {
        if (!webBtDevice?.gatt?.connected) return;
        const server = await webBtDevice.gatt.connect();
        const chTarget = characteristicUuid.toLowerCase();
        const chShort = shortUuid16(chTarget);
        let target: WebBluetoothRemoteGattCharacteristic | null = null;
        if (serviceUuid) {
          try {
            const svc = await server.getPrimaryService(serviceUuid);
            target = await svc.getCharacteristic(characteristicUuid);
          } catch {
            // fall through to full scan
          }
        }
        if (!target) {
          const services = await server.getPrimaryServices();
          for (const svc of services) {
            const chars = await svc.getCharacteristics();
            const found = chars.find(
              (c) => c.uuid.toLowerCase() === chTarget || shortUuid16(c.uuid) === chShort
            );
            if (found) {
              target = found;
              break;
            }
          }
        }
        if (!target) return;
        const payload = new Uint8Array(bytes);
        if (target.properties?.write && target.writeValueWithResponse) {
          await target.writeValueWithResponse(payload);
        } else if (target.writeValueWithoutResponse) {
          await target.writeValueWithoutResponse(payload);
        } else if (target.writeValue) {
          await target.writeValue(payload);
        }
      },
      startAutoWatch: async () => {
        // 浏览器不支持后台静默 BLE 扫描，保持静默等待手动连接
      },
      stopAutoWatch: async () => {},
      attachListeners: async (listeners) => {
        webBtListeners = listeners;
        return () => {
          webBtListeners = {};
        };
      },
    };
  }

  return null;
}
