import React from 'react';
import {
  Bluetooth,
  BluetoothOff,
  Loader2,
  RefreshCw,
  Scale,
  Trash2,
  Unlink,
} from 'lucide-react';
import type {
  BleScaleSettings,
  PendingScaleReading,
  ScaleMeasurementEntry,
} from '../types/health';
import {
  detectSmartScaleBrand,
  groupSmartScaleDevices,
} from '../services/bleScaleProtocol';
import type {
  BleConnectionState,
  BleDiscoveredDevice,
} from '../services/nativeBleScaleBridge';
import { GestureSheet } from './GestureSheet';
import { ElasticScrollView } from './ElasticScrollView';
import { PendingScaleStrip } from './PendingScaleStrip';

interface BleScaleModalProps {
  isOpen: boolean;
  supported: boolean;
  settings: BleScaleSettings;
  connectionState: BleConnectionState;
  isScanning: boolean;
  discoveredDevices: BleDiscoveredDevice[];
  liveWeightKg: number | null;
  todayScaleLogs: ScaleMeasurementEntry[];
  pendingReadings: PendingScaleReading[];
  errorMessage: string | null;
  onStartScan: () => void;
  onStopScan: () => void;
  onSelectDevice: (device: BleDiscoveredDevice) => void;
  onConnectPaired: () => void;
  onDisconnect: () => void;
  onUnpair: () => void;
  onDeleteScaleLog: (entryId: string) => void;
  onDeletePendingReading: (readingId: string) => void;
  onAssignPendingReading: (reading: PendingScaleReading) => void;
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
  todayScaleLogs,
  pendingReadings,
  errorMessage,
  onStartScan,
  onStopScan,
  onSelectDevice,
  onConnectPaired,
  onDisconnect,
  onUnpair,
  onDeleteScaleLog,
  onDeletePendingReading,
  onAssignPendingReading,
  onClose,
}) => {
  if (!isOpen) return null;

  const hasPaired = Boolean(settings.pairedDeviceId);
  const status = getStatusBadge(connectionState, hasPaired);
  const pairedBrand = hasPaired
    ? detectSmartScaleBrand({ name: settings.pairedDeviceName })
    : null;
  const pairedBadgeLabel =
    settings.pairedDeviceBrand || pairedBrand?.badgeLabel || undefined;
  const pairedBadgeBg = pairedBrand?.badgeBg ?? '#0D9488';
  const pairedBadgeText = pairedBrand?.badgeText ?? '#FFFFFF';

  const groupedDevices = groupSmartScaleDevices(discoveredDevices, settings.pairedDeviceId);
  const totalScaleCount = groupedDevices.reduce((sum, g) => sum + g.devices.length, 0);

  return (
    <GestureSheet
      isOpen={isOpen}
      onClose={onClose}
      pullToDismiss="drawer"
      closeOnBackdrop
      backLayerKey="ble-scale-modal"
      sheetClassName="w-full max-w-lg max-h-[86dvh] rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden t-modal-glass"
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
        innerClassName="p-4 space-y-3.5"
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
                <div className="flex items-center gap-1.5 min-w-0">
                  <span className="text-xs font-extrabold truncate">
                    {hasPaired
                      ? settings.pairedDeviceName || '已绑定体脂秤'
                      : '未绑定体脂秤'}
                  </span>
                  {hasPaired && pairedBadgeLabel && (
                    <span
                      className="text-[10px] font-extrabold px-2 py-0.5 rounded-full shrink-0 shadow-xs"
                      style={{ backgroundColor: pairedBadgeBg, color: pairedBadgeText }}
                    >
                      {pairedBadgeLabel}
                    </span>
                  )}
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

        {/* 实时称重跳动数字 */}
        {liveWeightKg !== null && (
          <div className="t-card-muted p-3.5 flex items-baseline justify-between gap-2 tabular-nums">
            <span className="text-xs font-bold opacity-65">实时称重</span>
            <div className="flex items-baseline gap-1">
              <span
                className="text-3xl font-black leading-none"
                style={{ color: 'var(--t-protein)' }}
              >
                {liveWeightKg.toFixed(2)}
              </span>
              <span className="text-xs font-bold opacity-60">kg</span>
            </div>
          </div>
        )}

        {/* 待分配数据 */}
        <PendingScaleStrip
          readings={pendingReadings}
          onDelete={onDeletePendingReading}
          onAssign={onAssignPendingReading}
          compact
        />

        {/* 附近体脂秤（按品牌归类 + 醒目标记 + 绑定按钮） */}
        {totalScaleCount > 0 ? (
          <div className="space-y-2.5">
            <div className="text-[11px] font-bold opacity-60 px-0.5 tabular-nums">
              附近体脂秤 ({totalScaleCount})
            </div>
            {groupedDevices.map((group) => (
              <div key={group.brand.brandKey} className="space-y-1.5">
                <div className="flex items-center gap-1.5 px-0.5">
                  <span
                    className="text-[10px] font-extrabold px-2 py-0.5 rounded-full shadow-xs"
                    style={{
                      backgroundColor: group.brand.badgeBg,
                      color: group.brand.badgeText,
                    }}
                  >
                    {group.brand.badgeLabel}
                  </span>
                  <span className="text-[10px] font-bold opacity-55 tabular-nums">
                    {group.devices.length}
                  </span>
                </div>
                <div className="space-y-1.5">
                  {group.devices.map((dev) => {
                    const isPaired = settings.pairedDeviceId === dev.deviceId;
                    return (
                      <div
                        key={dev.deviceId}
                        className="w-full t-card-muted px-3 py-2.5 flex items-center justify-between gap-2"
                        style={
                          isPaired
                            ? { border: `1.5px solid ${group.brand.badgeBg}` }
                            : undefined
                        }
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span className="text-xs font-extrabold truncate">
                              {dev.name || group.brand.badgeLabel}
                            </span>
                            <span
                              className="text-[10px] font-extrabold px-1.5 py-0.5 rounded-full shrink-0"
                              style={{
                                backgroundColor: group.brand.badgeBg,
                                color: group.brand.badgeText,
                              }}
                            >
                              {group.brand.badgeLabel}
                            </span>
                          </div>
                          <div className="flex items-center gap-2 mt-0.5 text-[10px] opacity-55 tabular-nums">
                            <span className="font-mono truncate">{dev.deviceId}</span>
                            {dev.rssi !== undefined && (
                              <span className="shrink-0">{dev.rssi} dBm</span>
                            )}
                          </div>
                        </div>

                        {isPaired ? (
                          <span
                            className="px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0"
                            style={{
                              backgroundColor: 'color-mix(in srgb, var(--t-protein) 16%, transparent)',
                              color: 'var(--t-protein)',
                            }}
                          >
                            已绑定
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => onSelectDevice(dev)}
                            className="px-3 py-1 rounded-full t-btn-accent text-[11px] font-bold active:scale-95 transition shrink-0"
                          >
                            绑定
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        ) : (
          isScanning && (
            <div className="t-card-muted px-3 py-4 text-center text-xs font-semibold opacity-60">
              正在扫描附近体脂秤...
            </div>
          )
        )}

        {/* 今日称重记录（本人） */}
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
