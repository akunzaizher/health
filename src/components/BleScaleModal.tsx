import React from 'react';
import { Bluetooth, BluetoothOff, Loader2, RefreshCw, Scale, Trash2, Unlink } from 'lucide-react';
import type {
  BleScaleRecordMode,
  BleScaleSettings,
  ScaleMeasurementEntry,
} from '../types/health';
import {
  isAfuWellandDeviceName,
  isLikelySmartScaleDevice,
} from '../services/bleScaleProtocol';
import type {
  BleConnectionState,
  BleDiscoveredDevice,
} from '../services/nativeBleScaleBridge';
import { GestureSheet } from './GestureSheet';
import { ElasticScrollView } from './ElasticScrollView';
import { SegmentedControl } from './SegmentedControl';

interface BleScaleModalProps {
  isOpen: boolean;
  supported: boolean;
  settings: BleScaleSettings;
  connectionState: BleConnectionState;
  isScanning: boolean;
  discoveredDevices: BleDiscoveredDevice[];
  liveWeightKg: number | null;
  latestPreview: ScaleMeasurementEntry | null;
  todayScaleLogs: ScaleMeasurementEntry[];
  errorMessage: string | null;
  onStartScan: () => void;
  onStopScan: () => void;
  onSelectDevice: (device: BleDiscoveredDevice) => void;
  onConnectPaired: () => void;
  onDisconnect: () => void;
  onUnpair: () => void;
  onUpdateSettings: (patch: Partial<BleScaleSettings>) => void;
  onSavePreview: () => void;
  onDeleteScaleLog: (entryId: string) => void;
  onClose: () => void;
}

function getStatusBadge(
  connectionState: BleConnectionState,
  hasPaired: boolean
): { label: string; color: string; bg: string } {
  if (connectionState === 'connected') {
    return {
      label: '已连接',
      color: 'var(--t-protein)',
      bg: 'color-mix(in srgb, var(--t-protein) 16%, transparent)',
    };
  }
  if (connectionState === 'connecting') {
    return {
      label: '连接中',
      color: 'var(--t-accent)',
      bg: 'var(--t-accent-soft)',
    };
  }
  if (connectionState === 'scanning') {
    return {
      label: '扫描中',
      color: 'var(--t-accent)',
      bg: 'var(--t-accent-soft)',
    };
  }
  if (connectionState === 'watching') {
    return {
      label: '等待上秤',
      color: 'var(--t-protein)',
      bg: 'color-mix(in srgb, var(--t-protein) 14%, transparent)',
    };
  }
  return {
    label: hasPaired ? '未连接' : '未绑定',
    color: 'var(--t-text-secondary)',
    bg: 'var(--t-card-bg)',
  };
}

