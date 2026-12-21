export type KeyHapticKind = 'key' | 'fn' | 'delete';

export function resolveKeyVibrationMs(kind: KeyHapticKind): number {
  switch (kind) {
    case 'delete':
      return 10;
    case 'fn':
      return 12;
    default:
      return 8;
  }
}

interface CapacitorHapticsPlugin {
  selectionChanged?: () => Promise<void> | void;
  impact?: (options: { style: 'LIGHT' | 'MEDIUM' | 'HEAVY' }) => Promise<void> | void;
}

interface WindowWithCapacitor extends Window {
  Capacitor?: {
    Plugins?: {
      Haptics?: CapacitorHapticsPlugin;
    };
  };
}

let lastHapticTs = 0;

/**
 * 触发键盘轻缓触觉反馈（优先原生 Haptics，无插件时回退至 navigator.vibrate）。
 * 内置 12ms 节流避免高频连击造成震动叠加发麻。
 */
export function triggerKeyHaptic(kind: KeyHapticKind = 'key'): void {
  if (typeof window === 'undefined') return;
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if (now - lastHapticTs < 12) return;
  lastHapticTs = now;

  try {
    const capHaptics = (window as WindowWithCapacitor).Capacitor?.Plugins?.Haptics;
    if (capHaptics) {
      if (kind === 'key' && typeof capHaptics.selectionChanged === 'function') {
        const res = capHaptics.selectionChanged();
        if (res && typeof (res as Promise<void>).catch === 'function') {
          (res as Promise<void>).catch(() => {});
        }
        return;
      }
      if (typeof capHaptics.impact === 'function') {
        const res = capHaptics.impact({ style: 'LIGHT' });
        if (res && typeof (res as Promise<void>).catch === 'function') {
          (res as Promise<void>).catch(() => {});
        }
        return;
      }
    }
  } catch {
    // 忽略原生插件不可用异常，平滑回退至 Web Vibration API
  }

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(resolveKeyVibrationMs(kind));
    }
  } catch {
    // 部分浏览器或系统静音策略会拒绝 vibrate，静默跳过
  }
}
