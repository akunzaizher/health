import { useEffect, useId, useRef } from 'react';

export interface HistoryLike {
  pushState: (data: unknown, unused: string, url?: string | URL | null) => void;
  go: (delta?: number) => void;
}

interface BackLayerEntry {
  id: string;
  onBack: () => void;
}

/**
 * 纯逻辑的多层弹窗历史栈协调器：
 * - 每进入一层（打开弹窗 / 进入门店二级页 / 选中单品）压入一条轻量历史记录；
 * - 手机全面屏边缘侧滑返回或系统返回键触发 popstate 时，精准弹出最顶层并回调 onBack；
 * - 用户主动点击返回、右滑返回或一键关闭多层弹窗时，在微任务内合并为单次 history.go(-N) 并吞掉对应程序化 popstate，
 *   避免误退回上一个网页或残留多余历史记录。
 */
export class ModalBackStackController {
  private layers: BackLayerEntry[] = [];
  private suppressPopCount = 0;
  private pendingSteps = 0;
  private flushScheduled = false;
  private readonly historyObj: HistoryLike | null;
  private readonly scheduleMicrotask: (fn: () => void) => void;

  constructor(
    historyObj: HistoryLike | null,
    scheduleMicrotask: (fn: () => void) => void = (fn) => queueMicrotask(fn)
  ) {
    this.historyObj = historyObj;
    this.scheduleMicrotask = scheduleMicrotask;
  }

  push(id: string, onBack: () => void): void {
    const existingIdx = this.layers.findIndex((l) => l.id === id);
    if (existingIdx >= 0) {
      this.layers[existingIdx].onBack = onBack;
      return;
    }
    this.layers.push({ id, onBack });
    if (this.historyObj) {
      try {
        this.historyObj.pushState({ __vlBackLayer: id }, '');
      } catch {
        // 忽略极端沙箱/非同源环境下的 pushState 限制
      }
    }
  }

  updateHandler(id: string, onBack: () => void): void {
    const entry = this.layers.find((l) => l.id === id);
    if (entry) {
      entry.onBack = onBack;
    }
  }

  remove(id: string): void {
    const idx = this.layers.findIndex((l) => l.id === id);
    if (idx < 0) return; // 已由 popstate 弹出，无需再调用 history.go
    this.layers.splice(idx, 1);

    if (!this.historyObj) return;
    this.pendingSteps += 1;
    if (!this.flushScheduled) {
      this.flushScheduled = true;
      this.scheduleMicrotask(() => {
        this.flushScheduled = false;
        const steps = this.pendingSteps;
        this.pendingSteps = 0;
        if (steps > 0 && this.historyObj) {
          this.suppressPopCount += 1;
          try {
            this.historyObj.go(-steps);
          } catch {
            this.suppressPopCount = Math.max(0, this.suppressPopCount - 1);
          }
        }
      });
    }
  }

  handlePopState(): boolean {
    if (this.suppressPopCount > 0) {
      this.suppressPopCount -= 1;
      return false;
    }
    const top = this.layers.pop();
    if (!top) return false;
    top.onBack();
    return true;
  }

  /**
   * 主动触发最顶层返回（如桌面端按 Esc 键），同时安全同步清理历史栈记录。
   */
  triggerTopBack(): boolean {
    if (this.layers.length === 0) return false;
    const top = this.layers[this.layers.length - 1];
    this.remove(top.id);
    top.onBack();
    return true;
  }

  get depth(): number {
    return this.layers.length;
  }
}

let sharedController: ModalBackStackController | null = null;
let listenersAttached = false;

function getSharedBackStackController(): ModalBackStackController | null {
  if (typeof window === 'undefined' || !window.history) return null;
  if (!sharedController) {
    sharedController = new ModalBackStackController(window.history);
  }
  if (!listenersAttached) {
    listenersAttached = true;
    window.addEventListener('popstate', () => {
      sharedController?.handlePopState();
    });
    window.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing || e.defaultPrevented) return;
      if (sharedController && sharedController.depth > 0) {
        e.preventDefault();
        sharedController.triggerTopBack();
      }
    });
  }
  return sharedController;
}

/**
 * 将当前激活的界面层级注册到系统返回栈中（按挂载顺序后进先出逐级返回）。
 */
export function useModalBackLayer(active: boolean, onBack: () => void, layerKey?: string): void {
  const reactId = useId();
  const id = layerKey ? `${reactId}:${layerKey}` : reactId;
  const onBackRef = useRef(onBack);
  onBackRef.current = onBack;

  useEffect(() => {
    if (!active) return;
    const ctrl = getSharedBackStackController();
    if (!ctrl) return;
    ctrl.push(id, () => onBackRef.current());
    return () => {
      ctrl.remove(id);
    };
  }, [active, id]);
}