export const BleScaleModal: React.FC<BleScaleModalProps> = ({
  isOpen,
  supported,
  settings,
  connectionState,
  isScanning,
  discoveredDevices,
  liveWeightKg,
  latestPreview,
  todayScaleLogs,
  errorMessage,
  onStartScan,
  onStopScan,
  onSelectDevice,
  onConnectPaired,
  onDisconnect,
  onUnpair,
  onUpdateSettings,
  onSavePreview,
  onDeleteScaleLog,
  onClose,
}) => {
  if (!isOpen) return null;

  const hasPaired = Boolean(settings.pairedDeviceId);
  const status = getStatusBadge(connectionState, hasPaired);

  // 排序：AFU-WL-TZ-A1 / 沃莱款置顶，其次体脂秤特征设备，最后按信号强度降序
  const sortedDevices = [...discoveredDevices].sort((a, b) => {
    const aAfu = isAfuWellandDeviceName(a.name) ? 1 : 0;
    const bAfu = isAfuWellandDeviceName(b.name) ? 1 : 0;
    if (aAfu !== bAfu) return bAfu - aAfu;
    const aScale = isLikelySmartScaleDevice(a.name, a.serviceUuids) ? 1 : 0;
    const bScale = isLikelySmartScaleDevice(b.name, b.serviceUuids) ? 1 : 0;
    if (aScale !== bScale) return bScale - aScale;
    return (b.rssi ?? -100) - (a.rssi ?? -100);
  });

  const displayDevices = sortedDevices.filter(
    (d) => Boolean(d.name) || isLikelySmartScaleDevice(d.name, d.serviceUuids)
  );

  return (
    <GestureSheet
      isOpen={isOpen}
      onClose={onClose}
      pullToDismiss="drawer"
      closeOnBackdrop
      backLayerKey="ble-scale-modal"
      sheetClassName="w-full max-w-lg max-h-[84dvh] rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden t-modal-glass"
    >
      {/* 顶栏 */}
      <div
        data-sheet-drag-zone="true"
        className="t-sheet-header flex items-center justify-between gap-2"
      >
        <div className="flex items-center gap-2 min-w-0">
          <Bluetooth className="w-4 h-4 shrink-0" style={{ color: 'var(--t-accent)' }} />
          <h3 className="text-sm font-extrabold truncate">蓝牙体脂秤</h3>
        </div>
        <span
          className="text-[10px] font-bold px-2.5 py-0.5 rounded-full shrink-0"
          style={{ color: status.color, backgroundColor: status.bg }}
        >
          {status.label}
        </span>
      </div>

      <ElasticScrollView
        as="div"
        className="flex-1 min-h-0"
        innerClassName="p-4 space-y-3"
      >
        {errorMessage && (
          <div
            className="text-xs px-3 py-2 rounded-xl t-card-muted flex items-center gap-1.5"
            style={{ color: 'var(--t-danger)' }}
          >
            <BluetoothOff className="w-3.5 h-3.5 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* 绑定设备卡片 */}
        <div className="t-sheet-hero p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                style={{
                  backgroundColor: hasPaired
                    ? 'color-mix(in srgb, var(--t-protein) 16%, transparent)'
                    : 'var(--t-card-bg)',
                  color: hasPaired ? 'var(--t-protein)' : 'var(--t-text-secondary)',
                }}
              >
                <Scale className="w-4 h-4" />
              </span>
              <div className="min-w-0">
                <div className="text-xs font-extrabold truncate">
                  {hasPaired
                    ? settings.pairedDeviceName || '已绑定体脂秤'
                    : '未绑定体脂秤'}
                </div>
                {hasPaired && settings.pairedDeviceId && (
                  <div className="text-[10px] opacity-55 font-mono truncate mt-0.5">
                    {settings.pairedDeviceId}
                  </div>
                )}
              </div>
            </div>
            {hasPaired && (
              <button
                type="button"
                onClick={onUnpair}
                className="p-1.5 rounded-xl t-card opacity-65 hover:opacity-100 active:scale-95 transition shrink-0"
                style={{ color: 'var(--t-danger)' }}
                aria-label="解绑体脂秤"
              >
                <Unlink className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            {isScanning ? (
              <button
                type="button"
                onClick={onStopScan}
                className="t-sheet-cta t-card inline-flex items-center justify-center gap-1.5 active:scale-95 transition"
              >
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>停止扫描</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onStartScan}
                disabled={!supported}
                className="t-sheet-cta t-btn-accent inline-flex items-center justify-center gap-1.5 active:scale-95 transition disabled:opacity-40"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>扫描设备</span>
              </button>
            )}

            {connectionState === 'connected' ? (
              <button
                type="button"
                onClick={onDisconnect}
                className="t-sheet-cta t-card inline-flex items-center justify-center gap-1.5 active:scale-95 transition"
              >
                断开连接
              </button>
            ) : (
              <button
                type="button"
                onClick={onConnectPaired}
                disabled={!hasPaired || !supported || connectionState === 'connecting'}
                className="t-sheet-cta t-card inline-flex items-center justify-center gap-1.5 active:scale-95 transition disabled:opacity-40"
              >
                {connectionState === 'connecting' && (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                )}
                <span>立即连接</span>
              </button>
            )}
          </div>
        </div>

        {/* 实时称重 / 锁秤预览 */}
        {(liveWeightKg !== null || latestPreview !== null) && (
          <div className="t-card-muted p-3.5 space-y-2.5 tabular-nums">
            <div className="flex items-baseline justify-between gap-2">
              <div className="flex items-baseline gap-1">
                <span
                  className="text-3xl font-black leading-none"
                  style={{ color: 'var(--t-protein)' }}
                >
                  {(latestPreview?.weightKg ?? liveWeightKg ?? 0).toFixed(2)}
                </span>
                <span className="text-xs font-bold opacity-60">kg</span>
              </div>
              {latestPreview && (
                <button
                  type="button"
                  onClick={onSavePreview}
                  className="px-3 py-1 rounded-full t-btn-accent text-xs font-bold active:scale-95 transition"
                >
                  记录
                </button>
              )}
            </div>

            {latestPreview && (
              <div className="grid grid-cols-4 gap-1.5 text-center">
                {[
                  { k: 'BMI', v: latestPreview.bmi !== undefined ? `${latestPreview.bmi}` : '--' },
                  {
                    k: '体脂',
                    v:
                      latestPreview.bodyFatPct !== undefined
                        ? `${latestPreview.bodyFatPct}%`
                        : '--',
                  },
                  {
                    k: '肌肉',
                    v:
                      latestPreview.musclePct !== undefined
                        ? `${latestPreview.musclePct}%`
                        : '--',
                  },
                  {
                    k: '水分',
                    v:
                      latestPreview.waterPct !== undefined
                        ? `${latestPreview.waterPct}%`
                        : '--',
                  },
                ].map((m) => (
                  <div key={m.k} className="t-card rounded-xl py-1.5 px-1">
                    <div className="text-[9px] opacity-55">{m.k}</div>
                    <div className="text-[11px] font-extrabold mt-0.5">{m.v}</div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* 附近设备列表 */}
        {displayDevices.length > 0 && (
          <div className="space-y-1.5">
            <div className="text-[11px] font-bold opacity-60 px-0.5">
              附近设备 ({displayDevices.length})
            </div>
            <div className="space-y-1.5">
              {displayDevices.map((dev) => {
                const isPaired = settings.pairedDeviceId === dev.deviceId;
                const isAfu = isAfuWellandDeviceName(dev.name);
                return (
                  <button
                    key={dev.deviceId}
                    type="button"
                    onClick={() => onSelectDevice(dev)}
                    className="w-full t-card-muted px-3 py-2.5 flex items-center justify-between gap-2 text-left active:scale-[0.99] transition"
                    style={isPaired ? { border: '1px solid var(--t-accent)' } : undefined}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold truncate">
                          {dev.name || '未命名蓝牙设备'}
                        </span>
                        {isAfu && (
                          <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full t-pill-soft shrink-0">
                            AFU
                          </span>
                        )}
                      </div>
                      <div className="text-[10px] opacity-50 font-mono truncate mt-0.5">
                        {dev.deviceId}
                      </div>
                    </div>
                    <span className="text-[10px] font-bold opacity-60 tabular-nums shrink-0">
                      {dev.rssi !== undefined ? `${dev.rssi} dBm` : '连接'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 记录策略 */}
        <div className="space-y-2.5 pt-1">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold">上秤记录方式</span>
            <SegmentedControl<BleScaleRecordMode>
              options={[
                { value: 'confirm', label: '确认后记录' },
                { value: 'auto', label: '自动记录' },
              ]}
              value={settings.recordMode}
              onChange={(recordMode) => onUpdateSettings({ recordMode })}
              surface="muted"
              fullWidth={false}
              radiusClass="rounded-full"
              thumbRadiusClass="rounded-full"
              className="p-0.5 gap-0.5"
              itemClassName="px-2.5 py-1 text-[11px] font-bold"
              inactiveClassName="opacity-65 hover:opacity-100"
              ariaLabel="上秤记录方式"
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold">自动上秤监听</span>
            <button
              type="button"
              onClick={() => onUpdateSettings({ autoListen: !settings.autoListen })}
              role="switch"
              aria-checked={settings.autoListen}
              className={`w-11 h-6 rounded-full p-0.5 transition flex items-center ${
                settings.autoListen ? 'justify-end' : 'justify-start t-card-muted'
              }`}
              style={
                settings.autoListen ? { backgroundColor: 'var(--t-accent)' } : undefined
              }
            >
              <span className="w-5 h-5 rounded-full bg-white shadow-sm block" />
            </button>
          </div>
        </div>

        {/* 今日称重记录 */}
        {todayScaleLogs.length > 0 && (
          <div className="space-y-1.5 pt-1">
            <div className="text-[11px] font-bold opacity-60 px-0.5 tabular-nums">
              今日称重 ({todayScaleLogs.length})
            </div>
            <div className="space-y-1.5">
              {[...todayScaleLogs].reverse().map((log) => (
                <div
                  key={log.id}
                  className="t-card-muted px-3 py-2 flex items-center justify-between gap-2 tabular-nums"
                >
                  <div className="min-w-0 flex items-center gap-2 flex-wrap">
                    <span className="text-[11px] opacity-60">{log.time}</span>
                    <span
                      className="text-xs font-extrabold"
                      style={{ color: 'var(--t-protein)' }}
                    >
                      {log.weightKg} kg
                    </span>
                    {log.bodyFatPct !== undefined && (
                      <span className="text-[11px] opacity-75">
                        体脂 {log.bodyFatPct}%
                      </span>
                    )}
                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full t-card">
                      {log.source === 'ble_scale' ? '蓝牙' : '手动'}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteScaleLog(log.id)}
                    className="p-1 opacity-50 hover:opacity-100 shrink-0"
                    style={{ color: 'var(--t-danger)' }}
                    aria-label="删除称重记录"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </ElasticScrollView>
    </GestureSheet>
  );
};
