import {
  BLE_SCALE_NOTIFY_CHARACTERISTICS,
  BLE_SCALE_TARGET_SERVICES,
} from './bleScaleProtocol';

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
}

export interface BleCharacteristicValueEvent {
  deviceId: string;
  serviceUuid: string;
  characteristicUuid: string;
  bytes: number[];
  rawHex: string;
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

export interface BleScaleCapacitorPlugin {
  checkAvailability: () => Promise<Omit<BleAvailabilityResult, 'mode'>>;
  requestPermissions: () => Promise<{ permissionState: 'granted' | 'denied' | 'prompt' }>;
  startScan: (opts?: { timeoutMs?: number }) => Promise<{ started: boolean }>;
  stopScan: () => Promise<{ stopped: boolean }>;
  connect: (opts: { deviceId: string }) => Promise<{ connected: boolean; name?: string }>;
  disconnect: () => Promise<{ disconnected: boolean }>;
  writeCharacteristic: (opts: {
    serviceUuid: string;
    characteristicUuid: string;
    bytes: number[];
  }) => Promise<{ ok: boolean }>;
  startAutoWatch: (opts: { deviceId?: string; name?: string }) => Promise<{ watching: boolean }>;
  stopAutoWatch: () => Promise<{ watching: boolean }>;
  addListener: (
    eventName: 'deviceDiscovered' | 'characteristicValue' | 'connectionState' | 'bleError',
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
    serviceUuid: string,
    characteristicUuid: string,
    bytes: number[]
  ) => Promise<void>;
  startAutoWatch: (target: { deviceId?: string; name?: string }) => Promise<void>;
  stopAutoWatch: () => Promise<void>;
  attachListeners: (listeners: BleScaleBridgeListeners) => Promise<() => void>;
}

interface WebBluetoothRemoteGattCharacteristic {
  uuid: string;
  properties?: { notify?: boolean; indicate?: boolean };
  value?: DataView;
  startNotifications: () => Promise<WebBluetoothRemoteGattCharacteristic>;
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
        await native.writeCharacteristic({ serviceUuid, characteristicUuid, bytes });
      },
      startAutoWatch: async (target) => {
        await native.startAutoWatch(target);
      },
      stopAutoWatch: async () => {
        await native.stopAutoWatch();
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
        for (const svc of services) {
          const chars = await svc.getCharacteristics();
          for (const ch of chars) {
            const uuid = ch.uuid.toLowerCase();
            const isTarget =
              BLE_SCALE_NOTIFY_CHARACTERISTICS.some((t) => uuid.includes(t.slice(4, 8))) ||
              Boolean(ch.properties?.notify || ch.properties?.indicate);
            if (!isTarget) continue;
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
        const svc = await server.getPrimaryService(serviceUuid);
        const ch = await svc.getCharacteristic(characteristicUuid);
        const payload = new Uint8Array(bytes);
        if (ch.writeValueWithoutResponse) {
          await ch.writeValueWithoutResponse(payload);
        } else if (ch.writeValue) {
          await ch.writeValue(payload);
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
